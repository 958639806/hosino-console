import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createGunzip, createZstdDecompress, zstdDecompressSync } from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setImmediate as yieldLoop } from 'node:timers/promises';
import { normalizeUsage } from './usage-pricing.mjs';
import { memoryUsageRecord } from './usage-memory-ledger.mjs';
import { createDailyCells, digest, sceneFor } from './usage-daily.mjs';
import { indexDatabase, USAGE_RECORD_BYTES as LIMIT } from './usage-sqlite.mjs';

const SESSION_FILE = /\.jsonl(?:$|\.(?:deleted|reset|gz|zst)(?:\.|$))|\.(?:deleted|reset)\..*\.zst$/;
const LEDGER_FILE = /^memory-extract(?:-\d{4}-\d{2})?\.jsonl$/;
const MEMORY_SCENE = { scope: 'memory', kind: 'memory', label: '记忆抽取' };

function transcriptRecord(event, agent, session, source, position, fallbackTime) {
  const m = event?.message;
  if (!m || typeof m !== 'object' || !['assistant', 'user', 'tool', 'toolResult'].includes(m.role)) return;
  const raw = m.usage ?? event.usage;
  if (m.role !== 'assistant' && !raw) return;
  const id = event.id ? 'id:' + event.id : source + ':' + position;
  const timestamp = Number.isFinite(m.timestamp) ? m.timestamp :
    typeof event.timestamp === 'string' ? Date.parse(event.timestamp) : fallbackTime;
  return {
    agent, source: 'session', dedupeKey: digest(agent + '\0' + session + '\0' + id),
    timestamp, provider: m.provider ?? event.provider, model: m.model ?? event.model, usage: normalizeUsage(raw),
  };
}

function compression(bytes, encoding) {
  if (encoding === 'zstd' || bytes[0] === 0x28 && bytes[1] === 0xb5 && bytes[2] === 0x2f && bytes[3] === 0xfd) return createZstdDecompress();
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return createGunzip();
}

async function statFile(file) {
  const s = await fs.lstat(file, { bigint: true });
  if (!s.isFile() || s.size > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('invalid source');
  const identity = [s.dev, s.ino, s.birthtimeNs].join(':');
  return { identity, size: Number(s.size), stamp: [identity, s.size, s.mtimeNs, s.ctimeNs].join(':') };
}

// Process plain, gzip and zstd streams with a bounded carry. Never retain a partial line in
// the cache. A non-newline-terminated last record invalidates the append shortcut.
async function readLines(source, decoder, onLine, offset = 0, hash = null) {
  let line = offset, bytes = 0, invalid = false, oversized = false, discard = false;
  const parts = [];
  function take(chunk) {
    if (discard || !chunk.length) return;
    if (bytes + chunk.length > LIMIT) {
      // Skip only this line. A terminating LF in the same chunk must not bypass the limit.
      oversized = discard = true;
      parts.length = bytes = 0;
      return;
    }
    parts.push(chunk);
    bytes += chunk.length;
  }
  function finish() {
    line++;
    if (discard) { discard = false; return; }
    if (!bytes) return;
    const input = (parts.length === 1 ? parts[0] : Buffer.concat(parts, bytes)).toString('utf8');
    parts.length = bytes = 0;
    if (!input.trim()) return;
    let event;
    try { event = JSON.parse(input); } catch { invalid = true; return; }
    if (!onLine(event, line)) invalid = true;
  }
  await pipeline(source, ...(decoder ? [decoder] : []), async stream => {
    for await (const chunk of stream) {
      if (hash) hash.update(chunk);
      let from = 0;
      while (from < chunk.length) {
        const end = chunk.indexOf(10, from);
        if (end === -1) { take(chunk.subarray(from)); break; }
        take(chunk.subarray(from, end));
        from = end + 1;
        finish();
        if (line % 512 === 0) await yieldLoop();
      }
    }
  });
  const closed = !bytes && !discard;
  if (!closed) finish();
  return { invalid, oversized, line, closed, hash: hash?.digest('hex') };
}

async function readFilePart(part, onLine, prior) {
  if (part.size === undefined) throw new Error('unavailable');
  if (!part.size) return { closed: true, line: 0, hash: digest('') };
  const handle = await fs.open(part.file, 'r');
  const stream = (start, end) => handle.createReadStream({ start, end, autoClose: false });
  try {
    const bytes = Buffer.alloc(4);
    await handle.read(bytes, 0, 4, 0);
    const decoder = compression(bytes);
    const hash = decoder ? null : createHash('sha256');
    if (prior) {
      if (!hash) return null;
      // Check the entire prefix on changed JSONL sources. A rewrite followed by growth
      // cannot be mistaken for an append even when inode, first and last lines match.
      if (prior.size) for await (const chunk of stream(0, prior.size - 1)) hash.update(chunk);
      if (hash.copy().digest('hex') !== prior.hash) return null;
    }
    const stats = await readLines(stream(prior?.size || 0, part.size - 1), decoder, onLine, prior?.line || 0, hash);
    return { ...stats, identity: part.identity, size: part.size };
  } finally { await handle.close(); }
}

async function readArchive(part, onLine) {
  if (part.file) return readFilePart(part, onLine);
  let chunks = part.chunks(), first = chunks.next().value;
  if (!first) throw new Error('archive_unavailable');
  const decoder = compression(first, part.encoding);
  // Large raw archives must contain a line break before the record limit. Check this
  // in SQLite to avoid buffering even a prefix of one unusably large JSON payload.
  let skipped = false;
  if (!decoder && part.size > LIMIT) {
    const pos = part.firstBreak();
    if (!pos) return { oversized: true };
    if (pos > LIMIT + 1) {
      if (pos === part.size) return { oversized: true };
      skipped = true;
      chunks = part.chunks(pos);
      first = chunks.next().value;
    }
  }
  async function* stream() {
    yield first;
    for (const chunk of chunks) { await yieldLoop(); yield chunk; }
  }
  const report = await readLines(Readable.from(stream(), { objectMode: false, highWaterMark: 65536 }),
    decoder, onLine, skipped ? 1 : 0);
  if (skipped) report.oversized = true;
  return report;
}

// The old IDs are sorted binary SHA-256 digests. Check membership in-place instead of
// materialising an entire history as JS strings for each small append.
function findId(packed, key) {
  let low = 0, high = packed.length / 32;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (packed.compare(key, 0, 32, mid * 32, mid * 32 + 32) < 0) low = mid + 1;
    else high = mid;
  }
  return low * 32;
}
function seenBefore(packed, hex) {
  if (!packed?.length) return false;
  const key = Buffer.from(hex, 'hex'), position = findId(packed, key);
  return position < packed.length && packed.compare(key, 0, 32, position, position + 32) === 0;
}
function packIds(seen, prior = Buffer.alloc(0)) {
  if (!seen.size) return prior;
  const out = Buffer.allocUnsafe(prior.length + seen.size * 32);
  let previous = 0, offset = 0;
  for (const hex of [...seen].sort()) {
    const until = prior.length ? findId(prior, Buffer.from(hex, 'hex')) : 0;
    if (until > previous) offset += prior.copy(out, offset, previous, until);
    offset += out.write(hex, offset, 32, 'hex');
    previous = until;
  }
  prior.copy(out, offset, previous);
  return out;
}

async function scan({ stateDir, ledgerDir, overrides, aliases, previous, records }) {
  const agents = [], sourceErrors = [], shards = new Map(), databases = new Set();
  const stats = { reused: 0, appended: 0, rebuilt: 0, decoded: 0 };
  // Bound retained dedupe evidence. Only appendable sessions and the memory ledger need old IDs.
  let remaining = 8 * 1024 * 1024;
  const fail = (agent, source, code) => {
    if (sourceErrors.length < 128) sourceErrors.push({ ...(agent ? { agent } : {}), source, code });
  };
  function publish(id, shard) {
    if (shard.ids && shard.ids.length > remaining) shard = { ...shard, ids: null };
    remaining -= shard.ids?.length ?? 0;
    shards.set(id, shard);
  }
  async function summarize(agent, session, group, reset = false) {
    const ledger = agent === null;
    const id = ledger ? 'memory' : digest(agent + '\0' + session);
    const scene = ledger ? MEMORY_SCENE : sceneFor(group.key, aliases);
    const old = reset ? null : previous?.shards.get(id);
    const { parts } = group;
    const fingerprints = parts.map(p => [p.source, p.name, p.stamp]);
    const stamp = digest(JSON.stringify(fingerprints));
    if (old?.stamp === stamp) {
      stats.reused++;
      publish(id, { ...old, scene });
      return;
    }
    const last = ledger || parts.length === 1 ? parts.at(-1) : null;
    const prefix = ledger ? digest(JSON.stringify(fingerprints.slice(0, -1))) : null;
    const nextMonth = ledger && prefix === old?.stamp;
    const append = old?.ids && old.cursor && last && (nextMonth || (
      last.source === 'sqlite' ? last.canAppend(old.cursor) :
      last.identity && old.cursor.identity === last.identity && last.size > old.cursor.size &&
        old.cursor.closed && old.cursor.hash && prefix === old.cursor.prefix));
    const prior = append ? old : null;
    const cells = createDailyCells(overrides, prior);
    const seen = new Set();
    let cursor = null, valid = true;
    for (const part of prior ? [last] : parts) {
      const { source } = part;
      const error = code => { valid = false; fail(agent, source, code); };
      function accept(event, position, fallbackTime) {
        stats.decoded++;
        let record;
        if (ledger) {
          if (event?.source !== 'memory-extract') return false;
          record = memoryUsageRecord(event, typeof event.id === 'string' && event.id ? event.id : null);
        } else {
          record = transcriptRecord(event, agent, session, source, position, fallbackTime);
          if (!record) return true;
        }
        const key = ledger && record.dedupeKey ? digest(record.dedupeKey) : record.dedupeKey;
        if (key && (seen.has(key) || seenBefore(prior?.ids, key))) return true;
        if (key) seen.add(key);
        if (records) records.push(record);
        else cells.add(record);
        return true;
      }
      try {
        if (source === 'sqlite') {
          let count = 0;
          for (const row of part.rows(prior?.cursor)) {
            if (row.too_large) { error('record_too_large'); continue; }
            let event;
            try {
              event = JSON.parse(row.event_json ?? zstdDecompressSync(row.event_zstd, { maxOutputLength: LIMIT }).toString('utf8'));
            } catch (e) { error(e.code === 'ERR_BUFFER_TOO_LARGE' ? 'record_too_large' : 'invalid_event_record'); continue; }
            accept(event, row.seq, row.created_at);
            if (++count % 256 === 0) await yieldLoop();
          }
          cursor = part.cursor;
        } else if (source === 'file' || ledger) {
          cursor = await readFilePart(part, accept, nextMonth ? undefined : prior?.cursor);
          if (cursor === null) return summarize(agent, session, group, true);
          cursor.prefix = prefix;
          if (cursor.invalid) error('invalid_json_records');
          if (cursor.oversized) error('record_too_large');
        } else {
          let report;
          try { report = await readArchive(part, accept); }
          catch (e) {
            if (!part.mirror || e.message === 'invalid custom price') throw e;
            error(e.message === 'archive_too_large' ? 'archive_too_large' : 'archive_decode_failed');
            report = await readFilePart({ file: part.mirror, ...await statFile(part.mirror) }, accept);
          }
          if (report.invalid) error('invalid_json_records');
          if (report.oversized) error('record_too_large');
        }
      } catch (e) {
        if (e.message === 'invalid custom price') throw e;
        error(e.message === 'archive_too_large' ? 'archive_too_large' : ledger ? 'ledger_read_failed' : source === 'sqlite' ? 'database_read_failed' :
          source === 'file' ? 'transcript_read_failed' : 'archive_decode_failed');
      }
    }
    if (prior) stats.appended++;
    else stats.rebuilt++;
    if (records) return;
    const reusable = valid && last && (cursor?.hash || cursor?.canAdvance) &&
      seen.size * 32 + (prior?.ids.length || 0) <= remaining;
    const ids = reusable ? packIds(seen, prior?.ids) : null;
    publish(id, { ...cells.finish(), scene, stamp: valid ? stamp : null, ids, cursor: reusable ? cursor : null });
  }
  async function filesIn(dir, agent, hasDb, grouped, skip = new Map()) {
    const ledger = agent === null;
    let list;
    try { list = await fs.readdir(dir, { withFileTypes: true }); }
    catch (e) {
      if (!(e.code === 'ENOENT' && (hasDb || ledger))) fail(agent, ledger ? 'memory-ledger' : 'sessions', ledger ? 'ledger_unavailable' : 'sessions_unavailable');
      return;
    }
    for (const entry of list.sort((a, b) => a.name.localeCompare(b.name))) {
      const name = entry.name;
      if (!entry.isFile() || !(ledger ? LEDGER_FILE : SESSION_FILE).test(name)) continue;
      if (skip.has(name)) {
        const archive = skip.get(name);
        if (!archive.file) archive.mirror = path.join(dir, name);
        continue;
      }
      const session = ledger ? 'memory' : name.split('.')[0], file = path.join(dir, name);
      try {
        const meta = await statFile(file);
        grouped(session).parts.push({ source: ledger ? 'memory-ledger' : 'file', name, file, ...meta });
      } catch { fail(agent, ledger ? 'memory-ledger' : 'file', ledger ? 'ledger_read_failed' : 'transcript_read_failed'); }
    }
  }
  let dirs = [];
  try { dirs = await fs.readdir(path.join(stateDir, 'agents'), { withFileTypes: true }); }
  catch { fail(null, 'agents', 'state_unavailable'); }
  for (const entry of dirs.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const agent = entry.name;
    agents.push(agent);
    const base = path.join(stateDir, 'agents', agent), dir = path.join(base, 'sessions');
    const groups = new Map(), skip = new Map();
    function grouped(session) {
      if (!groups.has(session)) groups.set(session, { parts: [] });
      return groups.get(session);
    }
    let db;
    try {
      try {
        db = await indexDatabase({ base, grouped, skip, statFile });
        if (db) databases.add(agent);
      } catch { groups.clear(); skip.clear(); fail(agent, 'sqlite', 'database_read_failed'); }
      await filesIn(dir, agent, !!db, grouped, skip);
      // Legacy file-based sessions. Read only the session ID -> key association, then let
      // the parsed index go. The canonical window and archive keys take precedence.
      if ([...groups.values()].some(g => g.key === undefined && g.parts.length)) {
        try {
          const file = path.join(dir, 'sessions.json');
          const { size } = await statFile(file);
          if (size <= LIMIT) {
            const index = JSON.parse(await fs.readFile(file, 'utf8'));
            for (const [key, item] of Object.entries(index)) {
              const group = groups.get(item?.sessionId);
              if (group && group.key === undefined) group.legacyKey = group.legacyKey === undefined || group.legacyKey === key ? key : null;
            }
          }
        } catch (e) { if (e.code !== 'ENOENT') fail(agent, 'sessions', 'session_index_unavailable'); }
      }
      let n = 0;
      for (const [session, group] of groups) {
        if (!group.parts.length) continue;
        if (group.key === undefined) group.key = group.legacyKey;
        await summarize(agent, session, group);
        if (++n % 64 === 0) await yieldLoop();
      }
    } finally { db?.close(); }
  }
  for (const agent of previous?.databases ?? []) {
    if (!databases.has(agent)) fail(agent, 'sqlite', 'database_unavailable');
  }
  if (ledgerDir) {
    const group = { parts: [] };
    await filesIn(ledgerDir, null, false, () => group);
    if (group.parts.length) await summarize(null, 'memory', group);
    else if (previous?.shards.has('memory')) fail(null, 'memory-ledger', 'ledger_unavailable');
  }
  return { shards, agents, sourceErrors, stats, databases };
}

export async function readUsageTranscripts({ stateDir }) {
  const records = [];
  const { agents, sourceErrors } = await scan({ stateDir, records });
  return { records, agents, sourceErrors };
}
export async function readDailyUsage(options) {
  return scan(options);
}

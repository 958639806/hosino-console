import path from 'node:path';
import { digest } from './usage-daily.mjs';

// Guard individual JSON records before they cross the SQLite/JS boundary. For embedded
// archives node:sqlite lacks blobopen, so bound native substr work as well as JS chunks.
export const USAGE_RECORD_BYTES = 16 * 1024 * 1024;
const CHUNK = 1024 * 1024;
const MAX_EMBEDDED = 64 * 1024 * 1024;

// OpenClaw keeps both current nodes and historical windows. Reading their narrow columns
// avoids loading entry_json or invoking a gateway method. An ambiguous window stays "other".
function mapKey(group, key) {
  if (typeof key !== 'string' || !key) return;
  group.key = group.key === undefined || group.key === key ? key : null;
}

export async function indexDatabase({ base, grouped, skip, statFile }) {
  const file = path.join(base, 'agent', 'openclaw-agent.sqlite');
  let identity;
  try { identity = await statFile(file); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true, allowExtension: false });
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-1024; BEGIN');
    const table = name => new Set(db.prepare('PRAGMA table_info(' + name + ')').all().map(c => c.name));
    const cols = table('transcript_events');
    if (!['session_id', 'seq', 'event_json'].every(c => cols.has(c))) throw new Error('unsupported_schema');
    const windows = table('session_windows'), nodes = table('session_nodes');
    if (windows.has('session_id') && windows.has('session_key')) {
      const stamp = windows.has('transcript_updated_at') ? 'transcript_updated_at' : 'NULL';
      for (const r of db.prepare('SELECT session_id, session_key, ' + stamp + ' AS updated FROM session_windows').iterate()) {
        const group = grouped(r.session_id);
        mapKey(group, r.session_key);
        group.updated = r.updated;
      }
    }
    if (nodes.has('session_key') && nodes.has('current_session_id')) {
      for (const r of db.prepare('SELECT current_session_id, session_key FROM session_nodes').iterate()) {
        mapKey(grouped(r.current_session_id), r.session_key);
      }
    }
    const rewrites = table('transcript_rewrite_watermarks');
    const tracked = rewrites.has('generation') && rewrites.has('session_id') && windows.has('transcript_updated_at');
    if (tracked) {
      for (const r of db.prepare('SELECT session_id, generation FROM transcript_rewrite_watermarks').iterate()) {
        grouped(r.session_id).generation = r.generation;
      }
    }
    // For schemas without a rewrite generation, a changed database must be re-read.
    // WAL commits do not necessarily change the mtime of the underlying database file.
    let wal = '';
    try { wal = (await statFile(file + '-wal')).stamp; } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const dbStamp = digest(identity.stamp + '/' + wal);
    const zstd = cols.has('event_zstd') ? 'event_zstd' : 'NULL';
    const declared = cols.has('event_utf8_bytes') ? 'event_utf8_bytes' : '0';
    const within = 'max(coalesce(octet_length(event_json), length(' + zstd + '), 0), coalesce(' +
      declared + ',0)) <= ' + USAGE_RECORD_BYTES;
    const selection = 'SELECT seq, NOT (' + within + ') AS too_large, CASE WHEN ' + within +
      ' THEN event_json END AS event_json, CASE WHEN event_json IS NULL AND ' + within +
      ' THEN ' + zstd + ' END AS event_zstd, ' + (cols.has('created_at') ? 'created_at' : 'NULL AS created_at') +
      ' FROM transcript_events WHERE session_id=?';
    const full = db.prepare(selection + ' ORDER BY seq');
    const tail = db.prepare(selection + ' AND seq>? ORDER BY seq');
    // This query uses the (session_id,seq) primary key. Avoid selecting JSON/Zstd payloads
    // from sessions with the same watermark, sequence range, count and update time.
    const meta = db.prepare('SELECT session_id, min(seq) AS first, max(seq) AS last, count(*) AS n FROM transcript_events GROUP BY session_id ORDER BY session_id');
    for (const { session_id: id, first, last, n } of meta.iterate()) {
      const group = grouped(id);
      const canAdvance = tracked && Number.isSafeInteger(group.updated) && last - first + 1 === n;
      const epoch = digest(JSON.stringify([identity.identity, group.generation ?? null, first]));
      const cursor = { epoch, last, n, canAdvance };
      const stamp = [epoch, last, n, group.updated, canAdvance ? '' : dbStamp];
      group.parts.push({
        source: 'sqlite', stamp, cursor,
        canAppend: old => canAdvance && old.canAdvance && epoch === old.epoch && last > old.last && n - old.n === last - old.last,
        rows: old => old ? tail.iterate(id, old.last) : full.iterate(id),
      });
    }
    async function archives(name, source) {
      const archive = table(name);
      if (!archive.size) return;
      const extra = ['session_key', 'encoding', 'storage', 'archive_sha256'].filter(k => archive.has(k));
      const select = ['session_id', 'archive_name', ...extra,
        "CASE WHEN typeof(archive_blob)='blob' THEN length(archive_blob) ELSE octet_length(archive_blob) END AS size"].join(', ');
      const where = ' FROM ' + name + ' WHERE session_id=? AND archive_name=?';
      // Some legacy identity archives are stored as SQLite TEXT even in a BLOB column.
      // Chunk boundaries and newline positions must use bytes, including for multibyte text.
      const chunk = db.prepare('SELECT substr(CAST(archive_blob AS BLOB), ?, ?) AS bytes' + where);
      const lf = db.prepare("SELECT instr(CAST(archive_blob AS BLOB), x'0A') AS pos" + where);
      for (const row of db.prepare('SELECT ' + select + ' FROM ' + name).iterate()) {
        const group = grouped(row.session_id), name = row.archive_name;
        mapKey(group, row.session_key);
        if (typeof name !== 'string' || /[\\/]/.test(name) || name === '.' || name === '..') throw new Error('invalid_archive');
        const part = { source, name, encoding: row.encoding, stamp: [identity.identity, row.archive_sha256 || dbStamp, row.encoding, row.storage] };
        if (row.storage && row.storage !== 'sqlite') {
          part.file = path.join(base, 'sessions', name);
          try { const stat = await statFile(part.file); part.size = stat.size; part.stamp.push(stat.stamp); }
          catch { part.stamp.push('unavailable'); }
        } else {
          part.stamp.push(row.size);
          part.size = row.size;
          part.firstBreak = () => lf.get(row.session_id, name)?.pos;
          part.chunks = function* (start = 0) {
            if (!Number.isSafeInteger(row.size) || row.size < 0) throw new Error('archive_unavailable');
            if (row.size > MAX_EMBEDDED) throw new Error('archive_too_large');
            for (let offset = start; offset < row.size; offset += CHUNK) {
              const length = Math.min(CHUNK, row.size - offset);
              const data = chunk.get(offset + 1, length, row.session_id, name)?.bytes;
              if (!data || data.byteLength !== length) throw new Error('archive_short_read');
              yield Buffer.from(data.buffer, data.byteOffset, data.byteLength);
            }
          };
        }
        group.parts.push(part);
        skip.set(name, part);
      }
    }
    await archives('session_transcript_archives', 'archive');
    await archives('session_transcript_cold_archives', 'cold_archive');
    return db;
  } catch (e) {
    db.close();
    throw e;
  }
}

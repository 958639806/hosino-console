// Shared, read-only OpenClaw log index. Only narrow, validated evidence enters the
// indexes. Paths, raw lines, error text and account IDs never enter source status.
import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { canCorrelateQqId, validQqLatencyTail } from "./qq-latency-tail.mjs";

const LOG = /^openclaw-(\d{4}-\d\d-\d\d)(?:\.\d{1,4})?\.log(?:\.\d{1,4})?$/;
const FLAGS = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0);
const CHUNK = 128 * 1024, MAX_LINE = 256 * 1024, MAX_FILES = 8, MAX_ENTRIES = 2048;
const DAY = 86_400_000;
const digest = (v, n = 24) => createHash("sha256").update(v).digest("hex").slice(0, n);
const clean = s => typeof s === "string" ? s.trim() : "";
const absolutePath = p => p === "~" ? os.homedir() : /^~[\\/]/.test(p) ? path.join(os.homedir(), p.slice(2)) : path.resolve(p);
const denied = e => ["EACCES", "EPERM"].includes(e?.code);
const regular = st => st.isFile() && !st.isSymbolicLink() && Number.isSafeInteger(st.size) && st.size >= 0;
const safeTime = (v, now) => Number.isSafeInteger(v) && v >= 1e12 && v <= now + 5 * 60_000;
const stamp = v => new Date(v + 8 * 3600e3).toISOString().slice(0, 10);

// An explicit path is authoritative. Automatic selection uses one directory at
// a time, so bind mounts and mirrored legacy files cannot multiply the counts.
function candidates(opts) {
  const env = opts.env ?? process.env;
  const explicit = clean(opts.logDir ?? env.OPENCLAW_LOG_DIR);
  if (explicit) return [{ source: "configured", dir: absolutePath(explicit) }];
  const config = clean(opts.configFile ?? env.OPENCLAW_CONFIG);
  const state = clean(opts.stateDir ?? env.OPENCLAW_STATE_DIR) || clean(env.OPENCLAW_HOME) ||
    (config ? path.dirname(config) : path.join(os.homedir(), ".openclaw"));
  const choices = [{ source: "state", dir: path.join(absolutePath(state), "logs") }];
  const legacy = clean(opts.legacyDir ?? "/tmp/openclaw");
  if (legacy && absolutePath(legacy) !== choices[0].dir) choices.push({ source: "legacy", dir: absolutePath(legacy) });
  return choices;
}

const sync = {
  list: p => fs.opendirSync(p),
  next: dir => dir.readSync(),
  close: dir => dir.closeSync(),
  stat: p => fs.lstatSync(p),
  open: p => fs.openSync(p, FLAGS),
  info: fd => fs.fstatSync(fd),
  read: (fd, buf, length, pos) => fs.readSync(fd, buf, 0, length, pos),
  done: fd => fs.closeSync(fd),
};
const asyncIO = {
  list: p => fs.promises.opendir(p),
  next: dir => dir.read(),
  close: dir => dir.close(),
  stat: p => fs.promises.lstat(p),
  open: p => fs.promises.open(p, FLAGS),
  info: fd => fd.stat(),
  read: async (fd, buf, length, pos) => (await fd.read(buf, 0, length, pos)).bytesRead,
  done: fd => fd.close(),
};

// The HTTP path awaits every filesystem operation. The sync adapter exists
// only for the legacy direct scan()/view() API and uses the same bounded reader.
function drive(iterator, io) {
  function step(method, value) {
    for (;;) {
      const item = iterator[method](value);
      if (item.done) return item.value;
      const [op, ...args] = item.value;
      try {
        value = io[op](...args);
        if (value?.then) return value.then(v => step("next", v), e => step("throw", e));
        method = "next";
      } catch (e) { method = "throw"; value = e; }
    }
  }
  return step("next");
}

function* inspect(choice) {
  const files = [];
  let dir, problem = null, newest = 0;
  try {
    dir = yield ["list", choice.dir];
    for (let n = 0; n <= MAX_ENTRIES; n++) {
      const entry = yield ["next", dir];
      if (!entry) break;
      if (n === MAX_ENTRIES) { problem = "bounded"; break; }
      const match = LOG.exec(entry.name);
      if (!match) continue;
      if (!entry.isFile() || entry.isSymbolicLink()) { problem = "unsafe_file"; continue; }
      files.push({ name: entry.name, day: match[1], file: path.join(choice.dir, entry.name) });
    }
  } catch (e) {
    problem = denied(e) ? "permission" : e?.code === "ENOENT" ? "missing" : "unreadable";
  } finally { if (dir) try { yield ["close", dir]; } catch {} }
  files.sort((a, b) => b.day.localeCompare(a.day) || a.name.length - b.name.length || a.name.localeCompare(b.name));
  if (files.length > MAX_FILES) { problem = "bounded"; files.length = MAX_FILES; }
  const present = [];
  for (const f of files) {
    try {
      const st = yield ["stat", f.file];
      if (!regular(st)) { problem = "unsafe_file"; continue; }
      if (st.size) newest = Math.max(newest, st.mtimeMs);
      present.push({ ...f, st });
    } catch (e) { problem = denied(e) ? "permission" : "unreadable"; }
  }
  return { ...choice, files: present, newest, problem };
}

const CLI_BLOCK = [
  [/account is on hold|claude\.ai\/restricted/i, "账号被暂停（on hold）"],
  [/organization has been disabled|account.*(disabled|suspended|banned)/i, "账号被停用"],
  [/not logged in|please run .*login|invalid api key|authentication_error|oauth token has expired/i, "未登录或登录失效"],
];
const prefix = /^(?:\[[A-Za-z0-9_.:-]{1,96}\]\s*){0,8}$/;
const messageId = x => typeof x === "string" && /^[^\s"'\\[\]]{1,256}$/.test(x) && x !== "unknown";
const hash16 = x => typeof x === "string" && /^[a-f0-9]{16}$/.test(x);
const duration = x => Number.isFinite(x) && x >= 0 && x <= DAY;
const elapsed = /^(.*?)\[qq-latency\] id=(\S+) group=([A-Za-z\d_-]{1,80}) phase=([a-z-]{1,48}) elapsedMs=(\d+)(?: |$)/;

function timing(message, row, at) {
  if (message.length > 2048) return;
  const accountId = row[2]?.accountId ?? row.accountId;
  if (accountId != null && !messageId(accountId)) return;
  const latency = elapsed.exec(message);
  if (latency) {
    const [, head, id, group, phase, ms] = latency;
    if (prefix.test(head) && messageId(id) && canCorrelateQqId(id) && duration(+ms) && head.length <= 256) {
      const extra = message.slice(latency[0].length).trim();
      if ((phase === "received" || phase === "first-partial" || phase === "qq-send-ok") &&
          !validQqLatencyTail(extra, phase)) return;
      const item={ id, group: group.toLowerCase(), phase, elapsed: +ms, at, prefix: head, accountId };
      if (phase === "qq-send-ok") {
        const send = /^sendMs=(\d{1,8})$/.exec(extra);
        if(send && +send[1]<=item.elapsed)item.sendMs=+send[1];
      }
      return item;
    }
    return;
  }
  const marker = "[qq-queue] ", i = message.indexOf(marker);
  if (i < 0 || i > 256 || !prefix.test(message.slice(0, i))) return;
  let q;
  try { q = JSON.parse(message.slice(i + marker.length)); } catch { return; }
  if (q?.schema === 1 && q.layer === "sdk" && q.phase === "preflight-end" && q.resolvedDisposition === "acquired" &&
      hash16(q.messageHash) && hash16(q.keyHash) && duration(q.waitMs)) {
    return { messageHash: q.messageHash, targetHash: q.keyHash, queueMs: Math.round(q.waitMs),
      preflightMs: q.waitMs, at, prefix: message.slice(0, i), accountId };
  }
}

function decode(line) {
  if (!line) return;
  let row;
  try { row = JSON.parse(line); }
  catch {
    // Legacy unstructured records must start with the gateway timestamp.
    const m = /^(\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)?)\s+(.+)$/.exec(line);
    if (!m) return;
    row = { time: m[1], message: m[2] };
  }
  if (!row || typeof row !== "object") return;
  const message = row.message ?? row[1] ?? row[0];
  const value = row.time ?? row._meta?.date ?? row.date;
  const at = Number.isSafeInteger(value) ? value : typeof value === "string" ? Date.parse(value) : NaN;
  return { at, row, message: typeof message === "string" ? message : "" };
}

const EMPTY = { status: "missing", source: null, files: 0, lastReadAt: null, lastLogAt: null,
  checkedAt: null, reason: "not_scanned", complete: false };

export function createConsoleLogs(opts = {}) {
  const { now = Date.now, minScanGapMs = 3000, staleAfterMs = 30 * 60_000 } = opts;
  const dirs = candidates(opts), cursors = new Map(), events = new Map(), stickers = new Map();
  const cli = Object.create(null), sinks = new Set();
  const limit = Math.max(1024, Math.min(16 << 20, opts.maxBytes ?? 4 << 20));
  let source = { ...EMPTY }, version = 0, pending = null, indexedFrom = null, truncatedUntil = 0;
  const markTruncated = () => { truncatedUntil = now() + 3 * DAY; };
  let scanSequence = 0, eventCount = 0, backlog = null, lastManualAt = null;

  function record(row, message, at, line, meta) {
    if (message.startsWith("[qq-group-followup-gate] fun") || message.startsWith("[qq-group-followup-gate] p")) {
      // Check serials distinguish identical decisions made for different groups
      // in the same millisecond. They restart with the gateway, so include time.
      const check = /^\[qq-group-followup-gate\] fun proactive result=[a-z_]{1,36} executed=(?:yes|no|unknown) hinted=(?:yes|no|unknown) sent=(?:yes|no|unknown) check=([a-f0-9]{12})$/.exec(message);
      const uid = digest(at + "\0" + (check ? "check:" + check[1] : message));
      for (const sink of sinks) sink.event(message, at, { ...meta, uid });
    }
    if (message.includes("[qq-latency]") || message.includes("[qq-queue]")) {
      const item = timing(message, row, at);
      if (item) {
        const key = item.messageHash || digest(item.id, 16);
        const bucket = events.get(key) || { records: new Map(), last: at, overflow: false };
        const id = digest(JSON.stringify(item));
        if (!bucket.records.has(id)) {
          if (bucket.records.size >= 48) { bucket.overflow = true; markTruncated(); }
          else { bucket.records.set(id, item); eventCount++; }
          bucket.last = Math.max(at, bucket.last);
          events.set(key, bucket);
          version++;
          while (events.size > 2048 || eventCount > 8192) {
            const key = events.keys().next().value;
            eventCount -= events.get(key).records.size;
            events.delete(key);
            markTruncated();
          }
        }
      }
    }
    if (message.includes("lurk sticker SENT")) {
      const m = /^(?:\[[\w.:-]{1,96}\]\s*){0,8}lurk sticker SENT\b.{0,1024}?\bfile=(\S{1,512})(?:\s|$)/.exec(message);
      const file = m && path.basename(m[1].replace(/["',]+$/, "").replaceAll("\\", "/"));
      if (file && /^[^\\/:*?"<>|\x00-\x1f]{1,240}\.(?:png|jpe?g|gif|webp)$/i.test(file)) {
        // Keep the historical sticker UID compatible with data/sticker-stats.json.
        const uid = "log:" + createHash("sha1").update(line).digest("hex").slice(0, 16);
        stickers.set(uid, { uid, file, at });
        if (stickers.size > 4096) { stickers.delete(stickers.keys().next().value); markTruncated(); }
      }
    }
    if (message.includes("failure: provider=") && stamp(at) >= stamp(now() - DAY)) {
      const m = /^(?:\[[\w.:-]{1,96}\]\s*){0,8}cli (?:terminal )?failure: provider=([a-z0-9-]{1,64})\b.{0,1024}?\berror=(.{0,300})/.exec(message);
      const hit = m && CLI_BLOCK.find(([re]) => re.test(m[2]));
      if (hit && (!cli[m[1]] || at >= cli[m[1]].at) && (cli[m[1]] || Object.keys(cli).length < 128)) {
        cli[m[1]] = { blocked: true, reason: hit[1], at,
          atText: new Date(at + 8 * 3600e3).toISOString().slice(5, 16).replace("T", " ") + "（新加坡时间）" };
      }
    }
  }

  function consume(c, bytes, end, last = false) {
    if (bytes.length > MAX_LINE) { c.problem = "oversize"; return; }
    if (bytes.length === 0) return;
    const line = bytes.toString("utf8");
    if (last && !line.trimStart().startsWith("{")) return false;
    const item = decode(line);
    if (!item || !safeTime(item.at, now())) {
      if (last) return false;
      if (line.trim()) c.problem ||= "invalid";
      return;
    }
    c.latest = Math.max(c.latest, item.at);
    c.lastRead = now();
    if (item.message) record(item.row, item.message, item.at, line, { name: c.name, end });
    return true;
  }

  function feed(c, block) {
    let start = 0;
    while (start < block.length) {
      const nl = block.indexOf(10, start);
      const part = block.subarray(start, nl < 0 ? block.length : nl);
      if (!c.skip && c.carry.length + part.length > MAX_LINE) {
        c.problem = "oversize"; c.skip = true; c.carry = Buffer.alloc(0);
      }
      if (!c.skip) {
        const full = c.carry.length ? Buffer.concat([c.carry, part]) : part;
        if (nl < 0) c.carry = Buffer.from(full);
        else consume(c, full, c.pos + nl + 1);
      }
      if (nl < 0) break;
      c.carry = Buffer.alloc(0);
      c.skip = false;
      start = nl + 1;
    }
    c.pos += block.length;
  }

  function* sample(fd, start, size) {
    if (!size) return "";
    const bytes = Buffer.allocUnsafe(size);
    const n = yield ["read", fd, bytes, size, start];
    if (n !== size) throw new Error("short_read");
    return digest(bytes);
  }

  function* scan() {
    const nowAt = now();
    const choices = [];
    for (const dir of dirs) {
      const probe = yield* inspect(dir);
      choices.push(probe);
      if (probe.newest && probe.newest >= nowAt - staleAfterMs) break;
    }
    const selected = choices.find(x => x.newest && x.newest >= nowAt - staleAfterMs) ||
      choices.find(x => x.newest) || choices.find(x => x.files.length) ||
      choices.find(x => x.problem && x.problem !== "missing") || choices[0];
    let problem = selected.problem, latest = 0, lastRead = 0, catchingUp = false;
    const budget = { remaining: limit };
    let block;
    const active = new Set();
    let bytes = 0, partial = false;
    for (const f of selected.files) {
      let fd = null;
      try {
        const stateId = st => [st.dev, st.ino, st.birthtimeMs].join("/");
        const fileId = stateId(f.st);
        const key = selected.source + ":" + f.name;
        active.add(key);
        let c = cursors.get(key);
        if (!c || c.id !== fileId || c.pos > f.st.size) c = null;
        const signature = st => [st.size, st.mtimeMs, st.ctimeMs].join("/");
        if (!c || c.signature !== signature(f.st) || c.pos < f.st.size) {
          if (budget.remaining <= 0) { catchingUp = true; continue; }
          fd = yield ["open", f.file];
          const st = yield ["info", fd];
          if (!regular(st) || stateId(st) !== fileId) { problem = "changed"; continue; }
          // A same-inode truncate-and-regrow can pass both length and inode
          // checks. Verify the consumed prefix and final bytes before resuming.
          // Same length plus a new modification time can hide an edit entirely
          // inside the file. The bounded reader and fingerprints make replay safe.
          if (c && c.pos && (c.pos > st.size || (c.pos === st.size && c.signature !== signature(st)) ||
              c.head !== (yield* sample(fd, 0, Math.min(64, c.pos))) ||
              c.tail !== (yield* sample(fd, Math.max(0, c.pos - 128), Math.min(128, c.pos))))) c = null;
          if (!c) c = { id: fileId, name: f.name, pos: 0, latest: 0, lastRead: 0,
            carry: Buffer.alloc(0), skip: false, problem: null };
          block ||= Buffer.allocUnsafe(CHUNK);
          while (c.pos < st.size && budget.remaining > 0) {
            const n = yield ["read", fd, block, Math.min(block.length, st.size - c.pos, budget.remaining), c.pos];
            if (!n) throw new Error("short_read");
            feed(c, block.subarray(0, n));
            budget.remaining -= n;
            bytes += n;
          }
          if (c.pos < st.size) catchingUp = true;
          else if (c.carry.length && consume(c, c.carry, c.pos, true)) c.carry = Buffer.alloc(0);
          c.head = yield* sample(fd, 0, Math.min(64, c.pos));
          c.tail = yield* sample(fd, Math.max(0, c.pos - 128), Math.min(128, c.pos));
          c.signature = signature(st);
          cursors.set(key, c);
        }
        latest = Math.max(latest, c.latest);
        lastRead = Math.max(lastRead, c.lastRead);
        if (c.latest && (!indexedFrom || f.day < indexedFrom)) indexedFrom = f.day;
        problem ||= c.problem;
        if (c.skip || c.carry.length) partial = true;
      } catch (e) { problem = denied(e) ? "permission" : "unreadable"; }
      finally { if (fd != null) try { yield ["done", fd]; } catch {} }
    }
    if (selected.files.length) {
      for (const key of cursors.keys()) if (!active.has(key)) cursors.delete(key);
    }
    for (const [id, b] of events) if (b.last < nowAt - 3 * DAY) {
      eventCount -= b.records.size;
      events.delete(id); version++;
    }
    for (const [k, v] of stickers) if (v.at < nowAt - 3 * DAY) stickers.delete(k);
    if (!events.size) indexedFrom = null;

    const checkedAt = now();
    const oldTime = source.lastLogAt;
    const lastLogAt = Math.max(latest, oldTime || 0) || null;
    let status, reason;
    if (catchingUp) { status = "partial"; reason = "catching_up"; }
    else if (!latest) {
      status = oldTime ? "stale" : "missing";
      reason = problem || (partial ? "pending_line" : "empty");
    } else if (latest < checkedAt - staleAfterMs || latest < oldTime) {
      status = "stale"; reason = problem || "expired";
    } else if (problem || partial || checkedAt < truncatedUntil) {
      status = "partial"; reason = problem || (partial ? "pending_line" : "bounded");
    } else { status = "ready"; reason = null; }
    source = { status, source: selected.files.length || selected.source === "configured" ? selected.source : (source.source || null),
      files: selected.files.length, lastReadAt: Math.max(lastRead, source.lastReadAt || 0) || null, lastLogAt, checkedAt, reason,
      complete: status === "ready" };
    scanSequence++;
    for (const sink of sinks) sink.finish?.({ ...source });
    opts.onScan?.({ bytes, files: selected.files.length, sequence: scanSequence });
    return { ...source };
  }

  function failed() {
    source = { ...source, status: source.lastLogAt ? "stale" : "missing", checkedAt: now(),
      reason: "unreadable", complete: false };
    return { ...source };
  }
  function status() {
    if (source.status === "ready" && source.lastLogAt < now() - staleAfterMs)
      return { ...source, status: "stale", complete: false, reason: "expired" };
    return { ...source };
  }
  const due = force => force || source.checkedAt == null || source.reason === "catching_up" ||
    now() < source.checkedAt || now() - source.checkedAt >= minScanGapMs;
  function continueReading(result, left) {
    // Keep cold HTTP reads short. Drain up to 16 chunks in the background with
    // a pause between passes. A constantly expanding log cannot pin the loop.
    if (opts.background && !backlog && result.reason === "catching_up" && left > 0) {
      backlog = setTimeout(() => {
        backlog = null;
        if (source.reason === "catching_up") void refresh({ force: true, left: left - 1 });
      }, 75);
      backlog.unref?.();
    }
    return result;
  }
  function refresh({ force = false, left = 15, manual = false } = {}) {
    // Share one explicit reread allowance across all sessions. An active
    // read satisfies the request, and the normal byte and backlog limits apply.
    if (manual === true) {
      const t = now();
      if (lastManualAt !== null && t >= lastManualAt && t - lastManualAt < 1500)
        return pending ?? Promise.resolve(status());
      lastManualAt = t;
      force = true;
    }
    if (pending) return pending;
    if (!due(force)) return Promise.resolve(status());
    pending = Promise.resolve().then(() => drive(scan(), { ...asyncIO, ...opts.io }))
      .catch(failed).then(result => continueReading(result, left)).finally(() => { pending = null; });
    return pending;
  }
  function refreshSync({ force = false } = {}) {
    if (pending || !due(force)) return status();
    try { return drive(scan(), sync); } catch { return failed(); }
  }
  function recordsFor(id, date) {
    if (!messageId(id)) return [];
    const bucket = events.get(digest(id, 16));
    if (!bucket || bucket.overflow) return [];
    return [...bucket.records.values()].filter(r => (r.id == null || r.id === id) &&
      (!Number.isSafeInteger(date) || Math.abs(r.at - date) <= DAY));
  }
  return {
    status, refresh, refreshSync, recordsFor,
    // Keep the same overflow boundary as recordsFor(). Never expose the raw buckets through an API.
    timingBuckets() { return Array.from(events.values(), b => b.overflow ? null : Array.from(b.records.values())); },
    get version() { return version; }, get from() { return indexedFrom; },
    cliHealth: () => {
      const since = stamp(now() - DAY);
      for (const key of Object.keys(cli)) if (stamp(cli[key].at) < since) delete cli[key];
      return cli;
    },
    stickerEvents: () => [...stickers.values()],
    onPersona(sink) { sinks.add(sink); return () => sinks.delete(sink); },
  };
}

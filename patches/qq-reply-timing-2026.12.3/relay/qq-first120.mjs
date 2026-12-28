// Passive, opt-in observer for an already authorized WebSocket relay.
// The host owns the grant, route, stream, user receipt and native turn.
import { createHash } from "node:crypto";
import { isPromise } from "node:util/types";

const MODEL = "gpt-6-luna";
const MAX_MS = 180000;
const MAX_TEXT = 65536;
const metrics = [
  "responses_duration_excl_engine_and_client_tool_time_ms", "engine_service_total_ms",
  "engine_iapi_ttft_total_ms", "engine_service_ttft_total_ms",
];
const digest = (s, enc = "utf8") => createHash("sha256").update(s, enc).digest("hex");
const short = s => digest(s).slice(0, 16);
// Avoid storing sliced host strings in the process-wide RegExp match state.
const hex = "0123456789abcdef";
function matches(s, allowed, max, prefix = "") {
  if (typeof s !== "string" || !s.startsWith(prefix) || s.length <= prefix.length || s.length > max) return false;
  for (let i = prefix.length; i < s.length; i++) if (!allowed(s[i])) return false;
  return true;
}
const validId = s => matches(s, c => (c >= "0" && c <= "9") || (c >= "A" && c <= "Z") ||
  (c >= "a" && c <= "z") || "_.:-".includes(c), 256);
const uuid = (s, mixedCase = false) => typeof s === "string" && s.length === 36 &&
  [8, 13, 18, 23].every(i => s[i] === "-") && group((mixedCase ? s.toLowerCase() : s).replaceAll("-", ""));
const epoch = n => Number.isSafeInteger(n) && n >= 1e12 && n < 1e13;
const tick = n => Number.isFinite(n) && n >= 0;
const round = n => Math.round(n * 1000) / 1000;
const quantity = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e6 ? n : null;
const group = id => id?.length === 32 && matches(id, c => hex.includes(c), 32);
const message = m => m?.type === "message" && m.role === "assistant" &&
  (m.phase == null || m.phase === "final_answer") && Array.isArray(m.content);
const textHash = s => typeof s === "string" && s.length > 0 && s.length <= MAX_TEXT &&
  s.isWellFormed() ? digest(s, "utf16le") : null;

const sourceKeys = ["kind", "channel", "accountId", "thinking", "groupId", "sessionKey",
  "runId", "messageId", "threadId", "generation", "signal"];
const dispatchKeys = ["source", "runId", "threadId", "generation", "kind", "protocol", "model", "turnId", "signal"];
const snapshot = (obj, keys) => obj && Object.isFrozen(obj) &&
  keys.every(key => Object.hasOwn(Object.getOwnPropertyDescriptor(obj, key) ?? {}, "value"));

function eligible(s, d, groups) {
  return snapshot(s, sourceKeys) && snapshot(d, dispatchKeys) && d.source === s &&
    s.kind === "external-user-text" && s.channel === "qqbot" && s.accountId === "default" &&
    s.thinking === "off" && group(s.groupId) && groups.has(s.groupId) &&
    s.sessionKey === "agent:main:qqbot:group:" + s.groupId &&
    matches(s.runId, c => c >= "!" && c <= "~", 256, "ROBOT") &&
    s.messageId === s.runId && d.runId === s.runId &&
    uuid(s.threadId, true) && d.threadId === s.threadId &&
    typeof s.generation === "string" && s.generation.length > 0 &&
    s.generation.length <= 512 && d.generation === s.generation &&
    d.kind === "turn" && d.protocol === "websocket" && d.model === MODEL &&
    uuid(d.turnId) &&
    s.signal instanceof AbortSignal && d.signal instanceof AbortSignal &&
    !s.signal.aborted && !d.signal.aborted;
}

function finalHash(item, row) {
  if (!message(item) || (item.status != null && item.status !== "completed") ||
      !validId(item.id) || digest(item.id) !== row.item ||
      item.content.length !== 1 || item.content[0]?.type !== "output_text") return null;
  return textHash(item.content[0].text);
}

// Inspect only the objects decoded by the host. An unknown frame invalidates
// this sample. No raw frame, delta, ID or text digest is sent to the logger.
function observe(row, event, now) {
  if (row.send == null || row.terminal != null || ++row.frames > 128) return false;
  row.first ??= now;
  const { type, response: r, sequence_number: seq } = event;
  if ((event.model != null && event.model !== MODEL) || (r?.model != null && r.model !== MODEL) ||
      event.error != null || r?.error != null || r?.incomplete_details != null) return false;
  if (seq != null) {
    if (!Number.isSafeInteger(seq) || seq < 0 || seq <= row.seq) return false;
    if (row.seq >= 0 && seq !== row.seq + 1) row.incomplete = true;
    row.seq = seq;
  }
  for (const value of [event.response_id, r?.id]) {
    if (value == null) continue;
    if (!validId(value)) return false;
    const id = digest(value);
    if (row.response && row.response !== id) return false;
    row.response = id;
  }
  if (type === "responsesapi.websocket_timing") {
    if (row.metricsSeen) {
      row.metricsAmbiguous = true;
      row.metrics = null;
      return true;
    }
    row.metricsSeen = true;
    const m = event.timing_metrics;
    if (m && typeof m === "object" && !Array.isArray(m)) {
      row.metrics = metrics.map(key => {
        const n = Object.hasOwn(m, key) ? m[key] : null;
        return tick(n) && n <= MAX_MS ? round(n) : null;
      });
    }
    return true;
  }
  if (type === "response.created") {
    if (row.created != null || !validId(r?.id) || r.model !== MODEL || r.status !== "in_progress" ||
        !Array.isArray(r.output) || r.output.length !== 0) return false;
    row.created = now;
    return true;
  }
  if (row.created == null) return false;
  if (type === "response.in_progress") {
    if (row.added != null || (r?.status != null && r.status !== "in_progress")) return false;
    row.progress ??= now;
    return true;
  }
  if (type === "response.completed") {
    if (row.done == null || !validId(r?.id) || r.model !== MODEL || r.status !== "completed" ||
        !Array.isArray(r.output) || r.output.length !== 1 || finalHash(r.output[0], row) !== row.final)
      return false;
    row.terminal = now;
    const u = r.usage;
    row.usage = [u?.input_tokens, u?.input_tokens_details?.cached_tokens,
      u?.output_tokens, u?.output_tokens_details?.reasoning_tokens].map(quantity);
    row.tier = ["auto", "default", "priority", "flex", "scale"].includes(r.service_tier) ? r.service_tier : null;
    row.final = null;
    return true;
  }
  if (event.output_index !== 0 || row.done != null ||
      (event.item_id != null && event.item?.id != null && event.item_id !== event.item.id)) return false;
  const item = event.item;
  if (type === "response.output_item.added") {
    if (row.added != null || !message(item) || item.content.length || !validId(item.id) ||
        (item.status != null && item.status !== "in_progress")) return false;
    row.item = digest(item.id);
    row.added = now;
    return true;
  }
  if (row.added == null) return false;
  if (type === "response.output_item.done") {
    const final = finalHash(item, row);
    if (!final || (row.closedHash && row.closedHash !== final)) return false;
    if (!row.stream || row.stream.digest("hex") !== final) row.incomplete = true;
    row.stream = row.closedHash = null;
    row.final = final;
    row.done = now;
    return true;
  }
  if (event.content_index !== 0 || !validId(event.item_id) || digest(event.item_id) !== row.item)
    return false;
  if (type === "response.content_part.added") {
    if (row.part || row.deltaSeen || row.closedHash ||
        event.part?.type !== "output_text" || event.part.text !== "") return false;
    row.part = true;
    return true;
  }
  if (type === "response.output_text.delta") {
    if (row.closedHash || typeof event.delta !== "string") return false;
    row.deltaSeen = true;
    row.chars += event.delta.length;
    if (row.chars > MAX_TEXT) return false;
    if (event.delta.length) {
      row.text ??= now;
      // Hash UTF-16 code units so a surrogate pair can span two deltas.
      row.stream ??= createHash("sha256");
      row.stream.update(event.delta, "utf16le");
    }
    return true;
  }
  if (type === "response.content_part.done" || type === "response.output_text.done") {
    const part = type === "response.content_part.done";
    if (row.partDone || (!part && row.closedHash) || (part && event.part?.type !== "output_text"))
      return false;
    const hash = textHash(part ? event.part.text : event.text);
    if (!hash || (row.closedHash && row.closedHash !== hash)) return false;
    row.closedHash = hash;
    row.partDone = part;
    return true;
  }
  return false;
}

function serialize(r, now, wall) {
  const partial = r.incomplete || r.text == null;
  const estimated = Math.round(r.wall + r.received - r.prepared);
  const stable = epoch(estimated) && Math.abs((wall - r.wall) - (now - r.prepared)) < 30;
  const offsets = [r.prepareStart, r.prepared, r.uploadWait, r.uploadReady, r.send, r.sent, r.first,
    r.created, r.progress, r.added, partial ? null : r.text, r.done, r.terminal, r.delivered]
    .map(t => t == null ? null : round(t - r.received));
  return "[qq-first120] " + JSON.stringify({
    v: 1, source: r.source, nativeTurn: r.nativeTurn, ordinal: r.ordinal,
    receivedWallMs: stable ? estimated : null, bytes: r.bytes, compressedRequested: r.compressed,
    offsets, plain: true, partial, metricsSeen: r.metricsSeen, metricsAmbiguous: r.metricsAmbiguous,
    metrics: r.incomplete ? null : r.metrics, usage: r.usage, tier: r.tier,
  });
}

// Create once at gateway initialization. Missing configuration leaves it inert.
// isCurrent must attest the original pair using the host's live grant state.
const noop = () => {};
// The relay cannot await instrumentation. Consume a mistaken async callback's
// rejection and keep its result out of both timing and permission decisions.
function sync(value) {
  if (!isPromise(value)) return value;
  Promise.prototype.then.call(value, undefined, noop);
  return undefined;
}
const inert = Object.freeze({ prepared: noop, mark: noop, event: noop, cancel: noop, stop: noop });
export function createQqFirst120(options) {
  try { return initialize(options); } catch { return inert; }
}

function initialize({
  allowedGroups, expiresAt, isCurrent, writeLine,
  now: monotonic = () => performance.now(), wall: wallClock = Date.now,
} = {}) {
  const now = () => sync(monotonic()), wall = () => sync(wallClock());
  const groups = new Set(Array.isArray(allowedGroups) && allowedGroups.every(group) ? allowedGroups : []);
  const start = now(), startedAt = wall();
  const deadline = epoch(expiresAt) && epoch(startedAt) && tick(start)
    ? start + Math.min(4 * 3600000, expiresAt - startedAt) : 0;
  if (!groups.size || !epoch(expiresAt) || !epoch(startedAt) || !tick(start) || deadline <= start ||
      typeof isCurrent !== "function" || typeof writeLine !== "function") return inert;
  let enabled = true, pending = 0;
  const active = new WeakMap(), sources = new Map(), turns = new Map();

  function open(at, time) {
    if (enabled && (!tick(at) || at < start || at >= deadline ||
        !epoch(time) || time < startedAt || time >= expiresAt)) stop();
    return enabled;
  }

  function current(s, d) {
    return sync(isCurrent(s, d)) === true;
  }

  function cancel(d) {
    const row = active.get(d);
    if (!row) return;
    active.delete(d);
    pending--;
    row.signal.removeEventListener("abort", row.abort);
    row.stream = row.final = row.closedHash = null;
  }

  function prepared(s, d, timing) {
    try {
      if (!enabled || (sources.size >= 8 && !pending)) return;
      if (active.has(d)) return cancel(d);
      const at = now(), time = wall();
      if (!open(at, time) || !eligible(s, d, groups) || !current(s, d) ||
          !enabled || s.signal.aborted || d.signal.aborted) return;
      const source = short(s.runId), nativeTurn = short(d.turnId);
      if (sources.has(source) || turns.has(nativeTurn)) {
        // Never keep an in-flight sample when a retry makes it ambiguous.
        sources.get(source)?.deref()?.abort();
        turns.get(nativeTurn)?.deref()?.abort();
        return;
      }
      const { received, prepareStart } = timing;
      if (sources.size >= 8 || !tick(received) || !tick(prepareStart) ||
          received < start || received > prepareStart || prepareStart > at || at - received > MAX_MS)
        return;
      const row = {
        source, nativeTurn, ordinal: sources.size + 1, received, prepareStart, prepared: at,
        last: at, wall: time, frames: 0, chars: 0, seq: -1, metrics: null,
        metricsSeen: false, metricsAmbiguous: false, incomplete: false,
        signal: AbortSignal.any([s.signal, d.signal]), abort: () => cancel(d),
      };
      active.set(d, row);
      pending++;
      sources.set(source, new WeakRef(row));
      turns.set(nativeTurn, new WeakRef(row));
      row.signal.addEventListener("abort", row.abort, { once: true });
    } catch { cancel(d); }
  }

  function record(d, stage, data) {
    const r = active.get(d);
    if (!r) return;
    try {
      const at = now(), time = wall();
      if (!open(at, time) || r.signal.aborted || at < r.last || at - r.received > MAX_MS)
        return cancel(d);
      r.last = at;
      if (stage === "event") {
        if (!observe(r, data, at)) cancel(d);
        return;
      }
      if (stage === "uploadWait" && r.uploadWait == null) {
        r.uploadWait = at;
        return;
      }
      if (stage === "uploadReady" && r.uploadWait != null && r.uploadReady == null) {
        r.uploadReady = at;
        return;
      }
      if (stage !== "send" && stage !== "sent" && stage !== "delivered") return cancel(d);
      if (!current(d.source, d) || r.signal.aborted || active.get(d) !== r || !enabled)
        return cancel(d);
      if (stage === "send") {
        if (r.uploadReady == null || r.send != null || !Number.isSafeInteger(data.bytes) ||
            data.bytes < 1 || data.bytes > 33554432 || typeof data.compressedRequested !== "boolean")
          return cancel(d);
        r.send = at;
        r.bytes = data.bytes;
        r.compressed = data.compressedRequested;
        return;
      }
      // Only successful callbacks reach these hooks. Either may finish first.
      if (r.send == null || r[stage] != null || (stage === "delivered" && r.terminal == null))
        return cancel(d);
      r[stage] = at;
      if (r.sent == null || r.delivered == null) return;
      cancel(d);
      if (open(now(), wall()) && !r.signal.aborted) writeLine(serialize(r, at, time))?.catch?.(() => {});
    } catch { cancel(d); }
  }

  function stop() {
    enabled = false;
    for (const ref of sources.values()) ref.deref()?.abort();
    groups.clear();
    sources.clear();
    turns.clear();
  }

  return Object.freeze({
    prepared, cancel, stop,
    mark: (d, stage, data) => record(d, stage, data),
    event: (d, event) => record(d, "event", event),
  });
}

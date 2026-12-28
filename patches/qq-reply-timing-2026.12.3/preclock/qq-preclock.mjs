// Opt-in observation only. The host retains its source identity, policy,
// historical reads, dispatch, cancellation and logging infrastructure.
import { createHash } from "node:crypto";
import { isPromise, isProxy } from "node:util/types";

export const preclockFields = Object.freeze([
  "sourceMs", "scopeMs", "workspaceMs", "mediaMs", "sessionMs", "modelMs",
  "directivesMs", "inlineMs", "resolverTailMs", "rebindMs", "preparedMs",
  "runtimeScopeMs", "admissionMs", "skillsMs", "thinkingMs", "embeddedMs",
  "accountMs", "runnerMs", "queuePromptMs", "routeMs", "imagesMs", "cronMs",
]);

const noop = () => {};
const disabled = Object.freeze({
  begin: noop, mark: noop, skipRuntime: noop,
  beginHistory: noop, finishHistory: noop, cancel: noop, stop: noop,
});
const skip = Symbol("unmeasured runtime scope");
const round = ms => Math.round(ms * 1000) / 1000;
const epoch = n => Number.isSafeInteger(n) && n >= 1e12 && n < 1e13;
const tick = n => Number.isFinite(n) && n >= 0;

// Treat a Promise as an invalid synchronous result. An accidental rejected
// callback must not turn a missing observation into an unhandled rejection.
function sync(value) {
  if (!isPromise(value)) return value;
  Promise.prototype.then.call(value, undefined, noop);
}

// Read only explicit data properties. Never walk the incoming message body,
// invoke metadata accessors, or run a regular expression on raw identifiers.
function own(obj, key) {
  const d = Object.getOwnPropertyDescriptor(obj, key);
  if (d && Object.hasOwn(d, "value")) return d.value;
  if (d) throw new TypeError();
  const proto = Object.getPrototypeOf(obj);
  if (proto && proto !== Object.prototype && proto !== Array.prototype) throw new TypeError();
  if (key in obj) throw new TypeError();
}
function validGroup(s) {
  if (typeof s !== "string" || s.length !== 32) return false;
  for (const c of s) if (!(c >= "0" && c <= "9" || c >= "a" && c <= "f")) return false;
  return true;
}
function validRun(s) {
  if (typeof s !== "string" || s.length < 6 || s.length > 256 || !s.startsWith("ROBOT")) return false;
  for (let i = 5; i < s.length; i++) {
    const c = s[i];
    if (!(c >= "0" && c <= "9" || c >= "a" && c <= "z" || c >= "A" && c <= "Z" ||
        "._:+/=-".includes(c))) return false;
  }
  return true;
}
function sourceKey(s, groups) {
  if (!s || typeof s !== "object" || isProxy(s) || !Object.isFrozen(s)) return;
  const group = own(s, "groupId"), run = own(s, "runId"), generation = own(s, "generation");
  if (own(s, "kind") !== "external-user-text" || own(s, "channel") !== "qqbot" ||
      own(s, "accountId") !== "default" || !groups.has(group) ||
      own(s, "sessionKey") !== "agent:main:qqbot:group:" + group ||
      !validRun(run) || own(s, "messageId") !== run ||
      typeof generation !== "string" || !generation.length || generation.length > 512) return;
  return createHash("sha256").update(run, "utf8").digest("hex").slice(0, 16);
}
function aborted(s) {
  const signal = own(s, "signal");
  if (signal === undefined) return false;
  if (!signal || isProxy(signal) || !(signal instanceof AbortSignal)) return true;
  return Object.getOwnPropertyDescriptor(AbortSignal.prototype, "aborted").get.call(signal);
}

export function createQqPreclock(options) {
  try {
    if (!options || typeof options !== "object" || isProxy(options)) return disabled;
    const list = own(options, "allowedGroups"), limit = own(options, "limit");
    const expires = own(options, "expiresAt"), current = own(options, "isCurrent");
    const write = own(options, "writeLine");
    const suppliedWall = own(options, "wall"), suppliedNow = own(options, "now");
    const wall = suppliedWall === undefined ? Date.now : suppliedWall;
    const now = suppliedNow === undefined ? () => performance.now() : suppliedNow;
    if (isProxy(list) || !Array.isArray(list) || list.length < 1 || list.length > 2 ||
        !Number.isInteger(limit) || limit < 1 || limit > 8 || !epoch(expires) ||
        ![current, write, wall, now].every(fn => typeof fn === "function")) return disabled;
    const groups = new Set(), prefixes = new Set();
    for (let i = 0; i < list.length; i++) {
      const group = own(list, i);
      if (!validGroup(group) || prefixes.has(group.slice(0, 6))) return disabled;
      groups.add(group);
      prefixes.add(group.slice(0, 6));
    }
    const origin = sync(now()), loaded = sync(wall());
    if (!epoch(loaded) || !tick(origin)) return disabled;
    const ttl = expires - loaded;
    if (ttl <= 0 || ttl > 4 * 60 * 60 * 1000) return disabled;

    // Two separate budgets. The map holds at most twice the configured
    // limit, with only a short digest, timing values and completion state.
    const seen = new Map(), left = { front: limit, history: limit };
    let live = new WeakMap(), cancelled = new WeakSet();
    let stopped = false, busy = false, lastTick = origin, lastWall = loaded;
    function stop() {
      stopped = true;
      seen.clear();
      live = new WeakMap();
      cancelled = new WeakSet();
    }
    function discard(row) {
      row.closed = true;
      row.front = row.history = null;
    }
    function pending() {
      for (const row of seen.values()) if (row.front || row.history) return true;
      return false;
    }
    function cancel(s) {
      if (stopped || !s || typeof s !== "object") return;
      cancelled.add(s);
      const row = live.get(s);
      if (row) discard(row);
    }
    function clock() {
      const t = sync(now()), w = sync(wall());
      if (!tick(t) || !epoch(w) || t < lastTick || w < lastWall ||
          w >= expires || t - origin >= ttl) {
        stop();
        return;
      }
      lastTick = t;
      lastWall = w;
      return { t, w };
    }

    // Recheck host ownership synchronously on each event. No timer, listener,
    // retry, raw ID, user content or request object is retained by the adapter.
    function visit(s, channel, opening, operation) {
      if (stopped || busy || cancelled.has(s)) return;
      busy = true;
      try {
        let row = live.get(s);
        if (row?.closed || (!opening && !row?.[channel])) return;
        if (opening && row?.[channel] !== undefined) {
          row[channel] = null;
          return;
        }
        let key;
        if (!row) {
          // Once this channel is full, only a replay of an in-flight source
          // still needs attention. Never keep hashing traffic after sampling.
          if (!left[channel] && !pending()) return;
          if (!clock() || stopped || cancelled.has(s)) return;
          key = sourceKey(s, groups);
          if (!key) return;
          const prior = seen.get(key);
          if (prior) {
            discard(prior);
            return;
          }
        }
        if (opening && !left[channel]) return;
        const point = clock();
        if (!point || stopped || cancelled.has(s)) return;
        if (own(s, "fresh") !== true || aborted(s) || sync(current(s)) !== true) return cancel(s);
        const checked = clock();
        if (!checked || stopped || cancelled.has(s) || aborted(s) ||
            checked.t - point.t > 30 || checked.w - point.w > 30) return cancel(s);
        if (!row) {
          row = { key, closed: false };
          live.set(s, row);
          seen.set(key, row);
        }
        if (opening) left[channel]--;
        operation(row, point);
      } catch {
        cancel(s);
      } finally {
        busy = false;
      }
    }
    function start(s, channel) {
      visit(s, channel, true, (row, { t, w }) => {
        row[channel] = channel === "front"
          ? { t, w, last: t, next: 0, parts: Object.create(null) }
          : { t, w };
      });
    }
    function duration(sample, point, max) {
      const ms = point.t - sample.t;
      if (ms >= 0 && ms <= max && Math.abs(point.w - sample.w - ms) <= 100) return round(ms);
    }
    function emit(tag, data) {
      try { sync(write(tag + JSON.stringify(data))); }
      catch { /* The observation is already sealed. Never retry a failed sink. */ }
    }
    function mark(s, field) {
      visit(s, "front", false, (row, point) => {
        const sample = row.front, name = preclockFields[sample.next];
        const totalMs = duration(sample, point, 120000);
        if (totalMs === undefined || (field === skip ? name !== "runtimeScopeMs" : field !== name)) {
          row.front = null;
          return;
        }
        sample.parts[name] = field === skip ? null : round(point.t - sample.last);
        sample.last = point.t;
        if (++sample.next !== preclockFields.length) return;
        row.front = null;
        emit("[qq-preclock128] ", { v: 1, sourceHash: row.key, wall: sample.w, totalMs, ...sample.parts });
      });
    }
    function finishHistory(s, coldAccepted, hotAccepted) {
      visit(s, "history", false, (row, point) => {
        const elapsedMs = duration(row.history, point, 180000);
        row.history = null;
        if (elapsedMs === undefined || typeof coldAccepted !== "boolean" ||
            typeof hotAccepted !== "boolean" || (coldAccepted && hotAccepted)) return;
        emit("[qq-history-fast-v1] ", { sourceH: row.key, coldAccepted, hotAccepted, elapsedMs });
      });
    }
    return Object.freeze({
      begin: s => start(s, "front"), mark, skipRuntime: s => mark(s, skip),
      beginHistory: s => start(s, "history"), finishHistory, cancel, stop,
    });
  } catch {
    return disabled;
  }
}

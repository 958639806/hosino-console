"use strict";

// Optional connector hooks. The host keeps its queue, session, callbacks and grants.
// writeLine receives the complete journal MESSAGE including the two logger tags.
const { isPromise, isProxy } = require("node:util/types");
const { createHash } = require("node:crypto");
const key = id => createHash("sha256").update(id, "utf8").digest("hex");
const epoch = n => Number.isSafeInteger(n) && n >= 1e12 && n < 1e13;
const tick = n => Number.isFinite(n) && n >= 0;
const inert = Object.freeze({ received() {}, firstPartial() {}, cancel() {}, stop() {} });

// Avoid RegExp legacy match state retaining IDs or their backing strings.
function validGroup(id) {
  if (typeof id !== "string" || id.length !== 32) return false;
  for (let i = 0; i < 32; i++) if (!"0123456789abcdef".includes(id[i])) return false;
  return true;
}

function validRun(id) {
  if (typeof id !== "string" || id.length < 6 || id.length > 256 || !id.startsWith("ROBOT")) return false;
  for (let i = 5; i < id.length; i++) {
    const n = id.charCodeAt(i);
    if (!(n >= 48 && n <= 57 || n >= 65 && n <= 90 || n >= 97 && n <= 122 ||
      "._:+/=-".includes(id[i]))) return false;
  }
  return true;
}

// Hooks are synchronous. A promise cannot authorize a sample. Drain accidental
// asynchronous rejections so diagnostics cannot take down a running connector.
function sync(value) {
  if (!isPromise(value)) return value;
  Promise.prototype.then.call(value, undefined, () => {});
}

function fields(o, keys) {
  if (!o || typeof o !== "object" || isProxy(o) || !Object.isFrozen(o)) return false;
  return keys.every(k => Object.hasOwn(Object.getOwnPropertyDescriptor(o, k) ?? {}, "value"));
}

function createQqIngress(options = {}) {
  try {
    const { allowedGroups, expiresAt, limit, isCurrent, writeLine,
      wall: getWall = Date.now, now: getNow = () => performance.now() } = options;
    const wall = () => sync(getWall()), now = () => sync(getNow());
    if (!Array.isArray(allowedGroups) || ![1, 2].includes(allowedGroups.length) ||
        !Array.from(allowedGroups).every(validGroup) ||
        new Set(allowedGroups.map(g => g.slice(0, 6))).size !== allowedGroups.length ||
        !Number.isInteger(limit) || limit < 1 || limit > 20 || !epoch(expiresAt) ||
        typeof isCurrent !== "function" || typeof writeLine !== "function") return inert;
    const groups = new Set(allowedGroups), started = now(), loaded = wall();
    const ttl = expiresAt - loaded;
    if (!tick(started) || !epoch(loaded) || ttl <= 0 || ttl > 86400000) return inert;

    // Never reuse an ID, including after cancellation. Tokens don't retain the
    // source object. No background work and at most limit entries per instance.
    const seen = new Map(), active = new WeakMap();
    let closed = false, checking = false, lastTick = started, lastWall = loaded;
    function current(s, d) {
      if (checking) return false;
      checking = true;
      try { return sync(isCurrent(s, d)) === true; }
      finally { checking = false; }
    }
    function stop() { closed = true; seen.clear(); }
    function open(t, at) {
      if (!tick(t) || !epoch(at) || t < lastTick || t - started >= ttl ||
          at < lastWall || at >= expiresAt) stop();
      lastTick = t;
      lastWall = at;
      return !closed;
    }
    function cancel(s) { active.delete(s); }
    function log(id, group, phase, ms) {
      sync(writeLine("[qqbot] [default] [qq-latency] id=" + id + " group=" +
        group.slice(0, 6) + " phase=" + phase + " elapsedMs=" + ms));
    }

    function received(s) {
      try {
        const t = now(), at = wall();
        if (!open(t, at) || !fields(s, ["kind", "channel", "accountId", "groupId", "sessionKey",
            "messageId", "runId", "fresh", "generation"]) || s.kind !== "external-user-text" ||
            s.channel !== "qqbot" || s.accountId !== "default" || !groups.has(s.groupId) ||
            s.sessionKey !== "agent:main:qqbot:group:" + s.groupId ||
            s.runId !== s.messageId || !validRun(s.messageId) ||
            typeof s.generation !== "string" || !s.generation || s.generation.length > 512) return;
        const k = key(s.messageId);
        if (seen.has(k)) {
          seen.get(k).ambiguous = true;
          return cancel(s);
        }
        if (s.fresh !== true || seen.size >= limit || !current(s) || closed) return;
        const logTick = now(), logWall = wall(), delay = Math.round(logTick - t);
        if (!open(logTick, logWall) || delay > 50 || Math.abs(logWall - at - delay) > 10) return;
        const row = { t, at, ambiguous: false };
        seen.set(k, row);
        log(s.messageId, s.groupId, "received", delay);
        if (!row.ambiguous && !closed) active.set(s, row);
      } catch { cancel(s); }
    }

    function firstPartial(s, d, hasText) {
      const row = active.get(s);
      if (!row || hasText === false) return;
      active.delete(s);
      try {
        const t = now(), at = wall(), ms = Math.round(t - row.t);
        if (!open(t, at) || hasText !== true || row.ambiguous || seen.get(key(s.messageId)) !== row ||
            t < row.t || at < row.at || ms > 180000 || Math.abs(at - row.at - ms) > 100 ||
            !fields(d, ["source", "runId", "sessionKey", "accountId", "generation"]) ||
            d.source !== s || d.runId !== s.messageId || d.sessionKey !== s.sessionKey ||
            d.accountId !== s.accountId || d.generation !== s.generation ||
            !current(s, d) || closed || row.ambiguous) return;
        const logTick = now(), logWall = wall();
        if (!open(logTick, logWall) || logTick - t > 30 || Math.abs(logWall - row.at - ms) > 130) return;
        log(s.messageId, s.groupId, "first-partial", ms);
      } catch { /* Diagnostics never replace a reply. */ }
    }
    return Object.freeze({ received, firstPartial, cancel, stop });
  } catch { return inert; }
}

module.exports = { createQqIngress };

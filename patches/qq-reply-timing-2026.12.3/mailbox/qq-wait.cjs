"use strict";

// Passive hooks for an existing queue. No scheduling, dispatch or I/O here.
const { createHash } = require("node:crypto");
const { isPromise, isProxy } = require("node:util/types");

const noop = () => {};
const offMailbox = Object.freeze({
  reserve:noop, claimStarted:noop, claimEnded:noop, selected:noop, cancel:noop, stop:noop,
});
const offPreflight = Object.freeze({
  begin:noop, end:(_source, _dispatch, _disposition, previous) => previous, cancel:noop, stop:noop,
});
const hash = s => createHash("sha256").update(s, "utf8").digest("hex").slice(0, 16);
const epoch = n => Number.isSafeInteger(n) && n >= 1e12 && n < 1e13;
const tick = n => Number.isFinite(n) && n >= 0;
const token = x => x !== null && typeof x === "object";
const sourceFields = ["kind", "channel", "accountId", "groupId", "sessionKey",
  "messageId", "runId", "generation", "fresh"];
const dispatchFields = ["source", "runId", "sessionKey", "accountId", "generation"];

function snapshot(x, keys) {
  return token(x) && !isProxy(x) && Object.isFrozen(x) &&
    keys.every(k => Object.hasOwn(Object.getOwnPropertyDescriptor(x, k) ?? {}, "value"));
}

// Never test raw input against a regexp that could retain its backing string.
function groupId(s) {
  if (typeof s !== "string" || s.length !== 32) return false;
  for (const c of s) if (!(c >= "0" && c <= "9" || c >= "a" && c <= "f")) return false;
  return true;
}

function inbound(s) {
  if (typeof s !== "string" || !s.startsWith("ROBOT") || s.length < 6 || s.length > 256) return false;
  for (let i = 5; i < s.length; i++) {
    const c = s[i];
    if (!(c >= "0" && c <= "9" || c >= "a" && c <= "z" || c >= "A" && c <= "Z" ||
        "._:+/=-".includes(c))) return false;
  }
  return true;
}

// All adapters are synchronous. A promise never constitutes a grant or clock.
function sync(value) {
  if (!isPromise(value)) return value;
  Promise.prototype.then.call(value, undefined, noop);
}

function scope(options, sdk) {
  const {coverage, enabled, allowedGroups, limit, expiresAt, isCurrent, writeLine,
    now = () => performance.now(), wall = Date.now} = options;
  if ((enabled !== undefined && enabled !== true) ||
      !(coverage === "missing" || sdk && coverage === "rounded") ||
      !Number.isInteger(limit) || limit < 1 || limit > 20 || !epoch(expiresAt) ||
      typeof isCurrent !== "function" || (coverage === "missing" && typeof writeLine !== "function") ||
      !Array.isArray(allowedGroups) || isProxy(allowedGroups) ||
      (allowedGroups.length !== 1 && allowedGroups.length !== 2)) return;

  const groups = new Set(), prefixes = new Set();
  for (let i = 0; i < allowedGroups.length; i++) {
    const id = allowedGroups[i];
    if (!groupId(id) || prefixes.has(id.slice(0, 6))) return;
    prefixes.add(id.slice(0, 6));
    groups.add(id);
  }
  const origin = sync(now()), loaded = sync(wall()), ttl = expiresAt - loaded;
  if (!tick(origin) || !epoch(loaded) || ttl <= 0 || ttl > 86400000) return;

  let stopped = false, running = false, lastTick = origin, lastWall = loaded;
  const seen = new Map(), active = new WeakMap();
  function stop() { stopped = true; seen.clear(); }
  function sample() {
    const t = sync(now()), at = sync(wall());
    if (!tick(t) || !epoch(at) || t < lastTick || at < lastWall ||
        t - origin >= ttl || at >= expiresAt) stop();
    if (stopped) return;
    lastTick = t;
    lastWall = at;
    return {t, at};
  }
  function guard(fn, fallback) {
    if (running) stop();
    if (stopped) return fallback;
    running = true;
    try { return fn(); }
    catch { stop(); return fallback; }
    finally { running = false; }
  }
  function retire(row) {
    if (!row) return;
    row.live = false;
    row.box?.pending.delete(row);
  }
  function cancel(source) {
    if (running) stop();
    retire(active.get(source));
    active.delete(source);
  }
  function begin(s) {
    if (!snapshot(s, sourceFields) || s.kind !== "external-user-text" || s.channel !== "qqbot" ||
        s.accountId !== "default" || !groupId(s.groupId) || !groups.has(s.groupId) ||
        s.sessionKey !== "agent:main:qqbot:group:" + s.groupId || !inbound(s.messageId) ||
        s.runId !== s.messageId || typeof s.generation !== "string" ||
        !s.generation || s.generation.length > 512) return;
    const run = hash(s.runId);
    if (seen.has(run)) { retire(seen.get(run)); return; }
    if (s.fresh !== true || seen.size >= limit) return;
    const before = sample();
    if (!before || sync(isCurrent(s)) !== true || stopped) return;
    const start = sample();
    if (!start || start.t - before.t > 20 || start.at - before.at > 20) return;
    // A mailbox is already reserved. The SDK starts waiting after this hook.
    const row = {run, start:sdk ? start : before, live:true};
    seen.set(run, row);
    active.set(s, row);
    return row;
  }
  function finish(s, d) {
    const row = active.get(s);
    if (!row?.live) return;
    active.delete(s);
    retire(row);
    const end = sample();
    if (!end || !snapshot(d, dispatchFields) || d.source !== s ||
        d.accountId !== s.accountId || d.sessionKey !== s.sessionKey ||
        d.runId !== s.runId || d.generation !== s.generation ||
        sync(isCurrent(s, d)) !== true || stopped) return;
    const elapsed = end.t - row.start.t;
    if (elapsed > 180000 || Math.abs(end.at - row.start.at - elapsed) > 20) return;
    const checked = sample();
    if (!checked || checked.t - end.t > 20 || checked.at - end.at > 20) return;
    return {row, elapsed};
  }
  function emit(line) { if (!stopped) sync(writeLine(line)); }
  return {begin, finish, sample, guard, cancel, stop, emit, coverage};
}

function createQqMailbox(options = {}) {
  try {
    const watch = scope(options, false);
    if (!watch) return offMailbox;
    const boxes = new WeakMap();

    // The holder is an opaque identity, never a source of attribution.
    // A reservation made during an existing claim pays only for its overlap.
    function reserve(source, mailbox, currentClaim) {
      watch.guard(() => {
        if (!token(mailbox) || !(currentClaim === null || token(currentClaim))) return;
        const row = watch.begin(source);
        if (!row) return;
        let box = boxes.get(mailbox);
        const session = hash(source.sessionKey);
        if (!box?.pending.size) {
          box = {session, pending:new Set(), busy:0, since:row.start.t,
            holder:currentClaim === null ? null : new WeakSet([currentClaim])};
          boxes.set(mailbox, box);
        } else if (box.session !== session ||
            (box.holder ? !box.holder.has(currentClaim) : currentClaim !== null)) {
          box.invalid = true;
        }
        row.box = box;
        row.baseline = box.busy + (box.holder ? row.start.t - box.since : 0);
        box.pending.add(row);
      });
    }
    function claim(mailbox, holder, starting) {
      watch.guard(() => {
        const box = boxes.get(mailbox);
        if (!box?.pending.size || box.invalid) return;
        if (!token(holder) || (starting ? box.holder !== null : !box.holder?.has(holder))) {
          box.invalid = true;
          return;
        }
        const stamp = watch.sample();
        if (!stamp) return;
        if (starting) {
          box.since = stamp.t;
          box.holder = new WeakSet([holder]);
        } else {
          box.busy += stamp.t - box.since;
          box.holder = null;
        }
      });
    }
    function selected(source, dispatch, mailbox) {
      watch.guard(() => {
        const result = watch.finish(source, dispatch);
        if (!result) return;
        const {row, elapsed} = result, box = row.box;
        if (!box || box !== boxes.get(mailbox) || box.invalid || box.holder || elapsed < 250) return;
        const held = Math.min(elapsed, Math.max(0, box.busy - row.baseline));
        watch.emit("[qq-admission-passive] " + JSON.stringify({
          v:1, phase:"mailbox-selected", runH:row.run, sessionH:box.session,
          reserveToSelectMs:Math.round(elapsed), anotherClaimHeldMs:Math.round(held),
          withoutClaimMs:Math.round(elapsed - held),
        }));
      });
    }
    return Object.freeze({reserve, selected,
      claimStarted:(mailbox, holder) => claim(mailbox, holder, true),
      claimEnded:(mailbox, holder) => claim(mailbox, holder, false),
      cancel:watch.cancel, stop:watch.stop});
  } catch { return offMailbox; }
}

function createQqPreflight(options = {}) {
  try {
    const watch = scope(options, true);
    if (!watch) return offPreflight;
    function begin(source) { watch.guard(() => { watch.begin(source); }); }
    function end(source, dispatch, disposition, previous, measured) {
      return watch.guard(() => {
        const result = watch.finish(source, dispatch);
        if (!result || disposition !== "acquired") return previous;
        if (watch.coverage === "rounded") {
          // Replace only the one existing log field. Never emit a second row.
          if (Number.isSafeInteger(previous) && tick(measured) && measured <= 180000 &&
              Math.round(measured) === previous && Math.abs(measured - result.elapsed) <= 2) return measured;
          return previous;
        }
        if (previous !== undefined || measured !== undefined) return previous;
        watch.emit("[qqbot] [default] [qq-queue] " + JSON.stringify({
          schema:1, layer:"sdk", phase:"preflight-end", resolvedDisposition:"acquired",
          messageHash:result.row.run, keyHash:hash(source.groupId), waitMs:result.elapsed,
        }));
      }, previous);
    }
    return Object.freeze({begin, end, cancel:watch.cancel, stop:watch.stop});
  } catch { return offPreflight; }
}

module.exports = {createQqMailbox, createQqPreflight};

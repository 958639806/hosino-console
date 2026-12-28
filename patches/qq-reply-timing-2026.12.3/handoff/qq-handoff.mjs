// Optional observation of an existing native QQ turn. No wrapping of host
// tasks, timers, model calls, content inspection, filesystem or network I/O.
import { createHash } from "node:crypto";
import { isPromise, isProxy } from "node:util/types";

const order = ["connection", "runtime", "tools", "context", "prompt", "runtime-start", "thread-route", "turn-request"];
const noop = () => {};
const off = Object.freeze({begin:noop, start:noop, end:noop, ready:noop, cancel:noop, stop:noop});
const epoch = x => Number.isSafeInteger(x) && x >= 1e12 && x < 1e13;
const tick = x => Number.isFinite(x) && x >= 0 && x <= Number.MAX_SAFE_INTEGER;
const hash = s => createHash("sha256").update(s, "utf8").digest("hex");
const own = (o, key) => Object.hasOwn(Object.getOwnPropertyDescriptor(o, key) ?? {}, "value");
const snapshot = (o, keys) => !!o && typeof o === "object" && !isProxy(o) &&
  Object.isFrozen(o) && keys.every(key => own(o, key));
const agrees = (o, key, value) => !(key in o) || (own(o, key) && o[key] === value);
const group = id => typeof id === "string" && id.length === 32 &&
  [...id].every(c => "0123456789abcdef".includes(c));
const uuid = id => typeof id === "string" && id.length === 36 &&
  [8, 13, 18, 23].every(i => id[i] === "-") && group(id.toLowerCase().replaceAll("-", ""));
function consistentIds(s,d,name) {
  let known;
  for (const o of [s,d]) {
    if (!(name in o)) continue;
    if (!own(o,name) || !uuid(o[name]) || (known != null && known !== o[name])) return false;
    known = o[name];
  }
  return name !== "turnId" || known == null || known === known.toLowerCase();
}
function sourceId(id) {
  if (typeof id !== "string" || id.length < 6 || id.length > 256 || !id.startsWith("ROBOT")) return false;
  for (const c of id.slice(5)) {
    if (!(c >= "A" && c <= "Z" || c >= "a" && c <= "z" || c >= "0" && c <= "9" || "._:+/=-".includes(c))) return false;
  }
  return true;
}
function eligible(s, d, sid, groups) {
  return snapshot(s, ["kind","channel","accountId","groupId","sessionKey","messageId","runId","generation","fresh"]) &&
    snapshot(d, ["source","runId","sessionKey","generation","accountId","model"]) &&
    s.kind === "external-user-text" && s.channel === "qqbot" && s.accountId === "default" &&
    groups.has(s.groupId) && s.sessionKey === "agent:main:qqbot:group:" + s.groupId &&
    sourceId(s.runId) && s.messageId === s.runId && d.runId === s.runId && d.source === s &&
    d.sessionKey === s.sessionKey && d.accountId === s.accountId && d.model === "gpt-6-luna" &&
    typeof s.generation === "string" && s.generation.length > 0 && s.generation.length <= 512 &&
    d.generation === s.generation && uuid(sid) &&
    agrees(s,"sessionId",sid) && agrees(d,"sessionId",sid) && agrees(d,"kind","turn") &&
    agrees(s,"agentId","main") && agrees(d,"agentId","main") &&
    agrees(d,"channel",s.channel) && agrees(d,"groupId",s.groupId) &&
    agrees(d,"messageId",s.messageId) && consistentIds(s,d,"threadId") && consistentIds(s,d,"turnId");
}

// A promise never authorizes observation. Consume rejected diagnostic hooks
// so they cannot surface as unhandled rejections in the native runtime.
function sync(value) {
  if (!isPromise(value)) return value;
  Promise.prototype.then.call(value, undefined, noop);
  throw new TypeError("Synchronous observation hooks required");
}
function live(o) {
  return !("signal" in o) || (own(o,"signal") && o.signal instanceof AbortSignal && !o.signal.aborted);
}
const token = s => s.name + ":" + s.durationMs + "ms@" + s.elapsedMs + "ms";
function lines(d, r, total, format, records) {
  const run = d.runId, out = [];
  if (records.has("ready")) {
    const summary = " stage=native-turn-handoff outcome=ready totalMs=" + total + " stages=";
    let text = "codex app-server preparation timings runId=" + run + " sessionId=" + r.sid +
      summary + r.parts.map(token).join(",");
    if (format === "echo") {
      const id = run.includes("=") ? JSON.stringify(run) : run;
      text += " runId=" + id + " sessionId=" + r.sid + " sessionKey=" + d.sessionKey +
        summary + JSON.stringify(r.parts);
    }
    out.push(text);
  }
  const key = r.digest.slice(0,16);
  if (records.has("history") && r.history) {
    out.push("codex app-server context breakdown runHash=" + key +
      " totalMs=" + r.parts[3].durationMs + " stages=" + token(r.history));
  }
  if (records.has("thread") && r.thread) {
    out.push("codex QQ runtime-start timings " + JSON.stringify({run:key, outcome:"completed",
      totalMs:r.parts[5].durationMs, action:r.action, stagesMs:{"thread-lifecycle":r.thread.durationMs}}));
  }
  return out;
}

export function createQqHandoff(options = {}) {
  try {
    const {allowedGroups, limit, expiresAt, isCurrent, writeLine, format = "plain",
      records: requested = ["ready","history","thread"], now = () => performance.now(), wall = Date.now} = options;
    if (!Array.isArray(allowedGroups) || isProxy(allowedGroups) || ![1,2].includes(allowedGroups.length) ||
        !Array.isArray(requested) || isProxy(requested) || ![1,2,3].includes(requested.length) ||
        !["plain","echo"].includes(format) || typeof isCurrent !== "function" || typeof writeLine !== "function" ||
        !Number.isInteger(limit) || limit < 1 || limit > 20 || !epoch(expiresAt)) return off;
    const copy = a => new Set(Array.from({length:a.length}, (_,i) => own(a,i) ? a[i] : null));
    const groups = copy(allowedGroups), records = copy(requested);
    if (groups.size !== allowedGroups.length || ![...groups].every(group) ||
        new Set([...groups].map(id => id.slice(0,6))).size !== groups.size ||
        records.size !== requested.length || ![...records].every(x => ["ready","history","thread"].includes(x))) return off;
    const origin = sync(now()), loaded = sync(wall()), ttl = expiresAt - loaded;
    if (!tick(origin) || !epoch(loaded) || ttl <= 0 || ttl > 86400000) return off;

    // Keys are immutable host objects. A finished or abandoned run keeps
    // only a bounded digest and a duplicate flag for the rest of the sample.
    const seen = new Map();
    let active = new WeakMap(), closed = false, busy = false, last = origin, lastWall = loaded;
    function cancel(d) { active.delete(d); }
    function stop() { closed = true; active = new WeakMap(); seen.clear(); }
    function guarded(d, step) {
      if (closed || busy) return cancel(d);
      busy = true;
      try { step(); } catch { cancel(d); } finally { busy = false; }
    }
    function stamp(d, r, ending = false) {
      if (closed || active.get(d) !== r) return;
      // A stage starts after validation and ends before it. Do not charge a
      // slow permission check to the work that just finished.
      const end = ending ? sync(now()) : null;
      if (r.ticket.duplicate || !live(d) || !live(d.source) || sync(isCurrent(d.source,d)) !== true ||
          active.get(d) !== r) return cancel(d);
      const t = sync(now()), at = sync(wall());
      if (!tick(t) || !epoch(at) || t < last || at < lastWall || at >= expiresAt || t - origin >= ttl ||
          (ending && (!tick(end) || end < last || end > t))) return stop();
      last = t;
      lastWall = at;
      if (active.get(d) !== r || !live(d) || !live(d.source) || (r.zero != null && (t - r.zero > 180000 ||
          Math.abs((at - r.wall) - (t - r.zero)) > 100))) return cancel(d);
      return ending ? end : t;
    }
    function begin(s, d, sid) {
      guarded(d, () => {
        if (active.has(d)) return cancel(d);
        if (!eligible(s,d,sid,groups)) return;
        const digest = hash(d.runId), prior = seen.get(digest);
        if (prior) { prior.duplicate = true; return; }
        if (seen.size >= limit || s.fresh !== true) return;
        const r = {sid,digest,parts:[],ticket:{duplicate:false}};
        active.set(d,r);
        r.zero = stamp(d,r);
        if (r.zero == null) return;
        r.wall = lastWall;
        seen.set(digest,r.ticket);
      });
    }
    function start(d, name) {
      guarded(d, () => {
        const r = active.get(d);
        if (!r) return;
        const at = stamp(d,r);
        if (at == null) return;
        if (!r.parent && r.parts.length < order.length && name === order[r.parts.length]) r.parent = {name,at};
        else if (!r.child && (
          (r.parent?.name === "context" && name === "history-initial-read" && !r.history) ||
          (r.parent?.name === "runtime-start" && name === "thread-lifecycle" && !r.thread)
        )) r.child = {name,at};
        else cancel(d);
      });
    }
    function end(d, name, action) {
      guarded(d, () => {
        const r = active.get(d);
        if (!r) return;
        const part = r.child ?? r.parent;
        if (!part || part.name !== name) return cancel(d);
        const at = stamp(d,r,true);
        if (at == null) return;
        const span = {name,durationMs:Math.round(at - part.at),
          elapsedMs:Math.round(at - (r.child ? r.parent.at : r.zero))};
        if (r.child) {
          if (name === "history-initial-read") r.history = span;
          else {
            r.thread = span;
            if (action === "started" || action === "resumed") r.action = action;
          }
          r.child = null;
        } else {
          r.parts.push(span);
          r.parent = null;
        }
      });
    }
    function ready(d) {
      guarded(d, () => {
        const r = active.get(d);
        if (!r || r.parent || r.parts.length !== order.length) return cancel(d);
        const at = stamp(d,r,true);
        if (at == null) return;
        // Emit only after successful preparation. Subsets use their own
        // measured endpoints, never the time their log line was written.
        for (const line of lines(d,r,Math.round(at - r.zero),format,records)) {
          const t = stamp(d,r);
          if (t == null || t - at > 30) break;
          sync(writeLine(line));
        }
        cancel(d);
      });
    }
    return Object.freeze({begin,start,end,ready,cancel,stop});
  } catch { return off; }
}

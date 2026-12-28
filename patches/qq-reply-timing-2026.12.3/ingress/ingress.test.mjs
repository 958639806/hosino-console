import { test } from "node:test";
import assert from "node:assert/strict";
import { createQqIngress } from "./qq-ingress.cjs";
import { createQqHostPhases } from "../../../qq-host-phases.mjs";
import { createQqReplyTiming } from "../../../qq-reply-timing.mjs";
import { createConsoleLogs } from "../../../console-logs.mjs";

const start = Date.UTC(2026, 0, 1);
const group = "a".repeat(32), other = "b".repeat(32);
const sid = "00000000-0000-4000-8000-000000000001";
function source(n = 1, extra = {}) {
  const id = "ROBOT-demo-" + n;
  return Object.freeze({
    kind:"external-user-text", channel:"qqbot", accountId:"default", groupId:group,
    sessionKey:"agent:main:qqbot:group:" + group, fresh:true, messageId:id, runId:id,
    generation:"input-" + n, ...extra,
  });
}
const dispatch = (s, extra = {}) => Object.freeze({
  source:s, sessionKey:s.sessionKey, runId:s.runId, accountId:s.accountId,
  generation:s.generation, ...extra,
});
function fixture(extra = {}) {
  let t = 0, skew = 0;
  const lines = [], grants = new Set();
  const sensor = createQqIngress({
    allowedGroups:[group, other], expiresAt:start + 600000, limit:8,
    now:() => t, wall:() => start + t + skew,
    isCurrent:(s, d) => grants.has(s) && (d == null || d.source === s),
    writeLine:message => lines.push({time:start + t + skew, message}), ...extra,
  });
  const begin = s => { grants.add(s); sensor.received(s); };
  const first = s => sensor.firstPartial(s, dispatch(s), true);
  return {sensor, lines, grants, begin, first, at(x, delta = 0) { t = x; skew = delta; }};
}

// Use the real file decoder with an in-memory, synthetic log file. No real
// journal, service, config, receipts directory or user log is read by this test.
function fileLogs(lines) {
  const bytes = Buffer.from(lines.map(x => JSON.stringify(x) + "\n").join(""));
  const entry = {name:"openclaw-2026-01-01.log", isFile:() => true, isSymbolicLink:() => false};
  const stat = {...entry, size:bytes.length, dev:1, ino:1, birthtimeMs:start,
    mtimeMs:start+3500, ctimeMs:start+3500};
  const io = {
    list:() => [entry], next:q => q.shift(), close() {}, stat:() => stat,
    open:() => bytes, info:() => stat, done() {},
    read:(buf, dst, count, offset) => buf.copy(dst, 0, offset, offset + count),
  };
  return createConsoleLogs({logDir:"synthetic-only", env:{}, io, now:() => start + 4000});
}

async function read(s, lines, {journal = lines, auditChange = x => x, rowChange = x => x} = {}) {
  const {runId, messageId, sessionKey, accountId} = s;
  const common = {kind:"agent_run", runId, sessionKey, sessionId:sid, agentId:"main"};
  const events = [
    {...common, action:"agent.run.started", status:"started", occurredAt:start + 1000},
    {...common, action:"agent.run.finished", status:"succeeded", occurredAt:start + 3500},
  ];
  const hostPhases = createQqHostPhases({
    gatewayUrl:"ws://127.0.0.1:1", uid:42, now:() => start + 4000,
    audit:async params => {
      assert.deepEqual(params, {sessionKey, runId, limit:32});
      return auditChange({events});
    },
    readJournal:async () => journal.map(({time, message}, i) => JSON.stringify(rowChange({
      MESSAGE:message, __REALTIME_TIMESTAMP:String(time * 1000),
      _SYSTEMD_USER_UNIT:"openclaw-gateway.service", _UID:"42", _PID:"101",
      _SYSTEMD_INVOCATION_ID:"e".repeat(32), _BOOT_ID:"f".repeat(32),
    }, i))).join("\n"),
  });
  const session = {key:sessionKey, sessionId:sid,
    deliveryContext:{channel:"qqbot", accountId, to:"qqbot:group:" + s.groupId}};
  const raw = {sessionKey, sessionId:sid, messages:[
    {role:"user", timestamp:start, content:"fixture",
      __openclaw:{runId, id:"in", transport:{channel:"qqbot", accountId, messageId}}},
    {role:"assistant", timestamp:start+3100, content:"fixture",
      __openclaw:{runId, id:"out"}},
  ]};
  const timing = createQqReplyTiming({logs:fileLogs(lines), hostPhases});
  return timing({sessionKey, session, raw, messageId:"out", includeHost:true});
}

test("two sources in the same group interleave, both console readers recover their own times", async () => {
  const f = fixture(), a = source(1), b = source(2);
  f.begin(a);
  f.at(50); f.begin(b);
  f.at(700); f.sensor.firstPartial(a, dispatch(a), false);
  f.at(1500); f.first(b);
  f.at(1800); f.first(a);
  f.at(1900); f.first(a);
  assert.equal(f.lines.length, 4);
  for (const [s, received, elapsed] of [[a, 0, 1800], [b, 50, 1450]]) {
    const result = await read(s, f.lines);
    assert.equal(result.logSource.status, "ready");
    assert.equal(result.phases.receivedAt, start + received);
    assert.equal(result.phases.firstTextMs, elapsed);
    assert.equal(result.hostTiming.state, "matched");
    assert.equal(result.hostTiming.beforeAgentMs, 1000 - received);
    assert.equal(result.hostTiming.agentToFirstTextMs, elapsed - (1000 - received));
    assert.equal(result.hostTiming.firstTextMs, elapsed);
    assert.equal(result.hostTiming.setup, null);
    assert.deepEqual(result.hostTiming.builds, []);
    assert.equal(result.hostTiming.relay, undefined);
    assert.equal(result.hostTiming.handoff, undefined);
    assert.equal(result.firstDeliveryAt, null);
    assert.equal(result.phases.queueMs, null);
    for (const x of [group, sid, s.runId, s.generation]) assert(!JSON.stringify(result).includes(x));
  }
  for (const {message} of f.lines) {
    assert.match(message, /^\[qqbot\] \[default\] \[qq-latency\] id=ROBOT-demo-[12] group=a{6} phase=(received|first-partial) elapsedMs=\d+$/);
  }
});

test("no wildcard, wrong account, cross-group session, anonymous, replay or ambiguous group prefix", () => {
  assert.doesNotThrow(() => createQqIngress().received(source()));
  for (const opts of [
    {allowedGroups:[]}, {allowedGroups:["*"]}, {allowedGroups:[group, group]},
    {allowedGroups:[group, group.slice(0,6) + "c".repeat(26)]}, {allowedGroups:[group, other, "c".repeat(32)]},
    {expiresAt:start}, {expiresAt:start + 86400001}, {limit:21}, {isCurrent:undefined},
    {isCurrent:() => 1}, {isCurrent:() => {throw Error("unavailable");}},
  ]) {
    const f = fixture(opts); f.begin(source()); assert.deepEqual(f.lines, []);
  }
  const f = fixture();
  for (const fields of [
    {channel:"other"}, {accountId:"another"}, {sessionKey:"agent:main:qqbot:group:" + other},
    {groupId:"c".repeat(32), sessionKey:"agent:main:qqbot:group:" + "c".repeat(32)},
    {kind:"scheduled"}, {kind:"c2c"}, {fresh:false}, {fresh:undefined}, {generation:""},
    {runId:"ROBOT-wrong"}, {messageId:"unknown", runId:"unknown"},
    {messageId:"ROBOT-fake\nline", runId:"ROBOT-fake\nline"},
    {messageId:"ROBOT [qqbot]", runId:"ROBOT [qqbot]"},
  ]) f.begin(source(1, fields));
  f.begin({...source()});
  f.sensor.received(source());
  let touched = false;
  f.begin(Object.freeze({...source(), get messageId() { touched = true; return "ROBOT-demo-1"; }}));
  assert.equal(touched, false);
  assert.deepEqual(f.lines, []);
});

test("wrong callback, re-entry, revoked grant, cancellation and clock skew suppress the first partial", () => {
  for (const action of [
    (f,s) => f.begin(source(1)), (f,s) => f.begin(source(1,{fresh:false})),
    (f,s) => f.grants.delete(s), (f,s) => f.sensor.cancel(s), f => f.sensor.stop(),
    f => f.at(180001), f => f.at(1000, 301), f => f.at(600001),
    ...[{source:source()}, {runId:"ROBOT-x"}, {generation:"wrong"}, {sessionKey:"wrong"},
      {accountId:"other"}].map(x => (f,s) => f.sensor.firstPartial(s, dispatch(s, x), true)),
  ]) {
    const f = fixture(), s = source();
    f.begin(s); f.at(1000); action(f, s); f.first(s);
    assert.equal(f.lines.length, 1);
    assert.match(f.lines[0].message, / phase=received elapsedMs=0$/);
  }
  const f = fixture({limit:1}), s = source();
  f.begin(s); f.begin(source(2)); f.at(1500); f.first(s);
  assert.equal(f.lines.length, 2);
  const broken = fixture({writeLine:() => { throw Error("logger unavailable"); }});
  assert.doesNotThrow(() => {broken.begin(s); broken.first(s);});
});

test("journal and audit gaps do not erase the independent file evidence", async () => {
  const f = fixture(), s = source();
  f.begin(s); f.at(1700); f.first(s);
  for (const [expected, options] of [
    ["missing", {journal:f.lines.slice(1)}],
    ["ambiguous", {journal:[...f.lines, f.lines[0]]}],
    ["ambiguous", {rowChange:(r,i) => i ? {...r,_PID:"102"} : r}],
    ["ambiguous", {rowChange:(r,i) => i ? {...r,_SYSTEMD_INVOCATION_ID:"b".repeat(32)} : r}],
    ["unverified", {auditChange:({events}) => ({events:[...events,...events]})}],
    ["incomplete", {auditChange:({events}) => ({events,hasMore:true})}],
  ]) {
    const result = await read(s, f.lines, options);
    assert.equal(result.hostTiming.state, expected);
    assert.equal(result.phases.firstTextMs, 1700);
  }
  const single = await read(s, [f.lines[0]]);
  assert.equal(single.hostTiming.state, "matched");
  assert.equal(single.hostTiming.firstTextMs, null);
  assert.equal(single.phases.firstTextMs, null);
});

test("the ingress log includes elapsed permission-check time, but first-partial stops at callback entry", async () => {
  const f = fixture({isCurrent:(_s,d) => { f.at(d ? 1715 : 19); return true; }});
  const s = source();
  f.begin(s); f.at(1700); f.first(s);
  assert.match(f.lines[0].message, / phase=received elapsedMs=19$/);
  assert.match(f.lines[1].message, / phase=first-partial elapsedMs=1700$/);
  const r = await read(s, f.lines);
  assert.equal(r.phases.receivedAt, start);
  assert.equal(r.hostTiming.receivedAt, start);
  assert.equal(r.hostTiming.agentToFirstTextMs, 700);
  for (const delay of [51, 600000]) {
    const slow = fixture({isCurrent:() => { slow.at(delay); return true; }});
    slow.begin(s); slow.first(s);
    assert.deepEqual(slow.lines, []);
  }
});

test("one connector instance gates both groups, duplicate source IDs never become another sample", async () => {
  const f = fixture(), a = source(), b = source(1, {
    groupId:other, sessionKey:"agent:main:qqbot:group:" + other,
  });
  f.begin(a); f.at(20); f.begin(b); f.at(1600); f.first(a); f.first(b);
  assert.equal(f.lines.length, 1);
  assert.equal((await read(a, f.lines)).hostTiming.firstTextMs, null);
  const result = await read(b, f.lines);
  assert.equal(result.hostTiming.state, "ambiguous");
  assert.equal(result.phases.receivedAt, null);
  const single = fixture();
  single.begin(b); single.at(1700); single.first(b);
  assert.equal((await read(b, single.lines)).hostTiming.firstTextMs, 1700);
});

test("async grants always fail closed, rejected hooks do not produce unhandled rejections", async () => {
  const s = source(), reject = async () => { throw Error("async diagnostics unavailable"); };
  for (const opts of [
    {isCurrent:reject}, {isCurrent:async () => true}, {now:reject},
    {wall:reject}, {writeLine:reject},
  ]) {
    const f = fixture(opts);
    f.begin(s); f.at(1700); f.first(s);
    assert.deepEqual(f.lines, []);
  }
  const f = fixture({isCurrent:(_s, d) => d ? reject() : true});
  f.begin(s); f.at(1700); f.first(s);
  assert.equal(f.lines.length, 1);
  await new Promise(resolve => setImmediate(resolve));
});

test("ID checks preserve the grammar and never place source strings in RegExp.input", () => {
  const before = "unrelated sentinel";
  for (const [id, valid] of [
    ["ROBOTa",true], ["ROBOT" + "x".repeat(251),true], ["ROBOTazAZ09._:+/=-",true],
    ["ROBOT",false], ["ROBOT" + "x".repeat(252),false], ["ROBOT你好",false],
    ["ROBOTbad\n",false], ["ROBOT\\bad",false], ["ROBOT[x]",false], ["ROBOT-",true],
  ]) {
    const sub = ("z".repeat(65536) + id).slice(65536);
    const s = source(1, {messageId:sub,runId:sub});
    /sentinel/.test(before);
    const f = fixture();
    f.begin(s); f.at(1500); f.first(s);
    assert.equal(RegExp.input, before);
    assert.equal(f.lines.length, valid ? 2 : 0);
  }
});

// No SDK, model, network, system journal or real messages are used here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createQqPreclock, preclockFields } from "./qq-preclock.mjs";
import { readPreclock } from "../../../qq-preclock.mjs";

const epoch = Date.UTC(2040, 0, 1);
const group = "1a".repeat(16);
const labels = [
  "sourceMs", "scopeMs", "workspaceMs", "mediaMs", "sessionMs", "modelMs",
  "directivesMs", "inlineMs", "resolverTailMs", "rebindMs", "preparedMs",
  "runtimeScopeMs", "admissionMs", "skillsMs", "thinkingMs", "embeddedMs",
  "accountMs", "runnerMs", "queuePromptMs", "routeMs", "imagesMs", "cronMs",
];
const hash = s => createHash("sha256").update(s.runId, "utf8").digest("hex").slice(0, 16);
function source(n = 1, extra = {}) {
  const id = "ROBOT-synthetic/" + n + "=";
  return Object.freeze({
    kind: "external-user-text", channel: "qqbot", accountId: "default",
    sessionKey: "agent:main:qqbot:group:" + group, groupId: group,
    runId: id, messageId: id, fresh: true, generation: "generation-" + n,
    ...extra,
  });
}
function fixture(config = {}) {
  const rows = [], clock = { ms: 0, skew: 0, allowed: true };
  const wall = () => epoch + Math.floor(clock.ms) + clock.skew;
  const opts = {
    allowedGroups: [group], expiresAt: epoch + 600000, limit: 8,
    now: () => clock.ms, wall, isCurrent: () => clock.allowed,
    writeLine: body => rows.push({ body, at: wall(), process: "synthetic" }),
    ...config,
  };
  const recorder = createQqPreclock(opts);
  function project(s) {
    return readPreclock(rows, {
      runHash: hash(s), process: "synthetic", received: epoch,
      start: epoch + 2000, end: epoch + 6000,
    });
  }
  function advance(s, steps = labels, delta = 1) {
    for (const field of steps) {
      clock.ms += delta;
      recorder.mark(s, field);
    }
  }
  function record(s) {
    recorder.begin(s);
    recorder.beginHistory(s);
    advance(s);
    recorder.finishHistory(s, true, false);
  }
  return { recorder, rows, clock, advance, record, project };
}

test("all 22 positions and the independent historical read reach the console unchanged", () => {
  assert.deepEqual(preclockFields, labels);
  assert(Object.isFrozen(preclockFields));
  const s = source(), { clock, recorder, rows, project } = fixture();
  const parts = Object.fromEntries(labels.map((name, i) => [name, (i + 1) / 8]));
  clock.ms = 10;
  recorder.begin(s);
  for (const [name, duration] of Object.entries(parts)) {
    if (name === "sessionMs") recorder.beginHistory(s);
    clock.ms += duration;
    recorder.mark(s, name);
    if (name !== "cronMs") assert.equal(rows.length, 0);
  }
  clock.ms += 3.125;
  recorder.finishHistory(s, false, true);
  assert.equal(rows.length, 2);
  assert.deepEqual(project(s), {
    preclock: { ms: 31.625, parts, unsegmentedMs: null },
    historyFast: { ms: 33.5, cold: false, hot: true },
  });
  for (const row of rows) {
    for (const value of [s.runId, s.groupId, s.sessionKey, s.generation]) assert(!row.body.includes(value));
    assert(!/[\r\n]/.test(row.body));
  }
  assert.equal(JSON.parse(rows[0].body.split(" ")[1]).wall, epoch + 10);
});

test("unknown runtime scope remains null with residual time, zero stays measured", () => {
  const s = source(), f = fixture();
  f.recorder.begin(s);
  f.advance(s, labels.slice(0, 11), 0);
  f.clock.ms += 0.345;
  f.recorder.skipRuntime(s);
  f.advance(s, labels.slice(12), 0);
  const { preclock } = f.project(s);
  assert.equal(preclock.ms, 0.345);
  assert.equal(preclock.unsegmentedMs, 0.345);
  assert.equal(preclock.parts.runtimeScopeMs, null);
  assert.equal(preclock.parts.skillsMs, 0);
  const z = fixture();
  z.recorder.begin(s);
  z.advance(s, labels, 0);
  assert.equal(z.project(s).preclock.parts.runtimeScopeMs, 0);
  assert.equal(z.project(s).preclock.unsegmentedMs, null);
});

test("every wrong, omitted or reordered mark drops the affected series", () => {
  for (const [i, field] of labels.entries()) {
    for (const wrong of ["missing", "extra", "skip", undefined, { key: field }]) {
      if (wrong === "skip" && field === "runtimeScopeMs") continue;
      const s = source(), f = fixture();
      f.recorder.begin(s);
      f.recorder.beginHistory(s);
      f.advance(s, labels.slice(0, i));
      if (wrong === "skip") f.recorder.skipRuntime(s);
      else if (wrong !== "missing") f.recorder.mark(s, wrong);
      f.advance(s, labels.slice(i + 1));
      f.recorder.finishHistory(s, false, false);
      assert.equal(f.rows.length, 1);
      assert.deepEqual(f.project(s).historyFast, { ms: 21, cold: false, hot: false });
    }
  }
});

test("cold, hot and neither are explicit outcomes, invalid results cannot be retried", () => {
  for (const [cold, hot] of [[true, false], [false, true], [false, false]]) {
    const s = source(), f = fixture();
    f.recorder.beginHistory(s);
    f.clock.ms += 0.0006;
    f.recorder.finishHistory(s, cold, hot);
    f.recorder.finishHistory(s, true, false);
    assert.deepEqual(f.project(s), { historyFast: { ms: 0.001, cold, hot } });
  }
  for (const [cold, hot] of [[true, true], [1, false], [true, null], [undefined, false], ["false", false]]) {
    const s = source(), f = fixture();
    f.recorder.beginHistory(s);
    f.recorder.finishHistory(s, cold, hot);
    f.record(s);
    assert.equal(f.rows.length, 1);
    assert.equal(f.project(s).preclock.ms, 22);
  }
});

test("concurrent sources are keyed by the exact frozen snapshot", () => {
  const a = source(1), b = source(2), f = fixture();
  f.recorder.begin(a);
  f.recorder.beginHistory(b);
  f.clock.ms = 1.5;
  f.recorder.begin(b);
  f.advance(a, labels.slice(0, 2));
  f.recorder.finishHistory(a, false, true);
  f.recorder.finishHistory(b, true, false);
  f.advance(b);
  f.advance(a, labels.slice(2));
  assert.equal(f.project(a).preclock.ms, 45.5);
  assert.equal(f.project(b).preclock.ms, 24);
  assert.equal(f.project(a).historyFast, undefined);
  assert.equal(f.project(b).historyFast.ms, 3.5);
  assert.equal(f.rows.length, 3);
});

test("replay, duplicate begin, late callbacks and reassigned objects cannot complete a run", () => {
  const s = source(), clone = source();
  for (const duplicate of [s, clone]) {
    const f = fixture();
    f.recorder.begin(s);
    f.recorder.begin(duplicate);
    f.advance(s);
    f.advance(duplicate);
    assert.equal(f.rows.length, 0);
  }
  const f = fixture();
  f.recorder.begin(s);
  f.recorder.beginHistory(s);
  f.advance(clone);
  f.recorder.finishHistory(clone, true, false);
  assert.equal(f.rows.length, 0);
  f.recorder.cancel(s);
  f.record(s);
  f.record(clone);
  assert.equal(f.rows.length, 0);
  const once = fixture();
  once.record(s);
  once.record(s);
  once.record(clone);
  assert.equal(once.rows.length, 2);
});

test("each channel has an independent allowance, including failed starts", () => {
  const f = fixture({ limit: 1 }), s = source();
  f.recorder.begin(s);
  f.recorder.cancel(s);
  f.record(source(2));
  f.record(source(3));
  assert.equal(f.rows.length, 1);
  assert.equal(f.project(source(2)).historyFast.ms, 22);
  const capped = fixture();
  for (let i = 0; i < 12; i++) capped.record(source(i));
  assert.equal(capped.rows.length, 16);
  const groups = [group], copied = fixture({ allowedGroups: groups });
  groups[0] = "b".repeat(32);
  copied.record(source());
  assert.equal(copied.rows.length, 2);
});

test("disabled by default, bad options never turn recording on", () => {
  assert.doesNotThrow(() => createQqPreclock().begin(source()));
  for (const config of [
    { allowedGroups: [] }, { allowedGroups: [group, group] }, { allowedGroups: [group.toUpperCase()] },
    { allowedGroups: [group, group.slice(0, 6) + "f".repeat(26)] },
    { allowedGroups: Array(2) }, { allowedGroups: ["a".repeat(31)] },
    { limit: 0 }, { limit: 9 }, { limit: 1.25 }, { isCurrent: undefined },
    { expiresAt: epoch }, { expiresAt: epoch + 14400001 }, { expiresAt: "soon" },
    { wall: () => NaN }, { now: () => -1 }, { now: () => "0" }, { now: null },
  ]) {
    const f = fixture(config);
    f.record(source());
    assert.equal(f.rows.length, 0);
  }
});

test("rejects fabricated scope fields, mutable metadata, proxies and accessors", () => {
  let reads = 0;
  const frozen = extra => Object.freeze({ ...source(), ...extra });
  const accessor = Object.freeze(Object.defineProperty({ ...source() }, "messageId", {
    get() { reads++; return source().messageId; },
  }));
  for (const s of [
    null, {}, { ...source() }, frozen({ channel: "other" }), frozen({ fresh: false }),
    frozen({ accountId: "other" }), frozen({ kind: "timer" }), frozen({ sessionKey: "other" }),
    frozen({ groupId: "b".repeat(32) }), frozen({ generation: "" }), frozen({ messageId: "other" }),
    frozen({ messageId: "ROBOT bad", runId: "ROBOT bad" }), frozen({ signal: {} }),
    accessor, new Proxy(source(), { get() { reads++; throw Error(); } }),
  ]) {
    const f = fixture({ limit: 1 });
    f.record(s);
    assert.equal(f.rows.length, 0);
    f.record(source(2));
    assert.equal(f.rows.length, 2);
  }
  const hidden = Object.freeze(Object.defineProperty({ ...source() }, "body", {
    get() { reads++; throw Error(); },
  }));
  const f = fixture();
  f.record(hidden);
  assert.equal(f.rows.length, 2);
  assert.equal(reads, 0);
});

test("stop, revoke and abort prevent both pending observations", () => {
  for (const event of ["stop", "revoke", "abort", "cancel"]) {
    const controller = new AbortController();
    const s = source(1, { signal: controller.signal }), f = fixture();
    f.recorder.begin(s);
    f.recorder.beginHistory(s);
    f.advance(s, labels.slice(0, -1));
    if (event === "revoke") f.clock.allowed = false;
    if (event === "abort") controller.abort();
    if (event === "stop") f.recorder.stop();
    if (event === "cancel") f.recorder.cancel(s);
    f.recorder.mark(s, "cronMs");
    f.clock.allowed = true;
    f.recorder.finishHistory(s, false, true);
    assert.equal(f.rows.length, 0);
  }
});

test("monotonic, wall, per-sample and absolute lifetime checks are independent", () => {
  for (const scenario of ["deadline", "elapsed", "drift", "backward", "bad tick", "too long"]) {
    const f = fixture({ expiresAt: epoch + 300000 }), s = source();
    f.recorder.begin(s);
    f.recorder.beginHistory(s);
    f.advance(s, labels.slice(0, -1));
    if (scenario === "deadline") f.clock.skew = 300000;
    if (scenario === "elapsed") { f.clock.ms = 300000; f.clock.skew = 21 - 300000; }
    if (scenario === "drift") f.clock.skew = 101;
    if (scenario === "backward") f.clock.ms -= 1;
    if (scenario === "bad tick") f.clock.ms = NaN;
    if (scenario === "too long") f.clock.ms = 180000.001;
    f.recorder.mark(s, "cronMs");
    f.recorder.finishHistory(s, true, false);
    assert.equal(f.rows.length, 0, scenario);
  }
  const f = fixture(), s = source();
  f.recorder.begin(s);
  f.recorder.beginHistory(s);
  f.clock.ms = 120000.001;
  f.advance(s, labels, 0);
  f.clock.ms = 180000;
  f.recorder.finishHistory(s, false, true);
  assert.equal(f.rows.length, 1);
  assert.equal(JSON.parse(f.rows[0].body.split(" ")[1]).elapsedMs, 180000);
});

test("async rejections, throws and reentrant policy changes never escape", async () => {
  const reject = async () => { throw Error("synthetic rejection"); };
  const fail = () => { throw Error("synthetic failure"); };
  for (const field of ["now", "wall", "isCurrent", "writeLine"]) {
    for (const callback of [reject, fail]) {
      const f = fixture({ [field]: callback });
      assert.doesNotThrow(() => f.record(source()));
      assert.equal(f.rows.length, 0);
    }
  }
  for (const action of ["cancel", "stop"]) {
    const f = fixture({ isCurrent(s) { f.recorder[action](s); return true; } });
    f.record(source());
    assert.equal(f.rows.length, 0);
  }
  const f = fixture({ isCurrent: () => Promise.resolve(true) });
  f.record(source());
  assert.equal(f.rows.length, 0);
  await new Promise(resolve => setImmediate(resolve));
});

test("a grant that expires or becomes too slow during the last check cannot emit", () => {
  for (const change of ["expires", "slow", "cancel", "stop", "false"]) {
    let last = false;
    const f = fixture({
      expiresAt: epoch + 100,
      isCurrent(s) {
        if (!last) return true;
        if (change === "expires") f.clock.ms = 100;
        if (change === "slow") f.clock.ms += 31;
        if (change === "cancel" || change === "stop") f.recorder[change](s);
        return change === "false" ? "true" : true;
      },
    });
    const s = source();
    f.recorder.begin(s);
    f.advance(s, labels.slice(0, -1));
    last = true;
    f.recorder.mark(s, "cronMs");
    assert.equal(f.rows.length, 0);
  }
});

test("a throwing sink cannot retry one stream or block the other", () => {
  const messages = [];
  const f = fixture({ writeLine(line) {
    messages.push(line);
    if (messages.length === 1) throw Error("synthetic write failure");
  } });
  const s = source();
  f.record(s);
  f.record(s);
  assert.equal(messages.length, 2);
  assert(messages[0].startsWith("[qq-preclock128] "));
  assert(messages[1].startsWith("[qq-history-fast-v1] "));
});

test("elapsed fractions round-trip without assigning skipped time to the next stage", () => {
  for (let i = 1; i <= 96; i++) {
    const f = fixture(), s = source(i), skipped = i % 2 === 0;
    const expected = {};
    f.recorder.begin(s);
    for (const [j, key] of labels.entries()) {
      const n = ((i * (j + 3) * 101) % 1009) / 137;
      f.clock.ms += n;
      if (key === "runtimeScopeMs" && skipped) {
        expected[key] = null;
        f.recorder.skipRuntime(s);
      } else {
        expected[key] = Math.round(n * 1000) / 1000;
        f.recorder.mark(s, key);
      }
    }
    const observed = f.project(s).preclock;
    assert.deepEqual(observed.parts, expected);
    assert.equal(observed.ms, Math.round(f.clock.ms * 1000) / 1000);
    assert.equal(observed.unsegmentedMs === null, !skipped);
  }
});

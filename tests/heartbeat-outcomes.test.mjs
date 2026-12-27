import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { classify, makePersonaRuntime } from "../persona-runtime.mjs";

const DAY = 86_400_000;
const T = Date.parse("2030-01-27T12:00:00+08:00");
const config = { enabled: true, proactive: { mode: "heartbeat", heartbeatIntervalMin: 25 } };
const tag = "[qq-group-followup-gate] fun ";
const serial = n => n.toString(16).padStart(12, "0");
const line = (text, at = T) => JSON.stringify({ time: new Date(at).toISOString(), 1: tag + text }) + "\n";
function check(n, result, sent = "no", executed = "yes", hinted = "yes", at = T) {
  return line("proactive result=" + result + " executed=" + executed + " hinted=" + hinted +
    " sent=" + sent + " check=" + serial(n), at);
}

function fixture(t) {
  const base = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(base, "hosino-outcomes-"));
  t.after(() => {
    const actual = fs.realpathSync(dir);
    assert.equal(path.dirname(actual), base);
    assert.match(path.basename(actual), /^hosino-outcomes-[A-Za-z0-9_-]+$/);
    fs.rmSync(actual, { recursive: true, force: true });
  });
  const file = path.join(dir, "openclaw-2030-01-27.log");
  const dataFile = path.join(dir, "persona-runtime.json");
  const open = () => {
    const runtime = makePersonaRuntime({ logDir: dir, funDir: dir, pluginsDir: dir, dataFile,
      ownerId: "", minScanGapMs: 0, now: () => T });
    return async () => (await runtime.viewAsync(config)).heartbeatWeek;
  };
  return { dir, file, dataFile, open };
}

test("conflicting duplicate checks never become confirmed delivery in either log order", async t=>{
 for (const ordering of [["delivered","failed"],["failed","delivered"]]){
   const {file,open}=fixture(t);
   fs.writeFileSync(file,ordering.map(v=>check(41,v,v==="delivered"?"yes":"no")).join(""));
   for(const next of [open(),open()]){
      const p=await next();
      assert.equal(p.checks,1);assert.equal(p.delivery.yes,null);
      assert.equal(p.outcomes.unconfirmed,1);assert.equal(p.outcomes.failed,0);
   }
 }
});
test("do not count future, scan, unknown or malformed check serials",async t=>{
 const {file,open}=fixture(t);
 fs.writeFileSync(file,check(1,"delivered","yes","yes","yes",T+240000)+check(2,"scanning")+check(3,"other")+
  check(4,"failed").replace(/check=[a-f0-9]+/,"check=zzz")+check(5,"silent"));
 const p=await open()();assert.equal(p.checks,1);
 assert.equal(p.outcomes.silent,1);assert.notEqual(p.delivery.yes,1);
});
test("weekly outcomes separate silence, failure, unsent completion, protected checks and uncertain attempts", async t => {
  const { file, open } = fixture(t);
  const rows = [
    check(1, "failed"), check(2, "silent"), check(3, "completed"),
    check(4, "unconfirmed", "unknown", "no", "no"),
    check(5, "unconfirmed", "unknown"), check(6, "delivered", "yes"),
    check(7, "quiet_hours", "no", "no", "no")
  ];
  fs.writeFileSync(file, rows.join("") + rows[0] + rows[5] +
    line("proactive-heartbeat result=" + JSON.stringify({ status: "failed" })) +
    line("heartbeat hint") + line("proactive check failed") +
    check(8, "pending", "unknown") + check(9, "runtime_unavailable", "no", "no", "no") +
    check(10, "failed", "no", "yes", "yes", T - 8 * DAY));
  const read = open();
  for (const next of [read, read, open()]) {
    const week = await next();
    assert.equal(week.checks, 7);
    assert.equal(week.execution.yes, 5);
    assert.equal(week.hint.yes, 5);
    assert.equal(week.delivery.yes, 1);
    assert.deepEqual(week.outcomes, { covered: 7, silent: 1, failed: 1, unsent: 1, held: 1, unconfirmed: 1 });
  }
});

test("only positive execution and explicit negative delivery prove an unsent completion", async t => {
  const { file, open } = fixture(t);
  fs.writeFileSync(file, check(1, "completed") +
    check(2, "completed", "no", "unknown", "no") +
    check(3, "completed", "no", "no", "no") +
    check(4, "completed", "unknown") +
    check(5, "unconfirmed", "unknown", "unknown", "no") +
    check(6, "unconfirmed", "unknown", "no", "yes"));
  const week = await open()();
  assert.equal(week.outcomes.unsent, 1);
  assert.equal(week.outcomes.held, 0);
  assert.equal(week.outcomes.failed, 0);
  assert.equal(week.outcomes.silent, 0);
  assert.equal(week.outcomes.unconfirmed, 3);
});

test("contradictory receipts cannot certify either delivery or a zero", async t => {
  const { file, open } = fixture(t);
  fs.writeFileSync(file, check(1, "completed", "yes") + check(2, "delivered", "no") +
    check(3, "unconfirmed", "no") + check(4, "unconfirmed", "yes", "no", "no") +
    check(5, "unconfirmed", "no", "no", "no") + check(6, "delivered", "yes", "no", "no") +
    check(7, "failed", "unknown") + check(8, "failed", "yes"));
  const week = await open()();
  assert.equal(week.checks, 8);
  assert.equal(week.delivery.yes, null);
  assert.equal(week.delivery.unknown, 8);
  assert.equal(week.outcomes.failed, 0);
  assert.equal(week.outcomes.unsent, 0);
  assert.equal(week.outcomes.held, 0);
  assert.equal(week.outcomes.unconfirmed, 8);
});

test("a later same-day hold does not create another uncertain send", async t => {
  const { file, open } = fixture(t);
  fs.writeFileSync(file, check(1, "unconfirmed", "unknown", "yes", "yes", T - 75 * 60_000) +
    [50, 25, 0].map((minutes, i) => check(i + 2, "unconfirmed", "unknown", "no", "no", T - minutes * 60_000)).join(""));
  const week = await open()();
  assert.equal(week.checks, 4);
  assert.equal(week.execution.yes, 1);
  assert.equal(week.delivery.yes, null);
  assert.deepEqual(week.outcomes, { covered: 4, silent: 0, failed: 0, unsent: 0, held: 3, unconfirmed: 1 });
});

test("the weekly window uses UTC+8 calendar days and ignores malformed or unrecognized results", async t => {
  const { file, open } = fixture(t);
  const cut = Date.parse("2030-01-21T00:00:00+08:00");
  fs.writeFileSync(file, check(1, "failed", "no", "yes", "yes", cut - 1) +
    check(2, "completed", "no", "yes", "yes", cut) +
    check(3, "failed").replace("check=" + serial(3), "check=xyz") +
    check(4, "unknown_result") + check(5, "silent") +
    line("proactive result=failed executed=yes hinted=yes sent=no"));
  const week = await open()();
  assert.equal(week.checks, 3);
  assert.deepEqual(week.outcomes, { covered: 3, silent: 1, failed: 1, unsent: 1, held: 0, unconfirmed: 0 });
});

test("check identity survives same-millisecond groups, incremental reads, rotation and process serial reuse", async t => {
  const { file, open } = fixture(t);
  const a = check(1, "failed", "no", "yes", "yes", T - 1000);
  const b = check(2, "failed", "no", "yes", "yes", T - 1000);
  const c = check(1, "silent");
  fs.writeFileSync(file, a + a + b.slice(0, 27));
  const read = open();
  assert.equal((await read()).checks, 1);
  fs.appendFileSync(file, b.slice(27));
  assert.equal((await read()).outcomes.failed, 2);
  fs.renameSync(file, file + ".1");
  fs.writeFileSync(file, b + c);
  for (const next of [read, open()]) {
    const week = await next();
    assert.equal(week.checks, 3);
    assert.equal(week.outcomes.covered, 3);
    assert.equal(week.outcomes.failed, 2);
    assert.equal(week.outcomes.silent, 1);
  }
});

test("v2 aggregate replay recovers only still-readable outcomes without counting old checks twice", async t => {
  const { file, dataFile, open } = fixture(t);
  // v2 keyed each numbered check by its timestamp and gateway-local serial. Only
  // the second line is still on disk. The first cannot be assigned a reason.
  const uid = (n, at) => createHash("sha256").update(at + "\0check:" + serial(n)).digest("hex").slice(0, 24);
  const total = { n: 2, last: T, days: { "2030-01-27": 2 } };
  fs.writeFileSync(dataFile, JSON.stringify({
    version: 2, since: T - DAY, updatedAt: T, stamps: [[uid(1, T - 60000), T - 60000], [uid(2, T), T]],
    c: { "group.check": total, "group.exec.yes": total, "group.hint.yes": total, "group.send.no": total }
  }));
  fs.writeFileSync(file, check(2, "failed"));
  for (let i = 0; i < 2; i++) {
    const week = await open()();
    assert.equal(week.checks, 2);
    assert.equal(week.execution.yes, 2);
    assert.equal(week.hint.yes, 2);
    assert.equal(week.outcomes.covered, 1);
    assert.equal(week.outcomes.failed, 1);
    assert.equal(week.outcomes.unsent, 0);
    assert.equal(week.outcomes.silent, 0);
  }
  fs.appendFileSync(file, check(3, "completed"));
  const week = await open()();
  assert.equal(week.checks, 3);
  assert.equal(week.outcomes.covered, 2);
  assert.equal(week.outcomes.failed, 1);
  assert.equal(week.outcomes.unsent, 1);
});

test("ordinary high-volume hints cannot evict earlier heartbeat checks on a cold scan", async t => {
  const { dir, file, open } = fixture(t);
  // Files are scanned newest first. The ordinary hint cache has 6144 slots.
  const hints = Array.from({ length: 6200 }, (_, i) => line("hint synthetic", T - 6200 + i));
  fs.writeFileSync(file, hints.join("") + check(1, "silent"));
  fs.writeFileSync(path.join(dir, "openclaw-2030-01-26.log"),
    check(1, "failed", "no", "yes", "yes", T - DAY) +
    check(2, "delivered", "yes", "yes", "yes", T - DAY));
  for (let i = 0; i < 2; i++) {
    const week = await open()();
    assert.equal(week.checks, 3);
    assert.equal(week.delivery.yes, 1);
    assert.equal(week.outcomes.covered, 3);
    assert.equal(week.outcomes.failed, 1);
    assert.equal(week.outcomes.silent, 1);
  }
});

test("periodic scans and legacy submissions do not count as confirmed delivery", () => {
  assert.deepEqual(classify(tag+"proactive result=pending executed=no hinted=no sent=no"), []);
  assert.deepEqual(classify(tag+"proactive result=mal formed executed=yes hinted=yes sent=yes"), []);
  assert.deepEqual(classify(tag+"morning-heartbeat submitted"), ["morning.hb.submitted"]);
  assert.ok(classify(tag+"proactive result=aborted executed=no hinted=no sent=yes").includes("group.send.unknown"));
});

test("absent logs never certify zero executions or deliveries", async t => {
  const { open } = fixture(t);
  const week = await open()();
  assert.equal(week.checks, null);
  assert.equal(week.execution.yes, null);
  assert.equal(week.hint.yes, null);
  assert.equal(week.delivery.yes, null);
});

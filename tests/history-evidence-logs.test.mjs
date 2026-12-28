import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rename, writeFile, appendFile, utimes, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createConsoleLogs } from "../console-logs.mjs";

const now = Date.UTC(2025, 6, 1);
const row = (message, time = now) => JSON.stringify({ time, message }) + "\n";
const marker = row("[qqbot:fixture] [qq-latency] id=sample group=example phase=qq-send-ok elapsedMs=150");
const name = "openclaw-2025-07-01.log";
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "console-logs-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, "state"), current = join(home, "logs"), legacy = join(root, "legacy");
  await mkdir(current, { recursive: true });
  await mkdir(legacy);
  const reads = [];
  const logs = opts => createConsoleLogs({
    env: { OPENCLAW_HOME: home }, configFile: join(root, "elsewhere", "openclaw.json"), legacyDir: legacy,
    now: () => now, minScanGapMs: 0, onScan: scan => reads.push(scan.bytes), ...opts,
  });
  return { root, current, legacy, reads, logs, file: join(current, name) };
}

test("only consistent timing markers reach the QQ history index", async t => {
  const f=await fixture(t), logs=f.logs();
  const event=(phase, extra="")=>row("[qqbot:fixture] [qq-latency] id=fixture-id group=FE12ab phase="+phase+" elapsedMs=260"+extra);
  const accepted=[
    event("first-partial"," chars=3"), event("qq-send-ok"," sendMs=25"),
  ];
  const rejected=[
    event("RECEIVED"), event("FIRST-PARTIAL"), event("received"," id=second"),
    event("first-partial"," status=failed"), event("first-partial"," error=failed"),
    event("first-partial"," elapsedMs=200"), event("first-partial"," phase=error"),
    event("qq-send-ok"," error=failed"), event("qq-send-ok"," group=aabbcc"),
  ];
  await writeFile(f.file, rejected.join(""));
  await logs.refresh();
  assert.deepEqual(logs.recordsFor("fixture-id", now),[]);
  await appendFile(f.file, accepted.join(""));
  await logs.refresh();
  const got=logs.recordsFor("fixture-id", now);
  assert.deepEqual(got.map(r=>r.phase).sort(),["first-partial","qq-send-ok"]);
  assert.equal(got.find(r=>r.phase==="qq-send-ok").sendMs,25);
  assert(got.every(r=>r.group==="fe12ab"));
});

test("an explicit log directory is authoritative and a stale default can fall back to legacy logs", async t => {
  const f = await fixture(t);
  await writeFile(f.file, row("archive", now - 3_600_000));
  const old = new Date(now - 3_600_000);
  await utimes(f.file, old, old);
  await writeFile(join(f.legacy, name), marker);
  const logs = f.logs();
  assert.equal((await logs.refresh()).source, "legacy");
  await writeFile(f.file, marker);
  assert.equal((await logs.refresh()).source, "state");
  assert.equal(logs.recordsFor("sample", now).length, 1);
  const configured = f.logs({ env: { OPENCLAW_LOG_DIR: join(f.root, "missing") } });
  const result = await configured.refresh();
  assert.equal(result.status, "missing");
  assert.equal(result.source, "configured");
  assert.equal(configured.recordsFor("sample").length, 0);
  assert.equal(JSON.stringify(result).includes(f.root), false);
});

test("concurrent refreshes share the scan and a split UTF-8 record is counted once", async t => {
  const f = await fixture(t), logs = f.logs();
  const bytes = Buffer.from(row("[qq-group-followup-gate] fun hint 示例"));
  const split = bytes.indexOf("示") + 1, observed = [];
  logs.onPersona({ event: message => observed.push(message) });
  await writeFile(f.file, bytes.subarray(0, split));
  await Promise.all(Array.from({ length: 8 }, () => logs.refresh()));
  assert.equal(logs.status().reason, "pending_line");
  assert.equal(observed.length, 0);
  await appendFile(f.file, bytes.subarray(split));
  assert.equal((await logs.refresh()).status, "ready");
  await logs.refresh();
  assert.deepEqual(f.reads, [split, bytes.length - split, 0]);
  assert.deepEqual(observed, ["[qq-group-followup-gate] fun hint 示例"]);
});

test("rotated copies and repeated SDK lines do not multiply delivery or sticker events", async t => {
  const f = await fixture(t), logs = f.logs();
  const lines = marker + row("[qq-group-followup-gate] lurk sticker SENT file=sample.png") +
    row("cli terminal failure: provider=demo error=not logged in sensitive-fixture") +
    row("user message: [qqbot:fixture] [qq-latency] id=other group=example phase=qq-send-ok elapsedMs=1");
  await writeFile(f.file, lines);
  await logs.refresh();
  const version = logs.version;
  await rename(f.file, f.file + ".1");
  await writeFile(f.file, lines + marker);
  await logs.refresh();
  assert.equal(logs.version, version);
  assert.equal(logs.recordsFor("sample", now).length, 1);
  assert.equal(logs.recordsFor("other", now).length, 0);
  assert.equal(logs.stickerEvents().length, 1);
  assert.equal(logs.cliHealth().demo.blocked, true);
  assert.doesNotMatch(JSON.stringify([logs.cliHealth(), logs.status()]), /sensitive-fixture|sample.png/);
});

test("a cold scan has a byte budget and reports partial coverage until caught up", async t => {
  const f = await fixture(t), logs = f.logs({ maxBytes: 1024 });
  const text = row("x".repeat(700)).repeat(5) + marker;
  await writeFile(f.file, text);
  let status = await logs.refresh();
  assert.equal(status.reason, "catching_up");
  assert.equal(status.complete, false);
  for (let i = 0; i < 8 && status.reason === "catching_up"; i++) status = await logs.refresh();
  assert.equal(status.status, "ready");
  assert.equal(logs.recordsFor("sample", now).length, 1);
  assert(f.reads.every(n => n <= 1024));
  assert.equal(f.reads.reduce((sum, n) => sum + n, 0), Buffer.byteLength(text));
});

test("unreadable configured logs yield a sanitized status without a fallback", async t => {
  const f = await fixture(t);
  await writeFile(join(f.legacy, name), marker);
  const logs = f.logs({ logDir: f.current, io: {
    list: async () => { throw Object.assign(Error("fixture-io-detail"), { code: "EACCES" }); },
  } });
  const status = await logs.refresh();
  assert.equal(status.reason, "permission");
  assert.equal(status.complete, false);
  assert.equal(logs.recordsFor("sample", now).length, 0);
  assert.doesNotMatch(JSON.stringify(status), /fixture-io-detail/);
});

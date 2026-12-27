import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServiceSampler, createServiceTrends, readGatewayStart } from "../service-trends.mjs";

const T = Date.parse("2026-12-27T02:00:00+08:00"), step = 300000;
const gatewayUrl = "wss://127.0.0.1:18789";
const gw = "/user.slice/user-1001.slice/user@1001.service/app.slice/openclaw-gateway.service";
const web = "/system.slice/hosino-console.service";
const stat = (pid, parent, start, title = "MainThread", state = "S") =>
  `${pid} (${title}) ${state} ${parent} ${Array(17).fill(0).join(" ")} ${start} 0 0 0\n`;
const aux = Buffer.alloc(48);
aux.writeBigUInt64LE(17n, 0);
aux.writeBigUInt64LE(100n, 8);
function fixtures() {
  const files = {
    "/proc/uptime": "5000.75 30303.40\n",
    "/proc/sys/kernel/random/boot_id": "bbbbbbbb-aaaa-4444-8888-111122223333\n",
    "/proc/self/auxv": aux,
    "/proc/844/stat": stat(844, 1, 10000, "web (web) server"),
    "/proc/844/status": "Name:\tfoo\nVmRSS:\t  205824 kB\nRssFile: 581 kB\n",
    "/proc/844/cgroup": `0::${web}\n`,
    "/proc/888/stat": stat(888, 777, 400000),
    "/proc/888/status": "VmRSS:\t  2139668 kB\n",
    "/proc/888/cgroup": `0::${gw}\n`,
    "/proc/889/stat": stat(889, 888, 410000),
    "/proc/889/cgroup": `0::${gw}\n`,
    "/proc/890/stat": stat(890, 889, 420000, "node"),
    "/proc/891/stat": stat(891, 888, 430000, "sshd"),
    [`/sys/fs/cgroup${gw}/cgroup.procs`]: "889\n890\n891\n888\n",
    [`/sys/fs/cgroup${web}/memory.current`]: "300000000\n",
    [`/sys/fs/cgroup${gw}/memory.current`]: "3200000000\n",
  };
  const reads = [];
  const options = {
    gatewayUrl, uid: 1001, pid: 844, clock: () => T,
    readFile: async f => { reads.push(f); if (!(f in files)) throw Error("not found"); return files[f]; },
    readdir: async () => { throw Error("unsupported"); }, readlink: async () => { throw Error("unsupported"); },
  };
  return { files, reads, options };
}

test("Linux • four MainThread service members, identify root, parse RSS separately from cgroup v2 and epoch", async () => {
  const { options, reads } = fixtures();
  const sample = await createServiceSampler(options)(T);
  assert.equal(sample.gateway.id, 888);
  assert.equal(sample.gateway.rssBytes, 2139668 * 1024);
  assert.equal(sample.gateway.serviceBytes, 3200000000);
  assert.equal(sample.gateway.startedAt, T - 1000750);
  assert.equal(sample.console.id, 844);
  assert.equal(sample.console.rssBytes, 205824 * 1024);
  assert.equal(sample.console.serviceBytes, 300000000);
  assert.equal(sample.console.startedAt, T - 4900750);
  assert.equal(reads.some(f => /cmdline|environ|\/tmp|\/fd|\/proc\/net/.test(f)), false);
});

test("readGatewayStart • live check without reading memory or boot ID, reject stale/mismatched PID", async () => {
  const { options, reads, files } = fixtures();
  const expected = { pid: 888, startedAt: T - 1000750 };
  assert.deepEqual(await readGatewayStart(gatewayUrl, 888, options), expected);
  assert.deepEqual(await readGatewayStart(gatewayUrl, undefined, options), expected);
  assert.equal(await readGatewayStart(gatewayUrl, 1234, options), null);
  assert.equal(await readGatewayStart(gatewayUrl, 844, options), null);
  assert.equal(await readGatewayStart(gatewayUrl, 889, options), null);
  assert.equal(await readGatewayStart(gatewayUrl, "888", options), null);
  assert.equal(await readGatewayStart("wss://example.invalid", 888, options), null);
  assert.equal(reads.some(f => /memory\.current|boot_id|status|cmdline|environ/.test(f)), false);
  files["/proc/self/auxv"] = null;
  assert.equal(await readGatewayStart(gatewayUrl, 888, options), null);
});

test("multiple roots • fail closed unless unique local listener confirmed; no unrelated MainThread", async () => {
  const { options, files } = fixtures();
  files["/proc/889/stat"] = stat(889, 777, 410000);
  assert.equal((await createServiceSampler(options)(T)).gateway, null);
  const port = (18789).toString(16).toUpperCase();
  files["/proc/net/tcp"] = `0: 0100007F:${port} 00000000:0000 0A 00:00 00:00 0 1001 0 77331\n`;
  options.readdir = async () => ["7", "33"];
  options.readlink = async f => f === "/proc/888/fd/33" ? "socket:[77331]" : "socket:[1]";
  assert.equal((await createServiceSampler(options)(T)).gateway.id, 888);
  options.readlink = async () => "socket:[77331]";
  assert.equal((await createServiceSampler(options)(T)).gateway, null);
  options.gatewayPid = () => 888;
  assert.equal((await createServiceSampler(options)(T)).gateway.id, 888);
});

test("kernel data errors • missing identity, PID reuse, zombie, mismatched cgroup, no accidental zero or path traversal", async () => {
  const { options, files, reads } = fixtures();
  files["/proc/888/cgroup"] = "0::/../../outside";
  files["/proc/844/cgroup"] = "0::/../../outside";
  files["/proc/844/status"] = "VmRSS: 43 MB\n";
  let sample = await createServiceSampler(options)(T);
  assert.equal(sample.gateway, null);
  assert.equal(sample.console.serviceBytes, null);
  assert.equal(sample.console.rssBytes, null);
  assert.equal(reads.some(f => f.includes("outside")), false);
  files["/proc/888/cgroup"] = `0::${gw}\n`;
  files["/proc/888/stat"] = stat(888, 777, 400000, "MainThread", "Z");
  assert.equal((await createServiceSampler(options)(T)).gateway, null);
  files["/proc/888/stat"] = stat(888, 777, 400000);
  let count = 0;
  const read = options.readFile;
  options.readFile = async f => f === "/proc/888/stat" && ++count === 3 ? stat(888, 777, 400100) : read(f);
  assert.equal((await createServiceSampler(options)(T)).gateway, null);
});

test("kernel data errors • deny cgroup read, malformed RSS, remote gateway, non-100 Hz", async () => {
  const { options, files } = fixtures();
  files[`/sys/fs/cgroup${gw}/memory.current`] = "max";
  files["/proc/888/status"] = "VmRSS:\t -450 kB\n";
  files["/proc/self/auxv"] = Buffer.from(aux);
  files["/proc/self/auxv"].writeBigUInt64LE(250n, 8);
  const sample = await createServiceSampler(options)(T);
  assert.equal(sample.gateway.serviceBytes, null);
  assert.equal(sample.gateway.rssBytes, null);
  assert.equal(sample.gateway.startedAt, T - 3400750);
  assert.equal((await createServiceSampler({ ...options, gatewayUrl: "wss://elsewhere.invalid" })(T)).gateway, null);
});

async function tmp(t) {
  const dir = await fs.mkdtemp(path.join(tmpdir(), "hosino-service-trends-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return path.join(dir, "data", "service-trends.jsonl");
}
const proc = (id, startedAt, ticks = 12345, boot = null) =>
  ({ id, startedAt, ticks, boot, rssBytes: 100 * id, serviceBytes: 200 * id, private: "NEVER_EXPORT" });

test("persist, restore, first observation vs verified restart, missing interval, same PID reused, privacy", async t => {
  const filename = await tmp(t);
  let now = T;
  let gateway = proc(8, T - 1000);
  let webProc = proc(10, T - 3000);
  const options = { filename, platform: "linux", clock: () => now, sample: () => ({ gateway, console: webProc }) };
  const first = createServiceTrends(options);
  await first.start(); first.stop();
  assert.equal(first.getHistory().rows[0].gateway.restarted, false);
  assert.equal(first.getHistory().storageStatus, "ok");
  assert.equal(JSON.stringify(first.getHistory()).includes("ticks"), false);
  const text = await fs.readFile(filename, "utf8");
  assert.equal(text.includes("NEVER_EXPORT"), false);
  now += step;
  gateway = null;
  webProc = proc(12, now - 24000);
  const second = createServiceTrends(options);
  await second.start(); second.stop();
  assert.equal(second.getHistory().rows[1].console.restarted, true);
  assert.equal(second.getHistory().rows[1].gateway, null);
  now += step;
  gateway = proc(8, now - 10000, 12399);
  await second.start(); second.stop();
  const report = second.getHistory();
  assert.equal(report.rows[2].gateway.restarted, true);
  assert.equal(report.rows[2].gateway.startedAt, now - 10000);
  assert.equal(report.rows[2].console.restarted, false);
  assert.equal(report.rows.length, 3);
  for (let i = 0; i < 100; i++) second.getHistory();
  assert.equal((await fs.readFile(filename, "utf8")).trim().split("\n").length, 3);
  now += 86400000;
  assert.equal(second.getHistory().rows.length, 0);
});

test("bounded disk, malformed line, future row, interrupted tail, stale samples, rolling 24h", async t => {
  const filename = await tmp(t);
  await fs.mkdir(path.dirname(filename));
  await fs.writeFile(filename, `{broken}\n{"sampledAt":${T - 86400000}}\n{"sampledAt":${T + 1}}\n{"truncated`, { mode: 0o600 });
  let now = T;
  const store = createServiceTrends({
    filename, platform: "linux", clock: () => now, sample: () => ({ gateway: proc(8, T - 10), console: proc(77, T - 9000) }),
  });
  for (let i = 0; i < 354; i++, now += step) {
    await store.start(); store.stop();
    if (!i) assert.equal(store.getHistory().rows.length, 1);
  }
  const text = await fs.readFile(filename, "utf8");
  assert.ok(text.length < 192 * 1024);
  assert.ok(text.trim().split("\n").length <= 340);
  text.trim().split("\n").forEach(line => JSON.parse(line));
  const report = store.getHistory();
  assert.equal(report.rows.length, 287);
  assert.equal(report.rows[0].sampledAt, now - 287 * step);
  assert.equal(report.rows[0].gateway.restarted, false);
  assert.equal(report.storageStatus, "ok");
});

test("unsupported platform, read-only degradation, recover on next tick, failed sample, no duplicate timer", async t => {
  let calls = 0;
  const filename = await tmp(t);
  let now = T;
  const options = {
    filename, platform: "win32", clock: () => now,
    sample: () => { if (++calls === 2) throw Error(); return { gateway: proc(8,T-30) }; },
  };
  const off = createServiceTrends(options);
  await off.start();
  assert.equal(off.getHistory().storageStatus, "unsupported");
  assert.equal(calls, 0);
  await fs.writeFile(path.dirname(filename), "cannot mkdir over a file");
  const store = createServiceTrends({ ...options, platform: "linux" });
  await Promise.all([store.start(), store.start(), store.start()]);
  store.stop();
  assert.equal(calls, 1);
  assert.equal(store.getHistory().storageStatus, "memory_only");
  assert.equal(store.getHistory().rows[0].gateway.rssBytes, 800);
  await fs.unlink(path.dirname(filename));
  now += step;
  await store.start(); store.stop();
  assert.equal(store.getHistory().rows[1].gateway, null);
  assert.equal(store.getHistory().storageStatus, "ok");
  assert.equal((await fs.readFile(filename,"utf8")).trim().split("\n").length, 2);
});

test("interval runs with no UI, coalesces overlapping ticks, machine reboot detected despite identical PID and ticks", async t => {
  let now = T, timer, clears = 0, unref = 0, jobs = 0;
  let boot = "11111111-2222-3333-4444-000000000001";
  const token = { unref() { unref++; } };
  t.mock.method(globalThis, "setInterval", (callback, ms) => {
    assert.equal(ms, step);
    timer = callback;
    return token;
  });
  t.mock.method(globalThis, "clearInterval", id => { assert.equal(id, token); clears++; });
  const store = createServiceTrends({
    platform: "linux", clock: () => now, sample: async () => {
      jobs++;
      return { gateway: proc(44, now - 2000, 12345, boot) };
    },
  });
  await store.start();
  now += step;
  boot = "11111111-2222-3333-4444-000000000002";
  await Promise.all([timer(),timer(),timer()]);
  assert.equal(jobs, 2);
  assert.equal(unref, 1);
  assert.equal(store.getHistory().rows.at(-1).gateway.restarted, true);
  store.stop();
  assert.equal(clears, 1);
});

test("oversized store is replaced by a bounded snapshot; unknown start times never become invented timestamps", async t => {
  const filename = await tmp(t);
  await fs.mkdir(path.dirname(filename));
  await fs.writeFile(filename, "x".repeat(192 * 1024 + 1));
  let now = T, id = 500;
  const store = createServiceTrends({ filename, platform: "linux",clock:()=>now, sample:()=>({gateway:proc(id, null)}) });
  await store.start(); store.stop();
  assert.ok((await fs.stat(filename)).size < 1024);
  now += step; id++;
  await store.start(); store.stop();
  const last = store.getHistory().rows.at(-1);
  assert.equal(last.gateway.startedAt, null);
  assert.equal(last.gateway.restarted, true);
});

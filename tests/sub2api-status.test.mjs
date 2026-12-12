import assert from "node:assert/strict";
import test from "node:test";
import { createSub2apiStatusService, parseSystemctlShow, MEMORY_LIMIT_FALLBACK_BYTES } from "../sub2api-status.mjs";

const show = ({ sub = ["loaded", "active", "running"], pg = ["loaded", "active", "running"], redis = ["loaded", "active", "running"], mem = "268435456", max = "infinity", restarts = "0", startUs = "1000000000" } = {}) => [
  ["sub2api.service", sub], ["postgresql@18-main.service", pg], ["redis-server.service", redis],
].map(([id, [load, active, s]]) => [
  `Id=${id}`, `LoadState=${load}`, `ActiveState=${active}`, `SubState=${s}`,
  `NRestarts=${restarts}`, `MemoryCurrent=${mem}`, `MemoryMax=${max}`, `ExecMainStartTimestampMonotonic=${startUs}`,
].join("\n")).join("\n\n");

function fakeFetch(routes) {
  const calls = [];
  const f = async (url, opts) => {
    calls.push(url);
    const r = routes[url];
    if (r instanceof Error) throw r;
    if (typeof r === "function") return r(opts);
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
  };
  f.calls = calls;
  return f;
}

const healthyRoutes = {
  "http://127.0.0.1:8080/health": { status: 200, body: { status: "ok" } },
  "https://relay.example.test/health": { status: 200, body: { status: "ok" } },
  "http://127.0.0.1:8080/api/v1/settings/public": { status: 200, body: { code: 0, data: { version: "0.2.28" } } },
};

test("parses multi-unit systemctl show output", () => {
  const m = parseSystemctlShow(show());
  assert.deepEqual([...m.keys()], ["sub2api", "postgresql@18-main", "redis-server"]);
  assert.equal(m.get("sub2api").ActiveState, "active");
});

test("all healthy: status ok, memory limit falls back to 1G, version from public settings", async () => {
  const calls = [];
  const svc = createSub2apiStatusService({
    publicUrl: "https://relay.example.test",
    run: async (cmd, args) => { calls.push([cmd, ...args]); return { e: null, o: show({ restarts: "2" }) }; },
    fetchImpl: fakeFetch(healthyRoutes),
    bootUptimeSec: () => 4600,
    now: () => 1_800_000_000_000,
  });
  const r = await svc.getStatus();
  assert.equal(r.status, "ok");
  assert.deepEqual(r.issues, []);
  assert.deepEqual(calls, [["systemctl", "show", "sub2api", "postgresql@18-main", "redis-server", "-p", "Id,LoadState,ActiveState,SubState,NRestarts,MemoryCurrent,MemoryMax,ExecMainStartTimestampMonotonic"]]);
  assert.equal(r.service.memoryBytes, 268435456);
  assert.equal(r.service.memoryLimitBytes, MEMORY_LIMIT_FALLBACK_BYTES);
  assert.equal(r.service.memoryLimitSource, "default-1g");
  assert.equal(r.service.uptimeSec, 3600);
  assert.equal(r.service.restarts, 2);
  assert.equal(r.service.version, "0.2.28");
  assert.equal(r.health.local.ok, true);
  assert.equal(r.health.public.ok, true);
  assert.equal(r.dependencies.postgresql.unit, "postgresql@18-main");
  assert.equal(r.dependencies.redis.active, true);
  assert.equal(r.publicUrl, "https://relay.example.test");
  assert.equal(r.sampledAt, 1_800_000_000_000);
  assert.equal(r.cacheTtlSec, 30);
});

test("systemd MemoryMax is used when it is a finite limit", async () => {
  const svc = createSub2apiStatusService({
    publicUrl: "https://relay.example.test",
    run: async () => ({ e: null, o: show({ max: "536870912" }) }),
    fetchImpl: fakeFetch(healthyRoutes),
  });
  const r = await svc.getStatus();
  assert.equal(r.service.memoryLimitBytes, 536870912);
  assert.equal(r.service.memoryLimitSource, "systemd");
});

test("stopped sub2api, bad public health and missing postgres make status bad", async () => {
  const svc = createSub2apiStatusService({
    publicUrl: "https://relay.example.test",
    run: async () => ({ e: null, o: show({ sub: ["loaded", "failed", "failed"], pg: ["not-found", "inactive", "dead"] }) }),
    fetchImpl: fakeFetch({ ...healthyRoutes, "https://relay.example.test/health": { status: 502, body: null } }),
  });
  const r = await svc.getStatus();
  assert.equal(r.status, "bad");
  assert.equal(r.service.active, false);
  assert.equal(r.service.uptimeSec, null);
  assert.equal(r.health.public.ok, false);
  assert.equal(r.health.public.httpStatus, 502);
  assert.equal(r.dependencies.postgresql.found, false);
  assert.ok(r.issues.includes("sub2api 未运行"));
  assert.ok(r.issues.includes("公网 /health 不正常"));
  assert.ok(r.issues.includes("PostgreSQL 18 服务不存在"));
});

test("probe timeout is reported as timeout, not a crash", async () => {
  const timeout = Object.assign(new Error("t"), { name: "TimeoutError" });
  const svc = createSub2apiStatusService({
    publicUrl: "https://relay.example.test",
    run: async () => ({ e: "Failed to connect to bus", o: "" }),
    fetchImpl: fakeFetch({ ...healthyRoutes, "http://127.0.0.1:8080/health": timeout }),
  });
  const r = await svc.getStatus();
  assert.equal(r.status, "bad");
  assert.equal(r.health.local.error, "timeout");
  assert.equal(r.errors.length, 1);
});

test("results are cached for the TTL and shared between concurrent callers", async () => {
  let t = 0, runs = 0;
  const svc = createSub2apiStatusService({
    publicUrl: "https://relay.example.test",
    run: async () => { runs++; return { e: null, o: show() }; },
    fetchImpl: fakeFetch(healthyRoutes),
    now: () => t,
    ttlMs: 30_000,
  });
  await Promise.all([svc.getStatus(), svc.getStatus()]);
  assert.equal(runs, 1);
  t = 29_000;
  await svc.getStatus();
  assert.equal(runs, 1);
  t = 31_000;
  await svc.getStatus();
  assert.equal(runs, 2);
});

test("when systemctl itself fails, units are unknown rather than reported as stopped", async () => {
  const svc = createSub2apiStatusService({
    publicUrl: "https://relay.example.test",
    run: async () => ({ e: "Failed to connect to bus", o: "" }),
    fetchImpl: fakeFetch(healthyRoutes),
  });
  const r = await svc.getStatus();
  assert.equal(r.status, "bad");
  assert.deepEqual(r.issues, ["读取 systemd 状态失败"]);
  assert.equal(r.service.found, null);
});

test("no public endpoint means local checks only, with no false outage", async () => {
  for (const publicUrl of [null, "", "http://relay.example.test", "https://relay.example.test/path", "https://user@relay.example.test"]) {
    const fetchImpl = fakeFetch(healthyRoutes);
    const service = createSub2apiStatusService({
      publicUrl, fetchImpl, run: async () => ({ e: null, o: show() }),
    });
    const result = await service.getStatus();
    assert.equal(result.publicUrl, null);
    assert.equal(result.health.public.configured, false);
    assert.equal(result.status, "ok");
    assert.deepEqual(fetchImpl.calls, ["http://127.0.0.1:8080/health", "http://127.0.0.1:8080/api/v1/settings/public"]);
  }
});

test("uses the configured HTTPS origin, including its port", async () => {
  const url = "https://relay.example.test:8443";
  const fetchImpl = fakeFetch({ ...healthyRoutes, [url + "/health"]: { status: 200, body: { status: "ok" } } });
  const result = await createSub2apiStatusService({
    publicUrl: url + "/", fetchImpl, run: async () => ({ e: null, o: show() }),
  }).getStatus();
  assert.equal(result.publicUrl, url);
  assert.equal(result.health.public.ok, true);
  assert.ok(fetchImpl.calls.includes(url + "/health"));
});

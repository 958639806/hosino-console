// HOSINO-SUB2API-STATUS v1：sub2api 运行状态（只读）。只做 systemctl show、读 /proc/uptime、GET 健康检查和公开版本信息；不启停任何服务。
import { execFile } from "node:child_process";
import fs from "node:fs";

export const CACHE_TTL_MS = 30_000;
export const PROBE_TIMEOUT_MS = 2_500;
export const MEMORY_LIMIT_FALLBACK_BYTES = 1024 ** 3; // 方案里的内存上限 1G
export const PUBLIC_URL = null;
export const LOCAL_BASE = "http://127.0.0.1:8080";

export function validPublicOrigin(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const u = new URL(value.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.pathname !== "/" || u.search || u.hash) return null;
    return u.origin;
  } catch { return null; }
}

export const UNITS = Object.freeze({
  sub2api: "sub2api",
  postgresql: "postgresql@18-main",
  redis: "redis-server",
});
const SHOW_PROPS = "Id,LoadState,ActiveState,SubState,NRestarts,MemoryCurrent,MemoryMax,ExecMainStartTimestampMonotonic";

const defaultRun = (cmd, args, timeout = 5000) => new Promise(resolve => {
  execFile(cmd, args, { timeout, maxBuffer: 1 << 20 }, (e, o, er) =>
    resolve({ e: e ? String(er || e.message).trim().slice(0, 200) : null, o: o || "" }));
});

const defaultBootUptimeSec = () => {
  try { return Number(fs.readFileSync("/proc/uptime", "utf8").split(/\s+/)[0]); } catch { return null; }
};

/** systemctl show 多个单元时，各单元之间用空行分隔。 */
export function parseSystemctlShow(text) {
  const blocks = String(text || "").replace(/\r/g, "").split(/\n\s*\n/);
  const out = new Map();
  for (const block of blocks) {
    const kv = {};
    for (const line of block.split("\n")) {
      const i = line.indexOf("=");
      if (i > 0) kv[line.slice(0, i)] = line.slice(i + 1);
    }
    if (kv.Id) out.set(kv.Id.replace(/\.service$/, ""), kv);
  }
  return out;
}

const uint = v => (/^\d+$/.test(String(v ?? "")) ? Number(v) : null);
const finiteLimit = v => {
  const n = uint(v);
  return n != null && n > 0 && n < Number.MAX_SAFE_INTEGER ? n : null;
};

function unitInfo(name, kv, bootUptimeSec) {
  if (!kv) {
    const base = { unit: name, found: null, active: false, state: null, sub: null };
    return name === UNITS.sub2api
      ? { ...base, restarts: null, memoryBytes: null, memoryLimitBytes: MEMORY_LIMIT_FALLBACK_BYTES, memoryLimitSource: "default-1g", uptimeSec: null }
      : base;
  }
  const found = kv.LoadState ? kv.LoadState === "loaded" : null;
  const active = kv.ActiveState === "active";
  const info = { unit: name, found, active, state: kv.ActiveState || null, sub: kv.SubState || null };
  if (name === UNITS.sub2api) {
    const startUs = uint(kv.ExecMainStartTimestampMonotonic);
    const uptimeSec = active && startUs && Number.isFinite(bootUptimeSec)
      ? Math.max(0, Math.round(bootUptimeSec - startUs / 1e6))
      : null;
    const systemdLimit = finiteLimit(kv.MemoryMax);
    info.uptimeSec = uptimeSec;
    info.restarts = uint(kv.NRestarts);
    info.memoryBytes = active ? uint(kv.MemoryCurrent) : null;
    info.memoryLimitBytes = systemdLimit ?? MEMORY_LIMIT_FALLBACK_BYTES;
    info.memoryLimitSource = systemdLimit ? "systemd" : "default-1g";
  }
  return info;
}

async function probeJson(fetchImpl, url, timeoutMs, pick) {
  const t0 = Date.now();
  try {
    const r = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), redirect: "manual", headers: { accept: "application/json" } });
    let body = null;
    try { body = await r.json(); } catch { body = null; }
    return { url, httpStatus: r.status, latencyMs: Date.now() - t0, ...pick(r, body) };
  } catch (e) {
    const timeout = e?.name === "TimeoutError" || e?.name === "AbortError";
    return { url, ok: false, httpStatus: null, latencyMs: Date.now() - t0, error: timeout ? "timeout" : "unreachable" };
  }
}

const healthPick = (r, body) => {
  const bodyStatus = typeof body?.status === "string" ? body.status : null;
  return { ok: r.ok && bodyStatus === "ok", bodyStatus };
};
const versionPick = (r, body) => {
  const v = body?.data?.version ?? body?.version;
  return { version: r.ok && typeof v === "string" && v.trim() ? v.trim().slice(0, 40) : null };
};

export function createSub2apiStatusService({
  run = defaultRun,
  fetchImpl = globalThis.fetch.bind(globalThis),
  bootUptimeSec = defaultBootUptimeSec,
  now = () => Date.now(),
  ttlMs = CACHE_TTL_MS,
  timeoutMs = PROBE_TIMEOUT_MS,
  localBase = LOCAL_BASE,
  publicUrl = process.env.HOSINO_SUB2API_PUBLIC_URL ?? PUBLIC_URL,
} = {}) {
  publicUrl = validPublicOrigin(publicUrl);
  let state = { t: 0, v: null, p: null };

  async function collect() {
    const errors = [];
    const names = [UNITS.sub2api, UNITS.postgresql, UNITS.redis];
    const [show, localHealth, publicHealth, versionProbe] = await Promise.all([
      run("systemctl", ["show", ...names, "-p", SHOW_PROPS]),
      probeJson(fetchImpl, localBase + "/health", timeoutMs, healthPick),
      publicUrl ? probeJson(fetchImpl, publicUrl + "/health", timeoutMs, healthPick) : { configured: false, ok: null, httpStatus: null, latencyMs: null },
      probeJson(fetchImpl, localBase + "/api/v1/settings/public", timeoutMs, versionPick),
    ]);
    if (show.e) errors.push("systemctl: " + show.e);
    const blocks = parseSystemctlShow(show.e ? "" : show.o);
    const boot = bootUptimeSec();
    const service = { ...unitInfo(UNITS.sub2api, blocks.get(UNITS.sub2api), boot), version: versionProbe.version ?? null };
    const postgresql = unitInfo(UNITS.postgresql, blocks.get(UNITS.postgresql), boot);
    const redis = unitInfo(UNITS.redis, blocks.get(UNITS.redis), boot);

    const issues = [];
    if (show.e) {
      issues.push("读取 systemd 状态失败");
    } else {
      if (!service.active) issues.push(service.found === false ? "sub2api 服务不存在" : "sub2api 未运行");
      if (!postgresql.active) issues.push(postgresql.found === false ? "PostgreSQL 18 服务不存在" : "PostgreSQL 18 未运行");
      if (!redis.active) issues.push(redis.found === false ? "Redis 服务不存在" : "Redis 未运行");
    }
    if (!localHealth.ok) issues.push("本机 /health 不正常");
    if (publicUrl && !publicHealth.ok) issues.push("公网 /health 不正常");

    return {
      status: issues.length ? "bad" : "ok",
      issues,
      service,
      health: {
        local: localHealth,
        public: publicHealth,
      },
      dependencies: { postgresql, redis },
      publicUrl,
      sampledAt: now(),
      cacheTtlSec: Math.round(ttlMs / 1000),
      errors,
    };
  }

  return {
    async getStatus() {
      const t = now();
      if (state.v && t - state.t < ttlMs) return state.v;
      if (state.p) return state.p;
      state.p = collect().then(v => { state = { t: now(), v, p: null }; return v; }, e => { state.p = null; throw e; });
      return state.p;
    },
  };
}


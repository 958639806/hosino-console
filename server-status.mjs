export const OFFICIAL_BASE = "https://bytevirt.com/modules/addons/resellerapi/api.php";
export const CACHE_TTL_MS = 60_000;
export const DEFAULT_TIMEOUT_MS = 8_000;

import { createHmac, randomBytes } from "node:crypto";


function isOfficialBase(base) {
  if (!base) return false;
  try {
    const u = new URL(String(base).trim());
    const official = new URL(OFFICIAL_BASE);
    return u.protocol === "https:"
      && u.host === official.host
      && u.pathname.replace(/\/$/, "") === official.pathname.replace(/\/$/, "");
  } catch {
    return false;
  }
}

export function readConfig(env = process.env) {
  const key = String(env.BYTEVIRT_API_KEY || "").trim();
  const secret = String(env.BYTEVIRT_API_SECRET || "").trim();
  const base = String(env.BYTEVIRT_API_BASE || OFFICIAL_BASE).trim() || OFFICIAL_BASE;
  const id = Number(env.BYTEVIRT_SERVICE_ID);
  if (!key || !secret) return { ok: false };
  if (!isOfficialBase(base)) return { ok: false };
  if (!Number.isSafeInteger(id) || id < 1) return { ok: false };
  return { ok: true, key, secret, base: base.replace(/\/$/, ""), serviceId: id };
}

function phpQuery(params) {
  return Object.keys(params).sort().map(k =>
    encodeURIComponent(k).replace(/%20/g, "+") + "=" + encodeURIComponent(String(params[k])).replace(/%20/g, "+")
  ).join("&");
}

export function signRequest({ method, logicalUri, timestamp, nonce, body = "", secret }) {
  const payload = `${method}${logicalUri}${timestamp}${nonce}${body}`;
  return createHmac("sha256", secret).update(payload).digest("hex");
}

function num(v) {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function hasExplicitTimezone(s) {
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(String(s || "").trim());
}

function pickBand(traffic) {
  return traffic?.bandwidth || traffic?.traffic || null;
}

function pickDisk(traffic) {
  return traffic?.disk || null;
}

function mapTraffic(block) {
  if (!block) return null;
  const unit = String(block.unit || "").trim();
  if (!/^MB$/i.test(unit)) return null;
  const used = num(block.used);
  const limit = num(block.limit);
  const available = num(block.available);
  if (used == null || limit == null || available == null) return null;
  if (used < 0 || limit <= 0 || available < 0) return null;
  const usagePercent = num(block.usage_percent ?? block.usagePercent);
  return {
    used,
    limit,
    available,
    usagePercent: usagePercent == null ? (used / limit) * 100 : usagePercent,
    unit: "MB",
  };
}

export function mapServerStatus({ serviceRow, vmStatus, traffic, sampledAt, serviceId = null, stale = false, error = null, configured = true } = {}) {
  const vm = vmStatus && typeof vmStatus === "object" ? vmStatus : null;
  const row = serviceRow && typeof serviceRow === "object" ? serviceRow : null;
  const tr = traffic && typeof traffic === "object" ? traffic : null;
  const sourceUpdatedAt = (tr && tr.last_update != null && tr.last_update !== "")
    ? String(tr.last_update)
    : (vm && vm.last_update != null && vm.last_update !== "")
      ? String(vm.last_update)
      : null;

  const billingStatus = row?.status ?? vm?.status ?? null;
  const vmStat = vm?.vm_status ?? vm?.vmStatus ?? null;
  const id = num(row?.id ?? vm?.service_id) ?? (row || vm ? serviceId : null);

  let service = null;
  if (row || vm) {
    service = {
      id,
      name: row?.product_name ?? row?.name ?? null,
      ipv4: vm?.dedicated_ip ?? row?.dedicatedip ?? row?.ip ?? null,
      ipv6: vm?.assigned_ips ?? row?.assignedips ?? null,
      hostname: vm?.domain ?? row?.domain ?? null,
      billingStatus: billingStatus == null ? null : String(billingStatus),
      vmStatus: vmStat == null ? null : String(vmStat),
      nextDueDate: row?.nextduedate ?? row?.next_due_date ?? null,
      registrationDate: row?.regdate ?? row?.registration_date ?? null,
      billingCycle: row?.billingcycle ?? row?.billing_cycle ?? null,
      taskInProgress: vm?.task && typeof vm.task.in_progress === "boolean" ? vm.task.in_progress : null,
    };
  }

  const trafficOut = mapTraffic(pickBand(tr));
  const diskBlock = pickDisk(tr);
  const diskMapped = mapTraffic(diskBlock);
  let disk = null;
  if (diskBlock) {
    const used = num(diskBlock.used);
    if (used === 0) disk = { trustworthy: false, reason: "zero_uncollected" };
    else if (diskMapped) disk = { trustworthy: true, ...diskMapped };
    else disk = { trustworthy: false, reason: "invalid" };
  } else if (vm && num(vm.disk_usage) === 0) {
    disk = { trustworthy: false, reason: "zero_uncollected" };
  }

  let rawReadings = null;
  if (vm) {
    rawReadings = {
      unitDocumented: false,
      cpu: num(vm.vm_cpu),
      memoryUsed: num(vm.vm_mem),
      memoryMax: num(vm.vm_maxmem),
      uptime: num(vm.vm_uptime),
    };
  }

  return {
    configured,
    stale: !!stale,
    sampledAt: sampledAt || null,
    sourceUpdatedAt,
    sourceUpdatedAtHasTimezone: sourceUpdatedAt ? hasExplicitTimezone(sourceUpdatedAt) : false,
    error: error || null,
    service,
    traffic: trafficOut,
    disk,
    rawReadings,
  };
}

function isoNow(ms) {
  const d = new Date(ms);
  const pad = n => String(n).padStart(2, "0");
  const tz = -d.getTimezoneOffset();
  const sign = tz >= 0 ? "+" : "-";
  const th = pad(Math.floor(Math.abs(tz) / 60));
  const tm = pad(Math.abs(tz) % 60);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, "0")}${sign}${th}:${tm}`;
}

function err(code, message) {
  return { code, message };
}

function parseRetryAfter(headers, nowMs) {
  const h = headers || {};
  const get = k => {
    const key = Object.keys(h).find(x => x.toLowerCase() === k.toLowerCase());
    return key ? h[key] : undefined;
  };
  const ra = get("retry-after");
  if (ra && /^\d+$/.test(String(ra).trim())) return nowMs + Number(ra) * 1000;
  const reset = get("x-ratelimit-reset");
  if (reset && /^\d+$/.test(String(reset).trim())) {
    const n = Number(reset);
    return n > 1e12 ? n : (n > 1e9 ? n * 1000 : nowMs + n * 1000);
  }
  return nowMs + 30_000;
}

function classifyHttp(status) {
  if (status === 401) return err("auth_failed", "认证失败");
  if (status === 403) return err("forbidden", "上游拒绝（可能是 IP 白名单）");
  if (status === 429) return err("rate_limited", "请求过于频繁，请稍后再试");
  return err("upstream", "上游暂时不可用");
}

export function createServerStatusService({
  env = process.env,
  fetchImpl,
  now = () => Date.now(),
  randomNonce = () => randomBytes(16).toString("hex"),
  timeoutMs = DEFAULT_TIMEOUT_MS,
  ttlMs = CACHE_TTL_MS,
} = {}) {
  const state = { t: 0, success: null, inflight: null, backoffUntil: 0 };

  const unconfigured = () => mapServerStatus({
    configured: false,
    sampledAt: null,
    error: err("unconfigured", "未配置"),
  });

  function failPayload(e) {
    if (state.success) {
      return { ...state.success, stale: true, error: e };
    }
    return mapServerStatus({ configured: true, sampledAt: null, error: e });
  }

  async function rawGet(cfg, logicalPath, signal) {
    const allowed = ["/v1/services", `/v1/services/${cfg.serviceId}/vm/status`, `/v1/services/${cfg.serviceId}/vm/traffic`];
    if (!allowed.some(path => logicalPath === path || logicalPath.startsWith(path + "?"))) {
      throw Object.assign(new Error("path not allowed"), { code: "upstream" });
    }
    const method = "GET";
    const timestamp = String(Math.floor(now() / 1000));
    const nonce = randomNonce();
    if (String(nonce).length < 32) throw new Error("nonce too short");
    const signature = signRequest({ method, logicalUri: logicalPath, timestamp, nonce, body: "", secret: cfg.secret });
    const url = cfg.base + logicalPath;
    const res = await fetchImpl(url, {
      method,
      headers: {
        "X-API-Key": cfg.key,
        "X-Timestamp": timestamp,
        "X-Nonce": nonce,
        "X-Signature": signature,
        Accept: "application/json",
      },
      signal,
    });
    return res;
  }

  async function pull(cfg) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    const timed = (p) => Promise.race([
      p,
      new Promise((_, rej) => {
        const onAbort = () => rej(Object.assign(new Error("timeout"), { code: "timeout" }));
        if (ac.signal.aborted) onAbort();
        else ac.signal.addEventListener("abort", onAbort, { once: true });
      }),
    ]);
    try {
      const q = phpQuery({ page: 1, per_page: 50, type: "all" });
      const listPath = `/v1/services?${q}`;
      const statusPath = `/v1/services/${cfg.serviceId}/vm/status`;
      const trafficPath = `/v1/services/${cfg.serviceId}/vm/traffic`;
      const settled = await Promise.allSettled([
        timed(rawGet(cfg, listPath, ac.signal)),
        timed(rawGet(cfg, statusPath, ac.signal)),
        timed(rawGet(cfg, trafficPath, ac.signal)),
      ]);
      const errors = [];
      const bodies = [null, null, null];
      for (let i = 0; i < 3; i++) {
        const s = settled[i];
        if (s.status === "rejected") {
          const c = s.reason?.code === "timeout" ? "timeout" : "upstream";
          errors.push(c === "timeout" ? err("timeout", "超时") : err("upstream", "上游暂时不可用"));
          continue;
        }
        const res = s.value;
        const status = res.status;
        if (status === 429) {
          state.backoffUntil = Math.max(state.backoffUntil, parseRetryAfter(res.headers || {}, now()));
          errors.push(classifyHttp(429));
          continue;
        }
        if (status !== 200) {
          errors.push(classifyHttp(status));
          continue;
        }
        let json;
        try { json = await res.json(); } catch { errors.push(err("upstream", "上游暂时不可用")); continue; }
        bodies[i] = json;
      }
      const listJson = bodies[0];
      const statusJson = bodies[1];
      const trafficJson = bodies[2];
      const listData = listJson?.data;
      const rows = Array.isArray(listData) ? listData
        : Array.isArray(listData?.services) ? listData.services
        : Array.isArray(listData?.items) ? listData.items
        : [];
      const serviceRow = rows.find(r => Number(r?.id) === cfg.serviceId) || null;
      const vmStatus = statusJson?.success === false ? null : (statusJson?.data ?? statusJson ?? null);
      const traffic = trafficJson?.success === false ? null : (trafficJson?.data ?? trafficJson ?? null);
      const useful = !!(serviceRow || (vmStatus && (vmStatus.vm_status || vmStatus.dedicated_ip || vmStatus.service_id)));
      if (!useful) {
        const pref = errors.find(e => e.code === "timeout")
          || errors.find(e => e.code === "rate_limited")
          || errors.find(e => e.code === "auth_failed")
          || errors.find(e => e.code === "forbidden")
          || errors[0]
          || err("unknown", "暂时无法读取");
        return failPayload(pref);
      }
      const sampledAt = isoNow(now());
      const mapped = mapServerStatus({
        serviceRow,
        serviceId: cfg.serviceId,
        vmStatus: vmStatus && typeof vmStatus === "object" ? vmStatus : null,
        traffic: traffic && typeof traffic === "object" ? traffic : null,
        sampledAt,
        stale: false,
        error: null,
        configured: true,
      });
      state.success = mapped;
      state.t = now();
      return mapped;
    } finally {
      clearTimeout(timer);
      if (!ac.signal.aborted) ac.abort();
    }
  }

  async function getStatus(_query) {
    void _query;
    const cfg = readConfig(env);
    if (!cfg.ok) return unconfigured();
    const t = now();
    if (state.success && t - state.t < ttlMs) {
      return { ...state.success, stale: false, error: null };
    }
    if (state.inflight) return state.inflight;
    if (t < state.backoffUntil) {
      return failPayload(err("rate_limited", "请求过于频繁，请稍后再试"));
    }
    const p = pull(cfg).catch(e => failPayload(e?.code === "timeout" ? err("timeout", "超时") : err("upstream", "上游暂时不可用")));
    state.inflight = p;
    try {
      return await p;
    } finally {
      if (state.inflight === p) state.inflight = null;
    }
  }

  return { getStatus };
}

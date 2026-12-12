/** HOSINO-SUB2API-STATUS v1 只读卡片；与 tests/sub2api-status-card.test.mjs 共用。没有任何启停按钮。 */
const UNIT_TEXT = {
  active: "运行中",
  inactive: "未运行",
  failed: "失败",
  activating: "启动中",
  deactivating: "停止中",
  reloading: "重载中",
};

function unitPill(info, pill) {
  if (!info || (info.state == null && info.found == null)) return pill("未知", "warn");
  if (info.found === false) return pill("服务不存在", "bad");
  const text = UNIT_TEXT[info.state] || info.state || "未知";
  return pill(text, info.active ? "ok" : "bad", info.active);
}

function healthPill(h, pill) {
  if (!h) return pill("未知", "warn");
  if (h.configured === false) return pill("未配置", "warn");
  if (h.ok) return pill("正常", "ok", true);
  if (h.error === "timeout") return pill("超时", "bad");
  if (h.httpStatus != null) return pill(`异常 HTTP ${h.httpStatus}`, "bad");
  return pill("连不上", "bad");
}

const latency = h => (h && Number.isFinite(h.latencyMs) && !h.error) ? `${h.latencyMs} ms` : "";

function splitBytes(bytes, n) {
  const parts = String(Number.isFinite(n) ? bytes(n) : "—").split(" ");
  return { value: parts[0] || "—", unit: parts.slice(1).join(" ") || "" };
}
function splitDur(dur, sec) {
  const parts = String(Number.isFinite(sec) ? dur(sec) : "—").split(" ");
  return { value: parts[0] || "—", unit: parts.slice(1).join(" ") || "" };
}
const barCls = p => p == null ? "" : p > 90 ? "bad" : p > 75 ? "warn" : "";

export function renderSub2apiStatusCard(d, { esc, bytes, dur, fmtTime, pill, ic }) {
  if (!d || d.__fail) {
    const msg = d?.error || "读取失败";
    return `<div class="card server-status sub2api-status">
      <div class="link-h"><div class="avatar">${ic("bolt")}</div><div class="grow"><b>sub2api</b><div class="faint fs">${esc(msg)}</div></div>${pill("未知", "warn")}</div>
    </div>`;
  }
  const svc = d.service || {};
  const deps = d.dependencies || {};
  const health = d.health || {};
  const ok = d.status === "ok";
  const overall = d.status === "ok" ? pill("正常", "ok", true) : d.status === "bad" ? pill("异常", "bad") : pill("未知", "warn");

  const mem = splitBytes(bytes, svc.memoryBytes);
  const limit = Number.isFinite(svc.memoryLimitBytes) && svc.memoryLimitBytes > 0 ? svc.memoryLimitBytes : null;
  const memPct = Number.isFinite(svc.memoryBytes) && limit ? Math.max(0, Math.min(100, svc.memoryBytes / limit * 100)) : null;
  const limitText = limit ? bytes(limit) : "—";
  const up = splitDur(dur, svc.uptimeSec);
  const restarts = Number.isFinite(svc.restarts) ? String(svc.restarts) : "—";
  const version = svc.version ? esc(svc.version) : "—";

  const tile = (title, value, unit, bar, sub) => `<div class="card s2-tile"><h3>${esc(title)}</h3><div class="big">${value}<small>${esc(unit)}</small></div>${bar}<div class="faint s2-sub">${sub}</div></div>`;
  const tiles = `<div class="grid g4 s2-tiles">
    ${tile("内存", esc(mem.value), mem.unit, memPct != null ? `<div class="bar ${barCls(memPct)}"><i style="width:${memPct.toFixed(1)}%"></i></div>` : `<div class="bar"></div>`, `上限 ${esc(limitText)}${memPct != null ? ` · ${memPct.toFixed(0)}%` : ""}`)}
    ${tile("已运行", esc(up.value), up.unit, "", "自上次启动以来")}
    ${tile("重启次数", esc(restarts), "", "", "systemd 自动重启计数")}
    ${tile("版本", version, "", "", "sub2api")}
  </div>`;

  const row = (label, pillHtml, detail = "") => `<div class="s2-row"><span>${esc(label)}</span><span class="s2-row-r">${detail ? `<span class="faint tnum">${esc(detail)}</span>` : ""}${pillHtml}</span></div>`;
  const rows = `<div class="s2-rows">
    ${row("sub2api 服务", unitPill(svc, pill), svc.sub && svc.sub !== "running" ? svc.sub : "")}
    ${row("本机 /health", healthPill(health.local, pill), latency(health.local))}
    ${row("公网 /health", healthPill(health.public, pill), latency(health.public))}
    ${row("PostgreSQL 18", unitPill(deps.postgresql, pill))}
    ${row("Redis", unitPill(deps.redis, pill))}
  </div>`;

  const issues = Array.isArray(d.issues) && d.issues.length && !ok
    ? `<div class="s2-issues">${d.issues.map(x => `<span class="pill bad">${esc(x)}</span>`).join("")}</div>` : "";
  let url = null;
  if (typeof d.publicUrl === "string") {
    try {
      const origin = new URL(d.publicUrl);
      if (origin.protocol === "https:" && !origin.username && !origin.password &&
          origin.pathname === "/" && !origin.search && !origin.hash) url = origin.origin;
    } catch { /* No link for invalid or missing configuration. */ }
  }
  const link = url
    ? `<div class="s2-link"><span class="faint">公网入口</span> <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url.replace(/^https:\/\//, ""))}</a></div>`
    : `<div class="s2-link"><span class="faint">公网入口</span> <span class="faint">未配置</span></div>`;
  const sample = d.sampledAt ? `采样于 ${esc(fmtTime(d.sampledAt))}` : "";
  const ttl = Number.isFinite(d.cacheTtlSec) ? `后端缓存 ${esc(d.cacheTtlSec)} 秒` : "";

  return `<div class="card server-status sub2api-status">
    <div class="link-h"><div class="avatar">${ic("bolt")}</div><div class="grow"><b>sub2api</b><div class="faint fs">API 中转服务 · 只读</div></div>${overall}</div>
    ${issues}
    ${tiles}
    ${rows}
    <div class="faint fs ss-sample">${link}${sample || ttl ? `<span>${[sample, ttl].filter(Boolean).join(" · ")}</span>` : ""}</div>
  </div>`;
}

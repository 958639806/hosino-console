export { mountServiceTrends } from "./service-trends.js?v=2026.12.28.1";

const unknown = "未知";
const directions = [
  ["beijingToLosAngeles", "探测端 → 本机"],
  ["losAngelesToBeijing", "本机 → 探测端"],
];

const pct = (used, total) => (Number.isFinite(used) && Number.isFinite(total) && total > 0)
  ? Math.max(0, Math.min(100, used / total * 100))
  : null;
const barCls = p => p == null ? "" : p > 90 ? "bad" : p > 75 ? "warn" : "";
const usedOf = fs => Number.isFinite(fs?.total) && Number.isFinite(fs?.available)
  ? Math.max(0, fs.total - fs.available)
  : null;
const inodeUsedOf = fs => Number.isFinite(fs?.inodesTotal) && Number.isFinite(fs?.inodesAvailable)
  ? Math.max(0, fs.inodesTotal - fs.inodesAvailable)
  : null;

function splitBytes(bytes, n) {
  const text = Number.isFinite(n) ? bytes(n) : "—";
  const parts = String(text).split(" ");
  return { value: parts[0] || "—", unit: parts.slice(1).join(" ") || "" };
}

function splitDur(dur, sec) {
  const text = Number.isFinite(sec) ? dur(sec) : "—";
  const parts = String(text).split(" ");
  return { value: parts[0] || "—", unit: parts.slice(1).join(" ") || "" };
}

function metricCard(title, value, unit, percent, sub) {
  const bar = percent != null
    ? `<div class="bar ${barCls(percent)}"><i style="width:${percent.toFixed(1)}%"></i></div>`
    : "";
  return `<div class="card"><h3>${title}</h3><div class="big">${value}<small>${unit}</small></div>${bar}<div class="faint" style="font-size:12.5px;margin-top:8px">${sub}</div></div>`;
}

function extraRow(label, percent, detail, { esc }) {
  if (percent == null && !detail) {
    return `<div class="hs-extra-item"><span>${esc(label)}</span><b class="tnum faint">${esc(unknown)}</b></div>`;
  }
  if (percent == null) {
    return `<div class="hs-extra-item"><span>${esc(label)}</span><b class="tnum">${esc(detail)}</b></div>`;
  }
  return `<div class="hs-extra-item"><span>${esc(label)}</span><div class="bar thin ${barCls(percent)}"><i style="width:${percent.toFixed(1)}%"></i></div><b class="tnum">${esc(detail || `${percent.toFixed(0)}%`)}</b></div>`;
}

export function renderHostHealth(title, report, { esc, bytes, dur, fmtTime, pill }) {
  const { status, metrics } = report || {};
  const notes = { unconfigured: "未配置", pending: "待采样", stale: "数据过期", error: "读数未知" };
  const state = notes[status];
  const nearFull = [metrics?.disk, metrics?.tmp].some(fs => fs && (
    (fs.total > 0 && Number.isFinite(fs.available) && fs.available / fs.total < 0.1) ||
    (fs.inodesTotal > 0 && Number.isFinite(fs.inodesAvailable) && fs.inodesAvailable / fs.inodesTotal < 0.1)
  ));
  const badge = state ? pill(state, "warn") : nearFull ? pill("空间或 inode 不足", "warn") : "";
  const titleHtml = `<div class="link-h"><b class="grow">${esc(title)}</b>${badge}</div>`;
  if (!metrics) {
    return `<div class="card server-status hs-host-card">${titleHtml}<div class="faint">${esc(state || "暂时读不到这台主机的资源，稍后再试。")}</div></div>`;
  }

  const cpu = Number.isFinite(metrics.cpuPercent) ? metrics.cpuPercent : null;
  const memUsed = usedOf(metrics.memory);
  const memPct = pct(memUsed, metrics.memory?.total);
  const diskUsed = usedOf(metrics.disk);
  const diskPct = pct(diskUsed, metrics.disk?.total);
  const mem = splitBytes(bytes, memUsed);
  const disk = splitBytes(bytes, diskUsed);
  const up = splitDur(dur, metrics.uptimeSec);
  const load = Array.isArray(metrics.load) && metrics.load.length
    ? `负载 ${metrics.load.map(n => Number(n).toFixed(2)).join(" · ")}`
    : "负载未知";

  const main = `<div class="grid g4">
    ${metricCard("CPU", cpu != null ? cpu.toFixed(0) : "—", "%", cpu, esc(load))}
    ${metricCard("内存", mem.value, mem.unit, memPct, `共 ${esc(bytes(metrics.memory?.total))}`)}
    ${metricCard("磁盘", disk.value, disk.unit, diskPct, `剩余 ${esc(bytes(metrics.disk?.available))}`)}
    ${metricCard("开机时长", up.value, up.unit, null, "主机持续运行")}
  </div>`;

  const swapTotal = metrics.swap?.total;
  const swapDisabled = swapTotal === 0;
  const swapUsed = usedOf(metrics.swap);
  const swapPct = swapDisabled ? null : pct(swapUsed, swapTotal);
  const diskInodeUsed = inodeUsedOf(metrics.disk);
  const diskInodePct = pct(diskInodeUsed, metrics.disk?.inodesTotal);
  const tmpUsed = usedOf(metrics.tmp);
  const tmpPct = pct(tmpUsed, metrics.tmp?.total);
  const tmpInodeUsed = inodeUsedOf(metrics.tmp);
  const tmpInodePct = pct(tmpInodeUsed, metrics.tmp?.inodesTotal);
  const tmpLabel = metrics.tmp?.isTmpfs === true ? "/tmp 内存盘" : "/tmp";

  const extras = [
    extraRow("Swap", swapPct, swapDisabled ? "未启用" : (swapPct != null ? `${bytes(swapUsed)} / ${bytes(swapTotal)}` : unknown), { esc }),
    extraRow("系统盘 inode", diskInodePct, diskInodePct != null ? `${diskInodePct.toFixed(0)}% 已用` : unknown, { esc }),
    extraRow(tmpLabel, tmpPct, tmpPct != null ? `${bytes(metrics.tmp?.available)} 可用` : unknown, { esc }),
    extraRow("/tmp inode", tmpInodePct, tmpInodePct != null ? `${tmpInodePct.toFixed(0)}% 已用` : unknown, { esc }),
  ].join("");

  const time = fmtTime(metrics.sampledAt);
  return `<div class="card server-status hs-host-card">${titleHtml}${main}<div class="hs-host-extra">${extras}</div>${time ? `<div class="faint fs ss-sample">采样于 ${esc(time)}</div>` : ""}</div>`;
}

function recentIncident(rows, interval, now) {
  let active = null;
  let latest = null;
  let previous = null;
  for (const row of rows) {
    if (previous && row.sampledAt - previous.sampledAt > interval * 1.5) {
      if (active && active.count >= 3) latest = { ...active, end: null };
      active = null;
    }
    if (row.status === "timeout" || row.status === "error") {
      if (active) active.count++;
      else active = { start: row.sampledAt, count: 1, end: null };
    } else if (row.status === "reachable") {
      if (active?.count >= 3) latest = { ...active, end: row.sampledAt };
      active = null;
    }
    previous = row;
  }
  if (active?.count >= 3) return { ...active, ongoing: now - previous.sampledAt <= interval * 1.5 };
  return latest;
}

export function renderLinkHistory(history, { esc, fmtTime, dur }, now = Date.now()) {
  if (!history || history.storageStatus === "unconfigured") return `<p class="faint">尚未启用双向采样。</p>`;
  now = Number.isFinite(history.generatedAt) ? history.generatedAt : now;
  const interval = history.intervalMs || 60_000;
  const windowMs = history.windowMs || 86_400_000;
  const bucketCount = 96;
  const bucketMs = windowMs / bucketCount;
  const begin = now - windowMs;
  const blocks = directions.map(([key, name]) => {
    const rows = (history.directions?.[key] || []).filter(row => Number.isFinite(row.sampledAt) && row.sampledAt > begin && row.sampledAt <= now);
    const buckets = Array.from({ length: bucketCount }, () => ({ ok: 0, bad: 0, maxMs: null }));
    const delays = [];
    for (const row of rows) {
      const bucket = buckets[Math.min(bucketCount - 1, Math.floor((row.sampledAt - begin) / bucketMs))];
      if (row.status === "reachable") {
        bucket.ok++;
        if (Number.isFinite(row.delayMs)) {
          delays.push(row.delayMs);
          bucket.maxMs = Math.max(bucket.maxMs ?? 0, row.delayMs);
        }
      } else if (row.status === "timeout" || row.status === "error") bucket.bad++;
    }
    const max = Math.max(1, ...buckets.map(bucket => bucket.maxMs ?? 0));
    const cells = buckets.map((cell, i) => {
      const tone = cell.bad ? "failure" : cell.ok ? "sampled" : "gap";
      const height = tone === "sampled" ? Math.max(8, 100 * (cell.maxMs ?? 0) / max) : 100;
      const timing = cell.maxMs === null ? "" : ` · 最高 ${cell.maxMs} ms`;
      const label = `${fmtTime(begin + i * bucketMs)} · ${cell.ok || cell.bad ? `${cell.ok} 次可达 / ${cell.bad} 次失败${timing}` : "无样本"}`;
      return `<span class="${tone}" style="--sample-height:${height.toFixed(2)}%" title="${esc(label)}"></span>`;
    }).join("");
    delays.sort((a, b) => a - b);
    const percentile = p => delays[Math.ceil(delays.length * p) - 1];
    const failureCount = buckets.reduce((sum, bucket) => sum + bucket.bad, 0);
    const detail = [`${rows.length} 次采样`, `${failureCount} 次失败`];
    if (delays.length) detail.push(`中位 ${percentile(0.5)} ms`, `P95 ${percentile(0.95)} ms`);
    const incident = recentIncident(rows, interval, now);
    const start = incident ? fmtTime(incident.start) : null;
    const incidentText = !incident ? "" : incident.end
      ? `最近一次 ${start} 起连续失败，${fmtTime(incident.end)} 恢复（${dur((incident.end - incident.start) / 1000)}）`
      : incident.ongoing ? `${start} 起连续失败，尚未恢复` : `${start} 起连续失败，后续采样有缺口`;
    return `<section class="hs-history-direction"><h3>${esc(name)}</h3><p class="faint">${esc(detail.join(" · "))}</p><div class="hs-history-bars" role="img" aria-label="${esc(name + "，" + detail.join("，"))}">${cells}</div>
      <div class="hs-history-axis"><span>${esc(fmtTime(begin))}</span><span>${esc(fmtTime(now))}</span></div>
      ${incidentText ? `<p class="faint">${esc(incidentText)}</p>` : ""}</section>`;
  }).join("");
  return `<div class="hs-history">${blocks}<p class="faint">每格 15 分钟 · 柱高为该格最高延迟 · 红色表示该格至少失败一次 · 灰色表示无样本</p>${history.storageStatus === "memory_only" ? `<p class="faint">记录暂存在内存，重启后会清空。</p>` : ""}</div>`;
}

function elapsed(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "未记录";
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} 秒`;
}

export function renderQqTiming(result, { esc, fmtTime }) {
  const phase = result?.phases || {};
  if (result?.status === "not_found" || result?.status === "not_qq") return `<p class="faint">找不到与这条 QQ 回复对应的记录。</p>`;
  const tools = Number.isInteger(result?.toolCount) && result.toolCount > 0
    ? `（${result.knownToolCount || 0}/${result.toolCount} 个工具有耗时）` : "";
  const deliveryLabel = result?.deliveryScope === "turn" ? "本轮首次 QQ 发送确认" : "这条回复的 QQ 发送确认";
  const deliveryTime = result?.firstDeliveryAt ? fmtTime(result.firstDeliveryAt) : null;
  const rows = [
    ["收到 QQ 消息", phase.receivedAt ? fmtTime(phase.receivedAt) : "未记录"],
    ["SDK 预检排队", elapsed(phase.queueMs)],
    ["收到消息至首段文字", elapsed(phase.firstTextMs)],
    ["工具占用时长", elapsed(phase.toolMs) + tools],
    [deliveryLabel, phase.deliveredMs != null ? `收到消息后 ${elapsed(phase.deliveredMs)}` : deliveryTime || "未记录"],
  ];
  return `<dl class="kv hs-qq-timing">${rows.map(([label, value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join("")}</dl><p class="faint">接收、排队和首段文字按同一轮 QQ 消息统计。并行工具重叠的时间只计一次。</p>`;
}

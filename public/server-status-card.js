/** HOSINO-SERVER-STATUS v1 只读卡片；与 tests/server-status-card.test.mjs 共用。 */
export function renderServerStatusCard(d, h) {
  const esc = h.esc;
  d = d || {};
  const err = d.error;
  const unconfigured = d.configured === false;
  const svc = d.service || {};
  const pills = [];
  if (svc.billingStatus) {
    const st = String(svc.billingStatus);
    const cls = /active/i.test(st) ? "ok" : /suspend|terminat/i.test(st) ? "bad" : "warn";
    pills.push(`<span class="pill ${cls}">账面 ${esc(st)}</span>`);
  }
  if (svc.vmStatus) {
    const st = String(svc.vmStatus);
    const cls = st === "running" ? "ok" : /stop|off|shut/i.test(st) ? "warn" : "warn";
    pills.push(`<span class="pill ${cls}">虚拟机 ${esc(st)}</span>`);
  }
  if (d.stale) pills.push(`<span class="pill warn">缓存</span>`);
  if (unconfigured) pills.push(`<span class="pill warn">未配置</span>`);

  const kv = (k, v) => v == null || v === "" ? "" : `<dt>${esc(k)}</dt><dd>${v}</dd>`;
  const dash = v => (v == null || v === "") ? "—" : esc(String(v));
  const rows = [];
  if (svc.id != null) rows.push(kv("服务 ID", `<span class="tnum">${esc(svc.id)}</span>`));
  if (svc.ipv4) rows.push(kv("IPv4", `<span class="mono">${esc(svc.ipv4)}</span>`));
  if (svc.ipv6) rows.push(kv("IPv6", `<span class="mono">${esc(svc.ipv6)}</span>`));
  if (svc.hostname) rows.push(kv("主机名", `<span class="mono">${esc(svc.hostname)}</span>`));
  if (svc.registrationDate) rows.push(kv("开通", esc(svc.registrationDate)));
  if (svc.nextDueDate) rows.push(kv("到期", esc(svc.nextDueDate)));
  if (svc.billingCycle) rows.push(kv("周期", esc(svc.billingCycle)));
  if (svc.taskInProgress === true) rows.push(kv("任务", "进行中"));

  let trafficHtml = "";
  if (d.traffic && d.traffic.unit === "MB") {
    const t = d.traffic;
    const pct = Math.max(0, Math.min(100, Number(t.usagePercent) || 0));
    const barCls = pct > 90 ? "bad" : pct > 75 ? "warn" : "";
    trafficHtml = `<div class="ss-traf"><div class="ss-traf-h">流量 <span class="faint">${esc(t.used)} / ${esc(t.limit)} ${esc(t.unit)}</span></div>
      <div class="bar ${barCls}"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="faint fs">剩余 ${esc(t.available)} ${esc(t.unit)} · ${esc(String(t.usagePercent))}%</div></div>`;
  }

  let diskHtml = "";
  if (d.disk && d.disk.trustworthy === false) {
    diskHtml = `<div class="faint fs ss-disk">磁盘用量数据不可信（疑似未采集），不按空盘显示。</div>`;
  } else if (d.disk && d.disk.trustworthy && d.disk.unit === "MB") {
    diskHtml = `<div class="faint fs ss-disk">磁盘 ${esc(d.disk.used)} / ${esc(d.disk.limit)} ${esc(d.disk.unit)}</div>`;
  }

  let raw = "";
  if (d.rawReadings) {
    const r = d.rawReadings;
    raw = `<details class="ss-raw"><summary>原始读数</summary>
      <p class="faint fs">单位未在官方文档确认，不能当作上方主机卡同一口径，也不是百分比或 GiB。</p>
      <dl class="kv">${kv("CPU 原始值", r.cpu == null ? "—" : `<span class="tnum">${esc(r.cpu)}</span>`)}
      ${kv("内存原始值", r.memoryUsed == null && r.memoryMax == null ? "—" : `<span class="tnum">${esc(r.memoryUsed ?? "—")} / ${esc(r.memoryMax ?? "—")}</span>`)}
      ${kv("Uptime 原始值", r.uptime == null ? "—" : `<span class="tnum">${esc(r.uptime)}</span>`)}</dl></details>`;
  }

  const title = unconfigured ? "服务器" : (svc.name ? esc(svc.name) : "服务器");
  const note = "账面状态与虚拟机运行状态分开看，二者都不表示网络可达。";
  const sample = d.sampledAt
    ? (d.stale
      ? `显示的是 ${esc(d.sampledAt)} 的缓存（上次成功采样）`
      : `控制台采样 ${esc(d.sampledAt)}`)
    : "—";
  const source = d.sourceUpdatedAt
    ? `来源更新时间 ${esc(d.sourceUpdatedAt)}（无时区，未做时区转换）`
    : "";
  const errLine = err ? `<div class="ss-err faint">${esc(err.message || "读取失败")}</div>` : "";
  const sub = unconfigured
    ? `<div class="faint fs">未配置服务商只读接口。指标为 —，不是 0。</div>`
    : `<div class="faint fs">${esc(note)}</div>`;

  const bodyMain = unconfigured && !svc.id
    ? `<div class="ss-empty">—</div>`
    : `<div class="ss-pills">${pills.join("")}</div>
        <dl class="kv">${rows.join("") || `<dt>状态</dt><dd>—</dd>`}</dl>
        ${trafficHtml}${diskHtml}${raw}`;

  return `<div class="card server-status">
    <div class="link-h"><div class="grow"><b>${title}</b>${sub}</div></div>
    ${errLine}
    ${bodyMain}
    <div class="faint fs ss-sample">${sample}${source ? " · " + source : ""}</div>
  </div>`;
}

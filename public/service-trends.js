const services = [["gateway", "网关"], ["console", "网页控制台"]];
const day = 86_400_000, interval = 300_000;
const valid = value => Number.isSafeInteger(value) && value >= 0;
const mib = value => (value / 1048576).toLocaleString("zh-CN", { maximumFractionDigits: value < 10485760 ? 1 : 0 });
const stamp = ms => new Date(ms + 8 * 3600000).toISOString();
function time(ms, now, seconds = false) {
  const local = stamp(ms);
  return (local.slice(0, 10) === stamp(now).slice(0, 10) ? "" : "昨天 ") + local.slice(11, seconds ? 19 : 16);
}

function seriesFor(report, key, mode) {
  const now = report.generatedAt;
  const start = now - day;
  const rows = report.rows.filter(r => valid(r?.sampledAt) && r.sampledAt > start && r.sampledAt <= now);
  const points = rows.map(row => {
    const measure = row[key], at = row.sampledAt;
    const startedAt = valid(measure?.startedAt) && measure.startedAt > 0 && measure.startedAt <= at ? measure.startedAt : null;
    return {
      at, value: valid(measure?.[mode]) ? measure[mode] : null,
      restart: measure?.restarted === true, startedAt,
    };
  });
  const values = points.filter(p => p.value != null).map(p => p.value);
  const low = values.length ? Math.min(...values) : 0, high = values.length ? Math.max(...values) : 0;
  const pad = Math.max((high - low) / 8, 1048576);
  const bottom = Math.max(0, Math.floor((low - pad) / 1048576) * 1048576);
  const top = Math.ceil((high + pad) / 1048576) * 1048576;
  const x = t => (t - start) / day * 100;
  const y = n => (top - n) / (top - bottom) * 100;
  const last = points.at(-1);
  return {
    now, start, points, values, high, bottom, top, x, y, last,
    stale: last && now - last.at > interval * 1.5,
    restarts: points.filter(p => p.restart && (!p.startedAt || p.startedAt > start)),
  };
}

function plot(s) {
  const { x, y, points, restarts, now } = s;
  // Keep the time axis fixed even on day one. Never bridge missing readings,
  // clock gaps, or a process restart with a line or a filled area.
  const runs = [];
  let previous;
  for (const p of points) {
    if (p.value !== null) {
      if (!previous || previous.value === null || p.restart || p.at - previous.at > interval * 1.5) runs.push([]);
      runs.at(-1).push(p);
    }
    previous = p;
  }
  const dot = p => `<i class="st-point" style="left:${x(p.at).toFixed(3)}%;top:${y(p.value).toFixed(3)}%"></i>`;
  let dots = "", line = "", area = "";
  for (const run of runs) {
    if (run.length === 1) { dots += dot(run[0]); continue; }
    const d = "M" + run.map(p => `${x(p.at).toFixed(3)} ${y(p.value).toFixed(3)}`).join("L");
    line += d;
    area += d + `V100 H${x(run[0].at).toFixed(3)}Z`;
    if (run.at(-1) === s.last) dots += dot(s.last);
  }
  const markers = restarts.map(p => `<i class="st-restart" style="left:${x(p.startedAt ?? p.at).toFixed(3)}%" title="${restartText(p,now)}"></i>`).join("");
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      ${area ? `<path d="${area}" class="st-area"/><path d="${line}" class="st-line" vector-effect="non-scaling-stroke"/>` : ""}
    </svg>${markers}${dots}<i class="st-cursor" hidden></i>`;
}

function restartText(p, now) {
  return p.startedAt ? `${time(p.startedAt, now, true)} 重启` : `${time(p.at, now)} 发现重启，启动时间未知`;
}
function eventList(s) {
  const events = s.restarts.map(p => restartText(p, s.now)).reverse();
  if (events.length > 1) return `<details><summary>观测到 ${events.length} 次重启</summary>${events.map(e => `<span>${e}</span>`).join("")}</details>`;
  if (events.length === 1) return `<span class="st-event">${events[0]}</span>`;
  if (s.last?.startedAt > s.start) return `<span>${time(s.last.startedAt, s.now, true)} 启动</span>`;
  return "";
}

function panel(s, key, title, failure) {
  const latest = !failure && !s.stale ? s.last?.value : null;
  const count = s.values.length;
  const note = failure || s.stale ? "数据已过期" : latest == null ? "缺少读数" : "最近";
  const value = latest == null ? "—" : mib(latest) + " MiB";
  const range = count ? `峰值 ${mib(s.high)} MiB · ${count} 个样本` : "暂无有效样本";
  const hint = count === 1 ? "已有 1 个样本，等待下次采样" : !count ? "暂时读不到这项内存" : "";
  const controls = count ? `role="slider" tabindex="0" aria-label="${title}内存，左右键查看采样" aria-valuemin="1" aria-valuemax="${s.points.length}" aria-valuenow="${s.points.length}" aria-valuetext="${time(s.last.at,s.now)} ${value}"` : "";
  return `<article class="st-service st-${key}" data-st-key="${key}">
    <div class="st-reading"><b>${title}</b><span class="st-at">${note}</span><strong>${value}</strong></div>
    <div class="st-chart">
      ${count > 1 ? `<div class="st-scale"><span>${mib(s.top)}</span><span>MiB</span><span>${mib(s.bottom)}</span></div>` : ""}
      <div class="st-plot" ${controls}>${plot(s)}${hint ? `<span class="st-hint">${hint}</span>` : ""}</div>
      <div class="st-axis"><span>${time(s.start,s.now)}</span><span>${stamp(s.now-day/2).slice(11,16)}</span><span>${time(s.now,s.now)}</span></div>
    </div>
    <div class="st-summary"><span>${range}</span>${eventList(s)}</div>
  </article>`;
}

function bindPlot(article, s) {
  const plot = article.querySelector(".st-plot");
  if (!plot.hasAttribute("tabindex")) return;
  const at = article.querySelector(".st-at"), value = article.querySelector("strong");
  const originalTime = at.textContent, originalValue = value.textContent;
  const cursor = plot.querySelector(".st-cursor");
  let index = s.points.length - 1;
  function show(i, t) {
    index = i;
    const point = s.points[i];
    const missing = t != null && Math.abs(point.at - t) > interval * .6;
    const when = missing ? t : point.at;
    at.textContent = time(when, s.now);
    value.textContent = missing ? "未采样" : point.value == null ? "缺测" : mib(point.value) + " MiB";
    cursor.hidden = false;
    cursor.style.left = s.x(when) + "%";
    plot.setAttribute("aria-valuenow", String(i + 1));
    plot.setAttribute("aria-valuetext", at.textContent + " " + value.textContent);
  }
  function reset() {
    index = s.points.length - 1;
    at.textContent = originalTime;
    value.textContent = originalValue;
    cursor.hidden = true;
    plot.setAttribute("aria-valuenow", String(index + 1));
    plot.setAttribute("aria-valuetext", time(s.last.at, s.now) + " " + originalValue);
  }
  function point(event) {
    const box = plot.getBoundingClientRect();
    const t = s.start + day * Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    let i = s.points.findIndex(p => p.at >= t);
    if (i < 0) i = s.points.length - 1;
    if (i > 0 && t - s.points[i - 1].at < s.points[i].at - t) --i;
    show(i, t);
  }
  plot.addEventListener("pointerdown", point);
  plot.addEventListener("pointermove", point);
  plot.addEventListener("pointerleave", e => { if (e.pointerType !== "touch") reset(); });
  plot.addEventListener("blur", reset);
  plot.addEventListener("keydown", e => {
    if (e.key === "Escape") return reset();
    const next = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: s.points.length - 1 }[e.key];
    if (!Number.isInteger(next)) return;
    e.preventDefault();
    show(Math.min(s.points.length - 1, Math.max(0, next)));
  });
}

export function mountServiceTrends(home, { request }) {
  const hosts = home.querySelector(".rd-hosts");
  if (!hosts) return () => {};
  const card = home.ownerDocument.createElement("section");
  card.className = "rd-block hs-trends";
  card.setAttribute("aria-label", "本机服务内存趋势");
  hosts.after(card);
  card.innerHTML = `<div class="st-head"><div><b>本机内存趋势</b><span>近 24 小时</span></div>
    <div class="st-tabs" role="group" aria-label="内存统计范围">
      <button type="button" data-st-mode="rssBytes" aria-pressed="true">进程 RSS</button>
      <button type="button" data-st-mode="serviceBytes" aria-pressed="false">服务总量</button>
    </div></div><div class="st-body"></div>
    <div class="st-foot"><span class="st-description">正在读取采样…</span><span class="st-stamp"></span></div>
    <div class="st-notice" role="status"></div>`;
  const body = card.querySelector(".st-body"), notice = card.querySelector(".st-notice");
  const description = card.querySelector(".st-description"), last = card.querySelector(".st-stamp");
  let report, mode = "rssBytes", failure = "", busy = false;
  function paint() {
    const rows = report?.rows || [];
    const latest = rows.at(-1)?.sampledAt;
    const notes = [];
    if (failure) notes.push(failure);
    if (report?.storageStatus === "memory_only") notes.push("历史写入失败，新样本仅保存在内存里。");
    if (report?.storageStatus === "unsupported") notes.push("当前系统不支持这项采样。");
    notice.textContent = notes.join(" ");
    if (!rows.length) {
      description.textContent = notes.length ? "" : "还没有样本，等待首次采样。";
      last.textContent = body.textContent = "";
      return;
    }
    const series = services.map(([key]) => seriesFor(report, key, mode));
    const expanded = [...body.querySelectorAll("details")].filter(el => el.open).map(el => el.closest("article").dataset.stKey);
    const focused = body.ownerDocument.activeElement;
    const active = body.contains(focused) ? focused.closest("article")?.dataset.stKey : null;
    body.innerHTML = services.map(([key, title], i) => panel(series[i], key, title, failure)).join("");
    [...body.querySelectorAll("article")].forEach((article, i) => {
      const key = article.dataset.stKey;
      const details = article.querySelector("details");
      if (details && expanded.includes(key)) details.open = true;
      bindPlot(article, series[i]);
      if (active === key) article.querySelector(focused.matches("summary") ? "summary" : ".st-plot")?.focus({ preventScroll: true });
    });
    const metric = mode === "rssBytes" ? "主进程常驻内存" : "服务 cgroup 总量，含子进程及缓存";
    description.textContent = metric + " · 各图独立刻度 · 每 5 分钟采样，缺测留空";
    last.textContent = valid(latest) ? `采样于 ${time(latest, report.generatedAt)} (UTC+8)` : "";
  }
  card.querySelectorAll("[data-st-mode]").forEach(button => button.addEventListener("click", () => {
    mode = button.dataset.stMode;
    for (const b of card.querySelectorAll("[data-st-mode]")) b.setAttribute("aria-pressed", String(b === button));
    paint();
  }));
  return async function refresh() {
    if (busy || !home.isConnected) return;
    busy = true;
    try {
      const result = await request("GET", "/api/service-trends");
      if (!valid(result?.generatedAt) || result.generatedAt >= 8.63e15 || !Array.isArray(result.rows) || result.rows.length > 320) throw new Error();
      report = result;
      failure = "";
    } catch (error) {
      failure = error?.status === 404 ? "当前后台暂未提供服务内存趋势。" : "内存趋势读取失败，请稍后刷新。";
    } finally { busy = false; }
    if (home.isConnected) paint();
  };
}

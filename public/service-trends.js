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

// Local advisories share the two existing refresh paths. Host pressure is a
// current machine-level observation, separate from longer per-process trends.
function capacity(label, input, now, ttl) {
  if (input?.status === "unconfigured") return { level: "unconfigured", text: label + "未接入" };
  const { sampledAt, memory } = input?.metrics || {};
  const { total, available } = memory || {};
  const stale = input?.status === "stale" || valid(sampledAt) && now - sampledAt > ttl;
  if (input?.status !== "sampled" || stale || !valid(sampledAt) || !sampledAt || sampledAt > now + 30_000 ||
      !valid(total) || !total || !valid(available) || available > total) {
    return { level: "unknown", text: label + (stale ? "读数过期" : "可用内存未知") };
  }
  const ratio = available / total;
  const level = ratio <= .05 ? "bad" : ratio <= .1 ? "warn" : "quiet";
  const percent = ratio > 0 && ratio < .001 ? "<0.1%" : (Math.ceil(ratio * 1000) / 10) + "%";
  return { level, text: `${label}可用 ${mib(available)} MiB（${percent}）` };
}

const metricLabels = [["rssBytes", "进程 RSS"], ["serviceBytes", "服务总量"]];
function reading(key, field, report, now, failure) {
  const last = report?.rows?.at(-1);
  if (report && !["ok", "memory_only"].includes(report.storageStatus))
    return { state: "missing", text: report.storageStatus === "unsupported" ? "当前系统不支持" : "暂无分析" };
  if (failure || !last || !valid(last.sampledAt) || last.sampledAt > now ||
      now - last.sampledAt > interval * 1.5 || !valid(last[key]?.[field])) {
    return { state: "missing", text: failure || last && now - last.sampledAt > interval * 1.5 ? "已过期" : "缺测" };
  }
  const check = report.memoryCheck;
  const v = check?.version === 1 ? check.services?.[key]?.[field] : null;
  const count = v?.count;
  if (!valid(count) || !count || count > 145 || count > report.rows.length || !valid(v.spanMs) || v.spanMs > day)
    return { state: "missing", text: "暂无分析" };
  const duration = Math.round(v.spanMs / 60_000);
  if (v.state === "rising" && count >= 9 && duration >= 38 && valid(v.deltaBytes) && v.deltaBytes > 0 &&
      valid(v.fromBytes) && valid(v.toBytes) && v.toBytes - v.fromBytes === v.deltaBytes) {
    return { state: "rising", text: `${duration} 分钟内持续增长 · 分段中位数 ${mib(v.fromBytes)} → ${mib(v.toBytes)} MiB`,
      summary: `${duration} 分钟内上升 ${mib(v.deltaBytes)} MiB` };
  }
  if ((v.state === "jump" || v.state === "recovered") && valid(v.peakBytes) &&
      valid(v.peakAt) && v.peakAt >= last.sampledAt - v.spanMs && v.peakAt <= last.sampledAt) {
    const status = v.state === "jump" ? "短时升高，待观察" : "短峰已回落";
    return { state: v.state, text: `${status} · ${time(v.peakAt,now)} 达 ${mib(v.peakBytes)} MiB` };
  }
  if (v.state === "learning") return { state: "learning", text: `连续 ${count} 次 · 还在采样` };
  if (v.state === "quiet" && count >= 9) return { state: "quiet", text: `连续 ${count} 次 · 未见持续增长` };
  return { state: "missing", text: "暂无分析" };
}

function mountWarning(home, card, clock) {
  const section = card.querySelector(".st-check");
  const headline = section.querySelector(".st-check-state");
  const hosts = section.querySelector(".st-capacity");
  const list = section.querySelector(".st-observations");
  const tip = section.querySelector(".st-advice");
  const button = home.ownerDocument.createElement("button");
  button.type = "button";
  button.className = "st-attention";
  button.hidden = true;
  home.querySelector("[data-rd-pending]")?.after(button);
  button.addEventListener("click", () => {
    section.open = true;
    section.querySelector("summary").focus({ preventScroll: true });
    section.scrollIntoView?.({ block: "center" });
  });
  let report, at, failure = false, local, remote;
  function update() {
    // Compare timestamps on the server's clock, even if this device is skewed.
    const now = report ? report.generatedAt + Math.max(0, clock() - at) : clock();
    const machines = [capacity("本机", local, now, 60_000),
      capacity("探测端主机", remote, now, 240_000)].filter(Boolean);
    const low = machines.filter(h => h.level === "bad" || h.level === "warn")
      .sort((a,b) => Number(b.level === "bad") - Number(a.level === "bad"));
    const readings = [];
    for (const [key, title] of services) for (const [field, label] of metricLabels)
      readings.push({ title: title + label, field, ...reading(key,field,report,now,failure) });
    const rising = readings.filter(r => r.state === "rising");
    const detail = low[0]?.text || (rising.length ? rising[0].title + " " + rising[0].summary : "");
    const includes = state => readings.some(r => r.state === state);
    const state = low[0]?.level || (rising.length ? "warn" : includes("jump") ? "watch" :
      includes("recovered") ? "recovered" : includes("missing") || includes("learning") ? "pending" : "quiet");
    const messages = {
      bad: "可用内存紧张", warn: low.length ? "可用内存偏低" : "内存持续增长",
      watch: "短时升高，等待后续采样", recovered: "短峰已回落",
      pending: includes("missing") ? "部分趋势暂时无法判断" : "正在积累连续样本",
      quiet: "未见持续增长",
    };
    const status = messages[state];
    const full = detail || (state === "quiet" && machines.some(m => m.level === "unknown") ?
      "服务未见持续增长 · 主机余量待核对" : status);
    section.dataset.level = state;
    if (headline.textContent !== full) headline.textContent = full;
    const alert = state === "bad" || state === "warn";
    button.hidden = !alert;
    if (alert) {
      button.dataset.level = state;
      button.textContent = `${status} · ${detail}　查看依据 ›`;
    }
    if (!alert && button.textContent) button.textContent = "";
    hosts.textContent = machines.map(h => h.text).join(" · ");
    // Use only fixed labels and validated numbers. No raw API string enters HTML.
    const diagnostic = readings.map(({ title, state, text }) =>
      `<div data-state="${state}"><b>${title}</b><span>${text}</span></div>`).join("");
    if (list.innerHTML !== diagnostic) list.innerHTML = diagnostic;
    const advice = [];
    if (low.length) advice.push("先核对可用内存与 Swap，推迟新的大任务。");
    if (rising.some(r => r.field === "rssBytes")) advice.push("对照任务结束后的 RSS，空闲后仍增长时再查运行日志。");
    else if (rising.length) advice.push("检查子进程与缓存占用，并对照主进程 RSS。");
    if (!advice.length && includes("jump")) advice.push("等任务结束后再看一次，单次高点不触发增长告警。");
    if (!advice.length && includes("learning")) advice.push("观察约 40 分钟后可判断增长，重启或缺测会重新计数。");
    tip.textContent = advice.join("");
  }
  return {
    history(data, error) {
      if (!error || !report) { report = data; at = clock(); }
      failure = !!error;
      update();
    },
    host(here, probe) { local = here; remote = probe; update(); },
  };
}

export function mountServiceTrends(home, { request, clock = Date.now }) {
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
    </div></div>
    <details class="st-check">
      <summary><b>内存预警</b><span class="st-check-state" role="status">正在核对采样…</span></summary>
      <div class="st-capacity"></div>
      <div class="st-observations"></div>
      <p class="st-advice"></p>
      <details class="st-rule"><summary>如何判断</summary>
        <p>主机可用内存降到 10% 时提醒，降到 5% 时重点提示。探测端仅检查可用内存。本机分别检查进程和服务总量的增长。</p>
        <p>看同一进程最近约 40 分钟、2、6 和 12 小时内的连续样本。分成四段，中位数逐段上升、首尾增量达到门槛，且最近仍在增长才提醒。重启和缺测会打断判断。</p>
        <p>门槛取首段中位数的 10%。RSS 最低 64 MiB、最高 256 MiB，服务总量最低 128 MiB、最高 512 MiB。曲线上升不能单独证明内存泄漏。仅在本页提醒，不会自动重启服务。</p>
      </details>
    </details>
    <div class="st-body"></div>
    <div class="st-foot"><span class="st-description">正在读取采样…</span><span class="st-stamp"></span></div>
    <div class="st-notice" role="status"></div>`;
  const body = card.querySelector(".st-body"), notice = card.querySelector(".st-notice");
  const description = card.querySelector(".st-description"), last = card.querySelector(".st-stamp");
  const warning = mountWarning(home, card, clock);
  let report, mode = "rssBytes", failure = "", busy = false;
  function paint() {
    const rows = report?.rows || [];
    const latest = rows.at(-1)?.sampledAt;
    const notes = [];
    if (failure) notes.push(failure);
    if (report?.storageStatus === "memory_only") notes.push("新样本仅保存在内存中，磁盘历史未确认。");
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
  async function refresh() {
    if (busy || !home.isConnected) return;
    busy = true;
    try {
      const result = await request("GET", "/api/service-trends");
      if (!valid(result?.generatedAt) || !result.generatedAt || result.generatedAt >= 8.63e15 ||
          !Array.isArray(result.rows) || result.rows.length > 320) throw new Error();
      report = result;
      failure = "";
    } catch (error) {
      failure = error?.status === 404 ? "当前后台暂未提供服务内存趋势。" : "内存趋势读取失败，请稍后刷新。";
    } finally { busy = false; }
    if (home.isConnected) {
      paint();
      warning.history(report, failure);
    }
  }
  refresh.observeHost = (local, probe) => { if (home.isConnected) warning.host(local, probe); };
  return refresh;
}

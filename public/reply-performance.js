// QQ 群聊回复性能。只按需读取聚合结果，不用时间戳或群名推断消息来源。
const ranges = [1, 6, 24, 48, 72];
const initial = {hours:24, group:"all", model:"all"};
const metrics = [["avgMs","平均"],["p50Ms","中位"],["p95Ms","P95"],["maxMs","最慢"]];
const esc = value => String(value ?? "").replace(/[&<>"']/g, c =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const valid = x => Number.isFinite(x) && x >= 0;
const count = x => Number.isSafeInteger(x) && x >= 0;
const stamp = x => Number.isSafeInteger(x) && x > 0 && x <= 8.64e15 - 28_800_000;
const num = n => count(n) ? n.toLocaleString("zh-CN") : "—";
const label = (text, fallback="未知") => esc(typeof text === "string" && text.trim()
  ? text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"").trim().slice(0,120) : fallback);
const parts = rows => Array.isArray(rows) ? rows.filter(x=>x && typeof x === "object") : [];
const duration = ms => {
  if (!valid(ms)) return "—";
  if (ms > 0 && ms < .001) return "＜0.001 毫秒";
  return ms >= 1000 ? Number((ms / 1000).toFixed(2)) + " 秒" : Number(ms.toFixed(3)) + " 毫秒";
};
const clock = (at, seconds=false) => stamp(at) ?
  new Date(at + 28_800_000).toISOString().slice(5,seconds ? 19 : 16).replace("-","/").replace("T"," ") : "未记录";
const icon = (d, size=16) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const chevron = icon("m9 5 7 7-7 7",14);
const usable = stats => count(stats?.samples) && stats.samples > 0;
function codeAllowed(type, value) {
  if (typeof value !== "string") return false;
  if (value === "all") return true;
  return type === "group" ? /^g-[0-9a-f]{16}$/.test(value) : /^(m-[0-9a-f]{16}|unknown)$/.test(value);
}
function validReport(r, filter) {
  return r?.schema === 1 && stamp(r.now) && stamp(r.from) && r.from <= r.now &&
    r.group === filter.group && r.model === filter.model && r.hours === filter.hours &&
    ["ready","partial","stale","missing"].includes(r.source?.status) &&
    ["groups","models","stages","slow"].every(k=>Array.isArray(r[k])) &&
    count(r.counts?.received) && count(r.counts.confirmed) && r.counts.confirmed <= r.counts.received &&
    r.total?.samples === r.counts.confirmed;
}
function frame() {
  const select = (key, name) => `<label><span>${name}</span><select data-qpf-select="${key}" disabled>
    <option value="all" selected>全部${name}</option></select></label>`;
  return `<header class="qpf-head">
    <a class="qpf-back" href="#/sessions" aria-label="返回会话" title="返回会话">${icon("M19 12H5m7-7-7 7 7 7",17)}<span>会话</span></a>
    <h1>回复性能</h1><p data-qpf-date>QQ 群聊</p>
    <button type="button" class="qpf-refresh" data-qpf-refresh>${icon("M21 3v6h-6M3 21v-6h6M5 8a8 8 0 0 1 14-2l2 3M3 15l2 3a8 8 0 0 0 14-2")}<span>刷新</span></button></header>
    <div class="qpf-filters">
      <div role="group" aria-label="时间范围" class="qpf-switch qpf-ranges">
        ${ranges.map(h=>`<button type="button" data-qpf-hours="${h}" aria-pressed="${h===initial.hours}" aria-label="近 ${h} 小时">${h} 小时</button>`).join("")}
      </div>
      <div class="qpf-selectors">${select("group","群聊")}${select("model","模型")}<button class="qpf-clear" type="button" data-qpf-reset disabled>重置</button></div>
    </div>
    <div class="qpf-feedback" role="status" aria-live="polite" aria-atomic="true"></div>
    <div class="qpf-data" aria-busy="true"></div>`;
}
function sourceNote(r) {
  const last = stamp(r.source.lastLogAt) ? ` 最近记录于 ${clock(r.source.lastLogAt,true)}。` : "";
  if (r.source.status === "missing") return "暂时没有可读取的计时日志。请先检查日志来源，稍后刷新。";
  if (r.source.status === "stale") return "当前显示较早的日志，近期回复可能尚未计入。" + last;
  if (r.source.status === "partial" || r.source.complete !== true) return "日志仅覆盖部分记录，统计范围可能小于所选时段。" + last;
  return "";
}
function overview(r) {
  const c = r.counts;
  return `<section class="qpf-card qpf-overview" aria-label="收件至确认">
    <div class="qpf-coverage"><h2>收件到 QQ 确认</h2><span><b>${num(c.confirmed)}</b> / ${num(c.received)} 轮可计时</span></div>
    <dl class="qpf-stats">${metrics.map(([key,title])=>`<div><dt>${title}${key==="p50Ms" ? "数" : ""}</dt>
      <dd>${duration(usable(r.total) ? r.total[key] : null)}</dd></div>`).join("")}</dl>
    ${count(c.estimated) && c.estimated>0 ? `<p class="qpf-estimate">可计时的回复中，有 ${num(c.estimated)} 轮按系统日志估算间隔。</p>` : ""}
    <details class="qpf-scope"><summary><span>QQ 首段 ${num(c.firstText)} 轮 · 有详情 ${num(c.detailed)} 轮</span><span>统计范围 ${chevron}</span></summary>
      <div><p>以网关收到消息到 QQ 平台确认发送为准。缺少可核对的间隔时不计入总耗时。平台确认不代表对方已读。</p>
        <p>P95 表示这组样本中至少 95% 的耗时不超过该值。样本较少时，P95 可能和最慢值相同。</p>
        <p>在所选群聊和时间内，${num(c.unattributedModel)} 轮未记录模型，另有 ${num(c.excluded)} 轮因记录冲突排除。此处两项不随模型筛选变化。</p>
        <p>模型来自本次登录已核对的回复。在会话中打开「回复过程」再刷新本页，可补充有记录的阶段。</p></div>
    </details>
  </section>`;
}
function split(b) {
  const pairs = parts(b?.segments);
  const first = pairs.find(s=>s.key==="first"), after = pairs.find(s=>s.key==="after");
  if (pairs.length!==2 || !valid(first?.ms) || !valid(after?.ms)) return "";
  const sum = first.ms + after.ms;
  const pct = sum>0 && Number.isFinite(sum) ? first.ms / sum * 100 : null;
  return `<div class="qpf-split">
    ${pct===null ? "" : `<div class="qpf-comp" aria-hidden="true"><i style="width:${pct.toFixed(3)}%"></i></div>`}
    <div class="qpf-leg"><span>等 QQ 首段 <b>${duration(first.ms)}</b></span><span>等发送确认 <b>${duration(after.ms)}</b></span></div>
    </div>`;
}
function comparison(b) {
  const chart = split(b);
  if (!usable(b) || !valid(b.ms) || !chart) return "";
  const heading = b.key==="tie" ? "两段平均耗时相同" : b.key==="first" ? "等首段更久" : b.key==="after" ? "等发送确认更久" : "";
  if (!heading) return "";
  return `<section class="qpf-card qpf-comparison" aria-label="等待时间对比">
    <div><h2>${heading}</h2><p>按 ${num(b.samples)} 轮同时有首段和确认的记录取平均</p></div>${chart}
    </section>`;
}
function stageList(rows, metric) {
  const measured = rows.filter(s=>usable(s) && valid(s[metric]));
  const high = measured.reduce((m,s)=>Math.max(m,s[metric]),0);
  return measured.length ? `<ul class="qpf-bars">${measured.map(s=>`<li>
      <div><span>${label(s.label)}</span><small>${num(s.samples)} 轮</small></div>
      <strong>${duration(s[metric])}</strong>
      <div class="qpf-track" data-qpf-stage="${s.key==="first" || s.key==="after" ? s.key : "other"}" aria-hidden="true"><i style="width:${(high ? s[metric]/high*100 : 0).toFixed(3)}%"></i></div>
    </li>`).join("")}</ul>` : '<p class="qpf-hint">该指标暂无可用读数。</p>';
}
function stages(r, metric) {
  const list = parts(r.stages).slice(0,30);
  const missing = list.filter(s=>!usable(s));
  return `<section class="qpf-card qpf-stages" aria-label="分段耗时">
    <div class="qpf-section-head"><h2>分段耗时</h2>
      <div class="qpf-switch" role="group" aria-label="分段指标">${metrics.map(([key,title])=>`<button type="button" data-qpf-metric="${key}" aria-pressed="${key===metric}">${title}</button>`).join("")}</div>
    </div>
    <p>各段按各自的样本计算，部分时间有重叠，不能相加。</p>
    <div data-qpf-bars aria-live="polite">${stageList(list,metric)}</div>
    ${missing.length ? `<details class="qpf-missing"><summary>${chevron} ${num(missing.length)} 项未采到</summary><p>${missing.map(s=>label(s.label)).join("、")}</p></details>` : ""}
    </section>`;
}
function traceTarget(row) {
  const j = row?.jump;
  if (!j || typeof j.key!=="string" || !/^agent:main:qqbot:(?:default:)?group:[0-9a-f]{32}$/i.test(j.key) ||
      !(typeof j.id==="string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(j.id) && !/[0-9a-f]{32}/i.test(j.id)) ||
      !stamp(j.at)) return null;
  return {key:j.key, id:j.id, at:j.at};
}
function slowRows(report) {
  return parts(report.slow).filter(row=>valid(row.totalMs) && stamp(row.at)).slice(0,10);
}
function slowest(r, canOpen) {
  const rows = slowRows(r);
  return `<section class="qpf-card qpf-slow" aria-label="最慢回复">
    <div class="qpf-section-head"><h2>最慢回复</h2>${rows.length ? `<span>前 ${rows.length} 轮</span>` : ""}</div>
    <p>按耗时从长到短排列，展开查看各段。时间为收件时刻。</p>
    ${rows.length ? rows.map((row,i)=>{
      const intro = split(row.bottleneck);
      const list = parts(row.stages).filter(s=>valid(s.ms) && !(intro && (s.key==="first" || s.key==="after"))).slice(0,30);
      if (!intro && valid(row.firstTextMs) && !list.some(s=>s.key==="first"))
        list.unshift({key:"first",label:"收件 → QQ 首段",ms:row.firstTextMs});
      const detail = !intro && !list.length ? "<p>暂无可核对的阶段计时。</p>" : intro;
      return `<details class="qpf-row"><summary><span class="qpf-rank">${String(i+1).padStart(2,"0")}</span>
        <span class="qpf-subject"><b>${label(row.group,"群聊")}</b><small>${clock(row.at,true)} · ${label(row.model,"模型未记录")}</small></span>
        <strong>${row.estimated===true ? "约 " : ""}${duration(row.totalMs)}</strong>${chevron}</summary>
        <div class="qpf-more">${row.estimated===true ? '<p class="qpf-timing-source">从收件到确认的间隔根据同轮系统日志估算。</p>' : ""}${detail}
          ${list.length ? `<dl>${list.map(s=>`<div><dt>${label(s.label)}</dt><dd>${duration(s.ms)}</dd></div>`).join("")}</dl>` : ""}
          ${canOpen && traceTarget(row) ? `<button type="button" data-qpf-trace="${i}">查看回复过程 ${chevron}</button>` : ""}
        </div>
      </details>`;
    }).join("") : '<p class="qpf-hint">没有可核对总耗时的回复。</p>'}
  </section>`;
}
function content(r, metric, canOpen) {
  const empty = r.counts.received === 0;
  if (empty) return `<div class="qpf-card qpf-empty"><h2>暂无可统计的群聊回复</h2>
    <p>${r.source.status === "missing" ? "有可用日志后再刷新。" : "可以扩大时段，或选择全部群聊和模型。"} </p>
    ${r.counts.excluded ? `<p>这段时间另有 ${num(r.counts.excluded)} 轮因记录冲突排除。</p>` : ""}</div>`;
  return overview(r) + comparison(r.bottleneck) +
    (usable(r.total) ? "" : '<p class="qpf-hint">还没有可核对的收件到确认间隔，已收到的阶段读数仍会列出。</p>') +
    `<div class="qpf-grid">${stages(r,metric)}${slowest(r,canOpen)}</div>`;
}
function optionHTML(values, type, selected) {
  const rows = [["all", type==="group" ? "全部群聊" : "全部模型"]];
  const seen = new Set(["all"]);
  for (const {value,label} of parts(values)) {
    if (!seen.has(value) && codeAllowed(type,value)) { rows.push([value,label]); seen.add(value); }
  }
  if (codeAllowed(type,selected) && !seen.has(selected)) rows.push([selected,"当前筛选"]);
  return rows.map(([v,l])=>`<option value="${v}"${selected === v ? " selected" : ""}>${label(l)}</option>`).join("");
}

export async function mount(host, ctx) {
  const page = host.ownerDocument.createElement("section");
  page.className = "qpf-center";
  page.innerHTML = frame();
  host.replaceChildren(page);
  const $ = query=>page.querySelector(query), all=query=>page.querySelectorAll(query);
  const data = $(".qpf-data"), note = $(".qpf-feedback"), head = $("[data-qpf-date]");
  const refresh = $("[data-qpf-refresh]"), reset = $("[data-qpf-reset]");
  let current = {...initial}, metric = "avgMs", report = null, generation = 0, stopped = false;
  const active = ()=>!stopped && page.parentNode===host && ctx.alive();
  const setPressed = (nodes, test)=>nodes.forEach(el=>el.setAttribute("aria-pressed",String(test(el))));
  function filters() {
    setPressed(all("[data-qpf-hours]"),el=>Number(el.dataset.qpfHours)===current.hours);
    reset.disabled = Object.keys(initial).every(k=>initial[k]===current[k]);
    for (const select of all("[data-qpf-select]")) {
      const key = select.dataset.qpfSelect;
      if (report) select.innerHTML = optionHTML(report[key+"s"], key, current[key]);
      else for (const option of select.options) option.selected=option.value===current[key];
      select.disabled = select.options.length < 2;
    }
  }
  function suspend() {
    if (stopped || page.parentNode!==host) return;
    generation++;
    current={...initial}; report=null;
    data.replaceChildren();
    for (const sel of all("[data-qpf-select]")) sel.innerHTML=optionHTML([],sel.dataset.qpfSelect,"all");
    filters();
    head.textContent="QQ 群聊";
    note.classList.add("qpf-alert");
    note.textContent="登录状态已变化，请登录后重新刷新。";
    data.setAttribute("aria-busy","false");
    refresh.disabled=false;
  }
  async function load(change) {
    if (!active()) return;
    const id = ++generation;
    if (change) {
      current = {...current,...change};
      report = null;
      data.replaceChildren();
      head.textContent="QQ 群聊";
    }
    filters();
    refresh.disabled=true;
    data.setAttribute("aria-busy","true");
    note.classList.remove("qpf-alert");
    note.textContent=report ? "正在刷新…" : "正在读取回复计时…";
    const request = new URLSearchParams(current);
    try {
      const r = await ctx.rawReq("GET","/api/qq/performance?"+request);
      if (!active() || generation!==id) return;
      if (!validReport(r,current)) throw new Error("Invalid report");
      report=r;
      head.textContent=`${clock(r.from)} 至 ${clock(r.now)} · UTC+8`;
      filters();
      data.innerHTML=content(r,metric,typeof ctx.openTrace==="function");
      note.textContent=sourceNote(r);
      note.classList.toggle("qpf-alert",!!note.textContent);
    } catch (error) {
      if (generation!==id) return;
      if (error?.status===401 || error?.status===403) return suspend();
      if (!active()) return;
      if (error?.status===400) {
        data.replaceChildren();
        report=null;
        head.textContent="QQ 群聊";
      }
      note.classList.add("qpf-alert");
      note.textContent = error?.status===400 && !reset.disabled ? "筛选项已失效，请重置后再试。"
        : report ? "刷新失败，仍显示上次结果。" : "暂时无法读取回复计时，请稍后刷新。";
    } finally {
      if (active() && generation===id) {
        data.setAttribute("aria-busy","false");
        refresh.disabled=false;
      }
    }
  }
  function onChange(e) {
    const type=e.target?.dataset?.qpfSelect;
    if (!active() || !["group","model"].includes(type)) return;
    const value=e.target.value;
    if (codeAllowed(type,value) && value!==current[type]) void load({[type]:value});
  }
  async function onClick(e) {
    const btn=e.target.closest?.("button");
    if (!active() || !btn || btn.disabled || !page.contains(btn)) return;
    const {qpfHours:hours,qpfMetric:key,qpfTrace:trace}=btn.dataset;
    if (btn===refresh) return load();
    if (btn===reset) return load(initial);
    if (ranges.includes(Number(hours)) && current.hours!==Number(hours)) return load({hours:Number(hours)});
    if (!report) return;
    if (key!==metric && metrics.some(([k])=>k===key)) {
      metric=key;
      setPressed(all("[data-qpf-metric]"),el=>el.dataset.qpfMetric===key);
      $("[data-qpf-bars]").innerHTML=stageList(parts(report.stages).slice(0,30),key);
    } else if (trace!==undefined && typeof ctx.openTrace==="function") {
      const target=traceTarget(slowRows(report)[Number(trace)]);
      if (!target) return;
      try {await ctx.openTrace(target);}
      catch { if (active()) ctx.toast?.("未能打开这条回复的计时"); }
    }
  }
  host.addEventListener("hosino:auth-suspend",suspend);
  page.addEventListener("change",onChange);
  page.addEventListener("click",onClick);
  await load();
  return ()=>{
    stopped=true; generation++; report=null;
    host.removeEventListener("hosino:auth-suspend",suspend);
    page.removeEventListener("change",onChange);
    page.removeEventListener("click",onClick);
    page.remove();
  };
}

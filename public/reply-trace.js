// The server returns a narrow, read-only projection of one selected reply.
const escape = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const count = n => Number.isSafeInteger(n) && n >= 0;
const number = n => count(n) ? n.toLocaleString("zh-CN") : "未记录";
const validTime = n => Number.isSafeInteger(n) && n >= 1e12 && n < 1e13;
const clock = n => validTime(n) ? new Date(n + 8 * 3600e3).toISOString().slice(5,19).replace("T"," ") : null;
const duration = n => !Number.isFinite(n) || n < 0 || n > 864e5 ? null :
  n < 1 && n > 0 ? "不到 1 毫秒" : n < 1000 ? Math.round(n) + " 毫秒" :
    (n / 1000).toLocaleString("zh-CN", {maximumFractionDigits:3}) + " 秒";
const money = n => "$" + n.toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:9});
function equivalent(estimate) {
  const {usd:a, upperUsd:b} = estimate || {};
  return Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= a
    ? a === b ? money(a) : money(a) + " – " + money(b)
    : null;
}
function toolText(summary, scope) {
  if (scope==="turn" && summary?.count===0 && summary.timed===0 && summary.failed===0 &&
      summary.voice===false && summary.ms==null) return ["本段历史未见调用", ""];
  if (!count(summary?.count) || !summary.count)
    return [null, scope==="turn" ? "缺少可核对的调用记录。" : "无法唯一关联触发消息，不能统计整轮工具。"];
  const {timed, failed, ms, count:n} = summary;
  const details = [];
  if (count(timed) && timed > 0 && duration(ms)) details.push(`${timed}/${n} 次有起止记录，重叠时段只算一次`);
  if (count(failed) && failed > 0) details.push(`${failed} 次报错`);
  const paired = count(timed) && timed>0 && duration(ms);
  if (!paired) details.unshift("未匹配到成对的调用和结束时间");
  return [`${n} 次 · ${paired ? "约 " + duration(ms) : "未计时"}`, details.join("，")];
}
function preflightTime(phases) {
  const {preflightMs:ms,queueMs} = phases;
  // A legacy integer is rounded. Never use it to replace an invalid or
  // conflicting precise sample, especially a sub-millisecond wait.
  if (!Object.hasOwn(phases,"preflightMs")) return count(queueMs) ? duration(queueMs) : null;
  if (!Number.isFinite(ms) || ms < 0 || ms > 864e5 ||
      (queueMs != null && queueMs !== Math.round(ms))) return null;
  if (ms > 0 && ms < .001) return "不到 0.001 毫秒";
  return ms.toLocaleString("zh-CN",{useGrouping:false,maximumFractionDigits:3}) + " 毫秒";
}
function deliveryText(delivery,receivedAt) {
  const d = delivery || {};
  if (d.status === "mirror") return ["网关已确认", "投递镜像未提供独立的 QQ 回执时间。"];
  if (d.status === "silent") return [null, "本轮选择了静默，未确认本条发送。"];
  if (d.status === "conflict") return [null, "本轮有静默标记和发送确认，无法判定本条投递。"];
  if (d.status === "no_qq_source") return [null, "没有关联到 QQ 来信。"];
  if (!["receipt","qq_send_log"].includes(d.status) || !["reply","turn"].includes(d.scope) || !clock(d.at)) return [null, "没有可核对的发送确认。"];
  const what = d.status === "receipt" ? "QQ 回执" : "发送成功日志";
  const scope = d.scope === "turn" ? "本轮首次" : "本条";
  const delay = duration(d.afterMs);
  let elapsed = null;
  if (delay && d.afterMsSource == null) elapsed = "收到消息后 " + delay;
  if (delay && d.afterMsSource==="journal" && d.status==="receipt" &&
      validTime(receivedAt) && d.at-receivedAt===d.afterMs) {
    elapsed = "按系统日志收件时刻估算，至回执共约 " + delay;
  }
  const send = d.status==="qq_send_log" && d.scope==="turn" ? duration(d.firstSendMs) : null;
  return [scope + "发送已确认", [what, clock(d.at), elapsed, send && "首次成功发送用时 " + send].filter(Boolean).join(" · ")];
}
// A platform confirmation and the plugin's first text are different events.
// Only subtract if both belong to this turn and share a verified origin.
function waitForConfirmation(result) {
  const p=result.phases || {}, d=result.delivery || {}, h=result.hostTiming;
  const first=p.firstTextMs, end=d.afterMs, journal=d.afterMsSource==="journal";
  // A file-only partial, a different ingress clock, or an SDK send log
  // does not establish both ends of this platform-receipt interval.
  if (result.scope!=="turn" || d.status!=="receipt" || !["turn","reply"].includes(d.scope) ||
      h?.version!==1 || h.state!=="matched" || h.firstTextSource==="file-only" ||
      !validTime(p.receivedAt) || !validTime(d.at) || h.receivedAt!==p.receivedAt ||
      !count(first) || !count(end) || !duration(end) || h.firstTextMs!==first ||
      end<first || d.at-p.receivedAt!==end || (d.afterMsSource!=null && !journal) ||
      !count(h.beforeAgentMs) || !count(h.agentToFirstTextMs) ||
      h.beforeAgentMs+h.agentToFirstTextMs!==first ||
      (journal ? end>180000 : !["ready","partial"].includes(result.logStatus))) return "";
  return "首段后又等" + (journal?"约 ":" ") + duration(end-first) + " 到平台确认。";
}
function stage(label, value, note = "", fallback="未知", extra="") {
  return `<li class="rt-stage${value ? "" : " rt-missing"}"><span>${escape(label)}</span><b>${escape(value || fallback)}</b>${note ? `<small>${escape(note)}</small>` : ""}${extra ? `<small class="rt-confirm-wait">${escape(extra)}</small>` : ""}</li>`;
}
const notes = {
  missing:"找不到 QQ 日志，仍会单独核对投递回执。",
  partial:"QQ 日志不完整，只列出能核对的记录。",
  stale:"QQ 日志已过期，暂不使用其中的耗时和发送标记。",
  unavailable:"暂时读不到 QQ 计时和回执。"
};
function tokenCost(result) {
  const u = result.usage || {}, price = equivalent(result.estimate);
  const date = price && /^\d{4}-\d\d-\d\d$/.test(result.estimate?.priceDate) ? "（" + result.estimate.priceDate + "）" : "";
  const tokens = [["输入",u.input ?? u.inputInclusive],["输出",u.output ?? u.outputInclusive],["读缓存",u.cacheRead],["写缓存",u.cacheWrite]];
  const sum = count(u.totalTokens) ? number(u.totalTokens) + " token" : "总量未记录";
  const complete=[u.input,u.output,u.cacheRead,u.cacheWrite].every(count);
  const estimateNote = price ? "按内置 API 价表" + date + "折算美元金额。" :
    !complete ? "缺少可拆分的用量明细，无法估价。" :
    !count(u.totalTokens) || !u.totalTokens || u.totalTokens!==u.input+u.output+u.cacheRead+u.cacheWrite
      ? "用量总数缺失、为零或与明细不符，无法估价。" : "没有可核对的模型单价或估值。";
  return `<section class="rt-usage"><h3>本条模型用量 <b>${sum}</b></h3>
    <dl class="rt-counts">${tokens.map(([k,n]) => `<div><dt>${k}</dt><dd>${number(n)}</dd></div>`).join("")}</dl>
    <dl class="rt-price"><div><dt>API 等价估值</dt><dd>${price || "暂无法估价"}</dd></div><div><dt>实际扣费</dt><dd>未知 · 无逐条账单</dd></div></dl>
    <p>${u.derived === true ? "总量由四项相加。" : ""}${count(u.inputInclusive) ? "输入可能已含缓存。" : ""}${estimateNote}仅计本条模型调用，不含其他步骤和语音费。${u.totalTokens === 0 ? "记录为 0 也无法确认免费。" : ""}</p></section>`;
}

const hostLabels = {
  unavailable:"暂时无法读取网关的阶段计时。",
  incomplete:"这段时间的日志不完整，等待下次核对。",
  ambiguous:"存在重复记录或时间冲突，无法确认属于本轮。",
  unverified:"未找到同一会话中唯一、完整的主任务记录。",
  busy:"正在核对其他回合，请稍后重新读取。",
  missing:"没有匹配到本轮的 QQ 收件记录。"
};
const precise = n => !Number.isFinite(n) || n < 0 || n > 180000 ? null :
  n > 0 && n < 1 ? (n<0.001?"不到 0.001":String(+n.toFixed(3)))+" 毫秒" :
  n < 1000 ? String(+n.toFixed(3))+" 毫秒" : duration(n);
function hostRow(name, value, indent=false) {
  return `<div${indent?' class="rt-child"':""}><dt>${name}</dt><dd>${value||"未记录"}</dd></div>`;
}
function hostDetail(id,title,value,body,open=false,hint="") {
  // The shared sheet focus loop discovers native summaries via [tabindex].
  return `<details data-rt-part="${id}"${open?" open":""}><summary tabindex="0"><span>${title}</span><b>${value}</b>${hint?`<small class="rt-insight">${escape(hint)}</small>`:""}</summary>${body}</details>`;
}
// Fixed keys in sampling order. Each interval includes work between marks.
const preclockNames = [
  ["sourceMs","准备消息来源"], ["scopeMs","来源与范围判定"],
  ["workspaceMs","准备工作区"], ["mediaMs","处理媒体与链接"],
  ["sessionMs","初始化会话"], ["modelMs","选择模型与渠道"],
  ["directivesMs","解析指令"], ["inlineMs","处理内联操作"],
  ["resolverTailMs","完成消息解析"], ["rebindMs","重新绑定来源"],
  ["preparedMs","准备运行上下文"], ["runtimeScopeMs","运行环境与许可"],
  ["admissionMs","队列与线程判定"], ["skillsMs","准备技能快照"],
  ["thinkingMs","检查思考能力"], ["embeddedMs","加载内置执行器"],
  ["accountMs","选择授权账号"], ["runnerMs","加载任务运行器"],
  ["queuePromptMs","排队与组装提示词"], ["routeMs","路由与权限处理"],
  ["imagesMs","读取本轮图片"], ["cronMs","记录消息与核对定时权限"]
];
function measuredRow([key,label,n],total,longest) {
  const value=precise(n);
  const bar=value && total>0 ? `<svg viewBox="0 0 100 3" preserveAspectRatio="none" aria-hidden="true"><rect height="3" width="${Math.min(100,n/total*100).toFixed(4)}"/></svg>` : "";
  return `<div data-rt-ms="${key}"${longest?' class="rt-longest"':""}><dt>${label}${bar}</dt><dd>${value||"未记录"}</dd></div>`;
}
function preclockDetail(c) {
  if (!precise(c?.ms) || c.ms>120000 || !c.parts) return "";
  const rows=preclockNames.map(([key,name])=>[key,name,c.parts[key]]);
  if (rows.some(([key,,n])=>!(key==="runtimeScopeMs" && n===null) && (!precise(n) || n>c.ms))) return "";
  const measured=rows.filter(([,,n])=>n!=null);
  const residual=Math.round(c.ms*1000)-measured.reduce((sum,[,,n])=>sum+Math.round(n*1000),0);
  const partial=c.parts.runtimeScopeMs===null;
  if (residual < -16 || (!partial && (residual>16 || c.unsegmentedMs>0))) return "";
  if (partial && c.unsegmentedMs!=null && (!precise(c.unsegmentedMs) || Math.abs(residual-Math.round(c.unsegmentedMs*1000))>16)) return "";
  const peak=Math.max(...measured.map(([,,n])=>n));
  const leaders=measured.filter(([,,n])=>precise(n)===precise(peak));
  const top=leaders.length===1 && peak>0 ? leaders[0] : null;
  const hint=top ? `${partial?"已记录项中":""}${top[1]}最久 · ${precise(top[2])}` : "";
  const gap=partial && c.unsegmentedMs>0 ? `<dl class="rt-boundary">${hostRow("未单独计时的部分",precise(c.unsegmentedMs))}</dl>` : "";
  return hostDetail("preclock","启动前准备 · 22 项",precise(c.ms),`
    <dl class="rt-clock">${rows.map(row=>measuredRow(row,c.ms,top===row)).join("")}</dl>${gap}
    <p>从准备消息来源到核对定时权限。各项按先后排列，条长表示占这段准备的比例。${partial?"运行环境与许可未单独记录。":""}</p>`,false,hint);
}
function extraTimings(h) {
  const m=h.mailbox, f=h.historyFast, gaps=[];
  const validQueue=!h.mailboxInvalid && precise(m?.waitMs) && precise(m.heldMs) && precise(m.otherMs) &&
    m.heldMs<=m.waitMs && m.otherMs<=m.waitMs && Math.abs(m.heldMs+m.otherMs-m.waitMs)<=1;
  const queue=validQueue ? hostDetail("mailbox","同群等待",precise(m.waitMs),`
    <dl class="rt-clock">${measuredRow(["heldMs","上一轮占用",m.heldMs],m.waitMs)}
      ${measuredRow(["otherMs","其余等待",m.otherMs],m.waitMs)}</dl>
    <p>同群内从排队到选中这条消息的时间。上方的预检排队由 QQ SDK 单独计时。</p>`,false,
    m.heldMs>0 ? "上一轮占用 "+precise(m.heldMs) : "") : "";
  const startup=h.preclockInvalid ? "" : preclockDetail(h.preclock);
  const history=!h.historyFastInvalid && precise(f?.ms) && typeof f.cold==="boolean" && typeof f.hot==="boolean" && !(f.cold && f.hot)
    ? hostDetail("history-fast","历史准备",precise(f.ms),`<dl>
        ${hostRow("冷路径",f.cold?"采用":"未采用")}${hostRow("热路径",f.hot?"采用":"未采用")}
      </dl><p>历史准备单独采样，无法用它推断原生交接时首次读取历史的耗时。</p>`) : "";
  for (const [key,label,present,reason] of [
    ["mailbox","同群等待",queue,"仅记录等待达到 250 毫秒的样本，本轮未采到。"],
    ["preclock","启动前准备",startup,"22 项明细只在部分路径限量采样，本轮未匹配。"],
    ["handoff","原生请求交接准备",!h.handoffInvalid && precise(h.handoff?.ms),"仅在准备较慢时记录，本轮未见慢日志。"],
    ["historyFast","历史准备",history,null]
  ]) {
    if (present) continue;
    const invalid=h[key+"Invalid"] || h[key]!=null;
    if (invalid || reason) gaps.push(`<p class="rt-reason${invalid?" rt-conflict":""}"><strong>${label}</strong><span>${invalid?"记录不完整或有冲突，无法核对。":reason}</span></p>`);
  }
  const note=gaps.join("");
  return {queue,startup,history,note};
}
const fileOnlyFirst = h => h?.firstTextSource==="file-only" && h.firstTextMs==null;
// First upstream event, nonempty text, SDK partial and QQ receipt are
// independent observations. No raw labels, ids or free-form log text here.
function firstTextSteps(h,fileOnly) {
  const r=h.relay, a=h.handoffInvalid ? null : h.handoff;
  const ready=precise(a?.ms) ? hostDetail("handoff","原生请求交接准备",precise(a.ms),`<dl>
      ${hostRow("建立连接",precise(a.connectionMs))}
      ${hostRow("准备运行环境",precise(a.runtimeMs))}
      ${hostRow("整理工具",precise(a.toolsMs))}
      ${hostRow("准备上下文",precise(a.contextMs))}
      ${precise(a.historyReadMs)?hostRow("其中，首次读取历史",precise(a.historyReadMs),true):""}
      ${hostRow("组装提示词",precise(a.promptMs))}
      ${hostRow("启动原生运行时",precise(a.runtimeStartMs))}
      ${precise(a.threadMs)?hostRow(a.resumed===true?"其中，恢复原生会话":"其中，原生会话处理",precise(a.threadMs),true):""}
    </dl>${!fileOnly && precise(a.readyToQqPartialMs)?`<dl class="rt-after-ready">${hostRow("交接就绪 → QQ 首段","约 "+precise(a.readyToQqPartialMs))}</dl>`:""}
    <p>仅在准备较慢时记录。交接后仍有客户端处理、上游响应和插件等待，不能全部算作模型生成。</p>`,r?.state!=="matched" && r?.state!=="partial") : "";
  if (!r) return ready;
  if (r.state!=="matched" && r.state!=="partial") {
    const reason=r.state==="missing" ? "中继仅限量采样，本轮没有匹配的首字样本。" :
      "中继记录的来源或时序无法与本轮核对。";
    return `<div class="rt-unmeasured"><span>主任务启动 → 上游首字</span><b>${r.state==="missing"?"未采到":"无法核对"}</b><small>${reason}</small></div>`+ready;
  }
  const full=r.state==="matched" && !!precise(r.relayToTextMs);
  const anchored=r.clock==="aligned" && !!precise(r.agentToRelayMs);
  const total=full && anchored && precise(r.agentToTextMs) ? r.agentToTextMs : null;
  const steps=[
    ["启动 → 中继收件",anchored?r.agentToRelayMs:null,"进入中继前"],
    ["中继收件 → 开始发送",r.relayToSendMs,"中继准备"],
    ["开始发送 → 首个事件",r.sendToFirstEventMs,"等待上游首个事件"],
    ["首个事件 → 上游首字",full?r.firstEventToTextMs:null,"首个事件后等待正文"],
  ];
  const measured=total>0 && steps.every(([,n])=>precise(n)) &&
    Math.abs(steps.reduce((sum,[,n])=>sum+n,0)-total)<0.002;
  const longest=measured ? steps.reduce((a,b)=>a[1]>=b[1]?a:b) : null;
  const bottleneck=longest && steps.filter(x=>longest[1]-x[1]<1).length===1 ? longest : null;
  let x=0;
  const graph=measured ? `<svg class="rt-ribbon" viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden="true">${steps.map(([,n])=>{
    const width=n/total*100, left=x;
    x+=width;
    return `<rect x="${left.toFixed(4)}" width="${width.toFixed(4)}" height="5"/>`;
  }).join("")}</svg>` : "";
  const unaligned=r.clock==="skew" || r.clock==="unknown";
  const text=!full ? "采样不完整" : total!=null ? "约 "+precise(total) : unaligned ? "时钟未对齐" : "未记录";
  const boundary=!full ? "" : total==null ? hostRow("中继收件 → 上游首字",precise(r.relayToTextMs))
    : hostRow("上游首字 → QQ 首段",fileOnly ? null : precise(r.textToQqPartialMs));
  const caption=bottleneck ? `<p class="rt-bottleneck">${bottleneck[2]}最久，约占首字前等待的 ${Math.round(bottleneck[1]/total*100)}%。</p>` : "";
  const note=!full ? "本轮没有完整的纯文字采样，首个事件可能只有状态信息，无法确认首字。" :
    unaligned ? "主任务与中继时钟无法对齐。只显示中继内部时长。" :
    "首字指中继收到的首段非空正文。首个事件可能只有状态信息。跨时钟分段为估算。";
  const m=r.metrics;
  const upstream=m && [m.outsideEngineMs,m.serviceMs,m.engineIapiTtftMs,m.engineServiceTtftMs].some(precise)
    ? hostDetail("upstream","上游自报耗时","独立计时",`<dl>
      ${hostRow("引擎服务首 token",precise(m.engineServiceTtftMs))}
      ${hostRow("引擎内部接口首 token",precise(m.engineIapiTtftMs))}
      ${hostRow("引擎服务总计",precise(m.serviceMs))}
      ${hostRow("引擎与客户端工具之外",precise(m.outsideEngineMs))}
      </dl><p>上游按自己的起点计时，首 token 可能不含正文。这些耗时与中继观测有重叠。</p>`) : "";
  return `<details class="rt-first" data-rt-part="first" open>
    <summary tabindex="0"><span>主任务启动 → 上游首字</span><b>${text}</b></summary>
    ${caption}${graph}<dl class="rt-leg">
      ${steps.map(([label,n])=>hostRow(label,precise(n))).join("")}
    </dl>${boundary?`<dl class="rt-boundary">${boundary}</dl>`:""}<p>${note}</p>
  </details>` + ready + hostDetail("relay","中继收件 → 回传本机",precise(r.relayToClientMs)||"未记录",`<dl>
    ${hostRow("准备请求",precise(r.prepareMs))}
    ${hostRow("等待上传通道",precise(r.uploadWaitMs))}
    ${hostRow("发送 → 本地回调",precise(r.sendCallbackMs))}
    ${hostRow("首个事件 → 建立响应",precise(r.firstToCreatedMs))}
    ${hostRow("建立响应 → 助手消息项",precise(r.createdToAssistantMs))}
    ${hostRow("助手消息项 → 上游首字",full?precise(r.assistantToTextMs):null)}
    ${hostRow("上游首字 → 响应结束",full?precise(r.textToTerminalMs):null)}
    ${hostRow("响应结束 → 回传本机",precise(r.terminalToClientMs))}
  </dl><p>本地发送回调可能晚于上游首个事件。回传本机只表示中继把响应交还客户端，QQ 发送另看回执。</p>`) + upstream;
}

function hostSteps(h) {
  if (!h || h.version!==1) return "";
  if (h.state!=="matched") {
    const note=Object.hasOwn(hostLabels,h.state) ? hostLabels[h.state] : "暂时无法核对本轮记录。";
    return `<li class="rt-host rt-host-empty"><b>首字与运行准备</b><span>${note}</span></li>`;
  }
  const fileOnly=fileOnlyFirst(h);
  const pre=h.beforeAgentMs, after=fileOnly ? null : h.agentToFirstTextMs, first=h.firstTextMs;
  const firstLabel=precise(first) || (fileOnly ? "首段仅见文件日志" : "首段时间未知");
  const split=precise(pre) && precise(after) && precise(first) && first>0 && first===pre+after;
  const p=split ? +(pre*100/first).toFixed(1) : 0;
  const a=h.setup, extra=extraTimings(h);
  const preparation=precise(a?.ms)
    ? hostDetail("setup","运行准备",precise(a.ms),`<dl>
        ${hostRow("模块加载",precise(a.moduleMs))}
        ${hostRow("模型目录查询",precise(a.catalogMs))}
        ${hostRow("策略处理",precise(a.policyMs))}
        ${hostRow("视觉能力判断",precise(a.visionMs))}
      </dl><p>这些步骤发生在主任务启动前，已包含在启动前的等待里。</p>`)
    : `<div class="rt-unmeasured"><span>运行准备</span><b>${h.setupInvalid?"记录不完整":"未采到"}</b><small>${h.setupInvalid?"准备记录有缺项或冲突，无法核对。":"模块加载、目录查询等只做限量采样。"}</small></div>`;
  const modes=[["runtime-tools","运行时工具"],["registered-tools","注册工具"]];
  const available=modes.flatMap(([key,label])=>{
    const seen=Array.isArray(h.builds)?h.builds.filter(x=>x?.phase===key):[];
    if (seen.length!==1 || !precise(seen[0].ms)) return [];
    const item=seen[0];
    return [hostDetail(key, "动态工具构建 · "+label, precise(item.ms),`<dl>
      ${hostRow("工具结构筛选",precise(item.schemaMs))}
      ${hostRow("工具配置筛选",precise(item.profileMs))}
      ${hostRow("命令行工具准备",precise(item.shellMs))}
      ${hostRow("其中，节点别名",item.aliasCalled===false?"未调用":precise(item.aliasMs),true)}
      </dl><p>节点别名的耗时包含在命令行工具准备中。分项只覆盖部分构建过程。</p>`)];
  });
  const builds=available.join("") || `<div class="rt-unmeasured"><span>动态工具构建</span><b>${h.buildsInvalid?"记录不完整":"未采到慢日志"}</b><small>${h.buildsInvalid?"构建记录缺项或相互冲突。":"只在构建较慢时记录明细，和实际调用工具分开计时。"}</small></div>`;
  return `<li class="rt-host">
    <div class="rt-host-title"><b>首段文字前</b><span>${firstLabel}</span></div>
    ${split?`<svg class="rt-split" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect width="${p}" height="4"/><rect x="${p}" width="${100-p}" height="4"/></svg>`:""}
    <dl class="rt-steps">
      ${hostRow("收到消息 → 主任务启动",precise(pre))}
      ${hostRow("主任务启动 → QQ 首段文字",precise(after))}
    </dl>
    ${extra.queue}${extra.startup}${firstTextSteps(h,fileOnly)}${extra.history}${preparation}${builds}
    ${extra.note}
    <p>QQ 首段是插件收到的局部回复，发送时间另看回执。${available.length>1?"两次构建分别记录。":""}各段有重叠，明细不重复加到总用时。</p>
  </li>`;
}

// Build the shareable text from typed measurements alone. Do not redact
// rendered markup, tool output, model strings, request URLs or error messages.
export function diagnosticText(result) {
 if(result?.schema!==1||result.status!=="ok"||!["turn","message","mirror"].includes(result.scope))return "";
 const p=result.phases||{},d=result.delivery||{},lines=["星野控制台 · 回复诊断"];
 const phase=(label,n,note="缺少独立计时",max=86400000)=>{
  const ok=typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=max;
  lines.push(label+"　"+(ok?(n>0&&n<.001?"不到 0.001":String(Math.round(n*1000)/1000))+" 毫秒":note));
 };
 const confirmed=["receipt","qq_send_log"].includes(d.status)&&["reply","turn"].includes(d.scope)&&validTime(d.at);
 const received=validTime(p.receivedAt);
 const turn=result.scope==="turn",h=turn&&received&&result.hostTiming?.state==="matched"&&result.hostTiming.version===1&&result.hostTiming.receivedAt===p.receivedAt?result.hostTiming:null;
 const end=turn&&confirmed&&received&&count(d.afterMs)&&d.afterMs<=86400000&&d.at-p.receivedAt===d.afterMs&&
   (d.afterMsSource==null||d.afterMsSource==="journal"&&d.status==="receipt"&&d.afterMs<=180000);
 const first=turn&&received&&count(p.firstTextMs)&&p.firstTextMs<=86400000&&(!h||h.firstTextSource==="file-only"||h.firstTextMs===p.firstTextMs);
 const same=first&&h&&h.receivedAt===p.receivedAt&&h.firstTextSource!=="file-only"&&count(h.beforeAgentMs)&&count(h.agentToFirstTextMs)&&h.beforeAgentMs+h.agentToFirstTextMs===p.firstTextMs;
 if(result.scope==="mirror")return lines.concat("投递镜像 · 缺少独立的 QQ 平台回执时间。").join("\n");
 if(turn){
  lines.push(received?"本轮有收件记录":"本轮收件时刻未核实");
  lines.push("预检排队　"+(preflightTime(p)||"缺少一致记录"));
  const mail=h?.mailbox;
  if(mail&&!h.mailboxInvalid&&[mail.waitMs,mail.heldMs,mail.otherMs].every(v=>!!precise(v))&&mail.heldMs<=mail.waitMs&&mail.otherMs<=mail.waitMs&&Math.abs(mail.waitMs-mail.heldMs-mail.otherMs)<=1){
   phase("同群等待",mail.waitMs);
   phase("其中上一轮占用",mail.heldMs)
  }else lines.push("同群等待　无可用的同轮记录");
  if(h&&!h.preclockInvalid&&preclockDetail(h.preclock)){
   const c=h.preclock;
   phase("启动前准备",c.ms);
   const costly=preclockNames.map(([key,label])=>({label,ms:c.parts[key]})).filter(t=>t.ms!=null&&t.ms>0).sort((a,b)=>b.ms-a.ms).slice(0,2);
   for(const t of costly)phase("其中"+t.label,t.ms);
  }
  phase("收件到主任务启动",same?h.beforeAgentMs:null,"缺少可核对的起点或分段",180000);
  phase("启动到 QQ 首段",same?h.agentToFirstTextMs:null,"缺少一致的首段记录");
  const relay=h?.relay;
  const aligned=same&&relay?.state==="matched"&&relay.clock==="aligned"&&precise(relay.relayToTextMs)&&precise(relay.agentToRelayMs)&&
    precise(relay.agentToTextMs)&&Math.abs(relay.agentToTextMs-relay.relayToTextMs-relay.agentToRelayMs)<0.002;
  phase("启动到上游首字",aligned?relay.agentToTextMs:null,"未采到或无法对齐",180000);
  if(aligned)phase("其中中继至上游首字",relay.relayToTextMs);
  if(h?.handoff&&!h.handoffInvalid&&precise(h.handoff.ms)){
   phase("原生请求交接准备",h.handoff.ms);
   const read=h.handoff.historyReadMs;
   if(precise(read)&&read<=h.handoff.ms)phase("其中首次读取历史",read)
  }else lines.push("原生请求交接准备　无可核对的慢日志");
  if(h&&!h.setupInvalid&&precise(h.setup?.ms))phase("运行准备",h.setup.ms);
  if(h&&!h.buildsInvalid&&Array.isArray(h.builds))for(const [key,name] of [["runtime-tools","运行时工具构建"],["registered-tools","注册工具构建"]]){
    const hits=h.builds.filter(b=>b?.phase===key);
    if(hits.length===1&&precise(hits[0].ms))phase(name,hits[0].ms);
  }
 }else lines.push("仅有本条记录，无法唯一关联上游回合。");
 phase("模型首 token",p.firstTokenMs);
 if(turn)phase("QQ 首段文字",first?p.firstTextMs:null,"未采到或存在冲突");
 phase("模型用时",p.modelMs);
 const t=result.tools;
 if(turn&&count(t?.count)&&t.count<=10000&&count(t.timed)&&count(t.failed)&&t.timed<=t.count&&t.failed<=t.count){
  if(t.count===0)lines.push(t.ms==null&&t.voice===false?"工具调用　本段历史未见调用":"工具调用　缺少一致记录");
  else {
   const valid=t.timed>0&&Number.isFinite(t.ms)&&t.ms>=0&&t.ms<=86400000;
   const observed=valid?`，其中 ${t.timed}/${t.count} 次有起止记录`:"";
   phase(`工具调用 ${t.count} 次，已记录报错 ${t.failed} 次${observed}`,valid?t.ms:null,"无配对计时");
   if(valid&&t.timed<t.count)lines.push("仅合计有起止记录的时段，重叠部分只算一次。");
  }
 }else lines.push("工具调用　缺少同轮记录");
 phase("语音合成",p.ttsMs,"无独立合成计时");
 lines.push("QQ 发送　"+(d.status==="conflict"?"证据冲突，无法确认":d.status==="silent"?"已标记静默":confirmed?(d.scope==="turn"?"本轮首次":"本条")+(d.status==="receipt"?"回执已确认":"有成功日志"):"无可核对的确认"));
 if(end)phase(d.status==="receipt"?"收件至回执"+(d.afterMsSource==="journal"?"（估算）":""):"收件至发送日志",d.afterMs);
 if(same&&end&&waitForConfirmation(result))phase("首段至平台确认"+(d.afterMsSource==="journal"?"（估算）":""),d.afterMs-p.firstTextMs);
 lines.push("分段可能重叠，不能直接相加。平台确认不代表对方已读。");
 return lines.join("\n")
}
function diagnosticPanel(body,result){
 const tool=body.querySelector("[data-rt-card]");if(!tool)return;
 const text=diagnosticText(result);
 if(!text){tool.remove();return}
 const box=tool.querySelector("textarea"),msg=tool.querySelector("[role=status]"),copy=tool.querySelector("[data-sx-copy]");
 const preview=tool.querySelector("#sx-trace-preview"),open=tool.querySelector(".sx-card-opener");
 open.onclick=()=>{
   if(!tool.isConnected||tool.closest("[aria-busy=true]"))return;
   preview.hidden=!preview.hidden;
   open.setAttribute("aria-expanded",String(!preview.hidden));
   open.querySelector("span").textContent=preview.hidden?"预览与复制":"收起";
   msg.textContent="";
 };
 box.value=text;
 copy.onclick=async()=>{
  if(!tool.isConnected||tool.closest("[aria-busy=true]")||tool.closest("[inert]"))return;
  box.value=text;box.focus();box.select();
  try{
   await navigator.clipboard.writeText(text);
   if(tool.isConnected)msg.textContent="已复制这份诊断卡。"
  }catch{
   if(tool.isConnected)msg.textContent="已选中摘要，请长按或用快捷键复制。"
  }
 };
}

export function renderReplyTrace(result) {
  if (result?.schema !== 1 || result.status !== "ok") {
    return '<p class="rt-state" role="status">当前历史窗口里无法唯一定位这条回复。刷新会话后再试。</p>';
  }
  const p = result.phases || {}, mirror = result.scope === "mirror";
  const label = mirror ? "投递镜像" : result.model && result.provider && !result.model.startsWith(result.provider + "/")
    ? result.provider + "/" + result.model : result.model || "模型未记录";
  const interval = duration(result.intervalMs);
  const when = clock(result.at);
  const [delivery, detail] = deliveryText(result.delivery,p.receivedAt);
  const [tools, toolNote] = toolText(result.tools,result.scope);
  const preflight=preflightTime(p), first=duration(p.firstTextMs);
  const token=duration(p.firstTokenMs), modelTime=duration(p.modelMs), voice=duration(p.ttsMs);
  const warning = mirror ? "这是一条投递记录，无法据此确定模型和用量。" :
    result.scope === "message" ? "无法唯一关联触发消息，只能核对这条回复自身的记录。" :
    result.hostTiming?.state==="matched" && !fileOnlyFirst(result.hostTiming) && ["stale","partial","missing"].includes(result.logStatus)
      ? "网关文件日志不完整。首段文字前的计时已单独核对系统日志。"
      : notes[result.logStatus] || "";
  return `<div class="rt-top">
      <strong>${escape(label)}</strong>${when ? `<time>${when} · UTC+8</time>` : ""}
      ${interval ? `<span>距触发消息约 ${interval} · 按记录时间估算</span>` : ""}
    </div>
    ${warning ? `<p class="rt-notice">${warning}</p>` : ""}
    <ol class="rt-list" aria-label="回复过程记录">
      ${mirror ? "" : [
        stage("收到 QQ 消息", clock(p.receivedAt), clock(p.receivedAt)?"":"没有可核对的同轮收件时刻。","未记录"),
        stage("预检排队", preflight, preflight?"":"未取得一致的 SDK 预检记录，和同群等待分开计时。"),
        result.scope==="turn" ? hostSteps(result.hostTiming) : "",
        stage("模型首 token",token,token?"":"本条缺少独立的首 token 计时，无法从首段文字推算。"),
        stage("首段文字",first,first?"从收到消息起算，可能包含多个 token。":"没有可核对的 QQ 首段文字计时。","未采到"),
        stage("模型用时",modelTime,modelTime?"":"本条缺少模型单次耗时，整轮用时还可能包含排队等步骤。","未记录"),
        stage("工具调用",tools,toolNote,"无法核对"),
        stage("语音合成",voice,voice?"":result.tools?.voice===true?"有语音工具记录，未单独记录合成时长。":"缺少合成计时，无法判断是否生成了语音。","未记录")
      ].join("")}
      ${stage("QQ 发送",delivery,detail,"未知",waitForConfirmation(result))}
    </ol>
    <p class="rt-method">${mirror ? "发送确认不能证明对方已读。" : "各阶段可能重叠。发送确认不代表已读。"}</p>
    ${mirror ? "" : tokenCost(result)}`;
}

export function showReplyTrace({sheet, rawReq, key, m}) {
  if (m?.role !== "assistant" || m.id == null || !key) return;
  const query = new URLSearchParams({key, id:m.id});
  if (validTime(m.ts)) query.set("at", String(m.ts));
  return sheet(`<div class="rt-head"><h2 id="rt-title">回复过程</h2><button type="button" data-rt-retry>重新读取</button><button type="button" data-rt-close aria-label="关闭回复过程">完成</button></div>
      <div class="rt-body" data-reply-trace-body aria-live="polite"></div>`, (panel, close) => {
    panel.setAttribute("aria-labelledby","rt-title");
    const body = panel.querySelector("[data-reply-trace-body]");
    const retry = panel.querySelector("[data-rt-retry]");
    panel.querySelector("[data-rt-close]").onclick = () => close();
    const expanded = new Map();
    const replace = html => {
      const focused=body.ownerDocument.activeElement;
      const part=focused?.matches?.("summary") && body.contains(focused) ? focused.parentElement?.dataset.rtPart : null;
      for (const section of body.querySelectorAll("details[data-rt-part]")) {
        expanded.set(section.dataset.rtPart, section.hasAttribute("open"));
      }
      body.innerHTML = html;
      for (const section of body.querySelectorAll("details[data-rt-part]")) {
        const id = section.dataset.rtPart;
        if (expanded.has(id)) section.toggleAttribute("open", expanded.get(id));
        if (part && id===part) section.querySelector("summary")?.focus({preventScroll:true});
      }
    };
    const host = panel.closest?.('[data-sheet="reply-trace"]');
    let generation = 0;
    const idle = () => {
      body.setAttribute("aria-busy","false");
      retry.disabled = false;
      retry.textContent = "重新读取";
    };
    // A preserved sheet can be reattached before the old GET settles.
    host?.addEventListener("hosino:auth-suspend", event => {
      if (event.target !== host || host._authSuspended !== true || !panel.isConnected) return;
      generation++;
      expanded.clear();
      body.innerHTML = '<p class="rt-state" role="status">已重新登录，请重新读取这条回复的记录。</p>';
      idle();
    });
    const load = async (refresh=false) => {
      if (retry.disabled || !panel.isConnected || host?._authSuspended) return;
      const requestGeneration = generation;
      const current = () => panel.isConnected && generation === requestGeneration;
      retry.disabled = true;
      retry.textContent = "读取中…";
      body.setAttribute("aria-busy", "true");
      body.querySelector?.("[data-rt-card]")?.remove?.();
      if (!body.childElementCount) body.innerHTML = '<p class="rt-state" role="status">正在核对这条回复的记录…</p>';
      try {
        const result = await rawReq("GET", "/api/chat/reply-trace?" + query + (refresh ? "&refresh=1" : ""));
        if (current()) {
          replace(renderReplyTrace(result));
          const list=body.querySelector?.(".rt-list");
          if (list?.insertAdjacentHTML) {
            list.insertAdjacentHTML("beforebegin", `<section class="sx-card" data-rt-card>
              <button type="button" class="sx-card-opener" aria-expanded="false" aria-controls="sx-trace-preview">脱敏诊断卡 <span>预览与复制</span></button>
              <div id="sx-trace-preview" hidden>
              <p>仅含分段时长和回执状态，省略消息、身份、时间点、模型和费用。确认内容后再分享。</p>
              <textarea readonly rows="8" aria-label="脱敏诊断卡预览"></textarea>
              <div class="sx-copy-row"><button type="button" data-sx-copy class="btn">复制诊断卡</button><span role="status"></span></div>
              </div></section>`);
            diagnosticPanel(body,result);
          }
        }
      } catch (error) {
        if (!current()) return;
        const reason = error?.status === 404 ? "当前服务尚未提供回复过程。" : "暂时读不到这条回复的记录，请稍后重试。";
        replace(`<p class="rt-state" role="status">${reason}</p>`);
      } finally {
        if (current()) idle();
      }
    };
    retry.onclick = () => load(true);
    void load();
  }, "reply-trace");
}

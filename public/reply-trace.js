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
function toolText(summary) {
  if (!count(summary?.count) || !summary.count) return [null, ""];
  const {timed, failed, ms, count:n} = summary;
  const details = [];
  if (count(timed) && timed > 0 && duration(ms)) details.push(`${timed}/${n} 次有起止记录，重叠时段只算一次`);
  if (count(failed) && failed > 0) details.push(`${failed} 次报错`);
  return [`${n} 次 · ${timed && duration(ms) ? "约 " + duration(ms) : "用时未知"}`, details.join("，")];
}
function deliveryText(delivery) {
  const d = delivery || {};
  if (d.status === "mirror") return ["网关已确认", "投递镜像未提供独立的 QQ 回执时间。"];
  if (d.status === "silent") return [null, "本轮选择了静默，未确认本条发送。"];
  if (d.status === "conflict") return [null, "本轮有静默标记和发送确认，无法判定本条投递。"];
  if (d.status === "no_qq_source") return [null, "没有关联到 QQ 来信。"];
  if (!["receipt","qq_send_log"].includes(d.status) || !["reply","turn"].includes(d.scope) || !clock(d.at)) return [null, "没有可核对的发送确认。"];
  const what = d.status === "receipt" ? "QQ 回执" : "发送成功日志";
  const scope = d.scope === "turn" ? "本轮首次" : "本条";
  const delay = duration(d.afterMs);
  const send = d.status==="qq_send_log" && d.scope==="turn" ? duration(d.firstSendMs) : null;
  return [scope + "发送已确认", [what, clock(d.at), delay && "收到消息后 " + delay, send && "首次成功发送用时 " + send].filter(Boolean).join(" · ")];
}
function stage(label, value, note = "") {
  return `<li class="rt-stage${value ? "" : " rt-missing"}"><span>${escape(label)}</span><b>${escape(value || "未知")}</b>${note ? `<small>${escape(note)}</small>` : ""}</li>`;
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
  const estimateNote = price ? "按内置 API 价表" + date + "估算美元金额。" : "用量明细或对应单价不足，无法估价。";
  return `<section class="rt-usage"><h3>本条模型用量 <b>${sum}</b></h3>
    <dl class="rt-counts">${tokens.map(([k,n]) => `<div><dt>${k}</dt><dd>${number(n)}</dd></div>`).join("")}</dl>
    <dl class="rt-price"><div><dt>估算价格</dt><dd>${price || "未知"}</dd></div><div><dt>实际扣费</dt><dd>未知 · 无账单凭据</dd></div></dl>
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
function hostDetail(id,title,value,body,open=false) {
  // The shared sheet focus loop discovers native summaries via [tabindex].
  return `<details data-rt-part="${id}"${open?" open":""}><summary tabindex="0"><span>${title}</span><b>${value}</b></summary>${body}</details>`;
}
const fileOnlyFirst = h => h?.firstTextSource==="file-only" && h.firstTextMs==null;
// First upstream event, nonempty text, SDK partial and QQ receipt are
// independent observations. No raw labels, ids or free-form log text here.
function firstTextSteps(h,fileOnly) {
  const r=h.relay, a=h.handoff;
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
    return `<div class="rt-unmeasured"><span>主任务启动 → 上游首字</span><b>${r.state==="missing"?"未采到":"无法核对"}</b></div>`+ready;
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
  const a=h.setup;
  const preparation=precise(a?.ms)
    ? hostDetail("setup","运行准备",precise(a.ms),`<dl>
        ${hostRow("模块加载",precise(a.moduleMs))}
        ${hostRow("模型目录查询",precise(a.catalogMs))}
        ${hostRow("策略处理",precise(a.policyMs))}
        ${hostRow("视觉能力判断",precise(a.visionMs))}
      </dl><p>这些步骤发生在主任务启动前，已包含在启动前的等待里。</p>`)
    : `<div class="rt-unmeasured"><span>运行准备</span><b>${h.setupInvalid?"记录不完整":"未采到"}</b></div>`;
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
  const builds=available.join("") || `<div class="rt-unmeasured"><span>动态工具构建</span><b>${h.buildsInvalid?"记录不完整":"未采到慢日志"}</b></div>`;
  return `<li class="rt-host">
    <div class="rt-host-title"><b>首段文字前</b><span>${firstLabel}</span></div>
    ${split?`<svg class="rt-split" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect width="${p}" height="4"/><rect x="${p}" width="${100-p}" height="4"/></svg>`:""}
    <dl class="rt-steps">
      ${hostRow("收到消息 → 主任务启动",precise(pre))}
      ${hostRow("主任务启动 → QQ 首段文字",precise(after))}
    </dl>
    ${firstTextSteps(h,fileOnly)}${preparation}${builds}
    <p>QQ 首段是插件收到的局部回复，发送时间另看回执。首字与运行准备限量采样，工具构建只在慢日志中细分。${available.length>1?"两次构建分别记录。":""}明细不重复加到总用时。</p>
  </li>`;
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
  const [delivery, detail] = deliveryText(result.delivery);
  const [tools, toolNote] = toolText(result.tools);
  const warning = mirror ? "这是一条投递记录，无法据此确定模型和用量。" :
    result.scope === "message" ? "无法唯一关联触发消息。这里只显示本条记录，其他阶段保留未知。" :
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
        stage("收到 QQ 消息", clock(p.receivedAt)),
        stage("预检排队", duration(p.queueMs)),
        result.scope==="turn" ? hostSteps(result.hostTiming) : "",
        stage("模型首 token", duration(p.firstTokenMs)),
        stage("首段文字", duration(p.firstTextMs), duration(p.firstTextMs) ? "从收到消息起算，可能包含多个 token。" : ""),
        stage("模型用时", duration(p.modelMs)),
        stage("工具调用", tools, toolNote),
        stage("语音合成", duration(p.ttsMs), !duration(p.ttsMs) && result.tools?.voice ? "有语音工具记录，未单独记录合成时长。" : "")
      ].join("")}
      ${stage("QQ 发送", delivery, detail)}
    </ol>
    <p class="rt-method">${mirror ? "发送确认不能证明对方已读。" : "各阶段可能重叠。缺少证据时标为未知。发送确认不代表已读。"}</p>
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
      for (const section of body.querySelectorAll("details[data-rt-part]")) {
        expanded.set(section.dataset.rtPart, section.hasAttribute("open"));
      }
      body.innerHTML = html;
      for (const section of body.querySelectorAll("details[data-rt-part]")) {
        const id = section.dataset.rtPart;
        if (expanded.has(id)) section.toggleAttribute("open", expanded.get(id));
      }
    };
    const load = async () => {
      if (retry.disabled) return;
      retry.disabled = true;
      retry.textContent = "读取中…";
      body.setAttribute("aria-busy", "true");
      if (!body.childElementCount) body.innerHTML = '<p class="rt-state" role="status">正在核对这条回复的记录…</p>';
      try {
        const result = await rawReq("GET", "/api/chat/reply-trace?" + query);
        if (panel.isConnected) replace(renderReplyTrace(result));
      } catch (error) {
        if (!panel.isConnected) return;
        const reason = error?.status === 404 ? "当前服务尚未提供回复过程。" : "暂时读不到这条回复的记录，请稍后重试。";
        replace(`<p class="rt-state" role="status">${reason}</p>`);
      } finally {
        if (panel.isConnected) {
          body.setAttribute("aria-busy","false");
          retry.disabled = false;
          retry.textContent = "重新读取";
        }
      }
    };
    retry.onclick = load;
    void load();
  }, "reply-trace");
}

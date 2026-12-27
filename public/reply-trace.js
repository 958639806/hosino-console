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
    notes[result.logStatus] || "";
  return `<div class="rt-top">
      <strong>${escape(label)}</strong>${when ? `<time>${when} · UTC+8</time>` : ""}
      ${interval ? `<span>距触发消息约 ${interval} · 按记录时间估算</span>` : ""}
    </div>
    ${warning ? `<p class="rt-notice">${warning}</p>` : ""}
    <ol class="rt-list" aria-label="回复过程记录">
      ${mirror ? "" : [
        stage("收到 QQ 消息", clock(p.receivedAt)),
        stage("预检排队", duration(p.queueMs)),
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
    const load = async () => {
      if (retry.disabled) return;
      retry.disabled = true;
      retry.textContent = "读取中…";
      body.setAttribute("aria-busy", "true");
      if (!body.childElementCount) body.innerHTML = '<p class="rt-state" role="status">正在核对这条回复的记录…</p>';
      try {
        const result = await rawReq("GET", "/api/chat/reply-trace?" + query);
        if (panel.isConnected) body.innerHTML = renderReplyTrace(result);
      } catch (error) {
        if (!panel.isConnected) return;
        const reason = error?.status === 404 ? "当前服务尚未提供回复过程。" : "暂时读不到这条回复的记录，请稍后重试。";
        body.innerHTML = `<p class="rt-state" role="status">${reason}</p>`;
      } finally {
        body.setAttribute("aria-busy","false");
        retry.disabled = false;
        retry.textContent = "重新读取";
      }
    };
    retry.onclick = load;
    void load();
  }, "reply-trace");
}

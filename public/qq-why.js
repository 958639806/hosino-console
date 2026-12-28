// One inbound message, not the latest decision of the group. The renderer
// accepts only the documented enums; no transcript, raw error or log text.
const group = /^agent:main:qqbot:(?:default:)?group:[a-f0-9]{32}$/i;
const validId = id => (Number.isSafeInteger(id) && id >= 0) ||
  (typeof id === "string" && /^[^\s\x00-\x1f"'\\[\]]{1,256}$/.test(id) &&
   id !== "unknown" && !/[\uD800-\uDFFF]/u.test(id));
const validMessage = ({key,id,at} = {}) => typeof key === "string" && group.test(key) && validId(id) &&
  Number.isSafeInteger(at) && at >= 1e12 && at < 1e13;
export function canShowQqWhy(key,m) {
  if (m?.role !== "user" || !validMessage({key,id:m.id,at:m.ts})) return false;
  if (Object.hasOwn(m,"qqInbound")) return m.qqInbound === true;
  // Old cached history pages predate the explicit transport flag. These
  // hints can offer a lookup but never establish the result of a decision.
  const k = typeof m.idempotencyKey === "string" ? m.idempotencyKey : "";
  if (/^(?:announce:|[a-f0-9-]{36}:user$)/i.test(k)) return false;
  return /^channel-user:/i.test(k) || (typeof m.senderId === "string" && /^[a-f0-9]{32}$/i.test(m.senderId));
}

const verdicts = {
  confirmed:["ok","QQ 已确认发送","本轮至少一段回复已获 QQ 确认。其余分段和对方是否已读，仍需单独核对。"],
  silent:["calm","本轮选择了静默","这一轮有明确的不接话记录。这里只展示决定，不推测原因。"],
  blocked:["calm","消息被规则拦下","这条消息没有通过当时的接话规则。"],
  run_failed:["bad","主任务执行失败","本轮有失败记录。发送情况还要单独核对。"],
  tool_failed:["bad","有工具调用失败","工具报错后仍可能生成回复，请单独查看发送记录。"],
  not_attempted:["calm","没有尝试发送","记录明确表明本轮没有向 QQ 提交回复。"],
  unconfirmed:["warn","已尝试发送，尚未确认","目前没有能对应到本轮的发送确认。请先核对 QQ，避免重复发送。"],
  started:["calm","已记录任务启动","暂时找不到本轮的结束记录。无法判断现在是否仍在处理。"],
  completed:["calm","主任务已完成","还没有足够的记录确认回复是否发到了 QQ。"],
  conflict:["warn","记录有冲突","不同记录无法相互印证，暂时不能对这条消息下结论。"],
  unknown:["muted","暂时无法判断","同轮记录不足。当前群设置也无法说明这条消息当时是如何处理的。"]
};
const reasons = {
  queue_expired:["预检排队","等待超时","warn","排队时间已超过预检时限。"],
  run_blocked:["任务检查","已拦截","calm","有明确的主任务拦截记录。"],
  send_error:["发送调用","出现错误","bad","发送调用报错，未拿到 QQ 确认。"],
  model_error:["模型处理","返回错误","bad","有模型步骤报错。"]
};
const evidenceNotes = {
  missing:"找不到能对应到本条消息的系统日志，可能未采集或已超出记录范围。",
  incomplete:"本轮记录不完整。若消息刚发出，稍后可以重新读取。",
  unavailable:"暂时读不到部分运行记录，请稍后重试。",
  busy:"正在核对其他消息，稍后可以重新读取。"
};
const verdictKey = d => {
  const {run,decision,delivery,evidence,outcome} = d;
  if (evidence === "conflict" || outcome === "conflict" ||
      (["silent","blocked"].includes(decision) && ["confirmed","unconfirmed"].includes(delivery))) return "conflict";
  // A missing file or a partial query may coexist with independent evidence.
  // Never promote a reason without the corresponding individual signal.
  const supported = {
    confirmed: delivery === "confirmed", unconfirmed: delivery === "unconfirmed",
    not_attempted: delivery === "not_attempted", silent: decision === "silent",
    blocked: decision === "blocked", started: run === "started",
    completed: run === "succeeded", run_failed: run === "failed",
    tool_failed: d.toolFailed === true
  };
  return typeof outcome === "string" && Object.hasOwn(supported,outcome) && supported[outcome] ? outcome : "unknown";
};
const duration = n => {
  if (!Number.isFinite(n) || n < 0 || n > 86400000) return "";
  if (n > 0 && n < 0.001) return "不到 0.001 毫秒";
  return (n >= 1000 ? n / 1000 : n).toLocaleString("zh-CN", {maximumFractionDigits:3}) +
    (n >= 1000 ? " 秒" : " 毫秒");
};
function resultBox([tone,label,note]) {
  return `<div class="qw-summary qw-${tone}"><strong>${label}</strong><p>${note}</p></div>`;
}
function fact(label,value,tone="muted",note="") {
  return `<li class="qw-${tone}"><span>${label}</span><b>${value}</b>${note ? `<small>${note}</small>` : ""}</li>`;
}
function facts(d) {
  const received = d.ingress === "received";
  const {run,decision,delivery} = d;
  const hasRun = ["started","failed","succeeded"].includes(run);
  const hasSend = ["confirmed","unconfirmed","not_attempted"].includes(delivery);
  const hasDecision = decision === "silent" || decision === "blocked";
  const reason = typeof d.reason === "string" && Object.hasOwn(reasons,d.reason) ? d.reason : null;
  const step = reason ? fact(...reasons[reason]) : "";
  const {start,first,ack} = d.ms || {};
  const startMs = received && hasRun ? duration(start) : "";
  const firstMs = received ? duration(first) : "";
  const ackMs = received && delivery === "confirmed" ? duration(ack) : "";
  // Do not turn incompatible time origins into a fabricated interval.
  const ordered = !(startMs && firstMs && first < start) && !(ackMs && (
    (startMs && ack < start) || (firstMs && ack < first)));
  if (!received && !hasRun && !hasSend && !hasDecision && d.toolFailed !== true && d.preparation !== true && !step) return "";
  return `<ol class="qw-steps" aria-label="本条消息的处理记录">
    ${fact("QQ 消息",received ? "已收到" : "收件未核实",received ? "ok" : "muted")}
    ${reason==="queue_expired" ? step : ""}
    ${d.preparation === true ? fact("启动前准备","有记录","ok") : ""}
    ${reason==="run_blocked" ? step : ""}
    ${decision==="blocked" && !["queue_expired","run_blocked"].includes(reason) ? fact("接话判断","规则拦截","calm") : ""}
    ${fact("主任务",run==="succeeded" ? "已完成" : run==="failed" ? "执行失败" : run==="started" ? "已启动" : "未核实",
      run==="failed" ? "bad" : hasRun ? "ok" : "muted",ordered && startMs ? "收件后 "+startMs+" 启动" : "")}
    ${reason==="model_error" ? step : ""}
    ${d.toolFailed===true ? fact("工具调用","有失败记录","bad") : ""}
    ${decision==="silent" ? fact("接话判断","主动静默","calm") : ""}
    ${ordered && firstMs ? fact("插件收到首段文字","收件后 "+firstMs,"ok") : ""}
    ${reason==="send_error" ? step : ""}
    ${fact("发往 QQ",delivery==="confirmed" ? "已确认" : delivery==="unconfirmed" ? "已尝试，待确认" :
      delivery==="not_attempted" ? "未尝试" : "未核实",delivery==="confirmed" ? "ok" :
      delivery==="unconfirmed" ? "warn" : delivery==="not_attempted" ? "calm" : "muted",
      ordered && ackMs ? "收件后 "+ackMs+" 确认" : "")}
    </ol>${!ordered ? '<p class="qw-note">记录中的时间先后不一致，暂不显示间隔。</p>' : ""}`;
}
export function renderQqWhy(d) {
  if (d?.schema !== 1 || !["ok","unsupported","not_found"].includes(d.status))
    return resultBox(["warn","暂时无法核对","当前服务返回的记录格式无法识别，请刷新控制台后重试。"]);
  if (d.status === "unsupported")
    return resultBox(["muted","这条消息不支持核对","目前仅支持来源明确的 QQ 群聊来信。"]);
  if (d.status === "not_found")
    return resultBox(["muted","找不到这条消息","当前历史范围内无法唯一定位这条来信。请刷新会话并重新选择。"]);
  const key = verdictKey(d);
  if (key === "conflict") return resultBox(verdicts.conflict);
  const note = typeof d.evidence === "string" && Object.hasOwn(evidenceNotes,d.evidence) ? evidenceNotes[d.evidence] : "";
  const summary = key==="blocked" && d.reason==="queue_expired"
    ? ["warn","预检排队超时","消息在预检队列中等待过久，已到达处理时限。"]
    : key==="blocked" && d.reason==="run_blocked"
      ? ["calm","主任务被拦截","系统记录了拦截结果。当前设置无法证明当时命中了哪条规则。"]
      : key==="completed" && d.reason==="send_error" && d.delivery==="unknown"
        ? ["warn","发送调用报错","主任务已完成，未获得 QQ 的发送确认。暂时无法确定请求是否已到达平台。"]
        : verdicts[key];
  return resultBox(summary) + facts(d) + (note ? `<p class="qw-note">${note}</p>` : "");
}

function requestError(status) {
  if (status === 401) return "请重新登录后再读取。";
  if (status === 403) return "当前账号无权读取这条记录。";
  if (status === 404 || status === 501) return "当前服务暂未提供回复判断。";
  if (status === 400) return "消息定位信息不完整。请刷新会话后重新选择。";
  if (status === 429) return "读取过于频繁，稍后再试。";
  return "读取暂时失败，请稍后重试。";
}
function attach(host,{rawReq,alive,message,close}) {
  if (!host?.isConnected || alive?.() === false) return () => {};
  if (!message || !validMessage(message)) {
    host.innerHTML = '<p class="qw-note" role="status">缺少消息定位信息，请重新选择一条 QQ 群聊来信。</p>';
    return () => {};
  }
  const {key,id,at} = message;
  const query = new URLSearchParams({key,id,at:String(at)});
  const stamp = new Date(at+8*3600e3).toISOString().slice(0,19).replace("T"," ");
  const overlay = host.closest?.('[data-sheet="qq-why"]');
  host.innerHTML = `<section class="qw-root">
    <div class="qw-head"><h2 id="qw-title">回复判断</h2>
      <button type="button" data-qw-retry>重新读取</button>
      ${close ? '<button type="button" data-qw-close aria-label="关闭回复判断">完成</button>' : ""}
    </div>
    <p class="qw-hint">会话时间 · ${stamp} · UTC+8</p>
    <div data-qw-result aria-live="polite" aria-atomic="true"></div>
    <p class="qw-foot">只核对这条消息的已有记录，不会触发回复。</p>
  </section>`;
  if (overlay) host.setAttribute("aria-labelledby","qw-title");
  const body = host.querySelector("[data-qw-result]");
  const retry = host.querySelector("[data-qw-retry]");
  const done = host.querySelector("[data-qw-close]");
  let generation = 0, disposed = false;
  const active = () => !disposed && body.isConnected && !overlay?._authSuspended && alive?.() !== false;
  const busy = loading => {
    retry.disabled = loading;
    retry.textContent = loading ? "读取中…" : "重新读取";
    body.setAttribute("aria-busy",String(loading));
  };
  const reset = e => {
    if (e.target !== overlay || overlay._authSuspended !== true || disposed || !body.isConnected) return;
    generation++;
    busy(false);
    body.innerHTML = '<p class="qw-note" role="status">已重新登录，请重新读取这条消息的记录。</p>';
  };
  overlay?.addEventListener("hosino:auth-suspend",reset);
  const load = async (refresh=false) => {
    if (!active() || retry.disabled) return;
    const expected = ++generation;
    const current = () => expected===generation && active();
    busy(true);
    if (!body.childElementCount) body.innerHTML = '<p class="qw-note">正在核对这条消息的记录…</p>';
    try {
      const data = await rawReq("GET","/api/qq/why?"+query+(refresh?"&refresh=1":""));
      if (current()) body.innerHTML = renderQqWhy(data);
    } catch (error) {
      if (current()) body.innerHTML = `<p class="qw-note" role="status">${requestError(error?.status)}</p>`;
    } finally {
      if (current()) busy(false);
    }
  };
  if (done) done.onclick = () => close();
  retry.onclick = () => load(true);
  void load();
  return () => {
    disposed = true;
    generation++;
    overlay?.removeEventListener("hosino:auth-suspend",reset);
    retry.onclick = null;
    if (done) done.onclick = null;
  };
}
export async function mount(host,ctx) {
  return attach(host,ctx);
}
export function showQqWhy({sheet,rawReq,key,m}) {
  if (!canShowQqWhy(key,m)) return;
  const message = {key,id:m.id,at:m.ts};
  return sheet("",(panel,close) => {
    const release = attach(panel,{rawReq,message,close});
    const overlay = panel.closest?.('[data-sheet="qq-why"]');
    if (!overlay) return;
    const prev = overlay._onclose;
    overlay._onclose = () => { release(); prev?.(); };
  },"qq-why");
}

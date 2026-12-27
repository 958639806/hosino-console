const reasons = Object.freeze({
  disabled:"已关闭",group_disabled:"本群已停用",paused:"已暂停",tech_mode:"技术模式中",scene_mention:"当前只在点名时回复",
  quiet_hours:"安静时段",no_activity:"等待首条群消息",not_idle:"还没到冷场时间",cooldown:"仍在冷却",daily_cap:"达到今日上限",
  probability_zero:"触发概率为零",probability_miss:"本次概率未命中",backoff:"连续未获回应，已降频",
  runtime_unavailable:"心跳执行入口不可用",pending:"正在等待执行",aborted:"任务已取消",rejected:"请求未获准",failed:"执行失败",
  completed:"执行完成",silent:"本次选择不说话",delivered:"平台已确认发送",unconfirmed:"结果待核对",config_changed:"设置变化，已取消",
  busy:"本轮忙碌，稍后再查",target_unavailable:"会话暂不可用",stale:"等待新记录",interval:"距上次发送还没到最短间隔",off:"已关闭",timeout:"执行超时，结果待核对",
  circuit:"发送暂停中",unanswered:"连续未获回应",tech:"技术模式中",console_active:"最近用过控制台",typing:"正在连续输入",
  never_talked:"尚无私聊记录",recent_talk:"刚刚聊过",scanning:"等待检查"
});
const safe=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const time=t=>Number.isSafeInteger(t)&&t>0&&t<253402270000000 ? new Date(t+8*3600e3).toISOString().slice(5,16).replace("T"," ") : "暂无记录";
const phase=(title,value,yes,no)=>`<div data-fact="${value===true?"yes":value===false?"no":"unknown"}"><dt>${title}</dt><dd>${value===true?yes:value===false?no:"未确认"}</dd></div>`;
function row(raw,settingsAt,owner){
  const current=raw.fresh===true && raw.current===true && raw.available===true &&
    Number.isSafeInteger(raw.checkedAt) && raw.checkedAt>0 && (owner || raw.inScope===true);
  // Never turn an old scan, an incomplete record or a contradictory label into a new receipt.
  const e=current?raw:{...raw,current:false,executed:null,hinted:null,sent:null,platformAttempted:null};
  const prior=!!(settingsAt && e.checkedAt && e.checkedAt<settingsAt);
  const legacyReceipt=e.reason==="completed" && e.executed===true && e.platformAttempted==null;
  const positive=e.sent===true && e.platformAttempted!==false && e.executed!==false && (e.reason==="delivered" || legacyReceipt);
  const negative=e.sent===false && !["delivered","unconfirmed","pending"].includes(e.reason);
  const sent=positive?true:negative?false:null;
  let detail=Object.hasOwn(reasons,e.reason)?reasons[e.reason]:"原因未确认";
  let why="";
  if(e.reason==="completed"){
    if(sent===true)detail=reasons.delivered;
    else if(sent===false){
      detail=e.executed===true?"已执行，未发出":"本轮未发出";
      why=e.platformAttempted===false?"未进入 QQ 发送环节，具体原因未确认。":"记录只表明没有发出，具体原因未确认。";
    }else detail="发送结果未确认";
  }else if(e.reason==="delivered" && sent!==true)detail="送达未确认";
  else if(e.reason==="failed"){
    if(e.platformAttempted===false && sent===false){
      detail="提交 QQ 前失败";
      why="本轮执行遇到错误，尚未进入 QQ 发送环节。";
    }else if(e.platformAttempted===true && sent===false)detail="发送失败，未发出";
    else if(sent==null)detail="执行失败，送达待核对";
    else detail="执行失败，未发出";
  }
  if(e.current===false || e.checkedAt==null){
    why="";
    if(e.available!==false)detail="等待本次检查";
  }
  const term=!owner&&e.inScope===false?"不在当前群授权范围":!owner&&e.enabled===false?"本群未启用心跳":e.retryHold?"送达未确认，今天暂停":
    e.available===false?"执行入口不可用":!e.fresh?"等待新扫描":prior?"设置后待检查":detail||"本次原因未确认";
  const tone=e.available===false||["failed","rejected","runtime_unavailable"].includes(e.reason)?"warn":
    e.enabled!==false && !prior && !e.retryHold && e.fresh && e.current!==false && e.checkedAt && sent===true?"ok":"soft";
  const title=owner?"主人私聊":e.name||"群聊";
  return `<details class="hbev-item" data-hb-key="${owner?"private":safe(e.key)}">
  <summary><span><b>${safe(title)}</b><span>${e.checkedAt?"上次检查 "+time(e.checkedAt):e.scannedAt?"上次扫描 "+time(e.scannedAt):"尚无本次运行记录"}</span></span>
    <em data-hb-tone="${tone}">${safe(term)}</em></summary>
  <div class="hbev-detail"><dl>
  <div><dt>网关扫描</dt><dd>${time(e.scannedAt)}</dd></div><div><dt>条件检查</dt><dd>${time(e.checkedAt)}</dd></div>
  ${phase("心跳入口",e.available,"可用","不可用")}
  ${phase("模型执行",e.executed,"已执行","未执行")}
  ${phase("搭话提示",e.hinted,"已带上","未带上")}
  ${phase("QQ 送达",sent,"平台已确认","未发出")}
  </dl>${why?"<p>"+safe(why)+"</p>":""}${e.retryHold?"<p>此前一次发送没有可靠回执。今天不再自动尝试，不扣成功额度。</p>":e.platformAttempted===true&&sent==null?"<p>已进入发送环节，平台结果还未确认。</p>":""}
  ${prior?'<p>上次检查早于保存时间，结果仅作历史参考。</p>':""}${e.legacyCheckAt && e.legacyCheckAt!==e.checkedAt?`<p>旧检查字段记录于 ${time(e.legacyCheckAt)}，仅供参考。</p>`:""}
  ${!e.fresh?'<p>本次运行还没有足够的新记录，暂时无法核对执行结果。</p>':""}
  </div></details>`;
}
export function hbLogSummary(runtime) {
  const s=runtime?.logSource || runtime?.live?.logSource;
  if(!s)return "";
  const sources={state:"网关日志",configured:"指定日志目录",legacy:"旧版日志目录"};
  const source=Object.hasOwn(sources,s.source)?sources[s.source]:"日志源";
  const states={ready:"读取正常",partial:"只有部分记录",missing:"暂时读不到",stale:"记录已过期"};
  const health=Object.hasOwn(states,s.status)?states[s.status]:"状态未确认";
  const coverage=s.complete?"":s.reason==="catching_up"?" · 正在读取旧记录，稍后刷新":" · 统计可能不完整";
  return `<span class="hb-log" data-hb-tone="${s.complete?"soft":"warn"}">${source}${health}${s.lastLogAt?" · 最新 "+time(s.lastLogAt):s.lastReadAt?" · 上次读取 "+time(s.lastReadAt):""}${coverage}</span>`;
}
export function hbWeek(stats) {
  if(!Number.isSafeInteger(stats?.checks)||stats.checks<=0)return "";
  const item=(label,point)=>{
    const value=Number.isSafeInteger(point?.yes) && point.yes>=0 && point.yes<=stats.checks ? point.yes : "—";
    const missing=Number.isSafeInteger(point?.unknown) && point.unknown>0 && point.unknown<=stats.checks ? point.unknown : 0;
    return `<div><dt>${label}</dt><dd>${value}</dd>${missing?`<small>待确认 ${missing}</small>`:""}</div>`;
  };
  const o=stats.outcomes;
  const breakdown=o && Number.isSafeInteger(o.covered) && o.covered>0 && o.covered<=stats.checks;
  const entries=breakdown?[["保持安静",o.silent],["失败",o.failed],["已执行未发出",o.unsent],["结果待核对",o.unconfirmed],["未执行待核对",o.held]]
    .filter(([,v])=>Number.isSafeInteger(v)&&v>0&&v<=o.covered):[];
  const more=entries.length?`<dl class="hbev-outcomes">${entries.map(([label,v])=>item(label,{yes:v})).join("")}</dl>`:"";
  const coverage=breakdown && o.covered<stats.checks?`只读到 ${o.covered} 条检查的原因。`:"";
  return `<details class="hbev-week"><summary>近 7 天 · 新版记录 <b>检查 ${stats.checks} 次</b></summary>
   <dl>${item("模型执行",stats.execution)}${item("搭话提示",stats.hint)}${item("QQ 确认送达",stats.delivery)}</dl>
   ${more}<p>${coverage}只统计条件检查，不含周期扫描。待核对按检查条目计算，可能有多次检查对应同一条消息。缺少证据时显示「—」。</p></details>`;
}
export function hbPanel(runtime,saved,owner=false) {
  const h=runtime?.heartbeat;
  if(owner && (!saved?.enabled || !saved.c2c?.enabled || !saved.c2cProactive?.enabled))return "";
  const missingOwner=owner && runtime?.c2c?.ownerConfigured===false;
  const on=!missingOwner && (owner || (saved?.enabled && saved.proactive?.mode==="heartbeat"));
  const groups=owner?(h?.private?[h.private]:[]):Array.isArray(h?.groups)?h.groups.filter(e=>e && typeof e==="object"):[];
  const text=missingOwner?"未配置私聊对象，暂时无法核对主人私聊记录。":!on?"已保存的模式未启用心跳。":!h?"运行记录暂时无法读取。":!groups.length?"还没有可核对的会话。":
    "展开看执行和送达。时间为北京时间。";
  return `<section class="hbev" data-hbev="${owner?"private":"group"}" aria-label="${owner?"私聊":"群聊"}心跳运行记录">
   <header><strong>${owner?"私聊":"各群"}最近检查</strong><button type="button" data-hb-refresh>刷新记录</button></header>
   <p data-hb-feedback role="status">${text}</p>
   ${on?groups.map(e=>row(e,h?.settingsAt,owner)).join(""):""}
   ${owner?"":hbWeek(runtime?.heartbeatWeek)+hbLogSummary(runtime)}
   </section>`;
}
export function morningGuide(m){
  const {windowStartHour:from,windowEndHour:until,heartbeatHour:hour}=m||{};
  if(!Number.isInteger(from)||!Number.isInteger(until)||from<0||until>24||from>=until)
    return "请将早安开始时间设在结束时间之前。";
  const clock=h=>String(h).padStart(2,"0")+":00";
  if(m.perGroupDailyCap===0)return "每群每日上限为 0，早安已暂停。";
  if(m.mode!=="heartbeat")return `早安时段为 ${clock(from)} 至 ${clock(until)} 前（北京时间）。`;
  if(!Number.isInteger(hour)||hour>=until)return "没有可用时段。请将主动早安时间调到结束时间之前。";
  return `可主动道早的时间为 ${clock(Math.max(from,hour))} 至 ${clock(until)} 前（北京时间）。${hour<from?"早于时段的设定会等到时段开始。":""}夜间安静或仅点名时仍会暂停。`;
}
export function hbModeHint(runtime) {
  const hb=runtime?.heartbeat;
  return hb?.available===false?"当前网关无法执行群聊心跳":
    hb?.available===true?"网关已报告心跳入口可用":hb?.reason==="mixed"?"各群执行状态不同，请分群核对":"等待当前网关确认执行入口";
}
export function bindHeartbeat(root,saved,read,setRuntime) {
  let n=0;
  root.addEventListener("click",async ev=>{
    const b=ev.target.closest("button[data-hb-refresh]");
    if(!b||b.disabled)return;
    const box=b.closest("[data-hbev]"), id=++n;
    const feedback=box.querySelector("[data-hb-feedback]");
    b.disabled=true;feedback.textContent="正在核对…";
    try {
      const rt=await read();
      if(id!==n || !box.isConnected || !root.contains(box))return;
      if(!rt?.heartbeat)throw Error();
      if((rt.heartbeat.settingsAt||0)!==(saved.updatedAt||0)){
        feedback.textContent="设置已在其他页面修改。当前草稿已保留，重新打开后可核对最新设置。";return;
      }
      setRuntime(rt);
      const owner=box.dataset.hbev==="private";
      const expanded=new Set(Array.from(box.querySelectorAll(".hbev-item[open]"),el=>el.dataset.hbKey).filter(Boolean));
      const weekly=box.querySelector(".hbev-week")?.open;
      const t=root.ownerDocument.createElement("template");t.innerHTML=hbPanel(rt,saved,owner);
      const next=t.content.firstElementChild;
      if(!next)return;
      for(const el of next.querySelectorAll(".hbev-item"))if(expanded.has(el.dataset.hbKey))el.open=true;
      if(weekly && next.querySelector(".hbev-week"))next.querySelector(".hbev-week").open=true;
      box.replaceWith(next);
      next.querySelector("[data-hb-refresh]").focus({preventScroll:true});
      for(const el of root.querySelectorAll("[data-hb-hint]"))el.textContent=hbModeHint(rt);
    }catch{if(box.isConnected)feedback.textContent="刷新失败，保留上次记录。";}finally{b.disabled=false;}
  });
}

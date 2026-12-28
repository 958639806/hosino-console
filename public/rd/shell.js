// 星野控制台导航、像素图和概览。
import { drawPortrait, drawCat } from "../nook-cat.js?v=2026.12.28.2";
import { drawRoom } from "../nook-room.js?v=2026.12.28.2";
import { ic } from "../icons.js?v=2026.12.28.2";

const esc = x => String(x ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const groupA = [
  ["overview","概览","home"],["sessions","会话","chat"],["models","模型与用量","model","额度、费用、模型与账号"],
];
const groupB = [
  ["hoshino","星野日常","paw","电话、自拍、相册和小窝"],
  ["persona","性格与对话","people","拟人化、聊天实验室、主动搭话与人设"],
  ["groups","群聊","group","按群设置、群报与互动统计"],
  ["voice","语音与音色","voice","QQ 语音规则、合成参数与音色库"],
  ["stickers","表情","smile","表情库、生成与发送规则"],
  ["memory","记忆","brain","按人查看、搜索与纠错"],
];
const groupC = [
  ["abilities","能力与任务","plug","插件、技能、工具与定时任务"],
  ["links","渠道与线路","channel","QQ 连接、双向延迟与历史"],
  ["logs","日志与诊断","logs","运行日志、审计和操作记录"],
  ["access","权限与密钥","shield","审批与配对、白名单和密钥"],
  ["system","网关配置","gear","修改常用项或查看只读配置"],
  ["cli","原生 CLI","term","使用服务器上的命令行工具"],
];
const face = (size=48) => `<canvas class="hs-face" width="48" height="48" style="--face:${size}px" aria-hidden="true"></canvas>`;
export const loginFace = () => face(88);
let portraitURL;
export function chatPortrait() {
  if(!portraitURL) {
    const canvas=document.createElement("canvas");canvas.width=canvas.height=48;
    const ctx=canvas.getContext("2d");
    if(!ctx)return "/icon-192.png";
    drawPortrait(ctx,{frame:.3,outfit:"pink",action:"idle"});
    portraitURL=canvas.toDataURL();
  }
  return portraitURL;
}
const isDark = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"))==="dark";
let status = {gw:null,qq:null};
export function resetState() { status = {gw:null,qq:null}; }
export function paintArt(root=document) {
  const asleep=status.gw===false && status.qq===false;
  for(const canvas of root.querySelectorAll("canvas.hs-face")) {
    const ctx=canvas.getContext("2d"); if(!ctx)continue;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    drawPortrait(ctx,{frame:.3,outfit:"pink",action:asleep?"sleep":"idle",shutL:status.gw===false,shutR:status.qq===false});
  }
  const defaultPeriod=isDark()?"night":"day";
  for (const c of root.querySelectorAll("canvas.hs-room")) {
    const room=c._room, period=room?.period||defaultPeriod, garden=room?.garden;
    const appearance=[room?.lamp,room?.outfit,room?.sleeping,garden?.species,garden?.progress,
      garden?.watered,garden?.rug,garden?.weather,garden?.pin].join("/");
    if(c.dataset.period===period && c._appearance===appearance)continue;
    const ctx=c.getContext("2d"); if(!ctx)continue;
    drawRoom(ctx,{period,lamp:room?.lamp??true,frame:0,garden});
    drawCat(ctx,{period,outfit:room?.outfit||"pink",action:room?.sleeping?"sleep":"idle",frame:.3,pin:garden?.pin});
    c.dataset.period=period;
    c._appearance=appearance;
  }
}
export function navigation(hidden) {
  const link=([k,t,i],tab=false)=>`<a class="${tab?"tab":"rd-side-link"}" href="#/${k}" data-r="${k}">${ic(i)}<span>${t}</span></a>`;
  const part=(label,rows)=>`${label?`<h3>${label}</h3>`:""}${rows.filter(([k])=>!hidden(k)).map(row=>link(row)).join("")}`;
  const action=(act,name,glyph)=>`<button type="button" data-act="${act}" aria-label="${name}"><i data-glyph>${ic(glyph)}</i>${name}</button>`;
  return `<div class="shell">
    <aside class="side">
      <a class="brand" href="#/overview">${face(34)}<b>星野控制台</b></a>
      <nav class="nav" aria-label="控制台">${part("",groupA)}${part("星野",groupB)}${part("管理",groupC)}</nav>
      <div class="foot">${action("search","查找功能","search")}${action("theme","切换深浅色","moon")}${action("logout","退出登录","out")}</div>
    </aside>
    <main class="main" id="view"></main>
    <nav class="tabbar" aria-label="主导航">${[groupA[0],groupA[1],["hoshino","星野","paw"],["models","模型","model"],["more","更多","more"]].map(x=>link(x,true)).join("")}</nav>
  </div>`;
}
export function highlight(current,section="") {
  let side=current;
  if(["nook","companion"].includes(current))side="hoshino";
  if(current==="sky")side=location.hash.startsWith("#/sky/opinions")?"persona":"memory";
  const tab=groupB.some(([k])=>k===side)?"hoshino":groupA.some(([k])=>k===side)?side:"more";
  for(const el of document.querySelectorAll(".shell > .side [data-r],.shell > .tabbar [data-r]")) {
    if(el.dataset.r===(el.classList.contains("tab")?tab:side))el.setAttribute("aria-current","page");
    else el.removeAttribute("aria-current");
  }
  for(const b of document.querySelectorAll('[data-act="theme"]')) (b.querySelector("[data-glyph]")||b).innerHTML=ic(isDark()?"sun":"moon");
  paintArt();
}
export function parentPage(k) { return ["persona","voice","stickers","memory","groups","companion","nook","sky"].includes(k)?"hoshino":"more"; }
// Old links enter the same destination as the visible navigation. Detail URLs remain intact.
export function alias(name,rest="",sec="") {
  const route=rest||sec;
  const moved={
    system:{behavior:"persona#proactive",tech:"persona#tech",channels:"links#channels",audit:"logs/audit",approvals:"access#approvals",allowlist:"access#allowlist",secrets:"access#secrets"},
    groups:{approvals:"access#approvals",lab:"persona#conversation-lab/groups",lexicon:"persona#lexicon",gags:"persona#gags"},
    config:{settings:"system#settings",tech:"persona#tech",config:"system#config",allowlist:"access#allowlist",approvals:"access#approvals",secrets:"access#secrets"},
    persona:{opinions:"sky/opinions",private:"persona#humanlike/c2c",scope:"persona#humanlike/groups",optout:"persona#humanlike/optout"},
    memory:{sky:"sky"}, access:{audit:"logs/audit"}, links:{history:"links#history",channels:"links#channels"},
    usage:{cost:"models/cost"}, logs:{audit:"logs/audit",runtime:"logs"},
  };
  if((name==="models"||name==="usage")&&["quota","trend","catalog","manage","accounts"].includes(route))return "models#"+route;
  if(name==="models"&&route==="cost")return "models/cost";
  const rows=Object.hasOwn(moved,name)?moved[name]:null;
  if(rows&&Object.hasOwn(rows,route))return rows[route];
  const direct={
    usage:"models",phone:"companion",album:"companion/album",selfie:"companion/selfie",
    opinions:"sky/opinions",lexicon:"persona#lexicon","gag-candidates":"persona#gags",
    "conversation-lab":"persona#conversation-lab","plugin-center":"abilities#plugin-center",
    config:"system#config",channels:"links#channels",audit:"logs/audit",approvals:"access#approvals",
    allowlist:"access#allowlist",secrets:"access#secrets",behavior:"persona#proactive",
  };
  return Object.hasOwn(direct,name) ? direct[name] : null;
}
const row=([key,title,glyph,caption])=>`<a class="rd-row" href="#/${key}"><i>${ic(glyph)}</i><span><b>${title}</b><small>${caption||""}</small></span>${ic("chev")}</a>`;
const heading=(text,aside="")=>`<div class="rd-heading"><h2>${text}</h2>${aside}</div>`;
export function morePage(hidden){
  const button=(act,label,glyph)=>`<button type="button" class="rd-row" data-act="${act}"><i data-glyph>${ic(glyph)}</i><span><b>${label}</b></span>${ic("chev")}</button>`;
  const section=(label,items)=>heading(label)+`<div class="rd-block">${items.filter(([key])=>!hidden(key.split(/[\/#]/)[0])).map(row).join("")}</div>`;
  return `<div class="nav-more">
    <button class="nav-find" type="button" data-act="search">${ic("search")}<span>查找设置、页面或聊天记录</span></button>
    ${section("运行与维护",groupC.slice(0,3))}
    ${section("权限与配置",groupC.slice(3))}
    ${section("模型与账号", [groupA[2],["models#accounts","账号与凭据","lock","查看登录状态，测试模型渠道"]])}
    ${section("星野与聊天设置",groupB)}
    ${heading("外观与账号")}<div class="rd-block">${button("theme","切换深浅色","moon")}${button("logout","退出登录","out")}</div>
  </div>`;
}
export function gatewayHero({ok,qq,qqText,uptime,loading}) {
  status={gw:ok,qq};
  const state=loading?"正在读取连接状态":ok===true&&qq===true?"网关和 QQ 都在线":ok===false?"网关异常":ok===true&&qq===false?"QQ 连接异常":ok===true?"网关在线，QQ 状态待确认":"网关状态待确认";
  const dot=(flag,title)=>`<span class="rd-dot" data-state="${flag===true?"on":flag===false?"off":"unknown"}">${esc(title)}</span>`;
  return `<div class="rd-status">${face(82)}<div><small class="xy-day">${esc(new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Singapore",month:"long",day:"numeric",weekday:"short"}).format(new Date()))} · 新加坡</small><h1>${state}</h1><p>${uptime && uptime!=="—"?"网关已运行 "+esc(uptime):loading?"正在连接…":"尚未取得运行时长"}</p>
    <div class="rd-dots">${dot(ok,"网关"+(ok===true?"":ok===false?"异常":"未知"))}${dot(qq,"QQ "+(qq===true?"":qqText))}</div></div>
    <div class="rd-actions"><button class="iconbtn" data-act="search" aria-label="全局搜索">${ic("search")}</button><button class="iconbtn" data-act="theme" aria-label="切换深浅色">${ic(isDark()?"sun":"moon")}</button></div></div>`;
}
export function overview({hero,gateway,qq,la,bj,server,sub2,links}) {
  return `<div class="rd-overview">
    <section class="xy-sunroom">
     <div class="xy-sunroom-copy"><div id="overviewHero">${hero}</div>
     <a href="#/hoshino" class="rd-mood"><div><small>今日心情</small><b class="hero-mood">正在读取今天的互动…</b><span data-mood-stats></span></div>${ic("chev")}</a></div>
     <a class="xy-room-link" href="#/hoshino" aria-label="打开星野的日常"><canvas class="hs-room" width="384" height="176" aria-hidden="true"></canvas></a>
    </section>
    <div data-rd-pending hidden></div>
    ${heading("网关进程",'<a href="#/logs">运行日志 ›</a>')}<div id="overviewGateway">${gateway}</div>
    ${heading("机器",'<span class="rd-stamp" data-rd-stamp></span>')}
    <div class="rd-block rd-hosts"><div class="rd-host-row rd-host-head"><span>主机</span><span>CPU</span><span>内存</span><span>磁盘</span><i></i></div>
    <div id="hostla">${la}</div><div id="hostbj">${bj}</div></div>
    <div class="rd-columns">
      <div>${heading("最近会话",'<a href="#/sessions">全部会话 ›</a>')}<div class="rd-block" data-rd-recent>正在读取会话…</div></div>
      <div>${heading("延迟状态",'<a href="#/links">渠道与线路 ›</a>')}<div data-rd-latency>正在读取线路…</div></div>
    </div>
    <div class="rd-columns rd-services"><div>${heading("服务器")}<div id="servst">${server}</div></div>
    <div>${heading("Sub2API")}<div id="sub2st" class="s2-slot">${sub2}</div></div></div>
    ${heading("线路详情")}<div id="linkst">${links}</div>
    ${heading("QQ 连接")}<div id="overviewQQ">${qq}</div>
  </div>`;
}
export function compactHost(el,title,report,detail,{bytes,dur,fmtTime}){
  const m=report?.metrics, stale=report?.status==="stale",missing=report?.status==="unconfigured";
  const previous=el.querySelector("details");
  const opened=!!previous?.open, focused=previous?.querySelector("summary")===el.ownerDocument.activeElement;
  const valid=v=>Number.isFinite(v) && v>=0;
  const percent=v=>valid(v)?Math.round(v)+"%":"—";
  const time=m?.sampledAt?fmtTime(m.sampledAt):"";
  const note=!m?(missing?"未配置":report?.status==="pending"?"待采样":"采样失败"):stale?"上次读数 · 已过期":valid(m.uptimeSec)?"开机 "+dur(m.uptimeSec).replace(/\s+0 小时$/,"").replace(/\s+0 分$/,""):time||"已采样";
  const metric=(v,sub,cls="",p)=>`<span class="${cls}">${esc(v)}${valid(p)?`<em class="xy-meter ${p>=90?"hot":p>=75?"warm":""}"><b style="width:${Math.min(p,100).toFixed(1)}%"></b></em>`:""}<small>${esc(sub)}</small></span>`;
  const pair=r=>valid(r?.total)&&r.total>0&&valid(r.available)&&r.available<=r.total;
  const disk=m?.disk,mem=m?.memory;
  const memUsed=pair(mem)?mem.total-mem.available:null;
  const cls=pair(mem)&&memUsed/mem.total>.90?"rd-alert":"";
  const hostLabel=title.replace(/主机$/,"").trim()||title;
  const line=`<span><b>${esc(hostLabel)}</b><small class="${stale||!m&&!missing?"rd-alert":""}">${esc(note)}</small></span>
    ${metric(percent(m?.cpuPercent),"","",m?.cpuPercent)}${metric(memUsed==null?"—":bytes(memUsed),valid(mem?.total)?"共 "+bytes(mem.total):"",cls,pair(mem)?memUsed/mem.total*100:null)}
    ${metric(pair(disk)?percent((disk.total-disk.available)/disk.total*100):"—",valid(disk?.available)?"剩 "+bytes(disk.available):"","",pair(disk)?(disk.total-disk.available)/disk.total*100:null)}<i>${ic("chev")}</i>`;
  if(previous){
    previous.querySelector("summary").innerHTML=line;
    previous.querySelector(".rd-host-detail").innerHTML=detail;
  }else{
    el.innerHTML=`<details ${opened?"open":""}><summary class="rd-host-row">${line}</summary><div class="rd-host-detail">${detail}</div></details>`;
    if(focused)el.querySelector("summary")?.focus({preventScroll:true});
  }
}
export function pending(el,data,until){
  const jobs=(Array.isArray(data)?data:Array.isArray(data?.pending)?data.pending:[]).filter(j=>j && (!j.expiresAtMs || j.expiresAtMs>Date.now()));
  if(!jobs.length){el.hidden=true;el.replaceChildren();return}
  el.hidden=false;
  const job=jobs[0];
  el.innerHTML=heading("等你处理",'<a href="#/access#approvals">权限 ›</a>')+`<a class="rd-pending" href="#/access#approvals">${ic("shield")}<div><b>${jobs.length} 条待审批命令</b><small>${job.expiresAtMs?esc(until(job.expiresAtMs))+"过期":"查看命令详情后再决定"}</small></div>${ic("chev")}</a>`;
}
export function recent(el,data,name,fmtTime,avatar=()=>""){
  const items=(data?.sessions||[]).filter(x=>x?.key&&!x.archived).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(b.updatedAt||0)-(a.updatedAt||0)).slice(0,4);
  el.innerHTML=items.length?items.map(x=>{
    const label=name(x);
    return `<a class="rd-recent" href="#/sessions/${encodeURIComponent(x.key)}"><i>${avatar(x.qqAvatarRef,label,null,"list")||esc([...label][0]||"星")}</i><span><b>${x.pinned?ic("pin"):""}${esc(label)}</b>
      <small>${esc(x.hasActiveRun?"正在回复":x.model||x.channel||"会话")}</small></span><time>${esc(fmtTime(x.updatedAt))}</time></a>`;
  }).join(""):'<div class="rd-empty">暂无会话</div>';
}

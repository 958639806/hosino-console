// The URL may identify a group already linked by the console. A member,
// draft or original message never goes into the URL or persistent browser storage.
const id32=x=>typeof x==="string"&&/^[a-f0-9]{32}$/i.test(x);
export const groupOfSession=key=>{
 const found=typeof key==="string"&&/^agent:main:qqbot:group:([a-f0-9]{32})$/i.exec(key);
 return found?"group:"+found[1].toLowerCase():"";
};
export function canEditGroup(sess) {
 if(!sess||sess.channel&&sess.channel!=="qqbot"||sess.chatType&&sess.chatType!=="group")return "";
 const g=groupOfSession(sess.key);
 const dest=sess.deliveryContext;
 if(!g||dest?.accountId&&dest.accountId!=="default"||dest?.channel&&dest.channel!=="qqbot")return "";
 if(dest?.to&&!["qqbot:"+g,g,g.slice(6)].includes(String(dest.to).toLowerCase()))return "";
 return g;
}
export async function memberAddress(group,id,provider=globalThis.crypto) {
 if(!/^group:[a-f0-9]{32}$/.test(group)||!id32(id)||!provider?.subtle)return "";
 try{
  const data=JSON.stringify(["default","agent:main:qqbot:"+group,id.toUpperCase()]);
  const hash=await provider.subtle.digest("SHA-256",new TextEncoder().encode(data));
  return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,"0")).join("");
 }catch{return ""}
}
let next=null,back=null,ownerEpoch=0;
const later=new Map();
export const clearVisits=()=>{next=null;back=null;ownerEpoch++;later.clear()};
export const visitEpoch=()=>ownerEpoch;
export function moveTo(href,extras={}) {
 next={href,extras,at:Date.now()};
 if(location.hash!==href)location.hash=href;
}
export function visiting(href=location.hash,consume=true){
 if(!next)return {};
 const value=next;
 if(Date.now()-value.at>30000||value.href!==href){if(consume)next=null;return {}}
 if(consume)next=null;
 return value.extras;
}
export function stopVisit(){next=null}
export function jumpBack(href){
 const res=back&&back.href===href&&Date.now()-back.at<10*60e3?back:null;
 back=null;return res
}
export async function toMember({group,from="",id="",mid=null,ok=()=>true}){
 if(!/^group:[a-f0-9]{32}$/.test(group))return;
 const epoch=ownerEpoch,here=location.hash;
 const person=await memberAddress(group,id);
 if(!ok()||epoch!==ownerEpoch||location.hash!==here)return;
 const href="#/social/"+group.slice(6);
 const origin=from&&here.startsWith("#/sessions/")&&groupOfSession(from)===group?here:"";
 if(origin)back={href:origin,mid,at:Date.now()};
 moveTo(href,{personId:person,fromChat:origin,requirePick:true,requestedMember:!!id});
}
function sleepKey(type,k){return type+":"+k}
export function mountQueue(v,{request,ic,onOpen,onPause,onResume,hasAgenda=true}){
 const nav=v.querySelector(".hs-desk-nav");
 if(!nav)return;
 const doc=v.ownerDocument,win=doc.defaultView;
 const panel=doc.createElement("section");
 panel.className="sx-today";panel.hidden=true;
 panel.setAttribute("aria-label","今日待办");
 panel.innerHTML=`<div class="sx-rowtitle"><h2>今日待办</h2><button type="button" data-sx-refresh>${ic("refresh")}<span>刷新</span></button></div><div data-sx-items></div><div class="sx-today-foot"><button type="button" data-sx-awake hidden></button></div>`;
 nav.after(panel);
 let live=true,seq=0,timer,abort,reminders=null,recent=null,signature="",unavailable=false,waiting=false,paused=false,agendaFailed=false;
 const quiet=doc.createElement("p");
 quiet.className="sx-queue-note";quiet.setAttribute("role","status");
 panel.querySelector(".sx-rowtitle").insertBefore(quiet,panel.querySelector("[data-sx-refresh]"));
 panel.tabIndex=-1;
 const items=panel.querySelector("[data-sx-items]"),awake=panel.querySelector("[data-sx-awake]");
 const reload=panel.querySelector("[data-sx-refresh]");
 const alive=()=>live&&v.isConnected;
 const visible=()=>alive()&&!doc.hidden;
 const trigger=()=>v.querySelector(".st-attention");
 let agendaRevision=null;
 function paint(){
  if(!visible())return;
  const at=Date.now();
  for(const [k,t] of later)if(t<=at)later.delete(k);
  const rows=[];
  const rec=trigger();
  if(rec&&!rec.hidden&&rec.textContent.trim()){
   const key=rec.dataset.level||rec.dataset.state||rec.textContent.trim().split(/[ ·，]/)[0];
   const [state,...details]=rec.textContent.trim().split(" · ");
   const label=["内存持续增长","可用内存偏低","可用内存紧张"].includes(state)?state:"内存提醒";
   const hint=details.join(" · ").replace(/\s*查看依据\s*›?$/,"").slice(0,94);
   rows.push({type:"memory",key:sleepKey("memory",key),title:label,subtitle:"查看主机余量和服务趋势",detail:hint,icon:"pulse",urgent:true});
  }
  if(reminders?.alert>0)rows.push({type:"promise",key:sleepKey("promise",[agendaRevision,reminders.alert,reminders.pending,reminders.due,reminders.lead,reminders.overdue,reminders.nextDueAt].join(":")),title:reminders.alert+" 项约定提醒",subtitle:"只在约定簿里展开内容",icon:"book",href:"#/nook/promises"});
  if(recent?.pending>0)rows.push({type:"history",key:sleepKey("history",recent.marker||recent.pending),title:recent.pending+" 项改动等待读取",subtitle:"仅计有明确待回读证据的设置",icon:"clock",href:"#/changes"});
  if(agendaFailed)rows.push({type:"promise-unavailable",key:"promise-unavailable",title:"约定提醒待核对",subtitle:"暂时读不到提醒数量",icon:"book",href:"#/nook/promises"});
  if(unavailable||recent?.partial)rows.push({type:"unknown",key:"check",title:"改动记录待核对",subtitle:"暂时缺少可用记录，请稍后重读",href:"#/changes",icon:"gear"});
  const keep=rows.filter(r=>!later.has(r.key));
  const active=panel.contains(doc.activeElement)?doc.activeElement:null;
  const focusType=active?.closest(".sx-item")?.dataset.sxType;
  const quietState=recent||unavailable ? (!hasAgenda||reminders||agendaFailed?"暂无新提醒":"正在核对约定…") : "正在核对改动…";
  const sig=JSON.stringify([keep,rows.length,quietState]);
  if(signature===sig)return;signature=sig;
  panel.hidden=false;
  panel.dataset.empty=String(rows.length===0);
  quiet.textContent=rows.length?"":quietState;
  quiet.hidden=rows.length>0;
  items.innerHTML=keep.map(item=>`<div class="sx-item" data-sx-type="${item.type}">
    <button type="button" data-sx-open>${ic(item.icon)}<span><b>${item.title}</b><small>${item.subtitle}</small></span>${ic("chev")}</button>
    ${item.urgent?'':`<button type="button" data-sx-delay aria-label="${item.title}，暂缓 30 分钟">稍后提醒</button>`}</div>`).join("");
  for(const [i,node] of [...items.children].entries()){
   const row=keep[i];
   if(row.detail)node.querySelector("small").textContent=row.detail;
   node.querySelector("[data-sx-open]").onclick=()=>{if(!alive())return;if(row.type==="memory")trigger()?.click();else onOpen(row.href)};
   const snooze=node.querySelector("[data-sx-delay]");
   if(snooze)snooze.onclick=()=>{later.set(row.key,Date.now()+1800000);paint();schedule()};
  }
  awake.closest(".sx-today-foot").hidden=awake.hidden=rows.length===keep.length;awake.textContent=`${rows.length-keep.length} 项稍后提醒 · 立即显示`;
  if(active&&!active.isConnected&&focusType){
    const row=Array.from(items.children).find(x=>x.dataset.sxType===focusType);
    (row?.querySelector(active.hasAttribute("data-sx-delay")?"[data-sx-delay]":"[data-sx-open]")||(!awake.hidden?awake:reload)).focus({preventScroll:true})
  }else if(active===awake&&awake.hidden)reload.focus({preventScroll:true});
 }
 function schedule(){
  clearTimeout(timer);if(!visible())return;
  const wait=recent?.pending||unavailable?60000:300000;
  const soon=Math.min(wait,...[...later.values()].map(t=>Math.max(250,t-Date.now())));
  timer=setTimeout(refresh,soon);timer.unref?.();
 }
 async function refresh(){
  const id=++seq;clearTimeout(timer);abort?.abort();
  if(!visible())return;
  const token=abort=new AbortController();
  reload.disabled=true;
  try{
   const s=await request("GET","/api/settings/changes?brief=1",undefined,token.signal);
   if(id!==seq||!visible())return;
   recent=s?.version===1&&Number.isSafeInteger(s.pending)&&s.pending>=0?s:null;
   unavailable=!recent;
  }catch{if(id!==seq||!visible())return;recent=null;unavailable=true}
  finally{if(id===seq&&alive())reload.disabled=false}
  paint();schedule()
 }
 reload.onclick=()=>{doc.dispatchEvent(new Event("xy-promises-saved"));refresh()};
 awake.onclick=()=>{later.clear();paint();schedule()};
 const observer=new MutationObserver(()=>{if(!waiting){waiting=true;queueMicrotask(()=>{waiting=false;paint()})}});
 const memory=trigger();if(memory)observer.observe(memory,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","data-state","data-level"]});
 panel._summary=(data,revision)=>{
  if(!visible())return;
  agendaRevision=revision;reminders=data;agendaFailed=!data;paint()
 };
 const visibility=()=>{
  if(!visible()){
   seq++;clearTimeout(timer);abort?.abort();panel.hidden=true;signature="";
   reminders=null;recent=null;unavailable=false;agendaFailed=false;
   items.replaceChildren();paused=true;onPause?.();return
  }
  if(paused){paused=false;onResume?.()}
  paint();void refresh()
 };
 doc.addEventListener("visibilitychange",visibility);
 doc.addEventListener("xy-settings-saved",refresh);
 win?.addEventListener("online",refresh);
 win?.addEventListener("pageshow",refresh);
 paint();void refresh();
 return ()=>{live=false;seq++;abort?.abort();clearTimeout(timer);observer.disconnect();delete panel._summary;
  doc.removeEventListener("visibilitychange",visibility);doc.removeEventListener("xy-settings-saved",refresh);
  win?.removeEventListener("online",refresh);win?.removeEventListener("pageshow",refresh)}
}

import {ic} from "../icons.js?v=2026.12.28.2";
import {dayKey,when} from "./conversation.js?v=2026.12.28.2";
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const array=x=>Array.isArray(x)?x:[];
const count=x=>Number.isSafeInteger(x)&&x>=0;
const iso=t=>typeof t==="number"?(t<1e12?t*1000:t):Date.parse(t);
export function moodStats(g,i,now=Date.now()){
 const out=[], today=dayKey(now);
 if(Array.isArray(i?.groups)){
  const people=new Set();let partial=false;
  for(const group of i.groups){
    if(group?.error||!Array.isArray(group?.people)){partial=true;continue}
    for(const member of group.people){
      if(dayKey(iso(member?.lastAt))!==today)continue;
      if(typeof member.id==="string" && member.id)people.add(member.id.toUpperCase());else partial=true;
    }
  }
  if(!partial||people.size)out.push(`${partial?"至少 ":""}${people.size} 位群友今天说过话`);
  if(partial)out.push("互动统计不完整");
 }
 if(Array.isArray(g?.people))out.push(`记仇本 ${g.people.reduce((n,p)=>n+array(p?.entries).length,0)} 条`);
 return out.join(" · ");
}
export function homeHeader(hidden){
 const card=(path,id,title,sub,glyph)=>`<a class="rd-world rd-${id} xy-world" href="#/${path}"><span class="xy-pict" aria-hidden="true">${ic(glyph)}</span><span><b>${title}</b><small data-life="${id}">${sub}</small></span>${ic("chev")}</a>`;
 const short={persona:"性格",groups:"群聊",voice:"语音",stickers:"表情",memory:"记忆"};
 const option=(key,title,desc,glyph)=>`<a class="xy-entry" href="#/${key}" aria-label="${title}"><i>${ic(glyph)}</i><span><b class="nav-wide">${title}</b><b class="nav-short">${short[key]||title}</b><small>${desc}</small></span>${ic("chev")}</a>`;
 return `<div class="hs-home xy-home"><div class="xy-habitat">
 <div class="xy-home-copy"><div class="xy-home-kicker"><canvas class="hs-face" width="48" height="48" style="--face:42px" aria-hidden="true"></canvas>星野</div>
 <h1 data-rd-mood>正在看看今天的心情…</h1><p data-home-stats></p>
 ${!hidden("companion")?`<div class="hs-quick"><a class="btn primary" href="#/companion">${ic("mic")}打电话</a><a class="btn" href="#/companion/selfie">${ic("image")}拍自拍</a></div>`:""}
 </div>
 <a class="xy-home-room" href="#/${hidden("nook")?"persona":"nook"}" aria-label="${hidden("nook")?"性格设置":"进入星野的小窝"}"><canvas class="hs-room" width="384" height="176" aria-hidden="true"></canvas></a></div>
 <div class="xy-home-grid ${hidden("nook")&&hidden("sky")&&hidden("companion")?"xy-home-limited":""}"><section class="xy-life"><h2>星野的日常</h2><div class="xy-life-cards">
 ${hidden("nook")?"":card("nook","room","星野的小窝","回房间看看","paw")}
 ${hidden("sky")?"":card("sky","stars","记忆星空","按话题翻看最近的记忆","sparkle")}
 ${hidden("companion")?"":card("companion/album","album","私人相册","翻看收藏的照片","image")}
 ${hidden("sky")?"":card("sky/opinions","mind","独立观点","看看她的想法","heart")}
 ${hidden("nook")?"":card("nook/promises","appointment","约定簿","想一起做的事","book")}
 ${hidden("nook")?"":card("social","close","相处手帐","熟悉度、偏好和情绪","people")}
 </div></section><section class="xy-preferences"><h2>她的设置</h2><div class="xy-links">
 ${option("persona","性格与对话","拟人化、人设、实验室与主动搭话","people")}
 ${option("groups","群聊","按群设置、群报与互动统计","group")}
 ${option("voice","语音与音色","语音时机、合成参数与音色库","voice")}
 ${option("stickers","表情","表情库、生成、形象与发送规则","smile")}
 ${option("memory","记忆","按人查看、搜索与纠错","brain")}
 </div></section>
 <nav class="nav-daily" aria-label="常用聊天设置"><h2>快捷操作</h2><div>
 ${hidden("nook")?"":`<a href="#/nook/letters">${ic("book")}每周来信</a>`}
 <a href="#/persona#conversation-lab">${ic("sparkle")}拟人化实验室</a>
 <a href="#/persona#humanlike/c2c">${ic("user")}私聊陪伴</a>
 <a href="#/persona#proactive">${ic("chat")}主动搭话</a>
 <a href="#/voice#tts/voice">${ic("voice")}切换音色</a>
 <a href="#/groups#digest">${ic("digest")}群报投递</a>
 </div></nav></div></div>`;
}
export async function loadLife(root,{read,hidden,repaint}){
 const say=(id,txt)=>{const el=root.querySelector('[data-life="'+id+'"]');if(el&&root.isConnected)el.textContent=txt};
 const jobs=[];
 if(!hidden("companion"))jobs.push(read("GET","/api/companion/status").then(s=>{
  if(count(s?.selfie?.count))say("album",`已收录 ${s.selfie.count.toLocaleString("zh-CN")} 张照片`);
 }).catch(()=>{}));
 if(!hidden("nook")&&!hidden("sky"))jobs.push(read("GET","/api/hoshino/summary").then(s=>{
   if(!root.isConnected)return;
   if(count(s?.visits))say("room",`来访 ${s.visits} 天${count(s.diaries)?" · "+s.diaries+" 篇日记":""}`);
   if(count(s?.points))say("stars",`长期库 ${s.points.toLocaleString("zh-CN")} 条记忆`);
   if(s?.opinions){
    const o=s.opinions;
    const reason={optOut:"主人已退出实验",excluded:"私聊例外已拦截",unknown:"生效范围待核实",topics:"全部话题已暂停"};
    const note=o.enabled===false?"已关闭":reason[o.reason]|| (o.installed===false?"尚未启用插件":o.enabled===false?"已关闭":o.lab===false?"实验室未启用":o.privateEnabled===false?"私聊拟人未开启":o.enabled===true?"已开启":"状态待确认");
    say("mind",note+(count(o.count)?" · "+o.count+" 个话题有记录":""));
   }
   const canvas=root.querySelector('.hs-room');
   if(canvas&&s?.room){
    canvas._room=s.room;
    delete canvas.dataset.period;repaint(root);
   }
 }).catch(()=>{}));
 await Promise.allSettled(jobs);
}
const info = [
 ["humanlike","拟人化","说话方式、追问与主动搭话","people"],
 ["conversation-lab","拟人化实验室","接话时机、关系与情绪","sparkle"],
 ["fun","小脾气","记仇、吃醋与群梗","heart"],
];
export const sections = {
 persona:[
 ["聊天与回复",["humanlike","conversation-lab","proactive","tech","followups"]],
 ["人设与偏好",["files","opinions"]],
 ["情绪与玩梗",["fun","grudges","play","gags","lexicon"]],
 ["维护",["backup"]]],
 voice:[["QQ 语音",["rules","tts","voices"]]],
 stickers:[["表情与形象",["list","gen","manifest"]],["发送与管理",["params","trash"]]],
 memory:[["查找记忆",["people","search","sky"]],["纠错与恢复",["flags","files","backups"]]],
 groups:[["群聊管理",["overview","digest","stats"]]],
 abilities:[["插件与技能",["plugins","plugin-center"]],["工具与自动化",["tools","cron"]]],
 access:[["权限管理",["approvals","allowlist","secrets"]]],
 system:[["网关设置",["settings","config"]]]
};
export function ordered(T){
 const ids=(sections[T.k]||[]).flatMap(x=>x[1]);
 const byId=new Map(T.secs.map(s=>[s.id,s]));
 return [...new Set([...ids,...byId.keys()])].map(k=>byId.get(k)).filter(Boolean);
}
export function sectionLabel(T,id){
 const section=sections[T.k]?.find(([name,ids])=>ids[0]===id);
 return section?`<h2 class="xy-group">${section[0]}</h2>`:"";
}
export function personaHeader(){
 return `<section class="xy-persona" aria-label="性格设置概览"><div class="xy-persona-head"><div><h2>日常聊天</h2><small data-xy-state role="status">正在读取已保存的设置…</small></div><button type="button" class="xy-reload" data-recheck>刷新状态</button></div>
 <div data-persona-map></div></section>`;
}
const state=(x,on="已开启",off="已关闭")=>x===true?on:x===false?off:"未读到";
const groupKey=id=>String(id||"").replace(/^group:/i,"").toLowerCase();
const keys=["recall","selective","interrupt","emotion","relationship","nook","style","closing",
 "nickname","preference","reunion","story","listen","boundary","audience","rps"];
const groupOnly = new Set(["selective","audience"]);
const supports = (key,kind) => kind==="private" ? !groupOnly.has(key) : key!=="nook";
const configured = f => f.enabled && f.probability>0;
// The configuration is a prerequisite, not evidence that a QQ message was sent.
export function labEligibility(settings, status, groups) {
  const master = !settings.enabled ? "实验室总开关已关" :
    status.installed===false ? "未检测到网关插件" :
    status.installed!==true ? "插件状态未确认" :
    status.humanlike===false ? "拟人化总开关已关" :
    status.humanlike!==true ? "拟人化状态未确认" : "";
  const selected = keys.filter(k=>settings.features[k].enabled);
  const enabled = selected.filter(k=>configured(settings.features[k]));
  const dmReason = !settings.private ? "未选私聊" :
    status.privateEnabled===false ? "私聊拟人未开" :
    status.privateEnabled!==true ? "私聊状态未确认" :
    status.privateBlocked ? "已单独关闭主人私聊" :
    status.privateOptOut===true ? "主人已退出学习" :
    status.privateOptOut!==false ? "退出状态未确认" : "";
  const known = new Map(groups.map(g=>[groupKey(g.id),g]));
  const chosen = [...new Set(settings.groups.map(groupKey))].map(id=>known.get(id) || {id});
  const allowed = chosen.filter(g=>!g.blocked);
  const available = (kind,blocked) => enabled.filter(k=>supports(k,kind) && !blocked?.includes(k));
  const dm = !master && !dmReason ? available("private",status.privateBlockedFeatures) : [];
  const byGroup = !master ? allowed.map(g=>available("group",g.blockedFeatures)) : [];
  const eligibleGroups = byGroup.filter(items=>items.length);
  const groupKeys = new Set(eligibleGroups.flat());
  const groupCounts = new Map(chosen.map(g=>[groupKey(g.id),0]));
  if(!master)allowed.forEach((g,i)=>groupCounts.set(groupKey(g.id),byGroup[i].length));
  const union = new Set([...dm,...groupKeys]);
  const blocked = chosen.length - allowed.length;
  const reason = master || (!settings.private && !chosen.length ? "还没有选择生效范围" :
    !selected.length ? "尚未选择聊天行为" :
    !enabled.length ? "所选行为的触发概率都是 0%" :
    !union.size ? (settings.private && dmReason && !allowed.length ? dmReason :
      !allowed.length && !settings.private ? "所选群的拟人化均已关闭" :
      "当前范围没有可触发的行为") : "");
  return {master,reason,selected,enabled,dm,dmReason,groupKeys,groupCounts,union,blocked,groupCount:eligibleGroups.length,chosen:chosen.length};
}
const funParts = ["grudge","gag","jealousy","lexicon"];
const companionParts = ["c2cMerge","c2cClosing","c2cTyping","c2cContinuity","c2cFollowup","c2cProactive"];
const bool = v => typeof v==="boolean";
const anyEnabled = (...flags) => flags.includes(true) ? true : flags.every(x=>x===false) ? false : undefined;
function applied(toggle, parent, consumer) {
 if (toggle===false || parent===false || consumer===false) return false;
 if (toggle===true && parent===true) return true;
}
export function summarizePersona(hl,lab,fun){
 const h=hl?.params,s=lab?.settings,f=fun?.params, status=lab?.status;
 const values=[h?.enabled,s?.enabled,f?.enabled].map(x=>bool(x)?x:undefined);
 const known=values.filter(bool).length, active=values.filter(x=>x===true).length;
 const enabledFun=funParts.filter(k=>f?.[k]?.enabled===true).length;
 const perIndexes=new WeakMap();
 const per=(data,id)=>{
   if(!data||typeof data!=="object")return;
   let index=perIndexes.get(data);
   if(!index){
     index=new Map();
     for(const [k,v] of Object.entries(data)){const key=groupKey(k);if(!index.has(key))index.set(key,v)}
     perIndexes.set(data,index);
   }
   return index.get(id);
 };
 const groups=new Map();
 const add=(raw,name)=>{const id=groupKey(raw);if(/^[0-9a-f]{32}$/.test(id)&&!groups.has(id))groups.set(id,{id,name:name||"群 "+id.slice(0,5)+"…"+id.slice(-4)})};
 for(const g of array(lab?.groups))add(g?.id,g?.name);
 for(const id of [...array(s?.groups),...Object.keys(h?.perGroup||{}),...funParts.flatMap(k=>Object.keys(f?.[k]?.perGroup||{}))])add(id);
 // Compare only the group-level switches. A per-user skip, a cooldown or a
 // single delivered message cannot establish that a whole group is enabled.
 const hasSelection=Array.isArray(s?.groups)&&s.groups.every(id=>/^[0-9a-f]{32}$/i.test(id));
 const selected=new Set(hasSelection?s.groups.map(groupKey):[]);
 const labReady=bool(s?.enabled)&&bool(s?.private)&&hasSelection&&Array.isArray(lab?.groups)&&
   bool(status?.installed)&&bool(status?.humanlike)&&
   (status.privateBlockedFeatures==null||Array.isArray(status.privateBlockedFeatures))&&
   lab.groups.every(g=>g && typeof g.id==="string" && (!g.blockedFeatures||Array.isArray(g.blockedFeatures)))&&
   keys.every(k=>bool(s.features?.[k]?.enabled)&&Number.isFinite(s.features[k].probability)&&s.features[k].probability>=0&&s.features[k].probability<=100);
 const labGroups=array(lab?.groups).filter(g=>typeof g?.id==="string"&&/^[0-9a-f]{32}$/i.test(g.id))
   .map(g=>({...g,blocked:g.blocked===true||per(h?.perGroup,groupKey(g.id))?.enabled===false}));
 const records=new Map(labGroups.map(g=>[groupKey(g.id),g]));
 const verifiedGroups=[...selected].every(id=>records.has(id));
 const scope=labReady&&verifiedGroups?labEligibility(s,{...status,
   humanlike:h?.enabled===false?false:status.humanlike,
   privateBlocked:status.privateBlocked===true||h?.perGroup?.["private:owner"]?.enabled===false
 },labGroups):null;
 const groupStatus=id=>{
  id=groupKey(id);
  const control=per(h?.perGroup,id), considered=records.get(id);
  const basicOn=!bool(h?.enabled)?null:h.enabled && hl.consumers!==false&&control?.enabled!==false;
  const basicWord=basicOn===null?"未知":control?.enabled===false?"已关":!h.enabled?"总开关已关":hl.consumers===false?"未就绪":"已开";
  const describe=(on,word,detail)=>({basicOn,basicWord,labOn:on,labWord:word,labDetail:detail||word});
  if(!hasSelection)return describe(null,"未知","群聊范围未读到");
  if(!selected.has(id))return describe(false,"未加入","尚未加入实验室");
  if(s.enabled===false)return describe(false,"已加入 · 实验室已关","实验室总开关已关闭");
  if(h?.enabled===false || status?.humanlike===false)return describe(false,"已加入 · 拟人化已关","常规拟人化总开关已关闭");
  if(control?.enabled===false || considered?.blocked)return describe(false,"已加入 · 本群已关","本群的常规拟人化已关闭");
  if(status?.installed===false)return describe(false,"已加入 · 未就绪","未检测到实验室插件");
  if(!scope || !considered || !scope.groupCounts.has(id))return describe(null,"已加入 · 未确认","暂时无法核对本群可用项");
  const count=scope.groupCounts.get(id);
  return count>0?describe(true,count+" 项可用","已加入实验室，可用 "+count+" 项"):
   describe(false,"已加入 · 无可用项",!scope.selected.length?"尚未选行为":!scope.enabled.length?"已选行为的概率均为零":"本群没有符合条件的行为");
 };
 const onFlags=[...groups.values()].map(g=>{
  const perH=per(h?.perGroup,g.id);
  const general=!bool(h?.enabled)?"未读到":!h.enabled?"整体已关":hl.consumers===false?"未就绪":perH?.enabled===false?"已关闭":perH?.enabled===true?"单独开启":"跟随默认";
  const usable=scope?.groupCounts.get(g.id);
  const inLab=!s || !Array.isArray(s.groups)?"未读到":!selected.has(g.id)?"未选中":
    !s.enabled?"已选 · 暂停":scope?.master?"暂停":usable===undefined?"未确认":usable===0?"无可用项":usable+" 项";
  let n=0,unknown=false;
  for(const k of funParts){
    const z=f?.[k];
    if(!bool(z?.enabled)){unknown=true;continue}
    if(!z.enabled)continue;
    const local=per(z.perGroup,g.id)?.enabled;
    const value=bool(local)?local:z.defaultEnabled;
    if(value===true)n++;
    if(!bool(value))unknown=true;
  }
  return {...g,general,inLab,...groupStatus(g.id),fun:!bool(f?.enabled)?"未读到":!f.enabled?"整体已关":fun.consumers===false?"未就绪":unknown?"未读到":n+" 项"};
 });
 const basicSwitch=anyEnabled(h?.applyToPrivate?.enabled,h?.applyToMain?.enabled);
 const basic=applied(basicSwitch,h?.enabled,hl?.consumers);
 const companion=applied(h?.c2c?.enabled,h?.enabled,hl?.c2cConsumers);
 const privateFlag=!bool(h?.enabled)?undefined:!h.enabled?false:
   anyEnabled(basic,companion);
 const companionCount=companionParts.filter(k=>h?.[k]?.enabled===true).length;
 const companionText=!h?"私聊陪伴未读到":companion===true?"私聊陪伴已开":hl.c2cConsumers===false?"私聊陪伴未就绪":
   companionCount?"私聊陪伴暂停，已选 "+companionCount+" 个子项":"私聊陪伴"+state(companion);
 const privateLab=!bool(s?.private)?"实验室未读到":!s.private?"实验室未选":!scope?"实验室未确认":
   scope.master?"实验室暂停":scope.dmReason?"实验室 · "+scope.dmReason:scope.dm.length?"实验室 "+scope.dm.length+" 项可用":"实验室无可用项";
 const tech=applied(h?.techMode?.enabled,anyEnabled(h?.enabled,f?.enabled),hl?.consumers);
 const techText=tech===false&&h?.techMode?.enabled===true?"技术模式已选，当前暂停":"技术模式"+state(tech);
 const missing=values.flatMap((v,i)=>bool(v)?[]:[info[i][1]]);
 const basicWord=!bool(h?.enabled)?"未读到":!h.enabled?"总开关已关":hl.consumers===false?"未就绪":state(basic,"已开","已关");
 const companionWord=!bool(h?.enabled)||!bool(h?.c2c?.enabled)?"未读到":!h.enabled?"总开关已关":
   hl.c2cConsumers===false?"未就绪":companion===true?"已开 · 已选 "+companionCount+" 项":companionCount?"暂停 · 已选 "+companionCount+" 项":"已关";
 const labWord=!bool(s?.private)?"未读到":!s.private?"未加入":!scope?"未确认":scope.master||scope.dmReason||(scope.dm.length+" 项可用");
 const groupWords=onFlags.map(g=>g.basicOn);
 const normalSummary=!bool(h?.enabled)?"常规未读到":!h.enabled?"常规总开关已关":hl.consumers===false?"常规未就绪":
   !groups.size?"暂无群记录":"常规已开 "+groupWords.filter(Boolean).length+" 群";
 const labSummary=!hasSelection?"实验室范围未知":!selected.size?"实验室未选群":
   !scope?"实验室已选 "+selected.size+" 群 · 状态未确认":scope.master?"实验室已选 "+selected.size+" 群 · 暂停":
   "实验室加入 "+selected.size+" 群，"+scope.groupCount+" 群可用";
 return {values,known,active,onFlags,privateFlag,basic,companion,companionText,privateLab,scope,missing,
    groupStatus,basicWord,companionWord,labWord,normalSummary,labSummary,
    labPrivate:s?.private,tech,techText,labInstalled:status?.installed,labNeeded:s?.enabled===true&&h?.enabled===false,labActive:!!s?.enabled,
    enabled:scope?.union.size,enabledFun,labTotal:scope?keys.length:0,humanConsumer:hl?.consumers,funConsumer:fun?.consumers,observed:status?.observedAt};
}

function renderPersona(el,inputs,options) {
 const data=summarizePersona(...inputs);
 const note=el.querySelector('[data-xy-state]');
 const conditions=[data.missing.length?data.missing.join("、")+"暂时未读到":"",
   data.labActive && data.scope?.reason ? data.scope.reason : data.labActive&&!data.scope?"实验室范围未确认":"",
   data.humanConsumer===false?"拟人化执行端未就绪":"",data.funConsumer===false?"小脾气执行端未就绪":""].filter(Boolean);
 note.textContent=data.known===0?"暂时读不到设置，仍可进入各项查看":`3 组配置中已开 ${data.active} 组${data.known<3?"，"+(3-data.known)+" 组未读到":""} · 分别保存`;
 const editing=(k,title)=>`<a href="#/persona#${k}" data-quick-nav="${k}">${title}${ic("chev")}</a>`;
 const steps=info.map(([k,title,desc,icon],i)=>{
  const on=data.values[i],status=state(on,"已开","已关");
  const text=!bool(on)?"暂时未读到，点击标题查看":i===1&&data.labTotal?"已选 "+data.scope.selected.length+" · "+data.enabled+" / "+data.labTotal+" 项可用":i===2&&on?"已选 "+data.enabledFun+" 项表现":desc;
  return `<article class="xy-persona-card"><div><i>${ic(icon)}</i><button type="button" role="switch" class="xy-knob" aria-label="${title}总开关" aria-checked="${on===true}" data-xy-toggle="${i}" ${typeof on==="boolean"?"":"disabled"}><span>${status}</span><b></b></button></div>
  ${editing(k,title)}<small>${esc(text)}</small></article>`;
 }).join("");
 const groupHTML=data.onFlags.map(g=>`<div class="xy-group-row"><b>${esc(g.name)}${options.sceneButton?.("group:"+g.id) || ""}</b><span data-col="常规拟人化">${esc(g.general)}</span><span data-col="实验室">${esc(g.labWord)}</span><span data-col="小脾气">${esc(g.fun)}</span></div>`).join("");
 const region=el.querySelector("[data-persona-map]");
 const open=region.querySelector("details")?.open;
 region.innerHTML=`${conditions.length?`<p class="xy-remind">${esc(conditions.join(" · "))}</p>`:""}
 <div class="xy-three">${steps}</div>
 <nav class="nav-persona" aria-label="直接调整聊天设置">
 <a href="#/social">${ic("heart")}相处手帐</a>
 <a href="#/settings-health">${ic("pulse")}设置生效检查</a>
 <a href="#/persona#proactive" data-quick-nav="proactive">${ic("chat")}主动搭话</a>
 <a href="#/persona#humanlike/optout" data-quick-nav="humanlike" data-hljump="optout">${ic("ban")}退出名单</a>
 <a href="#/persona#files" data-quick-nav="files">${ic("file")}人设文件</a>
 <a href="#/persona#followups" data-quick-nav="followups">${ic("clock")}待追问</a>
 </nav><div class="xy-scope-head"><h3>在哪里生效</h3><span>按群和私聊分别设置</span></div>
 <div class="xy-scope">
 <div class="xy-private">
   <div class="xy-private-name">${ic("user")}<b>主人私聊</b></div>
   <div class="xy-private-links">
     <a href="#/persona#humanlike/private" data-quick-nav="humanlike" data-hljump="private"><span><b>常驻规则</b><small>${esc(data.basicWord)}</small></span>${ic("chev")}</a>
     <a href="#/persona#humanlike/c2c" data-quick-nav="humanlike" data-hljump="c2c"><span><b>私聊陪伴</b><small>${esc(data.companionWord)}</small></span>${ic("chev")}</a>
     <a href="#/persona#conversation-lab" data-quick-nav="conversation-lab"><span><b>实验室</b><small>${esc(data.labWord)}</small></span>${ic("chev")}</a>
   </div>
 </div>
 <details ${open?"open":""}><summary>${ic("group")}<span><b>群聊</b><small>${esc(data.normalSummary)} · ${esc(data.labSummary)}</small></span>${ic("chev")}</summary>
 <div class="xy-group-table">
   <p><a href="#/groups#overview">各群一览 ${ic("chev")}</a><a href="#/persona#humanlike/groups" data-quick-nav="humanlike" data-hljump="groups">常规拟人化 ${ic("chev")}</a><a href="#/persona#conversation-lab/groups" data-quick-nav="conversation-lab" data-sub="groups">实验室选群 ${ic("chev")}</a></p>
   ${groupHTML?'<div class="xy-group-row xy-group-key"><b>群名</b><span>常规拟人化</span><span>实验室</span><span>小脾气</span></div>'+groupHTML:data.missing.length?"群聊设置暂未读全":"暂时没有可以显示的群"}
 </div></details>
 <a href="#/persona#tech" data-quick-nav="tech">${ic("bolt")}<span><b>技术模式</b><small>${esc(data.techText)}</small></span>${ic("chev")}</a></div>`;
}
export function personaBoard(root,options){
 const el=root.querySelector('.xy-persona');
 if(!el)return;
 const {api,read,confirm,notify,dirty,changed,jump}=options;
 const labPath="/api/fun/conversation-lab";
 const getters=[()=>api.hlGet(),()=>read("GET",labPath),()=>api.funParams()];
 const active=el=>el?.isConnected&&root.isConnected;
 let current=[],seq=0,busy=false;
 async function load(){
   const id=++seq;
   const d=await Promise.allSettled(getters.map(get=>Promise.resolve().then(get)));
   if(id!==seq||!active(el))return;
   const next=d.map(x=>x.status==="fulfilled"?x.value:null);
   if(next[1] && Number.isInteger(current[1]?.revision) && next[1].revision<current[1].revision)next[1]=current[1];
   current=next;
   renderPersona(el,current,options);
   options.bindScenes?.(el);
   root.querySelector(".ql-lab")?._syncLabSnapshot?.(current[1]);
 }
 el.addEventListener("click",async e=>{
  const link=e.target.closest("[data-quick-nav]");if(link){if(e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();return jump(link.dataset.quickNav,link.dataset.hljump||link.dataset.sub)}
  if(busy)return;
  if(e.target.closest("[data-recheck]"))return load();
  const b=e.target.closest("[data-xy-toggle]");if(!b||b.disabled)return;
  if(dirty())return notify("下面有未保存的改动，请先保存或放弃。");
  const i=+b.dataset.xyToggle,[key,title]=info[i];
  const previous=(i===1?current[i]?.settings:current[i]?.params)?.enabled;
  if(typeof previous!=="boolean")return;
  const next=!previous;
  busy=true; ++seq;
  try{
   if(!await confirm({title:(next?"开启":"关闭")+title+"？",body:"只修改「"+title+"」这一组的总开关，其他组、群聊范围和具体参数保持原样。确认后立即保存。",ok:next?"开启并保存":"关闭并保存"}))return;
   if(!active(b)||dirty())return;
   for(const n of el.querySelectorAll("button"))n.disabled=true;
   const fresh=await getters[i]();
   const value=(i===1?fresh?.settings:fresh?.params)?.enabled;
   if(previous!==value || (i===1&&(!Number.isInteger(fresh?.revision)||fresh.revision!==current[i].revision))){
    notify("设置已在别处修改，本次没有保存。");return;
   }
   if(!active(b)||dirty())return;
   const result=await (i===0?api.hlSet({enabled:next},fresh.params):i===2?api.funSet({enabled:next},fresh.params):read("POST",labPath+"/set",{confirm:true,revision:fresh.revision,settings:{...fresh.settings,enabled:next}}));
   if(!active(el))return;
   const verified=await getters[i]();
   const stored=(i===1?verified?.settings:verified?.params)?.enabled;
   if(result?.ok===false||stored!==next)notify("已请求保存，当前状态尚未确认。");
   else notify(title+(next?"已开启":"已关闭"));
   if(active(el)&&!dirty())await changed(key);
  }catch(x){if(active(el))notify(x?.status===409?"设置已变化，请重新核对。":"操作结果未确认，请刷新后核对。")}
  finally{busy=false;if(active(el)){el.querySelector("[data-recheck]").disabled=false;await load()}}
 });
 el._reloadState=load;
 root.addEventListener("xy-settings-saved",()=>{if(!busy)void load()});
 void load();
}

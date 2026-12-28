// Owner-only, read-only projection. Never return a profile, a config, a raw log
// line or an identifier from a dependency. Each stage needs its own evidence.
import fs from "node:fs";
import path from "node:path";
import {createHmac, randomBytes} from "node:crypto";
import {keys as labKeys, observations, readConfig} from "./conversation-lab.mjs";
import {receipt} from "./heartbeat-facts.mjs";
import {createServiceSampler} from "./service-trends.mjs";

const inputs = {
  human:["humanlike","humanlike.json","日常拟人化"],
  fun:["params","params.json","小脾气"],
  runtime:["humanlike/runtime",null,"运行记录"],
  scene:["group-scenes","group-scenes.json","群场景"],
  lab:["conversation-lab","conversation-lab.json","拟人化实验室"],
  voice:["voice-tts","voice-tts.json","日常语音"],
  opinion:["opinions","opinion-settings.json","独立观点"]
};
const behaviors = {
  recall:"突然想起来",selective:"少插话",interrupt:"接住改口",emotion:"情绪余波",relationship:"因人而异",
  nook:"小窝联动",style:"少点客服腔",closing:"自然收尾",nickname:"专属称呼",preference:"记住口味",
  reunion:"久别重逢",story:"等你报喜",listen:"先听我说",boundary:"玩笑刹车",audience:"围观接梗",rps:"猜拳记分"
};
const reasonLabels = {
  paused:"检查时已暂停",tech_mode:"技术模式中",tech:"技术模式中",scene_mention:"检查时仅响应点名",
  quiet_hours:"检查时在安静时段",no_activity:"等第一条消息",not_idle:"还没到冷场时间",cooldown:"还在冷却",
  daily_cap:"已到今日上限",probability_zero:"触发概率为零",probability_miss:"本次概率未命中",backoff:"暂时降低频率",
  pending:"尚在等待执行",aborted:"任务已取消",rejected:"请求被拒绝",failed:"执行失败",
  silent:"本次主动保持安静",unconfirmed:"本次送达待核对",config_changed:"设置变化后已取消",
  busy:"本次仍在忙",target_unavailable:"会话暂不可用",timeout:"本次检查超时",
  interval:"距上次发送太近",circuit:"已暂停发送",unanswered:"连续未获回复",console_active:"最近使用过控制台",
  typing:"还在连发",never_talked:"还没有私聊记录",recent_talk:"刚刚聊过",off:"检查时已关闭"
};
const bool = v => typeof v==="boolean" ? v : null;
const obj = v => !!v && typeof v==="object" && !Array.isArray(v);
const arr = v => Array.isArray(v) ? v : [];
const nat = n => Number.isSafeInteger(n) && n>=0;
const time = (v,t) => nat(v) && v>0 && v<=t ? v:null;
const validGroup = k => typeof k==="string" && /^group:[0-9a-f]{32}$/.test(k);
const groupKey = s => typeof s==="string" && /^[0-9a-f]{32}$/i.test(s) ? "group:"+s.toLowerCase() : null;
const globalScope = {scope:"all",name:"全局"};
const dm = {scope:"private",name:"主人私聊"};
const unknown = {saved:"unknown",savedAt:null,revision:null};
// Keep a group selection across refreshes without returning its QQ key. The
// opaque token changes together with the web process, and has no write API.
const groupingSalt=randomBytes(32);
const groupToken=key=>"group-"+createHmac("sha256",groupingSalt).update(key).digest("hex").slice(0,16);
const limit = 500;
const absent = (row,text="暂时无法读取这项设置") => describe(row,"unknown",text);
function describe(row,state,note,...details) {
  row.state=state;
  row.note=note;
  row.details.push(...details.filter(Boolean));
  return row;
}
function row(ctx,kind,title,link,policy,scope=globalScope) {
  const item={
    kind,title,link,...scope,...(policy || unknown),read:null,readAt:null,
    checkedAt:null,triggered:null,triggerAt:null,hinted:null,attempted:null,sent:null,
    state:"unknown",note:"暂时无法核对",details:[]
  };
  ctx.rows.push(item);
  return item;
}

// Use a short read fence around the real readers. An atomic replacement while
// waiting for a gateway read must not pair a new policy with the old receipt.
function files(dir,stickerDir) {
  const entries={};
  for (const [key,[,filename]] of Object.entries({...inputs,social:[null,"social-config.json"],socialAck:[null,"social-ack.json"],socialGate:[null,"gate-state.json"],media:[null,"params.json"]})) if (filename) {
    const folder=key==="media"?stickerDir:dir;
    if(!folder) { entries[key]=null; continue; }
    try {
      const stat=fs.lstatSync(path.join(folder,filename),{bigint:true});
      entries[key]=stat.isFile() && stat.nlink===1n && stat.size<=2097152n ?
        {sig:[stat.dev,stat.ino,stat.mtimeNs,stat.ctimeNs,stat.size].join("."),ms:Number((stat.mtimeNs+999999n)/1000000n)} : {invalid:true};
    } catch(e){ entries[key]=e.code==="ENOENT" ? {sig:"none",ms:0} : {invalid:true}; }
  }
  return entries;
}
function status(data,kind,stamp,t) {
  if(!obj(data)) return null;
  if(kind==="lab" || kind==="opinion") {
    if(!nat(data.revision))return null;
    if(data.revision>0)return {saved:"saved",revision:data.revision,savedAt:time(stamp?.ms,t)};
  } else {
    const record=kind==="scene" ? data : data.stored;
    if(!obj(record))return null;
    if(record.updatedAt!=null && record.updatedAt!==0 && !time(record.updatedAt,t))return null;
    if(record.updatedAt || stamp?.ms>0 || (kind!=="scene" && Object.keys(record).some(k=>k!=="version"))) {
      return {saved:"saved",revision:null,savedAt:time(record.updatedAt,t)||time(stamp?.ms,t)};
    }
  }
  return {saved:"default",savedAt:null,revision:null};
}
function since(c,...kinds) {
  let start=c.start;
  if(!start)return null;
  for(const kind of kinds) {
    const saved=c.policy[kind];
    if(!saved || (saved.saved==="saved" && !saved.savedAt))return null;
    start=Math.max(start,saved.savedAt||0);
  }
  return start;
}
function recent(v,fence,t) { return !!fence && time(v,t)>fence; }
function safeLabel(value,fallback) {
  const name=typeof value==="string" ? value.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,"").trim():"";
  return !name || /[a-f0-9]{16,}|\d{6,}|^群聊\s*·\s*[a-f0-9]{4,}|https?:\/\/|:[/\\]|(?:sk-|gh[pousr]_|github_pat_)\S+/i.test(name) ? fallback:Array.from(name).slice(0,42).join("");
}
function groupScopes(c) {
  const catalog=new Map(), seen=new Set();
  // The session listing defines which groups may be displayed. Never expand it
  // from old lab assignments, aliases, state keys or observations.
  for (const record of [...arr(c.run?.heartbeat?.groups), ...arr(c.sc?.available)]) {
    if(!validGroup(record?.key) || catalog.has(record.key) || catalog.size>=limit)continue;
    const n=catalog.size+1;
    const label=safeLabel(record.name,"群聊 "+n);
    let name=label;
    for(let suffix=2;seen.has(name);suffix++)name=label+" · "+suffix;
    catalog.set(record.key,{scope:groupToken(record.key),name});
    seen.add(name);
  }
  return catalog;
}
// Reuse monotonic counter timestamps from the existing reader only. Never
// return raw state, totals, per-person data or the underlying log lines.
const eventNames = [
  ["hint.grudge","grudge","记仇提醒"],["hint.gag","gag","群梗提醒"],["hint.jealousy","jealousy","吃醋提醒"],
  ["c2c.merge","c2cMerge","连发合并"],["c2c.closing","c2cClosing","私聊收尾"],
  ["c2c.continuity","c2cContinuity","接续群聊"],["c2c.followup","c2cFollowup","私聊追问"]
];
export function settingsActivity(counters) {
  return Object.fromEntries(eventNames.map(([source,key])=>{
    const at=counters?.[source]?.last;
    return [key,nat(at) && at>0 ? at:null];
  }));
}
function recordActivity(c,r,isDirect) {
  if(c.run?.logSource?.complete!==true || c.run?.live?.loadFailed || c.run?.live?.stateUnknown)return;
  const fence=since(c,"human","fun");
  let previous=null;
  for(const [source,key,title] of eventNames) {
    if(source.startsWith("c2c.")!==isDirect)continue;
    const at=c.events?.[key];
    if(!recent(at,fence,c.at) || at<=(r.triggerAt || 0))continue;
    if(isDirect?(c.h[key]?.enabled!==true || c.run?.c2c?.features?.[key]?.status!=="active"):
        (c.fun?.params?.[key]?.enabled!==true || c.run?.live?.gateInstalled!==true))continue;
    r.triggerAt=at;r.triggered=true;previous=title;
  }
  if(previous)r.details.push("最近行为 · "+previous);
}
function general(c) {
  const {human,run,policy,h,fun}=c;
  const head=row(c,"human","日常拟人化","/persona#humanlike",policy.human);
  if(!policy.human || bool(h?.enabled)===null) absent(head);
  else if(!h.enabled) describe(head,"off","拟人化总开关已关","主动搭话和实验室会受此开关限制。");
  else if(human.consumers!==true || run?.live?.gateInstalled!==true)absent(head,"需接入 QQ 跟进插件，请在能力与任务中核对。");
  else if(!run?.live || run.live.stateUnknown) absent(head,"运行记录不完整");
  else if(run.live.loadFailed) describe(head,"blocked","最近一次加载失败，尚未见恢复记录");
  else {
    const at=run.live.lastHintAt;
    const cutoff=since(c,"human","fun");
    const units=["followup","opinion","dontKnow","proactive","quirk","mood","protect","morning","robotBit"];
    const fired=units.map(k=>run.features?.[k]).filter(x=>x?.enabled===true && recent(x.fired?.last,cutoff,c.at)).map(x=>x.fired.last);
    if(human.consumers===true && run.live.gateInstalled===true && run.logSource?.complete===true && fired.length) {
      head.triggered=true;head.triggerAt=Math.max(...fired);
    }
    describe(head,human.consumers===true?"ready":"unknown",head.triggered?"发现保存后的行为记录":"总开关已开，等待行为记录",
      at && !head.triggered ? "通用提示可能来自其他规则，只计有明确归属的行为。":null,
      "提示可能被模型忽略，不能据此判断 QQ 是否发送。");
  }
  const temp=row(c,"fun","小脾气","/persona#fun",policy.fun);
  if(!policy.fun || bool(fun?.params?.enabled)===null) absent(temp);
  else if(!fun.params.enabled)describe(temp,"off","小脾气总开关已关");
  else if(fun.consumers!==true || run?.live?.gateInstalled!==true)absent(temp,"需接入小脾气执行模块。");
  else {
    const count=["grudge","gag","jealousy","lexicon"].filter(k=>fun.params[k]?.enabled===true).length;
    describe(temp,count?"ready":"blocked",count ? count+" 项子开关已开":"还没有打开任何子项",
      "各群开关和个人退出规则仍会限制实际触发。");
    recordActivity(c,temp,false);
  }
  const direct=row(c,"private","私聊陪伴","/persona#humanlike/c2c",policy.human,dm);
  const pc=run?.c2c;
  if(!policy.human || bool(h?.c2c?.enabled)===null)absent(direct);
  else if(!h.c2c.enabled)describe(direct,"off","私聊陪伴未开启");
  else if(!h.enabled)describe(direct,"blocked","拟人化总开关已关");
  else if(pc?.ownerConfigured!==true)absent(direct,"请先配置并核对私聊对象。");
  else if(human.c2cConsumers!==true || pc.installed!==true)absent(direct,"需接入私聊模块。");
  else if(pc?.loadFailed || pc?.optedOut)describe(direct,"blocked",pc.optedOut?"主人已退出拟人化":"私聊设置最近一次加载失败");
  else if(pc.optedOut!==false)absent(direct,"私聊退出状态暂不可用");
  else {
    const list=["c2cMerge","c2cClosing","c2cTyping","c2cContinuity","c2cFollowup","c2cProactive"].filter(k=>h[k]?.enabled===true);
    const pending=list.filter(k=>!["active","idle","blocked"].includes(pc.features?.[k]?.status));
    const held=list.filter(k=>pc.features?.[k]?.status==="blocked");
    const usable=list.length-held.length-pending.length;
    describe(direct,usable?"ready":pending.length?"unknown":"blocked",
      list.length?list.length+" 项已开"+(held.length?" · "+held.length+" 项受限":""):"还没有开启私聊子项",
      pending.length?pending.length+" 项运行状态待核对。":null,
      "私聊陪伴开关和主动找你分开核对。打字节奏没有独立触发记录。");
    recordActivity(c,direct,true);
  }
}
function scene(c,key,scope) {
  const {sc,policy,at}=c;
  const r=row(c,"scene","群场景","/groups#overview",policy.scene,scope);
  if(!policy.scene || !sc || !key)return absent(r,key?"群场景读取失败":"暂时没有可核对的群聊");
  const entry=c.sceneKeys.has(key);
  if(!entry)return describe(r,sc.ready?"blocked":"unknown",sc.ready?"不在当前群场景授权范围":"当前群的授权范围待核对");
  const s=sc.groups?.[key] ?? {mode:"normal",night:false,quietUntil:0};
  if(!["normal","friends","mention"].includes(s.mode) || bool(s.night)===null || !nat(s.quietUntil))return absent(r);
  const hour=new Date(at+28800000).getUTCHours();
  const quiet=s.quietUntil>at,night=s.night && (hour>=23 || hour<8);
  const label=quiet?"临时安静中":night?"夜间安静中":s.mode==="friends"?"熟人群":s.mode==="mention"?"仅点名":"照常";
  const valid=c.start && sc.ready===true && time(sc.observedAt,at)>=c.start && at-sc.observedAt<=720000 &&
    nat(sc.updatedAt) && sc.updatedAt<=at;
  if(valid && sc.applied===true && sc.observedAt>=sc.updatedAt) {
    r.read=true;r.readAt=sc.observedAt;
  } else if(valid && sc.applied===false) r.read=false;
  describe(r,r.read?"ready":r.read===false?"waiting":"unknown",label,
    r.read?"网关扫描的群场景版本与当前设置相符。":r.read===false?"网关还没有确认这次保存，请稍后重新核对。":"缺少本次网关的有效扫描记录。",
    quiet || night || s.mode==="mention"?"安静期间只响应点名，群里的主动搭话会暂停。":null);
  return {muted:r.read===true&&(quiet || night || s.mode==="mention")};
}
function heartbeat(c,key,scope,muted=false) {
  const direct=scope===dm;
  const title=direct?"私聊主动找我":"群聊主动搭话";
  const r=row(c,"heartbeat",title,direct?"/persona#humanlike/c2cProactive":"/persona#proactive",c.policy.human,scope);
  const {h,run,human,at}=c;
  const q=direct?h?.c2cProactive:h?.proactive;
  const pc=run?.c2c, control=h?.perGroup?.[key], hb=run?.heartbeat;
  if(!c.policy.human || !q || bool(h.enabled)===null)return absent(r);
  if(direct ? bool(q.enabled)===null : !["heartbeat","passive","off"].includes(q.mode))return absent(r);
  if(direct?!q.enabled:q.mode==="off")return describe(r,"off","已关闭主动搭话");
  if(!h.enabled)return describe(r,"blocked","拟人化总开关已关");
  if(direct && !h.c2c?.enabled)return describe(r,"blocked","私聊陪伴总开关已关");
  if(direct && pc?.ownerConfigured!==true)return absent(r,"请先配置并核对私聊对象。");
  if(direct && (pc?.optedOut || pc?.proactive?.optedOut))return describe(r,"blocked","主人已退出主动搭话");
  if(direct ? human.c2cConsumers!==true || pc?.installed!==true || pc.optedOut!==false
            : human.consumers!==true || run?.live?.gateInstalled!==true)
    return absent(r,"执行插件尚未接入或当前范围无法核对。");
  if(!direct && !key)return absent(r,"暂时没有可核对的群聊");
  if(!direct && (control?.enabled===false || control?.proactive===false))return describe(r,"blocked","本群已停用主动搭话");
  if((direct?q.dailyCap:q.perGroupDailyCap)===0)return describe(r,"blocked","每日主动上限为零");
  if(!direct && q.triggerProbability===0)return describe(r,"blocked","触发概率为零");
  if(!direct && q.mode==="passive"){
    if(!c.sceneKeys.has(key) || c.sc?.ready!==true || c.sc.applied!==true || c.heartbeats.get(key)?.inScope!==true)
      return absent(r,"本群的授权和场景尚未核对。");
    return describe(r,muted?"blocked":"ready",muted?"群场景限制普通接话":"等有人说话后再检查","被动接话没有定时心跳记录，不能用旧心跳确认。");
  }
  if(direct && (pc?.proactive?.paused || pc?.proactive?.circuit?.open || pc?.loadFailed))
    return describe(r,"blocked",pc.loadFailed?"私聊模块加载失败":pc.proactive.paused?"连续未获回应，暂停主动找你":"私聊发送暂停中");
  const e=direct?hb?.private:c.heartbeats.get(key);
  if(!direct && e?.inScope===false)return describe(r,"blocked","不在当前群授权范围");
  if((!direct && (e?.inScope!==true || e?.enabled!==true)) || !e || (direct && (!pc || pc.installed!==true || pc.proactive?.exitKnown!==true)))
    return absent(r,"暂时缺少对应运行记录");
  if(muted)describe(r,"blocked","本群现在仅响应点名","最近一次检查反映当时的情况，当前以群场景为准。");
  else if(e.retryHold)describe(r,"blocked","上次送达待核对，今天暂停重试");
  else if(e.fresh===true && e.available===false)describe(r,"blocked","当前网关没有可用的执行入口");
  else describe(r,"waiting","等待本次网关检查");
  const cutoff=direct?since(c,"human"):since(c,"human","scene");
  const interval=direct?q.checkEveryMin:q.heartbeatIntervalMin;
  const ttl=Math.max(12,(nat(interval) && interval>0 && interval<=240?interval:12)+6)*60000;
  if(!cutoff || hb.version!==1 || e.current!==true || e.fresh!==true || e.available!==true ||
    hb.settingsAt!==(c.policy.human.savedAt || null) || !recent(e.checkedAt,cutoff,at) ||
    !time(e.scannedAt,at) || e.checkedAt>e.scannedAt+2000 || at-e.checkedAt>ttl || at-e.scannedAt>ttl) {
    if(e.checkedAt && r.state==="waiting")r.note="旧检查已过期或早于保存，等待下一轮";
    return;
  }
  r.checkedAt=e.checkedAt;
  r.triggered=bool(e.executed);
  r.triggerAt=r.triggered?e.checkedAt:null;
  r.hinted=bool(e.hinted);
  r.attempted=bool(e.platformAttempted);
  r.sent=receipt(e);
  if(r.sent===true && r.triggered!==true)r.sent=null;
  if(r.triggered===false && (r.hinted===true || r.attempted===true || e.sent===true)) {
    r.triggered=null;r.hinted=null;r.attempted=null;r.sent=null;
    return describe(r,"attention","同轮记录互相矛盾，无法确认结果");
  }
  let msg=Object.hasOwn(reasonLabels,e.reason)?reasonLabels[e.reason]:"本轮原因待核对";
  if(e.reason==="delivered" || e.reason==="completed")msg=r.sent===true?"QQ 已确认发送":r.sent===false?"本轮未发出，具体原因待核对":"本轮送达待核对";
  if(e.reason==="failed" && r.attempted===false && r.sent===false)msg="提交给 QQ 前执行失败";
  const uncertain=(e.reason==="delivered" || e.reason==="completed") && r.sent===null;
  if(r.state==="waiting")describe(r,uncertain || ["failed","rejected","timeout","unconfirmed","target_unavailable"].includes(e.reason)?
    "attention":e.reason==="pending"?"waiting":e.reason==="unknown"?"unknown":"ready",msg);
  else r.details.push("上次检查 · "+msg);
}
function labEvents(c,dir) {
  const hits=new Map();
  if(!dir || !c.lab?.settings?.enabled || !c.start || !c.lab.recent?.length)return hits;
  try {
    // The public lab view intentionally strips IDs. Never join records by display
    // name. Validate epochs, group and revision inside the server before projecting.
    const cfg=readConfig(dir),raw=observations(dir);
    if(cfg.revision!==c.lab.revision || raw.at!==c.lab.status?.observedAt)return hits;
    for(const e of raw.recent.slice(0,64)) {
      if(!obj(e) || typeof e.id!=="string" || !/^[0-9a-f]{64}$/.test(e.id) || !labKeys.includes(e.key))continue;
      const person=raw.people[e.id],override=cfg.overrides[e.id];
      if(!person || override?.optOut || e.epoch!==person.epoch || e.epoch!==(override?.epoch || 0))continue;
      if(!arr(c.lab.recent).some(r=>r?.key===e.key && r.at===e.at && r.reason===e.reason))continue;
      const key=person.group===null?"private":groupKey(person.group);
      const previous=hits.get(key);
      if(!key || !time(e.at,c.at) || e.at>raw.at || e.at>person.at || e.at<=(previous?.at || 0))continue;
      hits.set(key,{at:e.at,key:e.key});
    }
  } catch { /* No unique observation is safer than assigning it to another group. */ }
  return hits;
}
function laboratory(c,key,scope) {
  const {lab,h,policy}=c, direct=scope===dm;
  const r=row(c,"lab","拟人化实验室",direct?"/persona#conversation-lab":"/persona#conversation-lab/groups",policy.lab,scope);
  if(!policy.lab || !policy.human || !lab?.settings || !lab.status)return absent(r);
  const {settings:s,status:st}=lab;
  if(!s.enabled)return describe(r,"off","实验室未开启");
  if(!direct && !key)return absent(r,"暂时没有可核对的群聊");
  if(direct ? !s.private : !c.labSelected.has(key))return describe(r,"off",direct?"未选择主人私聊":"本群未加入实验室");
  if(!h?.enabled || st.humanlike===false)return describe(r,"blocked","拟人化总开关已关");
  if(st.installed!==true || c.human?.consumers!==true || c.run?.live?.gateInstalled!==true)
    return absent(r,"需接入实验室执行模块。");
  if(direct) {
    if(c.run?.c2c?.ownerConfigured!==true)return absent(r,"请先配置并核对私聊对象。");
    if(st.privateEnabled===false)return describe(r,"blocked","私聊实验范围未开启");
    if(st.privateBlocked || st.privateOptOut)return describe(r,"blocked",st.privateBlocked?"主人私聊被单独关闭":"主人已退出实验室");
    if(st.privateOptOut!==false || st.privateEnabled!==true)return absent(r,"等确认主人私聊和退出状态");
  }
  const target=c.labGroups.get(key);
  if(!direct && !target)return absent(r,"该群范围待核对");
  if(!direct && (target.blocked || h.perGroup?.[key]?.enabled===false))return describe(r,"blocked","本群已停用拟人化");
  const blocked=arr(direct ? st.privateBlockedFeatures:target.blockedFeatures);
  const selected=labKeys.filter(k=>s.features?.[k]?.enabled===true);
  const allowed=selected.filter(k=>s.features[k].probability>0 && !blocked.includes(k) &&
    (direct ? k!=="audience" && k!=="selective" : k!=="nook"));
  if(!allowed.length)return describe(r,"blocked",!selected.length?"没有勾选行为":
    selected.every(k=>s.features[k].probability===0)?"勾选的行为概率均为零":"当前范围没有可用行为");
  const last=c.labHits.get(direct?"private":key);
  const fence=direct?since(c,"lab","human","fun"):since(c,"lab","human","fun","scene");
  if(allowed.includes(last?.key) && recent(last.at,fence,c.at)) {
    r.triggered=true;
    r.triggerAt=last.at;
    r.details.push("最近行为 · "+behaviors[last.key]);
  }
  describe(r,"ready",allowed.length+" 项符合当前范围",
    "个人退出、冷却和当时的场景仍会影响命中。行为记录不证明回复已送出。");
}
function quietVoice(periods,tz,at) {
  if(periods==null)return false;
  const list=Array.isArray(periods)?periods:[periods];
  if(list.length>6)return null;
  try {
    const hhmm=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
    for(const period of list) {
      if(!hhmm.test(period?.start) || !hhmm.test(period?.end))return null;
      const t=new Intl.DateTimeFormat("en-GB",{timeZone:period.tz||tz||"Asia/Singapore",
        hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(at));
      const {start,end}=period;
      if(start<end ? t>=start && t<end : start!==end && (t>=start || t<end))return true;
    }
    return false;
  } catch {return null;}
}
function fishConfigured(voice) {
  const p=voice?.params;
  return p?.provider==="fish" && ["s3-pro","s3-pro-free"].includes(p.fish?.model) &&
    voice.voiceRoute?.source!=="unsupported" && voice.keyPresent===true &&
    typeof p.fish.referenceId==="string" && /^[a-f0-9]{32}$/i.test(p.fish.referenceId);
}
function voiceRules(c,key,scope) {
  if(!c.withMedia)return;
  const policy=c.policy.media;
  const r=row(c,"voiceRules","群聊语音规则","/voice#rules",policy,scope);
  if(!policy)return absent(r);
  const v=c.media.params.voice;
  if(v==null)return describe(r,"off","未设语音规则，沿用模型决定");
  if(!obj(v))return absent(r,"语音规则格式异常");
  const local=v.perConversation?.[key];
  if(v.enabled===false)return describe(r,"off","群聊语音总开关已关");
  if(!(obj(local)?local.enabled!==false:v.defaultEnabled===true))return describe(r,"off","本群未开启语音");
  if(!c.policy.voice || !fishConfigured(c.voice))return absent(r,"请先核对语音服务和默认音色。");
  const probability=local?.probability??v.probability??0.12;
  const cap=v.dailyLimit??20,gap=v.cooldownReplies??4;
  if(!Number.isFinite(probability) || probability<0 || probability>1 || !nat(cap) || !nat(gap))
    return absent(r,"语音参数需要核对");
  const explicit=v.explicitRequestOverride===true;
  const recentStats=c.media.voiceToday?.configured===true ? c.media.voiceToday.perConversation?.[key]:null;
  const count=nat(recentStats?.count)?recentStats.count:null;
  const last=recentStats?.lastVoiceAt;
  if(recent(last,since(c,"media","voice"),c.at)){
    r.triggered=true;r.triggerAt=last;
    r.details.push("检测到此群的语音活动。不能据此推断具体音色、使用的模型或 QQ 送达。");
  }
  const countLabel=count===null?"今日计数未确认":"今天已记录 "+count+" 条";
  r.details.push(countLabel+" · "+(cap?"每日上限 "+cap+" 条":"每日不限量"));
  const quiet=c.voiceQuiet;
  if(quiet===null)return absent(r,"静默时段无法核对");
  if(quiet)return describe(r,"blocked","当前处于语音静默时段");
  if(cap>0 && count!==null && count>=cap)return describe(r,"blocked","今日语音额度已用完");
  if(explicit)r.details.push("用户明确要求语音时可跳过概率与冷却。");
  if(!probability)return describe(r,explicit?"ready":"blocked",explicit?"仅在明确要求时考虑语音":"发送概率为零");
  if(nat(recentStats?.repliesSinceVoice) && recentStats.repliesSinceVoice<gap) {
    const left=gap-recentStats.repliesSinceVoice;
    return describe(r,explicit?"ready":"blocked","随机语音还需冷却 "+left+" 条回复");
  }
  const rate=Number((probability*100).toFixed(4));
  return describe(r,"ready","当前概率 "+rate+"%"+(local?.probability!=null?" · 单独设置":" · 跟随全局"),
    "概率只影响候选，仍需通过具体回合的媒体规则。");
}
function independent(c) {
  const {policy,voice,opinion:o}=c;
  const speech=row(c,"voice","日常语音","/voice#tts",policy.voice);
  const p=voice?.params;
  const provider=p?.provider==="fish" && ["s3-pro","s3-pro-free"].includes(p.fish?.model) ? "Fish · "+p.fish.model : "";
  if(!policy.voice || !provider)absent(speech,"日常语音路线未确认");
  else if(p.provider==="fish" && voice.voiceRoute?.source==="unsupported")
    describe(speech,"attention","原模型无法识别，当前显示默认路线","默认路线 · "+provider);
  else if(voice.keyPresent===false)describe(speech,"blocked","需接入 Fish 语音服务，请核对服务器配置。");
  else if(!fishConfigured(voice))absent(speech,"日常语音的服务配置或音色尚未确认。");
  else describe(speech,"ready",provider,
    "仅核对日常路线的配置，未验证合成和发送。网页通话和试听使用各自的路线。");
  const stance=row(c,"opinion","独立观点","/sky/opinions",policy.opinion,dm);
  if(!policy.opinion || bool(o?.enabled)===null)return absent(stance);
  if(!o.enabled)return describe(stance,"off","未开启独立观点");
  if(c.run?.c2c?.ownerConfigured!==true)return absent(stance,"请先配置并核对私聊对象。");
  if(o.installed!==true)return absent(stance,"需接入独立观点模块。");
  const block={module:"未确认执行模块",private:"私聊拟人化未开启",lab:"没有可用的私聊实验行为",optOut:"主人已退出学习",excluded:"当前范围受限",topics:"已暂停全部话题"};
  if(Object.hasOwn(block,o.reason))return describe(stance,"blocked",block[o.reason]);
  if(o.available!==true || o.reason!=null)return absent(stance,"私聊范围待核对");
  describe(stance,"ready","已开启独立观点","需要不同日期的明确表达。已有观点无法证明新设置已被读取。");
}
function social(c) {
  const s=c.social, runtime=s?.runtime, counts=s?.counts;
  const policy=s?.version===1 && nat(s.revision) ? {saved:s.revision?"saved":"default",savedAt:s.revision?c.socialStamp:null,revision:s.revision}:null;
  for(const [key,title] of [["relationship","关系成长"],["preference","个人偏好"],["emotion","情绪延续"]]) {
    const r=row(c,"social",title,"/social",policy);
    if(!c.withSocial){absent(r,"需接入相处手帐读取模块。");continue;}
    if(!policy || !nat(counts?.[key])) { absent(r); continue; }
    if(c.start && runtime?.connected===true && time(runtime.readAt,c.at)>=c.start &&
        c.at-runtime.readAt<=720000 && nat(runtime.revision)) {
      if(runtime.applied===true && runtime.revision===s.revision) { r.read=true;r.readAt=runtime.readAt; }
      else if(runtime.applied===false && runtime.revision!==s.revision) r.read=false;
    }
    const eligible=nat(s.eligible?.[key]) && s.eligible[key]<=counts[key]?s.eligible[key]:null;
    const damaged=nat(s.unreadable) && s.unreadable>0 && (eligible===null || eligible<counts[key]);
    if(s.ready!==true || !c.socialStable)describe(r,"unknown","当前接入状态待核对");
    else if(!counts[key] && s.revision>0)describe(r,"off","当前范围没有开启的成员");
    else if(runtime?.connected!==true || c.run?.live?.gateInstalled!==true)
      absent(r,"需接入相处手帐执行模块并核对读取回执。");
    else if(!counts[key])describe(r,"off","当前范围没有开启的成员");
    else describe(r,eligible===0?"blocked":damaged?"attention":r.read===true && eligible!==null?"ready":"waiting",
      counts[key]+" 位成员已开启"+(eligible===null?"":" · "+eligible+" 位可用"),
      damaged?"相处手帐有成员记录无法读取，已从可用人数中排除。":null,
      eligible===0?"可在相处手帐核对成员和群聊限制。":null,
      "只统计获授权范围内的成员。读取设置不代表参与了本轮回复。");
  }
}
function build(c,dir) {
  c.h=c.human?.params;
  c.sc=c.scene;
  c.sceneKeys=new Set(arr(c.sc?.available).map(v=>v?.key).filter(validGroup));
  c.heartbeats=new Map(arr(c.run?.heartbeat?.groups).filter(g=>validGroup(g?.key)).map(g=>[g.key,g]));
  c.labSelected=new Set(arr(c.lab?.settings?.groups).map(groupKey).filter(Boolean));
  c.labGroups=new Map(arr(c.lab?.groups).filter(g=>groupKey(g?.id)).map(g=>[groupKey(g.id),g]));
  c.labHits=labEvents(c,dir);
  general(c);
  heartbeat(c,null,dm);
  laboratory(c,null,dm);
  const groups=groupScopes(c);
  const voice=c.media?.params?.voice;
  c.voiceQuiet=quietVoice(voice?.quietHours,voice?.tz,c.at);
  const noGroups={scope:"groups",name:"群聊"};
  if(!groups.size) {
    scene(c,null,noGroups);heartbeat(c,null,noGroups);laboratory(c,null,noGroups);
  }
  for(const [key,scope] of groups) {
    const sceneState=scene(c,key,scope);
    heartbeat(c,key,scope,sceneState?.muted);
    laboratory(c,key,scope);
    voiceRules(c,key,scope);
  }
  independent(c);
  social(c);
  // Saved switches and available files cannot certify a running gateway.
  if(!c.start)for(const item of c.rows)if(item.state==="ready" || item.state==="waiting"){
    item.details=[];
    absent(item,"尚未确认本次网关运行，请核对网关连接。");
  }
  return {version:1,at:c.at,gatewayStartedAt:c.start,rows:c.rows,issues:c.issues};
}

async function optional(fn) {
  try { const data=await fn(); return obj(data)?data:null; }
  catch { return null; }
}
// Gateway uptime is rounded by procfs. Two wall-clock estimates can differ
// even within one process. Compare the kernel's exact start ticks instead.
function gatewayProbe(url,livePid,now,options) {
  const sample=createServiceSampler({...options,gatewayUrl:url,gatewayPid:livePid});
  return async()=>{
    const expected=livePid();
    const {gateway:g}=await sample(now(),true);
    if(!g || !g.startedAt || !nat(g.ticks) || (expected!=null && expected!==g.id) || livePid()!==expected)return null;
    return {pid:g.id,startedAt:g.startedAt,ticks:g.ticks};
  };
}
export function createSettingsHealth({routes,dir,stickerDir,gatewayStart,gatewayUrl,gatewayPid,procOptions,counters,social:readSocial,now=Date.now}) {
  const gateway=gatewayUrl && typeof gatewayPid==="function"?gatewayProbe(gatewayUrl,gatewayPid,now,procOptions):gatewayStart;
  async function collect() {
    const before=files(dir,stickerDir);
    const withMedia=!!stickerDir;
    const initial=await optional(gateway);
    const data={};
    const withSocial=typeof readSocial==="function";
    // All names are hard-coded. Use actual GET implementations (and their
    // existing shared session cache) without accepting client-provided paths.
    await Promise.all([
      ...Object.entries(inputs).map(async ([key,[name]])=>{
        data[key]=before[key]?.invalid ? null:await optional(()=>routes["GET /api/fun/"+name]());
      }),
      ...(withSocial?[optional(readSocial).then(v=>{data.social=v;})]:[]),
      ...(withMedia && !before.media?.invalid ? [optional(()=>routes["GET /api/stickers/params"]()).then(v=>{data.media=v;})]:[])
    ]);
    if(data.runtime && typeof counters==="function")data.events=await optional(()=>settingsActivity(counters()));
    const end=await optional(gateway);
    const after=files(dir,stickerDir), at=now(), issues=[], policy={};
    const same=initial && end && nat(end.pid) && end.pid>0 && initial.pid===end.pid &&
      time(end.startedAt,at) && time(initial.startedAt,at) &&
      (nat(initial.ticks) ? initial.ticks===end.ticks : initial.startedAt===end.startedAt);
    const start=same ? Math.max(initial.startedAt,end.startedAt):null;
    if(!start)issues.push("未能确认同一次网关运行，已隐藏运行回执。");
    for(const [key,[,filename,label]] of Object.entries(inputs)) {
      if(filename) {
        if(before[key]?.sig!==after[key]?.sig) {
          data[key]=null;
          issues.push(label+"在读取期间有修改，请重新核对。");
          continue;
        }
        policy[key]=status(data[key],key,after[key],at);
        if(!policy[key])data[key]=null;
      }
      if(!data[key])issues.push(label+"暂时无法读取。");
    }
    if(withMedia) {
      if(before.media?.sig!==after.media?.sig || after.media?.invalid)data.media=null;
      policy.media=status({stored:data.media?.params},"media",after.media,at);
      if(!policy.media)issues.push("群聊语音规则暂时无法读取。");
    }
    if(withSocial) {
      if(before.social?.sig!==after.social?.sig || after.social?.invalid ||
         before.socialGate?.sig!==after.socialGate?.sig || after.socialGate?.invalid)data.social=null;
      else if(data.social && (after.socialAck?.invalid || before.socialAck?.sig!==after.socialAck?.sig ||
          (after.socialAck?.sig==="none" && data.social.runtime?.connected===true))) {
        // A hot swap may retire or publish a receipt after the summary's read.
        // Recheck just the bounded config and receipt, never the full runtime.
        let runtime=null;
        if(start && !after.socialAck?.invalid && after.socialAck?.sig!=="none") {
          try {
            const {readSocialConfig,socialReceipt}=await import("./social-adapter.mjs");
            const latest=readSocialConfig(dir);
            if(latest.doc.revision===data.social.revision) {
              const receipt=socialReceipt(dir,latest,{pid:end.pid,startedAt:start},at);
              const final=files(dir,stickerDir);
              if(final.social?.sig===after.social?.sig && final.socialAck?.sig===after.socialAck?.sig &&
                 final.socialGate?.sig===after.socialGate?.sig)
                runtime=receipt;
            }
          } catch { /* An incomplete acknowledgement cannot confirm a read. */ }
        }
        data.social={...data.social,runtime};
        if(!runtime?.connected)issues.push("相处手帐读取回执有变化，请重新核对。");
      }
      if(!data.social)issues.push("成员设置暂时无法读取。");
      data.socialStable=!!(policy.human && policy.fun && policy.lab);
      data.socialStamp=time(after.social?.ms,at);
    }
    const run=data.runtime;
    // If a settings dependency changed, derived evidence cannot certify the
    // previous read. Preserve unrelated sections when just one reader failed.
    if(!policy.human) {
      data.lab=null;data.opinion=null;
    }
    return build({...data,run,withSocial,withMedia,policy,issues,rows:[],at,start},dir);
  }
  // Do not cache snapshots. In particular, a read requested after a save must
  // not join an earlier in-flight read for an older revision.
  return {view:collect};
}

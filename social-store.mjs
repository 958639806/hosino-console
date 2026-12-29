// Owner-side settings and a read-only view. This module never emits a QQ
// message, starts a model, writes an observation or projects private chats.
import {createHash,randomBytes} from "node:crypto";
import {socialSceneReader} from "./persona-evidence.mjs";
import {growthView,planGrowth,confirmGrowth} from "./social-growth.mjs";
import {
  blankSocialSettings,normalizedSettings,commitSocialConfig,readSocialConfig,
  readSocialLeaf,readSocialLedger,socialReceipt,
} from "./social-adapter.mjs";

const GROUP=/^group:[a-f0-9]{32}$/, HEX=/^[a-f0-9]{32}$/i, MEMBER=/^[a-f0-9]{64}$/;
const sha=s=>createHash("sha256").update(s).digest("hex");
const record=r=>r!==null && typeof r==="object" && !Array.isArray(r) && Object.getPrototypeOf(r)===Object.prototype;
const whole=n=>Number.isSafeInteger(n) && n>=0;
const timestamp=(v,t)=>whole(v) && v>0 && v<=t+2000;
const fresh=(v,t,gw)=>timestamp(v,t) && timestamp(gw?.startedAt,t) && v>=gw.startedAt && t-v<=12*60000;
const names=["relationship","preference","emotion"];
const exact=(x,keys)=>record(x) && Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));
const problem=(status,message)=>{throw Object.assign(new Error(message),{status,http:status});};
const label=(v,def)=>{
  if(typeof v!=="string")return def;
  const s=v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"").trim();
  return !s || /[a-f0-9]{32}|https?:\/\/|[\\/]/i.test(s)?def:Array.from(s).slice(0,48).join("");
};
const failRead=()=>problem(503,"相处手帐暂时读不到，原记录已保留。");
const conflict=()=>problem(409,"相处手帐已在别处修改，请重新读取。");
const invalid=()=>problem(400,"请核对群、成员和相处设置。");
function safely(f) {
  try{return f();}catch(e){
    if(e?.http)throw e;
    failRead();
  }
}
function memberOptions(aliases) {
  const map=new Map();
  if (record(aliases))for(const [raw,name]of Object.entries(aliases)) {
    if(HEX.test(raw))map.set(sha(raw.toUpperCase()),{name,id:raw.toUpperCase()});
  }
  return map;
}
function currentGroups(gate,rows,gw,at) {
  const m=new Map(),s=gate?.scenes;
  if(!Array.isArray(rows) || !whole(gw?.pid) || !gw.pid || !fresh(s?.scannedAt,at,gw) || s.version!==1 ||
    s.valid!==true || typeof s.exists!=="boolean" || !whole(s.updatedAt) || (s.exists ? !timestamp(s.updatedAt,at):s.updatedAt!==0) ||
    !Array.isArray(s.supportedGroups) || s.supportedGroups.length>500 ||
    s.supportedGroups.some(k=>typeof k!=="string" || !GROUP.test(k)))return null;
  const allowed=new Set(s.supportedGroups);
  for(const r of rows){
    if(!allowed.has(r?.key))continue;
    const group=r.key.slice(6).toUpperCase();
    if(!m.has(group))m.set(group,{group,name:label(r.name,"群聊 · "+group.slice(-4)),members:[]});
  }
  return m;
}
function optedOut(...maps) {
  const opted=new Set();
  for(const map of maps) {
    if(map==null)continue;
    if(!record(map))return null;
    for(const [id,flags] of Object.entries(map)){
      if(!HEX.test(id))continue;
      if(!Array.isArray(flags) || flags.length)opted.add(sha(id.toUpperCase()));
    }
  }
  return opted;
}
function upperReason(ctx,x,settings) {
  const {lab,h,f,excluded}=ctx;
  if(lab?.version!==1 || lab?.settings?.enabled!==true || !h || h.enabled!==true)
    return "先开启拟人化和实验室总开关。";
  if(!whole(lab.revision) || !record(lab.overrides) || !record(lab.settings.features) ||
    !Array.isArray(lab.settings.groups) || !lab.settings.groups.some(g=>typeof g==="string" && g.toUpperCase()===x.group))
    return "请先在拟人化实验室选择本群。";
  if(h.perGroup!=null && !record(h.perGroup))return "当前群设置无法核对。";
  const g=h.perGroup?.["group:"+x.group.toLowerCase()];
  if(g?.enabled===false)return "本群已暂停拟人化。";
  const override=lab.overrides[x.person];
  if(!excluded || excluded.has(x.alias) || override?.optOut===true)
    return "成员已退出相关互动，或当前授权无法核对。";
  if(["new","tech"].includes(override?.relationship))
    return "请先核对实验室里为这位成员指定的相处方式。";
  if(x.labEpoch!==(override?.epoch??0) || (override && (override.optOut!==false || !whole(override.epoch))))
    return "成员设置已变更，等待本群新的互动记录。";
  if(f?.jealousy?.otherBots?.some?.(v=>typeof v?.id==="string" && sha(v.id.toUpperCase())===x.alias))
    return "这位成员已标为机器人。";
  if(settings?.enabled) {
    const blocked=unavailable(ctx,x);
    for(const k of names)if(settings[k] && blocked[k])return blocked[k];
  }
  return "";
}
function unavailable(ctx,x) {
  const g=ctx.h?.perGroup?.["group:"+x.group.toLowerCase()],reasons={};
  for (const k of names) {
    const feature=ctx.lab?.settings?.features?.[k];
    if(feature?.enabled!==true || !whole(feature.probability) ||
       !feature.probability || feature.probability>100 ||
       (k==="relationship" && g?.favourTone===false) || (k==="emotion" && g?.mood===false)) {
      const which={relationship:"因人而异",preference:"记住口味",emotion:"情绪余波"}[k];
      reasons[k]="本群的「"+which+"」已关闭或概率为零，请先核对实验室。";
    }
  }
  return reasons;
}
function lookup(ctx,x) {
  const row=ctx.config.doc.members[x.person];
  if(!row || row.group!==x.group || row.labEpoch!==x.labEpoch)return null;
  return row;
}
function settingsFor(ctx,x) {
  const row=lookup(ctx,x);
  return row?normalizedSettings(row.settings):blankSocialSettings();
}
function scopeOf(x,row) {
  return {group:x.group,person:x.person,epoch:row?.epoch??0};
}
function loadState(dir,ctx,x) {
  if(!lookup(ctx,x))return null;
  return readSocialLedger(dir,x.person,ctx.config.doc,ctx.at);
}
function loadInputs(dir,gw,rows,at) {
  const config=readSocialConfig(dir);
  const runtime=socialReceipt(dir,config,gw,at);
  const gate=readSocialLeaf(dir,"gate-state.json",4*1024*1024);
  const groups=currentGroups(gate,rows,gw,at);
  const ctx={config,runtime,at,groups:groups||new Map(),ready:!!groups,
    reason:groups?"":"当前群授权尚未核实，稍后再读取。"};
  if(!groups?.size)return ctx;
  const scene=socialSceneReader(dir,gate.scenes,at,gw.startedAt);
  for(const g of groups.values())g.scene=scene("group:"+g.group.toLowerCase());
  const h=readSocialLeaf(dir,"humanlike.json");
  const f=readSocialLeaf(dir,"params.json");
  const lab=readSocialLeaf(dir,"conversation-lab.json");
  const observed=readSocialLeaf(dir,"conversation-observed.json");
  ctx.excluded=optedOut(h?.optOut,f?.optOut,gate?.selfOptOut);
  Object.assign(ctx,{h,f,lab});
  if(!observed)return ctx;
  if(observed.version!==1 || !record(observed.people) || Object.keys(observed.people).length>512)failRead();
  for(const [person,p]of Object.entries(observed.people)) {
    if(!MEMBER.test(person) || !record(p) || typeof p.group!=="string" || !HEX.test(p.group))continue;
    const group=p.group.toUpperCase();
    if(!groups.has(group) || typeof p.alias!=="string" || !MEMBER.test(p.alias) || !whole(p.epoch) ||
      !timestamp(p.at,at) || !["auto","new","friend","banter","tech"].includes(p.inferred))continue;
    const existing=config.doc.members[person];
    if(existing && existing.group!==group)continue;
    groups.get(group).members.push({group,person,labEpoch:p.epoch,alias:p.alias,at:p.at});
  }
  for(const g of groups.values())g.members.sort((a,b)=>b.at-a.at || a.person.localeCompare(b.person));
  return ctx;
}

function validateRequest(b) {
  const base=["revision","confirm","action","group","person"];
  if(!record(b) || !whole(b.revision) || b.confirm!==true || typeof b.group!=="string" ||
    !/^[A-F0-9]{32}$/.test(b.group) || typeof b.person!=="string" || !MEMBER.test(b.person) ||
    !["set","reset","clearMood","clearPreferences","forget","preview"].includes(b.action))invalid();
  if(b.action==="set" || b.action==="preview")base.push("settings");
  if(b.action==="preview") {
    base.push("event");
    if(!exact(b.event,["text"]) || typeof b.event.text!=="string" || !b.event.text.trim() ||
      b.event.text.length>160 || Array.from(b.event.text).length>80 ||
      /[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(b.event.text))invalid();
  }
  if(!exact(b,base))invalid();
  if(base.includes("settings")) {
    const out=normalizedSettings(b.settings);
    if(!out)invalid();
    return out;
  }
  return null;
}
function simulate(ctx,x,settings,ledger,example) {
  const scope=scopeOf(x,lookup(ctx,x)),now=ctx.at;
  const base={scope,settings,now,state:ledger?.state||null};
  const virtual=text=>({group:x.group,person:x.person,kind:"group",admitted:true,addressed:true,
    ordinary:true,ownText:true,quoted:false,guarded:false,stage:"before",id:randomBytes(16).toString("hex"),text});
  const plan=planGrowth({...base,event:virtual(example)});
  const result=plan.ticket?confirmGrowth({...base,ticket:plan.ticket}):plan;
  const valid=plan.reason!=="not_eligible" && settings.enabled;
  const hint=valid?planGrowth({...base,state:result.state,event:virtual("今天天气很好")}).hint:"";
  return {preview:true,view:result.view,hint,changed:!!result.changed,
    reason:!settings.enabled?"试演时请先打开这位成员的总开关。":
      !valid?"这句缺少可核对的本人普通发言条件，跳过学习。":
      result.changed?"已模拟一次确认，结果仅留在本次试演。":"这句话没有新增可学习的内容。"};
}
function changed(dir,ctx,x,action,settings) {
  const previous=ctx.config.doc,revision=previous.revision+1;
  const members={...previous.members};
  const prior=lookup(ctx,x);
  if(action==="forget")delete members[x.person];
  else {
    if(!prior && action!=="set")problem(409,"这位成员还没有可清理的记录。");
    const row=prior?{...prior,cleared:{...prior.cleared},settings:normalizedSettings(prior.settings)}:
      {group:x.group,labEpoch:x.labEpoch,epoch:randomBytes(6).readUIntBE(0,6)+1,
        cleared:{relationship:0,preference:0,emotion:0}};
    if(action==="set"){
      if(prior && prior.settings.emotionMinutes!==settings.emotionMinutes) {
        const mood=loadState(dir,ctx,x)?.state.mood;
        if(!mood) {
          row.cleared.emotion=revision;
          delete row.moodCap;
        } else {
          row.moodCap={revision,minutes:Math.min((mood.until-mood.at)/60000,settings.emotionMinutes)};
        }
      }
      row.settings=settings;
    }
    if(action==="reset")row.cleared.relationship=revision;
    if(action==="clearMood")row.cleared.emotion=revision;
    if(action==="clearPreferences"){
      row.cleared.preference=revision;row.settings.overrides=blankSocialSettings().overrides;
    }
    members[x.person]=row;
  }
  if(Object.keys(members).length>128)problem(409,"相处手帐已达到 128 人上限，请先忘记不再使用的记录。");
  return {version:1,revision,updatedAt:ctx.at,members};
}
export function createSocialStore({dir,gatewayStart,listGroups,aliases=()=>({}),now=Date.now}) {
  async function inputs(force=false) {
    const [gw,rows]=await Promise.all([
      Promise.resolve().then(()=>gatewayStart()).catch(()=>null),
      Promise.resolve().then(()=>listGroups(force)).catch(()=>null),
    ]);
    return {gw,rows};
  }
  function project(ctx,summary=false,audit=false) {
    const answer={version:1,revision:ctx.config.doc.revision,now:ctx.at,ready:ctx.ready,
      reason:ctx.reason,runtime:ctx.runtime};
    const counts={members:0,enabled:0,active:0,relationship:0,preference:0,emotion:0};
    const eligible={relationship:0,preference:0,emotion:0};
    const unsettled=new Set();
    const labels=summary?null:memberOptions(aliases());
    const groups=[];
    let unreadable=0;
    for(const g of ctx.groups.values()) {
      const members=[];
      for(const x of g.members) {
        const row=lookup(ctx,x),settings=settingsFor(ctx,x);
        const upper=upperReason(ctx,x),restrictions=upper?{}:unavailable(ctx,x);
        const reason=upper||(settings.enabled && names.map(k=>settings[k]&&restrictions[k]).find(Boolean))||"";
        let data=null,warning="";
        if(!reason && row && (!summary || settings.enabled)) {
          try {data=loadState(dir,ctx,x);}
          catch {warning="这位成员的原记录无法核对，已暂停显示。";unreadable++;}
        }
        const active=settings.enabled && !reason && !warning && ctx.runtime.applied && g.scene.state==="open";
        counts.members++;
        if(settings.enabled){
          counts.enabled++;
          if(active)counts.active++;
          for(const k of names)if(settings[k]) {
            counts[k]++;
            if(!reason && !warning){
              if(g.scene.state==="open")eligible[k]++;
              else if(g.scene.state==="pending")unsettled.add(k);
            }
          }
        }
        if(summary)continue;
        const alias=labels.get(x.alias);
        const matched=alias && sha(JSON.stringify(["default","agent:main:qqbot:group:"+x.group.toLowerCase(),alias.id]))===x.person;
        const options=reason || warning?blankSocialSettings():settings;
        const view=growthView({scope:scopeOf(x,row),state:data?.state||null,settings:options,now:ctx.at});
        members.push({...(audit?{auditEpoch:row?.epoch}:{}),person:x.person,name:label(matched?alias.name:null,"群友 · "+x.person.slice(-6)),seenAt:x.at,
          configured:!!ctx.config.doc.members[x.person],stale:!!ctx.config.doc.members[x.person] && !row,
          unavailable:restrictions,blocked:!!(upper||warning),
          reason:reason||warning,settings,view,active,
          recordedAt:data?.recordedAt||null});
      }
      if(!summary)groups.push({group:g.group,name:g.name,scene:g.scene,members});
    }
    for(const k of unsettled)eligible[k]=null;
    return summary?{...answer,counts,eligible,unreadable}:{...answer,groups};
  }
  async function read(summary) {
    const {gw,rows}=await inputs();
    return safely(()=>project(loadInputs(dir,gw,rows,now()),summary));
  }
  // For owner history only. Do not expose generation identifiers over HTTP.
  async function audit(force=false,accept=()=>true) {
    const {gw,rows}=await inputs(force);
    return safely(()=>{
      const ctx=loadInputs(dir,gw,rows,now());
      // Only inspect members referenced by a visible record.
      for(const g of ctx.groups.values()){
        g.members=g.members.filter(x=>{
          const row=lookup(ctx,x);
          return !!row&&accept(g.group,x.person,row.epoch);
        });
      }
      return project(ctx,false,true);
    });
  }
  async function change(body,guard=()=>{},committed) {
    const settings=validateRequest(body);
    const {group,person,revision,action}=body;
    const {gw,rows}=await inputs(true);
    guard();
    // No await from the final authorization/revision checks to atomic commit.
    return safely(()=>{
      const ctx=loadInputs(dir,gw,rows,now());
      if(!ctx.ready)problem(503,ctx.reason);
      if(revision!==ctx.config.doc.revision)conflict();
      const x=ctx.groups.get(group)?.members.find(m=>m.person===person);
      if(!x)problem(403,"只可处理本群已核实的成员。");
      const current=settingsFor(ctx,x);
      const reason=upperReason(ctx,x,settings||current);
      const pause=action==="set" && !settings.enabled && lookup(ctx,x) &&
        JSON.stringify({...current,enabled:false})===JSON.stringify(settings);
      if(reason && (action==="preview" || (action==="set" && !pause)))problem(403,reason);
      if(action==="preview")return simulate(ctx,x,settings,loadState(dir,ctx,x),body.event.text);
      const originalEpoch=ctx.config.doc.members[person]?.epoch;
      const next=changed(dir,ctx,x,action,settings);
      const saved=commitSocialConfig(dir,ctx.config,next,guard);
      if(!saved)conflict();
      const update=committed?.({kind:"social",key:group,person,epoch:next.members[person]?.epoch||originalEpoch,
        before:current,after:settings,revision:next.revision,stamp:ctx.at,remove:action!=="set"});
      ctx.config=saved;
      ctx.runtime=socialReceipt(dir,saved,gw,now());
      const reply=project(ctx);
      if(update)reply.change=update;
      return reply;
    });
  }
  return {view:()=>read(false),summary:()=>read(true),change,audit};
}

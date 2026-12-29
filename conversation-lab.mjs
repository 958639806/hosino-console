// Shared by the console and the 12.3 QQ gate. Only the console writes settings.
// The gate owns its observations. A reset changes an epoch, never a competing read/modify/write.
import fs from "node:fs";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { socialFacts, socialReasons } from "./conversation-social.mjs";
import { rpsFacts, rpsReasons } from "./conversation-rps.mjs";
export { planSocial } from "./conversation-social.mjs";
export { planRps } from "./conversation-rps.mjs";

export const LAB = "conversation-lab.json", OBS = "conversation-observed.json", LIFE = "conversation-nook.json";
export const MARK = "HOSINO-QQ-CONVERSATION v2";
const original = { recall:[35,120], selective:[70,0], interrupt:[100,0], emotion:[70,5],
  relationship:[70,10], nook:[25,60], style:[100,0], closing:[100,0] };
const additions = { nickname:[100,20], preference:[80,15], reunion:[85,1440], story:[95,0],
  listen:[100,0], boundary:[100,0], audience:[55,5], rps:[100,0] };
const presets = { ...original, ...additions };
export const keys = Object.keys(presets);
const extraReasons = new Set([...socialReasons,...rpsReasons,"明确要求停止调侃","本人允许重新开玩笑","尊重之前的玩笑边界",
  "旁观群友分享喜讯","旁观群友互相约定","旁观群友间的玩笑","识别对话对象"]);
const roles = ["auto","new","friend","banter","tech"];
const safeReason = /^(?:日常闲聊|群友之间的闲聊|对方准备结束聊天|私聊道别已送达，短应声收尾|道别后的简短应声|同一人刚刚改口，接最新一句|主人紧接着改口，合并两句闲聊|主人追加更正，接最新一句|再次聊到(?:音乐|游戏|影视|阅读|咖啡|美食|植物|出游|运动|小动物)|小窝(?:正在休息|摸头|投喂|读书|陪玩|醒来|夜深)|刚收到夸奖|之前被轻轻调侃|对方刚提到疲惫|尊重称呼和玩笑边界|手动选择相处方式|多日自然交流|还在熟悉)$/u;
const record = x => x && typeof x === "object" && !Array.isArray(x);
const hex = /^[a-f0-9]{32}$/i;
const idOK = s => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
const error = (http, message) => Object.assign(new Error(message), { http });
export const hash = value => createHash("sha256").update(value).digest("hex");
export function defaults() {
  return { enabled:false, private:false, groups:[], emotionMinutes:30, interruptMs:650, closingMinutes:15,
    features:Object.fromEntries(keys.map(k => [k,{ enabled:true, probability:presets[k][0], cooldownMin:presets[k][1] }])) };
}
export const privateEnabled = h => h?.c2c?.enabled === true || h?.applyToPrivate?.enabled === true;
function requireValue(ok, name) {
  if (!ok) throw error(400,"请检查拟人化设置中的「" + name + "」");
}
function int(x,lo,hi,name) {
  requireValue(Number.isSafeInteger(x) && x >= lo && x <= hi,name);
  return x;
}
function flag(x,name) { requireValue(typeof x==="boolean",name); return x; }
function exact(o,allowed,name) {
  requireValue(record(o) && Object.keys(o).length===allowed.length && allowed.every(k=>Object.hasOwn(o,k)),name);
}
export function settingsOf(input) {
  const out = defaults();
  exact(input,Object.keys(out),"设置");
  out.enabled = flag(input.enabled,"总开关");
  out.private = flag(input.private,"主人私聊");
  requireValue(Array.isArray(input.groups) && input.groups.length <= 100 && input.groups.every(s=>typeof s==="string" && hex.test(s)),"群聊范围");
  out.groups = [...new Set(input.groups.map(g=>g.toUpperCase()))];
  out.emotionMinutes = int(input.emotionMinutes,5,1440,"情绪持续");
  out.interruptMs = int(input.interruptMs,200,2500,"等补充消息");
  out.closingMinutes = int(input.closingMinutes,1,120,"收尾窗口");
  exact(input.features,keys,"聊天行为");
  for (const k of keys) {
    const v=input.features[k];
    exact(v,["enabled","probability","cooldownMin"],"行为参数");
    out.features[k]={enabled:flag(v.enabled,"行为开关"),probability:int(v.probability,0,100,"触发概率"),cooldownMin:int(v.cooldownMin,0,1440,"冷却时间")};
  }
  return out;
}
export function readFile(file, absent) {
  try {
    const st=fs.lstatSync(file);
    if (!st.isFile() || st.size>2*1024*1024) throw Error();
    const data=JSON.parse(fs.readFileSync(file,"utf8"));
    if (!record(data)) throw Error();
    return data;
  } catch(e) {
    if (e.code==="ENOENT") return absent;
    throw error(503,"聊天设置或记录暂时无法读取，已保留原文件");
  }
}
export function writeFile(file,value) {
  const temp=file+"."+randomUUID()+".tmp";
  try {
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    fs.writeFileSync(temp,JSON.stringify(value),{flag:"wx",mode:0o600});
    fs.renameSync(temp,file);
  } catch {
    try { fs.unlinkSync(temp); } catch {}
    throw error(503,"聊天设置保存失败，请检查目录权限");
  }
}
export function readConfig(dir) {
  const c=readFile(path.join(dir,LAB),null);
  if (!c) return {version:1,revision:0,settings:defaults(),overrides:{},lifeEpoch:0};
  try {
    if (c.version!==1 || !record(c.overrides) || !Number.isSafeInteger(c.revision) || c.revision<1 ||
      !Number.isSafeInteger(c.lifeEpoch) || c.lifeEpoch<0 || Object.keys(c.overrides).length>1024) throw Error();
    // A complete v1 configuration keeps its old behavior. Do not silently opt existing groups into new features.
    const old=c.settings?.features;
    if (record(old) && Object.keys(old).length===Object.keys(original).length && Object.keys(original).every(k=>Object.hasOwn(old,k))) {
      const fresh=defaults().features;
      for (const key of Object.keys(additions)) old[key]={...fresh[key],enabled:false};
    }
    c.settings=settingsOf(c.settings);
    for (const [id,p] of Object.entries(c.overrides)) {
      if (!idOK(id) || !roles.includes(p.relationship) || typeof p.optOut!=="boolean" ||
          !Number.isInteger(p.epoch) || p.epoch<0 || p.epoch>c.revision) throw Error();
    }
    return c;
  } catch { throw error(503,"拟人化实验室配置损坏，已保留原文件"); }
}
export const lifeAllowed = s => s.enabled && s.private && s.features.nook.enabled && s.features.nook.probability>0;
export function blankObservations() { return {version:1,at:null,people:{},recent:[]}; }
export function observations(dir) {
  const s=readFile(path.join(dir,OBS),blankObservations());
  if (s.version!==1 || !record(s.people) || !Array.isArray(s.recent) || Object.keys(s.people).length>512 ||
    Object.entries(s.people).some(([id,p])=>!idOK(id) || !record(p) || !Number.isSafeInteger(p.at) ||
      (p.group!==null && !(typeof p.group==="string" && hex.test(p.group))) || !Number.isInteger(p.epoch) ||
      !idOK(p.alias) || !roles.includes(p.inferred))) throw error(503,"聊天行为记录格式异常，已保留原文件");
  return s;
}
// Match only confirmed owner observations. A private profile is produced exclusively for
// the owner on the gateway's main session. A group alias, display name or latest timestamp
// is never sufficient evidence of a private identity.
const controlledKeys = [
  ["emotion", "mood"], ["recall", "followup"], ["story", "followup"],
  ["relationship", "favourTone"], ["nook", "lifeDay"], ["opinion", "opinion"],
];
function blockedKeys(control, excluded = new Set()) {
  return controlledKeys.filter(([, legacy])=>control?.[legacy]===false || excluded.has(legacy)).map(([key])=>key);
}
function optionalState(dir, file) {
  try { return readFile(path.join(dir,file),{}); } catch { return null; }
}
export function privateScopeStatus(dir,h,config=readConfig(dir),seen) {
  const control=h?.perGroup?.["private:owner"];
  const status={ privateBlocked:control?.enabled===false, privateOptOut:null,
    privateBlockedFeatures:blockedKeys(control) };
  if (!seen) { try { seen=observations(dir); } catch { return status; } }
  const profiles=Object.entries(seen.people).filter(([,p])=>p.group===null);
  if (!profiles.length) return status;
  const choices=new Set(profiles.map(([id])=>config.overrides?.[id]?.optOut===true));
  const aliases=new Set(profiles.map(([,p])=>p.alias));
  if (aliases.size!==1) return status;
  if (choices.size===1 && choices.has(true)) status.privateOptOut=true;
  const fun=optionalState(dir,"params.json"), state=optionalState(dir,"gate-state.json");
  const alias=profiles[0][1].alias, excluded=new Set();
  const matches=key=>hex.test(key) && hash(key.toUpperCase())===alias;
  for (const [map,kind] of [[h?.optOut,"hl"],[fun?.optOut,"fun"],[state?.selfOptOut,"self"]]) {
    for (const [id,flags] of Object.entries(map||{})) {
      if (!Array.isArray(flags) || !matches(id)) continue;
      // The gateway checks lowercase keys only for legacy full opt-outs.
      const canonical=id===id.toUpperCase();
      if (kind==="self") {
        if (!canonical) continue;
        if (flags.includes("hl:all") || flags.includes("fun:all")) status.privateOptOut=true;
        for (const tag of flags) if (typeof tag==="string" && tag.startsWith("hl:")) excluded.add(tag.slice(3));
      } else {
        if ((canonical || id===id.toLowerCase()) && flags.includes("all")) status.privateOptOut=true;
        if (canonical && kind==="hl") for (const tag of flags) excluded.add(tag);
      }
    }
  }
  if (Array.isArray(fun?.jealousy?.otherBots) && fun.jealousy.otherBots.some(b=>typeof b?.id==="string" && matches(b.id))) status.privateBlocked=true;
  if (choices.size===1 && fun && state && status.privateOptOut===null) status.privateOptOut=false;
  status.privateBlockedFeatures=blockedKeys(control,excluded);
  return status;
}

export function gateInstalled(configFile,defaultGate) {
  try {
    const p=JSON.parse(fs.readFileSync(configFile,"utf8"))?.plugins?.load?.paths;
    const explicit=Array.isArray(p) && p.find(v=>typeof v==="string" && path.isAbsolute(v) && path.basename(v)==="qq-group-followup-gate");
    const dir=explicit || defaultGate;
    return ["conversation-runtime.mjs","conversation-policy.mjs","conversation-lab.mjs","conversation-rps.mjs","conversation-social.mjs","conversation-etiquette.mjs"].every(f=>fs.statSync(path.join(dir,f)).isFile()) &&
      fs.readFileSync(path.join(dir,"index.js"),"utf8").includes(MARK);
  } catch { return false; }
}
export function createConversationLab({dir,humanlike,aliases=()=>({}),groups=()=>[],installed=()=>false,now=Date.now}) {
  const configPath=path.join(dir,LAB);
  function project(c,o) {
    const h=humanlike(), names=new Map(), peopleNames=new Map();
    const add=(id,label)=>{
      const k=String(id).toUpperCase();
      if (hex.test(k)) names.set(k,String(label || names.get(k) || "群聊 · "+k.slice(-6)).slice(0,70));
    };
    for (const g of c.settings.groups) add(g);
    for (const p of Object.values(o.people)) if(p.group) add(p.group);
    for (const {id,name} of groups()) add(id,name);
    for (const [key,v] of Object.entries(aliases() || {})) {
      if (typeof v!=="string" || !v.trim()) continue;
      const match=/(?:^|:)group:([0-9a-f]{32})$/i.exec(key);
      if (match) add(match[1],v);
      else if (hex.test(key)) {
        if (names.has(key.toUpperCase())) add(key,v);
        peopleNames.set(hash(key.toUpperCase()),v.slice(0,48));
      }
    }
    const scope=g=>g ? names.get(g.toUpperCase()) || "群聊" : "主人私聊";
    const at=now();
    const people=Object.entries(o.people).map(([id,p])=>{
      const custom=c.overrides[id], reset=custom && p.epoch!==custom.epoch;
      const facts=reset || custom?.optOut ? {} : {
        ...socialFacts(p.state?.social || {},at), ...rpsFacts(p.rps || {},at),
        ...(p.state?.boundary===true ? {boundary:true} : {}),
      };
      return {id,at:p.at,scope:scope(p.group),name:p.group ? peopleNames.get(p.alias) || "群友 · "+id.slice(-6) : "主人",
        ...(Object.keys(facts).length ? {facts} : {}),
        inferred:reset ? "new" : p.inferred,relationship:custom?.relationship || "auto",optOut:custom?.optOut===true};
    }).sort((a,b)=>b.at-a.at);
    const recent=o.recent.filter(r=>keys.includes(r?.key) && idOK(r.id) && o.people[r.id] &&
      r.epoch===o.people[r.id].epoch && !c.overrides[r.id]?.optOut && r.epoch===(c.overrides[r.id]?.epoch || 0) &&
      Number.isSafeInteger(r.at) && typeof r.reason==="string" && (safeReason.test(r.reason) || extraReasons.has(r.reason)))
      .slice(0,32).map(r=>({at:r.at,key:r.key,scope:scope(o.people[r.id].group),reason:r.reason.slice(0,64)}));
    return {revision:c.revision,settings:c.settings,groups:[...names].map(([id,name])=>{
      const control=h?.perGroup?.["group:"+id.toLowerCase()];
      return {id,name,blocked:control?.enabled===false,blockedFeatures:blockedKeys(control)};
    }),people,recent,
      status:{installed:installed(),observedAt:Number.isSafeInteger(o.at)?o.at:null,humanlike:h?.enabled===true,
        privateEnabled:privateEnabled(h),...privateScopeStatus(dir,h,c,o)}};
  }
  function change(body,person=false,committed) {
    if (!record(body) || body.confirm!==true) throw error(400,"需要确认后再保存");
    const c=readConfig(dir);
    if (body.revision!==c.revision) throw error(409,"设置已变化，请刷新后再保存");
    const seen=observations(dir);
    const before=c.settings;
    c.revision++;
    if (person) {
      const {id,action}=body;
      requireValue(idOK(id) && !!seen.people[id],"相处记录");
      const current=c.overrides[id] || {relationship:"auto",optOut:false,epoch:0};
      if (action==="reset") c.overrides[id]={relationship:"auto",optOut:current.optOut,epoch:c.revision};
      else {
        requireValue(action==="set" && roles.includes(body.relationship) && typeof body.optOut==="boolean","相处方式");
        c.overrides[id]={relationship:body.relationship,optOut:body.optOut,epoch:body.optOut!==current.optOut ? c.revision : current.epoch};
      }
      if (Object.keys(c.overrides).length>1024) throw error(409,"相处设置已达到上限，未覆盖已有记录");
    } else {
      const settings=settingsOf(body.settings);
      if (lifeAllowed(c.settings)!==lifeAllowed(settings)) c.lifeEpoch=c.revision;
      c.settings=settings;
    }
    const result=project(c,seen);
    writeFile(configPath,c);
    if(!person && committed)result.change=committed({kind:"lab",before,after:c.settings,revision:c.revision,stamp:now()});
    return result;
  }
  // The gateway receives a tiny allowlist of facts. It never opens the diary file.
  function noteNook(action,snap) {
    if (!["visit","sleep","wake","play","read","feed","pet"].includes(action)) return;
    try {
      const c=readConfig(dir);
      if (!lifeAllowed(c.settings)) return;
      const h=humanlike(); if (h?.enabled!==true || !privateEnabled(h)) return;
      const file=path.join(dir,LIFE), old=readFile(file,null);
      const at=now();
      if (action==="visit" && old?.epoch===c.lifeEpoch && old.at>at-15*60000) return;
      writeFile(file,{epoch:c.lifeEpoch,at,sleeping:snap.sleeping===true,period:snap.period,moodId:snap.mood.id,last:action==="visit"?null:action});
    } catch { /* A companion hint must never break the owner's room write. */ }
  }
  return {view:()=>project(readConfig(dir),observations(dir)),save:(b,committed)=>change(b,false,committed),person:b=>change(b,true),noteNook};
}

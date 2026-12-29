import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { receipt } from "./heartbeat-facts.mjs";

const GROUP = /^group:[a-f0-9]{32}$/;
const MODES = new Set(["normal","friends","mention"]);
const QUIET = new Set([null,0,30,60,120,480]);
const FILE = "group-scenes.json";
const MINUTE = 60000;
const DEFAULT = Object.freeze({mode:"normal",night:false,quietUntil:0});
const knownReasons = new Set(("disabled group_disabled paused tech_mode scene_mention quiet_hours no_activity not_idle cooldown daily_cap probability_zero probability_miss backoff runtime_unavailable pending aborted rejected failed completed silent delivered unconfirmed config_changed busy target_unavailable interval off circuit unanswered tech console_active typing never_talked recent_talk scanning timeout").split(" "));
const record=x=>x!=null && typeof x==="object" && !Array.isArray(x);
const only=(x,keys)=>record(x) && Object.keys(x).every(k=>keys.includes(k));
const stamp=(x,t)=>Number.isSafeInteger(x) && x>0 && x<=t+2000 ? x:null;
const fail=(status,message)=>{throw Object.assign(new Error(message),{http:status});};
const bool=x=>typeof x==="boolean"?x:null;
const revision=data=>createHash("sha256").update(data ?? "absent/v1").digest("hex");
const equal=(a,b)=>a.mode===b.mode && a.night===b.night && a.quietUntil===b.quietUntil;

function readLeaf(dir,name,limit) {
  let fd;
  try {
    if(!fs.lstatSync(dir).isDirectory())throw Error("not a direct directory");
    const filename=path.join(dir,name);
    const lst=fs.lstatSync(filename);
    if (!lst.isFile() || lst.nlink!==1 || lst.size>limit) throw Error();
    fd=fs.openSync(filename,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW||0));
    const st=fs.fstatSync(fd);
    if (st.ino!==lst.ino || st.dev!==lst.dev || st.size>limit || !st.isFile()) throw Error();
    const bytes=fs.readFileSync(fd);
    if(bytes.length>limit)throw Error();
    return bytes;
  } catch(e) {
    if(e.code==="ENOENT")return null;
    throw e;
  } finally {if(fd!=null)fs.closeSync(fd);}
}
function state(dir,name){
  try {
    const doc=JSON.parse(readLeaf(dir,name,4*1024*1024));
    return record(doc)?doc:null;
  } catch { return null; }
}
function validPrefs(doc){
  return only(doc,["version","updatedAt","groups"]) && doc.version===1 &&
    Number.isSafeInteger(doc.updatedAt) && doc.updatedAt>0 &&
    record(doc.groups) && Object.keys(doc.groups).length<=500 &&
    Object.entries(doc.groups).every(([key,v])=>GROUP.test(key) &&
      only(v,["mode","night","quietUntil"]) && MODES.has(v.mode) &&
      typeof v.night==="boolean" && Number.isSafeInteger(v.quietUntil) &&
      v.quietUntil>=0 && v.quietUntil<8.64e15);
}
function preferences(dir){
  try{
    const data=readLeaf(dir,FILE,65536);
    if(data===null)return {version:1,updatedAt:0,groups:{},revision:revision(null)};
    const doc=JSON.parse(data);
    if(validPrefs(doc))return {...doc,revision:revision(data)};
  }catch{}
  fail(503,"群场景设置读不到或版本不兼容，已保留原文件。");
}
function replaceOne(dir,expected,doc){
  if(!validPrefs(doc))fail(400,"群场景设置无效。");
  const file=path.join(dir,FILE),tmp=path.join(dir,".group-scenes-"+randomBytes(12).toString("hex"));
  const next=JSON.stringify(doc)+"\n";
  if(Buffer.byteLength(next)>65536)fail(400,"群场景配置超过网关容量，原设置已保留。");
  let fd,created=false;
  try{
    fd=fs.openSync(tmp,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_WRONLY,0o600);
    created=true;
    fs.writeFileSync(fd,next);
    fs.fsyncSync(fd); fs.closeSync(fd); fd=null;
    if(preferences(dir).revision!==expected)fail(409,"群场景已在别处修改，请重新核对。");
    fs.renameSync(tmp,file); created=false;
    if(process.platform==="linux"){
      fd=fs.openSync(dir,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);
      fs.fsyncSync(fd);
    }
  }catch(e){
    if(e.http)throw e;
    fail(503,"群场景写入未确认，请重新读取后再试。");
  }finally{
    if(fd!=null)fs.closeSync(fd);
    if(created)try{fs.unlinkSync(tmp);}catch{}
  }
  const saved=preferences(dir);
  if(saved.revision!==revision(next))fail(409,"保存期间群场景又发生了变化，请重新核对。");
  return saved;
}

function isFresh(scan,t,start,ttl=12*MINUTE){
  return !!scan && !!start && scan>=start && t-scan<=ttl;
}
function observeScene(sc,prefs,t,start){
  const observedAt=sc?.version===1 ? stamp(sc.scannedAt,t):null;
  const fresh=isFresh(observedAt,t,start);
  // An installed file is not proof of a running reader. Require a current-process scan.
  const valid=fresh && sc.valid===true && typeof sc.exists==="boolean" &&
    Array.isArray(sc.supportedGroups) && sc.supportedGroups.length<=500 &&
    sc.supportedGroups.every(k=>typeof k==="string" && GROUP.test(k)) &&
    Number.isSafeInteger(sc.updatedAt) && sc.updatedAt>=0 && (sc.exists ? sc.updatedAt>0 : sc.updatedAt===0);
  const applied=valid && prefs ? sc.exists===(prefs.updatedAt>0) && sc.updatedAt===prefs.updatedAt && observedAt>=prefs.updatedAt : null;
  return {ready:!!valid,observedAt,applied,reason:!start||!observedAt?"not_ready":!fresh?"stale":!valid?"invalid":applied?"ready":"pending"};
}
// The social observer has its own acknowledgement. It only uses settings
// in normal / friends mode. Reconcile the independent, current scene scan.
export function socialSceneReader(dir,scan,t,startedAt) {
  const pending=()=>({state:"pending",until:0});
  try{
    const prefs=preferences(dir);
    const checked=observeScene(scan,prefs,t,stamp(startedAt,t));
    if(checked.applied!==true)return pending;
    const allowed=new Set(scan.supportedGroups);
    const hour=3600000, day=24*hour;
    const elapsed=(t+8*hour)%day;
    const night=elapsed<8*hour||elapsed>=23*hour;
    const shift=(elapsed<8*hour?8:elapsed<23*hour?23:32)*hour-elapsed;
    return key=>{
      if(!allowed.has(key))return pending();
      const row=prefs.groups[key]||DEFAULT;
      const state=row.mode==="mention"?"mention":row.quietUntil>t?"quiet":row.night&&night?"night":"open";
      // Never assume that crossing a time boundary authorized a later call.
      const until=Math.min(checked.observedAt+12*60000+1,
        state==="quiet"?row.quietUntil:row.night&&state!=="mention"?t+shift:Infinity);
      return {state,until};
    };
  }catch{return pending}
}
function sample(hb,legacy,t,start,minutes){
  const row=hb?.version===1?hb:{};
  const scannedAt=stamp(row.scannedAt,t), checkedAt=stamp(row.checkedAt,t);
  const clockValid=!checkedAt || (scannedAt && checkedAt<=scannedAt+2000);
  const ttl=Math.max(12,minutes+6)*MINUTE;
  const fresh=!!clockValid && isFresh(scannedAt,t,start,ttl);
  const available=fresh?bool(row.available):null;
  const reason=knownReasons.has(row.reason)?row.reason:"unknown";
  // Old outcomes may be informative but never pass them off as a fresh receipt.
  const current=!!(fresh && isFresh(checkedAt,t,start,ttl) && available===true &&
    !["runtime_unavailable","disabled","group_disabled"].includes(reason));
  const executed=current?bool(row.executed):null;
  const hinted=current?bool(row.hinted):null;
  // The label alone cannot confirm delivery. Contradictory outcomes stay unknown.
  const sent=current?receipt(row):null;
  return {scannedAt,checkedAt:clockValid?checkedAt:null,legacyCheckAt:stamp(legacy,t),fresh,current,
    available,reason:fresh?(current || available===false || ["disabled","group_disabled"].includes(reason)?reason:"scanning"):scannedAt?"stale":"unknown",executed,hinted,sent,
    platformAttempted:current?bool(row.platformAttempted):null};
}
function groupList(rows){
  const names=new Map();
  for(const row of rows||[]){
    const key=row?.key;
    if(typeof key!=="string" || !GROUP.test(key) || names.has(key))continue;
    const name=String(row.name||"").replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"").trim();
    names.set(key,name && !/[a-f0-9]{32}/i.test(name)?name.slice(0,80):"群聊 · "+key.slice(-4));
  }
  return [...names].map(([key,name])=>({key,name}));
}

export function createPersonaEvidence({dir,gatewayStart,listGroups,now=Date.now}) {
  async function inputs(force=false){
    // An uncached session listing can reconnect to a newer gateway. Check
    // the process after that lookup before authorizing a preference change.
    const sessions=Promise.resolve().then(()=>listGroups(force)).catch(()=>null);
    const processInfo=force ? sessions.then(()=>gatewayStart()) : Promise.resolve().then(gatewayStart);
    const [proc,rows]=await Promise.all([processInfo.catch(()=>null),sessions]);
    if(force&&!Array.isArray(rows))fail(503,"当前群列表无法核对，未更改群场景。");
    const t=now(), start=stamp(proc?.startedAt,t);
    return {t,start,available:groupList(rows),gate:state(dir,"gate-state.json")};
  }
  function view(x,prefs){
    const {t,start,gate}=x;
    const status=observeScene(gate?.scenes,prefs,t,start);
    const allowed=status.ready ? new Set(gate.scenes.supportedGroups):null;
    const available=allowed ? x.available.filter(g=>allowed.has(g.key)) : x.available;
    const groups={};
    for(const {key} of available)if(prefs.groups[key])groups[key]=prefs.groups[key];
    return {...prefs,groups,available,now:t,...status};
  }
  async function scenes(force=false){
    const x=await inputs(force);
    return view(x,preferences(dir));
  }
  async function save(b,assertCurrent=()=>{},committed){
    if(!only(b,["confirm","revision","key","mode","night","quietMinutes"]) ||
       b.confirm!==true || typeof b.key!=="string" || !GROUP.test(b.key) ||
       typeof b.revision!=="string" || !/^[0-9a-f]{64}$/.test(b.revision) ||
       !MODES.has(b.mode) || typeof b.night!=="boolean" || !QUIET.has(b.quietMinutes))
      fail(400,"请确认群聊、场景和安静时长。");
    const x=await inputs(true);
    assertCurrent();
    // No await between the final revision check and atomic replacement.
    const old=preferences(dir), before=view(x,old);
    if(!before.available.some(g=>g.key===b.key))fail(400,"请选当前 QQ 群聊。");
    if(old.revision!==b.revision)fail(409,"群场景已在别处修改，请重新核对。");
    if(!before.ready || !stamp(old.updatedAt||x.t,x.t))
      fail(503,"没有读到当前网关的有效场景状态，未修改设置。");
    const previous=old.groups[b.key]||DEFAULT;
    const quietUntil=b.quietMinutes===null ? previous.quietUntil : b.quietMinutes===0 ? 0 : x.t+b.quietMinutes*MINUTE;
    const row={mode:b.mode,night:b.night,quietUntil};
    if(equal(previous,row))return {...before,ok:true,changed:false};
    const groups={...old.groups,[b.key]:row};
    if(equal(row,DEFAULT))delete groups[b.key];
    const saved=replaceOne(dir,old.revision,{version:1,updatedAt:Math.max(x.t,old.updatedAt+1),groups});
    const change=committed?.({kind:"scene",key:b.key,before:previous,after:row,revision:saved.revision,stamp:x.t});
    return {...view(x,saved),ok:true,changed:true,...(change?{change}:{})};
  }
  async function runtime(base,h){
    const x=await inputs();
    const {gate,available,t,start}=x;
    const direct=base?.c2c?.ownerConfigured===true ? state(dir,"c2c-state.json") : null;
    const scopeState=gate?.scenes;
    const signedScope=observeScene(scopeState,null,t,start).ready ? new Set(scopeState.supportedGroups) : null;
    const today=new Date(t+8*3600000).toISOString().slice(0,10);
    const groups=available.map(({key,name})=>{
      const g=gate?.groups?.[key], pg=h?.perGroup?.[key];
      const inScope=signedScope?.has(key)??null;
      const enabled=h?.enabled===true && h?.proactive?.mode==="heartbeat" && pg?.enabled!==false && pg?.proactive!==false;
      const recent=sample(g?.hbStatus,g?.hbCheckAt,t,start,Number(h?.proactive?.heartbeatIntervalMin)||60);
      if (inScope!==true)Object.assign(recent,{available:null,reason:inScope===false?"outside":"unknown",fresh:false,current:false,executed:null,hinted:null,sent:null,platformAttempted:null});
      return {key,name,enabled,inScope,...recent,retryHold:inScope===true && g?.hbUnknownDay===today};
    });
    const active=groups.filter(g=>g.enabled && g.inScope===true);
    const supported=active.length && active.every(g=>g.available===true)?true:
      active.length && active.every(g=>g.available===false)?false:null;
    const privateStatus=sample(direct?.pro?.hbStatus,null,t,start,Number(h?.c2cProactive?.checkEveryMin)||30);
    privateStatus.retryHold=direct?.pro?.hbUnknownDay===today;
    const current=groups.some(g=>g.fresh);
    const pro=base?.c2c?.proactive, pc=base?.c2c?.features?.c2cProactive;
    const settingsAt=stamp(h?.updatedAt,t);
    const newCheck=privateStatus.current && (!settingsAt || privateStatus.checkedAt>=settingsAt);
    if(pro && (!newCheck || privateStatus.retryHold))pro.nextCheckAt=null;
    if(pc && pc.detail?.startsWith("上次检查") && !newCheck)pc.detail="等待本次运行和保存设置后的私聊检查";
    if(pc && privateStatus.retryHold && h?.enabled && h?.c2c?.enabled && h?.c2cProactive?.enabled &&
       base.c2c.optedOut===false && pro?.exitKnown===true && pro.optedOut===false && !pro.paused && !pro.circuit?.open) {
      pc.status="blocked";pc.text="今天暂停";pc.detail="上次送达未确认，今天不再自动尝试。";
    }
    return {...base,heartbeat:{version:1,now:t,settingsAt,available:supported,
      reason:supported===false?"runtime_unavailable":supported===true?"ready":!current?"unknown":"mixed",
      groups,private:privateStatus}};
  }
  return {scenes,save,runtime};
}

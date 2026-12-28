// Shared by the read-only control projection and the opt-in QQ gateway observer.
// Browser: configuration only. Gateway: receipt and per-scope ledgers only.
import fs from "node:fs";
import path from "node:path";
import {createHash, randomBytes} from "node:crypto";
import {cleanGrowth, planGrowth, confirmGrowth, validGrowthTicket} from "./social-growth.mjs";

const io=fs.promises;
const CONFIG="social-config.json", ACK="social-ack.json", LEDGERS="social-growth-v1";
const MAX_MEMBERS=128, MAX_CONFIG=65536, MAX_LEDGER=8192, FRESH=12*60000;
const NO_FOLLOW=fs.constants.O_NOFOLLOW || 0;
const OPEN=fs.constants.O_RDONLY|NO_FOLLOW|(fs.constants.O_NONBLOCK||0);
const CREATE=fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_WRONLY|NO_FOLLOW;
const SHA=s=>createHash("sha256").update(s).digest("hex");
const validInt=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n) && n>=min && n<=max;
const groupId=g=>typeof g==="string" && /^[0-9A-F]{32}$/.test(g);
const personId=id=>typeof id==="string" && /^[0-9a-f]{64}$/.test(id);
const record=r=>r!==null && typeof r==="object" && !Array.isArray(r) && Object.getPrototypeOf(r)===Object.prototype;
const exact=(r,keys)=>record(r) && Object.keys(r).length===keys.length && keys.every(k=>Object.hasOwn(r,k));
const SWITCHES=["relationship","preference","emotion"];
const flags=["enabled",...SWITCHES];
const lengthValues=["auto","brief","detail"], choices=["auto","allow","avoid"];
const clock=t=>validInt(t,1,8640000000000000);
const check=q=>{if(!q)throw new Error("invalid social data");};
export const blankSocialSettings=()=>({
  enabled:false,relationship:false,preference:false,emotion:false,emotionMinutes:30,
  overrides:{length:"auto",banter:"auto",followup:"auto"},
});
export function normalizedSettings(x) {
  if (!exact(x,[...flags,"emotionMinutes","overrides"]) ||
      !flags.every(k=>typeof x[k]==="boolean") || (x.enabled && !SWITCHES.some(k=>x[k])) ||
      !validInt(x.emotionMinutes,5,120) || !exact(x.overrides,["length","banter","followup"]) ||
      !lengthValues.includes(x.overrides.length) || !choices.includes(x.overrides.banter) ||
      !choices.includes(x.overrides.followup)) return null;
  const {length,banter,followup}=x.overrides;
  return {enabled:x.enabled,relationship:x.relationship,preference:x.preference,emotion:x.emotion,
    emotionMinutes:x.emotionMinutes,overrides:{length,banter,followup}};
}

function configuration(data) {
  if(data===null) return {version:1,revision:0,updatedAt:0,members:{}};
  const config=JSON.parse(data);
  check(exact(config,["version","revision","updatedAt","members"]) && config.version===1 &&
    validInt(config.revision,1) && clock(config.updatedAt) && record(config.members) &&
    Object.keys(config.members).length<=MAX_MEMBERS);
  for (const [id,row] of Object.entries(config.members)) {
    const keys=["group","epoch","labEpoch","cleared","settings"];
    if(Object.hasOwn(row,"moodCap")){
      keys.push("moodCap");
      check(exact(row.moodCap,["revision","minutes"]) &&
        validInt(row.moodCap.revision,1,config.revision) && validInt(row.moodCap.minutes,5,120));
    }
    check(personId(id) && exact(row,keys) &&
      groupId(row.group) && validInt(row.epoch,1) && validInt(row.labEpoch) &&
      exact(row.cleared,SWITCHES) && SWITCHES.every(k=>validInt(row.cleared[k],0,config.revision)) &&
      normalizedSettings(row.settings));
  }
  return config;
}

const signature=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(":");
const direct=(s,limit)=>s.isFile() && s.nlink===1n && s.size<=limit;
const unchanged=(s,a)=>direct(s,a.size) && signature(s)===signature(a);
const missing=e=>e?.code==="ENOENT";
const location=(dir,name)=>{
  check(typeof dir==="string" && path.isAbsolute(dir) && typeof name==="string" && /^[a-zA-Z0-9][\w.-]{0,120}$/.test(name));
  return path.join(dir,name);
};
function parse(data) {
  const doc=JSON.parse(data);
  check(record(doc)); return doc;
}
function decode(bytes,stamp) {
  return {doc:configuration(bytes),digest:SHA(bytes??"social-config-v1-absent"),stamp};
}
// Return bounded data from one direct leaf only. Never resolve user-supplied paths.
function readSync(dir,name,limit) {
  const leaf=location(dir,name);
  let fd;
  try {
    check(fs.lstatSync(dir).isDirectory());
    const s=fs.lstatSync(leaf,{bigint:true});
    check(direct(s,limit));
    fd=fs.openSync(leaf,OPEN);
    check(unchanged(fs.fstatSync(fd,{bigint:true}),s));
    const bytes=Buffer.alloc(Number(s.size)+1);
    const got=fs.readSync(fd,bytes,0,bytes.length,0);
    check(got===Number(s.size) && unchanged(fs.fstatSync(fd,{bigint:true}),s));
    return {bytes:bytes.subarray(0,got),stamp:signature(s)};
  } catch(e) {
    if (missing(e) && fd==null) return null;
    throw e;
  } finally { if(fd!=null)fs.closeSync(fd); }
}
async function readAsync(dir,name,limit) {
  const leaf=location(dir,name);
  let fh;
  try {
    check((await io.lstat(dir)).isDirectory());
    const s=await io.lstat(leaf,{bigint:true});
    check(direct(s,limit));
    fh=await io.open(leaf,OPEN);
    check(unchanged(await fh.stat({bigint:true}),s));
    const bytes=Buffer.alloc(Number(s.size)+1);
    const {bytesRead}=await fh.read(bytes,0,bytes.length,0);
    check(bytesRead===Number(s.size) && unchanged(await fh.stat({bigint:true}),s));
    return {bytes:bytes.subarray(0,bytesRead),stamp:signature(s)};
  } catch(e) {
    if(missing(e) && !fh)return null;
    throw e;
  } finally { if(fh)await fh.close(); }
}
export function readSocialLeaf(dir,name,limit=2**21) {
  check(validInt(limit,1,4*1024*1024));
  const x=readSync(dir,name,limit);
  return x?parse(x.bytes):null;
}
export function readSocialConfig(dir) {
  const r=readSync(dir,CONFIG,MAX_CONFIG);
  return decode(r?.bytes??null,r?.stamp??null);
}
async function readConfigAsync(dir) {
  const r=await readAsync(dir,CONFIG,MAX_CONFIG);
  return decode(r?.bytes??null,r?.stamp??null);
}
function present(dir,name,stamp) {
  try {
    if(!fs.lstatSync(dir).isDirectory())return false;
    const s=fs.lstatSync(location(dir,name),{bigint:true});
    return s.isFile() && s.nlink===1n && signature(s)===stamp;
  } catch(e) { return missing(e) && stamp===null; }
}
function encode(value,limit) {
  const bytes=Buffer.from(JSON.stringify(value)+"\n");
  check(bytes.length<=limit);return bytes;
}
const temp=()=>".social-"+randomBytes(16).toString("hex")+".tmp";
function syncParent(dir) {
  if(process.platform!=="linux")return;
  const fd=fs.openSync(dir,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|NO_FOLLOW);
  try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
}
async function flushParent(dir) {
  if(process.platform!=="linux")return;
  const fh=await io.open(dir,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|NO_FOLLOW);
  try{await fh.sync();}finally{await fh.close();}
}
export function commitSocialConfig(dir,prior,next,guard=()=>{}) {
  const bytes=encode(next,MAX_CONFIG);
  check(configuration(bytes).revision===prior.doc.revision+1 && fs.lstatSync(dir).isDirectory());
  const dest=location(dir,CONFIG),tmp=path.join(dir,temp());
  const claim=path.join(dir,".social-"+prior.digest+".claim");
  let fd,own=false,fence=null;
  try {
    fd=fs.openSync(tmp,CREATE,0o600);own=true;
    fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=null;
    guard();
    // staging is private, the final compare+replace is exclusive per version.
    // The claim contains no data. A competing worker gets a revision conflict.
    try {fence=fs.openSync(claim,CREATE,0o600);} catch(e) {
      if(e.code==="EEXIST")return null;
      throw e;
    }
    if(readSocialConfig(dir).digest!==prior.digest || !present(dir,CONFIG,prior.stamp))return null;
    fs.renameSync(tmp,dest);own=false;
    syncParent(dir);
    const result=readSocialConfig(dir);
    return result.digest===SHA(bytes)?result:null;
  } finally {
    if(fd!=null)fs.closeSync(fd);
    if(fence!=null){fs.closeSync(fence);try{fs.unlinkSync(claim);}catch{}}
    if(own)try{fs.unlinkSync(tmp);}catch{}
  }
}
async function replaceAsync(dir,name,doc,limit,stamp,guard) {
  const dest=location(dir,name),tmp=path.join(dir,temp()),bytes=encode(doc,limit);
  check((await io.lstat(dir)).isDirectory());
  let fh,own=false;
  try {
    fh=await io.open(tmp,CREATE,0o600);own=true;
    await fh.writeFile(bytes);await fh.sync();await fh.close();fh=null;
    if(!guard() || !present(dir,name,stamp))return false;
    // The ownership and configuration checks end in this same JS turn.
    fs.renameSync(tmp,dest);own=false;
    await flushParent(dir);
    return true;
  } finally {
    if(fh)await fh.close();
    if(own)try{await io.unlink(tmp);}catch{}
  }
}

// The receipt is independent of a later delivery. It certifies only this
// process's fresh scan of an exact version. Never infer activity from it.
export function socialReceipt(dir,config,gateway,now) {
  const none={connected:false,readAt:null,revision:null,applied:false};
  try {
    const x=readSocialLeaf(dir,ACK,1024);
    if(!exact(x,["version","pid","readAt","revision","digest","instance"]) || x.version!==1 || !personId(x.instance) ||
      !validInt(x.pid,1) || gateway?.pid!==x.pid || !clock(gateway.startedAt) ||
      !clock(x.readAt) || x.readAt<gateway.startedAt || x.readAt>now || now-x.readAt>FRESH ||
      !validInt(x.revision) || !personId(x.digest))return none;
    return {connected:true,readAt:x.readAt,revision:x.revision,
      applied:x.digest===config.digest && x.revision===config.doc.revision && x.readAt>=config.doc.updatedAt};
  } catch { return none; }
}

const scopeFor=(row,person)=>({group:row.group,epoch:row.epoch,person});
const ledgerFile=id=>{check(personId(id));return id+".json";};
function ledgerDir(dir) {
  check(fs.lstatSync(dir).isDirectory());
  return location(dir,LEDGERS);
}
// Maintenance never generates a hint or learns anything. Pausing preserves
// earlier information for the owner, while individual resets survive a reboot.
const tidySettings={...blankSocialSettings(),enabled:true,relationship:true,preference:true,emotion:true};
function envelope(x,person) {
  check(exact(x,["version","revision","recordedAt","state"]) && x.version===1 &&
    validInt(x.revision,1) && clock(x.recordedAt) && x.state?.version===1 &&
    x.state.person===person && groupId(x.state.group) && validInt(x.state.epoch,1));
  return x;
}
function projected(row,person,config,value,now) {
  if(!value)return null;
  const doc=envelope(value,person);
  if(doc.state.epoch!==row.epoch || doc.state.group!==row.group)return null;
  check(doc.revision<=config.revision && doc.recordedAt<=now);
  const clear=SWITCHES.filter(k=>row.cleared[k]>doc.revision);
  // If the owner shortened a mood and changed it again before the reader's
  // next scan, clipping still applies to the older ledger and only to it.
  const cap=row.moodCap;
  const emotionMinutes=Math.min(row.settings.emotionMinutes,
    cap && doc.revision<cap.revision ? cap.minutes : 120);
  const state=cleanGrowth({scope:scopeFor(row,person),state:doc.state,
    settings:{...tidySettings,emotionMinutes},now,clear});
  check(state && state.person===person && state.group===row.group && state.epoch===row.epoch);
  const revision=Math.max(doc.revision,...Object.values(row.cleared),cap?.revision??0);
  return {version:1,revision,recordedAt:doc.recordedAt,state};
}
export function readSocialLedger(dir,person,config,now) {
  const row=config.members[person];
  if(!row)return null;
  const data=readSocialLeaf(ledgerDir(dir),ledgerFile(person),MAX_LEDGER);
  return projected(row,person,config,data,now);
}

const noPlan=()=>({hint:"",token:null});
const EVENT=["group","person","sender","sessionKey","labEpoch","kind","stage","id",
  "admitted","ordinary","ownText","addressed","guarded","quoted"];
function identity(event,stage) {
  const keys=[...EVENT,stage==="before"?"text":"delivered"];
  if (!exact(event,keys) || Reflect.ownKeys(event).length!==keys.length ||
    keys.some(k=>!Object.hasOwn(Object.getOwnPropertyDescriptor(event,k),"value")) ||
    event.kind!=="group" || event.stage!==stage ||
    event.admitted!==true || event.ordinary!==true || event.ownText!==true || event.addressed!==true ||
    event.guarded!==false || event.quoted!==false || !personId(event.person) ||
    !groupId(event.sender) || !validInt(event.labEpoch) || typeof event.id!=="string" ||
    !/^(?:[a-f0-9]{16}|[a-f0-9]{32}|[a-f0-9]{64})$/.test(event.id))return false;
  if(stage==="confirmed" && (event.delivered!==true || Object.hasOwn(event,"text")))return false;
  const group=typeof event.group==="string" && event.group.length===32 && event.group.toUpperCase();
  if(!groupId(group) || event.sessionKey!=="agent:main:qqbot:group:"+group.toLowerCase())return false;
  return SHA(JSON.stringify(["default",event.sessionKey,event.sender]))===event.person;
}

export function createSocialAdapter({dir,now=Date.now,isAuthorized}={}) {
  let stopped=false, live=null, pending=0, tail=Promise.resolve(), scanning=null;
  const instance=randomBytes(32).toString("hex");
  let tickets=new WeakMap();
  const authorized=e=>{
    try{
      const settings=live?.config.doc.members[e.person]?.settings;
      if(!settings?.enabled)return false;
      const result=isAuthorized(e,normalizedSettings(settings));
      if(result!==true && typeof result?.catch==="function")result.catch(()=>{});
      return result===true;
    }catch{return false;}
  };
  function queue(work) {
    if (stopped || typeof isAuthorized!=="function" || pending>=32)return Promise.resolve(false);
    pending++;
    const next=tail.then(()=>stopped?false:work()).catch(()=>false).finally(()=>pending--);
    tail=next;
    return next;
  }
  const sameConfig=c=>!stopped && present(dir,CONFIG,c.stamp);
  function ready() {
    if(!live || stopped || !live.states.size)return false;
    const t=now();
    return clock(t) && t>=live.at && t-live.at<=FRESH;
  }
  function active({group,person}={}) {
    try {
      if(!ready() || !personId(person) || typeof group!=="string" || group.length!==32)return false;
      const row=live.config.doc.members[person];
      return row?.group===group.toUpperCase() &&
        row.settings.enabled && live.states.has(person);
    }catch{return false;}
  }
  function valid(token,target=live) {
    const t=tickets.get(token);
    if(!t || !target || t.stamp!==target.config.stamp || !active(t) || !sameConfig(target.config))return false;
    const row=target.config.doc.members[t.person];
    return validGrowthTicket({ticket:t.ticket,scope:scopeFor(row,t.person),settings:row.settings,now:now()});
  }
  function current(token) {
    try {
      if(valid(token) && authorized(tickets.get(token).guard))return true;
    } catch {}
    tickets.delete(token);return false;
  }
  function before(event) {
    try {
      if (!ready() || !identity(event,"before") || !active(event) || !authorized(event))return noPlan();
      const row=live.config.doc.members[event.person];
      if(event.labEpoch!==row.labEpoch || !sameConfig(live.config))return noPlan();
      const scope=scopeFor(row,event.person);
      const {group,person,id,text}=event;
      const result=planGrowth({scope,settings:row.settings,now:now(),
        state:live.states.get(person),event:{group,person,id,text,kind:"group",stage:"before",
          admitted:true,ordinary:true,ownText:true,guarded:false,quoted:false,addressed:true}});
      if(!result.ticket)return noPlan();
      const token=Object.freeze({});
      const guard=Object.freeze(Object.fromEntries(EVENT.map(k=>[k,event[k]])));
      tickets.set(token,{ticket:result.ticket,stamp:live.config.stamp,person:event.person,group:row.group,id:event.id,guard});
      return {hint:result.hint||"",token};
    } catch {return noPlan();}
  }
  function confirmed(event,token) {
    try {
      const initial=tickets.get(token);
      if(!initial || !identity(event,"confirmed") || !valid(token) || initial.person!==event.person ||
        initial.id!==event.id || initial.group!==event.group.toUpperCase() || !authorized(event) ||
        event.labEpoch!==live.config.doc.members[event.person].labEpoch) {
        tickets.delete(token);return Promise.resolve(false);
      }
      // Never retain event objects supplied by the host, which can contain
      // unrelated payload. Copy only the guard keys needed before commit.
      const {group,person,sessionKey,sender,labEpoch,id}=event;
      const ack=Object.freeze({group,person,sessionKey,sender,labEpoch,id,stage:"confirmed",kind:"group",
        admitted:true,ordinary:true,ownText:true,guarded:false,quoted:false,addressed:true,delivered:true});
      return queue(async()=>{
        if(tickets.get(token)!==initial || !valid(token))return false;
        const cfg=live.config,row=cfg.doc.members[person],scope=scopeFor(row,person);
        const folder=ledgerDir(dir),file=ledgerFile(person);
        const currentData=await readAsync(folder,file,MAX_LEDGER);
        const at=now(),existing=projected(row,person,cfg.doc,currentData?parse(currentData.bytes):null,at);
        if(!valid(token))return false;
        const result=confirmGrowth({ticket:initial.ticket,scope,settings:row.settings,state:existing?.state||null,now:at});
        if(!result.changed)return false;
        if(existing) {
          // Disabling one dimension pauses it, not the other two. An explicit
          // owner reset has already been applied to the projected ledger.
          if(!row.settings.relationship) {
            result.state.days=existing.state.days;result.state.lastAt=existing.state.lastAt;
          }
          if(!row.settings.preference)result.state.preferences=existing.state.preferences;
          if(!row.settings.emotion)result.state.mood=existing.state.mood;
        }
        const next={version:1,revision:cfg.doc.revision,recordedAt:at,state:result.state};
        const projectedNext=projected(row,person,cfg.doc,next,at);
        check(projectedNext);
        try{await io.mkdir(folder,{mode:0o700});}catch(e){if(e.code!=="EEXIST")throw e;}
        const saved=await replaceAsync(folder,file,projectedNext,MAX_LEDGER,currentData?.stamp??null,
          ()=>valid(token) && authorized(ack));
        if(!saved || !sameConfig(cfg))return false;
        live.states.set(person,projectedNext.state);
        return true;
      }).finally(()=>tickets.delete(token));
    } catch {return Promise.resolve(false);}
  }
  async function readStates(config,at) {
    const doc=config.doc,folder=ledgerDir(dir),states=new Map();
    const known=new Set(Object.keys(doc.members));
    // An absent config does not authorize destructive cleanup. A valid
    // configuration which explicitly removed someone does, on the next scan.
    if(config.stamp!==null) {
      try {
        check((await io.lstat(folder)).isDirectory());
        const listing=await io.opendir(folder);
        let count=0;
        for await (const ent of listing) {
          if(++count>MAX_MEMBERS*2)throw Error();
          const id=ent.name.slice(0,-5);
          if(ent.isFile() && personId(id) && ent.name===ledgerFile(id))known.add(id);
        }
      } catch(e) { if(!missing(e))throw e; }
    }
    const tasks=Array.from(known);
    for(let i=0;i<tasks.length;i+=8) {
      if(!sameConfig(config))throw Error();
      const settled=await Promise.allSettled(tasks.slice(i,i+8).map(async person=>{
        const file=ledgerFile(person),row=doc.members[person];
        const raw=await readAsync(folder,file,MAX_LEDGER);
        const prior=raw?envelope(parse(raw.bytes),person):null;
        const next=row?projected(row,person,doc,prior,at):null;
        if (prior && !next) {
          check(doc.revision>prior.revision && sameConfig(config) && present(folder,file,raw.stamp));
          await io.unlink(location(folder,file));await flushParent(folder);
        } else if (next && JSON.stringify(next)!==JSON.stringify(prior)) {
          check(await replaceAsync(folder,file,next,MAX_LEDGER,raw.stamp,()=>sameConfig(config)));
        }
        if(row?.settings.enabled)states.set(person,next?.state||null);
      }));
      if(settled.some(r=>r.status==="rejected"))throw Error();
    }
    return states;
  }
  function retire() {
    live=null;tickets=new WeakMap();
    // No pending asynchronous tombstone may race the replacement's first scan.
    // Delete only our own ephemeral receipt, never the settings or any ledger.
    try {
      const old=readSync(dir,ACK,1024);
      const owner=old && parse(old.bytes);
      if(owner?.pid===process.pid && owner.instance===instance && present(dir,ACK,old.stamp))
        fs.unlinkSync(location(dir,ACK));
    } catch {}
  }
  function scan() {
    if(stopped)return Promise.resolve(false);
    if(scanning)return scanning;
    scanning=queue(async()=>{
      try {
        const config=await readConfigAsync(dir),at=now();
        check(clock(at) && config.doc.updatedAt<=at);
        const states=await readStates(config,at);
        const previous=await readAsync(dir,ACK,1024);
        const ack=previous?parse(previous.bytes):null;
        if(!live || ack?.pid!==process.pid || ack?.instance!==instance || ack?.digest!==config.digest || !clock(ack?.readAt) ||
          ack.readAt>at || at-ack.readAt>=5*60000) {
          const certificate={version:1,pid:process.pid,instance,readAt:at,revision:config.doc.revision,digest:config.digest};
          const publish=stamp=>replaceAsync(dir,ACK,certificate,1024,stamp,()=>sameConfig(config));
          if(!await publish(previous?.stamp??null)) {
            // The old instance may have synchronously retired a receipt we
            // observed. Only retry against an absent path, never a new owner.
            check(ack?.pid===process.pid && ack.instance!==instance && sameConfig(config) &&
              present(dir,ACK,null) && await publish(null));
          }
        }
        check(sameConfig(config));
        live={config,at,states};return true;
      } catch {retire();return false;}
    }).finally(()=>{scanning=null;});
    return scanning;
  }
  function stop() {
    stopped=true;
    // A hot reload can replace this module without changing process.pid.
    // A stale shutdown must not revoke the replacement instance's receipt.
    retire();
  }
  return {scan,ready,active,before,current,confirmed,stop};
}

// Owner-only, bounded history of selected presentation controls. No text, identities,
// membership lists, authentication settings, or previous grants in a restore draft.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { keys as labKeys } from "./conversation-lab.mjs";

const LIMIT=48, TTL=30*86400000, MAX=420000;
const normal={mode:"normal",night:false,quietUntil:0};
const hex=(s,n)=>typeof s==="string" && s.length===n && /^[a-f0-9]+$/i.test(s);
const value=(lo,hi)=>v=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const one=(...a)=>v=>a.includes(v);
const yes=one(false,true);
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const fp=(...data)=>createHash("sha256").update(JSON.stringify(data)).digest("hex");
const validTime=value(0,8_000_000_000_000_000);
const fields={
 scene:{mode:one("normal","mention","friends"),night:yes,quietUntil:validTime},
 social:{enabled:yes,preference:yes,relationship:yes,emotion:yes,emotionMinutes:value(5,120),
  length:one("auto","detail","brief"),banter:one("auto","allow","avoid"),followup:one("auto","allow","avoid")},
 lab:{enabled:yes,private:yes,groupCount:value(0,100),closingMinutes:value(1,120),emotionMinutes:value(5,1440),interruptMs:value(200,2500)}
};
for(const k of labKeys)for(const [field,ok] of Object.entries({enabled:yes,probability:value(0,100),cooldownMin:value(0,1440)}))
 fields.lab[k+"."+field]=ok;
const bad=(status,text)=>{throw Object.assign(new Error(text),{status})};
const mismatch=()=>bad(409,"原设置已变化或不在当前授权范围。请刷新记录，不会自动覆盖。");
function values(kind,x) {
 const obj={};
 for(const [k,valid]of Object.entries(fields[kind])){
  let v=x?.[k];
  if(kind==="social"&&["length","banter","followup"].includes(k))v=x?.overrides?.[k];
  if(kind==="lab"&&k==="groupCount")v=x?.groups?.length;
  if(kind==="lab"&&k.includes(".")){const [a,b]=k.split(".");v=x?.features?.[a]?.[b]}
  if(!valid(v))throw Error("invalid controlled field");
  obj[k]=v;
 }
 return obj;
}
const tag=(kind,key,person,epoch)=>fp(kind,key||"",person||"",epoch||0);
const labScope=d=>fp(d.enabled,d.private,[...d.groups].map(s=>s.toLowerCase()).sort());
function validateRow(r) {
 if(!object(r)||!hex(r.id,24)||!validTime(r.at)||!Object.hasOwn(fields,r.kind)||!hex(r.scope,64)||!hex(r.rev,64)||
   !yes(r.rangeChanged)||!(r.range===null||hex(r.range,64))||!object(r.diff))throw Error("invalid revision");
 const diff={};
 for(const [k,v] of Object.entries(r.diff)){
  const map=fields[r.kind];
  if(!Object.hasOwn(map,k)||!Array.isArray(v)||v.length!==2||!v.every(map[k])||v[0]===v[1])throw Error("invalid revision field");
  diff[k]=[v[0],v[1]];
 }
 const {id,at,kind,scope,rev,range,rangeChanged}=r;
 return {id,at,kind,scope,rev,range,rangeChanged,diff};
}
function repository(dir,now) {
 const target=path.join(dir,"setting-changes.v1.json");
 function locate(){
  const stat=fs.lstatSync(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error("directory unavailable");
  const f=fs.lstatSync(target,{throwIfNoEntry:false});
  if(!f)return null;
  if(!f.isFile()||f.nlink!==1||f.size>MAX||f.isSymbolicLink())throw Error("invalid record file");
  return f;
 }
 function read(){
  const f=locate();
  if(!f)return [];
  const fd=fs.openSync(target,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  try {
   const st=fs.fstatSync(fd);
   if(!st.isFile()||st.size>MAX||st.nlink!==1||st.ino!==f.ino||st.dev!==f.dev)throw Error("record changed");
   const doc=JSON.parse(fs.readFileSync(fd,"utf8"));
   if(doc.version!==1||!Array.isArray(doc.rows)||doc.rows.length>LIMIT)throw Error("unsupported history");
   const t=now();
   const rows=doc.rows.map(validateRow);
   if(new Set(rows.map(x=>x.id)).size!==rows.length)throw Error("duplicate revision");
   return rows.filter(x=>x.at<=t&&x.at>t-TTL);
  }finally{fs.closeSync(fd)}
 }
 function write(rows){
  const out=Buffer.from(JSON.stringify({version:1,rows:rows.slice(0,LIMIT).map(validateRow)})+"\n");
  if(out.length>MAX)throw Error("history full");
  const p=target+"."+randomBytes(10).toString("hex")+".tmp";
  let fd,ours=false;
  try {
   locate();fd=fs.openSync(p,"wx",0o600);ours=true;
   fs.writeFileSync(fd,out);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
   locate();fs.renameSync(p,target);ours=false;
   if(process.platform!=="win32"){
    let root;try{root=fs.openSync(dir,"r");fs.fsyncSync(root)}finally{if(root!==undefined)fs.closeSync(root)}
   }
  }finally{if(fd!==undefined)try{fs.closeSync(fd)}catch{}if(ours)try{fs.unlinkSync(p)}catch{}}
 }
 return {read,write};
}
const since=(t,after,now)=>validTime(t)&&t>=after&&t<=now;
const normLabel=(n,fallback)=>{
 const text=typeof n==="string"?n.replace(/[\0-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,"").trim():"";
 return text&&!/[a-f0-9]{16,}|\d{7,}|https?:\/\/|[\\/]|(?:sk-|ghp_|github_pat_)\S+/i.test(text)?text.slice(0,52):fallback
};
// Labels are looked up for this request only. Same-name groups and people
// must remain distinguishable without putting their names on disk.
function scopeLabels(entries,unit){
 const labels=entries.map((e,i)=>normLabel(e.name,unit+" "+(i+1)));
 const counts=new Map(),used=new Set();
 for(const label of labels)counts.set(label,(counts.get(label)||0)+1);
 return labels.map((label,i)=>{
   let name=counts.get(label)>1?label+" · "+unit+" "+(i+1):label;
   while(used.has(name))name+=" · "+(i+1);
   used.add(name);return name;
 });
}
export function createSettingChanges({dir,now=Date.now,scenes,social,lab,health,liveIdentity=()=>null}){
 let generation=0;
 const invalidate=()=>{generation++;};
 const store=repository(dir,now);
 function capture({kind,key,person,epoch,before,after,revision,remove=false,stamp}){
  invalidate();
  // Called by the real writer, synchronously and only after a successful commit.
  // If secondary storage is unavailable, never prompt for a second configuration write.
  try{
   if(!Object.hasOwn(fields,kind)||!validTime(stamp??now()))throw Error();
   if(kind==="scene"&&(!/^group:[a-f0-9]{32}$/.test(key)||!hex(revision,64)))throw Error();
   if(kind!=="scene"&&(!Number.isSafeInteger(revision)||revision<=0))throw Error();
   if(kind==="social"&&(!hex(key,32)||!hex(person,64)||!Number.isSafeInteger(epoch)||epoch<=0))throw Error();
   const scope=tag(kind,key,person,epoch),rows=store.read();
   if(remove){store.write(rows.filter(r=>r.scope!==scope));return {cleared:true}}
   const a=values(kind,before),b=values(kind,after);
   const diff=Object.fromEntries(Object.keys(a).filter(k=>a[k]!==b[k]).map(k=>[k,[a[k],b[k]]]));
   const range=kind==="lab"?labScope(after):null,rangeChanged=kind==="lab"&&range!==labScope(before);
   if(!rangeChanged&&!Object.keys(diff).length)return {};
   const id=randomBytes(12).toString("hex");
   store.write([{id,at:stamp??now(),kind,scope,rev:fp(kind,revision),range,rangeChanged,diff},...rows]);
   return {id}
  }catch{return {unavailable:true}}
 }
 async function view({draft=null,locate=null,seenVersion=null,brief=false,check=()=>{}}={}){
  check();
  const guard=generation,instance=liveIdentity();
  const selected=draft??locate;
  if(selected!==null&&(!hex(seenVersion,24)||brief||draft!==null&&locate!==null))bad(400,"请先核对当前版本。");
  if(selected!==null&&!hex(selected,24))bad(400,"请选择一条有效的改动记录。");
  let all;
  try{all=store.read()}catch{bad(503,"暂时无法核对设置变更记录，现有设置不受影响。")}
  if(selected){all=all.filter(r=>r.id===selected);if(!all.length)mismatch()}
  if(!all.length)return {version:1,now:now(),rows:[],pending:0,older:false,partial:false};
  const needed=new Set(all.map(x=>x.kind));
  let partial=false;
  const wanted=new Set(all.filter(r=>r.kind==="social").map(r=>r.scope));
  const acceptMember=(g,m,epoch)=>wanted.has(tag("social",g,m,epoch));
  const read=async(kind,fn)=>{if(!needed.has(kind))return;try{return await fn(!!selected,acceptMember)}catch{partial=true;return null}};
  const [a,b,c,h]=await Promise.all([read("scene",scenes),read("social",social),read("lab",lab),!selected&&!brief&&needed.has("lab")?read("lab",health):undefined]);
  check();
  if(guard!==generation||liveIdentity()!==instance)mismatch();
  const map=new Map(),at=now(),seen=new Set();
  const put=(kind,key,person,epoch,info)=>{
   const token=tag(kind,key,person,epoch);
   if(seen.has(token)){map.delete(token);partial=true;return}
   seen.add(token);map.set(token,{...info,key,person});
  };
  if(needed.has("scene")){
   const labels=a?.ready&&Array.isArray(a.available)?scopeLabels(a.available,"群聊"):[];
   if(!a?.ready||!Array.isArray(a?.available))partial=true;
   else for(const [i,g] of a.available.entries()){
    if(!/^group:[a-f0-9]{32}$/.test(g.key))continue;
    put("scene",g.key,null,null,{name:labels[i],revision:a.revision,settings:a.groups[g.key]||normal,
     read:a.applied===true?true:a.applied===false?false:null,readAt:a.observedAt,observed:a.observedAt});
   }
  }
  if(needed.has("social")){
   if(!b?.ready||!Array.isArray(b.groups))partial=true;
   else {
    const groups=scopeLabels(b.groups,"群聊");
    for(const [i,g] of b.groups.entries()){
     const people=scopeLabels(g.members,"成员");
     for(const [j,m]of g.members.entries()){
    if(m.blocked||m.stale||m.reason||!m.configured||!m.auditEpoch)continue;
    put("social",g.group,m.person,m.auditEpoch,{name:groups[i]+" · "+people[j],settings:m.settings,revision:b.revision,
     read:b.runtime?.connected===true?(b.runtime.applied===true&&b.runtime.revision===b.revision?true:b.runtime.revision!==b.revision?false:null):null,
     readAt:b.runtime?.readAt,observed:b.runtime?.readAt});
     }
    }
   }
  }
  if(needed.has("lab")){
   if(!c?.settings)partial=true;
   else put("lab",null,null,null,{name:"实验室 · 共用设置",settings:c.settings,revision:c.revision,range:labScope(c.settings)});
  }
  const rows=[],waiting=[];
  for(const r of all){
   if(r.at<=at-TTL||r.at>at)continue;
   const target=map.get(r.scope);
   if(!target)continue;
   let valuesNow;
   try{valuesNow=values(r.kind,target.settings)}catch{partial=true;continue}
   const fieldsSame=Object.keys(r.diff).every(k=>valuesNow[k]===r.diff[k][1]);
   const wantedVersion=fp(r.id,r.scope,target.revision,target.range??null).slice(0,24);
   const current=fp(r.kind,target.revision)===r.rev&&fieldsSame&&(!r.range||target.range===r.range);
   const usable=current&&since(target.observed,1,at)&&at-target.observed<=720000;
   const read=usable&&target.read===true&&target.readAt>=r.at?true:usable&&target.read===false?false:null;
   const recover={};
   for(const [k,[was]]of Object.entries(r.diff)){
    if(r.kind==='lab'&&['enabled','private','groupCount'].includes(k))continue;
    if(r.kind==='social'&&['enabled','preference','relationship','emotion'].includes(k))continue;
    if(r.kind==='scene'&&k==='quietUntil'){
     // An expired time must never restart an old silence window.
     if(was<=at&&valuesNow[k]>at)recover.quietMinutes=0;
     continue;
    }
    recover[k]=was;
   }
   const canDraft=fieldsSame&&(!r.range||target.range===r.range)&&Object.keys(recover).length>0;
   if(locate){
    if(wantedVersion!==seenVersion)mismatch();
    return {version:1,location:{id:r.id,kind:r.kind,group:target.key??null,person:target.person??null}}
   }
   if(draft){
    if(!canDraft||wantedVersion!==seenVersion)mismatch();
    return {version:1,draft:{id:r.id,kind:r.kind,revision:target.revision,group:target.key??null,person:target.person??null,patch:recover}}
   }
   // A newer configuration invalidates older observations. No timestamp-only inference.
   const observedLab=current&&r.kind==="lab"&&Array.isArray(h?.rows)&&h.rows.some(item=>item.kind==="lab"&&item.revision===target.revision&&item.triggered===true&&since(item.triggerAt,r.at,at));
   if(current&&read===false)waiting.push(r.id);
   if(!brief)rows.push({id:r.id,at:r.at,kind:r.kind,name:target.name,diff:r.diff,rangeChanged:r.rangeChanged,current,canDraft,
    versionTag:r.rev.slice(0,8),seenVersion:wantedVersion,
    read,readAt:read?target.readAt:null,labActivity:observedLab===true,excluded:Object.keys(recover).length!==Object.keys(r.diff).length||r.rangeChanged});
  }
  if(selected)mismatch();
  return {version:1,now:at,rows,pending:waiting.length,marker:waiting.length?fp(waiting).slice(0,16):null,partial}
 }
 return {capture,view,invalidate};
}

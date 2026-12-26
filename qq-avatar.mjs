import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { canonicalize, deliveryTo } from "./qq-target-normalize.mjs";

const OPEN = /^[A-F0-9]{32}$/i;
const ID = /^\d{5,18}$/;
const clean = v => typeof v === "string" && OPEN.test(v) ? v.toUpperCase() : "";
const fail = http => Object.assign(new Error("头像暂不可用"), {http});
const maxImage = 128 * 1024;
const maxBytes = 2 * 1024 * 1024;
export function configuredApp(configPath, env = process.env) {
  try {
    const q = JSON.parse(fs.readFileSync(configPath, "utf8")).channels?.qqbot;
    if (!q || q.enabled === false || Object.values(q.accounts || {}).some(x => x?.enabled !== false)) return "";
    if ((typeof q.appId==="string"||Number.isSafeInteger(q.appId)) && ID.test(String(q.appId))) return String(q.appId);
    if (q.appId !== "${QQBOT_APP_ID}") return "";
    if (Object.hasOwn(env,"QQBOT_APP_ID")) return ID.test(env.QQBOT_APP_ID) ? env.QQBOT_APP_ID : "";
    const file=path.join(path.dirname(configPath), ".env");
    const stat=fs.statSync(file);
    if(!stat.isFile() || stat.size>512*1024) return "";
    const matches=[...fs.readFileSync(file,"utf8").matchAll(/^[ \t]*(?:export[ \t]+)?QQBOT_APP_ID[ \t]*=[ \t]*(["']?)([0-9]{5,18})\1[ \t]*(?:#[^\r\n]*)?\r?$/gm)];
    return matches.length===1 ? matches[0][2] : "";
  } catch { return ""; }
}
export function qqSession(s) {
  if(!s || typeof s!=="object")return false;
  if([s.channel,s.deliveryContext?.channel,s.delivery?.context?.channel,s.lastChannel].filter(Boolean).some(v=>String(v).toLowerCase()!=="qqbot"))return false;
  const accounts=[s.accountId,s.deliveryContext?.accountId,s.delivery?.context?.accountId,s.lastAccountId];
  if(accounts.some(value => value && value!=="default"))return false;
  return s.channel==="qqbot" || s.deliveryContext?.channel==="qqbot" || s.lastChannel==="qqbot" || s.delivery?.context?.channel==="qqbot" || /^agent:[^:]+:qqbot:/i.test(s.key || "");
}
export function directPeer(s) {
  if(!qqSession(s)||s.chatType==="group"||s.kind==="group"||/:group:/i.test(s.key||""))return "";
  const match=/^agent:[^:]+:qqbot:(?:default:)?(?:c2c|direct|dm):(?:c2c:)?([A-F0-9]{32})$/i.exec(s.key || "");
  const raw=deliveryTo(s);
  const dest=raw?canonicalize(raw):null;
  if(raw&&(!dest?.ok||dest.scope!=="c2c"))return "";
  const a=clean(match?.[1]),b=clean(dest?.targetId);
  if(a&&b&&a!==b)return "";
  return a || (s.chatType==="direct"||s.isMain ? b : "");
}
function verifiedMime(bytes,mime) {
  if(bytes.length<12 || bytes.length>maxImage)return false;
  if(mime==="image/jpeg")return bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  if(mime==="image/png")return bytes.subarray(0,8).toString("hex")==="89504e470d0a1a0a";
  if(mime==="image/gif")return /^GIF8[79]a/.test(bytes.subarray(0,6).toString("ascii"));
  return mime==="image/webp" && bytes.toString("ascii",0,4)==="RIFF" && bytes.toString("ascii",8,12)==="WEBP";
}
async function download(appId,userId,fetcher) {
  const response=await fetcher("https://q.qlogo.cn/qqapp/"+appId+"/"+userId+"/100",{
    redirect:"error",credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(4200),
    headers:{Accept:"image/jpeg,image/png,image/webp,image/gif"}
  });
  const type=(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
  if(response.status!==200 || response.redirected || !response.body || !/^image\/(?:jpeg|png|gif|webp)$/.test(type) || Number(response.headers.get("content-length"))>maxImage){
    await response.body?.cancel().catch(()=>{});throw fail(404);
  }
  let n=0;const chunks=[];
  for await (const chunk of response.body){
    n+=chunk.byteLength;if(n>maxImage)throw fail(404);
    chunks.push(chunk);
  }
  const buf=Buffer.concat(chunks,n);
  if(!verifiedMime(buf,type))throw fail(404);
  return {buf,type,headers:{"cache-control":"private, no-store","cross-origin-resource-policy":"same-origin","referrer-policy":"no-referrer"}};
}
// Real sender metadata and verified direct peers are the only sources of new references.
// No OpenID, app ID, credentials or arbitrary upstream URL in the browser request.
export function createQqAvatars({configPath,resolveApp=()=>configuredApp(configPath),fetcher=globalThis.fetch,now=Date.now}={}) {
  const ids=new Map(),refs=new Map(),stored=new Map(),pending=new Map(),queue=[];
  let bytes=0,running=0,app="",nextCheck=0;
  function current(){
    if(now()>=nextCheck){
      const v=resolveApp(),next=typeof v==="string"&&ID.test(v)?v:"";
      if(app!==next){ids.clear();refs.clear();stored.clear();bytes=0;app=next;}
      nextCheck=now()+60000;
    }
    return app;
  }
  function reference(value,seen=false){
    const id=clean(value);
    if(!id||!current())return undefined;
    let ref=ids.get(id);
    if(!ref){
      if(!seen)return undefined;
      if(ids.size>=2048){const first=ids.keys().next().value;refs.delete(ids.get(first));ids.delete(first);}
      ref=randomBytes(18).toString("base64url");refs.set(ref,id);
    }
    ids.delete(id);ids.set(id,ref);return ref;
  }
  function discard(ref){
    bytes-=stored.get(ref)?.file?.buf.length||0;stored.delete(ref);
  }
  function store(ref,file){
    if(!refs.has(ref))return;
    discard(ref);
    bytes+=file?.buf.length||0;stored.set(ref,{file,until:now()+(file?15*60000:45000)});
    while(bytes>maxBytes||stored.size>192)discard(stored.keys().next().value);
  }
  function pump(){
    while(running<3 && queue.length){
      const job=queue.shift();running++;
      Promise.resolve().then(job).finally(()=>{running--;pump()});
    }
  }
  async function image(ref){
    const appId=current(),id=refs.get(ref);
    if(!appId||!id)throw fail(404);
    const hit=stored.get(ref);
    if(hit && hit.until>now()){if(!hit.file)throw fail(404);return hit.file;}
    if(pending.has(ref))return pending.get(ref);
    if(queue.length>=24)throw fail(429);
    const start=now();
    const p=new Promise((resolve,reject)=>{
      queue.push(async()=>{
        try{
          if(now()-start>5200 || current()!==appId || refs.get(ref)!==id)throw fail(404);
          const file=await download(appId,id,fetcher);
          if(current()!==appId||refs.get(ref)!==id)throw fail(404);
          store(ref,file);resolve(file);
        }catch{store(ref,null);reject(fail(404))}
        finally{pending.delete(ref)}
      });
    });
    pending.set(ref,p);pump();
    return p;
  }
  return {
    direct:s=>reference(directPeer(s),true),
    sender:(s,m)=>qqSession(s)&&m?.role==="user"?reference(m.sender?.id,true):undefined,
    known:id=>reference(id),
    image
  };
}

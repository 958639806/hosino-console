// Bounded, read-only secondary check for a trusted, already-settled SDK observation.
// A ledger by itself cannot prove this live turn. No callback or text is published.
import {createHash} from "node:crypto";
import {isAsyncFunction, isPromise, isProxy} from "node:util/types";
import {constants as F, promises as fs} from "node:fs";
import path from "node:path";

const sum = s => createHash("sha256").update(s).digest("hex");
const json = s => sum(JSON.stringify(s));
const validId = id => typeof id === "string" && id.length>0 && id.length<=512 &&
  id===id.trim() && !/[\x00-\x20\x7f]/.test(id) &&
  !/^(?:unknown|pending|none|null|undefined|0|queued|sent|dry[-_]?run|no[-_]?id)$/i.test(id);
const same = (a,b) => ["dev","ino","size","uid","mode","nlink","mtimeNs","ctimeNs"].every(k=>a[k]===b[k]);
const owned = (s,dir) => (dir ? s.isDirectory() : s.isFile() && s.nlink===1n &&
  s.size>0n && s.size<=262144n) && (process.platform==="win32" ||
  s.uid===BigInt(process.getuid()) && (s.mode & (dir?0o022n:0o077n))===0n);
const readFlags = F.O_RDONLY | (F.O_NOFOLLOW||0) | (F.O_NONBLOCK||0);
const stat={bigint:true};
const object = x => x!==null && typeof x==="object" && Object.getPrototypeOf(x)===Object.prototype;
const exact = (x,keys) => object(x) && Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));

// Use the resolved directory handle on Linux. Check the file identity again after reading.
async function boundedRead(dir,key,current){
  if (!path.isAbsolute(dir) || path.normalize(dir)!==dir) return;
  const real=await fs.realpath(dir);
  if (!current() || real!==dir) return;
  const entry=await fs.lstat(dir,stat);
  if (!current() || !owned(entry,true)) return;
  let root;
  try {
    try { root=await fs.open(dir,readFlags|(F.O_DIRECTORY||0)); }
    catch (err) { if (process.platform!=="win32") throw err; }
    if (!current() || (!root && process.platform!=="win32")) return;
    if (root) {
      const info=await root.stat(stat);
      if (!current() || !same(entry,info)) return;
    }
    const filename=path.join(process.platform==="linux"?"/proc/self/fd/"+root.fd:dir,key+".json");
    const meta=await fs.lstat(filename,stat);
    if (!current() || !owned(meta,false)) return;
    const input=await fs.open(filename,readFlags);
    try {
      if (!current()) return;
      const opened=await input.stat(stat);
      if (!current() || !same(meta,opened)) return;
      const raw=Buffer.alloc(Number(meta.size));
      try {
        const count=await input.read(raw,0,raw.length,0);
        if (!current() || count.bytesRead!==raw.length) return;
        const after=await input.stat(stat);
        if (!current() || !same(meta,after)) return;
        const final=await fs.lstat(filename,stat);
        if (!current() || !same(meta,final)) return;
        const end=await fs.lstat(dir,stat);
        if (!current() || !owned(end,true) || entry.dev!==end.dev || entry.ino!==end.ino) return;
        const text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(raw);
        const parsed=JSON.parse(text);
        // The actual writer uses JSON.stringify. Reject duplicate keys and ambiguous encodings.
        if (JSON.stringify(parsed)===text) return parsed;
      } finally { raw.fill(0); }
    } finally { await input.close(); current(); }
  } finally { if (root) { await root.close(); current(); } }
}

// A failed or asynchronous witness irrevocably invalidates this read, even
// if the caller restores its original state while a handle is being closed.
export async function verifySocialReceipt(dir,proof,issued,at,isCurrent){
  let allowed=true;
  function current(){
    if (!allowed) return false;
    try {
      const result=isCurrent(proof);
      if (result===true) return true;
      if (isPromise(result)) Promise.prototype.then.call(result,undefined,()=>{});
    } catch {}
    allowed=false;
    return false;
  }
  try {
    if (typeof isCurrent!=="function" || isProxy(isCurrent) || isAsyncFunction(isCurrent) ||
        isProxy(proof) || !object(proof) || !Object.isFrozen(proof) || !current()) return false;
    if (!Number.isSafeInteger(issued) || !Number.isSafeInteger(at) || issued<=0 ||
        at<issued || at-issued>600000 ||
        proof.kind!=="group" || proof.accountId!=="default" || proof.agentId!=="main" ||
        !/^agent:main:qqbot:group:[a-f0-9]{32}$/.test(proof.sessionKey) ||
        !/^[a-fA-F0-9]{32}$/.test(proof.senderId) || !validId(proof.sourceId) ||
        !validId(proof.messageId) || proof.messageId===proof.sourceId ||
        !/^[a-f0-9]{64}$/.test(proof.replyHash) || !/^[a-f0-9]{64}$/.test(proof.operationHash))return false;
    const to="qqbot:group:"+proof.sessionKey.slice(-32);
    const key=json(["default",to,proof.sourceId]);
    const ledger=await boundedRead(dir,key,current);
    if (!current()) return false;
    if(!exact(ledger,["v","key","accountHash","targetHash","sourceHash","operations","createdAt","updatedAt"]) ||
       ledger.v!==1 || ledger.key!==key || ledger.accountHash!==sum("default") ||
       ledger.targetHash!==sum(to) || ledger.sourceHash!==sum(proof.sourceId) ||
       !exact(ledger.operations,[proof.operationHash]))return false;
    const row=ledger.operations[proof.operationHash];
    if(!exact(row,["type","kind","state","idHash","payloadHash","text","meta","attempts","preparedAt","confirmedAt","messageId"]) ||
       row.type!=="delivery" || row.kind!=="output" || row.state!=="confirmed" ||
       row.idHash!==proof.operationHash || row.attempts!==1 || !exact(row.meta,[]) ||
       row.messageId!==proof.messageId || typeof row.text!=="string" || !row.text.trim() ||
       row.text.length>3200 || sum(row.text)!==proof.replyHash ||
       row.payloadHash!==json({text:row.text}) || ![sum("reply-final:text"),sum("block:text:"+proof.replyHash)].includes(proof.operationHash))return false;
    const clocks=[issued,ledger.createdAt,row.preparedAt,row.confirmedAt,ledger.updatedAt,at];
    return clocks.every((v,i)=>Number.isSafeInteger(v) && (!i || v>=clocks[i-1])) && current();
  } catch { return false; }
}

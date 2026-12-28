// Observe the already-loaded QQ instance from the same host registry as the archive.
// No importing the QQ connector, subscribing to its exclusive sink or starting a new timer.
import fs from "node:fs/promises";
import { constants as F } from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { createSocialHook } from "./social-hook.mjs";

const hostHome=process.env.HOSINO_ARCHIVE_ROOT;
// Without this sink guard a logger returning {ok:true} after a failed capture
// would be indistinguishable from an explicit acknowledgement.
export const guardSha="__REVIEWED_ARCHIVE_SINK_SHA256__";

const stamp=s=>[s.dev,s.ino,s.size,s.mode,s.ctimeNs,s.mtimeNs].join(":");
const meta={bigint:true};
async function inspect(file,max,hashOnly) {
  const info=await fs.lstat(file,meta);
  if (!info.isFile() || info.nlink!==1n || info.size<=0n || info.size>BigInt(max) ||
      (process.platform!=="win32" && (info.mode&0o022n)!==0n))throw Error();
  const fd=await fs.open(file,F.O_RDONLY|(F.O_NOFOLLOW||0)|(F.O_NONBLOCK||0));
  try {
    const h=createHash("sha256"), bytes=Buffer.alloc(Math.min(Number(info.size),65536));
    if (stamp(await fd.stat(meta))!==stamp(info))throw Error();
    for(let pos=0;pos<Number(info.size);){
      const want=Math.min(bytes.length,Number(info.size)-pos);
      if((await fd.read(bytes,0,want,pos)).bytesRead!==want)throw Error();
      h.update(bytes.subarray(0,want));pos+=want;
    }
    if(stamp(await fd.stat(meta))!==stamp(info) || stamp(await fs.lstat(file,meta))!==stamp(info))throw Error();
    return {stamp:stamp(info),digest:h.digest("hex"),text:hashOnly?null:bytes.toString("utf8")};
  } finally {await fd.close();}
}
export function sameOwner({a:instance,d:value,s:owner},record,sdk,take,sink) {
  try {
    const current=owner(record), loaded=instance(record);
    return !!loaded && current?.record===record && current.instance===loaded && current.revoked===false &&
      !loaded.disposing && loaded.lifecycle?.signal?.aborted!==true && loaded.pluginId===record.id &&
      value(sdk)===loaded && value(take)===loaded && value(sink)===loaded;
  } catch { return false; }
}
export function selectChannel(registry,entry,release,ownerProof) {
  if(!registry || !path.isAbsolute(entry) ||
     !entry.endsWith("/node_modules/@tencent-connect/openclaw-qqbot/dist/index.cjs") ||
     !/^[a-f0-9]{64}$/.test(release))return;
  const root=path.dirname(path.dirname(entry)), source=path.join(root,"preload.cjs");
  const owns=r=>r.rootDir===root && r.source===source;
  const plugins=registry.plugins.filter(p=>p.id==="openclaw-qqbot");
  const channels=registry.channels.filter(c=>c.plugin?.id==="qqbot");
  if (plugins.length!==1 || channels.length!==1 || !owns(plugins[0]) || !owns(channels[0]) ||
      plugins[0].enabled!==true || plugins[0].status!=="loaded" || channels[0].pluginId!==plugins[0].id)return;
  const sdk=channels[0].plugin;
  if (sdk.settledProofVersion!==2 || sdk.qqArchiveRelease!==release || typeof sdk.subscribeConfirmedQqArchiveText!=="function")return;
  // The host spreads and wraps the plugin. Descriptor flags of the original
  // export do not survive that operation. Pin the actual *wrapped* identities.
  const take=sdk.takeSettledProof, sink=sdk.subscribeConfirmedQqArchiveText;
  if (!Object.hasOwn(sdk,"takeSettledProof") || typeof take!=="function" || take!==sdk.takeSettledProof ||
      sink!==sdk.subscribeConfirmedQqArchiveText || take===sink || ownerProof && ownerProof(plugins[0],sdk,take,sink)!==true)return;
  return {sdk,take,sink,owner:plugins[0],channel:channels[0]};
}
export async function resolveProof({entry,binding,registry,ownerProof}) {
  const guardFile=path.join(path.dirname(binding),"site-qq-delivered.mjs");
  const guard=await inspect(guardFile,32768,true);
  if (guard.digest!==guardSha)return;
  const manifest=await inspect(binding,512,false);
  const fields=/^export const archiveRelease = "([a-f0-9]{64})";\r?\nexport const bundleSha256 = "([a-f0-9]{64})";\r?\n?$/.exec(manifest.text);
  if(!fields || !selectChannel(registry(),entry,fields[1],ownerProof))return;
  const sdkFile=await inspect(entry,12*1024*1024,true);
  if(sdkFile.digest!==fields[2])return;
  const ch=selectChannel(registry(),entry,fields[1],ownerProof);
  if(!ch)return;
  const live=()=>{
    const current=selectChannel(registry(),entry,fields[1],ownerProof);
    return current?.sdk===ch.sdk && current.take===ch.take && current.sink===ch.sink &&
      current.owner===ch.owner && current.channel===ch.channel;
  };
  return {
    live,
    take:e=>live()?ch.sdk.takeSettledProof(e):null,
    unchanged:async()=>live() && stamp(await fs.lstat(entry,meta))===sdkFile.stamp &&
      stamp(await fs.lstat(binding,meta))===manifest.stamp &&
      stamp(await fs.lstat(guardFile,meta))===guard.stamp,
  };
}
export async function openSocialHost(host) {
  if (typeof host.inputRef!=="function" || process.platform!=="linux" || !host.live() || process.env.OPENCLAW_QQ_DURABLE_RECEIPTS==="0")return;
  if (!hostHome || !path.isAbsolute(hostHome) || path.normalize(hostHome)!==hostHome ||
      await fs.realpath(hostHome)!==hostHome || !/^[a-f0-9]{64}$/.test(guardSha)) return;
  const req=createRequire(await fs.realpath(path.join(hostHome,"node_modules/openclaw/package.json")));
  const registry=req("./dist/runtime-CHuiTI-B.mjs").getActivePluginRegistry;
  const scope=req("./dist/plugin-instance-scope-Cs0gETZa.mjs");
  const ownerProof=(...args)=>sameOwner(scope,...args);
  const entry=req.resolve("@tencent-connect/openclaw-qqbot");
  const binding=path.join(hostHome,"gateway-plugin/outbound/release.mjs");
  const receipts=process.env.OPENCLAW_QQ_RECEIPT_DIR ||
    path.join(process.env.OPENCLAW_STATE_DIR || path.join(os.homedir(),".openclaw"),"qqbot","delivery-receipts");
  if (!path.isAbsolute(receipts) || path.normalize(receipts)!==receipts || await fs.realpath(receipts)!==receipts)return;
  const directory=await fs.lstat(receipts);
  if(!directory.isDirectory() || directory.uid!==process.getuid() || (directory.mode&0o022)!==0)return;
  const source=await resolveProof({entry,binding,registry,ownerProof});
  if (!source || !host.live())return;
  const {createSocialAdapter}=await import("./social-adapter.mjs");
  let stopped=false;
  const hook=createSocialHook({...host,createSocialAdapter,receipts,takeSettledProof:source.take,
    live:()=>!stopped && host.live() && source.live()});
  const stop=()=>{stopped=true;return hook.stop();};
  const scan=async()=>{
    try {
      if (!stopped && host.live() && await source.unchanged())return await hook.scan();
    } catch {}
    stop();return false;
  };
  return Object.freeze({...hook,scan,stop});
}

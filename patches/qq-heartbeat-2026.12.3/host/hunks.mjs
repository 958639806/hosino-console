// Local source fragments only. The host already imports AsyncLocalStorage.
import { readFileSync } from "node:fs";

const scope = readFileSync(new URL("./event-scope.mjs", import.meta.url), "utf8")
  .replaceAll("\r\n", "\n")
  .replace(/^import \{ AsyncLocalStorage \} from "node:async_hooks";\n/, "")
  .replace(/export \{ createSiteQQProactiveEvents111 \};\n$/, "");

export const identitySlot = 'ownerHash:"__LOCAL_OWNER__",groupHashes:["__LOCAL_GROUP_A__","__LOCAL_GROUP_B__"]';
const runtime = `const siteQQProactiveEvents111 = createSiteQQProactiveEvents111({
  ${identitySlot},
  hash:id=>createHash("sha256").update(id).digest("hex"), uuid:randomUUID,
  registry:activeSiteCatalogRegistry, owner:getPluginRegistryResourceOwner, epoch:capturePluginLifecycleAuthority,
  instance:getPluginInstance, active:isPluginRecordActive, borrowed:isPluginRecordBorrowed, gateway:getGatewayContextResolver,
  scope:getPluginRuntimeGatewayRequestScope, loadCapture:loadCaptureSessionEventTarget,
  installed(record){
    const dir=path.resolve(qqIssuerFilePath(new URL("../site/qq-group-followup-gate/",import.meta.url)));
    const entry=path.join(dir,"index.js");
    if(process.platform!=="linux" || record.rootDir!==dir || record.source!==entry) return false;
    try {
      const a=fs.lstatSync(dir), b=fs.lstatSync(entry);
      return a.isDirectory() && b.isFile() && a.uid===0 && b.uid===0 && !((a.mode|b.mode)&0o022) &&
        fs.realpathSync(dir)===dir && fs.realpathSync(entry)===entry;
    } catch { return false; }
  }
});
`;

export const loader = "loader-runtime-load-DRVSLrfM.mjs";
export const tools = "openclaw-tools-BY9JYZsY.mjs";
export const runner = "message-action-runner-CZTvCtTg.mjs";

// Context around each hunk must occur exactly once in the pinned input.
export const hunks = {
  [loader]: [
    ["function createSessionEventEnqueuer(e){return(t,n)=>enqueueSessionEvent(t,n,e)}",
     "function createSessionEventEnqueuer(e){return siteQQProactiveEvents111.bind((t,n)=>enqueueSessionEvent(t,n,e),e)}\n" + scope + runtime],
    ["return{...i,captureSessionEventTarget:(...e)=>route(",
     "return{...i,...siteQQProactiveEvents111.surface(e,route),captureSessionEventTarget:(...e)=>route("],
    ["const system=createPluginSystemRuntime({state:e,record:a,system:getRuntimeProperty(),",
     "const system=createPluginSystemRuntime({state:e,record:a,qqProactiveFull:siteWarmRegistrationFull,system:getRuntimeProperty(),"],
  ],
  [tools]: [
    ['import{N as describeDashboardCapabilities}from"./loader-runtime-load-DRVSLrfM.mjs"',
     'import{N as describeDashboardCapabilities,requireScopedQQAction111}from"./loader-runtime-load-DRVSLrfM.mjs"'],
    ["const I=e?.runId??F?.runId;", `const I=e?.runId??F?.runId;
const event111=requireScopedQQAction111(e,t,l,P.executionIdentityToken,o);
const runScope111=event111?((assertCurrent,invoke)=>event111.invoke(()=>runWithAgentToolSourceExecutionScope(assertCurrent,invoke))):runWithAgentToolSourceExecutionScope;
`],
    ["v.assertCurrent();e();D?.()", "v.assertCurrent();e();D?.();event111?.current()"],
    ["r=await runWithAgentToolSourceExecutionScope(V,()=>se.run(()=>runMessageAction(",
     "r=await runScope111(V,()=>se.run(()=>runMessageAction("],
    ["onPlatformSendDispatch:j.scheduled?async()=>V():void 0,skipQueue:Boolean(j.scheduled)",
     "onPlatformSendDispatch:event111?async()=>{V();event111.platform()}:j.scheduled?async()=>V():void 0,skipQueue:Boolean(j.scheduled||event111),...event111?{siteQQText111:event111.route,forceCoreDelivery:true}:{}"],
  ],
  [runner]: [
    ["accountId:a,target:p,currentSessionKey:c.sessionKey,resolvedTarget:u,replyToId:readToolStringParam(n,",
     'accountId:a,target:p,currentSessionKey:c.sessionKey,resolvedTarget:c.siteQQText111 && c.sessionKey==="agent:main:main" && r==="qqbot" && a==="default" && /^(?:qqbot:)?c2c:[a-f0-9]{32}$/i.test(p) ? {...u,kind:"user"}:u,replyToId:readToolStringParam(n,'],
    ["let C=m.payload;if(!o){const e=c.sessionKey?.trim();", `let C=m.payload;
if(c.siteQQText111){
  if(!c.forceCoreDelivery||!c.skipQueue||!c.assertDirectAdapterHandoff||!c.onPlatformSendDispatch)throw Error("Missing proactive boundary");
  c.assertDirectAdapterHandoff();
  c.siteQQText111({
    channel:r,accountId:a,to:p,sessionKey:y?.sessionKey??c.sessionKey,agentId:l,
    direct:i?.id==="qqbot" && i?.outbound?.deliveryMode==="direct" && !i.actions?.handleAction,
    text:m.message,replyTo:x?.replyToId??b,threadId:v,dryRun:o,
    media:Boolean(m.mediaUrl||m.mediaUrls?.length||C?.mediaUrl||C?.mediaUrls?.length||C?.audioAsVoice||m.asVoice),
    unsafe:!C || C.text!==m.message || C.presentation!=null || C.interactive!=null || C.channelData!=null ||
      C.replyToId!=null || C.replyToCurrent || m.silent || n.buffer!=null || n.filePath!=null || n.media!=null
  });
}else if(!o){const e=c.sessionKey?.trim();`],
    // A scheduled event ID is not a reply target. Leave explicit references
    // observable to the gate, which rejects them. Never mutate the caller.
    ["const _=resolveAndApplyOutboundReplyToId(n,{channel:r,toolContext:c.toolContext,",
     'const _=resolveAndApplyOutboundReplyToId(n,{channel:r,toolContext:typeof c.siteQQText111==="function"&&r==="qqbot"&&c.toolContext?{...c.toolContext,replyToMode:"off"}:c.toolContext,'],
  ],
};

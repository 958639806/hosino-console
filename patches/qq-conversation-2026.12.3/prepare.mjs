// Offline transformer for the pinned 12.3 gate and QQ connector. This script never edits its inputs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hash, MARK } from "../../conversation-lab.mjs";
const here=path.dirname(fileURLToPath(import.meta.url));
const bases = {
  "index.js":"5c836084ef798ff4219087a9fee58408dfa316bfbf4c0d8df528a57161401b86",
  "index.cjs":"37b4d90a789146047d03014089d303d8d6f0a053062748f67d68307959f0b354",
  "order-state.mjs":"35c4efac73fb86eda66402be918e9651605f6301bb0806018a372b5a53e6d161",
  "package.json":"7bc01e8c9961ff1646c06c9f6b446a4b16d1329ac6b0113e25be572e0d31f9be",
  "private-companion.mjs":"d87cae485c6211b5656d8706039fd3c800ffc0ae2807262129a519a6df4b15b4",
  "fun-context.mjs":"f0211fdf74a0a27a984d4330e2939ead1c492ba9a6f73117f33622bcb5016d29",
};
function sub(text, old, replacement) {
  if (text.split(old).length!==2) throw Error("Unexpected or ambiguous integration point: "+old.slice(0,50));
  return text.replace(old,()=>replacement);
}
export function gatePatch(source) {
  let out=sub(source,'import { createOrderState } from "./order-state.mjs";',`import { createOrderState } from "./order-state.mjs";
import { createConversationRuntime, bridgeKey } from "./conversation-runtime.mjs";
import { OWNER as labOwner } from "./private-companion.mjs"; // ${MARK}`);
  out=sub(out,'    registerControlledMediaJobs(api, log, {}, order);',`    const lab = createConversationRuntime({
      dir:path.join(mediaCfg().workspace,"fun"), owner:labOwner, getFun:()=>hsFun, getPc:()=>hsPc,
    });
    globalThis[bridgeKey]?.stop?.();
    Object.defineProperty(globalThis,bridgeKey,{value:lab, configurable:true});
    api.on("gateway_stop",()=>{ if(globalThis[bridgeKey]===lab) delete globalThis[bridgeKey]; lab.stop(); });
    api.on("message_sent",(event,ctx)=>{lab.sent(event,ctx);});
    registerControlledMediaJobs(api, log, {}, order);`);
  const dispatch='        if ((!channels.has(channel) && !sk.includes("qqbot")) || !(event.isGroup || isGroupSessionKey(sk))) return;';
  out=sub(out,dispatch,`        if (sk==="agent:main:main" && channels.has(channel)) return lab.dispatch(event,ctx);
${dispatch}`);
  const onDispatch='        try { hsFun?.onDispatch(event, ctx); }';
  out=sub(out,onDispatch,`        if (channels.has(channel)) {
          const decision=lab.dispatch(event,ctx);
          if (decision?.handled) return decision;
        }
${onDispatch}`);
  out=sub(out,'        let funP = ""; try {',`        const labHint=lab.prompt(_event,ctx);
        let funP = ""; try {`);
  out=sub(out,'hsFun?.hintPrivate?.(sk, ctx, { addressed: true, senderId:', 'hsFun?.hintPrivate?.(sk, ctx, { ...(labHint ? lab.choices(ctx) : {}), addressed: true, senderId:');
  out=sub(out,'        const hint = [pcH, funP].filter(Boolean).join("\\n");',`        const hint = [pcH, funP, labHint].filter(Boolean).join("\\n");`);
  out=sub(out,'      try { const hsFh = hsFun?.hint(sk, ctx, { addressed: addressed || ownerNeedsReply });',`      const labHint=lab.prompt(_event,ctx,row);
      try { const hsFh = hsFun?.hint(sk, ctx, { ...(labHint ? lab.choices(ctx) : {}), addressed: addressed || ownerNeedsReply });`);
  out=sub(out,'      if (stableWrapper) return {',`      if (labHint) hint += (hint ? "\\n" : "") + labHint;
      if (stableWrapper) return {`);
  out=sub(out,'      if (!isGroupSessionKey(sk)) return;\n      const p = event.payload || {};',`      if (!isGroupSessionKey(sk)) return lab.sending(event,ctx);
      const p = event.payload || {};`);
  out=sub(out,'        return { cancel: true, reason: "qq-group-standby-text" };\n      }\n    });',`        return { cancel: true, reason: "qq-group-standby-text" };
      }
      return lab.sending(event,ctx);
    });`);
  return out;
}
export function personaPatch(source) {
  // Only replace a duplicate legacy hint on the exact turn that received its more specific counterpart.
  let out=sub(source,'if (hlokp("lifeDay"))','if (!info.labLife && hlokp("lifeDay"))');
  out=sub(out,'if (hlokp("favourTone"))','if (!info.labTone && hlokp("favourTone"))');
  out=sub(out,'if (hlok("favourTone"))','if (!info.labTone && hlok("favourTone"))');
  const groupRule='    const hlok = (f) => hlOn(H, f, gk)';
  out=sub(out,groupRule,'    if (info.labQuiet) return "";\n'+groupRule);
  const privateRule='      const rules = [];\n      const hlokp =';
  return sub(out,privateRule,'      if (info.labQuiet) return "";\n'+privateRule);
}
export function connectorPatch(source) {
  const ingress='  bot.use(__hsPcIngress());';
  let out=sub(source,ingress,`  // ${MARK}. All normal permissions, commands and the original private batcher run first.
  bot.use(__hsPcIngress());`);
  const anchor='  const __qqLegacyGuard = concurrencyGuard({';
  out=sub(out,anchor,`  bot.use(async(ctx,next)=>{
    if (ctx.message?.kind==="c2c" && process.env.OPENCLAW_HOSINO_PC!=="0") {
      let merged;
      try { merged=await globalThis[Symbol.for("hosino.qqConversation.v1")]?.privateIngress(ctx,account.accountId); } catch {}
      if (merged===true) { ctx.stop("hosino-qq-conversation-merged"); return; }
    }
    return await next();
  });
${anchor}`);
  const anchor2='  const qqMediaShare = siteQQMediaShare(params);';
  out=sub(out,anchor2,`  try {
    const lab=globalThis[Symbol.for("hosino.qqConversation.v1")];
    if (lab && !ctx.state.mergedMessages && !ctx.state.__hsPcMerged && !ctx.state.quote && !envelope.quote &&
        !msg.refMsgIdx && !msg.attachments?.length && !msg.raw?.attachments?.length && !processed?.orderedMediaFacts?.length &&
        msg.messageId===envelope.messageId && msg.senderId===envelope.senderId && route.accountId===envelope.accountId &&
        msg.content===assembled.rawBody && (msg.kind==="c2c" ? siteQQCurrentPrivateText(params)===msg.messageId :
         msg.kind==="group" && msg.groupOpenid===envelope.groupId && msg.raw?.author?.member_openid===msg.senderId &&
         msg.raw?.id===msg.messageId && msg.raw?.group_openid===msg.groupOpenid &&
         (msg.raw.message_type==null || msg.raw.message_type===0))) {
      lab.attest({account:route.accountId,session:route.sessionKey,sender:msg.senderId,id:msg.messageId,
        text:assembled.rawBody,kind:msg.kind==="c2c"?"private":"group"});
    }
  } catch {}
${anchor2}`);
  const signal='try { globalThis[Symbol.for("hosino.qqConversation.v1")]?.output(route.accountId,route.sessionKey,envelope.messageId); } catch {}';
  const send='      const trace = __qqSendTraceStart(ctx, method, args[2]);';
  out=sub(out,send,`      ${signal}
${send}`);
  const delivery='  const deliverState = {\n    ctx: deliverCtx,';
  out=sub(out,delivery,`  if (streamingController || deliverCtx.debouncer || deliveredTexts?.size || deliveredMediaUrls?.size) { ${signal} }
  const deliverState = {
    ctx: deliverCtx,`);
  const confirmed='  try { Promise.resolve(frame.sink(event)).catch(()=>{}); } catch {}';
  return sub(out,confirmed,`${confirmed}
  try { globalThis[Symbol.for("hosino.qqConversation.v1")]?.sent(
    {to:target,sessionKey:origin.sessionKey,runId:origin.sourceId,content:text,success:true},
    {channelId:"qqbot",accountId:origin.accountId,runId:origin.sourceId,sessionKey:origin.sessionKey});
  } catch {}`);
}
export function build(input,output) {
  const source={};
  for (const [file,sha] of Object.entries(bases)) {
    const b=fs.readFileSync(path.join(input,file));
    if (hash(b)!==sha) throw Error("Baseline changed, stop and review "+file);
    source[file]=b.toString();
  }
  const targets={
    "gate/index.js":gatePatch(source["index.js"]),
    "gate/fun-context.mjs":personaPatch(source["fun-context.mjs"]),
    "connector/dist/index.cjs":connectorPatch(source["index.cjs"]),
    "gate/conversation-lab.mjs":fs.readFileSync(path.join(here,"../../conversation-lab.mjs"),"utf8"),
    "gate/conversation-rps.mjs":fs.readFileSync(path.join(here,"../../conversation-rps.mjs"),"utf8"),
    "gate/conversation-social.mjs":fs.readFileSync(path.join(here,"../../conversation-social.mjs"),"utf8"),
    "gate/conversation-etiquette.mjs":fs.readFileSync(path.join(here,"conversation-etiquette.mjs"),"utf8"),
    "gate/conversation-policy.mjs":fs.readFileSync(path.join(here,"conversation-policy.mjs"),"utf8"),
    "gate/conversation-opinions.mjs":fs.readFileSync(path.join(here,"../../conversation-opinions.mjs"),"utf8"),
    "gate/opinion-store.mjs":fs.readFileSync(path.join(here,"../../opinion-store.mjs"),"utf8"),
    "gate/conversation-runtime.mjs":sub(sub(fs.readFileSync(path.join(here,"conversation-runtime.mjs"),"utf8"),
      '"../../conversation-lab.mjs"','"./conversation-lab.mjs"'),'"../../opinion-store.mjs"','"./opinion-store.mjs"'),
  };
  // A dedicated, empty local output directory avoids clobbering a checker or an installation.
  fs.mkdirSync(output,{recursive:false,mode:0o700});
  const digests={};
  for (const [file,text] of Object.entries(targets)) {
    const dest=path.join(output,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true,mode:0o700});
    fs.writeFileSync(dest,text,{flag:"wx",mode:0o600});
    digests[file]=hash(text);
  }
  fs.writeFileSync(path.join(output,"manifest.json"),JSON.stringify({bases,digests},null,2)+"\n",{flag:"wx",mode:0o600});
  return digests;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if (process.argv.length!==4) throw Error("Usage: node prepare.mjs LOCAL_INPUT NEW_LOCAL_OUTPUT");
  console.log(build(process.argv[2],process.argv[3]));
}

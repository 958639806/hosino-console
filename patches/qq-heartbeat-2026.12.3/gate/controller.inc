// The timer only requests a source-bound plugin event. Normal replies and
// keepalive turns never supply the authority for an unsolicited message.
function createProactive111(api, owner, groupKeys) {
  const bySession = new Map(), byRun = new Map();
  const blocked = () => ({ block:true, blockReason:"Proactive event cannot perform this action." });
  const denied = () => ({ cancel:true, reason:"qq-proactive-boundary" });
  const none = (reason) => ({reason,executed:false,hinted:false,sent:false,attempted:false});
  const terminal = new Set(["aborted","busy","rejected","failed","timeout","config_changed","runtime_unavailable","target_unavailable"]);
  let stopped = false;
  function targetFor(sk) {
    if (sk === "agent:main:main") return "qqbot:c2c:" + owner;
    const m = /^agent:main:qqbot:group:([a-f0-9]{32})$/.exec(sk);
    if (m && groupKeys?.has(sk)===true) return "qqbot:group:" + m[1].toUpperCase();
  }
  function inScope(sk) {
    try {
      if (stopped || !targetFor(sk)) return false;
      const c = api.runtime.config.current();
      const p = c?.plugins?.entries, gate = p?.["qq-group-followup-gate"], q = c?.channels?.qqbot;
      if (c?.plugins?.enabled === false || gate?.enabled !== true || q?.enabled !== true ||
          p?.["openclaw-qqbot"]?.enabled===false || q?.accounts != null || q?.defaultAccount != null ||
          p?.["qq-group-owner-guard"]?.enabled!==true || p["qq-group-owner-guard"].config?.unifiedTools?.enabled!==true) return false;
      if (sk === "agent:main:main") return q.dmPolicy === "allowlist" && Array.isArray(q.allowFrom) &&
        q.allowFrom.some(x => typeof x === "string" && x.toUpperCase() === owner.toUpperCase());
      if (q.groupAllowFrom!=null || !q.groups || typeof q.groups!=="object" || Array.isArray(q.groups) ||
          q.groups["*"]?.allowFrom!=null) return false;
      const k=sk.slice(-32), auth=p?.["qq-group-owner-guard"], allow=auth?.config?.unifiedTools;
      if (auth?.enabled!==true || allow?.enabled!==true || !Array.isArray(allow.groups) ||
          !allow.groups.some(v => typeof v==="string" && v.toLowerCase()===k)) return false;
      const rooms=Object.entries(q.groups??{}).filter(([key])=>key.toLowerCase()===k);
      return q.groupPolicy === "open" && rooms.length===1 && !!rooms[0][1] && typeof rooms[0][1]==="object" &&
        !Array.isArray(rooms[0][1]) && rooms[0][1].allowFrom==null && rooms[0][1].enabled!==false &&
        q.groups?.["*"]?.enabled!==false;
    } catch { return false; }
  }
  function available(sk) {
    try { return inScope(sk) && typeof api.runtime.system?.qqProactiveEvent?.prepare==="function"; }
    catch { return false; }
  }
  function update(s, patch) {
    Object.assign(s.status,patch);
    try { s.observe?.({...s.status}); } catch { /* status cannot grant authority */ }
  }
  function close(s, cause) {
    if (s.closed) return;
    s.closed=true;
    s.cause=terminal.has(cause)?cause:"config_changed";
    try { s.controller.abort(); } catch {}
    try { Promise.resolve(s.receipt?.cancel?.()).catch(()=>{}); } catch {}
    s.notify?.();
  }
  function eligible(s) {
    if (s.closed || stopped || s.controller.signal.aborted || bySession.get(s.sk)!==s) return false;
    if (Date.now()>=s.deadline) { close(s,"timeout"); return false; }
    try {
      if (s.check()!=="" || !available(s.sk)) { close(s,"config_changed"); return false; }
    } catch { close(s,"config_changed");return false; }
    return true;
  }
  const eventId111 = /^qq-proactive:[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
  const recent = new Map();
  function retire(id) {
    if (typeof id!=="string" || !id) return;
    const at=Date.now();
    for (const [k,expiry] of recent) if (expiry<=at) recent.delete(k);
    recent.set(id,at+15*60000);
    while (recent.size>128) recent.delete(recent.keys().next().value);
  }
  const retired = id => !!id && recent.get(id)>Date.now();
  const marked = ctx => ctx?.inputProvenance?.kind==="internal_system" &&
    ctx.inputProvenance?.sourceTool==="plugin" && eventId111.test(ctx.inputProvenance?.runId);
  const marker = ctx => ctx?.trigger==="event" && marked(ctx);
  function hookRow(ctx,e) {
    const row=byRun.get(ctx?.runId) ?? byRun.get(e?.runId);
    // A nested run cannot use another live run's id or receipt.
    // No session-only fallback. A missing runId requires the exact live execution context.
    if (bySession.size) {
      for (const s of bySession.values()) if (s.executing?.()===true) return s;
    }
    return row;
  }
  function belongs(ctx,e) {
    return Boolean(marked(ctx) || hookRow(ctx,e) || retired(ctx?.runId) || retired(e?.runId));
  }
  function sameTo(s,to) {
    if (typeof to!=="string" || !/^(?:qqbot:)?(?:group|c2c):[0-9a-f]{32}$/i.test(to)) return false;
    return to.replace(/^(?:qqbot:)?/i,"qqbot:").toLowerCase()===s.target.toLowerCase();
  }
  function samePeer(s,to) {
    return sameTo(s,to) || (typeof to==="string" && s.sk!=="agent:main:main" && to.toLowerCase()===s.sk.slice(-32));
  }
  function agentChannel(s,ctx) {
    // Agent hooks project a conversation id into channelId. Outbound hooks project a channel name.
    if (ctx.channelId!=null && ctx.channelId!=="qqbot" && !samePeer(s,ctx.channelId)) return false;
    return ["channel","messageProvider"].every(k=>ctx[k]==null || ctx[k]==="qqbot") &&
      (ctx.requester?.channel==null || ctx.requester.channel==="qqbot") &&
      (ctx.requester?.accountId==null || ctx.requester.accountId==="default");
  }
  function matching(s,ctx,e) {
    for (const v of [ctx,e]) {
      if (!v) continue;
      if (v.jobId!=null || v.sandboxed || v.trigger!=null && v.trigger!=="event" ||
          v.inputProvenance!=null && (!marked(v) || v.inputProvenance.runId!==s.eventId) ||
          v.sessionKey!=null && v.sessionKey!==s.sk || v.sessionId!=null && v.sessionId!==s.sessionId ||
          v.runId!=null && v.runId!==s.runId || v.agentId!=null && v.agentId!=="main" ||
          v.accountId!=null && v.accountId!=="default") return false;
    }
    return true;
  }
  function hint(ctx) {
    if (!marker(ctx)) return;
    const s=bySession.get(ctx.sessionKey);
    if (!s || !s.admitted || s.eventId!==ctx.inputProvenance.runId) {
      if (!byRun.has(ctx.runId)) retire(ctx.runId);
      return;
    }
    const id=ctx.runId;
    if (ctx.agentId!=="main" || ctx.sessionId!==s.sessionId || typeof id!=="string" || !id.trim() ||
        ctx.sandboxed || ctx.jobId!=null || !agentChannel(s,ctx) || ctx.accountId!=null && ctx.accountId!=="default" ||
        retired(id) || (s.runId && s.runId!==id) || (byRun.has(id)&&byRun.get(id)!==s)) {
      close(s,"rejected");return;
    }
    if (!eligible(s)) return;
    s.runId=id;byRun.set(id,s);
    if (!s.executing) {
      try {
        s.executing=s.bind(id,(stage,facts,data)=>verify111(s,stage,facts,data));
        if (typeof s.executing!=="function") {close(s,"rejected");return;}
      } catch {close(s,"rejected");return;}
    }
    if (!s.status.hinted) update(s,{executed:true,hinted:true});
    return {appendContext:s.line};
  }
  function textOnly(t) {
    return typeof t==="string" && t.trim().length>0 && t.length<=500 &&
      !/(?:[\x00-\x1f\x7f<>＜＞【】]|(?:MEDIA|voice|语音|文件|视频)\s*[:：]|!\[|\[\[|&&|(?:^|\s)(?:NO_REPLY|HEARTBEAT_OK|SILENT)(?:\s|$)|\[CQ:|file:\/\/|@(?:all|everyone|全体成员))/iu.test(t);
  }
  function messageParams(s,args) {
    if (!args || typeof args!=="object" || Array.isArray(args) ||
        Object.getPrototypeOf(args)!==Object.prototype ||
        Reflect.ownKeys(args).some(k=>!["action","message","target","to","channel","accountId","final"].includes(k) ||
          !Object.hasOwn(Object.getOwnPropertyDescriptor(args,k),"value")) ||
        !Object.hasOwn(args,"action") || !Object.hasOwn(args,"message") ||
        args.action!=="send" || !textOnly(args.message) || !(Object.hasOwn(args,"target")||Object.hasOwn(args,"to")) ||
        ["target","to"].some(k=>Object.hasOwn(args,k)&&!sameTo(s,args[k])) ||
        (args.channel!=null && args.channel!=="qqbot") || (args.accountId!=null && args.accountId!=="default") ||
        (args.final!=null && typeof args.final!=="boolean")) return false;
    return true;
  }
  // The tool wrapper may have lost inputProvenance. The host combines it with the
  // bound prompt, the approved toolCallId and the final in-process send scope.
  function verify111(s,stage,facts,data) {
    if (!s.admitted || !s.status.hinted || !s.attempted || !s.callId || s.veto ||
        s.closed || s.eventId!==facts?.id || s.runId!==facts.runId ||
        s.sessionId!==facts.sessionId || s.sk!==facts.sessionKey || s.callId!==facts.toolCallId) return false;
    if (s.receipted) return stage==="current";
    if (!eligible(s)) return false;
    if (stage==="authorized") {
      if (s.authorized || !messageParams(s,data) || data.message!==s.content) return false;
      s.authorized=true;
      return true;
    }
    if (!s.authorized) return false;
    if (stage==="current") return true;
    if (stage==="route") {
      if (s.resolved || data?.channel!=="qqbot" || data?.accountId!=="default" ||
          !sameTo(s,data.to) || data.text!==s.content || data.sessionKey!==s.sk || data.agentId!=="main" ||
          data.threadId!=null || data.replyTo!=null || data.dryRun || data.direct!==true ||
          data.media || data.unsafe || !textOnly(data.text)) return false;
      s.resolved=true;
      return true;
    }
    if (stage==="platform") {
      if (!s.resolved || !s.sending || s.platform || s.executing?.()!==true) return false;
      s.platform=true;
      update(s,{platformAttempted:true});
      return true;
    }
    return false;
  }

  function tool(e,ctx) {
    const s=hookRow(ctx,e);
    if (!s) return belongs(ctx,e)?blocked():undefined;
    try {
      if (!eligible(s) || !matching(s,ctx,e) || !s.status.hinted || !s.runId ||
          ctx?.runId!==s.runId || ctx?.sessionKey!==s.sk || ctx?.agentId!=="main" || !agentChannel(s,ctx) ||
          s.attempted || e.toolName!=="message" || ctx.toolName && ctx.toolName!=="message") return blocked();
      // Only a bound Message call counts. A rejected preflight grants no authority.
      s.messageRejected=true;
      if (!messageParams(s,e.params) ||
          e.toolCallId!=null && ctx.toolCallId!=null && e.toolCallId!==ctx.toolCallId) return blocked();
      s.messageRejected=false;
      s.attempted=true;s.content=e.params.message;s.callId=e.toolCallId??ctx.toolCallId;
      update(s,{attempted:true,sent:null});
    } catch { return blocked(); }
  }
  function outbound(s,e,ctx) {
    return matching(s,ctx,e) && ctx?.channelId==="qqbot" && ctx.accountId==="default" &&
      (e.sessionKey??ctx.sessionKey)===s.sk && sameTo(s,e.to) && e.content===s.content && textOnly(e.content) &&
      (ctx.conversationId==null || samePeer(s,ctx.conversationId)) &&
      (e.metadata?.channel==null || e.metadata.channel==="qqbot") &&
      (e.metadata?.accountId==null || e.metadata.accountId==="default") &&
      (e.metadata?.mediaUrls==null || Array.isArray(e.metadata.mediaUrls)&&e.metadata.mediaUrls.length===0) &&
      e.replyToId==null && e.threadId==null && e.mediaUrl==null && e.mediaUrls==null;
  }
  function sending(e,ctx) {
    const s=hookRow(ctx,e);
    if (!s) return belongs(ctx,e)?denied():undefined;
    if (s.sending || s.veto || !s.attempted || !s.resolved || s.executing?.()!==true || !eligible(s) || !outbound(s,e,ctx)) {
      if (!s.sending && !s.platform) s.veto=true;
      return denied();
    }
    s.sending=true;
  }
  function receipt(s,ok) {
    if (s.receipted || s.veto || s.closed || !s.attempted || !s.platform) return;
    s.receipted=true;
    // A failed adapter callback (including an empty id) cannot prove that QQ never received it.
    update(s,ok ? {reason:"delivered",sent:true,executed:true} :
      {reason:"unconfirmed",sent:null,executed:true,transportFailed:true});
  }
  function trueId(id) {
    return typeof id==="string" && id.trim()===id && id.length>0 &&
      !/^(?:unknown|pending|none|null|undefined|0|queued|sent|dry[-_]?run|no[-_]?id)$/i.test(id);
  }
  function sent(e,ctx) {
    const s=hookRow(ctx,e);
    if (!s || !outbound(s,e,ctx) || typeof e.success!=="boolean" ||
        (ctx.messageId!=null && ctx.messageId!==e.messageId) ||
        (e.success && (!trueId(e.messageId) || e.error || ctx.error))) return;
    receipt(s,e.success);
  }
  function after(e,ctx) {
    const s=hookRow(ctx,e);
    if (!s || s.closed || s.veto || !s.attempted || !s.callId || !matching(s,ctx,e) ||
        !agentChannel(s,ctx) || (ctx?.sessionKey??e.sessionKey)!==s.sk ||
        (ctx?.sessionId??e.sessionId)!==s.sessionId || (ctx?.agentId??e.agentId)!=="main" ||
        (e.toolCallId??ctx?.toolCallId)!==s.callId || ctx?.toolCallId!=null && ctx.toolCallId!==s.callId ||
        e.toolName!=="message" || ctx?.toolName!=null && ctx.toolName!=="message" || ctx?.error || e.error || e.result?.isError ||
        !messageParams(s,e.params) || s.content!==e.params.message) return;
    const f=e.result?.details?.messageDelivery;
    if (f?.status==="settled" && f.partialDelivery===false && trueId(f.primaryPlatformMessageId)) {
      if (!s.platform) return;
      receipt(s,true);
    }
  }

  function cancel(sk){ const s=bySession.get(sk); if(s)close(s,"aborted"); }
  function stop(){stopped=true;for(const s of bySession.values())close(s,"aborted");}
  async function run({sk,target,line,timeoutMs,check,observe}) {
    if (targetFor(sk)!==target || !target || typeof line!=="string" || !line ||
        timeoutMs!==(sk==="agent:main:main"?90000:60000) || typeof check!=="function")return none("rejected");
    if (!available(sk))return none("runtime_unavailable");
    if (bySession.has(sk))return none("busy");
    const s={sk,target,line,check,observe,controller:new AbortController(),status:{...none("pending"),sent:null},deadline:Date.now()+timeoutMs};
    const canceled=new Promise(r=>{s.notify=()=>r(null);});
    bySession.set(sk,s);
    const timer=setTimeout(()=>close(s,"timeout"),timeoutMs);timer.unref?.();
    const current=()=>{if(!eligible(s))throw new Error("proactive invalidated");};
    const summary=reason=>{
      const attempted=!!s.platform;
      return {...s.status,attempted,
      reason:s.receipted?s.status.sent?"delivered":"unconfirmed":attempted?"unconfirmed":reason,
      sent:s.receipted?s.status.sent:attempted?null:false};
    };
    try {
      current();
      const ticket=await Promise.race([api.runtime.system.qqProactiveEvent.prepare({sessionKey:sk,signal:s.controller.signal}),canceled]);
      if (!ticket || !eventId111.test(ticket.eventId) || typeof ticket.sessionId!=="string" ||
          !ticket.sessionId.trim() || ticket.sessionId.length>512 || ticket.sessionId!==ticket.sessionId.trim() ||
          typeof ticket.start!=="function")return summary(s.cause??"target_unavailable");
      if (typeof ticket.bind!=="function") return summary("runtime_unavailable");
      s.bind=ticket.bind;
      s.sessionId=ticket.sessionId;s.eventId=ticket.eventId;
      current();
      s.receipt=ticket.start();
      if (!s.receipt?.accepted || !s.receipt?.settled) {close(s,"failed");return summary("failed");}
      const settled=Promise.resolve(s.receipt.settled).catch(()=>null);
      const admission=await Promise.race([s.receipt.accepted,canceled]);
      if (admission?.ok!==true) {close(s,s.cause??"rejected");return summary(s.cause);}
      s.admitted=true;
      const result=await Promise.race([settled,canceled]);
      if (result?.executionStarted===true)s.status.executed=true;
      if (s.cause)return summary(s.cause);
      if (result?.status!=="completed")return summary(result?.status==="cancelled"?"aborted":"failed");
      if (result.deliveryAmbiguous || result.delivered || result.deliveryAttempted)return summary("unconfirmed");
      // The ticket can complete silently after a failed tool. Only platform handoff counts as an attempt.
      if (!s.platform && (s.messageRejected || s.attempted))return summary("failed");
      return summary(s.status.hinted && result.deliverySuppressionReason==="silent"?"silent":"completed");
    } catch {
      close(s,s.cause??(s.receipt?"failed":"target_unavailable"));
      return summary(s.cause);
    } finally {
      clearTimeout(timer);
      if (bySession.get(sk)===s)bySession.delete(sk);
      if (s.runId && byRun.get(s.runId)===s) {byRun.delete(s.runId);retire(s.runId);}
      s.closed=true;
      if (!s.controller.signal.aborted) s.controller.abort();
      s.line=undefined;s.content=undefined;s.bind=undefined;s.executing=undefined;
    }
  }
  return Object.freeze({available,inScope,run,hint,belongs,tool,sending,sent,after,cancel,stop});
}

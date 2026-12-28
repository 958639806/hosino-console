// Read-only evidence for one incoming QQ group message. Neither the current
// configuration nor a gap in the transcript can explain a historical decision.
import { createHash } from "node:crypto";
import { qqHistoryScope } from "./qq-reply-timing.mjs";
import { canonicalize } from "./qq-target-normalize.mjs";
import { createWhyJournal } from "./qq-why-journal.mjs";
import { canCorrelateQqId } from "./qq-latency-tail.mjs";

const sha = s => createHash("sha256").update(s, "utf8").digest("hex");
const groupKey = /^agent:main:qqbot:(?:default:)?group:([a-f0-9]{32})$/i;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const id = x => Number.isSafeInteger(x) && x >= 0 ? String(x) :
  typeof x === "string" && /^[^\s\x00-\x1f"'\\[\]]{1,256}$/.test(x) && x !== "unknown" ? x : null;
const stamp = x => Number.isSafeInteger(x) && x >= 1e12 && x < 1e13;
const blocks = m => Array.isArray(m?.content) ? m.content : [];
const meta = m => m?.__openclaw;
const isResult = b => ["tool_result", "toolResult"].includes(b?.type);
const isPlan = b => ["toolCall","toolcall","tool_use","toolUse","functionCall"].includes(b?.type);
const isSilentTool = name => typeof name === "string" && /^(?:[\w.-]{1,80}__)?stay_silent$/.test(name);
const incoming = m => m?.role === "user" && !(blocks(m).length && blocks(m).every(isResult));
const hasMedia = o => [o?.attachments,o?.mediaUrl,o?.mediaUrls].some(x=>Array.isArray(x) ? x.length : x != null && x !== "");
const truncated = m => m?.truncated===true || meta(m)?.truncated===true;
const direct = t => typeof t==="string" && /^(?:direct|dm|c2c|private)$/i.test(t);
const conflict = () => result("conflict");
function result(evidence, status="ok") {
  return {schema:1,status,evidence,outcome:evidence==="conflict" ? "conflict" : "unknown",
    ingress:"unknown",run:"unknown",decision:"unknown",delivery:"unknown",
    reason:null,toolFailed:null,preparation:null,ms:{start:null,first:null,ack:null}};
}

function compatible(m, group) {
  const h=meta(m), tr=h?.transport, sender=h?.senderIdentity;
  const dest = tr?.to == null ? null : canonicalize(tr.to);
  return ![tr?.chatType,sender?.chatType,h?.chatType].some(direct) &&
    (!dest || (dest.ok && dest.scope==="group" && dest.targetId.toLowerCase()===group)) &&
    [tr?.accountId,sender?.accountId].every(a=>a==null || a==="default") &&
    [tr?.channel,sender?.pluginId].every(c=>c==null || c==="qqbot");
}

function select(input) {
  const {sessionKey:key,session,raw,at}=input;
  const group=typeof key==="string" && groupKey.exec(key)?.[1].toLowerCase();
  if (!group) return result("missing","unsupported");
  const needle=id(input.messageId), validAt=(typeof at==="string" && /^\d{13}$/.test(at)) || stamp(at);
  if (!needle || !validAt || !Array.isArray(raw?.messages)) return result("missing","not_found");
  if (!session || session?.sessionId==null || raw.sessionId==null) return result("unavailable");
  const sid=raw.sessionId;
  if ((raw.sessionKey!=null && raw.sessionKey!==key) || session.key!==key || typeof sid!=="string" ||
      !uuid.test(sid) || sid!==session.sessionId || qqHistoryScope(key,session)!=="group" ||
      [session.chatType,session.origin?.chatType,session.deliveryContext?.chatType].some(direct) ||
      [session.deliveryContext?.accountId,session.delivery?.context?.accountId,session.lastAccountId,
       session.accountId,session.origin?.accountId].some(a=>a!=null && a!=="" && a!=="default")) return conflict();
  const rows=raw.messages;
  if (rows.length>1000) return result("incomplete");
  const i=rows.findIndex(m=>id(meta(m)?.id)===needle), trigger=rows[i];
  if (!incoming(trigger) || !stamp(trigger.timestamp) || Number(at)!==trigger.timestamp) return result("missing","not_found");
  const src=meta(trigger), transport=src.transport, run=transport?.messageId;
  if (transport?.channel!=="qqbot" || transport.accountId!=="default" || !id(run) || typeof run!=="string" ||
      !/^ROBOT[!-~]{1,251}$/.test(run) || !canCorrelateQqId(run))
    return result("missing","unsupported");
  if ((src.runId!=null && src.runId!==run) || !compatible(trigger,group)) return conflict();
  let end=i+1;
  while (end<rows.length && !incoming(rows[end]) && rows[end]?.role!=="system") end++;
  for (let j=0;j<rows.length;j++) {
    if (j===i) continue;
    const h=meta(rows[j]);
    if (id(h?.id)===needle || (incoming(rows[j]) && h?.transport?.messageId===run) ||
        ((j<i || j>=end) && h?.runId===run)) return conflict();
    if (j>i && j<end && (h?.runId!=null && h.runId!==run || !compatible(rows[j],group) ||
        h?.transport?.replyToId!=null && h.transport.replyToId!==run)) return conflict();
  }
  return {key,sid,group,run,triggerAt:trigger.timestamp,turn:rows.slice(i+1,end),
    hasTriggerRun:src.runId===run,sourceHash:sha(run).slice(0,16)};
}

// Deliberately do not inspect tool arguments, notes or user text. A successful
// tool invocation can still return a refusal. Its exact result is required.
function sentinel(m) {
  if (hasMedia(m) || truncated(m) || m?.isError===true || m?.is_error===true) return false;
  if (typeof m?.content==="string") return m.content.trim()==="NO_REPLY";
  const texts=blocks(m).filter(b=>b?.type==="text" && typeof b.text==="string");
  return texts.length===1 && texts[0].text.trim()==="NO_REPLY" &&
    blocks(m).every(b=>!hasMedia(b) && !truncated(b) && !b?.isError && !b?.is_error &&
      (b===texts[0] || b?.type==="thinking"));
}
function historyFacts(scope) {
  const calls=new Map(), results=new Map(), finals=[];
  let failed=false, modelError=false, ambiguous=false, silent=false, solo=null,refused=false;
  let identity=null,acceptedAt=null,silentAt=null;
  const validTime=at=>stamp(at) && at>=scope.triggerAt && at-scope.triggerAt<=180000;
  for (const [i,m] of scope.turn.entries()) {
    const exact=meta(m)?.runId===scope.run;
    if (m?.customType==="run-failed-before-reply" || truncated(m)) ambiguous=true;
    if (m?.role==="assistant") {
      if (m.model==="delivery-mirror" || !exact || !validTime(m.timestamp)) {
        ambiguous=true;continue;
      }
      if (m.stopReason==="error") modelError=true;
      if (["aborted","cancelled","canceled","length","content_filter"].includes(m.stopReason) ||
          m.isError===true || m.is_error===true || blocks(m).some(b=>!isResult(b) &&
            (truncated(b) || b?.isError===true || b?.is_error===true)))
        ambiguous=true;
      for (const b of blocks(m).filter(isPlan)) {
        const cid=id(b.id);
        if (!cid || calls.has(cid) || truncated(b)) { ambiguous=true;continue; }
        calls.set(cid,{silent:isSilentTool(b.name),i,at:m.timestamp});
      }
      if (hasMedia(m) || typeof m.content==="string" && m.content.trim() || blocks(m).some(b=>
          hasMedia(b) || (!isPlan(b) && !isResult(b) && b?.type!=="thinking" &&
            !(b?.type==="text" && typeof b.text==="string" && !b.text.trim())))) finals.push(m);
    }
    const tools=m?.role==="toolResult" ? [m] : blocks(m).filter(isResult);
    for (const t of tools) {
      const cid=id(t.toolCallId??t.tool_use_id), plan=calls.get(cid);
      if (!plan || !exact || results.has(cid) || plan.i>=i || truncated(m) || truncated(t) ||
          !validTime(m.timestamp) || m.timestamp<plan.at) { ambiguous=true;continue; }
      const err=(t.isError===true || t.is_error===true);
      if (err) failed=true;
      if (plan.silent && blocks(t).some(b=>truncated(b) || b?.isError || b?.is_error)) {
        ambiguous=true;
        continue;
      }
      const status=t.details?.status;
      if (plan.silent && (err || status!==undefined && status!=="silent")) refused=true;
      results.set(cid,plan.silent && !err && (t.toolName==null || isSilentTool(t.toolName)) &&
        (status==="silent" || (status==null && sentinel(t))));
      if (results.get(cid)) acceptedAt=m.timestamp;
    }
  }
  const accepted=[...results.values()].filter(Boolean).length;
  if (!ambiguous && finals.length<=1) {
    const only=finals[0];
    const plain=only && !blocks(only).some(isPlan) && sentinel(only);
    if (!modelError && !refused && accepted<=1 && (plain || (!only && accepted===1))) {
      silent=true;silentAt=only?.timestamp??acceptedAt;
    }
    if (only && !plain && id(meta(only)?.id)) {
      solo=id(meta(only).id);
      identity=sha(JSON.stringify([solo,only.timestamp,id(meta(only)?.transport?.messageId)]));
    }
  }
  return {failed,modelError,ambiguous,silent,silentAt,solo,identity,hasRows:scope.turn.length>0,hasTools:calls.size>0 || results.size>0,
    hasOutput:finals.some(m=>!sentinel(m))};
}

function readAudit(report,scope) {
  const events=report?.events;
  if (!Array.isArray(events) || events.length>=32 || report.nextCursor || report.hasMore===true)
    return {evidence:"incomplete"};
  const agents=[],tools=[];
  for (const row of events) {
    if (!["agent_run","tool_action"].includes(row?.kind)) continue;
    if (row.sessionKey!==scope.key || row.sessionId!==scope.sid || row.agentId!=="main" ||
        row.runId!==scope.run || !stamp(row.occurredAt)) return {evidence:"conflict"};
    (row.kind==="agent_run"?agents:tools).push(row);
  }
  if (!agents.length) return {evidence:tools.length?"incomplete":"missing"};
  const start=agents.find(a=>a.action==="agent.run.started" && a.status==="started");
  const end=agents.find(a=>a.action==="agent.run.finished");
  if (!start || agents.length!==(end?2:1) || start.occurredAt<scope.triggerAt-1500 ||
      start.occurredAt-scope.triggerAt>120000 || end && (end.occurredAt<start.occurredAt ||
      end.occurredAt-start.occurredAt>180000)) return {evidence:"conflict"};
  if (tools.some(t=>t.occurredAt<start.occurredAt || end && t.occurredAt>end.occurredAt+150))
    return {evidence:"conflict"};
  const status=end?.status;
  if (end && !["failed","succeeded","cancelled","skipped","blocked"].includes(status)) return {evidence:"incomplete"};
  return {evidence:"matched",start:start.occurredAt,end:end?.occurredAt??null,
    run:!end ? "started" : ["failed","succeeded"].includes(status) ? status : "unknown",
    blocked:status==="blocked",hasTools:tools.length>0,toolsComplete:tools.length>0 && tools.every(t=>t.status==="succeeded"),
    toolFailed:tools.some(t=>t.status==="failed"),
    toolDenied:tools.some(t=>isSilentTool(t.toolName) && ["failed","denied","blocked","cancelled"].includes(t.status))};
}

// File timestamps can widen a bounded search, but never prove a gateway
// instance or establish that QQ received a response.
async function fileHint(logs,scope,refresh) {
  if (!logs) return {};
  try {
    const log=await (refresh ? logs.refresh({manual:true}) : logs.refresh());
    if (!["ready","partial"].includes(log?.status)) return {};
    const rows=logs.recordsFor(scope.run,scope.triggerAt), origins=new Set();
    if (!Array.isArray(rows) || rows.length>48) return {};
    for (const r of rows) {
      const prefix=r?.prefix??"";
      if (typeof prefix!=="string" || prefix.length>256 || /[\r\n\0]/.test(prefix)) continue;
      const explicit=[...prefix.matchAll(/\[qqbot(?::|\]\s*\[)([^\]]+)\]/gi)];
      if (r?.id!==scope.run || r.phase!=="received" || !stamp(r.at) ||
          typeof r.group!=="string" || ![scope.group,scope.group.slice(0,6)].includes(r.group.toLowerCase()) ||
          (r.accountId!=null && r.accountId!=="default") ||
          explicit.some(m=>m[1]!=="default") || (!explicit.length && r.accountId!=="default") ||
          !Number.isSafeInteger(r.elapsed) || r.elapsed<0 || r.elapsed>50) continue;
      origins.add(r.at-r.elapsed);
    }
    return origins.size>1 ? {conflict:true} : {receivedAt:origins.values().next().value};
  } catch { return {}; }
}
function conclude(data) {
  if (data.evidence==="conflict") return conflict();
  if (data.delivery==="confirmed") data.outcome="confirmed";
  else if (data.decision==="blocked") data.outcome="blocked";
  else if (data.decision==="silent") data.outcome="silent";
  else if (data.delivery==="unconfirmed") data.outcome="unconfirmed";
  else if (data.run==="failed") data.outcome="run_failed";
  else if (data.toolFailed) data.outcome="tool_failed";
  else if (data.delivery==="not_attempted") data.outcome="not_attempted";
  else if (data.run==="started") data.outcome="started";
  else if (data.run==="succeeded") data.outcome="completed";
  return data;
}

// A no-ack verdict is never synthesized from an error, a successful tool
// action or a missing message. Join only facts belonging to this exact run.
function combine(facts,a,j,receipt) {
  if (a.evidence==="conflict" || j.evidence==="conflict") return conflict();
  const out=result(a.evidence==="matched" ? j.evidence : a.evidence);
  const audit=a.evidence==="matched";
  if (audit) {
    out.run=a.run;
    if (a.blocked) {out.decision="blocked";out.reason="run_blocked";}
    out.toolFailed=a.toolFailed || facts.failed ? true : a.toolsComplete && a.end!=null ? false : null;
    if (a.run==="failed" && facts.modelError) out.reason="model_error";
    if (a.run==="succeeded" && facts.silent && !a.toolDenied &&
        facts.silentAt>=a.start-150 && facts.silentAt<=a.end+1000) out.decision="silent";
  }
  if (j.receivedAt!=null) out.ingress="received";
  // Preflight expiry predates dispatch. Any already-recorded continuation,
  // even a tool-only plan or a partial result, rules out that attribution.
  if (j.expired && (audit || facts.hasRows || receipt!=null)) return conflict();
  if (j.expired && a.evidence==="missing") {
    out.evidence="matched"; out.decision="blocked";out.delivery="not_attempted";out.reason="queue_expired";
  }
  if (!audit) {
    if (!j.expired) out.evidence=j.evidence==="matched" ? "incomplete" : j.evidence;
    return conclude(out);
  }
  if (j.evidence==="matched") {
    out.ms={start:j.start,first:j.first,ack:j.ack};
    out.preparation=j.prepared?true:null;
    if (j.listenSilent && a.run==="succeeded") {
      // This listener path settles before running a model or invoking tools.
      // A denied stay_silent, any recorded tool or response contradicts it.
      if (facts.hasOutput || facts.hasTools || facts.ambiguous || facts.modelError ||
          a.hasTools || j.sendError || j.ack!=null || j.first!=null) return conflict();
      out.decision="silent";
    }
    if (j.ack!=null) out.delivery="confirmed";
    else if (j.sendError) {
      out.reason="send_error";
      if (j.attempted) out.delivery="unconfirmed";
    }
    if (receipt!=null && receipt.at>=a.start && receipt.at>=j.receivedAt && receipt.at-j.receivedAt<=180000) {
      out.delivery="confirmed";
      if (receipt.conflict) out.evidence="incomplete";
      else out.ms.ack=out.ms.ack??(receipt.at-j.receivedAt);
      if (out.reason==="send_error") out.reason=null;
    }
  }
  if (out.decision!=="unknown" && (out.delivery==="confirmed" || out.delivery==="unconfirmed" || j.sendError)) return conflict();
  // A confirmed message may precede a different text fragment. Keep the
  // acknowledgement but never present a backward first-to-ACK interval.
  if (out.ms.ack!=null && out.ms.first!=null && out.ms.ack<out.ms.first) {
    out.ms.ack=null;
    out.evidence="incomplete";
  }
  if (facts.ambiguous && out.evidence==="matched") out.evidence="incomplete";
  return conclude(out);
}

export function createQqWhy({audit,logs,qqReplyTiming,gatewayUrl,readJournal,uid=process.getuid?.(),now=Date.now,groupAliasFor}={}) {
  const cache=new Map(),pending=new Map();
  const journal=createWhyJournal({gatewayUrl,uid,readJournal,now,groupAliasFor});
  async function load(scope,facts,input,slot) {
    const hintPending=fileHint(logs,scope,input.refresh===true);
    let a;
    try { a=readAudit(await audit({sessionKey:scope.key,runId:scope.run,limit:32}),scope); }
    catch { return result("unavailable"); }
    const hint=await hintPending;
    if (slot.cancelled) return result("unavailable");
    if (a.evidence==="conflict" || hint.conflict) return conflict();
    if (a.evidence==="incomplete") return result("incomplete");
    const j=await journal(scope,a,hint.receivedAt);
    if (slot.cancelled) return result("unavailable");
    // Historical user rows may omit runId. In that case require both the
    // audit's exact run ID and the process-bound SDK ingress. A prefix or an
    // adjacent assistant message is never a substitute for these two anchors.
    if (!scope.hasTriggerRun && (j.evidence!=="matched" || a.evidence!=="matched")) {
      const held=result(j.evidence==="matched" ? "incomplete" : j.evidence);
      if (j.receivedAt!=null) held.ingress="received";
      return held;
    }
    let receipt=null;
    if (qqReplyTiming && facts.solo && a.evidence==="matched" && j.evidence==="matched" && j.ack==null) {
      try {
        const value=await qqReplyTiming({sessionKey:scope.key,messageId:facts.solo,raw:input.raw,
          session:input.session,receiptOrigin:j.receivedAt});
        if (value?.deliverySource==="receipt" && ["reply","turn"].includes(value.deliveryScope) &&
            stamp(value.firstDeliveryAt)) receipt={at:value.firstDeliveryAt,conflict:value.journalReceiptConflict===true};
      } catch { /* A receipt is optional. */ }
    }
    return combine(facts,a,j,receipt);
  }
  const owner=sid=>sha(typeof sid==="string" ? sid : "");
  async function why(input={}) {
    const selected=select(input);
    if (selected.schema) return selected;
    const facts=historyFacts(selected),{turn,...scope}=selected;
    const who=owner(input.sid);
    const k=sha(JSON.stringify([who,scope,facts])),t=now(),manual=input.refresh===true;
    const existing=pending.get(k);
    if (existing) return structuredClone(await existing.task);
    const prior=cache.get(k);
    if (prior && t>=prior.at && t-prior.at<(manual?1500:3000)) return structuredClone(prior.value);
    if (pending.size>=2) return result("busy");
    const slot={who,cancelled:false};
    slot.task=load(scope,facts,input,slot).catch(()=>result("unavailable")).then(value=>{
      if (slot.cancelled) return result("unavailable");
      cache.delete(k);
      if (cache.size>=48) cache.delete(cache.keys().next().value);
      cache.set(k,{value,who,at:now()});return value;
    }).finally(()=>pending.delete(k));
    pending.set(k,slot);
    return structuredClone(await slot.task);
  }
  why.logout=sid=>{
    const who=owner(sid);
    for (const [k,entry] of cache) if (entry.who===who) cache.delete(k);
    for (const entry of pending.values()) if (entry.who===who) entry.cancelled=true;
  };
  return why;
}

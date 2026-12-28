/**
 * Bounded diagnostics over the console's existing QQ file index.
 * History and trace enrichment are opportunistic, owner-login scoped and
 * projected immediately. No chat bodies, bearer tokens, timers, extra history
 * requests, per-turn disk reads or journal subprocesses are needed here.
 */
import { createHash } from "node:crypto";
import { canCorrelateQqId } from "./qq-latency-tail.mjs";
import { setImmediate as yieldTurn } from "node:timers/promises";

const HOUR=3600000, DAY=24*HOUR, CLOCK_SLOP=150;
const time=v=>Number.isSafeInteger(v) && v>=1e12 && v<1e13;
const ms=v=>Number.isFinite(v) && v>=0 && v<=DAY ? v : null;
const prec=v=>v>0 && v<.001 ? v : Math.round(v*1000)/1000;
const digest=v=>createHash("sha256").update(v).digest("hex");
const stamp=(prefix,s)=>prefix+"-"+digest(s).slice(0,16);
const safeId=v=>typeof v==="string" && /^[^\s\x00-\x1f"'\\[\]]{1,256}$/.test(v) &&
  !/^(?:unknown|null|undefined|[*]+)$|(?:redacted|<masked>|…)/i.test(v);
const sensitive=/(?:^|[^a-z0-9])(?:sk-|xox[baprs]-|gh[pousr]_|github_pat_|eyJ[a-zA-Z0-9_-]{16,}\.)|[a-f0-9]{32}|:\/\/|@/i;
const sessionPattern=/^agent:main:qqbot:(?:default:)?group:([a-f0-9]{32})$/i;
const groupPattern=/^(?:agent:main:qqbot:(?:default:)?)?group:([a-f0-9]{32})$/i;
const match=(pattern,s)=>typeof s==="string" && pattern.exec(s)?.[1]?.toLowerCase();
const error=(status,message)=>Object.assign(new Error(message),{status});
const login=sid=>{
  if(typeof sid!=="string" || !sid.length || sid.length>256) throw error(401,"请重新登录后查看回复性能。");
  return digest(sid);
};
const stages=[
  ["first","收件 → QQ 首段"], ["after","QQ 首段 → 确认"],
  ["preflight","SDK 预检排队"], ["mailbox","同群等待"],
  ["beforeAgent","收件 → 主任务启动"], ["preclock","启动前准备"],
  ["setup","运行准备"], ["agentToFirst","主任务启动 → QQ 首段"],
  ["handoff","原生请求交接准备"], ["upstream","主任务启动 → 上游首字"],
  ["model","模型用时"], ["tools","工具调用"], ["voice","语音合成"], ["send","首次发送用时"]
];
const labels=Object.fromEntries(stages);
function stats(a) {
  const n=a.length;
  if(!n) return {samples:0,avgMs:null,p50Ms:null,p95Ms:null,maxMs:null};
  a.sort((x,y)=>x-y);
  return {samples:n,avgMs:prec(a.reduce((v,x)=>v+x,0)/n),p50Ms:prec(a[Math.ceil(n/2)-1]),
    p95Ms:prec(a[Math.ceil(n*.95)-1]),maxMs:prec(a[n-1])};
}
function bottleneck(before,after,n) {
  if(!n) return null;
  const segments=[["first",before],["after",after]].map(([key,sum])=>({key,label:labels[key],ms:prec(sum/n)}));
  if(segments[0].ms===segments[1].ms)
    return {key:"tie",label:"两个阶段相同",ms:segments[0].ms,samples:n,segments};
  return {...segments[before>after?0:1],samples:n,segments};
}
function filters(params) {
  const q=params instanceof URLSearchParams ? params : new URLSearchParams(params);
  if([...q.keys()].some(k=>!["group","model","hours"].includes(k) || q.getAll(k).length!==1))
    throw error(400,"筛选条件不正确，请重置。");
  const hours=q.get("hours")??"24", group=q.get("group")??"all", model=q.get("model")??"all";
  if(!/^(?:1|6|24|48|72)$/.test(hours) || !/^(?:all|g-[a-f0-9]{16})$/.test(group) ||
      !/^(?:all|unknown|m-[a-f0-9]{16})$/.test(model))
    throw error(400,"筛选条件不正确，请重置。");
  return {hours:+hours,group,model};
}
function directory(input) {
  if(!Array.isArray(input) || input.length>500) throw error(503,"暂时无法核对群列表。");
  const ids=new Map(), short=new Map(), used=new Set();
  for(const row of input) {
    const group=match(groupPattern,row?.key??row?.groupKey);
    if(!group || ids.has(group)) continue;
    const head=group.slice(0,6);
    short.set(head,short.has(head)?null:group);
    const raw=row.label||row.alias||row.name;
    const base=typeof raw==="string" && !sensitive.test(raw) && !/[\u0000-\u001f\u007f<>]/.test(raw)
      ? Array.from(raw.trim()).slice(0,48).join("") : "";
    const name=base||"群聊 "+(ids.size+1);
    let label=name, number=1;
    while(used.has(label)) label=name+" · "+(++number);
    used.add(label);
    const aliases=[group,group.toUpperCase(),"qqbot:group:"+group,"qqbot:group:"+group.toUpperCase()];
    ids.set(group,{value:stamp("g",group),label,
      targets:new Set(aliases.map(x=>digest(x).slice(0,16)))});
  }
  return {ids,short,signature:[...ids.keys()].sort().join(".")};
}
function accountOK(r) {
  if(r.accountId!=null && r.accountId!=="default") return false;
  const p=r.prefix??"";
  if(typeof p!=="string" || p.length>256) return false;
  const accounts=[...p.matchAll(/\[qqbot(?::|\]\s*\[)([^\]]+)\]/g)];
  return !accounts.some(x=>x[1]!=="default") &&
    (r.accountId==="default" || accounts.length>0 || p.includes("[default]"));
}
const ref=(group,inbound)=>group+":"+digest(inbound);
const admittedPhase=new Set(["received","first-partial","qq-send-ok"]);

// Every bucket has already been capped and validated by console-logs. Require
// the full source identity and an unambiguous authorised group, even when a
// single group is selected. Never resolve short-prefix collisions via time.
function fromBucket(bucket,scope,now) {
  if(!Array.isArray(bucket) || !bucket.length || bucket.length>48) return null;
  let inbound,group,received,first,send,conflict=false;
  const checks=[], waits=[], sends=[];
  for(const r of bucket) {
    if(!r || !accountOK(r)) continue;
    if(r.messageHash) { waits.push(r); continue; }
    if(!admittedPhase.has(r.phase) || !safeId(r.id) || !canCorrelateQqId(r.id) ||
       !time(r.at) || r.at>now || ms(r.elapsed)==null) continue;
    const g=r.group?.length===6 ? scope.short.get(r.group) : r.group;
    if(!g || !scope.ids.has(g)) { conflict=true; continue; }
    if(group && (g!==group || r.id!==inbound)) conflict=true;
    group??=g; inbound??=r.id;
    if(r.phase==="received") {
      const at=r.at-r.elapsed;
      if(received!=null && at!==received) conflict=true;
      received=Math.max(received??0,at);
    } else if(r.phase==="first-partial") {
      if(first!=null && first!==r.elapsed) conflict=true;
      first=r.elapsed;
      checks.push(r);
    } else {
      sends.push(r);
      if(send==null || r.elapsed<send) send=r.elapsed;
    }
  }
  if(!group || !time(received)) return null;
  const id=ref(group,inbound), target=scope.ids.get(group), messageHash=id.split(":")[1].slice(0,16);
  // One QQ inbound may have several successful sends. Only the first ACK
  // measures initial delivery. Later attachments cannot lengthen that phase.
  const confirmed=sends.filter(r=>r.elapsed===send);
  const measured=[...checks,...confirmed];
  if(conflict || (first!=null && send!=null && first>send) ||
      measured.some(r=>Math.abs(r.at-received-r.elapsed)>CLOCK_SLOP))
    return {id,group,at:received,conflict:true};
  const values={};
  if(first!=null) values.first=first;
  const sendMs=new Set(confirmed.map(r=>ms(r.sendMs)).filter(n=>n!=null && n<=send));
  if(sendMs.size===1) values.send=[...sendMs][0];
  const preflights=new Set();
  for(const r of waits) {
    if(r.messageHash!==messageHash || !target.targets.has(r.targetHash)) continue;
    // A short queue hash alone cannot bridge unrelated days, future rows or
    // a preflight that finished after this reply was already underway.
    if(!time(r.at) || r.at>now || Math.abs(r.at-received)>DAY ||
       r.at>received+(first??send??DAY)+CLOCK_SLOP) {
      preflights.add(null); continue;
    }
    const precise=r.preflightMs??r.queueMs;
    preflights.add(ms(precise)!=null && Math.round(precise)===r.queueMs ? precise : null);
  }
  if(preflights.size===1 && !preflights.has(null)) values.preflight=[...preflights][0];
  return {id,group,at:received,total:send??null,values,
    queueConflict:preflights.size>1 || preflights.has(null)};
}
async function indexFiles(buckets,scope,now) {
  const rows=new Map();
  let next=Infinity;
  if(!Array.isArray(buckets)) return {files:rows,next};
  for(let i=0;i<Math.min(buckets.length,2048);i++) {
    if(i && i%256===0) await yieldTurn();
    const bucket=buckets[i];
    if(Array.isArray(bucket)) for(const record of bucket)
      if(time(record?.at) && record.at>now) next=Math.min(next,record.at);
    const row=fromBucket(bucket,scope,now);
    if(!row) continue;
    if(rows.has(row.id)) row.conflict=true;
    rows.set(row.id,row);
  }
  return {files:rows,next};
}
function modelOf(row,clean) {
  const part=(v,provider=false)=>{
    if(typeof v!=="string" || !v || v.length>160) return null;
    const s=clean(v);
    const rule=provider?/^[a-z0-9][a-z0-9_.+-]{0,79}$/i:/^[a-z0-9][a-z0-9_.:/+-]{0,159}$/i;
    return typeof s==="string" && rule.test(s) && !sensitive.test(s) ? s : null;
  };
  const provider=part(row.provider,true), model=part(row.model);
  if(!model || model==="delivery-mirror" || model==="automation-result") return null;
  if(!provider) return row.provider==null && model.includes("/") ? model : null;
  if(model.includes("/") && !model.startsWith(provider+"/")) return null;
  return model.startsWith(provider+"/") ? model : provider+"/"+model;
}
function identity(key,id,at,inbound) {
  const group=match(sessionPattern,key);
  if(Number.isSafeInteger(id) && id>=0) id=String(id);
  if(!group || !safeId(inbound) || !canCorrelateQqId(inbound) || !safeId(id) || !time(at)) return null;
  // The web message id is for re-opening the existing authenticated detail.
  // Never substitute a QQ source id, an account id or an untrusted string.
  const jump=id!==inbound && /^[a-zA-Z0-9_.:-]{1,128}$/.test(id) && !sensitive.test(id) ? {key,id,at} : null;
  return {id:ref(group,inbound),group,reply:digest(key+"\0"+id+"\0"+at),answerAt:at,jump};
}
const clockFits=(at,origin)=>time(at) && at>=origin-CLOCK_SLOP && at<=origin+DAY;
const runConflict=(source,a,b)=>[a,b].some(v=>v!=null && v!==source);
function traceDetail(input,clean) {
  const {key,id,inbound,result:r,sourceRun,replyRun,triggerAt}=input;
  if(r?.schema!==1 || r.status!=="ok" || r.scope!=="turn" || !time(r.phases?.receivedAt)) return null;
  const d=r.delivery, p=r.phases, h=r.hostTiming;
  const hit=h?.state==="matched" && h.version===1 && time(h.receivedAt) && Math.abs(h.receivedAt-p.receivedAt)<=CLOCK_SLOP;
  if(!hit && !["ready","partial"].includes(r.logStatus)) return null;
  const rec=identity(key,id,r.at,inbound);
  if(!rec || !["qq_send_log","receipt","unknown"].includes(d?.status)) return null;
  if(runConflict(inbound,sourceRun,replyRun) || !clockFits(r.at,p.receivedAt) ||
     (triggerAt!=null && (!clockFits(triggerAt,p.receivedAt) || triggerAt>r.at+CLOCK_SLOP)))
    return {id:rec.id,answerAt:rec.answerAt,conflict:true};
  const values={};
  function set(key,value) { if(ms(value)!=null) values[key]=value; }
  set("first",p.firstTextMs); set("model",p.modelMs); set("tools",r.tools?.ms); set("voice",p.ttsMs);
  if(p.preflightMs==null) set("preflight",p.queueMs);
  else if(Math.round(p.preflightMs)===p.queueMs) set("preflight",p.preflightMs);
  if(hit) {
    set("beforeAgent",h.beforeAgentMs);
    if(!h.mailboxInvalid) set("mailbox",h.mailbox?.waitMs);
    if(!h.preclockInvalid) set("preclock",h.preclock?.ms);
    if(!h.setupInvalid) set("setup",h.setup?.ms);
    if(!h.handoffInvalid) set("handoff",h.handoff?.ms);
    if(h.firstTextMs===p.firstTextMs && ms(h.beforeAgentMs)!=null && ms(h.agentToFirstTextMs)!=null &&
        h.beforeAgentMs+h.agentToFirstTextMs===p.firstTextMs) set("agentToFirst",h.agentToFirstTextMs);
    if(h.relay?.state==="matched" && h.relay.clock==="aligned") set("upstream",h.relay.agentToTextMs);
  }
  const estimated=d.afterMsSource==="journal";
  const reliable=d.status!=="unknown" && ["turn","reply"].includes(d.scope) && time(d.at) &&
    (d.afterMsSource==null || (estimated && d.status==="receipt")) &&
    ms(d.afterMs)!=null && (d.status==="qq_send_log" ? Math.abs(d.at-p.receivedAt-d.afterMs)<=CLOCK_SLOP :
      d.at-p.receivedAt===d.afterMs) && (!estimated || (hit && d.afterMs<=180000)) &&
    (values.first==null || values.first<=d.afterMs) && (values.beforeAgent==null || values.beforeAgent<=d.afterMs);
  if(reliable && d.firstSendMs<=d.afterMs) set("send",d.firstSendMs);
  // An SDK log never upgrades to an independent ACK merely because the host
  // journal has a matching ingress. Only retain receipt-backed durations.
  const receipt=reliable && d.status==="receipt";
  return {...rec,at:p.receivedAt,triggerAt,model:modelOf(r,clean),hasDetail:true,values,estimated,
    independent:receipt && estimated && hit,total:receipt ? d.afterMs : null};
}
function ownerState() {
  return {rows:new Map(),seen:new WeakMap()};
}
function retain(state,item) {
  const previous=state.rows.get(item.id);
  if(item.conflict || (previous && (previous.conflict || previous.reply!==item.reply ||
      (previous.model && item.model && previous.model!==item.model))))
    item={id:item.id,conflict:true,answerAt:item.answerAt};
  else if((previous?.hasDetail || previous?.withdrawn) && !item.hasDetail) return;
  state.rows.delete(item.id);
  state.rows.set(item.id,item);
  while(state.rows.size>384) state.rows.delete(state.rows.keys().next().value);
}

// Reuse only the high-confidence final rows already correlated by
// formatHistory. A model currently configured on a session says nothing about
// a previous turn. Multiple assistant rows require opening the full trace.
function projectPage({key,page,view,session,raw},state,clean,version) {
  if(!match(sessionPattern,key) || !Array.isArray(page) || page.length>200 ||
      !raw || typeof raw!=="object" || !view?.trigs || !view?.deliveryMeta ||
      (session?.key && session.key!==key) || (raw.sessionKey && raw.sessionKey!==key) ||
      (raw.sessionId && session?.sessionId && raw.sessionId!==session.sessionId)) return;
  const stamp=key+":"+version+":"+view.range?.start+":"+view.range?.end;
  if(view.range && state.seen.get(raw)===stamp && !page.some(e=>e?.turnConflict)) return;
  const replies=new Map();
  for(const e of view.out) if(e.role==="assistant" && e.model!=="delivery-mirror")
    replies.set(e.turnId,replies.get(e.turnId)===undefined ? e : null);
  for(const e of page) {
    if(e?.role!=="assistant") continue;
    const row=replies.get(e.turnId), trigger=view.trigs.get(e.turnId);
    if(trigger?.role!=="user") continue;
    const origin=trigger.__openclaw, answer=row && view.deliveryMeta.get(row);
    if(e.turnConflict || runConflict(origin?.transport?.messageId,origin?.runId,answer?.runId)) {
      const prior=identity(key,e.id,e.ts,trigger.__openclaw?.transport?.messageId);
      if(prior && state.rows.has(prior.id))
        state.rows.set(prior.id,{id:prior.id,conflict:true,answerAt:prior.answerAt});
      continue;
    }
    if(e.delivery!=="sent" || e.deliveryReason!=="qq-send-ok" || e.deliveryConfidence!=="high" ||
       !row || row.id!==e.id || row.ts!==e.ts) continue;
    const from=origin, reply=answer, tr=from?.transport;
    if(!reply || tr?.channel!=="qqbot" || (reply.transport?.channel && reply.transport.channel!=="qqbot") ||
        [tr.accountId,reply.transport?.accountId,from.senderIdentity?.accountId,session?.accountId,
          session?.lastAccountId,session?.deliveryContext?.accountId].some(x=>x!=null && x!=="default") ||
        (reply.transport?.replyToId && reply.transport.replyToId!==tr.messageId) ||
        (from.runId && reply.runId && from.runId!==reply.runId)) continue;
    const rec=identity(key,e.id,e.ts,tr.messageId);
    if(!rec || !time(trigger.timestamp) || e.ts<trigger.timestamp || e.ts-trigger.timestamp>DAY) continue;
    retain(state,{...rec,triggerAt:trigger.timestamp,model:modelOf(e,clean),hasDetail:false});
  }
  if(view.range) state.seen.set(raw,stamp);
}

function combine(files,state,scope,from,now,group) {
  const selected=[], excluded=new Set();
  const visible=(gid,at)=>scope.ids.has(gid) && at>=from && at<=now &&
    (group==="all" || scope.ids.get(gid).value===group);
  function put(f,r) {
    if(!visible(f.group,f.at)) return;
    if(f.conflict) { excluded.add(f.id); return; }
    if(r?.conflict || (r && (!clockFits(r.answerAt,f.at) || (r.triggerAt!=null && !clockFits(r.triggerAt,f.at)))) ||
       (r?.hasDetail && Math.abs(f.at-r.at)>CLOCK_SLOP)) r=null;
    const values={...f.values};
    let total=f.total, estimated=false;
    if(r?.hasDetail) {
      if(values.first!=null && r.values.first!=null && values.first!==r.values.first) r=null;
      else {
        if(total==null && r.total!=null && (r.estimated || f.at===r.at)) { total=r.total; estimated=r.estimated; }
        for(const [k,v] of Object.entries(r.values)) {
          if(k==="preflight" && f.queueConflict) continue;
          if(values[k]==null && !(k==="send" && f.total!=null)) values[k]=v;
        }
      }
    }
    if(total!=null && values.first!=null) {
      if(total<values.first) { excluded.add(f.id); return; }
      values.after=total-values.first;
    }
    if(total!=null && values.beforeAgent>total) { excluded.add(f.id); return; }
    const model=r?.model??null;
    selected.push({at:f.at,group:scope.ids.get(f.group).label,model,
      selector:model ? stamp("m",model) : "unknown",total,values,estimated,
      hasDetail:!!r?.hasDetail,jump:r?.jump??null});
  }
  for(const f of files.values()) put(f,state?.rows.get(f.id));
  // A verified journal/receipt may still be present after its file rotated.
  for(const r of state?.rows.values()||[]) if(r.hasDetail && r.independent && !files.has(r.id))
    put({id:r.id,at:r.at,group:r.group,total:null,values:{}},r);
  return {selected,excluded:excluded.size};
}
function summarize(input,scope,source,range,now) {
  const {selected,excluded}=input, models=new Map();
  let unattributedModel=0;
  for(const row of selected) {
    if(!row.model) unattributedModel++;
    else models.set(row.selector,row.model);
  }
  if(range.model!=="all" && range.model!=="unknown" && !models.has(range.model))
    throw error(400,"当前时段找不到这个模型，请重置筛选。");
  const rows=range.model==="all" ? selected : selected.filter(r=>r.selector===range.model);
  const measured=rows.filter(r=>r.total!=null).sort((a,b)=>b.total-a.total || b.at-a.at);
  let first=0, after=0, n=0;
  for(const {values:v} of measured) if(v.after!=null) {
    first+=v.first; after+=v.after; n++;
  }
  const slow=measured.slice(0,10).map(r=>{
    const {at,group,model,total,values:v,hasDetail,jump,estimated}=r;
    return {at,group,model,totalMs:total,firstTextMs:v.first??null,hasDetail,jump:jump ? {...jump} : null,estimated,
      stages:stages.filter(([k])=>v[k]!=null).map(([key,label])=>({key,label,ms:prec(v[key])})),
      bottleneck:v.after==null?null:bottleneck(v.first,v.after,1)};
  });
  const counts={received:rows.length,confirmed:measured.length,firstText:rows.filter(r=>r.values.first!=null).length,
    detailed:rows.filter(r=>r.hasDetail).length,unattributedModel,excluded,estimated:measured.filter(r=>r.estimated).length};
  const choices=[...models].map(([value,label])=>({value,label})).sort((a,b)=>a.label<b.label?-1:a.label>b.label?1:0);
  if(unattributedModel || range.model==="unknown") choices.push({value:"unknown",label:"模型未记录"});
  return {schema:1,now,from:now-range.hours*HOUR,...range,source,
    groups:[...scope.ids.values()].map(({value,label})=>({value,label})),models:choices,
    counts,total:stats(measured.map(r=>r.total)),
    stages:stages.map(([key,label])=>({key,label,...stats(rows.map(r=>r.values[key]).filter(v=>v!=null))})),
    slow,bottleneck:bottleneck(first,after,n)};
}
export function createReplyPerformance({logs,groups,cleanModel=v=>v,now=Date.now}={}) {
  const states=new Map();
  let snapshot=null, loading=null;
  function state(owner) {
    if(!states.has(owner)) {
      if(states.size>=4) states.delete(states.keys().next().value);
      states.set(owner,ownerState());
    }
    return states.get(owner);
  }
  function observe(input,sid) {
    try {
      // A newer trace can disprove an earlier journal estimate without
      // providing a replacement start time. Revoke only that exact reply.
      const r=input?.result;
      if(r?.schema===1 && r.status==="ok" && r.scope==="turn" &&
         (r.hostTiming?.state==="ambiguous" || ["conflict","silent"].includes(r.delivery?.status))) {
        const rec=identity(input.key,input.id,r.at,input.inbound);
        const rows=rec && states.get(login(sid))?.rows;
        const prior=rows?.get(rec.id);
        if(prior && prior.reply===rec.reply && (prior.independent || ["conflict","silent"].includes(r.delivery?.status))) {
          // An earlier history page is weaker than the re-read. Keep a bounded
          // marker so it cannot recreate the withdrawn jump, model or duration.
          rows.set(rec.id,{id:rec.id,reply:rec.reply,answerAt:rec.answerAt,withdrawn:true});
        }
      }
      const row=traceDetail(input,cleanModel);
      if(row && row.answerAt>=now()-3*DAY) retain(state(login(sid)),row);
    } catch { /* optional diagnostics must never interrupt an authenticated trace */ }
  }
  function observePage(input,sid) {
    try { projectPage(input,state(login(sid)),cleanModel,logs.version); }
    catch { /* no private input or error is logged */ }
  }
  async function load() {
    const [active,status]=await Promise.all([groups(),logs.refresh()]);
    const scope=directory(active);
    const source={status:["ready","partial","stale","missing"].includes(status?.status)?status.status:"missing",
      complete:status?.status==="ready" && status.complete===true,lastLogAt:time(status?.lastLogAt)?status.lastLogAt:null};
    if(!scope.ids.size) return {scope,source,files:new Map()};
    const version=logs.version, built=now();
    if(!snapshot || !Number.isSafeInteger(version) || snapshot.version!==version || snapshot.signature!==scope.signature ||
       built<snapshot.built || built>=snapshot.next) {
      const {files,next}=await indexFiles(logs.timingBuckets(),scope,built);
      snapshot={version,signature:scope.signature,files,built,next};
    }
    return {scope,source,files:snapshot.files};
  }
  async function read(params,sid) {
    const owner=login(sid), range=filters(params);
    loading??=load().catch(()=>{throw error(503,"暂时无法读取回复计时，请稍后重试。");}).finally(()=>{loading=null;});
    const {scope,source,files}=await loading;
    if(range.group!=="all" && ![...scope.ids.values()].some(g=>g.value===range.group))
      throw error(400,"这个群已不可用，请重置筛选。");
    const end=now(), session=states.get(owner);
    if(session) for(const [key,item] of session.rows) if(item.answerAt<end-3*DAY) session.rows.delete(key);
    return summarize(combine(files,session,scope,end-range.hours*HOUR,end,range.group),scope,source,range,end);
  }
  return {read,observe,observePage,logout(sid){if(sid)states.delete(login(sid));}};
}

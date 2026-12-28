// On-demand QQ group reply evidence only. Raw identifiers, journal lines and
// session keys never leave this module. No periodic scans or persistent index.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { canCorrelateQqId, validQqLatencyTail } from "./qq-latency-tail.mjs";
import { readPreclock } from "./qq-preclock.mjs";
import { mailboxTag, parseMailbox, readMailbox } from "./qq-mailbox.mjs";

const exec = promisify(execFile);
const unit = "openclaw-gateway.service";
const sha = text => createHash("sha256").update(text, "utf8").digest("hex");
const ms = n => Number.isFinite(n) && n >= 0 && n <= 180000;
const rounded = n=>Math.round(n*1000)/1000;
const isTick = n=>ms(n) && rounded(n)===n;
const time = n => Number.isSafeInteger(n) && n >= 1e12 && n < 1e13;
const runPattern = /^ROBOT[!-~]{1,251}$/;
const sidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const groupPattern = /^agent:main:qqbot:group:([a-f0-9]{32})$/i;
const slow = "codex app-server dynamic tool build timings ";
const setupTag = "[qq-setup119] ";
const grep = String.raw`\[qq-first120\] |codex QQ runtime-start timings |codex app-server context breakdown runHash=|codex app-server preparation timings runId=\S+ sessionId=\S+ stage=native-turn-handoff outcome=ready |\[qq-setup119\] |\[qq-preclock128\] |\[qq-history-fast-v1\] |\[qq-admission-passive\] \{[^\r\n]{0,1000}"phase":"mailbox-selected"|\[qq-latency\] id=ROBOT\S+ group=[a-fA-F0-9]{6,32} phase=(received|first-partial) |codex app-server dynamic tool build timings `;
const lineLimit = 128, byteLimit = 256 * 1024;
const fileToleranceMs = 150, refreshCooldownMs = 1500;
const fields = ["MESSAGE","_PID","_UID","_BOOT_ID","_SYSTEMD_USER_UNIT","_SYSTEMD_INVOCATION_ID"];
const failed = state => ({version:1,state});
const clockArg = stamp => "@" + Math.floor(stamp/1000) + "." + String(stamp%1000).padStart(3,"0");

async function journal({lo,hi,uid}) {
  if (process.platform !== "linux" || process.getuid?.() !== uid) throw Error("unavailable");
  // No request field or run identifier is ever interpolated in a command or regex.
  const args = ["--quiet","--all","--no-pager","-o","json","--output-fields="+fields.join(","),
    "--since="+clockArg(lo),"--until="+clockArg(hi),"-n",String(lineLimit+1),"--grep",grep,
    "_UID="+uid,"_SYSTEMD_USER_UNIT="+unit];
  try {
    const {stdout} = await exec("/usr/bin/journalctl", args, {
      encoding:"utf8", maxBuffer:byteLimit, timeout:2200, killSignal:"SIGKILL",
      env:{LC_ALL:"C",PATH:"/usr/bin:/bin"}, windowsHide:true,
    });
    return stdout;
  } catch (e) {
    if (e.code === 1 && !e.killed && !e.stdout && !e.stderr) return "";
    throw Error("unavailable");
  }
}

function auditWindow(events, scope) {
  if (!Array.isArray(events) || events.length >= 32) return null;
  const agent = events.filter(e=>e?.kind==="agent_run");
  if (agent.length!==2 || agent.some(e=>e.agentId!=="main" || e.sessionKey!==scope.sessionKey ||
      e.sessionId!==scope.sid || e.runId!==scope.run || !time(e.occurredAt))) return null;
  const start=agent.find(e=>e.action==="agent.run.started" && e.status==="started")?.occurredAt;
  const end=agent.find(e=>e.action==="agent.run.finished" && e.status==="succeeded")?.occurredAt;
  if (!time(start) || !time(end) || start>end || !ms(end-start) ||
      scope.answer<start-150 || scope.answer>end+1000 || scope.trigger>start+1500 ||
      start-scope.trigger>120000) return null;
  // A delayed transcript timestamp can exclude the ingress. The matching
  // file may widen the search, never replace journal evidence or the audit.
  let lo=Math.min(start,scope.trigger)-2000;
  const hi=end+250;
  if (scope.hintLo!=null && hi-scope.hintLo<=180000) lo=Math.min(lo,scope.hintLo);
  return hi-lo<=180000 ? {start,end,lo,hi} : null;
}

function message(row, range, uid) {
  if (row?._UID!==String(uid) || row._SYSTEMD_USER_UNIT!==unit ||
      !["_BOOT_ID","_SYSTEMD_INVOCATION_ID"].every(k=>typeof row[k]==="string" && /^[0-9a-f]{32}$/.test(row[k])) ||
      typeof row._PID!=="string" || !/^[1-9]\d{0,8}$/.test(row._PID) ||
      typeof row.__REALTIME_TIMESTAMP!=="string" || !/^\d{15,16}$/.test(row.__REALTIME_TIMESTAMP) ||
      typeof row.MESSAGE!=="string" ||
      row.MESSAGE.length>16384 || /[\r\n\0]/.test(row.MESSAGE)) return null;
  const at=Number(row.__REALTIME_TIMESTAMP)/1000;
  if (!Number.isFinite(at) || at<range.lo || at>range.hi) return null;
  const body=row.MESSAGE.replace(/^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)\s+/,"");
  return { at, body, process:[row._BOOT_ID,row._PID,row._SYSTEMD_INVOCATION_ID].join("/") };
}

function readSetup(text, at, received, start) {
  if (text.length>480) return null;
  let r;
  try { r=JSON.parse(text); } catch {return null;}
  if (!r || r.v!==1 || JSON.stringify(r)!==text ||
      Object.keys(r).sort().join(",")!=="catalog,module,ms,policy,run,v,vision,wall" ||
      !time(r.wall) || (r.module===null)!==(r.catalog===null)) return null;
  const parts=r.module===null ? [r.policy,r.vision] : [r.module,r.catalog,r.policy,r.vision];
  // The setup logger rounds the total and each disjoint interval to a
  // microsecond. It never reports a duration for a skipped catalog lookup.
  if (![r.ms,...parts].every(isTick) || r.ms>120000 ||
      Math.abs(Math.round(r.ms*1000)-parts.reduce((sum,t)=>sum+Math.round(t*1000),0))>parts.length/2 ||
      r.wall<received-3 || r.wall+r.ms>start+2 || r.wall>start ||
      at<r.wall+r.ms-150 || at>start+220) return null;
  return {ms:r.ms,moduleMs:r.module,catalogMs:r.catalog,policyMs:r.policy,visionMs:r.vision};
}

function readBuild(text, at, range, scope) {
  // Alias construction is inside the shell stage. The three measured filters
  // are substeps of totalMs. A second build is a distinct observation.
  const m=/^runId=(\S{1,256}) sessionId=(\S{1,80}) phase=(runtime-tools|registered-tools) totalMs=(\d{1,6}(?:\.\d{1,3})?) stages=(.{0,8000}?) qqFilterSchemaMs=(\d{1,6}) qqFilterProfileMs=(\d{1,6}) qqFilterShellMs=(\d{1,6}) qqFilterAliasCalled=([01]) qqFilterAliasMs=(\d{1,6})$/.exec(text);
  if (!m || m[1]!==scope.run || m[2]!==scope.sid || /qqFilter|(?:^|\s)(?:runId|sessionId|phase|totalMs)=/.test(m[5])) return null;
  const total=+m[4], schema=+m[6], profile=+m[7], shell=+m[8], called=m[9]==="1", alias=+m[10];
  if (at<range.start-40 || at>range.end+200 || !ms(total) ||
      total>at-range.start+150 || schema+profile+shell>total+2 || alias>shell || (!called && alias)) return null;
  return {phase:m[3],ms:total,schemaMs:schema,profileMs:profile,shellMs:shell,aliasCalled:called,aliasMs:called?alias:null};
}

// The trusted OpenClaw assistant mirror names the exact native turn. A local
// timing record must also carry the inbound run hash. Neither is shown or
// persisted. Never guess the native identity from ordering or message text.
function nativeIdentity(trigger, selected) {
  const meta=selected?.__openclaw;
  if (meta?.mirrorOrigin!=="codex-app-server" || selected.model!=="gpt-6-luna") return null;
  const identity=meta.mirrorIdentity;
  if (typeof identity!=="string" || !identity.endsWith(":assistant")) return null;
  const turn=identity.slice(0,-":assistant".length);
  if (!sidPattern.test(turn) || turn!==turn.toLowerCase()) return null;
  const keys=[meta.idempotencyKey,selected.idempotencyKey].filter(x=>x!=null);
  if (new Set(keys).size!==1) return null;
  const key=keys[0];
  if (typeof key!=="string" || key.length>180 || !key.startsWith("codex-app-server:") ||
      !key.endsWith(":"+identity) || !sidPattern.test(key.slice("codex-app-server:".length,-1-identity.length))) return null;
  const sender=trigger?.__openclaw;
  if (sender?.mirrorOrigin!=null && sender.mirrorOrigin!=="codex-app-server") return null;
  if (sender?.mirrorIdentity!=null && sender.mirrorIdentity!==turn+":prompt") return null;
  const promptKey=key.slice(0,-":assistant".length)+":prompt";
  // The user mirror may retain its original channel delivery deduplication
  // key. Only a native key asserts a thread and must agree with the answer.
  if ([sender?.idempotencyKey,trigger?.idempotencyKey].some(k=>typeof k==="string" &&
      k.startsWith("codex-app-server:") && k!==promptKey)) return null;
  return sha(turn).slice(0,16);
}

const delta = (end,start)=>ms(end) && ms(start) && end>=start ? rounded(end-start) : null;
const relayTag = "[qq-first120] ";
const readyTag = "codex app-server preparation timings ";
const contextTag = "codex app-server context breakdown runHash=";
const runtimeTag = "codex QQ runtime-start timings ";
const relayFields="bytes compressedRequested metrics metricsAmbiguous metricsSeen nativeTurn offsets ordinal partial plain receivedWallMs source tier usage v";
function parseRelay(raw, source, native) {
  let data;
  try { data=JSON.parse(raw); } catch { return; }
  if (!data || (data.source!==source && (!native || data.nativeTurn!==native))) return;
  // V1 is a flat object with scalar arrays. Only accept the gateway's
  // canonical JSON. This also excludes duplicate properties and escaped keys.
  if (raw.length>1200 || Object.keys(data).sort().join(" ")!==relayFields || JSON.stringify(data)!==raw ||
      !Number.isSafeInteger(data.bytes) || data.bytes<1 || data.bytes>33554432 ||
      !["compressedRequested","metricsSeen","metricsAmbiguous"].every(k=>typeof data[k]==="boolean") ||
      ![null,"auto","default","priority","flex","scale"].includes(data.tier) ||
      (data.usage!==null && !(Array.isArray(data.usage) && data.usage.length===4 &&
        data.usage.every(n=>n===null || (Number.isSafeInteger(n) && n>=0 && n<=1e6))))) return {};
  return data;
}

// A stage carries its duration and the elapsed time at its own end. Measures
// can overlap, so their durations need not add up to the parent duration.
function readStages(raw, total, labels) {
  const result={}, seen=new Set();
  for (const token of raw.split(/[,\s]+/)) {
    const separator=token.indexOf(":");
    if (separator<1) continue;
    const key=labels.get(token.slice(0,separator));
    if (!key) continue;
    if (seen.has(key)) return null;
    seen.add(key);
    const m=/^(\d{1,6})ms@(\d{1,6})ms$/.exec(token.slice(separator+1));
    if (m && ms(+m[1]) && ms(+m[2]) && +m[1]<=+m[2] && +m[2]<=total) result[key]=+m[1];
  }
  return result;
}

// OpenClaw 12.3 appends a second, structured copy of the preparation
// snapshot to console warnings. Rebuild that exact copy from the verified
// turn and the text stages. Never discard a conflicting or truncated tail.
function handoffStageText(raw, total, scope) {
  const boundary=raw.indexOf(" runId=");
  if (boundary<0) return /(?:^|[\s,])(?:runId|sessionId|sessionKey|stage|outcome|totalMs|stages)=/i.test(raw) ? null : raw;
  const body=raw.slice(0,boundary), tokens=body.split(",");
  const names=["connection","runtime","tools","context","prompt","runtime-start","thread-route","turn-request"];
  if (tokens.length!==names.length || total!==String(+total)) return null;
  const stages=[];
  for (let i=0;i<tokens.length;i++) {
    const m=/^([a-z-]{1,24}):(0|[1-9]\d{0,5})ms@(0|[1-9]\d{0,5})ms$/.exec(tokens[i]);
    if (!m || m[1]!==names[i] || +m[2]>+m[3] || +m[3]>+total || (i && +m[3]<stages[i-1].elapsedMs)) return null;
    stages.push({name:m[1],durationMs:+m[2],elapsedMs:+m[3]});
  }
  // Console metadata quotes strings containing '='. The header does not.
  const run=scope.run.includes("=") ? JSON.stringify(scope.run) : scope.run;
  const echo="runId="+run+" sessionId="+scope.sid+" sessionKey="+scope.sessionKey+
    " stage=native-turn-handoff outcome=ready totalMs="+total+" stages="+JSON.stringify(stages);
  return raw.slice(boundary+1)===echo ? body : null;
}

function handoffTiming(rows, source, scope, range, contextRows, runtimeRows, toPartial) {
  if (rows.length!==1 || !scope.native) return null;
  const rec=rows[0];
  if (rec.process!==source.process || rec.at<range.start-40 || rec.at>range.end+200) return null;
  const parts=/^runId=(\S{1,256}) sessionId=(\S{1,80}) stage=native-turn-handoff outcome=ready totalMs=(\d{1,6}) stages=(.{1,8000})$/.exec(rec.raw);
  if (!parts || parts[1]!==scope.run || parts[2]!==scope.sid || !ms(+parts[3]) ||
      +parts[3]>rec.at-range.start+150) return null;
  const body=handoffStageText(parts[4],parts[3],scope);
  if (!body) return null;
  const labels=new Map([["connection","connectionMs"],["runtime","runtimeMs"],["tools","toolsMs"],
    ["context","contextMs"],["prompt","promptMs"],["runtime-start","runtimeStartMs"]]);
  const stages=readStages(body,+parts[3],labels);
  if (!stages) return null;
  const o={ms:+parts[3],...stages};
  // Report a coarse boundary only when the log timestamp and elapsed
  // preparation agree. The wait after it still includes the local client.
  const elapsed=Math.round(rec.at-range.start);
  if (ms(toPartial) && elapsed>=o.ms-5 && elapsed<=toPartial && elapsed>=0) {
    o.readyToQqPartialMs=toPartial-elapsed;
  }
  const within=row=>row.process===source.process && row.at>=range.start-40 && row.at<=rec.at+40;
  if (contextRows.length===1 && within(contextRows[0]) && ms(o.contextMs)) {
    const pick=/^totalMs=(\d{1,6}) stages=(.{1,8000})$/.exec(contextRows[0].raw);
    if (pick && +pick[1]<=o.contextMs+2 && +pick[1]<=contextRows[0].at-range.start+150) {
      const sub=readStages(pick[2],+pick[1],new Map([["history-initial-read","historyReadMs"]]));
      if (sub && ms(sub.historyReadMs)) o.historyReadMs=sub.historyReadMs;
    }
  }
  if (runtimeRows.length===1 && within(runtimeRows[0]) && ms(o.runtimeStartMs)) {
    const info=runtimeRows[0].info;
    const lifecycle=info.stagesMs?.["thread-lifecycle"];
    if (info.outcome==="completed" && Number.isSafeInteger(info.totalMs) && Number.isSafeInteger(lifecycle) &&
        ms(info.totalMs) && ms(lifecycle) &&
        info.totalMs<=o.runtimeStartMs+2 && info.totalMs<=runtimeRows[0].at-range.start+150 &&
        lifecycle<=info.totalMs+1) {
      o.threadMs=lifecycle;
      if (info.action==="started" || info.action==="resumed") o.resumed=info.action==="resumed";
    }
  }
  return o;
}

// Check chronology without using a file-only fragment to create a measured
// gap. Even a partial stream must have observed an upstream event first.
function checkRelayBoundary(relay, toPartial) {
  if (relay?.clock!=="aligned" || toPartial==null) return relay;
  const text=relay.agentToTextMs;
  const earliest=text ?? rounded(relay.agentToRelayMs+relay.relayToSendMs+relay.sendToFirstEventMs);
  if (earliest<=toPartial) return relay;
  if (text!=null && text>toPartial+35) return null;
  // A small inversion, or an incomplete stream, cannot fix a wall-clock
  // boundary. Preserve the relay-relative measurements for this view only.
  return {...relay,clock:"skew",agentToRelayMs:null,agentToTextMs:null,textToQqPartialMs:null};
}

function relayTiming(rows, identity, scope, range, firstMs, beforeMs) {
  if (rows.length===0) return scope.native ? {state:"missing"} : null;
  const invalid = {state:"unverified"};
  if (rows.length!==1 || !scope.native) return invalid;
  const {process,at,data:d}=rows[0];
  if (process!==identity.process || at<range.start-40 || at>range.end+200 ||
      d.v!==1 || d.source!==sha(scope.run).slice(0,16) || d.nativeTurn!==scope.native ||
      !Number.isSafeInteger(d.ordinal) || d.ordinal<1 || d.ordinal>8 ||
      typeof d.plain!=="boolean" || typeof d.partial!=="boolean" ||
      !Array.isArray(d.offsets) || d.offsets.length!==14 || !d.offsets.every(t=>t===null || isTick(t)) ||
      !(d.receivedWallMs===null || time(d.receivedWallMs))) return invalid;

  const [prepare,prepared,wait,ready,send,sent,first,created,progress,added,text,done,terminal,delivered]=d.offsets;
  const path=[prepare,prepared,wait,ready,send,first,delivered];
  if (!path.every((n,i)=>isTick(n) && (!i || n>=path[i-1])) || !isTick(sent) || sent<send ||
      Math.max(delivered,sent)>range.end-range.start+200 ||
      [created,progress,added,text,done,terminal].some(n=>n!==null && (n<first || n>delivered))) return invalid;
  // The local send callback may follow the first upstream event. It is not an
  // acknowledgement and must not be inserted into the additive waterfall.
  const ordered=[first,created,added,text,done,terminal,delivered].filter(n=>n!==null);
  if (ordered.some((n,i)=>i>0 && n<ordered[i-1]) ||
      (progress!==null && ((created!==null && progress<created) || (terminal!==null && progress>terminal)))) return invalid;
  const full=d.plain===true && d.partial===false;
  if ((!d.plain && !d.partial) || (full && [created,added,text,done,terminal].some(n=>n===null))) return invalid;

  // Only the relay-relative values share a monotonic clock. Keep unknown
  // boundaries null instead of subtracting a log write time or clamping a gap.
  const wall=d.receivedWallMs;
  const last=Math.max(delivered,sent);
  const anchor=time(wall) && wall>=range.start && wall<=range.end &&
      wall+last<=range.end+150 && at>=wall+last-35 && at<=wall+last+450;
  const toPartial=firstMs==null ? null : firstMs-beforeMs;
  const toRelay=anchor ? wall-range.start : null;
  const toText=anchor && full ? rounded(toRelay+text) : null;
  const metrics=d.metricsSeen===true && d.metricsAmbiguous===false &&
    Array.isArray(d.metrics) && d.metrics.length===4 && d.metrics.every(n=>n===null || isTick(n)) &&
    d.metrics.some(isTick) ? {outsideEngineMs:d.metrics[0],serviceMs:d.metrics[1],
      engineIapiTtftMs:d.metrics[2],engineServiceTtftMs:d.metrics[3]} : null;
  return checkRelayBoundary({
    state:full?"matched":"partial",clock:anchor?"aligned":wall===null?"unknown":"skew",
    agentToRelayMs:toRelay,relayToSendMs:send,sendToFirstEventMs:delta(first,send),
    firstEventToTextMs:full?delta(text,first):null,agentToTextMs:toText,
    textToQqPartialMs:delta(toPartial,toText),relayToTextMs:full?text:null,
    prepareMs:delta(prepared,prepare),uploadWaitMs:delta(ready,wait),
    sendCallbackMs:delta(sent,send),firstToCreatedMs:delta(created,first),
    createdToAssistantMs:d.plain?delta(added,created):null,
    assistantToTextMs:full?delta(text,added):null,
    textToTerminalMs:full?delta(terminal,text):null,terminalToClientMs:delta(delivered,terminal),
    relayToClientMs:delivered,metrics
  },toPartial) ?? invalid;
}

function correlate(data, scope, range, uid) {
  if (typeof data!=="string" || Buffer.byteLength(data)>byteLimit) return failed("incomplete");
  const lines=data.trimEnd().split("\n").filter(Boolean);
  if (lines.length>lineLimit) return failed("incomplete");
  const ingress=[], first=[], setup=[], builds=[], relays=[], handoffs=[], contexts=[], runtimes=[];
  const clocks=[], selections=[];
  const run=sha(scope.run).slice(0,16);
  for (const l of lines) {
    const rec=message(JSON.parse(l),range,uid);
    if (!rec) continue;
    const {body,at}=rec;
    const qq=/^\[qqbot\] \[default\] \[qq-latency\] id=(\S{1,256}) group=([a-fA-F0-9]{6,32}) phase=(received|first-partial) elapsedMs=(\d{1,8})(?: (.*))?$/.exec(body);
    if (qq && qq[1]===scope.run) {
      const group=qq[2].toLowerCase();
      if (group!==scope.group && group!==scope.group.slice(0,6)) return failed("ambiguous");
      if (!validQqLatencyTail((qq[5]??"").trim())) continue;
      const elapsed=Number(qq[4]);
      if (!ms(elapsed)) return failed("incomplete");
      (qq[3]==="received"?ingress:first).push({...rec,elapsed});
      continue;
    }
    if (body.startsWith(mailboxTag)) {
      const row=parseMailbox(body,at,rec.process);
      if (row) selections.push(row);
      continue;
    }
    if (body.includes("[qq-preclock128] ") || body.includes("[qq-history-fast-v1] ")) {
      clocks.push(rec);
      continue;
    }
    if (body.startsWith(relayTag)) {
      const data=parseRelay(body.slice(relayTag.length),run,scope.native);
      if (data) relays.push({at,process:rec.process,data});
      continue;
    }
    if (body.startsWith(setupTag)) {
      const raw=body.slice(setupTag.length);
      let r;
      try {r=JSON.parse(raw);} catch {continue;}
      if (r?.run===run) setup.push({at,process:rec.process,raw});
      continue;
    }
    const text=body.replace(/^(?:\[[\w./:-]{1,80}\]\s+){0,3}/,"");
    if (text.startsWith(contextTag+run+" ")) {
      contexts.push({at,process:rec.process,raw:text.slice(contextTag.length+run.length+1)});
      continue;
    }
    if (text.startsWith(runtimeTag)) {
      try {
        const raw=text.slice(runtimeTag.length), info=JSON.parse(raw);
        if (info?.run===run) runtimes.push({at,process:rec.process,info:text.length<=1600 && JSON.stringify(info)===raw?info:{}});
      } catch { /* optional subset */ }
      continue;
    }
    if (text.startsWith(readyTag+"runId="+scope.run+" ") && text.includes(" stage=native-turn-handoff outcome=ready ")) {
      handoffs.push({at,process:rec.process,raw:text.slice(readyTag.length)});
      continue;
    }
    if (text.startsWith(slow+"runId="+scope.run+" ") && text.includes(" qqFilter")) {
      builds.push({at,process:rec.process,raw:text.slice(slow.length)});
    }
  }
  if (!ingress.length) return failed("missing");
  if (ingress.length!==1 || first.length>1 || setup.length>1 || builds.length>2) return failed("ambiguous");
  const src=ingress[0], received=src.at-src.elapsed;
  if (src.elapsed>50 || received>range.start || [...first,...setup,...builds].some(r=>r.process!==src.process))
    return failed("ambiguous");
  const setupSample=setup[0]?readSetup(setup[0].raw,setup[0].at,received,range.start):null;
  const tools=builds.map(row=>readBuild(row.raw,row.at,range,scope));
  const invalidTools=tools.some(t=>!t) || new Set(tools.map(t=>t?.phase)).size!==tools.length;
  const firstTextMs=first[0]?.elapsed ?? null;
  const beforeAgentMs=range.start-Math.floor(received);
  if (first.length && (Math.abs(first[0].at-received-firstTextMs)>150 || firstTextMs<beforeAgentMs ||
      first[0].at>range.end+200)) return failed("ambiguous");
  const relay=relayTiming(relays,src,scope,range,firstTextMs,beforeAgentMs);
  const handoff=handoffTiming(handoffs,src,scope,range,contexts,runtimes,
    firstTextMs==null?null:firstTextMs-beforeAgentMs);
  // Only join samples inside this verified turn. These spans can overlap
  // one another and never contribute additional time to the primary clock.
  const current={runHash:run,sessionKey:scope.sessionKey,process:src.process,
    received,start:range.start,end:range.end};
  return {version:1,state:"matched",receivedAt:Math.floor(received),firstTextMs,beforeAgentMs,
    ...readMailbox(selections,current), ...readPreclock(clocks,current),
    ...(relay?{relay}:{}),...(handoff?{handoff}:handoffs.length?{handoffInvalid:true}:{}),
    agentToFirstTextMs:firstTextMs==null?null:firstTextMs-beforeAgentMs,
    setup:setupSample, setupInvalid:!!setup.length && !setupSample, builds:invalidTools?[]:tools,
    buildsInvalid:invalidTools};
}

function eligible({sessionKey,session,rawSessionId,trigger,selected,inbound,route}) {
  if (typeof sessionKey!=="string" || typeof rawSessionId!=="string" || typeof route?.targetId!=="string") return null;
  const group=groupPattern.exec(sessionKey)?.[1]?.toLowerCase();
  const meta=trigger?.__openclaw, transport=meta?.transport;
  if (!group || trigger?.role!=="user" || selected?.role!=="assistant" || selected.model==="delivery-mirror" ||
      route?.scope!=="group" || route.accountId!=="default" || route.targetId?.toLowerCase()!==group ||
      session?.key!==sessionKey || !sidPattern.test(rawSessionId) || rawSessionId!==session.sessionId ||
      !canCorrelateQqId(inbound) || !runPattern.test(inbound) || transport?.channel!=="qqbot" ||
      transport.accountId!=="default" || transport.messageId!==inbound ||
      meta.runId!==inbound || selected.__openclaw?.runId!==inbound ||
      !time(trigger.timestamp) || !time(selected.timestamp) || selected.timestamp<trigger.timestamp) return null;
  return {sessionKey,sid:rawSessionId,group,run:inbound,native:nativeIdentity(trigger,selected),trigger:trigger.timestamp,answer:selected.timestamp};
}

// The file reader can identify a QQ fragment by run and group, but does not
// carry the journal's boot, PID and invocation. Recheck each caller's current
// facts after the shared lookup. Never write them back into the cache.
function checkFileEvidence(cached, receivedAt, firstTextMs) {
  if (cached.state!=="matched") return cached;
  const {agentWindowMs,...result}=cached;
  if (receivedAt!=null && (!time(receivedAt) || Math.abs(receivedAt-result.receivedAt)>fileToleranceMs))
    return failed("ambiguous");
  if (firstTextMs==null) return result;
  if (!Number.isSafeInteger(firstTextMs) || !ms(firstTextMs)) return failed("ambiguous");
  if (result.firstTextMs!=null)
    return firstTextMs===result.firstTextMs ? result : failed("ambiguous");
  const toPartial=firstTextMs-result.beforeAgentMs;
  if (toPartial<0 || toPartial>agentWindowMs+200) return failed("ambiguous");
  if (result.relay) {
    const relay=checkRelayBoundary(result.relay,toPartial);
    if (!relay) return failed("ambiguous");
    result.relay=relay;
  }
  result.firstTextSource="file-only";
  return result;
}

export function createQqHostPhases({audit, gatewayUrl, readJournal=journal, uid=process.getuid?.(), now=Date.now}) {
  const cache=new Map(), pending=new Map();
  async function load(scope) {
    try {
      const report=await audit({sessionKey:scope.sessionKey,runId:scope.run,limit:32});
      if (!report || report.nextCursor || report.hasMore===true) return failed("incomplete");
      const bounds=auditWindow(report.events,scope);
      if (!bounds) return failed("unverified");
      const result=correlate(await readJournal({lo:bounds.lo,hi:bounds.hi,uid}),scope,bounds,uid);
      return result.state==="matched" ? {...result,agentWindowMs:bounds.end-bounds.start} : result;
    } catch {return failed("unavailable");}
  }
  return async function hostPhases(input) {
    const scope=eligible(input ?? {});
    if (!scope) return null;
    let endpoint;
    try { endpoint=new URL(gatewayUrl); } catch { return failed("unavailable"); }
    const {hostname,protocol}=endpoint;
    if (!Number.isSafeInteger(uid) || !["ws:","wss:"].includes(protocol) ||
        !["localhost","127.0.0.1","[::1]"].includes(hostname)) return failed("unavailable");
    const {receivedAt,firstTextMs}=input, refresh=input.refresh===true;
    // Keep missing or conflicting observations from a narrower query out of
    // the wider lookup. All callers still check their own file evidence.
    if (input.allowReceivedHint===true && time(receivedAt) && ms(scope.trigger-receivedAt) &&
        receivedAt-fileToleranceMs<scope.trigger-2000) scope.hintLo=receivedAt-fileToleranceMs;
    const id=sha(JSON.stringify(scope)), t=now();
    let slot=pending.get(id);
    if (slot) {
      if (refresh) slot.manual=true;
    } else {
      const prior=cache.get(id);
      if (prior && t>=prior.at && t-prior.at<prior.ttl &&
          (!refresh || (prior.manual && t-prior.at<refreshCooldownMs))) {
        return checkFileEvidence(prior.value,receivedAt,firstTextMs);
      }
      if (pending.size>=2) return failed("busy");
      slot={manual:refresh};
      slot.task=load(scope).then(value=>{
        cache.delete(id);
        if (cache.size>=64) cache.delete(cache.keys().next().value);
        cache.set(id,{value,at:now(),manual:slot.manual,ttl:value.state==="matched" && value.setup?30000:3000});
        return value;
      }).finally(()=>pending.delete(id));
      pending.set(id,slot);
    }
    return checkFileEvidence(await slot.task,receivedAt,firstTextMs);
  };
}

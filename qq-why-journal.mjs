// Same systemd user unit and strict budgets as the existing QQ trace reader.
// No user field or message identifier is interpolated into an argv or pattern.
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {createHash} from "node:crypto";
import {validQqLatencyTail} from "./qq-latency-tail.mjs";
import {readPreclock} from "./qq-preclock.mjs";

// Optional mapping for the two SDK diagnostic labels. No session order or
// user-editable display name is evidence of an SDK label.
export function groupAliasFor(key, env=process.env) {
  if (typeof key!=="string") return null;
  const group=/^agent:main:qqbot:(?:default:)?group:([a-f0-9]{32})$/i.exec(key)?.[1].toLowerCase();
  if (!group) return null;
  const matches=id=>typeof id==="string" && /^[a-f0-9]{32}$/i.test(id) && group===id.toLowerCase();
  const recent=matches(env?.GROUP_NEW_OPENID), prior=matches(env?.GROUP_OLD_OPENID);
  return recent===prior ? null : recent ? "new" : "old";
}

const run=promisify(execFile);
const uidUnit="openclaw-gateway.service", bytes=256*1024, maxRows=128, windowMs=180000;
const fields="MESSAGE,_PID,_UID,_BOOT_ID,_SYSTEMD_USER_UNIT,_SYSTEMD_INVOCATION_ID";
const grep=String.raw`\[qq-latency\] id=ROBOT\S+ group=[a-fA-F0-9]{6,32} phase=(received|first-partial|qq-send-ok|qq-send-error|complete) |\[qq-preclock128\] |\[qq-listen54\] |\[qq-queue\] \{[^\r\n]{0,300}"phase":"preflight-end"|\[qq-deadline\] \{[^\r\n]{0,300}"phase":"queue-expired"`;
const shortHash=value=>createHash("sha256").update(value,"utf8").digest("hex").slice(0,16);
const bounded=x=>Number.isSafeInteger(x) && x>=0 && x<=windowMs;
const stamp=x=>Number.isSafeInteger(x) && x>=1e12 && x<1e13;
const clock=n=>"@"+Math.floor(n/1000)+"."+String(n%1000).padStart(3,"0");
const conflict=()=>({evidence:"conflict"});
const missing=evidence=>({evidence});

async function query({lo,hi,uid,withRequests}) {
  if (process.platform!=="linux" || uid!==process.getuid?.()) throw Error("journal unavailable");
  const pattern=withRequests ? grep+String.raw`|\[qq-send-breakdown\] ` : grep;
  const args=["--quiet","--all","--no-pager","-o","json","--output-fields="+fields,
    "--since="+clock(lo),"--until="+clock(hi),"-n",String(maxRows+1),"--grep",pattern,
    "_UID="+uid,"_SYSTEMD_USER_UNIT="+uidUnit];
  try {
    const {stdout}=await run("/usr/bin/journalctl",args,{
      encoding:"utf8",maxBuffer:bytes,timeout:2200,killSignal:"SIGKILL",windowsHide:true,
      env:{LC_ALL:"C",PATH:"/usr/bin:/bin"},
    });
    return stdout;
  } catch(e) {
    if (e.code===1 && !e.killed && !e.stdout && !e.stderr) return "";
    throw Error("journal unavailable");
  }
}

function parseEntry(row,bounds,uid) {
  if (row==null || row._UID!==String(uid) || row._SYSTEMD_USER_UNIT!==uidUnit ||
      typeof row._PID!=="string" || !/^[1-9]\d{0,8}$/.test(row._PID) ||
      !["_BOOT_ID","_SYSTEMD_INVOCATION_ID"].every(k=>typeof row[k]==="string" && /^[a-f0-9]{32}$/.test(row[k])) ||
      typeof row.__REALTIME_TIMESTAMP!=="string" || !/^\d{15,16}$/.test(row.__REALTIME_TIMESTAMP) ||
      typeof row.MESSAGE!=="string" || row.MESSAGE.length>16384 || /[\r\n\0]/.test(row.MESSAGE)) return;
  const at=Number(row.__REALTIME_TIMESTAMP)/1000;
  if (at<bounds.lo || at>bounds.hi) return;
  const body=row.MESSAGE.replace(/^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)\s+/,"");
  return {at,process:[row._BOOT_ID,row._PID,row._SYSTEMD_INVOCATION_ID].join("/"),body};
}
function emitted(raw) {
  try {
    const o=JSON.parse(raw);
    return o && typeof o==="object" && !Array.isArray(o) && JSON.stringify(o)===raw ? o : null;
  } catch { return null; }
}
function targetHashes(group) {
  const set=new Set();
  for (const g of [group,group.toUpperCase()]) for (const prefix of ["","qqbot:group:","group:"])
    set.add(shortHash(prefix+g));
  return set;
}

// A caller-owned, independently verified alias is required for this optional
// SDK channel. A send error alone need not have made a network request.
function sdkAttempt(r,alias) {
  const list=r?.requests;
  return r?.schema==="qq-send-local-boundaries-v1" && r.groupAlias===alias && r.mode==="sdk_delivery" &&
    r.method==="sendText" && ["error","aborted"].includes(r.outcome) && r.receiptExecuted===true &&
    r.requestOverflowCount===0 && Array.isArray(list) && list.length===r.requestCount &&
    list.length>0 && list.length<=16 && list.every((x,i)=>x?.kind==="message" && x.index===i+1 &&
      (x.status===null || Number.isSafeInteger(x.status) && x.status>=400 && x.status<=599)) &&
    list.some(x=>["fetch","headers","body","parsed"].includes(x.terminalStage) &&
      Number.isFinite(x.requestToFetchMs) && x.requestToFetchMs>=0 && x.requestToFetchMs<=windowMs);
}
function correlate(data,bounds,uid,scope,a,hint,alias) {
  if (typeof data!=="string" || Buffer.byteLength(data)>bytes) return missing("incomplete");
  const lines=data.trimEnd().split("\n").filter(Boolean);
  if (lines.length>maxRows) return missing("incomplete");
  const clocks=[],marks=[],queue=[],deadlines=[],listens=[],requests=[];
  const targets=targetHashes(scope.group);
  for (const line of lines) {
    const rec=parseEntry(JSON.parse(line),bounds,uid);
    if (!rec) return missing("incomplete");
    const {body}=rec;
    const pref=/^\[qqbot\] \[([^\]]{1,64})\] \[qq-latency\] id=(\S{1,256}) group=([a-zA-Z0-9_-]{1,80}) phase=([a-z-]{1,48}) elapsedMs=(\d{1,8})(?: (.*))?$/.exec(body);
    if (pref && pref[2]===scope.run) {
      const [,account,,group,phase,ms,tail=""]=pref;
      if (account!=="default" || ![scope.group,scope.group.slice(0,6)].includes(group.toLowerCase()) ||
          !bounded(+ms) || !validQqLatencyTail(tail,phase)) return conflict();
      marks.push({...rec,phase,elapsed:+ms});
      continue;
    }
    if (body.includes("[qq-preclock128] ")) {clocks.push(rec);continue;}
    const tag=/^(?:\[qqbot\] \[default\] )?\[qq-(queue|deadline|listen54|send-breakdown)\] (\{.*\})$/.exec(body);
    if (!tag) continue;
    const obj=emitted(tag[2]);
    if (!obj) continue;
    if (tag[1]==="queue" && obj.messageHash===scope.sourceHash && obj.phase==="preflight-end" &&
        obj.schema===1 && obj.layer==="sdk" && targets.has(obj.keyHash) && stamp(obj.atMs) &&
        Math.abs(obj.atMs-rec.at)<=150 && Number.isFinite(obj.waitMs) && obj.waitMs>=0 && obj.waitMs<=windowMs)
      queue.push({...rec,obj});
    if (tag[1]==="deadline" && obj.v===1 && obj.scope==="group" && obj.id===scope.sourceHash &&
        obj.phase==="queue-expired" && obj.ownerAcquired===false && bounded(obj.elapsedMs))
      deadlines.push({...rec,obj});
    if (tag[1]==="listen54" && obj.v===1 && obj.sourceHash===scope.sourceHash)
      listens.push({...rec,obj});
    if (alias && tag[1]==="send-breakdown" && obj.sourceHash===scope.sourceHash)
      requests.push({...rec,obj});
  }
  const all=name=>marks.filter(r=>r.phase===name), origins=all("received");
  if (!origins.length) return missing("missing");
  const origin=origins[0], received=origin.at-origin.elapsed, receivedAt=Math.floor(received);
  if (origins.length!==1 || origin.elapsed>50 || !stamp(receivedAt) ||
      hint!=null && Math.abs(receivedAt-hint)>150 ||
      a.start!=null && receivedAt>a.start ||
      [...marks,...queue,...deadlines,...listens,...requests].some(r=>r.process!==origin.process || r.at<received-5) ||
      marks.some(r=>Math.abs(r.at-received-r.elapsed)>150)) return conflict();

  const complete=all("complete"), first=all("first-partial"), ack=all("qq-send-ok"), error=all("qq-send-error");
  // Multiple segments can be acknowledged within one turn. The earliest
  // confirmation says only that QQ accepted at least one submission.
  const start=a.start==null ? null : a.start-receivedAt;
  if (complete.length>1 || first.length>1 || queue.length>1 || deadlines.length>1 || listens.length>1 ||
      a.end!=null && complete.length && complete[0].at<a.end-150 ||
      complete.length && marks.some(r=>r.at>complete[0].at+150) ||
      first.length && (start==null || first[0].elapsed<start || a.end!=null && first[0].at>a.end+200) ||
      [...error,...ack].some(r=>start!=null && r.elapsed<start)) return conflict();
  const expired=queue[0]?.obj.resolvedDisposition==="expired" && deadlines.length===1 &&
    Math.abs(deadlines[0].at-queue[0].at)<=150 && queue[0].obj.waitMs<=queue[0].at-received+150 &&
    Math.abs(deadlines[0].at-received-deadlines[0].obj.elapsedMs)<=150;
  if (expired && (ack.length || error.length || first.length || complete.length || a.start!=null || listens.length)) return conflict();
  const row={evidence:"matched",receivedAt,start,first:first[0]?.elapsed??null,
    ack:ack.length?Math.min(...ack.map(r=>r.elapsed)):null,expired,sendError:error.length>0};
  if (a.end!=null) {
    const valid=readPreclock(clocks,{runHash:scope.sourceHash,process:origin.process,received,start:a.start,end:a.end});
    if (valid.preclock) row.prepared=true;
    const listen=listens[0];
    row.listenSilent=!!(listen && listen.at>=a.start-150 && listen.at<=a.end+150 &&
      listen.obj.result==="silent" && ["with-warm","without-warm"].includes(listen.obj.gate) &&
      listen.obj.stage==="downstream" && listen.obj.caught==null && bounded(listen.obj.totalMs));
  }
  if (alias && error.length===1 && !ack.length && requests.length===1 &&
      Math.abs(error[0].at-requests[0].at)<=150 && requests[0].at>=a.start &&
      sdkAttempt(requests[0].obj,alias)) row.attempted=true;
  return row;
}

export function createWhyJournal({gatewayUrl,uid,readJournal=query,now=Date.now,groupAliasFor}={}) {
  return async (scope,a,hint)=>{
    try {
      const {hostname,protocol}=new URL(gatewayUrl);
      if (!Number.isSafeInteger(uid) || uid<0 || !["ws:","wss:"].includes(protocol) ||
          !["localhost","127.0.0.1","[::1]"].includes(hostname)) return missing("unavailable");
      const start=a.start??scope.triggerAt;
      let lo=Math.min(scope.triggerAt,start)-2000;
      if (stamp(hint) && hint<lo && bounded(start-hint) && (a.end??start)-hint<windowMs-200)
        lo=hint-150;
      const hi=Math.min(now(),lo+windowMs,a.end==null ? Infinity : a.end+30000);
      if (!stamp(lo) || !stamp(hi) || hi<start || (a.end??start)>hi || hi<=lo) return missing("incomplete");
      const v=groupAliasFor?.(scope.key);
      // The deployment can opt in with an explicit monitor alias for this session.
      // Neither a display label nor a group identifier is a substitute.
      const alias=typeof v==="string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/.test(v) &&
        !/^[a-f0-9]{32}$/i.test(v) ? v : null;
      const data=await readJournal({lo,hi,uid,withRequests:!!alias});
      return correlate(data,{lo,hi},uid,scope,a,hint,alias);
    } catch {
      return missing("unavailable");
    }
  };
}

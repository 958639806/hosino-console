// End-to-end reproduction of the two examples in the release guide. All
// clocks, queue callbacks, identifiers and storage are in-memory fixtures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createQqIngress } from "./ingress/qq-ingress.cjs";
import { createQqPreflight, createQqMailbox } from "./mailbox/qq-wait.cjs";
import { createQqPreclock, preclockFields } from "./preclock/qq-preclock.mjs";
import { createQqHandoff } from "./handoff/qq-handoff.mjs";
import { createConsoleLogs } from "../../console-logs.mjs";
import { createQqHostPhases } from "../../qq-host-phases.mjs";
import { createQqReplyTiming } from "../../qq-reply-timing.mjs";
import { renderReplyTrace } from "../../public/reply-trace.js";

const epoch = Date.UTC(2040, 0, 12, 11);
const uuid = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const sessionId = uuid(1), threadId = uuid(2), turnId = uuid(3);
const groupId = "ac".repeat(16), sessionKey = "agent:main:qqbot:group:" + groupId;

function memoryLogs(file) {
  const bytes = Buffer.from(file.map(row => JSON.stringify(row)+"\n").join(""));
  const entry = { name:"openclaw-2040-01-12.log", isFile:()=>true, isSymbolicLink:()=>false };
  const stat = {...entry, dev:1, ino:1, size:bytes.length,
    birthtimeMs:epoch, mtimeMs:epoch+4000, ctimeMs:epoch+4000};
  const io = {
    list:()=>[entry], next:items=>items.shift(), close(){}, stat:()=>stat,
    open:()=>bytes, info:()=>stat, done(){},
    read:(src,dest,n,offset)=>src.copy(dest,0,offset,offset+n)
  };
  return createConsoleLogs({logDir:"memory-only",env:{},now:()=>epoch+6000,io});
}

async function example(which, options={}) {
  let tick=0;
  const runId="ROBOT-synthetic-guide-"+which+"=";
  const generation="synthetic-lifetime-"+which;
  const source=Object.freeze({kind:"external-user-text", channel:"qqbot", accountId:"default",
    groupId, sessionKey, messageId:runId, runId, generation, fresh:true});
  const dispatch=Object.freeze({source, runId, generation, sessionKey, accountId:"default",
    threadId, turnId, kind:"turn", model:"gpt-6-luna"});
  const journal=[], file=[];
  const wall=()=>epoch+Math.floor(tick);
  function writeLine(MESSAGE) {
    if (MESSAGE.startsWith("[qqbot] [default] ")) file.push({time:wall(),message:MESSAGE});
    if (MESSAGE.includes("[qq-queue]")) return;
    journal.push({MESSAGE,_UID:"101",_PID:"800",_BOOT_ID:"b".repeat(32),
      _SYSTEMD_USER_UNIT:"openclaw-gateway.service",_SYSTEMD_INVOCATION_ID:"c".repeat(32),
      __REALTIME_TIMESTAMP:String(epoch*1000+Math.round(tick*1000))});
  }
  const common={allowedGroups:[groupId],expiresAt:epoch+60000,limit:4,now:()=>tick,wall,
    isCurrent:(s,d)=>s===source && (d===undefined || d===dispatch),writeLine};
  const ingress=createQqIngress(common);
  const waits={...common,coverage:"missing"};
  const sdk=createQqPreflight(waits), queue=createQqMailbox(waits);
  const front=createQqPreclock(common);
  const handoff=createQqHandoff({...common,format:options.format ?? "echo"});

  ingress.received(source);
  sdk.begin(source);
  tick=0.38;
  sdk.end(source,dispatch,"acquired");
  if (which==="A") {
    const box={}, previous={};
    tick=50; queue.reserve(source,box,previous);
    tick+=1480; queue.claimEnded(box,previous);
    tick+=20; queue.selected(source,dispatch,box);
  } else {
    tick=100; front.begin(source);
    for (const field of preclockFields) {
      tick+=field==="skillsMs" ? 400 : field==="sessionMs" ? 240 : 8;
      front.mark(source,field);
    }
    assert.equal(tick,900);
  }
  const start=which==="A"?2000:1000;
  tick=start;
  if (which==="B") {
    handoff.begin(source,dispatch,sessionId);
    for (const [name,ms] of [["connection",20],["runtime",10],["tools",70],["context",640],
      ["prompt",100],["runtime-start",330],["thread-route",20],["turn-request",10]]) {
      const begin=tick;
      handoff.start(dispatch,name);
      if (name==="context") {
        handoff.start(dispatch,"history-initial-read");
        front.beginHistory(source);
        tick+=580; front.finishHistory(source,false,true);
        tick+=20; handoff.end(dispatch,"history-initial-read");
      }
      if (name==="runtime-start") {
        handoff.start(dispatch,"thread-lifecycle");
        tick+=300; handoff.end(dispatch,"thread-lifecycle","resumed");
      }
      tick=begin+ms;
      handoff.end(dispatch,name);
    }
    handoff.ready(dispatch);
    assert.equal(tick,start+1200);
  }
  tick=3600;
  ingress.firstPartial(source,dispatch,true);
  for (const recorder of [ingress,sdk,queue,front,handoff]) recorder.stop();
  const events=["started","finished"].map((phase,index)=>({
    kind:"agent_run",agentId:"main",sessionKey,sessionId,runId,action:"agent.run."+phase,
    status:index?"succeeded":"started",occurredAt:epoch+(index?4000:start)
  }));
  const session={key:sessionKey,sessionId,deliveryContext:{channel:"qqbot",accountId:"default",to:"qqbot:group:"+groupId}};
  const mirrorIdentity=turnId+":assistant";
  const raw={sessionKey,sessionId,messages:[
    {role:"user",timestamp:epoch,content:"synthetic input",__openclaw:{id:"in",runId,
      transport:{channel:"qqbot",accountId:"default",messageId:runId}}},
    {role:"assistant",timestamp:epoch+3900,model:dispatch.model,content:"synthetic reply",
      __openclaw:{id:"out",runId,mirrorOrigin:"codex-app-server",mirrorIdentity,
        idempotencyKey:"codex-app-server:"+threadId+":"+mirrorIdentity}}
  ]};
  const hostPhases=createQqHostPhases({uid:101,gatewayUrl:"ws://127.0.0.1",now:()=>epoch+6100,
    audit:async()=>({events}),readJournal:async({lo,hi})=>journal
      .filter(row=>+row.__REALTIME_TIMESTAMP>=lo*1000 && +row.__REALTIME_TIMESTAMP<=hi*1000)
      .map(row=>JSON.stringify(row)).join("\n")});
  const lookup=createQqReplyTiming({logs:memoryLogs(file),hostPhases});
  const result=await lookup({sessionKey,session,raw,messageId:"out",includeHost:true});
  const html=renderReplyTrace({schema:1,status:"ok",scope:"turn",phases:result.phases,hostTiming:result.hostTiming});
  for(const value of [sessionId,sessionKey,runId,threadId,turnId,generation,groupId,"synthetic input","synthetic reply"]) {
    assert(!JSON.stringify(result).includes(value));
    assert(!html.includes(value));
  }
  const host=result.hostTiming;
  assert.equal(host?.state,"matched");
  assert.equal(host.beforeAgentMs,start);
  assert.equal(host.firstTextMs,3600);
  assert.equal(result.phases.preflightMs,0.38);
  assert.match(html,/0\.38 毫秒/);
  return {host,html};
}

test("guide A: distinct SDK and same-group intervals; prior work accounts for most of the queue",async()=>{
  const {host,html}=await example("A");
  assert.deepEqual(host.mailbox,{waitMs:1500,heldMs:1480,otherMs:20});
  assert.equal(host.mailbox.waitMs/host.beforeAgentMs,0.75);
  assert.equal(host.preclock,undefined);
  assert.match(html,/同群等待/);
});

for (const format of ["plain","echo"]) {
  test("guide B: measured preparation, independent history and native handoff ("+format+")",async()=>{
    const {host,html}=await example("B",{format});
    assert.equal(host.mailbox,undefined);
    assert.equal(host.preclock?.ms,800);
    assert.equal(host.preclock.parts.skillsMs,400);
    assert.equal(host.preclock.parts.sessionMs,240);
    assert.equal(Object.keys(host.preclock.parts).length,22);
    assert.deepEqual(host.historyFast,{ms:580,cold:false,hot:true});
    assert.equal(host.handoff?.ms,1200);
    assert.equal(host.handoff.historyReadMs,600);
    assert.equal(host.handoff.threadMs,300);
    assert.equal(host.handoff.resumed,true);
    assert.match(html,/准备技能快照最久/);
  });
}

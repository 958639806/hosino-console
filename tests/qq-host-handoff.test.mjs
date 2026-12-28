import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createQqHostPhases} from "../qq-host-phases.mjs";

const base=Date.UTC(2026,11,20,11);
const sid="00000000-0000-4000-8000-000000000001";
const thread="00000000-0000-4000-8000-000000000002";
const turn="00000000-0000-4000-8000-000000000003";
const group="a".repeat(32),sessionKey="agent:main:qqbot:group:"+group;
const names=["connection","runtime","tools","context","prompt","runtime-start","thread-route","turn-request"];
const values=[12,0,141,561,120,326,16,2];
const expected={ms:1178,connectionMs:12,runtimeMs:0,toolsMs:141,contextMs:561,promptMs:120,
  runtimeStartMs:326,historyReadMs:404,threadMs:208,resumed:true,readyToQqPartialMs:820};

function fixture(run="ROBOT-handoff-synthetic",durations=values) {
  const key="codex-app-server:"+thread+":"+turn;
  const hash=createHash("sha256").update(run).digest("hex").slice(0,16);
  const meta=role=>({runId:run,mirrorOrigin:"codex-app-server",mirrorIdentity:turn+":"+role,idempotencyKey:key+":"+role});
  const input={sessionKey,session:{key:sessionKey,sessionId:sid},rawSessionId:sid,inbound:run,
    route:{scope:"group",accountId:"default",targetId:group},
    trigger:{role:"user",timestamp:base-1,__openclaw:{...meta("prompt"),transport:{channel:"qqbot",accountId:"default",messageId:run}}},
    selected:{role:"assistant",timestamp:base+3100,model:"gpt-6-luna",__openclaw:meta("assistant")}};
  const evidence={sessionKey,sessionId:sid,agentId:"main",kind:"agent_run",runId:run};
  const events=[{...evidence,action:"agent.run.started",status:"started",occurredAt:base+1000},
    {...evidence,action:"agent.run.finished",status:"succeeded",occurredAt:base+3300}];
  const row=(at,MESSAGE)=>({_UID:"42",_PID:"700",_SYSTEMD_USER_UNIT:"openclaw-gateway.service",
    _BOOT_ID:"b".repeat(32),_SYSTEMD_INVOCATION_ID:"c".repeat(32),
    __REALTIME_TIMESTAMP:String((base+at)*1000+100),MESSAGE:new Date(base+at).toISOString()+" "+MESSAGE});
  const latency=(at,phase)=>row(at,"[qqbot] [default] [qq-latency] id="+run+" group="+group.slice(0,6)+" phase="+phase+" elapsedMs="+at);
  let totalMs=0;
  const stages=names.map((name,i)=>({name,durationMs:durations[i],elapsedMs:(totalMs+=durations[i])}));
  const text=stages.map(s=>s.name+":"+s.durationMs+"ms@"+s.elapsedMs+"ms").join(",");
  const fields={runId:run,sessionId:sid,sessionKey,stage:"native-turn-handoff",outcome:"ready",totalMs,stages};
  const tail=Object.entries(fields).map(([name,value])=>name+"="+(typeof value==="string"&&!value.includes("=")?value:JSON.stringify(value))).join(" ");
  const head="[agent/embedded] codex app-server preparation timings runId="+run+" sessionId="+sid+
    " stage=native-turn-handoff outcome=ready totalMs="+totalMs+" stages="+text;
  const ready=row(1002+totalMs,head+" "+tail);
  const context=row(1715,"[agent/embedded] codex app-server context breakdown runHash="+hash+
    " totalMs=560 stages=history-initial-read:404ms@411ms");
  const runtime=row(2160,"[agent/embedded] codex QQ runtime-start timings "+JSON.stringify({
    run:hash,outcome:"completed",totalMs:325,attempts:1,action:"resumed",clientTag:"hidden",threadTag:"hidden",
    stagesMs:{"thread-lifecycle":208}}));
  const entries=[latency(0,"received"),context,runtime,ready,latency(3000,"first-partial")];
  const get=()=>createQqHostPhases({gatewayUrl:"ws://127.0.0.1:12345",uid:42,now:()=>base+4100,
    audit:async()=>({events}),readJournal:async()=>entries.map(e=>JSON.stringify(e)).join("\n")})(input);
  return {get,entries,ready,context,runtime,head,tail,input};
}

test("12.3 preparation console metadata confirms the same native handoff as a text-only warning",async()=>{
  for (const run of ["ROBOT-synthetic","ROBOT-synthetic==",'ROBOT-synthetic"=\\']) {
    const x=fixture(run), r=await x.get();
    assert.equal(r.state,"matched");
    assert.deepEqual(r.handoff,expected);
    assert.equal(r.handoffInvalid,undefined);
    for (const id of [run,sessionKey,sid,thread,turn,"hidden","elapsedMs","durationMs","turn-request"]) {
      assert(!JSON.stringify(r).includes(id));
    }
    x.ready.MESSAGE=x.head;
    assert.deepEqual(await x.get(),r);
  }
});

test("the original warning and all metadata must agree, including nested stage boundaries",async()=>{
  for (const change of [
    s=>s.replace("ROBOT-handoff","ROBOT-other"),s=>s.replace(sid,thread),s=>s.replace(group,"d".repeat(32)),
    s=>s.replace(sessionKey,"***"),s=>s.replace("stage=native-turn-handoff","stage=other"),
    s=>s.replace("outcome=ready","outcome=failed"),s=>s.replace("totalMs=1178","totalMs=1179"),
    s=>s.replace('"durationMs":12','"durationMs":11'),s=>s.replace('"elapsedMs":12','"elapsedMs":13'),
    s=>s.replace('"durationMs":12','"durationMs":1,"durationMs":12'),s=>s.replace('"name":"runtime"','"name":"context"'),
    s=>s.replace('"durationMs":2,"elapsedMs":1178','"durationMs":1,"elapsedMs":1178'),
    s=>s.replace(" sessionKey="+sessionKey,""),s=>s.replace("runId=","runId=wrong runId="),s=>s.replace(" stages=", " duplicate=1 stages="),
    s=>s+" "+s,s=>s.slice(0,-2),s=>s.slice(0,-8)+"...(truncated)",s=>s+" [truncated]",
    s=>s.replace("runId=", "RUNID="),s=>s.replace("runId=ROBOT-handoff-synthetic","runId=\"ROBOT-handoff-synthetic\"")
  ]) {
    const x=fixture(), altered=change(x.tail);assert.notEqual(altered,x.tail);
    x.ready.MESSAGE=x.head+" "+altered;
    const r=await x.get();
    assert.equal(r.state,"matched");assert.equal(r.firstTextMs,3000);
    assert.equal(r.handoff,undefined);assert.equal(r.handoffInvalid,true);
  }
});

test("a metadata echo is not an independent timing source or a substitute for run ownership",async()=>{
  for (const change of [
    x=>x.entries.push({...x.ready}),
    x=>x.ready._PID="701",x=>x.ready._BOOT_ID="d".repeat(32),x=>x.ready._SYSTEMD_INVOCATION_ID="d".repeat(32),
    x=>x.ready.__REALTIME_TIMESTAMP=String((base+1090)*1000),
    x=>x.ready.__REALTIME_TIMESTAMP=String((base+3502)*1000),
    x=>x.ready.MESSAGE=x.ready.MESSAGE.replace(sid,thread),
    x=>x.ready.MESSAGE=x.ready.MESSAGE.replace("totalMs=1178","totalMs=01178"),
    x=>x.ready.MESSAGE=x.ready.MESSAGE.replace("turn-request:2ms@1178ms","turn-request:2ms@1179ms")
      .replace('"durationMs":2,"elapsedMs":1178','"durationMs":2,"elapsedMs":1179'),
    x=>x.ready.MESSAGE=x.ready.MESSAGE.replace("runtime:0ms@12ms","runtime:0ms@11ms")
      .replace('"durationMs":0,"elapsedMs":12','"durationMs":0,"elapsedMs":11'),
    x=>x.ready.MESSAGE=x.ready.MESSAGE.replace("context:561ms@714ms","context:562ms@714ms"),
    x=>x.ready.MESSAGE=x.ready.MESSAGE.replace("runtime:0ms@12ms","connection:0ms@12ms"),
    x=>x.ready.MESSAGE=x.head+" runId=ROBOT-handoff-synthetic",
    x=>x.ready.MESSAGE=x.head+" sessionKey="+sessionKey,
    x=>x.ready.MESSAGE=x.head+" stages="+x.tail.split(" stages=")[1],
    x=>x.input.selected.__openclaw.mirrorIdentity=thread+":assistant"
  ]) {
    const x=fixture();change(x);
    const r=await x.get();
    assert.equal(r.state,"matched");assert.equal(r.handoff,undefined);assert.equal(r.handoffInvalid,true);
  }
});

test("a missing handoff or a different run is unknown, never an invalid or zero handoff",async()=>{
  for (const change of [x=>x.entries.splice(3,1),x=>x.ready.MESSAGE=x.ready.MESSAGE.replaceAll("ROBOT-handoff","ROBOT-other")]) {
    const x=fixture();change(x);
    const r=await x.get();assert.equal(r.state,"matched");assert.equal(r.handoff,undefined);assert.equal(r.handoffInvalid,undefined);
  }
});

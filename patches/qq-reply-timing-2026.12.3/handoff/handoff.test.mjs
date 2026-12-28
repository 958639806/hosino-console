import test from "node:test";
import assert from "node:assert/strict";
import { createQqHandoff } from "./qq-handoff.mjs";
import { createQqIngress } from "../ingress/qq-ingress.cjs";
import { createQqHostPhases } from "../../../qq-host-phases.mjs";

// All identifiers, clocks, journal rows and events below are synthetic.
const base = 10 ** 12 + 60000, group = "ba".repeat(16), key = "agent:main:qqbot:group:" + group;
const uuid = n => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
const sid = uuid(1), thread = uuid(2), turn = uuid(3);
const steps = [["connection",5],["runtime",3],["tools",17],["context",36],
  ["prompt",8],["runtime-start",40],["thread-route",1],["turn-request",0]];

function pair(n = 1, source = {}, dispatch = {}) {
  const input = new AbortController(), task = new AbortController();
  const id = "ROBOT-synthetic/" + n + ".q=";
  const s = Object.freeze({kind:"external-user-text",channel:"qqbot",accountId:"default",groupId:group,
    sessionKey:key,runId:id,messageId:id,fresh:true,generation:"synthetic-" + n,signal:input.signal,...source});
  const d = Object.freeze({source:s,runId:s.runId,sessionKey:s.sessionKey,accountId:s.accountId,
    generation:s.generation,model:"gpt-6-luna",signal:task.signal,...dispatch});
  return {s,d,input,task};
}
function fixture(options = {}) {
  const x = {t:0,skew:0,allow:true,rows:[]};
  const wall = () => base + Math.floor(x.t) + x.skew;
  x.options = {
    allowedGroups:[group],limit:4,expiresAt:base+60000,wall,now:()=>x.t,
    isCurrent:(s,d)=>x.allow && (!d || d.source===s),
    writeLine:MESSAGE=>x.rows.push({MESSAGE,_PID:"71",_UID:"42",_BOOT_ID:"a".repeat(32),
      _SYSTEMD_INVOCATION_ID:"b".repeat(32),_SYSTEMD_USER_UNIT:"openclaw-gateway.service",
      __REALTIME_TIMESTAMP:String(wall()*1000+125)}),
    ...options
  };
  x.h = createQqHandoff(x.options);
  return x;
}
function finish(x, d, {action="resumed",nested=true,advance=0,alter} = {}) {
  const h = x.h;
  for (const [name,dt] of steps) {
    if (name==="context") x.t+=9;
    const at = x.t;
    h.start(d,name);
    if (nested && name==="context") {
      x.t+=2; h.start(d,"history-initial-read");
      x.t+=15; h.end(d,"history-initial-read");
    }
    if (nested && name==="runtime-start") {
      x.t+=12; h.start(d,"thread-lifecycle");
      x.t+=24; h.end(d,"thread-lifecycle",action);
    }
    x.t=at+dt;
    alter?.(x,d,name);
    h.end(d,name);
  }
  x.t+=5+advance;
  h.ready(d);
}
function record(x, p=pair(), opts={}) {
  x.h.begin(p.s,p.d,sid);
  finish(x,p.d,opts);
  return p;
}

async function consume({format="plain",action,nested=true,change=()=>{},id} = {}) {
  const {s,d} = pair(1,id ? {runId:id,messageId:id} : {});
  const x=fixture({format,isCurrent:(a,b)=>a===s && (!b || b===d)});
  const ingress=createQqIngress(x.options);
  ingress.received(s);
  x.t=120; record(x,{s,d},{action,nested});
  x.t=500; ingress.firstPartial(s,d,true);
  const events=["started","finished"].map((action,i)=>({kind:"agent_run",agentId:"main",runId:s.runId,
    sessionKey:key,sessionId:sid,action:"agent.run."+action,status:i?"succeeded":"started",occurredAt:base+(i?700:100)}));
  const mirrorIdentity=turn+":assistant";
  const input={sessionKey:key,rawSessionId:sid,session:{key,sessionId:sid},inbound:s.runId,
    route:{scope:"group",targetId:group,accountId:"default"},
    trigger:{role:"user",timestamp:base,__openclaw:{runId:s.runId,transport:{channel:"qqbot",accountId:"default",messageId:s.runId}}},
    selected:{role:"assistant",timestamp:base+610,model:d.model,__openclaw:{runId:s.runId,mirrorOrigin:"codex-app-server",
      mirrorIdentity,idempotencyKey:"codex-app-server:"+thread+":"+mirrorIdentity}}};
  change(x.rows,input,events);
  const read=createQqHostPhases({uid:42,gatewayUrl:"ws://localhost",now:()=>base+1000,
    audit:async()=>({events}),readJournal:async()=>x.rows.map(r=>JSON.stringify(r)).join("\n")});
  const host=await read(input);
  for(const id of [s.runId,sid,key,turn,thread,s.generation]) assert(!JSON.stringify(host).includes(id));
  return {host,rows:x.rows};
}

test("the console accepts both text and exact eight-stage echoes, with gaps left unattributed",async()=>{
  for(const format of ["plain","echo"]) for(const id of [undefined,"ROBOT-synthetic"]) {
    const {host,rows}=await consume({format,id});
    assert.equal(host.state,"matched"); assert.equal(rows.length,5);
    assert.deepEqual(host.handoff,{ms:124,connectionMs:5,runtimeMs:3,toolsMs:17,contextMs:36,promptMs:8,
      runtimeStartMs:40,historyReadMs:15,threadMs:24,resumed:true,readyToQqPartialMs:256});
    assert.equal(rows[1].MESSAGE.includes(" sessionKey="),format==="echo");
    assert(rows[1].MESSAGE.includes("turn-request:0ms@119ms"));
    assert(rows[2].MESSAGE.endsWith("history-initial-read:15ms@17ms"));
    for(const {MESSAGE} of rows.slice(2,4)) for (const field of [sid,key,"ROBOT","synthetic-"]) assert(!MESSAGE.includes(field));
  }
});

test("missing child observations and unknown actions stay unknown",async()=>{
  const {host,rows}=await consume({nested:false});
  assert.equal(rows.length,3);assert.equal(host.handoff.contextMs,36);
  for(const k of ["historyReadMs","threadMs","resumed"])assert(!Object.hasOwn(host.handoff,k));
  for(const [action,expected] of [["started",false],["resumed",true],["other",undefined],[null,undefined]]) {
    const {host:r}=await consume({action});
    assert.equal(r.handoff.threadMs,24);assert.equal(r.handoff.resumed,expected);
  }
});

test("a mismatched echo, repeated handoff, missing mirror or different invocation cannot identify a turn",async()=>{
  for(const change of [
    rows=>rows[1].MESSAGE=rows[1].MESSAGE.replace("sessionKey="+key,"sessionKey=other"),
    rows=>rows[1].MESSAGE=rows[1].MESSAGE.replace('"durationMs":5','"durationMs":6'),
    rows=>rows.push({...rows[1]}),rows=>rows[1]._SYSTEMD_INVOCATION_ID="c".repeat(32),
    (_,input)=>delete input.selected.__openclaw.idempotencyKey,
    (_,input,events)=>events[0].sessionId=uuid(4)
  ]) assert.equal((await consume({format:"echo",change})).host.handoff,undefined);
});

test("disabled and invalid configurations are inert",()=>{
  for(const h of [createQqHandoff(),createQqHandoff(null)])assert.doesNotThrow(()=>record({t:0,h}));
  for(const options of [
    {allowedGroups:[]},{allowedGroups:[group,group.slice(0,6)+"c".repeat(26)]},{allowedGroups:["a".repeat(31)]},
    {expiresAt:base},{expiresAt:base+86400001},{limit:0},{limit:21},{limit:1.5},{format:"other"},
    {records:["ready","ready"]},{records:["other"]},{records:[]},{isCurrent:null},{writeLine:null}
  ]) {
    const x=fixture(options);record(x);assert.equal(x.rows.length,0);
  }
});

test("only an authorized frozen source and dispatch of the same generation consume quota",()=>{
  const x=fixture({limit:1});
  for(const change of [{kind:"task"},{accountId:"other"},{channel:"other"},{fresh:false},{groupId:"c".repeat(32)},
    {sessionKey:"other"},{generation:""},{messageId:"ROBOT-other"},{sessionId:uuid(99)},
    {runId:"ROBOT-invalid\n",messageId:"ROBOT-invalid\n"}]) record(x,pair(1,change));
  for(const change of [{accountId:"other"},{source:pair().s},{generation:"other"},{runId:"ROBOT-other"},
    {model:"other"},{sessionKey:"other"},{sessionId:uuid(99)},{kind:"task"},{channel:"other"},
    {agentId:"other"},{groupId:"other"},{messageId:"other"},{threadId:"bad"},{turnId:"bad"}])record(x,pair(1,{},change));
  record(x,pair(1,{threadId:thread},{threadId:uuid(9)}));
  record(x,pair(1,{turnId:turn},{turnId:uuid(7)}));
  const {s,d}=pair();
  x.h.begin(s,d,"bad");finish(x,d);
  record(x,{s,d:{...d}});
  const f=Object.freeze({...d,get runId(){throw new Error("unused")}});
  record(x,{s,d:f});record(x,{s,d:new Proxy(d,{})});
  assert.equal(x.rows.length,0);record(x,pair(2,{threadId:thread},{threadId:thread,turnId:turn}));
  record(x,pair(3));assert.equal(x.rows.length,3);
});

test("cancellation, expiry, stale clocks and revocation suppress pending observations",()=>{
  for(const alter of [
    (x,p)=>x.h.cancel(p.d),x=>x.h.stop(),x=>x.allow=false,
    (_,p)=>p.input.abort(),(_,p)=>p.task.abort(),x=>x.t=-1,x=>x.t=60000,
    x=>x.skew=-1,x=>x.skew=101,x=>x.skew=60000
  ]) {
    const x=fixture(),p=pair();x.h.begin(p.s,p.d,sid);alter(x,p);finish(x,p.d);assert.equal(x.rows.length,0);
  }
  const x=fixture({expiresAt:base+124});record(x);assert.equal(x.rows.length,0);
  const y=fixture({expiresAt:base+500000});record(y,pair(),{advance:180000});assert.equal(y.rows.length,0);
});

test("duplicate, missing, crossed or out-of-order boundaries never become measurements",()=>{
  for(const mutate of [
    (h,d)=>h.start(d,"tools"),(h,d)=>h.start(d,"history-initial-read"),
    (h,d)=>h.end(d,"connection"),(h,d)=>h.ready(d),
    (h,d)=>{h.start(d,"connection");h.end(d,"runtime")},
    (h,d)=>{h.start(d,"connection");h.start(d,"connection")}
  ]) {
    const x=fixture(),{s,d}=pair();x.h.begin(s,d,sid);mutate(x.h,d);finish(x,d);assert.equal(x.rows.length,0);
  }
  const x=fixture();record(x,pair(),{alter:(x,d,n)=>{if(n==="context")x.h.start(d,"history-initial-read")}});
  assert.equal(x.rows.length,0);
});

test("same-run replay suppresses both in-flight samples, a canceled reservation is not reused",()=>{
  const x=fixture({limit:2}),a=pair(),b=pair();
  x.h.begin(a.s,a.d,sid);record(x,b);finish(x,a.d);assert.equal(x.rows.length,0);
  const c=pair(2);x.h.begin(c.s,c.d,sid);x.h.cancel(c.d);record(x,pair(3));assert.equal(x.rows.length,0);
  const y=fixture();const p=record(y);y.h.ready(p.d);record(y,pair());assert.equal(y.rows.length,3);
});

test("explicit record selection can supplement a host without duplicating its ready row",()=>{
  const x=fixture({records:["history","thread"]});record(x);
  assert.equal(x.rows.length,2);assert(x.rows.every(r=>!r.MESSAGE.includes("runId=")));
  const y=fixture({records:["ready"]});record(y);assert.equal(y.rows.length,1);
});

test("throwing or asynchronous diagnostics cannot authorize a sample or escape as an unhandled rejection",async()=>{
  const reject=async()=>{throw new Error("fixture")},fail=()=>{throw new Error("fixture")};
  for(const hook of [fail,reject,async()=>true]) for(const field of ["isCurrent","wall","now","writeLine"]){
    const x=fixture({[field]:hook});assert.doesNotThrow(()=>record(x));assert.equal(x.rows.length,0);
  }
  await new Promise(resolve=>setImmediate(resolve));
});

test("reentrant cancellation, slow writers and a permission change stop additional writes",()=>{
  for (const stop of [x=>x.h.stop(),(x,p)=>x.h.cancel(p.d),x=>x.t+=31,x=>x.allow=false]) {
    const p=pair();let calls=0;
    const x=fixture({writeLine:()=>{calls++;stop(x,p)}});
    record(x,p);assert.equal(calls,1);
  }
});

test("another active dispatch cannot close or publish the first preparation",()=>{
  const x=fixture(),a=pair(1),b=pair(2);
  x.h.begin(a.s,a.d,sid);x.h.start(a.d,"connection");
  x.t+=1;x.h.begin(b.s,b.d,sid);x.h.end(b.d,"connection");
  x.t+=1;x.h.end(a.d,"connection");
  for(const [stage,dt] of steps.slice(1)) {
    x.h.start(a.d,stage);x.t+=dt;x.h.end(a.d,stage);
  }
  x.h.ready(b.d);x.h.ready(a.d);
  assert.equal(x.rows.length,1);assert(x.rows[0].MESSAGE.includes(a.s.runId));
  assert(!x.rows[0].MESSAGE.includes(b.s.runId));
});

test("even when authorization takes time, completed stage durations only cover their own work",()=>{
  const x=fixture({isCurrent:()=>{x.t+=2;return true}}),{s,d}=pair();
  x.h.begin(s,d,sid);
  for(const [name,dt] of steps) {
    x.h.start(d,name);x.t+=dt;x.h.end(d,name);
  }
  x.h.ready(d);
  assert.equal(x.rows.length,1);
  for(const [name,dt] of steps)assert(x.rows[0].MESSAGE.includes(name+":"+dt+"ms@"));
});

test("the group snapshot is bounded and cannot grow after creation; the limit is per observer",()=>{
  const allowed=["c".repeat(32)];
  allowed[Symbol.iterator]=function*(){yield group};
  const denied=fixture({allowedGroups:allowed});
  allowed[0]=group;record(denied);assert.equal(denied.rows.length,0);
  const x=fixture({limit:20,expiresAt:base+86400000});
  for(let i=1;i<=21;i++)record(x,pair(i));
  assert.equal(x.rows.length,60);
});

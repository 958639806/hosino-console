import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createQqHostPhases} from "../qq-host-phases.mjs";
import {createQqReplyTiming} from "../qq-reply-timing.mjs";
import {renderReplyTrace} from "../public/reply-trace.js";

const T = Date.UTC(2026,11,22,8);
const group="a".repeat(32), sessionKey="agent:main:qqbot:group:"+group;
const sid="00000000-0000-4000-8000-000000000003", run="ROBOT-fixture-11";
const digest=id=>createHash("sha256").update(id,"utf8").digest("hex").slice(0,16);
function state() {
  const session={key:sessionKey,sessionId:sid,deliveryContext:{accountId:"default",channel:"qqbot",to:"qqbot:group:"+group}};
  const trigger={role:"user",timestamp:T-800,__openclaw:{id:"in",runId:run,senderIdentity:{pluginId:"qqbot",accountId:"default"},
    transport:{channel:"qqbot",accountId:"default",messageId:run}}};
  const selected={role:"assistant",timestamp:T+3250,content:"PRIVATE_REPLY",__openclaw:{id:"out",runId:run}};
  const input={sessionKey,session,rawSessionId:sid,inbound:run,trigger,selected,route:{scope:"group",accountId:"default",targetId:group}};
  const event={runId:run,sessionId:sid,sessionKey,agentId:"main",kind:"agent_run"};
  const events=[
    {...event,action:"agent.run.finished",status:"succeeded",occurredAt:T+3500},
    {...event,action:"agent.run.started",status:"started",occurredAt:T+1200},
  ];
  const line=(offset,content)=>({
    _PID:"201",_UID:"42",_SYSTEMD_USER_UNIT:"openclaw-gateway.service",_SYSTEMD_INVOCATION_ID:"f".repeat(32),
    _BOOT_ID:"d".repeat(32),__REALTIME_TIMESTAMP:String((T+offset)*1000+321),
    MESSAGE:new Date(T+offset).toISOString()+" "+content,
  });
  const latency=(kind,offset)=>line(offset,"[qqbot] [default] [qq-latency] id="+run+" group="+group.slice(0,6)+" phase="+kind+" elapsedMs="+offset);
  const setup=(overrides={})=>line(730,"[qq-setup119] "+JSON.stringify({v:1,run:digest(run),wall:T+640,ms:89.12,module:1.12,catalog:85,policy:3,vision:0,...overrides}));
  const build=(phase="runtime-tools",extra="")=>line(2200, "[agent/embedded] codex app-server dynamic tool build timings runId="+run+
    " sessionId="+sid+" phase="+phase+" totalMs=611 stages=other:50ms qqFilterSchemaMs=16 qqFilterProfileMs=3 qqFilterShellMs=500 qqFilterAliasCalled=1 qqFilterAliasMs=499"+extra);
  const entries=[latency("received",0),setup(),latency("first-partial",3000)];
  const x={input,entries,events,line,setup,build,latency,queries:0,reads:0,time:0};
  x.create=(override={})=>createQqHostPhases({
    gatewayUrl:"wss://127.0.0.1:12345",uid:42,now:()=>T+4000+x.time,
    audit:async args=>{ x.queries++; assert.deepEqual(args,{sessionKey,runId:run,limit:32}); return {events}; },
    readJournal:async req=>{
      x.reads++;assert.deepEqual(req,{lo:T-2800,hi:T+3750,uid:42});
      return entries.map(e=>JSON.stringify(e)).join("\n");
    },...override
  });
  return x;
}
const render=hostTiming=>renderReplyTrace({schema:1,scope:"turn",status:"ok",phases:{},hostTiming});
test("matched setup keeps fractions, explicit zero, and first text disjoint from first token",async()=>{
  const x=state();x.entries.reverse();
  const r=await x.create()(x.input);
  assert.equal(r.state,"matched");
  assert.equal(r.beforeAgentMs,1200);assert.equal(r.agentToFirstTextMs,1800);assert.equal(r.firstTextMs,3000);
  assert.deepEqual(r.setup,{ms:89.12,moduleMs:1.12,catalogMs:85,policyMs:3,visionMs:0});
  assert.deepEqual(r.builds,[]);
  assert.match(render(r),/未采到慢日志/);
  assert.match(render(r),/视觉能力判断<\/dt><dd>0 毫秒/);
  assert.match(render(r),/模型首 token<\/span><b>未知/);
  for (const value of [group,sid,run,digest(run),"PRIVATE_REPLY","_PID","qq-setup119"]) {
    assert(!JSON.stringify(r).includes(value));assert(!render(r).includes(value));
  }
});
test("two builds remain separate; optional alias time stays inside the shell time",async()=>{
  const x=state();
  const second=x.build("registered-tools");
  second.MESSAGE=second.MESSAGE.replace("Called=1","Called=0").replace("AliasMs=499","AliasMs=0");
  x.entries.push(x.build(),second);
  const r=await x.create()(x.input);
  assert.equal(r.builds.length,2);assert.equal(r.builds[0].phase,"runtime-tools");
  assert.deepEqual(r.builds[0],{phase:"runtime-tools",ms:611,schemaMs:16,profileMs:3,shellMs:500,aliasCalled:true,aliasMs:499});
  assert.equal(r.builds[1].aliasMs,null);
  const body=render(r);
  assert.match(body,/未调用/);assert.match(body,/注册工具/);assert.match(body,/运行时工具/);
  assert.doesNotMatch(body,/1\.222 秒|1222 毫秒|1110 毫秒/);
  assert.equal(r.firstTextMs,3000);
});
test("optional catalog loading, first partial and both samples can be absent",async()=>{
  const x=state();x.entries.splice(1,2,x.setup({ms:3,module:null,catalog:null}));
  const r=await x.create()(x.input);
  assert.equal(r.setup.moduleMs,null);assert.equal(r.setup.catalogMs,null);
  assert.equal(r.firstTextMs,null);assert.equal(r.agentToFirstTextMs,null);
  assert.match(render(r),/模型目录查询<\/dt><dd>未记录/);
  assert(!render(r).includes("<svg class=\"rt-split\""));
  x.entries.length=1;
  const y=await x.create()(x.input);
  assert.equal(y.setup,null);assert.match(render(y),/未采到/);
  x.entries.push(x.build());
  const z=await x.create()(x.input);
  assert.equal(z.setup,null); assert.equal(z.builds.length,1);
});
test("host data is requested only on an explicitly opened, uniquely bound QQ reply",async()=>{
  const x=state();
  const {session,trigger,selected}=x.input;
  const logs={refresh:async()=>({status:"ready"}),recordsFor:()=>[]};
  const fetch=createQqReplyTiming({logs,hostPhases:x.create()});
  const raw={sessionKey,sessionId:sid,messages:[trigger,selected]};
  const args={sessionKey,session,messageId:"out",raw};
  assert.equal((await fetch(args)).hostTiming,undefined);assert.equal(x.queries,0);
  const alt={...selected,__openclaw:{...selected.__openclaw,id:"sibling"}};
  assert.equal((await fetch({...args,includeHost:true,raw:{...raw,messages:[trigger,alt,selected]}})).hostTiming,undefined);
  assert.equal(x.queries,0);
  assert.equal((await fetch({...args,includeHost:true})).hostTiming.setup.ms,89.12);
  assert.equal(x.queries,1);
});
test("skip direct chats, unsupported account, mirrors and history/session contradictions before any I/O",async()=>{
  for(const change of [
    i=>i.sessionKey="agent:main:qqbot:direct:"+group, i=>i.route.scope="c2c",
    i=>i.route.targetId="b".repeat(32), i=>i.route.accountId="other", i=>i.session.key+=":2",
    i=>i.rawSessionId="unknown", i=>i.selected.model="delivery-mirror",
    i=>i.trigger.__openclaw.runId="different", i=>i.selected.__openclaw.runId="different",
    i=>i.trigger.__openclaw.transport.channel="other",i=>i.trigger.__openclaw.transport.accountId="other",
    i=>i.trigger.__openclaw.transport.messageId="mismatch",
  ]) {
    const x=state();change(x.input);assert.equal(await x.create()(x.input),null);assert.equal(x.queries,0);assert.equal(x.reads,0);
  }
  const x=state();
  assert.equal((await x.create({gatewayUrl:"wss://example.org"})(x.input)).state,"unavailable");
  assert.equal(x.queries,0);
});
test("missing or malformed identity fields fail closed before I/O",async()=>{
  const x=state(),get=x.create();
  for (const candidate of [null,undefined,{...x.input,route:{...x.input.route,targetId:[group]}},
    {...x.input,sessionKey:[sessionKey],session:{...x.input.session,key:[sessionKey]}}]) {
    assert.equal(await get(candidate),null);
  }
  const invalid=x.create({gatewayUrl:"invalid"});
  assert.equal((await invalid(x.input)).state,"unavailable");
  assert.equal(x.queries,0);assert.equal(x.reads,0);
  assert.equal((await x.create({gatewayUrl:new URL("ws://[::1]:12345")})(x.input)).state,"matched");
});
test("require a unique same-session start and finish before reading system events",async()=>{
  for (const change of [a=>a.pop(),a=>a.push(a[0]),a=>a[1].status="failed",a=>a[0].occurredAt=T+400000,
    a=>a[0].sessionKey="other",a=>a[1].runId="other",a=>a[0].sessionId="wrong",a=>a[1].agentId="other"]) {
    const x=state();change(x.events);
    assert.equal((await x.create()(x.input)).state,"unverified");assert.equal(x.reads,0);
  }
});
test("two ingresses, duplicate setup, same PID after restart and timestamp-only matches do not merge",async()=>{
  for (const mutate of [a=>a.push(a[0]),a=>a.push(a[1]),a=>a.push(a[2]),
    a=>a[1]._SYSTEMD_INVOCATION_ID="1".repeat(32),a=>a[1]._PID="601",a=>a[2]._BOOT_ID="4".repeat(32),
    a=>a[2].__REALTIME_TIMESTAMP=String((T+2700)*1000),a=>a[0].MESSAGE=a[0].MESSAGE.replace("group=aaaaaa","group=bbbbbb")]){
    const x=state();mutate(x.entries);const r=await x.create()(x.input);
    assert.equal(r.state,"ambiguous");assert(!r.setup);
  }
  const x=state();x.entries[1]=x.setup({run:digest("another")});
  assert.equal((await x.create()(x.input)).setup,null);
  x.entries[0].MESSAGE=x.entries[0].MESSAGE.replace("[default]","[other]");
  assert.equal((await x.create()(x.input)).state,"missing");
});
test("only exact lowercase QQ labels can supply the first partial",async()=>{
  for(const change of [
    s=>s.replace("first-partial","RECEIVED"),s=>s.replace("first-partial","FIRST-PARTIAL"),
    s=>s.replace("[qqbot]","[QQBOT]"),s=>s.replace("[default]","[DEFAULT]"),
    s=>s.replace("phase=","Phase="),s=>s.replace("elapsedMs=","ELAPSEDMS="),
    s=>s.replace(run,run.toLowerCase())
  ]) {
    const x=state();x.entries[2].MESSAGE=change(x.entries[2].MESSAGE);
    const r=await x.create()(x.input);
    assert.equal(r.state,"matched");assert.equal(r.firstTextMs,null);
    assert.equal(r.agentToFirstTextMs,null);assert.equal(r.setup.ms,89.12);
  }
});
test("contradictory QQ suffixes cannot turn failed or unrelated records into a first partial",async()=>{
  for(const tail of [
    "status=failed", "error=denied", "status=ok error=1", "bytes=90 Phase=received",
    "status=ok STATUS=failed", "group=bbbbbb", "id=ROBOT-another", "elapsedMs=12",
    "phase=first-partial", "ERROR=true", "status=unknown", "error=", "bad status=failed",
    "bytes=3,error=denied", "status=ok error=0 error=true"
  ]) {
    const x=state();x.entries[2].MESSAGE+=" "+tail;
    const r=await x.create()(x.input);
    assert.equal(r.firstTextMs,null,tail);assert.equal(r.agentToFirstTextMs,null);
    assert.equal(r.setup.ms,89.12);
  }
  const x=state();x.entries[0].MESSAGE+=" status=failed";
  assert.equal((await x.create()(x.input)).state,"missing");
});
test("case-insensitive group hex and ordinary diagnostic suffixes remain valid",async()=>{
  for(const tail of ["", "chars=9 bytes=27 sendMs=1", "status=ok error=false", "status=success error=0",
    "status=succeeded error=null","error=none  source=stream "]) {
    const x=state();
    for(const row of [x.entries[0],x.entries[2]]) row.MESSAGE=row.MESSAGE.replace("group=aaaaaa","group=AAAAAA")+" "+tail;
    const r=await x.create()(x.input);
    assert.equal(r.firstTextMs,3000,tail);assert.equal(r.beforeAgentMs,1200);
  }
});
test("invalid or partial durations cannot turn into zero, nor can missing factors be inferred",async()=>{
  for (const spec of [{v:2},{ms:"0"},{wall:T+1300},{wall:T-1000},{policy:-3},{extra:"hidden"},{catalog:null},{vision:1},{module:NaN}]) {
    const x=state();x.entries[1]=x.setup(spec);const r=await x.create()(x.input);
    assert.equal(r.setup,null);assert.equal(r.setupInvalid,true);
    assert.match(render(r),/记录不完整/);
  }
  const x=state();x.entries[1].MESSAGE="untrusted "+x.entries[1].MESSAGE;
  assert.equal((await x.create()(x.input)).setup,null);
});
test("setup cannot recover a valid-looking value from duplicate JSON keys",async()=>{
  for (const alter of [
    s=>s.replace('{"v":1','{"v":2,"v":1'),
    s=>s.replace('"vision":0','"vision":400,"vision":0'),
    s=>s.replace('"run":','"run":"'+digest("unrelated")+'","run":')
  ]) {
    const x=state();x.entries[1].MESSAGE=alter(x.entries[1].MESSAGE);
    const r=await x.create()(x.input);
    assert.equal(r.setup,null);assert.equal(r.setupInvalid,true);
  }
});
test("setup respects the source clock precision and independent rounding",async()=>{
  for (const bad of [{ms:89.124,vision:0.000001},{ms:89.123},{ms:89.12,vision:0.00000001}]) {
    const x=state();x.entries[1]=x.setup(bad);
    assert.equal((await x.create()(x.input)).setupInvalid,true);
  }
  for (const ms of [89.118,89.122]) {
    const x=state();x.entries[1]=x.setup({ms});
    assert.equal((await x.create()(x.input)).setup.ms,ms);
  }
});
test("cross-session warnings, alias contradictions, invalid totals and duplicates cannot supply build time",async()=>{
  for (const mutate of [
    s=>s.replace(sid,"wrong"),s=>s.replace("totalMs=611","totalMs=10"),s=>s.replace("AliasMs=499","AliasMs=501"),
    s=>s.replace("Called=1","Called=0"),s=>s.replace("Called=1","Called=3"),
    s=>s.replace("runtime-tools","other"),s=>s.replace("stages=","stages=phase=runtime-tools "),
  ]) {
    const x=state();const e=x.build();e.MESSAGE=mutate(e.MESSAGE);x.entries.push(e);
    const r=await x.create()(x.input);assert.equal(r.buildsInvalid,true);assert.deepEqual(r.builds,[]);
    assert.equal(r.setup.ms,89.12);
  }
  const x=state();x.entries.push(x.build(),x.build());
  const r=await x.create()(x.input);assert.deepEqual(r.builds,[]);assert.equal(r.buildsInvalid,true);
});
test("bounded, async reads are shared and evidence is rechecked against every input",async()=>{
  const x=state(),lookup=x.create();
  await Promise.all(Array.from({length:10},()=>lookup(x.input)));
  assert.equal(x.reads,1);assert.equal(x.queries,1);
  assert.equal((await lookup({...x.input,receivedAt:T-999})).state,"ambiguous");
  assert.equal((await lookup({...x.input,firstTextMs:2000})).state,"ambiguous");
  assert.equal((await lookup({...x.input,receivedAt:NaN})).state,"ambiguous");
  assert.equal((await lookup({...x.input,receivedAt:String(T)})).state,"ambiguous");
  x.time+=31000;await lookup(x.input);assert.equal(x.reads,2);
  const many=await x.create({readJournal:async()=>('{"n":1}\n').repeat(129)})(x.input);
  assert.equal(many.state,"incomplete");
  const huge=await x.create({readJournal:async()=>"x".repeat(262145)})(x.input);
  assert.equal(huge.state,"incomplete");
  const err=await x.create({audit:async()=>{throw Error("PRIVATE_ERROR");}})(x.input);
  assert.deepEqual(err,{version:1,state:"unavailable"});
  assert(!render(err).includes("PRIVATE_ERROR"));
});

const native="01234567-89ab-4000-a000-000000000100";
const thread="01234567-89ab-4000-a000-000000000101";
function traced(patch={}, withLog=true) {
  const x=state(), {trigger,selected}=x.input;
  selected.model="gpt-6-luna";
  for(const [m,role] of [[trigger,"prompt"],[selected,"assistant"]]){
    const idempotencyKey="codex-app-server:"+thread+":"+native+":"+role;
    Object.assign(m.__openclaw,{mirrorOrigin:"codex-app-server",mirrorIdentity:native+":"+role,idempotencyKey});
    m.idempotencyKey=idempotencyKey;
  }
  x.observation={
    v:1, source:digest(run), nativeTurn:digest(native), ordinal:3, receivedWallMs:T+1800,
    bytes:100000,compressedRequested:true,offsets:[0,0.387,1,1.051,17,19,90,95,96,760,800.067,975,989,995],
    plain:true,partial:false,metricsSeen:true,metricsAmbiguous:false,metrics:[29.129,892,672.008,744],
    usage:[90000,65000,70,0],tier:"priority",...patch
  };
  x.sample=(change={}, stamp=2796)=>x.line(stamp,"[qq-first120] "+JSON.stringify({...x.observation,...change}));
  x.ready=x.line(1704,"[agent/embedded] codex app-server preparation timings runId="+run+
    " sessionId="+sid+" stage=native-turn-handoff outcome=ready totalMs=500 stages=connection:24ms@24ms, runtime:50ms@74ms, tools:200ms@274ms, context:114ms@388ms, prompt:12ms@400ms, runtime-start:100ms@500ms");
  x.entries.push(x.ready);
  if(withLog)x.entries.push(x.sample());
  x.get=()=>x.create()(x.input);
  return x;
}
test("relay phases partition the agent wait without counting the send callback or engine twice",async()=>{
  const x=traced();
  const r=await x.get(), a=r.relay;
  assert.equal(r.state,"matched");
  assert.deepEqual(r.handoff,{ms:500,connectionMs:24,runtimeMs:50,toolsMs:200,contextMs:114,promptMs:12,runtimeStartMs:100,readyToQqPartialMs:1296});
  assert.equal(a.state,"matched");assert.equal(a.clock,"aligned");
  assert.equal(a.agentToRelayMs,600);assert.equal(a.relayToSendMs,17);
  assert.equal(a.sendToFirstEventMs,73);assert.equal(a.firstEventToTextMs,710.067);
  assert.equal(a.agentToTextMs,1400.067);assert.equal(a.relayToTextMs,800.067);
  assert.equal(a.textToQqPartialMs,399.933);assert.equal(a.assistantToTextMs,40.067);
  assert.equal(a.metrics.engineServiceTtftMs,744);assert.equal(a.metrics.engineIapiTtftMs,672.008);
  assert.equal(a.sendCallbackMs,2);assert.equal(a.prepareMs,0.387);assert.equal(a.uploadWaitMs,0.051);
  assert.equal(a.textToTerminalMs,188.933);assert.equal(a.terminalToClientMs,6);
  assert.equal(a.agentToTextMs+a.textToQqPartialMs,r.agentToFirstTextMs);
  const html=render(r);
  assert.match(html,/首个事件后等待正文最久/);assert.match(html,/约 1.4 秒/);
  assert.match(html,/模型首 token<\/span><b>未知/);assert.match(html,/引擎服务首 token<\/dt><dd>744 毫秒/);
  for(const k of [group,sid,thread,native,run,digest(run),digest(native),"codex-app-server","PRIVATE_REPLY","qq-first120","priority","90000","receivedWallMs"]) {
    assert(!JSON.stringify(r).includes(k));assert(!html.includes(k));
  }
});
test("a retained QQ input deduplication key is separate from native assistant identity",async()=>{
  const x=traced();
  x.input.trigger.idempotencyKey=x.input.trigger.__openclaw.idempotencyKey="inbound-fixture-only";
  assert.equal((await x.get()).relay.state,"matched");
});
test("a local send callback may lag the first event; a zero-duration stage is real",async()=>{
  const x=traced({},false), o=x.observation.offsets.slice();
  o[5]=130; o[7]=o[6]; o[3]=o[2]; x.entries.push(x.sample({offsets:o}));
  const r=await x.get();assert.equal(r.relay.sendCallbackMs,113);
  assert.equal(r.relay.sendToFirstEventMs,73);assert.equal(r.relay.firstToCreatedMs,0);
  assert.equal(r.relay.uploadWaitMs,0);assert.match(render(r),/等待上传通道<\/dt><dd>0 毫秒/);
});
test("even a delayed send callback must fit the duration of its audited agent run",async()=>{
  const x=traced({},false),offsets=x.observation.offsets.slice();
  offsets[5]=170000;x.entries.push(x.sample({offsets}));
  const r=await x.get();
  assert.deepEqual(r.relay,{state:"unverified"});assert.equal(r.handoff.ms,500);
});
test("no wall clock or a skewed anchor keeps only relay-relative intervals",async()=>{
  for(const wall of [null,T+200,T+2200,T+1250]){
    const r=await traced({receivedWallMs:wall}).get();assert.equal(r.relay.state,"matched");
    assert.equal(r.relay.clock,wall===null?"unknown":"skew");
    assert.equal(r.relay.agentToRelayMs,null);assert.equal(r.relay.agentToTextMs,null);
    assert.equal(r.relay.textToQqPartialMs,null);assert.equal(r.relay.relayToTextMs,800.067);
    assert.match(render(r),/时钟未对齐/);assert.doesNotMatch(render(r),/最久|rt-ribbon/);
  }
});
test("a small wall-clock inversion cannot put upstream text after the QQ partial",async()=>{
  const x=traced();x.entries[2]=x.latency("first-partial",2600);
  const r=await x.get();
  assert.equal(r.relay.state,"matched");assert.equal(r.relay.clock,"skew");
  assert.equal(r.relay.relayToTextMs,800.067);
  assert.equal(r.relay.agentToTextMs,null);assert.equal(r.relay.agentToRelayMs,null);
  assert.equal(r.relay.textToQqPartialMs,null);
});
test("both ends of the ordinal range accept exact observations without effort or envelope evidence",async()=>{
  for(const ordinal of [1,8]){
    const x=traced({ordinal,metrics:[null,null,null,null],usage:[null,null,null,0]});
    const base=await x.get();
    x.entries.push(x.line(2796,"[qq-envelope126] "+JSON.stringify({
      v:1,source:digest(run),nativeTurn:digest(native),top:"medium",witness:true
    })),x.line(2796,"[qq-scope121] [1,5]"));
    const withExtra=await x.get();
    assert.equal(base.relay.state,"matched");assert.equal(base.relay.metrics,null);
    assert.deepEqual(withExtra,base);
    assert.doesNotMatch(JSON.stringify(base),/effort|reasoning|medium|none|usage/);
  }
});
test("missing QQ partial never hides upstream text or invents a QQ gap",async()=>{
  const x=traced();x.entries.splice(2,1);
  const r=await x.get();assert.equal(r.firstTextMs,null);assert.equal(r.relay.textToQqPartialMs,null);
  assert.equal(r.relay.agentToTextMs,1400.067);
  assert.match(render(r),/上游首字 → QQ 首段<\/dt><dd>未记录/);
});
test("file-only first partial checks the shared journal result without supplying cross-source intervals",async()=>{
  const x=traced();x.entries.splice(2,1);
  const get=x.create();
  const read=firstTextMs=>get({...x.input,receivedAt:T,firstTextMs});
  const [earlier,ok,tooSoon,none,skew]=await Promise.all([1500,3000,900,null,2600].map(read));
  assert.deepEqual(earlier,{version:1,state:"ambiguous"});
  assert.deepEqual(tooSoon,{version:1,state:"ambiguous"});
  assert.equal(ok.state,"matched");assert.equal(ok.firstTextSource,"file-only");
  assert.equal(ok.firstTextMs,null);assert.equal(ok.agentToFirstTextMs,null);
  assert.equal(ok.relay.agentToTextMs,1400.067);assert.equal(ok.relay.textToQqPartialMs,null);
  assert.equal(ok.handoff.readyToQqPartialMs,undefined);
  assert.equal(skew.firstTextSource,"file-only");assert.equal(skew.relay.clock,"skew");
  assert.equal(skew.relay.agentToTextMs,null);assert.equal(skew.relay.agentToRelayMs,null);
  assert.equal(skew.relay.relayToTextMs,800.067);assert.equal(skew.relay.textToQqPartialMs,null);
  assert.equal(none.firstTextSource,undefined);assert.equal(none.relay.clock,"aligned");
  assert.deepEqual(await read(3000),ok);assert.deepEqual(await read(undefined),none);
  assert.deepEqual(await read(1500),earlier);assert.equal(x.reads,1);assert.equal(x.queries,1);
});
test("file checks include the exact clock tolerance without leaking the stored audit window",async()=>{
  const x=traced({},false),offsets=x.observation.offsets.slice();
  offsets[10]=800;x.entries.splice(2,1);x.entries.push(x.sample({offsets}));
  const get=x.create(),read=(firstTextMs,receivedAt=T)=>get({...x.input,receivedAt,firstTextMs});
  assert.equal((await read(2564)).state,"ambiguous");
  assert.equal((await read(2565)).relay.clock,"skew");
  const exact=await read(2600);
  assert.equal(exact.relay.clock,"aligned");assert.equal(exact.relay.textToQqPartialMs,null);
  assert(!Object.hasOwn(exact,"agentWindowMs"));
  for (const sign of [-1,1]) {
    assert.equal((await read(3000,T+sign*150)).state,"matched");
    assert.equal((await read(3000,T+sign*151)).state,"ambiguous");
  }
  assert.equal(x.reads,1);
});
test("file-only timing is bound to the audit window and the same 35 ms clock tolerance",async()=>{
  const x=traced();x.entries.splice(2,1);
  const get=x.create(),read=firstTextMs=>get({...x.input,firstTextMs});
  for(const t of [NaN,Infinity,"3000",-1,2600.1,2565,3701,180001]) {
    assert.deepEqual(await read(t),{version:1,state:"ambiguous"});
  }
  assert.equal((await read(2566)).relay.clock,"skew");
  assert.equal((await read(2601)).relay.clock,"aligned");
  assert.equal((await read(3700)).firstTextSource,"file-only");
  const noRelay=state();noRelay.entries.splice(2,1);
  const bare=noRelay.create();
  assert.equal((await bare({...noRelay.input,firstTextMs:1199})).state,"ambiguous");
  assert.equal((await bare({...noRelay.input,firstTextMs:1200})).firstTextSource,"file-only");
  const journal=traced();
  journal.input.firstTextMs=3000;
  const confirmed=await journal.get();
  assert.equal(confirmed.firstTextSource,undefined);assert.equal(confirmed.relay.textToQqPartialMs,399.933);
});
test("a partial sample must observe its first upstream event before a QQ fragment, never the send callback",async()=>{
  for (const fileOnly of [false,true]) {
    for(const ft of [1800,1810,1850,1889,1890,1891]) {
      const x=traced({partial:true},false),offsets=x.observation.offsets.slice();
      offsets[5]=150;offsets[10]=null;x.entries.push(x.sample({offsets}));
      if(fileOnly){x.entries.splice(2,1);x.input.firstTextMs=ft;}
      else x.entries[2]=x.latency("first-partial",ft);
      const r=await x.get();
      assert.equal(r.relay.state,"partial");assert.equal(r.relay.clock,ft<1890?"skew":"aligned");
      assert.equal(r.relay.agentToRelayMs,ft<1890?null:600);
      assert.equal(r.relay.agentToTextMs,null);assert.equal(r.relay.textToQqPartialMs,null);
      assert.equal(r.relay.sendToFirstEventMs,73);assert.equal(r.relay.sendCallbackMs,133);
      assert.equal(r.agentToFirstTextMs,fileOnly?null:ft-1200);
    }
  }
});
test("a file observation leaves missing, unknown-clock and invalid relay evidence untouched",async()=>{
  for (const [patch,withLog,state,clock] of [
    [{receivedWallMs:null},true,"matched","unknown"],[{receivedWallMs:T+200},true,"matched","skew"],
    [{ordinal:9},true,"unverified",undefined],[{},false,"missing",undefined]
  ]) {
    const x=traced(patch,withLog);x.entries.splice(2,1);
    const get=x.create();
    const result=await get({...x.input,firstTextMs:2100});
    assert.equal(result.firstTextSource,"file-only");
    assert.equal(result.relay.state,state);assert.equal(result.relay.clock,clock);
    assert.deepEqual(result.relay,(await get(x.input)).relay);
  }
});
test("real reply lookup preserves independent file timing while rejecting contradictions in host timing",async()=>{
  const x=traced();x.entries.splice(2,1);
  const {session,trigger,selected}=x.input;
  let first=3000;
  const record=(phase,elapsed)=>({accountId:"default",id:run,group:group.slice(0,6),phase,at:T+elapsed,elapsed});
  const logs={refresh:async()=>({status:"ready"}),recordsFor:()=>[
    record("received",0),record("first-partial",first),record("qq-send-ok",3200)
  ]};
  const get=createQqReplyTiming({logs,hostPhases:x.create()});
  for (first of [1500,3000,900,3000]) {
    const result=await get({sessionKey,session,messageId:"out",includeHost:true,
      raw:{sessionKey,sessionId:sid,messages:[trigger,selected]}});
    assert.equal(result.phases.firstTextMs,first);assert.equal(result.phases.deliveredMs,3200);
    assert.equal(result.hostTiming.state,first===3000?"matched":"ambiguous");
    const html=renderReplyTrace({schema:1,scope:"turn",status:"ok",phases:result.phases,hostTiming:result.hostTiming});
    assert.doesNotMatch(html,/首段时间未知/);
    if(first!==3000)assert.doesNotMatch(html,/最久|rt-ribbon/);
    else assert.match(html,/首段仅见文件日志/);
  }
  assert.equal(x.reads,1);
});
test("partial or non-plain streams have no first-text timing, even when an offset survived",async()=>{
  for(const plain of [true,false]){
    const x=traced({plain,partial:true});
    const r=await x.get(); assert.equal(r.relay.state,"partial");
    assert.equal(r.relay.sendToFirstEventMs,73);
    for(const k of ["assistantToTextMs","firstEventToTextMs","agentToTextMs","relayToTextMs","textToQqPartialMs","textToTerminalMs"])assert.equal(r.relay[k],null);
    assert.match(render(r),/采样不完整/);assert.doesNotMatch(render(r),/最久|rt-ribbon/);
  }
  const x=traced({},false);
  const offsets=x.observation.offsets.map((v,i)=>i>=7&&i<=12?null:v);
  x.entries.push(x.sample({plain:false,partial:true,offsets,metrics:null}));
  assert.equal((await x.get()).relay.state,"partial");
});
test("one exact run and one exact native turn, never by proximity or anonymous stage",async()=>{
  const missing=traced({},false);
  missing.entries.push(missing.line(2796,"[qq-scope120] [3,2]"),missing.sample({source:digest("other"),nativeTurn:digest("otherTurn")}));
  const absent=await missing.get();assert.equal(absent.relay.state,"missing");
  assert.match(render(absent),/未采到/);assert.doesNotMatch(render(absent),/最久/);
  for(const patch of [{source:digest("other")},{nativeTurn:digest("otherTurn")},{}]){
    const x=traced(patch);
    if (!Object.keys(patch).length)x.entries.push(x.sample());
    const r=await x.get();assert.equal(r.relay.state,"unverified");assert.equal(r.setup.ms,89.12);
    assert.equal(r.relay.agentToTextMs,undefined);
  }
  for(const patch of [{source:digest("other")},{nativeTurn:digest("otherTurn")}]){
    const x=traced();x.entries.push(x.sample(patch));
    assert.equal((await x.get()).relay.state,"unverified");
  }
});
test("oversized records claiming the same identity cannot hide a collision",async()=>{
  const x=traced(); x.entries.push(x.sample({extra:"x".repeat(1200)}));
  const r=await x.get();assert.equal(r.relay.state,"unverified");assert.equal(r.handoff.ms,500);
  const y=state();y.entries.push(y.setup({extra:"x".repeat(480)}));
  assert.equal((await y.create()(y.input)).state,"ambiguous");
  const z=detailed(),duplicate={...z.runtime};
  duplicate.MESSAGE=duplicate.MESSAGE.replace("hidden-thread","x".repeat(1600));
  z.entries.push(duplicate);assert.equal((await z.get()).handoff.threadMs,undefined);
});
test("relay record outside the exact boot, pid, invocation, unit or time bounds cannot be used",async()=>{
  for(const patch of [{_BOOT_ID:"1".repeat(32)},{_PID:"224"},{_SYSTEMD_INVOCATION_ID:"0".repeat(32)},
    {_SYSTEMD_USER_UNIT:"other.service"},{_UID:"22"},{__REALTIME_TIMESTAMP:String((T+700)*1000)}]){
    const x=traced();Object.assign(x.entries.at(-1),patch);
    const r=await x.get();assert(!r.relay.agentToTextMs);assert.equal(r.setup.ms,89.12);
  }
});
test("native thread, user and assistant anchors must agree; cache never reuses a different identity",async()=>{
  for(const change of [
    ({selected:m})=>m.__openclaw.mirrorIdentity=native+":assistant:2",
    ({selected:m})=>m.__openclaw.mirrorOrigin="other",
    ({selected:m})=>m.idempotencyKey="another-thread",
    ({selected:m})=>m.model="another-model",
    ({trigger:m})=>m.__openclaw.mirrorIdentity=native+":assistant",
    ({trigger:m})=>m.idempotencyKey=m.idempotencyKey.replace(thread,sid),
    ({selected:m})=>{delete m.idempotencyKey;delete m.__openclaw.idempotencyKey},
  ]){
    const x=traced();const get=x.create();
    assert.equal((await get(x.input)).relay.state,"matched");
    change(x.input);const r=await get(x.input);
    assert.equal(x.reads,2);assert.equal(r.relay.state,"unverified");assert(!r.handoff);
  }
});
test("inconsistent stream, untrusted metadata, duplicate keys and negative time do not produce good timings",async()=>{
  for(const patch of [{v:2},{ordinal:0},{ordinal:9},{bytes:0},{tier:"<svg>"},{usage:[5,2,-2,0]},{plain:"true"},{partial:null},{plain:false},{extra:1},{offsets:[0,1,2]},{receivedWallMs:0}]){
    const r=await traced(patch).get();assert.equal(r.relay.state,"unverified");
  }
  for(const [i,v] of [[0,-1],[1,0.00001],[3,0],[5,null],[6,0],[7,999],[8,1000],[9,900],[10,null],[10,980],[11,30],[12,1000],[13,180001]]){
    const x=traced({},false), offsets=x.observation.offsets.slice();offsets[i]=v;
    x.entries.push(x.sample({offsets}));assert.equal((await x.get()).relay.state,"unverified");
  }
  const x=traced();x.entries.at(-1).MESSAGE=x.entries.at(-1).MESSAGE.replace('{"v":1','{"v":0,"v":1');
  assert.equal((await x.get()).relay.state,"unverified");
  const y=traced();y.entries[2]=y.latency("first-partial",2500);assert.equal((await y.get()).relay.state,"unverified");
});
test("duplicate, ambiguous or absent vendor metrics do not masquerade as engine zeros",async()=>{
  for(const patch of [{metricsSeen:false},{metricsAmbiguous:true},{metrics:null},{metrics:[null,null,null,null]},{metrics:[1,2,3,-1]}]){
    const r=await traced(patch).get();assert.equal(r.relay.state,"matched");
    assert.equal(r.relay.metrics,null);assert.doesNotMatch(render(r),/引擎服务首 token/);
  }
});
function detailed() {
  const x=traced({},false);
  const context=x.line(1590,"[agent/embedded] codex app-server context breakdown runHash="+digest(run)+" totalMs=110 stages=history-initial-read:90ms@90ms,workspace:20ms@110ms");
  const runtime=x.line(1701,"[agent/embedded] codex QQ runtime-start timings "+JSON.stringify({
    run:digest(run),outcome:"completed",totalMs:97,action:"resumed",threadTag:"hidden-thread",clientTag:"hidden-client",
    stagesMs:{"thread-lifecycle":81,"client-acquire":16}
  }));
  x.entries.push(context,runtime);return Object.assign(x,{context,runtime});
}
test("without a relay sample, slower preparation is useful and never labelled as model time",async()=>{
  const x=detailed(), r=await x.get();const html=render(r);
  assert.equal(r.relay.state,"missing");assert.equal(r.handoff.historyReadMs,90);
  assert.equal(r.handoff.threadMs,81);assert.equal(r.handoff.resumed,true);
  assert.equal(r.handoff.readyToQqPartialMs,1296);
  assert.match(html,/data-rt-part="handoff" open/);assert.match(html,/首次读取历史/);
  assert.match(html,/恢复原生会话/);assert.match(html,/交接就绪 → QQ 首段/);
  assert.match(html,/模型用时<\/span><b>未记录<\/b><small>本条缺少模型单次耗时/);
  assert.doesNotMatch(html,/模型用时<\/span><b>[\d.]+/);
  assert.doesNotMatch(html+JSON.stringify(r),/hidden-client|hidden-thread|rt-ribbon/);
});
test("overlapping context and thread subtimings are conditional on a verified parent",async()=>{
  for(const change of [
    x=>{x.entries.push(x.context,x.runtime)},
    x=>{x.runtime._PID="99";x.context._BOOT_ID="e".repeat(32)},
    x=>{x.runtime.MESSAGE=x.runtime.MESSAGE.replace('completed','failed');x.context.MESSAGE=x.context.MESSAGE.replace("110 stages","160 stages")},
    x=>{for(const a of [x.context,x.runtime])a.MESSAGE=a.MESSAGE.replace(digest(run),digest("another"))},
    x=>{for(const a of [x.context,x.runtime])a.__REALTIME_TIMESTAMP=String((T+1800)*1000)}
  ]){
    const x=detailed();change(x);const r=await x.get();
    assert.equal(r.handoff.ms,500);assert.equal(r.handoff.historyReadMs,undefined);
    assert.equal(r.handoff.threadMs,undefined);
  }
});
test("invalid handoff endpoints cannot become measured stages",async()=>{
  for(const value of ["24ms@3ms","24ms@1200ms","24ms@","24ms@24msBAD"]){
    const x=traced();x.ready.MESSAGE=x.ready.MESSAGE.replace("24ms@24ms",value);
    const r=await x.get();assert.equal(r.handoff.connectionMs,undefined);
    assert.equal(r.handoff.runtimeMs,50);assert.equal(r.relay.state,"matched");
  }
});
test("overlapping measures and trailing diagnostics do not invalidate separate handoff stages",async()=>{
  const x=detailed();
  x.ready.MESSAGE=x.ready.MESSAGE.replace("connection:24ms@24ms","connection:450ms@490ms")+" [truncated]";
  const r=await x.get();assert.equal(r.handoff.connectionMs,450);
  assert.equal(r.handoff.runtimeStartMs,100);assert.equal(r.handoff.ms,500);
  assert.equal(r.handoff.threadMs,81);assert.equal(r.handoff.historyReadMs,90);
});
test("only explicit start and resume actions identify the native lifecycle",async()=>{
  for (const [action,resumed] of [["resumed",true],["started",false],["forked"],["attached"],["other"],[null],[undefined]]) {
    const x=detailed();
    x.runtime.MESSAGE=x.runtime.MESSAGE.replace('"action":"resumed",',
      action===undefined?"":'"action":'+JSON.stringify(action)+',');
    const r=await x.get();
    assert.equal(r.handoff.resumed,resumed);
    assert.equal(r.handoff.threadMs,81);
  }
});
test("an invalid runtime clock cannot supply a nested thread duration",async()=>{
  for(const change of [
    s=>s.replace('"thread-lifecycle":81','"thread-lifecycle":0.001'),
    s=>s.replace('"totalMs":97','"totalMs":96.9'),
    s=>s.replace('"thread-lifecycle":81','"thread-lifecycle":81,"thread-lifecycle":0')
  ]) {
    const x=detailed();x.runtime.MESSAGE=change(x.runtime.MESSAGE);
    const h=(await x.get()).handoff;
    assert.equal(h.threadMs,undefined);assert.equal(h.resumed,undefined);
    assert.equal(h.runtimeStartMs,100);assert.equal(h.historyReadMs,90);
  }
});
test("history needs a unique in-bounds endpoint and stays inside context",async()=>{
  for(const value of ["90ms@3ms","90ms@1200ms","90ms@","90ms@90ms,history-initial-read:bad"]){
    const x=detailed();x.context.MESSAGE=x.context.MESSAGE.replace("90ms@90ms",value);
    const r=await x.get();assert.equal(r.handoff.historyReadMs,undefined);
    assert.equal(r.handoff.contextMs,114);assert.equal(r.handoff.threadMs,81);
  }
});
test("unverified handoff cannot corrupt the separate, matched relay evidence",async()=>{
  for(const change of [x=>x.entries.push(x.ready), x=>x.ready._PID="310", x=>x.ready.MESSAGE=x.ready.MESSAGE.replace(sid,thread),
    x=>x.ready.MESSAGE+=" prompt:10ms@10ms",x=>x.ready.MESSAGE=x.ready.MESSAGE.replace("totalMs=500","totalMs=6500")]){
    const x=traced();change(x);const r=await x.get();assert.equal(r.relay.state,"matched");assert(!r.handoff);
  }
});

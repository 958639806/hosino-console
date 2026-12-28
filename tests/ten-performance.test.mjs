import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, appendFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createReplyPerformance } from "../reply-performance.mjs";
import { createConsoleLogs } from "../console-logs.mjs";
import { createQqReplyTiming } from "../qq-reply-timing.mjs";
import { createHistoryWindow } from "../history-window.mjs";

const hr=3600000, now=Date.UTC(2026,0,2,5), t0=now-50000;
const group="a1".repeat(16), other="b2".repeat(16), inactive="e3".repeat(16);
const key="agent:main:qqbot:group:"+group, key2="agent:main:qqbot:group:"+other;
const id="reply-public", inbound="ROBOT-synthetic-local", sid="owner-session-A", sid2="owner-session-B";
const groups=[{key:"group:"+group,name:"示例甲群"},{key:key2,label:"示例乙群"}];
const digest=s=>createHash("sha256").update(s).digest("hex").slice(0,16);
const log=(phase,elapsed=0,opts={})=>{
  const {at=t0,gid=group,id=inbound,prefix="[qqbot:default] ",...props}=opts;
  return {id,group:gid.slice(0,6),phase,elapsed,at:at+elapsed,prefix,...props};
};
const receive=o=>log("received",0,o), partial=(n,o)=>log("first-partial",n,o), delivered=(n,o)=>log("qq-send-ok",n,o);
const wait=(waitMs,id=inbound,peer=group)=>({
  messageHash:digest(id),targetHash:digest(peer),queueMs:Math.round(waitMs),
  preflightMs:waitMs,prefix:"[qqbot] [default] ",at:t0+1
});
const fixture=(records=[],options={})=>{
  const f={records,groups,version:1,refreshes:0,scans:0,now,
    status:{status:"ready",complete:true,lastLogAt:t0+10000},...options};
  f.logs={refresh:async()=>{f.refreshes++;return f.status;},
    timingBuckets(){f.scans++;return f.records;}, get version(){return f.version;}};
  f.perf=createReplyPerformance({logs:f.logs,now:()=>f.now,groups:()=>f.groups});
  f.read=(query={},user=sid)=>f.perf.read(new URLSearchParams(query),user);
  f.advance=(n=1)=>{f.now+=n; f.version++;};
  return f;
};
const detail=(extra={},params={})=>({
  key,id,inbound,result:{schema:1,status:"ok",scope:"turn",at:t0+3300,provider:"chat",model:"example",
    phases:{receivedAt:t0,firstTextMs:2500,queueMs:0,preflightMs:.38,modelMs:1560,ttsMs:12.123},
    tools:{ms:10},delivery:{status:"qq_send_log",scope:"turn",at:t0+4000,afterMs:4000},
    logStatus:"ready",hostTiming:{state:"matched",version:1,receivedAt:t0,firstTextMs:2500,
      beforeAgentMs:900,agentToFirstTextMs:1600,setup:{ms:51.005},preclock:{ms:230},
      mailbox:{waitMs:450},handoff:{ms:1010},relay:{state:"matched",clock:"aligned",agentToTextMs:1234.567}},
    ...extra},...params
});
const stat=(report,k)=>report.stages.find(x=>x.key===k);
const toLog=r=>JSON.stringify({time:r.at,message:r.messageHash ?
  "[qqbot] [default] [qq-queue] "+JSON.stringify({schema:1,layer:"sdk",phase:"preflight-end",
    resolvedDisposition:"acquired",messageHash:r.messageHash,keyHash:r.targetHash,waitMs:r.preflightMs}):
  r.prefix+"[qq-latency] id="+r.id+" group="+r.group+" phase="+r.phase+" elapsedMs="+r.elapsed+
    (r.sendMs!=null?" sendMs="+r.sendMs:"")})+"\n";
async function localLogs(t,records) {
  const dir=await mkdtemp(join(tmpdir(),"ten-performance-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,"openclaw-2026-01-02.log");
  await writeFile(file,records.map(toLog).join(""));
  const scans=[];
  const logs=createConsoleLogs({logDir:dir,now:()=>now,minScanGapMs:0,onScan:info=>scans.push(info)});
  return {logs,scans,write:r=>appendFile(file,r.map(toLog).join("")),
    perf:createReplyPerformance({logs,groups:()=>groups,now:()=>now})};
}

test("cold file-backed report uses one bounded incremental index, appends and deduplicates",async t=>{
  const a=[receive(),partial(2500),delivered(4000,{sendMs:13}),wait(.38),delivered(6000)];
  const {perf,scans,write}=await localLogs(t,[...a,...a]);
  const r=await perf.read({},sid);
  assert.equal(r.schema,1);
  assert.equal(r.source.status,"ready");assert.equal(scans.length,1);
  assert.equal(r.counts.received,1);assert.equal(r.counts.confirmed,1);
  assert.deepEqual(r.total,{samples:1,avgMs:4000,p50Ms:4000,p95Ms:4000,maxMs:4000});
  assert.equal(stat(r,"send").avgMs,13); assert.equal(stat(r,"preflight").avgMs,.38);
  assert.deepEqual(r.bottleneck.segments.map(x=>x.ms),[2500,1500]);
  assert.equal(r.slow[0].jump,null);assert.equal(r.slow[0].model,null);
  for(const item of [inbound,group,group.slice(0,6),sid,"[qqbot:default]","messageHash","keyHash",digest(inbound)])
    assert.ok(!JSON.stringify(r).includes(item));
  const o={gid:other,id:"another-fake",prefix:"[qqbot] [default] "};
  const more=[receive(o),partial(100,o),delivered(700,o)];
  await write(more);
  const next=await perf.read({},sid);
  assert.equal(next.total.avgMs,2350);assert.equal(next.total.samples,2);
  assert.equal(next.counts.unattributedModel,2);
  assert.equal(scans[1].bytes,Buffer.byteLength(more.map(toLog).join("")));
  await perf.read({},sid);
  assert.equal(scans[2].bytes,0);
});

test("real reader overflow keeps the entire disputed source out of the report",async t=>{
  const items=[receive(),partial(700),...Array.from({length:50},(_,i)=>delivered(1200+i))];
  const {perf}=await localLogs(t,items);
  const r=await perf.read({},sid);
  assert.equal(r.total.samples,0);assert.equal(r.source.status,"partial");assert.equal(r.source.complete,false);
});

test("cold source without data, stale source, true zero and no confirmation remain distinct",async()=>{
  const f=fixture([],{status:{status:"missing",complete:false,lastLogAt:null}});
  const empty=await f.read();assert.equal(empty.counts.received,0);assert.equal(empty.bottleneck,null);
  assert.deepEqual(empty.total,{samples:0,p50Ms:null,p95Ms:null,maxMs:null,avgMs:null});
  const b={id:"fixture-b"}, c={id:"fixture-c"};
  f.records=[[receive(),partial(0),delivered(0)],[receive(b),partial(500,b)],[receive(c)]];
  f.status={status:"stale",complete:false,lastLogAt:t0};f.advance();
  const r=await f.read();
  assert.equal(r.counts.received,3);assert.equal(r.counts.confirmed,1);assert.equal(r.counts.firstText,2);
  assert.equal(r.total.p95Ms,0);assert.equal(r.slow[0].totalMs,0);
  assert.equal(r.bottleneck.samples,1);assert.equal(r.bottleneck.key,"tie");
  assert.equal(r.source.status,"stale");assert.equal(stat(r,"first").avgMs,250);
});
test("nearest-rank median and P95, sorted top ten, group, rolling hour, day and model selection",async()=>{
  const records=Array.from({length:20},(_,i)=>{
    const o={id:"case-"+i,at:t0-hr*i,gid:i%2?other:group};
    return [receive(o),partial(20,o),delivered((i+1)*100,o)];
  });
  const f=fixture(records);
  const r=await f.read();
  assert.deepEqual(r.total,{samples:20,avgMs:1050,p50Ms:1000,p95Ms:1900,maxMs:2000});
  assert.equal(r.bottleneck.key,"after");assert.equal(r.bottleneck.ms,1030);
  assert.deepEqual(r.slow.map(x=>x.totalMs),[2000,1900,1800,1700,1600,1500,1400,1300,1200,1100]);
  const h=await f.read({hours:6,group:r.groups[1].value,model:"unknown"});
  assert.equal(h.total.samples,3);assert.equal(h.total.avgMs,400);assert.equal(h.slow[0].group,"示例乙群");
  assert.equal((await f.read({hours:1})).total.samples,1);
  assert.equal((await f.read({hours:48})).total.samples,20);assert.equal((await f.read({hours:72})).total.samples,20);
  f.now+=72*hr; assert.equal((await f.read({hours:72})).total.samples,0);
  assert.equal(f.scans,1);
});
test("sample identity is exact even at identical timestamps; account, scope and group collisions fail closed",async()=>{
  const collision=group.slice(0,6)+"e".repeat(26);
  const a={id:"case-allowed",gid:group}, b={id:"case-b",gid:other}, c={id:"other",gid:inactive};
  const f=fixture([
    [receive(a),delivered(2500,a)], [receive(b),delivered(3500,b)],
    [receive(c),delivered(3500,c)],
    [receive({prefix:"[qqbot:other] "}),delivered(1000,{prefix:"[qqbot:other] "})],
    [receive({prefix:""}),delivered(2000,{prefix:""})],
    [receive({accountId:"other"}),delivered(3100,{accountId:"other"})],
    [receive({prefix:"[qqbot:other] [default] ",accountId:"default"}),delivered(3200,{accountId:"default"})],
  ]);
  let r=await f.read();assert.equal(r.total.samples,2);assert.equal(r.total.avgMs,3000);
  const filter=r.groups[0].value;
  f.groups=[...groups,{key:"group:"+collision},{key:"agent:main:qqbot:dm:"+inactive}];
  r=await f.read({group:filter});
  assert.equal(r.total.samples,0);
  f.records[0].forEach(row=>row.group=group);f.advance();
  r=await f.read({group:filter});assert.equal(r.total.samples,1);assert.equal(r.total.avgMs,2500);
  f.groups=[groups[1]];
  await assert.rejects(f.read({group:filter}),{status:400});
  assert.equal((await f.read()).total.avgMs,3500);
});
test("contradictory clocks and replay reject a turn, conflicting queue receipts cannot erase a valid ACK",async()=>{
  const records=[
    [receive(),receive({at:t0+20}),delivered(2000)],
    [receive({id:"b"}),partial(400,{id:"b"}),partial(500,{id:"b"}),delivered(1500,{id:"b"})],
    [receive({id:"c"}),partial(400,{id:"c"}),delivered(300,{id:"c"})],
    [receive({id:"d"}),delivered(300,{id:"d",at:t0+800})],
    [receive({id:"e"}),delivered(300,{id:"e"}),wait(.4,"e"),wait(.3,"e")],
    [receive({id:"f"}),delivered(500,{id:"f"}),wait(1,"f",other)],
  ];
  const f=fixture(records), r=await f.read();
  assert.equal(r.counts.excluded,4);
  assert.equal(r.total.samples,2);assert.equal(r.total.avgMs,400);
  assert.equal(r.bottleneck,null);assert.equal(stat(r,"preflight").samples,0);
});
test("trace enrichment and direct links are owner-login scoped, deduplicated, and independently revocable",async()=>{
  const f=fixture([[receive(),partial(2500),delivered(4000)]]);
  const extra=detail();
  f.perf.observe(extra,sid);f.perf.observe(extra,sid);
  extra.result.phases.firstTextMs=0;
  const r=await f.read();
  assert.equal(r.counts.detailed,1);assert.equal(r.counts.unattributedModel,0);
  assert.equal(r.slow[0].model,"chat/example");assert.deepEqual(r.slow[0].jump,{key,id,at:t0+3300});
  assert.equal(r.slow[0].at,t0);assert.equal(r.slow[0].firstTextMs,2500);
  assert.equal(r.slow[0].bottleneck.key,"first");assert.equal(r.slow[0].bottleneck.samples,1);
  for(const [k,n] of Object.entries({preflight:.38,model:1560,tools:10,voice:12.123,preclock:230,
    mailbox:450,handoff:1010,beforeAgent:900,agentToFirst:1600,upstream:1234.567,setup:51.005})) {
    assert.equal(stat(r,k).avgMs,n,k);
    assert.equal(r.slow[0].stages.find(x=>x.key===k).ms,n,k);
  }
  assert.equal((await f.read({model:r.models[0].value})).total.avgMs,4000);
  assert.equal((await f.read({model:"unknown"})).counts.received,0);
  r.slow[0].jump.id="forged"; assert.equal((await f.read()).slow[0].jump.id,id);
  const outside=await f.read({},sid2);
  assert.equal(outside.slow[0].jump,null);assert.equal(outside.slow[0].model,null);
  assert.equal(outside.counts.detailed,0);
  f.perf.logout(sid);assert.equal((await f.read()).counts.detailed,0);
});
test("journal-only estimates are explicitly identified, never silently substituted for file intervals",async()=>{
  const f=fixture();
  const receipt={status:"receipt",scope:"reply",at:t0+4000,afterMs:4000,afterMsSource:"journal"};
  f.perf.observe(detail({delivery:receipt,logStatus:"missing"}),sid);
  let r=await f.read();
  assert.equal(r.counts.estimated,1);assert.equal(r.slow[0].estimated,true);
  assert.equal(r.total.avgMs,4000);
  f.records=[[receive(),partial(2500),delivered(3999)]];f.advance();
  r=await f.read();assert.equal(r.total.avgMs,3999);assert.equal(r.counts.estimated,0);
  f.records=[];f.advance();
  f.perf.observe(detail({delivery:{...receipt,at:t0+185000,afterMs:185000}}),sid);
  assert.equal((await f.read()).total.samples,0);
  f.perf.observe(detail({delivery:receipt,hostTiming:{state:"missing"},logStatus:"missing"}),sid2);
  assert.equal((await f.read({},sid2)).counts.detailed,0);
});
test("absent and partial relay stages, missing provider and conflicting user data never infer a stage",async()=>{
  const f=fixture([[receive(),delivered(4000)]]);
  const sample=detail();
  sample.result.hostTiming.relay.state="partial";
  sample.result.hostTiming.handoffInvalid=true;
  sample.result.hostTiming.setupInvalid=true;
  sample.result.hostTiming.preclockInvalid=true;
  sample.result.hostTiming.mailboxInvalid=true;
  sample.result.hostTiming.firstTextMs=null;
  sample.result.provider=null;
  f.perf.observe(sample,sid);
  const r=await f.read();
  for(const key of ["upstream","handoff","setup","preclock","mailbox","agentToFirst"]) assert.equal(stat(r,key).samples,0);
  assert.equal(r.counts.unattributedModel,1);
  const z=fixture([[receive(),delivered(4000)]]);
  z.perf.observe(detail(),sid);
  z.perf.observe(detail({provider:"different"}),sid);
  const conflict=await z.read();assert.equal(conflict.total.samples,1);assert.equal(conflict.counts.detailed,0);
});
test("untrusted metadata cannot disclose source, credentials, free text, raw errors or session identity",async()=>{
  const f=fixture([[receive(),delivered(4000)]],{groups:[{key,name:"name@example.invalid"}]});
  f.perf.observe(detail({model:"sk-"+"test".repeat(9),content:"ignored body",extra:"unused"},
    {id:"sk-"+"private".repeat(5)}),sid);
  const r=await f.read();
  assert.equal(r.slow[0].model,null);assert.equal(r.slow[0].jump,null);
  for(const value of [inbound,"private",group,"ignored body","unused",sid,"name@example.invalid","sk-"])
    assert.ok(!JSON.stringify(r).includes(value));
  f.groups=Promise.reject(new Error("do not leak"));
  await assert.rejects(f.read(),e=>e.status===503 && !e.message.includes("do not leak"));
  await assert.rejects(f.read({},""),{status:401});
});
test("conflicting filters, stale tokens and unknown routes never widen the request",async()=>{
  const f=fixture();
  for(const q of ["hours=1&hours=6","hours=24.0","hours=Infinity","other=4","group=foo","model=bad",
                     "group=g-"+"0".repeat(16),"model=m-"+"1".repeat(16)])
    await assert.rejects(f.read(q),{status:400});
  assert.equal((await f.read()).total.samples,0);
});
test("a superseded receipt stays withdrawn across old page reads, without losing another login or an independent file sample",async()=>{
  const fresh=detail({logStatus:"missing",delivery:{status:"receipt",scope:"turn",
    at:t0+4000,afterMs:4000,afterMsSource:"journal"}});
  const trigger={role:"user",timestamp:t0+100,__openclaw:{runId:inbound,
    transport:{channel:"qqbot",accountId:"default",messageId:inbound}}};
  const row={id,ts:t0+3300,turnId:"t",role:"assistant",delivery:"sent",
    deliveryReason:"qq-send-ok",deliveryConfidence:"high",model:"example",provider:"chat"};
  const view={out:[row],trigs:new Map([["t",trigger]]),deliveryMeta:new Map([[row,{id,runId:inbound}]])};
  const oldPage={key,view,page:[row],raw:{sessionKey:key},session:{key}};
  for(const status of ["silent","conflict","unknown"]) {
    const f=fixture();
    for (const owner of [sid,sid2]) f.perf.observe(fresh,owner);
    assert.equal((await f.read()).counts.estimated,1);
    const update={logStatus:"missing",phases:{receivedAt:null},
      hostTiming:{state:status==="unknown"?"ambiguous":"missing",version:1},delivery:{status}};
    // Neither a different response nor a similarly timed row can revoke this one.
    f.perf.observe(detail(update,{id:"other-response"}),sid);
    assert.equal((await f.read()).total.avgMs,4000);
    f.perf.observe(detail(update),sid);
    f.perf.observePage(oldPage,sid);
    assert.equal((await f.read()).total.samples,0);
    assert.equal((await f.read({},sid2)).total.avgMs,4000);
    f.records=[[receive(),partial(2500),delivered(4167)]];f.advance();
    f.perf.observePage(oldPage,sid);
    const file=await f.read();
    assert.equal(file.total.avgMs,4167);assert.equal(file.counts.estimated,0);
    assert.equal(file.slow[0].jump,null);assert.equal(file.slow[0].model,null);
    f.records=[];f.advance();f.perf.observe(fresh,sid);
    const renewed=await f.read();
    assert.equal(renewed.total.avgMs,4000);assert.equal(renewed.counts.estimated,1);
    assert.deepEqual(renewed.slow[0].jump,{key,id,at:t0+3300});
  }
});
test("placeholder IDs must not join separate QQ turns in history, log or delivery projections",async t=>{
  const masks=["ROBOT***","ROBOT...tail","ROBOT[masked]","ROBOTmasked","ROBOT[redacted]","ROBOT<redacted>","ROBOT…"];
  const records=masks.flatMap(id=>[receive({id}),partial(1200,{id,at:t0+10}),delivered(1690,{id,at:t0+10})]);
  const {logs,perf}=await localLogs(t,records);
  assert.equal((await perf.read({},sid)).total.samples,0);
  const windows=createHistoryWindow({isResBlock:()=>false,isToolBlock:()=>false,clip:x=>x,resultText:x=>x,
    redactText:x=>x,redact:x=>x,senderOf:()=>null,messageUsage:()=>null});
  t.after(()=>windows.logout(sid));
  const makeSource=messageId=>({role:"user",timestamp:t0+30,__openclaw:{id:"in",runId:messageId,
    transport:{channel:"qqbot",accountId:"default",messageId}},content:"example"});
  const session={key,sessionId:"synthetic",channel:"qqbot"};
  for (const messageId of [...masks,'ROBOT"test',"ROBOT'test","ROBOT\\test","ROBOT_v2.a-42+/="]) {
    const source=makeSource(messageId);
    const answer={role:"assistant",timestamp:t0+1400,__openclaw:{id,runId:messageId},content:"reply"};
    const raw={sessionKey:key,sessionId:session.sessionId,messages:[source,answer]};
    const view=windows.project(raw,{key,sid,sessionId:session.sessionId,limit:80});
    assert.equal(view.out[0].qqInbound,messageId==="ROBOT_v2.a-42+/=",messageId);
    assert.equal(view.sourceRows.get(view.out[1]),answer);
    if (masks.includes(messageId)) {
      assert.equal(logs.recordsFor(messageId).length,0);
      const timing=await createQqReplyTiming({logs,now:()=>now})({sessionKey:key,messageId:id,raw,session});
      assert.ok(timing.firstDeliveryAt==null);assert.ok(timing.phases?.deliveredMs==null);
    }
  }
});
test("reading an existing visible history page supplies a model only from a verified QQ receipt",async t=>{
  const f=await localLogs(t,[receive(),delivered(4000)]);
  const source={role:"user",timestamp:t0+400,__openclaw:{id:"a",runId:inbound,
    transport:{channel:"qqbot",accountId:"default",messageId:inbound}},content:"original user body"};
  const answer={role:"assistant",timestamp:t0+3300,__openclaw:{id,runId:inbound},
    model:"example",provider:"chat",content:"original assistant body"};
  const session={key,sessionId:"synthetic",channel:"qqbot",model:"WRONG",modelProvider:"wrong"};
  const raw={sessionKey:key,sessionId:"synthetic",messages:[source,answer]};
  const reader=createQqReplyTiming({logs:f.logs,now:()=>now});
  const timing=await reader({sessionKey:key,messageId:id,raw,session});
  assert.equal(timing.phases.deliveredMs,4000);
  const windows=createHistoryWindow({isResBlock:()=>false,isToolBlock:()=>false,clip:x=>x,resultText:x=>x,
    redactText:x=>x,redact:x=>x,senderOf:()=>null,messageUsage:()=>null});
  t.after(()=>windows.logout(sid));
  const view=windows.project(raw,{key,sid,sessionId:session.sessionId,limit:80});
  const selected=view.out.find(r=>r.id===id);
  Object.assign(selected,{delivery:"sent",deliveryReason:"qq-send-ok",deliveryConfidence:"high"});
  const page=view.expose(rows=>rows);
  // Diagnostics have no reason to touch the contents.
  for(const row of page) Object.defineProperty(row,"content",{get(){throw Error("unexpected body read");}});
  const data={key,page,view,session,raw};
  f.perf.observePage(data,sid);f.perf.observePage(data,sid);
  const r=await f.perf.read({},sid);
  assert.equal(r.models[0].label,"chat/example");assert.equal(r.counts.detailed,0);
  assert.deepEqual(r.slow[0].jump,{key,id,at:t0+3300});
  assert.ok(!JSON.stringify(r).includes("original"));
  f.perf.observePage({...data,page:page.map(row=>({id:row.id,ts:row.ts,
    role:row.role,model:"cat",provider:"dog",turnId:row.turnId,delivery:"sent",
    deliveryConfidence:"medium",deliveryReason:"final-reply-inferred"}))},sid2);
  const outsider=await f.perf.read({},sid2);assert.equal(outsider.slow[0].model,null);
  f.perf.observe(detail(),sid);f.perf.observePage(data,sid);
  const refreshed=await f.perf.read({},sid);assert.equal(refreshed.counts.detailed,1);
  f.perf.observePage({...data,page:[{id,ts:t0+3300,role:"assistant",
    turnConflict:true,turnId:selected.turnId}]},sid);
  const disputed=await f.perf.read({},sid);
  assert.equal(disputed.slow[0].jump,null);assert.equal(disputed.slow[0].model,null);
});
test("sub-microsecond queue waits stay positive and fresh conflicts invalidate cached precision",async()=>{
  const f=fixture([[receive(),partial(2500),delivered(4000),wait(.0003)]]);
  const r=await f.read();
  assert.equal(stat(r,"preflight").avgMs,.0003);
  assert.equal(r.slow[0].stages.find(s=>s.key==="preflight").ms,.0003);
  f.perf.observe(detail(),sid);
  f.records[0].push(wait(.4)); f.advance();
  const later=await f.read(); assert.equal(stat(later,"preflight").samples,0);
  assert.equal(later.total.avgMs,4000);
});
test("masked sources, private sessions and exceptions never create a link",async()=>{
  const f=fixture(["REDACTED","raw…","<masked>","***","unknown"].map(id=>[receive({id}),delivered(90,{id})]));
  f.perf.observe(detail({},{key:"agent:main:qqbot:direct:"+group}),sid);
  f.perf.observe(detail({},{key:"agent:other:qqbot:group:"+group}),sid);
  f.perf.observe(detail({},{key:"agent:main:qqbot:alternate:group:"+group}),sid);
  f.perf.observe(detail({},{inbound:"<redacted>"}),sid);
  f.perf.observe({get result(){throw Error("unexpected metadata");}},sid);
  assert.equal((await f.read()).counts.received,0);
});
test("model filtering distinguishes identical model names and keeps unknown coverage independent",async()=>{
  const second="ROBOT-B",o={id:second}, third={id:"ROBOT-C"};
  const f=fixture([[receive(),delivered(4000)],[receive(o),delivered(4500,o)],[receive(third),delivered(3500,third)]]);
  f.perf.observe(detail(),sid);
  f.perf.observe(detail({provider:"chat-alt",delivery:{status:"qq_send_log",scope:"turn",at:t0+4500,afterMs:4500}},
    {inbound:second,id:"reply-b"}),sid);
  const r=await f.read();
  assert.equal(r.models.length,3);
  for(const [label,count] of [["chat/example",4000],["chat-alt/example",4500],["模型未记录",3500]]) {
    const result=await f.read({model:r.models.find(s=>s.label===label).value});
    assert.equal(result.counts.received,1);assert.equal(result.counts.unattributedModel,1);
    assert.equal(result.total.avgMs,count);assert.equal(result.total.samples,1);
  }
  f.perf.observe(detail({provider:"alt",model:"vendor/name"},{inbound:third.id,id:"reply-c"}),sid);
  assert.equal((await f.read()).counts.unattributedModel,1);
});
test("an overflow or incomplete reread cannot turn a past file ACK into a host-only measurement",async()=>{
  const f=fixture([[receive(),partial(2500),delivered(4000)]]);
  f.perf.observe(detail(),sid);
  assert.equal((await f.read()).total.samples,1);
  f.status={status:"partial",complete:false,lastLogAt:t0+4000};
  f.records=[null];f.advance();
  let r=await f.read();
  assert.equal(r.counts.confirmed,0);assert.equal(r.total.p95Ms,null);
  f.records=[[receive(),partial(2500)]];f.advance();
  r=await f.read();
  assert.equal(r.total.samples,0);assert.equal(r.counts.firstText,1);
  f.records[0].push(delivered(4000));f.advance();
  assert.equal((await f.read()).total.samples,1);
});
test("the exact user and assistant run, not merely their agreement, must identify this source",async()=>{
  for(const extra of [{sourceRun:"ROBOT-other",replyRun:"ROBOT-other"},
    {sourceRun:inbound,replyRun:"ROBOT-other"},{sourceRun:"ROBOT-other",replyRun:inbound}]) {
    const f=fixture([[receive(),partial(2500),delivered(4000)]]);
    f.perf.observe(detail({},{sourceRun:inbound,replyRun:inbound,triggerAt:t0+100}),sid);
    assert.ok((await f.read()).slow[0].jump);
    f.perf.observe(detail({},extra),sid);
    const report=await f.read();
    assert.equal(report.total.samples,1);
    assert.equal(report.slow[0].jump,null);assert.equal(report.slow[0].model,null);
  }
  const f=fixture([[receive(),delivered(4000)]]);
  const trigger={role:"user",timestamp:t0+100,__openclaw:{runId:"ROBOT-other",
    transport:{channel:"qqbot",accountId:"default",messageId:inbound}}};
  const row={id,ts:t0+3300,turnId:"turn",role:"assistant",delivery:"sent",deliveryReason:"qq-send-ok",
    deliveryConfidence:"high",model:"example",provider:"chat"};
  const view={out:[row],trigs:new Map([["turn",trigger]]),deliveryMeta:new Map([[row,{id,runId:"ROBOT-other"}]])};
  f.perf.observePage({key,view,page:[row],raw:{sessionKey:key},session:{key}},sid);
  assert.equal((await f.read()).slow[0].jump,null);
});
test("inverted reply and trigger clocks cannot annotate a measured round",async()=>{
  for(const [replyAt,triggerAt,allowed] of [[t0-97000,t0-100000,false],
      [t0-151,t0-151,false],[t0+2500,t0-151,false],[t0+10,t0+1000,false],[t0-150,t0-150,true]]) {
    const f=fixture([[receive(),delivered(4000)]]);
    f.perf.observe(detail({at:replyAt},{triggerAt}),sid);
    const r=await f.read();assert.equal(r.total.samples,1);
    assert.equal(Boolean(r.slow[0].jump),allowed);
    assert.equal(Boolean(r.slow[0].model),allowed);
  }
});
test("late queue clock, future queue clock and unrelated day do not bypass single-round rules",async()=>{
  for(const at of [t0-24*hr-1,t0+24*hr+1,now+1,t0+2500+151]) {
    const f=fixture([[receive(),partial(2500),delivered(4000),{...wait(.38),at}]]);
    f.perf.observe(detail(),sid);
    const r=await f.read();
    assert.equal(stat(r,"preflight").samples,0);
    assert.equal(r.total.samples,1);
  }
  const opts={at:now-5};
  const f=fixture([[receive(opts),{...wait(.123),at:now+1},partial(10,opts),delivered(25,opts)]]);
  assert.equal(stat(await f.read(),"preflight").samples,0);
  f.now++;
  assert.equal(stat(await f.read(),"preflight").avgMs,.123);
  assert.equal((await f.read()).total.samples,0);
  f.now+=20;
  assert.equal((await f.read()).total.samples,1);
  assert.equal(f.scans,3);
  f.now=now;assert.equal((await f.read()).total.samples,0);
});
test("a full cold index shares concurrent work and applies every read's independent filter",async()=>{
  const rows=Array.from({length:2048},(_,i)=>{
    const o={id:"run-"+i,gid:i%2?group:other};
    return [receive(o),partial(1200+i,o),delivered(3000+i,o),wait(.38,o.id,o.gid)];
  });
  const f=fixture(rows);
  const [a,b,c]=await Promise.all([f.read(),f.read({group:"g-"+digest(group)}),f.read({model:"unknown"})]);
  assert.equal(a.total.samples,2048);assert.equal(b.total.samples,1024);assert.equal(c.total.samples,2048);
  assert.equal(stat(a,"preflight").samples,2048);assert.equal(a.total.maxMs,5047);
  assert.equal(f.refreshes,1);assert.equal(f.scans,1);
  await f.read();assert.equal(f.scans,1);
});

import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp, rm, writeFile, appendFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createConsoleLogs} from "../console-logs.mjs";
import {createQqReplyTiming, isQqToolPlan, qqDeliveryFromLogs} from "../qq-reply-timing.mjs";

const hash = s => createHash("sha256").update(s).digest("hex").slice(0,16);
const at = Date.UTC(2025,4,5,10);
const id = "ROBOT-fixture", peer = "cd".repeat(16), key = "agent:main:qqbot:group:"+peer;
const session = {key,sessionId:"fixture"};
const incoming = {role:"user",timestamp:at,content:"fixture",__openclaw:{id:"q",runId:id,
  transport:{channel:"qqbot",accountId:"default",messageId:id}}};
const answer = {role:"assistant",timestamp:at+5100,content:[{type:"text",text:"answer"}],__openclaw:{id:"a",runId:id}};
const request = {sessionKey:key,session,messageId:"a",includeHost:true};
const plan = (...blocks) => ({role:"assistant",timestamp:at+100,
  content:[{type:"toolCall",id:"tool-fixture"},...blocks],__openclaw:{id:"p",runId:id}});
const result = {role:"toolResult",timestamp:at+210,toolCallId:"tool-fixture",__openclaw:{id:"r",runId:id}};
const text = t => ({type:"text",text:t});
const latency = (phase,elapsed) => ({phase,elapsed,at:at+elapsed,id,group:peer,accountId:"default"});
const base = [latency("received",0), latency("first-partial",4300), latency("qq-send-ok",5720)];
const legacy = {messageHash:hash(id),targetHash:hash(peer),queueMs:1,at:at+2,accountId:"default"};
function fixture({status="ready", rows=base, logs, receiptsDir, hostResult={state:"matched",receivedAt:at}}={}) {
  const host=[], scans=[];
  const timer = createQqReplyTiming({receiptsDir,logs:logs || {
    refresh: async (...args)=>{scans.push(args);return {status};}, recordsFor:()=>rows,
  },hostPhases:async event=>{host.push(event);return hostResult;}});
  return {host, scans, read:(messages=[incoming,answer],options={})=>
    timer({...request,raw:{sessionKey:key,sessionId:session.sessionId,messages},...options})};
}

test("a real tool plan with empty text or whitespace keeps its single group reply",async()=>{
  for (const type of ["toolCall","toolcall","tool_use","toolUse","functionCall"]) {
    for (const extra of [[],[text("")],[text(" \n\t　")],[text(""),{type:"thinking"},text(" ")],
      [{type:"tool_result"},{type:"toolResult"},{type:"thinking"}]]) {
      const p=plan(...extra);
      p.content[0].type=type;
      assert.equal(isQqToolPlan(p),true);
      const f=fixture(), observed=await f.read([incoming,p,result,answer]);
      assert.equal(f.host.length,1);
      assert.equal(observed.phases.firstTextMs,4300);
      assert.equal(observed.phases.toolMs,110);
      assert.equal(observed.knownToolCount,1);
      assert.equal(observed.deliverySource,"qq_send_log");
      assert.equal(observed.deliveryScope,"turn");
    }
  }
});

test("a possible second response never lends its timings to the selected answer",async()=>{
  const peers = [text("visible"),text(" a"),text(null),text(42),{type:"text"},null,"content",
    {type:"audio"},{type:"video"},{type:"image"},{type:"file"},{type:"media"},{type:"unknown"}];
  for (const b of peers) {
    const other=plan(b);
    assert.equal(isQqToolPlan(other),false);
    const f=fixture(), observed=await f.read([incoming,other,result,answer]);
    assert.equal(observed.phases.firstTextMs,null);
    assert.equal(observed.deliverySource,null);
    assert.equal(f.host.length,0);
    assert.equal(f.scans.length,0);
  }
  for (const m of [null,{role:"assistant",content:""},{role:"assistant",content:[text(" ")]},
      {...plan(),role:"user"},{...plan(),model:"delivery-mirror"}]) assert.equal(isQqToolPlan(m),false);
  assert.equal(isQqToolPlan({...plan(text(" ")),attachments:[],mediaUrl:"",mediaUrls:[]}),true);
  for (const media of [{attachments:[{id:"fixture"}]},{mediaUrl:"fixture"},{mediaUrls:["fixture"]}]) {
    for (const sibling of [{...plan(text(" ")),...media},plan({...text(""),...media})]) {
      assert.equal(isQqToolPlan(sibling),false);
      const f=fixture();
      assert.equal((await f.read([incoming,sibling,result,answer])).deliverySource,null);
      assert.equal(f.host.length,0);
    }
  }
});

test("failed or later work and contradictory planning metadata keep turn evidence unassigned",async()=>{
  const p=plan(text(" "));
  const other={...p,__openclaw:{id:"other",runId:"different"}};
  for (const messages of [[incoming,answer,p],[incoming,other,answer],
    [incoming,{...p,__openclaw:{id:"p",transport:{replyToId:"other"}}},answer],
    [incoming,{customType:"run-failed-before-reply"},answer],
    [{...incoming,__openclaw:{...incoming.__openclaw,runId:undefined}},p,other,
      {...answer,__openclaw:{id:"a"}}],
    [incoming,{...answer,content:[text(" ")]}],[incoming,{...answer,content:p.content}]]) {
    const f=fixture(), observed=await f.read(messages);
    assert.equal(observed.deliverySource,null);
    assert.equal(f.host.length,0);
    assert.equal(f.scans.length,0);
  }
});

const line = (message,offset) => JSON.stringify({time:new Date(at+offset).toISOString(),message})+"\n";
const phase = (kind,offset) => line("[qqbot] [default] [qq-latency] id="+id+" group="+
  peer.slice(0,6)+" phase="+kind+" elapsedMs="+offset,offset);
const sdk = (waitMs,extra={},account="default") => line("[qqbot] ["+account+"] [qq-queue] "+JSON.stringify({
  schema:1,layer:"sdk",phase:"preflight-end",resolvedDisposition:"acquired",messageHash:hash(id),
  keyHash:hash(peer),waitMs,...extra}),3);
async function fileReader(t, preflights) {
  const dir=await mkdtemp(join(tmpdir(),"trace-log-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,"openclaw-2025-05-05.log");
  await writeFile(file,phase("received",0)+preflights+phase("first-partial",4300)+phase("qq-send-ok",5720));
  const sizes=[];
  let now=at+6000;
  const logs=createConsoleLogs({logDir:dir,now:()=>now,onScan:r=>sizes.push(r.bytes)});
  return {...fixture({logs}),logs,sizes,file,advance:(n=3100)=>{now+=n;}};
}

test("preflight precision including zero is exclusive to an opened trace",async t=>{
  for (const value of [0,0.375,0.735,1.241,3]) {
    const f=await fileReader(t,sdk(value)+sdk(value)+sdk(7,{keyHash:hash("another")})+
      sdk(8,{messageHash:hash("another")})+sdk(9,{},"other"));
    const observed=await f.read();
    assert.equal(observed.phases.preflightMs,value);
    assert.equal(observed.phases.queueMs,Math.round(value));
    for (const includeHost of [false,undefined,"true",1]) {
      const ordinary=await f.read(undefined,{includeHost,refresh:true});
      assert.deepEqual(ordinary.phases,{receivedAt:at,queueMs:Math.round(value),firstTextMs:4300,
        toolMs:null,deliveredMs:5720});
      assert(!JSON.stringify(ordinary).includes("preflightMs"));
    }
    assert.equal(qqDeliveryFromLogs(f.logs,incoming,key,session,answer.__openclaw),"sent");
    assert.equal(f.host.length,1);
    assert.equal(f.sizes.length,1);
  }
});

test("conflicting sub-millisecond waits stay ambiguous even if the legacy integer agrees",async t=>{
  const f=await fileReader(t,sdk(0.375)+sdk(0.419));
  const trace=await f.read();
  assert.equal(trace.phases.queueMs,null);
  assert(!("preflightMs" in trace.phases));
  assert.equal(trace.phases.firstTextMs,4300);
  const ordinary=await f.read(undefined,{includeHost:false});
  assert.equal(ordinary.phases.queueMs,0);
  assert(!("preflightMs" in ordinary.phases));
  await appendFile(f.file,sdk(0.735));
  f.advance();
  for (const includeHost of [true,false]) {
    const r=await f.read(undefined,{includeHost});
    assert.equal(r.phases.queueMs,null);
    assert(!("preflightMs" in r.phases));
  }
});

test("legacy, invalid, replayed and missing evidence cannot manufacture precision",async t=>{
  const legacyOnly=await fixture({rows:[...base,legacy]}).read();
  assert.equal(legacyOnly.phases.queueMs,1);
  assert(!("preflightMs" in legacyOnly.phases));
  const f=await fileReader(t,sdk(null)+sdk(-1)+sdk(86400001)+sdk("0.4")+
    sdk(1,{phase:"preflight-wait"})+sdk(2,{resolvedDisposition:"ignored"}));
  const missing=await f.read();
  assert.equal(missing.phases.queueMs,null);
  assert(!("preflightMs" in missing.phases));
  const stale=fixture({rows:[...base,{...legacy,preflightMs:0.735},{...base[0],at:at+42}]});
  const replay=await stale.read();
  assert.equal(replay.phases.queueMs,null);
  assert(!("preflightMs" in replay.phases));
  assert.equal(stale.host.length,0);
});

test("only strict manual refresh propagates, and only usable file sources can hint receipt",async()=>{
  for (const status of ["ready","partial","stale","missing","unavailable",null]) {
    const f=fixture({status});
    for (const refresh of [true,false,undefined,1,"true"]) {
      await f.read(undefined,{refresh});
      const last=f.host.at(-1);
      assert.equal(last.refresh,refresh===true);
      assert.equal(last.allowReceivedHint,status==="ready"||status==="partial");
      const stale=status==="stale"||status==="missing";
      assert.equal(last.receivedAt,stale ? undefined : at);
      assert.equal(last.firstTextMs,stale ? undefined : 4300);
      assert.deepEqual(f.scans.at(-1),refresh===true ? [{manual:true}] : []);
    }
  }
});

test("one immediate manual reread, a shared 1.5 s limit, and the usual incremental budget",async t=>{
  const f=await fileReader(t,sdk(0.735));
  const open=()=>f.read(undefined,{refresh:true});
  await f.read();
  await f.read(undefined,{refresh:true,includeHost:false});
  assert.equal(f.sizes.length,1);
  await Promise.all([open(),open(),open()]);
  assert.deepEqual(f.sizes.slice(1),[0]);
  await appendFile(f.file,sdk(0.809));
  f.advance(1499);
  assert.equal((await open()).phases.preflightMs,0.735);
  assert.equal(f.sizes.length,2);
  f.advance(1);
  assert.equal((await open()).phases.queueMs,null);
  assert.equal(f.sizes.length,3);
  assert.equal(f.sizes[2],Buffer.byteLength(sdk(0.809)));
});

test("a manual request joins an already pending ordinary scan",async t=>{
  const f=await fileReader(t,sdk(0.375));
  const ordinary=f.logs.refresh(), manual=f.logs.refresh({manual:true});
  assert.equal(ordinary,manual);
  await ordinary;
  await f.logs.refresh({manual:true});
  assert.equal(f.sizes.length,1);
});

async function ledger(t,times) {
  const dir=await mkdtemp(join(tmpdir(),"trace-receipt-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const digest=x=>createHash("sha256").update(x).digest("hex");
  const key=digest(JSON.stringify(["default","qqbot:group:"+peer,id]));
  const operations=Object.fromEntries(times.map(([start,end,messageId="sent"],i)=>[digest("fixture-"+i),
    {type:"delivery",state:"confirmed",preparedAt:at+start,confirmedAt:at+end,messageId}]));
  await writeFile(join(dir,key+".json"),JSON.stringify({v:1,key,operations}));
  return dir;
}
const exact={...answer,__openclaw:{...answer.__openclaw,transport:{channel:"qqbot",messageId:"sent",replyToId:id}}};

test("conflicting first fragments cannot pick a host timing or lend it a receipt start",async t=>{
  const receiptsDir=await ledger(t,[[5100,5720]]);
  for (const status of ["ready","stale","missing","partial"]) {
    const rows=[...base,latency("first-partial",4200)];
    const f=fixture({status,rows,receiptsDir});
    const result=await f.read([incoming,exact]);
    assert.deepEqual(result.hostTiming,{version:1,state:"ambiguous"});
    assert.equal(result.phases.firstTextMs,null);
    assert.equal(result.phases.deliveredMs,null);
    assert.equal(result.deliveryScope,"reply");
    assert.equal(result.firstDeliveryAt,at+5720);
    assert(!JSON.stringify(result).includes("firstConflict"));
    assert.equal((await f.read()).deliverySource,null);
    assert.equal(f.host.length,0);
    const ordinary=await f.read([incoming,exact],{includeHost:false});
    assert.equal(ordinary.phases.deliveredMs,5720);
    assert.equal(ordinary.hostTiming,undefined);
  }
  const copy=fixture({rows:[...base,{...base[1]}]});
  assert.equal((await copy.read()).hostTiming.state,"matched");
  const repeated=fixture({status:"stale",rows:[...base,{...base[0],at:at+10}]});
  assert.equal((await repeated.read()).hostTiming,undefined);
  assert.equal(repeated.host.length,0);
});

test("preparation is coupled to the chosen confirmation and never projected",async t=>{
  for (const [times,conflict] of [
    [[[-1,5720]],true],[[[0,5720]],false],[[[12,5720]],false],
    [[[12,5720],[-1,5720]],true],[[[-1,5720],[12,5720]],true],
    [[[12,5720],[-50,5800]],false],[[[-50,5800],[12,5720]],false],
    [[[-50,5720,"unrelated"],[12,5720]],false],
  ]) {
    const receiptsDir=await ledger(t,times);
    const f=fixture({rows:base.slice(1),receiptsDir});
    const r=await f.read([incoming,exact]);
    assert.equal(r.journalReceiptConflict,conflict ? true : undefined);
    assert.equal(r.firstDeliveryAt,at+5720);
    assert.equal(r.deliveryScope,"reply");
    assert.equal(r.phases.deliveredMs,null);
    assert(!JSON.stringify(r).includes("preparedAt"));
    const regular=await f.read([incoming,exact],{includeHost:false});
    assert(!("journalReceiptConflict" in regular));
    assert(!JSON.stringify(regular).includes("preparedAt"));
    const unmatched=fixture({rows:[],receiptsDir,hostResult:{state:"ambiguous",receivedAt:at}});
    assert(!("journalReceiptConflict" in await unmatched.read([incoming,exact])));
  }
});

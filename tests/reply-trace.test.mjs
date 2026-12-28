import {readFileSync, writeFileSync, mkdtempSync, rmSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {test,after} from "node:test";
import {parseHTML} from "linkedom";
import {estimateRecord} from "../usage-pricing.mjs";
import {messageUsage} from "../message-usage.mjs";
import {createQqReplyTiming, isQqToolPlan} from "../qq-reply-timing.mjs";
import {renderReplyTrace, showReplyTrace} from "../public/reply-trace.js";
import {replyIntervals, replyTraceButton, traceable} from "../public/rd/conversation.js";

import { tmpdir } from "node:os";
const source=readFileSync(new URL("../server.mjs", import.meta.url), "utf8").replace(/\r\n/g,"\n");
function section(a,b){
  const start=source.indexOf(a), end=source.indexOf(b,start);
  assert.ok(start>=0 && end>start, a);
  return source.slice(start,end);
}
const traceSource=[
  ...["cookieSid","authed"].map(k=>source.split("\n").find(l=>l.startsWith("const "+k+" = "))),
  section("const SECRET_TXT = [","const clip = "),
  ...["publicModelId","textOf","isToolBlock","isResBlock","httpErr"].map(k=>source.split("\n").find(l=>l.startsWith("const "+k+" = "))),
  section("const traceStamp = value","// End single-reply projection."),
  "return {" + section('  "GET /api/chat/reply-trace":','  "GET /api/qq/reply-timing":') + "};",
].join("\n");
const factory = new Function("isQqToolPlan","traceEstimateRecord","messageUsage","readHistory","qqReplyTiming","cached","sessions",traceSource);
const temp = mkdtempSync(join(tmpdir(),"hosino-trace-"));
after(() => rmSync(temp,{recursive:true,force:true}));
const t = Date.UTC(2026,11,26,12);
const target = "a".repeat(32), key = "agent:test:qqbot:group:"+target;
const session = {key,deliveryContext:{channel:"qqbot",accountId:"test",to:"qqbot:group:"+target}};
const sha = s => createHash("sha256").update(s).digest("hex");
const build = (messages,opts={}) => {
  const trace = opts.timing || createQqReplyTiming({logDir:temp,receiptsDir:temp,now:()=>opts.now ?? t+8000});
  const sid="c".repeat(64), sessions=new Map([[sid,Number.MAX_SAFE_INTEGER]]);
  const req = {headers:{cookie:"hs_sid="+sid}}, routeKey=opts.routeKey ?? key;
  const get = factory(isQqToolPlan, estimateRecord, messageUsage, (k,r)=> {
    assert.equal(k,routeKey); assert.equal(req,r);
    return {sessionKey:opts.key ?? routeKey,sessionId:opts.sessionId,messages};
  },trace,()=>({sessions:[opts.session ?? session]}), sessions)["GET /api/chat/reply-trace"];
  return (id="answer", at=null) => {
    const url = new URL("https://local.invalid/api/chat/reply-trace");
    url.searchParams.set("key",routeKey); url.searchParams.set("id",id);
    if (at != null) url.searchParams.set("at",at);
    return get(url, null, req);
  };
};
const trigger = {role:"user",timestamp:t,content:"PRIVATE_TRIGGER",__openclaw:{id:"trigger",runId:"run-1",transport:{channel:"qqbot",messageId:"in-1"},senderIdentity:{pluginId:"qqbot",accountId:"test"}}};
const usage = {input:50,output:20,cacheRead:100,cacheWrite:0,totalTokens:170,cost:{total:789},private:"PRIVATE_USAGE"};
const tool = {role:"assistant",timestamp:t+300,content:[{type:"toolCall",id:"a",name:"tts",arguments:"PRIVATE_ARGS"},{type:"toolCall",id:"b",name:"read"}],usage:{...usage,totalTokens:9999},__openclaw:{id:"tools",runId:"run-1"}};
const res = {role:"toolResult",timestamp:t+1000,content:"PRIVATE_RESULT",toolCallId:"a"};
const block = {role:"user",timestamp:t+1500,content:[{type:"tool_result",tool_use_id:"b",content:"PRIVATE_RESULT",is_error:true}]};
const answer = {role:"assistant",timestamp:t+2000,content:[{type:"text",text:"PRIVATE_TEXT"}],usage,provider:"openai",model:"gpt-6-luna@profile:PRIVATE_PROFILE",__openclaw:{id:"answer",runId:"run-1",transport:{channel:"qqbot",replyToId:"in-1",messageId:"out-1"}}};
const messages = [trigger, tool, res, block, answer];
const ledger = sha(JSON.stringify(["test","qqbot:group:"+target,"in-1"]));
const ledgerPath = join(temp,ledger+".json");
const receipt = () => writeFileSync(ledgerPath, JSON.stringify({v:1,key:ledger,operations:{
  [sha("x")]: {type:"delivery",state:"confirmed",messageId:"out-other",preparedAt:t+250,confirmedAt:t+300},
  [sha("y")]: {type:"delivery",state:"confirmed",messageId:"out-1",preparedAt:t+2020,confirmedAt:t+2120},
}}));
const record = (message,ms,accountId="test") => JSON.stringify({message,time:new Date(t+ms).toISOString(),"2":{accountId}});
const latency = (phase,ms,accountId) => record(`[qq-latency] id=in-1 group=aaaaaa phase=${phase} elapsedMs=${ms}`,ms,accountId);
const lines=[latency("received",0),latency("first-partial",999),latency("first-partial",20,"wrong"),
  latency("qq-send-ok",1950),record("[qq-queue] "+JSON.stringify({
    schema:1,layer:"sdk",phase:"preflight-end",resolvedDisposition:"acquired",messageHash:sha("in-1").slice(0,16),keyHash:sha(target).slice(0,16),waitMs:0
  }),1)];
writeFileSync(join(temp,"openclaw-2026-12-26.log"),lines.join("\n")+"\n");
const doc = html=>parseHTML("<html><body>"+html+"</body></html>").document;
test("real synthetic log, queue, source, overlap, price, no raw content",async()=>{
  const r = await build(messages)();
  assert.equal(r.scope,"turn"); assert.equal(r.intervalMs,2000);
  assert.equal(r.phases.queueMs,0); assert.equal(r.phases.receivedAt,t); assert.equal(r.phases.firstTextMs,999);
  assert.equal(r.phases.modelMs,null); assert.equal(r.phases.firstTokenMs,null);
  assert.equal(r.phases.ttsMs,null);
  assert.deepEqual(r.tools,{count:2,timed:2,failed:1,voice:true,ms:1200});
  assert.equal(r.logStatus,"ready");
  assert.deepEqual(r.delivery,{status:"qq_send_log",scope:"turn",at:t+1950,afterMs:1950});
  assert.equal(r.usage.totalTokens,170);
  assert.equal(r.estimate.usd,estimateRecord({...answer,model:"gpt-6-luna"}).cost.total);
  assert.equal(r.billing,"unknown");
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE|in-1|out-1|run-1|789|9999|qqbot:group|profile:/);
  const html=renderReplyTrace(r);
  assert.match(html,/首 token<\/span><b>未知/); assert.match(html,/999 毫秒/);assert.match(html,/本轮首次发送已确认/);
  assert.match(html,/实际扣费<\/dt><dd>未知/); assert.match(html,/有语音工具记录/);
});
test("QQ SDK explicit sendMs is distinct from elapsed time; impossible values are ignored",async()=>{
  const path=join(temp,"openclaw-2026-12-26.log");
  try{
    for(const [suffix,ms] of [[" sendMs=189",189],[" sendMs=0",0],[" sendMs=10000",undefined],[" sendMs=20 sendMs=90",undefined],["",undefined]]){
      const text=lines.join("\n").replace("phase=qq-send-ok elapsedMs=1950","phase=qq-send-ok elapsedMs=1950"+suffix);
      writeFileSync(path,text+"\n");
      const r=await build(messages)();
      assert.equal(r.delivery.afterMs,1950);assert.equal(r.delivery.firstSendMs,ms);
      assert.equal(renderReplyTrace(r).includes("首次成功发送用时"),ms!==undefined);
    }
  }finally{writeFileSync(path,lines.join("\n")+"\n");}
});
test("exact receipt wins over earlier unrelated operations and over log",async()=>{
  receipt();
  assert.deepEqual((await build(messages)()).delivery,{status:"receipt",scope:"reply",at:t+2120,afterMs:2120});
  const stale = await build(messages,{now:t+40*60e3})();
  assert.equal(stale.logStatus,"stale"); assert.equal(stale.phases.firstTextMs,null);
  assert.deepEqual(stale.delivery,{status:"receipt",scope:"reply",at:t+2120,afterMs:null});
  rmSync(ledgerPath);
  assert.equal((await build(messages,{now:t+40*60e3})()).delivery.status,"unknown");
});
test("stale record, wrong gateway, invalid selector and duplicate ID fail closed",async()=>{
  for (const p of [build(messages)("trigger"),build(messages)("absent"),build(messages)("answer",t),
    build(messages,{key:"other"})(),build([...messages,answer])()]) assert.equal((await p).status,"not_found");
  await assert.rejects(build(messages)("bad id"),e=>e.http===400);
  await assert.rejects(build(messages)("answer","NaN"),e=>e.http===400);
  const numeric={...answer,__openclaw:{...answer.__openclaw,id:0}};
  assert.equal((await build([trigger,numeric])("0")).usage.totalTokens,170);
  assert.equal((await build([numeric,{...numeric,__openclaw:{id:"0"}}])("0")).status,"not_found");
});
test("missing trigger, changed run, wrong parent, multiple replies, replay do not query logs",async()=>{
  let calls=0;
  for (const data of [
    [answer],[trigger,{...tool,__openclaw:{runId:"other"}},answer],
    [trigger,{...answer,__openclaw:{id:"answer",transport:{replyToId:"other"}}}],
    [trigger,answer,{...answer,__openclaw:{id:"other"}}],
    [trigger,answer,trigger]
  ]) {
    const r = await build(data,{timing:async()=>{calls++}})();
    assert.equal(r.scope,"message"); assert.equal(r.tools,null); assert.equal(r.delivery.status,"unknown");
    assert.equal(r.intervalMs,null); assert.equal(r.usage.totalTokens,170);
  }
  assert.equal(calls,0);
});
test("mismatched account and target never expose evidence",async()=>{
  for (const changed of [{accountId:"another"},{to:"qqbot:group:"+"c".repeat(32)}]) {
    const r=await build(messages,{session:{key,deliveryContext:{...session.deliveryContext,...changed}}})();
    assert.equal(r.delivery.status,"unknown"); assert.equal(r.phases.firstTextMs,null);
  }
});
test("tool IDs cannot cross a message boundary, overlap, duplicate result or reversed timestamp",async()=>{
  const late=await build([trigger,tool,{...res,timestamp:t+5000},answer])();
  assert.equal(late.tools.ms,null);
  const dup=await build([trigger,tool,res,res,answer])();
  assert.equal(dup.tools.timed,0);
  const reversed=await build([trigger,tool,{...res,timestamp:t+12},answer])();
  assert.equal(reversed.tools.ms,null);
  const cross=await build([trigger,tool,{...trigger,__openclaw:{}},res,answer])();
  assert.equal(cross.tools,null);
});
test("unknown price, incomplete counters, zero and mirror are never bills",async()=>{
  for(const [model,u] of [["unknown-model",usage],["gpt-6-luna",{...usage,totalTokens:1}],
    ["gpt-6-luna",{input:10,output:2}],["gpt-6-luna",{input:0,output:0,cacheRead:0,cacheWrite:0,totalTokens:0}]]) {
    const r=await build([trigger,{...answer,model,usage:u}])();
    assert.equal(r.estimate,null); assert.equal(r.billing,"unknown");
  }
  const r = await build([trigger,{...answer,model:"delivery-mirror"}])();
  assert.equal(r.scope,"mirror");assert.equal(r.usage,null);
  assert.doesNotMatch(renderReplyTrace(r),/170 token/);
});
test("only explicit numbers on the selected row can populate model and TTS phases",async()=>{
  const timing={firstTokenMs:60,modelMs:315,ttsMs:55};
  const item={...answer,__openclaw:{...answer.__openclaw,timing}};
  const r=await build([trigger,item])();
  for(const k of Object.keys(timing))assert.equal(r.phases[k],timing[k]);
  timing.firstTokenMs=650; timing.ttsMs=-1;
  const other=await build([trigger,item])();
  assert.equal(other.phases.firstTokenMs,null); assert.equal(other.phases.ttsMs,null);
});
test("silent turn and changed gateway session cannot present a successful delivery",async()=>{
  const r=await build([trigger,{...answer,content:"NO_REPLY"}])();
  assert.equal(r.delivery.status,"conflict");
  assert.doesNotMatch(renderReplyTrace(r),/发送已确认/);
  const plan={...tool,content:[{type:"toolCall",id:"quiet",name:"stay_silent"}]};
  const quiet={...res,toolCallId:"quiet",toolName:"stay_silent",details:{status:"silent"},content:"NO_REPLY"};
  const noTiming={timing:async()=>({})};
  const proposed=await build([trigger,plan,answer],noTiming)();
  assert.equal(proposed.delivery.status,"unknown");
  const refused=await build([trigger,plan,{...quiet,isError:true,details:{status:"denied"}},answer],noTiming)();
  assert.equal(refused.delivery.status,"unknown");
  const marker={...answer,content:[{type:"text",text:"NO_REPLY"}]};
  const executed=await build([trigger,plan,quiet,marker],noTiming)();
  assert.equal(executed.delivery.status,"silent");
  const conflicting=await build([trigger,plan,quiet,marker])();
  assert.equal(conflicting.delivery.status,"conflict");
  assert.doesNotMatch(renderReplyTrace(conflicting),/发送已确认/);
  for(const flag of [{truncated:true},{__openclaw:{truncated:true}},{isError:true},{is_error:true}]) {
    const broken={...marker,content:[{...marker.content[0],...flag}]};
    assert.equal((await build([trigger,plan,quiet,broken],noTiming)()).delivery.status,"unknown");
  }
  const changed=await build(messages,{sessionId:"A",session:{...session,sessionId:"B"}})();
  assert.equal(changed.status,"not_found");
});
test("exact direct receipt is independent from group first text and queue",async()=>{
  const directKey="agent:test:qqbot:direct:"+target;
  const to="qqbot:c2c:"+target;
  const hash=sha(JSON.stringify(["test",to,"in-1"]));
  writeFileSync(join(temp,hash+".json"),JSON.stringify({v:1,key:hash,operations:{
    [sha("direct")]:{type:"delivery",state:"confirmed",messageId:"out-1",preparedAt:t+2030,confirmedAt:t+2090},
  }}));
  const r=await build(messages,{routeKey:directKey,session:{key:directKey,deliveryContext:{channel:"qqbot",accountId:"test",to}}})();
  assert.equal(r.phases.firstTextMs,null);assert.equal(r.phases.queueMs,null);
  assert.deepEqual(r.delivery,{status:"receipt",scope:"reply",at:t+2090,afterMs:null});
});
test("web-only request does not consult the QQ reader, preserves inclusive counts and skips speculative pricing",async()=>{
  const origin={role:"user",timestamp:t,__openclaw:{id:"web-1",runId:"local"}};
  const local={...answer,__openclaw:{id:"answer",runId:"local"},usage:{total_tokens:700,input_tokens:600,output_tokens:100}};
  let calls=0;
  const r=await build([origin,local],{routeKey:"agent:test:main",timing:async()=>{calls++;throw Error("must not run")}})();
  assert.equal(calls,0);assert.equal(r.scope,"turn");assert.equal(r.delivery.status,"no_qq_source");
  assert.deepEqual(r.usage,{totalTokens:700,inputInclusive:600,outputInclusive:100});
  assert.equal(r.estimate,null); assert.match(renderReplyTrace(r),/输入可能已含缓存/);
});
test("scope guard for page merge, button identity, markup safety",()=>{
  const a={role:"user",turnId:"t1",index:4,ts:t},b={role:"assistant",id:"a<1>",turnId:"t1",index:5,ts:t+500};
  assert.equal(replyIntervals([a,b],Number).get(b),500);
  assert.equal(replyIntervals([a,b,a,b],Number).get(b),undefined);
  assert.equal(replyIntervals([{...a,index:2},b],Number).get(b),undefined);
  assert.equal(replyIntervals([b],Number).get(b),undefined);
  const conflict={...b,turnConflict:true};
  assert.equal(replyIntervals([a,conflict],Number).get(conflict),undefined);
  assert.equal(traceable(a),false); assert.equal(traceable({...b,id:0}),true);
  assert.equal(doc(replyTraceButton(b,"<test>")).querySelector("button").dataset.replyTrace,b.id);
  const html=renderReplyTrace({schema:1,status:"ok",model:"<img onerror=alert(1)>",provider:"test",usage:{"input":-1}});
  assert.equal(doc(html).querySelector("img"),null);
});
test("retry and closing do not write to a detached sheet",async()=>{
  const document=doc("");
  let calls=0,finish;
  const sheet=(html,mount)=>{
    const el=document.createElement("div");document.body.append(el);el.innerHTML=html;
    mount(el,()=>el.remove()); return el;
  };
  const p=showReplyTrace({sheet,rawReq:async(method,url)=>{
    assert.equal(method,"GET");assert.match(url,/id=answer/);calls++;
    if(calls===1)throw Error("PRIVATE_ERROR");
    return new Promise(resolve=>finish=resolve);
  },key,m:{role:"assistant",id:"answer",ts:t}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.doesNotMatch(p.textContent,/PRIVATE_ERROR/);
  const retry=p.querySelector("[data-rt-retry]");
  const job=retry.onclick(); await retry.onclick();assert.equal(calls,2);
  p.querySelector("[data-rt-close]").onclick(); assert.equal(p.isConnected,false);
  finish({schema:1,status:"ok",model:"OTHER_MESSAGE"});await job;
  assert.doesNotMatch(p.textContent,/OTHER_MESSAGE/);
});

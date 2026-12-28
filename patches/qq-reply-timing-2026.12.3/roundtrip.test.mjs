import {test} from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { createQqFirst120 } from "./relay/qq-first120.mjs";
import { createQqIngress } from "./ingress/qq-ingress.cjs";
import { createQqSampler } from "./setup/probe.mjs";
import { createQqHostPhases } from "../../qq-host-phases.mjs";
import { T, uuid, frames } from "./relay/tests/fixtures.mjs";
const group = "ce".repeat(16), runId="ROBOT-synthetic/alpha.1=", sessionKey="agent:main:qqbot:group:"+group;
const sid=uuid(9), tid=uuid(10), turn=uuid(11), fakePrivate="Only for synthetic testing.";
async function simulate({update=()=>{},adjust=()=>{},scenario="",thread=tid,limit=60000,includeAuth=true,ingressDelay=2,offset=0}={}){
 let ms=0,skew=0,live=includeAuth;
 const lines=[], a=new AbortController(), b=new AbortController();
 const s=Object.freeze({kind:"external-user-text",channel:"qqbot",accountId:"default",groupId:group,sessionKey,fresh:true,messageId:runId,runId,generation:"genDemo",threadId:thread,signal:a.signal,thinking:"off"});
 const d=Object.freeze({source:s,kind:"turn",protocol:"websocket",runId,accountId:"default",sessionKey,generation:s.generation,threadId:thread,turnId:turn,model:"gpt-6-luna",signal:b.signal});
 const now=()=>ms,wall=()=>T+Math.floor(ms)+skew;
 const writeLine=MESSAGE=>lines.push({_UID:"42",_PID:"109",_BOOT_ID:"a".repeat(32),_SYSTEMD_INVOCATION_ID:"b".repeat(32),_SYSTEMD_USER_UNIT:"openclaw-gateway.service",__REALTIME_TIMESTAMP:String((wall()+offset)*1000+500),MESSAGE});
 const options={allowedGroups:[group],expiresAt:T+limit,limit:4,now,wall,isCurrent:(source,dispatch)=>{if(!dispatch)ms+=ingressDelay;return live&&source===s&&(!dispatch||dispatch===d)},writeLine};
 const i=createQqIngress(options), r=createQqFirst120(options);
 const q=runInNewContext("("+createQqSampler.toString()+")()",{console:{info:writeLine},Date:{now:wall},performance:{now},process:{getBuiltinModule:process.getBuiltinModule,env:{HOSINO_QQ_SETUP:JSON.stringify({agentId:"main",accountId:"default",groups:[group],limit:4,until:T+limit})}}});
 i.received(s);
 const rq=Object.freeze({runId,run:{},profilerEnabled:true,body:fakePrivate});
 const cx=Object.freeze({sessionKey,runId,trigger:"user",messageProvider:"qqbot",chatType:"group",agentId:"main",agentAccountId:"default"});
 ms=12;
 const stage=q?.(rq,cx,false);
 ms=12.1235;stage?.(1);ms=65.123;stage?.(2);ms=67;stage?.(3);ms=70;stage?.(4);
 ms=110;
 const tools=q?.(rq,cx,true);
 ms=115;tools?.(1);ms=117;tools?.(2);ms=119;tools?.(3);ms=629;tools?.(4);ms=635;tools?.(5);
 const suffix=tools?.("suffix");
 if(suffix)writeLine("codex app-server dynamic tool build timings runId="+runId+" sessionId="+sid+" phase=registered-tools totalMs=530 stages=codex-filtering:525ms@530ms"+suffix);
 ms=910;r.prepared(s,d,{received:900,prepareStart:905});r.mark(d,"uploadWait");
 ms=915;r.mark(d,"uploadReady");ms=920;r.mark(d,"send",{bytes:4321,compressedRequested:false});
 if(scenario==="stop"){r.stop();i.stop()}
 if(scenario==="cancel"){r.cancel(d);i.cancel(s)}
 if(scenario==="abort"){a.abort();i.cancel(s)}
 if(scenario==="revoke")live=false;
 const stream=frames(fakePrivate);update(stream);
 const frozen=JSON.stringify(stream);
 if (scenario==="skew")skew=32;
 for(const [t,e] of stream){ms=900+t;r.event(d,e)}
 if(scenario==="skew")skew=0;
 ms=960;i.firstPartial(s,d,false);
 ms=970;r.mark(d,"delivered");ms=975;r.mark(d,"sent");
 ms=1000;i.firstPartial(s,d,true);ms=1050;i.firstPartial(s,d,true);
 assert.equal(JSON.stringify(stream),frozen);
 const mirrorIdentity=turn+":assistant";
 const events=["started","finished"].map((action,n)=>({kind:"agent_run",agentId:"main",sessionId:sid,sessionKey,runId,action:"agent.run."+action,status:n?"succeeded":"started",occurredAt:T+(n?1200:100)}));
 const input={session:{key:sessionKey,sessionId:sid},sessionKey,rawSessionId:sid,route:{scope:"group",accountId:"default",targetId:group},inbound:runId,trigger:{role:"user",timestamp:T,content:fakePrivate,__openclaw:{runId,transport:{channel:"qqbot",accountId:"default",messageId:runId}}},selected:{role:"assistant",model:d.model,content:fakePrivate,timestamp:T+1100,__openclaw:{runId,mirrorOrigin:"codex-app-server",mirrorIdentity,idempotencyKey:"codex-app-server:"+thread+":"+mirrorIdentity}}};
 adjust({input,events,lines});
 const h=createQqHostPhases({uid:42,gatewayUrl:"ws://127.0.0.1",audit:async()=>({events}),readJournal:async()=>lines.map(l=>JSON.stringify(l)).reverse().join("\n")});
 const value=await h(input);
 for(const id of [sid,s.generation,group,runId,s.threadId,turn,fakePrivate,sessionKey]) assert(!JSON.stringify(value).includes(id));
 for(const l of lines){
   assert(!l.MESSAGE.includes(fakePrivate));assert(!l.MESSAGE.includes(group));
   if(l.MESSAGE.startsWith("[qq-"))for(const v of [runId,sid,turn,s.threadId])assert(!l.MESSAGE.includes(v));
 }
 return {value,lines};
}
test("combined synthetic timeline 5 journal lines including true setup, build, ingress, first-partial and relay payloads",async()=>{
 const {value:r,lines}=await simulate();
 assert.equal(lines.length,5);assert.equal(r.state,"matched");
 assert.equal(r.beforeAgentMs,100);assert.equal(r.firstTextMs,1000);assert.equal(r.agentToFirstTextMs,900);
 assert.equal(r.setup.ms,58);assert.equal(r.setup.visionMs,3);
 assert.deepEqual(r.builds,[{phase:"registered-tools",ms:530,schemaMs:5,profileMs:2,shellMs:518,aliasCalled:true,aliasMs:510}]);
 assert.equal(r.relay.state,"matched");assert.equal(r.relay.agentToRelayMs,800);assert.equal(r.relay.relayToTextMs,35.123);
 assert.equal(r.relay.firstEventToTextMs,12.123);assert.equal(r.relay.textToQqPartialMs,64.877);assert.equal(r.relay.sendCallbackMs,55);
 assert.equal(r.relay.agentToTextMs+r.relay.textToQqPartialMs,r.agentToFirstTextMs);
 assert.equal(r.relay.metrics.engineIapiTtftMs,0);assert.equal(r.relay.metrics.engineServiceTtftMs,null);
});
test("expiry and permission rejection produce no inferred timings",async()=>{
 for(const scenario of ["cancel","stop","abort","revoke"]){
  const {value:r}=await simulate({scenario});
  assert.equal(r.state,"matched");assert.equal(r.firstTextMs,null);assert.equal(r.relay.state,"missing");
 }
 for(const limit of [920,940,950,970,975]){
  const {value:r}=await simulate({limit});assert.equal(r.relay.state,"missing");assert.equal(r.firstTextMs,null);
 }
 const {value:atLimit}=await simulate({limit:1000});assert.equal(atLimit.relay.state,"matched");assert.equal(atLimit.firstTextMs,null);
 assert.equal((await simulate({includeAuth:false})).value.state,"missing");
});
test("malformed upstream stream or failure cannot yield first upstream text",async()=>{
 for(const update of [
  z=>z[11][1].response.error={code:"failure"},
  z=>z[7][1].type="response.failed",
  z=>z[9][1].error={message:"simulated"},
  z=>z[7][1].response_id="other",
  z=>z[10][1].item.status="failed",
  z=>z[11][1].response.status="failed",
  z=>z.splice(8,0,[37.9,{type:"error",message:"simulated"}]),
 ])assert.equal((await simulate({update})).value.relay.state,"missing");
 for(const update of [z=>z.splice(6,1),z=>z.splice(5,3),z=>z[6][1].delta="something else"]){
  const r=(await simulate({update})).value;
  assert.equal(r.relay.state,"partial");assert.equal(r.relay.relayToTextMs,null);assert.equal(r.relay.agentToTextMs,null);
 }
});
test("mixed process, incomplete audits, delayed receipt writer, crossed cutoff",async()=>{
 const reports=async adjust=>(await simulate({adjust})).value;
 assert.equal((await reports(({lines})=>lines[4]._PID="200")).state,"ambiguous");
 assert.equal((await reports(({lines})=>lines[3]._PID="200")).relay.state,"unverified");
 assert.equal((await reports(({events})=>events[1].status="failed")).state,"unverified");
 assert.equal((await reports(({lines})=>lines.push(lines[2]))).buildsInvalid,true);
 assert.equal((await simulate({ingressDelay:50})).value.state,"matched");assert.equal((await simulate({ingressDelay:51})).value.state,"missing");
 assert.equal((await simulate({limit:70})).value.setup,null);assert.equal((await simulate({limit:71})).value.setup.ms,58);
});
test("unsupported thread id never produces a relay sample",async()=>{
 const {value:r,lines}=await simulate({thread:"unsupported-thread"});
 assert.equal(r.relay?.state??"missing","missing");
 assert.equal(lines.some(l=>l.MESSAGE.startsWith("[qq-first120]")),false);
});

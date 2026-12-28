import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {createHistoryWindow} from "../history-window.mjs";
import {createQqWhy} from "../qq-why.mjs";
import {canShowQqWhy,showQqWhy} from "../public/qq-why.js";

// Use the deployed history projection and decision reader. No gateway, API,
// browser profile, log files or real accounts are accessed by this fixture.
const at = Date.UTC(2026,0,1,17,23,56);
const group = "a".repeat(32), key = "agent:main:qqbot:group:"+group;
const sessionId = "00000000-0000-4000-8000-000000000001";
const runId = "ROBOTSyntheticInbound";
const transport = {channel:"qqbot",accountId:"default",to:"qqbot:group:"+group,messageId:runId};
const session = {key,sessionId,channel:"qqbot",accountId:"default",deliveryContext:transport,chatType:"group"};
const audit = async () => ({events:["started","finished"].map((name,i)=>({
  kind:"agent_run",agentId:"main",sessionKey:key,sessionId,runId,
  action:"agent.run."+name,status:i?"succeeded":"started",occurredAt:at+(i?1500:100)
}))});
const marker = (phase,n,pid="734") => JSON.stringify({
  _UID:"101",_PID:pid,_SYSTEMD_USER_UNIT:"openclaw-gateway.service",_BOOT_ID:"c".repeat(32),
  _SYSTEMD_INVOCATION_ID:"d".repeat(32),__REALTIME_TIMESTAMP:String((at+n)*1000),
  MESSAGE:`[qqbot] [default] [qq-latency] id=${runId} group=${group.slice(0,6)} phase=${phase} elapsedMs=${n}`
});
function source(opts={}) {
  const hist = createHistoryWindow({senderOf:()=>null,redactText:x=>x,redact:x=>x,
    messageUsage:()=>null,isResBlock:()=>false,isToolBlock:()=>false});
  const raw={sessionKey:key,sessionId,messages:[
    {role:"user",content:"synthetic-inbound-text",timestamp:at,__openclaw:{id:opts.id??"synthetic-inbound",runId,
      senderId:"b".repeat(32),transport:{...transport,...opts.change}}},
    {role:"assistant",content:opts.silent?"NO_REPLY":"synthetic-reply-text",timestamp:at+1200,
      __openclaw:{id:"synthetic-reply",runId}}
  ]};
  if(opts.noRun) delete raw.messages[0].__openclaw.runId;
  const visible=hist.project(raw,{sid:"synthetic",key,sessionId,limit:80}).expose(rows=>rows);
  return {visible,raw};
}

test("the history projection suppresses other account, channel and missing QQ metadata",()=>{
  for (const change of [{channel:"not-qq"},{accountId:"other"},{messageId:null}]){
    const {visible}=source({change});
    assert.equal(visible[0].qqInbound,false);
    assert.equal(canShowQqWhy(key,visible[0]),false);
  }
});

for(const variant of [
  {name:"confirmed",label:/QQ 已确认发送/,expected:"confirmed",id:1,events:[marker("received",0),marker("first-partial",950),marker("qq-send-ok",1700)]},
  {name:"silent",label:/本轮选择了静默/,expected:"silent",silent:true,events:[marker("received",0)]},
  {name:"source alone needs matching audit and journal",label:/本轮选择了静默/,expected:"silent",silent:true,noRun:true,events:[marker("received",0)]},
  {name:"no source run and no ingress marker",label:/暂时无法判断/,expected:"unknown",silent:true,noRun:true,events:[]},
  {name:"missing ACK",label:/主任务已完成/,expected:"completed",events:[]},
  {name:"mixed processes",label:/记录有冲突/,expected:"conflict",events:[marker("received",0),marker("qq-send-ok",1700,"735")]}
]) test("projected incoming row to audited decision sheet · "+variant.name, async()=>{
  const {visible,raw}=source(variant);
  assert.equal(visible[0].qqInbound,true);
  assert.equal(canShowQqWhy(key,visible[0]),true);
  assert.equal(canShowQqWhy(key,visible[1]),false);
  const why=createQqWhy({audit,uid:101,gatewayUrl:"ws://127.0.0.1",now:()=>at+8000,
    readJournal:async()=>variant.events.join("\n")});
  const {document}=parseHTML('<html><body><div data-sheet="qq-why"><section></section></div></body></html>');
  const panel=document.querySelector("section");
  const calls=[];
  const rawReq=async (method,path)=>{
    const u=new URL(path,"https://unit.invalid");
    const p=u.searchParams;
    const d=await why({sessionKey:p.get("key"),messageId:p.get("id"),at:p.get("at"),raw,session,sid:"synthetic"});
    calls.push({method,route:u.pathname,id:p.get("id"),outcome:d.outcome});
    return d;
  };
  showQqWhy({sheet:(_,handler)=>handler(panel,()=>panel.remove()),rawReq,key,m:visible[0]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[{method:"GET",route:"/api/qq/why",id:String(visible[0].id),outcome:variant.expected}]);
  assert.match(panel.querySelector(".qw-summary strong").textContent,variant.label);
  assert.doesNotMatch(panel.innerHTML,/ROBOT|synthetic|agent:main:|00000000-/);
  if (variant.name==="confirmed") {
    assert.match(panel.textContent,/收件后 950 毫秒/);
    assert.match(panel.textContent,/收件后 1\.7 秒 确认/);
  }
  if(variant.name==="missing ACK"){
    assert.match(panel.textContent,/未核实/);
    assert.doesNotMatch(panel.textContent,/没有尝试发送|选择了静默/);
  }
});

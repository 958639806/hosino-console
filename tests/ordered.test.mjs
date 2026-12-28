import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {renderReplyTrace,showReplyTrace} from "../public/reply-trace.js";

const T=Date.UTC(2026,0,5,1,0,0);
const example={
  schema:1,status:"ok",scope:"turn",at:T+5060,intervalMs:5060,logStatus:"ready",
  model:"demo",provider:"example",
  phases:{receivedAt:T,queueMs:1,preflightMs:.73,firstTextMs:4237,firstTokenMs:null,modelMs:null,ttsMs:null},
  hostTiming:{version:1,state:"matched",receivedAt:T,firstTextMs:4237,beforeAgentMs:1184,agentToFirstTextMs:3053,
    relay:{state:"missing"},handoff:{ms:1542,contextMs:1249,historyReadMs:1138,connectionMs:48,runtimeMs:44,
      toolsMs:59,promptMs:60,runtimeStartMs:82,readyToQqPartialMs:1511}},
  delivery:{scope:"turn",status:"receipt",at:T+6012,afterMs:6012},
  usage:{input:804,output:93,cacheRead:12000,cacheWrite:0,totalTokens:12897},
  billing:"unknown",estimate:{usd:.00089,upperUsd:.00089,priceDate:"2026-03-12"},
  tools:{count:0,timed:0,failed:0,ms:null,voice:false}
};
const view=(other={})=>parseHTML("<html><body>"+renderReplyTrace({...example,...other})+"</body></html>").document;
const send=patch=>view({delivery:{...example.delivery,...patch}});
const host=patch=>view({hostTiming:{...example.hostTiming,...patch}});
const fields=patch=>view({phases:{...example.phases,...patch}});
const row=(doc,key)=>[...doc.querySelectorAll(".rt-stage")].find(n=>n.firstElementChild.textContent===key);
const value=(doc,key)=>row(doc,key)?.querySelector("b")?.textContent;
const wait=d=>d.querySelector(".rt-confirm-wait")?.textContent;
const current=t=>T+t;
const record=d=>d.querySelector(".rt-usage")?.textContent;
const msg=(d,k)=>row(d,k)?.querySelector("small")?.textContent;
const norm=s=>s.replace(/\s+/g," ").trim();

test("unaltered stages, all visible; one pre-existing handoff summary; ordered reasons outside details",()=>{
  const d=view();
  assert.deepEqual([...d.querySelectorAll(".rt-list > li")].map(n=>n.querySelector(".rt-host-title b,span").textContent),[
    "收到 QQ 消息","预检排队","首段文字前","模型首 token","首段文字","模型用时","工具调用","语音合成","QQ 发送"
  ]);
  assert.equal(d.querySelectorAll("details").length,1);
  assert.equal(d.querySelector('details > summary[tabindex="0"]').parentElement.dataset.rtPart,"handoff");
  assert.equal(d.querySelector("details").hasAttribute("open"),true);
  assert.equal(d.querySelector('[hidden],.rt-journey,.rt-fold,button,a,input'),null);
  assert.deepEqual([...d.querySelectorAll('.rt-reason strong')].map(x=>x.textContent),["同群等待","启动前准备"]);
  for(const n of d.querySelectorAll(".rt-reason,.rt-stage,.rt-unmeasured")) assert.equal(n.closest("details"),null);
  assert.equal(value(d,"预检排队"),"0.73 毫秒");
  assert.equal(value(d,"首段文字"),"4.237 秒");
  assert.equal(value(d,"模型首 token"),"未知");
  assert.match(msg(d,"模型首 token"),/无法从首段文字推算/);
  assert.equal(value(d,"模型用时"),"未记录");
  assert.match(msg(d,"模型用时"),/缺少模型单次耗时/);
  assert.equal(value(d,"工具调用"),"本段历史未见调用");
  assert.equal(value(d,"语音合成"),"未记录");
  assert.match(msg(d,"语音合成"),/无法判断/);
  assert.equal(wait(d),"首段后又等 1.775 秒 到平台确认。");
  assert.match(msg(d,"QQ 发送"),/收到消息后 6.012 秒/);
  assert.equal(value(d,"QQ 发送"),"本轮首次发送已确认");
  assert.match(norm(d.body.textContent),/1\.184 秒.*3\.053 秒.*1\.542 秒.*1\.138 秒/);
  assert.match(record(d),/12,897 token/);
  assert.doesNotMatch(d.body.textContent,/网络耗时|已到期|次数用完|未调用工具|未合成语音|本轮未采到同群等待、/);
});

test("reason conditions are scoped, visible, and distinguish negative evidence from no samples",()=>{
  const d=host({handoff:null});
  const reasons=[...d.querySelectorAll(".rt-unmeasured small,.rt-reason span")].map(n=>n.textContent);
  assert.equal(reasons.length,6);
  assert.match(reasons[0],/限量采样.*没有匹配.*首字/);
  assert.match(reasons[1],/限量采样/);
  assert.match(reasons[2],/构建较慢/);
  assert.match(reasons[3],/250 毫秒/);
  assert.match(reasons[4],/22 项.*限量采样/);
  assert.match(reasons[5],/准备较慢/);
  const invalid=host({handoff:null,setupInvalid:true,buildsInvalid:true,mailboxInvalid:true,relay:{state:"unverified"}});
  const text=invalid.querySelector(".rt-host").textContent;
  assert.match(text,/中继记录.*无法与本轮核对/);
  assert.match(text,/准备记录有缺项或冲突/);
  assert.match(text,/构建记录缺项或相互冲突/);
  assert.match(text,/同群等待记录不完整或有冲突/);
  assert.doesNotMatch(text,/250 毫秒/);
});
test("confirmed zero values are not missing or conflated with no tool",()=>{
  const d=view({tools:{count:1,timed:1,failed:0,ms:0,voice:true},
    phases:{...example.phases,firstTokenMs:0,modelMs:0,queueMs:0,preflightMs:0,ttsMs:0}});
  for(const key of ["模型首 token","模型用时","预检排队","语音合成"]) assert.equal(value(d,key),"0 毫秒");
  assert.equal(value(d,"工具调用"),"1 次 · 约 0 毫秒");
  assert.match(msg(d,"工具调用"),/1\/1 次/);
  assert.doesNotMatch(d.body.textContent,/未见调用|缺少模型|无法判断是否/);
});
test("no tool context, zero calls and a measured voice tool have different messages",()=>{
  for(const t of [null,{}, {count:0,timed:0,voice:true,failed:0,ms:null}]) {
    const d=view({tools:t});
    assert.notEqual(value(d,"工具调用"),"本段历史未见调用");
    assert.match(msg(d,"工具调用"),/缺少/);
  }
  const d=view({tools:{count:2,timed:0,failed:1,voice:true,ms:null}});
  assert.match(value(d,"工具调用"),/2 次 · 未计时/);
  assert.match(msg(d,"工具调用"),/成对.*1 次报错/);
  assert.match(msg(d,"语音合成"),/有语音工具记录，未单独记录/);
  assert.match(msg(view({scope:"message",tools:null}),"工具调用"),/无法唯一关联/);
});
test("independent platform evidence never becomes estimated API billing",()=>{
  const d=view({billing:"paid"});
  assert.match(record(d),/API 等价估值\$0\.00089/);
  assert.match(record(d),/实际扣费未知 · 无逐条账单/);
  assert.match(record(d),/内置 API 价表（2026-03-12）/);
  assert.match(record(view({estimate:null,usage:null})),/缺少可拆分/);
  assert.match(record(view({estimate:null,usage:{...example.usage,totalTokens:0}})),/不能确认免费|无法确认免费/);
  assert.match(record(view({estimate:null})),/没有可核对的模型单价/);
  assert.match(record(view({estimate:{...example.estimate,upperUsd:.001}})),/\$0\.00089 – \$0\.001/);
  assert.doesNotMatch(record(view({estimate:{usd:-5,upperUsd:Infinity}})),/\$-5|Infinity|NaN/);
});
test("direct receipt and estimated totals keep original note plus a separate inline wait",()=>{
  for(const scope of ["reply","turn"]){
    const bare=send({status:"receipt",scope});
    const est=send({status:"receipt",scope,afterMsSource:"journal"});
    assert.equal(value(bare,"QQ 发送"),scope==="reply"?"本条发送已确认":"本轮首次发送已确认");
    assert.equal(wait(bare),"首段后又等 1.775 秒 到平台确认。");
    assert.equal(wait(est),"首段后又等约 1.775 秒 到平台确认。");
    assert.match(msg(est,"QQ 发送"),/估算.*约 6.012 秒/);
  }
  const zero=send({at:current(4237),afterMs:4237});
  assert.equal(wait(zero),"首段后又等 0 毫秒 到平台确认。");
  const logged=send({status:"qq_send_log",firstSendMs:180});
  assert.match(msg(logged,"QQ 发送"),/首次成功发送用时 180 毫秒/);
  assert.equal(wait(logged),undefined);
  for(const r of [host({receivedAt:T+1}),host({receivedAt:T+140}),host({agentToFirstTextMs:3052}),
      host({version:2}),host({firstTextSource:"file-only"}),view({hostTiming:null}),send({status:"qq_send_log"})])
    assert.equal(wait(r),undefined);
});
test("invalid timing, origin, source or ordering retains the confirmation and suppresses only inferred wait",()=>{
  const cases=[view({scope:"message"}),view({scope:"mirror"}),view({logStatus:"missing"}),view({logStatus:"stale"}),
    view({logStatus:"unavailable"}),host({state:"ambiguous"}),host({receivedAt:T+151}),host({beforeAgentMs:5600}),host({firstTextMs:4236}),
    ...["conflict","unknown","no_qq_source","mirror","silent","other"].map(status=>send({status})),
    ...["x",null].map(scope=>send({scope})),send({scope:"reply",status:"qq_send_log"}),
    ...[undefined,null,-1,100,NaN,"5000",0.5,Infinity,86400001].map(afterMs=>send({afterMs})),
    ...[null,"4237",NaN,Infinity,86400001,8100].map(firstTextMs=>fields({firstTextMs})),
    fields({receivedAt:null}),send({at:current(8227)}),send({status:"qq_send_log",afterMsSource:"journal"}),send({afterMsSource:"unknown"}),
    send({status:"receipt",at:current(6013)}),send({status:"receipt",afterMsSource:"journal",afterMs:180001,at:current(180001)})];
  for(const d of cases)assert.equal(wait(d),undefined);
  assert.equal(value(send({afterMs:null}),"QQ 发送"),"本轮首次发送已确认");
  assert.match(msg(send({status:"silent"}),"QQ 发送"),/静默/);
  assert.match(msg(send({status:"conflict"}),"QQ 发送"),/无法判定/);
  assert.equal(record(view({scope:"mirror"})),undefined);
});
test("manual refresh retains an active summary only while it is still focused",async()=>{
  const {document}=parseHTML("<html><body><div></div></body></html>");
  const panel=document.querySelector("div");
  const promises=[];
  let active;
  Object.defineProperty(document,"activeElement",{get:()=>active,configurable:true});
  const proto=document.createElement("summary").constructor.prototype;
  const original=proto.focus;
  proto.focus=function(){active=this;};
  try{
    showReplyTrace({sheet:(markup,setup)=>{panel.innerHTML=markup;setup(panel,()=>{});},rawReq:()=>{const d=Promise.withResolvers();promises.push(d);return d.promise;},key:"test",m:{role:"assistant",id:"fixture",ts:T}});
    promises[0].resolve(example);await new Promise(r=>setImmediate(r));
    const retry=panel.querySelector("[data-rt-retry]");
    const first=panel.querySelector("summary");
    first.closest("details").removeAttribute("open");
    const job=retry.onclick(); first.focus();
    promises[1].resolve(example);await job;
    assert.notEqual(active,first);assert.equal(active,panel.querySelector('summary'));
    assert.equal(active.closest("details").hasAttribute("open"),false);
    const next=retry.onclick(); retry.focus();
    promises[2].resolve(example);await next;
    assert.equal(active,retry);
  } finally {proto.focus=original;}
});

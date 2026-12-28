import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {renderReplyTrace,showReplyTrace} from "../public/reply-trace.js";

// All identities, clocks and data are synthetic. No network or browser.
const t=Date.UTC(2026,0,1);
const result=(phases={},delivery={},logStatus="ready")=>({
  schema:1,status:"ok",scope:"turn",phases,delivery,logStatus,
  hostTiming:{version:1,state:"matched",receivedAt:t,setup:{ms:18}}
});
function stage(data,name){
  const {document}=parseHTML("<html><body>"+renderReplyTrace(data)+"</body></html>");
  const row=[...document.querySelectorAll("li.rt-stage")].find(n=>n.querySelector("span").textContent===name);
  return {value:row.querySelector("b").textContent,note:row.querySelector("small")?.textContent??""};
}
const wait=phases=>stage(result(phases),"预检排队").value;
const receipt={status:"receipt",scope:"reply",at:t+4321,afterMs:4321,afterMsSource:"journal"};
const delivery=(overrides={},receivedAt=t,status="ready")=>
  stage(result({receivedAt},{...receipt,...overrides},status),"QQ 发送");

test("SDK preflight uses measured milliseconds, including genuine zero and sub-millisecond waits",()=>{
  for (const [ms,expected] of [[0,"0 毫秒"],[.0004,"不到 0.001 毫秒"],[.001,"0.001 毫秒"],
    [.375,"0.375 毫秒"],[.735,"0.735 毫秒"],[1.241,"1.241 毫秒"],[5.3129,"5.313 毫秒"],
    [1200.5,"1200.5 毫秒"]]) {
    assert.equal(wait({preflightMs:ms,queueMs:Math.round(ms)}),expected);
    assert.equal(wait({preflightMs:ms}),expected);
  }
  assert.equal(wait({queueMs:0}),"0 毫秒");
  assert.equal(wait({queueMs:1234}),"1.234 秒");
});

test("conflicts and malformed timings cannot fall back to rounded values or become zeros",()=>{
  for (const preflightMs of [null,NaN,Infinity,-.01,86400001,"0.5",{},false])
    assert.equal(wait({preflightMs,queueMs:0}),"未知");
  for (const phases of [{preflightMs:.8,queueMs:0},{preflightMs:0,queueMs:1},
    {preflightMs:3,queueMs:"3"},{queueMs:2.25},{queueMs:-1},{}]) assert.equal(wait(phases),"未知");
});

test("journal-based receipt intervals state their origin and preserve scope even with stale file logs",()=>{
  for(const scope of ["reply","turn"]) for(const status of ["ready","partial","missing","stale"]){
    const d=delivery({scope},t,status);
    assert.equal(d.value,scope==="reply"?"本条发送已确认":"本轮首次发送已确认");
    assert.equal(d.note,"QQ 回执 · 01-01 08:00:04 · 按系统日志收件时刻估算，至回执共约 4.321 秒");
  }
  assert.match(delivery({at:t,afterMs:0}).note,/至回执共约 0 毫秒/);
});

test("journal intervals require a matching positive chronology and cannot be guessed from the endpoints",()=>{
  for(const [patch,received] of [[{afterMs:null},t],[{afterMs:4320},t],[{afterMs:"4321"},t],
    [{afterMs:0},t],[{at:t-1,afterMs:-1},t],[{at:t+86400001,afterMs:86400001},t],
    [{},null],[{},t+2],[{},t+.5],[{afterMsSource:"unsupported"},t],[{status:"qq_send_log"},t]]){
    const d=delivery(patch,received);
    assert.equal(d.value,"本条发送已确认");
    assert.doesNotMatch(d.note,/估算|收到消息后|unsupported/);
  }
  assert.equal(delivery({scope:"invalid"}).value,"未知");
  assert.equal(delivery({status:"conflict"}).value,"未知");
  assert.equal(delivery({at:null}).value,"未知");
});

test("file-backed receipt intervals and first successful SDK send have unchanged wording",()=>{
  const d=delivery({afterMsSource:undefined});
  assert.equal(d.note,"QQ 回执 · 01-01 08:00:04 · 收到消息后 4.321 秒");
  const sent=delivery({status:"qq_send_log",scope:"turn",firstSendMs:215,afterMsSource:undefined});
  assert.equal(sent.note,"发送成功日志 · 01-01 08:00:04 · 收到消息后 4.321 秒 · 首次成功发送用时 215 毫秒");
});

const nextTick=()=>new Promise(resolve=>setImmediate(resolve));
function mount(){
  const {document,Event}=parseHTML("<html><body></body></html>");
  const host=document.createElement("div"),panel=document.createElement("div");
  document.body.append(host);host.append(panel);
  const calls=[];
  const sheet=(markup,setup,name)=>{
    host.dataset.sheet=name;
    panel.innerHTML=markup;
    setup(panel,()=>host.remove());
  };
  const rawReq=(method,url)=>{
    const call={method,url,...Promise.withResolvers()};
    calls.push(call);
    return call.promise;
  };
  showReplyTrace({sheet,rawReq,key:"fixture&refresh=1",m:{role:"assistant",id:"reply?x=1",ts:t}});
  const suspend=()=>{host._authSuspended=true;host.dispatchEvent(new Event("hosino:auth-suspend"));};
  return {host,panel,calls,suspend,retry:panel.querySelector("[data-rt-retry]")};
}
const url="/api/chat/reply-trace?key=fixture%26refresh%3D1&id=reply%3Fx%3D1&at="+t;

test("only a manual reread requests one refresh, with unchanged GET identity and no duplicate in-flight requests",async()=>{
  const x=mount();
  assert.equal(x.calls[0].method,"GET");
  assert.equal(x.calls[0].url,url);
  await x.retry.onclick();assert.equal(x.calls.length,1);
  x.calls[0].resolve(result());await nextTick();
  for (let i=1;i<=3;i++){
    const pending=x.retry.onclick();
    assert.equal(x.calls[i].method,"GET");
    assert.equal(x.calls[i].url,url+"&refresh=1");
    await x.retry.onclick();assert.equal(x.calls.length,i+1);
    if (i===1) x.calls[i].reject(Error("synthetic error"));
    else x.calls[i].resolve(result({preflightMs:.243}));
    await pending;
  }
  assert.match(x.panel.textContent,/0\.243 毫秒/);
  assert.doesNotMatch(x.panel.textContent,/synthetic error/);
  x.panel.querySelector("[data-rt-close]").onclick();
  await x.retry.onclick();assert.equal(x.calls.length,4);
  const y=mount();
  assert.equal(y.calls[0].url,url); y.calls[0].resolve(result()); await nextTick();
});

test("auth suspension blocks refresh and rejects stale deliveries while retaining the fresh request's busy state",async()=>{
  const x=mount();
  x.suspend();
  await x.retry.onclick(); assert.equal(x.calls.length,1);
  assert.match(x.panel.textContent,/已重新登录/);
  x.host._authSuspended=false;
  const pending=x.retry.onclick();
  assert.equal(x.calls[1].url,url+"&refresh=1");
  x.calls[0].resolve(result({receivedAt:t},receipt));await nextTick();
  assert.equal(x.retry.disabled,true);
  assert.doesNotMatch(x.panel.textContent,/至回执共约/);
  x.calls[1].resolve(result({preflightMs:.125})); await pending;
  assert.match(x.panel.textContent,/0\.125 毫秒/);
  assert.equal(x.retry.disabled,false);
});

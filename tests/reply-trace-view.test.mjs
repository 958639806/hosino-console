import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {renderReplyTrace, showReplyTrace} from "../public/reply-trace.js";

const documentFor = (html="") => parseHTML("<!doctype html><html><body>"+html+"</body></html>").document;
const trace = (relay={}, host={}) => ({
  schema:1, status:"ok", scope:"turn", phases:{firstTextMs:1700},
  hostTiming:{
    version:1, state:"matched", firstTextMs:1700, beforeAgentMs:400, agentToFirstTextMs:1300,
    relay:{
      state:"matched", clock:"aligned", agentToRelayMs:200, relayToSendMs:50,
      sendToFirstEventMs:100, firstEventToTextMs:650, relayToTextMs:800,
      agentToTextMs:1000, textToQqPartialMs:300, relayToClientMs:1100,
      sendCallbackMs:121, metrics:{serviceMs:900, outsideEngineMs:0},
      ...relay
    },
    ...host
  }
});
const view = (...args) => documentFor(renderReplyTrace(trace(...args)));
const part = (root,id) => root.querySelector('[data-rt-part="'+id+'"]');
const values = list => [...list.querySelectorAll("dd")].map(node=>node.textContent);

test("only four legs lead to upstream text, excluding callbacks, QQ partial and vendor timings",()=>{
  const d=view(), first=part(d,"first");
  assert.equal(first.querySelector("summary b").textContent,"约 1 秒");
  assert.deepEqual(values(first.querySelector(".rt-leg")),["200 毫秒","50 毫秒","100 毫秒","650 毫秒"]);
  assert.deepEqual([...first.querySelectorAll(".rt-ribbon rect")].map(r=>Number(r.getAttribute("width"))),[20,5,10,65]);
  assert.match(first.querySelector(".rt-bottleneck").textContent,/首个事件后等待正文最久.*65%/);
  assert.match(first.textContent,/上游首字 → QQ 首段300 毫秒/);
  assert.match(part(d,"relay").textContent,/发送 → 本地回调121 毫秒/);
  assert.equal(d.querySelector(".rt-host-title span").textContent,"1.7 秒");
  assert.match(d.body.textContent,/模型首 token未知/);
  assert.match(d.body.textContent,/QQ 发送未知/);
  assert.deepEqual(values(part(d,"upstream")),["未记录","未记录","900 毫秒","0 毫秒"]);
  for (const metrics of [null,{}, {serviceMs:null,otherMs:42}]) assert.equal(part(view({metrics}),"upstream"),null);
});

test("partial sampling can prove a first event without proving a first character",()=>{
  const d=view({state:"partial",metrics:null});
  const first=part(d,"first");
  assert.match(first.textContent,/采样不完整/);
  assert.match(first.textContent,/开始发送 → 首个事件100 毫秒/);
  assert.match(first.textContent,/首个事件 → 上游首字未记录/);
  assert.doesNotMatch(first.textContent,/上游首字 → QQ 首段|最久/);
  assert.equal(first.querySelector(".rt-ribbon"),null);
  for (const state of ["missing","unverified"]) {
    const host=view({state}).querySelector(".rt-host");
    assert.equal(part(host,"first"),null);
    assert.equal(part(host,"relay"),null);
    assert.equal(part(host,"upstream"),null);
    assert.match(host.textContent,state==="missing"?/上游首字未采到/:/上游首字无法核对/);
  }
});

test("a missing leg, unknown clock or missing total never invents a percentage or a clock diagnosis",()=>{
  for (const relay of [{clock:"skew"},{agentToTextMs:null},{firstEventToTextMs:undefined}]) {
    const first=part(view(relay),"first");
    assert.equal(first.querySelector(".rt-ribbon,.rt-bottleneck"),null);
    if (relay.clock==="skew") assert.match(first.textContent,/时钟未对齐/);
    else assert.doesNotMatch(first.textContent,/时钟未对齐/);
    if (relay.clock || relay.agentToTextMs===null) {
      assert.match(first.textContent,/中继收件 → 上游首字800 毫秒/);
      assert.doesNotMatch(first.textContent,/上游首字 → QQ 首段/);
    }
  }
});

test("a file-only QQ partial stays in the main row without bridging independent host timings",()=>{
  for (const firstTextMs of [null,undefined]) {
    const data=trace({}, {firstTextSource:"file-only",firstTextMs,handoff:{ms:120,readyToQqPartialMs:1180}});
    data.logStatus="partial";
    const d=documentFor(renderReplyTrace(data));
    assert.equal(d.querySelector(".rt-host-title span").textContent,"首段仅见文件日志");
    assert.doesNotMatch(d.body.textContent,/首段时间未知|已单独核对系统日志|交接就绪 → QQ 首段/);
    assert.match(d.body.textContent,/首段文字1\.7 秒/);
    assert.deepEqual(values(d.querySelector(".rt-steps")),["400 毫秒","未记录"]);
    assert.equal(d.querySelector(".rt-split"),null);
    assert.equal(part(d,"first").querySelector("summary b").textContent,"约 1 秒");
    assert.match(part(d,"first").textContent,/上游首字 → QQ 首段未记录/);
  }
  const unknown=view({}, {firstTextMs:null,agentToFirstTextMs:null});
  assert.equal(unknown.querySelector(".rt-host-title span").textContent,"首段时间未知");
  const conflict=view({}, {state:"ambiguous",firstTextSource:"file-only",firstTextMs:null});
  assert.match(conflict.querySelector(".rt-host").textContent,/时间冲突/);
  assert.doesNotMatch(conflict.body.textContent,/首段仅见文件日志/);
});

test("only an explicit resume flag labels the native session as restored",()=>{
  for (const resumed of [true,false,undefined,null,"false"]) {
    const d=view({state:"missing"},{handoff:{ms:50,runtimeStartMs:40,threadMs:14,resumed}});
    const handoff=part(d,"handoff");
    assert.equal(handoff.hasAttribute("open"),true);
    const label=handoff.querySelector(".rt-child dt").textContent;
    assert.equal(label,resumed===true?"其中，恢复原生会话":"其中，原生会话处理");
  }
});

test("sheet tab stops include every disclosure and retries restore them by name, even across errors",async()=>{
  const d=documentFor();
  const sheet=(html,mount)=>{
    const panel=d.createElement("div");
    panel.innerHTML=html;
    d.body.append(panel);
    mount(panel,()=>panel.remove());
    return panel;
  };
  let calls=0;
  const rawReq=async () => {
    if (++calls===2) throw Error("do not render this");
    return trace({}, {setup:{ms:20},handoff:{ms:10},builds:[{phase:"runtime-tools",ms:8}]});
  };
  const p=showReplyTrace({sheet,rawReq,key:"demo",m:{role:"assistant",id:"demo"}});
  await new Promise(resolve=>setImmediate(resolve));
  const retry=p.querySelector("[data-rt-retry]");
  assert.equal(part(p,"first").hasAttribute("open"),true);
  assert.equal(part(p,"relay").hasAttribute("open"),false);
  part(p,"first").removeAttribute("open");
  part(p,"relay").setAttribute("open","");
  await retry.onclick();
  assert.match(p.textContent,/重试/);
  assert.doesNotMatch(p.textContent,/do not render this/);
  for (let i=0;i<2;i++) {
    await retry.onclick();
    assert.equal(part(p,"first").hasAttribute("open"),false);
    assert.equal(part(p,"relay").hasAttribute("open"),true);
    assert.equal(p.querySelectorAll(".rt-host").length,1);
    assert.equal(p.querySelectorAll("details").length,6);
    assert.equal(p.querySelectorAll('details > summary[tabindex="0"]').length,6);
    assert.equal(p.querySelectorAll(".rt-ribbon rect").length,4);
    assert.equal(p.querySelector("[data-reply-trace-body]").getAttribute("aria-busy"),"false");
    assert.equal(retry.disabled,false);
  }
});

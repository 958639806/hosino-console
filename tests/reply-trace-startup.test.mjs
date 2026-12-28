import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {renderReplyTrace,showReplyTrace} from "../public/reply-trace.js";

// Values and identities are synthetic. No gateway, network or filesystem fixtures.
const names=("sourceMs scopeMs workspaceMs mediaMs sessionMs modelMs directivesMs inlineMs "+
  "resolverTailMs rebindMs preparedMs runtimeScopeMs admissionMs skillsMs thinkingMs embeddedMs "+
  "accountMs runnerMs queuePromptMs routeMs imagesMs cronMs").split(" ");
const empty=()=>Object.fromEntries(names.map(key=>[key,0]));
function sample(fields={},gap=null) {
  const parts={...empty(),sourceMs:.125,workspaceMs:5.375,skillsMs:345,sessionMs:149.5,...fields};
  const sum=Object.values(parts).filter(x=>x!==null).reduce((a,b)=>a+b,0);
  return {ms:Math.round((sum+(gap??0))*1000)/1000,parts,unsegmentedMs:gap};
}
const trace=(overrides={},scope="turn")=>({
  schema:1,status:"ok",scope,phases:{queueMs:1,firstTextMs:6000},hostTiming:{
    version:1,state:"matched",beforeAgentMs:3000,agentToFirstTextMs:3000,firstTextMs:6000,
    mailbox:{waitMs:1400,heldMs:1397,otherMs:3},
    preclock:sample(),historyFast:{ms:21.375,cold:false,hot:true},
    setup:{ms:40,moduleMs:5,catalogMs:7,policyMs:13,visionMs:15},
    handoff:{ms:1240,contextMs:67,historyReadMs:43,runtimeStartMs:150,threadMs:100,resumed:true},
    relay:{state:"matched",clock:"aligned",agentToRelayMs:1450,relayToSendMs:50,sendToFirstEventMs:350,
      firstEventToTextMs:650,relayToTextMs:1050,agentToTextMs:2500,textToQqPartialMs:500},
    ...overrides
  }
});
const dom=(html="")=>parseHTML("<!doctype html><html><body>"+html+"</body></html>").document;
const view=(overrides,scope)=>dom(renderReplyTrace(trace(overrides,scope)));
const part=(root,key)=>root.querySelector('[data-rt-part="'+key+'"]');
const duration=(root,key)=>root.querySelector('[data-rt-ms="'+key+'"] dd').textContent;
const total=node=>node.querySelector("summary > b").textContent;
const values=node=>[...node.querySelectorAll("dd")].map(el=>el.textContent);

test("same-group wait keeps preflight separate, including the unavoidable rounding tolerance",()=>{
  const d=view(), box=part(d,"mailbox");
  assert.equal(total(box),"1.4 秒");
  assert.equal(duration(box,"heldMs"),"1.397 秒");
  assert.equal(duration(box,"otherMs"),"3 毫秒");
  assert.match(box.querySelector("summary").textContent,/上一轮占用 1\.397 秒/);
  assert.equal(box.hasAttribute("open"),false);
  assert.match(d.body.textContent,/预检排队1 毫秒/);
  assert.deepEqual(values(d.querySelector(".rt-steps")),["3 秒","3 秒"]);
  assert.equal(d.querySelector(".rt-host-title span").textContent,"6 秒");
  assert.equal(d.querySelector(".rt-split rect").getAttribute("width"),"50");
  assert.match(d.body.textContent,/重叠.*不重复加/);
  for (const otherMs of [2,4]) assert.ok(part(view({mailbox:{waitMs:1400,heldMs:1397,otherMs}}),"mailbox"));
  const none=part(view({mailbox:{waitMs:400,heldMs:0,otherMs:400}}),"mailbox");
  assert.equal(duration(none,"heldMs"),"0 毫秒");
  assert.equal(none.querySelector(".rt-insight"),null);
});

test("all 22 intervals keep source order, user labels, real zero, fractional durations and relative widths",()=>{
  const card=part(view(),"preclock"), rows=[...card.querySelectorAll("[data-rt-ms]")];
  assert.equal(total(card),"500 毫秒");
  assert.deepEqual(rows.map(node=>node.dataset.rtMs),names);
  assert.equal(new Set(rows.map(node=>node.querySelector("dt").textContent)).size,22);
  for (const row of rows) {
    assert.match(row.querySelector("dt").textContent,/^\p{Script=Han}+$/u);
    assert.equal(row.querySelector("svg").getAttribute("aria-hidden"),"true");
  }
  assert.equal(duration(card,"sourceMs"),"0.125 毫秒");
  assert.equal(duration(card,"cronMs"),"0 毫秒");
  assert.equal(card.querySelector(".rt-longest").dataset.rtMs,"skillsMs");
  assert.match(card.querySelector("summary").textContent,/准备技能快照最久 · 345 毫秒/);
  assert.equal(Number(card.querySelector(".rt-longest rect").getAttribute("width")),69);
  assert.equal(card.hasAttribute("open"),false);
  assert.equal(card.querySelector(".rt-boundary"),null);
});

test("each interval can lead, but tied or empty data never selects a fake winner",()=>{
  for (const key of names) {
    const card=part(view({preclock:sample({[key]:510})}),"preclock");
    assert.equal(card.querySelector(".rt-longest")?.dataset.rtMs,key);
    assert.match(card.querySelector(".rt-insight").textContent,/510 毫秒/);
  }
  for (const fields of [empty(),{sessionMs:345},{sessionMs:1300.1,skillsMs:1300.2}]) {
    const card=part(view({preclock:sample(fields)}),"preclock");
    assert.equal(card.querySelector(".rt-insight,.rt-longest"),null);
  }
});

test("missing runtime scope never borrows the residual or becomes zero",()=>{
  for (const gap of [0,25.25,700]) {
    const card=part(view({preclock:sample({runtimeScopeMs:null},gap)}),"preclock");
    assert.equal(card.querySelectorAll("[data-rt-ms]").length,22);
    assert.equal(duration(card,"runtimeScopeMs"),"未记录");
    assert.equal(card.querySelector('[data-rt-ms="runtimeScopeMs"] svg'),null);
    assert.match(card.querySelector(".rt-insight").textContent,/已记录项中/);
    if (gap) assert.equal(card.querySelector(".rt-boundary dd").textContent,gap+" 毫秒");
    else assert.equal(card.querySelector(".rt-boundary"),null);
  }
});

test("the historical preparation sample cannot substitute actual native history read or four setup legs",()=>{
  const d=view();
  assert.deepEqual(values(part(d,"history-fast")),["未采用","采用"]);
  assert.equal(total(part(d,"history-fast")),"21.375 毫秒");
  assert.equal(total(part(d,"handoff")),"1.24 秒");
  assert.match(part(d,"handoff").textContent,/首次读取历史43 毫秒/);
  assert.match(part(d,"handoff").textContent,/恢复原生会话100 毫秒/);
  assert.deepEqual(values(part(d,"setup")),["5 毫秒","7 毫秒","13 毫秒","15 毫秒"]);
  assert.deepEqual(values(part(d,"first").querySelector(".rt-leg")),["1.45 秒","50 毫秒","350 毫秒","650 毫秒"]);
  const withoutHistory=view({handoff:{ms:1240,contextMs:67}});
  assert.doesNotMatch(part(withoutHistory,"handoff").textContent,/首次读取历史/);
  assert.deepEqual(values(part(view({historyFast:{ms:0,cold:true,hot:false}}),"history-fast")),["采用","未采用"]);
});

test("missing samples have their own reasons in original order and conflicts stay isolated",()=>{
  const missing=view({mailbox:null,preclock:undefined,historyFast:null,handoff:undefined});
  const gaps=[...missing.querySelectorAll(".rt-host .rt-reason")];
  assert.deepEqual(gaps.map(row=>row.querySelector("strong").textContent),["同群等待","启动前准备","原生请求交接准备"]);
  assert.match(gaps[0].querySelector("span").textContent,/250 毫秒.*未采到/);
  assert.match(gaps[1].querySelector("span").textContent,/22 项.*限量采样.*未匹配/);
  assert.match(gaps[2].querySelector("span").textContent,/准备较慢.*未见慢日志/);
  assert.equal(gaps.some(row=>row.closest("details,[hidden]")!=null),false);
  assert.equal(missing.querySelector(".rt-conflict"),null);
  assert.equal(missing.querySelectorAll(".rt-unmeasured").length,1);
  for (const [key,id,label] of [
    ["mailbox","mailbox","同群等待"],["preclock","preclock","启动前准备"],
    ["handoff","handoff","原生请求交接准备"],["historyFast","history-fast","历史准备"]
  ]) {
    for (const invalid of [{[key+"Invalid"]:true},{[key]:null,[key+"Invalid"]:true}]) {
      const d=view(invalid);
      assert.equal(part(d,id),null);
      assert.ok(d.querySelector(".rt-conflict").textContent.includes(label));
      assert.match(d.querySelector(".rt-conflict").textContent,/无法核对/);
      for (const other of ["first","mailbox","preclock","handoff","history-fast"]) if(other!==id) assert.ok(part(d,other));
    }
  }
});

test("bad sums, negative values, missing fields and opaque metadata never render as observed intervals",()=>{
  const bad="<em>DROP_ME</em>", unknown=sample();delete unknown.parts.cronMs;
  for (const preclock of [
    unknown,sample({sourceMs:null}),sample({sourceMs:-1}),sample({sourceMs:bad}),
    {...sample(),ms:500.017},{...sample(),ms:499.983},{...sample(),ms:NaN},
    {...sample(),ms:Infinity},{...sample(),unsegmentedMs:7},sample({sessionMs:120001}),
    {...sample({runtimeScopeMs:null},17),unsegmentedMs:24}
  ]) {
    const d=view({preclock});
    assert.equal(part(d,"preclock"),null);
    assert.match(d.querySelector(".rt-conflict").textContent,/启动前准备/);
    assert.ok(part(d,"first")); assert.ok(part(d,"mailbox"));
    assert.doesNotMatch(d.body.innerHTML,/DROP_ME|Infinity|NaN/);
  }
  for(const ms of [499.984,500.016]) assert.ok(part(view({preclock:{...sample(),ms}}),"preclock"));
  for(const mailbox of [{waitMs:600,heldMs:500,otherMs:102},{waitMs:400,heldMs:null,otherMs:400},
    {waitMs:400,heldMs:401,otherMs:0},{waitMs:400,heldMs:bad,otherMs:400}]) {
    assert.equal(part(view({mailbox}),"mailbox"),null);
  }
  const privateFields=view({preclock:sample({[bad]:0}),historyFast:{ms:9,cold:true,hot:true},comment:bad});
  assert.equal(part(privateFields,"history-fast"),null);
  assert.doesNotMatch(privateFields.body.innerHTML,/DROP_ME/);
});

test("no detail is injected into unrelated messages, mirror records, unverified turns or unsupported versions",()=>{
  for (const d of [view({},"mirror"),view({},"message"),view({state:"ambiguous"}),view({version:2}),
    dom(renderReplyTrace({status:"ok",schema:1,scope:"turn",phases:{queueMs:1}}))]) {
    assert.equal(d.querySelector("[data-rt-ms]"),null);
    assert.doesNotMatch(d.body.textContent,/同群等待|启动前准备|历史准备|原生请求交接准备/);
  }
});

test("all detail headings remain keyboard reachable, retries preserve expanded sections and stale auth responses are dropped",async()=>{
  const d=dom(), shell=d.createElement("div"); shell.setAttribute("data-sheet","reply-trace"); d.body.append(shell);
  const sheet=(html,mount)=>{
    const panel=d.createElement("div"); panel.innerHTML=html; shell.append(panel);
    mount(panel,()=>panel.remove()); return panel;
  };
  let pending, calls=0;
  const rawReq=async()=>{
    if (++calls===2) throw new Error("DROP_ME");
    if (calls===4) return new Promise(resolve=>{pending=resolve;});
    return trace();
  };
  const panel=showReplyTrace({sheet,rawReq,key:"synthetic",m:{role:"assistant",id:"example"}});
  await new Promise(resolve=>setImmediate(resolve));
  const retry=panel.querySelector("[data-rt-retry]");
  const keys=["preclock","mailbox","handoff","history-fast"];
  for (const key of keys) {
    const section=part(panel,key);
    assert.ok(section.querySelector('summary[tabindex="0"]'));
    section.setAttribute("open","");
  }
  await retry.onclick();
  assert.match(panel.textContent,/重试/); assert.doesNotMatch(panel.textContent,/DROP_ME/);
  await retry.onclick();
  for (const key of keys) assert.ok(part(panel,key).hasAttribute("open"));
  const flight=retry.onclick();
  shell._authSuspended=true;
  shell.dispatchEvent(new d.defaultView.Event("hosino:auth-suspend"));
  assert.equal(panel.querySelector("[data-rt-ms]"),null);
  await retry.onclick(); assert.equal(calls,4);
  shell._authSuspended=false;
  await retry.onclick();
  for (const key of keys) assert.equal(part(panel,key).hasAttribute("open"),false);
  pending(trace({mailbox:{waitMs:999,heldMs:999,otherMs:0}})); await flight;
  assert.equal(total(part(panel,"mailbox")),"1.4 秒");
  assert.equal(panel.querySelector("[data-reply-trace-body]").getAttribute("aria-busy"),"false");
  assert.equal(retry.disabled,false);
});

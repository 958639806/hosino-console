import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { parseHTML } from "linkedom";
import { mountConversationLab } from "../public/conversation-lab.js";

const endpoint = "/api/fun/conversation-lab";
const group = "A".repeat(32), other = "B".repeat(32);
const keys = ["recall","selective","interrupt","emotion","relationship","nook","style","closing"];
function sample() {
  return {
    revision: 3, settings:{
      enabled:false, private:false, groups:[group],
      features:Object.fromEntries(keys.map(k=>[k,{enabled:true,probability:70,cooldownMin:5}])),
      emotionMinutes:30, closingMinutes:15, interruptMs:650,
    },
    groups:[{id:group,name:"茶话会 <img src=x>"},{id:other,name:"夜航"}],
    status:{installed:true,observedAt:null,humanlike:true,privateEnabled:false},
    recent:[{at:1797156480000, key:"recall",scope:"夜航",reason:"<iframe>又聊到游戏"}],
    people:[{id:"person-1",name:"小雨 <img src=x>",scope:"茶话会",at:1797156480000,relationship:"auto",inferred:"friend",optOut:false}],
  };
}
async function fixture(fail) {
  const { document,window }=parseHTML("<html><body><main></main></body></html>");
  const body=document.querySelector("main");
  const q=sel=>document.querySelector(sel);
  const calls=[],prompts=[],notices=[];
  let server=sample(),allow=true,hold;
  const request=async (method,path,payload)=>{
    calls.push({method,path,payload});
    if (hold) await hold;
    if (fail) throw fail;
    if (method==="GET") { assert.equal(path,endpoint);return structuredClone(server); }
    assert.equal(payload.confirm,true);
    if (payload.revision!==server.revision) throw Object.assign(new Error("conflict"),{status:409});
    if (path===endpoint+"/set") server.settings=structuredClone(payload.settings);
    else {
      assert.equal(path,endpoint+"/person");
      const person=server.people.find(p=>p.id===payload.id);
      if (payload.action==="reset") person.relationship="auto";
      else Object.assign(person,{relationship:payload.relationship,optOut:payload.optOut});
    }
    ++server.revision;
    return structuredClone(server);
  };
  const opts={request,toast:m=>notices.push(m),confirmDialog:async o=>{prompts.push(o);return allow;},
    sheet:(html,bind)=>{const el=document.createElement("aside");el.innerHTML=html;document.body.append(el);bind(el,()=>el.remove());}};
  const mount=()=>mountConversationLab(body,opts);
  await mount();
  return {q,body,server,calls,prompts,notices,mount,allow:v=>allow=v,block:v=>hold=v,fail:v=>fail=v,
    click:async sel=>{const b=q(sel);assert.ok(b,"missing "+sel);b.click();await settle();},
    input:(sel,value)=>{const b=q(sel);b.value=String(value);b.dispatchEvent(new window.Event("input",{bubbles:true}));}};
}

test("all eight local examples are read-only and installation is distinct from observed activity",async()=>{
  const {q,body,calls,click}=await fixture();
  assert.match(body.textContent,/已安装插件/);
  assert.match(body.textContent,/尚未收到事件/);
  assert.match(body.textContent,/私聊拟人未开/);
  assert.equal(q(".savebar").hidden,true);
  for (const key of keys) {
    await click("[data-feature="+key+"]");
    assert.match(q(".ql-editor").textContent,/本地例句/);
    assert.ok(q("[data-switch="+key+"]"));
  }
  await click("[data-pane=recent]");
  assert.match(q(".ql-content").textContent,/<iframe>又聊到/);
  assert.equal(q("iframe"),null);
  assert.equal(calls.length,1);
});

test("draft survives selecting another behavior, tab changes and V3 redraw, then saves the selected scope and bounded values",async()=>{
  const {q,calls,click,input,mount,server}=await fixture();
  await click("[data-switch=enabled]");
  await click("[data-switch=private]");
  await click("[data-switch=style]");
  input("[data-rate]",23);
  await click("[data-feature=interrupt]");
  input("[data-field=interruptMs]",199);
  await click("[data-ql=save]");
  assert.equal(calls.length,1);
  input("[data-field=interruptMs]",800);
  input("[data-field=cooldownMin]",12);
  await click("[data-feature=emotion]");
  input("[data-field=emotionMinutes]",45);
  await click("[data-ql=groups]");
  assert.equal(q("aside img"),null);
  await click("[data-ql=clear]");
  input("aside input","bad");
  await click("[data-accept]");
  assert.match(q("aside .ql-error").textContent,/OpenID/);
  input("aside input",other.toLowerCase());
  await click("[data-accept]");
  await click("[data-pane=recent]");await mount();
  assert.equal(q(".savebar").hidden,false);
  await click("[data-ql=save]");
  const {settings}=server;
  assert.equal(calls.length,2);
  assert.equal(calls[1].payload.revision,3);
  assert.deepEqual(settings.groups,[other]);
  assert.equal(settings.features.recall.probability,23);
  assert.equal(settings.features.style.enabled,false);
  assert.equal(settings.features.interrupt.cooldownMin,12);
  assert.equal(settings.interruptMs,800);assert.equal(settings.emotionMinutes,45);
  assert.ok(settings.private && settings.enabled && q(".savebar").hidden);
});

test("409 preserves local fields, merges untouched values and never auto-posts over a conflict",async()=>{
  const {q,server,calls,click,input,allow,prompts}=await fixture();
  input("[data-field=probability]",43);
  ++server.revision; server.settings.features.recall.probability=89;server.settings.private=true;
  await click("[data-ql=save]");
  assert.match(q(".savebar .ql-error").textContent,/改动会保留/);
  allow(false);await click("[data-ql=refresh]");
  assert.equal(q("[data-field=probability]").value,"43");
  assert.equal(server.settings.features.recall.probability,89);
  allow(true);await click("[data-ql=refresh]");
  assert.equal(prompts.length,2);assert.equal(q("[data-switch=private]").getAttribute("aria-checked"),"true");
  assert.equal(calls.filter(c=>c.method==="POST").length,1);
  await click("[data-ql=save]");
  assert.equal(server.settings.features.recall.probability,43);
  assert.equal(server.settings.private,true);
});

test("relationship change and explicit reset only submit the opaque person id, and reset preserves opt-out",async()=>{
  const {q,server,calls,click,allow,prompts}=await fixture();
  await click("[data-pane=people]");
  await click("[data-person]");
  assert.equal(q("aside img"),null);
  await click("[data-role=banter]");await click("[data-switch=opt]");await click("[data-commit]");
  assert.deepEqual(calls.at(-1).payload,{id:"person-1",revision:3,action:"set",relationship:"banter",optOut:true,confirm:true});
  await click("[data-person]");
  allow(false);await click("[data-ql=reset]");
  assert.match(prompts[0].body,/&lt;img/);
  assert.equal(server.people[0].relationship,"banter");
  allow(true);await click("[data-ql=reset]");
  assert.deepEqual(calls.at(-1).payload,{id:"person-1",revision:4,action:"reset",confirm:true});
  assert.ok(server.people[0].optOut);
});

test("failed loading retries, quiet-window failures keep drafts and concurrent clicks post once",async()=>{
  const {q,fail,calls,click,block}=await fixture(Object.assign(new Error("bad"),{status:404}));
  assert.match(q(".ql-empty").textContent,/未安装/);
  fail(null);await click("[data-ql=retry]");
  await click("[data-switch=enabled]");fail(Object.assign(new Error("locked"),{status:423}));
  await click("[data-ql=save]");
  assert.match(q(".savebar .ql-error").textContent,/静默/);
  assert.equal(q(".savebar").hidden,false);
  fail(null);const latch=Promise.withResolvers();block(latch.promise);
  await click("[data-ql=save]");await click("[data-ql=save]");
  assert.equal(calls.filter(c=>c.method==="POST").length,2);
  latch.resolve();await settle();
  assert.equal(q(".savebar").hidden,true);
});

import test from "node:test";
import assert from "node:assert/strict";
import {setImmediate as tick} from "node:timers/promises";
import {parseHTML} from "linkedom";
import {mountConversationLab} from "../public/conversation-lab.js";
const endpoint="/api/fun/conversation-lab";
const group="A".repeat(32), other="B".repeat(32);
const names=["recall","selective","interrupt","emotion","relationship","nook","style","closing",
  "nickname","preference","reunion","story","listen","boundary","audience","rps"];
function sample() {
  return {
    revision:1,settings:{enabled:true,private:true,groups:[],features:Object.fromEntries(names.map(k=>[k,{enabled:true,probability:60,cooldownMin:2}])),emotionMinutes:30,closingMinutes:15,interruptMs:650},
    status:{installed:true,humanlike:true,privateEnabled:true,privateOptOut:false,observedAt:1797156480000},
    groups:[{id:group,name:"示例 <img onerror>"},{id:other,name:"群乙",blocked:true}],
    recent:[{key:"recall",scope:"主人私聊",at:1797156480000,reason:"记录一"},{key:"recall",scope:"群乙",at:1797156480000,reason:"记录二"},{key:"style",scope:"群乙",at:1797156480000,reason:"记录三"}],people:[]
  };
}
async function env({mobile=false,initial=sample(),failure=false}={}){
 const {document,window}=parseHTML('<html><body><main></main></body></html>');
 const body=document.querySelector("main"),server=initial, calls=[],notifications=[],links=[],ready=[],visual=[];
 let fail=failure,ack="ok",discard=true,sync=true;
 const q=sel=>document.querySelector(sel),all=sel=>[...document.querySelectorAll(sel)];
 const request=async(method,url,payload)=>{
  calls.push({method,url,payload});
  if(fail)throw Object.assign(new Error("offline"),{status:503});
  if(method==="GET"){assert.equal(url,endpoint);return structuredClone(server)}
  assert.equal(url,endpoint+"/set");assert(payload.confirm);
  if(payload.revision!==server.revision)throw Object.assign(new Error("conflict"),{status:409});
  const next=structuredClone(server);
  if(ack!=="no-version")next.revision++;
  if(ack!=="wrong-content")next.settings=structuredClone(payload.settings);
  if(ack==="ok")Object.assign(server,next);
  return structuredClone(next);
 };
 const sheet=(html,bind,kind)=>{
  const aside=document.createElement("aside");aside.dataset.sheet=kind;aside.innerHTML=html;document.body.append(aside);
  const close=force=>{
   if(force!==true&&close.isDirty?.()&&!discard)return Promise.resolve(false);
   aside.remove();return Promise.resolve(true);
  };
  bind(aside,close);
 };
 const mount=()=>mountConversationLab(body,{request,sheet,toast:t=>notifications.push(t),confirmDialog:async()=>sync,onFeature:k=>links.push(k),
  onReady:()=>{ready.push(typeof body._labNavigate);}});
 await mount();
 const root=q(".ql-lab");
 if(mobile)Object.defineProperty(root,"clientWidth",{get:()=>310});
 const click=async sel=>{const x=q(sel);assert(x,sel);x.click();await tick()};
 const input=(sel,value,event="input")=>{
  const x=q(sel);assert(x,sel);
  if(event==="change"){
    for(const opt of x.querySelectorAll('option'))opt.toggleAttribute('selected',opt.value===value);
  }else x.value=String(value);
  x.dispatchEvent(new window.Event(event,{bubbles:true}));
 };
 const nav=args=>body._labNavigate?.(args)||false;
 return {q,all,click,input,nav,body,root,ready,server,calls,links,notifications,mount,visual,fail:v=>fail=v,ack:v=>ack=v,discard:v=>discard=v,sync:v=>sync=v};
}
test('all behavior keys have independent anchors; external navigation preserves edits without publishing history or writes',async()=>{
 const {q,nav,ready,input,links,calls,click,server}=await env({mobile:true});
 assert.deepEqual(ready,["function"]);
 nav({feature:"style"});input('[data-field=probability]',42);
 for (const key of names) {
  const target=nav({feature:key});
  assert.equal(target.dataset.feature,key);assert.equal(target.getAttribute("aria-expanded"),"true");
  assert.equal(q(".ql-columns").dataset.expanded,"true");
  assert.equal(target.getAttribute("aria-pressed"),"true");
  assert(q(".ql-caption").textContent.includes(target.querySelector("b").textContent.trim()));
 }
 assert.equal(nav({feature:"__proto__"}),false);assert.equal(nav({feature:"../demo"}),false);
 nav({feature:"style"});assert.equal(q('[data-field=probability]').value,"42");
 assert.deepEqual(links,[]);assert.equal(calls.length,1);await click('[data-ql=save]');
 assert.equal(server.settings.features.style.probability,42);assert.equal(calls.length,2);
});
test('mobile browse is collapsed until explicitly opened and independent from toggling switches',async()=>{
 const {q,all,click,links,calls}=await env({mobile:true});
 await click('[data-category="1"]');
 assert.equal(q('.ql-columns').dataset.expanded,'false');assert.equal(all('[data-feature][aria-expanded=true]').length,0);
 assert.equal(all('.ql-choices > .ql-choice').length,4);
 await click('[data-switch=selective]');assert.equal(q('.ql-columns').dataset.expanded,'false');assert.deepEqual(links,[]);
 await click('[data-feature=selective]');assert.equal(q('[data-switch=selective]').getAttribute('aria-checked'),'false');
 await click('[data-feature=selective]');assert.equal(q('.ql-columns').dataset.expanded,'false');
 await click('[data-feature=style]');await click('[data-ql=collapse]');
 await click('[data-feature=closing]');await click('[data-category="2"]');
 assert.deepEqual(links,['selective','','style','','closing','']);assert.equal(calls.length,1);
});
test('counts distinguish selection from availability and non-applicable group controls link to the picker',async()=>{
 const {q,all,click,nav,server,calls}=await env();
 assert.match(q('[data-count]').textContent,/已选 16 \/ 16/);assert.match(q('[data-available]').textContent,/14 \/ 16/);
 assert.match(q('[data-private-detail]').textContent,/14 项/);assert.equal(q('[data-groups]').textContent,'未选群');
 for(const key of ['selective','audience']){
  const target=nav({feature:key}),row=target.closest('.ql-choice');
  assert.equal(row.dataset.paused,'true');assert.match(row.textContent,/仅群聊 · 未选群/);
  assert.equal(row.querySelector('[role=switch]').getAttribute('aria-checked'),'true');
  await click('[data-ql=pick-group]');assert(q('aside'));assert.equal(all('aside [aria-pressed=true]').length,0);
  await click('[data-ql=cancel]');assert.equal(q('aside'),null);
 }
 assert.deepEqual(server.settings.groups,[]);assert.equal(calls.length,1);
});
test('group navigation highlights the exact group without choosing it; cancel, accept, save and reload are separate',async()=>{
 const {q,all,click,nav,server,calls,discard}=await env({mobile:true});
 assert.equal(nav({openPicker:true,group:"not-a-group"}),false);
 const open=()=>nav({group:"group:"+other.toLowerCase(),openPicker:true});
 const btn=open();await tick();assert.equal(btn.dataset.ql,'groups');assert.equal(q('[data-ql-target]').dataset.id,other);
 assert.equal(q('[data-ql-target]').getAttribute('aria-pressed'),'false');assert.equal(q('aside img'),null);
 assert.equal(open(),btn);assert.equal(all('aside').length,1);await click('[data-ql-target]');
 discard(false);await click('[data-dismiss]');assert(q('aside'));discard(true);await click('[data-ql=cancel]');
 assert.equal(q('aside'),null);assert(q('.savebar').hidden);assert.equal(calls.length,1);
 open();await click('[data-ql-target]');assert.match(q('[data-accept]').innerText,/返回后保存/);await click('[data-accept]');
 assert.deepEqual(server.settings.groups,[]);assert.equal(calls.length,1);assert.match(q('[data-delta]').textContent,/新增 1 个群/);
 assert.match(q('[data-group-detail]').textContent,/0 个群可用/);assert(!q('.savebar').hidden);
 await click('[data-ql=revert]');assert.equal(q('[data-groups]').textContent,'未选群');assert(q('.savebar').hidden);
 open();await click('[data-id="'+group+'"]');await click('[data-accept]');assert.equal(calls.length,1);
 await click('[data-ql=save]');assert.equal(calls.length,2);assert.deepEqual(server.settings.groups,[group]);assert(q('.savebar').hidden);
 const after=await env({initial:server});assert.equal(after.q('[data-groups]').textContent,'已选 1 个群');
 assert.match(after.q('[data-available]').textContent,/16 \/ 16/);assert.match(after.q('[data-group-detail]').textContent,/15 项/);
});
test('mixed changes show additions/removals and canceled conflict never overwrites another tab',async()=>{
 const initial=sample();initial.settings.groups=[group];const {q,click,server,calls,sync}=await env({initial});
 await click('[data-ql=groups]');await click('[data-ql=clear]');await click('[data-id="'+other+'"]');await click('[data-accept]');
 assert.match(q('[data-delta]').textContent,/新增 1 个群 · 移除 1 个群/);
 ++server.revision;server.settings.groups=[];await click('[data-ql=save]');assert.match(q('[data-ql=save]').textContent,/同步核对/);
 assert.equal(q('[data-sx-trial]').disabled,true);
 sync(false);await click('[data-ql=save]');assert.deepEqual(server.settings.groups,[]);assert.match(q('[data-delta]').textContent,/移除 1 个群/);
 assert.equal(q('[data-sx-trial]').disabled,true);
 sync(true);await click('[data-ql=save]');assert.equal(q('[data-sx-trial]').disabled,false);assert.doesNotMatch(q('[data-delta]').textContent,/移除/);assert.match(q('[data-delta]').textContent,/新增/);
 assert.equal(calls.filter(x=>x.method==='POST').length,1);await click('[data-ql=save]');assert.deepEqual(server.settings.groups,[other]);
});
test('late snapshots and invalid fields cannot swallow an unfinished edit, retry notifies the route after success only',async()=>{
 const {q,ready,fail,click,nav,root,server,input,calls}=await env({failure:true,mobile:true});
 assert.equal(nav({feature:"audience"}),false);assert.deepEqual(ready,[]);fail(false);await click('[data-ql=retry]');assert.deepEqual(ready,['function']);
 nav({feature:"audience"});input('[data-field=probability]',134);assert.equal(nav({feature:'recall'}),false);assert.equal(nav({openPicker:true}),false);
 const newer=structuredClone(server);newer.revision++;newer.settings.groups=[group];root._syncLabSnapshot(newer);
 assert.equal(q('[data-field=probability]').value,'134');assert.equal(q('.ql-columns').dataset.expanded,'true');
 assert.equal(q('[data-ql=save]').innerText,'同步核对');await click('[data-ql=save]');assert.equal(calls.length,2);
});
test('a stale or mismatched 200 reply never displays a success toast or clears the draft',async()=>{
 for(const mode of ['wrong-content','no-version']){
  const {q,input,ack,click,notifications}=await env();ack(mode);input('[data-field=probability]',31);await click('[data-ql=save]');
  assert.equal(q('[data-field=probability]').value,'31');assert(!q('.savebar').hidden);assert.match(q('.savebar .ql-error').innerText,/不一致/);assert.deepEqual(notifications,[]);
 }
});
test('recent filters combine locally and retain the delivery disclaimer',async()=>{
 const {q,all,click,input,calls}=await env();await click('[data-pane=recent]');
 assert.equal(all('.ql-log').length,3);input('[data-log-filter=behavior]','recall','change');assert.equal(all('.ql-log').length,2);
 input('[data-log-filter=scope]','群乙','change');assert.equal(all('.ql-log').length,1);assert.match(q('.ql-log').textContent,/记录二/);
 assert.match(q('.ql-explain').textContent,/不代表 QQ 已经发出消息/);await click('[data-ql=clear-filters]');assert.equal(all('.ql-log').length,3);assert.equal(calls.length,1);
});
test('slow initial read exposes the navigation hook only after scope and target rows exist',async()=>{
 const {document}=parseHTML('<html><body><main></main></body></html>');
 const body=document.querySelector('main'),latch=Promise.withResolvers();let found;
 const mounted=mountConversationLab(body,{request:()=>latch.promise,onReady:()=>{found=body._labNavigate({feature:"preference"});}});
 assert.equal(body._labNavigate,undefined);latch.resolve(sample());await mounted;
 assert.equal(found.dataset.feature,"preference");assert.equal(found.getAttribute('aria-pressed'),'true');
});

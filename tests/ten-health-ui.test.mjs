import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {mount} from "../public/settings-health.js";

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const now=Date.parse("2026-01-01T16:03:12Z");
const make=(n=1,patch={})=>({
  kind:"heartbeat",scope:"group-"+n,name:"示例范围 "+n,title:"群聊主动搭话",link:"/persona#proactive",state:"ready",
  note:"QQ 已确认发送",saved:"saved",savedAt:now-60000,read:null,checkedAt:now-35000,
  triggerAt:now-35000,triggered:true,hinted:true,attempted:true,sent:true,details:[],...patch
});
const sample=()=>({version:1,at:now,gatewayStartedAt:now-500000,rows:[
  make(),make(2,{note:"主动沉默",sent:false,attempted:false}),
  make(3,{kind:"scene",scope:"group-1",name:"示例范围 1",title:"群场景",read:true,readAt:now,triggered:null,
    checkedAt:null,hinted:null,attempted:null,sent:null,note:"熟人群",link:"/groups#overview"}),
  make(4,{name:"主人私聊",scope:"private",state:"blocked",title:"私聊主动找我",triggered:null,hinted:null,
    attempted:null,sent:null,note:"还没有开启",link:"/persona#humanlike/c2cProactive"})
],issues:[]});
function setup() {
  const {window,document}=parseHTML("<!doctype html><html><body><main></main></body></html>");
  const host=document.querySelector("main");
  const render=(req,extra)=>mount(host,{rawReq:req,alive:()=>host.isConnected,...extra});
  const q=s=>host.querySelector(s), emit=()=>document.dispatchEvent(new window.Event("xy-settings-saved"));
  return {window,document,host,render,q,emit};
}
test("four independent evidence fields, UTC+8 times, filter and disclosures",async()=>{
  const {host,q,render}=setup();
  const dispose=await render(async (method,url)=>{
    assert.equal(method,"GET");assert.equal(url,"/api/settings/health");return sample();
  });
  assert.equal(q("h1").textContent,"设置生效检查");
  assert.match(q("[role=status]").textContent,/01-02 00:03:12/);
  assert.deepEqual([...host.querySelectorAll("[data-sh-filter] b")].map(e=>e.textContent),["4","1","1","2","1"]);
  assert.deepEqual([...q(".sh-strip").querySelectorAll("dd")].map(e=>e.textContent),["已保存","未确认","已执行","平台确认"]);
  assert.equal(q(".sh-body a").getAttribute("href"),"#/persona#proactive");
  q("[data-sh-filter=read]").click();
  assert.equal(q(".sh-record b").textContent,"群场景");
  assert.equal(q(".sh-body a").getAttribute("href"),"#/groups#overview");
  q("[data-sh-explain]").click();assert.equal(q("#sh-help").hidden,false);
  q("[data-sh-filter=attention]").click();
  assert.match(q(".sh-record").textContent,/私聊/);
  q("[data-sh-filter=confirmed]").click();
  assert.equal(host.querySelectorAll(".sh-record").length,1);
  q("[data-sh-filter=trigger]").click();
  assert.equal(host.querySelectorAll(".sh-record").length,2);
  assert.equal(q("[data-sh-filter=trigger]").getAttribute("aria-pressed"),"true");
  dispose();
});

test("scopes and repeated reads preserve a valid selection, and stale options disappear",async()=>{
  const {window,render,q,host}=setup();
  let data=sample();
  const dispose=await render(async()=>data);
  const select=q("select");
  select.querySelector("[value='group-1']").selected=true;
  select.dispatchEvent(new window.Event("change",{bubbles:true}));
  assert.equal(host.querySelectorAll(".sh-record").length,2);
  q("[data-sh-refresh]").click();await tick();
  assert.equal(q("select").value,"group-1");
  assert.equal(host.querySelectorAll(".sh-record").length,2);
  q("[data-sh-filter=attention]").click();
  q("[data-sh-clear]").click();
  assert.equal(host.querySelectorAll(".sh-record").length,4);
  q("select").querySelector("[value='group-2']").selected=true;
  q("select").dispatchEvent(new window.Event("change",{bubbles:true}));
  data={...sample(),rows:[sample().rows[0]]};
  q("[data-sh-refresh]").click();await tick();
  assert.equal(q("select").value,"*");
  assert.equal(host.querySelectorAll(".sh-record").length,1);
  dispose();
});

test("concurrent post-save refresh cannot be overwritten by a delayed response",async()=>{
  const {emit,q,render,host}=setup();
  const first=Promise.withResolvers();
  let count=0;
  const task=render(async()=>{
    count++;
    return count===1?first.promise:{...sample(),rows:[make(10,{note:"保存后的新版本"})]};
  });
  emit();await tick();
  assert.equal(count,2);assert.match(host.textContent,/新版本/);
  first.resolve(sample());
  const dispose=await task;
  assert.doesNotMatch(host.textContent,/主动沉默/);
  assert.match(host.textContent,/新版本/);
  assert.equal(q("[data-sh-refresh]").disabled,false);
  dispose();emit();await tick();assert.equal(count,2);
});

test("401 and 503 do not display stale evidence or backend details",async()=>{
  const {render,host,q}=setup();
  let code=0;
  const dispose=await render(async()=>{
    if(code)throw Object.assign(new Error("private-debug-text"),{status:code});
    return sample();
  });
  for(const value of [503,401]){
    code=value;q("[data-sh-refresh]").click();await tick();
    assert.doesNotMatch(host.textContent,/QQ 已确认发送|private-debug-text/);
    assert.match(q("[role=status]").textContent,code===401?/登录/:/重试/);
    assert.equal(q("[data-sh-refresh]").disabled,false);
  }
  code=0;q("[data-sh-refresh]").click();await tick();
  assert.match(host.textContent,/QQ 已确认发送/);
  dispose();
});

test("stale route or workspace removal during first load cannot resurrect the panel",async()=>{
  const {render,host,emit}=setup();let count=0;
  const first=Promise.withResolvers();
  const task=render(async()=>{count++;return first.promise});
  host.remove();
  first.resolve(sample());
  const dispose=await task;
  assert.doesNotMatch(host.textContent,/示例范围/);
  emit();await tick();assert.equal(count,1);dispose();
});

test("escapes every returned label and restricts links to known settings routes",async()=>{
  const {render,host}=setup();
  const unsafe='<img src="x" onerror="alert(1)">';
  const dispose=await render(async()=>({...sample(),rows:[make(1,{name:unsafe,title:unsafe,note:unsafe,
    state:"not-a-state",link:"javascript:alert(1)",details:[unsafe]})],issues:[unsafe]}));
  assert.equal(host.querySelectorAll("img,script,[onerror]").length,0);
  assert.equal(host.querySelector(".sh-record a"),null);
  assert.match(host.textContent,/onerror/);
  dispose();
});

test("bounded first paint and reveal for large settings lists",async()=>{
  const {render,host,q}=setup();
  const dispose=await render(async()=>({...sample(),rows:Array.from({length:30},(_,i)=>make(i))}));
  assert.equal(host.querySelectorAll(".sh-record").length,12);
  q("[data-sh-more]").click();
  assert.equal(host.querySelectorAll(".sh-record").length,24);
  q("[data-sh-more]").click();
  assert.equal(host.querySelectorAll(".sh-record").length,30);
  assert.equal(q("[data-sh-more]"),null);
  dispose();
});

test("shared API announces only successful saves, including scene, lab, voice, and social",async t=>{
  const {render,window,document,host}=setup();
  const original={};
  for(const k of ["fetch","document","Event"])original[k]=Object.getOwnPropertyDescriptor(globalThis,k);
  t.after(()=>{
    for(const [k,v] of Object.entries(original))if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];
  });
  let reads=0,success=true;
  globalThis.document=document;
  globalThis.Event=window.Event;
  globalThis.fetch=async(path,init)=>{
    assert.equal(init.headers["X-HS"],"1");
    if(init.method==="GET"){
      assert.equal(path,"/api/settings/health");reads++;
      return {status:200,ok:true,json:async()=>({...sample(),rows:[make(1,{note:"保存快照 "+reads})]})};
    }
    assert.equal(init.method,"POST");
    return {status:success?200:409,ok:success,json:async()=>({ok:success})};
  };
  const {rawReq}=await import("../public/api.js");
  const dispose=await render(rawReq);
  const paths=["/api/fun/group-scenes/set","/api/fun/conversation-lab/set","/api/fun/voice-tts/set",
    "/api/fun/params/set","/api/fun/opinions/set","/api/fun/humanlike/set","/api/fun/social",
    "/api/stickers/params/set","/api/fun/conversation-lab/person","/api/fun/humanlike/c2c/resume"];
  for(const [i,p] of paths.entries()) {
    await rawReq("POST",p,{confirm:true});await tick();
    assert.equal(reads,i+2,p);assert(host.textContent.includes("保存快照 "+reads));
  }
  success=false;
  await assert.rejects(rawReq("POST",paths[0],{confirm:true}));await tick();
  assert.equal(reads,paths.length+1);
  dispose();
});

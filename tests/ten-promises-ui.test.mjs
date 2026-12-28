import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPromiseBook } from "../promise-book.mjs";
import { mount } from "../public/promise-book.js";
import { watchPromiseSummary } from "../public/promise-summary.js";

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const stamp=Date.parse("2028-12-31T23:45:00+08:00");
const example={title:"星野，一起跨年吧",note:"带一杯热可可",when:"2029-01-01T00:00",leadMinutes:30};
const pending=()=>{
  let resolve,reject;
  const promise=new Promise((a,b)=>{resolve=a;reject=b;});
  return {promise,resolve,reject};
};
function fixture(t) {
  const tmp=fs.realpathSync(os.tmpdir());
  const dir=fs.mkdtempSync(path.join(tmp,"ten-promise-ui-"));
  const file=path.join(dir,"private.json");
  const {document,window}=parseHTML("<html><body><main></main></body></html>");
  const host=document.querySelector("main");
  let at=stamp, calls=[];
  const service=createPromiseBook({file,now:()=>at,assertCurrent:q=>q==="owner"});
  const server=async(method,payload,body)=>{
    const u=new URL(payload,"https://promise-book.invalid");
    assert.equal(u.pathname,"/api/nook/promises");
    calls.push({method,path:payload,body});
    if(method==="GET")return service.get("owner",u.searchParams);
    assert.equal(method,"POST");
    assert.equal(body.confirm,true);
    return service.change("owner",body);
  };
  const q=selector=>host.querySelector(selector);
  const send=(node,name)=>node.dispatchEvent(new window.Event(name,{bubbles:true,cancelable:true}));
  const click=async(name,where="")=>{
    const btn=q(where+` [data-pb="${name}"]`);
    assert(btn && !btn.disabled,"Missing or disabled "+name);
    send(btn,"click");
    await tick();
  };
  const type=(name,value)=>{
    const input=q(`[name="${name}"]`);
    input.value=value;
    send(input,"input");
  };
  const submit=async()=>{send(q("form"),"submit");await tick();};
  const read=()=>service.get("owner");
  const other=(action,payload)=>service.change("owner",{...payload,action,confirm:true,revision:read().revision});
  const start=async ctx=>mount(host,{rawReq:server,...ctx});
  t.after(()=>{
    host._releaseNook?.();
    assert.equal(path.dirname(fs.realpathSync(dir)),tmp);
    assert.match(path.basename(dir),/^ten-promise-ui-[A-Za-z0-9]+$/);
    if(fs.existsSync(file))fs.unlinkSync(file);
    fs.rmdirSync(dir);
  });
  return {host,window,document,server,start,read,other,q,send,click,type,submit,calls,clock:n=>at=n};
}

test("message drafts are local, length-bounded, escaped, editable and persisted only after submit",async t=>{
  const {host,start,q,click,submit,read,calls}=fixture(t);
  const msg='<img src=x onerror="oops">\n'+("猫".repeat(239))+"🌷";
  const release=await start({draftText:msg});
  assert.equal(q("[name=title]").value,msg.split("\n")[0]);
  assert.equal(q("[name=note]").value.length,239);
  assert(q(".pb-main").classList.contains("pb-write"));
  assert.match(q(".pb-flash").textContent,/截取/);
  assert.equal(host._promiseDirty(),true);
  assert.equal(calls.length,1);
  assert.equal(calls[0].method,"GET");
  assert.equal(calls[0].path,"/api/nook/promises");
  assert.equal(read().items.length,0);
  await click("tomorrow");await submit();
  const fresh=read().items[0];
  assert.equal(fresh.when,"2029-01-01T09:00");
  assert.equal(fresh.leadMinutes,10);
  assert.equal(fresh.title,msg.split("\n")[0]);
  assert.equal(q(".pb-card img"),null);
  assert.equal(q(".pb-card h3").textContent,fresh.title);
  assert.equal(host._promiseDirty(),false);
  release();
  assert.equal(host._promiseDirty,undefined);
  await start();
  assert.equal(q(".pb-card h3").textContent,fresh.title);
  assert.deepEqual(calls.map(x=>x.method),["GET","POST","GET"]);
});

test("only the owner’s action can schedule, complete, defer or erase an item",async t=>{
  const {start,q,click,other,read,host}=fixture(t);
  other("add",example);
  await start();
  assert.equal(host._promiseDirty(),false);
  assert.match(q(".pb-lede").textContent,/1 件事/);
  await click("alerts");
  assert(q(".pb-lead"));
  await click("snooze");await click("defer");
  assert.equal(read().summary.alert,0);
  assert.equal(read().items[0].snoozedUntil,stamp+600000);
  await click("pending");assert(q(".pb-snoozed"));
  await click("resume");assert(q(".pb-lead"));
  await click("done");assert.equal(read().summary.done,1);
  await click("undo");assert.equal(read().summary.pending,1);
  await click("cancel");await click("back");assert.equal(read().summary.pending,1);
  await click("cancel");await click("confirm");assert.equal(read().summary.cancelled,1);
  q("[data-tab=archive]").click();
  assert(q(".pb-cancelled"));
  await click("reopen");assert.equal(read().summary.pending,1);
  await click("done");q("[data-tab=archive]").click();
  await click("delete");assert.equal(read().items.length,1);
  await click("confirm");assert.equal(read().items.length,0);
});

test("a stale editor keeps its changes and requires a decision even after the original was removed",async t=>{
  const {start,q,click,other,read,submit,type}=fixture(t);
  const {id}=other("add",example).items[0];
  await start();
  await click("edit");
  type("title","保留我的草稿");
  other("edit",{id,...example,title:"另一窗口的新标题"});
  await submit();
  assert.match(q(".pb-check").textContent,/另一窗口的新标题/);
  assert.equal(q("[name=title]").value,"保留我的草稿");
  assert.equal(q("[data-pb-submit]").disabled,true);
  await submit();
  assert.equal(read().items[0].title,"另一窗口的新标题");
  await click("keep-draft");
  await submit();
  assert.equal(read().items[0].title,"保留我的草稿");
  await click("edit");
  type("title","要保留为新约定");
  other("done",{id});other("delete",{id});
  await submit();
  assert.match(q(".pb-check").textContent,/原约定已归档或删除/);
  await click("keep-draft");assert.equal(read().items.length,0);
  await submit();
  assert.equal(read().items[0].title,"要保留为新约定");
  assert.notEqual(read().items[0].id,id);
});

test("discard confirmation and live list filtering do not lose the current draft",async t=>{
  const {start,q,type,click,send,other,host}=fixture(t);
  other("add",example);
  other("add",{...example,title:"看日出",note:"留意天气",when:"2029-01-01T05:00"});
  await start();
  type("title","还在编辑");
  const search=q(".pb-search input");
  search.value="热可可";send(search,"input");
  assert.equal(host.querySelectorAll(".pb-card").length,1);
  await click("edit");
  assert.match(q(".pb-check").textContent,/放弃/);
  assert.equal(q("[name=title]").value,"还在编辑");
  await click("stay");
  assert(host._promiseDirty());
  await click("edit");await click("discard");
  assert.equal(q("[name=title]").value,example.title);
  assert.equal(host._promiseDirty(),false);
});

test("a duplicate submit is suppressed and an interrupted login cannot restore a stale write result",async t=>{
  const {start,q,submit,type,host,server,calls}=fixture(t);
  const gate=pending();
  let writes=0;
  await start({rawReq:async(m,p,b)=>{
    const response=await server(m,p,b);
    if(m==="POST"){writes++;await gate.promise;}
    return response;
  }});
  type("title","一朵小花");
  await submit();await submit();
  assert.equal(writes,1);
  assert.equal(q("[data-pb-submit]").disabled,true);
  host._pauseNook();
  gate.resolve();await tick();
  assert.equal(q(".pb-card"),null);
  host._resumeNook();await tick();
  assert.equal(q(".pb-card h3").textContent,"一朵小花");
  assert.equal(q("[data-pb-submit]").disabled,true);
  assert.equal(calls.length,3);
});

test("hidden private view stops scheduling reads and resumes at the next real reminder",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const {start,document,send,clock,calls,other,q}=fixture(t);
  other("add",{...example,leadMinutes:10});
  const stop=await start();
  assert.equal(q(".pb-lead"),null);
  clock(stamp+5*60000);
  t.mock.timers.tick(5*60000+80);await tick();
  assert(q(".pb-lead"));
  document.hidden=true;send(document,"visibilitychange");
  clock(stamp+15*60000);t.mock.timers.tick(10*60000+100);await tick();
  assert.equal(calls.length,2);
  assert.equal(q(".pb-due"),null);
  document.hidden=false;send(document,"visibilitychange");await tick();
  assert(q(".pb-due"));
  assert.equal(calls.length,3);
  stop();t.mock.timers.tick(86400000);await tick();
  assert.equal(calls.length,3);
});

test("the nook entry uses a summary-only request, reports failures and ignores late or detached results",async t=>{
  const {document,other,server,send,calls}=fixture(t);
  const history=[], gate=pending();
  let nr=0;
  const stop=watchPromiseSummary({document,rawReq:async(m,p)=>{
    const reply=await server(m,p);
    if(++nr===1) await gate.promise;
    if(nr===3) throw new Error("offline");
    return reply;
  }},s=>history.push(s));
  other("add",example);
  send(document,"xy-promises-saved");await tick();
  gate.resolve();await tick();
  assert.equal(history.length,1);assert.equal(history[0].alert,1);
  assert(!JSON.stringify(history).includes(example.title));
  send(document,"xy-promises-saved");await tick();
  assert.equal(history.at(-1),null);
  document.hidden=true;send(document,"visibilitychange");await tick();
  assert.equal(calls.length,3);
  document.hidden=false;send(document,"visibilitychange");await tick();
  assert.equal(history.at(-1).alert,1);
  stop();send(document,"xy-promises-saved");await tick();
  assert.equal(calls.length,4);
  assert(calls.every(x=>x.path==="/api/nook/promises?summary=1" && x.method==="GET"));
});

test("an interrupted add reads back the revision without resending or discarding the draft",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const {start,server,read,q,calls,type,submit,host}=fixture(t);
  await start({rawReq:async(m,p,b)=>{
    const reply=await server(m,p,b);
    if(m==="POST")throw Object.assign(new Error("response lost"),{status:503});
    return reply;
  }});
  type("title","看看月亮");await submit();
  assert.equal(read().items.length,1);
  assert.equal(q(".pb-card"),null);
  assert(host._promiseDirty());
  t.mock.timers.tick(9999);await tick();
  assert.deepEqual(calls.map(x=>x.method),["GET","POST"]);
  t.mock.timers.tick(1);await tick();
  assert.deepEqual(calls.map(x=>x.method),["GET","POST","GET"]);
  assert.equal(q(".pb-card h3").textContent,"看看月亮");
  assert.equal(q("[name=title]").value,"看看月亮");
  assert.equal(q("[data-pb-submit]").disabled,true);
  assert.match(q(".pb-check").textContent,/核对/);
  await submit();
  assert.equal(calls.length,3);
});

test("the reminder badge bounds retries and waits for a new event after a prolonged outage",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const {document,window,other,server,send}=fixture(t);
  other("add",example);
  let fail=true,reads=0;
  const history=[];
  const stop=watchPromiseSummary({document,rawReq:async(m,p)=>{
    assert.equal(m,"GET");
    assert.equal(p,"/api/nook/promises?summary=1");
    reads++;
    if(fail)throw Object.assign(new Error("offline"),{status:502});
    return server(m,p);
  }},v=>history.push(v));
  t.after(stop);
  await tick();
  assert.deepEqual(history,[null]);
  for(const delay of [10000,30000,90000,300000]){
    const count=reads;
    t.mock.timers.tick(delay-1);await tick();assert.equal(reads,count);
    t.mock.timers.tick(1);await tick();assert.equal(reads,count+1);
  }
  t.mock.timers.tick(2*86400000);await tick();
  assert.equal(reads,5);
  fail=false;
  send(window,"online");await tick();
  assert.equal(reads,6);
  assert.equal(history.at(-1).alert,1);
  stop();
  send(window,"online");t.mock.timers.tick(86400000);await tick();
  assert.equal(reads,6);
});

test("permission failures do not start a background reminder retry",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const {document,window,send}=fixture(t);
  for(const status of [401,403]){
    let reads=0;
    const stop=watchPromiseSummary({document,rawReq:async()=>{
      reads++;
      throw Object.assign(new Error("signed out"),{status});
    }},v=>assert.equal(v,null));
    t.after(stop);
    await tick();send(window,"online");await tick();
    t.mock.timers.tick(86400000);await tick();
    assert.equal(reads,1);
    stop();
  }
});

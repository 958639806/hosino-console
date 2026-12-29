import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import { mount } from "../public/social-growth.js";
import { createSocialStore } from "../social-store.mjs";
import { createSocialAdapter } from "../social-adapter.mjs";
import { defaults } from "../conversation-lab.mjs";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
const t0=Date.UTC(2026,1,11,21,9,0);
const a="A".repeat(32), b="B".repeat(32), p="c".repeat(64), q="d".repeat(64);
const disabled=()=>({enabled:false,relationship:false,preference:false,emotion:false,emotionMinutes:30,
  overrides:{length:"auto",banter:"auto",followup:"auto"}});
const enabled=()=>({...disabled(),enabled:true,relationship:true,preference:true,emotion:true});
const view=()=>({level:"familiar",days:8,turns:12,lastAt:t0-60000,preferences:{
  length:{value:"brief",source:"learned",at:t0-60000},banter:{value:"avoid",source:"manual",at:null},
  followup:{value:"auto",source:"none",at:null}},
  mood:{kind:"bright",at:t0-5*60000,until:t0+25*60000,strength:2}});
function row(person,name,opts={}) {
  return {person,name,seenAt:t0-60000,blocked:false,reason:"",active:false,recordedAt:null,settings:disabled(),
    view:{level:"new",days:0,turns:0,lastAt:null,preferences:{},mood:null},...opts};
}
function sample() {
  return {version:1,revision:7,now:t0,ready:true,reason:"",
    runtime:{connected:false,readAt:null,revision:null,applied:false},
    groups:[{group:a,name:"晴空",members:[row(p,"柚子",{settings:enabled(),view:view(),recordedAt:t0}),row(q,"小雨")]},
      {group:b,name:"花园",members:[row(q,"小鱼")]}]};
}
const defer=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function build(initial=sample(), handler, extra={}) {
  const {document,Event}=parseHTML("<!doctype html><html><body><main></main></body></html>");
  const host=document.querySelector("main"),calls=[],toasts=[];
  const input=key=>host.querySelector(`[data-key="${key}"]`);
  const btn=(action,index=0)=>host.querySelectorAll(`[data-action="${action}"]`)[index];
  const ctx={rawReq:async (method,path,body)=>{
    assert.equal(path,"/api/fun/social");
    calls.push({method,path,body:structuredClone(body)});
    if (handler) return handler({method,path,body,calls,initial});
    assert.equal(method,"GET","unexpected write");
    return structuredClone(initial);
  },alive:()=>true,toast:v=>toasts.push(v),...extra};
  const key=(id,val)=>{
    const f=input(id);
    assert.ok(f,"no "+id);assert.ok(!f.disabled,id+" disabled");
    if (f.tagName==="SELECT") {
      const opts=Array.from(f.options);
      for(const opt of opts)opt.removeAttribute("selected");
      const hit=opts.find(o=>o.value===String(val));assert.ok(hit,"invalid "+val);hit.setAttribute("selected","");
    } else if (typeof val==="boolean") f.checked=val;
    else f.value=val;
    f.dispatchEvent(new Event(f.tagName==="SELECT"||typeof val==="boolean"?"change":"input",{bubbles:true}));
  };
  const click=(act,n)=>{
    const el=btn(act,n);
    assert.ok(el,"no "+act);assert.ok(!el.disabled,act+" disabled");el.click();
  };
  const press=(el,key,props={})=>el.dispatchEvent(Object.assign(new Event("keydown",{bubbles:true,cancelable:true}),{key,...props}));
  return {ctx,host,document,key,input,btn,click,press,calls,toasts,start:()=>mount(host,ctx),txt:()=>host.textContent};
}
async function setup(t,...args) {
  const app=build(...args);
  const cleanup=await app.start();t.after(cleanup);
  return app;
}
function writeBack({method,body,initial}) {
  if (method==="GET") return structuredClone(initial);
  assert.equal(body.confirm,true);
  assert.equal(body.revision,initial.revision);
  const m=initial.groups.find(g=>g.group===body.group).members.find(m=>m.person===body.person);
  if (body.action==="set") {m.settings=structuredClone(body.settings);m.configured=true;m.stale=false;}
  if (body.action==="clearMood") m.view.mood=null;
  if (body.action==="clearPreferences") {m.view.preferences={};m.settings.overrides=disabled().overrides;}
  if (body.action==="reset") {m.view.days=0;m.view.turns=0;m.view.level="new";}
  if (body.action==="forget") {m.settings=disabled();m.view=row(m.person,m.name).view;m.recordedAt=null;m.stale=false;m.configured=false;}
  initial.revision++;return structuredClone(initial);
}
test("journal distinguishes saved, read and actual records and renders the UTC+8 calendar",async t=>{
  const data=sample(),s=await setup(t,data);
  assert.match(s.txt(),/网关未接入/);assert.match(s.txt(),/待生效/);assert.doesNotMatch(s.txt(),/网关已读取/);
  assert.match(s.txt(),/近 30 天聊满 10 天、20 轮/);assert.match(s.txt(),/已学到 · 简短些 · 2月12日 05:08/);
  assert.match(s.txt(),/手动指定 · 少开玩笑/);assert.match(s.txt(),/轻快 · 余韵中/);
  assert.match(s.txt(),/上次学习2月12日 05:09/);
  assert.ok(!s.host.innerHTML.includes(a)&&!s.host.innerHTML.includes(p));
  data.runtime={connected:true,readAt:t0-50,revision:6,applied:true};
  s.click("refresh");await tick();assert.match(s.txt(),/等待读取/);
  data.runtime.revision=7;data.groups[0].members[0].active=true;
  s.click("refresh");await tick();assert.match(s.txt(),/网关已读取/);assert.match(s.txt(),/已就绪/);
  assert.doesNotMatch(s.txt(),/已发送|已送达|已生效/);
});
test("a direct link cannot silently open a different person or unauthorized group",async t=>{
  const s=await setup(t,sample(),null,{groupKey:"group:"+b.toLowerCase(),personId:p});
  assert.match(s.txt(),/请选择一位群友/);assert.ok(!s.input("enabled"));
  s.key("member",0);assert.equal(s.input("group").value,"1");assert.equal(s.input("member").value,"0");
  assert.doesNotMatch(s.txt(),/柚子|轻快 · 余韵中/);assert.match(s.txt(),/小鱼/);
  const x=await setup(t,sample(),null,{groupKey:"not-a-group"});
  assert.ok(!x.input("enabled"));assert.match(x.txt(),/请选择群聊/);
});
test("unapproved, duplicate and invalid records fail closed and names are escaped",async t=>{
  for(const bad of [{...sample(),ready:false,reason:"<script>Denied</script>"}, {...sample(),revision:"7"}, {...sample(),groups:[sample().groups[0],sample().groups[0]]}]) {
    const s=await setup(t,bad);assert.ok(!s.input("member"));assert.ok(!s.host.querySelector("script"));assert.equal(s.calls.length,1);
  }
  const data=sample();
  data.groups[0].name=`" / ${a} <script>alert(1)</script>`;
  for(const item of data.groups[0].members)item.name=`<img src=x onerror=alert(1)> ${item.person}`;
  const s=await setup(t,data);assert.ok(!s.host.querySelector("script,img,[onerror]"));
  assert.ok(!s.host.innerHTML.includes(a)&&!s.host.innerHTML.includes(p));
  assert.notEqual(s.input("member").options[0].textContent,s.input("member").options[1].textContent);
});
test("new user must choose one dimension, with valid minutes, before settings can be saved",async t=>{
  const data=sample(),s=await setup(t,data,writeBack);s.key("member",1);
  assert.ok(s.input("emotion").disabled);assert.ok(s.btn("save").disabled);
  s.key("enabled",true);assert.ok(s.btn("save").disabled);
  s.key("emotion",true);s.key("preference",true);s.key("relationship",true);
  for (const n of ["120.1","121","0","4","-10","5.5",""]) {s.key("emotionMinutes",n);assert.ok(s.btn("save").disabled,n);}
  s.key("emotionMinutes","64");s.key("length","detail");s.key("banter","allow");s.key("followup","avoid");
  assert.equal(s.calls.length,1);s.click("save");await tick();
  const settings={...enabled(),emotionMinutes:64,overrides:{length:"detail",banter:"allow",followup:"avoid"}};
  assert.deepEqual(s.calls[1].body,{action:"set",confirm:true,revision:7,group:a,person:q,settings});
  assert.ok(s.btn("save").disabled);assert.match(s.txt(),/设置已保存/);assert.match(s.txt(),/网关未接入/);
  s.key("emotionMinutes","65");assert.doesNotMatch(s.txt(),/设置已保存/);s.click("cancel");
  s.click("refresh");await tick();assert.equal(s.input("length").value,"detail");assert.equal(s.input("emotionMinutes").value,"64");
  s.click("pause");await tick();assert.deepEqual(s.calls.at(-1).body,{action:"set",confirm:true,revision:8,group:a,person:q,settings:{...settings,enabled:false}});
  assert.ok(s.input("emotion").disabled);assert.ok(s.input("enabled").disabled===false);
});
test("changing scope asks before discarding a draft and never copies trial input across groups",async t=>{
  const s=await setup(t,sample(),writeBack);
  s.key("length","brief");s.key("line","离线例句");
  s.key("group",1);assert.match(s.txt(),/放弃未保存/);assert.ok(s.btn("save").disabled);
  s.press(s.btn("keep"),"Escape");assert.equal(s.input("group").value,"0");assert.equal(s.input("length").value,"brief");
  s.key("group",1);s.click("confirm");
  assert.equal(s.input("group").value,"1");assert.equal(s.input("length").value,"auto");
  assert.equal(s.input("line").value,"");assert.doesNotMatch(s.txt(),/柚子|未保存的改动/);
  assert.equal(s.calls.length,1);
});
test("stale or removed records never inherit a new scope on refresh",async t=>{
  const data=sample(),s=await setup(t,data);
  data.groups[0].members.shift();data.revision++;s.click("refresh");await tick();
  assert.match(s.txt(),/请选择一位群友/);assert.equal(s.input("member").value,"");assert.ok(!s.input("enabled"));
});
test("blocked users can only pause and clear, destructive operations need a second click",async t=>{
  const data=sample();
  Object.assign(data.groups[0].members[0],{blocked:true,reason:"成员已退出"});
  const s=await setup(t,data,writeBack);
  assert.match(s.txt(),/成员已退出/);assert.ok(!s.btn("preview"));assert.ok(s.input("enabled").disabled);
  s.click("pause");await tick();assert.equal(s.calls.at(-1).body.settings.enabled,false);
  assert.ok(!s.btn("pause"));assert.ok(s.input("enabled").disabled);
  for(const action of ["clearPreferences","clearMood","reset","forget"]) {
    s.click(action);s.click("keep");s.click(action);
    const count=s.calls.length;
    s.click("confirm");await tick();
    assert.equal(s.calls.length,count+1);
    assert.deepEqual(s.calls.at(-1).body,{action,group:a,person:p,confirm:true,revision:count+6});
  }
  assert.match(s.txt(),/忘记并关闭完成/);assert.doesNotMatch(s.txt(),/上次学习2月/);
});
test("stale preview after scope change and prior keyboard composition cannot expose its content",async t=>{
  const late=defer();
  const s=await setup(t,sample(),({method,initial})=>method==="GET"?structuredClone(initial):late.promise);
  s.click("sample",1);s.press(s.input("line"),"Enter",{isComposing:true});s.press(s.input("line"),"Enter",{keyCode:229});
  assert.equal(s.calls.length,1);
  s.press(s.input("line"),"Enter");assert.equal(s.calls.length,2);
  assert.equal(s.calls[1].body.action,"preview");assert.deepEqual(s.calls[1].body.event,{text:"我不喜欢开玩笑"});
  s.key("member",1);late.resolve({preview:true,view:view(),hint:"迟到的提示"});await tick();
  assert.doesNotMatch(s.txt(),/迟到的提示|试演结果/);
});
test("preview uses unsaved changes and shows a separate result, disappearing on edit",async t=>{
  const data=sample(),s=await setup(t,data,({method,initial})=>method==="GET"?structuredClone(initial):
    {preview:true,view:view(),hint:"<img src=x> 不要追问",reason:"已模拟",changed:true});
  s.key("followup","avoid");s.key("line"," 我喜欢简短的回复 ");s.click("preview");await tick();
  assert.deepEqual(s.calls[1].body,{action:"preview",revision:7,confirm:true,person:p,group:a,
    settings:{...enabled(),overrides:{...disabled().overrides,followup:"avoid"}},event:{text:"我喜欢简短的回复"}});
  assert.match(s.txt(),/试演结果 · 未保存/);assert.match(s.txt(),/不要追问/);assert.ok(!s.host.querySelector("img"));
  s.key("line","新的短句");assert.doesNotMatch(s.txt(),/试演结果/);assert.equal(s.calls.length,2);
  s.click("cancel");assert.equal(s.input("followup").value,"auto");
});
test("revision conflict keeps draft visible, disables blind overwrite and requires explicit reload",async t=>{
  const data=sample(),s=await setup(t,data,({method,initial})=>{
    if(method==="GET")return structuredClone(initial);
    throw Object.assign(new Error("conflict"),{status:409});
  });
  s.key("length","brief");s.click("save");await tick();assert.match(s.txt(),/别处改动/);
  assert.equal(s.input("length").value,"brief");assert.ok(s.btn("save").disabled);
  s.click("reload");s.click("keep");assert.equal(s.calls.length,2);
  data.revision++;data.groups[0].members[0].settings.overrides.length="detail";
  s.click("refresh");s.click("confirm");await tick();
  assert.equal(s.input("length").value,"detail");assert.doesNotMatch(s.txt(),/别处改动/);
});
test("failure to read back a change reports uncertainty, and auth loss removes private names",async t=>{
  const data=sample();
  const s=await setup(t,data,({initial})=>structuredClone(initial));
  s.key("length","brief");s.click("save");await tick();assert.match(s.txt(),/状态与操作不一致/);assert.ok(s.btn("save").disabled);
  s.ctx.rawReq=async()=>{throw {status:401};};s.click("refresh");await tick();
  assert.doesNotMatch(s.txt(),/柚子|晴空/);assert.match(s.txt(),/登录已过期/);
});
test("busy write cannot switch scope, double submit or redraw a released host",async t=>{
  const delayed=defer();
  const s=build(sample(),({method,initial})=>method==="GET"?structuredClone(initial):delayed.promise);
  const cleanup=await s.start();t.after(cleanup);s.key("preference",false);s.click("save");
  assert.ok(s.input("member").disabled);s.btn("save").click();assert.equal(s.calls.length,2);
  assert.equal(s.host._socialDirty(),true);
  cleanup();assert.equal(s.host._socialDirty,undefined);s.host.textContent="另一页面";delayed.resolve(sample());await tick();
  assert.equal(s.host.textContent,"另一页面");assert.equal(s.toasts.length,0);
});
test("late initial request cannot redraw a remounted host",async t=>{
  const late=defer(),s=build(sample(),()=>late.promise);
  const pending=s.start();
  const next=sample();next.groups[0].members[0].name="新选择";
  t.after(await mount(s.host,{...s.ctx,rawReq:async()=>next}));
  late.resolve(sample());await pending;assert.match(s.txt(),/新选择/);assert.doesNotMatch(s.txt(),/柚子/);
});
test("mood weakens and expires on visibility change without a new settings request",async t=>{
  const data=sample(),s=await setup(t,data);
  const tStart=Date.now();
  try {
    Date.now=()=>tStart+16*60000;
    s.document.dispatchEvent(new s.document.defaultView.Event("visibilitychange"));
    assert.match(s.txt(),/渐淡/);
    Date.now=()=>tStart+35*60000;
    s.document.dispatchEvent(new s.document.defaultView.Event("visibilitychange"));
    assert.doesNotMatch(s.txt(),/渐淡|余韵中/);assert.match(s.txt(),/平常/);assert.equal(s.calls.length,1);
  } finally {Date.now=realNow;}
});
const realNow=Date.now;
test("unsaved fresh members have no destructive controls and unavailable features lead to their scope",async t=>{
  const data=sample(),m=data.groups[0].members[1];m.configured=false;
  m.unavailable={preference:"请先允许本群的偏好功能。"};
  const s=await setup(t,data);s.key("member",1);
  assert.ok(s.btn("forget").disabled);assert.ok(s.btn("clearMood").disabled);
  s.key("enabled",true);s.key("emotion",true);
  assert.ok(!s.btn("save").disabled);assert.ok(s.input("preference").disabled);
  assert.ok(s.host.querySelector('a[href="#/persona#conversation-lab/preference"]'));
  assert.match(s.txt(),/请先允许本群/);
});
test("a different lab epoch permits forgetting the old page or starting anew but no partial clears",async t=>{
  const data=sample();const old=data.groups[0].members[1];old.configured=true;old.stale=true;
  const s=await setup(t,data,writeBack);s.key("member",1);
  assert.match(s.txt(),/旧记录未沿用/);
  for(const k of ["reset","clearMood","clearPreferences"])assert.ok(!s.btn(k));
  s.click("forget");s.click("confirm");await tick();assert.equal(s.calls.at(-1).body.action,"forget");
  assert.doesNotMatch(s.txt(),/旧记录未沿用/);assert.ok(s.btn("forget").disabled);
  old.stale=true;old.configured=true;data.revision++;s.click("refresh");await tick();
  s.key("enabled",true);s.key("relationship",true);s.click("save");await tick();
  assert.match(s.txt(),/设置已保存/);assert.doesNotMatch(s.txt(),/旧记录未沿用/);
});
test("wrong response revision or unchanged records do not qualify as successful clearing",async t=>{
  const data=sample();const s=await setup(t,data,({initial,method})=>{
    if(method==="POST")initial.revision++;
    return structuredClone(initial);
  });
  s.click("clearMood");s.click("confirm");await tick();
  assert.match(s.txt(),/状态与操作不一致/);
  assert.ok(s.input("member").disabled);assert.ok(s.btn("forget").disabled);
});
test("an unavailable previously enabled feature can still be turned off while preserving valid controls",async t=>{
  const data=sample(),m=data.groups[0].members[0];m.unavailable={emotion:"这项已暂停"};m.reason=m.unavailable.emotion;
  const s=await setup(t,data,writeBack);s.key("length","detail");assert.ok(s.btn("save").disabled);
  s.key("emotion",false);assert.ok(s.input("emotion").disabled);s.click("save");await tick();
  assert.equal(s.calls.at(-1).body.settings.emotion,false);
  assert.equal(s.calls.at(-1).body.settings.overrides.length,"detail");
});
test("DOM → persisted settings → reopened store → real adapter → confirmed learning → forgetting, using only synthetic event data",async t=>{
  const parent=fs.realpathSync(os.tmpdir());
  const dir=fs.mkdtempSync(path.join(parent,"ten-bonds-ui-"));
  t.after(()=>{
    assert.equal(fs.realpathSync(dir),dir);
    assert.equal(path.dirname(dir),parent);
    assert.match(path.basename(dir),/^ten-bonds-ui-[a-zA-Z0-9]+$/);
    fs.rmSync(dir,{recursive:true});
  });
  const hash=input=>createHash("sha256").update(input).digest("hex");
  const group=a,key="group:"+group.toLowerCase(),sessionKey="agent:main:qqbot:"+key,sender="E".repeat(32);
  const person=hash(JSON.stringify(["default",sessionKey,sender]));
  const source={group,person,sender,sessionKey,labEpoch:0,kind:"group",admitted:true,ordinary:true,
    ownText:true,addressed:true,guarded:false,quoted:false,stage:"before"};
  const clock={at:t0};const now=()=>clock.at;
  const put=(file,value)=>fs.writeFileSync(path.join(dir,file+".json"),JSON.stringify(value),{mode:0o600});
  const records=()=>fs.readdirSync(dir,{recursive:true}).map(n=>path.join(dir,n)).filter(k=>fs.statSync(k).isFile())
    .map(f=>fs.readFileSync(f,"utf8")).join("\n");
  put("gate-state",{scenes:{version:1,valid:true,exists:false,updatedAt:0,scannedAt:t0,supportedGroups:[key]},selfOptOut:{}});
  put("humanlike",{enabled:true});put("params",{});
  put("conversation-lab",{version:1,revision:1,settings:{...defaults(),enabled:true,groups:[group]},overrides:{},lifeEpoch:0});
  put("conversation-observed",{version:1,at:t0,people:{[person]:{group,alias:hash(sender),epoch:0,at:t0,state:{},inferred:"new",used:{}}},recent:[]});
  const create=()=>createSocialStore({dir,gatewayStart:()=>({pid:process.pid,startedAt:t0-1000}),now,
    listGroups:()=>[{key,name:"春游社"}],aliases:()=>({[sender]:"小梅"})});
  const request=({method,body})=>method==="GET"?create().view():create().change(body);
  const s=await setup(t,sample(),request);assert.match(s.txt(),/小梅/);assert.match(s.txt(),/未启用/);
  assert.ok(s.btn("forget").disabled);
  s.key("enabled",true);s.key("relationship",true);s.key("preference",true);s.key("emotion",true);
  s.key("emotionMinutes","10");s.key("banter","avoid");
  const before=records();
  s.key("line","我喜欢简短的回复");s.click("preview");await tick();
  assert.match(s.txt(),/试演结果 · 未保存/);assert.match(s.txt(),/已学到 · 简短些/);
  assert.equal(records(),before);
  s.click("save");await tick();
  assert.match(s.txt(),/设置已保存/);assert.match(s.txt(),/网关未接入/);
  const current=(await create().view()).groups[0].members[0];
  assert.equal(current.settings.emotionMinutes,10);assert.equal(current.settings.overrides.banter,"avoid");
  assert.equal(current.configured,true);
  const reloaded=await setup(t,sample(),request);
  assert.equal(reloaded.input("emotionMinutes").value,"10");
  assert.equal(reloaded.input("banter").value,"avoid");assert.doesNotMatch(reloaded.txt(),/已学到 · 简短些/);
  const adapter=createSocialAdapter({dir,now,isAuthorized:()=>true});t.after(()=>adapter.stop());
  assert.equal(await adapter.scan(),true);
  reloaded.click("refresh");await tick();assert.match(reloaded.txt(),/网关已读取/);
  for(const phrase of ["我喜欢简短的回复","我今天好开心"]) {
    clock.at+=100;
    const id=hash(phrase),{token}=adapter.before({...source,id,text:phrase});
    assert.ok(token);
    assert.equal(await adapter.confirmed({...source,id,stage:"confirmed",delivered:true},token),true);
  }
  const note=adapter.before({...source,id:hash("later"),text:"今天天气很好"}).hint;
  assert.match(note,/简短/);assert.doesNotMatch(records(),/我喜欢简短的回复|我今天好开心/);
  reloaded.click("refresh");await tick();
  assert.match(reloaded.txt(),/已学到 · 简短些/);assert.match(reloaded.txt(),/轻快 · 余韵中/);
  assert.match(reloaded.txt(),/相处 1 天 · 聊过 2 轮/);
  reloaded.click("clearMood");reloaded.click("confirm");await tick();
  assert.doesNotMatch(reloaded.txt(),/轻快 · 余韵中/);assert.match(reloaded.txt(),/已学到 · 简短些/);
  reloaded.click("pause");await tick();
  assert.match(reloaded.txt(),/已暂停/);assert.doesNotMatch(reloaded.txt(),/相处 0 天|已学到 · 简短些/);
  assert.equal(adapter.before({...source,id:hash("late"),text:"我想静一静"}).hint,"");
  put("conversation-lab",{version:1,revision:2,settings:{...defaults(),enabled:true,groups:[group]},overrides:{[person]:{epoch:1,optOut:false,relationship:"auto"}},lifeEpoch:0});
  put("conversation-observed",{version:1,at:now(),people:{[person]:{group,alias:hash(sender),epoch:1,at:now(),state:{},inferred:"new",used:{}}},recent:[]});
  reloaded.click("refresh");await tick();
  assert.match(reloaded.txt(),/旧记录未沿用/);assert.ok(!reloaded.btn("reset"));
  assert.ok(!reloaded.btn("forget").disabled);
  reloaded.click("forget");reloaded.click("confirm");await tick();
  assert.equal((await create().view()).groups[0].members[0].configured,false);
  assert.equal(await adapter.scan(),true);
  assert.ok(reloaded.btn("clearPreferences").disabled);assert.equal(reloaded.input("banter").value,"auto");
});

test("foreground recheck detects a changed group scene and never writes preferences",async t=>{
  const data=sample();
  data.runtime={connected:true,readAt:t0-50,revision:7,applied:true};
  data.groups[0].members[0].active=true;
  data.groups[0].scene={state:"open",until:t0+300000};
  const s=await setup(t,data,null,{groupKey:"group:"+a.toLowerCase(),personId:p});
  const status=()=>s.host.querySelector(".sg-who .sg-badge").textContent;
  const visibility=hidden=>{
    Object.defineProperty(s.document,"hidden",{configurable:true,value:hidden});
    s.document.dispatchEvent(new s.document.defaultView.Event("visibilitychange"));
  };
  assert.equal(status(),"已就绪");
  for(const mode of ["mention","open"]){
    visibility(true);
    data.groups[0].scene.state=mode;
    visibility(false);
    await tick();
    assert.equal(status(),mode==="mention"?"本群暂缓":"已就绪");
  }
  assert.deepEqual(s.calls.map(x=>x.method),["GET","GET","GET"]);
});

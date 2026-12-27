import {parseHTML} from "linkedom";
import {installRehearsal,exposeHumanDraft} from "../public/persona-rehearsal.js";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {keys,defaults} from "../conversation-lab.mjs";
import {comparison,defaultCase,evaluate,groupScene,behaviorNames} from "../public/persona-rehearsal-rules.js";
import {morningGuide} from "../public/heartbeat-view.js";
import * as language from "../public/persona-rehearsal-language.js";
import {classifyTurn} from "../patches/qq-conversation-2026.12.3/conversation-policy.mjs";
import {direction} from "../patches/qq-conversation-2026.12.3/conversation-etiquette.mjs";

// Only synthetic identities, messages and controlled clock values enter these scenarios.
const id='a'.repeat(32), g='group:'+id, gid='b'.repeat(32), secondary='group:'+gid;
const optout='c'.repeat(32).toUpperCase();
const now=Date.UTC(2026,11,26,6); // 14:00 UTC+8 for simulation
const server=fs.readFileSync(new URL("../server.mjs",import.meta.url),"utf8");
const src=server.match(/const HL_DEFAULTS = (\{[\s\S]*?\n\});/)[1];
const defaultsHL=JSON.parse(JSON.stringify(vm.runInNewContext("("+src+")",{}, {timeout:100})));
function fixture(){
  const h=structuredClone(defaultsHL);
  Object.assign(h,{enabled:true,perGroup:{[g]:{enabled:true},[secondary]:{enabled:true,mood:false,followup:false}},optOut:{[optout]:["mood"]}});
  Object.assign(h.proactive,{mode:"heartbeat",quietThresholdMin:60,heartbeatIntervalMin:25,perGroupDailyCap:5,triggerProbability:.3});
  Object.assign(h.c2c,{enabled:true});
  h.c2cProactive.enabled=true;
  h.applyToMain.enabled=true;
  h.applyToPrivate.enabled=true;
  const lab=defaults();
  Object.assign(lab,{enabled:true,private:true,groups:[id.toUpperCase()]});
  const groups=[{id:id.toUpperCase(),name:"示例群甲"},{id:gid.toUpperCase(),name:"示例群乙",blockedFeatures:["emotion","recall","story"]}];
  const all=groups.map(({id,name})=>({key:'group:'+id.toLowerCase(),name}));
  const live={stateUnknown:false,running:true,gateInstalled:true,hints7d:17,lastHintText:"今天",scope:"群和私聊"};
  return {
    human:{params:h,stored:structuredClone(h),defaults:defaultsHL,consumers:true,requires:{},suggestions:{}},
    lab:{revision:8,settings:lab,status:{installed:true,humanlike:true,privateBlockedFeatures:[],privateBlocked:false,privateEnabled:true,privateOptOut:false},people:[],recent:[],groups},
    fun:{params:{enabled:false,optOut:{},killPhrase:"星野正经点",killOwnerOnly:true,optOutAllPhrase:"别整我"}},
    scenes:{version:1,ready:true,now,groups:{[g]:{mode:"normal",night:true,quietUntil:0},[secondary]:{mode:"mention",night:false,quietUntil:0}},available:all},
    runtime:{live,features:{},heartbeat:{now,available:true,groups:all.map(x=>({...x,available:true,inScope:true,fresh:true})),private:{available:true,fresh:true}},c2c:{ownerConfigured:true,features:{},installed:true,loadFailed:false,optedOut:false,proactive:{optedOut:false,exitKnown:true,unanswered:0,paused:false,circuit:{open:false}}}}
  };
}


const min=60000;
function calc(data,opts={}) {
  const s={...defaultCase(),scope:g,silence:300,mode:"idle",actor:"member",...opts};
  const {saved}=comparison(data);
  return evaluate(saved,s);
}
function message(data,text,opts={}){
  return calc(data,{text,mode:"text",...opts});
}
function prepare(){
  const data=fixture();
  data.scenes.groups[g].night=false;
  return data;
}
const atClock=t=>String(t).padStart(2,"0")+":00";
const quiet=(hour,a,b)=>a===b?false:a<b?hour>=a&&hour<b:hour>=a||hour<b;

test("60 / 30 minutes compared with a 45-minute pause without mutating either source",()=>{
  const d=prepare(), before=structuredClone(d);
  const patch={proactive:{quietThresholdMin:30}};
  const {saved,draft}=comparison(d,[{before:d.human.params,name:"主动搭话",patch}]);
  const s={...defaultCase(),scope:g,mode:"idle"};
  assert.equal(evaluate(saved,s).headline.title,"还差 15 分钟");
  assert.equal(evaluate(draft,s).rows.silence.title,"满足冷场条件");
  assert.equal(evaluate(draft,s).pro.prob,.3);
  assert.deepEqual(d,before);
  assert.deepEqual(patch,{proactive:{quietThresholdMin:30}});
});
test("Draft group and exit replacements remove old switches and preserve unrelated limits",()=>{
  const d=prepare(),base=d.human.params;
  const {saved,draft}=comparison(d,[{before:base,name:"拟人化",patch:{perGroup:{[secondary]:{enabled:true},[g]:null},optOut:{[optout]:null}}}]);
  assert.equal(saved.h.perGroup[secondary].mood,false);
  assert.equal(draft.h.perGroup[secondary].mood,undefined);
  assert.equal(draft.h.perGroup[g],undefined);
  assert.equal(draft.h.optOut[optout],undefined);
  assert.equal(saved.h.optOut[optout][0],"mood");
  assert.deepEqual(draft.h.proactive,base.proactive);
});
test("Stale lab revisions, validation errors and concurrent humanlike settings are surfaced",()=>{
  const d=prepare(),base=structuredClone(d.human.params), lab=structuredClone(d.lab.settings);
  d.human.params.proactive.dailyCap=7;
  lab.enabled=false;
  const r=comparison(d,[{before:base,name:"主动搭话",patch:{proactive:{quietThresholdMin:100}}},
    {before:d.lab.settings,lab,name:"实验室",revision:4,invalid:true}]);
  assert.equal(r.notices.length,3);assert.equal(r.draft.lab.enabled,false);
  assert.equal(r.saved.lab.enabled,true);
});
test("No execution claim for missing metadata",()=>{
  const d=prepare();d.runtime.heartbeat.available=null;d.runtime.heartbeat.groups[0].available=null;
  assert.equal(calc(d).headline.tone,"maybe");
  d.runtime.heartbeat.available=false;
  assert.equal(calc(d).rows.heartbeat.tone,"maybe","aggregate cannot speak for the selected group");
  d.runtime.heartbeat.groups[0].available=false;
  assert.equal(calc(d).rows.heartbeat.tone,"stop");
  d.runtime.heartbeat.available=true;d.runtime.heartbeat.groups[0].available=null;
  assert.equal(calc(d).rows.heartbeat.tone,"maybe");
  d.runtime.heartbeat.private.available=null;
  assert.equal(calc(d,{scope:"private"}).rows.heartbeat.tone,"maybe");
  assert.equal(calc({}).headline.tone,"maybe");
});
test("The same settings render for any client timezone. Quiet conditions include start and exclude end",()=>{
  for(const [a,b] of [[23,8],[1,8],[7,18],[16,1],[0,9]])for(let h=0;h<24;h++){
    const d=prepare();
    Object.assign(d.human.params.proactive,{quietHoursStart:a,quietHoursEnd:b});
    assert.equal(calc(d,{time:atClock(h)}).rows.quiet.tone==="stop",quiet(h,a,b));
  }
});
test("Group preset overrides are projected in UTC+8, with expiry independent of the host timezone",()=>{
  const d=prepare();
  const s={...defaultCase(),scope:g};
  const scene=d.scenes.groups[g];
  Object.assign(scene,{mode:"friends",night:true,quietUntil:now+min});
  assert.equal(groupScene(d.scenes,s).mention,true);
  assert.equal(groupScene(d.scenes,{...s,time:"14:01"}).mention,false);
  assert.equal(groupScene(d.scenes,{...s,time:"22:59"}).title,"熟人群");
  assert.equal(groupScene(d.scenes,{...s,time:"23:00"}).mention,true);
  assert.equal(groupScene(d.scenes,{...s,day:1,time:"07:59"}).mention,true);
  assert.equal(groupScene(d.scenes,{...s,day:1,time:"08:00"}).mention,false);
  scene.mode="mention";
  assert.equal(calc(d).rows.sceneGate.tone,"stop");
  assert.equal(message(d,"今天放假了。").rows.replyGate.tone,"stop");
  for(const opts of [{target:"self"},{target:"quote"}])
    assert.equal(message(d,"今天放假了。",opts).rows.replyGate,undefined);
  assert.equal(message(d,"星野，今天放假了。").rows.replyGate,undefined);
  assert.equal(message(d,"今天放假了。",{target:"quote"}).rows.input.tone,"stop");
  d.human.params.perGroup[g].enabled=false;
  assert.equal(message(d,"星野，今天放假了。").lab.headline.tone,"stop");
});
test("The saved mode, group disable, global disable and limit zero all beat an enabling override",()=>{
  for(const change of [
    h=>h.enabled=false,h=>h.perGroup[g].enabled=false,h=>h.perGroup[g].proactive=false,
    h=>h.proactive.mode="off",h=>h.proactive.perGroupDailyCap=0,h=>h.proactive.triggerProbability=0]){
    const d=prepare();d.human.params.perGroup[g].proactive=true;
    change(d.human.params);
    assert.equal(calc(d).pro.headline.tone,"stop");
  }
});
test("Group passive and heartbeat take different input channels. Never apply group probability to DM",()=>{
  const d=prepare();
  d.human.params.proactive.mode="passive";
  assert.equal(calc(d).pro.headline.tone,"stop");
  assert.equal(message(d,"说起露营。").pro.headline.tone,"info");
  assert.equal(message(d,"说起露营。",{target:"self"}).pro.headline.tone,"stop");
  assert.equal(message(d,"说起露营。",{actor:"proactive"}).pro.headline.tone,"stop");
  d.human.params.proactive.triggerProbability=0;
  assert.equal(calc(d,{scope:"private"}).pro.prob,null);
  assert.equal(calc(d,{scope:"private"}).pro.headline.tone,"info");
  d.human.params.proactive.mode="heartbeat";
  assert.equal(message(d,"说起露营。").pro.headline.tone,"stop");
});
test("Classification and address direction agree with the published text recognizers",()=>{
  const corpus=["小陈，楼下见！","小星野，喝奶茶啦","@小雨，今天别损我了。","好久没上线了","今天真累，我只想吐槽。","API 报错",
    "星野今天晚安","😀","请帮我把文件发到群里","我想听你讲讲","好，拜拜","我出石头","请重启","想喝咖啡","星野，猜拳",
    "明天想去露营","星野，我从今天开始叫你宝贝。","我家的猫跑了","好久没见你了。","🎁你们俩，慢点","老王，你又迟到了吧哈哈哈",
    "周\u200b末","你觉得呢？","我只是来告诉大家","星野别玩梗","系统异常","授权","好的～","ＲＰＳ", "why?","今天很开心"];
  for(const text of corpus) {
    assert.deepEqual(language.classifyTurn(text),classifyTurn(text));
    for(const kind of ["group","private"])for(const target of ["self","ordinary","other"]){
      const v={text,kind,target};
      assert.equal(direction(v),language.direction(v));
    }
  }
});

test("all sixteen behaviors have a representative synthetic turn",()=>{
  const scenarios={
    recall:{text:"周末又想去露营了。",prior:"recall"},
    selective:{text:"大家先去吧。"},
    interrupt:{text:"说错了，是柠檬茶。",prior:"interrupt"},
    emotion:{text:"今天也很开心。",target:"self",prior:"emotion"},
    relationship:{text:"今天终于放假了。"},
    nook:{text:"我也准备钻被窝了。",prior:"nook",dm:true},
    style:{text:"终于赶上最后一班车了！"},
    closing:{text:"晚安。"},
    nickname:{text:"以后叫我小雨。",target:"self"},
    preference:{text:"今天想喝奶茶。",target:"self",prior:"preference"},
    reunion:{text:"冒个泡，大家晚上好。",prior:"reunion"},
    story:{text:"上次说的比赛，我拿了第一名！",prior:"story"},
    listen:{text:"今天真累，我只想吐槽。",target:"self"},
    boundary:{text:"今天别损我了。"},
    audience:{text:"小陈，你又把闹钟按掉了吧哈哈哈。"},
    rps:{text:"星野，猜拳，我出石头。"}
  };
  assert.deepEqual(Object.keys(scenarios).sort(),keys.slice().sort());
  assert.deepEqual(Object.keys(behaviorNames).sort(),keys.slice().sort());
  for(const key of keys){
    const d=prepare(),c=scenarios[key],target=c.target??"ordinary",dm=!!c.dm;
    for(const [name,value] of Object.entries(d.lab.settings.features))
      Object.assign(value,{enabled:key===name,cooldownMin:0,probability:100});
    const result=message(d,c.text,{scope:dm?"private":g,target,prior:c.prior||"none"});
    assert.ok(result.lab.candidates.includes(key),JSON.stringify({key,result:result.lab.featureRows[key]}));
  }
});
test("Each lab behavior honors off, probability zero, cooldown, membership and unknown history",()=>{
  const d=prepare(),text="今天天气不错。";
  for(const key of keys){
    const row=()=>message(d,text,{scope:key==="nook"?"private":g}).lab.featureRows[key];
    const f=d.lab.settings.features[key];
    f.enabled=false;assert.equal(row().title,"这项已关",key);
    f.enabled=true;f.probability=0;assert.match(row().title,/0%/,key);
    f.probability=100;f.cooldownMin=10;
  }
  assert.equal(message(d,text,{cooldown:null}).lab.featureRows.style.tone,"maybe");
  assert.equal(message(d,text,{cooldown:9}).lab.featureRows.style.tone,"stop");
  assert.equal(message(d,text,{cooldown:10}).lab.featureRows.style.tone,"pass");
  assert.equal(message(d,text,{scope:"private"}).lab.featureRows.selective.tone,"idle");
  assert.equal(message(d,text,{scope:g}).lab.featureRows.nook.tone,"idle");
  assert.equal(message(d,text,{scope:secondary}).rows.labScope.tone,"stop");
});
test("Blocked scope, private opt-out and per-group legacy feature mappings cannot be bypassed",()=>{
  const d=prepare(),text="晚安。";
  d.lab.settings.groups.push(secondary.slice(6));
  d.scenes.groups[secondary].mode="normal";
  const featureRows=message(d,text,{scope:secondary}).lab.featureRows;
  for(const key of ["emotion","story","recall"])assert.equal(featureRows[key].tone,"stop");
  assert.equal(message(d,text,{actor:optout}).lab.featureRows.emotion.tone,"stop");
  d.human.params.c2c.enabled=false;d.human.params.applyToPrivate.enabled=false;
  assert.equal(message(d,text,{scope:"private"}).rows.labScope.tone,"stop");
  d.human.params.applyToPrivate.enabled=true;
  assert.equal(message(d,text,{scope:"private"}).rows.labScope.tone,"pass");
  d.lab.status.privateOptOut=true;
  assert.equal(message(d,text,{scope:"private"}).rows.personal.tone,"stop");
  d.lab.status.privateOptOut=null;
  assert.equal(message(d,text,{scope:"private"}).rows.personal.tone,"maybe");
  d.runtime.c2c.proactive.optedOut=true;
  assert.equal(calc(d,{scope:"private"}).rows.exitPro.tone,"stop");
  d.runtime.c2c.proactive.exitKnown=false;d.runtime.c2c.proactive.optedOut=false;
  assert.equal(calc(d,{scope:"private"}).rows.exitPro.tone,"maybe");
});
test("Plain text, real commands, opt-outs, reserved words and unknown states fail closed",()=>{
  const d=prepare();
  for(const text of ["", " 带空格","多\n行","<a>", "今天".repeat(130),"别拟人","技术模式","星野正经点","今天聊医疗"]){
    const r=message(d,text);
    assert.equal(r.rows.input.tone,"stop",text);
    assert.deepEqual(r.lab.candidates,[]);
  }
  assert.equal(message(d,"npm 运行失败。").rows.tech.tone,"stop");
  assert.equal(message(d,"明天见。",{actor:"unknown"}).rows.personal.tone,"maybe");
  assert.equal(message(d,"明天见。",{actor:"all"}).lab.headline.tone,"stop");
  assert.equal(message(d,"明天见。",{actor:"lab"}).lab.headline.tone,"stop");
  assert.equal(message(d,"明天见。",{actor:"proactive"}).lab.headline.tone,"info");
});
test("Behavior-specific conditions distinguish a hint, tracking, a protected turn and a real reply",()=>{
  const d=prepare();
  assert.equal(message(d,"奶茶我喜欢少糖。",{target:"self"}).lab.featureRows.preference.tone,"info");
  assert.equal(message(d,"今天喝奶茶。",{target:"self",prior:"preference",cooldown:60}).lab.featureRows.preference.tone,"pass");
  assert.equal(message(d,"今天别损我了。").lab.featureRows.boundary.tone,"pass");
  assert.equal(message(d,"星野，今天真的很累，我只想吐槽。").lab.featureRows.listen.tone,"pass");
  assert.equal(message(d,"星野，今天想喝奶茶吗？").lab.featureRows.style.tone,"idle");
  assert.equal(message(d,"星野，清空猜拳战绩").lab.featureRows.rps.tone,"info");
  assert.equal(message(d,"我出石头。",{prior:"rps"}).lab.featureRows.rps.tone,"info");
  d.lab.settings.features.rps.probability=0;
  assert.equal(message(d,"星野，清空猜拳战绩").lab.featureRows.rps.tone,"info");
  assert.equal(message(d,"星野，猜拳。").lab.featureRows.rps.tone,"stop");
  assert.equal(message(d,"今天也很开心。",{prior:"emotion",cooldown:20}).lab.featureRows.emotion.tone,"pass");
  d.lab.settings.emotionMinutes=10;
  assert.equal(message(d,"今天也很开心。",{prior:"emotion",cooldown:20}).lab.featureRows.emotion.tone,"idle");
  d.human.params.c2cMerge.enabled=true;
  assert.equal(message(d,"晚上想喝奶茶。",{scope:"private"}).lab.featureRows.interrupt.tone,"idle");
});
test("Projection does not sample, infer a reply, leak the sentence, or change the underlying settings",()=>{
  const d=prepare(), frozen=JSON.stringify(d);
  const text="case-000192";
  const old=Math.random;Math.random=()=>{throw Error("Unexpected random draw")};
  try{
    for(const scope of ["private",g,secondary]){
      const out=message(d,text,{scope});
      assert.equal(JSON.stringify(out).includes(text),false);
      assert.equal(Object.hasOwn(out,"reply"),false);
    }
    assert.equal(JSON.stringify(d),frozen);
  }finally{Math.random=old}
});


test("Only current supported groups inherit a normal preset. Unsupported groups and stale application stay unknown",()=>{
  const d=prepare();
  delete d.scenes.groups[g];
  assert.equal(calc(d).rows.scene.tone,"info");
  d.scenes.applied=false;
  assert.equal(calc(d).rows.scene.tone,"maybe");
  d.scenes.applied=true;d.scenes.ready=false;
  assert.equal(calc(d).rows.scene.tone,"maybe");
  d.scenes.ready=true;d.scenes.available=[];
  assert.equal(calc(d).rows.scene.tone,"maybe");
  assert.equal(calc(d).pro.headline.tone,"maybe");
  d.runtime.heartbeat.groups[0].available=null;
  assert.equal(calc(d).rows.heartbeat.tone,"maybe");
});


test("the private projection respects missing owner configuration without disabling group rules",()=>{
  const d=prepare();
  d.runtime.c2c.ownerConfigured=false;
  for(const mode of ["text","idle"]){
    const r=calc(d,{mode,scope:"private"});
    assert.equal(r.headline.tone,"stop");
    assert.match(r.rows.gate.note,/HOSINO_OWNER_OPENID/);
    assert.equal(r.rows.heartbeat.tone,"maybe");
    assert.equal(calc(d,{mode,scope:g}).rows.gate.tone,"info");
  }
});
function setup(opts={}){
  const f=fixture();
  f.scenes.groups[g]={mode:"normal",night:false,quietUntil:0};
  Object.assign(f.human.params.morning,{enabled:true,mode:"heartbeat",windowStartHour:8,heartbeatHour:5,windowEndHour:11,habitMinDays:0},opts);
  const examine=(time,word=null)=>evaluate(comparison(f).saved,{...defaultCase(),actor:"member",scope:g,time,mode:word===null?"idle":"text",text:word??""}).rows.morning;
  return {f,examine};
}
test("Morning active interval starts at the later setting and is exclusive at the end",()=>{
  for(const [windowStartHour,heartbeatHour,start] of [[8,5,8],[5,9,9],[7,7,7]]){
    const {f,examine}=setup({windowStartHour,heartbeatHour});
    const morning=f.human.params.morning, at=h=>String(h).padStart(2,"0")+":00";
    assert.ok(morningGuide(morning).includes(at(start)));
    assert.equal(examine(at(start-1)).tone,"stop");assert.match(examine(at(start)).title,/可主动/);
    assert.match(examine("10:59").title,/可主动/);assert.equal(examine("11:00").tone,"stop");
  }
});
test("Early greeting checks stay separate from incoming greeting recognition and the cap",()=>{
  const {f,examine}=setup({windowStartHour:6,heartbeatHour:8});
  assert.equal(examine("07:00").tone,"stop");
  assert.match(examine("07:00","大家早安！").title,/早安用语/);
  for(const text of ["早餐","早点睡","起太早了"])assert.match(examine("07:00",text).title,/未识别/);
  f.scenes.groups[g].night=true;assert.match(examine("07:00").title,/仅点名/);assert.match(examine("08:00").title,/可主动/);
  f.human.params.morning.perGroupDailyCap=0;assert.match(examine("08:01").title,/上限为 0/);
  assert.match(morningGuide(f.human.params.morning),/暂停/);
});
test("Unconfirmed delivery pauses only the current day of the intended scene",()=>{
 const f=fixture();Object.assign(f.runtime.heartbeat.groups[0],{key:g,retryHold:true});
 const q=comparison(f).saved;
 const trial=(day)=>evaluate(q,{...defaultCase(),scope:g,mode:"idle",time:"12:00",day});
 assert.equal(trial(0).rows.retryHold.tone,"stop");assert.equal(trial(1).rows.retryHold,undefined);
 assert.equal(evaluate(q,{...defaultCase(),scope:"private",mode:"idle",day:0}).rows.retryHold,undefined);
});
test("Empty interval is clearly blocked even with a previously stored schedule",()=>{
  const {f,examine}=setup({heartbeatHour:11});const m=f.human.params.morning;
  assert.match(examine("11:00").title,/没有有效/);
  assert.match(morningGuide(m),/没有可用/);
});

test("the local trial reads only configuration and never submits examples or drafts",async()=>{
  const {document,window}=parseHTML('<html><body><main data-t="persona"><div class="xy-persona-head"><button data-recheck>刷新</button></div><section><div id="edit"></div></section></main><aside></aside></body></html>');
  const root=document.querySelector("main"),editor=root.querySelector("section"),host=document.querySelector("aside");
  const d=prepare(),reads=[],finished=Promise.withResolvers();
  const paths=new Map([["/api/fun/humanlike",d.human],["/api/fun/conversation-lab",d.lab],["/api/fun/params",d.fun],
    ["/api/fun/humanlike/runtime",d.runtime],["/api/fun/group-scenes",d.scenes]]);
  const request=async(...args)=>{reads.push(args);return structuredClone(paths.get(args[1]))};
  const sheet=(html,bind)=>{
    host.innerHTML=html;
    const form=host.querySelector(".pr-input"),query=form.querySelectorAll.bind(form);
    // LinkeDOM does not include the browser constraint validation API.
    form.querySelectorAll=selector=>{
      const fields=query(selector);
      for(const field of fields)if(field.hasAttribute("data-case")&&!field.validity)
        Object.defineProperty(field,"validity",{value:{badInput:false,valid:true}});
      return fields;
    };
    const close=()=>true;
    close.markSaved=finished.resolve;
    bind(host,close);
  };
  exposeHumanDraft(editor,"edit","proactive",()=>({before:d.human.params,name:"主动搭话",patch:{proactive:{quietThresholdMin:30}}}));
  installRehearsal(root,{request,sheet,jump:()=>assert.fail("unexpected navigation")});
  editor.querySelector("[data-rehearse]").click();
  await finished.promise;
  assert.deepEqual(reads,[...paths.keys()].map(k=>["GET",k]));
  assert.match(host.querySelector('[data-rule="silence"]').textContent,/还差 15 分钟.*满足冷场条件/);
  host.querySelector('[data-action="text"]').click();
  const input=host.querySelector("#pr-example");
  input.value="local-only <img> 123";
  input.dispatchEvent(new window.Event("input",{bubbles:true}));
  assert.match(host.querySelector('[data-rule="input"]').textContent,/仅支持单条纯文字/);
  assert.equal(host.querySelector("img"),null);
  assert.doesNotMatch(host.querySelector(".pr-out").textContent,/local-only/);
  host.querySelector('[data-action="reset"]').click();
  assert.deepEqual(reads,[...paths.keys()].map(k=>["GET",k]));
  assert.equal(d.human.params.proactive.quietThresholdMin,60);
});

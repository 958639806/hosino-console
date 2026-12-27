import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseHTML} from "linkedom";

const app=readFileSync(new URL("../public/app.js",import.meta.url),"utf8");
function between(from,to){
  const i=app.indexOf(from), j=app.indexOf(to,i+from.length);
  assert.ok(i>=0 && j>i,from+" not found");
  return app.slice(i,j);
}

// Exercise the actual renderer and refresh callback with synthetic states, without booting the app.
const setup=new Function("root","saved","state",[
  '"use strict";',
  between("const C2C_KEYS = ", "function hlModeSummary("),
  `const H0=c2cEnsure(saved), H=structuredClone(H0), d={params:H0,c2cConsumers:true};
   let RT=state.c2c,rtAll=state,refresh;
   const hlLink=(k,label)=>'<a data-jump="'+k+'">'+label+'</a>', esc=s=>String(s).replaceAll("<","&lt;");
   const hlScrub=String, only="",tab="",v={}, followContext=()=>"",hbPanel=()=>'<section data-hbev="private"></section>';
   const bindHeartbeat=(_root,_saved,_read,setRuntime)=>{refresh=setRuntime;};`,
  between("  let c2cOpen = ", "  const hlPanes = "),
  between("  function refreshPrivateChoices()", '  root.addEventListener("hl-reveal"'),
  `root.innerHTML=c2cHtml();
   return {root,H,H0,refresh};`
].join("\n"));

const on=()=>({enabled:true,c2c:{enabled:true},c2cProactive:{enabled:true,dailyCap:1}});
const model=(flags={},overrides={},evidence={})=>({
  c2c:{ownerConfigured:true,installed:true,optedOut:false,loadFailed:false,features:{c2cProactive:{status:"idle"}},
       proactive:{exitKnown:true,optedOut:false,paused:false,resumePending:false,...flags},...overrides},
  heartbeat:{private:evidence}
});
function view(saved=on(),rt=model()){
  const root=parseHTML("<html><body><main></main></body></html>").document.querySelector("main");
  const result=setup(root,saved,rt);
  const q=selector=>root.querySelector(selector);
  return {...result,q,badge:()=>q('[data-c2c-status="c2cProactive"]').textContent,
    pause:()=>q("[data-c2c-pauses]").textContent,button:()=>q("[data-c2c-resume]")};
}

test("resume follows the saved parent switches, not an unsaved re-enable",()=>{
  for(const patch of [{enabled:false},{c2c:{enabled:false}},{c2cProactive:{enabled:false}}]){
    const v=view({...on(),...patch},model({paused:true}));
    assert.equal(v.button(),null);
    Object.assign(v.H,on());
    v.refresh(model({paused:true,resumePending:true}));
    assert.match(v.pause(),/重新启用/);
    assert.match(v.badge(),/草稿未保存/);
    assert.doesNotMatch(v.pause(),/分钟内生效/);
    assert.equal(v.button(),null);
  }
});

test("private opt-outs and unavailable state do not expose a misleading resume action",()=>{
  const v=view(on(),model({paused:true}));
  assert.ok(v.button());
  for(const state of [model({paused:true,optedOut:true}),model({paused:true},{optedOut:true})]){
    v.refresh(state);
    assert.equal(v.button(),null);
    assert.match(v.pause(),/退出/);
    assert.match(v.badge(),/退出/);
    assert.ok(v.q('[data-c2c-jump="c2cProactive"] [data-jump="optout"]'));
  }
  v.refresh(model({paused:true,exitKnown:false}));
  assert.equal(v.button(),null);
  assert.match(v.pause(),/尚未确认/);
  v.refresh({heartbeat:{private:{}}});
  assert.equal(v.q("#c2c").dataset.c2c,"unverified");
  assert.match(v.badge(),/暂不可用/);
  assert.equal(v.button(),null);
  assert.doesNotMatch(v.root.textContent,/主人已退出|连续未获回复/);
});

test("unknown delivery, circuit and unanswered pauses remain distinct",()=>{
  const v=view();
  v.refresh(model({paused:true,circuit:{open:true,until:"15:10"}},{},{retryHold:true}));
  assert.match(v.badge(),/送达未确认/);
  assert.match(v.pause(),/15:10/);
  assert.ok(v.button(),"the unanswered count can be cleared independently");
  v.refresh(model({paused:true,resumePending:true},{},{retryHold:true}));
  assert.equal(v.button(),null);
  assert.match(v.pause(),/等待网关处理/);
  v.refresh(model({},{},{retryHold:true}));
  assert.match(v.badge(),/今天暂停/);
  v.refresh(model({circuit:{open:true}}));
  assert.match(v.badge(),/暂时停发/);
  v.refresh(model());
  assert.equal(v.pause(),"");
  assert.match(v.badge(),/暂无近期触发记录/);
  assert.match(view({...on(),c2cProactive:{enabled:true,dailyCap:0}}).badge(),/上限为 0/);
});

test("refresh changes only read-only UI and never replaces live controls, the heartbeat panel or draft",()=>{
  const v=view(on(),model({paused:true}));
  const input=v.q('input[data-c2c-k="minIntervalMin"]'),panel=v.q("[data-hbev]"),details=input.closest("details");
  input.value="482";v.H.c2cProactive.minIntervalMin=482;
  details.setAttribute("open","");
  v.refresh(model({},{optedOut:true}));
  assert.equal(v.q('input[data-c2c-k="minIntervalMin"]'),input);
  assert.equal(input.value,"482");
  assert.equal(v.H.c2cProactive.minIntervalMin,482);
  assert.equal(v.H0.c2cProactive.minIntervalMin,360);
  assert.equal(v.q("[data-hbev]"),panel);
  assert.ok(details.hasAttribute("open"));
  assert.match(v.badge(),/草稿未保存/);
  assert.match(v.q("[data-c2c-banners]").textContent,/主人已退出/);
  assert.equal(v.button(),null);
  assert.equal(v.pause(),"");
  assert.doesNotMatch(app,/已请求恢复，1 分钟内生效|网关最多 1 分钟内生效/);
});


test("an unconfigured owner cannot inherit private status or request a resume",()=>{
  const v=view(on(),model({paused:true},{ownerConfigured:false,optedOut:null}));
  assert.ok(v.q("[data-c2c-banners]").textContent.includes("HOSINO_OWNER_OPENID"));
  assert.match(v.badge(),/未配置私聊对象/);
  assert.equal(v.button(),null);
  v.refresh(model({paused:true}));
  assert.ok(v.button());
  v.refresh(model({paused:true},{ownerConfigured:undefined}));
  assert.equal(v.button(),null);
  v.refresh(model({paused:true},{ownerConfigured:false,optedOut:true}));
  assert.doesNotMatch(v.q("[data-c2c-banners]").textContent,/主人已退出/);
  assert.equal(v.button(),null);
});

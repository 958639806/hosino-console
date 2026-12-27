import {test} from "node:test";
import assert from "node:assert/strict";
import {setImmediate as tick} from "node:timers/promises";
import {parseHTML} from "linkedom";
import {scenePlan,makeGroupScenes} from "../public/group-scenes.js";

const API="/api/fun/group-scenes";
const A="group:"+"a".repeat(32), B="group:"+"b".repeat(32);
const time = x => Date.parse("2026-12-26T"+x+":00+08:00");
const normal = {mode:"normal",night:false,quietUntil:0};
const friends = {mode:"friends",night:true,quietUntil:0};
const group = (mode = "normal", night = false, quietMinutes = null) => ({mode,night,quietMinutes});
test("UTC+8 边界、跨日叠加和仅点名优先", () => {
  assert.equal(scenePlan(normal,group("friends",true),time("22:59")).end,0);
  assert.equal(scenePlan(normal,group("friends",true),time("23:00")).end,time("08:00")+86400000);
  assert.equal(scenePlan(normal,group("friends",true),time("07:59")).end,time("08:00"));
  assert.equal(scenePlan(normal,group("friends",true),time("08:00")).end,0);
  assert.equal(scenePlan(normal,group("friends",true,30),time("22:30")).end,time("08:00")+86400000);
  assert.equal(scenePlan(normal,group("friends",true,120),time("07:30")).end,time("09:30"));
  assert.match(scenePlan(normal,group("mention",true,480),time("22:30")).effect,/结束后也一样/);
  assert.equal(scenePlan({...normal,quietUntil:time("07:59")},group(),time("07:59")).end,0);
  assert.equal(scenePlan({...normal,quietUntil:time("07:59")},group("normal",false,0),time("07:35")).end,0);
});

test("群 ID 限制和动态值安全", () => {
  const {button} = makeGroupScenes({icon:()=>""});
  for (const key of ["group:c2c", "direct:"+A.slice(6),A.toUpperCase(), "group:123", A+'"><img>',"", [A]]) {
    assert.equal(button(key),"");
  }
  assert.match(button(A),/data-gs-open/);
});


async function fixture(t, overrides={}) {
  const {document}=parseHTML('<html><body><main></main><aside data-v3sheet></aside></body></html>');
  const page=document.querySelector("main"), host=document.querySelector("aside");
  const calls=[],confirmations=[];
  const state={version:1,ready:true,applied:true,reason:"ready",now:time("22:30"),
    revision:"r1",groups:{[B]:friends},
    available:[{key:A,name:"群甲 <img>"},{key:B,name:"群乙"}],...overrides};
  const options={ok:true};
  const read=async(method,path,body)=>{
    calls.push([method,path,body]);
    if(method==="GET"){
      assert.equal(path,API);
      if(options.failReadback&&calls.some(([verb])=>verb==="POST"))throw Error("offline");
      return structuredClone(state);
    }
    assert.equal(path,API+"/set");
    assert.equal(body.confirm,true);
    if(options.reject)throw Object.assign(Error("conflict"),{status:options.reject});
    const {mode,night,quietMinutes}=body;
    state.groups[A]={mode,night,quietUntil:quietMinutes===null?state.groups[A]?.quietUntil||0:quietMinutes?state.now+quietMinutes*60000:0};
    if(!options.oldRevision)state.revision+="1";
    state.applied=!options.pending;
    const result=structuredClone(state);
    if(options.mismatch)state.groups[A].mode="normal";
    return result;
  };
  function sheet(html,bind) {
    host.innerHTML=html;
    // LinkeDOM implements only a getter for HTMLSelectElement.value.
    const query=host.querySelector.bind(host);
    host.querySelector=selector=>{
      const field=query(selector);
      if(field?.tagName==="SELECT"&&!Object.hasOwn(field,"value")){
        Object.defineProperty(field,"value",{
          get:()=>field.querySelector("[selected]")?.value||"",
          set:value=>{for(const o of field.options)o.toggleAttribute("selected",o.value===String(value))}});
      }
      return field;
    };
    const close=()=>host._onclose();
    close.markSaved=()=>{};
    bind(host,close);
  }
  const ui=makeGroupScenes({read,sheet,esc:s=>s.replaceAll("<","&lt;"),icon:()=>"",
    confirm:async({body})=>{confirmations.push(body);return options.ok}});
  page.innerHTML=ui.button(A)+ui.button(B);
  t.after(()=>{host._onclose?.();page.remove();ui.bind(page,false)});
  ui.bind(page);
  await tick();
  page.querySelector("[data-gs-open]").click();
  await tick();
  const pick=key=>host.querySelector("[data-gs-"+key+"]");
  function edit(mode,night=false,minutes=""){
    for(const field of host.querySelectorAll("input[type=radio]"))field.toggleAttribute("checked",field.value===mode);
    pick("night").checked=night;
    pick("quiet").value=String(minutes);
    pick("fields").onchange();
  }
  return {page,state,calls,confirmations,options,pick,edit,save:()=>pick("save").onclick(),
    reload:()=>pick("reload").onclick(),feedback:()=>pick("feedback").textContent};
}

test("saving a single scene requires confirmation and a fresh readback, without touching another group",async t=>{
  const {page,state,calls,confirmations,options,pick,edit,save,feedback}=await fixture(t);
  assert.deepEqual(calls.map(([method])=>method),["GET","GET"]);
  assert.equal(page.querySelector("img"),null);
  assert.equal(pick("name").querySelector("img"),null);
  assert.equal(pick("save").disabled,true);
  edit("friends",true,30);
  assert.equal(pick("save").disabled,false);
  assert.match(pick("preview").textContent,/08:00/);
  options.ok=false;
  await save();
  assert.equal(calls.length,2);
  assert.ok(confirmations[0].includes("&lt;img>"));
  options.ok=true;
  await Promise.all([save(),save()]);
  assert.deepEqual(calls.slice(2),[["POST",API+"/set",{confirm:true,revision:"r1",key:A,mode:"friends",night:true,quietMinutes:30}],["GET",API,undefined]]);
  assert.deepEqual(state.groups[B],friends);
  assert.equal(pick("save").disabled,true);
  assert.match(feedback(),/已保存.*已读取/);
  assert.equal(page.querySelector("[data-gs-status]").textContent,"临时安静");
});

test("out-of-scope, stale, malformed or duplicate entries cannot be saved",async t=>{
  for(const overrides of [{available:[]},{ready:false,reason:"stale"},
    {available:[{key:A,name:"a"},{key:A,name:"b"}]},{groups:{[A]:{...normal,mode:"unknown"}}}]){
    const v=await fixture(t,overrides);
    if(v.pick("quiet"))v.edit("friends");
    assert.equal(v.pick("save").disabled,true);
    await v.save();
    assert.equal(v.calls.length,2);
    assert.doesNotMatch(v.feedback(),/已保存/);
  }
});

test("conflicts retain deliberate local changes and require a new confirmation",async t=>{
  const v=await fixture(t);
  v.edit("mention");
  v.options.reject=409;
  await v.save();
  assert.match(v.feedback(),/别处更改.*草稿已保留/);
  assert.equal(v.pick("save").disabled,true);
  v.options.reject=0;
  v.state.revision="r2";
  v.state.groups[A]=friends;
  await v.reload();
  assert.match(v.feedback(),/保留了你的改动/);
  await v.save();
  assert.equal(v.calls.at(-2)[2].revision,"r2");
  assert.deepEqual(v.state.groups[A],{...friends,mode:"mention"});
  assert.equal(v.confirmations.length,2);
});

test("a pending gateway read is visibly different from a verified application",async t=>{
  const v=await fixture(t);
  v.options.pending=true;
  v.edit("friends");
  await v.save();
  assert.match(v.feedback(),/已保存.*等待网关读取/);
  assert.equal(v.page.querySelector("[data-gs-status]").textContent,"待网关读取");
  v.state.applied=true;
  await v.reload();
  assert.equal(v.page.querySelector("[data-gs-status]").textContent,"熟人群");
  assert.match(v.feedback(),/已读取此版本/);
});

test("a timed save whose confirmation read fails cannot restart the same timer",async t=>{
  const v=await fixture(t);
  v.edit("friends",false,30);
  v.options.failReadback=true;
  await v.save();
  assert.match(v.feedback(),/无法确认保存/);
  assert.equal(v.pick("save").disabled,true);
  v.options.failReadback=false;
  await v.reload();
  assert.equal(v.pick("save").disabled,true);
  assert.equal(v.pick("quiet").value,"");
  await v.save();
  assert.equal(v.calls.filter(([method])=>method==="POST").length,1);
});

test("stale or contradictory POST acknowledgements never display success",async t=>{
  for(const flag of ["oldRevision","mismatch"]){
    const v=await fixture(t);
    v.edit("friends");
    v.options[flag]=true;
    await v.save();
    assert.match(v.feedback(),/回读结果与预览不一致/);
    assert.equal(v.pick("save").disabled,true);
  }
});

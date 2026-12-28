import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, rmdirSync, realpathSync } from "node:fs";
import { setImmediate as tick } from "node:timers/promises";
import { join, dirname, basename } from "node:path";
import { tmpdir } from "node:os";
import { parseHTML } from "linkedom";
import { createNookService } from "../nook-state.mjs";
import { mountNook } from "../public/nook.js";
import { drawRoom, drawPlanter } from "../public/nook-room.js";
import { drawCat, drawPortrait } from "../public/nook-cat.js";
import { paintArt } from "../public/rd/shell.js";

const day=86400000;
async function setup(t,{grown=0, locked=false, legacy=false, sub="", summary=false}={}){
  const dir=mkdtempSync(join(tmpdir(),"nook-terrace-"));
  const {document,window}=parseHTML("<html><body><main></main></body></html>");
  const view=document.querySelector("main");
  const file=join(dir,"nook.json");
  let ms=Date.parse("2026-12-29T15:12:40+08:00"), held, listener, watchers=0, error;
  const make=()=>createNookService({file,now:()=>ms});
  const svc=make();
  for(let i=0;i<grown;i++){
    if(i)ms+=day;
    const {date,revision}=svc.get();
    svc.action({action:"water",confirm:true,date,revision});svc.action({action:"pet"});
  }
  const calls=[], notices=[];
  window.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});
  async function request(method,url,body){
    const get=method==="GET";
    assert.equal(url,get?"/api/nook":"/api/nook/action");
    calls.push(body||{action:"get"});
    if(!get&&locked)throw Object.assign(new Error("暂停"),{status:423});
    if(held)await held;
    if(error)throw error;
    let out;
    try {out=get?svc.get():svc.action(body);}
    catch(e){throw Object.assign(e,{status:e.http});}
    if(legacy){delete out.garden;delete out.gardenAchievements;}
    return out;
  }
  function watchPromiseSummary({alive},send){
    watchers++;listener=v=>{if(alive())send(v);};
    return ()=>{watchers--;};
  }
  const q=sel=>view.querySelector(sel);
  const mount=async()=>{
    view._releaseNook?.();
    await mountNook(view,{sub,request,isDark:()=>false,toast:v=>notices.push(v),
      watchPromiseSummary:summary?watchPromiseSummary:undefined});
  };
  t.after(()=>{
    view._releaseNook?.();
    assert.equal(dirname(realpathSync(dir)),realpathSync(tmpdir()));
    assert.match(basename(dir),/^nook-terrace-[A-Za-z0-9]+$/);
    rmSync(file,{force:true});
    rmdirSync(dir);
  });
  await mount();
  return {q,svc,restart:make,view,calls,notices,mount,listener:v=>listener(v),watchers:()=>watchers,
    pause:()=>view._pauseNook(),resume:()=>view._resumeNook(),lock:v=>locked=v,
    reject:v=>error=v,wait:v=>held=v,next:()=>ms+=day,
    click:async selector=>{const el=q(selector);assert.ok(el,selector);el.click();await tick();}};
}

test("plant opens garden without a write, actions wait for storage and update the actual wardrobe",async t=>{
  const f=await setup(t,{sub:"garden"}), {q,click,calls}=f;
  assert.equal(q(".nk-garden").hidden,false);
  assert.equal(q("[data-garden=count]").textContent,"0 / 8");
  assert.ok(q("[data-option=mint]").disabled);
  await click("[data-spot=plant]");await click("[data-option=mint]");
  assert.deepEqual(calls.map(b=>b.action),["visit"]);
  const hold=Promise.withResolvers();f.wait(hold.promise);
  await click("[data-goal=water]");await click("[data-goal=water]");await click("[data-goal=play]");
  assert.equal(q("[data-garden=count]").textContent,"0 / 8");
  assert.deepEqual(calls.map(b=>b.action),["visit","water"]);
  hold.resolve();f.wait(null);await tick();
  assert.equal(q("[data-garden=count]").textContent,"1 / 8");
  assert.ok(q("[data-goal=water]").disabled);
  assert.match(q(".nk-total").textContent,/2 \/ 12/);
  assert.match(q('[data-stamp="9"]').textContent,/小小园丁/);
  await click("[data-goal=water]");await click("[data-goal=play]");await click("[data-goal=play]");
  assert.ok(q("[data-goal=play]").disabled);
  assert.equal(q("[data-option=mint]").disabled,false);
  assert.equal(q(".nk-growth-bar").getAttribute("aria-valuenow"),"2");
  assert.match(q(".nk-garden-status").textContent,/解锁/);
  await click("[data-option=mint]");await click("[data-option=rain]");
  assert.equal(q("[data-tool=scene]").hidden,false);
  await click("[data-tool=scene]");
  assert.deepEqual(calls.map(b=>b.action),["visit","water","play","decorate","decorate"]);
  calls.slice(1).forEach((b,i)=>{assert.equal(b.confirm,true);assert.equal(b.revision,i+1);});
  const persisted=f.restart().get();
  assert.deepEqual([persisted.garden.points,persisted.garden.weather,persisted.garden.rug],[2,"rain","mint"]);
  assert.equal(persisted.stats.play,1);
  await f.mount();
  assert.equal(q("[data-option=mint]").getAttribute("aria-pressed"),"true");
  assert.equal(q("[data-option=rain]").getAttribute("aria-pressed"),"true");
  assert.equal(q(".nk-growth-bar").getAttribute("aria-valuenow"),"2");
});

test("ordinary companionship gives the daily point only once, then flowering unlocks the pin",async t=>{
  const f=await setup(t,{grown:3}),{q,click,svc}=f;
  f.next();f.pause();f.resume();await tick();await tick();
  // Refresh from a new mount as a returning visitor would.
  await f.mount();
  assert.equal(q("[data-garden=count]").textContent,"6 / 8");
  assert.equal(q("[data-option=peach]").disabled,true);
  await click("[data-do=read]");await click("[data-do=pet]");
  assert.ok(q("[data-goal=play]").disabled);
  assert.equal(q("[data-garden=count]").textContent,"7 / 8");
  assert.equal(svc.get().today.play,0);
  await click("[data-goal=water]");
  assert.match(q(".nk-garden-status").textContent,/开花/);
  assert.equal(q("[data-option=peach]").disabled,false);
  assert.match(q("[data-option=peach] small").textContent,/1 朵/);
  assert.equal(q("[data-option=honey]").disabled,true);
  await click("[data-option=peach]");
  assert.equal(svc.get().garden.pin,"peach");
  assert.equal(svc.get().outfit,"pink");
  f.next();await f.mount();
  assert.equal(svc.get().garden.pin,"peach");
  await click("[data-goal=play]");
  assert.match(q("[data-garden=stage]").textContent,/小向日葵/);
  assert.equal(q("[data-garden=pot]").textContent,"第 2 盆");
  assert.equal(q("[data-garden=count]").textContent,"1 / 8");
  await click("[data-option=none]");
  assert.equal(svc.get().garden.pin,"none");
});

test("revision and midnight conflicts show current settings without blindly replaying",async t=>{
  const f=await setup(t),{q,click,svc}=f;
  svc.action({action:"pet"});
  await click("[data-goal=water]");
  assert.deepEqual(f.calls.map(c=>c.action),["visit","water","get"]);
  assert.match(q(".nk-garden-status").textContent,/同步/);
  assert.ok(q("[data-goal=play]").disabled);
  assert.equal(svc.get().garden.watered,false);
  await click("[data-goal=water]");
  f.next();await click("[data-option=snow]");
  assert.equal(svc.get().garden.weather,"clear");
  assert.equal(q("[data-goal=water]").disabled,false);
  assert.match(q(".nk-garden-status").textContent,/同步/);
  await click("[data-option=snow]");
  assert.equal(f.restart().get().garden.weather,"snow");
  f.reject(Object.assign(new Error("网络故障 <img src=x>"),{status:503}));
  await click("[data-option=rain]");
  assert.equal(svc.get().garden.weather,"snow");
  assert.equal(q(".nk-garden-status img"),null);
  assert.match(q(".nk-garden-status").textContent,/网络故障/);
});

test("quiet windows lock all writes until visitor resumes and remain compatible with older snapshot",async t=>{
  const f=await setup(t,{locked:true});
  for(const selector of ["[data-goal=water]","[data-goal=play]","[data-option=rain]"]) {
    assert.ok(f.q(selector).disabled);await f.click(selector);
  }
  assert.deepEqual(f.calls.map(c=>c.action),["visit","get"]);
  assert.equal(f.svc.get().stats.visits,0);
  f.lock(false);await f.click("[data-tool=retry]");
  assert.equal(f.q("[data-goal=play]").disabled,false);
  f.lock(true);await f.click("[data-goal=water]");
  assert.ok(f.q("[data-option=rain]").disabled);
  assert.equal(f.svc.get().garden.points,0);
  assert.match(f.q(".nk-garden-status").textContent,/静默/);
  f.view._releaseNook();
  const old=await setup(t,{legacy:true});
  assert.equal(old.q(".nk-garden").hidden,true);
  assert.match(old.q(".nk-total").textContent,/1 \/ 9/);
  await old.click("[data-spot=plant]");
  await old.click("[data-do=feed]");
  assert.equal(old.svc.get().stats.feed,1);
});

test("promise summary has one active listener, remains title-free and stops on release",async t=>{
  const f=await setup(t,{summary:true}),{q,listener,watchers}=f;
  assert.equal(q(".nk-promise").getAttribute("href"),"#/nook/promises");
  assert.equal(watchers(),1);
  listener({alert:3,title:"not for display"});
  assert.match(q(".nk-promise small").textContent,/3 项提醒/);
  assert.doesNotMatch(q(".nk-promise small").textContent,/display/);
  f.pause();assert.equal(watchers(),0);
  listener({alert:5}); assert.match(q(".nk-promise small").textContent,/3 项/);
  f.resume();await tick();assert.equal(watchers(),1);
  listener({pending:4,today:1});assert.match(q(".nk-promise small").textContent,/今天有 1 项约定/);
  listener(null);assert.match(q(".nk-promise small").textContent,/记在这里/);
  f.view._releaseNook();assert.equal(watchers(),0);
});

function canvasFixture(){
  const doc={createElement(){
    const c={ownerDocument:doc},log=[];
    const colors=()=>({addColorStop(){}});
    const context={canvas:c,log,save(){},restore(){},beginPath(){},rect(){},clip(){},clearRect(){},
      createLinearGradient:colors,createRadialGradient:colors,
      fillRect(...args){log.push([this.fillStyle,...args]);},drawImage(pic){this.last=pic;},
      createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData({data}){this.bytes=data;}};
    c.getContext=()=>context;
    return c;
  }};
  return doc.createElement("canvas").getContext();
}
test("an invalid diary link preserves the public no-write fallback",async t=>{
  for(const sub of ["diary","diary/","diary/bad-link","diary/2029-01-01/extra"]){
    const {q,calls,watchers}=await setup(t,{sub,summary:true});
    assert.deepEqual(calls,[]);
    assert.equal(watchers(),0);
    assert.match(q(".nk-load").textContent,/日记链接无效/);
    assert.equal(q(".nk-load a").getAttribute("href"),"#/nook/letters");
  }
});

test("home preview mirrors both the room and accessory when the time of day stays the same",()=>{
  const original=globalThis.document;
  try {
    const ctx=canvasFixture(), drawn=[];
    const c=ctx.canvas;
    c.dataset={};
    ctx.drawImage=img=>{drawn.push(img.getContext());};
    globalThis.document={
      documentElement:{dataset:{theme:"light"}},
      querySelectorAll:sel=>sel==="canvas.hs-room"?[c]:[]
    };
    c._room={period:"day",lamp:false,outfit:"pink",sleeping:false};
    paintArt();paintArt();
    assert.equal(drawn.length,2);
    c._room.garden={progress:8,species:"moon",watered:true,rug:"night",weather:"rain",pin:"moon"};
    paintArt();paintArt();
    assert.equal(drawn.length,4);
    assert.notDeepEqual(drawn[0].log,drawn[2].log);
    assert.notDeepEqual(drawn[1].bytes,drawn[3].bytes);
  } finally {if(original===undefined)delete globalThis.document;else globalThis.document=original;}
});

test("distinct pot, carpet, window, portrait and character pixels change after decoration",()=>{
  const ctx=canvasFixture();
  const g={progress:0,species:"peach",watered:false,rug:"rose",weather:"clear"};
  const plant=g=>{const c=canvasFixture();drawPlanter(c,g);return JSON.stringify(c.log);};
  assert.equal(new Set(Array.from({length:9},(_,n)=>plant({...g,progress:n}))).size,9);
  assert.equal(new Set(["peach","honey","moon"].map(species=>plant({...g,species,progress:8}))).size,3);
  drawRoom(ctx,{garden:g});const base=ctx.last;
  drawRoom(ctx,{garden:{...g},frame:1.1});assert.equal(ctx.last,base);
  drawRoom(ctx,{garden:{...g,rug:"mint"}});assert.notDeepEqual(ctx.last.getContext().log,base.getContext().log);
  const skies=["clear","rain","snow","petals"].map(weather=>{
    ctx.log.length=0;drawRoom(ctx,{garden:{...g,weather},frame:.5});return JSON.stringify(ctx.log);
  });
  assert.equal(new Set(skies).size,4);
  for(const draw of [drawPortrait,drawCat])for(const action of ["idle","sleep","play"]){
    const poses=["none","peach","honey","moon"].map(pin=>{
      draw(ctx,{pin,action,frame:.3});return Buffer.from(ctx.last.getContext().bytes).toString("base64");
    });
    assert.equal(new Set(poses).size,4);
  }
});

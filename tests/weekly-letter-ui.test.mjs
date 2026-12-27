import test from "node:test";
import vm from "node:vm";
import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setImmediate as settle} from "node:timers/promises";
import {parseHTML} from "linkedom";
import {createWeeklyLetters} from "../weekly-letter.mjs";
import {createNookService} from "../nook-state.mjs";
import {mountWeeklyLetter} from "../public/weekly-letter.js";
import {mountNook} from "../public/nook.js";
import {mountCompanion} from "../public/companion.js";

const at=Date.parse("2026-10-07T06:00:00Z");
const photoId="11111111-1111-4111-8111-111111111111";
function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),"hosino-letter-ui-"));
  const {document,window}=parseHTML("<html><body><main></main></body></html>");
  const view=document.querySelector("main"),q=selector=>view.querySelector(selector);
  const scroll=window.HTMLElement.prototype.scrollIntoView;
  window.HTMLElement.prototype.scrollIntoView=()=>{};
  t.after(()=>{
    view._releaseNook?.();
    if (scroll) window.HTMLElement.prototype.scrollIntoView=scroll;
    else delete window.HTMLElement.prototype.scrollIntoView;
    rmSync(dir,{recursive:true,force:true});
  });
  const diary=[{date:"2026-10-05",title:"样本日记",text:"一段 <b>样本</b> 正文",note:"手写备注"}];
  const photos=[{favorite:true,id:photoId,createdAt:at,caption:"一张示例图"}];
  const opinions={enabled:true,items:[{id:"books",stage:"settled",stance:1,
    evidence:[{at,stance:1},{at:at-86400000,stance:1}]}]};
  const file=join(dir,"nook-letters.json");
  const letter=createWeeklyLetters({file,diary:()=>diary,photos:()=>photos,opinions:()=>opinions,now:()=>at});
  const calls=[], notices=[];
  let confirmed=false;
  const mount=()=>mountWeeklyLetter(view,{
    sub:"letters",confirm:async()=>confirmed,toast:text=>notices.push(text),
    request:async(method,path,body)=>{
      calls.push({method,path,body});
      const url=new URL(path,"https://example.invalid");
      assert.equal(url.pathname,"/api/nook/letters");
      return method==="GET"?letter.get({},url.searchParams):letter.change({},body);
    }
  });
  function choose(tab){
    q('[data-category="'+tab+'"]').click();
    const box=q(".wl-items input");
    assert.ok(box,tab);
    box.checked=true;
    box.dispatchEvent(new window.Event("change",{bubbles:true}));
  }
  return {dir,view,window,q,diary,photos,file,calls,notices,mount,choose,confirm:()=>{confirmed=true;}};
}

test("letters require explicit selection, save only once, link to originals, and require confirmation before removal",async t=>{
  const f=fixture(t),{q,view}=f;
  await f.mount();
  assert.equal(q('[data-wl="save"]').disabled,true);
  assert.equal(view.querySelectorAll(".wl-items input:checked").length,0);
  f.choose("diary");f.choose("opinion");f.choose("photo");
  assert.ok(q("[data-letter-dirty]"));
  assert.equal(q(".wl-excerpt p b"),null);
  assert.doesNotMatch(view.textContent,/手写备注/);
  const save=q('[data-wl="save"]');
  save.click();save.click();await settle();
  const writes=()=>f.calls.filter(x=>x.method==="POST");
  assert.equal(writes().length,1);
  assert.deepEqual(Object.keys(writes()[0].body).sort(),["action","refs","revision","week"]);
  assert.equal(q("[data-letter-dirty]"),null);
  assert.ok(q('.wl-paper a[href="#/nook/diary/2026-10-05"]'));
  assert.ok(q('.wl-paper a[href="#/sky/opinions/books"]'));
  assert.ok(q('.wl-paper a[href="#/companion/album/'+photoId+'"]'));
  assert.doesNotMatch(readFileSync(f.file,"utf8"),/样本|示例图|books/);
  q('[data-wl="remove"]').click();await settle();
  assert.equal(writes().length,1);
  f.confirm();
  q('[data-wl="remove"]').click();await settle();
  assert.equal(writes().length,2);
  assert.equal(writes()[1].body.confirm,true);
  assert.equal(q('[data-wl="save"]').disabled,true);
  assert.equal(f.diary.length,1);
  assert.equal(f.photos[0].favorite,true);
});

test("suspending a letter conceals the content and resume rechecks the selected originals",async t=>{
  const f=fixture(t);
  await f.mount();f.choose("diary");f.choose("photo");
  f.view._pauseNook();
  assert.doesNotMatch(f.view.textContent,/样本|示例图/);
  assert.equal(f.q("img"),null);
  f.photos[0].favorite=false;
  f.view._resumeNook();await settle();
  assert.match(f.q("[data-count]").textContent,/已选 1 /);
  assert.match(f.q(".wl-paper").textContent,/样本/);
  assert.equal(f.q(".wl-paper img"),null);
  assert.ok(f.calls.every(x=>x.method==="GET"));
  f.view._releaseNook();
  assert.equal(f.view._resumeNook,undefined);
});

test("following a dated diary link reads the original or reports a missing day without creating a visit",async t=>{
  const {dir,view,window,q}=fixture(t);
  const origMatch=window.matchMedia,origFrame=window.requestAnimationFrame;
  window.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});
  window.requestAnimationFrame=fn=>fn();
  t.after(()=>{window.matchMedia=origMatch;window.requestAnimationFrame=origFrame;});
  let now=at-86400000;
  const service=createNookService({file:join(dir,"room.json"),now:()=>now});
  service.action({action:"visit"});now=at;service.action({action:"visit"});
  const calls=[];
  const mount=sub=>mountNook(view,{sub,
    request:async(...args)=>{calls.push(args);return service.get();},isDark:()=>false});
  await mount("diary/2026-10-06");
  assert.match(q('[data-page="pick"]').textContent,/6日/);
  view._releaseNook();
  await mount("diary/2026-10-05");
  assert.match(q('[role="status"]').textContent,/已经不在/);
  view._releaseNook();
  await mount("diary/invalid");
  assert.match(q('[role="status"]').textContent,/链接无效/);
  assert.deepEqual(calls,[["GET","/api/nook"],["GET","/api/nook"]]);
});

test("album links open only the matching favorite, including beyond the first page, with no call or generation",async t=>{
  const {view,q}=fixture(t);
  const items=Array.from({length:26},(_,i)=>({
    id:i===25?photoId:"sample-"+i,createdAt:at-i*1000,favorite:true,caption:"示例图片 "+i,
  }));
  const calls=[],messages=[];
  const mount=()=>mountCompanion(view,{initialTab:"album",initialPhoto:photoId,
    request:async(path,body)=>{
      calls.push({path,body});
      return path==="/api/companion/album"?{items}:{};
    },toast:text=>messages.push(text),makeCall:()=>assert.fail("unexpected call")});
  const release=await mount();
  assert.equal(q(".cp-page h3").textContent,"示例图片 25");
  q('[data-act="back"]').click();
  assert.ok(q('.cp-grid [data-id="'+photoId+'"]'));
  release();
  items[25].favorite=false;
  const close=await mount();
  assert.equal(q(".cp-page"),null);
  assert.match(messages.join(),/取消收藏/);
  assert.ok(calls.every(x=>x.body===undefined && ["/api/companion/album","/api/companion/status"].includes(x.path)));
  close();
});

test("the app routes restrict the mailbox, sky and album to the owner and keep keywords outside navigation state",async t=>{
  const {view}=fixture(t);
  const source=readFileSync(new URL("../public/app.js",import.meta.url),"utf8");
  const start=source.indexOf("VIEWS.companion = async"),end=source.indexOf("VIEWS.overview = async",start);
  assert.ok(start>=0 && end>start);
  const calls=[],pages=new Map(),history={
    state:{i:1},
    pushState(state,title,href){this.state=state;calls.push({href});},
  };
  const ctx={
    document:view.ownerDocument, VIEWS:{}, AbortController, history,
    current:"sky",hidden:()=>true,paint:()=>{},top:()=>"",
    rawReq:()=>{},companionRequest:()=>{},sheet:()=>{},isDark:()=>false,confirmDialog:()=>{},toast:()=>{},
    memoryTrail:{page:(kind,n)=>{
      const key=kind+"-"+n;
      if (!pages.has(key)) pages.set(key,{});
      return pages.get(key);
    }},
    v3stamp(){history.state.i=2;},route:()=>{},
    load:async path=>{
      calls.push({path});
      const register=(node,opts)=>calls.push({opts});
      return {mountNook:register,mountWeeklyLetter:register,mountCompanion:register,mountMemorySky:register};
    }
  };
  vm.runInNewContext(source.slice(start,end).replaceAll("import(","load("),ctx);
  const routes=ctx.VIEWS;
  await routes.nook(view,"letters");await routes.sky(view,"");await routes.companion(view,"album/"+photoId);
  assert.deepEqual(calls,[]);
  ctx.hidden=()=>false;
  await routes.nook(view,"letters/2026-10-05");
  assert.equal(calls.at(-1).opts.sub,"letters/2026-10-05");
  assert.ok(calls.some(x=>x.path?.includes("weekly-letter.js")));
  await routes.companion(view,"album/"+photoId);
  assert.equal(calls.at(-1).opts.initialPhoto,photoId);
  assert.equal(calls.at(-1).opts.initialTab,"album");
  await routes.sky(view,"");
  calls.at(-1).opts.searchLibrary({query:"仅保留在标签页",days:7,scope:"private"});
  assert.equal(calls.at(-1).href,"#/memory#search");
  assert.deepEqual(JSON.stringify(history.state),'{"i":2}');
  assert.deepEqual(pages.get("lookup-2"),{query:"仅保留在标签页",scope:"private",days:7,fromSky:true,runOnce:true});
});

import assert from "node:assert/strict";
import test from "node:test";
import { parseHTML } from "linkedom";
import { mountCompanion } from "../public/companion.js";

const tick = () => new Promise(r=>setImmediate(r));
const pic = { id:"82573900-01bd-4429-b8e5-cf48afa17e94", scene:"night", outfit:"cozy", shot:"candid", caption:"一张自拍", createdAt:Date.UTC(2026,11,4,19), favorite:false };
function demo(t,extra={}) {
  const {document}=parseHTML("<html><body><main></main></body></html>");
  const controller=new AbortController();
  t.after(()=>controller.abort());
  const status={
    name:"星野",normal:{ready:true,maxSeconds:600},low:{ready:true,maxSeconds:300,remainingSeconds:811},
    selfie:{ready:true,used:1,limit:3,busy:false,count:1,capacity:60}
  };
  const events=[], prompts=[], controls=[], requests=[], root=document.querySelector("main");
  const q=s=>root.querySelector(s), act=k=>q("[data-act='"+k+"']");
  async function click(s) {
    const b=s.startsWith("[")?q(s):act(s);
    assert.ok(b,s);b.click();await tick();
  }
  const opts={
    signal:controller.signal,
    request:async (path,body)=>{
      requests.push([path,body]);
      switch (path) {
        case "/api/companion/status": return status;
        case "/api/companion/album": return {items:[pic]};
        case "/api/companion/selfie": return {...pic,id:"83eca280-b665-4fb3-b47b-e8ac0243dbd2",caption:"新照片"};
        case "/api/companion/delete":
        case "/api/companion/favorite": return {ok:true};
        default: throw Error("Unexpected endpoint");
      }
    },
    confirm:async p=>{prompts.push(p);return true;},
    avatarUrl:"/api/companion/avatar",
    makeCall(callbacks) {
      events.push(callbacks);
      return {
        start:async mode=>{controls.push(mode);callbacks.onEvent({type:"ready",mode,maxSeconds:120});return true;},
        stop:()=>{controls.push("end"); callbacks.onEnd("over");},
        mute:v=>controls.push(["mute",v]),speaker:v=>controls.push(["speaker",v]),
        interrupt:()=>controls.push("interrupt")
      };
    },...extra
  };
  return {root,opts,mount:()=>mountCompanion(root,opts),q,act,click,requests,controls,prompts,events,status,controller};
}

test("selecting a mode never opens the microphone or charges until confirmed",async t=>{
  const f=demo(t,{confirm:async()=>false});
  await f.mount();
  assert.equal(f.q("[data-mode=normal]").getAttribute("aria-pressed"),"true");
  await f.click("[data-mode=low]");
  assert.match(f.q(".cp-billing").textContent,/1 美元.*静音.*ChatGPT 订阅/);
  await f.click("dial");
  assert.equal(f.controls.length,0);
  assert.equal(f.events.length,0);
  assert.equal(f.requests.length,2);
  assert.ok(f.requests.every(([path,body])=>path.startsWith("/api/companion/")&&!body));
  assert.doesNotMatch(f.root.textContent,/GPT.Live|DeepSeek|豆包/i);
});

test("low latency captions, microphone level, interruptions and call controls stay active within the album",async t=>{
  const f=demo(t);
  await f.mount();
  await f.click("[data-mode=low]");
  await f.click("dial");
  assert.deepEqual(f.controls,["low"]);
  assert.match(f.prompts[0].body,/静音也计费/);
  const session=f.events[0];
  session.onLevel(.9);
  assert.equal(f.q(".cp-meter").lastElementChild.style.height,"27px");
  session.onEvent({type:"state",state:"speaking"});
  session.onEvent({type:"caption",role:"assistant",text:"还",final:false});
  session.onEvent({type:"caption",role:"assistant",text:"<img onerror='no'>",final:true});
  assert.equal(f.q(".cp-dialog").children.length,1);
  assert.equal(f.q(".cp-dialog img"),null);
  assert.match(f.q(".cp-dialog").textContent,/onerror/);
  session.onEvent({type:"caption",role:"user",text:"声音",id:"first",final:false});
  session.onEvent({type:"caption",role:"user",text:"下一轮",id:"second",final:false});
  session.onEvent({type:"caption",role:"user",text:"",id:"first",final:true});
  assert.equal(f.q(".cp-dialog").children.length,2);
  assert.equal(f.q("[data-role=user] span").textContent,"下一轮");
  await f.click("captions");
  assert.ok(f.q(".cp-dialog").hidden);
  await f.click("interrupt");await f.click("mute");await f.click("speaker");
  assert.deepEqual(f.controls,["low","interrupt",["mute",true],["speaker",false]]);
  await f.click("camera");
  assert.equal(f.q(".cp-mini").hidden,false);
  assert.equal(f.q("[data-page=selfie]").hidden,false);
  await f.click("[data-tab=album]");
  await f.click("return");
  assert.equal(f.q("[data-page=call]").hidden,false);
  await f.click("hang");
  assert.deepEqual(f.controls.slice(4),["end"]);
  assert.equal(f.q(".cp-dialog").textContent,"");
  session.onEvent({type:"caption",role:"user",text:"outdated",final:true});
  assert.equal(f.q(".cp-dialog").textContent,"");
  assert.equal(f.q(".cp-mini").hidden,true);
});

test("normal call ends with routing signal, and a late confirmation cannot open a new microphone",async t=>{
  const a=demo(t);
  await a.mount();await a.click("dial");
  assert.match(a.prompts[0].body,/MiMo.*收费.*ChatGPT 订阅/);
  a.controller.abort();a.controller.abort();
  assert.deepEqual(a.controls,["normal","end"]);
  const p=Promise.withResolvers(), b=demo(t,{confirm:()=>p.promise});
  await b.mount(); await b.click("dial"); b.controller.abort();p.resolve(true);await tick();
  assert.deepEqual(b.controls,[]);
});

test("only a confirmed selfie uses subscription quota, with retained choices and escaped prompt",async t=>{
  const f=demo(t,{initialTab:"selfie"});await f.mount();
  assert.ok(!f.q("[data-page=selfie]").hidden);
  await f.click("[data-choice=cafe]");await f.click("[data-choice=cozy]");await f.click("[data-choice=mirror]");
  f.q("textarea").value="<script>alert(1)</script>";
  await f.click("create");
  assert.match(f.prompts[0].body,/咖啡馆.*居家.*镜子/);
  assert.match(f.prompts[0].body,/&lt;script&gt;.*ChatGPT.*订阅图片额度.*不调用付费 API/);
  const sent=f.requests.filter(([,b])=>b);
  assert.equal(sent.length,1);const [url,body]=sent[0];
  assert.equal(url,"/api/companion/selfie");
  assert.match(body.requestId,/^[a-f0-9-]{36}$/);
  assert.deepEqual(body,{requestId:body.requestId,scene:"cafe",shot:"mirror",outfit:"cozy",prompt:f.q("textarea").value,confirm:true});
  assert.match(f.q(".cp-frame").textContent,/新照片/);
  const other=demo(t,{confirm:async()=>false});
  await other.mount();await other.click("[data-tab=selfie]");await other.click("create");
  assert.equal(other.requests.filter(([,b])=>b).length,0);
});

test("an in-flight generation cannot be submitted twice after changing screens or hangup",async t=>{
  const f=demo(t); const p=Promise.withResolvers(), real=f.opts.request;
  const calls=[];
  f.opts.request=(url,b)=>{if(b){calls.push(b);return p.promise;}return real(url,b);};
  await f.mount();await f.click("dial");await f.click("camera");await f.click("create");
  await f.click("[data-tab=album]");await f.click("hang");await f.click("[data-tab=selfie]");
  await f.click("create");
  assert.equal(calls.length,1);
  assert.equal(f.act("create").disabled,true);
  p.resolve(pic);await tick();
  assert.equal(f.act("create").disabled,false);
  assert.deepEqual(f.controls,["normal","end"]);
});

test("album detail, favorites, deletion and Singapore dates use owner-only paths",async t=>{
  const f=demo(t,{initialTab:"album"});
  await f.mount();
  assert.equal(f.q(".cp-gallery h3").textContent,"2026.12.05");
  assert.equal(f.q(".cp-gallery img").src,"/api/companion/photo/"+pic.id);
  await f.click("[data-page=album] [data-id]");
  await f.click("favorite");
  assert.equal(f.act("favorite").getAttribute("aria-pressed"),"true");
  await f.click("back");await f.click("[data-act=filter]");
  assert.equal(f.q(".cp-grid").querySelectorAll("figure").length,1);
  await f.click("[data-page=album] [data-id]");await f.click("delete");
  assert.equal(f.prompts.at(-1).danger,true);
  assert.deepEqual(f.requests.filter(([,b])=>b),[
    ["/api/companion/favorite",{id:pic.id,value:true}],["/api/companion/delete",{id:pic.id,confirm:true}]
  ]);
  assert.equal(f.q(".cp-gallery img"),null);
});

test("scene and outfit filters can be combined and cleared without a new request",async t=>{
  const f=demo(t,{initialTab:"album"});await f.mount();
  function choose(key,value) {
    const select=f.q('[data-filter="'+key+'"]');
    for (const o of select.querySelectorAll("option")) o.selected=o.value===value;
    select.dispatchEvent(new select.ownerDocument.defaultView.Event("change",{bubbles:true}));
  }
  choose("scene","night");
  assert.equal(f.q(".cp-grid").querySelectorAll("figure").length,1);
  choose("outfit","sport");
  assert.match(f.q(".cp-gallery").textContent,/没有符合条件/);
  await f.click("clear");
  assert.equal(f.q(".cp-grid").querySelectorAll("figure").length,1);
  assert.equal(f.requests.length,2);
});

test("an error never triggers automatic redial or a fallback to the other mode",async t=>{
  const f=demo(t);await f.mount();
  await f.click("[data-mode=low]");await f.click("dial");
  f.events[0].onEvent({type:"error",message:"通话服务不可用"});
  f.events[0].onEnd("already closed");
  await tick();
  assert.deepEqual(f.controls,["low","end"]);
  assert.match(f.q(".cp-call-result").textContent,/通话服务不可用/);
  assert.ok(f.q(".cp-controls").hidden);
});

test("unavailable services, quota, untrusted photo IDs and arbitrary avatar URLs fail safely",async t=>{
  const f=demo(t,{avatarUrl:"//unexpected.invalid/image"});
  f.status.name="<b>name</b>";
  f.status.normal={ready:false,reason:"未配置 ASR"};f.status.selfie.used=3;
  const get=f.opts.request;
  f.opts.request=(url,b)=>url.endsWith("/album")?{items:[{...pic,id:"../priv"},{...pic,caption:'<img src=x onerror="no">'}]}:get(url,b);
  await f.mount();
  assert.equal(f.act("dial").disabled,true);
  assert.equal(f.act("create").disabled,true);
  assert.match(f.q(".cp-billing").textContent,/未配置 ASR/);
  assert.equal(f.q("[data-name] b"),null);
  assert.equal(f.q(".cp-face img"),null);
  await f.click("[data-tab=album]");
  assert.equal(f.q(".cp-grid").querySelectorAll("img").length,1);
  assert.equal(f.q("[onerror]"),null);
  assert.doesNotMatch(f.root.innerHTML,/\/priv/);
});

test("paid disclosure, shared voice shortcut and consent track the actual normal channel", async t => {
  for (const [ttsModel,paid] of [["drama-3",true],["s3-pro-free",false]]) {
    const args=[];
    const f=demo(t,{canAdjustVoice:true,makeCall:()=>({start:async(...a)=>{args.push(a);return true;},stop(){}})});
    f.status.normal.ttsModel=ttsModel;
    await f.mount();
    assert.equal(f.act("voice-settings").getAttribute("href"),"#/voice#tts/voice");
    assert.match(f.q(".cp-billing b").textContent,paid?/Drama 3.*计费/:/免费/);
    await f.click("dial");
    assert.match(f.prompts[0].body,paid?/Drama 3.*按量计费/:/合成免费/);
    assert.deepEqual(args,[["normal",paid?{normalTtsFeeConfirmed:true}:undefined]]);
    assert.equal(f.act("voice-settings").getAttribute("href"),null);
  }
  const guest=demo(t);
  await guest.mount();assert.equal(guest.act("voice-settings"),null);
});

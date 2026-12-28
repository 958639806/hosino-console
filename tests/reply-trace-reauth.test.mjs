import test from "node:test";
import assert from "node:assert/strict";
import {showReplyTrace} from "../public/reply-trace.js";
import {parseHTML} from "linkedom";
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const ok=model=>({schema:1,status:"ok",scope:"turn",model,
  hostTiming:{version:1,state:"matched",setup:{ms:20}}});
function fixture(){
  const {document,Event}=parseHTML("<html><body></body></html>");
  const fragment=document.createDocumentFragment();
  const host=document.createElement("div"),panel=document.createElement("div");
  const requests=[];
  const sheet=(html,mount,kind)=>{
    host.dataset.sheet=kind;
    host.dataset.v3sheet="1";
    panel.className="sheet";
    panel.innerHTML=html;
    host.append(panel);
    document.body.append(host);
    mount(panel,()=>host.remove());
  };
  const rawReq=()=>{
    const request=Promise.withResolvers();
    requests.push(request);
    return request.promise;
  };
  showReplyTrace({sheet,rawReq,key:"fixture",m:{role:"assistant",id:"answer"}});
  const signal=(node=host)=>node.dispatchEvent(new Event("hosino:auth-suspend",{bubbles:true}));
  const suspend=()=>{host._authSuspended=true;signal();fragment.append(host);};
  const restore=()=>{document.body.append(fragment);host._authSuspended=false;};
  return {host,panel,requests,signal,suspend,restore,
    retry:host.querySelector("[data-rt-retry]"),body:host.querySelector("[data-reply-trace-body]")};
}
const checkReset=x=>{
  assert.equal(x.retry.disabled,false);
  assert.equal(x.retry.textContent,"重新读取");
  assert.equal(x.body.getAttribute("aria-busy"),"false");
  assert.match(x.body.textContent,/已重新登录，请重新读取这条回复的记录/);
  assert.doesNotMatch(x.body.textContent,/stale|读取中|无法|暂时/);
};

for(const mode of ["401","success while suspended","success after restore","error after restore"]){
  test("explicit login suspension discards "+mode+" and waits for a manual retry",async()=>{
    const x=fixture();
    x.suspend();
    await x.retry.onclick();
    if(mode.endsWith("after restore"))x.restore();
    if(mode==="401" || mode.startsWith("error"))x.requests[0].reject(Object.assign(Error("not shown"),{status:401}));
    else x.requests[0].resolve(ok("stale"));
    await tick();
    if(!x.panel.isConnected)x.restore();
    checkReset(x);
    assert.equal(x.requests.length,1);
    const again=x.retry.onclick();
    assert.equal(x.requests.length,2);
    x.requests[1].resolve(ok("fresh"));
    await again;
    assert.match(x.body.textContent,/fresh/);
  });
}
test("a stale finally cannot unlock a new request, including after repeated suspensions",async()=>{
  const x=fixture();
  x.suspend(); x.restore();
  const second=x.retry.onclick();
  x.requests[0].resolve(ok("stale"));
  await tick();
  assert.equal(x.retry.disabled,true);
  assert.equal(x.body.getAttribute("aria-busy"),"true");
  assert.doesNotMatch(x.body.textContent,/stale/);
  await x.retry.onclick();
  assert.equal(x.requests.length,2);
  x.suspend(); x.restore();
  const third=x.retry.onclick();
  x.requests[2].resolve(ok("fresh"));
  await third;
  x.requests[1].reject(Error("stale"));
  await second;
  assert.match(x.body.textContent,/fresh/);
  assert.equal(x.requests.length,3);
});
test("manual retries retain disclosures but login suspension clears an already displayed result",async()=>{
  const x=fixture();
  x.requests[0].resolve(ok("stale"));
  await tick();
  x.body.querySelector("details").setAttribute("open","");
  const again=x.retry.onclick();
  x.requests[1].resolve(ok("stale"));
  await again;
  assert.equal(x.body.querySelector("details").hasAttribute("open"),true);
  x.suspend();
  assert.equal(x.body.querySelector("details"),null);
  x.restore();
  checkReset(x);
  assert.equal(x.requests.length,2);
});
test("only a direct event on the explicitly suspended sheet can invalidate a request",async()=>{
  const x=fixture();
  x.signal();
  x.host._authSuspended=true;
  x.signal(x.panel);
  x.host._authSuspended=false;
  assert.equal(x.retry.disabled,true);
  x.requests[0].resolve(ok("normal"));
  await tick();
  assert.match(x.body.textContent,/normal/);
});
test("closing a sheet keeps all later handlers from changing its detached nodes",async()=>{
  const x=fixture();
  x.panel.querySelector("[data-rt-close]").onclick();
  assert.equal(x.panel.isConnected,false);
  const before=x.host.innerHTML;
  x.host._authSuspended=true;
  x.signal();
  x.requests[0].resolve(ok("stale"));
  await tick();
  assert.equal(x.host.innerHTML,before);
  assert.equal(x.requests.length,1);
});

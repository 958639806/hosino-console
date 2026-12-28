import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {canShowQqWhy, mount, renderQqWhy, showQqWhy} from "../public/qq-why.js";

const id = "source+1/a?b&c=3";
const at = Date.UTC(2026,0,1,17,23,56);
const key = "agent:main:qqbot:group:" + "a".repeat(32);
const row = {id,ts:at,role:"user",qqInbound:true};
const state = {schema:1,status:"ok",outcome:"unknown",evidence:"matched",ingress:"received",
  run:"unknown",decision:"unknown",delivery:"unknown",ms:{start:null,first:null,ack:null}};
const confirmed = {...state,outcome:"confirmed",delivery:"confirmed",run:"succeeded",ms:{start:120,first:701,ack:2400}};
const silent = {...state,outcome:"silent",decision:"silent",run:"succeeded",delivery:"not_attempted"};
const html = d=>renderQqWhy({...state,...d});
const dom = (content="")=>parseHTML("<!doctype html><html><body>"+content+"</body></html>").document;
const text = d=>dom(html(d)).body.textContent;
const tick = ()=>new Promise(done=>setImmediate(done));
const requests = () => {
  const calls = [];
  const rawReq = (...args) => {
    const task = Promise.withResolvers();
    calls.push({...task,args});
    return task.promise;
  };
  return {calls,rawReq};
};
function dialog(){
  const doc = dom();
  const overlay = doc.createElement("div");
  const panel = doc.createElement("div");
  const fragment = doc.createDocumentFragment();
  const {calls,rawReq} = requests();
  const close = () => {overlay.remove();overlay._onclose?.();};
  const sheet = (markup,onMount,kind) => {
    overlay.dataset.sheet = kind;
    panel.innerHTML = markup;
    overlay.append(panel);
    doc.body.append(overlay);
    onMount(panel,close);
    return close;
  };
  assert.equal(showQqWhy({key,m:row,sheet,rawReq}),close);
  const signal = node=>node.dispatchEvent(new doc.defaultView.Event("hosino:auth-suspend",{bubbles:true}));
  const suspend = ()=>{overlay._authSuspended=true;signal(overlay);fragment.append(overlay);};
  const restore = ()=>{doc.body.append(fragment);overlay._authSuspended=false;};
  const retry = panel.querySelector("[data-qw-retry]");
  const body = panel.querySelector("[data-qw-result]");
  const done = panel.querySelector("[data-qw-close]");
  return {doc,panel,overlay,body,retry,done,calls,signal,suspend,restore,close};
}

test("the menu belongs to one main/default QQ group inbound message, including an owner's QQ message",()=>{
  assert.ok(canShowQqWhy(key,row));
  assert.ok(canShowQqWhy(key,{...row,owner:true}));
  assert.ok(canShowQqWhy(key,{...row,id:0}));
  assert.ok(canShowQqWhy(key.replace("qqbot:","qqbot:default:"),row));
  for (const wrong of ["",null,key.replace("main","aux"),key.replace("qqbot:","qqbot:other:"),
    key.replace(":group:",":c2c:"),key.replace(":group:",":group:c2c:"),key+"a",key+"/x",key+" ",key+"\n"])
    assert.equal(canShowQqWhy(wrong,row),false);
  for (const field of [{id:""},{id:"unknown"},{id:-1},{id:1.2},{id:2**53},{id:"bad id"},{id:"\ud834"},{id:"x".repeat(257)},
    {ts:"1700000000000"},{ts:1700000000},{ts:NaN},{ts:at+.01},{role:"assistant"},
    {role:"tool"},{qqInbound:false,senderId:"a".repeat(32)},{qqInbound:"true"},{qqInbound:null}])
    assert.equal(canShowQqWhy(key,{...row,...field}),false);
});
test("legacy pages restrict sender hints to likely QQ rows, never a negative explicit flag",()=>{
  const old = {role:"user",id,ts:at};
  const senderId = "b".repeat(32);
  assert.equal(canShowQqWhy(key,old),false);
  assert.equal(canShowQqWhy(key,{...old,senderId}),true);
  assert.equal(canShowQqWhy(key,{...old,idempotencyKey:"channel-user:qq-message"}),true);
  for(const idempotencyKey of ["announce:v1:notice","00000000-0000-4000-8000-000000000001:user"])
    assert.equal(canShowQqWhy(key,{...old,senderId,idempotencyKey}),false);
  assert.equal(canShowQqWhy(key,{...old,senderId,qqInbound:false}),false);
  assert.equal(showQqWhy({key,m:old,sheet:()=>assert.fail("no sheet"),rawReq:()=>assert.fail("no query")}),undefined);
});
for (const [outcome,details,expected] of [
  ["started",{run:"started"},/已记录任务启动/],
  ["completed",{run:"succeeded"},/主任务已完成/],
  ["blocked",{decision:"blocked",reason:"queue_expired"},/预检排队超时/],
  ["blocked",{decision:"blocked",reason:"run_blocked"},/主任务被拦截/],
  ["blocked",{decision:"blocked"},/消息被规则拦下/],
  ["silent",silent,/本轮选择了静默/],
  ["run_failed",{run:"failed",reason:"model_error"},/主任务执行失败/],
  ["tool_failed",{toolFailed:true},/有工具调用失败/],
  ["not_attempted",{delivery:"not_attempted"},/没有尝试发送/],
  ["unconfirmed",{delivery:"unconfirmed",reason:"send_error"},/已尝试发送，尚未确认/],
  ["confirmed",confirmed,/QQ 已确认发送/],
  ["conflict",{},/记录有冲突/],
  ["unknown",{},/暂时无法判断/]
]){
  test("verdict requires explicit supporting evidence for "+outcome+" "+(details.reason||""),()=>{
    assert.match(text({...details,outcome}),expected);
    if (!["unknown","conflict"].includes(outcome)) {
      const empty=text({outcome});
      assert.match(empty,/暂时无法判断/);
      assert.doesNotMatch(empty,expected);
    }
  });
}
test("unconfirmed, no attempt, model failed and tool failed are separate facts",()=>{
  const notSent=text({...silent,preparation:true,toolFailed:true});
  assert.match(notSent,/启动前准备有记录/);
  assert.match(notSent,/工具调用有失败记录/);
  assert.match(notSent,/发往 QQ未尝试/);
  assert.doesNotMatch(notSent,/已尝试，待确认|已确认发送/);
  assert.match(text({reason:"send_error",delivery:"unconfirmed"}),/未拿到 QQ 确认/);
  const errorOnly=text({run:"succeeded",outcome:"completed",reason:"send_error",delivery:"unknown"});
  assert.match(errorOnly,/无法确定请求是否已到达平台/);
  assert.doesNotMatch(errorOnly,/已尝试，待确认|未尝试/);
  assert.match(text({run:"failed",reason:"model_error"}),/模型处理返回错误/);
  const tried=text({run:"succeeded",outcome:"completed",delivery:"unknown"});
  assert.match(tried,/发往 QQ未核实/);
  assert.doesNotMatch(tried,/未尝试|主动静默/);
  const failedAfterSend=text({...confirmed,toolFailed:true});
  assert.match(failedAfterSend,/有失败记录/);
  assert.match(failedAfterSend,/QQ 已确认发送/);
});
test("missing logs do not erase a separate verified receipt, conflicts suppress conclusions",()=>{
  for (const evidence of ["incomplete","busy","missing","unavailable"]) {
    const out=dom(html({...confirmed,evidence})).body;
    assert.match(out.textContent,/QQ 已确认发送/);
    assert.ok(out.querySelector(".qw-note"));
  }
  for(const d of [{...confirmed,evidence:"conflict"},{...silent,delivery:"confirmed"},{...silent,delivery:"unconfirmed"},{...confirmed,outcome:"conflict"}]){
    const out=text(d);
    assert.match(out,/记录有冲突/);
    assert.doesNotMatch(out,/已确认发送|主动静默|收件后|未尝试/);
  }
});
test("relative clocks keep real zero, hide missing and conflicting intervals and do not claim read status",()=>{
  const out=text({...confirmed,ms:{start:0,first:0.0001,ack:2400}});
  assert.match(out,/收件后 0 毫秒 启动/);
  assert.match(out,/插件收到首段文字收件后 不到 0.001 毫秒/);
  assert.match(out,/收件后 2.4 秒 确认/);
  assert.doesNotMatch(out,/模型首 token|对方已读/);
  for (const ms of [{start:null,first:undefined,ack:NaN},{start:-1,first:"123",ack:86400001}]){
    assert.doesNotMatch(text({...confirmed,ms}),/收件后/);
  }
  for (const ms of [{start:2,first:1,ack:3},{start:2,first:4,ack:3},{start:2,ack:1}]) {
    const out=text({...confirmed,ms});
    assert.match(out,/先后不一致/);
    assert.match(out,/QQ 已确认发送/);
    assert.doesNotMatch(out,/收件后/);
  }
  assert.doesNotMatch(text({...confirmed,ingress:"unknown"}),/收件后/);
  assert.doesNotMatch(text({...confirmed,delivery:"unknown"}),/2\.4 秒|已确认发送/);
});
test("unmatched, ineligible, unknown versions and synthetic log payloads never appear as verdicts",()=>{
  const extra='<img onerror="window.forged=true" src=x>ROBOTfixture';
  for(const payload of [
    null,{}, {...confirmed,schema:2},{...confirmed,status:"not_found"},{...confirmed,status:"unsupported"},
    {schema:1,status:"ok",outcome:extra,reason:extra,decision:extra,evidence:extra,run:extra,
       toolFailed:extra,delivery:extra,ingress:extra,detail:extra,id:extra,ms:{start:extra,first:extra,ack:extra}},
    {schema:1,status:"ok",outcome:"constructor",reason:"toString",evidence:"__proto__"}
  ]) {
    const out=renderQqWhy(payload);
    assert.doesNotMatch(out,/onerror|ROBOTfixture|constructor|__proto__|QQ 已确认发送|<img/);
  }
  assert.match(text({status:"not_found"}),/找不到这条消息/);
  assert.match(text({status:"unsupported"}),/不支持核对/);
});
test("one explicit GET, correct encoded query, no ID in sheet, refresh and close are independent",async()=>{
  const x=dialog();
  assert.equal(x.overlay.dataset.sheet,"qq-why");
  assert.equal(x.panel.getAttribute("aria-labelledby"),x.panel.querySelector("h2").id);
  assert.equal(x.body.getAttribute("aria-live"),"polite");
  assert.ok(x.retry.disabled);
  assert.equal(x.body.getAttribute("aria-busy"),"true");
  assert.match(x.panel.textContent,/2026-01-02 01:23:56 · UTC\+8/);
  await x.retry.onclick();
  assert.equal(x.calls.length,1);
  const [method,path]=x.calls[0].args;
  assert.equal(method,"GET");
  const url=new URL(path,"https://unit.invalid");
  assert.equal(url.pathname,"/api/qq/why");
  assert.deepEqual(Object.fromEntries(url.searchParams),{key,id,at:String(at)});
  x.calls[0].resolve({...confirmed,key,id});
  await tick();
  assert.equal(x.retry.disabled,false);
  assert.equal(x.body.getAttribute("aria-busy"),"false");
  assert.match(x.body.textContent,/QQ 已确认发送/);
  assert.doesNotMatch(x.panel.innerHTML,/source\+1|agent:main:qqbot/);
  const retry=x.retry.onclick();
  assert.deepEqual(x.calls[1].args,["GET",path+"&refresh=1"]);
  await x.retry.onclick();
  assert.equal(x.calls.length,2);
  x.calls[1].resolve(silent);
  await retry;
  assert.match(x.body.textContent,/本轮选择了静默/);
  assert.doesNotMatch(x.body.textContent,/QQ 已确认发送/);
  x.done.click();
  assert.equal(x.panel.isConnected,false);
});
test("re-authentication invalidates every outstanding response, including old errors and finally",async()=>{
  const x=dialog();
  x.signal(x.overlay);
  x.overlay._authSuspended=true;x.signal(x.panel);x.overlay._authSuspended=false;
  assert.equal(x.retry.disabled,true);
  x.suspend();
  assert.match(x.body.textContent,/已重新登录/);
  await x.retry.onclick();
  assert.equal(x.calls.length,1);
  x.restore();
  const second=x.retry.onclick();
  x.calls[0].resolve(confirmed);await tick();
  assert.equal(x.retry.disabled,true);
  assert.doesNotMatch(x.body.textContent,/QQ 已确认发送/);
  x.suspend();x.restore();
  const third=x.retry.onclick();
  x.calls[2].resolve(silent);await third;
  x.calls[1].reject(Object.assign(new Error("hidden"),{status:401}));await second;
  assert.match(x.body.textContent,/本轮选择了静默/);
  x.suspend();x.restore();
  assert.doesNotMatch(x.body.textContent,/本轮选择了静默/);
  assert.equal(x.calls.length,3);
  assert.equal(x.retry.disabled,false);
});
test("closing or releasing a panel prevents later responses from changing it",async()=>{
  const x=dialog();
  x.done.click();
  const before=x.body.innerHTML;
  x.calls[0].resolve(confirmed);await tick();
  assert.equal(x.body.innerHTML,before);
  for (const released of [true,false]){
    let live=true;
    const req=requests();
    const host=dom().body;
    const cleanup=await mount(host,{message:{key,id,at},alive:()=>live,rawReq:req.rawReq});
    assert.equal(host.querySelector("[data-qw-close]"),null);
    const initial=host.innerHTML;
    if (released) cleanup();else live=false;
    req.calls[0].resolve(confirmed);await tick();
    assert.equal(host.innerHTML,initial);
    cleanup();
  }
});
test("safe error rendering distinguishes deployment, login, permissions, rate limit and network errors",async()=>{
  for(const [status,label]of [[400,/定位信息/],[401,/重新登录/],[403,/无权/],[404,/暂未提供/],[429,/频繁/],[501,/暂未提供/],[503,/暂时失败/],[0,/暂时失败/]]){
    const x=dialog();
    x.calls[0].reject({status,message:"private-detail",detail:"private-detail"});
    await tick();
    assert.match(x.body.textContent,label);
    assert.doesNotMatch(x.body.textContent,/private-detail/);
    assert.equal(x.retry.disabled,false);
    x.close();
  }
});
test("standalone mount does no work on invalid, absent or closed target",async()=>{
  for (const message of [null,{}, {key,id,at:123}]){
    const host=dom().body;
    const cleanup=await mount(host,{message,rawReq:()=>assert.fail("no request")});
    assert.match(host.textContent,/缺少消息定位信息/);cleanup();
  }
  const d=dom();
  const host=d.createElement("aside");
  const cleanup=await mount(host,{message:{key,id,at},rawReq:()=>assert.fail("no request")});
  assert.equal(host.innerHTML,"");cleanup();
});

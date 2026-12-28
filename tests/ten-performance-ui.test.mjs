import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {mount} from "../public/reply-performance.js";
import {createReplyPerformance} from "../reply-performance.mjs";

const now = Date.UTC(2026,2,14,16,4,5);
const gid = "g-"+"a".repeat(16), mid = "m-"+"f".repeat(16);
const target = {key:"agent:main:qqbot:group:"+"a".repeat(32),id:"assistant-abc",at:now-1000};
const blank = {samples:0,avgMs:null,p50Ms:null,p95Ms:null,maxMs:null};
const first = {key:"first",label:"收件 → QQ 首段",samples:20,avgMs:1250,p50Ms:970,p95Ms:4200,maxMs:5150};
const after = {key:"after",label:"QQ 首段 → 确认",samples:20,avgMs:600,p50Ms:710,p95Ms:890,maxMs:910};
const bottleneck = {key:"first",ms:1250,samples:20,segments:[{key:"first",ms:1250},{key:"after",ms:600}]};
const slow = {
  group:"示例群", at:now-8000, model:"示例 / 模型一",totalMs:6000, firstTextMs:5150, jump:target, hasDetail:true,estimated:true,
  stages:[{key:"first",label:first.label,ms:5150},{key:"after",label:after.label,ms:850},{key:"preflight",label:"预检排队",ms:.045}],
  bottleneck:{key:"first",ms:5150,segments:[{key:"first",ms:5150},{key:"after",ms:850}]}
};

function sample(params, changes={}) {
  const hours=Number(params.get("hours"));
  return {
    schema:1,now,from:now-hours*3600_000,hours,group:params.get("group"),model:params.get("model"),
    source:{status:"ready",complete:true,lastLogAt:now-1000},
    groups:[{value:gid,label:"示例群"}],
    models:[{value:mid,label:"示例 / 模型一"},{value:"unknown",label:"模型未记录"}],
    counts:{received:25,confirmed:23,firstText:20,estimated:1,detailed:4,unattributedModel:2,excluded:3},
    total:{samples:23,avgMs:2450,p50Ms:1900,p95Ms:5190,maxMs:6000},
    bottleneck,
    stages:[first,after,{key:"tools",label:"工具",...blank}],
    slow:[slow,{...slow,totalMs:5000,jump:null,bottleneck:null,stages:[],firstTextMs:null,estimated:false,model:null}],
    ...changes,
  };
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function build(request=sample, ctx={}) {
  const {document,window}=parseHTML('<html><body><main></main></body></html>');
  const host=document.querySelector('main');
  const calls=[],jumps=[],alerts=[];
  let alive=true;
  const context={
    rawReq:(method,url,body)=>{
      const parsed=new URL(url,"https://example.invalid");
      calls.push({method,path:parsed.pathname,query:parsed.search.slice(1),body});
      return request(parsed.searchParams,calls.length);
    },
    alive:()=>alive,openTrace:r=>{jumps.push(r);},toast:r=>alerts.push(r),...ctx
  };
  const q=sel=>host.querySelector(sel);
  const qa=sel=>[...host.querySelectorAll(sel)];
  const click=async sel=>{q(sel).click(); await flush();};
  const choose=async (type,value)=>{
    const select=q(`[data-qpf-select="${type}"]`);
    select.querySelector(`[value="${value}"]`).selected=true;
    select.dispatchEvent(new window.Event("change",{bubbles:true}));
    await flush();
  };
  const mounted=mount(host,context);
  return {q,qa,host,click,choose,calls,jumps,alerts,mounted,leave:()=>{alive=false;}};
}
const refresh="[data-qpf-refresh]", reset="[data-qpf-reset]", one='[data-qpf-hours="1"]', six='[data-qpf-hours="6"]';
const text=node=>node.textContent.replace(/\s+/g," ").trim();

test("the real reader and mounted UI agree on confirmed rounds, precise jumps and model scope",async()=>{
  const start=now-8000, group="a".repeat(32), id="ROBOT-EXAMPLE-A", sid="sample-owner";
  const log=(phase,elapsed)=>({phase,elapsed,accountId:"default",group,id,at:start+elapsed});
  const reader=createReplyPerformance({
    groups:()=>[{key:target.key,label:"合成样本群"}],
    now:()=>now,logs:{version:1,refresh:()=>({status:"ready",complete:true,lastLogAt:now}),
      timingBuckets:()=>[[log("received",0),log("first-partial",1250),log("qq-send-ok",2400)]]}
  });
  const u=build(query=>reader.read(query,sid));
  await u.mounted;
  assert.equal(text(u.q(".qpf-stats dd")),"2.4 秒");
  assert.equal(text(u.q(".qpf-comparison h2")),"等首段更久");
  assert.equal(text(u.q(".qpf-subject b")),"合成样本群");
  assert.equal(u.q("[data-qpf-trace]"),null);
  reader.observe({key:target.key,id:target.id,inbound:id,result:{
    schema:1,status:"ok",scope:"turn",at:target.at,logStatus:"ready",provider:"example",model:"model-A",
    phases:{receivedAt:start,firstTextMs:1250,preflightMs:0.35,queueMs:0},
    delivery:{status:"qq_send_log",scope:"turn",at:start+2400,afterMs:2400}
  }},sid);
  await u.click(refresh);
  assert.match(text(u.q(".qpf-bars")),/0.35 毫秒/);
  assert.match(text(u.q(".qpf-subject small")),/example\/model-A/);
  const mt=u.q('[data-qpf-select="model"] option[value^="m-"]');
  assert.ok(mt);
  await u.choose("model",mt.value);
  await u.click("[data-qpf-trace]");
  assert.deepEqual(u.jumps,[target]);
  reader.logout(sid);
  await u.click(reset);
  assert.equal(u.q("[data-qpf-trace]"),null);
  assert.doesNotMatch(text(u.host),/model-A/);
});

test("one aggregate GET, UTC+8 rollover and meaningful metric labels",async()=>{
  const u=build();
  await u.mounted;
  assert.deepEqual(u.calls,[{method:"GET",path:"/api/qq/performance",query:"hours=24&group=all&model=all",body:undefined}]);
  assert.equal(text(u.q("h1")),"回复性能");
  assert.match(text(u.q("[data-qpf-date]")),/03\/14 00:04 至 03\/15 00:04 · UTC\+8/);
  assert.match(text(u.q(".qpf-coverage")),/23 \/ 25 轮可计时/);
  assert.deepEqual(u.qa(".qpf-stats dd").map(text),["2.45 秒","1.9 秒","5.19 秒","6 秒"]);
  assert.equal(text(u.q(".qpf-estimate")),"可计时的回复中，有 1 轮按系统日志估算间隔。");
  assert.match(text(u.q(".qpf-scope")),/2 轮未记录模型，另有 3 轮因记录冲突排除/);
  assert.match(text(u.q(".qpf-comparison")),/等首段更久.*20 轮.*1.25 秒.*600 毫秒/);
  assert.equal(u.q(".qpf-comparison .qpf-comp i").style.width,"67.568%");
  assert.match(text(u.q(".qpf-row summary")),/03\/15 00:03:57.*约 6 秒/);
  assert.match(text(u.q(".qpf-timing-source")),/估算/);
  assert.match(text(u.q(".qpf-more")),/0.045 毫秒/);
  assert.equal(u.q(".qpf-row .qpf-more dl").children.length,1);
  assert.equal(u.qa(".qpf-row").length,2);
  assert.match(text(u.qa(".qpf-row")[1]),/模型未记录.*暂无可核对/);
  assert.equal(u.q(".qpf-data").getAttribute("aria-busy"),"false");
  assert.equal(u.q("button:not([type=button])"),null);
  assert.equal(u.qa("select:not([disabled])").length,2);
});
test("the header always links back to sessions, including unavailable and empty states",async()=>{
  for(const fn of [sample,()=>{throw new Error("offline");},req=>sample(req,{counts:{received:0,confirmed:0},total:blank,stages:[],slow:[]})]) {
    const u=build(fn);
    const back=u.q('.qpf-head a[aria-label="返回会话"]');
    assert.ok(back);
    assert.equal(back.getAttribute("href"),"#/sessions");
    assert.equal(text(back),"会话");
    await u.mounted;
    assert.equal(u.q(".qpf-back"),back);
    assert.equal(u.qa('a[href="#/sessions"]').length,1);
  }
});
test("switching metrics uses independent per-stage samples without another network request",async()=>{
  const u=build();
  await u.mounted;
  assert.equal(u.qa(".qpf-bars li").length,2);
  assert.match(text(u.q(".qpf-missing")),/1 项未采到.*工具/);
  assert.equal(u.qa(".qpf-track i")[1].style.width,"48.000%");
  for (const [key,value] of [["p95Ms","4.2 秒"],["p50Ms","970 毫秒"],["maxMs","5.15 秒"],["avgMs","1.25 秒"]]) {
    await u.click(`[data-qpf-metric="${key}"]`);
    assert.equal(text(u.q(".qpf-bars strong")),value);
    assert.equal(u.q("[data-qpf-metric][aria-pressed=true]").dataset.qpfMetric,key);
  }
  assert.equal(u.calls.length,1);
});
test("only verified target keys open a trace, without exposing IDs in markup or inferring a timestamp",async()=>{
  const u=build(req=>sample(req,{slow:[slow,
    ...[null,{...target,key:"agent:main:main"},{...target,key:target.key+"/another"},{...target,id:"bad id"},{...target,at:null}]
      .map(jump=>({...slow,jump}))]}));
  await u.mounted;
  assert.equal(u.qa("[data-qpf-trace]").length,1);
  assert.equal(u.host.innerHTML.includes(target.key),false);
  assert.equal(u.host.innerHTML.includes(target.id),false);
  await u.click("[data-qpf-trace]");
  assert.deepEqual(u.jumps,[target]);
  assert.equal(u.calls.length,1);
  const disabled=build(sample,{openTrace:null});
  await disabled.mounted;
  assert.equal(disabled.q("[data-qpf-trace]"),null);
});
test("the filters combine, include the unknown model option, and reset",async()=>{
  const u=build();
  await u.mounted;
  await u.click(one);
  await u.choose("group",gid);
  await u.choose("model",mid);
  assert.equal(u.calls.at(-1).query,`hours=1&group=${gid}&model=${mid}`);
  await u.choose("model","unknown");
  assert.equal(u.calls.at(-1).query,`hours=1&group=${gid}&model=unknown`);
  await u.click(reset);
  assert.equal(u.calls.at(-1).query,"hours=24&group=all&model=all");
  assert.equal(u.q(reset).disabled,true);
  assert.equal(u.q('[data-qpf-select="group"]').value,"all");
  assert.equal(u.q('[data-qpf-select="model"]').value,"all");
});
test("zeros, unknowns and invalid numbers cannot turn into each other",async()=>{
  const u=build(req=>sample(req,{
    stages:[{...first,avgMs:0},{...after,avgMs:0},{key:"tools",label:"工具",...blank}],
    total:{samples:23,avgMs:0,p50Ms:0,p95Ms:null,maxMs:Infinity},
    bottleneck:{key:"tie",samples:3,ms:0,segments:[{key:"first",ms:0},{key:"after",ms:0}]}
  }));
  await u.mounted;
  assert.deepEqual(u.qa(".qpf-stats dd").map(text),["0 毫秒","0 毫秒","—","—"]);
  assert.match(text(u.q(".qpf-comparison")),/两段平均耗时相同/);
  assert.equal(u.q(".qpf-comparison .qpf-comp"),null);
  assert.deepEqual(u.qa(".qpf-bars .qpf-track i").map(x=>x.style.width),["0.000%","0.000%"]);
  assert.doesNotMatch(u.host.innerHTML,/NaN|Infinity|undefined/);
});
test("no reliable total still shows independently recorded stages",async()=>{
  const u=build(req=>sample(req,{total:blank,counts:{received:11,confirmed:0,firstText:6,detailed:2,estimated:0,excluded:1,unattributedModel:1},stages:[{...first,samples:6}],slow:[],bottleneck:null}));
  await u.mounted;
  assert.match(text(u.host),/还没有可核对的收件到确认间隔/);
  assert.deepEqual(u.qa(".qpf-stats dd").map(text),["—","—","—","—"]);
  assert.match(text(u.q(".qpf-bars")),/6 轮.*1.25 秒/);
  assert.equal(u.q(".qpf-comparison"),null);
  assert.doesNotMatch(text(u.host),/发送失败|未发送|0 毫秒/);
});
test("no samples, truncated index, stale and missing sources are separate states",async()=>{
  for (const [status,complete,hint] of [["ready",true,/^$/],["partial",false,/部分/],["ready",false,/部分/],["stale",false,/较早/],["missing",false,/没有可读取/]]) {
    const u=build(req=>sample(req,{total:blank,source:{status,complete,lastLogAt:now-9999},counts:{received:0,confirmed:0},stages:[],slow:[],bottleneck:null}));
    await u.mounted;
    assert.match(text(u.q(".qpf-feedback")),hint);
    assert.match(text(u.q(".qpf-empty")),/暂无可统计/);
    assert.equal(u.q(".qpf-overview"),null);
  }
});
test("server-provided labels are inert even in options and untrusted values cannot become query parameters",async()=>{
  const evil='</option><script>alert(1)</script><img src=x onerror="bad()">';
  const u=build(req=>sample(req,{
    groups:[{value:gid,label:evil},{value:'" autofocus',label:'invalid'}],models:[{value:mid,label:evil}],
    stages:[{...first,key:evil,label:evil}],slow:[{...slow,group:evil,model:evil,stages:[{label:evil,ms:.03}]}]
  }));
  await u.mounted;
  assert.equal(u.q("script,img,[onerror],[autofocus]"),null);
  assert.equal(u.q(".qpf-subject b").textContent,evil);
  assert.equal(u.q('[data-qpf-select="group"]').options.length,2);
  assert.equal(u.q(".qpf-track").dataset.qpfStage,"other");
  assert.equal(u.calls.length,1);
});
test("out-of-order filter results cannot overwrite newer reports",async()=>{
  const d=Promise.withResolvers();
  const u=build((request,index)=>index===2 ? d.promise.then(()=>sample(request)) : sample(request));
  await u.mounted;
  await u.click(one);
  assert.equal(u.q(".qpf-overview"),null);
  assert.equal(u.q(refresh).disabled,true);
  await u.click(six);
  const newest=u.host.innerHTML;
  d.resolve();
  await flush();
  assert.equal(u.host.innerHTML,newest);
  assert.equal(u.q("[data-qpf-hours][aria-pressed=true]").dataset.qpfHours,"6");
  assert.equal(u.q(refresh).disabled,false);
});
test("same-query refresh failure marks earlier readings, rejected filters clear them, reset succeeds",async()=>{
  const u=build((query,index)=>{
    if(index===2) throw new Error("private upstream issue");
    if(index===3) throw Object.assign(new Error("invalid"),{status:400});
    return sample(query);
  });
  await u.mounted;
  await u.click(refresh);
  assert.match(text(u.q(".qpf-feedback")),/上次结果/);
  assert.ok(u.q(".qpf-overview"));
  assert.doesNotMatch(u.host.innerHTML,/private upstream issue/);
  await u.choose('group',gid);
  assert.match(text(u.q(".qpf-feedback")),/重置/);
  assert.equal(u.q(".qpf-overview"),null);
  await u.click(reset);
  assert.ok(u.q(".qpf-overview"));
  assert.equal(text(u.q(".qpf-feedback")),"");
});
test("reject mismatched filter payload rather than mixing cohorts",async()=>{
  const u=build(req=>sample(req,{group:gid}));
  await u.mounted;
  assert.match(text(u.q(".qpf-feedback")),/暂时无法读取/);
  assert.equal(u.q(".qpf-overview"),null);
});
test("after auth loss all older data and group/model options disappear",async()=>{
  for(const status of [401,403]) {
    const u=build((req,index)=>{
      if(index>1)throw Object.assign(new Error("do not echo"),{status});
      return sample(req);
    });
    await u.mounted;
    await u.click(refresh);
    assert.match(text(u.q(".qpf-feedback")),/登录状态已变化/);
    assert.doesNotMatch(text(u.host),/示例群|模型一|do not echo/);
    assert.equal(u.q(".qpf-overview"),null);
  }
});
test("suspending auth clears earlier data and invalidates pending GET even when the page is restored",async()=>{
  const d=Promise.withResolvers();
  const u=build((req,index)=>index===2 ? d.promise.then(()=>sample(req)) : sample(req));
  await u.mounted;
  await u.click(refresh);
  u.host.dispatchEvent(new u.host.ownerDocument.defaultView.Event("hosino:auth-suspend"));
  d.resolve();
  await flush();
  assert.doesNotMatch(text(u.host),/示例群|模型一/);
  assert.equal(u.q(".qpf-overview"),null);
  assert.equal(u.q(refresh).disabled,false);
  await u.click(refresh);
  assert.ok(u.q(".qpf-overview"));
  assert.equal(u.calls.length,3);
});
test("cleanup, route departure and unrelated replacement reject delayed responses",async()=>{
  const d=Promise.withResolvers();
  const u=build((req,index)=>index===2 ? d.promise.then(()=>sample(req)) : sample(req));
  const cleanup=await u.mounted;
  await u.click(refresh);
  cleanup();
  d.resolve();
  await flush();
  assert.equal(u.host.children.length,0);
  for(const replaced of [false,true]) {
    const d=Promise.withResolvers();
    const v=build(req=>d.promise.then(()=>sample(req)));
    if(replaced)v.host.innerHTML="<p>已切换</p>";
    else v.leave();
    d.resolve();
    const clean=await v.mounted;
    assert.equal(v.q(".qpf-overview"),null);
    clean();
    assert.equal(v.host.textContent,replaced?"已切换":"");
  }
});

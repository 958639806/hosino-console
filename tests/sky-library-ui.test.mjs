import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { parseHTML } from "linkedom";
import { mountMemorySky } from "../public/memory-sky.js";
import { makeMemoryTrail, mountMemoryLookup } from "../public/memsearch-adapter.js";

const host=()=>parseHTML("<html><body><main></main></body></html>").document.querySelector("main");
const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const page={nodes:[{
  id:"mem-test", kind:"memory", title:"测试条目", text:"样本正文", source:"示例成员",
  at:Date.now(), subject:"a".repeat(20), subjectType:"person", personName:"示例成员",
  visibility:"private", topic:"日常", topics:[], topicLabels:{},
}],unavailable:[],ordered:true,limited:true};
const select=(el,value)=>{
  [...el.options].find(o=>o.value===value).selected=true;
  el.onchange();
};

test("a sky miss carries the exact draft into one keyword search, then back without a new search",async t=>{
  const draft=makeMemoryTrail(), sky=host(), lookup=host(), sent=[];
  const q=s=>sky.querySelector(s);
  const options={
    draft:draft.page("sky",1),
    request:async(method,path)=>{
      assert.equal(method,"GET");
      assert.equal(path,"/api/memory/sky");
      return page;
    },
    searchLibrary:filters=>Object.assign(draft.page("lookup",2),filters,{fromSky:true,runOnce:true}),
  };
  t.after(()=>sky._releaseSky?.());
  await mountMemorySky(sky,options);
  assert.match(q("#ms-coverage").textContent,/已载入 1 条长期记忆/);
  select(q("[data-days]"),"7");
  select(q("[data-source]"),page.nodes[0].subject);
  q("input").value="远处的星"; q("input").oninput();
  assert.match(q(".ms-info").textContent,/没找到/);
  assert.equal(sky.querySelectorAll("[data-library]").length,2);
  q(".ms-empty [data-library]").click();
  sky._releaseSky();
  const opts={
    draft:draft.page("lookup",2),esc,fmtTime:String,
    semantic:()=>assert.fail("unexpected semantic lookup"),
    keyword:async request=>{
      sent.push(request);
      return {items:[{text:"<b>远处的星</b>",source:"<u>示例</u>"}],total:1};
    },
  };
  mountMemoryLookup(lookup,opts);await settle();
  assert.deepEqual(sent,[{query:"远处的星",scope:page.nodes[0].subject,days:7,offset:0}]);
  assert.equal(lookup.querySelector(".mk-results mark").textContent,"远处的星");
  assert.equal(lookup.querySelector(".mk-results :is(b,u)"),null);
  assert.ok(lookup.querySelector("[data-sky-back]"));
  mountMemoryLookup(lookup,opts);await settle();
  assert.equal(sent.length,1);
  await mountMemorySky(sky,options);
  assert.equal(q("input").value,"远处的星");
  assert.equal(q("[data-days]").value,"7");
  assert.equal(q("[data-source]").value,page.nodes[0].subject);
  q("[data-reset]").click();
  assert.equal(q(".ms-text").textContent,"样本正文");
});

test("empty or unavailable libraries offer lookup without submitting blank queries",async t=>{
  const sky=host(),lookup=host();
  t.after(()=>sky._releaseSky?.());
  let draft,calls=0;
  await mountMemorySky(sky,{
    request:async()=>({nodes:[],unavailable:["memory"]}),
    searchLibrary:data=>{draft={...data,runOnce:true};},
  });
  assert.match(sky.querySelector("#ms-coverage").textContent,/暂不可读/);
  sky.querySelector(".ms-empty [data-library]").click();
  mountMemoryLookup(lookup,{draft,esc,fmtTime:String,keyword:()=>{calls++;}});
  await settle();
  assert.equal(calls,0);
  assert.equal(lookup.querySelector("#mk-q").value,"");
});

test("editing cancels obsolete results, manual pagination keeps the current filters, and semantic mode stays separate",async()=>{
  const body=host(),q=s=>body.querySelector(s),pending=[],draft={};
  let semantic=0;
  mountMemoryLookup(body,{
    draft,esc,fmtTime:String,
    semantic:async node=>{semantic++;node.innerHTML='<input id="cp-q">';},
    keyword:args=>new Promise(resolve=>pending.push({args,resolve})),
  });
  const input=q("#mk-q"), go=()=>q("form").onsubmit({preventDefault(){}});
  input.value="旧查询";input.oninput();
  assert.equal(pending.length,0);
  go();go();assert.equal(pending.length,1);
  input.value="新查询";input.oninput();
  go();
  pending[0].resolve({items:[{text:"旧查询",source:"示例"}],total:1});
  pending[1].resolve({items:[{text:"新查询一",source:"示例"}],total:2});
  await settle();
  assert.doesNotMatch(q(".mk-results").textContent,/旧查询/);
  q("[data-more]").click();
  assert.deepEqual(pending[2].args,{query:"新查询",scope:"",days:0,offset:1});
  pending[2].resolve({items:[{text:"新查询二",source:"示例"}],total:2});
  await settle();
  assert.equal(body.querySelectorAll(".mk-results .row").length,2);
  assert.equal(q("[data-more]").hidden,true);
  assert.equal(semantic,0);
  q("[data-semantic]").click();await settle();
  assert.equal(semantic,1);
  assert.equal(q("#cp-q").value,"新查询");
  q("[data-keyword]").click();
  assert.equal(q("#mk-q").value,"新查询");
  assert.equal(pending.length,3);
});

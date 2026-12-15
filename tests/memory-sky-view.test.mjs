import test from "node:test";
import assert from "node:assert/strict";
import {parseHTML} from "linkedom";
import {skySelection,mountMemorySky} from "../public/memory-sky.js";

const now=Date.parse("2026-12-15T20:30:00+08:00");
const nodes=Array.from({length:27},(_,i)=>({id:"item-"+i,kind:"memory",title:"标题 "+i,
  at:i?now-i*86400000:null,source:i===1?"朋友 A":"某个群",text:i?"今天在读书":"<img onerror=alert(1)>",
  topics:["books"],topicLabels:{books:"阅读"},topic:"阅读",subject:""}));
const host=()=>parseHTML("<html><body><main></main></body></html>").document.querySelector("main");
test("sky matches topics, labels, dates, aliases and never treats undated records as recent",()=>{
  assert.equal(skySelection(nodes,{query:"朋友 a"}).length,1);
  assert.equal(skySelection(nodes,{query:" 阅读 ",now,days:7}).length,7);
  assert.equal(skySelection(nodes,{kind:"diary"}).length,0);
});
test("the map paginates the sample, supports deep links and escapes delivered text",async()=>{
  const root=host();
  await mountMemorySky(root,{sub:"star/item-25",request:async()=>({nodes,ordered:true,limited:false,unavailable:["diary"]})});
  const q=s=>root.querySelector(s);
  assert.match(q(".ms-notice").textContent,/小窝/);
  assert.equal(root.querySelectorAll("[data-star]").length,3);
  assert.equal(q("[data-star=item-25]").getAttribute("aria-pressed"),"true");
  q('[data-pg="-1"]').click();
  assert.equal(root.querySelectorAll("[data-star]").length,24);
  assert.equal(q(".ms-text").textContent,nodes[0].text);assert.equal(q(".ms-text img"),null);
  q("[data-expand]").click();
  q("[data-index=item-26]").click();
  assert.equal(q("[data-star=item-26]").getAttribute("aria-pressed"),"true");
  root._releaseSky();assert.equal(q(".sky-map"),null);
});
test("destroyed routes ignore late results and never keep an observer alive",async()=>{
  const root=host();
  let resolve;
  const pending=mountMemorySky(root,{request:()=>new Promise(r=>resolve=r)});
  root._releaseSky();root.innerHTML="<b>new page</b>";
  resolve({nodes,ordered:true,limited:true});await pending;
  assert.equal(root.textContent,"new page");
});

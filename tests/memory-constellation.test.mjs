import test from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import { mountConstellation } from "../public/memory-constellation.js";

const sample = n => Array.from({length:n}, (_,i)=>({
  id:"n"+i, title:"第"+i+"颗星星与咖啡的回忆", kind:["memory","opinion","diary"][i%3], topic:"咖啡", at:1600000000000+i,
}));
const chain = n => Array.from({length:n-1},(_,i)=>({from:"n"+i,to:"n"+(i+1),reason:"共同话题"}));
function setup(w,h,count,override={}) {
  const {document,window}=parseHTML("<html><body><div id='host'></div></body></html>");
  const host=document.querySelector("#host"), calls=[];
  Object.defineProperties(host,{clientWidth:{value:w,configurable:true},clientHeight:{value:h,configurable:true}});
  const api=mountConstellation(host,{nodes:sample(count),edges:chain(count),selected:"n0",onSelect:id=>calls.push(id),...override});
  const all=s=>Array.from(host.querySelectorAll(s));
  return {api,host,window,calls,all};
}
const num=s=>Number.parseFloat(s);
const point=b=>({x:num(b.style.left),y:num(b.style.top)});
function checkGeometry(state,w,h) {
  const hit=num(state.host.firstChild.style.getPropertyValue("--sky-hit"));
  const positions=state.all(".sky-node").map(point);
  assert.ok(hit>=32 && hit<=44);
  for (const [i,a] of positions.entries()) {
    assert.ok(a.x>=hit/2-.5 && a.x+hit/2<=w+.5 && a.y>=hit/2-.5 && a.y+hit/2<=h+.5);
    for (const b of positions.slice(i+1)) {
      assert.ok(Math.abs(a.x-b.x)>=hit || Math.abs(a.y-b.y)>=hit,"overlapping touch targets");
    }
  }
  const tips=state.all(".sky-tip:not([hidden])").map(t=>({...point(t),w:num(t.style.width),h:22}));
  assert.equal(state.all(".sky-tip.sky-hot:not([hidden])").length,1);
  for (const [i,a] of tips.entries()) {
    assert.ok(a.x>=0 && a.x+a.w<=w && a.y>=0 && a.y+a.h<=h,"label clipped");
    for (const b of positions) {
      assert.ok(a.x+a.w<=b.x-9 || a.x>=b.x+9 || a.y+a.h<=b.y-9 || a.y>=b.y+9,"label hides star");
    }
    for (const b of tips.slice(i+1)) {
      assert.ok(a.x+a.w<=b.x || a.x>=b.x+b.w || a.y+a.h<=b.y || a.y>=b.y+b.h,"overlapping labels");
    }
  }
}

test("star map keeps labels and hit areas apart on narrow, full, and wide skies without moving on selection",()=>{
  for (const [width,height,count] of [[242,370,36],[280,370,36],[320,370,25],[340,370,36],[385,370,7],[628,460,36],[980,460,36],[340,370,1]]) {
    const state=setup(width,height,count), initial=state.all(".sky-node").map(point);
    for (let i=0;i<count;i+=3) {
      state.api.select("n"+i);
      checkGeometry(state,width,height);
      assert.deepEqual(state.all(".sky-node").map(point),initial);
      assert.equal(state.all("[aria-pressed=true]")[0].dataset.star,"n"+i);
    }
    assert.deepEqual(state.calls,[]);
    state.api.destroy();
  }
});

test("star map activates real nodes only and ignores duplicate, self and dangling edges",()=>{
  const nodes=sample(3);
  nodes[0].title='<svg onload="intrude()">环游星空</svg>';
  const state=setup(700,420,3,{nodes:[...nodes,nodes[0]],edges:[...chain(3),{from:"n1",to:"n0"},{from:"n2",to:"n2"},{from:"n2",to:"missing"}]});
  const {all,host,api,calls}=state;
  const segments=css=>(host.querySelector(css).getAttribute("d").match(/M/g)||[]).length;
  assert.equal(all(".sky-node").length,3);
  assert.equal(all("[onload]").length,0);
  assert.ok(all(".sky-node")[0].getAttribute("aria-label").includes(nodes[0].title));
  assert.equal(segments(".sky-lit"),1);
  assert.equal(segments(".sky-base"),1);
  const button=all(".sky-node")[1];
  button.click();
  assert.deepEqual(calls,["n1"]);
  assert.equal(button.getAttribute("aria-pressed"),"true");
  assert.equal(segments(".sky-lit"),2);
  assert.equal(segments(".sky-base"),0);
  api.select("unmatched");
  assert.equal(all("[aria-pressed=true]").length,0);
  assert.equal(segments(".sky-lit"),0);
  api.destroy(); api.destroy(); button.click();
  assert.deepEqual(calls,["n1"]);
  assert.equal(host.childNodes.length,0);
});

test("star map provides a single tab stop and keyboard navigation without triggering selection",()=>{
  const {all,api,calls,window}=setup(400,370,5);
  const buttons=all("button");
  const key=(b,value)=>b.dispatchEvent(Object.assign(new window.Event("keydown",{cancelable:true}),{key:value}));
  key(buttons[0],"End");
  assert.equal(buttons[4].getAttribute("tabindex"),"0");
  assert.equal(all('[tabindex="0"]').length,1);
  key(buttons[4],"Home");
  assert.equal(buttons[0].getAttribute("tabindex"),"0");
  key(buttons[0],point(buttons[1]).x>point(buttons[0]).x ? "ArrowRight" : "ArrowLeft");
  assert.equal(buttons[0].getAttribute("tabindex"),"-1");
  assert.equal(all('[tabindex="0"]').length,1);
  assert.equal(buttons[0].getAttribute("aria-pressed"),"true");
  assert.deepEqual(calls,[]);
  api.destroy();
});

test("empty sky is decorative, and resizing a populated sky recomputes the map",()=>{
  const empty=setup(324,370,0);
  assert.equal(empty.all("button").length,0);
  assert.equal(empty.host.textContent,"");
  assert.equal(empty.host.firstChild.getAttribute("aria-hidden"),"true");
  empty.api.destroy();
  const state=setup(980,460,18);
  Object.defineProperties(state.host,{clientWidth:{value:300},clientHeight:{value:370}});
  state.window.dispatchEvent(new state.window.Event("resize"));
  checkGeometry(state,300,370);
  state.api.destroy();
});

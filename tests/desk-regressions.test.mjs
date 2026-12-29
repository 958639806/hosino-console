// All fixtures stay in memory. No live account or network is needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle, setTimeout as delay } from "node:timers/promises";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { parseHTML } from "linkedom";
import { defaultCase } from "../public/persona-rehearsal-rules.js";
import { attachShelf, savedExample, shelfBox } from "../public/trial-shelf.js";
import { mount as changes } from "../public/setting-changes.js";
import { mountQueue, clearVisits } from "../public/desk-six.js";
import { openFinder } from "../public/purpose-search.js";
import { diagnosticText } from "../public/reply-trace.js";

const page = () => parseHTML("<html><body><main></main></body></html>").document;
const query = (doc, selector) => {
  const el = doc.querySelector(selector);
  assert.ok(el, selector);
  return el;
};
function globalDuring(t, key, value) {
  const old = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { value, configurable: true });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, key, old);
    else delete globalThis[key];
  });
}
function shelf(t) {
  let rows, loads = 0;
  const doc = page(), form = query(doc, "main");
  const example = text => savedExample({ ...defaultCase(), text });
  rows = [example("今天去公园吗")];
  globalDuring(t, "localStorage", {
    getItem: () => JSON.stringify(rows),
    removeItem: () => { rows = []; },
    setItem: (_, raw) => { rows = JSON.parse(raw); },
  });
  form.innerHTML = shelfBox();
  t.after(attachShelf(form, {
    scenario: defaultCase(), valid: () => true, open: true, blank: defaultCase,
    apply() { loads++; },
  }));
  return {
    hit: sel => query(doc, sel).click(), current: () => rows.length, loads: () => loads,
    addElsewhere() { rows.push(example("晚点再说")); },
    deleteElsewhere() { rows = []; },
  };
}

test("an older clear confirmation cannot discard another tab's new example", t => {
  const s = shelf(t);
  s.hit("[data-sx-clear]");
  s.addElsewhere();
  s.hit("[data-yes]");
  assert.equal(s.current(), 2);
  s.hit("[data-sx-clear]");
  s.hit("[data-yes]");
  assert.equal(s.current(), 0);
});
test("a stale shelf rechecks storage before loading even without a storage event", t => {
  const s = shelf(t);
  s.deleteElsewhere();
  s.hit("[data-sx-load]");
  assert.equal(s.loads(), 0);
});
test("refresh keeps the selected change and never opens a replacement group", async t => {
  const doc = page(), root = query(doc, "main");
  let rows = ["a", "b"].map(id => ({ kind: "scene", name: id, id: id.repeat(24), current: true, diff: {night: [false, true]} }));
  const render = await changes(root, {
    rawReq: async method => { assert.equal(method, "GET"); return {version: 1, rows}; },
    alive: () => true, esc: String,
  });
  t.after(render);
  const items = () => [...root.querySelectorAll("[data-change]")];
  assert.equal(items().length, 2);
  items()[0].open = false;
  items()[1].open = true;
  query(doc, "[data-sx-read]").click();
  await settle();
  assert.deepEqual(items().map(x => x.hasAttribute("open")), [false,true]);
  rows = rows.slice(0, 1);
  query(doc,"[data-sx-read]").click();
  await settle();
  assert.deepEqual(items().map(x => x.hasAttribute("open")), [false]);
});
test("postponing one promise does not hide a replacement of the same count", async t => {
  const doc = page(), v = query(doc, "main");
  v.innerHTML = '<nav class="hs-desk-nav"></nav>';
  globalDuring(t, "MutationObserver", doc.defaultView.MutationObserver);
  clearVisits();
  t.after(clearVisits);
  const stop = mountQueue(v, {ic: () => "", request: async () => ({version: 1, pending: 0})});
  t.after(stop);
  await settle();
  const q = query(doc,".sx-today");
  const summary = { alert: 1, pending: 1, lead: 1 };
  q._summary(summary, 1);
  query(doc, "[data-sx-delay]").click();
  q._summary({...summary}, 1);
  assert.equal(doc.querySelector("[data-sx-delay]"), null);
  q._summary({...summary}, 2);
  assert.ok(doc.querySelector("[data-sx-delay]"));
});
const app = readFileSync(new URL("../public/app.js",import.meta.url),"utf8").replace(/\r\n/g,"\n");
function extract(from,to) {
  const pos = app.indexOf(from), end = app.indexOf(to,pos);
  assert(pos >= 0 && end > pos);
  return app.slice(pos,end);
}
test("session hits include configured and active model, provider and original title", () => {
  const fn = vm.runInNewContext(extract("const sessHit = x => {","const msgHit = r =>")+"\nsessHit", {
    sessName: row => row.alias, rawId: row => row.key,
  });
  const result = fn({key:"room",alias:"读书会",gatewayDisplayName:"周末小组",modelProvider:"demo",model:"blue",activeModelProvider:"other",activeModel:"red"});
  for (const term of ["读书会","周末小组","demo/blue","other/red"]) assert.ok(result.q.includes(term));
});
test("the last page is fetched, deduplicated and accessible from expanded search results", async t => {
  const doc = page(), root = query(doc,"main"), pages = [];
  root.dataset.v3sheet = "";
  const index = Array.from({length:205},(_,i)=>({key:String(i+1)}));
  const api = { sessions: async offset => {
    pages.push(offset);
    return {sessions:index.slice(offset,offset+200),totalCount:index.length};
  }};
  const load = vm.runInNewContext(extract("async function cxSessionList(","VIEWS.sessions =")+"\ncxSessionList", {api, DOMException});
  const proto=doc.defaultView.HTMLElement.prototype;
  const previous=Object.getOwnPropertyDescriptor(proto,"scrollIntoView");
  if(!previous) {
    Object.defineProperty(proto,"scrollIntoView",{value:()=>{},configurable:true});
    t.after(()=>{delete proto.scrollIntoView;});
  }
  openFinder({
    sheet(html,setup) { root.innerHTML=html;setup(root,async()=>true); },
    esc:String, permitted:()=>true, initial:"sessions", sessionList:load,
    sessionHit:x=>({t:x.key,icon:"chat",kind:"会话"}), pages:[], api,
  });
  t.after(()=>root._onclose?.());
  for(let n=0;n<100&&!root.querySelector("[data-i]");n++)await delay(5);
  assert.deepEqual(pages,[0,200]);
  assert.equal(root.querySelectorAll("[data-i]").length,40);
  for(let n=0;n<5;n++)query(doc,"[data-sx-more]").click();
  const hits=[...root.querySelectorAll("[data-i] .t")].map(x=>x.textContent);
  assert.deepEqual(hits,index.map(x=>x.key));
  assert(query(doc,"[data-sx-more]").hidden);
});
test("diagnostic card reports partial tool coverage alongside the measured interval", () => {
  const summary=diagnosticText({schema:1,scope:"turn",status:"ok",phases:{},delivery:{status:"missing"},
    tools:{count:3,timed:1,failed:0,ms:450,voice:false},logStatus:"ready"});
  assert.match(summary,/1\/3 次有起止记录/);
  assert.match(summary,/450 毫秒/);
  assert.match(summary,/重叠部分只算一次/);
});

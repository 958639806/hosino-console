import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate as settle } from "node:timers/promises";
import { parseHTML } from "linkedom";
import { createNookService } from "../nook-state.mjs";
import { mountNook, weekGraph } from "../public/nook.js";

async function fixture(t, { days = 0, locked = false, failed = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "hosino-nook-dom-"));
  const { document, window } = parseHTML("<html><body><main></main></body></html>");
  const view = document.querySelector("main");
  const q = s => document.querySelector(s);
  let now = Date.parse("2026-12-13T14:30:00+08:00");
  const svc = createNookService({file: join(dir,"nook.json"), now: () => now});
  for (let i = days; i; --i) {
    now -= i*86400000; svc.action({ action: "visit" }); now += i*86400000;
  }
  let hold = null, get = null;
  const calls = [], notices = [], hooks = new Set();
  window.matchMedia = () => ({matches:true, addEventListener: (_,f) => hooks.add(f), removeEventListener: (_,f) => hooks.delete(f)});
  function sheet(html, bind) {
    const el = document.createElement("aside");
    el.innerHTML = html; document.body.append(el);
    bind(el, () => el.remove());
  }
  async function request(method, path, body) {
    calls.push(body?.action || method);
    if (failed) throw Object.assign(new Error("<bad>"),{status:503});
    if (method === "GET") { assert.equal(path,"/api/nook"); return get ? get() : svc.get(); }
    assert.equal(path,"/api/nook/action");
    if (locked) throw Object.assign(new Error("静默"),{status:423});
    if (hold) await hold;
    try { return svc.action(body); } catch(e) { throw Object.assign(e,{status:e.http}); }
  }
  t.after(() => { view._releaseNook?.(); rmSync(dir,{recursive:true,force:true}); });
  await mountNook(view,{request, sheet, toast: v => notices.push(v), isDark: () => false});
  return { q, document, view, calls, svc, notices, hooks,
    lock: v => locked = v, fail: v => failed = v, wait: v => hold = v, get: fn => get = fn,
    tomorrow: () => now += 86400000,
    click: async selector => { assert.ok(q(selector),selector); q(selector).click(); await settle(); },
    write: value => { const box=q("textarea"); box.value=value; box.oninput(); },
  };
}

test("room controls, wardrobe, local light preview, sleep/wake and owner note make only deliberate writes", async t => {
  const { q, calls, click, svc, write, notices } = await fixture(t);
  assert.equal(q(".nk-room").dataset.period,"day");
  await click("[data-spot=window]");
  assert.equal(q(".nk-room").dataset.period,"dusk");
  await click("[data-tool=auto]");
  await click("[data-tool=hint]");
  await click("[data-spot=plant]");
  await click('[data-day="1"]');
  assert.match(q(".nk-insight").textContent,/没有/);
  assert.deepEqual(calls,["visit"]);
  for (const spot of ["cat","books","bed"]) await click("[data-spot="+spot+"]");
  assert.equal(q("[data-do=sleep]").textContent,"叫醒");
  await click("[data-do=sleep]");
  await click("[data-spot=lamp]");
  await click("[data-do=outfit]");
  await click("[data-color=mint]");
  assert.deepEqual(calls.slice(1),["pet","read","sleep","wake","lamp","outfit"]);
  assert.equal(svc.get().outfit,"mint"); assert.equal(svc.get().lamp,true);
  await click("[data-spot=desk]");
  write("🌷".repeat(201)); assert.ok(q("[data-keep]").disabled);
  write("<img src=x onerror=alert(1)>"); await click("[data-keep]");
  assert.equal(q("blockquote img"),null);
  assert.equal(q("blockquote").textContent,"<img src=x onerror=alert(1)>");
  assert.match(notices.join(),/纸短情长/);
  await click('[data-stamp="6"]'); assert.match(q("aside").textContent,/点亮于/);
});

test("a 423 visit falls back to read-only, pages from the last saved date, and retries without inventing today", async t => {
  const { q, calls, click, lock, svc } = await fixture(t,{days:2, locked:true});
  assert.deepEqual(calls,["visit","GET"]); assert.ok(q("[data-do=pet]").disabled);
  assert.equal(q("[data-tool=note]").hidden,true);
  await click("[data-page=older]");
  assert.match(q("[data-page=pick]").textContent,/11日/);
  assert.equal(svc.get().stats.visits,2);
  lock(false); await click("[data-tool=retry]");
  assert.equal(q("[data-do=pet]").disabled,false);
  assert.equal(svc.get().stats.visits,3);
  await click("[data-page=today]"); assert.match(q("[data-page=pick]").textContent,/13日/);
});

test("first visit in quiet mode gives a real empty state and a failed visit can recover", async t => {
  const { q, fail, lock, click } = await fixture(t,{locked:true, failed:true});
  assert.equal(q(".nk-load bad"),null);
  fail(false); await click(".nk-load button");
  assert.match(q(".nk-story").textContent,/第一篇/);
  assert.equal(q(".nk-plot i"),null); assert.ok(q("[data-page=pick]").disabled);
  lock(false); await click("[data-tool=retry]");
  assert.equal(q(".nk-plot i").parentElement.parentElement.dataset.day,"6");
  assert.equal(q(".nk-quiet").hidden,true);
});

test("conflicting notes and date rollover preserve draft until an explicit second save", async t => {
  const { q, click, svc, write, tomorrow } = await fixture(t);
  await click("[data-tool=note]"); write("我的草稿");
  svc.action({action:"note",note:"别处的内容"});
  await click("[data-keep]");
  assert.equal(q("textarea").value,"我的草稿");
  assert.match(q(".nk-conflict").textContent,/别处的内容/);
  assert.equal(svc.get().diary[0].note,"别处的内容");
  await click("[data-keep]"); assert.equal(svc.get().diary[0].note,"我的草稿");
  await click("[data-tool=note]"); write("第二份草稿"); tomorrow();
  await click("[data-keep]");
  assert.match(q(".nk-conflict").textContent,/午夜/);
  assert.equal(q("textarea").value,"第二份草稿");
  await click("[data-keep]"); assert.deepEqual(svc.get().diary.map(d => d.note),["第二份草稿","我的草稿"]);
});

test("double tap, stale reads, suspended UI and removal do not duplicate or revert interactions", async t => {
  const { q, click, view, calls, wait, svc, hooks, get } = await fixture(t);
  const latch = Promise.withResolvers();
  wait(latch.promise);
  await click("[data-do=pet]"); await click("[data-do=pet]");
  assert.deepEqual(calls,["visit","pet"]);
  latch.resolve(); await settle(); wait(null);
  view._pauseNook();
  svc.action({action:"sleep"});
  view._resumeNook(); await settle();
  assert.equal(q("[data-do=sleep]").textContent,"叫醒");
  const stale = svc.get(), response = Promise.withResolvers();
  get(()=>response.promise); view._pauseNook(); view._resumeNook();
  await click("[data-do=play]");
  response.resolve(stale); await settle();
  assert.equal(q("[data-do=sleep]").textContent,"哄睡");
  assert.equal(hooks.size,1); view._releaseNook(); assert.equal(hooks.size,0);
  const count=calls.length; await click("[data-do=pet]"); assert.equal(calls.length,count);
});

test("weekly mood graph separates missing days and preserves genuine zero", () => {
  const html = weekGraph([10,50,null,0,30,null,null].map((score,i) => ({date:"2026-12-1"+i,score,label:"心情"})),"2026-12-16");
  assert.equal((html.match(/stroke-width="2.8"/g)||[]).length,2);
  assert.equal((html.match(/<i style=/g)||[]).length,4);
  assert.match(html,/心情 0 分/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";
import { overview } from "../public/rd/shell.js";
import { singaporeDay, todayMoodLine, watchMood } from "../public/today-mood.js";


const TODAY = "2026-12-10";
const now = Date.parse(`${TODAY}T04:00:00Z`); // 新加坡 12-10 12:00
const sgToday = `${TODAY}T02:00:00Z`;
const sgYesterday = "2026-12-09T15:30:00Z"; // 新加坡 12-09 23:30

const grudgesWith = (...ats) => ({ people: ats.map(at => ({ entries: [{ at }] })) });
const interactionsWith = (...lastAts) => ({ groups: lastAts.map(lastAt => ({ people: [{ lastAt }] })) });

test("loading shows the checking line", () => {
  assert.equal(todayMoodLine({ loading: true, now }), "正在看看她今天的心情…");
});

test("either side failing shows 心情神秘, even if the other side has today's records", () => {
  assert.equal(todayMoodLine({ grudgesFailed: true, interactions: interactionsWith(sgToday), now }), "心情神秘。");
  assert.equal(todayMoodLine({ interactionsFailed: true, grudges: grudgesWith(sgToday), now }), "心情神秘。");
  assert.equal(todayMoodLine({ loading: true, grudgesFailed: true, now }), "正在看看她今天的心情…");
});

test("a grudge booked today wins over someone chatting today", () => {
  assert.equal(
    todayMoodLine({ grudges: grudgesWith(sgYesterday, sgToday), interactions: interactionsWith(sgToday), now }),
    "今天有点记仇，小本本多了一笔。",
  );
});

test("no grudge today but someone chatted today", () => {
  assert.equal(
    todayMoodLine({ grudges: grudgesWith(sgYesterday), interactions: interactionsWith(sgYesterday, sgToday), now }),
    "今天有人来陪她聊过。",
  );
});

test("both loaded but nothing today is quiet", () => {
  assert.equal(todayMoodLine({ grudges: grudgesWith(sgYesterday), interactions: interactionsWith(sgYesterday), now }), "今天挺安静。");
  assert.equal(todayMoodLine({ grudges: { people: [] }, interactions: { groups: [] }, now }), "今天挺安静。");
});

test("missing group data is different from a successful empty reading", () => {
  assert.equal(todayMoodLine({ grudges: {}, interactions: {}, now }), "有些群的互动统计暂时读不到。");
  assert.equal(todayMoodLine({ grudges: { people: [] }, interactions: { groups:[{error:"timeout"}] }, now }), "有些群的互动统计暂时读不到。");
});

test("missing or unparseable times never count as today", () => {
  const grudges = { people: [{ entries: [{}, { at: null }, { at: "not a date" }, { at: "" }] }] };
  const interactions = { groups: [{ people: [{}, { lastAt: null }, { lastAt: "nope" }] }] };
  assert.equal(todayMoodLine({ grudges, interactions, now }), "今天挺安静。");
});

test("seconds and millisecond numbers are both understood", () => {
  const ms = Date.parse(sgToday);
  assert.equal(todayMoodLine({ grudges: grudgesWith(ms), now }), "今天有点记仇，小本本多了一笔。");
  assert.equal(todayMoodLine({ grudges: grudgesWith(Math.floor(ms / 1000)), now }), "今天有点记仇，小本本多了一笔。");
});

test("Singapore day boundary", () => {
  assert.equal(singaporeDay(Date.parse("2026-12-09T16:30:00Z")), "2026-12-10");
  assert.equal(singaporeDay(Date.parse("2026-12-09T15:30:00Z")), "2026-12-09");
  assert.equal(
    todayMoodLine({ grudges: grudgesWith("2026-12-09T16:30:00Z"), now: "2026-12-09T17:00:00Z" }),
    "今天有点记仇，小本本多了一笔。",
  );
  assert.equal(
    todayMoodLine({ grudges: grudgesWith("2026-12-09T15:30:00Z"), now: "2026-12-09T17:00:00Z" }),
    "今天挺安静。",
  );
});


test("the app entry and mood module use versioned URLs", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /src="app\.js\?v=[\w.-]+"/);
  const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  assert.match(app, /from "\.\/today-mood\.js\?v=[\w.-]+"/);
});

function overviewMood(t, api) {
  const {document}=parseHTML('<html><body><main></main></body></html>');
  const main=document.querySelector('main');
  main.innerHTML=overview({hero:"gateway",gateway:"",qq:"",la:"",bj:"",server:"",sub2:"",links:""});
  const mood=main.querySelector(".rd-mood .hero-mood");
  assert.equal(mood.closest("a").getAttribute("href"),"#/hoshino");
  assert.equal(main.querySelector("#overviewHero").nextElementSibling,mood.closest("a"));
  let clock=now,task;
  const watcher=watchMood(main,api,state=>{mood.textContent=todayMoodLine(state)},{
    doc:document,now:()=>clock,schedule:(cb,ms)=>task={cb,ms},cancel:()=>{task=null}
  });
  t.after(watcher.stop);
  return {mood,main,watcher,visibility:hidden=>{document.hidden=hidden;document.dispatchEvent(new document.defaultView.Event("visibilitychange"));},
    advance:ms=>clock+=ms,timer:()=>task};
}
const settle=()=>new Promise(r=>setImmediate(r));
test("overview puts mood next to gateway status and waits for both sources",async t=>{
  const latch=Promise.withResolvers();
  const {main,mood}=overviewMood(t,{funGrudges:()=>latch.promise,interactions:()=>interactionsWith(sgToday)});
  await settle();assert.equal(mood.textContent,"正在看看她今天的心情…");
  latch.resolve(grudgesWith());await settle();
  assert.equal(mood.textContent,"今天有人来陪她聊过。");
  assert.equal(main.querySelector("#overviewHero").textContent,"gateway");
});
test("an unavailable mood source does not erase the gateway status",async t=>{
  const {main,mood}=overviewMood(t,{funGrudges:()=>{throw Error("offline")},interactions:()=>interactionsWith(sgToday)});
  await settle();assert.equal(mood.textContent,"心情神秘。");
  assert.equal(main.querySelector("#overviewHero").textContent,"gateway");
});
test("hidden pages do not keep polling, and a stale response cannot replace newer mood",async t=>{
  let calls=0;const latch=Promise.withResolvers();
  const page=overviewMood(t,{funGrudges:()=>++calls===1?latch.promise:grudgesWith(),interactions:()=>interactionsWith()});
  await settle();page.visibility(true);latch.resolve(grudgesWith(sgToday));await settle();
  assert.equal(page.timer(),null);assert.equal(page.mood.textContent,"正在看看她今天的心情…");
  page.visibility(false);await settle();assert.equal(page.mood.textContent,"今天挺安静。");assert.equal(calls,2);
  assert.equal(page.timer().ms,60_000);page.watcher.stop();assert.equal(page.timer(),null);
  page.visibility(false);await settle();assert.equal(calls,2);
});

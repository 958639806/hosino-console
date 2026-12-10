import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { singaporeDay, todayMoodLine } from "../public/today-mood.js";
import { mountOverview } from "./helpers/overview-dom.mjs";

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
  assert.equal(todayMoodLine({ grudges: {}, interactions: {}, now }), "今天挺安静。");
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

// ---- overview hero wiring ----

const heroOf = root => root.querySelector("#overviewHero");
const settleAll = async () => { const { setImmediate } = await import("node:timers/promises"); for (let i = 0; i < 4; i++) await setImmediate(); };

test("overview hero puts the mood line between the duty line and the pills", async () => {
  const { root } = await mountOverview(null, {}, { api: {
    funGrudges: async () => grudgesWith(sgYesterday),
    interactions: async () => interactionsWith(new Date().toISOString()),
  } });
  await settleAll();
  const hero = heroOf(root);
  const kids = [...hero.querySelector(".card.hero").children];
  assert.match(kids[0].textContent, /，凛/);
  assert.ok(kids[1].classList.contains("muted"));
  assert.ok(kids[2].classList.contains("hero-mood"));
  assert.equal(kids[2].textContent, "今天有人来陪她聊过。");
  assert.equal(kids[2].querySelectorAll("a, button").length, 0);
  assert.equal(kids.length, 4);
});

test("overview hero shows the checking line until both mood sources settle", async () => {
  let resolveGrudges;
  const { root } = await mountOverview(null, {}, { api: {
    funGrudges: () => new Promise(r => { resolveGrudges = r; }),
    interactions: async () => interactionsWith(),
  } });
  await settleAll();
  const mood = () => heroOf(root).querySelector(".hero-mood").textContent;
  assert.equal(mood(), "正在看看她今天的心情…");
  resolveGrudges(grudgesWith());
  await settleAll();
  assert.equal(mood(), "今天挺安静。");
});

test("overview hero shows 心情神秘 when a mood source fails, duty line untouched", async () => {
  const { root } = await mountOverview(null, {}, { api: {
    funGrudges: async () => { throw new Error("boom"); },
    interactions: async () => interactionsWith(new Date().toISOString()),
  } });
  await settleAll();
  assert.equal(heroOf(root).querySelector(".hero-mood").textContent, "心情神秘。");
  assert.match(heroOf(root).textContent, /网关状态还没取到，稍等一下。/);
});

test("index.html busts the app.js cache for the mood line", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /src="app\.js\?v=2026\.12\.10\.1-mood"/);
  const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  assert.match(app, /from "\.\/today-mood\.js\?v=2026\.12\.10\.1-mood"/);
});

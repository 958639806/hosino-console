import test from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import { alias, parentPage, navigation, morePage, recent, compactHost } from "../public/rd/shell.js";
import { ordered, sectionLabel, homeHeader, loadLife, moodStats } from "../public/rd/life.js";
import { latency } from "../public/rd/signals.js";

const root = (html = "") => parseHTML(`<html><body><div id="root">${html}</div></body></html>`).document.querySelector("#root");

test("old links point at the same sections as the new navigation", () => {
  for (const [page, section, expected] of [
    ["system", "behavior", "persona#proactive"],
    ["system", "audit", "logs/audit"],
    ["config", "secrets", "access#secrets"],
    ["groups", "lab", "persona#conversation-lab/groups"],
    ["persona", "private", "persona#humanlike/c2c"],
    ["persona", "opinions", "sky/opinions"],
    ["usage", "cost", "models/cost"],
    ["models", "accounts", "models#accounts"],
    ["links", "history", "links#history"],
    ["phone", "", "companion"],
    ["selfie", "", "companion/selfie"],
    ["album", "", "companion/album"],
    ["plugin-center", "", "abilities#plugin-center"],
  ]) {
    assert.equal(alias(page, section), expected);
    assert.equal(alias(page, "", section), expected);
  }
  assert.equal(alias("sessions", "agent:demo"), null);
  assert.equal(alias("constructor"), null);
  assert.equal(parentPage("persona"), "hoshino");
  assert.equal(parentPage("access"), "more");
});

test("every persona section has a single place and new sections remain reachable", () => {
  const topic = { k: "persona", secs: ["backup", "conversation-lab", "custom", "fun", "humanlike"].map(id => ({ id })) };
  assert.deepEqual(ordered(topic).map(s => s.id), ["humanlike", "conversation-lab", "fun", "backup", "custom"]);
  assert.match(sectionLabel(topic, "humanlike"), /聊天与回复/);
  assert.equal(sectionLabel(topic, "conversation-lab"), "");
  const links = root(homeHeader(() => false)).querySelectorAll(".nav-daily a");
  assert.deepEqual(Array.from(links, a => a.getAttribute("href")), [
    "#/nook/letters", "#/persona#conversation-lab", "#/persona#humanlike/c2c", "#/persona#proactive", "#/voice#tts/voice", "#/groups#digest"
  ]);
});

test("limited navigation hides owner-only cards and avoids issuing their requests", async () => {
  const limited = key => ["companion", "sky", "nook", "cli"].includes(key);
  const view = root(navigation(limited) + morePage(limited) + homeHeader(limited));
  assert.equal(view.querySelectorAll('[href^="#/companion"],[href^="#/sky"],[href^="#/nook"],[href^="#/cli"]').length, 0);
  assert.equal(view.querySelectorAll(".tabbar a").length, 5);
  assert.equal(view.querySelectorAll(".side [href='#/persona']").length, 1);
  const requests = [];
  await loadLife(view, { hidden: limited, read: async (...args) => { requests.push(args); } });
  assert.deepEqual(requests, []);
});

test("recent conversations use an opaque avatar reference and escape text on the fallback path", () => {
  const list = root(), ref = "x".repeat(24), calls = [];
  const sessions = [
    { key: "agent:demo:one", name: "<demo>", updatedAt: 120 },
    { key: "agent:demo:two", name: "示例联系人", qqAvatarRef: ref, pinned: true, updatedAt: 90 },
    { key: "agent:demo:three", name: "归档", archived: true, updatedAt: 140 }
  ];
  recent(list, { sessions }, r => r.name, String, (...args) => {
    calls.push(args);
    return args[0] === ref ? '<img alt="" class="demo-face">' : "";
  });
  assert.deepEqual(calls, [[ref, "示例联系人", null, "list"], [undefined, "<demo>", null, "list"]]);
  const rows = list.querySelectorAll(".rd-recent");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].getAttribute("href"), "#/sessions/agent%3Ademo%3Atwo");
  assert.ok(rows[0].querySelector(".demo-face"));
  assert.equal(rows[1].querySelector("i").textContent, "<");
  assert.equal(rows[1].querySelector("b").textContent, "<demo>");
  assert.equal(rows[1].querySelector("demo"), null);
});

test("host state distinguishes absent configuration from failure or stale readings", t => {
  const view = root();
  const old = Object.getOwnPropertyDescriptor(globalThis, "document");
  globalThis.document = view.ownerDocument;
  t.after(() => old ? Object.defineProperty(globalThis, "document", old) : delete globalThis.document);
  const update = (status, metrics) => compactHost(view, "主机", { status, metrics }, "", { bytes: String, dur: String, fmtTime: String });
  update("unconfigured");
  assert.match(view.textContent, /未配置/);
  assert.equal(view.querySelector("summary b").textContent, "主机");
  update("pending");
  assert.match(view.textContent, /待采样/);
  assert.doesNotMatch(view.textContent, /采样失败/);
  const row = view.querySelector("details");
  row.open = true;
  update("error");
  assert.match(view.textContent, /采样失败/);
  update("stale", { memory: { total: 200, available: 130 }, cpuPercent: 25 });
  assert.match(view.textContent, /上次读数.*已过期/);
  assert.match(view.textContent, /70共 200/);
  assert.equal(view.querySelector("details"), row);
  assert.equal(row.open, true);
});

test("history action requires actual history support and handles missing samples", () => {
  const view = root();
  const link = { reachability: { directions: { beijingToLosAngeles: { status: "reachable", delayMs: 12 }, losAngelesToBeijing: { status: "timeout" } } } };
  latency(view, link, null, String, String);
  assert.equal(view.querySelector("[data-link-history]"), null);
  assert.match(view.textContent, /探测端 → 本机.*12 ms/);
  assert.match(view.textContent, /本机 → 探测端.*超时/);
  latency(view, link, { generatedAt: 10000, windowMs: 5000, directions: {
    beijingToLosAngeles: [{ sampledAt: 9999, status: "reachable", delayMs: 0 }, { sampledAt: 4500, status: "error" }],
    losAngelesToBeijing: []
  } }, String, String);
  assert.equal(view.querySelectorAll("[data-link-history]").length, 1);
  assert.equal(view.querySelectorAll(".rd-gap").length, 47);
  assert.equal(view.querySelectorAll(".rd-ok").length, 1);
  assert.match(view.textContent, /1 次采样/);
});

test("today counts each contact once across groups without inventing missing data", () => {
  const now = Date.parse("2026-04-05T16:01:00Z");
  const people = [{ id: "sample", lastAt: now }, { id: "yesterday", lastAt: now - 86400000 }];
  assert.match(moodStats(null, { groups: [{ people }, { people: [{ id: "SAMPLE", lastAt: now }] }] }, now), /^1 位/);
  assert.equal(moodStats(null, { groups: [{ error: true }] }, now), "互动统计不完整");
  assert.equal(moodStats(null, null, now), "");
});

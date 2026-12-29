import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import * as deskSix from "../public/desk-six.js";
import { createHistoryWindow } from "../history-window.mjs";
import { parseHTML } from "linkedom";

const source = name => readFileSync(new URL("../" + name, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const app = source("public/app.js"), server = source("server.mjs"), client = source("public/api.js");
const between = (file, from, to) => {
  const a = file.indexOf(from), b = file.indexOf(to, a + 1);
  assert.ok(a >= 0 && b > a, from);
  return file.slice(a, b);
};
const chat = between(app, "  let lastMs = []", "  viewInterval(v, () => poll(), 4000);") + "  viewInterval(v, () => poll(), 4000);";
const renderChat = between(app, "function sessionActivity(", "async function cxSessionList(");
const renderAvatar = between(app, "function qqFace(", "function avatarRefOf(");
const senderHelpers = between(app, "const senderId =", "const isOpenId =") + app.match(/^const isOpenId = .+$/m)[0];
const navigate = between(app, "function routeToPage(", "const v3parse =") + app.match(/^const v3parse = .+$/m)[0];
const route = between(server, '  "GET /api/history":', "\n  },") + "\n  },";
const adapter = between(client, "  history: (key,", "\n  send:");
const tick = () => new Promise(resolve => setImmediate(resolve));
const msg = i => ({ id: "m" + i, ts: 1720000000000 + i, role: "assistant", content: "message-" + i });

function fixture(count = 240) {
  const messages = Array.from({ length: count }, (_, i) => msg(i + 1));
  const requests = [];
  const historyWindows = createHistoryWindow({
    isResBlock: () => false, isToolBlock: () => false,
    senderOf: row => row.sender, messageUsage: () => undefined,
    redact: v => v, redactText: v => v,
  });
  const request = { login: "fixture" };
  const readHistory = async key => ({
    sessionKey: key, messages: structuredClone(messages).map(m => ({
      role: m.role, timestamp: m.ts, content: m.content,
      __openclaw: { id: m.id, sender: m.sender },
    })),
  });
  const getHistory = vm.runInNewContext("({" + route + "})['GET /api/history']", {
    need() {}, qi: (_, k, fallback, max) => Math.min(+_.searchParams.get(k) || fallback, max),
    cached: (_k, _ttl, fn) => fn(),
    call: async () => ({ sessions: [{ key: "demo" }] }),
    authed: req => req?.login, readHistory, historyWindows,
    formatHistory: raw => ({ sessionKey: raw.sessionKey }),
    qqAvatars: { sender: (sess, m) => sess.key === "demo" && m.role === "user" ? "a".repeat(24) : null },
    chatAttIdx: { merge: (_k, page) => page },
    httpErr: (status, message) => Object.assign(Error(message), { status }),
  });
  const history = vm.runInNewContext("({" + adapter + "}).history", {
    get: (path, params) => {
      const url = new URL(path, "http://localhost");
      for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
      requests.push(url.search);
      return getHistory(url, null, request).catch(error => {
        // The HTTP router translates the server's error.http into a response status.
        error.status ??= error.http;
        throw error;
      });
    },
  });
  return { history, messages, requests };
}

async function mount(mid) {
  const { document, Event } = parseHTML('<html><body><div class="cxrow" data-skey="demo"><span class="r"></span></div><div id="msgs"></div></body></html>');
  const msgs = document.querySelector("#msgs"), notices = [], abortB = { hidden: true };
  const fake = fixture();
  let now = 0, poll, sessionCalls = 0;
  const api = { history: fake.history, sessions: async () => { sessionCalls++; return { sessions: [] }; } };
  const noop = () => {}, hash = "#/sessions/demo";
  const context = vm.createContext({
    deskSix, CAN_COMPANION: false, document, msgs, api, key: "demo", sess: { chatType: "group" }, v: document.body, abortB,
    Date: { now: () => now }, location: { hash }, sessionStorage: {
      getItem: () => mid != null ? JSON.stringify({ href: hash, mid }) : null, removeItem: noop,
    },
    viewInterval: (_v, fn, ms) => { assert.equal(ms, 4000); poll = fn; },
    esc: String, toast: x => notices.push(x), wrapCode: noop, ic: noop,
    aliasFor: () => "", shortId: id => id.slice(0,4), fmtTime: String, pill: label => label,
    // Simulate hidden/internal rows. DOM ordinals don't correspond to message indices.
    renderList: rows => rows.map(m => {
      if (m.id === "m74") return "";
      const row = '<div class="msg" data-mi="' + m._i + '">' + m.content + '</div>';
      return m.role === "user" ? '<section class="mg">' + row + '</section>' : row;
    }).join(""),
  });
  vm.runInContext([renderChat, renderAvatar, senderHelpers].join("\n"), context);
  const controls = await vm.runInContext("(async () => {" + chat + "\nreturn { loadHist, ids: () => lastMs.map(m => m.id) };})()", context);
  const click = async selector => {
    const b = msgs.querySelector(selector);
    assert.ok(b, selector);
    b.dispatchEvent(new Event("click", { bubbles: true }));
    await tick();
  };
  return { ...fake, ...controls, msgs, document, api, notices, abortB, click,
    poll: async ms => { now += ms; await poll(); }, sessionCalls: () => sessionCalls };
}

test("history supports exact search IDs and adjacent, exclusive pages at both boundaries", async () => {
  const { history, messages } = fixture();
  const hit = await history("demo", 5, undefined, { around: "m90" });
  assert.deepEqual([...hit.messages.map(m => m.id)], ["m88", "m89", "m90", "m91", "m92"]);
  assert.equal((await history("demo", 5, hit.nextBefore)).messages.at(-1).id, "m87");
  assert.equal((await history("demo", 5, null, { after: hit.nextAfter })).messages[0].id, "m93");
  assert.equal((await history("demo", 5, null, { around: "m1" })).nextBefore, null);
  assert.equal((await history("demo", 5, null, { around: "m240" })).nextAfter, null);
  await assert.rejects(history("demo", 5, null, { around: "75" }), { status: 404 });
  await assert.rejects(history("demo", 5, "m2", { after: "m5" }), { status: 400 });
  messages[45].id = "75";
  assert.equal((await history("demo", 1, null, { around: "75" })).messages[0].index, 45);
});

test("search highlights the exact hit, pages in both directions and does not splice in a disjoint tail", async () => {
  const h = await mount("m90");
  assert.equal(h.msgs.querySelector(".flash").textContent, "message-90");
  assert.equal(h.msgs.textContent.includes("message-240"), false);
  assert.equal(h.requests.length, 1);
  await h.poll(16000);
  assert.equal(h.requests.length, 1);
  await h.click("[data-newer]");
  assert.equal(h.ids().at(-1), "m189");
  await h.click("[data-older]");
  assert.equal(h.ids()[0], "m1");
  await h.click("[data-latest]");
  assert.equal(h.ids().at(-1), "m240");
  assert.equal(h.msgs.querySelector("[data-newer]"), null);
  await h.msgs._jumpToMessage("m74");
  assert.equal(h.msgs.querySelector(".flash"), null);
  assert.match(h.notices.at(-1), /折叠|隐藏/);
});

test("unavailable search ID shows the latest page with a notice and no false highlight", async () => {
  const h = await mount("missing");
  assert.equal(h.ids().at(-1), "m240");
  assert.equal(h.msgs.querySelector(".flash"), null);
  assert.match(h.notices.at(-1), /窗口/);
});

test("a second search in the open conversation jumps without waiting for a hash change", async () => {
  const h = await mount("m90"), location = { hash: "#/sessions/demo" }, pending = new Map();
  const go = vm.runInNewContext(navigate + "\n" + between(app, "  function select(x,extra){", "  return openFinder(") + "\nselect;", {
    permitted: () => true, V3: null,
    location, $: () => h.msgs, sessionStorage: { setItem: (k, v) => pending.set(k, v) },
  });
  await go({ href: location.hash, mid: "m120" });
  assert.equal(h.msgs.querySelector(".flash").textContent, "message-120");
  assert.equal(pending.size, 0);
  await go({ href: "#/sessions/other", mid: "m50" });
  assert.equal(location.hash, "#/sessions/other");
  assert.equal(JSON.parse(pending.get("hs-before")).mid, "m50");
});

test("an incoming message after paging does not drop the former first message of the tail", async () => {
  const h = await mount();
  await h.click("[data-older]");
  assert.equal(h.ids()[0], "m101");
  h.messages.push(msg(241));
  await h.poll(16000);
  assert.deepEqual([...h.ids()], h.messages.slice(100).map(m => m.id));
  await h.click("[data-older]");
  assert.deepEqual([...h.ids()], h.messages.slice(40).map(m => m.id));
  h.messages.push(...Array.from({ length: 95 }, (_, i) => msg(242 + i)));
  await h.poll(16000);
  assert.equal(h.ids().at(-1), "m241");
  assert.ok(h.msgs.querySelector("[data-newer]"));
  await h.click("[data-newer]"); await h.click("[data-newer]");
  assert.deepEqual([...h.ids()], h.messages.slice(40).map(m => m.id));
});

test("slower poll cannot overwrite a newer refresh or poll in parallel", async () => {
  const h = await mount(), block = Promise.withResolvers();
  const snapshot = await h.history("demo", 80);
  h.api.history = () => block.promise;
  const older = h.poll(16000);
  await h.poll(16000);
  h.api.history = h.history; h.messages.push(msg(241));
  await h.loadHist(false, { latest: true });
  block.resolve(snapshot);
  await older;
  assert.equal(h.ids().at(-1), "m241");
  assert.equal(h.sessionCalls(), 0);
});

test("idle polling slows down, hidden polling stops and absent status never hides an active stop button", async () => {
  const h = await mount();
  for (let i = 0; i < 3; i++) await h.poll(4000);
  assert.equal(h.requests.length, 1);
  await h.poll(4000);
  assert.equal(h.requests.length, 2);
  h.abortB.hidden = false;
  await h.poll(4000);
  assert.equal(h.requests.length, 3);
  assert.equal(h.abortB.hidden, false);
  h.document.hidden = true;
  await h.poll(16000);
  assert.equal(h.requests.length, 3);
  h.document.hidden = false;
  h.msgs._historyVisibility({ type: "visibilitychange" });
  await tick();
  assert.equal(h.requests.length, 4);
  assert.equal(h.sessionCalls(), 3);
});

test("the same QQ avatar stays connected across pages and session activity follows the latest poll", async () => {
  const h = await mount();
  h.messages.push({ ...msg(241), role:"user", sender:{ id:"b".repeat(32), name:"示例成员" } });
  h.api.sessions = async () => ({sessions:[{key:"demo",updatedAt:7,hasActiveRun:true}]});
  await h.poll(16000);
  const face = h.msgs.querySelector(".qq-face-chat img");
  assert.equal(face.getAttribute("src"), "/api/qq/avatar?ref=" + "a".repeat(24));
  assert.match(h.document.querySelector(".cxrow .r").textContent, /思考中/);
  assert.equal(h.abortB.hidden, false);
  await h.click("[data-older]");
  assert.equal(h.msgs.querySelector(".qq-face-chat img"), face);
  assert.ok(face.isConnected);
  h.api.sessions = async () => ({sessions:[{key:"demo",updatedAt:8,hasActiveRun:false}]});
  await h.poll(4000);
  assert.doesNotMatch(h.document.querySelector(".cxrow .r").textContent, /思考中/);
  assert.equal(h.abortB.hidden, true);
});

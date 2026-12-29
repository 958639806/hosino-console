import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { parseHTML } from "linkedom";
import { sessionBrowser } from "./helpers/session-browser.mjs";

const source = name => readFileSync(new URL("../" + name, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const app = source("public/app.js"), server = source("server.mjs");
function between(src, start, end) {
  const i = src.indexOf(start), j = src.indexOf(end, i);
  assert.ok(i >= 0 && j > i, start);
  return src.slice(i, j);
}
const noop = () => {};
const setup = between(app, "const cxDrafts =", "VIEWS.sessions =") +
  between(app, "const MB = 1024", "// 代码块：包一层") +
  "function attach(key, v, root, ta, form, loadHist) {\n" +
  'const asbot = $("#asbot", root), deliverC = $("#deliver", root), msgs = $("#msgs", root), abortB = $("#abort", root), wide = true, sess = {key}; let lastSig = "";\n' +
  'const draft = cxComposer(key, v, root, ta, form), tray = draft.tray;\n' +
  between(app, "  const composing=guardComposition(ta,form);", '  root.addEventListener("click", e => { const b = e.target.closest("[data-x]"); if (!b) return; if (b.dataset.x==="sx-scene"') +
  "\nreturn draft; }\n({attach, cxDrafts, cxSessionList})";

function fixture(storage) {
  const { document, Event, window } = parseHTML("<html><body></body></html>");
  const browser = sessionBrowser(window, { storage, wide: true });
  const notices = [], calls = [], uploads = [];
  const api = {
    send: async (...args) => calls.push(args), qqSend: async (...args) => calls.push(args),
    uploadLimits: async () => ({}),
    upload: (file, scope) => {
      uploads.push([file.name, scope.session]);
      return { promise: Promise.resolve({ id: file.name, kind: "file" }) };
    },
    abort: async () => ({ aborted: false }),
  };
  const ctx = vm.createContext({
    ...browser.globals, chatDesktop: browser.media,
    api, document, crypto, toast: t => notices.push(t), $: (s, root) => root.querySelector(s),
    ic: () => "", fileIcon: () => "", bytes: String, esc: String, notReady: () => false,
    qqDestResolved: () => true, qqDest: () => "fixture", confirmDialog: async () => true,
  });
  const handlers = vm.runInContext(setup, ctx);
  let active;
  function open(key = "A", history = async () => true) {
    if (active) { active._releaseComposer(); active.remove(); }
    const v = active = document.createElement("main");
    document.body.append(v);
    v.innerHTML = '<form><input id="asbot"><input id="deliver"><textarea></textarea><div id="tray"></div><button id="sendb"></button><button id="abort"></button></form><div id="msgs"></div>';
    const q = s => v.querySelector(s), form = q("form"), ta = q("textarea");
    q("#asbot").onchange = noop;
    const draft = handlers.attach(key, v, v, ta, form, history);
    const submit = () => form.onsubmit({ preventDefault: noop });
    form.requestSubmit = submit;
    return {
      draft, q, ta, submit,
      type: text => { ta.value = text; ta.dispatchEvent(new Event("input")); },
      enter: init => ta.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "Enter", ...init })),
      emit: type => ta.dispatchEvent(new Event(type)),
      add: async name => {
        await draft.tray.add([{ name, size: 18, type: "text/plain" }]);
        await new Promise(resolve => setImmediate(resolve));
      },
    };
  }
  return { open, api, notices, calls, uploads, ctx, ...handlers, storage: browser.storage,
    pagehide: () => window.dispatchEvent(new Event("pagehide")), setWide: browser.setWide };
}

test("an outstanding send blocks keyboard and form repeats, but not a newer draft or attachment", async () => {
  const { open, api, calls, notices } = fixture();
  const composer = open(), pending = Promise.withResolvers();
  api.send = (...args) => { calls.push(args); return pending.promise; };
  composer.type("first");
  await composer.add("first.txt");
  const first = composer.submit();
  composer.enter();
  await composer.submit();
  assert.equal(calls.length, 1);
  assert.deepEqual([...calls[0][3]], ["first.txt"]);
  composer.type("next");
  await composer.add("next.txt");
  assert.ok(composer.q("#sendb").disabled);
  pending.resolve({ status: "started" });
  await first;
  assert.equal(composer.ta.value, "next");
  assert.deepEqual([...composer.draft.tray.ids()], ["next.txt"]);
  assert.equal(composer.q("#sendb").disabled, false);
  assert.match(notices.at(-1), /已发送/);
});

test("a model refresh preserves session-scoped drafts, attachment state and in-flight locks", async () => {
  const { open, api, uploads, calls } = fixture();
  const a = open("A");
  a.type("unfinished"); await a.add("one.txt");
  a.q("#deliver").checked = true;
  const b = open("B");
  assert.equal(b.ta.value, ""); assert.equal(b.draft.tray.count(), 0);
  b.type("separate");
  const restored = open("A");
  assert.equal(restored.ta.value, "unfinished");
  assert.equal(restored.draft.tray.count(), 1);
  assert.ok(!restored.q("#deliver").checked);
  assert.deepEqual(uploads, [["one.txt", "A"]]);
  const wait = Promise.withResolvers();
  api.send = (...args) => { calls.push(args); return wait.promise; };
  const sending = restored.submit();
  const remount = open("A");
  assert.ok(remount.q("#sendb").disabled);
  await remount.submit();
  assert.equal(calls.length, 1);
  remount.type("new after rerender");
  wait.resolve({});
  await sending;
  assert.equal(remount.ta.value, "new after rerender");
  assert.equal(remount.draft.tray.count(), 0);
  assert.equal(remount.q("#sendb").disabled, false);
  assert.equal(open("B").ta.value, "separate");
});

test("confirmed sends stay confirmed if history refresh fails, and a negative abort is reported", async () => {
  const { open, notices, calls } = fixture();
  const c = open("A", async () => { throw Object.assign(Error("expired"), { status: 404 }); });
  c.type("accepted");
  await c.submit();
  assert.equal(c.ta.value, "");
  assert.equal(calls.length, 1);
  assert.match(notices.at(-1), /已发送.*未刷新/);
  await c.q("#abort").onclick();
  assert.match(notices.at(-1), /没有中止/);
});

test("ambiguous network retries reuse the request ID until content or delivery changes", async () => {
  const { open, api, calls } = fixture();
  api.send = async (...args) => { calls.push(args); throw Object.assign(Error("unavailable"), { status: 502 }); };
  const c = open(); c.type("same");
  await c.submit(); await c.submit();
  assert.ok(calls[0][4]); assert.equal(calls[0][4], calls[1][4]);
  assert.equal(c.ta.value, "same");
  c.type("new"); await c.submit();
  assert.notEqual(calls[1][4], calls[2][4]);
  c.q("#deliver").checked = true; await c.submit();
  assert.notEqual(calls[2][4], calls[3][4]);
});

test("QQ direct delivery remains a separate confirmation, with a single submit and no draft loss", async () => {
  const { open, ctx, api, calls } = fixture(), confirm = Promise.withResolvers(), ack = Promise.withResolvers();
  let prompts = 0;
  ctx.confirmDialog = () => { prompts++; return confirm.promise; };
  api.qqSend = (...args) => { calls.push(args); return ack.promise; };
  const c = open(); c.type("direct"); c.q("#asbot").checked = true;
  const first = c.submit(); await c.submit();
  assert.equal(prompts, 1); assert.equal(calls.length, 0);
  confirm.resolve(true); await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1); assert.ok(calls[0][2]);
  c.type("unsent"); ack.resolve({}); await first;
  assert.equal(c.ta.value, "unsent"); assert.equal(c.q("#asbot").checked, false);
});

test("IME confirmation, Shift+Enter, repeat and narrow-screen Enter never send the draft", async () => {
  const { open, calls, setWide } = fixture();
  const c = open();
  c.emit("compositionstart");
  c.type("候选");
  c.enter();
  await c.submit();
  c.emit("compositionend");
  c.enter();
  await c.submit();
  await new Promise(resolve => setTimeout(resolve, 0));
  c.enter({ isComposing: true });
  c.enter({ keyCode: 229 });
  c.enter({ repeat: true });
  c.enter({ shiftKey: true });
  setWide(false);
  c.enter();
  assert.equal(calls.length, 0);
  assert.equal(c.ta.value, "候选");
  setWide(true);
  c.enter();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 2), ["A", "候选"]);
  assert.equal(c.ta.value, "");
});

test("pagehide flushes distinct session drafts; reload restores only text and successful send erases only its own key", async () => {
  const first = fixture();
  first.storage.set("other-view", "keep");
  const a = first.open("A");
  a.type("message A");
  await a.add("pending.txt");
  a.q("#deliver").checked = true;
  const b = first.open("B");
  b.type("message B");
  b.q("#asbot").checked = true;
  first.pagehide();
  assert.equal(first.ctx.hasDrafts(), true);

  // A fresh document shares only sessionStorage with the original tab.
  const next = fixture(first.storage);
  const again = next.open("B");
  assert.equal(again.ta.value, "message B");
  assert.ok(!again.q("#asbot").checked && !again.q("#deliver").checked);
  const restored = next.open("A");
  assert.equal(restored.ta.value, "message A");
  assert.equal(restored.draft.tray.count(), 0);
  assert.ok(!restored.q("#deliver").checked);
  assert.deepEqual(next.uploads, []);
  await restored.submit();
  assert.equal(next.calls.length, 1);
  assert.equal(next.ctx.readDraft("A"), "");
  assert.equal(next.ctx.readDraft("B"), "message B");
  again.type("detached form");
  await again.submit();
  assert.equal(next.calls.length, 1);
  next.ctx.clearDrafts();
  next.pagehide();
  assert.equal(next.ctx.hasDrafts(), false);
  assert.equal(next.storage.get("other-view"), "keep");
});

test("a delayed direct-send confirmation is cancelled when the active session changes", async () => {
  const { open, ctx, calls, pagehide } = fixture();
  const decision = Promise.withResolvers();
  ctx.confirmDialog = () => decision.promise;
  const a = open("A");
  a.type("do not send"); a.q("#asbot").checked = true;
  const pending = a.submit();
  const b = open("B");
  b.type("keep this");
  decision.resolve(true);
  await pending;
  assert.equal(calls.length, 0);
  assert.equal(b.ta.value, "keep this");
  assert.equal(open("A").ta.value, "do not send");
  pagehide();
  assert.equal(ctx.readDraft("B"), "keep this");
});

test("gateway delivery IDs separate destinations and batches, with legacy requests still accepted", () => {
  const id = vm.runInNewContext(between(server, "function chatDeliveryId(", "const LUNA_SUBSCRIPTION_MODEL") + "\nchatDeliveryId", {
    crypto, httpErr: (status, msg) => Object.assign(Error(msg), { status }),
  });
  const req = crypto.randomUUID(), fields = ["chat", "A", "same", false, []];
  assert.equal(id(req, fields), id(req, fields));
  assert.notEqual(id(req, fields), id(req, ["chat", "B", "same", false, []]));
  assert.notEqual(id(req, fields), id(req, ["chat", "A", "same", false, ["file"]]));
  assert.notEqual(id(req, fields), id(req, ["qq", "A", "same"]));
  assert.notEqual(id(null, fields), id(null, fields));
  assert.throws(() => id("bad", fields), { status: 400 });
});

test("pagination includes later sessions and terminates on repeated pages or partial failures", async () => {
  const { api, cxSessionList } = fixture(), offsets = [];
  const rows = Array.from({ length: 205 }, (_, key) => ({ key: String(key) }));
  api.sessions = async (offset = 0) => { offsets.push(offset); return { totalCount: 205, sessions: rows.slice(offset, offset + 200) }; };
  assert.equal((await cxSessionList()).sessions.length, 205);
  assert.deepEqual(offsets, [0, 200]);
  api.sessions = async () => ({ totalCount: 205, sessions: rows.slice(0, 200) });
  assert.equal((await cxSessionList()).partial, true);
  api.sessions = async offset => { if (offset) throw Error("unavailable"); return { totalCount: 205, sessions: rows.slice(0, 200) }; };
  assert.equal((await cxSessionList()).sessions.length, 200);
});

test("negative channel states cannot be mistaken for online by substring", () => {
  const state = vm.runInNewContext(between(app, "const pick = (o,", "let toastT") +
    between(app, "const stateOf =", "// 图标：") + "\nstateOf");
  for (const status of ["inactive", "disconnected", "not_ready", "offline", "stopped"]) {
    assert.equal(state({ status, enabled: true })[0], "离线");
  }
  assert.equal(state({ status: "connected", connected: false })[0], "离线");
  assert.equal(state({ status: "connected" })[0], "在线");
  assert.equal(state({ enabled: true })[0], "未知");
  assert.equal(state({ status: "reconnecting" })[0], "连接中");
});

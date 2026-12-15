import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { parseHTML } from "linkedom";

// Load only the settings routes, preview handler and view. Starting the full
// server here would depend on local credentials, workspace files and a gateway.
const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const server = read("server.mjs");
const app = read("public/app.js");
function section(source, start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, "Missing source section " + start + " … " + end);
  return source.slice(a, b);
}
const handlers = section(server, "const VT_TAGS =", "const VV_DIR =")
  + section(server, "async function vvPreview(", "async function vvCover(");
const view = section(app, "const VT_BOOL =", "const VV_LANGS =")
  + section(app, "async function voiceTtsView(", "VIEWS.config =");

const id = "b".repeat(32);
const freeRoute = { provider: "fish", fish: { model: "s3-pro-free", fallback: "none" } };
const stale = {
  provider: "xai",
  fish: { model: "s2.1-pro", fallback: "mimo", temperature: 0.65, referenceId: id },
  voiceEmotion: { enabled: true }, mimo: { voice: "existing" },
};
const httpErr = (status, message) => Object.assign(new Error(message), { status });
const tick = () => new Promise(resolve => setImmediate(resolve));

function checkFree(settings) {
  assert.equal(settings.provider, "fish");
  assert.equal(settings.fish.model, "s3-pro-free");
  assert.equal(settings.fish.fallback, "none");
}

function fixture(initial = stale) {
  const state = {
    stored: structuredClone(initial), writes: 0, calls: [], cache: new Map(),
    reserved: 0, refunded: 0, keyPresent: true,
  };
  const R = {};
  const context = {
    R, process: { env: {} }, os: { homedir: () => "/mock" }, path, Buffer, crypto, httpErr, WORKSPACE: "/mock",
    W(action, summary, handler, options) {
      assert.equal(options.confirm, true);
      return handler;
    },
    funReadJ(file) {
      assert.equal(file, "voice-tts.json");
      return structuredClone(state.stored);
    },
    funWriteJ(file, value) {
      assert.equal(file, "voice-tts.json");
      state.stored = structuredClone(value);
      state.writes++;
      return "mock-backup";
    },
    fs: {
      readFileSync(file) {
        if (!state.cache.has(file)) throw Object.assign(new Error("missing"), { code: "ENOENT" });
        return state.cache.get(file);
      },
      statSync() { return { isFile: () => state.keyPresent, size: 50 }; },
      utimesSync() {}, mkdirSync() {},
    },
    VV_DATA: "/mock", VV_LIM: { textMax: 40, cacheMaxBytes: 10000 },
    vvKey() {}, vvResolve: x => x, cookieSid: () => "", vvCacheTrim() {},
    vvRateCheck() { state.reserved++; return () => state.refunded++; },
    vvAtomic(file, bytes) { state.cache.set(file, bytes); },
    async vvFish(route, options) {
      const body = JSON.parse(options.body);
      state.calls.push({ route, method: options.method, model: options.headers.model, body });
      if (body.text === "fail") throw httpErr(429, "limited");
      return { arrayBuffer: () => Buffer.alloc(400, 1) };
    },
  };
  vm.runInNewContext(handlers, context, { filename: "voice-tts-handlers.js" });
  return {
    state, get: R["GET /api/fun/voice-tts"], options: R["GET /api/fun/voice-tts/options"],
    save: params => R["POST /api/fun/voice-tts/set"]({ params }),
    preview: q => context.vvPreview(q, {}),
  };
}

async function render(f, confirm = true) {
  const { document, window } = parseHTML("<html><body><main></main></body></html>");
  const root = document.querySelector("main");
  const submits = [];
  const context = {
    api: {
      vtGet: f.get,
      vtOptions: async () => ({ ...await f.options(), voices: [{ id, title: "A" }, { id: "c".repeat(32), title: "C" }] }),
      vvList: async () => ({ voices: [] }),
      vtSet(params) { submits.push(structuredClone(params)); return f.save(params); },
    },
    top: () => "", paint(v, html) { v.innerHTML = html; return v; },
    dirtyBar: () => '<div id="vtsb"><button data-save>Save</button></div>',
    scrollY: 0, scrollTo() {}, esc: String, confirmDialog: async () => confirm,
    route() {}, toast() {}, funErr(e) { throw e; }, scrub: String, notReady: () => false,
  };
  vm.runInNewContext(view, context, { filename: "voice-tts-view.js" });
  await context.voiceTtsView(root);
  return { root, window, submits };
}

test("effective settings are free, but readiness reflects all three persisted fields", async () => {
  for (const initial of [
    {}, stale, { ...freeRoute, provider: "mimo" },
    { provider: "fish", fish: { ...freeRoute.fish, model: "s3-pro" } },
    { provider: "fish", fish: { model: "s3-pro-free" } },
    { provider: "fish", fish: { ...freeRoute.fish, fallback: "xai" } },
  ]) {
    const f = fixture(initial);
    const current = await f.get();
    checkFree(current.defaults);
    checkFree(current.params);
    assert.equal(current.voiceRouteReady, false);
    assert.deepEqual(f.state.stored, initial);
    assert.equal(f.state.writes, 0);
  }
  const f = fixture(freeRoute);
  assert.equal((await f.get()).voiceRouteReady, true);
  const options = await f.options();
  assert.deepEqual(Array.from(options.providers, p => p.id), ["fish"]);
  assert.deepEqual(Array.from(options.fallbacks), ["none"]);
});

test("old pages cannot select other models, providers or fallbacks; ordinary validation remains intact", async () => {
  const f = fixture();
  for (const params of [
    { provider: "xai" }, { provider: "mimo" }, { fish: { model: "s2.1-pro-free" } },
    { fish: { model: "s3-pro" } }, { fish: { fallback: "xai" } }, { fish: { fallback: "mimo" } },
  ]) await assert.rejects(f.save(params), { status: 409 });
  for (const params of [
    { fish: { temperature: 2 } }, { fish: { referenceId: "bad" } }, { fish: { defaultTag: "?" } },
    { voiceEmotion: { markers: ["notfound"] } }, { other: {} },
  ]) await assert.rejects(f.save(params), { status: 400 });
  assert.equal(f.state.writes, 0);
  assert.deepEqual(f.state.stored, stale);
});

test("partial writes, old reset forms and explicit sync all persist the free route", async () => {
  for (const params of [
    { provider: null, fish: null, voiceEmotion: null, mimo: null },
    { fish: { model: null, fallback: null } }, freeRoute, {}, { fish: { topP: 0.75 } },
  ]) {
    const f = fixture();
    const saved = await f.save(params);
    checkFree(saved.params);
    checkFree(f.state.stored);
    assert.equal((await f.get()).voiceRouteReady, true);
    if (params.fish !== null) {
      assert.equal(f.state.stored.fish.referenceId, id);
      assert.equal(f.state.stored.fish.temperature, 0.65);
      assert.deepEqual(f.state.stored.mimo, stale.mimo);
    }
  }
});

test("preview sends the free model header and never reuses paid audio or charges a cache hit", async () => {
  const f = fixture();
  const q = { id, text: "你好" };
  const digest = crypto.createHash("sha256").update([stale.fish.model, id, q.text].join("\0")).digest("hex").slice(0, 40);
  f.state.cache.set(path.join("/mock", "preview", digest + ".mp3"), Buffer.alloc(400, 0));
  const first = await f.preview(q);
  assert.equal(first.__raw.headers["x-voice-cache"], "miss");
  assert.equal(first.__raw.buf[0], 1);
  const second = await f.preview(q);
  assert.equal(second.__raw.headers["x-voice-cache"], "hit");
  assert.equal(f.state.calls.length, 1);
  assert.equal(f.state.reserved, 1);
  assert.equal(f.state.refunded, 0);
  const [call] = f.state.calls;
  assert.equal(call.route, "/v1/tts");
  assert.equal(call.method, "POST");
  assert.equal(call.model, "s3-pro-free");
  assert.equal(call.body.reference_id, id);
  assert.equal(call.body.text, q.text);
});

test("preview 429 refunds its local slot and makes no fallback request", async () => {
  const f = fixture();
  await assert.rejects(f.preview({ id, text: "fail" }), { status: 429 });
  assert.equal(f.state.reserved, 1);
  assert.equal(f.state.refunded, 1);
  assert.equal(f.state.cache.size, 0);
  assert.deepEqual(f.state.calls.map(c => c.model), ["s3-pro-free"]);
});

test("mismatch warning offers explicit route-only sync; cancelling leaves settings untouched", async () => {
  const f = fixture({ ...stale, provider: "fish", fish: { ...stale.fish, model: "s2.1-pro-free", fallback: "xai" } });
  const cancelled = await render(f, false);
  assert.match(cancelled.root.textContent, /可能使用其他引擎/);
  cancelled.root.querySelector("[data-vtrepair]").click();
  await tick();
  assert.equal(f.state.writes, 0);
  const { root, submits } = await render(f);
  root.querySelector("[data-vtrepair]").click();
  await tick();
  assert.deepEqual(submits, [freeRoute]);
  assert.equal(f.state.writes, 1);
  checkFree(f.state.stored);
  assert.equal(f.state.stored.fish.referenceId, id);
  assert.equal(f.state.stored.fish.temperature, 0.65);
  assert.deepEqual(f.state.stored.voiceEmotion, stale.voiceEmotion);
  assert.equal((await f.get()).voiceRouteReady, true);
  const refreshed = await render(f);
  assert.equal(refreshed.root.querySelector("[data-vtrepair]"), null);
  assert.doesNotMatch(refreshed.root.textContent, /可能使用其他引擎/);
});

test("voice and emotion controls remain editable while model and paid fallback controls stay hidden", async () => {
  const f = fixture();
  await f.save(freeRoute);
  const { root, window, submits } = await render(f);
  assert.match(root.textContent, /s3-pro-free/);
  assert.match(root.textContent, /免费版/);
  assert.match(root.textContent, /不切换到付费引擎/);
  assert.equal(root.querySelector('[data-vs="provider"],[data-vs="fish.fallback"],[data-vt="fish.model"],[data-vt^="mimo."]'), null);
  for (const selector of [
    '[data-vs="fish.voice"]', '[data-vs="fish.defaultTag"]', '[data-vb="voiceEmotion.enabled"]',
    '[data-vn="fish.timeoutSec"]', '[data-vr="fish.topP"]',
  ]) assert.ok(root.querySelector(selector), selector);
  const range = root.querySelector('[data-vr="fish.temperature"]');
  range.value = "0.8";
  range.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.equal(root.querySelector("#vtsb").hidden, false);
  root.querySelector("[data-save]").click();
  await tick();
  assert.deepEqual(submits[0], { fish: { temperature: 0.8 } });
  checkFree(f.state.stored);
  assert.equal(f.state.stored.fish.temperature, 0.8);
  assert.equal(f.state.stored.fish.referenceId, id);
  root.querySelector("[data-vtall]").click();
  await tick();
  assert.deepEqual(submits[1], { voiceEmotion: null, fish: null });
  checkFree(f.state.stored);
  assert.deepEqual(f.state.stored.mimo, stale.mimo);
  f.state.keyPresent = false;
  const missing = await render(f);
  assert.match(missing.root.textContent, /未配置，无法合成/);
  assert.doesNotMatch(missing.root.textContent, /一直回落|备用引擎/);
  assert.equal(missing.root.querySelector("[data-vtrepair]"), null);
});

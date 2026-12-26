import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";

const read = name => readFileSync(new URL("../public/" + name, import.meta.url), "utf8");
const app = read("app.js");
function section(start, end) {
  const i = app.indexOf(start), j = app.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, start);
  return app.slice(i, j);
}

// Use the real view lifecycle, replacing the browser module loader and network.
function fixture(owner = true) {
  const { document } = parseHTML('<html><body><main id="view"></main></body></html>');
  const loads = [], requests = [], mounts = [], calls = [], logins = [];
  const ctx = vm.createContext({
    document, AbortController, AbortSignal,
    $: s => document.querySelector(s), top: s => s, ic: () => "",
    paint: (el, markup) => { el.innerHTML = markup; },
    toast() {}, confirmDialog() {}, showLogin() { logins.push(true); document.querySelector("main")._releaseCompanion(); },
    load: async path => {
      loads.push(path);
      return {
        mountCompanion: async (view, opts) => { mounts.push(opts); },
        createCallAudio: opts => { calls.push(opts); },
      };
    },
    fetch: async (url, init) => {
      requests.push({url, init});
      return Response.json({ ok: true });
    },
  });
  vm.runInContext([
    section("let CAN_CLI =", "const TABS ="),
    section("function replaceView()", "function shell()"),
    section("const VIEWS = {};", "VIEWS.sky =").replaceAll("import(", "load("),
    "globalThis.route = sub => VIEWS.companion(document.querySelector('main'), sub);",
    "CAN_COMPANION = " + JSON.stringify(owner),
  ].join("\n"), ctx);
  return {ctx, loads, requests, mounts, calls, logins};
}

test("only the owner gets the navigation entry and private assets", async () => {
  const f = fixture(false);
  assert.doesNotMatch(f.ctx.companionEntry(),/href="#\/companion/);
  await f.ctx.route("album");
  assert.match(f.ctx.document.querySelector("main").textContent, /只有主人/);
  assert.equal(f.loads.length + f.requests.length + f.mounts.length, 0);
  assert.match(app, /CAN_COMPANION = me\.isOwner === true;/);
  assert.match(app, /suspendedUi\.current !== "companion"/);
  assert.match(section("function showLogin(", "async function route("), /phone\._releaseCompanion\(\)/);
});

test("direct URLs select call, selfie or album, with same-origin avatar and one request adapter", async () => {
  for (const [sub, tab] of [["", "call"], ["selfie", "selfie"], ["album", "album"], ["bad", "call"]]) {
    const {ctx, mounts, calls} = fixture();
    await ctx.route(sub);
    const [view] = mounts;
    assert.equal(view.initialTab, tab);
    assert.equal(view.canAdjustVoice, true);
    assert.equal(view.avatarUrl, "/api/companion/avatar");
    view.makeCall({});
    assert.equal(calls[0].request, view.request);
    assert.equal(calls[0].signal, view.signal);
    assert.equal(view.signal.aborted, false);
    ctx.replaceView();
    assert.equal(view.signal.aborted, true);
    await assert.rejects(view.request("/api/companion/status"), {name:"AbortError"});
  }
});

test("requests have a bounded lifetime, include owner credentials and refuse external or redirected calls", async () => {
  const {ctx, requests, mounts, logins} = fixture();
  const timers = [];
  ctx.AbortSignal = { any: AbortSignal.any.bind(AbortSignal), timeout(ms) { timers.push(ms); return AbortSignal.timeout(ms); } };
  await ctx.route("");
  const {request} = mounts[0];
  await request("/api/companion/status");
  await request("/api/companion/selfie", {confirm:true});
  await assert.rejects(request("https://other.invalid/api/companion/ticket", {}));
  await assert.rejects(request("/api/companion/../login", {}));
  assert.equal(requests.length, 2);
  assert.deepEqual(timers, [20000, 360000]);
  for (const {init} of requests) {
    assert.equal(init.headers["X-HS"], "1");
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.mode, "same-origin");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
  }
  assert.equal(requests[0].init.method, "GET");
  assert.equal(requests[1].init.method, "POST");
  assert.equal(requests[1].init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(requests[1].init.body), {confirm:true});
  ctx.fetch = async () => Response.json({error:"今日次数已用完"}, {status:429});
  await assert.rejects(request("/api/companion/selfie", {}), {status:429, message:"今日次数已用完"});
  ctx.fetch = async () => Response.json({error:"请先登录"}, {status:401});
  await assert.rejects(request("/api/companion/album"), {status:401});
  assert.equal(logins.length, 1);
  assert.equal(mounts[0].signal.aborted, true);
});

test("leaving while lazy modules load cannot restart a call or recreate a private page", async () => {
  const {ctx, mounts, loads} = fixture();
  const pending = ctx.route("");
  ctx.replaceView();
  await pending;
  assert.equal(loads.length, 2);
  assert.equal(mounts.length, 0);
  const index = read("index.html");
  const version = index.match(/src="app\.js\?v=([^"]+)"/)?.[1];
  assert.ok(version);
  assert.ok(index.includes("companion.css?v=" + version));
  assert.equal(loads.every(url => url.endsWith("?v=" + version)), true);
});

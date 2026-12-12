import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { parseHTML } from "linkedom";

const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const server = readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
const source = app.slice(app.indexOf("const inertBeforeSheets"), app.indexOf('document.addEventListener("keydown"')) +
  app.slice(app.indexOf("const cxDefRt"), app.indexOf("// ---------- 会话 ⋯ 菜单"));
const luna = { provider: "openai", id: "gpt-6-luna", runtime: "codex", thinkingLevels: [{ id: "low" }, { id: "high" }] };
const session = { key: "agent:test:settings", modelProvider: "openai", model: luna.id, thinkingLevel: "low", agentRuntime: "codex" };

function picker(overrides = {}) {
  const { document } = parseHTML("<html><body></body></html>");
  const calls = [], notices = [], confirmations = [], routes = [];
  const context = vm.createContext({
    document, history: { pushState() {} }, esc: String,
    toast: t => notices.push(t), route: () => routes.push(true),
    confirmDialog: async options => { confirmations.push(options.title); return false; },
    api: { patch(key, fields, options) {
      const request = Promise.withResolvers();
      calls.push({ key, fields, options, ...request });
      return request.promise;
    } },
  });
  const open = vm.runInContext(source + "\ntuneSheet", context);
  open({ ...session, ...overrides }, [luna], undefined, undefined, true);
  const host = document.querySelector("[data-v3sheet]");
  const el = selector => host.querySelector(selector);
  const choose = level => el('[data-t="' + level + '"]').click();
  const submit = () => el("#tf").onsubmit({ preventDefault() {} });
  return { host, calls, notices, confirmations, routes, el, choose, submit };
}

test("thinking-only changes ask before closing, and reverting a choice clears the prompt", async () => {
  const { host, el, choose, confirmations, calls } = picker();
  assert.equal(host._v3dirty(), false);
  choose("off");
  assert.equal(host._v3dirty(), true);
  await el(".scrim").onclick();
  assert.deepEqual(confirmations, ["还有改动没保存"]);
  assert.ok(host.isConnected);
  assert.equal(el('[data-t="off"]').getAttribute("aria-pressed"), "true");
  choose("low");
  assert.equal(host._v3dirty(), false);
  assert.equal(await host._v3close(), true);
  assert.equal(host.isConnected, false);
  assert.equal(calls.length, 0);
});

test("the model form ignores duplicate submits, blocks dismissal while saving and verifies before success", async () => {
  const { host, el, choose, submit, calls, notices, confirmations, routes } = picker();
  choose("off");
  const save = submit();
  assert.equal(el("#tf").getAttribute("aria-busy"), "true");
  assert.ok(el("select").hasAttribute("disabled"));
  assert.ok(el(".primary").disabled);
  assert.ok(el('[data-t="high"]').disabled);
  await submit();
  assert.equal(await host._v3close(), false);
  assert.equal(confirmations.length, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].key, session.key);
  assert.equal(calls[0].fields.lunaSubscriptionOff, true);
  assert.equal(calls[0].options.verifySelection, true);
  assert.equal(notices.length, 0);
  calls[0].resolve({ ok: true, verification: "confirmed" });
  await save;
  assert.match(notices[0], /已保存关闭思考/);
  assert.equal(routes.length, 1);
  assert.equal(host.isConnected, false);
});

test("save failure keeps the draft editable without releasing gateway-locked controls", async () => {
  const { host, el, choose, submit, calls, notices, routes } = picker({ modelSelectionLocked: true });
  choose("high");
  const save = submit();
  calls[0].reject(new Error("temporarily busy"));
  await save;
  assert.match(notices[0], /temporarily busy/);
  assert.ok(host.isConnected && host._v3dirty());
  assert.equal(routes.length, 0);
  assert.ok(el("select").hasAttribute("disabled"));
  assert.ok(el('[data-t="off"]').disabled);
  assert.equal(el('[data-t="high"]').getAttribute("aria-pressed"), "true");
  assert.equal(el(".primary").disabled, false);
  const retry = submit();
  calls[1].resolve({ ok: true, verification: "mismatch" });
  await retry;
  assert.match(notices[1], /不一致/);
  assert.doesNotMatch(notices[1], /已保存/);
  assert.equal(routes.length, 1);
});

test("automatic runtime reset shares the save lock and missing verification is not a success claim", async () => {
  const { el, submit, calls, notices, routes } = picker({ agentRuntime: "openclaw", thinkingLevel: "off" });
  el("[data-rtauto]").click();
  assert.ok(el("[data-rtauto]").disabled);
  await submit();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].fields.thinkingLevel, null);
  assert.equal(calls[0].fields.agentRuntime, null);
  calls[0].resolve({ ok: true, verification: "unavailable" });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(notices[0], /暂时无法确认/);
  assert.doesNotMatch(notices[0], /已改回自动/);
  assert.equal(routes.length, 1);
});

test("a fresh selection replaces stale route and thinking data without changing the session or querying twice", async () => {
  const shown = [], requests = [];
  const queued = [
    { activeModelProvider: null, activeModel: null, thinkingLevel: "high", agentRuntime: "codex" },
    { activeModelProvider: "openai-api", activeModel: luna.id, thinkingLevel: null },
    null,
    undefined,
  ];
  const context = vm.createContext({
    routeGeneration: 1, toast: message => assert.fail(message),
    api: { models: async key => { requests.push(key); return { models: [luna], sessionSelection: queued.shift() }; } },
    tuneSheet: row => shown.push(row),
  });
  const open = vm.runInContext(source.slice(source.indexOf("let latestModelMenu"), source.indexOf("function tuneSheet")) + "\nopenSessionModels", context);
  const old = { ...session, activeModelProvider: "old", activeModel: "old-model" };
  for (let i = 0; i < 4; i++) await open(old);
  assert.deepEqual(requests, Array(4).fill(session.key));
  assert.deepEqual(shown.map(s => [s.key, s.activeModelProvider, s.activeModel, s.thinkingLevel]), [
    [session.key, null, null, "high"],
    [session.key, "openai-api", luna.id, null],
    [session.key, null, null, "low"],
    [session.key, "old", "old-model", "low"],
  ]);
});

test("an invalidated in-flight cache read cannot overwrite or delete a newer session list", async () => {
  const start = server.indexOf("const cache = new Map();");
  const end = server.indexOf("\n}", server.indexOf("async function cached(", start)) + 2;
  assert.ok(start >= 0 && end > start);
  const { cache, cached } = vm.runInNewContext(server.slice(start, end) + "\n({cache,cached})");
  for (const fail of [false, true]) {
    const old = Promise.withResolvers();
    const key = "ss:" + String(fail);
    const first = cached(key, 4000, () => old.promise);
    cache.delete(key);
    assert.equal(await cached(key, 4000, async () => "new"), "new");
    if (fail) {
      old.reject(new Error("old request failed"));
      await assert.rejects(first, /old request failed/);
    } else {
      old.resolve("old");
      assert.equal(await first, "old");
    }
    assert.equal(await cached(key, 4000, async () => "evicted"), "new");
  }
});

test("a saved embedded Luna off stays selected even if the native catalog omits off", async () => {
  const ui = picker({ agentRuntime: "openclaw", thinkingLevel: "off" });
  assert.equal(ui.el('[data-t="off"]').getAttribute("aria-pressed"), "true");
  ui.choose("off");
  assert.equal(ui.host._v3dirty(), false);
  await ui.submit();
  assert.equal(ui.calls.length, 0);
  const unknown = picker({ agentRuntime: "openclaw", thinkingLevel: undefined });
  assert.equal(unknown.el('[data-t="off"]').getAttribute("aria-pressed"), "false");
  assert.doesNotMatch(unknown.host.textContent, /已保存关闭思考/);
});

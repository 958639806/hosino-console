import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { parseHTML } from "linkedom";
import { readModelCatalog } from "../model-status.mjs";

const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const modelSettings = app.slice(app.indexOf("const cxDefRt"), app.indexOf("// ---------- 会话 ⋯ 菜单"));
const codex = { provider: "openai", id: "gpt-6-luna", runtime: "codex" };
const apiModel = { provider: "openai-api", id: "gpt-6-luna" };
const session = { key: "agent:main:qqbot:group:fixture", model: codex.id, modelProvider: codex.provider, thinkingLevel: "low", thinkingLevels: [{ id: "low", label: "Low" }, { id: "high", label: "High" }], agentRuntime: "codex" };

function setup(sess, models, policy, defaults, lunaSubscriptionOffAvailable) {
  const calls = [];
  let form;
  const context = vm.createContext({
    sess,
    models,
    policy,
    defaults,
    lunaSubscriptionOffAvailable,
    esc: value => String(value ?? ""),
    sheet(html, mount) {
      const { document } = parseHTML(`<html><body>${html}</body></html>`);
      form = document.querySelector("#tf");
      mount(document.body, () => {});
    },
    api: { patch: async (_, patch) => calls.push({ ...patch }) },
    toast() {},
    route() {},
  });
  vm.runInContext(`${modelSettings}\ntuneSheet(sess, models, defaults, policy, lunaSubscriptionOffAvailable);`, context);
  const select = form.querySelector("select");
  return {
    select,
    form,
    calls,
    selected: () => [...select.querySelectorAll("option[selected]")].map(option => option.value),
    submit: () => form.onsubmit({ preventDefault() {} }),
    think: level => form.querySelector(`[data-t="${level}"]`).onclick(),
    choose(value) {
      for (const option of select.querySelectorAll("option")) {
        option.toggleAttribute("selected", option.value === value);
      }
      select.onchange();
    },
  };
}

test("subscription and API GPT with the same name never overwrite the selected provider on a thinking-only save", async () => {
  for (const models of [[codex, apiModel], [apiModel, codex, codex]]) {
    const form = setup(session, models);
    assert.deepEqual(form.selected(), ["openai/gpt-6-luna"]);
    form.think("high");
    await form.submit();
    assert.deepEqual(form.calls, [{ thinkingLevel: "high" }]);
  }
});

test("explicit provider changes keep their exact model reference and clear an incompatible runtime", async () => {
  const form = setup(session, [codex, apiModel]);
  form.choose("openai-api/gpt-6-luna");
  await form.submit();
  assert.deepEqual(form.calls, [{ model: "openai-api/gpt-6-luna", agentRuntime: null }]);

  const fromApi = setup({ ...session, modelProvider: "openai-api", agentRuntime: "openclaw" }, [codex, apiModel]);
  fromApi.choose("openai/gpt-6-luna");
  await fromApi.submit();
  assert.deepEqual(fromApi.calls, [{ model: "openai/gpt-6-luna" }]);
});

test("preserves ambiguous, unlisted, unavailable and namespaced current model references", async () => {
  const cases = [
    [{ ...session, modelProvider: null }, [codex, apiModel], "gpt-6-luna"],
    [{ ...session, model: "old-model" }, [codex, apiModel], "openai/old-model"],
    [session, [{ ...codex, available: false }, apiModel], "openai/gpt-6-luna"],
    [{ ...session, modelProvider: "router", model: "vendor/model" }, [{ provider: "router", id: "vendor/model" }], "router/vendor/model"],
  ];
  for (const [sess, models, ref] of cases) {
    const form = setup(sess, models);
    assert.deepEqual(form.selected(), [ref]);
    form.think("high");
    await form.submit();
    assert.deepEqual(form.calls, [{ thinkingLevel: "high" }]);
  }
});

test("preserves the lock and sends null only for an explicit switch to the default", async () => {
  const locked = setup({ ...session, modelSelectionLocked: true }, [codex, apiModel]);
  assert.equal(locked.select.hasAttribute("disabled"), true);
  locked.choose("openai-api/gpt-6-luna");
  locked.think("high");
  await locked.submit();
  assert.deepEqual(locked.calls, [{ thinkingLevel: "high" }]);

  const form = setup(session, [codex, apiModel]);
  form.choose("");
  await form.submit();
  assert.deepEqual(form.calls, [{ model: null }]);
});

test("scoped models use the gateway policy for manual choices and default reset", async () => {
  const forbidden = { provider: "restricted", id: "automatic", available: true, manualSelectionAllowed: false };
  const data = await readModelCatalog(async (method, params) => {
    assert.equal(method, "models.list");
    assert.deepEqual(params, { sessionKey: session.key, includeDetails: true });
    return { models: [codex, forbidden], modelSelectionPolicy: { restricted: true, defaultModel: null } };
  }, session.key);
  const form = setup(session, data.models, data.modelSelectionPolicy);
  assert.ok(!form.select.querySelector('option[value="restricted/automatic"]'));
  assert.ok(form.select.querySelector('option[value=""]').hasAttribute("disabled"));
  form.choose("");
  await form.submit();
  assert.deepEqual(form.calls, []);
});

test("scoped model errors retain their meaning and old includeDetails schemas still work", async () => {
  const calls = [];
  const unsupported = property => Object.assign(new Error("invalid models.list params: unexpected property '" + property + "'"), { code: "INVALID_REQUEST" });
  const read = async (_, params) => {
    calls.push(params);
    if (params.includeDetails) throw unsupported("includeDetails");
    return { models: [{ ...apiModel, available: false, unavailableReason: "unsupported-runtime" }] };
  };
  const result = await readModelCatalog(read, session.key);
  assert.deepEqual(calls, [{ includeDetails: true, sessionKey: session.key }, { sessionKey: session.key }]);
  assert.equal(result.models[0].unavailableReason, "unsupported-runtime");
  let deniedCalls = 0;
  await assert.rejects(readModelCatalog(async () => {
    deniedCalls++;
    throw Object.assign(new Error("session is inaccessible"), { code: "INVALID_REQUEST" });
  }, session.key), /inaccessible/);
  assert.equal(deniedCalls, 1);
});

test("inherited model and thinking settings stay inherited while the active route is visible", async () => {
  const inherited = { ...session, modelOverrideSource: null, thinkingLevel: undefined, thinkingDefault: "high", activeModelProvider: "openai-api", activeModel: "gpt-6-luna" };
  const form = setup(inherited, [codex, apiModel]);
  assert.deepEqual(form.selected(), [""]);
  assert.match(form.form.textContent, /当前实际运行 · openai-api\/gpt-6-luna/);
  await form.submit();
  assert.deepEqual(form.calls, []);
  form.choose("openai-api/gpt-6-luna");
  await form.submit();
  assert.deepEqual(form.calls, [{ model: "openai-api/gpt-6-luna", agentRuntime: null }]);
});

test("a model available through the current alternative runtime keeps the session runtime", async () => {
  const alternative = { ...apiModel, runtime: "openclaw", runtimeChoices: [{ runtime: "codex", available: true }] };
  const form = setup(session, [codex, alternative]);
  form.choose("openai-api/gpt-6-luna");
  await form.submit();
  assert.deepEqual(form.calls, [{ model: "openai-api/gpt-6-luna" }]);
});

test("Luna off uses the OpenClaw level ID and reopens as a saved choice", async () => {
  const levels = [{ id: "off", label: "Disabled" }, { id: "low", label: "Low" }];
  const model = { ...codex, thinkingLevels: levels };
  const saved = { ...session, thinkingLevels: levels };
  const first = setup(saved, [model]);
  const off = first.form.querySelector('[data-t="off"]');
  assert.equal(off.textContent, "关闭思考");
  assert.equal(off.getAttribute("aria-pressed"), "false");
  assert.equal(first.form.querySelector('[data-t="low"]').textContent, "低");
  first.think("off");
  await first.submit();
  assert.deepEqual(first.calls, [{ thinkingLevel: "off" }]);

  const reopened = setup({ ...saved, ...first.calls[0] }, [model]);
  assert.equal(reopened.form.querySelector('[data-t="off"]').getAttribute("aria-pressed"), "true");
  await reopened.submit();
  assert.deepEqual(reopened.calls, []);
  reopened.think("low");
  await reopened.submit();
  assert.deepEqual(reopened.calls, [{ thinkingLevel: "low" }]);
  const revert = setup({ ...session, agentRuntime: "openclaw", thinkingLevel: "off", thinkingLevels: levels }, [model], undefined, undefined, true);
  assert.match(revert.form.querySelector("[data-rtauto]").textContent, /恢复自动引擎和默认思考/);
  revert.form.querySelector("[data-rtauto]").click();
  assert.deepEqual(revert.calls, [{ agentRuntime: null, thinkingLevel: null }]);
});

test("a missing native off level is unavailable on Luna even when legacy labels or the API catalog suggest off", async () => {
  const levels = [{ id: "low", label: "Low" }];
  const api = { ...apiModel, thinkingLevels: [{ id: "off", label: "Off" }, { id: "high", label: "High" }] };
  const inherited = { ...session, thinkingLevel: undefined, thinkingDefault: "low", thinkingLevels: levels, thinkingOptions: ["low", "off"] };
  const menu = setup(inherited, [{ ...codex, thinkingLevels: api.thinkingLevels }, api]);
  assert.ok(menu.form.querySelector('[data-t="off"]').disabled);
  assert.equal(menu.form.querySelector('[aria-pressed="true"]'), null);
  assert.match(menu.form.textContent, /跟随模型默认：低/);
  await menu.submit();
  assert.deepEqual(menu.calls, []);
  menu.choose("openai-api/gpt-6-luna");
  assert.equal(menu.form.querySelector('[data-t="off"]').disabled, false);
  menu.think("off");
  menu.choose("openai/gpt-6-luna");
  assert.ok(menu.form.querySelector('[data-t="off"]').disabled);
  await menu.submit();
  assert.deepEqual(menu.calls, []);

  const old = setup({ ...inherited, thinkingLevels: undefined, thinkingOptions: ["off", "LOW power", "medium", "none"] }, [codex]);
  assert.ok(old.form.querySelector('[data-t="off"]').disabled);
  assert.ok(old.form.querySelector('[data-t="medium"]'));
  assert.equal(old.form.querySelector('[data-t="none"], [data-t="LOW power"]'), null);
});

test("switching models clears an unsupported stored level, keeps compatible levels and drops stale drafts", async () => {
  const source = { ...session, thinkingLevel: "off", thinkingLevels: [{ id: "off" }, { id: "low" }] };
  const other = { ...apiModel, thinkingLevels: [{ id: "medium" }, { id: "high" }] };
  const menu = setup(source, [codex, other]);
  menu.think("low");
  menu.choose("openai-api/gpt-6-luna");
  assert.equal(menu.form.querySelector('[data-t="off"], [data-t="low"]'), null);
  await menu.submit();
  assert.deepEqual(menu.calls, [{ model: "openai-api/gpt-6-luna", agentRuntime: null, thinkingLevel: null }]);

  const keep = setup({ ...source, thinkingLevel: "medium" }, [codex, other]);
  keep.choose("openai-api/gpt-6-luna");
  await keep.submit();
  assert.deepEqual(keep.calls, [{ model: "openai-api/gpt-6-luna", agentRuntime: null }]);

  const unchangedRoute = setup({ ...session, thinkingLevel: "off" }, [codex], null, { modelProvider: "openai", model: "gpt-6-luna" });
  unchangedRoute.choose("");
  await unchangedRoute.submit();
  assert.deepEqual(unchangedRoute.calls, [{ model: null }]);

  const inherited = setup({ ...session, thinkingLevel: undefined, thinkingLevels: undefined, thinkingOptions: undefined }, [codex, apiModel]);
  inherited.choose("openai-api/gpt-6-luna");
  assert.equal(inherited.form.querySelector("[data-t]"), null);
  await inherited.submit();
  assert.deepEqual(inherited.calls, [{ model: "openai-api/gpt-6-luna", agentRuntime: null }]);
});

test("an explicit Luna off selection uses the subscription route with the OpenClaw engine", async () => {
  const previous = { provider: "deepseek", id: "deepseek-flash", runtime: "openclaw" };
  const luna = { ...codex, thinkingLevels: [{ id: "low" }, { id: "high" }], thinkingDefault: "low" };
  const api = { ...apiModel, thinkingLevels: [{ id: "off" }, { id: "low" }] };
  const saved = { ...session, model: previous.id, modelProvider: previous.provider, agentRuntime: "openclaw", thinkingLevel: "off", thinkingLevels: [{ id: "off" }, { id: "low" }] };
  const form = setup(saved, [previous, luna, api], undefined, undefined, true);
  form.choose("openai/gpt-6-luna");
  assert.equal(form.form.querySelector('[data-t="off"]').disabled, false);
  assert.match(form.form.textContent, /OpenClaw 引擎.*Codex 订阅/);
  await form.submit();
  assert.deepEqual(form.calls, [{ model: "openai/gpt-6-luna", thinkingLevel: null }]);

  form.think("off");
  await form.submit();
  assert.deepEqual(form.calls[1], { model: "openai/gpt-6-luna", thinkingLevel: "off", lunaSubscriptionOff: true });
  form.choose("openai-api/gpt-6-luna");
  form.think("off");
  await form.submit();
  assert.deepEqual(form.calls[2], { model: "openai-api/gpt-6-luna", thinkingLevel: "off" });

  const locked = setup({ ...session, runtimeSelectionLocked: true }, [luna], undefined, undefined, true);
  assert.equal(locked.form.querySelector('[data-t="off"]').disabled, true);
  const reopened = setup({ ...session, agentRuntime: "openclaw", thinkingLevel: "off", thinkingLevels: [{ id: "off" }, { id: "low" }] }, [luna], undefined, undefined, true);
  assert.equal(reopened.form.querySelector('[data-t="off"]').getAttribute("aria-pressed"), "true");
  reopened.think("low");
  await reopened.submit();
  assert.deepEqual(reopened.calls, [{ thinkingLevel: "low" }]);
});

test("only the latest session model request can open a picker on the current route", async () => {
  const requests = new Map(), shown = [], errors = [];
  const context = vm.createContext({
    routeGeneration: 1,
    api: { models(key) {
      assert.ok(key);
      const request = Promise.withResolvers();
      requests.set(key, request);
      return request.promise;
    } },
    tuneSheet: sess => shown.push(sess.key),
    toast: error => errors.push(error),
  });
  const load = vm.runInContext(modelSettings.slice(modelSettings.indexOf("let latestModelMenu"), modelSettings.indexOf("function tuneSheet")) + "\nopenSessionModels", context);
  const first = load({ key: "agent:first" });
  const second = load({ key: "agent:second" });
  requests.get("agent:second").resolve({ models: [] });
  await second;
  requests.get("agent:first").resolve({ models: [] });
  await first;
  const departed = load({ key: "agent:departed" });
  context.routeGeneration++;
  requests.get("agent:departed").reject(new Error("old request"));
  await departed;
  const inaccessible = load({ key: "agent:restricted" });
  requests.get("agent:restricted").reject(new Error("session inaccessible"));
  await inaccessible;
  assert.deepEqual(shown, ["agent:second"]);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /session inaccessible/);
});

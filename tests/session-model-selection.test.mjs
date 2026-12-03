import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { parseHTML } from "linkedom";

const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const modelSettings = app.slice(app.indexOf("const cxDefRt"), app.indexOf("// ---------- 会话 ⋯ 菜单"));
const codex = { provider: "openai", id: "gpt-6-luna", runtime: "codex" };
const apiModel = { provider: "openai-api", id: "gpt-6-luna" };
const session = { key: "agent:main:qqbot:group:fixture", model: codex.id, modelProvider: codex.provider, thinkingLevel: "low", agentRuntime: "codex" };

function setup(sess, models) {
  const calls = [];
  let form;
  const context = vm.createContext({
    sess,
    models,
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
  vm.runInContext(`${modelSettings}\ntuneSheet(sess, models);`, context);
  const select = form.querySelector("select");
  return {
    select,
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

import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { parseHTML } from "linkedom";
import { defaults } from "../conversation-lab.mjs";
import { createPersonaCompare } from "../persona-compare.mjs";
import * as rules from "../public/persona-rehearsal-rules.js";
import { attachCompare } from "../public/persona-compare.js";

function fixture({ changed = true, request, labDraft = false } = {}) {
  const { document } = parseHTML("<html><body><main></main></body></html>");
  const root = document.querySelector("main");
  const h = {
    enabled: true, applyToPrivate: { enabled: true }, applyToMain: { enabled: false },
    opinion: { enabled: true, strength: "gentle" }, c2c: { enabled: true },
    dontKnow: { enabled: true }, lifeDay: { enabled: false }, favourTone: { enabled: false },
    quirk: { enabled: false, phrases: ["hidden-phrase"], probability: 0.2 },
    perGroup: {}, optOut: {}, followup: { enabled: false }, mood: { enabled: false },
  };
  const lab = { ...defaults(), enabled: true, private: true };
  const base = {
    human: { params: h, stored: structuredClone(h), consumers: true },
    lab: { revision: 5, settings: lab, status: { installed: true, humanlike: true, privateEnabled: true,
      privateBlocked: false, privateOptOut: false, privateBlockedFeatures: [] } },
    runtime: { live: { stateUnknown: false, running: true, gateInstalled: true },
      c2c: { ownerConfigured: true, installed: true, optedOut: false, loadFailed: false } },
    fun: { params: { enabled: false } },
  };
  const patch = changed ? { opinion: { strength: "firm" } } : {};
  const editors = [{ section: "humanlike", name: "拟人化", patch, before: structuredClone(h) }];
  if (labDraft) {
    const next = structuredClone(lab);
    next.features.listen.enabled = false;
    editors.push({ section: "conversation-lab", name: "实验室", before: structuredClone(lab), lab: next, revision: 5 });
  }
  const view = { ...rules.comparison(base, editors), engine: rules };
  const edits = [], events = [], model = [];
  const compare = createPersonaCompare({
    human: () => h, lab: () => lab, owner: () => "synthetic", quietGuard: () => {}, phoneBusy: () => false,
    subscription: { available: () => true, text: ({ messages }) => {
      model.push(messages);
      return model.length === 1 ? "示例 <b>第一份</b>" : "示例 <b>第二份</b>";
    }},
  });
  const session = attachCompare(root, {
    data: view, revision: 5, editors: structuredClone(editors), readEditors: () => editors, alive: () => root.isConnected,
    edit: (...args) => edits.push(args),
    request: async (method, path, params) => {
      events.push({ method, path, params });
      if (request) return request(method, path, params);
      if (method === "GET") {
        if (path === "/api/fun/humanlike") return base.human;
        if (path === "/api/fun/conversation-lab") return base.lab;
      }
      if (method === "POST" && path === "/api/fun/persona-compare") return compare.compare(params, {});
      if (method === "POST" && path === "/api/fun/persona-compare/cancel") return compare.cancel(params, {});
      assert.fail("unexpected route");
    },
  });
  const scenario = rules.defaultCase();
  const get = sel => root.querySelector(sel);
  const generate = get("[data-xy-ab-generate]");
  const cancel = get("[data-xy-ab-cancel]");
  const reason = get(".xy-ab-reason");
  const status = get(".xy-ab-status");
  session.update(scenario, false);
  return { session, base, root, editors, scenario, model, events, edits, get, generate, cancel, reason, status };
}

test("preview stays local until a click, renders both replies as text and only navigates after a fresh settings read", async () => {
  const v = fixture({ labDraft: true });
  assert.equal(v.events.length, 0);
  assert.equal(v.generate.hidden, false, v.reason.textContent);
  assert.match(v.get(".xy-ab-differences").textContent, /温和.*坚定/);
  v.generate.click();
  v.generate.click();
  await settle();
  assert.equal(v.events.length, 1);
  assert.equal(v.events[0].method, "POST");
  assert.equal(v.events[0].params.confirm, true);
  assert.equal(v.events[0].path, "/api/fun/persona-compare");
  assert.doesNotMatch(JSON.stringify(v.events[0].params), /hidden-phrase|optOut|settings|runtime/);
  assert.equal(v.model.length, 2);
  assert.equal(v.get("[data-version=saved] [data-response]").textContent, "示例 <b>第一份</b>");
  assert.equal(v.get("[data-version=draft] [data-response]").textContent, "示例 <b>第二份</b>");
  assert.equal(v.get("[data-response] b"), null);
  assert.equal(v.get(".xy-ab-decision").hidden, false);
  v.get('[data-xy-ab-review="conversation-lab"]').click();
  await settle();
  assert.deepEqual(v.edits, [["conversation-lab", "listen"]]);
  assert.deepEqual(v.events.slice(1).map(e => e.method), ["GET", "GET"]);
  assert.equal(v.base.human.params.opinion.strength, "gentle");
  assert.equal(v.base.lab.settings.features.listen.enabled, true);
  assert.equal(v.editors[0].patch.opinion.strength, "firm");
  v.session.dispose();
  assert.equal(v.root.childElementCount, 0);
});

test("a changed saved revision or local editor keeps the comparison from jumping to a stale setting", async () => {
  for (const kind of ["saved", "editor"]) {
    const v = fixture();
    v.generate.click();
    await settle();
    assert.equal(v.model.length, 2);
    if (kind === "editor") v.editors[0].patch.opinion.strength = "gentle";
    else v.base.lab.revision++;
    v.get('[data-xy-ab-review="humanlike"]').click();
    await settle();
    assert.deepEqual(v.edits, []);
    assert.equal(v.generate.hidden, true);
    assert.match(v.reason.textContent, /变化/);
    assert.doesNotMatch(v.root.textContent, /第一份|第二份/);
    v.session.dispose();
  }
});

test("idle scenarios, composition, sensitive examples and unchanged prompts use no subscription quota", async () => {
  const v = fixture();
  for (const s of [{ mode: "idle" }, { tech: true }, { text: "a".repeat(32) }, { text: "多个\n句子" }, { text: " " }]) {
    v.session.update({ ...v.scenario, ...s }, false);
    assert.equal(v.generate.hidden, true);
    if (s.text?.length === 32) assert.doesNotMatch(v.root.textContent, /a{32}/);
    v.generate.click();
  }
  v.session.update(v.scenario, true);
  v.generate.click();
  await settle();
  assert.equal(v.events.length, 0);
  v.session.update(v.scenario, false);
  assert.equal(v.generate.disabled, false);
  v.session.dispose();
  const same = fixture({ changed: false });
  assert.equal(same.generate.hidden, true);
  same.get('[data-xy-ab-edit="humanlike"]').click();
  assert.deepEqual(same.edits, [["humanlike", "opinion"]]);
  assert.equal(same.events.length, 0);
  same.session.dispose();
});

test("cancel, switch and close ignore any late reply and send only the original request ID", async () => {
  for (const mode of ["cancel", "switch", "edit", "close", "suspend"]) {
    const gate = Promise.withResolvers();
    const v = fixture({ request: (_m, path) => path.endsWith("/cancel") ? { ok: true } : gate.promise });
    v.generate.click();
    assert.equal(v.cancel.hidden, false);
    if (mode === "cancel") v.cancel.click();
    if (mode === "switch") v.session.update(v.scenario, false, false);
    if (mode === "edit") v.session.update({ ...v.scenario, text: "另一句例子" }, false);
    if (mode === "close") v.session.dispose();
    if (mode === "suspend") v.session.suspend();
    gate.resolve({ ok: true, source: "subscription", saved: { text: "late-one", features: [] },
      draft: { text: "late-two", features: [] } });
    await settle();
    assert.doesNotMatch(v.root.textContent, /late-one|late-two/);
    assert.equal(v.events.length, mode === "suspend" ? 1 : 2);
    if (mode === "suspend") {
      assert.equal(v.root.textContent.includes(v.scenario.text), false);
      assert.equal(v.reason.hidden, true);
      assert.equal(v.get(".xy-ab-guide").hidden, true);
      assert.match(v.status.textContent, /登录已失效/);
    } else {
      assert.equal(v.events[1].path, "/api/fun/persona-compare/cancel");
      assert.deepEqual(v.events[1].params, { confirm: true, requestId: v.events[0].params.requestId });
    }
    v.session.dispose();
  }
});

test("expired sessions, calls in progress and unavailable subscriptions have distinct messages without auto-retry", async () => {
  for (const [status, expected] of [[401, /登录已失效/], [409, /通话/], [503, /订阅暂不可用/]]) {
    const v = fixture({ request: () => { throw Object.assign(new Error("通话测试"), { status }); } });
    v.generate.click();
    await settle();
    assert.match(v.status.textContent, expected);
    assert.equal(v.events.length, 1);
    assert.equal(v.generate.hidden, status === 401);
    if (status === 401) {
      assert.equal(v.reason.hidden, true);
      assert.equal(v.root.textContent.includes(v.scenario.text), false);
    }
    v.session.dispose();
  }
});

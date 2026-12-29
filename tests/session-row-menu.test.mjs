import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import * as deskSix from "../public/desk-six.js";
import { parseHTML } from "linkedom";
import { sessionBrowser } from "./helpers/session-browser.mjs";

const app = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
function section(start, end) {
  const i = app.indexOf(start), j = app.indexOf(end, i);
  assert.ok(i >= 0 && j > i, start);
  return app.slice(i, j);
}

// Exercise the real list, menu delegation, sheet lifecycle and per-session picker together.
const source = [
  section("const inertBeforeSheets", 'document.addEventListener("keydown"'),
  section("let sessCache = null", "function textOf("),
  section("const cxDefRt", "// ---------- 消息操作"),
  section("const cxFrom =", "// 聊天页：隐藏底部"),
  section("function groupMenu(", "const hl ="),
].join("\n");

async function render({ wide = false, key } = {}) {
  const { document, Event, window } = parseHTML('<html><body><main id="view"></main></body></html>');
  const view = document.querySelector("main"), calls = [], storage = new Map(), timers = new Map();
  const browser = sessionBrowser(window, { storage, wide });
  const sessions = ["first", "second"].map(key => ({
    key, chatType: "group", modelProvider: "openai", model: "gpt-6-luna", thinkingLevel: "low",
  }));
  const noop = () => {};
  const ctx = vm.createContext({
    ...browser.globals, deskSix, CAN_COMPANION: false,
    VIEWS: {}, document, location: { hash: "#/sessions" }, history: { pushState: noop },
    routeGeneration: 1, scrollY: 37, CXF: {}, GROUPS: [{ id: "work", name: "工作" }],
    api: {
      sessions: async () => ({ sessions, defaults: { modelProvider: "demo", model: "default" } }),
      history: async () => ({ messages: [] }), features: async () => ({}),
      models: async k => {
        calls.push(k);
        return { models: [{ provider: "openai", id: "gpt-6-luna", thinkingLevels: [{ id: "off" }, { id: "low" }] }] };
      },
    },
    setTimeout: (fn, ms) => { timers.set(fn, ms); return fn; }, clearTimeout: fn => timers.delete(fn),
    $: (s, el = document) => el.querySelector(s),
    paint: (v, html) => { v.innerHTML = '<div class="view">' + html + '</div>'; return v.firstChild; },
    top: noop, fmtTime: noop, esc: String, ic: () => "<svg><path /></svg>",
    sessName: x => x.key, rawId: x => x.key, groupOf: () => "work", collapsed: () => new Set(),
    loadAliases: noop, loadGroups: noop, qqDest: noop, attBtns: noop, loadLimits: noop,
    attachTray: () => ({ mount: noop, bind: noop, busy: () => false, count: () => 0, unmount: noop }), viewInterval: noop, wrapCode: noop,
    toast: msg => assert.fail(msg),
  });
  vm.runInContext(source, ctx);
  await ctx.VIEWS.sessions(view, key);
  const find = selector => document.querySelector(selector);
  function fire(selector, type = "click") {
    const target = find(selector);
    assert.ok(target, selector);
    const event = new Event(type, { bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  }
  function hold() {
    for (const [fn, ms] of timers) if (ms === 450) { timers.delete(fn); fn(); }
  }
  return { find, fire, hold, calls, storage, window, Event, setWide: browser.setWide };
}

for (const [name, opts] of [["phone", {}], ["desktop sidebar", { wide: true, key: "first" }]]) {
  test(name + " row ellipsis opens the selected session and only fetches models on demand", async () => {
    const { find, fire, calls } = await render(opts);
    assert.equal(fire('[data-rowmenu="second"] path').defaultPrevented, true);
    assert.equal(find('[data-sheet="rowmenu"] h2').textContent, "second");
    for (const action of ["open", "rename", "pin", "group", "tune"]) assert.ok(find('[data-m="' + action + '"]'));
    assert.deepEqual(calls, []);
    fire('[data-m="tune"] b');
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls, ["second"]);
    assert.match(find("#tf").textContent, /demo\/default/);
    assert.equal(find('#tf [data-t="off"]').textContent, "关闭思考");
    assert.equal(find('[data-sheet="rowmenu"]'), null);
  });
}

test("a held row suppresses navigation only for the trailing click", async () => {
  const { find, fire, hold, storage } = await render();
  const row = '[data-skey="second"] .nm';
  fire(row, "pointerdown");
  hold();
  fire(row, "pointerup");
  assert.equal(fire(row).defaultPrevented, true);
  assert.equal(find('[data-sheet="rowmenu"] h2').textContent, "second");
  fire(".scrim");
  fire(row, "pointerdown");
  fire(row, "pointerup");
  hold();
  assert.equal(fire(row).defaultPrevented, false);
  assert.equal(storage.get("cx-listy"), "37");
  assert.equal(find(".sheet"), null);
});

test("scroll cancels a hold, and group and chat header menus stay independent", async () => {
  const { find, fire, hold, calls, window, Event } = await render({ wide: true, key: "first" });
  fire('[data-skey="second"] .nm', "pointerdown");
  window.dispatchEvent(new Event("scroll"));
  hold();
  assert.equal(find(".sheet"), null);
  fire('[data-gmenu="work"] path');
  assert.ok(find('[data-g="rename"]'));
  fire(".scrim");
  fire('[data-x="menu"] path');
  assert.equal(find('[data-sheet="cxmenu"] h2').textContent, "first");
  assert.deepEqual(calls, []);
});

test("returning to a wide layout mounts one working sidebar without replacing the conversation", async () => {
  const { find, fire, calls, setWide, Event } = await render({ key: "first" });
  assert.equal(find(".sesslist"), null);
  const ta = find("#comp textarea");
  ta.value = "typing in first";
  ta.dispatchEvent(new Event("input"));
  setWide(true);
  setWide(false);
  setWide(true);
  assert.equal(find(".rd-chat-grid").querySelectorAll(".sesslist").length, 1);
  assert.equal(find("#comp textarea"), ta);
  assert.equal(ta.value, "typing in first");
  assert.equal(fire('[data-rowmenu="second"] path').defaultPrevented, true);
  assert.equal(find('[data-sheet="rowmenu"] h2').textContent, "second");
  fire('[data-m="tune"] b');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ["second"]);
  assert.equal(ta.value, "typing in first");
});

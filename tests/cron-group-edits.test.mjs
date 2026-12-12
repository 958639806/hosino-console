import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { parseHTML } from "linkedom";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const app = read("public/app.js"), server = read("server.mjs");
const section = (source, a, b) => {
  const start = source.indexOf(a), end = source.indexOf(b, start);
  assert.ok(start >= 0 && end > start, a);
  return source.slice(start, end);
};
const editCode = section(app, "function cronEdit(j)", "function costSection(");
const apiSource = read("public/api.js").replace(/^export /gm, "");
function client(post) {
  return vm.runInNewContext(apiSource + "\napi", {
    async fetch(path, opts) {
      const data = await post(path, JSON.parse(opts.body));
      return { ok: true, status: 200, json: async () => data };
    },
  });
}
function editor(job, onWrite) {
  const writes = [], notices = [];
  let form;
  const api = client(async (path, body) => {
    writes.push({ path, body });
    await onWrite?.();
    return { ok: true };
  });
  vm.runInNewContext(editCode + "\ncronEdit(job)", {
    job, api, esc: x => String(x ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;"),
    act: fn => fn(), route() {}, toast: s => notices.push(s),
    sheet(html, mount) {
      const { document } = parseHTML("<html><body>" + html + "</body></html>");
      form = document.querySelector("#ce");
      mount(document.body, () => {});
    },
  });
  return {
    writes, notices, form, input: field => form.querySelector('[name="' + field + '"]'),
    submit: () => form.onsubmit({ preventDefault() {}, target: form }),
  };
}

const once = { kind: "at", at: "2026-12-27T05:30:00Z" };
const interval = { kind: "every", everyMs: 90000, anchorMs: 1794900000000 };
const weekly = { kind: "cron", expr: "0 8 * * 5", tz: "Asia/Singapore", staggerMs: 30000 };
const task = { kind: "agentTurn", message: "  keep\nthese spaces  ", model: "demo/fixture", timeoutSeconds: 60 };
const system = { kind: "systemEvent", text: "meeting time" };
const job = (schedule, payload = task) => ({ id: "slot", name: "original", schedule, payload });

test("renaming does not re-encode a schedule or rewrite payload, including one-off and unsupported jobs", async () => {
  for (const [schedule, payload] of [[once, system], [interval, task], [weekly, task], [{ kind: "event" }, { kind: "other" }], [undefined, undefined]]) {
    const ui = editor(job(schedule, payload));
    ui.input("name").value = "new name";
    await ui.submit();
    assert.deepEqual(ui.writes, [{ path: "/api/cron/update", body: { id: "slot", patch: { name: "new name" } } }]);
  }
  const unsupported = editor(job(once, { kind: "script" }));
  assert.equal(unsupported.input("msg"), null);
  assert.equal(unsupported.input("expr"), null);
  assert.match(unsupported.form.textContent, /只读/);
  assert.equal(editor(job(once, { kind: "systemEvent", text: "••••••（已隐藏）" })).input("msg"), null);
});

test("cron updates retain the schedule metadata and original payload kind without replaying other fields", async () => {
  const ui = editor(job(interval, system));
  assert.equal(ui.input("interval").value, "90");
  assert.equal(ui.input("expr").disabled, true);
  assert.equal(ui.input("msg").value, system.text);
  ui.input("interval").value = "90.125";
  ui.input("msg").value = "next meeting";
  await ui.submit();
  assert.deepEqual(ui.writes[0].body.patch, {
    schedule: { ...interval, everyMs: 90125 }, payload: { kind: "systemEvent", text: "next meeting" },
  });
  const weeklyUI = editor(job(weekly));
  weeklyUI.input("expr").value = "30 7 * * 5";
  await weeklyUI.submit();
  assert.deepEqual(weeklyUI.writes[0].body.patch, { schedule: { ...weekly, expr: "30 7 * * 5" } });
  const agentUI = editor(job(once));
  agentUI.input("msg").value = "updated";
  await agentUI.submit();
  assert.deepEqual(agentUI.writes[0].body.patch, { payload: { kind: "agentTurn", message: "updated" } });
});

test("unchanged jobs make no writes, and creating a new job submits once with the original defaults", async () => {
  const unchanged = editor(job(interval));
  await unchanged.submit();
  assert.deepEqual(unchanged.writes, []);
  const gate = Promise.withResolvers();
  const create = editor(null, () => gate.promise);
  create.input("name").value = "daily";
  create.input("msg").value = "do work";
  const pending = create.submit();
  await create.submit();
  gate.resolve();
  await pending;
  assert.deepEqual(create.writes, [{ path: "/api/cron/add", body: {
    name: "daily", schedule: { kind: "cron", expr: "0 9 * * *", tz: "Asia/Shanghai" },
    payload: { kind: "agentTurn", message: "do work" }, sessionTarget: "isolated",
    wakeMode: "now", enabled: true, delivery: { mode: "none" },
  } }]);
});

const a = "g_00000001", b = "g_00000002", c = "g_00000003";
function groupsHarness() {
  const writes = [];
  let state = { groups: [
    { id: a, name: "A", sessionKeys: ["one", "two"], order: 1 },
    { id: b, name: "B", sessionKeys: ["three"], order: 2 },
    { id: c, name: "C", sessionKeys: [], order: 3 },
  ] };
  const source = section(server, '  "POST /api/groups/set":', '  "POST /api/groups/delete":');
  const routes = vm.runInNewContext("({" + source + "})", {
    groups: { load: () => state, save: v => { state = structuredClone(v); } },
    strLen: value => [...value].length,
    W: (_name, _target, fn) => fn, httpErr: (http, text) => Object.assign(new Error(text), { http }),
  });
  const post = async (path, body) => {
    writes.push({ path, body });
    return routes["POST " + path](body);
  };
  const api = client(post);
  const newTab = () => vm.runInNewContext(
    section(app, "async function groupEdit(", "function promptSheet(") + "\n({GROUPS,groupEdit,moveToGroup})", {
      api, GROUPS: structuredClone(state.groups), promptSheet: async () => "Renamed", act: fn => fn(),
      toast() {}, loadGroups: async () => {},
    },
  );
  return { newTab, api, writes, post, group: id => state.groups.find(g => g.id === id) };
}

test("an old tab can rename a group or move a different member without undoing a newer move", async () => {
  const h = groupsHarness(), first = h.newTab(), stale = h.newTab();
  await first.moveToGroup("two", b);
  await stale.groupEdit(stale.GROUPS[0]);
  await stale.moveToGroup("one", b);
  assert.deepEqual(h.writes, [
    { path: "/api/groups/move", body: { key: "two", fromGroupId: a, groupId: b } },
    { path: "/api/groups/rename", body: { id: a, name: "Renamed" } },
    { path: "/api/groups/move", body: { key: "one", fromGroupId: a, groupId: b } },
  ]);
  assert.equal(h.group(a).name, "Renamed");
  assert.equal(h.group(a).order, 1);
  assert.deepEqual(h.group(a).sessionKeys, []);
  assert.deepEqual(h.group(b).sessionKeys, ["three", "two", "one"]);
  await h.newTab().moveToGroup("two", null);
  assert.deepEqual(h.group(b).sessionKeys, ["three", "one"]);
  await h.newTab().moveToGroup("two", c);
  assert.deepEqual(h.group(c).sessionKeys, ["two"]);
});

test("a stale move conflicts, a retry is idempotent and bad input never partially removes a member", async () => {
  const h = groupsHarness();
  const move = body => h.post("/api/groups/move", body);
  const target = { key: "two", fromGroupId: a, groupId: b };
  await move(target);
  await move(target);
  await assert.rejects(move({ ...target, groupId: c }), { http: 409 });
  await assert.rejects(move({ ...target, groupId: null }), { http: 409 });
  await assert.rejects(move({ ...target, groupId: "g_00000004" }), { http: 404 });
  await assert.rejects(move({ key: "two", fromGroupId: b }), { http: 400 });
  await assert.rejects(h.post("/api/groups/rename", { id: a, name: " " }), { http: 400 });
  await assert.rejects(h.post("/api/groups/rename", { id: a, name: "a".repeat(41) }), { http: 400 });
  h.group(c).sessionKeys = Array.from({ length: 500 }, (_, i) => "item" + i);
  await assert.rejects(move({ ...target, fromGroupId: b, groupId: c }), { http: 400 });
  assert.deepEqual(h.group(b).sessionKeys, ["three", "two"]);
  assert.deepEqual(h.group(a).sessionKeys, ["one"]);
  await h.api.groupSet({ id: a, name: "Legacy", sessionKeys: ["two", "one"] });
  assert.deepEqual(h.group(a).sessionKeys, ["two", "one"]);
  assert.deepEqual(h.group(b).sessionKeys, ["three"]);
});

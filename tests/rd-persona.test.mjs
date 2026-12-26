import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseHTML } from "linkedom";
import { defaults, createConversationLab } from "../conversation-lab.mjs";
import { summarizePersona, personaHeader, personaBoard } from "../public/rd/life.js";

const a = "ab".repeat(16), b = "cd".repeat(16);
const key = id => "group:" + id;
const group = id => ({ id: id.toUpperCase(), name: "示例群", blocked: false, blockedFeatures: [] });
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  const general = { consumers: true, c2cConsumers: true, params: {
    enabled: true, applyToPrivate: { enabled: true }, c2c: { enabled: false },
    c2cFollowup: { enabled: true }, c2cProactive: { enabled: true }, perGroup: {}
  } };
  const lab = {
    revision: 1,
    settings: { ...defaults(), enabled: true, private: true, groups: [] },
    groups: [group(a), group(b)],
    status: { installed: true, humanlike: true, privateEnabled: true, privateBlocked: false, privateBlockedFeatures: [], privateOptOut: false }
  };
  const fun = { params: { enabled: true } };
  return { general, lab, fun, summary: () => summarizePersona(general, lab, fun) };
}

test("lab availability is separate from general chat rules, companionship and per-group selection", () => {
  const { general, lab, summary } = fixture();
  const initial = summary();
  assert.equal(initial.basicWord, "已开");
  assert.match(initial.companionWord, /暂停.*2/);
  assert.equal(initial.labWord, "14 项可用");
  assert.deepEqual(initial.onFlags.map(s => [s.basicOn, s.labWord]), [[true, "未加入"], [true, "未加入"]]);
  lab.settings.groups = [a.toUpperCase()];
  assert.equal(summary().groupStatus(key(a)).labWord, "15 项可用");
  assert.equal(summary().enabled, 16);
  lab.groups[0].blockedFeatures = ["recall", "story"];
  lab.settings.features.selective.probability = 0;
  assert.equal(summary().groupStatus(a).labWord, "12 项可用");
  general.params.perGroup[key(a)] = { enabled: false };
  assert.equal(summary().groupStatus(a).labWord, "已加入 · 本群已关");
  assert.equal(summary().groupStatus(a).basicOn, false);
  assert.equal(summary().scope.groupCount, 0);
  assert.equal(summary().enabled, 14);
  general.params.perGroup = { "private:owner": { enabled: false } };
  assert.equal(summary().basic, true);
  assert.equal(summary().scope.dm.length, 0);
});

test("missing snapshots, probability zero and opt-outs are not treated as operational", () => {
  const { general, lab, fun, summary } = fixture();
  assert.equal(summarizePersona(general, null, fun).groupStatus(a).labOn, null);
  lab.settings.groups = [a];
  lab.groups = [];
  assert.equal(summary().groupStatus(a).labOn, null);
  assert.equal(summary().enabled, undefined);
  lab.groups = [group(a)];
  lab.status.privateOptOut = true;
  assert.match(summary().labWord, /退出/);
  lab.status.privateOptOut = null;
  assert.match(summary().labWord, /未确认/);
  for (const item of Object.values(lab.settings.features)) item.probability = 0;
  assert.equal(summary().groupStatus(a).labOn, false);
  assert.equal(summary().enabled, 0);
  lab.settings.features.style.probability = 101;
  assert.equal(summary().groupStatus(a).labOn, null);
  assert.equal(summarizePersona(null, null, null).known, 0);
});

test("the group counts reflect the persisted lab revision after reconstructing the service", t => {
  const dir = mkdtempSync(join(tmpdir(), "hosino-rd-scope-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { general, fun } = fixture();
  const open = () => createConversationLab({
    dir, humanlike: () => general.params, installed: () => true,
    groups: () => [{ id: a, name: "示例甲" }, { id: b, name: "示例乙" }]
  });
  const service = open(), first = service.view();
  const settings = { ...first.settings, enabled: true, private: false, groups: [a, a.toUpperCase(), b] };
  settings.features.style.probability = 0;
  const input = { revision: first.revision, confirm: true, settings };
  const saved = service.save(input);
  assert.equal(saved.revision, first.revision + 1);
  assert.equal(saved.settings.groups.length, 2);
  assert.throws(() => service.save(input), e => e.http === 409);
  general.params.perGroup[key(a)] = { enabled: true, followup: false, mood: false };
  general.params.perGroup[key(b)] = { enabled: false };
  const reloaded = open().view(), status = summarizePersona(general, reloaded, fun);
  assert.equal(reloaded.settings.features.style.probability, 0);
  assert.equal(status.groupStatus(a).labWord, "11 项可用");
  assert.equal(status.groupStatus(b).labWord, "已加入 · 本群已关");
  assert.equal(status.scope.groupCount, 1);
  const removal = open().save({ revision: reloaded.revision, confirm: true, settings: { ...reloaded.settings, groups: [] } });
  assert.equal(summarizePersona(general, removal, fun).groupStatus(a).labWord, "未加入");
  assert.equal(removal.settings.enabled, true);
});

test("persona board links keep the private scopes separate and refresh without writing or losing expanded groups", async () => {
  const { general, lab, fun } = fixture();
  lab.groups[0].name = "<img>";
  const { document } = parseHTML(`<html><body><main>${personaHeader()}</main></body></html>`);
  const root = document.querySelector("main"), reads = [];
  const api = { hlGet: async () => general, funParams: async () => fun };
  personaBoard(root, { api, read: async (...args) => { reads.push(args); return structuredClone(lab); } });
  await tick();
  assert.deepEqual(Array.from(root.querySelectorAll(".xy-private-links a"), node => node.getAttribute("href")),
    ["#/persona#humanlike/private", "#/persona#humanlike/c2c", "#/persona#conversation-lab"]);
  assert.match(root.querySelector(".xy-scope").textContent, /实验室未选群/);
  assert.match(root.querySelector(".xy-private-links").textContent, /暂停.*2 项/);
  assert.equal(root.querySelector("img"), null);
  root.querySelector("details").open = true;
  lab.settings.groups = [a.toUpperCase()];
  lab.revision++;
  await root.querySelector(".xy-persona")._reloadState();
  assert.deepEqual(reads, Array(2).fill(["GET", "/api/fun/conversation-lab"]));
  assert.equal(root.querySelector("details").hasAttribute("open"), true);
  assert.match(root.querySelector('.xy-group-row [data-col="实验室"]').textContent, /15 项可用/);
});

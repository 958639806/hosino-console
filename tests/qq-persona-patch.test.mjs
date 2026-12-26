import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { upgrade, runtimeFile, gameFile } from "../patches/qq-conversation-2026.12.3/upgrade.mjs";
import { build } from "../patches/qq-conversation-2026.12.3/prepare.mjs";
import { planRps } from "../conversation-rps.mjs";

const base = fileURLToPath(new URL("../patches/openclaw/plugins/qq-group-followup-gate/", import.meta.url));
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const hour = 3600_000;
const noon = Date.UTC(2025, 1, 4, 4);
const sessionKey = "agent:main:qqbot:group:" + "a".repeat(32);
const files = ["fun-context.mjs", "private-companion.mjs"];
test("the published patch inventory matches its LF-normalized sources", () => {
  const root = fileURLToPath(new URL("../patches/qq-conversation-2026.12.3/", import.meta.url));
  const list = fs.readFileSync(path.join(root,"SHA256SUMS"),"utf8").trim().split(/\r?\n/);
  const names = list.map(row => row.slice(66));
  assert.deepEqual(names, fs.readdirSync(root).filter(n => n !== "SHA256SUMS").sort());
  for (const row of list) {
    assert.match(row, /^[a-f0-9]{64}  [A-Za-z0-9.-]+$/);
    const body = fs.readFileSync(path.join(root, row.slice(66)), "utf8").replaceAll("\r\n", "\n");
    assert.equal(digest(body), row.slice(0,64), row.slice(66));
  }
});
function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hosino-qq-patch-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return dir;
}
function writer(dir) {
  return (value, name = "humanlike.json") => {
    const temp = path.join(dir, "next.json");
    fs.writeFileSync(temp, JSON.stringify(value));
    fs.renameSync(temp, path.join(dir, name));
  };
}
async function prepared(t) {
  const dir = scratch(t);
  const target = path.join(dir, "output");
  upgrade("--legacy-templates", base, target);
  const load = name => import(pathToFileURL(path.join(target, "gate", name)));
  return {dir, save:writer(dir), ...await load(files[0]), ...await load(files[1])};
}
const human = () => ({
  enabled:true, c2c:{enabled:true},
  c2cProactive:{enabled:true, quietThresholdMin:60, minIntervalMin:60, dailyCap:2, quietHoursStart:1, quietHoursEnd:6},
  c2cFollowup:{enabled:true},
  proactive:{mode:"heartbeat", heartbeatIntervalMin:10, quietThresholdMin:60, minIntervalMin:60,
    quietHoursStart:1, quietHoursEnd:6, perGroupDailyCap:2, triggerProbability:1}
});

test("public persona templates can be patched offline and are never modified", t => {
  const dir = scratch(t), target = path.join(dir, "output");
  const read = k => fs.readFileSync(path.join(base, k));
  const before = files.map(k => digest(read(k)));
  const published = upgrade("--legacy-templates", base, target);
  const {bases,digests} = JSON.parse(fs.readFileSync(path.join(target,"manifest.json")));
  assert.deepEqual(published, digests);
  assert.deepEqual(files.map(k => bases[k]), before);
  assert.deepEqual(files.map(k => digest(read(k))), before);
  assert.equal(Object.keys(digests).length, 2);
  for (const file of files) {
    const content = fs.readFileSync(path.join(target, "gate", file), "utf8");
    assert.equal(digest(content), digests["gate/" + file]);
    assert.ok(content.includes("__HS_OWNER_OPENID__"));
  }
  assert.throws(() => upgrade("--legacy-templates", base, target), {code:"EEXIST"});
  assert.throws(() => upgrade("--installed", base, target), /Unexpected digest/);
  assert.throws(() => build(base, target), /Baseline changed/);
});
test("template checks handle checkout line endings and reject unsupported input before any output", t => {
  const dir = scratch(t);
  for (const file of files) fs.writeFileSync(path.join(dir, file), fs.readFileSync(path.join(base,file),"utf8").replace(/\r?\n/g,"\r\n"));
  const out = path.join(dir, "first");
  assert.equal(Object.keys(upgrade("--legacy-templates", dir, out)).length, 2);
  fs.appendFileSync(path.join(dir,files[1]), "\n// local changes\n");
  const other = path.join(dir, "unexpected");
  assert.throws(() => upgrade("--legacy-templates", dir, other), /Unexpected digest/);
  assert.throws(() => upgrade("--no-check", dir, other), /Choose/);
  assert.equal(fs.existsSync(other), false);
});
for (const key of ["triggerProbability","perGroupDailyCap","control"]) {
  test("group heartbeat rechecks the latest " + key + " before consuming a queued prompt", async t => {
    const {dir, save, createFunContext} = await prepared(t);
    const settings = human();
    save(settings);
    let clock = noon - 3 * hour, observed = [];
    const api = {runtime:{system:{runHeartbeatOnce:async ({sessionKey:sk})=>{
      if (key !== "control") settings.proactive[key] = 0;
      save(settings);
      observed.push(Boolean(fun.heartbeatHint(sk)));
      settings.proactive[key === "control" ? "triggerProbability" : key] = 1;
      save(settings);
      observed.push(Boolean(fun.heartbeatHint(sk)));
    }}}};
    const fun = createFunContext({dir, lexiconDir:dir, api, now:()=>clock, rnd:()=>0.1, refundGraceMs:0});
    t.after(() => fun.stop());
    fun.onDispatch({sessionKey, senderId:"b".repeat(32), content:"明天见"}, {sessionKey});
    clock = noon;
    await fun.tick();
    assert.deepEqual(observed, [key === "control", false]);
  });
}
for (const key of ["dailyCap", "parent", "control"]) {
  test("private heartbeat respects current " + key + " and never revives a stale prompt", async t => {
    const {dir, save, createPrivateCompanion} = await prepared(t);
    const settings = human();
    save(settings);
    save({lastUser:{at:noon - 3 * hour}},"c2c-state.json");
    const observed = [];
    const api = {runtime:{system:{runHeartbeatOnce:async ({sessionKey:sk}) => {
      if (key === "parent") settings.c2c.enabled = false;
      if (key === "dailyCap") settings.c2cProactive.dailyCap = 0;
      save(settings);
      observed.push(Boolean(pc.heartbeatHint(sk)));
      save(human());
      observed.push(Boolean(pc.heartbeatHint(sk)));
    }}}};
    const pc = createPrivateCompanion({dir, api, now:()=>noon});
    t.after(() => pc.stop());
    await pc.tick();
    assert.deepEqual(observed, [key === "control", false]);
  });
}
test("private companion preserves valid limits and distinguishes partial opt-outs", async t => {
  const {pcConfig,OWNER} = await prepared(t);
  const h = human();
  h.c2cClosing = {enabled:true,windowMin:1};
  h.c2cProactive.quietThresholdMin = 4320;
  h.c2cProactive.minIntervalMin = 4320;
  h.optOut = {[OWNER.toLowerCase()]:["proactive"]};
  const config = pcConfig(h);
  assert.equal(config.on("c2cProactive"),false);
  assert.equal(config.on("c2cFollowup"),true);
  assert.equal(pcConfig(h,["hl:followup"]).on("c2cFollowup"),false);
  assert.equal(pcConfig(h,["hl:all"]).on("c2cClosing"),false);
  assert.equal(config.c2cProactive.minIntervalMin,4320);
  assert.equal(config.c2cProactive.quietThresholdMin,4320);
  assert.equal(config.c2cClosing.windowMin,1);
});
test("the packaged runtime and game are paired, and only opening a match consumes admission", () => {
  assert.ok(runtimeFile().includes('from "./conversation-lab.mjs"'));
  assert.ok(gameFile().includes("admitStart"));
  let rolls = 0;
  const opts = {kind:"group",addressed:true,enabled:true,now:noon,random:()=>0.1,admitStart:()=>++rolls===1};
  const first = planRps({...opts, text:"星野，猜拳，我出石头"});
  assert.equal(rolls,1);
  assert.ok(first.state.match);
  const next = planRps({...opts, state:first.state, now:noon+1000,text:"我出剪刀"});
  assert.equal(rolls,1);
  assert.ok(next.hints.length);
});

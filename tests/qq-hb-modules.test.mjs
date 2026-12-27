import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { upgrade } from "../patches/qq-conversation-2026.12.3/upgrade.mjs";
import { plan, prepare } from "../patches/qq-heartbeat-2026.12.3/modules/prepare.mjs";

const templates = fileURLToPath(new URL("../patches/openclaw/plugins/qq-group-followup-gate/", import.meta.url));
const bundle = fileURLToPath(new URL("../patches/qq-heartbeat-2026.12.3/modules/", import.meta.url));
const files = ["fun-context.mjs", "private-companion.mjs"];
const hash = data => createHash("sha256").update(data).digest("hex");
const read = (dir, name) => fs.readFileSync(path.join(dir, name), "utf8");
const noon = Date.UTC(2026, 0, 3, 4), hour = 3600_000, today = "2026-01-03";
const group = "group:" + "a".repeat(32), other = "group:" + "b".repeat(32);
const key = g => "agent:main:qqbot:" + g;
const owner = "C".repeat(32);

function fixture(t) {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, "qq-hb-mods-"));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), parent);
    fs.rmSync(root, {recursive:true, force:true});
  });
  const prior = path.join(root, "prior");
  upgrade("--legacy-templates", templates, prior);
  return { root, input: path.join(prior, "gate"), output: path.join(root, "candidate") };
}

test("heartbeat module inventory matches LF-normalized offline inputs", () => {
  const rows = read(bundle, "SHA256SUMS").trim().split(/\r?\n/);
  assert.deepEqual(rows.map(row => row.slice(66)), fs.readdirSync(bundle).filter(f => f !== "SHA256SUMS").sort());
  for (const row of rows) {
    assert.match(row, /^[a-f0-9]{64}  [a-zA-Z0-9.-]+$/);
    assert.equal(hash(read(bundle,row.slice(66)).replaceAll("\r\n","\n")), row.slice(0,64));
  }
});

test("offline generator preserves template identities and records raw input and output hashes", t => {
  const {input, output} = fixture(t);
  for (const name of files) fs.writeFileSync(path.join(input,name),read(input,name).replaceAll("\n","\r\n"));
  const before = files.map(name => hash(read(input,name)));
  const manifest = prepare(input,output);
  assert.equal(manifest.profile,"templates");
  assert.deepEqual(manifest, JSON.parse(read(output,"manifest.json")));
  assert.deepEqual(fs.readdirSync(output).sort(), [...files, "manifest.json"].sort());
  assert.deepEqual(files.map(name => manifest.bases[name]),before);
  assert.deepEqual(files.map(name => hash(read(input,name))),before);
  for (const name of files) {
    const source = read(input,name), candidate = read(output,name);
    assert.equal(hash(candidate),manifest.digests[name]);
    assert.match(candidate,/__HS_OWNER_OPENID__/);
    assert.doesNotMatch(candidate,/runHeartbeatOnce|__LOCAL_PROMPT__|\r/);
    const oldPrompt = /line: (\x60[^\x60]+\x60) \}\)?;$/m.exec(source)?.[1];
    assert.ok(oldPrompt && candidate.split(oldPrompt).length === 2);
  }
  assert.throws(() => prepare(input,output),{code:"EEXIST"});
});

test("planning computes both outputs and their manifest without writing candidates", t => {
  const {root,input,output} = fixture(t);
  const before = fs.readdirSync(root);
  const {targets,manifest} = plan(input);
  assert.deepEqual(fs.readdirSync(root),before);
  assert.deepEqual(fs.readdirSync(input).sort(),files);
  assert.deepEqual(prepare(input,output),manifest);
  for (const name of files) assert.equal(read(output,name),targets[name]);
});

test("the generator refuses in-place, nested, modified, unupgraded and already patched pairs", t => {
  const {root,input,output} = fixture(t);
  assert.throws(() => prepare(input,input),/outside/);
  assert.throws(() => prepare(input,path.join(input,"nested")),/outside/);
  assert.throws(() => prepare(templates,output),/matching/);
  assert.equal(fs.existsSync(output),false);
  prepare(input,output);
  const bad = path.join(root,"bad");
  assert.throws(() => prepare(output,bad), /matching/);
  fs.copyFileSync(path.join(output,files[1]),path.join(input,files[1]));
  assert.throws(() => prepare(input,bad), /matching/);
  fs.appendFileSync(path.join(input,files[0]),"\n// edited\n");
  assert.throws(() => prepare(input,bad), /matching/);
  assert.equal(fs.existsSync(bad),false);
});

test("output cannot point into the input through a linked parent", t => {
  const {root,input} = fixture(t);
  const linked = path.join(root,"alias");
  fs.symlinkSync(input,linked,process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => prepare(input,path.join(linked,"nested")),/outside/);
  assert.throws(() => prepare(linked,path.join(root,"new")),/input directory/);
  assert.equal(fs.existsSync(path.join(input,"nested")),false);
});

async function setup(t) {
  const {root,input,output} = fixture(t);
  prepare(input,output);
  const { createFunContext } = await import(pathToFileURL(path.join(output,files[0])));
  // Use a synthetic identity in a separate test fixture so the ordinary receipt path is exercised.
  const mock = path.join(root,"mock-private.mjs");
  fs.writeFileSync(mock,read(output,files[1]).replaceAll("__HS_OWNER_OPENID__",owner));
  const { createPrivateCompanion } = await import(pathToFileURL(mock));
  const logs = [], runs = [];
  const env = {time:noon, scope:true, valid:true, scene:"normal", available:true};
  const settings = {
    enabled:true, c2c:{enabled:true},
    proactive:{mode:"heartbeat",triggerProbability:1,heartbeatIntervalMin:10,quietThresholdMin:60},
    c2cProactive:{enabled:true,checkEveryMin:10,quietThresholdMin:60},
  };
  const save = (value=settings, name="humanlike.json") => {
    const tmp = path.join(root,"next.json");
    fs.writeFileSync(tmp,JSON.stringify(value));
    fs.renameSync(tmp,path.join(root,name));
  };
  const state = name => JSON.parse(read(root,name));
  const room = () => ({morning:{},lastMsgAt:noon-4*hour});
  save();
  save({groups:{[group]:room(),[other]:room()}},"gate-state.json");
  save({lastUser:{at:noon-4*hour}},"c2c-state.json");
  const runner = {
    inScope: sk => env.scope && sk === key(group),
    available: () => env.available,
    run: async event => {
      runs.push({target:event.target,sk:event.sk,timeoutMs:event.timeoutMs});
      return env.run?.(event) ?? {reason:"silent",sent:false,executed:true,hinted:true};
    },
  };
  const api = {};
  const opts = {dir:root, lexiconDir:root, api, now:()=>env.time, rnd:()=>0.1, proactive111:runner,
    log:entry=>logs.push(entry), supportedGroups111:()=>[other,group,group],
    inspectGroupScenes111:()=>({valid:env.valid,exists:false,updatedAt:0}), readGroupScene111:()=>env.scene};
  return {root, env, runner, settings, save, logs, runs, api,
    fun:createFunContext(opts), pc:createPrivateCompanion(opts),
    groupState:()=>state("gate-state.json"), privateState:()=>state("c2c-state.json")};
}

test("only supported rooms are checked and a missing runtime preserves the previous check time", async t => {
  const {env,fun,runs,logs,groupState,save} = await setup(t);
  const initial = groupState();
  initial.groups[group].hbCheckAt = noon - hour;
  save(initial,"gate-state.json");
  env.available = false;
  await fun.tick();
  const state = groupState();
  assert.deepEqual(state.scenes.supportedGroups,[group]);
  assert.equal(state.groups[other].hbStatus,undefined);
  assert.equal(state.groups[group].hbStatus.reason,"runtime_unavailable");
  assert.equal(state.groups[group].hbCheckAt,noon-hour);
  assert.equal(logs.length,0);
  assert.equal(runs.length,0);
  env.available = true;
  env.valid = false;
  await fun.tick();
  assert.equal(groupState().groups[group].hbStatus.reason,"scene_mention");
  assert.equal(runs.length,0);
});

test("group checks use live switches, scene, quota, probability and admission before sending", async t => {
  const {env,settings,save,fun,groupState} = await setup(t);
  const decisions = [];
  env.run = ({check,sk}) => {
    decisions.push(check(),fun.heartbeatHint(sk));
    settings.perGroup = {[group]:{proactive:false}}; save(); decisions.push(check());
    settings.perGroup = {}; settings.proactive.triggerProbability = 0; save(); decisions.push(check());
    settings.proactive.triggerProbability = 1; settings.proactive.perGroupDailyCap = 0; save(); decisions.push(check());
    settings.proactive.perGroupDailyCap = 1; save();
    env.scene = "mention"; decisions.push(check());
    env.scene = "friends"; decisions.push(check());
    env.scope = false; decisions.push(check());
    return {reason:"config_changed",sent:false};
  };
  await fun.tick();
  assert.deepEqual(decisions,["","","group_disabled","probability_zero","daily_cap","scene_mention","","config_changed"]);
  assert.equal(groupState().groups[group+":proactive"],undefined);
});

test("failure before platform submission differs from silence and does not consume quota", async t => {
  const {env,fun,logs,groupState,runs} = await setup(t);
  env.run = () => ({reason:"failed",executed:true,hinted:true,platformAttempted:false,sent:false});
  await fun.tick();
  let state = groupState();
  assert.equal(state.groups[group].hbStatus.platformAttempted,false);
  assert.equal(state.groups[group].hbStatus.sent,false);
  assert.equal(state.groups[group].hbStatus.reason,"failed");
  env.time += hour;
  delete env.run;
  await fun.tick();
  state = groupState();
  assert.equal(runs.length,2);
  assert.equal(state.groups[group].hbStatus.reason,"silent");
  assert.equal(state.groups[group+":proactive"],undefined);
  assert.deepEqual(logs,["failed","silent"].map((reason,i)=>
    "fun proactive result="+reason+" executed=yes hinted=yes sent=no check="+(i+1).toString(16).padStart(12,"0")));
});

test("only the correlated group delivery consumes a single daily allowance", async t => {
  const {env,fun,groupState,runs} = await setup(t);
  env.run = ({observe}) => {
    const delivered = {reason:"delivered",executed:true,hinted:true,platformAttempted:true,sent:true};
    observe(delivered);
    observe(delivered);
    return {reason:"failed",sent:false};
  };
  await Promise.all([fun.tick(),fun.tick()]);
  const state = groupState();
  assert.deepEqual(runs,[{sk:key(group),target:"qqbot:group:"+group.slice(6).toUpperCase(),timeoutMs:60000}]);
  assert.equal(state.groups[group].hbStatus.reason,"delivered");
  assert.equal(state.groups[group].hbStatus.sent,true);
  assert.deepEqual(state.groups[group+":proactive"],{day:today,n:1});
});

test("an ambiguous group attempt survives restart without billing or automatic same-day retry", async t => {
  const {fun,groupState,save,runs} = await setup(t);
  const state = groupState();
  state.groups[group].hbStatus = {version:1,reason:"pending",checkedAt:noon-hour,sent:null,platformAttempted:true};
  save(state,"gate-state.json");
  await fun.tick();
  const current = groupState();
  assert.equal(current.groups[group].hbStatus.reason,"unconfirmed");
  assert.equal(current.groups[group].hbStatus.sent,null);
  assert.equal(current.groups[group+":proactive"],undefined);
  assert.equal(runs.length,0);
});

test("morning waits for both start hours and checks the scene again after loading the adapter", async t => {
  const {settings,save,env,fun,api,groupState} = await setup(t);
  settings.proactive.mode = "off";
  settings.morning = {enabled:true,mode:"heartbeat",heartbeatHour:7,windowStartHour:9,windowEndHour:11,habitMinDays:0};
  save();
  let loads = 0, sends = 0;
  api.runtime = {config:{current:()=>({})},channel:{outbound:{loadAdapter:async()=>{
    loads++;
    env.scene = "mention";
    return {sendText:async()=>{sends++;}};
  }}}};
  env.time = noon - 4*hour;
  await fun.tick();
  assert.equal(loads,0);
  env.time += hour;
  await fun.tick();
  assert.equal(loads,1);
  assert.equal(sends,0);
  assert.equal(groupState().groups[group+":morning"],undefined);
});

test("paused private scheduling leaves previous state untouched", async t => {
  const {pc,settings,save,runs,root} = await setup(t);
  settings.c2cProactive.enabled = false; save();
  const before = read(root,"c2c-state.json");
  await pc.tick();
  assert.equal(read(root,"c2c-state.json"),before);
  assert.equal(runs.length,0);
});

test("private scheduling rechecks parent switches and live quota and ignores ordinary receipts", async t => {
  const {env,pc,settings,save,privateState} = await setup(t);
  const decisions = [];
  env.run = ({check,sk}) => {
    decisions.push(check(),pc.heartbeatHint(sk));
    settings.c2cProactive.dailyCap = 0; save(); decisions.push(check());
    settings.c2c.enabled = false; save(); decisions.push(check());
    settings.c2c.enabled = true; save();
    pc.onSent({to:"qqbot:c2c:"+owner,content:"ok",success:true});
    return {reason:"daily_cap",sent:false};
  };
  await pc.tick();
  const state = privateState();
  assert.deepEqual(decisions,["","","daily_cap","off"]);
  assert.equal(state.lastBot.at,noon);
  assert.equal(state.pro.hbStatus.reason,"daily_cap");
  assert.deepEqual(state.pro.days,{});
});

test("correlated private receipt takes precedence over a conflicting terminal result", async t => {
  const {env,pc,privateState,runs} = await setup(t);
  env.run = ({observe}) => {
    observe({platformAttempted:true,sent:null});
    observe({reason:"delivered",sent:true});
    return {reason:"failed",sent:false,attempted:true};
  };
  await Promise.all([pc.tick(),pc.tick()]);
  assert.deepEqual(runs,[{sk:"agent:main:main",target:"qqbot:c2c:"+owner,timeoutMs:90000}]);
  const {pro} = privateState();
  assert.equal(pro.hbStatus.reason,"delivered");
  assert.equal(pro.hbPendingDay,undefined);
  assert.equal(pro.unanswered,1);
  assert.deepEqual(pro.days,{[today]:1});
});

test("private submission with no confirmation blocks same-day retries without charging success", async t => {
  const {pc,env,privateState,runs} = await setup(t);
  env.run = ({observe}) => {
    observe({platformAttempted:true,sent:null});
    return {reason:"unconfirmed",sent:null,attempted:true};
  };
  await pc.tick();
  env.time += hour;
  await pc.tick();
  const {pro} = privateState();
  assert.equal(pro.hbStatus.reason,"unconfirmed");
  assert.equal(pro.hbStatus.sent,null);
  assert.deepEqual(pro.days,{});
  assert.equal(runs.length,1);
});

async function withController(t) {
  const kit = await setup(t);
  const {root, api, runner} = kit;
  const module = path.join(root,"test-controller.mjs");
  const body = read(path.join(bundle,"..","gate"),"controller.inc");
  fs.writeFileSync(module,body+"\nexport {createProactive111};\n");
  const { createProactive111 } = await import(pathToFileURL(module));
  const room = group.slice(6);
  const config = {
    plugins:{entries:{
      "qq-group-followup-gate":{enabled:true},
      "qq-group-owner-guard":{enabled:true,config:{unifiedTools:{enabled:true,groups:[room]}}},
    }},
    channels:{qqbot:{
      enabled:true, dmPolicy:"allowlist", allowFrom:[owner], groupPolicy:"open", groups:{[room]:{}},
    }},
  };
  const runtime = {prepare:undefined};
  api.runtime = {config:{current:()=>config},system:{qqProactiveEvent:runtime}};
  Object.assign(runner,createProactive111(api,owner,new Set([key(group),key(other)])));
  return {...kit,runtime,config};
}

test("the bundled controller correlates a simulated group receipt and a private pre-submission failure", async t => {
  const {runner, runtime, fun, pc, groupState, privateState} = await withController(t);
  const evidence = [];
  runtime.prepare = ({sessionKey}) => {
    const isGroup = sessionKey === key(group);
    const eventId = "qq-proactive:"+randomUUID();
    const sessionId = randomUUID(), runId = randomUUID(), toolCallId = randomUUID();
    const target = isGroup ? "qqbot:group:"+group.slice(6).toUpperCase() : "qqbot:c2c:"+owner;
    const ctx = {sessionKey,sessionId,runId,agentId:"main",channelId:"qqbot",accountId:"default",trigger:"event",
      inputProvenance:{kind:"internal_system",sourceTool:"plugin",runId:eventId}};
    const facts = {sessionKey,sessionId,runId,toolCallId,id:eventId};
    let verify;
    return {
      eventId,sessionId,
      bind(id,fn) { if (id === runId) verify=fn; return ()=>true; },
      start() {
        const accepted = Promise.resolve({ok:true});
        const settled = new Promise((resolve,reject)=>setImmediate(()=>{
          try {
            const params = {action:"send",target,message:"ok"};
            evidence.push(Boolean(runner.hint(ctx)?.appendContext));
            evidence.push(!runner.tool({toolName:"message",toolCallId,params},ctx)?.block);
            if (isGroup) {
              evidence.push(verify("authorized",facts,params));
              evidence.push(verify("route",facts,{channel:"qqbot",accountId:"default",agentId:"main",
                sessionKey,to:target,text:params.message,direct:true}));
              const out = {to:target,content:params.message,sessionKey};
              evidence.push(!runner.sending(out,ctx)?.cancel);
              evidence.push(verify("platform",facts));
              runner.sent({...out,success:true,messageId:randomUUID()},ctx);
            }
            resolve({status:"completed",executionStarted:true,deliverySuppressionReason:"silent"});
          } catch (error) { reject(error); }
        }));
        return {accepted,settled};
      },
    };
  };
  await fun.tick();
  await pc.tick();
  assert.deepEqual(evidence,Array(8).fill(true));
  const state = groupState(), {pro} = privateState();
  assert.equal(state.groups[group].hbStatus.reason,"delivered");
  assert.equal(state.groups[group].hbStatus.platformAttempted,true);
  assert.equal(state.groups[group].hbStatus.sent,true);
  assert.equal(state.groups[group+":proactive"].n,1);
  assert.equal(state.groups[other].hbStatus,undefined);
  assert.equal(pro.hbStatus.reason,"failed");
  assert.equal(pro.hbStatus.hinted,true);
  assert.equal(pro.hbStatus.sent,false);
  assert.deepEqual(pro.days,{});
  assert.deepEqual(pro.fails,[]);
});

test("revoking an approved room while the controller awaits the runtime prevents admission", async t => {
  const {runtime,config,fun,groupState} = await withController(t);
  let prepared = 0, started = 0;
  runtime.prepare = async () => {
    prepared++;
    config.channels.qqbot.groups[group.slice(6)].enabled = false;
    return {eventId:"qq-proactive:"+randomUUID(),sessionId:randomUUID(),start(){started++;},bind(){}};
  };
  await fun.tick();
  assert.equal(prepared,1);
  assert.equal(started,0);
  const state = groupState();
  assert.equal(state.groups[group].hbStatus.reason,"config_changed");
  assert.equal(state.groups[group].hbStatus.sent,false);
  assert.equal(state.groups[group+":proactive"],undefined);
});

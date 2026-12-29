// Exercise server adapters with isolated synthetic files, without listening on a port.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createPersonaEvidence } from "../persona-evidence.mjs";
import { morningStatus } from "../persona-runtime.mjs";

const source = fs.readFileSync(new URL("../server.mjs", import.meta.url), "utf8").replaceAll("\r\n", "\n");
function section(start, end) {
  const i = source.indexOf(start);
  const j = source.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, start + " / " + end);
  return source.slice(i, j);
}

const code = [
  section("const FUN_TRASH =", "function funMergeFeat("),
  section("function funPhrases(", "function funMerge("),
  section("const HL_FEATS =", "const opinions = createOpinionService("),
  section("const personaInputs = {", "let PR_ ="),
  "const routes = {",
  section('"POST /api/fun/humanlike/set":', '"GET /api/fun/humanlike/followups":'),
  "}; return { routes, hlMerge, hlEffective, hlStored };"
].join("\n");

const group = "group:" + "a".repeat(32);
const session = "agent:main:qqbot:" + group;
const fail = (http, message) => Object.assign(Error(message), { http });
function fixture(t) {
  const parent = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(parent, "hosino-settings-"));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(dir)), parent);
    assert.match(path.basename(dir), /^hosino-settings-[\w-]+$/);
    fs.rmSync(dir, {recursive:true, force:true});
  });

  const t0 = Date.now();
  const scenes = {version:1, valid:true, exists:false, scannedAt:t0, updatedAt:0, supportedGroups:[group]};
  fs.writeFileSync(path.join(dir, "gate-state.json"), JSON.stringify({scenes}));
  const state = {
    sid: "test_session", ownerConfigured: false, quiet: false, cached: 0, beforeReply: null, forceCalls: 0,
    rows: [{key:session.toUpperCase()}, {key:session}, {key:session+":topic"}, {key:[session]},
           {key:"agent:main:qqbot:c2c:"+"b".repeat(32)}, {key:session.replace("qqbot","other")}]
  };
  const deps = {
    path, fs, createPersonaEvidence, FUN_DIR:dir, httpErr:fail,
    settingChanges: { capture: () => undefined },
    GW:"test", gwHello:{server:{pid:100}},
    readPersonaGatewayStart: async (gw,pid) => {
      assert.equal(pid,100);
      return {startedAt:t0-60000};
    },
    async call(method) {
      assert.equal(method,"sessions.list");
      state.forceCalls++;
      state.beforeReply?.();
      return {sessions:state.rows};
    },
    cached(_key,_ttl,fetch) { state.cached++; return fetch(); },
    aliasFor: () => "",
    authed: () => state.sid,
    quietGuard() { if (state.quiet) throw fail(423,"quiet"); },
    W: (_key,_target,handler,options) => async (body,req={}) => {
      assert.equal(options.confirm,true);
      if (!body.confirm) throw fail(400, "confirmation required");
      return handler(body,null,req);
    },
    hlView: s => ({params:s}),
    personaRuntime: () => ({ownerConfigured:state.ownerConfigured,viewAsync: async h => ({live:{enabled:h.enabled}})})
  };
  const boot = () => Function(...Object.keys(deps), code)(...Object.values(deps));
  const adapter = boot(), routes = adapter.routes;
  return {
    ...adapter, boot, dir, state,
    get: routes["GET /api/fun/group-scenes"],
    set: routes["POST /api/fun/group-scenes/set"],
    save: routes["POST /api/fun/humanlike/set"],
    runtime: routes["GET /api/fun/humanlike/runtime"]
  };
}

test("server accepts only live QQ group sessions and rechecks the session and quiet window before saving", async t => {
  const x=fixture(t);
  const v=await x.get();
  assert.deepEqual(v.available.map(g=>g.key),[group]);
  assert.equal(x.state.cached,1);
  const data={confirm:true,revision:v.revision,key:group,mode:"friends",night:false,quietMinutes:0};
  x.state.beforeReply=()=>{x.state.sid="changed";};
  await assert.rejects(x.set(data),{http:401});
  x.state.beforeReply=()=>{x.state.quiet=true;};
  await assert.rejects(x.set(data),{http:423});
  x.state.quiet=false;
  x.state.beforeReply=()=>{x.state.rows=[];};
  await assert.rejects(x.set(data),{http:400});
  assert.equal(fs.existsSync(path.join(x.dir,"group-scenes.json")),false);
  assert.equal(x.state.cached,1);
  assert.equal(x.state.forceCalls,4);
  x.state.beforeReply=null;
  x.state.rows=[{key:session}];
  assert.equal((await x.set(data)).applied,false);
  const saved=await x.boot().routes["GET /api/fun/group-scenes"]();
  assert.equal(saved.groups[group].mode,"friends");
  assert.equal(saved.reason,"pending");
});

test("morning window starts at the later configured time and excludes the end", t => {
  const x=fixture(t);
  for (const [windowStartHour,heartbeatHour,first] of [[8,5,8],[5,9,9],[7,7,7]]) {
    const morning={enabled:true,mode:"heartbeat",windowStartHour,heartbeatHour,windowEndHour:11,habitMinDays:0};
    const h=x.hlEffective(x.hlMerge({}, {morning}));
    const read=()=>morningStatus({h,groups:[[group,{}]],today:"2030-01-27"});
    assert.ok(read().notes[0].includes("每天 "+first+" 点至 11 点前"));
    h.morning.perGroupDailyCap=0;
    assert.equal(read().label,"已暂停");
    h.morning.perGroupDailyCap=1;
    h.morning.heartbeatHour=11;
    assert.equal(read().code,"notWorking");
  }
});

test("reject empty active intervals while allowing paused schedules and unrelated edits", t => {
  const {hlMerge}=fixture(t);
  const morning={enabled:true,mode:"heartbeat",windowStartHour:5,heartbeatHour:11,windowEndHour:11};
  assert.throws(()=>hlMerge({},{morning}),{http:400});
  const paused=hlMerge({},{morning:{...morning,perGroupDailyCap:0}});
  assert.throws(()=>hlMerge(paused,{morning:{perGroupDailyCap:1}}),{http:400});
  assert.deepEqual(hlMerge({morning},{enabled:false}).morning,morning);
  assert.throws(()=>hlMerge({morning},{morning:{windowStartHour:11}}),{http:400});
  assert.throws(()=>hlMerge({},{morning:{habitMinDays:10,habitWindowDays:7}}),{http:400});
  assert.throws(()=>hlMerge({},{morning:{constructor:1}}),{http:400});
});

test("humanlike settings persist, avoid stale writes and retain unrelated preferences",async t=>{
  const x=fixture(t);
  const morning={enabled:true,mode:"heartbeat",windowStartHour:8,windowEndHour:11,heartbeatHour:7};
  const original=x.hlEffective({});
  const saved=await x.save({confirm:true,params:{enabled:true,morning,perGroup:{[group]:{enabled:true,proactive:false}}}});
  assert.ok(saved.params.updatedAt>0);
  assert.deepEqual(x.boot().hlStored().morning,morning);
  await assert.rejects(x.save({confirm:true,expected:{morning:original.morning},params:{morning:null}}),{http:409});
  await x.save({confirm:true,params:{proactive:{mode:"heartbeat"}}});
  const {live,heartbeat}=await x.runtime();
  assert.equal(live.enabled,true);
  assert.equal(heartbeat.groups[0].enabled,false);
  assert.ok(heartbeat.settingsAt>=saved.params.updatedAt);
  assert.deepEqual(x.boot().hlStored().morning,morning);
});

test("an unconfigured private owner cannot leave a resume request for another account",async t=>{
  const x=fixture(t);
  const resume=x.routes["POST /api/fun/humanlike/c2c/resume"];
  const state=path.join(x.dir,"c2c-resume.json");
  await assert.rejects(resume({confirm:true}),{http:409});
  assert.equal(fs.existsSync(state),false);
  x.state.ownerConfigured=true;
  const response=await resume({confirm:true});
  assert.equal(response.ok,true);
  assert.deepEqual(JSON.parse(fs.readFileSync(state,"utf8")).requestedAt,response.requestedAt);
});

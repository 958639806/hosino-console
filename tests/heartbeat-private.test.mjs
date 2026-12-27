import {test} from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import {createPersonaEvidence} from "../persona-evidence.mjs";
import {makePersonaRuntime} from "../persona-runtime.mjs";
import {createConsoleLogs} from "../console-logs.mjs";

const now=Date.parse("2030-01-27T14:00:00+08:00");
const owner="d".repeat(32), key="group:"+"c".repeat(32);
const settings={
  enabled:true, proactive:{mode:"heartbeat",heartbeatIntervalMin:25},
  c2c:{enabled:true}, c2cProactive:{enabled:true,checkEveryMin:10,dailyCap:2}
};
const delivery={
  version:1,scannedAt:now,checkedAt:now-1000,available:true,
  reason:"delivered",executed:true,hinted:true,platformAttempted:true,sent:true
};

function fixture(t) {
  const tmp=fs.realpathSync(os.tmpdir());
  const dir=fs.mkdtempSync(path.join(tmp,"hosino-private-"));
  t.after(()=>{
    assert.equal(path.dirname(fs.realpathSync(dir)),tmp);
    assert.match(path.basename(dir),/^hosino-private-[\w-]+$/);
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const write=(name,value)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(value));
  const fake=path.join(dir,"qq-group-followup-gate");
  fs.mkdirSync(fake);
  fs.writeFileSync(path.join(fake,"index.js"),"// HOSINO-PRIVATE-COMPANION v1\n// HOSINO-FUN-CONTEXT v1");
  fs.writeFileSync(path.join(fake,"fun-context.mjs"),"// empty");
  fs.writeFileSync(path.join(fake,"private-companion.mjs"),"// HOSINO-PRIVATE-COMPANION v1");
  fs.writeFileSync(path.join(dir,"openclaw-2030-01-27.log"), JSON.stringify({
    time:new Date(now).toISOString(),message:"[qq-group-followup-gate] pc hint synthetic"
  })+"\n");
  return async function read({ownerId=owner,group={},direct={},extra={},h=settings,exits={},start=now-120*60000}={}) {
    const logs=createConsoleLogs({logDir:dir,minScanGapMs:0,now:()=>now});
    const runtime=makePersonaRuntime({logs,ownerId,funDir:dir,pluginsDir:dir,now:()=>now,aliasesFile:path.join(dir,"aliases.json")});
    const evidence=createPersonaEvidence({
      dir,now:()=>now,gatewayStart:async()=>({startedAt:start}),
      listGroups:async()=>[{key,name:"sample"}]
    });
    write("gate-state.json", {
      scenes:{version:1,scannedAt:now,valid:true,exists:false,updatedAt:0,supportedGroups:[key]},
      groups:{[key]:{hbStatus:{...delivery,...group}}},selfOptOut:exits
    });
    const hbStatus={...delivery,...direct};
    write("c2c-state.json",{pro:{hbStatus,lastCheck:{why:hbStatus.reason,at:hbStatus.checkedAt},...extra}});
    const base=await runtime.viewAsync(h);
    return evidence.runtime(base,h);
  };
}

test("an absent or invalid owner cannot inherit another private conversation's status",async t=>{
  const read=fixture(t);
  for(const ownerId of ["", "invalid", [owner]]) {
    const {c2c,heartbeat}=await read({ownerId,extra:{hbUnknownDay:"2030-01-27",unanswered:4}});
    assert.equal(c2c.ownerConfigured,false);
    assert.equal(c2c.optedOut,null);
    assert.equal(c2c.proactive.exitKnown,false);
    assert.equal(c2c.proactive.optedOut,null);
    assert.equal(c2c.proactive.nextCheckAt,null);
    assert.equal(c2c.features.c2cProactive.status,"pending");
    assert.equal(heartbeat.private.retryHold,false);
    assert.equal(heartbeat.private.sent,null);
    assert.equal(heartbeat.groups[0].sent,true);
  }
});

test("private opt-outs from settings and self-exclusion are read only for the configured owner",async t=>{
  const read=fixture(t);
  const excluded=await read({h:{...settings,optOut:{[owner]:["all"]}}});
  assert.equal(excluded.c2c.optedOut,true);
  assert.equal(excluded.c2c.features.c2cProactive.status,"off");
  const one=await read({exits:{[owner.toUpperCase()]:["hl:proactive"]}});
  assert.equal(one.c2c.proactive.optedOut,true);
  assert.equal(one.c2c.proactive.nextCheckAt,null);
  const other=await read({exits:{["a".repeat(32)]:["hl:all"]}});
  assert.equal(other.c2c.ownerConfigured,true);
  assert.equal(other.c2c.proactive.exitKnown,true);
  assert.equal(other.c2c.optedOut,false);
  assert.equal(other.c2c.proactive.optedOut,false);
  assert.equal(JSON.stringify(other).toLowerCase().includes(owner),false);
});

test("private delivery, group failure and distinct checking intervals remain independent",async t=>{
  const read=fixture(t);
  const failure={reason:"failed",platformAttempted:false,sent:false};
  for(const channel of ["group","direct"]) {
    const {heartbeat}=await read({[channel]:failure});
    assert.equal(heartbeat.groups[0].sent,channel!=="group");
    assert.equal(heartbeat.private.sent,channel!=="direct");
  }
  const old={checkedAt:now-20*60000};
  const {heartbeat,c2c}=await read({direct:old,group:old});
  assert.equal(heartbeat.groups[0].sent,true);
  assert.equal(heartbeat.private.sent,null);
  assert.equal(c2c.proactive.nextCheckAt,null);
});

test("pre-start private receipts, scans without checks and contradictory positives do not prove delivery",async t=>{
  const read=fixture(t);
  for(const patch of [{checkedAt:now-1500},{checkedAt:undefined},{executed:false},{platformAttempted:false},{platformAttempted:"yes"},{executed:1},
                       {reason:"failed"},{reason:"pending"},{sent:false},{sent:undefined}]) {
    const {heartbeat,c2c}=await read({direct:patch,start:now-1200});
    assert.equal(heartbeat.private.sent,null);
    assert.doesNotMatch(c2c.features.c2cProactive.detail,/平台已确认/);
  }
  const good=await read({direct:{reason:"completed",platformAttempted:undefined}});
  assert.equal(good.heartbeat.private.sent,true);
});

test("a same-day delivery hold does not become a failure or persist into the following day",async t=>{
  const read=fixture(t);
  const direct={reason:"unconfirmed",sent:null};
  const held=await read({direct,extra:{hbUnknownDay:"2030-01-27"}});
  assert.equal(held.heartbeat.private.retryHold,true);
  assert.equal(held.c2c.proactive.nextCheckAt,null);
  assert.equal(held.c2c.features.c2cProactive.text,"今天暂停");
  const expired=await read({direct,extra:{hbUnknownDay:"2030-01-26"}});
  assert.equal(expired.heartbeat.private.retryHold,false);
  assert.equal(expired.heartbeat.private.sent,null);
  assert.equal(expired.heartbeat.groups[0].sent,true);
  assert.equal(expired.c2c.proactive.circuit.open,false);
});

test("an earlier decision stays historical after a settings update",async t=>{
  const read=fixture(t);
  const {heartbeat,c2c}=await read({h:{...settings,updatedAt:now-200}});
  assert.ok(heartbeat.private.checkedAt<heartbeat.settingsAt);
  assert.doesNotMatch(c2c.features.c2cProactive.detail,/平台已确认/);
  assert.equal(c2c.proactive.nextCheckAt,null);
  const all=await read({h:{...settings,optOut:{[owner]:["all"]}},extra:{hbUnknownDay:"2030-01-27"}});
  assert.equal(all.c2c.features.c2cProactive.status,"off");
});

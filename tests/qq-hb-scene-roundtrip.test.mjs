import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compileFunction } from "node:vm";
import { createPersonaEvidence } from "../persona-evidence.mjs";
import { scenePlan } from "../public/group-scenes.js";

// Only the shipped read-only scene reader runs here. Do not load an installed plugin.
const load = compileFunction(fs.readFileSync(new URL(
  "../patches/qq-heartbeat-2026.12.3/gate/scene-reader.inc", import.meta.url), "utf8")+
  "\nreturn {readGroupScene111,inspectGroupScenes111}", ["fs","path","QQ_STABLE_WRAPPER_GROUP_KEYS"]);
const a="group:"+"a".repeat(32), b="group:"+"b".repeat(32);
const time=value=>Date.parse("2030-05-06T"+value+":00+08:00");
function harness(t) {
  const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "scene-pair-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const groups=[a,b], keys=new Set(groups.map(g=>"agent:main:qqbot:"+g));
  const reader=load(fs,path,keys);
  let now=time("22:45"), startedAt=now-10000;
  const create=()=>createPersonaEvidence({
    dir, now:()=>now, gatewayStart:async()=>({pid:123,startedAt}),
    listGroups:async()=>groups.map((key,i)=>({key,name:"Example "+i})),
  });
  const scan=()=>{
    const scenes={...reader.inspectGroupScenes111(dir),version:1,scannedAt:now,supportedGroups:groups};
    fs.writeFileSync(path.join(dir,"gate-state.json"),JSON.stringify({scenes}));
  };
  scan();
  return {
    dir, create,scan, at:()=>now, read:(key,at)=>reader.readGroupScene111(dir,key,at),
    step:()=>{ now+=500; }, restart:()=>{now+=1000;startedAt=now;now+=500;},
  };
}
test("scene editor plan, real writer, gate reader, acknowledgement and automatic expiry agree",async t=>{
  const h=harness(t), service=h.create(), initial=await service.scenes();
  const choice={mode:"friends",night:true,quietMinutes:30};
  const preview=scenePlan({mode:"normal",night:false,quietUntil:0},choice,h.at());
  const result=await service.save({key:a,confirm:true,revision:initial.revision,...choice});
  assert.equal(result.applied,false);
  assert.equal(result.groups[a].quietUntil,preview.until);
  const file=path.join(h.dir,"group-scenes.json");
  const bytes=fs.readFileSync(file);
  assert.equal(h.read(a,h.at()),"mention");
  assert.equal(h.read(b,h.at()),"normal");
  h.step();h.scan();
  const readBack=await h.create().scenes();
  assert.equal(readBack.applied,true);
  assert.equal(readBack.revision,result.revision);
  assert.equal(h.read(a,time("23:20")),"mention");
  assert.equal(h.read(a,time("07:59")+86400000),"mention");
  assert.equal(h.read(a,time("08:00")+86400000),"friends");
  assert.equal(preview.end,time("08:00")+86400000);
  assert.deepEqual(fs.readFileSync(file),bytes);
  h.restart();
  assert.equal((await h.create().scenes()).ready,false);
  h.scan();
  assert.equal((await h.create().scenes()).applied,true);
});
test("reset to ordinary mode clears the gate preference and preserves the second group",async t=>{
  const h=harness(t), web=h.create();
  async function save(key,mode){
    const { revision }=await web.scenes();
    const x=await web.save({key,mode,night:false,quietMinutes:0,revision,confirm:true});
    h.step();h.scan();
    assert.equal((await h.create().scenes()).applied,true);
    return x;
  }
  await save(a,"mention"); await save(b,"friends");
  assert.equal(h.read(a,h.at()),"mention");
  assert.equal(h.read(b,h.at()),"friends");
  await save(a,"normal");
  assert.equal(h.read(a,h.at()),"normal");
  assert.equal(h.read(b,h.at()),"friends");
  assert.equal(h.read("group:"+"c".repeat(32),h.at()),"normal");
});

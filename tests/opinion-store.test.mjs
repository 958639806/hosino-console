import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createOpinionService, opinionsInstalled, POLICY_FILE, RECORD_FILE } from "../opinion-store.mjs";

function create(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sky-policy-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const api=createOpinionService({dir});
  const policy=path.join(dir,POLICY_FILE), log=path.join(dir,RECORD_FILE);
  return {dir,...api,policy,log};
}
const opt={revision:0,confirm:true,action:"enable",enabled:true};
test("first read is inert, policy mutations reject stale edits, unknown input and corrupt data",t=>{
  const {dir,view,change,policy,log}=create(t);
  const initial=view();
  assert.equal(initial.enabled,false);assert.equal(initial.installed,false);
  assert.deepEqual(fs.readdirSync(dir),[]);
  for(const bad of [null,{}, {...opt,confirm:false},{...opt,enabled:"yes"},{...opt,extra:"huh"},
    {revision:0,confirm:true,action:"pause",id:"__proto__",paused:true},
    {revision:0,confirm:true,action:"forget",id:"other"}]) assert.throws(()=>change(bad),{http:400});
  const saved=change(opt);
  assert.equal(saved.revision,1);
  assert.equal(view().enabled,true);
  assert.throws(()=>change(opt),{http:409});
  const before=fs.readFileSync(policy,"utf8");
  fs.writeFileSync(log,'{"version":1,"state":{"coffee":"not trusted"}}');
  assert.throws(()=>view(),{http:503});
  assert.throws(()=>change({...opt,revision:1,enabled:false}),{http:503});
  assert.equal(fs.readFileSync(policy,"utf8"),before);
  fs.writeFileSync(policy,"{");
  assert.throws(()=>change(opt),{http:503});
  assert.equal(fs.readFileSync(policy,"utf8"),"{");
});
test("installation detection checks the configured gate and both dependencies",t=>{
  const {dir}=create(t), cfg=path.join(dir,"config.json"), gate=path.join(dir,"qq-group-followup-gate");
  fs.mkdirSync(gate);
  fs.writeFileSync(cfg,JSON.stringify({plugins:{load:{paths:[gate]}}}));
  fs.writeFileSync(path.join(gate,"conversation-runtime.mjs"),"// HOSINO-QQ-OPINIONS v1");
  fs.writeFileSync(path.join(gate,"opinion-store.mjs"),"");
  assert.equal(opinionsInstalled(cfg,dir),false);
  fs.writeFileSync(path.join(gate,"conversation-opinions.mjs"),"");
  assert.equal(opinionsInstalled(cfg,dir),true);
  fs.writeFileSync(path.join(gate,"conversation-runtime.mjs"),"// previous runtime");
  assert.equal(opinionsInstalled(cfg,dir),false);
});

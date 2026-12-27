import {test} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import {createPersonaEvidence} from "../persona-evidence.mjs";
const where=fs.realpathSync(os.tmpdir());
const g1="group:"+"a".repeat(32),g2="group:"+"b".repeat(32);
const current=Date.parse("2030-01-27T18:00:00+08:00");
const start=current-1800000;
const cfg={enabled:true,proactive:{mode:"heartbeat",heartbeatIntervalMin:25}};
function data(t){
 const dir=fs.mkdtempSync(path.join(where,"hosino-scenes-"));
 t.after(()=>{if(path.dirname(dir)!==where||!/^hosino-scenes-[A-Za-z0-9_-]{6}$/.test(path.basename(dir)))throw Error("temp location");fs.rmSync(dir,{recursive:true,force:true});});
 const x={dir,now:current,start,rows:[{key:g1,name:"群聊<一>"},{key:g1,name:"重复"},{key:g2,name:"群聊二"},{key:"direct:"+"a".repeat(32),name:"私聊"}],
   saved:{scenes:{exists:false,version:1,valid:true,scannedAt:current-1000,updatedAt:0,supportedGroups:[g1,g2]},groups:{[g1]:{},[g2]:{}}},
   item:{key:g1,confirm:true,quietMinutes:120,mode:"friends",night:false},
   file:path.join(dir,"group-scenes.json"),
   write(name,v){fs.writeFileSync(path.join(dir,name),JSON.stringify(v))},
   flush(){x.write("gate-state.json",x.saved);}};
 x.factory=()=>createPersonaEvidence({dir,now:()=>x.now,gatewayStart:async()=>x.start?{startedAt:x.start,pid:111}:null,listGroups:async()=>x.rows});
 x.p=x.factory();x.flush();return x;
}
test("default no write, duplicate IDs and private routes filtered",async t=>{
 const x=data(t),a=await x.p.scenes();
 assert.equal(a.ready,true);assert.equal(a.applied,true);
 assert.deepEqual(a.groups,{});assert.deepEqual(a.available.map(g=>g.key),[g1,g2]);assert.equal(fs.existsSync(x.file),false);
});
test("save and reload, independent acknowledgement, second simultaneous save blocked",async t=>{
 const x=data(t),{revision}=await x.p.scenes();
 const pair=await Promise.allSettled([x.p.save({...x.item,revision}),x.p.save({...x.item,key:g2,revision})]);
 const a=pair.find(z=>z.status==="fulfilled").value;
 assert.equal(pair.find(z=>z.status==="rejected").reason.http,409);
 assert.equal(a.applied,false);assert.notEqual(a.revision,revision);
 assert.equal((await x.factory().scenes()).revision,a.revision);
 const disk=JSON.parse(fs.readFileSync(x.file));
 const key=Object.keys(disk.groups)[0];
 assert.equal(disk.groups[key].quietUntil,current+7200000);
 assert.equal(Object.keys(disk.groups).length,1);
 Object.assign(x.saved.scenes,{exists:true,updatedAt:a.updatedAt,scannedAt:x.now+10});x.flush();x.now+=1000;
 const ack=await x.factory().scenes();assert.equal(ack.applied,true);
 const copy=await x.p.save({...x.item,key,quietMinutes:null,revision:ack.revision});
 assert.equal(copy.changed,false);assert.equal(copy.revision,ack.revision);
 const changed=await x.p.save({...x.item,key,mode:"mention",night:true,quietMinutes:null,revision:ack.revision});
 assert.equal(changed.groups[key].quietUntil,disk.groups[key].quietUntil);
 assert.equal(changed.applied,false);
});
test("a separate group's quiet timer and mode survive cancel on first group",async t=>{
 const x=data(t),{revision}=await x.p.scenes();
 const a=await x.p.save({...x.item,revision});
 const b=await x.p.save({...x.item,mode:"mention",quietMinutes:0,key:g2,revision:a.revision});
 const c=await x.p.save({...x.item,mode:"normal",quietMinutes:0,revision:b.revision});
 assert.deepEqual(c.groups,{[g2]:{mode:"mention",night:false,quietUntil:0}});
 assert.deepEqual(fs.readdirSync(x.dir).sort(),["gate-state.json","group-scenes.json"]);
});
test("unsupported or forged inputs never write, even when request is otherwise confirmed",async t=>{
 const x=data(t),{revision}=await x.p.scenes();
 for(const invalid of [{confirm:false},{quietMinutes:10},{quietMinutes:"30"},{quietMinutes:undefined},{key:"group:"+"c".repeat(32)},{key:"group:c2c:"+"a".repeat(32)},{until:current},{mode:"default"},{night:0},{revision:42},{key:[g1]}]){
  await assert.rejects(x.p.save({...x.item,revision,...invalid}),{http:400});
 }
 x.rows=null;await assert.rejects(x.p.save({...x.item,revision}),{http:503});
 assert.equal(fs.existsSync(x.file),false);
});
test("missing, old PID, future scan, stale scan and corrupt state cannot enable group writes",async t=>{
 const x=data(t);
 for (const v of [null,{}, {valid:false},{scannedAt:start-10},{scannedAt:current+20000},{scannedAt:current-800000},{version:2}]) {
  x.saved.scenes=!v||!Object.keys(v).length?v:{version:1,valid:true,exists:false,updatedAt:0,scannedAt:current,supportedGroups:[g1,g2],...v};
  x.flush();
  const a=await x.p.scenes();assert.equal(a.ready,false);assert.equal(a.applied,null);
  await assert.rejects(x.p.save({...x.item,revision:a.revision}),{http:503});
 }
 assert.equal(fs.existsSync(x.file),false);
});
test("do not overwrite malformed or foreign schema",async t=>{
 const x=data(t),{revision}=await x.p.scenes();
 for(const input of ["{",JSON.stringify({version:2,groups:{},updatedAt:current}),JSON.stringify({version:1,groups:{},updatedAt:current,custom:"user"})]){
  fs.writeFileSync(x.file,input);await assert.rejects(x.p.scenes(),{http:503});await assert.rejects(x.p.save({...x.item,revision}),{http:503});
  assert.equal(fs.readFileSync(x.file,"utf8"),input);
 }
});
test("recheck owner after asynchronous gateway lookup, before touching preferences",async t=>{
 const x=data(t),{revision}=await x.p.scenes();
 const request=x.p.save({...x.item,revision},()=>{throw Object.assign(new Error("expired"),{http:401});});
 await assert.rejects(request,{http:401});
 assert.equal(fs.existsSync(x.file),false);
});
test("only the intersection of live support and current sessions is writable",async t=>{
 const x=data(t);
 delete x.saved.scenes.supportedGroups;x.flush();
 let a=await x.p.scenes();assert.equal(a.ready,false);
 await assert.rejects(x.p.save({...x.item,revision:a.revision}),{http:503});
 x.saved.scenes.supportedGroups=[g2,"group:"+"c".repeat(32)];x.flush();
 a=await x.p.scenes();assert.equal(a.ready,true);assert.deepEqual(a.available.map(x=>x.key),[g2]);
 await assert.rejects(x.p.save({...x.item,revision:a.revision}),{http:400});
 assert.equal(fs.existsSync(x.file),false);
 const ok=await x.p.save({...x.item,key:g2,revision:a.revision});assert.equal(ok.changed,true);
});
test("old timestamps and pending scans never become executed or sent",async t=>{
 const x=data(t);
 x.saved.groups[g1]={hbCheckAt:current-2000000,hbStatus:{version:1,scannedAt:current,available:true,reason:"not_idle"}};
 x.saved.groups[g2]={hbStatus:{version:1,scannedAt:start-100,checkedAt:start-150,reason:"delivered",sent:true,executed:true}};
 x.flush();
 const r=await x.p.runtime({live:{}},cfg);assert.equal(r.heartbeat.available,null);
 const [a,b]=r.heartbeat.groups;assert.equal(a.available,true);assert.equal(a.checkedAt,null);assert.equal(a.executed,null);
 assert.equal(b.fresh,false);assert.equal(b.sent,null);
 assert.equal(a.legacyCheckAt,current-2000000);assert.equal(b.reason,"stale");

 assert.equal(r.heartbeat.private.sent,null);
});
test("separates hint, execution, receipt and last setting change; ignores arbitrary reason or untrusted extra fields",async t=>{
 const x=data(t);
 x.saved.groups[g1]={hbStatus:{version:1,scannedAt:current,checkedAt:current-200,available:true,reason:"completed",executed:true,hinted:true,sent:null,privateText:"SHOULDNOTBEVISIBLE"}};
 x.saved.groups[g2]={hbStatus:{version:1,scannedAt:current,checkedAt:current,available:true,reason:"<img>",executed:false,hinted:"yes",sent:false}};
 x.flush();let r=await x.p.runtime({}, {...cfg,updatedAt:current-150});
 assert.equal(r.heartbeat.available,true);
 assert.doesNotMatch(JSON.stringify(r),/<img>|SHOULDNOTBEVISIBLE/);
 assert.equal(r.heartbeat.groups[0].sent,null);assert.equal(r.heartbeat.groups[1].hinted,null);
 x.saved.groups[g1].hbStatus.sent=true;x.flush();r=await x.p.runtime({},cfg);
 assert.equal(r.heartbeat.groups[0].sent,true);
});
test("a status label, conflict, old check or incomplete record cannot impersonate an acknowledgement",async t=>{
 const x=data(t);
 const hit={version:1,available:true,scannedAt:current,checkedAt:current-1,reason:"delivered",executed:true,hinted:true};
 for(const diff of [{},{sent:null},{sent:false},{sent:true,reason:"unconfirmed"},{sent:true,reason:"failed"},
      {sent:true,reason:"runtime_unavailable",available:false},{sent:true,checkedAt:start-1},{sent:true,checkedAt:0}]){
   x.saved.groups[g1].hbStatus={...hit,...diff};x.flush();
   const r=await x.p.runtime({},cfg);
   assert.notEqual(r.heartbeat.groups[0].sent,true);
 }
 x.saved.groups[g1].hbStatus={...hit,sent:true};x.flush();
 assert.equal((await x.p.runtime({},cfg)).heartbeat.groups[0].sent,true);
});
test("missing heartbeat handler flagged independently from silent policy",async t=>{
 const x=data(t);
 for(const key of [g1,g2])x.saved.groups[key]={hbStatus:{version:1,scannedAt:current,available:false,reason:"runtime_unavailable"}};
 x.flush();const r=await x.p.runtime({},cfg);
 assert.equal(r.heartbeat.available,false);assert.equal(r.heartbeat.reason,"runtime_unavailable");
 x.start=null;const n=await x.p.runtime({},cfg);assert.equal(n.heartbeat.available,null);
});


test("out-of-scope receipts and arbitrary status fields are never projected into a current group", async t=>{
 const x=data(t);
 const row={version:1,scannedAt:current,checkedAt:current,available:true,reason:"delivered",executed:true,hinted:true,platformAttempted:true,sent:true};
 x.saved.groups[g1]={hbStatus:row};
 x.saved.groups[g2]={hbStatus:{...row,privateText:"hidden_field"}};
 x.saved.scenes.supportedGroups=[g2];x.flush();
 const view=await x.p.runtime({},cfg);
 assert.deepEqual(view.heartbeat.groups.map(r=>r.sent),[null,true]);
 assert.equal(view.heartbeat.groups[0].reason,"outside");
 assert.ok(!JSON.stringify(view).includes("hidden_field"));
 x.saved.scenes.exists=true;
 x.flush();
 assert.equal((await x.p.runtime({},cfg)).heartbeat.groups[1].sent,null);
});

test("new group settings remain unconfirmed until a matching scan, then quiet time expires without another write", async t=>{
 const x=data(t);
 const a=await x.p.scenes();
 const b=await x.p.save({...x.item,mode:"mention",night:true,quietMinutes:30,revision:a.revision});
 assert.equal(b.applied,false);
 x.now+=60000;
 Object.assign(x.saved.scenes,{exists:true,scannedAt:x.now,updatedAt:b.updatedAt-1});
 x.flush();
 assert.equal((await x.p.scenes()).applied,false);
 x.now+=30*60000;
 Object.assign(x.saved.scenes,{scannedAt:x.now,updatedAt:b.updatedAt});
 x.flush();
 const after=await x.factory().scenes();
 assert.equal(after.applied,true);
 assert.equal(after.revision,b.revision);
 assert.ok(after.groups[g1].quietUntil<after.now);
 assert.equal(after.groups[g1].mode,"mention");
});

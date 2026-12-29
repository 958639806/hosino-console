import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {setup,a,b,all,who} from './helpers/desk-fixture.mjs';
import {socialSceneReader} from '../persona-evidence.mjs';
const state=(dir,scan,at,key=a.key)=>socialSceneReader(dir,scan,at,at-60000)(key);
function fixture(mode="normal",hour=16){
 const z=setup(),at=Date.UTC(2027,2,8,hour-8);
 const row={mode,night:false,quietUntil:0};
 const scan={version:1,scannedAt:at,exists:true,valid:true,updatedAt:at-10,supportedGroups:[a.key,b.key]};
 const update=()=>z.write("group-scenes",{version:1,updatedAt:scan.updatedAt,groups:{[a.key]:row}});
 update();
 return {...z,at,row,scan,update};
}
test('social usage is independent from a successful scan, including in a second group',async()=>{
 const z=setup(); await z.save();await z.save(b,all);z.tick();
 const get=()=>z.web.view();
 const base=await get();assert(base.runtime.applied);assert(who(base,a).active&&who(base,b).active);
 const first=z.now(),settings=JSON.stringify(z.read("social-config"));
 z.write("group-scenes",{version:1,updatedAt:first,groups:{[a.key]:{mode:"mention",night:false,quietUntil:0}}});
 const waiting=await get();assert(waiting.runtime.applied);assert(!who(waiting,a).active);
 assert.equal(waiting.groups[0].scene.state,"pending");assert.equal((await z.web.summary()).eligible.preference,null);
 const gate=z.read('gate-state');z.tick();Object.assign(gate.scenes,{updatedAt:first,exists:true,scannedAt:z.now()});z.write('gate-state',gate);
 const fresh=await get();assert(fresh.runtime.applied);assert(!who(fresh,a).active&&who(fresh,b).active);
 assert.equal(fresh.groups.find(g=>g.group===a.group).scene.state,"mention");
 const summary=await z.web.summary();assert.equal(summary.eligible.preference,1);assert.equal(summary.counts.active,1);
 assert.equal(summary.counts.enabled,2);assert.equal(JSON.stringify(z.read("social-config")),settings);
});
test('social night excludes exactly 23:00 to 08:00 UTC+8',()=>{
 for(const [hour,ms,expected]of [[23,-1,'open'],[23,0,'night'],[0,0,'night'],[8,-1,'night'],[8,0,'open']]){
  const z=fixture("friends",hour);z.row.night=true;z.update();const t=z.at+ms;
  const v=state(z.dir,{...z.scan,scannedAt:t},t);assert.equal(v.state,expected);
  if(ms===-1)assert.equal(v.until,z.at);
 }
});
test('exact quiet deadline rechecks saved mode and independent group',()=>{
 for(const mode of ['mention','normal','friends']){
  const z=fixture(mode);z.row.quietUntil=z.at+1000;z.update();
  assert.equal(state(z.dir,z.scan,z.at+999).state,mode==='mention'?'mention':'quiet');
  assert.equal(state(z.dir,z.scan,z.at+1000).state,mode==='mention'?'mention':'open');
  assert.equal(state(z.dir,z.scan,z.at,b.key).state,'open');
 }
});
test('stale generation, invalid group, partial scene and newer configuration are not treated as allowed',()=>{
 const z=fixture();
 for(const patch of [{exists:false},{version:2},{valid:false},{supportedGroups:[b.key]},{scannedAt:z.at-800000},{updatedAt:z.at-1234}])
  assert.equal(state(z.dir,{...z.scan,...patch},z.at).state,'pending');
 z.row.mode='stale';z.update();
 assert.equal(state(z.dir,z.scan,z.at).state,'pending');
});

import os from "node:os";
import {test} from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('../server.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n');
function section(a,b){
 const i=src.indexOf(a),j=src.indexOf(b,i+1);
 assert(i>=0&&j>i,a+' / '+b);return src.slice(i,j);
}
const g=n=>'agent:main:qqbot:group:'+n.repeat(32), A=g('a'), B=g('b'), day='2026-12-26';
const ms=hm=>Date.parse(day+'T'+hm+':00+08:00'), at=ms('22:00');
const code=section('function jsonStore(file, init)','const isOpenId =')+
 section('const DIGEST_IMAGE_MODEL =','const runCli =')+
 section('const digestRunning =','async function runDigest(')+
 section('const DIGEST_GENERATE_MAX =','// 表情库（只读 workspace/stickers）')+
 'const routes={'+section('"GET /api/digest/settings":','"GET /api/digests":')+
 section('"POST /api/digests/deliver":','"GET /api/digests/get":')+'};\n'+
 'return {routes,digestGenerateTick,digestDeliverTick,digestWindowOpen,digestDeliverOnce,digestIdFor,digestSettings,digestDelivery};';
function fixture(t,init={}){
 const DATA=fs.mkdtempSync(path.join(os.tmpdir(),'hs-digest-'));
 t.after(()=>{assert.equal(path.dirname(DATA),path.resolve(os.tmpdir()));fs.rmSync(DATA,{recursive:true,force:true})});
 const sub=path.join(DATA,'digests');fs.mkdirSync(sub);
 const base={enabled:true,time:'22:00',sessions:{[A]:true,[B]:true},lastRun:{},deliver:{enabled:true,sessions:{}},...init};
 fs.writeFileSync(path.join(DATA,'digest-settings.json'),JSON.stringify(base));
 const hits=[],jobs=[],issues=[];
 let now=at+8500,view,hook=null;
 const Clock=class extends Date {static now(){return now}};
 const call=async(method,x)=>{
  if(hook)await hook(method,x);
  if(method==='sessions.list')return {sessions:[{key:A,channel:'qqbot'},{key:B,channel:'qqbot'}]};
  if(method!=='send'){issues.push(method);throw Error('forbidden adapter')}
  assert.equal(x.channel,'qqbot');assert(x.to.startsWith('qqbot:group:'));
  hits.push({group:x.to.at(-1).toLowerCase(),kind:x.buffer?'image':'text',id:x.idempotencyKey});return {ok:true};
 };
 const W=(id,label,action,opts)=>b=>{assert(opts.confirm&&b.confirm===true);return action(b)};
 function add(key,opts={}){
  const dt=opts.day||day,id=view.digestIdFor(key,dt),r={id,sessionKey:key,text:"本机模拟群报",day:dt,trigger:'schedule',startedAt:now,status:'ok',notesUsed:false,...opts};
  if(r.image===true){r.image=id+'.png';fs.writeFileSync(path.join(sub,r.image),Buffer.from([1,2,3]))}
  fs.writeFileSync(path.join(sub,id+'.json'),JSON.stringify(r));return r;
 }
 function boot(dry=false){
  const deps={fs,path,DATA,crypto,call,Date:Clock,process:{pid:process.pid,env:{DIGEST_DELIVER_DRY:dry?'1':'0'}},console:{log:()=>{},error:(...e)=>issues.push(e.join(' '))},opLog:()=>{},W,httpErr:(status,message)=>Object.assign(new Error(message),{status}),need:(b,k)=>assert(b[k]),aliasFor:()=>'',cached:(k,t,fn)=>fn(),setInterval:()=>({unref(){}}),setTimeout:cb=>queueMicrotask(cb),runDigest:async(k,d,o)=>{jobs.push(k);return add(k,{trigger:o.trigger,day:d})}};
  view=Function(...Object.keys(deps),code)(...Object.values(deps));
 }
 boot();
 t.after(()=>assert.deepEqual(issues,[]));
 const get=()=>view.routes['GET /api/digest/settings']();
 const set=async body=>view.routes['POST /api/digest/settings/set']({revision:(await get()).revision,...body,confirm:true});
 const manual=body=>view.routes['POST /api/digests/deliver']({...body,confirm:true});
 return {get,set,manual,boot,add,hits,jobs,when:v=>now=v,hook:fn=>hook=fn,gen:()=>view.digestGenerateTick(),tick:()=>view.digestDeliverTick(),deliver:(d,opts)=>view.digestDeliverOnce(d,{...opts,automatic:true}),record:id=>view.digestDelivery.load().records?.[id],stored:()=>view.digestSettings.load()};
}
for(const [name,off,on,global] of [
 ['global generation',{globalEnabled:false},{globalEnabled:true},true],
 ['global delivery',{deliverEnabled:false},{deliverEnabled:true},true],
 ['group generation',{sessionKey:A,enabled:false},{sessionKey:A,enabled:true},false],
 ['group delivery',{sessionKey:A,deliverEnabled:false},{sessionKey:A,deliverEnabled:true},false]
]){
 test(name+' survives reload, blocks older scheduled reports and preserves other scopes',async t=>{
  const x=fixture(t);x.when(at-300000);await x.set(off);x.when(at+100);x.add(A);x.add(B);x.when(at+20000);
  await x.set(on);x.boot();const s=await x.get();
  assert(s.enabled&&s.deliver.enabled&&s.sessions.every(a=>a.enabled&&a.deliver));
  await x.tick();await x.tick();assert.deepEqual(x.hits.map(i=>i.group),global?[]:['b']);
  x.when(at+86400000+1000);await x.gen();await x.tick();await x.tick();assert.equal(x.jobs.length,2);assert.deepEqual(x.hits.slice(-2).map(i=>i.group).sort(),['a','b']);
 });
 test(name+' before the slot accepts a genuinely new report today',async t=>{
  const x=fixture(t);x.when(at-120000);await x.set(off);x.when(at-60000);await x.set(on);x.boot();await x.gen();assert.equal(x.jobs.length,0);
  x.when(at+15000);await x.gen();await x.tick();assert.deepEqual(x.hits.map(i=>i.group).sort(),['a','b']);
 });
}
test('a late switch-on cannot trigger same-day backfill, manual sends remain explicit',async t=>{
 const x=fixture(t,{enabled:false});await x.set({globalEnabled:true});await x.gen();assert.deepEqual(x.jobs,[]);
 const r=x.add(A,{trigger:'manual'});await x.tick();assert.equal(x.hits.length,0);
 assert((await x.manual({id:r.id,dry:true})).dry);assert.equal(x.hits.length,0);
 assert((await x.manual({id:r.id})).ok);assert.equal(x.hits.length,1);
 await assert.rejects(x.manual({id:r.id}),{status:409});assert.equal(x.hits.length,1);
});
test('time change to a past slot does not run immediately; moving to a future slot works',async t=>{
 const x=fixture(t);await x.set({time:'06:08'});x.boot();await x.gen();assert.equal(x.jobs.length,0);
 await x.set({time:'22:15'});x.when(ms('22:14'));await x.gen();assert.equal(x.jobs.length,0);
 x.when(ms('22:16'));await x.gen();await x.tick();assert.equal(x.hits.length,2);
});
test('an older tab cannot overwrite a newer change; idempotent requests do not cancel scheduled work',async t=>{
 const x=fixture(t);const prior=await x.get();await x.set({revision:prior.revision,sessionKey:A,deliverEnabled:false});
 await assert.rejects(x.set({revision:prior.revision,globalEnabled:false}),{status:409});
 const fresh=await x.get();assert.equal(fresh.enabled,true);assert.equal(fresh.sessions.find(s=>s.sessionKey===A).deliver,false);
 await x.set({globalEnabled:true});await x.set({sessionKey:B,enabled:true});await x.set({time:'22:00'});await x.set({deliverEnabled:true});
 assert.equal(x.stored().scheduleSince,undefined);assert.equal(x.stored().deliver.enabledSince,undefined);await x.gen();await x.tick();assert.deepEqual(x.hits.map(j=>j.group),['b']);
});
test('switch off while awaiting session lookup prevents first send',async t=>{
 const x=fixture(t);let once=true;const d=x.add(A,{image:true});x.hook(async m=>{if(m==='sessions.list'&&once){once=false;await x.set({deliverEnabled:false})}});
 await x.tick();assert.equal(x.hits.length,0);assert.equal(x.record(d.id).status,'skipped');
});
test('switching off between image and text stops the second step, no automated replay',async t=>{
 const x=fixture(t);const d=x.add(A,{image:true});x.hook(async(m,p)=>{if(m==='send'&&p.buffer)await x.set({sessionKey:A,deliverEnabled:false})});
 await x.tick();assert.deepEqual(x.hits.map(i=>i.kind),['image']);assert.equal(x.record(d.id).image,'sent');assert.equal(x.record(d.id).status,'skipped');
 await x.set({sessionKey:A,deliverEnabled:true});x.boot();await x.tick();assert.equal(x.hits.length,1);
 const r=await x.manual({id:d.id});assert(r.ok);assert.deepEqual(x.hits.map(i=>i.kind),['image','text']);
});
test('no memory-tainted, manual or untrusted legacy content; no dry-run replay on restart',async t=>{
 const x=fixture(t);x.add(A,{notesUsed:undefined});x.add(B,{trigger:'manual'});await x.tick();assert.equal(x.hits.length,0);
 x.add(B);x.boot(true);await x.tick();x.boot(false);await x.tick();assert.equal(x.hits.length,0);
});
test('legacy daily schedule continues without migrations and remains idempotent',async t=>{
 const x=fixture(t);x.add(A,{trigger:undefined});const d=x.add(B,{image:true});await x.tick();x.boot();await x.tick();
 assert.equal(x.hits.length,3);assert.equal(x.record(d.id).status,'delivered');assert.equal((await x.get()).sessions.find(r=>r.sessionKey===B).lastDelivery.image,'sent');
});

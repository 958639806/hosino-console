import {test} from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {readFileSync,writeFileSync,existsSync,readdirSync,statSync} from "node:fs";
import {setup,a,b,c,all,body,who} from "./helpers/desk-fixture.mjs";
import {createSettingChanges} from "../setting-changes.mjs";
import {createPersonaEvidence} from "../persona-evidence.mjs";
import {createConversationLab} from "../conversation-lab.mjs";
const fail=status=>e=>(e.status||e.http)===status;
const pick=(h,row)=>h.view({draft:row.id,seenVersion:row.seenVersion});
const create=()=>{
 const z=setup();
 const {dir,now,read,write,groups,web,app,tick}=z;
 const clock={pid:process.pid,startedAt:now()-60000};
 const scenes=createPersonaEvidence({dir,now,gatewayStart:()=>clock,listGroups:()=>groups});
 const lab=createConversationLab({dir,now,humanlike:()=>read('humanlike'),groups:()=>groups.map((g,i)=>({id:[a,b][i].group,name:g.name})),installed:()=>true});
 const ctx={identity:{},events:[]};
 const spec={dir,now,liveIdentity:()=>ctx.identity,scenes:force=>scenes.scenes(force),social:(force,accept)=>web.audit(force,accept),lab:()=>lab.view(),health:()=>({rows:ctx.events})};
 const h=createSettingChanges(spec);
 const setScene=async (key=a.key,mode="mention",quietMinutes=null,night=false,cb=()=>{})=>{
  const prev=await scenes.scenes();
  return scenes.save({confirm:true,key,revision:prev.revision,mode,night,quietMinutes},cb,h.capture);
 };
 const setLab=fn=>{const {revision,settings}=lab.view();fn(settings);return lab.save({revision,settings,confirm:true},h.capture)};
 const setMember=async(ref=a,patch={},action="set")=>{
  const cur=await web.view();
  return web.change(body(cur.revision,action,ref,{...all,...patch,overrides:{...all.overrides,...patch.overrides}},"示例文本"),()=>{},h.capture);
 };
 const dataFile=join(dir,"setting-changes.v1.json");
 const scan=async()=>{
  const cur=await scenes.scenes();
  tick();const data=read("gate-state");
  Object.assign(data.scenes,{updatedAt:cur.updatedAt,exists:true,scannedAt:now()});
  write("gate-state",data);
 };
 return {...z,clock,scenes,lab,ctx,spec,h,setScene,setLab,setMember,dataFile,scan};
};
test('no history, no reads of other settings or creation on GET',async()=>{
 const z=create(),spy=()=>assert.fail("unnecessary");
 const h=createSettingChanges({...z.spec,scenes:spy,lab:spy,social:spy,health:spy});
 assert.deepEqual((await h.view()).rows,[]);assert.equal(existsSync(z.dataFile),false);
 await assert.rejects(h.view({draft:"a".repeat(24)}),fail(400));
 await assert.rejects(h.view({draft:"not-an-id",seenVersion:"1".repeat(24)}),fail(400));
});
test('scene commit, no-op, two groups, gateway read, later expiry and authorization change',async()=>{
 const z=create();const result=await z.setScene(a.key,"mention",30,true);
 assert.match(result.change.id,/^[a-f0-9]{24}$/);
 const cur=await z.scenes.scenes();
 assert.equal(cur.groups[a.key].mode,'mention');
 assert.equal(cur.groups[b.key],undefined);
 assert.equal(cur.applied,false);
 const old=await z.h.view();
 assert.equal(old.rows.length,1);const r=old.rows[0];
 assert.equal(r.read,false);assert.equal(r.current,true);assert.equal(r.canDraft,true);
 const brief=await z.h.view({brief:true});
 assert.equal(brief.pending,1);assert.match(brief.marker,/^[a-f0-9]{16}$/);assert.deepEqual(brief.rows,[]);
 assert.deepEqual((await pick(z.h,r)).draft.patch,{mode:"normal",night:false,quietMinutes:0});
 assert.equal((await z.scenes.scenes()).revision,cur.revision,"preview mutates nothing");
 const unchanged=await z.setScene(a.key,"mention",null,true);assert.equal(unchanged.changed,false);
 assert.equal((await z.h.view()).rows.length,1);
 await z.scan();
 let changed=(await z.h.view()).rows[0];assert.equal(changed.read,true);
 assert.equal(changed.readAt,z.now());assert.equal((await z.h.view({brief:true})).pending,0);
 const loaded=await createSettingChanges(z.spec).view();assert.deepEqual(loaded.rows,[changed]);
 z.tick();z.clock.startedAt=z.now();
 assert.equal((await z.h.view()).rows.length,0);
 await z.scan();assert.equal((await z.h.view()).rows[0].read,true);
 z.groups.splice(0,1);
 assert.deepEqual((await z.h.view()).rows,[]);await assert.rejects(pick(z.h,changed),fail(409));
});
test('never replay an old quiet period and never overwrite a concurrent write',async()=>{
 const z=create();await z.setScene(a.key,"normal",30);
 z.tick();await z.setScene(a.key,"normal",0);
 const rows=(await z.h.view()).rows;assert.equal(rows.length,2);
 assert.equal(rows[0].canDraft,false);assert.equal(rows[1].canDraft,false);
 z.tick();await z.setScene(a.key,"friends",null,true);
 const stamp=(await z.h.view()).rows[0];
 z.tick();await z.setScene(b.key,"mention");
 await assert.rejects(pick(z.h,stamp),fail(409));
 const newer=(await z.h.view()).rows;
 assert.equal(newer[1].current,false);assert.equal(newer[1].read,null);
 const draft=(await pick(z.h,newer[1])).draft;
 assert.equal(draft.group,a.key);assert.deepEqual(draft.patch,{mode:"normal",night:false});
 z.tick();await z.setScene(b.key,"friends");
 await assert.rejects(z.scenes.save({confirm:true,key:a.key,revision:draft.revision,quietMinutes:null,...draft.patch},()=>{},z.h.capture),fail(409));
 assert.equal((await z.scenes.scenes()).groups[b.key].mode,"friends");
});
test('failed or disallowed scene saves have no history side effects',async()=>{
 const z=create();
 await assert.rejects(z.setScene("group:"+"a1".repeat(16)));
 await assert.rejects(z.setScene(a.key,"forged"));
 await assert.rejects(z.setScene(a.key,"friends",null,false,()=>{throw Error("logout")}));
 assert.equal(existsSync(z.dataFile),false);
});
test('lab change proves version, never inherits trigger or restores master switches',async()=>{
 const z=create();
 const old=z.lab.view();const next=z.setLab(s=>{s.private=true;s.features.selective.probability=0;s.features.recall.enabled=false;s.interruptMs=1100;});
 assert.equal(next.revision,old.revision+1);assert.equal(z.read('conversation-lab').settings.features.selective.probability,0);
 const original=(await z.h.view()).rows[0];
 assert.equal(original.rangeChanged,true);assert.equal(original.read,null);assert.equal(original.labActivity,false);
 const d=(await pick(z.h,original)).draft;
 assert.deepEqual(d.patch,{"selective.probability":old.settings.features.selective.probability,"recall.enabled":old.settings.features.recall.enabled,interruptMs:old.settings.interruptMs});
 for(const k of ["groups","groupCount","private","enabled","overrides"])assert(!Object.hasOwn(d.patch,k));
 assert.equal(z.lab.view().settings.interruptMs,1100);
 z.ctx.events=[{kind:"lab",revision:old.revision,triggered:true,triggerAt:z.now()}];
 assert.equal((await z.h.view()).rows[0].labActivity,false);
 z.ctx.events[0].revision=next.revision;z.ctx.events[0].triggerAt--;
 assert.equal((await z.h.view()).rows[0].labActivity,false);
 z.tick();z.ctx.events[0].triggerAt=z.now();assert.equal((await z.h.view()).rows[0].labActivity,true);
 z.setLab(s=>s.groups=[b.group]);
 const another=(await z.h.view()).rows;
 assert.equal(another[0].canDraft,false);assert.equal(another[1].canDraft,false);assert.equal(another[1].labActivity,false);
 await assert.rejects(pick(z.h,original),fail(409));
});
test('social save, exact confirmed consumption, preview, opt-out and fresh scope',async()=>{
 const z=create();const old=await z.setMember(a,{overrides:{length:"brief"},emotionMinutes:60});
 assert.match(old.change.id,/^[0-9a-f]{24}$/);
 const get=async()=>(await z.h.view()).rows[0];
 const saved=await get();
 assert.equal(saved.canDraft,true);
 const patch=(await pick(z.h,saved)).draft;
 assert.equal(patch.group,a.group);assert.equal(patch.person,a.person);
 assert.deepEqual(patch.patch,{length:"auto",emotionMinutes:30});
 assert.equal(who(await z.web.view(),a).settings.overrides.length,"brief");
 assert.equal(who(await z.web.view(),b).settings.overrides.length,"auto");
 z.tick();assert.equal(await z.app.scan(),true);assert.equal((await get()).read,true);
 const pre=readFileSync(z.dataFile);
 await z.setMember(a,{},"preview");assert.deepEqual(readFileSync(z.dataFile),pre);
 const key=z.read("gate-state");
 const lab=z.read('conversation-lab');lab.overrides[a.person]={relationship:"auto",optOut:true,epoch:2};lab.revision=2;z.write("conversation-lab",lab);
 assert.equal((await z.h.view()).rows.length,0);
 await assert.rejects(pick(z.h,saved),fail(409));
});
test('forget and re-create never uncover history from previous epochs',async()=>{
 const z=create();
 await z.setMember(a,{overrides:{followup:"avoid"}});z.tick();
 await z.setMember(b,{overrides:{length:"detail"}});z.tick();
 assert.equal((await z.h.view()).rows.length,2);
 const forgotten=await z.setMember(a,{},"forget");assert.equal(forgotten.change.cleared,true);
 await z.setMember(a,{overrides:{banter:"avoid"}});
 const s=(await z.h.view());assert.equal(s.rows.length,2);
 assert(!s.rows.some(r=>r.diff.followup));assert(s.rows.some(r=>r.diff.length));
 const stored=readFileSync(z.dataFile,'utf8');
 for(const x of [a.group,a.person,a.sender,b.group,b.person,"Alpha","Beta","示例文本","agent:main","group:","apiKey"])assert(!stored.toLowerCase().includes(x.toLowerCase()),"private data in record");
});
test('no false readback or new write on secondary journal failure',async()=>{
 const z=create();writeFileSync(z.dataFile,'bad');
 const reply=await z.setScene();assert.equal(reply.change.unavailable,true);assert.equal(reply.changed,true);
 assert.equal((await z.scenes.scenes()).groups[a.key].mode,"mention");
 await assert.rejects(z.h.view(),fail(503));
 assert.equal(readFileSync(z.dataFile,'utf8'),'bad');
 assert(!readdirSync(z.dir).some(n=>n.endsWith(".tmp")));
});
test('bounded to 48, no entries older than 30 days',async()=>{
 const z=create();
 for(let i=0;i<51;i++){z.tick();z.setLab(s=>s.interruptMs=350+i)}
 const h=await z.h.view();assert.equal(h.rows.length,48);
 assert.equal(new Set(h.rows.map(v=>v.id)).size,48);assert(statSync(z.dataFile).size<420000);
 z.tick(30*86400*1000);assert.deepEqual((await z.h.view()).rows,[]);
});
test('stale async read, stale gateway and lost login cannot produce a draft',async()=>{
 const z=create();z.setLab(s=>s.interruptMs=1042);
 const original=(await z.h.view()).rows[0];
 const mismatch=pick(z.h,original);z.h.invalidate();await assert.rejects(mismatch,fail(409));
 const changed=pick(z.h,original);z.ctx.identity={};await assert.rejects(changed,fail(409));
 let n=0;await assert.rejects(z.h.view({check:()=>{if(++n>1)throw Object.assign(new Error("auth expired"),{status:401})}}),fail(401));
 const v=await z.h.view();assert.equal(v.rows[0].id,original.id);
});
test('two equal labels remain distinguishable without storing names or leaking a removed scope',async()=>{
 const z=create();
 z.groups[0].name=z.groups[1].name="同名群";
 await z.setScene(a.key,"mention");z.tick();await z.setScene(b.key,"friends");
 const initial=await z.h.view();
 assert.equal(initial.rows.length,2);
 assert.equal(new Set(initial.rows.map(r=>r.name)).size,2);
 for(const r of initial.rows){
  const draft=(await pick(z.h,r)).draft;
  assert.equal(draft.group,r.diff.mode[1]==='mention'?a.key:b.key);
 }
 assert(!readFileSync(z.dataFile,'utf8').includes("同名群"));
 z.groups.pop();assert.equal((await z.h.view()).rows.length,1);
});
test('missing new gateway evidence cannot confirm old scene reads',async()=>{
 const z=create();await z.setScene(a.key,"mention");await z.scan();
 assert.equal((await z.h.view()).rows[0].read,true);
 z.tick(13*60000);
 const stale=await z.h.view();
 assert(stale.partial);assert.equal(stale.rows.length,0);
 await z.scan();assert.equal((await z.h.view()).rows[0].read,true);
});

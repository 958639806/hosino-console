import test from 'node:test';
import assert from 'node:assert/strict';
import {profileRef,decorateAuthStatus} from '../five-features.mjs';
import {resolveModelProbe,checkModelProbe,probeAuditLabel} from '../model-probe.mjs';
const ids=['openai:alpha@example.test','openai:amber@example.test'];
const row={provider:'openai',authProvider:'openai',status:'ok',profiles:ids.map(profileId=>({profileId,type:'oauth',status:'ok'}))};
const apiRow={provider:'openai-api',status:'static',apiKey:{envVar:'API_TEST'},profiles:[]};
const state={providers:[row,apiRow]};
function stub(result,custom=state){
 const log=[];
 const call=async(m,p)=>{
  log.push([m,p]);
  if(m==='models.authStatus')return custom;
  if(m!=='models.probe')throw Error('unexpected method');
  if(result instanceof Error)throw result;
  return result||{provider:p.provider,status:'ok',latencyMs:17,results:[{profileId:p.profileId,status:'ok',label:'Profile '+p.profileId}]};
 };
 return {log,call,profileRef};
}
test('masked ID collision yields distinct references, each routes to exactly one correct account',async()=>{
 const pub=decorateAuthStatus(state).providers[0].profiles;
 assert.equal(pub[0].profileId,pub[1].profileId);
 assert.notEqual(pub[0].profileRef,pub[1].profileRef);
 for(const i of [0,1]){
  const s=stub();const body={provider:'openai',profileRef:pub[i].profileRef,timeoutMs:30000};
  const r=await checkModelProbe(body,s);
  assert.equal(r.status,'ok');assert.equal(r.latencyMs,17);assert.equal(probeAuditLabel(body),'openai');
  assert.equal(s.log.length,2);assert.deepEqual(s.log[1],['models.probe',{provider:'openai',profileId:ids[i],timeoutMs:30000}]);
  assert.doesNotMatch(JSON.stringify(r),/@|pref_|alpha|amber/);
 }
});
test('masked, stale, ambiguous, cross-provider and empty selections cannot invoke a probe',async()=>{
 const good=profileRef(ids[0]);
 for(const p of [
  {profileId:decorateAuthStatus(state).providers[0].profiles[0].profileId},
  {profileRef:profileRef('expired')},{profileRef:''},{profileRef:null},{profileRef:'broken'},
  {profileId:ids[1],profileRef:good},{profileRef:good,provider:'openai-api'},
  {provider:'missing'},{provider:'Openai'},{profileId:'unknown'},{}
 ]){
  const s=stub();await assert.rejects(checkModelProbe({provider:'openai',...p},s),e=>[409,400].includes(e.http));
  assert.ok(!s.log.some(x=>x[0]==='models.probe'));
 }
});
test('API direct-key row is independent, cannot auto-select a subscription',async()=>{
 const s=stub();const info=await checkModelProbe({provider:'openai-api'},s);
 assert.equal(info.status,'ok');assert.deepEqual(s.log.at(-1),['models.probe',{provider:'openai-api',timeoutMs:20000}]);
 const bad=stub(null,{providers:[{...row,profiles:[],apiKey:{envVar:'TEST'}}]});
 await assert.rejects(checkModelProbe({provider:'openai'},bad),{code:'probe_stale'});
});
test('provider-only probes cannot accidentally probe every configured profile',async()=>{
 const other={provider:'other',profiles:[{profileId:'other:testing',type:'api_key'}]};
 const dep=stub(null,{providers:[other]});
 await assert.rejects(checkModelProbe({provider:'other'},dep),{code:'probe_stale'});
 assert.ok(!dep.log.some(x=>x[0]==='models.probe'));
 const r=await resolveModelProbe({provider:'other',profileId:'other:testing',timeoutMs:999999},dep);
 assert.deepEqual(r,{provider:'other',profileId:'other:testing',timeoutMs:30000});
});
test('missing target and bad upstream cannot be reported as ok or expose login labels',async()=>{
 const b={provider:'openai',profileRef:profileRef(ids[0])};
 for(const data of [
  {provider:'openai',status:'ok',results:[]},
  {provider:'openai',status:'unknown',results:[],error:'No check targets are available for this provider.'},
  {provider:'openai',status:'auth',results:[{status:'auth',profileId:ids[0],label:ids[0],error:'sensitive@domain.test'}]},
  {provider:'openai',status:'ok',results:[{status:'unknown',profileId:ids[0]}]}
 ]){
  const r=await checkModelProbe(b,stub(data));assert.notEqual(r.status,'ok');assert.ok(r.error);
  assert.doesNotMatch(JSON.stringify(r),/@|No check targets|pref_/);
 }
 for(const data of [new Error(ids[0]),{provider:'openai-api',status:'ok',results:[]},{provider:'openai',status:'ok',results:[{status:'ok',profileId:ids[1]}]}]){
  await assert.rejects(checkModelProbe(b,stub(data)),e=>e.http===502&&!e.message.includes('@'));
 }
});
test('authentication inventory errors are contained and must not trigger a fallback',async()=>{
 let n=0;
 await assert.rejects(checkModelProbe({provider:'openai',profileRef:profileRef(ids[0])},{profileRef,call:async()=>{n++;throw Error('private@domain.test')}}),e=>e.code==='probe_status'&&!e.message.includes('@'));
 assert.equal(n,1);
});

test('unknown, missing and malformed account lists never spend a request', async () => {
 for (const providers of [
   [{provider:'local'}],
   [{provider:'local',status:'missing',apiKey:{source:'fixture'}}],
   [{provider:'local',status:'static',profiles:'not an array'}],
   [{provider:'local',status:'static'},{provider:'local',status:'ok'}],
   [{provider:'local',profiles:[{id:'local:a',status:'missing'}]}]
 ]) {
   const s=stub(null,{providers});
   const request={provider:'local',...(providers[0].profiles?.[0]?.id?{profileRef:profileRef('local:a')}:{})};
   await assert.rejects(checkModelProbe(request,s),{code:'probe_stale'});
   assert.deepEqual(s.log.map(([name])=>name),['models.authStatus']);
 }
});

test('subscription selection cannot be silently routed to a key or a different provider', async () => {
 const request={provider:'openai',profileRef:profileRef(ids[0])};
 for (const account of [
   {...row,authProvider:'openai-api'},
   {...row,profiles:[{profileId:ids[0],type:'api_key'}]}
 ]) {
   const s=stub(null,{providers:[account]});
   await assert.rejects(checkModelProbe(request,s),{code:'probe_channel'});
   assert.equal(s.log.length,1);
 }
 const mismatched=stub({provider:'openai',status:'ok',results:[{provider:'openai-api',profileId:ids[0],status:'ok'}]});
 await assert.rejects(checkModelProbe(request,mismatched),{code:'probe_mismatch'});
});

test('resolved calls use a bounded timeout and return only safe result fields', async () => {
 const s=stub({provider:'local',status:'ok',latencyMs:1.9,label:'hidden',results:[{status:'ok',label:'hidden',provider:'local',profileId:'local:a',latencyMs:2.2}]},
   {providers:[{provider:'local',profiles:[{id:'local:a',type:'api_key'}]}]});
 const r=await checkModelProbe({provider:'local',profileRef:profileRef('local:a'),timeoutMs:-1},s);
 assert.deepEqual(s.log.at(-1),['models.probe',{provider:'local',profileId:'local:a',timeoutMs:5000}]);
 assert.deepEqual(r,{provider:'local',status:'ok',latencyMs:2,results:[{status:'ok',latencyMs:2}]});
 assert.equal(probeAuditLabel({provider:ids[0]}),'invalid-provider');
});

test('an upstream error on an apparently successful item must not produce success', async () => {
 const result=await checkModelProbe({provider:'openai-api'},stub({provider:'openai-api',status:'ok',results:[{status:'ok',error:ids[0]}]}));
 assert.equal(result.status,'unknown');
 assert.deepEqual(result.results,[{status:'unknown'}]);
 assert.doesNotMatch(JSON.stringify(result),/@|alpha/);
});

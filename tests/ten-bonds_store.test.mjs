import {test} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import {createHash} from "node:crypto";
import {defaults} from "../conversation-lab.mjs";
import {createSocialStore} from "../social-store.mjs";
import {createSocialAdapter,blankSocialSettings,readSocialConfig} from "../social-adapter.mjs";

const hash=x=>createHash("sha256").update(x).digest("hex");
const start=Date.UTC(2027,0,6,0,0,0);
const A="A".repeat(32),B="B".repeat(32),C="C".repeat(32),X="D".repeat(32),Y="E".repeat(32);
const member=(group,sender=X)=>{
  const key="group:"+group.toLowerCase(),sessionKey="agent:main:qqbot:"+key;
  return {group,sender,key,sessionKey,person:hash(JSON.stringify(["default",sessionKey,sender]))};
};
const a=member(A),b=member(B),c=member(C),a2=member(A,Y);
const enabled={enabled:true,relationship:true,preference:true,emotion:true,emotionMinutes:30,overrides:{length:"auto",banter:"auto",followup:"auto"}};
const example="我喜欢简短的回复";
const reply=(who=a,text=example,id="one")=>{
  const {group,sender,sessionKey,person}=who;
  return {group,person,sender,sessionKey,labEpoch:0,kind:"group",admitted:true,ordinary:true,
    ownText:true,addressed:true,guarded:false,quoted:false,stage:"before",id:hash(id),text};
};
const ack=({text,...ev})=>({...ev,stage:"confirmed",delivered:true});
const body=(revision=0,action="set",who=a,settings=enabled)=>({
  confirm:true,revision,action,group:who.group,person:who.person,
  ...(["set","preview"].includes(action)?{settings:structuredClone(settings)}:{}),
  ...(action==="preview"?{event:{text:example}}:{}),
});
const person=(view,who=a)=>view.groups.find(g=>g.group===who.group)?.members.find(m=>m.person===who.person);
const status=http=>err=>err?.http===http && err?.status===http;
const paths={gate:"gate-state.json",h:"humanlike.json",f:"params.json",lab:"conversation-lab.json",observed:"conversation-observed.json",
  cfg:"social-config.json",ack:"social-ack.json",ledgers:"social-growth-v1"};
function setup(t) {
  const parent=fs.realpathSync(os.tmpdir());
  const dir=fs.mkdtempSync(path.join(parent,"ten-social-store-"));
  t.after(()=>{
    assert.equal(path.dirname(fs.realpathSync(dir)),parent);
    assert.ok(path.basename(dir).startsWith("ten-social-store-"));
    fs.rmSync(dir,{recursive:true});
  });
  const loc=(name,...parts)=>path.join(dir,paths[name]||name,...parts);
  const put=(name,v)=>fs.writeFileSync(loc(name),typeof v==="string"?v:JSON.stringify(v),{mode:0o600});
  const get=(name,...parts)=>JSON.parse(fs.readFileSync(loc(name,...parts),"utf8"));
  const has=(name,...parts)=>fs.existsSync(loc(name,...parts));
  const known=[a,b,a2,c];
  const seen=Object.fromEntries(known.map(x=>[x.person,{group:x.group,alias:hash(x.sender),epoch:0,at:start,state:{},inferred:"new",used:{}}]));
  seen[hash("private")]={...seen[a.person],group:null};
  put("gate",{scenes:{version:1,valid:true,exists:false,updatedAt:0,scannedAt:start,supportedGroups:[a.key,b.key]},selfOptOut:{}});
  put("h",{enabled:true});put("f",{});
  put("lab",{version:1,revision:1,settings:{...defaults(),enabled:true,groups:[A,B,C]},overrides:{},lifeEpoch:0});
  put("observed",{version:1,at:start,people:seen,recent:[]});
  const data={at:start,gw:{pid:process.pid,startedAt:start-1500},allowed:true,
    groups:[{key:a.key,name:"红群"},{key:b.key,name:"蓝群"},{key:c.key,name:"其他"},{key:"private:owner",name:"私聊"}]};
  const now=()=>data.at;
  const clone=(options={})=>createSocialStore({dir,gatewayStart:()=>data.gw,listGroups:()=>data.groups,now,
    aliases:()=>({[X]:"橙子",[Y]:"苹果"}),...options});
  const gate=(options={})=>createSocialAdapter({dir,now,isAuthorized:()=>data.allowed,...options});
  const scan=async(adapter)=>{
    const s=get("gate");s.scenes.scannedAt=now();put("gate",s);
    assert.equal(await adapter.scan(),true);
  };
  const signature=()=>fs.readdirSync(dir,{recursive:true}).sort().map(n=>[n,fs.lstatSync(loc(n)).isFile()?hash(fs.readFileSync(loc(n))):null]);
  return {data,now,dir,loc,get,put,has,clone,gate,web:clone(),scan,signature};
}
async function live(t) {
  const x=setup(t),qq=x.gate();
  await x.web.change(body());
  await x.scan(qq);
  assert.equal(qq.ready(),true);
  const one=async(ev)=>{
    const {token}=qq.before(ev);assert.ok(token);
    assert.equal(await qq.confirmed(ack(ev),token),true);
  };
  return {...x,qq,one};
}

test("cold GET returns only observed, authorized QQ members, defaults off, no writes",async t=>{
  const {web,signature}=setup(t),before=signature();
  const v=await web.view();
  assert.equal(v.ready,true);assert.equal(v.revision,0);
  assert.deepEqual(v.groups.map(g=>g.name),["红群","蓝群"]);
  assert.equal(v.groups.flatMap(g=>g.members).length,3);
  assert.equal(person(v).name,"橙子");
  assert.equal(person(v,a2).name,"苹果");
  assert.deepEqual(person(v).settings,blankSocialSettings());
  assert.deepEqual(v.runtime,{connected:false,readAt:null,revision:null,applied:false});
  assert.equal(JSON.stringify(v).includes(hash("private")),false);
  assert.equal(JSON.stringify(v).includes(X),false);
  assert.equal(person(v,c),undefined);
  assert.deepEqual(signature(),before);
});
test("explicit setting → process reload → gateway read receipt → confirmed turn → next prompt",async t=>{
  const {web,clone,gate,has,data,get,scan,loc}=setup(t);
  const initial=await web.change(body());
  assert.equal(initial.revision,1);assert.equal(initial.runtime.connected,false);
  assert.deepEqual(person(await clone().view()).settings,enabled);
  const qq=gate();
  assert.equal(qq.ready(),false);assert.equal(qq.active(a),false);
  await scan(qq);
  const read=await clone().view();
  assert.equal(read.runtime.applied,true);assert.equal(person(read).active,true);assert.equal(person(read).recordedAt,null);
  assert.equal(qq.active(b),false);assert.equal(qq.active(a2),false);
  const ev=reply(),pending=qq.before(ev);
  assert.equal(pending.hint,"");assert.ok(pending.token);
  assert.equal(qq.current(pending.token),true);
  assert.equal(has("ledgers"),false);
  assert.equal(await qq.confirmed(ack(ev),pending.token),true);
  assert.equal(await qq.confirmed(ack(ev),pending.token),false);
  const updated=await web.view();
  assert.equal(person(updated).recordedAt,start);
  assert.equal(person(updated).view.turns,1);
  assert.equal(person(updated).view.preferences.length.value,"brief");
  assert.equal(person(updated,b).view.turns,0);
  assert.equal(person(updated,a2).view.turns,0);
  const next=qq.before(reply(a,"今天天气很好","next"));
  assert.match(next.hint,/简短|简洁|简练|短句|短一/);
  assert.equal(JSON.stringify(get("ledgers",a.person+".json")).includes(example),false);
  assert.equal(JSON.stringify(get("cfg")).includes(X),false);
  assert.equal(JSON.stringify(get("ack")).includes(a.person),false);
  assert.equal(JSON.stringify(pending.token),"{}");
  if(process.platform!=="win32"){
    for(const p of [loc("cfg"),loc("ack"),loc("ledgers",a.person+".json")])assert.equal(fs.statSync(p).mode&0o777,0o600);
    assert.equal(fs.statSync(loc("ledgers")).mode&0o777,0o700);
  }
  qq.stop();assert.equal(qq.current(next.token),false);
  assert.equal(await qq.confirmed(ack(reply(a,"今天天气很好","next")),next.token),false);
  data.at+=1000;
  const again=gate();await scan(again);
  assert.ok(again.before(reply(a,"今天天气很好","after")).hint);
  assert.equal(again.before(reply()).token,null);
});
test("preview uses synthetic local state even without a reader, preserves bytes and returns no input",async t=>{
  const {web,signature}=setup(t),before=signature();
  const r=await web.change(body(0,"preview"));
  assert.equal(r.preview,true);assert.equal(r.changed,true);
  assert.equal(r.view.preferences.length.value,"brief");
  assert.ok(r.hint);
  assert.equal(JSON.stringify(r).includes(example),false);
  assert.deepEqual(signature(),before);
  assert.equal(person(await web.view()).view.turns,0);
  const other=body(0,"preview",b);other.event.text="我今天好开心";
  assert.equal((await web.change(other)).view.mood.kind,"bright");
  assert.deepEqual(signature(),before);
  const off=await web.change(body(0,"preview",a,blankSocialSettings()));
  assert.equal(off.changed,false);
  assert.deepEqual(signature(),before);
});
test("conflicting saves fail, reauthorization happens immediately before commit",async t=>{
  const {clone,web,has}=setup(t);
  const two=await Promise.allSettled([web.change(body()),clone().change(body(0,"set",a2))]);
  assert.equal(two.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(two.find(x=>x.status==="rejected").reason.http,409);
  assert.equal((await web.view()).revision,1);assert.ok(has("cfg"));
  let n=0;
  await assert.rejects(web.change(body(1,"forget"),()=>{if(++n===2)throw Object.assign(new Error("revoked"),{http:401});}),{http:401});
  assert.equal((await web.view()).revision,1);
});
test("cross-group, private, unknown and case-mangled writes are denied",async t=>{
  const {web,signature}=setup(t),before=signature();
  for(const patch of [{group:B},{person:b.person},{person:hash("private")},{person:hash("stranger")},{group:C,person:c.person}]){
    await assert.rejects(web.change({...body(),...patch}),status(403));
  }
  for(const patch of [{person:a.person.toUpperCase()},{group:A.toLowerCase()},{confirm:false},{confirm:1},{revision:"0"},{action:"save"},{sender:X},{settings:{...enabled,token:"bad"}},{settings:{...enabled,overrides:{...enabled.overrides,length:"junk"}}},{settings:{...enabled,emotionMinutes:4}},{settings:{...blankSocialSettings(),enabled:true}}]){
    await assert.rejects(web.change({...body(),...patch}),status(400));
  }
  for(const text of [null,""," \t","a\nb","a".repeat(81),{},1]){
    await assert.rejects(web.change({...body(0,"preview"),event:{text}}),status(400));
  }
  assert.deepEqual(signature(),before);
});
test("current origin, supported group and gateway boot evidence are mandatory",async t=>{
  const {web,data,get,put,clone}=setup(t);
  for(const modify of [
    g=>g.scenes.version++,g=>g.scenes.scannedAt-=13*60000,g=>g.scenes.scannedAt+=3000,
    g=>g.scenes.valid=false,g=>g.scenes.supportedGroups.push("private:owner"),
  ]) {
    const original=get("gate"),v=get("gate");modify(v);put("gate",v);
    const read=await web.view();assert.equal(read.ready,false);assert.deepEqual(read.groups,[]);
    await assert.rejects(web.change(body()),status(503));put("gate",original);
  }
  assert.equal((await clone({gatewayStart:()=>null}).view()).ready,false);
  assert.deepEqual((await clone({listGroups:()=>[]}).view()).groups,[]);
  data.gw.startedAt=data.at+1;assert.equal((await web.view()).ready,false);
});
test("changing boot or stale receipt cannot claim active; summaries omit identity but reject damaged ledgers",async t=>{
  const {qq,web,data,loc,get,put}=await live(t);
  const s=await web.summary();
  assert.deepEqual(s.counts,{members:3,enabled:1,active:1,relationship:1,preference:1,emotion:1});
  for(const value of [a.person,A,"橙子","红群"])assert.equal(JSON.stringify(s).includes(value),false);
  data.gw.pid+=1;assert.equal((await web.summary()).runtime.connected,false);data.gw.pid-=1;
  data.at+=13*60000;assert.equal(qq.ready(),false);
  const g=get("gate");g.scenes.scannedAt=data.at;put("gate",g);
  assert.equal((await web.summary()).runtime.applied,false);
  assert.equal(await qq.scan(),true);
  assert.equal((await web.summary()).runtime.applied,true);
  fs.mkdirSync(loc("ledgers"));fs.writeFileSync(loc("ledgers",a.person+".json"),"corrupt");
  assert.equal((await web.summary()).counts.active,0);
  assert.equal((await web.summary()).unreadable,1);
  assert.equal(person(await web.view()).blocked,true);
  assert.equal(await qq.scan(),false);
  assert.equal(qq.ready(),false);
  assert.equal((await web.summary()).counts.active,0);
});
test("same-process replacement retains its own receipt when the old module stops",async t=>{
  const {qq,web,gate,scan}=await live(t);
  const newer=gate();
  await scan(newer);
  await qq.stop();
  assert.equal((await web.summary()).counts.active,1);
  await newer.stop();
  assert.equal((await web.summary()).counts.active,0);
  assert.equal((await web.summary()).runtime.connected,false);
});
test("immediate hot replacement never races a delayed receipt revocation",async t=>{
  const {qq,web,gate,scan}=await live(t);
  let current=qq;
  for(let i=0;i<8;i++){
    current.stop();
    assert.equal((await web.summary()).runtime.connected,false);
    const next=gate();
    await scan(next);
    current.stop();
    assert.equal((await web.summary()).runtime.applied,true);
    current=next;
  }
});
test("group and member opt-out gates, lab epoch, allowlist and parent feature restrictions",async t=>{
  const {get,put,web}=setup(t);
  for(const [file,patch]of [
    ["h",v=>v.enabled=false],["h",v=>v.perGroup={[a.key]:{enabled:false}}],["h",v=>v.perGroup={[a.key]:{mood:false}}],
    ["h",v=>v.optOut={[X.toLowerCase()]:["all"]}],["f",v=>v.optOut={[X]:["all"]}],
    ["gate",v=>v.selfOptOut[X]=["hl:all"]],["f",v=>v.jealousy={otherBots:[{id:X}]}],
    ["lab",v=>v.settings.enabled=false],["lab",v=>v.settings.groups=[]],
    ["lab",v=>v.settings.features.preference.enabled=false],["lab",v=>v.settings.features.relationship.probability=0],
    ["lab",v=>v.overrides[a.person]={epoch:0,optOut:true,relationship:"auto"}],
    ["lab",v=>v.overrides[a.person]={epoch:0,optOut:false,relationship:"tech"}],
    ["lab",v=>v.overrides[a.person]={epoch:5,optOut:false,relationship:"auto"}],
  ]) {
    const old=get(file),next=get(file);patch(next);put(file,next);
    await assert.rejects(web.change(body()),status(403));
    await assert.rejects(web.change(body(0,"preview")),status(403));
    put(file,old);
  }
  await web.change(body());const h=get("h");h.enabled=false;put("h",h);
  assert.equal(person(await web.view()).blocked,true);
  await assert.rejects(web.change(body(1,"set",a,{...enabled,enabled:false,emotionMinutes:60})),status(403));
  await web.change(body(1,"set",a,{...enabled,enabled:false}));
  assert.equal(person(await web.view()).settings.enabled,false);
  await web.change(body(2,"forget"));
});
test("gateway disabled and unauthenticated event paths leave the ledger untouched",async t=>{
  const x=await live(t),{gate,qq,signature}=x;
  const before=signature(),ev=reply();
  const none=gate({isAuthorized:null});
  assert.equal(await none.scan(),false);assert.equal(none.ready(),false);
  for(const patch of [
    {admitted:false},{ordinary:false},{addressed:false},{guarded:true},{quoted:true},{ownText:false},
    {kind:"private"},{group:B},{sender:Y},{sessionKey:b.sessionKey},{sessionKey:"agent:main:main"},
    {person:a2.person},{id:"raw"},{id:0},{labEpoch:1},{sender:X.toLowerCase()},{text:""},{forwarded:true},{mergedMessages:[]},{accountId:"other"},
  ])assert.deepEqual(qq.before({...ev,...patch}),{hint:"",token:null},JSON.stringify(patch));
  const token=qq.before(ev).token;assert.ok(token);
  assert.equal(qq.current({}),false);
  for(const patch of [{...ack(ev),delivered:false},{...ack(ev),text:"not allowed"},{...ack(ev),stage:"before"},ack(reply(a2)),ack(reply(a,example,"wrong"))]){
    assert.equal(await qq.confirmed(patch,token),false);
  }
  assert.deepEqual(signature(),before);
  x.data.allowed=false;
  assert.equal(await qq.confirmed(ack(ev),token),false);
  assert.equal(qq.before(ev).token,null);
  assert.deepEqual(signature(),before);
});
test("revoking authority retires pre-existing hints and final receipts",async t=>{
  const {qq,one,data}=await live(t);
  await one(reply());
  const ev=reply(a,"晚上好","before-block"),p=qq.before(ev);
  assert.ok(p.hint && qq.current(p.token));
  data.allowed=false;assert.equal(qq.current(p.token),false);
  data.allowed=true;assert.equal(qq.current(p.token),false);
  assert.equal(await qq.confirmed(ack(ev),p.token),false);
});
test("individual upstream flags are discoverable and correctable without enabling another group",async t=>{
  const {get,put,web}=await live(t);
  const lab=get("lab");lab.settings.features.preference.probability=0;put("lab",lab);
  const old=person(await web.view());assert.equal(old.blocked,false);assert.equal(old.active,false);
  assert.ok(old.configured);assert.match(old.unavailable.preference,/记住口味/);
  assert.equal(person(await web.view(),b).configured,false);
  const summary=await web.summary();
  assert.equal(summary.counts.enabled,1);assert.equal(summary.eligible.relationship,0);
  await web.change(body(1,"set",a,{...enabled,preference:false}));
  assert.equal((await web.summary()).eligible.relationship,1);
  assert.equal((await web.summary()).eligible.preference,0);
  assert.equal(person(await web.view(),b).settings.enabled,false);
});
test("older tickets cannot learn after an edit, stop or expiration",async t=>{
  const {qq,web,scan,data,has}=await live(t);
  const ev=reply(),token=qq.before(ev).token;
  await web.change(body(1,"set",a,{...enabled,enabled:false}));
  assert.equal(qq.current(token),false);
  assert.equal(qq.before(ev).token,null);
  assert.equal(await qq.confirmed(ack(ev),token),false);
  assert.equal((await web.view()).runtime.applied,false);
  await scan(qq);
  assert.equal(qq.ready(),false);
  await web.change(body(2));
  await scan(qq);
  const expired=qq.before(ev).token;
  data.at+=11*60000;
  assert.equal(qq.current(expired),false);
  assert.equal(await qq.confirmed(ack(ev),expired),false);
  assert.equal(has("ledgers"),false);
});
test("owner reset, individual forget, asynchronous erasure and re-enable do not revive data",async t=>{
  const {qq,one,data,web,scan,has,get}=await live(t);
  await one(reply());
  data.at++;
  await one(reply(a,"我今天好开心","mood"));
  assert.equal(person(await web.view()).view.mood.kind,"bright");
  const first=person(await web.change(body(1,"reset"))).view;
  assert.equal(first.turns,0);assert.equal(first.preferences.length.value,"brief");assert.equal(first.mood.kind,"bright");
  await scan(qq);
  const second=person(await web.change(body(2,"clearPreferences"))).view;
  assert.equal(second.preferences.length.value,"auto");assert.equal(second.mood.kind,"bright");
  await scan(qq);
  const third=person(await web.change(body(3,"clearMood"))).view;
  assert.equal(third.mood,null);await scan(qq);
  assert.equal(get("ledgers",a.person+".json").state.mood,null);
  data.at++;
  await one(reply(a,example,"late"));
  const stale=qq.before(reply(a,"好呀","already"));
  await web.change(body(4,"forget"));
  assert.equal(qq.current(stale.token),false);
  assert.equal(person(await web.view()).recordedAt,null);
  assert.equal(has("ledgers",a.person+".json"),true);
  await web.change(body(5));
  assert.equal(person(await web.view()).view.turns,0);
  await scan(qq);
  assert.equal(has("ledgers",a.person+".json"),false);
  assert.equal(qq.before(reply(a,"好呀","again")).hint,"");
});
test("lab epoch rotation blocks all old state but allows owner erasure",async t=>{
  const {qq,one,data,web,scan,get,put,has}=await live(t);
  await one(reply());
  const lab=get("lab");lab.overrides[a.person]={epoch:1,optOut:false,relationship:"auto"};put("lab",lab);
  const seen=get("observed");seen.people[a.person].epoch=1;put("observed",seen);
  const m=person(await web.view());
  assert.equal(m.stale,true);assert.equal(m.configured,true);assert.equal(m.settings.enabled,false);
  assert.equal(m.view.turns,0);assert.equal(m.recordedAt,null);
  assert.equal(qq.before({...reply(),labEpoch:1}).token,null);
  data.at+=5;
  const erased=person(await web.change(body(1,"forget")));
  assert.equal(erased.stale,false);assert.equal(erased.configured,false);
  await scan(qq);
  assert.equal(has("ledgers",a.person+".json"),false);
});
test("an expired short mood stays expired on immediate extension before any gateway scan",async t=>{
  const {qq,one,data,web,scan}=await live(t);
  await one(reply(a,"我今天好开心","old"));
  data.at+=6*60000;
  let m=person(await web.change(body(1,"set",a,{...enabled,emotionMinutes:5})));
  assert.equal(m.view.mood,null);
  m=person(await web.change(body(2)));
  assert.equal(m.view.mood,null);
  await scan(qq);
  assert.equal(person(await web.view()).view.mood,null);
  await one(reply(a,"我今天好开心","new"));
  assert.equal(person(await web.view()).view.mood.until,data.at+30*60000);
});
test("a series of shortened then extended mood windows never revives the earlier mood",async t=>{
  const {qq,one,data,web,scan}=await live(t);
  await one(reply(a,"我今天好开心","mood"));
  for(const [i,duration] of [7,90,5,40].entries()){
    data.at+=2000;
    const changed=person(await web.change(body(i+1,"set",a,{...enabled,emotionMinutes:duration})));
    assert.equal(changed.view.mood.until,start+(i<2?7:5)*60000);
  }
  data.at=start+6*60000;
  await scan(qq);
  assert.equal(person(await web.view()).view.mood,null);
});
test("concurrent confirmations never overwrite an adjacent accepted update",async t=>{
  const {qq,web}=await live(t);
  const rounds=Array.from({length:12},(_,n)=>reply(a,"普通聊天","event"+n));
  const tokens=rounds.map(e=>qq.before(e).token);
  const done=await Promise.all(rounds.map((ev,i)=>qq.confirmed(ack(ev),tokens[i])));
  assert.equal(done.filter(Boolean).length,12);
  assert.equal(person(await web.view()).view.turns,12);
  const e=reply(a,"普通聊天","duplicate");
  const r1=qq.before(e),r2=qq.before(e);
  const results=await Promise.all([qq.confirmed(ack(e),r1.token),qq.confirmed(ack(e),r2.token)]);
  assert.deepEqual(results,[true,false]);
  assert.equal(person(await web.view()).view.turns,13);
});
test("manual overrides, persisted pause and independent actors",async t=>{
  const {web,qq,one,scan}=await live(t);
  await one(reply());await web.change(body(1,"set",b));await scan(qq);
  await one(reply(b,"我喜欢详细的回复","another"));
  const custom={...enabled,overrides:{...enabled.overrides,length:"detail"}};
  await web.change(body(2,"set",a,custom));await scan(qq);
  const view=await web.view();
  assert.equal(person(view).view.preferences.length.source,"manual");
  assert.equal(person(view,b).view.preferences.length.source,"learned");
  assert.equal(person(view,b).view.preferences.length.value,"detail");
  await web.change(body(3,"set",a,{...enabled,preference:false}));await scan(qq);
  await one(reply(a,"我喜欢详细的回复","ignored"));
  await web.change(body(4,"set",a,enabled));await scan(qq);
  assert.equal(person(await web.view()).view.preferences.length.value,"brief");
  await web.change(body(5,"forget"));await scan(qq);
  assert.equal(person(await web.view(),b).view.turns,1);
});
test("unreadable controls, oversized or linked state, unsupported schema do not get overwritten",async t=>{
  const {put,has,get,loc,web,qq}=await live(t);
  const old=get("cfg");
  for(const value of ["invalid","x".repeat(65537),{...old,version:7},{...old,raw:example}]){
    put("cfg",value);
    await assert.rejects(web.view(),status(503));
    await assert.rejects(web.change(body(1)),status(503));
    assert.equal(await qq.scan(),false);
    assert.equal(qq.ready(),false);
    assert.equal(has("ledgers"),false);
  }
  put("cfg",old);fs.linkSync(loc("cfg"),loc("second.json"));
  await assert.rejects(web.change(body(1)),status(503));
  assert.equal(await qq.scan(),false);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createSettingsHealth,settingsActivity} from "../settings-health.mjs";
import {makePersonaRuntime} from "../persona-runtime.mjs";
import {createPersonaEvidence} from "../persona-evidence.mjs";
import {createConversationLab, defaults, hash} from "../conversation-lab.mjs";
import {createOpinionService} from "../opinion-store.mjs";

const now=Date.parse("2026-01-15T04:00:00Z");
const key=i=>"group:"+String(i).padStart(32,"a");
const id=i=>key(i).slice(6).toUpperCase();
const enabled=()=>({
  version:1,updatedAt:now-300000,enabled:true,
  c2c:{enabled:true},c2cProactive:{enabled:true,dailyCap:1,checkEveryMin:30},
  proactive:{mode:"heartbeat",triggerProbability:1,perGroupDailyCap:1,heartbeatIntervalMin:25},perGroup:{}
});
const ok=(extra={})=>({version:1,scannedAt:now-10000,checkedAt:now-15000,available:true,
  reason:"delivered",executed:true,hinted:true,platformAttempted:true,sent:true,...extra});
const extract=(data,kind,name)=>data.rows.find(r=>r.kind===kind && (!name || r.name===name));
const absent=r=>[r.triggered,r.hinted,r.attempted,r.sent].every(value=>value===null);
function setup(t) {
  const root=fs.realpathSync(os.tmpdir());
  const dir=fs.mkdtempSync(path.join(root,"health-fixture-"));
  t.after(()=>{
    assert.equal(fs.realpathSync(dir),dir);
    assert.equal(path.dirname(dir),root);
    for(const f of fs.readdirSync(dir)){
      assert(fs.lstatSync(path.join(dir,f)).isFile());
      fs.unlinkSync(path.join(dir,f));
    }
    fs.rmdirSync(dir);
  });
  const file=(name,value,mtime=now-250000)=>{
    const p=path.join(dir,name);
    fs.writeFileSync(p,JSON.stringify(value));
    fs.utimesSync(p,new Date(mtime),new Date(mtime));
  };
  const s={
    human:enabled(),
    at:now,dir,
    instance:{pid:8,startedAt:now-700000},clock:()=>s.at,
    members:[{key:key(1),name:"范围一"},{key:key(2),name:"范围二"}],
    gate:{scenes:{version:1,scannedAt:now-10000,exists:false,valid:true,updatedAt:0,supportedGroups:[key(1),key(2)]},
      groups:{[key(1)]:{hbStatus:ok()},[key(2)]:{hbStatus:ok({reason:"quiet_hours",sent:false,executed:false,platformAttempted:false,hinted:false})}}},
    direct:{pro:{hbStatus:ok({reason:"silent",platformAttempted:false,sent:false})}},
    run:{
      live:{gateInstalled:true,lastHintAt:now-1000},logSource:{complete:true},
      features:{followup:{enabled:true,fired:{n7:2,last:now-22000}}},
      c2c:{ownerConfigured:true,installed:true,optedOut:false,proactive:{exitKnown:true,optedOut:false},features:{}}
    },
    social:{version:1,revision:3,ready:true,runtime:{connected:true,readAt:now-9000,revision:3,applied:true},
      counts:{members:5,enabled:3,active:2,relationship:3,preference:2,emotion:0}}
  };
  s.persist=()=>{
    file("humanlike.json",s.human);
    file("gate-state.json",s.gate);
    file("c2c-state.json",s.direct);
  };
  s.persist();
  // The injected summary declares an active reader. Back it with an on-disk
  // acknowledgement so the final consistency check sees that same reader.
  file("social-ack.json",{version:1,pid:s.instance.pid,readAt:s.social.runtime.readAt,
    revision:s.social.revision,instance:"a".repeat(64),digest:"b".repeat(64)});
  const deps={dir,gatewayStart:()=>s.instance,listGroups:()=>s.members,now:s.clock};
  const ev=s.ev=createPersonaEvidence(deps);
  const lab=s.lab=createConversationLab({...deps,humanlike:()=>s.human,groups:()=>s.members.map(x=>({id:x.key.slice(6),name:x.name})),installed:()=>true});
  const opinion=createOpinionService({...deps,humanlike:()=>s.human,installed:()=>true});
  const get=(name)=>"GET /api/fun/"+name;
  const routes=s.routes={
    [get("humanlike")]:()=>({stored:s.human,params:s.human,consumers:true,c2cConsumers:true}),
    [get("params")]:()=>({stored:{version:1},params:{enabled:false},consumers:true}),
    [get("humanlike/runtime")]:()=>ev.runtime(structuredClone(s.run),s.human),
    [get("group-scenes")]:()=>ev.scenes(),
    [get("conversation-lab")]:()=>lab.view(),
    [get("voice-tts")]:()=>({stored:{version:1,updatedAt:now-230000},params:{provider:"fish",fish:{model:"s3-pro",referenceId:id(3)}},keyPresent:true}),
    [get("opinions")]:()=>opinion.view(),
    ["POST /api/fun/voice-tts/set"]:()=>assert.fail("unexpected write")
  };
  s.opts={...deps,routes,social:()=>s.social};
  s.check=createSettingsHealth(s.opts).view;
  s.group=async (n=1)=>extract(await s.check(),"heartbeat",s.members[n-1].name);
  s.file=file;
  s.enableLab=()=>{
    const cfg=defaults();
    cfg.groups=[id(1),id(2)];cfg.enabled=cfg.private=true;
    lab.save({revision:0,settings:cfg,confirm:true});
    const p=path.join(dir,"conversation-lab.json");
    fs.utimesSync(p,new Date(now-240000),new Date(now-240000));
  };
  return s;
}

test("new page verifies each stage using the same evidence service as the interactive cards",async t=>{
  const s=setup(t);
  const snapshot=fs.readdirSync(s.dir).map(f=>fs.readFileSync(path.join(s.dir,f)));
  const data=await s.check();
  assert.equal(data.version,1);
  assert.deepEqual(data.issues,[]);
  assert.equal(data.gatewayStartedAt,s.instance.startedAt);
  assert.equal(extract(data,"human").triggered,true);
  assert.equal(extract(data,"human").read,null);
  assert.equal(extract(data,"fun").saved,"default");
  assert.equal(extract(data,"fun").state,"off");
  const a=extract(data,"heartbeat","范围一"),b=extract(data,"heartbeat","范围二");
  assert.equal(a.savedAt,s.human.updatedAt);
  assert.equal(a.read,null);
  assert.equal(a.triggered,true);
  assert.equal(a.hinted,true);
  assert.equal(a.attempted,true);
  assert.equal(a.sent,true);
  assert.equal(b.triggered,false);
  assert.equal(b.sent,false);
  assert.match(b.note,/安静/);
  const privateRow=extract(data,"heartbeat","主人私聊");
  assert.equal(privateRow.triggered,true);
  assert.equal(privateRow.hinted,true);
  assert.equal(privateRow.attempted,false);
  assert.equal(privateRow.sent,false);
  assert.match(privateRow.note,/保持安静/);
  const voice=extract(data,"voice");
  assert.match(voice.note,/s3-pro$/);
  assert(absent(voice));
  assert.equal(voice.read,null);
  assert.equal(extract(data,"opinion").state,"off");
  assert.equal(extract(data,"social").read,true);
  assert(absent(extract(data,"social")));
  assert.deepEqual(snapshot,fs.readdirSync(s.dir).map(f=>fs.readFileSync(path.join(s.dir,f))));
  const json=JSON.stringify(data);
  for(const forbidden of [id(1),key(1),id(3),s.dir,"referenceId","keyPresent","triggerProbability","activation","sessionKey"])
    assert(!json.includes(forbidden));
});

test("save a real scene, refresh in a new reader, then require an exact gateway scan",async t=>{
  const s=setup(t),read=async()=>extract(await createSettingsHealth(s.opts).view(),"scene","范围一");
  const before=await read();
  assert.equal(before.read,true);
  assert.equal(before.saved,"default");
  const view=await s.ev.scenes();
  const changed=await s.ev.save({confirm:true,revision:view.revision,key:key(1),mode:"mention",night:false,quietMinutes:0});
  assert.equal(changed.changed,true);
  s.at+=5000;
  let row=await read();
  assert.equal(row.read,false);
  assert.equal(row.saved,"saved");
  assert.match(row.note,/点名/);
  assert(absent(await s.group()));
  s.gate.scenes={...s.gate.scenes,exists:true,updatedAt:changed.updatedAt,scannedAt:s.at};
  s.persist();
  row=await read();
  assert.equal(row.read,true);
  assert.equal(row.readAt,s.at);
  assert.equal((await s.group()).state,"blocked");
  s.instance={pid:9,startedAt:s.at+1};
  s.at+=1000;
  assert.equal((await read()).read,null);
  assert(absent(await s.group()));
});

test("assignment is tied to the original group key even when names collide",async t=>{
  const s=setup(t);s.members[1].name=s.members[0].name;
  s.enableLab();
  const who=hash("member-two");
  const item={id:who,key:"style",reason:"日常闲聊",at:now-1000,epoch:0};
  s.file("conversation-observed.json",{
    version:1,at:now-1000,recent:[item],
    people:{[who]:{at:now-1000,alias:hash("another-name"),group:id(2),inferred:"new",epoch:0}}
  });
  const data=await s.check();
  const first=extract(data,"lab","范围一"),second=extract(data,"lab","范围一 · 2");
  assert.equal(first.triggered,null);
  assert.equal(second.triggered,true);
  assert.equal(second.read,null);
  assert.match(second.note,/15 项/);
  assert(!JSON.stringify(data).includes(who));
  assert(!JSON.stringify(data).includes(item.reason));
  const reversed=await (async()=>{s.members.reverse();return s.check()})();
  assert.equal(reversed.rows.find(r=>r.kind==="lab" && r.scope===second.scope).triggered,true);
  s.lab.person({confirm:true,revision:1,action:"reset",id:who});
  fs.utimesSync(path.join(s.dir,"conversation-lab.json"),new Date(now-500),new Date(now-500));
  const reset=await s.check();
  assert.equal(reset.rows.find(r=>r.kind==="lab" && r.scope===second.scope).triggered,null);
});

test("private and group labs honor scope restrictions and disabled probabilities",async t=>{
  const s=setup(t);s.enableLab();
  s.human.perGroup[key(2)]={enabled:false};s.persist();
  const pre=await s.check();
  assert.equal(extract(pre,"lab","范围一").state,"ready");
  assert.equal(extract(pre,"lab","范围二").state,"blocked");
  assert.equal(extract(pre,"lab","主人私聊").state,"unknown");
  const cfg=s.lab.view();
  for(const f of Object.values(cfg.settings.features))f.probability=0;
  s.lab.save({confirm:true,revision:cfg.revision,settings:cfg.settings});
  const post=await s.check();
  assert.equal(extract(post,"lab","范围一").state,"blocked");
  assert.match(extract(post,"lab","范围一").note,/概率/);
  assert.equal(extract(post,"lab","范围一").revision,2);
});

for(const [label,changes] of [
  ["old scanner",{scannedAt:now-7200000,checkedAt:now-7200000}],
  ["old policy",{checkedAt:now-320000}],
  ["check exactly at save",{checkedAt:now-300000}],
  ["future check",{checkedAt:now+2,scannedAt:now+1}],
  ["unavailable",{available:false}],
  ["scanner only",{checkedAt:null}],
  ["impossible clock",{checkedAt:now-1000,scannedAt:now-30000}],
  ["inactive",{reason:"disabled"}]
]) test("withholds heartbeat stages for "+label,async t=>{
  const s=setup(t);
  Object.assign(s.gate.groups[key(1)].hbStatus,changes);s.persist();
  assert(absent(await s.group()));
});

for(const [label,changes,sent,note] of [
  ["missing receipt",{sent:undefined},null,/待核对/],
  ["explicit receipt with contradictory submit flag",{platformAttempted:false},null,/待核对/],
  ["contradictory execution",{executed:false},null,/矛盾/],
  ["legacy completed",{reason:"completed",platformAttempted:undefined},true,/确认/],
  ["legacy unconfirmed cause",{reason:"completed",sent:false,platformAttempted:false},false,/具体原因/],
  ["new failure before send",{reason:"failed",sent:false,platformAttempted:false},false,/提交给 QQ 前/],
  ["unconfirmed",{reason:"unconfirmed",sent:false},null,/待核对/],
  ["pending",{reason:"pending",sent:false},null,/等待执行/],
  ["silent without a receipt",{reason:"silent",sent:null,platformAttempted:false},null,/安静/]
]) test("receipt semantics for "+label,async t=>{
  const s=setup(t);
  Object.assign(s.gate.groups[key(1)].hbStatus,changes);s.persist();
  const r=await s.group();
  assert.equal(r.sent,sent);assert.match(r.note,note);
});

for(const [label,change] of [
  ["master off",s=>s.human.enabled=false],
  ["group excluded",s=>s.human.perGroup[key(1)]={enabled:true,proactive:false}],
  ["group out of scope",s=>s.gate.scenes.supportedGroups=[key(2)]],
  ["probability zero",s=>s.human.proactive.triggerProbability=0],
  ["group cap zero",s=>s.human.proactive.perGroupDailyCap=0],
  ["passive mode",s=>s.human.proactive.mode="passive"],
  ["new gateway",s=>s.instance={pid:12,startedAt:now-5000}],
  ["new human settings",s=>s.human.updatedAt=now-1000],
  ["gateway unavailable",s=>s.instance=null]
]) test("no inherited active result after "+label,async t=>{
  const s=setup(t);
  change(s);s.persist();
  assert(absent(await s.group()));
});

test("a switch during lookup discards all process-bound evidence",async t=>{
  const s=setup(t);
  const changing=createSettingsHealth({...s.opts,gatewayStart:(()=>{let pid=7;return ()=>({pid:pid++,startedAt:now-450000})})()});
  const data=await changing.view();
  assert.equal(data.gatewayStartedAt,null);
  assert(data.rows.every(r=>r.read===null && absent(r)));
  assert(data.issues.length>=1);
});

test("concurrent save cannot join old in-flight requests or show stale execution",async t=>{
  const s=setup(t);
  const original=s.routes["GET /api/fun/humanlike/runtime"];
  const started=Promise.withResolvers(),unblock=Promise.withResolvers();
  let first=true;
  s.routes["GET /api/fun/humanlike/runtime"]=async()=>{
    const old=await original();
    if(first){first=false;started.resolve();await unblock.promise;}
    return old;
  };
  const old=s.check();
  await started.promise;
  s.human.updatedAt=now-10;s.human.proactive.triggerProbability=0;
  s.file("humanlike.json",s.human,now-10);
  assert.equal((await s.group()).state,"blocked");
  unblock.resolve();
  const outdated=await old;
  assert.equal(extract(outdated,"human").saved,"unknown");
  assert(outdated.issues.some(x=>x.includes("修改")));
  assert(absent(extract(outdated,"heartbeat","范围一")));
});

test("an offline route degrades independently; raw error, session ID and keys never appear",async t=>{
  const s=setup(t);
  s.routes["GET /api/fun/params"]=()=>{throw new Error("DO_NOT_EXPOSE");};
  s.members[0].name="group:"+id(2);
  s.members[1].name="123456789";
  s.routes["GET /api/fun/voice-tts"]=()=>({stored:{version:1},params:{provider:"fish",fish:{model:"s3-pro-free"}},keyPresent:false});
  const check=await s.check();
  assert.equal(extract(check,"voice").state,"blocked");
  assert.equal(extract(check,"fun").state,"unknown");
  assert.equal(extract(check,"scene").read,true);
  for(const v of ["DO_NOT_EXPOSE",id(2),"123456789"])assert(!JSON.stringify(check).includes(v));
});

test("an unreadable scene file cannot be reported as a default or applied",async t=>{
  const s=setup(t);
  s.file("group-scenes.json",{wrong:1});
  const data=await s.check();
  assert.equal(extract(data,"scene").saved,"unknown");
  assert.equal(extract(data,"scene").read,null);
  assert(absent(extract(data,"heartbeat","范围一")));
});

test("private daily cap, exit and paused status take precedence over historical sends",async t=>{
  const s=setup(t);
  const get=async()=>extract(await s.check(),"heartbeat","主人私聊");
  s.human.c2cProactive.dailyCap=0;
  assert.match((await get()).note,/上限/);
  s.human.c2cProactive.dailyCap=1;
  s.run.c2c.proactive.optedOut=true;
  assert.match((await get()).note,/退出/);
  s.run.c2c.proactive.optedOut=false;
  s.run.c2c.proactive.paused=true;
  const r=await get();
  assert(absent(r));assert.match(r.note,/暂停/);
});

test("social versions prove reads alone, unavailable member lists do not mean disabled",async t=>{
  const s=setup(t),get=async()=>extract(await s.check(),"social");
  s.social.runtime.revision=2;
  assert.equal((await get()).read,null);
  s.social.runtime.applied=false;
  assert.equal((await get()).read,false);
  s.social.runtime.connected=false;
  assert.equal((await get()).read,null);
  s.social.ready=false;s.social.counts.relationship=0;
  assert.equal((await get()).state,"unknown");
  s.social.ready=true;
  assert.equal((await get()).state,"off");
});

test("without a snapshot there are no enabled or falsely reported stages",async()=>{
  const out=await createSettingsHealth({routes:{}}).view();
  assert(out.rows.length>=6 && out.issues.length>=6);
  assert(out.rows.every(r=>r.state==="unknown" && r.read===null && absent(r)));
  assert.equal(out.rows.filter(r=>r.kind==="social").length,3);
});

test("a public installation without an owner never inherits private activity",async t=>{
  const s=setup(t);
  s.enableLab();
  s.run.c2c.ownerConfigured=false;
  s.routes["GET /api/fun/opinions"]=()=>({revision:0,enabled:true,installed:true,available:true});
  const output=await s.check();
  const privateRows=output.rows.filter(r=>r.scope==="private");
  assert.deepEqual(privateRows.map(r=>r.kind),["private","heartbeat","lab","opinion"]);
  assert(privateRows.every(r=>r.state==="unknown" && absent(r)));
  assert.equal(extract(output,"heartbeat","范围一").sent,true);
});

test("installed switches alone never confirm an absent gateway or group plugin",async t=>{
  const s=setup(t);
  s.enableLab();
  const cold=await createSettingsHealth({...s.opts,gatewayStart:()=>null}).view();
  assert(cold.rows.every(r=>r.state!=="ready" && r.read===null && absent(r)));
  s.run.live.gateInstalled=false;
  s.social.eligible={relationship:1,preference:1,emotion:0};
  s.routes["GET /api/fun/params"]=()=>({stored:{version:1},params:{enabled:true,gag:{enabled:true}},consumers:true});
  const data=await s.check();
  for(const kind of ["human","fun","lab","heartbeat","social"]) {
    const row=extract(data,kind,["lab","heartbeat"].includes(kind)?"范围一":undefined);
    assert.equal(row.state,"unknown",kind);
    assert(absent(row));
  }
});

test("social defaults need an adapter receipt before the public view can confirm them",async t=>{
  const s=setup(t);
  s.social.revision=0;
  s.social.counts={relationship:0,preference:0,emotion:0};
  s.social.runtime={connected:false,applied:false};
  const rows=async()=>(await s.check()).rows.filter(r=>r.kind==="social");
  assert((await rows()).every(r=>r.state==="unknown" && r.read===null));
  s.social.runtime={connected:true,applied:true,readAt:now-9000,revision:0};
  assert((await rows()).every(r=>r.state==="off" && r.read===true && absent(r)));
});

test("unconfigured speech credentials and voice reference are checked independently",async t=>{
  const s=setup(t);
  const route="GET /api/fun/voice-tts";
  for (const referenceId of ["",null,"unconfigured"]) {
    s.routes[route]=()=>({stored:{version:1},keyPresent:true,params:{provider:"fish",fish:{model:"s3-pro-free",referenceId}}});
    assert.equal(extract(await s.check(),"voice").state,"unknown");
  }
  s.routes[route]=()=>({stored:{version:1},params:{provider:"fish",fish:{model:"s3-pro-free",referenceId:id(3)}}});
  assert.equal(extract(await s.check(),"voice").state,"unknown");
  s.routes[route]=()=>({stored:{version:1},keyPresent:true,params:{provider:"fish",fish:{model:"s3-pro-free",referenceId:id(3)}}});
  const row=extract(await s.check(),"voice");
  assert.equal(row.state,"ready");
  assert.match(row.note,/s3-pro-free/);
  assert(absent(row));
  assert(!JSON.stringify(row).includes(id(3)));
});

function procFixture(s) {
  // Synthetic procfs. Use the production sampler without looking at real processes.
  const aux=Buffer.alloc(48);
  const width=["ia32","arm","mips","mipsel","ppc"].includes(process.arch)?4:8;
  const put=(n,i)=>width===4?aux["writeUInt32"+os.endianness()](n,i):aux["writeBigUInt64"+os.endianness()](BigInt(n),i);
  put(17,0);put(100,width);
  const pid=9055, group="/user.slice/user-44.slice/user@44.service/app.slice/openclaw-gateway.service";
  const mock={tick:70000,drift:0.01,reads:[],pid},prefix="/proc/"+pid;
  const readFile=async f=>{
    mock.reads.push(f);
    if(f==="/proc/self/auxv")return aux;
    if(f==="/proc/uptime") {
      const prevs=mock.reads.filter(x=>x===f).length-1;
      return (1400+prevs*mock.drift).toFixed(2)+" 1100.00\n";
    }
    if(f==="/sys/fs/cgroup"+group+"/cgroup.procs")return String(pid)+"\n";
    if(f===prefix+"/stat")return pid+" (MainThread) S 1 "+"0 ".repeat(17)+mock.tick+" 0\n";
    if(f===prefix+"/cgroup")return "0::"+group+"\n";
    throw Error("not included");
  };
  mock.opts={...s.opts,gatewayUrl:"ws://127.0.0.1:12345",gatewayPid:()=>mock.pid,procOptions:{uid:44,pid:92,readFile}};
  return mock;
}

test("real gateway sampler allows rounded uptime drift only with matching PID and exact start ticks",async t=>{
  const s=setup(t), proc=procFixture(s);
  const result=await createSettingsHealth(proc.opts).view();
  assert.equal(result.gatewayStartedAt,s.instance.startedAt);
  assert.equal(extract(result,"heartbeat","范围一").sent,true);
  assert.equal(extract(result,"scene","范围一").read,true);
  assert.equal(proc.reads.filter(f=>f==="/proc/uptime").length,2);
  assert(!proc.reads.some(f=>/environ|cmdline|memory|boot_id/.test(f)));
});

test("real gateway sampler catches PID reuse when both wall-clock estimates happen to match",async t=>{
  const s=setup(t),proc=procFixture(s);
  const old=s.routes["GET /api/fun/params"];
  s.routes["GET /api/fun/params"]=()=>{proc.tick++;return old();};
  const out=await createSettingsHealth(proc.opts).view();
  assert.equal(out.gatewayStartedAt,null);
  assert(out.rows.every(r=>r.read===null && absent(r)));
});

test("real gateway sampler rejects a different Live PID and non-local gateway",async t=>{
  const s=setup(t),proc=procFixture(s);
  proc.pid++;
  const old=await createSettingsHealth(proc.opts).view();
  assert.equal(old.gatewayStartedAt,null);
  proc.opts.gatewayUrl="wss://example.invalid";
  const remote=await createSettingsHealth(proc.opts).view();
  assert.equal(remote.gatewayStartedAt,null);
  assert(remote.rows.every(r=>r.read===null && absent(r)));
});

test("social scope availability and applied revision are independent of execution",async t=>{
  const s=setup(t),get=async()=>extract(await s.check(),"social");
  s.social.eligible={relationship:0,preference:1,emotion:0};
  const held=await get();
  assert.equal(held.state,"blocked");assert.equal(held.read,true);assert(absent(held));
  s.social.eligible.relationship=2;
  const allowed=await get();
  assert.equal(allowed.state,"ready");assert(absent(allowed));
  s.social.runtime.readAt=now-7200000;
  assert.equal((await get()).read,null);
});

test("unreadable member records cannot appear ready regardless of a valid policy receipt",async t=>{
  const s=setup(t);
  s.social.unreadable=1;
  s.social.eligible={relationship:0,preference:1,emotion:0};
  const result=await s.check();
  const rows=result.rows.filter(r=>r.kind==="social");
  assert.deepEqual(rows.map(v=>v.state),["blocked","attention","off"]);
  for(const row of rows.slice(0,2)) {
    assert.equal(row.read,true);assert(absent(row));
    assert.match(row.details.join(""),/无法读取/);
  }
  s.social.eligible.preference=s.social.counts.preference;
  const ready=(await s.check()).rows.filter(r=>r.kind==="social")[1];
  assert.equal(ready.state,"ready");
  assert.doesNotMatch(ready.details.join(""),/无法读取/);
});

test("a second save before a social receipt discards old evidence",async t=>{
  const s=setup(t);
  s.opts.social=async()=>{
    s.file("social-config.json",{version:1,revision:4},now-1);
    return s.social;
  };
  const out=await createSettingsHealth(s.opts).view();
  assert.equal(extract(out,"social").state,"unknown");
  assert.equal(extract(out,"social").read,null);
});

test("future header timestamps and mixed record versions cannot certify runtime activity",async t=>{
  const s=setup(t);
  s.human.updatedAt=now+500;
  const invalid=await s.check();
  assert.equal(extract(invalid,"human").state,"unknown");
  assert(absent(extract(invalid,"heartbeat","范围一")));
  s.human.updatedAt=now-300000;
  const original=s.routes["GET /api/fun/humanlike/runtime"];
  s.routes["GET /api/fun/humanlike/runtime"]=async()=>{
    const value=await original();
    value.heartbeat.settingsAt=now-310000;
    return value;
  };
  assert(absent(await s.group()));
});

test("approved scene coverage is limited to current gateway groups",async t=>{
  const s=setup(t);
  s.gate.scenes.supportedGroups=[key(1),key(3)];
  s.persist();
  const data=await s.check();
  assert.equal(extract(data,"scene","范围一").read,true);
  assert.equal(extract(data,"scene","范围二").read,null);
  assert.equal(extract(data,"scene","范围二").state,"blocked");
  assert.equal(data.rows.filter(r=>r.kind==="scene").length,2);
});

function voiceTest(t){
  const s=setup(t);
  const media={params:{version:1,updatedAt:now-55000,
    voice:{probability:0.25,enabled:true,defaultEnabled:false,perConversation:{[key(1)]:{enabled:true,probability:0.5}},
      tz:"Asia/Singapore",dailyLimit:5,cooldownReplies:4}},
    voiceToday:{configured:true,perConversation:{[key(1)]:{count:3,repliesSinceVoice:5,lastVoiceAt:now-20000}}}};
  s.routes["GET /api/stickers/params"]=()=>media;
  const read=createSettingsHealth({...s.opts,stickerDir:s.dir}).view;
  const get=async(n=1)=>extract(await read(),"voiceRules",s.members[n-1].name);
  return {s,media,voice:media.params.voice,stats:media.voiceToday.perConversation[key(1)],get};
}
test("activity belongs only to its group and never proves the model, playback or delivery",async t=>{
  const {get,voice,media}=voiceTest(t);
  const first=await get();
  assert.equal(first.triggered,true);
  assert.equal(first.sent,null);
  assert.equal(first.read,null);
  assert.match(first.note,/50%/);
  const second=await get(2);
  assert.equal(second.state,"off");
  assert(absent(second));
  media.params.updatedAt=now-15000;
  assert(absent(await get()));
  voice.enabled=false;
  assert.equal((await get()).state,"off");
});
test("explicit requests can bypass probability and cooldown but not daily cap, quiet hours or group exclusion",async t=>{
  const {get,voice,stats}=voiceTest(t);
  voice.perConversation[key(1)].probability=0;
  assert.equal((await get()).state,"blocked");
  voice.explicitRequestOverride=true;
  assert.equal((await get()).state,"ready");
  stats.count=5;
  assert.match((await get()).note,/已用完/);
  voice.dailyLimit=0;
  assert.equal((await get()).state,"ready");
  voice.quietHours=[{start:"11:00",end:"13:00"}];
  assert.match((await get()).note,/静默/);
  voice.quietHours=[{tz:"UTC",start:"23:30",end:"04:01"}];
  assert.match((await get()).note,/静默/);
  voice.quietHours[0].end="04:00";
  assert.equal((await get()).state,"ready");
  voice.perConversation[key(1)].enabled=false;
  assert.equal((await get()).state,"off");
});
test("cooldown counts remaining replies and a disabled voice policy returns to the model",async t=>{
  const {get,stats,media}=voiceTest(t);
  stats.repliesSinceVoice=1;
  assert.match((await get()).note,/冷却 3 条/);
  delete media.params.voice;
  assert.match((await get()).note,/模型决定/);
});
test("unsupported or missing route cannot be misrepresented as an enabled Fish route",async t=>{
  const s=setup(t);
  const get=s.routes["GET /api/fun/voice-tts"];
  s.routes["GET /api/fun/voice-tts"]=()=>({...get(),voiceRoute:{source:"unsupported"}});
  assert.equal(extract(await s.check(),"voice").state,"attention");
  s.routes["GET /api/fun/voice-tts"]=()=>null;
  assert.equal(extract(await s.check(),"voice").state,"unknown");
});

test("the timestamp helper only reads seven known last-event fields",()=>{
  const event={last:now-4000,count:5,get days(){throw Error("should not read totals")}};
  const summary=settingsActivity({"hint.grudge":event,"c2c.merge":event,"c2c.closing":{last:-8},
    get unexpected(){throw Error("must not iterate arbitrary counters")}});
  assert.equal(Object.keys(summary).length,7);
  assert.equal(summary.grudge,now-4000);
  assert.equal(summary.c2cMerge,now-4000);
  assert.equal(summary.c2cClosing,null);
  assert(!JSON.stringify(summary).includes("count"));
});

test("real runtime classifier supplies independent activity records without exposing state",async t=>{
  const s=setup(t);
  let hooks;
  const reader={onPersona(h){hooks=h;},status(){return {complete:true,status:"ready",lastLogAt:now-1000};},
    refresh:async()=>undefined};
  const runtime=makePersonaRuntime({funDir:s.dir,logs:reader,now:s.clock});
  hooks.event("[qq-group-followup-gate] fun hint 翻个旧账",now-10000,{uid:"a".repeat(24)});
  hooks.event("[qq-group-followup-gate] pc merge fixture",now-8000,{uid:"b".repeat(24)});
  const path="GET /api/fun/params";
  s.routes[path]=()=>({params:{enabled:true,grudge:{enabled:true}},stored:{updatedAt:now-50000},consumers:true});
  s.human.c2cMerge={enabled:true};
  s.run.c2c.features.c2cMerge={status:"active"};
  const check=createSettingsHealth({...s.opts,counters:()=>runtime._state().c}).view;
  const data=await check();
  assert.equal(extract(data,"fun").triggerAt,now-10000);
  assert.equal(extract(data,"private").triggerAt,now-8000);
  for (const kind of ["fun","private"]) {
    assert.equal(extract(data,kind).sent,null);
    assert.equal(extract(data,kind).read,null);
  }
  assert.doesNotMatch(JSON.stringify(data),/hint\.grudge|fixture|c2c\.merge|翻个旧账/);
  s.human.updatedAt=now-5000;
  const later=await check();
  assert(absent(extract(later,"fun")));assert(absent(extract(later,"private")));
});

test("inactive flags and partial logs cannot authorize even a fresh event",async t=>{
  const s=setup(t);
  const counters=()=>({"hint.grudge":{last:now-4000},"c2c.merge":{last:now-2000}});
  const check=createSettingsHealth({...s.opts,counters}).view;
  const off=await check();
  assert(absent(extract(off,"fun")));assert(absent(extract(off,"private")));
  s.routes["GET /api/fun/params"]=()=>({params:{enabled:true,grudge:{enabled:true}},stored:{updatedAt:now-50000},consumers:true});
  s.human.c2cMerge={enabled:true};
  s.run.c2c.features.c2cMerge={status:"active"};
  s.run.logSource.complete=false;
  const partial=await check();
  assert(absent(extract(partial,"fun")));assert(absent(extract(partial,"private")));
});

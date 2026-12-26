import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import { createConversationRuntime } from "../patches/qq-conversation-2026.12.3/conversation-runtime.mjs";
import {
  LAB, OBS, LIFE, MARK, defaults, createConversationLab, gateInstalled,
  settingsOf, blankObservations, hash, readConfig, writeFile,
} from "../conversation-lab.mjs";

const group = "A".repeat(32), other = "B".repeat(32), sender = "C".repeat(32);
const id = hash("qqbot/first/person"), privateId = hash("qqbot/private/person");
const at = Date.parse("2026-12-13T14:30:00+08:00");
const marker = "FIXTURE_DO_NOT_PROJECT_" + randomUUID();
const loaded = file => JSON.parse(fs.readFileSync(file, "utf8"));
const active = () => ({ ...defaults(), enabled:true, private:true, groups:[group] });
const confirmed = (settings=active(),revision=0) => ({ confirm:true, revision, settings });
const edit = (revision,extra={}) => ({ confirm:true, revision, id, action:"set", relationship:"banter", optOut:false, ...extra });
function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "hosino-lab-api-"));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  return dir;
}
function observations() {
  const person = { at, epoch:0, group, alias:hash(sender), inferred:"friend", text:marker, senderId:sender };
  const event = { at, epoch:0, id, key:"style", reason:"日常闲聊", raw:marker, senderId:sender };
  return {
    ...blankObservations(), at,
    people:{ [id]:person, [privateId]:{ ...person, at:at-1, group:null, inferred:"new" } },
    recent:[{...event,epoch:3}, {...event,key:"invalid"}, {...event,id:hash("missing")}, event],
  };
}
function setup(t) {
  const dir = sandbox(t);
  const feature = { enabled:true, c2c:{enabled:true} };
  let clock = at;
  const lab = createConversationLab({
    dir, humanlike:()=>feature, now:()=>clock, installed:()=>true,
    groups:()=>[{ id:group, name:"群原名" }, { id:other, name:"二群" }, { id:"bad", name:marker }],
    aliases:()=>({ ["agent:main:qqbot:group:"+group.toLowerCase()]:"一群", [sender.toLowerCase()]:"测试群友" }),
  });
  const config = path.join(dir,LAB), observed = path.join(dir,OBS), life = path.join(dir,LIFE);
  return { lab, dir, config, observed, life, feature, advance:delta=>{clock+=delta;} };
}

test("conversation settings start inactive, require explicit confirmation and reject concurrent writers", t => {
  const {lab,dir,config} = setup(t);
  const first = lab.view();
  assert.equal(first.revision,0);
  assert.equal(first.settings.enabled,false);
  assert.equal(first.settings.private,false);
  assert.deepEqual(first.settings.groups,[]);
  assert.deepEqual(first.status,{installed:true,observedAt:null,humanlike:true,privateEnabled:true,
    privateBlocked:false,privateOptOut:null,privateBlockedFeatures:[]});
  assert.deepEqual(fs.readdirSync(dir),[]);
  for (const confirm of [undefined,false,1,"true"]) {
    assert.throws(()=>lab.save({...confirmed(),confirm}),{http:400});
  }
  for (const revision of ["0",1,-1,null]) assert.throws(()=>lab.save(confirmed(active(),revision)),{http:409});
  assert.equal(fs.existsSync(config),false);
  const settings=active();
  settings.groups.push(other,group.toLowerCase());
  const saved=lab.save(confirmed(settings));
  assert.equal(saved.revision,1);
  assert.deepEqual(saved.settings.groups,[group,other]);
  assert.deepEqual(readConfig(dir).settings,saved.settings);
  assert.throws(()=>lab.save(confirmed()),{http:409});
  assert.equal(lab.view().revision,1);
  if (process.platform!=="win32") assert.equal(fs.statSync(config).mode & 0o777,0o600);
});

test("a failed projection never acknowledges or commits an unseen configuration revision", t => {
  const dir=sandbox(t);
  const lab=createConversationLab({dir,humanlike:()=>{throw Error("unavailable");}});
  assert.throws(()=>lab.save(confirmed()),/unavailable/);
  assert.equal(readConfig(dir).revision,0);
});

test("only a complete saved eight-feature profile upgrades in memory, keeping all new behavior off", t => {
  const {lab,dir,config}=setup(t);
  lab.save(confirmed());
  const cfg=readConfig(dir), list=Object.keys(cfg.settings.features);
  assert.equal(list.length,16);
  for (const k of list.slice(8)) delete cfg.settings.features[k];
  cfg.settings.features.style.probability=27;
  writeFile(config,cfg); const raw=fs.readFileSync(config);
  const view=lab.view();
  assert.equal(view.settings.features.style.probability,27);
  assert.ok(list.slice(8).every(k=>view.settings.features[k].enabled===false));
  assert.deepEqual(fs.readFileSync(config),raw);
  assert.throws(()=>lab.save(confirmed(cfg.settings,1)),{http:400});
  assert.equal(lab.save(confirmed(view.settings,1)).revision,2);
  delete cfg.settings.features.recall;writeFile(config,cfg);
  assert.throws(()=>lab.view(),{http:503});
});

test("behavior ranges and exact schemas reject partial, non-integer and unknown settings without writing", t => {
  const {lab,config}=setup(t);
  for (const [k,min,max] of [["emotionMinutes",5,1440],["interruptMs",200,2500],["closingMinutes",1,120]]) {
    for (const value of [min,max]) assert.equal(settingsOf({...active(),[k]:value})[k],value);
    for (const value of [min-1,max+1,min+.5,String(min)]) {
      assert.throws(()=>lab.save(confirmed({...active(),[k]:value})),{http:400});
    }
  }
  for (const [k,min,max] of [["probability",0,100],["cooldownMin",0,1440]]) {
    for (const value of [min,max,min-1,max+1,.5,"0",null]) {
      const settings=active();
      settings.features.recall[k]=value;
      if (value===min || value===max) assert.equal(settingsOf(settings).features.recall[k],value);
      else assert.throws(()=>lab.save(confirmed(settings)),{http:400});
    }
  }
  for (const modify of [
    s=>delete s.features.nook, s=>delete s.private, s=>s.enabled=1, s=>s.private="false",
    s=>s.extra=marker, s=>s.features.newFeature={}, s=>s.features.style.text=marker,
    s=>s.features.closing.enabled=null, s=>s.groups=[group.slice(1)], s=>s.groups=["z".repeat(32)],
    s=>s.groups=Array(101).fill(group), s=>s.groups=[42], s=>s.groups=group,
  ]) {
    const settings=active(); modify(settings);
    assert.throws(()=>lab.save(confirmed(settings)),{http:400});
  }
  assert.equal(fs.existsSync(config),false);
});

test("owner view uses aliases, filters unknown or stale events and never exposes source text, sender IDs or internal counters", t => {
  const {lab,observed}=setup(t);
  const state=observations();
  writeFile(observed,state);
  const view=lab.view();
  assert.equal(view.status.observedAt,at);
  assert.deepEqual(view.groups,[{id:group,name:"一群"},{id:other,name:"二群"}].map(g=>({...g,blocked:false,blockedFeatures:[]})));
  assert.equal(view.status.privateOptOut,false);
  assert.deepEqual(view.people[0],{id,at,scope:"一群",name:"测试群友",inferred:"friend",relationship:"auto",optOut:false});
  assert.equal(view.people[1].name,"主人");
  assert.equal(view.people[1].scope,"主人私聊");
  assert.equal(view.recent.length,1);
  assert.deepEqual(Object.keys(view.recent[0]).sort(),["at","key","reason","scope"]);
  assert.equal(view.recent[0].scope,"一群");
  for (const text of [marker,sender,hash(sender)]) assert.equal(JSON.stringify(view).includes(text),false);
  state.recent=[{...state.recent.at(-1),reason:marker}];
  writeFile(observed,state);
  assert.deepEqual(lab.view().recent,[]);
  state.recent=Array(50).fill({...state.recent.at(-1),reason:"日常闲聊"});
  writeFile(observed,state);
  assert.equal(lab.view().recent.length,32);
});

test("person overrides are scoped, reset preserves opt-out and stale observations cannot undo a change", t => {
  const {lab,observed,dir,config}=setup(t);
  writeFile(observed,observations());
  const original=fs.readFileSync(observed,"utf8");
  for (const extra of [{confirm:false},{id:hash("unknown")},{id:sender},{relationship:"admin"},{action:"forget"},{optOut:"false"}]) {
    assert.throws(()=>lab.person(edit(0,extra)),{http:400});
  }
  assert.equal(fs.existsSync(config),false);
  const v1=lab.person(edit(0));
  assert.equal(v1.people[0].relationship,"banter");
  assert.equal(v1.people[0].inferred,"friend");
  assert.equal(v1.people[1].relationship,"auto");
  assert.equal(v1.recent.length,1);
  assert.throws(()=>lab.person(edit(0,{optOut:true})),{http:409});
  const v2=lab.person(edit(1,{optOut:true}));
  assert.equal(v2.people[0].optOut,true);
  assert.equal(v2.people[0].inferred,"new");
  assert.deepEqual(v2.recent,[]);
  const v3=lab.person({confirm:true,revision:2,action:"reset",id});
  assert.equal(v3.people[0].relationship,"auto");
  assert.equal(v3.people[0].optOut,true);
  assert.equal(readConfig(dir).overrides[id].epoch,3);
  const resumed=lab.person(edit(3,{relationship:"tech",optOut:false}));
  assert.equal(resumed.people[0].optOut,false);
  assert.equal(resumed.people[0].inferred,"new");
  assert.equal(readConfig(dir).overrides[id].epoch,4);
  assert.equal(fs.readFileSync(observed,"utf8"),original);
  assert.ok(!fs.readFileSync(config,"utf8").includes(marker));
});

test("nook bridge exports only allowed private facts, throttles visits, fences stale state and never copies a note", t => {
  const {lab,dir,life,feature,advance}=setup(t);
  const snapshot={sleeping:true,period:"night",mood:{id:"asleep",reason:marker},diary:[{note:marker}],stats:{pet:2}};
  lab.noteNook("sleep",snapshot); assert.equal(fs.existsSync(life),false);
  lab.save(confirmed());
  feature.enabled=false; lab.noteNook("sleep",snapshot);
  feature.enabled=true; feature.c2c.enabled=false; lab.noteNook("sleep",snapshot);
  feature.applyToPrivate={enabled:true};
  for (const action of ["note","outfit","lamp","other"]) lab.noteNook(action,snapshot);
  assert.equal(fs.existsSync(life),false);
  lab.noteNook("sleep",snapshot);
  const expected={epoch:1,at,sleeping:true,period:"night",moodId:"asleep",last:"sleep"};
  assert.deepEqual(loaded(life),expected);
  advance(14*60000); lab.noteNook("visit",snapshot);
  assert.deepEqual(loaded(life),expected);
  advance(60000); lab.noteNook("visit",snapshot);
  assert.deepEqual(loaded(life),{...expected,at:at+15*60000,last:null});
  const off=active(); off.features.nook.probability=0;
  lab.save(confirmed(off,1)); lab.noteNook("read",snapshot);
  assert.notEqual(readConfig(dir).lifeEpoch,expected.epoch);
  lab.save(confirmed(active(),2));
  lab.noteNook("visit",snapshot);
  assert.equal(loaded(life).epoch,3);
  assert.ok(!fs.readFileSync(life,"utf8").includes(marker));
});

test("invalid settings and damaged observation files are preserved; optional nook export fails independently", t => {
  const {lab,config,observed,life}=setup(t);
  lab.save(confirmed());
  const before=fs.readFileSync(config,"utf8");
  for (const bad of ["{", "[]", JSON.stringify({...observations(),people:{bad:{}}}),"x".repeat(2*1024*1024+1)]) {
    fs.writeFileSync(observed,bad);
    assert.throws(()=>lab.view(),{http:503});
    assert.throws(()=>lab.save(confirmed(active(),1)),{http:503});
    assert.equal(fs.readFileSync(observed,"utf8"),bad);
    assert.equal(fs.readFileSync(config,"utf8"),before);
  }
  fs.writeFileSync(config,"{");
  assert.throws(()=>lab.view(),{http:503});
  assert.doesNotThrow(()=>lab.noteNook("pet",{sleeping:false,period:"day",mood:{id:"happy"}}));
  assert.equal(fs.existsSync(life),false);
  assert.equal(fs.readFileSync(config,"utf8"),"{");
});

test("installation detection requires the marked gate and every conversation module at the configured path", t => {
  const dir=sandbox(t), cfg=path.join(dir,"config.json"), gate=path.join(dir,"qq-group-followup-gate");
  writeFile(cfg,{plugins:{load:{paths:[gate]}}});
  fs.mkdirSync(gate);
  fs.writeFileSync(path.join(gate,"index.js"),MARK);
  assert.equal(gateInstalled(cfg,path.join(dir,"unused")),false);
  for (const name of ["conversation-runtime.mjs","conversation-policy.mjs","conversation-lab.mjs","conversation-social.mjs","conversation-rps.mjs","conversation-etiquette.mjs"]) fs.writeFileSync(path.join(gate,name),"");
  assert.equal(gateInstalled(cfg,path.join(dir,"unused")),true);
  fs.writeFileSync(path.join(gate,"index.js"),"");
  assert.equal(gateInstalled(cfg,gate),false);
});

test("a full override store refuses new people without evicting or changing previous preferences",t=>{
  const {lab,config,observed}=setup(t);
  writeFile(observed,observations());
  lab.save(confirmed());
  const saved=loaded(config);
  saved.overrides=Object.fromEntries(Array.from({length:1024},(_,i)=>[
    hash("existing:"+i),{epoch:0,relationship:"auto",optOut:false},
  ]));
  writeFile(config,saved);
  const previous=fs.readFileSync(config,"utf8");
  assert.throws(()=>lab.person(edit(1)),{http:409});
  assert.equal(fs.readFileSync(config,"utf8"),previous);
  const state=observations();
  const first=Object.keys(saved.overrides)[0];
  state.people[first]={...state.people[id]};
  writeFile(observed,state);
  assert.equal(lab.person(edit(1,{id:first,optOut:true})).revision,2);
  assert.equal(loaded(config).overrides[first].optOut,true);
});

const endpoint="/api/fun/conversation-lab";
async function withConsole(t, quiet, check) {
  const root=path.resolve(import.meta.dirname,".."), dir=sandbox(t);
  const fun=path.join(dir,"workspace","fun");
  writeFile(path.join(fun,OBS),observations());
  writeFile(path.join(fun,"humanlike.json"),{version:1,enabled:true,c2c:{enabled:true}});
  for (const name of fs.readdirSync(root)) {
    if (/\.[cm]js$/.test(name)) fs.copyFileSync(path.join(root,name),path.join(dir,name));
  }
  const probe=createServer();
  probe.listen(0,"127.0.0.1"); await once(probe,"listening");
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const base="http://127.0.0.1:"+port, password=randomUUID();
  const child=spawn(process.execPath,["--import",new URL("./helpers/network-guard.mjs",import.meta.url).href,"server.mjs"],{
    cwd:dir,stdio:["ignore","pipe","pipe"],
    env:{PATH:process.env.PATH,HOME:dir,USERPROFILE:dir,PORT:String(port),NODE_PATH:path.join(root,"node_modules"),
      OPENCLAW_CONFIG:path.join(dir,"missing.json"),OPENCLAW_HOME:dir,HOSINO_CLI_HOME:dir,HS_FUN_DIR:fun,
      GATEWAY_URL:"wss://127.0.0.1:1",GATEWAY_CERT:path.join(dir,"missing-cert.pem"),
      HOSINO_QUIET_WINDOW:quiet?"00:00-23:59":"off",LOGIN_HASH:await bcrypt.hash(password,4)},
  });
  const closed=once(child,"close");
  try {
    let output="";
    await Promise.race([new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(new Error("Local startup timed out: "+output)),10000);
      timeout.unref();
      child.stderr.on("data",buf=>{output+=buf;});
      child.stdout.on("data",buf=>{
        output+=buf;
        if(output.includes("hosino-console on")) { clearTimeout(timeout);resolve(); }
      });
    }),closed.then(()=>{throw new Error("Local startup failed: "+output);})]);
    const headers={origin:base,"content-type":"application/json","x-hs":"1"};
    const get=(route=endpoint)=>fetch(base+route,{headers});
    const post=(route,body,extra={})=>fetch(base+route,{method:"POST",headers:{...headers,...extra},body:JSON.stringify(body)});
    assert.equal((await get()).status,401);
    assert.equal((await post(endpoint+"/set",confirmed())).status,401);
    assert.equal((await post(endpoint+"/person",edit(0))).status,401);
    const response=await post("/api/login",{password});
    assert.equal(response.status,200);
    headers.cookie=response.headers.get("set-cookie").split(";")[0];
    await check({get,post,dir,fun});
  } finally {
    child.kill(); await closed;
  }
}

test("group restrictions and owner exclusions are derived from their exact scopes",t=>{
  const {lab,observed,dir,feature}=setup(t);
  feature.perGroup={["group:"+group.toLowerCase()]:{enabled:false,followup:false}};
  feature.optOut={[sender]:["mood"]};
  writeFile(observed,observations());
  const view=lab.view();
  assert.deepEqual(view.groups[0].blockedFeatures,["recall","story"]);
  assert.equal(view.groups[0].blocked,true);
  assert.equal(view.groups[1].blocked,false);
  assert.deepEqual(view.status.privateBlockedFeatures,["emotion"]);
  assert.equal(view.status.privateOptOut,false);
  writeFile(path.join(dir,"gate-state.json"),{selfOptOut:{[sender]:["hl:all"]}});
  assert.equal(lab.view().status.privateOptOut,true);
  const mixed=observations();
  mixed.people[hash("other/owner")]={...mixed.people[privateId],alias:hash(other)};
  writeFile(observed,mixed);
  assert.equal(lab.view().status.privateOptOut,null);
});

test("HTTP persona saves survive readback, stale edits are rejected and follow-up evidence stays scoped",async t=>{
  await withConsole(t,false,async({get,post,fun})=>{
    const hl="/api/fun/humanlike", fp="/api/fun/params";
    const first=await (await get(hl)).json();
    const params={c2cClosing:{windowMin:1},c2cProactive:{enabled:true,minIntervalMin:4320,quietThresholdMin:4320,dailyCap:0},
      applyToPrivate:{enabled:true},sulk:{enabled:true},lifeDay:{enabled:true}};
    const expected={c2cClosing:first.params.c2cClosing};
    const res=await post(hl+"/set",{params,expected,confirm:true});
    assert.equal(res.status,200);
    const current=await (await get(hl)).json();
    assert.equal(current.params.c2cClosing.windowMin,1);
    assert.equal(current.params.c2cProactive.quietThresholdMin,4320);
    assert.equal(current.params.c2cProactive.minIntervalMin,4320);
    assert.equal(current.params.c2cProactive.dailyCap,0);
    assert.equal(current.params.sulk.enabled,true);
    assert.equal((await post(hl+"/set",{params:{c2cClosing:{windowMin:30}},expected,confirm:true})).status,409);
    assert.equal(loaded(path.join(fun,"humanlike.json")).c2cClosing.windowMin,1);
    const p=(await (await get(fp)).json()).params;
    assert.deepEqual(p.jealousy.otherBots,[]);
    const body={params:{grudge:{enabled:true}},expected:{grudge:p.grudge},confirm:true};
    assert.equal((await post(fp+"/set",body)).status,200);
    assert.equal((await post(fp+"/set",body)).status,409);
    assert.equal((await (await get(fp)).json()).params.grudge.enabled,true);
    writeFile(path.join(fun,"followups.json"),{items:[{id:"x",group,topic:"later",raw:marker},{id:"y",topic:"private"}]});
    writeFile(path.join(fun,"gate-state.json"),{asked:{x:at,y:at}});
    writeFile(path.join(fun,"c2c-state.json"),{asked:{x:at+1}});
    const follow=await (await get(hl+"/followups")).json();
    assert.equal(follow.items[0].askedAt,at+1);assert.equal(follow.items[0].groupAt,at);
    assert.equal(follow.items[1].askedAt,null);assert(!JSON.stringify(follow).includes(marker));
  });
});

test("one running QQ consumer sees the next HTTP-saved group and probability without a restart", async t=>{
  await withConsole(t,false,async({get,post,fun})=>{
    const account="synthetic", session="agent:main:qqbot:group:"+group.toLowerCase();
    const text="小陈，楼下见！";
    let revision=0,stamp=Date.now();
    const rt=createConversationRuntime({dir:fun,owner:other,now:()=>stamp,random:()=>0.45});
    const cfg=active();
    for(const [key,f] of Object.entries(cfg.features))Object.assign(f,{enabled:key==="selective",probability:100,cooldownMin:0});
    async function save(groups,probability=100) {
      cfg.groups=groups;
      cfg.features.selective.probability=probability;
      const response=await post(endpoint+"/set",confirmed(cfg,revision));
      assert.equal(response.status,200);revision++;
      for(const value of [await response.json(),await (await get()).json(),readConfig(fun)]) {
        assert.equal(value.revision,revision);assert.deepEqual(value.settings,cfg);
      }
    }
    function turn() {
      stamp+=1000;
      const id="test-"+stamp;
      const c={accountId:account,channelId:"qqbot",channel:"qqbot",messageProvider:"qqbot",sessionKey:session,
        senderId:sender,messageId:id,runId:id,siteQQGroupTransportId:id,trigger:"user"};
      rt.attest({account,session,sender,id,text,kind:"group"});
      rt.dispatch({channel:"qqbot",sessionKey:session,senderId:sender,messageId:id,content:text,isGroup:true,siteQQGroupTarget:"other"},c);
      const hint=rt.prompt({},c,{id,u:sender,text,flag:false});
      rt.flush();
      return !!hint;
    }
    try {
      await save([]);assert.equal(turn(),false);
      await save([group]);assert.equal(turn(),true);
      await save([group],0);assert.equal(turn(),false);
      await save([group],44);assert.equal(turn(),false);
      await save([group],46);assert.equal(turn(),true);
      await save([]);assert.equal(turn(),false);
    } finally {rt.stop();}
  });
});

test("HTTP manual glossary changes are group-local and pending suggestions cannot bypass approval",async t=>{
  await withConsole(t,false,async({get,post})=>{
    const g="group:"+group.toLowerCase(),g2="group:"+other.toLowerCase();
    const uri="/api/fun/lexicon",gags="/api/fun/gags";
    const put={group:g,kind:"slang",entry:{term:"茶点",meaning:"下午茶"},confirm:true};
    assert.equal((await post(uri+"/entry",put,{origin:"https://invalid.example"})).status,403);
    assert.equal((await post(uri+"/entry",put)).status,200);
    const read=async key=>(await get(uri+"?group="+encodeURIComponent(key))).json();
    const one=await read(g);
    assert.equal(one.lexicon.slang[0].meaning,"下午茶");
    assert(!Object.hasOwn(one,"path"));assert.equal((await read(g2)).lexicon.slang.length,0);
    assert.equal((await post(gags+"/add",{group:g,quote:"茶点"})).status,400);
    assert.equal((await post(gags+"/add",{group:g,quote:"茶点",confirm:true})).status,200);
    assert.equal((await post(gags+"/add",{group:g,quote:"茶点",confirm:true})).status,409);
    assert.equal((await post(gags+"/scan",{group:g})).status,400);
    assert.equal((await post(uri+"/candidate/confirm",{group:g,candidateId:"removed",confirm:true,meaning:"茶"})).status,404);
  });
});

test("HTTP owner and same-origin checks cover both writes, revision races, redacted audit and private nook snapshots", async t=>{
  await withConsole(t,false,async ({get,post,dir,fun})=>{
    const initial=await get();
    assert.equal(initial.status,200);
    const before=await initial.json();
    assert.equal(before.revision,0);
    assert.ok(!JSON.stringify(before).includes(marker));
    const set=endpoint+"/set", person=endpoint+"/person";
    for (const [route,body] of [[set,confirmed()],[person,edit(0)]]) {
      assert.equal((await post(route,body,{origin:"https://invalid.example"})).status,403);
      assert.equal((await post(route,body,{"x-hs":""})).status,403);
      assert.equal((await post(route,{...body,confirm:false})).status,400);
    }
    assert.equal(fs.existsSync(path.join(fun,LAB)),false);
    const raced=await Promise.all([post(set,confirmed()),post(set,confirmed())]);
    assert.deepEqual(raced.map(r=>r.status).sort(),[200,409]);
    assert.equal((await post(person,edit(0))).status,409);
    const updated=await post(person,edit(1,{relationship:"tech"}));
    assert.equal(updated.status,200);
    assert.equal((await updated.json()).people[0].relationship,"tech");
    assert.equal((await post("/api/nook/action",{action:"note",note:marker})).status,200);
    assert.equal(fs.existsSync(path.join(fun,LIFE)),false);
    assert.equal((await post("/api/nook/action",{action:"pet"})).status,200);
    const life=loaded(path.join(fun,LIFE));
    assert.deepEqual(Object.keys(life).sort(),["at","epoch","last","moodId","period","sleeping"]);
    assert.equal(life.last,"pet");
    assert.ok(!JSON.stringify(life).includes(marker));
    const after=await (await get()).json();
    assert.equal(after.revision,2);
    assert.equal(after.settings.private,true);
    assert.equal(after.people[0].relationship,"tech");
    const log=fs.readFileSync(path.join(dir,"logs","ops.log"),"utf8");
    const events=log.trim().split("\n").map(line=>JSON.parse(line));
    for (const ep of ["fun.conversation.set","fun.conversation.person"]) {
      assert.ok(events.some(e=>e.ep===ep && e.ok===true && e.target==="conversation"));
      assert.ok(events.some(e=>e.ep===ep && e.ok===false && e.err==="http_409"));
    }
    for (const value of [marker,sender,id,group]) assert.ok(!log.includes(value));
  });
});

test("quiet hours allow lab reads, refuse confirmed writes, and leave the configuration untouched",async t=>{
  await withConsole(t,true,async ({get,post,fun})=>{
    assert.equal((await get()).status,200);
    for (const [op,body] of [["set",confirmed()],["person",edit(0)]]) {
      const blocked=await post(endpoint+"/"+op,body);
      assert.equal(blocked.status,423);
      assert.equal((await blocked.json()).code,"quiet_window");
    }
    assert.equal(fs.existsSync(path.join(fun,LAB)),false);
  });
});

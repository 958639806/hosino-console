import assert from "node:assert/strict";
import {test} from "node:test";
import {isPromise} from "node:util/types";
import fs from "node:fs";
import {createSocialAdapter, blankSocialSettings} from "../modules/social-adapter.mjs";
import {actor, delivery, sum, workspace} from "./social-fixture.mjs";

// Isolate the optional exclusion list from the developer's deployment.
process.env.HOSINO_SOCIAL_SKIP_NAMES = "synthetic-exclusion";
const {createSocialHook} = await import("../modules/social-hook.mjs");
delete process.env.HOSINO_SOCIAL_SKIP_NAMES;

async function setup(t) {
  const w = workspace(t), primary = actor(), profiles = [primary,actor(2),actor(1,2)];
  w.configure(profiles);
  const features = Object.fromEntries(["relationship","preference","emotion"].map(k =>
    [k,{enabled:true,probability:100}]));
  const lab = {version:1, revision:1, overrides:{}, settings:{
    enabled:true, groups:profiles.map(p=>p.group), features,
  }};
  const prefs = {"conversation-lab.json":lab, "humanlike.json":{enabled:true}, "params.json":{}};
  const policy = {live:true, scene:true, allowed:true, direct:true, peer:false, sensitive:false};
  const mem = {recent:new Map(), kill:new Map(), tech:new Map()};
  const state = {selfOptOut:{}};
  const inputs = new Map(), tickets = new WeakMap();
  let index = 0, claims = 0;
  const host = {
    dir:w.dir, receipts:w.receipts, now:w.now, clock:w.clock, createSocialAdapter,
    order:{tool:ctx => inputs.get(ctx.runId)?.row},
    live:() => policy.live, inScope:() => policy.allowed, sceneOK:() => policy.scene,
    peer:() => policy.peer, direct:() => policy.direct,
    classify:() => ({task:false,question:false,sensitive:policy.sensitive}),
    fun:() => ({_mem:mem,_state:() => state}), preference:name => prefs[name],
    inputRef(session,id,sender,text,row) {
      const entry = inputs.get(id);
      if (entry?.session === session && entry.sender === sender && entry.text === text &&
          (!row || row === entry.row)) return entry.ref;
    },
    takeSettledProof(event) {
      const pending = tickets.get(event);
      tickets.delete(event);
      if (pending) claims++;
      return pending ?? null;
    },
  };
  const hook = createSocialHook(host);
  w.closeWith(() => hook.stop());
  assert.equal(await hook.scan(),true);
  assert.equal(hook.ready(),true);

  function make(profile=primary,options={}) {
    w.advance(1);
    const d = delivery(w,profile,++index,options);
    const {sender,sessionKey,key} = profile;
    const id = d.sourceId, content = d.text;
    const event = {sessionKey,channel:"qqbot",messageId:id,senderId:sender,content,siteQQGroupTarget:"self"};
    const origin = {accountId:"default",channelId:"qqbot",sessionKey,messageId:id,senderId:sender};
    const ctx = {accountId:"default",agentId:"main",sessionKey,trigger:"user",messageProvider:"qqbot",
      channel:"qqbot",senderId:sender,runId:id,siteQQGroupTransportId:id,sessionId:"synthetic-turn"};
    const signal = {u:sender,text:content,flag:true,uncertain:false,until:w.now()+180000};
    const row = {...signal,id,source:{...signal}};
    const record = {row,session:sessionKey,sender,text:content,ref:Object.freeze({revision:1,epoch:0})};
    inputs.set(id,record);
    const prompt = {currentUserMessage:content};
    const dispatch = () => {
      mem.recent.set(sessionKey,[{pid:sender,text:content,at:d.at,isBot:false,tech:false,hasMedia:false}]);
      hook.dispatch(event,origin);
    };
    const plan = (blocked=false) => hook.prompt(prompt,ctx,row,blocked);
    function begin() { dispatch(); return plan(); }

    // The fixture models the private SDK callback, not a public delivery hook.
    // No proof can be claimed after the synchronous callback returns.
    function finish({archive=Promise.resolve({ok:true}), proof=d.proof, clone=false, grant=true}={}) {
      if (grant && isPromise(archive)) {
        const result = archive.then(value =>
          value && Reflect.ownKeys(value).length === 1 &&
          Object.getOwnPropertyDescriptor(value,"ok")?.value === true ? proof : null,
          () => null);
        tickets.set(d.sent,result);
      }
      try {
        const sent = clone ? {...d.sent} : d.sent;
        return Promise.resolve(hook.settled(sent,d.sentContext)).then(value => value === true);
      } finally { tickets.delete(d.sent); }
    }
    return {...d,profile,event,origin,ctx,row,record,prompt,key,dispatch,plan,begin,finish};
  }
  return {w,primary,profiles,policy,mem,state,lab,prefs,hook,host,inputs,make,claims:()=>claims};
}

test("the hook links an admitted turn to its exact archive proof and single-use receipt", async t => {
  const {w,primary,profiles,make,claims,host} = await setup(t);
  const turn = make();
  assert.equal(turn.begin(),"");
  assert.equal(w.ledger(primary),null);
  turn.write();
  assert.equal(w.ledger(primary),null);
  assert.equal(await turn.finish(),true);
  assert.equal(host.takeSettledProof(turn.sent),null);
  assert.equal(await turn.finish(),false);
  assert.equal(claims(),1);
  const current = w.ledger(primary).state;
  assert.equal(current.preferences.length.value,"brief");
  assert.equal(current.days[0].turns,1);
  for (const other of profiles.slice(1)) {
    assert.equal(make(other,{text:"今天阳光很好"}).begin(),"");
    assert.equal(w.ledger(other),null);
  }
  const next = make(primary,{text:"今天阳光很好",block:true});
  const hint = next.begin();
  assert.match(hint,/简短/u);
  assert.equal(hint.includes(turn.text),false);
  next.write();
  assert.equal(await next.finish(),true);
  assert.equal(w.ledger(primary).state.days[0].turns,2);
  assert.equal(fs.readFileSync(w.file(primary),"utf8").includes(next.reply),false);
});

test("ordinary success, a cloned event and an archive without a receipt cannot authorize a write", async t => {
  const {w,primary,make} = await setup(t);
  for (const options of [{grant:false},{clone:true},{archive:null},{archive:Promise.resolve()},
      {archive:Promise.resolve({ok:false})},{archive:Promise.resolve({ok:true,extra:true})}]) {
    const attempt = make();
    attempt.begin();
    attempt.write();
    assert.equal(await attempt.finish(options),false);
    assert.equal(await attempt.finish(),false);
  }
  const failed = make();
  failed.begin();
  failed.write();
  assert.equal(await failed.finish({archive:Promise.reject(new Error("synthetic"))}),false);
  const missing = make();
  missing.begin();
  assert.equal(await missing.finish(),false);
  assert.equal(w.ledger(primary),null);
});

test("proof identity, source, sender, reply and operation must match independently", async t => {
  const {w,primary,make} = await setup(t);
  for (const patch of [
    {inputHash:sum("changed")}, {replyHash:sum("changed")}, {senderId:actor(1,2).sender},
    {sessionKey:actor(2).sessionKey}, {messageId:"other"}, {sourceId:"other"}, {operationHash:sum("other")},
  ]) {
    const turn = make();
    turn.begin();
    turn.write();
    const proof = Object.freeze({...turn.proof,...patch,current:Object.freeze(() => true)});
    assert.equal(await turn.finish({proof}),false);
  }
  const rewritten = make();
  rewritten.begin();
  rewritten.write();
  rewritten.sent.content += "。";
  assert.equal(await rewritten.finish(),false);
  assert.equal(w.ledger(primary),null);
});

test("the admission boundary excludes quotes, automation, commands, private and ambiguous input", async t => {
  const {w,primary,make,claims,hook} = await setup(t);
  for (const patch of [
    {siteQQGroupTarget:"other"}, {isCommand:true}, {replyToId:"different"}, {quotedMessage:{}},
    {isHeartbeat:true}, {isCron:true}, {mergedMessages:[]}, {senderIsBot:true}, {attachments:[{}]},
    {sessionKey:"agent:main:main"}, {channel:"other"}, {forwarded:true},
  ]) {
    const turn = make();
    Object.assign(turn.event,patch);
    turn.begin();
    turn.write();
    assert.equal(await turn.finish(),false);
  }
  for (const action of [
    a => a.dispatch(), a => { a.ctx.runId = "different"; }, a => { a.row.mixed = true; },
    a => { a.row.source.conflict = true; }, a => { a.prompt.currentUserMessage = "不同内容"; },
    a => { a.record.ref = Object.freeze({...a.record.ref}); }, a => { a.ctx.trigger = "heartbeat"; },
  ]) {
    const turn = make();
    turn.dispatch();
    action(turn);
    turn.plan();
    turn.write();
    assert.equal(await turn.finish(),false);
  }
  const guarded = make();
  guarded.dispatch();
  guarded.plan(true);
  guarded.write();
  assert.equal(await guarded.finish(),false);
  const tool = make();
  tool.begin();
  hook.tool({},tool.ctx);
  tool.write();
  assert.equal(await tool.finish(),false);
  const excluded = make(primary,{text:"synthetic-exclusion"});
  excluded.begin();
  excluded.write();
  assert.equal(await excluded.finish(),false);
  assert.equal(claims(),0);
  assert.equal(w.ledger(primary),null);
});

const revoke = {
  "request cancellation": (_,a) => a.revoke(),
  "consent removed": ({state,primary}) => { state.selfOptOut[primary.sender] = ["all"]; },
  "group no longer allowed": ({policy}) => { policy.allowed = false; },
  "restricted scene": ({policy}) => { policy.scene = false; },
  "technical mode": ({mem,w},a) => { mem.tech.set(a.key,w.now()+1000); },
  "sensitive intent": ({policy}) => { policy.sensitive = true; },
  "new policy snapshot": ({prefs}) => { prefs["humanlike.json"] = {enabled:true}; },
  "replaced input": (_,a) => { a.record.ref = Object.freeze({...a.record.ref}); },
  "lost order binding": ({inputs},a) => { inputs.delete(a.sourceId); },
  "tool call": ({hook},a) => hook.tool({},a.ctx),
  "deadline": ({w}) => w.advance(3000),
  "disabled configuration": ({w,primary}) => w.configure([primary],blankSocialSettings()),
  "shutdown": ({hook}) => hook.stop(),
};
for (const [name,action] of Object.entries(revoke)) {
  test("a pending archive cannot commit after " + name, async t => {
    const env = await setup(t);
    const turn = env.make();
    turn.begin();
    turn.write();
    let release;
    const archive = new Promise(resolve => { release = resolve; });
    const done = turn.finish({archive});
    assert.equal(env.claims(),1);
    assert.equal(env.w.ledger(env.primary),null);
    await action(env,turn);
    release({ok:true});
    assert.equal(await done,false);
    assert.equal(fs.existsSync(env.w.file(env.primary)),false);
  });
}

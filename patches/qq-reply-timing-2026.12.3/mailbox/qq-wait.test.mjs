import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {setImmediate as nextTurn} from "node:timers/promises";
import {createQqMailbox, createQqPreflight} from "./qq-wait.cjs";

const base = 10 ** 12;
const group = "a".repeat(32), other = "b".repeat(32);
const digest = s => createHash("sha256").update(s).digest("hex").slice(0, 16);
const mailboxPrefix = "[qq-admission-passive] ";
const queuePrefix = "[qqbot] [default] [qq-queue] ";
function source(n = 1, extra = {}) {
  const id = "ROBOT" + n;
  return Object.freeze({kind:"external-user-text", channel:"qqbot", accountId:"default", fresh:true,
    groupId:group, sessionKey:"agent:main:qqbot:group:" + group, messageId:id, runId:id,
    generation:"sample-" + n, ...extra});
}
const dispatch = (s, extra = {}) => Object.freeze({source:s, runId:s.runId,
  accountId:s.accountId, sessionKey:s.sessionKey, generation:s.generation, ...extra});

function fixture(options = {}) {
  let tick = 0, skew = 0, authorized = true;
  const lines = [];
  const config = {coverage:"missing", limit:8, expiresAt:base + 600000, allowedGroups:[group, other],
    now:() => tick, wall:() => base + Math.floor(tick) + skew,
    isCurrent:() => authorized, writeLine:line => lines.push(line), ...options};
  const sdk = createQqPreflight(config), box = createQqMailbox(config);
  const mailbox = {};
  const begin = s => { sdk.begin(s); box.reserve(s, mailbox, null); };
  const finish = (s, d = dispatch(s)) => { sdk.end(s, d, "acquired"); box.selected(s, d, mailbox); };
  return {sdk, box, mailbox, begin, finish, lines,
    at(t, delta = 0) {tick=t;skew=delta;}, revoke() {authorized=false;}};
}
function decode(line, prefix) {
  assert(line.startsWith(prefix));
  const raw = line.slice(prefix.length), parsed = JSON.parse(raw);
  assert.equal(JSON.stringify(parsed), raw);
  return parsed;
}
function expected(s, total, held, rest) {
  return {v:1, phase:"mailbox-selected", runH:digest(s.runId), sessionH:digest(s.sessionKey),
    reserveToSelectMs:total, anotherClaimHeldMs:held, withoutClaimMs:rest};
}

test("two overlapping reservations, multiple owners and an earlier claim count only their overlaps",()=>{
  const f=fixture(), a=source(1), b=source(2), old={}, next={}, own={};
  const {box,mailbox:m}=f;
  box.reserve(a,m,old);
  f.at(100);box.reserve(b,m,old);
  f.at(210);box.claimEnded(m,old);
  f.at(250);box.claimStarted(m,next);
  f.at(400);box.claimEnded(m,next);
  f.at(440);box.selected(a,dispatch(a),m);
  box.claimStarted(m,own);
  f.at(510);box.claimEnded(m,own);
  f.at(620);box.selected(b,dispatch(b),m);
  box.selected(b,dispatch(b),m);
  assert.deepEqual(f.lines.map(x=>decode(x,mailboxPrefix)),[
    expected(a,440,360,80),expected(b,520,330,190),
  ]);
});

test("only an explicit snapshot counts; short samples stay absent, exact threshold is observable",()=>{
  const f=fixture(), {box,mailbox:m}=f;
  const a=source(1),b=source(2),c=source(3);
  box.reserve(a,m);
  box.reserve(b,m,null);
  box.reserve(c,m,null);
  f.at(249.999);box.selected(b,dispatch(b),m);
  f.at(250);box.selected(c,dispatch(c),m);
  f.at(300);box.selected(a,dispatch(a),m);
  assert.deepEqual(f.lines.map(x=>decode(x,mailboxPrefix)),[expected(c,250,0,250)]);
});

test("a broken claim sequence or different mailbox never manufactures a zero",()=>{
  for (const scenario of ["wrong-end","double-start","still-held","wrong-box","different-snapshot","different-session"]) {
    const f=fixture(), {box,mailbox:m}=f, s=source(), token={};
    box.reserve(s,m,token);
    f.at(100);
    if (scenario==="different-snapshot") box.reserve(source(2),m,null);
    if (scenario==="different-session") box.reserve(source(2,{groupId:other,sessionKey:"agent:main:qqbot:group:"+other}),m,token);
    if (scenario==="double-start") box.claimStarted(m,{});
    if (scenario!=="still-held") box.claimEnded(m,scenario==="wrong-end"?{}:token);
    f.at(390);box.selected(s,dispatch(s),scenario==="wrong-box"?{}:m);
    assert.deepEqual(f.lines,[],scenario);
  }
});

test("one synthesized SDK event retains the monotonic difference, including zero",()=>{
  for (const waitMs of [0,0.125,0.875,3.875]) {
    const f=fixture(), s=source(), d=dispatch(s);
    f.sdk.begin(s);f.at(waitMs);
    assert.equal(f.sdk.end(s,d,"acquired"),undefined);
    f.sdk.end(s,d,"acquired");
    assert.equal(f.lines.length,1);
    const parsed=decode(f.lines[0],queuePrefix);
    assert.deepEqual(parsed,{schema:1,layer:"sdk",phase:"preflight-end",resolvedDisposition:"acquired",
      messageHash:digest(s.messageId),keyHash:digest(s.groupId),waitMs});
  }
});

test("a rounded producer only substitutes the existing value, never emits an extra event",()=>{
  for (const [old, measured, expected] of [
    [0,0.125,0.125],[1,0.875,0.875],[0,0,0],[0,0.875,0],[1,undefined,1],[1,-1,1],
    [1,NaN,1],[1,Infinity,1],[1,"1",1],[9,9,9],[0.25,0.125,0.25],
  ]) {
    const f=fixture({coverage:"rounded"}), s=source();
    f.sdk.begin(s);f.at(0.5);
    assert.equal(f.sdk.end(s,dispatch(s),"acquired",old,measured),expected);
    assert.equal(f.sdk.end(s,dispatch(s),"acquired",old,measured),old);
    assert.deepEqual(f.lines,[]);
  }
  const f=fixture(), s=source();
  f.sdk.begin(s);f.at(0.25);
  assert.equal(f.sdk.end(s,dispatch(s),"acquired",0,0.25),0);
  assert.deepEqual(f.lines,[]);
});

test("failed or non-acquired SDK paths cannot be retried as a successful wait",()=>{
  for (const result of [null,undefined,"ACQUIRED","failed","cancelled","pending",true]) {
    const f=fixture(),s=source();
    f.sdk.begin(s);f.at(310);
    f.sdk.end(s,dispatch(s),result);
    f.sdk.end(s,dispatch(s),"acquired");
    assert.deepEqual(f.lines,[]);
  }
});

test("closed by default and when coverage, scope, budget or lifetime is not explicit",()=>{
  const s=source();
  assert.equal(createQqPreflight().end(s,dispatch(s),"acquired",3),3);
  assert.doesNotThrow(()=>createQqMailbox().reserve(s,{},null));
  for (const options of [
    {coverage:undefined},{coverage:"exact"},{coverage:"unknown"},{enabled:false},{limit:0},{limit:21},
    {expiresAt:base},{expiresAt:base+86400001},{allowedGroups:[]},{allowedGroups:["*"]},
    {allowedGroups:[group,group]},{allowedGroups:[group,group.slice(0,6)+other.slice(6)]},
    {allowedGroups:[group,other,"c".repeat(32)]},{isCurrent:undefined},{writeLine:undefined},
    {isCurrent:()=>1},{wall:()=>Infinity},{now:()=>NaN},
  ]) {
    const f=fixture(options);
    f.begin(s);f.at(330);f.finish(s);
    assert.deepEqual(f.lines,[]);
  }
});

test("the two budgets apply to admitted sources, including cancellations and duplicate IDs",()=>{
  for (const action of ["cancel","repeat","replay","revoke","stop"]) {
    const f=fixture({limit:1}),a=source(1),b=source(2);
    f.begin(a);
    if(action==="cancel") {f.box.cancel(a);f.sdk.cancel(a);}
    if(action==="repeat") f.begin(source(1));
    if(action==="replay") f.begin(source(1,{fresh:false}));
    if(action==="revoke") f.revoke();
    if(action==="stop") {f.sdk.stop();f.box.stop();}
    f.begin(b);f.at(500);f.finish(a);f.finish(b);
    assert.deepEqual(f.lines,[],action);
  }
});

test("only a frozen, same-source, current main-group dispatch is admissible",()=>{
  const s=source();
  for (const candidate of [{...s},new Proxy(s,{}),source(1,{kind:"system"}),source(1,{accountId:"other"}),
    source(1,{fresh:false}),source(1,{groupId:"e".repeat(32)}),source(1,{channel:"other"}),
    source(1,{sessionKey:"agent:main:qqbot:direct:"+group}),source(1,{messageId:"different"}),
    source(1,{messageId:"ROBOT bad",runId:"ROBOT bad"}),source(1,{generation:""})]) {
    const f=fixture();
    f.begin(candidate);f.at(550);f.finish(candidate);
    assert.deepEqual(f.lines,[]);
  }
  for (const d of [{...dispatch(s)},new Proxy(dispatch(s),{}),dispatch(s,{source:source()}),
    dispatch(s,{generation:"other"}),dispatch(s,{accountId:"other"}),dispatch(s,{sessionKey:"other"}),
    dispatch(s,{runId:"other"})]) {
    const f=fixture();
    f.begin(s);f.at(550);f.finish(s,d);f.finish(s);
    assert.deepEqual(f.lines,[]);
  }
});

test("no payload reads or raw identity in emitted data",()=>{
  let touches=0;
  const unsafe=()=>{touches++;throw Error("unexpected read");};
  const s=Object.freeze({...source(),get content(){return unsafe();},get payload(){return unsafe();}});
  const f=fixture(), claim=Object.freeze({get inputs(){return unsafe();}});
  f.sdk.begin(s);f.box.reserve(s,f.mailbox,claim);
  f.at(25);f.sdk.end(s,dispatch(s),"acquired");
  f.at(370);f.box.claimEnded(f.mailbox,claim);f.box.selected(s,dispatch(s),f.mailbox);
  assert.equal(f.lines.length,2);
  for (const line of f.lines) {
    for (const raw of [s.groupId,s.runId,s.sessionKey,s.generation,"initialHolder","payload","content"]) assert(!line.includes(raw));
  }
  const bad=Object.freeze({...source(2),get runId(){return unsafe();}});
  f.begin(bad);f.at(700);f.finish(bad,dispatch(source(2)));
  assert.equal(touches,0);
  assert.equal(f.lines.length,2);
});

test("expired, reversing, skewed and excessive clocks are rejected including during authorization",()=>{
  for (const [t, skew] of [[500,0],[600,0],[400,-50],[-1,0],[180001,0]]) {
    const f=fixture({expiresAt:base+500}), s=source();
    f.begin(s);f.at(t,skew);f.finish(s);
    assert.deepEqual(f.lines,[]);
  }
  const f=fixture({isCurrent:(_s,d)=>{if(d) f.at(600000);return true;}});
  const s=source();f.begin(s);f.at(550);f.finish(s);
  assert.deepEqual(f.lines,[]);
  let calls=0;
  const expired=fixture({expiresAt:base+500,isCurrent:()=>{calls++;return true;}});
  expired.at(500);expired.begin(s);
  assert.equal(calls,0);
  let now=0;
  const slow=fixture({now:()=>now,wall:()=>base+now,isCurrent:()=>{now+=30;return true;}});
  slow.begin(s);now=720;slow.finish(s);
  assert.deepEqual(slow.lines,[]);
});

test("a full budget of pending inputs agrees with independent interval intersections",()=>{
  const f=fixture({limit:20}), m=f.mailbox;
  const intervals = [[0,145.5],[190,260.5],[270,340],[365,435],[500,600]];
  const inputs=Array.from({length:20},(_,i)=>({s:source(i+1),start:i*21.25,finish:720+i*4}));
  const events=[];
  let active=null;
  for (const [start,end] of intervals) {
    const token={};
    events.push([start,()=>{active=token;f.box.claimStarted(m,token);}],
      [end,()=>{f.box.claimEnded(m,token);active=null;}]);
  }
  for (const {s,start,finish} of inputs) {
    events.push([start,()=>f.box.reserve(s,m,active)],[finish,()=>f.box.selected(s,dispatch(s),m)]);
  }
  for (const [t,act] of events.sort(([a],[b])=>a-b)) {f.at(t);act();}
  assert.equal(f.lines.length,inputs.length);
  for (const [i,{s,start,finish}] of inputs.entries()) {
    const held=intervals.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(finish,b)-Math.max(start,a)),0);
    assert.deepEqual(decode(f.lines[i],mailboxPrefix),
      expected(s,Math.round(finish-start),Math.round(held),Math.round(finish-start-held)));
  }
});

test("instrumentation failure cannot interrupt the host or authorize an asynchronous grant",async()=>{
  const fail=()=>{throw Error("unavailable");};
  const reject=async()=>{throw Error("unavailable");};
  for(const hook of [fail,reject]) for(const name of ["writeLine","isCurrent","now","wall"]) {
    const f=fixture({[name]:hook}),s=source();
    assert.doesNotThrow(()=>{f.begin(s);f.at(300);f.finish(s);});
    assert.deepEqual(f.lines,[]);
  }
  const nested=fixture({isCurrent:s=>{nested.sdk.begin(s);nested.box.stop();return true;}});
  const s=source();nested.begin(s);nested.at(300);nested.finish(s);
  assert.deepEqual(nested.lines,[]);
  await nextTurn();
});

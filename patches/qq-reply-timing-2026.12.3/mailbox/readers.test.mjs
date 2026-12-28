import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createQqMailbox,createQqPreflight} from "./qq-wait.cjs";
import {createQqIngress} from "../ingress/qq-ingress.cjs";
import {parseMailbox,readMailbox} from "../../../qq-mailbox.mjs";
import {createConsoleLogs} from "../../../console-logs.mjs";
import {createQqReplyTiming} from "../../../qq-reply-timing.mjs";

// Synthetic events only. Inject all file operations. No system clock, journal,
// endpoint, authentication, socket, native queue or host process is needed.
const sha = s => createHash("sha256").update(s).digest("hex");
const base = 10 ** 12;
const groupId = sha("group fixture").slice(0,32);
const sessionKey = "agent:main:qqbot:group:"+groupId;
const proc = [sha("boot").slice(0,32),"1",sha("unit").slice(0,32)].join("/");
function source(i) {
  const runId = "ROBOT"+String(i);
  return Object.freeze({kind:"external-user-text",channel:"qqbot",accountId:"default",fresh:true,
    runId,messageId:runId,groupId,sessionKey,generation:"generation-"+i});
}
function dispatch(s) {
  return Object.freeze({source:s,sessionKey,accountId:s.accountId,runId:s.runId,generation:s.generation});
}
function fixture() {
  let t = 0;
  const file = [], journal = [];
  const wall = () => base + Math.floor(t);
  const writeLine = message => file.push({time:wall(),message});
  const options = {coverage:"missing",allowedGroups:[groupId],limit:8,expiresAt:base+60000,
    now:()=>t,wall,isCurrent:()=>true,writeLine};
  const ingress = createQqIngress(options), sdk = createQqPreflight(options);
  const box = createQqMailbox({...options,writeLine:message=>journal.push({message,time:base+t})});
  return {ingress,sdk,box,file,journal,at(n){t=n;}};
}

function logsFor(rows) {
  const data = Buffer.from(rows.map(row=>JSON.stringify(row)+"\n").join(""));
  const name = "openclaw-"+new Date(base).toISOString().slice(0,10)+".log";
  const file = {name,isFile:()=>true,isSymbolicLink:()=>false};
  const st = {...file,dev:1,ino:1,size:data.length,birthtimeMs:base,mtimeMs:base+1000,ctimeMs:base+1000};
  const io = {
    list:()=>[file],next:q=>q.shift(),close(){},stat:()=>st,open:()=>data,info:()=>st,done(){},
    read:(bytes,dst,n,offset)=>bytes.copy(dst,0,offset,offset+n),
  };
  return createConsoleLogs({env:{},logDir:"in-memory",now:()=>base+2000,io});
}

function inspect(rows, s, includeHost) {
  const {accountId,channel,messageId,runId} = s;
  const raw = {sessionKey,messages:[
    {role:"user",content:"fixture",timestamp:base,__openclaw:{id:"input",runId,
      transport:{accountId,channel,messageId}}},
    {role:"assistant",content:"fixture",timestamp:base+900,__openclaw:{id:"output",runId}},
  ]};
  return createQqReplyTiming({logs:logsFor(rows)})({sessionKey,messageId:"output",raw,includeHost});
}

test("the mailbox consumer attributes only the selected run, on the right invocation",()=>{
  const f=fixture(), selected=source(1), earlier=source(2), mailbox={}, claim={};
  f.ingress.received(selected);
  f.at(4);f.box.reserve(selected,mailbox,claim);
  f.at(284.5);f.box.claimEnded(mailbox,claim);
  f.at(333.25);f.box.selected(selected,dispatch(selected),mailbox);
  assert.equal(f.journal.length,1);
  const {message,time} = f.journal[0];
  const data = parseMailbox(message,time,proc);
  const ctx = {runHash:sha(selected.runId).slice(0,16),sessionKey,process:proc,received:base,start:base+400};
  assert.deepEqual(readMailbox([data,data],ctx),{mailbox:{waitMs:329,heldMs:281,otherMs:49}});
  assert.deepEqual(readMailbox([data],{...ctx,runHash:sha(earlier.runId).slice(0,16)}),{});
  assert.deepEqual(readMailbox([data],{...ctx,process:proc.replace("/1/","/2/")}),{mailboxInvalid:true});
  assert.deepEqual(readMailbox([data,parseMailbox(message,time+1,proc)],ctx),{mailboxInvalid:true});
});

test("the SDK consumer gets precision only in the opened trace, never as a mailbox measurement",async()=>{
  for (const ms of [0,0.375,0.625,2.125]) {
    const f=fixture(), s=source(3), d=dispatch(s);
    f.ingress.received(s);f.sdk.begin(s);
    f.at(ms);f.sdk.end(s,d,"acquired");
    f.at(700);f.ingress.firstPartial(s,d,true);
    assert.equal(f.file.length,3);
    const trace=await inspect(f.file,s,true), ordinary=await inspect(f.file,s,false);
    assert.equal(trace.logSource.status,"ready");
    assert.equal(trace.phases.receivedAt,base);
    assert.equal(trace.phases.firstTextMs,700);
    assert.equal(trace.phases.preflightMs,ms);
    assert.equal(trace.phases.queueMs,Math.round(ms));
    assert.equal(ordinary.phases.queueMs,Math.round(ms));
    assert(!Object.hasOwn(ordinary.phases,"preflightMs"));
    assert(!Object.hasOwn(trace,"hostTiming"));
    for(const id of [s.runId,s.sessionKey,sha(s.runId).slice(0,16),groupId,s.generation])
      assert(!JSON.stringify(trace).includes(id));
  }
});

test("a second SDK producer cannot silently replace a different value in the same integer bucket",async()=>{
  const s=source(4), d=dispatch(s), file=[];
  for(const ms of [0.25,0.375]) {
    const f=fixture();f.sdk.begin(s);f.at(ms);f.sdk.end(s,d,"acquired");
    file.push(...f.file);
  }
  assert.equal(file.length,2);
  const trace=await inspect(file,s,true);
  assert.equal(trace.phases.queueMs,null);
  assert(!Object.hasOwn(trace.phases,"preflightMs"));
  assert.equal((await inspect(file,s,false)).phases.queueMs,0);
});

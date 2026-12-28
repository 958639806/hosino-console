import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createQqWhy} from "../qq-why.mjs";
import {groupAliasFor} from "../qq-why-journal.mjs";
import {createQqReplyTiming} from "../qq-reply-timing.mjs";
import {mkdtemp,writeFile,unlink,rmdir} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";

const T=1800000000000, G="a".repeat(32), R="ROBOT_test_incoming", H="test-session", sid="00000000-0000-4000-8000-000000000001";
const key="agent:main:qqbot:group:"+G;
const sha=x=>createHash("sha256").update(x).digest("hex").slice(0,16);
const blocked=(r)=>assert.ok(r.outcome==="conflict" || r.outcome==="unknown",JSON.stringify(r));
const hide=r=>{for (const term of [sid,G,key,R,"private_hint","private_message","private_response","private_error",sha(R),H])
  assert.ok(!JSON.stringify(r).includes(term),term);};
const shape=r=>{
  assert.equal(r.schema,1);hide(r);
  for (const n of Object.values(r.ms)) assert.ok(n===null || Number.isSafeInteger(n) && n>=0 && n<=180000);
};
function fixture(options={}) {
  const uid=101, run=R+(options.suffix??""), sourceHash=sha(run);
  const group=G,sessionKey=options.key??key;
  const session={key:sessionKey,sessionId:sid,deliveryContext:{channel:"qqbot",accountId:"default",to:"qqbot:group:"+group}};
  const event={sessionKey,sessionId:sid,runId:run,agentId:"main",kind:"agent_run"};
  const events=[{...event,action:"agent.run.started",status:"started",occurredAt:T+1200},
    {...event,action:"agent.run.finished",status:"succeeded",occurredAt:T+3500}];
  const trigger={role:"user",timestamp:T+80,content:"private_message",__openclaw:{id:"in",runId:run,
    senderIdentity:{accountId:"default",pluginId:"qqbot"},transport:{channel:"qqbot",messageId:run,accountId:"default"}}};
  const answer={role:"assistant",timestamp:T+3180,model:"demo",content:"private_response",__openclaw:{id:"out",runId:run}};
  const raw={sessionKey,sessionId:sid,messages:[trigger,answer]}, input={sessionKey,messageId:"in",sid:H,at:String(trigger.timestamp),raw,session};
  const line=(ms,m,o={})=>({_UID:String(uid),_SYSTEMD_USER_UNIT:"openclaw-gateway.service",_PID:"88",
    _BOOT_ID:"1".repeat(32),_SYSTEMD_INVOCATION_ID:"2".repeat(32),__REALTIME_TIMESTAMP:String((T+ms)*1000+98),
    MESSAGE:new Date(T+ms).toISOString()+" "+m,...o});
  const phase=(name,ms,tail="",obj={})=>line(ms,"[qqbot] [default] [qq-latency] id="+run+
    " group="+group.slice(0,6)+" phase="+name+" elapsedMs="+ms+tail,obj);
  const journal=[phase("received",0)];
  const x={run,sessionKey,line,phase,sourceHash,event,events,trigger,answer,raw,input,session,journal,
    now:T+6000,calls:0,reads:0,guards:[],logsChecked:0,
    factory(d={}) {
      return createQqWhy({uid,gatewayUrl:"ws://127.0.0.1:12345",now:()=>x.now,
        audit:async args=>{ x.calls++;assert.deepEqual(args,{sessionKey,runId:run,limit:32});return {events}; },
        readJournal:async opts=>{ x.guards.push(opts);x.reads++;return journal.map(r=>JSON.stringify(r)).join("\n"); },
        ...d});
    },
    async query(d={}) {const r=await x.factory(d)(input);shape(r);return r;},
    success() {journal.push(phase("first-partial",2700),phase("qq-send-ok",3320," sendMs=75"),phase("complete",3610));return x;},
    action(toolName="stay_silent",status="succeeded") {
      events.push({...event,kind:"tool_action",action:"tool.action.finished",status,toolName,occurredAt:T+2400});
    },
    silent() {
      const plan={role:"assistant",timestamp:T+1850,__openclaw:{id:"plan",runId:run},content:[
        {type:"text",text:"  "},{type:"toolCall",id:"tool1",name:"stay_silent",arguments:{reason:"private_hint"}}]};
      const output={role:"toolResult",toolCallId:"tool1",toolName:"stay_silent",timestamp:T+2410,
        __openclaw:{id:"result",runId:run},details:{status:"silent",reason:"private_hint"},content:[{type:"text",text:"NO_REPLY"}]};
      raw.messages=[trigger,plan,output];x.plan=plan;x.output=output;x.action();
      return x;
    },
    expire() {
      events.length=0;raw.messages=[trigger];
      x.queue={schema:1,atMs:T+104,layer:"sdk",phase:"preflight-end",messageHash:sourceHash,keyHash:sha(session.deliveryContext.to),
        waitMs:80,queueDepth:0,resolvedDisposition:"expired"};
      x.deadline={v:1,id:sourceHash,scope:"group",phase:"queue-expired",elapsedMs:105,ownerAcquired:false};
      journal.push(line(104,"[qqbot] [default] [qq-queue] "+JSON.stringify(x.queue)),
        line(105,"[qqbot] [default] [qq-deadline] "+JSON.stringify(x.deadline)));return x;
    },
    report() {
      x.send={schema:"qq-send-local-boundaries-v1",sourceHash,groupAlias:"fixture-a",outcome:"error",receiptExecuted:true,
        mode:"sdk_delivery",method:"sendText",requestCount:1,requestOverflowCount:0,
        requests:[{index:1,status:null,kind:"message",terminalStage:"fetch",requestToFetchMs:2}]};
      journal.push(phase("qq-send-error",3320," sendMs=75"),line(3319,"[qq-send-breakdown] "+JSON.stringify(x.send)));
      return x;
    }
  };
  return x;
}

test("persists no source identifiers, matches a single inbound, platform and call stages are independent",async()=>{
  const f=fixture().success(), out=await f.query();
  assert.deepEqual(out,{schema:1,status:"ok",evidence:"matched",outcome:"confirmed",ingress:"received",
    run:"succeeded",delivery:"confirmed",decision:"unknown",toolFailed:null,preparation:null,reason:null,
    ms:{start:1200,first:2700,ack:3320}});
  assert.deepEqual(f.guards,[{lo:T-1920,hi:T+6000,uid:101,withRequests:false}]);
  const g=fixture({key:key.replace(":group:",":default:group:")}).success();
  g.trigger.__openclaw.id=0; g.input.messageId="0"; g.input.at=T+80;
  assert.equal((await g.query()).outcome,"confirmed");
});
test("earliest successful fragment establishes only a turn-level confirmation",async()=>{
  const x=fixture().success();x.journal.push(x.phase("qq-send-ok",3360),x.phase("qq-send-error",3370," sendMs=8"));
  x.journal.reverse();const r=await x.query();assert.equal(r.outcome,"confirmed");assert.equal(r.ms.ack,3320);
});
test("no confirmation is inferred from plain text, the absence of an error or successful processing",async()=>{
  const x=fixture(); x.journal.push(x.phase("complete",3580));
  const r=await x.query();
  assert.deepEqual([r.outcome,r.delivery,r.decision,r.ms.first,r.ms.ack],["completed","unknown","unknown",null,null]);
  x.events.pop();assert.equal((await x.query()).outcome,"started");
  x.events.length=0;const v=await x.query();assert.equal(v.outcome,"unknown");assert.equal(v.ingress,"received");assert.equal(v.evidence,"incomplete");
});
test("an unambiguous clock is optional, sampled pre-clock never lends its figures to another invocation",async()=>{
  const f=fixture().success(),pre={v:1,sourceHash:f.sourceHash,wall:T+500,totalMs:220};
  for (const name of "source scope workspace media session model directives inline resolverTail rebind prepared runtimeScope admission skills thinking embedded account runner queuePrompt route images cron".split(" ")) pre[name+"Ms"]=10;
  const row=f.line(720,"[qq-preclock128] "+JSON.stringify(pre));f.journal.push(row);
  assert.equal((await f.query()).preparation,true);
  row._PID="9";assert.equal((await f.query()).preparation,null);
  row._PID="88";row.MESSAGE=row.MESSAGE.replace(f.sourceHash,sha("other"));
  assert.equal((await f.query()).preparation,null);
});
test("trusted silence action requires accepted result; never return the stored reason",async()=>{
  const s=fixture().silent(), a=await s.query();
  assert.equal(a.outcome,"silent"); assert.equal(a.delivery,"unknown"); assert.equal(a.decision,"silent");
  s.output.details.status="refused";assert.equal((await s.query()).outcome,"completed");
  s.output.details.status="silent";s.events[2].status="denied";assert.equal((await s.query()).outcome,"completed");
  s.events[2].status="succeeded";s.raw.messages.pop();assert.equal((await s.query()).outcome,"completed");
  s.raw.messages.push(s.output,s.answer);assert.notEqual((await s.query()).outcome,"silent");
});
for (const [label,mutate] of [
  ["tool errors",x=>x.output.isError=true],["collision",x=>x.raw.messages.push(x.output)],
  ["unlinked",x=>x.output.toolCallId="wrong"],["wrong tool",x=>x.output.toolName="other"],
  ["nonmatching turn",x=>x.output.__openclaw.runId="ROBOTdifferent"],["missing metadata",x=>delete x.output.__openclaw],
  ["reversed call order",x=>x.raw.messages=[x.trigger,x.output,x.plan]],["mirror",x=>{x.answer.model="delivery-mirror";x.raw.messages.push(x.answer);}],
]) test("no false silence from "+label,async()=>{
  const f=fixture().silent();mutate(f);const a=await f.query();assert.notEqual(a.outcome,"silent");
});
test("plain silence marker must be an exact, single, successful assistant result",async()=>{
  const x=fixture();x.answer.content="NO_REPLY";
  assert.equal((await x.query()).outcome,"silent");
  x.answer.content=[{type:"text",text:"NO_REPLY"}];assert.equal((await x.query()).outcome,"silent");
  x.answer.attachments=[{}];assert.equal((await x.query()).outcome,"completed");delete x.answer.attachments;
  x.answer.content="POEM NO_REPLY";assert.equal((await x.query()).outcome,"completed");
  x.answer.content="NO_REPLY";x.events[1].status="failed";assert.equal((await x.query()).outcome,"run_failed");
  x.events[1].status="succeeded";x.journal.push(x.phase("qq-send-ok",2510));assert.equal((await x.query()).outcome,"conflict");
});
test("throttled listener accepts only terminal silent, never a warm-path hint or the current scene",async()=>{
  const x=fixture();x.raw.messages=[x.trigger];
  const rec={v:1,sourceHash:x.sourceHash,result:"silent",reason:"downstream",stage:"downstream",gate:"with-warm",caught:null,totalMs:22};
  x.journal.push(x.line(3100,"[qq-listen54] "+JSON.stringify(rec)));
  assert.equal((await x.query()).outcome,"silent");
  x.journal[1].MESSAGE=x.journal[1].MESSAGE.replace('"silent"','"fallback"');
  assert.equal((await x.query()).outcome,"completed");
  x.journal[1].MESSAGE=x.journal[1].MESSAGE.replace('"fallback"','"silent"').replace(x.sourceHash,sha("not-the-turn"));
  assert.equal((await x.query()).outcome,"completed");
});
test("separates tool failure and model failure, while a later acknowledgement is still shown",async()=>{
  const f=fixture();f.action("example","failed");
  const a=await f.query();assert.equal(a.outcome,"tool_failed");assert.equal(a.delivery,"unknown");assert.equal(a.toolFailed,true);
  f.events[1].status="failed";f.answer.stopReason="error";const b=await f.query();
  assert.equal(b.outcome,"run_failed");assert.equal(b.reason,"model_error");
  f.success();const c=await f.query();assert.equal(c.outcome,"confirmed");assert.equal(c.run,"failed");assert.equal(c.toolFailed,true);
});
test("explicit run block is not a guess about present settings",async()=>{
  const x=fixture();x.raw.messages=[x.trigger];x.events[1].status="blocked";const r=await x.query();
  assert.deepEqual([r.outcome,r.delivery,r.reason],["blocked","unknown","run_blocked"]);
  x.events[1].status="cancelled";assert.equal((await x.query()).outcome,"unknown");
});
test("preflight expiry requires exact ingress, SDK digest and owner-negative deadline marker",async()=>{
  const f=fixture().expire(),r=await f.query();
  assert.deepEqual([r.outcome,r.delivery,r.reason,r.run],["blocked","not_attempted","queue_expired","unknown"]);
  f.journal[1].MESSAGE=f.journal[1].MESSAGE.replace(f.queue.keyHash,sha("different target"));blocked(await f.query());
  const a=fixture().expire();a.journal[2]._PID="7";assert.equal((await a.query()).outcome,"conflict");
  const b=fixture().expire();b.journal[2].MESSAGE=b.journal[2].MESSAGE.replace("false","true");blocked(await b.query());
  const c=fixture().expire();c.journal.pop();blocked(await c.query());
  const d=fixture().expire();d.journal.push(d.phase("qq-send-ok",300));blocked(await d.query());
});
test("a monitor alias is opt-in, unambiguous and scoped to the exact group on the default account",async()=>{
  const other="b".repeat(32), seen=new Set();
  const env=new Proxy({GROUP_NEW_OPENID:G.toUpperCase(),GROUP_OLD_OPENID:other},{
    get(target,name) {seen.add(name);return target[name];}
  });
  assert.equal(groupAliasFor(key,env),"new");
  assert.equal(groupAliasFor("agent:main:qqbot:default:group:"+other,env),"old");
  assert.deepEqual([...seen].sort(),["GROUP_NEW_OPENID","GROUP_OLD_OPENID"]);
  assert.equal(groupAliasFor(key,{GROUP_NEW_OPENID:G}),"new");
  assert.equal(groupAliasFor(key,{GROUP_OLD_OPENID:G}),"old");
  for(const bad of [{},{GROUP_NEW_OPENID:""},{GROUP_NEW_OPENID:G+" "},{GROUP_OLD_OPENID:"group:"+G},
    {GROUP_NEW_OPENID:G.slice(1)},{GROUP_NEW_OPENID:G,GROUP_OLD_OPENID:G.toUpperCase()}])
    assert.equal(groupAliasFor(key,bad),null);
  for(const bad of [null,G,"group:"+G,key+"/tail",key.replace(G,"c".repeat(32)),
    key.replace("group:","direct:"),key.replace("group:","other:group:"),key.replace(":main:",":test:")])
    assert.equal(groupAliasFor(bad,env),null);
  for (const [label,mapping] of [["new",{GROUP_NEW_OPENID:G}],["old",{GROUP_OLD_OPENID:G}]]) {
    const f=fixture().report();
    f.journal[2].MESSAGE=f.journal[2].MESSAGE.replace("fixture-a",label);
    const r=await f.query({groupAliasFor:k=>groupAliasFor(k,mapping)});
    assert.equal(r.delivery,"unconfirmed");assert.equal(f.guards[0].withRequests,true);
  }
  for (const value of [undefined,null,"",G,"contains spaces","x".repeat(49)]) {
    const f=fixture().report();
    const r=await f.query({groupAliasFor:()=>value});
    assert.equal(r.reason,"send_error");assert.equal(r.delivery,"unknown");
    assert.equal(f.guards[0].withRequests,false);
  }
});
test("a truncated or errored silent marker cannot be upgraded to intentional silence",async()=>{
  for (const flags of [{truncated:true},{__openclaw:{truncated:true}},{isError:true},{is_error:true}]) {
    const plain=fixture();
    plain.answer.content=[{type:"text",text:"NO_REPLY",...flags}];
    assert.equal((await plain.query()).decision,"unknown");
    const x=fixture().silent();
    Object.assign(x.output.content[0],flags);
    assert.equal((await x.query()).decision,"unknown");
  }
  for(const stopReason of ["cancelled","canceled","aborted","length","content_filter"]) {
    const plain=fixture();
    Object.assign(plain.answer,{content:"NO_REPLY",stopReason});
    assert.equal((await plain.query()).decision,"unknown",stopReason);
  }
  assert.equal((await fixture().silent().query()).decision,"silent");
});
test("SDK errors are not proof of a network attempt; alias and an actual request are required",async()=>{
  const x=fixture().report();const a=await x.query();
  assert.equal(a.reason,"send_error");assert.equal(a.delivery,"unknown");assert.equal(x.guards[0].withRequests,false);
  assert.equal((await x.query({groupAliasFor:()=>"fixture-a"})).delivery,"unconfirmed");
  assert.equal((await x.query({groupAliasFor:()=>"fixture-b"})).delivery,"unknown");
  x.journal[2].MESSAGE=x.journal[2].MESSAGE.replace("fetch","prepared");
  assert.equal((await x.query({groupAliasFor:()=>"fixture-a"})).delivery,"unknown");
});
test("supports the existing exact ledger API, never treats an unscoped file send as confirmation",async()=>{
  const x=fixture();
  const ret={deliveryScope:"turn",deliverySource:"receipt",firstDeliveryAt:T+4222};
  const qqReplyTiming=async params=>{
    assert.equal(params.messageId,"out");assert.equal(params.includeHost,undefined);return ret;
  };
  const r=await x.query({qqReplyTiming});assert.equal(r.outcome,"confirmed");assert.equal(r.ms.ack,4222);
  ret.firstDeliveryAt=T+500;assert.equal((await x.query({qqReplyTiming})).delivery,"unknown");
  ret.firstDeliveryAt=T+4222;ret.deliverySource="qq_send_log";assert.equal((await x.query({qqReplyTiming})).delivery,"unknown");
  ret.deliverySource="receipt";x.journal.length=0;assert.equal((await x.query({qqReplyTiming})).delivery,"unknown");
});

for (const [label,mutate] of [
  ["dm",x=>x.input.sessionKey=key.replace("group","direct")],
  ["web",x=>x.trigger.__openclaw.transport.channel="web"],["wrong account",x=>x.trigger.__openclaw.transport.accountId="other"],
  ["bot mismatch",x=>x.session.deliveryContext.accountId="other"],["wrong route",x=>x.session.lastTo="group:"+"b".repeat(32)],
  ["different session",x=>x.raw.sessionId="00000000-0000-4000-8000-000000000002"],["wrong history key",x=>x.raw.sessionKey=key+"x"],
  ["outbound target",x=>x.answer.__openclaw.transport={to:"qqbot:group:"+"c".repeat(32)}],
  ["wrong reply",x=>x.answer.__openclaw.transport={replyToId:"other"}],
  ["duplicate input",x=>x.raw.messages.push({...x.trigger,__openclaw:{...x.trigger.__openclaw,id:"other"}})],
  ["duplicate ID",x=>x.answer.__openclaw.id="in"],["replay after boundary",x=>x.raw.messages.push({role:"system"},x.answer)],
  ["mismatched source",x=>x.trigger.__openclaw.runId="ROBOTother"],["stale timestamp",x=>x.input.at=String(T+91)],
  ["forged query",x=>x.input.messageId="ROBOT_test_incoming"],["oversize",x=>x.raw.messages.push(...new Array(999).fill({role:"system"}))],
  ["tool-result disguised as user",x=>x.trigger.content=[{type:"tool_result"}]],
]) test("fails before journal or audit on "+label,async()=>{
  const x=fixture().success();mutate(x);blocked(await x.query());assert.equal(x.calls,0);assert.equal(x.reads,0);
});
for (const [label,mutate] of [
  ["another session",x=>x.events[0].sessionId="other"],["another agent",x=>x.events[1].agentId="side"],
  ["another group",x=>x.events[0].sessionKey="other"],["another run",x=>x.events[1].runId="other"],
  ["duplicate start",x=>x.events.push({...x.events[0]})],["duplicate end",x=>x.events.push({...x.events[1]})],
  ["time reversal",x=>x.events[1].occurredAt=T+10],["audit page cap",x=>x.events.push(...new Array(30).fill({kind:"other"}))],
]) test("audit isolation — "+label,async()=>{
  const x=fixture().success();mutate(x);blocked(await x.query());assert.equal(x.reads,0);
});
for (const [label,mutate] of [
  ["reused PID",x=>x.journal[1]._SYSTEMD_INVOCATION_ID="3".repeat(32)],["new boot",x=>x.journal[2]._BOOT_ID="4".repeat(32)],
  ["wrong PID",x=>x.journal[2]._PID="66"],["group collision",x=>x.journal[2].MESSAGE=x.journal[2].MESSAGE.replace("aaaaaa","abcdef")],
  ["wrong account",x=>x.journal[2].MESSAGE=x.journal[2].MESSAGE.replace("[default]","[alt]")],
  ["duplicate ingress",x=>x.journal.push(x.journal[0])],["duplicate partial",x=>x.journal.push(x.journal[1])],
  ["time reversal",x=>x.journal[1].__REALTIME_TIMESTAMP=String((T+2280)*1000)],
  ["malformed tail",x=>x.journal[2].MESSAGE+=" status=failed"],["redeclared phase",x=>x.journal[2].MESSAGE+=" phase=received"],
]) test("journal isolation — "+label,async()=>{
  const x=fixture().success();mutate(x);assert.equal((await x.query()).outcome,"conflict");
});
test("invalid journal provenance cannot produce a matched confirmation",async()=>{
  for (const change of [{_UID:"1"},{_SYSTEMD_USER_UNIT:"foreign.service"},{_PID:"0"},{_BOOT_ID:"a"},{__REALTIME_TIMESTAMP:"0"}]) {
    const x=fixture().success();Object.assign(x.journal[2],change);
    assert.equal((await x.query()).delivery,"unknown");
  }
});
test("neither nearby events, a quoted tag nor fresh file evidence suffice",async()=>{
  for (const mutate of [
    x=>x.journal[2].MESSAGE=x.journal[2].MESSAGE.replace(x.run,"ROBOTother"),
    x=>x.journal[2].MESSAGE="fake "+x.journal[2].MESSAGE,
    x=>x.journal[2].MESSAGE=x.journal[2].MESSAGE.replace("id="+x.run,"id=ROBOT...truncated"),
  ]) {
    const x=fixture().success();mutate(x);const r=await x.query();
    assert.equal(r.delivery,"unknown");assert.equal(r.ms.ack,null);
  }
});
test("short reads retain unknowns, skip extra IO when scope is unsupported",async()=>{
  for (const data of ["","invalid-json"," ".repeat(256*1024+1),new Array(129).fill("{}").join("\n")]) {
    const x=fixture().success();const a=await x.query({readJournal:async()=>data});
    assert.notEqual(a.evidence,"matched");assert.equal(a.delivery,"unknown");
  }
  for (const gatewayUrl of ["not-a-url","https://localhost/","wss://example.invalid","ws://localhost.invalid"]) {
    const x=fixture();const r=await x.query({gatewayUrl});assert.equal(x.reads,0);assert.equal(r.evidence,"unavailable");
  }
  const x=fixture();const a=await x.query({audit:async()=>{throw Error("private_error");}});
  assert.equal(a.evidence,"unavailable");assert.equal(x.reads,0);
});
test("audit alone preserves only its own result, never uses other messages from the session",async()=>{
  const x=fixture().silent();x.journal.length=0;
  const s=await x.query();assert.equal(s.decision,"silent");assert.equal(s.evidence,"missing");assert.equal(s.delivery,"unknown");
  x.events.length=0;const none=await x.query();blocked(none);assert.equal(none.decision,"unknown");
});
test("file origin widens a short query but clock and identity conflicts fail closed",async()=>{
  const x=fixture().success();x.trigger.timestamp=T+2600;x.input.at=String(T+2600);
  x.events[0].occurredAt=T+2500;
  const items=[{id:x.run,group:G.slice(0,6),at:T,elapsed:0,phase:"received",prefix:"[qqbot] [default] "}];
  const logs={refresh:async()=>({status:"ready"}),recordsFor:()=>items};
  assert.equal((await x.query({logs})).outcome,"confirmed");assert.equal(x.guards[0].lo,T-150);
  items.push({...items[0],at:T+30});
  assert.equal((await x.query({logs})).outcome,"conflict");
});
test("same login coalesces, values are copied, refresh throttled and logout evicts cache",async()=>{
  const x=fixture().success();const read=x.factory();
  const [a,b]=await Promise.all([read(x.input),read(x.input)]);assert.equal(x.calls,1);
  a.ms.start=8;assert.equal(b.ms.start,1200);assert.equal((await read(x.input)).ms.start,1200);
  x.input.refresh=true;x.now+=1499;await read(x.input);assert.equal(x.calls,1);
  x.now++;await read(x.input);assert.equal(x.calls,2);
  x.input.sid="another";await read(x.input);assert.equal(x.calls,3);
  read.logout("another");await read(x.input);assert.equal(x.calls,4);
});
test("in-flight owner logout cannot repopulate or exceed the two-read ceiling",async()=>{
  const x=fixture().success();let resolve;
  const wait=new Promise(r=>{resolve=r;});
  const read=x.factory({audit:async()=>{await wait;return {events:x.events};}});
  const first=read(x.input),second=read({...x.input,sid:"different"});read.logout(H);
  assert.equal((await read({...x.input,sid:"third"})).evidence,"busy");
  resolve();assert.equal((await first).evidence,"unavailable");assert.equal((await second).outcome,"confirmed");
  assert.equal((await read(x.input)).outcome,"confirmed");
  assert.equal(x.reads,2);
});

test("an absent user run ID needs two independent same-source proofs",async()=>{
  const x=fixture().success();delete x.trigger.__openclaw.runId;
  assert.equal((await x.query()).outcome,"confirmed");
  x.journal.pop();x.journal.shift();
  const missing=await x.query();blocked(missing);assert.equal(missing.run,"unknown");
  const a=fixture().silent();delete a.trigger.__openclaw.runId;
  assert.equal((await a.query()).outcome,"silent");
  a.events.length=0;const noAudit=await a.query();
  blocked(noAudit);assert.equal(noAudit.decision,"unknown");assert.equal(noAudit.ingress,"received");
  const b=fixture().success();b.trigger.__openclaw.runId="";
  blocked(await b.query());assert.equal(b.calls,0);
});
test("file receipt integration reads only a matching, confirmed delivery of this source",async t=>{
  const x=fixture(), hash=v=>createHash("sha256").update(v).digest("hex");
  const k=hash(JSON.stringify(["default","qqbot:group:"+G,x.run]));
  const dir=await mkdtemp(join(tmpdir(),"qq-why-fixture-")), path=join(dir,k+".json");
  t.after(async()=>{await unlink(path);await rmdir(dir);});
  const record={state:"confirmed",type:"delivery",messageId:"resp",preparedAt:T+3290,confirmedAt:T+3333};
  const write=()=>writeFile(path,JSON.stringify({key:k,v:1,operations:{[hash("operation")]:record}}),{mode:0o600});
  let extraReads=0;
  const qqReplyTiming=createQqReplyTiming({receiptsDir:dir,hostPhases:async()=>{
    extraReads++;
    return {state:"matched",version:1,receivedAt:T+125};
  }});
  await write();
  const r=await x.query({qqReplyTiming});
  assert.equal(r.outcome,"confirmed");assert.equal(r.ms.ack,3333);
  record.preparedAt=T-100;await write();
  const earlier=await x.query({qqReplyTiming});
  assert.equal(earlier.delivery,"confirmed");assert.equal(earlier.ms.ack,null);assert.equal(extraReads,0);
  const base={sessionKey:key,messageId:"out",raw:x.raw,session:x.session};
  const regular=await qqReplyTiming(base);
  assert.equal(regular.firstDeliveryAt,T+3333);
  assert.ok(!("journalReceiptConflict" in regular));assert.ok(!JSON.stringify(regular).includes("preparedAt"));
  for (const value of [undefined,null,"",0,NaN,T+0.25,"1800000000000"]) {
    assert.deepEqual(await qqReplyTiming({...base,receiptOrigin:value}),regular);
  }
  const explicit=await qqReplyTiming({...base,receiptOrigin:T});
  assert.equal(explicit.journalReceiptConflict,true);assert.ok(!("hostTiming" in explicit));
  assert.ok(!JSON.stringify(explicit).includes("preparedAt"));assert.equal(extraReads,0);
  record.preparedAt=T;await write();
  assert.equal((await qqReplyTiming({...base,receiptOrigin:T})).journalReceiptConflict,undefined);
  assert.equal((await qqReplyTiming({...base,receiptOrigin:T-10,includeHost:true})).journalReceiptConflict,true);
  assert.equal(extraReads,1);
  record.preparedAt=T+3290;
  record.state="uncertain";await write();
  assert.equal((await x.query({qqReplyTiming})).delivery,"unknown");
  record.state="confirmed";await write();
  x.answer.__openclaw.transport={messageId:"not-the-same-response"};
  assert.equal((await x.query({qqReplyTiming})).delivery,"unknown");
});
test("duplicate tool result, mismatched issuer or terminal marker plus refused action cannot imply accepted silence",async()=>{
  const x=fixture().silent();
  x.output.details.status="refused";x.answer.content="NO_REPLY";x.raw.messages.push(x.answer);
  assert.notEqual((await x.query()).outcome,"silent");
  x.output.details.status="silent";x.plan.__openclaw.senderIdentity={accountId:"other"};
  assert.equal((await x.query()).outcome,"conflict");
});
test("start, end and source timestamps stay within 180 seconds with no literal IDs in journal arguments",async()=>{
  const x=fixture();x.now=T+600000;x.events.pop();const r=await x.query();
  assert.equal(r.outcome,"started");
  const req=x.guards[0];hide(req);
  assert.ok(req.hi-req.lo<=180000);assert.equal(Object.keys(req).sort().join(" "),"hi lo uid withRequests");
});
test("explicit stale or wrong-owner file evidence does not lend a receipt clock",async()=>{
  for (const [status,account] of [["missing","default"],["stale","default"],["ready","other"]]) {
    const x=fixture().success(), logs={refresh:async()=>({status}),recordsFor:()=>[
      {id:x.run,group:G,phase:"received",accountId:account,elapsed:0,at:T-23000}]};
    assert.equal((await x.query({logs})).outcome,"confirmed");assert.equal(x.guards[0].lo,T-1920);
  }
});
test("silent and failure claims are not drawn from assistant wording, user claims or missing audit pages",async()=>{
  const x=fixture();
  x.trigger.content="NO_REPLY";x.answer.content="stay_silent";
  assert.equal((await x.query()).decision,"unknown");
  const incomplete=await x.query({audit:async()=>({events:x.events,nextCursor:"pending"})});
  blocked(incomplete);assert.equal(incomplete.evidence,"incomplete");
  const y=fixture().silent();y.events[1].status="failed";assert.equal((await y.query()).decision,"unknown");
});
for (const [label,mutate] of [
  ["truncated result",x=>x.output.__openclaw.truncated=true],
  ["truncated plan",x=>x.plan.__openclaw.truncated=true],
  ["aborted plan",x=>x.plan.stopReason="aborted"],
  ["precedes call",x=>x.output.timestamp=x.plan.timestamp-1],
  ["duplicate result",x=>x.raw.messages.push({...x.output,details:{status:"refused"}})],
  ["late tool result",x=>x.output.timestamp=T+5000],
  ["failed marker",x=>x.raw.messages.push({role:"custom",customType:"run-failed-before-reply"})],
]) test("a silence marker cannot bypass incomplete action evidence — "+label,async()=>{
  const x=fixture().silent();mutate(x);assert.notEqual((await x.query()).decision,"silent");
});
test("truncation, a failed finish and a text marker outside the audit never imply silence",async()=>{
  for (const mutate of [m=>m.__openclaw.truncated=true,m=>m.stopReason="length",m=>m.isError=true,
    m=>m.timestamp=T+9200,m=>m.timestamp=T+100]) {
    const x=fixture();x.answer.content="NO_REPLY";mutate(x.answer);
    assert.equal((await x.query()).decision,"unknown");
  }
});
test("a direct-chat hint on a group-shaped identity aborts before IO",async()=>{
  const f=fixture().success();f.session.origin={chatType:"direct"};
  assert.equal((await f.query()).evidence,"conflict");assert.equal(f.calls,0);
});
for (const via of ["receipt","journal"]) test("confirmation before the plugin text has no ordered duration — "+via,async()=>{
  const x=fixture();x.journal.push(x.phase("first-partial",2300));
  if (via==="journal") x.journal.push(x.phase("qq-send-ok",1700));
  const r=await x.query(via==="receipt" ?
    {qqReplyTiming:async()=>({deliverySource:"receipt",deliveryScope:"reply",firstDeliveryAt:T+1800})} : {});
  assert.equal(r.delivery,"confirmed");assert.equal(r.ms.first,2300);
  assert.equal(r.ms.ack,null);assert.equal(r.evidence,"incomplete");
});
test("a passive settlement and a denied silent tool are mutually exclusive",async()=>{
  const x=fixture().silent();x.output.details.status="refused";x.events[2].status="denied";
  const marker={v:1,sourceHash:x.sourceHash,result:"silent",reason:"downstream",stage:"downstream",gate:"with-warm",caught:null,totalMs:22};
  x.journal.push(x.line(3100,"[qq-listen54] "+JSON.stringify(marker)));
  assert.equal((await x.query()).outcome,"conflict");
  x.events.pop();assert.equal((await x.query()).outcome,"conflict");
  x.raw.messages=[x.trigger];x.action("stay_silent","denied");
  assert.equal((await x.query()).outcome,"conflict");
});
test("a contradictory default account field does not override explicit secondary accounts in file prefixes",async()=>{
  for (const prefix of ["[qqbot] [other] ","[qqbot:other] ","[qqbot:default] [qqbot:other] "]) {
    const x=fixture().success(), logs={refresh:async()=>({status:"ready"}),recordsFor:()=>[
      {id:x.run,group:G,phase:"received",accountId:"default",prefix,elapsed:0,at:T-6000}]};
    const r=await x.query({logs});assert.equal(r.delivery,"confirmed");assert.equal(x.guards[0].lo,T-1920);
  }
});
test("censored sender IDs cannot serve as unique anchors even if repeated by other sources",async()=>{
  for (const mask of ["ROBOT***","ROBOT<redacted>","ROBOT...truncated","ROBOT…","ROBOTmasked"]) {
    const x=fixture().success();
    x.trigger.__openclaw.transport.messageId=mask;
    for (const row of x.raw.messages) row.__openclaw.runId=mask;
    for (const e of x.events) e.runId=mask;
    for (const line of x.journal) line.MESSAGE=line.MESSAGE.replace(R,mask);
    blocked(await x.query());assert.equal(x.calls,0);assert.equal(x.reads,0);
  }
});
test("a matching later tool or custom row makes apparent preflight rejection inconclusive",async()=>{
  for (const m of [
    {role:"assistant",content:[{type:"toolCall",name:"example",id:"tt"}]},
    {role:"toolResult",toolName:"example",toolCallId:"tt",content:"private_response"},
    {role:"custom",customType:"run-failed-before-reply"},
    {role:"assistant",content:[],stopReason:"error"}
  ]) {
    const x=fixture().expire();x.raw.messages.push({...m,timestamp:T+400,__openclaw:{id:"x",runId:R}});
    const r=await x.query();assert.equal(r.outcome,"conflict");assert.equal(r.delivery,"unknown");
  }
});
test("deadline clock and the SDK receipt clock have to agree",async()=>{
  const x=fixture().expire();x.journal[2].MESSAGE=x.journal[2].MESSAGE.replace('"elapsedMs":105','"elapsedMs":140000');
  blocked(await x.query());
});
test("prepared before ingress retains delivery confirmation and hides only the interval",async()=>{
  const x=fixture();const r=await x.query({qqReplyTiming:async ({receiptOrigin})=>{
    assert.equal(receiptOrigin,T);
    return {deliverySource:"receipt",deliveryScope:"reply",firstDeliveryAt:T+3400,journalReceiptConflict:true};
  }});
  assert.equal(r.delivery,"confirmed");assert.equal(r.ms.ack,null);
});
test("refreshing after new historical transport evidence never reuses a stale receipt verdict",async()=>{
  const x=fixture();
  const read=x.factory({qqReplyTiming:async()=>({deliverySource:"receipt",deliveryScope:"reply",firstDeliveryAt:T+3344})});
  assert.equal((await read(x.input)).delivery,"confirmed");
  x.answer.__openclaw.transport={messageId:"another"};
  await read(x.input);assert.equal(x.calls,2);
  x.answer.__openclaw.transport={channel:"other"};assert.equal((await read(x.input)).outcome,"conflict");
});

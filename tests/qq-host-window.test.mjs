import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createQqHostPhases} from "../qq-host-phases.mjs";

const T=Date.UTC(2026,4,3,10);
const sid="00000000-0000-4000-8000-000000000001";
const group="b".repeat(32), sessionKey="agent:main:qqbot:group:"+group;
const digest=s=>createHash("sha256").update(s).digest("hex").slice(0,16);
const hint={receivedAt:T,allowReceivedHint:true};
const manual={refresh:true};
function gate() {
  let release;
  const promise=new Promise(resolve=>{release=resolve});
  return {promise,release};
}

// Times relative to an artificial journal clock. The mock applies the actual
// --since/--until interval; feeding all rows would hide the missing-ingress bug.
const defaultStart=2400, defaultPartial=5600, narrowStart=defaultStart-2000;
function harness({start=defaultStart,end=7000,trigger=start,partial=defaultPartial}={}) {
  const x={t:0,queries:[],reads:[],pause:null,adjust:r=>r,tail:r=>r};
  const input=(opts={},run="ROBOT-synthetic")=>({
    sessionKey,session:{key:sessionKey,sessionId:sid},rawSessionId:sid,inbound:run,
    route:{scope:"group",accountId:"default",targetId:group},
    trigger:{role:"user",timestamp:T+trigger,__openclaw:{runId:run,transport:{channel:"qqbot",accountId:"default",messageId:run}}},
    selected:{role:"assistant",timestamp:T+end-1,__openclaw:{runId:run}},...opts
  });
  const row=(offset,MESSAGE)=>({_UID:"42",_PID:"901",_SYSTEMD_USER_UNIT:"openclaw-gateway.service",
    _BOOT_ID:"a".repeat(32),_SYSTEMD_INVOCATION_ID:"c".repeat(32),
    __REALTIME_TIMESTAMP:String((T+offset)*1000+321),MESSAGE});
  const latency=(run,phase,at,elapsed=at)=>row(at,"[qqbot] [default] [qq-latency] id="+run+
    " group="+group.slice(0,6)+" phase="+phase+" elapsedMs="+elapsed);
  const setup=run=>row(170,"[qq-setup119] "+JSON.stringify({v:1,run:digest(run),wall:T+152,ms:18,module:null,catalog:null,policy:11,vision:7}));
  const mailbox=run=>row(1600,"[qq-admission-passive] "+JSON.stringify({v:1,phase:"mailbox-selected",runH:digest(run),
    messageH:null,sessionH:digest(sessionKey),seq:2,initialHolderSeq:1,initialHolderRunH:digest("prior"),initialHolderMessageH:null,
    reserveToSelectMs:1550,anotherClaimHeldMs:1549,withoutClaimMs:1}));
  const rows=(run="ROBOT-synthetic")=>[latency(run,"received",0),setup(run),latency(run,"first-partial",partial)];
  const lookup=createQqHostPhases({
    uid:42,now:()=>T+200000+x.t,gatewayUrl:"ws://127.0.0.1:12345",
    audit:async request=>{
      x.queries.push(request);
      const base={runId:request.runId,sessionId:sid,sessionKey,agentId:"main",kind:"agent_run"};
      return x.adjust({events:[
        {...base,action:"agent.run.started",status:"started",occurredAt:T+start},
        {...base,action:"agent.run.finished",status:"succeeded",occurredAt:T+end}
      ]});
    },
    readJournal:async q=>{
      x.reads.push(q);
      if(x.pause)await x.pause.promise;
      if (x.raw!=null) return x.raw;
      return x.tail(rows()).filter(r=>{
        const at=Number(r.__REALTIME_TIMESTAMP)/1000;
        return at>=q.lo && at<=q.hi;
      }).map(r=>JSON.stringify(r)).join("\n");
    }
  });
  return Object.assign(x,{get:(opts,run)=>lookup(input(opts,run)),rows,latency,mailbox});
}

test("a late transcript needs an approved file hint; the actual ingress still comes from the journal",async()=>{
  for (const [start,end,partial] of [[2400,7000,5600],[2800,11000,7900]]) {
    const x=harness({start,end,partial});
    for (const allowReceivedHint of [undefined,false,1,"true"]) {
      assert.equal((await x.get({receivedAt:T,allowReceivedHint})).state,"missing");
    }
    assert.equal(x.reads.length,1);
    assert.equal(x.reads[0].lo,T+start-2000);
    const r=await x.get(hint);
    assert.equal(r.state,"matched");assert.equal(r.receivedAt,T);assert.equal(r.beforeAgentMs,start);
    assert.equal(r.firstTextMs,partial);assert.equal(r.setup.ms,18);
    assert.deepEqual(x.reads[1],{lo:T-150,hi:T+end+250,uid:42});
    assert.equal((await x.get()).state,"missing");
    assert.deepEqual(await x.get(hint),r);assert.equal(x.reads.length,2);
    assert(!Object.hasOwn(r,"hintLo"));assert(!Object.hasOwn(r,"agentWindowMs"));
  }
});

test("a file timestamp only widens within budget, never supplies receipt or resolves repeated ingress",async()=>{
  for(const [kind,state] of [["missing","missing"],["foreign","missing"],["repeated","ambiguous"],["process","ambiguous"],["boot","ambiguous"],["invocation","ambiguous"],["group","ambiguous"]]){
    const x=harness();
    x.tail=rows=>{
      switch(kind){
        case "missing":rows.shift();break;
        case "foreign":return x.rows("ROBOT-another");
        case "repeated":rows.push({...rows[0]});break;
        case "process":rows[2]._PID="902";break;
        case "boot":rows[2]._BOOT_ID="d".repeat(32);break;
        case "invocation":rows[2]._SYSTEMD_INVOCATION_ID="d".repeat(32);break;
        case "group":rows[0].MESSAGE=rows[0].MESSAGE.replace("bbbbbb","aaaaaa");break;
      }
      return rows;
    };
    assert.deepEqual(await x.get(hint),{version:1,state},kind);
  }
  for (const receivedAt of [null,undefined,NaN,""+T,T+.5,Infinity,T-180001,T+3000]) {
    const x=harness();
    assert.equal((await x.get({...hint,receivedAt})).state,"missing");
    assert.equal(x.reads[0].lo,T+narrowStart);
  }
});

test("the widening allowance includes exactly 150 ms of skew and never hides file conflicts",async()=>{
  for (const offset of [-150,0,150]) {
    const x=harness(), r=await x.get({...hint,receivedAt:T+offset});
    assert.equal(r.state,"matched");assert.equal(r.receivedAt,T);
    assert.equal(r.beforeAgentMs,2400);assert.equal(x.reads[0].lo,T+offset-150);
  }
  const x=harness();
  assert.equal((await x.get({...hint,receivedAt:T-151})).state,"ambiguous");
  assert.equal((await x.get({...hint,firstTextMs:defaultPartial-1})).state,"ambiguous");
  assert.equal((await x.get({...hint,firstTextMs:5600})).state,"matched");
  assert.equal(x.reads.length,2);
});

test("an unchanged lookup shares journal evidence but validates every file observation",async()=>{
  const x=harness({trigger:750});
  const values=await Promise.all([x.get(),x.get(hint),x.get({...hint,receivedAt:T+151}),x.get({...hint,receivedAt:NaN})]);
  assert.deepEqual(values.map(v=>v.state),["matched","matched","ambiguous","ambiguous"]);
  assert.equal(x.reads.length,1);assert.equal(x.reads[0].lo,T-1250);
});

test("delayed snapshots racing a narrower lookup cannot share missing or conflicting evidence",async()=>{
  for (const reverse of [true,false]) {
    const x=harness();x.pause=gate();
    const requests=[undefined,hint,{...hint,firstTextMs:defaultPartial-1},hint];
    if(reverse)requests.reverse();
    const work=requests.map(opts=>x.get(opts));
    await Promise.resolve();x.pause.release();
    const results=await Promise.all(work);if(reverse)results.reverse();
    assert.deepEqual(results.map(v=>v.state),["missing","matched","ambiguous","matched"]);
    assert.equal(x.reads.length,2);assert.equal(x.queries.length,2);
    assert.equal((await x.get(hint)).state,"matched");assert.equal((await x.get()).state,"missing");
  }
});

test("a newly approved, wider lookup survives the cooldown of a narrow manual miss",async()=>{
  const x=harness();
  assert.equal((await x.get(manual)).state,"missing");
  assert.equal((await x.get({...hint,...manual})).state,"matched");
  assert.equal((await x.get({...hint,...manual})).state,"matched");
  assert.equal((await x.get(manual)).state,"missing");
  assert.equal(x.reads.length,2);
});

test("audit ownership, pre-agent bounds and the 180 s total query limit stay mandatory",async()=>{
  const x=harness({end:179600});assert.equal((await x.get(hint)).state,"matched");
  assert.equal(x.reads[0].hi-x.reads[0].lo,180000);
  const y=harness({end:179601});
  assert.equal((await y.get(hint)).state,"missing");
  assert.equal(y.reads[0].lo,T+narrowStart);assert(y.reads[0].hi-y.reads[0].lo<=180000);
  for (const opts of [{end:narrowStart+180001-250},{trigger:defaultStart+1501},{trigger:defaultStart-120001}]){
    const z=harness(opts);assert.equal((await z.get(hint)).state,"unverified");assert.equal(z.reads.length,0);
  }
  for(const mutate of [
    r=>r.events[0].runId="ROBOT-other",r=>r.events[0].sessionId="wrong",r=>r.events[0].sessionKey="wrong",
    r=>r.events[1].agentId="other",r=>r.events.push(r.events[0]),r=>r.events[0].status="failed"
  ]) {
    const z=harness();z.adjust=r=>{mutate(r);return r};
    assert.equal((await z.get(hint)).state,"unverified");assert.equal(z.reads.length,0);
  }
  const z=harness();z.adjust=r=>({...r,hasMore:true});
  assert.equal((await z.get(hint)).state,"incomplete");assert.equal(z.reads.length,0);
});

test("a manual request immediately refreshes ordinary missing, short-lived and 30 s caches",async()=>{
  for (const mode of ["missing","no-setup","complete"]) {
    // Use an on-time trigger so this test isolates the refresh regression.
    const x=harness({trigger:750});
    x.tail=rows=>mode==="missing"?[]:mode==="no-setup"?[rows[0],rows[2]]:rows;
    const first=await x.get(hint);assert.equal(first.state,mode==="missing"?"missing":"matched");
    assert.equal(first.mailbox,undefined);
    x.tail=rows=>[...rows,x.mailbox("ROBOT-synthetic")];
    for (const refresh of [undefined,0,1,"true",false]) assert.deepEqual(await x.get({...hint,refresh}),first);
    assert.equal(x.reads.length,1);
    const refreshed=await x.get({...hint,...manual});
    assert.equal(refreshed.state,"matched");assert.equal(refreshed.mailbox.waitMs,1550);
    assert.equal(x.reads.length,2);assert.deepEqual(await x.get(hint),refreshed);
  }
});

test("refresh coalesces in-flight reads, starts cooldown on completion and preserves per-caller conflicts",async()=>{
  for(const firstManual of [false,true]){
    const x=harness({trigger:750});x.pause=gate();
    const a=x.get({...hint,refresh:firstManual}), others=Array.from({length:24},()=>x.get({...hint,...manual}));
    const bad=x.get({...hint,...manual,firstTextMs:4000});
    await Promise.resolve();x.t+=1700;x.pause.release();
    const results=await Promise.all([a,...others]);assert(results.every(r=>r.state==="matched"));
    assert.equal((await bad).state,"ambiguous");assert.equal(x.reads.length,1);
    x.t+=1499;assert.equal((await x.get({...hint,...manual})).state,"matched");assert.equal(x.reads.length,1);
    x.t++;await x.get({...hint,...manual});assert.equal(x.reads.length,2);
    x.t+=1499;await x.get(hint);await x.get({...hint,...manual});assert.equal(x.reads.length,2);
    x.t++;await x.get({...hint,...manual});assert.equal(x.reads.length,3);
  }
});

test("simultaneous refreshes obey the two-lookup cap, including retry after a busy response",async()=>{
  const x=harness({trigger:750});await x.get(hint);x.pause=gate();
  const a=x.get({...hint,...manual},"ROBOT-second"), b=x.get({...hint,...manual},"ROBOT-third");
  assert.deepEqual(await x.get({...hint,...manual}),{version:1,state:"busy"});
  assert.equal((await x.get(hint)).state,"matched");
  x.pause.release();await Promise.all([a,b]);
  assert.equal(x.reads.length,3);assert.equal((await x.get({...hint,...manual})).state,"matched");assert.equal(x.reads.length,4);
});

test("normal TTLs, forced reads and the journal line and byte caps are independent",async()=>{
  const x=harness({trigger:750});await x.get(hint);x.t+=29999;await x.get(hint);assert.equal(x.reads.length,1);
  x.t++;await x.get(hint);assert.equal(x.reads.length,2);
  x.raw="";await x.get({...hint,...manual});assert.equal(x.reads.length,3);
  x.t+=2999;await x.get(hint);assert.equal(x.reads.length,3);
  x.t++;await x.get(hint);assert.equal(x.reads.length,4);
  for (const [raw,state] of [["{}\n".repeat(128),"missing"],["{}\n".repeat(129),"incomplete"],
    [" ".repeat(262144),"missing"],[" ".repeat(262145),"incomplete"]]){
    x.t+=1500;x.raw=raw;
    const r=await x.get({...hint,...manual});assert.deepEqual(r,{version:1,state});
  }
});

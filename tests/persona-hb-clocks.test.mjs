import test from "node:test";
import assert from "node:assert/strict";
import {evaluate,defaultCase,groupScene} from "../public/persona-rehearsal-rules.js";

const A="group:"+"a".repeat(32), B="group:"+"b".repeat(32);
const today=Date.parse("2026-12-31T11:00:00+08:00");
const inScope=key=>({key,inScope:true,available:true,fresh:true});
const trial=(scope,overrides={})=>({...defaultCase(),mode:"idle",time:"14:00",silence:420,scope,...overrides});
function config(now=today){
  const limits={quietThresholdMin:120,minIntervalMin:120,quietHoursStart:2,quietHoursEnd:8,requireReason:true};
  return {
    consumers:true,h:{enabled:true,c2c:{enabled:true},techMode:{enabled:false},
      perGroup:{[A]:{enabled:true,proactive:true}},
      c2cProactive:{...limits,enabled:true,dailyCap:1,pauseAfterUnanswered:2,checkEveryMin:30},
      proactive:{...limits,mode:"heartbeat",perGroupDailyCap:1,triggerProbability:1,backoffAfterIgnored:0,heartbeatIntervalMin:25}},
    scenes:{version:1,now,ready:true,applied:true,available:[{key:A},{key:B}],groups:{}},
    runtime:{live:{gateInstalled:true},
      c2c:{ownerConfigured:true,installed:true,optedOut:false,proactive:{exitKnown:true,optedOut:false,circuit:{open:false}}},
      heartbeat:{version:1,now,available:true,groups:[inScope(A),inScope(B)],private:{available:true,fresh:true}}}
  };
}

test("group heartbeat never borrows aggregate or another group's availability or delivery hold",()=>{
  const cfg=config(), hb=cfg.runtime.heartbeat;
  for(const available of [true,false,null]){
    hb.available=available;
    for(const groups of [[],[{...inScope(B),available,retryHold:true}],null,
      [inScope(A),{...inScope(A),available:false,retryHold:true}],
      [{...inScope(A),inScope:null}],[{key:A,available:true}],[{...inScope(A),fresh:false}]]){
      hb.groups=groups;
      const r=evaluate(cfg,trial(A));
      assert.equal(r.rows.heartbeat.tone,"maybe");
      assert.equal(r.headline.tone,"maybe");
      assert.equal(r.rows.retryHold,undefined);
      assert.doesNotMatch(JSON.stringify(r.rows),/本群允许|心跳执行入口可用/);
    }
  }
});

test("explicit exclusion is a scope block, not an unavailable runtime",()=>{
  const cfg=config();
  cfg.scenes.available=[{key:B}];
  cfg.runtime.heartbeat.groups=[{...inScope(A),inScope:false,available:null,fresh:false},inScope(B)];
  const result=evaluate(cfg,trial(A));
  assert.equal(result.headline.tone,"stop");
  assert.match(result.headline.title,/授权范围/);
  assert.equal(result.rows.heartbeat.tone,"idle");
  assert.equal(evaluate(cfg,trial(B)).headline.tone,"info");
});

test("authorized groups retain their own controls, availability and day-specific hold",()=>{
  const cfg=config(),hb=cfg.runtime.heartbeat;
  hb.available=false;
  hb.groups=[{...inScope(B),available:false},{...inScope(A),retryHold:true}];
  assert.equal(evaluate(cfg,trial(A)).rows.retryHold.tone,"stop");
  assert.equal(evaluate(cfg,trial(A,{day:1})).headline.tone,"info");
  assert.equal(evaluate(cfg,trial(B)).rows.heartbeat.tone,"stop");
  cfg.h.perGroup[A].proactive=false;
  assert.equal(evaluate(cfg,trial(A,{day:1})).rows.groupGate.tone,"stop");
  cfg.h.perGroup[A].proactive=true;
  cfg.h.proactive.perGroupDailyCap=0;
  assert.equal(evaluate(cfg,trial(A,{day:1})).rows.cap.tone,"stop");
});

test("private pause is assessed at simulated UTC+8 time, including the exact expiry",()=>{
  const cfg=config();
  cfg.runtime.c2c.proactive.circuit={open:true,untilMs:today+90*60000};
  const at=(time,day=0)=>evaluate(cfg,trial("private",{time,day}));
  assert.equal(at("12:29").rows.circuit.tone,"stop");
  assert.equal(at("12:30").headline.tone,"info");
  assert.equal(at("14:00",1).headline.tone,"info");
  assert.equal(at("10:00").rows.circuit.tone,"maybe");
  cfg.runtime.heartbeat.private.retryHold=true;
  assert.equal(at("14:00").rows.retryHold.tone,"stop");
  assert.equal(at("14:00",1).rows.retryHold,undefined);
  cfg.h.c2cProactive.dailyCap=0;
  assert.equal(at("14:00",1).rows.cap.tone,"stop");
});

test("a pause spanning midnight follows the local day and does not bypass independent quiet hours",()=>{
  const now=Date.parse("2026-12-31T23:20:00+08:00");
  const cfg=config(now),untilMs=now+2*3600000;
  cfg.runtime.c2c.proactive.circuit={open:true,untilMs};
  cfg.scenes.groups[A]={mode:"friends",night:false,quietUntil:untilMs};
  for(const [time,active] of [["01:19",true],["01:20",false]]){
    const s=trial("private",{time,day:1});
    const r=evaluate(cfg,s);
    assert.equal(r.rows.circuit.tone,active?"stop":"info");
    assert.equal(groupScene(cfg.scenes,{...s,scope:A}).mention,active);
  }
  assert.equal(evaluate(cfg,trial("private",{time:"02:00",day:1})).rows.quiet.tone,"stop");
});

test("invalid pause evidence stays unknown and a group clock cannot substitute for the private clock",()=>{
  const cfg=config();
  for(const untilMs of [undefined,null,0,today-1,"12:30",Infinity]){
    cfg.runtime.c2c.proactive.circuit={open:true,untilMs};
    assert.equal(evaluate(cfg,trial("private")).rows.circuit.tone,"maybe");
  }
  cfg.runtime.c2c.proactive.circuit={open:true,untilMs:today+3600000};
  delete cfg.runtime.heartbeat.now;
  assert.equal(evaluate(cfg,trial("private")).rows.circuit.tone,"maybe");
  assert.equal(groupScene(cfg.scenes,trial(A,{day:2})).tone,"maybe");
  assert.equal(groupScene(cfg.scenes,trial(A,{time:"24:00"})).tone,"maybe");
});

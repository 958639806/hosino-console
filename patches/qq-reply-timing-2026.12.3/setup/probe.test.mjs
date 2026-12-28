import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { createContext, runInContext } from "node:vm";
import { createQqSampler } from "./probe.mjs";
import { createQqHostPhases } from "../../../qq-host-phases.mjs";

// 仅构造虚拟输入。独立环境中不读取真实网关变量、系统日志或会话。
const epoch = Date.now();
const group = randomUUID().replaceAll("-", "");
const sid = randomUUID(), runId = "ROBOT" + randomUUID();
const options = {agentId:"main",accountId:"default",groups:[group],limit:2,until:epoch+60000};
const sessionKey = "agent:main:qqbot:group:" + group;
const ctx = {sessionKey,runId,agentId:"main",agentAccountId:"default",trigger:"user",
  messageProvider:"qqbot",chatType:"group",inputProvenance:{kind:"external_user",sourceChannel:"qqbot"}};
const request = {runId,run:{},profilerEnabled:true};

function fixture(config = options, log) {
  const lines = [];
  let time = 0;
  const sandbox = createContext({
    process:{env:{HOSINO_QQ_SETUP:config == null ? undefined : JSON.stringify(config)},
      getBuiltinModule:process.getBuiltinModule},
    performance:{now:()=>time}, Date:{now:()=>epoch+time},
    console:{info:log ?? (line=>{lines.push(line);})},
  }, {codeGeneration:{strings:false,wasm:false}});
  runInContext('/sentinel/.test("sentinel")',sandbox);
  const sampler = runInContext("(" + createQqSampler.toString() + ")()", sandbox);
  return {sampler,lines,at:t=>{time=t;},lastInput:()=>runInContext("RegExp.input",sandbox)};
}

test("默认禁用，拒绝错误身份、空名单、无界次数和超期配置", () => {
  assert.equal(fixture(null).sampler, undefined);
  for (const edit of [{agentId:"other"},{accountId:"other"},{groups:[]},{groups:["*"]},
    {groups:[group,group]},{limit:0},{limit:21},{limit:1.5},{until:epoch},{until:epoch+86400001},{extra:1}]) {
    assert.equal(fixture({...options,...edit}).sampler, undefined);
  }
});

test("群范围、消息来源、访问器、并发额度和跨截止时间", () => {
  const {sampler,at,lines} = fixture();
  for (const extra of [{agentId:"other"},{agentAccountId:"other"},{chatType:"direct"},
    {sessionKey:sessionKey+"x"},{messageProvider:"other"},{inputProvenance:{kind:"internal_system"}},
    {scheduledAutomation:{}},{incognito:true},{currentInboundAudio:true},{images:[{}]},{media:[{}]},
    {currentInboundEventKind:"room_event"},{trustedInternalHandoff:{}},{spawnedBy:"child"}]) {
    for (const tools of [true,false]) assert.equal(sampler(request,{...ctx,...extra},tools), undefined);
  }
  let reads = 0;
  const trap = () => {reads++; throw Error();};
  assert.equal(sampler(request,Object.defineProperty({...ctx},"media",{get:trap}),true), undefined);
  assert.equal(sampler(request,new Proxy(ctx,{get:trap,getOwnPropertyDescriptor:trap}),false), undefined);
  assert.equal(reads,0);
  assert.equal(sampler({...request,profilerEnabled:false},ctx,true), undefined);
  assert.equal(sampler(request,{...ctx,trigger:"heartbeat"},true), undefined);
  const first = sampler(request,ctx,false), second = sampler(request,ctx,true);
  assert.equal(sampler(request,ctx,true), undefined);
  first(3); second(1); second(2); second(5);
  at(60000); first(4);
  assert.equal(second("suffix"),"");
  assert.equal(lines.length,0);
});

test("准备路径拒绝明确冲突，保留可选字段缺省兼容，正则静态输入不变", () => {
  const {sampler,lastInput} = fixture();
  assert.equal(lastInput(),"sentinel");
  for (const change of [{trigger:"heartbeat"},{messageChannel:"elsewhere"},{runId:runId+"x"},
    {accountId:"other"},{agentAccountId:"other"},{sessionKey:sessionKey+"x"}]) {
    assert.equal(sampler(request,{...ctx,...change},false),undefined);
    for (const key of ["run","sessionCtx","replyRoute"]) {
      assert.equal(sampler({...request,[key]:change},ctx,false),undefined);
    }
  }
  for (const key of ["AccountId","originatingAccountId","OriginatingChannel","originatingChannel","ChatType"]) {
    assert.equal(sampler({...request,sessionCtx:{[key]:"other"}},ctx,false),undefined);
  }
  const minimal = {sessionKey,agentId:"main",messageProvider:"qqbot",chatType:"group"};
  for (const id of ["ROBOT","ROBOT ","ROBOTñ","ROBOT\n","ROBOT"+"x".repeat(252)]) {
    assert.equal(sampler({...request,runId:id},minimal,false),undefined);
  }
  const long = ("x".repeat(500000)+runId).slice(500000);
  assert.equal(typeof sampler({...request,runId:long},minimal,false),"function");
  assert.equal(typeof sampler(request,ctx,true),"function");
  assert.equal(lastInput(),"sentinel");
});

test("计时输出的同步异常和异步拒绝均不会中断宿主", async () => {
  for (const log of [()=>{throw Error();},async()=>{throw Error();}]) {
    const {sampler} = fixture(options,log);
    const step = sampler(request,ctx,false);
    step(3); step(4);
    await new Promise(resolve=>setImmediate(resolve));
  }
});

test("日志按同轮证据通过控制台解析，缺测留空", async () => {
  const {sampler,at,lines} = fixture();
  at(10);
  const step = sampler(request,ctx,false);
  at(11); step(1); at(20); step(2); at(22); step(3); at(25); step(4);
  const hash = createHash("sha256").update(runId).digest("hex").slice(0,16);
  assert.deepEqual(lines, ["[qq-setup119] "+JSON.stringify({v:1,run:hash,wall:epoch+10,
    ms:15,module:1,catalog:9,policy:2,vision:3})]);
  at(50);
  const filter = sampler(request,ctx,true);
  at(51); filter(1); at(53); filter(2); at(54); filter(3); at(604); filter(4); at(607); filter(5);
  const suffix = filter("suffix");
  const journal = [
    [0,"[qqbot] [default] [qq-latency] id="+runId+" group="+group+" phase=received elapsedMs=0"],
    [25,lines[0]],
    [610,"codex app-server dynamic tool build timings runId="+runId+" sessionId="+sid+
      " phase=runtime-tools totalMs=560 stages=codex-filtering:557ms@560ms"+suffix],
  ];
  const events = ["started","finished"].map((action,i)=>({kind:"agent_run",agentId:"main",
    runId,sessionKey,sessionId:sid,action:"agent.run."+action,status:i?"succeeded":"started",
    occurredAt:epoch+(i?800:30)}));
  const input = {sessionKey,session:{key:sessionKey,sessionId:sid},rawSessionId:sid,
    route:{scope:"group",accountId:"default",targetId:group},inbound:runId,
    trigger:{role:"user",timestamp:epoch,__openclaw:{runId,
      transport:{channel:"qqbot",accountId:"default",messageId:runId}}},
    selected:{role:"assistant",timestamp:epoch+700,__openclaw:{runId}}};
  const read = rows => createQqHostPhases({uid:1,gatewayUrl:"ws://localhost",audit:async()=>({events}),
    readJournal:async()=>rows.map(([ms,MESSAGE])=>JSON.stringify({MESSAGE,_UID:"1",_PID:"1",
      _BOOT_ID:"1".repeat(32),_SYSTEMD_INVOCATION_ID:"2".repeat(32),
      _SYSTEMD_USER_UNIT:"openclaw-gateway.service",__REALTIME_TIMESTAMP:String((epoch+ms)*1000)})).join("\n"),
  })(input);
  const report = await read(journal);
  assert.equal(report.state,"matched");
  assert.deepEqual(report.setup,{ms:15,moduleMs:1,catalogMs:9,policyMs:2,visionMs:3});
  assert.deepEqual(report.builds,[{phase:"runtime-tools",ms:560,schemaMs:1,profileMs:2,
    shellMs:554,aliasCalled:true,aliasMs:550}]);
  assert.equal((await read(journal.slice(1))).state,"missing");
  const missing = await read(journal.slice(0,1));
  assert.equal(missing.setup,null);
  assert.deepEqual(missing.builds,[]);
});

test("无目录与未调用别名保留区别", () => {
  const {sampler,at,lines} = fixture();
  const setup = sampler(request,ctx,false);
  setup(3); at(2); setup(4);
  const data = JSON.parse(lines[0].slice("[qq-setup119] ".length));
  assert.equal(data.module,null); assert.equal(data.catalog,null);
  const tools = sampler(request,ctx,true);
  tools(1); tools(2); tools(5);
  assert.match(tools("suffix"),/ qqFilterAliasCalled=0 qqFilterAliasMs=0$/);
});

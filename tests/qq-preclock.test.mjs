import assert from "node:assert/strict";
import test from "node:test";
import { readPreclock } from "../qq-preclock.mjs";

const names=("sourceMs scopeMs workspaceMs mediaMs sessionMs modelMs directivesMs inlineMs "+
  "resolverTailMs rebindMs preparedMs runtimeScopeMs admissionMs skillsMs thinkingMs embeddedMs "+
  "accountMs runnerMs queuePromptMs routeMs imagesMs cronMs").split(" ");
const parts=Object.fromEntries(names.map(k=>[k,1]));
const wall=1750000000000;
const scope={runHash:"ab".repeat(8),process:"A",received:wall-10.125,start:wall+100,end:wall+5000};
const front={v:1,sourceHash:scope.runHash,wall,totalMs:22,...parts};
const fast={sourceH:scope.runHash,coldAccepted:true,hotAccepted:false,elapsedMs:12.123};
const record=(tag,data,at,extra={})=>({body:"[qq-"+tag+"] "+JSON.stringify(data),at,process:"A",...extra});
const pre=(data={},extra={})=>record("preclock128",{...front,...data},wall+22,extra);
const hist=(data={},extra={})=>record("history-fast-v1",{...fast,...data},wall+50,extra);
const parse=(...rows)=>readPreclock(rows,scope);
const ok={ms:22,parts,unsegmentedMs:null};
const fastOk={ms:12.123,cold:true,hot:false};
const bad={preclockInvalid:true};
const fastBad={historyFastInvalid:true};

test("22 disjoint stages and prior history are reported separately without identifiers",()=>{
  assert.equal(names.length,22);
  const row=pre();
  const result=parse(hist(),{...row,body:"[qqbot] [default] "+row.body});
  assert.deepEqual(result,{preclock:ok,historyFast:fastOk});
  assert.equal(JSON.stringify(result).includes(scope.runHash),false);
  assert.deepEqual(parse(pre()),{preclock:ok});
  assert.deepEqual(parse(hist()),{historyFast:fastOk});
  assert.deepEqual(parse(),{});
});

test("an omitted runtime interval differs from measured zero and a missing stage",()=>{
  for (const [ms,residue] of [[22.123,1.123],[21,0],[20.984,0]]) {
    assert.deepEqual(parse(pre({runtimeScopeMs:null,totalMs:ms})),
      {preclock:{ms,parts:{...parts,runtimeScopeMs:null},unsegmentedMs:residue}});
  }
  assert.deepEqual(parse(pre({runtimeScopeMs:null,totalMs:20.983})),bad);
  assert.deepEqual(parse(pre({runtimeScopeMs:0,totalMs:21})),
    {preclock:{ms:21,parts:{...parts,runtimeScopeMs:0},unsegmentedMs:null}});
  assert.deepEqual(parse(pre({runtimeScopeMs:undefined})),bad);
  for (const key of names.filter(k=>k!=="runtimeScopeMs")) {
    assert.deepEqual(parse(pre({[key]:null})),bad,key);
    assert.deepEqual(parse(pre({[key]:undefined})),bad,key);
  }
});

test("accounting uses integer microseconds with a 16 microsecond tolerance",()=>{
  for (const totalMs of [21.984,22.016]) assert.equal(parse(pre({totalMs})).preclock?.ms,totalMs);
  for (const totalMs of [21.983,22.017,23]) assert.deepEqual(parse(pre({totalMs})),bad);
  const zero=Object.fromEntries(names.map(k=>[k,0]));
  assert.deepEqual(parse(pre({...zero,totalMs:0})),{preclock:{ms:0,parts:zero,unsegmentedMs:null}});
  assert.deepEqual(parse(pre({...zero,totalMs:0,sourceMs:0.001})),bad);
  const late={...scope,start:wall+120000,end:wall+120001};
  const long=ms=>readPreclock([pre({...zero,totalMs:ms,sourceMs:ms},{at:wall+ms})],late);
  assert.equal(long(120000).preclock?.ms,120000);
  assert.deepEqual(long(120000.001),bad);
});

test("invalid shapes and precision are rejected even with known source",()=>{
  for (const x of ["1",true,false,{},[],null,Infinity,NaN,-1,1.0001]) {
    assert.deepEqual(parse(pre({skillsMs:x})),bad);
    assert.deepEqual(parse(pre({totalMs:x})),bad);
    assert.deepEqual(parse(hist({elapsedMs:x})),fastBad);
  }
  for (const data of [{v:2},{v:"1"},{v:true},{wall:wall+.5},{wall:String(wall)},{other:0}])
    assert.deepEqual(parse(pre(data)),bad);
  const {body}=pre();
  for (const malformed of [
    body.replace('"v":1','"v":1,"v":1'),
    body.replace('"v":1','"v":1.0'),
    body.replace('"wall"', '"sourceHash":"0000000000000000","wall"'),
    body.replace('"skillsMs":1','"skillsMs":1,"skillsMs":1'),
    body+" trailing",body+" ".repeat(4201),body.slice(0,-1),
  ]) assert.deepEqual(parse(pre(),pre({},{body:malformed})),bad);
});

test("wall and receipt boundaries include submillisecond source offsets",()=>{
  const at=t=>parse(pre({},{at:wall+22+t}));
  for (const dt of [-275,275]) assert.deepEqual(at(dt),{preclock:ok});
  for (const dt of [-275.001,275.001,Infinity,NaN]) assert.deepEqual(at(dt),bad);
  const origin=dt=>readPreclock([pre()],{...scope,received:wall+dt});
  assert.deepEqual(origin(35),{preclock:ok});
  assert.deepEqual(origin(35.001),bad);
  const finish=ms=>readPreclock([pre({skillsMs:ms-21,totalMs:ms})],{...scope,start:wall});
  assert.equal(finish(40).preclock?.ms,40);
  assert.deepEqual(finish(40.001),bad);
  assert.deepEqual(readPreclock([pre()],{...scope,start:wall-1}),bad);
});

test("a different process or a second matching observation invalidates only its stream",()=>{
  const p=pre(), h=hist();
  assert.deepEqual(parse(p,{...p},h,{...h}),{preclock:ok,historyFast:fastOk});
  for (const second of [pre({},{at:p.at+.001}),pre({skillsMs:2,sourceMs:0}),pre({},{process:"B"})]) {
    assert.deepEqual(parse(h,p,second),{...bad,historyFast:fastOk});
    assert.deepEqual(parse(second,p,h),{...bad,historyFast:fastOk});
  }
  assert.deepEqual(parse(pre({},{process:"B"})),bad);
  for (const second of [hist({},{at:h.at+.001}),hist({elapsedMs:0}),hist({},{process:"B"})])
    assert.deepEqual(parse(h,p,second),{...fastBad,preclock:ok});
});

test("an unrelated record, embedded tag, or missing scope does not establish identity",()=>{
  for (const hash of [undefined,"cd".repeat(8),scope.runHash.toUpperCase(),scope.runHash+"ff"])
    assert.deepEqual(parse(pre({sourceHash:hash}),hist({sourceH:hash})),{});
  for (const text of ["reply: ","[arbitrary text] ","[qq-latency] id=other ","[a] [b] [c] [d] "])
    assert.deepEqual(parse({...pre(),body:text+pre().body}),{});
  for (const patch of [{runHash:"ab"},{received:NaN},{received:scope.start+1},{end:wall-2},
    {start:scope.start+.001},{process:""},{end:scope.received+200001}])
    assert.deepEqual(readPreclock([pre(),hist()],{...scope,...patch}),{});
  assert.deepEqual(readPreclock([pre()],null),{});
  assert.deepEqual(readPreclock(Array(129).fill(pre()),scope),{});
});

test("history outcomes require two booleans, exclusive hits, and a bounded audit window",()=>{
  for (const [cold,hot] of [[false,true],[true,false],[false,false]]) {
    const got=parse(hist({coldAccepted:cold,hotAccepted:hot,elapsedMs:0}));
    assert.deepEqual(got,{historyFast:{ms:0,cold,hot}});
  }
  for (const data of [{hotAccepted:true},{coldAccepted:1},{coldAccepted:"false"},
    {hotAccepted:null},{extra:"hidden"},{elapsedMs:180000.001}]) assert.deepEqual(parse(hist(data)),fastBad);
  for (const at of [scope.received,scope.end+180])
    assert.deepEqual(parse(hist({},{at})),{historyFast:fastOk});
  for (const at of [scope.received-.001,scope.end+180.001])
    assert.deepEqual(parse(hist({},{at})),fastBad);
});

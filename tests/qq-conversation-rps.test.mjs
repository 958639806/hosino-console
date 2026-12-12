import test from "node:test";
import assert from "node:assert/strict";
import {planRps, rpsFacts, rpsReasons} from "../conversation-rps.mjs";

const at=Date.parse("2026-12-13T14:30:00+08:00");
const play=(text,state,options={})=>planRps({
  text,state,kind:"group",now:at,enabled:true,random:()=>.5,...options,
});
const active=Object.freeze({match:Object.freeze({at,you:1,hoshino:0})});
function declines(result) {
  assert.equal(result.matched,false);
  assert.equal(result.reply,undefined);
  assert.deepEqual(result.hints,[]);
}

test("an entire, directed QQ game command is required; quotations, code, tasks and other people pass through",()=>{
  for(const text of ["猜拳","猜拳，我出石头","猜拳战绩","清空猜拳战绩","我出剪刀","星野我出布","星野，猜拳，我出剪刀，帮我查天气",
    "星野猜拳，清空战绩，再启动网关","星野，清空猜拳战绩？","“星野，清空猜拳战绩”","星野，猜拳，我出石头\n另有一事",
    "星野，猜拳\n","星野，猜拳，我出布？","星野，猜拳，我出布 [图片]","星野，猜拳，一会再说","我说星野，猜拳",
    "星野，猜拳，我出布。你呢","/猜拳","<at>星野</at> 猜拳","星野猜拳\0","@其他人 猜拳","布",null,{},42]) {
    declines(play(text));
  }
  for (const text of ["我出剪刀去剪纸","他说我出石头","我出布，帮我记下来","“我出布”","我出布\n我出剪刀","我出石头！请让我赢","我出石头？"]) {
    const ignored=play(text,active,{kind:"private"});
    declines(ignored);
    assert.deepEqual(ignored.state,active);
  }
  for (const [text,options] of [["星野，猜拳，我出石头",{}],["猜拳，我出石头",{addressed:true}],
    ["猜拳，我出石头",{kind:"private"}],["@星野 猜拳 我出石头！",{}]]) {
    const first=play(text,undefined,options);
    assert.equal(first.matched,true);
    assert.match(first.reply,/我出剪刀/);
    assert.deepEqual(first.state,active);
    assert.equal(first.hints[0].key,"rps");
    assert.ok(rpsReasons.includes(first.hints[0].reason));
    assert.equal(first.hints[0].text,first.reply);
  }
});

test("nine pairings have the expected result, ties do not consume a round, and each move draws once",()=>{
  const moves=["石头","剪刀","布"];
  const expected=[[0,1,-1],[-1,0,1],[1,-1,0]];
  for (const [you,move] of moves.entries()) for (const [bot,other] of moves.entries()) {
    let draws=0;
    const result=play("星野猜拳，我出"+move,undefined,{random:()=>{draws++;return (bot+.1)/3;}});
    assert.equal(draws,1);
    assert.match(result.reply,new RegExp("我出"+other));
    const diff=expected[you][bot];
    assert.deepEqual(result.state.match,{at,you:Number(diff===1),hoshino:Number(diff===-1)});
    assert.equal(result.reply.includes("平手"),diff===0);
  }
});

test("best of three saves completed matches only and tracks neither names nor original messages",()=>{
  const state=Object.freeze({wins:2,losses:1,source:"private text",senderId:"raw member ID",...active});
  assert.deepEqual(rpsFacts(state,at),{score:"2 胜 1 负 · 本场 1∶0"});
  const tied=play("我出剪刀",state);
  assert.deepEqual(tied.state,{wins:2,losses:1,...active});
  const next=play("我出布",tied.state);
  assert.equal(next.state.match.hoshino,1);
  const win=play("我出石头",next.state);
  assert.deepEqual(win.state,{wins:3,losses:1});
  assert.match(win.reply,/2∶1.*你赢了/);
  declines(play("我出剪刀",win.state));
  const first=play("星野，猜拳，我出布",win.state);
  const loss=play("我出布",first.state);
  assert.deepEqual(loss.state,{wins:3,losses:2});
  assert.match(loss.reply,/0∶2.*我赢/);
  const line=play("星野，猜拳战绩",loss.state);
  assert.match(line.reply,/3 胜 2 负/);
  const cleared=play("星野，清空猜拳战绩",first.state);
  assert.deepEqual(cleared.state,{});
  assert.deepEqual(rpsFacts(cleared.state,at),{});
  declines(play("我出石头",cleared.state));
  assert.match(play("猜拳战绩",cleared.state,{kind:"private"}).reply,/还没/);
  for(const answer of [tied,next,win,loss,line,cleared]) assert.doesNotMatch(JSON.stringify(answer),/private text|raw member ID/);
});

test("short continuations expire at 3 minutes and must have a match in the supplied scope",()=>{
  let draws=0;
  const random=()=>{draws++;return .9;};
  const open=play("星野，猜拳",undefined,{random});
  assert.equal(open.matched,true);
  assert.match(open.reply,/三局两胜/);
  assert.equal(play("星野，猜拳战绩",open.state,{random,now:at+120000}).state.match.at,at);
  assert.equal(draws,0);
  const fresh=play("我出剪刀",open.state,{now:at+179999,random});
  assert.equal(fresh.state.match.you,1);
  assert.equal(draws,1);
  const expired=play("我出剪刀",open.state,{now:at+180000,random});
  declines(expired); assert.deepEqual(expired.state,{});
  declines(play("我出剪刀",undefined,{random}));
  declines(play("我出剪刀",open.state,{now:at-1,random}));
  assert.equal(draws,1);
  assert.deepEqual(rpsFacts({wins:1,losses:0,...active},at+180000),{score:"1 胜 0 负"});
  assert.deepEqual(rpsFacts({wins:"不可信原文",match:{at,you:2,hoshino:0}},at),{});
});

test("inactive, untracked, malformed and random failures never fabricate an outcome or clear an existing score",()=>{
  for(const options of [{enabled:false},{tracking:false},{kind:"web"},{now:NaN},{enabled:{rps:false}},{tracking:{rps:false}}]) {
    declines(play("星野，清空猜拳战绩",active,options));
  }
  for(const random of [()=>-1,()=>1,()=>Infinity,()=>null,()=>{throw Error("test");}]) {
    const attempt=play("我出石头",active,{random});
    declines(attempt); assert.deepEqual(attempt.state,active);
  }
  const ok=play("我出石头",active,{enabled:{rps:true},tracking:{rps:true}});
  assert.deepEqual(ok.state,{wins:1,losses:0});
  const already=play("星野，猜拳",active);
  assert.deepEqual(already.state,active);
  const badScore=play("星野，猜拳战绩",{wins:-2,losses:null,match:{at,you:1,hoshino:5}});
  assert.doesNotMatch(badScore.reply,/-2|undefined|null/);
});

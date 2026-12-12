import test from "node:test";
import assert from "node:assert/strict";
import { classifyTurn, planConversation } from "../patches/qq-conversation-2026.12.3/conversation-policy.mjs";

const now = Date.parse("2026-12-13T12:00:00+08:00");
const min = 60_000, day=24*60*min;
const all = {recall:true, emotion:true, relationship:true, nook:true, style:true};
const turn = (text, overrides={}) => planConversation({
  text, now, kind:"group", state:{}, enabled:all, relationship:"auto", ...overrides,
});
const hint = (plan,key) => plan.hints.find(h => h.key===key);
const fresh = {at:now,period:"day",last:"pet",moodId:"happy",sleeping:false};

test("mundane chat stays eligible; tasks, corrections, questions, attachments and emergencies bypass persona", () => {
  for (const s of ["嗯。","好的","哈哈","晚安","我去洗澡了","今天新开的咖啡店还不错","你真聪明呀"]) {
    assert.deepEqual(classifyTurn(s),{task:false,question:false,sensitive:false},s);
  }
  for (const s of ["帮我部署新版","不对，改成蓝色","等一下我说错了","/reset","／model","[图片]","[CQ:record,file=1]","<qqvoice>","https://example.com","github.com/abc/test","看看 a.mjs","发个语音","把这张图片识别一下","继续","批准","Traceback: error","星野，请总结这段话"]) {
    assert.equal(classifyTurn(s).task,true,s);
  }
  for (const s of ["嗯？","你不觉得很好笑吗","难道我说错了","你会不会啊","是不是有点多","为什么","有没有空","你呢","谁说的","怎么办","How does this work"]) assert.equal(classifyTurn(s).question,true,s);
  for (const s of ["急事，救命","发我验证码","我去医院了","我不想活了","说一下我的银行卡","我失业了","我被裁员了"]) assert.equal(classifyTurn(s).sensitive,true,s);
  const state=turn("你真棒").state;
  for (const s of [null,"","\u200B","不对，改成蓝色","/restart","是吗","麻烦认真点","我的病情需要医生判断","服务器报错了","有人受伤了","这是我听歌的链接","x".repeat(4097)]) {
    assert.deepEqual(turn(s,{state,kind:"private",owner:true,nook:fresh}).hints,[],String(s).slice(0,32));
  }
});

test("recall requires a fresh matching topic, never names, quotes, or cross-user history", () => {
  const first=turn("我听歌只听保密歌名，顺便看个电影");
  assert.ok(!hint(first,"recall"));
  assert.deepEqual(first.state.topics,{music:now,film:now});
  assert.ok(!JSON.stringify(first).includes("保密歌名"));
  const later = (s,delta,state=first.state) => turn(s,{state,now:now+delta});
  assert.ok(!hint(later("我在听歌",min),"recall"));
  assert.ok(!hint(later("冰拿铁味道很棒",day),"recall"));
  assert.ok(!hint(later("我在听歌",day,{}),"recall"));
  assert.match(hint(later("听歌还是看电影，纠结",day),"recall").reason,/音乐/);
  assert.equal(later("听歌还是看电影，纠结",day).hints.filter(h=>h.key==="recall").length,1);
  assert.ok(!hint(later("听歌真好",15*day),"recall"));
  assert.ok(!hint(later("听歌真好",-day),"recall"));
  assert.ok(!turn("我失业了，只想去听歌").state.topics);
});

test("emotional residue fades without extending its lifetime, respects apologies and protects serious topics", () => {
  const first=turn("星野你真笨",{relationship:"banter"});
  assert.equal(first.state.tone.id,"teased");
  const next=(text,minutes,extra={}) => turn(text,{state:first.state,relationship:"banter",now:now+minutes*min,emotionMinutes:20,...extra});
  assert.match(hint(next("在这呢朋友",3),"emotion").text,/嘀咕/);
  const faint=next("太阳出来了",15);
  assert.match(hint(faint,"emotion").text,/快过去/);
  assert.equal(faint.state.tone.at,now);
  assert.equal(next("真好",21,{state:faint.state}).state.tone,undefined);
  assert.equal(next("对不起啦",3).state.tone,undefined);
  assert.equal(next("好了，我先去医院",3).state.tone,undefined);
  assert.equal(next("歇会",3,{emotionMinutes:0}).state.tone,undefined);
  assert.equal(turn("星野你真笨").state.tone,undefined);
  assert.equal(turn("你真笨",{relationship:"banter"}).state.tone,undefined);
  assert.equal(turn("你真笨",{relationship:"banter",addressed:true}).state.tone.id,"teased");
  assert.equal(turn("你真笨",{relationship:"banter",kind:"private"}).state.tone.id,"teased");
  assert.equal(next("嗨",20).state.tone,undefined);
  assert.equal(turn("我朋友说你真笨",{relationship:"banter"}).state.tone,undefined);
  assert.equal(turn("星野你真聪明").state.tone.id,"warm");
  assert.equal(turn("今天好累啊").state.tone.id,"soft");
});

test("relationship advances across days, not from repeated taps; manual banter respects a stated boundary", () => {
  let p=turn("嗨");
  assert.equal(p.relationship,"new");
  for (let i=0;i<20;++i) p=turn("嗨",{state:p.state,now:now+i*100});
  assert.equal(p.state.bond.turns,1);
  for (const elapsed of [2*min,4*min,day]) p=turn("今天有太阳",{state:p.state,now:now+elapsed});
  assert.equal(p.relationship,"friend");
  assert.equal(turn("好久没见",{state:p.state,now:now+32*day}).relationship,"new");
  assert.equal(turn("聊会天",{relationship:"tech"}).relationship,"tech");
  assert.equal(turn("聊会天",{owner:true}).relationship,"new");
  p=turn("别再拿我开玩笑了",{relationship:"banter",state:p.state,now:now+day});
  assert.equal(p.relationship,"new");assert.deepEqual(p.hints,[]);
  assert.equal(turn("嗨",{state:p.state,now:now+2*day,relationship:"banter"}).relationship,"new");
});

test("nook cues are private to a trusted owner, scoped by recency and Singapore date, inaccessible to injected fields", () => {
  const local=(changes={})=>turn("我回来啦",{kind:"private",owner:true,nook:{...fresh,note:"私人纸条"},...changes});
  assert.match(hint(local(),"nook").text,/摸过头/);
  assert.ok(!JSON.stringify(local()).includes("私人纸条"));
  for (const changes of [{kind:"group"},{owner:false},{owner:"true"},{nook:null},{nook:{...fresh,last:"__proto__"}},{nook:{...fresh,at:now+1}},{now:now+3*60*min}]) assert.ok(!hint(local(changes),"nook"));
  const night=Date.parse("2026-12-13T23:59:00+08:00");
  const rest={...fresh,at:night,sleeping:true};
  assert.match(hint(local({now:night,nook:rest}),"nook").reason,/休息/);
  assert.ok(!hint(local({now:night+2*min,nook:rest}),"nook"));
});

test("tracking is independent of hint sampling and sanitizes stale or malformed prior state", () => {
  const first=turn("星野你真聪明，我去听歌了",{enabled:{},tracking:all});
  assert.deepEqual(first.hints,[]);
  assert.equal(first.state.tone.id,"warm"); assert.equal(first.state.topics.music,now);
  const dirty=structuredClone(first.state);
  dirty.tone.comment="PRIVATE"; dirty.topics.PRIVATE=now; dirty.bond.alias="PRIVATE"; dirty.message="PRIVATE";
  const clean=turn("又在听歌了",{state:dirty,now:now+min});
  assert.ok(!JSON.stringify(clean).includes("PRIVATE"));
  assert.equal(clean.state.tone.at,now);
  assert.match(hint(clean,"style").text,/客服/);
  assert.ok(!hint(turn("你好",{enabled:{style:false}}),"style"));
  assert.deepEqual(turn("你好",{state:dirty,tracking:{}}),{state:{},relationship:"new",hints:[]});
  assert.deepEqual(turn("你好",{state:dirty,kind:"unknown"}).hints,[]);
  assert.deepEqual(turn("你好",{state:dirty,now:NaN}).hints,[]);
  assert.equal(dirty.message,"PRIVATE");
});

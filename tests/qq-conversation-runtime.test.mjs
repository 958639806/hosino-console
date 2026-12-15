import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createConversationRuntime } from "../patches/qq-conversation-2026.12.3/conversation-runtime.mjs";
import { createConversationLab,defaults,writeFile,readConfig,LAB,OBS } from "../conversation-lab.mjs";
import { createOpinionService, RECORD_FILE } from "../opinion-store.mjs";

const owner="F".repeat(32), peer="B".repeat(32), other="C".repeat(32), group="A".repeat(32), group2="D".repeat(32);
const groupKey=g=>"agent:main:qqbot:group:"+g.toLowerCase();
const start=Date.parse("2026-12-13T11:40:00+08:00");
function setup(t,options={}) {
  let now=start, serial=0;
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"hs-qq-policy-"));
  const humanlike={enabled:true,applyToPrivate:{enabled:true}};
  const settings=defaults();
  Object.assign(settings,{enabled:true,private:true,groups:[group,group2],interruptMs:200});
  for (const f of Object.values(settings.features)) Object.assign(f,{probability:100,cooldownMin:0});
  const fun={_mem:{tech:new Map(),kill:new Map()},_state:()=>({selfOptOut:{}})};
  const clock=()=>now, lab=createConversationLab({dir,humanlike:()=>humanlike,now:clock});
  const opinions=createOpinionService({dir,humanlike:()=>humanlike,now:clock});
  const changeOpinion=change=>opinions.change({confirm:true,revision:opinions.view().revision,...change});
  function sync() { writeFile(path.join(dir,"humanlike.json"),humanlike); }
  function save() { lab.save({revision:readConfig(dir).revision,settings,confirm:true}); }
  sync();if(!options.empty)save();
  function make() {return createConversationRuntime({dir,owner,now:clock,getFun:()=>fun,random:()=>.5,...options});}
  const rt=make();
  t.after(()=>{rt.stop();fs.rmSync(dir,{recursive:true,force:true});});
  function turn(text,{g=group,u=g?peer:owner,id="R"+(++serial),a="default",target="ordinary",attest=true,dispatch=true}={}) {
    const sk=g?groupKey(g):"agent:main:main";
    const evt={channel:"qqbot",sessionKey:sk,senderId:u,content:text,messageId:id,replyToId:id,isGroup:false,...(g?{siteQQGroupTarget:target}:{})};
    const ctx={channelId:"qqbot",sessionKey:sk,accountId:a,senderId:u,messageId:id,replyToId:id};
    const run={trigger:"user",sessionKey:sk,accountId:a,senderId:u,runId:id,messageProvider:"qqbot",channel:"qqbot",...(g?{siteQQGroupTransportId:id}:{})};
    const row=g?{id,u,flag:target==="self",owner:u===owner,source:{},text}:null;
    const attestParams={session:sk,id,sender:u,text,account:a,kind:g?"group":"private"};
    if (attest)rt.attest(attestParams);
    const result=dispatch?rt.dispatch(evt,ctx):undefined;
    return {evt,ctx,run,row,result,attestParams,
      hint:(extra={},r=row)=>rt.prompt({}, {...run,...extra},r),
      send:(payload,kind="final",extra={})=>rt.sending({payload,kind,sessionKey:sk,channel:"qqbot",runId:id},{...ctx,runId:id,...extra}),
      sent:(content,success=true,event={},context={})=>rt.sent({to:g?"qqbot:group:"+g:"qqbot:c2c:"+owner,content,success,sessionKey:sk,runId:id,...event},{channelId:"qqbot",accountId:a,sessionKey:sk,runId:id,...context})};
  }
  function direct(text,id="dm"+(++serial)) {
    return {message:{kind:"c2c",messageId:id,senderId:owner,replyTarget:{scope:"c2c",targetId:owner},content:text,
      raw:{author:{user_openid:owner},id,content:text}},state:{},signal:new AbortController().signal};
  }
  return {dir,rt,lab,opinions,changeOpinion,settings,humanlike,sync,save,turn,direct,fun,make,advance:n=>{now+=n;}};
}

const coffeeQuestion="你喜欢咖啡吗？", likes="我喜欢咖啡，闻起来很香。", dislikes="我不喜欢咖啡，太苦了。";
const day=86_400_000;
function ownerOpinion(t) {
  const fixture=setup(t);
  const {changeOpinion,turn,advance}=fixture;
  changeOpinion({action:"enable",enabled:true});
  const ask=(text=coffeeQuestion,options={})=>turn(text,{g:null,...options});
  function settle() {
    for (let i=0;i<2;i++) {
      const row=ask();row.hint();row.sent(likes);advance(day);
    }
  }
  return {...fixture,ask,settle};
}

test("owner opinions need successful deliveries on separate days and cannot sustain themselves by echoing a hint",async t=>{
  const {ask,opinions,advance,dir}=ownerOpinion(t);
  const a=ask();
  assert.equal(a.hint(),undefined);
  await a.send({text:likes});
  assert.deepEqual(opinions.view().items,[]);
  a.sent(likes,false);
  assert.deepEqual(opinions.view().items,[]);
  a.sent(likes);a.sent(dislikes);
  assert.equal(opinions.view().items[0].stage,"forming");
  const sameDay=ask();sameDay.hint();sameDay.sent(dislikes);
  assert.equal(opinions.view().items[0].days,1);
  advance(day);
  const b=ask();assert.equal(b.hint(),undefined);b.sent(likes);
  assert.equal(opinions.view().items[0].stage,"settled");
  advance(day);
  const c=ask();assert.match(c.hint(),/星野自己的看法.*喜欢咖啡/);c.sent(likes);
  assert.equal(opinions.view().items[0].days,2);
  const d=ask();d.hint();d.sent(dislikes);
  assert.equal(opinions.view().items[0].stage,"shifting");
  advance(day);
  const e=ask();assert.equal(e.hint(),undefined);e.sent(dislikes);
  assert.match(ask().hint(),/不太喜欢咖啡/);
  assert.equal(ask("你喜欢奶茶吗？").hint(),undefined);
  assert.equal(ask("帮我查一下咖啡价格").hint(),undefined);
  const stored=fs.readFileSync(path.join(dir,RECORD_FILE),"utf8");
  for(const bad of [owner,coffeeQuestion,likes,dislikes,"agent:main:main"])assert.ok(!stored.includes(bad));
  advance(30*day);
  assert.equal(ask().hint(),undefined);
  assert.equal(opinions.view().items[0].stage,"fading");
});

test("opinion tracker is opt-in, owner-only, account-local and never consumes unauthenticated or unrelated receipts",t=>{
  const {turn,changeOpinion,opinions,advance,dir}=setup(t);
  const ask=opts=>turn(coffeeQuestion,{g:null,...opts});
  const off=ask();off.hint();off.sent(likes);
  assert.equal(opinions.view().enabled,false);
  changeOpinion({action:"enable",enabled:true});
  const unprompted=ask();unprompted.sent(likes);
  for (const opts of [{g:group,u:owner,target:"self"},{g:group,u:peer},{u:peer},{a:"other"},{attest:false},{dispatch:false}]) {
    const r=ask(opts);r.hint();r.sent(likes);
  }
  const forged=ask();forged.hint();
  for(const [e,c] of [
    [{to:"qqbot:c2c:"+other},{}],[{to:"qqbot:group:"+group},{}],[{sessionKey:groupKey(group)},{}],
    [{runId:"wrong"},{}],[{channel:"webchat"},{}],[{media:{url:"fake"}},{}],[{attachments:[{}]},{}],
    [{},{senderId:peer}],[{},{channelId:"webchat"}],[{},{accountId:"other"}],[{},{runId:"wrong"}],
  ]) forged.sent(likes,true,e,c);
  const superseded=ask();superseded.hint();ask();superseded.sent(likes);
  const stale=ask();stale.hint();advance(4*60_000);stale.sent(likes);
  assert.deepEqual(opinions.view().items,[]);
  assert.equal(fs.existsSync(path.join(dir,RECORD_FILE)),false);
  for(let i=0;i<2;i++){const r=ask();r.hint();r.sent(likes);advance(day);}
  assert.match(ask().hint(),/星野自己的看法/);
  for (const opts of [{g:group,u:owner,target:"self"},{u:peer},{a:"other"},{attest:false}])
    assert.doesNotMatch(ask(opts).hint()||"",/星野自己的看法/);
});

test("pausing or forgetting a topic fences in-flight QQ operations and a personal reset clears prior evidence",t=>{
  const {ask,settle,changeOpinion,opinions,lab,rt,advance}=ownerOpinion(t);
  settle();
  const casual=ask("今天喝了杯咖啡");
  const combined=casual.hint();
  assert.match(combined,/接话建议[\s\S]*星野自己的看法/);
  changeOpinion({action:"pause",id:"coffee",paused:true});
  assert.equal(casual.hint(),combined.split("\n【星野自己的看法】")[0]);
  changeOpinion({action:"pause",id:"coffee",paused:false});
  const pending=ask();assert.match(pending.hint(),/喜欢咖啡/);
  changeOpinion({action:"pause",id:"coffee",paused:true});
  pending.sent(dislikes);
  assert.equal(pending.hint(),undefined);
  const paused=ask();assert.equal(paused.hint(),undefined);paused.sent(dislikes);
  assert.equal(opinions.view().items[0].days,2);
  const tea=ask("你喜欢奶茶吗？");tea.hint();tea.sent("我喜欢奶茶。");
  changeOpinion({action:"pause",id:"coffee",paused:false});
  const late=ask();assert.match(late.hint(),/喜欢咖啡/);
  changeOpinion({action:"forget",id:"coffee"});late.sent(dislikes);
  assert.equal(late.hint(),undefined);
  assert.deepEqual(opinions.view().items.map(o=>o.id),["tea"]);
  assert.equal(ask().hint(),undefined);
  advance(day);settle();
  const reset=ask();assert.match(reset.hint(),/喜欢咖啡/);rt.flush();
  const v=lab.view();
  lab.person({revision:v.revision,confirm:true,action:"reset",id:v.people[0].id});
  reset.sent(dislikes);
  assert.deepEqual(opinions.view().items,[]);
  assert.equal(ask().hint(),undefined);
});

test("private chat permissions and existing lab behavior still take precedence over independent opinions",t=>{
  const {ask,settle,humanlike,settings,sync,save,fun,changeOpinion,opinions}=ownerOpinion(t);
  settle();
  const a=ask();a.hint();
  changeOpinion({action:"enable",enabled:false});
  a.sent(dislikes);assert.equal(ask().hint(),undefined);
  assert.equal(opinions.view().items[0].stage,"settled");
  changeOpinion({action:"enable",enabled:true});
  humanlike.applyToPrivate.enabled=false;sync();assert.equal(ask().hint(),undefined);
  humanlike.applyToPrivate.enabled=true;humanlike.perGroup={"private:owner":{opinion:false}};sync();
  assert.equal(ask().hint(),undefined);
  delete humanlike.perGroup;sync();
  fun._mem.tech.set("private:owner",start+4*day);assert.equal(ask().hint(),undefined);
  fun._mem.tech.clear();
  settings.private=false;save();assert.equal(ask().hint(),undefined);
  settings.private=true;save();
  assert.match(ask().hint(),/星野自己的看法/);
  assert.match(ask("以后叫我小雨").hint(),/小雨/);
  assert.match(ask("星野，猜拳，我出石头").result.text,/1∶0/);
  assert.match(ask("今天别损我了").hint(),/停下调侃/);
  assert.doesNotMatch(ask().hint()||"",/星野自己的看法/);
});

test("default off and missing identity leave no observations, user turns only, exact group source only",t=>{
  const {turn,rt,save,lab}=setup(t,{empty:true});
  assert.equal(turn("今晚吃火锅").hint(),undefined);save();
  assert.equal(turn("今晚吃火锅",{g:"0".repeat(32)}).hint(),undefined);
  assert.equal(turn("星野早安",{target:"unknown"}).hint(),undefined);
  const r=turn("今天周末啦");
  for(const extra of [{trigger:"heartbeat"},{messageProvider:"webchat"},{siteQQGroupTransportId:undefined},{senderId:other},{accountId:"another"}])
    assert.equal(r.hint(extra),undefined);
  assert.equal(r.hint({},null),undefined);
  assert.equal(r.hint({},{...r.row,source:{conflict:true}}),undefined);
  const quote=turn("中午好",{dispatch:false});
  rt.dispatch({...quote.evt,replyToBody:"another sender"},quote.ctx);
  assert.equal(quote.hint(),undefined);
  const forged=turn("你好",{dispatch:false});rt.dispatch(forged.evt,{...forged.ctx,messageId:"new"});
  assert.equal(forged.hint(),undefined);
  const changed=turn("原句");rt.dispatch({...changed.evt,content:"另一句"},changed.ctx);
  assert.equal(changed.hint(),undefined);
  assert.equal(turn("私聊",{g:null,u:peer}).hint(),undefined);
  assert.equal(turn("同一个主会话",{g:null,attest:false}).hint(),undefined);
  assert.equal(turn("同一个主会话",{g:null}).hint({runId:"queued-run"}),undefined);
  rt.flush();assert.equal(lab.view().people.length,0);
});

test("scope, opt-outs, tech mode, personal reset and quiet phrases override the experimental features",t=>{
  const {turn,rt,settings,humanlike,lab,fun,save,sync}=setup(t);
  const gk="group:"+group.toLowerCase();
  for (const k of ["tech","kill"]) {
    fun._mem[k].set(gk,start+50000);assert.equal(turn("我喜欢奶茶").hint(),undefined);fun._mem[k].clear();
  }
  humanlike.optOut={[peer]:["all"]};sync();assert.equal(turn("好呀").hint(),undefined);
  delete humanlike.optOut;
  humanlike.perGroup={[gk]:{enabled:false}};sync();assert.equal(turn("好呀").hint(),undefined);
  delete humanlike.perGroup;humanlike.applyToPrivate.enabled=false;sync();
  assert.equal(turn("私聊",{g:null}).hint(),undefined);
  assert.equal(turn("别拟人").hint(),undefined);
  assert.match(turn("今天吃火锅").hint(),/接话/);
  rt.flush();
  const v=lab.view(), id=v.people[0].id;
  lab.person({id,revision:v.revision,confirm:true,action:"set",relationship:"banter",optOut:true});
  assert.equal(turn("今天又吃火锅").hint(),undefined);
  assert.match(turn("今天又吃火锅",{g:group2}).hint(),/接话/);
  const rev=lab.view().revision;
  lab.person({id,revision:rev,confirm:true,action:"set",relationship:"banter",optOut:false});
  assert.match(turn("吃点好吃的").hint(),/接梗/);
  lab.person({id,revision:rev+1,confirm:true,action:"reset"});
  assert.doesNotMatch(turn("再吃点好吃的").hint(),/接梗/);
  settings.enabled=false;save();assert.equal(turn("你好").hint(),undefined);
});

test("topic recall and emotion survive restart only within the same account, sender and conversation",t=>{
  const {turn,rt,advance,lab,dir,make}=setup(t);
  const token="这是不该持久化的内容";
  const a=turn("今天吃火锅"+token);assert.match(a.hint(),/随口接话/);
  assert.equal(a.hint(),a.hint());rt.flush();
  const onDisk=fs.readFileSync(path.join(dir,OBS),"utf8");
  for(const v of [peer,token,a.run.runId+"\""])assert.ok(!onDisk.includes(v));
  advance(25*60000);
  for(const variant of [{u:other},{g:group2},{a:"secondary"},{g:null}])
    assert.doesNotMatch(turn("又想吃火锅了",variant).hint(),/又提到/);
  assert.match(turn("今晚想吃火锅了").hint(),/又提到美食/);
  turn("星野你真的好棒",{target:"self"}).hint();
  advance(2000);assert.doesNotMatch(turn("哎呀",{u:other}).hint(),/小得意/);
  assert.match(turn("哎呀").hint(),/小得意/);
  rt.flush();const reopened=make();
  const follow=turn("总算回来啦",{dispatch:false});
  reopened.dispatch(follow.evt,follow.ctx);
  assert.match(reopened.prompt({},follow.run,follow.row),/小得意/);
  reopened.stop();assert.ok(lab.view().people.length>=5);
});

test("never suggest silence for an owner, a direct mention, a question or work; avoid forced followups",t=>{
  const {turn,rt,lab}=setup(t);
  assert.match(turn("小陈，楼下见！").hint(),/让他们聊/);
  assert.match(turn("嗯").hint(),/让他们聊/);
  assert.doesNotMatch(turn("嗯",{u:owner}).hint(),/让他们聊/);
  assert.doesNotMatch(turn("嗯",{target:"self"}).hint(),/让他们聊/);
  for(const s of ["嗯？","帮我修一下代码","给我发语音","/stop","我不想活了","今天血压有点高，怎么办？"])
    assert.equal(turn(s).hint(),undefined);
  rt.flush();assert.ok(lab.view().recent.some(x=>x.key==="selective"));
  assert.ok(lab.view().recent.some(x=>x.key==="audience"));
});

test("only delivered farewells can quiet a single private ack; fresh questions are never swallowed",t=>{
  const {turn,advance,rt,lab}=setup(t);
  const dm=text=>turn(text,{g:null});
  const a=dm("我去睡了");assert.match(a.hint(),/道别/);a.sent("晚安。",false);
  assert.equal(dm("好").result,undefined);
  const b=dm("晚安");b.hint();b.sent("晚安。");
  assert.deepEqual(dm("嗯").result,{handled:true});
  assert.equal(dm("嗯").result,undefined);
  const c=dm("拜拜");c.hint();c.sent("再见。");
  assert.equal(dm("等等，我还有个问题？").result,undefined);
  const d=dm("拜拜");d.hint();d.sent("再见。");advance(16*60000);
  assert.equal(dm("嗯").result,undefined);
  rt.flush();assert.ok(lab.view().recent.some(e=>e.reason.includes("已送达")));
});

test("only two eligible owner private messages merge, tasks, other accounts and old batcher bypass",async t=>{
  const {direct,rt,humanlike,sync}=setup(t);
  const a=direct("今晚想喝奶茶"), b=direct("啊不，还是柠檬茶");
  const held=rt.privateIngress(a,"default");
  assert.equal(rt.privateIngress(b,"default"),undefined);
  assert.equal(await held,true);assert.equal(b.message.content,"今晚想喝奶茶\n啊不，还是柠檬茶");
  assert.equal(b.state.__hsPcMerged,2);
  const waiting=rt.privateIngress(direct("周末想去旅行"),"default");
  assert.equal(rt.privateIngress(direct("改成重启服务器"),"default"),undefined);
  assert.equal(await waiting,false);
  const other=direct("今天我在公园");other.message.attachments=[{}];assert.equal(rt.privateIngress(other,"default"),undefined);
  const lonely=rt.privateIngress(direct("今晚打算去看电影"),"default");
  rt.privateIngress(direct("还是去听歌"),"other");assert.equal(await lonely,false);
  humanlike.c2c={enabled:true};humanlike.c2cMerge={enabled:true};sync();
  assert.equal(rt.privateIngress(direct("今晚打算去看电影"),"default"),undefined);
});

test("a same-sender correction with its own verified prompt takes precedence only over an unsent casual group final",async t=>{
  const gate=Promise.withResolvers();
  const {turn,advance,rt,lab}=setup(t,{delay:()=>gate.promise});
  const a=turn("周末想一起去看电影");a.hint();
  const sending=a.send({text:"好呀。"});
  advance(10);const follow=turn("啊不，还是去公园");assert.match(follow.hint(),/最新意思/);
  gate.resolve();assert.equal((await sending).cancel,true);
  rt.flush();assert.ok(lab.view().recent.some(r=>r.key==="interrupt"));
  const delivered=turn("今晚想去玩游戏");delivered.hint();delivered.sent("好的。");
  advance(2);assert.match(turn("还是去喝奶茶").hint()||"",/最新意思/);
  assert.equal(await delivered.send({text:"之前已经发过。"}),undefined);
  const stale=turn("今晚想去玩游戏");stale.hint();advance(2);turn("啊不，打球",{u:other}).hint();
  assert.equal(await stale.send({text:"可以呀。"}),undefined);
  const newer=turn("下午想去吃饭");newer.hint();advance(2);turn("啊不，看电影").hint();newer.row.mixed=true;
  assert.equal(await newer.send({text:"行。"}),undefined);
  for(const opts of [{target:"self"},{u:owner}]) {
    const protectedRow=turn("今晚想一起喝奶茶",opts); protectedRow.hint();advance(4);
    turn("啊不，换个地方",opts).hint();assert.equal(await protectedRow.send({text:"好呀。"}),undefined);
  }
});

test("nook shares only recent owner-private facts; cooldown survives multiple turns, disabled features are silent",t=>{
  const {turn,rt,lab,settings,save}=setup(t);
  lab.noteNook("sleep",{sleeping:true,period:"night",mood:{id:"asleep"},diary:[{note:"秘密内容"}]});
  const reply=turn("我也准备钻被窝了。",{g:null}).hint();
  assert.match(reply,/打盹/); assert.doesNotMatch(reply,/秘密内容/);
  assert.doesNotMatch(turn("我也准备钻被窝了。",{u:owner}).hint(),/打盹/);
  settings.features.style.cooldownMin=20;save();
  assert.doesNotMatch(turn("我也准备钻被窝了。",{g:null}).hint(),/客服/);
  for(const feature of Object.values(settings.features))feature.enabled=false;
  save();assert.equal(turn("我也准备钻被窝了。",{g:null}).hint(),undefined);rt.flush();
});

test("outbound cleanup is limited to an exact, casual, plain-text final with a removable stock suffix",async t=>{
  const {turn}=setup(t);
  const payload={text:"好险。还有什么我可以帮助你的吗？"};
  const a=turn("终于赶上最后一班车");a.hint();
  assert.deepEqual(await a.send(payload),{payload:{text:"好险。"}});
  const b=turn("终于赶上最后一班车");b.hint();
  const decorated={...payload,mediaUrls:[],isError:false,replyToId:b.ctx.messageId};
  assert.deepEqual(await b.send(decorated),{payload:{...decorated,text:"好险。"}});
  for(const [p,k,extra] of [[payload,"block"],[payload,"tool"],[{...payload,mediaUrls:["x"]},"final"],[payload,"final",{messageId:"missing"}],[{...payload,replyToId:"unrelated"},"final"]]) {
    const row=turn("终于赶上最后一班车");row.hint();assert.equal(await row.send(p,k,extra),undefined);
  }
  const task=turn("帮我查下车次");task.hint();assert.equal(await task.send(payload),undefined);
});

test("already streaming, mixed media, scope changes and interrupted waits always retain the original delivery",async t=>{
  const latch=Promise.withResolvers();
  const {turn,advance,rt,save,settings}=setup(t,{delay:()=>latch.promise});
  const first=turn("我想吃顿大餐"); first.hint();
  const held=first.send({text:"那就火锅吧！"});
  advance(12);turn("啊不，还是喝粥").hint();
  rt.output("default",first.ctx.sessionKey,first.ctx.messageId);
  latch.resolve();assert.equal(await held,undefined);
  const second=turn("我想出去玩");second.hint();
  advance(9);turn("还是在家看书").hint();settings.enabled=false;save();
  assert.equal(await second.send({text:"我也想去。"}),undefined);
  settings.enabled=true;save();
  const r=turn("聊点别的",{dispatch:false});
  rt.dispatch(r.evt,{...r.ctx,conversationId:"group:"+group2});assert.equal(r.hint(),undefined);
  const before=turn("我想去散步");before.hint();advance(12);
  turn("我也来",{u:other}).hint();advance(12);
  assert.doesNotMatch(turn("啊不，还是去游泳").hint()||"",/最新意思/);
  assert.equal(await before.send({text:"好呀。"}),undefined);
  const d=turn("我去洗澡了",{g:null});d.hint();d.sent("去吧。");
  turn("这是一条附件",{g:null,attest:false});assert.equal(turn("嗯",{g:null}).result,undefined);
});

test("a short follow-up outside the private merge window gets a contextual hint and leaves the old message intact",t=>{
  const {turn,advance}=setup(t);
  const dm=s=>turn(s,{g:null});
  const a=dm("晚上喝奶茶吧。");a.hint();a.sent("好呀。");
  advance(4000);assert.match(dm("说错了，是柠檬茶。").hint(),/最新一句/);
  assert.equal(dm("说错了，帮我查下故障。").hint(),undefined);
});

test("personal facts require the right speaker and cannot be replayed in another group, account or private chat",t=>{
  const {turn,rt,lab,advance}=setup(t);
  const direct=(text,options={})=>turn(text,{target:"self",...options}).hint();
  assert.match(direct("以后叫我小雨"),/小雨/);
  direct("奶茶我喜欢少糖");
  advance(120000);
  assert.match(direct("我在买奶茶"),/少糖/);
  for(const opts of [{g:group2},{g:null},{u:other},{a:"second"}])
    assert.doesNotMatch(direct("我在买奶茶",opts)||"",/小雨|少糖/);
  const bystander=turn("以后叫我小北",{target:"other"}).hint();
  assert.doesNotMatch(bystander||"",/小雨|小北/);
  rt.flush();
  const v=lab.view(),p=v.people.find(p=>p.facts?.nickname==="小雨");
  assert.equal(p.facts.preference,"奶茶少糖");
  assert.ok(!JSON.stringify(v.recent).includes("小雨"));
  direct("别再这么叫我");direct("忘掉我的口味");
  rt.flush();assert.equal(lab.view().people.find(x=>x.id===p.id).facts,undefined);
});

test("a vent or an explicit no-jokes request outranks banter; only that user's invitation restores it",t=>{
  const {turn,rt,lab,advance}=setup(t);
  const dm=s=>turn(s,{g:null}).hint() || "";
  dm("我来了");rt.flush();const view=lab.view();
  lab.person({confirm:true,revision:view.revision,id:view.people[0].id,action:"set",relationship:"banter",optOut:false});
  assert.match(dm("我来了"),/接梗/);
  assert.match(dm("今天别损我了"),/停下调侃/);
  assert.match(dm("我又来啦"),/别拿对方/);
  assert.doesNotMatch(dm("今天又去喝茶"),/接梗/);
  assert.match(dm("可以开玩笑了"),/允许再次/);
  assert.match(dm("下班啦"),/接梗/);
  assert.match(dm("今天好累，我只想吐槽"),/先接住/);
  assert.match(dm("我只想吐槽，先别给我建议。"),/先接住/);
  assert.doesNotMatch(dm("上班实在累"),/接梗|客服/);
  advance(120000);assert.equal(dm("那你有什么建议？"),"");
  assert.match(dm("已经好多了"),/接梗/);
});

test("progress and reappearance use elapsed time, no fabricated result and no cross-person updates",t=>{
  const {turn,advance,rt,lab}=setup(t);
  turn("周末我要去参加比赛").hint();advance(30*60000);
  assert.doesNotMatch(turn("比赛拿奖了",{u:other}).hint()||"",/进展/);
  assert.match(turn("比赛拿奖了").hint(),/进展/);
  advance(86400000);turn("开心呀").hint();
  advance(8*86400000);
  assert.match(turn("好久没上线，今天来冒个泡").hint(),/好久不见/);
  assert.equal(turn("好久没上线，帮我上线这个服务").hint(),undefined);
  rt.flush();
  assert.ok(lab.view().recent.some(r=>r.key==="story"));
  assert.ok(lab.view().recent.some(r=>r.key==="reunion"));
});

test("only verified QQ game commands are handled once. Scores and recent reasons stay scoped across reloads",t=>{
  const {turn,rt,lab,make,advance}=setup(t);
  const play="星野，猜拳，我出石头";
  for(const opts of [{attest:false},{target:"other"},{target:"unknown"}]) assert.equal(turn(play,opts).result,undefined);
  assert.equal(turn("猜拳，我出石头",{u:owner}).result,undefined);
  assert.equal(turn(play+"，再帮我查一下").result,undefined);
  const first=turn(play);
  assert.ok(first.result.handled);assert.match(first.result.text,/1∶0/);
  assert.deepEqual(rt.dispatch(first.evt,first.ctx),{handled:true});
  assert.equal(turn("我出石头",{u:other}).result,undefined);
  assert.equal(turn("我出石头",{g:group2}).result,undefined);
  advance(1000);assert.match(turn("我出石头").result.text,/1 胜 0 负/);
  assert.equal(lab.view().people.find(p=>p.facts?.score)?.facts.score,"1 胜 0 负");
  assert.match(turn("星野，猜拳战绩").result.text,/1 胜 0 负/);
  const duplicate=make();duplicate.attest(first.attestParams);
  assert.deepEqual(duplicate.dispatch(first.evt,first.ctx),{handled:true});duplicate.stop();
  assert.match(turn("星野，清空猜拳战绩").result.text,/清空/);
  assert.equal(lab.view().people.some(p=>p.facts?.score),false);
  assert.ok(lab.view().recent.some(r=>r.key==="rps"));
});

test("a relationship reset discards nickname, preferences, joke boundaries and game state without affecting a peer",t=>{
  const {turn,rt,lab}=setup(t);
  const say=(s,u=peer)=>turn(s,{target:"self",u}).hint();
  say("以后叫我小雨");say("我喝咖啡不加糖");say("别再损我了");say("以后叫我小北",other);
  turn("星野，猜拳，我出石头");
  rt.flush();const snap=lab.view(), p=snap.people.find(x=>x.facts?.nickname==="小雨");
  assert.equal(p.facts.preference,"咖啡无糖");assert.equal(p.facts.boundary,true);assert.match(p.facts.score,/1∶0/);
  const after=lab.person({revision:snap.revision,confirm:true,action:"reset",id:p.id});
  assert.equal(after.people.find(x=>x.id===p.id).facts,undefined);
  assert.ok(after.people.some(x=>x.facts?.nickname==="小北"));
  assert.doesNotMatch(say("我正在喝咖啡")||"",/小雨|无糖|调侃/);
  assert.equal(turn("我出剪刀").result,undefined);
});

test("disabled features do not collect new facts, game permissions and entering a new group never imply consent",t=>{
  const {turn,rt,lab,settings,save}=setup(t);
  for (const k of ["nickname","preference","listen","story","audience","rps"]) settings.features[k].enabled=false;
  save();
  assert.equal(turn("星野，猜拳，我出石头").result,undefined);
  for(const s of ["以后叫我小雨","我喝咖啡不加糖","我只想吐槽","我明天去比赛"])turn(s,{target:"self"}).hint();
  rt.flush();
  assert.ok(lab.view().people.every(p=>!p.facts));
  assert.ok(!lab.view().recent.some(r=>["nickname","listen","preference","rps","story"].includes(r.key)));
});

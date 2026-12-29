import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {groupOfSession,canEditGroup,memberAddress,moveTo,visiting,clearVisits,toMember,jumpBack} from '../public/desk-six.js';
import {searchTasks} from '../public/purpose-search.js';
import {shelfBox,savedExample} from '../public/trial-shelf.js';
import {defaultCase} from '../public/persona-rehearsal-rules.js';
import {diagnosticText} from '../public/reply-trace.js';
import {settingDiff} from '../public/setting-changes.js';
const set=JSON.parse(readFileSync(new URL('./helpers/desk-search.json',import.meta.url)));
const fake='ad'.repeat(16),source='group:'+fake,from='agent:main:qqbot:'+source;
test("reject non-groups, malformed and explicitly mismatched routes",()=>{
 for(const key of ["",null,undefined,"agent:main:main",from.replace("group","direct"),from.replace("group:","group:c2c:"),from.replace("group:","default:group:"),from+"ext","other:"+from,from.slice(1)])assert.equal(groupOfSession(key),"");
 assert.equal(groupOfSession(from),source);
 const sess={key:from,chatType:"group",channel:"qqbot"};
 assert.equal(canEditGroup(sess),source);
 for(const patch of [{channel:"app"},{chatType:"direct"},{deliveryContext:{to:"qqbot:group:"+"b".repeat(32)}},{deliveryContext:{channel:"any"}},{deliveryContext:{accountId:"other"}}])assert.equal(canEditGroup({...sess,...patch}),"");
 assert.equal(canEditGroup({...sess,deliveryContext:{accountId:"default",channel:"qqbot",to:"qqbot:"+source}}),source);
});
test("exact member address, neither another group nor a partial id",async()=>{
 const h=await memberAddress(source,fake,webcrypto);
 assert.equal(h,createHash("sha256").update(JSON.stringify(["default",from,fake.toUpperCase()])).digest("hex"));
 assert.notEqual(h,await memberAddress("group:"+"0".repeat(32),fake,webcrypto));
 assert.equal("",await memberAddress(source,fake.slice(1),webcrypto));assert.equal("",await memberAddress(source,fake,{}));
 assert.equal("",await memberAddress(source,fake,{subtle:{digest:async()=>{throw Error("disabled")}}}));
});
test("navigation payload consumed once, no member in address, no cross-login return",async()=>{
 const old=globalThis.location;const here="#/sessions/"+encodeURIComponent(from);
 try{
  globalThis.location={hash:here};
  await toMember({group:source,from,id:"ef".repeat(16),mid:321});
  assert.equal(location.hash,"#/social/"+fake);
  assert.equal(visiting().fromChat,here);assert.deepEqual(visiting(),{});
  assert.equal(jumpBack(here).mid,321);assert.equal(jumpBack(here),null);
  location.hash=here;const pending=toMember({group:source,from,id:"ef".repeat(16),mid:123});
  clearVisits();await pending;assert.equal(location.hash,here);
  moveTo("#/social/"+fake,{marker:1});clearVisits();assert.deepEqual(visiting(),{});
 }finally{if(old===undefined)delete globalThis.location;else globalThis.location=old}
});
const candidates=[...new Set(set.map(r=>r.key))].map(key=>({href:"#/"+key,t:key==="persona#conversation-lab"?"拟人化实验室":key,kind:"页面",...(key.startsWith("try-")||key==="why-route"?{tool:key}:{})}));
for(const scenario of set)test("intent / "+scenario.term,()=>{
 const exact=candidates.filter(c=>c.t===scenario.term);
 const pick=searchTasks(candidates,scenario.term,exact);
 const first=pick[0]?.tool||pick[0]?.href?.slice(2);
 assert.equal(first,scenario.key);
 assert.equal(new Set(pick.map(r=>r.tool||r.href)).size,pick.length);
 const limited=candidates.filter(r=>r.href!=="#/"+scenario.key);
 assert(!searchTasks(limited,scenario.term,[]).some(t=>t.href==="#/"+scenario.key));
});
test("explicit tune wins when available; current group priority only in that chat",()=>{
 const opts=[{openTune:true,t:"模型和思考",href:"#/sessions"}];
 assert.equal(searchTasks(candidates,"切换模型",opts)[0].openTune,true);
 assert.equal(searchTasks([...candidates,{tool:"quick-scene",href:"#/groups#overview"}],"这个群太吵",[])[0].tool,"quick-scene");
 assert.equal(searchTasks(candidates,"上一次修改",[])[0].href,"#/changes");
});
test("shelf only includes the allowlisted scenario, no context or identity",()=>{
 const sc={...defaultCase(),scope:source,text:" 脱敏例句 ".trim(),extra:"do-not-copy",reply:"model response",model:"hidden-model"};
 assert.equal((shelfBox().match(/data-sx-preset=/g)||[]).length,6);
 const kept=savedExample(sc);assert.ok(kept);
 for(const key of ["scope","reply","extra","model"])assert(!Object.hasOwn(kept,key));
 assert.deepEqual(savedExample(kept),kept);
 for(const text of ["","  ",fake,"first\nsecond","111222333","https://test.invalid","<b>","xy@test.invalid","token=mask","密码：示例","Bearer ExampleValue","x".repeat(241)])assert.equal(savedExample({...sc,text}),null);
 for(const actor of [fake,"slot0",{},[]])assert.equal(savedExample({...sc,actor}),null);
 for(const field of [{mode:"bad"},{target:"none"},{silence:1e14},{cooldown:[]},{prior:"bad"},{day:-1},{time:"27:77"}])assert.equal(savedExample({...sc,...field}),null);
 assert.equal(savedExample({...sc,mode:"idle",text:"原话"}).text,"");
});
const now=1800000000000;
const timing=()=>({schema:1,status:"ok",scope:"turn",phases:{receivedAt:now,firstTextMs:4800,queueMs:1,preflightMs:.75,modelMs:0},
 hostTiming:{state:"matched",version:1,receivedAt:now,beforeAgentMs:1200,agentToFirstTextMs:3600,firstTextMs:4800,
 handoff:{ms:1700,historyReadMs:1250},mailbox:{waitMs:280,heldMs:278,otherMs:2},
 relay:{state:"matched",clock:"aligned",agentToTextMs:3387.125,relayToTextMs:1407.125,agentToRelayMs:1980}},
 delivery:{status:"receipt",scope:"turn",at:now+7000,afterMs:7000},logStatus:"ready",tools:{count:0,voice:false,timed:0,failed:0,ms:null}});
test("only typed times and states; no timestamps, model, user data, logs or billing in summary",()=>{
 const x=timing();
 x.model=x.provider=x.message=x.tools.input=x.delivery.label=x.error=x.hostTiming.runId=x.phases.user=x.hostTiming.handoff.label="PRIVATE-".repeat(10);
 x.hostTiming.builds=[{phase:"PRIVATE-",ms:6500}];x.usage={cost:77777};
 const txt=diagnosticText(x);
 for(const line of ["0.75 毫秒","同群等待　280 毫秒","启动到上游首字　3387.125","启动到 QQ 首段　3600","首次读取历史　1250","已确认","首段至平台确认　2200","模型用时　0 毫秒","未见调用"])assert(txt.includes(line),line);
 for(const marker of ["PRIVATE","6500","77777",String(now),"2026-","https://","bot:","model:"])assert(!txt.includes(marker));
});
for(const [status,label] of [["silent","已标记静默"],["conflict","证据冲突"],["missing","无可核对的确认"],["qq_send_log","有成功日志"]])test("diagnosis / "+status,()=>{
 const x=timing();x.delivery.status=status;
 const txt=diagnosticText(x);assert(txt.includes(label));assert(!txt.includes("首段至平台确认"));
});
test("no estimate from conflicting, partial, negative or malformed evidence",()=>{
 for(const mutate of [x=>x.delivery.afterMs=7001,x=>x.delivery.at=now+400,x=>x.logStatus="missing",x=>x.hostTiming.state="missing",x=>x.hostTiming.agentToFirstTextMs=3599,x=>x.scope="message",x=>x.hostTiming.firstTextSource="file-only"]){
  const x=timing();mutate(x);assert.doesNotMatch(diagnosticText(x),/首段至平台确认/);
 }
 const x=timing();x.hostTiming.mailboxInvalid=true;x.hostTiming.handoffInvalid=true;x.hostTiming.relay.agentToTextMs=3000;x.phases.queueMs=10;
 x.phases.ttsMs=-30;x.tools.count=Infinity;
 assert.doesNotMatch(diagnosticText(x),/280 毫秒|1700 毫秒|3000 毫秒|0\.75 毫秒|Infinity|-30/);
 for(const x of [null,{}, {schema:1,status:"error",scope:"turn"},{schema:1,status:"ok",scope:"other"}])assert.equal(diagnosticText(x),"");
});
test('history diffs do not render arbitrary keys or server values as markup',()=>{
 const html=settingDiff({night:[false,true],mode:["normal","<b>"],foo:[1,"<img>"],"selective.probability":[80,0]},v=>v);
 assert(html.includes("夜间安静"));assert(html.includes("0%"));assert.doesNotMatch(html,/<img>|<b><b>/);
});

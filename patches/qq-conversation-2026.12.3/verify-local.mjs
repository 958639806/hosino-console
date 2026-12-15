// Only run against the prepared local candidate with synthetic data and the network guard.
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
if(process.argv.length!==4)throw Error('Usage: node verify-local.mjs LOCAL_INPUT LOCAL_OUTPUT');
const active=path.resolve(process.argv[2]),output=path.resolve(process.argv[3]);
const root=fs.mkdtempSync(path.join(os.tmpdir(),'hosino-gate-check-'));

const gate=path.join(root,'gate'),state=path.join(root,'state'),dir=path.join(state,'workspace','fun');
const byName=new Map(),hooks=[];
try {
 const manifest=JSON.parse(fs.readFileSync(path.join(output,'manifest.json'),'utf8'));
 const {hash}=await import('../../conversation-lab.mjs');
 for(const [name,sha] of Object.entries(manifest.digests))assert.equal(hash(fs.readFileSync(path.join(output,name))),sha);
 for(const [name,sha] of Object.entries(manifest.bases))assert.equal(hash(fs.readFileSync(path.join(active,name))),sha);
 fs.mkdirSync(gate);fs.mkdirSync(dir,{recursive:true});
 for(const name of ['order-state.mjs','fun-context.mjs','private-companion.mjs','package.json','index.js','conversation-runtime.mjs','conversation-lab.mjs','conversation-policy.mjs','conversation-social.mjs','conversation-rps.mjs','conversation-etiquette.mjs','opinion-store.mjs','conversation-opinions.mjs']){
  const dest=path.join(gate,name),file=path.join(output,'gate',name);
  fs.copyFileSync(fs.existsSync(file)?file:path.join(active,name),dest);
 }
 // Substitute only host SDK imports unrelated to the lab, not the turn order state or private companion.
 const mock={
  'openclaw/plugin-sdk/plugin-entry':'export const definePluginEntry=x=>x;',
  './controlled-media-plugin.mjs':'export function registerControlledMediaJobs(){}',
  './qq-tool-path-hint.mjs':'export function buildToolPathHint(){return ""}',
  './keepalive.js':'export function createKeepalive(){};export const resolveKeepaliveConfig=()=>({enabled:false}),resolveLurkConfig=()=>({})',
  './life-day.mjs':'export const LIFE_MARK=1, lifeDayHint=()=>\x22OLD_LIFE\x22, ensureLifeDay=()=>{};', './sulk.mjs':'export const SULK_MARK=1,sulkHint=()=>{},sulkDecision=()=>({});', './favour-tone.mjs':'export const FAVOUR_MARK=1, favourToneRule=()=>\x22OLD_TONE\x22,stripFavourMarkers=x=>x;',
 };
 registerHooks({resolve(spec,ctx,next){if(Object.hasOwn(mock,spec))return {url:'data:text/javascript,'+encodeURIComponent(mock[spec]),shortCircuit:true};return next(spec,ctx);}});
 process.env.OPENCLAW_STATE_DIR=state;
 fs.writeFileSync(path.join(state,'openclaw.json'),JSON.stringify({agents:{defaults:{workspace:path.join(state,'workspace')}},channels:{qqbot:{mediaTags:{enabled:false}}}}));
 const load=file=>import(pathToFileURL(path.join(gate,file)));
 const {OWNER}=await load('private-companion.mjs');
 const {defaults,createConversationLab,writeFile}=await load('conversation-lab.mjs');
 const {default:plugin}=await load('index.js');
 plugin.register({on(k,fn){const fns=byName.get(k)||[];fns.push(fn);byName.set(k,fns);},registerTool(){},
    pluginConfig:{warmup:false,keepalive:{enabled:false}},logger:{info(){}}});
 await new Promise(r=>setTimeout(r,40));
 const call=async (k,e,c)=>{let value;for(const handler of byName.get(k)||[]){const v=await handler(e,c);if(v!==undefined)value=v;}return value};
 assert.ok(byName.has('before_dispatch')&&byName.has('before_prompt_build')&&byName.has('reply_payload_sending'));
 const humanlike={enabled:true,applyToPrivate:{enabled:true},favourTone:{enabled:true}};
 writeFile(path.join(dir,'humanlike.json'),humanlike);
 const lab=createConversationLab({dir,humanlike:()=>humanlike}),settings=defaults(),group="A".repeat(32),user="B".repeat(32);
 Object.assign(settings,{enabled:true,private:true,groups:[group],interruptMs:200});
 for(const k of Object.keys(settings.features))Object.assign(settings.features[k],{probability:100,cooldownMin:0});
 lab.save({confirm:true,revision:0,settings});
 const connector=fs.readFileSync(path.join(output,'connector/dist/index.cjs'),'utf8');
 const section=(a,b)=>{const i=connector.indexOf(a),j=connector.indexOf(b,i+1);assert.ok(i>0&&j>i);return connector.slice(i,j)};
 const wire=section('function siteQQGroupTarget(','const __qqCoverOriginals')+
   section('function siteQQCurrentPrivateText(','// src/outbound/debounce.ts');
 const bridge=globalThis[Symbol.for('hosino.qqConversation.v1')];
 const scope=vm.createContext({siteQQMediaShare:()=>undefined,siteQQMediaShareAgentBody:v=>v,__qqCoverUtterance:()=>undefined,process:{env:{}},account:{accountId:'default'},bot:{use:fn=>hooks.push(fn)}});
 scope[Symbol.for('hosino.qqConversation.v1')]=bridge;
 vm.runInContext(wire,scope);
 const mw=section('  bot.use(__hsPcIngress());','  const __qqLegacyGuard = concurrencyGuard({');
 vm.runInContext(mw.slice(mw.indexOf('  bot.use(async')),scope);
 assert.equal(hooks.length,1);
 let serial=0;
 function transport(text,priv=false,changes={}) {
  const actor=priv?OWNER:user,id='local-'+(++serial);
  const session=priv?'agent:main:main':'agent:main:qqbot:group:'+group.toLowerCase(),target='qqbot:'+(priv?'c2c:'+actor:'group:'+group);
  const msg={kind:priv?'c2c':'group',messageId:id,content:text,senderId:actor,groupOpenid:priv?undefined:group,
     raw:{id,author:priv?{user_openid:actor}:{member_openid:actor},group_openid:priv?undefined:group,content:text,message_type:0},
     replyTarget:{scope:priv?'c2c':'group',targetId:priv?actor:group},...changes};
  const ctx={message:msg,state:{mention:{wasMentioned:false}},bot:{appId:'local'},stop(reason){this.stopped=reason;}};
  const route={sessionKey:session,accountId:'default',agentId:'main'};
  const envelope={accountId:'default',messageId:id,senderId:actor,targetId:target,chatScope:priv?'direct':'group',groupId:priv?undefined:group};
  const params={msg,ctx,route,envelope,adapters:{buildInboundContext:x=>x},assembled:{rawBody:text,agentBody:text,webBody:text}};
  return {params,id,actor,session,target};
 }
 async function receive(text,priv=false,changes={}) {
  const {params,id,actor,session,target}=transport(text,priv,changes);
  const inbound=scope.buildCtxPayload(params);
  const event={channel:inbound.channel,sessionKey:inbound.route.routeSessionKey,senderId:inbound.sender.id,messageId:inbound.messageId,isGroup:false,content:inbound.message.commandBody,replyToId:inbound.reply.replyToId,siteQQGroupTarget:inbound.extra.SiteQQGroupTarget?.kind};
  const c={channelId:'qqbot',accountId:'default',senderId:actor,messageId:id,sessionKey:session,replyToId:id,conversationId:target};
  const result=await call('before_dispatch',event,c);
  const p={trigger:'user',channel:'qqbot',messageProvider:'qqbot',channelId:target,sessionKey:session,senderId:actor,accountId:'default',runId:id,...(priv?{}:{siteQQGroupTransportId:id})};
  const hint=result?.handled?'':(await call('before_prompt_build',{currentUserMessage:text},p))?.appendContext||'';
  const send=text=>call('reply_payload_sending',{kind:'final',channel:'qqbot',sessionKey:session,runId:id,payload:{text}},{...c,runId:id});
  const sent=content=>call('message_sent',{sessionKey:session,runId:id,success:true,to:target,content},{channelId:'qqbot',sessionKey:session,accountId:'default',runId:id});
  return {hint,send,sent,result,id,p};
 }
 const {createOpinionService}=await load('opinion-store.mjs');
 const opinions=createOpinionService({dir,humanlike:()=>humanlike});
 opinions.change({confirm:true,revision:0,action:'enable',enabled:true});
 const coffee=await receive('你喜欢咖啡吗？',true);
 assert.equal(opinions.view().items.length,0);
 await coffee.sent('我喜欢咖啡，闻起来很香。');
 assert.equal(opinions.view().items[0]?.id,'coffee');
 assert.equal(opinions.view().items[0]?.stage,'forming');
 const a=await receive('今晚想去看电影');assert.ok(a.hint.includes('接话建议')&&!a.hint.includes('OLD_TONE'));
 const early=a.send('可以呀。');await new Promise(r=>setTimeout(r,10));
 const b=await receive('啊不，还是喝茶');assert.ok(b.hint.includes('最新意思'));assert.equal((await early)?.cancel,true);
 const original=await receive('今天有空吗');assert.ok(original.hint.includes('OLD_TONE'));
 const direct=await receive('我去洗澡了',true);assert.ok(direct.hint.includes('道别'));await direct.sent('去吧。');
 const done=await receive('嗯',true);assert.equal(done.result?.handled,true);
 const task=await receive('帮我看看网关',true);assert.ok(!task.hint.includes('接话建议'));
 const file=await receive('我想听歌',true,{attachments:[{}]});assert.ok(!file.hint.includes('接话建议'));
 const stuck=await receive('今天抢到票了！');assert.equal((await stuck.send('好险。还有什么我可以帮助你的吗？'))?.payload?.text,'好险。');
 const petName=await receive('以后叫我小雨',true);assert.ok(petName.hint.includes('小雨'));
 const groupOnly=await receive('小陈，楼下见！');assert.ok(groupOnly.hint.includes('赴约')&&!groupOnly.hint.includes('小雨'));
 const score=await receive('星野，猜拳，我出石头');assert.equal(score.result?.handled,true);assert.ok(score.result.text.includes('我出'));
 const noPlay=await receive('星野，猜拳，我出石头，顺便看看服务器');assert.equal(noPlay.result,undefined);
 const quiet=await receive('我只想吐槽，你先听我说',true);assert.ok(quiet.hint.includes('先接住')&&!quiet.hint.includes('OLD_TONE'));
 const quietEnd=await receive('你有什么建议？',true);assert.ok(!quietEnd.hint.includes('先接住'));
 const stop=await receive('今天别损我了',true);assert.ok(stop.hint.includes('停下调侃') && !stop.hint.includes('OLD_TONE'));
 const resume=await receive('可以开玩笑了',true);assert.ok(resume.hint.includes('允许再次开玩笑'));
 const m1=transport('晚上喝奶茶吧。',true),m2=transport('说错了，是柠檬茶。',true);
 let proceeded=0;
 const r1=hooks[0](m1.params.ctx,()=>{proceeded++});await hooks[0](m2.params.ctx,()=>{proceeded++});await r1;
 assert.equal(proceeded,1);assert.equal(m1.params.ctx.stopped,'hosino-qq-conversation-merged');
 assert.equal(m2.params.msg.content,'晚上喝奶茶吧。\n说错了，是柠檬茶。');
 await call('gateway_stop',{},{});
 assert.equal(globalThis[Symbol.for('hosino.qqConversation.v1')],undefined);
 assert.equal(lab.view().people.length,2);
 console.log('PASS offline: patched gate registration, order binding, private ingress, envelope builder, legacy tone, correction, closing, task and media exclusion, style, nickname, audience, game takeover, listening and boundaries, stop and cleanup.');
} finally {
 for (const fn of byName.get('gateway_stop')||[]) {try{fn({},{})}catch{}}
 fs.rmSync(root,{recursive:true,force:true});
}

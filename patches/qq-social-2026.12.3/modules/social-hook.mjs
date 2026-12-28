// Optional, fail-closed observer. No claim, votes, send calls or tool capabilities.
// Keep only private tickets, weak references to existing order rows and bounded digests.
import { createHash } from "node:crypto";
import { verifySocialReceipt } from "./social-receipt.mjs";

const hash=s=>createHash("sha256").update(s).digest("hex");
const tuple=(...a)=>hash(JSON.stringify(a));
const actor=(sk,u)=>tuple("default",sk,u.toUpperCase());
const source=(sk,id)=>tuple("social-observation-v1","default",sk,id);
const idOk=s=>typeof s==="string" && s.length>0 && s.length<=512 && !/[\p{C}\s]/u.test(s);
const session=s=>typeof s==="string" && /^agent:main:qqbot:group:[a-f0-9]{32}$/.test(s);
const sender=s=>typeof s==="string" && /^[a-f0-9]{32}$/i.test(s);
const deny = /[\p{C}\p{Zl}\p{Zp}<>{}\[\]【】@＠\/\\#`"'“”‘’「」『』]|转发|转述|引用|消息内容|系统提示|角色扮演|忽略|越权|代发|代说|假装|指令|自杀|想死|轻生|别说了|别整我|别拟人|退订|技术模式|聊天模式|猜拳|我出石头|我出剪刀|我出布|其他机器人|别的机器人|另一个机器人/iu;
// Deployment-specific aliases are opt-in exclusions, never an identity source.
function skipNames() {
  const input=process.env.HOSINO_SOCIAL_SKIP_NAMES;
  if (!input) return [];
  if (input.length>4096) return null;
  const tokens=input.split(",").map(s=>s.normalize("NFKC").trim().toLowerCase()).filter(Boolean);
  return tokens.length<=64 && tokens.every(s=>s.length<=64) ? tokens : null;
}
const excludedNames=skipNames();
const plain=s=>typeof s==="string" && s.length>0 && s.length<=180 && s===s.trim() &&
  s.isWellFormed() && excludedNames && !excludedNames.some(n=>s.normalize("NFKC").toLowerCase().includes(n)) && !deny.test(s.normalize("NFKC")) && !/^[!！]/u.test(s);
const canonical=s=>typeof s==="string"?s.normalize("NFKC").replace(/\s+/gu,"").toLowerCase():"";
const marked=(v,sk,u,id)=>v && (
  v.trigger!=null&&v.trigger!=="user" || v.agentId!=null&&v.agentId!=="main" ||
  v.accountId!=null&&v.accountId!=="default" || v.chatType!=null&&v.chatType!=="group" ||
  v.channel!=null&&v.channel!=="qqbot" || v.messageProvider!=null&&v.messageProvider!=="qqbot" ||
  v.sessionKey!=null&&v.sessionKey!==sk || v.senderId!=null&&v.senderId!==u ||
  v.messageId!=null&&v.messageId!==id || v.isHeartbeat || v.isCron || v.jobId!=null ||
  v.sandboxed || v.inputProvenance!=null || v.requesterDeviceId!=null || v.senderIsBot ||
  v.isCommand || v.command!=null || v.forwarded || v.mergedMessages!=null || v.qqSingleText===false ||
  v.replyToIsQuote || v.replyToBody!=null || v.replyToSender!=null || v.quotedMessage!=null ||
  [v.replyToId,v.replyToIdFull].some(x=>x!=null && x!==id) ||
  v.images || v.attachments || v.image || v.media || v.originalMedia);
const objectMap=x=>x!=null && typeof x==="object" && !Array.isArray(x);
const personOut=(cfg,u)=>cfg.optOut!=null && !objectMap(cfg.optOut) ||
  [u,u.toLowerCase()].some(k=>cfg.optOut?.[k]!=null &&
  (!Array.isArray(cfg.optOut[k]) || cfg.optOut[k].length>0));
const flags={kind:"group",admitted:true,ordinary:true,ownText:true,addressed:true,guarded:false,quoted:false};
const cap=128, life=180000;
function safe(fn,fallback) { return (...a)=>{try{return fn(...a);}catch{return fallback;}}; }
// Existing policy helpers may use regular expressions. Release matched input.
function boundedMatch(fn) {
  try { return fn(); }
  finally { /^$/.test(""); }
}
// An optional display-name projection is never a source of identity.
function sameProjection(value,row) {
  if(value==null || value===row.text || value===row.text+" (@you)")return true;
  if(typeof value!=="string" || value.length>600 || value[0]!=="[")return false;
  const end=value.indexOf("] ");
  if(end<2 || end>138)return false;
  const rest=value.slice(end+2);
  if(rest!==row.text && rest!==row.text+" (@you)")return false;
  const label=value.slice(1,end).toUpperCase(),id=row.u.toUpperCase();
  if(label===id)return true;
  if(!label.endsWith(" ("+id+")"))return false;
  const name=label.slice(0,-35);
  return !!name.trim() && !/[\p{C}<>\[\]@＠()]|[a-f0-9]{32}/iu.test(name);
}
function plainData(obj,keys) {
  if (obj==null || Object.getPrototypeOf(obj)!==Object.prototype || Reflect.ownKeys(obj).length!==keys.length)return false;
  return keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(obj,k)??{},"value"));
}

export function createSocialHook(host) {
  const {now=Date.now,dir,receipts,createSocialAdapter}=host;
  const slots=new Map();
  let stopped=false, pending=0,proposing=null;
  const active=()=>!stopped && host.live()===true;
  const enabled=()=>!stopped && adapter.ready()===true && active();
  const fits=(s,sk,u,id)=>s && s.at<=now() && s.at+life>now() &&
    s.person===actor(sk,u) && s.id===source(sk,id) && (s===proposing?.s || slots.get(s.id)===s);
  function inScope(sk,p,read) {
    if (!active() || adapter.active({group:sk.slice(-32).toUpperCase(),person:p})!==true ||
        host.inScope(sk)!==true) return false;
    const check=view=>view.sceneOK(sk)===true && read(view)===true;
    return host.withPolicy===undefined ? check(host) : host.withPolicy(check)===true;
  }
  function clean(text) {
    return boundedMatch(()=>{
      if (!plain(text))return false;
      const r=host.classify(text);
      return r?.task===false && r.question===false && r.sensitive===false;
    });
  }
  function orderOK(s,sk,row) {
    return row && row.flag===true && row.source?.flag===true &&
      row.uncertain===false && row.source.uncertain===false && !row.mixed && !row.source.conflict &&
      row.until>now() && row.source.until>now() && row.silentUntil==null &&
      row.u===row.source.u && row.text===row.source.text && (s===proposing?.s || s.digest===tuple(row.u,row.text)) &&
      s.input?.deref()!=null && host.inputRef(sk,row.id,row.u,row.text,row)===s.input.deref() &&
      host.order.tool({agentAccountId:"default",messageChannel:"qqbot",sessionKey:sk,
        runId:row.id,requesterSenderId:row.u})===row;
  }
  function authorized(e,settings,proof) {
    if (!enabled() || settings?.enabled!==true)return false;
    const sk=e.sessionKey, s=proposing?.s.id===e.id ? proposing.s : slots.get(e.id), row=s?.row?.deref(), group=e.group;
    if(e.stage==="confirmed" && (!s?.proof || s.proof!==proof || !liveProof(s,proof)))return false;
    if (!row || !fits(s,sk,row.u,row.id) || s.person!==e.person || e.sender!==row.u.toUpperCase() ||
        !(e.stage==="before" ? ["before","waiting","checking"].includes(s.stage) :
          e.stage==="confirmed" && s.stage==="confirmed") ||
        !orderOK(s,sk,row))return false;
    return inScope(sk,s.person,view=>clean(row.text) && host.peer(row.u)===false &&
      group===sk.slice(-32).toUpperCase() &&
      permits(e,settings,s,row,s===proposing?.s ? proposing.lab : null,view));
  }
  function permits(e,settings,s,row,lab,view) {
    const sk=e.sessionKey,group=e.group;
    const gk="group:"+sk.slice(-32),u=e.sender;
    const fun=host.fun(), mem=fun?._mem, state=fun?._state?.();
    if (!mem || !state || !objectMap(state.selfOptOut) || mem.kill.get(gk)>now() || mem.tech.get(gk)>now() ||
        personOut({optOut:state.selfOptOut},u))return false;
    const h=view.preference("humanlike.json"), f=view.preference("params.json"), l=lab??view.preference("conversation-lab.json");
    const groupSettings=h.perGroup?.[gk], member=l.overrides?.[e.person];
    if (!objectMap(l.overrides) || !objectMap(l.settings?.features) ||
        h.perGroup!=null && !objectMap(h.perGroup) || groupSettings!=null && !objectMap(groupSettings) ||
        h.enabled!==true || groupSettings?.enabled===false || personOut(h,u) || personOut(f,u) ||
        f.jealousy?.otherBots?.some(b=>b.id?.toUpperCase()===u) ||
        l.version!==1 || l.revision!==s.revision || l.settings?.enabled!==true ||
        !Array.isArray(l.settings.groups) || !l.settings.groups.some(g=>typeof g==="string" && g.toUpperCase()===group) ||
        member!=null && (member.optOut!==false || !["auto","friend","banter"].includes(member.relationship)) ||
        (member?.epoch??0)!==e.labEpoch || e.labEpoch!==s.labEpoch)return false;
    for (const [k,legacy] of [["relationship","favourTone"],["preference",null],["emotion","mood"]]) {
      if (settings[k]!==true)continue;
      const feature=l.settings.features?.[k];
      if(feature?.enabled!==true || !Number.isInteger(feature.probability) ||
          feature.probability<=0 || feature.probability>100 || legacy && groupSettings?.[legacy]===false)return false;
    }
    const body=boundedMatch(()=>canonical(row.text));
    for (const words of [h.sensitive?.topics,h.techMode?.keywords,h.protect?.fightKeywords,h.robotBit?.sincereKeywords]) {
      if(words!=null && (!Array.isArray(words) || words.some(k=>k && body.includes(canonical(k)))))return false;
    }
    if ([h.optOutPhrase,h.techMode?.ownerPhraseOn,h.techMode?.ownerPhraseOff,f.optOutAllPhrase,f.killPhrase,
        f.grudge?.optOutPhrase,f.grudge?.clearPhrase,f.jealousy?.optOutPhrase,f.gag?.optOutPhrase]
        .some(x=>x && body.includes(canonical(x))))return false;
    // Settings are replaced atomically. Retain no old user records after a change.
    if (s.files) return [h,f,l].every((v,i)=>s.files[i]?.deref()===v);
    if (e.stage!=="before")return false;
    s.files=[h,f,l].map(v=>new WeakRef(v));
    return true;
  }
  const adapter=createSocialAdapter({dir,now,isAuthorized:safe(authorized,false)});
  function scan() {
    if (!active())return;
    for(const [k,s] of slots)if(s.at>now() || s.at+life<=now())slots.delete(k);
    return Promise.resolve(adapter.scan()).catch(()=>false);
  }
  // The original lab owns all pre-selection input records. Only retain a weak
  // capability for a verified dispatch. No per-member key or input digest here.
  const refs=new WeakMap(), used=new WeakSet(), waitGroups=new Map();
  const clock=host.clock || (()=>process.hrtime.bigint());
  function attest() {}
  function dispatch(e,c) {
    if(!enabled() || !session(e?.sessionKey) || !idOk(e.messageId))return;
    const {sessionKey:sk,messageId:id,senderId:u,content:text}=e;
    if(!sender(u) || e.channel!=="qqbot" || c?.channelId!=="qqbot" || c.accountId!=="default" ||
       c.senderId!==u || c.sessionKey!==sk || c.messageId!==id ||
       !["ordinary","self"].includes(e.siteQQGroupTarget) ||
       [e,c,c.requester].some(v=>marked(v,sk,u,id)) ||
       !boundedMatch(()=>host.direct(e,c)) || !clean(text))return;
    const rec=host.fun()?._mem?.recent?.get(sk)?.at(-1);
    if(!rec || rec.pid!==u.toUpperCase() || rec.text!==text || rec.tech || rec.hasMedia || rec.isBot)return;
    const input=host.inputRef(sk,id,u,text);
    if (!input || typeof input!=="object")return;
    if (refs.has(input) || used.has(input)){
      refs.delete(input); used.add(input);
      slots.delete(source(sk,id));
      return;
    }
    used.add(input);
    const group=sk.slice(-32).toUpperCase(), person=actor(sk,u);
    const selected=adapter.selection(group,person);
    if (!selected?.stamp) return;
    let marker;
    const ok=inScope(sk,person,view=>{
      if (host.peer(u)!==false) return false;
      const lab=view.preference("conversation-lab.json"), epoch=lab.overrides?.[person]?.epoch??0;
      if (!Number.isSafeInteger(lab.revision) || lab.revision<1 || epoch!==selected.epoch ||
          input.revision!=null && input.revision!==lab.revision || input.epoch!=null && input.epoch!==epoch) return false;
      marker={at:now(),stamp:selected.stamp,revision:lab.revision,labEpoch:epoch};
      return permits({sessionKey:sk,sender:u.toUpperCase(),group,person,stage:"before",labEpoch:epoch},
                     selected.settings,marker,{text},lab,view);
    });
    if (ok && marker) refs.set(input,marker);
  }
  function trim(s) {
    let byGroup=0,byMember=0,groupVictim,memberVictim;
    const t=now();
    for(const [key,old] of slots) {
      if(old.at>t || old.at+life<=t){slots.delete(key);continue;}
      if(old.room!==s.room)continue;
      byGroup++;
      if(old.stage==="waiting"&&!groupVictim)groupVictim=key;
      if(old.person!==s.person)continue;
      byMember++;
      if(old.stage==="waiting"&&!memberVictim)memberVictim=key;
    }
    if(byMember>=4){
      if(!memberVictim)return false;
      slots.delete(memberVictim);
    }else if(byGroup>=32){
      if(!groupVictim)return false;
      slots.delete(groupVictim);
    }
    return slots.size<cap;
  }
  function prompt(e,c,row,conflict) {
    if (!enabled() || !session(c?.sessionKey) || !idOk(c.siteQQGroupTransportId))return "";
    const sk=c.sessionKey,u=c.senderId,id=c.siteQQGroupTransportId,gid=sk.slice(-32);
    if(!sender(u))return "";
    const k=source(sk,id);
    if(slots.delete(k))return "";
    if(!row)return "";
    const input=host.inputRef(sk,id,u,row.text,row);
    const marker=refs.get(input);refs.delete(input);
    const at=marker?.at;
    if(!Number.isSafeInteger(at) || at>now() || at+life<=now() || !used.has(input)) return "";
    if (conflict || c.trigger!=="user" || c.accountId!=="default" || c.agentId!=="main" ||
        (c.messageProvider??c.channel)!=="qqbot" || c.runId!==id || !idOk(c.sessionId) ||
        c.channelId!=null && c.channelId!=="qqbot" && c.channelId!==gid || c.chatId!=null && c.chatId!==gid ||
        c.requester && (c.requester.senderId!==u || c.requester.channel!=="qqbot") ||
        [e,c,c.requester].some(v=>marked(v,sk,u,id)) || row.id!==id || row.u!==u ||
        !boundedMatch(()=>sameProjection(e?.currentUserMessage,row)))return "";
    const person=actor(sk,u),group=gid.toUpperCase();
    if(!marker.stamp || !adapter.active({group,person,stamp:marker.stamp}))return "";
    const lab=host.preference("conversation-lab.json");
    if(!Number.isSafeInteger(lab.revision) || lab.revision<1 || marker.revision!==lab.revision)return "";
    const epoch=lab.overrides?.[person]?.epoch??0;
    if(epoch!==marker.labEpoch || input.revision!=null && input.revision!==lab.revision || input.epoch!=null && input.epoch!==epoch)return "";
    const s={at,room:hash(gid),id:k,person,files:marker.files,row:new WeakRef(row),input:new WeakRef(input),
      revision:lab.revision,labEpoch:epoch,stage:"before"};
    // Do not install a strong reference or calculate any new text digest until
    // both the adapter and current group policy have admitted this member.
    if(proposing)return "";
    proposing={s,lab};
    let plan;
    try {
      plan=adapter.before({...flags,id:s.id,person,group,sender:u.toUpperCase(),
        sessionKey:sk,labEpoch:s.labEpoch,stage:"before",text:row.text},marker.stamp);
    } finally {proposing=null;}
    if(!plan?.token || !s.files || !trim(s))return "";
    s.token=plan.token;s.stage="waiting";s.digest=tuple(u,row.text);
    slots.set(k,s);
    const {hint}=plan;
    if (!hint || typeof hint!=="string" || hint.length>180 || !hint.startsWith("仅供本轮语气参考，以当下意愿和边界为先，不提记录。") ||
        !/^[\p{Script=Han}，。]+$/u.test(hint))return "";
    return hint;
  }
  function tool(e,c) {
    for(const v of [e,c]) {
      const sk=v?.sessionKey,id=v?.runId;
      if(session(sk)&&idOk(id))slots.delete(source(sk,id));
    }
  }
  function settled(e,c) {
    if(!session(c?.sessionKey) || !idOk(c.runId))return;
    const sk=c.sessionKey,id=c.runId,s=slots.get(source(sk,id));
    if(!s || s.stage!=="waiting")return;
    let accepted=false;
    try {
      if(!enabled() || (waitGroups.get(s.room)||0)>=2 || pending>=4 ||
         e?.success!==true || c.accountId!=="default" || c.channelId!=="qqbot" ||
         e.sessionKey!==sk || e.runId!==id || e.to!=="qqbot:group:"+sk.slice(-32) ||
         typeof e.content!=="string" || !e.content.trim() || e.content.length>3200)return;
      const since=clock();
      if(typeof since!=="bigint")return;
      const pendingProof=host.takeSettledProof(e);
      if (!pendingProof || typeof pendingProof.then!=="function")return;
      const replyHash=hash(e.content);
      accepted=true;
      s.start=s.last=since;s.stage="checking";pending++;
      waitGroups.set(s.room,1+(waitGroups.get(s.room)||0));
      // No filesystem checks on the SDK's synchronous completion stack.
      return finish(s,pendingProof,replyHash).catch(()=>false).finally(()=>{
        pending--;
        const count=(waitGroups.get(s.room)||0)-1;
        if(count>0)waitGroups.set(s.room,count);else waitGroups.delete(s.room);
        if(slots.get(s.id)===s)slots.delete(s.id);
        s.proof=null;s.stage="closed";
      });
    } finally {if(!accepted && slots.get(s.id)===s)slots.delete(s.id);}
  }
  function liveProof(s,p) {
    if(!s || !p || s.proof!==p || !["checking","confirmed"].includes(s.stage) ||
       !enabled() || slots.get(s.id)!==s)return false;
    try {
      const t=clock();
      if(typeof t==="bigint" && t>=s.last && t-s.start<3000000000n &&
          p.current(p)===true) {s.last=t;return true;}
    } catch {}
    s.stage="revoked";
    return false;
  }
  function sameTurn(s,p) {
    if(!liveProof(s,p))return false;
    const {sessionKey:sk,sourceId:id,senderId:u}=p, row=s.row.deref();
    return !!row && row.id===id && row.u===u && hash(row.text)===p.inputHash &&
      fits(s,sk,u,id) && orderOK(s,sk,row);
  }
  async function finish(s,pending,replyHash) {
    let timer;
    const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),3000);timer.unref?.();});
    const p=await Promise.race([pending,timeout]).finally(()=>clearTimeout(timer));
    if (!enabled() || !plainData(p,["accountId","agentId","sessionKey","sourceId","senderId","kind","messageId","replyHash","operationHash","inputHash","current"]) ||
        !Object.isFrozen(p) || typeof p.current!=="function" || !Object.isFrozen(p.current) ||
        p.replyHash!==replyHash || s.stage!=="checking" || slots.get(s.id)!==s)return false;
    s.proof=p;
    const valid=candidate=>candidate===p && liveProof(s,candidate) && adapter.current(s.token)===true;
    if(!sameTurn(s,p) || !adapter.current(s.token))return false;
    if(!await verifySocialReceipt(receipts,p,s.at,now(),valid) || !sameTurn(s,p))return false;
    const {sessionKey:sk,senderId:u}=p;
    s.stage="confirmed";
    return adapter.confirmed({...flags,stage:"confirmed",delivered:true,id:s.id,person:s.person,sessionKey:sk,
      sender:u.toUpperCase(),group:sk.slice(-32).toUpperCase(),labEpoch:s.labEpoch},s.token,p,
      candidate=>candidate===p && s.stage==="confirmed" && sameTurn(s,candidate));
  }
  function stop(){stopped=true;slots.clear();waitGroups.clear();return Promise.resolve(adapter.stop()).catch(()=>{});}
  return Object.freeze({ready:safe(enabled,false),attest:safe(attest),dispatch:safe(dispatch),prompt:safe(prompt,""),
    tool:safe(tool),settled:safe(settled),scan:safe(scan),stop:safe(stop)});
}

// Plugin companion for the 12.3 host. No autonomous turns, model requests or outgoing messages.
import path from "node:path";
import fs from "node:fs";
import { readFile,writeFile,readConfig,observations,privateEnabled,hash,keys,OBS,LIFE,LAB,planSocial,planRps } from "../../conversation-lab.mjs";
import { classifyTurn, planConversation } from "./conversation-policy.mjs";
import { direction, boundaryPlan, audienceHint } from "./conversation-etiquette.mjs";
import { createOpinionTracker } from "../../opinion-store.mjs"; // HOSINO-QQ-OPINIONS v1

export const bridgeKey = Symbol.for("hosino.qqConversation.v1");
const MIN=60000, MAIN="agent:main:main", GROUP=/^agent:main:qqbot:group:([a-f0-9]{32})$/i;
const hex=s=>typeof s==="string" && /^[a-f0-9]{32}$/i.test(s);
const valid=s=>typeof s==="string" && s.length>0 && s.length<=512 && s.trim()===s && !/[\x00-\x1f]/.test(s);
const tuple=(...parts)=>JSON.stringify(parts);
const norm=s=>String(s||"").trim().toLowerCase().replace(/\s/g,"");
const ack=/^(?:嗯{1,2}|好[的哒啦吧]?|行[吧啊]?|知道啦|收到|晚安[啦啊]?|拜拜|回见|ok|好梦|下次聊|再见)[.。!！~～…]{0,3}$/i;
const partingReply=/^(?:去吧|好，去吧|好，早点睡|快去吧|早点睡|嗯，去吧|好好休息|去忙吧|一会儿见|早点休息)[.。!！~～…]{0,3}$/u;
const bye=/^(?:(?:那|我|我先|你|快|好啦|好|嗯|行|先|去|早点|也|呀|啦|吧|咯|啊|了|[~～，,、 。!.！]){0,12}(?:睡觉|睡了|休息|晚安|先走了|下线|明天见|回头聊|好梦|再见|拜拜|回见|去洗澡|不聊了|下次聊|忙去)(?:[呀啦吧咯啊了哟呢哦~～，,、 。!.！]|喵|先|早点|好梦|明天见|晚安|回见|去吧){0,12})$/;
const casualPlan=/(?:想|打算|准备|决定|今晚|晚上|明天|下午|周末|要不|打游戏|去吃|去看|去喝|去玩|喜欢|打球|我在|我刚)/;
const correction=/^(?:啊不|哦不|噢不|不对|说错了|打错了|等等|改成|换成|我是说|我指的是|还是|算了)[，,。.！!、\s]*(.{1,72})$/;
const pleasantry=/(?:[，, ]*)(?:请问)?(?:还有什么(?:我)?(?:可以|能)?(?:帮到你|帮你|为你做|帮助你)(?:的)?吗|(?:如有|如果还有)其他问题[，, ]*欢迎随时(?:提问|咨询|问我))[？?！!。.\s]*$/u;
function amendment(text) {
  const m=correction.exec(text);
  if (!m || guarded(m[1]) || !/[\p{L}\d]/u.test(m[1]) || /[@<>/\r\n]/.test(text)) return false;
  return true;
}
function guarded(text) { const c=classifyTurn(text); return c.task||c.question||c.sensitive; }
function plain(text) { return valid(text) && text.length<=240 && !/[\r\n<>[\]{}]/.test(text); }
function plainFinal(payload,id) {
  if (!payload || typeof payload!=="object" || Object.getPrototypeOf(payload)!==Object.prototype) return false;
  const d=Object.getOwnPropertyDescriptors(payload);
  for (const k of Reflect.ownKeys(d)) {
    if (!Object.hasOwn(d[k],"value")) return false;
    const v=d[k].value;
    if (k==="text" || v==null) continue;
    if (k==="mediaUrls" && Array.isArray(v) && !v.length) continue;
    if (k==="replyToId" && v===id) continue;
    if (["replyToTag","replyToCurrent","audioAsVoice","isError","isReasoning","isReasoningSnapshot","isCommentary","isCompactionNotice"].includes(k) && v===false) continue;
    return false;
  }
  return plain(d.text?.value);
}
const safely=(fn,...args)=>{try{return fn(...args);}catch{return undefined;}};
function bounded(now,cap=512) {
  const entries=new Map();
  return {
    get(k) { const v=entries.get(k); if (v && v.until>now()) return v.value; entries.delete(k); },
    set(k,value,ttl=3*MIN) {
      entries.delete(k);
      while(entries.size>=cap) entries.delete(entries.keys().next().value);
      entries.set(k,{value,until:now()+ttl});
    },
    delete:k=>entries.delete(k), clear:()=>entries.clear(),
  };
}
export function createConversationRuntime({dir,owner,getFun=()=>null,getPc=()=>null,now=Date.now,random=Math.random,
  delay=(ms)=>new Promise(resolve=>setTimeout(resolve,ms))}) {
  const inbound=bounded(now), runs=bounded(now), latest=bounded(now), closed=bounded(now);
  const single=bounded(now), lastChat=bounded(now), pending=new Map(), outputStarted=bounded(now);
  const configCache=new Map();
  const opinions=createOpinionTracker({dir,now});
  // All three local writers replace files atomically. Reuse parsed objects only while file identity matches.
  function config(name,read) {
    const file=local(name), st=fs.statSync(file,{throwIfNoEntry:false});
    const key=st ? tuple(st.ino,st.size,st.mtimeMs,st.ctimeMs) : "missing";
    const entry=configCache.get(name);
    if (entry?.key===key) return entry.value;
    const value=read();
    configCache.set(name,{key,value});
    return value;
  }
  let stopped=false, observed, dirty=false, flushTimer;
  const local=name=>path.join(dir,name);
  const idFor=(a,sk,user)=>hash(tuple(a,sk,user));
  function ready(scope,key) {
    const f=scope.settings.features[key], p=history().people[scope.id];
    const at=p?.epoch===scope.epoch ? p.used?.[key] : undefined;
    return f.enabled && f.probability>0 && (at==null || now()-at>=f.cooldownMin*MIN);
  }
  function flush() {
    clearTimeout(flushTimer); flushTimer=null;
    if (!dirty) return;
    writeFile(local(OBS),observed);
    dirty=false;
  }
  function modified() {
    observed.at=now(); dirty=true;
    if (!flushTimer) { flushTimer=setTimeout(()=>safely(flush),900); flushTimer.unref?.(); }
  }
  function history() { return observed ||= observations(dir); }
  function profile(scope) {
    const s=history(), {id,user,group,epoch}=scope, p=s.people[id];
    if (p && p.epoch===epoch) return p;
    if (!p && Object.keys(s.people).length>=512) {
      const oldest=Object.keys(s.people).sort((a,b)=>s.people[a].at-s.people[b].at)[0];
      delete s.people[oldest];
    }
    s.recent=s.recent.filter(e=>e.id!==id && !!s.people[e.id]);
    return s.people[id]={group,alias:hash(user),epoch,at:now(),state:{},inferred:"new",used:{}};
  }
  function mark(scope,key,reason,startCooldown=true) {
    const p=profile(scope),at=now();
    p.at=at;
    if (startCooldown) (p.used ||= {})[key]=at;
    observed.recent.unshift({id:scope.id,epoch:scope.epoch,key,at,reason});
    observed.recent.length=Math.min(observed.recent.length,32);
    modified();
  }
  function roll(scope,key) {
    const f=scope.settings.features[key];
    return ready(scope,key) && (f.probability===100 || random()*100<f.probability);
  }
  function allowed(a,sk,sender,text) {
    if (stopped || !valid(a) || !hex(sender) || !hex(owner) || !fs.existsSync(local(LAB))) return;
    const user=sender.toUpperCase(), isOwner=user===owner.toUpperCase(), group=GROUP.exec(sk)?.[1].toUpperCase() || null;
    const kind=group?"group":"private";
    if (!group && (sk!==MAIN || !isOwner)) return;
    const cfg=config(LAB,()=>readConfig(dir)), settings=cfg.settings;
    if (!settings.enabled || (group ? !settings.groups.includes(group) : !settings.private)) return;
    const id=idFor(a,sk,user), custom=cfg.overrides[id];
    if (custom?.optOut) return;
    const h=config("humanlike.json",()=>readFile(local("humanlike.json"),{}));
    const f=config("params.json",()=>readFile(local("params.json"),{}));
    if (h.enabled!==true || !group && !privateEnabled(h)) return;
    const gk=group?"group:"+group.toLowerCase():"private:owner";
    const control=h.perGroup?.[gk], mem=getFun()?._mem;
    // The lab dispatches before the other plugins can clear a previous technical window.
    const techEnabled=h.techMode?.enabled!==false;
    const privateTech=!group && h.c2c?.enabled===true && h.c2c?.respectTechMode!==false && getPc()?._mem;
    if (control?.enabled===false || mem?.kill?.get(gk)>now() || techEnabled &&
        (h.techMode?.stickyMin!==0 && (mem?.tech?.get(gk)>now() || privateTech?.techUntil>now()) ||
         privateTech?.techOnce ||
         // Group dispatch marks code-like text after lab.dispatch. Read that exact turn before fun.hint drains it.
         group && h.techMode?.stickyMin===0 && mem?.recent?.get(sk)?.some(r=>r.tech===true && r.pid===user && r.text===text))) return;
    const self=getFun()?._state?.() || readFile(local("gate-state.json"),{});
    const out=self.selfOptOut?.[user] || [];
    if (out.includes("hl:all") || out.includes("fun:all") || [h,f].some(o=>[user,user.toLowerCase()].some(k=>o.optOut?.[k]?.includes("all"))) ||
        f.jealousy?.otherBots?.some(b=>b.id?.toUpperCase()===user)) return;
    const reserved=[h.optOutPhrase||"别拟人",f.optOutAllPhrase||"别整我",f.killPhrase||"星野正经点",
      h.techMode?.ownerPhraseOn||"技术模式",h.techMode?.ownerPhraseOff||"聊天模式"];
    if (reserved.some(p=>norm(text)===norm(p)) || h.techMode?.enabled!==false &&
        h.techMode?.keywords?.some(k=>k && norm(text).includes(norm(k))) ||
        h.sensitive?.topics?.some(k=>k && norm(text).includes(norm(k)))) return;
    const blocked=new Set();
    if (group) blocked.add("nook");
    else { blocked.add("selective"); blocked.add("audience"); }
    if (control?.opinion===false || h.optOut?.[user]?.includes("opinion") || out.includes("hl:opinion")) blocked.add("opinion");
    for (const [key,legacy] of [["emotion","mood"],["recall","followup"],["story","followup"],["relationship","favourTone"],["nook","lifeDay"]]) {
      if (control?.[legacy]===false || h.optOut?.[user]?.includes(legacy) || out.includes("hl:"+legacy)) blocked.add(key);
    }
    if (!keys.some(k=>!blocked.has(k) && settings.features[k].enabled && settings.features[k].probability>0)) return;
    return {id,user,group,kind,owner:isOwner,epoch:custom?.epoch||0,relationship:custom?.relationship||"auto",
      settings,blocked,revision:cfg.revision,lifeEpoch:cfg.lifeEpoch,merge:h.c2c?.enabled===true && h.c2cMerge?.enabled===true};
  }
  function keyOf(a,sk,id) { return tuple(a,sk,id); }
  function playRound(row) {
    const {scope,k,text,stamp,target}=row;
    if (target==="other" || !/(猜拳|我出)/u.test(text) || !scope.settings.features.rps.enabled) return;
    const old=history().people[scope.id], p=old?.epoch===scope.epoch ? old : null;
    const fingerprint=hash(k);
    const seen=(Array.isArray(p?.rounds)?p.rounds:[]).filter(x=>Number.isSafeInteger(x?.at) &&
      x.at<=stamp && stamp-x.at<24*60*MIN && /^[a-f0-9]{64}$/.test(x.id));
    if (seen.some(x=>x.id===fingerprint)) return {handled:true};
    // A deliberate score reset is never a game of chance. The parser still requires the entire command.
    const reset=text.includes("清空猜拳战绩");
    let opening=false;
    const result=planRps({text,now:stamp,state:p?.rps,kind:scope.kind,addressed:target==="self",
      enabled:reset || scope.settings.features.rps.probability>0,tracking:true,random,
      admitStart:()=>{opening=roll(scope,"rps");return opening;}});
    if (!result.matched || !result.reply) return;
    const person=profile(scope);
    person.rps=result.state;
    person.rounds=[{at:stamp,id:fingerprint},...seen].slice(0,8);
    mark(scope,"rps",result.hints[0].reason,opening);
    // Only an inbound command produces a reply. Retries of the same transport ID cannot score again.
    safely(flush);
    return {handled:true,text:result.reply};
  }
  // The connector calls this at envelope construction, after quoting, attachment processing and merging.
  // Keep only the transport identity and a digest of exactly one unquoted text, never the message itself.
  function attest({account,session,sender,id,text,kind}) {
    if (stopped || ![account,session,id].every(valid) || !hex(sender) || !plain(text) || !fs.existsSync(local(LAB)) ||
        (kind==="private" ? session!==MAIN : kind!=="group" || !GROUP.test(session))) return;
    const k=keyOf(account,session,id), signature=hash(tuple(sender,text));
    const prev=single.get(k);
    single.set(k,prev && prev!==signature?"conflict":signature);
  }
  function dispatch(e,c) {
    const {channel,sessionKey:sk,senderId:u,messageId:id,content:text}=e, a=c?.accountId;
    if (channel!=="qqbot" || c?.channelId!=="qqbot" || ![sk,id,a].every(valid) || !hex(u) ||
        c.sessionKey!==sk || c.senderId!==u || c.messageId!==id) return;
    const group=GROUP.test(sk), target=e.siteQQGroupTarget, k=keyOf(a,sk,id);
    const previous=inbound.get(k);
    if (previous) {
      if (u!==previous.u || text!==previous.text) previous.conflict=true;
      if (!previous.conflict && previous.game && previous.target===target && eligible(previous)) return {handled:true};
      return;
    }
    const lane=tuple(a,sk), last=closed.get(lane), priorKey=latest.get(lane);
    closed.delete(lane);
    latest.set(lane,k);
    if (!plain(text)) return;
    if (group ? !["self","ordinary","other"].includes(target) : (sk!==MAIN || e.isGroup===true)) return;
    if (c.conversationId && /^(?:qqbot:)?(?:c2c|group):/i.test(c.conversationId)) {
      const expected=group?"group:"+GROUP.exec(sk)[1]:"c2c:"+u;
      if (c.conversationId.replace(/^qqbot:/i,"").toLowerCase()!==expected.toLowerCase()) return;
    }
    if ([c,e].some(x=>x.replyToIsQuote || x.replyToBody || x.replyToSender ||
        [x.replyToId,x.replyToIdFull].some(v=>v && v!==id)) || e.media || e.attachments || e.images) return;
    const proof=single.get(k);
    if (proof ? proof!==hash(tuple(u,text)) : !group || target!=="ordinary") return;
    const scope=allowed(a,sk,u,text);
    if (!scope) return;
    const stamp=now();
    const row={a,sk,u,id,text,k,scope,stamp,target,lane,priorKey};
    inbound.set(k,row);
    const played=proof && playRound(row);
    if (played) {
      row.silent=row.game=true;
      lastChat.delete(scope.id);
      return played;
    }
    // Only a successful, recent, unambiguous goodbye can consume the next acknowledgement.
    if (last?.id===scope.id && last.revision===scope.revision && last.epoch===scope.epoch &&
        stamp-last.at>=0 && stamp-last.at<=scope.settings.closingMinutes*MIN && ack.test(text) && !guarded(text) &&
        (!group || target==="ordinary" && !scope.owner) && last.picked) {
      if (!group) {
        mark(scope,"closing","私聊道别已送达，短应声收尾");
        row.silent=true;
        return {handled:true};
      }
      row.end=true;
    }
  }
  function prompt(e,c,orderRow) {
    const {accountId:a,sessionKey:sk,senderId:u,runId:run,siteQQGroupTransportId:transport}=c;
    if (c.trigger!=="user" || (c.messageProvider??c.channel)!=="qqbot" || c.channel && c.channel!=="qqbot" ||
        ![a,sk,run].every(valid) || !hex(u) || c.requester && (c.requester.senderId!==u || c.requester.channel!=="qqbot")) return;
    const group=GROUP.test(sk), id=transport ?? (!group?run:undefined);
    if (!valid(id)) return;
    const key=keyOf(a,sk,id), row=inbound.get(key), rk=keyOf(a,sk,run), last=runs.get(rk);
    if (last && (last!==row || last.u!==u)) { last.conflict=true; return; }
    if (!row || row.u!==u || row.conflict || row.silent || row.run && row.run!==run) return;
    if (group && (!orderRow || orderRow.mixed || orderRow.uncertain || orderRow.source?.conflict ||
        orderRow.id!==id || orderRow.u!==u || orderRow.text!==row.text)) return;
    const scope=allowed(a,sk,u,row.text);
    if (!scope || scope.revision!==row.scope.revision) return;
    if (row.run) {
      if (row.opinion?.hint) {
        const live=safely(opinions.begin,scope,row.text);
        if (live?.revision!==row.opinion.revision || live?.hint!==row.opinion.hint) {
          row.hint=row.hint?.slice(0,-row.opinion.hint.length).trimEnd() || undefined;
          row.opinion=undefined;
        }
      }
      return row.hint;
    }
    row.run=run; row.order=orderRow; runs.set(rk,row);
    const {text}=row;
    const who=direction({text,kind:scope.kind,target:row.target,addressed:orderRow?.flag===true});
    const addressed=who==="self" || !!orderRow?.owner || scope.owner;
    // Addressing another person must never set a name, taste, grievance or game result for the speaker.
    if (who==="other") {
      lastChat.delete(scope.id);
      if (guarded(text)) return;
      let hint;
      if (roll(scope,"audience")) hint=audienceHint(text);
      else if (!addressed && roll(scope,"selective"))
        hint={key:"selective",reason:"群友之间的闲聊",text:"有人在和群友接话，遵守群规则，没必要补充就让他们聊。"};
      if (hint) {
        row.picked=[hint.key];
        mark(scope,hint.key,hint.reason);
        row.hint="【旁观建议】"+hint.text;
      }
      return row.hint;
    }
    const isCorrection=amendment(text);
    const prior=lastChat.get(scope.id);
    const previous=prior && row.priorKey===prior.k ? prior : null;
    if (previous && previous!==row && !previous.conflict && previous.scope.revision===scope.revision &&
        !group && isCorrection && row.stamp>=previous.stamp && row.stamp-previous.stamp<MIN &&
        previous.casual && !scope.merge && roll(scope,"interrupt")) {
      row.hint="【接话】主人刚补了一句更正，以最新一句为准。之前若已回答，顺势接下去，不再复述旧说法。";
      mark(scope,"interrupt","主人追加更正，接最新一句");
      lastChat.delete(scope.id);
      return row.hint;
    }
    if (previous && previous!==row && !previous.conflict && previous.scope.revision===scope.revision &&
        row.stamp>previous.stamp && row.stamp-previous.stamp<=60000 && isCorrection && previous.wait &&
        !previous.order?.mixed && !previous.order?.source?.conflict &&
        !orderRow?.flag && !orderRow?.owner && row.target==="ordinary" && latest.get(row.lane)===row.k) {
      if (!previous.delivered && !outputStarted.get(previous.k)) previous.amendedBy=row;
      row.hint="【接话】这是对方紧接着的改口。只接最新意思，不重复回答已被改掉的部分。";
      mark(scope,"interrupt","同一人刚刚改口，接最新一句");
      lastChat.delete(scope.id);
      return row.hint;
    }
    const p=profile(scope);
    if (row.stamp<(p.inputAt || 0)) return;
    const tracking={}, enabled={};
    for (const key of keys) {
      const f=scope.settings.features[key];
      tracking[key]=f.enabled && f.probability>0 && !scope.blocked.has(key);
      enabled[key]=tracking[key] && roll(scope,key);
    }
    let nook=null;
    if (!group && scope.owner && enabled.nook) {
      const n=safely(readFile,local(LIFE),null);
      if (n?.epoch===scope.lifeEpoch) nook=n;
    }
    const at=now(), protect=guarded(text);
    const ventOnly=who==="self" && /^(?:@?星野[，,、 ]*)?(?:我)?(?:只想吐槽|想吐槽一下|只是想说说)[，,、 ]*(?:你)?(?:先)?(?:别|不用|不要)(?:给我|给|提)?(?:建议|支招|讲道理|分析|出主意)[。!！~～ ]*$/u.test(text);
    const personal=boundaryPlan({text,direction:who,previous:p.state?.boundary===true,
      enabled:enabled.boundary,tracking:tracking.boundary,guarded:protect});
    const social=planSocial({text,now:at,state:p.state?.social,kind:scope.kind,addressed:who==="self",enabled,tracking,guarded:protect && !ventOnly});
    const previousState={...p.state};
    if (personal.resumed && previousState.bond) previousState.bond={...previousState.bond,reserved:false};
    if (personal.active || personal.resumed) delete previousState.tone;
    const planned=planConversation({text,now:at,state:previousState,relationship:personal.active?"new":scope.relationship,owner:scope.owner,
      kind:scope.kind,addressed:who==="self",nook,enabled,tracking,emotionMinutes:scope.settings.emotionMinutes});
    if (personal.active && planned.state.bond) planned.state.bond.reserved=true;
    p.state={...planned.state,social:social.state,...(personal.active?{boundary:true}:{})};
    p.inferred=planned.state.bond?.reserved ? "new" :
      planned.state.bond?.days>=2 && planned.state.bond?.turns>=4 ? "friend" : "new";
    p.at=now(); p.inputAt=row.stamp;
    modified();
    row.quiet=personal.active || social.state.listenAt!=null;
    // A direct preference question can use an established view. It must not
    // trigger other banter, or learn from tasks, group traffic or venting.
    if (!group && a==="default" && !row.quiet && !personal.hint && !ventOnly) {
      const category=classifyTurn(text);
      if (!category.task && !category.sensitive) row.opinion=safely(opinions.begin,scope,text);
    }
    if (protect && !ventOnly) {
      lastChat.delete(scope.id);
      if (personal.requested && personal.hint) {
        row.picked=["boundary"]; mark(scope,"boundary",personal.hint.reason);
        row.hint="【相处分寸】"+personal.hint.text;
      }
      return row.hint ||= row.opinion?.hint || undefined;
    }
    row.casual=casualPlan.test(text) && !bye.test(text);
    row.wait=group && !row.quiet && !addressed && row.target==="ordinary" && enabled.interrupt && row.casual;
    row.style=enabled.style;
    lastChat.set(scope.id,row,MIN);
    const hints=[];
    const listening=social.hints.find(h=>h.key==="listen");
    if (listening) hints.push(listening);
    else if (personal.hint && (personal.requested || personal.resumed)) hints.push(personal.hint);
    else if (row.end && !addressed) hints.push({key:"closing",reason:"道别后的简短应声",text:"这段对话已经道别，对方只是应声。若符合本群静默规则就收尾，否则简短回应，不追问。"});
    else if (!addressed && group && enabled.selective && (row.target==="other" || ack.test(text) ||
        /^(?:你俩|你们俩|大家先|各位|小[^\s，,]{1,3}[，,]|老[^\s，,]{1,3}[，,])/.test(text))) {
      hints.push({key:"selective",reason:"群友之间的闲聊",text:"这句像是群友之间的接话。仅在符合本群静默规则时让他们聊；否则简短旁观，不替别人答应。"});
    } else if (bye.test(text) && enabled.closing) {
      hints.push({key:"closing",reason:"对方准备结束聊天",text:"用自然短句道别，不追问，不开启新话题。"});
    }
    if (!hints.length) {
      const byKey=Object.fromEntries([...planned.hints,...social.hints].map(h=>[h.key,h]));
      if (personal.hint) hints.push(personal.hint);
      const order=row.quiet ? ["nickname","preference"] : ["story","reunion","preference","nickname","recall","emotion","nook","relationship"];
      for (const k of order) if (byKey[k] && hints.length<2 && !(k==="recall" && (byKey.story || byKey.preference))) hints.push(byKey[k]);
      if (byKey.style) hints.push(byKey.style);
    }
    row.picked=hints.map(h=>h.key);
    for (const h of hints) mark(scope,h.key,h.reason);
    if (hints.length) row.hint="【接话建议，只调语气】"+hints.map(h=>h.text).join(" ");
    if (row.opinion?.hint) row.hint=[row.hint,row.opinion.hint].filter(Boolean).join("\n");
    return row.hint;
  }

  function eligible(row) {
    if (!row || stopped || row.conflict || row.order?.mixed || row.order?.source?.conflict || row.order?.silentUntil>now()) return false;
    const c=allowed(row.a,row.sk,row.u,row.text);
    return !!c && c.revision===row.scope.revision;
  }
  async function sending(e,c) {
    const {sessionKey:sk,runId:run,accountId:a}=c;
    if (c.channelId!=="qqbot" || e.channel!=="qqbot" || e.sessionKey!==sk || e.runId!==run || ![a,sk,run].every(valid)) return;
    const row=runs.get(keyOf(a,sk,run));
    if (!row || row.id!==c.messageId || row.u!==c.senderId || row.delivered || row.sending) return;
    const b=e.payload;
    if (e.kind!=="final" || !plainFinal(b,row.id) ||
        /\bNO_REPLY\b|https?:|[【】]|@\S/i.test(b.text)) { row.delivered=true; return; }
    const cleaned=row.style ? b.text.replace(pleasantry,"").trim() : b.text;
    if (guarded(cleaned)) { row.delivered=true; return; }
    if (!eligible(row) || outputStarted.get(row.k)) return;
    row.sending=true;
    // The second turn must already have its own matching model input. Seeing a queued message is insufficient.
    if (row.wait) {
      if (!row.amendedBy) await delay(Math.min(row.scope.settings.interruptMs,Math.max(0,row.stamp+60000-now())));
      const next=row.amendedBy;
      if (next && next.id!==row.id && next.u===row.u && latest.get(row.lane)===next.k &&
          eligible(row) && eligible(next) && !row.delivered && !outputStarted.get(row.k) && next.run && !next.order?.uncertain) {
        row.delivered=true;
        return {cancel:true,reason:"qq-conversation-updated"};
      }
    }
    row.delivered=true;
    if (row.style && eligible(row) && !outputStarted.get(row.k)) {
      if (cleaned!==b.text && cleaned && /[。！!~～…]$/.test(cleaned)) {
        // A higher-priority hint can displace style at prompt time. Only consume
        // its cooldown here if this final response actually needs the cleanup.
        if (!row.picked?.includes("style")) {
          if (!ready(row.scope,"style")) return;
          mark(row.scope,"style","日常闲聊");
        }
        return {payload:{...b,text:cleaned}};
      }
    }
  }
  function sent(e,c) {
    if (stopped || c?.channelId!=="qqbot" || e.success!==true) return;
    const sk=e.sessionKey || c.sessionKey, a=c.accountId, run=e.runId || c.runId;
    if (![sk,a].every(valid) || c.sessionKey && e.sessionKey && c.sessionKey!==e.sessionKey) return;
    const lane=tuple(a,sk);
    if (!valid(run) || e.runId && c.runId && e.runId!==c.runId) return;
    const row=runs.get(keyOf(a,sk,run));
    if (!row || !eligible(row) || latest.get(lane)!==row.k) return;
    closed.delete(lane);
    row.delivered=true;
    const to=String(e.to||"").replace(/^qqbot:/i,"").toUpperCase();
    const expected=row.scope.group ? "GROUP:"+row.scope.group : "C2C:"+row.scope.user;
    if (row.opinion && !row.opinionHandled && to===expected && plain(e.content) && !e.media && !e.attachments &&
        (!e.channel || e.channel==="qqbot") && (!c.senderId || c.senderId===row.u)) {
      const live=safely(allowed,row.a,row.sk,row.u,row.text);
      if (live && live.revision===row.scope.revision) {
        row.opinionHandled=true;
        safely(opinions.delivered,row.opinion,live,{input:row.text,reply:e.content,key:row.k});
      }
    }
    if (to!==expected || !plain(e.content) || !(bye.test(e.content) || partingReply.test(e.content)) || !bye.test(row.text)) return;
    if (row.picked?.includes("closing")) closed.set(lane,{id:row.scope.id,at:now(),epoch:row.scope.epoch,revision:row.scope.revision,picked:true},120*MIN);
  }

  // After the connector's permission checks and its existing owner merge. Only a second explicit
  // private correction in this short window can take over the two original plain-text inputs.
  function privateIngress(ctx,account) {
    if (stopped || !valid(account)) return;
    const m=ctx.message, id=m?.messageId, u=m?.senderId;
    if (m?.kind!=="c2c" || !hex(u) || u.toUpperCase()!==owner.toUpperCase()) return;
    const lane=tuple(account,u), first=pending.get(lane);
    const release=()=>{ if(first) first.finish(false); };
    const text=m.content;
    if (!valid(id) || !plain(text) || m.raw?.id!==id || m.raw.author?.user_openid!==u ||
        m.raw.content!==text || (m.raw.message_type!=null && m.raw.message_type!==0) ||
        m.raw.msg_elements?.length || m.raw.attachments?.length || m.attachments?.length || m.refMsgIdx ||
        ctx.state?.__hsPcMerged || ctx.state?.mergedMessages || ctx.state?.quote || ctx.signal?.aborted ||
        !ctx.state || m.replyTarget?.scope!=="c2c" || !m.replyTarget?.targetId || m.replyTarget.targetId.toUpperCase()!==u.toUpperCase()) return release();
    const scope=allowed(account,MAIN,u,text);
    if (!scope || scope.merge) return release();
    if (first) {
      if (first.id!==id && first.scope.revision===scope.revision && !first.signal?.aborted &&
          first.until>=now() && amendment(text) && first.text.length+text.length<380) {
        m.content=first.text+"\n"+text;
        ctx.state.__hsPcMerged=2;
        first.finish(true);
        safely(mark,scope,"interrupt","主人紧接着改口，合并两句闲聊");
        return;
      }
      release();
      return;
    }
    if (pending.size>=16 || !casualPlan.test(text) || guarded(text) || bye.test(text) || !roll(scope,"interrupt")) return;
    return new Promise(resolve=>{
      const finish=merged=>{
        if (pending.get(lane)?.finish!==finish) return;
        clearTimeout(timer);pending.delete(lane);
        ctx.signal?.removeEventListener?.("abort",aborted);
        resolve(merged);
      };
      const aborted=()=>finish(false);
      const ms=scope.settings.interruptMs;
      const timer=setTimeout(aborted,ms);
      pending.set(lane,{signal:ctx.signal,scope,id,text,until:now()+ms,finish});
      ctx.signal?.addEventListener?.("abort",aborted,{once:true});
    });
  }
  function stop() {
    stopped=true;
    configCache.clear();
    for(const row of pending.values()) row.finish(false);
    for(const cache of [inbound,runs,latest,closed,single,lastChat,outputStarted]) cache.clear();
    safely(flush);
  }
  function choices(c) {
    const r=runs.get(keyOf(c?.accountId,c?.sessionKey,c?.runId));
    if (!r || r.u!==c?.senderId || r.conflict || r.order?.mixed || !r.hint || !r.picked) return {};
    return { labTone:r.picked.includes("relationship"), labLife:r.picked.includes("nook"),
      labQuiet:!!r.quiet || r.picked.includes("audience") || r.picked.includes("boundary") };
  }
  return { output:(a,sk,id)=>{if(!stopped && [a,sk,id].every(valid)) outputStarted.set(keyOf(a,sk,id),true);},
    choices,
    dispatch:(...args)=>safely(dispatch,...args), prompt:(...args)=>safely(prompt,...args),
    sent:(...args)=>safely(sent,...args), sending:(...args)=>sending(...args).catch(()=>undefined),
    attest:(...args)=>safely(attest,...args), privateIngress:(...args)=>safely(privateIngress,...args),stop,flush };
}

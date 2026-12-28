// Read-only, deterministic projection. Nothing here samples, mutates the input, or sends a turn.
import * as lex from "./persona-rehearsal-language.js?v=2026.12.28.1";

export const behaviorNames = {
  recall:"突然想起来", preference:"记住口味", story:"等你报喜", reunion:"久别重逢",
  interrupt:"接住改口", selective:"少插话", style:"少点客服腔", closing:"自然收尾",
  nickname:"专属称呼", relationship:"因人而异", listen:"先听我说", boundary:"玩笑刹车",
  rps:"猜拳记分", audience:"围观接梗", nook:"小窝联动", emotion:"情绪余波",
};
const legacy = {recall:"followup",story:"followup",relationship:"favourTone",nook:"lifeDay",emotion:"mood"};
const legacyTitle = { followup:"追问近况", favourTone:"熟悉程度", lifeDay:"生活状态", mood:"察觉情绪" };
const isKey = value => /^group:[a-f0-9]{32}$/.test(value);
const hex = value => /^[A-F0-9]{32}$/i.test(value);
const own = (obj,k) => obj && Object.hasOwn(obj,k);
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const bool = v => typeof v==="boolean";
const int = (n,lo=0,hi=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n>=lo && n<=hi;
const hourLabel = hour => String(hour).padStart(2,"0")+":00";
const pct = value => Number((value*100).toFixed(4))+"%";
const warning = (title,note) => ({tone:"maybe",title,note});
const stop = (title,note) => ({tone:"stop",title,note});
const pass = (title,note) => ({tone:"pass",title,note});
const info = (title,note) => ({tone:"info",title,note});
const idle = (title,note) => ({tone:"idle",title,note});
const missing = (name="条件") => warning(name+"未确认");
const toggle = (flag,label) => flag===true ? pass(label+"已开") : flag===false ? stop(label+"已关") : missing(label);
const required = rows => rows.find(x=>x?.tone==="stop") || rows.find(x=>x?.tone==="maybe");

// Same merge boundary as hlMerge. Top-level flags replace, section fields patch,
// opt-out and group entries replace IN FULL (including removal of unchecked flags).
function patchHuman(current,patch,known=current) {
  const out={...current};
  for(const [k,part] of Object.entries(patch || {})) {
    if(k==="optOut"||k==="perGroup"){
      out[k]={...current?.[k]};
      for(const [id,value] of Object.entries(part)){
        const key=k==="optOut" ? id.toUpperCase() : id;
        if(k==="optOut" ? !hex(key) : !isKey(key))continue;
        if(value===null)delete out[k][key];
        else out[k][key]=value;
      }
    }else if(k==="enabled"||k==="optOutPhrase")out[k]=part;
    else if(own(known,k) && part && typeof part==="object")out[k]={...current[k],...part};
  }
  return out;
}

export function comparison({human,lab,runtime,scenes,fun},editors=[]) {
  const saved={
    h:human?.params, raw:human?.stored, consumers:human?.consumers, lab:lab?.settings,
    status:lab?.status, runtime, scenes, fun:fun?.params
  };
  const draft={...saved}, notices=new Set(), sections=new Set();
  const groups=new Map(), people=new Set();
  const add=(raw,name)=>{
    if(typeof raw!=="string")return;
    const key=(hex(raw)?"group:"+raw:raw).toLowerCase();
    if(!isKey(key))return;
    if(!groups.has(key) || name)groups.set(key,String(name || "群聊 · "+key.slice(-6)).slice(0,70));
  };
  if(!saved.h)notices.add("未读到已保存的拟人化设置。");
  if(!saved.lab)notices.add("实验室设置未读到，行为范围待确认。");
  if(!runtime)notices.add("运行状态未读到，无法核实执行入口和退出情况。");
  if(bool(lab?.status?.humanlike) && bool(saved.h?.enabled) && lab.status.humanlike!==saved.h.enabled)
    notices.add("两份设置的拟人化开关不一致。以下以拟人化编辑页为准，请重新核对已保存设置。");
  if(!saved.fun || !saved.raw)notices.add("完整口令和关键词未读到，部分判定待确认。");
  for(const edit of editors){
    if(!edit)continue;
    const {before,patch,invalid,stale,name}=edit;
    for(const g of edit.groups || [])add(g.k,g.name);
    if(invalid)notices.add(name+"有未通过校验的输入。草稿列仅包含已接受的有效值。");
    if(edit.busy)notices.add(name+"正在保存，完成后请重新打开试聊。");
    if(edit.lab){
      if(!same(edit.lab,before) || invalid){
        draft.lab=edit.lab;
        sections.add(name);
        if(stale || (lab && (lab.revision!==edit.revision || !same(before,lab.settings))))
          notices.add("实验室的保存版本已变化，右栏保留当前完整草稿。保存前请先同步。");
      }
      continue;
    }
    if(!patch || !Object.keys(patch).length)continue;
    sections.add(name);
    if(stale || (saved.h && Object.keys(patch).some(k=>!same(saved.h[k],before?.[k]))))
      notices.add(name+"的保存基线可能已变化。按页内修改预演，保存前请核对。");
    if(!draft.h)notices.add("拟人化草稿以本页上次载入的设置为底。");
    draft.h=patchHuman(draft.h || before,patch);
    if(draft.raw)draft.raw=patchHuman(draft.raw,patch,draft.h);
    if(patch.optOut)draft.exitsChanged=true;
  }
  for(const cfg of [saved,draft]){
    for(const key of Object.keys(cfg.h?.perGroup || {}))add(key);
    for(const id of cfg.lab?.groups || [])add(id);
    for(const user of Object.keys(cfg.h?.optOut || {}))if(hex(user))people.add(user.toUpperCase());
  }
  for(const g of runtime?.heartbeat?.groups || [])add(g.key,g.name);
  for(const g of lab?.groups || [])add(g.id,g.name);
  for(const g of scenes?.available || [])add(g.key,g.name);
  return {saved,draft,notices:[...notices],sections:[...sections],groups,people:[...people]};
}

export function defaultCase(){
  return {scope:"private",mode:"text",text:"今天真累，我只想吐槽。",time:"14:00",day:0,
    silence:45,count:0,ignored:0,sincePick:null,sinceCheck:null,
    target:"ordinary",actor:"unknown",prior:"none",cooldown:null,tech:false,paused:false,
    never:false,consoleRecent:false,typing:false};
}

const dayMs=86400000, utc8=28800000;
function simulatedTime(now,s) {
  if(!int(now,1,8e15) || !int(s.day,0,1) || typeof s.time!=="string" ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s.time))return null;
  const [hh,mm]=s.time.split(":").map(Number);
  return (Math.floor((now+utc8)/dayMs)+s.day)*dayMs-utc8+(hh*60+mm)*60000;
}
export function groupScene(scenes,s){
  if(!scenes || !int(scenes.now,1,8e15) || scenes.version!==1 || scenes.ok===false ||
     !scenes.groups || Array.isArray(scenes.groups) || typeof scenes.groups!=="object" || !Array.isArray(scenes.available))
    return missing("群预设");
  // The API restricts available to current QQ groups supported by this gate.
  // A historical or draft-only group cannot silently inherit an unverified preset.
  if(scenes.available.filter(row=>row?.key===s.scope).length!==1)
    return warning("本群预设未确认","当前支持名单中没有可核对的群记录");
  const entry=own(scenes.groups,s.scope)?scenes.groups[s.scope]:{mode:"normal",night:false,quietUntil:0};
  if(!entry||!["normal","friends","mention"].includes(entry.mode)||!bool(entry.night)||!int(entry.quietUntil,0,8e15))
    return missing("群预设");
  const at=simulatedTime(scenes.now,s);
  if(at===null)return missing("模拟时间");
  const hh=Number(s.time.slice(0,2));
  const night=entry.night && lex.inHours(hh,23,8);
  const temporary=entry.quietUntil>at;
  const stamp=new Date(entry.quietUntil+utc8);
  if(temporary&&!Number.isFinite(stamp.valueOf()))return missing("临时安静期限");
  const until=temporary ? stamp.toISOString().slice(5,16).replace("T"," ") : "";
  const mention=night || temporary || entry.mode==="mention";
  const title=mention?"仅点名":entry.mode==="friends"?"熟人群":"沿用常规规则";
  const notes=[];
  if(temporary)notes.push("临时安静至 "+until);
  else if(entry.quietUntil>0)notes.push("临时安静已到期");
  if(night)notes.push("夜间安静 23–08 时");
  else if(entry.night)notes.push("夜间安静时段外");
  if(entry.mode==="mention")notes.push("常设仅点名");
  if(entry.mode==="friends" && !mention)notes.push("只在可回复时适当接梗");
  const confirmed=scenes.ready===true && (!own(scenes,"applied") || scenes.applied===true);
  if(!confirmed)notes.push(scenes.ready!==true?"支持范围或执行状态未确认":"网关尚未确认这份设置");
  return {...(confirmed?info:warning)(title,notes.join(" · ")),mention,mode:entry.mode};
}

function humanExit(cfg,s,dm){
  const pc=cfg.runtime?.c2c;
  if(dm){
    if(pc?.ownerConfigured===false || cfg.exitsChanged)return {unknown:true,labUnknown:true};
    return {
      full:pc?.optedOut===true, proactive:pc?.proactive?.optedOut===true,
      unknown:pc?.proactive?.exitKnown!==true || !bool(pc?.optedOut) || !bool(pc?.proactive?.optedOut),
      lab:cfg.status?.privateOptOut===true, labUnknown:!bool(cfg.status?.privateOptOut),
    };
  }
  const id=hex(s.actor)?s.actor.toUpperCase():"";
  const entries=(map)=>id?[map?.[id],map?.[id.toLowerCase()]].filter(Array.isArray).flat():[];
  const exits=entries(cfg.h?.optOut);
  return {
    full:s.actor==="all" || exits.includes("all"),
    proactive:s.actor==="proactive" || exits.includes("proactive"),
    lab:s.actor==="lab" || entries(cfg.fun?.optOut).includes("all"),
    bot:!!id && cfg.fun?.jealousy?.otherBots?.some(b=>b.id?.toUpperCase()===id),
    excluded:id ? cfg.h?.optOut?.[id] : undefined,
    unknown:["unknown","owner"].includes(s.actor)||!!id, labUnknown:["unknown","owner"].includes(s.actor)||!!id,
  };
}

function heartbeatEvidence(cfg,s,dm) {
  const hb=cfg.runtime?.heartbeat;
  if(dm)return cfg.runtime?.c2c?.ownerConfigured===false ? undefined : hb?.private;
  if(!isKey(s.scope) || !Array.isArray(hb?.groups))return;
  // The aggregate only covers active groups. It cannot answer for an absent or ambiguous group.
  const matches=hb.groups.filter(item=>item?.key===s.scope);
  return matches.length===1?matches[0]:undefined;
}
function heartbeat(entry,dm) {
  if(!dm && entry?.inScope===false)return idle("本群不在心跳授权范围");
  if(!dm && entry?.inScope!==true)return missing("本群心跳授权");
  const outcome=entry?.fresh===false ? null : entry?.available;
  return outcome===false ? stop("心跳执行入口不可用","规则满足也不能据此发起回合") :
    outcome===true ? pass("心跳执行入口可用","仍需等待实际检查") : missing("心跳执行入口");
}

function technical(cfg,s,dm,text) {
  const h=cfg.h,t=h?.techMode;
  if(!bool(t?.enabled))return missing("技术模式");
  if(!t.enabled)return info("技术模式已关");
  const owner=dm || s.actor==="owner", command=lex.norm(text);
  const off=owner && command && command===lex.norm(t.ownerPhraseOff);
  const on=owner && command && command===lex.norm(t.ownerPhraseOn);
  const hit=on || lex.hit(text,t.keywords) || lex.CODEISH.test(text);
  const sticky=t.stickyMin>0 && s.tech;
  if(off)return info("切回聊天模式");
  if(hit || sticky)return stop(hit?"命中技术模式":"技术模式仍在保持期",t.stickyMin?`保持 ${t.stickyMin} 分钟`:"仅本轮");
  return info("未命中技术模式",t.stickyMin?`保持 ${t.stickyMin} 分钟`:"仅本轮");
}

function waitFor(elapsed,threshold,done,scope){
  if(!int(threshold))return missing(scope);
  if(elapsed===null)return info("假设已到时间",`至少 ${threshold} 分钟`);
  if(!int(elapsed))return missing(scope);
  return elapsed<threshold ? stop(`还差 ${threshold-elapsed} 分钟`,`${scope}需满 ${threshold} 分钟`) :
    pass(done,`${elapsed} / ${threshold} 分钟`);
}


function proactive(ctx) {
  const {cfg,s,dm,rows,control,scene,tech,exit,direct,typing}=ctx;
  const h=cfg.h, pc=cfg.runtime?.c2c, q=dm?h?.c2cProactive:h?.proactive;
  const p=dm ? !bool(q?.enabled)?null:q.enabled?"heartbeat":"off" : q?.mode;
  const clock=p==="heartbeat",passive=p==="passive";
  const mode=clock ? pass("定时心跳") : passive ? pass("被动接话") :
    p==="off" ? stop("主动搭话已关") : missing("搭话方式");
  const gate=[rows.master,rows.scope,mode];
  const check=(k,v)=>{rows[k]=v;gate.push(v);};
  rows.mode=mode;
  const evidence=heartbeatEvidence(cfg,s,dm);
  if(clock && (dm || evidence?.inScope===true) && evidence?.retryHold===true && s.day===0)
    check("retryHold",stop("此前送达未确认","今天暂停自动搭话，未扣成功额度"));
  if(!dm){
    if(clock && evidence?.inScope===false)check("sceneGate",stop("本群不在当前授权范围","网关不为这个群执行主动心跳"));
    else if(scene.mention)check("sceneGate",stop("仅点名时不主动","主动早安和潜水贴图也暂停"));
    else if(scene.tone==="maybe")check("sceneGate",missing("群预设执行"));
    if(control?.proactive===false)check("groupGate",stop("本群单独关闭搭话"));
    else rows.groupGate=info(control?.proactive===true?"本群开关已开，仍看总开关":"跟随全局");
  }
  if(dm){
    if(pc?.installed===false)check("pc",stop("私聊模块未安装"));
    else if(pc?.installed!==true || pc?.loadFailed)check("pc",missing("私聊模块运行情况"));
    const circuit=pc?.proactive?.circuit;
    if(circuit?.open===true){
      const now=cfg.runtime?.heartbeat?.now, at=simulatedTime(now,s);
      if(at===null || !int(circuit.untilMs,1,8e15) || circuit.untilMs<=now)
        check("circuit",missing("发送暂停期限"));
      else if(at>=circuit.untilMs)rows.circuit=info("模拟时已过本次暂停期限","按当前记录推算");
      else if(at<now)check("circuit",missing("模拟时的发送暂停状态"));
      else check("circuit",stop("多次发送失败，模拟时仍暂停","以网关实际恢复为准"));
    }else if(circuit?.open!==false)check("circuit",missing("发送暂停状态"));
    if(s.consoleRecent)check("console",stop("一小时内用过控制台"));
    if(typing)check("typing",stop("私聊仍在连发"));
  }
  if(dm||passive){
    check("exitPro",exit.full?stop("已退出拟人化"):exit.proactive?stop("已单独退出搭话"):
      exit.bot ? stop("其他机器人不作发言者") :
      exit.unknown ? missing("发言者退出状态") : info(dm?"未见退出搭话":"假设未退出搭话"));
  }else rows.exitPro=info("按群检查，不指定个人");
  if(s.paused&&!dm)check("pause",stop("本群仍在暂停期"));
  if((!dm || h?.c2c?.respectTechMode!==false) &&
      (tech.tone==="stop" || tech.tone==="maybe") && (s.mode==="idle" || passive))
    gate.push(tech);
  const inputGuard=passive && s.mode==="text";
  if(inputGuard && (direct || s.actor==="owner"))check("address",stop("已直接招呼星野","不走被动搭话"));
  if(inputGuard && lex.SELF_HARM.test(s.text))check("safety",stop("优先认真回应"));
  if(inputGuard && lex.norm(s.text)===lex.norm(h?.optOutPhrase || "别拟人"))
    check("command",stop("本句是退出口令"));
  if(inputGuard && s.paused===false && ctx.kill)check("command",stop("本句是暂停口令"));
  if(clock){
    check("heartbeat",heartbeat(evidence,dm));
    check("check",waitFor(s.sinceCheck,dm?q.checkEveryMin:q.heartbeatIntervalMin,"检查间隔已到","检查间隔"));
  }else if(passive)rows.check=info("有人开口才检查");
  if(clock && s.mode!=="idle")check("event",stop("本句不触发心跳","切到「持续冷场」查看定时检查"));
  if(passive && s.mode==="idle")check("event",stop("还要等群友开口","没有新消息就不接话"));
  if(!q)return {headline:mode,clock,prob:null};
  if(s.never)check("seen",stop(dm?"没有主人私聊记录":"没有上一条群消息","无法认定冷场"));
  check("silence",waitFor(s.silence,q.quietThresholdMin,"满足冷场条件","冷场"));
  const {quietHoursStart:a,quietHoursEnd:b}=q;
  const hours=hourLabel(a)+"–"+hourLabel(b);
  check("quiet",!int(a,0,23)||!int(b,0,23)||a===b ? warning("免打扰时段待核对",a===b?"开始与结束不能相同":"") :
    lex.inHours(Number(s.time.slice(0,2)),a,b) ? stop("正值免打扰",hours) : pass("不在免打扰时段",hours));
  check("interval",waitFor(s.sincePick,q.minIntervalMin,"间隔已到","两次搭话间隔"));
  const cap=dm?q.dailyCap:q.perGroupDailyCap;
  const counts=`已用 ${s.count} / ${cap} 次`;
  check("cap",!int(cap)?missing("每日上限"):cap===0?stop("每日上限为 0"):s.count>=cap?stop("今日次数已用完",counts):
    pass(`还可用 ${cap-s.count} 次`,counts));
  let prob=null;
  if(dm){
    const limit=q.pauseAfterUnanswered;
    check("ignored",!int(limit,1)?missing("连续未回复限制"):
      s.ignored>=limit ? stop("连续未回，暂停",`上限 ${limit} 次`) :
      pass("未达暂停条件",`连续 ${limit} 次没回就暂停`));
    rows.probability=info("私聊无群聊概率门槛");
  }else{
    const n=q.backoffAfterIgnored;
    const base=q.triggerProbability;
    if(!int(n) || !Number.isFinite(base) || base<0 || base>1)check("probability",missing("触发概率"));
    else {
      const reduced=n>0 && s.ignored>=n;
      prob=base/(reduced?2:1);
      const why=reduced?`${pct(base)} 减半 · 连续 ${n} 次未理`:
        n>0?`连续 ${n} 次未理后减半`:"无减半规则";
      check("probability",prob===0?stop("触发概率为 0%",why):info(pct(prob),why));
    }
  }
  rows.reason=bool(q.requireReason)?info(q.requireReason?"没有具体理由就保持安静":"不强制要求理由","模型仍可选择沉默"):missing("理由要求");
  const issue=required(gate);
  return {headline:issue || info(dm?"达到私聊检查条件":"达到已知条件",dm?"仍需通过运行时检查":`再按 ${pct(prob)} 判断`),clock,prob};
}

function language(ctx) {
  const {s,dm,cfg}=ctx;
  const text=s.text, who=ctx.who, other=who==="other", directed=who==="self";
  const target=dm?"self":s.target;
  const addressed=directed||s.actor==="owner";
  const lab=cfg.lab, prior=s.prior;
  const guard=lex.classifyTurn(text);
  const protectedText=guard.task||guard.question||guard.sensitive;
  const ventOnly=directed && lex.ventOnly(text);
  const words=text.trim().replace(/[，]/g,",").replace(/[！]/g,"!").replace(/[。!.~～… ]+$/u,"").replace(/^(?:@?星野|小星野)[,、:： ]*/u,"");
  const boundary=lex.oneLine(text).replace(/^@?小?星野[,，:：、\s]*/u,"").replace(/^今天[,，\s]*/,"");
  const requested=!other && lex.stop.test(boundary);
  const resumed=directed && lex.restart.test(boundary);
  const self=directed&&!other, merge=cfg.h?.c2c?.enabled && cfg.h?.c2cMerge?.enabled;
  const closing=lex.bye.test(text), ack=lex.ack.test(text);
  const game=!other && lex.parseRps(text,dm?"private":"group",target==="self",prior==="rps");
  const correction=lex.amendment(text);
  const regular=lex.casualPlan.test(text)&&!closing;
  const nickname=self && lex.grant.exec(words);
  const socialOff=lex.revoke.test(words)||lex.forgetTaste.test(words)||lex.lastWords.test(words);
  const taste=self && lex.tastes.find(t=>t.rules.some(r=>r.test(words)));
  const topic=lex.TOPICS.find(t=>t[2].test(lex.oneLine(text)));
  const story=lex.topics.find(t=>t[2].test(words));
  const bystander=/(?:他|她|朋友|同学|同事|家人|别人|转发|据说|新闻|听说|代发|替人)/.test(words);
  const noAdvice=self && lex.vent.test(words) && !/[?？]/.test(words);
  const end=lex.lastWords.test(words) || (lex.advice.test(words)&&!lex.vent.test(words));
  const on=k=>lab?.features?.[k]?.enabled && lab.features[k].probability>0;
  const listening=on("listen") && !end && (noAdvice||prior==="listen");
  const bound=on("boundary") && (requested || prior==="boundary"&&!resumed);
  const voiceMuted=listening||bound;
  const protectedWhy=guard.sensitive?"敏感内容":guard.question?"直接提问":"任务、指令或更正";
  const topicChanged=lex.SELF_HARM.test(text);
  const skip=idle("本句不适用");
  const needs=reason=>warning("还需上下文",reason);
  const maybe=reason=>pass("可参与判断",reason);
  const pending=reason=>info("只提供线索",reason);
  const isAfterClosing=ack&&prior==="closing"&&(dm || (!addressed && target==="ordinary"));
  const selective=!dm&&!addressed&&(ack||lex.selective.test(text));
  const first=on("listen") && listening ? "listen" : on("boundary") && (requested||resumed&&prior==="boundary")?"boundary":
    isAfterClosing && lab?.closingMinutes>=5?"closing":selective&&on("selective")?"selective":closing&&on("closing")?"closing":null;
  const firstCertain=first && lab?.features[first]?.probability===100 && (lab.features[first].cooldownMin===0 || s.cooldown!==null && s.cooldown>=lab.features[first].cooldownMin);
  function consider(key){
    if(key==="rps"){
      if(game)return maybe(game.action==="clear"?"仅识别清空指令，不清除战绩":game.action==="show"?"查看战绩指令":"三局两胜，续局限 3 分钟");
      if(!other && /^我出[ 　]*(石头|剪刀|布)[。!！~～]*$/.test(text))return needs("需要 3 分钟内已开始的一局");
      return skip;
    }
    if(other) {
      if(protectedText)return idle(protectedWhy+"，不旁观");
      if(key==="audience")return maybe("群友在和别人接话，不替人作答");
      if(key==="selective"&&!addressed)return on("audience")&&lab.features.audience.probability===100&&lab.features.audience.cooldownMin===0 ?
        idle("围观接梗优先") : maybe("围观接梗未选中时才判断");
      return idle("这句说给其他群友");
    }
    if(key==="interrupt"){
      if(dm&&merge)return idle("私聊已用连发合并");
      if(!dm && (target!=="ordinary" || s.actor==="owner"))return idle("群聊只等普通消息");
      if(correction)return prior==="interrupt"?maybe("同人紧接改口，仍需匹配原回合"):needs("上句须是同一人刚发的闲聊");
      if(!protectedText && regular && (dm || !voiceMuted && !addressed))
        return maybe("闲聊计划，等待同一人补充");
      return skip;
    }
    if(key==="boundary"){
      if(requested)return maybe("明确要求停止调侃，优先尊重");
      if(resumed)return prior==="boundary"?maybe("本人明确恢复玩笑"):needs("需此前已要求停玩笑");
      if(!protectedText && bound)return maybe("之前说过别开玩笑");
    }
    if(key==="nickname"&&lex.revoke.test(words))return pending("识别撤销称呼，不写入");
    if(key==="preference"&&lex.forgetTaste.test(words))return pending("识别撤销口味，不写入");
    if(protectedText&&!ventOnly || topicChanged)return idle(protectedWhy+"，暂停闲聊提示");
    if(key==="listen")return listening ? maybe("先听倾诉，最长 15 分钟") : skip;
    if(first && key!==first && firstCertain) {
      if(key==="style")return info("仅可能清理结尾客套话",behaviorNames[first]+"优先");
      return idle(behaviorNames[first]+"优先");
    }
    if(key==="closing"){
      if(isAfterClosing)return lab.closingMinutes>=5 ? maybe("道别送达后 5 分钟内的应声") : idle("已超过设定的收尾窗口");
      if(closing)return maybe("这句是道别，不再追问");
      if(ack&&(dm||!addressed))return needs("要有已送达且可核对的道别");
      return skip;
    }
    if(key==="selective")return selective ? maybe("群友间的短应答或闲聊") : idle(addressed?"点名或主人优先":"没有少插话线索");
    if(key==="audience")return idle("要明确是在和别人接话");
    if(key==="style")return maybe("日常闲聊，省去客套话");
    if(voiceMuted && !["nickname","preference"].includes(key))return idle("先尊重倾诉或玩笑边界");
    switch(key){
      case "relationship": return maybe("按相处方式调整语气，不改变权限");
      case "nook": return prior==="nook"?maybe("同日刚在小窝摸过头"):needs("同日两小时内的小窝状态");
      case "recall":
        if(!topic)return skip;
        if(prior==="recall"&&topic[0]==="travel")return maybe("同一话题，上次聊出游是两小时前");
        return needs("20 分钟到 14 天内也提过"+topic[1]);
      case "emotion":
        if(/抱歉|对不起|开玩笑的|逗你的|和好|没关系了|不累了|好了没事|我没事/.test(text))return idle("情绪余波结束");
        if(/(?:我|今天|最近|真的|太|好|很|有点).{0,5}(?:累|疲惫|没精神|烦躁|心烦)|忙了一天/.test(text) ||
           directed&&/^(?:@?(?:星野|小星野)[,，! ]*)?(?:你|星野)(?:也|还|可|真的|真|好|太|有点|有够|是|这么|个)*(?:厉害|棒|聪明|可爱|贴心|靠谱|机灵|能干|有才|会说话)|^夸夸你/.test(text))
          return pending("本句是情绪线索，后续闲聊才考虑");
        if(prior==="emotion")return lab.emotionMinutes>10?maybe("10 分钟前收到夸奖"):idle("情绪窗口已过");
        return needs("之前有仍在有效期内的情绪");
      case "nickname":
        if(!self)return idle("要由本人对星野说");
        if(nickname)return lex.safeName(nickname[1])?maybe("本人指定了可接受的称呼"):idle("称呼未通过安全校验");
        if(socialOff||listening)return skip;
        return prior==="nickname"?maybe("本人此前指定过称呼"):needs("本人在 30 天内指定过称呼");
      case "preference":
        if(!self||nickname||socialOff||listening)return skip;
        if(taste)return pending("本句明确口味，再聊到时才考虑");
        if(!/咖啡|奶茶/.test(words)||/别人|朋友|他|她|同学|同事|家人|给人|帮人|不再|不喝|不想|不喜欢|不爱|改口味|换口味|口味变|改喝|改成|别记/.test(words))return skip;
        return prior==="preference"&&words.includes("奶茶")?maybe("本人提过奶茶偏好"):needs("30 天内明确说过对应口味");
      case "story":
        if(!story||bystander || nickname || socialOff || listening)return skip;
        if(lex.progress.test(words))return prior==="story"&&story[0]==="match"?maybe("本人报告了昨天提过的比赛进展"):needs("10 分钟到 14 天内本人提过这个计划");
        if(lex.plan.test(words) && !/不打算|不想|没有|取消|不去|算了|不准备|没打算|不会去/.test(words))return pending("先提到计划，等本人报进展");
        return skip;
      case "reunion":
        if(socialOff||nickname||listening||/^(?:嗯+|好[的呀]?|哦+|收到|行|ok|哈+|[^\p{L}]+)$/iu.test(words))return skip;
        return prior==="reunion"?maybe("熟人隔了 7 天又来聊天"):needs("至少 2 天 3 次互动，隔 7–30 天回来");
      default: return skip;
    }
  }
  const context=protectedText&&!ventOnly?protectedWhy:other?"对其他群友说":directed?"对星野说":"群里闲聊";
  return {consider,context,game,first,voiceMuted,other,requested,isAfterClosing};
}


function laboratory(ctx) {
  const {cfg,s,dm,rows,scene,control,direct,exit,tech,kill}=ctx;
  const {h,lab,status,raw}=cfg;
  const text=s.text, signals=language(ctx), limits=[rows.master,rows.gate];
  const check=(key,value)=>{rows[key]=value;limits.push(value);};
  if(!dm){
    limits.push(rows.scope);
    if(scene.mention&&!direct)check("replyGate",stop("仅点名，普通消息不接","本句不启动新模型回合，也不写入本轮记忆。已接任务继续。"));
    if(scene.tone==="maybe")limits.push(scene);
    if(s.paused||kill)check("pause",stop(kill?"识别为本群暂停口令":"本群仍在暂停期"));
    check("labScope",!Array.isArray(lab?.groups) ? missing("选群范围") :
      lab.groups.some(id=>String(id).toLowerCase()===s.scope.slice(6)) ? pass("实验室已选本群") : stop("实验室未选本群"));
  }else{
    const access=h?.applyToPrivate?.enabled===true || h?.c2c?.enabled===true;
    check("labScope",lab?.private===false ? stop("未选主人私聊") :
      lab?.private!==true || !h ? missing("私聊范围") :
      control?.enabled===false||status?.privateBlocked===true ? stop("私聊被单独关闭") :
      !access ? stop("未允许私聊实验","开启私聊陪伴或允许实验室使用私聊") :
      pass("实验室已选私聊",h.c2c?.enabled?"通过私聊陪伴":"通过常驻规则授权"));
  }
  check("lab",toggle(lab?.enabled,"实验室"));
  check("plugin",status?.installed===false ? stop("未检测到实验室插件") : status?.installed===true ? info("已检测到实验室插件") : missing("实验室插件"));
  check("personal",exit.full?stop("已退出拟人化"):exit.lab?stop("已退出实验室或全部学习"):
    exit.bot?stop("发言者为其他机器人"):exit.labUnknown?missing("个人退出状态"):info(dm?"未见私聊退出记录":"按未退出预演"));
  if(tech.tone==="stop"||tech.tone==="maybe")limits.push(tech);
  const command=[h?.optOutPhrase||"别拟人", cfg.fun?.optOutAllPhrase||"别整我", cfg.fun?.killPhrase||"星野正经点",
    h?.techMode?.ownerPhraseOn||"技术模式", h?.techMode?.ownerPhraseOff||"聊天模式"].some(str=>lex.norm(str)===lex.norm(text));
  const sensitive=lex.hit(text,(raw||h)?.sensitive?.topics);
  const plain=text.length>0 && text===text.trim()&&text.length<=240 && !/[\x00-\x1f<>[\]{}]/.test(text);
  const textStatus=!plain ? stop("仅支持单条纯文字","需 1–240 字，不能有换行、首尾空格或结构标记") :
    !dm && s.target==="quote"?stop("引用回复不进入实验室","群聊点名规则仍可识别回复星野"):
    command?stop("本句是控制口令"):sensitive?stop("命中敏感话题"):info(signals.context);
  check("input",textStatus);
  if(!cfg.fun || !cfg.raw)limits.push(missing("完整口令和关键词"));
  const flag=required(limits),isAcknowledgement=signals.isAfterClosing;
  const candidates=[],traces=[];
  const featureRows={};
  const labKeys=Object.keys(behaviorNames);
  const c=lab?.features || {};
  const featureBlocked=key=>{
    const mapped=legacy[key];
    if(!mapped)return;
    if(control?.[mapped]===false)return stop((dm?"私聊":"本群")+"关闭了"+legacyTitle[mapped]);
    if(exit.excluded?.includes(mapped) || (dm && status?.privateBlockedFeatures?.includes(key)))
      return stop("已单独退出"+legacyTitle[mapped]);
  };
  // The runtime admits the lab only if some eligible feature has positive probability.
  // RPS score resets can skip the draw once that outer guard has passed.
  const inside=labKeys.some(k=>c[k]?.enabled && c[k].probability>0 &&
    !(dm?["selective","audience"].includes(k):k==="nook") && !featureBlocked(k));
  let forcedGame=false;
  function behavior(key){
    const f=c[key], parsed=key==="rps"&&signals.game;
    const gameAction=parsed && (parsed.action==="show" || parsed.action==="clear" || s.prior==="rps");
    const clear=parsed && parsed.action==="clear";
    if(dm && ["selective","audience"].includes(key))return idle("只适用于群聊");
    if(!dm && key==="nook")return idle("只适用于主人私聊");
    if(!bool(f?.enabled))return missing("行为配置");
    if(!f.enabled)return idle("这项已关");
    if(!int(f.probability,0,100)||!int(f.cooldownMin,0,1440))return missing("概率或冷却");
    if(f.probability===0 && !(clear&&inside))return stop("触发概率为 0%");
    const block=featureBlocked(key);
    if(block)return block;
    if(flag?.tone==="stop")return idle("受前置条件限制",flag.title);
    if(forcedGame)return idle("猜拳指令先处理");
    const signal=signals.consider(key);
    if(signal.tone==="pass"){
      if(!gameAction && !(key==="closing"&&isAcknowledgement) && f.cooldownMin>0 && s.cooldown!==null && s.cooldown<f.cooldownMin)
        return stop(`还需冷却 ${f.cooldownMin-s.cooldown} 分钟`,signal.note);
      if(key==="rps"&&(gameAction||f.probability===100&&(f.cooldownMin===0||s.cooldown!==null)))forcedGame=true;
      candidates.push(key);
      if(gameAction)return info("明确的猜拳指令",signal.note);
      if(f.cooldownMin>0 && s.cooldown===null && !(key==="closing"&&isAcknowledgement))return warning("冷却状态待确认",signal.note);
    }
    if(signal.tone==="info")traces.push(key);
    return signal;
  }
  const firstThenRest=["rps",...labKeys.filter(k=>k!=="rps")];
  for(const key of firstThenRest){
    const f=c[key],result=behavior(key);
    const extra=key==="emotion"&&int(lab?.emotionMinutes)?`余波 ${lab.emotionMinutes} 分`:
      key==="interrupt"&&int(lab?.interruptMs)?`等待 ${lab.interruptMs} 毫秒`:
      key==="closing"&&int(lab?.closingMinutes)?`窗口 ${lab.closingMinutes} 分`:"";
    const rate=int(f?.probability,0,100)&&int(f?.cooldownMin,0,1440) ?
      `${f.probability}% · ${f.cooldownMin?"冷却 "+f.cooldownMin+" 分":"不冷却"}` : "";
    featureRows[key]={...result,params:[rate,extra].filter(Boolean).join(" · ")};
  }
  const headline=flag?.tone==="stop"?flag:!lab?missing("实验室配置"):!inside?stop("没有可用行为"):
    candidates.length ? (flag ? warning : info)(`${candidates.length} 项符合语境`,
      flag ? flag.title : "还需考虑优先级、概率和冷却") :
    traces.length?info("有后续线索，未试写记忆"):flag||info("没有明确匹配的行为","部分行为需要特定上文");
  return {featureRows,candidates,traces,headline,signals};
}

function morningTrial({cfg,s,rows,scene,control,exit,tech,direct,kill}){
  const m=cfg.h?.morning,text=s.mode==="text";
  if(!bool(m?.enabled))return missing("早安开关");
  if(!m.enabled)return idle("未开启");
  if(control?.morning===false)return stop("本群单独关闭早安");
  if(s.paused||kill)return stop("本群已暂停");
  if(scene.mention&&(!text||!direct))return stop("仅点名时不抢早安");
  if(text&&(exit.full||exit.excluded?.includes("morning")||exit.bot))return stop("不对该发言者触发");
  if(m.perGroupDailyCap===0)return stop("每群上限为 0");
  if(![m.windowStartHour,m.windowEndHour,m.heartbeatHour].every(h=>int(h,0,24)))return missing("早安时段");
  const hour=Number(s.time.split(":")[0]),from=text?m.windowStartHour:Math.max(m.windowStartHour,m.heartbeatHour);
  const window=hourLabel(from)+" 至 "+hourLabel(m.windowEndHour)+" 前";
  if(!text && m.mode!=="heartbeat")return idle("仅在有人道早时接话");
  if(from>=m.windowEndHour)return stop("没有有效早安时段","请调整最早道早时间或时段");
  if(hour<from || hour>=m.windowEndHour)return stop("不在早安时段",window);
  if(text&&!lex.isMorningGreeting(s.text,m.greetingKeywords))return idle("本句未识别为早安");
  const block=required([rows.master,rows.scope,rows.gate,tech,scene]);
  if(block)return block;
  const habit=m.habitMinDays>0?`最近 ${m.habitWindowDays} 天至少 ${m.habitMinDays} 天有早安。`:"";
  return warning(text?"符合早安用语和时段":"已到可主动道早的时段",window+"。"+habit+"仍需确认当天首句和群限额。");
}

function regular(ctx,labResult) {
  const {cfg,s,dm,rows,control,tech,exit,scene,direct}=ctx;
  const {h}=cfg;
  const shared=h?.applyToPrivate?.enabled===true || h?.applyToMain?.enabled===true;
  const guarded=required([rows.master,rows.gate,dm ? toggle(shared,"常驻规则") : rows.scope,
    tech, !dm && (s.paused||ctx.kill)?stop("本群已暂停"):null,
    !dm&&scene.mention&&!direct?stop("仅点名，普通消息不接"):null,
    exit.full?stop("发言者已退出拟人化"):null,
    exit.bot?stop("发言者为其他机器人"):null,
    lex.SELF_HARM.test(s.text)?stop("优先认真回应"):null]);
  const options=["opinion","dontKnow","lifeDay","favourTone","quirk",...(dm?[]:["followup","mood","morning"])];
  for(const key of options){
    const part=h?.[key];
    const blocked=!dm && control?.[key]===false;
    const excluded=exit.excluded?.includes(key);
    let value=!bool(part?.enabled)?missing("开关"):!part.enabled?idle("未开启"):blocked?stop("本群单独关闭"):excluded?
      stop("发言者已退出此项"):guarded?.tone==="stop"?idle(guarded.title):info("已开启");
    if(value.tone==="info"){
      if(key==="quirk")value=!part.phrases?.length?idle("没有可用口癖"):!Number.isFinite(part.probability)?missing("口癖概率"):
        part.probability===0 ? stop("触发概率为 0%"):info("按 "+pct(part.probability)+" 判断");
      if(key==="followup"||key==="mood")value=part.perPersonDailyCap===0 ? stop("每人上限为 0"):
        warning(key==="followup"?"需有已到期待追问的事":"需有足够的历史消息",int(part.perPersonDailyCap)?"每人每天最多 "+part.perPersonDailyCap+" 次":"");
      if(key==="morning")value=morningTrial(ctx);
      if(key==="favourTone"&&labResult?.candidates.includes("relationship"))value=info("若选中因人而异，优先用实验室语气");
      if(key==="lifeDay"&&dm&&labResult?.candidates.includes("nook"))value=info("若选中小窝联动，优先用小窝提示");
    }
    rows[key]=value;
  }
  if(dm)rows.shared=h?toggle(!!shared,"常驻规则"):missing("常驻规则");
  rows.regular=guarded || (labResult?.signals?.voiceMuted || labResult?.signals?.other ?
    info("若实验室要求安静，常规提示让位") :
    exit.unknown ? missing("发言者退出状态") : info("单项开关见下方"));
}

export function evaluate(cfg,s) {
  const {h}=cfg, dm=s.scope==="private", text=s.mode==="text"?s.text:"";
  const control=h?.perGroup?.[dm?"private:owner":s.scope], rows={};
  const exit=humanExit(cfg,s,dm);
  const target=s.target==="quote"?"self":s.target;
  const who=lex.direction({text,kind:dm?"private":"group",target});
  const scene=dm?null:groupScene(cfg.scenes,s);
  const direct=who==="self";
  const tech=technical(cfg,s,dm,text);
  const kill=!dm&&!!text&&lex.norm(text)===lex.norm(cfg.fun?.killPhrase||"星野正经点")&&
    (cfg.fun?.killOwnerOnly===false || s.actor==="owner");
  const ctx={cfg,s,dm,rows,control,exit,scene,who,direct,tech,kill,typing:dm&&s.typing};
  rows.master=toggle(h?.enabled,"拟人化");
  rows.scope=dm ? toggle(h?.c2c?.enabled,"私聊陪伴") : !h?missing("本群开关") :
    control?.enabled===false?stop("本群单独关闭拟人化"):info(control?.enabled===true?"本群开关已开，仍看总开关":"跟随全局");
  if(!dm)rows.scene=scene;
  rows.tech=tech;
  const live=cfg.runtime?.live;
  rows.gate=dm && cfg.runtime?.c2c?.ownerConfigured===false ? stop("未配置私聊对象","请先设置 HOSINO_OWNER_OPENID") :
    cfg.consumers===false || live?.gateInstalled===false ? stop("未检测到拟人化执行端") :
    live?.loadFailed ? warning("最近一次加载失败","恢复情况未确认") :
    live?.gateInstalled!==true || live?.stateUnknown?missing("执行端状态"): info("已检测到执行端");
  const pro=proactive(ctx);
  if(rows.gate.tone==="stop" || rows.gate.tone==="maybe"&&pro.headline.tone==="info")pro.headline=rows.gate;
  let lab;
  if(s.mode==="text"){
    lab=laboratory(ctx);
    regular(ctx,lab);
    if(!dm && h?.proactive?.mode==="passive" && pro.headline.tone!=="stop" && (lab.signals.voiceMuted||lab.signals.other))
      pro.headline=warning("若实验室要求安静，本轮不被动搭话");
  }
  if(!dm&&s.mode==="idle" && cfg.h?.morning?.enabled)rows.morning=morningTrial(ctx);
  return {rows,pro,lab,headline:lab?.headline || pro.headline};
}

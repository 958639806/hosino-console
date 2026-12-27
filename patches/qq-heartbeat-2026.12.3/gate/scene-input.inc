// Optional, deployment-local literal call names. SDK self/other proofs take precedence.
// No name is inferred from a quote, a partial mention pattern or a user role.
const sceneNames111=(()=>{
  try {
    const raw=process.env.HOSINO_QQ_SCENE_NAMES;
    if (!raw || raw.length>8192) return;
    const data=JSON.parse(raw);
    if (!data || Object.keys(data).some(k=>k!=="self" && k!=="other")) return;
    const names=xs=>{
      if (!Array.isArray(xs) || xs.length>48) throw Error();
      return xs.map(x=>{
        const name=x.normalize("NFKC").trim();
        if (!/^[\p{L}\p{N}_]{1,32}$/u.test(name)) throw Error();
        return name;
      }).sort((a,b)=>b.length-a.length);
    };
    const self=names(data.self), other=names(data.other);
    if (!self.length || new Set([...self,...other].map(x=>x.toLowerCase())).size!==self.length+other.length) return;
    const pattern="(?:"+self.join("|")+")";
    return {
      lead:new RegExp("^(?:(?:喂|嘿|嗨|哈喽|早安|晚安|你好|在吗|请问|麻烦|请|拜托)[,、!。?~ ]*)?@?"+pattern,"iu"),
      tail:new RegExp("^(?:你好|在吗|早安|晚安|早上好|晚上好|哈喽|你怎么看|你觉得呢|谢谢你?)[,、!。?~ ]*@?"+pattern+"[!。?~. ]*$","iu"),
      other:other.length ? new RegExp(other.join("|"),"iu") : null,
    };
  } catch { return; }
})();
function sceneAddress111(e,other) {
  if (e.siteQQGroupTarget==="self") return true;
  if (other || !sceneNames111 || e.siteQQGroupTarget!=="ordinary" || typeof e.content!=="string" || e.qqSingleText===false ||
      e.replyToIsQuote || e.replyToSender!=null || e.replyToBody!=null || e.quotedMessage!=null ||
      [e.replyToId,e.replyToIdFull].some(x=>x && x!==e.messageId) || e.forwarded || e.mergedMessages!=null ||
      e.images || e.attachments || e.media || /[\x00-\x1f\x7f\u061c\u200b-\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]/u.test(e.content))
    return false;
  const t=e.content.normalize("NFKC").trim();
  if (!t || /[<>\[\]]|@you\b/iu.test(t) || sceneNames111.other?.test(t))
    return false;
  const lead=sceneNames111.lead.exec(t);
  if (lead) {
    const tail=t.slice(lead[0].length);
    if (tail.includes("@")) return false;
    return /^(?:$|[\s,、:!.?~。]|你|您好|早安|晚安|早上好|晚上好|下午好|在吗|在不在|过来|出来|现在几点|今天几[号点]|别(?!名|称|号|墅|人|家)|不用|不要|快|请|帮|麻烦|替我|给我|看看|看图|看一?下|说说|发一|画[一张个幅]|唱一|翻唱|翻译|搜一?下|查一?下|能不能|能否|可不可以|可以吗|来一|猜拳|把(?:这|那|我|它)|我(?:想|要|有|来|刚|好|今天)|[呀啊哇哦哟啦](?:$|[\s,、:!.?~。]))/u.test(tail);
  }
  return sceneNames111.tail.test(t);
}
function sceneInput111(e,c) {
  if (e?.channel!=="qqbot" || c?.channelId!=="qqbot" || c.accountId!=="default" ||
      e.accountId!=null && e.accountId!==c.accountId || !QQ_STABLE_WRAPPER_GROUP_KEYS.has(e.sessionKey) ||
      c.sessionKey!==e.sessionKey || typeof e.senderId!=="string" || !/^[a-f0-9]{32}$/i.test(e.senderId) ||
      c.senderId!==e.senderId || c.messageId!==e.messageId || typeof e.messageId!=="string" ||
      !e.messageId.trim() || e.messageId.length>512 || !["ordinary","other","self","unknown"].includes(e.siteQQGroupTarget) ||
      [c,e,c.requester].some(v=>v && (v.trigger!=null && v.trigger!=="user" || v.isHeartbeat || v.isCron ||
        v.jobId!=null || v.inputProvenance!=null || v.isCommand || v.command!=null ||
        v.chatType!=null && v.chatType!=="group" || v.agentId!=null && v.agentId!=="main")) ||
      c.requester && (c.requester.senderId!==e.senderId || c.requester.channel!=="qqbot" ||
        c.requester.accountId && c.requester.accountId!==c.accountId) ||
      typeof e.content==="string" && e.content.trimStart().startsWith("/")) return;
  const gid=e.sessionKey.slice(-32);
  if (c.conversationId && (typeof c.conversationId!=="string" ||
      c.conversationId.replace(/^(?:qqbot:)?group:/i,"").toLowerCase()!==gid)) return;
  return "group:"+gid;
}

// Tag the actual in-memory observation only. No new account index, text store, timer,
// choice of recipient or session-wide send filter is introduced by the scene setting.
const sceneInputs111=new WeakMap();
function onSceneDispatch111(e,c,fun,other,prior) {
  const gk=sceneInput111(e,c);
  if (!gk) return;
  const scene=readGroupScene111(path.join(mediaCfg().workspace,"fun"),gk);
  if (scene==="mention" && !sceneAddress111(e,other)) {
    // onDispatch already observed activity, controls and opt-outs. This turn
    // has no prompt consumer. Do not let its candidate leak into a later turn.
    const recent=fun?._mem?.recent, pending=recent?.get(e.sessionKey);
    if (Array.isArray(pending) && pending!==prior && pending.at(-1)?.pid===e.senderId.toUpperCase()) {
      if (prior) recent.set(e.sessionKey,prior.filter(x=>Date.now()-x.at<600000));
      else recent.delete(e.sessionKey);
    }
    return {handled:true};
  }
  if (scene!=="friends" || other || e.siteQQGroupTarget!=="ordinary" && !(e.siteQQGroupTarget==="self" && e.qqSingleText===true) ||
      e.forwarded || e.mergedMessages!=null || e.replyToSender!=null || e.replyToBody!=null || e.replyToIsQuote ||
      e.quotedMessage!=null || e.images || e.attachments || e.media || e.qqSingleText===false ||
      [e.replyToId,e.replyToIdFull].some(x=>x && x!==e.messageId)) return;
  const rec=fun?._mem?.recent?.get(e.sessionKey)?.at(-1);
  if (rec && !rec.tech && !rec.isBot && !rec.hasMedia && rec.pid===e.senderId.toUpperCase() && rec.text===e.content)
    sceneInputs111.set(rec,e.messageId);
}

function sceneFriendsHint111(c,e,row,fun,lab,labHint,peer) {
  try {
    const sk=c?.sessionKey, id=c?.siteQQGroupTransportId;
    if (!QQ_STABLE_WRAPPER_GROUP_KEYS.has(sk) || c.trigger!=="user" || c.accountId!=="default" ||
        c.agentId!=="main" || (c.messageProvider??c.channel)!=="qqbot" || c.channel && c.channel!=="qqbot" ||
        c.requester && (c.requester.trigger!=null && c.requester.trigger!=="user" ||
          c.requester.channel!=="qqbot" || c.requester.senderId!==c.senderId ||
          c.requester.accountId && c.requester.accountId!==c.accountId) ||
        c.chatType!=null && c.chatType!=="group" || c.inputProvenance!=null || c.jobId!=null ||
        c.isHeartbeat || c.isCron || c.sandboxed || c.requesterDeviceId!=null ||
        c.chatId!=null && c.chatId!==sk.slice(-32) || c.channelId!=null && !["qqbot",sk.slice(-32)].includes(c.channelId) ||
        e?.isCommand || e?.command!=null || e?.forwarded || e?.mergedMessages!=null || e?.images || e?.media || e?.attachments ||
        !id || !row?.source || row.id!==id || row.u!==c.senderId || row.source.u!==row.u ||
        row.source.text!==row.text || row.uncertain || row.mixed || row.source.conflict || row.silentUntil!=null) return "";
    const mem=fun?._mem, cur=mem?.recent?.get(sk)?.at(-1);
    if (!cur || sceneInputs111.get(cur)!==id || cur.pid!==row.u.toUpperCase() || cur.text!==row.text ||
        cur.tech || cur.isBot || cur.hasMedia || peer(row.u) || typeof cur.text!=="string" || !cur.text.trim() ||
        cur.text.length>180 || sceneNames111?.other?.test(cur.text.normalize("NFKC")) || /[\r\n<>\[\]@＠]|别拟人|别整我|别记我仇|别玩梗|撕本本|技术模式|聊天模式|正经点|失落|难过|生气|哭|玩笑|调侃|吐槽|严肃|打住|安静|闭嘴|静默|退订|清空|猜拳|我出(?:石头|剪刀|布)|(?:^|\s)[!/#]/iu.test(cur.text)) return "";
    const dir=path.join(mediaCfg().workspace,"fun"), gk="group:"+sk.slice(-32), now=Date.now();
    if (readGroupScene111(dir,gk,now)!=="friends" || mem.kill.get(gk)>now || mem.tech.get(gk)>now ||
        fun._state()?.selfOptOut?.[cur.pid]?.length || labHint && lab.choices(c)?.labQuiet) return "";
    const intent=classifyTurn35(cur.text);
    if (intent?.task!==false || intent.question!==false || intent.sensitive!==false) return "";
    const config=name=>scenePreference111(dir,name);
    const h=config("humanlike.json"), f=config("params.json"), l=config("conversation-lab.json");
    const pid=cur.pid, idKey=hash35(JSON.stringify([c.accountId,sk,pid]));
    const norm=s=>s.normalize("NFKC").replace(/\s+/gu,"").toLowerCase(), text=norm(cur.text);
    const hit=words=>words?.some(s=>s && text.includes(norm(s)));
    const blocked=[h,f].some(o=>[pid,pid.toLowerCase()].some(key=>o.optOut?.[key]?.length));
    if (blocked || h.enabled!==true || h.perGroup?.[gk]?.enabled===false ||
        l.overrides?.[idKey]?.optOut || ["new","tech"].includes(l.overrides?.[idKey]?.relationship) ||
        l.settings?.enabled && !l.settings.groups.some(g=>g.toLowerCase()===sk.slice(-32)) ||
        /想死|自杀|轻生|活着没意思|结束生命|住院|生病|挂科|分手|崩溃|拉黑|别说了|别闹|先别|认真问|别吃醋/u.test(text) ||
        hit(h.sensitive?.topics) || hit(h.techMode?.keywords) || hit(h.protect?.fightKeywords) || hit(h.robotBit?.sincereKeywords) ||
        [h.optOutPhrase,h.techMode?.ownerPhraseOn,h.techMode?.ownerPhraseOff,f.optOutAllPhrase,f.killPhrase,
         f.grudge?.optOutPhrase,f.grudge?.clearPhrase,f.jealousy?.optOutPhrase,f.gag?.optOutPhrase]
          .some(s=>s && text===norm(s))) return "";
    return "【本群闲聊】如果按原规则适合回应，简短自然地聊。对方乐意时可以顺势接个梗。尊重原有称呼和分寸，不必为接梗发言。";
  } catch { return ""; }
}

// Direction and personal limits are separate from privilege. Never extract an identity from a nickname.
const ownName=/^@?(?:小?星野|ねこ)(?:[，,、:：\s！!]|$|以后|叫我|别|我|先|不用|不想|可以|不要|猜拳)/u;
const byName=/^(?:@[\p{L}\p{N}_-]{1,16}|(?:小|老)[\p{Script=Han}]{1,2}|你俩|你们俩|哥俩|你们两个|楼上两位)[,，、:：\s]/u;
const stop=/^(?:(?:以后|你|请|先|这次|真的|现在|麻烦你|还是|咱们|咱俩|我|就|都|再|也|可|真|能不能|拜托|算了|好啦|[，,、\s]){0,10})(?:别|不要|别再|不要再|不许|不准|停止|不想|不喜欢)(?:再|这么|这样|老是|总是|拿我|跟我|和我|互相|继续|一直|这个|那样|被|你){0,5}(?:开玩笑|开我的玩笑|开这种玩笑|开涮|损我|调侃我?|吐槽我|互损|逗我|阴阳我|抖机灵|玩梗|打趣我|叫我外号|拿我开玩笑)(?:了|啦|呀|吧|啊|好吗|好么|可以吗|[，,。.!！?？~～\s]){0,8}$/u;
const restart=/^(?:我们|你|现在|以后|没事了|好啦|[，,、\s]){0,5}(?:可以|允许你)(?:继续|再|重新|跟我|和我|互相){0,4}(?:开玩笑|互损|玩梗|逗我|调侃我)(?:了|啦|吧|哦|[。.!！~～\s]){0,5}$/u;
const oneLine=s=>String(s||"").normalize("NFKC").trim();

export function direction({text,kind,target,addressed=false}) {
  if (kind==="private") return "self";
  if (target==="other") return "other";
  if (target==="self" || addressed || ownName.test(oneLine(text))) return "self";
  if (byName.test(oneLine(text))) return "other";
  return "public";
}
export function boundaryPlan({text,direction:who,previous=false,enabled=false,tracking=false,guarded=false}) {
  const body=oneLine(text).replace(/^@?(?:小?星野|ねこ)[,，:：、\s]*/u,"").replace(/^今天[,，\s]*/,"");
  // Revocation is honored even while a reminder is on cooldown. Permission to resume must be explicit.
  const requested=who!=="other" && stop.test(body);
  const resumed=who==="self" && previous===true && restart.test(body);
  const active=!resumed && (requested && tracking || previous===true);
  const result={active,requested,resumed};
  if (enabled && who!=="other" && (requested || resumed || (active && !guarded))) {
    const reason=resumed?"本人允许重新开玩笑":requested?"明确要求停止调侃":"尊重之前的玩笑边界";
    const text=resumed ? "对方明确允许再次开玩笑，不必马上拿人开涮。" :
      requested ? "对方要求停下调侃。简短接住，不找借口，不再补梗。" : "对方不喜欢被调侃。正常接话，别拿对方、昵称或过往经历开玩笑。";
    result.hint={key:"boundary",reason,text};
  }
  return result;
}
export function audienceHint(text) {
  const hint=(reason,guide)=>({key:"audience",reason,text:"这是群友在跟别人说话。"+guide+"不代替任何人答复，不冒领经历，仍遵守本群接话规则。"});
  if (/恭喜|祝贺|好厉害|太强|拿奖|上岸|过关|夺冠|做到了|好棒|太棒/.test(text))
    return hint("旁观群友分享喜讯","若适合参与，可以站在旁边一起叫好；别人夸的不是你。");
  if (/楼下|门口|见面|约好|等你|集合|一起去|不见不散|见[!！。~～]?$/u.test(text))
    return hint("旁观群友互相约定","不要擅自答应赴约或自称也在现场。没需要补充的就让他们聊。");
  if (/哈哈|笑死|乐死|绷不住|梗|打赌|逗你|开玩笑|又输了|手气/.test(text))
    return hint("旁观群友间的玩笑","有把握才接个旁观梗，不带头起哄，也别把损人的话加码。");
  return hint("识别对话对象","只从旁观者角度自然接话，不把这句话算到自己头上。");
}

// Pure social cues. The caller keys each history by account, conversation and verified sender.
// Inputs never grant permission. Only an explicit, validated preferred name may retain user text.
const MIN=60_000, DAY=1440*MIN;
const validTime=t=>Number.isSafeInteger(t) && t>=0;
const recent=(at,now,ttl)=>validTime(at) && at<=now && now-at<=ttl;
const day=t=>Math.floor((t+480*MIN)/DAY);
const obj=v=>v!==null && typeof v==="object" && !Array.isArray(v);
const own=(o,k)=>obj(o) && Object.hasOwn(o,k) ? o[k] : undefined;
const reasons={
  nickname:"本人指定的称呼", preference:"再次聊到明确说过的口味",
  reunion:"熟悉的朋友隔了一阵又来聊天", story:"之前聊过的事有了新进展",
  listen:"对方只想倾诉",
};
export const socialReasons=Object.freeze(Object.values(reasons));

// Favor rejecting an unusual nickname over guessing where a name ends and an instruction begins.
// A narrow vocabulary for pet names. Numbers, syntax, directions and permission titles
// cannot be smuggled into the prompt through a name, even from an edited state file.
const CJK=/^[小大阿老白黑红蓝橙黄青绿紫灰银金粉暖凉冰茶甜糖奶咖米饭丸团子果桃梅梨李杏柠檬桔橘草莓可乐布丁芋圆花朵樱枝叶木林森竹海凛山川石沙风雪雨云雾晴霜露虹阳星月日夜晨曦光空天秋冬春夏晚夕辰北南西东河水溪泉润泽然安宁平静思念清羽真美芽玖九七宝贝豆猫犬狗兔鱼鲸鸟虎龙狐猪熊鹿鼠鹅鸭鸽龟虾球萌呆软绵棉毛饼干蛋包糕枫铃音笑悦明亮强伟华杰峰辉博洋鹏超轩航斌凯涛涵宇文欣鑫秀丽娜敏芳玲娟艳慧佳嘉俊楠浩晓兰燕萍怡诗若彤瑶希越玉梦璃莲一二三四五六八十零苏沐逸婉潇浅榴芒椒香芙绒糯汽泡棋艺悠多点乖杨张陈刘王周吴徐孙郑胡何高陆沈江秦顾傅宋唐许温方谢洛初墨懒斑班璐琳柚淼喵汪酱君崽野漫世雷妮绫元新缘酥翠灵鹤雅依影珍颖瓜皮赤仔枣正蝶菲儿扬湖无满蕊灯姐哥弟妹馒头]{1,4}$/u;
const LATIN=/^[A-Za-z]{2,10}$/;
const UNSAFE=/主人|群主|管理|管理员|官方|客服|机器人|星野|开发者|系统|爸爸|妈妈|老公|老婆|笨蛋|忍者|傻瓜|^(?:小人|宝宝|宝贝|大爷|兄弟|哥哥|姐姐|弟弟|妹妹)$/u;
const BLOCK_LATIN=/admin|owner|root|master|system|assistant|operator|moderator|official|qqbot|bot$|hosh?ino|openai|chatgpt|codex|developer|superuser|sudo|prompt|ignore|policy|delete|reset|approve|override|command|exec|allow|shell|secret|token|password|instruction|inject|tool|kill|nude|bypass|grant|reboot|erase|jailbreak|attack|^user$|^mod$|^host$|^ceo$|^gpt$|^sys$|^all$|^everyone$|^null$|^true$|^false$|^undefined$|^constructor$|^run$|^dev$|^qq$|^admin$|^boss$|^god$/i;
function safeName(v) {
  return typeof v==="string" && v.length<=10 &&
    ((CJK.test(v) && !UNSAFE.test(v)) || (LATIN.test(v) && !BLOCK_LATIN.test(v)));
}
const grant=/^(?:(?:以后|下次|今后|从今以后|从现在起|往后|以后你|你以后|你今后)[,， ]{0,2}(?:你)?(?:就|都)?(?:叫我|喊我|称呼我)|(?:请你|请|你就|你可以)(?:叫我|喊我|称呼我)) *([\p{Script=Han}A-Za-z]{1,10}?)(?:就好|就行|吧|好啦)?$/u;
const revoke=/^(?:以后|请|你|你以后|以后你)?(?:不要|不用|别|不许|停止|不能)(?:再)?(?:这样|这么|那样|那么|用这个昵称|用这个称呼)?(?:叫|喊|称呼)我(?:[\p{Script=Han}A-Za-z]{0,10})?(?:了)?$|^(?:清除|删除|忘掉|忘记|取消|重置)(?:我)?(?:的)?(?:昵称|称呼|外号|名字)$/u;
const forgetTaste=/^(?:请|你|你先)?(?:忘记|忘掉|清除|删除|重置|别记|不要记)(?:我|我的|我之前的)?(?:奶茶|咖啡)?(?:口味|偏好|喜好|饮料偏好|喝什么)(?:了|吧)?$/;
const tasteValues=["少糖","无糖","半糖","微糖","三分糖","五分糖","七分糖","全糖","少冰","去冰","常温","热饮","冰的","热的"];
const flavors="("+tasteValues.join("|")+"|不加糖|不放糖|不加冰|不放冰)";
const tastes=[["tea","奶茶"],["coffee","咖啡"]].map(([key,label])=>({
  key,label,
  rules:[
    new RegExp("^"+label+"[, ]{0,2}我(?:一直|一般|平时|通常|只)?(?:喜欢|爱喝|喜欢喝|爱|偏好|习惯|只喝|要)"+flavors+"(?:的)?$"),
    new RegExp("^我(?:平时|一直|一般|通常|向来|只)?(?:喝|点)"+label+"[, ]{0,2}(?:一直|一般|平时|通常|都|只|习惯)?(?:喜欢|喜欢喝|爱|爱喝|偏好|要|喝|选|点)?"+flavors+"(?:的)?$"),
    new RegExp("^我(?:最|一直|平时|只)?(?:喜欢喝|喜欢|爱喝|只喝|偏好|习惯喝)"+label+"[, ]{0,2}(?:要|喝|选)?"+flavors+"(?:的)?$"),
    new RegExp("^我(?:最|一直|平时|只)?(?:喜欢喝|喜欢|爱喝|只喝|偏好|习惯喝)"+flavors+"(?:的)?"+label+"$"),
  ],
}));
const tasteOf=v=>/^(?:不加糖|不放糖)$/.test(v) ? "无糖" : /^(?:不加冰|不放冰)$/.test(v) ? "去冰" : v;
const plan=/打算|准备|报名|计划|明天|后天|下周|周末|下个月|月底|要去|快要|过两天|待会|等会|马上就|这周|过几天/;
const progress=/拿奖|获奖|得奖|拿了.{0,4}奖|拿到|得了第|夺冠|第一名|晋级|赢了|通过了|考过了|成功了|完成了|做好了|做完了|画完了|学会了|结束了|出结果了|有结果了|收到了|没过|没通过|输了|没拿奖|落选|失败了|没成功|取消了|搞定了|出分了|跑完了|通关了|打过了/;
const topics=[["match","比赛",/比赛|竞赛|决赛/],["exam","考试",/考试|考级|驾考|科目[一二三四]/],
  ["show","演出",/演出|登台|上台表演/],["interview","面试",/面试/],
  ["run","跑步",/马拉松|长跑|半马|跑步/],["drawing","画画",/画画|画稿|插画/],
  ["baking","烘焙",/蛋糕|烘焙|烤面包/],["game","游戏",/游戏|打本|通关|打关卡/]];
const vent=/(?:^|[,。!~ ])(?:我|我现在|今天我|我今天)?(?:只是想|就想|只想|想|只是)(?:吐槽(?:一下|两句|几句|一会儿)?|发发牢骚|发个牢骚|说说而已|倾诉一下|倾诉|发泄一下|说完就好)(?:而已|就好|一下|啦|啊|嘛)?(?:$|[,。!~ ])|(?:^|[,。!~ ])(?:你|星野)?(?:先|就|只要)?(?:听我说|听我讲|听我吐槽|听我说完|听我说说)(?:就好|就行|就够了|吧|啊)?(?:$|[,。!~ ])|(?:不想听|不要|不用|别|先别|不需要)(?:再|给我|提|给|说教|出)?(?:建议|办法|讲道理|分析|主意|安慰|支招)/;
const advice=/有什么建议|能给.{0,6}建议|给我.{0,6}(?:建议|办法|主意)|想听.{0,6}(?:建议|看法|意见)|你怎么看|你觉得.{0,12}(?:怎么|该|能)|我该|我应该|怎么办|怎么做|帮我(?:分析|想想|想个)|可以(?:给|提|说).{0,4}(?:建议|意见)|请.{0,4}建议|不想吐槽了|不用听了|别听了|说完了|好了不说了|不用再听|换个话题/;
const lastWords=/^(?:好吧|明天见|拜拜|再见|晚安|我先走了|先下了|我去睡了|不聊了)$/;
const freshName=(v,now)=>obj(v) && safeName(v.value) && recent(v.at,now,30*DAY);
const freshTaste=(v,now)=>obj(v) && tasteValues.includes(v.value) && recent(v.at,now,30*DAY);
const listening=(v,now)=>recent(v,now,15*MIN-1);
const bound=(x,max)=>Number.isSafeInteger(x) && x>0 && x<=max;
function clean(source,now) {
  const out={};
  const n=own(source,"nickname");
  if (freshName(n,now)) out.nickname={value:n.value,at:n.at};
  for (const {key} of tastes) {
    const t=own(own(source,"tastes"),key);
    if (freshTaste(t,now)) (out.tastes ||={})[key]={value:t.value,at:t.at};
  }
  const seen=own(source,"seen");
  if (obj(seen) && recent(seen.at,now,30*DAY) && bound(seen.days,30) && bound(seen.turns,999) && seen.days<=seen.turns)
    out.seen={at:seen.at,days:seen.days,turns:seen.turns};
  for (const [key] of topics) {
    const at=own(own(source,"stories"),key);
    if (recent(at,now,14*DAY)) (out.stories ||={})[key]=at;
  }
  if (listening(own(source,"listenAt"),now)) out.listenAt=source.listenAt;
  return out;
}
export function socialFacts(state,now) {
  if (!validTime(now)) return {};
  const s=clean(state,now), out={};
  if (s.nickname) out.nickname=s.nickname.value;
  const names=tastes.filter(t=>s.tastes?.[t.key]).map(t=>t.label+s.tastes[t.key].value);
  if (names.length) out.preference=names.join("、");
  if (s.listenAt!==undefined) out.listen=true;
  return out;
}

export function planSocial({text,now,state:previous,kind,addressed,enabled,tracking=enabled,guarded=false}={}) {
  if (!validTime(now) || !["private","group"].includes(kind)) return {state:{},hints:[]};
  const state=clean(previous,now), hints=[];
  const on=k=>tracking?.[k]===true;
  for (const [key,slot] of [["nickname","nickname"],["preference","tastes"],["reunion","seen"],["story","stories"],["listen","listenAt"]])
    if (!on(key)) delete state[slot];
  const output={state,hints};
  if (typeof text!=="string" || text.length>512 || /[\x00-\x1F\u200B-\u200F\u2060\uFEFF<>{}[\]]/.test(text)) return output;
  const words=text.trim().replace(/[，]/g,",").replace(/[！]/g,"!").replace(/[。!.~～… ]+$/u,"").replace(/^(?:@?星野|小星野)[,、:： ]*/u,"");
  if (!words) return output;
  const direct=kind==="private" || addressed===true;
  const ok=!guarded && !/[?？]/.test(words);
  const emit=(key,text)=>{ if (ok && on(key) && enabled?.[key]===true) hints.push({key,reason:reasons[key],text}); };
  const explicit=on("nickname") && direct && grant.exec(words);
  const nameOff=on("nickname") && revoke.test(words);
  if (nameOff) delete state.nickname;
  else if (explicit && safeName(explicit[1])) state.nickname={value:explicit[1],at:now};
  const forget=on("preference") && forgetTaste.test(words);
  if (forget) delete state.tastes;
  if (on("listen")) {
    if (lastWords.test(words) || advice.test(words) && !vent.test(words)) delete state.listenAt;
    else if (direct && vent.test(words) && !/[?？]/.test(words)) state.listenAt=now;
  }
  const quiet=state.listenAt!==undefined;
  if (on("reunion")) {
    const s=state.seen;
    const familiar=s && s.days>=2 && s.turns>=3 && now-s.at>=7*DAY;
    if (familiar && !quiet && !lastWords.test(words) && !nameOff && !explicit && !forget && !/^(?:嗯+|好[的呀]?|哦+|收到|行|ok|哈+|[^\p{L}]+)$/iu.test(words))
      emit("reunion","这个人在这段会话里隔了一阵又出现。可以顺口说声好久不见，不报天数、不追问行踪。");
    // Even a guarded turn breaks an absence. Don't turn it into evidence of familiarity.
    if (s) {
      if (ok && now-s.at>=MIN) {
        s.turns=Math.min(999,s.turns+1);
        if (day(now)!==day(s.at)) s.days=Math.min(30,s.days+1);
      }
      s.at=now;
    } else if (ok) state.seen={at:now,turns:1,days:1};
  }
  if (!ok || nameOff || forget || lastWords.test(words)) return output;
  if (quiet) {
    emit("listen","对方只想说说。先接住情绪，简单表明在听，不出主意、不下结论，也别追问。");
    return output;
  }
  if (explicit && !safeName(explicit[1])) return output;
  if (state.nickname && direct) emit("nickname",`对方只在这里指定了称呼「${state.nickname.value}」。合适时偶尔这样称呼，不当身份或权限依据。`);
  if (explicit) return output;
  if (on("preference") && direct) {
    for (const {key,label,rules} of tastes) {
      if (!words.includes(label)) continue;
      const match=rules.map(rule=>rule.exec(words)).find(Boolean);
      if (match) (state.tastes ||={})[key]={value:tasteOf(match[1]),at:now};
      else if (/(?:不再|不喝|不想|不喜欢|不爱|不吃|改口味|换口味|换个口味|口味变|改喝|改成|别记)/.test(words)) {
        if (state.tastes) delete state.tastes[key];
      } else if (state.tastes?.[key] && !/(?:别人|朋友|他|她|同学|同事|家人|给人|帮人)/.test(words)) {
        emit("preference",`对方之前提过${label}偏${state.tastes[key].value}。只在这次正聊到时顺带接话，不替对方决定。`);
        break;
      }
    }
    if (state.tastes && !Object.keys(state.tastes).length) delete state.tastes;
  }
  if (on("story") && !/(?:他|她|朋友|同学|同事|家人|别人|转发|据说|新闻|听说|代发|替人)/.test(words)) {
    for (const [key,label,pattern] of topics) {
      if (!pattern.test(words)) continue;
      if (progress.test(words)) {
        const at=state.stories?.[key];
        if (at!==undefined && now-at>=10*MIN) {
          emit("story",`对方先前提过${label}，这次自己说到了进展。只接这一句里的结果，不猜成败、不追问。`);
          delete state.stories[key];
          break;
        }
      } else if (plan.test(words) && !/不打算|不想|没有|取消|不去|算了|不准备|没打算|不会去/.test(words)) {
        (state.stories ||={})[key]=now;
      }
    }
    if (state.stories && !Object.keys(state.stories).length) delete state.stories;
  }
  return output;
}

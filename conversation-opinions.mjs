// One store per authenticated owner conversation. The caller checks delivery and
// turn identity. Only dated, typed observations survive, never the dialogue.
const DAY = 86_400_000, FADE = 30 * DAY, KEEP = 90 * DAY, MAX_DAYS = 12;
const day = t => Math.floor((t + 8 * 3600_000) / DAY);
const time = t => Number.isSafeInteger(t) && t >= 0 && t <= 8_640_000_000_000_000;
const catalog = [
  ["coffee", "咖啡", "咖啡|拿铁|美式咖啡|冰美式|黑咖啡|卡布奇诺|浓缩咖啡|手冲咖啡|咖啡拿铁|coffee|latte|espresso"],
  ["tea", "奶茶", "奶茶|珍珠奶茶|乌龙奶茶|茉莉奶茶|奶绿|milk tea"],
  ["sweets", "甜食", "甜食|甜点|甜品|蛋糕|巧克力|冰淇淋|布丁|曲奇|草莓蛋糕|提拉米苏"],
  ["spicy", "辣味", "辣味|辣椒|辣的|辣菜|麻辣|吃辣|辣火锅|麻辣火锅"],
  ["rain", "雨天", "雨天|下雨天|下雨|雨声|小雨|听雨"],
  ["books", "阅读", "读书|阅读|看书|小说|看小说|读小说|漫画|看漫画"],
  ["music", "音乐", "音乐|听歌|唱歌|听音乐|古典乐|摇滚乐|爵士乐|钢琴曲|轻音乐"],
  ["games", "游戏", "游戏|玩游戏|打游戏|电子游戏|桌游|解谜游戏|单机游戏|联机游戏"],
  ["movies", "电影", "电影|看电影|看动画电影|动画电影|喜剧片|科幻片"],
  ["walk", "散步", "散步|遛弯|饭后散步|出门散步"],
  ["cats", "猫咪", "猫咪|小猫|猫猫|养猫|撸猫|猫"],
  ["sea", "海边", "海边|大海|海风|海浪|海滩|看海|去海边"],
];
export const TOPICS = Object.freeze(catalog.map(([id, label]) => Object.freeze({id, label})));
const scan = catalog.map(([id,,pattern]) => [id, new RegExp(pattern.split("|").map(s =>
  /^[a-z ]+$/i.test(s) ? "\\b"+s+"\\b" : s==="猫" ? "(?<!熊|狸|龙|天)猫(?!眼|腻|头鹰|砂|粮|抓板|薄荷|舍|窝|爪|科|毛|耳|熊)" : s
).join("|"), "iu")]);
const ids = new Set(TOPICS.map(t => t.id));
export function topicsIn(text) {
  if (typeof text !== "string" || text.length > 16_384) return [];
  const s = text.normalize("NFKC");
  return scan.filter(([,test]) => test.test(s)).map(([id]) => id);
}

const details = [
  // The enumerated reason must agree with the expressed preference.
  ["bitter", -1, "觉得苦味太重", /(?:实在|有点|有些|还是|真的|非常|太|好|特别|很|偏)?苦(?:得很|得慌|味太重)?/],
  ["sweet", -1, "觉得太甜或太腻", /(?:有点|太|很|好|特别|容易|偏)(?:甜|腻|甜腻|齁)/],
  ["hot", -1, "觉得太辣", /(?:有点|太|好|特别|很)辣|吃不惯辣/],
  ["tired", -1, "觉得费精力", /(?:有点|太|很|好|特别)(?:累|费神|麻烦)/],
  ["noisy", -1, "觉得太吵", /(?:有点|太|很|好|特别)(?:吵|闹)/],
  ["dull", -1, "觉得有些乏味", /(?:有点|太|很|好|特别)(?:无聊|单调|闷)/],
  ["scent", 1, "喜欢它的香气", /(?:奶香|奶味|香气|味道|香味)(?:很|好|特别|挺|真|太)?(?:浓|足|舒服|香|好闻|温柔|甜|迷人|治愈)|(?:很|好|特别|挺|真|太|超|香)香/],
  ["flavor", 1, "喜欢它的味道", /(?:奶味|味道|口感)?(?:很|好|特别|挺|真|太|超|还)?(?:好喝|好吃|醇厚|顺滑|清爽|香甜|够味|过瘾|好香|香醇)/],
  ["pleasant", 1, "这次印象不错", /(?:感觉|体验|印象)?(?:还|很|挺|真|非常|确实)?不错/],
  ["calm", 1, "觉得很放松", /(?:让我|让人|听着|看着)?(?:很|好|特别|挺|真|太|超)?(?:放松|解压|治愈|舒服|安心|惬意|自在|安静|温暖)/],
  ["fun", 1, "觉得很有意思", /(?:很|好|特别|挺|真|太|超)?(?:好玩|有趣|有意思|可爱|好听|好看|刺激|带劲|开心)/],
];
const reasonOf = new Map(details.map(([id,stance,reason]) => [id,{stance,reason}]));
const detailRules = details.map(([id,stance,,pattern]) => [
  id, stance, new RegExp("^(?:因为|就是|主要是|毕竟)?(?:我觉得|我感觉|它|喝起来|吃起来|闻起来|喝着|吃着|闻着)?(?:"+pattern.source+")(?:了)?(?:呀|啊|呢|啦|喵|的|嘛|哇)?$", "u"),
]);
const plain = (s,max) => typeof s === "string" && s.length <= max && !/[\p{C}<>“”‘’「」『』"'《》【】@#\x60/\\]/u.test(s);
const noun = "(?:" + catalog.map(t=>t[2]).join("|") + ")";
const target = new RegExp("^(?:喝|吃|玩|听|看|读|去)? *(?:一?[杯个块场只部]|一些|这[个种杯款]|那[个种杯款]|热的|冰的|热|冰|无糖的|加奶的|加了奶的|香浓的|甜甜的|苦苦的|原味的|甜的|浓的|淡的|普通的|黑|纯|一口|一本|一点点|一会儿|一点儿|半杯){0,2} *"+noun+"$", "iu");
const prefix = /^(?:星野|小星野)?[,、 ]*(?:说起来|对了|话说|其实|今天|最近|平时|一般|现在|那|那么|嗯|啊|嘿)?[, ]*/u;
const queries = [
  /^(?:你|你自己|你个人|星野)(?:呢|自己|个人|现在|平时|一般|到底|还|真的|比较|最|也|更|会|是不是|有没有|会不会|喜不)?(?:喜欢|爱|偏爱|讨厌|喜不喜欢|爱不爱|觉得|想不想|想|喝不喝|吃不吃|怎么看待|怎么看|对|如何看待|会选|愿意)?(.+?)(?:怎么样|好不好喝|好喝吗|好吃吗|好玩吗|好听吗|有什么看法|有什么想法|怎么看|什么感觉|感兴趣吗|吗|么|呢|呀|啊|不|嘛)?$/iu,
  /^(?:喜欢|爱|讨厌|喜不喜欢|想不想|觉得|喝不喝|吃不吃)?(.+?)(?:吗|呢|怎么样|好喝吗|好吃吗|好玩吗|好听吗)$/u,
  /^(.+?)[, ]*(?:你|星野)(?:个人|平时|自己|现在|还|也)?(?:呢|喜欢吗|喜欢不|觉得怎么样|怎么看|爱吗|喜不喜欢|会喜欢吗|感觉怎么样|讨厌吗|爱不爱|觉得呢)$/u,
  /^(?:我|咱们|我们)?(?:今天|最近|刚刚|刚才|又|刚|早上|昨天|今晚|晚上|中午|平时|在|刚在|正在|在家|想|打算|喜欢|不喜欢|爱|不爱|很喜欢|最喜欢|很爱|也喜欢|不太喜欢|讨厌){0,3}(?:去|来|买|点|泡|冲|喝|吃|看|听|打|玩|读|淋|尝|试|做|聊|一起)?(?:了|过|着|到|的是)?(.+?)(?:了|呀|啊|呢|啦|真好|不错|真好喝|真好吃)?(?:[, ]*你呢)?$/iu,
];
function context(input) {
  if (!plain(input,120)) return;
  const line = input.normalize("NFKC").trim().replace(prefix,"").replace(/[。!?~. ]{1,4}$/u,"").trim();
  const found = topicsIn(line);
  if (found.length !== 1) return;
  for (const q of queries) {
    const m = q.exec(line);
    if (m && target.test(m[1].trim()) && topicsIn(m[1])[0] === found[0]) return found[0];
  }
}

const firstPerson = /^(?:其实|嗯|唔|嗯嗯|嘿嘿|说实话|老实说|说起来|不过|但|但是|现在|最近)?[, ]*我(?:自己|个人|其实|还是|本来就|倒是|倒|现在|最近|一直|真的|真|也|就|更|最|一向|向来|可|有点|有些|还|蛮|挺|很|特别|比较|确实|非常|越来越|超级|超|太){0,3}(不太喜欢|不怎么喜欢|不是很喜欢|没那么喜欢|不喜欢|不爱|讨厌|不太爱|爱上|喜欢上|喜欢|偏爱|爱|觉得|感觉)(?:上了|上|了)?(.+?)(?:了)?(?:呀|啊|呢|啦|喵|的|嘛|哇|哦|诶|耶|哒)?$/u;
const sentiment = /^(?:不|没|讨厌)/u;
const feeling = /^(?:觉得|感觉)$/u;
function classify(reply,id) {
  if (!plain(reply,160)) return;
  const text = reply.normalize("NFKC").trim().replace(/[。!~. ]{1,4}$/u,"").trim();
  if (topicsIn(text).length !== 1 || /[?吗么]|[!。~.]{2}/u.test(text)) return;
  const m = firstPerson.exec(text);
  if (!m) return;
  const split = m[2].trim().split(/[,。!~.]+ */u);
  if (split.length > 3) return;
  let [item, note, tail] = split;
  item=item.trim().replace(/(?:呀|啊|呢|啦|喵|嘛|哇|哦|诶|耶|哒)$/u,"");
  if (/^(尤其|特别)是/u.test(note)) {
    const example=note.slice(3).trim();
    if (!target.test(example) || topicsIn(example)[0]!==id) return;
    note=tail;
  } else if (tail) return;
  if (feeling.test(m[1]) && !note) {
    // Separate a noun and a short sensory qualification without guessing a new topic.
    for (let n=1;n<item.length;n++) {
      if (target.test(item.slice(0,n))) {
        note=item.slice(n); item=item.slice(0,n); break;
      }
    }
  }
  if (!target.test(item) || topicsIn(item)[0] !== id) return;
  const detail = note && detailRules.find(([, ,r]) => r.test(note));
  if ((note || feeling.test(m[1])) && !detail) return;
  const stance = feeling.test(m[1]) ? detail[1] : sentiment.test(m[1]) ? -1 : 1;
  if (detail && detail[1] !== stance) return;
  return {stance, why:detail?.[0] || "plain"};
}

const object = v => v && typeof v === "object" && !Array.isArray(v) &&
  (Object.getPrototypeOf(v)===Object.prototype || Object.getPrototypeOf(v)===null);
const turn = v => typeof v==="string" && /^[a-f0-9]{64}$/.test(v);
export function validOpinionState(state) {
  if (!object(state) || Object.keys(state).length > ids.size) return false;
  const seen = new Set();
  for (const [id,rows] of Object.entries(state)) {
    if (!ids.has(id) || !Array.isArray(rows) || !rows.length || rows.length>MAX_DAYS) return false;
    let prev=-1;
    for (const row of rows) {
      if (!object(row) || Object.keys(row).length!==4 || !["at","turnId","stance","why"].every(k=>Object.hasOwn(row,k)) ||
          !time(row.at) || day(row.at)<=prev || !turn(row.turnId) || seen.has(row.turnId) ||
          ![1,-1].includes(row.stance) || !(row.why==="plain" || reasonOf.get(row.why)?.stance===row.stance)) return false;
      seen.add(row.turnId); prev=day(row.at);
    }
  }
  return true;
}
export function forgetOpinion(state,id) {
  if (!validOpinionState(state)) return {};
  const next={...state};
  if (ids.has(id)) delete next[id];
  return next;
}
export function observeOpinion(state, event) {
  if (!validOpinionState(state)) return {};
  if (!object(event)) return state;
  const {input,reply,at,turnId}=event;
  if (!time(at) || !turn(turnId)) return state;
  const id=context(input);
  const prior=id && state[id];
  if (!id || prior && day(at)<=day(prior.at(-1).at) ||
      Object.values(state).some(rows=>rows.some(r=>r.turnId===turnId))) return state;
  const sample=classify(reply,id);
  if (!sample) return state;
  // An echo of the speaker's own preference, even as a polite "me too",
  // is poor evidence of an independent opinion.
  const flat=s=>s.normalize("NFKC").replace(/[\s!~。,.?]/gu,"");
  const utterance=flat(input);
  if (utterance.includes(flat(reply))) return state;
  const personal=/^(?:小?星野)?(?:今天|最近|平时|其实|一般|现在)?(?:我|我们|咱们)(?:自己|今天|最近|平时|其实|现在|一般|真的|很|特别|最|也|更|挺){0,3}(不太喜欢|不喜欢|不爱|讨厌|喜欢|爱)/u.exec(utterance);
  if (personal && (sentiment.test(personal[1]) ? -1 : 1)===sample.stance) return state;
  const next={};
  for (const [k,rows] of Object.entries(state)) {
    const keep=rows.filter(r=>at-r.at<KEEP);
    if (keep.length) next[k]=keep;
  }
  next[id]=[...(next[id]||[]),{at,turnId,...sample}].slice(-MAX_DAYS);
  return next;
}

function describe({id,label},rows,now) {
  let stable=0, prior=null;
  const evidence=[];
  for (const row of rows) {
    const {at,stance,why}=row;
    const sign=stance===1?"喜欢":"不喜欢";
    const detail=reasonOf.get(why)?.reason;
    const fresh=!prior || at-prior.at>=FADE;
    if (fresh) stable=0;
    let reason;
    if (fresh) reason=(prior?"隔了一阵，又说":"初次提到时说")+sign;
    else if (stance===stable) reason=prior.stance===stable?"依然"+sign:"又回到了原来的看法";
    else if (stance===prior.stance) {
      reason=stable?"再次改口，转为"+sign:"又说了一次"+sign+"，看法逐渐明确";
      stable=stance;
    } else reason=stable?"这次却说"+sign:"这次说"+sign+"，还没定下来";
    evidence.push({at,stance,reason:reason+(detail?" · "+detail:"")});
    prior=row;
  }
  const at=prior.at, days=evidence.length;
  const stage=now-at>=FADE?"fading":!stable?"forming":stable!==prior.stance?"shifting":"settled";
  const stance=stage==="settled"?stable:stage==="forming"?prior.stance:0;
  const like=stable===1?"喜欢":"不太喜欢";
  const summary={
    forming:"对"+label+"还没拿定主意",
    settled:"我"+like+label,
    shifting:"原来"+like+label+"，最近有点改观",
    fading:"关于"+label+"，最近没有新的想法",
  }[stage];
  const reason=stage==="fading"?"已经有 30 天没有新表态，聊天时不再引用":evidence.at(-1).reason;
  return {id,label,stage,stance,summary,reason,at,evidence:evidence.reverse(),days};
}
export function listOpinions(state,now) {
  if (!time(now) || !validOpinionState(state)) return [];
  const out=[];
  for (const topic of TOPICS) {
    const rows=state[topic.id]?.filter(r=>r.at<=now && now-r.at<KEEP);
    if (rows?.length) out.push(describe(topic,rows,now));
  }
  return out.sort((a,b)=>b.at-a.at);
}
export function opinionHint(state,text,now) {
  const id=context(text);
  if (!id) return "";
  const view=listOpinions(state,now).find(v=>v.id===id);
  if (view?.stage!=="settled") return "";
  return "【星野自己的看法】你曾在不同日子表达过「"+view.summary+"」。只在合适时自然参考，可以有不同的新感受，不推断对方的喜好，不编造经历。";
}

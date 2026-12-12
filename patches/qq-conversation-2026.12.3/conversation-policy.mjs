// Pure, per-person/per-conversation policy. The caller owns scope, opt-outs, rate limits and persistence.
// Neither message text, names, identifiers nor caller-supplied strings are copied into hints or state.
const MIN = 60_000, DAY = 1440 * MIN;
const QUESTION = /[?‽]|怎么|为啥|为什么|凭什么|如何|什么|啥|[哪几](?:里|种|位|台|款|些|年|月|日|时|人|点|天|家|本|回|首|只|件|场|把|次|个|边|儿|号|岁|分)|多少|谁|何时|多[久长远大高重宽钱]|莫非|难道|岂不|咋|难不成|莫不是|有没|是[不没]是|([能会行好对该想要敢值来去吃懂成忙在])不\1|可不可以|方便不方便|可否|是否|能否|有无|[吗呢][呀啊嘛啦吧~。!…\s]*$|(?:行|好|对|可以|要|有|懂|能|会|去|在|知道|真的|这么|需要|有没有|有空|你|来)(?:不|没|么|嘛|吗|了没)[呀啊~。!…\s]*$|\b(?:what|where|when|why|which|who|whose|how|can you|could you|would you|is it|do you|are you)\b/i;
const TECH = /```|(?:^|\s)[/$#!][^\s]|[a-z]:\\|\b(?:git(?:hub)?|ssh|api|sql|sudo|curl|http|traceback|exception|error|systemctl|journalctl|npm|pip|debug|bug|docker|nginx|linux|json|python|nodejs|openclaw|codex|gpt|cpu|gpu|webhook|token)\b|代码|报错|日志|崩了|崩溃了|宕机|连不上|打不开|没反应|出错|故障|异常|卡死|排查|复现|配置|参数|编译|接口|服务[器端]|网关|网络|延迟|数据库|程序|权限|缓存|进程|命令|重启|部署|上线|发布|版本|安装|插件|脚本|仓库|测试|调试|修复|修一下|控制台|模型|网页端|订阅/i;
const MEDIA = /\w:\/\/|www\.|[\w-]\.(?:com|net|org|cn|dev|wiki|io|app|me|ai|cc|xyz|top|tv|online|info|co|site|fun|vip|live|link|club|tech|space|pro|run|mjs|cjs|js|ts|py|json|sh|conf|log|zip|pdf|docx?|xlsx?|png|jpe?g|mp[34]|wav|gif|webp|mov|apk)\b|<(?:qq|at\b|image|file|audio|video|voice|media|attachment)|\[(?:qq|cq:|图片|语音|视频|文件|附件|image|audio|video|file|media|attachment)|(?:^|[\s(])(?:media|image|file|audio|voice|video|attachment|attachments|qqbot):|语音|录音|附件|文件|图片|截图|链接|翻唱|点歌|播放|识别|转写|撤回|下载|上传|视频|音频|识图|照片|动图|压缩包|转文字/i;
const REQUEST = /指令|任务|提醒|定时|查[下找看询查一]|帮[个忙我他她你咱看下]|麻烦|请[你问给把将看查帮发用写说读翻]|给我|替我|再来一|再发|发[给个张来下我]|做[个一下吧]|弄[个一下吧]|告诉我|看一?下|记住|记下来|翻译|总结|整理|分析|解释|处理一下|检查|验证|核实|确认一下|继续|批准|同意执行|别.{0,10}(?:了|再|闹|说|问|发)|不要|算了|停[下止]|等[等下]|打住|认真[点些]|说正事|说正经|别开玩笑|\b(?:please|fix|help|translate|check|stop|cancel|actually|instead)\b/i;
const CORRECTION = /补充|更正|纠正|改[成为下过一口]|不对|说错|写错|搞错|弄错|错了|我说的是|我的意思|我指的是|不是.{0,36}是|我(?:刚才)?说的[不就]|不是这|不是那|搞反了|反了吧|说反了|不是.{0,16}(?:换|改|要)|这里错|正确的是|我是说|刚才那条|以这[个条]为准|新版为准|转成|换成|切成|看错|听错|记错|理解错|认错了|不是叫你|别管|别动|先停|算错|少了一个|多了一个/;
const ACTION = /(?:^|[。!,:\s])(?:星野[, ]*)?(?:先|快|请|再|帮忙|麻烦你|能不能|重新|直接|现在|给我|帮我|替我|不要|别|就|把它)?(?:查|搜|找|改|修|删|写|读|切到|切换|生成|画|导出|重做|重来|停一下|关掉|关了|关闭|取消|撤销|退回|还原|重发|重试|保持|打开|执行|发一下|发出来|发来|发张|发图|发条|答复|回答|预约|定个|订个|开个|发起|转发|运行|帮忙|看下|看一眼|来看一下|算一下|算一算|截个图|看这个|记一下|记下|记得帮)/;
const SENSITIVE = /紧急|急事|很急|急用|救命|赶紧|马上|立刻|出事|急救|报警|危险|受伤|疼|难受|身体不舒服|医院|医生|医疗|吃药|生病|诊断|检查身体|手术|癌症|抑郁|焦虑|自[杀残]|轻生|不想活|去世|过世|离世|分手|失恋|离婚|裁员|失业|考试挂科|隐私|秘密|密码|秘钥|密钥|验证码|证件|身份证|住址|银行卡|转账|打款|欠钱|诈骗|骚扰|霸凌|威胁|家暴|律师|起诉|维权|性侵|未成年|(?:\d[\s-]*){7}|\b(?:emergency|urgent|password|suicide|medical)\b/i;
const BOUNDARY = /(?:别|不许|不要|不能|停止|不准|不想|不喜欢|禁止|不爱).{0,12}(?:玩笑|叫我|喊我|这么叫|起外号|损我|互损|逗我|吐槽我|调侃|玩梗|开涮|阴阳|提这|提以前|翻旧账)|我很认真|一点也不好笑|过分了/;
const normalize = s => typeof s === "string" ? s.slice(0,4096).normalize("NFKC").replace(/[\u200B-\u200F\u2060\uFEFF]/g,"").trim() : "";

export function classifyTurn(text) {
  const s = normalize(text);
  // 「好久没上线」 is a returning person's greeting. A real request to deploy still wins.
  const topic = s.replace(/(?:好久|很久|好多天|几天|一阵子|一个月|一周|半个月)没(?:有)?上线/g,"好久没来");
  return {
    task: !s || text.length > 4096 || TECH.test(topic) || MEDIA.test(s) || REQUEST.test(s) || CORRECTION.test(s) || BOUNDARY.test(s) || ACTION.test(s),
    question: QUESTION.test(s),
    sensitive: SENSITIVE.test(s),
  };
}

// A known topic can return after a pause. Never infer a preference, result, date or quote.
const TOPICS = [
  ["music", "音乐", /听歌|唱歌|音乐|歌单|专辑|演唱会|吉他|钢琴|首歌/],
  ["games", "游戏", /游戏|开黑|排位|打本|上分|通关|联机/],
  ["film", "影视", /电影|电视剧|追剧|看剧|动画片|追番/],
  ["books", "阅读", /看书|读书|小说|漫画|书店|图书馆/],
  ["coffee", "咖啡", /咖啡|拿铁|美式冰|冰美式/],
  ["food", "美食", /好吃|美食|烧烤|火锅|蛋糕|烘焙|奶茶|做饭/],
  ["plants", "植物", /种花|浇花|盆栽|多肉|阳台的花/],
  ["travel", "出游", /旅游|旅行|出游|露营|徒步|爬山/],
  ["sport", "运动", /打球|踢球|篮球|网球|跑步|骑车|骑行|健身/],
  ["pets", "小动物", /我家[的那只]*[猫狗]|猫咪|猫猫|狗狗|养猫|养狗|小猫咪|小狗/],
];
const recent = (at, now, max) => Number.isSafeInteger(at) && at >= 0 && at <= now && now - at <= max;
const count = n => Number.isSafeInteger(n) && n >= 0 ? Math.min(n, 999) : 0;

function recall(state, previous, text, now, offer) {
  const topics = {};
  let picked = false;
  for (const [key,label,pattern] of TOPICS) {
    const at = previous?.[key];
    if (recent(at,now,14*DAY)) topics[key] = at;
    if (!pattern.test(text)) continue;
    if (!picked && key in topics && now-at >= 20*MIN) {
      offer("recall","再次聊到"+label,`对方在这里又提到${label}。顺口接一下即可，不编造上次的细节、喜好或结果。`);
      picked = true;
    }
    topics[key] = now;
  }
  if (Object.keys(topics).length) state.topics = topics;
}

const FEELINGS = {
  warm: ["刚收到夸奖", "刚被夸过，语气可以有点小得意。别索要更多夸奖。"],
  teased: ["之前被轻轻调侃", "熟人间可以装作还在小声嘀咕，一笔带过，不翻旧账、不回骂。"],
  soft: ["对方刚提到疲惫", "语气放轻，留点空间。不要追问或给对方下判断。"],
};
function feeling(state, prev, text, now, duration, familiar, directed, offer) {
  let id = "";
  if (/抱歉|对不起|开玩笑的|逗你的|和好|没关系了|不累了|好了没事|我没事/.test(text)) return;
  if (/(?:我|今天|最近|真的|太|好|很|有点).{0,5}(?:累|疲惫|没精神|烦躁|心烦)|忙了一天/.test(text)) id="soft";
  else if (directed && /^(?:@?(?:星野|小星野)[,，! ]*)?(?:你|星野)(?:也|还|可|真的|真|好|太|有点|有够|是|这么|个)*(?:厉害|棒|聪明|可爱|贴心|靠谱|机灵|能干|有才|会说话)|^夸夸你/.test(text)) id="warm";
  else if (directed && familiar && /^(?:@?星野[,，! ]*)?(?:你|星野)(?:也|还|可|真的|真|好|太|有点|有够|是|这么|个)*(?:笨|傻|小笨蛋|笨蛋|呆)/.test(text)) id="teased";
  if (id) state.tone = {id,at:now};
  else if (typeof prev?.id === "string" && Object.hasOwn(FEELINGS,prev.id) && recent(prev.at,now,duration-1)) {
    if (prev.id === "teased" && !familiar) return;
    state.tone = { id:prev.id, at:prev.at };
    const [reason,hint] = FEELINGS[prev.id];
    offer("emotion",reason, now-prev.at > duration/2 ? "之前的情绪快过去了，只略微"+(prev.id==="soft" ? "放轻语气。" : "带点俏皮，别提旧事。") : hint);
  }
}

const TONES = {
  new: "礼貌、轻松，不给对方乱起昵称，不假装很熟。",
  friend: "像熟人一样自然接话，不用刻意套近乎或装作记得细节。",
  banter: "双方都在玩梗时可以轻轻接梗，别拿对方的隐私或短处开玩笑。",
  tech: "按技术搭子的习惯，简洁直说，不用行话卖弄。",
};
function life(nook,now,offer) {
  if (!nook || !recent(nook.at,now,2*60*MIN) || Math.floor((nook.at+480*MIN)/DAY)!==Math.floor((now+480*MIN)/DAY)) return;
  if (nook.sleeping === true) return offer("nook","小窝正在休息","小窝里的星野在打盹，接话可以带点刚睡醒的慵懒，不必解释。");
  if (now-nook.at < 15*MIN) {
    const cues = {
      pet: ["小窝摸头","可以像刚被摸过头一样软乎乎地接话，不用重复描述动作。"],
      feed: ["小窝投喂","可以带一点吃到小鱼干后的满足感，别把话题硬拐到吃的。"],
      read: ["小窝读书","可以带点从书页间抬起头的安静感，不编造书名或内容。"],
      play: ["小窝陪玩","可以轻快一点，像刚追完毛线球，不用刻意卖萌。"],
      wake: ["小窝醒来","可以带一点刚醒的迷糊，仍然接住对方的话。"],
    };
    if (typeof nook.last === "string" && Object.hasOwn(cues,nook.last)) return offer("nook",...cues[nook.last]);
  }
  if (nook.period === "night" && nook.moodId === "sleepy") offer("nook","小窝夜深","小窝已入夜，语气可以轻一点。不催对方睡觉。");
}

export function planConversation({ text, now, state:prev, relationship, owner, kind, addressed, nook, enabled, tracking=enabled, emotionMinutes=20 }={}) {
  const state = {}, hints = [];
  const manual = typeof relationship==="string" && Object.hasOwn(TONES,relationship);
  if (!Number.isSafeInteger(now) || now<0 || !["group","private"].includes(kind)) return {state,hints,relationship:"new"};
  const allowed = key => tracking?.[key] === true;
  function offer(key,reason,text) {
    if (allowed(key) && enabled?.[key] === true) hints.push({key,reason,text});
  }
  const guard = classifyTurn(text), body = normalize(text), boundary = BOUNDARY.test(body);
  const protectedTurn = guard.task || guard.sensitive || guard.question;
  let mode = "new";
  if (allowed("relationship")) {
    const prior=prev?.bond, current=recent(prior?.at,now,30*DAY);
    const bond = current ? {at:prior.at, days:count(prior.days), turns:count(prior.turns)} : {at:now,days:0,turns:0};
    if (prior?.reserved === true || boundary) bond.reserved=true;
    if (!protectedTurn && (!current || now-bond.at >= MIN)) {
      if (!current || Math.floor((bond.at+480*MIN)/DAY) !== Math.floor((now+480*MIN)/DAY)) bond.days=Math.min(999,bond.days+1);
      bond.turns=Math.min(999,bond.turns+1);
      bond.at=now;
    }
    if (current || bond.turns || bond.reserved) state.bond=bond;
    mode = bond.reserved ? "new" : manual ? relationship : (bond.days>=2 && bond.turns>=4 ? "friend" : "new");
    if (!protectedTurn) offer("relationship",bond.reserved ? "尊重称呼和玩笑边界" : manual ? "手动选择相处方式" : mode==="friend" ? "多日自然交流" : "还在熟悉",TONES[mode]);
  }
  if (allowed("recall") && !boundary) recall(state,prev?.topics,protectedTurn ? "" : body,now,offer);
  const duration=Math.max(0,Math.min(1440,Number.isFinite(emotionMinutes) ? emotionMinutes : 20))*MIN;
  if (allowed("emotion") && duration && !boundary && !guard.sensitive && !guard.task) {
    const silent = guard.question ? () => {} : offer;
    const directed = kind==="private" || addressed===true || /^@?(?:小?星野)/.test(body);
    feeling(state,prev?.tone,guard.question ? "" : body,now,duration,mode==="banter" || mode==="friend",directed,silent);
  }
  if (!protectedTurn) {
    if (owner===true && kind==="private" && allowed("nook")) life(nook,now,offer);
    offer("style","日常闲聊","若需要回复，像在 QQ 里随口接话。省去客服式开场和兜底邀约，不硬反问，不句句加喵。");
  }
  return {state,relationship:mode,hints};
}

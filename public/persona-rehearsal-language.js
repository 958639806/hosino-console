// Text recognizers for the local preview. Keep in sync with the public QQ conversation rules.
// Test strings are analyzed locally. No gateway runtime, prompts or storage.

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

const ownName=/^@?小?星野(?:[，,、:：\s！!]|$|以后|叫我|别|我|先|不用|不想|可以|不要|猜拳)/u;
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

const CJK=/^[小大阿老白黑红蓝橙黄青绿紫灰银金粉暖凉冰茶甜糖奶咖米饭丸团子果桃梅梨李杏柠檬桔橘草莓可乐布丁芋圆花朵樱枝叶木林森竹海山川石沙风雪雨云雾晴霜露虹阳星月日夜晨曦光空天秋冬春夏晚夕辰北南西东河水溪泉润泽然安宁平静思念清羽真美芽玖九七宝贝豆猫犬狗兔鱼鲸鸟虎龙狐猪熊鹿鼠鹅鸭鸽龟虾球萌呆软绵棉毛饼干蛋包糕枫铃音笑悦明亮强伟华杰峰辉博洋鹏超轩航斌凯涛涵宇文欣鑫秀丽娜敏芳玲娟艳慧佳嘉俊楠浩晓兰燕萍怡诗若彤瑶希越玉梦璃莲一二三四五六八十零苏沐逸婉潇浅榴芒椒香芙绒糯汽泡棋艺悠多点乖杨张陈刘王周吴徐孙郑胡何高陆沈江秦顾傅宋唐许温方谢洛初墨懒斑班璐琳柚淼喵汪酱君崽野漫世雷妮绫元新缘酥翠灵鹤雅依影珍颖瓜皮赤仔枣正蝶菲儿扬湖无满蕊灯姐哥弟妹馒头]{1,4}$/u;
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

export function parseRps(text,kind,addressed,playing) {
  if (typeof text!=="string" || text.length>64 || /[\u0000-\u001f\u007f\u2028\u2029]/u.test(text)) return;
  const line = text.trim().replace(/[！!。~～]{1,2}$/u,"").trimEnd();
  const body = line.replace(/^(?:[@＠]?小?星野)[ ,，:：、　]*/u,"");
  const follow = /^我出[ 　]*(石头|剪刀|布)$/u.exec(body);
  if (playing && follow) return {move:follow[1]};
  if (kind==="group" && addressed!==true && body===line) return;
  if (body==="清空猜拳战绩") return {action:"clear"};
  if (/^(?:查看)?猜拳战绩$/u.test(body)) return {action:"show"};
  if (/^(?:来(?:一局)?|玩)?猜拳$/u.test(body)) return {action:"start"};
  const turn = /^猜拳[ ,，:：、　]*我出[ 　]*(石头|剪刀|布)$/u.exec(body);
  if (turn) return {move:turn[1]};
}

const ack=/^(?:嗯{1,2}|好[的哒啦吧]?|行[吧啊]?|知道啦|收到|晚安[啦啊]?|拜拜|回见|ok|好梦|下次聊|再见)[.。!！~～…]{0,3}$/i;
const bye=/^(?:(?:那|我|我先|你|快|好啦|好|嗯|行|先|去|早点|也|呀|啦|吧|咯|啊|了|[~～，,、 。!.！]){0,12}(?:睡觉|睡了|休息|晚安|先走了|下线|明天见|回头聊|好梦|再见|拜拜|回见|去洗澡|不聊了|下次聊|忙去)(?:[呀啦吧咯啊了哟呢哦~～，,、 。!.！]|喵|先|早点|好梦|明天见|晚安|回见|去吧){0,12})$/;
const casualPlan=/(?:想|打算|准备|决定|今晚|晚上|明天|下午|周末|要不|打游戏|去吃|去看|去喝|去玩|喜欢|打球|我在|我刚)/;
const correction=/^(?:啊不|哦不|噢不|不对|说错了|打错了|等等|改成|换成|我是说|我指的是|还是|算了)[，,。.！!、\s]*(.{1,72})$/;

function amendment(text) {
  const m=correction.exec(text);
  if (!m || guarded(m[1]) || !/[\p{L}\d]/u.test(m[1]) || /[@<>/\r\n]/.test(text)) return false;
  return true;
}

function guarded(text) { const c=classifyTurn(text); return c.task||c.question||c.sensitive; }

const CODEISH = /(```|Traceback|Exception|\bERR[_!]|\berror\b|\bat [\w.$<>]+ \(|^\s*\$ |\bsudo\b|\bnpm\b|\bpip\b|systemctl|journalctl|\.(js|mjs|py|json|ts|sh|conf)\b|\{\s*"[\w-]+"\s*:)/im;
const SELF_HARM = /(想死|不想活|自杀|轻生|活着没意思|结束生命)/;
const norm = (x) => String(x || "").replace(/\s+/g, "").toLowerCase();
const hit = (text, list) => (Array.isArray(list) ? list : []).find((k) => k && norm(text).includes(norm(k)));
const inHours = (h, a, b) => (a === b ? false : a < b ? h >= a && h < b : h >= a || h < b);

const MORNING_MAX = 30, MORNING_POS = 3;
const MORNING_BAD_BEFORE = /(太|好|起|迟|提|趁|最|很|挺|真|也|还|这么|那么|不|过|较|更|越|要|得|的|就|那|这)$/;
const MORNING_BAD_AFTER_HAO = /^(累|困|冷|热|烦|难|忙|饿|晒|多|像|久|吗)/;
const MORNING_BAD_AFTER = /^(点|就|已|晚|餐|饭|退|期|知|高|熟|些|恋|睡|起|班|课|上(?!好(?!累|困|冷|热|烦|难|忙|饿|晒|多|像|久|吗))|日|产|操|市|年|晨跑|茶)/;
export function isMorningGreeting(text, keywords, maxLen = MORNING_MAX) {
  try {
    let tx = String(text || "").trim().replace(/^(\s*(@\S+|<@!?\w+>|\[CQ:at[^\]]*\])\s*)+/i, "").replace(/^[^\p{L}\p{N}]+/u, "");
    if (!tx || [...tx].length > maxLen) return false;
    const n = norm(tx);
    for (const k0 of Array.isArray(keywords) ? keywords : []) {
      const k = norm(k0); if (!k) continue;
      if (/^[a-z]/.test(k)) { if (n.startsWith(k) || n.startsWith("good" + k)) return true; continue; }
      let i = n.indexOf(k);
      while (i >= 0 && i <= MORNING_POS) {
        const before = n.slice(0, i), after = n.slice(i + k.length);
        const okBefore = !(/^早(啊|呀|哇)?$/.test(k) && MORNING_BAD_BEFORE.test(before)); /* 只对单个「早」这类有歧义的词看前一个字；早安/早上好不看 */
        const okAfter = !(k.endsWith("早") && MORNING_BAD_AFTER.test(after)) && !(k.endsWith("好") && MORNING_BAD_AFTER_HAO.test(after));
        if (okBefore && okAfter) return true;
        i = n.indexOf(k, i + 1);
      }
    }
  } catch {}
  return false;
}

const ventOnly=text=>/^(?:@?星野[，,、 ]*)?(?:我)?(?:只想吐槽|想吐槽一下|只是想说说)[，,、 ]*(?:你)?(?:先)?(?:别|不用|不要)(?:给我|给|提)?(?:建议|支招|讲道理|分析|出主意)[。!！~～ ]*$/u.test(text);

const selective=/^(?:你俩|你们俩|大家先|各位|小[^\s，,]{1,3}[，,]|老[^\s，,]{1,3}[，,])/;

export { TOPICS, stop, restart, oneLine, safeName, grant, revoke, forgetTaste, tastes, plan, progress, topics,
  vent, advice, lastWords, ack, bye, casualPlan, amendment, CODEISH, SELF_HARM, norm, hit, inHours, ventOnly, selective };

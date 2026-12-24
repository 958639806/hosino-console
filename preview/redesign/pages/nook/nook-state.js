const DAY = 86_400_000, SGT = 8 * 3_600_000, KEEP = 90, KEY = "hs-nook";
const dateOf = ms => new Date(ms + SGT).toISOString().slice(0, 10);
function periodOf(ms) {
  const h = new Date(ms + SGT).getUTCHours();
  return h < 5 || h >= 19 ? "night" : h < 11 ? "morning" : h < 17 ? "day" : "dusk";
}
const outfits = ["pink", "blue", "mint"];
const counts = () => ({ pet: 0, feed: 0, play: 0, read: 0, sleep: 0 });
const touches = Object.keys(counts());
const actions = [...touches, "visit", "wake", "outfit", "lamp", "note"];
const awards = [
  ["visit", "初次见面", "第一次来小窝看星野", 1],
  ["pet", "摸摸脑袋", "累计摸头 10 次", 10],
  ["feed", "小鱼干大户", "累计投喂 10 次", 10],
  ["play", "玩心未泯", "累计陪玩 5 次", 5],
  ["read", "睡前故事", "累计读书 3 次", 3],
  ["outfit", "百变星野", "穿过全部 3 种颜色的衣服", 3],
  ["note", "纸短情长", "在日记里留下第一句话", 1],
  ["streak", "七日之约", "连续 7 天来小窝", 7],
  ["night", "晚安好梦", "在夜里哄星野睡一次觉", 1],
];
const error = (http, message) => Object.assign(new Error(message), { http, status: http });
const validCount = x => Number.isSafeInteger(x) && x >= 0;
const isRecord = x => x && typeof x === "object" && !Array.isArray(x);
const validNote = x => typeof x === "string" && x.length <= 400 && [...x].length <= 200;
const validCounts = row => isRecord(row) && touches.every(k => validCount(row[k]));
function validState(s) {
  return s?.version === 1 && validCount(s.revision) && outfits.includes(s.outfit) && typeof s.lamp === "boolean"
    && Array.isArray(s.worn) && s.worn.length <= outfits.length && s.worn.every(v => outfits.includes(v))
    && isRecord(s.unlocked) && Object.values(s.unlocked).every(validCount)
    && validCounts(s.stats) && validCount(s.stats.visits) && validCount(s.stats.streak)
    && validCounts(s.today) && typeof s.today.sleeping === "boolean" && actions.includes(s.today.last)
    && ["chats", "grudges"].every(k => s.today[k] === null || validCount(s.today[k]))
    && Array.isArray(s.diary) && s.diary.length > 0 && s.diary.length <= KEEP
    && s.diary.every((d, i) => /^\d{4}-\d{2}-\d{2}$/.test(d?.date) && (i === 0 || s.diary[i - 1].date > d.date)
      && validNote(d.note) && typeof d.title === "string" && typeof d.text === "string"
      && validCount(d.mood?.score) && d.mood.score <= 100 && ["id", "label", "reason"].every(k => typeof d.mood[k] === "string"));
}

function moodOf(today, period) {
  const { pet, feed, play, read, sleeping, chats, grudges } = today;
  const warmth = Math.min(pet, 3) * 8 + Math.min(feed, 2) * 8 + Math.min(play, 2) * 10 + Math.min(read, 2) * 6;
  const score = Math.min(100, 60 + warmth + Math.min(chats ?? 0, 3) * 4 - Math.min(grudges ?? 0, 3) * 10);
  const mood = (id, label, reason) => ({ id, label, score, reason });
  if (sleeping) return mood("asleep", "熟睡", "你哄我睡着了，尾巴也收好啦。");
  if (grudges && score < 55) return mood("grudge", "记仇", `今天有点记仇，记仇本上有 ${grudges} 条。`);
  if (score < 55) return mood("sulky", "闹别扭", `今天小本本上多了 ${grudges} 笔，我还想再被哄一会儿。`);
  if (score >= 85) return mood("excited", "雀跃", "今天能和你一起玩这么久，耳朵都竖起来了！");
  if (warmth) {
    const why = { pet: "刚才摸头的温度还留在耳朵尖上。", feed: "吃到你给的小鱼干啦。", play: "和你玩了一会儿，尾巴一直在晃。", read: "还想听你把下一页也念给我听。" };
    return mood("happy", "开心", why[today.last] || "今天有你陪着，心里暖洋洋的。");
  }
  if (chats) return mood("happy", "开心", `今天有 ${chats} 个群聊热闹起来了。`);
  if (period === "night") return mood("sleepy", "困困", "天已经黑了，想找个暖和的地方窝着。");
  return mood("calm", "平静", "我在窗边给你留了个位置。");
}
function diaryEntry(date, today, mood, note, period) {
  const { pet, feed, play, read, sleeping, chats, grudges } = today;
  const lines = [];
  if (chats) lines.push(`今天有 ${chats} 个群聊传来动静。`);
  if (grudges) lines.push(`小本本又添了 ${grudges} 笔，先把它合起来吧。`);
  if (pet) lines.push(pet === 1 ? "你伸手的时候，我偷偷把脑袋往上顶了一点。" : `今天被你摸了 ${pet} 次头，刘海都有点乱了。`);
  if (feed) lines.push("小鱼干吃完了，爪子上还留着一点香味。");
  if (play) lines.push("陪你玩的时候，连尾巴也忙得停不下来。");
  if (read) lines.push("你读过的那几页，我用一根粉色的线做了记号。");
  if (note) lines.push("你留的那句话，我夹在了今天这一页。");
  if (sleeping) lines.push("被角掖好了，剩下的事，明天再写。");
  if (!lines.length) lines.push({
    morning: "早呀。今天的第一件小事，是把窗帘拉开一点，看看你来了没有。",
    day: "你来啦。我把靠窗的软垫挪了挪，刚好能坐下两个人。",
    dusk: "窗边的光快要收起来了。还好在天黑之前，见到了你。",
    night: "我听见你来了。刚好还没睡，陪我坐一小会儿吧。",
  }[period]);
  const title = sleeping ? "梦里再见" : read ? "留在书页里的声音" : play ? "尾巴忙了好一会儿"
    : feed ? "小鱼干的香气" : pet ? "耳朵尖上的温度" : note ? "一张小纸条" : { morning: "早安，窗边", day: "留给你的位置", dusk: "天黑以前", night: "晚一点再睡" }[period];
  return { date, title, text: lines.join(""), note, mood };
}
function achievements(s, sleptAtNight = false) {
  const progress = { ...s.stats, visit: s.stats.visits, outfit: s.worn.length,
    note: Number(Boolean(s.diary[0]?.note)), night: Number(sleptAtNight) };
  return awards.map(([id, title, description, target]) => {
    const unlockedAt = s.unlocked[id] ?? null;
    return { id, title, description, target, progress: unlockedAt != null ? target : Math.min(target, progress[id] || 0),
      unlocked: unlockedAt != null, unlockedAt };
  });
}
function validate(b) {
  if (!isRecord(b) || !actions.includes(b.action)) throw error(400, "未知的小窝操作");
  if (b.action === "outfit" && !outfits.includes(b.outfit)) throw error(400, "请选一种已有的衣服颜色");
  if (b.action === "lamp" && typeof b.lamp !== "boolean") throw error(400, "请指定小灯的开关状态");
  if (b.action === "note" && !validNote(b.note)) throw error(400, "留言最多 200 个字");
}

function past(date, title, text, note, mood) {
  return { date, title, text, note, mood };
}
function seed(now) {
  const at = now(), day = n => dateOf(at - n * DAY);
  const stamp = n => at - n * DAY;
  return {
    version: 1, revision: 18, outfit: "pink", lamp: true, worn: ["pink", "blue"],
    unlocked: { visit: stamp(56), pet: stamp(43), play: stamp(2), note: stamp(53), night: stamp(46) },
    stats: { visits: 36, streak: 1, pet: 23, feed: 7, play: 5, read: 2, sleep: 4 },
    today: { ...counts(), sleeping: false, last: "visit", chats: 3, grudges: 3 },
    diary: [
      past(day(1), "尾巴忙了好一会儿", "今天有 3 个群聊传来动静。小鱼干吃完了，爪子上还留着一点香味。陪你玩的时候，连尾巴也忙得停不下来。", "明天降温，记得关窗。", { id: "excited", label: "雀跃", score: 88, reason: "和你玩了这么久，耳朵都竖起来了。" }),
      past(day(3), "留在书页里的声音", "今天有 4 个群聊传来动静。你读过的那几页，我用一根粉色的线做了记号。", "", { id: "happy", label: "开心", score: 78, reason: "还想听你把下一页也念给我听。" }),
      past(day(5), "留给你的位置", "小本本又添了 2 笔，先把它合起来吧。", "", { id: "sulky", label: "闹别扭", score: 40, reason: "小本本上多了 2 笔，还想再被哄一会儿。" }),
      past(day(6), "一张小纸条", "今天有 3 个群聊传来动静。你留的那句话，我夹在了今天这一页。", "上线顺利，今天早点睡。", { id: "happy", label: "开心", score: 72, reason: "今天有 3 个群聊热闹起来了。" }),
      past(day(8), "年糕又闯祸了", "小满说年糕把第二根耳机线咬断了。我把这件事记下来，免得下次又当成新鲜事讲。", "", { id: "happy", label: "开心", score: 70, reason: "听完这个故事，尾巴一直在晃。" }),
      past(day(9), "天黑以前", "窗边的光快要收起来了。还好在天黑之前，见到了你。", "", { id: "calm", label: "平静", score: 60, reason: "在窗边给你留了个位置。" }),
      past(day(12), "一月的电影", "小满又问了一遍要不要一起去看电影。我把日期圈起来，免得谁再忘。", "", { id: "happy", label: "开心", score: 74, reason: "想到能一起出门，耳朵就竖起来了。" }),
      past(day(14), "窗边的软垫", "今天把靠窗的软垫晒了一下午。你来的时候，刚好还留着一点太阳的味道。", "", { id: "calm", label: "平静", score: 64, reason: "软垫分你一半，刚好坐下。" }),
      past(day(16), "热可可凉了", "本来想等你一起喝，结果自己先喝完了。杯子还热着，下次给你留一口。", "周末如果下雨，就改在家里待着。", { id: "happy", label: "开心", score: 76, reason: "喝到热可可，爪子都暖了。" }),
      past(day(20), "雨停以后", "雨停的时候，窗台上积了一小滩水。我用纸巾吸干，怕你进来踩到。", "", { id: "calm", label: "平静", score: 58, reason: "雨停了，想听你讲今天的事。" }),
      past(day(24), "第一场像样的冷", "今天风从窗缝钻进来。我把毯子拖到书桌边，等你来的时候好盖上。", "", { id: "sleepy", label: "困困", score: 52, reason: "天冷了，想找个暖和的地方窝着。" }),
      past(day(32), "书架最上层", "把你上次念过的那本书放回最上层。书签还夹着，没有换页。", "", { id: "happy", label: "开心", score: 68, reason: "还想听你把下一页也念给我听。" }),
      past(day(39), "夜宵只点微辣", "北北上次点错了辣度，喝了两瓶牛奶。我把这件事写进小本本，免得再点错。", "", { id: "sulky", label: "闹别扭", score: 44, reason: "小本本上又多了一笔。" }),
      past(day(46), "夜里留一盏灯", "你走以后我没有马上关灯。灯还亮着，房间就不那么空。", "", { id: "calm", label: "平静", score: 62, reason: "灯还亮着，位置也还在。" }),
      past(day(56), "第一次见面", "今天你第一次推开小窝的门。我把靠窗的位置让出来，假装自己一点都不紧张。", "", { id: "happy", label: "开心", score: 66, reason: "第一次见到你，耳朵都不知道往哪放。" }),
    ],
  };
}

export function quietLeftMs(now = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(now)).map(x => [x.type, +x.value]));
  const m = (p.hour % 24) * 60 + p.minute, a = 21 * 60 + 55, b = 22 * 60 + 10;
  if (m < a || m > b) return 0;
  return ((b - m + 1) * 60 - p.second) * 1000;
}

export function createNookService({ now = Date.now } = {}) {
  function load() {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (!raw) return seed(now);
      const state = JSON.parse(raw);
      if (!validState(state)) throw new Error();
      let dirty = false;
      if (state.today?.chats === 6 && !state.today.grudges) { state.today.chats = 3; state.today.grudges = 3; dirty = true; }
      for (const d of state.diary) {
        if (typeof d.text === "string" && d.text.includes("今天有 6 个群聊")) {
          d.text = d.text.replaceAll("今天有 6 个群聊", "今天有 3 个群聊");
          dirty = true;
        }
      }
      if (dirty) save(state);
      return state;
    } catch {
      return seed(now);
    }
  }
  function save(state) {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  }
  function run(b) {
    const at = now(), date = dateOf(at), period = periodOf(at), s = load();
    const head = s.diary[0], fresh = head?.date !== date;
    const t = fresh ? { ...counts(), sleeping: false, last: "visit", chats: 3, grudges: 3 } : s.today;
    let note = fresh ? "" : head.note;
    const a = b?.action;
    let changed = false, sleptAtNight = false;
    if (b) {
      if (head?.date > date) throw error(409, "小窝日期早于上次记录，请检查系统时间");
      if (a === "note" && "date" in b && b.date !== date)
        throw error(409, "已经是新的一天，请刷新后再留言");
      if (a === "note" && "previousNote" in b && b.previousNote !== note)
        throw error(409, "这页的留言已经改过，请刷新后再保存");
      if (fresh) {
        s.stats.visits++;
        s.stats.streak = head?.date === dateOf(at - DAY) ? s.stats.streak + 1 : 1;
        s.today = t;
        if (!s.worn.includes(s.outfit)) s.worn.push(s.outfit);
        changed = true;
      }
      if (touches.includes(a) && !(a === "sleep" && t.sleeping)) {
        t[a]++; s.stats[a]++; t.sleeping = a === "sleep"; t.last = a; changed = true;
        sleptAtNight = a === "sleep" && period === "night";
      } else if (a === "wake" && t.sleeping) {
        t.sleeping = false; t.last = a; changed = true;
      } else if (a === "outfit" && b.outfit !== s.outfit) {
        s.outfit = b.outfit; if (!s.worn.includes(s.outfit)) s.worn.push(s.outfit);
        changed = true;
      } else if (a === "lamp" && b.lamp !== s.lamp) {
        s.lamp = b.lamp; changed = true;
      } else if (a === "note" && b.note.trim() !== note) {
        note = b.note.trim(); changed = true;
      }
    }
    const mood = moodOf(t, period);
    if (!fresh || b) {
      const entry = diaryEntry(date, t, mood, note, period);
      if (fresh) s.diary.unshift(entry); else s.diary[0] = entry;
      s.diary.length = Math.min(KEEP, s.diary.length);
    }
    if (b && changed) {
      for (const award of achievements(s, sleptAtNight)) {
        if (!award.unlocked && award.progress >= award.target) s.unlocked[award.id] = at;
      }
      s.revision++;
      save(s);
    } else if (!sessionStorage.getItem(KEY) && s.diary.length) {
      save(s);
    }
    const history = Array.from({ length: 7 }, (_, i) => {
      const d = dateOf(at - (6 - i) * DAY), m = s.diary.find(e => e.date === d)?.mood;
      return { date: d, score: m?.score ?? null, label: m?.label ?? "", reason: m?.reason ?? "" };
    });
    const st = s.stats;
    const affection = Math.min(100, st.visits * 2 + st.pet + st.feed * 2 + st.play * 3 + st.read * 3 + st.sleep);
    if (fresh && !b && head?.date !== dateOf(at - DAY)) st.streak = 0;
    const stats = { ...st, affection, level: 1 + Math.floor(affection / 20) };
    const { pet, feed, play, read, sleep, chats, grudges } = t;
    return { date, now: at, period, outfit: s.outfit, lamp: s.lamp, sleeping: t.sleeping, mood, stats,
      today: { pet, feed, play, read, sleep, chats, grudges }, diary: s.diary, history, achievements: achievements(s), revision: s.revision };
  }
  return { get: () => run(null), action: b => { validate(b); return run(b); } };
}

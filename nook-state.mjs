// 星野的小窝。一个控制台进程只有一个主人。只观察现有统计，不请求网关或模型。
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const DAY = 86_400_000, SGT = 8 * 3_600_000, KEEP = 90;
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
const error = (http, message) => Object.assign(new Error(message), { http });
const validCount = x => Number.isSafeInteger(x) && x >= 0;
const isRecord = x => x && typeof x === "object" && !Array.isArray(x);
const validNote = x => typeof x === "string" && x.length <= 400 && [...x].length <= 200;

// Use only timestamps already fetched by the overview. Keep no person, group, text or transcript.
function onDay(value, now) {
  const ms = typeof value === "number" ? (value < 1e12 ? value * 1000 : value)
    : typeof value === "string" ? Date.parse(value) : NaN;
  return ms <= now && ms >= Math.floor((now + SGT) / DAY) * DAY - SGT;
}
export function createNookSignals(now = Date.now) {
  const latest = {};
  function observe(key, list, count) {
    const at = now();
    try {
      const value = list.reduce((total, row) => total + count(row, at), 0);
      latest[key] = { at, value };
    } catch { delete latest[key]; } // 缺失或部分失败不等于观察到了零条。
  }
  function read(key, at) {
    const s = latest[key];
    return s && at >= s.at && at - s.at <= 300_000 && dateOf(at) === dateOf(s.at) ? s.value : null;
  }
  return {
    groups(rows) {
      observe("chats", rows, (g, at) => Number(g.people.some(p => onDay(p.lastAt, at))));
    },
    grudges(people) {
      observe("grudges", isRecord(people) ? Object.values(people) : null,
        (p, at) => p.entries.reduce((n, entry) => n + Number(onDay(entry.at, at)), 0));
    },
    read: at => ({ chats: read("chats", at), grudges: read("grudges", at) }),
  };
}

function initial() {
  return { version: 1, revision: 0, outfit: "pink", lamp: false, worn: [], unlocked: {},
    stats: { visits: 0, streak: 0, ...counts() }, today: null, diary: [] };
}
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
function load(file) {
  try {
    if (fs.statSync(file).size > 512 * 1024) throw new Error();
    const state = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!validState(state)) throw new Error();
    return state;
  } catch (e) {
    if (e.code === "ENOENT") return initial();
    throw error(503, "小窝记录暂时无法读取，已保留原文件");
  }
}
function save(file, state) {
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
  } catch {
    try { fs.unlinkSync(tmp); } catch {}
    throw error(503, "小窝记录保存失败，请稍后重试");
  }
}

function moodOf(today, period) {
  const { pet, feed, play, read, sleeping, chats, grudges } = today;
  const warmth = Math.min(pet, 3) * 8 + Math.min(feed, 2) * 8 + Math.min(play, 2) * 10 + Math.min(read, 2) * 6;
  const score = Math.min(100, 60 + warmth + Math.min(chats ?? 0, 3) * 4 - Math.min(grudges ?? 0, 3) * 10);
  const mood = (id, label, reason) => ({ id, label, score, reason });
  if (sleeping) return mood("asleep", "熟睡", "你哄我睡着了，尾巴也收好啦。");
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

export function createNookService({ file, now = Date.now, signals = createNookSignals(now) }) {
  // No await between read and rename. Requests in this single-process service cannot lose an increment.
  function run(b) {
    const at = now(), date = dateOf(at), period = periodOf(at), s = load(file);
    const head = s.diary[0], fresh = head?.date !== date;
    const t = fresh ? { ...counts(), sleeping: false, last: "visit", chats: null, grudges: null } : s.today;
    let note = fresh ? "" : head.note;
    const a = b?.action;
    let changed = false, sleptAtNight = false;
    // Remember the last successful aggregate for this day. A cold cache is not evidence of zero activity.
    const observed = signals.read(at);
    for (const key of ["chats", "grudges"]) {
      if (validCount(observed[key]) && observed[key] !== t[key]) { t[key] = observed[key]; changed = true; }
    }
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
    // Render today's entry even on GET, without saving to disk or fabricating an unvisited date.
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
      save(file, s);
    }
    const history = Array.from({ length: 7 }, (_, i) => {
      const date = dateOf(at - (6 - i) * DAY), m = s.diary.find(e => e.date === date)?.mood;
      return { date, score: m?.score ?? null, label: m?.label ?? "", reason: m?.reason ?? "" };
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

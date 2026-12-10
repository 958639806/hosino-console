// 今日星野心情卡：用记仇本记账时间和互动统计上次聊天时间，拼一句「今天」的心情。只展示，不改任何数据。

const SG_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" });

export const MOOD_TEXT = {
  loading: "正在看看她今天的心情…",
  failed: "心情神秘。",
  grudge: "今天有点记仇，小本本多了一笔。",
  chatted: "今天有人来陪她聊过。",
  quiet: "今天挺安静。",
};

export function singaporeDay(ms) {
  return SG_DAY.format(new Date(ms));
}

// 与 app.js 的 toMs 一致：null 忽略；数字 < 1e12 视为秒；字符串 Date.parse。
const toMs = t => t == null ? null : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);

function isOnDay(t, day) {
  const ms = toMs(t);
  return ms != null && Number.isFinite(ms) && singaporeDay(ms) === day;
}

function nowMs(now) {
  if (now == null) return Date.now();
  if (now instanceof Date) return now.getTime();
  return toMs(now);
}

const list = x => Array.isArray(x) ? x : [];

export function todayMoodLine({ loading, grudgesFailed, interactionsFailed, grudges, interactions, now } = {}) {
  if (loading) return MOOD_TEXT.loading;
  if (grudgesFailed || interactionsFailed) return MOOD_TEXT.failed;
  const day = singaporeDay(nowMs(now));
  const grudgeToday = list(grudges?.people).some(p => list(p?.entries).some(e => isOnDay(e?.at, day)));
  if (grudgeToday) return MOOD_TEXT.grudge;
  const chattedToday = list(interactions?.groups).some(g => list(g?.people).some(p => isOnDay(p?.lastAt, day)));
  if (chattedToday) return MOOD_TEXT.chatted;
  return MOOD_TEXT.quiet;
}

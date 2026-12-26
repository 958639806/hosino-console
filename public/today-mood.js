// 今日星野心情卡：用记仇本记账时间和互动统计上次聊天时间，拼一句「今天」的心情。只展示，不改任何数据。

const SG_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" });

export const MOOD_TEXT = {
  loading: "正在看看她今天的心情…",
  failed: "心情神秘。",
  grudge: "今天有点记仇，小本本多了一笔。",
  chatted: "今天有人来陪她聊过。",
  quiet: "今天挺安静。",
  partial: "有些群的互动统计暂时读不到。",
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
  if (interactions && (!Array.isArray(interactions.groups) ||
      interactions.groups.some(g => g?.error || !Array.isArray(g?.people)))) return MOOD_TEXT.partial;
  return MOOD_TEXT.quiet;
}

// Interactions may read several QQ histories. Sample only a visible, connected view,
// in one pass per minute, with a separate wake at Singapore midnight.
export function watchMood(view, api, render, { now=Date.now, doc=document, schedule=setTimeout, cancel=clearTimeout }={}) {
  const DAY=86400000, off=8*3600000, interval=60000;
  let handle, lastAt=null, busy=false, paused=false, ended=false, pending=false, epoch=0;
  const visible=()=>!ended&&!paused&&view.isConnected&&!doc.hidden;
  function queue() {
    cancel(handle);
    if (!visible()) return;
    const t=now(), midnight=DAY-((t+off)%DAY);
    const next=lastAt==null?0:Math.max(1,Math.min(interval,interval-(t-lastAt)));
    handle=schedule(refresh,Math.min(midnight,next));
  }
  async function refresh() {
    cancel(handle);
    if (!visible()) return;
    const t=now(), same=lastAt!=null && singaporeDay(t)===singaporeDay(lastAt);
    if (!same) render({loading:true,now:t});
    if (busy) {pending=true;return;}
    if (same && t>=lastAt && t-lastAt<interval) {queue();return;}
    const id=epoch;
    lastAt=t;busy=true;
    try {
      const [g,i]=await Promise.allSettled([()=>api.funGrudges(),()=>api.interactions()].map(f=>Promise.resolve().then(f)));
      if (!visible() || epoch!==id) return;
      const at=now();
      if (singaporeDay(t)!==singaporeDay(at)) {pending=true;return;}
      render({now:at,grudges:g.value,interactions:i.value,
        grudgesFailed:g.status==="rejected"||!Array.isArray(g.value?.people),
        interactionsFailed:i.status==="rejected"||!Array.isArray(i.value?.groups)});
    } finally {
      busy=false;
      if (pending) {pending=false;void refresh();}
      else queue();
    }
  }
  function visibility() {
    if (doc.hidden) {cancel(handle);if(busy){epoch++;lastAt=null;}return;}
    void refresh();
  }
  function pause() { paused=true; epoch++;lastAt=null;cancel(handle);doc.removeEventListener("visibilitychange",visibility); }
  function resume() { if(ended)return;paused=false;doc.addEventListener("visibilitychange",visibility); void refresh(); }
  function stop() { ended=true;pause(); }
  resume();
  return {pause,resume,stop};
}

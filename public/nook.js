import { ic } from "./icons.js?v=2026.12.28.2";
import { drawRoom, drawPlanter } from "./nook-room.js?v=2026.12.28.2";
import { drawCat, drawPortrait } from "./nook-cat.js?v=2026.12.28.2";
import { pixel } from "./nook-pixels.js?v=2026.12.28.2";

const periods = { morning: "清晨", day: "白天", dusk: "黄昏", night: "夜晚" };
const outfits = { pink: "樱花粉", blue: "晴空蓝", mint: "薄荷绿" };
const labels = { pet: "摸摸", feed: "投喂", play: "陪玩", read: "读书", sleep: "哄睡", wake: "叫醒", outfit: "换装" };
const lines = {
  pet: ["嗯……再往左一点点。", "耳朵也可以摸，只许一下哦。", "呼噜噜，今天的烦恼都揉掉啦。"],
  feed: ["咔嚓！这条特别脆。", "还有一半，留给……算啦，吃完了。"],
  play: ["抓到啦！这次换你来追我。", "毛线滚到床底下去啦！"],
  read: ["再念一页嘛，我还不困。", "这一段，想和你一起再读一次。"],
  wake: ["唔……我刚才梦见你了。"], sleep: ["晚安。梦里也给你留个位置。"],
  note: ["你的小纸条，我收好啦。"], outfit: ["这个颜色和我的发卡配吗？"],
  plant: ["来看看我们的花吧，今天也在等你呢。", "我给它起名叫小葱。别告诉它。"],
  water: ["听，叶子上还挂着一小滴水。", "喝饱了，明天见呀。"],
};
const greetings = {
  morning: "早呀，今天的阳光刚好晒到耳朵。",
  day: "回来啦，窗边的软垫分你一半。",
  dusk: "快看，云朵被烤成桃子色了。",
  night: "等到你啦，再一起看会儿星星吧。",
};
const stamps = { visit: "house", night: "sleep" };
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sgt = ms => new Date(ms + 28800000).toISOString();
const dayLabel = date => `${Number(date.slice(5,7))}月${Number(date.slice(8))}日`;
const weekday = date => "日一二三四五六"[new Date(date + "T00:00:00Z").getUTCDay()];
const periodAt = hour => hour < 5 || hour >= 19 ? "night" : hour < 11 ? "morning" : hour < 17 ? "day" : "dusk";
const smallIcon = d => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const bulb = smallIcon("M9 17h6M10 21h4M9 14c0-2-3-2.5-3-6a6 6 0 0 1 12 0c0 3.5-3 4-3 6");
const expand = smallIcon("M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5");
const fold = smallIcon("M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5");
const nudge = smallIcon("M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0");
const hotspots = [
  ["cat","摸摸星野",162,73,62,79], ["window","切换窗景",30,13,97,52], ["lamp","开关台灯",233,56,34,40],
  ["books","读书",268,15,101,36], ["bed","哄睡",273,76,110,67], ["desk","写纸条",36,66,100,48], ["plant","窗边花园",1,92,35,63],
];
const buttonFace = id => `${pixel(id)}<span>${labels[id]}</span>`;

const flowerNames = { peach:"桃色雏菊", honey:"小向日葵", moon:"月光星花" };
const decor = {
  weather: ["窗景", [["clear","晴空",0],["petals","花雨",0],["rain","小雨",0],["snow","初雪",0]]],
  rug: ["地毯", [["rose","珊瑚粉",0],["mint","薄荷花田",2],["night","星月夜",8]]],
  pin: ["发饰", [["none","星星夹",0],["peach","雏菊",8],["honey","向日葵",16],["moon","月光花",24]]],
};
function gardenPanel() {
  const rows = Object.entries(decor).map(([slot,[label,items]]) =>
    `<div class="nk-options" role="group" aria-label="${label}"><b>${label}</b><div>${items.map(([id,title]) =>
      `<button type="button" data-slot="${slot}" data-option="${id}" aria-pressed="false"><i aria-hidden="true"></i><span>${title}</span><small></small></button>`
    ).join("")}</div></div>`
  ).join("");
  return `<section class="nk-panel nk-garden" aria-labelledby="nk-garden-title" tabindex="-1" hidden>
    <div class="nk-growline">
      <div class="nk-planter"><canvas width="64" height="64" aria-hidden="true"></canvas></div>
      <div class="nk-growinfo">
        <div><h2 id="nk-garden-title">窗边花园</h2><span data-garden="pot"></span></div>
        <div class="nk-growth-text"><span data-garden="stage"></span><b data-garden="count"></b></div>
        <div class="nk-growth-bar" role="progressbar" aria-valuemin="0" aria-valuemax="8" aria-label="花朵成长">${"<i></i>".repeat(8)}</div>
      </div>
      <div class="nk-goals">
        <button type="button" data-goal="water">${pixel("water")}<span></span><em></em></button>
        <button type="button" data-goal="play">${pixel("play")}<span></span><em></em></button>
      </div>
    </div>
    <p class="nk-garden-hint">每天浇一次水，摸摸、投喂、陪玩或读书任选一次，各长 1 点。偶尔不来也不会枯萎。</p>
    <div class="nk-garden-feedback"><p class="nk-garden-status" role="status"></p>
      <button type="button" class="nk-show-room" data-tool="scene" hidden>回房间看看</button></div>
    <details class="nk-decor">
      <summary>${pixel("house")}<b>装扮小窝</b><span data-garden="selected"></span><small data-garden="bouquet"></small>${ic("chev")}</summary>
      ${rows}
      <p>每长满 8 点开一朵花，送你一枚对应的发饰。再照料一次就开始种下一盆。</p>
    </details>
  </section>`;
}
function renderGarden(root,data,locked) {
  const g=data.garden, panel=root.querySelector(".nk-garden");
  panel.hidden=!g;
  if (!g) return;
  const q=selector=>panel.querySelector(selector);
  const text=(name,value)=>{q(`[data-garden="${name}"]`).textContent=value;};
  const bloom=flowerNames[g.species] || "小花", step=g.progress;
  const phase=step===8?"盛开":step>=6?"含苞":step>=3?"花蕾":step>0?"长叶":"新芽";
  text("stage",`${bloom} · ${phase}`);
  text("pot",`第 ${g.blooms + Number(step !== 8)} 盆`);
  text("count",`${step} / 8`);
  text("bouquet",`累计开花 ${g.blooms} 朵`);
  const track=q(".nk-growth-bar");
  track.setAttribute("aria-valuenow",String(step));
  track.setAttribute("aria-valuetext",`${bloom} · ${phase}，已长 ${step} 点，共 8 点`);
  track.querySelectorAll("i").forEach((el,i)=>el.classList.toggle("nk-grown",i<step));
  panel.dataset.species=g.species;
  const canvas=q("canvas").getContext("2d");
  if (canvas) drawPlanter(canvas,g);
  for (const [id,title,done,completed] of [["water","浇水",g.watered,"已浇水"],["play","陪玩",g.bonded,"已陪伴"]]) {
    const button=q(`[data-goal="${id}"]`);
    button.disabled=locked||done;
    button.classList.toggle("nk-done",done);
    button.querySelector("span").textContent=done?completed:title;
    button.querySelector("em").textContent=done?"✓":"+1";
    button.setAttribute("aria-label",done?"今天"+completed:title+"，成长加一点");
  }
  const selection=[];
  for (const [slot,[label,items]] of Object.entries(decor)) {
    for(const [i,[id,title,required]] of items.entries()){
      const button=q(`[data-slot="${slot}"][data-option="${id}"]`);
      const acquired=g.points>=required, chosen=g[slot]===id;
      const count=slot==="pin"&&i>0?Math.max(0,Math.ceil((g.blooms-i+1)/3)):0;
      const info=!acquired?`还差 ${required-g.points} 点`:count?`${count} 朵`:chosen?"已选":"";
      button.classList.toggle("nk-locked",!acquired);
      button.setAttribute("aria-pressed",String(chosen));
      button.setAttribute("aria-label",label+"，"+title+(info?"，"+info:""));
      button.querySelector("small").textContent=info;
      button.disabled=locked||!acquired;
      if (chosen) selection.push(title);
    }
  }
  text("selected",selection.join(" · "));
  q(".nk-garden-status").textContent="";
  q('[data-tool="scene"]').hidden=true;
}

function layout(dark) {
  return `<div class="view nk">
    <header class="nk-head">
      <a href="#/hoshino" aria-label="返回星野" class="nk-back">${ic("back")}</a>
      <h1>${pixel("house")}星野の小窝</h1>
      <time class="nk-clock" title="新加坡时间"></time>
      <button class="nk-theme" aria-label="切换深浅色" data-act="theme">${ic(dark ? "sun" : "moon")}</button>
    </header>
    <div class="nk-quiet" role="status" hidden>静默时段，暂时只能看房间和日记。<button data-tool="retry">恢复互动</button></div>
    <div class="nk-hero">
      <div class="nk-room nk-panel">
        <div class="nk-scene">
          <canvas width="384" height="176" role="img" aria-label="星野的像素房间，有靠窗的书桌、床头灯和书架"></canvas>
          ${hotspots.map(([name,title,x,y,w,h]) => `<button data-spot="${name}" aria-label="${title}" style="left:${x/3.84}%;top:${y/1.76}%;width:${w/3.84}%;height:${h/1.76}%"><span>${title}</span></button>`).join("")}
        </div>
        <div class="nk-tools">
          <button data-tool="period" title="点按切换窗景"></button>
          <button data-tool="auto" hidden>跟随时间</button>
          <i></i>
          <button data-tool="lamp" aria-label="开关台灯">${bulb}<span>台灯</span></button>
          <button data-tool="hint" aria-pressed="false" aria-label="显示互动位置">${nudge}<span>互动点</span></button>
          <button data-tool="zoom" aria-pressed="false" aria-label="放大房间">${expand}</button>
        </div>
      </div>
      <section aria-label="陪伴星野" class="nk-panel nk-friend">
        <div class="nk-profile">
          <div class="nk-avatar"><canvas width="48" height="48" aria-hidden="true"></canvas></div>
          <div><div class="nk-name"><b>星野</b><span class="nk-level"></span><span class="nk-mood"></span></div>
            <div class="nk-love">${pixel("heart")}<progress max="100" aria-label="亲密度"></progress><span></span></div>
          </div>
        </div>
        <p class="nk-say" role="status"></p>
        <div class="nk-actions">${["pet","feed","play","read","sleep","outfit"].map(id => `<button data-do="${id}">${buttonFace(id)}</button>`).join("")}</div>
      </section>
    </div>
    ${gardenPanel()}
    <div class="nk-post">
      <a class="nk-mailbox" href="#/nook/letters">
        <span class="nk-mailmark">${pixel("note")}</span>
        <span><b>每周来信</b><small>把日记、照片和观点装进信里。</small></span>
        <span>打开信箱${ic("chev")}</span>
      </a>
      <a class="nk-mailbox nk-promise" href="#/nook/promises">
        <span class="nk-mailmark">${pixel("promise")}</span>
        <span><b>约定簿</b><small>和星野约好的事，都记在这里。</small></span>
        <span>翻开看看${ic("chev")}</span>
      </a>
    </div>
    <div class="nk-pages">
      <section class="nk-panel nk-paper">
        <div class="nk-row"><h2>${pixel("read")}星野日记</h2>
          <button data-page="older" aria-label="上一篇">${ic("back")}</button><button data-page="pick"></button><button data-page="newer" aria-label="下一篇">${ic("chev")}</button>
        </div>
        <article class="nk-story"></article>
        <div class="nk-row nk-paperfoot"><span></span><button data-tool="note">${ic("pencil")}<span></span></button><button data-page="today">回到今天</button></div>
      </section>
      <section class="nk-panel nk-chart">
        <div class="nk-row"><h2>${pixel("heart")}一周心情</h2><span class="nk-streak"></span></div>
        <div class="nk-plot"></div><div class="nk-insight" aria-live="polite"></div>
      </section>
    </div>
    <section class="nk-panel nk-wall">
      <div class="nk-row"><h2>${pixel("streak")}成就图鉴</h2><span class="nk-total"></span></div>
      <div class="nk-stamps"></div>
    </section>
    <footer>日记和心情根据当天互动整理，保留最近 90 篇日记。</footer>
  </div>`;
}

export function weekGraph(history, today) {
  // Each contiguous run has its own path. A gap is never joined or treated as zero.
  const pts = history.map((d,i) => d.score == null ? null : [i*50+25, 94-d.score*.82]);
  const runs = [];
  pts.forEach((p,i) => { if (p) { if (!pts[i-1]) runs.push([]); runs.at(-1).push(p); } });
  const paths = runs.filter(r => r.length > 1).map(run => {
    const path = run.slice(1).reduce((s,[x,y],i) => `${s} C${x-26} ${run[i][1]} ${x-24} ${y} ${x} ${y}`,"M"+run[0].join(" "));
    return `<path d="${path} V99 H${run[0][0]} Z" fill="url(#nk-fade)"/><path d="${path}" stroke="currentColor" stroke-width="2.8" fill="none"/>`;
  }).join("");
  return `<svg viewBox="0 0 350 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="nk-fade" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".26"/><stop offset="1" stop-color="currentColor" stop-opacity=".02"/></linearGradient></defs>
      <path stroke="currentColor" stroke-opacity=".28" stroke-dasharray="3 4" d="M0 14H350 M0 54H350 M0 94H350"/>
      ${paths}</svg>
    ${history.map((d,i) => `<button data-day="${i}" aria-label="${esc(dayLabel(d.date))} ${d.score == null ? "没有记录" : esc(d.label)+" "+d.score+" 分"}">
      <span>${pts[i] ? `<i style="top:${pts[i][1]}%"></i>` : '<em>—</em>'}</span>
      <small>${d.date === today ? "今天" : "周"+weekday(d.date)}</small></button>`).join("")}`;
}

function renderDiary(root, data, date) {
  const q = sel => root.querySelector(sel);
  const index = Math.max(0, data.diary.findIndex(d => d.date === date));
  const entry = data.diary[index];
  q('[data-page="pick"]').disabled = !entry;
  q('[data-page="older"]').disabled = index >= data.diary.length - 1;
  q('[data-page="newer"]').disabled = index === 0;
  q('[data-page="today"]').hidden = !index;
  q('[data-tool="note"]').hidden = entry?.date !== data.date;
  if (!entry) {
    q('[data-page="pick"]').textContent = "日记本";
    q(".nk-story").innerHTML = "<p>还没写下第一篇，等静默时段结束再来吧。</p>";
    q(".nk-paperfoot > span").textContent = "";
    return;
  }
  q('[data-page="today"]').textContent = data.diary[0].date === data.date ? "回到今天" : "最新一篇";
  q('[data-page="pick"]').textContent = dayLabel(entry.date) + " · 周" + weekday(entry.date);
  q(".nk-story").innerHTML = `<h3>${esc(entry.title)}</h3><p>${esc(entry.text)}</p>${entry.note ? `<blockquote>${esc(entry.note)}</blockquote>` : ""}`;
  q(".nk-paperfoot > span").textContent = `第 ${data.stats.visits-index} 篇`;
  q('[data-tool="note"] span').textContent = entry.note ? "改纸条" : "写纸条";
}
function selectDay(root, data, i) {
  const day = data.history[i];
  root.querySelectorAll("[data-day]").forEach((b,n) => b.setAttribute("aria-pressed", n === i));
  const label = day.date === data.date ? "今天" : dayLabel(day.date);
  root.querySelector(".nk-insight").innerHTML = day.score == null
    ? `<b>${label}</b><span>这天没有留下记录。</span>`
    : `<b>${label}${esc(day.label)} · ${day.score}</b><span>${esc(day.reason)}</span>`;
}

const wallItems = data => [...data.achievements, ...(data.gardenAchievements || [])];
function renderWall(root, data) {
  const wall = wallItems(data);
  root.querySelector(".nk-total").textContent = `已点亮 ${wall.filter(a => a.unlocked).length} / ${wall.length}`;
  root.querySelector(".nk-stamps").innerHTML = wall.map((a,i) =>
    `<button data-stamp="${i}" class="${a.unlocked ? "nk-lit" : ""}" aria-label="${esc(a.title)}，${a.unlocked ? "已点亮" : a.progress+" / "+a.target}">
      <span>${pixel(stamps[a.id] || a.id)}${a.unlocked ? "" : ic("lock")}</span>
      <b>${esc(a.title)}</b><small>${a.unlocked ? "已点亮" : `${a.progress} / ${a.target}`}</small>
    </button>`).join("");
}

function showSheet(sheet, title, body, bind) {
  return sheet(`<div class="nk-dialog"><div class="nk-row"><h2>${title}</h2>
    <button aria-label="关闭" data-dismiss>${ic("close")}</button></div>${body}<p role="alert" class="nk-error"></p></div>`, (el, close) => {
    el.setAttribute("aria-label", title);
    el.querySelector("[data-dismiss]").onclick = () => close();
    bind?.(el,close);
  },"nook");
}

export async function mountNook(view, { request, sheet, toast, isDark, sub="", watchPromiseSummary }) {
  const doc = view.ownerDocument, win = doc.defaultView;
  const diaryLink = /^diary\/(\d{4}-\d{2}-\d{2})$/.exec(sub)?.[1];
  if ((sub==="diary" || sub.startsWith("diary/")) && !diaryLink) {
    view.innerHTML = '<div class="nk-load" role="status">日记链接无效。<a class="btn" href="#/nook/letters">回到信箱</a></div>';
    return;
  }
  const motion = win.matchMedia("(prefers-reduced-motion: reduce)");
  const q = s => view.querySelector(s);
  const ask = body => request("POST", "/api/nook/action", body);
  let data, busy = false, disposed = false, paused = false, visible = true;
  let stopSummary, waterStart = null;
  let canvas, ctx, avatar, watch, tick, animate, reset, reaction, preview, clockOffset;
  let page, selected = 6, lastGreeting, lastAttempt = 0, quiet = false, epoch = 0;
  const nextLine = {};
  const period = () => preview || data.period;
  const say = text => { q(".nk-say").textContent = text; };
  function greet() {
    lastGreeting = data.sleeping ? "嘘……小声一点，星野睡着了。" : greetings[period()];
    say(lastGreeting);
  }
  function draw() {
    if (!ctx || disposed || paused || doc.hidden || !view.isConnected || !visible) return;
    const frame = motion.matches ? .3 : win.performance.now()/1000;
    const action = reaction || (data.sleeping ? "sleep" : "idle");
    const watering = waterStart != null && !motion.matches ? (frame-waterStart)/1.35 : 0;
    const scene = { period: period(), frame, lamp: data.lamp, outfit: data.outfit, action,
      garden:data.garden, pin:data.garden?.pin, watering };
    drawRoom(ctx, scene);
    drawCat(ctx, scene);
  }
  function play() {
    win.clearInterval(animate);
    if (disposed || paused || doc.hidden || !visible || !view.isConnected || !ctx) return;
    draw();
    if (!motion.matches) animate = win.setInterval(draw, 125);
  }
  function pose(action) {
    win.clearTimeout(reset);
    waterStart = action === "water" && !motion.matches ? win.performance.now()/1000 : null;
    reaction = ["pet","feed","play","read"].includes(action) ? action : null;
    if (reaction) reset = win.setTimeout(() => { reaction = null; draw(); }, 3400);
    draw();
  }
  function sparkle(increase) {
    if (motion.matches || !visible || paused || doc.hidden || increase <= 0) return;
    const star = doc.createElement("span");
    star.className = "nk-plus";
    star.setAttribute("aria-hidden","true");
    star.innerHTML = pixel("heart") + "+" + increase;
    const scene = q(".nk-scene");
    scene.querySelector(".nk-plus")?.remove();
    scene.append(star);
    star.onanimationend = () => star.remove();
  }
  function respond(action) {
    if (action === "lamp") say(data.lamp ? "啪嗒，给你留一盏小灯。" : "灯关好啦，窗外看得更清楚了。");
    else if (action === "note" && !data.diary[0].note) say("纸条收起来了。");
    else if (lines[action]) {
      const n = nextLine[action] || 0;
      say(lines[action][n % lines[action].length]);
      nextLine[action] = n+1;
    }
  }
  function renderClock() {
    const now = sgt(Date.now() + clockOffset);
    const el = q(".nk-clock");
    el.dateTime = now.slice(0,19) + "+08:00";
    el.textContent = `${dayLabel(now.slice(0,10))} · 周${weekday(now.slice(0,10))}   ${now.slice(11,16)}`;
    return now;
  }
  function renderPeriod() {
    const p = period();
    q('[data-tool="period"]').innerHTML = `${ic(p === "night" ? "moon" : "sun")}${periods[p]}${preview ? " · 预览" : ""}${ic("chev")}`;
    q('[data-tool="auto"]').hidden = !preview;
    q(".nk-room").dataset.period = p;
    draw();
  }
  function readOnly(locked) {
    quiet = locked;
    q(".nk-quiet").hidden = !locked;
    view.querySelectorAll('[data-do],[data-tool="note"],[data-tool="lamp"],[data-spot]:not([data-spot="plant"],[data-spot="window"])')
      .forEach(b => { b.disabled = locked; });
    if (locked) view.querySelectorAll("[data-goal],[data-slot]").forEach(b=>{ b.disabled=true; });
  }
  function render() {
    clockOffset = data.now-Date.now();
    renderClock();
    renderPeriod();
    q(".nk-level").textContent = `Lv.${data.stats.level}`;
    q(".nk-mood").textContent = data.mood.label;
    q(".nk-love progress").value = data.stats.affection;
    q(".nk-love span").textContent = `亲密度 ${data.stats.affection}`;
    if (avatar) {
      avatar.clearRect(0,0,48,48);
      drawPortrait(avatar,{ frame:.3, outfit:data.outfit, pin:data.garden?.pin, action:data.sleeping ? "sleep" : "idle" });
    }
    const bed = q('[data-spot="bed"]');
    const sleep = data.sleeping ? "wake" : "sleep";
    bed.setAttribute("aria-label",labels[sleep]);
    bed.firstElementChild.textContent = labels[sleep];
    q('[data-do="sleep"]').innerHTML = buttonFace(sleep);
    const lamp = q('[data-tool="lamp"]');
    lamp.setAttribute("aria-pressed",data.lamp);
    q('[data-spot="lamp"]').setAttribute("aria-pressed",data.lamp);
    if (!data.diary.some(d => d.date === page)) page = data.diary[0]?.date ?? data.date;
    renderDiary(view,data,page);
    q(".nk-streak").textContent = `连续相伴 ${data.stats.streak} 天`;
    q(".nk-plot").innerHTML = weekGraph(data.history,data.date);
    selectDay(view,data,selected);
    renderWall(view,data);
    renderGarden(view,data,quiet);
  }
  async function submit(body, dialog, onConflict) {
    if (busy || disposed || paused) return false;
    ++epoch;
    busy = true;
    q(".nk-hero").setAttribute("aria-busy","true");
    q(".nk-garden").setAttribute("aria-busy","true");
    if (dialog) dialog.querySelector(".nk-error").textContent = "";
    const action = body.action, old = data;
    const gardenAction = action === "water" || action === "decorate" || body.daily === true;
    const gardenStatus = message=>{ q(".nk-garden-status").textContent=message; };
    try {
      const result = await ask(body);
      if (disposed) return false;
      data = result;
      readOnly(false);
      if (old.date !== data.date || action === "note") page = data.date;
      if (old.date !== data.date) selected = 6;
      pose(action);
      render();
      if (action === "visit") {
        if (old.period !== data.period || old.date !== data.date || lastGreeting === q(".nk-say").textContent) greet();
      } else {
        respond(action);
        if (old.date === data.date && data.revision === old.revision+1 && ["pet","feed","play","read","sleep"].includes(action))
          sparkle(data.stats.affection - old.stats.affection);
      }
      const g=data.garden;
      if (g && old.garden) {
        if (action==="decorate") {
          const [label,options]=decor[body.slot];
          const labelText=options.find(([id])=>id===g[body.slot])?.[1];
          if (labelText) {
            gardenStatus(`${label}已换成${labelText}。`);
            q('[data-tool="scene"]').hidden=false;
          }
        } else if ((gardenAction || ["pet","feed","play","read"].includes(action)) && g.points===old.garden.points+1) {
          if (g.progress===8) gardenStatus(`${flowerNames[g.species]}开花啦！点「装扮小窝」就能戴上花朵发饰。`);
          else if (g.points===2) gardenStatus("解锁了薄荷花田地毯，到「装扮小窝」里试试吧。");
          else gardenStatus(`${action==="water"?"浇好了":"今天的陪伴收到了"}，再长 ${8-g.progress} 点就开花。`);
        }
      }
      const before = wallItems(old);
      const wins = wallItems(data).filter(a => a.unlocked && !before.some(b => a.id === b.id && b.unlocked));
      if (wins.length && view.isConnected) toast("点亮成就 · " + wins.map(a => a.title).join("、"));
      return true;
    } catch (e) {
      if (disposed) return false;
      if (e.status === 423) readOnly(true);
      if (e.status === 409 && gardenAction) {
        try {
          const snap = await request("GET","/api/nook");
          if (disposed || paused || !view.isConnected) return false;
          if (snap.revision >= data.revision) {
            if (snap.date !== data.date) {page=snap.date;selected=6;}
            data=snap;render();greet();
          }
          gardenStatus("已经同步小窝的新变化，请核对后再操作。");
        } catch {
          if (!disposed && !paused) gardenStatus("小窝有新变化，暂时没能同步，请刷新后再试。");
        }
        return false;
      }
      if (e.status === 409 && onConflict) {
        try {
          const latest = await request("GET","/api/nook");
          if (!disposed) onConflict(latest);
          return false;
        } catch { /* Keep the editor and the original draft open. */ }
      }
      const message = e.status === 401 ? "请重新登录后再试一次。" : (e.message || "暂时没能保存，请稍后重试。");
      if (dialog) dialog.querySelector(".nk-error").textContent = message;
      else if (gardenAction) gardenStatus(e.status===423?"静默时段，暂时只能看花。":message);
      else if (action === "visit") toast("小窝更新失败，保留上一次记录。");
      else say(message);
      return false;
    } finally {
      busy = false;
      q(".nk-hero")?.removeAttribute("aria-busy");
      q(".nk-garden")?.removeAttribute("aria-busy");
    }
  }
  function clockTick() {
    if (paused || disposed || !view.isConnected || doc.hidden || !data) return;
    const now = renderClock();
    if (!quiet && (now.slice(0,10) !== data.date || periodAt(+now.slice(11,13)) !== data.period)
        && !busy && Date.now()-lastAttempt > 60000) {
      lastAttempt = Date.now();
      void submit({action:"visit"});
    }
  }
  async function visibility(refresh = true) {
    play(); clockTick();
    if (!refresh || doc.hidden || paused || busy || disposed || !data) return;
    // Another tab may have changed the room. Never replace a more recent local action or a draft.
    const read = ++epoch;
    try {
      const snap = await request("GET","/api/nook");
      if (disposed || paused || epoch !== read || snap.revision < data.revision) return;
      if (snap.date !== data.date && !quiet) { clockTick(); return; }
      const changed = snap.sleeping !== data.sleeping || snap.period !== data.period;
      data = snap; render();
      if (changed) greet();
      doc.querySelectorAll(".nk-closet [data-color]").forEach(b => b.setAttribute("aria-pressed",b.dataset.color === data.outfit));
    } catch (e) {
      if (!disposed && !paused && epoch === read && e.status !== 401) toast("未能同步小窝，保留上次的记录。");
    }
  }
  function startSummary() {
    if (typeof watchPromiseSummary !== "function" || stopSummary || paused || disposed || !view.isConnected) return;
    try {
      const alive=()=>!disposed&&!paused&&view.isConnected;
      stopSummary=watchPromiseSummary({rawReq:request,alive,document:doc},summary=>{
        const el=q(".nk-promise small");
        if (!alive() || !el) return;
        const count=n=>Number.isSafeInteger(n)&&n>0?n:0;
        const reminders=count(summary?.alert), pending=count(summary?.pending), today=count(summary?.today);
        el.textContent=reminders?`有 ${reminders} 项提醒，翻开看看吧。`:today?`今天有 ${today} 项约定。`:
          pending?`还有 ${pending} 项约定待完成。`:"和星野约好的事，都记在这里。";
        el.classList.toggle("nk-due",!!reminders);
      });
    } catch { /* The notebook link is still usable without a summary. */ }
  }
  function pause() {
    ++epoch;
    paused = true;
    win.clearInterval(tick); win.clearInterval(animate); win.clearTimeout(reset);
    reaction = null; waterStart = null;
    if (typeof stopSummary === "function") stopSummary();
    stopSummary = null;
    watch?.disconnect();
  }
  function resume(refresh = true) {
    if (disposed) return;
    paused = false;
    if (!data) { if (!busy) void open(); return; }
    win.clearInterval(tick);
    tick = win.setInterval(clockTick,15000);
    watch?.observe(canvas);
    startSummary();
    void visibility(refresh);
  }
  function release() {
    disposed = true;
    pause();
    motion.removeEventListener("change",play);
    doc.removeEventListener("visibilitychange",visibility);
    view.removeEventListener("click",onClick);
    delete view._releaseNook;
    delete view._pauseNook;
    delete view._resumeNook;
  }
  view._releaseNook = release;
  view._pauseNook = pause;
  view._resumeNook = resume;

  function editNote() {
    let {date, note} = data.diary[0];
    let conflict = false;
    showSheet(sheet, "给星野留张纸条", `<label for="nk-note">${dayLabel(date)} · 只有主人能看见</label>
      <div class="nk-conflict" role="alert" hidden></div>
      <textarea id="nk-note" rows="5" placeholder="今天想对星野说点什么？"></textarea>
      <div class="nk-row"><span class="nk-count"></span><button class="btn primary" data-keep>收进日记</button></div>`, (el,close) => {
      const box = el.querySelector("textarea"), save = el.querySelector("[data-keep]");
      box.value = note;
      const changed = () => box.value.trim() !== note;
      const check = () => {
        const n = [...box.value].length;
        el.querySelector(".nk-count").textContent = `${n} / 200 字`;
        save.disabled = !changed() || n > 200;
        save.textContent = conflict ? (note ? "确认覆盖" : "存到今天") : note && !box.value.trim() ? "移除纸条" : "收进日记";
      };
      check();
      box.oninput = check;
      close.isDirty = changed;
      close.isBusy = () => box.readOnly;
      save.onclick = async () => {
        if (busy || save.disabled) return;
        box.readOnly = save.disabled = true;
        if (await submit({ action:"note", date, previousNote:note, note:box.value },el, latest => {
          conflict = true;
          const nextDay = date !== latest.date;
          date = latest.date;
          note = latest.diary.find(d => d.date === date)?.note || "";
          el.querySelector("label").textContent = dayLabel(date) + " · 只有主人能看见";
          const info = el.querySelector(".nk-conflict");
          info.hidden = false;
          info.textContent = (nextDay ? "已经过了午夜，草稿还在。请确认是否存到今天。" : "别处修改了纸条，草稿还在。")
            + (note ? " 当前内容为「" + note + "」" : " 目前这页没有纸条。");
        })) close(true);
        else { box.readOnly = false; check(); }
      };
    });
  }
  function wardrobe() {
    showSheet(sheet,"星野的衣橱",`<div class="nk-closet">${Object.entries(outfits).map(([key,title]) =>
      `<button data-color="${key}" aria-pressed="${key === data.outfit}"><canvas width="96" height="96" aria-hidden="true"></canvas>${title}</button>`).join("")}</div>`,
      (el,close) => {
        close.isBusy = () => busy;
        el.querySelectorAll("[data-color]").forEach(b => {
          const outfit = b.dataset.color, stage = b.querySelector("canvas").getContext("2d");
          if (stage) drawCat(stage,{x:48,y:87,frame:.3,action:"idle",outfit,pin:data.garden?.pin});
          b.onclick = async () => {
            if (busy) return;
            if (await submit({action:"outfit",outfit},el)) close(true);
          };
        });
      });
  }
  function choosePage() {
    showSheet(sheet,"翻翻日记",`<div class="nk-index">${data.diary.map((d,i) =>
      `<button data-index="${i}" aria-pressed="${page === d.date}"><span>${esc(d.date)}</span>${esc(d.title)}${ic("chev")}</button>`).join("")}</div>`,
      (el,close) => {
        const entries = data.diary;
        el.querySelectorAll("[data-index]").forEach(b => { b.onclick = () => {
          page = entries[+b.dataset.index].date; renderDiary(view,data,page); close(true);
        }; });
      });
  }
  function showStamp(award) {
    showSheet(sheet,esc(award.title),`<div class="nk-reward">${pixel(stamps[award.id] || award.id)}
      <p>${esc(award.description)}</p><progress max="${award.target}" value="${award.progress}"></progress>
      <span>${award.unlocked ? "点亮于 "+sgt(award.unlockedAt).slice(0,10) : `已完成 ${award.progress} / ${award.target}`}</span></div>`);
  }
  function focusGarden() {
    const panel = q(".nk-garden");
    if (paused || disposed || !view.isConnected || !panel || panel.hidden) return;
    panel.focus({preventScroll:true});
    panel.scrollIntoView?.({block:"nearest",behavior:motion.matches?"instant":"smooth"});
  }
  function onClick(e) {
    const b = e.target.closest("button");
    if (!b || b.disabled || !data || disposed || paused) return;
    const { tool, spot, do:action, page:dir, stamp, day } = b.dataset;
    if (day != null) { selected = +day; return selectDay(view,data,selected); }
    if (stamp != null) return showStamp(wallItems(data)[+stamp]);
    if (dir === "pick") return choosePage();
    if (dir) {
      const i = data.diary.findIndex(d => d.date === page);
      page = data.diary[dir === "today" ? 0 : i+(dir === "older" ? 1 : -1)]?.date || data.date;
      return renderDiary(view,data,page);
    }
    if (tool === "zoom" || tool === "hint") {
      const on = q(".nk-hero").classList.toggle("nk-"+tool);
      b.setAttribute("aria-pressed",on);
      if (tool === "zoom") {
        b.innerHTML = on ? fold : expand;
        b.setAttribute("aria-label", on ? "缩小房间" : "放大房间");
      }
      return;
    }
    if (spot === "window" || tool === "period" || tool === "auto") {
      const order = Object.keys(periods), next = order[(order.indexOf(period())+1)%order.length];
      preview = tool === "auto" || next === data.period ? null : next;
      renderPeriod(); greet(); return;
    }
    if (spot === "plant") {respond("plant");return focusGarden();}
    if (tool === "scene") {
      q('[data-spot="plant"]').focus({preventScroll:true});
      q(".nk-room").scrollIntoView?.({block:"center",behavior:motion.matches?"instant":"smooth"});
      return;
    }
    if (busy) return;
    const {goal,slot,option} = b.dataset;
    if (goal || slot) {
      if (!data.garden || quiet || b.getAttribute("aria-pressed")==="true") return;
      const task = slot ? {action:"decorate",slot,value:option} : goal==="water" ? {action:"water"} : {action:"play",daily:true};
      return void submit({...task,confirm:true,revision:data.revision,date:data.date});
    }
    if (tool === "retry") return void submit({action:"visit"});
    if (spot === "desk" || tool === "note") return editNote();
    if (action === "outfit") return wardrobe();
    if (spot === "lamp" || tool === "lamp") return void submit({action:"lamp", lamp:!data.lamp});
    const act = action || ({cat:"pet",bed:"sleep",books:"read"})[spot];
    if (act) void submit({action:act === "sleep" && data.sleeping ? "wake" : act});
  }
  async function open() {
    busy = true;
    view.innerHTML = '<div class="nk-load" role="status">正在打开小窝…</div>';
    try {
      let snap;
      try { snap = diaryLink ? await request("GET","/api/nook") : await ask({action:"visit"}); quiet = false; }
      catch (err) {
        if (err.status !== 423 || disposed) throw err;
        quiet = true;
        snap = await request("GET","/api/nook");
      }
      if (disposed) return;
      if (diaryLink && !snap?.diary?.some(entry=>entry.date===diaryLink)) {
        view.innerHTML = '<div class="nk-load" role="status">原来那篇日记已经不在了。<a class="btn" href="#/nook/letters">回到信箱</a></div>';
        return;
      }
      page = diaryLink;
      if (!Array.isArray(snap?.diary) || (!quiet && !snap.diary[0]) || !snap.stats || snap.history?.length !== 7) throw new Error("没有读到完整的小窝记录。");
      data = snap;
    } catch (err) {
      if (disposed) return;
      const message = err.status === 403 ? "只有主人可以打开小窝。" : err.status === 404 ? "服务端还没有安装小窝。" : err.message;
      view.innerHTML = `<div class="nk-load" role="alert">${pixel("house")}<b>小窝暂时打不开</b><span>${esc(message)}</span><button class="btn">再试一次</button></div>`;
      q("button").onclick = open;
      return;
    } finally { busy = false; }
    view.innerHTML = layout(isDark());
    canvas = q(".nk-scene canvas");
    ctx = canvas.getContext("2d");
    avatar = q(".nk-avatar canvas").getContext("2d");
    if (win.IntersectionObserver) watch = new win.IntersectionObserver(([entry]) => { visible = entry.isIntersecting; play(); });
    view.addEventListener("click",onClick);
    doc.addEventListener("visibilitychange",visibility);
    motion.addEventListener("change",play);
    readOnly(quiet); render(); greet();
    if (!paused) resume(false);
    if (sub==="garden") win.requestAnimationFrame ? win.requestAnimationFrame(focusGarden) : focusGarden();
    if (diaryLink) win.requestAnimationFrame(() => {
      const paper=q(".nk-paper");
      if (!paper || disposed || paused || !view.isConnected) return;
      paper.tabIndex=-1;
      paper.focus({preventScroll:true});
      paper.scrollIntoView({block:"center"});
    });
  }
  return open();
}

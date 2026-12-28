import { ic } from "./icons.js?v=2026.12.28.1";
import { drawRoom } from "./nook-room.js?v=2026.12.28.1";
import { drawCat, drawPortrait } from "./nook-cat.js?v=2026.12.28.1";
import { pixel } from "./nook-pixels.js?v=2026.12.28.1";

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
  plant: ["嘘，今天新长了一片小叶子。", "我给它起名叫小葱。别告诉它。"],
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
  ["books","读书",268,15,101,36], ["bed","哄睡",273,76,110,67], ["desk","写纸条",36,66,100,48], ["plant","看看盆栽",1,92,35,63],
];
const buttonFace = id => `${pixel(id)}<span>${labels[id]}</span>`;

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
    <a class="nk-mailbox" href="#/nook/letters">
      <span class="nk-mailmark">${pixel("note")}</span>
      <span><b>每周来信</b><small>挑几篇日记、收藏照和新观点，留一封给你的信。</small></span>
      <span>打开信箱${ic("chev")}</span>
    </a>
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

function renderWall(root, data) {
  root.querySelector(".nk-total").textContent = `已点亮 ${data.achievements.filter(a => a.unlocked).length} / ${data.achievements.length}`;
  root.querySelector(".nk-stamps").innerHTML = data.achievements.map((a,i) =>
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

export async function mountNook(view, { request, sheet, toast, isDark, sub="" }) {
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
    const scene = { period: period(), frame, lamp: data.lamp, outfit: data.outfit, action };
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
      drawPortrait(avatar,{ frame:.3, outfit:data.outfit, action:data.sleeping ? "sleep" : "idle" });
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
  }
  async function submit(body, dialog, onConflict) {
    if (busy || disposed || paused) return false;
    ++epoch;
    busy = true;
    q(".nk-hero").setAttribute("aria-busy","true");
    if (dialog) dialog.querySelector(".nk-error").textContent = "";
    const action = body.action, old = data;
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
      const wins = data.achievements.filter(a => a.unlocked && !old.achievements.some(b => a.id === b.id && b.unlocked));
      if (wins.length && view.isConnected) toast("点亮成就 · " + wins.map(a => a.title).join("、"));
      return true;
    } catch (e) {
      if (disposed) return false;
      if (e.status === 423) readOnly(true);
      if (e.status === 409 && onConflict) {
        try {
          const latest = await request("GET","/api/nook");
          if (!disposed) onConflict(latest);
          return false;
        } catch { /* Keep the editor and the original draft open. */ }
      }
      const message = e.status === 401 ? "请重新登录后再试一次。" : (e.message || "暂时没能保存，请稍后重试。");
      if (dialog) dialog.querySelector(".nk-error").textContent = message;
      else if (action === "visit") toast("小窝更新失败，保留上一次记录。");
      else say(message);
      return false;
    } finally {
      busy = false;
      q(".nk-hero")?.removeAttribute("aria-busy");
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
  function pause() {
    ++epoch;
    paused = true;
    win.clearInterval(tick); win.clearInterval(animate); win.clearTimeout(reset);
    reaction = null;
    watch?.disconnect();
  }
  function resume(refresh = true) {
    if (disposed) return;
    paused = false;
    if (!data) { if (!busy) void open(); return; }
    win.clearInterval(tick);
    tick = win.setInterval(clockTick,15000);
    watch?.observe(canvas);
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
          if (stage) drawCat(stage,{x:48,y:87,frame:.3,action:"idle",outfit});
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
  function onClick(e) {
    const b = e.target.closest("button");
    if (!b || b.disabled || !data || disposed || paused) return;
    const { tool, spot, do:action, page:dir, stamp, day } = b.dataset;
    if (day != null) { selected = +day; return selectDay(view,data,selected); }
    if (stamp != null) return showStamp(data.achievements[+stamp]);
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
    if (spot === "plant") return respond("plant");
    if (busy) return;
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

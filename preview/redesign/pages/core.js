// 登录、搜索、概览补项、会话、聊天、用量。数据写在本文件里，不发请求。
(() => {
  const { $, safe, icon, cat, bar, subbar, live, fold, hosts, links, quota } = HS;
  const root = document.documentElement;
  const KEY = "hs-in";
  HS.authed = () => sessionStorage.getItem(KEY) === "1";

  const toastEl = document.createElement("div");
  toastEl.className = "cr-toast"; toastEl.hidden = true; toastEl.setAttribute("role", "status");
  document.body.append(toastEl);
  let toastT;
  const toast = msg => { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 2400); };
  const sgDate = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Singapore" });
  const sgMD = (iso = sgDate()) => `${+iso.slice(5, 7)}月${+iso.slice(8)}日`;
  const sgShift = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const sgWeek = iso => "日一二三四五六"[new Date(iso + "T00:00:00Z").getUTCDay()];
  const sgHM = (ms = Date.now()) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
  const sgAgo = min => sgHM(Date.now() - min * 60000);
  const sgTill = min => sgHM(Date.now() + min * 60000) + " 前有效";
  const sgPad = n => String(n).padStart(2, "0");
  const nextWin = (h, m, stepH) => {
    const [nh, nm] = sgHM().split(":").map(Number);
    let t = h * 60 + m, now = nh * 60 + nm;
    while (t <= now) t += stepH * 60;
    if (t >= 1440) return `明天 ${sgPad(Math.floor((t - 1440) / 60))}:${sgPad((t - 1440) % 60)}`;
    return `${sgPad(Math.floor(t / 60))}:${sgPad(t % 60)}`;
  };
  const bytes = n => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB";
  const isImg = f => /^image\//.test(f.type || "") || f.kind === "image" || /\.(png|jpe?g|gif|webp)$/i.test(f.name || "");
  const demoPic = label => {
    const c = document.createElement("canvas"); c.width = 320; c.height = 180;
    const g = c.getContext("2d"), cs = getComputedStyle(root);
    g.fillStyle = cs.getPropertyValue("--accent-soft").trim(); g.fillRect(0, 0, 320, 180);
    g.fillStyle = cs.getPropertyValue("--ink").trim(); g.font = "20px sans-serif"; g.textAlign = "center";
    g.fillText(label || "演示图片", 160, 96); return c.toDataURL("image/png");
  };
  const picOf = m => m.url || (m.url = demoPic(m.name || "演示图片"));

  const sheet = ({ title, body, foot, wide }) => new Promise(res => {
    const d = document.createElement("dialog");
    d.className = "cr-dlg" + (wide ? " cr-search" : "");
    d.innerHTML = `<form method="dialog" class="cr-in"><header><h2>${title}</h2><button type="button" class="ib" data-x aria-label="关闭">${icon("close")}</button></header><div class="cr-body">${body}</div>${foot ? `<footer>${foot}</footer>` : ""}</form>`;
    const end = v => { if (d.open) d.close(); d.remove(); res(v); };
    d.addEventListener("cancel", e => { e.preventDefault(); end(null); });
    d.querySelector("[data-x]").onclick = () => end(null);
    d.addEventListener("click", e => { if (e.target === d) end(null); });
    document.body.append(d); d.showModal();
    d._end = end; res.d = d;
    queueMicrotask(() => d.querySelector("input,textarea,select,button")?.focus());
    d._ready = true;
  });
  const ask = ({ title, body, ok = "确定", no = "取消", bad, type }) => new Promise(res => {
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    d.innerHTML = `<div class="cr-in"><header><h2>${title}</h2></header><div class="cr-body">${body}${type ? `<label class="cr-field"><span>输入「${safe(type)}」确认</span><input class="cr-inpt" data-type autocomplete="off"></label>` : ""}</div><footer><button type="button" class="btn" data-no>${no}</button><button type="button" class="btn ${bad ? "cr-bad" : "pri"}" data-yes ${type ? "disabled" : ""}>${ok}</button></footer></div>`;
    const end = v => { d.close(); d.remove(); res(v); };
    d.querySelector("[data-no]").onclick = () => end(false);
    d.querySelector("[data-yes]").onclick = () => end(true);
    d.addEventListener("cancel", e => { e.preventDefault(); end(false); });
    if (type) d.querySelector("[data-type]").oninput = e => { d.querySelector("[data-yes]").disabled = e.target.value.trim() !== type; };
    document.body.append(d); d.showModal();
  });
  const prompt = (title, val, ph) => new Promise(res => {
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    d.innerHTML = `<form class="cr-in"><header><h2>${safe(title)}</h2></header><div class="cr-body"><input class="cr-inpt" maxlength="40" value="${safe(val)}" placeholder="${safe(ph)}" aria-label="${safe(title)}"></div><footer><button type="button" class="btn" data-no>取消</button><button class="btn pri">好</button></footer></form>`;
    const end = v => { d.close(); d.remove(); res(v); };
    d.querySelector("[data-no]").onclick = () => end(null);
    d.querySelector("form").onsubmit = e => { e.preventDefault(); end(d.querySelector("input").value); };
    d.addEventListener("cancel", e => { e.preventDefault(); end(null); });
    document.body.append(d); d.showModal(); d.querySelector("input").focus();
  });
  const menu = (title, items) => new Promise(res => {
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    d.innerHTML = `<div class="cr-in"><header><h2>${title}</h2><button type="button" class="ib" data-x aria-label="关闭">${icon("close")}</button></header><div class="cr-body"><div class="cr-menu">${items.map(it => `<button type="button" class="cr-mi ${it.bad ? "bad" : ""}" data-k="${it.k}" ${it.off ? "disabled" : ""} ${it.on ? 'aria-pressed="true"' : ""}>${it.i ? icon(it.i) : ""}<span class="grow"><b>${it.t}</b>${it.d ? `<small>${it.d}</small>` : ""}</span></button>`).join("")}</div></div></div>`;
    const end = v => { d.close(); d.remove(); res(v); };
    d.querySelector("[data-x]").onclick = () => end(null);
    d.addEventListener("cancel", e => { e.preventDefault(); end(null); });
    d.addEventListener("click", e => { const b = e.target.closest("[data-k]"); if (b && !b.disabled) end(b.dataset.k); if (e.target === d) end(null); });
    document.body.append(d); d.showModal();
  });

  HS.login = () => {
    $("#app").innerHTML = `<div class="cr-login"><form>
      ${cat({ gw: 1, qq: 1 })}<h1>欢迎回来，管理员</h1><p>输入密码进入控制台</p>
      <input type="password" name="password" autocomplete="current-password" placeholder="密码" aria-label="密码">
      <button class="btn pri" type="submit">进入</button><div class="cr-err" aria-live="polite"></div></form></div>`;
    const f = $("form"), err = $(".cr-err");
    f.onsubmit = e => {
      e.preventDefault();
      if (!f.password.value) { err.textContent = "请输入密码"; f.password.focus(); return; }
      sessionStorage.setItem(KEY, "1");
      if (!location.hash || location.hash === "#/login") location.hash = "#/overview";
      HS.redraw();
    };
    f.password.focus();
  };
  const logout = async () => {
    if (!await ask({ title: "退出登录？", body: "<p>退出后要重新输入密码才能进控制台。未发出的文字草稿和附件会一起清掉。</p>", ok: "退出" })) return;
    clearDrafts();
    sessionStorage.removeItem(KEY); location.hash = "#/overview"; HS.redraw();
  };

  const MODELS = [
    { ref: "openai/gpt-6-luna", n: "gpt-6-luna", p: "openai", ctx: "200000", think: 1, reasoning: 1 },
    { ref: "openai/gpt-5.4", n: "gpt-5.4", p: "openai", ctx: "128000", think: 1, reasoning: 1 },
    { ref: "anthropic/claude-sonnet", n: "Claude Sonnet", p: "anthropic", ctx: "200000", think: 1, reasoning: 1, runtime: "claude-cli" },
    { ref: "xiaomi/mimo", n: "MiMo", p: "xiaomi", ctx: "128000" },
    { ref: "google/gemini-flash", n: "Gemini Flash", p: "google", ctx: "1000000", available: 0, reason: "missing-auth" },
  ];
  const THINK = [["default", "跟随默认"], ["off", "关闭"], ["minimal", "极少"], ["low", "低"], ["medium", "中"], ["high", "高"], ["xhigh", "很高"], ["max", "最高"], ["ultra", "极高"], ["adaptive", "自适应"]];
  const thinkName = v => (THINK.find(x => x[0] === v) || [0, v || "低"])[1];
  const mdInline = t => {
    const codes = [];
    t = t.replace(/`([^`\n]+)`/g, (_, c) => `\u0001${codes.push(`<code>${c}</code>`) - 1}\u0001`);
    t = t.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, a, u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${a}</a>`)
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, p, u) => `${p}<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`)
      .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
    return t.replace(/\u0001(\d+)\u0001/g, (_, i) => codes[i]);
  };
  const md = text => {
    const blocks = [];
    let s = safe(String(text ?? "")).replace(/\r\n/g, "\n");
    s = s.replace(/```([\w+-]*)\n?([\s\S]*?)(?:```|$)/g, (_, lang, code) => {
      blocks.push(`<div class="cr-mdcode"><div class="cr-codebar"><span>${lang || "代码"}</span><button type="button" class="btn sm" data-copy>复制</button></div><pre>${code.replace(/\n$/, "")}</pre></div>`);
      return `\n\u0002${blocks.length - 1}\u0002\n`;
    });
    const out = []; let list = null, para = [];
    const flushP = () => { if (para.length) { out.push(`<p>${para.map(mdInline).join("<br>")}</p>`); para = []; } };
    const flushL = () => { if (list) { out.push(`<${list.t}>${list.items.map(i => `<li>${mdInline(i)}</li>`).join("")}</${list.t}>`); list = null; } };
    for (const line of s.split("\n")) {
      let m;
      if ((m = /^\u0002(\d+)\u0002$/.exec(line))) { flushP(); flushL(); out.push(blocks[m[1]]); }
      else if ((m = /^(#{1,4})\s+(.*)$/.exec(line))) { flushP(); flushL(); out.push(`<h${m[1].length + 2}>${mdInline(m[2])}</h${m[1].length + 2}>`); }
      else if ((m = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(line))) { flushP(); const t = /\d/.test(m[1]) ? "ol" : "ul"; if (!list || list.t !== t) { flushL(); list = { t, items: [] }; } list.items.push(m[2]); }
      else if ((m = /^&gt;\s?(.*)$/.exec(line))) { flushP(); flushL(); out.push(`<blockquote>${mdInline(m[1])}</blockquote>`); }
      else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { flushP(); flushL(); out.push("<hr>"); }
      else if (!line.trim()) { flushP(); flushL(); }
      else { flushL(); para.push(line); }
    }
    flushP(); flushL();
    return out.join("");
  };
  const saveBlob = (name, blob) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

  let GROUPS = [{ id: "play", name: "常聊" }];
  const collapsed = new Set((() => { try { return JSON.parse(localStorage.getItem("hs-gcol") || "[]"); } catch { return []; } })());
  const saveFold = () => { try { localStorage.setItem("hs-gcol", JSON.stringify([...collapsed])); } catch {} };
  const SESS = [
    { id: "owner", n: "主人私聊", dm: 1, kind: "dm", model: "openai/gpt-6-luna", think: "low", t: sgAgo(2), run: 1, pin: 1, un: 0, g: null, qqTo: "qqbot:c2c:demo-owner-3a91", runtime: "" },
    { id: "moyu", n: "摸鱼小分队", kind: "group", model: "openai/gpt-6-luna", think: "low", t: sgAgo(18), un: 3, g: "play", qqTo: "qqbot:group:demo-moyu-8f21", runtime: "" },
    { id: "fe", n: "前端互助群", kind: "group", model: "openai/gpt-6-luna", think: "medium", t: "昨天 23:20", g: "play", qqTo: "qqbot:group:demo-fe-55e2", runtime: "claude-cli" },
    { id: "game", n: "周末开黑", kind: "group", model: "xiaomi/mimo", think: "low", t: "昨天 21:07", g: null, qqTo: "qqbot:group:demo-game-11d4", runtime: "" },
    { id: "main", n: "控制台主会话", dm: 1, kind: "console", model: "", think: "low", t: "12月22日", g: null, lock: 1, runtime: "" },
  ];
  const modelShort = s => {
    if (!s.model) return "跟随默认";
    const m = catalog.find(x => x.ref === s.model) || MODELS.find(x => x.ref === s.model);
    if (m?.n) return m.n;
    const tail = s.model.split("/")[1] || s.model;
    return tail === "mimo" ? "MiMo" : tail;
  };
  const subOf = s => `${s.kind === "group" ? "群聊" : s.kind === "console" ? "仅控制台" : "私聊"}，${modelShort(s)}`;
  const rtName = r => r === "codex" ? "Codex" : r === "claude-cli" ? "Claude CLI" : r || "自动";
  const rtFits = (rt, ref) => {
    if (!rt || rt === "openclaw" || rt === "pi") return true;
    const m = MODELS.find(x => x.ref === ref) || catalog.find(x => x.ref === ref);
    if (!m) return true;
    if (m.runtime) return m.runtime === rt;
    if (rt === "codex") return m.p === "openai";
    if (rt === "claude-cli") return m.p === "anthropic" || /claude/i.test(m.ref);
    return true;
  };
  const sess = id => SESS.find(x => x.id === id);
  const gname = id => GROUPS.find(g => g.id === id)?.name || "未分组";

  const MSG = {
    owner: [
      { id: "o1", role: "user", who: "主人", text: "今晚还值班吗", t: "00:40" },
      { id: "o2", role: "bot", who: "星野", text: "在的。网关和 QQ 都正常。", t: "00:41" },
      { id: "o3", role: "user", who: "主人", text: "有人申请私聊，先看着", t: "00:52" },
      { id: "o4", role: "bot", who: "星野", text: "记下了，等你处理。", t: "00:53" },
      { id: "o5", role: "me", who: "管理员", text: "额度那边我去看一眼", t: "00:58", atts: [{ kind: "file", name: "值班记录.txt", size: 1840 }] },
    ],
    moyu: [
      { id: "y1", role: "user", who: "北北", sid: "beibei", text: "上周那把翻盘还记得吗", t: "昨天 21:10" },
      { id: "y2", role: "bot", who: "星野", text: "记得，最后是你收的。", t: "昨天 21:11" },
      { id: "y3", role: "user", who: "小满", sid: "xiaoman", text: "这周还开吗", t: "昨天 22:02" },
      { id: "y4", role: "user", who: "阿澈", sid: "ache", text: "开，还是周六", t: "昨天 22:04" },
      { id: "y5", role: "bot", who: "星野", text: "那我先把时间记在小本上。", t: "昨天 22:05" },
      { id: "y6", role: "user", who: "阿澈", sid: "ache", text: "星野，周六开黑几点来着？我忘了", t: "00:38" },
      { id: "y7", role: "bot", who: "星野", html: 1, text: "## 周六开黑\n周六晚上**八点半**，上次是你自己定的。*别迟到。*\n到场的有这几个：\n- 阿澈，也就是你\n- 小满，会晚到十分钟\n- 北北，说要带新人\n\n> 上次也是周六晚上。\n\n~~旧时间周日~~ 已经改过。说明见 [开黑备忘](https://example.test/moyu)。\n\n---\n```text\n周六 20:30 周末开黑\n```", t: "00:39", tools: [{ name: "memory_search", ms: "0.6 秒", args: "周六 开黑", result: "周六 20:30，阿澈定的" }, { name: "cron_list", ms: "1.2 秒", args: "提醒", result: "周六 20:15 群提醒" }] },
      { id: "y8", role: "user", who: "小满", sid: "xiaoman", text: "我尽量不迟到", t: "00:40", atts: [{ kind: "image", name: "到场截图.png", size: 48210 }] },
      { id: "y9", role: "me", who: "管理员", text: "到点提醒一下大家", t: "00:40", src: "控制台", atts: [{ kind: "file", name: "周六安排.pdf", size: 24680 }, { kind: "audio", name: "提醒.mp3", size: 18200 }, { kind: "video", name: "到场.mp4", size: 86400 }] },
      { id: "y10", role: "bot", who: "星野", text: "记下了，周六 20:15 我在群里喊一声。", t: "00:41" },
      { id: "y11", role: "user", who: "系统", text: "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>\n内部任务：核对周六提醒\npassword: demo-password\napi_key: demo-api-key\n路径 /srv/hosino/.openclaw/cron.json\n<<<END_OPENCLAW_INTERNAL_CONTEXT>>>", t: "00:42", ann: 1 },
      { id: "y12", role: "user", who: "系统", text: "[OpenClaw heartbeat] poll", t: "00:43", hb: 1 },
      { id: "y13", role: "user", who: "系统", text: "[OpenClaw heartbeat] poll", t: "00:48", hb: 1 },
      { id: "y14", role: "bot", who: "星野", text: "", t: "00:49", tools: [{ name: "cron_list", ms: "0.4 秒", args: "提醒", result: "周六 20:15 群提醒仍在" }] },
    ],
    fe: [
      { id: "f1", role: "user", who: "老周", sid: "laozhou", text: "这个间距在 390 宽会不会挤", t: "昨天 23:10" },
      { id: "f2", role: "bot", who: "星野", text: "会。按钮至少留 44 高，左右不要贴边。", t: "昨天 23:12" },
      { id: "f3", role: "user", who: "小满", sid: "xiaoman", text: "那我改一版再发", t: "昨天 23:20" },
    ],
    game: [
      { id: "g1", role: "user", who: "北北", sid: "beibei", text: "新人想玩辅助", t: "昨天 21:00" },
      { id: "g2", role: "bot", who: "星野", text: "可以，让他先跟你们打两把热身。", t: "昨天 21:07" },
    ],
    main: [
      { id: "c1", role: "me", who: "管理员", text: "把今晚的待办列一下", t: "12月22日 21:10" },
      { id: "c2", role: "bot", who: "星野", text: "私聊申请、Claude 额度、周六开黑提醒。", t: "12月22日 21:11" },
    ],
  };
  const soon = Date.now() + 110000;
  ["o2", "o4", "y7", "y10", "y14", "f2", "g2", "c2"].forEach(id => { for (const xs of Object.values(MSG)) { const m = xs.find(x => x.id === id); if (m) m.recallUntil = soon; } });
  const BOTMETA = {
    o2: { model: "gpt-6-luna", tok: 1284, delivery: "sent", deliveryConfidence: "high", deliveryReason: "qq-send-ok" },
    o4: { model: "gpt-6-luna", tok: 962, delivery: "sent", deliveryConfidence: "low", deliveryReason: "final-reply-inferred" },
    y2: { model: "gpt-6-luna", tok: 1540, delivery: "sent", deliveryConfidence: "high", deliveryReason: "qq-send-ok" },
    y5: { model: "gpt-6-luna", tok: 1712, delivery: "sent", deliveryConfidence: "high", deliveryReason: "qq-send-ok" },
    y7: { model: "gpt-6-luna", tok: 2846, sec: 6, delivery: "sent", deliveryConfidence: "high", deliveryReason: "qq-send-ok" },
    y10: { model: "gpt-6-luna", tok: 1188, delivery: "sent", deliveryConfidence: "high", deliveryReason: "qq-send-ok" },
    y14: { model: "gpt-6-luna", tok: 420, delivery: "silent", deliveryReason: "keepalive" },
    f2: { model: "gpt-6-luna", tok: 1430, delivery: "unknown", deliveryReason: "no-send-ok-log" },
    g2: { model: "mimo", tok: 876, delivery: "sent", deliveryConfidence: "high", deliveryReason: "qq-send-ok" },
    c2: { model: "gpt-6-luna", tok: 1104, delivery: "silent", deliveryReason: "no-channel" },
  };
  Object.values(MSG).forEach(xs => xs.forEach(m => { if (BOTMETA[m.id]) Object.assign(m, BOTMETA[m.id]); }));
  const DRS = { "qq-send-ok": "日志里有发送成功记录", "no-send-ok-log": "日志里没有发送成功记录", "final-reply-inferred": "按最终回复推断，没有日志可证", "no-channel": "这个会话不连 QQ", "keepalive": "只是缓存保活" };
  const tokText = n => n == null ? "" : Number(n).toLocaleString("en-US") + " token";
  const delivOf = (m, s) => {
    const d = m.delivery || (s?.kind === "console" ? "silent" : "sent");
    const inf = d === "sent" && m.deliveryConfidence !== "high";
    if (d === "sent") return { c: inf ? "warn" : "ok", t: inf ? "已发到 QQ（推断）" : "已发到 QQ", k: inf ? "推断" : "日志确认" };
    if (d === "silent") return { c: "bad", t: "没发到 QQ", k: "没发到 QQ" };
    return { c: "warn", t: "无法确认是否发到 QQ", k: "无法确认" };
  };
  const QQAV = { ache: ["#3d6b8a", "澈"], xiaoman: ["#8a5a6b", "满"], beibei: ["#4a6b4a", "北"], laozhou: ["#6b5a3d", "周"], owner: ["#5a4a78", "主"] };
  const qqFace = sid => {
    const [bg, ch] = QQAV[sid] || ["#6b6570", "?"];
    return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="${bg}"/><text x="32" y="41" text-anchor="middle" fill="#fff" font-size="26" font-family="sans-serif">${ch}</text></svg>`);
  };
  const HIST = { owner: { window: 86, sendLogFrom: "12月10日" }, moyu: { window: 240, sendLogFrom: "12月8日" }, fe: { window: 64, sendLogFrom: "12月8日" }, game: { window: 52, sendLogFrom: "12月8日" }, main: { window: 18, sendLogFrom: "" } };
  const win = {};
  const viewOf = id => win[id] || (win[id] = { from: Math.max(0, (MSG[id] || []).length - 8), to: (MSG[id] || []).length });
  const ANN_MARK = "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>";
  const isAnn = m => m.ann || (m.role === "user" && ((m.text || "").includes(ANN_MARK) || /^announce:v1:/i.test(m.idem || "")));
  const isHb = m => m.hb || (m.role === "user" && !isAnn(m) && /^\s*\[OpenClaw heartbeat/i.test(m.text || ""));
  const isToolsOnly = m => m.role === "bot" && m.tools?.length && !(m.text || "").trim() && !m.atts?.length;
  const revealK = new Set();
  const MASK = "••••••";
  const maskSecrets = t => String(t ?? "")
    .replace(/\b(authorization\s*[:=]\s*)(?:bearer\s+|basic\s+)?[^\s,;"'&}]+/gi, (_, a) => a + MASK)
    .replace(/(["']?(?:[\w.-]*(?:pass(?:word|wd)?|pwd|secret|token|api[-_ ]?key|apikey)[\w.-]*)["']?\s*[:=：]\s*)("[^"\n]*"|'[^'\n]*'|[^\s,;"'&}\]]+)/gi, (_, a, v) => a + (v[0] === '"' || v[0] === "'" ? v[0] + MASK + v[0] : MASK))
    .replace(/\bsk-[A-Za-z0-9_-]{6,}/g, "sk-" + MASK);
  const foldChat = (all, from, to) => {
    const out = []; let hb = null;
    const flushH = () => { if (hb) { out.push(hb); hb = null; } };
    for (let i = from; i < to; i++) {
      const m = all[i]; if (!m) continue;
      if (isAnn(m)) { flushH(); out.push({ fold: "ann", i, m }); continue; }
      if (isHb(m)) { if (!hb) hb = { fold: "hb", i, polls: [] }; hb.polls.push({ i, t: m.t, id: m.id }); continue; }
      flushH();
      if (isToolsOnly(m)) { out.push({ fold: "tools", i, m }); continue; }
      out.push({ i, m });
    }
    flushH(); return out;
  };
  const attHtml = list => {
    if (!list?.length) return "";
    return `<div class="cr-atts">${list.map((a, i) => a.kind === "image"
      ? `<button type="button" class="cr-thumb" data-img="${i}" aria-label="查看大图 ${safe(a.name || "图片")}"><img src="${safe(picOf(a))}" alt="${safe(a.name || "图片")}"></button><button type="button" class="btn sm" data-dl="${i}">下载</button>`
      : a.kind === "audio" ? `<div class="cr-attf">${icon("voice")}<span class="grow"><b>${safe(a.name || "语音")}</b><small>${safe(bytes(a.size || 0))}</small><audio controls preload="none" src="${safe(a.url || "")}"></audio></span><button type="button" class="btn sm" data-dl="${i}">下载</button></div>`
      : a.kind === "video" ? `<div class="cr-attf">${icon("play")}<span class="grow"><b>${safe(a.name || "视频")}</b><small>${safe(bytes(a.size || 0))}</small><video controls preload="none" src="${safe(a.url || "")}"></video></span><button type="button" class="btn sm" data-dl="${i}">下载</button></div>`
      : `<div class="cr-attf">${icon("file")}<span class="grow"><b>${safe(a.name || "文件")}</b><small>${safe(bytes(a.size || 0))}</small></span><button type="button" class="btn sm" data-dl="${i}">下载</button></div>`).join("")}</div>`;
  };
  const openPic = a => {
    const d = document.createElement("dialog"); d.className = "cr-dlg cr-lb";
    d.innerHTML = `<div class="cr-in"><header><h2>${safe(a.name || "图片")}</h2><button type="button" class="btn sm" data-dlpic>下载</button><button type="button" class="ib" data-x aria-label="关闭">${icon("close")}</button></header><div class="cr-body"><img src="${safe(picOf(a))}" alt="${safe(a.name || "图片")}"></div></div>`;
    d.querySelector("[data-dlpic]").onclick = () => { const img = d.querySelector("img"); fetch(img.src).then(r => r.blob()).then(b => saveBlob(a.name || "图片.png", b)).catch(() => toast("没能下载")); };
    const shut = () => { d.close(); d.remove(); };
    d.querySelector("[data-x]").onclick = shut; d.addEventListener("cancel", e => { e.preventDefault(); shut(); }); d.addEventListener("click", e => { if (e.target === d) shut(); });
    document.body.append(d); d.showModal();
  };
  const DRAFT_NS = "hs-rd-draft:";
  const drafts = new Map();
  const draftWait = new Map();
  const blobKeep = new Set();
  const draftStore = () => { try { return sessionStorage; } catch { return null; } };
  const readDraftText = id => { try { return draftStore()?.getItem(DRAFT_NS + id) || ""; } catch { return ""; } };
  const writeDraftText = (id, text) => {
    try {
      const s = draftStore(); if (!s) return;
      if (text) s.setItem(DRAFT_NS + id, text); else s.removeItem(DRAFT_NS + id);
    } catch {}
  };
  const cancelDraftWrite = id => { const t = draftWait.get(id); if (t) clearTimeout(t); draftWait.delete(id); };
  const flushDraftText = id => { cancelDraftWrite(id); writeDraftText(id, drafts.get(id)?.text || ""); };
  const queueDraftText = id => {
    cancelDraftWrite(id);
    draftWait.set(id, setTimeout(() => { draftWait.delete(id); writeDraftText(id, drafts.get(id)?.text || ""); }, 160));
  };
  const blobUrl = file => { const url = URL.createObjectURL(file); blobKeep.add(url); return url; };
  const urlHeld = url => {
    for (const d of drafts.values()) if (d.files.some(f => f.url === url)) return true;
    for (const list of Object.values(MSG)) if ((list || []).some(m => (m.atts || []).some(a => a.url === url))) return true;
    return false;
  };
  const dropBlob = url => {
    if (!url || !blobKeep.has(url) || urlHeld(url)) return;
    try { URL.revokeObjectURL(url); } catch {}
    blobKeep.delete(url);
  };
  const dropFiles = files => { (files || []).forEach(f => dropBlob(f.url)); };
  const dropDraft = id => {
    cancelDraftWrite(id);
    const files = drafts.get(id)?.files || [];
    drafts.delete(id);
    dropFiles(files);
    try { draftStore()?.removeItem(DRAFT_NS + id); } catch {}
  };
  const clearDrafts = () => {
    [...new Set([...drafts.keys(), ...draftWait.keys()])].forEach(dropDraft);
    try {
      const s = draftStore(); if (!s) return;
      const keys = [];
      for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && k.startsWith(DRAFT_NS)) keys.push(k); }
      keys.forEach(k => s.removeItem(k));
    } catch {}
  };
  const draftOf = id => {
    if (!drafts.has(id)) drafts.set(id, { text: readDraftText(id), dest: "self", files: [] });
    return drafts.get(id);
  };
  const mediaUrl = f => isImg(f) || /^audio\//.test(f.type || "") || /^video\//.test(f.type || "") ? blobUrl(f) : "";

  const PEOPLE = {
    ache: { n: "阿澈", qq: "尾号 3a91", openId: "demo-ache", note: "常来开黑，周六的时间是他定的" },
    xiaoman: { n: "小满", qq: "尾号 8c20", openId: "demo-xiaoman", note: "说话轻，容易晚到" },
    beibei: { n: "北北", qq: "尾号 11d4", openId: "demo-beibei", note: "这周要带新人" },
    laozhou: { n: "老周", qq: "尾号 55e2", openId: "demo-laozhou", note: "前端互助群里问布局" },
    owner: { n: "主人", qq: "管理员", openId: "demo-owner", note: "私聊对象" },
  };

  const PAGES = [
    ["overview", "概览", "home", "概览 首页"], ["sessions", "会话", "chat", "会话 聊天"], ["hoshino", "星野", "paw", "星野 电话 自拍 小窝"], ["usage", "用量", "model", "用量 额度"],
    ["usage/cost", "消耗详情", "model", "消耗 估价"], ["persona", "性格", "people", "性格"], ["voice", "语音", "voice", "语音"], ["stickers", "表情", "smile", "表情"],
    ["memory", "记忆", "brain", "记忆 记忆库"], ["groups", "群", "group", "群"], ["behavior", "主动行为参数", "bolt", "主动行为"], ["cli", "原生 CLI", "term", "cli"], ["abilities", "能力与任务", "plug", "能力 任务 插件"],
    ["links", "渠道与线路", "channel", "渠道 线路 延迟"], ["access", "权限", "shield", "权限 审批"], ["logs", "日志与诊断", "logs", "日志"], ["config", "网关配置", "gear", "配置"],
    ["more", "更多", "more", "更多"],
    ["phone", "电话", "voice", "电话 打电话 通话"], ["selfie", "自拍", "image", "自拍 拍自拍"], ["album", "相册", "image", "相册 私人相册 照片"],
    ["nook", "小窝", "paw", "小窝 星野の小窝 房间"], ["sky", "记忆星空", "sparkle", "星空 记忆星空 星星"], ["opinions", "独立观点", "heart", "观点 独立观点 看法"],
  ];
  const DEST_NOTE = {
    self: "只发到控制台，不会同步到 QQ。可以带图片和文件。",
    qq: "发给星野，并同步到 QQ。可以带图片和文件。",
    as: "会以星野身份直发，不经过她思考，发出后无法撤回。这个模式不支持附件。",
  };
  const DEST_PH = { self: "给星野发消息，只留在控制台", qq: "给星野发消息，并同步到 QQ", as: "以星野的身份直接发出" };
  let opinionOn = 0, lastAlbum = 28, lastMem = 86;
  const readOpinion = () => {
    const sw = document.querySelector('[data-cp="believe"], [data-k="believe"]');
    if (sw) opinionOn = sw.getAttribute("aria-checked") === "true" ? 1 : 0;
  };
  const albumCount = () => {
    const t = document.querySelector(".cp-count")?.textContent || "";
    const n = +(t.match(/(\d+)\s*张/) || [])[1];
    if (n) lastAlbum = n;
    return lastAlbum;
  };
  const memBrowse = () => {
    const notes = [...document.querySelectorAll(".ps-note")].map(el => el.textContent || "");
    const hit = notes.find(t => t.includes("记忆库正常") || t.includes("能按人、按群翻看"));
    const n = +(hit?.match(/翻看的是\s*(\d+)\s*条/) || [])[1];
    if (n) lastMem = n;
    return lastMem;
  };
  const readCounts = () => { readOpinion(); albumCount(); memBrowse(); };
  const SKILLS = [
    { id: "video", n: "视频剪辑", d: "截取、压缩、转格式" },
    { id: "github", n: "代码仓库", d: "看提交、提问题、查构建结果" },
    { id: "weather", n: "天气", d: "查当前天气和未来三天" },
    { id: "translate", n: "翻译", d: "中英日互译，保留语气" },
    { id: "summary", n: "长文总结", d: "把文章和聊天记录压成要点" },
    { id: "docker", n: "容器管理", d: "看容器状态和日志" },
    { id: "draw", n: "画图表", d: "把数据画成折线图或柱状图" },
  ];
  const CFGS = [
    { p: "agents.defaults.thinkingDefault", n: "默认思考强度", d: "越高越慢，也越费额度", v: "low" },
    { p: "agents.defaults.heartbeat.every", n: "心跳间隔", d: "多久醒来看一次有没有要跟进的事", v: "25 分钟" },
    { p: "messages.groupChat.historyLimit", n: "带入多少条历史", d: "条数越多越懂上下文", v: "40 条" },
    { p: "gateway.port", n: "监听端口", d: "控制台和渠道都连这个端口", v: "18789" },
    { p: "agents.defaults.userTimezone", n: "时区", d: "影响她说的时间和定时任务", v: "Asia/Singapore" },
    { p: "agents.defaults.fastModeDefault", n: "默认快速模式", d: "回得更快，额度用得更多", v: "关" },
    { p: "gateway.bind", n: "谁能连进来", d: "仅本机最安全", v: "仅本机" },
  ];

  const searchOpen = () => {
    if ($(".cr-dlg[data-search]")) return;
    const d = document.createElement("dialog"); d.className = "cr-dlg cr-search"; d.dataset.search = "1";
    d.innerHTML = `<div class="cr-in"><header><h2>搜索</h2><button type="button" class="ib" data-x aria-label="关闭">${icon("close")}</button></header>
      <div class="cr-body"><label class="find">${icon("search")}<input type="search" placeholder="搜聊天、会话、电话、自拍、相册、小窝、星空、观点…" aria-label="搜索" autocomplete="off"></label><div class="cr-hits" role="listbox"></div></div></div>`;
    const q = $("input", d), box = $(".cr-hits", d);
    let hits = [], sel = 0;
    const hl = (t, s) => { const e = safe(t); if (!s) return e; const re = new RegExp(safe(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"); return e.replace(re, m => `<mark>${m}</mark>`); };
    const collect = () => {
      const s = q.value.trim().toLowerCase();
      const pages = PAGES.filter(([k, t, , a]) => !s || (t + k + (a || "")).toLowerCase().includes(s)).map(([k, t, i, a]) => ({ kind: "页面", t, d: a && s ? a : "", href: "#/" + k, i }));
      const ss = SESS.filter(x => !s || (x.n + subOf(x) + x.id).toLowerCase().includes(s)).map(x => ({ kind: "会话", t: x.n, d: subOf(x) + "，" + x.id, href: "#/sessions/" + x.id, i: "chat" }));
      const ms = [];
      if (s) for (const x of SESS) for (const m of MSG[x.id] || []) if ((m.text || "").toLowerCase().includes(s) && !isAnn(m) && !isHb(m)) ms.push({ kind: "聊天", t: m.text, d: x.n + "，" + m.who, href: "#/sessions/" + x.id, mid: m.id, i: "chat", msg: 1 });
      const MSG_CAP = 5;
      const more = ms.length > MSG_CAP;
      const msShow = more ? ms.slice(0, MSG_CAP) : ms;
      const sk = SKILLS.filter(x => !s || (x.n + x.d + x.id).toLowerCase().includes(s)).map(x => ({ kind: "技能", t: x.n, d: x.d, href: "#/abilities/skill-" + x.id, i: "plug" }));
      const cf = CFGS.filter(x => !s || (x.n + x.p + x.d).toLowerCase().includes(s)).map(x => ({ kind: "配置", t: x.n, d: x.p + (x.v ? "，" + x.v : ""), href: "#/config", i: "gear", cfg: x.p, cfgName: x.n }));
      hits = (s ? [...msShow, ...(more ? [{ kind: "提示", t: `消息结果太多，只显示前 ${MSG_CAP} 条，换个更具体的词试试`, d: "", i: "search", none: 1 }] : []), ...ss, ...sk, ...cf, ...pages] : pages).slice(0, 40); sel = 0; paint();
    };
    const paint = () => {
      box.innerHTML = hits.length ? hits.map((x, i) => `<button type="button" class="cr-hit" data-i="${i}" role="option" ${i === sel ? 'aria-selected="true"' : ""} ${x.none ? "disabled" : ""}>${icon(x.i)}<span class="grow"><b>${x.msg ? hl(x.t, q.value.trim()) : safe(x.t)}</b>${x.d ? `<small>${safe(x.d)}</small>` : ""}</span><span class="tag">${x.kind}</span></button>`).join("") : `<div class="cr-empty">没有找到「${safe(q.value)}」</div>`;
    };
    const shut = () => { document.querySelectorAll("dialog.cr-search").forEach(x => { if (x.open) x.close(); x.remove(); }); };
    const go = x => {
      if (!x || x.none) return; shut();
      if (x.mid) sessionStorage.setItem("hs-jump", x.mid);
      if (x.cfg) { sessionStorage.setItem("hs-cfg", x.cfg); sessionStorage.setItem("hs-cfg-name", x.cfgName || x.t); }
      if (/^#\/sessions\/./.test(x.href) && !/^#\/sessions\/./.test(location.hash)) sessionStorage.setItem("hs-from", location.hash && location.hash !== "#" ? location.hash : "#/sessions");
      location.hash = x.href;
    };
    q.oninput = collect;
    q.onkeydown = e => { if (e.key === "ArrowDown") { sel = Math.min(sel + 1, hits.length - 1); paint(); e.preventDefault(); } if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); paint(); e.preventDefault(); } if (e.key === "Enter") go(hits[sel]); };
    box.onclick = e => { const b = e.target.closest("[data-i]"); if (b) go(hits[+b.dataset.i]); };
    d.querySelector("[data-x]").onclick = () => shut();
    d.addEventListener("cancel", e => { e.preventDefault(); shut(); });
    d.addEventListener("click", e => { if (e.target === d) shut(); });
    document.body.append(d); d.showModal(); collect(); q.focus();
  };

  const kv = rows => `<dl class="cr-kv">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
  let serverAt = sgAgo(1), serverStale = 1, s2At = sgAgo(1);
  const moodNow = () => { try { return HS.nookMood?.() || null; } catch { return null; } };
  const moodCard = () => {
    const m = moodNow();
    const title = !m || m.id === "grudge" ? "今天有点记仇。" : `今天${m.label}。`;
    const extra = !m || m.id === "grudge" ? "记仇本上有 3 条。" : m.reason;
    return `<section class="cr-mood" aria-label="今日心情"><p>今日心情</p><h2>${safe(title)}</h2><small>${safe(extra)} 今天和 14 个人聊过。</small></section>`;
  };
  const gwCard = () => live.gw
    ? `<section class="sec cr-gw"><header><h2>网关进程</h2><small class="num">运行中，6 天 4 小时</small></header><div class="block cr-gw-grid">
        <div><span>状态</span><b>运行中</b><small>版本 2026.12.24</small></div>
        <div><span>内存</span><b class="num">186 MB</b><small>PID 1842</small></div>
        <div><span>CPU</span><b class="num">3%</b><small>占用</small></div>
        <div><span>已运行</span><b class="num">6 天</b><small>4 小时</small></div></div></section>`
    : `<section class="sec cr-gw"><header><h2>网关进程</h2><small>连不上</small></header><div class="block cr-gw-grid">
        <div><span>状态</span><b>连不上</b><small>版本 —</small></div>
        <div><span>内存</span><b>—</b><small>PID —</small></div>
        <div><span>CPU</span><b>—</b><small>占用</small></div>
        <div><span>已运行</span><b>—</b><small>—</small></div></div></section>`;
  const extras = () => {
    const srv = fold("server", `<span class="cr-sum"><b>服务器</b><span>虚拟机运行中，流量 42%</span>${icon("chev")}</span>`,
      `${kv([["名称", "洛杉矶"], ["账面", "active"], ["虚拟机", "running"], ["服务 ID", "18420"], ["IPv4", "203.0.113.18"], ["IPv6", "2001:db8:1a::18"], ["主机名", "la-1"], ["开通", "2025-11-02"], ["到期", "2027-01-02"], ["周期", "年付"], ["流量", "420 / 1000 GB，剩 580 GB"], ["磁盘", "34.4 / 40 GB"]])}
       <p class="cr-note">账面状态与虚拟机运行状态分开看，二者都不表示网络可达。${serverStale ? `显示的是 ${safe(serverAt)} 的缓存（上次成功采样）` : `控制台采样 ${safe(serverAt)}`}。来源更新时间 2026-12-24 00:58（无时区，未做时区转换）</p>
       <details class="cr-raw"><summary>原始读数</summary>
         <p class="cr-note">单位未确认，不能当成上面的百分比或容量。</p>
         ${kv([["CPU 原始值", "1842"], ["内存原始值", "2684 / 4096"], ["Uptime 原始值", "3542400"]])}</details>
       <div class="cr-acts"><button type="button" class="btn" data-ss>${icon("refresh")}刷新</button></div>`);
    const s2 = fold("sub2", `<span class="cr-sum"><b>sub2api</b><span>正常，只读</span>${icon("chev")}</span>`,
      kv([["服务", "运行中"], ["本机 /health", "正常，12 ms"], ["公网 /health", "正常，48 ms"], ["PostgreSQL 18", "运行中"], ["Redis", "运行中"], ["内存", "214 MB，上限 512 MB"], ["已运行", "12 天"], ["重启次数", "1"], ["版本", "1.8.2"], ["公网入口", "https://api.example.test"], ["采样", "采样于 " + s2At + "，后端缓存 30 秒"]]));
    const qq = live.qq
      ? fold("qq", `<span class="cr-sum"><b>QQ 连接</b><span>在线，收发正常</span>${icon("chev")}</span>`,
        kv([["状态", "在线"], ["账号", "星野"], ["最近连上", "今天 00:12"], ["最近消息", `${sgAgo(18)}，摸鱼小分队`], ["说明", "连接稳定，消息收发正常"]]))
      : fold("qq", `<span class="cr-sum"><b>QQ 连接</b><span>掉线</span>${icon("chev")}</span>`,
        kv([["状态", "掉线"], ["断开", "00:52"], ["说明", "网关仍在运行，控制台正在重连"]]));
    return `<section class="sec"><header><h2>运行情况</h2></header><div class="block">${srv}${s2}${qq}</div></section>`;
  };

  const row = (s, cur) => `<div class="cr-row" ${cur === s.id ? 'aria-current="true"' : ""}>
      <a href="#/sessions/${s.id}"><span class="av ${s.dm ? "dm" : ""}">${safe(s.n[0])}</span>
      <span class="grow"><b class="cut">${s.pin ? `<span class="cr-pin">${icon("pin")}</span> ` : ""}${safe(s.n)}</b><small>${safe(subOf(s)).replaceAll("，", "，<wbr>")}<span class="cr-sid">，${safe(s.id)}</span></small></span>
      <span class="when num">${safe(s.t)}${s.run ? '<span class="tag run">正在回复</span>' : s.un ? `<span class="tag">${s.un} 条未读</span>` : ""}</span></a>
      <button type="button" class="ib" data-row="${s.id}" aria-label="会话操作：${safe(s.n)}">${icon("more")}</button></div>`;

  const listHtml = (id, q) => {
    const hit = s => !q || (s.n + s.id + subOf(s) + (MSG[s.id] || []).map(m => m.text).join(" ")).toLowerCase().includes(q);
    const all = SESS.filter(hit);
    const pins = all.filter(s => s.pin);
    const grouped = GROUPS.map(g => ({ g, items: all.filter(s => s.g === g.id && !s.pin) }));
    const rest = all.filter(s => !s.pin && !s.g);
    const block = items => items.length ? `<div class="block">${items.map(s => row(s, id)).join("")}</div>` : `<div class="block"><div class="item"><span class="grow"><small>这一组还没有会话</small></span></div></div>`;
    return `${bar("会话", `<button class="ib" data-new aria-label="新建会话">${icon("plus")}</button>`)}
      <label class="find cr-find">${icon("search")}<input data-sessq value="${safe(q)}" placeholder="搜名字、编号或聊天内容" aria-label="搜索会话"></label>
      ${pins.length ? `<section class="sec"><header><h2>置顶</h2></header>${block(pins)}</section>` : ""}
      ${grouped.map(({ g, items }) => `<details class="sec cr-grp" data-gid="${g.id}" ${collapsed.has(g.id) ? "" : "open"}><summary><b>${safe(g.name)}</b><small class="num">${items.length}</small><button type="button" class="ib" data-gmenu="${g.id}" aria-label="分组操作">${icon("more")}</button></summary>${block(items)}</details>`).join("")}
      <details class="sec cr-grp" data-gid="_" ${collapsed.has("_") ? "" : "open"}><summary><b>未分组</b><small class="num">${rest.length}</small></summary>${block(rest)}</details>
      <button type="button" class="btn cr-newg" data-newg>${icon("plus")}新建分组</button>`;
  };

  const foldRow = (row, s) => {
    if (row.fold === "ann") {
      const k = "a" + (row.m.id || row.i), on = revealK.has(k);
      return `<div class="cr-fold" data-mi="${row.i}"><details class="tools" ${on ? "open" : ""}><summary>${icon("bell")}一条内部通知</summary>${on ? `<div class="cr-annraw"><p class="cr-note">已把密码、密钥这类内容打码。只能在这里看，不能复制或引用。</p><div class="cr-annbox" draggable="false">${safe(maskSecrets(row.m.text))}</div></div>` : `<p class="cr-note">内部内容已隐藏</p>`}</details>${on ? `<button type="button" class="btn sm" data-unreveal="${safe(k)}">收起原文</button>` : `<button type="button" class="btn sm" data-reveal="${safe(k)}">查看原文</button>`}<span class="num dim">${safe(row.m.t)}</span></div>`;
    }
    if (row.fold === "hb") {
      return `<div class="cr-fold" data-mi="${row.i}"><details class="tools"><summary>${icon("sleep")}保活 ${row.polls.length} 次</summary><div class="cr-hbs">${row.polls.map(p => `<span class="tag">${safe(p.t)}</span>`).join("")}</div></details><span class="num dim">${safe(row.polls[0].t)}${row.polls.length > 1 ? "–" + safe(row.polls[row.polls.length - 1].t) : ""}</span></div>`;
    }
    if (row.fold === "tools") {
      const m = row.m;
      return `<div class="cr-fold" data-mi="${row.i}"><details class="tools" open><summary>${icon("wrench")}查了 ${m.tools.length} 处，没有正文</summary><ol>${m.tools.map(t => `<li><code>${safe(t.name)}</code><span class="num dim">${safe(t.ms)}</span></li>`).join("")}</ol></details><span class="num dim">${safe(m.t)}</span></div>`;
    }
    return msgHtml(row.m, row.i, s);
  };
  const msgHtml = (m, i, s) => {
    if (m.role === "sys") return `<div class="cr-sys" data-mi="${i}">${safe(m.text)}</div>`;
    if (m.role === "bot") {
      const d = delivOf(m, s);
      return `<div class="m bot" data-mi="${i}"><canvas class="hs-face" width="48" height="48" aria-hidden="true"></canvas><div>
      ${m.tools ? `<details class="tools"><summary>${icon("chev")}查了 ${m.tools.length} 处</summary><ol>${m.tools.map(t => `<li><code>${safe(t.name)}</code><span class="num dim">${safe(t.ms)}</span></li>`).join("")}</ol></details>` : ""}
      <div class="cr-md">${md(m.text)}</div>${attHtml(m.atts)}${m.recalled ? `<div class="foot"><span>已在 QQ 撤回</span></div>` : ""}
      <div class="foot num"><button type="button" class="cr-deliv ${d.c}" data-deliv="${i}">${safe(d.t)}</button><span>${safe((m.model === "mimo" ? "MiMo" : m.model) || modelShort(s || {}))}</span>${m.tok != null ? `<span>${safe(tokText(m.tok))}</span>` : ""}${m.sec != null ? `<span>用时约 ${m.sec} 秒</span>` : ""}<span>${safe(m.t)}</span></div></div></div>`;
    }
    const me = m.role === "me";
    const sid = m.sid || (s?.kind === "dm" && m.role === "user" ? "owner" : "");
    const face = sid ? `<button type="button" class="hs-qqbtn" data-prof="${safe(sid)}" aria-label="${safe(m.who)}的头像"><img class="hs-qq" src="${qqFace(sid)}" alt=""></button>` : "";
    const src = m.src || (me ? "控制台" : s?.kind === "group" || s?.kind === "dm" ? "QQ" : "");
    const body = `<div><div class="who">${safe(m.who)}${src ? `<span class="tag">${src}</span>` : ""}</div><div class="bub"><div class="cr-md">${md(m.text)}</div>${attHtml(m.atts || (m.files || []).map(f => typeof f === "string" ? { kind: "file", name: f, size: 0 } : f))}</div></div>`;
    return `<div class="m ${me ? "me" : sid ? "user" : ""}" data-mi="${i}">${face}${body}</div>`;
  };

  const chatHtml = s => {
    const all = MSG[s.id] || [], v = viewOf(s.id), rows = foldChat(all, v.from, v.to);
    const d = draftOf(s.id);
    const older = v.from > 0, newer = v.to < all.length;
    const back = sessionStorage.getItem("hs-from") || "#/sessions";
    return `<div class="chat">
      <div class="bar"><a class="ib back" href="${safe(back)}" aria-label="返回">${icon("back")}</a><h1>${safe(s.n)}<small>${safe(subOf(s))}，思考：${thinkName(s.think)}${s.lock ? "，模型已锁定" : ""}</small></h1>
        <button class="ib" data-search aria-label="搜索">${icon("search")}</button>
        <button class="ib" data-tune aria-label="模型和思考">${icon("tune")}</button>
        <button class="ib" data-cmenu aria-label="会话菜单">${icon("more")}</button></div>
      <div class="msgs">
        <div class="cr-hist">${older ? `<button type="button" class="btn" data-older>加载更早的消息</button>` : `<div class="cr-count">这就是最早的消息</div>`}
          <div class="cr-count num">共 ${all.length} 条消息${HIST[s.id]?.window ? `，网关窗口内 ${HIST[s.id].window} 条` : ""}，已显示 ${v.to - v.from} 条${HIST[s.id]?.sendLogFrom ? `。发送日志从 ${HIST[s.id].sendLogFrom} 起才有，更早的「已发到 QQ」是推断的` : ""}</div></div>
        ${s.resetAt != null ? `<div class="cr-sys">会话已重置。上面的记录还在，只是不再带入新对话。</div>` : ""}
        ${rows.map(row => foldRow(row, s)).join("")}
        ${newer ? `<div class="cr-hist"><div class="cr-count">正在查看历史消息</div><button type="button" class="btn" data-newer>加载较新的消息</button><button type="button" class="btn" data-latest>回到最新</button></div>` : ""}
      </div>
      <form class="comp" data-dest="${d.dest}" data-sid="${s.id}">
        <div class="cr-tray" ${d.files.length ? "" : "hidden"}>${d.files.map((f, i) => `<div class="cr-chip">${icon(isImg(f) ? "image" : "file")}<span>${safe(f.name)}</span><button type="button" class="ib" data-rmf="${i}" aria-label="移除 ${safe(f.name)}">${icon("close")}</button></div>`).join("")}</div>
        <textarea rows="1" placeholder="${safe(DEST_PH[d.dest] || DEST_PH.self)}" aria-label="消息">${safe(d.text)}</textarea>
        <div class="note">${safe(DEST_NOTE[d.dest] || DEST_NOTE.self)}</div>
        <div class="cr-keep">文字草稿留在这个标签页，刷新后还能看到。附件不会保存。刷新后发送方式回到「只留在控制台」。</div>
        <div class="row"><div class="dest" role="group" aria-label="发到哪里"><button type="button" data-d="self" aria-pressed="${d.dest === "self"}">控制台</button><button type="button" data-d="qq" aria-pressed="${d.dest === "qq"}">同步 QQ</button><button type="button" data-d="as" aria-pressed="${d.dest === "as"}">以她发言</button></div>
        ${s.run ? `<button type="button" class="ib cr-abort" data-abort aria-label="中止正在进行的回复">${icon("stop")}</button>` : ""}
        <input class="cr-file" type="file" accept="image/*" multiple data-pick="img">
        <input class="cr-file" type="file" multiple data-pick="file">
        <button type="button" class="ib" data-imgpk aria-label="添加图片">${icon("image")}</button>
        <button type="button" class="ib" data-clip aria-label="添加文件">${icon("clip")}</button><button class="ib go" aria-label="发送">${icon("send")}</button></div></form>
    </div>`;
  };

  let sessQ = "";
  const saveDraft = () => {
    const f = $(".comp[data-sid]"); if (!f) return;
    const d = draftOf(f.dataset.sid), ta = $("textarea", f);
    d.text = ta.value; d.dest = f.dataset.dest || "self";
    flushDraftText(f.dataset.sid);
  };

  const renameSess = async s => {
    const v = await prompt("改名", s.n, "给这个会话起个名字"); if (v == null) return;
    const n = v.trim(); if (!n) { s.n = s.raw || s.id; toast("已恢复原名"); HS.redraw(); return; } s.n = n; toast("已改名"); HS.redraw();
  };
  const moveSess = async s => {
    const k = await menu("移到分组", [{ k: "", t: "未分组", on: !s.g }, ...GROUPS.map(g => ({ k: g.id, t: g.name, on: s.g === g.id })), { k: "__new", t: "新建分组", i: "plus" }]);
    if (k == null) return;
    if (k === "__new") { const n = await prompt("新建分组", "", "比如：家人、读书会"); if (!n?.trim()) return; const id = "g" + Date.now(); GROUPS.push({ id, name: n.trim() }); s.g = id; }
    else s.g = k || null;
    toast(s.g ? `已移到「${gname(s.g)}」` : "已移出分组"); HS.redraw();
  };
  const tuneSess = async s => {
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    const defRef = primary || "openai/gpt-6-luna";
    const cur = s.model || "";
    const mis = !s.lock && !rtFits(s.runtime, cur || defRef);
    d.innerHTML = `<form class="cr-in"><header><h2>模型和思考</h2></header><div class="cr-body">
      <label class="cr-field"><span>模型</span><select class="cr-sel" name="model" ${s.lock ? "disabled" : ""}><option value="" ${cur ? "" : "selected"}>跟随默认（${safe(defRef)}）</option>${MODELS.map(m => `<option value="${m.ref}" ${m.ref === cur ? "selected" : ""} ${m.available === 0 && m.ref !== cur ? "disabled" : ""}>${safe(m.n)} · ${safe(m.p)}${m.available === 0 ? "（不可用）" : ""}</option>`).join("")}</select></label>
      ${mis ? `<div class="cr-mis"><span>现在的引擎是 ${safe(rtName(s.runtime))}，和 ${safe((MODELS.find(x => x.ref === (cur || defRef)) || {}).n || "这个模型")} 不配套</span><button type="button" class="btn sm" data-rtauto>改回自动</button></div>` : ""}
      <p class="cr-note">${s.lock ? "这个会话的模型被锁定了，这里只能调思考强度。" : "换模型时会自动配好引擎，不用自己选。跟随默认时，用网关里的默认模型和思考。"}保存后，这个会话下一轮回复会按新设置来。</p>
      <div class="cr-field"><span>思考强度</span><div class="cr-seg" data-th>${THINK.map(([k, t]) => `<button type="button" data-t="${k}" aria-pressed="${k === s.think}">${t}</button>`).join("")}</div></div></div>
      <footer><button type="button" class="btn" data-no>取消</button><button class="btn pri">保存</button></footer></form>`;
    let th = s.think;
    d.querySelector("[data-th]").onclick = e => { const b = e.target.closest("[data-t]"); if (!b) return; th = b.dataset.t; d.querySelectorAll("[data-t]").forEach(x => x.setAttribute("aria-pressed", x === b)); };
    d.querySelector("[data-rtauto]")?.addEventListener("click", () => { s.runtime = ""; toast("已改回自动"); d.close(); d.remove(); HS.redraw(); });
    const end = ok => { d.close(); d.remove(); if (ok) { if (!s.lock) { s.model = d.querySelector("[name=model]").value; if (!rtFits(s.runtime, s.model || defRef)) s.runtime = ""; } s.think = th; toast("设置已保存"); HS.redraw(); } };
    d.querySelector("[data-no]").onclick = () => end(false);
    d.querySelector("form").onsubmit = e => { e.preventDefault(); end(true); };
    d.addEventListener("cancel", e => { e.preventDefault(); end(false); });
    document.body.append(d); d.showModal();
  };
  const rowMenu = async s => {
    const k = await menu(safe(s.n), [
      { k: "open", t: "打开会话", i: "chat" }, { k: "rename", t: "改名", i: "pencil" },
      { k: "pin", t: s.pin ? "取消置顶" : "置顶", i: "pin" }, { k: "group", t: "移到分组", d: "现在：" + gname(s.g) },
      { k: "tune", t: "模型和思考", i: "tune" },
    ]);
    if (k === "open") location.hash = "#/sessions/" + s.id;
    if (k === "rename") renameSess(s);
    if (k === "pin") { s.pin = s.pin ? 0 : 1; toast(s.pin ? "已置顶" : "已取消置顶"); HS.redraw(); }
    if (k === "group") moveSess(s);
    if (k === "tune") tuneSess(s);
  };
  const chatMenu = async s => {
    const items = [
      { k: "rename", t: "改名", i: "pencil" }, { k: "tune", t: "模型和思考", i: "tune", d: s.model + "，思考 " + thinkName(s.think) },
      { k: "group", t: "移到分组", d: "现在：" + gname(s.g) },
    ];
    if (s.kind === "group") items.push({ k: "inter", t: "互动统计", i: "group" }, { k: "digest", t: "群报", i: "digest" });
    items.push({ k: "compact", t: "压缩上下文", d: "让对话轻一些，不会删记录" }, { k: "reset", t: "重置会话", d: "对话从头开始，记录还在" }, { k: "delete", t: "删除会话", d: "删了不能恢复", i: "trash", bad: 1 });
    const k = await menu(safe(s.n), items);
    if (k === "rename") return renameSess(s);
    if (k === "tune") return tuneSess(s);
    if (k === "group") return moveSess(s);
    if (k === "inter") { location.hash = "#/groups/g-" + s.id; return; }
    if (k === "digest") { location.hash = "#/groups/digest"; return; }
    if (k === "compact") { toast("上下文已压缩，聊天记录还在"); return; }
    if (k === "reset") {
      if (!await ask({ title: "重置这个会话？", body: `<p>「${safe(s.n)}」的对话会从头开始，之前的上下文不再带入。聊天记录还留着。</p>`, ok: "重置" })) return;
      s.resetAt = (MSG[s.id] || []).length; dropDraft(s.id); toast("会话已重置，聊天记录还在"); HS.redraw(); return;
    }
    if (k === "delete") {
      if (!await ask({ title: "删除会话", body: `<p>「${safe(s.n)}」和它的全部聊天记录会被永久删除，无法恢复。</p>`, ok: "继续", bad: 1 })) return;
      if (!await ask({ title: "最后确认一次", body: "<p>真的要删掉吗？这里发生过的对话会一起消失。</p>", ok: "永久删除", bad: 1, type: "删除" })) return;
      const i = SESS.indexOf(s); if (i >= 0) SESS.splice(i, 1);
      const gone = (MSG[s.id] || []).flatMap(m => m.atts || []);
      dropDraft(s.id); delete MSG[s.id]; dropFiles(gone); toast("会话已删除"); location.hash = "#/sessions";
    }
  };
  const askRegen = () => new Promise(res => {
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    d.innerHTML = `<div class="cr-in"><header><h2>重新生成这条回复？</h2></header><div class="cr-body"><p>会按这一轮重新回答。旧回复保留，不会自动在 QQ 撤回。</p>
      <label class="cr-check"><input type="checkbox" data-qq><span><b>同时发到 QQ</b><small>默认不勾：只在控制台。勾上会作为一条主动消息发到 QQ</small></span></label></div>
      <footer><button type="button" class="btn" data-no>取消</button><button type="button" class="btn pri" data-yes>重新生成</button></footer></div>`;
    const end = v => { d.close(); d.remove(); res(v); };
    d.querySelector("[data-no]").onclick = () => end(null);
    d.querySelector("[data-yes]").onclick = () => end({ qq: d.querySelector("[data-qq]").checked });
    d.addEventListener("cancel", e => { e.preventDefault(); end(null); });
    document.body.append(d); d.showModal();
  });
  const doRegen = async (s, m) => {
    const pick = await askRegen(); if (!pick) return;
    if (pick.qq && !await ask({ title: "新回复也要发到 QQ？", body: "<p>会占用一次主动消息额度；旧回复也还留在 QQ 里。</p>", ok: "确认，发到 QQ", bad: 1 })) return;
    MSG[s.id].push({ id: "r" + Date.now(), role: "bot", who: "星野", text: "我按刚才那一轮重新说一遍：还是按原来定的来。", t: "刚刚", recallUntil: Date.now() + 120000, model: (s.model || "openai/gpt-6-luna").split("/")[1], tok: 1340, delivery: pick.qq ? "sent" : "silent", deliveryConfidence: pick.qq ? "high" : "", deliveryReason: pick.qq ? "qq-send-ok" : "no-channel" });
    win[s.id] = { from: Math.max(0, MSG[s.id].length - 8), to: MSG[s.id].length }; s.run = 0;
    toast(pick.qq ? "已重新生成，并同时发到 QQ" : "已重新生成，只留在控制台"); HS.redraw();
  };
  const INTER = {
    moyu: { ache: { messages: 18, replies: 11, silences: 3 }, xiaoman: { messages: 9, replies: 6, silences: 2 }, beibei: { messages: 7, replies: 4, silences: 1 } },
    fe: { laozhou: { messages: 6, replies: 4, silences: 1 }, xiaoman: { messages: 3, replies: 2, silences: 0 } },
    game: { beibei: { messages: 5, replies: 3, silences: 1 } },
  };
  const openProf = (sid, who, sessId) => {
    if (!PEOPLE[sid]) PEOPLE[sid] = { n: who || "群友", qq: "未知", note: "", openId: "", alias: "" };
    const p = PEOPLE[sid];
    const it = sessId && INTER[sessId]?.[sid];
    const box = document.createElement("dialog"); box.className = "cr-dlg";
    box.innerHTML = `<form class="cr-in"><header><h2>${safe(p.alias || p.n)}</h2><button type="button" class="ib" data-x aria-label="关闭">${icon("close")}</button></header><div class="cr-body">
      <p><img class="hs-qq" src="${qqFace(sid)}" alt="" width="56" height="56" style="border-radius:50%"></p>
      ${it ? `<div class="cr-itmini"><span>发言 <b>${it.messages}</b></span><span>她回了 <b>${it.replies}</b> 轮</span><span>没出声 <b>${it.silences}</b> 轮</span><a href="#/groups/g-${safe(sessId)}" data-gostats>互动统计</a></div>` : ""}
      ${kv([["QQ", p.qq], ["QQ 上的名字", p.n], ["头像来源", p.openId ? "QQ 头像接口，演示里用本地图" : "没有可信 openId"]])}
      <label class="cr-field"><span>称呼</span><input class="cr-inpt" name="alias" maxlength="40" value="${safe(p.alias || "")}" placeholder="比如：小葵"></label>
      <label class="cr-field"><span>备注</span><textarea class="cr-inpt cr-ta" name="note" rows="4" maxlength="4000" placeholder="喜好、生日、聊过的事…只存在控制台">${safe(p.note || "")}</textarea></label>
      <p class="cr-note">档案只保存在控制台里，不会发给对方，也不会进星野的上下文。两项都清空就会删掉这份档案。真实控制台用当前应用 ID 和可信取得的 openId 请求头像接口。</p></div>
      <footer><button type="button" class="btn" data-x>关闭</button><button class="btn pri">保存</button></footer></form>`;
    const shut = () => { box.close(); box.remove(); };
    box.querySelectorAll("[data-x]").forEach(b => b.onclick = shut);
    box.querySelector("[data-gostats]")?.addEventListener("click", shut);
    box.querySelector("form").onsubmit = async e => {
      e.preventDefault();
      const alias = box.querySelector("[name=alias]").value.trim(), note = box.querySelector("[name=note]").value.trim();
      if (!alias && !note) {
        if ((p.alias || p.note) && !await ask({ title: "删除这份档案？", body: "<p>称呼和备注都清空了，保存会删除这份档案。</p>", ok: "删除", bad: 1 })) return;
        p.alias = ""; p.note = ""; toast("档案已删除");
      } else { p.alias = alias; p.note = note; toast("档案已保存"); }
      shut(); HS.redraw();
    };
    box.addEventListener("cancel", e => { e.preventDefault(); shut(); });
    document.body.append(box); box.showModal();
  };
  const showDeliv = (s, m) => {
    const d = delivOf(m, s);
    const why = DRS[m.deliveryReason] || m.deliveryReason || "没有更多记录";
    sheet({ title: d.k, body: `<p><b>${safe(d.t)}</b></p><p>${safe(why)}</p><p class="cr-note">模型 ${safe(m.model || (s.model || "").split("/")[1] || "—")}${m.tok != null ? "，" + safe(tokText(m.tok)) : ""}</p>` });
  };
  const msgMenu = (s, m) => new Promise(res => {
    const showRecall = m.role === "bot" || (s.kind === "group" && m.role === "user");
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    d.innerHTML = `<div class="cr-in"><header><h2>消息操作</h2><button type="button" class="ib" data-x aria-label="关闭">${icon("close")}</button></header><div class="cr-body">
      ${m.text ? `<div class="cr-prev">${safe(m.text.slice(0, 120))}${m.text.length > 120 ? "…" : ""}</div>` : ""}
      <div class="cr-menu">
        <button type="button" class="cr-mi" data-k="copy" ${m.text ? "" : "disabled"}><span class="grow"><b>复制</b>${m.text ? "" : "<small>没有文字</small>"}</span></button>
        <button type="button" class="cr-mi" data-k="quote" ${m.text ? "" : "disabled"}>${icon("quote")}<span class="grow"><b>引用</b></span></button>
        ${m.tools?.length ? `<button type="button" class="cr-mi" data-k="tools">${icon("wrench")}<span class="grow"><b>工具详情</b><small>${m.tools.length} 个工具</small></span></button>` : ""}
        ${s.kind === "group" && m.sid ? `<button type="button" class="cr-mi" data-k="prof">${icon("user")}<span class="grow"><b>发言人资料</b><small>${safe(m.who)}</small></span></button>` : ""}
        <button type="button" class="cr-mi" data-k="regen"><span class="grow"><b>重新生成</b><small>旧回复会留着，默认只在控制台</small></span></button>
        ${showRecall ? `<div class="cr-rc"><div class="cr-rcst" data-rcst>正在查能不能撤回</div>
          <button type="button" class="cr-mi bad" data-k="recall-self" disabled><span class="grow"><b>撤回</b><small>星野自己的回复 · QQ 2 分钟内</small></span><span class="tag" data-pill="self">查询中</span></button>
          <button type="button" class="cr-mi bad" data-k="recall-admin" disabled><span class="grow"><b>管理员撤回</b><small>群友的消息 · 需要星野是群管理员</small></span><span class="tag" data-pill="admin">查询中</span></button></div>` : ""}
      </div></div></div>`;
    let tick = null, ready = 0;
    const leftOf = () => m.recallUntil ? Math.max(0, Math.ceil((m.recallUntil - Date.now()) / 1000)) : 0;
    const paintRc = () => {
      if (!showRecall || !ready) return;
      const selfLeft = m.role === "bot" ? leftOf() : 0;
      const selfOn = m.role === "bot" && selfLeft > 0 && !m.recalled;
      const adminOn = s.kind === "group" && m.role === "user" && !m.recalled;
      const selfBtn = d.querySelector("[data-k=recall-self]"), admBtn = d.querySelector("[data-k=recall-admin]");
      if (selfBtn) { selfBtn.disabled = !selfOn; d.querySelector("[data-pill=self]").textContent = m.role !== "bot" ? "这条不是她的回复" : m.recalled ? "已撤回" : selfOn ? `剩 ${selfLeft} 秒` : "超过 2 分钟了"; }
      if (admBtn) { admBtn.disabled = !adminOn; d.querySelector("[data-pill=admin]").textContent = m.role !== "user" ? "群友消息才用这项" : s.kind !== "group" ? "私聊不能撤别人" : m.recalled ? "已撤回" : adminOn ? "可撤回" : "不可用"; }
      const st = d.querySelector("[data-rcst]");
      if (st) st.textContent = [
        m.role === "bot" ? (selfOn ? `自己撤回：可以，还剩 ${selfLeft} 秒` : `自己撤回：不行，${m.recalled ? "已经撤回" : "超过 2 分钟了"}`) : "自己撤回：这条不是她的回复",
        s.kind === "group" && m.role === "user" ? (adminOn ? "管理员撤回：可以（群友消息不限时）" : "管理员撤回：不行") : "管理员撤回：群友消息才用这项",
      ].join("；");
      if (!selfOn && tick) { clearInterval(tick); tick = null; }
    };
    const shut = v => { clearInterval(tick); if (d.open) d.close(); d.remove(); res(v); };
    d.querySelector("[data-x]").onclick = () => shut(null);
    d.addEventListener("cancel", e => { e.preventDefault(); shut(null); });
    d.addEventListener("click", e => { if (e.target === d) shut(null); const b = e.target.closest("[data-k]"); if (b && !b.disabled) shut(b.dataset.k); });
    document.body.append(d); d.showModal();
    if (showRecall) setTimeout(() => { if (!d.isConnected) return; ready = 1; paintRc(); tick = setInterval(() => d.isConnected ? paintRc() : clearInterval(tick), 1000); }, 450);
  }).then(async k => {
    if (k === "copy") { try { await navigator.clipboard.writeText(m.text); toast("已复制"); } catch { toast("没能复制，可以长按选中后再复制"); } }
    if (k === "quote") { const dr = draftOf(s.id); dr.text = "> " + m.text.split("\n").join("\n> ") + "\n\n" + dr.text; flushDraftText(s.id); HS.redraw(); }
    if (k === "tools") {
      let t = m.tools[0];
      if (m.tools.length > 1) { const pick = await menu("工具详情", m.tools.map((x, i) => ({ k: String(i), t: x.name, d: x.ms }))); if (pick == null) return; t = m.tools[+pick]; }
      if (!t) return;
      const box = document.createElement("dialog"); box.className = "cr-dlg";
      box.innerHTML = `<div class="cr-in"><header><h2>${safe(t.name)}</h2><button type="button" class="ib" data-x aria-label="关闭">${icon("close")}</button></header><div class="cr-body">${kv([["用时", t.ms], ["参数", t.args], ["结果", t.result]])}</div></div>`;
      box.querySelector("[data-x]").onclick = () => { box.close(); box.remove(); };
      document.body.append(box); box.showModal();
    }
    if (k === "prof") openProf(m.sid, m.who, s.kind === "group" ? s.id : "");
    if (k === "regen") return doRegen(s, m);
    if (k === "recall-self" || k === "recall-admin") {
      const self = k === "recall-self";
      if (!await ask({ title: self ? "在 QQ 撤回星野的这条回复？" : "以管理员身份撤回这条群消息？", body: `<p>${self ? "会把这条回复在 QQ 里撤回。" : "需要星野是群管理员，且对方不是群主/管理员。"}只删 QQ 里的消息，控制台记录和上下文不会变。</p>`, ok: "撤回", bad: 1 })) return;
      m.recalled = 1; toast(self ? "已在 QQ 撤回" : "已以管理员身份撤回"); HS.redraw();
    }
  });

  HS.page("hoshino", () => {
    readOpinion();
    const photos = albumCount(), memN = memBrowse();
    const r = (k, i, b, d) => `<a class="item" href="#/${k}">${icon(i)}<span class="grow"><b>${b}</b><small>${d}</small></span><span class="dim">${icon("chev")}</span></a>`;
    const world = (k, cls, i, b, d) => `<a class="hs-world ${cls}" href="#/${k}">${icon(i)}<span><b>${b}</b><small>${d}</small></span>${icon("chev")}</a>`;
    const opinionTxt = opinionOn ? "3 个话题已成形" : "关着，先不引用";
    return `<div class="hs-home">
      <div class="hs-hero">
        <canvas class="hs-room" width="384" height="176" aria-label="星野的小窝"></canvas>
        <div class="hs-hero-copy">
          <canvas class="hs-face hs-face-lg" width="48" height="48" aria-hidden="true"></canvas>
          <div>
            <h1>星野のねこ</h1>
            <p>今天有人来陪她聊过</p>
            <small>14 个人聊过，记仇本 3 条</small>
          </div>
        </div>
      </div>
      <div class="hs-quick">
        <a class="btn pri" href="#/phone">${icon("voice")}打电话</a>
        <a class="btn" href="#/selfie">${icon("image")}拍自拍</a>
      </div>
      <div class="hs-worlds">
        ${world("nook", "nook", "paw", "星野の小窝", "第 37 天")}
        ${world("sky", "sky", "sparkle", "记忆星空", "最近 30 条")}
        ${world("album", "album", "image", "私人相册", photos + " 张照片")}
        ${world("opinions", "mind", "heart", "独立观点", opinionTxt)}
      </div>
      <section class="sec"><header><h2>她的设置</h2></header><div class="block" style="--inset:46px">${r("persona", "people", "性格", "说话方式、记性、情绪、主动开口")}${r("voice", "voice", "语音", "什么时候发语音，用什么声音")}${r("stickers", "smile", "表情", "表情库、生成、发送频率")}${r("memory", "brain", "记忆", `可翻看 ${memN} 条；长期库共 412 条`)}${r("groups", "group", "群", "群报和互动统计")}</div></section>
    </div>`;
  });

  HS.page("overview", () => {
    const ok = live.gw && live.qq;
    const head = ok ? "网关和 QQ 都在线" : !live.gw ? "网关连不上" : "QQ 掉线了";
    const sub = ok ? "已连续运行 6 天 4 小时" : !live.gw ? "00:52 断开，控制台正在重连" : "00:52 断开，网关仍在运行";
    const recent = SESS.slice().sort((a, b) => (b.pin || 0) - (a.pin || 0)).slice(0, 4);
    return `<div class="bar" style="justify-content:flex-end;margin-bottom:0"><button class="ib" data-search aria-label="搜索">${icon("search")}</button><button class="ib" data-theme-btn aria-label="切换深浅色">${icon(root.dataset.theme === "dark" ? "sun" : "moon")}</button></div>
      <div class="state"><button data-cat aria-label="切换网关和 QQ 状态">${cat()}</button><div><h1>${head}</h1><p>${sub}</p>
        <div class="eyes-key"><span class="${live.gw ? "" : "off"}" style="--c:var(--eye-l)"><i></i>网关${live.gw ? "" : "离线"}</span><span class="${live.qq ? "" : "off"}" style="--c:var(--eye-r)"><i></i>QQ${live.qq ? "" : " 离线"}</span></div></div></div>
      ${moodCard()}
      <section class="sec"><header><h2>等你处理</h2><a href="#/access">权限</a></header><div class="block todo">
        <div class="item">${icon("shield")}<span class="grow"><b>星野想执行命令</b><small>主人私聊，${sgTill(4)}</small></span><a class="btn sm" href="#/access">查看</a></div>
        <div class="item">${icon("shield")}<span class="grow"><b>星野想删旧日志</b><small>定时任务「清理旧日志」，${sgTill(18)}。会删除 14 天前的日志文件，删掉后找不回来</small></span><a class="btn sm" href="#/access">查看</a></div>
        <div class="item">${icon("model")}<span class="grow"><b>Claude 本周额度剩 12%</b><small>周日 08:00 重置</small></span><a class="btn sm" href="#/usage">用量</a></div></div></section>
      ${gwCard()}
      <section class="sec"><header><h2>机器</h2><small class="num">${sgAgo(1)} 采样</small></header>${hosts()}</section>
      <div class="cols"><div>
        <section class="sec"><header><h2>最近会话</h2><a href="#/sessions">全部 ${SESS.length} 个</a></header><div class="block">${recent.map(s => row(s)).join("")}</div></section>
        ${extras()}
      </div><div>
        <section class="sec"><header><h2>延迟状态</h2><a href="#/links">渠道与线路</a></header>
          <p class="cr-note">探测：北京到洛杉矶可达，168 ms；洛杉矶到北京超时。下面是过去 24 小时曲线，每分钟采样一次，共 1440 次。渠道页同一窗口。</p>${links()}</section>
      </div></div>`;
  }, main => {
    main.addEventListener("click", e => {
      if (e.target.closest("[data-ss]")) { serverAt = "刚刚"; serverStale = 0; s2At = "刚刚"; toast("已刷新服务器状态"); HS.redraw(); }
      const rb = e.target.closest("[data-row]"); if (rb) { e.preventDefault(); rowMenu(sess(rb.dataset.row)); }
    });
  });

  HS.page("sessions", id => {
    const s = sess(id);
    if (s) s.un = 0;
    const list = `<div class="list">${listHtml(id, sessQ)}</div>`;
    if (!s) return `<div class="split">${list}<div class="none">从左边选一个会话</div></div>`;
    return `<div class="split">${list}${chatHtml(s)}</div>`;
  }, (main, id) => {
    const s = sess(id);
    const q = $("[data-sessq]", main);
    if (q) {
      q.oninput = () => { sessQ = q.value.trim().toLowerCase(); const y = q.selectionStart; HS.redraw(); const n = $("[data-sessq]"); if (n) { n.focus(); n.setSelectionRange(y, y); } };
    }
    main.querySelectorAll(".cr-grp").forEach(el => el.addEventListener("toggle", () => { collapsed[el.open ? "delete" : "add"](el.dataset.gid); saveFold(); }));
    const ta = $("textarea", main);
    if (ta) {
      const fit = () => { ta.style.height = "auto"; ta.style.height = Math.min(160, ta.scrollHeight) + "px"; };
      ta.addEventListener("input", () => { draftOf(id).text = ta.value; queueDraftText(id); fit(); }); fit();
      let composing = false, blockEnter = false;
      ta.addEventListener("compositionstart", () => { composing = true; ta.form && (ta.form.dataset.composing = "1"); });
      ta.addEventListener("compositionend", () => {
        composing = false;
        if (ta.form) delete ta.form.dataset.composing;
        blockEnter = true;
        setTimeout(() => { blockEnter = false; }, 0);
      });
      ta.addEventListener("keydown", e => {
        if (composing || blockEnter || e.isComposing || e.keyCode === 229) return;
        if (e.key !== "Enter" || e.shiftKey) return;
        if (!matchMedia("(min-width: 900px)").matches) return;
        e.preventDefault();
        ta.form?.requestSubmit();
      });
      const take = files => {
        if (draftOf(id).dest === "as") return toast("以她发言不支持附件，先改回其他发送方式");
        [...files].forEach(f => { const img = isImg(f); draftOf(id).files.push({ name: f.name || (img ? "粘贴的图片.png" : "粘贴的文件"), size: f.size, kind: img ? "image" : /^audio\//.test(f.type) ? "audio" : /^video\//.test(f.type) ? "video" : "file", type: f.type, url: mediaUrl(f) }); });
        HS.redraw();
      };
      ta.addEventListener("paste", e => { const files = [...(e.clipboardData?.files || [])]; if (!files.length) return; e.preventDefault(); take(files); });
      const chat = $(".chat", main);
      chat?.addEventListener("dragover", e => { e.preventDefault(); });
      chat?.addEventListener("drop", e => { e.preventDefault(); if (e.dataTransfer?.files?.length) take(e.dataTransfer.files); });
    }
    const jump = sessionStorage.getItem("hs-jump");
    if (jump && s) {
      sessionStorage.removeItem("hs-jump");
      const i = (MSG[id] || []).findIndex(m => m.id === jump);
      if (i >= 0) { win[id] = { from: Math.max(0, i - 2), to: Math.min((MSG[id] || []).length, i + 8) }; HS.redraw(); return; }
    }
    const hit = $(".m[data-mi='" + jump + "']", main);
    main.addEventListener("click", async e => {
      if (e.target.closest("[data-new]")) {
        const n = await prompt("新建会话", "", "比如：周末旅行计划"); if (n == null) return;
        const sid = "n" + Date.now(); SESS.unshift({ id: sid, n: n.trim() || "新会话", dm: 1, kind: "console", model: "openai/gpt-6-luna", think: "low", t: "刚刚", g: null });
        MSG[sid] = []; location.hash = "#/sessions/" + sid; return;
      }
      if (e.target.closest("[data-newg]")) { const n = await prompt("新建分组", "", "比如：家人、读书会"); if (!n?.trim()) return; GROUPS.push({ id: "g" + Date.now(), name: n.trim() }); toast("已新建分组"); HS.redraw(); return; }
      const gm = e.target.closest("[data-gmenu]"); if (gm) {
        e.preventDefault(); e.stopPropagation();
        const g = GROUPS.find(x => x.id === gm.dataset.gmenu); if (!g) return;
        const k = await menu("分组「" + safe(g.name) + "」", [{ k: "rename", t: "改名", i: "pencil" }, { k: "del", t: "删除分组", d: "里面的会话回到未分组，不会删会话", bad: 1 }]);
        if (k === "rename") { const n = await prompt("改名", g.name, "分组名称"); if (!n?.trim()) return; g.name = n.trim(); HS.redraw(); }
        if (k === "del") { if (!await ask({ title: `删除分组「${safe(g.name)}」？`, body: "<p>里面的会话不会被删除，只是回到未分组。</p>", ok: "删除分组", bad: 1 })) return; SESS.forEach(x => { if (x.g === g.id) x.g = null; }); GROUPS = GROUPS.filter(x => x !== g); HS.redraw(); }
        return;
      }
      const rb = e.target.closest("[data-row]"); if (rb) { e.preventDefault(); rowMenu(sess(rb.dataset.row)); return; }
      if (!s) return;
      if (e.target.closest("[data-tune]")) return tuneSess(s);
      if (e.target.closest("[data-cmenu]")) return chatMenu(s);
      if (e.target.closest("[data-older]")) { const v = viewOf(id); v.from = Math.max(0, v.from - 8); HS.redraw(); return; }
      if (e.target.closest("[data-newer]")) { const v = viewOf(id); v.to = Math.min((MSG[id] || []).length, v.to + 8); HS.redraw(); return; }
      if (e.target.closest("[data-latest]")) { const n = (MSG[id] || []).length; win[id] = { from: Math.max(0, n - 8), to: n }; HS.redraw(); return; }
      const rv = e.target.closest("[data-reveal]");
      if (rv) {
        if (!await ask({ title: "这是一条内部通知", body: "<p>这是系统内部使用的内容，里面可能带着路径、记录，甚至敏感信息。我会先把密码、密钥这类内容打码；看完记得收起，切走页面也会自动收起。</p>", ok: "确认查看" })) return;
        revealK.add(rv.dataset.reveal); HS.redraw(); return;
      }
      const ur = e.target.closest("[data-unreveal]");
      if (ur) { revealK.delete(ur.dataset.unreveal); HS.redraw(); return; }
      const copyb = e.target.closest("[data-copy]");
      if (copyb) { const pre = copyb.closest(".cr-mdcode")?.querySelector("pre"); if (pre) navigator.clipboard.writeText(pre.textContent).then(() => toast("已复制"), () => toast("没能复制")); return; }
      const dlb = e.target.closest("[data-dl]");
      if (dlb) { const bubble = dlb.closest(".m[data-mi]"); const m = (MSG[id] || [])[+bubble?.dataset.mi]; const a = (m?.atts || [])[+dlb.dataset.dl]; if (!a) return; if (a.url) fetch(a.url).then(r => r.blob()).then(b => saveBlob(a.name || "附件", b)).catch(() => toast("没能下载")); else saveBlob(a.name || "附件.txt", new Blob([`${a.name || "附件"}\n演示附件`], { type: "text/plain" })); toast("已开始下载"); return; }
      const imgb = e.target.closest("[data-img]");
      if (imgb) { const bubble = imgb.closest(".m[data-mi]"); const m = (MSG[id] || [])[+bubble?.dataset.mi]; const a = (m?.atts || [])[+imgb.dataset.img]; if (a) openPic(a); return; }
      const deliv = e.target.closest("[data-deliv]");
      if (deliv) { const m = (MSG[id] || [])[+deliv.dataset.deliv]; if (m) showDeliv(s, m); return; }
      const profb = e.target.closest("[data-prof]");
      if (profb) { openProf(profb.dataset.prof, "", s.kind === "group" ? s.id : ""); return; }
      if (e.target.closest("[data-imgpk], [data-clip]")) {
        if (draftOf(id).dest === "as") return toast("以她发言不支持附件，先改回其他发送方式");
        $(e.target.closest("[data-imgpk]") ? "[data-pick=img]" : "[data-pick=file]", main)?.click(); return;
      }
      const rm = e.target.closest("[data-rmf]"); if (rm) { const d = draftOf(id); const [gone] = d.files.splice(+rm.dataset.rmf, 1); if (gone) dropBlob(gone.url); HS.redraw(); return; }
      if (e.target.closest("[data-abort]")) {
        if (!await ask({ title: "中止这次回复？", body: "<p>星野会停在当前进度，已经写出的内容还留在会话里。可以再发一条让她继续。</p>", ok: "中止", bad: 1 })) return;
        s.run = 0; toast("已中止"); HS.redraw(); return;
      }
      const bubble = e.target.closest(".m[data-mi]");
      if (bubble && !e.target.closest("summary,button,a")) { const m = (MSG[id] || [])[+bubble.dataset.mi]; if (m) msgMenu(s, m); }
    });
    main.querySelectorAll("input[type=file]").forEach(file => {
      file.onchange = () => {
        const d = draftOf(id);
        [...file.files].forEach(f => {
          const img = file.dataset.pick === "img" || isImg(f);
          d.files.push({ name: f.name, size: f.size, kind: img ? "image" : /^audio\//.test(f.type) ? "audio" : /^video\//.test(f.type) ? "video" : "file", type: f.type, url: img || /^audio\//.test(f.type) || /^video\//.test(f.type) ? blobUrl(f) : "" });
        });
        file.value = ""; HS.redraw();
      };
    });
    let lpT, lpXY;
    const msgs = $(".msgs", main);
    if (msgs) {
      msgs.addEventListener("pointerdown", e => {
        const el = e.target.closest(".m[data-mi]"); if (!el || e.target.closest("button,a,summary")) return;
        lpXY = [e.clientX, e.clientY]; clearTimeout(lpT);
        lpT = setTimeout(() => { lpT = null; const m = (MSG[id] || [])[+el.dataset.mi]; if (m) msgMenu(s, m); }, 450);
      });
      const stop = e => { if (!lpT) return; if (e.type === "pointermove" && lpXY && Math.hypot(e.clientX - lpXY[0], e.clientY - lpXY[1]) < 10) return; clearTimeout(lpT); lpT = null; };
      ["pointerup", "pointercancel", "pointermove"].forEach(t => msgs.addEventListener(t, stop));
    }
    const form = $(".comp", main);
    if (form) form.onsubmit = async e => {
      e.preventDefault();
      if (form.dataset.composing === "1") return;
      const d = draftOf(id), text = ($("textarea", form).value || "").trim();
      if (!text && !d.files.length) return;
      const dest = form.dataset.dest;
      if (dest === "as" && d.files.length) return toast("以她发言不支持附件，先移除附件");
      if (dest === "as") {
        if (!s.qqTo) return toast("投递目标无法解析，已取消发送");
        const kind = s.kind === "group" ? "QQ 群" : "QQ 私聊";
        if (!await ask({ title: "以星野身份发到 QQ？", body: `<p>这条消息会以星野身份直接发出，不经过她思考，发出后无法撤回。</p><div class="cr-dest"><div>发送到</div><b>${kind}「${safe(s.n)}」</b><div class="mono">${safe(s.qqTo)}</div><div class="mono">会话 ${safe(s.id)}</div></div><div class="cr-prev">${safe(text.slice(0, 300))}</div>`, ok: "确认发送", bad: 1 })) return;
      }
      MSG[id] = MSG[id] || [];
      MSG[id].push({ id: "n" + Date.now(), role: dest === "as" ? "bot" : "me", who: dest === "as" ? "星野" : "管理员", text: text || "（附件）", t: "刚刚", atts: d.files.map(f => ({ kind: f.kind, name: f.name, size: f.size, url: f.url })), recallUntil: dest === "as" ? Date.now() + 120000 : 0, model: dest === "as" ? (s.model || "openai/gpt-6-luna").split("/")[1] : "", tok: dest === "as" ? 0 : undefined, delivery: dest === "as" ? "sent" : undefined, deliveryConfidence: dest === "as" ? "high" : "", deliveryReason: dest === "as" ? "qq-send-ok" : "" });
      d.text = ""; d.files = []; flushDraftText(id); s.t = "刚刚"; s.run = dest === "as" ? 0 : 1;
      win[id] = { from: Math.max(0, MSG[id].length - 8), to: MSG[id].length };
      toast(dest === "as" ? "已以星野的身份发出" : dest === "qq" ? "已发送，并同步到 QQ" : "已发送，只留在控制台");
      HS.redraw();
    };
    void hit;
  });

  addEventListener("hashchange", saveDraft);
  addEventListener("pagehide", () => { saveDraft(); [...drafts.keys()].forEach(flushDraftText); });
  addEventListener("hashchange", readCounts, true);
  document.addEventListener("click", e => {
    if (e.target.closest('[data-cp="believe"], [data-k="believe"]')) setTimeout(readOpinion, 50);
  });
  let prevHash = location.hash;
  const locateCfg = () => {
    const p = sessionStorage.getItem("hs-cfg"), name = sessionStorage.getItem("hs-cfg-name");
    if ((!p && !name) || !location.hash.startsWith("#/config")) return;
    sessionStorage.removeItem("hs-cfg"); sessionStorage.removeItem("hs-cfg-name");
    const find = (n = 0) => {
      const el = (p && document.querySelector(`[data-cfg="${CSS.escape(p)}"]`))
        || [...document.querySelectorAll(".ad .item, .ad [data-s]")].find(x => (x.textContent || "").includes(name || p || ""));
      if (el) {
        el.scrollIntoView({ block: "center" }); el.classList.add("cr-cfghit");
        const inp = document.querySelector(".ad [data-find]");
        if (inp && name) { inp.value = name; inp.dispatchEvent(new Event("input", { bubbles: true })); }
        return;
      }
      if (n < 25) setTimeout(() => find(n + 1), 40);
      else if (name) toast("已打开配置页，可按「" + name + "」查找");
    };
    setTimeout(find, 40);
  };
  addEventListener("hashchange", () => {
    const h = location.hash;
    if (/^#\/sessions\/./.test(h) && !/^#\/sessions\/./.test(prevHash)) {
      const from = prevHash && prevHash !== "#" && prevHash !== "#/login" ? prevHash : "#/sessions";
      try { sessionStorage.setItem("hs-from", from); } catch {}
      const back = document.querySelector(".chat .bar .ib.back");
      if (back) back.setAttribute("href", from);
    }
    if (!/^#\/sessions\/./.test(h)) revealK.clear();
    prevHash = h;
    locateCfg();
    readCounts();
  });
  ["copy", "cut", "dragstart"].forEach(t => document.addEventListener(t, e => { if (e.target.closest?.(".cr-annbox")) e.preventDefault(); }, true));

  let primary = "openai/gpt-6-luna";
  let fallbacks = ["xiaomi/mimo", "anthropic/claude-sonnet"];
  const modelLabel = r => { const m = catalog.find(x => x.ref === r); return m ? `${m.n}（${m.ref}）` : r; };
  let catalog = MODELS.map(m => ({ ...m }));
  const AUTH = [
    { p: "openai", n: "OpenAI", st: "正常", d: "OAuth 登录，还有 18 天过期" },
    { p: "anthropic", n: "Claude", st: "正常", d: "API Key 已设置，末四位 9k2a" },
    { p: "xiaomi", n: "MiMo", st: "正常", d: "Token Plan 已配置" },
    { p: "google", n: "Google", st: "未配置", d: "没有凭据" },
  ];
  const KEYHINT = { anthropic: "9k2a" };
  const PROVS = [
    { p: "openai", n: "OpenAI", kind: "oauth", logged: 1, lock: 0, accounts: [
      { id: "openai-main", t: "OAuth 登录", st: "正常" }, { id: "openai-spare", t: "OAuth 登录", st: "正常" },
    ] },
    { p: "anthropic", n: "Claude", kind: "key", logged: 1, lock: 0, accounts: [
      { id: "claude-main", t: "API Key", st: "正常" },
    ] },
    { p: "xiaomi", n: "MiMo", kind: "token", logged: 1, lock: 1, accounts: [
      { id: "mimo-a", t: "Token Plan", st: "正常" }, { id: "mimo-b", t: "Token Plan", st: "正常" },
    ] },
    { p: "google", n: "Google", kind: "oauth", logged: 0, lock: 0, accounts: [] },
  ];
  const BACKUPS = [
    { id: "bk-241223", at: "昨天 21:10", ops: "设为默认", before: "默认 openai/gpt-5.4", after: "默认 openai/gpt-6-luna", conflict: 0 },
    { id: "bk-241222", at: "12月22日 18:04", ops: "新增模型", before: "没有 google/gemini-flash", after: "加入 google/gemini-flash", conflict: 1, now: "后来又改过显示名" },
  ];
  let missFlash = 1, bkOpen = 0, pendingRestart = 1;
  const COST = {
    model: [
      { n: "gpt-6-luna", tok: "1,284,220", cost: "$28.40", in: "820,110", out: "210,440", cr: "180,220", cw: "73,450", inC: "$18.20", outC: "$8.40", crC: "$1.10", cwC: "$0.70" },
      { n: "Claude Sonnet", tok: "402,118", cost: "$9.12–$9.58", in: "260,004", out: "88,210", cr: "41,200", cw: "12,704", inC: "$5.40", outC: "$3.10", crC: "$0.20", cwC: "$0.42–$0.88" },
      { n: "MiMo", tok: "188,040", cost: "$2.06", in: "140,200", out: "31,880", cr: "12,400", cw: "3,560", inC: "$1.40", outC: "$0.52", crC: "$0.10", cwC: "$0.04" },
      { n: "记忆抽取", tok: "96,400", cost: "$2.22", in: "96,400", out: "0", cr: "0", cw: "0", inC: "$2.22", outC: "$0.00", crC: "$0.00", cwC: "$0.00" },
    ],
    provider: [
      { n: "openai", tok: "1,284,220", cost: "$28.40", in: "820,110", out: "210,440", cr: "180,220", cw: "73,450", inC: "$18.20", outC: "$8.40", crC: "$1.10", cwC: "$0.70" },
      { n: "anthropic", tok: "402,118", cost: "$9.12–$9.58", in: "260,004", out: "88,210", cr: "41,200", cw: "12,704", inC: "$5.40", outC: "$3.10", crC: "$0.20", cwC: "$0.42–$0.88" },
      { n: "xiaomi", tok: "188,040", cost: "$2.06", in: "140,200", out: "31,880", cr: "12,400", cw: "3,560", inC: "$1.40", outC: "$0.52", crC: "$0.10", cwC: "$0.04" },
      { n: "记忆抽取", tok: "96,400", cost: "$2.22", in: "96,400", out: "0", cr: "0", cw: "0", inC: "$2.22", outC: "$0.00", crC: "$0.00", cwC: "$0.00" },
    ],
    date: [
      { n: "12月18日", tok: "210,440", cost: "$4.10", in: "150,200", out: "40,110", cr: "14,020", cw: "6,110", inC: "$2.40", outC: "$1.20", crC: "$0.30", cwC: "$0.20" },
      { n: "12月19日", tok: "188,002", cost: "$3.62", in: "130,440", out: "36,200", cr: "15,102", cw: "6,260", inC: "$2.10", outC: "$1.08", crC: "$0.28", cwC: "$0.16" },
      { n: "12月20日", tok: "402,118", cost: "$8.40–$8.86", in: "280,010", out: "72,400", cr: "36,200", cw: "13,508", inC: "$5.10", outC: "$2.60", crC: "$0.28", cwC: "$0.42–$0.88" },
      { n: "12月21日", tok: "166,200", cost: "$3.18", in: "120,040", out: "28,110", cr: "13,040", cw: "5,010", inC: "$1.86", outC: "$0.96", crC: "$0.22", cwC: "$0.14" },
      { n: "12月22日", tok: "154,880", cost: "$2.94", in: "110,200", out: "26,040", cr: "13,200", cw: "5,440", inC: "$1.72", outC: "$0.88", crC: "$0.20", cwC: "$0.14" },
      { n: "12月23日", tok: "248,110", cost: "$5.02", in: "170,400", out: "48,220", cr: "21,110", cw: "8,380", inC: "$2.96", outC: "$1.52", crC: "$0.32", cwC: "$0.22" },
      { n: "今天", tok: "96,028", cost: "$1.54", in: "70,110", out: "16,800", cr: "6,028", cw: "3,090", inC: "$0.92", outC: "$0.46", crC: "$0.10", cwC: "$0.06" },
    ],
    source: [
      { n: "会话", tok: "1,874,378", cost: "$39.58–$40.04", in: "1,220,314", out: "330,530", cr: "233,820", cw: "89,714", inC: "$25.00", outC: "$12.02", crC: "$1.40", cwC: "$1.16–$1.62" },
      { n: "记忆抽取", tok: "96,400", cost: "$2.22", in: "96,400", out: "0", cr: "0", cw: "0", inC: "$2.22", outC: "$0.00", crC: "$0.00", cwC: "$0.00" },
    ],
    tot: { n: "合计", tok: "1,970,778", cost: "$41.80–$42.26", in: "1,316,714", out: "330,530", cr: "233,820", cw: "89,714", inC: "$27.22", outC: "$12.02", crC: "$1.40", cwC: "$1.16–$1.62" },
  };
  let costSeg = "model", costSnap = sgDate() + " " + sgAgo(1) + " 新加坡时间", costBusy = 0;
  const pinged = {};
  const nOf = s => +String(s).replace(/,/g, "") || 0;
  const BUCKC = [["in", "输入", "var(--accent)"], ["out", "输出", "var(--eye-l)"], ["cr", "缓存读取", "var(--ok)"], ["cw", "缓存写入", "var(--warn)"]];
  const stackOf = r => {
    const tot = nOf(r.in) + nOf(r.out) + nOf(r.cr) + nOf(r.cw) || 1;
    return `<div class="cr-stack" aria-hidden="true">${BUCKC.map(([k, , c]) => `<i style="--w:${(nOf(r[k]) / tot * 100).toFixed(1)}%;--c:${c}"></i>`).join("")}</div>
      <div class="cr-leg">${BUCKC.map(([k, t, c]) => `<span><b style="--c:${c}"></b>${t} ${safe(r[k])}</span>`).join("")}</div>`;
  };
  const donutOf = (parts, mid) => {
    const tot = parts.reduce((a, p) => a + p.v, 0) || 1, r = 36, c = 2 * Math.PI * r;
    let acc = 0;
    return `<svg class="cr-donut" viewBox="0 0 96 96" aria-hidden="true">${parts.map(p => {
      const frac = p.v / tot, dash = frac * c, gap = c - dash, rot = acc * 360 - 90; acc += frac;
      return `<circle cx="48" cy="48" r="${r}" fill="none" stroke="${p.c}" stroke-width="12" stroke-dasharray="${dash} ${gap}" transform="rotate(${rot} 48 48)"/>`;
    }).join("")}<text x="48" y="52" text-anchor="middle">${safe(mid)}</text></svg>`;
  };
  const ringOf = (left, tone) => {
    const r = 26, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, left));
    return `<svg class="cr-ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--sunken)" stroke-width="7"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="${tone}" stroke-width="7" stroke-dasharray="${(v / 100 * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/><text x="32" y="36" text-anchor="middle">${v}%</text></svg>`;
  };
  const buck = r => `<div class="cr-buck">
    <div><span>输入</span><b class="num">${safe(r.in)}</b><i class="num">${safe(r.inC)}</i></div>
    <div><span>输出</span><b class="num">${safe(r.out)}</b><i class="num">${safe(r.outC)}</i></div>
    <div><span>缓存读取</span><b class="num">${safe(r.cr)}</b><i class="num">${safe(r.crC)}</i></div>
    <div><span>缓存写入</span><b class="num">${safe(r.cw)}</b><i class="num">${safe(r.cwC)}</i></div></div>`;
  const pingDemo = ref => {
    if (String(ref).endsWith("/*")) {
      const p = ref.slice(0, -2), m = catalog.find(x => x.p === p);
      return { ok: 1, status: "ok", latencyMs: 186, requestedModel: ref, modelRef: ref, upstreamModel: m ? m.ref.split("/")[1] : p, modelMismatch: 0, replyPreview: "pong", usage: { input: 8, output: 1 }, mode: "raw", runtime: "openclaw" };
    }
    if (ref === "google/gemini-flash" && missFlash) return { ok: 0, status: "error", error: "网关里没有配置这个模型", requestedModel: "gemini-flash", modelRef: ref, latencyMs: 40, upstreamModel: "", modelMismatch: 0 };
    const m = catalog.find(x => x.ref === ref) || MODELS.find(x => x.ref === ref);
    const id = (m && m.ref.split("/")[1]) || ref;
    const mismatch = ref === "anthropic/claude-sonnet";
    const ms = { "openai/gpt-6-luna": 186, "openai/gpt-5.4": 214, "anthropic/claude-sonnet": 320, "xiaomi/mimo": 168, "google/gemini-flash": 142 }[ref] || 186;
    return { ok: 1, status: "ok", latencyMs: ms, modelLatencyMs: Math.max(20, ms - 20), requestedModel: id, modelRef: ref, upstreamModel: mismatch ? "claude-sonnet-4-5" : id, modelMismatch: mismatch ? 1 : 0, replyPreview: "pong", usage: { input: 12, output: 1 }, mode: "raw", runtime: "openclaw" };
  };
  const pingHtml = r => {
    if (!r) return "";
    if (typeof r === "string") return safe(r);
    if (r.status === "cancelled") return `<div class="cr-pst"><i></i><b>已取消</b></div>`;
    if (r.status === "wait") return `<div class="cr-pst wait"><b>${safe(r.error || "正在测…")}</b></div>`;
    const ok = r.status === "ok" || r.ok;
    const sec = r.latencyMs != null ? (r.latencyMs / 1000).toFixed(1) + " 秒" : "";
    const match = r.modelMismatch ? "对不上" : r.upstreamModel ? "对得上" : "拿不到";
    return `<div class="cr-pst ${ok ? "ok" : "bad"}"><i></i><b>${ok ? "通 · " + sec : "不通 · " + safe(r.error || "未知错误")}</b></div>
      <div class="cr-pkv"><span>本地配置</span><b class="mono">${safe(r.requestedModel || r.modelRef || "")}</b></div>
      <div class="cr-pkv ${r.modelMismatch ? "mm" : ""}"><span>上游返回模型</span><b class="mono">${safe(r.upstreamModel || "拿不到")}</b><em>${match}</em></div>
      ${r.replyPreview ? `<div class="cr-pkv"><span>上游回复</span><code>${safe(r.replyPreview)}</code></div>` : ""}
      <div class="cr-pmeta">${[r.mode === "raw" ? "raw（裸调模型）" : r.mode, r.runtime, r.modelLatencyMs != null ? "模型 " + (r.modelLatencyMs / 1000).toFixed(1) + " 秒" : "", r.usage ? "用量 " + r.usage.input + "/" + r.usage.output : ""].filter(Boolean).map(safe).join(" · ")}</div>`;
  };
  const pingJobs = new Map();
  let pingRun = 0;
  const pingBtns = (ref, busy) => document.querySelectorAll(`[data-ping="${CSS.escape(ref)}"],[data-pc="${CSS.escape(ref)}"]`).forEach(b => { b.textContent = busy ? "取消" : "ping"; b.classList.toggle("busy", !!busy); if (busy) b.setAttribute("aria-busy", "true"); else b.removeAttribute("aria-busy"); });
  const pingBox = ref => document.querySelector(`[data-pres="${CSS.escape(ref)}"]`) || document.querySelector(`[data-prr="${CSS.escape(ref)}"]`);
  const startPing = async ref => {
    if (pingJobs.has(ref)) { pingJobs.get(ref).stop = 1; return; }
    const job = { stop: 0 }; pingJobs.set(ref, job); pingBtns(ref, 1);
    const box0 = pingBox(ref); if (box0) { box0.hidden = false; box0.innerHTML = pingRun >= 2 ? `<div class="cr-pst wait"><b>排队中…</b><span>同时最多测 2 个，再点可取消</span></div>` : `<div class="cr-pst wait"><b>正在测…</b><span>再点按钮可取消</span></div>`; }
    while (pingRun >= 2) {
      if (job.stop) { pingJobs.delete(ref); pingBtns(ref, 0); const b = pingBox(ref); if (b) b.innerHTML = `<div class="cr-pst"><i></i><b>已取消</b></div>`; pinged[ref] = { status: "cancelled" }; return; }
      await new Promise(r => setTimeout(r, 160));
    }
    pingRun++;
    const t0 = Date.now();
    const tick = () => { const b = pingBox(ref); if (b) { b.hidden = false; b.innerHTML = `<div class="cr-pst wait"><b>正在测… ${Math.floor((Date.now() - t0) / 1000)} 秒</b><span>CLI 模型可能较慢，再点按钮可取消</span></div>`; } };
    tick();
    const iv = setInterval(() => pingJobs.has(ref) && !job.stop ? tick() : clearInterval(iv), 400);
    try {
      await new Promise((res, rej) => {
        const t = setTimeout(res, 2800);
        const w = setInterval(() => { if (job.stop) { clearTimeout(t); clearInterval(w); rej(1); } }, 50);
      });
      clearInterval(iv);
      const r = pingDemo(ref); pinged[ref] = r;
      const b = pingBox(ref); if (b) { b.hidden = false; b.innerHTML = pingHtml(r); }
    } catch {
      clearInterval(iv); pinged[ref] = { status: "cancelled" };
      const b = pingBox(ref); if (b) b.innerHTML = `<div class="cr-pst"><i></i><b>已取消</b></div>`;
    } finally { pingRun--; pingJobs.delete(ref); pingBtns(ref, 0); }
  };
  const pingCard = refs => {
    if (!refs?.length) return;
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    d.innerHTML = `<div class="cr-in"><header><h2>要不要测一下？</h2><button type="button" class="ib" data-x aria-label="关闭">${icon("close")}</button></header>
      <div class="cr-body"><p>刚改过的模型，点 ping 测通不通。同时最多测 2 个，多出来的会排队。</p>${refs.map(r => `<div class="cr-mrow"><span class="grow"><b>${safe(r)}</b></span><button type="button" class="btn sm" data-pc="${safe(r)}">ping</button></div><div class="cr-pres" data-prr="${safe(r)}" hidden></div>`).join("")}</div>
      <footer><button type="button" class="btn" data-x>关闭</button></footer></div>`;
    const shut = () => { d.close(); d.remove(); };
    d.querySelectorAll("[data-x]").forEach(b => b.onclick = shut);
    d.addEventListener("cancel", e => { e.preventDefault(); shut(); });
    d.addEventListener("click", e => { const b = e.target.closest("[data-pc]"); if (b) startPing(b.dataset.pc); });
    document.body.append(d); d.showModal();
  };
  const keySheet = provider => {
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    d.innerHTML = `<form class="cr-in" autocomplete="off"><header><h2>更换 ${safe(provider)} 的 API Key</h2></header>
      <div class="cr-body"><p>现在只显示末四位 ${safe(KEYHINT[provider] || "未设置")}。新 key 只写不读。</p>
      <p class="cr-note">写入方式：写入配置文件 · <span class="mono">auth-profiles.json · ${safe(provider)}:default</span></p>
      <label class="cr-field"><span>新的 API Key</span><input class="cr-inpt" type="password" name="k" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
      <p class="cr-note">旧 key 不保留，这个改动不能自动回滚。</p></div>
      <footer><button type="button" class="btn" data-no>取消</button><button class="btn pri">保存</button></footer></form>`;
    const shut = () => { d.close(); d.remove(); };
    d.querySelector("[data-no]").onclick = shut;
    d.addEventListener("cancel", e => { e.preventDefault(); shut(); });
    d.querySelector("form").onsubmit = async e => {
      e.preventDefault();
      const inp = d.querySelector("[name=k]"); let k = inp.value; inp.value = "";
      if (!k.trim()) return toast("要填 key");
      if (!await ask({ title: "确认更换 key？", body: "<p>旧 key 不保留，更换后不能自动回滚。</p>", ok: "更换", bad: 1 })) { k = ""; return; }
      KEYHINT[provider] = k.trim().slice(-4); k = "";
      const a = AUTH.find(x => x.p === provider); if (a) { a.st = "正常"; a.d = "API Key 已设置，末四位 " + KEYHINT[provider]; }
      shut(); toast("已更换，现在是末四位 " + KEYHINT[provider]); HS.redraw(); pingCard([provider + "/*"]);
    };
    document.body.append(d); d.showModal(); d.querySelector("[name=k]").focus();
  };
  const oauthWiz = provider => {
    const p = PROVS.find(x => x.p === provider); if (!p) return;
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    const url = "https://login.example.test/oauth/" + provider + "/authorize";
    const code = "HS-" + provider.slice(0, 2).toUpperCase() + "42";
    d.innerHTML = `<div class="cr-in"><header><h2>登录 ${safe(p.n)}</h2></header><div class="cr-body">
      <p>在浏览器里打开下面的演示授权链接，或输入这个代码。这是演示，不会打开真实登录页。</p>
      <p class="cr-prev">${safe(url)}</p>
      <p>输入这个代码：</p><div class="cr-code">${safe(code)}</div>
      <p class="cr-note" data-wait>等待授权完成…</p></div>
      <footer><button type="button" class="btn" data-no>取消登录</button><button type="button" class="btn pri" data-ok>我已完成授权</button></footer></div>`;
    const shut = () => { d.close(); d.remove(); };
    d.querySelector("[data-no]").onclick = () => { shut(); toast("已取消登录"); };
    d.querySelector("[data-ok]").onclick = () => {
      p.logged = 1; if (!p.accounts.length) p.accounts.push({ id: provider + "-main", t: "OAuth 登录", st: "正常" });
      const a = AUTH.find(x => x.p === provider); if (a) { a.st = "正常"; a.d = "OAuth 已登录"; }
      shut(); toast(p.n + " 已登录"); HS.redraw();
    };
    d.addEventListener("cancel", e => { e.preventDefault(); shut(); toast("已取消登录"); });
    document.body.append(d); d.showModal();
  };
  const logoutAcct = (provider, id) => new Promise(res => {
    const p = PROVS.find(x => x.p === provider); if (!p) return res(false);
    const left = Math.max(0, p.accounts.length - 1);
    const affects = (primary || "").startsWith(provider + "/");
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    d.innerHTML = `<div class="cr-in"><header><h2>退出这个账号？</h2></header><div class="cr-body">
      <p>退出后「${safe(id)}」要重新登录或重新填 key 才能再用。这个供应商还剩 <b>${left}</b> 个账号。</p>
      <p>${affects ? `会影响到默认模型 ${safe(primary)}。` : `默认模型不受影响（${safe(primary)}）。`}</p>
      <p class="cr-note">网关热重载，不重启。</p>
      <label class="cr-check"><input type="checkbox" data-ack><span><b>我知道退出后要重新登录或重新填 key 才能再用这个账号</b></span></label></div>
      <footer><button type="button" class="btn" data-no>再想想</button><button type="button" class="btn cr-bad" data-yes disabled>退出这个账号</button></footer></div>`;
    const end = v => { d.close(); d.remove(); res(v); };
    d.querySelector("[data-ack]").onchange = e => { d.querySelector("[data-yes]").disabled = !e.target.checked; };
    d.querySelector("[data-no]").onclick = () => end(false);
    d.querySelector("[data-yes]").onclick = () => {
      p.accounts = p.accounts.filter(x => x.id !== id);
      if (!p.accounts.length) { p.logged = 0; const a = AUTH.find(x => x.p === provider); if (a) { a.st = "未配置"; a.d = "没有凭据"; } }
      toast("已退出"); HS.redraw(); end(true);
    };
    d.addEventListener("cancel", e => { e.preventDefault(); end(false); });
    document.body.append(d); d.showModal();
  });
  const rollbackBk = async id => {
    const b = BACKUPS.find(x => x.id === id); if (!b) return;
    if (!await ask({ title: "回滚到这份备份？", body: `<p>改前 → 改后</p><div class="cr-diff"><div>现在：${safe(b.after)}</div><div>回滚后：${safe(b.before)}</div></div>${b.conflict ? `<p class="cr-note">之后又改过：${safe(b.now)}</p>` : ""}`, ok: "回滚", bad: 1 })) return;
    if (b.conflict && !await ask({ title: "有冲突，要覆盖吗？", body: `<p>现在是「${safe(b.now)}」，备份是「${safe(b.before)}」。覆盖会用备份里的值替换之后的改动。</p>`, ok: "覆盖并回滚", bad: 1 })) return;
    toast(b.conflict ? "已覆盖回滚" : "已回滚");
  };

  const usageHome = () => {
    const today = sgDate(), days = [["$1.28", 46], ["$2.04", 72], ["$2.48", 88], ["$1.42", 51], ["$1.08", 39], ["$1.76", 64], ["$0.62", 22]].map(([c, v], i) => [i === 6 ? "今天" : sgWeek(sgShift(today, i - 6)), v, c]);
    const groups = {}; catalog.forEach(m => (groups[m.p] ||= []).push(m));
    const share = COST.model.map((r, i) => ({ n: r.n, v: nOf(r.tok), c: ["var(--accent)", "var(--eye-l)", "var(--ok)", "var(--warn)"][i] }));
    const qLeft = [
      { n: "ChatGPT 订阅", left: 38, tone: "var(--ok)", d: `5 小时窗口，${nextWin(2, 15, 5)} 重置`, wins: [["本周", 59, "周日 08:00 重置"]] },
      { n: "Claude", left: 12, tone: "var(--warn)", d: "本周窗口，周日 08:00 重置", wins: [["5 小时", 71, `${nextWin(3, 40, 5)} 重置`]] },
      { n: "MiMo Token Plan", left: 71, tone: "var(--ok)", d: "本月，1 月 1 日重置", wins: [] },
    ];
    return `${bar("用量")}
      <div class="block cr-uh">
        <div class="cr-uh-top"><div><strong class="num">$41.80</strong><span>近 30 天，按 API 价估算</span><span>1,970,778 tokens，非实际账单</span></div>
          ${donutOf(share, "模型")}</div>
        ${stackOf(COST.tot)}
      </div>
      <div class="cr-jump"><button type="button" class="btn sm" data-jump="usage-quota">额度</button><button type="button" class="btn sm" data-jump="usage-days">近 7 天</button><button type="button" class="btn sm" data-jump="usage-models">模型列表</button><button type="button" class="btn sm" data-jump="usage-manage">模型管理</button><button type="button" class="btn sm" data-jump="usage-cost">估价</button><a class="btn sm" href="#/usage/cost">消耗详情</a><button type="button" class="btn sm" data-jump="usage-auth">凭据</button></div>
      <div class="cols"><div>
        <section class="sec" id="usage-quota"><header><h2>剩余额度</h2></header>
          <div class="block">${qLeft.map(q => `<div class="cr-qrow">${ringOf(q.left, q.tone)}<div><div class="q-top"><b>${q.n}</b><span class="left num">剩 ${q.left}%</span></div><div class="meter ${q.left <= 15 ? "hi" : ""}" style="--v:${100 - q.left}%"><i></i></div><small>${q.d}</small>
            ${q.wins.map(([w, left, rs]) => `<div class="cr-qmini"><span>${w}</span><div class="meter ${left <= 15 ? "hi" : ""}" style="--v:${100 - left}%"><i></i></div><b class="num">剩 ${left}%</b><small>${rs}</small></div>`).join("")}</div></div>`).join("")}
            <div class="cr-qrow cr-bal"><div><b>DeepSeek</b><span class="tag">余额</span></div><div><strong class="num">$12.40</strong><small>按量计费，余额 USD。赠送 $2.00，已用 $9.60</small></div></div>
            <div class="cr-qrow cr-bal"><div><b>某订阅渠道</b><span class="tag">预付</span></div><div><strong>订阅内含用量网关没给出来</strong><small>预付余额 ¥36.00</small></div></div>
          </div></section>
        <section class="sec" id="usage-oa"><header><h2>OpenAI 官方 API</h2><small>按量计费，没有余额</small></header>
          <div class="block cr-oa">
            <div class="cr-oa-top"><div><span>今日（新加坡时间 ${sgMD()}）</span><b class="num">86 次请求</b><small>42,180 tokens，输入 31,200，输出 10,980，缓存 18%</small></div>
              <div><span>本月（UTC 自然月 2026-12）</span><b class="num">1,284 次请求</b><small>820,110 tokens</small></div></div>
            <div class="cr-oa-grid"><div><span>缓存命中</span><b class="num">22%</b><small>180,220 / 820,110 输入</small></div><div><span>花费</span><b class="num">$18.42</b><small>费用有延迟，通常 1–2 天后才出账</small></div></div>
            <p class="cr-note">数据取自 ${sgAgo(1)}（新加坡时间）。按 UTC 自然月统计。官方没有余额接口，这里不显示余额。</p>
          </div></section>
        <section class="sec" id="usage-models"><header><h2>模型列表</h2><small>按服务商分组，可 ping</small></header>
          <div class="block">${Object.entries(groups).map(([p, xs]) => fold("cat-" + p, `<span class="cr-sum"><b>${safe(p)}</b><span class="num">${xs.length} 个</span>${icon("chev")}</span>`,
            xs.map(m => `<div class="cr-mrow"><span class="grow"><b>${safe(m.n)}</b><small>${safe(m.ref)}${m.ctx ? "，上下文 " + m.ctx : ""}${m.runtime ? "，" + m.runtime : ""}</small>
              ${m.runtime && m.runtime !== "openclaw" && m.runtime !== "pi" ? `<div class="cr-slow">CLI 模型较慢（10–60 秒）</div>` : ""}
              ${m.available === 0 ? `<div class="cr-miss">${m.reason === "missing-auth" ? "未登录，这个模型现在不可用" : "这个模型现在不可用"}</div>` : ""}</span>
              ${m.reasoning ? `<span class="tag">推理</span>` : ""}${m.available === 0 ? `<span class="tag">不可用</span>` : ""}
              <button type="button" class="btn sm" data-ping="${safe(m.ref)}">ping</button></div><div class="cr-pres" data-pres="${safe(m.ref)}" ${pinged[m.ref] ? "" : "hidden"}>${pinged[m.ref] ? pingHtml(pinged[m.ref]) : ""}</div>`).join(""))).join("")}</div></section>
        <section class="sec" id="usage-auth"><header><h2>凭据与连通性</h2></header>
          <div class="block">${AUTH.map(a => `<div class="item"><span class="grow"><b>${safe(a.n)}</b><small>${safe(a.d)}</small><small data-pr="${a.p}"></small></span><span class="tag">${safe(a.st)}</span><button type="button" class="btn sm" data-probe="${a.p}">测一测</button></div>`).join("")}</div>
          <p class="cr-note">「测一测」会向该服务商发一次请求，可能产生极少量费用。</p></section>
      </div><div>
        <section class="sec" id="usage-days"><header><h2>最近 7 天</h2></header><div class="block"><div class="cr-days">${days.map(([d, v, c], i) => `<div class="${i === 6 ? "on" : ""}"><small class="num">${c}</small><i style="--h:${v}%"></i>${d}</div>`).join("")}</div><div class="cap num">今天 $0.62，最高是周日 $2.48</div></div></section>
        <section class="sec" id="usage-cost"><header><h2>API 等价估价</h2><a href="#/usage/cost">消耗详情</a></header>
          <div class="block"><div class="cr-share">${COST.model.map(r => `<div class="cr-share-row"><span>${safe(r.n)}</span><i><b style="--w:${(nOf(r.tok) / nOf(COST.tot.tok) * 100).toFixed(1)}%"></b></i><span class="num">${safe(r.cost)}</span></div>`).join("")}</div>
          <div style="padding:0 14px 14px"><b class="num">$41.80</b><p class="cr-note">非实际账单，不含订阅费。已计入上线后采集到的记忆抽取。已记录 token 计价覆盖 96.4%；同型号官方价覆盖 91.2%。价目 2026-12-20。无法计算记录 3 条，未知不能用 $0 代替。Claude 缓存写入 TTL 证据不足，按上下界给出区间。</p>
          <div class="cr-acts"><a class="btn" href="#/usage/cost">查看消耗详情</a></div></div></div></section>
        <section class="sec" id="usage-manage"><header><h2>模型管理</h2></header>
          ${pendingRestart ? `<div class="cr-restart" role="status">网关有改动在等重启，重启后才完全生效。重启要由管理员批准，控制台不会自己重启。<small>昨天改过需要重启的项。</small></div>` : ""}
          <div class="block">
            <div class="cr-manage"><div class="q-top"><b>默认模型</b><span class="num">${safe(primary)}</span></div>
              <p class="cr-note">点下面模型上的「设为默认」。</p></div>
            <div class="cr-manage"><b>备用顺序</b><p class="cr-note">默认模型不可用时，按这个顺序回退。先 MiMo，再 Claude Sonnet，和网关配置里的备用顺序一致。MiMo 在用量页写作 xiaomi/mimo，网关配置里写作 mimo/mimo-v3，是同一个模型。</p>
              <ol class="cr-fb">${fallbacks.map((r, i) => `<li><span class="grow"><b>${safe(modelLabel(r))}</b><small>第 ${i + 1} 备用</small></span>
                <button type="button" class="btn sm" data-up="${i}" ${i ? "" : "disabled"} aria-label="上移">上移</button>
                <button type="button" class="btn sm" data-dn="${i}" ${i < fallbacks.length - 1 ? "" : "disabled"} aria-label="下移">下移</button>
                <button type="button" class="btn sm" data-rmfb="${i}" aria-label="移出备用">移出</button></li>`).join("") || "<li>没有备用模型</li>"}</ol>
              <label class="cr-field"><span>加入备用</span><select class="cr-sel" data-fbadd><option value="">选择模型</option>${catalog.filter(m => m.ref !== primary && !fallbacks.includes(m.ref)).map(m => `<option value="${safe(m.ref)}">${safe(modelLabel(m.ref))}</option>`).join("")}</select></label>
              <div class="cr-acts"><button type="button" class="btn pri" data-savefb>保存顺序</button></div></div>
            ${catalog.map(m => `<div class="cr-mrow"><span class="grow"><b>${safe(m.n)}</b><small>${safe(m.ref)}${m.ref === primary ? "，默认" : fallbacks.includes(m.ref) ? "，备用 " + (fallbacks.indexOf(m.ref) + 1) : ""}${m.ref === "google/gemini-flash" && missFlash ? "，网关里没有" : ""}</small>
              ${m.ref === "google/gemini-flash" && missFlash ? `<div class="cr-miss">网关里没有这个模型 <button type="button" class="btn sm" data-fix="${safe(m.ref)}">一键修复</button></div>` : ""}</span>
              ${m.ref === primary ? "" : `<button type="button" class="btn sm" data-pri="${safe(m.ref)}">设为默认</button>`}
              <button type="button" class="btn sm" data-edit="${safe(m.ref)}">改名</button>
              ${m.ref === primary ? "" : `<button type="button" class="btn sm" data-delm="${safe(m.ref)}">删除</button>`}</div>`).join("")}
            ${PROVS.map(p => `<div class="cr-manage"><b>${safe(p.n)}</b>
              <p class="cr-note">${p.kind === "oauth" ? (p.logged ? "OAuth 已登录" : "OAuth 未登录") : p.kind === "key" ? "API Key 已设置，末四位 " + safe(KEYHINT[p.p] || "—") : "Token Plan 已配置"}</p>
              <div class="cr-acts">${p.kind === "key" ? `<button type="button" class="btn" data-setkey="${p.p}">更换 API Key</button>` : ""}${p.kind === "oauth" ? `<button type="button" class="btn" data-login="${p.p}">${p.logged ? "重新登录" : "登录"}</button>` : ""}</div>
              ${p.accounts.length ? `<div class="cr-accts">${p.accounts.map(a => `<div class="cr-mrow"><span class="grow"><b>${safe(a.id)}</b><small>${safe(a.t)}，${safe(a.st)}</small></span><button type="button" class="btn sm cr-softbad" data-out="${p.p}" data-aid="${safe(a.id)}">退出</button></div>`).join("")}</div>` : ""}
              ${p.accounts.length > 1 ? `<p class="cr-note">${p.lock ? "顺序已锁定，不能调整" : "同一供应商内可调账号顺序"}</p>
                <ol class="cr-fb">${p.accounts.map((a, i) => `<li><span class="grow">${safe(a.id)}</span>
                  <button type="button" class="btn sm" data-aup="${p.p}" data-i="${i}" ${i && !p.lock ? "" : "disabled"} aria-label="上移">上移</button></li>`).join("")}</ol>` : ""}
            </div>`).join("")}
            <div class="cr-manage"><b>新增模型</b>
              <form data-addm>
                <label class="cr-field"><span>服务商</span><select class="cr-sel" name="p"><option>openai</option><option>anthropic</option><option>xiaomi</option><option>google</option></select></label>
                <label class="cr-field"><span>模型 id</span><input class="cr-inpt" name="id" required autocomplete="off"></label>
                <label class="cr-field"><span>显示名，可不填</span><input class="cr-inpt" name="n" autocomplete="off"></label>
                <label class="cr-field"><span>上下文长度，可不填</span><input class="cr-inpt" name="ctx" inputmode="numeric" autocomplete="off"></label>
                <div class="cr-acts"><button class="btn pri">预览并保存</button></div>
              </form></div>
            <details class="cr-manage" data-bk ${bkOpen ? "open" : ""}><summary><b>备份与回滚</b></summary>
              <div class="cr-bkl">${BACKUPS.map(b => `<div class="cr-mrow"><span class="grow"><b>${safe(b.id)}</b><small>${safe(b.at)}，${safe(b.ops)}</small></span><button type="button" class="btn sm" data-rb="${safe(b.id)}">回滚</button></div>`).join("")}</div>
            </details>
          </div></section>
      </div></div>`;
  };

  const usageCost = () => {
    const rows = COST[costSeg], maxTok = Math.max(...rows.map(r => nOf(r.tok)), 1);
    const share = rows.map((r, i) => ({ n: r.n, v: nOf(r.tok), c: ["var(--accent)", "var(--eye-l)", "var(--ok)", "var(--warn)", "var(--ink3)", "var(--eye-r)", "var(--ink2)"][i % 7] }));
    return `${subbar("消耗详情", "usage")}
    <div class="block cr-costhead"><b>全部已记录用量估价</b>
      <div class="cr-uh-top" style="margin-top:8px"><div><strong class="num">${safe(COST.tot.cost)}</strong><span>${safe(COST.tot.tok)} tokens，非实际账单</span></div>${donutOf(share, costSeg === "date" ? "日期" : "占比")}</div>
      ${stackOf(COST.tot)}
      ${buck(COST.tot)}
      <p class="cr-note">按当前公开价格重算已记录 token。不含订阅费，也不代表全部上游用量。</p>
      <p class="cr-note">已记录 token 计价覆盖 96.4%；同型号官方价覆盖 91.2%。当前价目 2026-12-20。</p>
      <p class="cr-note">无法计算记录 3 条；缺时间 1 条。未知不能用 $0 代替，合计仅包含可估算部分。</p>
      <p class="cr-note">缓存写入 TTL 证据不足：Claude 5 分钟–1 小时；OpenAI 30 分钟–12 小时。按全部相关 token 计算上下界，没有跳过。</p>
      <p class="cr-note">快照 ${safe(costSnap)}</p>
      <div class="cr-acts"><button type="button" class="btn" data-costref ${costBusy ? "disabled" : ""}>${costBusy ? "刷新中…" : "刷新真实统计"}</button></div></div>
    <div class="cr-seg" role="tablist" aria-label="明细维度" style="margin-top:16px">${[["model", "模型"], ["provider", "服务商"], ["date", "日期"], ["source", "来源"]].map(([k, t]) => `<button type="button" data-seg="${k}" aria-pressed="${costSeg === k}">${t}</button>`).join("")}</div>
    ${costSeg === "date" ? `<div class="block" style="margin-top:12px"><div class="cr-days">${rows.map(r => `<div><small class="num">${safe(r.cost.split("–")[0])}</small><i style="--h:${Math.max(8, nOf(r.tok) / maxTok * 100)}%"></i>${safe(r.n.replace("12月", "").replace("日", ""))}</div>`).join("")}</div></div>` : ""}
    <div class="cr-ud" style="margin-top:12px">${rows.map(r => `<div class="block"><div class="t"><b>${safe(r.n)}</b></div>${stackOf(r)}${buck(r)}<div class="cr-note">tokens ${safe(r.tok)}</div><b class="cr-amt num">${safe(r.cost)}</b></div>`).join("")}</div>`;
  };

  const APPLY = { immediate: "立即生效", reload: "热更新", restart: "需重启" };
  const previewSave = async (title, lines, apply, refs, kind = "reload") => {
    const d = document.createElement("dialog"); d.className = "cr-dlg";
    d.innerHTML = `<div class="cr-in"><header><h2>${safe(title)}</h2></header><div class="cr-body"><p>保存前请核对改前和改后。</p><p>整体：<span class="tag">${APPLY[kind] || kind}</span></p><div class="cr-diff">${lines.map(x => `<div>${x}<small class="cr-apply">${APPLY[kind] || kind}</small></div>`).join("")}</div>${kind === "restart" ? `<p class="cr-note">这项要重启才完全生效。控制台不会自己重启。</p>` : ""}</div><footer><button type="button" class="btn" data-no>取消</button><button type="button" class="btn pri" data-yes>确认保存</button></footer></div>`;
    const ok = await new Promise(res => { d.querySelector("[data-no]").onclick = () => res(false); d.querySelector("[data-yes]").onclick = () => res(true); d.addEventListener("cancel", e => { e.preventDefault(); res(false); }); document.body.append(d); d.showModal(); });
    d.close(); d.remove(); if (ok) { apply(); if (kind === "restart") pendingRestart = 1; toast("已保存"); HS.redraw(); pingCard(refs); }
  };

  HS.page("usage", id => id === "cost" ? usageCost() : usageHome(), (main, id) => {
    if (id === "cost") {
      main.addEventListener("click", e => {
        const b = e.target.closest("[data-seg]"); if (b) { costSeg = b.dataset.seg; HS.redraw(); return; }
        if (e.target.closest("[data-costref]")) {
          if (costBusy) return; costBusy = 1; HS.redraw();
          setTimeout(() => { costBusy = 0; costSnap = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Singapore" }).replace("T", " ") + " 新加坡时间"; toast("已更新真实统计"); HS.redraw(); }, 700);
        }
      });
      return;
    }
    main.addEventListener("click", async e => {
      const jump = e.target.closest("[data-jump]");
      if (jump) { document.getElementById(jump.dataset.jump)?.scrollIntoView({ block: "start" }); return; }
      const ping = e.target.closest("[data-ping]");
      if (ping) { startPing(ping.dataset.ping); return; }
      const pr = e.target.closest("[data-probe]");
      if (pr) {
        const line = main.querySelector(`[data-pr="${pr.dataset.probe}"]`);
        pr.disabled = true; pr.textContent = "正在测"; if (line) line.textContent = "正在连线服务商…";
        setTimeout(() => {
          if (line) line.innerHTML = pr.dataset.probe === "google"
            ? `<span class="cr-bad">不通 · 没有凭据</span>`
            : `<span class="cr-ok">连通，240 ms</span> · 上游 HTTP 200 · 回复 pong`;
          pr.disabled = false; pr.textContent = "再测一次";
        }, 700);
        return;
      }
      const up = e.target.closest("[data-up]"), dn = e.target.closest("[data-dn]"), rm = e.target.closest("[data-rmfb]");
      if (up) { const i = +up.dataset.up; [fallbacks[i - 1], fallbacks[i]] = [fallbacks[i], fallbacks[i - 1]]; HS.redraw(); return; }
      if (dn) { const i = +dn.dataset.dn; [fallbacks[i + 1], fallbacks[i]] = [fallbacks[i], fallbacks[i + 1]]; HS.redraw(); return; }
      if (rm) { fallbacks.splice(+rm.dataset.rmfb, 1); HS.redraw(); return; }
      if (e.target.closest("[data-savefb]")) return previewSave("保存备用顺序", [`备用顺序：${safe(fallbacks.map(modelLabel).join("，") || "无")}`], () => {}, fallbacks.slice(), "reload");
      const pri = e.target.closest("[data-pri]");
      if (pri) return previewSave("设为默认模型", [`默认模型：${safe(primary)} → ${safe(pri.dataset.pri)}`], () => { primary = pri.dataset.pri; fallbacks = fallbacks.filter(x => x !== primary); }, [pri.dataset.pri], "reload");
      const ed = e.target.closest("[data-edit]");
      if (ed) { const m = catalog.find(x => x.ref === ed.dataset.edit); const n = await prompt("改显示名", m.n, "显示名"); if (!n?.trim()) return; return previewSave("修改显示名", [`${safe(m.ref)}：${safe(m.n)} → ${safe(n.trim())}`], () => { m.n = n.trim(); }, [m.ref], "immediate"); }
      const del = e.target.closest("[data-delm]");
      if (del) {
        const m = catalog.find(x => x.ref === del.dataset.delm);
        if (!await ask({ title: `删除「${safe(m.n)}」？`, body: "<p>删掉后不能再选这个模型。正在用它的会话需要另选模型。</p>", ok: "删除", bad: 1 })) return;
        return previewSave("删除模型", [`删除 ${safe(m.ref)}`], () => { catalog = catalog.filter(x => x !== m); fallbacks = fallbacks.filter(x => x !== m.ref); }, [], "immediate");
      }
      const setk = e.target.closest("[data-setkey]"); if (setk) return keySheet(setk.dataset.setkey);
      const login = e.target.closest("[data-login]"); if (login) return oauthWiz(login.dataset.login);
      const out = e.target.closest("[data-out]"); if (out) return logoutAcct(out.dataset.out, out.dataset.aid);
      const aup = e.target.closest("[data-aup]");
      if (aup) {
        const p = PROVS.find(x => x.p === aup.dataset.aup); if (!p || p.lock) return toast("这个供应商的账号顺序已锁定，不能调整");
        const i = +aup.dataset.i; if (i < 1) return; [p.accounts[i - 1], p.accounts[i]] = [p.accounts[i], p.accounts[i - 1]]; HS.redraw(); return;
      }
      const fix = e.target.closest("[data-fix]");
      if (fix) return previewSave("一键修复：把模型加进网关", [`google/gemini-flash：网关里没有 → 加入网关`], () => { missFlash = 0; const m = catalog.find(x => x.ref === "google/gemini-flash"); if (m) { m.available = 1; m.reason = ""; } }, [fix.dataset.fix], "restart");
      const rb = e.target.closest("[data-rb]"); if (rb) return rollbackBk(rb.dataset.rb);
    });
    main.addEventListener("change", e => { if (e.target.matches("[data-fbadd]") && e.target.value) { fallbacks.push(e.target.value); HS.redraw(); } });
    main.addEventListener("toggle", e => { if (e.target.matches("[data-bk]")) bkOpen = e.target.open ? 1 : 0; }, true);
    main.addEventListener("submit", e => {
      if (!e.target.matches("[data-addm]")) return; e.preventDefault();
      const f = e.target, idv = f.id.value.trim(); if (!idv) return toast("要填模型 id");
      const ref = f.p.value + "/" + idv, n = f.n.value.trim() || idv, ctx = f.ctx.value.trim();
      previewSave("新增模型", [`新增 ${safe(ref)}，显示名 ${safe(n)}${ctx ? "，上下文 " + safe(ctx) : ""}`], () => { catalog.push({ ref, n, p: f.p.value, ctx }); }, [ref], "reload");
    });
  });

  document.addEventListener("click", e => {
    if (e.target.closest("[data-search]")) { e.preventDefault(); searchOpen(); }
    if (e.target.closest("[data-logout]")) { e.preventDefault(); logout(); }
    const dest = e.target.closest("[data-d]");
    if (dest) {
      const f = dest.closest("form[data-sid]");
      if (f) {
        const k = dest.dataset.d;
        draftOf(f.dataset.sid).dest = k;
        f.dataset.dest = k;
        f.querySelectorAll("[data-d]").forEach(b => b.setAttribute("aria-pressed", b === dest));
        const note = f.querySelector(".note"); if (note) note.textContent = DEST_NOTE[k] || DEST_NOTE.self;
        const ta = f.querySelector("textarea"); if (ta) ta.placeholder = DEST_PH[k] || DEST_PH.self;
      }
    }
  });
  document.addEventListener("keydown", e => {
    if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) { if (HS.authed()) { e.preventDefault(); searchOpen(); } }
    if (e.key === "/" && HS.authed() && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !$("dialog[open]")) {
      e.preventDefault(); searchOpen();
      const inp = $(".cr-search input"); if (inp) { inp.value = ""; inp.dispatchEvent(new Event("input")); }
    }
  });
  document.addEventListener("toggle", e => { const k = e.target.dataset?.fold; if (k) HS.opened[e.target.open ? "add" : "delete"](k); }, true);

  const ptr = document.createElement("div"); ptr.className = "cr-ptr"; ptr.innerHTML = icon("refresh"); document.body.append(ptr);
  const topb = document.createElement("button"); topb.type = "button"; topb.className = "cr-totop"; topb.setAttribute("aria-label", "回到顶部"); topb.innerHTML = icon("up"); document.body.append(topb);
  topb.onclick = () => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  addEventListener("scroll", () => topb.classList.toggle("show", scrollY > 600), { passive: true });
  let y0 = null, dy = 0;
  addEventListener("touchstart", e => { y0 = scrollY <= 0 && !$("dialog[open]") && HS.authed() && !e.target.closest(".msgs,.logs,textarea") ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  addEventListener("touchmove", e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); const d = Math.min(dy * 0.5, 80); ptr.style.transform = `translate(-50%, ${d - 50}px) rotate(${dy * 2}deg)`; ptr.style.opacity = Math.min(1, dy / 120); ptr.classList.toggle("ready", dy > 140); }, { passive: true });
  addEventListener("touchend", () => {
    if (y0 == null) return; const go = dy > 140; y0 = null;
    if (go) { ptr.classList.add("spin"); ptr.style.transform = "translate(-50%, 20px)"; HS.redraw(); toast("已刷新"); }
    ptr.classList.remove("spin", "ready"); ptr.style.transform = ""; ptr.style.opacity = 0;
  });

  if (!HS.authed()) HS.login();
})();

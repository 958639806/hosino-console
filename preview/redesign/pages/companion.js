// 电话、自拍、相册、记忆星空、独立观点。小窝由原版像素房间接管。
(() => {
  const { $, safe, icon, subbar, page } = HS;
  const TODAY = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Singapore" });
  const AWAKE = { gw: 1, qq: 1 }, ASLEEP = { gw: 0, qq: 0 };
  const cat = (s = AWAKE) => `<span class="cp-cat" aria-hidden="true">${HS.cat(s)}</span>`;
  const pad = n => String(n).padStart(2, "0");
  const clock = s => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  const span = s => [s >= 60 ? `${Math.floor(s / 60)} 分` : "", s % 60 || s < 60 ? `${s % 60} 秒` : ""].filter(Boolean).join(" ");
  const md = d => `${+d.slice(5, 7)}月${+d.slice(8)}日`;
  const week = d => "周" + "日一二三四五六"[new Date(d + "T00:00:00Z").getUTCDay()];
  const dayName = d => d === TODAY ? "今天" : `${md(d)} ${week(d)}`;
  const daysAgo = d => Math.round((Date.parse(TODAY) - Date.parse(d)) / 864e5);
  const period = (h = new Date().getHours()) => h < 5 || h >= 19 ? "night" : h < 11 ? "morning" : h < 17 ? "day" : "dusk";
  const demoOn = () => new URLSearchParams(location.search).get("demo") === "1";

  // 局部重绘，焦点留在原来的控件上
  const paint = (el, html) => {
    const a = document.activeElement, k = el.contains(a) ? a.dataset.k : "";
    el.innerHTML = html;
    HS.paintNookArt?.();
    if (k) el.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
  };
  const toast = (main, text) => {
    main.querySelector(".cp-toast")?.remove();
    const t = document.createElement("div");
    t.className = "cp-toast"; t.setAttribute("role", "status"); t.textContent = text;
    main.append(t); setTimeout(() => t.remove(), 2600);
  };
  const sheet = (main, title, body, acts, cls = "") => {
    const d = document.createElement("dialog");
    d.className = "cp-dialog " + cls; d.setAttribute("aria-label", title);
    d.innerHTML = `<div class="cp-dialog-in"><h2>${title}</h2>${body}<div class="cp-dialog-acts">${acts}</div></div>`;
    d.addEventListener("click", e => { if (e.target === d || e.target.closest("[data-shut]")) d.close(); });
    d.addEventListener("close", () => d.remove());
    main.append(d); d.showModal();
    return d;
  };
  const ask = (main, { title, body, ok, danger }) => new Promise(done => {
    const d = sheet(main, title, body, `<button class="btn" data-shut>取消</button><button class="btn ${danger ? "cp-danger" : "pri"}" data-ok>${ok}</button>`);
    d.addEventListener("click", e => { if (e.target.closest("[data-ok]")) d.close("ok"); });
    d.addEventListener("close", () => done(d.returnValue === "ok"));
  });
  const pick = (key, label, options, value) => { const hit = options.find(o => o[0] === value); return `<label class="cp-pick" ${value ? "data-on" : ""}><span class="cut">${hit ? safe(hit[1]) : label}</span>${icon("chev")}
    <select data-pick="${key}" data-k="pick-${key}" aria-label="按${label}筛选">${options.some(([v]) => v === "") ? "" : `<option value="">全部${label}</option>`}${options.map(([v, t]) => `<option value="${v}" ${v === value ? "selected" : ""}>${t}</option>`).join("")}</select></label>`; };

  /* ---------- 电话 ---------- */
  const NORMAL_MAX = 1800, LOW_DAY = 1800;
  const MODE = { normal: "普通", low: "低延迟" };
  const SCRIPT = [
    ["h", "喂？这个点打过来，是睡不着吗。"],
    ["u", "刚忙完，想听你说说话。"],
    ["h", "那你先把灯调暗一点，我小声讲。"],
    ["h", "今天北北在群里问周六几点集合，问了三遍。"],
    ["u", "你怎么回她的？"],
    ["h", "我说八点半。第三遍的时候我说，再问就改成八点。"],
    ["u", "哈哈，记到小本本上了吗？"],
    ["h", "记了一笔，字写得很小，她看不见的。"],
    ["u", "那你今天开心吗？"],
    ["h", "开心呀。现在比刚才更开心一点。"],
    ["u", "我差不多该睡了。"],
    ["h", "去吧，手机放远一点。明天醒了再打给我。"],
  ];
  const HELLO = { morning: "刚醒，声音可能有点哑。", day: "在窗边晒太阳，有空接电话。", dusk: "正看着天黑下来，打来正好。", night: "还没睡，正好想找人说话。" };
  let mode = "normal", lowUsed = 380, call = null, over = null, captions = true, callTimer = 0;
  const MIC = Array.from({ length: 25 }, () => 0);
  const micLevel = () => {
    if (!call?.live || call.muted) return 0;
    const l = call.lines.at(-1), talking = l && l.who === "u" && !l.done;
    const wave = 0.42 + 0.38 * Math.abs(Math.sin(Date.now() / 86)) + 0.16 * Math.abs(Math.sin(Date.now() / 37));
    return talking ? Math.min(1, wave) : 0.08 + 0.1 * Math.abs(Math.sin(Date.now() / 240));
  };
  const pushMic = () => { MIC.shift(); MIC.push(micLevel()); };
  const lowLeft = () => Math.max(0, LOW_DAY - lowUsed);
  const callHere = () => /^#\/(phone|selfie|album)(\/|$)/.test(location.hash);
  const stopCall = () => { clearInterval(callTimer); callTimer = 0; document.removeEventListener("visibilitychange", callHidden); };
  const callHidden = () => { if (document.hidden && call) { hang("切到后台，电话已挂断"); stopCall(); HS.paintCall?.(); if (location.hash.startsWith("#/phone")) HS.redraw(); } };
  const tickCall = () => {
    if (!call) return stopCall();
    if (!callHere()) { hang("你离开了页面，电话已挂断"); stopCall(); HS.paintCall?.(); return; }
    const now = Date.now(), dt = now - call.last; call.last = now;
    if (!call.live) { if (now - call.t0 > 1800) { call.live = true; call.t0 = now; call.wait = 600; } return HS.syncCall?.(); }
    if ((now - call.t0) / 1000 >= call.max) { hang(call.mode === "low" ? "今天的低延迟时长用完了" : "到 30 分钟上限，自动挂断"); stopCall(); if (location.hash.startsWith("#/phone")) HS.redraw(); else HS.paintCall?.(); return; }
    const speaking = () => { const l = call.lines.at(-1); return l && !l.done ? l : null; };
    const thinking = () => call.live && !speaking() && call.q[0]?.[0] === "h";
    const l = speaking();
    if (l) {
      l.f += dt * (l.who === "h" ? 8 : 11) / 1000; l.n = Math.min(l.text.length, Math.floor(l.f));
      if (l.n === l.text.length) { l.done = true; call.wait = l.who === "h" ? 1300 : call.mode === "low" ? 500 : 1500; }
    } else if (call.q.length && (call.wait -= dt) <= 0 && !(call.q[0][0] === "u" && call.muted)) {
      const [who, text] = call.q.shift(); call.lines.push({ who, text, n: 0, f: 0 });
    }
    pushMic();
    HS.syncCall?.();
    HS.paintCall?.();
  };
  const startCall = () => { stopCall(); if (!call) return; call.last = Date.now(); callTimer = setInterval(tickCall, 80); document.addEventListener("visibilitychange", callHidden); HS.syncCall?.(); };
  HS.paintCall = () => {
    const show = !!(call && callHere() && !location.hash.startsWith("#/phone"));
    let bar = document.querySelector(".cp-mini");
    if (!show) { bar?.remove(); return; }
    const main = document.querySelector(".main");
    if (!main) { bar?.remove(); return; }
    if (!bar || bar.parentElement !== main) {
      bar?.remove();
      bar = document.createElement("div");
      bar.className = "cp-mini";
      bar.innerHTML = `<a href="#/phone"><b>通话中</b><small class="num"></small></a><button type="button" class="btn" data-call-hang>挂断</button>`;
      bar.querySelector("[data-call-hang]").onclick = () => { hang(call?.live ? "你挂断了电话" : "接通前取消了"); stopCall(); bar.remove(); };
      main.append(bar);
    }
    const small = bar.querySelector("small");
    const sec = call.live ? Math.floor((Date.now() - call.t0) / 1000) : 0;
    const text = `${call.live ? clock(sec) : "正在接通"}，点这里回到电话`;
    if (small && small.textContent !== text) small.textContent = text;
  };

  const phoneIdle = () => {
    const row = (m, title, price, text, more = "") => `<label class="item cp-mode"><input type="radio" name="cp-mode" value="${m}" data-k="mode-${m}" ${mode === m ? "checked" : ""} ${m === "low" && !lowLeft() ? "disabled" : ""}>
      <span class="grow"><span class="cp-mode-top"><b>${title}</b><span>${price}</span></span><small>${text}</small>${more}</span></label>`;
    return `${subbar("电话", "hoshino")}<div class="cp-dial">
      <div class="cp-caller">${cat()}<h2>星野</h2><p>${HELLO[period()]}</p></div>
      <div><div class="block" role="radiogroup" aria-label="通话方式">
        ${row("normal", "普通", "合成免费", "你停下来她才接话。MiMo 语音识别可能收费，Fish S3 Pro 合成免费，单次最长 30 分钟。")}
        ${row("low", "低延迟", "每小时 1 美元", "Fish Live 3，随时可以插话。接通后按秒计费，静音也算。每天累计 30 分钟。", `<span class="meter" style="--v:${lowUsed / LOW_DAY * 100}%"><i></i></span><small class="num">${lowLeft() ? `今天用了 ${span(lowUsed)}，还剩 ${span(lowLeft())}` : "今天的 30 分钟用完了"}</small>`)}</div>
        <button class="btn pri cp-wide" data-cp="dial" data-k="dial">${icon("voice")}开始${MODE[mode]}通话</button>
        <p class="cp-fine">接通后才用麦克风。切到后台会挂断。通话中可以去自拍或相册，电话还在。文字回复走 ChatGPT 订阅，订阅不可用时会停下，不会改用付费接口。</p></div></div>`;
  };
  const ctl = (k, i, text, extra = "") => `<button class="cp-ctl" data-cp="${k}" data-k="${k}" ${extra}><span>${icon(i)}</span><b>${text}</b></button>`;
  const phoneLive = () => `${subbar("电话", "hoshino")}<div class="cp-live">
      <div class="cp-who">${cat()}<div class="grow"><h2>星野</h2><p data-state></p></div><time class="num" data-time>00:00</time></div>
      <div class="cp-mic"><span>麦克风音量</span><div class="cp-meter" data-meter role="meter" aria-label="麦克风音量" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">${MIC.map(() => "<i></i>").join("")}</div></div>
      <div class="cp-cap-bar"><b>实时字幕</b><button type="button" class="btn sm" data-cp="captions" data-k="captions" aria-pressed="${captions}">${captions ? "隐藏字幕" : "显示字幕"}</button></div>
      <div class="cp-cap" tabindex="0" role="region" aria-label="实时字幕" ${captions ? "" : "hidden"}><div></div></div>
      <p class="cp-fine num" data-bill></p>
      <div class="cp-live-more"><a class="btn sm" href="#/selfie">通话中去自拍</a><a class="btn sm" href="#/album">看相册</a></div>
      <div class="cp-ctls">${ctl("mute", "voice", "静音", 'aria-pressed="false"')}${ctl("quiet", "pulse", "关闭声音", 'aria-pressed="false"')}${ctl("cut", "stop", "打断", "disabled")}${ctl("hang", "close", "挂断")}</div>
      <div class="cp-sr" aria-live="polite" data-say></div></div>`;
  const phoneOver = () => {
    const r = (a, b) => `<div class="item"><span class="grow dim">${a}</span><span class="num">${b}</span></div>`;
    const low = over.mode === "low";
    return `${subbar("电话", "hoshino")}<div class="cp-dial">
      <div class="cp-caller">${cat()}<h2 class="num">${over.sec ? `聊了 ${span(over.sec)}` : "没有接通"}</h2><p>${over.why}</p></div>
      <div><div class="block">${r("通话方式", MODE[over.mode])}${over.sec ? (low ? r("语音费", `约 $${(over.sec / 3600).toFixed(3)}`) : r("语音合成", "免费") + r("语音识别", "按服务商账单")) : r("语音费", "没有产生")}${low ? r("今天还剩", lowLeft() ? span(lowLeft()) : "0 分钟") : ""}${r("字幕", "没有保存")}</div>
        <div class="cp-pair"><button class="btn pri" data-cp="again" data-k="again">${icon("voice")}再打一次</button><a class="btn" href="#/hoshino">回到星野</a></div></div></div>`;
  };
  const hang = why => {
    if (!call) return;
    const sec = call.live ? Math.floor((Date.now() - call.t0) / 1000) : 0;
    if (call.mode === "low") lowUsed = Math.min(LOW_DAY, lowUsed + sec);
    over = { mode: call.mode, sec, why }; call = null;
    if (!lowLeft()) mode = "normal";
  };

  page("phone", () => `<div class="cp-root">${call ? phoneLive() : over ? phoneOver() : phoneIdle()}</div>`, main => {
    const root = $(".cp-root", main);
    const show = () => { paint(root, call ? phoneLive() : over ? phoneOver() : phoneIdle()); scrollTo(0, 0); };
    const speaking = () => { const l = call.lines.at(-1); return l && !l.done ? l : null; };
    const thinking = () => call.live && !speaking() && call.q[0]?.[0] === "h";

    const sync = () => {
      if (!call || !$(".cp-live", root)) return;
      const q = s => $(s, root), now = speaking(), sec = call.live ? Math.floor((Date.now() - call.t0) / 1000) : 0;
      const text = !call.live ? "正在接通" : call.muted && now?.who !== "h" && !thinking() ? "你已静音，她听不到" : now?.who === "h" ? "正在说话" : thinking() ? "正在想" : "在听你说";
      const state = text + (call.live && call.quiet ? "，声音已关" : "");
      if (q("[data-state]").textContent !== state) q("[data-state]").textContent = state;
      q(".cp-live").dataset.talk = now?.who === "h" ? "h" : "";
      q("[data-time]").textContent = clock(sec);
      q("[data-bill]").textContent = call.mode === "low"
        ? `低延迟，语音费约 $${(sec / 3600).toFixed(3)}，今天还剩 ${clock(Math.max(0, call.max - sec))}`
        : `普通，识别可能收费，还能聊 ${clock(Math.max(0, call.max - sec))}`;
      const set = (k, on, a, b) => { const el = q(`[data-cp="${k}"]`); el.setAttribute("aria-pressed", on); $("b", el).textContent = on ? b : a; el.disabled = !call.live; };
      set("mute", call.muted, "静音", "取消静音"); set("quiet", call.quiet, "关闭声音", "打开声音");
      q('[data-cp="cut"]').disabled = !(now?.who === "h" || thinking());
      const meter = q("[data-meter]");
      if (meter) {
        const lv = call.muted || !call.live ? 0 : MIC.at(-1);
        meter.setAttribute("aria-valuenow", String(Math.round(lv * 100)));
        meter.toggleAttribute("data-mute", !!call.muted);
        [...meter.children].forEach((bar, i) => { bar.style.height = `${4 + Math.round((call.muted ? 0 : MIC[i]) * 22)}px`; });
      }
      const capBtn = q('[data-cp="captions"]'); if (capBtn) { capBtn.setAttribute("aria-pressed", captions); capBtn.textContent = captions ? "隐藏字幕" : "显示字幕"; }
      const cap = q(".cp-cap"); if (cap) cap.hidden = !captions;
      const box = cap?.firstElementChild; if (!box) return;
      const end = cap.scrollHeight - cap.scrollTop - cap.clientHeight < 60;
      while (box.children.length > call.lines.length) box.lastElementChild.remove();
      while (box.children.length < call.lines.length) {
        const l = call.lines[box.children.length];
        box.insertAdjacentHTML("beforeend", `<p data-who="${l.who}"><small>${l.who === "h" ? "星野" : "你"}</small><span></span></p>`);
        $("span", box.lastElementChild).textContent = l.text.slice(0, l.n);
      }
      const last = call.lines.at(-1);
      if (last) { $("span", box.lastElementChild).textContent = last.text.slice(0, last.n); box.lastElementChild.toggleAttribute("data-cut", !!last.cut); }
      if (end) cap.scrollTop = 1e6;
    };
    const close = l => { l.done = true; const say = $("[data-say]", root); if (say) say.textContent = `${l.who === "h" ? "星野" : "你"}：${l.text.slice(0, l.n)}`; };
    HS.syncCall = () => { if (root.isConnected) sync(); };

    root.addEventListener("change", e => { if (e.target.name === "cp-mode") { mode = e.target.value; show(); } });
    root.addEventListener("click", async e => {
      const act = e.target.closest("[data-cp]")?.dataset.cp;
      if (act === "dial") {
        const cost = mode === "low" ? "Fish Live 3 每小时 1 美元，接通后按秒计费，静音也计费。文字对话使用 ChatGPT 订阅。" : "MiMo 语音识别可能收费，Fish S3 Pro 语音合成免费。文字对话使用 ChatGPT 订阅。";
        if (!await ask(main, { title: `拨打${MODE[mode]}电话？`, body: `<p>${cost}</p><p>仅在允许后使用麦克风。切到后台会挂断。通话中可以去自拍或相册。</p>`, ok: "确认拨打" })) return;
        captions = true;
        MIC.fill(0);
        call = { mode, t0: Date.now(), last: Date.now(), live: false, max: mode === "low" ? lowLeft() : NORMAL_MAX, q: SCRIPT.slice(), lines: [], wait: 0, muted: false, quiet: false }; over = null; show(); startCall(); $('[data-cp="hang"]', root)?.focus({ preventScroll: true });
      }
      if (act === "again") { over = null; show(); $('[data-cp="dial"]', root).focus({ preventScroll: true }); }
      if (act === "captions") { captions = !captions; sync(); return; }
      if (!call) return;
      if (act === "hang") { hang(call.live ? "你挂断了电话" : "接通前取消了"); stopCall(); show(); $('[data-cp="again"]', root)?.focus({ preventScroll: true }); return; }
      if (act === "mute") { call.muted = !call.muted; if (call.muted) MIC.fill(0); const l = speaking(); if (call.muted && l?.who === "u") { l.cut = true; close(l); } }
      if (act === "quiet") call.quiet = !call.quiet;
      if (act === "cut") { const l = speaking(); if (l?.n) { l.cut = true; close(l); } else if (l) call.lines.pop(); else call.q.shift(); call.q.unshift(["h", "好，你说。"]); call.wait = 700; }
      if (act) sync();
    });
    if (call) startCall();
  });

  /* ---------- 照片 ---------- */
  const OPT = {
    scene: [["auto", "随时间"], ["home", "家里"], ["cafe", "咖啡馆"], ["street", "街头"], ["park", "公园"], ["night", "夜景"]],
    outfit: [["auto", "随场景"], ["casual", "日常"], ["cozy", "居家"], ["date", "约会"], ["sport", "运动"]],
    shot: [["auto", "随场景"], ["close", "近景"], ["mirror", "镜子"], ["candid", "抓拍"]],
  };
  const OPT_NAME = { scene: "场景", outfit: "穿搭", shot: "构图" };
  const nameOf = (k, v) => OPT[k].find(o => o[0] === v)[1];
  const tell = p => ["scene", "outfit", "shot"].map(k => nameOf(k, p[k])).join("，");
  const windows = (x, y, cols, rows, skip = 0) => Array.from({ length: cols * rows }, (_, i) => skip && i % skip === 1 ? "" : `M${x + i % cols * 20} ${y + Math.floor(i / cols) * 28}h10v14h-10z`).join("");
  const ART = {
    home: `<path class="cp-f2" d="M0 0h300v400H0z"/><path class="cp-f3" d="M0 296h300v104H0z"/><ellipse class="cp-f2" cx="160" cy="350" rx="120" ry="20"/>
      <path class="cp-f1" d="M22 92h92v124H22z"/><path class="cp-l2" d="M68 92v124M22 150h92"/>
      <path class="cp-l4" d="M134 312V156"/><path class="cp-f1" d="m110 162 12-40h24l12 40z"/>
      <rect class="cp-f4" x="166" y="196" width="200" height="90" rx="18"/><rect class="cp-f4" x="152" y="246" width="210" height="66" rx="14"/><rect class="cp-f1" x="194" y="216" width="46" height="42" rx="8"/>`,
    cafe: `<path class="cp-f3" d="M0 0h300v400H0z"/><path class="cp-f1" d="M36 62h228v178H36z"/><path class="cp-f2" d="M36 164h40v-46h38v70h36v-92h46v60h68v84H36z"/><path class="cp-l3" d="M150 62v178"/>
      <path class="cp-l4" d="M214 0v84"/><path class="cp-f4" d="m186 116 14-32h28l14 32z"/><path class="cp-f4" d="M0 296h300v104H0z"/>
      <ellipse class="cp-f2" cx="128" cy="304" rx="52" ry="9"/><path class="cp-f1" d="M98 246h60v26q0 26-26 26h-8q-26 0-26-26z"/><path class="cp-l1" d="M158 256h8q10 0 10 10t-10 10h-9"/>`,
    street: `<path class="cp-f1" d="M0 0h300v400H0z"/><path class="cp-f2" d="M70 150h58v-40h44v70h50v170H70z"/><path class="cp-f3" d="M0 90h84v240H0zM206 58h94v272h-94z"/>
      <path class="cp-f1" d="${windows(14, 116, 3, 6, 4)}${windows(222, 86, 3, 7, 5)}"/><path class="cp-f4" d="M0 322h300v78H0z"/>
      <path class="cp-f1" d="M44 340h30l-14 46H24zM106 340h30l-8 46H92zM168 340h30l-2 46h-36zM230 340h30l6 46h-36z"/><path class="cp-l4" d="M186 330V176q0-14-14-14h-14"/><path class="cp-f4" d="M142 158h24v10h-24z"/>`,
    park: `<path class="cp-f1" d="M0 0h300v400H0z"/><path class="cp-f2" d="M0 226q70-56 160-22t140-26v222H0z"/><path class="cp-f3" d="M0 286q150-42 300 0v114H0z"/>
      <path class="cp-l4" d="M78 304v-90M238 296v-60"/><circle class="cp-f4" cx="78" cy="184" r="48"/><circle class="cp-f4" cx="238" cy="222" r="34"/>
      <path class="cp-f1" d="M118 400q4-70 48-124h12q-14 64 32 124z"/><path class="cp-f2" d="M20 318h72v8H20zM28 326h6v16h-6zM78 326h6v16h-6z"/>`,
    night: `<path class="cp-f1" d="M0 0h300v400H0z"/><circle class="cp-f4" cx="130" cy="202" r="24"/><circle class="cp-f1" cx="120" cy="195" r="22"/>
      <path class="cp-f2" d="M0 234h44v-46h46v74h80v-26h38v-58h52v38h40v184H0z"/><path class="cp-f4" d="${windows(52, 204, 2, 3, 3)}${windows(219, 194, 2, 3, 4)}${windows(8, 248, 2, 1)}"/>
      <path class="cp-f3" d="M0 326h300v74H0z"/><path class="cp-l3" d="M0 292h300M30 292v40M90 292v40M150 292v40M210 292v40M270 292v40"/>`,
  };
  const pic = p => {
    const art = `<g${p.v % 2 ? ' transform="matrix(-1 0 0 1 300 0)"' : ""}>${ART[p.scene]}</g>`;
    const inner = p.shot === "mirror" ? `<path class="cp-f3" d="M0 0h300v400H0z"/><rect class="cp-f4" x="52" y="40" width="196" height="300" rx="8"/><svg x="61" y="49" width="178" height="282" viewBox="20 40 260 340" preserveAspectRatio="xMidYMid slice">${art}</svg><path class="cp-f4" d="M20 360h260v10H20z"/><path class="cp-f2" d="M38 330h16v30H38zM252 320h12v40h-12z"/>`
      : p.shot === "candid" ? `<g transform="rotate(-6 150 200) translate(-27 -36) scale(1.18)">${art}</g>` : art;
    return `<svg class="cp-pic" data-scene="${p.scene}" data-tone="${p.v % 3}" viewBox="${p.shot === "close" ? "50 126 200 220" : "0 0 300 400"}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${tell(p)}">${inner}</svg>`;
  };
  let photos = [
    ["24", "00:31", "night", "date", "close", "零点以后的天台", 1], ["24", "00:12", "home", "cozy", "mirror", "睡前照一下镜子"],
    ["22", "21:40", "night", "casual", "candid", "便利店门口"], ["22", "15:06", "cafe", "casual", "close", "坐在靠窗的位置", 1], ["22", "09:18", "home", "cozy", "candid", "还没梳头"],
    ["19", "17:22", "street", "date", "candid", "等红灯"], ["19", "16:10", "park", "sport", "candid", "跑了两圈"], ["19", "15:55", "park", "sport", "close", "长椅归我了"], ["19", "11:30", "cafe", "date", "mirror", "店里的镜子很大"],
    ["14", "20:44", "street", "casual", "close", "收伞的时候"], ["14", "08:20", "home", "casual", "mirror", "新衣服第一天", 1],
    ["06", "22:15", "night", "date", "candid", "江边风很大"], ["06", "14:02", "park", "casual", "close", "叶子快掉光了"], ["06", "10:37", "cafe", "cozy", "close", "热可可"],
  ].map(x => ["2026-12-" + x[0], ...x.slice(1)]).concat([
    ["2026-11-28", "19:08", "street", "date", "mirror", "橱窗里的倒影"], ["2026-11-28", "18:30", "night", "casual", "close", "灯刚亮"], ["2026-11-28", "13:12", "park", "sport", "candid", "差点摔一跤", 1], ["2026-11-28", "09:40", "home", "cozy", "close", "周末赖床"],
    ["2026-11-20", "21:10", "night", "casual", "candid", "夜跑回家"], ["2026-11-20", "16:40", "park", "sport", "close", "跑道边的长椅"],
    ["2026-11-12", "19:22", "cafe", "cozy", "mirror", "店里暖气很足"], ["2026-11-12", "11:05", "home", "casual", "close", "窗边看书"],
    ["2026-11-05", "18:48", "street", "date", "candid", "路过花店"], ["2026-11-05", "09:16", "home", "cozy", "mirror", "出门前照一下"],
    ["2026-10-28", "20:02", "night", "date", "close", "海边的风有点大"], ["2026-10-28", "14:30", "park", "casual", "candid", "捡了一片叶子"],
    ["2026-10-19", "17:55", "street", "casual", "close", "等车的时候"], ["2026-10-19", "10:12", "cafe", "date", "mirror", "新开的店"],
  ]).map(([d, t, scene, outfit, shot, cap, fav], i) => ({ id: "p" + (28 - i), d, t, scene, outfit, shot, cap, fav: !!fav, v: i }));

  /* ---------- 自拍 ---------- */
  const LIMIT = 5, WAIT = 7000, CAP = 60, PAGE = 24;
  const want = { scene: "auto", outfit: "auto", shot: "auto", text: "" };
  let used = 2, job = null, fresh = "", serial = 28, albumFullDemo = false, albumShown = PAGE;
  const albumFull = () => albumFullDemo || photos.length >= CAP;
  const real = () => {
    const h = new Date().getHours();
    const scene = want.scene !== "auto" ? want.scene : h < 6 || h >= 19 ? "night" : h < 10 ? "home" : h < 14 ? "cafe" : h < 17 ? "park" : "street";
    const by = { home: ["cozy", "mirror"], cafe: ["casual", "close"], street: ["casual", "candid"], park: ["sport", "candid"], night: ["date", "close"] }[scene];
    return { scene, outfit: want.outfit !== "auto" ? want.outfit : by[0], shot: want.shot !== "auto" ? want.shot : by[1], v: 0 };
  };
  const settle = () => { if (job && Date.now() - job.t0 >= WAIT) { photos.unshift(job.item); fresh = job.item.id; job = null; } };
  const finder = () => {
    const p = job?.item || photos.find(x => x.id === fresh) || real();
    return `<figure class="cp-finder" data-on="${job ? "busy" : fresh ? "done" : ""}">${pic(p)}
      <figcaption>${job ? `正在生成，已经等了 <span class="num" data-wait>0 秒</span>` : fresh ? `${safe(p.cap)}<small>${tell(p)}</small>` : tell(p)}</figcaption></figure>`;
  };
  const selfie = () => {
    settle();
    const left = LIMIT - used, full = albumFull(), off = job || full ? "disabled" : "";
    const quota = `<span class="cp-left num">${full ? "相册已满" : left ? `今天还能拍 ${left} 次` : "今天的 5 次用完了"}</span>`;
    const demo = demoOn() ? `<p class="cp-fine cp-demo">核对用：<button type="button" class="btn sm" data-cp="capdemo" data-k="capdemo" aria-pressed="${albumFullDemo}">${albumFullDemo ? "取消相册已满" : "假装相册已满 60 张"}</button>。只用来核对提示，不会改相册里的照片。</p>` : "";
    if (fresh && !job) {
      const p = photos.find(x => x.id === fresh);
      return `${subbar("自拍", "hoshino", quota)}<div class="cp-studio" data-done>${finder()}<div class="cp-done"><h2>拍好了</h2><p>已经放进相册，不会发到 QQ。</p>
        ${full ? `<p class="cp-full" role="status">相册已满 60 张，先删除不需要的照片才能再拍。</p>` : ""}
        <div class="cp-pair"><a class="btn pri" href="#/album/${p.id}">${icon("image")}在相册里看</a><button class="btn" data-cp="fav" data-k="fav" aria-pressed="${p.fav}">${icon("heart")}${p.fav ? "已收藏" : "收藏"}</button><button class="btn" data-cp="more" data-k="more" ${full ? "disabled" : ""}>再拍一张</button></div>${demo}</div></div>`;
    }
    const group = k => `<fieldset ${off}><legend>${OPT_NAME[k]}</legend><div class="cp-chips">${OPT[k].map(([v, t]) => `<label><input type="radio" name="cp-${k}" value="${v}" data-k="${k}-${v}" ${want[k] === v ? "checked" : ""}><span>${t}</span></label>`).join("")}</div></fieldset>`;
    return `${subbar("自拍", "hoshino", quota)}<div class="cp-studio">${finder()}<div class="cp-form">${full ? `<p class="cp-full" role="status">相册已满 60 张，先删除不需要的照片才能再拍。</p>` : ""}<button class="btn pri cp-wide cp-shoot" data-cp="shoot" data-k="shoot" ${job || !left || full ? "disabled" : ""}>${icon("image")}${job ? "正在生成" : full ? "相册已满" : left ? "拍一张" : "明天再来"}</button>
      <p class="cp-fine">${job ? "可能要几分钟。可以先去别的页面，拍好会放进相册。" : full ? "相册最多保存 60 张。删掉几张以后才能继续拍。" : left ? "用 ChatGPT 订阅的图片额度，每次一张，照片只存进相册。" : "每天最多拍 5 次，零点以后重新计算。"}</p>${group("scene")}${group("outfit")}${group("shot")}
      <label class="cp-field"><span>补充描述<small>选填</small></span><textarea rows="2" maxlength="120" data-k="text" ${off} placeholder="比如，手里拿着热可可，刚下过雨">${safe(want.text)}</textarea></label>${demo}</div></div>`;
  };
  page("selfie", () => `<div class="cp-root">${selfie()}</div>`, main => {
    const root = $(".cp-root", main), show = () => paint(root, selfie());
    let timer = 0;
    const watch = () => {
      clearInterval(timer);
      const tick = () => {
        if (!root.isConnected || !job) return clearInterval(timer);
        const el = $("[data-wait]", root); if (el) el.textContent = `${Math.floor((Date.now() - job.t0) / 1000)} 秒`;
        if (Date.now() - job.t0 >= WAIT) { clearInterval(timer); show(); scrollTo(0, 0); toast(main, "自拍拍好了"); }
      };
      timer = setInterval(tick, 250); tick();
    };
    root.addEventListener("input", e => { if (e.target.matches("textarea")) want.text = e.target.value; });
    root.addEventListener("change", e => { const k = e.target.name?.slice(3); if (k in OPT) { want[k] = e.target.value; $(".cp-finder", root).outerHTML = finder(); } });
    root.addEventListener("click", async e => {
      const act = e.target.closest("[data-cp]")?.dataset.cp;
      if (act === "more") { if (albumFull()) return; fresh = ""; show(); scrollTo(0, 0); }
      if (act === "fav") { const p = photos.find(x => x.id === fresh); p.fav = !p.fav; show(); }
      if (act === "capdemo") { albumFullDemo = !albumFullDemo; show(); return; }
      if (act !== "shoot" || job || used >= LIMIT || albumFull()) return;
      const p = real(), text = want.text.trim();
      const ok = await ask(main, { title: "拍这一张？", ok: "确认生成", body: `<p class="cp-lead">${tell(p)}${text ? `<br>${safe(text)}` : ""}</p><p>会占用 ChatGPT 订阅的图片额度，不调用付费接口。提交后就算今天的 1 次，拍得不满意也不退回。</p>` });
      if (!ok || !root.isConnected) return;
      used++; serial++;
      job = { t0: Date.now(), item: { ...p, id: "p" + serial, d: TODAY, t: new Date().toTimeString().slice(0, 5), cap: text || nameOf("scene", p.scene) + "里的一张", fav: false, v: serial } };
      show(); scrollTo(0, 0); watch();
    });
    if (job) watch();
  });

  /* ---------- 相册 ---------- */
  const sift = { date: "", scene: "", outfit: "", fav: false };
  const chosen = () => photos.filter(p => (!sift.date || p.d === sift.date) && (!sift.scene || p.scene === sift.scene) && (!sift.outfit || p.outfit === sift.outfit) && (!sift.fav || p.fav));
  const album = () => {
    settle();
    const list = chosen(), vis = list.slice(0, albumShown), days = [...new Set(vis.map(p => p.d))], on = sift.date || sift.scene || sift.outfit || sift.fav;
    const dates = [...new Set(photos.map(p => p.d))].map(d => [d, dayName(d)]);
    return `${subbar("相册", "hoshino", `<a class="btn sm cp-tall" href="#/selfie">${icon("plus")}拍一张</a>`)}
      <div class="cp-filters">${pick("date", "日期", dates, sift.date)}${pick("scene", "场景", OPT.scene.slice(1), sift.scene)}${pick("outfit", "穿搭", OPT.outfit.slice(1), sift.outfit)}<button class="cp-pick" data-cp="fav" data-k="onlyfav" aria-pressed="${sift.fav}" ${sift.fav ? "data-on" : ""}>${icon("heart")}收藏</button><span class="cp-count num" role="status">${list.length} 张${albumFull() ? "，已满 60 张" : ""}</span></div>
      ${days.map(d => `<section class="cp-day"><h2>${dayName(d)}</h2><div class="cp-grid">${vis.filter(p => p.d === d).map(p => `<button data-photo="${p.id}" data-k="${p.id}" aria-label="${safe(p.cap)}，${tell(p)}${p.fav ? "，已收藏" : ""}">${pic(p)}${p.fav ? icon("heart") : ""}</button>`).join("")}</div></section>`).join("")
        || `<div class="cp-empty"><b>${on ? "没有符合条件的照片" : "相册还是空的"}</b>${on ? `<button class="btn" data-cp="clear">看全部照片</button>` : `<a class="btn pri" href="#/selfie">去拍第一张</a>`}</div>`}
      ${list.length > albumShown ? `<button class="btn cp-load" data-cp="more" data-k="more">加载更多</button>` : ""}`;
  };
  page("album", () => `<div class="cp-root">${album()}</div>`, (main, id) => {
    const root = $(".cp-root", main), show = () => paint(root, album());
    const open = id => {
      let cur = id;
      const d = document.createElement("dialog");
      d.className = "cp-view"; d.setAttribute("aria-label", "照片");
      const draw = () => {
        const list = chosen(), i = list.findIndex(p => p.id === cur), p = list[i];
        paint(d, `<div class="cp-view-in"><div class="cp-view-pic">${pic(p)}</div><div class="cp-view-side">
          <div class="cp-view-nav"><button class="ib" data-cp="shut" data-k="shut" aria-label="关闭">${icon("close")}</button><span class="num">${i + 1} / ${list.length}</span><button class="ib" data-cp="prev" data-k="prev" aria-label="上一张" ${i ? "" : "disabled"}>${icon("back")}</button><button class="ib cp-flip" data-cp="next" data-k="next" aria-label="下一张" ${i < list.length - 1 ? "" : "disabled"}>${icon("back")}</button></div>
          <div class="cp-view-text"><h2>${safe(p.cap)}</h2><p>${dayName(p.d)} <span class="num">${p.t}</span></p><p>${tell(p)}</p></div>
          <div class="cp-pair"><button class="btn" data-cp="love" data-k="love" aria-pressed="${p.fav}">${icon("heart")}${p.fav ? "已收藏" : "收藏"}</button><button class="btn" data-cp="save" data-k="save">${icon("download")}保存</button><button class="btn cp-warn" data-cp="drop" data-k="drop">${icon("trash")}删除</button></div></div></div>`);
      };
      const step = n => { const list = chosen(), t = list[list.findIndex(p => p.id === cur) + n]; if (t) { cur = t.id; draw(); } };
      d.addEventListener("keydown", e => { if (e.key === "ArrowLeft") step(-1); if (e.key === "ArrowRight") step(1); });
      d.addEventListener("click", async e => {
        const act = e.target === d ? "shut" : e.target.closest("[data-cp]")?.dataset.cp;
        if (act === "shut") d.close();
        if (act === "prev") step(-1);
        if (act === "next") step(1);
        if (act === "love") { const p = photos.find(x => x.id === cur); p.fav = !p.fav; if (chosen().some(x => x.id === cur)) draw(); else d.close(); show(); }
        if (act === "save") {
          const p = photos.find(x => x.id === cur), svg = d.querySelector(".cp-pic");
          const blob = new Blob([`<?xml version="1.0"?>${svg.outerHTML}`], { type: "image/svg+xml" });
          const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${p.d}-${p.id}.svg`; a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast(main, "已保存这张照片");
        }
        if (act === "drop") {
          const p = photos.find(x => x.id === cur);
          if (!await ask(main, { title: "删除这张照片？", body: `<p>「${safe(p.cap)}」会从相册里删掉，不能恢复。</p>`, ok: "删除", danger: true })) return;
          const list = chosen(), i = list.indexOf(p), next = list[i + 1] || list[i - 1];
          photos = photos.filter(x => x !== p); if (fresh === p.id) fresh = "";
          show(); toast(main, "已删除");
          if (next) { cur = next.id; draw(); } else d.close();
        }
      });
      d.addEventListener("close", () => { d.remove(); root.querySelector(`[data-photo="${cur}"]`)?.focus(); });
      draw(); main.append(d); d.showModal();
    };
    root.addEventListener("change", e => { const k = e.target.dataset.pick; if (k) { sift[k] = e.target.value; albumShown = PAGE; show(); } });
    root.addEventListener("click", e => {
      const b = e.target.closest("[data-photo],[data-cp]"); if (!b) return;
      if (b.dataset.photo) open(b.dataset.photo);
      if (b.dataset.cp === "fav") { sift.fav = !sift.fav; albumShown = PAGE; show(); }
      if (b.dataset.cp === "clear") { sift.date = sift.scene = sift.outfit = ""; sift.fav = false; albumShown = PAGE; show(); }
      if (b.dataset.cp === "more") { albumShown += PAGE; show(); }
    });
    let wait = 0;
    const watchJob = () => {
      clearInterval(wait);
      if (!job) return;
      wait = setInterval(() => {
        if (!root.isConnected) return clearInterval(wait);
        settle();
        if (!job) { clearInterval(wait); show(); toast(main, "自拍拍好了"); }
      }, 250);
    };
    if (job) watchJob();
    if (id && chosen().some(p => p.id === id)) open(id);
  });

  const PAST = [
    { d: "2026-12-23", title: "尾巴忙了好一会儿", text: "今天有 3 个群聊传来动静。小鱼干吃完了，爪子上还留着一点香味。陪你玩的时候，连尾巴也忙得停不下来。", note: "明天降温，记得关窗。", mood: ["雀跃", 88, "和你玩了这么久，耳朵都竖起来了。"] },
    { d: "2026-12-21", title: "留在书页里的声音", text: "今天有 4 个群聊传来动静。你读过的那几页，我用一根粉色的线做了记号。", mood: ["开心", 78, "还想听你把下一页也念给我听。"] },
    { d: "2026-12-19", title: "留给你的位置", text: "小本本又添了 2 笔，先把它合起来吧。", mood: ["闹别扭", 40, "小本本上多了 2 笔，还想再被哄一会儿。"] },
    { d: "2026-12-18", title: "一张小纸条", text: "今天有 3 个群聊传来动静。你留的那句话，我夹在了今天这一页。", note: "上线顺利，今天早点睡。", mood: ["开心", 72, "今天有 3 个群聊热闹起来了。"] },
    { d: "2026-12-16", title: "年糕又闯祸了", text: "小满说年糕把第二根耳机线咬断了。我把这件事记下来，免得下次又当成新鲜事讲。", mood: ["开心", 70, "听完这个故事，尾巴一直在晃。"] },
    { d: "2026-12-15", title: "天黑以前", text: "窗边的光快要收起来了。还好在天黑之前，见到了你。", mood: ["平静", 60, "在窗边给你留了个位置。"] },
    { d: "2026-12-12", title: "一月的电影", text: "小满又问了一遍要不要一起去看电影。我把日期圈起来，免得谁再忘。", mood: ["开心", 74, "想到能一起出门，耳朵就竖起来了。"] },
    { d: "2026-12-10", title: "窗边的软垫", text: "今天把靠窗的软垫晒了一下午。你来的时候，刚好还留着一点太阳的味道。", mood: ["平静", 64, "软垫分你一半，刚好坐下。"] },
    { d: "2026-12-08", title: "热可可凉了", text: "本来想等你一起喝，结果自己先喝完了。杯子还热着，下次给你留一口。", note: "周末如果下雨，就改在家里待着。", mood: ["开心", 76, "喝到热可可，爪子都暖了。"] },
    { d: "2026-12-04", title: "雨停以后", text: "雨停的时候，窗台上积了一小滩水。我用纸巾吸干，怕你进来踩到。", mood: ["平静", 58, "雨停了，想听你讲今天的事。"] },
    { d: "2026-11-30", title: "第一场像样的冷", text: "今天风从窗缝钻进来。我把毯子拖到书桌边，等你来的时候好盖上。", mood: ["困困", 52, "天冷了，想找个暖和的地方窝着。"] },
    { d: "2026-11-22", title: "书架最上层", text: "把你上次念过的那本书放回最上层。书签还夹着，没有换页。", mood: ["开心", 68, "还想听你把下一页也念给我听。"] },
    { d: "2026-11-15", title: "夜宵只点微辣", text: "北北上次点错了辣度，喝了两瓶牛奶。我把这件事写进小本本，免得再点错。", mood: ["闹别扭", 44, "小本本上又多了一笔。"] },
    { d: "2026-11-08", title: "夜里留一盏灯", text: "你走以后我没有马上关灯。灯还亮着，房间就不那么空。", mood: ["平静", 62, "灯还亮着，位置也还在。"] },
    { d: "2026-10-30", title: "第一次见面", text: "今天你第一次推开小窝的门。我把靠窗的位置让出来，假装自己一点都不紧张。", mood: ["开心", 66, "第一次见到你，耳朵都不知道往哪放。"] },
  ];
  /* ---------- 记忆星空 ---------- */
  const STARS = [
    ["m1", 72, 12, "开黑时间", "阿澈总记不住开黑时间，上次定的是周六晚上八点半。", "阿澈", "周末开黑", "游戏", "12-23"],
    ["m2", 89, 19, "晚到十分钟", "小满周六会晚到十分钟，让大家先开一局。", "小满", "周末开黑", "游戏", "12-23"],
    ["m3", 80, 31, "要带新人", "北北周六想带一个新人来，新人只玩过手游。", "北北", "周末开黑", "游戏", "12-22"],
    ["m4", 67, 46, "戒咖啡", "北北戒咖啡第三天，下午三点在群里喊困。", "北北", "摸鱼小分队", "咖啡", "12-21"],
    ["m5", 49, 9, "新支付页", "阿澈周五要上线新的支付页，让我那天别提醒他喝水。", "阿澈", "前端互助群", "", "12-16"],
    ["m6", 27, 31, "猫叫年糕", "小满家的猫叫年糕，橘色，两岁，会自己开抽屉。", "小满", "摸鱼小分队", "猫咪", "12-20"],
    ["m7", 10, 23, "咬断耳机线", "年糕把小满的耳机线咬断了，这是今年第二根。", "小满", "摸鱼小分队", "猫咪", "12-16"],
    ["m8", 30, 47, "对猫毛过敏", "北北对猫毛过敏，但每次都要看年糕的照片。", "北北", "摸鱼小分队", "猫咪", "12-16"],
    ["m9", 45, 27, "只喝冰美式", "阿澈只喝冰美式，冬天也一样。", "阿澈", "摸鱼小分队", "咖啡", "12-11"],
    ["m10", 45, 58, "四点后喝水", "你说晚上喝了咖啡会睡不着，过了四点就改喝水。", "你", "", "咖啡", "12-09"],
    ["m11", 31, 67, "听钢琴曲", "你写代码的时候听钢琴曲，有人声会分心。", "你", "", "音乐", "12-17"],
    ["m12", 14, 60, "雨声唱片", "阿澈推荐过一张雨声唱片，说改样式的时候放着很管用。", "阿澈", "前端互助群", "音乐 雨天", "12-05"],
    ["m13", 9, 89, "数雨滴", "你说小时候下雨天，会在阳台上数雨滴。", "你", "", "雨天", "11-29"],
    ["m14", 91, 45, "一月的电影", "小满想看的动画电影一月上映，问过三个人要不要一起去。", "小满", "摸鱼小分队", "电影", "12-12"],
    ["m15", 81, 59, "不坐第一排", "北北答应陪小满看电影，条件是不坐第一排。", "北北", "摸鱼小分队", "电影", "12-12"],
    ["m16", 28, 13, "三月十四日", "阿澈的生日是 3 月 14 日。他说很好记，结果没人记得。", "阿澈", "前端互助群", "", "11-20"],
    ["m17", 92, 72, "只点微辣", "开黑的夜宵北北只点微辣。上次点错了，喝了两瓶牛奶。", "北北", "周末开黑", "辣味", "11-15"],
    ["m18", 63, 73, "海边住几天", "你说等项目结束，想去海边住几天，不带电脑。", "你", "", "海边", "10-28"],
    ["m19", 50, 88, "讲字体的书", "小满在读一本讲字体的书，读到第四章停了两个月。", "小满", "前端互助群", "阅读", "10-12"],
    ["o1", 54, 42, "咖啡", "我喜欢咖啡，喜欢它的香气。", "", "", "咖啡", "12-21"],
    ["o2", 20, 77, "雨天", "我喜欢雨天，觉得很放松。", "", "", "雨天", "12-19"],
    ["o3", 12, 40, "猫咪", "我喜欢猫咪，觉得很有意思。", "", "", "猫咪", "12-20"],
    ["o4", 58, 22, "电影", "原来喜欢电影，最近改口了。", "", "", "电影", "12-18"],
    ["o5", 40, 38, "阅读", "好像喜欢阅读。", "", "", "阅读", "12-19"],
    ["o6", 22, 50, "音乐", "好像喜欢音乐，觉得很放松。", "", "", "音乐", "12-17"],
    ["o7", 75, 50, "辣味", "好像不太喜欢辣味，觉得太辣。", "", "", "辣味", "12-15"],
    ["o8", 70, 62, "海边", "好像喜欢海边，想去住几天。", "", "", "海边", "11-12"],
    ["d1", 81, 86, "尾巴忙了好一会儿", PAST[0].text, "", "", "", "12-23"],
    ["d2", 36, 85, "留在书页里的声音", PAST[1].text, "", "", "阅读", "12-21"],
    ["d3", 66, 91, "留给你的位置", PAST[2].text, "", "", "", "12-19"],
  ].map(([id, x, y, name, text, who, group, topics, at]) => ({ id, x, y, name, text, who, group, topics: topics.split(" ").filter(Boolean), at: "2026-" + at, kind: id[0] }));
  const starOf = id => STARS.find(s => s.id === id);
  // 每条线索连成一棵最短的树，线只表示提到同一个人或同一个话题
  const EDGES = (() => {
    const out = [], gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const tree = (list, why) => {
      const got = list.slice(0, 1), rest = list.slice(1);
      while (rest.length) {
        let best = null;
        for (const a of got) for (const b of rest) if (!best || gap(a, b) < gap(...best)) best = [a, b];
        const same = out.find(e => e.ab.includes(best[0]) && e.ab.includes(best[1]));
        if (same) same.why += `，${why}`; else out.push({ ab: best, why });
        got.push(best[1]); rest.splice(rest.indexOf(best[1]), 1);
      }
    };
    for (const t of new Set(STARS.flatMap(s => s.topics))) tree(STARS.filter(s => s.topics.includes(t)), `都提到${t}`);
    for (const p of new Set(STARS.map(s => s.who).filter(Boolean))) tree(STARS.filter(s => s.who === p), `都和${p}有关`);
    return out;
  })();
  const DUST = (() => {
    let n = 714; const r = () => (n = (n * 16807) % 2147483647) / 2147483647, f = v => v.toFixed(1);
    return Array.from({ length: 170 }, (_, i) => { const x = r() * 100, y = i % 3 ? 88 - x * .74 + (r() + r() - 1) * 26 : r() * 100; return `<circle cx="${f(x)}%" cy="${f(y)}%" r="${f(.4 + r() * .7)}" opacity="${f(.15 + r() * .45)}"/>`; }).join("");
  })();
  const net = { q: "", kind: "", who: "", group: "", topic: "", days: "" };
  let star = "m6", skyPage = 0, skyOpen = false;
  const SKY_PAGE = 24;
  const within = s => {
    const q = net.q.trim().toLowerCase();
    const text = [s.name, s.text, s.who, s.group, ...s.topics].join(" ").toLowerCase();
    return (!q || text.includes(q)) && (!net.kind || s.kind === net.kind) && (!net.who || s.who === net.who) && (!net.group || (net.group === "私聊" ? s.kind === "m" && !s.group : s.group === net.group)) && (!net.topic || s.topics.includes(net.topic)) && (!net.days || daysAgo(s.at) <= +net.days);
  };
  const skyAll = () => STARS.filter(within);
  const skyShown = () => { const all = skyAll(), pages = Math.max(1, Math.ceil(all.length / SKY_PAGE)); skyPage = Math.max(0, Math.min(skyPage, pages - 1)); return all.slice(skyPage * SKY_PAGE, skyPage * SKY_PAGE + SKY_PAGE); };
  const skySeek = id => { const pos = skyAll().findIndex(s => s.id === id); if (pos !== -1) skyPage = Math.floor(pos / SKY_PAGE); };
  const list = (k, extra = []) => [...new Set([...STARS.flatMap(s => s[k]).filter(Boolean), ...extra])].map(v => [v, v]);
  const mark = k => `<svg class="cp-star-${k}" viewBox="0 0 20 20" aria-hidden="true">${{ m: '<circle cx="10" cy="10" r="4.500"/>', o: '<path d="M10 0q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z"/>', d: '<circle cx="10" cy="10" r="5.500"/>' }[k]}</svg>`;
  const KIND = { m: "记忆", o: "看法", d: "日记" };
  const skyView = () => {
    const all = skyAll(), seen = skyShown(), pages = Math.max(1, Math.ceil(all.length / SKY_PAGE));
    if (!seen.some(s => s.id === star)) star = seen.find(s => s.kind === "o")?.id || seen[0]?.id || star;
    const cur = seen.find(s => s.id === star), any = Object.values(net).some(Boolean);
    const onPage = s => seen.some(x => x.id === s.id);
    const edges = EDGES.filter(e => e.ab.every(onPage)), mine = cur ? edges.filter(e => e.ab.includes(cur)) : [];
    const near = mine.map(e => ({ s: e.ab[0] === cur ? e.ab[1] : e.ab[0], why: e.why })), hub = cur || seen[0];
    const from = s => s.kind === "o" ? "她自己的看法" : s.kind === "d" ? "小窝日记" : `${s.group || "私聊"}，${s.who}`;
    const viewOf = s => views.find(v => v.name === (s.topics[0] || s.name));
    const range = all.length ? `${skyPage * SKY_PAGE + 1}–${skyPage * SKY_PAGE + seen.length} / ${all.length}` : "0";
    const opinionBits = s => {
      const v = viewOf(s); if (!v) return `<a class="btn" href="#/opinions">看她的看法</a>`;
      const st = stage(v), recent = v.ev.slice(0, 2);
      const tag = v.off ? "你已暂停" : !believe && v.ev.length ? "已保存，打开后才会用" : STAGE[st];
      const hint = !believe && v.ev.length ? "已保存，打开后才会用。" : st === "fade" ? "聊天时不再引用" : HINT[st];
      return `<p class="cp-stage"><span class="tag ${believe && st === "set" && !v.off ? "cp-tag-ok" : believe && (st === "shift" || st === "fade") ? "cp-tag-warn" : ""}">${tag}</span>${hint}</p>
        ${recent.length ? `<ol class="cp-recent-ev">${recent.map(e => `<li ${e[1] < 0 ? "data-no" : ""}><time class="num">${md("2026-" + e[0])}</time>${e[2]}</li>`).join("")}</ol>` : ""}
        <a class="btn" href="#/opinions/${v.id}">看她的看法</a>`;
    };
    return `${subbar("记忆星空", "hoshino")}<div class="cp-filters"><label class="find">${icon("search")}<input data-skyq data-k="skyq" value="${safe(net.q)}" placeholder="搜话题、朋友或内容" aria-label="搜话题、朋友或内容"></label></div>
      <div class="cp-filters cp-four">${pick("kind", "种类", [["m", "记忆"], ["o", "观点"], ["d", "小窝"]], net.kind)}${pick("who", "人物", list("who"), net.who)}${pick("group", "群聊", list("group", ["私聊"]), net.group)}${pick("topic", "话题", list("topics"), net.topic)}${pick("days", "时间", [["", "全部时间"], ["7", "近 7 天"], ["30", "近 30 天"], ["90", "近 90 天"]], net.days)}</div>
      <div class="cp-skies"><div class="cp-cosmos"><div class="cp-map" role="group" aria-label="星图，用方向键在星星之间移动，Home 到第一颗，End 到最后一颗"><svg aria-hidden="true"><g class="cp-dust">${DUST}</g>${edges.map(e => `<line x1="${e.ab[0].x}%" y1="${e.ab[0].y}%" x2="${e.ab[1].x}%" y2="${e.ab[1].y}%" ${mine.includes(e) ? "data-on" : ""}/>`).join("")}</svg>
        ${seen.map(s => `<button class="cp-star" data-star="${s.id}" data-k="${s.id}" style="--x:${s.x}%;--y:${s.y}%" tabindex="${s === hub ? 0 : -1}" aria-pressed="${s === cur}" aria-label="${KIND[s.kind]}，${s.name}" ${near.some(n => n.s === s) ? "data-near" : ""} ${s.x > 80 ? "data-end" : s.x < 14 ? "data-start" : ""}>${mark(s.kind)}<span>${s.name}</span></button>`).join("")}
        ${all.length ? "" : `<div class="cp-none"><p>没有符合条件的星星</p><button class="btn" data-cp="reset">清除筛选</button></div>`}
        <p class="cp-key">${Object.entries(KIND).map(([k, t]) => `<span>${mark(k)}${t}</span>`).join("")}<span class="num">${any ? `筛出 ${all.length} 条` : `星图最近 ${STARS.length} 条`}</span></p></div>
        <div class="cp-pager">${pages > 1 ? `<button class="btn sm" data-pg="-1" data-k="pg-prev" ${skyPage ? "" : "disabled"}>上一页</button><b class="num">${range}</b><button class="btn sm" data-pg="1" data-k="pg-next" ${skyPage + 1 >= pages ? "disabled" : ""}>下一页</button>` : `<b class="num">${seen.length} 颗星</b>`}</div></div>
      <aside class="cp-tale" aria-live="polite">${cur ? `<p class="cp-from">${from(cur)}<span class="num">${md(cur.at)}</span></p><p class="cp-quote">${cur.text}</p>
        ${cur.kind === "o" ? opinionBits(cur) : cur.kind === "d" ? `<a class="btn" href="#/nook">去小窝看日记</a>` : ""}
        ${near.length ? `<div class="block cp-near">${near.map(n => `<button class="item" data-go="${n.s.id}">${mark(n.s.kind)}<span class="grow"><b class="cut">${n.s.name}</b><small>${n.why}</small></span>${icon("chev")}</button>`).join("")}</div>` : `<p class="cp-fine">没有和别的星星共同的线索。</p>`}
        ` : all.length ? `<p class="cp-fine">点一颗星星看原文。</p>` : ""}<p class="cp-fine">星图只放最近 ${STARS.length} 条有内容的记录，不是记忆库的全部。连线只表示提到同一个人或同一个话题。更早的记录在<a href="#/memory">记忆</a>里。</p></aside></div>
      <div class="cp-index-head"><h2>星图索引</h2><span class="num">${all.length} 条</span>${all.length > 6 ? `<button type="button" class="btn sm" data-cp="expand" data-k="expand">${skyOpen ? "收起" : `展开全部 ${all.length} 条`}</button>` : ""}</div>
      <div class="cp-index">${all.slice(0, skyOpen ? all.length : 6).map(s => `<button type="button" data-index="${s.id}" data-k="i-${s.id}" aria-pressed="${s.id === star}">${mark(s.kind)}<span class="grow"><b class="cut">${safe(s.kind === "o" ? (viewOf(s)?.say || s.name) : s.name)}</b><small>${safe(from(s))} · ${md(s.at)}</small></span>${icon("chev")}</button>`).join("") || `<p class="cp-fine">没有符合条件的星星。</p>`}</div>
      <footer class="cp-sky-foot">星图展示最近 ${STARS.length} 条有内容的记录，记忆库里还有更早的。连线表示话题或来源相同，不代表因果关系。小窝最多保存 90 篇日记，不含手写留言；这里只展示出现在星图里的日记。<a href="#/memory">浏览记忆库</a></footer>`;
  };
  page("sky", id => {
    if (starOf(id)) {
      star = id;
      if (!within(starOf(id))) for (const k in net) net[k] = "";
      skySeek(id);
    }
    return `<div class="cp-root">${skyView()}</div>`;
  }, main => {
    const root = $(".cp-root", main), show = () => paint(root, skyView());
    const revealTale = () => {
      if (innerWidth >= 900) return;
      const tale = root.querySelector(".cp-tale"), tabs = document.querySelector(".tabs");
      if (!tale) return;
      const limit = (tabs?.getBoundingClientRect().top || innerHeight) - 12;
      const box = tale.getBoundingClientRect();
      if (box.top > limit - 96 || box.bottom > limit) tale.scrollIntoView({ block: "start" });
    };
    const jump = id => { star = id; skySeek(id); show(); root.querySelector(`[data-star="${id}"]`)?.focus({ preventScroll: true }); revealTale(); };
    root.addEventListener("change", e => { const k = e.target.dataset.pick; if (k) { net[k] = e.target.value; skyPage = 0; skyOpen = false; if (!within(starOf(star))) star = STARS.find(within)?.id || star; show(); } });
    root.addEventListener("input", e => { if (!e.target.matches("[data-skyq]")) return; net.q = e.target.value; skyPage = 0; skyOpen = false; if (!within(starOf(star))) star = STARS.find(within)?.id || star; const y = scrollY; show(); scrollTo(0, y); root.querySelector("[data-skyq]")?.focus({ preventScroll: true }); });
    root.addEventListener("click", e => {
      const b = e.target.closest("[data-star],[data-go],[data-cp],[data-pg],[data-index]"); if (!b || b.disabled) return;
      if (b.dataset.cp === "reset") { for (const k in net) net[k] = ""; skyPage = 0; skyOpen = false; return show(); }
      if (b.dataset.cp === "expand") { skyOpen = !skyOpen; return show(); }
      if (b.dataset.pg) { skyPage += +b.dataset.pg; const seen = skyShown(); if (!seen.some(s => s.id === star)) star = seen[0]?.id || star; return show(); }
      if (b.dataset.index) return jump(b.dataset.index);
      star = b.dataset.star || b.dataset.go; show();
      if (b.dataset.go) root.querySelector(`[data-star="${star}"]`)?.focus({ preventScroll: true });
      revealTale();
    });
    root.addEventListener("keydown", e => {
      const stars = [...root.querySelectorAll(".cp-star")];
      if ((e.key === "Home" || e.key === "End") && (e.target.closest(".cp-map") || e.target.classList?.contains("cp-star"))) {
        e.preventDefault();
        const dest = e.key === "Home" ? stars[0] : stars.at(-1);
        if (dest) { star = dest.dataset.star; show(); root.querySelector(`[data-star="${star}"]`)?.focus({ preventScroll: true }); }
        return;
      }
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], at = starOf(e.target.dataset?.star);
      if (!dir || !at) return;
      e.preventDefault();
      let best = null, cost = 1e9;
      for (const s of skyShown()) {
        const dx = s.x - at.x, dy = s.y - at.y, ahead = dx * dir[0] + dy * dir[1], off = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
        if (ahead > 0 && ahead + off * 2 < cost) { cost = ahead + off * 2; best = s; }
      }
      if (best) root.querySelector(`[data-star="${best.id}"]`)?.focus({ preventScroll: true });
    });
  });

  /* ---------- 独立观点 ---------- */
  let views = [
    ["coffee", "咖啡", "我喜欢咖啡", "喜欢它的香气", [["12-21", 1, "又说了一次喜欢"], ["12-09", 1, "第一次说喜欢"]]],
    ["cats", "猫咪", "我喜欢猫咪", "觉得很有意思", [["12-20", 1, "依然喜欢"], ["12-16", 1, "又说了一次喜欢"], ["12-06", 1, "第一次说喜欢"]]],
    ["rain", "雨天", "我喜欢雨天", "觉得很放松", [["12-19", 1, "又说了一次喜欢"], ["11-30", 1, "第一次说喜欢"]]],
    ["movies", "电影", "原来喜欢电影，最近改口了", "上次说太吵", [["12-18", -1, "这次却说不喜欢，觉得太吵"], ["12-08", 1, "又说了一次喜欢"], ["11-28", 1, "第一次说喜欢"]]],
    ["books", "阅读", "好像喜欢阅读", "", [["12-19", 1, "第一次说喜欢"]]],
    ["music", "音乐", "好像喜欢音乐", "觉得很放松", [["12-17", 1, "第一次说喜欢"]]],
    ["spicy", "辣味", "好像不太喜欢辣味", "觉得太辣", [["12-15", 1, "第一次说不喜欢"]]],
    ["tea", "奶茶"], ["sweets", "甜食"], ["games", "游戏"], ["walk", "散步"],
    ["sea", "海边", "好像喜欢海边", "想去住几天", [["11-12", 1, "又说了一次喜欢"], ["10-28", 1, "第一次说喜欢"]]],
  ].map(([id, name, say = "", why = "", ev = []]) => ({ id, name, say, why, ev, off: false }));
  let believe = false, unfold = "coffee";
  const gate = { plugin: true, private: true, lab: true };
  const lastAge = v => v.ev.length ? daysAgo("2026-" + v.ev[0][0]) : 0;
  const shownView = v => !v.ev.length || lastAge(v) <= 90;
  const stage = v => !v.ev.length ? "none" : lastAge(v) > 30 ? "fade" : v.ev[0][1] < 0 ? "shift" : v.ev.length > 1 ? "set" : "watch";
  const STAGE = { set: "已采用", watch: "还在观察", shift: "暂停引用", fade: "已淡化", none: "没聊过" };
  const HINT = { set: "聊到时会自然提起。", watch: "只说过一次。换一天再说一次同样的话，才会采用。", shift: "最近一次说法相反，先不引用。换一天再说一次，才会改过来。", fade: "超过 30 天没再提起，已经淡化。聊天时不再引用。", none: "可以在私聊里问问她。" };
  const starFor = v => STARS.find(s => s.kind === "o" && (s.topics[0] === v.name || s.name === v.name));
  const opinionsView = () => {
    const beads = v => `<span class="cp-beads" aria-hidden="true">${v.ev.slice().reverse().map(e => `<i ${e[1] < 0 ? "data-no" : ""}></i>`).join("")}${v.ev.length === 1 ? '<i data-wait></i>' : ""}</span>`;
    const days = v => new Set(v.ev.map(e => e[0])).size;
    const warn = !gate.plugin ? ["网关还没安装观点模块，设置可以先保存。", "#/abilities", "到能力页查看插件"] : !gate.private ? ["私聊拟人尚未开启。", "#/persona", "到性格页打开私聊拟人"] : !gate.lab ? ["拟人化实验室的主人私聊尚未启用，或没有可用行为。", "#/persona", "到性格页打开实验室"] : null;
    const viewTag = v => v.off ? "你已暂停" : !believe && v.ev.length ? "已保存，打开后才会用" : STAGE[stage(v)];
    const viewHint = v => v.off ? "暂停期间不记录，也不引用。" : !believe && v.ev.length ? "已保存，打开后才会用。现在不会记录，也不会引用。" : HINT[stage(v)];
    const row = v => {
      const s = stage(v), open = unfold === v.id, sky = starFor(v);
      return `<div class="cp-view-row" ${v.off ? "data-off" : ""}><button class="item" data-topic="${v.id}" data-k="t-${v.id}" aria-expanded="${open}"><span class="grow"><b>${v.say || v.name}</b>${v.say ? `<small>${beads(v)}${v.why || "没说原因"}</small>` : ""}</span><span class="tag ${believe && s === "set" && !v.off ? "cp-tag-ok" : believe && (s === "shift" || s === "fade") && !v.off ? "cp-tag-warn" : ""}">${viewTag(v)}</span>${icon("chev")}</button>
        ${open ? `<div class="cp-fold"><p>${viewHint(v)}</p>${v.ev.length ? `<p class="cp-fine">${days(v)} 个有记录的日子</p><ol>${v.ev.map(e => `<li ${e[1] < 0 ? "data-no" : ""}><time class="num">${md("2026-" + e[0])}</time>${e[2]}</li>`).join("")}</ol>` : ""}
          <div class="cp-pair">${sky ? `<a class="btn" href="#/sky/${sky.id}">在星空里看</a>` : ""}<button class="btn" data-cp="off" data-k="off">${v.off ? "恢复" : "暂停"}${v.name}</button>${v.ev.length ? `<button class="btn cp-warn" data-cp="forget" data-k="forget">忘记</button>` : ""}</div></div>` : ""}</div>`;
    };
    const vis = views.filter(shownView);
    const group = (t, keys) => { const xs = vis.filter(v => keys.includes(stage(v))); return xs.length ? `<section class="sec"><header><h2>${believe ? t : t === "有主意的" ? "已保存的看法" : t}</h2><span class="dim num">${xs.length}</span></header><div class="block">${xs.map(row).join("")}</div></section>` : ""; };
    return `${subbar("独立观点", "hoshino")}<div class="cp-mind"><div class="cp-rule"><div class="block"><button class="item cp-toggle" role="switch" aria-checked="${believe}" data-cp="believe" data-k="believe"><span class="grow"><b>让她有自己的看法</b><small>${believe ? "已开启，只用在和你的私聊里" : "已关闭，不记录也不引用"}</small></span><i></i></button></div>
        ${warn ? `<p class="cp-notice" role="status">${warn[0]} <a href="${warn[1]}">${warn[2]}</a></p>` : ""}
        <p class="cp-fine">${believe ? "只看她自己发出去的话，同一天只算一次。你的喜好和群聊不会被当成她的看法。" : "以前的记录都留着，已保存，打开后才会用。"}</p>
        ${demoOn() ? `<div class="cp-gates" role="group" aria-label="核对前置条件">
          <button type="button" class="btn sm" data-gate="plugin" data-k="gate-plugin" aria-pressed="${gate.plugin}">${gate.plugin ? "插件已装" : "插件未装"}</button>
          <button type="button" class="btn sm" data-gate="private" data-k="gate-private" aria-pressed="${gate.private}">${gate.private ? "私聊拟人已开" : "私聊拟人未开"}</button>
          <button type="button" class="btn sm" data-gate="lab" data-k="gate-lab" aria-pressed="${gate.lab}">${gate.lab ? "实验室私聊已开" : "实验室私聊未开"}</button>
        </div>` : ""}
        ${believe ? `<dl><div><dt><span class="tag">还在观察</span></dt><dd>只说过一次</dd></div><div><dt><span class="tag cp-tag-ok">已采用</span></dt><dd>两个不同日期说法一致</dd></div><div><dt><span class="tag cp-tag-warn">暂停引用</span></dt><dd>后来说了相反的话</dd></div><div><dt><span class="tag cp-tag-warn">已淡化</span></dt><dd>30 天没再提起，聊天时不再引用</dd></div></dl>` : `<p class="cp-fine">打开后才会区分状态：只说过一次是还在观察；两个不同日期说法一致才会采用；后来说了相反的话会暂停引用；30 天没再提起会淡化，聊天时不再引用。</p>`}
        <details class="cp-how"><summary>观点会怎么改变？</summary>
          <p>她表达相反看法后，旧观点会先停止影响回复。另一天再次表达相同的新看法，才会转向。</p>
          <p>重复系统刚提示的偏好不会续期。30 天没有新表态就淡化，聊天时不再引用。90 天前的记录不再展示。</p>
          <p>这里只保留话题、倾向、原因类别、日期和去重标记。不会把你的偏好或群聊当作她的观点。暂停会保留已有记录，忘记会让这个话题从头开始，原始聊天和记忆库不受影响。</p>
        </details></div>
      <div class="cp-minds" ${believe ? "" : "data-idle"}>${group("有主意的", ["set"])}${group("还没定下来", ["shift", "watch"])}${group("已经淡化", ["fade"])}${group("还没聊到", ["none"])}</div></div>`;
  };
  page("opinions", id => { if (id && views.some(v => v.id === id)) unfold = id; return `<div class="cp-root">${opinionsView()}</div>`; }, main => {
    const root = $(".cp-root", main), show = () => paint(root, opinionsView());
    root.addEventListener("click", async e => {
      const g = e.target.closest("[data-gate]");
      if (g) { gate[g.dataset.gate] = !gate[g.dataset.gate]; return show(); }
      const b = e.target.closest("[data-topic],[data-cp]"); if (!b) return;
      if (b.dataset.topic) { unfold = unfold === b.dataset.topic ? "" : b.dataset.topic; return show(); }
      const v = views.find(x => x.id === unfold);
      if (b.dataset.cp === "believe") {
        if (!await ask(main, { title: believe ? "关掉她自己的看法？" : "让她有自己的看法？", body: `<p>${believe ? "关掉后不再记录，也不再引用。以前的记录还留着。" : "只看她自己发出去的话，同一天只算一次。"}</p>`, ok: believe ? "关掉" : "开启" })) return;
        believe = !believe;
      }
      if (b.dataset.cp === "off") {
        if (!await ask(main, { title: `${v.off ? "恢复" : "暂停"}对${v.name}的看法？`, body: `<p>${v.off ? "恢复后，聊到时可以再提起。" : "暂停期间不记录，也不引用。"}</p>`, ok: v.off ? "恢复" : "暂停" })) return;
        v.off = !v.off;
      }
      if (b.dataset.cp === "forget") {
        if (!await ask(main, { title: `忘记对${v.name}的看法？`, body: `<p>「${v.say}」和 ${v.ev.length} 次记录会清空，不能恢复。聊天记录和记忆不受影响。</p>`, ok: "忘记", danger: true })) return;
        Object.assign(v, { say: "", why: "", ev: [], off: false }); show(); toast(main, `已忘记对${v.name}的看法`);
        root.querySelector(`[data-topic="${v.id}"]`)?.focus({ preventScroll: true }); return;
      }
      show();
    });
  });
})();

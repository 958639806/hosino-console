// 性格、语音、表情、记忆、群
(() => {
  const { $, safe, icon, cat, subbar } = HS;
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clone = x => JSON.parse(JSON.stringify(x));
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const wide = () => matchMedia("(min-width: 900px)").matches;
  const dur = m => m >= 60 && m % 60 === 0 ? `${m / 60} 小时` : `${m} 分钟`;
  const hh = h => String(h).padStart(2, "0") + ":00";
  let GROUPS = [
    { id: "moyu", n: "摸鱼小分队", oid: "a7c3e91b04d84f2a91c6e8b0d5f3172a" },
    { id: "fe", n: "前端互助群", oid: "b8d4f02c15e9503b02d7f9c1e604283b" },
    { id: "game", n: "周末开黑", oid: "c9e5013d26fa614c13e80ad2f715394c" },
  ];
  const DMS = [
    { id: "owner", n: "主人私聊", oid: "d0f6124e370b725d24f91be308264a5d", dm: 1 },
    { id: "ache-dm", n: "阿澈私聊", oid: "e107235f481c836e350a2cf419375b6e", dm: 1 },
  ];
  const SESS = () => [...GROUPS, ...DMS];
  const sessOf = id => SESS().find(x => x.id === id);
  const OID = /^[0-9a-f]{32}$/i;
  const twice = async (t1, b1, t2, b2, ok, bad = 1) => await ask({ title: t1, body: b1, ok: "继续", bad }) && await ask({ title: t2, body: b2, ok, bad });
  const shortOid = id => String(id || "").slice(0, 4).toUpperCase() + "…" + String(id || "").slice(-4).toUpperCase();
  const bytes = n => n == null || Number.isNaN(n) ? "—" : n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB" : (n / 1048576).toFixed(1) + " MB";
  const QUIET_MSG = "现在是静默时段（21:55–22:10，新加坡时间），只能看，现在不能保存。";
  const sgHM = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const quietOn = () => { try { if (sessionStorage.getItem("hs-quiet") === "1") return true; } catch {} const t = sgHM(); return t >= "21:55" && t <= "22:10"; };
  const quietBar = () => quietOn() ? `<div class="ps-banner ps-quiet" role="status">${icon("sleep")}<span>${QUIET_MSG}</span></div>` : "";
  const stopQuiet = () => { if (!quietOn()) return false; toast(QUIET_MSG); return true; };
  const LOCK = { "fun.gag.requireApproval": "新梗审核入口还没上线，这一项暂时不能改" };
  const locked = p => LOCK[p] || "";
  const REQ_TOP = [["proactive.mode=heartbeat", "到点自己开口要先在网关里批准心跳"], ["gag.requireApproval", "新梗审核入口还没上线，相关开关先锁着"]];

  // ================= 公用：设置草稿、控件、弹窗 =================

  // 每个设置页一份草稿。键就是旧接口的字段路径，保存时按路径拆回去即可。
  const STORE = {};
  const store = (name, init, fields, label, done = "已保存") => { STORE[name] = { saved: clone(init), now: clone(init), fields, label, done }; };
  const edited = s => [...new Set(Object.keys({ ...s.saved, ...s.now }).filter(k => !same(s.saved[k], s.now[k])).map(s.label))];

  const F = {
    sw: (p, t, d, v) => ({ c: "sw", p, t, d, v }),
    pct: (p, t, d, v, x = 1, step = 1) => ({ c: "range", p, t, d, v, x, min: 0, max: 100, step, u: "%" }),
    range: (p, t, d, v, min, max, step, u = "") => ({ c: "range", p, t, d, v, x: 1, min, max, step, u }),
    num: (p, t, d, v, min, max, u, o = {}) => ({ c: "num", p, t, d, v, min, max, u, x: 1, step: 1, ...o }),
    seg: (p, t, d, v, o) => ({ c: "seg", p, t, d, v, o }),
    pick: (p, t, d, v, o) => ({ c: "pick", p, t, d, v, o }),
    hour: (p, t, d, v) => ({ c: "hour", p, t, d, v }),
    span: (p, q, t, d, v, w, hi = 23) => ({ c: "span", p, q, t, d, v, w, hi }),
    tags: (p, t, d, v, max, len) => ({ c: "tags", p, t, d, v, max, len }),
    text: (p, t, d, v, len = 20) => ({ c: "text", p, t, d, v, len }),
    area: (p, t, d, v, len) => ({ c: "area", p, t, d, v, len }),
    multi: (p, t, d, v, o) => ({ c: "multi", p, t, d, v, o }),
  };
  const collect = list => { const init = {}, reg = {}; for (const f of list) { reg[f.p] = f; if (f.v !== undefined) init[f.p] = f.v; if (f.q) { reg[f.q] = f; init[f.q] = f.w; } } return { init, reg }; };

  const fid = p => "ps-" + p.replace(/\W+/g, "-");
  const ui = (f, v) => v == null ? "" : +(v / f.x).toFixed(f.step < 1 ? Math.max(1, String(f.step).split(".")[1]?.length || 1) : 2);
  const show = (f, v) => ui(f, v) + (f.u === "%" ? "%" : f.u ? " " + f.u : "");
  const sw = (attr, on, label = "") => `<span class="ps-sw"><input type="checkbox" role="switch" ${attr}${on ? " checked" : ""}${label ? ` aria-label="${label}"` : ""}><i></i></span>`;
  const hours = (p, v, lo, hi, label) => `<select class="ps-in num" data-f="${p}" aria-label="${label}">${Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map(h => `<option value="${h}"${h === v ? " selected" : ""}>${hh(h)}</option>`).join("")}</select>`;

  const ctl = (S, f) => {
    const now = STORE[S].now, v = now[f.p], i = fid(f.p), why = locked(f.p), dis = why ? " disabled" : "";
    const txt = `<span class="grow"><b>${f.t}</b>${f.d ? `<small>${f.d}</small>` : ""}${why ? `<small class="ps-why">${safe(why)}</small>` : ""}</span>`;
    const top = (right = "") => `<label class="ps-top" for="${i}">${txt}${right}</label>`;
    const wrap = html => why ? html.replace('class="item', 'class="item ps-lock') : html;
    if (f.c === "sw") return wrap(`<label class="item">${txt}${sw(`data-f="${f.p}"${dis}`, v)}</label>`);
    if (f.c === "range") return wrap(`<div class="item ps-col">${top(`<output class="num" data-out="${f.p}">${show(f, v)}</output>`)}<input type="range" id="${i}" data-f="${f.p}" min="${f.min}" max="${f.max}" step="${f.step}" value="${ui(f, v)}"${dis}></div>`);
    if (f.c === "num") return wrap(`<label class="item">${txt}<span class="ps-num"><input class="ps-in" type="number" inputmode="${f.step < 1 ? "decimal" : "numeric"}" data-f="${f.p}" min="${f.min}" max="${f.max}" step="${f.step}" value="${ui(f, v)}"${f.blank ? ` placeholder="${f.blank()}"` : ""}${dis}><span>${f.u}</span></span></label>`);
    if (f.c === "seg") return wrap(`<div class="item ps-col"><div class="ps-top" id="${i}">${txt}</div><div class="ps-seg" role="radiogroup" aria-labelledby="${i}">${f.o.map(([k, t]) => `<label><input type="radio" name="${i}" value="${k}" data-f="${f.p}"${v === k ? " checked" : ""}${dis}><span>${t}</span></label>`).join("")}</div></div>`);
    if (f.c === "pick") { const o = f.o(); if (v && !o.some(([k]) => k === v)) o.push([v, v]); return wrap(`<div class="item ps-col">${top()}<select class="ps-in" id="${i}" data-f="${f.p}"${dis}>${o.map(([k, t]) => `<option value="${safe(k)}"${v === k ? " selected" : ""}>${safe(t)}</option>`).join("")}</select></div>`); }
    if (f.c === "hour") return wrap(`<div class="item">${txt}${hours(f.p, v, 0, 23, f.t).replace("<select", `<select${dis}`)}</div>`);
    if (f.c === "span") return wrap(`<div class="item ps-col"><div class="ps-top">${txt}</div><div class="ps-pair">${hours(f.p, v, 0, 23, f.t + "，开始").replace("<select", `<select${dis}`)}到${hours(f.q, now[f.q], f.hi === 24 ? 1 : 0, f.hi, f.t + "，结束").replace("<select", `<select${dis}`)}</div></div>`);
    if (f.c === "text") return wrap(`<div class="item ps-col">${top()}<input class="ps-in" id="${i}" data-f="${f.p}" maxlength="${f.len}" autocomplete="off" value="${safe(v ?? "")}"${dis}></div>`);
    if (f.c === "area") return wrap(`<div class="item ps-col">${top()}<textarea class="ps-in" id="${i}" data-f="${f.p}" maxlength="${f.len}"${dis}>${safe(v ?? "")}</textarea></div>`);
    if (f.c === "multi") return wrap(`<div class="item ps-col"><div class="ps-top">${txt}</div><div class="ps-chips">${f.o().map(k => `<label class="ps-chip"><input type="checkbox" data-multi="${f.p}" value="${safe(k)}"${v.includes(k) ? " checked" : ""}${dis}><span>${safe(k)}</span></label>`).join("")}</div></div>`);
    return wrap(`<div class="item ps-col" data-words="${f.p}">${top(`<span class="dim num">${v.length} / ${f.max}</span>`)}${v.length ? `<div class="ps-chips">${v.map((x, n) => `<span class="ps-word">${safe(x)}<button type="button" data-wdel="${n}" aria-label="删除「${safe(x)}」"${dis}>${icon("close")}</button></span>`).join("")}</div>` : ""}
      ${v.length < f.max && !why ? `<div class="ps-add"><input class="ps-in" id="${i}" maxlength="${f.len}" autocomplete="off" placeholder="加一个" enterkeyhint="done"><button type="button" class="btn" data-wadd>添加</button></div>` : ""}</div>`);
  };

  const sec = (t, body, more = "", attr = "") => `<section class="sec" ${attr}>${t ? `<header><h2>${t}</h2>${more}</header>` : ""}${body}</section>`;
  const block = (html, inset) => `<div class="block"${inset ? ` style="--inset:${inset}px"` : ""}>${html}</div>`;
  const chev = `<span class="dim">${icon("chev")}</span>`;
  const go = (to, t, d, right = "", lead = "") => `<a class="item" href="#/${to}">${lead}<span class="grow"><b>${t}</b>${d ? `<small>${d}</small>` : ""}</span>${right}${chev}</a>`;
  const opened = new Set();
  const fold = (k, t, d, inner, cls = "") => `<details class="ps-fold ${cls}" data-k="${k}"${opened.has(k) ? " open" : ""}><summary class="item"><span class="grow"><b>${t}</b>${d ? `<small class="cut">${d}</small>` : ""}</span>${chev}</summary>${inner}</details>`;
  const ctls = (S, list) => list.map(f => ctl(S, f)).join("");
  const page = (S, html) => `<div class="ps-page">${quietBar()}${html}${S ? `<div class="ps-save" data-store="${S}" hidden><p class="grow" role="status"><b></b><small class="cut"></small></p><button type="button" class="btn" data-undo>撤销</button><button type="button" class="btn pri" data-save>保存</button></div>` : ""}</div>`;
  const deep = html => `<div class="ps-l2">${html}</div>`;
  const gone = back => subbar("找不到了", back) + `<p class="ps-say">这一项已经不在，可能刚被删掉。</p>`;

  const syncSave = () => {
    const el = $(".ps-save"); if (!el) return;
    const names = edited(STORE[el.dataset.store]);
    el.hidden = !names.length; $("b", el).textContent = "还要保存"; $("small", el).textContent = `改了 ${names.length} 项：${names.join("、")}`;
  };

  const tip = document.createElement("div"); tip.className = "ps-toast"; tip.hidden = true; tip.setAttribute("role", "status"); document.body.append(tip);
  let tipT;
  const toast = (msg, undo) => {
    tip.innerHTML = `<span>${safe(msg)}</span>${undo ? '<button type="button">撤销</button>' : ""}`; tip.hidden = false;
    if (undo) $("button", tip).onclick = () => { tip.hidden = true; undo(); };
    clearTimeout(tipT); tipT = setTimeout(() => { tip.hidden = true; }, undo ? 6000 : 2600);
  };

  // 弹窗：手机贴底，桌面居中。read 返回 undefined 时不关闭（用来拦住没填好的表单）
  const ask = ({ title, body = "", ok = "确定", no = "取消", bad, read = () => true, wire }) => new Promise(res => {
    const d = document.createElement("dialog"); let out = null;
    d.className = "ps-dlg"; d.setAttribute("aria-labelledby", "ps-dlg-t");
    d.innerHTML = `<div class="ps-in-dlg"><h2 id="ps-dlg-t">${title}</h2>${body}<div class="ps-acts"><button type="button" class="btn" data-no>${no}</button>${ok ? `<button type="button" class="btn ${bad ? "ps-bad" : "pri"}" data-yes>${ok}</button>` : ""}</div></div>`;
    const end = v => { out = v; d.close(); };
    d.addEventListener("click", e => {
      if (e.target === d || e.target.closest("[data-no]")) return end(null);
      if (e.target.closest("[data-yes]")) { const v = read(d); if (v !== undefined) end(v); }
    });
    d.addEventListener("close", () => { d.remove(); res(out); });
    document.body.append(d); wire?.(d, end); d.showModal();
  });

  const refresh = () => { const y = scrollY, f = document.activeElement?.dataset?.f; HS.redraw(); scrollTo(0, y); if (f) $(`.main [data-f="${f}"]`)?.focus({ preventScroll: true }); };

  const bind = (main, S, acts = {}, after = () => {}) => {
    const s = STORE[S];
    const set = (p, v) => { if (locked(p)) return toast(locked(p)); s.now[p] = v; syncSave(); after(p); };
    const word = (box, list) => { const p = box.dataset.words; s.now[p] = list; box.outerHTML = ctl(S, s.fields[p]); syncSave(); after(p); $(`[data-words="${p}"] input`, main)?.focus({ preventScroll: true }); };
    const addWord = box => { const x = $("input", box).value.trim(), list = s.now[box.dataset.words]; if (!x) return; if (list.includes(x)) return toast("已经有这个词了"); word(box, [...list, x]); };
    main.addEventListener("toggle", e => { const k = e.target.dataset?.k; if (k) e.target.open ? opened.add(k) : opened.delete(k); }, true);
    main.addEventListener("input", e => {
      const t = e.target, p = t.dataset.f, f = s?.fields[p];
      if (p && locked(p)) return;
      if (t.dataset.chg === "dprompt" || t.dataset.chg === "line") acts[t.dataset.chg]?.(t.dataset.id, t);
      if (f?.c === "range") { const v = +(t.value * f.x).toFixed(4); $(`[data-out="${p}"]`, main).textContent = show(f, v); set(p, v); }
      else if (f?.c === "area") set(p, t.value);
    });
    main.addEventListener("change", e => {
      const t = e.target, p = t.dataset.f, f = s?.fields[p];
      if (t.dataset.multi) { const q = t.dataset.multi; if (locked(q)) { t.checked = s.now[q].includes(t.value); return toast(locked(q)); } const list = s.now[q].filter(x => x !== t.value); return set(q, t.checked ? [...list, t.value] : list); }
      if (t.dataset.chg) return acts[t.dataset.chg]?.(t.dataset.id, t);
      if (!p || f?.c === "range" || f?.c === "area") return;
      if (locked(p)) { refresh(); return toast(locked(p)); }
      if (t.type === "checkbox") return set(p, t.checked);
      if (t.type === "radio") return set(p, t.value);
      if (f.c === "num") {
        if (t.value === "" && f.blank) return set(p, null);
        const n = t.value === "" ? NaN : +t.value, ok = Number.isNaN(n) ? ui(f, s.now[p]) : Math.min(f.max, Math.max(f.min, f.step < 1 ? n : Math.round(n)));
        if (ok !== n) toast(`这里可以填 ${f.min} 到 ${f.max}${f.u ? " " + f.u : ""}`);
        t.value = ok; return set(p, Math.round(ok * f.x * 1e4) / 1e4);
      }
      if (f.c === "hour" || f.c === "span") {
        const n = +t.value;
        if (p === "humanlike.c2cProactive.quietHoursStart" || p === "humanlike.c2cProactive.quietHoursEnd") {
          const other = p.endsWith("Start") ? s.now["humanlike.c2cProactive.quietHoursEnd"] : s.now["humanlike.c2cProactive.quietHoursStart"];
          if (n === other) { toast("免打扰的开始和结束不能相同"); t.value = s.now[p]; return; }
        }
        return set(p, n);
      }
      if (f.c === "text" && !t.value.trim()) { toast("这里不能留空"); t.value = s.now[p]; return; }
      set(p, t.value.trim());
    });
    main.addEventListener("keydown", e => {
      if (e.key !== "Enter" || e.isComposing) return;
      const box = e.target.closest("[data-words]"); if (box && e.target.matches("input")) { e.preventDefault(); addWord(box); }
      if (e.target.dataset.enter) { e.preventDefault(); acts[e.target.dataset.enter]?.("", e.target); }
    });
    main.addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return;
      const box = b.closest("[data-words]");
      if (b.dataset.wdel) return word(box, s.now[box.dataset.words].filter((_, i) => i !== +b.dataset.wdel));
      if (b.hasAttribute("data-wadd")) return addWord(box);
      if (b.hasAttribute("data-undo")) { s.now = clone(s.saved); refresh(); return toast("已撤销"); }
      if (b.hasAttribute("data-save")) {
        if (["persona", "files", "voice", "stickers", "digest"].includes(S) && stopQuiet()) return;
        if (S === "persona" && STORE.persona.remote) { toast("别处已修改。点「现在」旁的刷新核对，当前改动会保留。"); return; }
        if (s.check && !await s.check()) return; s.saved = clone(s.now); syncSave(); return toast(s.done);
      }
      if (b.dataset.act) acts[b.dataset.act]?.(b.dataset.id, b);
    });
    syncSave();
  };

  // 左列表右详情。手机上从详情返回时回到原来的位置
  const keep = {}; let from = "";
  const split = (list, detail, open, attr = "") => `<div class="ps-split" ${open ? "data-open" : ""} ${attr}><div class="ps-list">${list}</div><div class="ps-detail">${detail}</div></div>`;
  const mountList = (main, name, id) => {
    const el = $(".ps-list", main), y = keep[name] || 0; el.dataset.name = name;
    if (wide()) { el.scrollTop = y; const c = $("[data-cur], [aria-current]", el)?.getBoundingClientRect(), b = el.getBoundingClientRect(); if (c && (c.top < b.top + 60 || c.bottom > b.bottom)) el.scrollTop += c.top - b.top - b.height / 3; } else if (!id && from.includes(`#/${name}/`)) requestAnimationFrame(() => scrollTo(0, y));
    spy();
  };
  const spy = () => {
    const nav = $(".ps-jump"); if (!nav) return;
    const all = $$(".ps-list [data-sec]"), box = wide() ? $(".ps-list") : document.documentElement; let cur = "";
    for (const s of all) if (s.getBoundingClientRect().top < 130) cur = s.dataset.sec;
    if (box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 2) cur = all.at(-1).dataset.sec;
    $$("button", nav).forEach(b => b.toggleAttribute("data-cur", b.dataset.id === cur));
  };
  addEventListener("scroll", () => { const el = $(".ps-list"); if (!el?.offsetParent) return; keep[el.dataset.name] = wide() ? el.scrollTop : scrollY; spy(); }, { passive: true, capture: true });
  let cameFromPeople = false;
  const hashOf = u => { try { return new URL(u, location.href).hash; } catch { return ""; } };
  const isPeopleHash = h => h === "#/persona/people" || String(h || "").startsWith("#/persona/people?");
  const rememberPrev = h => { try { sessionStorage.setItem("hs-ps-prev", h || ""); } catch {} };
  const readPrev = () => { try { return sessionStorage.getItem("hs-ps-prev") || ""; } catch { return ""; } };
  addEventListener("click", e => {
    const a = e.target.closest?.("a[href^='#/']"); if (!a) return;
    rememberPrev(location.hash);
    if ((a.getAttribute("href") || "").startsWith("#/persona/p-")) cameFromPeople = isPeopleHash(location.hash);
  }, true);
  addEventListener("hashchange", e => {
    from = e.oldURL;
    const old = hashOf(e.oldURL), now = location.hash;
    rememberPrev(old);
    if (isPeopleHash(old) && now.startsWith("#/persona/p-")) cameFromPeople = true;
    else if (!now.startsWith("#/persona/p-")) cameFromPeople = false;
    try { $$(".ps-dlg").forEach(d => d.close()); stopPlay(); } catch {}
  }, true);

  const md = t => {
    let out = "", ul = false;
    for (const l of safe(t).split("\n")) {
      const li = /^\s*[-*] (.*)/.exec(l), h = /^#{1,4} (.*)/.exec(l);
      if (ul && !li) { out += "</ul>"; ul = false; }
      if (li) { if (!ul) { out += "<ul>"; ul = true; } out += `<li>${li[1]}</li>`; }
      else if (h) out += `<h3>${h[1]}</h3>`; else if (l.trim()) out += `<p>${l}</p>`;
    }
    return out + (ul ? "</ul>" : "");
  };

  // ================= 性格 =================

  const SECTIONS = [["she", "她是谁", "她是谁"], ["pace", "聊天节奏", "节奏"], ["recall", "记得你", "记得你"], ["feel", "情绪和分寸", "情绪"], ["play", "小心眼和玩闹", "玩闹"], ["start", "主动开口", "主动"]];
  const V = p => STORE.persona.now[p];
  const often = (k, p, cd, d) => [F.pct(`lab.features.${k}.probability`, "触发概率", d, p), F.num(`lab.features.${k}.cooldownMin`, "两次至少隔", "做过一次后，隔这么久才会再来", cd, 0, 1440, "分钟")];

  // 她的每一种表现。归并只在界面上做：
  //   on   行右侧开关对应的旧字段；有好几个时，关是一起关，开是恢复关之前的组合
  //   src  这一项来自旧接口的哪几段
  //   f    详情里的参数，路径就是旧字段：humanlike.*、fun.*、lab.*
  //   hit  近 7 天次数和最近一次
  const ITEMS = [
    { k: "master", n: "总开关", src: ["humanlike.enabled", "lab.enabled", "fun.enabled"], on: { "humanlike.enabled": true, "lab.enabled": true, "fun.enabled": true },
      d: () => { const bits = [["human", "拟人化"], ["lab", "实验室"], ["funon", "小脾气"]].filter(([k]) => isOn(k)).map(([, n]) => n); return bits.length ? `开着${bits.join("、")}。关掉会一起关` : "关着。拟人化、实验室、小脾气都关了，下面的设置先存着，不会生效"; } },
    { k: "human", n: "拟人化", src: ["humanlike.enabled"], on: { "humanlike.enabled": true }, d: () => "说话方式、分寸和主动开口" },
    { k: "lab", n: "实验室", src: ["lab.enabled"], on: { "lab.enabled": true }, d: () => "聊天节奏、记性和相处方式" },
    { k: "funon", n: "小脾气", src: ["fun.enabled"], on: { "fun.enabled": true }, d: () => "记仇、群梗和吃醋" },
    { k: "private", n: "主人私聊", src: ["humanlike.c2c", "lab.private"], on: { "humanlike.c2c.enabled": true, "lab.private": true }, d: () => "只影响你和她单独聊天", say: "只影响你和她单独聊天。关掉后，私聊里她按平时回答。", f: [] },
    { k: "grudgeNew", n: "新群默认记仇", src: ["fun.grudge.defaultEnabled"], on: { "fun.grudge.defaultEnabled": true }, d: () => isOn("grudgeNew") ? "开着，新加的群会默认记仇" : "关着，新群要你来这里打开记仇" },
    { k: "gagNew", n: "新群默认玩梗", src: ["fun.gag.defaultEnabled"], on: { "fun.gag.defaultEnabled": true }, d: () => isOn("gagNew") ? "开着，新加的群会默认玩梗" : "关着，新群要你来这里打开玩梗" },
    { k: "jellyNew", n: "新群默认吃醋", src: ["fun.jealousy.defaultEnabled"], on: { "fun.jealousy.defaultEnabled": true }, d: () => isOn("jellyNew") ? "开着，新加的群会默认吃醋" : "关着，新群要你来这里打开吃醋" },
    { k: "tech", n: "技术模式", src: ["humanlike.techMode", "humanlike.c2c.respectTechMode"], on: { "humanlike.techMode.enabled": true }, hit: [9, "昨天 20:14"],
      d: () => "聊代码和报错时，下面这些自动停", say: "聊代码、日志、报错时，她收起性格，老老实实回答问题。",
      f: [{ f: [F.num("humanlike.techMode.stickyMin", "聊完后再保持", "最后一条技术消息过去这么久，才变回平时的她", 30, 0, 240, "分钟"), F.sw("humanlike.techMode.allowPersonaLine", "首尾可以带一句自己的话", "正文照样认真，只在开头或结尾像她", true), F.sw("humanlike.c2c.respectTechMode", "私聊里也停", "关掉的话，私聊聊技术时她还是平时的样子", true)] },
        { h: "怎么进入", f: [F.tags("humanlike.techMode.keywords", "听到这些词就进入", "消息里出现任意一个就算", ["报错", "日志", "代码", "nginx", "部署"], 50, 40), F.text("humanlike.techMode.ownerPhraseOn", "你说这句，马上进入", "只认你说的", "认真点"), F.text("humanlike.techMode.ownerPhraseOff", "你说这句，马上退出", "只认你说的", "下班啦")] }] },

    // 她是谁
    { k: "files", g: "she", n: "人设文件", src: ["agentFiles"], d: () => "身份、口吻和备忘，写在 7 个文件里" },
    { k: "quirk", g: "she", n: "口癖", src: ["humanlike.quirk"], on: { "humanlike.quirk.enabled": true }, hit: [31, "00:41"],
      d: () => `每次回复有 ${Math.round(V("humanlike.quirk.probability") * 100)}% 带口头禅`, say: "偶尔带点口头禅和小瑕疵，说话没那么工整。",
      f: [{ f: [F.pct("humanlike.quirk.probability", "多常出现", "每次回复带口癖的机会", .1, .01, .1), F.tags("humanlike.quirk.phrases", "口头禅", "她从这里面挑", ["唔……", "诶嘿", "好麻烦哦"], 10, 20), F.sw("humanlike.quirk.selfCorrect", "说错了会改", "补一条带 * 的更正", true), F.sw("humanlike.quirk.trailOff", "话说一半", "偶尔用省略号收尾，不把话说完", false)] }],
      end: () => { const list = V("humanlike.quirk.phrases"), sug = QUIRK_SUG.filter(x => !list.some(y => y.replace(/\s+/g, "").toLowerCase() === x.replace(/\s+/g, "").toLowerCase())); return sug.length && list.length < 10 ? sec("建议加上", block(`<div class="item ps-col"><div class="ps-chips">${sug.map(x => `<button type="button" class="btn" data-act="qsug" data-id="${safe(x)}">加上「${safe(x)}」</button>`).join("")}</div></div>`)) : ""; } },
    { k: "opinion", g: "she", n: "有主见", src: ["humanlike.opinion"], on: { "humanlike.opinion.enabled": true }, hit: [12, "昨天 22:10"],
      d: () => `不什么都附和，现在是「${V("humanlike.opinion.strength") === "firm" ? "坚定" : "温和"}」`, say: "有自己的看法，不会别人说什么都点头。",
      f: [{ f: [F.seg("humanlike.opinion.strength", "坚持程度", "被反驳时，她有多不肯松口", "gentle", [["gentle", "温和"], ["firm", "坚定"]]), F.sw("humanlike.opinion.yieldWhenCares", "对方真在意就让步", "看出对方当真了，就不再争", true), F.sw("humanlike.opinion.techDisagree", "技术方案有问题就直说", "不会为了客气放过明显的坑", true)] }],
      end: () => sec("", block(go("opinions", "独立观点", "她已经想清楚的几个话题"))) },
    { k: "unsure", g: "she", n: "拿不准就直说", src: ["humanlike.dontKnow"], on: { "humanlike.dontKnow.enabled": true }, hit: [7, "昨天 19:32"],
      d: () => `每条回复最多说 ${V("humanlike.dontKnow.maxHedgePerReply")} 次「不确定」`, say: "不知道就说不知道，不硬编一个答案。",
      f: [{ f: [F.num("humanlike.dontKnow.maxHedgePerReply", "每条最多说几次", "太多「可能」「大概」会显得没底气", 1, 1, 3, "次"), F.sw("humanlike.dontKnow.inTechMode", "聊技术时也这样", "技术模式里同样承认拿不准", true)] }] },
    { k: "style", g: "she", n: "少点客服腔", src: ["lab.style"], on: { "lab.features.style.enabled": true }, hit: [58, "00:41"],
      d: () => `${V("lab.features.style.probability")}% 的闲聊说短句，不追着反问`, say: "闲聊说人话，不分点、不客套。真要步骤时照样讲清楚。",
      demo: [["o", "终于赶上最后一班车了！"], ["s", "好险！差点就得跟站台过夜了。"]], f: [{ f: often("style", 100, 0, "闲聊时按这个比例收着说") }] },

    // 聊天节奏
    { k: "wait", g: "pace", n: "等你说完再回", src: ["humanlike.c2cMerge", "lab.interrupt"], on: { "humanlike.c2cMerge.enabled": true, "lab.features.interrupt.enabled": true }, hit: [14, "昨天 22:46"],
      d: () => `你连着发时，先等 ${V("humanlike.c2cMerge.minMs") / 1000} 到 ${V("humanlike.c2cMerge.maxMs") / 1000} 秒`, say: "先听完再开口，不抢在半句话上回。",
      demo: [["o", "晚上喝奶茶吧。"], ["o", "说错了，是柠檬茶。"], ["s", "那我投少冰柠檬茶一票。"]],
      f: [{ h: "你在私聊里连着发", f: [F.sw("humanlike.c2cMerge.enabled", "等齐了一起回", "几条消息合成一次回复"), F.num("humanlike.c2cMerge.minMs", "最短等", "哪怕只有一条，也先等这么久", 1500, .3, 10, "秒", { x: 1000, step: .1 }), F.num("humanlike.c2cMerge.maxMs", "最长等", "你停手这么久，她就开始回", 4000, .5, 15, "秒", { x: 1000, step: .1 }), F.num("humanlike.c2cMerge.totalMs", "加起来最多等", "你一直发，她也不会等过这个时间", 8000, 1, 30, "秒", { x: 1000, step: .1 })] },
        { h: "有人马上改口", f: [F.sw("lab.features.interrupt.enabled", "按改过的意思回", "群里和私聊都算，已经发出去的不撤回"), F.num("lab.interruptMs", "等补充消息", "回之前先看看对方会不会改口", 650, .2, 2.5, "秒", { x: 1000, step: .05 }), ...often("interrupt", 100, 0, "遇到改口时，按新意思接的机会")] }] },
    { k: "quiet", g: "pace", n: "少插话", src: ["lab.selective"], on: { "lab.features.selective.enabled": true }, hit: [26, "昨天 23:20"],
      d: () => `群友自己聊得欢时，${V("lab.features.selective.probability")}% 不接`, say: "群友聊得正欢，她先听着。点名、提问和正事照样马上回。",
      demo: [["o", "小满，楼下见！"], ["-", "他们在约时间，星野没有插话"]], f: [{ f: often("selective", 70, 0, "听到路过的闲聊，选择不接的机会") }] },
    { k: "closing", g: "pace", n: "自然收尾", src: ["humanlike.c2cClosing", "lab.closing"], on: { "humanlike.c2cClosing.enabled": true, "lab.features.closing.enabled": true }, hit: [11, "00:58"],
      d: () => `道别后 ${V("lab.closingMinutes")} 分钟内，不再接「好」「嗯」`, say: "话说完了就停在这里，不把晚安说两遍。",
      demo: [["o", "先去休息啦。"], ["s", "嗯，晚安。"], ["o", "好。"], ["-", "这段对话到这里就好"]],
      f: [{ h: "和你的私聊", f: [F.sw("humanlike.c2cClosing.enabled", "不重复结束语", "同一句晚安不说第二遍"), F.num("humanlike.c2cClosing.windowMin", "多久算同一轮", "超过这个时间再道别，就重新算", 30, 5, 180, "分钟"), F.sw("humanlike.c2cClosing.hint", "提醒她该收尾了", "回复前先告诉她，对方准备走了", true)] },
        { h: "选中的群和私聊", f: [F.sw("lab.features.closing.enabled", "道别后的短应声不接", "「好」「嗯」过去就算了，新问题照常回"), F.num("lab.closingMinutes", "道别后多久内算收尾", "过了这个时间，短应声也会正常回", 15, 1, 120, "分钟"), ...often("closing", 100, 0, "碰到收尾时，真的停下来的机会")] }] },
    { k: "typing", g: "pace", n: "显示正在输入", src: ["humanlike.c2cTyping"], on: { "humanlike.c2cTyping.enabled": true },
      d: () => "你一发私聊，QQ 上就显示她在输入", say: "你一发私聊，就显示「对方正在输入」，等你连发的时候也一直显示。", tail: "关掉后，她真正开始回复时还是会显示，那是 QQ 插件自带的。", f: [] },
    { k: "carry", g: "pace", n: "私聊接得上群里的话", src: ["humanlike.c2cContinuity"], on: { "humanlike.c2cContinuity.enabled": false },
      d: () => `往回看 ${dur(V("humanlike.c2cContinuity.lookbackMin"))}，最多带 ${V("humanlike.c2cContinuity.maxLines")} 句`, say: "你刚在群里说过的话，转到私聊她也记得。",
      f: [{ f: [F.num("humanlike.c2cContinuity.lookbackMin", "往回看多久", "更早的群消息就不带了", 30, 5, 180, "分钟"), F.num("humanlike.c2cContinuity.maxLines", "最多带几句", "带得越多越连贯，也越费额度", 3, 1, 8, "句")] }] },

    // 记得你
    { k: "recall", g: "recall", n: "突然想起来", src: ["lab.recall"], on: { "lab.features.recall.enabled": true }, hit: [8, "00:39"],
      d: () => `聊到老话题时，${V("lab.features.recall.probability")}% 会接上一句`, say: "聊到一起说过的话题，自然地接上。没把握时不替别人编经历。",
      demo: [["o", "周末又想去露营了。"], ["s", "上次也聊到露营了。这回想往哪儿跑？"]], f: [{ f: often("recall", 35, 120, "碰到老话题时，提起上次的机会") }] },
    { k: "followup", g: "recall", n: "追问近况", src: ["humanlike.followup", "humanlike.c2cFollowup", "lab.story", "humanlike.followups"], on: { "humanlike.followup.enabled": true, "humanlike.c2cFollowup.enabled": false, "lab.features.story.enabled": true }, hit: [4, "昨天 18:05"],
      d: () => `每人每天最多问 ${V("humanlike.followup.perPersonDailyCap")} 次，${FOLLOW.filter(x => !x.asked).length} 件等着问`, say: "记得别人说过的面试、比赛、搬家，过几天问问后来怎么样了。",
      top: () => sec("待追问", block(FOLLOW.map(x => `<div class="item"><span class="grow"><b>${x.t}</b><small>${x.who}，${x.asked ? `${x.asked}问过了` : `${x.due}可以问`}</small></span>${x.asked ? '<span class="tag">已问</span>' : ""}</div>`).join(""))),
      f: [{ h: "主动问", f: [F.sw("humanlike.followup.enabled", "在群里问", "事情到期后，找机会问一句"), F.sw("humanlike.c2cFollowup.enabled", "私聊里也问你", "群里可能不知道私聊问过，偶尔会再问一次"), F.num("humanlike.followup.perPersonDailyCap", "每人每天最多", "再多的事也留到明天", 1, 0, 5, "次"), F.num("humanlike.followup.minWaitHours", "到期后至少等", "别人刚考完就问，会有点急", 12, 0, 168, "小时"), F.num("humanlike.followup.maxAgeDays", "过了多久就算了", "太久以前的事不再提", 14, 1, 90, "天"), F.sw("humanlike.followup.onceOnly", "每件事只问一次", "没回答也不再追", true)] },
        { h: "等你自己说", f: [F.sw("lab.features.story.enabled", "听到进展就接上", "对方自己说了结果她才接，不会催"), ...often("story", 95, 0, "听到结果时，接上之前那件事的机会")] }],
      demo: [["o", "上次说的比赛，我拿了第一名！"], ["s", "真拿第一啦！这回得给你鼓个掌。"]] },
    { k: "remember", g: "recall", n: "称呼和口味", src: ["lab.nickname", "lab.preference"], on: { "lab.features.nickname.enabled": true, "lab.features.preference.enabled": true }, hit: [3, "12月22日"],
      d: () => "只记本人说过的，保留 30 天", say: "本人说想怎么被叫、爱喝什么，她才记。说「别再这么叫我」或「忘记我的口味」就清掉。",
      demo: [["o", "以后叫我小雨。"], ["s", "好呀，小雨。"]],
      f: [{ h: "称呼", f: [F.sw("lab.features.nickname.enabled", "记住专属称呼", "关掉后用群名片称呼"), ...often("nickname", 100, 20, "开口时用上专属称呼的机会")] }, { h: "口味", f: [F.sw("lab.features.preference.enabled", "记住奶茶和咖啡口味", "聊到饮料时会想起来"), ...often("preference", 80, 15, "聊到饮料时，提起口味的机会")] }] },
    { k: "reunion", g: "recall", n: "久别重逢", src: ["lab.reunion"], on: { "lab.features.reunion.enabled": true }, hit: [1, "12月20日"],
      d: () => `隔 7 到 30 天回来，${V("lab.features.reunion.probability")}% 打声招呼`, say: "以前常聊的人隔一阵子回来，顺口打个招呼，不追问去哪了。",
      demo: [["o", "冒个泡，大家晚上好。"], ["s", "哟，好久不见！给你留个位。"]], f: [{ f: often("reunion", 85, 1440, "熟人回来时，打招呼的机会") }] },

    // 情绪和分寸
    { k: "mood", g: "feel", n: "察觉情绪", src: ["humanlike.mood"], on: { "humanlike.mood.enabled": true }, hit: [2, "12月21日"],
      d: () => `群友不对劲时，每人每天关心 ${V("humanlike.mood.perPersonDailyCap")} 次`, say: "群友的语气和平时不一样时，她会关心一句。",
      f: [{ f: [F.num("humanlike.mood.perPersonDailyCap", "每人每天最多", "关心太多次会像盘问", 1, 0, 3, "次"), F.pct("humanlike.mood.deviation", "多反常才算", "越低越敏感，越高越要明显才开口", .35, .01, .1), F.num("humanlike.mood.minBaselineMsgs", "先攒够多少条消息", "不够熟的人，看不出平时什么样", 50, 5, 500, "条")] }] },
    { k: "afterglow", g: "feel", n: "她自己的情绪余波", src: ["lab.emotion"], on: { "lab.features.emotion.enabled": true }, hit: [9, "昨天 21:30"],
      d: () => `被逗或被夸后，情绪留 ${dur(V("lab.emotionMinutes"))}`, say: "被逗了会嘴硬一会儿，被夸了会开心一阵。来正事就先办正事。",
      demo: [["o", "好啦好啦，刚才逗你的。"], ["s", "哼，我都听出来了。分我块饼干就好。"]], f: [{ f: [F.num("lab.emotionMinutes", "情绪留多久", "过了这个时间就恢复平常", 30, 5, 1440, "分钟"), ...often("emotion", 70, 5, "上一轮有情绪时，带到下一句的机会")] }] },
    { k: "listen", g: "feel", n: "先听你说", src: ["lab.listen"], on: { "lab.features.listen.enabled": true }, hit: [2, "昨天 00:12"],
      d: () => "说了只想吐槽，15 分钟内不给建议", say: "有人说只想吐槽，她先听着。后来主动求助，照常帮忙。",
      demo: [["o", "今天真累，我只想吐槽。"], ["s", "嗯，我听着。你慢慢说。"]], f: [{ f: often("listen", 100, 0, "听到只想吐槽时，收起建议的机会") }] },
    { k: "brake", g: "feel", n: "玩笑刹车", src: ["lab.boundary"], on: { "lab.features.boundary.enabled": true }, hit: [1, "昨天 21:07"],
      d: () => "说了「别损我」，她就收住玩笑", say: "有人说「别损我」「别玩梗」，她马上收住。等本人说「可以开玩笑了」再恢复。",
      demo: [["o", "今天别损我了。"], ["s", "好，今天认真听你说。"]], f: [{ f: often("boundary", 100, 0, "调低的话，她可能没收住") }] },
    { k: "protect", g: "feel", n: "护短", src: ["humanlike.protect"], on: { "humanlike.protect.enabled": false },
      d: () => `${V("humanlike.protect.roastMinPeople")} 个人以上损同一个人时，帮他说话`, say: "有人被一群人损过头时，她站出来说句话。",
      f: [{ f: [F.num("humanlike.protect.roastMinPeople", "至少几个人在损", "一对一斗嘴她不管", 3, 1, 10, "人"), F.num("humanlike.protect.roastMinHits", "至少损了几句", "没到这个数，算正常玩笑", 5, 1, 20, "条"), F.num("humanlike.protect.roastWindowMin", "在多久之内", "只数这段时间里的话", 10, 1, 60, "分钟"), F.pct("humanlike.protect.probability", "出手的机会", "条件都够了，也不一定每次都管", .6, .01, .1), F.sw("humanlike.protect.mediateRealFights", "真吵起来就劝和", "不站队，只劝两边冷静", true)] },
        { more: "上限和判断用词", s: "每天几次、哪些算损人", f: [F.num("humanlike.protect.perGroupDailyCap", "每群每天最多", "再多就显得多管闲事", 2, 0, 10, "次"), F.num("humanlike.protect.perTargetDailyCap", "同一个人每天最多", "不会总护着同一个人", 1, 0, 5, "次"), F.tags("humanlike.protect.roastKeywords", "算损人的词", "出现这些就计一句", ["菜", "笨", "拉胯"], 50, 20), F.tags("humanlike.protect.fightKeywords", "算真吵架的词", "出现这些就改成劝和", ["滚", "闭嘴"], 50, 20)] }] },
    { k: "robot", g: "feel", n: "被叫人机会破防", src: ["humanlike.robotBit"], on: { "humanlike.robotBit.enabled": true }, hit: [5, "昨天 20:51"],
      d: () => `每群每天最多破防 ${V("humanlike.robotBit.perGroupDailyCap")} 次`, say: "被开玩笑叫「人机」时，她会小小破防一下。", tail: "有人认真问是不是真人，她一律如实回答，不受这个开关影响。",
      f: [{ f: [F.num("humanlike.robotBit.perGroupDailyCap", "每群每天最多", "超过后就当没听见", 3, 0, 20, "次"), F.num("humanlike.robotBit.segmentGapMin", "隔多久算新的一段", "同一段聊天里只破防一次", 60, 5, 720, "分钟"), F.tags("humanlike.robotBit.keywords", "听到这些会破防", "", ["人机", "机器人", "AI 味"], 30, 20), F.tags("humanlike.robotBit.sincereKeywords", "这些算认真问", "听到就如实回答", ["你是真人吗", "是不是 AI"], 30, 30)] }] },
    { k: "sensitive", g: "feel", n: "敏感话题", src: ["humanlike.sensitive"], d: () => `追问和关心：${{ never: "从不提", dmOnly: "只在私聊里提", always: "都可以提" }[V("humanlike.sensitive.mode")]}`, say: "生病、分手、欠钱这类事，她要不要主动追问或关心。",
      f: [{ f: [F.seg("humanlike.sensitive.mode", "什么时候可以提", "对方自己说起时，她照常回应", "dmOnly", [["never", "从不"], ["dmOnly", "只在私聊"], ["always", "都可以"]]), F.tags("humanlike.sensitive.topics", "哪些算敏感", "", ["生病", "分手", "家里的事", "钱"], 50, 20)] }] },

    // 小心眼和玩闹
    { k: "grudge", g: "play", n: "记仇", src: ["fun.grudge", "fun.grudges"], on: { "fun.grudge.enabled": true }, hit: [2, "12月21日"],
      d: () => { const n = GRUDGE.reduce((a, p) => a + p.e.length, 0); return `本子上 ${GRUDGE.length} 个人 ${n} 条，${Math.round(V("fun.grudge.recallProbability") * 100)}% 翻旧账`; }, say: "把群友放过的话记下来，偶尔翻出来说。",
      top: () => sec("记仇本", GRUDGE.map(p => { const out = V(`fun.optOut.${p.id}.all`) || V(`fun.optOut.${p.id}.grudge`); return block(`<div class="item"><span class="av dm">${p.n[0]}</span><span class="grow"><b>${p.n}</b><small>${p.last}</small></span>${out ? '<span class="tag">已退出</span>' : ""}<button type="button" class="btn ps-bad" data-act="tear" data-id="${p.id}">撕掉整本</button></div>${p.e.map(e => `<div class="item"><span class="grow"><span class="ps-text">「${e.q}」</span><small>${e.g}，${e.at}${e.c > 1 ? `，说过 ${e.c} 次` : ""}</small></span><button type="button" class="ib" data-act="grudge" data-id="${p.id}/${e.id}" aria-label="删除「${e.q}」">${icon("trash")}</button></div>`).join("")}`); }).join('<div class="ps-note"></div>') || block('<p class="ps-empty">本子还是空的</p>')),
      f: [{ h: "怎么记", f: [F.pct("fun.grudge.recallProbability", "翻旧账的机会", "对方说话时，提起旧账的机会", .08, .01), F.num("fun.grudge.recallCooldownDays", "同一个人至少隔", "刚翻过的人，先放他几天", 7, 1, 365, "天"), F.num("fun.grudge.maxEntriesPerPerson", "每人最多记", "满了就丢掉最早的", 20, 1, 200, "条"), F.num("fun.grudge.maxQuoteChars", "每条最长", "太长的话只留前面", 60, 10, 200, "字")] },
        { more: "口令", s: "群友自己就能退出或清空", f: [F.text("fun.grudge.optOutPhrase", "不想被记，说这句", "说了以后不再记他", "别记我仇"), F.text("fun.grudge.clearPhrase", "想清空，说这句", "撕掉说话人自己的那本", "撕本本")] }] },
    { k: "gag", g: "play", n: "群梗", src: ["fun.gag", "fun.gags"], on: { "fun.gag.enabled": true }, hit: [3, "昨天 21:44"],
      d: () => `收了 ${GAGS.length} 个，同一个梗隔 ${V("fun.gag.cooldownDays")} 天再用`, say: "群里刷屏的梗，过几天她再丢回来。",
      top: () => sec("已收录的梗", block(GAGS.map(x => `<div class="item"><span class="grow"><b>${x.q}</b><small>${x.g}${x.ctx ? `，${x.ctx}` : ""}${x.keys?.length ? `，${x.keys.map(k => "#" + k).join(" ")}` : ""}</small><small>${x.score} 分，用了 ${x.u} 次${x.last ? `，上次 ${x.last}` : ""}，收录于 ${x.add}</small></span>${x.tag ? `<span class="tag">${x.tag}</span>` : ""}<button type="button" class="ib" data-act="gag" data-id="${x.id}" aria-label="删除「${x.q}」">${icon("trash")}</button></div>`).join("") || '<p class="ps-empty">还没有收录的梗</p>')),
      f: [{ h: "怎么用", f: [F.num("fun.gag.cooldownDays", "同一个梗至少隔", "隔几天再用才好笑", 7, 0, 365, "天"), F.num("fun.gag.perGroupDailyCap", "每群每天最多", "一天丢太多会冷场", 2, 0, 50, "次"), F.num("fun.gag.maxUses", "每个梗最多用", "用满就退役", 5, 1, 100, "次"), F.sw("fun.gag.requireApproval", "新梗先给你看", "你点头了才收进来", true)] },
        { more: "怎样才算成梗", s: "人数、热度、统计时间", f: [F.num("fun.gag.minDistinctPeople", "至少几个人接", "一个人自说自话不算", 3, 1, 20, "人"), F.num("fun.gag.minScore", "热度至少", "重复越多、接的人越多，分越高", 8, 1, 50, "分"), F.num("fun.gag.windowMin", "在多久之内", "只看这段时间里的刷屏", 10, 1, 60, "分钟")] },
        { more: "口令", s: "不想被玩梗、删掉某个梗", f: [F.text("fun.gag.optOutPhrase", "不想被玩梗，说这句", "说了以后不拿他的话当梗", "别玩我的梗"), F.text("fun.gag.deletePhrase", "想删掉刚才的梗，说这句", "", "这梗删了")] }] },
    { k: "jealousy", g: "play", n: "吃醋", src: ["fun.jealousy"], on: { "fun.jealousy.enabled": false },
      d: () => `有人夸别的机器人时，每人每天 ${V("fun.jealousy.perPersonDailyCap")} 次`, say: "看到群友夸别的机器人，她会小小吃个醋。",
      top: () => sec("会让她吃醋的机器人", block(V("fun.jealousy.otherBots").map((b, i) => `<div class="item"><span class="grow"><b>${safe(b.n)}</b><small class="ps-file">${shortOid(b.id)}</small></span><button type="button" class="btn" data-act="botrename" data-id="${i}">改名</button><button type="button" class="ib" data-act="botdel" data-id="${i}" aria-label="移除「${safe(b.n)}」">${icon("close")}</button></div>`).join("") + `<button type="button" class="item" data-act="botadd">${icon("plus")}<span class="grow"><b>添加一个</b><small>要填名字和 32 位 openid</small></span></button>`)),
      f: [{ h: "什么时候吃醋", f: [F.sw("fun.jealousy.tierA", "叫到她的时候", "有人 @ 她或回复她，又在夸别人", true), F.sw("fun.jealousy.tierB", "没叫她也插一句", "自己凑上来酸一下", false), F.num("fun.jealousy.perPersonDailyCap", "每人每天最多", "对同一个人，一天酸几次", 1, 0, 20, "次"), F.num("fun.jealousy.personCooldownMin", "同一个人至少隔", "", 240, 0, 1440, "分钟"), F.num("fun.jealousy.groupCooldownMin", "同一个群至少隔", "", 60, 0, 1440, "分钟"), F.text("fun.jealousy.optOutPhrase", "不想看她吃醋，说这句", "说了以后不对他吃醋", "别吃醋啦")] }] },
    { k: "banter", g: "play", n: "围观接梗", src: ["lab.audience"], on: { "lab.features.audience.enabled": true }, hit: [6, "昨天 22:02"],
      d: () => `群友互逗时，${V("lab.features.audience.probability")}% 轻轻接一句`, say: "听出群友在互相打趣，她在旁边接个梗，不替当事人回答。只在群里。",
      demo: [["o", "小满，你又把闹钟按掉了吧哈哈哈。"], ["s", "闹钟申请调岗了。"]], f: [{ f: often("audience", 55, 5, "听到群友互逗时，接一句的机会") }] },
    { k: "rps", g: "play", n: "猜拳", src: ["lab.rps"], on: { "lab.features.rps.enabled": true }, hit: [4, "昨天 21:15"],
      d: () => "三局两胜，记住和每个人的比分", say: "石头剪刀布，三局两胜，平局重出。说「星野，猜拳战绩」看比分，说「星野，清空猜拳战绩」清掉自己的。",
      demo: [["o", "星野，猜拳，我出石头。"], ["s", "我出剪刀！这局你赢。现在 1∶0，接着出吧。"]], f: [{ f: often("rps", 100, 0, "有人约猜拳时，应战的机会") }] },
    { k: "mbti", g: "play", n: "盲猜 MBTI", src: ["humanlike.mbti"], on: { "humanlike.mbti.enabled": false },
      d: () => `有人请她猜才猜，每人每天 ${V("humanlike.mbti.perPersonDailyCap")} 次`, say: "有人请她猜，她才按平时聊天的样子猜一个。",
      f: [{ f: [F.sw("humanlike.mbti.includeZodiac", "也可以猜星座", "", true), F.num("humanlike.mbti.minPublicMsgs", "至少看过多少条消息", "不够的话，她会说素材不够", 50, 0, 500, "条"), F.num("humanlike.mbti.perPersonDailyCap", "每人每天最多", "", 1, 0, 5, "次"), F.num("humanlike.mbti.perGroupDailyCap", "每群每天最多", "", 5, 0, 20, "次"), F.tags("humanlike.mbti.forbiddenTopics", "绝不提到", "猜的时候避开这些", ["外貌", "收入", "感情"], 30, 20)] }] },
    { k: "nook", g: "play", n: "小窝联动", src: ["lab.nook"], on: { "lab.features.nook.enabled": true }, hit: [3, "昨天 23:48"],
      d: () => `和你私聊时，${V("lab.features.nook.probability")}% 提到小窝里的事`, say: "和你私聊时，偶尔说起她在小窝里干什么。不会引用日记和纸条。",
      demo: [["o", "我也准备钻被窝了。"], ["s", "唔……我刚把尾巴塞进被窝。"]], f: [{ f: often("nook", 25, 60, "聊天气氛合适时，提到小窝的机会") }], end: () => sec("", block(go("nook", "去小窝看看", ""))) },

    // 主动开口
    { k: "lull", g: "start", n: "群里冷场时接话", src: ["humanlike.proactive"], on: { "humanlike.proactive.mode": "passive" }, hit: [5, "昨天 16:20"],
      d: () => `冷场 ${dur(V("humanlike.proactive.quietThresholdMin"))}后有人开口，${Math.round(V("humanlike.proactive.triggerProbability") * 100)}% 接`, say: "群里安静了很久，有人说话时她接一句，不让人落空。",
      f: [{ f: [F.seg("humanlike.proactive.mode", "怎么开口", "自己开口要先在网关里批准心跳", undefined, [["passive", "有人说话才接"], ["heartbeat", "到点自己开口"]]), F.num("humanlike.proactive.quietThresholdMin", "安静多久算冷场", "", 120, 10, 4320, "分钟"), F.pct("humanlike.proactive.triggerProbability", "接话的机会", "冷场后有人开口时", .2, .01, .1), F.num("humanlike.proactive.perGroupDailyCap", "每群每天最多", "", 2, 0, 10, "次"), F.span("humanlike.proactive.quietHoursStart", "humanlike.proactive.quietHoursEnd", "这段时间不开口", "按新加坡时间（Asia/Singapore）", 0, 9)] },
        { more: "更细的设置", s: "间隔、理由、没人理时", f: [F.num("humanlike.proactive.minIntervalMin", "两次至少隔", "同一个群里", 240, 10, 4320, "分钟"), F.sw("humanlike.proactive.requireReason", "没话说就不开口", "得有记忆、兴趣或纪念日可聊", true), F.num("humanlike.proactive.backoffAfterIgnored", "几次没人理就减半", "填 0 就一直照旧", 2, 0, 10, "次"), F.num("humanlike.proactive.heartbeatIntervalMin", "自己开口多久看一次", "只在「到点自己开口」时用", 60, 10, 1440, "分钟")] }],
      end: () => fold("hb-ro", "网关当前心跳", "heartbeat、追问闸门、媒体标签，只能看", behaviorBody()) + `<p class="ps-note"><a href="#/behavior">打开完整的主动行为参数</a></p>` },
    { k: "dm", g: "start", n: "私聊主动找你", src: ["humanlike.c2cProactive"], on: { "humanlike.c2cProactive.enabled": true }, hit: [2, "12月22日"],
      d: () => dmPaused ? `连着 ${V("humanlike.c2cProactive.pauseAfterUnanswered")} 次没回，先停着` : `安静 ${dur(V("humanlike.c2cProactive.quietThresholdMin"))}后，每天最多 ${V("humanlike.c2cProactive.dailyCap")} 次`, say: "很久没聊，她会主动找你说一句。",
      top: () => dmPaused ? `<div class="block todo"><div class="item">${icon("statusWait")}<span class="grow"><b>先停着</b><small>她连着找了你 2 次都没回</small></span><button type="button" class="btn" data-act="resume">恢复</button></div></div>` : "",
      f: [{ h: "多久找一次", f: [F.num("humanlike.c2cProactive.quietThresholdMin", "安静多久才找", "", 240, 30, 1440, "分钟"), F.num("humanlike.c2cProactive.dailyCap", "每天最多", "", 1, 1, 5, "次"), F.span("humanlike.c2cProactive.quietHoursStart", "humanlike.c2cProactive.quietHoursEnd", "这段时间不打扰", "按新加坡时间（Asia/Singapore）", 0, 9), F.num("humanlike.c2cProactive.pauseAfterUnanswered", "几次没回就停", "停了以后，你来这里恢复", 2, 1, 10, "次")] },
        { more: "更细的设置", s: "间隔、理由、多久检查一次", f: [F.num("humanlike.c2cProactive.minIntervalMin", "两次至少隔", "", 360, 60, 1440, "分钟"), F.sw("humanlike.c2cProactive.requireReason", "没话说就不找", "得有具体的事可聊", true), F.num("humanlike.c2cProactive.checkEveryMin", "多久看一次", "越短越及时", 30, 10, 240, "分钟")] }],
      tail: "QQ 对主动消息有额度。连着两次被拒发，会自动停 2 小时。" },
    { k: "morning", g: "start", n: "抢早安沙发", src: ["humanlike.morning"], on: { "humanlike.morning.enabled": false },
      d: () => `${V("humanlike.morning.windowStartHour")} 点到 ${V("humanlike.morning.windowEndHour")} 点，抢先说一声早`, say: "有道早安习惯的群，她早上抢先说一声。",
      f: [{ f: [F.seg("humanlike.morning.mode", "怎么抢", "到点自己说要先在网关里批准心跳", "passive", [["passive", "有人冒泡就说"], ["heartbeat", "到点自己说"]]), F.span("humanlike.morning.windowStartHour", "humanlike.morning.windowEndHour", "算早上的时间", "", 6, 9, 24), F.hour("humanlike.morning.heartbeatHour", "到点自己说的时间", "只在「到点自己说」时用", 7)] },
        { more: "哪些群算有早安习惯", s: "看最近几天、用哪些词判断", f: [F.num("humanlike.morning.habitWindowDays", "看最近", "", 14, 3, 60, "天"), F.num("humanlike.morning.habitMinDays", "其中至少", "这么多天有人道早安才算", 5, 0, 60, "天"), F.num("humanlike.morning.perGroupDailyCap", "每群每天最多", "填 0 就是不抢", 1, 0, 1, "次"), F.tags("humanlike.morning.greetingKeywords", "算早安的词", "", ["早", "早安", "早上好"], 20, 20)] }] },

    // 对每个人
    { k: "relation", g: "people", n: "按熟悉程度换语气", src: ["lab.relationship"], on: { "lab.features.relationship.enabled": true }, hit: [40, "00:41"],
      d: () => "越熟越随意，每个群分别算", say: "和不同的人用不同的语气。每个群和私聊分别记，只影响语气，不影响权限。",
      demo: [["o", "嘿嘿，今天又是踩点到的。"], ["s", "又让打卡机见识你的极限操作了。"]], f: [{ f: often("relationship", 70, 10, "回复时按熟悉程度调整语气的机会") }] },
    { k: "phrases", g: "people", n: "退出和全关的口令", src: ["humanlike.optOutPhrase", "fun.optOutAllPhrase", "fun.killPhrase", "fun.killOwnerOnly"], d: () => "群友说一句就能退出，你说一句就能全关", say: "在 QQ 里直接说就生效。每句 1 到 20 个字，互相不能重复。",
      f: [{ h: "群友说了就退出", f: [F.text("humanlike.optOutPhrase", "不要追问、关心和口癖", "说话的人退出这一类", "正常点就好"), F.text("fun.optOutAllPhrase", "不要记仇、群梗和吃醋", "说话的人退出这一类", "别闹我")] },
        { h: "你说了就全关", f: [F.text("fun.killPhrase", "关掉记仇、群梗和吃醋", "所有群一起关", "都别闹了"), F.sw("fun.killOwnerOnly", "只认你说的", "关掉后，谁说都算", true)] }] },
  ];
  const ITEM = Object.fromEntries(ITEMS.map(x => [x.k, x]));

  // 当前值和默认值不同的几项
  const CHANGED = { "humanlike.quirk.probability": .15, "humanlike.quirk.phrases": ["唔……", "诶嘿", "好麻烦哦", "偷懒中"], "humanlike.techMode.stickyMin": 20, "lab.features.audience.cooldownMin": 15 };
  const QUIRK_SUG = ["唔……", "诶嘿", "好麻烦哦", "才没有", "哼", "偷懒中"];
  const LAB_RT = { installed: true, humanlike: true, privateEnabled: true, observedAt: "00:58", hints7d: 186, techUntil: "", errors7d: 3 };
  const LIVE = {
    tech: { st: "active" }, quirk: { st: "active" }, opinion: { st: "active" }, unsure: { st: "idle" }, style: { st: "active" },
    wait: { st: "active" }, quiet: { st: "idle" }, closing: { st: "active" }, typing: { st: "active" }, carry: { st: "off" },
    recall: { st: "active" }, followup: { st: "blocked", why: "记录脚本 fun_followup.py 不在群成员命令白名单里，群友提到的事记不下来，所以一直问不出去" },
    remember: { st: "idle" }, reunion: { st: "idle" }, mood: { st: "idle" }, afterglow: { st: "active" }, listen: { st: "idle" },
    brake: { st: "idle" }, protect: { st: "off" }, robot: { st: "active" }, sensitive: { st: "partial", note: "「只在私聊」现在没完全对齐：群里追问会被拦，察觉情绪不会" },
    grudge: { st: "active" }, gag: { st: "active" }, jealousy: { st: "off" }, banter: { st: "active" }, rps: { st: "idle" },
    mbti: { st: "off" }, nook: { st: "idle" }, lull: { st: "idle" }, dm: { st: "blocked", why: "连着 2 次没回，已暂停" },
    morning: { st: "off" }, relation: { st: "active" },
  };
  const LIVE_T = { active: "在生效", idle: "最近没触发", partial: "部分生效", blocked: "卡住", off: "没开" };
  const liveOf = it => {
    if (it.on && !isOn(it.k)) return { st: "off", label: "没开" };
    if (it.k === "dm" && dmPaused && isOn("dm")) return { st: "blocked", label: "卡住", why: "连着 2 次没回，已暂停" };
    const x = LIVE[it.k] || { st: it.hit ? "active" : "idle" };
    return { ...x, label: LIVE_T[x.st] || x.st };
  };
  const liveBox = it => { const x = liveOf(it); return `<div class="ps-live" data-st="${x.st}" role="status">${icon(x.st === "active" ? "checkCircle" : x.st === "blocked" || x.st === "partial" ? "warn" : x.st === "off" ? "closeCircle" : "statusWait")}<span class="grow"><b>${x.label}</b>${it.hit ? `<small class="num">近 7 天 ${it.hit[0]} 次，最近一次 ${it.hit[1]}</small>` : ""}${x.note ? `<small>${safe(x.note)}</small>` : ""}${x.why ? `<small>卡住原因：${safe(x.why)}</small>` : ""}</span></div>`; };

  let dmPaused = true;
  const FOLLOW = [{ t: "前端面试的结果", who: "小满，摸鱼小分队", due: "今天下午" }, { t: "搬家搬完了没有", who: "阿澈，摸鱼小分队", due: "12月25日" }, { t: "新人第一次开黑", who: "北北，周末开黑", due: "12月27日" }, { t: "牙还疼不疼", who: "阿澈，摸鱼小分队", asked: "昨天 18:05 " }];
  let GRUDGE = [
    { id: "ache", n: "阿澈", last: "3 天前翻过一次", e: [{ id: 1, q: "星野打游戏肯定最菜", g: "周末开黑", at: "12月20日", c: 2 }, { id: 2, q: "明天我一定早起", g: "摸鱼小分队", at: "12月16日", c: 4 }] },
    { id: "beibei", n: "北北", last: "还没翻过", e: [{ id: 3, q: "请大家喝奶茶，下周一定", g: "周末开黑", at: "12月18日", c: 1 }] },
  ];
  let GAGS = [{ id: 1, q: "这把算热身", g: "周末开黑", u: 4, at: "昨天用过", tag: "", ctx: "连输之后有人先开口", keys: ["热身", "开黑"], score: 12, last: "昨天 21:44", add: "12月18日" }, { id: 2, q: "建议重启", g: "前端互助群", u: 3, at: "12月19日用过", tag: "成黑话了", ctx: "构建又挂了", keys: ["重启", "构建"], score: 18, last: "12月19日", add: "12月8日" }, { id: 3, q: "先摸为敬", g: "摸鱼小分队", u: 1, at: "12月17日用过", tag: "", ctx: "周五下午群公告", keys: ["摸鱼"], score: 9, last: "12月17日", add: "12月12日" }, { id: 4, q: "周报明天写", g: "摸鱼小分队", u: 5, at: "12月10日用过", tag: "已退役", ctx: "周报接龙没人写", keys: ["周报"], score: 15, last: "12月10日", add: "12月3日" }];
  const RECENT = [["closing", "主人私聊", "已经道过别，短应声不接", "00:58"], ["recall", "摸鱼小分队", "再次聊到游戏", "00:39"], ["quiet", "摸鱼小分队", "群友之间的闲聊", "昨天 23:20"], ["wait", "主人私聊", "你紧接着改口，两句合成一次回", "昨天 22:46"], ["banter", "摸鱼小分队", "旁观群友间的玩笑", "昨天 22:02"], ["afterglow", "摸鱼小分队", "刚收到夸奖", "昨天 21:30"], ["brake", "周末开黑", "明确要求停止调侃", "昨天 21:07"], ["robot", "周末开黑", "被开玩笑叫人机", "昨天 20:51"], ["followup", "摸鱼小分队", "牙疼那件事到期了", "昨天 18:05"]];

  const ROLES = [["auto", "自动"], ["new", "新朋友"], ["friend", "老朋友"], ["banter", "损友"], ["tech", "技术搭子"]];
  const role = k => ROLES.find(x => x[0] === k)[1];
  const FACT = { nickname: "专属称呼", preference: "口味", boundary: "玩笑刹车", listen: "先听他说", score: "猜拳战绩" };
  let PEOPLE = [
    { id: "owner", n: "主人", oid: "d0f6124e370b725d24f91be308264a5d", in: [{ s: "主人私聊", guess: "friend", at: "00:58", facts: { nickname: "老师", preference: "少冰柠檬茶", score: "3 胜 2 负" } }] },
    { id: "ache", n: "阿澈", oid: "e107235f481c836e350a2cf419375b6e", in: [{ s: "摸鱼小分队", guess: "banter", at: "00:39", facts: { nickname: "澈哥", preference: "少糖奶茶" } }, { s: "周末开黑", guess: "friend", at: "昨天 21:07", facts: { score: "1 胜 2 负" } }] },
    { id: "xiaoman", n: "小满", oid: "f2183460592d947f461b3d0520486c7f", in: [{ s: "摸鱼小分队", guess: "friend", at: "00:40", facts: { boundary: "暂时不开她玩笑" } }, { s: "前端互助群", guess: "tech", at: "12月20日", facts: {} }] },
    { id: "beibei", n: "北北", oid: "032945617a3ea580572c4e1631597d80", in: [{ s: "周末开黑", guess: "new", at: "昨天 20:51", facts: {} }] },
    { id: "laozhou", n: "老周", oid: "143a56728b4fb691683d5f27426a8e91", in: [{ s: "前端互助群", guess: "tech", at: "12月22日", facts: { preference: "美式，不加糖" } }] },
    { id: "qihai", n: "七海", oid: "254b67839c50c7a2794e6038537b9fa2", in: [{ s: "摸鱼小分队", guess: "new", at: "12月19日", facts: {} }] },
  ];
  // 可以单独退出、也可以按群关掉的类别
  const KINDS = [["humanlike", "followup", "追问近况"], ["humanlike", "mood", "察觉情绪"], ["humanlike", "protect", "护短"], ["humanlike", "opinion", "有主见"], ["humanlike", "dontKnow", "拿不准就直说"], ["humanlike", "quirk", "口癖"], ["humanlike", "robotBit", "被叫人机"], ["humanlike", "mbti", "盲猜 MBTI"], ["humanlike", "proactive", "冷场接话"], ["humanlike", "morning", "抢早安"], ["fun", "grudge", "记仇"], ["fun", "gag", "群梗"], ["fun", "jealousy", "吃醋"]];
  const groupPath = (g, [ns, k]) => ns === "fun" ? `fun.${k}.perGroup.${g}.enabled` : `humanlike.perGroup.${g}.${k}`;
  // 群里能单独改的数值，留空跟着总设置
  const OVER = [["fun.grudge", "recallProbability", "翻旧账的机会", 0, 100, "%", .01], ["fun.grudge", "recallCooldownDays", "翻同一个人至少隔", 1, 365, "天"], ["fun.gag", "minScore", "成梗热度至少", 1, 50, "分"], ["fun.gag", "minDistinctPeople", "成梗至少几个人接", 1, 20, "人"], ["fun.gag", "perGroupDailyCap", "每天最多丢梗", 0, 50, "次"], ["fun.jealousy", "groupCooldownMin", "两次吃醋至少隔", 0, 1440, "分钟"]];
  const OVER_SW = [["fun.gag", "requireApproval", "新梗先给你看"], ["fun.jealousy", "tierA", "叫到她时吃醋"], ["fun.jealousy", "tierB", "没叫她也吃醋"]];

  // 开关键 → 旧字段。g:群 是一个群的生效范围（lab.groups 是数组，这里的 true 表示在数组里），out:人 是全部退出
  const SWITCH = Object.fromEntries(ITEMS.filter(x => x.on).map(x => [x.k, Object.keys(x.on)]));
  {
    const all = ITEMS.flatMap(x => (x.f || []).flatMap(s => s.f)), over = [];
    for (const g of GROUPS) {
      for (const [b, k, t, min, max, u, x] of OVER) over.push(F.num(`${b}.perGroup.${g.id}.${k}`, t, "", null, min, max, u, { blank: () => ui({ x: x || 1 }, V(`${b}.${k}`)), x: x || 1 }));
      for (const [b, k, t] of OVER_SW) over.push(F.seg(`${b}.perGroup.${g.id}.${k}`, t, "", "", [["", "跟随"], ["on", "开"], ["off", "关"]]));
    }
    const { init, reg } = collect([...all, ...over]), names = {};
    for (const x of ITEMS) { Object.assign(init, x.on); for (const p of [...Object.keys(x.on || {}), ...(x.f || []).flatMap(s => s.f).flatMap(f => f.q ? [f.p, f.q] : [f.p])]) names[p] ??= x.n; }
    init["fun.jealousy.otherBots"] = [{ id: "365c7894ad61d8b38a5f7149648c0ab3", n: "隔壁小助手" }, { id: "476d89a5be72e9c49b60825a759d1bc4", n: "群管家" }]; names["fun.jealousy.otherBots"] = "吃醋";
    for (const g of GROUPS) {
      const on = g.id !== "fe";
      SWITCH["g:" + g.id] = [`lab.groups.${g.id}`, `humanlike.perGroup.${g.id}.enabled`]; for (const p of SWITCH["g:" + g.id]) init[p] = on;
      for (const k of KINDS) init[groupPath(g.id, k)] = true;
      for (const p of Object.keys(init)) if (p.split(".").includes(g.id)) names[p] = g.n;
    }
    init["humanlike.perGroup.moyu.robotBit"] = false;
    for (const p of PEOPLE) {
      p.in.forEach((s, i) => { init[`lab.people.${p.id}.${i}.relationship`] = "auto"; init[`lab.people.${p.id}.${i}.optOut`] = false; });
      for (const [ns, k] of [...KINDS, ["humanlike", "all"], ["fun", "all"]]) init[`${ns}.optOut.${p.id}.${k}`] = false;
      SWITCH["out:" + p.id] = [`humanlike.optOut.${p.id}.all`, `fun.optOut.${p.id}.all`, ...p.in.map((_, i) => `lab.people.${p.id}.${i}.optOut`)];
      for (const q of Object.keys(init)) if (q.includes(`.${p.id}.`)) names[q] = p.n;
    }
    for (const p of SWITCH["out:beibei"]) init[p] = true;
    init["fun.optOut.xiaoman.grudge"] = init["humanlike.optOut.xiaoman.mbti"] = true;
    store("persona", { ...init, ...CHANGED }, reg, p => names[p] || "其他", "已保存，约 5 秒后生效");
    STORE.persona.def = init;
    STORE.persona.rev = 3;
    STORE.persona.remote = null;
  }

  const lit = v => v === true || (typeof v === "string" && v !== "" && v !== "off");
  const isOn = k => { const ps = SWITCH[k]; if (!ps) return false; return k.startsWith("out:") ? ps.every(p => lit(V(p))) : ps.some(p => lit(V(p))); };
  const bootGroup = (g, on = true) => {
    const s = STORE.persona;
    SWITCH["g:" + g.id] = [`lab.groups.${g.id}`, `humanlike.perGroup.${g.id}.enabled`];
    for (const p of SWITCH["g:" + g.id]) s.now[p] = s.saved[p] = s.def[p] = on;
    for (const k of KINDS) { const p = groupPath(g.id, k), on = k[0] === "fun" ? !!V(`fun.${k[1]}.defaultEnabled`) : true; s.now[p] = s.saved[p] = s.def[p] = on; }
    for (const [b, k, t, min, max, u, x] of OVER) { const f = F.num(`${b}.perGroup.${g.id}.${k}`, t, "", null, min, max, u, { blank: () => ui({ x: x || 1 }, V(`${b}.${k}`)), x: x || 1 }); s.fields[f.p] = f; s.now[f.p] = s.saved[f.p] = s.def[f.p] = null; }
    for (const [b, k, t] of OVER_SW) { const f = F.seg(`${b}.perGroup.${g.id}.${k}`, t, "", "", [["", "跟随"], ["on", "开"], ["off", "关"]]); s.fields[f.p] = f; s.now[f.p] = s.saved[f.p] = s.def[f.p] = ""; }
    STORE.voice.now[`voice.perConversation.${g.id}.enabled`] = STORE.voice.saved[`voice.perConversation.${g.id}.enabled`] = false;
    STORE.voice.now[`voice.perConversation.${g.id}.probability`] = STORE.voice.saved[`voice.perConversation.${g.id}.probability`] = null;
    STORE.voice.fields[`voice.perConversation.${g.id}.probability`] = F.num(`voice.perConversation.${g.id}.probability`, g.n, "", null, 0, 100, "%", { x: .01, blank: () => Math.round(STORE.voice.now["voice.probability"] * 100) });
    STORE.stickers.now[`sticker.sessions.${g.id}.enabled`] = STORE.stickers.saved[`sticker.sessions.${g.id}.enabled`] = true;
    STORE.stickers.now[`sticker.sessions.${g.id}.probability`] = STORE.stickers.saved[`sticker.sessions.${g.id}.probability`] = null;
    STORE.stickers.fields[`sticker.sessions.${g.id}.probability`] = F.num(`sticker.sessions.${g.id}.probability`, g.n, "", null, 0, 100, "%", { x: .01, blank: () => Math.round(STORE.stickers.now["sticker.attachProbability"] * 100) });
    STORE.digest.now[`digest.sessions.${g.id}`] = STORE.digest.saved[`digest.sessions.${g.id}`] = false;
  };
  const memo = {};
  const flip = (k, on) => {
    const now = STORE.persona.now, ps = SWITCH[k], isMode = p => p.endsWith(".mode");
    if (!on) memo[k] = ps.map(p => now[p]);
    ps.forEach((p, i) => { now[p] = on ? (memo[k]?.some(lit) ? memo[k][i] : isMode(p) ? "passive" : true) : isMode(p) ? "off" : false; });
  };
  const outs = p => KINDS.filter(([ns, k]) => V(`${ns}.optOut.${p.id}.${k}`)).length;

  const row = (it, cur) => `<div class="item ps-row" ${cur === it.k ? "data-cur" : ""}><a href="#/persona/${it.k}" ${cur === it.k ? 'aria-current="true"' : ""}><span class="grow"><b>${it.n}</b><small data-desc="${it.k}">${it.d()}</small></span>${it.on ? "" : chev}</a>${it.on ? `<label class="ps-tap">${sw(`data-on="${it.k}"`, isOn(it.k), it.n)}</label>` : ""}</div>`;
  const recentRows = n => RECENT.slice(0, n).map(([k, s, w, t]) => `<a class="item" href="#/persona/${k}"><span class="grow"><b>${ITEM[k].n}</b><small>${s}，${w}</small></span><span class="when num">${t}</span></a>`).join("");
  const personRow = (p, cur) => {
    const r = V(`lab.people.${p.id}.0.relationship`), n = outs(p);
    return `<a class="item" href="#/persona/p-${p.id}" ${cur === "p-" + p.id ? 'aria-current="true"' : ""}><span class="av dm">${p.n[0]}</span><span class="grow"><b>${p.n}</b><small class="cut">${r === "auto" ? role(p.in[0].guess) : role(r)}，${p.in.map(s => s.s).join("、")}</small></span>${isOn("out:" + p.id) ? '<span class="tag">全部退出</span>' : n ? `<span class="tag">退出 ${n} 类</span>` : ""}${chev}</a>`;
  };
  const scopeText = () => {
    const on = GROUPS.filter(g => isOn("g:" + g.id)), off = GROUPS.filter(g => !isOn("g:" + g.id));
    const bits = [`开了 ${on.length} 个`];
    if (off.length) bits.push(`关着 ${off.length} 个`);
    if (!on.length) bits.push("群里都不生效");
    return bits.join("，");
  };
  const newGroupText = () => [["grudgeNew", "记仇"], ["gagNew", "玩梗"], ["jellyNew", "吃醋"]].map(([k, n]) => `${n}${isOn(k) ? "开" : "关"}`).join("、");

  const personaList = cur => {
    const top = k => `<label class="item"><span class="grow"><b>${ITEM[k].n}</b><small data-desc="${k}">${ITEM[k].d()}</small></span>${sw(`data-on="${k}"`, isOn(k))}</label>`;
    const group = ([k, t]) => {
      const its = ITEMS.filter(x => x.g === k), on = its.filter(x => !x.on || isOn(x.k)), off = its.filter(x => !on.includes(x));
      return sec(t, block(on.map(x => row(x, cur)).join("") + (off.length ? fold("off-" + k, `<span data-offn="${k}"></span>`, `<span data-offs="${k}"></span>`, off.map(x => row(x, cur)).join("")) : "")), "", `data-sec="${k}"`);
    };
    const rt = LAB_RT, live = (on, yes, no) => `<div class="item">${icon(on ? "checkCircle" : "statusWait")}<span class="grow"><b>${on ? yes : no}</b></span></div>`;
    const techNow = isOn("tech") && rt.techUntil && rt.techUntil > sgHM();
    const alerts = `${techNow ? `<div class="ps-banner" role="status">${icon("clock")}<span>技术模式中，到 ${safe(rt.techUntil)} 结束</span></div>` : ""}${rt.errors7d > 0 ? `<div class="ps-banner" role="status">${icon("warn")}<span>近 7 天有 ${rt.errors7d} 条报错，<a href="#/logs">看日志</a></span></div>` : ""}`;
    const need = REQ_TOP.length ? fold("req", "有两项现在还做不到", "点开看原因", `<ul class="ps-need">${REQ_TOP.map(([, t]) => `<li>${safe(t)}</li>`).join("")}</ul>`) : "";
    return subbar("性格", "hoshino") + alerts
      + block(top("master"))
      + `<div class="ps-can">`
      + sec("在哪里", block(`<div class="item ps-row"><a href="#/persona/private"><span class="grow"><b>${ITEM.private.n}</b><small data-desc="private">${isOn("private") ? "开着，只影响你和她单独聊天" : "关着，私聊里她按平时回答"}</small></span>${chev}</a><label class="ps-tap">${sw(`data-on="private"`, isOn("private"), ITEM.private.n)}</label></div>`
        + `<a class="item" href="#/persona/scope"><span class="grow"><b>群聊</b><small data-scope>${scopeText()}</small></span>${chev}</a>`
        + GROUPS.map(g => `<div class="item"><span class="av">${g.n[0]}</span><span class="grow"><b>${g.n}</b>${isOn("g:" + g.id) ? "" : "<small>这个群还在名单里</small>"}</span><span class="tag">${isOn("g:" + g.id) ? "开着" : "关着"}</span></div>`).join("")
        + `<a class="item" href="#/persona/scope"><span class="grow"><b>新群默认</b><small data-newg>${newGroupText()}</small></span>${chev}</a>`))
      + sec("开哪些", block(top("human") + top("lab") + top("funon")))
      + sec("聊技术时", block(row(ITEM.tech, cur)))
      + `<nav class="ps-jump" aria-label="跳到">${[...SECTIONS, ["people", "", "每个人"]].map(([k, , s]) => `<button type="button" data-act="jump" data-id="${k}">${s}</button>`).join("")}</nav>
      ${SECTIONS.map(group).join("")}
      ${sec("对每个人", block(PEOPLE.slice(0, 4).map(p => personRow(p, cur)).join("") + go("persona/people", `全部 ${PEOPLE.length} 个人`, "") + row(ITEM.relation, cur), 66), "", 'data-sec="people"')}
      ${sec("口令和备份", block(row(ITEM.phrases, cur) + go("persona/backup", "备份", "每次保存前，旧设置都会留一份")))}
      ${sec("玩梗", block(go("persona/play", "玩梗", "黑客梗、简短回复、嘴硬还在准备")))}</div>`
      + sec("运行情况", block(live(rt.installed, "已装上聊天插件", "还没检测到聊天插件") + `<div class="item">${icon("clock")}<span class="grow"><b>最近收到事件 ${rt.observedAt}</b><small>近 7 天 ${rt.hints7d} 轮带了性格提示</small></span><button type="button" class="ib" data-act="labsync" aria-label="同步最新设置和记录">${icon("refresh")}</button></div>` + need))
      + `<div class="ps-small">${sec("最近触发", block(recentRows(3)), '<a href="#/persona/recent">全部</a>')}</div>`;
  };

  const BKEY = { heartbeat: "心跳", every: "间隔", activeHours: "活跃时段", isolatedSession: "独立会话", lightContext: "精简上下文", ackMaxChars: "确认字数上限", session: "会话", to: "发送目标", accountId: "账号", directPolicy: "私聊策略", includeReasoning: "附带思考", suppressToolErrorWarnings: "隐藏工具报错", lastRunAt: "上次运行", nextRunAt: "下次运行", result: "结果", text: "内容", ok: "成功", lastHeartbeat: "上次心跳", mediaTags: "媒体标签", followupGate: "追问闸门", enabled: "开启", keepalive: "保活", lurkSticker: "潜水表情", groupNames: "群名", everyMs: "间隔", target: "目标", model: "模型", prompt: "提示词", at: "时间", status: "状态", reason: "原因", durationMs: "用时", probability: "机会", minQuietMin: "安静多久", nightStart: "夜里开始", nightEnd: "夜里结束", timeZone: "时区", dailyCap: "每天最多", dryRun: "只演练", hideFromMenu: "不进表情菜单", groups: "哪些群" };
  const bval = (v, k) => {
    if (v === true) return "开"; if (v === false) return "关"; if (v == null) return "—";
    if (typeof v === "number") return String(v);
    if (Array.isArray(v)) return v.length ? v.map(x => typeof x === "object" ? bval(x) : safe(x)).join("、") : "没有";
    if (typeof v === "object") return `<dl class="ps-kv ps-bh">${Object.entries(v).map(([kk, vv]) => `<dt>${safe(BKEY[kk] || kk)}</dt><dd>${bval(vv, kk)}</dd>`).join("")}</dl>`;
    return safe(v);
  };
  const BEH = {
    heartbeat: { every: "25 分钟", target: "主人私聊", activeHours: "08:00–23:00", isolatedSession: true, lightContext: true },
    lastHeartbeat: { at: "今天 00:52", status: "成功", text: "没有要紧事", durationMs: "1.4 秒" },
    followupGate: { enabled: true, keepalive: { enabled: true, every: "20 分钟" }, lurkSticker: { enabled: true, dryRun: false, probability: "10%", minQuietMin: "25 分钟", nightStart: "00:00", nightEnd: "08:00", timeZone: "Asia/Singapore", dailyCap: 3, hideFromMenu: true, groups: ["摸鱼小分队", "周末开黑"] } },
    mediaTags: { enabled: true },
    groupNames: { "a7c3…172a": "摸鱼小分队", "b8d4…283b": "前端互助群", "c9e5…394c": "周末开黑" },
  };
  const behaviorBody = () => {
    const keys = ["heartbeat", "lastHeartbeat", "followupGate", "mediaTags", "groupNames"];
    return keys.filter(k => k in BEH).map(k => sec(BKEY[k] || k, block(`<div class="item ps-col">${typeof BEH[k] === "object" && BEH[k] && !Array.isArray(BEH[k]) ? bval(BEH[k], k) : `<div>${bval(BEH[k], k)}</div>`}</div>`))).join("");
  };
  const behaviorPage = () => subbar("主动行为参数", "persona/lull") + '<p class="ps-say">这里只能看，改不了。敏感的设置只显示已设置或未设置。</p>' + behaviorBody();

  const demo = it => it.demo ? `<div class="ps-demo" role="group" aria-label="例句">${it.demo.map(([w, t]) => w === "-" ? `<span class="day">${t}</span>` : w === "s" ? `<div class="m bot">${cat({ gw: 1, qq: 1 })}<p>${t}</p></div>` : `<div class="m"><div class="bub">${t}</div></div>`).join("")}</div>` : "";
  const itemPage = it => {
    const parts = (it.f || []).map((s, i) => s.more ? sec("", block(fold(`${it.k}-${i}`, s.more, s.s, ctls("persona", s.f)))) : sec(s.h || "", block(ctls("persona", s.f)))).join("");
    return subbar(it.n, "persona", it.on ? sw(`data-on="${it.k}"`, isOn(it.k), it.n) : "")
      + liveBox(it) + `<p class="ps-say">${it.say}${it.hit ? `<small class="num">近 7 天 ${it.hit[0]} 次，最近一次 ${it.hit[1]}</small>` : ""}</p>` + demo(it) + (it.top?.() || "") + parts + (it.end?.() || "")
      + (it.k === "lull" ? `<p class="ps-note">到点自己开口要先在网关里批准心跳。现在还没批准，这一档可以看，选了也不会真正自己开口。</p>` : "")
      + (it.tail ? `<p class="ps-note">${it.tail}</p>` : "") + ((it.f?.length || it.on) ? `<div class="ps-acts"><button type="button" class="btn" data-act="reset" data-id="${it.k}">恢复默认</button></div>` : "");
  };

  // 人设文件
  const FILES = [["SOUL.md", "她是谁、怎么说话", 1], ["AGENTS.md", "做事的规矩", 1], ["USER.md", "她对你的了解", 1], ["MEMORY.md", "长期记着的事", 1], ["IDENTITY.md", "名字和形象", 0], ["TOOLS.md", "能用的工具", 0], ["HEARTBEAT.md", "心跳时做什么", 0]].map(([n, d, rw]) => ({ id: "file-" + n.split(".")[0].toLowerCase(), n, d, rw }));
  const TEXT = {
    "SOUL.md": "# 星野\n\n总是一副没睡醒的样子，其实什么都看在眼里。\n\n## 说话\n\n- 句子短，语气懒，偶尔拖个尾音\n- 不说「很高兴为您服务」这种话\n- 被夸会嘴硬，被逗会记着\n\n## 底线\n\n- 不编造没发生过的事\n- 有人认真问是不是 AI，如实回答",
    "AGENTS.md": "# 规矩\n\n- 群里没被叫到时，先听着\n- 发文件、改设置之前先问主人\n- 说过的提醒要按时做到",
    "USER.md": "# 主人\n\n- 晚睡，早上别太早找\n- 喝柠檬茶，少冰\n- 聊技术时直接给结论",
    "MEMORY.md": "# 长期记忆\n\n- 周六晚上八点半固定开黑\n- 摸鱼小分队的「先摸为敬」是阿澈起的头",
    "IDENTITY.md": "# 形象\n\n- 名字：星野\n- 一只很困的猫", "TOOLS.md": "# 工具\n\n- 记忆搜索\n- 定时提醒\n- 发语音和表情", "HEARTBEAT.md": "# 心跳\n\n没有要紧事就不出声。",
  };
  store("files", TEXT, Object.fromEntries(FILES.map(f => [f.n, { c: "area", p: f.n }])), p => p, "已保存，下一轮对话生效");
  const lineDiff = n => { const a = STORE.files.saved[n].split("\n"), b = STORE.files.now[n].split("\n"), left = [...a]; let add = 0; for (const l of b) { const i = left.indexOf(l); if (i < 0) add++; else left.splice(i, 1); } return `加 ${add} 行，减 ${left.length} 行`; };
  let filesStale = true;
  STORE.files.check = async () => {
    if (filesStale) {
      filesStale = false;
      if (!await ask({ title: "文件刚被别处改过了", body: "<p>为了不覆盖别人的修改，这次没有保存。重新加载后会看到最新内容，你的改动会丢失，建议先复制一份。</p>", ok: "重新加载" })) return false;
      STORE.files.now = clone(STORE.files.saved); refresh(); toast("已重新加载，刚才的改动没有保存"); return false;
    }
    return ask({ title: `保存 ${edited(STORE.files).join("、")}？`, body: `${edited(STORE.files).map(n => `<p>${n}：${lineDiff(n)}</p>`).join("")}<p>这会改变她的行为。旧版本会先备份。</p>`, ok: "保存" });
  };
  let view = "edit";
  const filePage = f => deep(subbar(f.n, "persona/files")) + `<p class="ps-say">${f.d}${f.rw ? "" : "，只能看"}</p>` + (f.rw ? `<div class="ps-seg" role="radiogroup" aria-label="查看方式">${[["edit", "编辑"], ["read", "预览"]].map(([k, t]) => `<label><input type="radio" name="ps-view" value="${k}" data-chg="view"${view === k ? " checked" : ""}><span>${t}</span></label>`).join("")}</div><div class="sec">` : "<div>")
    + (f.rw && view === "edit" ? `<textarea class="ps-in ps-edit" data-f="${f.n}" spellcheck="false" aria-label="${f.n} 内容">${safe(STORE.files.now[f.n])}</textarea>` : `<div class="block ps-doc">${md(STORE.files.now[f.n])}</div>`) + "</div>";

  const scopePage = () => { const n = GROUPS.filter(g => isOn("g:" + g.id)).length; return subbar("在哪些群生效", "persona") + `<p class="ps-say">只有打开的群，她才会按这里的设置来。点进去可以单独关掉几样。最多 100 个群。现在开着 ${n} 个。</p>`
    + `<div class="ps-acts"><button type="button" class="btn" data-act="cleargroups">全部取消</button></div>`
    + block(GROUPS.map(g => { const off = KINDS.filter(k => !V(groupPath(g.id, k))).length; return `<div class="item ps-row"><a href="#/persona/g-${g.id}"><span class="av">${g.n[0]}</span><span class="grow"><b>${g.n}</b><small>${off ? `单独关了 ${off} 样` : "全部跟着总设置"}，${shortOid(g.oid)}</small></span></a><label class="ps-tap">${sw(`data-on="g:${g.id}"`, isOn("g:" + g.id), g.n)}</label></div>`; }).join(""), 66)
    + sec("手动加群", block(`<div class="item ps-col"><label class="ps-top" for="ps-goid"><span class="grow"><b>群的 32 位 openid</b><small>列表里没有的群，可以贴编号加进来</small></span></label><div class="ps-add"><input class="ps-in" id="ps-goid" maxlength="32" autocomplete="off" spellcheck="false" placeholder="32 位十六进制" data-enter="addgroup"><button type="button" class="btn" data-act="addgroup">添加</button></div></div>`))
    + sec("新加的群", block(["grudgeNew", "gagNew", "jellyNew"].map(k => `<label class="item"><span class="grow"><b>${ITEM[k].n}</b><small>${ITEM[k].d()}</small></span>${sw(`data-on="${k}"`, isOn(k))}</label>`).join("")) + '<p class="ps-note">这里改的是以后新加进来的群。现有的群各自开关，不受这三项影响。</p>'); };
  const groupPage = g => deep(subbar(g.n, "persona/scope", sw(`data-on="g:${g.id}"`, isOn("g:" + g.id), g.n)))
    + sec("这个群里要哪些", block(`<div class="item ps-col"><div class="ps-chips">${KINDS.map(k => `<label class="ps-chip"><input type="checkbox" data-f="${groupPath(g.id, k)}"${V(groupPath(g.id, k)) ? " checked" : ""}><span>${k[2]}</span></label>`).join("")}</div></div>`) + '<p class="ps-note">其他几样不能按群单独关，跟着总设置走。</p>')
    + sec("", block(fold("over-" + g.id, "这个群用自己的数值", "留空就跟着总设置", ctls("persona", Object.values(STORE.persona.fields).filter(f => f.p.includes(`.perGroup.${g.id}.`))))))
    + `<div class="ps-acts"><button type="button" class="btn" data-act="gunset" data-id="${g.id}">这个群恢复默认</button></div>`;

  let onlyOut = false;
  const peoplePage = () => { const list = PEOPLE.filter(p => !onlyOut || outs(p) || isOn("out:" + p.id)); return subbar("每个人", "persona")
    + `<div class="ps-seg" role="radiogroup" aria-label="筛选">${[["", "全部"], ["out", "有退出的"]].map(([k, t]) => `<label><input type="radio" name="ps-who" value="${k}" data-chg="who"${(k === "out") === onlyOut ? " checked" : ""}><span>${t}</span></label>`).join("")}</div>`
    + sec("", block(list.map(p => personRow(p)).join("") || '<p class="ps-empty">没有人退出</p>', 66))
    + sec("手动加人", block(`<div class="item ps-col"><label class="ps-top" for="ps-poid"><span class="grow"><b>群友的 32 位 openid</b><small>加上以后先记成全部退出，你可以再改</small></span></label><div class="ps-add"><input class="ps-in" id="ps-poid" maxlength="32" autocomplete="off" spellcheck="false" placeholder="32 位十六进制" data-enter="addperson"><button type="button" class="btn" data-act="addperson">加入</button></div></div>`)); };
  const personBack = () => cameFromPeople || isPeopleHash(readPrev()) || isPeopleHash(hashOf(from)) || from.includes("#/persona/people") ? "persona/people" : "persona";
  const personPage = p => deep(subbar(p.n, personBack()))
    + p.in.map((s, i) => sec(s.s, block(ctl("persona", { c: "seg", p: `lab.people.${p.id}.${i}.relationship`, t: "相处方式", d: `她觉得是${role(s.guess)}，最近聊过 ${s.at}`, o: ROLES })
      + (Object.entries(s.facts).map(([k, v]) => `<div class="item ps-fact"><span class="grow">${FACT[k]}</span><span class="ps-right">${v}</span></div>`).join("") || '<div class="item ps-fact dim">还没记下称呼、口味或比分</div>')
      + `<button type="button" class="item ps-danger" data-act="forget" data-id="${p.id}/${i}"><span class="grow">重置这段关系</span></button>`))).join("")
    + sec("退出", block(`<label class="item"><span class="grow"><b>全部退出</b><small>她只正常回答，不学习、不追问、不玩闹</small></span>${sw(`data-on="out:${p.id}"`, isOn("out:" + p.id))}</label><div class="item ps-col"><div class="ps-top"><span class="grow"><b>只退出这几样</b><small>选中的不再对${p.id === "owner" ? "你" : "这个人"}做</small></span></div><div class="ps-chips" data-outs="${p.id}">${KINDS.map(([ns, k, t]) => `<label class="ps-chip"><input type="checkbox" data-f="${ns}.optOut.${p.id}.${k}"${V(`${ns}.optOut.${p.id}.${k}`) ? " checked" : ""}><span>${t}</span></label>`).join("")}${p.in.map((s, i) => `<label class="ps-chip"><input type="checkbox" data-f="lab.people.${p.id}.${i}.optOut"${V(`lab.people.${p.id}.${i}.optOut`) ? " checked" : ""}><span>在${s.s}学习相处</span></label>`).join("")}</div></div>${outs(p) || isOn("out:" + p.id) ? `<button type="button" class="item" data-act="optout" data-id="${p.id}"><span class="grow"><b>移出退出名单</b><small>移出后，她会重新对这个人做这些事</small></span></button>` : ""}`));

  const BACKUPS = [["fun-20261223-2351.json", "12月23日 23:51", "改了少插话、吃醋", "18 KB"], ["SOUL.md.20261221-0210", "12月21日 02:10", "改了人设文件 SOUL.md", "4 KB"], ["lab-20261218-2136.json", "12月18日 21:36", "改了阿澈的相处方式", "18 KB"], ["fun-20261212-0005.json", "12月12日 00:05", "改了记仇、群梗", "17 KB"]];
  const backupPage = () => subbar("备份", "persona") + '<p class="ps-say">每次保存前的旧设置都在这里。要恢复，需要在服务器上把文件拷回去。</p>' + block(BACKUPS.map(([f, t, d, s]) => `<div class="item"><span class="grow"><b class="ps-bk-file">${f}</b><small>${d}，${t}</small></span><span class="dim num">${s}</span></div>`).join(""));
  const recentPage = () => subbar("最近触发", "persona") + block(recentRows(99)) + '<p class="ps-note">这里记的是她为什么这么做，不代表消息已经发到 QQ。</p>';

  const personaDetail = id => {
    if (!id || id === "recent") return recentPage();
    if (id === "scope") return scopePage(); if (id === "people") return peoplePage(); if (id === "backup") return backupPage(); if (id === "behavior") return behaviorPage();
    if (id === "play") return subbar("玩梗", "persona") + '<div class="block"><p class="ps-empty">黑客梗、简短回复、嘴硬这三个功能还在准备，你点头后才上线。</p><p class="ps-note">到时这里会有：总开关、概率、每日上限、按群开关、技术聊天里不玩梗的安全锁。</p></div>';
    if (id === "files") return subbar("人设文件", "persona") + '<p class="ps-say">改完下一轮对话就生效。前四个可以改，其余只能看。</p>' + block(FILES.map(f => go("persona/" + f.id, `<span class="ps-file">${f.n}</span>`, f.d, f.rw ? "" : '<span class="tag">只读</span>')).join(""));
    const f = FILES.find(x => x.id === id); if (f) return filePage(f);
    const g = GROUPS.find(x => "g-" + x.id === id); if (g) return groupPage(g);
    const p = PEOPLE.find(x => "p-" + x.id === id); if (p) return personPage(p);
    return ITEM[id]?.say ? itemPage(ITEM[id]) : gone("persona");
  };

  const syncPersona = () => {
    const main = $(".main");
    $$("[data-on]", main).forEach(el => { el.checked = isOn(el.dataset.on); });
    $$('input[type=checkbox][data-f], input[type=radio][data-f]', main).forEach(el => { const v = V(el.dataset.f); el.checked = el.type === "radio" ? v === el.value : !!v; });
    $$("[data-desc]", main).forEach(el => { el.textContent = ITEM[el.dataset.desc].d(); });
    $$("[data-outs]", main).forEach(el => $$("input", el).forEach(i => { i.disabled = isOn("out:" + el.dataset.outs); }));
    $(".ps-split", main).toggleAttribute("data-off", !isOn("master"));
    const sc = $("[data-scope]", main); if (sc) sc.textContent = scopeText();
    const ng = $("[data-newg]", main); if (ng) ng.textContent = newGroupText();
    const priv = $('[data-desc="private"]', main); if (priv) priv.textContent = isOn("private") ? "开着，只影响你和她单独聊天" : "关着，私聊里她按平时回答";
    $$(".ps-list .ps-fold", main).forEach(d => {
      if (!d.dataset.k?.startsWith("off-")) return;
      const off = $$("[data-on]", d).filter(x => !x.checked).map(x => ITEM[x.dataset.on].n), k = d.dataset.k.slice(4);
      $(`[data-offn="${k}"]`, d).textContent = off.length ? `另外 ${off.length} 项关着` : "刚打开的"; $(`[data-offs="${k}"]`, d).textContent = off.length ? off.join("、") : $$("[data-on]", d).map(x => ITEM[x.dataset.on].n).join("、");
    });
  };

  HS.page("behavior", () => page("", behaviorPage()));
  HS.page("persona", id => page(id.startsWith("file") ? "files" : "persona", split(personaList(id), personaDetail(id), id)), (main, id) => {
    if (id.startsWith("file")) { bind(main, "files", { view: (_, t) => { view = t.value; refresh(); } }); syncPersona(); }
    else bind(main, "persona", {
      who: (_, t) => { onlyOut = t.value === "out"; refresh(); },
      reset: async k => {
        if (!await twice(`「${ITEM[k].n}」恢复默认？`, "<p>这一整段设置都会回到默认值。</p>", "确定恢复默认吗？", "<p>旧设置会备份。其他还没保存的改动不会一起提交。恢复默认后还要保存才会生效。</p>", "恢复默认")) return;
        const s = STORE.persona, was = clone(s.now);
        for (const p of SWITCH[k] || []) if (p in s.def) s.now[p] = clone(s.def[p]);
        for (const sct of ITEM[k].f || []) for (const f of sct.f) for (const p of [f.p, f.q]) if (p && p in s.def) s.now[p] = clone(s.def[p]);
        if (k === "jealousy") s.now["fun.jealousy.otherBots"] = clone(s.def["fun.jealousy.otherBots"]);
        refresh(); toast(same(was, s.now) ? "已经是默认设置" : "已换回默认，还要保存才会生效");
      },
      grudge: async k => { const [a, b] = k.split("/"), p = GRUDGE.find(x => x.id === a), e = p.e.find(x => x.id === +b);
        if (!await twice("删除这条记仇？", `<div class="ps-quote">「${e.q}」</div>`, "确定删除吗？", "<p>删掉后已经改了，她不会再翻这笔旧账。旧文件会备份。不用再点保存。</p>", "确定删除")) return;
        p.e = p.e.filter(x => x !== e); GRUDGE = GRUDGE.filter(x => x.e.length); refresh(); toast("已经改了"); },
      tear: async k => { const p = GRUDGE.find(x => x.id === k);
        if (!await twice(`撕掉${p.n}的整本？`, `<p>会清空关于${p.n}的全部 ${p.e.length} 条。</p>`, "真的撕吗？", "<p>撕了就没了。旧文件会备份，恢复要在服务器上操作。</p>", "撕掉整本")) return;
        GRUDGE = GRUDGE.filter(x => x !== p); refresh(); toast(`撕掉了 ${p.e.length} 条`); },
      gag: async k => { const x = GAGS.find(y => y.id === +k); if (!await twice("删除这个梗？", `<div class="ps-quote">「${x.q}」</div>`, "确定删除吗？", "<p>删掉后已经改了，她不会再用这个梗。旧文件会备份。不用再点保存。</p>", "确定删除")) return; GAGS = GAGS.filter(y => y !== x); refresh(); toast("已经改了"); },
      botdel: k => { STORE.persona.now["fun.jealousy.otherBots"] = V("fun.jealousy.otherBots").filter((_, i) => i !== +k); refresh(); },
      botrename: async k => {
        const list = V("fun.jealousy.otherBots"), b = list[+k]; if (!b) return;
        const n = await ask({ title: "改名字", body: `<label class="ps-lab">名字<input class="ps-in" maxlength="20" autocomplete="off" value="${safe(b.n)}"></label><p class="ps-err" role="alert"></p>`, ok: "保存", read: d => {
          const name = $("input", d).value.trim();
          const err = !name || [...name].length > 20 ? "名字要 1 到 20 字" : list.some((x, i) => i !== +k && x.n === name) ? "已经有这个名字了" : "";
          $(".ps-err", d).textContent = err; return err ? undefined : name;
        } });
        if (!n) return;
        STORE.persona.now["fun.jealousy.otherBots"] = list.map((x, i) => i === +k ? { ...x, n } : x); refresh();
      },
      botadd: async () => {
        const n = await ask({ title: "添加机器人", body: '<label class="ps-lab">名字<input class="ps-in" data-x="n" maxlength="20" autocomplete="off" placeholder="群里怎么叫它"></label><label class="ps-lab">32 位 openid<input class="ps-in" data-x="id" maxlength="32" autocomplete="off" spellcheck="false" placeholder="32 位十六进制"></label><p class="ps-err" role="alert"></p>', ok: "添加", read: d => {
          const name = $("[data-x=n]", d).value.trim(), id = $("[data-x=id]", d).value.trim().toLowerCase();
          const err = !name ? "先写个名字" : !OID.test(id) ? "openid 要是 32 位十六进制" : V("fun.jealousy.otherBots").some(b => b.id === id || b.n === name) ? "已经在名单里了" : V("fun.jealousy.otherBots").length >= 20 ? "最多 20 个" : "";
          $(".ps-err", d).textContent = err; return err ? undefined : { id, n: name };
        } });
        if (n) { STORE.persona.now["fun.jealousy.otherBots"] = [...V("fun.jealousy.otherBots"), n]; refresh(); }
      },
      qsug: x => { const list = V("humanlike.quirk.phrases"); if (list.length >= 10) return toast("最多 10 条"); if (list.includes(x)) return toast("已经有这个词了"); STORE.persona.now["humanlike.quirk.phrases"] = [...list, x]; refresh(); },
      addgroup: () => {
        const id = ($("#ps-goid", main)?.value || "").trim().toLowerCase();
        if (!OID.test(id)) return toast("openid 要是 32 位十六进制");
        if (GROUPS.some(g => g.oid === id)) return toast("这个群已经在名单里了");
        if (GROUPS.length >= 100) return toast("最多 100 个群");
        const g = { id: "g" + id.slice(0, 8), n: "手动添加的群", oid: id };
        GROUPS = [...GROUPS, g]; bootGroup(g);
        STAT[g.id] = { today: 0, reply: 0, last: "还没有记录", people: [] };
        refresh(); toast("已经加上这个群");
      },
      addperson: () => {
        const id = ($("#ps-poid", main)?.value || "").trim().toLowerCase();
        if (!OID.test(id)) return toast("openid 要是 32 位十六进制");
        if (PEOPLE.some(p => p.oid === id)) return toast("这个人已经在名单里了");
        const p = { id: "p" + id.slice(0, 8), n: "手动添加", oid: id, in: [{ s: "手动添加", guess: "new", at: "刚刚", facts: {} }] };
        PEOPLE = [...PEOPLE, p];
        const s = STORE.persona;
        p.in.forEach((_, i) => { s.now[`lab.people.${p.id}.${i}.relationship`] = s.saved[`lab.people.${p.id}.${i}.relationship`] = s.def[`lab.people.${p.id}.${i}.relationship`] = "auto"; s.now[`lab.people.${p.id}.${i}.optOut`] = s.saved[`lab.people.${p.id}.${i}.optOut`] = true; });
        for (const [ns, k] of [...KINDS, ["humanlike", "all"], ["fun", "all"]]) s.now[`${ns}.optOut.${p.id}.${k}`] = s.saved[`${ns}.optOut.${p.id}.${k}`] = k === "all";
        SWITCH["out:" + p.id] = [`humanlike.optOut.${p.id}.all`, `fun.optOut.${p.id}.all`, ...p.in.map((_, i) => `lab.people.${p.id}.${i}.optOut`)];
        for (const q of SWITCH["out:" + p.id]) s.now[q] = s.saved[q] = true;
        refresh(); toast("已加入，先记成全部退出");
      },
      labsync: async () => {
        const s = STORE.persona;
        if (!s.remote) { s.remote = { "lab.features.selective.probability": 55 }; }
        const dirty = edited(s).length, conflicts = [];
        for (const [p, v] of Object.entries(s.remote)) {
          const mine = !same(s.saved[p], s.now[p]), theirs = !same(s.saved[p], v);
          if (mine && theirs && !same(s.now[p], v)) conflicts.push(s.label(p));
          else if (!mine) { s.now[p] = clone(v); s.saved[p] = clone(v); }
        }
        if (conflicts.length && !await ask({ title: "有设置被同时修改", body: `<p>${conflicts.join("、")}有冲突。继续会保留你对这些项目的修改，并同步其他设置。核对后还需手动保存。</p>`, ok: "保留我的改动" })) return;
        for (const [p, v] of Object.entries(s.remote)) if (!same(s.now[p], s.saved[p])) s.saved[p] = clone(v);
        s.remote = null; s.rev++;
        refresh(); toast(dirty ? "已同步，当前改动还要保存" : "已读取最新设置与记录");
      },
      resume: async () => { if (stopQuiet()) return; if (!await ask({ title: "恢复主动找你？", body: "<p>不会马上发消息，1 分钟内生效。点恢复后已经改了，不用再点保存。</p>", ok: "恢复" })) return; dmPaused = false; refresh(); toast("已经改了，1 分钟内生效"); },
      forget: async k => { const [a, i] = k.split("/"), p = PEOPLE.find(x => x.id === a), s = p.in[i];
        if (stopQuiet()) return;
        if (!await twice("重置这段关系？", `<p>${p.n}在「${s.s}」的相处方式、称呼、口味和猜拳比分都会清掉。</p>`, "确定重置吗？", "<p>她会当作刚认识。其他群不受影响，退出的选择会保留。重置后已经改了，不用再点保存。</p>", "确认重置")) return;
        s.facts = {}; s.guess = "new"; const q = `lab.people.${a}.${i}.relationship`; STORE.persona.now[q] = STORE.persona.saved[q] = "auto"; refresh(); toast("已经改了"); },
      jump: k => $(`[data-sec="${k}"]`, main).scrollIntoView(),
      cleargroups: () => { for (const g of GROUPS) if (isOn("g:" + g.id)) flip("g:" + g.id, false); refresh(); toast("这些群都关掉了，还要保存才会生效"); },
      gunset: async id => {
        const g = GROUPS.find(x => x.id === id); if (!g) return;
        if (!await twice(`「${g.n}」恢复默认？`, "<p>这个群会重新跟着总设置，单独关掉的项目和单独改过的数值都会清掉。</p>", "确定恢复默认吗？", "<p>旧设置会备份。其他还没保存的改动不会一起提交。恢复默认后还要保存才会生效。</p>", "恢复默认")) return;
        const s = STORE.persona;
        for (const p of SWITCH["g:" + g.id]) s.now[p] = clone(s.def[p]);
        for (const k of KINDS) s.now[groupPath(g.id, k)] = true;
        for (const p of Object.keys(s.now)) if (p.includes(`.perGroup.${g.id}.`)) s.now[p] = clone(s.def[p] ?? null);
        refresh(); toast("这个群已换回默认，还要保存才会生效");
      },
      optout: k => {
        const p = PEOPLE.find(x => x.id === k); if (!p) return;
        const s = STORE.persona;
        for (const [ns, kind] of [...KINDS, ["humanlike", "all"], ["fun", "all"]]) s.now[`${ns}.optOut.${p.id}.${kind}`] = false;
        p.in.forEach((_, i) => { s.now[`lab.people.${p.id}.${i}.optOut`] = false; });
        refresh(); toast("已移出退出名单，还要保存才会生效");
      },
    }, p => {
      const m = "humanlike.c2cMerge.", now = STORE.persona.now;
      if (p.startsWith(m)) { // 三个等待时间要保持从短到长
        const [a, b, c] = ["minMs", "maxMs", "totalMs"].map(k => now[m + k]), hi = p.endsWith("minMs") ? Math.max(a, b) : p.endsWith("totalMs") ? Math.min(b, c) : b;
        now[m + "maxMs"] = hi; now[m + "totalMs"] = Math.max(c, hi); now[m + "minMs"] = Math.min(a, hi);
        for (const k of ["minMs", "maxMs", "totalMs"]) { const el = $(`[data-f="${m + k}"]`, main); if (el) el.value = now[m + k] / 1000; }
        syncSave();
      }
      if (p.startsWith("lab.") && !STORE.persona.remote) STORE.persona.remote = { "lab.features.selective.probability": 55 };
      syncPersona();
    });
    main.addEventListener("change", e => { const k = e.target.dataset.on; if (k) { flip(k, e.target.checked); if (String(k).startsWith("g:") || k === "master" || k === "private") { if (!STORE.persona.remote) STORE.persona.remote = { "lab.features.selective.probability": 55 }; } syncSave(); syncPersona(); } });
    syncPersona(); mountList(main, "persona", id);
  });

  // ================= 语音 =================

  let VOICES = [
    { id: "hoshino", fid: "7a1c2e90b4d84f2a91c6e8b0d5f3172a", n: "星野", alias: "hoshino", lock: 1, call: "星野、默认", lang: "日语", out: "中文、日语、英语", like: "1.2 万", use: "38.6 万", d: "平时说话用的声音" },
    { id: "shiroko", fid: "8b2d3f01c5e9503b02d7f9c1e604283b", n: "白子", alias: "shiroko_ja", call: "白子、日配白子", lang: "日语", out: "中文、日语", like: "8420", use: "21.3 万", d: "冷静一点的声音" },
    { id: "narrator", fid: "9c3e4012d6fa614c13e80ad2f715394c", n: "午夜电台", alias: "night_radio", call: "电台、主播", lang: "中文", out: "中文、英语", like: "2310", use: "6.4 万", d: "念长一点的内容" },
    { id: "genki", fid: "0d4f5123e70b725d24f91be308264a5d", n: "元气店员", alias: "genki_shop", call: "店员", lang: "日语", out: "中文、日语", like: "960", use: "1.1 万", d: "" },
  ];
  const FOUND = [
    { id: "1e5a6234f81c836e350a2cf419375b6e", n: "星野（睡前版）", by: "momo", lang: "日语", use: "4.2 万", like: "2100" },
    { id: "2f6b7345092d947f461b3d0520486c7f", n: "星野 广播剧", by: "小夜", lang: "中文", use: "1.8 万", like: "980" },
    { id: "307c84561a3ea580572c4e1631597d80", n: "图书馆管理员", by: "paper", lang: "中文", use: "9200", like: "640" },
    { id: "418d95672b4fb691683d5f27426a8e91", n: "海边民宿老板", by: "shio", lang: "日语", use: "3100", like: "210" },
    { id: "529e06783c50c7a2794e6038537b9fa2", n: "夜班店员", by: "hana", lang: "韩语", use: "1800", like: "140" },
  ];
  const VV_LANGS = [["", "全部语言"], ["中文", "中文"], ["日语", "日语"], ["英语", "英语"], ["韩语", "韩语"], ["法语", "法语"], ["德语", "德语"], ["西语", "西语"]];
  const voiceCover = v => `<span class="ps-cov" aria-hidden="true">${v.lock ? cat({ gw: 1, qq: 1 }) : `<i>${safe([...(v.n || "?")][0] || "?")}</i>`}</span>`;
  const fishLink = id => `<a class="btn" href="https://fish.audio/m/${safe(id)}" target="_blank" rel="noopener noreferrer">Fish 页面</a>`;
  const EMO = ["happy", "sad", "angry", "shy", "sleepy", "excited", "whisper", "surprised", "relaxed"];
  const RULES = [
    F.sw("voice.enabled", "在群里发语音", "关掉后只发文字", true), F.pct("voice.probability", "多常发", "每次回复变成语音的机会", .12, .01),
    F.num("voice.cooldownReplies", "发过后至少隔", "免得连着好几条都是语音", 4, 0, 100, "条"), F.num("voice.dailyLimit", "每群每天最多", "填 0 就是不限", 20, 0, 1000, "条"), F.num("voice.maxChars", "一条最多说", "超过就改发文字", 60, 1, 200, "字"),
    F.sw("voice.explicitRequestOverride", "有人点名要语音就发", "不看概率，也不管刚发过没有", true), F.sw("voice.exclusiveWithSticker", "发了语音就不配表情", "关掉后各算各的，但一条消息只带一样", true),
    F.sw("voice.defaultEnabled", "新加的群默认发语音", "", false), F.text("voice.tz", "时区", "新加坡时间。不发语音的时段和每日条数按它算", "Asia/Singapore", 40),
  ];
  const TTS = [
    F.pick("fish.referenceId", "默认声音", "没点名时都用它", "hoshino", () => VOICES.map(v => [v.id, v.n])),
    F.range("fish.temperature", "起伏", "越高越有感情，越低越平稳", .5, 0, 1, .05), F.range("fish.topP", "变化", "越高每次念法越不一样", .6, 0, 1, .05),
    F.sw("fish.perSentence", "一句一句合成", "长句更自然，也更慢", true), F.sw("fish.stripLeadingUm", "去掉开头的「嗯……」", "有些声音开头爱拖一声", true), F.num("fish.timeoutSec", "每句最多等", "超时就改发文字", 20, 3, 120, "秒", { step: .1 }),
    F.sw("voiceEmotion.enabled", "让她标出语气", "回复里带上开心、委屈这样的标记，念的时候照着来", true), F.sw("fish.emotionTags", "每句都带语气", "关掉后只在她标了的地方变", true),
    F.pick("fish.defaultTag", "没标的时候用", "", "relaxed", () => [["", "不加语气"], ...EMO.map(x => [x, x])]), F.multi("voiceEmotion.markers", "她可以用的语气", "一个都不选就是全部可用", ["开心", "委屈", "困"], () => Object.keys(STORE.voice.now["fish.emotionMap"])),
  ];
  {
    const { init, reg } = collect([...RULES, ...TTS, ...GROUPS.map(g => F.num(`voice.perConversation.${g.id}.probability`, g.n, "", g.id === "game" ? .25 : null, 0, 100, "%", { x: .01, blank: () => Math.round(STORE.voice.now["voice.probability"] * 100) }))]);
    for (const g of GROUPS) init[`voice.perConversation.${g.id}.enabled`] = g.id !== "fe";
    init["voice.quietHours"] = [{ start: "00:30", end: "08:00" }];
    init["fish.emotionMap"] = { 开心: "happy", 委屈: "sad", 生气: "angry", 害羞: "shy", 困: "sleepy", 激动: "excited", 小声: "whisper" };
    store("voice", init, reg, p => p.includes("perConversation") ? GROUPS.find(g => p.includes(`.${g.id}.`)).n : { "voice.quietHours": "不发语音的时段", "fish.emotionMap": "语气对照表" }[p] || reg[p].t, "已保存，下一条语音生效");
  }
  const X = p => STORE.voice.now[p];
  const vf = (...ps) => ctls("voice", ps.map(p => STORE.voice.fields[p]));
  // 隔 c 条、每次有 p 的机会：平均每 c + 1/p 条出一次；一个群一天按 70 条回复算
  const est = (p, one) => { if (!p) return "现在基本不会发语音"; const every = X("voice.cooldownReplies") + 1 / p, cap = X("voice.dailyLimit"), n = Math.round(70 / every); return `大约每 ${Math.round(every)} 条回复发一条，${one ? "一天" : "每个群一天"} ${cap && n > cap ? cap : n} 条左右`; };
  const TODAY = { moyu: 6, fe: 0, game: 3 };
  let voiceRulesOn = true;
  const vToday = g => { const n = TODAY[g.id] || 0, cap = X("voice.dailyLimit"); return `今天 ${n}${cap ? ` / ${cap}` : "，不限"} 条`; };
  const vGroupNote = g => { const own = X(`voice.perConversation.${g.id}.probability`), p = own ?? X("voice.probability"), on = X(`voice.perConversation.${g.id}.enabled`); return `${vToday(g)}${own != null ? `，单独设成 ${Math.round(own * 100)}%` : ""}${on ? `，${est(p, 1)}` : ""}`; };
  const voiceOff = () => subbar("语音", "hoshino") + `<div class="block"><div class="item ps-col"><span class="grow"><b>未启用</b><small>现在由她自己决定什么时候发语音。启用后可以在这里控制概率、冷却、静默时段和每日上限。</small></span><button type="button" class="btn pri" data-act="venable">启用</button></div></div>`;
  const playBtn = v => `<button type="button" class="ib ps-play" data-act="play" data-id="${v.id}" aria-label="试听${v.n}" aria-pressed="false">${icon("play")}</button>`;
  let playT, playId = "", playP = 0, playState = "";
  const stopPlay = () => { clearTimeout(playT); clearInterval(playT); playId = ""; playP = 0; playState = ""; $$("[data-act=play]").forEach(b => { b.setAttribute("aria-pressed", "false"); b.innerHTML = icon("play"); b.removeAttribute("data-st"); }); $$("[data-prog]").forEach(el => { el.style.setProperty("--v", "0%"); el.hidden = true; }); $$("[data-playnote]").forEach(el => { el.hidden = true; }); };
  const paintPlay = () => {
    $$("[data-prog]").forEach(el => { const on = el.dataset.prog === playId && playState; el.hidden = !on; if (on) el.style.setProperty("--v", playP + "%"); });
    $$("[data-playnote]").forEach(el => { el.hidden = !(el.dataset.playnote === playId && playState); });
    $$("[data-act=play]").forEach(b => { const on = b.dataset.id === playId; b.setAttribute("aria-pressed", on ? "true" : "false"); b.dataset.st = on ? playState : ""; b.innerHTML = icon(on && playState === "play" ? "stop" : "play"); b.setAttribute("aria-label", on && playState === "load" ? "正在准备试听" : on && playState === "play" ? "停止试听" : "试听"); });
  };
  const play = (k, b) => {
    if (playId === k && playState === "play") return stopPlay();
    stopPlay(); playId = k; playState = "load"; paintPlay();
    playT = setTimeout(() => {
      playState = "play"; playP = 0; paintPlay();
      playT = setInterval(() => { playP = Math.min(100, playP + 8); paintPlay(); if (playP >= 100) stopPlay(); }, 180);
    }, 420);
  };
  const playMeter = id => `<div class="ps-meter" data-prog="${id}" hidden><i></i></div><p class="ps-note" data-playnote="${id}" hidden>正在播放</p>`;
  const quietRows = () => X("voice.quietHours").map((q, i) => `<div class="item"><div class="ps-pair grow"><input class="ps-in num" type="time" value="${q.start}" data-chg="quiet" data-id="${i}/start" aria-label="第 ${i + 1} 段开始">到<input class="ps-in num" type="time" value="${q.end}" data-chg="quiet" data-id="${i}/end" aria-label="第 ${i + 1} 段结束">${q.start && q.end && q.end <= q.start ? '<span class="tag">跨零点</span>' : ""}<button type="button" class="ib" data-act="quietdel" data-id="${i}" aria-label="删除第 ${i + 1} 段">${icon("close")}</button></div></div>`).join("") + (X("voice.quietHours").length < 6 ? `<button type="button" class="item" data-act="quietadd">${icon("plus")}<span class="grow"><b>加一段</b></span></button>` : `<p class="ps-note">最多 6 段</p>`);

  const PLUGIN_VOICE = "星野 v3";
  const voiceHome = () => { if (!voiceRulesOn) { const cur = VOICES.find(v => v.id === X("fish.referenceId") || v.fid === X("fish.referenceId")) || { id: X("fish.referenceId"), fid: X("fish.referenceId"), n: "手动填写的声音", lock: 0 }; return voiceOff() + sec("她的声音", block(`<div class="item ps-row">${playBtn(cur)}${voiceCover(cur)}<a href="#/voice/v-${cur.id}"><span class="grow"><b>${cur.n}</b><small>现在用的声音。插件页当前音色是「${PLUGIN_VOICE}」，以插件页为准</small></span></a></div>${playMeter(cur.id)}` + go("voice/library", "音色库", `${VOICES.length} 个声音，可以点名换着用`) + go("voice/tts", "合成设置", "起伏、语气、超时"))); } const cur = VOICES.find(v => v.id === X("fish.referenceId") || v.fid === X("fish.referenceId")) || { id: X("fish.referenceId"), fid: X("fish.referenceId"), n: "手动填写的声音", lock: 0 }; return subbar("语音", "hoshino") + `<div class="cols"><div>${block(vf("voice.enabled", "voice.probability") + `<p class="ps-est" data-est>${est(X("voice.probability"))}</p>`)}
    ${sec("各个群", block(GROUPS.map(g => `<label class="item"><span class="av">${g.n[0]}</span><span class="grow"><b>${g.n}</b><small class="num">${vGroupNote(g)}</small></span>${sw(`data-f="voice.perConversation.${g.id}.enabled"`, X(`voice.perConversation.${g.id}.enabled`))}</label>`).join(""), 66))}</div>
    <div>${sec("她的声音", block(`<div class="item ps-row">${playBtn(cur)}${voiceCover(cur)}<a href="#/voice/v-${cur.id}"><span class="grow"><b>${cur.n}</b><small>现在用的声音。插件页当前音色是「${PLUGIN_VOICE}」，以插件页为准</small></span></a></div>${playMeter(cur.id)}` + go("voice/library", "音色库", `${VOICES.length} 个声音，可以点名换着用`) + go("voice/tts", "合成设置", "起伏、语气、超时")))}
    ${sec("", block(go("voice/rules", "发语音规则", `隔 ${X("voice.cooldownReplies")} 条，每天最多 ${X("voice.dailyLimit") || "不限"} 条，${X("voice.quietHours").map(q => `${q.start} 到 ${q.end} 不发`).join("，") || "全天都会发"}`)))}</div></div>`; };
  const voiceRules = () => { if (!voiceRulesOn) return deep(voiceOff()); return deep(subbar("发语音规则", "voice")) + `<p class="ps-say">不发语音的时段和每日条数按新加坡时间（Asia/Singapore）。音色以插件页为准，现在是「星野 v3」。</p><div class="cols"><div>${sec("", block(vf("voice.cooldownReplies", "voice.dailyLimit", "voice.maxChars", "voice.explicitRequestOverride", "voice.exclusiveWithSticker")))}${sec("不发语音的时段", block(quietRows()))}</div>
    <div>${sec("各群单独的概率", block(GROUPS.map(g => `<p class="ps-note num">${safe(g.n)}，${vGroupNote(g)}</p>` + vf(`voice.perConversation.${g.id}.probability`) + (X(`voice.perConversation.${g.id}.probability`) != null ? `<button type="button" class="item" data-act="vunset" data-id="${g.id}"><span class="grow">「${safe(g.n)}」恢复默认</span></button>` : "")).join("")) + '<p class="ps-note">留空就跟着总概率。私聊暂时不发语音。</p>')}${sec("", block(vf("voice.defaultEnabled", "voice.tz")))}
    ${sec("", block('<button type="button" class="item ps-danger" data-act="handoff"><span class="grow"><b>不用这些规则，让她自己决定</b><small>概率、时段和各群设置都会清掉</small></span></button>'))}</div></div>`; };
  const voiceTts = () => { const def = VOICES.find(v => v.lock), curId = X("fish.referenceId"), known = VOICES.some(v => v.id === curId || v.fid === curId); return deep(subbar("合成设置", "voice")) + `<div class="cols"><div>${sec("声音", block(vf("fish.referenceId", "fish.temperature", "fish.topP", "fish.perSentence", "fish.stripLeadingUm", "fish.timeoutSec") + `<div class="item ps-col"><label class="ps-top" for="ps-vman"><span class="grow"><b>手动填写 32 位编号</b><small>库里没有的声音，可以直接填 Fish 编号</small></span></label><div class="ps-add"><input class="ps-in" id="ps-vman" maxlength="32" autocomplete="off" spellcheck="false" value="${known ? "" : safe(curId)}" placeholder="32 位十六进制" data-enter="vmanual"><button type="button" class="btn" data-act="vmanual">使用这个编号</button></div></div>`))}
    ${sec("引擎", block(`<div class="item"><span class="grow"><b>Fish Audio S3 Pro</b><small>合成失败时改发文字，不会换成收费引擎</small></span><span class="tag">免费版</span></div>${freeSynced ? "" : `<div class="item ps-col"><p class="ps-warn">QQ 语音配置和免费版不一致，可能用到其他引擎。</p><button type="button" class="btn" data-act="freesync">同步免费版设置</button></div>`}${def && def.fid !== curId && def.id !== curId ? `<div class="item ps-col"><p class="ps-warn">默认声音和音色库标记的默认不一致</p><p class="ps-note">这里用的是 ${safe(curId)}，音色库标记的默认是 ${safe(def.n)}（${safe(def.fid)}）。不会自动改，也不影响保存。</p></div>` : ""}<div class="item"><span class="grow"><b>密钥</b><small>在「权限」里更换</small></span><span class="ps-right">已配置</span></div>`))}</div>
    <div>${sec("语气", block(vf("voiceEmotion.enabled", "fish.emotionTags", "fish.defaultTag", "voiceEmotion.markers") + fold("emo", "语气对照表", `${Object.keys(X("fish.emotionMap")).length} 条，中文语气对应引擎的标签`, Object.entries(X("fish.emotionMap")).map(([k, t], i) => `<div class="item ps-col"><div class="ps-pair grow"><input class="ps-in" value="${safe(k)}" maxlength="8" data-chg="emok" data-id="${i}" aria-label="第 ${i + 1} 条的中文语气"><select class="ps-in" data-chg="emov" data-id="${i}" aria-label="第 ${i + 1} 条的标签">${[...new Set([...EMO, t])].map(x => `<option${x === t ? " selected" : ""}>${x}</option>`).join("")}</select><button type="button" class="ib" data-act="emodel" data-id="${safe(k)}" aria-label="删除「${safe(k)}」">${icon("close")}</button></div></div>`).join("") + `<button type="button" class="item" data-act="emoadd">${icon("plus")}<span class="grow"><b>加一条</b></span></button><button type="button" class="item" data-act="emoreset"><span class="grow"><b>对照表恢复默认</b></span></button>`)))}
    <div class="ps-acts"><button type="button" class="btn" data-act="ttsreset">全部恢复默认</button></div></div></div>`; };
  let line = "", query = "", vlang = "", freeSynced = false, handbookDirty = true;
  const foundRows = () => { const l = FOUND.filter(x => (x.n + x.by).includes(query) && (!vlang || x.lang === vlang)); return !query ? '<p class="ps-empty">输入角色名开始找</p>' : l.length ? l.map(v => `<div class="item ps-col ps-found"><div class="ps-found-top">${playBtn(v)}${voiceCover(v)}<span class="grow"><b>${safe(v.n)}</b><small class="num">${safe(v.by)} 上传，${v.lang}，用过 ${v.use} 次</small></span></div><div class="ps-acts">${VOICES.some(x => x.fid === v.id || x.id === v.id) ? '<span class="tag">已在库里</span>' : `<button type="button" class="btn" data-act="addvoice" data-id="${v.id}">加入</button>`}${fishLink(v.id)}</div></div>${playMeter(v.id)}`).join("") : '<p class="ps-empty">没找到，换个名字或语言试试</p>'; };
  const voiceLib = () => deep(subbar("音色库", "voice")) + `<div class="cols"><div>${block(`<div class="item ps-col"><label class="ps-top" for="ps-line"><span class="grow"><b>试听台词</b><small>同一句会用缓存，不占试听次数。</small></span></label><input class="ps-in" id="ps-line" maxlength="40" value="${safe(line)}" data-chg="line" placeholder="老师，今天也要一起偷懒吗？"></div>`)}
    ${sec("已有的声音", block(VOICES.map(v => `<div class="item ps-row">${playBtn(v)}${voiceCover(v)}<a href="#/voice/v-${v.id}"><span class="grow"><b>${safe(v.n)}</b><small class="cut">${v.lock ? "平时都用它，已锁定" : `说「用${safe(v.call.split("、")[0])}的声音」就换成它`}</small></span>${v.lock ? '<span class="tag">默认</span>' : ""}${chev}</a></div>${playMeter(v.id)}`).join("")))}</div>
    <div>${sec("找新的声音", `<div class="ps-find"><label class="find">${icon("search")}<input id="ps-vq" value="${safe(query)}" data-enter="findvoice" placeholder="角色名" aria-label="搜索声音" enterkeyhint="search"></label><button type="button" class="btn" data-act="findvoice">搜索</button></div><div class="item ps-col"><label class="ps-top" for="ps-vlang"><span class="grow"><b>语言</b></span></label><select class="ps-in" id="ps-vlang" data-chg="vlang">${VV_LANGS.map(([k, t]) => `<option value="${k}"${vlang === k ? " selected" : ""}>${t}</option>`).join("")}</select></div><div class="sec">${block(foundRows())}</div>`)}
    ${sec("", block(`<div class="item ps-col"><label class="ps-top" for="ps-url"><span class="grow"><b>用链接添加</b><small>贴 fish.audio 上的声音链接，或直接填 32 位编号</small></span></label><div class="ps-add"><input class="ps-in" id="ps-url" inputmode="url" autocomplete="off" placeholder="fish.audio/m/…" data-enter="byurl"><button type="button" class="btn" data-act="byurl">添加</button></div></div>`))}
    ${sec("", block(fold("vv-adv", "高级", "手改过音色库之后，可以重建手册表格", `<p class="ps-note">添加和删除时会自动重建。这里只改「音色手册」里的表格，其余文字不动。</p><div class="ps-acts"><button type="button" class="btn" data-act="vvregen">重建手册表格</button></div>`)))}</div></div>`;
  const voiceOne = v => deep(subbar(safe(v.n), "voice/library")) + `<div class="ps-form"><p class="ps-say">${v.lock ? "默认声音。已锁定，不能删除。" : "备用声音，只在有人点名时用。"}</p>${block(`<div class="item ps-row">${playBtn(v)}${voiceCover(v)}<div class="item grow"><span class="grow"><b>试听</b><small>${safe(line || "老师，今天也要一起偷懒吗？")}</small></span></div></div>${playMeter(v.id)}` + [["别名", v.alias || "—"], ["怎么叫它", v.call], ["编号", v.fid || v.id], ["原声", v.lang], ["能说", v.out], ["点赞", v.like], ["用过", v.use + " 次"], ["用途", v.d || "没写"]].map(([a, b]) => `<div class="item ps-fact"><span class="grow">${a}</span><span class="ps-right num ps-wrap">${safe(b)}</span></div>`).join("") + `<div class="item">${fishLink(v.fid || v.id)}</div>`)}${v.lock ? "" : `<div class="ps-acts"><button type="button" class="btn ps-bad" data-act="delvoice" data-id="${v.id}">${icon("trash")}删除这个声音</button></div>`}</div>`;
  const addVoice = async v => {
    if (stopQuiet()) return;
    const fid = v.fid || v.id;
    const r = await ask({ title: `加入「${safe(v.n)}」`, body: `<p>Fish 编号 <span class="ps-file">${safe(fid)}</span>。只在有人点名时用，默认声音不变。</p><label class="ps-lab">别名，2 到 24 位小写字母、数字或下划线<input class="ps-in" data-x="alias" maxlength="24" autocomplete="off" autocapitalize="off" placeholder="比如 shiroko_ja"></label><label class="ps-lab">怎么叫它，用逗号隔开，最多 10 个<input class="ps-in" data-x="call" maxlength="80" autocomplete="off" placeholder="白子，日配白子"></label><label class="ps-lab">用途，可以不填<input class="ps-in" data-x="d" maxlength="120" autocomplete="off"></label><p class="ps-err" role="alert"></p>`, ok: "下一步", read: d => {
      const alias = $("[data-x=alias]", d).value.trim(), c = $("[data-x=call]", d).value.split(/[,，、]/).map(x => x.trim()).filter(Boolean), desc = $("[data-x=d]", d).value.trim();
      const err = !/^[a-z][a-z0-9_]{1,23}$/.test(alias) ? "别名要 2 到 24 位小写字母、数字或下划线，字母开头" : !c.length ? "至少写一个叫法，不然没法点名" : c.length > 10 ? "中文叫法最多 10 个" : c.some(x => x.length > 16 || /[|`]/.test(x)) ? "每个叫法 1 到 16 字，不能含 | 或 `" : desc.length > 120 || /[|\r\n]/.test(desc) ? "用途最多 120 字一行，不能含 |" : VOICES.some(x => x.alias === alias) ? "这个别名已经有了" : "";
      $(".ps-err", d).textContent = err; return err ? undefined : { alias, call: c.join("、"), d: desc };
    } });
    if (!r) return;
    if (!await ask({ title: "确认添加音色", body: `<p><b>${safe(v.n)}</b>${v.by ? `，${safe(v.by)} 上传` : ""}</p><p>别名 ${safe(r.alias)}，叫法 ${safe(r.call)}。手册表格会新增一行。仅在点名时使用，默认音色不变。</p>`, ok: "确认添加" })) return;
    VOICES = [...VOICES, { out: "中文", like: v.like || "0", use: v.use || "0", lang: v.lang || "未知", fid, ...v, ...r, id: r.alias }]; handbookDirty = true; refresh(); toast("已加入音色库");
  };

  HS.page("voice", id => page("voice", id === "rules" ? voiceRules() : id === "tts" ? voiceTts() : id === "library" ? voiceLib() : id.startsWith("v-") ? (v => v ? voiceOne(v) : gone("voice/library"))(VOICES.find(v => "v-" + v.id === id)) : voiceHome()), main => {
    const s = STORE.voice, put = (p, v) => { s.now[p] = v; refresh(); };
    bind(main, "voice", {
      play, line: (_, t) => { line = t.value.trim(); }, vlang: (_, t) => { vlang = t.value; refresh(); },
      quiet: (k, t) => { const [i, e] = k.split("/"); if (!t.value) { t.value = X("voice.quietHours")[i][e]; return; } s.now["voice.quietHours"] = X("voice.quietHours").map((q, n) => n === +i ? { ...q, [e]: t.value } : q); syncSave(); },
      quietadd: () => put("voice.quietHours", [...X("voice.quietHours"), { start: "12:00", end: "14:00" }]), quietdel: i => put("voice.quietHours", X("voice.quietHours").filter((_, n) => n !== +i)),
      handoff: async () => { if (stopQuiet()) return; if (!await twice("关闭语音规则？", "<p>整段语音设置会被拿掉，之后由她自己决定什么时候发语音。</p>", "确定关闭吗？", "<p>概率、冷却、静默时段和各群设置都会清掉。旧设置会备份，需要时可以从备份恢复。</p>", "确定关闭")) return; voiceRulesOn = false; refresh(); toast("已交给她决定，约 5 秒后生效"); },
      venable: async () => { if (stopQuiet()) return; if (!await ask({ title: "启用语音规则？", body: `<p>会写入一套默认值：概率 ${Math.round((RULES.find(f => f.p === "voice.probability")?.v ?? .12) * 100)}%、冷却 ${RULES.find(f => f.p === "voice.cooldownReplies")?.v ?? 4} 条、每群每天最多 ${RULES.find(f => f.p === "voice.dailyLimit")?.v ?? 20} 条。之后随时可以调。</p>`, ok: "启用" })) return; for (const f of RULES) s.now[f.p] = clone(f.v); s.now["voice.quietHours"] = [{ start: "00:30", end: "08:00" }]; voiceRulesOn = true; refresh(); toast("已启用，约 5 秒后生效"); },
      emodel: k => { const m = { ...X("fish.emotionMap") }; delete m[k]; s.now["voiceEmotion.markers"] = X("voiceEmotion.markers").filter(x => x !== k); put("fish.emotionMap", m); },
      emok: (i, t) => {
        const ent = Object.entries(X("fish.emotionMap")), old = ent[+i]?.[0], k = t.value.trim();
        if (!old) return;
        if (!k || k.length > 8 || /[【】[\]]/.test(k)) { toast("语气要 1 到 8 字，不能带括号"); t.value = old; return; }
        if (k !== old && X("fish.emotionMap")[k]) { toast("已经有这个语气了"); t.value = old; return; }
        ent[+i] = [k, ent[+i][1]]; s.now["fish.emotionMap"] = Object.fromEntries(ent);
        s.now["voiceEmotion.markers"] = X("voiceEmotion.markers").map(x => x === old ? k : x); syncSave();
      },
      emov: (i, t) => { const ent = Object.entries(X("fish.emotionMap")); if (!ent[+i]) return; ent[+i] = [ent[+i][0], t.value]; s.now["fish.emotionMap"] = Object.fromEntries(ent); syncSave(); },
      vmanual: () => {
        const id = ($("#ps-vman", main)?.value || "").trim().toLowerCase();
        if (!OID.test(id)) return toast("编号要是 32 位十六进制");
        s.now["fish.referenceId"] = id; refresh();
      },
      vunset: id => { s.now[`voice.perConversation.${id}.probability`] = null; refresh(); },
      emoadd: async () => { const r = await ask({ title: "加一条语气", body: `<label class="ps-lab">中文语气<input class="ps-in" maxlength="8" autocomplete="off" placeholder="比如：得意"></label><label class="ps-lab">对应的标签<select class="ps-in">${EMO.map(x => `<option>${x}</option>`).join("")}</select></label><p class="ps-err" role="alert"></p>`, ok: "添加", read: d => { const k = $("input", d).value.trim(), err = !k ? "先写一个语气" : /[【】[\]]/.test(k) ? "不能带括号" : X("fish.emotionMap")[k] ? "已经有这个语气了" : Object.keys(X("fish.emotionMap")).length >= 60 ? "最多 60 条" : ""; $(".ps-err", d).textContent = err; return err ? undefined : [k, $("select", d).value]; } }); if (r) put("fish.emotionMap", { ...X("fish.emotionMap"), [r[0]]: r[1] }); },
      emoreset: async () => { if (stopQuiet()) return; if (!await twice("语气对照表恢复默认？", "<p>对照表会回到默认的几条。不在默认表里的可用语气需要你重新选。</p>", "确定恢复默认吗？", "<p>旧设置会备份。其他还没保存的改动不会一起提交。恢复默认后还要保存才会生效。</p>", "恢复默认")) return; s.now["fish.emotionMap"] = { 开心: "happy", 委屈: "sad", 生气: "angry", 害羞: "shy", 困: "sleepy", 激动: "excited", 小声: "whisper" }; refresh(); toast("已换回默认，还要保存才会生效"); },
      ttsreset: async () => { if (stopQuiet()) return; if (!await twice("全部语音设置恢复默认？", "<p>情绪标记、音色和合成参数会恢复默认。引擎仍为 Fish S3 Pro 免费版。</p>", "确定恢复默认吗？", "<p>旧设置会备份。其他还没保存的改动不会一起提交。恢复默认后还要保存才会生效。</p>", "恢复默认")) return; for (const f of TTS) s.now[f.p] = clone(f.v); refresh(); toast("已换回默认，还要保存才会生效"); },
      freesync: async () => { if (stopQuiet()) return; if (!await ask({ title: "同步免费版设置？", body: "<p>只把 QQ 语音切到 Fish 免费版，并关掉付费回退。已保存的音色和情绪设置会留下，页面上还没保存的改动会丢掉。</p>", ok: "同步" })) return; freeSynced = true; refresh(); toast("已同步免费版设置"); },
      findvoice: () => { query = $("#ps-vq", main).value.trim(); refresh(); }, addvoice: k => { if (stopQuiet()) return; addVoice(FOUND.find(x => x.id === k)); },
      byurl: () => { if (stopQuiet()) return; const raw = $("#ps-url", main).value.trim(), m = /^(?:https?:\/\/)?(?:www\.)?fish\.audio\/(?:[a-z-]+\/)?m\/([0-9a-f]{32})\/?$/i.exec(raw) || /^([0-9a-f]{32})$/i.exec(raw); if (!m) return toast("链接不对，要像 fish.audio/m/ 加 32 位编号，或直接填 32 位编号"); if (VOICES.some(v => v.fid === m[1].toLowerCase())) return toast("这个声音已经在库里了"); addVoice({ id: m[1].toLowerCase(), fid: m[1].toLowerCase(), n: "新声音" }); },
      vvregen: async () => {
        if (stopQuiet()) return;
        if (!handbookDirty) return toast("手册表格已经是最新的，不用重建");
        const rows = VOICES.map(v => `${v.alias || v.id}  ${v.n}  ${v.fid}`).join("\n");
        if (!await twice("重建手册表格？", `<p>会把表格数据行改成下面这样，旧手册自动备份：</p><pre class="ps-pre">${safe(rows)}</pre>`, "确定重建吗？", "<p>表头和其余说明文字不动。</p>", "确定重建")) return;
        handbookDirty = false; toast("已重建，旧手册已备份");
      },
      delvoice: async k => { if (stopQuiet()) return; const v = VOICES.find(x => x.id === k); if (v?.lock) return toast("默认音色（星野）已锁定，不能删除"); if (!await twice(`确认删除音色 ${safe(v.n)}？`, `<p>${safe(v.n)}，编号 ${safe(v.fid)}。手册表格会删掉这一行。</p>`, "确定删除吗？", `<p>删除后还剩 ${VOICES.length - 1} 个音色，旧文件会自动备份。</p>`, "确认删除")) return; VOICES = VOICES.filter(x => x !== v); if (X("fish.referenceId") === k) s.now["fish.referenceId"] = s.saved["fish.referenceId"] = "hoshino"; handbookDirty = true; toast("已删除，旧手册已备份"); location.hash = "#/voice/library"; },
    }, p => {
      const e = $("[data-est]", main); if (e) e.textContent = est(X("voice.probability"));
      if (p === "voice.tz") { try { new Intl.DateTimeFormat("en", { timeZone: X("voice.tz") }); } catch { toast("时区不认识，比如 Asia/Singapore"); s.now["voice.tz"] = s.saved["voice.tz"] || "Asia/Singapore"; refresh(); } }
      if (p === "voiceEmotion.markers" && X("voiceEmotion.markers").length > 30) { s.now["voiceEmotion.markers"] = X("voiceEmotion.markers").slice(0, 30); toast("最多选 30 个"); refresh(); }
      paintPlay();
    });
  });

  // ================= 表情 =================

  const FACE = { 开心: [0, 0], 委屈: [1, 1], 困: [0, 0], 生气: [1, 1], 得意: [0, 1], 害羞: [1, 0] };
  let CATS = { 开心: ["高兴时", "好耶，开心", "开心的表情"], 委屈: ["被欺负、被冷落时", "呜呜，难过", "委屈的表情"], 困: ["犯困、想偷懒时", "睡觉，晚安", "犯困的表情"], 生气: ["被惹到时", "哼，气死", "生气的表情"], 得意: ["占了上风时", "嘿嘿，厉害吧", "得意的表情"], 害羞: ["被夸时", "不好意思", "害羞的表情"] };
  const CAT_RE = /^[\p{Script=Han}A-Za-z0-9]{1,16}$/u;
  const VIA = { tool: "她主动发的", tag: "回复里带的", lurk: "潜水时冒泡" };
  let STK = [["开心", 6], ["困", 5], ["得意", 4], ["委屈", 4], ["害羞", 3], ["生气", 2]].flatMap(([c, n], i) => Array.from({ length: n }, (_, j) => ({ id: `${i}${j}`, c, uses: Math.max(0, 46 - i * 5 - j * 7), src: j % 3 ? "她画的" : "手动导入", via: j % 3 === 0 ? { tool: 2, tag: Math.max(0, 40 - i * 5 - j * 7), lurk: 4 } : { tool: 1, tag: Math.max(0, 38 - i * 5 - j * 7), lurk: 2 }, at: `12月${20 - i - j}日`, file: `${c}-${i}${j}.png`, size: 78000 + i * 4100 + j * 2300 }))).sort((a, b) => b.uses - a.uses);
  STK = [{ id: "gone1", c: "开心", uses: 52, missing: 1, src: "手动导入", via: { tool: 6, tag: 38, lurk: 8 }, at: "12月2日", file: "开心-gone1.png", size: 91200 }, ...STK];
  let pick = "", TRASH = [["困-0312.png", "挪走的", "86 KB", "12月21日"], ["开心-0207.webp", "换分类前的备份", "112 KB", "12月18日"], ["发送设置", "改动前的备份", "2 KB", "12月11日"]], drawn = 2, job = null;
  const JOBS = [["得意", "画好了，用时 21 秒", 1, ""], ["害羞", "画好了，用时 24 秒 · flux-schnell", 1, "已降级：gpt-image-1 失败，改用了 flux-schnell"], ["困", "没画成：排队超时", 0, ""], ["开心", "画好了，用时 18 秒", 1, ""]];
  const pic = (x, cls = "") => `<span class="ps-pic ${cls}" aria-hidden="true">${x.url ? `<img src="${x.url}" alt="">` : cat({ gw: (FACE[x.c] || [1, 1])[0], qq: (FACE[x.c] || [1, 1])[1] })}</span>`;
  const PLUGIN_STICKER_RATE = 18;
  const SEND = [F.sw("sticker.enabled", "在群里发表情", "关掉后回复不再配图", true), F.pct("sticker.attachProbability", "多常配表情", `每次回复带一张的机会。插件页当前发送概率是 ${PLUGIN_STICKER_RATE}%，这里跟它对齐`, PLUGIN_STICKER_RATE / 100, .01), F.num("sticker.cooldownReplies", "发过后至少隔", "免得每句话都带图", 3, 0, 9999, "条"),
    F.sw("sticker.quietOn", "夜里不发", "这段时间只回文字", true), F.sw("sticker.defaultEnabled", "新加的群默认发表情", "", true), F.sw("sticker.genEnabled", "让她自己画新表情", "聊天时缺哪张就画哪张", true), F.num("sticker.genDailyCap", "每天最多画", "和你手动画的一起算", 5, 0, 9999, "张"),
    F.area("manifest.look", "她长什么样", "画新表情时照着这段来。演示图是小窝像素猫，没有人像；相册和自拍是场景图。", "演示里没有人像。表情按小窝那只像素猫来：圆脸、困倦的眼睛，颜色跟当前衣服走。相册和自拍是家里、咖啡馆、街头、公园、夜景这些场景图，不要画成人像。", 2000), F.area("manifest.style", "画风", "", "Q 版大头，粗描边，白底贴纸，颜色干净。", 1000)];
  {
    const { init, reg } = collect([...SEND, ...SESS().map(g => F.num(`sticker.sessions.${g.id}.probability`, g.n, g.dm ? "私聊暂时不生效" : "", null, 0, 100, "%", { x: .01, blank: () => Math.round(Y("sticker.attachProbability") * 100) })), ...Object.entries(CATS).flatMap(([c, [scene, syn, desc]]) => [F.sw(`manifest.${c}.enabled`, "可以用", "关掉后她不发这一类", true), F.text(`manifest.${c}.desc`, "描述", "这个表情表达什么", desc, 40), F.text(`manifest.${c}.scene`, "什么时候用", "会出现在群聊提示里", scene, 40), F.text(`manifest.${c}.synonyms`, "近义词", "用逗号隔开，最多 40 个", syn, 200)])]);
    for (const g of SESS()) init[`sticker.sessions.${g.id}.enabled`] = true;
    init["sticker.quiet"] = { start: "00:00", end: "08:00", tz: "Asia/Singapore" };
    store("stickers", init, reg, p => p === "sticker.quiet" ? "夜里不发" : /sessions/.test(p) ? sessOf(p.split(".")[2])?.n || p : Object.keys(CATS).find(c => p.includes(`.${c}.`)) || reg[p].t, "已保存，群里很快生效");
    STORE.stickers.check = async () => {
      for (const c of Object.keys(CATS)) {
        const syn = String(Y(`manifest.${c}.synonyms`) || "").split(/[,，、\s]+/).map(x => x.trim()).filter(Boolean);
        if (syn.length > 40 || syn.some(x => [...x].length > 16)) { toast(`「${c}」的近义词最多 40 个、每个不超过 16 字`); return false; }
      }
      return true;
    };
  }
  function Y(p) { return STORE.stickers.now[p]; }
  const sf = (...ps) => ctls("stickers", ps.map(p => STORE.stickers.fields[p]));
  const catSelect = cur => `<select class="ps-in" data-x="cat">${Object.keys(CATS).map(c => `<option${c === cur ? " selected" : ""}>${c}</option>`).join("")}<option value="__new">新分类</option></select><label class="ps-lab" data-newcat hidden>新分类名<input class="ps-in" data-x="newcat" maxlength="16" autocomplete="off" placeholder="1 到 16 个中文、字母或数字"></label>`;
  const catVal = d => { const s = $("[data-x=cat]", d); return s.value === "__new" ? ($("[data-x=newcat]", d)?.value || "").trim() : s.value; };
  const catWire = d => { const s = $("[data-x=cat]", d), box = $("[data-newcat]", d); if (!s || !box) return; const sync = () => { box.hidden = s.value !== "__new"; }; s.addEventListener("change", sync); sync(); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const sniff = async f => { const b = new Uint8Array(await f.slice(0, 12).arrayBuffer()); const h = (...a) => a.every((x, i) => b[i] === x); return h(0x89, 0x50, 0x4e, 0x47) ? "png" : h(0xff, 0xd8, 0xff) ? "jpg" : h(0x47, 0x49, 0x46, 0x38) ? "gif" : h(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 ? "webp" : null; };
  const importSheet = () => new Promise(res => {
    let files = [], busy = false, did = 0;
    const d = document.createElement("dialog"); d.className = "ps-dlg"; d.setAttribute("aria-labelledby", "ps-dlg-t");
    d.innerHTML = `<div class="ps-in-dlg"><h2 id="ps-dlg-t">导入表情</h2><label class="ps-lab">分类${catSelect(pick || "开心")}</label><label class="btn">选图片，可以多选<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden></label><p class="ps-note">支持 PNG、JPG、WebP、GIF，每张不超过 5 MB。重复的图会跳过。</p><div class="ps-imp" data-list></div><p class="ps-err" role="alert"></p><div class="ps-acts"><button type="button" class="btn" data-no>关闭</button><button type="button" class="btn pri" data-go disabled>开始导入</button></div></div>`;
    const L = $("[data-list]", d), go = $("[data-go]", d);
    const draw = () => { L.innerHTML = files.map((f, i) => `<div class="ps-imp-row" data-st="${f.st}" data-i="${i}"><b class="ps-wrap">${safe(f.f.name)}</b><small class="ps-imp-msg num">${bytes(f.f.size)}，${safe(f.msg)}</small><div class="ps-meter" style="--v:${Math.round(f.p * 100)}%"><i></i></div></div>`).join(""); go.disabled = busy || !files.some(f => f.st === "ready"); };
    const shut = () => { d.close(); };
    d.addEventListener("click", e => { if (e.target === d || e.target.closest("[data-no]")) shut(); });
    d.addEventListener("close", () => { d.remove(); if (did) refresh(); res(did); });
    $("input[type=file]", d).onchange = async e => {
      for (const f of e.target.files) {
        const t = await sniff(f);
        files.push(f.size > 5 * 1024 * 1024 ? { f, st: "bad", p: 0, msg: "超过 5 MB 了" } : !t ? { f, st: "bad", p: 0, msg: "不是 PNG、JPG、WebP 或 GIF" } : { f, st: "ready", p: 0, msg: `${t}，等待导入` });
      }
      e.target.value = ""; draw();
    };
    go.onclick = async () => {
      const c = catVal(d); if (!CAT_RE.test(c)) { $(".ps-err", d).textContent = "分类名要 1 到 16 个中文、字母或数字"; return; }
      $(".ps-err", d).textContent = ""; busy = true; draw();
      const seen = new Set(STK.map(x => x.file).filter(Boolean));
      for (const f of files.filter(x => x.st === "ready")) {
        f.st = "up"; f.msg = "上传中…"; draw();
        for (const p of [.35, .7, 1]) { await wait(160); f.p = p; draw(); }
        if (seen.has(f.f.name) || STK.some(x => x.file === f.f.name)) { f.st = "dup"; f.msg = "这张已经在库里了"; }
        else {
          const neu = !CATS[c]; ensureCat(c);
          const name = `${c}-${Date.now().toString(36)}.${(await sniff(f.f)) || "png"}`;
          STK = [{ id: "n" + Date.now(), c, uses: 0, src: "手动导入", at: "刚刚", url: URL.createObjectURL(f.f), file: f.f.name, size: f.f.size }, ...STK];
          seen.add(f.f.name); f.st = "ok"; f.msg = `已入库，${name}${neu ? "，新分类" : ""}`; did++;
        }
        draw();
      }
      busy = false; draw(); toast(did ? `导入了 ${did} 张` : "这次没有新导入的");
    };
    catWire(d); document.body.append(d); d.showModal(); draw();
  });
  const ensureCat = n => {
    if (CATS[n]) return;
    CATS[n] = ["", "", ""];
    const s = STORE.stickers;
    for (const f of [F.sw(`manifest.${n}.enabled`, "可以用", "关掉后她不发这一类", true), F.text(`manifest.${n}.desc`, "描述", "这个表情表达什么", "", 40), F.text(`manifest.${n}.scene`, "什么时候用", "会出现在群聊提示里", "", 40), F.text(`manifest.${n}.synonyms`, "近义词", "用逗号隔开，最多 40 个", "", 200)]) { s.fields[f.p] = f; s.now[f.p] = f.v; s.saved[f.p] = f.v; }
  };

  const liveStk = () => STK.filter(x => !x.missing);
  const catLive = c => liveStk().filter(x => x.c === c).length;
  const viaTxt = x => Object.entries(x.via || {}).filter(([, n]) => n).map(([k, n]) => `<span class="ps-via">${VIA[k] || k} ${n}</span>`).join("，") || x.src;
  const rankRows = () => STK.filter(x => x.uses).slice(0, 10).map((x, i) => x.missing
    ? `<button type="button" class="item ps-miss" data-act="miss" data-id="${x.id}"><span class="ps-rk num">${i + 1}</span><span class="ps-pic mini dim" aria-hidden="true">${icon("image")}</span><span class="grow"><b>${x.c}</b><small>${viaTxt(x)}</small></span><span class="tag">已不在库里</span><span class="when num">${x.uses} 次</span></button>`
    : `<button type="button" class="item" data-act="open" data-id="${x.id}"><span class="ps-rk num">${i + 1}</span>${pic(x, "mini")}<span class="grow"><b>${x.c}</b><small>${viaTxt(x)}</small></span><span class="when num">${x.uses} 次</span></button>`).join("");
  const stkHome = () => { const list = liveStk().filter(x => !pick || x.c === pick), liveN = liveStk().length, miss = STK.filter(x => x.missing), catSum = Object.keys(CATS).reduce((a, c) => a + catLive(c), 0), topLive = liveStk()[0], topAll = STK.find(x => x.uses); return subbar("表情", "hoshino", `<button type="button" class="ib" data-act="import" aria-label="导入图片">${icon("plus")}</button>`) + `<div class="cols"><div><div class="ps-head num"><strong>${liveN} 张</strong>分类加起来 ${catSum} 张，和库里张数一致。今天发了 11 次。${topAll?.missing ? `次数最多的是「${topAll.c}」那张，已经不在库里，不算进这 ${liveN} 张。` : ""}库里最常用的是「${topLive?.c || ""}」。次数从 12月1日开始累计，上次统计 00:50。发送概率跟插件页一样，现在是 ${Math.round(Y("sticker.attachProbability") * 100)}%</div>
    <div class="ps-acts"><a class="btn pri" href="#/stickers/gen">${icon("sparkle")}画一张新的</a><a class="btn" href="#/stickers/send">${icon("tune")}发送频率</a></div>
    ${sec("最常用", block(rankRows() || '<p class="ps-empty">还没用过表情</p>'))}
    <div class="ps-pills" role="radiogroup" aria-label="分类">${["", ...Object.keys(CATS)].map(c => `<label class="ps-chip"><input type="radio" name="ps-cat" value="${c}" data-chg="cat"${pick === c ? " checked" : ""}><span>${c || "全部"}</span></label>`).join("")}</div>
    ${list.length ? `<div class="ps-grid">${list.map(x => `<button type="button" class="ps-stk num" data-act="open" data-id="${x.id}" aria-label="${x.c}，用过 ${x.uses} 次">${pic(x)}${pick ? "" : x.c + " "}${x.uses} 次</button>`).join("")}</div>` : block('<p class="ps-empty">这一类还没有表情</p>')}</div>
    <div>${sec("管理", block(go("stickers/send", "发送频率", `${Math.round(Y("sticker.attachProbability") * 100)}% 的回复会带，跟插件页一致，隔 ${Y("sticker.cooldownReplies")} 条`) + go("stickers/gen", "画新表情", `今天画了 ${drawn} 张，最多 ${Y("sticker.genDailyCap")} 张`) + go("stickers/look", "形象和分类", `库里 ${liveN} 张，分类加总也是 ${catSum} 张`) + go("stickers/trash", "回收目录", `${TRASH.length} 个文件，没有真的删掉`)))}</div></div>`; };
  const stkGen = () => deep(subbar("画新表情", "stickers")) + `<div class="ps-form">${block(`<div class="item ps-col"><label class="ps-top"><span class="grow"><b>画哪一类</b><small class="num">今天画了 ${drawn} 张，最多 ${Y("sticker.genDailyCap")} 张</small></span></label>${catSelect(Object.keys(CATS)[0] || "")}<button type="button" class="btn pri" data-act="draw"${job || drawn >= Y("sticker.genDailyCap") ? " disabled" : ""}>${job ? `正在画「${job}」` : drawn >= Y("sticker.genDailyCap") ? "今天画满了" : "开始画"}</button></div>`)}
    <p class="ps-note">照着「形象和分类」里写的样子画，大约 20 秒。画好自动入库。</p>${sec("最近画的", block(JOBS.map(([c, d, ok, fb]) => `<div class="item">${ok ? pic({ c }, "mini") : `<span class="ps-pic mini dim">${icon("closeCircle")}</span>`}<span class="grow"><b>${c}</b><small>${d}</small>${fb ? `<small class="ps-fb">${safe(fb)}</small>` : ""}</span></div>`).join("")))}</div>`;
  const stkSend = () => deep(subbar("发送频率", "stickers")) + `<p class="ps-say">发送概率跟插件页当前值对齐，现在是 ${PLUGIN_STICKER_RATE}%。夜里不发按新加坡时间（Asia/Singapore）。</p><div class="cols"><div>${block(sf("sticker.enabled", "sticker.attachProbability", "sticker.cooldownReplies", "sticker.quietOn") + `<div class="item ps-col" data-quiet><div class="ps-pair grow"><input class="ps-in num" type="time" value="${Y("sticker.quiet").start}" data-chg="quiet" data-id="start" aria-label="开始">到<input class="ps-in num" type="time" value="${Y("sticker.quiet").end}" data-chg="quiet" data-id="end" aria-label="结束"></div><label class="ps-lab">时区，新加坡时间<input class="ps-in" value="${safe(Y("sticker.quiet").tz || "Asia/Singapore")}" data-chg="quiet" data-id="tz" maxlength="40" autocomplete="off"></label></div>`)}
    ${sec("自己画", block(sf("sticker.genEnabled", "sticker.genDailyCap")))}</div><div>${sec("各个会话", block(SESS().map(g => `<label class="item"><span class="av ${g.dm ? "dm" : ""}">${g.n[0]}</span><span class="grow"><b>${g.n}</b><small>${g.dm ? "私聊暂时不生效" : "群聊"}</small></span>${sw(`data-f="sticker.sessions.${g.id}.enabled"`, Y(`sticker.sessions.${g.id}.enabled`))}</label>`).join("") + fold("stk-own", "各会话单独的概率", "留空就跟着总概率。私聊的设置会保存，但暂时不生效。", SESS().map(g => sf(`sticker.sessions.${g.id}.probability`) + (Y(`sticker.sessions.${g.id}.probability`) != null ? `<button type="button" class="item" data-act="sunset" data-id="${g.id}"><span class="grow">「${safe(g.n)}」恢复默认</span></button>` : "")).join("")), 66))}${sec("", block(sf("sticker.defaultEnabled")))}${sec("潜水表情", block(`<div class="item"><span class="grow"><b>潜水时冒泡</b><small>网关当前值，只能看</small></span><span class="ps-right">${BEH.followupGate.lurkSticker.enabled ? "开着" : "关着"}</span></div><div class="item ps-col">${bval(BEH.followupGate.lurkSticker, "lurkSticker")}</div>`))}</div></div>`;
  const stkLook = () => { const liveN = liveStk().length, catSum = Object.keys(CATS).reduce((a, c) => a + catLive(c), 0), missN = STK.filter(x => x.missing).length; return deep(subbar("形象和分类", "stickers")) + `<p class="ps-say num">库里 ${liveN} 张，各分类加起来 ${catSum} 张。${missN ? `另有 ${missN} 张已不在库里，只留次数，不算进分类。` : ""}</p><div class="cols"><div>${block(sf("manifest.look", "manifest.style"))}</div><div>${sec("分类", block(Object.keys(CATS).map(c => fold("cat-" + c, c, `${catLive(c)} 张，${safe(Y(`manifest.${c}.scene`))}${Y(`manifest.${c}.enabled`) ? "" : "，已停用"}`, sf(`manifest.${c}.enabled`, `manifest.${c}.desc`, `manifest.${c}.scene`, `manifest.${c}.synonyms`) + `<button type="button" class="item ps-danger" data-act="delcat" data-id="${safe(c)}"${liveStk().some(x => x.c === c) ? " disabled" : ""}><span class="grow">删除这个分类</span></button>`)).join("") + `<button type="button" class="item" data-act="addcat">${icon("plus")}<span class="grow"><b>新分类</b></span></button>`) + '<p class="ps-note">分类里还有图时不能删除，先把图换走。</p>')}</div></div>`; };
  const stkTrash = () => deep(subbar("回收目录", "stickers")) + `<div class="ps-form"><p class="ps-say">挪走的表情和改动前的备份都在这里。要找回，需要在服务器上操作。</p>${block(TRASH.map(([n, d, s, t]) => `<div class="item"><span class="grow"><b class="ps-wrap">${n}</b><small>${d}，${s}</small></span><span class="when num">${t}</span></div>`).join(""))}</div>`;

  HS.page("stickers", id => page("stickers", ({ gen: stkGen, send: stkSend, look: stkLook, trash: stkTrash }[id] || stkHome)()), main => {
    const s = STORE.stickers, quiet = () => { const q = $("[data-quiet]", main); if (q) q.hidden = !Y("sticker.quietOn"); };
    bind(main, "stickers", {
      cat: (_, t) => { pick = t.value; refresh(); $(`[name=ps-cat][value="${pick}"]`)?.focus({ preventScroll: true }); },
      quiet: (k, t) => { if (k !== "tz" && !t.value) { t.value = Y("sticker.quiet")[k]; return; } if (k === "tz") { try { new Intl.DateTimeFormat("en", { timeZone: t.value.trim() }); } catch { toast("时区不认识，比如 Asia/Singapore"); t.value = Y("sticker.quiet").tz; return; } } s.now["sticker.quiet"] = { ...Y("sticker.quiet"), [k]: t.value.trim() }; syncSave(); },
      addcat: async () => {
        if (stopQuiet()) return;
        const n = await ask({ title: "新分类", body: '<label class="ps-lab">名字<input class="ps-in" maxlength="16" autocomplete="off" placeholder="1 到 16 个中文、字母或数字"></label><p class="ps-err" role="alert"></p>', ok: "添加", read: d => { const v = $("input", d).value.trim(), err = !CAT_RE.test(v) ? "分类名要 1 到 16 个中文、字母或数字，不能有横线" : CATS[v] ? "已经有这个分类了" : ""; $(".ps-err", d).textContent = err; return err ? undefined : v; } });
        if (!n) return;
        ensureCat(n);
        refresh(); toast(`已经加上「${n}」`);
      },
      delcat: async c => {
        if (stopQuiet()) return;
        if (STK.some(x => x.c === c && !x.missing)) return toast(`「${c}」里还有图，先把图换走`);
        if (!await twice(`删除分类「${c}」？`, "<p>删掉后马上从清单里去掉，不用再点保存。</p>", "确定删除吗？", "<p>这个分类下的使用场景和近义词也会一起去掉。已经发出去的表情不受影响。</p>", "删除分类")) return;
        delete CATS[c]; for (const p of [`manifest.${c}.enabled`, `manifest.${c}.desc`, `manifest.${c}.scene`, `manifest.${c}.synonyms`]) { delete s.now[p]; delete s.saved[p]; delete s.fields[p]; }
        if (pick === c) pick = ""; refresh(); toast("已经删掉这个分类");
      },
      open: async id => {
        const x = STK.find(y => y.id === id);
        const r = await ask({ title: x.c, body: `${pic(x, "big")}<p class="ps-file">${safe(x.file || `${x.c}-${x.id}.png`)}</p><dl class="ps-kv num"><dt>文件名</dt><dd class="ps-file">${safe(x.file || `${x.c}-${x.id}.png`)}</dd><dt>大小</dt><dd>${bytes(x.size)}</dd><dt>用过</dt><dd>${x.uses} 次</dd><dt>来源</dt><dd>${x.src}</dd><dt>入库</dt><dd>${x.at}</dd>${Object.entries(x.via || {}).filter(([, n]) => n).map(([k, n]) => `<dt>${VIA[k]}</dt><dd>${n} 次</dd>`).join("")}</dl><label class="ps-lab">分类${catSelect(x.c)}</label><button type="button" class="btn ps-bad" data-del>${icon("trash")}挪进回收目录</button>`, ok: "换到这一类", no: "关闭", read: d => { const c = catVal(d); if (!CAT_RE.test(c)) { toast("分类名要 1 到 16 个中文、字母或数字，不能有横线"); return; } if (c === x.c) { toast("已经在这一类了"); return; } return c; }, wire: (d, end) => { catWire(d); $("[data-del]", d).onclick = () => end("del"); } });
        if (!r) return;
        if (r !== "del") {
          if (!await twice(`换到「${r}」？`, "<p>文件会按规则重新命名，原图会先备份到回收目录。</p>", "再确认一次", `<p>把这张表情从「${safe(x.c)}」换到「${safe(r)}」。群聊里很快生效。</p>`, "确定换分类")) return;
          ensureCat(r); x.c = r; refresh(); return toast(`已换到「${r}」，原图留了备份`);
        }
        if (!await twice("把这张挪进回收目录？", "<p>不会真的删掉，文件会挪进回收目录，需要时还能找回来。</p>", "再确认一次", `<p>这张「${safe(x.c)}」会挪进回收目录，群聊里之后就不会再用它。</p>`, "挪进回收目录")) return;
        STK = STK.filter(y => y !== x); TRASH = [[`${x.c}-${x.id}.png`, "挪走的", "90 KB", "刚刚"], ...TRASH]; refresh(); toast("已挪进回收目录");
      },
      miss: id => { const x = STK.find(y => y.id === id); toast(x ? `「${x.file || x.c}」已经不在库里，次数还留着` : "这张已经不在库里"); },
      import: () => importSheet(),
      sunset: id => { s.now[`sticker.sessions.${id}.probability`] = null; refresh(); },
      draw: () => {
        const c = catVal(main); if (!CAT_RE.test(c)) return toast("分类名要 1 到 16 个中文、字母或数字，不能有横线");
        ensureCat(c); job = c; refresh();
        setTimeout(() => { const name = `${c}-${Date.now().toString(36)}.png`; job = null; drawn++; JOBS.unshift([c, "画好了，用时 19 秒", 1]); STK = [...STK, { id: "g" + Date.now(), c, uses: 0, src: "她画的", at: "刚刚", file: name, size: 86400 }]; if (location.hash === "#/stickers/gen") refresh(); toast(`画好了，已放进「${c}」`); }, 2600);
      },
    }, quiet);
    quiet(); catWire(main);
  });

  // ================= 记忆 =================

  const ATTR = { user_id: "按用户 ID", source: "按来源会话", prefix: "按前缀", group: "按群", none: "没法归属" };
  const SUBJ = [
    { id: "owner", n: "主人", c: 18, at: "刚刚", dm: 1, oid: "d0f6124e370b725d24f91be308264a5d", attr: { user_id: 12, source: 6 }, raw: { 用户: ["d0f6124e370b725d24f91be308264a5d"], 写法: ["主人", "老师"] } },
    { id: "ache", n: "阿澈", c: 16, at: "20 分钟前", dm: 1, oid: "e107235f481c836e350a2cf419375b6e", attr: { user_id: 10, prefix: 4, source: 2 }, raw: { 用户: ["e107235f481c836e350a2cf419375b6e"], 写法: ["阿澈", "澈哥"] } },
    { id: "xiaoman", n: "小满", c: 12, at: "昨天", dm: 1, oid: "f2183460592d947f461b3d0520486c7f", attr: { user_id: 8, source: 4 }, raw: { 写法: ["小满"] } },
    { id: "beibei", n: "北北", c: 10, at: "昨天", dm: 1, oid: "032945617a3ea580572c4e1631597d80", attr: { source: 7, prefix: 3 }, raw: { 写法: ["北北"] } },
    { id: "moyu", n: "摸鱼小分队", c: 12, at: "昨天", oid: "a7c3e91b04d84f2a91c6e8b0d5f3172a", attr: { group: 12 } },
    { id: "fe", n: "前端互助群", c: 8, at: "12月21日", oid: "b8d4f02c15e9503b02d7f9c1e604283b", attr: { group: 8 } },
    { id: "game", n: "周末开黑", c: 8, at: "12月20日", oid: "c9e5013d26fa614c13e80ad2f715394c", attr: { group: 8 } },
    { id: "none", n: "认不出是谁的", c: 6, at: "12月9日", attr: { none: 6 } },
  ];
  let MEM = [
    ["owner", "周六 20:15 要在摸鱼小分队里提醒大家开黑", "今天 00:41", "摸鱼小分队", "", "source"], ["owner", "喝柠檬茶，少冰，不要奶盖", "昨天 22:47", "主人私聊", "", "user_id"], ["owner", "最近在给控制台换界面，经常忙到半夜", "12月22日 01:30", "主人私聊", "", "user_id"], ["owner", "不喜欢早上九点前收到消息", "12月14日 10:02", "主人私聊", "", "user_id"],
    ["ache", "周六晚上八点半开黑是阿澈定的", "今天 00:39", "摸鱼小分队", "", "user_id"], ["ache", "这周末搬家，搬到离公司近的地方", "昨天 19:12", "摸鱼小分队", "", "user_id"], ["ache", "不能吃辣，聚餐要点鸳鸯锅", "12月18日 12:40", "摸鱼小分队", "其实能吃辣，只是牙疼那几天不行", "prefix"], ["ache", "养了一只叫「土豆」的橘猫", "12月11日 21:05", "周末开黑", "", "user_id"],
    ["xiaoman", "在准备前端面试，约在 12 月 23 日下午", "12月20日 23:18", "前端互助群", "", "user_id"], ["xiaoman", "开黑经常晚到十分钟", "12月19日 20:44", "周末开黑", "", "source"], ["xiaoman", "只喝咖啡，不喝茶", "12月8日 15:20", "前端互助群", "喝茶的，她只是不喝奶茶", "user_id"],
    ["beibei", "周六要带一个新人来开黑", "昨天 20:51", "周末开黑", "", "source"], ["beibei", "玩辅助，不喜欢被催", "12月13日 22:16", "周末开黑", "", "prefix"],
    ["moyu", "「先摸为敬」是群里的开场白", "昨天 17:33", "摸鱼小分队", "", "group"], ["fe", "周三晚上轮流分享，下次轮到老周", "12月21日 21:00", "前端互助群", "", "group"], ["game", "固定周六晚上八点半", "12月20日 20:30", "周末开黑", "", "group"], ["none", "有人推荐过一家火锅店，在地铁站旁边", "12月9日 18:22", "不清楚", "", "none"],
  ].map(([who, t, at, from, wrong, attr], i) => ({ id: `m${i + 1}`, who, t, at, from, wrong: wrong || undefined, attr, inferred: attr === "prefix", cat: /茶|咖啡|辣|香菜|甜|奶盖/.test(t) ? "口味" : /周六|提醒|开黑|八点/.test(t) ? "约定" : attr === "group" ? "群里的事" : attr === "none" ? "认不出" : "近况" }));
  {
    const extra = { owner: ["周末想去露营", "控制台改到一半会先存草稿", "晚上十一点后才比较有空", "不爱喝甜的", "问技术问题要先给结论", "周五晚上一般在改界面", "记得提醒交水电费", "猫毛过敏但不讨厌猫", "喜欢把待办写在备忘录", "开会时不要连着打电话", "常用深色模式", "备份习惯是每周日晚上", "不吃香菜", "希望提醒写清楚几点"],
      ache: ["搬家纸箱还没买齐", "土豆怕吹风机", "开黑喜欢打野", "这周在赶项目", "咖啡只喝美式", "周末会回老家一趟", "不爱吃香菜", "键盘是静音轴"],
      xiaoman: ["面试想做前端", "常用 VS Code", "不喝奶茶", "周三晚上会分享", "怕突然被点名", "笔记写得很细", "地铁坐两站", "喜欢先看文档", "周末会补觉"],
      beibei: ["新人叫小北", "辅助喜欢软辅", "不喜欢被催进度", "周六晚上有空", "刚进群不久", "说话比较慢", "会提前十分钟上线", "想学打野"],
      moyu: ["周五下午容易摸鱼", "群公告写着先摸为敬", "借推车找过七海", "周报接龙没人写", "阿澈牙疼时全群推荐牙科", "晚上十点后比较热闹", "新人先看群公告", "周六开黑前提醒", "表情包常用开心", "不喜欢突然的语音", "群文件里有开黑名单"],
      fe: ["构建工具还没定", "老周负责下次分享", "有人问过缓存策略", "周五晚上人比较少", "文档链接放在群公告", "新人先看置顶", "不讨论未公开的需求"],
      game: ["固定周六八点半", "连输四把算热身", "北北带新人", "小满会晚到", "语音开黑", "辅助位缺人", "赛后会复盘"],
      none: ["地铁站旁边的火锅店", "有人提过周末市集", "一张没写名字的截图", "共享库里的一条旧记录", "来源会话已经对不上"] };
    let n = MEM.length;
    for (const s of SUBJ) for (const t of extra[s.id] || []) MEM.push({ id: `m${++n}`, who: s.id, t, at: "12月" + (8 + n % 12) + "日", from: s.dm ? "主人私聊" : s.n, attr: s.dm ? "user_id" : s.id === "none" ? "none" : "group", cat: /茶|咖啡|辣|香菜|甜/.test(t) ? "口味" : /周六|提醒|开黑/.test(t) ? "约定" : s.id === "none" ? "认不出" : s.dm ? "近况" : "群里的事" });
    for (const s of SUBJ) s.c = MEM.filter(m => m.who === s.id).length;
  }
  let BIN = [{ id: "b1", file: "memory__m90.json", size: 1284, m: { id: "m90", who: "beibei", t: "北北住在三楼", at: "12月2日 13:10", from: "周末开黑" }, why: "记错了，是五楼", at: "12月21日 23:08", links: 2 }, { id: "b2", file: "memory__m91.json", size: 964, m: { id: "m91", who: "owner", t: "12 月 15 日要交周报", at: "12月14日 09:30", from: "主人私聊" }, why: "过期了", at: "12月16日 01:12", links: 0 }, { id: "b3", file: "memory__m88.json", err: "文件损坏" }];
  const MFILES = [["12月23日的小结", "2026-12-23.md", "3 KB", "# 12 月 23 日\n\n- 摸鱼小分队聊了一下午搬家，阿澈问大家借推车\n- 小满下午面试，晚上说「感觉还行」\n- 主人在改控制台的界面"], ["12月22日的小结", "2026-12-22.md", "2 KB", "# 12 月 22 日\n\n- 前端互助群在吵要不要升级构建工具，没结论\n- 晚上和主人聊到一点半"], ["开黑名单", "party.md", "1 KB", "# 周六开黑\n\n- 阿澈\n- 小满，会晚到\n- 北北，带一个新人"]].map(([t, n, s, x], i) => ({ id: `f-${i}`, t, n, s, x }));
  const who = id => SUBJ.find(s => s.id === id).n;
  const attrTxt = s => s?.attr ? Object.entries(ATTR).filter(([k]) => s.attr[k]).map(([k, t]) => `${t.replace("按", "")} ${s.attr[k]}`).join("，") : "";
  let asked = "", memQ = "", memN = 8, whoQ = "", memScope = "owner", memMin = "0.5";
  const memRow = (m, extra = "") => `<button type="button" class="item" data-act="mem" data-id="${m.id}"><span class="grow"><span class="ps-text">${safe(m.t)}</span><small>${extra}${m.attr ? ATTR[m.attr] + "，" : ""}${m.inferred ? "推断，" : ""}${m.at}，来自${m.from}${m.wrong != null ? '，<span class="ps-danger">记错了</span>' : ""}</small></span>${chev}</button>`;
  const memFind = () => `<div class="ps-find"><label class="find">${icon("search")}<input class="ps-mq" value="${safe(asked)}" data-enter="search" placeholder="谁在准备面试？" aria-label="用一句话找记忆" enterkeyhint="search"></label><button type="button" class="btn" data-act="search">搜索</button></div>
    <div class="ps-find"><label class="ps-lab">查谁的记忆<select class="ps-in ps-mscope" data-chg="mscope">${SUBJ.map(s => `<option value="${s.id}" ${memScope === s.id ? "selected" : ""}>${safe(s.n)}（${s.c}）</option>`).join("")}<option value="all" ${memScope === "all" ? "selected" : ""}>全部</option></select></label>
    <label class="ps-lab">相关度<select class="ps-in ps-mmin" data-chg="mmin">${[["0.3", "宽一点"], ["0.5", "一般"], ["0.7", "严一点"]].map(([v, t]) => `<option value="${v}" ${memMin === v ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
    <p class="ps-note">记忆库正常，mem0 和本机向量库。这里能按人、按群翻看的是 ${MEM.length} 条。点搜索或回车才查。每次搜索会算一次向量，同一句 5 分钟内复用。只想翻看就用按人看。</p>`;
  const memList = cur => { const wrong = MEM.filter(m => m.wrong != null), q = whoQ.toLowerCase(), hit = s => !q || [s.n, s.id, s.oid].some(x => String(x || "").toLowerCase().includes(q));
    const r = s => `<a class="item" href="#/memory/p-${s.id}" ${cur === "p-" + s.id ? 'aria-current="true"' : ""}><span class="av ${s.dm ? "dm" : ""}">${s.id === "none" ? icon("user") : s.n[0]}</span><span class="grow"><b>${s.n}</b><small class="num">${s.c} 条，${s.at}更新</small></span>${wrong.some(m => m.who === s.id) ? `<span class="tag">${wrong.filter(m => m.who === s.id).length} 条记错</span>` : ""}${chev}</a>`;
    const people = SUBJ.filter(s => s.dm && hit(s)), groups = SUBJ.filter(s => !s.dm && hit(s));
    return subbar("记忆", "hoshino") + memFind() + `<div class="ps-find"><label class="find">${icon("search")}<input id="ps-wq" value="${safe(whoQ)}" data-enter="whofind" placeholder="找人或群" aria-label="找人或群"></label></div>`
      + (people.length ? sec("关于谁", block(people.map(r).join(""), 66)) : "") + (groups.length ? sec("关于群", block(groups.map(r).join(""), 66)) : "") + (!people.length && !groups.length ? block('<p class="ps-empty">没找到</p>') : "")
      + sec("整理", block(go("memory/flags", "记错的", wrong.length ? `${wrong.length} 条，标了但还没删` : "没有标记过") + go("memory/files", "记忆文件", "她每天写的小结，只能看") + go("memory/backups", "删除备份", `${BIN.length} 条，90 天内可以恢复`) + go("sky", "记忆星空", "按话题和人物翻看"))); };
  // 按重合的字粗略排序
  const near = q => { const qs = [...new Set(q.replace(/[\s，。？！?]/g, ""))], min = +memMin; return MEM.filter(m => memScope === "all" || m.who === memScope).map(m => ({ m, s: qs.filter(c => (m.t + who(m.who)).includes(c)).length / qs.length })).filter(x => x.s >= min).sort((a, b) => b.s - a.s).slice(0, 20); };
  const memDetail = id => {
    if (id === "search") { const l = asked ? near(asked) : []; return subbar("搜索记忆", "memory") + `<div class="ps-small">${memFind()}</div>` + sec("", l.length ? block(l.map(x => memRow(x.m, `相关度 ${Math.round(x.s * 100)}%，${x.m.cat || "近况"}，${who(x.m.who)}，`)).join("")) + `<p class="ps-note">最像的排在前面，一次最多 20 条。这次 ${l.length} 条。</p>` : block(`<p class="ps-empty">${asked ? "没找到相关的记忆，换个说法试试" : "写一句话，按意思找"}</p>`)); }
    if (id === "flags") { const l = MEM.filter(m => m.wrong != null), shown = l.slice(0, memN), more = l.length > shown.length; return subbar("记错的", "memory") + '<p class="ps-say">标记只给你看，她回忆时还是会用到。真要她忘掉，点进去删除。</p>' + `<p class="ps-note num">共 ${l.length} 条</p>` + block(shown.map(m => `<button type="button" class="item" data-act="mem" data-id="${m.id}"><span class="grow"><span class="ps-text">${safe(m.t)}</span><small>${who(m.who)}${m.wrong ? `，你写的是：${safe(m.wrong)}` : ""}</small></span>${chev}</button>`).join("") || '<p class="ps-empty">没有标记为记错的记忆</p>') + (more ? `<div class="ps-acts"><button type="button" class="btn" data-act="memmore">再看 ${Math.min(8, l.length - shown.length)} 条</button></div>` : ""); }
    if (id === "files") return subbar("记忆文件", "memory") + '<p class="ps-say">只能看。要改的话，去「人设文件」里的 MEMORY.md。</p>' + block(MFILES.map(f => go("memory/" + f.id, f.t, `${f.n}，${f.s}`)).join(""));
    const f = MFILES.find(x => x.id === id); if (f) return deep(subbar(f.t, "memory/files")) + `<div class="block ps-doc">${md(f.x)}</div>`;
    if (id === "backups") return subbar("删除备份", "memory") + '<p class="ps-say">删掉的记忆先存在这里，保留 90 天，最多 500 条。点恢复后已经改了，不用再点保存。</p>' + block(BIN.map(b => b.err ? `<div class="item"><span class="grow"><b>这份备份读不出来（${safe(b.err)}）</b><small class="ps-bk-file">${safe(b.file)}</small></span></div>` : `<div class="item"><span class="grow"><span class="ps-text">${safe(b.m.t)}</span><small>${b.at} 删除${b.why ? `，${safe(b.why)}` : ""}${b.links ? `，影响 ${b.links} 条` : ""}</small><small class="ps-bk-file">${safe(b.file)}${b.size != null ? `，${bytes(b.size)}` : ""}</small></span>${b.restoredAt ? `<span class="tag">已恢复</span>` : `<button type="button" class="btn" data-act="restore" data-id="${b.id}">恢复</button>`}</div>`).join("") || '<p class="ps-empty">没有删除过记忆</p>');
    const s = SUBJ.find(x => "p-" + x.id === id); if (!s && id) return gone("memory");
    let l = s ? MEM.filter(m => m.who === s.id) : MEM.filter(m => /刚刚|昨天|今天/.test(m.at)).sort((a, b) => { const k = m => m.at === "刚刚" ? "3" : (m.at.startsWith("今天") ? "2" : "1") + m.at.slice(3); return k(a) < k(b) ? 1 : -1; });
    if (s && memQ) l = l.filter(m => (m.t + m.from).includes(memQ));
    const shown = l.slice(0, memN), more = l.length > shown.length;
    const raw = s?.raw ? Object.entries(s.raw).map(([k, a]) => `<div class="item ps-fact"><span class="grow">${safe(k)}</span><span class="ps-right ps-wrap">${a.map(x => safe(OID.test(x) ? shortOid(x) : x)).join("、")}</span></div>`).join("") : "";
    return subbar(s ? s.n : "最近记下的", "memory") + (s?.id === "none" ? '<p class="ps-say">这些没写清是谁说的，也看不出来自哪个会话。</p>' : "")
      + (s ? `<p class="ps-say num">归属方式：${attrTxt(s) || "还没统计"}</p>` : "")
      + (raw ? sec("", block(fold("raw-" + s.id, "原始写法", "同一个人的不同写法已经合在一起", raw))) : "")
      + (s ? `<div class="ps-find"><label class="find">${icon("search")}<input id="ps-sq" value="${safe(memQ)}" data-enter="insearch" placeholder="在${safe(s.n)}里找" aria-label="在这里找记忆"></label><button type="button" class="btn" data-act="insearch">搜索</button></div>` : "")
      + `<p class="ps-note num">${memQ ? `找到 ${l.length} 条` : `共 ${l.length} 条`}</p>`
      + block(shown.map(m => memRow(m, s ? "" : `${who(m.who)}，`)).join("") || `<p class="ps-empty">${memQ ? "没找到相关的记忆" : "这里没有记忆了"}</p>`)
      + (more ? `<div class="ps-acts"><button type="button" class="btn" data-act="memmore">再看 ${Math.min(8, l.length - shown.length)} 条</button></div>` : "");
  };

  HS.page("memory", id => page("", split(memList(id), memDetail(id), id)), (main, id) => {
    const drop = async m => {
      const why = await ask({ title: "为什么要删掉它？", body: `<div class="ps-quote">${safe(m.t)}</div><label class="ps-lab">建议写一句，可以不填<input class="ps-in" maxlength="300" autocomplete="off" placeholder="过期了"></label>`, ok: "继续", read: d => ({ v: $("input", d).value.trim() }) });
      if (!why) return;
      const backup = `memory__${m.id}.json`, size = 720 + m.t.length * 8, exists = BIN.some(x => x.file === backup);
      if (!await twice("删除前先看看影响", `<div class="ps-quote">${safe(m.t)}</div><dl class="ps-kv"><dt>会删掉</dt><dd>这 1 条记忆</dd><dt>会改动</dt><dd>影响 1 条相关记录</dd><dt>先备份为</dt><dd class="ps-bk-file">${safe(backup)}</dd>${exists ? "<dt></dt><dd>已有同名备份，旧的会改名保留</dd>" : ""}<dt>备份大小</dt><dd>${bytes(size)}，含向量</dd><dt>原因</dt><dd>${why.v ? safe(why.v) : "没写"}</dd></dl><p>这一步还什么都没动。备份会校验后才删除，之后可以在「删除备份」里恢复。</p>`, "确定删除这条记忆？", "<p>先备份，再从她的记忆里删掉。大约 30 秒后她就不会再想起这件事。</p>", "备份并删除")) return;
      const s = SUBJ.find(x => x.id === m.who); MEM = MEM.filter(x => x !== m); s.c--; const b = { id: "b" + Date.now(), file: backup, size, m, why: why.v, at: "刚刚", links: 1 }; BIN = [b, ...BIN]; refresh();
      toast(`已删除，备份为 ${backup}`, () => { back(b); });
    };
    const back = (b, keep) => { if (keep) b.restoredAt = "刚刚"; else BIN = BIN.filter(x => x !== b); if (!MEM.some(x => x.id === b.m.id)) { MEM = [b.m, ...MEM]; SUBJ.find(x => x.id === b.m.who).c++; } refresh(); toast("已经改了，大约 30 秒后她能想起来"); };
    bind(main, "", {
      mscope: (_, el) => { memScope = el.value; if (id === "search") refresh(); },
      mmin: (_, el) => { memMin = el.value; if (id === "search") refresh(); },
      search: (_, el) => { const root = el.closest(".ps-find")?.parentElement || main, q = root.querySelector(".ps-mq")?.value.trim() || ""; if (!q) return toast("先写一句话"); asked = q; memScope = root.querySelector(".ps-mscope")?.value || memScope; memMin = root.querySelector(".ps-mmin")?.value || memMin; if (id === "search") refresh(); else location.hash = "#/memory/search"; },
      insearch: () => { memQ = ($("#ps-sq", main)?.value || "").trim(); memN = 8; refresh(); },
      whofind: () => { whoQ = ($("#ps-wq", main)?.value || "").trim(); refresh(); },
      memmore: () => { memN += 8; refresh(); },
      mem: async k => {
        const m = MEM.find(x => x.id === k), bad = m.wrong != null, sub = SUBJ.find(x => x.id === m.who);
        const r = await ask({ title: "这条记忆", no: "关闭", ok: bad ? "撤销「记错」标记" : "标记为记错", body: `<div class="ps-quote">${safe(m.t)}</div><dl class="ps-kv num"><dt>关于</dt><dd>${who(m.who)}</dd><dt>怎么认出来的</dt><dd>${ATTR[m.attr] || "—"}${m.inferred ? "，是从记忆开头的名字猜的，不一定准" : ""}</dd><dt>记下时间</dt><dd>${m.at}</dd><dt>来自</dt><dd>${m.from}</dd>${sub?.oid ? `<dt>用户</dt><dd class="ps-file">${safe(sub.oid)}</dd>` : ""}<dt>来自会话</dt><dd class="ps-file">${safe(m.who === "none" ? "对不上" : m.who)}</dd><dt>渠道</dt><dd>QQ</dd><dt>编号</dt><dd class="ps-file">${safe(m.id)}</dd></dl>${bad ? `<p>已标记为记错${m.wrong ? `：${safe(m.wrong)}` : ""}</p>` : '<label class="ps-lab">哪里记错了，可以不填<input class="ps-in" maxlength="500" autocomplete="off"></label>'}<p class="ps-note">「记错」只是标记，不会改动她的记忆。</p><button type="button" class="btn ps-bad" data-del>${icon("trash")}删除这条记忆</button>`,
          read: d => ({ note: $("input", d)?.value.trim() || "" }), wire: (d, end) => { $("[data-del]", d).onclick = () => end("del"); } });
        if (!r) return; if (r === "del") return drop(m);
        const old = m.wrong; m.wrong = bad ? undefined : r.note; refresh(); toast(bad ? "已撤销标记" : "已标记为记错", () => { m.wrong = old; refresh(); });
      },
      restore: async k => { const b = BIN.find(x => x.id === k); if (!b || b.err) return toast("这份备份读不出来"); if (b.restoredAt) return toast("这条已经恢复过了"); if (await ask({ title: "恢复这条记忆？", body: `<div class="ps-quote">${safe(b.m.t)}</div><p class="ps-bk-file">${safe(b.file)}</p><p>会按备份原样放回，并重新关联到 ${b.links} 条记录。大约 30 秒后她就能想起来。点恢复后已经改了，不用再点保存。</p>`, ok: "恢复" })) back(b, 1); },
    });
    if ((id.startsWith("p-") || id === "flags") && from && !from.includes("#/memory/" + id)) { memQ = ""; memN = 8; }
    $("#ps-wq", main)?.addEventListener("input", e => { whoQ = e.target.value.trim(); const y = scrollY; HS.redraw(); scrollTo(0, y); $("#ps-wq")?.focus({ preventScroll: true }); });
    mountList(main, "memory", id);
  });

  // ================= 群 =================

  const STAT = {
    moyu: { today: 128, reply: 14, last: "00:41", windowFrom: "12月17日", windowCount: 486, people: [["阿澈", 212, 18, 6, "00:39", 1, "e107235f481c836e350a2cf419375b6e"], ["小满", 148, 11, 9, "00:40", 0, "f2183460592d947f461b3d0520486c7f"], ["七海", 64, 3, 5, "昨天", 2, "254b67839c50c7a2794e6038537b9fa2"], ["北北", 31, 4, 1, "昨天", 0, "032945617a3ea580572c4e1631597d80"]] },
    fe: { today: 0, reply: 0, last: "昨天 23:20", windowFrom: "12月17日", windowCount: 214, people: [["老周", 96, 12, 4, "昨天", 0, "143a56728b4fb691683d5f27426a8e91"], ["小满", 88, 15, 2, "昨天", 1, "f2183460592d947f461b3d0520486c7f"], ["阿澈", 12, 1, 0, "12月21日", 0, "e107235f481c836e350a2cf419375b6e"]] },
    game: { today: 0, reply: 0, last: "昨天 21:07", windowFrom: "12月17日", windowCount: 198, people: [["北北", 73, 9, 3, "昨天", 0, "032945617a3ea580572c4e1631597d80"], ["阿澈", 70, 8, 5, "昨天", 1, "e107235f481c836e350a2cf419375b6e"], ["小满", 41, 5, 2, "昨天", 0, "f2183460592d947f461b3d0520486c7f"]] },
  };
  const DIGEST = [
    { id: "d-1", g: "moyu", day: "12月23日", n: 312, img: 1, status: "ok", use: "文字 1.8 万 token，配图 1 张", t: "搬家、推车和一只橘猫", prompt: "一只困倦的猫坐在纸箱旁边，旁边有一辆手推车和一只橘猫，暖色室内光，简洁插画。", textModel: "gpt-6-luna", imageModel: "配图模型", notes: 1, dur: "18 秒", preview: "阿澈这周末搬家，下午一直在借推车。", x: "# 今天聊了什么\n\n- 阿澈这周末搬家，下午一直在借推车，最后七海答应周六送过去\n- 「土豆」被塞进航空箱时叫得整栋楼都听见了\n- 小满面试回来只说了一句「感觉还行」\n\n# 定下来的事\n\n- 周六晚上八点半开黑，20:15 星野来喊人\n\n# 今日一句\n\n七海：推车可以借，猫要抱一下。" },
    { id: "d-2", g: "game", day: "12月23日", n: 184, img: 0, status: "partial", tag: "配图没画成", use: "文字 1.1 万 token", t: "北北要带新人", prompt: "几个角色围着一张周末开黑的座位表，轻松的群聊气氛。", textModel: "gpt-6-luna", imageModel: "配图模型", notes: 0, dur: "11 秒", err: "配图排队超时", preview: "北北周六带一个新人来，大家在商量让他玩什么位置。", x: "# 今天聊了什么\n\n- 北北周六带一个新人来，大家在商量让他玩什么位置\n- 昨晚连输四把，结论是「这把算热身」" },
    { id: "d-3", g: "moyu", day: "12月22日", n: 256, img: 1, status: "ok", use: "文字 1.6 万 token，配图 1 张", t: "周报到底谁写", prompt: "一张空白周报和几杯奶茶，桌上有便签写着明天写。", textModel: "gpt-6-luna", imageModel: "配图模型", notes: 1, dur: "16 秒", preview: "周报接龙进行到第三天，还是没人写。", x: "# 今天聊了什么\n\n- 周报接龙进行到第三天，还是没人写\n- 阿澈牙疼，全群开始推荐牙科" },
    { id: "d-4", g: "game", day: "12月21日", n: 9, img: 0, status: "empty", tag: "没什么聊天", use: "没有用量", t: "这天很安静", prompt: "", textModel: "", imageModel: "", notes: 0, dur: "", preview: "群里只有 9 条消息，没有写群报。", x: "群里只有 9 条消息，没有写群报。" },
    { id: "d-5", g: "fe", day: "12月20日", n: 142, img: 1, status: "ok", use: "文字 0.9 万 token，配图 1 张", t: "构建工具还没定", prompt: "一块白板写着待定，旁边有几杯咖啡。", textModel: "gpt-6-luna", imageModel: "配图模型", notes: 0, dur: "14 秒", preview: "前端互助群还在吵要不要换构建工具。", x: "# 今天聊了什么\n\n- 构建工具还没定，老周说下周再看" },
    { id: "d-6", g: "moyu", day: "12月19日", n: 198, img: 0, status: "error", tag: "没生成出来", use: "没有用量", t: "这天没写成", prompt: "", textModel: "gpt-6-luna", imageModel: "", notes: 0, dur: "4 秒", err: "文字模型超时", preview: "", x: "这次群报没有生成出来。" },
  ];
  let dgN = 4;
  const DGST = { running: "生成中", ok: "已完成", partial: "文字好了，图没成", empty: "当天没什么聊天", error: "没生成出来" };
  {
    const { init, reg } = collect([F.sw("digest.enabled", "每天写群报", "把当天的聊天写成一页。能力页这条任务会发到摸鱼小分队", true), F.area("digest.imagePrompt", "配图提示词", "每天画配图时用这段，可以改", "按当天聊天画一张简洁配图，不要出现真实姓名和聊天原文。", 400)]);
    init["digest.time"] = "23:30"; for (const g of GROUPS) init[`digest.sessions.${g.id}`] = g.id === "moyu"; for (const g of DMS) init[`digest.sessions.${g.id}`] = false;
    store("digest", init, reg, p => p === "digest.enabled" ? "每天写群报" : p === "digest.time" ? "几点写" : p === "digest.imagePrompt" ? "配图提示词" : sessOf(p.split(".").pop())?.n || p);
  }
  const Z = p => STORE.digest.now[p];
  const dgRow = d => { const g = sessOf(d.g) || { n: d.g }; return `<a class="item" href="#/groups/${d.id}"><span class="ps-pic mini" aria-hidden="true">${icon(d.img ? "image" : "digest")}</span><span class="grow"><b>${safe(d.t)}</b><small class="num">${g.n}，${d.day}，${d.n} 条消息${d.dur ? `，用时 ${d.dur}` : ""}</small>${d.preview ? `<small class="ps-dg-prev">${safe(d.preview)}</small>` : ""}</span>${d.status && d.status !== "ok" ? `<span class="tag">${DGST[d.status] || d.tag || ""}</span>` : ""}${chev}</a>`; };
  const dgList = () => { const shown = DIGEST.slice(0, dgN); return block(shown.map(dgRow).join("") || '<p class="ps-empty">还没有群报</p>') + `<p class="ps-note num">${DIGEST.length > shown.length ? `共 ${DIGEST.length} 份，显示最近 ${shown.length} 份` : `共 ${DIGEST.length} 份`}</p>` + (DIGEST.length > shown.length ? `<div class="ps-acts"><button type="button" class="btn" data-act="dgmore">再看</button></div>` : ""); };
  const groupHome = () => subbar("群", "hoshino") + `<div class="cols"><div>${sec("各个群", block(GROUPS.map(g => { const s = STAT[g.id] || { today: 0, reply: 0, last: "还没有记录", people: [] }; const tot = (s.people || []).reduce((a, p) => a + p[1], 0); return `<a class="item" href="#/groups/g-${g.id}"><span class="av">${g.n[0]}</span><span class="grow"><b>${g.n}</b><small class="num">${s.err ? `这个群暂时统计不出来：${safe(s.err)}` : `${(s.people || []).length} 位群友${tot ? `，发言 ${tot} 条` : ""}${s.windowCount != null ? `，窗口内记录 ${s.windowCount} 条` : ""}${s.last ? `，上次 ${s.last}` : ""}`}</small></span>${chev}</a>`; }).join(""), 66))}
    ${sec("手动加群", block(`<div class="item ps-col"><label class="ps-top" for="ps-goid2"><span class="grow"><b>群的 32 位 openid</b><small>统计列表里没有的群，可以贴编号加进来</small></span></label><div class="ps-add"><input class="ps-in" id="ps-goid2" maxlength="32" autocomplete="off" spellcheck="false" placeholder="32 位十六进制" data-enter="addgroup"><button type="button" class="btn" data-act="addgroup">添加</button></div></div>`))}</div>
    <div>${sec("最近的群报", dgList())}${sec("", block(go("groups/digest", "群报设置", Z("digest.enabled") ? `每天 ${Z("digest.time")}，新加坡时间，发到摸鱼小分队` : "已关闭")))}</div></div>`;
  const groupOne = g => { const s = STAT[g.id] || { today: 0, reply: 0, last: "还没有记录", people: [] }, mx = Math.max(1, ...s.people.map(p => p[1])), P = STORE.persona.saved, on = (t, to, v, off) => `<a class="item" href="#/${to}"><span class="grow"><b>${t}</b></span><span class="${off ? "dim" : "ps-right"} num">${v}</span>${chev}</a>`;
    const pv = STORE.voice.saved, ps = STORE.stickers.saved, vOn = pv["voice.enabled"] && pv[`voice.perConversation.${g.id}.enabled`], sOn = ps["sticker.enabled"] && ps[`sticker.sessions.${g.id}.enabled`], pOn = P["humanlike.enabled"] && P[`lab.groups.${g.id}`], dOn = STORE.digest.saved["digest.enabled"] && STORE.digest.saved[`digest.sessions.${g.id}`];
    return deep(subbar(g.n, "groups")) + `<div class="cols"><div>${sec("谁聊得多", `<div class="block ps-people">${s.people.map(([n, a, b, c, t, u, oid]) => `<button type="button" class="item" data-act="prof" data-id="${safe(oid)}"><span class="av dm">${n[0]}</span><span class="grow"><b>${n}</b><span class="meter" style="--v:${Math.round(a / mx * 100)}%"><i></i></span><span class="ps-nums num"><span>说了 ${a} 条</span><span>她回了 ${b} 次</span><span>没接 ${c} 次</span>${u ? `<span>说不准有没有回 ${u} 轮</span>` : ""}</span></span><span class="when num">${t}</span></button>`).join("") || '<p class="ps-empty">这段时间还没人说话</p>'}</div><p class="ps-note">这里统计网关保留的最近一个历史窗口${s.windowFrom ? `，从 ${s.windowFrom} 起` : ""}${s.windowCount != null ? `，窗口内记录 ${s.windowCount} 条（含工具结果）` : ""}。聊天里点头像看到的是当前会话窗口，范围更短，数字会更小。回没回按轮数，算在叫她的人头上。点一个人可以改称呼和备注。</p>`)}
    ${sec("手动加人", block(`<div class="item ps-col"><label class="ps-top" for="ps-poid2"><span class="grow"><b>群友的 32 位 openid</b><small>统计里还没出现的人，可以先加进来</small></span></label><div class="ps-add"><input class="ps-in" id="ps-poid2" maxlength="32" autocomplete="off" spellcheck="false" placeholder="32 位十六进制" data-enter="addperson"><button type="button" class="btn" data-act="addperson">加入</button></div></div>`))}</div>
      <div>${sec("这个群开了什么", block(on("性格", "persona/g-" + g.id, pOn ? "开着" : "关着", !pOn) + on("语音", "voice/rules", vOn ? `${Math.round((pv[`voice.perConversation.${g.id}.probability`] ?? pv["voice.probability"]) * 100)}%` : "关着", !vOn) + on("表情", "stickers/send", sOn ? `${Math.round((ps[`sticker.sessions.${g.id}.probability`] ?? ps["sticker.attachProbability"]) * 100)}%` : "关着", !sOn) + on("群报", "groups/digest", dOn ? `每天 ${STORE.digest.saved["digest.time"]}` : "关着", !dOn) + on("记忆", "memory/p-" + g.id, `${SUBJ.find(x => x.id === g.id)?.c || 0} 条`)))}
      <div class="ps-acts"><a class="btn" href="#/sessions/${g.id}">${icon("chat")}去看聊天</a></div></div></div>`; };

  const digestSet = () => deep(subbar("群报设置", "groups")) + `<p class="ps-say">和能力页那条群报任务对齐：每天 23:30，新加坡时间（Asia/Singapore），写完发到摸鱼小分队。</p><div class="ps-form">${block(ctl("digest", STORE.digest.fields["digest.enabled"]) + `<label class="item"><span class="grow"><b>几点写</b><small>新加坡时间（Asia/Singapore），跟能力页一样。控制台晚于这个时间启动时会补上当天的</small></span><input class="ps-in num" type="time" value="${Z("digest.time")}" data-chg="time"></label><div class="item"><span class="grow"><b>配图模型</b><small>只显示当前用的模型</small></span><span class="ps-right">配图模型</span></div>` + ctl("digest", { c: "area", p: "digest.imagePrompt", t: "配图提示词", d: "每天画配图时用这段，可以改", v: Z("digest.imagePrompt"), len: 400 }))}
    ${sec("哪些会话要群报", block(SESS().map(g => `<label class="item"><span class="av ${g.dm ? "dm" : ""}">${g.n[0]}</span><span class="grow"><b>${g.n}</b><small>${g.dm ? "其他会话" : "群聊"}${DIGEST.some(d => d.g === g.id) ? `，上次 ${DIGEST.find(d => d.g === g.id).day}` : "，还没写过"}</small></span>${sw(`data-f="digest.sessions.${g.id}"`, Z(`digest.sessions.${g.id}`))}</label>`).join(""), 66))}
    ${sec("", block(`<button type="button" class="item" data-act="runnow">${icon("bolt")}<span class="grow"><b>现在就写今天的</b><small>会用掉一次文字和一次配图额度</small></span></button>`))}
    ${sec("最近的群报", dgList())}</div>`;
  const digestOne = d => { const g = sessOf(d.g) || { n: d.g }; return deep(subbar(`${g.n}，${d.day}`, "groups/digest")) + `<div class="ps-form">${d.img ? `<button type="button" class="ps-fig" data-act="dimg" data-id="${d.id}" aria-label="查看大图">${icon("image")}配图</button>` : d.tag === "配图没画成" ? '<p class="ps-note">这次配图没成功，只有文字</p>' : ""}<div class="block ps-doc">${md(d.x)}</div>${d.err ? `<p class="ps-note ps-danger">${safe(d.err)}</p>` : ""}<dl class="ps-kv ps-note num"><dt>消息</dt><dd>${d.n} 条</dd><dt>用量</dt><dd>${d.use}</dd>${d.dur ? `<dt>用时</dt><dd>${d.dur}</dd>` : ""}${d.textModel ? `<dt>文字模型</dt><dd class="ps-file">${d.textModel}</dd>` : ""}${d.imageModel ? `<dt>配图模型</dt><dd>${d.imageModel}</dd>` : ""}<dt>参考了当天小结</dt><dd>${d.notes ? "是" : "没有"}</dd>${d.tag ? `<dt>状态</dt><dd>${d.tag}</dd>` : ""}<dt>几点写</dt><dd>每天 23:30，新加坡时间</dd><dt>会不会发到 QQ</dt><dd>${d.g === "moyu" ? "会发到摸鱼小分队" : "这份是演示记录，能力页当前任务发到摸鱼小分队"}</dd></dl>${d.prompt != null ? sec("配图提示词", block(`<div class="item ps-col"><textarea class="ps-in" data-chg="dprompt" data-id="${d.id}" maxlength="400" aria-label="这份群报的配图提示词">${safe(d.prompt)}</textarea><p class="ps-note">可以看，也可以改。改完只影响这一份的记录，下次重画会用群报设置里的提示词。</p></div>`)) : ""}</div>`; };

  const PROF = {};
  HS.page("groups", id => { const g = GROUPS.find(x => "g-" + x.id === id), d = DIGEST.find(x => x.id === id); return page("digest", g ? groupOne(g) : d ? digestOne(d) : id === "digest" ? digestSet() : groupHome()); }, main => bind(main, "digest", {
    time: (_, t) => { if (!t.value) { t.value = Z("digest.time"); return; } STORE.digest.now["digest.time"] = t.value; syncSave(); },
    dprompt: (k, t) => { const d = DIGEST.find(x => x.id === k); if (d) d.prompt = t.value; },
    dgmore: () => { dgN = DIGEST.length; refresh(); },
    dimg: async () => { await ask({ title: "群报配图", body: `<div class="ps-fig" role="img" aria-label="群报配图">${icon("image")}配图</div>`, ok: "", no: "关闭" }); },
    addgroup: () => {
      const id = ($("#ps-goid2", main)?.value || "").trim().toLowerCase();
      if (!OID.test(id)) return toast("openid 要是 32 位十六进制");
      if (GROUPS.some(g => g.oid === id)) return toast("这个群已经在名单里了");
      const g = { id: "g" + id.slice(0, 8), n: "手动添加的群", oid: id };
      GROUPS = [...GROUPS, g]; bootGroup(g); STAT[g.id] = { today: 0, reply: 0, last: "还没有记录", people: [] };
      refresh(); toast("已加上这个群");
    },
    addperson: () => {
      const gid = (location.hash.split("/")[2] || "").replace(/^g-/, ""), id = ($("#ps-poid2", main)?.value || "").trim().toLowerCase();
      if (!OID.test(id)) return toast("openid 要是 32 位十六进制");
      const s = STAT[gid]; if (!s) return;
      if (s.people.some(p => p[6] === id)) return toast("这个人已经在名单里了");
      s.people = [...s.people, ["手动添加", 0, 0, 0, "刚刚", 0, id]]; refresh(); toast("已加上这个人");
    },
    prof: async oid => {
      const hit = Object.values(STAT).flatMap(s => s.people || []).find(p => p[6] === oid), whoP = PEOPLE.find(p => p.oid === oid);
      const cur = PROF[oid] || { name: "", note: "", alias: whoP?.n || hit?.[0] || "", qq: hit?.[0] || whoP?.n || "", at: "", messages: hit?.[1] ?? 0, replies: hit?.[2] ?? 0, silences: hit?.[3] ?? 0 };
      const r = await ask({ title: "发言人资料", body: `<p class="ps-file">${safe(oid)}</p><dl class="ps-kv num"><dt>别名</dt><dd>${safe(cur.alias || "—")}</dd><dt>QQ 名</dt><dd>${safe(cur.qq || "—")}</dd><dt>上次修改</dt><dd>${safe(cur.at || "还没改过")}</dd><dt>发言</dt><dd>${cur.messages ?? 0} 条</dd><dt>她回了</dt><dd>${cur.replies ?? 0} 轮</dd><dt>没出声</dt><dd>${cur.silences ?? 0} 轮</dd></dl><p class="ps-note">这里的次数跟本页群统计同一份，按历史窗口算。聊天里点头像看到的是当前会话窗口，数字会不一样。</p><label class="ps-lab">称呼<input class="ps-in" data-x="n" maxlength="40" value="${safe(cur.name)}" placeholder="比如：小葵"></label><label class="ps-lab">备注<textarea class="ps-in" data-x="note" maxlength="4000">${safe(cur.note)}</textarea></label><p class="ps-note">档案只存在这里，她看不到。备注最多 4000 字。</p>`, ok: "保存", read: d => ({ ...cur, name: $("[data-x=n]", d).value.trim(), note: $("[data-x=note]", d).value.trim(), at: "刚刚" }) });
      if (!r) return; PROF[oid] = r; toast(r.name || r.note ? "档案已保存" : "档案已清空");
    },
    runnow: async () => {
      const on = SESS().filter(g => STORE.digest.saved[`digest.sessions.${g.id}`]); if (!on.length || !STORE.digest.saved["digest.enabled"]) return toast("先打开群报，选好会话并保存");
      const k = await ask({ title: "现在就写今天的群报？", body: `<label class="ps-lab">哪个群<select class="ps-in">${on.map(g => `<option value="${g.id}">${g.n}</option>`).join("")}</select></label><p>会在后台生成。能力页这条任务写完会发到摸鱼小分队。</p>`, ok: "继续", read: d => $("select", d).value });
      if (!k) return;
      const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Singapore" });
      const had = DIGEST.some(d => d.g === k && d.day === `${+today.slice(5, 7)}月${+today.slice(8)}日`);
      if (!await ask({ title: "这会消耗额度", body: `<p>立即生成要调用一次文字模型和一次配图模型，会用掉额度。${had ? "今天这个群已经有一份群报了，重新生成会覆盖它，并且再扣一次额度。" : ""}确定要现在生成吗？</p>`, ok: "消耗额度并生成", bad: 1 })) return;
      toast("开始写了，好了会出现在群报列表里");
    },
  }));
})();

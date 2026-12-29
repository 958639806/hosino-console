import * as deskSix from "./desk-six.js?v=2026.12.29";
import { openFinder } from "./purpose-search.js?v=2026.12.29";
import { clearTrialShelf } from "./trial-shelf.js?v=2026.12.29";
import { hbPanel, hbModeHint, hbLogSummary, bindHeartbeat, morningGuide } from "./heartbeat-view.js?v=2026.12.29";
import { installRehearsal, exposeHumanDraft } from "./persona-rehearsal.js?v=2026.12.29";
import * as xyChat from "./rd/conversation.js?v=2026.12.29";
import * as xy from "./rd/life.js?v=2026.12.29";
import {chartHTML,bindChart} from "./rd/charts.js?v=2026.12.29";
import * as rd from "./rd/shell.js?v=2026.12.29";
import {latency,readDraft,saveDraft,scheduleDraft,clearDrafts,hasDrafts,guardComposition} from "./rd/signals.js?v=2026.12.29";
import { voicePreviewPanel, bindVoicePreview } from "./voice-preview.js?v=2026.12.29";
import { modelCollapse, modelSummary, modelBodyId } from "./model-collapse.js?v=2026.12.29";
import { openUsageDetailPage } from "./usage-detail.js?v=2026.12.29";
import { renderServerStatusCard } from "./server-status-card.js?v=2026.12.29";
import { renderSub2apiStatusCard } from "./sub2api-status-card.js?v=2026.12.29";
import { todayMoodLine, watchMood } from "./today-mood.js?v=2026.12.29";

import { api, setUnauthedHandler, notReady, mediaOf, rawReq } from "./api.js?v=2026.12.29";
import { canShowQqWhy, showQqWhy } from "./qq-why.js?v=2026.12.29";
import { watchPromiseSummary } from "./promise-summary.js?v=2026.12.29";
import { showReplyTrace } from "./reply-trace.js?v=2026.12.29";
import { renderHostHealth, renderLinkHistory, mountServiceTrends } from "./monitoring.js?v=2026.12.29";
import { makeCred } from "./cred-adapter.js?v=2026.12.29";
const cred = makeCred(rawReq);
import { makeGroupScenes } from "./group-scenes.js?v=2026.12.29";
import { makeMemSearch, makeMemoryTrail, mountMemoryLookup, ALL as MS_ALL, pickDefaultScope } from "./memsearch-adapter.js?v=2026.12.29";
const memSearch = makeMemSearch(rawReq), memoryTrail = makeMemoryTrail();
import { md } from "./md.js?v=2026.12.29";
import { pluginCenter } from "./plugin-center.js?v=2026.12.29";
import { ic, fileIcon } from "./icons.js?v=2026.12.29";

// ---------- 小工具 ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const h = (strs, ...vals) => strs.reduce((a, s, i) => a + s + (i < vals.length ? (vals[i]?.__raw ?? esc(vals[i])) : ""), "");
const raw = s => ({ __raw: s });
const groupScenes = makeGroupScenes({ read: rawReq, sheet, confirm: confirmDialog, esc, icon: ic, onMember: options=>deskSix.toMember({...options,ok:()=>CAN_COMPANION&&!!$("#view .chathead [data-x=sx-scene]")}) });
const bytes = n => { if (n == null || isNaN(n)) return "—"; const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return n.toFixed(n < 10 && i ? 1 : 0) + " " + u[i]; };
const dur = s => { if (s == null) return "—"; s = Math.floor(s); const d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? `${d} 天 ${hh} 小时` : hh ? `${hh} 小时 ${m} 分` : m ? `${m} 分钟` : `${s} 秒`; };
const toMs = t => t == null ? null : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
const fmtTime = t => xyChat.when(toMs(t));
const ago = t => { const ms = toMs(t); if (!ms) return ""; const s = (Date.now() - ms) / 1000; if (s < 0) return "即将"; if (s < 60) return "刚刚"; if (s < 3600) return Math.floor(s / 60) + " 分钟前"; if (s < 86400) return Math.floor(s / 3600) + " 小时前"; return Math.floor(s / 86400) + " 天前"; };
const until = t => { const ms = toMs(t); if (!ms) return ""; const s = (ms - Date.now()) / 1000; if (s <= 0) return "马上"; if (s < 3600) return Math.ceil(s / 60) + " 分钟后"; if (s < 86400) return Math.round(s / 3600) + " 小时后"; return Math.round(s / 86400) + " 天后"; };
const num = n => n == null ? "—" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(n);
const pct = (a, b) => b ? Math.max(0, Math.min(100, a / b * 100)) : 0;
const barCls = p => p > 90 ? "bad" : p > 75 ? "warn" : "";
const jsonView = o => h`<pre class="code">${JSON.stringify(o, null, 2)}</pre>`;
const asArr = v => Array.isArray(v) ? v : v && typeof v === "object" ? Object.entries(v).map(([k, x]) => (x && typeof x === "object" ? { id: k, ...x } : { id: k, value: x })) : [];
function findKey(o, re, depth = 0) { if (!o || typeof o !== "object" || depth > 4) return null; for (const [k, v] of Object.entries(o)) { if (re.test(k)) return v; const r = findKey(v, re, depth + 1); if (r != null) return r; } return null; }
const pick = (o, ...ks) => { for (const k of ks) if (o?.[k] != null) return o[k]; };
let toastT; function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600); }
const pill = (txt, cls = "", live) => h`<span class="pill ${cls}"><span class="dot ${live ? "live" : ""}"></span>${txt}</span>`;
const stateOf = o => {
  if (o == null) return ["未知", ""];
  if (typeof o === "boolean") return o ? ["正常", "ok"] : ["未连接", "bad"];
  const st = String(pick(o, "status", "state") || "").trim().toLowerCase().replace(/[ -]+/g, "_");
  const connected = pick(o, "connected", "ok", "running", "healthy");
  if (o.lastError || o.error || /^(?:error|fail(?:ed|ure)?|down|unhealthy|.*_error|.*_failed)$/.test(st)) return ["异常", "bad"];
  if (connected === false || o.enabled === false || /^(?:stop(?:ped)?|off(?:line)?|disconn(?:ected)?|inactive|idle|not_ready|disabled|unloaded)$/.test(st)) return ["离线", "warn"];
  if (/^(?:connecting|reconnecting|starting|loading|pending)$/.test(st)) return ["连接中", ""];
  if (connected === true || /^(?:ok|run(?:ning)?|connect(?:ed)?|ready|online|loaded|active|healthy)$/.test(st)) return ["在线", "ok"];
  return [st || "未知", ""];
};

// 图标：见 icons.js（星野·线标草稿）
const ROUTES = [
  ["changes","改动记录","clock"],
  ["reply-performance","回复性能","pulse"],["settings-health","设置生效检查","gear"],["social","相处手帐","heart"],
  ["overview", "概览", "home"], ["sessions", "会话", "chat"], ["models", "模型与用量", "model"], ["channels", "渠道", "channel"],
  ["plugins", "插件与技能", "plug"], ["cron", "定时任务", "clock"], ["approvals", "审批与配对", "shield"], ["tools", "工具与扩展", "wrench"],
  ["digest", "群报", "digest"], ["interactions", "互动统计", "people"], ["stickers", "表情库", "smile"], ["behavior", "主动行为参数", "bolt"], ["fun", "小脾气参数", "flame"], ["humanlike", "拟人化", "people"],
  ["files", "人设文件", "file"], ["audit", "审计与诊断", "pulse"], ["logs", "日志", "logs"], ["memory", "记忆", "brain"], ["config", "配置", "gear"], ["cli", "原生 CLI", "term"],
];
// ---------- 会话别名（显示顺序：别名 → 网关 label → displayName → 原始 id） ----------
let ALIAS = {};
const loadAliases = () => api.aliases().then(d => { ALIAS = d?.aliases || d || {}; }).catch(() => {});
function aliasFor(id) {
  if (!id) return ""; if (ALIAS[id]) return ALIAS[id];
  const up = String(id).toUpperCase();
  for (const [k, v] of Object.entries(ALIAS)) if (k.length >= 6 && up.includes(k.toUpperCase())) return v;
  return "";
}
// v2.4：m.sender 由字符串变为 {id,name,source}；旧 id 在 m.senderId。两种形状都兼容
const senderId = m => (m?.sender && typeof m.sender === "object" ? m.sender.id : typeof m?.sender === "string" ? m.sender : null) || m?.senderId || null;
const senderLabel = m => { const id = senderId(m), so = m?.sender && typeof m.sender === "object" ? m.sender : null; return aliasFor(id) || so?.name || m?.senderName || (id ? shortId(id) : ""); };
const isOpenId = id => /^[0-9a-f]{32}$/i.test(id || "");
const canonicalQqTo = raw => {
  // QQ-TARGET-NORMALIZE v1 (keep in sync with qq-target-normalize.cjs). Do not read session keys.
  const OPENID_HEX = /^[0-9a-fA-F]{32}$/, OPENID_UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/, GROUP_ID = /^[A-Za-z0-9_-]{6,80}$/;
  if (typeof raw !== "string") return null;
  const s = raw.trim(); if (!s || /^agent:/i.test(s) || /\|/.test(s) || /\s/.test(s)) return null;
  const lower = s.toLowerCase();
  if (lower.startsWith("qqbot:group:c2c:") || lower.startsWith("group:c2c:")) return null;
  const c2c = ["qqbot:channel:c2c:","channel:c2c:","qqbot:user:c2c:","user:c2c:","user:direct:","user:dm:","qqbot:direct:","qqbot:dm:","qqbot:user:","qqbot:c2c:","direct:","dm:","user:","c2c:"];
  for (const p of c2c) if (lower.startsWith(p)) { const id = s.slice(p.length); return (OPENID_HEX.test(id) || OPENID_UUID.test(id)) ? { to: "qqbot:c2c:" + id, kind: "c2c", id } : null; }
  const grp = ["qqbot:group:","group:"];
  for (const p of grp) if (lower.startsWith(p)) { const id = s.slice(p.length); return GROUP_ID.test(id) && !id.includes(":") ? { to: "qqbot:group:" + id, kind: "group", id } : null; }
  if (OPENID_HEX.test(s) || OPENID_UUID.test(s)) return { to: "qqbot:c2c:" + s, kind: "c2c", id: s };
  return null;
};
const qqDestTo = sess => sess?.deliveryContext?.to || sess?.delivery?.context?.to || sess?.origin?.to || sess?.lastTo || "";
const qqTarget = key => { const m = /qqbot:(group|c2c|direct|dm):([^:]+)/i.exec(key || ""); return m ? { kind: m[1].toLowerCase() === "group" ? "group" : "c2c", id: m[2] } : null; };
const qqDestResolved = sess => canonicalQqTo(qqDestTo(sess));
const shortId = id => String(id || "").length > 14 ? String(id).slice(0, 6) + "…" + String(id).slice(-4) : String(id || "");
const rawId = x => { const t = qqTarget(x.key); return t ? (t.kind === "group" ? "群 " : "私聊 ") + shortId(t.id) : x.key; };
const isGroupNoName = x => !(x.alias || aliasFor(x.key)) && !x.label && qqTarget(x.key)?.kind === "group";
const sessName = x => x.alias || aliasFor(x.key) || x.label || (isGroupNoName(x) ? "未命名的群" : "") || x.displayName || rawId(x);
const nameHtml = x => `${esc(sessName(x))}${isGroupNoName(x) ? `<span class="namehint">点这里起个名字</span>` : ""}<span class="pen" aria-hidden="true">${ic("pencil")}</span>`;
function inlineRename(el, x, after) {
  if (el.querySelector("input")) return;
  const old = x.alias || aliasFor(x.key);
  el.innerHTML = `<input class="input rename" value="${esc(old)}" placeholder="给「${esc(rawId(x))}」起个名字" aria-label="别名" maxlength="40">`;
  const inp = el.querySelector("input"); inp.focus(); inp.select();
  let done = false;
  const finish = async save => { if (done) return; done = true;
    const v = inp.value.trim();
    if (save && v !== old) { const ok = await act(() => api.setAlias(x.key, v), v ? `已改名为「${v}」` : "已清除别名"); if (ok) { if (v) ALIAS[x.key] = v; else delete ALIAS[x.key]; x.alias = v || null;  } }
    after(); };
  inp.onkeydown = e => { if (e.key === "Enter" && !e.isComposing && e.keyCode!==229) { e.preventDefault(); finish(true); } if (e.key === "Escape") finish(false); };
  inp.onblur = () => finish(true);
  inp.onclick = e => { e.preventDefault(); e.stopPropagation(); };
}

const TABS0 = ["overview", "sessions", "hoshino", "models"];
// v2.9.1 原生 CLI 仅 owner：判断字段待 API.md 最终确定。这里是唯一开关点——
// 目前 /api/me 只有 {authed}，没有角色字段 → 默认显示；一旦带了 role/isOwner 就按它来
let CAN_CLI = true;
const cliAllowed = me => me?.isOwner != null ? !!me.isOwner : me?.role != null ? me.role === "owner" : true;
let CAN_COMPANION = false;
const hidden = k => ["changes","companion"].includes(k) ? !CAN_COMPANION : ["cli","nook","sky"].includes(k) && !CAN_CLI;
const TABS = new Proxy([], { get: (_, k) => { const a = TABS0.filter(x => !hidden(x)); const v = a[k]; return typeof v === "function" ? v.bind(a) : v; } });

// ---------- 主题 ----------
const isDark = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
function toggleTheme() { const n = isDark() ? "light" : "dark"; document.documentElement.dataset.theme = n; try { localStorage.setItem("hs-theme", n); } catch {} renderChrome(); }

// ---------- 外壳 ----------
const app = $("#app");
let current = null, timers = [], routeGeneration = 0;
const timerSpecs = new Map();
const stopViewInterval = id => { clearInterval(id); timerSpecs.delete(id); };
const clearTimers = () => { timers.forEach(stopViewInterval); timers = []; };
// A delayed view must not start polling after navigation has detached its owner.
function viewInterval(owner, fn, ms) {
  if (!owner.isConnected) return null;
  const id = setInterval(() => { if (!owner.isConnected) return stopViewInterval(id); if (!document.hidden) fn(); }, ms);
  timerSpecs.set(id, { owner, fn, ms });
  timers.push(id); return id;
}
function replaceView() {
  const old = $("#view"); if (!old) return null;
  disposeDesk(old);
  old._releaseComposer?.();
  old._releaseNook?.();
  old._releaseSky?.();
  old._releaseMood?.();
  old._releaseNav?.();
  old._releaseCompanion?.();
  const next = old.cloneNode(false); old.replaceWith(next); return next;
}

function shell() {
  app.innerHTML = rd.navigation(hidden);
  // 注意：#app 是常驻节点，shell() 每次登录/过期重登都会再跑一遍；监听只能绑一次，否则「更多」会叠出多层
  if (!app.dataset.bound) { app.dataset.bound = "1";
  app.addEventListener("click", e => { const a = e.target.closest("[data-act]"); if (!a) return; const act = a.dataset.act; if (act === "theme") toggleTheme(); if (act === "logout") logout(); if (act === "search") searchSheet(a.dataset.findMode); if (act === "newsess") newSessionSheet(); });
  }
  renderChrome();
}
function renderChrome() {
  const area = current==="reply-performance"?"sessions":current==="social"||current==="settings-health"||current==="changes"?"persona":current;
  rd.highlight(area, location.hash.split("#")[2] || "");
}
function top(title, sub, extra = "") { const back = current && current !== "more" && !TABS.includes(current) ? `<a class="iconbtn back" href="#/more" aria-label="返回更多">${ic("back")}</a>` : ""; return `<header class="top">${back}<h1>${esc(title)}${sub ? `<span class="sub">${esc(sub)}</span>` : ""}</h1>${extra}<button class="iconbtn" data-act="search" aria-label="全局搜索">${ic("search")}</button><button class="iconbtn" data-act="theme" aria-label="切换深浅色">${ic(isDark() ? "sun" : "moon")}</button></header>`; }

const inertBeforeSheets = new Map();
const topSheet = () => [...document.querySelectorAll("[data-v3sheet], .lightbox")].at(-1);
function syncSheetInert() {
  const top = topSheet();
  if (!top) { for (const [node, inert] of inertBeforeSheets) node.inert = inert; inertBeforeSheets.clear(); return; }
  for (const node of document.body.children) {
    if (!inertBeforeSheets.has(node)) inertBeforeSheets.set(node, node.inert);
    node.inert = node !== top;
  }
}
const sheetTabStops = host => [...host.querySelectorAll('a[href],button,input,textarea,select,[tabindex]')].filter(node => node.tabIndex >= 0 && !node.matches(":disabled") && !node.closest("[hidden],[inert]") && node.getClientRects().length);
function focusSheet(host, preferred) {
  const dialog = host.querySelector(".sheet") || host;
  const target = preferred && host.contains(preferred) && !preferred.closest("[hidden],[inert]") && preferred.getClientRects().length ? preferred : sheetTabStops(host)[0] || dialog;
  target?.focus();
}
function sheet(html, onMount, kind) {
  // 同一种面板已经开着就不再叠一层（防重复绑定/双击/触摸+点击双触发）
  if (kind) { const ex = document.querySelector(`[data-sheet="${kind}"]`); if (ex) return ex._v3close; }
  const previousFocus = document.activeElement;
  const s = document.createElement("div"); if (kind) s.dataset.sheet = kind; s.innerHTML = `<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
  s.dataset.v3sheet = "1"; document.body.append(s);
  history.pushState({ ...(history.state || {}), sheet:1, sheetDepth:(history.state?.sheetDepth||0)+1 }, "");
  // 界面关掉：不调 history.back（避免和随后的跳转抢历史），留下的空历史由 popstate 跳过
  const snap = new WeakMap(); const valueOf = t => t.type === "checkbox" || t.type === "radio" ? t.checked : t.value;
  const take = e => { const t = e.target; if (t.matches?.("input,textarea,select") && !snap.has(t)) snap.set(t, valueOf(t)); };
  for (const ev of ["focusin", "pointerdown", "keydown", "beforeinput"]) s.addEventListener(ev, take, true);
  s._v3dirty = () => !s.dataset.confirm && !s.querySelector("#gq") && (close.isDirty?.() || [...s.querySelectorAll("[data-save]:not([disabled])")].some(b => !b.closest("[hidden]")) || [...s.querySelectorAll("input:not([readonly]),textarea:not([readonly]),select")].some(t => snap.has(t) && snap.get(t) !== valueOf(t)));
  let closing = null, dismissed = false;
  const dismiss = () => {
    if (!dismissed) {
      dismissed = true; s.remove(); s._onclose?.(); syncSheetInert();
      const top = topSheet();
      if (top) focusSheet(top, previousFocus);
      else if (previousFocus?.isConnected && !previousFocus.closest("[inert]")) previousFocus.focus({preventScroll:kind==="conversation-groups"});
      if(kind==="conversation-groups"&&location.hash==="#/persona#conversation-lab/groups"&&!top){
        history.replaceState({...history.state,pickerClosed:true},"");
      }
    }
    return true;
  };
  const close = force => {
    if ((s._authSuspended || close.isBusy?.()) && force !== true) return Promise.resolve(false);
    if (force === true || !s.isConnected || !s._v3dirty()) return Promise.resolve(dismiss());
    if (!closing) closing = confirmDialog({ title: "还有改动没保存", body: "确定关掉吗？改动会丢掉。", ok: "关掉", danger: true }).then(ok => ok ? dismiss() : false).finally(() => { closing = null; });
    return closing;
  };
  close.markSaved = values => s.querySelectorAll("input,textarea,select").forEach(t => snap.set(t, values?.has(t) ? values.get(t) : valueOf(t)));
  s._v3close = close;
  s.querySelector(".scrim").onclick = () => close();
  s.addEventListener("click", async e => { const a = e.target.closest("a[href^=\"#/\"]"); if (!a || e.defaultPrevented) return; e.preventDefault(); if (await close()) location.hash = a.getAttribute("href"); });
  onMount?.(s.querySelector(".sheet"), close);
  syncSheetInert(); if (s === topSheet()) focusSheet(s);
  return close;
}
document.addEventListener("keydown", e => {
  const host = topSheet(); if (!host) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); host._v3close(); }
  if (e.key === "Tab") {
    const stops = sheetTabStops(host), first = stops[0], last = stops.at(-1), active = document.activeElement;
    if (!first || !host.contains(active) || (e.shiftKey ? active === first : active === last)) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); if (!first) focusSheet(host); }
  }
});
document.addEventListener("focusin", e => { const host = topSheet(); if (host && !host.contains(e.target)) focusSheet(host); });
let suspendedUi = null, loggingOut = false;
const authOverlays = "[data-v3sheet], .lightbox, .undo";
function discardSuspendedUi() {
  if (!suspendedUi) return;
  memoryTrail.clear(); CP_MSCACHE.clear();
  cxDrafts.clear();
  for (const node of [...suspendedUi.overlays.childNodes].reverse()) { if (node._v3close) node._v3close(true); else node.remove(); }
  disposeDesk(suspendedUi.content.querySelector("#view"));
  suspendedUi.content.querySelector("#view")?._releaseNook?.();
  suspendedUi.content.querySelector("#view")?._releaseSky?.();
  suspendedUi.content.querySelector("#view")?._releaseMood?.();
  suspendedUi = null;
}
function restoreSuspendedUi() {
  const saved = suspendedUi; suspendedUi = null;
  app.replaceChildren(saved.content); document.body.append(saved.overlays);
  resumeFaceRetries();
  $("#view")?._resumeNook?.();
  $("#view")?._resumeSky?.();
  $("#view")?._resumeMood?.();
  if(saved.current==="overview"&&$("#view"))startToday($("#view"));
  if(["overview","hoshino"].includes(saved.current) && $("#view")) agendaStatus($("#view"));
  syncChatLayout();
  for (const node of document.querySelectorAll(authOverlays)) node._authSuspended = false;
  history.replaceState(saved.history, "", saved.hash); current = saved.current;
  for (const spec of saved.intervals) viewInterval(spec.owner, spec.fn, spec.ms);
  syncSheetInert();
  const host = topSheet(); if (host) focusSheet(host, saved.focus); else if (saved.focus?.isConnected) saved.focus.focus();
  window.scrollTo(0, saved.scrollY); renderChrome();
}
async function logout() {
  if (loggingOut) return; loggingOut = true;
  if (deskDirty() || [...cxDrafts.values()].some(d=>d.text || d.tray.count() || d.sending) || hasDrafts()) {
    const confirmed=await confirmDialog({title:"要退出登录吗？",body:"退出后会丢弃未保存的改动，清空本标签页的文字草稿和待发送附件。",ok:"确认退出",danger:true});
    if(!confirmed){loggingOut=false;return;}
  }
  try { await api.logout(); clearDrafts(); showLogin({ preserve: false }); }
  catch (error) { toast(error.message); }
  finally { loggingOut = false; }
}

// ---------- 登录 ----------
function showLogin({ preserve = true } = {}) {
  deskSix.clearVisits();
  if(!preserve)clearTrialShelf();
  if (!preserve) { memoryTrail.clear(); CP_MSCACHE.clear(); }
  vvStop();
  if(!preserve) for(const ref of faceRetries.keys()) discardFaceRetry(ref);
  if (preserve && $(".login", app)) return;
  // Never keep an open microphone, call or photo view across authentication.
  const phone = $("#view");
  appointmentDraft="";
  if(!preserve || !phone?._pauseNook || !phone?._resumeNook) disposeDesk(phone);
  if (phone?._releaseCompanion) { phone._releaseCompanion(); phone.replaceChildren(); }
  if (preserve && $(".shell", app)) {
    $("#view")?._pauseNook?.();
    $("#view")?._pauseMood?.();
    const content = document.createDocumentFragment(), overlays = document.createDocumentFragment();
    suspendedUi = { content, overlays, focus: document.activeElement, current, hash: location.hash, history: history.state, scrollY, canCli: CAN_CLI, intervals: [...timerSpecs.values()] };
    content.append(...app.childNodes);
    for (const node of document.querySelectorAll(authOverlays)) {
      node._authSuspended = true;
      if (["reply-trace","qq-why","persona-rehearsal","search"].includes(node.dataset.sheet)) node.dispatchEvent(new Event("hosino:auth-suspend"));
      if (node.isConnected) overlays.append(node);
    }
  } else if (!preserve) {
    $("#view")?._releaseNook?.();
    $("#view")?._releaseSky?.();
    $("#view")?._releaseMood?.();
    cxDrafts.clear();
    discardSuspendedUi();
    for (const node of [...document.querySelectorAll(authOverlays)].reverse()) { if (node._v3close) node._v3close(true); else node.remove(); }
    V3 = null; v3pageHash = "";
  }
  rd.resetState();
  ++routeGeneration; clearTimers(); current = null;
  clearTimeout(toastT); $("#toast").textContent = ""; $("#toast").classList.remove("show");
  app.innerHTML = `<div class="login"><form class="view" autocomplete="on">
    ${rd.loginFace()}<h1>欢迎回来，管理员</h1><p>星野 在等你哦</p>
    <input class="input" type="password" name="password" autocomplete="current-password" placeholder="输入密码" aria-label="密码" required autofocus>
    <button class="btn primary" type="submit">进入控制台</button><div class="err" aria-live="polite"></div></form></div>`;
  const f = $("form", app);
  f.onsubmit = async e => {
    e.preventDefault(); const b = $("button", f), err = $(".err", f); b.disabled = true; b.textContent = "正在验证…"; err.textContent = "";
    try { await api.login(f.password.value); if (!suspendedUi) location.hash = location.hash && location.hash !== "#/login" ? location.hash : "#/overview"; await boot(); }
    catch (x) { err.textContent = x.message; f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); f.password.select(); b.disabled = false; b.textContent = "进入控制台"; }
    finally { if (f.isConnected) { b.disabled = false; b.textContent = "进入控制台"; } }
  };
  rd.paintArt(app); syncSheetInert(); f.password.focus();
}

// ---------- 路由 ----------
// Preserve the original cascade position of each deferred stylesheet.
// Insert them once when leaving the overview, remove failed links for retry.
const sxStyles=new WeakMap();
async function loadPageStyles(){
  const slots=document.querySelectorAll("template[data-sx-css]");
  await Promise.all(Array.from(slots,slot=>{
    const existing=sxStyles.get(slot);
    if(existing)return existing;
    const flight=new Promise((resolve,reject)=>{
      const link=slot.content.querySelector("link").cloneNode(true);
      link.addEventListener("load",()=>{slot.remove();resolve()},{once:true});
      link.addEventListener("error",()=>{
        link.remove();sxStyles.delete(slot);
        reject(new Error("样式未能加载。请检查连接后重试。"));
      },{once:true});
      slot.before(link);
    });
    sxStyles.set(slot,flight);return flight;
  }));
}
function sxTodayTarget(){
  const target=document.querySelector("#view .sx-today");
  target?.focus({preventScroll:true});target?.scrollIntoView({block:"center"});
}
function sxMemoryTarget(){
  const alert=document.querySelector("#view .st-attention:not([hidden])");
  if(alert){alert.click();return}
  const details=document.querySelector("#view .st-check");
  if(details){details.open=true;details.querySelector("summary")?.focus({preventScroll:true});details.scrollIntoView({block:"center"})}
}
async function route() {
  const generation = ++routeGeneration;
  v3stamp();
  const h = location.hash || "#/overview", p = v3parse(h);
  if(h!=="#/nook/promises") appointmentDraft="";
  const mapped=canonicalPage(p);
  if(mapped && mapped!==h){history.replaceState(history.state,"",mapped);return route();}
  if(!(p.name==="system"&&p.sec==="config"))pendingConfigPath=null;
  const prevName = v3parse(v3pageHash).name;
  // 系统返回/手势离开时，有没保存的改动先问一句
  if (v3pageHash && h !== v3pageHash && !v3skip && v3dirty() && (v3parse(v3pageHash).name !== p.name || (document.querySelector("#view [data-letter-dirty]") || deskDirty()))) {
    const ok = await confirmDialog({ title: "还有改动没保存", body: "确定离开吗？没保存的改动会丢掉。", ok: "离开", danger: true });
    if (generation !== routeGeneration) return;
    if (!ok) { deskSix.stopVisit(); history.replaceState(history.state, "", v3pageHash); return; }
  }
  if(p.name!=="overview"){
    try{await loadPageStyles()}catch{
      if(generation!==routeGeneration||!$(".shell",app))return;
      if(v3pageHash&&v3pageHash!==h){
        history.replaceState(history.state,"",v3pageHash);
        toast("样式暂时无法加载，请检查连接后再打开。");
      }else {
        const v=$("#view");
        if(v){
          v.innerHTML='<section class="view"><p role="status">网页样式暂时未能加载，请检查连接。</p><button type="button" class="btn" data-sx-css-retry>重新加载</button> <a href="#/overview">返回概览</a></section>';
          v.querySelector("[data-sx-css-retry]").onclick=route;
        }
      }
      return;
    }
    if(generation!==routeGeneration||!$(".shell",app))return;
  }
  v3skip = false;
  if (V3 && document.contains(V3.el) && v3parse(v3pageHash).name !== p.name) v3saveScroll();
  if (prevName !== p.name) sessionStorage.setItem("v3prev", prevName || "");
  if (p.name !== (V3?.k) || !document.contains(V3?.el)) {
    const closed = await v3closeAll();
    if (generation !== routeGeneration) return;
    if (!closed) { deskSix.stopVisit(); history.replaceState(history.state, "", v3pageHash); return; }
  }
  if (Object.hasOwn(TOPIC,p.name) && !p.rest) { const redraw = h === v3pageHash; current = p.name; renderChrome(); if(!V3?.el?.isConnected||V3.k!==p.name)clearTimers(); v3pageHash = h; return v3topic(TOPIC[p.name], p.sec, { redraw }); }
  const al = v3alias(p.name, p.rest);
  if (al) { history.replaceState(history.state, "", `#/${al.t}#${al.sec}`); const same = V3?.k === al.t && document.contains(V3?.el); current = al.t; renderChrome(); if (!same) clearTimers(); v3pageHash = location.hash; await v3topic(TOPIC[al.t], al.sec); if (generation === routeGeneration && al.d) v3detail(al.d); return; }
  V3 = null; v3pageHash = h;
  if(p.name==="models"&&!p.rest&&current==="models"&&$("#view")?._switchModelPanel?.(location.hash))return;
  return routeBase(generation);
}
async function routeBase(generation) {
  clearTimers();
  const [, name = "overview", ...rest] = location.hash.replace(/^#/, "").split("#")[0].split("/");
  const r = Object.hasOwn(VIEWS,name)&&!(name==="changes"&&!CAN_COMPANION) ? name : "overview"; current = r; document.title=(routeTitle(r)||"星野")+" · 星野控制台"; renderChrome();
  const v = replaceView(); if (!v) return;
  v.innerHTML = `<div class="view">${top(routeTitle(r))}<div class="grid g2"><div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div></div></div>`;
  try { await VIEWS[r](v, decodeURIComponent(rest.join("/"))); }
  catch (e) { if (e.status === 401 || generation !== routeGeneration || !v.isConnected) return; v.innerHTML = `<div class="view">${top(routeTitle(r))}<div class="card empty"><span class="empty-ic">${ic("sad")}</span>出了点小状况：${esc(e.message)}<br><br><button class="btn" data-retry>再试一次</button></div></div>`; }
  if (generation !== routeGeneration || !v.isConnected) return;
  if(r!=="changes"||!rest.length)window.scrollTo(0, 0);
  if(r==="overview"){
    const pending=deskSix.visiting();
    if(pending.memory)sxMemoryTarget();
    if(pending.focusToday)sxTodayTarget();
  }
  const rb = v.querySelector("[data-retry]"); if (rb) rb.onclick = route;
}
const routeTitle = r => r === "more" ? "更多" : ROUTES.find(x => x[0] === r)?.[1] || "";
const paint = (v, html) => { v.innerHTML = `<div class="view">${html}</div>`; return v.firstChild; };

// ---------- 视图 ----------
const VIEWS = {};
// The session shell owns pending content. Lazy pages get their own lifetime, including reauthentication.
let appointmentDraft = "";
const deskStyles = new Map();
function deskStyle(href) {
  if (!deskStyles.has(href)) deskStyles.set(href,new Promise((resolve,reject)=>{
    const css=document.createElement("link");
    css.rel="stylesheet";css.href=href;css.onload=resolve;
    css.onerror=()=>{deskStyles.delete(href);css.remove();reject(new Error("样式暂时没加载成功，请重试。"));};
    document.head.append(css);
  }));
  return deskStyles.get(href);
}
function disposeDesk(v) {
  if(!v) return;
  v._endDesk?.(); v._endAgenda?.();v._endQueue?.();v._endQueue=null;
}
async function openDesk(v, module, style, extra={}) {
  let closed=false, cleanup;
  const alive=()=>!closed && v.isConnected;
  v._endDesk=()=>{
    if(closed)return;
    closed=true;
    if(typeof cleanup==="function")cleanup();
  };
  const [feature]=await Promise.all([module,style?deskStyle(style):undefined]);
  if(!alive())return;
  v.replaceChildren();
  const ctx={api,rawReq,esc,ic,alive,toast:message=>{if(alive())toast(message);},
    go:dest=>{if(alive()&&typeof dest==="string"&&/^#?\/[a-z-]/.test(dest)) location.hash=dest.replace(/^#/,"");},
    openTrace:({key,id,at})=>{ if(alive()) return showReplyTrace({sheet,rawReq,key,m:{role:"assistant",id,ts:at}}); },
    ...extra};
  cleanup=await feature.mount(v,ctx);
  if(closed&&typeof cleanup==="function")cleanup();
}
function startToday(v){
  if(!CAN_COMPANION||!v.isConnected)return;
  v._endQueue?.();
  v.querySelector(".sx-today")?.remove();
  v._endQueue=deskSix.mountQueue(v,{request:rawReq,ic,hasAgenda:!hidden("nook"),onOpen:href=>routeToPage({href}),
    onPause(){v._endAgenda?.();const badge=v.querySelector("[data-ten-alert]");if(badge){badge.hidden=true;badge.textContent=""}},
    onResume(){agendaStatus(v)}});
}
function agendaStatus(v) {
  if(hidden("nook"))return;
  const badge = v.querySelector("[data-ten-alert]");
  const detail = v.querySelector('[data-life="appointment"]');
  if (!badge && !detail) return;
  const stop=watchPromiseSummary({rawReq,alive:()=>v.isConnected,document:v.ownerDocument},(data,revision)=>{
    if(!v.isConnected)return;
    v.querySelector(".sx-today")?._summary?.(data,revision);
    if (badge) {
      badge.hidden=!data?.alert;
      badge.textContent=data?.alert?`${data.alert} 项提醒`:"";
    }
    if(detail) detail.textContent=!data?"计划和提醒":data.alert?`现在有 ${data.alert} 项提醒`:
      data.pending?`${data.pending} 件约定待完成`:"把想一起做的事写下来";
  });
  v._endAgenda=()=>{stop?.();v._endAgenda=null;};
}
VIEWS["reply-performance"]=v=>openDesk(v,import("./reply-performance.js?v=2026.12.29"),"./reply-performance.css?v=2026.12.29");
VIEWS["settings-health"]=v=>openDesk(v,import("./settings-health.js?v=2026.12.29"),"./settings-health.css?v=2026.12.29");
VIEWS.changes=(v,sub)=>openDesk(v,import("./setting-changes.js?v=2026.12.29"),null,
  {focus:sub,openScene:groupScenes.open});
VIEWS.social=(v,sub)=>openDesk(v,import("./social-growth.js?v=2026.12.29"),"./social-growth.css?v=2026.12.29",
  {...deskSix.visiting(),groupKey:sub?(/^[0-9a-f]{32}$/i.test(sub)?sub:"invalid"):undefined,requirePick:true});

function companionEntry() {
  const link = hidden("companion") ? "" : `<a href="#/companion" aria-label="前往星野电话，选择通话模式">星野电话${ic("chev")}</a>`;
  return `<div class="voice-path"><div><b>QQ 日常语音</b><small>发送规则、合成与音色库</small></div>${link}</div>`;
}
function companionRequest(signal) {
  return async (path, data) => {
    if (signal.aborted) throw signal.reason;
    if (!/^\/api\/companion\/(?:status|album|selfie|favorite|delete|ticket)$/.test(path)) throw new Error("无效的请求地址");
    const write = data !== undefined, photo = path === "/api/companion/selfie";
    const timer = AbortSignal.timeout(photo ? 360000 : 20000);
    let response, result;
    try {
      response = await fetch(path, {
        method: write ? "POST" : "GET", mode: "same-origin", credentials: "same-origin",
        cache: "no-store", redirect: "error", signal: AbortSignal.any([signal, timer]),
        headers: { "X-HS": "1", ...(write ? { "Content-Type": "application/json" } : {}) },
        body: write ? JSON.stringify(data) : undefined,
      });
      if (response.status === 401 && !signal.aborted) showLogin();
      result = await response.json();
    } catch {
      if (signal.aborted) throw signal.reason;
      throw new Error(photo ? "未收到生成结果，请刷新相册确认，避免重复生成" : timer.aborted ? "请求超时，请稍后再试" : "无法连接服务，请检查网络");
    }
    if (!response.ok) throw Object.assign(new Error(result?.error || `请求失败（${response.status}）`), { status:response.status, code:result?.code });
    return result;
  };
}
VIEWS.companion = async (v, sub) => {
  if (hidden("companion")) return paint(v, top("星野电话与自拍") + '<div class="card empty">只有主人可以打开电话和私人相册。</div>');
  const controller = new AbortController(), { signal } = controller;
  v._releaseCompanion = () => controller.abort();
  const [{ mountCompanion }, { createCallAudio }] = await Promise.all([
    import("./companion.js?v=2026.12.29"), import("./call-audio.js?v=2026.12.29"),
  ]);
  if (!v.isConnected || signal.aborted) return;
  const request = companionRequest(signal);
  const initialPhoto = /^album\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(sub)?.[1];
  const initialTab = initialPhoto ? "album" : ["selfie", "album"].includes(sub) ? sub : "call";
  document.title = "星野电话与自拍 · 星野控制台";
  await mountCompanion(v, { signal, initialTab, initialPhoto, request, confirm:confirmDialog, toast, canAdjustVoice: !hidden("companion"),
    avatarUrl:"/api/companion/avatar", makeCall:handlers => createCallAudio({ ...handlers, request, signal }) });
};
VIEWS.sky = async (v, sub) => {
  if (hidden("sky")) return paint(v, top("记忆星空") + '<div class="card empty">只有主人可以打开记忆星空。</div>');
  const { mountMemorySky } = await import("./memory-sky.js?v=2026.12.29");
  if (v.isConnected) await mountMemorySky(v,{
    request:rawReq, toast, confirmDialog, sub,
    draft:memoryTrail.page("sky",history.state?.i),
    searchLibrary:filters=>{
      if (!v.isConnected || hidden("sky") || current!=="sky") return;
      history.pushState({},"","#/memory#search");
      v3stamp();
      Object.assign(memoryTrail.page("lookup",history.state.i),filters,{fromSky:true,runOnce:true});
      void route();
    }
  });
};
VIEWS.nook = async (v, sub="") => {
  if (hidden("nook")) return paint(v, top("星野の小窝") + '<div class="card empty">只有主人可以打开小窝。</div>');
  if (sub==="promises") {
    const draftText=appointmentDraft;
    appointmentDraft="";
    document.title="约定簿 · 星野控制台";
    return openDesk(v,import("./promise-book.js?v=2026.12.29"),"./promise-book.css?v=2026.12.29",{draftText});
  }
  if (sub==="letters" || sub.startsWith("letters/")) {
    const { mountWeeklyLetter } = await import("./weekly-letter.js?v=2026.12.29");
    if (v.isConnected) await mountWeeklyLetter(v, { request:rawReq, confirm:confirmDialog, toast, sub });
    return;
  }
  const { mountNook } = await import("./nook.js?v=2026.12.29");
  if (v.isConnected) await mountNook(v, { request: rawReq, sheet, toast, isDark, sub, watchPromiseSummary });
};

VIEWS.overview = async v => {
  const linkHtml = `<div class="card link"><div class="link-h"><div class="avatar">${ic("shield")}</div><div class="grow"><b>线路状态</b><div class="faint" style="font-size:13px"><span class="spin-dot"></span> 正在看看线路的情况…</div></div></div></div>`;
  let serverHtml = `<div class="card server-status"><div class="link-h"><div class="grow"><b>服务器</b><div class="faint fs"><span class="spin-dot"></span> 正在读取服务商状态…</div></div></div></div>`;
  let sub2apiHtml = `<div class="card server-status sub2api-status"><div class="link-h"><div class="avatar">${ic("bolt")}</div><div class="grow"><b>sub2api</b><div class="faint fs"><span class="spin-dot"></span> 正在读取 sub2api 状态…</div></div></div></div>`;
  const hostHtml = `<div class="card faint">正在读取本机资源…</div>`;
  const beijingHtml = `<div class="card faint">正在读取探测端主机资源…</div>`;
  const helpers = { esc, bytes, dur, fmtTime, pill, ic };
  let hostRequest = 0;
  let lastOverviewHost = null;
  const lastHostMetrics = new Map();
  const fromOverviewHost = hs => {
    if (!hs || typeof hs !== "object") return null;
    const memTotal = hs.mem?.total, memAvail = hs.mem?.available;
    const swapTotal = hs.mem?.swapTotal, swapFree = hs.mem?.swapFree;
    const diskTotal = hs.disk?.total, diskFree = hs.disk?.free;
    return {
      status: "ok",
      metrics: {
        cpuPercent: Number.isFinite(hs.cpu) ? hs.cpu : null,
        load: Array.isArray(hs.load) ? hs.load : null,
        memory: Number.isFinite(memTotal) ? { total: memTotal, available: Number.isFinite(memAvail) ? memAvail : null } : null,
        swap: Number.isFinite(swapTotal) ? { total: swapTotal, available: Number.isFinite(swapFree) ? swapFree : null } : null,
        disk: Number.isFinite(diskTotal) ? { total: diskTotal, available: Number.isFinite(diskFree) ? diskFree : null } : null,
        tmp: null,
        uptimeSec: Number.isFinite(hs.uptime) ? hs.uptime : null,
        sampledAt: null,
      },
    };
  };
  const paintHost = (id, title, report) => {
    if (report?.status === "unconfigured") lastHostMetrics.delete(id);
    else if (report?.metrics) lastHostMetrics.set(id, report.metrics);
    else if (lastHostMetrics.has(id)) report = { status: "stale", metrics: lastHostMetrics.get(id) };
    const el = $("#" + id, v);
    if (el) rd.compactHost(el,title,report,renderHostHealth(title,report || {status:"error"},helpers),helpers);
    const stamp=v.querySelector("[data-rd-stamp]");
    const last = Math.max(0,...[...lastHostMetrics.values()].map(m=>Number(m?.sampledAt)||0));
    if(stamp)stamp.textContent=last?"最近采样 "+fmtTime(last):"";
  };
  const loadHost = async () => {
    const request = ++hostRequest;
    let hosts;
    try {
      hosts = await api.hostHealth();
    } catch (error) {
      if (notReady(error)) {
        await initialOverview;
        hosts = { losAngeles: fromOverviewHost(lastOverviewHost), beijing: { status: "unconfigured" } };
      }
    }
    if (request !== hostRequest || !v.isConnected || current !== "overview") return;
    paintHost("hostla", "本机", hosts?.losAngeles);
    paintHost("hostbj", "探测端主机", hosts?.beijing);
    loadTrends.observeHost?.(hosts?.losAngeles, hosts?.beijing);
  };
  let linkReport, historyReport, historyAvailable, checkingHistory=false, nextHistory=0;
  const paintLink = () => {
    const el = $("#linkst", v);
    if (v.isConnected && el && current === "overview") {
      el.innerHTML = linkCard(linkReport, historyAvailable === true);
      latency(v.querySelector("[data-rd-latency]"), linkReport, historyReport, esc, fmtTime);
    }
  };
  const loadLink = async () => {
    try { linkReport = await api.link(); }
    catch (x) { linkReport = { error: notReady(x) ? "后台还没开放这个接口" : scrub(x.message), __fail: true }; }
    if (!v.isConnected || current !== "overview") return;
    paintLink();
    // Older servers also publish directions. Check for a usable history response once per visit.
    if (!linkReport?.reachability?.directions || historyAvailable === false || Date.now()<nextHistory || checkingHistory) return;
    checkingHistory = true;
    try {
      const history = await api.linkHistory();
      if (history?.storageStatus !== "unconfigured" &&
          Array.isArray(history?.directions?.beijingToLosAngeles) && Array.isArray(history.directions.losAngelesToBeijing)) {
        historyAvailable = true; nextHistory=Date.now()+5*60e3; historyReport=history;
        paintLink();
      }
    } catch (error) {
      if (notReady(error)) historyAvailable = false;
      nextHistory=Date.now()+60000; historyReport=null; paintLink();
    } finally { checkingHistory = false; }
  };
  let serverStatusRequest = 0;
  const paintServer = (request, html) => {
    if (request !== serverStatusRequest || !v.isConnected || current !== "overview") return;
    serverHtml = html;
    const el = v.querySelector("#servst");
    if (el) el.innerHTML = serverHtml;
  };
  const serverStatusRefresh = `<div class="ss-actions"><button type="button" class="btn ss-refresh" data-ss-refresh>刷新</button></div>`;
  const loadServer = async () => {
    const request = ++serverStatusRequest;
    try {
      paintServer(request, renderServerStatusCard(await api.serverStatus(), { esc }) + serverStatusRefresh);
    } catch (x) {
      paintServer(request, renderServerStatusCard({ configured: true, stale: false, sampledAt: null, error: { code: "unknown", message: notReady(x) ? "后台还没开放这个接口" : (x.message || "读取失败") }, service: null, traffic: null, disk: null, rawReadings: null }, { esc }) + serverStatusRefresh);
    }
  };
  let sub2apiRequest = 0;
  const loadSub2api = async () => {
    const request = ++sub2apiRequest;
    let html;
    try { html = renderSub2apiStatusCard(await api.sub2apiStatus(), helpers); }
    catch (x) { html = renderSub2apiStatusCard({ __fail: true, error: notReady(x) ? "后台还没开放这个接口" : scrub(x.message || "读取失败") }, helpers); }
    if (request !== sub2apiRequest || !v.isConnected || current !== "overview") return;
    sub2apiHtml = html;
    const el = v.querySelector("#sub2st");
    if (el) el.innerHTML = sub2apiHtml;
  };
  v.addEventListener("click", e => {
    if (e.target.closest("[data-ss-refresh]")) { e.preventDefault(); loadServer(); loadHost(); loadTrends(); }
    if (e.target.closest("[data-link-history]")) {
      sheet(`<h2>双向线路历史 · 24 小时</h2><div data-history-content class="faint">正在读取采样…</div>`, async el => {
        const content = el.querySelector("[data-history-content]");
        try { content.innerHTML = renderLinkHistory(await api.linkHistory(), helpers); }
        catch (error) {
          if (notReady(error)) {
            historyAvailable = false;
            paintLink();
            content.textContent = "当前后台未提供线路历史记录。";
          } else { content.textContent = "历史记录读取失败，请稍后重试。"; }
        }
      }, "link-history");
    }
  });
  const gwCard = (title, val, unit, percent, sub) => `<div class="card"><h3>${title}</h3><div class="big">${val}<small>${unit}</small></div>${percent != null ? `<div class="bar ${barCls(percent)}"><i style="width:${Number(percent).toFixed(1)}%"></i></div>` : ""}<div class="faint" style="font-size:12.5px;margin-top:8px">${sub}</div></div>`;
  const gatewayCards = (o, ch, loading = false) => {
    const qq = ch?.channelAccounts?.qqbot?.[0] ?? ch?.channels?.qqbot ?? o?.health?.channels?.qqbot ?? null;
    const qqState = String(pick(qq, "status", "state") || "");
    const [qt, qc] = !qq?.lastError && !qq?.error && (qq?.connected === false || /^disconnected$/i.test(qqState))
      ? ["离线", "warn"] : stateOf(qq);
    const ok = typeof o?.health?.ok === "boolean" ? o.health.ok : null;
    const ver = pick(o?.server, "version") || pick(o?.status, "runtimeVersion") || pick(o?.info, "version") || "";
    const cpu = o?.gw?.cpu != null && !Number.isNaN(+o.gw.cpu) ? +o.gw.cpu : null;
    const mem = (() => { const t = bytes(o?.gw?.rssBytes); const p = String(t).split(" "); return { v: p[0] || "—", u: p.slice(1).join(" ") || "" }; })();
    const up = (() => { const t = dur(o?.gw?.uptimeSec); const p = String(t).split(" "); return { v: p[0] || "—", u: p.slice(1).join(" ") || "" }; })();
    return {
      overviewHero: rd.gatewayHero({ok,qq:qc==="ok"?true:qc==="bad"||qc==="warn"?false:null,qqText:qt,uptime:dur(o?.gw?.uptimeSec),loading}),
      overviewGateway: `<div class="grid g4">
        ${gwCard("状态", loading ? "…" : (ok === null ? "未知" : ok ? "运行中" : "异常"), "", null, ver ? `版本 ${esc(ver)}` : "网关进程")}
        ${gwCard("内存", mem.v, mem.u, null, `进程 RSS${o?.gw?.pid != null ? " · PID " + esc(o.gw.pid) : ""}`)}
        ${gwCard("CPU", cpu != null ? cpu.toFixed(0) : "—", "%", cpu, "网关进程占用")}
        ${gwCard("已运行", up.v, up.u, null, "自上次启动以来")}
      </div>`,
      overviewQQ: `<div class="card"><div style="display:flex;align-items:center;gap:12px"><div class="avatar">Q</div><div class="grow" style="flex:1"><b>QQ 机器人</b><div class="faint" style="font-size:13px">${qq?.lastError ? esc(qq.lastError) : qc === "ok" ? "通道已连接" + (qq?.lastConnectedAt ? " · " + ago(qq.lastConnectedAt) + "连上" : "") : qq ? "目前未确认连接" : "连接状态未知"}</div></div>${pill(qt, qc, qc === "ok")}</div></div>`,
    };
  };
  // 今日星野心情：并行读记仇本与互动统计，不阻塞主机/网关卡片。
  const initial = gatewayCards(null, null, true);
  const home = paint(v,rd.overview({
    hero:initial.overviewHero,gateway:initial.overviewGateway,qq:initial.overviewQQ,
    la:hostHtml,bj:beijingHtml,links:linkHtml,server:serverHtml,sub2:sub2apiHtml,
  }));
  rd.paintArt(home);
  const sunroom=home.querySelector(".xy-sunroom");
  sunroom?.insertAdjacentHTML("afterend",`<nav class="hs-desk-nav" aria-label="常用工具">
    <a href="#/reply-performance">${ic("pulse")}<span>回复性能</span></a>
    <a href="#/settings-health">${ic("gear")}<span><i class="sx-wide">设置</i>生效检查</span></a>
    ${CAN_COMPANION?`<a href="#/changes">${ic("clock")}<span>改动记录</span></a>`:""}
    ${hidden("nook")?"":`<a href="#/nook/promises">${ic("book")}<span>约定簿</span><b data-ten-alert hidden></b></a>`}
  </nav>`);

  const loadTrends = mountServiceTrends(home, { request: rawReq });
  loadTrends();
  startToday(v);
  agendaStatus(v);
  viewInterval(v, loadTrends, 5 * 60e3);
  let recentBusy=false, pendingBusy=false;
  async function refreshRecent(){
    if(recentBusy||!home.isConnected)return;
    recentBusy=true;
    const el=home.querySelector("[data-rd-recent]");
    try{
      const data=await api.sessions();
      if(home.isConnected)rd.recent(el,data,sessName,fmtTime,qqFace);
    }catch{el.textContent="会话暂时无法读取";}
    finally{recentBusy=false;}
  }
  async function refreshPending(){
    if(pendingBusy||!home.isConnected)return;
    pendingBusy=true;
    const el=home.querySelector("[data-rd-pending]");
    try{const data=await api.approvals();if(home.isConnected)rd.pending(el,data,until);}
    catch{el.hidden=false;el.innerHTML='<a href="#/access#approvals" class="rd-pending">审批状态暂时无法读取，前往权限页查看 ›</a>';}
    finally{pendingBusy=false;}
  }
  refreshPending(); refreshRecent();
  viewInterval(v,refreshPending,30000); viewInterval(v,refreshRecent,60000);
  let gatewayLoading = false;
  const load = async () => {
    if (gatewayLoading) return;
    gatewayLoading = true;
    try {
      const [o, ch] = await Promise.all([api.overview().catch(() => null), api.channels().catch(() => null)]);
      if (current !== "overview" || !v.isConnected) return;
      lastOverviewHost = o?.host || null;
      for (const [id, html] of Object.entries(gatewayCards(o, ch))) {
        const el = $("#" + id, v);
        if (el) el.innerHTML = html;
      }
      rd.paintArt();
    } finally {
      gatewayLoading = false;
    }
  };
  loadLink(); viewInterval(v, loadLink, 30000);
  loadServer();
  loadSub2api(); viewInterval(v, () => loadSub2api().catch(() => {}), 30000);
  const initialOverview = load().catch(() => {});
  loadHost();
  mountMoodCard(v,".rd-mood .hero-mood","[data-mood-stats]");
  viewInterval(v, () => load().catch(() => {}), 10000);
  viewInterval(v, loadHost, 15000);
};


// 会话
let sessCache = null;
// Only draft text survives same-tab reloads. Never persist attachment objects, credentials or a QQ delivery mode.
const cxDrafts = new Map();
function cxComposer(key, v, root, ta, form) {
  const draft = cxDrafts.get(key) || {
    text: readDraft(key), revision: 0, sending: false,
    tray: attachTray({ scope: "chat", ensureSession: async () => key }),
  };
  cxDrafts.set(key, draft);
  const tray = draft.tray, button = $("#sendb", root);
  const fit = () => {
    ta.style.height = "auto";
    ta.style.height = ta.value ? Math.min(160, ta.scrollHeight) + "px" : "";
  };
  const sync = () => {
    button.disabled = !draft.ready || draft.sending || tray.busy();
    button.title = draft.sending ? "正在发送" : tray.busy() ? "附件还在上传" : "";
    if (ta.value !== draft.text) { ta.value = draft.text; fit(); }
  };
  ta.value = draft.text;
  if (ta.value) fit();
  let storageWarned=false;
  ta.addEventListener("input", () => {
    draft.text=ta.value; draft.revision++; fit();
    scheduleDraft(key,draft,()=>{if(!storageWarned && ta.isConnected){storageWarned=true;toast("当前浏览器无法保存草稿，刷新后文字会丢失");}});
  });
  draft.ready = false;
  draft.sync = tray.onChange = sync;
  tray.mount($("#tray", root)); tray.bind(form, ta); loadLimits();
  v._releaseComposer = () => {
    if (draft.sync !== sync) return;
    draft.sync = tray.onChange = null;
    tray.unmount();
    if (!draft.sending && !tray.busy() && !draft.text && !tray.count() && cxDrafts.get(key) === draft) cxDrafts.delete(key);
  };
  return draft;
}
// Only the authenticated console can redeem a server-issued avatar reference.
// Keep fallback content in the same box to prevent reflow on slow or unavailable images.
function qqFace(ref, name, profileId, context) {
  if (typeof ref !== "string" || !/^[\w-]{24}$/.test(ref)) return "";
  const title = String(name || "QQ 用户"), ch = [...title.trim()][0] || "人";
  const inner = `<span aria-hidden="true">${esc(ch)}</span>${faceRetries.get(ref)?.waiting?waitingFace(ref):faceImg(ref)}`;
  if (context === "chat" && isOpenId(profileId))
    return `<button type="button" class="qq-face qq-face-chat" data-prof="${esc(profileId)}" aria-label="查看${esc(title)}的档案">${inner}</button>`;
  return `<span class="qq-face qq-face-${context}" aria-hidden="true">${inner}</span>`;
}
// One retry timer per unavailable avatar, not per message. The server caches failed reads for 45s.
const faceRetries = new Map();
const faceImg = ref => `<img loading="lazy" decoding="async" alt="" referrerpolicy="no-referrer" src="/api/qq/avatar?ref=${ref}">`;
const waitingFace = ref => `<span hidden data-qq-wait="${ref}"></span>`;
function avatarRefOf(node) {
  if (!(node instanceof HTMLImageElement) || !node.parentElement?.classList.contains("qq-face")) return null;
  return /^\/api\/qq\/avatar\?ref=([\w-]{24})$/.exec(node.getAttribute("src")||"")?.[1] || null;
}
function discardFaceRetry(ref) {
  const entry = faceRetries.get(ref);
  if (entry) clearTimeout(entry.timer);
  faceRetries.delete(ref);
}
function retryVisibleFaces(ref) {
  const job = faceRetries.get(ref); if(!job)return;
  clearTimeout(job.timer);
  if (document.hidden || suspendedUi) { job.due=true; return; }
  const targets = document.querySelectorAll(`.qq-face > [data-qq-wait="${ref}"]`);
  if (!targets.length) return discardFaceRetry(ref);
  job.due=false;
  job.attempt++;
  job.waiting=false;
  for (const placeholder of targets) placeholder.outerHTML=faceImg(ref);
}
function resumeFaceRetries() {
  if (!document.hidden && !suspendedUi) for(const [ref,j] of faceRetries)if(j.due)retryVisibleFaces(ref);
}
document.addEventListener("visibilitychange",resumeFaceRetries);
document.addEventListener("load",e=>{
  const ref=avatarRefOf(e.target);
  if(!ref||!faceRetries.has(ref))return;
  discardFaceRetry(ref);
  for(const node of document.querySelectorAll(`.qq-face > [data-qq-wait="${ref}"]`))node.outerHTML=faceImg(ref);
},true);
document.addEventListener("error", e => {
  const node=e.target, ref=avatarRefOf(node);
  if(!ref || !node.isConnected)return;
  node.outerHTML=waitingFace(ref);
  let job = faceRetries.get(ref);
  if (!job) {
    if (faceRetries.size>=192)discardFaceRetry(faceRetries.keys().next().value);
    job={attempt:0, waiting:false, due:false};
    faceRetries.set(ref,job);
  }
  if(job.waiting)return;
  job.waiting=true;
  if(job.attempt<2)job.timer=setTimeout(()=>retryVisibleFaces(ref),job.attempt===0?48000:96000);
  else job.timer=setTimeout(()=>discardFaceRetry(ref),300000);
}, true);

function sessionActivity(x) {
  return `${fmtTime(x.updatedAt)}<br>${x.hasActiveRun ? pill("思考中", "ac", 1) : x.unread ? pill(x.unread === true ? "未读" : x.unread, "ac") : ""}`;
}
function refreshSessionActivity(root, sessions) {
  const byKey = new Map(sessions.map(x=>[x.key,x]));
  for(const el of root.querySelectorAll(".cxrow[data-skey]")){
    const x=byKey.get(el.dataset.skey),area=el.querySelector(".r");
    if(!x||!area)continue;
    const html=sessionActivity(x);
    if(area.innerHTML!==html)area.innerHTML=html;
  }
}

// Resolve the rendered rows against their gateway identities. Identical media controls must
// stay connected, even while the cursor at the start of the history window advances.
function paintChatRows(root,html,previous,next,historyKey,ctx) {
  const stage=document.createElement("template");
  stage.innerHTML=html;
  const content=stage.content;
  wrapCode(content);
  const row=(node,items)=>items[Number(node.dataset.mi)];
  for(const group of content.querySelectorAll(".mg")){
    if(group.classList.contains("bot")){
      const img=document.createElement("img");
      img.className="rd-chat-face";img.alt="";img.src=rd.chatPortrait();
      group.prepend(img);
    } else {
      const first=group.querySelector(".msg[data-mi]");
      const m=first&&row(first,next);
      if(m?.role==="user" && m.qqAvatarRef){
        const maker=document.createElement("template");
        maker.innerHTML=qqFace(m.qqAvatarRef,m.owner?"管理员":senderLabel(m),senderId(m),"chat");
        group.prepend(maker.content);
      }
    }
  }
  const id=(node,items)=>{
    if(node.tagName==="SECTION" && node.classList.contains("mg")){
      const first=node.querySelector(".msg[data-mi]");
      const m=first&&row(first,items);
      if(m)return "group:"+historyKey(m);
    }
    if(node.classList.contains("msg") && node.hasAttribute("data-mi")){
      const m=row(node,items);if(m)return "message:"+historyKey(m);
    }
    if(node.classList.contains("qq-face"))return "qq-face:"+node.dataset.prof;
    if(node.classList.contains("rd-chat-face"))return "bot-avatar";
    if(node.classList.contains("speaker"))return "speaker";
    return "";
  };
  function reconcile(parent,fresh){
    const old=new Map(), keep=new Set();
    for(const el of parent.children){
      const key=id(el,previous);if(key)old.set(key,el);
    }
    const plan=Array.from(fresh.children,el=>{
      const key=id(el,next),prior=key&&old.get(key);
      if(!prior||keep.has(prior)||prior.tagName!==el.tagName)return el;
      if(el.classList.contains("mg") && el.className===prior.className){
        reconcile(prior,el);
      } else {
        if(el.classList.contains("msg")){
          if(prior.dataset.mi!==el.dataset.mi)prior.dataset.mi=el.dataset.mi;
          // Joining or leaving the adjacent bubble changes only its corners and timestamp.
          if(prior.querySelector("audio,video") && prior.className!==el.className){
            prior.className=el.className;
            const was=prior.querySelector(":scope > .meta"),now=el.querySelector(":scope > .meta");
            if(was&&!now)was.remove();
            if(now&&!was)prior.insertBefore(now.cloneNode(true),prior.querySelector(":scope > .cx-mact"));
          }
        }
        if(!prior.isEqualNode(el))return el;
      }
      keep.add(prior);return prior;
    });
    for(const node of [...parent.childNodes])if(!keep.has(node))node.remove();
    let cursor=parent.firstChild;
    for(const node of plan){
      if(node===cursor){cursor=cursor.nextSibling;continue}
      if(node.parentNode===parent && typeof parent.moveBefore==="function")parent.moveBefore(node,cursor);
      else parent.insertBefore(node,cursor);
    }
  }
  reconcile(root,content);
  root._visibleTools=ctx.visibleTools;
}

async function cxSessionList(signal) {
  const first = await api.sessions(0,undefined,signal);
  const rows = first.sessions || [], total = first.totalCount;
  if (Number.isFinite(total) ? rows.length >= total : rows.length < 200) return first;
  const byKey = new Map(rows.map(x => [x.key, x]));
  let offset = rows.length, partial = false;
  while (offset && (!Number.isFinite(total) || offset < total)) {
    let page;
    if(signal?.aborted)throw new DOMException("已取消","AbortError");
    try { page = (await api.sessions(offset,undefined,signal)).sessions || []; }
    catch (e) { if (e.status === 401 || signal?.aborted) throw e; partial = true; break; }
    if (!page.length) break;
    const oldSize = byKey.size;
    for (const row of page) if (!byKey.has(row.key)) byKey.set(row.key, row);
    if (byKey.size === oldSize) { partial = true; break; }
    offset += page.length;
    if (!Number.isFinite(total) && page.length < 200) break;
  }
  return { ...first, sessions: [...byKey.values()], partial: partial || byKey.size < total };
}
VIEWS.sessions = async (v, key) => {
  const s = await cxSessionList();
  if (!v.isConnected) return;
  sessCache = s;
  const list = (s.sessions || []).filter(x => !x.archived).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.updatedAt || 0) - (a.updatedAt || 0));
  const wide = matchMedia("(min-width:880px)").matches;
  await loadAliases();
  const name = sessName;
  await loadGroups();
  if (!v.isConnected) return;
  const lastK = !key && sessionStorage.getItem("cx-last");
  const rowHtml = x => `<a class="row cxrow ${x.key === lastK ? "cx-hl" : ""}" data-skey="${esc(x.key)}" href="#/sessions/${encodeURIComponent(x.key)}" ${x.key === key ? 'style="background:var(--accent-soft)"' : ""}>
      <div class="avatar">${qqFace(x.qqAvatarRef,name(x),null,"list") || esc([...name(x)][0] || "猫")}</div>
      <div class="grow"><div class="t"><span class="nm">${x.pinned ? `<span class="pin-ic">${ic("pin")}</span>`  : ""}${esc(sessName(x))}</span></div><div class="rid" title="${esc(rawId(x))}">${esc([x.channel==="qqbot"?"QQ":x.channel,x.chatType==="group"?"群聊":x.chatType==="direct"?"私聊":x.chatType].filter(Boolean).join(" · "))}</div><div class="d xy-list-model" title="${esc(cxProviderModel(x.modelProvider,x.model)||"")}">${esc(x.model||"")}</div></div>
      <div class="r">${sessionActivity(x)}</div><button type="button" class="iconbtn cx-rowm" data-rowmenu="${esc(x.key)}" aria-label="会话操作：${esc(sessName(x))}">${ic("more")}</button></a>`;
  const col = collapsed(), byG = new Map([[null, []], ...GROUPS.map(g => [g.id, []])]);
  for (const x of list) { const g = groupOf(x); (byG.has(g) ? byG.get(g) : byG.get(null)).push(x); }
  const secs = [...GROUPS.map(g => ({ g, items: byG.get(g.id) })), { g: null, items: byG.get(null) }].filter(o => o.g || o.items.length);
  const listHtml = list.length || GROUPS.length ? `<div class="sesslist grouped">
    <div class="rd-find"><label>${ic("search")}<input type="search" data-find-session placeholder="搜索会话、分组或模型" aria-label="筛选会话" autocomplete="off"></label><button type="button" data-act="search" data-find-mode="messages" aria-label="搜索历史消息" title="搜索历史消息">${ic("chat")}</button></div>
    <a class="hs-desk-session" href="#/reply-performance">${ic("pulse")}<span>回复性能</span><small>群聊用时与瓶颈</small>${ic("chev")}</a>
    <div class="rd-empty" data-find-empty hidden>没有匹配的会话</div>${secs.map(({ g, items }) => `<details class="grp" data-gid="${esc(g?.id || "")}" ${col.has(g?.id || "_") ? "" : "open"}><summary><span class="gname">${esc(g ? g.name : GROUPS.length ? "未分组" : "全部会话")}</span><span class="gcount">${items.length}</span>${g ? `<button type="button" class="gmenu iconbtn" data-gmenu="${esc(g.id)}" aria-label="分组操作">${ic("more")}</button>` : ""}</summary><div class="list">${items.length ? items.map(rowHtml).join("") : `<div class="gempty faint">还没有会话，去会话设置里把它移进来吧</div>`}</div></details>`).join("")}<button type="button" class="newgroup" data-newgroup>${ic("plus")} 新建分组</button></div>` : `<div class="card empty"><span class="empty-ic">${ic("paw")}</span>还没有会话呢</div>`;
  if (!key) {
    const lr = paint(v, top("会话", s.partial ? `已加载 ${list.length} 个，部分会话未加载` : `共 ${list.length} 个`, `<button class="iconbtn" data-act="newsess" aria-label="新建会话">${ic("plus")}</button>`) + (wide ? `<div class="split">${listHtml}<div class="card empty" style="align-self:start"><span class="empty-ic">${ic("chat")}</span>选一个会话，看看大家在聊什么</div></div>` : listHtml));
    cxListWire(lr, list, s);
    if (lastK) { const y = +sessionStorage.getItem("cx-listy") || 0; requestAnimationFrame(() => { scrollTo(0, y); const r = lr.querySelector(".cx-hl"); if (r && (r.getBoundingClientRect().top < 0 || r.getBoundingClientRect().bottom > innerHeight)) r.scrollIntoView({ block: "center" }); }); setTimeout(() => lr.querySelector(".cx-hl")?.classList.add("cx-fade"), 2400); sessionStorage.removeItem("cx-last"); }
    return;
  }
  const sess = list.find(x => x.key === key) || (s.sessions || []).find(x => x.key === key) || { key };
  const quickGroup=CAN_COMPANION && list.concat(s.sessions||[]).some(row=>row===sess)?deskSix.canEditGroup(sess):"";
  const root = paint(v, `<div class="split rd-chat-grid"><div class="chatpane">
    <div class="chat">
      <div class="chathead"><a class="iconbtn" href="${esc(cxFrom())}" data-cxback aria-label="返回">${ic("back")}</a>
        <div class="grow"><div class="cx-bc">会话${GROUPS.find(g => g.id === groupOf(sess)) ? " › " + esc(GROUPS.find(g => g.id === groupOf(sess)).name) : ""}</div><div class="t"><span class="nm">${esc(sessName(sess))}</span></div><div class="sub" title="${esc(rawId(sess))}">${esc([sess.chatType === "group" ? "群聊" : sess.chatType === "direct" ? "私聊" : "", cxProviderModel(sess.modelProvider, sess.model), sess.thinkingLevel && "思考 " + sess.thinkingLevel].filter(Boolean).join(" · "))}</div></div>
        ${quickGroup?`<button type="button" class="sx-chat-scene" data-x="sx-scene" aria-label="本群设置" title="本群设置" aria-haspopup="dialog">${ic("group")}<span>本群设置</span></button>`:""}
        <button type="button" class="iconbtn" data-x="tune" aria-label="模型和思考" title="模型和思考">${ic("tune")}</button>
        <button type="button" class="iconbtn" data-x="menu" aria-label="会话菜单" aria-haspopup="dialog">${ic("more")}</button></div>
      <div class="msgs" id="msgs"><div class="skel"></div></div>
      <form class="composer" id="comp" autocomplete="off">
        <div class="att-tray" id="tray" hidden></div><div class="att-drop" aria-hidden="true">松手就能添加附件</div>
        <textarea rows="1" title="仅文字草稿留在当前标签页，刷新后默认只发到控制台，退出登录后清空。" placeholder="以管理员的身份说点什么…" aria-label="消息"></textarea>
        <div class="qqwarn" hidden>${ic("warn")} 现在发出的内容会<b>以星野的身份</b>直接发到 ${qqDest(sess)}</div>
        <div class="ctl"><button type="button" class="iconbtn optb" id="optb" aria-label="添加 / 发送方式" aria-haspopup="dialog">${ic("plus")}</button><div class="tgs" hidden><input type="checkbox" id="deliver" tabindex="-1" aria-hidden="true"><span class="tg-bot" hidden></span><input type="checkbox" id="asbot" tabindex="-1" aria-hidden="true"></div>
          ${attBtns()}<button type="button" class="iconbtn cx-abort" id="abort" aria-label="中止" title="中止" ${sess.hasActiveRun ? "" : "hidden"}>${ic("stop")}</button>
          <button class="iconbtn primary cx-send" id="sendb" aria-label="发送">${ic("send")}</button></div>
        <button type="button" class="cx-dest" id="cxdest" aria-live="polite" aria-haspopup="dialog" title="添加附件或选择发送方式">只发在控制台</button>
      </form>
    </div></div></div>`);
  const grid=root.querySelector(".rd-chat-grid");
  const ensureSidebar=()=>{
    if(!grid.isConnected||!chatDesktop.matches||grid.children.length>1)return;
    grid.insertAdjacentHTML("afterbegin",listHtml);
    const sidebar=grid.querySelector(".sesslist");
    if(sidebar)cxListWire(sidebar,list,s);
  };
  grid._mountSidebar=ensureSidebar;
  ensureSidebar();
  const msgs = $("#msgs", root), ta = $("textarea", root), form = $("#comp", root), abortB = $("#abort", root);
  const asbot = $("#asbot", root), deliverC = $("#deliver", root);
  const optb = $("#optb", root); let qqOk = false;
  const destTxt = () => { const d = $("#cxdest", root); if (!d) return; d.className = "cx-dest" + (asbot.checked ? " bad" : deliverC.checked ? " ok" : ""); ta.placeholder=asbot.checked?"以星野的身份直接发到 QQ…":deliverC.checked?"发给星野，并同步到 QQ…":"给星野留言，只留在控制台…"; d.textContent = asbot.checked ? "⚠ 会以星野身份直发 QQ（发送前还会再确认）" : deliverC.checked ? "控制台 + 同时发到 QQ" : "只发在控制台"; };
  $("#cxdest",root).onclick = optb.onclick = () => composerSheet({ form, asbot, deliverC, qqOk, onChange: destTxt });
  if (!v.isConnected) return;
  // Enter must never fall through to a native form navigation during the initial history load.
  form.onsubmit = e => e.preventDefault();
  const draft = cxComposer(key, v, root, ta, form), tray = draft.tray;
  api.features().then(f => { CXF = f || {}; if (f?.qqSend === true) { qqOk = true; $(".tg-bot", root).hidden = false; } }).catch(() => {});
  asbot.onchange = () => { const on = asbot.checked; form.classList.toggle("botmode", on); $(".qqwarn", root).hidden = !on; deliverC.disabled = on; if (on) deliverC.checked = false; ta.placeholder = on ? "以星野的身份说…" : "以管理员的身份说点什么…"; $("#sendb", root).setAttribute("aria-label", on ? "发到 QQ" : "发送"); destTxt(); };
  deliverC.onchange = destTxt; destTxt();
  msgs.addEventListener("click", e => { const im = e.target.closest("[data-full]"); if (im) lightbox(im.dataset.full, im.getAttribute("aria-label")); });
  let lastMs = [], lastSig = "", historyPage, historyRequest = 0, historyBusy = false;
  const openK = new Set(), revealK = new Set(), isGroup = sess.chatType === "group" || qqTarget(key)?.kind === "group";
  const historyKey = m => m.id != null ? "id:" + m.id : "pos:" + m.index + ":" + m.ts + ":" + m.role;
  const appendPage = (first, second) => {
    const seen = new Set(second.messages.map(historyKey));
    return { ...second, messages: [...first.messages.filter(m => !seen.has(historyKey(m))), ...second.messages],
      hasMore: first.hasMore, nextBefore: first.nextBefore, nextAfter: second.nextAfter };
  };
  // Refresh only the overlapping tail. Never silently join disconnected ranges.
  const mergeTail = (prev, latest, follow) => {
    if (!prev?.messages.length || !latest.messages.length || !latest.hasMore ||
        (follow && prev.messages.length <= 80)) return latest;
    const start = prev.messages.findIndex(m => historyKey(m) === historyKey(latest.messages[0]));
    if (start < 0) {
      const last = prev.messages.at(-1);
      if (last.ts && latest.messages[0].ts && last.ts > latest.messages[0].ts) return latest;
      return { ...prev, nextAfter: last.id ?? last.index, gap: true };
    }
    if (!start) return latest;
    const merged = appendPage({ ...prev, messages: prev.messages.slice(0, start) }, latest);
    if (merged.messages.length > 1000) {
      merged.messages = merged.messages.slice(-1000);
      merged.hasMore = true;
      merged.nextBefore = merged.messages[0].id ?? merged.messages[0].index;
    }
    return merged;
  };
  msgs.addEventListener("toggle", e => { const k = e.target.dataset?.k; if (k) e.target.open ? openK.add(k) : openK.delete(k); }, true);
  msgs.addEventListener("click", async e => {
    const trace = e.target.closest("button[data-reply-trace]");
    if (trace) {
      const m = lastMs[trace.closest(".msg[data-mi]")?.dataset.mi];
      if (xyChat.traceable(m) && String(m.id) === trace.dataset.replyTrace) showReplyTrace({sheet,rawReq,key,m});
      return;
    }
    const token=e.target.closest("[data-show-tokens]");
    if(token){
      const step=token.closest("[data-usage-idx]");
      const index=step?.dataset.usageIdx??token.closest(".msg[data-mi]")?.dataset.mi;
      if(!/^\d+$/.test(index??""))return;
      const m=lastMs[Number(index)];
      if(m?.role==="assistant")sheet(xyChat.tokenBreakdown(m,!!step),(host,close)=>{host.querySelector("[data-done]").onclick=()=>close()});
      return;
    }
    const cp = e.target.closest("[data-copy]");
    if (cp) { const ok = await copyText(cp.closest(".codewrap")?.querySelector("code")?.textContent || ""); toast(ok ? "已复制" : "复制没成功，可以长按选中后再复制"); if (ok) { const sp = cp.querySelector("span"); sp.textContent = "已复制 ✓"; cp.classList.add("done"); setTimeout(() => { sp.textContent = "复制"; cp.classList.remove("done"); }, 1800); } return; }
    const pf = e.target.closest("[data-prof]");
    if(pf){
      const source=pf.closest(".msg[data-mi]")||pf.closest("section.mg")?.querySelector(".msg[data-mi]");
      const row=source?lastMs[Number(source.dataset.mi)]:null;
      const member=quickGroup&&memberOfChat(sess,row);
      return profileSheet(pf.dataset.prof, () => { lastSig = ""; loadHist(true); }, isGroup ? key : null, member);
    }
    const ob = e.target.closest("[data-older], [data-newer], [data-latest]");
    if (!ob || ob.disabled) return;
    ob.disabled = true;
    try {
      if (ob.hasAttribute("data-latest")) {
        if (await loadHist(false, { latest: true })) msgs.scrollTop = msgs.scrollHeight;
      } else if (ob.hasAttribute("data-newer")) await loadHist(true, { after: ob.dataset.newer });
      else await loadHist(true, { before: ob.dataset.older });
    } catch (x) { toast(x.message); } finally { ob.disabled = false; }
  });
  const paintHistory = (hst, keep, prepend) => {
    historyPage = hst;
    const ms = hst.messages;
    const sig = JSON.stringify([ms, hst.hasMore, hst.nextBefore, hst.nextAfter, hst.gap, hst.gatewayHasMore, hst.totalMessages, hst.windowCount, hst.sendLogFrom]);
    if (sig === lastSig) return;
    const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80;
    const y = msgs.scrollTop, height = msgs.scrollHeight;
    const ctx = { sendLogFrom: hst.sendLogFrom, openK, revealK, group: isGroup, model: sess.model };
    const more = hst.hasMore, next = hst.nextBefore;
    const head = (more && next != null ? `<button type="button" class="older" data-older="${esc(next)}">加载更早的消息</button>`
      : more || hst.gatewayHasMore ? `<div class="oldnote">🌙 网关只保留最近一个窗口的记录，更早的聊天在这里翻不到了</div>` : ms.length ? `<div class="oldnote">这就是最早的消息啦</div>` : "")
      + (ms.length ? `<div class="histnote faint">共 ${hst.totalMessages ?? ms.length} 条消息${hst.windowCount ? `，网关窗口内 ${hst.windowCount} 条` : ""}，已显示 ${ms.length} 条${hst.sendLogFrom ? ` · 发送日志从 ${esc(hst.sendLogFrom)} 起才有，更早的「已发到 QQ」是推断的` : ""}</div>` : "");
    const tail = hst.nextAfter != null || hst.gap ? `<div class="oldnote">${hst.gap ? "有较新的消息尚未加载" : "正在查看历史消息"}</div>
      ${hst.nextAfter != null ? `<button type="button" class="older" data-newer="${esc(hst.nextAfter)}">加载较新的消息</button>` : ""}
      <button type="button" class="older" data-latest>回到最新消息</button>` : "";
    const previousMs=lastMs;
    lastMs = ms.map((m, i) => ({ ...m, _i: i }));
    ctx.visibleTools=new Map();
    const rows = ms.length ? head + renderList(lastMs, ctx) + tail : `<div class="empty"><span class="empty-ic">${ic("sleep")}</span>这里还很安静</div>`;
    paintChatRows(msgs,rows,previousMs,lastMs,historyKey,ctx);
    lastSig = sig;
    if (prepend) msgs.scrollTop = y + msgs.scrollHeight - height;
    else if (!keep && (atBottom || !msgs.dataset.init)) msgs.scrollTop = msgs.scrollHeight;
    else msgs.scrollTop = y;
    msgs.dataset.init = 1;
  };
  const loadHist = async (keep = false, { before, after, around, latest = false } = {}) => {
    const request = ++historyRequest;
    historyBusy = true;
    try {
      if (keep && before == null && after == null && around == null && (historyPage?.nextAfter != null || historyPage?.gap)) {
        paintHistory(historyPage, true); return true;
      }
      const hst = await api.history(key, before != null || after != null ? 60 : 80, before, { around, after });
      if (request !== historyRequest || !msgs.isConnected) return false;
      const follow = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 80;
      let page = hst;
      if (before != null) page = appendPage(hst, historyPage);
      else if (after != null) page = appendPage(historyPage, hst);
      else if (around == null && !latest && !historyPage?.gap && historyPage?.nextAfter == null) page = mergeTail(historyPage, hst, follow);
      paintHistory(page, keep, before != null);
      return true;
    } catch (e) {
      if (request === historyRequest && msgs.isConnected) throw e;
      return false;
    } finally {
      if (request === historyRequest) historyBusy = false;
    }
  };
  // 内部通知「查看原文」：先二次确认；原文只在内存里，确认后才渲染进页面；收起 / 切走 / 离开页面就清掉
  msgs.addEventListener("click", async e => {
    const hd = e.target.closest("[data-unreveal]"); if (hd) { revealK.delete(hd.dataset.unreveal); lastSig = ""; loadHist(true); return; }
    const rv = e.target.closest("[data-reveal]"); if (!rv) return;
    const ok = await confirmDialog({ title: "这是一条内部通知", body: "这是系统内部使用的内容，里面可能带着路径、记录，甚至敏感信息。我会先把密码、密钥这类内容打码；看完记得收起，切走页面也会自动收起。", ok: "确认查看" });
    if (!ok) return; revealK.add(rv.dataset.reveal); lastSig = ""; loadHist(true);
  });
  ["copy", "cut", "dragstart"].forEach(t => msgs.addEventListener(t, e => { if (e.target.closest?.(".annbox")) e.preventDefault(); }, true));
  let polling = false, lastPollAt = Date.now();
  const poll = async (wake = false) => {
    if (polling || historyBusy || document.hidden || !msgs.isConnected) return;
    if (!wake && abortB.hidden && Date.now() - lastPollAt < 16000) return;
    polling = true; lastPollAt = Date.now();
    try {
      if (historyPage?.nextAfter == null && !historyPage?.gap && !await loadHist()) return;
      if (!msgs.isConnected || historyBusy || document.hidden) return;
      const request = historyRequest, ss = await api.sessions();
      const x = ss.sessions.find(y => y.key === key);
      if (request === historyRequest && msgs.isConnected) {
        if (x) abortB.hidden = !x.hasActiveRun;
        refreshSessionActivity(v, ss.sessions);
      }
    } catch {} finally { polling = false; }
  };
  msgs._historyVisibility = e => {
    if (e.type === "visibilitychange" && !document.hidden) { void poll(true); return; }
    if (!revealK.size) return;
    revealK.clear(); msgs.querySelectorAll(".annraw").forEach(n => n.remove()); lastSig = "";
    if (historyPage) paintHistory(historyPage, true);
  };
  // Use the exact ID, since preceding messages may have been collapsed or hidden.
  msgs._jumpToMessage = async mid => {
    try {
      if (!await loadHist(true, { around: mid })) return;
      const index = lastMs.findIndex(m => m.id != null && String(m.id) === String(mid));
      const hit = index >= 0 && msgs.querySelector(`[data-mi="${index}"]`);
      msgs.querySelectorAll(".flash").forEach(el => el.classList.remove("flash"));
      if (hit) { hit.scrollIntoView?.({ block: "center" }); hit.classList.add("flash"); }
      else toast(index >= 0 ? "这条消息已折叠或隐藏" : "当前历史窗口内没有找到这条消息");
    } catch (e) {
      if (!historyPage) await loadHist();
      toast(e.status === 404 ? "这条消息不在当前历史窗口内" : "没能定位到那条消息，请稍后再试");
    }
  };
  let jump = null; try { jump = JSON.parse(sessionStorage.getItem("hs-before") || "null"); } catch {} sessionStorage.removeItem("hs-before");
  const backToMember=deskSix.jumpBack(location.hash);
  if(backToMember && !jump)jump=backToMember;
  if (jump && jump.href === location.hash && jump.mid != null) await msgs._jumpToMessage(jump.mid);
  else await loadHist();
  viewInterval(v, () => poll(), 4000);
  if (!form.isConnected) return;
  const composing=guardComposition(ta,form);
  draft.ready = true; draft.sync();
  ta.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.shiftKey || composing(e) || !chatDesktop.matches) return;
    e.preventDefault();
    if (!draft.sending && !e.repeat) form.requestSubmit();
  });
  form.onsubmit = async e => {
    e.preventDefault();
    if (composing(e) || !draft.ready || draft.sending || !form.isConnected) return;
    const text = ta.value.trim(), direct = asbot.checked, deliver = deliverC.checked;
    if (!text && !tray.count()) return;
    if (direct && tray.count()) return toast("以星野身份发到 QQ 暂不支持附件，先移除附件");
    const blk = tray.blocker(); if (blk) return toast(blk);
    const ids = tray.ids(), revision = draft.revision;
    const signature = JSON.stringify([text, ids, !!direct, !!deliver]);
    const requestId = draft.retry?.signature === signature ? draft.retry.requestId : globalThis.crypto?.randomUUID?.();
    draft.sending = true; draft.sync();
    try {
      if (direct) {
        if (!qqDestResolved(sess)) return toast("投递目标无法解析，已取消发送");
        if (!await confirmDialog({ title: "以星野身份发到 QQ？", body: `这条消息会<b>以机器人的身份</b>直接发出，<b>不会</b>经过星野思考，发出后无法撤回。<div class="dest">${qqDest(sess, true)}</div><div class="quote">${esc(text.slice(0, 300))}</div>`, ok: "确认发送", danger: true })) return;
        if (!form.isConnected || !qqDestResolved(sess) || draft.revision !== revision || tray.count()) return toast("内容或目标已变化，已取消发送");
        await api.qqSend(key, text, requestId);
      } else {
        await api.send(key, text, deliver, ids, requestId);
      }
      draft.retry = null;
      if (draft.revision === revision) { draft.text = ""; if (cxDrafts.get(key)===draft) saveDraft(key,""); }
      tray.removeSent(ids);
      if (direct) { asbot.checked = false; asbot.onchange(); }
      else abortB.hidden = false;
    } catch (x) {
      const uncertain = x.status === 0 || x.status >= 500;
      draft.retry = uncertain ? { signature, requestId } : null;
      if (x.status === 404 && ids.length) tray.expire(ids);
      if (x.status === 401 || !form.isConnected) return;
      return toast(uncertain ? "发送结果尚未确认，请先查看会话记录" :
        direct ? x.code === "attachments_unsupported" ? "以星野身份发到 QQ 不支持附件" : notReady(x) ? "这个功能后台还没开放" : x.message :
        x.status === 404 && ids.length ? "附件已过期，点 ↻ 重新上传后再发" :
        x.code === "too_many_attachments" ? `附件太多了，每条最多 ${(LIMITS || LIMITS0).maxPerMessage} 个` :
        x.status === 413 ? "附件太大了，网关收不下，删掉几个再试" :
        x.status === 403 && ids.length ? "有附件不属于这个会话，移除后重新添加" : x.message);
    } finally {
      draft.sending = false;
      draft.sync?.();
      if (!draft.sync && !tray.busy() && !draft.text && !tray.count() && cxDrafts.get(key) === draft) cxDrafts.delete(key);
    }
    if (!form.isConnected) return;
    toast(direct ? "已以星野的身份发到 QQ" : deliver ? "已提交，已请求同步到 QQ" : "已发送（仅在控制台）");
    lastSig = "";
    try { if (await loadHist(false, { latest: true })) msgs.scrollTop = msgs.scrollHeight; }
    catch (x) { if (x.status !== 401 && form.isConnected) toast("已发送，聊天记录暂未刷新，请勿重复发送"); }
  };
  abortB.onclick = async () => {
    if (abortB.disabled) return;
    abortB.disabled = true;
    try {
      const r = await api.abort(key);
      if (r?.aborted === false) { abortB.hidden = true; return toast("这次没有中止任何任务，请核对运行状态"); }
      toast(r?.aborted === true ? "已中止" : "已请求中止，等待状态更新");
      if (r?.aborted === true) abortB.hidden = true;
    } catch (x) { toast(x.message); }
    finally { abortB.disabled = false; }
  };
  root.addEventListener("click", e => { const b = e.target.closest("[data-x]"); if (!b) return; if (b.dataset.x==="sx-scene"&&quickGroup&&CAN_COMPANION)return groupScenes.open(quickGroup,v,{from:key}); if (b.dataset.x === "menu") chatMenu(sess, s.defaults); if (b.dataset.x === "tune") openSessionModels(sess,s.defaults); });
  root.querySelector("[data-cxback]")?.addEventListener("click", e => { e.preventDefault(); const to = cxFrom(); sessionStorage.removeItem("cx-from"); location.hash = to; });
  sessionStorage.setItem("cx-last", key);
  if (sessionStorage.getItem("cx-open-tune") === key) { sessionStorage.removeItem("cx-open-tune"); openSessionModels(sess, s.defaults); }
  let lpT = null, lpXY = null;
  const msgOf = el => { const i = el?.closest("[data-mi]")?.dataset.mi; return i != null ? lastMs[+i] : null; };
  msgs.addEventListener("pointerdown", e => { const el = e.target.closest(".msg[data-mi]"); if (!el || e.target.closest("button,a,summary,input,audio,video")) return; lpXY = [e.clientX, e.clientY]; clearTimeout(lpT); lpT = setTimeout(() => { lpT = null; const m = msgOf(el); if (m) { el.classList.add("cx-press"); setTimeout(() => el.classList.remove("cx-press"), 300); msgMenu(m, { ta, isGroup, key, sess, after: () => { lastSig = ""; loadHist(true); } }); } }, 450); });
  const lpStop = e => { if (!lpT) return; if (e.type === "pointermove" && lpXY && Math.hypot(e.clientX - lpXY[0], e.clientY - lpXY[1]) < 10) return; clearTimeout(lpT); lpT = null; };
  ["pointerup", "pointercancel", "pointermove"].forEach(t => msgs.addEventListener(t, lpStop)); msgs.addEventListener("scroll", lpStop, { passive: true });
  msgs.addEventListener("contextmenu", e => { if (e.target.closest(".msg[data-mi]") && !getSelection()?.toString()) e.preventDefault(); });
  msgs.addEventListener("click", e => { const b = e.target.closest("[data-mact]"); if (b) { const m = msgOf(b); if (m) msgMenu(m, { ta, isGroup, key, sess, after: () => { lastSig = ""; loadHist(true); } }); return; } const td = e.target.closest("[data-tool]"); if (td) toolSheet(td.dataset.tool, msgs._visibleTools); });
};
// Delegate once so a closed conversation is not retained by a window listener.
const chatDesktop=matchMedia("(min-width:880px)");
const syncChatLayout=()=>document.querySelector("#view .rd-chat-grid")?._mountSidebar?.();
chatDesktop.addEventListener("change",syncChatLayout);
const visibleHistory = e => document.querySelector("#msgs")?._historyVisibility?.(e);
document.addEventListener("visibilitychange", visibleHistory);
addEventListener("pagehide", visibleHistory);
document.addEventListener("click", e => {
  const gm = e.target.closest("[data-gmenu]"), ng = e.target.closest("[data-newgroup]");
  if (gm) { e.preventDefault(); e.stopPropagation(); const g = GROUPS.find(x => x.id === gm.dataset.gmenu); if (g) groupMenu(g, () => route()); return; }
  if (ng) { e.preventDefault(); groupEdit(null, () => route()); return; }
}, true);
document.addEventListener("toggle", e => { const d = e.target; if (!d.classList?.contains("grp") || d.closest(".sesslist")?.querySelector("[data-find-session]")?.value.trim()) return; const c = collapsed(), k = d.dataset.gid || "_"; d.open ? c.delete(k) : c.add(k); try { localStorage.setItem("hs-gcol", JSON.stringify([...c])); } catch {} }, true);
document.addEventListener("click", e => {
  const n = e.target.closest("[data-rename]"); if (!n || !sessCache) return;
  e.preventDefault(); e.stopPropagation();
  const x = (sessCache.sessions || []).find(s => s.key === n.dataset.rename) || { key: n.dataset.rename };
  inlineRename(n, x, () => { document.querySelectorAll(`[data-rename="${CSS.escape(x.key)}"]`).forEach(o => o.innerHTML = nameHtml(x)); });
}, true);
function textOf(c) { if (typeof c === "string") return c; if (Array.isArray(c)) return c.map(p => p?.type === "text" ? p.text : p?.type === "toolCall" || p?.type === "tool_use" ? `🔧 ${p.name || ""} ${JSON.stringify(p.arguments ?? p.input ?? "").slice(0, 300)}` : p?.type === "thinking" ? "" : p?.type === "image" ? "[图片]" : typeof p === "string" ? p : "").filter(Boolean).join("\n"); return c ? JSON.stringify(c) : ""; }
// 解析 QQ 发送目标：按 API.md v2.1，带 sessionKey 时后端取会话的 deliveryContext.to（REAL_SHAPES 另见 origin.to / lastTo）。原样展示，不做特殊命名。
function qqDest(sess, detail) {
  const raw = qqDestTo(sess);
  const t = qqDestResolved(sess);
  const dn = sess.displayName || sess.key;
  if (!t) return detail ? `<div class="dest-k">发送到</div><div class="dest-v">⚠️ 未能解析投递目标</div><div class="dest-s mono">${esc(sess.key)} · 没有合法的投递目标，不会发送</div>` : `「<b>${esc(dn)}</b>」（投递目标未知）`;
  const kind = t.kind === "group" ? "QQ 群" : "QQ 私聊";
  return detail ? `<div class="dest-k">发送到</div><div class="dest-v">${t.kind === "group" ? ic("group") : ic("user")} ${kind}「${esc(dn)}」</div><div class="dest-s mono">${esc(t.to)}</div><div class="dest-s mono">会话 ${esc(sess.key)}</div>` : `${kind}「<b>${esc(dn)}</b>」<span class="mono">${esc(t.to)}</span>`;
}
function renderMedia(list, seen) {
  if (!list.length) return "";
  return `<div class="media">${list.map(x => x.kind === "image" ? `<figure class="mfig"><button type="button" class="thumb" data-full="${esc(x.url)}" aria-label="${esc(x.name)}"><img src="${esc(x.url)}" alt="${esc(x.name)}" loading="lazy" decoding="async"></button>${seen?.has(x.src) ? "" : `<figcaption class="mpath mcap">${esc(x.src)}</figcaption>`}</figure>`
    : x.kind === "audio" ? `<audio controls preload="none" src="${esc(x.url)}"></audio>`
    : x.kind === "video" ? `<video controls preload="metadata" playsinline src="${esc(x.url)}"></video>`
    : `<a class="filelink" href="${esc(x.url)}" download="${esc(x.name)}">📎 ${esc(x.name)}${x.size ? ` <span class="faint">${bytes(x.size)}</span>` : ""}</a>`).join("")}</div>`;
}
function lightbox(url, name) {
  const previousFocus = document.activeElement;
  const d = document.createElement("div"); d.className = "lightbox"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", name || "图片"); d.tabIndex = -1;
  d.innerHTML = `<img src="${esc(url)}" alt="${esc(name || "")}"><a class="iconbtn lb-dl" href="${esc(url)}" download aria-label="下载">${ic("download")}</a>`;
  const finish = () => { d.remove(); syncSheetInert(); const host = topSheet(); if (host) focusSheet(host, previousFocus); else if (previousFocus?.isConnected && !previousFocus.closest("[inert]")) previousFocus.focus(); };
  const close = force => { if (d._authSuspended && force !== true) return; d.classList.add("out"); if (force === true) finish(); else setTimeout(finish, 200); };
  d._v3close = close;
  d.onclick = e => { if (!e.target.closest(".lb-dl")) close(); }; document.body.append(d); syncSheetInert(); focusSheet(d);
}
const DR = { "uncertain-silence":"静默标记不完整，或与同一轮的发送记录冲突", "delivery-mirror": "网关确认已投递", "mirror-unconfirmed": "网关未确认投递", "no-channel": "这个会话不连 QQ", "silent-token": "静默回复（NO_REPLY 等）", "stay_silent": "这一轮选择了不说话（stay_silent）", "keepalive": "只是缓存保活", "run-failed": "回复前运行失败了", "non-channel-trigger": "这一轮不是 QQ 消息触发的", "intermediate-text": "中间段文本，不一定发出", "qq-send-ok": "网关日志有 qq-send-ok", "no-send-ok-log": "日志里没有发送成功记录", "final-reply-inferred": "按最终回复推断，没有日志可证" };
const tdur = ms => ms == null ? "" : ms < 1000 ? ms + "ms" : (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + "s";
// 投递状态：只画一个小点（绿 已发 / 红 没发 / 黄 无法确认），点开才显示一句话原因；点击区用透明伪元素扩到 44px
const DRS = { "uncertain-silence":"静默标记缺少证据或与发送记录冲突", "delivery-mirror": "网关确认已投递", "mirror-unconfirmed": "网关没有确认投递", "no-channel": "这个会话不连 QQ", "silent-token": "静默回复，没有发出", "stay_silent": "这一轮选择了不说话", "keepalive": "只是缓存保活", "run-failed": "回复前运行失败了", "non-channel-trigger": "这一轮不是 QQ 消息触发的", "intermediate-text": "中间段文字，不一定发出", "qq-send-ok": "日志里有发送成功记录", "no-send-ok-log": "日志里没有发送成功记录", "final-reply-inferred": "按最终回复推断，没有日志可证" };
function deliveryBadge(m, ctx) {
  const d = m.delivery; if (!d) return "";
  const r = m.deliveryReason || "", why = DRS[r] || DR[r] || r;
  const inf = d === "sent" && m.deliveryConfidence !== "high";
  const st = d === "sent" ? { c: inf?"warn":"ok", t: inf ? "已发到 QQ（推断）" : "已发到 QQ" } : d === "silent" ? { c: "bad", t: "没发到 QQ" } : { c: "warn", t: "无法确认是否发到 QQ" };
  const k = "dv" + (m.id || m.ts);
  return `<details class="dvd" data-k="${esc(k)}" ${ctx.openK.has(k) ? "open" : ""}><summary role="button" aria-label="${esc(st.t)}，点开看原因" title="${esc(st.t)}"><i class="dot ${st.c}" aria-hidden="true"></i><span class="xy-delivery ${st.c}">${inf?"推断已发":d==="sent"?(r==="qq-send-ok"?"日志确认":"已发 QQ"):d==="silent"?"未发 QQ":"未确认"}</span></summary><span class="dvn" role="note"><b>${esc(st.t)}</b>${why ? "：" + esc(why) : ""}${xyChat.replyTraceButton(m,"",true)}</span></details>`;
}
function blk(label, o, k, ctx) {
  if (!o || o.text == null || o.text === "") return "";
  const kk = k + label; let t = o.text; try { if (/^[\[{]/.test(t) && !o.truncated) t = JSON.stringify(JSON.parse(t), null, 2); } catch {}
  return `<details class="blk" data-k="${esc(kk)}" ${ctx.openK.has(kk) ? "open" : ""}><summary>${label}<span class="faint"> · ${o.length ?? t.length} 字</span></summary><pre>${esc(t)}</pre>${o.truncated || o.gatewayTruncated ? `<div class="trunc">⚠️ 内容太长，只显示了前 ${label === "参数" ? 2048 : 4096} 字（共 ${o.length ?? "?"} 字）${o.gatewayTruncated ? "，网关本身也截断过" : ""}</div>` : ""}</details>`;
}
function toolUsageRows(items) {
  if (!items.some(x=>x.tokenUsage || x.model)) return "";
  const blocks=items.map((x,index)=>{
    const part=index+1;
    const model=cxProviderModel(x.provider,x.model)||"型号未记录";
    return `<div class="xy-tool-usage" data-usage-idx="${x._i}"><span>步骤 ${part}</span><b>${esc(model)}</b>${xyChat.usageOf(x.tokenUsage)}</div>`;
  });
  return `<div class="xy-tool-bill"><strong>调用工具时的模型用量</strong>${blocks.join("")}${items.some(x=>x.tokenUsage?.totalTokens===0)?"<small>0 为网关上报值，无法据此确认实际费用。</small>":""}</div>`;
}
function chainHtml(m, ctx, compact) {
  const ts = m.tools || []; if (!ts.length) return "";
  const k = "c" + (m.id || m.ts), total = ts.reduce((a, t) => a + (t.durationMs || 0), 0), errs = ts.filter(t => t.isError || t.status === "error").length, pend = ts.some(t => t.status === "pending");
  const icon = t => t.status === "pending" ? `<span class="spin-dot"></span>` : t.isError || t.status === "error" ? `<span class="st err">${ic("close")}</span>` : `<span class="st ok">${ic("check")}</span>`;
  const short = n => String(n || "工具").replace(/^mcp__[^_]+__/, "");
  return `<details class="chain ${compact ? "compact" : ""}" data-k="${esc(k)}" title="${esc(ts.map(t => short(t.name)).join("、") + (total ? " · 工具合计 " + tdur(total) : ""))}" ${ctx.openK.has(k) ? "open" : ""}><summary><span class="ch-ic">${ic("wrench")}</span><span class="ch-sum">调用了 ${ts.length} 个工具${errs ? `，<span class="ch-err">${errs} 个出错</span>` : ""}${pend ? "，还在进行" : ""}</span>${pend ? `<span class="spin-dot"></span>` : ""}</summary><ol>${ts.map((t, i) => [t, i]).sort((a, b) => (+!!(b[0].isError || b[0].status === "error")) - (+!!(a[0].isError || a[0].status === "error")) || a[1] - b[1]).map(([t]) => { const tk = ctx.visibleTools ? "v" + ctx.visibleTools.size : "t" + (++TOOLSEQ); (ctx.visibleTools||TOOLS).set(tk, t); return `<li class="step ${t.status || ""} ${t.isError ? "error" : ""}"><div class="step-h">${icon(t)}<b class="mono" title="${esc(t.name)}">${esc(short(t.name))}</b><span class="faint">${t.status === "pending" ? "进行中…" : tdur(t.durationMs)}</span><button type="button" class="btn sm cx-tdet" data-tool="${tk}">详情</button></div>${t.result?.text ? `<div class="cx-tres ${t.isError ? "err" : ""}">${esc(String(t.result.text).slice(0, 160))}${String(t.result.text).length > 160 ? "…" : ""}</div>` : t.status === "pending" ? "" : `<div class="faint small">没有返回结果</div>`}</li>`; }).join("")}</ol>${compact?toolUsageRows(m.usageSteps||[m]):""}</details>`;
}
const TOOLS = new Map(); let TOOLSEQ = 0;
function toolSheet(tk, tools=TOOLS) {
  const t = tools?.get(tk); if (!t) return;
  const ctx = { openK: new Set(["x参数", "x结果", "x错误"]) };
  sheet(`<h2 class="mono" style="overflow-wrap:anywhere">${esc(String(t.name || "工具").replace(/^mcp__[^_]+__/, ""))}</h2><div class="faint" style="margin:-6px 0 10px">${t.status === "pending" ? "进行中…" : (t.isError || t.status === "error" ? "出错了" : "完成") + (t.durationMs != null ? " · " + tdur(t.durationMs) : "")}</div><div class="cx-tool">${blk("参数", t.args, "x", ctx) || `<div class="faint">没有参数</div>`}${t.result ? blk(t.isError ? "错误" : "结果", t.result, "x", ctx) : `<div class="faint">没有返回结果</div>`}</div><button type="button" class="btn" data-close style="width:100%;margin-top:14px">关闭</button>`, (el, close) => { el.querySelector("[data-close]").onclick = () => close(); }, "tool");
}
// ---------- v2.10 附件（上传托盘：点选 / 相册 / 粘贴 / 拖拽，进度、重试、移除） ----------
const MB = 1024 * 1024;
let LIMITS = null;
const LIMITS0 = { maxBytes: 20 * MB, maxPerMessage: 10, chat: { maxBytes: 20 * MB, maxImageBytes: 6 * MB, maxPayload: 25 * MB }, cli: { maxBytes: 20 * MB } };
const loadLimits = async () => { if (LIMITS) return LIMITS; try { const d = await api.uploadLimits(); LIMITS = { ...LIMITS0, ...d, chat: { ...LIMITS0.chat, ...d?.chat }, cli: { ...LIMITS0.cli, ...d?.cli } }; } catch { LIMITS = LIMITS0; } return LIMITS; };
const isImgType = t => /^image\/(png|jpe?g|gif|webp)$/i.test(t || "");
// fileIcon 改由 icons.js 提供
// 历史里的附件：图片 → <img>（同源，符合 img-src 'self'），点开大图；文件 → 卡片，下载走 ?download=1；过期 → 提示
function attHtml(list, cap) {
  if (!Array.isArray(list) || !list.length) return "";
  return `<div class="att-hist">${list.map(a => a?.expired ? `<span class="att-exp">🕰️ 附件已过期${a.name ? "：" + esc(a.name) : ""}</span>`
    : a.kind === "image" ? (cap ? `<figure class="mfig">` : "") + `<button type="button" class="thumb att-img" data-full="${esc(a.url)}" aria-label="${esc(a.name || "图片")}"><img src="${esc(a.url)}" alt="${esc(a.name || "图片")}" loading="lazy" decoding="async"></button>` + (cap ? `${a.path || a.name ? `<figcaption class="mpath mcap">${esc(a.path || a.name)}</figcaption>` : ""}</figure>` : "")
    : `<a class="att-file" href="${esc(a.url)}?download=1" download="${esc(a.name || "")}"><span class="att-ic">${fileIcon(a.mime, a.name)}</span><span class="att-nm"><b>${esc(a.name || "文件")}</b><span class="faint">${esc([a.size != null ? bytes(a.size) : "", a.path || "", a.expiresAt ? "保留到 " + fmtTime(a.expiresAt) : ""].filter(Boolean).join(" · "))}</span></span><span class="att-dl" aria-hidden="true">⬇</span></a>`).join("")}</div>`;
}
const attBtns = () => `<span class="att-btns"><button type="button" class="iconbtn att-b" data-att="img" aria-label="从相册选图片" title="图片">${ic("image")}</button><button type="button" class="iconbtn att-b" data-att="file" aria-label="选择文件" title="文件">${ic("clip")}</button><input type="file" hidden multiple accept="image/*" data-pick="img"><input type="file" hidden multiple data-pick="file"></span>`;
async function thumbOf(file) {
  try { const bm = await createImageBitmap(file); const k = Math.min(1, 160 / Math.max(bm.width, bm.height)); const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k)); c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height); bm.close?.(); return c.toDataURL("image/jpeg", .8); } catch { return null; }
}
function attachTray({ scope, ensureSession, onChange }) {
  const items = []; let el = null, seq = 0, preparing = 0;
  const lim = () => LIMITS || LIMITS0;
  const capOf = f => scope === "chat" ? (isImgType(f.type) ? lim().chat.maxImageBytes : Math.min(lim().maxBytes, lim().chat.maxBytes || lim().maxBytes)) : (lim().cli.maxBytes || lim().maxBytes);
  const errTxt = x => x.code === "too_large" || x.status === 413 ? "文件超过上限了" : x.status === 404 ? "会话已经不在了" : x.status === 403 ? (x.code === "forbidden" ? "没有权限" : "这个附件不属于当前会话") : x.status === 400 ? "文件是空的或参数不对" : x.message;
  const render = () => {
    if (!el) return;
    el.hidden = !items.length;
    el.innerHTML = items.map(it => `<div class="att-chip ${it.st}" data-k="${it.k}">${it.thumb ? `<img src="${it.thumb}" alt="">` : `<span class="att-ic">${fileIcon(it.res?.mime || it.file.type, it.file.name)}</span>`}
      <span class="att-nm"><b>${esc(it.file.name || "粘贴的图片")}</b><span class="faint">${it.st === "up" ? (it.pct >= 1 ? "处理中…" : `上传中 ${Math.round(it.pct * 100)}%`) : it.st === "err" ? esc(it.err) : bytes(it.file.size)}</span></span>
      ${it.st === "up" ? `<i class="att-bar" style="--p:${Math.round(it.pct * 100)}%"></i>` : ""}${it.st === "ok" ? `<span class="att-ok" aria-label="已上传">${ic("check")}</span>` : ""}
      ${it.st === "err" && it.retry !== false ? `<button type="button" class="att-x" data-retry="${it.k}" aria-label="重试">↻</button>` : ""}<button type="button" class="att-x" data-rm="${it.k}" aria-label="移除 ${esc(it.file.name || "附件")}">${ic("close")}</button></div>`).join("");
    (self.onChange || onChange)?.();
  };
  const up = async it => {
    it.st = "up"; it.pct = 0; it.err = ""; render();
    try {
      const session = await ensureSession();
      it.x = api.upload(it.file, { scope, session, name: it.file.name || `paste-${Date.now()}.png` }, p => { it.pct = p; render(); });
      it.res = await it.x.promise; it.st = "ok";
      if (it.res?.kind === "image" && !it.thumb) it.thumb = await thumbOf(it.file);
    } catch (x) { if (x.code === "aborted") return; it.st = "err"; it.err = errTxt(x); it.retry = !(x.code === "too_large" || x.status === 413); }
    render();
  };
  const add = async files => {
    const picked = [...files];
    if (!picked.length) return;
    preparing++;
    render();
    try {
      await loadLimits();
      for (const f of picked) {
        if (items.length >= lim().maxPerMessage) { toast(`每条消息最多 ${lim().maxPerMessage} 个附件`); break; }
        if (!f.size) { toast(`「${f.name}」是空文件`); continue; }
        const cap = capOf(f); if (f.size > cap) { toast(`「${f.name || "图片"}」有 ${bytes(f.size)}，超过${scope === "chat" && isImgType(f.type) ? "聊天图片" : "单个文件"}上限 ${bytes(cap)}`); continue; }
        const it = { k: ++seq, file: f, st: "up", pct: 0, thumb: null };
        items.push(it); up(it);
      }
    } finally { preparing--; render(); }
  };
  const remove = k => { const i = items.findIndex(x => x.k === +k); if (i < 0) return; const it = items[i]; it.x?.abort(); if (it.res?.id) api.uploadDelete(it.res.id).catch(() => {}); items.splice(i, 1); render(); };
  const self = {
    items, add,
    mount(container) { el = container; el.classList.add("att-tray"); el.onclick = e => { const r = e.target.closest("[data-rm]"), t = e.target.closest("[data-retry]"); if (r) remove(r.dataset.rm); if (t) { const it = items.find(x => x.k === +t.dataset.retry); if (it) up(it); } }; render(); },
    bind(form, ta) {
      form.querySelectorAll("[data-att]").forEach(b => b.onclick = () => form.querySelector(`[data-pick=${b.dataset.att}]`).click());
      form.querySelectorAll("[data-pick]").forEach(i => i.onchange = () => { add([...i.files]); i.value = ""; });
      ta?.addEventListener("paste", e => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); add(fs); } });
      form.addEventListener("dragover", e => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); form.classList.add("dropping"); } });
      form.addEventListener("dragleave", e => { if (!form.contains(e.relatedTarget)) form.classList.remove("dropping"); });
      form.addEventListener("drop", e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); form.classList.remove("dropping"); add(e.dataTransfer.files); });
    },
    ids: () => items.filter(x => x.st === "ok").map(x => x.res.id),
    busy: () => preparing > 0 || items.some(x => x.st === "up"),
    failed: () => items.some(x => x.st === "err"),
    count: () => items.length,
    payload: () => items.reduce((a, x) => a + Math.ceil(x.file.size / 3) * 4, 0),
    unmount() { el = null; },
    clear() { items.splice(0); render(); },
    removeSent(ids) {
      for (let i = items.length - 1; i >= 0; --i) {
        if (items[i].st === "ok" && ids.includes(items[i].res.id)) items.splice(i, 1);
      }
      render();
    },
    expire(ids) { for (const it of items) if (it.st === "ok" && (!ids || ids.includes(it.res.id))) { it.st = "err"; it.err = "已过期，点 ↻ 重新上传"; it.retry = true; it.res = null; } render(); },
    // 发送前检查：上传中 / 失败 / 合计超限 → 返回提示文字
    blocker() { if (this.busy()) return "附件还在上传，等它传完再发"; if (items.some(x => x.st === "err")) return "有附件没传上去，重试或移除后再发"; if (scope === "chat" && this.payload() > lim().chat.maxPayload) return `附件合计太大了（编码后超过 ${bytes(lim().chat.maxPayload)}），删掉几个再发`; return ""; },
  };
  return self;
}
// 代码块：包一层带「语言 + 复制」的条；复制先用 navigator.clipboard，失败（非 https / 权限）回退 execCommand
function wrapCode(root) {
  root.querySelectorAll("pre.md-code").forEach(pre => {
    if (pre.parentElement?.classList.contains("codewrap")) return;
    const w = document.createElement("div"); w.className = "codewrap";
    w.innerHTML = `<div class="codebar"><span class="cl">${esc(pre.dataset.lang || "代码")}</span><button type="button" class="cp" data-copy aria-label="复制这段代码"><span>复制</span></button></div>`;
    pre.replaceWith(w); w.appendChild(pre);
  });
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  try {
    const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length); const ok = document.execCommand("copy"); ta.remove(); return ok;
  } catch { return false; }
}
const DAY = ms => xyChat.day(ms);
const HM = ms => xyChat.clock(ms);
// 这一轮的反应耗时（估算）：助手消息 ts − 触发这一轮的那条用户 / 系统消息 ts。接口没有「整轮用时」字段，所以一律标「约」；
// 拿不到触发消息（在翻页之外）、时间倒挂、超过 30 分钟（多半是排队 / 恢复）、投递镜像消息，都不显示，绝不编数字。
const costText = (m, ctx) => {
  if (m.role !== "assistant" || m.model === "delivery-mirror") return "";
  const d = ctx.replyIntervals?.get(m); if (d == null) return "";
  const sec = Math.round(d / 1000); if (sec < 1) return "用时不到 1 秒";
  return sec < 60 ? `用时约 ${sec} 秒` : `用时约 ${Math.floor(sec / 60)} 分${sec % 60 ? " " + (sec % 60) + " 秒" : ""}`;
};
// 管理员的消息来源（只看网关给的标识，不再「有 senderId 就是 QQ」）：
//  1) idempotencyKey 以 channel-user: 开头，或 senderId 是 32 位 openid → QQ；
//  2) idempotencyKey 是 <uuid>:user → 控制台（控制台消息的 senderId 可能没有，也可能是 gateway-owner，都不影响）；
//  保活轮 / 内部 announce / 其他不认识的来源一律不贴标签。
const HB_RE = /^\s*\[OpenClaw heartbeat/i;
const srcOf = m => {
  if (m.role !== "user" || !m.owner) return "";
  if (HB_RE.test(textOf(m.content))) return "";
  const k = String(m.idempotencyKey || "");
  if (/^channel-user:/i.test(k) || isOpenId(m.senderId)) return "QQ";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:user$/i.test(k) ? "控制台" : "";
};
const MPATH = /(?:\/home\/[^\/\s"\\]+|\/root|\/Users\/[^\/\s"\\]+)\/\.openclaw\/media\/[^\s"'\\)\]<>]+\.(?:jpe?g|png|gif|webp|bmp|mp4|webm|mov|mp3|wav|ogg|m4a|amr|silk|txt|md|pdf|zip)/gi;
// 仅展示用：把正文里的本地媒体路径包成灰字（只改渲染出来的 HTML，不碰要发送的内容；代码块里不动）
const grayPaths = (html, seen) => { let pre = 0; return html.split(/(<[^>]+>)/).map(seg => { if (seg[0] === "<") { if (/^<pre\b/i.test(seg)) pre++; else if (/^<\/pre>/i.test(seg)) pre--; return seg; } return pre > 0 ? seg : seg.replace(MPATH, p => (seen?.add(p), `<span class="mpath">${p}</span>`)); }).join(""); };
const gkey = m => m.role === "user" ? (m.owner ? "me" + srcOf(m) : "u:" + (senderId(m) || "")) : m.role === "assistant" ? "bot" : "t";
// ---------- 折叠：连续工具调用 / 内部通知 / 保活 ----------
// 内部通知（announce）的正文永远不进 DOM：折叠和点开都只有固定文案。
const ANN_MARK = "<<<BEGIN_OPENCLAW_INTERNAL_CONTEXT>>>";
const isAnn = m => m.role === "user" && !m.owner && (/^announce:v1:/i.test(String(m.idempotencyKey || "")) || textOf(m.content).includes(ANN_MARK));
const isHb = m => m.role === "user" && !m.owner && !isAnn(m) && HB_RE.test(textOf(m.content));
const isNoReply = m => m.role === "assistant" && !m.tools?.length && /^\s*(NO_REPLY|HEARTBEAT_OK)\s*$/.test(textOf(m.content));
function foldMsgs(ms, ctx) {
  const out = []; let tr = [], hb = null;
  const hbTurns = new Set(ms.filter(isHb).map(m => m.turnId).filter(t => t != null));
  const flushT = () => { if (tr.length > 1) out.push({ role: "_fold", _fold: "tools", id: tr[0].id, ts: tr[0].ts, ts2: tr[tr.length - 1].ts, usageSteps: tr, tools: tr.flatMap(x => x.tools || []) }); else if (tr.length) out.push(tr[0]); tr = []; };
  const flushH = () => { if (hb) out.push({ role: "_fold", _fold: "hb", id: hb.id, ts: hb.ts, ts2: hb.polls[hb.polls.length - 1], polls: hb.polls }); hb = null; };
  for (const m of ms) {
    if (isAnn(m)) { flushT(); flushH(); out.push({ role: "_fold", _fold: "ann", id: m.id || m.ts, ts: m.ts, src: m }); continue; }
    if (isHb(m)) { flushT(); if (!hb) hb = { id: m.id || m.ts, ts: m.ts, polls: [] }; hb.polls.push(m.ts); continue; }
    if (hb && isNoReply(m) && hbTurns.has(m.turnId)) continue;
    const h = renderMsg(m, ctx, { first: true, last: true });
    if (!h) { out.push(m); continue; }
    if (h.startsWith('<div class="chainrow">')) { flushH(); tr.push(m); continue; }
    flushT(); flushH(); out.push(m);
  }
  flushT(); flushH(); return out;
}

// 打码：密码 / 密钥 / token / secret / apikey / Authorization / Bearer / sk- 开头等。只用于「查看原文」的显示，纯函数、不记录、不上传。
const MASK = "••••••";
const SECRET_KEY = "pass(?:word|wd)?|pwd|secret|token|api[-_ ]?key|apikey|access[-_ ]?key|private[-_ ]?key|client[-_ ]?secret|credential|authorization|cookie|session[-_ ]?id|密码|密钥|口令|令牌";
function maskSecrets(t) {
  let s = String(t ?? "");
  s = s.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "［已打码的私钥］");
  s = s.replace(/\b(authorization\s*[:=]\s*)(?:bearer\s+|basic\s+)?[^\s,;"'&}]+/gi, (_, a) => a + MASK);
  s = s.replace(/\b(bearer\s+)[A-Za-z0-9._~+\/=-]{6,}/gi, (_, a) => a + MASK);
  s = s.replace(new RegExp(`(["']?(?:[\\w.-]*?(?:${SECRET_KEY})[\\w.-]*)["']?\\s*[:=：]\\s*)("[^"\\n]*"|'[^'\\n]*'|[^\\s,;"'&}\\]]+)`, "gi"), (_, a, v) => a + (v[0] === '"' || v[0] === "'" ? v[0] + MASK + v[0] : MASK));
  s = s.replace(new RegExp(`(--[\\w-]*(?:${SECRET_KEY})[\\w-]*[ =])("[^"\\n]*"|'[^'\\n]*'|\\S+)`, "gi"), (_, a) => a + MASK);
  s = s.replace(/\bsk-[A-Za-z0-9_-]{6,}/g, "sk-" + MASK);
  s = s.replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})\b/g, MASK);
  s = s.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g, MASK);
  s = s.replace(/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{40,}\b/g, MASK);
  return s;
}
const ANN_MAX = 6000;
const annText = m => { const r = scrub(maskSecrets(textOf(m.content))); return r.length > ANN_MAX ? r.slice(0, ANN_MAX) + "\n…（内容很长，只显示前 " + ANN_MAX + " 字）" : r; };
const foldTimes = (a, b) => { const x = toMs(a), y = toMs(b); if (!x) return ""; const same = !y || xyChat.dayKey(x) === xyChat.dayKey(y); return (DAY(x) === "今天" ? "" : DAY(x) + " ") + HM(x) + (y && HM(y) !== HM(x) ? "–" + (same ? "" : DAY(y) + " ") + HM(y) : ""); };
function foldHtml(m, ctx) {
  const t = foldTimes(m.ts, m.ts2);
  if (m._fold === "tools") return `<div class="chainrow">${chainHtml({ id: m.id + "~f", tools: m.tools, usageSteps:m.usageSteps }, ctx, true)}<span class="meta">${esc(t)}</span></div>`;
  const k = (m._fold === "ann" ? "a" : "h") + (m.id || m.ts);
  if (m._fold === "ann") {
    const on = !!ctx.revealK?.has(k);
    return `<div class="chainrow annrow"><details class="chain fold" data-k="${esc(k)}" ${on || ctx.openK.has(k) ? "open" : ""}><summary><span class="ch-ic">${ic("bell")}</span><span class="ch-sum">一条内部通知</span></summary>${on ? `<div class="foldbody annraw"><div class="annnote">已把密码、密钥这类内容打码。只能在这里看，不能复制或引用。</div><div class="annbox" draggable="false">${esc(annText(m.src))}</div></div>` : `<div class="foldbody">内部内容已隐藏</div>`}</details>${on ? `<button type="button" class="btn rvl" data-unreveal="${esc(k)}">收起原文</button>` : `<button type="button" class="btn rvl" data-reveal="${esc(k)}">查看原文</button>`}<span class="meta">${esc(t)}</span></div>`;
  }
  const first = toMs(m.polls[0]);
  return `<div class="chainrow"><details class="chain fold" data-k="${esc(k)}" ${ctx.openK.has(k) ? "open" : ""}><summary><span class="ch-ic">${ic("sleep")}</span><span class="ch-sum">保活 ${m.polls.length} 次</span></summary><div class="foldbody tchips">${m.polls.map(p => { const x = toMs(p); return `<span class="tchip">${x ? esc((xyChat.dayKey(x) === xyChat.dayKey(first) ? "" : DAY(x) + " ") + HM(x)) : "—"}</span>`; }).join("")}</div></details><span class="meta">${esc(t)}</span></div>`;
}
function renderList(ms, ctx) {
  let out = "", prev = null, open = false;
  ctx.replyIntervals = xyChat.replyIntervals(ms, toMs);
  ctx.messageParts=new WeakMap();
  ms = foldMsgs(ms, ctx);
  const close = () => { if (open) { out += "</section>"; open = false; } };
  ms.forEach((m, i) => {
    const html0 = renderMsg(m, ctx, { first: true, last: true }); if (!html0) return;
    if (html0.startsWith('<div class="chainrow">')) { close(); out += html0; if (prev) prev.k = "~"; return; }
    const ts = toMs(m.ts); let sep = "";
    if (ts && (!prev || xyChat.dayKey(ts) !== xyChat.dayKey(prev.ts))) sep = `<div class="dsep"><span>${DAY(ts)}</span></div>`;
    else if (ts && prev && ts - prev.ts > 20 * 60e3) sep = `<div class="dsep t"><span>${HM(ts)}</span></div>`;
    const same = prev && !sep && prev.k === gkey(m) && ts - prev.ts <= 3 * 60e3;
    if (!same) close();
    out += sep;
    let nx = null; for (let j = i + 1; j < ms.length; j++) { const h = renderMsg(ms[j], ctx, { first: true, last: true }); if (h) { nx = h.startsWith('<div class="chainrow">') ? null : ms[j]; break; } }
    const nts = nx && toMs(nx.ts), last = !(nx && gkey(nx) === gkey(m) && nts - ts <= 3 * 60e3 && xyChat.dayKey(nts) === xyChat.dayKey(ts));
    if (!same) { out += `<section class="mg ${gkey(m).startsWith("me") ? "me" : gkey(m) === "bot" ? "bot" : "oth"}">`; open = true; }
    out += renderMsg(m, ctx, { first: !same, last });
    prev = { k: gkey(m), ts: ts || 0 };
  });
  close(); return out;
}
function renderMsg(m, ctx = { openK: new Set() }, pos = { first: true, last: true }) {
  if (m._fold) return foldHtml(m, ctx);
  const memo=ctx.messageParts?.get(m);
  if (memo) return memo(pos);
  const media = mediaOf(m);
  const split=xyChat.splitBody(textOf(m.content),m);
  const t = split.text.replace(/^\s*-?\s*Attachment origins \(host metadata[^\n]*$/gim, "").replace(/^\[图片\]$/gm, media.some(x => x.kind === "image") ? "" : "[图片]");
  const role = m.role === "user" ? "user" : m.role === "assistant" ? "assistant" : "tool";
  const hasTools = role === "assistant" && m.tools?.length;
  const atts = attHtml(m.attachments, true);
  if (!t.trim() && !media.length && !atts) return hasTools ? `<div class="chainrow">${chainHtml(m, ctx, true)}<span class="meta">${fmtTime(m.ts)}</span></div>` : "";
  const cost = costText(m, ctx), src = srcOf(m);
  const metaParts = role === "assistant" ? [cxProviderModel(m.provider, m.model), cost] : role === "tool" ? [m.kind || m.role || "系统"] : [];
  const seen = new Set();
  const sid = senderId(m), spk = role === "user" && m.owner ? `<span class="speaker me">管理员${src ? `<small>${src}</small>` : ""}</span>` : !ctx.group ? "" : role === "assistant" ? `<span class="speaker bot">星野</span>` : role === "user" ? `<button type="button" class="speaker" ${isOpenId(sid) ? `data-prof="${esc(sid)}"` : "disabled"} title="${esc(sid || "")}">${esc(senderLabel(m) || (m.owner ? "管理员" : "未知发言人"))}</button>` : "";
  const mact = m._i != null && role !== "tool" ? `<button type="button" class="cx-mact" data-mact aria-label="这条消息的操作">${ic("more")}</button>` : ""; const cxRc = m.id && CX_RECALLED.has(m.id) ? `<span class="cx-recalled">已在 QQ 撤回</span>` : "";
  const quote=split.quote?`<details class="xy-quote" data-k="${esc('qt'+(m.id||m.ts))}" ${ctx.openK?.has('qt'+(m.id||m.ts))?"open":""}><summary>引用消息 · ${esc(split.quote.split("\n").map(x=>x.trim()).filter(Boolean).at(-1)?.slice(0,58)||"查看")}</summary><div>${esc(split.quote)}</div></details>`:"";
  const inside = `${quote}${hasTools ? chainHtml(m, ctx) : ""}${role === "tool" ? esc(t.slice(0, 2000)) : t.trim() ? grayPaths(md(t), seen) : ""}${renderMedia(media, seen)}${atts}`;
  const render = pos => (pos.first ? spk : "") + `<div ${m._i != null ? `data-mi="${m._i}"` : ""} class="msg ${role} ${pos.first ? "gf" : ""} ${pos.last ? "gl" : ""} ${role === "user" && !m.owner ? "other" : ""} ${m.isError ? "err" : ""} ${role === "tool" ? "" : "md"}">${inside}${role === "assistant" || pos.last ? `<span class="meta">${role==="assistant"?`${metaParts[0]?`<span class="xy-model-id">${esc(metaParts[0])}</span>`:""}${xyChat.usageOf(m.tokenUsage)}${xyChat.replyTraceButton(m,cost)}`:metaParts.filter(Boolean).map(x=>`<span>${esc(x)}</span>`).join("")}<span class="tm">${HM(toMs(m.ts))}</span>${deliveryBadge(m, ctx)}</span>` : ""}${cxRc}${mact}</div>`;
  ctx.messageParts?.set(m,render);
  return render(pos);
}
// ---------- chat-ux 2026-11-03：会话设置只剩 模型 + 思考；引擎自动配套 ----------
// openclaw 和 pi 是同一个默认引擎；空值 / null 也表示跟随默认
const cxDefRt = r => !r || r === "openclaw" || r === "pi";
const cxProviderModel = (provider, id) => provider && typeof id === "string" && id && !id.startsWith(provider + "/") ? `${provider}/${id}` : id;
const cxModelRef = m => cxProviderModel(m.provider, m.id);
function cxModel(models, ref) {
  if (!ref) return null;
  const exact = models.find(m => cxModelRef(m) === ref);
  if (exact) return exact;
  const bare = models.filter(m => m.id === ref);
  if (bare.length === 1) return bare[0];
  const slash = ref.indexOf("/");
  return slash < 0 ? { id: ref } : { id: ref.slice(slash + 1), provider: ref.slice(0, slash) };
}
function cxRtFits(rt, m) {
  if (cxDefRt(rt) || !m) return true;
  if (m.runtimeChoices?.length) return m.runtimeChoices.some(choice => choice.runtime === rt && choice.available !== false && choice.manualSelectionAllowed !== false);
  if (m.runtime === rt) return true;
  if (m.runtime) return false;
  const pv = String(m.provider || "").toLowerCase(), id = String(m.id || "").toLowerCase();
  if (rt === "codex") return pv === "openai" || pv === "openai-codex";
  if (rt === "claude-cli") return pv === "anthropic" || /claude/.test(id);
  return true;
}
const cxRtName = r => r === "codex" ? "Codex" : r === "claude-cli" ? "Claude CLI" : r;
// /api/patch 没有稳定错误码，原样透传网关文字：只按文字里的 acp / lock 给中文提示，其他一律「保存没成功：原文」。不提供解锁入口。
// 网关拒绝：code 固定 INVALID_REQUEST、HTTP 502，只能看文字里有没有 ACP / locked（不区分大小写）
const cxPatchErr = x => { const t = String(x?.message || ""); return /acp/i.test(t) ? "这是 ACP 会话，它的模型和引擎由 ACP 那边管理，这里改不了" : /locked/i.test(t) ? "这个会话的模型被锁定了，不能在这里换" : "保存没成功：" + (x?.message || "未知错误"); };
// 只有网关明确声明支持，才显示 OAuth 登录和同供应商账号排序。
const cxAuthCap = (p, capability) => p.capabilities?.[capability] === true;
const CX_LOCKED = new Set(); // 本页内收到过「锁定」拒绝的会话，之后同样按锁定处理
const cxIsAcp = k => /(^|:)acp(:|$)/i.test(String(k || ""));
// /api/sessions 返回 runtimeSelectionLocked（模型锁定或 ACP 会话）和 modelSelectionLocked（仅模型锁定）；key 正则只作兜底
const cxIsLocked = s => s?.modelSelectionLocked === true || CX_LOCKED.has(s?.key);
const cxRtLocked = s => s?.runtimeSelectionLocked === true || cxIsAcp(s?.key) || cxIsLocked(s);
const cxThinkingLabels = { off: "关闭思考", minimal: "极少", low: "低", medium: "适中", high: "深度", xhigh: "极深", max: "最高", ultra: "超高", adaptive: "自适应" };
function cxThinkingLevels(session, model) {
  const levels = session?.thinkingLevels ?? model?.thinkingLevels;
  if (Array.isArray(levels)) return levels.filter(level => typeof level?.id === "string" && level.id && level.id !== "none");
  // Older gateways only expose display labels. Only a canonical ID is safe to submit.
  const legacy = session?.thinkingOptions;
  if (!Array.isArray(legacy)) return null;
  return legacy.filter(id => Object.hasOwn(cxThinkingLabels, id) && !(id === "off" && model && cxModelRef(model) === "openai/gpt-6-luna"))
    .map(id => ({ id }));
}
let latestModelMenu = 0;
async function openSessionModels(sess, defaults) {
  const request = ++latestModelMenu, generation = routeGeneration;
  try {
    const catalog = await api.models(sess.key);
    if (request !== latestModelMenu || generation !== routeGeneration) return;
    const fresh = catalog.sessionSelection;
    const current = fresh ? { ...sess, ...fresh, key: sess.key } :
      fresh === null ? { ...sess, activeModel: null, activeModelProvider: null } : sess;
    tuneSheet(current, catalog.models, defaults, catalog.modelSelectionPolicy, catalog.lunaSubscriptionOffAvailable === true);
  } catch (error) {
    if (request === latestModelMenu && generation === routeGeneration) toast("读取会话模型失败：" + error.message);
  }
}
function tuneSheet(sess, models, defaults, policy, lunaSubscriptionOffAvailable = false) {
  const effectiveModel = cxProviderModel(sess.modelProvider, sess.model);
  const storedModel = sess.modelOverrideSource === null ? "" : effectiveModel;
  const catalog = new Map(models.filter(m => m.manualSelectionAllowed !== false).map(m => [cxModelRef(m), m]).filter(([ref]) => ref));
  const defaultRef = policy?.restricted ? policy.defaultModel : (sess.modelOverrideSource === null && effectiveModel) || cxProviderModel(defaults?.modelProvider, defaults?.model);
  const resetAllowed = !policy?.restricted || Boolean(defaultRef);
  const curModel = storedModel && !sess.modelProvider ? cxModelRef(cxModel(models, storedModel)) : storedModel || "";
  const curM = cxModel(models, curModel || defaultRef);
  // 预防为主：锁定 / ACP 会话不显示「改回自动」，也从不发 agentRuntime
  const noRt = cxRtLocked(sess);
  const mis = !noRt && !cxRtFits(sess.agentRuntime, curM);
  const embeddedLuna = effectiveModel === "openai/gpt-6-luna" && sess.agentRuntime === "openclaw";
  const active = sess.activeModelProvider && cxProviderModel(sess.activeModelProvider, sess.activeModel);
  sheet(`<h2>模型和思考</h2><form id="tf">
    <label class="field"><span>模型</span><select class="select" name="model"${cxIsLocked(sess) ? " disabled" : ""}><option value=""${curModel ? "" : " selected"}${resetAllowed ? "" : " disabled"}>跟随默认${defaultRef ? "（" + esc(defaultRef) + "）" : ""}</option>${curModel && !catalog.has(curModel) ? `<option value="${esc(curModel)}" selected>当前模型 · ${esc(curModel)}</option>` : ""}${Array.from(catalog, ([ref, m]) => `<option value="${esc(ref)}" ${ref === curModel ? "selected" : ""} ${m.available === false && ref !== curModel ? "disabled" : ""}>${esc(m.alias || m.name || m.id)}${m.provider ? " · " + esc(m.provider) : ""}</option>`).join("")}</select></label>
    <div class="faint cx-note">${active ? "当前实际运行 · " + esc(active) : "网关尚未报告实际运行渠道"}</div>
    ${mis || embeddedLuna ? `<div class="cx-mis" id="cxmis"><span>${embeddedLuna ? "当前会话使用 OpenClaw 引擎" : `⚠ 现在的引擎是 ${esc(cxRtName(sess.agentRuntime))}，和 ${esc(curM?.name || curM?.id || "这个模型")} 不配套`}</span>${noRt ? "" : `<button type="button" class="btn sm" data-rtauto>${embeddedLuna && sess.thinkingLevel === "off" ? "恢复自动引擎和默认思考" : "改回自动"}</button>`}</div>` : ""}
    <div class="faint cx-note">${cxIsLocked(sess) ? "这个会话的模型被锁定了，这里只能调思考强度。" : noRt ? "这是 ACP 会话，模型和引擎由 ACP 那边管理。" : "换模型时会自动配好引擎，不用自己选。"}</div>
    <div class="field"><span>思考强度</span><div class="seg" role="group" aria-label="思考强度" data-thinking></div><small class="faint" data-thinking-note></small></div>
    <div style="display:flex;gap:10px;margin-top:20px"><button type="button" class="btn" data-close style="flex:1">取消</button><button class="btn primary" style="flex:2">保存</button></div></form>`, (el, close) => {
    const model = el.querySelector('select[name="model"]');
    let modelChanged = false, saving = false;
    const group = el.querySelector("[data-thinking]"), note = el.querySelector("[data-thinking-note]");
    let draftLevel, levels, lunaOffViaOpenClaw;
    close.isBusy = () => saving;
    close.isDirty = () => saving || (modelChanged && model.value !== curModel) ||
      (draftLevel !== undefined && (draftLevel !== sess.thinkingLevel || (lunaOffViaOpenClaw && draftLevel === "off" && !embeddedLuna)));
    function renderThinking() {
      const nextModel = cxIsLocked(sess) ? curM : cxModel(models, model.value || defaultRef);
      const sameModel = (nextModel && cxModelRef(nextModel)) === (curM && cxModelRef(curM));
      levels = cxThinkingLevels(sameModel ? sess : null, nextModel);
      draftLevel = undefined;
      const options = levels || [];
      const supports = id => options.some(level => level.id === id);
      const stored = sess.thinkingLevel;
      const missingOff = nextModel && cxModelRef(nextModel) === "openai/gpt-6-luna" && !supports("off");
      lunaOffViaOpenClaw = missingOff && !noRt && lunaSubscriptionOffAvailable && nextModel.available !== false &&
        catalog.has("openai/gpt-6-luna");
      // A saved override is a preference, not evidence that a model turn ran without reasoning.
      const savedEmbeddedOff = sameModel && embeddedLuna && stored === "off" && missingOff;
      const selected = supports(stored) || savedEmbeddedOff ? stored : undefined;
      const offNote = savedEmbeddedOff ? "已保存关闭思考，当前会话使用 OpenClaw 引擎。"
        : lunaOffViaOpenClaw ? "关闭思考会将本会话切到 OpenClaw 引擎，优先使用 Codex 订阅。失败时仍按网关配置回退，可能走 API。"
        : missingOff ? "当前网关未提供此模型的关闭档位。" : "";
      group.innerHTML = (missingOff ? `<button type="button" data-t="off"${lunaOffViaOpenClaw ? "" : " disabled"} aria-pressed="${!!savedEmbeddedOff}">关闭思考</button>` : "") +
        options.map(({ id, label }) => `<button type="button" data-t="${esc(id)}" aria-pressed="${id === selected}">${esc(cxThinkingLabels[id] || label || id)}</button>`).join("");
      const messages = [];
      if (offNote) messages.push(offNote);
      else if (!options.length) messages.push("网关未提供此模型的思考档位。");
      if (sameModel && stored && !selected) messages.push("已保存的会话设置：" + (cxThinkingLabels[stored] || stored) + "。");
      if (!selected && !(sameModel && stored)) {
        const fallback = (sameModel && sess.thinkingDefault) || nextModel?.thinkingDefault;
        if (supports(fallback)) messages.push("跟随模型默认：" + (cxThinkingLabels[fallback] || fallback) + "。");
      }
      note.textContent = messages.join(" ");
      group.querySelectorAll("button:not([disabled])").forEach(button => {
        button.onclick = () => {
          if (saving) return;
          draftLevel = button.dataset.t;
          group.querySelectorAll("[data-t]").forEach(x => x.setAttribute("aria-pressed", x === button));
          note.textContent = draftLevel === "off" ? offNote : "";
        };
      });
    }
    model.onchange = () => { if (!saving) { modelChanged = true; renderThinking(); } };
    renderThinking();
    el.querySelector("[data-close]").onclick = () => close();
    async function saveSelection(patch, success) {
      if (saving) return;
      saving = true;
      const controls = [...el.querySelectorAll("button:not([disabled]), select:not([disabled])")];
      controls.forEach(control => { control.disabled = true; });
      const form = el.querySelector("#tf");
      form.setAttribute("aria-busy", "true");
      try {
        const result = await api.patch(sess.key, patch, { verifySelection: true });
        if (!el.isConnected) return;
        toast(result?.verification === "confirmed" ? success :
          result?.verification === "mismatch" ? "网关读回的设置与选择不一致，请重新打开核对" : "设置已提交，暂时无法确认结果，请刷新核对");
        close(true);
        route();
      } catch (x) {
        if (/locked/i.test(x?.message || "")) CX_LOCKED.add(sess.key);
        if (el.isConnected) toast(cxPatchErr(x));
      } finally {
        saving = false;
        controls.forEach(control => { control.disabled = false; });
        form.removeAttribute("aria-busy");
      }
    }
    el.querySelector("[data-rtauto]")?.addEventListener("click", () => {
      const patch = { agentRuntime: null };
      if (embeddedLuna && sess.thinkingLevel === "off") patch.thinkingLevel = null;
      return saveSelection(patch, "已改回自动 ✓");
    });
    el.querySelector("#tf").onsubmit = async e => {
      e.preventDefault(); if (saving) return;
      const patch = {};
      if (modelChanged && !cxIsLocked(sess) && model.value !== curModel) {
        if (model.value ? !catalog.has(model.value) || catalog.get(model.value).available === false : !resetAllowed) return toast("当前会话不能选择这个模型");
        patch.model = model.value || null;
        const next = cxModel(models, patch.model || defaultRef);
        if (!noRt && !cxRtFits(sess.agentRuntime, next)) patch.agentRuntime = null;
        if (next && curM && cxModelRef(next) !== cxModelRef(curM) && levels && sess.thinkingLevel && !levels.some(level => level.id === sess.thinkingLevel)) {
          patch.thinkingLevel = null;
        }
      }
      if (lunaOffViaOpenClaw && draftLevel === "off" && (!embeddedLuna || sess.thinkingLevel !== "off" || "model" in patch)) {
        patch.model = "openai/gpt-6-luna";
        delete patch.agentRuntime;
        patch.thinkingLevel = "off";
        patch.lunaSubscriptionOff = true;
      } else if (draftLevel !== undefined && (draftLevel !== sess.thinkingLevel || "model" in patch)) {
        patch.thinkingLevel = draftLevel;
      }
      if (!Object.keys(patch).length) return close();
      return saveSelection(patch, patch.lunaSubscriptionOff ? "已保存关闭思考 · OpenClaw 引擎" : "设置已保存 ✓");
    };
  });
}
// ---------- 会话 ⋯ 菜单（替代原来的长设置单）。原单里的每一项都在这里：改名 / 模型和思考 / 移到分组 / 互动统计 / 群报设置 / 压缩上下文 / 重置 / 删除 ----------
const cxItem = (k, icon, t, d = "", cls = "", dis = "") => `<button type="button" class="cx-mi ${cls}" data-m="${k}" ${dis ? `disabled aria-disabled="true"` : ""}><span class="cx-mic">${icon}</span><span class="grow"><b>${esc(t)}</b>${d ? `<small>${esc(d)}</small>` : ""}</span>${dis ? `<span class="pill">${esc(dis)}</span>` : ""}</button>`;
async function cxRename(x, after) {
  const v = await promptSheet("改名", x.alias || aliasFor(x.key) || "", `给「${rawId(x)}」起个名字`); if (v == null) return;
  const nv = v.trim(), old = x.alias || aliasFor(x.key) || ""; if (nv === old) return;
  if (await act(() => api.setAlias(x.key, nv), nv ? `已改名为「${nv}」` : "已清除别名")) { if (nv) ALIAS[x.key] = nv; else delete ALIAS[x.key]; x.alias = nv || null;  after?.(); }
}
function cxGroupPick(x, after) {
  const cur = groupOf(x) || "";
  sheet(`<h2>移到分组</h2><div class="cx-menu">${[{ id: "", name: "未分组" }, ...GROUPS].map(g => `<button type="button" class="cx-mi" data-g="${esc(g.id)}" aria-pressed="${g.id === cur}"><span class="cx-mic">${g.id === cur ? "✓" : "·"}</span><span class="grow"><b>${esc(g.name)}</b></span></button>`).join("")}<button type="button" class="cx-mi" data-g="__new"><span class="cx-mic">＋</span><span class="grow"><b>新建分组</b></span></button></div>`, (el, close) => {
    el.addEventListener("click", async e => { const b = e.target.closest("[data-g]"); if (!b) return; await close(true); if (b.dataset.g === "__new") return groupEdit(null, async () => { await loadGroups(); cxGroupPick(x, after); }); moveToGroup(x.key, b.dataset.g || null, after); });
  }, "cxgroup");
}
function memberOfChat(sess,m) {
  const group=CAN_COMPANION&&deskSix.canEditGroup(sess);
  const id=senderId(m);
  if(!group||!m||m.qqInbound!==true||!canShowQqWhy(sess.key,m)||!isOpenId(id)||isAnn(m)||isHb(m))return null;
  if(m.senderId && String(m.senderId).toUpperCase()!==String(id).toUpperCase())return null;
  const root=$("#view"),href=location.hash;
  if(!root?.querySelector(".sx-chat-scene"))return null;
  return {group,from:sess.key,id,mid:m.id,ok:()=>root.isConnected&&CAN_COMPANION&&location.hash===href};
}
function chooseMember(info) {
  if(info&&info.ok())void deskSix.toMember(info);
}
function chatMenu(sess, defaults) {
  const grp = sess.chatType === "group" || qqTarget(sess.key)?.kind === "group";
  const gname = GROUPS.find(g => g.id === groupOf(sess))?.name || "未分组";
  sheet(`<h2>${esc(sessName(sess))}</h2><div class="cx-menu">
    ${CAN_COMPANION&&deskSix.canEditGroup(sess)&&$("#view .sx-chat-scene")?cxItem("sx-scene",ic("group"),"本群设置","接话方式、夜间和临时安静"):""}
    ${cxItem("rename", ic("pencil"), "改名")}
    ${cxItem("tune", ic("tune"), "模型和思考", [cxProviderModel(sess.modelProvider, sess.model), sess.thinkingLevel && "思考 " + sess.thinkingLevel].filter(Boolean).join(" · "))}
    ${cxItem("group", "▤", "移到分组", "现在：" + gname)}
    ${grp ? cxItem("inter", ic("group"), "互动统计") + cxItem("digest", ic("digest"), "群报设置") : ""}
    ${cxItem("compact", "⇲", "压缩上下文", "让对话轻装上阵，不会删记录")}
    ${cxItem("reset", "↺", "重置会话", "要再确认一次")}
    ${cxItem("delete", ic("trash"), "删除会话", "要确认两次，删了不能恢复", "danger")}</div>`, (el, close) => {
    el.addEventListener("click", async e => {
      const b = e.target.closest("[data-m]"); if (!b) return; const k = b.dataset.m; await close(true);
      if(k==="sx-scene")return $("#view .sx-chat-scene")?.click();
      if (k === "rename") return cxRename(sess, () => route());
      if (k === "tune") return openSessionModels(sess, defaults);
      if (k === "group") return cxGroupPick(sess, () => route());
      if (k === "inter") { location.hash = "#/interactions/" + encodeURIComponent(sess.key); return; }
      if (k === "digest") { location.hash = "#/digest"; return; }
      sessionOp(k, sess, () => {});
    });
  }, "cxmenu");
}
// ---------- 消息操作 ----------
// 重新生成 / 撤回（chat-actions v1，见 staging/chat-actions/API.md）。开关：/api/features 的 chatRegenerate / chatRecall（不是 true 就不显示）。
// 两个操作都先 confirmDialog 二次确认，请求体带 confirm:true；错误按 code 映射成中文，未知 code 用通用兜底。
let CXF = {};
let CXF_P = null;
// 功能开关由部署方管理。/api/features 里有同名键时以它为准，这样后端仍能整块关掉。
const CP_FLAGS = { pluginToggle: true, skillToggle: true, secretWrite: true };
const cpOn = k => typeof CXF?.[k] === "boolean" ? CXF[k] : CP_FLAGS[k];
const ensureFeatures = () => CXF_P ||= api.features().then(f => { CXF = f || {}; return CXF; }).catch(() => CXF);
let CFF = null, CFF_P = null;
const ensureConsoleFeatures = () => CFF_P ||= rawReq("GET", "/api/console-features").then(d => { CFF = d; return d; }).catch(e => { if ((e.status === 404 || e.status === 501) && !e.code) { CFF = { __closed: true }; return CFF; } throw e; });
const cpClosed = e => (e?.status === 404 || e?.status === 501) && !e?.code;
const CX_RECALLED = new Set(); // 撤回成功后本地加「已在 QQ 撤回」标记（后端 v1 不持久化，刷新后消失）
// 管理员撤回（群友消息）不限时：只看 no_permission / no_message_id 等；后端若仍回 window_expired 也当可用（兼容旧后端）
const cxAdminOk = o => !!o && (!!o.available || o.reason === "window_expired");
const CX_ERR = { window_expired: "超过 2 分钟了", no_permission: "星野不是管理员，或者对方是群主/管理员", no_message_id: "这条消息没有 QQ 记录，没法撤回", not_qq_session: "这不是 QQ 会话，没有东西可撤", not_group: "只有群聊能撤回别人的消息，私聊不行", wrong_role: "星野的回复用「撤回」，群友的消息用「管理员撤回」", disabled: "撤回功能没开", recall_disabled: "服务器还没开撤回功能", confirm_required: "需要先确认一次", bad_mode: "撤回方式不对", message_not_found: "会话里找不到这条消息", qq_error: "QQ 那边出错了，稍后再试", no_user_turn: "找不到触发这条回复的消息", busy: "星野正在回复，等她说完再试", session_changed: "会话刚变过，刷新后再试", unsupported_session: "这个会话不支持重新生成", gateway_error: "网关出错了，稍后再试" };
const cxErr = (x, what) => x?.code === "qq_error" && x?.detail ? `${CX_ERR.qq_error}（QQ 错误码 ${x.detail}）` : CX_ERR[x?.code] || `${what}没成功，稍后再试${x?.message ? "（" + x.message + "）" : ""}`;
async function cxRecall(m, mode, key, after) {
  const self = mode === "self";
  if (!await confirmDialog({ title: self ? "在 QQ 撤回星野的这条回复？" : "以管理员身份撤回这条群消息？", body: `${self ? "会把这条回复在 QQ 里撤回（分成多段的会一起撤）。" : "需要星野是群管理员，且对方不是群主/管理员。"}只删 QQ 里的消息，控制台记录和星野的上下文不会变。`, ok: "撤回", danger: true })) return;
  try { const r = await api.recall(key, m.id, mode);
    if (r?.ok === false) { const bad = (r.parts || []).find(x => x && !x.ok); toast(`撤回了 ${r.recalled ?? 0} 段，${r.failed ?? 1} 段没成功${bad?.code ? "：" + (CX_ERR[bad.code] || bad.code) : ""}`); if (r.recalled) CX_RECALLED.add(m.id); }
    else { CX_RECALLED.add(m.id); toast(self ? `已在 QQ 撤回${r?.recalled > 1 ? `（${r.recalled} 段）` : ""}` : "已以管理员身份撤回"); }
    after?.();
  } catch (x) { toast(cxErr(x, "撤回")); }
}
async function cxRegen(m, key, after) {
  let dlv = false; const h = e => { if (e.target?.id === "cxrgq") dlv = e.target.checked; }; document.addEventListener("change", h, true);
  const ok = await confirmDialog({ title: "重新生成这条回复？", body: `星野会回到这一轮重新回答。旧回复保留为分支，不会删除，也不会自动在 QQ 撤回。<label class="cx-mi cx-rgq"><span class="switch"><input type="checkbox" id="cxrgq"><i></i></span><span class="grow"><b>同时发到 QQ</b><small>默认不勾：只在控制台。勾上会作为一条主动消息发到 QQ</small></span></label>`, ok: "重新生成" });
  document.removeEventListener("change", h, true); if (!ok) return;
  if (dlv && !await confirmDialog({ title: "新回复也要发到 QQ？", body: "会占用一次主动消息额度；旧回复也还留在 QQ 里。", ok: "确认，发到 QQ", danger: true })) return;
  try { await api.regenerate(key, m.id, dlv); toast(dlv ? "正在重新生成，好了会同时发到 QQ" : "正在重新生成（只在控制台）"); after?.(); } catch (x) { toast(cxErr(x, "重新生成")); }
}
const cxPlain = m => textOf(m.content).replace(/^\s*-?\s*Attachment origins \(host metadata[^\n]*$/gim, "").trim();
function msgMenu(m, { ta, isGroup, key, sess, after }) {
  const txt = cxPlain(m), sid = senderId(m), isA = m.role === "assistant", isU = m.role === "user";
  const showRegen = CXF.chatRegenerate === true && (isA || isU) && !!m.id;
  const showRecall = CXF.chatRecall === true && (isA || (isU && isGroup));
  const showTiming = xyChat.traceable(m);
  const showWhy = isGroup && isU && !isAnn(m) && !isHb(m) && canShowQqWhy(key,m);
  const member=showWhy&&memberOfChat(sess,m);
  const offerPromise = !hidden("nook") && (isU||isA) && !!txt && !isAnn(m) && !isHb(m);
  const mode = isA ? "self" : "admin";
  sheet(`<h2>消息操作</h2>${txt ? `<div class="cx-prev">${esc(txt.slice(0, 120))}${txt.length > 120 ? "…" : ""}</div>` : ""}<div class="cx-menu">
    ${cxItem("copy", "⧉", "复制全文", "", "", txt ? "" : "没有文字")}
    ${cxItem("quote", ic("quote"), "引用到输入框", "", "", txt ? "" : "没有文字")}
    ${m.tools?.length ? cxItem("tools", ic("wrench"), "看工具详情", `${m.tools.length} 个工具`) : ""}
    ${showTiming ? cxItem("reply-trace", ic("clock"), "查看回复过程", "用时、工具、QQ 回执和模型用量") : ""}
    ${showWhy ? cxItem("qq-why",ic("search"),"为什么没回复？","查看这条消息的处理与发送记录") : ""}
    ${offerPromise ? cxItem("make-promise",ic("book"),"记成约定","带到约定簿，确认后才保存") : ""}
    ${member?cxItem("sx-member",ic("heart"),"本群成员偏好","仅对这位发言者 · 相处手帐"):""}
    ${isGroup && isU && isOpenId(sid) ? cxItem("prof", ic("user"), "看发言人资料", senderLabel(m)) : ""}
    ${showRegen ? cxItem("regenerate", "⟳", "重新生成", "默认只在控制台，可选同时发到 QQ") : ""}
    ${showRecall ? `<div class="cx-rc" id="cxrc"><div class="cx-rcst faint" id="cxrcst">正在查能不能撤回…</div>
      ${cxItem("recall-self", "↩", "撤回", "星野自己的回复 · QQ 2 分钟内", "danger", "查询中")}
      ${cxItem("recall-admin", ic("ban"), "管理员撤回", "群友的消息 · 需要星野是群管理员", "danger", "查询中")}</div>` : ""}</div>`, (el, close) => {
    // 打开即查询 /api/chat/recallable，显示自己撤回 / 管理员撤回 各自是否可用和剩余秒数（每秒倒计时，到 0 灰掉）
    let tick = null, st = null;
    const setBtn = (k, info, label) => { const b = el.querySelector(`[data-m=recall-${k}]`); if (!b) return; const left = Math.max(0, Math.floor(info?.left ?? 0)); const adm = k === "admin", on = adm ? cxAdminOk(info) : !!info?.available && left > 0; b.disabled = !on; b.toggleAttribute("aria-disabled", !on); const pill = b.querySelector(".pill") || b.appendChild(Object.assign(document.createElement("span"), { className: "pill" })); pill.textContent = on ? (adm ? "可撤回" : `剩 ${left} 秒`) : CX_ERR[info?.reason] || (info?.reason ? "不可用" : label || "不可用"); pill.className = "pill" + (on ? " ac" : ""); };
    const draw = () => { if (!st) return; const t = (Date.now() - st.t0) / 1000; const s = st.self && { ...st.self, left: (st.self.secondsLeft || 0) - t }, a = st.admin && { ...st.admin, left: (st.admin.secondsLeft || 0) - t };
      setBtn("self", s); setBtn("admin", a);
      const line = (n, o) => !o ? "" : o === a && cxAdminOk(o) ? `${n}：可以（群友消息不限时）` : o.available && o.left > 0 ? `${n}：可以，还剩 ${Math.floor(o.left)} 秒${o.parts > 1 ? `（${o.parts} 段一起撤）` : ""}` : `${n}：不行，${CX_ERR[o.reason] || o.reason || "不可用"}`;
      const s1 = el.querySelector("#cxrcst"); if (s1) s1.textContent = [line("自己撤回", s), line("管理员撤回", a)].filter(Boolean).join("；");
      if (!(s?.available && s.left > 0)) { clearInterval(tick); tick = null; } };
    if (showRecall) {
      const host = el.closest("[data-v3sheet]"); const prevClose = host._onclose; host._onclose = () => { clearInterval(tick); prevClose?.(); };
      if (!m.id) { st = { t0: Date.now(), self: { available: false, reason: "no_message_id" }, admin: { available: false, reason: "no_message_id" } }; draw(); }
      else api.recallable(key, m.id).then(r => { st = { t0: Date.now(), self: r.self, admin: r.admin }; draw(); tick = setInterval(() => el.isConnected ? draw() : clearInterval(tick), 1000); })
        .catch(x => { const s1 = el.querySelector("#cxrcst"); if (s1) s1.textContent = "查不到撤回状态：" + cxErr(x, "查询"); setBtn("self", { available: false, reason: x.code }, "查不到"); setBtn("admin", { available: false, reason: x.code }, "查不到"); });
    }
    el.addEventListener("click", async e => {
      const b = e.target.closest("[data-m]:not([disabled])"); if (!b) return; const k = b.dataset.m; clearInterval(tick); await close(true);
      if (k === "copy") { const ok = await copyText(txt); return toast(ok ? "已复制" : "复制没成功，可以长按选中后再复制"); }
      if (k === "quote") { const q = txt.slice(0, 300).split("\n").map(l => "> " + l).join("\n") + (txt.length > 300 ? "…" : "") + "\n\n"; ta.value = q + ta.value; ta.dispatchEvent(new Event("input")); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); return; }
      if (k === "reply-trace") return showReplyTrace({sheet,rawReq,key,m});
      if (k === "qq-why" && showWhy) return showQqWhy({sheet,rawReq,key,m});
      if (k === "make-promise" && offerPromise && current==="sessions" && $(".shell",app)) {
        appointmentDraft=txt.replace(/\b[0-9a-f]{32}\b/gi,"…").slice(0,640);
        location.hash="#/nook/promises";
        return;
      }
      if (k === "tools") { if (m.tools.length === 1) { const tk = "t" + (++TOOLSEQ); TOOLS.set(tk, m.tools[0]); return toolSheet(tk); } return sheet(`<h2>工具详情</h2><div class="cx-menu">${m.tools.map(t => { const tk = "t" + (++TOOLSEQ); TOOLS.set(tk, t); return `<button type="button" class="cx-mi ${t.isError ? "danger" : ""}" data-tool="${tk}"><span class="cx-mic">${t.isError ? "✕" : t.status === "pending" ? "…" : "✓"}</span><span class="grow"><b class="mono">${esc(String(t.name || "").replace(/^mcp__[^_]+__/, ""))}</b><small>${esc(tdur(t.durationMs))}</small></span></button>`; }).join("")}</div>`, (el2, c2) => el2.addEventListener("click", async ev => { const tb = ev.target.closest("[data-tool]"); if (tb) { await c2(true); toolSheet(tb.dataset.tool); } })); }
      if (k === "sx-member") return chooseMember(member);
      if (k === "prof") return profileSheet(sid, null, isGroup ? key : null, member);
      if (k === "regenerate") return cxRegen(m, key, after);
      if (k === "recall-self" || k === "recall-admin") return cxRecall(m, k.slice(7), key, after);
    });
  }, "msgmenu");
  void mode;
}
// ---------- 输入区「添加 / 发送方式」 ----------
function composerSheet({ form, asbot, deliverC, qqOk, onChange }) {
  const mode = () => asbot.checked ? "bot" : deliverC.checked ? "qq" : "console";
  sheet(`<h2>添加 / 发送方式</h2>
    <div class="section" style="margin:4px 0 8px">添加</div><div class="grid g2"><button type="button" class="btn" data-pk="img">${ic("image")} 图片</button><button type="button" class="btn" data-pk="file">${ic("clip")} 文件</button></div>
    <div class="section" style="margin:18px 0 8px">发到哪里</div><div class="cx-menu" role="radiogroup">
      <button type="button" class="cx-mi" role="radio" data-mode="console" aria-checked="${mode() === "console"}"><span class="cx-mic">${mode() === "console" ? "◉" : "○"}</span><span class="grow"><b>只在控制台</b><small>默认</small></span></button>
      <button type="button" class="cx-mi" role="radio" data-mode="qq" aria-checked="${mode() === "qq"}"><span class="cx-mic">${mode() === "qq" ? "◉" : "○"}</span><span class="grow"><b>控制台 + 同时发到 QQ</b><small>星野的回复也会发到 QQ</small></span></button></div>
    ${qqOk ? `<details class="cx-danger" ${mode() === "bot" ? "open" : ""}><summary>危险操作</summary><label class="cx-mi danger"><span class="switch warn"><input type="checkbox" id="cxbot" ${asbot.checked ? "checked" : ""}><i></i></span><span class="grow"><b>以星野身份直发 QQ</b><small>不经过她思考，发送前还会再确认；不能带附件</small></span></label></details>` : ""}
    <button type="button" class="btn primary" data-close style="width:100%;margin-top:16px">好</button>`, (el, close) => {
    el.querySelectorAll("[data-pk]").forEach(b => b.onclick = async () => { if (asbot.checked) return toast("以星野身份直发不支持附件"); await close(true); form.querySelector(`[data-pick=${b.dataset.pk}]`).click(); });
    el.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { if (asbot.checked) { asbot.checked = false; asbot.onchange(); const c = el.querySelector("#cxbot"); if (c) c.checked = false; } deliverC.checked = b.dataset.mode === "qq"; el.querySelectorAll("[data-mode]").forEach(x => { const on = x === b; x.setAttribute("aria-checked", on); x.querySelector(".cx-mic").textContent = on ? "◉" : "○"; }); onChange(); });
    el.querySelector("#cxbot")?.addEventListener("change", e => { asbot.checked = e.target.checked; asbot.onchange(); el.querySelectorAll("[data-mode]").forEach(x => { x.setAttribute("aria-checked", false); x.querySelector(".cx-mic").textContent = "○"; }); });
    el.querySelector("[data-close]").onclick = () => close(true);
  }, "cxcomp");
}
// ---------- 会话列表：整行打开；⋯ 或长按出菜单；返回高亮 + 恢复滚动 ----------
const cxFrom = () => sessionStorage.getItem("cx-from") || "#/sessions";
function cxListWire(lr, list, s) {
  const find = k => list.find(x => x.key === k) || { key: k };
  const filter=lr.querySelector("[data-find-session]");
  const rows=[...lr.querySelectorAll(".cxrow[data-skey]")].map(el=>{
    const item=find(el.dataset.skey);
    return {el,index:[sessName(item),item.key,item.channel,item.model,item.modelProvider,el.closest("details")?.querySelector(".gname")?.textContent].filter(Boolean).join(" ").toLocaleLowerCase()};
  });
  const groups=[...lr.querySelectorAll("details.grp")];
  let openBefore=null;
  filter?.addEventListener("input",()=>{
    const q=filter.value.trim().toLocaleLowerCase();
    if(q && !openBefore)openBefore=new Map(groups.map(x=>[x,x.open]));
    for(const {el,index} of rows)el.hidden=!!q&&!index.includes(q);
    for(const group of groups){
      group.hidden=!!q&&!group.querySelector(".cxrow:not([hidden])");
      if(q&&!group.hidden)group.open=true;
      else if(!q&&openBefore)group.open=openBefore.get(group);
    }
    lr.querySelector("[data-find-empty]").hidden=!q||rows.some(x=>!x.el.hidden);
    if(!q)openBefore=null;
  });
  let lpT = null, fired = false;
  lr.addEventListener("click", e => {
    const mb = e.target.closest("[data-rowmenu]"); if (mb) { e.preventDefault(); e.stopPropagation(); return rowMenu(find(mb.dataset.rowmenu), s); }
    const r = e.target.closest(".cxrow"); if (!r) return;
    if (fired) { e.preventDefault(); fired = false; return; }
    sessionStorage.setItem("cx-listy", String(scrollY));
  });
  const cancelHold = () => {
    clearTimeout(lpT); lpT = null;
    removeEventListener("scroll", cancelHold, true);
  };
  lr.addEventListener("pointerdown", e => {
    cancelHold(); fired = false;
    const r = e.target.closest(".cxrow");
    if (!r || e.target.closest("button")) return;
    addEventListener("scroll", cancelHold, { capture: true, passive: true });
    lpT = setTimeout(() => {
      cancelHold();
      if (!r.isConnected) return;
      fired = true; rowMenu(find(r.dataset.skey), s);
    }, 450);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(t => lr.addEventListener(t, cancelHold));
  lr.addEventListener("contextmenu", e => { if (e.target.closest(".cxrow")) e.preventDefault(); });
}
function rowMenu(x, s) {
  const gname = GROUPS.find(g => g.id === groupOf(x))?.name || "未分组";
  sheet(`<h2>${esc(sessName(x))}</h2><div class="cx-menu">
    ${cxItem("open", ic("chat"), "打开会话")}
    ${cxItem("rename", ic("pencil"), "改名")}
    ${cxItem("pin", ic("pin"), x.pinned ? "取消置顶" : "置顶")}
    ${cxItem("group", "▤", "移到分组", "现在：" + gname)}
    ${cxItem("tune", ic("tune"), "模型和思考")}</div>`, (el, close) => {
    el.addEventListener("click", async e => {
      const b = e.target.closest("[data-m]"); if (!b) return; const k = b.dataset.m; await close(true);
      const href = "#/sessions/" + encodeURIComponent(x.key);
      if (k === "open") { sessionStorage.setItem("cx-listy", String(scrollY)); location.hash = href; return; }
      if (k === "rename") return cxRename(x, () => route());
      if (k === "pin") { if (await act(() => api.patch(x.key, { pinned: !x.pinned }), x.pinned ? "已取消置顶" : "已置顶")) route(); return; }
      if (k === "group") return cxGroupPick(x, () => route());
      if (k === "tune") return openSessionModels(x, s.defaults);
    });
  }, "rowmenu");
}
// 聊天页：隐藏底部 tab 栏；记录进入聊天前的来源，返回回到那里
let cxPrev = location.hash;
const cxMode = () => document.documentElement.classList.toggle("cx-chat", /^#\/sessions\/./.test(location.hash));
addEventListener("hashchange", () => { const h = location.hash; if (/^#\/sessions\/./.test(h) && !/^#\/sessions\/./.test(cxPrev)) sessionStorage.setItem("cx-from", cxPrev && cxPrev !== "#" ? cxPrev : "#/sessions"); cxPrev = h; cxMode(); });
cxMode();

const CUR = { CNY: "¥", USD: "$", EUR: "€" };
const SUMZH = { Granted: "赠送", "Topped up": "充值", Balance: "余额", Used: "已用", Remaining: "剩余" };
const trSum = x => x.replace(/^(Granted|Topped up|Balance|Used|Remaining)/i, m => SUMZH[Object.keys(SUMZH).find(k => k.toLowerCase() === m.toLowerCase())] || m);
const winLabel = l => String(l || "用量").replace(/^(\d+)\s*h$/i, "$1 小时").replace(/^week(ly)?$/i, "本周").replace(/^month(ly)?$/i, "本月").replace(/^day|daily$/i, "今日");
// 统一的额度卡片：表头 / 主指标 / 进度条或基线 / 次要信息
// 线路状态卡片（API.md v2.4 补充 + v2.5，接口 /api/link）。规则：无统计时不把流量显示成 0；连接数含探测/回落、来源 IP 数都不是在线用户；可见文字里不出现敏感词
const scrub = t => String(t ?? "").replace(/hosino-wg-status|vpn|翻墙|代理|proxy|xray|wireguard|vless|reality|\bwg\b|wg-|hysteria2-temp|hysteria/gi, "线路");
// HOSINO-LINK-REAL-STATUS v1 线路卡片渲染（可在 Node 测试；app.js 需保持同步）

function dash(v) { return v === undefined || v === null || v === "" ? "—" : v; }

function sessionDisplay(inst) {
  const s = inst?.sessions || {};
  if (inst?.transport === "udp") {
    return { value: "不可检测", unit: "", note: s.note || "UDP 会话无法从本机 TCP 统计推断，不是 0" };
  }
  if (s.available === false || s.connections == null) {
    return { value: "—", unit: "", note: s.note || "连接数未知，不是 0" };
  }
  return { value: String(s.connections), unit: " 条", note: s.note || "当前 TCP ESTABLISHED（含探测/回落），不等于在线用户数" };
}

function trafficDisplay(inst) {
  const t = inst?.traffic || {};
  if (!t.available || t.rxBytes == null) {
    return { value: "未采集", note: t.note || "没有分线路流量统计，不是 0" };
  }
  return { value: "累计", note: t.note, rxBytes: t.rxBytes, txBytes: t.txBytes, source: t.source };
}

function reachabilityDisplay(r) {
  const d = r || {};
  if (!d.configured || d.status === "unconfigured") {
    return { label: "未配置", tone: "warn", note: d.message || "未配置大陆探测源，无法判断国内是否可达。" };
  }
  return { label: d.verdict || d.status || "未知", tone: "warn", note: d.message || "" };
}

function renderReachability(r, { esc, fmtTime }, historyAvailable = false) {
  if (!r?.directions) {
    const reach = reachabilityDisplay(r);
    return `<div class="ln reach"><div class="ln-top"><span class="link-dot ${reach.tone === "ok" ? "on" : "idle"}"></span><div class="grow"><b>大陆可达性</b><div class="faint" style="font-size:12.5px">${esc(reach.label)} · ${esc(reach.note)}</div></div></div></div>`;
  }

  const states = new Map([
    ["reachable", ["可达", "on"]],
    ["timeout", ["超时", "idle"]],
    ["error", ["探测失败", "off"]],
    ["stale", ["数据过期", "idle"]],
    ["unconfigured", ["未配置", "idle"]],
    ["pending", ["待采样", "idle"]],
  ]);
  const row = (name, result = {}) => {
    const { status, delayMs, sampledAt, httpStatus } = result ?? {};
    const [label, tone] = states.get(status ?? "pending") || ["未知", "idle"];
    const details = [label];
    if (Number.isFinite(delayMs) && delayMs >= 0) details.push(`${Math.round(delayMs)} ms`);
    if (Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599) details.push(`HTTP ${httpStatus}`);
    const time = Number.isFinite(sampledAt) && sampledAt > 0 ? fmtTime(sampledAt) : "";
    if (time) details.push(`采样于 ${time}`);
    return `<div class="ln-top"><span class="link-dot ${tone}" aria-hidden="true"></span><div class="grow"><b>${esc(name)}</b><div class="faint" style="font-size:12.5px">${esc(details.join(" · "))}</div></div></div>`;
  };
  const historyButton = historyAvailable ? '<button type="button" class="btn" data-link-history>24 小时历史</button>' : "";
  return `<div class="ln reach"><div class="link-h"><b class="grow">探测端 ↔ 本机</b>${historyButton}</div>${row("探测端 → 本机", r.directions.beijingToLosAngeles)}${row("本机 → 探测端", r.directions.losAngelesToBeijing)}</div>`;
}

function renderLinkCard(d, h, historyAvailable = false) {
  const esc = h.esc, scrub = h.scrub, pill = h.pill, ic = h.ic, bytes = h.bytes, fmtTime = h.fmtTime;
  d = d || {};
  const instances = Array.isArray(d.instances) ? d.instances : null;
  const { xray: main = null, wg: bakArr, wireguard: bakOld } = d;
  const xr = main, cf = xr?.config || {}, svcs = Array.isArray(d.services) ? d.services : [];
  const has = v => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length);
  const baks = Array.isArray(bakArr) ? bakArr : (bakOld?.interfaces || []).map(i => ({ name: i.name, port: i.listenPort, online: true, peerOnline: (i.peers || []).some(p => p.online) }));
  const xOn = xr ? (xr.active === true || xr.active === "active" ? true : xr.active === false || /fail|dead|inactive/.test(xr.active || "") ? false : null) : null;
  const instDown = instances && instances.length ? instances.every(i => i.service && i.service.running === false) : false;
  const allDown = d.__fail || (!xr && !baks.length && !svcs.length && !(instances && instances.length)) || instDown && !xr;
  const bakBad = (instances || []).some(i => i.role === "backup" && i.service && i.service.running === false) || baks.some(w => w.online === false);
  const overall = allDown ? ["连不上", "bad"] : xOn === false ? ["主线路停了", "bad"] : bakBad ? ["部分异常", "warn"] : d.error ? ["部分数据缺失", "warn"] : ["运行中", "ok"];
  const errBox = d.error ? `<div class="link-err">⚠️ ${allDown ? "暂时拿不到线路状态" : "有一部分信息没取到"}<details class="xy-raw-error"><summary>原始说明</summary><code>${esc(scrub(String(d.error)))}</code></details></div>` : "";
  const head = sub => `<div class="link-h"><div class="avatar">${ic("shield")}</div><div class="grow"><b>线路状态</b><div class="faint" style="font-size:13px">${sub}</div></div>${pill(overall[0], overall[1], overall[1] === "ok")}</div>`;
  const reachHtml = renderReachability(d.reachability, { esc, fmtTime }, historyAvailable);
  if (allDown && !instances) return `<div class="card link">${head("先别担心，可能只是查询超时，过一会儿会自动再看")}${d.reachability?.directions ? reachHtml : ""}${errBox}</div>`;
  const up = s => { if (!has(s)) return null; const dd = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return dd ? `${dd} 天 ${hh} 小时` : hh ? `${hh} 小时 ${m} 分` : `${m} 分钟`; };
  const kv = (k, v, mono) => has(v) ? `<dt>${k}</dt><dd${mono ? ' class="mono"' : ""}>${v}</dd>` : "";
  const list = a => Array.isArray(a) ? a.map(x => esc(scrub(typeof x === "object" ? x.tag || JSON.stringify(x) : x))).join("、") : esc(scrub(a));

  const renderInst = inst => {
    const running = inst.service?.running === true;
    const listenOk = inst.listen?.state === "listening";
    const sess = sessionDisplay(inst);
    const traf = trafficDisplay(inst);
    const srcN = inst.sessions?.uniqueRemoteAddrs;
    const srcHtml = inst.transport === "tcp"
      ? `<div class="link-m"><h3>不同来源 IP（含探测）</h3><div class="big tnum">${srcN == null ? "—" : esc(String(srcN))}<small> 个</small></div><div class="faint" style="font-size:12px">只是来源地址的数量，不等于在线人数</div></div>`
      : `<div class="link-m"><h3>会话数</h3><div class="big">${esc(sess.value)}</div><div class="faint" style="font-size:12px">${esc(sess.note)}</div></div>`;
    const listenTxt = listenOk ? `${inst.listen.proto.toUpperCase()} ${inst.port} 在听` : inst.port ? `${inst.listen?.proto?.toUpperCase() || ""} ${inst.port} 未在听` : "监听未知";
    const runTxt = running ? "服务在运行" : inst.service?.running === false ? "服务没在运行" : "服务状态未知";
    const wgTxt = inst.wireguard ? (inst.wireguard.peerOnline ? "有设备握手" : inst.wireguard.online ? "在线 · 暂无设备握手" : "") : "";
    const trafTxt = traf.value === "累计" && bytes
      ? `收 ${bytes(traf.rxBytes)} / 发 ${bytes(traf.txBytes)}（累计，不是当前速度）`
      : traf.value;
    return `<div class="ln inst">
      <div class="ln-top"><span class="link-dot big ${running && listenOk ? "on" : running ? "idle" : "off"}"></span><div class="grow"><b>${esc(inst.label)}</b><div class="faint" style="font-size:12.5px">${[runTxt, listenTxt, wgTxt].filter(Boolean).map(esc).join(" · ")}</div></div></div>
      <div class="grid g2 ln-stats">
        <div class="link-m"><h3>${inst.transport === "tcp" ? "当前 TCP 连接（含探测）" : "当前连接"}</h3><div class="big tnum">${esc(sess.value)}<small>${esc(sess.unit)}</small></div><div class="faint" style="font-size:12px">${esc(sess.note)}</div></div>
        ${srcHtml}
      </div>
      <dl class="kv ln-kv">${kv("流量", trafTxt)}${kv("采样时间", inst.sampledAt ? esc(fmtTime(inst.sampledAt)) : null)}${has(inst.uptimeSec) ? kv("已运行", up(inst.uptimeSec)) : ""}${kv("启动于", inst.service?.since ? esc(fmtTime(inst.service.since)) : null)}</dl>
    </div>`;
  };

  let mainHtml;
  if (instances && instances.length) {
    mainHtml = instances.map(renderInst).join("");
  } else {
    const port = xr?.port ?? cf.port;
    mainHtml = xr ? `<div class="ln">
      <div class="ln-top"><span class="link-dot big ${xOn ? "on" : xOn === false ? "off" : ""}"></span><div class="grow"><b>主线路</b><div class="faint" style="font-size:12.5px">${[xOn ? "运行中" : xOn === false ? "没在运行" : "状态未知", xr.sub && xr.sub !== "running" ? xr.sub : "", has(port) ? "端口 " + port : "", xr.version ? "v" + String(xr.version).replace(/^v/i, "") : ""].filter(Boolean).map(esc).join(" · ")}</div></div></div>
      <div class="grid g2 ln-stats">
        <div class="link-m"><h3>当前连接（含探测）</h3><div class="big tnum">${xr.connections ?? "—"}<small> 条</small></div><div class="faint" style="font-size:12px">${esc(xr.note || "连接数含探测/回落，不等于用户数")}</div></div>
        <div class="link-m"><h3>不同来源 IP（含探测）</h3><div class="big tnum">${xr.uniqueClients ?? "—"}<small> 个</small></div><div class="faint" style="font-size:12px">只是来源地址的数量，不等于在线人数</div></div>
      </div>
    </div>` : `<div class="link-m"><h3>主线路</h3><div class="big">—</div><div class="faint" style="font-size:12.5px">这次没取到主线路的数据</div></div>`;
  }

  const leftoverBaks = instances ? [] : baks;
  const bakHtml = leftoverBaks.length ? `<div class="bak-row"><span class="faint" style="font-size:12.5px">备用线路</span>${leftoverBaks.map((w, i) => { const st = w.online === false ? ["off", "离线"] : w.peerOnline ? ["on", "在线"] : w.online ? ["idle", "在线 · 暂无设备握手"] : ["", "未知"]; const name = w.label || (i === 0 ? "LA" : "手机"); return `<span class="bak-chip" title="${esc(name + (w.port ? " · 端口 " + w.port : ""))}"><span class="link-dot ${st[0]}"></span>${esc(name)}<span class="faint">${st[1]}</span></span>`; }).join("")}</div>` : "";
  const sampled = d.ts ? "更新于 " + fmtTime(d.ts) : "线路状态";
  return `<div class="card link">${head(sampled)}${mainHtml}${reachHtml}${bakHtml}${errBox}</div>`;
}


function linkCard(d, historyAvailable) {
  // HOSINO-LINK-REAL-STATUS v1：与 link-card.mjs 同步
  return renderLinkCard(d, { esc, scrub, pill, ic, bytes, fmtTime }, historyAvailable);
}

const fmtSgtHm = t => {
  const ms = toMs(t); if (!ms || isNaN(ms)) return "";
  const opt = { timeZone: "Asia/Singapore", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false };
  const parts = new Intl.DateTimeFormat("en-GB", opt).formatToParts(new Date(ms));
  const now = new Intl.DateTimeFormat("en-GB", opt).formatToParts(new Date());
  const g = (list, typ) => list.find(p => p.type === typ)?.value;
  const hm = `${g(parts, "hour")}:${g(parts, "minute")}`;
  const same = ["year", "month", "day"].every(k => g(parts, k) === g(now, k));
  return same ? hm : `${Number(g(parts, "month"))}月${Number(g(parts, "day"))}日 ${hm}`;
};
const CX_UNAVAIL = { "missing-auth": "未登录", "auth-failed": "鉴权失败" };
const usageOmitted = p => {
  const bal = (p.billing || []).find(b => b.type === "balance");
  return !!(bal && /^prepaid balance$/i.test(String(bal.label || "").trim())) || /omitted/i.test(p.summary || "");
};
const cooldownResetAt = (model, usage) => {
  for (const v of [model.cooldownUntil, model.unavailableUntil, model.resetAt, model.resetsAt, model.reset_at, model.resets_at]) {
    if (toMs(v)) return v;
  }
  const providers = asArr(usage?.providers ?? usage?.usage ?? usage);
  const row = providers.find(p => p && p.provider === model.provider);
  const wins = row?.windows || [];
  const hit = wins.find(w => /168h/i.test(w.label || w.window || "")) || wins.find(w => +(w.usedPercent ?? w.percent) >= 99) || wins.find(w => toMs(w.resetAt || w.resetsAt));
  return hit?.resetAt || hit?.resetsAt || row?.resetAt || row?.cooldownUntil || null;
};
function cxModelUnavail(x, usage) {
  if (x.available !== false) return { pill: "", line: "" };
  const reason = x.unavailableReason || x.reason || "";
  if (reason === "cooldown") {
    const hm = fmtSgtHm(cooldownResetAt(x, usage));
    const line = hm ? `订阅额度用完，${hm} 恢复` : "订阅额度用完，稍后自动恢复";
    return { pill: pill("额度用完", "warn"), line: `<div class="d cx-cd">${esc(line)}</div>` };
  }
  return { pill: pill(CX_UNAVAIL[reason] || "不可用", "warn"), line: "" };
}
function usageCard(p) {
  const name = p.displayName || p.provider || p.id;
  const wins = (p.windows || []).filter(w => (w.usedPercent ?? w.percent) != null && Number.isFinite(+(w.usedPercent ?? w.percent)) && +(w.usedPercent ?? w.percent)>=0).sort((a, b) => +(b.usedPercent ?? b.percent) - +(a.usedPercent ?? a.percent));
  const fp = v => v < 10 ? String(Math.round(v * 10) / 10) : String(Math.round(v));
  const bal = (p.billing || []).find(b => b.type === "balance");
  const parts = (p.summary || "").split("·").map(x => x.trim()).filter(Boolean);
  const omitted = usageOmitted(p);
  let tag, metric, bar, sub, extra = "", cls = "";
  if (wins.length) {
    const w = wins[0], used = +(w.usedPercent ?? w.percent);
    tag = pill(winLabel(w.label || w.window), barCls(used) === "bad" ? "bad" : barCls(used) === "warn" ? "warn" : "ac");
    metric = `<div class="big tnum">${fp(Math.max(0,100-used))}<small>% 剩余</small></div>`;
    bar = `<div class="bar ${barCls(used)}"><i style="width:${Math.max(0,Math.min(100,100-used))}%"></i></div>`;
    const sum = omitted ? "" : (p.summary ? `<span class="uc-sum">${esc(p.summary)}</span>` : "");
    sub = [w.resetAt ? `${until(w.resetAt)}重置` : "", sum].filter(Boolean).join("<br>") || "用量窗口";
    extra = wins.slice(1).map(x => { const u2 = +(x.usedPercent ?? x.percent); return `<div class="uc-mini"><span>${esc(winLabel(x.label || x.window))}</span><div class="bar thin ${barCls(u2)}"><i style="width:${Math.max(0,Math.min(100,100-u2))}%"></i></div><b class="tnum">剩 ${fp(Math.max(0,100-u2))}%</b>${x.resetAt ? `<i class="uc-rs">${until(x.resetAt)}重置</i>` : ""}</div>`; }).join("");
  } else if (bal && omitted) {
    const amt = +bal.amount || 0, sym = CUR[bal.unit] || "";
    const money = sym ? `${sym}${amt.toFixed(2)}` : `${amt.toFixed(2)}${bal.unit ? " " + bal.unit : ""}`;
    tag = pill("订阅");
    metric = `<div class="big">${esc(p.plan || "—")}</div>`;
    bar = `<div class="uc-base"></div>`;
    sub = `订阅内含用量网关没给出来 · 预付余额 ${esc(money)}`;
  } else if (bal) {
    const amt = +bal.amount || 0, sym = CUR[bal.unit] || "", empty = amt <= 0;
    cls = empty ? "uc-empty" : "";
    tag = pill(empty ? "余额已用完" : "余额", empty ? "" : "ok");
    metric = `<div class="big tnum">${sym ? `<span class="uc-sym">${esc(sym)}</span>` : ""}${esc(amt.toFixed(2))}<small>${sym ? esc(bal.unit) : esc(bal.unit || "")}</small></div>`;
    bar = `<div class="uc-base"></div>`;
    const rest = parts.filter(x => !/^balance/i.test(x)).map(trSum);
    sub = empty ? (rest.length ? rest.map(esc).join(" · ") + " · " : "") + "需要时记得去充值哦" : rest.length ? rest.map(esc).join(" · ") : "按量计费";
  } else {
    cls = "uc-empty"; tag = pill("未知");
    metric = `<div class="big">—</div>`; bar = `<div class="uc-base"></div>`;
    sub = p.summary && !/omitted/i.test(p.summary) ? esc(p.summary) : "暂无额度信息";
  }
  return `<div class="card uc ${cls}" data-uc="${esc(p.provider || "")}"><div class="uc-head"><b>${esc(name)}</b>${p.plan && String(p.plan).toLowerCase() !== String(name).toLowerCase() ? pill(p.plan) : ""}${tag}</div>${metric}${bar}<div class="uc-sub">${sub}</div>${extra}${p.error ? `<div class="uc-sub" style="color:var(--bad)">${esc(p.error)}</div>` : ""}</div>`;
}
// 2026.11.10.1：OpenAI 官方 API（按量计费）卡片。接口：openai-api-usage/API.md。数据来自 /api/usage 里 provider="openai-api" 的条目；
// 只有 /api/usage 里没有这一条时才单独请求一次 /api/usage/openai-api（404 就不显示）。官方没有余额接口，不显示余额。
const OA_ID = "openai-api";
// token 用中文单位：<1 万原样；万；亿
const zhN = n => { n = +n; if (!Number.isFinite(n)) return "—"; const a = Math.abs(n), t = (v, d) => String(+v.toFixed(d)); return a >= 1e8 ? t(n / 1e8, 2) + " 亿" : a >= 1e4 ? (a >= 1e5 ? String(Math.round(n / 1e4)) : t(n / 1e4, 1)) + " 万" : String(Math.round(n)); };
// 金额：小额不四舍五入成 $0.00，保留 3 位有效数字（$0.000247）
const oaUsd = v => { v = +v; if (!Number.isFinite(v)) return "—"; if (v === 0) return "$0"; const a = Math.abs(v); if (a < 1e-6) return "<$0.000001"; if (a >= 100) return "$" + v.toFixed(2); const d = a >= 1 ? 3 : Math.min(8, Math.ceil(-Math.log10(a)) + 2); return "$" + String(+v.toFixed(d)); };
const oaPct = (a, b) => b > 0 ? Math.round(a / b * 1000) / 10 : null;
const oaDay = s => String(s || "").slice(5).replace("-", "/");
// 2026.11.10.2：今日按后端给的 today.timezone 统计；Asia/Singapore 显示「新加坡时间」，其它原样，缺省是旧后端（UTC）
const oaTz = tz => !tz || /^(utc|etc\/utc|gmt)$/i.test(tz) ? "UTC" : tz === "Asia/Singapore" ? "新加坡时间" : String(tz);
// 柱图的日桶是 UTC 日：高亮当前 UTC 日（今日按新加坡时间时，日期可能和 today.date 不同）
const oaUtcDay = (p, td) => /^\d{4}-\d{2}-\d{2}/.test(p.period?.end || "") ? p.period.end.slice(0, 10) : oaTz(td?.timezone) === "UTC" ? td?.date : (p.fetchedAt ? new Date(p.fetchedAt).toISOString().slice(0, 10) : td?.date);
function oaChart(daily, todayDate, label) {
  const ds = (daily || []).filter(d => d && /^\d{4}-\d{2}-\d{2}/.test(d.date || ""));
  if (!ds.length) return `<div class="oa-chart oa-chart-empty faint">本月还没有按天的数据</div>`;
  // 按整月排槽位（没数据的日子是空槽），天数少时柱子也不会被拉成大色块
  const ym = /^\d{4}-\d{2}$/.test(label || "") ? label : ds[0].date.slice(0, 7), [yy, mm] = ym.split("-").map(Number);
  const n = Math.max(28, new Date(Date.UTC(yy, mm, 0)).getUTCDate() || 31), by = {};
  for (const d of ds) if (d.date.startsWith(ym)) by[+d.date.slice(8, 10)] = d;
  const val = d => +(d?.tokens?.total ?? 0), max = Math.max(1, ...ds.map(val)), W = 10, H = 52;
  let bars = "";
  for (let i = 1; i <= n; i++) { const d = by[i]; if (!d) { bars += `<rect x="${(i - 1) * W + 2}" y="${H - 1}" width="${W - 4}" height="1" class="zero"></rect>`; continue; }
    const v = val(d), h = v > 0 ? Math.max(2, v / max * (H - 4)) : 1, tip = `${d.date}（UTC）· ${zhN(v)} tokens · ${d.tokens?.requests ?? 0} 次请求`; // TODO 每日花费：后端会挪到新字段，名字定了再加
    bars += `<rect x="${(i - 1) * W + 2}" y="${(H - h).toFixed(2)}" width="${W - 4}" height="${h.toFixed(2)}" rx="1.5" class="${d.date === todayDate ? "on" : v > 0 ? "" : "zero"}"><title>${esc(tip)}</title></rect>`; }
  return `<div class="oa-chart"><div class="oa-ch-h"><span>每天 tokens</span><span class="faint">单日最高 ${zhN(max)}</span></div>
    <svg viewBox="0 0 ${n * W} ${H}" preserveAspectRatio="none" role="img" aria-label="本月每天 token 用量，有数据 ${ds.length} 天">${bars}</svg>
    <div class="oa-ch-x faint"><span>${esc(oaDay(ym + "-01"))}</span>${ds.some(d => d.date === todayDate) ? `<span class="oa-lg"><i></i>今天（UTC）</span>` : ""}<span>${esc(oaDay(ym + "-" + String(n).padStart(2, "0")))}</span></div></div>`;
}
function oaModels(models) {
  const ms = (models || []).filter(m => m && m.model).slice(0, 5);
  if (!ms.length) return "";
  return `<div class="oa-models"><div class="oa-ch-h"><span>用得最多的模型</span></div>${ms.map(m => { const nm = scrub(m.model); const img = m.kind === "images";
    const right = img ? `${zhN(m.images ?? 0)} 张 · ${m.requests ?? 0} 次` : `${zhN(m.total ?? 0)} tokens · ${m.requests ?? 0} 次`;
    return `<div class="oa-m"><span class="oa-mn" title="${esc(nm)}">${esc(nm)}</span>${img ? `<span class="pill">图像</span>` : ""}<span class="oa-mv tnum">${esc(right)}</span></div>`; }).join("")}</div>`;
}
function oaCard(p) {
  p = p || {};
  const name = esc(p.displayName || "OpenAI 官方 API");
  const head = (extra = "") => `<div class="oa-head"><span class="oa-ic" aria-hidden="true">⚡</span><b>${name}</b><span class="oa-badge">${esc(p.plan || "按量计费")}</span>${extra}</div>`;
  if (p.error || !p.tokens) {
    const msg = p.error ? scrub(p.error) : "后台没有返回用量数据";
    return `<div class="card uc oa oa-off" data-oa="error">${head()}
      <div class="oa-offbig">暂不可用</div>
      <div class="oa-err">${esc(msg)}</div>
      <div class="faint oa-foot">后台每 2 分钟最多重新查一次，过会儿刷新看看。${p.fetchedAt ? "上次尝试 " + esc(cxSgt(p.fetchedAt)) : ""}</div></div>`;
  }
  const T = p.tokens || {}, td = p.today || null, tt = td?.tokens || {};
  const spend = (p.billing || []).find(b => b && b.type === "spend");
  const used = spend ? +spend.used || 0 : null;
  const cache = oaPct(+T.cachedInput || 0, +T.input || 0), tCache = oaPct(+tt.cachedInput || 0, +tt.input || 0);
  const imgs = +(p.images?.images ?? 0);
  const lagHint = used === 0 && (T.total || T.requests) ? "本月已经有用量，但花费还是 $0：费用通常晚 1–2 天才出账，不是没扣钱。" : "OpenAI 的费用数据有延迟，通常 1–2 天后才出账，之后还可能被修正。token 和请求次数比花费更及时。";
  const month = p.period?.label ? esc(p.period.label) : "本月";
  return `<div class="card uc oa" data-oa="ok">${head()}
    <div class="oa-today"><div class="oa-k">今日<span class="faint">（${esc(scrub(oaTz(td?.timezone)))}${td?.date ? " " + esc(oaDay(td.date)) : ""}）</span></div>
      <div class="oa-hero"><div class="oa-st"><b class="tnum">${td ? zhN(tt.requests ?? 0) : "0"}</b><small>次请求</small></div><div class="oa-st"><b class="tnum">${td ? zhN(tt.total ?? 0) : "0"}</b><small>tokens</small></div></div>
      <div class="oa-sub faint">${td ? [`输入 ${zhN(tt.input ?? 0)}`, `输出 ${zhN(tt.output ?? 0)}`, tCache != null ? `缓存 ${tCache}%` : "", td.spendUsd != null && Number.isFinite(+td.spendUsd) ? `花费 ${oaUsd(td.spendUsd)}` : ""].filter(Boolean).map(x => `<span class="oa-nw">${esc(x)}</span>`).join(" · ") : "今天还没有记录"}</div></div>
    <div class="oa-month"><div class="oa-k">本月 <span class="faint">（UTC 自然月 ${month}）</span></div>
      <div class="oa-grid">
        <div class="oa-cell"><span>请求</span><b class="tnum">${zhN(T.requests ?? 0)}<small> 次</small></b></div>
        <div class="oa-cell"><span>tokens</span><b class="tnum">${zhN(T.total ?? 0)}</b><i class="faint"><span class="oa-nw">输入 ${esc(zhN(T.input ?? 0))}</span> · <span class="oa-nw">输出 ${esc(zhN(T.output ?? 0))}</span></i></div>
        <div class="oa-cell"><span>缓存命中</span><b class="tnum">${cache != null ? cache + "<small>%</small>" : "—"}</b><i class="faint"><span class="oa-nw">${esc(zhN(T.cachedInput ?? 0))} /</span> <span class="oa-nw">${esc(zhN(T.input ?? 0))} 输入</span></i>${cache != null ? `<div class="bar thin"><i style="width:${Math.min(100, cache)}%"></i></div>` : ""}</div>
        <div class="oa-cell oa-spend"><span>花费</span><b class="tnum">${used == null ? "—" : esc(oaUsd(used))}</b><details class="oa-lag"><summary title="${esc(lagHint)}">费用有延迟</summary><p>${esc(lagHint)}</p></details></div>
      </div>${imgs ? `<div class="oa-sub faint">图像 ${esc(zhN(imgs))} 张 · ${esc(String(p.images?.requests ?? 0))} 次请求</div>` : ""}</div>
    <div class="oa-side">${oaChart(p.daily, oaUtcDay(p, td), p.period?.label)}${oaModels(p.models)}</div>
    <div class="faint oa-foot">${p.fetchedAt ? "数据取自 " + esc(cxSgt(p.fetchedAt)) + " · " : ""}按 UTC 自然月统计 · 按量计费，没有余额</div></div>`;
}
// 模型 ping（model-ping/FRONTEND-SPEC.md）：只在点击时发；等待期间按钮转圈、可再点取消，不挡其他操作
const CX_DEFRT = new Set(["openclaw", "pi"]);
const CX_PINGERR = { unknown_model: "网关里没有配置这个模型", rate_limited: "同一个模型 10 秒内只能测一次", busy: "同时最多测 2 个，稍等再点", cancelled: "已取消", client_timeout: "等了 75 秒还没回来，算超时" };
const cxSgt = at => { try { return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(at)) + "（新加坡）"; } catch { return ""; } };
function cxPingHtml(r) {
  const ref=r.modelRef;
  const st = r.status || (r.ok ? "ok" : "error"), ok = st === "ok", sec = r.latencyMs != null ? (r.latencyMs / 1000).toFixed(1) + " 秒" : "";
  return `<div class="cx-pst ${st}"><i class="cx-dot"></i><b>${ok ? `通 · ${sec}` : st === "timeout" ? `超时${sec ? " · " + sec : ""}${r.error ? " · " + esc(r.error) : ""}` : `不通 · ${esc(r.error || "未知错误")}`}</b></div>
  ${xyChat.modelCheck(r,ref)}

  ${r.warnMessage ? `<div class="cx-pfb">${esc(scrub(r.warnMessage))}</div>` : ""}
  ${r.note ? `<div class="faint cx-note">${esc(scrub(r.note))}</div>` : ""}
  ${r.replyPreview != null && r.replyPreview !== "" ? `<div class="cx-pkv"><span>回复</span><code class="cx-prep">${esc(String(r.replyPreview).slice(0, 200))}</code></div>` : ""}
  <div class="cx-pmeta">${[r.mode === "runtime" ? "runtime（走运行时）" : r.mode === "raw" ? "raw（裸调模型）" : r.mode, r.runtime, r.modelLatencyMs != null ? "模型 " + (r.modelLatencyMs / 1000).toFixed(1) + " 秒" : "", r.usage ? `用量 ${r.usage.input ?? "?"}/${r.usage.output ?? "?"}` : "", r.stage ? "失败阶段 " + r.stage : "", r.at ? cxSgt(r.at) : ""].filter(Boolean).map(esc).join(" · ")}</div>`;
}
let cxPingN = 0; const cxPingWait = async () => { while (cxPingN >= 2) await new Promise(r => setTimeout(r, 300)); cxPingN++; };
function cxPingWire(v) {
  if (v._cxPing) return; v._cxPing = 1;
  modelCollapse.restore(v);
  const live = new Map();
  v.addEventListener("click", async e => {
    const res = e.target.closest(".cx-pres"); if (res && !e.target.closest("button")) { res.classList.toggle("cx-fold"); return; }
    const b = e.target.closest("[data-ping]"); if (!b) return; const ref = b.dataset.ping, box = v.querySelector(`[data-pres="${CSS.escape(ref)}"]`);
    if (live.has(ref)) { live.get(ref).abort(); return; }
    const ac = new AbortController(); live.set(ref, ac); const t0 = Date.now();
    b.classList.add("busy"); b.textContent = "取消"; b.setAttribute("aria-busy", "true"); box.hidden = false; box.classList.remove("cx-fold");
    const tick = () => { box.innerHTML = `<div class="cx-pst wait"><span class="cx-spin" aria-hidden="true"></span><b>正在测… ${Math.floor((Date.now() - t0) / 1000)} 秒</b><span class="faint">CLI 模型最长要 60 秒，可以先去做别的；再点按钮可取消</span></div>`; };
    if (cxPingN >= 2) box.innerHTML = `<div class="cx-pst wait"><span class="cx-spin" aria-hidden="true"></span><b>排队中…</b><span class="faint">同时最多测 2 个</span></div>`;
    let iv = null; let got = false;
    try { await cxPingWait(); got = true; if (ac.signal.aborted) throw Object.assign(new Error("已取消"), { code: "cancelled" });
      tick(); iv = setInterval(() => box.isConnected ? tick() : clearInterval(iv), 1000);
      const r = await api.modelPing(ref, ac.signal); clearInterval(iv); box.innerHTML = cxPingHtml(r); }
    catch (x) { clearInterval(iv); box.innerHTML = `<div class="cx-pst ${x.code === "cancelled" ? "" : "error"}"><i class="cx-dot"></i><b>${x.code === "cancelled" ? "已取消" : "没测成：" + esc(CX_PINGERR[x.code] && x.code !== "rate_limited" ? CX_PINGERR[x.code] : x.message || CX_PINGERR[x.code] || "未知错误")}</b></div>`; }
    finally { if (got) cxPingN--; live.delete(ref); b.classList.remove("busy"); b.textContent = "ping"; b.removeAttribute("aria-busy"); }
  });
}
// ---------- 模型管理（模型与用量页，模型列表最下面）----------
// 写操作两步：plan（预览 diff）→ 确认 → apply {planId, confirm:true}。baseHash 随 plan/apply 一起发；
// 409 stale/conflict → 「配置在别处改过，请刷新」+ 刷新按钮；409 restart_required → 独立提示（需要管理员批准重启，什么都没保存）；
// 凭证与登录都走 cred-adapter.js。控制台没有重启按钮，只显示 pendingRestart 标记。
const CX_APPLY = { immediate: ["立即生效", "ok"], reload: ["热更新", "ac"], restart: ["需重启", "bad"], none: ["立即生效", "ok"], hot: ["热更新", "ac"] };
// 每条 diff 的标签：优先 reload.paths[]（path 前缀匹配），其次 diff 自带的 apply
const cxLabelOf = (d, rp) => { const pth = d.path || (d.keys || []).join("."); const hit = (rp || []).filter(x => x.path === pth || pth.startsWith(x.path + ".") || x.path.startsWith(pth + ".")); const rank = { immediate: 0, none: 0, reload: 1, hot: 1, restart: 2 }; return hit.length ? hit.map(x => x.label || x.kind).sort((a, b) => (rank[b] ?? 2) - (rank[a] ?? 2))[0] : d.apply; };
const cxJ = v => v === undefined ? "（无）" : typeof v === "string" ? v : JSON.stringify(v);
function cxDiffHtml(diff, reloadPaths, blocked) {
  if (!diff?.length) return `<div class="faint">没有变化</div>`;
  const bl = (blocked || []).map(String), isBl = pth => bl.some(b => pth === b || pth.startsWith(b + ".") || b.startsWith(pth + "."));
  return `<div class="cx-diff">${diff.map(d => {
    const lab = cxLabelOf(d, reloadPaths), pth = d.path || (d.keys || []).join("."), blk = isBl(pth);
    const tag = (lab && CX_APPLY[lab] ? pill(CX_APPLY[lab][0], CX_APPLY[lab][1]) : "") + (blk ? pill("被拦截", "bad") : "");
    let body;
    if (Array.isArray(d.before) || Array.isArray(d.after)) {
      // 数组按 id（或值本身）逐项对比
      const idOf = x => x && typeof x === "object" ? x.id ?? x.ref ?? JSON.stringify(x) : String(x);
      const bm = new Map((d.before || []).map(x => [idOf(x), x])), am = new Map((d.after || []).map(x => [idOf(x), x]));
      const ids = [...new Set([...bm.keys(), ...am.keys()])];
      body = ids.map(id => { const b = bm.get(id), a = am.get(id); const k = !bm.has(id) ? "add" : !am.has(id) ? "del" : JSON.stringify(b) === JSON.stringify(a) ? "same" : "chg";
        return `<div class="cx-dl ${k}"><span class="mono">${k === "add" ? "＋" : k === "del" ? "－" : k === "chg" ? "～" : "·"} ${esc(id)}</span>${k === "chg" ? `<div class="cx-ba"><s>${esc(cxJ(b))}</s> → <b>${esc(cxJ(a))}</b></div>` : ""}</div>`; }).join("");
      const bo = (d.before || []).map(idOf).join(" › "), ao = (d.after || []).map(idOf).join(" › ");
      if (bo !== ao && ids.every(id => bm.has(id) && am.has(id))) body += `<div class="cx-ba">顺序：<s>${esc(bo)}</s><br>→ <b>${esc(ao)}</b></div>`;
    } else body = `<div class="cx-ba"><s>${esc(cxJ(d.before))}</s> → <b>${esc(cxJ(d.after))}</b></div>`;
    return `<div class="cx-dg${blk ? " cx-blk" : ""}"><div class="cx-dp mono">${esc(d.path || (d.keys || []).join("."))} ${tag}</div>${body}</div>`;
  }).join("")}</div>`;
}
const CX_MERR = { plan_expired: "预览过期了（10 分钟），请重新预览", protected: "这是受保护的设置，不能改", oauth_managed: "这个模型用 OAuth 登录，不能改 key", inline_key: "key 直接写在配置里，控制台不改", quiet_window: "当前处于静默时段，暂不能修改，稍后再试。", not_whitelisted: "这一项不在可改范围内", in_use: "还有地方在用，不能删", order_locked: "这个供应商的账号顺序已锁定，不能调整。", not_ready: "当前网关不支持这个操作。", auth_unsupported: "当前网关不支持这个供应商的网页登录。", invalid_profile_order: "账号列表刚有变化，请刷新后重试。" };
const CX_BLOCK = { restart_required: ["这个改动会让网关重启", "这个改动会让网关重启，需要<b>管理员</b>批准，控制台不做。<b>这次什么都没有保存。</b>"], not_whitelisted: ["这个改动不在控制台能改的范围", "改动落在控制台白名单外（比如 gateway.*、plugins.*），控制台不做，需要的话请找<b>管理员</b>。<b>这次什么都没有保存。</b>"] };
// 409 restart_required / not_whitelisted：没有 planId，只展示 diff（被拦截的路径标红），没有保存按钮
function cxBlocked(code, data) {
  const [t, msg] = CX_BLOCK[code];
  const bp = data?.blockedPaths || [];
  sheet(`<h2>${t}</h2><div class="cx-rr" data-blocked="${esc(code)}">${msg}</div>${bp.length ? `<div class="cx-mmh"><b>被拦截的路径</b></div><ul class="cx-bpl">${bp.map(x => `<li class="mono">${esc(x)}</li>`).join("")}</ul>` : ""}${data?.diff?.length ? `<div class="faint">改前 → 改后（仅供查看，未保存）</div>${cxDiffHtml(data.diff, data.reload?.paths, bp)}` : ""}<button type="button" class="btn" data-close style="width:100%;margin-top:14px;min-height:44px">知道了</button>`, (el, close) => { el.querySelector("[data-close]").onclick = () => close(true); }, "cxblocked");
}
// 写完后网关仍报需要重启等：醒目显示
const cxWarn = w => w && confirmDialog({ title: "⚠ 请立刻告诉管理员", body: `<div class="cx-rr cx-warn">${esc(typeof w === "string" ? w : JSON.stringify(w))}</div>`, ok: "知道了", danger: true });
function cxMErr(x, reload) {
  if (CX_BLOCK[x?.code]) return cxBlocked(x.code, x.data || x);
  if (x?.status === 409 && (!x.code || ["stale", "base_hash_mismatch", "baseHash_mismatch"].includes(x.code))) return cxStale(reload);
  toast(CX_MERR[x?.code] || "没成功：" + (x?.message || "未知错误"));
}
async function cxStale(reload) {
  if (await confirmDialog({ title: "配置在别处改过了", body: "刚才预览之后，模型配置被别人（或别的页面）改过。请刷新后重新操作，这次没有保存。", ok: "刷新" })) reload?.();
}
// 预览 → 确认 → 保存；成功后弹 ping 卡片
async function cxPlanApply(ops, ctx, title) {
  let plan; try { plan = await api.managePlan(ops); } catch (x) { return cxMErr(x, ctx.reload); }
  if (!plan?.planId) return cxBlocked("restart_required", plan); // 保险：没有 planId 绝不给保存按钮
  const all = plan.apply && CX_APPLY[plan.apply] ? `<div>整体：${pill(CX_APPLY[plan.apply][0], CX_APPLY[plan.apply][1])}</div>` : "";
  if (!await confirmDialog({ title: title || "确认这些改动？", body: `<div class="faint">改前 → 改后（保存前会自动备份）</div>${all}${cxDiffHtml(plan.diff, plan.reload?.paths)}`, ok: "确认保存" })) return;
  let r; try { r = await api.manageApply(plan.planId, plan.baseHash || ctx.hash); } catch (x) { return cxMErr(x, ctx.reload); }
  toast("已保存 ✓" + (r?.backupId ? "（已备份）" : ""));
  await ctx.reload();
  if (r?.warning) await cxWarn(r.warning);
  const refs = r?.pingRefs || plan.pingRefs || []; if (refs.length) cxPingCard(refs);
}
// 保存后的「要不要测一下？」卡片：复用 ping 组件，逐个排队（同时最多 2 个、同模型 10 秒一次）
function cxPingCard(refs) {
  sheet(`<h2>要不要测一下？</h2><div class="faint">刚改过的模型，点 ping 测通不通（逐个排队）。</div><div class="list cx-pcard">${refs.map(r => `<div class="row cx-mrow"><div class="grow"><div class="t mono">${esc(r)}</div></div><div class="r"><button type="button" class="btn cx-ping" data-ping="${esc(r)}">ping</button></div></div><div class="cx-pres" data-pres="${esc(r)}" hidden></div>`).join("")}</div><button type="button" class="btn" data-close style="width:100%;margin-top:14px;min-height:44px">关闭</button>`, (el, close) => { el.querySelector("[data-close]").onclick = () => close(); cxPingWire(el, { queue: true }); }, "pingcard");
}
function cxManage(host, models, credentials = () => api.modelAuth()) {
  let ov = null, order = null, auth = null;
  const ctx = { hash: null, reload: async () => { await load(); } };
  const authRow = provider => (auth?.providers || []).find(x => x.provider === provider);
  const profRef = (provider, id) => { const pr = (authRow(provider)?.profiles || []).find(p => p.profileId === id || p.profileRef === id || p.id === id); return pr?.profileRef || id; };
  const load = async () => {
    const refresh = !!ov;
    if (!ov) host.innerHTML = '<div class="skel xy-model-loading"></div>';
    try {
      ov = await api.manage(); ctx.hash = ov.baseHash; order = [...(ov.fallbacks || [])];
      auth = await credentials(refresh).catch(() => null);
      draw();
    } catch (x) {
      if (host.querySelector("#cxaddf")) { toast("模型配置刷新失败，已保留正在填写的内容。"); return; }
      host.innerHTML = `<div class="card muted">模型管理暂时打不开：${esc(x.message)} <button type="button" class="btn sm" data-reload-manage>再试一次</button></div>`;
      host.querySelector("[data-reload-manage]").onclick = load;
    }
  };
  const allRefs = () => (ov.providers || []).flatMap(p => (p.models || []).map(m => m.ref));
  const draw = () => {
    modelCollapse.capture(host);
    const form = host.querySelector("#cxaddf"), draft = form && ["provider", "id", "name", "contextWindow"].map(name => [name, form.querySelector(`[name="${name}"]`)?.value]);
    const prov = ov.providers || [];
    host.innerHTML = `<div class="section">模型管理</div>
      ${ov.logSource && !ov.logSource.complete ? `<div class="hl-need soft" role="status">部分账号的运行异常可能未被记录。${hbLogSummary(ov)}</div>`:""}
      ${ov.pendingRestart ? `<div class="cx-restart" role="status">⚠ 网关有改动在等重启，重启后才完全生效。重启要由<b>管理员</b>批准，控制台不会自己重启。${ov.pendingRestartReason ? `<div class="faint">${esc(ov.pendingRestartReason)}</div>` : ""}</div>` : ""}
      <div class="card cx-mmcard"><div class="cx-mmh"><b>默认模型</b><span class="mono">${esc(ov.primary || "（未设置）")}</span></div>
        <div class="cx-mmh"><b>备用顺序</b><span class="faint">拖动或用 ↑↓ 调整，跨供应商的回退顺序</span></div>
        <ol class="cx-fb" id="cxfb">${order.map((r, i) => `<li class="cx-fbi" data-ref="${esc(r)}" draggable="true"><span class="cx-grip" aria-hidden="true">⠿</span><span class="grow mono">${esc(r)}</span><button type="button" class="btn sm cx-ud" data-up="${i}" aria-label="上移 ${esc(r)}" ${i ? "" : "disabled"}>↑</button><button type="button" class="btn sm cx-ud" data-dn="${i}" aria-label="下移 ${esc(r)}" ${i < order.length - 1 ? "" : "disabled"}>↓</button><button type="button" class="btn sm cx-ud" data-rmfb="${i}" aria-label="移出备用 ${esc(r)}">✕</button></li>`).join("") || `<li class="faint">没有备用模型</li>`}</ol>
        <div class="cx-row2"><select class="select" id="cxfbadd" aria-label="加入备用"><option value="">＋ 加入备用…</option>${allRefs().filter(r => r !== ov.primary && !order.includes(r)).map(r => `<option>${esc(r)}</option>`).join("")}</select>
        <button type="button" class="btn primary" data-saveorder ${JSON.stringify(order) === JSON.stringify(ov.fallbacks || []) ? "disabled" : ""}>保存顺序</button></div></div>
      ${prov.map(p => { const c = p.credential || {}, oauth = c.kind === "oauth" || c.editable === false;
        return `<details class="card cx-prov" data-prov="${esc(p.provider)}" data-model-collapse="${esc("manage:" + p.provider)}">${modelSummary("manage:" + p.provider, p.provider, p.models || [], models)}<div class="mc-body" id="${esc(modelBodyId("manage:" + p.provider))}"><div class="cx-mmh"><b>${esc(p.provider)}</b><span class="faint mono">${esc(p.api || "")}</span></div>
        <div class="cx-cred">${oauth ? `<span>登录方式：OAuth · ${c.present ? pill("已登录", "ok") : pill("未登录", "warn")}</span>${c.note ? `<div class="faint">${esc(c.note)}</div>` : ""}`
          : `<span>API Key：${c.present ? pill("已设置" + (p.keyHint || c.keyHint ? " " + esc(p.keyHint || c.keyHint) : ""), "ok") : pill("未设置", "warn")}</span>${c.target ? `<div class="faint mono">${esc(c.target)}</div>` : ""}<button type="button" class="btn" data-setkey="${esc(p.provider)}">更换 API Key</button>`}</div>
        ${(() => { const typ = { oauth: "OAuth 登录", api_key: "API Key", token: "令牌" }; const st = s => ({ ok: ["正常", "ok"], static: ["已配置", "ok"], valid: ["正常", "ok"], expiring: ["快过期", "warn"], expired: ["已过期", "bad"], missing: ["未配置", ""], error: ["异常", "bad"] }[s] || [s || "未知", ""]); const profs = authRow(p.provider)?.profiles || [];
          return profs.length ? `<div class="cx-accts" data-accts="${esc(p.provider)}"><div class="cx-mmh"><b>账号</b></div>${profs.map(pr => { const ref = pr.profileRef || pr.profileId; const ext = pr.source === "inherited" || pr.source === "external" || pr.source === "cli"; return `<div class="row cx-acct"><div class="grow"><div class="t mono">${esc(pr.profileId || pr.id || "")}</div><div class="d">${esc(typ[pr.type] || pr.type || "")}${ext ? " · 外部管理" : ""}${pr.expiresAt ? " · " + until(pr.expiresAt) + "过期" : ""} ${pill(...st(pr.status))}</div></div>${pr.logoutSupported ? `<button type="button" class="btn danger" data-logout="${esc(p.provider)}" data-pref="${esc(ref)}">退出</button>` : ""}</div>`; }).join("")}</div>` : ""; })()}
        ${cxAuthCap(p, "login") ? `<button type="button" class="btn" data-login="${esc(p.provider)}">${c.present ? "重新登录" : "登录"}</button>` : ""}
        ${cxAuthCap(p, "order") && (p.profiles || []).length > 1 ? `<div class="cx-mmh"><b>账号顺序</b><span class="faint">${p.orderLocked ? "顺序已锁定，不能调整" : "同一供应商内"}</span></div><ol class="cx-fb">${p.profiles.map((id, i) => `<li class="cx-fbi"><span class="grow mono">${esc(typeof id === "string" ? id : id.profileId || id.id || "")}</span><button type="button" class="btn sm cx-ud" data-pup="${esc(p.provider)}" data-i="${i}" ${i && !p.orderLocked ? "" : "disabled"} aria-label="上移">↑</button></li>`).join("")}</ol>` : ""}
        <div class="list">${(p.models || []).map(m => `<div class="row cx-mmrow"><div class="grow"><div class="t">${esc(m.alias || m.name || m.id)} ${m.isPrimary ? pill("默认", "ac") : m.fallbackIndex >= 0 ? pill("备用 " + (m.fallbackIndex + 1)) : ""}</div><div class="d mono">${esc(m.ref)}</div>
          ${m.problem === "missing_in_gateway" ? `<div class="cx-miss">⚠ 网关里没有这个模型 <button type="button" class="btn sm" data-fix="${esc(m.ref)}">一键修复</button></div>` : ""}</div>
          <div class="r">${m.isPrimary ? "" : `<button type="button" class="btn sm cx-ud" data-primary="${esc(m.ref)}">设为默认</button>`}</div></div>`).join("")}</div></div></details>`; }).join("")}
      <details class="card cx-add" data-model-collapse="manage:add"><summary><b>＋ 新增模型</b></summary><form id="cxaddf">
        <label class="field"><span>供应商</span><select class="select" name="provider">${prov.map(p => `<option>${esc(p.provider)}</option>`).join("")}</select></label>
        <label class="field"><span>模型 id</span><input class="input" name="id" required autocomplete="off"></label>
        <label class="field"><span>显示名（可不填）</span><input class="input" name="name" autocomplete="off"></label>
        <label class="field"><span>上下文长度（可不填）</span><input class="input" name="contextWindow" inputmode="numeric" autocomplete="off"></label>
        <button class="btn primary" style="width:100%;min-height:44px">预览并保存</button></form></details>
      <details class="card cx-add" id="cxbk"><summary><b>备份与回滚</b></summary><div id="cxbkl" class="faint">展开后加载…</div></details>`;
    if (draft) for (const [name, value] of draft) {
      const field = host.querySelector(`#cxaddf [name="${name}"]`);
      if (field && value !== undefined && (field.tagName !== "SELECT" || [...field.options].some(o => o.value === value))) field.value = value;
    }
    modelCollapse.restore(host);
    wireDrag();
  };
  const move = (i, j) => { if (j < 0 || j >= order.length) return; const [x] = order.splice(i, 1); order.splice(j, 0, x); draw(); };
  const wireDrag = () => {
    const ol = host.querySelector("#cxfb"); if (!ol) return; let from = null;
    ol.addEventListener("dragstart", e => { const li = e.target.closest("[data-ref]"); from = [...ol.children].indexOf(li); e.dataTransfer.effectAllowed = "move"; });
    ol.addEventListener("dragover", e => e.preventDefault());
    ol.addEventListener("drop", e => { e.preventDefault(); const li = e.target.closest("[data-ref]"); if (li && from != null) move(from, [...ol.children].indexOf(li)); from = null; });
    // 触屏拖动：按住 ⠿ 上下拖
    ol.addEventListener("pointerdown", e => { const g = e.target.closest(".cx-grip"); if (!g) return; e.preventDefault(); const li = g.closest("[data-ref]"); const i0 = [...ol.children].indexOf(li); li.classList.add("cx-drag");
      const up = ev => { removeEventListener("pointerup", up); li.classList.remove("cx-drag"); const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("#cxfb [data-ref]"); if (t) move(i0, [...ol.children].indexOf(t)); };
      addEventListener("pointerup", up); });
  };
  host.addEventListener("toggle", async e => { if (e.target.id !== "cxbk" || !e.target.open) return; const l = host.querySelector("#cxbkl");
    try { const r = await api.manageBackups(); const bs = r?.backups || []; l.className = ""; l.innerHTML = bs.length ? `<div class="list">${bs.map(b => `<div class="row"><div class="grow"><div class="t mono">${esc(b.id)}</div><div class="d">${esc(b.at ? new Date(b.at).toLocaleString("zh-CN", { timeZone: "Asia/Singapore", hour12: false }) + "（新加坡）" : "")} · ${esc([].concat(b.ops || []).map(o => o.op || o).join("、"))}</div></div><div class="r"><button type="button" class="btn sm cx-ud" data-rb="${esc(b.id)}">回滚</button></div></div>`).join("")}</div>` : `<div class="faint">还没有备份</div>`; }
    catch (x) { l.textContent = "备份列表打不开：" + x.message; } }, true);
  const cxConf = cs => cs?.length ? `<div class="cx-rr"><b>冲突：之后又改过这些地方</b><ul class="cx-bpl">${cs.map(c => `<li><span class="mono">${esc(c.path || (c.keys || []).join(".") || "")}</span>${c.current !== undefined || c.backup !== undefined ? `<div class="cx-ba">现在：${esc(cxJ(c.current))}<br>备份：${esc(cxJ(c.backup ?? c.after))}</div>` : c.message ? `<div>${esc(c.message)}</div>` : ""}</li>`).join("")}</ul></div>` : "";
  const rollback = async id => {
    let pv; try { pv = await api.manageRollback(id, { dryRun: true }); } catch (x) { return cxMErr(x, load); }
    if (!await confirmDialog({ title: "回滚到这份备份？", body: `<div class="faint">改前 → 改后</div>${cxDiffHtml(pv?.diff, pv?.reload?.paths)}${cxConf(pv?.conflicts)}`, ok: "回滚", danger: true })) return;
    try { const r = await api.manageRollback(id, { confirm: true }); toast("已回滚 ✓"); await load(); if (r?.warning) await cxWarn(r.warning); }
    catch (x) { if (x?.code !== "conflict") return cxMErr(x, load);
      if (!await confirmDialog({ title: "有冲突，要覆盖吗？", body: `${cxConf(x.data?.conflicts)}<div>覆盖会用备份里的值替换之后的改动。</div>`, ok: "覆盖并回滚", danger: true })) return;
      try { const r = await api.manageRollback(id, { confirm: true, force: true }); toast("已覆盖回滚 ✓"); await load(); if (r?.warning) await cxWarn(r.warning); } catch (y) { cxMErr(y, load); } }
  };
  host.addEventListener("change", e => { if (e.target.id === "cxfbadd" && e.target.value) { order.push(e.target.value); draw(); } });
  host.addEventListener("submit", e => { if (e.target.id !== "cxaddf") return; e.preventDefault(); const f = e.target, op = { op: "addModel", provider: f.provider.value, id: f.id.value.trim() };
    if (f.name.value.trim()) op.name = f.name.value.trim(); if (f.contextWindow.value.trim()) op.contextWindow = +f.contextWindow.value.trim(); if (!op.id) return toast("要填模型 id");
    cxPlanApply([op], ctx, "新增模型"); });
  host.addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b || b.disabled) return; const d = b.dataset;
    if (d.up) return move(+d.up, +d.up - 1); if (d.dn) return move(+d.dn, +d.dn + 1); if (d.rmfb) { order.splice(+d.rmfb, 1); return draw(); }
    if ("saveorder" in d) return cxPlanApply([{ op: "setFallbacks", refs: [...order] }], ctx, "保存备用顺序");
    if (d.primary) return cxPlanApply([{ op: "setPrimary", ref: d.primary }], ctx, "设为默认模型");
    if (d.fix) { const m = (ov.providers || []).flatMap(p => p.models || []).find(x => x.ref === d.fix); return m?.fix && cxPlanApply([m.fix], ctx, "一键修复：把模型加进网关"); }
    if (d.pup) { const p = ov.providers.find(x => x.provider === d.pup); if (!cxAuthCap(p, "order") || p.orderLocked) return; const ids = [...p.profiles], i = +d.i; if (i < 1 || i >= ids.length) return; [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
      if (!await confirmDialog({ title: "调整账号顺序？", body: `${esc(p.profiles.join(" › "))}<br>→ <b>${esc(ids.join(" › "))}</b>`, ok: "保存" })) return;
      b.disabled = true;
      try { await cred.setOrder(p.provider, ids.map(id => profRef(p.provider, typeof id === "string" ? id : id.profileId || id.id))); toast("顺序已保存 ✓"); await load(); } catch (x) { b.disabled = false; cxMErr(x, load); } return; }
    if (d.logout) { await cxLogoutSheet(d.logout, d.pref, ctx); return; }
    if (d.rb) return rollback(d.rb);
    if (d.setkey) return cxKeySheet(d.setkey, ctx);
    if (d.login) { const p = ov.providers.find(x => x.provider === d.login); if (!cxAuthCap(p, "login")) return; b.disabled = true; try { await cxLoginChoose(p, ctx); } finally { if (b.isConnected) b.disabled = false; } }
  });
  load(); void models;
}
async function cxLogoutSheet(provider, profileRef, ctx) {
  let pv;
  try { pv = await cred.logoutPreview(provider, [profileRef]); }
  catch (x) { return cxMErr(x, ctx.reload); }
  if (pv.leavesDefaultWithoutAccount) {
    return confirmDialog({ title: "不能退出", body: `<div class="cx-rr">${esc(CP_MSG.default_model_auth)}</div>${pv.effects ? `<p class="faint" style="white-space:pre-wrap">${esc(pv.effects)}</p>` : ""}`, ok: "知道了" });
  }
  return new Promise(res => {
    sheet(`<h2>退出这个账号？</h2>
      <div>退出后这个供应商还剩 <b>${esc(String(pv.remainingProfiles ?? "—"))}</b> 个账号。</div>
      ${pv.affectsDefault ? `<div class="faint">会影响到默认模型 ${esc(pv.defaultModel || "")}。</div>` : `<div class="faint">默认模型不受影响${pv.defaultModel ? "（" + esc(pv.defaultModel) + "）" : ""}。</div>`}
      <div class="faint">${esc(pv.applyLabel || "网关热重载，不重启")}</div>
      ${pv.effects ? `<div class="cp-pend" style="margin-top:10px;white-space:pre-wrap">${esc(pv.effects)}</div>` : ""}
      ${pv.blockedWindow || pv.canApply === false ? `<div class="cx-rr">${esc(pv.blockedWindow ? cpMsg({ code: "quiet_window" }) : "现在不能退出。")}</div>` : ""}
      <label class="switchrow" style="margin-top:12px;min-height:44px"><input type="checkbox" id="cp-ack"> <span>我知道退出后要重新登录或重新填 key 才能再用这个账号</span></label>
      <div class="cp-btns"><button type="button" class="btn" data-no>再想想</button><button type="button" class="btn danger" data-yes disabled>退出这个账号</button></div>`, (el, close) => {
      const yes = el.querySelector("[data-yes]"), ack = el.querySelector("#cp-ack");
      ack.onchange = () => { yes.disabled = !ack.checked || pv.canApply === false || pv.blockedWindow; };
      el.querySelector("[data-no]").onclick = () => { close(true); res(false); };
      yes.onclick = async () => {
        if (yes.disabled) return; yes.disabled = true;
        try { await cred.logout(provider, [profileRef]); close(true); toast("已退出"); await ctx.reload(); res(true); }
        catch (x) { yes.disabled = false; toast(cpMsg(x)); }
      };
    }, "cxlogout");
  });
}
// 更换 API Key：只写不读，提交后立刻清空；界面只显示后 4 位
async function cxKeySheet(provider, ctx) {
  let pv = null; try { pv = await cred.preview(provider); } catch (x) { return cxMErr(x, ctx.reload); }
  sheet(`<h2>更换 ${esc(provider)} 的 API Key</h2><form id="cxkf" autocomplete="off">
    <div class="faint">写入方式：${esc(pv.method || "—")}${pv.target ? ` · <span class="mono">${esc(pv.target)}</span>` : ""}</div>
    <label class="field"><span>新的 API Key</span><input class="input" type="password" name="k" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
    <div class="cx-rr">注意：旧 key 不会保留，<b>这个改动不能自动回滚</b>。</div>
    <div style="display:flex;gap:10px;margin-top:16px"><button type="button" class="btn" data-close style="flex:1">取消</button><button class="btn primary" style="flex:2">保存</button></div></form>`, (el, close) => {
    el.querySelector("[data-close]").onclick = () => close(true);
    el.querySelector("#cxkf").onsubmit = async e => { e.preventDefault(); const inp = e.target.k; let k = inp.value; inp.value = ""; if (!k.trim()) return toast("要填 key");
      if (!await confirmDialog({ title: "确认更换 key？", body: "旧 key 不保留，更换后不能自动回滚。", ok: "更换", danger: true })) { k = ""; return; }
      try { const r = await cred.setKey(provider, k); k = ""; await close(true); toast(`已更换 ✓ 现在是 ${r.keyHint || "（看不到末位）"}`); await ctx.reload(); if (r.warning) await cxWarn(r.warning); const h = document.querySelector(`[data-prov="${CSS.escape(provider)}"] .cx-cred`); if (h && r.keyHint) h.insertAdjacentHTML("beforeend", `<div class="faint">新 key：${esc(r.keyHint)}</div>`); if (r.pingRefs.length) cxPingCard(r.pingRefs); }
      catch (x) { k = ""; cxMErr(x, ctx.reload); } };
  }, "cxkey");
}
// OAuth 登录向导：给链接或代码 → 轮询结果，可取消
async function cxLoginChoose(p, ctx) {
  const methods = (p.loginMethods || []).map(m => typeof m === "string" ? { id: m, label: m } : m).filter(m => m?.id);
  if (methods.length < 2) return cxLoginSheet(p.provider, ctx, methods[0]?.id);
  sheet(`<h2>登录 ${esc(p.provider)}</h2><form data-login-method><label class="field"><span>登录方式</span><select class="select" name="method">${methods.map(m => `<option value="${esc(m.id)}">${esc(m.label || m.id)}</option>`).join("")}</select></label><div class="cp-btns"><button type="button" class="btn" data-no>取消</button><button class="btn primary">继续</button></div></form>`, (el, close) => {
    el.querySelector("[data-no]").onclick = () => close(true);
    el.querySelector("form").onsubmit = async e => { e.preventDefault(); const method = e.target.elements.namedItem("method").value; await close(true); await cxLoginSheet(p.provider, ctx, method); };
  }, "cxloginmethod");
}
async function cxLoginSheet(provider, ctx, method) {
  let w; try { w = await cred.loginStart(provider, method); } catch (x) { return cxMErr(x, ctx.reload); }
  const safeUrl = value => { try { const u = new URL(value); return !u.username && !u.password && (u.protocol === "https:" || u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) ? u.href : ""; } catch { return ""; } };
  if (w.url && !safeUrl(w.url)) { await cred.loginCancel(w.pollId).catch(() => {}); return toast("登录服务返回的授权链接无效，请稍后重试。"); }
  sheet(`<h2>登录 ${esc(provider)}</h2><div data-auth-instructions></div><div data-auth-step></div><div class="cx-pst wait" id="cxlst" role="status"><span class="cx-spin"></span><b>等待授权完成…</b></div><button type="button" class="btn" data-cancel style="width:100%;margin-top:14px;min-height:44px">取消登录</button>`, (el, close) => {
    let alive = true, timer, busy = false, cancelling = false, stepKey = null, current = w, flowEpoch = 0;
    const host = el.closest("[data-v3sheet]"), prev = host._onclose, cancelButton = el.querySelector("[data-cancel]"), status = el.querySelector("#cxlst"), stepHost = el.querySelector("[data-auth-step]");
    const statusText = (text, error = false) => { status.className = "cx-pst " + (error ? "error" : "wait"); status.innerHTML = `<i class="cx-dot"></i><b>${esc(scrub(text))}</b>`; };
    const failed = message => { alive = false; clearTimeout(timer); statusText("登录没成功：" + message, true); cancelButton.textContent = "关闭"; stepHost.querySelectorAll("input,select,button").forEach(x => x.disabled = true); };
    const schedule = (delay = 2000) => { clearTimeout(timer); if (alive) timer = setTimeout(poll, delay); };
    const render = async r => {
      if (!alive) return;
      current = { ...current, ...r };
      if (["done", "ok", "success"].includes(r.state)) { alive = false; clearTimeout(timer); await close(true); toast(`${provider} 已登录 ✓`); return ctx.reload(); }
      if (["error", "cancelled", "expired", "failed"].includes(r.state)) return failed(r.error || (r.state === "cancelled" ? "已取消" : r.state === "expired" ? "授权已过期，请重新登录" : "授权失败，请重试"));
      const step = current.step, urlValue = current.url || step?.externalUrl || "", url = urlValue ? safeUrl(urlValue) : "", code = current.userCode || step?.deviceCode?.code;
      if (urlValue && !url) { failed("授权链接无效，请重新登录"); await cred.loginCancel(w.pollId).catch(() => {}); return; }
      el.querySelector("[data-auth-instructions]").innerHTML = `${url ? `<p>在浏览器里打开下面的链接完成授权：</p><a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="min-height:44px;word-break:break-all">${esc(url)}</a>` : ""}${code ? `<p>输入这个代码：</p><div class="cx-code mono">${esc(code)}</div>` : ""}`;
      const nextKey = step ? JSON.stringify([step.id, step.type]) : "none";
      if (nextKey === stepKey) return;
      stepKey = nextKey;
      if (!step) { stepHost.innerHTML = ""; return; }
      const options = step.options || [], answerable = step.requiresAnswer !== false && step.type !== "progress", known = ["note", "text", "select", "confirm", "multiselect", "progress", "action"].includes(step.type);
      const optionText = o => esc(o.label ?? o.value ?? "") + (o.hint ? " · " + esc(o.hint) : "");
      stepHost.innerHTML = `${step.title ? `<h3>${esc(step.title)}</h3>` : ""}${step.message ? `<p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(step.message)}</p>` : ""}${!known ? `<p class="faint">这个授权步骤暂不受支持，请取消后使用终端登录。</p>` : answerable ? `<form data-auth-answer autocomplete="off">
        ${step.type === "text" ? `<label class="field"><span>${esc(step.title || "授权信息")}</span><input class="input" name="answer" type="${step.sensitive ? "password" : "text"}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(step.placeholder || "")}" ${step.required === false ? "" : "required"}></label>` : ""}
        ${step.type === "select" ? `<label class="field"><span>请选择</span><select class="select" name="answer" required><option value="" selected disabled>请选择…</option>${options.map((o, i) => `<option value="${i}">${optionText(o)}</option>`).join("")}</select></label>` : ""}
        ${step.type === "multiselect" ? `<div role="group" aria-label="${esc(step.title || "可选项目")}">${options.map((o, i) => `<label class="field"><span><input type="checkbox" name="answer" value="${i}"> ${optionText(o)}</span></label>`).join("")}</div>` : ""}
        <div class="cp-btns">${step.type === "confirm" ? `<button class="btn" type="submit" value="false">不确认</button><button class="btn primary" type="submit" value="true">确认</button>` : `<button class="btn primary" type="submit">${["note", "action"].includes(step.type) ? "继续" : "提交"}</button>`}</div></form>` : `<p class="faint">正在等待授权服务…</p>`}`;
      const form = stepHost.querySelector("form");
      if (form) form.onsubmit = async e => {
        e.preventDefault(); if (busy || !alive || cancelling) return;
        let value;
        if (step.type === "text") { const input = form.elements.namedItem("answer"); value = input.value; input.value = ""; }
        if (step.type === "select") { const selected = form.elements.namedItem("answer").value; if (selected === "") return; value = options[+selected]?.value; }
        if (step.type === "multiselect") value = [...form.querySelectorAll("input:checked")].map(x => options[+x.value]?.value);
        if (step.type === "confirm") value = e.submitter?.value === "true";
        busy = true; const epoch = ++flowEpoch; clearTimeout(timer); form.querySelectorAll("button").forEach(x => x.disabled = true); statusText("正在提交授权步骤…");
        try { const next = await cred.loginAnswer(w.pollId, step.id, value); if (alive && epoch === flowEpoch) { statusText("等待授权完成…"); await render(next); } }
        catch (x) { if (alive && epoch === flowEpoch) { if (x.status === 401) failed("控制台登录已过期，请关闭后重试"); else statusText(x.code === "quiet_window" ? CP_MSG.quiet_window : "提交没成功，请重试：" + x.message, true); } }
        finally { busy = false; if (alive) { form.querySelectorAll("button").forEach(x => x.disabled = false); schedule(); } }
      };
    };
    const cancel = async force => {
      if (!alive) return close(force);
      if (cancelling) return false;
      if (force !== true && host._v3dirty() && !await confirmDialog({ title: "取消登录？", body: "还没提交的授权信息会丢失。已保存的账号不会因此撤销。", ok: "取消登录", danger: true })) return false;
      cancelling = true; ++flowEpoch; clearTimeout(timer); cancelButton.disabled = true;
      try { const r = await cred.loginCancel(w.pollId); if (r.state === "pending") { statusText(r.message || "登录仍在运行，暂时不能取消，请等待完成。", true); schedule(); return false; } alive = false; return close(true); }
      catch (x) { statusText("取消没成功：" + (x.code === "quiet_window" ? CP_MSG.quiet_window : x.message), true); schedule(); return false; }
      finally { cancelling = false; cancelButton.disabled = false; }
    };
    host._v3close = cancel; host.querySelector(".scrim").onclick = () => cancel(); cancelButton.onclick = () => cancel(true);
    host._onclose = () => { clearTimeout(timer); if (alive) { alive = false; cred.loginCancel(w.pollId).then(r => { if (r.state === "pending") toast(r.message || "登录仍在运行，已保存的账号不会因关闭面板而撤销。"); }).catch(() => {}); } prev?.(); };
    const poll = async () => { if (!alive || busy || cancelling) return; let delay = 2000; const epoch = flowEpoch;
      try { const r = await cred.loginPoll(w.pollId); if (alive && epoch === flowEpoch) { statusText("等待授权完成…"); await render(r); } }
      catch (x) { if (!alive || epoch !== flowEpoch) return; if (x.status === 401) return failed("控制台登录已过期，请关闭后重试"); if (x.status >= 400 && x.status < 500 && ![423, 429].includes(x.status)) return failed(x.message || "登录流程已结束，请重试"); statusText(x.code === "quiet_window" ? CP_MSG.quiet_window : "查询失败，重试中：" + x.message); delay = Math.max(2000, Math.min(60000, x.data?.retryAfterMs || 2000)); }
      schedule(delay); };
    render(w).catch(x => failed(x.message)); schedule(1500);
  }, "cxlogin");
}
VIEWS.models = async (v, rest) => {
  if (rest === "cost") { await openUsageDetailPage(v, rest, (refresh, filters = { days: 30 }) => rawReq("GET", "/api/usage/cost?" + new URLSearchParams({ ...filters, detail: "1", ...(refresh ? { refresh: "1" } : {}) }))); return; }
  const areas = [
    ["quota", "配额", "xyQuota"], ["trend", "用量趋势", "xyTrend"], ["catalog", "模型列表", "xyModels"],
    ["manage", "模型管理", "cxmm"], ["accounts", "凭据与测试", "auth"],
  ];
  const tabs = [["", "总览", "all"], ...areas];
  const root = paint(v, top("模型与用量") + `<div class="xy-model-hub">
    <nav class="xy-jumps xy-model-nav" aria-label="模型与用量分区">
      <div class="xy-model-links">${tabs.map(([key,label,id])=>`<button type="button" data-model-tab="${key}" data-xy-jump="${id}" aria-controls="${key ? "model-area-"+key : "model-areas"}"${key==="accounts"?' aria-label="账号凭据与连通测试"':""}>${label}</button>`).join("")}</div>
      <a href="#/models/cost">消耗详情 ${ic("chev")}</a>
    </nav>
    <div class="xy-model-help"><span>切换单个会话的模型或思考档位，请打开会话里的「模型和思考」。</span><a href="#/sessions">去会话 ${ic("chev")}</a></div>
    <div id="model-areas">
      <section id="model-area-quota" data-model-panel="quota" aria-label="配额" hidden><div class="section" id="xyQuota">剩余额度与余额</div><div data-model-usage></div></section>
      <section id="model-area-trend" data-model-panel="trend" aria-label="用量趋势与估价" hidden><div class="xy-model-subhead"><h2 class="section">用量趋势</h2><button type="button" data-xy-jump="cost">查看估价 ${ic("chev")}</button></div><div id="xyTrend" aria-live="polite"></div><div id="cost"></div></section>
      <section id="model-area-catalog" data-model-panel="catalog" aria-label="模型列表" hidden><div class="section" id="xyModels">模型列表 <span class="faint" data-model-count></span></div><p class="xy-model-copy">展开服务商可核对型号。点击 ping 会发起真实请求，可能消耗额度或产生费用。</p><div data-model-catalog></div></section>
      <section id="model-area-manage" data-model-panel="manage" aria-label="模型管理" hidden><p class="xy-model-copy xy-model-scope">这里的默认模型和备用顺序会影响全局配置。展开服务商可管理模型与账号。</p><div id="cxmm"></div></section>
      <section id="model-area-accounts" data-model-panel="accounts" aria-label="账号凭据与连通测试" hidden><p class="xy-model-copy xy-model-scope">这里查看账号凭据并手动测试连通性。登录、更换密钥或调整账号顺序，请到<a href="#/models#manage">模型管理</a>展开对应服务商。</p><div id="auth"></div></section>
    </div>
  </div>`);
  const panels = [...root.querySelectorAll("[data-model-panel]")], buttons = [...root.querySelectorAll("[data-model-tab]")];
  const loaded = new Set(), pending = new Map();
  // Keep shared reads and unsaved forms scoped to this mounted page.
  const read = (name, loader) => {
    if (!pending.has(name)) {
      const request = Promise.resolve().then(loader);
      pending.set(name, request);
      request.catch(() => { if (pending.get(name) === request) pending.delete(name); });
    }
    return pending.get(name);
  };
  const models = () => read("models", () => api.models()).then(d => Array.isArray(d?.models) ? d.models.filter(Boolean) : []);
  const usage = () => read("usage", () => api.usage());
  const credentials = (refresh = false) => {
    if (refresh) pending.delete("accounts");
    return read("accounts", () => api.modelAuth());
  };
  const manageCredentials = refresh => {
    const data = credentials(refresh);
    if (refresh && loaded.has("accounts") && v.isConnected) void authSection($("#auth", v), credentials);
    return data;
  };
  const quota = async () => {
    const u = await usage();
    let providers = asArr(u?.providers ?? u?.usage ?? u).filter(Boolean);
    // OpenAI 官方 API：/api/usage 里有就直接用（只取一条，避免重复卡片）；没有才单独请求一次，接口不存在就不显示
    let seenOa = false; providers = providers.filter(p => p?.provider !== OA_ID || (!seenOa && (seenOa = true)));
    if (!u?.__err && !seenOa) { const oa = await api.usageOpenaiApi().catch(() => null); if (oa && oa.provider === OA_ID) { const i = providers.findIndex(p => p?.provider === "openai"); providers.splice(i < 0 ? providers.length : i + 1, 0, oa); } }
    return u?.__err ? `<div class="card muted">用量暂时取不到：${esc(u.__err)}</div>` : providers.length && providers.some(p => p.provider || p.displayName) ? `<div class="grid g2 g3w uc-grid xy-quota-list">${providers.map(p => p?.provider === OA_ID ? oaCard(p) : usageCard(p)).join("")}</div>` : `<div class="tree list"><details><summary>原始用量数据</summary>${jsonView(u)}</details></div>`;
  };
  const loaders = {
    async quota() {
      const box = $("[data-model-usage]", v);
      box.innerHTML = await quota();
    },
    trend() {
      const cost = api.usageCost(30), trend = $("#xyTrend", v);
      trend.innerHTML = '<div class="xy-no-chart">正在读取近 30 天的用量…</div>';
      cost.then(data => {
        if (!trend.isConnected) return;
        trend.innerHTML = chartHTML(data) || '<div class="xy-no-chart">当前统计格式无法绘制趋势</div>';
        bindChart(trend,data);
      }).catch(() => { if (trend.isConnected) trend.innerHTML = '<div class="xy-no-chart">用量暂时不可用。<a href="#/models/cost">前往消耗详情重试 ›</a></div>'; });
      return costSection($("#cost", v), cost);
    },
    async catalog() {
      const [rows, u] = await Promise.all([models(), usage().catch(() => null)]);
      const groups = Object.create(null);
      for (const x of rows) (groups[x.provider || "其他"] ||= []).push(x);
      $("[data-model-count]", v).textContent = `可用 ${rows.filter(x => x.available !== false).length} / ${rows.length}`;
      const box = $("[data-model-catalog]", v);
      box.innerHTML = Object.entries(groups).map(([g, xs]) => `<details class="cx-mg" data-pv="${esc(g)}" data-model-collapse="${esc("catalog:" + g)}">${modelSummary("catalog:" + g, g, xs)}<div class="list" id="${esc(modelBodyId("catalog:" + g))}">${xs.map(x => { const ref = (x.provider ? x.provider + "/" : "") + x.id, slow = x.runtime && !CX_DEFRT.has(x.runtime), un = cxModelUnavail(x, u); return `<div class="row cx-mrow" data-mid="${esc(ref)}"><div class="grow"><div class="t">${esc(x.alias || x.name || x.id)}</div><div class="d mono">${esc(x.id)}${x.contextWindow ? " · 上下文 " + num(x.contextWindow) : ""}${x.runtime ? " · " + esc(x.runtime) : ""}</div>${un.line}${slow ? `<div class="d cx-slow">CLI 模型较慢（10–60 秒）</div>` : ""}</div><div class="r">${x.reasoning ? pill("推理", "ac") : ""} ${un.pill}<button type="button" class="btn cx-ping" data-ping="${esc(ref)}" aria-label="ping ${esc(ref)}">ping</button></div></div><div class="cx-pres" data-pres="${esc(ref)}" hidden></div>`; }).join("")}</div></details>`).join("") || '<div class="card empty">当前没有可显示的模型。</div>';
      cxPingWire(box);
    },
    async manage() {
      const rows = await models().catch(() => []);
      if (v.isConnected) cxManage($("#cxmm", v), rows, manageCredentials);
    },
    accounts() { return authSection($("#auth", v), credentials); },
  };
  function renderPanel(panel) {
    const key = panel.dataset.modelPanel;
    if (loaded.has(key)) return;
    loaded.add(key);
    panel.setAttribute("aria-busy", "true");
    const loading = document.createElement("div");
    loading.className = "skel xy-model-loading";
    panel.append(loading);
    Promise.resolve().then(loaders[key]).catch(err => {
      if (!v.isConnected || err?.status === 401) return;
      const error = document.createElement("div");
      error.className = "card xy-model-error"; error.setAttribute("role","status");
      error.innerHTML = `<span>${esc(areas.find(a => a[0] === key)[1])}暂时无法加载。</span><button type="button" class="btn sm">再试一次</button>`;
      error.querySelector("button").onclick = () => { error.remove(); loaded.delete(key); renderPanel(panel); };
      panel.append(error);
    }).finally(() => { loading.remove(); panel.removeAttribute("aria-busy"); });
  }
  let selected;
  function show(hash) {
    const match = /^#\/models(?:#([^/]*))?$/.exec(hash);
    if (!match || !v.isConnected) return false;
    const key = areas.some(a => a[0] === match[1]) ? match[1] : "";
    const change = selected !== undefined && selected !== key;
    selected = key;
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.modelTab === key));
    for (const panel of panels) {
      panel.hidden = !!key && panel.dataset.modelPanel !== key;
      if (!panel.hidden) renderPanel(panel);
    }
    root.dataset.modelsActive = key || "overview";
    if (change) window.scrollTo(0, 0);
    return true;
  }
  v._switchModelPanel = show;
  for (const b of buttons) b.onclick = () => {
    const target = "#/models" + (b.dataset.modelTab ? "#" + b.dataset.modelTab : "");
    if (location.hash !== target) location.hash = target;
    else window.scrollTo(0, 0);
  };
  root.querySelector('[data-xy-jump="cost"]').onclick = () => $("#cost", v).scrollIntoView({ block:"start", behavior:"auto" });
  show(location.hash) || show("#/models");
};

VIEWS.channels = async v => {
  const c = await api.channels();
  const chans = asArr(c.channels ?? c);
  const accounts = c.channelAccounts || {}, labels = c.channelLabels || {};
  paint(v, top("渠道", "消息从这些地方进出") + (chans.length ? `<div class="grid g2">${chans.map(ch => {
    const [t, cls] = stateOf(ch); const accs = asArr(accounts[ch.id]);
    return `<div class="card"><div style="display:flex;align-items:center;gap:12px;margin-bottom:10px"><div class="avatar">${esc((labels[ch.id] || ch.label || ch.id || "?")[0].toUpperCase())}</div><div style="flex:1"><b>${esc(labels[ch.id] || ch.label || ch.id)}</b><div class="faint" style="font-size:12.5px">${ch.configured === false ? "尚未配置" : ch.lastInboundAt ? "最近收信 " + ago(ch.lastInboundAt) : ch.lastConnectedAt ? ago(ch.lastConnectedAt) + "连上" : "已配置"}</div></div>${pill(t, cls, cls === "ok")}</div>
      ${ch.lastError ? `<div class="xy-fault">渠道报告了异常，请检查连接状态。<details class="xy-raw-error"><summary>原始说明</summary><code>${esc(scrub(String(ch.lastError)))}</code></details></div>` : ""}
      ${accs.length ? `<dl class="kv xy-channel-accounts" style="margin-top:8px">${accs.map((a,i) => `<dt>${esc(a.name || a.accountId || a.id || ("账号 "+(i+1)))}</dt><dd>${esc(stateOf(a)[0])}</dd>`).join("")}</dl>` : ""}</div>`;
  }).join("")}</div>` : "") + `<div class="section">详细数据</div><div class="tree list"><details><summary>原始状态</summary>${jsonView(c)}</details></div>`);
};

async function cpPluginToggle({ id, name, enabled }) {
  let pv;
  try { pv = await rawReq("POST", "/api/plugins/toggle/preview", { id, enabled }); }
  catch (e) { if (e.status === 401) return false; await confirmDialog({ title: "没法预览", body: esc(cpMsg(e)), ok: "知道了" }); return false; }
  const needAck = !enabled || /QQ 可能/.test(pv.effects || "");
  const ok = await new Promise(res => {
    let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    sheet(`<h2>${enabled ? "启用" : "停用"}「${esc(name || id)}」？</h2>
      <div>状态 <s>${pv.enabledBefore ? "已启用" : "已停用"}</s> → <b>${pv.enabledAfter ? "已启用" : "已停用"}</b> · ${cpApplyPill(pv.apply, pv.applyLabel)}</div>
      ${pv.effects ? `<div class="cp-pend" style="margin-top:10px;white-space:pre-wrap">${esc(pv.effects)}</div>` : ""}
      ${pv.blockedWindow || pv.canApply === false ? `<div class="cx-rr">${esc(pv.blockedWindow ? cpMsg({ code: "quiet_window" }) : "现在不能保存。")}</div>` : ""}
      ${needAck ? `<label class="switchrow" style="margin-top:12px;min-height:44px"><input type="checkbox" id="cp-ack"> <span>我知道重载期间 QQ 可能短暂收不到回复</span></label>` : ""}
      <div class="cp-btns"><button type="button" class="btn" data-no>再想想</button><button type="button" class="btn ${enabled ? "primary" : "danger"}" data-yes ${pv.canApply === false || pv.blockedWindow ? "disabled" : needAck ? "disabled" : ""}>${enabled ? "确认启用" : "确认停用"}</button></div>`, (el, close) => {
      const yes = el.querySelector("[data-yes]"), ack = el.querySelector("#cp-ack");
      if (ack) ack.onchange = () => { yes.disabled = !ack.checked || pv.canApply === false || pv.blockedWindow; };
      el.querySelector("[data-no]").onclick = () => { fin(false); close(true); };
      yes.onclick = async () => {
        if (yes.disabled) return; yes.disabled = true;
        try {
          const r = await rawReq("POST", "/api/plugins/toggle", { id, enabled, baseHash: pv.baseHash, confirm: true });
          close(true); fin(r);
          toast(enabled ? "已启用" : "已停用");
          if (r?.restartRequired) await confirmDialog({ title: "已保存", body: "已保存，但网关说要重启才完全生效。重启只有管理员能批准，控制台不会重启。", ok: "知道了" });
        } catch (e) {
          if (cpStale(e)) { close(true); if (await confirmDialog({ title: "预览之后配置又变了", body: esc(CP_MSG.baseHash_mismatch), ok: "重新预览" })) { fin(await cpPluginToggle({ id, name, enabled })); return; } fin(false); return; }
          yes.disabled = false; toast(cpMsg(e));
        }
      };
      const host = [...document.querySelectorAll("[data-v3sheet]")].at(-1); if (host) host._onclose = () => fin(false);
    }, "cptoggle");
  });
  return ok;
}
async function cpSkillToggle({ skillKey, name, enabled }) {
  let pv;
  try { pv = await rawReq("POST", "/api/skills/toggle/preview", { skillKey, enabled }); }
  catch (e) { if (e.status === 401) return false; await confirmDialog({ title: "没法预览", body: esc(cpMsg(e)), ok: "知道了" }); return false; }
  const needAck = !enabled;
  const ok = await new Promise(res => {
    let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    sheet(`<h2>${enabled ? "启用" : "停用"}技能「${esc(name || skillKey)}」？</h2>
      <div>状态 <s>${pv.enabledBefore ? "可用" : "已停用"}</s> → <b>${pv.enabledAfter ? "可用" : "已停用"}</b> · ${cpApplyPill(pv.apply, pv.applyLabel)}</div>
      <div class="faint" style="margin-top:8px">保存即生效，新回合起${enabled ? "会再用它" : "不再用它"}。</div>
      ${pv.blockedWindow || pv.canApply === false ? `<div class="cx-rr">${esc(pv.blockedWindow ? cpMsg({ code: "quiet_window" }) : "现在不能保存。")}</div>` : ""}
      ${needAck ? `<label class="switchrow" style="margin-top:12px;min-height:44px"><input type="checkbox" id="cp-ack"> <span>我知道停用后新回合不会再用这个技能</span></label>` : ""}
      <div class="cp-btns"><button type="button" class="btn" data-no>再想想</button><button type="button" class="btn ${enabled ? "primary" : "danger"}" data-yes ${pv.canApply === false || pv.blockedWindow ? "disabled" : needAck ? "disabled" : ""}>${enabled ? "确认启用" : "确认停用"}</button></div>`, (el, close) => {
      const yes = el.querySelector("[data-yes]"), ack = el.querySelector("#cp-ack");
      if (ack) ack.onchange = () => { yes.disabled = !ack.checked || pv.canApply === false || pv.blockedWindow; };
      el.querySelector("[data-no]").onclick = () => { fin(false); close(true); };
      yes.onclick = async () => {
        if (yes.disabled) return; yes.disabled = true;
        try {
          const r = await rawReq("POST", "/api/skills/toggle", { skillKey, enabled, baseHash: pv.baseHash, confirm: true });
          close(true); fin(r); toast(enabled ? "已启用" : "已停用");
        } catch (e) {
          if (cpStale(e)) { close(true); if (await confirmDialog({ title: "预览之后配置又变了", body: esc(CP_MSG.baseHash_mismatch), ok: "重新预览" })) { fin(await cpSkillToggle({ skillKey, name, enabled })); return; } fin(false); return; }
          yes.disabled = false; toast(cpMsg(e));
        }
      };
      const host = [...document.querySelectorAll("[data-v3sheet]")].at(-1); if (host) host._onclose = () => fin(false);
    }, "cstoggle");
  });
  return ok;
}
VIEWS.plugins = async v => {
  await ensureFeatures().catch(() => {});
  const plugOn = cpOn("pluginToggle"), skillOn = cpOn("skillToggle");
  const [p, s] = await Promise.all([api.plugins(), api.skills().catch(() => null)]);
  const skills = asArr(s?.skills ?? s);
  let tab = "plugins", q = "";
  const note = (!plugOn && !skillOn)
    ? `这里只看状态：插件和技能的开关还没开放。也不能在这里安装。 <a href="#/abilities#plugin-center">打开插件中心 ›</a>`
    : `开关会先预览再确认。受保护的插件不能开关。不能在这里安装。 <a href="#/abilities#plugin-center">打开插件中心 ›</a>`;
  const root = paint(v, top("插件与技能") + `<div class="toolbar"><div class="seg"><button data-tab="plugins" aria-pressed="true">插件 ${p.plugins.length}</button><button data-tab="skills" aria-pressed="false">技能 ${skills.length}</button></div><div class="search" style="flex:1;min-width:180px">${ic("search")}<input class="input" placeholder="搜一搜" aria-label="搜索"></div></div><p class="faint cp-note" data-cp="plugins">${note}</p>${cpQuietBar()}<div id="pl"></div>`);
  const protTxt = r => CP_PROT[r] || r || "";
  const draw = () => {
    const f = x => !q || JSON.stringify([x.name, x.id, x.skillKey, x.description]).toLowerCase().includes(q);
    $("#pl", root).innerHTML = tab === "plugins"
      ? `<div class="list">${p.plugins.filter(f).map(x => `<div class="row cp-plrow" data-pid="${esc(x.id)}"><div class="grow"><div class="t">${esc(x.name || x.id)} <span class="faint mono">${esc(x.version || "")}</span></div><div class="d">${esc(x.description || x.origin || "")}</div></div><div class="r cp-pr">${x.enabled ? pill(cpPlErr(x) ? "出错" : "已启用", cpPlErr(x) ? "bad" : "ok") : pill("已停用")}${x.protected ? pill("受保护", "ac") : ""}</div>
          ${x.protected ? `<div class="cp-perr"><span class="faint">${ic("lock")} 受保护 · ${esc(protTxt(x.protectedReason))} · 不能开关</span></div>` : plugOn ? `<label class="switchrow cp-tg"><span class="switch"><input type="checkbox" data-ptoggle="${esc(x.id)}" ${x.enabled ? "checked" : ""} aria-label="${x.enabled ? "停用" : "启用"} ${esc(x.name || x.id)}"><i></i></span></label>` : ""}
          ${cpPlErr(x) ? `<div class="cp-perr"><span class="faint">${esc(scrub(cpPlErrorText(x)))}</span>${x.missingSecret ? `<a class="btn" href="#/access#secrets" data-cpjump>缺密钥 · 去密钥页</a>` : ""}</div>` : ""}</div>`).join("") || `<div class="empty">没有找到</div>`}</div>`
      : `<div class="list">${skills.filter(f).map(x => { const key = x.skillKey || x.name || x.id; const on = x.eligible !== false && !x.disabled; return `<div class="row cp-plrow" data-skill="${esc(key)}"><div class="grow"><div class="t">${x.pinned ? `<span class="pin-ic">${ic("pin")}</span>`  : ""}${x.emoji ? esc(x.emoji) + " " : ""}${esc(x.name || x.id)}</div><div class="d">${esc(x.description || x.source || "")}</div></div><div class="r">${pill(x.disabled ? "已停用" : on ? "可用" : "缺依赖", x.disabled ? "" : on ? "ok" : "warn")}</div>
          ${skillOn ? `<label class="switchrow cp-tg"><span class="switch"><input type="checkbox" data-stoggle="${esc(key)}" ${x.disabled ? "" : "checked"} aria-label="${x.disabled ? "启用" : "停用"} ${esc(x.name || key)}"><i></i></span></label>` : ""}</div>`; }).join("") || `<div class="empty">没有找到</div>`}</div>`;
  };
  root.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; root.querySelectorAll("[data-tab]").forEach(x => x.setAttribute("aria-pressed", x === b)); draw(); });
  $("input", root).oninput = e => { q = e.target.value.toLowerCase().trim(); draw(); };
  root.addEventListener("click", e => { const b = e.target.closest("[data-skill]"); if (b && !e.target.closest("[data-stoggle]")) skillSheet(b.dataset.skill, skills.find(x => (x.skillKey || x.name || x.id) === b.dataset.skill)); });
  root.addEventListener("change", async e => {
    const pt = e.target.closest("[data-ptoggle]"), st = e.target.closest("[data-stoggle]");
    if (pt) {
      const want = pt.checked, id = pt.dataset.ptoggle, plugin = p.plugins.find(x => x.id === id);
      pt.checked = !want; pt.disabled = true;
      const r = await cpPluginToggle({ id, name: plugin?.name || id, enabled: want });
      pt.disabled = false;
      if (r) { try { const fresh = await api.plugins(); p.plugins = fresh.plugins || p.plugins; } catch {} draw(); }
      else draw();
    }
    if (st) {
      const want = st.checked, key = st.dataset.stoggle, sk = skills.find(x => (x.skillKey || x.name || x.id) === key);
      st.checked = !want; st.disabled = true;
      const r = await cpSkillToggle({ skillKey: key, name: sk?.name || key, enabled: want });
      st.disabled = false;
      if (r) { try { const fresh = await api.skills(); const next = asArr(fresh?.skills ?? fresh); skills.length = 0; skills.push(...next); } catch {} draw(); }
      else draw();
    }
  });
  draw();
};

VIEWS.cron = async v => {
  const [c, o] = await Promise.all([api.cron(), api.overview().catch(() => null)]);
  const jobs = asArr(c.jobs ?? c);
  const hbs = o?.status?.heartbeat; const hb = hbs?.agents?.find(a => a.agentId === hbs.defaultAgentId) || hbs?.agents?.[0];
  const hbJob = jobs.find(j => j.declarationKey === "heartbeat:" + (hb?.agentId || "main") || j.payload?.kind === "heartbeat");
  if (hb && hbJob) { hb.lastRunAt = hbJob.state?.lastRunAtMs ?? hbJob.lastRunAtMs; hb.nextRunAt = hbJob.state?.nextRunAtMs; }
  const sched = s => !s ? "" : typeof s === "string" ? s : s.kind === "cron" || s.expr ? `cron ${s.expr}${s.tz ? " (" + s.tz + ")" : ""}` : s.everyMs ? `每 ${dur(s.everyMs / 1000)}` : s.at || s.atMs ? `单次 · ${fmtTime(s.at || s.atMs)}` : JSON.stringify(s);
  const root = paint(v, top("定时任务", `${jobs.length} 个任务`, `<button class="iconbtn" data-x="newcron" aria-label="新建任务">${ic("plus")}</button>`) +
    `<div class="section">心跳</div><div class="card">${hb ? `<div style="display:flex;align-items:center;gap:12px"><div class="avatar">${ic("heart")}</div><div style="flex:1"><b>定时心跳${hbs.agents.length > 1 ? " · " + esc(hb.agentId) : ""}</b><div class="faint" style="font-size:13px">${esc(hb.everyMs ? "每 " + dur(hb.everyMs / 1000) : hb.every ? "每 " + hb.every : "")}${hb.lastRunAt ? " · 上次 " + ago(hb.lastRunAt) : ""}${hb.nextRunAt ? " · 下次 " + until(hb.nextRunAt) : ""}</div></div>${pill(hb.enabled === false ? "已关闭" : "运行中", hb.enabled === false ? "" : "ok", hb.enabled !== false)}</div>` : `<div class="muted">没有拿到心跳信息</div>`}</div>
    <div class="section">任务</div>` + (jobs.length ? `<div class="list">${jobs.map(j => { const st = j.state || {}; const last = st.lastStatus || st.lastRunStatus || j.lastRunStatus; return `<button class="row" data-job="${esc(j.id)}"><div class="grow"><div class="t">${esc(j.displayName || j.name || j.id)}</div><div class="d mono">${esc(sched(j.schedule))}</div><div class="d">${st.nextRunAtMs ? "下次 " + until(st.nextRunAtMs) : ""}${st.lastRunAtMs ? " · 上次 " + ago(st.lastRunAtMs) : ""}</div></div><div class="r">${j.enabled === false ? pill("已停用") : last === "error" ? pill("上次失败", "bad") : pill("已启用", "ok")}</div></button>`; }).join("")}</div>` : `<div class="card empty"><b>⏰</b>还没有定时任务</div>`));
  root.addEventListener("click", e => { const b = e.target.closest("[data-job]"); if (b) cronSheet(jobs.find(j => String(j.id) === b.dataset.job), sched); if (e.target.closest("[data-x=newcron]")) cronEdit(null); });
};

const logsNav=active=>`<nav class="nav-log-tabs" aria-label="日志与诊断"><a href="#/logs" ${active==="logs"?'aria-current="page"':""}>运行日志</a><a href="#/logs/audit" ${active==="audit"?'aria-current="page"':""}>审计与诊断</a></nav>`;
VIEWS.logs = async (v,sub) => {
  document.title=(sub==="audit"?"审计与诊断":"运行日志")+" · 星野控制台";
  if(sub==="audit")return VIEWS.audit(v);
  let lv = localStorage.getItem("hs-lv") || "ALL", q = "", data = await api.logs(300, lv === "ALL" || lv === "DEBUG" ? undefined : lv);
  const LV = [["ALL", "全部"], ["ERROR", "错误"], ["WARN", "警告"], ["INFO", "信息"], ["DEBUG", "调试"]];
  const rank = { TRACE: 0, DEBUG: 1, INFO: 2, WARN: 3, ERROR: 4, FATAL: 5 };
  const root = paint(v, top("日志与诊断", data.file || "", `<button class="iconbtn" data-x="rf" aria-label="刷新">${ic("refresh")}</button>`) + logsNav("logs") + `<div class="toolbar"><div class="seg">${LV.map(([k, t]) => `<button data-lv="${k}" aria-pressed="${k === lv}">${t}</button>`).join("")}</div><div class="search" style="flex:1;min-width:180px">${ic("search")}<input class="input" placeholder="筛选关键字" aria-label="筛选"></div><label class="tg muted" style="display:flex;gap:8px;align-items:center;font-size:13px"><span class="switch"><input type="checkbox" id="live" checked><i></i></span>实时</label></div><div class="logs" id="lg"></div>`);
  const draw = () => {
    const min = lv === "ALL" ? -1 : rank[lv];
    const rows = data.lines.filter(l => (min < 0 || (lv === "DEBUG" ? rank[l.lv] <= 1 : (rank[l.lv] ?? 2) >= min)) && (!q || (l.msg + l.sub).toLowerCase().includes(q))).slice(-400);
    const lg = $("#lg", root), stick = lg.scrollHeight - lg.scrollTop - lg.clientHeight < 60;
    lg.innerHTML = rows.length ? rows.map(l => `<div class="log"><span class="tm faint">${esc(fmtTime(l.t))}</span><span class="lv ${esc(l.lv || "")}">${esc(l.lv || "—")}</span><span class="msgt">${l.sub ? `<span class="faint">[${esc(l.sub)}]</span> ` : ""}${esc(l.msg)}</span></div>`).join("") : `<div class="empty">这个级别下暂时没有日志</div>`;
    if (stick || !lg.dataset.i) lg.scrollTop = lg.scrollHeight; lg.dataset.i = 1;
  };
  root.querySelectorAll("[data-lv]").forEach(b => b.onclick = () => { lv = b.dataset.lv; localStorage.setItem("hs-lv", lv); root.querySelectorAll("[data-lv]").forEach(x => x.setAttribute("aria-pressed", x === b)); refresh().catch(e => toast(e.message)); });
  $("input", root).oninput = e => { q = e.target.value.toLowerCase(); draw(); };
  const refresh = async () => { data = await api.logs(300, lv === "ALL" || lv === "DEBUG" ? undefined : lv); draw(); };
  root.querySelector("[data-x=rf]").onclick = () => refresh().then(() => toast("已刷新")).catch(e => toast(e.message));
  viewInterval(v, () => $("#live", root)?.checked && refresh().catch(() => {}), 5000);
  draw();
};

// ---------- v2.8 记忆管理 ----------
const MEM_TABS = [["", "按人看"], ["flags", "记错的"], ["files", "记忆文件"], ["backups", "删除备份"]];
const SUBJ_T = { person: "人", group: "群", name: "名字", unknown: "说不清", unattributed: "共享库" };
const ATTR_T = { user_id: "按用户 ID", source: "按来源会话", prefix: "按前缀", group: "按群", none: "没法归属" };
// 共享库名 + 主体名缓存（来自 /api/mem/subjects），用于把 subjects[] 的 key 解析成名字
const MEMCTX = { bucket: null, names: {} };
const memCtx = async () => { try { const d = await api.memSubjects(); MEMCTX.bucket = d.bucket ?? null; for (const s of d.subjects || []) MEMCTX.names[s.key] = s.name; return d; } catch { return {}; } };
const subjName = k => k === "unattributed" ? "未归属（共享库）" : aliasFor(k) || MEMCTX.names[k] || shortId(k);
const subjNames = m => (m.subjects || []).map(s => typeof s === "string" ? subjName(s) : s.key === "unattributed" ? "未归属（共享库）" : aliasFor(s.key) || MEMCTX.names[s.key] || s.name || shortId(s.key)).filter(Boolean);
const uidTxt = u => MEMCTX.bucket != null && u === MEMCTX.bucket ? `共享库标签：${u}` : aliasFor(u) || shortId(u);
const attrTag = m => m.attrSrc ? `<span class="pill attr">${esc(ATTR_T[m.attrSrc] || m.attrSrc)}</span>${m.attrInferred ? ` <span class="pill warn">推断${m.inferredName ? "：" + esc(m.inferredName) : ""}</span>` : ""}` : "";
const attrCounts = a => a ? Object.entries(ATTR_T).filter(([k]) => a[k]).map(([k, t]) => `${t.replace("按", "")} ${a[k]}`).join(" · ") : "";
const memText = m => m.data ?? "";
const memWhen = m => m.createdAt;
const memTabs = cur => `<div class="toolbar"><div class="seg stk-tabs" role="tablist">${MEM_TABS.map(([k, t]) => `<a role="tab" href="#/memory${k ? "/" + k : ""}" aria-pressed="${k === cur}">${t}</a>`).join("")}</div></div>`;
function memRow(m) {
  const w = memWhen(m);
  return `<button type="button" class="row mem-row ${m.flag?.wrong ? "wrong" : ""}" data-mem="${esc(m.id)}"><div class="grow"><div class="mem-t">${esc(memText(m))}</div><div class="d">${m.flag?.wrong ? `<span class="pill bad">记错了</span> ` : ""}${attrTag(m)}${m.attrSrc ? " " : ""}${w ? fmtTime(w) : ""}${subjNames(m).length ? " · 关于 " + esc(subjNames(m).join("、")) : m.user_id ? " · " + esc(uidTxt(m.user_id)) : ""}</div></div><span class="faint">›</span></button>`;
}
VIEWS.memory = async (v, sub) => {
  const [kind, ...rest] = (sub || "").split("/"); const arg = rest.join("/");
  if (kind === "s") return memSubject(v, arg);
  if (kind === "flags") return memFlagged(v);
  if (kind === "files") return memFilesView(v, arg);
  if (kind === "backups") return memBackupsView(v);
  const d = await memCtx(); await loadAliases();
  const ss = (d.subjects || []).slice().sort((a, b) => (a.key === "unattributed") - (b.key === "unattributed") || (b.lastAt || 0) - (a.lastAt || 0));
  const root = paint(v, top("记忆", d.collection ? `${ss.reduce((a, s) => a + (s.count || 0), 0)} 条` : "") + memTabs("") + `
    <div class="faint fs" style="margin:0 0 10px">星野记得的事，按“关于谁”分好了。同一个人的不同写法已经合并在一起。${d.bucket ? `<br>「${esc(d.bucket)}」是共享记忆库的名字，不代表某个人；只写着这个名字的记忆会放进「未归属」。` : ""}</div>
    <div class="search" style="margin-bottom:12px">${ic("search")}<input class="input" type="search" id="sq" placeholder="找人或群…" aria-label="找人或群"></div>
    <div id="sl"></div>`);
  const draw = () => { const q = $("#sq", root).value.trim().toLowerCase(); const l = ss.filter(s => !q || [s.name, s.key, aliasFor(s.key)].some(x => String(x || "").toLowerCase().includes(q)));
    const una = l.filter(s => s.key === "unattributed"), rest = l.filter(s => s.key !== "unattributed");
    const rowOf = s => { const un = s.key === "unattributed"; const nm = un ? "未归属（共享库）" : aliasFor(s.key) || s.name || shortId(s.key); const ac = attrCounts(s.attr); return `<a class="row${un ? " mem-una" : ""}" href="#/memory/s/${encodeURIComponent(s.key)}"><div class="avatar">${un ? "📦" : esc([...nm][0] || "?")}</div><div class="grow"><div class="t">${esc(nm)} <span class="faint fs" style="font-weight:400">${SUBJ_T[s.type] || ""}</span></div><div class="d">${s.count ?? 0} 条${s.flagged ? ` · <span style="color:var(--bad)">${s.flagged} 条记错</span>` : ""}${s.lastAt ? " · 最近 " + ago(s.lastAt) : ""}</div>${ac ? `<div class="d faint mem-ac">${esc(ac)}</div>` : ""}</div><span class="faint">›</span></a>`; };
    $("#sl", root).innerHTML = l.length ? (rest.length ? `<div class="list">${rest.map(rowOf).join("")}</div>` : "") + (una.length ? `<div class="faint fs" style="margin:16px 0 6px">认不出是谁的</div><div class="list">${una.map(rowOf).join("")}</div>` : "") : `<div class="card empty"><b>🧠</b>${q ? "没找到" : "还没有记忆"}</div>`; };
  $("#sq", root).oninput = draw; draw();
};
async function memListPage(v, title, sub, tab, opts, intro = "") {
  let off = 0, q = "", items = [], total = 0, seq = 0;
  const root = paint(v, top("记忆", sub, tab == null ? `<a class="iconbtn" href="#/memory" aria-label="返回">${ic("back")}</a>` : "") + (tab != null ? memTabs(tab) : "") + intro + `
    <div class="search" style="margin-bottom:10px">${ic("search")}<input class="input" type="search" id="mq" placeholder="在${esc(title)}里找…" aria-label="搜索记忆"></div>
    <div class="faint fs" id="mc" style="margin-bottom:8px"></div><div id="ml"></div><button class="btn" id="mm" hidden style="margin-top:10px;width:100%">再看 50 条</button>`);
  const load = async more => { const my = ++seq; const d = await api.memList({ ...opts, q, offset: off }); if (my !== seq) return; total = d.total ?? 0; items = more ? items.concat(d.items || []) : d.items || [];
    $("#mc", root).textContent = q ? `找到 ${total} 条` : `共 ${total} 条`; $("#ml", root).innerHTML = items.length ? `<div class="list">${items.map(memRow).join("")}</div>` : `<div class="card empty">${q ? "没找到相关的记忆" : opts.flagged ? "没有标记为记错的记忆 🎉" : "这里还没有记忆"}</div>`; $("#mm", root).hidden = items.length >= total; };
  let t; $("#mq", root).oninput = e => { clearTimeout(t); t = setTimeout(() => { q = e.target.value.trim(); off = 0; load(); }, 280); };
  $("#mm", root).onclick = () => { off += 50; load(true); };
  root.addEventListener("click", e => { const b = e.target.closest("[data-mem]"); if (b) memSheet(b.dataset.mem, () => { off = 0; load(); }); });
  await load();
}
async function memSubject(v, key) {
  const s = (await memCtx()).subjects?.find(x => x.key === key);
  const nm = key === "unattributed" ? "未归属（共享库）" : aliasFor(key) || s?.name || shortId(key);
  const ac = attrCounts(s?.attr);
  const intro0 = (key === "unattributed" ? `<div class="faint fs" style="margin:0 0 10px">这些记忆没写清是谁说的、也看不出来自哪个会话，所以先放在共享库里。</div>` : "") + (ac ? `<div class="faint fs" style="margin:0 0 10px">归属方式：${esc(ac)}</div>` : "");
  const raw = s?.raw; const rawTxt = raw ? Object.entries(raw).filter(([, a]) => a?.length).map(([k, a]) => `<dt class="mono">${esc(k)}</dt><dd class="mono">${a.map(esc).join("<br>")}</dd>`).join("") : "";
  return memListPage(v, nm, nm, null, { subject: key }, intro0 + (rawTxt ? `<details class="quiet" style="margin:0 0 12px"><summary>原始写法（已合并）</summary><dl class="kv" style="margin-top:8px;font-size:12.5px">${rawTxt}</dl></details>` : ""));
}
async function memFlagged(v) {
  await memCtx();
  const d = await api.memFlags(); const fl = Object.entries(d.flags || {}).filter(([, f]) => f?.wrong).sort(([, a], [, b]) => (b.at || 0) - (a.at || 0));
  const root = paint(v, top("记忆", "记错的") + memTabs("flags") + `<div class="faint fs" style="margin:0 0 10px">这里的标记只记在控制台，星野回忆时仍然会用到它们。真要她忘掉，请在详情里删除。</div><div class="faint fs" id="fc" style="margin-bottom:8px">共 ${fl.length} 条</div><div id="fl">${fl.length ? `<div class="skel" style="height:120px"></div>` : `<div class="card empty">没有标记为记错的记忆 🎉</div>`}</div>`);
  if (!fl.length) return;
  const out = new Array(fl.length); let i = 0;
  const worker = async () => { while (i < fl.length) { const k = i++; const [id, f] = fl[k]; try { out[k] = { ...(await api.memGet(id)), flag: f }; } catch (x) { out[k] = { id, flag: f, __err: x.status === 404 ? "这条记忆已经不在了" : "暂时读不到" }; } } };
  await Promise.all(Array.from({ length: Math.min(4, fl.length) }, worker));
  $("#fl", root).innerHTML = `<div class="list">${out.map(m => m.__err ? `<div class="row mem-row wrong"><div class="grow"><div class="mem-t mono" style="font-size:13px">${esc(m.id)}</div><div class="d"><span class="pill bad">记错了</span> ${esc(m.__err)}${m.flag.note ? " · " + esc(m.flag.note) : ""}</div></div></div>` : memRow(m).replace('</div></div><span class="faint">›</span>', `${m.flag.note ? `<div class="d">📝 ${esc(m.flag.note)}</div>` : ""}</div></div><span class="faint">›</span>`)).join("")}</div>`;
  root.addEventListener("click", e => { const b = e.target.closest("[data-mem]"); if (b) memSheet(b.dataset.mem, route); });
}
async function memSheet(id, after) {
  if (!Object.keys(MEMCTX.names).length) await memCtx();
  let m; try { m = await api.memGet(id); } catch (x) { return toast(x.status === 404 ? "这条记忆已经不在了" : x.message); }
  const subj = subjNames(m);
  const meta = ["createdAt", "user_id", "source_session_key", "source_openid_or_peer", "channel", "attributedTo"].filter(k => m[k] != null && m[k] !== "").map(k => [k, typeof m[k] === "object" ? JSON.stringify(m[k]) : m[k]]).map(([k, val]) => k === "user_id" && MEMCTX.bucket != null && val === MEMCTX.bucket ? ["bucket", val] : [k, val]);
  sheet(`<h2>这条记忆</h2><div class="mem-full ${m.flag?.wrong ? "wrong" : ""}">${esc(memText(m))}</div>
    ${m.flag?.wrong ? `<div class="link-err">已标记为记错${m.flag.note ? "：" + esc(m.flag.note) : ""}${m.flag.at ? " · " + fmtTime(m.flag.at) : ""}</div>` : ""}
    <dl class="kv" style="margin:12px 0;font-size:13px">${subj.length ? `<dt>关于</dt><dd>${subj.map(esc).join("、")}</dd>` : ""}${m.attrSrc ? `<dt>怎么认出来的</dt><dd>${attrTag(m)}${m.attrInferred ? `<div class="faint fs" style="margin-top:4px">是从记忆开头的名字猜的，不一定准。</div>` : ""}</dd>` : ""}${meta.map(([k, val]) => `<dt>${esc({ createdAt: "记下时间", bucket: "共享库标签", user_id: "用户", source_session_key: "来自会话", source_openid_or_peer: "来自", channel: "渠道", attributedTo: "归属" }[k] || k)}</dt><dd class="mono" style="overflow-wrap:anywhere">${esc(k === "createdAt" ? fmtTime(val) : val)}</dd>`).join("")}<dt>编号</dt><dd class="mono" style="overflow-wrap:anywhere">${esc(m.id)}</dd></dl>
    ${m.flag?.wrong ? `<button class="btn" data-x="unflag" style="width:100%">↩︎ 撤销「记错」标记</button>` : `<label class="field"><span>哪里记错了？<span class="faint fs">（可不填）</span></span><input class="input" id="fnote" maxlength="500" placeholder="比如：她不喝咖啡，是乌龙茶"></label><button class="btn" data-x="flag" style="width:100%">🏷️ 标记为记错</button>`}
    <div class="faint fs" style="margin:6px 0 14px">“记错”只是个标记，不会改动她的记忆。</div>
    <button class="btn danger" data-x="del" style="width:100%">${ic("trash")}删除这条记忆…</button>`, (el, close) => {
    el.querySelector("[data-x=flag]")?.addEventListener("click", async e => { e.target.disabled = true; if (await act(() => api.memFlag(id, true, el.querySelector("#fnote").value.trim()), "已标记为记错")) { close(true); after?.(); toastUndo(id, after); } else e.target.disabled = false; });
    el.querySelector("[data-x=unflag]")?.addEventListener("click", async () => { if (await act(() => api.memFlag(id, false, ""), "已撤销标记")) { close(true); after?.(); } });
    el.querySelector("[data-x=del]").onclick = async () => { if (await close()) memDeleteFlow(m, after); };
  });
}
function toastUndo(id, after) {
  const t = document.createElement("div"); t.className = "undo"; t.innerHTML = `<span>已标记为记错</span><button type="button">撤销</button>`; document.body.append(t);
  const kill = setTimeout(() => t.remove(), 6000);
  t.querySelector("button").onclick = async () => { clearTimeout(kill); t.remove(); if (await act(() => api.memFlag(id, false, ""), "已撤销")) after?.(); };
}
async function memDeleteFlow(m, after) {
  const reason = await promptSheet("为什么要删掉它？（建议写一句）", "", "比如：信息过时了 / 记错了");
  if (reason == null) return; const rs = reason.trim().slice(0, 300);
  let dr; try { dr = await api.memDelete(m.id, rs, true); } catch (x) { return toast(x.message); }
  const col = (await api.memSubjects().catch(() => ({}))).collection || "";
  const backup = dr.backup || `${col ? col + "__" : ""}${m.id}.json`;
  const n = typeof dr.entities === "number" ? dr.entities : Array.isArray(dr.entities) ? dr.entities.length : 0;
  if (!await confirmDialog({ title: "删除前先看看影响", body: `<div class="mem-quote">${esc(memText(m))}</div>
    <dl class="kv impact"><dt>会删掉</dt><dd>这 1 条记忆</dd><dt>会改动</dt><dd>影响 ${n} 条实体（把这条从它们的关联里去掉）</dd><dt>先备份为</dt><dd class="mono">${esc(backup)}</dd>${dr.backupExists ? `<dt></dt><dd class="faint">已有同名备份，旧的会改名为 .prev-&lt;时间&gt;.json 保留</dd>` : ""}<dt>备份大小</dt><dd>${dr.backupBytes != null ? bytes(dr.backupBytes) : "—"}${dr.vectorDims ? ` · 含 ${dr.vectorDims} 维向量` : ""}</dd><dt>原因</dt><dd>${rs ? esc(rs) : `<span class="faint">没写</span>`}</dd></dl>
    <div class="faint fs">这一步还什么都没动。备份会校验后才删除，之后可以在「删除备份」里恢复。</div>`, ok: "继续" })) return;
  if (!await confirmDialog({ title: "确定删除这条记忆？", body: `先备份，再从她的记忆里删掉。大约 30 秒后她就不会再想起这件事。`, ok: "备份并删除", danger: true })) return;
  try { const r = await api.memDelete(m.id, rs, false); toast(`已删除，备份为 ${r.backup || backup}${r.entitiesUpdated != null ? `，更新了 ${r.entitiesUpdated} 条实体` : ""}`); after?.(); }
  catch (x) { toast(x.message); }
}
async function memFilesView(v, file) {
  if (file) { let d; try { d = await api.memFile(file); } catch (x) { const msg = { 400: "文件名不太对", 403: "这个文件不让看", 404: "这个文件不在了", 413: "文件太大了（超过 512KB），这里放不下" }[x.status] || x.message; return paint(v, top("记忆", file, `<a class="iconbtn" href="#/memory/files" aria-label="返回">${ic("back")}</a>`) + `<div class="card empty"><b>📄</b>${esc(msg)}</div>`); } const txt = d.content ?? "";
    return paint(v, top("记忆", file, `<a class="iconbtn" href="#/memory/files" aria-label="返回">${ic("back")}</a>`) + `<article class="card md" style="overflow-wrap:anywhere">${/\.md$/i.test(file) ? md(txt) : `<pre class="code">${esc(txt)}</pre>`}</article>`); }
  const d = await api.memFiles(); const fs = (d.files || []).sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  paint(v, top("记忆", "记忆文件") + memTabs("files") + `<div class="faint fs" style="margin:0 0 10px">${esc(d.root || "workspace/memory")} 里的文件，只能看。</div>` + (fs.length ? `<div class="list">${fs.map(f => { const n = f.file; return `<a class="row" href="#/memory/files/${encodeURIComponent(n)}"><span class="stk-s ph">📄</span><div class="grow"><div class="t mono" style="font-size:13.5px;overflow-wrap:anywhere">${esc(n)}</div><div class="d">${f.size != null ? bytes(f.size) : ""}${f.mtime ? " · " + fmtTime(f.mtime) : ""}</div></div><span class="faint">›</span></a>`; }).join("")}</div>` : `<div class="card empty">没有记忆文件</div>`));
}
async function memBackupsView(v) {
  await memCtx();
  const d = await api.memBackups(); const bs = d.backups || []; const rt = d.retention || {};
  const root = paint(v, top("记忆", "删除备份") + memTabs("backups") + `<div class="faint fs" style="margin:0 0 10px">删掉的记忆都先备份在这里，可以原样恢复。备份保留 ${rt.days ?? 90} 天、最多 ${rt.maxFiles ?? 500} 份，更早的会在下次删除时清掉。</div>` +
    (bs.length ? `<div class="list">${bs.map(b => b.error ? `<div class="row mem-bk"><span class="stk-s ph">⚠️</span><div class="grow"><div class="t">这份备份读不出来（${esc(b.error)}）</div><div class="d mono" style="font-size:11.5px;overflow-wrap:anywhere">${esc(b.file)}</div></div></div>` : `<div class="row mem-bk"><div class="grow"><div class="mem-t">${esc(b.preview || "")}</div><div class="d">${b.backedUpAt ? "删于 " + fmtTime(b.backedUpAt) : ""}${b.reason ? " · " + esc(b.reason) : ""}${b.user_id ? " · " + esc(uidTxt(b.user_id)) : ""}${b.entities ? ` · 影响 ${b.entities} 条实体` : ""}</div><div class="d mono" style="font-size:11.5px;overflow-wrap:anywhere">${esc(b.file)}</div></div>${b.restoredAt ? `<span class="pill ok">已恢复 · ${fmtTime(b.restoredAt)}</span>` : `<button class="btn sm" data-rs="${esc(b.file)}">恢复</button>`}</div>`).join("")}</div>` : `<div class="card empty"><b>🗂️</b>还没有删除过记忆</div>`));
  root.addEventListener("click", async e => { const b = e.target.closest("[data-rs]"); if (!b) return; const x = bs.find(y => y.file === b.dataset.rs);
    if (!await confirmDialog({ title: "恢复这条记忆？", body: `<div class="mem-quote">${esc(x?.preview || "")}</div>会按备份原样放回（不重新计算），并重新关联到 ${x?.entities ?? 0} 条实体。大约 30 秒后她就能想起来。`, ok: "恢复" })) return;
    b.disabled = true; try { const r = await api.memRestore(b.dataset.rs); toast(`已恢复${r?.entitiesRestored != null ? `，重新关联了 ${r.entitiesRestored} 条实体` : ""}`); route(); } catch (x2) { b.disabled = false; toast(x2.status === 400 ? "这条记忆还在，不用恢复" : x2.status === 409 ? "这份备份来自另一个记忆库，不能恢复到这里" : x2.message); } });
}

// ---------- v2.9 原生 CLI（无记忆、无人设；完整权限） ----------
const CLI_MAX = 32000;
const cliDenied = `<div class="card empty"><b>🔒</b>原生 CLI 只有主人能用，你的账号没有这个权限。</div>`;
const cliModels = t => (t?.models || []).map(m => typeof m === "string" ? { id: m, name: m } : { id: m.id ?? m.value ?? m.name, name: m.name || m.label || m.id, def0: !!(m.default || m.isDefault) }).filter(m => m.id).map((m, _, a) => ({ ...m, def: t.defaultModel ? m.id === t.defaultModel : m.def0 }));
// 快慢按模型 id 匹配（API.md v2.9.1 速度说明）
const cliSpeed = (tool, model) => tool !== "antigravity" ? null : /gpt-oss/i.test(model || "") ? { tag: "快 · 几秒", wait: "这个模型很快，通常几秒就好" } : { tag: "慢 · 约 20–120 秒", wait: "Antigravity 比较慢，这个模型一般要 20 秒到 2 分钟，请耐心等等" };
const cliWaitTxt = s => cliSpeed(s.tool, s.model || CLI_TOOLS?.find(t => t.id === s.tool)?.defaultModel)?.wait || (s.tool === "antigravity" ? "Antigravity 比较慢，一般要 1–2 分钟，请耐心等等" : "稍等一下，结果会一点点出来");
const CLI_TOOL_NM = { claude: "Claude Code", codex: "Codex", gemini: "Gemini CLI", antigravity: "Antigravity" };
let CLI_TOOLS = null;
const cliTools = async refresh => { try { const d = await api.cliTools(refresh); CLI_TOOLS = Array.isArray(d) ? d : d?.tools || []; } catch (e) { if (!CLI_TOOLS) CLI_TOOLS = []; if (refresh) toast(e.message); } return CLI_TOOLS; };
const cliToolNm = id => CLI_TOOLS?.find(t => t.id === id)?.name || CLI_TOOL_NM[id] || id;
const cliState = t => !t.available ? ["不可用", "bad"] : t.authed === false ? ["未登录", "warn"] : ["可用", "ok"];
const cliWarn = `<div class="cli-warn" role="alert">⚠️ <b>完整权限 · 可执行服务器命令</b><span>这里没有记忆和人设，指令会直接在服务器上运行，请看清再发。</span></div>`;
const cliStr = x => x == null ? "" : typeof x === "string" ? x : JSON.stringify(x, null, 2);
function cliMsg(m) {
  if (m.role === "user") return `<div class="msg user cli-u"><div class="who">你</div>${m.text ? `<div class="body">${esc(m.text)}</div>` : ""}${attHtml(m.attachments)}</div>`;
  if (m.role === "tool") { const out = cliStr(m.output); return `<details class="cli-tool"><summary>🔧 <b>${esc(m.name || "工具")}</b> <span class="faint">${esc(cliStr(m.input).replace(/\s+/g, " ").slice(0, 80))}</span></summary>${!m.input && !out ? `<div class="faint fs">（没有输入和输出）</div>` : ""}${m.input ? `<div class="faint fs">输入</div><pre>${esc(cliStr(m.input))}</pre>` : ""}${out ? `<div class="faint fs">输出</div><pre>${esc(out)}</pre>` : ""}</details>`; }
  if (m.role === "error") return `<div class="cli-err">${esc(m.text || "出错了")}</div>`;
  return `<div class="msg assistant md cli-a">${md(m.text || "")}</div>`;
}
function cliNewSheet(after) {
  const draw = (el, tools) => { el.querySelector("#ct").innerHTML = tools.length ? tools.map(t => { const [st, cls] = cliState(t); const ok = t.available && t.authed !== false; return `<button type="button" class="row cli-pick" data-tool="${esc(t.id)}" ${ok ? "" : "disabled aria-disabled=\"true\""}><div class="grow"><div class="t">${esc(t.name || cliToolNm(t.id))} <span class="faint fs">${esc(t.version || "")}</span></div>${!ok && t.reason ? `<div class="d">${esc(t.reason)}</div>` : ""}</div><span class="pill ${cls}">${st}</span></button>`; }).join("") : `<div class="card empty">读不到工具列表</div>`; };
  sheet(`<h2>新建 CLI 会话</h2>${cliWarn}<label class="field"><span>标题 <span class="faint fs">（可不填，首次运行后自动取）</span></span><input class="input" id="cti" maxlength="80" placeholder="新会话"></label>
    <div class="row-h"><span class="faint fs">选一个工具</span><button type="button" class="btn sm" data-x="rf">↻ 刷新状态</button></div><div class="list" id="ct"><div class="skel" style="height:120px"></div></div>
    <div id="cmw" hidden><label class="field" style="margin-top:12px"><span>模型</span><select class="input" id="cmd"></select></label><button type="button" class="btn primary" data-x="go" style="width:100%">用 <span id="cmt"></span> 开始</button></div>`, async (el, close) => {
    let pick = null;
    const create = async (tool, btn) => { btn.disabled = true; const act = async fn => { try { return await fn(); } catch (x) { toast(x.code === "forbidden" ? "原生 CLI 只有主人能用" : x.code === "not_installed" ? `「${cliToolNm(tool)}」未安装或不可用` : x.code === "not_authed" ? `「${cliToolNm(tool)}」未登录` : x.status === 400 ? "这个模型不在可选列表里，点「刷新状态」后再选一次" : x.message); return null; } }; const md0 = el.querySelector("#cmd").value; const s = await act(() => api.cliCreate(tool, el.querySelector("#cti").value.trim(), cliModels(CLI_TOOLS.find(t => t.id === tool)).length ? md0 : undefined)); if (s) { close(true); location.hash = `#/cli/${s.id}`; after?.(); } else btn.disabled = false; };
    draw(el, await cliTools());
    el.querySelector("[data-x=rf]").onclick = async e => { e.target.disabled = true; draw(el, await cliTools(true)); e.target.disabled = false; toast("已刷新"); };
    el.addEventListener("click", async e => {
      if (e.target.closest("[data-x=go]")) return pick && create(pick, e.target.closest("button"));
      const b = e.target.closest("[data-tool]"); if (!b || b.disabled) return;
      const t = CLI_TOOLS.find(x => x.id === b.dataset.tool), ms = cliModels(t);
      if (!ms.length) return create(t.id, b);
      pick = t.id; el.querySelectorAll("[data-tool]").forEach(x => x.toggleAttribute("aria-current", x === b));
      el.querySelector("#cmd").innerHTML = ms.map(m => `<option value="${esc(m.id)}" ${m.def ? "selected" : ""}>${esc(m.name)}${m.def ? "（默认）" : ""}${cliSpeed(t.id, m.id) ? " — " + cliSpeed(t.id, m.id).tag : ""}</option>`).join("");
      el.querySelector("#cmt").textContent = t.name || cliToolNm(t.id); el.querySelector("#cmw").hidden = false;
    });
  }, "clinew");
}
VIEWS.cli = async (v, id) => {
  if (!CAN_CLI) return paint(v, top("原生 CLI") + cliDenied);
  let list; try { [list] = await Promise.all([api.cliSessions(), cliTools()]); } catch (e) { if (e.status === 403 && e.code === "forbidden") return paint(v, top("原生 CLI") + cliDenied); throw e; }
  const ss = Array.isArray(list) ? list : list?.sessions || [];
  const root = paint(v, top("原生 CLI", "", `<button class="iconbtn" data-x="new" aria-label="新建会话">＋</button>`) + cliWarn + `
    <div class="cli ${id ? "has-sel" : ""}"><aside class="cli-list"><div class="row-h"><span class="faint fs">${ss.length} 个会话</span><button type="button" class="btn sm primary" data-x="new">＋ 新建</button></div><div id="cl"></div></aside><section class="cli-pane" id="cp"></section></div>`);
  const drawList = () => { $("#cl", root).innerHTML = ss.length ? `<div class="list">${ss.map(s => `<a class="row cli-s" href="#/cli/${esc(s.id)}" ${s.id === id ? 'aria-current="page"' : ""}><div class="grow"><div class="t">${s.running ? `<span class="dot run"></span>` : ""}${esc(s.title || "新会话")}</div><div class="d">${esc(cliToolNm(s.tool))}${s.model ? " · " + esc(s.model) : ""} · ${s.updatedAt ? ago(s.updatedAt) : ""}${s.running ? " · 运行中" : ""}</div></div><span class="faint">›</span></a>`).join("")}</div>` : `<div class="card empty"><b>⌨️</b>还没有会话，点「新建」开始</div>`; };
  drawList();
  root.addEventListener("click", e => { if (e.target.closest("[data-x=new]")) cliNewSheet(); });
  const pane = $("#cp", root);
  if (!id) return cliQuick(pane, { ss, drawList });
  return cliPane(pane, id, { ss, drawList });
};
// 还没选会话：可以直接开始——第一次加附件或发送时才创建会话，然后切到完整会话视图（附件和文字原样带过去）
function cliQuick(pane, ctx) {
  const usable = (CLI_TOOLS || []).filter(t => t.available && t.authed !== false);
  if (!usable.length) { pane.innerHTML = `<div class="card empty cli-ph"><b>⌨️</b>选一个会话，或者新建一个</div>`; return; }
  pane.innerHTML = `<div class="cli-h"><div class="grow"><b>新的 CLI 会话</b><div class="faint fs">直接输入就开始，发送或加附件时自动创建</div></div></div>
    <div class="cli-msgs"><div class="faint fs cli-ph">⌨️ 也可以在左边选一个已有会话</div></div>
    <form class="cli-comp" id="cf"><label class="field cli-tsel"><span>工具</span><select class="input" id="qt">${usable.map(t => `<option value="${esc(t.id)}">${esc(t.name || cliToolNm(t.id))}</option>`).join("")}</select></label>
      <div class="att-tray" id="tray" hidden></div><div class="att-drop" aria-hidden="true">松手就能添加附件</div>
      <textarea class="input" id="cin" rows="3" placeholder="输入指令… (Ctrl/⌘+Enter 发送)" aria-label="指令"></textarea><div class="cli-cb">${attBtns()}<span class="faint fs" id="cc">0 / ${CLI_MAX}</span><button class="btn primary" id="cs" type="submit">发送</button></div></form>`;
  const form = $("#cf", pane), cin = $("#cin", pane), qt = $("#qt", pane);
  let made = null, making = null;
  const ensure = () => making ||= (async () => {
    const t = CLI_TOOLS.find(x => x.id === qt.value), m = cliModels(t).find(x => x.def)?.id;
    try { made = await api.cliCreate(qt.value, "", m); } catch (x) { making = null; toast(x.code === "not_installed" ? "这个工具未安装" : x.code === "not_authed" ? "这个工具未登录" : x.message); throw x; }
    qt.disabled = true; history.replaceState(null, "", `#/cli/${made.id}`); ctx.ss.unshift(made); ctx.drawList(); return made.id;
  })();
  const tray = attachTray({ scope: "cli", ensureSession: ensure, onChange: () => { $("#cs", pane).disabled = tray.busy(); } });
  tray.mount($("#tray", pane)); tray.bind(form, cin); loadLimits();
  cin.oninput = () => { $("#cc", pane).textContent = `${[...cin.value].length} / ${CLI_MAX}`; };
  cin.onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = async e => {
    e.preventDefault(); const text = cin.value.trim(); if (!text && !tray.count()) return;
    const blk = tray.blocker(); if (blk) return toast(blk);
    try { const id = await ensure(); cliPane(pane, id, { ...ctx, tray, text, autoSend: true }); } catch {}
  };
}
async function cliPane(pane, id, ctx) {
  const { ss, drawList } = ctx;
  let d; try { d = await api.cliGet(id); } catch (e) { pane.innerHTML = `<div class="card empty">${e.code === "forbidden" ? "原生 CLI 只有主人能用" : e.status === 404 ? "这个会话不在了" : esc(e.message)}</div>`; return; }
  const sess = d.session || {}, msgs = d.messages || [];
  let running = !!sess.running, ctrl = null;
  pane.innerHTML = `<div class="cli-h"><a class="iconbtn cli-back" href="#/cli" aria-label="返回会话列表">${ic("back")}</a><div class="grow"><b>${esc(sess.title || "新会话")}</b><div class="faint fs">${esc(cliToolNm(sess.tool))}${sess.model ? " · " + esc(sess.model) : ""} · 无记忆 · 无人设</div></div><button class="btn sm danger" data-x="del">${ic("trash")}删除</button></div>
    <div class="cli-msgs" id="cm" aria-live="polite">${msgs.length ? msgs.map(cliMsg).join("") : `<div class="faint fs cli-ph">发一条指令开始吧。单次最多运行 ${sess.tool === "antigravity" ? 15 : 10} 分钟，同时只能跑一个会话。</div>`}</div>
    <div class="cli-run" id="cr" hidden><span class="dot run"></span><span id="crt">运行中…</span><button class="btn sm danger" data-x="stop">■ 停止</button></div>
    <form class="cli-comp" id="cf"><div class="att-tray" id="tray" hidden></div><div class="att-drop" aria-hidden="true">松手就能添加附件</div><textarea class="input" id="cin" rows="3" maxlength="${CLI_MAX + 1000}" placeholder="输入指令… (Ctrl/⌘+Enter 发送)" aria-label="指令"></textarea><div class="cli-cb">${attBtns()}<span class="faint fs" id="cc">0 / ${CLI_MAX}</span><button class="btn primary" id="cs" type="submit">发送</button></div></form>`;
  const cm = $("#cm", pane), cin = $("#cin", pane), cs = $("#cs", pane), cr = $("#cr", pane), crt = $("#crt", pane);
  const scroll = () => { cm.scrollTop = cm.scrollHeight; };
  const len = () => [...cin.value].length;
  pane.closest(".cli")?.classList.add("has-sel");
  const tray = ctx.tray || attachTray({ scope: "cli", ensureSession: async () => id });
  const sync = () => { const n = len(); $("#cc", pane).textContent = `${n} / ${CLI_MAX}`; $("#cc", pane).classList.toggle("over", n > CLI_MAX); cs.disabled = running || (!cin.value.trim() && !tray.count()) || n > CLI_MAX || tray.busy(); cs.title = tray.busy() ? "附件还在上传" : ""; cr.hidden = !running; };
  tray.mount($("#tray", pane)); tray.bind($("#cf", pane), cin); loadLimits();
  tray.onChange = sync;
  cm.addEventListener("click", e => { const f = e.target.closest("[data-full]"); if (f) lightbox(f.dataset.full, f.getAttribute("aria-label")); });
  let t0 = 0; const tick = () => { if (running) crt.textContent = t0 ? `运行中… ${Math.round((Date.now() - t0) / 1000)} 秒` : "还在运行（可能是之前发起的）…"; };
  viewInterval(pane, tick, 1000);
  const reload = async () => { try { const n = await api.cliGet(id); cm.innerHTML = (n.messages || []).map(cliMsg).join(""); running = !!n.session?.running; sync(); scroll(); } catch {} };
  if (running) { viewInterval(pane, () => running && !ctrl && reload(), 3000); tick(); }
  sync(); scroll();
  cin.oninput = sync;
  if (ctx.text) { cin.value = ctx.text; sync(); }
  if (ctx.autoSend) setTimeout(() => $("#cf", pane).requestSubmit(), 0);
  cin.onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("#cf", pane).requestSubmit(); } };
  $("#cf", pane).onsubmit = async e => {
    e.preventDefault(); if (running) return; const typed = cin.value.trim(); if (!typed && !tray.count()) return;
    const blk = tray.blocker(); if (blk) return toast(blk);
    const atts = tray.items.filter(x => x.st === "ok").map(x => x.res), ids = atts.map(a => a.id);
    const prompt = typed; // v2.10.1：只发附件时 prompt 可以为空，后端补默认文字
    if ([...prompt].length > CLI_MAX) return toast(`太长了，最多 ${CLI_MAX} 字`);
    cm.querySelector(".cli-ph")?.remove();
    cm.insertAdjacentHTML("beforeend", cliMsg({ role: "user", text: prompt, attachments: atts })); scroll();
    running = true; t0 = Date.now(); ctrl = new AbortController(); cin.value = ""; const kept = [...tray.items]; tray.clear(); sync(); tick();
    let cur = null, txt = "", got = false;
    cm.insertAdjacentHTML("beforeend", `<div class="cli-wait"><div class="cli-spin" aria-hidden="true"></div><div><b>${esc(cliToolNm(sess.tool))} 正在思考…</b><div class="fs">${esc(cliWaitTxt(sess))}</div><div class="fs faint">已等待 <span class="cw-s">0</span> 秒</div></div></div>`); scroll();
    const wait = cm.lastElementChild, wt = viewInterval(pane, () => { const n = wait.querySelector(".cw-s"); if (n) n.textContent = Math.round((Date.now() - t0) / 1000); }, 1000);
    const unwait = () => { if (!got) { got = true; wait.remove(); stopViewInterval(wt); } };
    let lastErr = "";
    const bubble = () => { if (!cur) { cm.insertAdjacentHTML("beforeend", `<div class="msg assistant md cli-a"></div>`); cur = cm.lastElementChild; txt = ""; } return cur; };
    try {
      await api.cliRun(id, prompt, (ev, j) => {
        if (ev !== "start" && ev !== "error") unwait();
        if (ev === "delta") { const b = bubble(); txt += j?.text || ""; b.innerHTML = md(txt); }
        else if (ev === "tool") { cur = null; cm.insertAdjacentHTML("beforeend", cliMsg({ role: "tool", ...j })); }
        else if (ev === "error") { unwait(); cur = null; lastErr = j?.message || ""; cm.insertAdjacentHTML("beforeend", cliMsg({ role: "error", text: j?.message })); }
        else if (ev === "done") { const dup = { cancelled: /取消|停止/, timeout: /超时/ }[j?.reason]; if (dup && dup.test(lastErr)) cm.querySelectorAll(".cli-err").length && [...cm.querySelectorAll(".cli-err")].at(-1).remove(); const why = j?.reason === "cancelled" ? "已停止" : j?.reason === "timeout" ? "超时，已终止" : j?.exitCode === 0 ? "完成" : j?.exitCode == null ? "已结束" : `结束（退出码 ${j.exitCode}）`; cm.insertAdjacentHTML("beforeend", `<div class="cli-done ${j?.reason || (j?.exitCode === 0 ? "ok" : "bad")}">${why}${j?.durationMs != null ? ` · 用时 ${(j.durationMs / 1000).toFixed(1)} 秒` : ""}</div>`); }
        scroll();
      }, ctrl.signal, ids);
    } catch (x) {
      unwait(); cm.lastElementChild?.classList.contains("cli-u") && cm.lastElementChild.remove();
      tray.items.push(...kept); tray.mount($("#tray", pane));
      cin.value = typed;
      if (x.status === 404 && ids.length) { try { await api.cliGet(id); tray.expire(); x.code = "expired"; } catch {} }
      const nm = cliToolNm(sess.tool), msg = x.code === "expired" ? "附件已过期，请点 ↻ 重新上传后再发" : x.code === "too_many_attachments" ? `附件太多了，每条最多 ${(LIMITS || LIMITS0).maxPerMessage} 个` : x.code === "forbidden" ? "原生 CLI 只有主人能用" : x.code === "not_authed" ? `「${nm}」未登录${x.message ? "：" + x.message : ""}` : x.code === "not_installed" ? `「${nm}」未安装${x.message ? "：" + x.message : ""}` : x.status === 429 ? "已经有别的会话在运行了，等它跑完再来" : x.status === 409 ? "这个会话正在运行，等它结束或先停止" : x.status === 413 ? `太长了，最多 ${CLI_MAX} 字` : x.message;
      cm.insertAdjacentHTML("beforeend", `<div class="cli-err">${esc(msg)}</div>`); scroll();
    }
    unwait(); running = false; ctrl = null; t0 = 0; sync();
    api.cliSessions().then(l => { ss.splice(0, ss.length, ...(Array.isArray(l) ? l : l?.sessions || [])); drawList(); }).catch(() => {});
  };
  pane.addEventListener("click", async e => {
    if (e.target.closest("[data-x=stop]")) { const b = e.target.closest("button"); b.disabled = true; try { await api.cliCancel(id); toast("已请求停止"); } catch (x) { toast(x.status === 409 ? "已经不在运行了" : x.message); if (x.status === 409 && !ctrl) { running = false; sync(); } } b.disabled = false; }
    if (e.target.closest("[data-x=del]")) {
      if (!await confirmDialog({ title: "删除这个 CLI 会话？", body: `「${esc(sess.title || "新会话")}」的聊天记录会被删掉${running ? "，正在运行的任务也会被终止" : ""}。服务器上的工作文件不会删除。`, ok: "删除", danger: true })) return;
      if (!await confirmDialog({ title: "真的要删吗？", body: "删除后记录无法找回。", ok: "确定删除", danger: true })) return;
      if (await act(() => api.cliDelete(id), "已删除")) { ctrl?.abort(); location.hash = "#/cli"; }
    }
  });

}
// ---------- v2.12 小脾气参数（记仇小本本 / 群梗回旋镖 / 吃醋） ----------
const FUN_GK_RE = /^group:[0-9a-f]{32}$/; // 词典和群聊设置
const funWords = s => { const seen = new Set(); return String(s || "").split(/[,，、\s]+/).map(x => x.trim()).filter(x => { const n = x.replace(/\s+/g, "").toLowerCase(); if (!n || seen.has(n)) return false; seen.add(n); return true; }); }; // 关键词/叫法：按逗号、顿号、空格拆
let GAG_ADD_GROUP = "", LEX_GROUP = ""; // 记住手工收录 / 黑话词典里选的群

const FUN_TABS = [["", "设置"], ["grudges", "记仇本"], ["gags", "群梗"], ["lexicon", "黑话词典"], ["trash", "备份"]];
const FUN_SEC = {
  grudge: { t: "记仇小本本", d: "把群友的「黑历史」记下来，偶尔翻旧账", ov: ["recallProbability", "recallCooldownDays"],
    f: [["recallProbability", "翻旧账概率", "", 0, 1, 0.01, "p"], ["recallCooldownDays", "同一人冷却", "天", 1, 365], ["maxEntriesPerPerson", "每人最多记", "条", 1, 200], ["maxQuoteChars", "每条最长", "字", 10, 200]],
    ph: [["optOutPhrase", "不想被记的口令"], ["clearPhrase", "撕本本口令"]] },
  gag: { t: "群梗回旋镖", d: "群里刷屏的梗，过几天再丢回来", ov: ["minScore", "minDistinctPeople", "perGroupDailyCap"],
    f: [["minScore", "成梗分数至少", "分", 1, 50], ["minDistinctPeople", "至少几个人参与", "人", 1, 20], ["windowMin", "统计窗口", "分钟", 1, 60], ["cooldownDays", "同一梗冷却", "天", 0, 365], ["maxUses", "每个梗最多用", "次", 1, 100], ["perGroupDailyCap", "每群每天最多", "次", 0, 50]],
    hint: `点<a href="#/persona#gags">群梗</a>里的「找出候选」才会统计。符合门槛的内容只进候选，必须手动确认才会收录。`,
    ph: [["optOutPhrase", "别拿我的话玩梗"], ["deletePhrase", "删梗口令"]] },
  jealousy: { t: "吃醋", d: "看到群友夸别的机器人时小小吃个醋", ov: ["tierA", "tierB", "tierBProbability", "groupCooldownMin"],
    f: [["tierBProbability", "B 档触发概率", "0–1", 0, 1, 0.01, "p"], ["perPersonDailyCap", "每人每天最多", "次", 0, 20], ["personCooldownMin", "同一人冷却", "分钟", 0, 1440], ["groupCooldownMin", "同一群冷却", "分钟", 0, 1440]],
    b: [["tierA", "被@或被回复时吃醋", "A 档"], ["tierB", "主动插嘴吃醋", "B 档 · 每群每天最多 3 次，概率 0.3 表示 30%"]],
    ph: [["optOutPhrase", "不想看她吃醋的口令"]] },
  lexicon: { t: "黑话词典", d: "遇到群内用语或熟悉的群友时，给星野提示", ov: ["maxSlang", "maxNames"],
    hint: `到<a href="#/persona#lexicon">黑话词典</a>维护词条和称呼。这里控制聊天时的提示，每项设为 0 可单独关闭。`,
    f: [["maxSlang", "每轮最多提示黑话", "条", 0, 10], ["maxNames", "每轮最多提示称呼", "条", 0, 10]],
    b: [["includeDerogatory", "包含标成贬义的词条和称呼", "默认跳过这类内容"]], ph: [] },
};
let FUN_LOCK = {}; // requires 里的 "sec.key"：只显示存储值，不允许改，也不发送
const funLk = (sec, k) => FUN_LOCK[`${sec}.${k}`] || "";
const FUN_KIND = { all: "全部", grudge: "记仇", gag: "群梗", jealousy: "吃醋", lexicon: "黑话词典" };
function toggleOptOut(current, key) {
  if (key === "all") return ["all"];
  const kinds = new Set(current);
  if (kinds.has("all")) return [key];
  if (!kinds.delete(key)) kinds.add(key);
  if (!kinds.size) { toast("要恢复所有效果，请点「移出」"); return current; }
  return [...kinds];
}
const funErr = x => x.status === 400 ? scrub(x.message) : x.status === 404 ? "已经不在了，刷新看看" : x.message;
const funName = (id, n) => aliasFor(id) || n || shortId(id);
const funGroupName = (k, groups) => groups.find(g => g.k === k)?.name || aliasFor(k.slice(6)) || "群 " + shortId(k.slice(6).toUpperCase());
const twice = async (t1, b1, t2, b2, ok) => await confirmDialog({ title: t1, body: b1, ok: "继续", danger: true }) && await confirmDialog({ title: t2, body: b2, ok, danger: true });
// Only refresh the editor that issued this request. The user may already
// be editing a different open section when the response arrives.
async function reloadPersonaEditor(root) {
  const body = root.closest(".v3body");
  if (!root.isConnected) return;
  if (!body || typeof V3 === "undefined" || !V3) return route();
  if (!V3.el.contains(body)) return;
  const topic = TOPIC[V3.k], sec = topic?.secs.find(x => x.id === body.dataset.v3sec);
  if (sec) await v3renderSec(topic, sec, body);
}
async function submitPersonaEditor(root, request, success, message) {
  if (root.hasAttribute("inert")) return;
  root.setAttribute("inert", ""); root.setAttribute("aria-busy","true");
  try {
    const r = await request();
    if (!root.isConnected) return;
    toast(success(r));
    await reloadPersonaEditor(root);
  } catch (x) {
    if (!root.isConnected) return;
    if (x?.status === 409) {
      root.dataset.personaConflict = "1";
      const bar = root.querySelector(".savebar");
      if (bar) {
        bar.hidden = false;
        bar.querySelector("[data-reset]").textContent = "放弃并重读";
        bar.querySelector("[data-save]").disabled = true;
      }
    }
    toast(message(x));
  } finally {
    root.removeAttribute("inert"); root.removeAttribute("aria-busy");
  }
}
VIEWS.fun = async (v, sub) => {
  const tab = FUN_TABS.some(t => t[0] === sub) ? sub : "";
  const tabs = `<div class="toolbar"><div class="seg stk-tabs" role="tablist">${FUN_TABS.map(([k, t]) => `<a role="tab" href="#/fun${k ? "/" + k : ""}" aria-pressed="${k === tab}">${t}</a>`).join("")}</div></div>`;
  const [d, ss] = await Promise.all([api.funParams(), api.sessions().catch(() => ({ sessions: [] })), loadAliases()]);
  const freq = d.requires || {}, known = new Set(Object.entries(FUN_SEC).flatMap(([sec, S]) => [...(S.b || []).map(x => x[0]), ...(S.ov || [])].map(k => `${sec}.${k}`)));
  FUN_LOCK = Object.fromEntries(Object.entries(freq).filter(([k]) => known.has(k)).map(([k, t]) => [k, String(t || "暂不可用")]));
  const fTop = Object.entries(freq).filter(([k]) => !known.has(k));
  const banner = d.consumers === false || fTop.length ? `<div class="fun-warn" role="status">🚧 <b>${d.consumers === false ? "执行端未就绪" : "部分功能有前置条件"}</b>${d.consumers === false ? `<span>${esc(scrub(d.note || "改了也暂时不会影响星野的行为。"))}</span>` : ""}${fTop.length ? `<ul class="hl-req">${fTop.map(([k, t]) => `<li><code>${esc(k)}</code>：${esc(scrub(t))}</li>`).join("")}</ul>` : ""}</div>` : "";
  const groups = [...new Map((ss.sessions || []).map(x => ({x,t:qqTarget(x.key)}))
    .filter(o => o.t?.kind==="group" && /^[a-f0-9]{32}$/i.test(o.t.id))
    .map(o => {const k="group:"+o.t.id.toLowerCase();return [k,{k,name:sessName(o.x)}]})).values()];
  const head = top("小脾气参数", "记仇 · 群梗 · 吃醋 · 黑话词典") + banner + tabs;
  if (tab === "grudges") return funGrudges(v, head, groups);
  if (tab === "gags") return funGags(v, head, groups);
  if (tab === "lexicon") return funLexicon(v, head, groups, d.params);
  if (tab === "trash") { const t = await api.funTrash(); return paint(v, head + `<div class="faint fs" style="margin-bottom:8px">每次修改前的旧文件都会备份在这里。恢复需要后端手动拷回，没有一键恢复。</div>` + ((t.items || []).length ? `<div class="list">${t.items.map(f => `<div class="row"><div class="grow"><div class="t mono" style="font-size:13px;overflow-wrap:anywhere">${esc(f.file)}</div><div class="d">${bytes(f.size)} · ${fmtTime(f.mtime)}</div></div></div>`).join("")}</div>` : `<div class="card empty"><b>🗂️</b>还没有备份</div>`)); }
  return funSettings(v, head, d, groups);
};
function funSettings(v, head, d, groups) {
  const P0 = JSON.parse(JSON.stringify(d.params || {})), DF = d.defaults || {}; let P = JSON.parse(JSON.stringify(P0));
  const sections = Object.keys(FUN_SEC).filter(sec => P[sec] && typeof P[sec] === "object");
  let openGroups = new Set();
  const gks = sec => { const out = groups.map(g => g.k); for (const k of Object.keys(P[sec]?.perGroup || {})) if (!out.includes(k)) out.push(k); return out; };
  const sw = (attr, on, label = "") => `<span class="switch"><input type="checkbox" ${attr} ${on ? "checked" : ""} ${label ? `aria-label="${esc(label)}"` : ""}><i></i></span>`;
  const num = (sec, [k, label, unit, mn, mx, st = 1, kind]) => `<label class="field"><span>${esc(label)}${kind === "p" ? ` <b class="tnum">${Math.round((P[sec][k] ?? 0) * 100)}%</b>` : ""}</span><div class="inrow"><input class="input" type="number" min="${mn}" max="${mx}" step="${st}" inputmode="${st < 1 ? "decimal" : "numeric"}" value="${esc(P[sec][k] ?? "")}" data-fs="${sec}" data-k="${k}" data-min="${mn}" data-max="${mx}" data-int="${st < 1 ? "" : 1}"><span class="faint">${esc(unit || `${mn}–${mx}`)}</span></div></label>`;
  const phrase = (sec, k, label) => `<label class="field"><span>${esc(label)}</span><input class="input" maxlength="20" value="${esc((sec ? P[sec][k] : P[k]) ?? "")}" data-ph="${k}" ${sec ? `data-fs="${sec}"` : ""} autocomplete="off"></label>`;
  const ovInput = (sec, gk, k, c) => { const spec = [...FUN_SEC[sec].f, ...(FUN_SEC[sec].b || [])].find(x => x[0] === k); const isB = (FUN_SEC[sec].b || []).some(x => x[0] === k);
    return isB ? `<label class="tg ${funLk(sec, k) ? "locked" : ""}">${sw(`data-ov="${sec}" data-g="${esc(gk)}" data-k="${k}"${funLk(sec, k) ? " disabled" : ""}`, c[k] ?? P[sec][k], spec[1])}${esc(spec[1])}${funLk(sec, k) ? `<span class="faint">（${esc(scrub(funLk(sec, k)))}）</span>` : c[k] == null ? `<span class="faint">（跟随）</span>` : ""}</label>${c[k] != null && !funLk(sec, k) ? `<button type="button" class="btn sm" data-ovunset="${sec}" data-g="${esc(gk)}" data-k="${k}" aria-label="${esc(spec[1])}跟随默认">跟随默认</button>` : ""}`
      : `<label class="ovf"><span>${esc(spec[1])}</span><input class="input" type="number" min="${spec[3]}" max="${spec[4]}" step="${spec[5] || 1}" value="${esc(c[k] ?? "")}" placeholder="${esc(P[sec][k] ?? "")}" data-ov="${sec}" data-g="${esc(gk)}" data-k="${k}" data-min="${spec[3]}" data-max="${spec[4]}" data-int="${(spec[5] || 1) < 1 ? "" : 1}"></label>`; };
  const secCard = sec => { const S = FUN_SEC[sec], p = P[sec];
    return `<div class="section">${esc(S.t)} <span class="faint fs" style="font-weight:400">${esc(S.d)}</span></div><div class="card form fun-sec ${p.enabled ? "" : "off"}">
      <label class="switchrow"><div class="grow"><b>${esc(S.t)}开关</b></div>${sw(`data-fs="${sec}" data-k="enabled"`, p.enabled)}</label>
      ${S.hint ? `<div class="faint fs">${S.hint}</div>` : ""}
      <div class="fun-reset"><button type="button" class="btn sm" data-secreset="${sec}">↺ ${esc(S.t)}恢复默认…</button></div>
      ${(S.b || []).map(([k, l, h]) => `<label class="switchrow ${funLk(sec, k) ? "locked" : ""}"><div class="grow"><b>${esc(l)}</b><div class="faint fs">${esc(h)}${funLk(sec, k) ? " · " + esc(scrub(funLk(sec, k))) : ""}</div></div>${sw(`data-fs="${sec}" data-k="${k}"${funLk(sec, k) ? " disabled" : ""}`, p[k])}</label>`).join("")}
      ${S.f.map(f => num(sec, f)).join("")}
      ${sec === "jealousy" ? `<div class="field"><span>会让她吃醋的别家机器人 <span class="faint fs">（最多 20 个）</span></span><div class="list flat">${(p.otherBots || []).map((b, i) => `<div class="row fun-bot"><div class="grow"><input class="input" maxlength="20" value="${esc(b.name)}" data-bot="${i}" aria-label="名字"><div class="d mono">${esc(b.id)}</div></div><button type="button" class="btn sm" data-botdel="${i}">移除</button></div>`).join("") || `<div class="faint fs">没有</div>`}</div>${(p.otherBots || []).length < 20 ? `<div class="inrow wrap" style="margin-top:6px"><input class="input" id="nbid" placeholder="32 位 openid" autocomplete="off" style="flex:2;min-width:180px"><input class="input" id="nbn" maxlength="20" placeholder="名字" style="flex:1;min-width:100px"><button type="button" class="btn sm" data-botadd>添加</button></div>` : ""}</div>` : ""}
      ${S.ph.map(([k, l]) => phrase(sec, k, l)).join("")}
      <div class="sub-h">各个群</div>
      <label class="switchrow"><div class="grow"><b>没单独设置的群</b><div class="faint fs">默认开不开</div></div>${sw(`data-fs="${sec}" data-k="defaultEnabled"`, p.defaultEnabled)}</label>
      <div class="list flat">${gks(sec).map(gk => { const c = p.perGroup?.[gk]; const on = c?.enabled ?? !!p.defaultEnabled; const count = S.ov.filter(k => c?.[k] != null).length; const nm = funGroupName(gk, groups);
        return `<div class="fun-g"><div class="row"><div class="grow"><div class="t">${esc(nm)}</div><div class="d">${c ? "单独设置" + (count ? ` · ${count} 项覆盖` : "") : "跟随默认"}</div></div>${c ? `<button type="button" class="btn sm" data-gunset="${sec}" data-g="${esc(gk)}">恢复默认</button>` : ""}${sw(`data-gsw="${sec}" data-g="${esc(gk)}"`, on, nm)}</div>
          <details class="fun-ov" data-fun-group="${esc(sec + ":" + gk)}" ${openGroups.has(sec + ":" + gk) ? "open" : ""}><summary>单群参数（数字留空跟随默认）</summary><div class="fun-ovs">${S.ov.map(k => ovInput(sec, gk, k, c || {})).join("")}</div></details></div>`; }).join("") || `<div class="faint">还没有群会话</div>`}</div>
    </div>`; };
  const optRows = () => Object.entries(P.optOut || {}).filter(([, a]) => a).map(([id, a]) => `<div class="row fun-opt"><div class="grow"><div class="t">${esc(funName(id))}</div><div class="d mono">${esc(shortId(id))}</div><div class="chips">${Object.entries(FUN_KIND).map(([k, t]) => `<button type="button" class="chip" aria-pressed="${a.includes(k)}" data-opt="${esc(id)}" data-kind="${k}">${t}</button>`).join("")}</div></div><button type="button" class="btn sm" data-optdel="${esc(id)}">移出</button></div>`).join("");
  const draw = () => {
    const y = scrollY;
    openGroups = new Set([...root.querySelectorAll("details[data-fun-group][open]")].map(el => el.dataset.funGroup));
    root.querySelector("#ff").innerHTML = `<div class="card form">
        <label class="switchrow"><div class="grow"><b>小脾气总开关</b><div class="faint fs">关闭后，记仇、群梗、吃醋和词典提示都暂停</div></div>${sw(`data-top="enabled"`, P.enabled)}</label>
        ${phrase(null, "killPhrase", "一键全关的暗号")}
        <label class="switchrow"><div class="grow"><b>只认管理员说的暗号</b><div class="faint fs">关掉后谁说都算</div></div>${sw(`data-top="killOwnerOnly"`, P.killOwnerOnly)}</label>
        ${phrase(null, "optOutAllPhrase", "群友一句话退出全部的口令")}
        <div class="faint fs">所有暗号和口令都是 1–20 字，不能重复。</div>
      </div>
      <div class="section" id="fun-optout">退出名单 <span class="faint fs" style="font-weight:400">选中的效果将停用。点单项可从全部切换为只停该项。</span></div>
      <div class="card form"><div class="list flat">${optRows() || `<div class="faint fs">还没有人退出</div>`}</div>
        <div class="inrow wrap" style="margin-top:8px"><input class="input" id="noid" placeholder="群友的 32 位 openid" autocomplete="off" style="flex:1;min-width:200px"><button type="button" class="btn sm" data-optadd>加入（先退出全部）</button></div></div>
      ${sections.map(secCard).join("")}`;
    root.querySelector("#fsb").hidden = !root.dataset.personaConflict && !Object.keys(changes()).length; scrollTo(0, y);
  };
  const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const changes = () => { const o = {};
    for (const k of ["enabled", "killOwnerOnly", "killPhrase", "optOutAllPhrase"]) if (!eq(P[k], P0[k])) o[k] = P[k];
    const oo = {}; for (const id of new Set([...Object.keys(P0.optOut || {}), ...Object.keys(P.optOut || {})])) if (!eq(P.optOut?.[id], P0.optOut?.[id])) oo[id] = P.optOut?.[id] ?? null; if (Object.keys(oo).length) o.optOut = oo;
    for (const sec of sections) { const a = P0[sec] || {}, b = P[sec] || {}, so = {};
      for (const k of Object.keys(b)) if (k !== "perGroup" && !funLk(sec, k) && !eq(a[k], b[k])) so[k] = b[k];
      const pg = {}; for (const g of new Set([...Object.keys(a.perGroup || {}), ...Object.keys(b.perGroup || {})])) if (!eq(a.perGroup?.[g], b.perGroup?.[g])) pg[g] = b.perGroup?.[g] ?? null; // 整项写入
      if (Object.keys(pg).length) so.perGroup = pg; if (Object.keys(so).length) o[sec] = so; }
    return o; };
  const root = paint(v, head + `<div id="ff"></div>` + dirtyBar("fsb", "保存设置"));
  const bad = (t, msg) => { toast(msg); draw(); };
  const numOf = t => { const s = t.value.trim(); if (s === "") return { empty: true }; const n = Number(s), mn = +t.dataset.min, mx = +t.dataset.max; if (!(n >= mn && n <= mx) || (t.dataset.int && !Number.isInteger(n))) return { err: `要在 ${mn}–${mx} 之间${t.dataset.int ? "的整数" : ""}` }; return { n: t.dataset.int ? n : Math.round(n * 100) / 100 }; };
  root.addEventListener("change", e => { const t = e.target, sec = t.dataset.fs, k = t.dataset.k;
    if (t.dataset.top) P[t.dataset.top] = t.checked;
    else if (t.dataset.ph) { const s = t.value.trim(); if (!s || [...s].length > 20 || /\n/.test(s)) return bad(t, "口令要是 1–20 字的一行"); if (sec) P[sec][t.dataset.ph] = s; else P[t.dataset.ph] = s; }
    else if (t.dataset.gsw) { const s2 = t.dataset.gsw, g = t.dataset.g; P[s2].perGroup = { ...(P[s2].perGroup || {}), [g]: { ...(P[s2].perGroup?.[g] || {}), enabled: t.checked } }; }
    else if (t.dataset.ov) { const s2 = t.dataset.ov, g = t.dataset.g, c = { enabled: !!P[s2].defaultEnabled, ...P[s2].perGroup?.[g] }; if (t.type === "checkbox") c[k] = t.checked; else { const r = numOf(t); if (r.err) return bad(t, r.err); if (r.empty) delete c[k]; else c[k] = r.n; } P[s2].perGroup = { ...P[s2].perGroup, [g]: c }; }
    else if (t.dataset.bot != null) { const s = t.value.trim(); if (!s || [...s].length > 20) return bad(t, "名字要 1–20 字"); P.jealousy.otherBots = P.jealousy.otherBots.map((b, i) => i === +t.dataset.bot ? { ...b, name: s } : b); }
    else if (sec && t.type === "checkbox") P[sec][k] = t.checked;
    else if (sec && t.type === "number") { const r = numOf(t); if (r.err || r.empty) return bad(t, r.err || "不能留空"); P[sec][k] = r.n; }
    else return;
    draw(); });
  root.addEventListener("click", async e => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.secreset) { const sec = b.dataset.secreset, nm = FUN_SEC[sec].t;
      if (!await confirmDialog({ title: `${nm}恢复默认？`, body: `这一整段设置（开关、频率、口令、各群设置）都会回到默认值，默认是关闭的。`, ok: "继续", danger: true })) return;
      if (!await confirmDialog({ title: "确定恢复默认吗？", body: "会先备份旧设置，再保存默认值。此页其他未保存的修改会丢失。", ok: "恢复默认", danger: true })) return;
      return submitPersonaEditor(root, () => api.funSet({ [sec]: null }, d.params), r => `${nm}已恢复默认${r?.backup ? "，旧设置已备份" : ""}`, funErr); }
    if (b.dataset.gunset) { const s2 = b.dataset.gunset; P[s2].perGroup = { ...P[s2].perGroup }; delete P[s2].perGroup[b.dataset.g]; return draw(); }
    if (b.dataset.ovunset) { const { ovunset: sec, g, k } = b.dataset, c = P[sec].perGroup?.[g]; if (c && !funLk(sec, k)) delete c[k]; return draw(); }
    if (b.dataset.opt) { const id = b.dataset.opt; P.optOut = { ...P.optOut, [id]: toggleOptOut(P.optOut[id],b.dataset.kind) }; return draw(); }
    if (b.dataset.optdel) { P.optOut = { ...P.optOut }; delete P.optOut[b.dataset.optdel]; return draw(); }
    if (b.hasAttribute("data-optadd")) { const id = root.querySelector("#noid").value.trim().toUpperCase(); if (!/^[0-9A-F]{32}$/.test(id)) return toast("openid 要是 32 位十六进制"); if (P.optOut?.[id]) return toast("已经在名单里了"); P.optOut = { ...(P.optOut || {}), [id]: ["all"] }; return draw(); }
    if (b.dataset.botdel != null) { P.jealousy.otherBots = P.jealousy.otherBots.filter((_, i) => i !== +b.dataset.botdel); return draw(); }
    if (b.hasAttribute("data-botadd")) { const id = root.querySelector("#nbid").value.trim().toUpperCase(), nm = root.querySelector("#nbn").value.trim(); if (!/^[0-9A-F]{32}$/.test(id)) return toast("openid 要是 32 位十六进制"); if (!nm || [...nm].length > 20) return toast("名字要 1–20 字"); if (P.jealousy.otherBots.some(x => x.id === id)) return toast("这个机器人已经在了"); P.jealousy.otherBots = [...P.jealousy.otherBots, { id, name: nm }]; return draw(); }
    if (b.hasAttribute("data-reset")) {
      if (root.dataset.personaConflict) return reloadPersonaEditor(root);
      P = JSON.parse(JSON.stringify(P0)); return draw();
    }
    if (b.hasAttribute("data-save")) { const c = changes(); if (!Object.keys(c).length) return;
      return submitPersonaEditor(root, () => api.funSet(c, d.params), r => `已保存${r?.backup ? "，旧设置已备份" : ""}`, funErr); }
  });
  void DF; draw();
}
async function funGrudges(v, head, groups) {
  const d = await api.funGrudges(); const ps = d.people || [];
  const root = paint(v, head + `<div class="faint fs" style="margin-bottom:8px">星野记下的「旧账」。${d.updatedAt ? "更新于 " + fmtTime(d.updatedAt) : ""}</div>` + (ps.length ? ps.map(p => `<div class="card fun-person"><div class="row-h"><div><b>${esc(funName(p.id, p.name))}</b> ${p.optOut ? `<span class="pill warn">已退出</span>` : ""}<div class="faint fs">${p.entries.length} 条${p.lastRecallAt ? " · 上次翻旧账 " + ago(p.lastRecallAt) : ""}</div></div><button type="button" class="btn sm danger" data-clear="${esc(p.id)}">撕本本</button></div>
      <div class="list flat">${p.entries.map(en => `<div class="row"><div class="grow"><div class="t">「${esc(en.quote)}」</div><div class="d">${esc(funGroupName(en.group, groups))} · ${fmtTime(en.at)}${en.count > 1 ? ` · 记了 ${en.count} 次` : ""}</div></div><button type="button" class="btn sm" data-del="${esc(p.id)}" data-e="${esc(en.id)}" aria-label="删除这条">删除</button></div>`).join("")}</div></div>`).join("") : `<div class="card empty"><b>📒</b>本本还是空的</div>`));
  root.addEventListener("click", async e => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.del) { const p = ps.find(x => x.id === b.dataset.del), en = p.entries.find(x => x.id === b.dataset.e);
      if (!await twice("删除这条记仇？", `<div class="quote">「${esc(en.quote)}」</div>`, "确定删除吗？", "删掉后星野就不会再翻这笔旧账了（旧文件会备份）。", "确定删除")) return;
      try { await api.funGrudgeDel(p.id, en.id); toast("已删除"); route(); } catch (x) { toast(funErr(x)); } }
    if (b.dataset.clear) { const p = ps.find(x => x.id === b.dataset.clear), nm = funName(p.id, p.name);
      if (!await twice(`撕掉${nm}的本本？`, `会清空关于${esc(nm)}的全部 ${p.entries.length} 条记录。`, "真的撕吗？", "撕了就没了（旧文件会备份，恢复要找后端）。", "撕本本")) return;
      try { const r = await api.funGrudgeClear(p.id); toast(`撕掉了 ${r?.removed ?? p.entries.length} 条`); route(); } catch (x) { toast(funErr(x)); } }
  });
}
async function funGags(v, head, groups) {
  const d = await api.funGags(); const gs = d.groups || [];
  const gks = groups.map(g => g.k).filter(k => FUN_GK_RE.test(k)); for (const g of gs) if (FUN_GK_RE.test(g.group || "") && !gks.includes(g.group)) gks.push(g.group); // 会话里没有、但 gags.json 里已有的群也列出来
  if (!gks.includes(GAG_ADD_GROUP)) GAG_ADD_GROUP = gks[0] || "";
  let cand = { groups: [] }, candErr = "";
  try { cand = await api.funGagCandidates(); } catch (x) { if (x?.status === 401) throw x; candErr = x?.message || "候选列表读不到"; }
  const candGroups = (cand.groups || []).filter(g => (g.items || []).length);
  const candHtml = `<div class="section">候选梗 <span class="faint fs" style="font-weight:400">点「找出候选」才去看聊天记录。收录前要你点头，不会自动写进已收录。</span></div>
    <div class="inrow" style="margin-bottom:8px"><button type="button" class="btn" data-gagscan>找出候选</button></div>
    ${candErr ? `<div class="card empty"><b>🛠</b>${esc(candErr)}</div>` : ""}
    ${candGroups.length ? candGroups.map(g => `<div class="section">${esc(funGroupName(g.group, groups))}</div><div class="list">${g.items.map(it => `<div class="row"><div class="grow"><div class="t">「${esc(it.quote)}」</div><div class="d">${esc(it.context || "")}${it.score != null ? " · " + it.score + " 分" : ""}${it.people ? " · " + it.people + " 人" : ""}</div></div><button type="button" class="btn sm primary" data-gagcok="${esc(g.group)}" data-cid="${esc(it.id)}">收录</button><button type="button" class="btn sm" data-gagcno="${esc(g.group)}" data-cid="${esc(it.id)}">不要</button></div>`).join("")}</div>`).join("") : `<div class="card empty"><b>🔎</b>还没有待审核的候选</div>`}`;
  const addForm = `<div class="section">手工收录一个梗</div><div class="card form fun-gag-add">
      <label class="field"><span>群</span><select class="input" id="gagGroup" ${gks.length ? "" : "disabled"}>${gks.map(k => `<option value="${esc(k)}" ${k === GAG_ADD_GROUP ? "selected" : ""}>${esc(funGroupName(k, groups))}</option>`).join("") || `<option value="">还没有群</option>`}</select></label>
      <label class="field"><span>梗的原文 <span class="faint fs">（1–40 字，一行）</span></span><input class="input" id="gagQuote" maxlength="40" placeholder="群里原样的那句话，比如：感觉，不如奶龙" autocomplete="off"></label>
      <label class="field"><span>关键词 <span class="faint fs">（可选，最多 8 个，每个最多 20 字，用逗号、顿号或空格分开；不填就用原文前 20 字）</span></span><input class="input" id="gagKw" placeholder="奶龙、不如" autocomplete="off"></label>
      <label class="field"><span>说明 <span class="faint fs">（可选，最多 40 字，这个梗在群里怎么用）</span></span><input class="input" id="gagCtx" maxlength="40" autocomplete="off"></label>
      <div class="inrow" style="margin-top:8px"><button type="button" class="btn primary" data-gagadd ${gks.length ? "" : "disabled"}>收录</button></div></div>`;
  const root = paint(v, head + `<div class="faint fs" style="margin-bottom:8px">已经收录的群梗。可以手工收录。也可以从聊天记录里找出候选，你点头后才收录。</div>` + (gs.some(g => g.items?.length) ? gs.filter(g => g.items?.length).map(g => `<div class="section">${esc(funGroupName(g.group, groups))}</div><div class="list">${g.items.map(it => `<div class="row"><div class="grow"><div class="t">「${esc(it.quote)}」 ${it.retired ? `<span class="pill">已退役</span>` : ""}${it.promotedToSlang ? `<span class="pill ok">成黑话了</span>` : ""}</div><div class="d">${it.context ? esc(it.context) + " · " : ""}${(it.keywords || []).map(k => "#" + esc(k)).join(" ")}</div><div class="d faint">${it.score} 分 · 用了 ${it.uses} 次${it.lastUsedAt ? " · 上次 " + ago(it.lastUsedAt) : ""} · 收录于 ${fmtTime(it.addedAt)}</div></div><button type="button" class="btn sm" data-g="${esc(g.group)}" data-id="${esc(it.id)}">删除</button></div>`).join("")}</div>`).join("") : `<div class="card empty"><b>🪃</b>还没有收录的梗</div>`) + candHtml + addForm);
  root.addEventListener("change", e => { if (e.target.id === "gagGroup") GAG_ADD_GROUP = e.target.value; });
  root.addEventListener("click", async e => {
    const add = e.target.closest("[data-gagadd]");
    if (add) {
      const group = root.querySelector("#gagGroup").value, quote = root.querySelector("#gagQuote").value.trim();
      const context = root.querySelector("#gagCtx").value.trim(), keywords = funWords(root.querySelector("#gagKw").value);
      if (!FUN_GK_RE.test(group)) return toast("先选一个群");
      if (!quote) return toast("写一下梗的原文");
      if ([...quote].length > 40) return toast("梗的原文最多 40 字");
      if ([...context].length > 40) return toast("说明最多 40 字");
      if (keywords.length > 8) return toast("关键词最多 8 个");
      if (keywords.some(k => [...k].length > 20)) return toast("每个关键词最多 20 字");
      if (!await confirmDialog({ title: "收录这个梗？", body: `<div class="quote">「${esc(quote)}」</div><div class="faint fs">${esc(funGroupName(group, groups))}${keywords.length ? " · " + keywords.map(k => "#" + esc(k)).join(" ") : ""}</div>`, ok: "收录" })) return;
      add.disabled = true;
      try { await api.funGagAdd(group, quote, context, keywords); toast("已收录"); GAG_ADD_GROUP = group; route(); }
      catch (x) { toast(notReady(x) ? "后台还没有手工收录的接口（要等控制台后端更新）" : funErr(x)); add.disabled = false; }
      return;
    }
    const scan = e.target.closest("[data-gagscan]");
    if (scan) {
      scan.disabled = true;
      try { const r = await api.funGagScan(GAG_ADD_GROUP || undefined); toast(r?.added ? `找到 ${r.added} 条新候选` : "没有新的候选"); route(); }
      catch (x) { toast(x?.message || "扫描失败"); scan.disabled = false; }
      return;
    }
    const cok = e.target.closest("[data-gagcok]");
    if (cok) {
      if (!await confirmDialog({ title: "收录这个候选？", body: "收录后，群梗回旋镖才可能用到它。", ok: "收录" })) return;
      try { await api.funGagConfirm(cok.dataset.gagcok, cok.dataset.cid); toast("已收录"); route(); } catch (x) { toast(funErr(x)); }
      return;
    }
    const cno = e.target.closest("[data-gagcno]");
    if (cno) {
      try { await api.funGagCandidateReject(cno.dataset.gagcno, cno.dataset.cid); toast("已忽略"); route(); } catch (x) { toast(funErr(x)); }
      return;
    }
    const b = e.target.closest("[data-id]"); if (!b) return; const it = gs.find(g => g.group === b.dataset.g).items.find(x => x.id === b.dataset.id);
    if (!await twice("删除这个梗？", `<div class="quote">「${esc(it.quote)}」</div>`, "确定删除吗？", "删掉后星野不会再用这个梗（旧文件会备份）。", "确定删除")) return;
    try { await api.funGagDel(b.dataset.g, b.dataset.id); toast("已删除"); route(); } catch (x) { toast(funErr(x)); } });
}
// ---------- 词典和群聊设置 小脾气 → 黑话词典（按群；告诉星野这个词在群里是什么意思） ----------
const LEX_OPENID = /^[0-9A-F]{32}$/;
async function funLexicon(v, head, groups, params) {
  const gks = groups.map(g => g.k).filter(k => FUN_GK_RE.test(k));
  const settings = params?.lexicon;
  for (const k of Object.keys(settings?.perGroup || {})) if (FUN_GK_RE.test(k) && !gks.includes(k)) gks.push(k);
  try { const gd = await api.funGags(); for (const g of gd.groups || []) if (FUN_GK_RE.test(g.group || "") && !gks.includes(g.group)) gks.push(g.group); } catch {}
  if (!gks.includes(LEX_GROUP)) LEX_GROUP = gks[0] || "";
  let d = null, err = null;
  if (LEX_GROUP) { try { d = await api.funLexGet(LEX_GROUP); } catch (x) { if (x?.status === 401) throw x; err = x; } } // 先选群再请求：group 不合法后端会 400
  const L = d?.lexicon && typeof d.lexicon === "object" ? d.lexicon : {};
  const slang = Array.isArray(L.slang) ? L.slang : [], names = Array.isArray(L.names) ? L.names : [];
  const style = L.style && typeof L.style === "object" && !Array.isArray(L.style) ? L.style : {};
  let lexCand = [], lexCandErr = "";
  if (LEX_GROUP) {
    try {
      const cd = await api.funLexCandidates(LEX_GROUP);
      const g = (cd.groups || []).find(x => x.group === LEX_GROUP);
      lexCand = (g?.items || []).filter(x => x.status !== "rejected" && x.status !== "confirmed");
    } catch (x) { if (x?.status === 401) throw x; lexCandErr = x?.message || "候选列表读不到"; }
  }

  const styleGeneral = Array.isArray(style.general) ? style.general.filter(x => typeof x === "string") : [];
  const styleTriggered = Array.isArray(style.triggered) ? style.triggered.filter(x => x && typeof x === "object") : [];
  const pick = `<label class="field"><span>群</span><select class="input" id="lexGroup" ${gks.length ? "" : "disabled"}>${gks.map(k => `<option value="${esc(k)}" ${k === LEX_GROUP ? "selected" : ""}>${esc(funGroupName(k, groups))}</option>`).join("") || `<option value="">还没有群</option>`}</select></label>`;
  const pg = settings?.perGroup?.[LEX_GROUP];
  const limits = settings && LEX_GROUP ? !params.enabled ? "小脾气总开关已关闭" : !settings.enabled ? "黑话词典提示已关闭" : !(pg?.enabled ?? settings.defaultEnabled) ? "本群未开词典提示" : `本群每轮最多提示 ${pg?.maxSlang ?? settings.maxSlang} 条黑话、${pg?.maxNames ?? settings.maxNames} 条称呼` : "";
  const intro = `<div class="faint fs" style="margin-bottom:8px">按群维护词义和称呼，不会拦截消息。${limits ? esc(limits) + "。" : ""}<a href="#/persona#fun">在小脾气里调整开关和数量</a></div>`;
  let body;
  if (!gks.length) body = `<div class="card form">${pick}</div><div class="card empty"><b>📖</b>还没有可选的群</div>`;
  else if (err) body = `<div class="card form">${pick}</div><div class="card empty"><b>🛠</b>${esc(notReady(err) ? "后台还没有黑话词典的接口（要等控制台后端更新）。" : funErr(err))}<div style="margin-top:12px"><button type="button" class="btn" data-lexreload>再试一次</button></div></div>`;
  else body = `<div class="card form">${pick}${d && d.exists === false ? `<div class="faint fs">这个群还没有词典文件，添加第一条时会新建。</div>` : ""}</div>
    <div class="section">黑话 <span class="faint fs" style="font-weight:400">${slang.length} 条</span></div>
    <div class="list">${slang.map((x, i) => `<div class="row"><div class="grow"><div class="t">${esc(x.term)}${x.enabled === false ? ` <span class="pill">已停用</span>` : ""}</div>${x.meaning ? `<div class="d">${esc(x.meaning)}</div>` : ""}${x.example ? `<div class="d faint">例：${esc(x.example)}</div>` : ""}</div><button type="button" class="btn sm" data-lexdel="slang" data-i="${i}">删除</button></div>`).join("") || `<div class="card empty"><b>📖</b>这个群还没有黑话</div>`}</div>
    <div class="card form" style="margin-top:8px"><label class="field"><span>黑话 <span class="faint fs">（最多 40 字）</span></span><input class="input" id="lexTerm" maxlength="40" placeholder="比如：本本" autocomplete="off"></label>
      <label class="field"><span>在群里的意思 <span class="faint fs">（最多 80 字）</span></span><input class="input" id="lexMeaning" maxlength="80" autocomplete="off"></label>
      <div class="inrow" style="margin-top:8px"><button type="button" class="btn primary" data-lexadd="slang">添加黑话</button></div></div>
    <div class="section">候选黑话 <span class="faint fs" style="font-weight:400">点「找出候选」才从聊天记录里找反复出现的说法。含义要你填，点头后才写进词典。不收称呼。</span></div>
    <div class="inrow" style="margin-bottom:8px"><button type="button" class="btn" data-lexscan ${LEX_GROUP ? "" : "disabled"}>找出候选</button></div>
    ${lexCandErr ? `<div class="card empty"><b>🛠</b>${esc(lexCandErr)}</div>` : ""}
    <div class="list">${lexCand.map(it => `<div class="row"><div class="grow"><div class="t">${esc(it.term)}</div><div class="d faint">${it.count != null ? "出现 " + it.count + " 次" : ""}${it.people ? " · " + it.people + " 人" : ""}${it.example ? " · 例：" + esc(it.example) : ""}</div><input class="input" maxlength="80" data-lexmean="${esc(it.id)}" placeholder="这个词在群里是什么意思" autocomplete="off" style="margin-top:6px"></div><button type="button" class="btn sm primary" data-lexcok="${esc(it.id)}">收录</button><button type="button" class="btn sm" data-lexcno="${esc(it.id)}">不要</button></div>`).join("") || `<div class="card empty"><b>🔎</b>这个群还没有待审核的候选</div>`}</div>
    <div class="section">称呼 <span class="faint fs" style="font-weight:400">${names.length} 条 · 按群友的 openid 对应</span></div>
    <div class="list">${names.map((x, i) => `<div class="row"><div class="grow"><div class="t">${esc(x.name || (Array.isArray(x.names) ? x.names[0] : "") || "（没写称呼）")}</div>${Array.isArray(x.names) && x.names.length ? `<div class="d">${x.names.map(n => esc(n)).join("、")}</div>` : ""}<div class="d faint mono">${esc(shortId(String(x.id || "").toUpperCase()))}</div></div><button type="button" class="btn sm" data-lexdel="names" data-i="${i}">删除</button></div>`).join("") || `<div class="card empty"><b>🏷️</b>这个群还没有称呼</div>`}</div>
    <div class="card form" style="margin-top:8px"><label class="field"><span>群友的 32 位 openid</span><input class="input mono" id="lexOid" maxlength="32" autocomplete="off" spellcheck="false"></label>
      <label class="field"><span>称呼</span><input class="input" id="lexName" maxlength="40" placeholder="比如：小明" autocomplete="off"></label>
      <label class="field"><span>其它叫法 <span class="faint fs">（可选，用逗号、顿号或空格分开）</span></span><input class="input" id="lexNames" placeholder="小明、阿明" autocomplete="off"></label>
      <div class="inrow" style="margin-top:8px"><button type="button" class="btn primary" data-lexadd="names">添加称呼</button></div></div>
    <div class="section">入乡随俗的语气 <span class="faint fs" style="font-weight:400">本群需要同时开启<a href="#/persona#fun">黑话词典</a>和<a href="#/persona#humanlike/lexiconStyle">拟人化里的入乡随俗</a>。</span></div>
    <div class="section" style="margin-top:4px">常驻语气 <span class="faint fs" style="font-weight:400">${styleGeneral.length} 条 · 每轮上限在「入乡随俗」中设置</span></div>
    <div class="list">${styleGeneral.map((x, i) => `<div class="row"><div class="grow"><div class="t">${esc(x)}</div></div><button type="button" class="btn sm" data-stylegdel="${i}">删除</button></div>`).join("") || `<div class="card empty"><b>💬</b>这个群还没有常驻语气</div>`}</div>
    <div class="card form" style="margin-top:8px"><label class="field"><span>加一条常驻语气 <span class="faint fs">（最多 40 字）</span></span><input class="input" id="styleGen" maxlength="40" placeholder="比如：语气偏轻松短句" autocomplete="off"></label>
      <div class="inrow" style="margin-top:8px"><button type="button" class="btn primary" data-styleadd="general">添加常驻语气</button></div></div>
    <div class="section">提到某个词才用的语气 <span class="faint fs" style="font-weight:400">${styleTriggered.length} 条</span></div>
    <div class="list">${styleTriggered.map((x, i) => `<div class="row"><div class="grow"><div class="t">${esc(x.term || "（没写词）")}</div>${x.hint ? `<div class="d">${esc(x.hint)}</div>` : ""}</div><button type="button" class="btn sm" data-stylegtdel="${i}">删除</button></div>`).join("") || `<div class="card empty"><b>💬</b>这个群还没有按词触发的语气</div>`}</div>
    <div class="card form" style="margin-top:8px"><label class="field"><span>消息里出现的词 <span class="faint fs">（最多 20 字）</span></span><input class="input" id="styleTrigTerm" maxlength="20" autocomplete="off"></label>
      <label class="field"><span>这时怎么说 <span class="faint fs">（最多 40 字）</span></span><input class="input" id="styleTrigHint" maxlength="40" autocomplete="off"></label>
      <div class="inrow" style="margin-top:8px"><button type="button" class="btn primary" data-styleadd="triggered">添加按词语气</button></div></div>`;
  const root = paint(v, head + intro + body);
  const werr = x => notReady(x) ? "后台还没有黑话词典的接口（要等控制台后端更新）" : funErr(x);
  root.addEventListener("change", e => { if (e.target.id === "lexGroup") { LEX_GROUP = e.target.value; route(); } });
  root.addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-lexreload")) return route();
    if (b.hasAttribute("data-lexscan")) {
      if (!LEX_GROUP) return toast("先选一个群");
      b.disabled = true;
      try { const r = await api.funLexScan(LEX_GROUP); toast(r?.added ? `找到 ${r.added} 条新候选` : "没有新的候选"); route(); }
      catch (x) { toast(x?.message || "扫描失败"); b.disabled = false; }
      return;
    }
    if (b.dataset.lexcok) {
      const inp = root.querySelector(`[data-lexmean="${CSS.escape(b.dataset.lexcok)}"]`);
      const meaning = (inp?.value || "").trim();
      if (!meaning) return toast("先写这个词在群里是什么意思");
      if (!await confirmDialog({ title: "收录这个黑话？", body: "收录后，消息里出现这个词时才会告诉星野它的意思。不是违禁词，不会拦消息。", ok: "收录" })) return;
      try { await api.funLexCandidateConfirm(LEX_GROUP, b.dataset.lexcok, meaning); toast("已收录"); route(); } catch (x) { toast(werr(x)); }
      return;
    }
    if (b.dataset.lexcno) {
      try { await api.funLexCandidateReject(LEX_GROUP, b.dataset.lexcno); toast("已忽略"); route(); } catch (x) { toast(werr(x)); }
      return;
    }
    if (!LEX_GROUP || err) return;
    if (b.dataset.lexadd === "slang") {
      const term = root.querySelector("#lexTerm").value.trim(), meaning = root.querySelector("#lexMeaning").value.trim();
      if (!term) return toast("写一下这个黑话");
      if ([...term].length > 40) return toast("黑话最多 40 字");
      if ([...meaning].length > 80) return toast("意思最多 80 字");
      if (slang.some(x => String(x.term) === term)) return toast("这个群已经有这个黑话了");
      b.disabled = true;
      try { await api.funLexEntry(LEX_GROUP, "slang", meaning ? { term, meaning } : { term }); toast("已添加"); route(); } catch (x) { toast(werr(x)); b.disabled = false; }
      return;
    }
    if (b.dataset.lexadd === "names") {
      const id = root.querySelector("#lexOid").value.trim().toUpperCase(), name = root.querySelector("#lexName").value.trim();
      const list = funWords(root.querySelector("#lexNames").value);
      if (!LEX_OPENID.test(id)) return toast("openid 要是 32 位十六进制");
      if (!name && !list.length) return toast("写一下称呼");
      const all = [...new Set([name, ...list].filter(Boolean))];
      if (names.some(x => String(x.id || "").toUpperCase() === id)) return toast("这个群已经有这位群友的称呼了，想改就先删掉再加");
      b.disabled = true;
      try { await api.funLexEntry(LEX_GROUP, "name", { id, name: name || all[0], names: all }); toast("已添加"); route(); } catch (x) { toast(werr(x)); b.disabled = false; }
      return;
    }
    if (b.dataset.lexdel) {
      const kind = b.dataset.lexdel === "names" ? "names" : "slang", i = +b.dataset.i, list = kind === "names" ? names : slang, it = list[i];
      if (!it) return;
      const label = kind === "names" ? (it.name || (Array.isArray(it.names) ? it.names[0] : "") || shortId(it.id)) : it.term;
      if (!await confirmDialog({ title: `删除这个${kind === "names" ? "称呼" : "黑话"}？`, body: `<div class="quote">${esc(label)}</div>只删这一条，这个群的其它词条和入乡随俗的语气设置都保留。`, ok: "删除", danger: true })) return;
      // 没有单独的删除接口：重新读一遍最新词典，去掉这一条，再整份写回
      b.disabled = true;
      try {
        const cur = await api.funLexGet(LEX_GROUP); const lex = cur?.lexicon && typeof cur.lexicon === "object" ? JSON.parse(JSON.stringify(cur.lexicon)) : {};
        const arr = Array.isArray(lex[kind]) ? lex[kind] : [];
        const j = arr.findIndex(x => it.id != null && x.id != null ? String(x.id).toUpperCase() === String(it.id).toUpperCase() : kind === "slang" ? x.term === it.term : false);
        if (j < 0) { toast("这条已经不在了，刷新看看"); return route(); }
        arr.splice(j, 1); lex[kind] = arr;
        await api.funLexSet(LEX_GROUP, lex); toast("已删除"); route();
      } catch (x) { toast(werr(x)); b.disabled = false; }
    }
    if (b.dataset.styleadd || b.hasAttribute("data-stylegdel") || b.hasAttribute("data-stylegtdel")) {
      const readStyle = lex => {
        const st = lex.style && typeof lex.style === "object" && !Array.isArray(lex.style) ? lex.style : {};
        if (!Array.isArray(st.general)) st.general = [];
        if (!Array.isArray(st.triggered)) st.triggered = [];
        lex.style = st;
        return st;
      };
      b.disabled = true;
      try {
        const cur = await api.funLexGet(LEX_GROUP);
        const lex = cur?.lexicon && typeof cur.lexicon === "object" ? JSON.parse(JSON.stringify(cur.lexicon)) : {};
        const st = readStyle(lex);
        if (b.dataset.styleadd === "general") {
          const phrase = root.querySelector("#styleGen").value.trim();
          if (!phrase) { toast("写一下常驻语气"); b.disabled = false; return; }
          if ([...phrase].length > 40) { toast("常驻语气最多 40 字"); b.disabled = false; return; }
          if (st.general.some(x => String(x) === phrase)) { toast("这条常驻语气已经有了"); b.disabled = false; return; }
          st.general.push(phrase);
        } else if (b.dataset.styleadd === "triggered") {
          const term = root.querySelector("#styleTrigTerm").value.trim();
          const hint = root.querySelector("#styleTrigHint").value.trim();
          if (!term) { toast("写一下消息里出现的词"); b.disabled = false; return; }
          if (!hint) { toast("写一下这时怎么说"); b.disabled = false; return; }
          if ([...term].length > 20) { toast("这个词最多 20 字"); b.disabled = false; return; }
          if ([...hint].length > 40) { toast("这时怎么说最多 40 字"); b.disabled = false; return; }
          if (st.triggered.some(x => String(x.term || "") === term)) { toast("这个词已经有按词语气了"); b.disabled = false; return; }
          st.triggered.push({ term, hint });
        } else if (b.hasAttribute("data-stylegdel")) {
          const i = +b.dataset.stylegdel;
          const phrase = styleGeneral[i];
          if (phrase == null) { toast("这条已经不在了，刷新看看"); return route(); }
          const j = st.general.findIndex(x => String(x) === String(phrase));
          if (j < 0) { toast("这条已经不在了，刷新看看"); return route(); }
          st.general.splice(j, 1);
        } else if (b.hasAttribute("data-stylegtdel")) {
          const i = +b.dataset.stylegtdel;
          const it = styleTriggered[i];
          if (!it) { toast("这条已经不在了，刷新看看"); return route(); }
          const j = st.triggered.findIndex(x => String(x.term || "") === String(it.term || "") && String(x.hint || "") === String(it.hint || ""));
          if (j < 0) { toast("这条已经不在了，刷新看看"); return route(); }
          st.triggered.splice(j, 1);
        }
        await api.funLexSet(LEX_GROUP, lex);
        toast(b.dataset.styleadd ? "已添加" : "已删除");
        route();
      } catch (x) { toast(werr(x)); b.disabled = false; }
      return;
    }
  });
}
// ---------- v2.12 拟人化参数（不提供任何节奏类设置） ----------
// 词典和群聊设置 拟人化新增五个开关（默认全关）。不放进 HL_SEC：只有后台 GET /api/fun/humanlike 的 params 或 defaults 里已有对应键时才能改、才进保存内容；否则显示为关、禁用。
const HLX = [
  { key: "lifeDay", title: "生活日程与状态", blurb: "星野每天有自己的日程和状态，回答不和此刻的状态冲突。" },
  { key: "favourTone", title: "关系语气", blurb: "按互动多少悄悄换语气，不公开好感，也不报数字。" },
  { key: "sulk", title: "记仇后晾一晾", blurb: "记仇很多时，对闲聊先晾几条；正经问题照答。" },
  { key: "lexiconStyle", title: "入乡随俗", blurb: "需同时开启本群的黑话词典。常驻语气设为 0 后，只按触发词提示。" },
];
const HLX_APPLY = ["applyToPrivate", "applyToMain"];
const HLX_KEYS = [...HLX.map(x => x.key), ...HLX_APPLY];
const HLX_OFF = "后台还没接上这个开关，现在保存不了。";
const HL_FEAT = { followup: "追问近况", opinion: "有主见", dontKnow: "老实说不知道", proactive: "主动搭话", quirk: "口癖", mood: "察觉情绪", protect: "护短", morning: "抢早安沙发", robotBit: "被叫人机就破防", mbti: "盲猜 MBTI", hackerBit: "假装黑客·V我50", terseReply: "惜字如金", stubborn: "嘴硬三秒认错" }; // HOSINO-HUMANLIKE-FUN7 v1
// [字段, 标签, 类型, 参数…]  类型：b 开关 / n 数字(min,max,单位,步长) / p 概率 / ph 口令 / tags(上限,每条字数) / seg(选项) / hr 小时
const HL_SEC = [
  ["techMode", "技术模式", "技术话题优先回答问题，暂停玩梗和小脾气", [["enabled", "开启技术模式", "b"], ["stickyMin", "最后一条技术消息后保持", "n", 0, 240, "分钟"], ["keywords", "触发关键词", "tags", 50, 40], ["ownerPhraseOn", "管理员强制切到技术模式的口令", "ph"], ["ownerPhraseOff", "管理员切回聊天模式的口令", "ph"], ["allowPersonaLine", "技术回答首尾可以带一句人设话", "b"]]],
  ["followup", "追问近况", "过几天问问群友之前说的事后来怎么样了", [["enabled", "开启", "b"], ["perPersonDailyCap", "每人每天最多追问", "n", 0, 5, "次"], ["onceOnly", "每件事只追问一次", "b"], ["minWaitHours", "事件到期后至少等", "n", 0, 168, "小时再问"], ["maxAgeDays", "超过多少天就不问了", "n", 1, 90, "天"]]],
  ["opinion", "有主见", "不再什么都附和", [["enabled", "开启", "b"], ["strength", "坚持程度", "seg", [["gentle", "温和"], ["firm", "坚定"]]], ["yieldWhenCares", "对方真在意时让步", "b"], ["techDisagree", "技术方案有问题时直说", "b"]]],
  ["dontKnow", "老实说不知道", "拿不准就说拿不准", [["enabled", "开启", "b"], ["maxHedgePerReply", "每条回复最多几个「不确定」用语", "n", 1, 3, "个"], ["inTechMode", "技术模式下也保留", "b"]]],
  ["proactive", "群聊触发方式", "被动模式等群友开口，心跳模式按设定间隔检查", [["mode", "模式", "seg", [["off", "关"], ["passive", "被动"], ["heartbeat", "心跳"]]], ["quietThresholdMin", "冷场多久才算「冷场后」", "n", 10, 4320, "分钟"], ["triggerProbability", "满足其他条件后，考虑搭话的概率", "p"], ["minIntervalMin", "同一个群两次主动接话至少间隔", "n", 10, 4320, "分钟"], ["perGroupDailyCap", "每群每天最多", "n", 0, 10, "次"], ["requireReason", "没有理由（记忆、时间、兴趣、纪念日）就不接", "b"], ["backoffAfterIgnored", "连续几次没人理就把频率减半", "n", 0, 10, "次（0 = 不减）"], ["quietHoursStart", "安静时段从", "hr"], ["quietHoursEnd", "安静时段到", "hr"], ["heartbeatIntervalMin", "心跳间隔（只在心跳模式下用）", "n", 10, 1440, "分钟"]]],
  ["quirk", "口癖", "偶尔带点小口头禅、小瑕疵", [["enabled", "开启", "b"], ["probability", "每轮出现的概率", "p"], ["phrases", "口癖表", "tags", 10, 20], ["selfCorrect", "用 * 自我更正", "b"], ["trailOff", "说一半", "b"]]],
  ["mood", "察觉情绪", "群友情绪和平时不一样时关心一下", [["enabled", "开启", "b"], ["perPersonDailyCap", "每人每天最多关心", "n", 0, 3, "次"], ["deviation", "偏离平时多少算异常", "p"], ["minBaselineMsgs", "至少攒够多少条消息才开始判断", "n", 5, 500, "条"]]],
  ["protect", "护短", "有人被一群人损过头时，站出来帮他说句话", [["enabled", "开启", "b"], ["roastWindowMin", "统计损话的时间窗口", "n", 1, 60, "分钟"], ["roastMinHits", "窗口里针对同一个人的损话至少", "n", 1, 20, "条"], ["roastMinPeople", "至少几个人在损他", "n", 1, 10, "人"], ["probability", "达到门槛后出手的概率", "p"], ["perGroupDailyCap", "每群每天最多", "n", 0, 10, "次"], ["perTargetDailyCap", "同一个人每天最多被护", "n", 0, 5, "次"], ["mediateRealFights", "真吵起来时改为劝和，不护短", "b"], ["roastKeywords", "损话词", "tags", 50, 20], ["fightKeywords", "真吵架词", "tags", 50, 20]]],
  ["morning", "抢早安沙发", "有早安习惯的群，早上抢先道一声早", [["enabled", "开启", "b"], ["mode", "模式", "seg", [["passive", "被动"], ["heartbeat", "心跳"]]], ["greetingKeywords", "早安词", "tags", 20, 20], ["windowStartHour", "早安时段从", "hr", 0, 23], ["windowEndHour", "到", "hr", 1, 24], ["habitWindowDays", "看最近多少天", "n", 3, 60, "天"], ["habitMinDays", "其中至少几天有人说早安", "n", 0, 60, "天"], ["perGroupDailyCap", "每群每天最多", "n", 0, 1, "次"], ["heartbeatHour", "最早几点主动道早", "hr", 0, 23]]],
  ["robotBit", "被叫人机就破防", "被叫「人机」时小小破防一下", [["enabled", "开启", "b"], ["keywords", "触发词", "tags", 30, 20], ["sincereKeywords", "认真问的信号", "tags", 30, 30], ["segmentGapMin", "沉默多久算新的一段对话（每段最多破防一次）", "n", 5, 720, "分钟"], ["perGroupDailyCap", "每群每天最多", "n", 0, 20, "次"]]],
  ["mbti", "盲猜 MBTI", "只在有人请她猜的时候才猜", [["enabled", "开启", "b"], ["includeZodiac", "也接受「猜星座」", "b"], ["minPublicMsgs", "群消息少于这个数就说素材不够", "n", 0, 500, "条"], ["perPersonDailyCap", "每人每天最多", "n", 0, 5, "次"], ["perGroupDailyCap", "每群每天最多", "n", 0, 20, "次"], ["forbiddenTopics", "绝不涉及的话题", "tags", 30, 20]]],
  /* HOSINO-HUMANLIKE-FUN7 v1 */
  ["hackerBit", "假装黑客·V我50", "有人让她给管理员、发红包、查 IP 时，她假装黑客回一句梗。只是玩笑：不会真的做任何事、不给任何真实信息；对方当真就马上说清是开玩笑。只在被叫到、不聊技术时出现。默认关。", [["enabled", "开启", "b"], ["payLine", "梗的台词", "txt", 30], ["keywords", "触发话题词（要权限、红包、查 IP 这类）", "tags", 30, 20], ["ownerExempt", "管理员本人说这些话时不玩梗（当真处理）", "b"], ["alwaysClarify", "每次都在梗后面补一句“（开玩笑的喵）”", "b"], ["perPersonDailyCap", "每人每天最多", "n", 0, 10, "次（0 = 不触发）"], ["perGroupDailyCap", "每群每天最多", "n", 0, 20, "次（0 = 不触发）"], ["cooldownMin", "两次之间至少间隔", "n", 0, 240, "分钟（0 = 不限）"]]],
  ["terseReply", "惜字如金", "群里有人只发「哈哈哈」这种没信息量的笑声时，她偶尔只回一两个字。对方提问、说坏消息、聊技术时不触发。默认关。", [["enabled", "开启", "b"], ["probability", "命中后真的缩短的概率（建议不超过 30%）", "p"], ["triggerWords", "算「没信息量」的词（整条消息只有这个词才算）", "tags", 30, 12], ["maxLen", "对方消息超过多少字就不算", "n", 1, 12, "字"], ["maxChars", "她最多回几个字", "n", 1, 4, "字"], ["includeAddressed", "被@或被叫到时也缩短", "b"], ["allowSticker", "允许只回一张表情包", "b"], ["perGroupDailyCap", "每群每天最多", "n", 0, 20, "次（0 = 不触发）"], ["cooldownMin", "两次之间至少间隔", "n", 0, 240, "分钟（0 = 不限）"]]],
  ["stubborn", "嘴硬三秒认错", "被纠正小错时，她先嘴硬找一句借口，同一条消息里马上认错并改对。技术、钱、安全、对方认真或生气时不找借口，直接认错。默认关。", [["enabled", "开启", "b"], ["probability", "被纠正时先嘴硬的概率", "p"], ["correctionKeywords", "算「在纠正她」的词", "tags", 30, 12], ["applyToOwner", "管理员纠正她时也嘴硬（默认直接认错）", "b"], ["perPersonDailyCap", "每人每天最多", "n", 0, 5, "次（0 = 不触发）"], ["perGroupDailyCap", "每群每天最多", "n", 0, 20, "次（0 = 不触发）"], ["cooldownMin", "两次之间至少间隔", "n", 0, 240, "分钟（0 = 不限）"]]],
  ["playGuard", "玩梗安全锁", "上面三项（假装黑客、惜字如金、嘴硬认错）共用：聊代码、日志、报错时它们都不触发。建议一直开着。", [["enabled", "聊技术时三项都不触发", "b"], ["windowMin", "最近一条技术消息后保持", "n", 1, 240, "分钟"]]],
  ["sensitive", "敏感话题", "这些话题的追问和关心要不要做", [["mode", "什么时候可以", "seg", [["never", "从不"], ["dmOnly", "只在私聊"], ["always", "都可以"]]], ["topics", "敏感话题", "tags", 50, 20]]],
];
const HL_TOP = ["enabled", "optOutPhrase"];
const hlKey = s => String(s).replace(/\s+/g, "").toLowerCase();
const hlScrub = t => scrub(t).replace(/延迟/g, "等待");
const C2C_KEYS = ["c2c", "c2cMerge", "c2cClosing", "c2cTyping", "c2cContinuity", "c2cFollowup", "c2cProactive"];
const C2C_DEF = {
  c2c: { enabled: false, respectTechMode: true },
  c2cMerge: { enabled: false, minMs: 1500, maxMs: 4000, totalMs: 8000 },
  c2cClosing: { enabled: false, windowMin: 30, hint: true },
  c2cTyping: { enabled: false },
  c2cContinuity: { enabled: false, lookbackMin: 30, maxLines: 3 },
  c2cFollowup: { enabled: false },
  c2cProactive: { enabled: false, quietThresholdMin: 240, minIntervalMin: 360, dailyCap: 1, quietHoursStart: 0, quietHoursEnd: 9, checkEveryMin: 30, pauseAfterUnanswered: 2, requireReason: true },
};
const C2C_RANGE = {
  c2cMerge: { minMs: [300, 10000], maxMs: [500, 15000], totalMs: [1000, 30000] },
  c2cClosing: { windowMin: [1, 120] },
  c2cContinuity: { lookbackMin: [5, 180], maxLines: [1, 6] },
  c2cProactive: { quietThresholdMin: [60, 4320], minIntervalMin: [60, 4320], dailyCap: [0, 4], quietHoursStart: [0, 23], quietHoursEnd: [0, 23], checkEveryMin: [10, 240], pauseAfterUnanswered: [1, 10] },
};
const C2C_MS = new Set(["minMs", "maxMs", "totalMs"]);
const C2C_TITLE = { c2c: "私聊陪伴总开关", c2cMerge: "连发合并", c2cClosing: "收尾不复读", c2cTyping: "打字节奏", c2cContinuity: "群里的话私聊接得上", c2cFollowup: "私聊里也追问近况", c2cProactive: "私聊主动找我" };
const c2cMsView = ms => Math.round(Number(ms) / 1000 * 10) / 10;
const c2cMsToApi = s => Math.round(Number(s) * 1000);
const c2cEnsure = H => { for (const k of C2C_KEYS) H[k] = { ...C2C_DEF[k], ...(H[k] && typeof H[k] === "object" ? H[k] : {}) }; return H; };
// A selected switch, its prerequisites and a recent observation are different facts.
function privateResumeBlock(saved,RT,installed) {
  if(RT?.ownerConfigured!==true)return "请先配置并核对 HOSINO_OWNER_OPENID。";
  // The gateway reads resume requests only when the saved c2cProactive switch and its parents are on.
  if(!saved.enabled || !saved.c2c?.enabled || !saved.c2cProactive?.enabled)
    return "已保存的私聊主动搭话未开启。重新启用后，网关才会处理恢复请求。";
  if(RT?.optedOut || RT?.proactive?.optedOut)
    return "已退出私聊主动搭话。取消退出后，网关才会处理恢复请求。";
  if(installed===false || RT?.installed!==true || RT.loadFailed || RT.unavailable || RT.proactive?.exitKnown!==true)
    return "尚未确认私聊模块和退出状态，请稍后刷新记录。";
  return "";
}
function privateChoice(sec,H,saved,RT,installed,evidence) {
  const selected=H[sec]?.enabled===true;
  const changed=k=>JSON.stringify(H[k])!==JSON.stringify(saved[k]);
  const pending=[sec,"enabled","c2c","optOut",...(sec==="c2cFollowup"?["followup"]:[])].some(changed);
  const config=selected?"已选":"未选";
  const status=(detail="",jump="",tone="")=>({
    text:[pending?"草稿未保存":"",config,pending?detail.replace("已暂停","保存后暂停"):detail].filter(Boolean).join(" · "),jump,tone:pending?"draft":tone
  });
  if(!selected)return status();
  if(!H.enabled)return status("拟人化关闭，已暂停","master","paused");
  if(sec!=="c2c"&&!H.c2c?.enabled)return status("私聊陪伴关闭，已暂停","c2c","paused");
  if(sec==="c2cFollowup"){
    if(!H.followup?.enabled)return status("追问近况关闭，已暂停","followup","paused");
    if(H.followup.perPersonDailyCap===0)return status("每天追问上限为 0","followup","paused");
  }
  if(sec==="c2cProactive"&&H[sec].dailyCap===0)return status("每天主动消息上限为 0","","paused");
  if(pending)return status("保存后再核对状态");
  if(RT?.ownerConfigured===false)return status("未配置私聊对象","","paused");
  if(RT?.optedOut)return status("主人已退出拟人效果","optout","paused");
  if(sec==="c2cProactive" && RT?.proactive?.optedOut)return status("已单独退出，暂停","optout","paused");
  const f=RT?.features?.[sec];
  if(installed===false||RT?.installed===false||f?.status==="pending")return status("私聊模块未就绪","","paused");
  if(RT?.loadFailed)return status("私聊模块加载失败","","paused");
  if(!RT||RT.unavailable)return status("运行记录暂不可用");
  if(sec==="c2c")return status();
  if(sec==="c2cProactive"){
    if(evidence?.retryHold===true)return status("送达未确认，今天暂停","","paused");
    if(RT.proactive?.circuit?.open)return status("多次发送失败，暂时停发","","paused");
    if(RT.proactive?.resumePending)return status("恢复请求待处理","","paused");
    if(RT.proactive?.paused)return status("连续未回，已暂停","","paused");
  }
  if(!f||f.status==="unknown"||f.status==="off")return status("运行状态待核对");
  if(f.status==="blocked"){
    const text=f.detail||"暂不可用";
    return status(text.includes("单独退出")?"已单独退出，暂停":text,text.includes("退出")?"optout":"","paused");
  }
  if(sec==="c2cTyping")return status("没有独立触发记录");
  if(f.status==="active"){
    const recent=Number.isInteger(f.n7d)&&f.n7d>0?`近 7 天记录 ${f.n7d} 次`:"有近期触发记录";
    return status(recent,"","recent");
  }
  return status(f.status==="idle"?"暂无近期触发记录":"运行状态待核对");
}
function hlModeSummary(sec,H,saved,runtime,consumers) {
  const mode=H[sec]?.mode,prior=saved[sec]?.mode;
  const name=k=>({off:"关",passive:"被动",heartbeat:"心跳"})[k]||"暂未读到";
  const pending=JSON.stringify(H[sec])!==JSON.stringify(saved[sec]);
  const isGroup=sec==="proactive",f=runtime?.features?.[sec],r=runtime?.live;
  const modeLine=`已保存模式 · ${name(prior)}`+(pending?`　草稿 · ${name(mode)}（未保存）`:"");
  const reason=mode==="off"?"关闭时不主动加入群聊。":mode==="heartbeat"
    ?isGroup?"按心跳间隔检查。通过冷场、时段、频率和概率检查后，会调用一次模型，仍可能不发消息。":"早安时段按群检查，符合条件时直接发送固定问候，不调用模型。"
    :isGroup?"群友在冷场后发言时，才考虑接话。":"早安时段有人先发言时，才考虑回应。";
  let record="";
  if(consumers===false || r?.gateInstalled===false||f?.status==="notInstalled")record="执行模块未就绪";
  else if(r?.loadFailed)record="最近一次加载失败";
  else if(!r||!f||r.stateUnknown||runtime?.probes?.gateState==="unknown")record="运行状态暂无法确认";
  else if(saved.enabled===false)record="拟人化总开关已关";
  else if(f.status==="off"||f.enabled===false)record="当前未启用";
  else if(isGroup&&saved.proactive?.perGroupDailyCap===0)record="已选，因每天上限为 0 而暂停";
  else if(isGroup&&saved.proactive?.triggerProbability===0)record="已选，因触发概率为 0 而暂停";
  else if(isGroup && prior==="heartbeat" && runtime?.heartbeat?.available===false)record="当前网关没有可用的心跳执行入口";
  else if(f.status==="active"||f.status==="partial")record=isGroup?"有近期搭话提示记录":"有近期触发记录";
  else if(f.status==="blocked")record="运行受限，请查看下方说明";
  else record="暂无可确认的近期触发记录";
  const note=mode!=="off"&&isGroup&&(pending||!record.includes("而暂停"))?(H.proactive?.perGroupDailyCap===0?"每天上限为 0，暂停触发。":H.proactive?.triggerProbability===0?"触发概率为 0，暂停触发。":""):"";
  return `<div class="hl-mode-note" data-hl-mode-summary="${sec}" role="status">
    <b>${esc(modeLine)}</b><p>${reason}${note?" "+note:""}</p>
    ${!isGroup?`<p data-hb-morning>${esc(morningGuide(H.morning))}</p>`:""}
    ${isGroup && prior==="heartbeat" && saved.enabled && runtime?.heartbeat?.available!==false?`<p data-hb-hint>${esc(hbModeHint(runtime))}</p>`:""}
    <p>已保存设置 · ${esc(record)}。${isGroup?"提示记录不代表已发到 QQ。":""}</p>
  </div>`;
}
const hlSaveErr = e => (notReady(e) && (!e?.code || e.code === "not_found" || e.code === "not_implemented")) ? "功能还没开放" : hlScrub(e?.message || funErr(e));
function hlTechSummary(tm, saved, rt) {
  const pending = JSON.stringify(tm) !== JSON.stringify(saved);
  const feature = rt?.features?.techMode, state = rt?.probes?.gateState;
  const label = tm?.enabled === true ? "已开" : tm?.enabled === false ? "已关" : "状态未知";
  const configured = tm?.enabled === true;
  const unknown = typeof tm?.enabled !== "boolean" || !rt?.live || !feature || rt.live.stateUnknown || state === "unknown" ||
    (typeof feature.configured === "boolean" && feature.configured !== tm.enabled);
  let note;
  if (pending) note = "尚未保存。下方运行记录仍对应已保存的设置。";
  else if (unknown) note = "暂时无法确认当前运行状态，请稍后刷新。";
  else if (state === "disabled") note = "QQ 跟进插件已禁用。";
  else if (rt.live.gateInstalled !== true || feature.status === "notInstalled") note = "未检测到可用的执行模块。";
  else if (!configured) note = "下一轮消息不再沿用之前的技术模式。";
  else if (rt.live.loadFailed) note = "最近一次加载失败，尚未看到恢复记录。";
  else if (feature.enabled === false) note = "拟人化和小脾气总开关都关着，当前不会触发。";
  else note = "遇到技术话题时暂停玩梗和小脾气。" +
    (tm.stickyMin === 0 ? "只对当前消息生效。" : Number.isFinite(tm.stickyMin) ? "保持 " + tm.stickyMin + " 分钟。" : "");
  const ready = configured && !pending && !unknown && rt.live.gateInstalled === true && !rt.live.loadFailed && feature.enabled === true && feature.status !== "notInstalled" && state !== "disabled";
  return `<div class="v4stat${ready ? " on" : ""}" role="status" data-hl-tech-summary><b>技术模式开关${label}${pending ? "（未保存）" : ""}</b><span class="faint fs">${esc(note)}</span></div>`;
}
VIEWS.humanlike = async (v, sub) => {
  const only = String(sub || "").startsWith("only:") ? sub.slice(5) : ""; // v4：技术模式 / 主动搭话 单独成分区
  const tab = sub === "followups" ? "followups" : "";
  const SECS = HL_SEC.filter(x => only ? x[0] === only : x[0] !== "techMode" && x[0] !== "proactive");
  const tabs = `<div class="toolbar"><div class="seg stk-tabs" role="tablist">${[["", "设置"], ["followups", "待追问"]].map(([k, t]) => `<a role="tab" href="#/humanlike${k ? "/" + k : ""}" aria-pressed="${k === tab}">${t}</a>`).join("")}</div></div>`;
  const rtP = api.hlRuntime ? api.hlRuntime().catch(e => { if (e?.status === 401) throw e; return { __err: e }; }) : Promise.resolve(null); /* HOSINO-PERSONA-RUNTIME v1 */
  let d, ss, rtWrap;
  try {
    [d, ss, , rtWrap] = await Promise.all([api.hlGet(), api.sessions().catch(() => ({ sessions: [] })), loadAliases(), rtP]);
  } catch (e) {
    if (e?.status === 401) throw e;
    const msg = notReady(e) ? "功能还没开放" : hlScrub(e?.message || "出错了");
    const head = only ? "" : top("拟人化", "让星野更像人") + tabs;
    const root0 = paint(v, head + `<div class="card empty" id="c2c" data-c2c="unavailable"><b>🛠</b>${esc(msg)}<div class="faint fs" style="margin-top:8px">过一会儿再试一次，或者看看后台是不是还没上这个功能。</div><div style="margin-top:12px"><button type="button" class="btn" data-c2cretry>再试一次</button></div></div>`);
    root0.addEventListener("click", ev => { if (ev.target.closest("[data-c2cretry]")) route(); });
    return;
  }
  let rtAll = (!rtWrap?.__err) ? rtWrap : null; /* HOSINO-PERSONA-RUNTIME v1 */
  let RT = rtAll?.c2c || (d.params?.c2c ? { unavailable:true } : null);
  const req = d.requires || {}; const HLS = new Set(HL_SEC.map(x => x[0]));
  const reqTop = Object.entries(req).filter(([k]) => !k.includes("=") && !HLS.has(k.split(".")[0]));
  const reqCard = sec => Object.entries(req).filter(([k]) => !k.includes("=") && k.split(".")[0] === sec);
  const banner = d.consumers === false || reqTop.length ? `<div class="fun-warn" role="status">🚧 <b>${d.consumers === false ? "执行端未就绪" : "部分取值有前置条件"}</b>${d.note ? `<span>${esc(scrub(d.note))}</span>` : ""}${reqTop.length ? `<ul class="hl-req">${reqTop.map(([k, t]) => `<li><code>${esc(k)}</code>：${esc(scrub(t))}</li>`).join("")}</ul>` : ""}</div>` : "";
  const RTL = rtAll?.live; const liveBar = RTL ? `<div class="${RTL.running ? "hl-need soft" : "hl-need"}" role="status">${RTL.running ? "🟢 最近 3 天有提示记录" : RTL.gateInstalled===false ? "执行端未就绪" : RTL.loadFailed ? "最近一次加载失败，尚未看到恢复记录" : RTL.stateUnknown ? "设置或退出记录读取异常，暂时无法验证" : "近期没有可确认的运行记录"}：最近一次 ${esc(hlScrub(RTL.lastHintText || "—"))} · 近 7 天 ${Number.isInteger(RTL.hints7d)?esc(RTL.hints7d)+" 轮带了拟人提示":"提示次数暂未确认"} · ${esc(hlScrub(RTL.scope))}${hbLogSummary(rtAll)}</div>` : `<div class="hl-need" role="status">运行记录暂时不可用，无法确认设置是否已经触发。</div>`; /* HOSINO-PERSONA-RUNTIME v1 */
  const RTS = { active: "🟢 在生效", idle: "⚪ 开着，最近没触发", partial: "🟡 部分生效", blocked: "🔴 开着但卡住了", off: "⚫ 没开", notInstalled: "🔴 执行端未就绪" };
  /* HOSINO-MORNING-STATUS v1：优先读 code/statusText。code 来自 staging/morning-20261111（notWorking / collecting）。 */
  const HL_CODE_TONE = { notWorking: "bad", collecting: "warn", active: "ok" };
  const hlFeatLabel = f => String(f.statusText || RTS[f.status] || f.status || "");
  const hlFeatTone = f => {
    if (f.code && HL_CODE_TONE[f.code]) return HL_CODE_TONE[f.code];
    const lead = String(f.statusText || (!RTS[f.status] ? f.status : "") || "");
    if (/^\s*🔴/.test(lead)) return "bad";
    if (/^\s*🟡/.test(lead)) return "warn";
    if (/^\s*🟢/.test(lead)) return "ok";
    if (f.status === "blocked" || f.status === "partial") return "warn";
    if (f.status === "active") return "ok";
    return "soft";
  };
  const liveLine = sec => { const f = rtAll?.features?.[sec]; if (!f) return ""; const fr = f.fired, tone = sec==="proactive"?"soft":hlFeatTone(f), label = sec==="proactive"?"搭话提示记录":hlFeatLabel(f);
    return `<div class="${tone === "soft" ? "hl-need soft" : "hl-need " + tone}" role="status" data-hl-live="${esc(sec)}" data-hl-tone="${esc(tone)}"${f.code ? ` data-hl-code="${esc(f.code)}"` : ""}">${esc(hlScrub(label))}${Number.isInteger(fr?.n7) ? ` · 近 7 天 ${esc(fr.n7)} 次${fr.lastText ? " · 最近 " + esc(hlScrub(fr.lastText)) : ""}` : ""}${(f.notes || []).length ? "<br>" + f.notes.map(x => esc(hlScrub(x))).join("<br>") : ""}${(f.blockers || []).length ? "<br>⚠️ " + f.blockers.map(x => esc(hlScrub(x))).join("<br>⚠️ ") : ""}</div>`; };
  const head = only ? banner+(only==="proactive"?hbPanel(rtAll,d.params):"") : top("拟人化", "让星野更像人") + banner + liveBar + tabs;
  // Only keys accepted by the group settings API. A QQ file-delivery DM is also named group:c2c.
  const groups0 = [];
  for (const row of ss.sessions || []) {
    const id = /(?:^|:)qqbot:(?:[^:]+:)?group:([a-f0-9]{32})$/i.exec(row.key || "")?.[1];
    if (id) groups0.push({ k:"group:" + id.toLowerCase(), name:sessName(row) });
  }
  if (tab === "followups") {
    const root = paint(v, head + '<div data-followup-list aria-live="polite"></div>');
    const host = root.querySelector("[data-followup-list]");
    async function loadFollowups() {
      host.innerHTML = '<div class="skel" style="height:90px"></div>';
      try {
        const f = await api.hlFollowups();
        if (!Array.isArray(f?.items)) throw new Error("invalid followup response");
        const row = x => {
          const source = x.group ? funGroupName(String(x.group).startsWith("group:") ? String(x.group).toLowerCase() : "group:" + String(x.group).toLowerCase(),groups0) : "私聊";
          const times = [x.groupAt && "群聊提示 " + fmtTime(x.groupAt), x.privateAt && "私聊提示 " + fmtTime(x.privateAt)].filter(Boolean);
          const state = times.length ? times.join(" · ") : x.askedAt ? "历史追问标记 " + fmtTime(x.askedAt) : "暂无提示记录";
          return `<div class="row"><div class="grow"><div class="t">${esc(x.event || x.topic || "（未记录事件）")}</div>
            <div class="d">${esc([x.name || (x.person ? funName(x.person) : ""),source].filter(Boolean).join(" · "))}</div>
            <div class="d">${esc(["记下 " + (x.createdAt ? fmtTime(x.createdAt) : "—"),"到期 " + (x.dueAt ? fmtTime(x.dueAt) : "—")].join(" · "))}</div>
            <div class="d" data-followup-status>${esc(state)}</div></div></div>`;
        };
        host.innerHTML = `<div class="toolbar"><button type="button" class="btn sm" data-followup-refresh>刷新记录</button></div><div class="faint fs" style="margin:0 0 10px">只读。提示记录仅表示网关曾提醒模型追问，无法确认是否已发到 QQ。${f.updatedAt ? " 更新于 " + esc(fmtTime(f.updatedAt)) : ""}</div>`
          + (f.items.length ? `<div class="list">${f.items.map(row).join("")}</div>` : '<div class="card empty"><b>🗓️</b>还没有待追问的事件</div>');
        host.querySelector("[data-followup-refresh]").onclick = loadFollowups;
      } catch (e) {
        if (e.status === 401) return;
        host.innerHTML = '<div class="card empty" role="alert">暂时无法读取待追问记录。<br><button type="button" class="btn" data-followup-retry>重新读取</button></div>';
        host.querySelector("[data-followup-retry]").onclick = loadFollowups;
      }
    }
    return loadFollowups();
  }

  const groups = groups0;
  const H0 = c2cEnsure(JSON.parse(JSON.stringify(d.params || {}))); let H = JSON.parse(JSON.stringify(H0));
  const hlxHas = k => [d.params, d.defaults].some(o => !!o && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k));
  const hlxOk = new Set(HLX_KEYS.filter(hlxHas)); // 后台已经认识的新键
  const hlxRow = (k, label) => { const ok = hlxOk.has(k), on = ok && H[k]?.enabled === true;
    return `<label class="switchrow ${ok ? "" : "dim"}"><div class="grow"><b>${esc(label)}</b>${ok ? "" : `<div class="faint fs">${HLX_OFF}</div>`}</div><span class="switch"><input type="checkbox" data-hlx="${k}" ${on ? "checked" : ""} ${ok ? "" : "disabled"} aria-label="${esc(label)}"><i></i></span></label>`; };
  const hlxGeneral = hlxOk.has("lexiconStyle") && [d.params, d.defaults].some(o => Number.isInteger(o?.lexiconStyle?.maxGeneral));
  const sharedOn = value => HLX_APPLY.some(k => hlxOk.has(k) && value[k]?.enabled === true);
  const setSharedKey = (k,on) => {
    if (hlxOk.has(k)) H[k] = { ...H[k], enabled:on };
  };
  function setShared(on) {
    // A round trip before saving must preserve even asymmetric legacy values.
    if (!on || sharedOn(H0)) {
      for (const k of HLX_APPLY) setSharedKey(k,on && H0[k]?.enabled===true);
    } else {
      // Choose the legacy alias that grants no additional lab scope by default.
      setSharedKey(hlxOk.has("applyToMain") ? "applyToMain" : "applyToPrivate",true);
    }
  }
  function sharedRules() {
    const main=hlxOk.has("applyToMain"), priv=hlxOk.has("applyToPrivate");
    const enabled=sharedOn(H), sharedLab=priv && H.applyToPrivate?.enabled===true;
    const companion=H.enabled===true&&H.c2c?.enabled===true;
    const switchBox = (key,label,on,locked) =>
      `<span class="switch"><input type="checkbox" aria-label="${label}" data-hl-shared="${key}" ${on?"checked":""} ${locked?"disabled":""}><i></i></span>`;
    const linkNote = companion
      ? "私聊陪伴已选。关闭此项后，实验室仍可通过陪伴使用主人私聊。还需在实验室启用主人私聊。"
      : "还需在实验室启用主人私聊。关闭这项不会关闭常驻规则。";
    return `<div class="card form fun-sec ${enabled?"":"off"}">
      <label class="switchrow"><div class="grow"><b>主会话和 QQ 私聊的常驻规则</b>
      <div class="faint fs">主会话与私聊共用口癖等常驻规则，需开启拟人化。陪伴行为另行设置。${!main&&!priv?HLX_OFF:!main?"当前版本开启常驻也会允许实验室使用主人私聊。":""}</div></div>
      ${switchBox("rules","主会话和 QQ 私聊的常驻规则",enabled,!main&&!priv)}</label>
      ${main&&priv?`<label class="switchrow ${enabled?"":"dim"}"><div class="grow"><b>同时允许实验室使用主人私聊</b>
      <div class="faint fs">${linkNote}</div></div>${switchBox("lab","常驻规则允许实验室使用主人私聊",sharedLab,!enabled)}</label>`:""}
      <div class="hl-jump-line hl-scope-links">${hlLink("c2c","私聊陪伴设置")}<a href="#/persona#conversation-lab">实验室使用范围</a></div>
    </div>`;
  }

  const hlxHtml = () => `<div class="section" id="hlsec-daily">日常状态</div>`
    + HLX.map(x => `<div id="hlsec-${esc(x.key)}" class="card form fun-sec ${hlxOk.has(x.key) && H[x.key]?.enabled === true ? "" : "off"}"><div class="switchrow" style="padding-bottom:0"><div class="grow"><b>${esc(x.title)}</b><div class="faint fs">${esc(x.blurb)}</div></div></div>${hlxRow(x.key, "开启")}${x.key === "lexiconStyle" && hlxGeneral ? ctl(x.key, ["maxGeneral", "每轮最多提示常驻语气", "n", 0, 10, "条"]) : ""}</div>`).join("")
    ;
  const sug = d.suggestions?.quirkPhrases || [];
  const sw = (attr, on, lab = "") => `<span class="switch"><input type="checkbox" ${attr} ${on ? "checked" : ""} ${lab ? `aria-label="${esc(lab)}"` : ""}><i></i></span>`;
  const ctl = (sec, [k, l, t, a, b2, unit]) => { const val = H[sec]?.[k], at = `data-hs="${sec}" data-k="${k}"`;
    const techOff = !H.techMode?.enabled;
    const dim = (sec === "morning" && k === "heartbeatHour" && H.morning?.mode !== "heartbeat") || sec === "proactive" && ((k === "heartbeatIntervalMin" && H.proactive.mode !== "heartbeat") || (k !== "mode" && k !== "heartbeatIntervalMin" && H.proactive.mode === "off"))
      || (sec === "techMode" && k !== "enabled" && techOff) || (sec === "dontKnow" && k === "inTechMode" && techOff) || (sec === "opinion" && k === "techDisagree" && techOff)
      || (sec === "playGuard" && k === "windowMin" && !H.playGuard?.enabled); /* HOSINO-HUMANLIKE-FUN7 v1 */
    const wrap = (inner, cls = "field") => `<div class="${cls} ${dim ? "dim" : ""}">${inner}</div>`;
    if (t === "b") return `<label class="switchrow ${dim ? "dim" : ""}"><div class="grow"><b>${esc(l)}</b></div>${sw(at, val)}</label>`;
    if (t === "n") return wrap(`<label><span>${esc(l)}</span><div class="inrow"><input class="input" type="number" min="${a}" max="${b2}" step="1" inputmode="numeric" value="${esc(val ?? "")}" ${at} data-min="${a}" data-max="${b2}" data-int="1"><span class="faint">${esc(unit)}（${a}–${b2}）</span></div></label>`);
    if (t === "p") return wrap(`<label><span>${esc(l)} <b class="tnum">${Math.round((val ?? 0) * 1000) / 10}%</b></span><div class="inrow"><input class="input" type="number" min="0" max="1" step="0.001" inputmode="decimal" value="${esc(val ?? "")}" ${at} data-min="0" data-max="1"><span class="faint">0–1</span></div></label>`);
    if (t === "hr") return wrap(`<label><span>${esc(l)}</span><select class="input" ${at}>${Array.from({ length: (b2 ?? 23) - (a ?? 0) + 1 }, (_, h0) => h0 + (a ?? 0)).map(h => `<option value="${h}" ${h === val ? "selected" : ""}>${String(h).padStart(2, "0")}:00</option>`).join("")}</select></label>`);
    if (t === "ph") return wrap(`<label><span>${esc(l)}</span><input class="input" maxlength="20" value="${esc(val ?? "")}" ${at} data-ph="1" autocomplete="off"></label>`);
    if (t === "txt") return wrap(`<label><span>${esc(l)}</span><input class="input" maxlength="${a}" value="${esc(val ?? "")}" ${at} data-txt="${a}" autocomplete="off"><span class="faint fs">1–${a} 字，一行</span></label>`); /* HOSINO-HUMANLIKE-FUN7 v1 */
    if (t === "seg") {
      const modeControl=(sec==="proactive"||sec==="morning")&&k==="mode";
      const info=modeControl?hlModeSummary(sec,H,H0,rtAll,d.consumers):req[`${sec}.${k}=${val}`];
      const active=a.findIndex(([option])=>option===val);
      const sectionTitle=SECS.find(row=>row[0]===sec)?.[1]||"";
      const radios=a.map(([option,label],idx)=>`<button type="button" role="radio" aria-checked="${val===option}" tabindex="${idx===Math.max(active,0)?0:-1}" data-seg="${sec}" data-k="${k}" data-o="${option}">${esc(label)}</button>`).join("");
      return wrap(`<span>${esc(l)}</span><div class="seg hl-seg" role="radiogroup" aria-label="${esc([sectionTitle,l].join(" · "))}">${radios}</div>${modeControl?info:info?`<div class="hl-need soft">${esc(scrub(info))}</div>`:""}`);
    }
    if (t === "tags") { const list = val || [], used = new Set(list.map(hlKey));
      return wrap(`<span>${esc(l)} <span class="faint fs">（${list.length} / ${a}，每条最多 ${b2} 字）</span></span><div class="tags">${list.map((x, i) => `<span class="tag">${esc(x)}<button type="button" data-tagdel="${sec}" data-k="${k}" data-i="${i}" aria-label="删除 ${esc(x)}">✕</button></span>`).join("") || `<span class="faint fs">还没有</span>`}</div>
        ${list.length < a ? `<div class="inrow"><input class="input" maxlength="${b2}" placeholder="输入后按回车添加" data-tagin="${sec}" data-k="${k}" data-max="${a}" autocomplete="off" style="flex:1;min-width:0"><button type="button" class="btn sm" data-tagadd="${sec}" data-k="${k}">添加</button></div>` : ""}
        ${sec === "quirk" && k === "phrases" && sug.length ? `<div class="hl-sug">建议：${sug.map(x => `<button type="button" class="chip" data-sug="${esc(x)}" ${used.has(hlKey(x)) || list.length >= a ? "disabled" : ""}>＋ ${esc(x)}</button>`).join("")}</div>` : ""}`); }
    return ""; };
  const secCard = ([sec, t, desc, fs]) => { const on = sec === "proactive" ? H.proactive.mode !== "off" : sec === "sensitive" ? true : H[sec]?.enabled;
    return `<div class="section" id="hlsec-${esc(sec)}">${esc(t)} <span class="faint fs" style="font-weight:400">${esc(desc)}</span></div><div class="card form fun-sec ${on ? "" : "off"}">${fs.map(f => ctl(sec, f)).join("")}${sec === "robotBit" ? `<div class="hl-fixed">🔒 有人认真问是不是真人时一律如实回答，不受开关影响</div>` : ""}${reqCard(sec).map(([, t]) => `<div class="hl-need soft">ℹ️ ${esc(scrub(t))}</div>`).join("")}${liveLine(sec)}<div class="fun-reset"><button type="button" class="btn sm" data-hreset="${sec}">↺ 恢复默认…</button></div></div>`; };
  const KINDS = { all: "全部", ...HL_FEAT };
  let c2cOpen = new Set(v?.__hlOpen || ["c2cProactive"]);
  const c2cRemember = () => {
    const box = root.querySelector("#c2c"); if (!box) return;
    c2cOpen = new Set([...box.querySelectorAll("details.c2c-more[open]")].map(el => el.dataset.c2cMore));
    if (v?.dataset) v.__hlOpen = [...c2cOpen];
  };
  const c2cSw = (sec, k, on, lab) => `<span class="switch"><input type="checkbox" data-c2c-sec="${sec}" data-c2c-k="${k}" ${on ? "checked" : ""} aria-label="${esc(lab)}"${k==="enabled"?' aria-describedby="hl-status-'+sec+'"':""}><i></i></span>`;
  const c2cPill = sec => {
    const f=RT?.features?.[sec];
    const state=privateChoice(sec,H,H0,RT,d.c2cConsumers,rtAll?.heartbeat?.private);
    const tooltip=[f?.detail,f?.last?"上次 "+f.last:""].filter(Boolean).join(" · ");
    return `<span class="hl-choice-state" data-c2c-status="${sec}" data-tone="${state.tone}" role="status" id="hl-status-${sec}"${tooltip&&!state.tone?' title="'+esc(hlScrub(tooltip))+'"':""}>${esc(hlScrub(state.text))}</span>`;
  };
  const c2cJump=sec=>{
    const {jump}=privateChoice(sec,H,H0,RT,d.c2cConsumers,rtAll?.heartbeat?.private);
    const label={c2c:"前往私聊陪伴总开关",master:"前往拟人化总开关",followup:"前往追问近况",optout:"查看退出名单"}[jump];
    return `<div class="hl-jump-line" data-c2c-jump="${sec}">${label?hlLink(jump,label):""}</div>`;
  };
  const c2cNum = (sec, k, lab, unit) => { const r = C2C_RANGE[sec][k], isMs = C2C_MS.has(k), val = H[sec][k], view = isMs ? c2cMsView(val) : val, mn = isMs ? c2cMsView(r[0]) : r[0], mx = isMs ? c2cMsView(r[1]) : r[1];
    return `<div class="field"><label><span>${esc(lab)}</span><div class="inrow"><input class="input" type="number" min="${mn}" max="${mx}" step="${isMs ? "0.1" : "1"}" inputmode="${isMs ? "decimal" : "numeric"}" value="${esc(view ?? "")}" data-c2c-sec="${sec}" data-c2c-k="${k}" data-c2c-unit="${isMs ? "ms" : "n"}" data-min="${r[0]}" data-max="${r[1]}" aria-label="${esc(lab)}"><span class="faint">${esc(unit)}（${mn}–${mx}）</span></div></label></div>`; };
  const c2cHr = (sec, k, lab) => `<div class="field"><label><span>${esc(lab)}</span><select class="input" data-c2c-sec="${sec}" data-c2c-k="${k}" data-c2c-unit="hr" aria-label="${esc(lab)}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === H[sec][k] ? "selected" : ""}>${String(h).padStart(2, "0")}:00</option>`).join("")}</select></label></div>`;
  const c2cMore = (sec, inner) => `<details class="c2c-more" data-c2c-more="${sec}" ${c2cOpen.has(sec) ? "open" : ""}><summary>更多设置</summary>${inner}</details>`;
  const c2cReset = sec => `<div class="fun-reset"><button type="button" class="btn sm" data-c2c-reset="${sec}">↺ 恢复默认…</button></div>`;
  const c2cBanners = () => {
    const optedOut = RT.ownerConfigured!==false && !!RT.optedOut;
    const banners = [];
    if (RT.ownerConfigured === false) banners.push(`<div class="c2c-banner" role="status">未配置私聊对象。请先设置 <code>HOSINO_OWNER_OPENID</code>，再核对主人私聊的运行记录。</div>`);
    if (RT.unavailable) banners.push(`<div class="c2c-banner" role="status">暂时读不到私聊运行记录。可编辑已保存的设置，当前是否触发还无法确认。</div>`);
    if (!H.enabled) banners.push(`<div class="c2c-banner" role="status">拟人化总开关已关，私聊陪伴已暂停。${hlLink("master","前往拟人化总开关")}</div>`);
    if (optedOut) banners.push(`<div class="c2c-banner c2c-optout" role="status">主人已退出全部拟人效果。保留的私聊选择目前暂停。${hlLink("optout","查看退出名单")}</div>`);
    if (d.c2cConsumers === false || RT.installed === false) banners.push(`<div class="c2c-banner" role="status">未检测到已启用的私聊陪伴模块。设置仍可保存。</div>`);
    if (RT.techUntil) banners.push(`<div class="c2c-banner c2c-tech" role="status">技术模式中，到 ${esc(hlScrub(RT.techUntil))}结束</div>`);
    if (RT.errors7d > 0) banners.push(`<div class="c2c-banner" role="status">近 7 天有 ${esc(String(RT.errors7d))} 条报错，<a href="#/logs/audit">看审计与诊断</a></div>`);
    return banners.join("");
  };
  const c2cPauses = () => {
    if(RT.ownerConfigured===false)return "";
    const pr=RT.proactive||{};
    const block=privateResumeBlock(H0,RT,d.c2cConsumers);
    let html="";
    if(pr.circuit?.open)html+=`<div class="c2c-blocked" role="status"><span>多次发送失败，${pr.circuit.until?esc(hlScrub(pr.circuit.until))+" 前暂停":"暂时停发"}。</span></div>`;
    if(pr.resumePending)html+=`<div class="c2c-banner c2c-info" role="status">已提交清除连续未回记录的请求。${esc(block||"等待网关处理，其他发送限制仍有效。")}</div>`;
    else if(pr.paused)html+=`<div class="c2c-blocked" role="status"><span>连续未获回复，已暂停主动消息。${esc(block)}</span>${block?"":'<button type="button" class="btn" data-c2c-resume>恢复</button>'}</div>`;
    return html;
  };
  const c2cHtml = () => {
    if (only || tab === "followups") return "";
    if (!RT) return `<div class="section" id="hlsec-c2c">私聊陪伴</div><span id="hlsec-c2cProactive"></span><div class="card empty" id="c2c" data-c2c="unavailable"><b>🛠</b>功能还没开放<div class="faint fs" style="margin-top:8px">过一会儿再试一次，或者看看后台是不是还没上这个功能。</div><div style="margin-top:12px"><button type="button" class="btn" data-c2cretry>再试一次</button></div></div>`;
    const card = (sec,desc,extra="",more="") => `<div id="hlsec-${esc(sec)}" class="card form c2c-card">
      <label class="switchrow"><div class="grow"><b>${esc(C2C_TITLE[sec])}</b>${c2cPill(sec)}<div class="faint fs">${desc}</div></div>${c2cSw(sec,"enabled",!!H[sec].enabled,C2C_TITLE[sec])}</label>
      ${c2cJump(sec)}${extra}<div class="hl-card-actions">${more?c2cMore(sec,more):""}${c2cReset(sec)}</div></div>`;
    const proExtra=hbPanel(rtAll,d.params,true)+'<p class="c2c-note">10 分钟内两次发送失败会暂停 2 小时。</p><div data-c2c-pauses>'+c2cPauses()+'</div>';
    const followNote=`<p class="c2c-note" data-hl-follow-note>${followContext()}</p>`;
    return `<div class="section" id="c2c-sec">私聊陪伴</div>
      <div class="hl-scope-context"><span>只影响主人私聊的六项陪伴行为。常驻规则和实验室有各自的使用范围。</span>
      <nav aria-label="其他私聊设置">${hlLink("private","常驻规则")}<a href="#/persona#conversation-lab">拟人化实验室</a></nav></div>
      <div id="c2c" data-c2c="${RT.unavailable?"unverified":"ok"}"><div data-c2c-banners>${c2cBanners()}</div>
      ${card("c2c","关闭时保留子项选择。开启后，还需满足每一项的运行条件。","","<label class=\"switchrow\"><div class=\"grow\"><b>技术模式下暂停部分陪伴行为</b><div class=\"faint fs\">暂停接续群聊、追问和主动搭话。</div></div>"+c2cSw("c2c","respectTechMode",!!H.c2c.respectTechMode,"技术模式下暂停部分陪伴行为")+"</label>")}
      ${card("c2cMerge", "连续收到几条消息时，稍等片刻再一起回复。", "", c2cNum("c2cMerge", "minMs", "最短等待", "秒") + c2cNum("c2cMerge", "maxMs", "最长等待", "秒") + c2cNum("c2cMerge", "totalMs", "合计最多等", "秒"))}
      ${card("c2cClosing", "对话收尾时，不再把同一句结束语用一遍。", "", c2cNum("c2cClosing", "windowMin", "算同一轮的时间窗口", "分钟") + `<label class="switchrow"><div class="grow"><b>给模型一个收尾提示</b></div>${c2cSw("c2cClosing", "hint", !!H.c2cClosing.hint, "给模型一个收尾提示")}</label>`)}
      ${card("c2cTyping", "收到消息就显示「对方正在输入…」。关闭后仍保留 QQ 自带的回复提示。")}
      ${card("c2cContinuity", "私聊里能接上刚才在群里说过的话。", "", c2cNum("c2cContinuity", "lookbackMin", "往回看多久", "分钟") + c2cNum("c2cContinuity", "maxLines", "最多带几句群里的话", "句"))}
      ${card("c2cFollowup", "私聊里也会追问近况。", followNote)}
      ${card("c2cProactive", "安静一段时间后，偶尔主动联系主人。免打扰按 UTC+8 计算。", proExtra, c2cNum("c2cProactive", "quietThresholdMin", "安静多久才考虑搭话", "分钟") + c2cNum("c2cProactive", "minIntervalMin", "两次至少间隔", "分钟") + c2cNum("c2cProactive", "dailyCap", "每天最多", "次") + c2cHr("c2cProactive", "quietHoursStart", "免打扰开始（UTC+8）") + c2cHr("c2cProactive", "quietHoursEnd", "免打扰结束（UTC+8）") + c2cNum("c2cProactive", "checkEveryMin", "多久检查一次", "分钟") + c2cNum("c2cProactive", "pauseAfterUnanswered", "连着几次没回就停", "次") + `<label class="switchrow"><div class="grow"><b>必须有理由</b></div>${c2cSw("c2cProactive", "requireReason", !!H.c2cProactive.requireReason, "必须有理由")}</label>`)}
    </div>`;
  };
  const hlPanes = [
    ["scope", "适用范围", [["private","主会话与私聊"],["groups","按群设置"],["optout","退出名单"]]],
    ["private", "私聊陪伴", [["c2c","总开关"],["c2cMerge","连发合并"],["c2cClosing","收尾"],["c2cTyping","打字节奏"],["c2cContinuity","接续群聊"],["c2cFollowup","私聊追问"],["c2cProactive","主动找我"]]],
    ["chat", "说话方式", [["opinion","有主见"],["dontKnow","坦诚回答"],["quirk","口癖"],["sensitive","敏感话题"]]],
    ["group", "群聊互动", [["followup","追问近况"],["mood","察觉情绪"],["protect","护短"],["morning","早安"],["robotBit","人机梗"],["mbti","猜 MBTI"]]],
    ["daily", "日常状态", HLX.map(x=>[x.key,x.title])],
    ["play", "玩梗设置", [["hackerBit","假装黑客"],["terseReply","惜字如金"],["stubborn","嘴硬"],["playGuard","安全锁"]]],
  ];
  const hlLink = (key, title) => `<a href="#/persona#humanlike/${esc(key)}" data-hljump="${esc(key)}">${esc(title)}</a>`;
  let activePane = hlPanes.some(([key])=>key===v?.dataset?.hlCurrent) ? v.dataset.hlCurrent : "scope";
  const showPane = key => {
    if (only || !hlPanes.some(([id])=>id===key)) return;
    activePane = key;
    if (v?.dataset) v.dataset.hlCurrent = key;
    root.querySelectorAll("[data-hl-show]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.hlShow===key)));
    root.querySelectorAll("[data-hl-pane]").forEach(el=>{el.hidden=el.dataset.hlPane!==key;});
  };
  const groupDetails = new Set();
  const exitPhrase=()=>`<label class="field"><span>群友一句话退出全部拟人效果的口令</span><input class="input" maxlength="20" value="${esc(H.optOutPhrase ?? "")}" data-ht="optOutPhrase" autocomplete="off"></label><div class="faint fs">所有口令 1–20 字，不能重复，也不能和小脾气的口令重复。</div>`;
  const scopes = () => {
    const groupKeys=[...new Set([...groups.map(g=>g.k),...Object.keys(H.perGroup || {}).filter(k=>/^group:[a-f0-9]{32}$/.test(k))])];
    return `<div class="section" id="hlsec-private">主会话与 QQ 私聊</div>${sharedRules()}
      <div class="section" id="hlsec-groups">按群设置</div>
      <div class="hl-scope-context"><span>这里控制常规拟人化。实验室要另选群，两项都允许时才能在该群使用实验行为。</span><a href="#/persona#conversation-lab/groups">实验室选群</a></div>
      <div class="card form"><div class="list flat">${groupKeys.map(gk => { const c = H.perGroup?.[gk], nm = funGroupName(gk, groups);
        return `<div class="fun-g" data-setting-group="${esc(gk.toLowerCase())}"><div class="row"><div class="grow"><div class="t">${esc(nm)}</div><div class="d">${c ? "单独设置" + (Object.keys(c).filter(k => k !== "enabled" && c[k] === false).length ? ` · 关了 ${Object.keys(c).filter(k => k !== "enabled" && c[k] === false).map(k => HL_FEAT[k]).join("、")}` : "") : "跟随总开关"}</div></div>${c ? `<button type="button" class="btn sm" data-hgunset="${esc(gk)}">恢复默认</button>` : ""}${sw(`data-hg="${esc(gk)}"`, c ? c.enabled !== false : true, nm)}</div>
          ${groupScenes.button(gk.toLowerCase())}
          ${c ? `<details class="fun-ov" ${groupDetails.has(gk.toLowerCase())?"open":""}><summary>这个群单独关掉某些功能</summary><div class="fun-ovs">${Object.entries(HL_FEAT).map(([f, t]) => `<label class="tg">${sw(`data-hgf="${esc(gk)}" data-f="${f}"`, c[f] !== false, t)}${esc(t)}</label>`).join("")}</div></details>` : ""}</div>`; }).join("") || `<div class="faint">还没有群会话</div>`}</div></div>
      <div class="section" id="hlsec-optout">退出名单 <span class="faint fs" style="font-weight:400">选中的效果将停用。点单项可从全部切换为只停该项。</span></div>
      <div class="card form">${exitPhrase()}<div class="list flat">${Object.entries(H.optOut || {}).filter(([, a]) => a).map(([id, a]) => `<div class="row fun-opt"><div class="grow"><div class="t">${esc(funName(id))}</div><div class="d mono">${esc(shortId(id))}</div><div class="chips">${Object.entries(KINDS).map(([k, t]) => `<button type="button" class="chip" aria-pressed="${a.includes(k)}" data-hopt="${esc(id)}" data-kind="${k}">${t}</button>`).join("")}</div></div><button type="button" class="btn sm" data-hoptdel="${esc(id)}">移出</button></div>`).join("") || `<div class="faint fs">还没有人退出</div>`}</div>
        <div class="inrow wrap" style="margin-top:8px"><input class="input" id="hnoid" placeholder="群友的 32 位 openid" autocomplete="off" style="flex:1;min-width:min(200px,100%)"><button type="button" class="btn sm" data-hoptadd>加入（退出全部）</button></div></div>`;
  };
  const paneIndex = () => {
    const edits = changes();
    const keys = new Map(SECS.map(x=>[x[0],x]));
    const nav = hlPanes.map(([id,label,links])=>{
      const fields = id==="scope" ? [...HLX_APPLY,"perGroup","optOut","optOutPhrase"] : links.map(([k])=>k);
      const pending=fields.some(k=>Object.hasOwn(edits,k));
      return `<button type="button" data-hl-show="${id}" aria-controls="hlpane-${id}" aria-pressed="${activePane===id}"${pending?' data-hl-edited aria-label="'+label+'，未保存"':""}>${label}</button>`;
    }).join("");
    const panes = hlPanes.map(([id,label,links])=>{
      const items = id==="private" && !RT ? [["c2c","私聊陪伴"]] : links;
      const cards = id==="scope" ? scopes() : id==="private" ? c2cHtml() : id==="daily" ? hlxHtml()
        : links.map(([k])=>keys.has(k)?secCard(keys.get(k)):"").join("");
      return `<section id="hlpane-${id}" data-hl-pane="${id}" aria-label="${label}" ${id===activePane?"":"hidden"}>
        <nav class="hl-local" aria-label="${label}快捷入口">${items.map(([k,t])=>hlLink(k,t)).join("")}</nav>
        ${cards}<div class="hl-return">${hlLink("index","返回设置分类 ↑")}</div>
      </section>`;
    }).join("");
    return `<nav class="hl-index" aria-label="拟人化设置分类" id="hlsec-index">${nav}</nav>${panes}`;
  };
  const formId=only?"hf-"+only:"hf", barId=only?"hsb-"+only:"hsb";
  const draw = () => {
    const y = scrollY; c2cRemember();
    groupDetails.clear();
    root.querySelectorAll("[data-setting-group] details.fun-ov[open]").forEach(el=>groupDetails.add(el.closest("[data-setting-group]").dataset.settingGroup));
    root.querySelector("#"+formId).innerHTML = only
      ? (only === "techMode" ? hlTechSummary(H.techMode, H0.techMode, rtAll) : "") + SECS.map(secCard).join("")
      : `<div class="card form hl-master" id="hlsec-master"><label class="switchrow"><div class="grow"><b>拟人化总开关</b><div class="faint fs">关闭后停止拟人效果。小脾气开启时，技术模式仍可触发。</div></div>${sw(`data-ht="enabled"`, H.enabled)}</label></div>${paneIndex()}`;
    if (!only) groupScenes.bind(root, false);
    root.querySelector("#"+barId).hidden = !root.dataset.personaConflict && !Object.keys(changes()).length;
    scrollTo(0,y);
  };
  const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const changes = () => { const o = {};
    for (const k of HL_TOP) if (!eq(H[k], H0[k])) o[k] = H[k];
    for (const m of ["optOut", "perGroup"]) { const x = {}; for (const id of new Set([...Object.keys(H0[m] || {}), ...Object.keys(H[m] || {})])) if (!eq(H[m]?.[id], H0[m]?.[id])) x[id] = H[m]?.[id] ?? null; if (Object.keys(x).length) o[m] = x; }
    for (const [sec] of HL_SEC) { const a = H0[sec] || {}, b = H[sec] || {}, so = {}; for (const k of Object.keys(b)) if (!eq(a[k], b[k])) so[k] = b[k]; if (Object.keys(so).length) o[sec] = so; }
    for (const sec of C2C_KEYS) { const a = H0[sec] || {}, b = H[sec] || {}, so = {}; for (const k of Object.keys({ ...a, ...b })) if (!eq(a[k], b[k])) so[k] = b[k]; if (Object.keys(so).length) o[sec] = so; }
    for (const sec of HLX_KEYS) { if (!hlxOk.has(sec)) continue; const a = !!H0[sec]?.enabled, b = !!H[sec]?.enabled; if (a !== b) o[sec] = { enabled: b }; } // 兼容只支持开关的旧版后端。
    if (hlxGeneral && H.lexiconStyle?.maxGeneral !== H0.lexiconStyle?.maxGeneral) o.lexiconStyle = { ...o.lexiconStyle, maxGeneral: H.lexiconStyle.maxGeneral };
    return o; };
  const c2cClampChanges = c => {
    for (const sec of C2C_KEYS) {
      const so = c[sec];
      if (!so || typeof so !== "object" || Array.isArray(so)) continue;
      const ranges = C2C_RANGE[sec];
      if (!ranges) continue;
      for (const k of Object.keys(so)) {
        if (!ranges[k] || so[k] == null) continue;
        let n = so[k];
        if (typeof n === "string" && n.trim() !== "" && Number.isFinite(Number(n))) n = Number(n);
        if (typeof n !== "number" || !Number.isFinite(n)) continue;
        n = Math.round(n);
        const [mn, mx] = ranges[k];
        so[k] = Math.min(mx, Math.max(mn, n));
      }
    }
    return c;
  };
  const root = paint(v, head + `<div id="${formId}"></div>` + dirtyBar(barId, "保存设置"));
  exposeHumanDraft(root, formId, only, () => ({
    name:only==="proactive"?"主动搭话":only==="techMode"?"技术模式":"拟人化",
    before:H0, patch:changes(), groups, stale:!!root.dataset.personaConflict,
    busy:root.getAttribute("aria-busy")==="true",
    invalid:!!root.querySelector('[aria-invalid="true"]')
  }));
  function refreshPrivateChoices(){
    for(const sec of C2C_KEYS){
      const badge=root.querySelector(`[data-c2c-status="${sec}"]`);
      if(badge)badge.outerHTML=c2cPill(sec);
      const jump=root.querySelector(`[data-c2c-jump="${sec}"]`);
      if(jump)jump.outerHTML=c2cJump(sec);
    }
  }
  function refreshPrivateState(){
    const box=root.querySelector("#c2c");
    if(!box)return;
    const banners=box.querySelector("[data-c2c-banners]"), pauses=box.querySelector("[data-c2c-pauses]");
    box.dataset.c2c=RT.unavailable?"unverified":"ok";
    if(banners)banners.innerHTML=c2cBanners();
    if(pauses)pauses.innerHTML=c2cPauses();
    refreshPrivateChoices();
  }
  bindHeartbeat(root,d.params,()=>api.hlRuntime(),next=>{
    rtAll=next;RT=next.c2c||{unavailable:true};
    refreshPrivateState();
    const line=root.querySelector('[data-hl-live="proactive"]');
    if(line)line.outerHTML=liveLine("proactive");
    const summary=root.querySelector('[data-hl-mode-summary="proactive"]');
    if(summary)summary.outerHTML=hlModeSummary("proactive",H,H0,rtAll,d.consumers);
  });
  root.addEventListener("hl-reveal", e => {
    const pane=e.target.closest("[data-hl-pane]");
    if (pane) showPane(pane.dataset.hlPane);
  },true);
  root.addEventListener("click", e=>{
    const button = e.target.closest("button[data-hl-show]");
    if (button) showPane(button.dataset.hlShow);
  });
  root.addEventListener("toggle",e=>{ if (e.target.matches("details.c2c-more")) c2cRemember(); },true);
  function followContext() {
    if(!H.followup?.enabled||H.followup.perPersonDailyCap===0)
      return H.c2cFollowup?.enabled&&H.enabled&&H.c2c?.enabled?"请检查追问近况的开关和每日上限。":"需要开启追问近况，且每天的上限大于 0。";
    return H.followup.onceOnly!==false?"群聊和私聊共用追问记录，每件事只提示一次。":"当前允许重复提示同一件事。";
  }
  // Never let a numeric field's blur replace the destination of a click.
  function refreshFieldStatus(t) {
    const pending=changes();
    const bar=root.querySelector("#"+barId);
    bar.hidden=!root.dataset.personaConflict&&!Object.keys(pending).length;
    const k=t.dataset.hs;
    if(t.type==="number"&&k){
      const badge=t.closest("label")?.querySelector("b.tnum");
      if(badge)badge.textContent=`${Math.round(H[k][t.dataset.k]*1000)/10}%`;
    }
    if(only==="techMode"){
      const tech=root.querySelector("[data-hl-tech-summary]");
      if(tech)tech.outerHTML=hlTechSummary(H.techMode,H0.techMode,rtAll);
    }
    if(k==="proactive"||k==="morning"){
      const node=root.querySelector(`[data-hl-mode-summary="${k}"]`);
      if(node)node.outerHTML=hlModeSummary(k,H,H0,rtAll,d.consumers);
    }
    if(only)return;
    for(const [id,label,links] of hlPanes){
      const group=root.querySelector(`[data-hl-show="${id}"]`); if(!group)continue;
      const fields=id==="scope"?[...HLX_APPLY,"perGroup","optOut","optOutPhrase"]:links.map(([x])=>x);
      if(fields.some(x=>Object.hasOwn(pending,x))){
        group.setAttribute("data-hl-edited","");group.setAttribute("aria-label",label+"，未保存");
      }else{group.removeAttribute("data-hl-edited");group.removeAttribute("aria-label");}
    }
    refreshPrivateChoices();
    const note=root.querySelector("[data-hl-follow-note]");
    if(note)note.textContent=followContext();
  }
  function resetReady(sec) {
    if(root.dataset.personaConflict){toast("这份设置已在别处更新，请先核对草稿。");return false;}
    if(Object.keys(changes()).some(k=>k!==sec)){
      toast("其他设置还有未保存的改动，请先保存或放弃，再恢复这一项。");
      return false;
    }
    return true;
  }
  function chooseRadio(button) {
    const {seg,k,o}=button.dataset;
    if(button.disabled||!seg||!k)return;
    if(H[seg]?.[k]===o){button.focus({preventScroll:true});return;}
    H[seg]={...H[seg],[k]:o};
    draw();
    // Redrawing dependent fields also recreates the radio itself.
    const next=[...root.querySelectorAll("button[data-seg]")].find(x=>x.dataset.seg===seg&&x.dataset.k===k&&x.dataset.o===o);
    next?.focus({preventScroll:true});
  }
  root.addEventListener("keydown",e=>{
    if(e.isComposing||e.shiftKey||e.ctrlKey||e.altKey||e.metaKey)return;
    const button=e.target.closest("button[data-seg]");
    if(!button||button.disabled)return;
    const radios=[...button.closest('[role="radiogroup"]').querySelectorAll('button[data-seg]:not([disabled])')];
    const i=radios.indexOf(button),n=radios.length;
    if(i<0||!n)return;
    const choices={ArrowLeft:(i+n-1)%n,ArrowUp:(i+n-1)%n,ArrowRight:(i+1)%n,ArrowDown:(i+1)%n,Home:0,End:n-1};
    if(!Object.hasOwn(choices,e.key))return;
    e.preventDefault();
    chooseRadio(radios[choices[e.key]]);
  });
  const addTag = (sec, k, raw) => { const s = String(raw || "").trim(); const spec = HL_SEC.find(x => x[0] === sec)[3].find(f => f[0] === k); if (!s) return; if ([...s].length > spec[4] || /\n/.test(s)) return toast(`每条最多 ${spec[4]} 字，一行`); const list = H[sec][k] || []; if (list.length >= spec[3]) return toast(`最多 ${spec[3]} 条`); if (list.some(x => hlKey(x) === hlKey(s))) return toast("已经有了"); H[sec] = { ...H[sec], [k]: [...list, s] }; draw(); };
  root.addEventListener("keydown", e => { const t = e.target; if (t.dataset?.tagin && e.key === "Enter" && !e.isComposing) { e.preventDefault(); addTag(t.dataset.tagin, t.dataset.k, t.value); } });
  root.addEventListener("change", e => { const t = e.target, sec = t.dataset.hs, k = t.dataset.k;
    if (t.dataset.c2cSec) {
      const s = t.dataset.c2cSec, ck = t.dataset.c2cK;
      if (!H[s]) H[s] = { ...C2C_DEF[s] };
      if (t.type === "checkbox") H[s] = { ...H[s], [ck]: t.checked };
      else if (t.tagName === "SELECT") {
        const n = +t.value;
        if (s === "c2cProactive" && (ck === "quietHoursStart" || ck === "quietHoursEnd")) {
          const other = ck === "quietHoursStart" ? H[s].quietHoursEnd : H[s].quietHoursStart;
          if (n === other) { toast("免打扰的开始和结束不能相同"); return draw(); }
        }
        H[s] = { ...H[s], [ck]: n };
      } else if (t.type === "number") {
        const raw = t.value.trim(), n0 = Number(raw);
        if (raw === "" || !Number.isFinite(n0) || n0 < 0) { toast("请填一个数字"); return draw(); }
        const isMs = t.dataset.c2cUnit === "ms";
        let n = isMs ? c2cMsToApi(n0) : Math.round(n0);
        const mn = +t.dataset.min, mx = +t.dataset.max;
        const clamped = Math.min(mx, Math.max(mn, n));
        if (clamped !== n) { n = clamped; toast("已调整到范围内"); }
        const next = { ...H[s], [ck]: n };
        if (s === "c2cMerge") {
          const minMs = ck === "minMs" ? n : next.minMs, maxMs = ck === "maxMs" ? n : next.maxMs, totalMs = ck === "totalMs" ? n : next.totalMs;
          if (minMs > maxMs) { toast("最短等待不能长过最长等待"); return draw(); }
          if (maxMs > totalMs) { toast("最长等待不能长过合计上限"); return draw(); }
        }
        H[s] = next;
        t.value=String(isMs?c2cMsView(n):n);
        return refreshFieldStatus(t);
      } else return;
      return draw();
    }
    if (t.dataset.hlShared==="rules") {
      setShared(t.checked);
      return draw();
    }
    if (t.dataset.hlShared==="lab") {
      if (!sharedOn(H) || !hlxOk.has("applyToMain") || !hlxOk.has("applyToPrivate")) return draw();
      // This switch only changes the lab prerequisite. Preserve the effective shared rules.
      setSharedKey("applyToPrivate",t.checked);
      setSharedKey("applyToMain",!t.checked || H0.applyToMain?.enabled===true);
      return draw();
    }
    if (t.dataset.hlx) { const k = t.dataset.hlx; if (!hlxOk.has(k)) { t.checked = false; return; } H[k] = { ...(H[k] && typeof H[k] === "object" ? H[k] : {}), enabled: t.checked }; }
    else if (t.dataset.ht) { if (t.type === "checkbox") H.enabled = t.checked; else { const s = t.value.trim(); if (!s || [...s].length > 20) { toast("口令要是 1–20 字的一行"); return draw(); } H.optOutPhrase = s; } }
    else if (t.dataset.hg) { H.perGroup = { ...(H.perGroup || {}), [t.dataset.hg]: { ...(H.perGroup?.[t.dataset.hg] || {}), enabled: t.checked } }; }
    else if (t.dataset.hgf) { const g = t.dataset.hgf, c = { ...H.perGroup[g] }; if (t.checked) delete c[t.dataset.f]; else c[t.dataset.f] = false; H.perGroup = { ...H.perGroup, [g]: c }; }
    else if (sec && t.type === "checkbox") H[sec] = { ...H[sec], [k]: t.checked };
    else if (sec && t.tagName === "SELECT") H[sec] = { ...H[sec], [k]: +t.value };
    else if (sec && t.dataset.ph) { const s = t.value.trim(); if (!s || [...s].length > 20) { toast("口令要是 1–20 字的一行"); return draw(); } H[sec] = { ...H[sec], [k]: s }; }
    else if (sec && t.dataset.txt) { const s = t.value.trim(), mx = +t.dataset.txt; if (!s || [...s].length > mx || /\n/.test(s)) { toast(`要是 1–${mx} 字的一行`); return draw(); } H[sec] = { ...H[sec], [k]: s }; } /* HOSINO-HUMANLIKE-FUN7 v1 */
    else if (sec && t.type === "number") { const s = t.value.trim(), n = Number(s), mn = +t.dataset.min, mx = +t.dataset.max; if (s === "" || !(n >= mn && n <= mx) || (t.dataset.int && !Number.isInteger(n))) { toast(`要在 ${mn}–${mx} 之间${t.dataset.int ? "的整数" : ""}`); return draw(); } H[sec] = { ...H[sec], [k]: n }; }
    else return;
    if(t.type==="number"||t.type==="text")return refreshFieldStatus(t);
    draw(); });
  root.addEventListener("click", async e => { const b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-c2cretry")) { route(); return; }
    if (b.hasAttribute("data-c2c-resume")) {
      if (!await confirmDialog({ title: "恢复私聊主动找我？", body: "只请求清除连续未回记录，不会立即发消息。送达未确认导致的当日暂停、多次发送失败保护和其他限制仍然有效。", ok: "恢复" })) return;
      if(!root.contains(b) || !RT?.proactive?.paused || RT.proactive.resumePending || privateResumeBlock(H0,RT,d.c2cConsumers))return;
      try {
        await api.hlC2cResume();
        toast("已提交恢复请求，等待网关处理");
        const nxt = await api.hlRuntime().catch(() => null);
        if (nxt) rtAll = nxt;
        if (nxt && nxt.c2c) RT = nxt.c2c;
        else if (RT) RT = { ...RT, proactive: { ...(RT.proactive || {}), resumePending: true } };
        draw();
      } catch (x) { toast(hlSaveErr(x)); }
      return;
    }
    if (b.hasAttribute("data-c2c-reset")) { const sec = b.dataset.c2cReset, nm = C2C_TITLE[sec];
      if(!resetReady(sec))return;
      if (!await confirmDialog({ title: `「${nm}」恢复默认？`, body: "这一整段设置都会回到默认值。", ok: "继续", danger: true })) return;
      if (!await confirmDialog({ title: "确定恢复默认吗？", body: "只恢复当前项目的默认值。确认后将备份旧设置并立即保存。", ok: "恢复默认", danger: true })) return;
      if(!resetReady(sec))return;
      return submitPersonaEditor(root, () => api.hlSet({ [sec]: null }, d.params), r => `「${nm}」已恢复默认${r && "backup" in r ? (r.backup ? "，备份：" + r.backup : "（第一次写入，没有旧备份）") : ""}`, hlSaveErr); }
    if (b.dataset.seg) return chooseRadio(b);
    if (b.dataset.tagdel) { const sec = b.dataset.tagdel, k = b.dataset.k; H[sec] = { ...H[sec], [k]: H[sec][k].filter((_, i) => i !== +b.dataset.i) }; return draw(); }
    if (b.dataset.tagadd) { const i = root.querySelector(`[data-tagin="${b.dataset.tagadd}"][data-k="${b.dataset.k}"]`); return addTag(b.dataset.tagadd, b.dataset.k, i.value); }
    if (b.dataset.sug) return addTag("quirk", "phrases", b.dataset.sug);
    if (b.dataset.hgunset) { H.perGroup = { ...H.perGroup }; delete H.perGroup[b.dataset.hgunset]; return draw(); }
    if (b.dataset.hopt) { const id = b.dataset.hopt; H.optOut = { ...H.optOut, [id]: toggleOptOut(H.optOut[id],b.dataset.kind) }; return draw(); }
    if (b.dataset.hoptdel) { H.optOut = { ...H.optOut }; delete H.optOut[b.dataset.hoptdel]; return draw(); }
    if (b.hasAttribute("data-hoptadd")) { const id = root.querySelector("#hnoid").value.trim().toUpperCase(); if (!/^[0-9A-F]{32}$/.test(id)) return toast("openid 要是 32 位十六进制"); if (H.optOut?.[id]) return toast("已经在名单里了"); H.optOut = { ...(H.optOut || {}), [id]: ["all"] }; return draw(); }
    if (b.dataset.hreset) { const sec = b.dataset.hreset, nm = HL_SEC.find(x => x[0] === sec)[1];
      if(!resetReady(sec))return;
      if (!await confirmDialog({ title: `「${nm}」恢复默认？`, body: "这一整段设置都会回到默认值。", ok: "继续", danger: true })) return;
      if (!await confirmDialog({ title: "确定恢复默认吗？", body: "只恢复当前项目的默认值。确认后将备份旧设置并立即保存。", ok: "恢复默认", danger: true })) return;
      if(!resetReady(sec))return;
      return submitPersonaEditor(root, () => api.hlSet({ [sec]: null }, d.params), r => `「${nm}」已恢复默认${r && "backup" in r ? (r.backup ? "，备份：" + r.backup : "（第一次写入，没有旧备份）") : ""}`, funErr); }
    if (b.hasAttribute("data-reset")) {
      if (root.dataset.personaConflict) return reloadPersonaEditor(root);
      H = JSON.parse(JSON.stringify(H0)); return draw();
    }
    if (b.hasAttribute("data-save")) { const c = c2cClampChanges(changes()); if (!Object.keys(c).length) return;
      return submitPersonaEditor(root, () => api.hlSet(c, d.params), r => `已保存${r && "backup" in r ? (r.backup ? "，备份：" + r.backup : "（第一次写入，没有旧备份）") : ""}`, hlSaveErr); }
  });
  draw();
};
// ---------- 拟人化 → 语音设置（HOSINO-VOICE-TTS v1）：只管「用什么声音、怎么念」；发语音的频率在「表情库 → 参数」 ----------
const VT_BOOL = new Set(["voiceEmotion.enabled", "fish.emotionTags", "fish.perSentence", "fish.stripLeadingUm"]);
const VT_LABEL = { "voiceEmotion.enabled": "给语音加情绪标记", "voiceEmotion.markers": "允许的标记", "fish.emotionMap": "情绪映射表", "fish.defaultTag": "没有标记时用", "fish.emotionTags": "给每句加情绪标签", "fish.referenceId": "音色", "fish.temperature": "温度 temperature", "fish.topP": "top_p", "fish.timeoutSec": "每句超时", "fish.perSentence": "逐句合成再拼接", "fish.stripLeadingUm": "去掉开头的「嗯……」" };
// 与后端校验一致：标记 1–8 字、不含【】[]
const vtMarkOk = k => typeof k === "string" && !!k.trim() && k.trim().length <= 8 && !/[【】\[\]]/.test(k);
// ---------- 音色页（#/humanlike/voices），规格 staging/fish/voices-console-spec.md ----------
const VV_LANGS = [["", "全部语言"], ["zh", "中文"], ["ja", "日语"], ["en", "英语"], ["ko", "韩语"], ["fr", "法语"], ["de", "德语"], ["es", "西语"]];
const VV_LN = Object.fromEntries(VV_LANGS.filter(x => x[0]));
const vvT = t => scrub(t).replace(/好感度/g, "··").replace(/延迟/g, "耗时");
const vvE = t => esc(vvT(t));
const vvErr = x => x?.code === "quiet_window" ? CP_MSG.quiet_window : x?.status === 423 && x?.code === "locked" ? "默认音色已锁定，不能删除" : notReady(x) ? "音色接口后台还没上线，再等等哦" : vvT(x?.message || "出错了");
const vvLangs = a => [].concat(a || []).map(x => VV_LN[x] || String(x)).join(" / ") || "未知";
const vvNum = n => n == null ? "—" : Number(n) >= 10000 ? (Number(n) / 10000).toFixed(1) + " 万" : String(n);
const VV_ID_RE = /^[0-9a-f]{32}$/, VV_ALIAS_RE = /^[a-z][a-z0-9_]{1,23}$/;
function vvParse(raw) { const m = /^(?:https?:\/\/(?:www\.)?fish\.audio\/(?:[a-z-]+\/)?m\/)?([0-9a-f]{32})\/?(?:[?#].*)?$/i.exec(String(raw || "").trim()); return m ? m[1].toLowerCase() : null; }
function vvNamesErr(alias, nick, desc) {
  if (!VV_ALIAS_RE.test(alias)) return "别名要 2–24 位小写字母、数字或下划线，字母开头";
  if (nick.length > 10) return "中文叫法最多 10 个";
  if (nick.some(x => x.length > 16 || /[|`]/.test(x))) return "每个叫法 1–16 字，不能含 | 或 `";
  if (desc.length > 120 || /[|\r\n]/.test(desc)) return "用途说明最多 120 字一行，不能含 |";
  return "";
}
const vvCover = (id, title) => VV_ID_RE.test(id || "") ? `<span class="vv-cov"><img loading="lazy" alt="" src="/api/fun/voices/cover?id=${id}"><i aria-hidden="true">${esc([...vvT(title || "?")][0] || "?")}</i></span>` : `<span class="vv-cov"><i aria-hidden="true">${esc([...vvT(title || "?")][0] || "?")}</i></span>`;
let vvAudio = null, vvUrl = null, vvJob = null;
window.addEventListener("hashchange", vvStop);
window.addEventListener("pagehide", vvStop);
document.addEventListener("visibilitychange", () => { if (document.hidden) vvStop(); });
function vvStop() {
  const old = vvJob;
  vvJob = vvReady = null;
  if (old) {
    old.abort();
    const b = old.button;
    b.disabled = false;
    b.classList.remove("on", "ready");
    if (b.lastChild) b.lastChild.textContent = "免费试听";
  }
  if (vvAudio) { vvAudio.onended = vvAudio.onerror = null; vvAudio.pause(); vvAudio = null; }
  if (vvUrl) { URL.revokeObjectURL(vvUrl); vvUrl = null; }
}
let vvReady = null; // autoplay 被拦时保留已下载的音频：{ key, a }，再点一次直接播放、不重新请求
const VV_DECODE = "这段试听音频解不开，可能是生成出错了，稍后再试";
const vvOn = (btn, a) => { btn.classList.remove("ready"); btn.classList.add("on"); btn.lastChild.textContent = "停止"; a.onended = () => { if (vvAudio === a) vvStop(); }; a.onerror = () => { if (vvAudio === a) { vvStop(); toast(VV_DECODE); } }; };
const vvHold = (btn, key, a) => { vvReady = { key, a }; vvAudio = a; btn.classList.add("ready"); btn.lastChild.textContent = "点一下播放"; toast("浏览器拦了自动播放，再点一次就能听（不会重新请求）"); };
async function vvPlay(btn, key, text) {
  if (vvReady && vvReady.key === key && btn.classList.contains("ready")) { const a = vvReady.a; vvReady = null;
    try { await a.play(); if (vvAudio === a) vvOn(btn, a); }
    catch (e) { if (vvAudio !== a) return; if (e?.name === "NotAllowedError") vvHold(btn, key, a); else { vvStop(); toast(VV_DECODE); } } return; }
  const was = btn.classList.contains("on"); vvStop(); if (was) return;
  if (document.hidden || !btn.isConnected) return;
  if ([...text].length > 40) { toast("试听台词最多 40 字"); return; }
  const job = vvJob = new AbortController();
  job.button = btn;
  const stale = () => {
    if (vvJob !== job) return true;
    if (!btn.isConnected || document.hidden) { vvStop(); return true; }
    return false;
  };
  btn.disabled = true; btn.lastChild.textContent = "加载中…";
  let csp = false; const onV = e => { if (String(e.blockedURI || "").startsWith("blob") && /^(media-src|default-src)/.test(e.effectiveDirective || e.violatedDirective || "")) csp = true; };
  document.addEventListener("securitypolicyviolation", onV);
  try {
    const blob = await api.vvPreviewBlob(key, text, job.signal);
    if (stale()) return;
    vvUrl = URL.createObjectURL(blob); const a = new Audio(); a.preload = "none"; a.src = vvUrl; vvAudio = a;
    let err = null; try { await a.play(); } catch (e) { err = e; }
    if (stale()) return;
    if (err) {
      for (let i = 0; i < 6 && !csp && !stale(); i++) await new Promise(r => setTimeout(r, 50)); // violation 事件是异步派发的，等一小会儿
      if (stale()) return;
      if (csp) { // 只有确实是 CSP 拦了 blob: 才回落同源地址：刚合成的这句已进后端缓存，命中不再计次
        if (vvUrl) { URL.revokeObjectURL(vvUrl); vvUrl = null; }
        a.src = "/api/fun/voices/preview?" + new URLSearchParams(text ? { id: key, text } : { id: key });
        try { await a.play(); err = null; } catch (e2) { err = e2; } }
      if (stale()) return;
      if (err) { if (err.name === "NotAllowedError") { vvHold(btn, key, a); return; } vvStop(); toast(VV_DECODE); btn.lastChild.textContent = "免费试听"; return; }
    }
    vvOn(btn, a);
  } catch (x) { if (!stale()) { vvStop(); toast(x?.status != null ? vvErr(x) : VV_DECODE); } }
  finally { document.removeEventListener("securitypolicyviolation", onV); if (vvJob === job) btn.disabled = false; }
}
async function voicesView(v) {
  vvStop();
  const head = top("音色库", "语音");
  let L; try { L = await api.vvList(); } catch (x) {
    paint(v, head + `<div class="card empty"><div class="em">🎙️</div><div>${notReady(x) ? "音色接口后台还没上线，上线后这里会显示音色手册" : "音色手册没读出来：" + vvE(x.message)}</div><button class="btn" data-vvre style="margin-top:14px">再试一次</button></div>`);
    v.querySelector("[data-vvre]").onclick = () => route(); return;
  }
  const voices = Array.isArray(L?.voices) ? L.voices : [];
  const have = new Set(voices.map(x => x.id));
  const isDef = x => x.isDefault === true || (L?.default && x.alias === L.default);
  const isLocked = x => x.locked === true;
  const sorted = [...voices].sort((a, b) => isDef(b) - isDef(a));
  const card = x => `<div class="card vv-item${isDef(x) ? " vv-def" : ""}">
    <div class="vv-h">${vvCover(x.id, x.title || x.alias)}<b>${isDef(x) ? "⭐ " : ""}${vvE(x.title || x.alias)}</b><span class="vv-badges">${isDef(x) ? `<span class="pill vv-lock">默认</span>` : `<span class="pill">备用 · 仅点名</span>`}${isLocked(x) ? `<span class="pill vv-lock" title="默认音色，已锁定">🔒 已锁定</span>` : ""}</span></div>
    <div class="vv-kv"><span>别名</span><code>${vvE(x.alias)}</code></div>
    <div class="vv-kv"><span>中文叫法</span><em>${(x.nicknames || []).length ? (x.nicknames || []).map(vvE).join("、") : "—"}</em></div>
    <div class="vv-kv"><span>Fish id</span><code class="vv-id">${vvE(x.id)}</code></div>
    <div class="vv-kv"><span>素材语言</span><em>${esc(vvLangs(x.source_lang))}</em></div>
    <div class="vv-kv"><span>可输出语言</span><em>${esc(vvLangs(x.output_langs))}</em></div>
    <div class="vv-kv"><span>点赞</span><em>${vvNum(x.like_count ?? x.likes)}</em></div>
    <div class="vv-kv"><span>使用次数</span><em>${vvNum(x.use_count ?? x.uses)}</em></div>
    ${x.description ? `<div class="vv-kv"><span>用途说明</span><em>${vvE(x.description)}</em></div>` : ""}
    <div class="vv-acts"><button class="btn vv-play" data-vvplay="${esc(x.alias)}" title="使用 Fish S3 Pro 免费版试听">${ic("play")}<span>免费试听</span></button>
      <a class="btn" href="https://fish.audio/m/${esc(x.id)}" target="_blank" rel="noopener noreferrer">Fish 页面 ↗</a>
      ${isLocked(x) ? "" : `<button class="btn danger" data-vvdel="${esc(x.alias)}">${ic("trash")}<span>删除</span></button>`}</div></div>`;
  const root = paint(v, head + `<div class="vv-page">
    ${voicePreviewPanel(L?.previewRoutes, voices, CAN_COMPANION, vvE)}
    <div class="section">免费试音色</div>
    <div class="hl-tip">每张音色卡使用自己的音色。添加备用音色仅供点名使用，不改日常语音和通话的音色设置。</div>
    <label class="field vv-tt"><span>免费试听台词（选填，最多 40 字，仅用于下方音色卡）</span><input class="input" id="vvtext" maxlength="40" autocomplete="off" placeholder="留空使用示例句"></label>
    <p class="muted vv-quota">音色卡均用 s3-pro-free。同一音色和台词命中缓存时不占试听次数。</p>
    <div class="section">音色手册（${voices.length}）</div>${sorted.map(card).join("") || `<div class="card empty">手册里还没有音色</div>`}
    <div class="section">搜索 Fish 音色</div>
    <div class="card"><label class="field"><span>按角色名搜索 Fish 社区</span><input class="input" id="vvq" type="search" maxlength="40" placeholder="输入音色名称" autocomplete="off" enterkeyhint="search"></label>
      <label class="field"><span>语言</span><select class="input" id="vvlang">${VV_LANGS.map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label>
      <button class="btn" data-vvgo style="width:100%">${ic("search")}<span>搜索 Fish 音色</span></button>
      <div id="vvres" aria-live="polite"><p class="muted">输入角色名开始搜索</p></div></div>
    <div class="section">直接贴 Fish 链接</div>
    <div class="card"><label class="field"><span>fish.audio/m/… 链接或 32 位 id</span><input class="input" id="vvurl" autocomplete="off" inputmode="url" placeholder="https://fish.audio/m/…"></label>
      <button class="btn primary" data-vvurl style="width:100%">${ic("plus")}<span>添加到音色库</span></button></div>
    <details class="card vv-adv" data-vvadv><summary class="vv-advsum">高级</summary><p class="muted">添加和删除时会自动重建，这里只是备用。手改过 voices.json 之后，可以用它按音色库重写「音色手册.md」里的表格（只改表格，其余文字不动）。</p><button class="btn" data-vvregen style="width:100%">重建手册表格</button></details></div>`);
  bindVoicePreview(root, L?.previewRoutes, { owner: CAN_COMPANION, post: rawReq, confirmDialog, esc: vvE, stopFree: vvStop });
  const tt = () => root.querySelector("#vvtext").value.trim();
  root.addEventListener("error", e => { if (e.target?.matches?.(".vv-cov img")) e.target.remove(); }, true);
  root.onclick = e => { const p = e.target.closest("[data-vvplay]"), a = e.target.closest("[data-vvadd]"); if (p && !p.disabled) vvPlay(p, p.dataset.vvplay, p.hasAttribute("data-vvfixed") ? L.previewRoutes.sample : tt()); if (a) vvAddForm(a.dataset.vvadd); };
  root.querySelectorAll("[data-vvdel]").forEach(b => b.onclick = async () => {
    const a = b.dataset.vvdel; b.disabled = true;
    try {
      const pv = await api.vvDel(a, false); const rm = pv?.preview?.remove || {};
      const ok = await confirmDialog({ title: `确认删除音色 ${vvT(a)}？`, danger: true, ok: "确认删除", body: `<b>${vvE(rm.title || a)}</b> · <code class="vv-id">${vvE(rm.id || "")}</code><br>手册表格删除这一行：<pre class="vv-row">${vvE(pv?.preview?.manualRowRemoved || "")}</pre>删除后还剩 ${esc(pv?.preview?.remaining ?? "?")} 个音色，旧文件会自动备份。` });
      if (ok) { await api.vvDel(a, true); toast("已删除，旧手册已备份"); route(); return; }
    } catch (x) { toast(vvErr(x)); }
    b.disabled = false;
  });
  root.querySelector("[data-vvregen]").onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const pv = await api.vvRegen(false);
      if (pv?.changed === false) { toast("手册表格已经是最新的，不用重建"); b.disabled = false; return; }
      const rows = (Array.isArray(pv?.preview) ? pv.preview : []).map(vvE).join("\n");
      if (await confirmDialog({ title: "重建手册表格？", ok: "重建", body: `会把表格数据行改成下面这样（旧手册自动备份）：<pre class="vv-row">${rows}</pre>` }) && await confirmDialog({ title: "确定重建吗？", ok: "确定重建", danger: true, body: "表头和其余说明文字不动。" })) { const r = await api.vvRegen(true); toast(r?.changed ? "已重建，旧手册已备份" : "没有变化"); }
    } catch (x) { toast(vvErr(x)); }
    b.disabled = false;
  };
  const res = root.querySelector("#vvres"), q = root.querySelector("#vvq"), lang = root.querySelector("#vvlang");
  let seq = 0, tmr;
  const draw = items => res.innerHTML = items.length ? items.map(x => `<div class="vv-r">
      <div class="vv-h">${vvCover(x.id, x.title)}<b>${vvE(x.title || "（无名）")}</b>${x.author ? `<small class="muted">by ${vvE(x.author)}</small>` : ""}</div>
      <div class="muted vv-meta">${esc(vvLangs(x.languages))} · 点赞 ${vvNum(x.like_count)} · 使用 ${vvNum(x.use_count)}</div>
      ${x.description ? `<p class="muted vv-desc">${vvE(String(x.description).slice(0, 200))}</p>` : ""}
      <div class="vv-acts"><button class="btn vv-play" data-vvplay="${esc(x.id)}" title="使用 Fish S3 Pro 免费版试听">${ic("play")}<span>免费试听</span></button>
        ${have.has(x.id) || x.inLibrary ? `<span class="pill vv-in">已在库里</span>` : `<button class="btn primary" data-vvadd="${esc(x.id)}">${ic("plus")}<span>加入</span></button>`}
        <a class="btn" href="https://fish.audio/m/${esc(x.id)}" target="_blank" rel="noopener noreferrer">fish.audio ↗</a></div></div>`).join("") : `<p class="muted">没搜到，换个名字或语言试试</p>`;
  const search = async () => {
    const t = q.value.trim(), my = ++seq; if (!t) { res.innerHTML = `<p class="muted">输入角色名开始搜索</p>`; return; }
    res.innerHTML = `<p class="muted vv-loading">搜索中…</p>`;
    try { const r = await api.vvSearch(t, lang.value, 20); if (my !== seq) return; draw((Array.isArray(r?.items) ? r.items : []).filter(x => VV_ID_RE.test(x?.id || ""))); }
    catch (x) { if (my !== seq) return; res.innerHTML = `<div class="fun-warn vv-fail">搜索失败：${vvE(vvErr(x))}<br><button class="btn" data-vvretry style="margin-top:8px">重试</button></div>`; res.querySelector("[data-vvretry]").onclick = search; }
  };
  q.oninput = () => { clearTimeout(tmr); tmr = setTimeout(search, 450); };
  q.onkeydown = e => { if (e.key === "Enter") { clearTimeout(tmr); search(); } };
  lang.onchange = () => { clearTimeout(tmr); search(); };
  root.querySelector("[data-vvgo]").onclick = () => { clearTimeout(tmr); search(); };
  root.querySelector("[data-vvurl]").onclick = () => { const id = vvParse(root.querySelector("#vvurl").value); if (!id) { toast("链接格式不对：要 https://fish.audio/m/<32 位 id> 或直接 32 位 id"); return; } if (have.has(id)) { toast("这个音色已经在库里了"); return; } vvAddForm(id); };
}
function vvAddForm(id) {
  const close = sheet(`<h2>添加到音色库</h2><p class="muted" style="font-size:14px">Fish id <code class="vv-id">${esc(id)}</code><br><b>仅在点名时使用，默认音色不变。</b></p>
    <label class="field"><span>别名（英文，2–24 位）</span><input class="input" id="vva-al" maxlength="24" autocomplete="off" autocapitalize="off" placeholder="小写字母开头，可含数字和下划线"></label>
    <label class="field"><span>中文叫法（逗号分隔，最多 10 个）</span><input class="input" id="vva-nn" maxlength="200" autocomplete="off" placeholder="输入一个或多个叫法"></label>
    <label class="field"><span>用途说明（选填，≤120 字）</span><input class="input" id="vva-de" maxlength="120" autocomplete="off"></label>
    <div style="display:flex;gap:10px;margin-top:6px"><button class="btn" data-no style="flex:1">取消</button><button class="btn primary" data-yes style="flex:1">下一步：预览</button></div>`, el => {
    el.querySelector("[data-no]").onclick = () => close();
    const yes = el.querySelector("[data-yes]"), al = el.querySelector("#vva-al");
    yes.onclick = async () => {
      const alias = al.value.trim(), nicknames = [...new Set(el.querySelector("#vva-nn").value.split(/[,，、]/).map(x => x.trim()).filter(Boolean))], description = el.querySelector("#vva-de").value.trim();
      const bad = vvNamesErr(alias, nicknames, description); if (bad) { toast(bad); al.focus(); return; }
      const body = { id, alias, nicknames, description }; yes.disabled = true;
      let pv; try { pv = await api.vvAdd(body, false); }
      catch (x) { toast(x?.status === 409 && x.code !== "dup_id" ? vvErr(x) + "，换个别名或叫法吧" : vvErr(x)); yes.disabled = false; if (x?.status === 409 || x?.status === 400) { al.focus(); al.select(); } return; }
      close(true);
      const e = pv?.preview?.entry || {}, f = pv?.preview?.fish || {};
      const ok = await confirmDialog({ title: "确认添加音色", ok: "确认添加", body: `<b>${vvE(e.title || f.title || alias)}</b>${f.author ? ` · by ${vvE(f.author)}` : ""}<br>别名 <code>${vvE(e.alias || alias)}</code>；中文叫法：${(e.nicknames || nicknames).map(vvE).join("、") || "—"}<br>素材语言：${esc(vvLangs(e.source_lang))}；可输出语言：${esc(vvLangs(e.output_langs))}<br>${e.style || description ? "用途说明：" + vvE(e.style || description) + "<br>" : ""}手册表格新增一行：<pre class="vv-row">${vvE(pv?.preview?.manualRow || "")}</pre><b>仅在点名时使用，默认音色不变。</b>` });
      if (!ok) return;
      try { await api.vvAdd(body, true); toast("已添加备用音色"); route(); } catch (x) { toast(vvErr(x)); }
    };
    setTimeout(() => al.focus(), 50);
  });
}
async function voiceTtsView(v) {
  const head = top("合成", "语音");
  const [g, o, lb] = await Promise.allSettled([api.vtGet(), api.vtOptions(), api.vvList()]);
  const libDef = lb.status === "fulfilled" && Array.isArray(lb.value?.voices) ? lb.value.voices.find(x => x?.isDefault === true) || null : null;
  if (g.status === "rejected") { const x = g.reason; if (x?.status === 401) throw x;
    const r0 = paint(v, head + `<div class="card empty vt"><b>🔈</b>${notReady(x) ? "语音设置的后台接口还没上线，上线后这里就能用" : "语音设置没读出来：" + esc(scrub(x?.message || "未知错误"))}<br><br><button type="button" class="btn" data-vtretry>再试一次</button> <a class="btn" href="#/voice#rules">发语音规则</a></div>`);
    r0.querySelector("[data-vtretry]").onclick = () => route(); return; }
  const d = g.value || {}; let OPT = o.status === "fulfilled" && o.value && typeof o.value === "object" ? o.value : null; const optErr = OPT ? "" : (notReady(o.reason) ? "后台还没开放选项接口" : scrub(o.reason?.message || "未知错误"));
  const K = d.keyPresent === true ? true : d.keyPresent === false ? false : null;
  const daily = d.params?.fish?.model, vr = d.voiceRoute;
  const normal = d.previewRoutes?.normalModel;
  const normalLabel = normal === "drama-3" ? "按量计费" : normal === "s3-pro-free" ? "免费合成" : "需核对";
  if (!["s3-pro", "s3-pro-free"].includes(daily) || !["configured", "default", "unsupported"].includes(vr?.source) || vr.previewModel !== "s3-pro-free") {
    const r0 = paint(v, head + `<div class="card empty vt" role="alert">暂时无法核实日常语音模型，已暂停编辑，防止覆盖现有设置。<br><br><button type="button" class="btn" data-vtretry>重新读取</button></div>`);
    r0.querySelector("[data-vtretry]").onclick = () => route(); return;
  }
  const origin = vr.source === "configured" ? "配置指定" : vr.source === "unsupported" ? "路由未确认，默认模型为" : "默认模型为";
  const routeInfo = vr.source === "unsupported" ? "请核对服务器上的引擎、模型和回退设置。此页只修改音色和合成参数。" :
    daily === "s3-pro" ? "此模型可能计费。请核对 QQ 端是否已启用付费脚本，原免费脚本仍只用免费版。" :
    "配套脚本合成失败后停止，不切换到付费引擎。";
  const clone = x => JSON.parse(JSON.stringify(x ?? {}));
  const P0 = clone(d.params); for (const s of ["voiceEmotion", "fish"]) if (!P0[s] || typeof P0[s] !== "object") P0[s] = {};
  let P = clone(P0);
  const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const changes = () => { const c = {};
    for (const s of ["voiceEmotion", "fish"]) { const so = {}; for (const k of new Set([...Object.keys(P0[s]), ...Object.keys(P[s])])) { if (s === "fish" && (k === "model" || k === "fallback")) continue; const a = P0[s][k], b = P[s][k]; const same = VT_BOOL.has(s + "." + k) ? (a === true) === (b === true) : eq(a, b); if (!same) so[k] = b === undefined ? null : b; } if (Object.keys(so).length) c[s] = so; }
    return c; };
  const sw = (key, on, lab) => `<span class="switch"><input type="checkbox" data-vb="${key}" ${on ? "checked" : ""} aria-label="${esc(lab)}"><i></i></span>`;
  const swRow = (key, desc = "") => { const [s, k] = key.split("."); return `<label class="switchrow"><div class="grow"><b>${esc(VT_LABEL[key])}</b>${desc ? `<div class="faint fs">${desc}</div>` : ""}</div>${sw(key, P[s][k] === true, VT_LABEL[key])}</label>`; };
  const sel = (key, items, cur) => { const has = items.some(([val]) => val === cur); const list = has || cur == null ? items : [[cur, String(cur) + "（当前）"], ...items];
    return `<select class="input" data-vs="${key}" aria-label="${esc(VT_LABEL[key] || key)}" ${OPT ? "" : "disabled"}>${list.map(([val, t]) => `<option value="${esc(val)}" ${val === cur ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`; };
  const tags = () => OPT && Array.isArray(OPT.emotionTags) ? OPT.emotionTags.map(String) : [];
  const draw = () => { const y = scrollY, F = P.fish, E = P.voiceEmotion;
    const voices = OPT && Array.isArray(OPT.voices) ? OPT.voices.filter(x => x && /^[0-9a-f]{32}$/.test(x.id)) : [];
    const knownVoice = voices.some(x => x.id === F.referenceId); const manual = root.dataset.manual === "1" || (!!F.referenceId && !knownVoice);
    const map = F.emotionMap && typeof F.emotionMap === "object" ? F.emotionMap : {}; const mkeys = Object.keys(map); const marks = Array.isArray(E.markers) ? E.markers : [];
    root.querySelector("#vtf").innerHTML = `
      ${optErr ? `<div class="fun-warn vt-optwarn" role="status">⚠️ <b>选项没加载出来</b><span>${esc(optErr)}。音色列表和情绪标签暂时不可选，其他设置仍可修改。</span><button type="button" class="btn sm" data-vtopt>重新加载选项</button></div>` : ""}
      <div class="section">引擎</div><div class="card form">
        <div class="row" data-vt-daily><div class="grow"><b>QQ 日常语音 · Fish</b><div class="faint fs" data-vt-route-details>${origin} <code class="mono">${esc(daily)}</code>。${routeInfo}</div></div><span class="pill ${daily === "s3-pro-free" && vr.source !== "unsupported" ? "ok" : "warn"}">${vr.source === "unsupported" ? "需核对" : daily === "s3-pro-free" ? "免费版" : "可能计费"}</span></div>
        <div class="row" data-vt-preview><div class="grow"><b>音色库免费试听</b><div class="faint fs">音色卡固定使用 <code class="mono">${esc(vr.previewModel)}</code>。试听不改日常模型或回退方式。</div></div><span class="pill ok">免费版</span></div>
        <div class="row" data-vt-normal><div class="grow"><b>普通通话 · Fish</b><div class="faint fs">${normal === "drama-3" ? '合成用 <code class="mono">drama-3</code>，拨打前需确认费用。' : normal === "s3-pro-free" ? '合成用 <code class="mono">s3-pro-free</code>，语音识别仍可能计费。' : '普通通话合成型号待核对。'}低延迟通话走独立实时双工线路。</div></div><span class="pill ${normal === "s3-pro-free" ? "ok" : "warn"}">${normalLabel}</span></div>
        <div class="row"><div class="grow"><b>同一音色对比</b><div class="faint fs">${F.referenceId !== P0.fish.referenceId ? "音色有未保存的更改，试听仍用已保存的音色。" : !d.previewRoutes?.referenceId ? "请先保存有效音色。" : d.previewRoutes.dailyPaid === true || d.previewRoutes.normalPaid === true ? "使用已保存音色和同一句示例，付费试听逐次确认。" : "音色库当前仅开放免费试听。"}</div></div><a class="btn sm" href="#/voice#voices">去音色库</a></div>
        <div class="row vt-key"><div class="grow"><b>Fish 密钥</b><div class="faint fs">只显示有没有配置，密钥本身不会出现在这里，也不能在这里填</div></div><span class="pill ${K === true ? "ok" : K === false ? "warn" : ""}" data-vtkey="${K}">${K === true ? "已配置" : K === false ? "未配置" : "未知"}</span></div>
        ${libDef && typeof libDef.id === "string" && typeof F.referenceId === "string" && F.referenceId && libDef.id.toLowerCase() !== F.referenceId.toLowerCase() ? `<div class="hl-need" role="status" data-vtdefmis>⚠️ 默认音色和音色库标记的默认不一致<span class="faint fs" style="display:block">这里填的是 <code class="mono">${esc(F.referenceId)}</code>，音色库标记的默认是 ${vvE(libDef.title || libDef.alias || "")}（<code class="mono">${esc(libDef.id)}</code>）。不会自动改，也不影响保存。</span></div>` : ""}
        ${K === false ? `<div class="hl-need" role="status">⚠️ Fish 密钥未配置，无法合成新语音或生成新试听。</div>` : ""}
      </div>
      <div class="section">情绪标记</div>
      <div class="card form fun-sec ${E.enabled === true ? "" : "off"}">
        ${swRow("voiceEmotion.enabled", "关着时提示词与现在完全一样")}
        <div class="field"><span>${VT_LABEL["voiceEmotion.markers"]} <span class="faint fs">（${marks.length} / 30，一个都不选 = 用映射表全部）</span></span>
          <div class="chips vt-chips">${mkeys.map(k => `<button type="button" class="chip" aria-pressed="${marks.includes(k)}" data-vmark="${esc(k)}" ${!marks.includes(k) && marks.length >= 30 ? "disabled" : ""}>${esc(k)}</button>`).join("") || `<span class="faint fs">映射表是空的</span>`}</div></div>
        <label class="field"><span>${VT_LABEL["fish.defaultTag"]}</span>${sel("fish.defaultTag", [["", "无"], ...tags().map(t => [t, t])], F.defaultTag ?? "")}</label>
        ${swRow("fish.emotionTags")}
        <details class="vt-map"><summary>${VT_LABEL["fish.emotionMap"]} <span class="faint fs">（${mkeys.length} / 60 条，中文标记 → 标签）</span></summary>
          <div class="vt-rows">${mkeys.map((k, i) => `<div class="inrow vt-mrow"><input class="input" value="${esc(k)}" maxlength="8" data-vmk="${i}" aria-label="第 ${i + 1} 条的中文标记" autocomplete="off"><span class="faint">→</span>${OPT ? `<select class="input" data-vmv="${i}" aria-label="第 ${i + 1} 条的标签">${[...new Set([...tags(), map[k]])].map(t => `<option value="${esc(t)}" ${t === map[k] ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>` : `<span class="mono vt-tagro">${esc(map[k])}</span>`}<button type="button" class="btn sm vt-del" data-vmdel="${i}" aria-label="删除「${esc(k)}」">✕</button></div>`).join("")}</div>
          ${mkeys.length < 60 && OPT ? `<div class="inrow vt-mrow vt-add"><input class="input" id="vtnk" maxlength="8" placeholder="新标记，1–8 字" autocomplete="off" aria-label="新标记"><span class="faint">→</span><select class="input" id="vtnv" aria-label="新标记的标签">${tags().map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("")}</select><button type="button" class="btn sm" data-vmadd>添加</button></div>` : ""}
          <div class="fun-reset"><button type="button" class="btn sm" data-vmreset>↺ 映射表恢复默认…</button></div>
        </details>
      </div>
      <div class="section">Fish 合成</div><div class="card form">
        <label class="field"><span>${VT_LABEL["fish.referenceId"]}</span>${OPT ? `<select class="input" data-vs="fish.voice" aria-label="音色">${voices.map(x => `<option value="${esc(x.id)}" ${!manual && x.id === F.referenceId ? "selected" : ""}>${esc(x.title || x.alias || x.id)}${x.default ? "（默认）" : ""}</option>`).join("")}<option value="__manual" ${manual ? "selected" : ""}>手动填写 32 位 ID…</option></select>` : ""}
          ${manual || !OPT ? `<input class="input mono" value="${esc(F.referenceId ?? "")}" maxlength="32" data-vt="fish.referenceId" placeholder="32 位十六进制" autocomplete="off" spellcheck="false" aria-label="音色 ID" style="margin-top:8px">` : ""}</label>
        <label class="field"><span>${VT_LABEL["fish.temperature"]} <b class="tnum">${(+(F.temperature ?? 0)).toFixed(2)}</b></span><input type="range" class="range" min="0" max="1" step="0.05" value="${esc(F.temperature ?? 0.5)}" data-vr="fish.temperature"></label>
        <label class="field"><span>${VT_LABEL["fish.topP"]} <b class="tnum">${(+(F.topP ?? 0)).toFixed(2)}</b></span><input type="range" class="range" min="0" max="1" step="0.05" value="${esc(F.topP ?? 0.6)}" data-vr="fish.topP"></label>
        <label class="field"><span>${VT_LABEL["fish.timeoutSec"]}</span><div class="inrow"><input class="input" type="number" min="3" max="120" step="any" inputmode="decimal" value="${esc(F.timeoutSec ?? "")}" data-vn="fish.timeoutSec" data-min="3" data-max="120"><span class="faint">秒（3–120）</span></div></label>
        ${swRow("fish.perSentence")}
        ${swRow("fish.stripLeadingUm")}
      </div>
      <button type="button" class="btn danger" data-vtall style="width:100%;margin-top:14px">恢复音色与合成参数…</button>
      `;
    root.querySelector("#vtsb").hidden = !Object.keys(changes()).length; scrollTo(0, y); };
  const root = paint(v, head + `<div class="hl-need soft vt-tip">ℹ️ 改动下一次合成就生效；情绪标记提示约 5 秒内生效，不用重启。</div><div id="vtf" class="vt"></div>` + dirtyBar("vtsb", "保存语音设置"));
  root.classList.add("vt-page");
  const setF = (key, val) => { const [s, k] = key.split("."); if (!k) P[s] = val; else P[s] = { ...P[s], [k]: val }; };
  const mapEntries = () => Object.entries(P.fish.emotionMap && typeof P.fish.emotionMap === "object" ? P.fish.emotionMap : {});
  const bad = m => { toast(m); draw(); };
  root.addEventListener("input", e => { const t = e.target; if (t.dataset.vr) { const n = Math.round(+t.value * 100) / 100; setF(t.dataset.vr, n); t.closest("label").querySelector(".tnum").textContent = n.toFixed(2); root.querySelector("#vtsb").hidden = !Object.keys(changes()).length; } });
  root.addEventListener("change", e => { const t = e.target;
    if (t.dataset.vb) { setF(t.dataset.vb, t.checked); return draw(); }
    if (t.dataset.vs === "fish.voice") { if (t.value === "__manual") root.dataset.manual = "1"; else { root.dataset.manual = ""; setF("fish.referenceId", t.value); } return draw(); }
    if (t.dataset.vs) { setF(t.dataset.vs, t.value); return draw(); }
    if (t.dataset.vt) { const key = t.dataset.vt, s = t.value.trim();
      if (key === "fish.referenceId") { const id = s.toLowerCase(); if (!/^[0-9a-f]{32}$/.test(id)) return bad("音色 ID 要是 32 位十六进制"); setF(key, id); return draw(); }
      setF(key, s); return draw(); }
    if (t.dataset.vn) { const s = t.value.trim(), n = Number(s), mn = +t.dataset.min, mx = +t.dataset.max; if (s === "" || !Number.isFinite(n) || n < mn || n > mx) return bad(`要在 ${mn}–${mx} 之间`); setF(t.dataset.vn, n); return draw(); }
    if (t.dataset.vmk != null) { const i = +t.dataset.vmk, ent = mapEntries(), old = ent[i][0], s = t.value.trim();
      if (!vtMarkOk(s)) return bad("标记要 1–8 字，不含【】[]"); if (s !== old && ent.some(([k]) => k === s)) return bad("映射表里已经有这个标记了");
      ent[i] = [s, ent[i][1]]; setF("fish.emotionMap", Object.fromEntries(ent)); if (Array.isArray(P.voiceEmotion.markers)) setF("voiceEmotion.markers", P.voiceEmotion.markers.map(m => m === old ? s : m)); return draw(); }
    if (t.dataset.vmv != null) { const ent = mapEntries(); ent[+t.dataset.vmv] = [ent[+t.dataset.vmv][0], t.value]; setF("fish.emotionMap", Object.fromEntries(ent)); return draw(); }
  });
  root.addEventListener("click", async e => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.vmark != null) { const k = b.dataset.vmark, m = Array.isArray(P.voiceEmotion.markers) ? P.voiceEmotion.markers : []; if (!m.includes(k) && m.length >= 30) return toast("最多选 30 个"); setF("voiceEmotion.markers", m.includes(k) ? m.filter(x => x !== k) : [...m, k]); return draw(); }
    if (b.dataset.vmdel != null) { const ent = mapEntries(), [k] = ent[+b.dataset.vmdel]; ent.splice(+b.dataset.vmdel, 1); setF("fish.emotionMap", Object.fromEntries(ent)); const m = P.voiceEmotion.markers; if (Array.isArray(m) && m.includes(k)) { setF("voiceEmotion.markers", m.filter(x => x !== k)); toast(`「${k}」也从允许的标记里去掉了`); } return draw(); }
    if (b.hasAttribute("data-vmadd")) { const k = root.querySelector("#vtnk").value.trim(), tg = root.querySelector("#vtnv").value, ent = mapEntries();
      if (!vtMarkOk(k)) return toast("标记要 1–8 字，不含【】[]"); if (ent.some(([x]) => x === k)) return toast("映射表里已经有这个标记了"); if (ent.length >= 60) return toast("最多 60 条");
      setF("fish.emotionMap", Object.fromEntries([...ent, [k, tg]])); draw(); root.querySelector(".vt-map").open = true; return; }
    if (b.hasAttribute("data-vtopt")) { b.disabled = true; try { await api.vtOptions(); route(); } catch (x) { toast("还是没加载出来：" + scrub(x.message || "")); b.disabled = false; } return; }
    if (b.hasAttribute("data-vmreset") || b.hasAttribute("data-vtall")) { const all = b.hasAttribute("data-vtall"), nm = all ? "音色与合成参数" : "情绪映射表";
      if (!await confirmDialog({ title: `${nm}恢复默认？`, body: all ? "情绪标记、音色和合成参数会恢复默认。日常模型和回退方式保持不变。" : "映射表会回到默认的 30 条；不在默认表里的「允许的标记」需要你重新选。", ok: "继续", danger: true })) return;
      if (!await confirmDialog({ title: "确定恢复默认吗？", body: "会先备份旧设置，再保存默认值。此页其他未保存的修改会丢失。", ok: "恢复默认", danger: true })) return;
      try { const r = await api.vtSet(all ? { voiceEmotion: null, fish: null } : { fish: { emotionMap: null }, ...(Array.isArray(P0.voiceEmotion.markers) && P0.voiceEmotion.markers.length ? { voiceEmotion: { markers: null } } : {}) }); toast(`${nm}已恢复默认${r?.backup ? "，旧设置已备份" : ""}`); route(); } catch (x) { toast(funErr(x)); } return; }
    if (b.hasAttribute("data-reset")) { P = clone(P0); root.dataset.manual = ""; return draw(); }
    if (b.hasAttribute("data-save")) { const c = changes(); if (!Object.keys(c).length) return;
      const names = ["voiceEmotion", "fish"].flatMap(s => Object.keys(c[s] || {}).map(k => s + "." + k)).map(k => VT_LABEL[k] || k);
      if (!await confirmDialog({ title: "保存语音设置？", body: `会改这些：${esc(names.join("、"))}。配套脚本在下一次合成时读取这些设置。`, ok: "保存" })) return;
      b.disabled = true; try { const r = await api.vtSet(c); toast(`已保存${r?.backup ? "，旧设置已备份" : ""}`); route(); } catch (x) { toast(funErr(x)); b.disabled = false; } }
  });
  draw();
}
VIEWS.config = async v => {
  const c = await api.config(); const cfg = c.config || {};
  const want=pendingConfigPath;pendingConfigPath=null;
  const wantTop=want?.[0];
  paint(v, top("配置", "只读 · 敏感信息已隐藏") + `<div class="card" style="margin-bottom:14px;display:flex;gap:10px;align-items:center"><span>🔒</span><div class="muted" style="font-size:14px">这里只能查看。密钥、令牌之类的内容已经替你藏好了。${c.path ? `<br><span class="mono faint">${esc(c.path)}</span>` : ""}</div></div>
    <div class="list tree">${Object.entries(cfg).map(([k, val], i) => `<details data-config-root="${esc(k)}" ${(wantTop ? k === wantTop : i === 0) ? "open" : ""} ${k === wantTop ? 'id="cfg-hit"' : ""}><summary>${esc(k)} <span class="faint" style="font-weight:400;font-size:13px">${Array.isArray(val) ? val.length + " 项" : val && typeof val === "object" ? Object.keys(val).length + " 项" : esc(String(val))}</span></summary>${val && typeof val === "object" ? jsonView(val) : ""}</details>`).join("") || `<div class="empty">配置为空</div>`}</div>`);
  v.querySelector(".tree")._config=cfg;
  if(want)focusConfig(v,want);
};

// ================= v2 功能 =================
// 通用：确认弹窗（可要求输入文字二次确认）
function confirmDialog({ title, body = "", ok = "确定", danger = false, typeText = "" }) {
  return new Promise(res => {
    let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    const close = sheet(`<h2>${esc(title)}</h2><div class="muted" style="font-size:14.5px;margin-bottom:16px">${body}</div>
      ${typeText ? `<label class="field"><span>请输入「${esc(typeText)}」确认</span><input class="input" id="cf-in" autocomplete="off"></label>` : ""}
      <div style="display:flex;gap:10px;margin-top:6px"><button class="btn" data-no style="flex:1">再想想</button><button class="btn ${danger ? "danger solid" : "primary"}" data-yes style="flex:1" ${typeText ? "disabled" : ""}>${esc(ok)}</button></div>`, el => {
      const yes = el.querySelector("[data-yes]"), inp = el.querySelector("#cf-in");
      if (inp) { inp.oninput = () => { yes.disabled = inp.value.trim() !== typeText; }; setTimeout(() => inp.focus(), 50); }
      el.querySelector("[data-no]").onclick = () => { fin(false); close(true); };
      yes.onclick = () => { fin(true); close(true); };
    });
    const host = [...document.querySelectorAll("[data-v3sheet]")].at(-1); if (host) { host.dataset.confirm = "1"; host._onclose = () => fin(false); }
  });
}
// 调用包装：接口没开放时温柔提示
async function act(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r ?? true; }
  catch (e) { toast(notReady(e) ? "这个功能后台还没开放，再等等哦" : e.message); return null; }
}
const notReadyCard = (what = "这部分") => `<div class="card empty"><b>🛠</b>${esc(what)}还在准备中，后台接口开放后这里就会出现内容</div>`;
const errCard = e => notReady(e) ? notReadyCard() : e.code === "UNAVAILABLE" ? `<div class="card empty"><b>⏳</b>网关现在有点忙，暂时拿不到这部分数据<br><span style="font-size:12.5px">${esc(e.message)}</span></div>` : `<div class="card muted">${esc(e.message)}</div>`;
async function section(el, title, loader, render) {
  el.innerHTML = `<div class="section">${title}</div><div class="skel" style="height:80px"></div>`;
  try { const d = await loader(); el.innerHTML = `<div class="section">${title}</div>` + render(d); return d; }
  catch (e) { el.innerHTML = `<div class="section">${title}</div>` + errCard(e); }
}

// ---- 2 会话操作 ----
async function sessionOp(op, sess, closeSheet) {
  const nm = sessName(sess);
  if (op === "compact") { if (await act(() => api.sessionCompact(sess.key), "上下文已压缩，轻装上阵 ✨")) closeSheet(); return; }
  if (op === "reset") {
    if (!await confirmDialog({ title: "重置这个会话？", body: `「${esc(nm)}」的对话会从头开始，之前的上下文不再带入。`, ok: "重置" })) return;
    if (await act(() => api.sessionReset(sess.key), "会话已重置")) { cxDrafts.delete(sess.key); saveDraft(sess.key,""); closeSheet(); route(); } return;
  }
  if (op === "delete") {
    if (!await confirmDialog({ title: "删除会话", body: `「${esc(nm)}」和它的全部聊天记录会被永久删除，无法恢复。`, ok: "继续", danger: true })) return;
    if (!await confirmDialog({ title: "最后确认一次", body: "真的要删掉吗？星野 会忘记这里发生过的一切。", ok: "永久删除", danger: true, typeText: "删除" })) return;
    if (await act(() => api.sessionDelete(sess.key), "会话已删除")) { cxDrafts.delete(sess.key); saveDraft(sess.key,""); closeSheet(); location.hash = "#/sessions"; }
  }
}
function newSessionSheet() {
  sheet(`<h2>新建会话</h2><form id="ns"><label class="field"><span>名称</span><input class="input" name="label" placeholder="比如：周末旅行计划"></label>
    <div style="display:flex;gap:10px;margin-top:8px"><button type="button" class="btn" data-close style="flex:1">取消</button><button class="btn primary" style="flex:2">创建</button></div></form>`, (el, close) => {
    el.querySelector("[data-close]").onclick = close;
    el.querySelector("#ns").onsubmit = async e => { e.preventDefault(); const r = await act(() => api.sessionCreate({ label: e.target.label.value.trim() || undefined }), "新会话已创建"); if (r) { close(true); location.hash = r.key ? "#/sessions/" + encodeURIComponent(r.key) : "#/sessions"; } };
  });
}

// ---- 1 定时任务 ----
function cronSheet(j, sched) {
  if (!j) return;
  const hb = j.payload?.kind === "heartbeat" || String(j.declarationKey || "").startsWith("heartbeat:");
  const runRow = x => `<div class="row"><div class="grow"><div class="t" style="font-weight:500">${fmtTime(x.runAtMs || x.ts)}</div><div class="d">${esc(x.error || x.summary || "")}${x.durationMs ? ` · ${(x.durationMs / 1000).toFixed(1)} 秒` : ""}</div></div><div class="r">${pill(x.status === "error" ? "失败" : x.status === "skipped" ? "跳过" : "成功", x.status === "error" ? "bad" : x.status === "skipped" ? "" : "ok")}</div></div>`;
  sheet(`<h2>${esc(j.displayName || j.name || j.id)}</h2>
    <dl class="kv" style="margin-bottom:16px"><dt>周期</dt><dd class="mono">${esc(sched(j.schedule))}</dd><dt>状态</dt><dd>${j.enabled === false ? "已停用" : "已启用"}</dd>
    ${j.state?.nextRunAtMs ? `<dt>下次</dt><dd>${fmtTime(j.state.nextRunAtMs)}（${until(j.state.nextRunAtMs)}）</dd>` : ""}${j.payload?.message || j.payload?.text ? `<dt>内容</dt><dd>${esc(j.payload.message || j.payload.text)}</dd>` : ""}</dl>
    <div class="grid" style="grid-template-columns:1fr 1fr"><button class="btn primary" data-o="run">${ic("play")}立即执行</button><button class="btn" data-o="toggle">${j.enabled === false ? "启用" : "停用"}</button>
    ${hb ? "" : `<button class="btn" data-o="edit">编辑</button><button class="btn danger" data-o="del">${ic("trash")}删除</button>`}</div>
    ${hb ? `<div class="faint" style="font-size:12.5px;margin-top:10px">心跳任务由配置自动生成，不能在这里编辑或删除。</div>` : ""}
    <div class="section" style="margin:22px 0 8px">运行记录</div><div id="runs"><div class="skel" style="height:60px"></div></div>`, async (el, close) => {
    el.querySelectorAll("[data-o]").forEach(b => b.onclick = async () => {
      const o = b.dataset.o;
      if (o === "run") { b.disabled = true; const r = await act(() => api.cronRun(j.id)); if (r) toast(r.ran === false ? "没有执行：" + (r.reason || "条件不满足") : "已经开始执行啦"); b.disabled = false; }
      if (o === "toggle") { if (await act(() => api.cronUpdate(j.id, { enabled: j.enabled === false }), j.enabled === false ? "任务已启用" : "任务已停用")) { close(); route(); } }
      if (o === "edit") { close(); cronEdit(j); }
      if (o === "del") {
        if (!await confirmDialog({ title: "删除这个定时任务？", body: `「${esc(j.displayName || j.name)}」删除后不会再执行。`, ok: "删除", danger: true })) return;
        if (await act(() => api.cronRemove(j.id), "任务已删除")) { close(); route(); }
      }
    });
    const box = el.querySelector("#runs"); let off = 0, all = [];
    const more = async () => {
      try { const r = await api.cronRuns(j.id, 20, off); all = all.concat(r.entries || []); off = r.nextOffset ?? off + 20;
        box.innerHTML = all.length ? `<div class="list">${all.map(runRow).join("")}</div>${r.hasMore ? `<div style="text-align:center;margin-top:10px"><button class="btn" id="rm">再看 20 条（共 ${r.total}）</button></div>` : ""}` : `<div class="faint">还没有运行记录</div>`;
        box.querySelector("#rm")?.addEventListener("click", more);
      } catch (e) { box.innerHTML = `<div class="faint">${notReady(e) ? "运行记录接口还没开放" : esc(e.message)}</div>`; }
    };
    more();
  });
}
function cronEdit(j) {
  const s = j ? j.schedule : { kind: "cron", expr: "0 9 * * *", tz: "Asia/Shanghai" };
  const kind = s?.kind === "cron" && typeof s.expr === "string" ? "cron"
    : s?.kind === "every" && Number.isSafeInteger(s.everyMs) && s.everyMs > 0 ? "every" : null;
  const unit = kind === "every" && s.everyMs % 60000 !== 0 ? 1000 : 60000;
  const original = j ? j.payload : { kind: "agentTurn", message: "" };
  const field = original?.kind === "agentTurn" ? "message" : original?.kind === "systemEvent" ? "text" : null;
  const canEditText = field && typeof original[field] === "string" && original[field] !== "••••••（已隐藏）";
  const frequency = kind ? `
    <div class="field"><span>频率</span><div class="seg" role="group"><button type="button" data-k="cron" aria-pressed="${kind === "cron"}">按时间表</button><button type="button" data-k="every" aria-pressed="${kind === "every"}">每隔一段时间</button></div></div>
    <label class="field" data-show="cron"><span>Cron 表达式（分 时 日 月 周）</span><small class="xy-cron-tz">执行时区 · ${kind!=="cron"||s.tz==="Asia/Shanghai"?"上海（UTC+8）":esc(s.tz||"跟随网关")}</small><input class="input mono" name="expr" required value="${esc(kind === "cron" ? s.expr : "0 9 * * *")}"></label>
    <label class="field" data-show="every"><span>间隔（${unit === 1000 ? "秒" : "分钟"}）</span><input class="input" type="number" min="${unit === 1000 ? "0.001" : "1"}" step="${unit === 1000 ? "0.001" : "1"}" name="interval" required value="${kind === "every" ? s.everyMs / unit : 60}"></label>`
    : `<div class="field"><span>频率（只读）</span><div>${s?.kind === "at" ? "单次 · " + esc(s.at ?? s.atMs) : esc(s?.kind || "其他类型")}，保存时保留原执行计划。</div></div>`;
  sheet(`<h2>${j ? "编辑任务" : "新建定时任务"}</h2><form id="ce">
    <label class="field"><span>名称</span><input class="input" name="name" required value="${esc(j?.name || "")}" placeholder="比如：每日晨报"></label>
    ${frequency}
    ${canEditText ? `<label class="field"><span>${field === "text" ? "系统事件内容" : "让星野做什么"}</span><textarea class="input" name="msg" rows="3" style="height:auto;padding:10px 13px" placeholder="比如：整理今天群里的待办">${esc(original[field])}</textarea></label>`
      : `<div class="field"><span>任务内容（只读）</span><div>保存时保留原任务内容。</div></div>`}
    ${j ? "" : `<div class="faint" style="font-size:12.5px;margin:-4px 0 12px">在独立会话里运行，结果默认不会发到 QQ。</div>`}
    <div style="display:flex;gap:10px"><button type="button" class="btn" data-close style="flex:1">取消</button><button class="btn primary" style="flex:2">${j ? "保存" : "创建"}</button></div></form>`, (el, close) => {
    const form = el.querySelector("#ce"), save = form.querySelector(".primary");
    const name = form.querySelector('[name="name"]'), msg = form.querySelector('[name="msg"]');
    const expr = form.querySelector('[name="expr"]'), interval = form.querySelector('[name="interval"]');
    // Compare the rendered inputs, including the browser's textarea newline normalization.
    const initial = { name: name.value, msg: msg?.value, expr: expr?.value, interval: interval?.value };
    let k = kind;
    close.isDirty = () => k !== kind;
    close.isBusy = () => save.disabled;
    const sync = () => el.querySelectorAll("[data-show]").forEach(x => {
      x.hidden = x.dataset.show !== k;
      x.querySelector("input").disabled = x.hidden;
    });
    sync();
    el.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { k = b.dataset.k; el.querySelectorAll("[data-k]").forEach(x => x.setAttribute("aria-pressed", x === b)); sync(); });
    el.querySelector("[data-close]").onclick = () => close();
    form.onsubmit = async e => {
      e.preventDefault();
      if (save.disabled) return;
      const body = {};
      if (!name.value.trim()) return toast("名称不能为空");
      if (!j || name.value !== initial.name) body.name = name.value.trim();
      if (k === "cron" && (!j || k !== kind || expr.value !== initial.expr)) {
        if (!expr.value.trim()) return toast("请填写时间表");
        body.schedule = { ...(kind === k ? s : { kind: k, tz: "Asia/Shanghai" }), expr: expr.value.trim() };
      }
      if (k === "every" && (!j || k !== kind || interval.value !== initial.interval)) {
        const everyMs = Math.round(Number(interval.value) * unit);
        if (!Number.isSafeInteger(everyMs) || everyMs < 1) return toast("请填写有效间隔");
        body.schedule = { ...(kind === k ? s : { kind: k }), everyMs };
      }
      if (msg && (!j || msg.value !== initial.msg)) {
        if (!msg.value.trim()) return toast("任务内容不能为空");
        body.payload = { kind: original.kind, [field]: msg.value };
      }
      if (!Object.keys(body).length) return close(true);
      save.disabled = true;
      const ok = await act(() => j ? api.cronUpdate(j.id, body) : api.cronAdd({ ...body, sessionTarget: "isolated", wakeMode: "now", enabled: true, delivery: { mode: "none" } }), j ? "任务已保存" : "任务已创建 ⏰");
      if (ok) { close(true); route(); }
      else save.disabled = false;
    };
  });
}

// ---- 4 费用 / 5 凭据与探测 ----
function costSection(el,initial) {
  return section(el, "API 等价估价 · 近 30 天", () => {const data=initial;initial=null;return data||api.usageCost(30)}, d => {
    const daily = d.daily || [], t = d.totals || {}, equivalent = d.billingMode === "api-equivalent";
    const max = Math.max(...daily.map(x => +x.totalCost || 0), .0001), low = +t.totalCost || 0, high = Math.max(low, +t.totalCostUpper || 0);
    const unpriced = x => !x.pricedEntries && !x.pricedTokens && !x.totalCost && !!(x.missingCostEntries || x.missingUsageEntries || x.invalidUsageEntries);
    const unknown = unpriced(t) || (!t.pricedEntries && !t.totalCost && d.sourceErrors?.length && !t.totalTokens);
    const price = n => n > 0 && n < .005 ? n.toFixed(6) : n.toFixed(2);
    const amount = price(low) + (high - low > .000001 ? "–" + price(high) : "");
    const parts = [["输入", t.inputCost], ["输出", t.outputCost], ["缓存读取", t.cacheReadCost], ["缓存写入", t.cacheWriteCost]].filter(x => x[1] > 0);
    const issues = (d.models || []).filter(m => m.missingCostEntries || m.missingUsageEntries || m.invalidUsageEntries);
    const assumptions = new Set(d.assumptions || []), sourceErrors = d.sourceErrors || [];
    const coverage = Number.isFinite(t.tokenCoverage) ? (t.tokenCoverage * 100).toFixed(1) + "%" : "无 token 数据";
    return `<div class="grid g2"><div class="card uc"><div class="uc-head"><b>${equivalent ? "API 等价估价" : "旧版统计"}</b>${pill(num(t.totalTokens) + " tokens")}</div><div class="big tnum">${unknown ? "无法计算" : equivalent && t.totalTokens === 0 ? "—" : `<span class="uc-sym">$</span>${amount}<small>USD</small>`}</div>
      <div class="uc-sub" style="min-height:0">${equivalent ? "非实际账单，不含订阅费；全部 " + (d.agents || []).length + " 个 agent · 新加坡时间" : "旧版后端尚未统一按官方 API 价格估算，请先更新后端。"}</div>
      ${equivalent ? `<div class="uc-sub" style="min-height:0">合计已包含上线后采集到的记忆抽取。采集上线前的抽取没有 token 记录，无法补计，未计入。</div>` : ""}
      <div class="spark" aria-label="每日 API 等价估价">${daily.map(x => `<i style="height:${Math.max(3, (+x.totalCost || 0) / max * 100)}%" title="${esc(x.date)} ${unpriced(x) ? "无法计算" : "$" + price(+x.totalCost || 0)}"></i>`).join("")}</div>
      <div class="uc-sub" style="min-height:0;display:flex;justify-content:space-between"><span>${esc(daily[0]?.date || "")}</span><span>${esc(daily.at(-1)?.date || "")}</span></div></div>
      <div class="card uc"><div class="uc-head"><b>Token 估价明细${high - low > .000001 ? "（区间下界）" : ""}</b></div>${parts.map(([k,v]) => `<div class="uc-mini" style="grid-template-columns:5em 1fr auto;border:0;padding-top:0"><span>${k}</span><div class="bar thin"><i style="width:${v / (low || 1) * 100}%"></i></div><b class="tnum">$${v.toFixed(2)}</b></div>`).join("") || `<div class="faint">${unknown ? "有记录缺少价格或用量，暂时无法估价" : t.totalTokens ? "没有可展示的分项费用" : "暂无已记录用量"}</div>`}
      ${equivalent ? `<div class="uc-sub" style="min-height:0">已记录 token 计价覆盖 ${coverage}${Number.isFinite(t.officialTokenCoverage) ? "；同型号官方价覆盖 " + (t.officialTokenCoverage * 100).toFixed(1) + "%" : ""} · 当前价目 ${esc(d.priceDate || "")}；不代表全部上游消费，不含独立工具、音视频等费用。</div>` : ""}
      ${high - low > .000001 ? `<div class="uc-sub" style="min-height:0">区间按公开价格上下界计算：${assumptions.has("cache_ttl_unknown") ? "部分缓存写入 TTL 未记录（5 分钟至 1 小时）；" : ""}${assumptions.has("openai_cache_ttl_unknown") ? "部分 OpenAI 缓存写入 TTL 未记录（30 分钟至 12 小时）；" : ""}${assumptions.has("deepseek_peak_offpeak_range") ? "DeepSeek 峰谷时段价格；" : ""}没有跳过这些 token。</div>` : ""}
      ${assumptions.has("grok_build_fast_reference") ? `<div class="uc-sub" style="min-height:0">Grok Build Fast 按官方 Fast 变体公开价参考计算；不是公共 API 的同名型号。</div>` : ""}
      ${d.refresh ? `<div class="uc-sub" style="min-height:0">${d.refresh.status === "stale" ? "旧快照 · 刷新失败" : "已读取真实统计"} · ${d.updatedAt ? esc(new Date(d.updatedAt).toLocaleString("zh-CN", { timeZone: "Asia/Singapore", hour12: false })) + " SGT" : "时间未知"} · 缓存 TTL ${(d.refresh.ttlMs || 120000) / 1000} 秒</div>` : ""}
      ${t.customPriceEntries ? `<div class="uc-sub" style="min-height:0">${t.customPriceEntries} 条使用自定义单价（非官方价）。</div>` : ""}
      ${sourceErrors.length ? `<div class="uc-sub" style="min-height:0">${sourceErrors.length} 项数据源读取异常，统计不完整，请核对服务器权限和存储格式。</div>` : ""}
      ${t.missingUsageEntries || t.invalidUsageEntries || d.untimestampedEntries ? `<div class="uc-sub" style="min-height:0">${t.missingUsageEntries || 0} 条缺 token 数据，${t.invalidUsageEntries || 0} 条 token 无效，${d.untimestampedEntries || 0} 条缺时间，无法据实推算。</div>` : ""}
      ${issues.length ? `<div class="uc-sub" style="min-height:0">需要补充型号或 token 分量证据：${issues.slice(0,8).map(m => esc(m.model) + " ×" + ((m.missingCostEntries || 0) + (m.missingUsageEntries || 0) + (m.invalidUsageEntries || 0))).join("、")}。可通过服务器自定义价格文件明确补充，绝不静默套用相近型号。</div>` : ""}</div></div><a class="btn ud-go" href="#/models/cost">查看消耗详情</a>`;
  });
}
async function authSection(el, readAccounts = () => api.modelAuth(), refresh = false) {
  const credentials = {
    ok:["凭据有效","ok"],valid:["凭据有效","ok"],static:["已配置","ok"],
    expiring:["快过期","warn"],expired:["已过期","bad"],missing:["未配置",""],error:["凭据异常","bad"],
  };
  const types = {oauth:"OAuth 登录",api_key:"API Key",token:"令牌"};
  const card=(provider,profile,index,count)=>{
    const id=provider.provider;
    const key=profile?.profileRef;
    const hasRef=typeof key==="string" && /^pref_[0-9a-f]{24}$/.test(key);
    const state=profile?.status || provider.status;
    const expiry=profile?.expiry?.at??profile?.expiresAt;
    const explicit=!!profile;
    const blocked=explicit ? !hasRef || (id==="openai"&&profile.type!=="oauth") : id==="openai" || state==="missing" || (!provider.apiKey && !["ok","valid","static","expiring","refreshable"].includes(state));
    const account=explicit?(types[profile.type]||"账号")+(profile.source==="inherited"?"（继承）":""):"配置凭据";
    const suffix=count>1?" · 账号 "+(index+1):"";
    const method=id==="openai"?"ChatGPT 订阅 · "+account:id==="openai-api"?"API 渠道 · "+account:account;
    const message=blocked?(explicit?"缺少有效的账号引用，请刷新后重试。":"当前没有可检测的凭据。"):"";
    const title=provider.displayName||id||"未知服务商";
    const status=Object.hasOwn(credentials,state)?credentials[state]:["状态未知",""];
    return `<div class="row" data-auth-row>
      <div class="avatar">${esc([...title][0]?.toUpperCase())}</div>
      <div class="grow"><div class="t" style="white-space:normal;overflow-wrap:anywhere;display:flex;align-items:center;flex-wrap:wrap;gap:5px"><span>${esc(title+suffix)}</span>${pill(...status)}</div>
      <div class="d" style="display:block;overflow-wrap:anywhere">${esc(method)}${expiry&&Number.isFinite(toMs(expiry))?" · "+esc(fmtTime(expiry))+" 到期":""}</div>
      <div class="d" style="display:block;overflow-wrap:anywhere" data-pr-res role="status" aria-live="polite">${esc(message)}</div></div>
      <button type="button" class="btn" data-probe="${esc(id)}" ${hasRef?'data-profile-ref="'+esc(key)+'"':""}
        ${blocked?"disabled":""} aria-label="${esc("检测 "+title+suffix+" 连通性")}">测一测</button></div>`;
  };
  const data=await section(el,"账号凭据与连通测试",()=>readAccounts(refresh),d=>{
    const rows=(d.providers||[]).flatMap(p=>Array.isArray(p.profiles)&&p.profiles.length?p.profiles.map((pr,i)=>card(p,pr,i,p.profiles.length)):[card(p,null,0,0)]);
    return `<div class="list">${rows.join("")||'<div class="row faint">暂无服务商凭据</div>'}</div>
      <div class="faint" style="font-size:12.5px;margin-top:8px">标签显示凭据状态。“测一测”会向所选渠道发起请求，可能消耗订阅额度或产生 API 费用。</div>`;
  });
  const retry = document.createElement("button");
  retry.className = "btn sm"; retry.type = "button"; retry.textContent = "刷新账号";
  retry.dataset.refreshAccounts = "";
  retry.onclick = () => authSection(el, readAccounts, true);
  el.querySelector(".section")?.append(retry);
  if (!data) return;
  el.onclick=async e=>{
    const b=e.target.closest("[data-probe]");if(!b||b.disabled)return;
    const res=b.closest("[data-auth-row]").querySelector("[data-pr-res]");
    b.disabled=true;const start=performance.now();
    const tick=()=>{b.textContent=Math.floor((performance.now()-start)/1000)+" 秒";};
    tick();const timer=setInterval(tick,1000);
    res.textContent="正在检测所选渠道…";res.style.color="var(--fg2)";
    try{
      const r=await api.modelProbe(b.dataset.probe,b.dataset.profileRef||undefined);
      const success=r?.provider===b.dataset.probe && r.status==="ok" && !r.error && Array.isArray(r.results) && r.results.some(x=>x.status==="ok");
      if(success){
        res.style.color="var(--ok)";res.textContent="✓ 已连通"+(Number.isFinite(r.latencyMs)?" · "+r.latencyMs+" ms":"");
      } else {
        res.style.color="var(--bad)";
        res.textContent="✕ "+(r?.error==="No check targets are available for this provider."?"未找到可检测的账号，请刷新后重试。":typeof r?.error==="string"?r.error:"未取得有效的检测结果。");
      }
    }catch(err){
      res.style.color="var(--bad)";res.textContent="✕ "+(err.message||"检测失败，请重试。");
      if(err.code==="probe_stale") {
        const reload=document.createElement("button");reload.type="button";reload.className="btn sm";
        reload.textContent="刷新账号";reload.onclick=()=>authSection(el, readAccounts, true);res.append(" ",reload);
      }
    }finally{
      clearInterval(timer);b.disabled=false;b.textContent="再测一次";
    }
  };
}

// ---- 7 技能详情（只读：安装/更新/固定后台不开放） ----
async function skillSheet(name, base = {}) {
  sheet(`<div id="sk"><h2>${esc(base.emoji || "")} ${esc(name)}</h2><div class="skel" style="height:120px"></div></div>`, async el => {
    let hub = null; try { hub = await api.skillDetail(name); } catch {}
    const d = { ...base }, h = hub?.skill || {};
    const miss = d.missing ? Object.entries(d.missing).flatMap(([k, v]) => (v || []).map(x => `${{ bins: "命令", anyBins: "命令", env: "环境变量", config: "配置", os: "系统" }[k] || k}：${x}`)) : [];
    const desc = d.description && d.description !== "••" ? d.description : h.summary || h.description || "暂无介绍";
    const box = el.querySelector("#sk");
    box.innerHTML = `<h2>${esc(d.emoji || "")} ${esc(d.name || name)}</h2>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">${pill(d.disabled ? "已停用" : d.eligible === false ? "缺依赖" : "可用", d.disabled ? "" : d.eligible === false ? "warn" : "ok")}${d.source ? pill(d.bundled ? "内置" : d.source) : ""}${h.version || h.latestVersion ? pill("ClawHub v" + (h.latestVersion || h.version)) : ""}${hub?.owner?.handle ? pill("@" + hub.owner.handle) : ""}</div>
      <p class="muted" style="font-size:14.5px">${esc(desc)}</p>
      ${miss.length ? `<div class="card" style="margin-top:12px;padding:12px"><b style="font-size:13px">还缺这些</b><div class="faint mono" style="font-size:12.5px;margin-top:4px">${miss.map(esc).join("<br>")}</div></div>` : ""}
      ${(d.install || []).filter(i => i.kind !== "bundled").length ? `<div class="faint" style="font-size:12.5px;margin-top:10px">安装方式：${d.install.map(i => esc(i.label || i.id)).join("；")}</div>` : ""}
      ${d.homepage ? `<p style="margin-top:10px;font-size:13.5px"><a href="${esc(d.homepage)}" target="_blank" rel="noopener noreferrer">项目主页 ↗</a></p>` : ""}
      ${h.readme ? `<div class="md mdbox">${md(h.readme)}</div>` : ""}
      <div class="faint" style="font-size:12.5px;margin-top:14px">🔒 为了安全，技能的安装和更新只能在服务器上操作，这里只能查看。</div>`;
  });
}

// ---- 3 审批 / 8 配对 ----
VIEWS.approvals = async v => {
  const root = paint(v, top("审批与配对", "需要你点头的事情都在这里") + `<div id="ap"></div><div id="pr"></div><div id="approval-grants"></div>`);
  const load = async () => {
    let ap = null;
    await Promise.all([
      section($("#ap", root), "命令执行审批", async () => (ap = await api.approvals()), d => { const pend = (Array.isArray(d) ? d : d.pending || []).filter(x=>x&&(!x.expiresAtMs||x.expiresAtMs>Date.now()));
        return pend.length ? `<div class="grid">${pend.map(a => `<div class="card"><div class="uc-head"><b>${esc(a.agentId || "星野")} 想执行</b>${a.expiresAtMs ? pill(until(a.expiresAtMs) + "过期", "warn") : ""}</div>
        <pre class="code" style="margin:0 0 10px;padding:12px;white-space:pre-wrap">${esc(a.command)}</pre><div class="faint" style="font-size:12.5px;margin-bottom:12px">${a.cwd ? "目录 " + esc(a.cwd) + " · " : ""}${a.sessionKey ? esc(a.sessionKey) + " · " : ""}${ago(a.createdAtMs)}</div>
        <div class="grid" style="grid-template-columns:1fr 1fr 1fr"><button class="btn danger" data-ap="${esc(a.id)}" data-d="deny">拒绝</button><button class="btn primary" data-ap="${esc(a.id)}" data-d="allow-once">允许一次</button><button class="btn" data-ap="${esc(a.id)}" data-d="allow-always">一直允许</button></div></div>`).join("")}</div>` : `<p class="nav-none">没有待审批的命令</p>`; }),
      section($("#pr", root), "QQ 配对请求", () => api.pairing(), d => (d.requests || []).length ? `<div class="list">${d.requests.map(x => `<div class="row"><div class="avatar">${esc((x.senderLabel || x.senderId || "?")[0])}</div><div class="grow"><div class="t">${esc(x.senderLabel || x.senderId)}</div><div class="d">${esc(x.channel)}${x.accountId ? " · " + esc(x.accountId) : ""} · ${ago(x.createdAt)}${x.expiresAt ? " · " + until(x.expiresAt) + "过期" : ""}</div></div><div style="display:flex;gap:6px"><button class="btn" data-pr="${esc(x.requestId)}" data-ch="${esc(x.channel)}" data-acc="${esc(x.accountId || "")}" data-d="dismiss">忽略</button><button class="btn primary" data-pr="${esc(x.requestId)}" data-ch="${esc(x.channel)}" data-acc="${esc(x.accountId || "")}" data-d="approve">同意</button></div></div>`).join("")}</div>` : `<p class="nav-none">暂无配对请求</p>`),
    ]);
    const grants = (ap?.grants || []).filter(g => !g.revokedAtMs);
    $("#approval-grants", root).innerHTML = ap ? `<div class="section">已授权的命令</div>` + (grants.length ? `<div class="list">${grants.map(g => `<div class="row"><div class="grow"><div class="t mono" style="font-weight:500">${esc(g.command)}</div><div class="d">${ago(g.createdAtMs)}授权${g.cronJobName ? " · 任务 " + esc(g.cronJobName) : ""}${g.useCount ? " · 用了 " + g.useCount + " 次" : ""}${g.expiresAtMs ? " · " + until(g.expiresAtMs) + "过期" : ""}</div></div><button class="btn danger" data-gr="${esc(g.grantId)}" data-p="${esc(g.command)}">撤销</button></div>`).join("")}</div>` : `<p class="nav-none">还没有长期授权</p>`) : "";
  };
  await load();
  root.addEventListener("click", async e => {
    const a = e.target.closest("[data-ap]"), p = e.target.closest("[data-pr]"), g = e.target.closest("[data-gr]");
    if (a) { if (a.dataset.d === "allow-always" && !await confirmDialog({ title: "一直允许？", body: "以后同样的命令会直接执行，不再询问你。可以在下方「已授权的命令」里随时撤销。", ok: "一直允许" })) return;
      if (await act(() => api.approvalResolve(a.dataset.ap, a.dataset.d), a.dataset.d === "deny" ? "已拒绝" : "已允许")) load(); }
    if (p) { if (await act(() => p.dataset.d === "approve" ? api.pairingApprove(p.dataset.ch, p.dataset.acc, p.dataset.pr) : api.pairingDismiss(p.dataset.ch, p.dataset.acc, p.dataset.pr), p.dataset.d === "approve" ? "配对成功，欢迎新朋友 🐾" : "已忽略")) load(); }
    if (g) { if (!await confirmDialog({ title: "撤销授权？", body: `<span class="mono">${esc(g.dataset.p)}</span><br>以后执行这条命令会重新询问你。`, ok: "撤销", danger: true })) return; if (await act(() => api.grantRevoke(g.dataset.gr), "已撤销")) load(); }
  });
  viewInterval(v, () => document.visibilityState === "visible" && !document.querySelector(".sheet") && load(), 15000);
};

// ---- 9 工具 / Hooks ----
VIEWS.tools = async v => {
  const root = paint(v, top("工具与扩展", "只读") + `<div id="tl"></div><div id="hk"></div>`);
  const risk = { high: ["高风险", "bad"], medium: ["中风险", "warn"], low: ["低风险", ""] };
  await Promise.all([
    section($("#tl", root), "可用工具 · 主会话", () => api.tools().catch(e => { if (e.code === "UNAVAILABLE" || e.status === 502) return { __un: true }; throw e; }), d => d?.__un ? `<div class="card empty"><b>🧰</b>暂时无法读取网关的工具清单<br><span style="font-size:12.5px">MCP 工具需要具体的应用视图，暂不在这里展示</span></div>` : (Array.isArray(d?.groups) ? d.groups : []).map((g, i) => `<div class="tree list" style="margin-bottom:10px"><details ${i < 2 ? "open" : ""}><summary>${esc(g.label || g.id)} <span class="faint" style="font-weight:400">${(g.tools || []).length}</span></summary><div>${(g.tools || []).map(t => `<div class="row"><div class="grow"><div class="t">${esc(t.label || t.id)} <span class="faint mono" style="font-weight:400;font-size:12px">${esc(t.mcpServer ? "mcp:" + t.mcpServer : t.pluginId || "")}</span></div><div class="d">${esc(t.description || "")}</div></div>${t.risk && risk[t.risk] ? pill(...risk[t.risk]) : ""}</div>`).join("")}</div></details></div>`).join("") || `<div class="card empty">没有工具</div>`),
    section($("#hk", root), "Hooks", () => api.hooks(), d => (d.hooks || []).length ? `<div class="list">${d.hooks.map(h => { const on = h.enabledByConfig !== false, ok = h.requirementsSatisfied !== false && h.loadable !== false;
      return `<div class="row"><div class="avatar" style="background:var(--line);font-size:18px">${esc(h.emoji || "🪝")}</div><div class="grow"><div class="t">${esc(h.name)}</div><div class="d">${esc(h.description || "")}</div><div class="d mono" style="font-size:12px">${(h.events || []).map(esc).join(" · ")}</div></div>${pill(!on ? "已关闭" : !ok ? "缺依赖" : "启用", !on ? "" : !ok ? "warn" : "ok")}</div>`; }).join("")}</div>` : `<div class="card empty">没有配置 Hook</div>`),
  ]);
};

// ---- 10 审计 / 诊断 ----
VIEWS.audit = async v => {
  const root = paint(v, top("日志与诊断", "审计与诊断 · 只读") + logsNav("audit") + `<div id="dg"></div><div id="ln"></div><div id="op"></div><div id="au"></div>`);
  const stZh = { succeeded: ["成功", "ok"], ok: ["成功", "ok"], failed: ["失败", "bad"], error: ["失败", "bad"], denied: ["拒绝", "warn"], started: ["进行中", "ac"], cancelled: ["取消", ""] };
  let cursor = null, events = [];
  await Promise.all([
    section($("#dg", root), "运行状况", () => api.stability(), d => { const m = d.summary?.memory || {}, by = d.summary?.byType || {}; const errs = Object.entries(by).filter(([k]) => /error|fail/.test(k)).reduce((a, [, n]) => a + n, 0);
      return `<div class="grid g3"><div class="card uc"><div class="uc-head"><b>网关内存</b>${m.pressureCount ? pill(m.pressureCount + " 次内存压力", "warn") : pill("平稳", "ok")}</div><div class="big tnum">${bytes(m.latest?.rssBytes).split(" ")[0]}<small>${bytes(m.latest?.rssBytes).split(" ")[1] || ""}</small></div><div class="bar ${barCls(pct(m.latest?.rssBytes, m.maxRssBytes))}"><i style="width:${pct(m.latest?.rssBytes, m.maxRssBytes)}%"></i></div><div class="uc-sub" style="min-height:0">峰值 ${bytes(m.maxRssBytes)} · 堆 ${bytes(m.latest?.heapUsedBytes)}</div></div>
        <div class="card uc"><div class="uc-head"><b>最近事件</b>${errs ? pill(errs + " 个错误", "bad") : pill("无错误", "ok")}</div><div class="big tnum">${d.count ?? 0}<small>/ ${d.capacity ?? "—"}</small></div><div class="uc-base"></div><div class="uc-sub" style="min-height:0">模型调用 ${by["model.call.completed"] ?? 0} 成功 · ${by["model.call.error"] ?? 0} 失败</div></div>
        <div class="card uc"><div class="uc-head"><b>消息</b></div><div class="big tnum">${by["message.received"] ?? 0}<small>条收到</small></div><div class="uc-base"></div><div class="uc-sub" style="min-height:0">已处理 ${by["message.processed"] ?? 0} · 已送达 ${by["message.delivery.completed"] ?? 0}</div></div></div>`; }),
    section($("#ln", root), "任务通道", () => api.lanes(), d => `<div class="list">${(d.lanes || []).map(l => `<div class="row"><div class="grow"><div class="t mono" style="font-weight:500">${esc(l.lane)}</div><div class="bar thin ${barCls(pct(l.activeCount, l.maxConcurrent))}" style="margin-top:6px!important;max-width:240px"><i style="width:${pct(l.activeCount, l.maxConcurrent)}%"></i></div></div><div class="r tnum">${l.activeCount}/${l.maxConcurrent} 运行${l.queuedCount ? `<br>${pill(l.queuedCount + " 排队", "warn")}` : ""}${l.blockedBy ? `<br>${pill("阻塞", "bad")}` : ""}</div></div>`).join("")}</div><div class="faint" style="font-size:12.5px;margin-top:6px">${d.workerCount ?? "—"} 个 worker · ${d.workerPoolCount ?? "—"} 个池</div>`),
    section($("#op", root), "控制台操作记录", () => api.opsLog(50), d => (d.lines || []).length ? `<div class="list">${d.lines.map(x => `<div class="row"><div class="grow"><div class="t mono" style="font-weight:500">${esc(x.ep)}${x.target ? ` <span class="faint">→ ${esc(x.target)}</span>` : ""}</div><div class="d">${fmtTime(x.t)} · ${esc(x.ip || "")}${x.err ? ` · <span style="color:var(--bad)">${esc(x.err)}</span>` : ""}</div></div>${pill(x.ok ? "成功" : "失败", x.ok ? "ok" : "bad")}</div>`).join("")}</div>` : `<div class="card empty">还没有通过控制台做过修改</div>`),
  ]);
  const auBox = $("#au", root);
  const loadAudit = async () => {
    try { const d = await api.audit(50, cursor || undefined); events = events.concat(d.events || []); cursor = d.nextCursor;
      auBox.innerHTML = `<div class="section">网关审计</div>` + (events.length ? `<div class="list">${events.map(x => `<div class="row"><div class="grow"><div class="t mono" style="font-weight:500">${esc(x.action)}</div><div class="d">${esc(x.actor ? (x.actor.type === "agent" ? "🐱 " : "") + x.actor.id : "系统")} · ${fmtTime(x.occurredAt)}${x.sessionKey ? " · " + esc(x.sessionKey) : ""}</div></div>${pill(...(stZh[x.status] || [x.status || "—", ""]))}</div>`).join("")}</div>${cursor ? `<div style="text-align:center;margin-top:12px"><button class="btn" id="aumore">再看 50 条</button></div>` : ""}` : `<div class="card empty">暂无审计记录</div>`);
      auBox.querySelector("#aumore")?.addEventListener("click", loadAudit);
    } catch (e) { auBox.innerHTML = `<div class="section">网关审计</div>` + errCard(e); }
  };
  await loadAudit();
};

// ---- 11 Agent 文件 ----
const EDITABLE = new Set(["AGENTS.md", "SOUL.md", "USER.md", "MEMORY.md"]);
VIEWS.files = async (v, name) => {
  const root = paint(v, top("人设文件", "星野 的灵魂与笔记") + `<div id="fl"></div>`);
  const d = await section($("#fl", root), "文件", () => api.agentFiles("main"), d => `<div class="card" style="margin-bottom:12px;display:flex;gap:10px;align-items:center"><span>💾</span><div class="muted" style="font-size:13.5px">AGENTS / SOUL / USER / MEMORY 四个文件可以编辑，其余只读。保存前会再确认一次，后台会自动备份旧版本。改动会在下一轮对话生效。</div></div>
    <div class="list">${(d.files || []).map(f => `<a class="row" href="#/files/${encodeURIComponent(f.name)}"><div class="avatar" style="font-size:12px">${esc(f.name.replace(/\.md$/i, "").slice(0, 2))}</div><div class="grow"><div class="t mono">${esc(f.name)}</div><div class="d">${f.missing ? "还没有创建" : bytes(f.size) + (f.updatedAtMs ? " · " + ago(f.updatedAtMs) + "修改" : "")}</div></div>${f.missing ? pill("空") : EDITABLE.has(f.name) ? pill("可编辑", "ac") : pill("只读")}</a>`).join("") || `<div class="empty">没有文件</div>`}</div>`);
  if (d && name) fileEditor(name);
};
// 行级改动统计：去掉首尾相同行，中间段小的话用 LCS，大的话按段长估算
function lineDiff(a, b) {
  const A = a.split("\n"), B = b.split("\n"); let i = 0, j = 0;
  while (i < A.length && i < B.length && A[i] === B[i]) i++;
  while (j < A.length - i && j < B.length - i && A[A.length - 1 - j] === B[B.length - 1 - j]) j++;
  const x = A.slice(i, A.length - j), y = B.slice(i, B.length - j);
  if (!x.length || !y.length || x.length * y.length > 4e6) return { add: y.length, del: x.length };
  let prev = new Uint32Array(y.length + 1);
  for (const l of x) { const cur = new Uint32Array(y.length + 1); for (let k = 0; k < y.length; k++) cur[k + 1] = l === y[k] ? prev[k] + 1 : Math.max(prev[k + 1], cur[k]); prev = cur; }
  const same = prev[y.length]; return { add: y.length - same, del: x.length - same };
}
const diffTxt = d => d.add || d.del ? `+${d.add} −${d.del} 行` : "";
// 键盘弹出时跟着可视区域收缩（iOS/Android 的 visualViewport）
function trackViewport(el) {
  const vv = window.visualViewport; if (!vv) return () => {};
  const fit = () => { el.style.setProperty("--vvh", vv.height + "px"); el.style.setProperty("--vvt", vv.offsetTop + "px"); };
  fit(); vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit);
  return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); };
}
async function fileEditor(name) {
  let f; try { const r = await api.agentFile(name, "main"); f = r.file || r; } catch (e) { return toast(notReady(e) ? "文件接口还没开放" : e.message); }
  const ro = !EDITABLE.has(name);
  sheet(`<header class="fse-bar"><button class="iconbtn" data-close aria-label="关闭编辑">${ic("back")}</button>
      <div class="fse-title"><b class="mono">${esc(name)}</b><span class="fse-sub" id="dirty" aria-live="polite">${ro ? "只读" : f.updatedAtMs ? ago(f.updatedAtMs) + "修改" : ""}</span></div>
      <i class="fse-dot" hidden aria-hidden="true"></i>${ro ? "" : `<button class="btn primary fse-save" data-save disabled>保存</button>`}</header>
    <div class="fse-tools"><div class="seg"><button data-m="edit" aria-pressed="true">编辑</button><button data-m="view" aria-pressed="false">预览</button></div><span class="fse-meta mono" id="fsemeta"></span></div>
    <textarea class="mono editor fse-ta" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${esc(name)} 内容" placeholder="${ro ? "" : "文件是空的，从这里开始写…"}" ${ro ? "readonly" : ""}>${esc(f.content || "")}</textarea><div class="md fse-pv" hidden></div>`, (el, cl) => {
    el.classList.add("fse"); el.setAttribute("aria-label", "编辑 " + name);
    const host = el.parentElement; host.classList.add("fse-host");
    const untrack = trackViewport(el); const prevClose = host._onclose; host._onclose = () => { untrack(); prevClose?.(); };
    const ta = el.querySelector("textarea"), pv = el.querySelector(".fse-pv"), sv = el.querySelector("[data-save]") || { disabled: true }, dirty = el.querySelector("#dirty"), dot = el.querySelector(".fse-dot"), meta = el.querySelector("#fsemeta");
    let saving = false, savedNote = dirty.textContent;
    let t;
    const syncStats = () => { clearTimeout(t); const ch = ta.value !== (f.content || ""), d = ch ? diffTxt(lineDiff(f.content || "", ta.value)) : ""; dirty.textContent = ch ? "未保存" + (d ? " · " + d : "") : savedNote; meta.textContent = `${ta.value ? ta.value.split("\n").length : 0} 行`; };
    const syncDirty = () => { const ch = ta.value !== (f.content || ""); sv.disabled = saving || !ch; dot.hidden = !ch; syncStats(); };
    ta.oninput = () => { const ch = ta.value !== (f.content || ""); sv.disabled = saving || !ch; dot.hidden = !ch; clearTimeout(t); t = setTimeout(syncStats, 120); };
    syncDirty();
    el.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { const view = b.dataset.m === "view"; el.querySelectorAll("[data-m]").forEach(x => x.setAttribute("aria-pressed", x === b)); ta.hidden = view; pv.hidden = !view; if (view) pv.innerHTML = ta.value.trim() ? md(ta.value) : `<div class="faint">还没有内容</div>`; });
    el.querySelector("[data-close]").onclick = async () => { if (await cl()) location.hash = "#/files"; };
    sv.onclick = async () => {
      if (saving) return;
      const submitted = ta.value, d = lineDiff(f.content || "", submitted);
      saving = true; syncDirty();
      try {
        if (!await confirmDialog({ title: `保存 ${name}？`, body: `这会改变星野 的行为（${diffTxt(d) || "无行变化"}）。<br>旧版本会自动备份，需要时可以找回。`, ok: "保存" })) return;
        sv.textContent = "保存中…";
        const r = await api.agentFileSet(name, submitted, "main"); f = { ...f, ...(r.file || {}), content: submitted }; cl.markSaved(new Map([[ta, submitted]])); savedNote = r.backup ? "备份：" + r.backup.split("/").pop() : "刚刚保存";
        toast(ta.value !== submitted ? "已保存提交内容，后续修改还没保存" : r.backup ? "已保存，旧版本已备份 ✓" : "已保存 ✓");
      } catch (e) {
        if (e.status === 409 || /hash|conflict|changed|modified|stale|冲突|已被修改/i.test(e.message)) {
          if (await confirmDialog({ title: "文件刚被别处改过了", body: "为了不覆盖别人的修改，这次没有保存。<br>重新加载后会看到最新内容——你的改动会丢失，建议先复制一份。", ok: "重新加载" })) { cl(true); fileEditor(name); }
        } else toast(notReady(e) ? "保存接口还没开放" : e.message); }
      finally { saving = false; sv.textContent = "保存"; syncDirty(); }
    };
  });
}

// ---- 6 全局搜索 ----
const LAB_BEHAVIORS = Object.freeze({
  recall: ["突然想起来", "熟人记忆", "回忆 共同话题"],
  preference: ["记住口味", "熟人记忆", "口味偏好"],
  story: ["等你报喜", "熟人记忆", "比赛 面试 后续"],
  reunion: ["久别重逢", "熟人记忆", "久别 重逢"],
  interrupt: ["接住改口", "聊天节奏", "改口 补充消息 连续更正"],
  selective: ["少插话", "聊天节奏", "群聊少说话 群里不插嘴"],
  style: ["少点客服腔", "聊天节奏", "客服腔 口吻"],
  closing: ["自然收尾", "聊天节奏", "收尾判断窗口"],
  nickname: ["专属称呼", "相处分寸", "昵称 专用称呼"],
  relationship: ["因人而异", "相处分寸", "熟悉程度 关系"],
  listen: ["先听我说", "相处分寸", "只想吐槽"],
  boundary: ["玩笑刹车", "相处分寸", "别损我 分寸"],
  rps: ["猜拳记分", "趣味互动", "猜拳 石头剪刀布"],
  audience: ["围观接梗", "趣味互动", "围观群聊 群聊接梗"],
  nook: ["小窝联动", "趣味互动", "小窝日程"],
  emotion: ["情绪余波", "趣味互动", "情绪延续"],
});
function taskIndex(){
  const items=new Map();
  const add=(key,title,icon,detail="",words="")=>{
    if(hidden(key.split(/[#/]/)[0]))return;
    const href="#/"+key,prev=items.get(href);
    items.set(href,{kind:"页面",t:title,d:detail||prev?.d||"",href,icon,q:[prev?.q,prev?.t,words].filter(Boolean).join(" ")});
  };
  for(const [k,title,icon] of ROUTES)add(k,title,icon);
  for(const T of Object.values(TOPIC))for(const s of visibleSections(T)){
    const key=specialTargets[T.k+"#"+s.id] || T.k+"#"+s.id;
    add(key,s.title,T.i,T.t+(s.sum?" · "+s.sum:""));
  }
  for(const row of [
   ["hoshino","星野日常","paw","电话、自拍、相册与小窝","星野的日常 陪伴"],
   ["sessions","会话","chat","选中会话，可调整模型和思考档位","聊天 切换模型 思考强度 关闭思考 推理 GPT Luna 模型切换"],
   ["models","模型与用量","model","额度、趋势、模型与账号","用量总览"],
   ["models#quota","订阅与额度","model","模型与用量 · 查看剩余额度","用量 余额 订阅配额"],
   ["models#trend","用量趋势","pulse","模型与用量 · 用量和费用估算","费用 账单 token"],
   ["models/cost","消耗详情","model","模型与用量 · 按时间、来源与模型查看","成本 费用 token 花费 估价"],
   ["models#catalog","模型列表","model","模型与用量 · 查看可用模型和上游型号","测试模型 上游 可用模型"],
   ["models#manage","模型管理","tune","模型与用量 · 默认模型、登录账号和备用顺序","切换默认模型 备用模型 回退渠道 全局模型 添加账号 订阅登录 模型登录 更换密钥 API 密钥 授权"],
   ["models#accounts","账号与凭据","lock","模型与用量 · 登录状态和连通测试","凭据管理 凭证 oauth 账号测试 渠道测试 凭据与测试"],
   ["reply-performance","回复性能","pulse","会话 · 群聊速度、慢回复与阶段分布","慢消息 平均 P50 P95 瓶颈 排队 速度"],
   ["settings-health","设置生效检查","gear","性格与对话 · 查看设置是否已读取、触发或送达","保存 网关 已读取 配置生效 验证 开关"],
   ["changes","改动记录","clock","设置范围、版本和改动前后的差异","撤销 修改记录 还原 变更 旧版本 生效进度"],
   ["social","相处手帐","heart","性格与对话 · 按群、成员管理聊天习惯","关系成长 熟悉度 个人偏好 学习 情绪延续 相处手账"],
   ["nook/promises","约定簿","book","星野日常 · 记录约定与到期提醒","承诺 约定 提醒 改期 到期 待办"],
   ["nook/garden","窗边花园","paw","星野的小窝 · 养植物和装饰房间","浇水 小窝养成 家具 房间装扮"],
   ["sessions","会话","chat","打开群聊，点收到的消息菜单查看回复判断","为什么没回复 沉默 回复判断 没反应"],
   ["persona#conversation-lab","拟人化实验室","sparkle","性格与对话 · 聊天实验室的行为、关系和最近触发","聊天实验室 行为概率 QQ 聊天实验 拟人化试聊"],
   ["persona#conversation-lab/groups","实验室选群","group","性格与对话 › 拟人化实验室 · QQ 群聊","群聊生效 群聊范围 开启群聊 选群"],
   ["persona#humanlike/c2c","私聊陪伴","user","性格与对话 › 拟人化 · 私聊总开关与子项","主人私聊"],
   ["persona#humanlike/c2cMerge","连发合并","chat","拟人化 › 私聊陪伴 · 一起回复连续发来的消息","私聊合并 连发消息"],
   ["persona#humanlike/c2cClosing","私聊收尾","chat","拟人化 › 私聊陪伴 · 聊天结束时的回应","结束对话 不再追问"],
   ["persona#humanlike/c2cTyping","打字节奏","chat","拟人化 › 私聊陪伴 · 调整回复节奏","正在输入 打字速度"],
   ["persona#humanlike/c2cContinuity","接续群聊","group","拟人化 › 私聊陪伴 · 从群聊延续话题","群转私聊 群聊上下文"],
   ["persona#humanlike/c2cFollowup","私聊追问","clock","拟人化 › 私聊陪伴 · 私聊追问开关","私聊追问近况"],
   ["persona#humanlike/private","常驻规则","people","性格与对话 › 拟人化 · 主会话与私聊","常驻拟人 主人私聊 生效范围"],
   ["persona#humanlike/c2cProactive","私聊主动搭话","chat","性格与对话 › 拟人化 › 私聊陪伴","私聊主动找我 主动私聊 主动消息"],
   ["persona#humanlike/groups","拟人化按群设置","group","性格与对话 › 拟人化 · 各群范围和覆盖","分群设置 按群开关 关闭某个群"],
   ["persona#humanlike/optout","拟人化退出名单","ban","性格与对话 › 拟人化 · 针对某个人关闭效果","退出 屏蔽 例外 名单"],
   ["persona#fun/optout","小脾气退出名单","ban","性格与对话 › 小脾气 · 按人关闭效果","群梗退出 词典退出 吃醋退出"],
   ["persona#humanlike/followup","追问近况","clock","性格与对话 › 拟人化 · 次数和等待时间","追问次数 追问上限"],
   ["persona#proactive","群聊主动搭话","chat","性格与对话 · 群里冷场、心跳和间隔","主动行为 主动发言 冷场"],
   ["persona#tech","技术模式","bolt","性格与对话 · 回复策略和关键词","技术回复 遇到代码 暂停玩梗"],
   ["voice#tts/voice","切换音色","voice","语音与音色 › 语音合成 · QQ 和电话的共用音色","换声音 默认音色 reference_id fish 语音模型"],
   ["voice#rules","QQ 发语音规则","voice","语音与音色 · 发送概率、每日上限、按群调整","语音频率 静音免打扰 语音开关"],
   ["groups#overview","各群一览","group","群聊 · 按群查看语音、表情、拟人化和群报","群设置 分群 单群设置 这群 群场景 群聊场景预设 熟人群 仅点名 夜间安静 临时安静"],
   ["groups#digest","群报与投递","digest","群聊 · 定时生成、自动投递和发送记录","群日报 自动发群 群报时间 投递开关"],
   ["links","渠道与线路","channel","QQ 连接和双向延迟","探测端 本机 可达性 探测 网络"],
   ["links#history","24 小时历史","pulse","渠道与线路 · 双向历史采样","连通性 延迟历史"],
   ["links#channels","渠道连接","channel","渠道与线路 · QQ 及其他渠道","qq连接 接入"],
   ["logs","运行日志","logs","日志与诊断 · 筛选或搜索日志","错误日志 网关日志"],
   ["logs/audit","审计与诊断","pulse","日志与诊断 · 操作记录与诊断结果","审计记录 操作历史 修改历史"],
   ["system#config","完整配置（只读）","file","网关配置 · 按字段查看","只读配置 配置树 openclaw.json"],
   ["companion","星野电话","mic","普通通话或低延迟通话","打电话 语音通话 实时通话 通话模式"],
   ["companion/selfie","角色自拍","image","星野日常 · 选择场景、穿搭和构图","拍照 自拍"],
   ["companion/album","私人相册","heart","星野日常 · 翻看与收藏自拍","照片 收藏"],
   ["nook/letters","每周来信","book","星野的小窝 · 选日记、收藏照和新观点成信","信箱 周报 来信 照片"],
   ["sky","记忆星空","sparkle","记忆 · 按话题、人物和来源翻阅","星图"],
   ["sky/opinions","独立观点","heart","性格与对话 · 查看观点和偏好变化","喜好 想法"]
  ])add(...row);
  for(const [key,[title,category,words]] of Object.entries(LAB_BEHAVIORS)){
    add("persona#conversation-lab/"+key,title,"sparkle","拟人化实验室 › "+category+" · 行为设置","触发概率 冷却时间 "+words);
  }
  for(const [id,label,desc] of HL_SEC){
    if(["proactive","techMode","followup"].includes(id))continue;
    add("persona#humanlike/"+id,label,"people","性格与对话 › 拟人化 · "+desc.slice(0,32));
  }
  for(const {key,title,blurb} of HLX)add("persona#humanlike/"+key,title,"people","性格与对话 › 拟人化 › 日常状态 · "+blurb);
  const result=[...items.values()];
  const action=(tool,t,d,q,icon,href)=>result.unshift({kind:"页面",tool,t,d,q,icon,href});
  if(CAN_COMPANION)action("today-tasks","今日待办","概览 · 约定提醒、内存告警和等待读取的设置","今天要处理的事 代办","clock","#/overview");
  action("why-route","为什么没回复？","会话 · 收到的群消息旁点「…」","不回 沉默 处理记录 处理情况 回执","search","#/sessions");
  action("try-cases","试聊样例夹","内置场景与自存例句 · 离线试规则","试一下 试一句 试聊 样本 模拟 例子 预演","book","#/persona");
  action("try-pair","双版本试聊","对比已保存和草稿，点生成才用订阅","订阅试聊 对比回复 回答比较","chat","#/persona");
  if(CAN_COMPANION&&document.querySelector("#view .sx-chat-scene"))
    action("quick-scene","本群设置","只调整这个群","本群 临时安静 这个群","group",location.hash);
  const tune=document.querySelector('#view .chathead [data-x="tune"]');
  if(tune && !tune.disabled)result.unshift({kind:"页面",t:"模型和思考",d:"调整当前会话，保留正在输入的草稿",q:"切换模型 模型切换 思考档位 思考强度 关闭思考 推理强度",href:location.hash,icon:"tune",openTune:tune});
  return result;
}
function localMatches(index,query) {
  if(!query)return index.filter(x=>x.kind==="页面").slice(0,40);
  const terms=query.split(/\s+/).filter(Boolean);
  const rank=x=>{
    const title=x.t.toLowerCase(),keys=(x.q||"").toLowerCase(),d=(x.d||"").toLowerCase();
    if(!terms.every(t=>title.includes(t)||keys.includes(t)||d.includes(t)))return -1;
    const direct=title===query?120:title.startsWith(query)?100:title.includes(query)?90:keys.includes(query)?75:50;
    return direct+(x.kind==="页面"?10:0);
  };
  return index.map(x=>({x,rank:rank(x)})).filter(x=>x.rank>=0).sort((a,b)=>b.rank-a.rank).map(v=>v.x);
}

async function buildIndex(signal) {
  const [sk,cfg]=await Promise.all([api.skills(signal),api.config(signal)]);
  const out=[];
  for (const x of asArr(sk?.skills ?? sk)) out.push({ kind: "技能", t: (x.emoji ? x.emoji + " " : "") + (x.name || x.id), d: x.description === "••" ? "" : x.description || "", skill: x.name || x.id, icon: "plug" });
  const walk=(o,p=[])=>{
    if(!o||typeof o!=="object"||p.length>=6)return;
    for(const [k,v] of Object.entries(o)){
      if(out.length>=1500)return;
      const path=[...p,k];
      out.push({kind:"配置",t:path.join("."),d:"网关配置 › 完整配置（只读）",href:"#/system#config",cfg:path,icon:"gear"});
      walk(v,path);
    }
  };
  walk(cfg?.config);
  return out;
}

// ================= v2.6 =================
const sgToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" }).format(new Date());
const ST_DG = { running: ["生成中", "ac", 1], ok: ["已完成", "ok"], partial: ["文字好了，图没成", "warn"], empty: ["当天没什么聊天", ""], error: ["没生成出来", "bad"] };
const dgPill = st => pill(...(ST_DG[st] || [st || "未知", ""]));
const usageTxt = u => { if (!u) return "没有记录"; if (typeof u !== "object") return String(u); const f = x => x == null ? "无记录" : typeof x === "object" ? Object.entries(x).map(([k, v]) => `${k} ${typeof v === "number" ? num(v) : v}`).join(" · ") : String(x); return "text" in u || "image" in u ? `文字：${f(u.text)}；配图：${f(u.image)}` : f(u); };
VIEWS.digest = async (v, id) => {
  if (id) return digestDetail(v, id);
const root = paint(v, top("群报", "分别管理定时生成和 QQ 自动投递") + `<div id="dgs"></div><div id="dgl"></div><div id="dgx"></div>`);
  const panel = $("#dgs",root);
  let S = null, saving = false, stale = false;
  const label = x => aliasFor(x.sessionKey) || x.name || x.sessionKey;
  const target = x => x?.canDeliver === true && /^agent:[^:]+:qqbot:group:[a-f0-9]{32}$/i.test(x.sessionKey);
  const groupKey = x => /^agent:[^:]+:qqbot:group:[a-f0-9]{32}$/i.test(x.sessionKey) ? "group:"+x.sessionKey.split(":").at(-1).toLowerCase() : "";
  const getRow = (d,key) => d.sessions.find(x=>x.sessionKey===key);
  const readable = d => typeof d?.deliver?.enabled==="boolean" && typeof d.deliver.dry==="boolean";
  const timeOK = v => typeof v === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
  const read = async () => {
    const d=await api.digestSettings();
    if(typeof d?.enabled!=="boolean" || !timeOK(d.time) || !Array.isArray(d.sessions) ||
      d.sessions.some(x=>!x || typeof x.sessionKey!=="string" || typeof x.enabled!=="boolean"))throw Error("群报设置不完整");
    return d;
  };
  const auto = (d,x) => d.enabled && x.enabled && target(x) && readable(d) && d.deliver.enabled && x.deliver===true;
  const status = (d,x) => !readable(d) || typeof x.deliver!=="boolean" ? "投递状态未知" :
    !x.deliver ? "本群投递已关" : !d.deliver.enabled ? "投递总开关已关" :
    !d.enabled || !x.enabled ? "暂不投递" : d.deliver.dry ? "仅模拟投递" : "定时生成后自动发群";
  const last = x => {
    const r=x.lastDelivery;
    if(!r)return "暂无投递记录";
    const kind = {delivered:"已投递",failed:"投递失败",skipped:"已跳过",retry:"等待重试",pending:"等待投递","dry-run":"仅模拟，未发送"};
    const part = {sent:"已发",none:"无",pending:r.status==="skipped"?"未发":r.status==="failed"?"失败":"待发",failed:"失败",skipped:"跳过"};
    const state=r.status==="skipped" && r.reason==="target-mismatch"?"群目标不一致，已跳过":
      r.status==="dry-run" && (r.image==="sent"||r.text==="sent")?"已发送部分，模拟模式已阻止重试":
      Object.hasOwn(kind,r.status)?kind[r.status]:"状态未知";
    const bits=["最近投递", r.day, state];
    if(r.status!=="dry-run"){
      if(r.text)bits.push("文字"+(Object.hasOwn(part,r.text)?part[r.text]:"未知"));
      if(r.image)bits.push("配图"+(Object.hasOwn(part,r.image)?part[r.image]:"未知"));
      if(Number.isInteger(r.attempts) && r.attempts>0)bits.push("尝试 "+r.attempts+" 次");
    }
    return bits.filter(Boolean).join(" · ");
  };
  function drawSettings(message=""){
    if(!root.isConnected)return;
    const d=S, selected = typeof v3TargetGroup === "function" ? v3TargetGroup() : "";
    const counts = new Map();
    for (const row of d?.sessions || []) { const k=groupKey(row); if(k)counts.set(k,(counts.get(k)||0)+1); }
    const missingTarget = /^group:[a-f0-9]{32}$/.test(selected) && counts.get(selected)!==1
      ? `<div class="dg-feedback" data-setting-group="${selected}" role="status" tabindex="-1">${esc(funGroupName(selected,[]))} · ${counts.has(selected)?"这个群对应多个会话，请核对会话后再操作。":"没有读到这个群的群报设置，请刷新状态后重试。"}</div>` : "";
    const topRow=`<div class="dg-toolbar"><b>定时与投递</b><button class="btn sm" type="button" data-dg-refresh>刷新状态</button></div>`;
    const note=message?`<div class="dg-feedback" role="status">${esc(message)}</div>`:"";
    if(!d){panel.innerHTML=topRow+note+missingTarget;return;}
    const ss=d.sessions.slice().sort((a,b)=>Number(target(b))-Number(target(a)));
    const known=readable(d), active=ss.filter(x=>auto(d,x));
    const unknown=ss.some(x=>x.kind==="group" && (typeof x.canDeliver!=="boolean" || (target(x)&&typeof x.deliver!=="boolean")));
    const toggle=(kind,on,name,key="",locked=false)=>`<span class="switch"><input type="checkbox" data-dg="${kind}" ${key?`data-key="${esc(key)}"`:""} ${on?"checked":""} ${locked||stale?"disabled":""} aria-label="${esc(name)}"><i></i></span>`;
    const readableHint= !known ? "未读到投递设置，暂时无法判断是否会发群。请刷新状态。" :
      d.deliver.dry ? "当前仅模拟，不发送 QQ 消息。关闭模拟后会按保存的开关执行。" :
      !d.deliver.enabled ? "已关闭自动投递。定时生成的群报仍可在这里查看。" :
      unknown ? "部分群的投递状态未知，请刷新后核对。" :
      active.length ? `当前 ${active.length} 个群会在定时生成后自动投递。` : "目前没有符合自动投递条件的群。";
    panel.innerHTML=topRow+note+`<div class="card dg-set" ${stale?'aria-label="上次读取的设置，待核实"':""}>
      <label class="switchrow"><div class="grow"><b>定时生成群报</b><div class="faint fs">启用的会话会在指定时间生成，可能消耗模型额度。</div></div>${toggle("global",d.enabled,"每日群报总开关")}</label>
      <label class="switchrow"><div class="grow"><b>生成时间</b><div class="faint fs">${esc(d.timeZone==="Asia/Singapore"?"新加坡时间":d.timeZone||"网关时区")} · 改时间后，从下一个定时时间开始。</div></div><input type="time" class="input dg-time" value="${esc(d.time)}" aria-label="生成时间" ${stale?"disabled":""}></label>
      ${d.imageModel?`<div class="faint fs dg-model">配图模型 <span class="mono">${esc(d.imageModel)}</span></div>`:""}
      <label class="switchrow dg-ship"><div class="grow"><b>自动投递到 QQ 群</b><div class="faint fs">${esc(readableHint)}</div></div>${known?toggle("delivery",d.deliver.enabled,"QQ 自动投递总开关"):'<span class="dg-unknown">未知</span>'}</label>
    </div>
    <div class="section">会话设置</div>
    <p class="faint fs dg-caption">生成和投递分别保存。只有两项的总开关和单群开关都打开，群报才会自动发送。重新开启后从下一个定时时间生效，不补发旧群报。</p>
    ${missingTarget}<div class="dg-targets">${ss.map(x=>{
      const qq=target(x),name=label(x),group=groupKey(x);
      return `<article class="dg-target"${group && counts.get(group)===1?` data-setting-group="${group}" tabindex="-1"`:""}>
        <div class="dg-title"><b>${esc(name)}</b><small>${x.kind==="group"?"群聊":"其他会话"}${qq?` · ${esc(shortId(x.sessionKey.split(":").at(-1)))}`:""}</small></div>
        <div class="dg-toggles">
          <label>定时生成 ${toggle("sess",x.enabled,"为这个会话生成群报",x.sessionKey,!d.enabled && !x.enabled)}</label>
          ${qq?`<label>QQ 投递 ${known && typeof x.deliver==="boolean"?toggle("ship",x.deliver,"自动投递到 "+name,x.sessionKey):'<span class="dg-unknown">未知</span>'}</label>`:""}
        </div>
        <div class="dg-scope-note">${x.enabled?(d.enabled?"已开启生成":"生成总开关已关"):"未开启生成"} · ${qq?esc(status(d,x)):x.kind==="group"&&typeof x.canDeliver!=="boolean"?"投递状态未知":"不支持投递"}</div>
        <div class="dg-last">${x.lastRunDay?"上次生成 "+esc(x.lastRunDay):"未记录生成日期"}</div>
        ${qq?`<div class="dg-last ${x.lastDelivery?.status==="failed"?"dg-failed":""}">${esc(last(x))}</div>`:""}
      </article>`;
    }).join("")||'<div class="card empty">还没有可以选择的会话</div>'}</div>`;
  }
  const signature = d => JSON.stringify([d.enabled,d.time,d.deliver?.enabled,d.deliver?.dry,
    d.sessions.filter(x=>x.enabled||x.canDeliver).map(x=>[x.sessionKey,x.enabled,x.canDeliver,x.deliver,label(x)]).sort((a,b)=>a[0].localeCompare(b[0]))]);
  const setting = (d,kind,key) => kind==="global"?d.enabled:kind==="delivery"?d.deliver?.enabled:kind==="time"?d.time:
    kind==="ship"?getRow(d,key)?.deliver:getRow(d,key)?.enabled;
  async function ask(d,kind,key,value) {
    const delivery=kind==="delivery"||kind==="ship";
    const candidates=d.sessions.filter(x=>!key||key===x.sessionKey);
    const scheduled=candidates.filter(x=>target(x)&&(kind==="global"||d.enabled)&&(kind==="sess"||x.enabled));
    const targets=scheduled.filter(x=>(kind==="delivery"||d.deliver?.enabled===true)&&(kind==="ship"||x.deliver===true));
    if(value===false)return true;
    if((!readable(d) && (delivery||candidates.some(x=>x.kind==="group"))) ||
      candidates.some(x=>x.kind==="group" && (typeof x.canDeliver!=="boolean" || (target(x)&&typeof x.deliver!=="boolean")))) {
      toast("没有读到投递设置，请刷新后核对。");return false;
    }
    if(!scheduled.length && kind==="time")return true;
    const row=key?getRow(d,key):null;
    const names=items=>items.map(x=>`<li>${esc(label(x))} <small>${esc(shortId(x.sessionKey.split(":").at(-1)))}</small></li>`).join("");
    const action=kind==="time"?`改为每天 ${value} 生成`:delivery?"开启 QQ 自动投递":"开启定时生成";
    const who=targets.length?`<div class="dg-confirm-list">${d.deliver.dry?"会模拟投递到":"新定时群报会自动发往"}以下 ${targets.length} 个群<ul>${names(targets)}</ul></div>`:
      "按现在的其他开关，暂无自动投递目标。";
    const dry=d.deliver?.dry?"当前为模拟模式，不会发送。退出模拟模式后将按保存的设置投递。":"";
    const summary=`${row?`会话 <b>${esc(label(row))}</b><br>`:""}${delivery?"仅影响今后的定时群报，不补发旧群报。":"从下一个定时时间起生成，可能消耗模型额度。不会补跑已错过的任务。"}${dry}${who}`;
    if(!await confirmDialog({title:action+"？",body:summary,ok:"继续核对"}))return false;
    if(!root.isConnected)return false;
    return confirmDialog({title:"确认保存这次变更？",body:`${esc(action)}。${row?`目标为 <b>${esc(label(row))}</b>。`:""}${dry}${who}`,ok:"确认保存",danger:targets.length>0 && !d.deliver?.dry});
  }
  function showCurrent(text=""){
    if(!root.isConnected)return;
    drawSettings(text);drawRun();
    const overview=root.closest(".v3page")?.querySelector('[data-sec="overview"] .v3body:not(:empty)');
    if(overview)void v4Overview(overview);
  }
  function busy(on){
    saving=on;panel.toggleAttribute("inert",on);panel.setAttribute("aria-busy",String(on));
    $("#dgx",root).toggleAttribute("inert",on);
  }
  async function refresh(){
    if(saving)return;
    busy(true);
    try{S=await read();stale=false;showCurrent();}
    catch{stale=true;showCurrent(S?"无法刷新。以下是上次读取的设置，请稍后重试。":"暂时无法读取群报设置，请重试。");}
    finally{busy(false);}
  }
  root.addEventListener("click",e=>{if(e.target.closest("[data-dg-refresh]"))void refresh();});
  root.addEventListener("change",async e=>{
    const t=e.target,kind=t.classList.contains("dg-time")?"time":t.dataset.dg;
    if(!kind||!S||saving||stale||!panel.contains(t))return;
    const key=t.dataset.key||"",old=setting(S,kind,key),value=kind==="time"?t.value:t.checked;
    if(kind==="time")t.value=old;else t.checked=old;
    if(value===old)return;
    if(kind==="time"&&!timeOK(value))return toast("请输入有效的时间，例如 22:00");
    const body=kind==="time"?{time:value}:kind==="global"?{globalEnabled:value}:kind==="sess"?{sessionKey:key,enabled:value}:
      kind==="delivery"?{deliverEnabled:value}:{sessionKey:key,deliverEnabled:value};
    busy(true);
    try{
      if(!await ask(S,kind,key,value)||!root.isConnected)return;
      const fresh=await read();
      if(!root.isConnected)return;
      if(signature(S)!==signature(fresh)||setting(fresh,kind,key)!==old){
        S=fresh;showCurrent("设置已在别处更改。本次没有保存，请按最新状态重新核对。");return;
      }
      let accepted=false;
      try{const response=await api.digestSet(fresh.revision?{...body,revision:fresh.revision}:body);accepted=response?.ok===true;}
      catch(error){if(error.status===401)return;}
      if(!root.isConnected)return;
      try{
        S=await read();stale=false;
        const match=setting(S,kind,key)===value;
        const message=match?(accepted?"设置已保存并核对。":"保存回执异常，重新读取的设置与本次修改一致。"):"未确认保存成功，已显示服务端当前设置。";
        showCurrent(message);if(root.isConnected)toast(message);
      }catch{stale=true;showCurrent("保存结果未确认。以下是上次读取的设置，请刷新状态后再操作。");}
    }catch{stale=true;showCurrent("无法核对最新设置，本次没有提交。请刷新状态后再操作。");}
    finally{busy(false);}
  });
  const drawRun = () => { const on = (S?.sessions || []).filter(x => x.enabled); $("#dgx", root).innerHTML = !stale && S?.enabled && on.length ? `<details class="quiet"><summary>验收工具</summary><div class="faint" style="font-size:12.5px;margin:6px 0">手动生成会消耗额度，结果只在控制台查看。今天已有手动群报时，定时任务不会再生成或自动投递。</div><div style="display:flex;gap:8px;flex-wrap:wrap"><select class="select" id="rnk" style="flex:1;min-width:0">${on.map(x => `<option value="${esc(x.sessionKey)}">${esc(aliasFor(x.sessionKey) || x.name || x.sessionKey)}</option>`).join("")}</select><button class="btn" data-x="runnow">立即生成</button></div></details>` : ""; };
  root.addEventListener("click", async e => {
    if (saving || stale || !e.target.closest("[data-x=runnow]")) return; const k = $("#rnk", root).value, nm = $("#rnk", root).selectedOptions[0]?.textContent;
    if (!await confirmDialog({ title: `现在就生成「${esc(nm)}」今天的群报？`, body: "本次只手动生成，不会自动发群。生成成功或当天没有消息时，今天的定时任务不再重复生成或投递。", ok: "继续" })) return;
    if (!await confirmDialog({ title: "这会消耗额度", body: `立即生成要调用一次文字模型和一次配图模型，<b>会实打实消耗额度</b>。${(LIST || []).some(x => x.sessionKey === k && x.day === sgToday()) ? `<br><br>⚠️ 今天（${sgToday()}）这个会话<b>已经有一份群报了</b>，重新生成会<b>覆盖</b>它，并且<b>再扣一次额度</b>。` : ""}确定要现在生成吗？`, ok: "消耗额度并生成", danger: true })) return;
    if (await act(() => api.digestRunNow(k), "已开始生成，稍等一会儿就会出现在列表里")) { drawList(); setTimeout(() => (current === "groups" || current === "digest") && !id && drawList(), 15000); }
  });
  let LIST = []; const drawList = () => section($("#dgl", root), "最近的群报", () => api.digests(null, 30).then(r => (LIST = r.digests || [], r)), d => (d.digests || []).length ? `<div class="dg-list">${d.digests.map(x => `<a class="card dg-item" href="#/digest/${encodeURIComponent(x.id)}">${x.image ? `<img class="dg-thumb" src="${esc(api.digestImage(x.id))}" alt="" loading="lazy">` : `<div class="dg-thumb ph">📰</div>`}<div class="grow"><div class="dg-h"><b>${esc(aliasFor(x.sessionKey) || x.name || x.sessionKey)}</b>${dgPill(x.status)}</div><div class="faint" style="font-size:12.5px">${esc(x.day || "")}${x.messageCount != null ? ` · ${x.messageCount} 条消息` : ""}${x.durationMs ? " · 用时 " + tdur(x.durationMs) : ""}</div>${x.preview ? `<div class="dg-prev">${esc(x.preview)}</div>` : ""}</div></a>`).join("")}</div>${d.total > d.digests.length ? `<div class="faint" style="font-size:12.5px;margin-top:6px">共 ${d.total} 份，显示最近 ${d.digests.length} 份</div>` : ""}` : `<div class="card empty"><b>📰</b>还没有群报<br><span style="font-size:12.5px">打开总开关和想要的会话，到点就会自动生成</span></div>`);
  await refresh(); drawList();
};
async function digestDetail(v, id) {
  const d = await api.digest(id);
  const root = paint(v, top("群报", `${aliasFor(d.sessionKey) || d.name || ""} · ${d.day || ""}`, `<a class="iconbtn" href="#/digest" aria-label="返回">${ic("back")}</a>`) + `
    <div class="card dg-detail">
      <div class="dg-h">${dgPill(d.status)}<span class="faint" style="font-size:12.5px">${d.messageCount != null ? d.messageCount + " 条消息 · " : ""}${d.finishedAt ? "生成于 " + fmtTime(d.finishedAt) : d.startedAt ? "开始于 " + fmtTime(d.startedAt) : ""}</span></div>
      ${d.image ? `<button type="button" class="dg-img" data-full="${esc(api.digestImage(d.id))}" aria-label="查看大图"><img src="${esc(api.digestImage(d.id))}" alt="群报配图"></button>` : d.status === "partial" ? `<div class="faint">这次配图没成功，只有文字</div>` : ""}
      <div class="md">${d.text ? md(d.text) : `<div class="faint">没有文字内容</div>`}</div>
      ${(d.errors || []).length ? `<div class="link-err">⚠️ ${d.errors.map(x => esc(scrub(typeof x === "string" ? x : x.message || JSON.stringify(x)))).join("<br>")}</div>` : ""}
    </div>
    <div class="section">生成信息</div>
    <div class="card"><dl class="kv">
      ${d.textModel ? `<dt>文字模型</dt><dd class="mono">${esc(d.textModel)}</dd>` : ""}${d.imageModel ? `<dt>配图模型</dt><dd class="mono">${esc(d.imageModel)}</dd>` : ""}
      ${d.usage && (d.usage.text || d.usage.image) ? `<dt>用量</dt><dd>${esc(usageTxt(d.usage))}</dd>` : ""}${d.durationMs ? `<dt>用时</dt><dd>${tdur(d.durationMs)}</dd>` : ""}
      ${d.notesUsed != null ? `<dt>参考了当天小结</dt><dd>${d.notesUsed ? "是" : "没有"}</dd>` : ""}
    </dl>${d.imagePrompt ? `<details class="blk" style="margin-top:10px"><summary>配图提示词</summary><pre>${esc(d.imagePrompt)}</pre></details>` : ""}</div>`);
  root.addEventListener("click", e => { const b = e.target.closest("[data-full]"); if (b) lightbox(b.dataset.full, "群报配图"); });
}
const pname = p => aliasFor(p.id) || p.alias || p.name || shortId(p.id) || "某位群友";
function interTable(d, opts = {}) {
  const ps = (d.people || []).slice().sort((a, b) => (b.messages || 0) - (a.messages || 0)); const mx = Math.max(1, ...ps.map(p => p.messages || 0));
  return `<div class="faint" style="font-size:12.5px;margin-bottom:8px">${esc(d.note || "只统计网关保留的最近一个历史窗口")}${d.windowFrom ? ` · 从 ${fmtTime(d.windowFrom)} 起` : ""}${d.windowCount != null ? ` · 窗口内记录 ${d.windowCount} 条（含工具结果）` : ""}。回复和静默按“轮”算，记在叫醒她的那个人名下。</div>
    ${ps.length ? `<div class="list">${ps.map(p => `<button type="button" class="row it-row" ${isOpenId(p.id) ? `data-prof="${esc(p.id)}"` : ""}><div class="avatar">${esc([...pname(p)][0])}</div><div class="grow"><div class="t">${esc(pname(p))}</div><div class="bar thin" style="margin:5px 0!important"><i style="width:${pct(p.messages || 0, mx)}%"></i></div><div class="d it-nums"><span>发言 <b>${p.messages ?? 0}</b></span><span>她回了 <b>${p.replies ?? 0}</b> 轮</span><span>没出声 <b>${p.silences ?? 0}</b> 轮</span>${p.unknown ? `<span>说不准有没有回 ${p.unknown} 轮</span>` : ""}</div></div><div class="r">${p.lastAt ? ago(p.lastAt) : ""}</div></button>`).join("")}</div>` : `<div class="card empty">这段时间还没人说话</div>`}`;
}
VIEWS.interactions = async (v, key) => {
  if (key) {
    const d = await api.interactions(key);
    const root = paint(v, top("互动统计", aliasFor(key) || d.name || rawId({ key }), `<a class="iconbtn" href="#/interactions" aria-label="返回">${ic("back")}</a>`) + `<div class="card">${interTable(d)}</div><a class="btn" style="margin-top:12px" href="#/sessions/${encodeURIComponent(key)}">去看这个会话</a>`);
    root.addEventListener("click", e => { const b = e.target.closest("[data-prof]"); if (b) profileSheet(b.dataset.prof, null, key); });
    return;
  }
  const d = await api.interactions();
  const gs = d.groups || [];
  const lastOf = g => { const ts = (g.people || []).map(p => p.lastAt || 0); return ts.length ? Math.max(...ts) : 0; };
  paint(v, top("互动统计", "只是数数大家聊了多少") + (gs.length ? `<div class="list">${gs.map(g => { const k = g.sessionKey || ""; const nm = aliasFor(k) || g.name || rawId({ key: k });
    if (g.error) return `<div class="row"><div class="avatar">${esc([...nm][0] || "群")}</div><div class="grow"><div class="t">${esc(nm)}</div><div class="d">这个群暂时统计不出来：${esc(scrub(g.error))}</div></div></div>`;
    const ppl = g.people || [], la = lastOf(g), tot = ppl.reduce((a, p) => a + (p.messages || 0), 0);
    return `<a class="row" href="#/interactions/${encodeURIComponent(k)}"><div class="avatar">${esc([...nm][0] || "群")}</div><div class="grow"><div class="t">${esc(nm)}</div><div class="d">${[ppl.length + " 位群友", tot ? `发言 ${tot} 条` : "", g.windowCount != null ? `窗口内记录 ${g.windowCount} 条` : "", la ? ago(la) + "有人说话" : ""].filter(Boolean).join(" · ")}</div></div><span class="faint">›</span></a>`; }).join("")}</div>` : `<div class="card empty"><b>👥</b>还没有 QQ 群会话</div>`));
};
const VIA = { tool: "她主动发的", tag: "回复里带的", lurk: "潜水时冒泡" };
// ---------- v2.7 表情库（总览 / 入库 / 生成 / 参数 / 形象与分类 / 回收目录） ----------
const STK_TABS = [["", "表情"], ["gen", "生成"], ["params", "参数"], ["manifest", "形象与分类"], ["trash", "回收目录"]];
const CAT_RE = /^[\p{Script=Han}A-Za-z0-9]{1,16}$/u;
const sniff = async f => { const b = new Uint8Array(await f.slice(0, 12).arrayBuffer()); const h = (...a) => a.every((x, i) => b[i] === x);
  return h(0x89, 0x50, 0x4e, 0x47) ? "png" : h(0xff, 0xd8, 0xff) ? "jpg" : h(0x47, 0x49, 0x46, 0x38) ? "gif" : h(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 ? "webp" : null; };
const stkErr = x => x.code === "DUPLICATE" || x.status === 409 && /重复/.test(x.message) ? "这张已经在库里了" : x.status === 413 ? "图片超过 5MB" : /read-only/i.test(x.message) ? "表情库现在是只读的，后台还没放开写入" : x.message;
let MANI = null; const loadMani = () => api.stickerManifest().then(d => (MANI = d)).catch(() => (MANI = null));
const catsOf = () => Object.keys(MANI?.manifest?.categories || {});
VIEWS.stickers = async (v, sub) => {
  const tab = STK_TABS.some(t => t[0] === sub) ? sub : "";
  const tabs = `<div class="toolbar"><div class="seg stk-tabs" role="tablist">${STK_TABS.map(([k, t]) => `<a role="tab" href="#/stickers${k ? "/" + k : ""}" aria-pressed="${k === tab}">${t}</a>`).join("")}</div></div>`;
  return ({ "": stkLib, gen: stkGen, params: stkParams, manifest: stkMani, trash: stkTrash })[tab](v, tabs);
};
async function stkLib(v, tabs) {
  const [d] = await Promise.all([api.stickers(), loadMani()]); const items = d.items || [];
  const rk = (d.ranking || []).filter(r => r && r.file && (r.uses || 0) > 0);
  const since = d.since ? fmtTime(d.since) : "上线那一刻";
  const root = paint(v, top("表情库", `${items.length} 张`, `<button class="iconbtn" data-x="imp" aria-label="导入表情">${ic("plus")}</button>`) + tabs + `
    <div class="faint" style="font-size:12.5px;margin:0 0 12px">使用次数从 ${esc(since)}（上线）开始累计，每 10 分钟统计一次${d.lastScan ? " · 上次统计 " + fmtTime(d.lastScan) : ""}${hbLogSummary(d)}</div>
    <div class="section">最常用 <span class="faint" style="font-weight:400">自 ${esc(since)} 起</span></div>
    ${rk.length ? `<div class="list">${rk.slice(0, 10).map((r, i) => `<div class="row ${r.missing ? "stk-miss" : ""}"><span class="rk">${i + 1}</span>${r.missing ? `<span class="stk-s ph" aria-hidden="true">🫥</span>` : `<button type="button" class="stk-s" data-full="${esc(api.stickerImage(r.file))}" aria-label="${esc(r.emotion || r.file)}"><img src="${esc(api.stickerImage(r.file))}" alt="" loading="lazy"></button>`}<div class="grow"><div class="t">${esc(r.emotion || r.file)}${r.missing ? ` <span class="pill">已不在库里</span>` : ""}</div><div class="d">${Object.entries(r.byVia || {}).filter(([, n]) => n).map(([k, n]) => `${VIA[k] || k} ${n}`).join(" · ") || "&nbsp;"}</div></div><div class="r tnum"><b>${r.uses ?? 0}</b> 次</div></div>`).join("")}</div>` : `<div class="card empty">${d.logSource && !d.logSource.complete?"现有记录不足，无法确认表情使用次数":"当前统计范围内没有表情使用记录"}</div>`}
    <div class="section">全部表情 <span class="faint" style="font-weight:400">点一张可以换分类或挪走</span></div>
    ${items.length ? `<div class="stk-grid">${items.map(x => `<button type="button" class="stk" data-stk="${esc(x.file)}" aria-label="${esc(x.emotion || x.file)}"><img src="${esc(api.stickerImage(x.file))}" alt="" loading="lazy"><span>${esc(x.emotion || "")}${x.uses ? ` · ${x.uses}` : ""}</span></button>`).join("")}</div>` : `<div class="card empty"><b>😺</b>表情库是空的，点右上角 ＋ 导入几张吧</div>`}`);
  root.addEventListener("click", e => {
    const f = e.target.closest("[data-full]"); if (f) return lightbox(f.dataset.full, f.getAttribute("aria-label"));
    const s = e.target.closest("[data-stk]"); if (s) return stkSheet(items.find(x => x.file === s.dataset.stk) || { file: s.dataset.stk }, route);
    if (e.target.closest("[data-x=imp]")) importSheet(route);
  });
}
function catPicker(cur, id = "catp") {
  const cs = catsOf();
  return `<label class="field"><span>分类</span><select class="select" id="${id}">${cs.map(c => `<option ${c === cur ? "selected" : ""}>${esc(c)}</option>`).join("")}<option value="__new">＋ 新分类…</option></select></label>
    <label class="field" id="${id}-nw" hidden><span>新分类名</span><input class="input" id="${id}-new" maxlength="16" placeholder="1–16 个中文、字母或数字"></label>`;
}
const catVal = el => { const s = el.querySelector("#catp"); return s.value === "__new" ? el.querySelector("#catp-new").value.trim() : s.value; };
const catWire = el => { const s = el.querySelector("#catp"); s.onchange = () => { el.querySelector("#catp-nw").hidden = s.value !== "__new"; }; if (!catsOf().length) { s.value = "__new"; s.onchange(); } };
function stkSheet(x, after) {
  const m = MANI?.manifest?.files?.[x.file] || {};
  sheet(`<div class="stk-big"><img src="${esc(api.stickerImage(x.file))}" alt=""></div><h2 style="overflow-wrap:anywhere">${esc(x.emotion || m.category || "表情")}</h2>
    <div class="faint mono" style="font-size:12px;overflow-wrap:anywhere">${esc(x.file)}</div>
    <dl class="kv" style="margin:10px 0">${x.uses != null ? `<dt>上线以来用了</dt><dd>${x.uses} 次</dd>` : ""}${x.size ? `<dt>大小</dt><dd>${bytes(x.size)}</dd>` : ""}${m.source || x.source ? `<dt>来源</dt><dd>${esc(({ manual: "手动入库", generated: "她画的", local: "本地" })[m.source || x.source] || m.source || x.source)}</dd>` : ""}${m.addedAt ? `<dt>入库</dt><dd>${fmtTime(m.addedAt)}</dd>` : ""}</dl>
    ${catPicker(m.category || x.emotion)}
    <div style="display:flex;gap:10px;margin-top:8px"><button class="btn danger" data-x="del" style="flex:1">${ic("trash")}挪进回收目录</button><button class="btn primary" data-x="mv" style="flex:1">换到这个分类</button></div>`, (el, close) => {
    catWire(el);
    el.querySelector("[data-x=mv]").onclick = async () => {
      const c = catVal(el); if (!CAT_RE.test(c)) return toast("分类名要 1–16 个中文、字母或数字，不能有 -");
      if (c === (m.category || x.emotion)) return toast("已经在这个分类里啦");
      if (!await confirmDialog({ title: `换到「${c}」？`, body: "文件会按规则重新命名，原图会先备份到回收目录。" , ok: "继续" })) return;
      if (!await confirmDialog({ title: "再确认一次", body: `把这张表情从「${esc(m.category || x.emotion || "?")}」换到「${esc(c)}」。群聊里 5–30 秒内生效。`, ok: "确定换分类" })) return;
      if (await act(() => api.stickerRename(x.file, c).catch(e => { throw new Error(stkErr(e)); }), `已换到「${c}」`)) { close(true); after?.(); }
    };
    el.querySelector("[data-x=del]").onclick = async () => {
      if (!await confirmDialog({ title: "把这张挪进回收目录？", body: "不会真的删掉，文件会挪进回收目录，需要时还能找回来。", ok: "继续", danger: true })) return;
      if (!await confirmDialog({ title: "再确认一次", body: `<span class="mono">${esc(x.file)}</span> 会挪进回收目录，群聊里之后就不会再用它。`, ok: "挪进回收目录", danger: true })) return;
      if (await act(() => api.stickerDelete(x.file).catch(e => { throw new Error(stkErr(e)); }), "已挪进回收目录")) { close(true); after?.(); }
    };
  });
}
function importSheet(after) {
  let files = [], busy = false, did = 0;
  sheet(`<h2>导入表情</h2>${catPicker(catsOf()[0])}
    <label class="btn" style="width:100%;margin:4px 0 6px">${ic("plus")}选图片（可多选）<input type="file" id="impf" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden></label>
    <div class="faint" style="font-size:12.5px">支持 png / jpg / webp / gif，每张不超过 5MB。重复的图会自动跳过。</div>
    <div id="impl" class="imp-list"></div>
    <div style="display:flex;gap:10px;margin-top:14px"><button class="btn" data-close style="flex:1">关闭</button><button class="btn primary" id="impgo" style="flex:2" disabled>开始导入</button></div>`, (el, close) => {
    catWire(el);
    const L = el.querySelector("#impl"), go = el.querySelector("#impgo");
    const draw = () => { L.innerHTML = files.map((f, i) => `<div class="imp-row ${f.st}" data-i="${i}"><div class="grow"><div class="t">${esc(f.f.name)}</div><div class="d">${bytes(f.f.size)} · ${esc(f.msg)}</div><div class="bar thin"><i style="width:${Math.round(f.p * 100)}%"></i></div></div><span class="imp-ic">${f.st === "ok" ? "✓" : f.st === "dup" ? "↺" : f.st === "bad" ? "✕" : f.st === "up" ? `<span class="spin-dot"></span>` : ""}</span></div>`).join(""); go.disabled = busy || !files.some(f => f.st === "ready"); };
    el.querySelector("#impf").onchange = async e => {
      for (const f of e.target.files) { const t = await sniff(f); files.push(f.size > 5 * 1024 * 1024 ? { f, st: "bad", p: 0, msg: "超过 5MB 了" } : !t ? { f, st: "bad", p: 0, msg: "不是 png / jpg / webp / gif" } : { f, st: "ready", p: 0, msg: `${t} · 等待导入` }); }
      e.target.value = ""; draw();
    };
    el.querySelector("[data-close]").onclick = async () => { if (await close() && did) after?.(); };
    go.onclick = async () => {
      const c = catVal(el); if (!CAT_RE.test(c)) return toast("分类名要 1–16 个中文、字母或数字，不能有 -");
      busy = true; draw();
      for (const f of files.filter(x => x.st === "ready")) {
        f.st = "up"; f.msg = "上传中…"; draw();
        try { const r = await api.stickerImport(f.f, c, p => { f.p = p; const row = L.querySelector(`[data-i="${files.indexOf(f)}"] .bar i`); if (row) row.style.width = Math.round(p * 100) + "%"; }); f.st = "ok"; f.p = 1; f.msg = `已入库 · ${r?.file || ""}${r?.newCategory ? " · 新分类" : ""}`; did++; if (r?.newCategory) await loadMani(); }
        catch (x) { f.st = x.code === "DUPLICATE" ? "dup" : "bad"; f.msg = stkErr(x); }
        draw();
      }
      busy = false; draw(); toast(did ? `导入了 ${did} 张` : "这次没有新导入的");
    };
    draw();
  });
}
const fbTxt = j => j.status === "ok" && Array.isArray(j.fallbackFrom) && j.fallbackFrom.length ? `<div class="d gen-fb">↘︎ 已降级：${esc(scrub(j.fallbackFrom.join("、")))} 失败</div>` : "";
async function stkGen(v, tabs) {
  const [p] = await Promise.all([api.stickerParams().catch(() => null), loadMani()]);
  let gt = p?.genToday || MANI?.genToday || null, job = null, timer = null;
  const recent = await api.stickerGenStatus().catch(() => null); const list = recent?.jobs || []; if (recent?.genToday) gt = recent.genToday;
  job = list.find(j => j.status === "running") || null;
  const root = paint(v, top("表情库", "生成新表情") + tabs + `<div class="card gen"><div id="gtd"></div>${catPicker(catsOf()[0])}<button class="btn primary" id="genb" style="width:100%">按形象画一张新的</button><div class="faint" style="font-size:12.5px;margin-top:8px">按「形象与分类」里的形象和画风画，这个分类里已经有图也会再画一张。同一时间只画一张。</div></div><div id="gres"></div>
    ${list.length ? `<div class="section">最近的生成</div><div class="list">${list.slice(0, 8).map(j => `<div class="row">${j.status === "ok" && j.file ? `<button class="stk-s" data-full="${esc(api.stickerImage(j.file))}"><img src="${esc(api.stickerImage(j.file))}" alt=""></button>` : `<span class="stk-s ph">${j.status === "running" ? "⏳" : "⚠️"}</span>`}<div class="grow"><div class="t">${esc(j.category || "")}</div><div class="d">${esc(j.status === "ok" ? "画好了" + (j.model ? " · " + j.model : "") : j.status === "running" ? "正在画…" : "没画成：" + scrub(j.error || ""))}${j.durationMs ? " · " + tdur(j.durationMs) : ""}</div>${fbTxt(j)}</div></div>`).join("")}</div><div class="faint" style="font-size:12px;margin-top:6px">记录只在内存里，控制台重启后会清空</div>` : ""}`);
  catWire(root); const btn = $("#genb", root), res = $("#gres", root);
  const drawToday = () => { $("#gtd", root).innerHTML = gt ? `<div class="gen-today">${pill(gt.enabled === false ? "生成已关闭" : "可以生成", gt.enabled === false ? "bad" : "ok", gt.enabled !== false)}<span>今天已画 <b>${gt.count ?? 0}</b> / ${gt.cap ?? "—"} 张</span><span class="faint">和群聊里自动画的共用次数</span></div>` : ""; };
  const setBusy = b => { btn.disabled = b; btn.innerHTML = b ? `<span class="spin-dot"></span> 正在画…` : "按形象画一张新的"; };
  const poll = async () => { if (!job) return; try { const s = await api.stickerGenStatus(job.id || job.jobId); job = { ...job, ...s };
      if (s.status === "running") { res.innerHTML = `<div class="card gen-run"><span class="spin-dot"></span> 正在画「${esc(s.category || "")}」${s.durationMs ? "，已经 " + tdur(s.durationMs) : ""}…</div>`; timer = setTimeout(poll, 2500); return; }
      setBusy(false); res.innerHTML = s.status === "ok" ? `<div class="card gen-ok"><button class="stk-s big" data-full="${esc(api.stickerImage(s.file))}"><img src="${esc(api.stickerImage(s.file))}" alt=""></button><div><b>画好啦 ✨</b><div class="faint mono" style="font-size:12px;overflow-wrap:anywhere">${esc(s.file || "")}${s.model ? " · " + esc(s.model) : ""}</div><div class="faint" style="font-size:12.5px">已经自动入库，群聊里 5–30 秒内能用</div></div></div>` : `<div class="link-err">没画成：${esc(scrub(s.error || "未知原因"))}</div>`;
      const pp = await api.stickerParams().catch(() => null); if (pp?.genToday) { gt = pp.genToday; drawToday(); }
    } catch (x) { if (x.status === 404) { setBusy(false); job = null; res.innerHTML = `<div class="card faint">任务记录已清空（控制台重启过），去「表情」里看看新图有没有入库吧</div>`; return; } timer = setTimeout(poll, 4000); } };
  addEventListener("hashchange", () => clearTimeout(timer), { once: true });
  drawToday(); if (job) { setBusy(true); poll(); }
  root.addEventListener("click", async e => {
    const f = e.target.closest("[data-full]"); if (f) return lightbox(f.dataset.full, "表情");
    if (e.target !== btn && !btn.contains(e.target)) return; if (btn.disabled) return;
    const c = catVal(root); if (!CAT_RE.test(c)) return toast("分类名要 1–16 个中文、字母或数字，不能有 -");
    setBusy(true); res.innerHTML = "";
    try { const r = await api.stickerGenerate(c); if (r?.genToday) { gt = r.genToday; drawToday(); } job = { id: r.jobId, category: c, status: "running" }; poll(); }
    catch (x) { setBusy(false); toast(x.status === 403 ? "生成已关闭" : x.status === 429 ? "今天的生成次数用完了" : x.status === 409 ? "已经有一张在生成了" : stkErr(x)); }
  });
}
// 表单脏状态：保存按钮只在有改动时可点
const dirtyBar = (id, label = "保存修改") => `<div class="savebar" id="${id}" hidden><span class="faint">尚未保存</span><button type="button" class="btn" data-reset>放弃修改</button><button type="button" class="btn primary" data-save>${label}</button></div>`;
// ---------- v2.11 语音参数（和表情包共用参数接口：params.voice） ----------
const VOICE_REPLIES_PER_DAY = 70;
// 估算：冷却 c 条 + 平均掷 1/p 条才中一次 → 每条回复带语音的比例 ≈ 1/(c + 1/p)；再受每日上限约束。不计静默时段。
const voiceEst = (p, c, limit) => { if (!(p > 0)) return { pct: 0, perDay: 0, every: null }; const r = 1 / ((c || 0) + 1 / p); const perDay = VOICE_REPLIES_PER_DAY * r; return { pct: r * 100, every: Math.round(1 / r), perDay: limit > 0 ? Math.min(perDay, limit) : perDay, capped: limit > 0 && perDay > limit }; };
const voiceEstTxt = (p, c, limit) => { const e = voiceEst(p, c, limit); return !e.perDay ? "基本不会发语音" : `约 ${e.pct < 10 ? e.pct.toFixed(1) : Math.round(e.pct)}% 的回复带语音（每 ${e.every} 条左右一条），每群每天约 ${e.perDay < 10 ? e.perDay.toFixed(1) : Math.round(e.perDay)} 条${e.capped ? "（已到每日上限）" : ""}`; };
async function voiceSection(host, d, groupsBase) {
  const V0 = d.params?.voice ? JSON.parse(JSON.stringify(d.params.voice)) : null; let V = V0 ? JSON.parse(JSON.stringify(V0)) : null;
  const VD = d.voiceDefaults || {}, VT = d.voiceToday || { configured: false };
  const keyOk = k => /^group:[0-9a-f]{32}$/.test(k);
  const groups = [...new Map(groupsBase.filter(g => keyOk(g.k)).map(g => [g.k,g])).values()];
  for (const k of new Set([...Object.keys(V?.perConversation || {}), ...Object.keys(VT.perConversation || {})])) if (keyOk(k) && !groups.some(g => g.k === k)) { const id = k.slice(6); groups.push({ k, name: aliasFor(id) || "群 " + shortId(id.toUpperCase()) }); }
  const selected = typeof v3TargetGroup === "function" ? v3TargetGroup() : "";
  const missingTarget = keyOk(selected) && (!V || !groups.some(g => g.k === selected))
    ? `<div class="dg-feedback" data-setting-group="${selected}" role="status" tabindex="-1">${esc(funGroupName(selected,groups))} · ${V?"没有读到这个群的语音规则，请刷新群列表后重试。":"目前由模型决定是否发语音，没有单独的群开关。"}</div>` : "";
  const val = (k) => V?.[k] ?? VD[k];
  const sw = (name, on) => `<span class="switch"><input type="checkbox" data-v="${name}" ${on ? "checked" : ""}><i></i></span>`;
  const FIELDS = ["enabled", "probability", "explicitRequestOverride", "cooldownReplies", "tz", "quietHours", "defaultEnabled", "maxChars", "dailyLimit", "exclusiveWithSticker"];
  const changes = () => { if (!V) return {}; const o = {}; for (const k of FIELDS) if (JSON.stringify(V[k] ?? null) !== JSON.stringify(V0?.[k] ?? null)) o[k] = V[k] ?? null;
    const a = V0?.perConversation || {}, b = V.perConversation || {}, pc = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) pc[k] = b[k] ? { enabled: b[k].enabled !== false, ...(b[k].probability != null ? { probability: b[k].probability } : {}) } : null;
    if (Object.keys(pc).length) o.perConversation = pc; return o; };
  const lim = () => val("dailyLimit");
  const perGroupEstimate = probability => "估算 " + voiceEstTxt(probability, V.cooldownReplies, lim())
    .replace(/^约 [\d.]+% 的回复带语音（(.*?)），/, "$1，").replace(/每群每天/, "每天");
  const draw = () => {
    if (!V) { host.innerHTML = `${missingTarget}<div class="section">语音</div><div class="card vc-off"><div class="grow"><b>未启用代码控制</b><div class="faint fs">现在由模型自己决定什么时候发语音。启用后可以在这里控制概率、冷却、静默时段和每日上限。</div></div><button type="button" class="btn primary" data-vx="enable">启用</button></div>`; return; }
    const pr = Math.round((V.probability ?? 0) * 100), qh = V.quietHours || [];
    const today = c => { const t = VT.perConversation?.[c]; const L = VT.limit ?? lim(); return VT.configured ? (t?.count == null ? "今天暂无计数" : `今天 ${t.count}${L ? ` / ${L}` : " · 不限"} 条`) : ""; };
    host.innerHTML = `<div class="section">语音 <span class="faint fs" style="font-weight:400">群聊里的语音条</span></div>
      <div class="card form">
        <label class="switchrow"><div class="grow"><b>语音总开关</b><div class="faint fs">只管群聊里的语音</div></div>${sw("enabled", V.enabled !== false)}</label>
        <label class="field"><span>每轮发语音的概率 <b class="tnum" id="vpv">${pr}%</b></span><input type="range" min="0" max="100" step="1" value="${pr}" data-v="probability" class="range"></label>
        <label class="switchrow"><div class="grow"><b>群里明确要语音时必发</b><div class="faint fs">开启后，群里有人明确要语音（如「发语音」「用贝利亚的声音说」「来段可莉语音」）时，这一轮跳过随机概率和冷却，不再改发表情包，直接发一句语音。总开关、本群开关、静默时段、每日上限仍然生效。关闭时行为与现在完全相同。</div></div>${sw("explicitRequestOverride", V.explicitRequestOverride === true)}</label>
        <label class="field"><span>冷却</span><div class="inrow"><input class="input" type="number" min="0" max="100" step="1" inputmode="numeric" value="${esc(V.cooldownReplies ?? "")}" data-v="cooldownReplies"><span class="faint">条回复内不再发</span></div></label>
        <div class="vc-est" id="vest">📈 <b>估算</b><span data-voice-summary>：${esc(voiceEstTxt(V.probability, V.cooldownReplies, lim()))}</span><div class="faint fs">按每群每天约 ${VOICE_REPLIES_PER_DAY} 条回复估算，没算静默时段，只是个大概。</div></div>
        <label class="field"><span>每群每天最多 ${V.dailyLimit === 0 ? `<b class="pill ac">不限</b>` : ""}</span><div class="inrow"><input class="input" type="number" min="0" max="1000" step="1" inputmode="numeric" value="${esc(V.dailyLimit ?? "")}" data-v="dailyLimit"><span class="faint">条（0 = 不限）</span></div></label>
        <label class="field"><span>台词最长</span><div class="inrow"><input class="input" type="number" min="1" max="200" step="1" inputmode="numeric" value="${esc(V.maxChars ?? "")}" data-v="maxChars"><span class="faint">字，超过就改发文字</span></div></label>
        <label class="switchrow"><div class="grow"><b>和表情包二选一</b><div class="faint fs">${V.exclusiveWithSticker !== false ? "先掷语音，掷中了这一轮就不配表情" : "两边各掷各的，但每条消息最多带 1 个媒体"}</div></div>${sw("exclusiveWithSticker", V.exclusiveWithSticker !== false)}</label>
      </div>
      <div class="card form">
        <div class="switchrow"><div class="grow"><b>静默时段</b><div class="faint fs">这些时间不发语音，可以跨零点，最多 6 段</div></div><button type="button" class="btn sm" data-vx="qadd" ${qh.length >= 6 ? "disabled" : ""}>＋ 加一段</button></div>
        ${qh.length ? qh.map((q, i) => `<div class="inrow wrap vq"><input class="input" type="time" value="${esc(q.start || "")}" data-vq="${i}" data-e="start" aria-label="第 ${i + 1} 段开始"><span class="faint">到</span><input class="input" type="time" value="${esc(q.end || "")}" data-vq="${i}" data-e="end" aria-label="第 ${i + 1} 段结束">${q.start && q.end && q.end <= q.start ? `<span class="pill">跨零点</span>` : ""}<button type="button" class="btn sm" data-vx="qdel" data-i="${i}" aria-label="删除这段">✕</button></div>`).join("") : `<div class="faint fs">没有静默时段，全天都可能发</div>`}
        <label class="field"><span>时区 <span class="faint fs">（静默时段和每日计数用）</span></span><input class="input" value="${esc(V.tz || "")}" data-v="tz" placeholder="Asia/Singapore" autocomplete="off"></label>
      </div>
      <div class="card form">
        <label class="switchrow"><div class="grow"><b>没单独设置的群</b><div class="faint fs">默认要不要发语音</div></div>${sw("defaultEnabled", !!V.defaultEnabled)}</label>
        ${missingTarget}<div class="list flat">${groups.map(g => { const c = (V.perConversation || {})[g.k]; const on = c ? c.enabled !== false : !!V.defaultEnabled; const p = c?.probability ?? V.probability; return `<div class="row sp-row vc-row" data-setting-group="${g.k}" tabindex="-1"><div class="grow"><div class="t">${esc(g.name)}</div><div class="d">${on ? V.enabled === false ? "本群已开，总开关已关" : "已开启" : "已关闭"} · ${c ? "单独设置" : "跟随默认"}${today(g.k) ? " · " + today(g.k) : ""}${on && V.enabled !== false ? ` · <span class="faint" ${c?.probability == null?"data-voice-inherit":""}>${esc(perGroupEstimate(p))}</span>` : ""}</div></div>${c ? `<input class="input sp-prob" type="number" min="0" max="1" step="0.01" inputmode="decimal" data-vp="${esc(g.k)}" value="${c.probability ?? ""}" placeholder="${V.probability ?? ""}" aria-label="这个群的语音概率（留空跟随全局）"><button type="button" class="btn sm" data-vunset="${esc(g.k)}">恢复默认</button>` : ""}<span class="switch"><input type="checkbox" data-vs="${esc(g.k)}" ${on ? "checked" : ""} aria-label="${esc(g.name)}"><i></i></span></div>`; }).join("") || `<div class="faint">还没有群会话</div>`}</div>
        <div class="faint fs">单独设置的群可以填自己的概率（0–1），留空跟随全局。私聊暂不支持。${VT.configured ? `今日计数按 ${esc(VT.tz || V.tz || "")} 的 ${esc(VT.day || "")} 统计。` : ""}</div>
      </div>
      <button type="button" class="btn danger" data-vx="disable" style="width:100%;margin-top:4px">关闭代码控制（回到由模型决定）…</button>
      ${dirtyBar("vsb", "保存语音").replace("data-reset", "data-vreset").replace("data-save", "data-vsave")}`;
    host.querySelector("#vsb").hidden = !Object.keys(changes()).length;
  };
  const dirty = () => { const b = host.querySelector("#vsb"); if (b) b.hidden = !Object.keys(changes()).length; };
  const save = async (body, ok = "已保存，约 5 秒内生效") => { try { await api.stickerParamsSet({ voice: body }); toast(ok); route(); } catch (x) { toast(x.status === 400 ? scrub(x.message) : x.message); } };
  host.addEventListener("input", e => { const t = e.target; if (t.dataset.v === "probability") { V.probability = +t.value / 100; host.querySelector("#vpv").textContent = t.value + "%"; host.querySelector("[data-voice-summary]").textContent = "：" + voiceEstTxt(V.probability, V.cooldownReplies, lim());
    for (const n of host.querySelectorAll("[data-voice-inherit]")) n.textContent = perGroupEstimate(V.probability);
    for (const n of host.querySelectorAll("[data-vp]")) n.placeholder = String(V.probability);
    dirty(); } });
  host.addEventListener("change", e => { const t = e.target, k = t.dataset.v;
    const int = (lo, hi, nm) => { const n = Number(t.value); if (t.value === "" || !Number.isInteger(n) || n < lo || n > hi) { toast(`${nm}要是 ${lo}–${hi} 的整数`); draw(); return null; } return n; };
    if (t.dataset.vq != null) { if (!/^\d{2}:\d{2}$/.test(t.value)) return toast("时间要像 08:00"); V.quietHours = V.quietHours.map((q, i) => i === +t.dataset.vq ? { ...q, [t.dataset.e]: t.value } : q); }
    else if (t.dataset.vp) { const s = t.value.trim(); const c = { ...V.perConversation[t.dataset.vp] }; if (s === "") delete c.probability; else { const n = +s; if (!(n >= 0 && n <= 1)) { toast("概率要在 0 到 1 之间"); return draw(); } c.probability = Math.round(n * 100) / 100; } V.perConversation = { ...V.perConversation, [t.dataset.vp]: c }; }
    else if (t.dataset.vs) { V.perConversation = { ...(V.perConversation || {}), [t.dataset.vs]: { ...(V.perConversation?.[t.dataset.vs] || {}), enabled: t.checked } }; }
    else if (k === "cooldownReplies") { const n = int(0, 100, "冷却"); if (n == null) return; V[k] = n; }
    else if (k === "dailyLimit") { const n = int(0, 1000, "每日上限"); if (n == null) return; V[k] = n; }
    else if (k === "maxChars") { const n = int(1, 200, "台词长度"); if (n == null) return; V[k] = n; }
    else if (k === "tz") { const s = t.value.trim(); try { new Intl.DateTimeFormat("en", { timeZone: s }); } catch { toast("时区不认识，比如 Asia/Singapore"); return draw(); } V.tz = s; }
    else if (k && t.type === "checkbox") V[k] = t.checked; else return;
    draw(); });
  host.addEventListener("click", async e => {
    const x = e.target.closest("[data-vx]")?.dataset.vx;
    if (x === "enable") { if (await confirmDialog({ title: "启用语音代码控制？", body: `会写入一套默认值：概率 ${Math.round((VD.probability ?? 0.12) * 100)}%、冷却 ${VD.cooldownReplies ?? 4} 条、每群每天最多 ${VD.dailyLimit ?? 20} 条。之后随时可以调。`, ok: "启用" })) save({ ...VD }, "已启用，约 5 秒内生效"); return; }
    if (x === "disable") {
      if (!await confirmDialog({ title: "关闭语音代码控制？", body: "整段语音设置会被删除，之后回到由模型自己决定什么时候发语音。旧设置会备份，可由后端从备份恢复。", ok: "继续", danger: true })) return;
      if (!await confirmDialog({ title: "确定关闭吗？", body: "概率、冷却、静默时段、各群设置都会清掉。需要时可由后端从备份恢复。", ok: "确定关闭", danger: true })) return;
      return save(null, "已关闭，约 5 秒内生效");
    }
    if (x === "qadd") { V.quietHours = [...(V.quietHours || []), { start: "23:00", end: "07:00" }].slice(0, 6); return draw(); }
    if (x === "qdel") { const q = V.quietHours.filter((_, i) => i !== +e.target.closest("[data-i]").dataset.i); V.quietHours = q.length ? q : null; return draw(); }
    const u = e.target.closest("[data-vunset]"); if (u) { V.perConversation = { ...V.perConversation }; delete V.perConversation[u.dataset.vunset]; return draw(); }
    if (e.target.closest("[data-vreset]")) { V = JSON.parse(JSON.stringify(V0)); return draw(); }
    if (e.target.closest("[data-vsave]")) { const c = changes(); if (Object.keys(c).length) save(c); }
  });
  draw();
}
async function stkParams(v, tabs) {
  const [d, ss] = await Promise.all([api.stickerParams(), api.sessions().catch(() => ({ sessions: [] }))]);
  const P0 = JSON.parse(JSON.stringify(d.params || {})); let P = JSON.parse(JSON.stringify(P0));
  await loadAliases();
  const groups = [...new Map((ss.sessions || []).filter(x => /^(?:agent:[^:]+:)?qqbot:group:[a-f0-9]{32}$/i.test(x.key)).map(x => {
    const k = "group:" + x.key.split(":").at(-1).toLowerCase(); return [k,{ k, name: sessName(x) }];
  })).values()];
  for (const k of Object.keys(P.sessions || {})) if (!groups.some(g => g.k === k)) { const id = k.replace(/^(group|c2c):/, ""); groups.push({ k, name: aliasFor(id) || (k.startsWith("c2c:") ? "私聊 " : "群 ") + shortId(id.toUpperCase()) }); }
  const selected = typeof v3TargetGroup === "function" ? v3TargetGroup() : "";
  const missingTarget = /^group:[a-f0-9]{32}$/.test(selected) && !groups.some(g => g.k === selected)
    ? `<div class="dg-feedback" data-setting-group="${selected}" role="status" tabindex="-1">${esc(funGroupName(selected,[]))} · 没有读到这个群的表情设置，请刷新群列表后重试。</div>` : "";
  const gt = d.genToday;
  const sw = (name, on, extra = "") => `<span class="switch"><input type="checkbox" data-p="${name}" ${on ? "checked" : ""} ${extra}><i></i></span>`;
  const draw = () => {
    const q = P.quietHours; const pr = Math.round((P.attachProbability ?? 0) * 100);
    root.querySelector("#pf").innerHTML = `
      <div class="card form">
        <label class="switchrow"><div class="grow"><b>表情总开关</b><div class="faint fs">关掉后群聊里不会再配表情</div></div>${sw("enabled", P.enabled)}</label>
        <label class="field"><span>每轮配表情的概率 <b class="tnum" id="prv">${pr}%</b></span><input type="range" min="0" max="100" step="1" value="${pr}" data-p="attachProbability" class="range"></label>
        <label class="field"><span>冷却</span><div class="inrow"><input class="input" type="number" min="0" step="1" inputmode="numeric" value="${esc(P.cooldownReplies ?? "")}" data-p="cooldownReplies"><span class="faint">条回复内不再配</span></div></label>
        <label class="switchrow"><div class="grow"><b>静默时段</b><div class="faint fs">这段时间不配表情</div></div>${sw("quietOn", !!q)}</label>
        ${q ? `<div class="inrow wrap"><input class="input" type="time" value="${esc(q.start || "")}" data-p="qStart" aria-label="开始"><span class="faint">到</span><input class="input" type="time" value="${esc(q.end || "")}" data-p="qEnd" aria-label="结束"><input class="input" value="${esc(q.tz || "Asia/Singapore")}" data-p="qTz" aria-label="时区" style="flex:1;min-width:140px"></div>` : ""}
      </div>
      <div class="section">各个群</div>
      <div class="card form">
        <label class="switchrow"><div class="grow"><b>没单独设置的群</b><div class="faint fs">默认要不要配表情</div></div>${sw("defaultEnabled", P.defaultEnabled)}</label>
        ${missingTarget}<div class="list flat">${groups.map(g => { const c = (P.sessions || {})[g.k]; const on = c ? c.enabled !== false : !!P.defaultEnabled; const isC = g.k.startsWith("c2c:"); return `<div class="row sp-row"${/^group:[a-f0-9]{32}$/.test(g.k) ? ` data-setting-group="${g.k}" tabindex="-1"` : ""}><div class="grow"><div class="t">${esc(g.name)}</div><div class="d">${isC ? "私聊暂不生效" : on ? P.enabled === false ? "本群已开，总开关已关" : "已开启" : "已关闭"} · ${c ? "单独设置" : "跟随默认"}</div></div>${c ? `<input class="input sp-prob" type="number" min="0" max="1" step="0.05" inputmode="decimal" data-prob="${esc(g.k)}" value="${c.probability ?? ""}" placeholder="${P.attachProbability ?? ""}" aria-label="这个会话的概率（留空跟随全局）"><button type="button" class="btn sm" data-unset="${esc(g.k)}">恢复默认</button>` : ""}<span class="switch"><input type="checkbox" data-sess="${esc(g.k)}" ${on ? "checked" : ""} aria-label="${esc(g.name)}"><i></i></span></div>`; }).join("") || `<div class="faint">还没有群会话</div>`}</div>
        <div class="faint fs">单独设置的会话可以填自己的概率（0–1），留空就跟随上面的全局概率。私聊的设置会保存，但暂时不生效。</div>
      </div>
      <div class="section">自动生图</div>
      <div class="card form">
        <label class="switchrow"><div class="grow"><b>允许自动画新表情</b><div class="faint fs">${gt ? `今天已画 ${gt.count ?? 0} / ${gt.cap ?? "—"} 张` : ""}</div></div>${sw("genEnabled", P.genEnabled)}</label>
        <label class="field"><span>每天最多画</span><div class="inrow"><input class="input" type="number" min="0" step="1" inputmode="numeric" value="${esc(P.genDailyCap ?? "")}" data-p="genDailyCap"><span class="faint">张（和这里手动生成共用）</span></div></label>
      </div>`;
    const diff = changes(); root.querySelector("#psb").hidden = !Object.keys(diff).length;
  };
  const changes = () => { const o = {}; for (const k of ["enabled", "attachProbability", "cooldownReplies", "quietHours", "defaultEnabled", "genEnabled", "genDailyCap"]) if (JSON.stringify(P[k] ?? null) !== JSON.stringify(P0[k] ?? null)) o[k] = P[k] ?? null;
    // sessions 是整体替换：有改动就提交完整的 map（删掉的条目直接不带）
    const norm = m => Object.fromEntries(Object.entries(m || {}).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => [k, { enabled: v.enabled !== false, ...(v.probability != null ? { probability: v.probability } : {}) }]));
    if (JSON.stringify(norm(P0.sessions)) !== JSON.stringify(norm(P.sessions))) o.sessions = norm(P.sessions); return o; };
  const root = paint(v, top("表情库", "参数") + tabs + `<div id="pf"></div>` + dirtyBar("psb") + `<div id="vf"></div>`);
  api.behavior().then(b => { const el = root.querySelector("#vf"); if (!el || !b || !("lurkSticker" in b)) return; el.innerHTML = `<div class="section">潜水表情 <span class="faint fs" style="font-weight:400">网关当前值，只读</span></div><div class="card bh">${typeof b.lurkSticker === "object" && b.lurkSticker ? bval(b.lurkSticker, "lurkSticker") : `<div>${bval(b.lurkSticker, "lurkSticker")}</div>`}</div>`; }).catch(() => {});
  root.addEventListener("input", e => { const t = e.target; if (t.dataset.p === "attachProbability") { P.attachProbability = +t.value / 100; root.querySelector("#prv").textContent = t.value + "%"; for (const n of root.querySelectorAll("[data-prob]")) n.placeholder = String(P.attachProbability); root.querySelector("#psb").hidden = !Object.keys(changes()).length; } });
  root.addEventListener("change", e => { const t = e.target, k = t.dataset.p;
    if (t.dataset.prob) { const v = t.value.trim(); const c = { ...P.sessions[t.dataset.prob] }; if (v === "") delete c.probability; else { const n = +v; if (!(n >= 0 && n <= 1)) { toast("概率要在 0 到 1 之间"); t.value = c.probability ?? ""; return; } c.probability = Math.round(n * 100) / 100; } P.sessions = { ...P.sessions, [t.dataset.prob]: c }; }
    else if (t.dataset.sess) { P.sessions = { ...(P.sessions || {}) }; P.sessions[t.dataset.sess] = { ...(P.sessions[t.dataset.sess] || {}), enabled: t.checked }; }
    else if (k === "qStart" || k === "qEnd") { if (!/^\d{2}:\d{2}$/.test(t.value)) return toast("时间要像 08:00"); P.quietHours = { ...P.quietHours, [k === "qStart" ? "start" : "end"]: t.value }; }
    else if (k === "quietOn") P.quietHours = t.checked ? { start: "00:00", end: "08:00", tz: "Asia/Singapore", ...(P0.quietHours || {}) } : null;
    else if (k === "qStart" || k === "qEnd" || k === "qTz") P.quietHours = { ...P.quietHours, [{ qStart: "start", qEnd: "end", qTz: "tz" }[k]]: t.value };
    else if (k === "cooldownReplies" || k === "genDailyCap") P[k] = t.value === "" ? null : Math.max(0, Math.round(+t.value));
    else if (k && t.type === "checkbox") P[k] = t.checked; else return;
    draw(); });
  root.addEventListener("click", async e => {
    const u = e.target.closest("[data-unset]"); if (u) { P.sessions = { ...(P.sessions || {}) }; delete P.sessions[u.dataset.unset]; return draw(); }
    if (e.target.closest("[data-reset]")) { P = JSON.parse(JSON.stringify(P0)); return draw(); }
    if (!e.target.closest("[data-save]")) return; const c = changes(); if (!Object.keys(c).length) return;
    if (await act(() => api.stickerParamsSet(c), "参数已保存，群聊里很快生效")) route();
  });
  draw();
}
async function stkMani(v, tabs) {
  const [, st] = await Promise.all([loadMani(), api.stickers()]); if (!MANI) throw new Error("暂时拿不到表情清单");
  const M0 = MANI.manifest || {}; const items = st.items || [];
  // 按实际文件数（/api/stickers），不看 manifest.files
  const cnt = c => items.filter(x => (x.emotion || String(x.file).split("-")[0]) === c).length;
  let M = { look: M0.look || "", style: M0.style || "", categories: JSON.parse(JSON.stringify(M0.categories || {})) };
  const changes = () => { const o = {}; if (M.look !== (M0.look || "")) o.look = M.look; if (M.style !== (M0.style || "")) o.style = M.style; const c0 = M0.categories || {}, cd = {};
    for (const k of new Set([...Object.keys(c0), ...Object.keys(M.categories)])) { const a = c0[k] ?? null, b = M.categories[k] ?? null; if (JSON.stringify(a) !== JSON.stringify(b)) { if (b === null) cd[k] = null; else { const p = {}; for (const f of ["desc", "scene", "synonyms", "enabled"]) if (JSON.stringify(a?.[f] ?? null) !== JSON.stringify(b[f] ?? null)) p[f] = b[f]; cd[k] = p; } } }
    if (Object.keys(cd).length) o.categories = cd; return o; };
  const root = paint(v, top("表情库", "形象与分类") + tabs + `
    <div class="card form"><label class="field"><span>她的形象描述 <span class="faint cnt" data-c="look"></span></span><textarea class="input" rows="5" maxlength="2000" data-m="look" placeholder="星野长什么样：发色、眼睛、衣服、标志性的小细节…">${esc(M.look)}</textarea></label>
    <label class="field"><span>画风 <span class="faint cnt" data-c="style"></span></span><textarea class="input" rows="3" maxlength="1000" data-m="style" placeholder="比如：Q 版、粗描边、白底贴纸感">${esc(M.style)}</textarea></label>
    <div class="faint fs">生成新表情时会用这两段。</div></div>
    <div class="section">分类</div><div id="cats"></div>
    <button type="button" class="newgroup" data-x="addcat">＋ 新分类</button>` + dirtyBar("msb"));
  const drawCats = () => { $("#cats", root).innerHTML = Object.entries(M.categories).map(([k, c]) => c === null ? `<div class="card cat del"><b>${esc(k)}</b> <span class="faint">保存后删除</span> <button type="button" class="btn sm" data-undel="${esc(k)}">撤销</button></div>` : `<div class="card cat form" data-cat="${esc(k)}">
      <div class="switchrow"><div class="grow"><b>${esc(k)}</b> <span class="faint fs">${cnt(k)} 张</span></div><span class="switch"><input type="checkbox" data-f="enabled" ${c.enabled !== false ? "checked" : ""} aria-label="启用「${esc(k)}」"><i></i></span></div>
      <label class="field"><span>描述</span><input class="input" maxlength="40" data-f="desc" value="${esc(c.desc || "")}" placeholder="这个表情表达什么"></label>
      <label class="field"><span>使用场景 <span class="faint fs">会出现在群聊提示里</span></span><input class="input" maxlength="40" data-f="scene" value="${esc(c.scene || "")}" placeholder="什么时候用"></label>
      <label class="field"><span>近义词 <span class="faint fs">用逗号分开，最多 40 个</span></span><input class="input" data-f="synonyms" value="${esc((c.synonyms || []).join("，"))}" placeholder="开心，高兴，耶"></label>
      <button type="button" class="btn sm danger" data-delcat="${esc(k)}" ${cnt(k) ? `disabled title="这个分类下还有 ${cnt(k)} 张图，先把图换走才能删"` : ""}>删除分类</button>${cnt(k) ? `<span class="faint fs"> 还有 ${cnt(k)} 张图，先换走才能删</span>` : ""}
    </div>`).join("") || `<div class="card empty">还没有分类</div>`; };
  const upd = () => { $("#msb", root).hidden = !Object.keys(changes()).length; root.querySelectorAll(".cnt").forEach(e => e.textContent = `${M[e.dataset.c].length}/${e.dataset.c === "look" ? 2000 : 1000}`); };
  root.addEventListener("input", e => { const t = e.target;
    if (t.dataset.m) M[t.dataset.m] = t.value;
    const cd = t.closest("[data-cat]"); if (cd && t.dataset.f) { const c = M.categories[cd.dataset.cat]; if (t.dataset.f === "enabled") c.enabled = t.checked; else if (t.dataset.f === "synonyms") { c.synonyms = [...new Set(t.value.split(/[,，、\s]+/).map(x => x.trim()).filter(Boolean))]; } else c[t.dataset.f] = t.value; }
    upd(); });
  root.addEventListener("click", async e => { const t = e.target;
    if (t.closest("[data-x=addcat]")) { const n = (await promptSheet("新分类", "", "1–16 个中文、字母或数字"))?.trim(); if (!n) return; if (!CAT_RE.test(n)) return toast("分类名要 1–16 个中文、字母或数字，不能有 -"); if (M.categories[n]) return toast("已经有这个分类了"); M.categories[n] = { desc: "", scene: "", synonyms: [], enabled: true }; drawCats(); return upd(); }
    const dc = t.closest("[data-delcat]"); if (dc) { if (!await confirmDialog({ title: `删除分类「${dc.dataset.delcat}」？`, body: "保存后这个分类会从清单里去掉。", ok: "删除", danger: true })) return; if ((M0.categories || {})[dc.dataset.delcat]) M.categories[dc.dataset.delcat] = null; else delete M.categories[dc.dataset.delcat]; drawCats(); return upd(); }
    const ud = t.closest("[data-undel]"); if (ud) { M.categories[ud.dataset.undel] = JSON.parse(JSON.stringify(M0.categories[ud.dataset.undel])); drawCats(); return upd(); }
    if (t.closest("[data-reset]")) { M = { look: M0.look || "", style: M0.style || "", categories: JSON.parse(JSON.stringify(M0.categories || {})) }; root.querySelector("[data-m=look]").value = M.look; root.querySelector("[data-m=style]").value = M.style; drawCats(); return upd(); }
    if (!t.closest("[data-save]")) return; const c = changes(); if (!Object.keys(c).length) return;
    for (const [k, x] of Object.entries(c.categories || {})) if (x?.synonyms && (x.synonyms.length > 40 || x.synonyms.some(s => [...s].length > 16))) return toast(`「${k}」的近义词最多 40 个、每个不超过 16 字`);
    if (await act(() => api.stickerManifestSet(c), "已保存")) route();
  });
  drawCats(); upd();
}
async function stkTrash(v, tabs) {
  const d = await api.stickerTrash(); const it = (d.items || []).slice().sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  const kind = f => /-deleted-/.test(f) ? "挪走的" : /-rename-/.test(f) ? "换分类前的备份" : /params|manifest/.test(f) ? "设置备份" : "其他";
  paint(v, top("表情库", "回收目录") + tabs + `<div class="faint fs" style="margin:0 0 10px">挪走的表情和改动前的备份都放在这里，没有真的删掉。要找回请在服务器上操作。</div>` + (it.length ? `<div class="list">${it.map(x => `<div class="row"><span class="stk-s ph">🗂️</span><div class="grow"><div class="t mono" style="font-size:13px;overflow-wrap:anywhere">${esc(x.file)}</div><div class="d">${kind(x.file)} · ${bytes(x.size)}${x.mtime ? " · " + fmtTime(x.mtime) : ""}</div></div></div>`).join("")}</div>` : `<div class="card empty"><b>🗂️</b>回收目录是空的</div>`));
}
const BKEY = { heartbeat: "心跳", every: "间隔", activeHours: "活跃时段", isolatedSession: "独立会话", lightContext: "精简上下文", ackMaxChars: "确认字数上限", session: "会话", to: "发送目标", accountId: "账号", directPolicy: "私聊策略", includeReasoning: "附带思考", suppressToolErrorWarnings: "隐藏工具报错", lastRunAt: "上次运行", nextRunAt: "下次运行", result: "结果", text: "内容", ok: "成功", lastHeartbeat: "上次心跳", mediaTags: "媒体标签", followupGate: "追问闸门", enabled: "开启", keepalive: "保活", lurkSticker: "潜水表情", groupNames: "群名", every: "间隔", everyMs: "间隔", target: "目标", model: "模型", prompt: "提示词", at: "时间", status: "状态", reason: "原因", durationMs: "用时" };
function bval(v, k) {
  if (v === true) return "开"; if (v === false) return "关"; if (v == null) return "—";
  if (typeof v === "number") return /At$|Ms$|^ts$/.test(k || "") && v > 1e12 ? fmtTime(v) : /ms$/i.test(k || "") && !/At/.test(k) ? tdur(v) : String(v);
  if (Array.isArray(v)) return v.length ? v.map(x => typeof x === "object" ? bval(x) : esc(scrub(x))).join("、") : "没有";
  if (typeof v === "object") return `<dl class="kv sub">${Object.entries(v).map(([kk, vv]) => `<dt>${esc(BKEY[kk] || kk)}</dt><dd>${bval(vv, kk)}</dd>`).join("")}</dl>`;
  return esc(scrub(v));
}
VIEWS.behavior = async v => {
  const d = await api.behavior(); const keys = ["heartbeat", "lastHeartbeat", "followupGate", "mediaTags", "groupNames"];
  const rest = Object.keys(d).filter(k => !keys.includes(k) && k !== "readOnly");
  paint(v, top("主动行为参数", "只读") + `<div class="faint" style="font-size:12.5px;margin:-4px 0 12px">这里只能看，改不了。敏感的设置只显示“已设置 / 未设置”。</div>` + [...keys, ...rest].filter(k => k in d).map(k => `<div class="section">${esc(BKEY[k] || k)}</div><div class="card bh">${typeof d[k] === "object" && d[k] && !Array.isArray(d[k]) ? bval(d[k], k) : `<div>${bval(d[k], k)}</div>`}</div>`).join(""));
};

// ---------- v2.4 个人档案 ----------
async function profileSheet(id, after, sessKey, member) {
  const openedFrom=location.hash,epoch=deskSix.visitEpoch();
  let d, it = null; try { d = await api.profile(id); if (sessKey) it = await api.interactions(sessKey).then(r => (r.people || []).find(p => String(p.id).toLowerCase() === String(id).toLowerCase())).catch(() => null); } catch (x) { return toast(notReady(x) ? "档案功能后台还没开放" : x.message); }
  if(openedFrom!==location.hash||epoch!==deskSix.visitEpoch())return;
  if(member&&(String(member.id).toUpperCase()!==String(id).toUpperCase()||!member.ok()))member=null;
  const p = d.profile || {};
  sheet(`<h2>${qqFace(d.qqAvatarRef,aliasFor(id) || p.name || d.lastSeenName,null,"profile")}${esc(aliasFor(id) || p.name || d.lastSeenName || shortId(id))}</h2>
    <div class="faint mono" style="font-size:12px;overflow-wrap:anywhere">${esc(String(id).toLowerCase())}</div>
    ${it ? `<div class="it-mini"><span>发言 <b>${it.messages ?? 0}</b></span><span>她回了 <b>${it.replies ?? 0}</b> 轮</span><span>没出声 <b>${it.silences ?? 0}</b> 轮</span><a href="#/interactions/${encodeURIComponent(sessKey)}" data-close2>互动统计 ›</a></div>` : ""}<dl class="kv" style="margin:12px 0">${d.alias ? `<dt>别名</dt><dd>${esc(d.alias)}</dd>` : ""}${d.lastSeenName ? `<dt>QQ 上的名字</dt><dd>${esc(d.lastSeenName)}</dd>` : ""}${p.updatedAt ? `<dt>上次修改</dt><dd>${fmtTime(p.updatedAt)}</dd>` : ""}</dl>
    <form id="pf"><label class="field"><span>称呼</span><input class="input" name="name" maxlength="40" value="${esc(p.name || "")}" placeholder="比如：小葵"></label>
    <label class="field"><span>备注</span><textarea class="input" name="note" rows="6" maxlength="4000" style="height:auto;padding:10px 13px" placeholder="喜好、生日、聊过的事…只存在控制台，不会进星野的上下文">${esc(p.note || "")}</textarea></label>
    <div class="faint" style="font-size:12px;margin:-4px 0 12px">档案只保存在控制台里，星野看不到。两项都清空就会删掉这份档案。</div>
    ${member?`<button class="btn sx-member-entry" type="button" data-sx-member>${ic("heart")}本群成员偏好</button>`:""}
    <div style="display:flex;gap:10px"><button type="button" class="btn" data-close style="flex:1">关闭</button><button class="btn primary" style="flex:2">保存</button></div></form>`, (el, close) => {
    el.querySelector("[data-sx-member]")?.addEventListener("click",async()=>{if(await close())chooseMember(member)});
    el.querySelector("[data-close]").onclick = close; el.querySelector("[data-close2]")?.addEventListener("click", close);
    el.querySelector("#pf").onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target), name = String(f.get("name")).trim(), note = String(f.get("note")).trim();
      if (!name && !note && d.profile && !await confirmDialog({ title: "删除这份档案？", body: "称呼和备注都清空了，保存会删除这份档案。", ok: "删除", danger: true })) return;
      if (await act(() => api.profileSet(id, name, note), !name && !note ? "档案已删除" : "档案已保存")) { close(true); after?.(); }
    };
  });
}
// ---------- v2.4 会话分组 ----------
let GROUPS = [];
const loadGroups = () => api.groups().then(d => { GROUPS = (d?.groups || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)); }).catch(() => { GROUPS = []; });
const groupOf = x => x.groupId !== undefined && x.groupId !== null ? x.groupId : GROUPS.find(g => (g.sessionKeys || []).includes(x.key))?.id || null;
const collapsed = () => { try { return new Set(JSON.parse(localStorage.getItem("hs-gcol") || "[]")); } catch { return new Set(); } };
async function groupEdit(g, after) {
  const name = await promptSheet(g ? "重命名分组" : "新建分组", g?.name || "", "比如：家人、读书会");
  if (name == null) return; if (!name.trim()) return toast("名字不能为空");
  if (await act(() => g ? api.groupRename(g.id, name.trim()) : api.groupSet({ name: name.trim(), sessionKeys: [] }), g ? "已重命名" : `已新建「${name.trim()}」`)) after?.();
}
async function groupDelete(g, after) {
  if (!await confirmDialog({ title: `删除分组「${esc(g.name)}」？`, body: `里面的 ${(g.sessionKeys || []).length} 个会话不会被删除，只是回到「未分组」。`, ok: "删除分组", danger: true })) return;
  if (await act(() => api.groupDelete(g.id), "分组已删除")) after?.();
}
async function moveToGroup(key, gid, after) {
  const cur = GROUPS.find(g => (g.sessionKeys || []).includes(key));
  if ((cur?.id || "") === (gid || "")) return;
  const result = await act(() => api.groupMove(key, cur?.id ?? null, gid || null));
  if (!result) return;
  toast(result.groupId ? `已移到「${result.name}」` : "已移出分组");
  await loadGroups(); after?.();
}
function promptSheet(title, val, ph) {
  return new Promise(res => { let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    const close = sheet(`<h2>${esc(title)}</h2><form id="ps"><input class="input" name="v" maxlength="40" value="${esc(val)}" placeholder="${esc(ph)}" aria-label="${esc(title)}"><div style="display:flex;gap:10px;margin-top:16px"><button type="button" class="btn" data-close style="flex:1">取消</button><button class="btn primary" style="flex:2">好</button></div></form>`, (el, c) => {
      const inp = el.querySelector("input"); setTimeout(() => inp.focus(), 60);
      el.querySelector("[data-close]").onclick = async () => { if (await c()) fin(null); };
      el.querySelector("#ps").onsubmit = e => { e.preventDefault(); fin(inp.value); c(true); };
      el.parentElement._onclose = () => fin(null);
    });
    void close;
  });
}
function groupMenu(g, after) {
  sheet(`<h2>分组「${esc(g.name)}」</h2><div class="morelist"><a href="#" data-g="rename">${ic("tune")}重命名</a><a href="#" data-g="del" style="color:var(--danger,#e5484d)">${ic("trash")}删除分组</a></div>`, (el, close) => {
    el.addEventListener("click", e => { const a = e.target.closest("[data-g]"); if (!a) return; e.preventDefault(); close(); a.dataset.g === "rename" ? groupEdit(g, after) : groupDelete(g, after); });
  });
}
const hl = (t, q) => { const e = esc(t); if (!q) return e; const qe = esc(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); return e.replace(new RegExp(qe, "gi"), m => `<mark>${m}</mark>`); };
function searchSheet(initial="tasks") {
  const pages=taskIndex(),ownerState=[CAN_CLI,CAN_COMPANION].join(":"),epoch=deskSix.visitEpoch();
  const permitted=()=>!!$(".shell",app)&&epoch===deskSix.visitEpoch()&&ownerState===[CAN_CLI,CAN_COMPANION].join(":");
    const sessHit = x => {
      const model=(provider,id)=>!id?"":!provider||String(id).includes("/")?String(id):provider+"/"+id;
      const configured=model(x.modelProvider,x.model),active=model(x.activeModelProvider,x.activeModel);
      const name=sessName(x),title=x.gatewayDisplayName;
      const sameModel=active===configured||x.activeModel===x.model&&(!x.modelProvider||!x.activeModelProvider);
      const locations=[x.key,x.label,x.alias,x.displayName,title,x.modelProvider,x.activeModelProvider,x.model,x.activeModel,configured,active];
      return {kind:"会话",t:name,d:[rawId(x),x.channel,configured,active&&!sameModel?"当前 "+active:""].filter(Boolean).join(" · "),
        q:locations.filter(Boolean).join(" "),href:"#/sessions/"+encodeURIComponent(x.key),icon:"chat"};
    };
    const msgHit = r => { const sx = (sessCache?.sessions || []).find(y => y.key === r.sessionKey); const g = GROUPS.find(x => x.id === r.groupId);
      return { mid: r.messageId, kind: "消息", t: String(r.snippet || "").replace(/\s+/g, " ").slice(0, 140), d: [r.alias || r.displayName || (sx ? sessName(sx) : r.sessionKey), g?.name, r.role === "assistant" ? "星野" : r.role === "user" ? "用户" : r.role, r.timestamp ? fmtTime(r.timestamp) : ""].filter(Boolean).join(" · "), href: "#/sessions/" + encodeURIComponent(r.sessionKey), icon: "chat", msg: true }; };
  function select(x,extra){
    if(!permitted())return;
    if(x.tool==="try-pair"||x.tool==="try-cases"){
      const openTrial=x.tool==="try-pair"?"compare":"shelf";
      const here=document.querySelector(`#view .pr-actions [data-rehearse="${openTrial}"]`);
      if(here)return here.click();
      if(location.hash==="#/persona")return toast("等性格页加载完成后再试。");
      return deskSix.moveTo("#/persona",{openTrial});
    }
    if(x.tool==="quick-scene")return document.querySelector("#view .sx-chat-scene")?.click();
    if(x.tool==="why-route"){
      const here=document.querySelector("#view .sx-chat-scene");
      if(!here)routeToPage(x);
      return toast("在群会话里点收到的消息旁的「…」，选择「为什么没回复？」");
    }
    if(x.href==="#/social"&&CAN_COMPANION&&document.querySelector("#view .sx-chat-scene")){
      const from=(()=>{try{return decodeURIComponent(location.hash.slice("#/sessions/".length))}catch{return ""}})();
      const group=deskSix.groupOfSession(from);
      if(group)return deskSix.toMember({group,from,ok:permitted});
    }
    if(x.tool==="today-tasks"){
      if(current==="overview")return sxTodayTarget();
      deskSix.moveTo("#/overview",{focusToday:true});return;
    }
    if(x.href==="#/overview"&&x.t==="内存预警"){
      if(current==="overview")return sxMemoryTarget();
      deskSix.moveTo("#/overview",{memory:true});return;
    }
    if(x.skill){
      location.hash="#/plugins";
      setTimeout(()=>{if(permitted()&&location.hash==="#/plugins")skillSheet(x.skill,extra?.find(y=>y.skill===x.skill))},400);
      return;
    }
      if (x.mid != null) {
        const jump = x.href === location.hash && $("#msgs")?._jumpToMessage;
        if (jump) return jump(x.mid);
        sessionStorage.setItem("hs-before", JSON.stringify({ href: x.href, mid: x.mid }));
      }
      routeToPage(x);
  }
  return openFinder({sheet,esc,highlight:hl,api,buildExtra:buildIndex,sessionList:cxSessionList,pages,match:localMatches,trackViewport,select,
    sessionHit:sessHit,messageHit:msgHit,permitted,initial,canAdmin:CAN_COMPANION});
}
document.addEventListener("keydown", e => {
  if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName))) { if ($(".shell") && !$(".sheet")) { e.preventDefault(); searchSheet(); } }
});

// ---- 6 下拉刷新 + 回到顶部 ----
(function gestures() {
  const ind = document.createElement("div"); ind.className = "ptr"; ind.innerHTML = ic("refresh"); document.body.append(ind);
  const topb = document.createElement("button"); topb.className = "totop"; topb.setAttribute("aria-label", "回到顶部"); topb.innerHTML = ic("up"); document.body.append(topb);
  topb.onclick = () => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  addEventListener("scroll", () => topb.classList.toggle("show", scrollY > 600), { passive: true });
  let y0 = null, dy = 0;
  addEventListener("touchstart", e => { y0 = scrollY <= 0 && !$(".sheet") && $(".shell") && !e.target.closest(".msgs,.logs,textarea") ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  addEventListener("touchmove", e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); const d = Math.min(dy * 0.5, 80); ind.style.transform = `translate(-50%, ${d - 50}px) rotate(${dy * 2}deg)`; ind.style.opacity = Math.min(1, dy / 120); ind.classList.toggle("ready", dy > 140); }, { passive: true });
  addEventListener("touchend", async () => { if (y0 == null) return; const go = dy > 140; y0 = null;
    if (go) { ind.classList.add("spin"); ind.style.transform = "translate(-50%, 20px)";  await route(); toast("已刷新"); }
    ind.classList.remove("spin", "ready"); ind.style.transform = ""; ind.style.opacity = 0; });
})();

// ---- 6 PWA ----
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  addEventListener("load", () => navigator.serviceWorker.register("/sw.js?v=2026.12.29").catch(() => {}));
}


// ================= console-panels（2026.11.3.7）：语义搜索 · 白名单 · 密钥 · 插件状态 =================
const CP_AP = { immediate: ["立即", "cp-im"], reload: ["重载", "cp-re"], restart: ["重启", "cp-rs"], none: ["立即", "cp-im"], hot: ["重载", "cp-re"] };
const cpAp = a => CP_AP[a] ? `<span class="pill cp-ap ${CP_AP[a][1]}">${CP_AP[a][0]}</span>` : "";
const cpPlErr = x => !!(x.error || x.lastError || [x.status, x.state, x.runtime?.state || x.runtime].some(s => ["error", "failed", "service-failed"].includes(s)));
const cpPlErrorText = x => x.lastError || (typeof x.error === "string" ? x.error : x.error?.message) || "插件运行失败，暂未返回详细原因。";
const CP_MSG = {
  restart_required: "这项改动要重启网关才能生效，控制台不会保存。重启只有管理员能批准。",
  quiet_window: "当前处于静默时段，暂不能修改，稍后再试。",
  stale: "别处刚改过，重新载入后再改。",
  not_whitelisted: "这一项不在控制台能改的范围，没有保存。",
  in_use: "还有地方在用，先改那边。",
  embed_unavailable: "语义搜索暂时用不了，可以先按条浏览。",
  collection_missing: "记忆库没找到，语义搜索暂时用不了，可以先按条浏览。",
  rate: "搜得太快了，等一会儿再搜。",
  upstream: "语义搜索暂时用不了（向量服务出错或超时），可以先按条浏览。",
  missing_xhs: "请求少了安全标记，刷新页面再试。",
  baseHash_mismatch: "别处刚改过，重新载入后再改。",
  user_required: "要先选是谁的记忆。现在不能一次查所有人，请在上面选一个人再搜。",
  bad_request: "请求格式不对，刷新后再试。",
  forbidden: "没有权限做这个操作。",
  not_found: "要找的东西不存在了，刷新看看。",
  confirm_required: "需要先确认一次。",
  too_long: "内容太长了。",
  invalid_name: "名字不合规。",
  invalid_value: "值不合规。",
  unsupported_kind: "这个密钥使用特殊存储格式，请在原来的管理入口修改。",
  config_invalid: "当前配置无法读取，暂时不能确认密钥是否在用。",
  not_ready: "当前网关不支持这个操作。",
  secret_upstream: "密钥写入或运行时刷新尚未确认，请先检查当前状态。",
  rate_limited: "操作太快了，等一会儿再试。",
  internal_error: "服务器出错了，稍后再试。",
  cross_origin: "只能在控制台页面里操作，刷新后再试。",
  plugin_protected: "这个插件受保护，不能在这里开关。",
  feature_off: "这个开关暂时还没开放。",
  unexpected_paths: "改动牵连到了别的配置，没有保存。",
  capability_review_required: "这个插件要先审核它申请的能力，控制台不代为确认，请联系管理员。",
  busy: "网关正在处理别的变更，等一会儿再试。",
  logout_unsupported: "这个账号由外部 CLI 或配置管理，控制台不能退出。",
  default_model_auth: "默认模型只剩这个账号，退出后 QQ 没有模型可用。控制台不执行，要退出请先找管理员。",
  oauth_managed: "这个模型用 OAuth 登录，不能改 key，请用「重新登录」。",
  shadow_slot: "这个名字和服务器文件里的密钥重名，不能在密钥库里再建一份。",
  order_locked: "这个供应商的账号顺序已锁定，不能调整。",
  bad_params: "请求格式不对，刷新后再试。",
  gateway_rejected: "网关没有接受这次改动。",
  embed_key_unresolved: "记忆搜索的密钥找不到，暂时搜不了。可以先用「按人看」。",
  embed_config_missing: "记忆搜索的配置缺失，暂时搜不了。可以先用「按人看」。",
  embed_config_unreadable: "记忆搜索的配置读不到，暂时搜不了。可以先用「按人看」。",
  embed_timeout: "算向量超时了，稍后再搜，或先用「按人看」。",
  embed_unreachable: "算向量的服务连不上，暂时搜不了。可以先用「按人看」。",
  embed_bad_response: "算向量的返回格式不对，暂时搜不了。可以先用「按人看」。",
  qdrant_timeout: "记忆库超时了，稍后再搜，或先用「按人看」。",
  qdrant_unreachable: "记忆库连不上，暂时搜不了。可以先用「按人看」。",
  qdrant_bad_response: "记忆库返回格式不对，暂时搜不了。可以先用「按人看」。",
};
const CP_PROT = { "channel:qqbot": "QQ 渠道", "slot:memory": "记忆用的", "local-guard": "本地守卫", fixed: "默认模型要用" };
const cpClosedTxt = "功能还没开放";
const cpClosedCard = (extra = "后台接口上线后这里就会出现内容。其他功能照常能用。") => `<div class="card empty cp-err" data-err="closed"><b>🛠</b>${cpClosedTxt}<div class="faint" style="margin-top:8px">${esc(extra)}</div></div>`;
const cpQuietBar = () => {
  if (CXF?.quiet) {
    const until = CXF.quietUntil ? esc(fmtTime(CXF.quietUntil)) : "";
    return `<div class="cp-pend" data-quiet role="status">21:55–22:10（新加坡时间）是静默时段，这段时间只能看、不能保存。${until ? "大约到 " + until : ""}</div>`;
  }
  return "";
};
const cpMsg = (e, dflt = "没成功，稍后再试。") => {
  if (cpClosed(e)) return cpClosedTxt;
  if (e?.status === 429 || e?.code === "rate_limited") return /embed|memory|search/i.test(e?.message || "") ? CP_MSG.rate : (CP_MSG.rate_limited || CP_MSG.rate);
  if (e?.code === "quiet_window") {
    const ms = e.data?.retryAfterMs; const m = ms != null ? Math.max(1, Math.ceil(ms / 60000)) : null;
    return m ? `现在是静默时段（21:55–22:10），大约 ${m} 分钟后再试。` : CP_MSG.quiet_window;
  }
  if (e?.code === "plugin_protected") {
    const why = CP_PROT[e.data?.protectedReason] || e.data?.protectedReason || "";
    return why ? `这个插件受保护（${why}），不能在这里开关。` : CP_MSG.plugin_protected;
  }
  if (e?.code === "invalid_value" || e?.code === "gateway_rejected") return e.message || CP_MSG[e.code] || dflt;
  if (e?.code && /^embed_upstream_/.test(e.code)) return "记忆搜索暂时用不了（算向量那边出错了）。可以先用「按人看」。";
  if (e?.code && /^qdrant_upstream_/.test(e.code)) return "记忆库出错了，暂时搜不了。可以先用「按人看」。";
  return CP_MSG[e?.code] || dflt;
};
const cpStale = e => e?.status === 409 && ["stale", "conflict", "baseHash_mismatch", "base_hash_mismatch", "revision_mismatch"].includes(e.code);
const cpPending = d => d?.pendingRestart ? `<div class="cp-pend" role="note">有改动等重启后生效（需管理员批准）</div>` : "";
const cpRaw = e => esc(scrub(e?.message || "未知错误"));

// ---- 1 记忆 › 语义搜索 ----
const CP_MSCACHE = new Map();
function memoryLookup(body) {
  if (hidden("sky")) return cpMemSearch(body);
  return mountMemoryLookup(body,{
    draft:memoryTrail.page("lookup",history.state?.i), keyword:memSearch.keyword,
    semantic:cpMemSearch, esc, fmtTime
  });
}
async function cpMemSearch(body) {
  await ensureFeatures().catch(() => {});
  let scopes = [], scopeErr = null, status = null, statusErr = null;
  try { scopes = await memSearch.scopes(); } catch (e) { scopeErr = e; }
  try { status = memSearch.status ? await memSearch.status() : null; } catch (e) { if (e.status === 401) throw e; if (!cpClosed(e)) statusErr = e; }
  const searchable = !status || status.searchable !== false;
  const statusLine = () => {
    if (!status && !statusErr) return "";
    if (statusErr) return `<div class="faint cp-note">记忆库状态没取到（${cpRaw(statusErr)}），先按原来的方式搜。</div>`;
    if (!status) return "";
    const q = status.qdrant || {}, pts = q.points != null ? q.points + " 条" : "";
    const backend = status.backend === "mem0+qdrant" ? "mem0 + 本机向量库" : esc(status.backend || "记忆库");
    if (searchable) return `<div class="faint cp-note" data-ms-status="ok">记忆库正常 · ${backend}${pts ? " · " + esc(String(pts)) : ""}</div>`;
    const why = status.embedding?.ok === false && status.embedding?.code === "embed_key_unresolved" ? "记忆搜索的密钥找不到"
      : status.qdrant?.ok === false ? "记忆库连不上" : "记忆搜索暂时用不了";
    return `<div class="card cp-err" data-ms-status="off">${esc(why)}</div>`;
  };
  const defScope = pickDefaultScope(scopes);
  const scopeOpts = scopes.map(s => `<option value="${esc(s.id)}"${s.id === defScope ? " selected" : ""}>${esc(s.label)}${s.count != null ? `（${s.count}）` : ""}</option>`).join("") + `<option value="${MS_ALL}">全部</option>`;
  const whoLabel = (who) => {
    if (!who || !who.id) return "（没起名）";
    const fromScope = scopes.find(s => s.id === who.id || s.name === who.id || (s.id && String(s.id).toLowerCase() === String(who.id).toLowerCase()));
    const name = aliasFor(who.id) || fromScope?.name || MEMCTX.names[who.id] || who.name || "";
    const tail = who.tail || (String(who.id).length > 6 ? String(who.id).slice(-6) : String(who.id));
    if (name && name !== who.id) return `${name} …${tail}`;
    if (name) return name;
    return `（没起名） …${tail}`;
  };
  body.innerHTML = `<div class="cpx" data-cp="memsearch">${statusLine()}<form class="cp-ms" role="search" novalidate>
    <label class="field"><span>想找什么</span><input class="input" id="cp-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="比如：最近推荐过哪些书" maxlength="500" ${searchable ? "" : "disabled"}></label>
    <div class="cp-row"><label class="field cp-grow"><span>查谁的记忆</span><select class="select" id="cp-scope" ${searchable ? "" : "disabled"}>${scopeOpts}</select></label>
    <label class="field"><span>相关度</span><select class="select" id="cp-min" ${searchable ? "" : "disabled"}><option value="0.3">宽一点</option><option value="0.5" selected>一般</option><option value="0.7">严一点</option></select></label></div>
    <button type="submit" class="btn primary cp-go" id="cp-go" ${searchable ? "" : "disabled"}>搜索</button>
    <div class="faint cp-note">点「搜索」或回车才查，打字时不查。每分钟最多 30 次。搜索会调用配置的向量服务，可能计费，同一句 5 分钟内复用。只想翻看就用「按人看」，不花钱。默认先查配置的记忆分区。也可以选「全部」，每条会标出是谁的。${scopeErr ? `<br>范围列表没取到（${cpRaw(scopeErr)}），请稍后重试，或先去「按人看」。` : ""}</div></form>
    <div id="cp-res" aria-live="polite"></div></div>`;
  const f = body.querySelector("form"), q = f.querySelector("#cp-q"), sc = f.querySelector("#cp-scope"), mn = f.querySelector("#cp-min"), go = f.querySelector("#cp-go"), out = body.querySelector("#cp-res");
  let items = [];
  const draw = (r, scope, cached = false) => { items = r.items;
    const took = r.tookMs ? ((r.tookMs.embed || 0) + (r.tookMs.search || 0)) / 1000 : null;
    const tookTxt = took != null ? ` · 用时 ${took < 0.1 && took > 0 ? took.toFixed(2) : took.toFixed(1)} 秒` : "";
    const scopeTxt = scope === MS_ALL ? " · 全部人" : "";
    const cacheTxt = (cached || r.cached) ? (cached ? "复用 30 秒内的相同查询结果" : "复用了缓存") : "";
    out.innerHTML = (cacheTxt ? `<div class="faint cp-cache" role="note">${cacheTxt}</div>` : "") + (!items.length ? `<div class="card empty cp-empty"><b>🔍</b>没找到相关的记忆。换个说法，或者把相关度调宽一点；也可以去「按人看」慢慢翻。</div>`
      : `<div class="faint cp-cnt">找到 ${r.count ?? items.length} 条${scopeTxt}${tookTxt}${r.cached && !cached ? " · 复用了缓存" : ""}</div><div class="list">${items.map((x, i) => `<button type="button" class="row cp-hit" data-hit="${i}"><div class="grow"><div class="mem-t">${esc(x.text)}</div><div class="d">${x.score != null ? `<span class="pill ac">相关度 ${Math.round(x.score * 100)}%</span> ` : ""}${x.category ? `<span class="pill">${esc(x.category)}</span> ` : ""}${(x.who || scope === MS_ALL) ? `<span class="pill" data-who="${esc(x.who?.id || "")}">${esc(whoLabel(x.who))}</span> ` : ""}${x.createdAt ? esc(fmtTime(x.createdAt)) : ""}</div></div><span class="faint">›</span></button>`).join("")}</div>`); };
  const run = async () => {
    const text = q.value.trim(); if (!text) { q.focus(); out.innerHTML = `<div class="faint cp-hint">先输入一句话再搜。</div>`; return; }
    if (go.disabled) return;
    const scope = sc.value, key = JSON.stringify([text, scope, mn.value]), hit = CP_MSCACHE.get(key);
    if (hit && Date.now() - hit.at < 30000) return draw(hit.r, scope, true);
    go.disabled = true; go.textContent = "搜索中…"; out.innerHTML = `<div class="skel" style="height:72px"></div><div class="skel" style="height:72px;margin-top:8px"></div>`;
    try { const r = await memSearch.search({ q: text, scope, minScore: +mn.value, limit: 20 }); if (!f.isConnected) return; CP_MSCACHE.set(key, { at: Date.now(), r }); draw(r, scope); }
    catch (e) {
      if (e.status === 401) return;
      if (e.code === "user_required") {
        const fallback = pickDefaultScope(scopes);
        if (sc.value === MS_ALL && fallback) sc.value = fallback;
        sc.focus();
        out.innerHTML = `<div class="card cp-err" data-err="user_required">${esc(CP_MSG.user_required)}</div>`;
        return;
      }
      const m = e.status === 429 ? CP_MSG.rate : cpMsg(e, "");
      const closed = cpClosed(e) || (notReady(e) && !e.code);
      out.innerHTML = `<div class="card cp-err" data-err="${esc(e.status === 429 ? "429" : e.code || e.status)}">${m ? `<b>${esc(closed ? "功能还没开放" : m)}</b><br>` : "<b>没搜成</b><br>"}<span class="faint">${cpRaw(e)}</span>${e.status === 429 ? "" : `<br><button type="button" class="btn cp-retry" data-x="retry">重试</button>`}${!closed && e.status !== 429 ? ` <a class="btn" href="#/memory#people">按人看</a>` : ""}</div>`;
    } finally { if (searchable) { go.disabled = false; go.textContent = "搜索"; } }
  };
  f.onsubmit = e => { e.preventDefault(); run(); };
  out.addEventListener("click", e => {
    if (e.target.closest("[data-x=retry]")) return run();
    const b = e.target.closest("[data-hit]"); if (!b) return; const x = items[+b.dataset.hit];
    const who = x.who ? whoLabel(x.who) : (x.scope ? (aliasFor(x.scope) || shortId(x.scope)) : "");
    sheet(`<h2>记忆全文</h2><p class="cp-full">${esc(x.text)}</p><dl class="kv">${x.score != null ? `<dt>相关度</dt><dd>${Math.round(x.score * 100)}%</dd>` : ""}${x.category ? `<dt>分类</dt><dd>${esc(x.category)}</dd>` : ""}${x.createdAt ? `<dt>记下时间</dt><dd>${esc(fmtTime(x.createdAt))}</dd>` : ""}${who ? `<dt>属于</dt><dd>${esc(who)}</dd>` : ""}</dl><button type="button" class="btn cp-wide" data-close>关闭</button>`, (el, close) => { el.querySelector("[data-close]").onclick = () => close(true); }, "cpmem");
  });
}

// ---- 2 系统与权限 › 白名单 ----
const cpEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function cpAllowlist(body, keep) {
  let d; try { d = await rawReq("GET", "/api/allowlist"); } catch (e) { if (e.status === 401) throw e; body.innerHTML = `<div class="card cp-err">${notReady(e) ? "白名单接口还没开放。" : "没加载出来："}<span class="faint">${cpRaw(e)}</span><br><button type="button" class="btn" data-x="reload">重试</button></div>`; body.querySelector("[data-x=reload]").onclick = () => cpAllowlist(body); return; }
  const lists = (d.lists || []).map(L => ({ ...L, orig: [...(L.items || [])], cur: keep?.[L.path] ? [...keep[L.path]] : [...(L.items || [])] }));
  const rev = d.baseHash ?? d.revision;
  let previewing = false;
  const paint1 = () => {
    body.innerHTML = `<div class="cpx" data-cp="allowlist">${cpPending(d)}<p class="faint cp-note">改完先看改动对比，确认后才保存。每一项都标了生效方式：<span class="pill cp-ap cp-im">立即</span> <span class="pill cp-ap cp-re">重载</span> <span class="pill cp-ap cp-rs">重启</span>。要重启的改动控制台不保存。</p>${keep ? `<div class="cp-note cp-kept">已重新载入。下面保留了你刚才的改动，对照后再保存。</div>` : ""}
      ${lists.map((L, i) => { const add = L.cur.filter(x => !L.orig.includes(x)).length, del = L.orig.filter(x => !L.cur.includes(x)).length, n = add + del;
        return `<div class="card cp-blk" data-li="${i}"><div class="cp-bh"><b>${esc(L.label || L.path)}</b>${cpAp(L.apply)}</div><div class="faint mono cp-path">${esc(L.path)}</div>
        <ul class="cp-items">${L.cur.map((x, j) => `<li class="${L.orig.includes(x) ? "" : "cp-new"}"><span class="mono">${esc(x)}</span><button type="button" class="iconbtn cp-x" data-del="${j}" aria-label="移除 ${esc(x)}">×</button></li>`).join("") || `<li class="faint">空的</li>`}
        ${L.orig.filter(x => !L.cur.includes(x)).map(x => `<li class="cp-gone"><s class="mono">${esc(x)}</s><button type="button" class="btn cp-undo1" data-back="${esc(x)}">放回</button></li>`).join("")}</ul>
        <form class="cp-add"><input class="input" placeholder="添加一项" aria-label="添加到 ${esc(L.label || L.path)}" autocomplete="off"><button class="btn">添加</button></form>
        <div class="savebar cp-sb" ${n ? "" : "hidden"}><span class="faint">改了 ${n} 处</span><button type="button" class="btn" data-reset>放弃修改</button><button type="button" class="btn primary" data-save ${previewing ? "disabled" : ""}>保存</button></div></div>`; }).join("") || `<div class="card empty">没有可以改的白名单。</div>`}</div>`;
  };
  paint1();
  body.onclick = async e => {
    const blk = e.target.closest("[data-li]"); if (!blk) return; const L = lists[+blk.dataset.li];
    if (e.target.closest("[data-del]")) { L.cur.splice(+e.target.closest("[data-del]").dataset.del, 1); return paint1(); }
    if (e.target.closest("[data-back]")) { L.cur.push(e.target.closest("[data-back]").dataset.back); return paint1(); }
    if (e.target.closest("[data-reset]")) { L.cur = [...L.orig]; return paint1(); }
    const save = e.target.closest("[data-save]"); if (save && !previewing) { previewing = true; save.disabled = true; try { await cpAlPreview(body, d, rev, L, lists); } finally { previewing = false; body.querySelectorAll("[data-save]").forEach(b => b.disabled = false); } }
  };
  body.onsubmit = e => { const blk = e.target.closest("[data-li]"); if (!blk) return; e.preventDefault(); const L = lists[+blk.dataset.li], inp = e.target.querySelector("input"), v = inp.value.trim(); if (!v) return; if (!L.cur.includes(v)) L.cur.push(v); paint1(); };
}
// 只发改了的那一块：changes = [{ path, items }]
async function cpAlPreview(body, d, rev, L, lists) {
  const changes = [{ path: L.path, items: [...L.cur] }];
  const keepAll = () => Object.fromEntries(lists.filter(x => !cpEq(x.cur, x.orig)).map(x => [x.path, x.cur]));
  let pv;
  try { pv = await rawReq("POST", "/api/allowlist/preview", { baseHash: rev, changes }); }
  catch (e) { return cpAlErr(e, body, keepAll()); }
  const diff = pv.diff?.length ? pv.diff : [{ path: L.path, before: L.orig, after: changes[0].items, apply: pv.apply || L.apply }];
  const restart = pv.apply === "restart" || diff.some(x => x.apply === "restart");
  sheet(`<h2>确认改动</h2><div class="faint">${esc(L.label || L.path)} · 改前 → 改后</div>
    <div class="cp-diff">${diff.map(x => { const b = x.before || [], a = x.after || [], add = a.filter(v => !b.includes(v)), del = b.filter(v => !a.includes(v)); return `<div class="cx-dg${x.apply === "restart" ? " cx-blk" : ""}"><div class="cx-dp mono">${esc(x.path)} ${cpAp(x.apply || pv.apply)}</div>${add.map(v => `<div class="cx-dl add mono">＋ ${esc(v)}</div>`).join("")}${del.map(v => `<div class="cx-dl del mono">－ ${esc(v)}</div>`).join("")}${!add.length && !del.length ? `<div class="faint">没有变化</div>` : ""}</div>`; }).join("")}</div>
    ${restart ? `<div class="cx-rr" data-blocked="restart_required">${esc(CP_MSG.restart_required)}</div><button type="button" class="btn cp-wide" data-copy>复制改动</button>` : ""}
    ${pv.blockedWindow ? `<div class="cx-rr" data-blocked="quiet_window">${esc(CP_MSG.quiet_window)}</div>` : ""}
    <div class="cp-btns"><button type="button" class="btn" data-no>再想想</button><button type="button" class="btn primary" data-yes ${restart || pv.blockedWindow ? "disabled" : ""}>确认保存</button></div>`, (el, close) => {
    el.querySelector("[data-no]").onclick = () => close(true);
    el.querySelector("[data-copy]")?.addEventListener("click", () => copyText(diff.map(x => `${x.path}\n- ${(x.before || []).join(", ")}\n+ ${(x.after || []).join(", ")}`).join("\n")));
    el.querySelector("[data-yes]").onclick = async ev => { const b = ev.currentTarget; b.disabled = true;
      try { const r = await rawReq("POST", "/api/allowlist/apply", { baseHash: rev, changes, confirm: true }); close(true); const later = !cpEq(L.cur, changes[0].items); toast(later ? "已保存提交的改动，后续修改仍未保存" : "已保存"); await cpAllowlist(body, Object.fromEntries(lists.filter(x => x === L ? later : !cpEq(x.cur, x.orig)).map(x => [x.path, [...x.cur]]))); body.querySelector(`[data-li="${lists.indexOf(L)}"] .cp-bh`)?.insertAdjacentHTML("beforeend", `<span class="cp-ok" role="status">已保存</span>`); if (r?.pendingRestart) cpWarnPend(); }
      catch (e) { close(true); cpAlErr(e, body, keepAll()); } };
  }, "cpaldiff");
}
const cpWarnPend = () => toast("有改动等重启后生效（需管理员批准）");
async function cpAlErr(e, body, keep) {
  if (e.status === 401) return;
  if (e.status === 409 && e.code === "restart_required") return confirmDialog({ title: "没有保存", body: `<div class="cx-rr" data-blocked="restart_required">${esc(CP_MSG.restart_required)}</div>`, ok: "知道了" });
  // not_whitelisted：新后端 403、旧后端 409，同一个 blockedPaths/diff 界面
  if ((e.status === 403 || e.status === 409) && e.code === "not_whitelisted") return cxBlocked("not_whitelisted", e.data || e);
  // quiet_window：新后端 423，旧 409，只看 code
  if (e.code === "quiet_window") return confirmDialog({ title: "现在不能改", body: `<div class="cx-rr" data-blocked="quiet_window">${esc(CP_MSG.quiet_window)}</div>`, ok: "知道了" });
  if (cpStale(e)) { if (await confirmDialog({ title: "别处刚改过", body: esc(CP_MSG.stale) + "<br>重新载入后会保留你的改动，方便对照。", ok: "重新载入" })) await cpAllowlist(body, keep); return; }
  toast(cpMsg(e));
}


// ---- 2b 系统与权限 › 常用配置 ----
const CP_ENUM = { off: "关", minimal: "极少", low: "低", medium: "中", high: "高", xhigh: "很高", adaptive: "自适应", max: "最高", ultra: "极限", allow: "允许", disallow: "不允许", automatic: "自动回复", message_tool: "只用消息工具" };
const cpEnumLabel = v => CP_ENUM[v] ?? String(v);
const cpValTxt = (f, v) => v == null ? "没设（网关默认）" : f.type === "boolean" ? (v ? "开" : "关") : f.type === "enum" ? cpEnumLabel(v) : String(v);
const cpApplyPill = (apply, label) => apply === "restart" ? `<span class="pill cp-ap cp-rs">${esc(label || "要重启网关（控制台不保存）")}</span>` : apply === "reload" ? `<span class="pill cp-ap cp-re">${esc(label || "网关热重载，不重启")}</span>` : `<span class="pill cp-ap cp-im">${esc(label || "保存即生效")}</span>`;
function cpFieldCtrl(f, cur, dirty) {
  const dis = f.editable === false ? "disabled" : "";
  const hl = dirty ? " cp-dirty" : "";
  if (f.type === "boolean") return `<label class="switchrow cp-sw${hl}"><span class="switch"><input type="checkbox" data-path="${esc(f.path)}" ${cur ? "checked" : ""} ${dis}><i></i></span><span>${cur ? "开" : "关"}</span></label>`;
  if (f.type === "enum") return `<select class="select${hl}" data-path="${esc(f.path)}" ${dis}>${(f.enum || []).map(v => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(cpEnumLabel(v))}</option>`).join("")}</select>`;
  if (f.type === "int") return `<input class="input${hl}" data-path="${esc(f.path)}" inputmode="numeric" value="${esc(cur ?? "")}" ${dis} autocomplete="off">`;
  if (f.type === "timezone") {
    let opts = "";
    try { opts = (Intl.supportedValuesOf("timeZone") || []).map(z => `<option value="${esc(z)}">`).join(""); } catch {}
    return `<input class="input${hl}" data-path="${esc(f.path)}" list="cp-tzs" value="${esc(cur ?? "")}" ${dis} autocomplete="off"><datalist id="cp-tzs">${opts}</datalist>`;
  }
  return `<input class="input${hl}" data-path="${esc(f.path)}" value="${esc(cur ?? "")}" ${dis} autocomplete="off">`;
}
function cpParseField(f, raw) {
  if (f.type === "boolean") return raw;
  if (f.type === "int") {
    if (raw === "" || raw == null) return { error: "请填一个整数。" };
    const n = Number(raw);
    if (!Number.isInteger(n)) return { error: "请输入整数。" };
    const min = f.min ?? (f.path.includes("timeout") ? 10 : 0), max = f.max ?? (f.path.includes("timeout") ? 900 : 200);
    if (n < min || n > max) return { error: `请输入 ${min}–${max} 的整数。` };
    return n;
  }
  if (f.type === "duration") {
    const s = String(raw || "").trim();
    if (!/^\d+(s|m|h)$/.test(s)) return { error: "请用 25m / 1h / 90s 这种格式。" };
    const m = /^(\d+)(s|m|h)$/.exec(s), n = +m[1], sec = m[2] === "h" ? n * 3600 : m[2] === "m" ? n * 60 : n;
    if (sec < 60 || sec > 86400) return { error: "心跳间隔要在 1 分钟到 24 小时之间。" };
    return s;
  }
  if (f.type === "timezone") {
    const s = String(raw || "").trim();
    try { new Intl.DateTimeFormat("en", { timeZone: s }); return s; } catch { return { error: "时区不认识。" }; }
  }
  return raw;
}
async function cpSettings(body, keep) {
  await ensureFeatures().catch(() => {});
  let d;
  try { d = await rawReq("GET", "/api/config-fields"); }
  catch (e) {
    if (e.status === 401) throw e;
    body.innerHTML = cpClosed(e) || notReady(e) ? cpClosedCard() : `<div class="card cp-err">没加载出来：<span class="faint">${cpRaw(e)}</span><br><button type="button" class="btn" data-x="reload">重试</button></div>`;
    body.querySelector("[data-x=reload]")?.addEventListener("click", () => cpSettings(body, keep));
    return;
  }
  const fields = (d.fields || []).map(f => ({ ...f, orig: f.value, cur: keep && Object.prototype.hasOwnProperty.call(keep, f.path) ? keep[f.path] : f.value, err: "", _serverChanged: keep && Object.prototype.hasOwnProperty.call(keep, "__changed__" + f.path) ? keep["__changed__" + f.path] : undefined }));
  const byGroup = [];
  for (const f of fields) { const g = byGroup.find(x => x.name === f.group) || (byGroup.push({ name: f.group || "其他" }), byGroup.at(-1)); g.fields ? g.fields.push(f) : (g.fields = [f]); }
  for(const f of fields)if(keep&&Object.hasOwn(keep,f.path)){
    const parsed=cpParseField(f,f.cur);
    f.err=parsed?.error||"";
    if(!f.err)f.cur=parsed;
  }
  const changedField=f=>!!f.err||JSON.stringify(f.cur)!==JSON.stringify(f.orig);
  const dirtyOf=g=>g.fields.filter(changedField);
  const beforeNote=(f,dirty)=>{
    const original=dirty?"原来："+cpValTxt(f,f.isSet===false&&f.orig===f.value?null:f.orig):"";
    const changed=f._serverChanged!==undefined?"刚被别处改成了 "+cpValTxt(f,f._serverChanged):"";
    const text=[original,changed].filter(Boolean).join(" · ");
    return text?`<div class="faint cp-was">${esc(text)}</div>`:"";
  };
  const paint = () => {
    body.innerHTML = `<div class="cpx" data-cp="settings">${cpQuietBar()}${cpPending(d)}<p class="faint cp-note">一共 ${(d.fields || []).length} 项。每组单独保存：先看改动对比，确认后才写，只发你改过的项。每项都标了生效方式。</p>${keep ? `<div class="cp-note cp-kept">已重新载入。下面保留了你刚才的改动，对照后再保存。</div>` : ""}
      ${byGroup.map((g, gi) => { const dirty = dirtyOf(g);
        return `<div class="card cp-blk" data-gi="${gi}"><div class="cp-bh"><b>${esc(g.name)}</b></div>
          ${g.fields.map((f, fi) => { const dirtyF=changedField(f);
            return `<div class="cp-field" data-fi="${fi}"><div class="cp-fh"><span class="cp-flabel">${esc(f.label)}</span>${cpApplyPill(f.apply, f.applyLabel)}${f.editable === false ? "<span>🔒</span>" : ""}</div>
              <div class="faint mono cp-path">${esc(f.path)}</div>
              ${cpFieldCtrl(f, f.cur, dirtyF)}
              ${beforeNote(f,dirtyF)}
              <div class="faint cp-fx">${esc(f.effect || "")}${f.isSet === false && !dirtyF ? " · 当前没设，用网关默认值" : ""}</div>
              ${f.err ? `<div class="cp-ferr" role="alert">${esc(f.err)}</div>` : ""}</div>`; }).join("")}
          <div class="savebar cp-sb" ${dirty.length ? "" : "hidden"}><span class="faint">「${esc(g.name)}」改了 ${dirty.length} 项</span><button type="button" class="btn" data-reset>放弃修改</button><button type="button" class="btn primary" data-preview ${g.fields.some(f=>f.err)?"disabled":""}>预览改动</button></div></div>`; }).join("")}
      ${(d.excluded || []).length ? `<div class="card cp-excl"><b>这些在这里不能改</b>${(d.excluded || []).map(x => `<div class="faint" style="margin-top:6px"><span class="mono">${esc(x.path)}</span> · ${esc(x.reason || "")}</div>`).join("")}<a class="btn" href="#/models#manage" style="margin-top:10px">去模型管理</a></div>` : ""}</div>`;
  };
  paint();
const readCtrl = (f, el) => f.type === "boolean" ? !!el.checked : el.value;
  // Keep partially typed values in the mounted control until the owner accepts or resets them.
  body.onchange=body.oninput=e=>{
    const ctrl=e.target.closest("[data-path]"),blk=ctrl?.closest("[data-gi]"),row=ctrl?.closest(".cp-field");
    if(!row||!blk||ctrl.disabled)return;
    const group=byGroup[+blk.dataset.gi],f=group?.fields[+row.dataset.fi];
    if(!f||f.path!==ctrl.dataset.path||f.editable===false)return;
    f.cur=readCtrl(f,ctrl);
    const parsed=cpParseField(f,f.cur);
    f.err=parsed?.error||"";
    if(!f.err)f.cur=parsed;
    const different=changedField(f),dirty=dirtyOf(group);
    const shell=ctrl.closest(".cp-sw")||ctrl;
    shell.classList.toggle("cp-dirty",different);
    if(f.type==="boolean")shell.lastElementChild.textContent=f.cur?"开":"关";
    ctrl.setAttribute("aria-invalid",String(!!f.err));
    const hint=row.querySelector(".cp-fx");
    row.querySelector(".cp-was")?.remove();
    hint.insertAdjacentHTML("beforebegin",beforeNote(f,different));
    hint.textContent=(f.effect||"")+(f.isSet===false&&!different?" · 当前没设，用网关默认值":"");
    let alert=row.querySelector(".cp-ferr");
    if(!f.err)alert?.remove();
    else{
      if(!alert){alert=document.createElement("div");alert.className="cp-ferr";alert.setAttribute("role","alert");row.append(alert)}
      if(alert.textContent!==f.err)alert.textContent=f.err;
    }
    const bar=blk.querySelector(".cp-sb");
    bar.hidden=!dirty.length;
    bar.querySelector(".faint").textContent=`「${group.name}」改了 ${dirty.length} 项`;
    bar.querySelector("[data-preview]").disabled=group.fields.some(f=>!!f.err);
  };
  body.onclick = async e => {
    if (e.target.closest("[data-x=reload]")) return cpSettings(body, keep);
    const blk = e.target.closest("[data-gi]"); if (!blk) return;
    const g = byGroup[+blk.dataset.gi];
    if (e.target.closest("[data-reset]")) { g.fields.forEach(f => { f.cur = f.orig; f.err = ""; }); return paint(); }
    if (!e.target.closest("[data-preview]") || g.fields.some(f=>!!f.err)) return;
    for (const f of g.fields) {
      if(f.editable===false||!changedField(f))continue;
      const ctrl = body.querySelector(`[data-path="${CSS.escape(f.path)}"]`);
      if (ctrl) { const v = cpParseField(f, readCtrl(f, ctrl)); if (v && typeof v === "object" && v.error) { f.err = v.error; paint(); return toast(v.error); } f.cur = v; f.err = ""; }
    }
    const dirty = dirtyOf(g); if (!dirty.length) return toast("没有变化");
    const changes = dirty.map(f => ({ path: f.path, value: f.cur }));
    let pv;
    try { pv = await rawReq("POST", "/api/config-fields/preview", { baseHash: d.baseHash, changes }); }
    catch (err) { return cpSettingsErr(err, body, Object.fromEntries(fields.filter(changedField).map(f => [f.path, f.cur]))); }
    const diff = pv.diff || [];
    const restart = pv.restartRequired || pv.apply === "restart" || diff.some(x => x.apply === "restart");
    const blocked = !pv.canApply || pv.blockedWindow || restart || !pv.changed;
    sheet(`<h2>确认改动 · ${esc(g.name)}</h2>
      <div class="cp-diff">${diff.map(x => `<div class="cx-dg${x.apply === "restart" ? " cx-blk" : ""}"><div class="cx-dp">${esc(x.label || x.path)} ${cpApplyPill(x.apply, x.applyLabel)}</div><div><s>${esc(cpValTxt({ type: fields.find(f => f.path === x.path)?.type }, x.before))}</s> → <b>${esc(cpValTxt({ type: fields.find(f => f.path === x.path)?.type }, x.after))}</b></div><div class="faint">${esc(x.effect || "")}</div></div>`).join("") || `<div class="faint">没有变化</div>`}</div>
      ${restart ? `<div class="cx-rr" data-blocked="restart_required">${esc(CP_MSG.restart_required)}</div>` : ""}
      ${pv.blockedWindow ? `<div class="cx-rr" data-blocked="quiet_window">${esc(cpMsg({ code: "quiet_window", data: pv }))}</div>` : ""}
      ${!pv.changed ? `<div class="faint">没有变化</div>` : ""}
      <div class="cp-btns"><button type="button" class="btn" data-no>再想想</button>${pv.changed ? `<button type="button" class="btn primary" data-yes ${blocked ? "disabled" : ""}>确认保存</button>` : ""}</div>`, (el, close) => {
      el.querySelector("[data-no]").onclick = () => close(true);
      el.querySelector("[data-yes]")?.addEventListener("click", async ev => {
        const b = ev.currentTarget; if (b.disabled) return; b.disabled = true;
        try {
          const r = await rawReq("POST", "/api/config-fields/apply", { baseHash: d.baseHash, changes, confirm: true });
          close(true); toast(r?.changed === false ? "没有变化" : `已保存 · ${r?.applyLabel || pv.applyLabel || ""}`.trim());
          if (r?.pendingRestart) cpWarnPend();
          const later = Object.fromEntries(fields.filter(f => !changes.some(c => c.path === f.path) && changedField(f)).map(f => [f.path, f.cur]));
          await cpSettings(body, Object.keys(later).length ? later : undefined);
        } catch (err) { close(true); cpSettingsErr(err, body, Object.fromEntries(fields.filter(changedField).map(f => [f.path, f.cur]))); }
      });
    }, "cpsetdiff");
  };
}
async function cpSettingsErr(e, body, keep) {
  if (e.status === 401) return;
  if (e.status === 409 && e.code === "restart_required") return confirmDialog({ title: "没有保存", body: `<div class="cx-rr">${esc(CP_MSG.restart_required)}</div>`, ok: "知道了" });
  if ((e.status === 403 || e.status === 409) && e.code === "not_whitelisted") return confirmDialog({ title: "不能改", body: esc(CP_MSG.not_whitelisted), ok: "知道了" });
  if (e.code === "quiet_window") return confirmDialog({ title: "现在不能改", body: esc(cpMsg(e)), ok: "知道了" });
  if (cpStale(e)) {
    if (await confirmDialog({ title: "别处刚改过", body: esc(CP_MSG.baseHash_mismatch) + "<br>重新载入后会保留你的改动，方便对照。", ok: "重新载入" })) {
      let fresh; try { fresh = await rawReq("GET", "/api/config-fields"); } catch (x) { return toast(cpMsg(x)); }
      const next = {};
      for (const [path, val] of Object.entries(keep || {})) {
        const nf = (fresh.fields || []).find(f => f.path === path);
        next[path] = val;
        if (nf && JSON.stringify(nf.value) !== JSON.stringify(val)) { /* mark in keep via side channel */ next["__changed__" + path] = nf.value; }
      }
      await cpSettings(body, next);
    }
    return;
  }
  if (e.code === "invalid_value" || e.code === "gateway_rejected") {
    const path = e.data?.path; toast(e.message || cpMsg(e));
    if (path) { const row = body.querySelector(`[data-path="${CSS.escape(path)}"]`)?.closest(".cp-field"); if (row) row.insertAdjacentHTML("beforeend", `<div class="cp-ferr" role="alert">${esc(e.message || cpMsg(e))}</div>`); }
    return;
  }
  toast(cpMsg(e));
}

// ---- 3 系统与权限 › 密钥 ----
const cpSecretWarning = r => r?.warning && confirmDialog({ title: "密钥库已更新", body: esc(scrub(typeof r.warning === "string" ? r.warning : r.warning.message || "运行时刷新尚未确认，请检查当前状态。")), ok: "知道了" });
const CP_SHADOW = new Set(["FISH_API_KEY", "QIANFAN_API_KEY", "QIANFAN_AK", "QIANFAN_SK", "DEEPSEEK_API_KEY"]);
const cpSlotStorage = s => ({ "fish-env-file": "Fish 独立文件", "openclaw-env-file": "网关环境文件", "model-auth-profile": "模型账号" }[s] || s || "未知位置");
async function cpSecrets(body) {
  await ensureFeatures().catch(() => {});
  const canWrite = cpOn("secretWrite");
  let d, slots = null;
  try { d = await rawReq("GET", "/api/secrets"); }
  catch (e) { if (e.status === 401) throw e; body.innerHTML = cpClosed(e) || notReady(e) ? cpClosedCard() : `<div class="card cp-err">${notReady(e) ? "密钥接口还没开放。" : "没加载出来："}<span class="faint">${cpRaw(e)}</span><br><button type="button" class="btn" data-x="reload">重试</button></div>`; body.querySelector("[data-x=reload]").onclick = () => cpSecrets(body); return; }
  try { slots = await rawReq("GET", "/api/secrets/slots"); } catch (e) { if (e.status === 401) throw e; if (!cpClosed(e)) slots = { __err: e }; else slots = null; }
  const list = d.secrets || [];
  const slotRows = (slots && slots.slots) ? slots.slots.map(s => {
    const present = s.present === true ? `<span class="pill ok">已设置</span>` : s.present === false ? `<span class="pill warn">没设置</span>` : `<span class="pill">查不到</span>`;
    const write = s.writable === false ? `<div class="faint">🔒 在服务器文件里，控制台只看不改</div>` : s.writeVia && /models/.test(s.writeVia || "") ? `<a class="btn" href="#/models#manage">去模型管理</a>` : "";
    return `<div class="row cp-slot"><div class="grow"><div class="t">${esc(s.label || s.name)} <span class="faint mono">${esc(s.name)}</span></div><div class="d">${present} · ${esc(cpSlotStorage(s.storage))}${s.usedBy?.length ? " · 在用：" + esc((s.usedBy || []).join("、")) : ""}</div>${s.note ? `<div class="faint cp-fx">${esc(s.note)}</div>` : ""}${write}</div></div>`;
  }).join("") : "";
  body.innerHTML = `<div class="cpx" data-cp="secrets">${cpQuietBar()}${cpPending(d)}
    ${slots && slots.slots ? `<div class="card cp-slots" data-cp="secret-slots"><div class="cp-bh"><b>常用密钥放在哪</b></div>${slotRows || `<div class="faint">没有说明。</div>`}</div>` : ""}
    <p class="faint cp-note">这里永远不显示密钥内容。改完立即保存，是否需重载取决于使用它的组件。旧值不留底。${canWrite ? "" : ""}</p>
    ${canWrite ? "" : `<div class="cp-note cp-kept" data-cp="secret-write-off">这里暂时只能看：新增、替换和清除还没开放。</div>`}
    ${canWrite ? `<button type="button" class="btn" data-new-secret>新增密钥</button>` : ""}
    ${list.length ? `<div class="list">${list.map((s, i) => `<div class="row cp-sec" data-si="${i}"><div class="grow"><div class="t mono">${esc(s.name)}</div><div class="d">${s.set !== false ? `<span class="pill ok">已设置</span>` : `<span class="pill warn">未设置</span>`}${s.updatedAt ? " · 更新于 " + esc(fmtTime(s.updatedAt)) : ""}${s.usedBy?.length ? " · 在用：" + esc(s.usedBy.join("、")) : ""}</div></div>
      ${canWrite ? `<div class="cp-acts"><button type="button" class="btn" data-set>${s.set !== false ? "替换" : "设置"}</button>${s.set !== false && !s.usedBy?.length ? `<button type="button" class="btn danger" data-clear>清除</button>` : ""}</div>` : ""}</div>`).join("")}</div>` : `<div class="card empty">还没有密钥。</div>`}</div>`;
  body.onclick = async e => {
    if (e.target.closest("[data-x=reload]")) return cpSecrets(body);
    if (!canWrite) return;
    const isNew = !!e.target.closest("[data-new-secret]"), row = e.target.closest("[data-si]"); if (!isNew && !row) return; const s = isNew ? { set: false } : list[+row.dataset.si];
    if (isNew || e.target.closest("[data-set]")) return sheet(`<h2>${isNew ? "新增" : s.set !== false ? "替换" : "设置"}密钥</h2>${isNew ? "" : `<div class="mono faint">${esc(s.name)}</div>`}<form class="cp-secf" autocomplete="off">
      ${isNew ? `<label class="field"><span>名称</span><input class="input mono" name="n" maxlength="64" pattern="[A-Z][A-Z0-9_]{1,63}" placeholder="例如 SERVICE_API_KEY" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label><p class="faint cp-note">2–64 位，以大写字母开头，只能含大写字母、数字和下划线。</p><div class="cp-shadow" hidden></div>` : ""}
      <label class="field"><span>新的值（只写不读）</span><input class="input" type="password" name="v" maxlength="8192" autocomplete="new-password" autocapitalize="off" spellcheck="false" data-lpignore="true" required></label>
      <p class="faint cp-note">保存后写入密钥库，是否需重载取决于使用它的组件。旧值不留底，没法撤回到旧值。</p>
      ${isNew ? "" : ""}
      <div class="cp-btns"><button type="button" class="btn" data-no>取消</button><button class="btn primary" data-go>${isNew ? "保存" : "保存"}</button></div></form>`, (el, close) => {
      const f = el.querySelector("form"), inp = f.v, warn = el.querySelector(".cp-shadow");
      const checkShadow = () => {
        if (!isNew || !warn) return false;
        const name = (f.elements.namedItem("n").value || "").trim().toUpperCase();
        const hit = (slots?.slots || []).find(x => x.writable === false && String(x.name).toUpperCase() === name) || (CP_SHADOW.has(name) ? { name, label: name } : null);
        if (hit) { warn.hidden = false; warn.className = "cp-pend cp-shadow"; warn.textContent = `${hit.label || hit.name} 读的是独立文件里的 key，在这里新建同名密钥它不会用到。后端也会拒绝创建。`; return true; }
        warn.hidden = true; return false;
      };
      if (isNew) f.elements.namedItem("n").oninput = checkShadow;
      el.querySelector("[data-no]").onclick = () => { inp.value = ""; close(true); };
      f.onsubmit = async ev => { ev.preventDefault(); const b = f.querySelector("[data-go]"); if (b.disabled) return; const name = isNew ? f.elements.namedItem("n").value.trim() : s.name, value = inp.value;
        if (isNew && !/^[A-Z][A-Z0-9_]{1,63}$/.test(name)) { toast("名称要用 2–64 位大写字母、数字或下划线，并以字母开头。"); return f.elements.namedItem("n").focus(); }
        if (isNew && list.some(x => x.name === name)) { toast("这个名称已存在，请在列表里替换。"); return f.elements.namedItem("n").focus(); }
        if (isNew && (CP_SHADOW.has(name.toUpperCase()) || (slots?.slots || []).some(x => x.writable === false && String(x.name).toUpperCase() === name.toUpperCase()))) { checkShadow(); toast(CP_MSG.shadow_slot); return; }
        if (!isNew && !await confirmDialog({ title: "确认替换？", body: "旧值不留底，替换后没法换回旧的。", ok: "替换", danger: true })) return;
        if (!value.trim()) return inp.focus(); inp.value = ""; b.disabled = true;
        try { const r = await rawReq("POST", "/api/secrets/set", { name, value, confirm: true }); close(true); toast("已保存"); await cpSecrets(body); await cpSecretWarning(r); }
        catch (x) { b.disabled = false; if (x.status === 401) return; toast(cpMsg(x)); } };
    }, "cpsecset");
    if (e.target.closest("[data-clear]")) {
      if (!await confirmDialog({ title: `清除 ${s.name}？`, body: "清掉就找不回来了。", ok: "清除", danger: true, typeText: s.name })) return;
      try { const r = await rawReq("POST", "/api/secrets/clear", { name: s.name, confirm: true }); toast("已清除"); await cpSecrets(body); await cpSecretWarning(r); }
      catch (x) { if (x.status === 401) return; if (x.code === "in_use") { const ub = x.data?.usedBy || []; return confirmDialog({ title: "还在用", body: esc(CP_MSG.in_use) + (ub.length ? "<br>在用：" + esc(ub.join("、")) : ""), ok: "知道了" }); } toast(cpMsg(x)); }
    }
  };
}

// ================= v3：一个主题一页（更多 → 主题页，最多两层） =================
const OLDV = { ...VIEWS };
function skyLink(body,opinions=false) {
  if (!hidden("sky")) body.innerHTML = skyEntry(opinions);
}
function skyEntry(opinions=false) {
  return `<a href="#/sky${opinions?"/opinions":""}" class="ms-entry">${ic("sparkle")}<span><b>${opinions?"独立观点":"记忆星空"}</b><small>${opinions?"看看她的喜好是怎么改变的":"沿着星光翻看回忆和观点"}</small></span>${ic("chev")}</a>`;
}
function v3WritePlace(href, push=false) {
  const original=history.state||{};
  const usedSheet=original.sheet && !document.querySelector("[data-v3sheet]");
  const go=push && href!==location.hash;
  if(go){
    const next={inTopic:true};
    if(usedSheet) history.replaceState(next,"",href);
    else history.pushState(next,"",href);
    v3stamp();
  } else if(location.hash!==href) {
    const keep={...original};
    if(!document.querySelector("[data-v3sheet]"))delete keep.sheet;
    history.replaceState(keep,"",href);
  }
  v3pageHash=location.hash;
}
function personaOpenOnly(el,keep){
  if(el?.dataset.t!=="persona")return;
  for(const item of el.querySelectorAll("details.v3sec[open]"))if(item!==keep)item.open=false;
}
function personaHome(push) {
  if(V3?.k!=="persona"||!V3.el.isConnected)return;
  const owner=V3;
  v3UserIntent();owner.nav=null;owner.lastSec="";
  personaOpenOnly(owner.el,null);
  v3WritePlace("#/persona",push);
  v3mark("");v3GroupReturn(owner.el,owner.k);
  renderChrome();
  window.scrollTo(0,0);
}
function watchPersonaDrafts(el,view,T) {
  const tray=el.querySelector("[data-persona-pending]");
  let stamp="";
  const update=()=>{
    if(!el.isConnected)return;
    const dirty=[];
    for(const sec of el.querySelectorAll("details.v3sec")){
      const changed=!!sec.querySelector('.savebar:not([hidden]),[aria-invalid="true"]');
      const item=sec.dataset.sec;
      if(sec.hasAttribute("data-has-draft")!==changed)sec.toggleAttribute("data-has-draft",changed);
      const chip=el.querySelector('[data-v3chip="'+item+'"]');
      if(chip&&chip.hasAttribute("data-has-draft")!==changed)chip.toggleAttribute("data-has-draft",changed);
      if(changed&&!sec.open)dirty.push(item);
    }
    const key=dirty.join(" ");
    if(key===stamp)return;
    stamp=key;
    tray.hidden=!dirty.length;
    tray.innerHTML=dirty.length?`<span>还有改动未保存</span>${dirty.map(id=>{
      const label=T.secs.find(t=>t.id===id)?.title||id;
      return `<a href="#/persona#${esc(id)}">${esc(label)} ${ic("chev")}</a>`;
    }).join("")}`:"";
  };
  const observer=new MutationObserver(update);
  observer.observe(el,{attributes:true,attributeFilter:["hidden","open","aria-invalid"],subtree:true,childList:true});
  const release=view._releaseNav;
  view._releaseNav=()=>{observer.disconnect();release?.()};
  update();
}
// A link may arrive before the lab is mounted, or after a retry. Let the current
// navigation own exactly one request. A timer must never re-open a dismissed sheet.
function v3ResolveLab(owner,body,nav) {
  if(!body?._labNavigate || !nav || nav!==owner.nav || V3!==owner ||
    owner.pin!=="conversation-lab" || !body.isConnected || nav.resolved===body)return;
  const to=nav.lab;
  if(!to)return;
  if(to.openPicker){
    const anchor=body.querySelector('[data-ql="groups"]');
    if(anchor){
      const delta=anchor.getBoundingClientRect().top-owner.el.querySelector(".v3head").getBoundingClientRect().bottom;
      scrollTo({top:Math.max(0,scrollY+delta-86),behavior:"instant"});
      anchor.focus({preventScroll:true});
    }
  }
  const control=body._labNavigate(to);
  if(control===false){
    if(body.querySelector('[aria-invalid="true"]')) {
      v3WritePlace(nav.origin||"#/persona#conversation-lab");
      owner.pin=null;
    }
    return;
  }
  if(control?.isConnected){nav.resolved=body;nav.node=control;}
}
async function v3ConversationLab(body) {
  const owner=V3;
  const { mountConversationLab } = await import("./conversation-lab.js?v=2026.12.29");
  if (owner!==V3||!body.isConnected)return;
  const onReady=()=>{
    if(owner!==V3||!body.isConnected)return;
    const nav=owner.nav;
    if(nav?.id==="conversation-lab"&&owner.pin===nav.id)nav.align?.("auto");
  };
  const onFeature=key=>{
    if(owner!==V3 || !body.isConnected || !body.closest("details.v3sec")?.open)return;
    if(key&&!Object.hasOwn(LAB_BEHAVIORS,key))return;
    v3UserIntent();owner.nav=null;
    v3mark("conversation-lab");
    v3WritePlace("#/persona#conversation-lab"+(key?"/"+key:""));
    v3GroupReturn(owner.el,owner.k);
  };
  await mountConversationLab(body,{request:rawReq,toast,confirmDialog,sheet,onFeature,onReady,restore:deskSix.visiting().restore});
}
const V3T = [
  ["persona", "性格与对话", "people", "聊天、主动搭话与相处方式", [
    ["opinions", "独立观点", { fn: b => skyLink(b,true) }, "星野自己的喜好和变化"],
    ["files", "人设文件", { v: "files", s: "" }, "人设、说话风格"], ["humanlike", "拟人化", { v: "humanlike", s: "" }, "追问、主见、口癖、护短…"],
    ["conversation-lab", "拟人化实验室", { fn: v3ConversationLab }, "QQ 接话、情绪和相处方式"], ["proactive", "主动搭话", { fn: v4Proactive }, "群聊冷场与私聊主动消息"], ["tech", "技术模式", { fn: v3Tech }, "关键词、保持时间与玩梗限制"],
    ["followups", "待追问", { v: "humanlike", s: "followups" }, "过几天要问的事"], ["fun", "小脾气", { v: "fun", s: "" }, "记仇、群梗、吃醋和词典提示"], ["grudges", "记仇本", { v: "fun", s: "grudges" }, ""], ["gags", "群梗", { v: "fun", s: "gags" }, ""], ["lexicon", "黑话词典", { v: "fun", s: "lexicon" }, "告诉星野群里的词是什么意思"],
    ["play", "玩梗", { fn: v3Play }, "默认都关"], ["backup", "性格备份", { v: "fun", s: "trash" }, "小脾气和拟人化的备份"]]],
  ["voice", "语音与音色", "voice", "发送时机、合成参数与音色库", [
    ["rules", "发语音规则", { fn: v3VoiceRules }, "概率、冷却、上限、静默、按群"], ["tts", "语音合成", { fn: b => voiceTtsView(b) }, "Fish 合成、音色、情绪标记"], ["voices", "音色库", { fn: b => voicesView(b) }, "试听、添加、删除、维护"]]],
  ["stickers", "表情", "smile", "表情库 · 生成 · 参数 · 形象与分类", [
    ["list", "表情库", { v: "stickers", s: "" }, ""], ["gen", "生成", { v: "stickers", s: "gen" }, ""], ["params", "发表情参数", { v: "stickers", s: "params" }, "概率、冷却、按群"], ["manifest", "形象与分类", { v: "stickers", s: "manifest" }, ""], ["trash", "回收目录", { v: "stickers", s: "trash" }, ""]]],
  ["memory", "记忆", "brain", "按人看 · 搜索记忆库 · 记错的 · 文件 · 备份", [
    ["sky", "记忆星空", { fn: b => skyLink(b) }, "按话题、人物和来源翻阅"],
    ["people", "按人看", { v: "memory", s: "" }, ""], ["search", "搜索记忆库", { fn: b => memoryLookup(b) }, "关键词 · 语义搜索"], ["flags", "记错的", { v: "memory", s: "flags" }, ""], ["files", "记忆文件", { v: "memory", s: "files" }, "只能看"], ["backups", "删除备份", { v: "memory", s: "backups" }, ""]]],
  ["groups", "群聊", "group", "按群设置、群报与互动统计", [
    ["digest", "群报与投递", { v: "digest", s: "" }, "定时生成、发送范围与最近投递"], ["stats", "互动统计", { v: "interactions", s: "" }, ""], ["overview", "各群一览", { fn: v4Overview }, "点群内的标签，直接调整对应设置"]]],
  ["abilities", "能力与任务", "plug", "插件与技能 · 插件中心 · 工具 · 定时任务", [
    ["plugins", "插件与技能", { v: "plugins", s: "" }, ""], ["plugin-center", "插件中心", { fn: body => pluginCenter(body, { rawReq, sheet, confirmDialog, toast, md, cpOn, cpPluginToggle }) }, "原生插件 · 配置与变更预览"], ["tools", "工具与扩展", { v: "tools", s: "" }, ""], ["cron", "定时任务", { v: "cron", s: "" }, ""]]],
  ["access","权限与密钥","shield","审批、配对、白名单和密钥",[
    ["approvals","审批与配对",{v:"approvals",s:""},"待确认的操作和设备"],
    ["allowlist","白名单",{fn:b=>cpAllowlist(b)},"检查和调整允许范围"],
    ["secrets","密钥",{fn:b=>cpSecrets(b)},"检查是否已设置或更新密钥"]]],
  ["system","网关配置","gear","修改常用项或查看完整配置",[
    ["settings","常用配置",{fn:b=>cpSettings(b)},"预览变更后再保存"],
    ["config","完整配置（只读）",{v:"config",s:""},"查看已隐藏敏感信息的配置树"]]],
];
const V4HUE = { persona: 14, voice: 172, stickers: 38, memory: 268, groups: 214, abilities: 140, access:225, system: 225 };
const V3G = [["她怎么表达", ["persona", "voice", "stickers"]], ["她知道什么、在哪里", ["memory", "groups"]], ["后台", ["abilities","access","system"]]];
const TOPIC = Object.fromEntries(V3T.map(([k, t, i, d, secs]) => [k, { k, t, i, d, secs: secs.map(([id, title, src, sum]) => ({ id, title, src, sum })) }]));
// 侧栏/搜索/标题：底部导航页 + 主题页
{ const keep = ROUTES.filter(r => TABS0.includes(r[0]) || ["logs","cli"].includes(r[0])); keep.splice(1, 0, ["hoshino","星野日常","paw"], ["links","渠道与线路","channel"], ["nook", "星野の小窝", "paw"], ["companion","星野电话与自拍","mic"], ["sky","记忆星空","sparkle"]); ROUTES.length = 0; ROUTES.push(...keep, ...V3T.map(([k, t, i]) => [k, t, i])); }

// 旧路由 → 新锚点（d = 详情，用底部弹层打开）
function v3alias(name, rest) {
  const [a, ...b] = (rest || "").split("/"); const tail = b.join("/");
  const M = {
    humanlike: () => ({ "": ["persona", "humanlike"], followups: ["persona", "followups"], voice: ["voice", "tts"], voices: ["voice", "voices"] })[rest || ""],
    fun: () => ({ "": ["persona", "fun"], grudges: ["persona", "grudges"], gags: ["persona", "gags"], lexicon: ["persona", "lexicon"], trash: ["persona", "backup"] })[rest || ""],
    files: () => rest ? ["persona", "files", { file: rest }] : ["persona", "files"],
    stickers: () => ({ gen: ["stickers", "gen"], params: ["stickers", "params"], manifest: ["stickers", "manifest"], trash: ["stickers", "trash"] })[rest],
    memory: () => a === "s" ? ["memory", "people", { v: "memory", s: rest, t: "这个人的记忆" }] : a === "files" ? (tail ? ["memory", "files", { v: "memory", s: rest, t: tail }] : ["memory", "files"]) : ({ flags: ["memory", "flags"], backups: ["memory", "backups"] })[rest],
    digest: () => rest ? ["groups", "digest", { v: "digest", s: rest, t: "群报" }] : ["groups", "digest"],
    interactions: () => rest ? ["groups", "stats", { v: "interactions", s: rest, t: "互动统计" }] : ["groups", "stats"],
    approvals: () => ["access", "approvals"], plugins: () => ["abilities", "plugins"], tools: () => ["abilities", "tools"], cron: () => ["abilities", "cron"],
    channels: () => ["system", "channels"], audit: () => ["system", "audit"], behavior: () => ["persona", "proactive"], config: () => ["system", "config"],
  };
  const r = Object.hasOwn(M,name) ? M[name]() : null; return r ? { t: r[0], sec: r[1], d: r[2] } : null;
}
// Route slashes and section links share a single target, including old bookmarks.
function canonicalPage({name,rest,sec}) {
  const moved=rd.alias(name,rest,sec);
  if(moved)return "#/"+moved;
  if(rest && Object.hasOwn(TOPIC,name)) {
    const first=rest.split("/")[0];
    if(TOPIC[name].secs.some(x=>x.id===first) && !(name==="memory"&&rest.startsWith("files/")))
      return "#/"+name+"#"+rest;
  }
  return "";
}
const specialTargets={"persona#opinions":"sky/opinions","memory#sky":"sky"};
const visibleSections=T=>T.secs.filter(s=>!specialTargets[T.k+"#"+s.id] || !hidden("sky"));
function v3TargetGroup() {
  const s=history.state;
  return s?.fromGroups && /^group:[a-f0-9]{32}$/.test(s.targetGroup||"") ? s.targetGroup : "";
}
function v3ReturnGroup() {
  const key=history.state?.backToGroup;
  return /^group:[a-f0-9]{32}$/.test(key||"")?key:"";
}
function bindSectionStrip(el,view){
  const line=el.querySelector(".nav-section-line"),strip=line.querySelector(".v3chips");
  const menu=line.querySelector("[data-section-menu]");
  const edges=()=>{
    strip.classList.toggle("can-left",strip.scrollLeft>2);
    strip.classList.toggle("can-right",strip.scrollWidth-strip.clientWidth-strip.scrollLeft>2);
  };
  const measure=()=>{
    if(!el.isConnected){view._releaseNav?.();return;}
    const style=getComputedStyle(strip),children=[...strip.children];
    const width=children.reduce((total,c)=>total+c.getBoundingClientRect().width,0)
      +Math.max(0,children.length-1)*(parseFloat(style.columnGap)||0)
      +(parseFloat(style.paddingLeft)||0)+(parseFloat(style.paddingRight)||0);
    menu.hidden=children.length<=6 && width<=line.clientWidth+0.5;
    edges();
  };
  const observer=typeof ResizeObserver==="function"?new ResizeObserver(measure):null;
  observer?.observe(line);
  strip.addEventListener("scroll",edges,{passive:true});
  view._releaseNav=()=>{observer?.disconnect();strip.removeEventListener("scroll",edges)};
  measure();
}
function sectionMenu(T) {
  const items=visibleSections(T), blocks=xy.sections[T.k]||[];
  const make=s=>{
    const dest=specialTargets[T.k+"#"+s.id];
    return `<button type="button" data-menu-sec="${s.id}" ${dest?'data-menu-dest="'+dest+'"':""} ${V3?.curSec===s.id?'aria-current="location"':""}><span>${esc(s.title)}</span>${ic("chev")}</button>`;
  };
  const html=blocks.map(([title,ids])=>{
    const entries=ids.map(k=>items.find(i=>i.id===k)).filter(Boolean);
    return entries.length?`<section><h3>${esc(title)}</h3><div>${entries.map(make).join("")}</div></section>`:"";
  }).join("");
  sheet(`<div class="nav-directory"><div class="nav-dir-title"><h2>${esc(T.t)}</h2><button type="button" data-close-sections aria-label="关闭分区目录">${ic("close")}</button></div>${html}</div>`,(el,close)=>{
    const owner=V3;
    el.addEventListener("click",async e=>{
      if(e.target.closest("[data-close-sections]"))return close();
      const link=e.target.closest("[data-menu-sec]");
      if(!link||owner!==V3||!await close())return;
      if(link.dataset.menuDest) {location.hash="#/"+link.dataset.menuDest;return;}
      await v3goSec(link.dataset.menuSec,true);
    });
  },"section-menu");
}
const v3SubTarget=(id,sub)=>{
  if(!sub)return "";
  if(id==="humanlike"&&/^[a-zA-Z][a-zA-Z0-9-]{0,49}$/.test(sub))return "#hlsec-"+CSS.escape(sub);
  if(id==="fun"&&sub==="optout")return "#fun-optout";
  if(id==="tts"&&sub==="voice")return '[data-vs="fish.voice"],[data-vt="fish.referenceId"]';
  if(id==="conversation-lab"&&sub==="groups")return '[data-ql="groups"]';
  if(id==="conversation-lab"&&Object.hasOwn(LAB_BEHAVIORS,sub))return '[data-feature="'+sub+'"]';
  return "";
};
function v3GroupReturn(el,k){
  const back=el.querySelector(".v3row .v3back");if(!back)return;
  const from=!!v3TargetGroup(),primary=rd.parentPage(k),home=!from&&k==="persona"&&!!v3parse(location.hash).sec;
  const label=from?"群聊":home?"总览":primary==="hoshino"?"星野":"更多";
  back.toggleAttribute("data-persona-home",home);
  back.toggleAttribute("data-v4from",from);back.toggleAttribute("data-v3back",!from&&!home);
  back.href=from?"#/groups#overview":home?"#/persona":"#/"+primary;
  back.setAttribute("aria-label",from?"返回各群一览":home?"返回性格总览":"返回"+label);
  back.innerHTML=ic("back")+" "+label;
}
function focusConfig(body,path) {
  const root=body?.querySelector(".tree");
  if (!root||!Array.isArray(path)||!path.length)return false;
  const item=[...root.querySelectorAll("details[data-config-root]")].find(el=>el.dataset.configRoot===path[0]);
  if(!item)return false;
  root.querySelectorAll(".nav-cfg-hit").forEach(e=>e.remove());
  for(const el of root.querySelectorAll("details")){el.open=el===item;el.removeAttribute("id");}
  item.id="cfg-hit";
  const note=document.createElement("div");note.className="nav-cfg-hit";note.setAttribute("role","status");
  note.textContent="已定位到 "+path.join(".");
  const cfg=root._config;
  let val=cfg,ok=true;
  for(const k of path) {
    if(val==null||typeof val!=="object"||!Object.hasOwn(val,k)){ok=false;break;}
    val=val[k];
  }
  if(ok && path.length>1){
    const value=document.createElement("pre");value.className="code";value.textContent=JSON.stringify(val,null,2);note.append(value);
  }else if(!ok)note.textContent="这项配置已变化，显示当前分组";
  item.querySelector("summary").after(note);
  return true;
}
let pendingConfigPath=null;
function v3UserIntent() {
  if(!V3)return;
  V3.pin=null;V3.lock=0;V3.intent=(V3.intent||0)+1;
}
function routeToPage(x){
  if(x.openTune){
    if(x.openTune.isConnected && x.href===location.hash && !x.openTune.disabled)x.openTune.click();
    return;
  }
  if(x.cfg)pendingConfigPath=x.cfg;
  const n=v3parse(x.href);
  if(V3?.el?.isConnected && n.name===V3.k && n.sec && !n.rest) {
    const [key,sub]=n.sec.split("/");
    if(key==="config"&&pendingConfigPath&&focusConfig(V3.el,pendingConfigPath))pendingConfigPath=null;
    return v3goSec(key,true,sub);
  }
  if(location.hash===x.href) {
    if(n.name==="models")$("#view")?._switchModelPanel?.(x.href);
    else if(!n.rest)window.scrollTo(0,0);
    return;
  }
  location.hash=x.href;
}

const v3parse = h => { const m = /^#\/([^#]*)(?:#(.*))?$/.exec(h || "") || []; const path = m[1] || "overview"; const [name, ...r] = path.split("/"); let rest = ""; try { rest = r.map(decodeURIComponent).join("/"); } catch { rest = r.join("/"); } return { name: name || "overview", rest, sec: m[2] || "" }; };

// ---- 状态（sessionStorage）：展开的分区、滚动、展开全部、搜索词 ----
const v3st = k => { try { return JSON.parse(sessionStorage.getItem("v3st:" + k)) || {}; } catch { return {}; } };
const v3put = (k, o) => { try { sessionStorage.setItem("v3st:" + k, JSON.stringify({ ...v3st(k), ...o })); } catch {} };
let V3 = null; // 当前主题页 { k, el, rendered:Set, lastSec }
let v3hist = +(history.state?.i || 0), v3dir = 0;
const v3stamp = () => { const i = history.state?.i; if (i == null) { const n = (+sessionStorage.getItem("v3i") || 0) + 1; sessionStorage.setItem("v3i", n); history.replaceState({ ...(history.state || {}), i: n }, ""); v3dir = 1; v3hist = n; } else { v3dir = i < v3hist ? -1 : i > v3hist ? 1 : 0; v3hist = i; } };
const deskDirty=()=>{
  const v=$("#view");
  return !!(v?._promiseDirty?.() || v?._socialDirty?.());
};
const v3dirty=()=>deskDirty()||!!document.querySelector('#view [data-letter-dirty],#view .savebar:not([hidden]),#view .v3page[data-t="persona"] [aria-invalid="true"]');
addEventListener("beforeunload",event=>{
  if(deskDirty()){ event.preventDefault(); event.returnValue=true; return; }
  if(V3?.k!=="persona"||!V3.el.isConnected)return;
  if(!v3dirty()&&![...document.querySelectorAll("[data-v3sheet]")].some(s=>s._v3dirty?.()))return;
  event.preventDefault();
  event.returnValue=true;
});
function v3saveScroll() { if (V3 && document.contains(V3.el)) v3put(V3.k, { y: scrollY }); }
for (const ev of ["wheel", "touchmove", "keydown", "pointerdown"]) addEventListener(ev, () => { v3UserIntent(); }, { passive: true });
addEventListener("scroll", () => { if (!V3 || !document.contains(V3.el)) return; clearTimeout(v3saveScroll.t); v3saveScroll.t = setTimeout(() => { v3saveScroll(); v3spy(); }, 120); }, { passive: true });

// ---- 弹层接入历史：开弹层 pushState，返回键只关弹层 ----
let v3pageHash = "";
const v3closeAll = async () => { for (const s of [...document.querySelectorAll("[data-v3sheet]")].reverse()) if (!await s._v3close()) return false; return true; };
addEventListener("popstate", e => {
  const open = [...document.querySelectorAll("[data-v3sheet]")];
  // Hash navigation also fires popstate; route() owns its discard confirmation.
  if (open.length && location.hash !== v3pageHash) return;
  if (open.length) { const s = open.at(-1); if (s._v3dirty?.()) history.pushState({ ...(history.state || {}), sheet:1, sheetDepth:(history.state?.sheetDepth||0)+1, i:v3hist }, ""); s._v3close(); return; }
  // 弹层被界面关掉后留下的空历史：和当前页同一个地址时再退一步
  if (e.state?.sheet && location.hash===v3pageHash) history.back();
});

// ---- 主题页 ----
async function v3renderSec(T, s, body) {
  const owner = V3; body.dataset.v3sec = s.id; owner.rendered.add(s.id);
  const st = v3st(T.k);
  try { if (s.src.fn) await s.src.fn(body); else await OLDV[s.src.v](body, s.src.s); }
  catch (e) { if (e.status === 401) throw e; body.innerHTML = `<div class="card empty"><span class="empty-ic">${ic("sad")}</span>这一块没加载出来：${esc(scrub(e.message || ""))}<br><br><button class="btn" data-v3retry="${s.id}">再试一次</button></div>`; }
  if (V3 !== owner || !body.isConnected) return;
  if(s.id==="config"&&body.querySelector("#cfg-hit")&&owner.nav?.id===s.id)owner.nav.sub="#cfg-hit";
  v3tidy(body, T.k, s.id);
  if ((owner.nav?.sub||owner.nav?.lab) && owner.pin===s.id && owner.nav?.id===s.id) owner.nav.align?.("auto");
  if (T.k==="memory" && s.id==="search") return;
  const q = st.q?.[s.id]; const inp = body.querySelector('input[type="search"]'); if (q && inp && !inp.value) { inp.value = q; inp.dispatchEvent(new Event("input", { bubbles: true })); }
}
// 去掉旧页面自带的标题栏和分页条；长列表只显示前几条
function v3tidy(body, k, sid) {
  body.querySelectorAll(":scope > .view > header.top").forEach(header => {
    if (!header.querySelector('[data-x="newcron"], [data-x="imp"]')) return header.remove();
    // Keep the original action nodes inside their original delegated event root.
    header.querySelectorAll("h1, .back, [data-act]").forEach(x => x.remove());
    header.classList.remove("top"); header.classList.add("toolbar");
  });
  body.querySelectorAll(":scope > .view > .toolbar:has(.stk-tabs)").forEach(x => x.remove());
  const all = v3st(k).all || {};
  body.querySelectorAll(":scope > .view > .list, :scope > .view .card > .list:not(.flat), :scope > .view .dg-list, :scope > .view .stk-grid").forEach((L, i) => {
    const lim = L.classList.contains("stk-grid") ? 12 : 5, n = L.children.length, key = sid + ":" + i;
    const nx = L.nextElementSibling?.classList.contains("v3all") ? L.nextElementSibling : null;
    if (n <= lim || all[key]) { L.classList.remove("v3cut"); nx?.remove(); return; }
    L.classList.add("v3cut"); L.style.setProperty("--v3lim", lim); L.dataset.v3lim = lim;
    if (!nx) L.insertAdjacentHTML("afterend", `<button type="button" class="btn v3all" data-v3all="${esc(key)}">展开全部 ${n} 个</button>`);
    else nx.textContent = `展开全部 ${n} 个`;
  });
}
function v3observe(body, k, sid) { const mo = body._v3observer = new MutationObserver(() => { mo.disconnect(); v3tidy(body, k, sid); mo.observe(body, { childList: true, subtree: true }); }); mo.observe(body, { childList: true, subtree: true }); }

async function v3topic(T, sec, opts = {}) {
  const st = v3st(T.k);
  const pieces=(sec||"").split("/"),sub=pieces[1]||"";
  const valid=visibleSections(T);
  sec=valid.some(s=>s.id===pieces[0])?pieces[0]:"";
  if(T.k==="groups"&&!sec&&v3ReturnGroup())sec="overview";
  // 同一个主题页：只滚到分区（或在原地重绘刚操作过的分区）
  if (V3 && V3.k === T.k && document.contains(V3.el) && !opts.fresh) {
    if(!opts.redraw&&!sec&&T.k==="persona")return personaHome(false);
    if(!opts.redraw&&sec){
      if(T.k==="groups"&&sec==="overview"&&v3ReturnGroup()&&V3.rendered.has("overview")){
        const host=V3.el.querySelector("#v3s-overview .v3body");
        if(host){const from=V3,nav=from.nav;await v4Overview(host);if(V3!==from||V3.nav!==nav)return;}
      }
      return v3goSec(sec,true,sub,{existing:true});
    }
    const y = scrollY; const ids = V3.lastSec && V3.rendered.has(V3.lastSec) ? [V3.lastSec] : [...V3.rendered];
    for (const id of ids) { const s = T.secs.find(x => x.id === id); const d = V3.el.querySelector(`#v3s-${id}`); if (s && d?.open) await v3renderSec(T, s, d.querySelector(".v3body")); }
    scrollTo(0, y); return;
  }
  const v = replaceView(); if (!v) return;
  sessionStorage.setItem("v3last", T.k);
  const arranged=xy.ordered({...T,secs:valid});
  const first=({groups:"overview",memory:"people"})[T.k]||arranged[0]?.id;
  const open = new Set((T.k==="persona"?[]:st.open||[]).filter(id=>valid.some(s=>s.id===id)));
  if(sec)open.add(sec);
  else if(T.k==="groups")open.add("overview");
  else if(T.k!=="persona"&&!open.size)open.add(first);
  const dest=s=>specialTargets[T.k+"#"+s.id];
  const chips=arranged.map(s=>dest(s)
    ? `<a class="v3chip" href="#/${dest(s)}">${esc(s.title)}${ic("chev")}</a>`
    : `<a class="v3chip" href="#/${T.k}#${s.id}" data-v3chip="${s.id}">${esc(s.title)}</a>`).join("");
  const shortcuts={
   groups:[["social","相处手帐","heart"],["reply-performance","回复性能","pulse"],["persona#conversation-lab/groups","实验室选群","sparkle"],["persona#humanlike/groups","拟人化范围","people"],["persona#proactive","群聊主动搭话","chat"],["persona#gags","群梗","quote"],["persona#lexicon","黑话词典","book"]],
   abilities:[["access#approvals","处理审批","shield"],["logs/audit","任务与操作记录","pulse"]],
   system:[["settings-health","设置生效检查","pulse"],["access#secrets","密钥管理","lock"],["links","渠道与线路","channel"],["logs/audit","审计与诊断","pulse"]],
   access:[["system#settings","网关配置","gear"],["logs/audit","审计与诊断","pulse"]],
  };
  const related=shortcuts[T.k];
  const relatedNav=related?`<nav class="nav-related" aria-label="相关设置">${related.map(([key,title,icon])=>`<a href="#/${key}">${ic(icon)}${title}</a>`).join("")}</nav>`:"";
  const secs=relatedNav+arranged.map((s,i)=>{
    const heading=xy.sectionLabel(T,s.id);
    if(dest(s))return heading+`<a class="nav-direct card" href="#/${dest(s)}">${ic("sparkle")}<b>${esc(s.title)}</b><small>${esc(s.sum)}</small>${ic("chev")}</a>`;
    return `${heading}<details class="v3sec card" id="v3s-${s.id}" data-sec="${s.id}" ${open.has(s.id)?"open":""}><summary><span class="v4n" aria-hidden="true">${String(i+1).padStart(2,"0")}</span><b>${esc(s.title)}</b>${s.sum?`<span class="v3sum">${esc(s.sum)}</span>`:""}<span class="v3tg" aria-hidden="true"></span></summary><div class="v3body"></div></details>`;
  }).join("");
  const parent=rd.parentPage(T.k), back=parent==="hoshino"?"星野":"更多";
  v.innerHTML = `<div class="view v3page" data-t="${T.k}" style="--hue:${V4HUE[T.k] || 200}"><div class="v3head"><div class="v3bc" aria-label="当前位置"><a href="#/${parent}" data-v3back>${back}</a><i class="v4sep" aria-hidden="true">›</i><b>${esc(T.t)}</b><span id="v3bcs"></span></div>
    <div class="v3row"><a class="v3back" href="#/${parent}" data-v3back aria-label="返回${back}">${ic("back")} ${back}</a><span class="v4badge" aria-hidden="true">${ic(T.i)}</span><h1>${esc(T.t)}<small class="v4sub">${esc(T.d)}</small></h1><button class="iconbtn" data-act="search" aria-label="全局搜索">${ic("search")}</button><button class="iconbtn" data-act="theme" aria-label="切换深浅色">${ic(isDark() ? "sun" : "moon")}</button></div>
    <div class="nav-section-line"><nav class="v3chips" aria-label="分区">${chips}</nav>
    <button type="button" data-section-menu class="nav-all" aria-label="打开全部分区">${ic("more")}<span>全部</span></button></div><button class="v3-to-top iconbtn" type="button" aria-label="回到顶部" data-v3top>${ic("up")}</button></div>${T.k==="persona"?xy.personaHeader():""}${T.k === "voice" ? companionEntry() : ""}${secs}</div>`;
  V3 = { k: T.k, el: v.firstChild, rendered: new Set(), curSec: "", lastSec: "" };
  document.title = `${T.t} · 星野控制台`;
  const el = V3.el;
  v3GroupReturn(el,T.k);
  bindSectionStrip(el,v);
  el.querySelector("[data-section-menu]").onclick=()=>sectionMenu(T);
  const reloadSection=async key=>{
    const sec=T.secs.find(o=>o.id===key);
    const d=el.querySelector('[data-sec="'+key+'"]');
    if(!sec||!d?.isConnected||V3?.el!==el)return;
    const body=d.querySelector(".v3body");
    V3.rendered.delete(key);
    const nextBody=body.cloneNode(false);
    body._v3observer?.disconnect();
    body.replaceWith(nextBody);
    v3observe(nextBody,T.k,sec.id);
    if(d.open)await v3renderSec(T,sec,nextBody);
  };
  if(T.k==="persona"){
    const tray=document.createElement("div");
    tray.className="pending-persona";tray.dataset.personaPending="";tray.hidden=true;tray.setAttribute("aria-live","polite");
    el.querySelector(".v3head").append(tray);
    watchPersonaDrafts(el,v,T);
    installRehearsal(el,{request:rawReq,sheet,jump:(id,sub)=>v3goSec(id,true,sub)});
    const trialVisit=deskSix.visiting(location.hash,false).openTrial;
    if(trialVisit&&["compare","shelf","lab"].includes(trialVisit)){
      deskSix.stopVisit();
      queueMicrotask(()=>{
        if(!el.isConnected||V3?.el!==el||location.hash!=="#/persona")return;
        el.querySelector(`.pr-actions [data-rehearse="${trialVisit}"]`)?.click();
      });
    }
    xy.personaBoard(el,{api,sceneButton:groupScenes.button,bindScenes:groupScenes.bind,read:rawReq,confirm:confirmDialog,notify:toast,dirty:v3dirty,jump:(id,sub)=>v3goSec(id,true,sub),changed:reloadSection});
    // Only read-only summaries. Never replace an editable section or its draft here.
    el.addEventListener("xy-settings-saved",()=>{
      if(V3?.el!==el || !el.isConnected)return;
      for(const key of ["play","backup"])if(V3.rendered.has(key))void reloadSection(key).catch(()=>{});
      // These editors depend on the same humanlike settings. Re-read on the next visit,
      // without destroying an unsaved sibling or competing with an in-flight save.
      for(const key of ["humanlike","proactive","tech","fun"]){
        const section=el.querySelector("#v3s-"+key);
        if(!section||section.open||!V3.rendered.has(key))continue;
        if(section.querySelector('.savebar:not([hidden]),[aria-invalid="true"],[aria-busy="true"]'))continue;
        V3.rendered.delete(key);
      }
    });
  }
  el.querySelectorAll("details.v3sec").forEach(d => { const s = T.secs.find(x => x.id === d.dataset.sec), body = d.querySelector(".v3body"); v3observe(body, T.k, s.id);
    d.addEventListener("toggle", async () => { v3put(T.k, { open: [...el.querySelectorAll("details.v3sec[open]")].map(x => x.dataset.sec) }); if (d.open && d.isConnected && V3?.el===el && !V3.rendered.has(s.id)) { const body=d.querySelector(".v3body"); body.innerHTML = `<div class="skel"></div>`; await v3renderSec(T, s, body); } }); });
// Mark a requested tab synchronously. A slow sibling must never take back navigation or scroll.
  const scene=V3,restore=!sec&&(v3dir<0||opts.restore),intent=scene.intent||0;
  if(sec)void v3goSec(sec,false,sub);
  else{
    if(T.k!=="persona"&&open.has(first))v3mark(first);
    if(!restore)scrollTo(0,0);
  }
  const start=scene.nav;
  const unchanged=()=>V3===scene && el.isConnected && (scene.intent||0)===intent && scene.nav===start;
  await Promise.all([...el.querySelectorAll("details.v3sec[open]")].map(d=>v3renderSec(T,T.secs.find(x=>x.id===d.dataset.sec),d.querySelector(".v3body"))));
  if(!unchanged())return;
  if(sec){if(scene.pin===sec)start?.align?.("auto");return;}
  const settle=()=>{
    if(!unchanged())return;
    if(restore&&Math.abs(scrollY-(st.y||0))>4)scrollTo(0,st.y||0);
    v3spy();
  };
  settle();
  if(restore)for(const ms of [500,1400])setTimeout(settle,ms);
}
async function v3goSec(id,smooth,sub,{existing=false}={}) {
  const owner=V3,d=owner?.el.querySelector("#v3s-"+CSS.escape(id));
  if(!d)return;
  const origin=location.hash;
  const selector=v3SubTarget(id,sub);
  const lab=id==="conversation-lab";
  const feature=lab&&Object.hasOwn(LAB_BEHAVIORS,sub)?sub:"";
  const href="#/"+owner.k+"#"+id+(selector?"/"+sub:"");
  const explicit=!!smooth&&!existing;
  if(lab&&(sub==="groups"||feature)&&d.querySelector('[data-field][aria-invalid="true"]')){
    d.open=true;
    d.querySelector('[data-field][aria-invalid="true"]').focus();
    toast("请先修正标出的实验室参数，其他修改会保留。");
    return;
  }
  // Explicit section changes get an entry. Replaying Back, Forward or a bookmark never does.
  v3WritePlace(href,explicit&&owner.k==="persona");
  const key=v3TargetGroup(),from=v3ReturnGroup();
  const targetSection=(history.state?.targetSection||"").split("/")[0];
  const groupSelector=key && targetSection===id && !lab ? '[data-setting-group="'+key+'"]'
    :id==="overview"&&owner.k==="groups"&&from?'[data-overview-group="'+from+'"]':"";
  const config=id==="config"&&owner.k==="system"&&!!d.querySelector("#cfg-hit");
  const group=key&&targetSection===id?key:"";
  const openPicker=sub==="groups"&&(!history.state?.pickerClosed||explicit);
  const labArgs=lab?{feature,group:sub==="groups"?group:"",openPicker}:null;
  owner.pin=id;owner.lock=Date.now()+2300;
  const nav=owner.nav={id,origin,sub:groupSelector||selector||(config?"#cfg-hit":""),group:groupSelector,lab:labArgs};
  v3GroupReturn(owner.el,owner.k);
  personaOpenOnly(owner.el,d);
  if(!d.open)d.open=true;
  const go=nav.align=behavior=>{
    if(V3!==owner || owner.nav!==nav || owner.pin!==id || !d.isConnected || !d.open)return;
    if(lab)v3ResolveLab(owner,d.querySelector(".v3body"),nav);
    if(owner.pin!==id||owner.nav!==nav)return;
    if(lab&&document.querySelector('[data-sheet="conversation-groups"]'))return;
    const targeted=(nav.sub&&nav.node?.isConnected?nav.node:null)||(nav.sub?d.querySelector(nav.sub):null)||
      (id==="humanlike"&&sub?.startsWith("c2c")?d.querySelector("#hlsec-c2c"):null);
    let target=targeted||d;
    if(targeted){
      const panel=target.closest("[data-hl-pane]");
      if(panel?.hidden)panel.dispatchEvent(new Event("hl-reveal",{bubbles:true}));
      for(let p=target.parentElement;p&&p!==d;p=p.parentElement)if(p.tagName==="DETAILS")p.open=true;
      if(id==="tts")target=target.closest(".field,.row,.switchrow")||target;
      if(feature)target=target.closest(".ql-choice")||target;
      if(nav.marked!==target){
        owner.el.querySelectorAll("[data-nav-located]").forEach(x=>x.removeAttribute("data-nav-located"));
        target.setAttribute("data-nav-located","");nav.marked=target;
        setTimeout(()=>target.removeAttribute("data-nav-located"),2900);
      }
    }
    // Keep the group-wide shortcuts visible when opening the overview. The return
    // link to a specific group still restores the original row.
    if(owner.k==="groups"&&id==="overview"&&!targeted&&!from) {
      scrollTo({top:0,behavior});return;
    }
    const head=owner.el.querySelector(".v3head");
    const y=target.getBoundingClientRect().top+scrollY-head.getBoundingClientRect().height-8;
    scrollTo({top:Math.max(0,y),behavior});
  };
  v3mark(id);renderChrome();
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  go(smooth&&!matchMedia("(prefers-reduced-motion: reduce)").matches?"smooth":"auto");
  for(const delay of [380,1050,1970])setTimeout(()=>{if(owner.nav===nav&&Date.now()<owner.lock+200)go("auto")},delay);
}
function v3mark(id) { if (!V3) return; V3.curSec = id; V3.el.querySelectorAll("[data-v3chip]").forEach(c => c.classList.toggle("on", c.dataset.v3chip === id)); const s = TOPIC[V3.k].secs.find(x => x.id === id); const b = V3.el.querySelector("#v3bcs"); if (b) b.innerHTML = s ? `<i class="v4sep" aria-hidden="true">›</i><em>${esc(s.title)}</em>` : "";
  const c = V3.el.querySelector(`[data-v3chip="${id}"]`); if (c) { const n = c.parentElement; const l = c.offsetLeft - n.clientWidth / 2 + c.offsetWidth / 2; n.scrollTo({ left: Math.max(0, l) }); } }
function v3spy() { if (!V3 || !document.contains(V3.el) || V3.pin || Date.now() < (V3.lock || 0)) return; const h = V3.el.querySelector(".v3head").getBoundingClientRect().bottom + 12; let cur = null;
  for (const d of V3.el.querySelectorAll("details.v3sec")) {
    if(V3.k==="persona"&&!d.open)continue;
    if (d.getBoundingClientRect().top <= h) cur = d.dataset.sec;
  }
  if (!cur && V3.k!=="persona") cur = V3.el.querySelector("details.v3sec")?.dataset.sec || null;
  // 刚定位过去的分区（太靠底、滚不到顶）只要还在屏幕上半部分就保持高亮
  const k = V3.curSec && V3.el.querySelector(`#v3s-${CSS.escape(V3.curSec)}`); if (k && cur !== V3.curSec) { const r = k.getBoundingClientRect(); if (r.top <= innerHeight * 0.45 && r.bottom > h) cur = V3.curSec; }
  if(cur!==(V3.curSec||null)){
    v3mark(cur||"");
    if(V3.k!=="persona"){
      history.replaceState(history.state,"",`#/${V3.k}${cur?"#"+cur:""}`);v3pageHash=location.hash;
    }
    renderChrome();
  }
}

// 主题页里的点击：芯片、展开全部、返回、旧链接（同主题时原地处理）
document.addEventListener("click", async e => {
  const a = e.target.closest("a[href^='#/']");
  if(a && (e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey))return;
  if (V3 && document.contains(V3.el) && e.target.closest("#view")) { const sd = e.target.closest("details.v3sec"); if (sd) V3.lastSec = sd.dataset.sec; }
  if(V3?.k==="persona" && V3.el.isConnected && !e.defaultPrevented){
    const summary=e.target.closest("details.v3sec > summary");
    if(summary && V3.el.contains(summary) && !e.target.closest("a,button,input,select")){
      e.preventDefault();
      const d=summary.parentElement;
      if(!d.open)return v3goSec(d.dataset.sec,true);
      d.open=false;v3UserIntent();V3.nav=null;v3mark("");
      v3WritePlace("#/persona");v3GroupReturn(V3.el,V3.k);
      return;
    }
    if(a?.hasAttribute("data-persona-home")){
      e.preventDefault();return personaHome(true);
    }
  }
  if (e.target.closest("[data-v3top]")) {
    if (V3) { V3.pin = ""; V3.lock = 0; }
    window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    return;
  }
  const chip = e.target.closest("[data-v3chip]"); if (chip) { e.preventDefault(); return v3goSec(chip.dataset.v3chip, true); }
  const all = e.target.closest("[data-v3all]"); if (all) { const k = V3?.k; if (!k) return; const st = v3st(k); v3put(k, { all: { ...(st.all || {}), [all.dataset.v3all]: true } }); const L = all.previousElementSibling; L?.classList.remove("v3cut"); all.remove(); return; }
  const rt = e.target.closest("[data-v3retry]"); if (rt && V3) { const s = TOPIC[V3.k].secs.find(x => x.id === rt.dataset.v3retry); const body = rt.closest(".v3body"); return v3renderSec(TOPIC[V3.k], s, body); }
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey) return;
  const href=a.getAttribute("href"), p=v3parse(canonicalPage(v3parse(href))||href);
  if(a.hasAttribute("data-quick-nav"))return;
  // 返回「更多」：上一条历史就是「更多」时退回去，否则替换，不多留历史
  if (a.hasAttribute("data-v4from")) {
    e.preventDefault();
    if(!await v3leaveOk())return;
    if(history.state?.fromGroups&&history.length>1)history.go(-Math.min(1+(history.state.sheetDepth||0),history.length-1));
    else location.replace("#/groups#overview");
    return;
  }
  if (a.hasAttribute("data-v4tag")) {
    e.preventDefault();
    const key=a.dataset.targetGroup;
    if(!/^group:[a-f0-9]{32}$/.test(key))return;
    if(V3?.k!==p.name&&!await v3leaveOk())return;
    history.replaceState({...history.state,backToGroup:key},"","#/groups#overview");
    v3pageHash="#/groups#overview";v3saveScroll();
    history.pushState({fromGroups:true,targetGroup:key,targetSection:p.sec.split("/")[0]},"",href);
    return route();
  }
  if (a.hasAttribute("data-v3back")) { sessionStorage.removeItem("v4from"); e.preventDefault(); if (!await v3leaveOk()) return; if (!history.state?.inTopic && sessionStorage.getItem("v3prev") === href.slice(2) && history.length > 1) history.back(); else location.replace(href); return; }
  if (a.closest(".sheet") && !a.closest("[data-v3sheet]")) return; // 其他弹层自己处理
  const al = !TOPIC[p.name] || p.rest ? v3alias(p.name, p.rest) : null;
  const tk = al ? al.t : TOPIC[p.name] ? p.name : null;
  if(tk&&V3?.k===tk&&document.contains(V3.el)){
    e.preventDefault();const host=a.closest("[data-v3sheet]");if(host&&!await host._v3close())return;
    const [id,sub]=(al?al.sec:p.sec).split("/");
    if(id)await v3goSec(id,true,a.dataset.hljump||sub);
    else if(tk==="groups")await v3goSec("overview",true);
    else if(tk==="persona")personaHome(true);
    else {v3UserIntent();window.scrollTo(0,0);}
    if(al?.d)v3detail(al.d);return;
  }
  if (v3dirty() && !a.closest("[data-v3sheet]")) { e.preventDefault(); if (await v3leaveOk()) { v3skip = true; location.hash = href; } }
}, true);
let v3skip = false;
async function v3leaveOk() { if (!v3dirty()) return true; const ok = await confirmDialog({ title: "还有改动没保存", body: "确定离开吗？没保存的改动会丢掉。", ok: "离开", danger: true }); if (ok) v3skip = true; return ok; }

// 详情：底部弹层
function v3detail(d) {
  if (d.file) return fileEditor(d.file);
  sheet(`<div class="v3dh"><b>${esc(d.t || "详情")}</b><button type="button" class="btn sm" data-v3x>关闭</button></div><div class="v3dbody"><div class="skel"></div></div>`, async (el, close) => {
    el.classList.add("wide", "v3d"); el.querySelector("[data-v3x]").onclick = () => close();
    const body = el.querySelector(".v3dbody"); const mo = new MutationObserver(() => body.querySelectorAll("header.top").forEach(x => x.remove())); mo.observe(body, { childList: true, subtree: true });
    try { await OLDV[d.v](body, d.s); } catch (x) { if (x.status === 401) throw x; body.innerHTML = `<div class="card empty"><span class="empty-ic">${ic("sad")}</span>${esc(scrub(x.message || ""))}</div>`; }
  }, "v3detail");
}

// 分区：技术模式
async function v3Tech(body) {
  // Share one snapshot with the editable card, including resets, post-save reads and unsaved changes.
  body.innerHTML = `<div class="view"><div class="v4tmfull"></div></div>`;
  await OLDV.humanlike(body.querySelector(".v4tmfull"), "only:techMode");
}
// 分区：主动搭话（可改的 humanlike.proactive + 网关心跳只读）
async function v4Proactive(body) {
  body.innerHTML = `<div class="hl-proactive">
    <div><b>群聊主动搭话</b><p>这里调整群聊接话。主人私聊另有开关和免打扰时段。</p></div>
    <a href="#/persona#humanlike/c2cProactive" data-hljump="c2cProactive">私聊主动找我 ${ic("chev")}</a>
  </div><div class="v4pa"></div><details class="v4ro card"><summary><b>网关当前心跳（只读）</b><span class="faint fs">网关检查、追问条件与媒体设置</span></summary><div class="v4rob"><div class="skel"></div></div></details>`;
  const ro = body.querySelector("details"); let done = false;
  ro.addEventListener("toggle", async () => { if (!ro.open || done) return; done = true; const host = ro.querySelector(".v4rob"); try { await OLDV.behavior(host); host.querySelectorAll("header.top").forEach(x => x.remove()); } catch (x) { if (x.status === 401) throw x; done = false; host.innerHTML = `<div class="faint">没读出来：${esc(scrub(x.message || ""))}</div>`; } });
  await OLDV.humanlike(body.querySelector(".v4pa"), "only:proactive");
}
// 分区：群 › 各群一览。概览仅做读取，场景由独立面板预览、确认和保存。
async function v4Overview(body) {
  const ticket = (body._groupRead || 0) + 1; body._groupRead = ticket;
  const [sp, hl, dg, ss, lab] = await Promise.all([api.stickerParams().catch(()=>null),api.hlGet().catch(()=>null),api.digestSettings().catch(()=>null),api.sessions().catch(()=>null),rawReq("GET","/api/fun/conversation-lab").catch(()=>null)]);
  await loadAliases();
  if(body._groupRead!==ticket || !body.isConnected)return;
  const P = sp?.params || sp, V = P?.voice, H = hl?.params;
  const groupSettings = Array.isArray(dg?.sessions) && typeof dg.enabled==="boolean";
  const status=xy.summarizePersona(hl,lab,null);
  const missing = [
    !P || typeof P.enabled!=="boolean" ? "表情" : "",
    !P || (!Object.hasOwn(P,"voice") && typeof P.enabled!=="boolean") ? "语音" : "",
    typeof H?.enabled!=="boolean" ? "常规拟人化" : "",
    !status.scope ? "实验室" : "",
    !groupSettings ? "群报" : "",
    !Array.isArray(ss?.sessions) ? "群列表" : ""
  ].filter(Boolean);
  const gid = k => { const m = /^(?:(?:agent:[^:]+:)?qqbot:)?group:([0-9a-f]{32})$/i.exec(String(k || "")); return m ? "group:" + m[1].toLowerCase() : null; };
  const names = new Map();
  for(const x of Array.isArray(ss?.sessions)?ss.sessions:[]){ const k=gid(x.key); if(k && !names.has(k))names.set(k,sessName(x)); }
  const digestRows = new Map();
  for(const x of groupSettings?dg.sessions:[]){
    const k=gid(x.sessionKey);if(!k)continue;
    if(!names.has(k))names.set(k,x.name || funGroupName(k,[]));
    digestRows.set(k,digestRows.has(k)?null:x);
  }
  for(const k of [...Object.keys(V?.perConversation||{}),...Object.keys(P?.sessions||{}),...Object.keys(H?.perGroup||{})]){
    const g=gid(k);if(g&&!names.has(g))names.set(g,funGroupName(g,[]));
  }
  for(const row of status.onFlags){
    const k=gid("group:"+row.id);
    if(k&&!names.has(k))names.set(k,row.name);
  }
  const rows=[...names].map(([k,nm])=>{
    const tag=(on,label,href,why,mode="",labCard=false)=>{
      const unknown=on==null, word=mode || (unknown?"未知":on?"已开":"已关");
      return `<a class="v4tag ${labCard?"v4-lab ":""}${unknown?"dg-unknown":on?"on":""}" href="${href}" data-v4tag data-target-group="${k}" aria-label="${esc(nm)} · ${esc(label)} · ${esc(word)}" title="${esc(why)}"><b>${labCard?ic("sparkle"):""}${esc(label)}</b><span class="v4-state${unknown?" dg-q":""}">${esc(word)}${labCard?ic("chev"):""}</span></a>`;
    };
    const vc=V?.perConversation?.[k],sc=P?.sessions?.[k];
    const vOn=missing.includes("语音")||!V?null:V.enabled!==false && (vc?vc.enabled!==false:V.defaultEnabled===true);
    const sOn=missing.includes("表情")?null:P.enabled!==false && (sc?sc.enabled!==false:P.defaultEnabled===true);
    const group=status.groupStatus(k);
    const dc=digestRows.get(k),dOn=!groupSettings||typeof dc?.enabled!=="boolean"?null:dg.enabled && dc.enabled;
    const delivery=!dOn?"":typeof dg.deliver?.enabled!=="boolean"||typeof dg.deliver?.dry!=="boolean"||typeof dc?.deliver!=="boolean"||typeof dc?.canDeliver!=="boolean"?"投递状态未知":
      !dg.deliver.enabled||!dc.deliver||!dc.canDeliver?"仅生成，不自动投递":dg.deliver.dry?"仅模拟投递":"定时生成后自动发群";
    const voiceMode = !V && !missing.includes("语音") ? "模型决定" : V?.enabled===false && (vc?vc.enabled!==false:V.defaultEnabled===true)?"已暂停":"";
    const stickerMode = P?.enabled===false && (sc?sc.enabled!==false:P.defaultEnabled===true)?"已暂停":"";
    const digestMode = !groupSettings?"":dc===null?"多个会话":!dc?"未列出":!dg.enabled&&dc.enabled?"已暂停":"";
    return `<div class="v4grow" data-overview-group="${k}" tabindex="-1"><div class="v4gn"><b>${esc(nm)}</b><span class="faint mono fs">${esc(shortId(k.slice(6)))}</span>${groupScenes.button(k)}${CAN_COMPANION&&/^group:[a-f0-9]{32}$/.test(k)?`<a href="#/social/${k.slice(6)}" class="sx-group-pref" aria-label="${esc(nm)}的群友偏好">${ic("user")}群友偏好</a>`:""}</div><div class="v4tags">
      ${tag(vOn,"语音","#/voice#rules","发语音规则 › 按群",voiceMode)}
      ${tag(sOn,"表情","#/stickers#params","发表情参数 › 按群",stickerMode)}
      ${tag(group.basicOn,"常规拟人化","#/persona#humanlike","常规拟人化 › 按群设置",group.basicWord)}
      ${tag(dOn,"群报","#/groups#digest","群报 › 按群开关",digestMode)}
      ${tag(group.labOn,"实验室","#/persona#conversation-lab/groups",group.labDetail+" · 查看实验室范围",group.labWord,true)}
    </div>${delivery?`<div class="dg-last">群报 · ${delivery}</div>`:""}</div>`;
  }).join("");
  const message=missing.length?`<p class="dg-feedback" role="status">${esc(missing.join("、"))}暂时读不到，相关状态未知。${!Array.isArray(ss?.sessions)?"群列表可能不完整。":""}</p>`:"";
  body.innerHTML=`<div class="view"><div class="dg-toolbar"><span class="faint fs v4note">点「群场景」调整回复方式和安静时段。实验室需单独选群，群报显示定时生成状态。</span><button type="button" class="btn sm" data-groups-refresh>刷新状态</button></div>${message}${rows?`<div class="card v4glist">${rows}</div>`:`<div class="card empty">${missing.length?"暂时读不到群列表":"还没有群会话"}</div>`}</div>`;
  groupScenes.bind(body);
  body.querySelector("[data-groups-refresh]").onclick=e=>{e.currentTarget.disabled=true;void v4Overview(body);};
}
// 分区：玩梗（只预留，不发任何新字段）
async function v3Play(body) {
  /* HOSINO-HUMANLIKE-FUN7 v1：入口进拟人化对应分区；默认都关，不把关着的显示成已开 */
  const d = await api.hlGet().catch(() => null);
  const P = d?.params || {};
  const row = (sec, title, blurb) => {
    const on = P[sec]?.enabled === true;
    return `<a class="mrow" href="#/persona#humanlike" data-hljump="${sec}"><span class="mic">🧪</span><span class="grow"><b>${esc(title)}</b><small>${esc(blurb)}</small></span><span class="pill${on ? " ac" : ""}">${!d ? "未读到" : on ? "开" : "关"}</span><span class="mchev">${ic("chev")}</span></a>`;
  };
  body.innerHTML = `<div class="view"><div class="faint fs" style="margin-bottom:8px">这里显示已保存的开关。前三项用于群聊，还要看拟人化总开关、各群设置和触发条件。开启「玩梗安全锁」后，聊技术时会暂停这三项。</div><div class="card mlist">${row("hackerBit", "假装黑客·V我50", "被叫着要权限/红包/查 IP 时玩一句梗，不真做")}${row("terseReply", "惜字如金", "纯笑声时偶尔只回一两个字")}${row("stubborn", "嘴硬三秒认错", "被纠正小事时先嘴硬一句再改对")}${row("playGuard", "玩梗安全锁", "技术聊天里三项都不触发（建议开着）")}</div></div>`;
}
// 分区：发语音规则（从表情参数里搬出来）
async function v3VoiceRules(body) {
  const [d, ss] = await Promise.all([api.stickerParams(), api.sessions().catch(() => ({ sessions: [] }))]); await loadAliases();
  const groups = [...new Map((ss.sessions || []).map(x => ({x,t:qqTarget(x.key)}))
    .filter(o => o.t?.kind==="group" && /^[a-f0-9]{32}$/i.test(o.t.id))
    .map(o => {const k="group:"+o.t.id.toLowerCase();return [k,{k,name:sessName(o.x)}]})).values()];
  body.innerHTML = `<div class="view"><div id="vf"></div></div>`; await voiceSection(body.querySelector("#vf"), d, groups);
}

// 「更多」：主题入口 + 刚才进去的那一行高亮
function mountMoodCard(v,title,stats) {
  if (!v.isConnected) return;
  v._releaseMood?.();
  const watcher=watchMood(v,api,state=>{
    const el=v.querySelector(title), counts=v.querySelector(stats);
    if (el) el.textContent=todayMoodLine(state);
    if (counts) counts.textContent=state.loading?"":xy.moodStats(state.grudges,state.interactions,state.now);
  });
  v._releaseMood=watcher.stop; v._pauseMood=watcher.pause; v._resumeMood=watcher.resume;
}
VIEWS.hoshino = async v => {
  const el = paint(v, xy.homeHeader(hidden));
  document.title = "星野 · 星野控制台";
  rd.paintArt(el);
  void xy.loadLife(el,{read:rawReq,hidden,repaint:rd.paintArt});
  agendaStatus(v);
  mountMoodCard(v,"[data-rd-mood]","[data-home-stats]");
};
VIEWS.more = async v => {
  sessionStorage.removeItem("v4from");
  paint(v,top("更多","")+rd.morePage(hidden));
  v.querySelector("header.top [data-act=search]")?.remove();
};
VIEWS.links = async v => {
  const root = paint(v,top("渠道与线路","")+
    `<div class="rd-columns rd-lines"><section><h2>双向延迟</h2><div id="rd-live-link">正在读取线路…</div></section>
    <section><h2>QQ 与其他渠道</h2><div id="rd-channels"></div></section></div>
    <div class="rd-heading"><h2>24 小时历史</h2></div><div class="card" id="rd-timeline">正在读取采样…</div>
    <div class="rd-heading"><h2>线路详情</h2></div><div id="rd-full"></div>`);
  const ch=$("#rd-channels",root);
  OLDV.channels(ch).then(()=>ch.querySelector("header.top")?.remove()).catch(x=>{ch.innerHTML=`<div class="xy-fault">渠道信息暂时读不到，请稍后再试。${x?.message?`<details class="xy-raw-error"><summary>原始说明</summary><code>${esc(scrub(x.message))}</code></details>`:""}</div>`;});
  let currentReport, historyReport, working=false, next=0;
  const refresh=async()=>{
    if(working || !root.isConnected)return;
    working=true;
    try {
      const [l,h] = await Promise.all([api.link().catch(x=>({__fail:true,error:scrub(x.message)})),
        Date.now()>=next ? api.linkHistory().catch(x=>({__error:notReady(x)?"未启用双向历史采样":"历史采样暂时不可用"})) : historyReport]);
      if(!root.isConnected)return;
      if(h !== historyReport)next=Date.now()+60000;
      currentReport=l; historyReport=h;
      latency($("#rd-live-link",root),l,h,esc,fmtTime);
      $("#rd-full",root).innerHTML=linkCard(currentReport,false);
      $("#rd-timeline",root).innerHTML=h?.__error?esc(h.__error):renderLinkHistory(h,{esc,fmtTime,dur});
    } finally { working=false; }
  };
  const reveal=()=>$("#rd-timeline",root)?.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
  root.addEventListener("click",e=>{if(e.target.closest("[data-link-history]"))reveal();});
  viewInterval(v,refresh,30000);
  await refresh();
  if(location.hash.endsWith("#history")&&v.isConnected)requestAnimationFrame(reveal);
  if(location.hash.endsWith("#channels")&&v.isConnected)requestAnimationFrame(()=>ch.isConnected&&ch.closest("section")?.scrollIntoView({block:"start"}));
};

// ---------- 启动 ----------
setUnauthedHandler(() => showLogin());
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", renderChrome);
async function boot() {
  let me; try { me = await api.me(); } catch { me = { authed: false }; }
  if (!me.authed) return showLogin();
  await ensureFeatures().catch(() => {});
  const ownerChanged = CAN_COMPANION !== (me.isOwner === true);
  CAN_COMPANION = me.isOwner === true;

  const suspendedView=suspendedUi?.content?.querySelector("#view");
  const resumable=!suspendedView?._endDesk || (suspendedView?._pauseNook && suspendedView?._resumeNook);
  if (suspendedUi && suspendedUi.current !== "companion" && resumable && !ownerChanged && cliAllowed(me) === suspendedUi.canCli) { CAN_CLI = cliAllowed(me); restoreSuspendedUi(); return; }
  discardSuspendedUi();
  CAN_CLI = cliAllowed(me); if ($(".shell") && !CAN_CLI) app.innerHTML = "";
  if (!$(".shell")) shell();
  route();
}
window.addEventListener("hashchange", () => $(".shell") ? route() : null);
boot();

// 2026.11.4.1：被省略号截断的单行文字自动补上 title，手机上点一下可展开全文
{
  const TRUNC = ".row .t,.row .d,.uc-head b,.cx-mg>summary b,.speaker,.top .sub,.top h1,.chip,.pill,.v4badge";
  const fill = () => { for (const el of document.querySelectorAll(TRUNC)) { const tr = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2; if (tr && !el.title) { el.title = el.textContent.trim(); el.dataset.autotitle = "1"; } else if (!tr && el.dataset.autotitle && !el.classList.contains("unclip")) { el.removeAttribute("title"); delete el.dataset.autotitle; } } };
  let q = 0; const sched = () => { if (!q) q = requestAnimationFrame(() => { q = 0; fill(); }); };
  new MutationObserver(sched).observe(document.body, { childList: true, subtree: true }); addEventListener("resize", sched); sched();
  document.addEventListener("click", e => { const el = e.target.closest?.("[data-autotitle]"); if (!el || el.closest("a,button,summary,label,[data-r]")) return; el.classList.toggle("unclip"); });
}

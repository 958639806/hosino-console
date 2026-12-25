import { mountNook } from "./nook/nook.js";
import { createNookService, quietLeftMs } from "./nook/nook-state.js";
import { drawCat, drawPortrait } from "./nook/nook-cat.js";
import { drawRoom } from "./nook/nook-room.js";

const svc = createNookService();
const isDark = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";

let toastT;
function toast(msg) {
  let t = document.querySelector(".nk-toast");
  if (!t) {
    t = document.createElement("div");
    t.className = "nk-toast";
    t.setAttribute("role", "status");
    document.body.append(t);
  }
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, 2600);
}

function sheet(html, onMount, kind) {
  if (kind) {
    const ex = document.querySelector(`[data-sheet="${kind}"]`);
    if (ex) return ex._v3close;
  }
  const previousFocus = document.activeElement;
  const s = document.createElement("div");
  if (kind) s.dataset.sheet = kind;
  s.dataset.v3sheet = "1";
  s.innerHTML = `<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
  document.body.append(s);
  const dismiss = () => {
    if (!s.isConnected) return true;
    s.remove();
    if (previousFocus?.isConnected) previousFocus.focus();
    return true;
  };
  const close = force => {
    if (close.isBusy?.() && force !== true) return Promise.resolve(false);
    if (force === true || !s.isConnected || !close.isDirty?.()) return Promise.resolve(dismiss());
    return Promise.resolve(confirm("还有改动没保存。确定关掉吗？改动会丢掉。") ? dismiss() : false);
  };
  s._v3close = close;
  s.querySelector(".scrim").onclick = () => close();
  const onKey = e => {
    if (!s.isConnected) { document.removeEventListener("keydown", onKey); return; }
    if (e.key === "Escape") { e.preventDefault(); close(); }
  };
  document.addEventListener("keydown", onKey);
  onMount?.(s.querySelector(".sheet"), close);
  s.querySelector(".sheet")?.focus();
  return close;
}

async function request(method, path, body) {
  if (method === "GET" && path === "/api/nook") return svc.get();
  if (method === "POST" && path === "/api/nook/action") {
    if (quietLeftMs() > 0) throw Object.assign(new Error("每天 21:55-22:10（新加坡时间）是静默窗口，暂停写操作和重启，读不受影响"), { status: 423 });
    try { return svc.action(body); }
    catch (e) { throw Object.assign(e, { status: e.status || e.http || 400 }); }
  }
  throw Object.assign(new Error("没有这个接口"), { status: 404 });
}

function paintNookArt() {
  const outfit = "pink";
  document.querySelectorAll("canvas.hs-face").forEach(c => {
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    const gw = c.dataset.gw !== "0", qq = c.dataset.qq !== "0";
    const asleep = !gw && !qq;
    drawPortrait(ctx, { frame: .3, outfit, action: asleep ? "sleep" : "idle", shutL: !gw, shutR: !qq });
  });
  document.querySelectorAll("canvas.hs-room").forEach(c => {
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const night = isDark();
    drawRoom(ctx, { period: night ? "night" : "day", lamp: true, frame: 0 });
    drawCat(ctx, { period: night ? "night" : "day", outfit, action: "idle", frame: .3 });
  });
}

function boot() {
  if (!window.HS?.page) return;
  HS.paintNookArt = paintNookArt;
  HS.nookMood = () => svc.get().mood;
  HS.page("nook", () => "", main => {
    void mountNook(main, { request, sheet, toast, isDark });
  });
  paintNookArt();
  if (location.hash.startsWith("#/nook") && HS.authed?.()) HS.redraw();
}

document.addEventListener("click", e => {
  if (!e.target.closest(".nk-theme")) return;
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("hs-theme", root.dataset.theme); } catch {}
  HS.redraw();
});

if (window.HS?.page) boot();
else addEventListener("DOMContentLoaded", boot);

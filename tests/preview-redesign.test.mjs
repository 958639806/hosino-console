// Preview interaction tests use only synthetic demo data.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const root = path.resolve(import.meta.dirname, "../preview/redesign");
const which = name => {
  const exts = process.platform === "win32" ? (process.env.PATHEXT || ".EXE;.CMD;.BAT").split(";") : [""];
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const file = path.join(dir, process.platform === "win32" && !name.toLowerCase().endsWith(".exe") ? name + ext : name);
      if (existsSync(file)) return file;
    }
  }
  return "";
};
const findBrowser = () => {
  const home = process.env.HOME || process.env.USERPROFILE || "";
  const local = process.env.LOCALAPPDATA || "";
  const pf = process.env.ProgramFiles || "";
  const pf86 = process.env["ProgramFiles(x86)"] || "";
  const named = [
    process.env.HS_PREVIEW_BROWSER,
    process.env.CHROME_PATH,
    process.env.EDGE_PATH,
    process.env.CHROMIUM_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
  ];
  const installed = process.platform === "win32" ? [
    pf86 && path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
    pf && path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
    local && path.join(local, "Microsoft", "Edge", "Application", "msedge.exe"),
    pf && path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
    pf86 && path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
    local && path.join(local, "Google", "Chrome", "Application", "chrome.exe"),
  ] : process.platform === "darwin" ? [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    home && path.join(home, "Applications", "Google Chrome.app", "Contents", "MacOS", "Google Chrome"),
    home && path.join(home, "Applications", "Microsoft Edge.app", "Contents", "MacOS", "Microsoft Edge"),
  ] : [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/microsoft-edge",
    "/usr/bin/microsoft-edge-stable",
    "/snap/bin/chromium",
    "/snap/bin/google-chrome",
  ];
  const fromPath = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "msedge", "chrome"].map(which);
  return [...named, ...installed, ...fromPath].find(file => file && existsSync(file)) || "";
};
const browser = findBrowser();
const browserArgs = [
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-background-networking", "--disable-component-update", "--disable-sync",
  "--disable-extensions", "--disable-default-apps", "--disable-breakpad",
  "--proxy-server=http://127.0.0.1:1",
  "--proxy-bypass-list=localhost;127.0.0.1;[::1]",
  "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1, EXCLUDE [::1]",
  ...(process.platform === "linux" ? ["--no-sandbox", "--disable-dev-shm-usage"] : []),
];
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function listen(server) {
  return new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
    server.on("error", reject);
  });
}

function servePreview() {
  return createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname).replace(/^\/+/, "") || "index.html";
    if (/^__preview_blank__\/profile-[a-zA-Z0-9]{6}$/.test(rel)) {
      res.writeHead(200, { "Content-Type": types[".html"], "Cache-Control": "no-store" });
      res.end("<!doctype html><title>Starting preview</title>");
      return;
    }
    const file = path.resolve(root, rel);
    const ext = path.extname(file).toLowerCase();
    if (!file.startsWith(root) || !types[ext] || !existsSync(file)) {
      res.writeHead(404); res.end(); return;
    }
    res.writeHead(200, { "Content-Type": types[ext], "Cache-Control": "no-store" });
    res.end(readFileSync(file));
  });
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener("message", ev => {
      const msg = JSON.parse(typeof ev.data === "string" ? ev.data : ev.data.toString());
      if (!msg.id || !this.pending.has(msg.id)) return;
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  async eval(expression) {
    const out = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (out.exceptionDetails) throw new Error(out.exceptionDetails.text || "evaluate failed");
    return out.result?.value;
  }
}

async function waitFor(fn, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const value = await fn();
    if (value) return value;
    await delay(50);
  }
  throw new Error("timeout");
}

// Keep Edge's automatic import/cache files out of the user's home, too.
// One home per test file. Every launch gets its own, unshared Chromium profile.
let sandbox;
function scratch(parent, prefix) {
  const dir = mkdtempSync(path.join(parent, prefix));
  const identity = lstatSync(dir, {bigint:true});
  const check = () => {
    assert.equal(realpathSync(dir), dir);
    assert.equal(path.dirname(dir), parent);
    assert.equal(path.basename(dir).slice(0, prefix.length), prefix);
    assert.match(path.basename(dir).slice(prefix.length), /^[a-zA-Z0-9]{6}$/);
    const current = lstatSync(dir, {bigint:true});
    assert.ok(current.isDirectory() && !current.isSymbolicLink());
    assert.equal(current.dev, identity.dev);
    assert.equal(current.ino, identity.ino);
  };
  check();
  return { dir, async clean() {
    check();
    await rm(dir, { recursive:true, force:true, maxRetries:12, retryDelay:100 });
    assert.ok(!existsSync(dir));
  }};
}

function browserHome() {
  if (sandbox) return sandbox;
  sandbox = scratch(realpathSync(tmpdir()), "hs-preview-");
  const dir = sandbox.dir;
  const env = { ...process.env, TEMP:dir, TMP:dir, TMPDIR:dir, HOME:dir, USERPROFILE:dir, OPENCLAW_HOME:dir };
  if (process.platform === "win32") {
    env.LOCALAPPDATA = path.join(dir, "AppData", "Local");
    env.APPDATA = path.join(dir, "AppData", "Roaming");
    mkdirSync(env.LOCALAPPDATA, {recursive:true});
    mkdirSync(env.APPDATA, {recursive:true});
  }
  sandbox.env = env;
  return sandbox;
}
test.after(async () => { if (sandbox) await sandbox.clean(); });

class BrowserNotStarted extends Error {}

async function launchPreview(port) {
  const { dir, env } = browserHome();
  const profile = scratch(dir, "profile-");
  const initial = "http://127.0.0.1:" + port + "/__preview_blank__/" + path.basename(profile.dir);
  const proc = spawn(browser, [
    ...browserArgs, "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
    "--user-data-dir=" + profile.dir, initial,
  ], { stdio:"ignore", windowsHide:true, env });
  let spawnError, ws;
  proc.on("error", e => { spawnError = e; });
  const closed = new Promise(resolve => proc.once("close", resolve));
  async function close() {
    if (ws?.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify({ id:999999, method:"Browser.close" })); } catch {}
      await Promise.race([closed, delay(1800, undefined, {ref:false})]);
    }
    if (proc.pid && proc.exitCode === null && proc.signalCode === null) proc.kill();
    await closed;
    try { ws?.close(); } catch {}
    await profile.clean();
  }
  try {
    // Retry is limited to a failed launch *before* any debugger connection.
    const deadline = Date.now() + 20_000;
    const marker = path.join(profile.dir, "DevToolsActivePort");
    while (!existsSync(marker)) {
      if (spawnError) throw spawnError;
      if (proc.exitCode !== null || proc.signalCode !== null || Date.now() >= deadline) {
        throw new BrowserNotStarted("This isolated browser did not publish a debugging port");
      }
      await delay(50);
    }
    const [debugPort, endpoint] = await waitFor(() => {
      const [raw, id] = readFileSync(marker, "utf8").split(/\r?\n/);
      return raw && id ? [Number(raw), id] : null;
    });
    assert.ok(Number.isInteger(debugPort) && debugPort > 0 && debugPort < 65536);
    assert.match(endpoint, /^\/devtools\/browser\/[a-zA-Z0-9_-]+$/);
    const base = "127.0.0.1:" + debugPort;
    const info = route => fetch("http://" + base + "/json/" + route, {
      signal:AbortSignal.timeout(2000), redirect:"error",
    }).then(r => r.json());
    // Match both the per-profile browser endpoint and the unique blank tab.
    const page = await waitFor(async () => {
      assert.ok(proc.exitCode === null && proc.signalCode === null);
      const version = await info("version").catch(() => null);
      if (!version) return null;
      assert.equal(version.webSocketDebuggerUrl, "ws://" + base + endpoint);
      const pages = await info("list").catch(() => []);
      return pages.find(p => p.type === "page" && p.url === initial && p.webSocketDebuggerUrl);
    });
    const target = new URL(page.webSocketDebuggerUrl);
    assert.equal(target.origin, "ws://" + base);
    assert.equal(target.pathname, "/devtools/page/" + page.id);
    ws = new WebSocket(target);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Preview debugging connection timed out")), 8000);
      ws.addEventListener("open", () => { clearTimeout(timer); resolve(); }, {once:true});
      ws.addEventListener("error", e => { clearTimeout(timer); reject(e); }, {once:true});
    });
    return { ws, profile:profile.dir, close };
  } catch (error) {
    await close();
    throw error;
  }
}

async function openPreview(t) {
  assert.ok(browser, "Chrome, Chromium, or Edge is required for preview interaction tests");
  const server = servePreview();
  t.after(() => { server.close(); server.closeAllConnections(); });
  const port = await listen(server);
  const session = await launchPreview(port).catch(error => {
    if (!(error instanceof BrowserNotStarted)) throw error;
    t.diagnostic("The first browser did not start. Retrying once in a fresh profile.");
    return launchPreview(port);
  });
  t.after(session.close);
  const { ws, profile } = session;
  const cdp = new Cdp(ws);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1350, height: 820, deviceScaleFactor: 1, mobile: false });
  const origin = `http://127.0.0.1:${port}`;
  const go = async hash => {
    const here = await cdp.eval("location.origin + location.pathname").catch(() => "");
    if (here === origin + "/") await cdp.eval(`location.hash = ${JSON.stringify(hash)}`);
    else await cdp.send("Page.navigate", { url: origin + "/" + hash });
    await waitFor(() => cdp.eval("document.readyState === 'complete' && !!document.querySelector('#app')"));
  };
  await go("#/login");
  await cdp.eval(`sessionStorage.setItem("hs-in","1"); location.hash = "#/overview";`);
  await waitFor(() => cdp.eval(`location.hash === "#/overview" && !!document.querySelector(".main")`));
  return { cdp, go, origin, profile };
}

test("preview composing Enter does not send, later Enter sends once, Shift+Enter keeps a newline", async t => {
  const { cdp, go } = await openPreview(t);
  await go("#/sessions/moyu");
  await waitFor(() => cdp.eval(`!!document.querySelector('textarea[aria-label="消息"]')`));
  const composing = await cdp.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="消息"]');
    ta.focus();
    ta.value = "测试文字";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    const before = [...document.querySelectorAll(".m")].map(m => m.textContent).join("\\n");
    const ev = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, isComposing: true });
    ta.dispatchEvent(ev);
    return new Promise(resolve => setTimeout(() => resolve({
      defaultPrevented: ev.defaultPrevented,
      value: document.querySelector('textarea[aria-label="消息"]')?.value,
      sent: [...document.querySelectorAll(".m")].some(m => m.textContent.includes("测试文字")),
      dialog: !!document.querySelector("dialog[open]"),
      beforeHas: before.includes("测试文字"),
    }), 80));
  })()`);
  assert.equal(composing.defaultPrevented, false);
  assert.equal(composing.value, "测试文字");
  assert.equal(composing.sent, false);
  assert.equal(composing.dialog, false);

  const ime229 = await cdp.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="消息"]');
    const ev = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    Object.defineProperty(ev, "keyCode", { get: () => 229 });
    ta.dispatchEvent(ev);
    return { defaultPrevented: ev.defaultPrevented, value: ta.value, sent: [...document.querySelectorAll(".m")].some(m => m.textContent.includes("测试文字")) };
  })()`);
  assert.equal(ime229.defaultPrevented, false);
  assert.equal(ime229.value, "测试文字");
  assert.equal(ime229.sent, false);

  const shifted = await cdp.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="消息"]');
    ta.value = "第一行";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    const ev = new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true, cancelable: true });
    ta.dispatchEvent(ev);
    return { defaultPrevented: ev.defaultPrevented, sent: [...document.querySelectorAll(".m")].some(m => m.textContent.includes("第一行")) };
  })()`);
  assert.equal(shifted.defaultPrevented, false);
  assert.equal(shifted.sent, false);

  await cdp.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="消息"]');
    ta.value = "测试文字";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  })()`);
  await waitFor(() => cdp.eval(`[...document.querySelectorAll(".m")].filter(m => m.textContent.includes("测试文字")).length === 1 && document.querySelector('textarea[aria-label="消息"]').value === ""`));
});

test("preview call mini hang button stays the same node and a 180ms press hangs up", async t => {
  const { cdp, go } = await openPreview(t);
  await go("#/phone");
  await waitFor(() => cdp.eval(`!!document.querySelector('[data-cp="dial"]')`));
  await cdp.eval(`document.querySelector('[data-cp="dial"]').click()`);
  await waitFor(() => cdp.eval(`!!document.querySelector('[data-ok]')`));
  await cdp.eval(`document.querySelector('[data-ok]').click()`);
  await waitFor(() => cdp.eval(`!!document.querySelector('[data-cp="hang"]')`));
  await go("#/album");
  await waitFor(() => cdp.eval(`document.querySelector(".cp-mini small")?.textContent.includes("点这里回到电话") && !document.querySelector(".cp-mini small").textContent.includes("正在接通")`));
  const album = await cdp.eval(`(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const btn = document.querySelector("[data-call-hang]");
    btn.focus();
    window.__hangBtn = btn;
    await wait(170);
    const same = document.querySelector("[data-call-hang]") === btn && btn.isConnected;
    const focused = document.activeElement === btn;
    btn.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", buttons: 1 }));
    btn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
    await wait(180);
    const held = document.querySelector("[data-call-hang]") === btn && btn.isConnected;
    btn.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse" }));
    btn.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await wait(80);
    return { same, focused, held, mini: !!document.querySelector(".cp-mini"), hang: !!document.querySelector("[data-call-hang]") };
  })()`);
  assert.equal(album.same, true);
  assert.equal(album.focused, true);
  assert.equal(album.held, true);
  assert.equal(album.mini, false);
  assert.equal(album.hang, false);

  await go("#/phone");
  await waitFor(() => cdp.eval(`document.body.textContent.includes("你挂断了电话") || document.body.textContent.includes("聊了")`));

  await cdp.eval(`document.querySelector('[data-cp="again"]')?.click()`);
  await waitFor(() => cdp.eval(`!!document.querySelector('[data-cp="dial"]')`));
  await cdp.eval(`document.querySelector('[data-cp="dial"]').click()`);
  await waitFor(() => cdp.eval(`!!document.querySelector('[data-ok]')`));
  await cdp.eval(`document.querySelector('[data-ok]').click()`);
  await waitFor(() => cdp.eval(`!!document.querySelector('[data-cp="hang"]')`));
  await go("#/selfie");
  await waitFor(() => cdp.eval(`document.querySelector(".cp-mini small") && !document.querySelector(".cp-mini small").textContent.includes("正在接通")`));
  const selfie = await cdp.eval(`(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const first = document.querySelector("[data-call-hang]");
    await wait(1100);
    const same = document.querySelector("[data-call-hang]") === first;
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    first.click();
    await wait(80);
    return { same, mini: !!document.querySelector(".cp-mini") };
  })()`);
  assert.equal(selfie.same, true);
  assert.equal(selfie.mini, false);
});

test("preview removing attachments revokes blob URLs from drop, paste and file pick, and sent previews stay readable", async t => {
  const { cdp, go, profile } = await openPreview(t);
  await go("#/sessions/moyu");
  await waitFor(() => cdp.eval(`!!document.querySelector(".chat")`));
  const dropped = await cdp.eval(`(async () => {
    const urls = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = file => { const url = orig(file); urls.push(url); return url; };
    const chat = document.querySelector(".chat");
    for (let i = 0; i < 4; i++) {
      const file = new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], "clip" + i + ".mp4", { type: "video/mp4" });
      const dt = new DataTransfer();
      dt.items.add(file);
      chat.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
      await new Promise(r => setTimeout(r, 40));
      document.querySelector("[data-rmf]")?.click();
      await new Promise(r => setTimeout(r, 40));
    }
    URL.createObjectURL = orig;
    const reads = [];
    for (const url of urls) {
      try { const res = await fetch(url); reads.push(res.ok); }
      catch { reads.push(false); }
    }
    return { created: urls.length, chips: document.querySelectorAll("[data-rmf]").length, readable: reads.filter(Boolean).length };
  })()`);
  assert.equal(dropped.created, 4);
  assert.equal(dropped.chips, 0);
  assert.equal(dropped.readable, 0);

  const pasted = await cdp.eval(`(async () => {
    const urls = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = file => { const url = orig(file); urls.push(url); return url; };
    const ta = document.querySelector('textarea[aria-label="消息"]');
    const file = new File([new Uint8Array([137, 80, 78, 71])], "paste.png", { type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(file);
    ta.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
    await new Promise(r => setTimeout(r, 40));
    document.querySelector("[data-rmf]")?.click();
    await new Promise(r => setTimeout(r, 40));
    URL.createObjectURL = orig;
    let readable = false;
    try { readable = (await fetch(urls[0])).ok; } catch { readable = false; }
    return { created: urls.length, readable, chips: document.querySelectorAll("[data-rmf]").length };
  })()`);
  assert.equal(pasted.created, 1);
  assert.equal(pasted.chips, 0);
  assert.equal(pasted.readable, false);

  const pickPath = path.join(profile, "pick.mp4");
  writeFileSync(pickPath, Buffer.from([0, 0, 0, 24, 102, 116, 121, 112]));
  await cdp.eval(`(() => {
    window.__blobUrls = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = file => { const url = orig(file); window.__blobUrls.push(url); return url; };
  })()`);
  const doc = await cdp.send("DOM.getDocument", { depth: 1 });
  const node = await cdp.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: "[data-pick=file]" });
  await cdp.send("DOM.setFileInputFiles", { nodeId: node.nodeId, files: [pickPath] });
  await waitFor(() => cdp.eval(`document.querySelectorAll("[data-rmf]").length === 1`));
  const picked = await cdp.eval(`(async () => {
    const src = window.__blobUrls.at(-1) || "";
    document.querySelector("[data-rmf]")?.click();
    await new Promise(r => setTimeout(r, 40));
    let readable = false;
    if (src.startsWith("blob:")) {
      try { readable = (await fetch(src)).ok; } catch { readable = false; }
    }
    return { src, readable, chips: document.querySelectorAll("[data-rmf]").length };
  })()`);
  assert.match(picked.src, /^blob:/);
  assert.equal(picked.chips, 0);
  assert.equal(picked.readable, false);

  const sent = await cdp.eval(`(async () => {
    const file = new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], "keep.mp4", { type: "video/mp4" });
    const dt = new DataTransfer();
    dt.items.add(file);
    document.querySelector(".chat").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise(r => setTimeout(r, 40));
    const url = window.__blobUrls.at(-1) || "";
    document.querySelector('textarea[aria-label="消息"]').value = "带附件";
    document.querySelector('textarea[aria-label="消息"]').dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector(".comp").requestSubmit();
    await new Promise(r => setTimeout(r, 80));
    let readable = false;
    try { readable = (await fetch(url)).ok; } catch { readable = false; }
    const shown = [...document.querySelectorAll("video")].some(v => v.getAttribute("src") === url);
    return { url, readable, shown, chips: document.querySelectorAll("[data-rmf]").length };
  })()`);
  assert.match(sent.url, /^blob:/);
  assert.equal(sent.chips, 0);
  assert.equal(sent.readable, true);
  assert.equal(sent.shown, true);
});

test("preview text drafts survive same-tab refresh per session and clear after send or logout", async t => {
  const { cdp, go } = await openPreview(t);
  await go("#/sessions/moyu");
  await waitFor(() => cdp.eval(`!!document.querySelector('textarea[aria-label="消息"]')`));
  await cdp.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="消息"]');
    ta.value = "摸鱼草稿";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector('[data-d="as"]').click();
  })()`);
  await go("#/sessions/owner");
  await waitFor(() => cdp.eval(`!!document.querySelector('textarea[aria-label="消息"]')`));
  await cdp.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="消息"]');
    ta.value = "主人草稿";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await go("#/more");
  await cdp.send("Page.reload", { ignoreCache: true });
  await waitFor(() => cdp.eval(`document.readyState === "complete" && sessionStorage.getItem("hs-in") === "1"`));
  await go("#/sessions/moyu");
  await waitFor(() => cdp.eval(`!!document.querySelector('textarea[aria-label="消息"]')`));
  const moyu = await cdp.eval(`({
    text: document.querySelector('textarea[aria-label="消息"]').value,
    dest: document.querySelector(".comp")?.dataset.dest,
    keep: document.querySelector(".cr-keep")?.textContent || "",
  })`);
  assert.equal(moyu.text, "摸鱼草稿");
  assert.equal(moyu.dest, "self");
  assert.match(moyu.keep, /文字草稿/);
  assert.match(moyu.keep, /附件/);

  await go("#/sessions/owner");
  await waitFor(() => cdp.eval(`document.querySelector('textarea[aria-label="消息"]')?.value === "主人草稿"`));

  await cdp.eval(`document.querySelector(".comp").requestSubmit()`);
  await waitFor(() => cdp.eval(`document.querySelector('textarea[aria-label="消息"]').value === ""`));
  await cdp.send("Page.reload", { ignoreCache: true });
  await waitFor(() => cdp.eval(`document.readyState === "complete"`));
  await go("#/sessions/owner");
  await waitFor(() => cdp.eval(`!!document.querySelector('textarea[aria-label="消息"]')`));
  assert.equal(await cdp.eval(`document.querySelector('textarea[aria-label="消息"]').value`), "");

  await go("#/sessions/moyu");
  await waitFor(() => cdp.eval(`document.querySelector('textarea[aria-label="消息"]')?.value === "摸鱼草稿"`));
  await cdp.eval(`document.querySelector("[data-logout]").click()`);
  await waitFor(() => cdp.eval(`!!document.querySelector("dialog[open] [data-yes]")`));
  const logoutCopy = await cdp.eval(`document.querySelector("dialog[open]")?.textContent || ""`);
  assert.match(logoutCopy, /文字草稿和附件会一起清掉/);
  await cdp.eval(`document.querySelector("dialog[open] [data-yes]").click()`);
  await waitFor(() => cdp.eval(`!!document.querySelector('input[type=password]')`));
  await cdp.eval(`sessionStorage.setItem("hs-in","1"); location.hash = "#/sessions/moyu";`);
  await waitFor(() => cdp.eval(`!!document.querySelector('textarea[aria-label="消息"]')`));
  assert.equal(await cdp.eval(`document.querySelector('textarea[aria-label="消息"]').value`), "");
  assert.equal(await cdp.eval(`sessionStorage.getItem("hs-rd-draft:moyu")`), null);
});

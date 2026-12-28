import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
import { createRequire } from "node:module";
const { WebSocketServer, WebSocket } = createRequire(import.meta.url)("ws");
import { createFishDuplex } from "./fish-duplex.mjs";
import { createCompanionReply, createNormalSpeech } from "./companion-speech.mjs";

const ROUTE = "/api/companion/call";
const BUSY = "已有通话进行中，请先挂断";
const EXHAUSTED = "今天的低延迟通话时长已用完";
const LEDGER_ERROR = "无法核对今日通话额度，低延迟通话已暂停";
const INVALID = "通话请求无效，请重新拨打";
const SID_ERROR = "请重新登录后再拨打";
const DAY = 86400000, OFFSET = 8 * 3600000;
const failure = (http, message) => Object.assign(new Error(message), { http, status: http });
const attempt = fn => { try { return fn(); } catch {} };
const boundedInt = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const dayOf = now => Math.floor((now + OFFSET) / DAY);
const random = () => randomBytes(32).toString("hex");

// Reserve the whole permitted interval before opening a billed socket. A crash
// forfeits the unconfirmed portion instead of allowing it to be spent twice.
// Only day numbers, seconds and a random reservation id ever reach this file.
function timeBudget(dir, limit, now) {
  const root = path.resolve(dir), file = path.join(root, "minutes.sqlite");
  function store(write, fn) {
    let db;
    try {
      if (write) fs.mkdirSync(root, { mode: 0o700, recursive: true });
      const folder = fs.lstatSync(root, { throwIfNoEntry: false });
      if (!write && !folder) return fn(null);
      if (!folder?.isDirectory() || fs.realpathSync(root) !== root ||
          (process.platform !== "win32" && (folder.mode & 0o077))) throw Error();
      const stat = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!write && !stat) return fn(null);
      if (stat && (!stat.isFile() || stat.nlink !== 1)) throw Error();
      if (!stat) fs.closeSync(fs.openSync(file, "wx", 0o600));
      db = new DatabaseSync(file, { readOnly: !write, allowExtension: false, timeout: 200 });
      db.exec("PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY");
      if (write) {
        db.exec("CREATE TABLE IF NOT EXISTS usage(day INTEGER PRIMARY KEY, seconds INTEGER NOT NULL CHECK(seconds>=0), reservation TEXT) STRICT");
        db.exec("BEGIN IMMEDIATE");
      }
      const result = fn(db);
      if (write) db.exec("COMMIT");
      return result;
    } finally { db?.close(); }
  }
  function quota(db, at) {
    const day = dayOf(at);
    const used = db?.prepare("SELECT seconds FROM usage WHERE day=?").get(day)?.seconds ?? 0;
    if (!Number.isSafeInteger(used) || used < 0) throw Error();
    const remainingSeconds = Math.max(0, limit - used);
    // End before the upstream's 30 minute cutoff and before the local day changes.
    const maxSeconds = Math.min(1795, remainingSeconds, Math.floor(((day + 1) * DAY - OFFSET - at) / 1000));
    return { day, used, remainingSeconds, maxSeconds };
  }
  function reserve() {
    const id = random();
    const held = store(true, db => {
      const at = now(), q = quota(db, at);
      if (!q.maxSeconds) throw Error();
      db.prepare("INSERT OR REPLACE INTO usage(day, seconds, reservation) VALUES (?, ?, ?)").run(q.day, q.used + q.maxSeconds, id);
      return { ...q, at, clock: performance.now() };
    });
    return {
      seconds: held.maxSeconds,
      // Include startup and silent/muted time; always round up, never refund
      // another call's reservation, even after clock jumps or repeated closes.
      settle() {
        const elapsed = Math.max(now() - held.at, performance.now() - held.clock);
        const used = Math.min(held.maxSeconds, Math.max(1, Math.ceil(elapsed / 1000)));
        store(true, db => db.prepare("UPDATE usage SET seconds=?,reservation=NULL WHERE day=? AND reservation=?")
          .run(held.used + used, held.day, id));
      },
    };
  }
  return { read: () => store(false, db => quota(db, now())), reserve };
}

function originOK(req, sameOrigin) {
  try {
    sameOrigin(req);
    const h = req.headers, raw = h.origin;
    const url = new URL(raw);
    const host = String(h["x-forwarded-host"] || h.host || "").toLowerCase();
    const proto = h["x-forwarded-proto"] || (req.socket?.encrypted ? "https" : "");
    return raw === url.origin && url.host === host && (!proto || url.protocol === proto + ":") &&
      (url.protocol === "https:" || (url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)));
  } catch { return false; }
}

export function createCompanionCall({
  dir, isOwner, sameOrigin, cookieSid, getVoice, getPersona = () => "", subscriptionReady, generate, asr,
  dailyLimitSeconds = 1800, normalSeconds = 1800, now = Date.now,
  normalFactory = createNormalSpeech, lowFactory = createFishDuplex, normalTtsModel = "s3-pro-free",
  handshakeMs = 5000, connectMs = 16000, heartbeatMs = 7000,
} = {}) {
  if (!dir || !boundedInt(dailyLimitSeconds, 1800) || !boundedInt(normalSeconds, 3600) || !normalSeconds)
    throw failure(500, "请检查通话目录和时长配置");
  // Select the normal channel once per process. No body, WebSocket or chat text
  // can override it. A typo disables only normal calls.
  const normalTtsValid = normalTtsModel === "s3-pro-free" || normalTtsModel === "drama-3";
  const budget = timeBudget(dir, dailyLimitSeconds, now);
  const wss = new WebSocketServer({ noServer: true, clientTracking: false, perMessageDeflate: false, maxPayload: 3200 });
  const tickets = new Map(), calls = new Set(), attempts = [];
  let active, ownerServer, closed = false;
  function owner(req) {
    try { return isOwner(req) ? cookieSid(req) || null : null; } catch { return null; }
  }
  async function config() {
    let voice, reason = "";
    try {
      voice = await getVoice();
      if (!/^[a-f0-9]{32}$/.test(voice?.referenceId || "") || typeof voice?.key !== "string" || !/^[\x21-\x7e]{1,2048}$/.test(voice.key))
        reason = "请先配置 Fish 语音密钥和星野音色";
    } catch { reason = "无法读取 Fish 语音设置"; }
    if (!reason) {
      try {
        if (typeof generate !== "function" || await subscriptionReady() !== true) reason = "请先登录 ChatGPT 订阅账号";
      } catch { reason = "无法核对 ChatGPT 订阅登录状态"; }
    }
    if (reason) throw failure(503, reason);
    return { key: voice.key, referenceId: voice.referenceId };
  }
  async function checkAsr() {
    try { return typeof asr?.transcribe === "function" && (await asr.status()).configured === true; }
    catch { return false; }
  }
  async function status() {
    let reason = "";
    try { await config(); } catch (err) { reason = err.message; }
    if (closed) reason = "通话服务已关闭";
    else if (active) reason = BUSY;
    const normalReason = reason || (!normalTtsValid && "请核对普通通话语音模型配置") || (await checkAsr() ? "" : "请先配置 MiMo 语音识别");
    let q, lowReason = reason;
    try {
      q = budget.read();
      if (!q.maxSeconds && !lowReason) lowReason = EXHAUSTED;
    } catch { lowReason = LEDGER_ERROR; }
    return {
      normal: { ready: !normalReason, reason: normalReason, maxSeconds: normalSeconds, ttsModel: normalTtsValid ? normalTtsModel : null },
      low: { ready: !lowReason, reason: lowReason, maxSeconds: q?.maxSeconds ?? 0, remainingSeconds: q?.remainingSeconds ?? 0 },
    };
  }
  async function ticket(req, body) {
    const sid = owner(req);
    if (!sid) throw failure(401, SID_ERROR);
    if (!originOK(req, sameOrigin)) throw failure(403, "拒绝跨站通话请求");
    const mode = body?.mode;
    if (body?.confirm !== true || !["normal", "low"].includes(mode)) throw failure(400, "请先选择通话模式并确认费用");
    if (mode === "normal") {
      if (Object.keys(body).some(k => !["mode", "confirm", "normalTtsFeeConfirmed"].includes(k))) throw failure(400, INVALID);
      // An older tab promising free synthesis cannot grant paid consent.
      if (normalTtsModel === "drama-3" && body.normalTtsFeeConfirmed !== true)
        throw failure(428, "请刷新页面，确认普通通话的语音合成费用");
    }
    if (active) throw failure(409, BUSY);
    const time = now();
    while (attempts.length && time - attempts[0] >= 60000) attempts.shift();
    if (attempts.length >= 6) throw failure(429, "请稍等再拨打");
    attempts.push(time);
    const availability = (await status())[mode];
    if (active) throw failure(409, BUSY);
    if (!availability.ready || closed) throw failure(availability.reason === EXHAUSTED ? 429 : 503, availability.reason || INVALID);
    if (sid !== owner(req)) throw failure(401, SID_ERROR);
    for (const [id, t] of tickets) if (t.sid === sid || t.expires <= now()) tickets.delete(id);
    const id = random();
    tickets.set(id, { sid, mode, origin: req.headers.origin, expires: now() + 30000 });
    return { ticket: id };
  }

  function connected(ws, req) {
    const sid = owner(req);
    const ac = new AbortController();
    let phase = "start", provider, reply, lease, timer, beat, duration, muted = false, alive = true;
    let windowStart = performance.now(), controls = 0, bytes = 0, lastMic = windowStart;
    const call = { sid, finish };
    calls.add(call);
    function finish(reason = "通话已结束", error = false) {
      if (phase === "done") return;
      phase = "done";
      clearTimeout(timer); clearTimeout(duration); clearInterval(beat);
      ac.abort();
      attempt(() => provider?.close());
      attempt(() => reply?.close());
      // If settlement fails, keep the initial conservative reservation in place.
      attempt(() => lease?.settle());
      if (active === call) active = null;
      calls.delete(call);
      if (ws.readyState === WebSocket.OPEN) {
        const message = error ? { type: "error", message: reason } : { type: "end", reason };
        attempt(() => ws.send(JSON.stringify(message)));
        attempt(() => ws.close(error ? 1008 : 1000));
      }
      if (ws.readyState !== WebSocket.CLOSED) {
        const timeout = setTimeout(() => ws.terminate(), 1000);
        timeout.unref();
        ws.once("close", () => clearTimeout(timeout));
      }
    }
    const fail = reason => finish(reason, true);
    const disconnected = () => fail("通话连接已中断");
    const valid = () => !!sid && owner(req) === sid && !closed && !ac.signal.aborted;
    function send(data) {
      if (phase !== "live") return;
      if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 256 * 1024) return disconnected();
      try { ws.send(data, err => { if (err) disconnected(); }); } catch { disconnected(); }
    }
    function emit(event) {
      if (!["state", "caption", "interrupt"].includes(event?.type)) return;
      const data = JSON.stringify(event);
      if (data.length > 65536) return fail(INVALID);
      send(data);
    }
    function audio(data, sampleRate) {
      if (!data?.byteLength || data.byteLength > 1024 * 1024) return fail("通话音频无效");
      send(JSON.stringify({ type: "audio", format: sampleRate ? "pcm16" : "mp3", sampleRate }));
      send(data);
    }
    async function transcribe(buffer, { signal }) {
      signal.throwIfAborted();
      const source = Readable.from([buffer]);
      source.headers = { "content-type": "audio/wav", "content-length": String(buffer.byteLength) };
      const result = await asr.transcribe(source, sid, new URL("http://localhost/api/asr/transcribe?lang=zh"), { signal });
      signal.throwIfAborted();
      if (result?.status !== 200 || typeof result?.body?.text !== "string") throw Error();
      return result.body.text;
    }
    async function start({ ticket: id, mode }) {
      const t = tickets.get(id);
      if (!t || t.sid !== sid || t.mode !== mode || t.origin !== req.headers.origin || now() >= t.expires) return fail(INVALID);
      tickets.delete(id);
      if (active) return fail(BUSY);
      active = call;
      phase = "starting";
      clearTimeout(timer);
      timer = setTimeout(() => fail("通话连接超时"), connectMs);
      const voice = await config();
      if (mode === "normal" && !await checkAsr()) return fail("语音识别暂不可用");
      const persona = await getPersona();
      if (!valid()) return fail(SID_ERROR);
      reply = createCompanionReply({ generate, persona, signal: ac.signal });
      if (mode === "low") {
        try { lease = budget.reserve(); } catch { return fail(LEDGER_ERROR); }
      }
      const maxSeconds = lease?.seconds ?? normalSeconds;
      duration = setTimeout(() => finish("已达到本次通话时限"), maxSeconds * 1000);
      const make = mode === "low" ? lowFactory : normalFactory;
      provider = make({ ...voice, ...(mode === "normal" ? { ttsModel: normalTtsModel } : {}),
        transcribe, reply, signal: ac.signal, emit, audio, fail });
      await provider.ready;
      if (!valid()) return fail(SID_ERROR);
      clearTimeout(timer);
      phase = "live";
      lastMic = performance.now();
      send(JSON.stringify({ type: "ready", mode, maxSeconds }));
      emit({ type: "state", state: "listening" });
      beat = setInterval(() => {
        if (!valid()) return fail(SID_ERROR);
        if (!alive || (!muted && performance.now() - lastMic > 15000)) return disconnected();
        alive = false;
        try { ws.ping(); } catch { disconnected(); }
      }, heartbeatMs);
    }
    function input(raw, binary) {
      if (phase === "done") return;
      if (!valid()) return fail(SID_ERROR);
      const at = performance.now();
      if (at - windowStart >= 1000) { windowStart = at; bytes = controls = 0; }
      if (binary) {
        bytes += raw.length;
        if (phase !== "live" || !raw.length || raw.length % 640 || bytes > 64000) return fail(INVALID);
        if (!muted) { lastMic = at; provider.push(raw); }
        return;
      }
      if (raw.length > 512 || ++controls > 20) return fail(INVALID);
      const msg = JSON.parse(raw.toString("utf8"));
      if (msg?.type === "stop") return finish();
      if (phase === "start" && msg?.type === "start") {
        if (Object.keys(msg).some(k => !["type", "ticket", "mode"].includes(k))) return fail(INVALID);
        return void start(msg).catch(() => fail("无法接通，请检查订阅与语音设置"));
      }
      if (phase !== "live") return fail(INVALID);
      if (msg?.type === "mute" && typeof msg.value === "boolean") {
        muted = msg.value;
        lastMic = at;
        provider.mute(muted);
      } else if (msg?.type === "interrupt") provider.interrupt();
      else if (msg?.type === "played") provider.played?.();
      else fail(INVALID);
    }
    ws.on("error", disconnected);
    ws.on("close", () => finish());
    ws.on("pong", () => { alive = true; });
    ws.on("message", (raw, binary) => { try { input(raw, binary); } catch { fail(INVALID); } });
    timer = setTimeout(() => fail(INVALID), handshakeMs);
    if (!valid()) fail(SID_ERROR);
  }
  function upgrade(req, socket, head) {
    if (req.url !== ROUTE && ownerServer?.listenerCount("upgrade") > 1) return;
    const reject = status => socket.end("HTTP/1.1 " + status + "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
    if (closed || req.url !== ROUTE) return reject("404 Not Found");
    if (!originOK(req, sameOrigin)) return reject("403 Forbidden");
    if (!owner(req)) return reject("401 Unauthorized");
    if (calls.size >= 4) return reject("429 Too Many Requests");
    try { wss.handleUpgrade(req, socket, head, ws => connected(ws, req)); }
    catch { socket.destroy(); }
  }
  return {
    status, ticket,
    // A call holds the text slot from a usable ticket through the WebSocket handshake.
    busy: () => calls.size > 0 || [...tickets.values()].some(t => t.expires > now()),
    attach(server) {
      if (closed || ownerServer) throw failure(500, "通话服务已经启动或关闭");
      ownerServer = server;
      server.on("upgrade", upgrade);
    },
    logout(sid) {
      for (const [id, t] of tickets) if (t.sid === sid) tickets.delete(id);
      for (const c of calls) if (c.sid === sid) c.finish(SID_ERROR, true);
    },
    close() {
      if (closed) return;
      closed = true;
      ownerServer?.off("upgrade", upgrade);
      tickets.clear();
      for (const c of calls) c.finish();
      wss.close();
    },
  };
}

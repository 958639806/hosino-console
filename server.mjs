import { streamFile, serveStatic } from "./http-delivery.mjs";
// 星野控制台 hosino-console — 轻量后端：密码登录 + 网关 WS 代理（令牌只在服务端）
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import os from "node:os";
import { loadUsageEstimate } from "./usage-estimate.mjs";
import { createUsageService } from "./usage-service.mjs";
import { createWeeklyLetters } from "./weekly-letter.mjs";
import { createNookService, createNookSignals } from "./nook-state.mjs";
import { createConversationLab } from "./conversation-lab.mjs";
import { createOpinionService } from "./opinion-store.mjs";
import { readSkyMemories, composeSky, keywordMemories } from "./memory-sky.mjs";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
import { makeChatActions } from "./chat-actions.mjs"; // HOSINO-CHAT-ACTIONS v1
import { makeMemorySearch } from "./memory-search.mjs"; // HOSINO-MEMORY-SEARCH v1
import { makeAllowlist } from "./allowlist.mjs";
import { makeSecrets } from "./secrets.mjs";
import { makeModelAuth } from "./model-auth.mjs";
import { providerIds, credentialOf, modelRefs, readModelCatalog, chatRouteSelector } from "./model-status.mjs";
import { makeOpenaiApiModels, oaProviderEntry, OA_PROVIDER } from "./openai-api-models.mjs";
import { makePluginCenter } from "./plugin-center.mjs";
import { checkModelProbe, probeAuditLabel } from "./model-probe.mjs";
import { registerFiveFeatureRoutes, makeSameOrigin, profileRef } from "./five-features.mjs"; // HOSINO-CONSOLE-5FEATURES v2
const sameOrigin = makeSameOrigin();
import { makeOpenAIApiUsage } from "./openai-api-usage.mjs"; // HOSINO-OPENAI-API-USAGE v1
import { createReplyPerformance } from "./reply-performance.mjs";
import { createQqWhy } from "./qq-why.mjs";
import { groupAliasFor } from "./qq-why-journal.mjs";
import { createPromiseBook } from "./promise-book.mjs";
import { createSettingsHealth } from "./settings-health.mjs";
import { createSocialStore } from "./social-store.mjs";
import { createSettingChanges } from "./setting-changes.mjs";
import { createPersonaCompare } from "./persona-compare.mjs";
import { createPersonaEvidence } from "./persona-evidence.mjs";
import { readGatewayStart as readPersonaGatewayStart } from "./service-trends.mjs";
import { makePersonaRuntime, personaPluginStatus } from "./persona-runtime.mjs"; // HOSINO-PERSONA-RUNTIME v1
import { installCandidateRoutes } from "./meme-candidates.mjs"; // HOSINO-CANDIDATE-REVIEW v1
import { resolveXrayPort, listenEntries, countEstablished, xrayListenPorts } from "./xray-port.mjs"; // HOSINO-LINKPORT v1
import { assembleLinkStatus, resolveHy2Port } from "./link-status.mjs"; // HOSINO-LINK-REAL-STATUS v1
import { readProbeConfig, planProbeRun, knownLinkPorts, unconfiguredProbeResult } from "./link-probe.mjs";
import { createLinkReachability } from "./link-reachability.mjs";
import { createHostHealthSampler } from "./host-health.mjs";
import { createServiceTrends } from "./service-trends.mjs";
import { createServerStatusService } from "./server-status.mjs"; // HOSINO-SERVER-STATUS v1
import { createSub2apiStatusService } from "./sub2api-status.mjs"; // HOSINO-SUB2API-STATUS v1
import { createCompanionService } from "./companion-service.mjs";
import { createVoicePreview } from "./voice-preview.mjs";
import { makeAsr } from "./asr-mimo.mjs"; // HOSINO-ASR-MIMO v2
import { createQqAvatars } from "./qq-avatar.mjs";
import { createQqReplyTiming, isQqToolPlan, qqDeliveryFromLogs, qqHistoryScope } from "./qq-reply-timing.mjs";
import { createQqHostPhases } from "./qq-host-phases.mjs";
import { createConsoleLogs } from "./console-logs.mjs";
import { messageUsage } from "./message-usage.mjs";
import { estimateRecord as traceEstimateRecord } from "./usage-pricing.mjs";
import { createHistoryWindow } from "./history-window.mjs";
import { resolveQqSendTo, publicSessionDelivery } from "./qq-target-normalize.mjs"; // QQ-TARGET-NORMALIZE v1
const bcrypt = require("bcryptjs");

const PORT = +process.env.PORT || 18890;
const HASH = process.env.LOGIN_HASH;
const serverStatusService = createServerStatusService({ env: process.env, fetchImpl: globalThis.fetch.bind(globalThis) });
const sub2apiStatusService = createSub2apiStatusService(); // HOSINO-SUB2API-STATUS v1 只读

const CFG = process.env.OPENCLAW_CONFIG || path.join(os.homedir(), ".openclaw", "openclaw.json");
const STATE_DIR = process.env.OPENCLAW_HOME || path.dirname(CFG);
const qqAvatars = createQqAvatars({ configPath: CFG });
const usageEstimateService = createUsageService({ indexed: true, load: p => loadUsageEstimate({ ...p, aliasFile: ALIASES, stateDir: process.env.HOSINO_USAGE_STATE_DIR || path.dirname(CFG), priceFile: process.env.HOSINO_USAGE_PRICE_FILE, ledgerDir: process.env.HOSINO_USAGE_LEDGER_DIR || "/var/lib/hosino-usage" }) });
const GW = process.env.GATEWAY_URL || "wss://127.0.0.1:18789";
const QDRANT = process.env.QDRANT_URL || "http://127.0.0.1:6333";
const MEMCOL = process.env.MEM_COLLECTION || "memories";
const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
// 网关自签证书：只对这一条 wss 连接做证书固定（CA=该证书 + SHA-256 指纹比对），不再全局关闭 TLS 校验
const WS = require("ws");
const GW_CERT = process.env.GATEWAY_CERT || path.join(path.dirname(fileURLToPath(import.meta.url)), "gateway-cert.pem");
const GW_FP = (process.env.GATEWAY_FP || "").toUpperCase();
const gwTls = () => { const ca = fs.readFileSync(GW_CERT, "utf8"); const fp = GW_FP || new crypto.X509Certificate(ca).fingerprint256; return { ca, checkServerIdentity: (h, cert) => cert.fingerprint256 === fp ? undefined : new Error("网关证书指纹不匹配") }; };

// ---------- 登录 / 会话 ----------
const sessions = new Map(); // sid -> expires
const fails = new Map();    // ip -> {n, first, lockUntil}
const loginPending = new Set(); // 同一 IP 同时只验证一次，额外请求立即返回 429
const TTL = 7 * 864e5, WIN = 15 * 60e3, MAXF = 5;
const ipOf = r => (r.headers["x-real-ip"] || r.socket.remoteAddress || "").toString();
const cookieSid = r => (/(?:^|;\s*)hs_sid=([a-f0-9]{64})/.exec(r.headers.cookie || "") || [])[1];
const authed = r => { const s = cookieSid(r); const e = s && sessions.get(s); if (e && e > Date.now()) return s; if (s && sessions.delete(s)) historyWindows.logout(s); return null; };
setInterval(() => { const n = Date.now(); for (const [k, v] of sessions) if (v < n) { sessions.delete(k); historyWindows.logout(k); } for (const [k, v] of fails) if (!loginPending.has(k) && v.first + WIN <= n && v.lockUntil <= n) fails.delete(k); }, 60e3).unref();

// ---------- 网关客户端（单连接，自动重连） ----------
let ws = null, ready = null, seq = 0; const pend = new Map(); let gwHello = null;
const token = () => JSON.parse(fs.readFileSync(CFG, "utf8")).gateway.auth.token;
function connect() {
  if (ready) return ready;
  let resolve, reject, s, timer, settled = false, failed = false, challenged = false;
  const attempt = new Promise((res, rej) => { resolve = res; reject = rej; });
  ready = attempt;
  const fail = e => {
    if (failed) return; failed = true; clearTimeout(timer);
    if (ready === attempt) { ready = null; ws = null; gwHello = null; }
    const waiting = [];
    for (const [id, p] of pend) if (p.socket === s) { pend.delete(id); waiting.push(p); }
    if (!settled) { settled = true; reject(e); }
    for (const p of waiting) p.rej(e);
    try { s?.close(); } catch {}
  };
  try {
    s = new WS(GW, gwTls());
    timer = setTimeout(() => fail(new Error("网关握手超时")), 8000);
    s.onmessage = e => {
      if (failed) return;
      let d; try { d = JSON.parse(e.data); } catch { return; }
      try {
        if (d.event === "connect.challenge") {
          if (challenged || settled) return; challenged = true;
          const authToken = token(), id = "c" + (++seq);
          pend.set(id, { socket: s, res: p => { clearTimeout(timer); gwHello = p; ws = s; settled = true; resolve(s); }, rej: fail });
          s.send(JSON.stringify({ type: "req", id, method: "connect", params: { minProtocol: 4, maxProtocol: 4, client: { id: "gateway-client", displayName: "hosino-console", version: "1.0", platform: "linux", mode: "backend" }, role: "operator", scopes: ["operator.admin"], caps: ["model-selection-policy"], auth: { token: authToken } } }));
          return;
        }
        if (d.type === "res" && pend.has(d.id)) { const p = pend.get(d.id); if (p.socket !== s) return; if (p.accepted && d.ok && d.payload?.status === "accepted") { p.accepted(d.payload); return; } pend.delete(d.id); d.ok ? p.res(d.payload) : p.rej(Object.assign(new Error(d.error?.message || "网关错误"), { code: d.error?.code })); }
      } catch (e) {
        fail(e);
      }
    };
    s.onclose = () => fail(new Error("网关连接关闭"));
    s.onerror = () => fail(new Error("网关连接错误"));
  } catch (e) {
    fail(e);
  }
  return attempt;
}
async function call(method, params = {}, timeout = 15000) {
  const s = await connect(); const id = "r" + (++seq);
  return new Promise((res, rej) => {
    const t = setTimeout(() => { pend.delete(id); rej(new Error("网关调用超时：" + method)); }, timeout);
    pend.set(id, { socket: s, res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
    try { s.send(JSON.stringify({ type: "req", id, method, params })); }
    catch (e) { pend.delete(id); clearTimeout(t); rej(e); }
  });
}
const cache = new Map();
async function cached(key, ttl, fn) {
  const c = cache.get(key);
  if (c?.p) return c.p;
  if (c && c.t + ttl > Date.now()) return c.v;
  // An invalidated read must not repopulate the cache or evict a later request.
  const pending = { t: 0, p: fn() };
  cache.set(key, pending);
  try {
    const v = await pending.p;
    if (cache.get(key) === pending) cache.set(key, { t: Date.now(), v });
    return v;
  } catch (error) {
    if (cache.get(key) === pending) cache.delete(key);
    throw error;
  }
}

// ---------- 脱敏 ----------
// HOSINO-REDACT v2（console-5features）：一套字段名规则，redact()（对象）和 redactText()（文本）共用。
// 覆盖（不分大小写）：token / secret / password / apiKey / authorization / bearer / cookie / credential / private，
// 以及字段名恰好是 value、key、ak、sk，或以 _KEY / _AK / _SK（含 -）结尾。会话键（agent:… 形式）不算密钥，照常显示。
const SECRET = /(token|secret|password|passwd|api[-_]?key|apikey|cookie|private|credential|authorization|bearer|appsecret|clientsecret)/i;
const SECRET_NAME_EXACT = /^(?:value|key|ak|sk)$/i, SECRET_NAME_SUFFIX = /[_-](?:key|ak|sk)$/i, SAFE_REF = /^(?:agent|person|group|name|peer|qqbot|cron|hook|channel|subagent):[A-Za-z0-9:_.@\/-]+$/; // 会话键 / 记忆主体键之类的引用，不是密钥
const isSecretKey = k => typeof k === "string" && k !== "" && (SECRET.test(k) || SECRET_NAME_EXACT.test(k) || SECRET_NAME_SUFFIX.test(k));
function redact(v, k = "") {
  if (Array.isArray(v)) return v.map(x => redact(x, k));
  if (v && typeof v === "object") { const o = {}; for (const [kk, vv] of Object.entries(v)) o[kk] = redact(vv, kk); return o; }
  if (typeof v === "string" && v.length && isSecretKey(k) && !(SECRET_NAME_EXACT.test(k) && SAFE_REF.test(v))) return "••••••（已隐藏）";
  if (typeof v === "string" && /^(sk-|xai-|ghp_|eyJ)[A-Za-z0-9._-]{16,}/.test(v)) return "••••••（已隐藏）";
  return v;
}

// ---------- 聊天记录 v2.3：工具调用链 + 投递标注 ----------
const SECRET_TXT = [
  [/\b(sk-[A-Za-z0-9_-]{12,}|xai-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[abposr]-[A-Za-z0-9-]{10,})/g, "••••••"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, "••••••"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, "••••••(私钥已隐藏)"],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+\/=-]{8,}/gi, "$1 ••••••"],
  [/((?:^|[\s"'{,;])(?:set-)?cookie["']?\s*[:=]\s*["']?)[^\n"']{4,}/gi, "$1••••••"],
  [/((?:access_?token|refresh_?token|id_?token|api[_-]?key|apikey|secret|password|passwd|client_?secret|app_?secret|authorization|private_?key|token)["']?\s*[:=]\s*["']?)[^\s"',;&}]{4,}/gi, "$1••••••"],
  // 同 redact() 的字段名规则：value / key / ak / sk 恰好这个词，或 *_KEY / *_AK / *_SK
  [/(\b(?:value|key|ak|sk|[A-Za-z0-9]+[_-](?:key|ak|sk))\\?["']?\s*[:=]\s*\\?["']?)(?!(?:agent|person|group|name|peer|qqbot|cron|hook|channel|subagent):)[^\s"'\\,;&}]{4,}/gi, "$1••••••"],
];
// 运行中已知的密钥原值（如记忆 embedding 解析出的 key）：所有错误响应和日志再按原值擦一遍。只存内存，不落盘。
const KNOWN_SECRETS = new Set();
const rememberSecret = v => { if (typeof v === "string" && v.length >= 6) { if (!KNOWN_SECRETS.has(v)) historyWindows.clearRendered(); KNOWN_SECRETS.add(v); if (KNOWN_SECRETS.size > 64) KNOWN_SECRETS.delete(KNOWN_SECRETS.values().next().value); } };
const scrubKnown = s => { let t = String(s ?? ""); for (const v of KNOWN_SECRETS) for (const f of [v, encodeURIComponent(v), JSON.stringify(v).slice(1, -1), Buffer.from(v).toString("base64").replace(/=+$/, "")]) if (f) t = t.split(f).join("••••••"); return t; };
const redactText = s => { s = scrubKnown(s); for (const [re, to] of SECRET_TXT) s = s.replace(re, to); return s; };
const clip = (v, n) => { let s = typeof v === "string" ? v : JSON.stringify(v, null, 1); if (s === undefined) s = ""; s = redactText(s); return s.length > n ? { text: s.slice(0, n), truncated: true, length: s.length } : { text: s, truncated: false, length: s.length }; };
const resultText = c => typeof c === "string" ? c : Array.isArray(c) ? c.map(b => b?.type === "text" ? b.text : b?.type === "image" ? "[图片]" : JSON.stringify(b)).join("\n") : JSON.stringify(c);
const isToolBlock = b => b && ["toolCall", "toolcall", "tool_use", "toolUse", "functionCall"].includes(b.type);
const isResBlock = b => b && ["tool_result", "toolResult"].includes(b.type);
const textOf = m => typeof m.content === "string" ? m.content : Array.isArray(m.content) ? m.content.filter(b => b?.type === "text").map(b => b.text).join("\n") : "";
// qq-send-ok 日志。所有消费者共享一个增量索引，严格按同一条入站消息查证。
const consoleLogs = createConsoleLogs({ configFile: CFG, background: true });
function sendOkIds() {
  return { from: consoleLogs.from, lookup: (trig, key, sess, meta) => qqDeliveryFromLogs(consoleLogs, trig, key, sess, meta) };
}
const historyWindows = createHistoryWindow({ isResBlock, isToolBlock, clip, resultText, redactText, redact, senderOf, messageUsage, publicModelId: value => publicModelId(value) });
function readHistory(key, req) {
  return historyWindows.read(key, req && cookieSid(req),
    () => call("chat.history", { sessionKey: key, limit: 1000 }, 20000));
}
function buildHistory(raw, sess) {
  return formatHistory(raw, sess, historyWindows.project(raw));
}
function formatHistory(raw, sess, view, key = raw.sessionKey || sess?.key) {
  const qq = /:qqbot:/i.test(key) || [sess?.deliveryContext?.channel, sess?.delivery?.context?.channel, sess?.channel, sess?.lastChannel]
    .some(c => typeof c === "string" && c.toLowerCase() === "qqbot");
  const log = qq ? sendOkIds() : null;
  const { out, trigs, deliveryMeta, inputs, sourceRows } = view;
  // inputs already counts genuine inbound turns before paging. Gateway IDs
  // occupy a separate namespace and can also repeat on omitted tool rows.
  const duplicates = new Set();
  if (qq) {
    const ids = new Set();
    for (const row of raw.messages || []) {
      const id = row?.__openclaw?.id;
      if (typeof id !== "string" && !Number.isSafeInteger(id)) continue;
      const value = String(id);
      if (ids.has(value)) duplicates.add(value);
      ids.add(value);
    }
  }
  const changed = raw.sessionId && sess?.sessionId && raw.sessionId !== sess.sessionId;
  // 投递判定
  const turns = new Map(); for (const e of out) if (e.role === "assistant") { (turns.get(e.turnId) || turns.set(e.turnId, []).get(e.turnId)).push(e); }
  const trigOf = trigs;
  // A requested tool can be refused. Never treat a plan as proof of a silent delivery.
  const silencePlan = new Set();
  for (const e of out) if (e.tools?.some(t => /(?:^|__)stay_silent$/.test(t.name || ""))) silencePlan.add(e.turnId);
  for (const [tid, list] of turns) {
    const trig = trigOf.get(tid); const tr = trig?.__openclaw?.transport; const runId = tr?.messageId;
    const trigText = typeof trig?.content === "string" ? trig.content : "";
    const texts = list.filter(e => e.model !== "delivery-mirror" && textOf(e).trim());
    const final = texts[texts.length - 1];
    for (const e of list) {
      const t = textOf(e).trim(); const set = (d, r, c) => { e.delivery = d; e.deliveryReason = r; e.deliveryConfidence = c; };
      if (!t) { e.delivery = null; continue; }               // 纯工具调用消息，无可投递文本
      if (qq && (changed || inputs.get(runId) > 1 || (e.id != null && duplicates.has(String(e.id))))) {
        e.turnConflict = true;
        set("unknown", "no-send-ok-log", "low");
        continue;
      }
      if (e.model === "delivery-mirror") { /not confirmed/i.test(t) ? set("unknown", "mirror-unconfirmed", "low") : set("sent", "delivery-mirror", "high"); continue; }
      if (!qq) { set("silent", "no-channel", "high"); continue; }
      if (traceSilenceToken(t)) {
        const code = log.lookup(trig, key, sess, deliveryMeta?.get(e));
        if (code === "sent" || code === "conflict" || !traceSilenceMarker(sourceRows?.get(e) || e)) {
          e.turnConflict=true;
          set("unknown", "uncertain-silence", "low");
        } else set("silent", "silent-token", "high");
        continue;
      }
      if (!tr || trig.role !== "user") { /^Cache keepalive only/.test(trigText) ? set("silent", "keepalive", "high") : set("unknown", "non-channel-trigger", "low"); continue; }
      if (e !== final) { set("unknown", "intermediate-text", "low"); continue; }
      const replyMeta = deliveryMeta.get(e);
      const evidence = log.lookup(trig, key, sess, replyMeta);
      if (evidence === "conflict") e.turnConflict = true;
      if (evidence === "sent" && texts.length === 1) { set("sent", "qq-send-ok", "high"); continue; }
      if (evidence || texts.length !== 1 || silencePlan.has(tid)) { set("unknown", "no-send-ok-log", "low"); continue; }
      set("sent", "final-reply-inferred", "medium");
    }
  }
  for (const e of out) if (e.role === "custom" && e.kind === "run-failed-before-reply") { e.delivery = "silent"; e.deliveryReason = "run-failed"; e.deliveryConfidence = "high"; }
  return { sessionKey: raw.sessionKey || key, channel: qq ? "qqbot" : null,
    sendLogFrom: qq && qqHistoryScope(key, sess) === "group" ? log.from || null : null,
    hasMore: raw.hasMore, totalMessages: raw.totalMessages, messages: out };
}

// ---------- 主机指标 ----------
let lastCpu = null;
function cpuPct() { const l = fs.readFileSync("/proc/stat", "utf8").split("\n")[0].split(/\s+/).slice(1).map(Number); const idle = l[3] + l[4], tot = l.reduce((a, b) => a + b, 0); let p = null; if (lastCpu) p = 100 * (1 - (idle - lastCpu.idle) / Math.max(1, tot - lastCpu.tot)); lastCpu = { idle, tot }; return p; }
cpuPct();
function mem() { const m = {}; for (const l of fs.readFileSync("/proc/meminfo", "utf8").split("\n")) { const [k, v] = l.split(/:\s+/); if (v) m[k] = parseInt(v) * 1024; } return { total: m.MemTotal, available: m.MemAvailable, swapTotal: m.SwapTotal, swapFree: m.SwapFree }; }
function disk() { const s = fs.statfsSync("/"); return { total: s.blocks * s.bsize, free: s.bavail * s.bsize }; }
const gwUnit = () => new Promise(r => execFile("ps", ["-o", "pid=,etimes=,rss=,%cpu=", "-p", String(gwHello?.server?.pid || sysPid || 0)], (e, o) => { const [pid, et, rss, cpu] = (o || "").trim().split(/\s+/); r(pid ? { pid: +pid, uptimeSec: +et, rssBytes: rss * 1024, cpu: +cpu } : null); }));
let sysPid = 0;

// ---------- 记忆（Qdrant 只读） ----------
async function q(p, body) { const r = await fetch(QDRANT + p, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}); if (!r.ok) throw new Error("Qdrant " + r.status); return (await r.json()).result; }
const runX = (cmd, args, t = 5000) => new Promise(r => execFile(cmd, args, { timeout: t, maxBuffer: 1 << 20 }, (e, o, er) => r({ e: e ? (String(er || e.message).trim().slice(0, 200)) : null, o: o || "" })));
const VPN_UNITS = ["openclaw-xray-reality", "openclaw-xray-reality-8444", "hysteria2-temp", "hysteria2-udp443", "openclaw-wireguard-la", "openclaw-wireguard-phone"];
const vpnStatus = () => cached("vpn", 30e3, async () => {
  const errors = [], now = Date.now();
  const reachability = linkReachability();
  const shown = await Promise.all(VPN_UNITS.map(async name => { const x = await runX("systemctl", ["show", name, "-p", "ActiveState,SubState,ActiveEnterTimestamp,MainPID"]); const kv = Object.fromEntries(x.o.trim().split("\n").filter(Boolean).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)])); if (x.e) errors.push(name + ": " + x.e); const since = kv.ActiveEnterTimestamp ? Date.parse(kv.ActiveEnterTimestamp.replace(/ [A-Z]+$/, "")) || null : null; const pid = /^[1-9]\d*$/.test(kv.MainPID || "") ? +kv.MainPID : null; return { name, active: kv.ActiveState === "active", state: kv.ActiveState || null, sub: kv.SubState || null, since: kv.ActiveEnterTimestamp || null, sinceMs: since, pid }; }));
  let wireguard = null, wgJson = null; const w = await runX("sudo", ["-n", "/usr/local/sbin/hosino-wg-status"]);
  if (w.e) errors.push("wg: " + w.e); else try { const j = JSON.parse(w.o); wgJson = j; const nowSec = Math.floor(now / 1000); const ifs = (j.interfaces || []).map(i => ({ ...i, peers: (i.peers || []).map(p => ({ ...p, online: !!p.latestHandshake && nowSec - p.latestHandshake < 180, handshakeAgoSec: p.latestHandshake ? nowSec - p.latestHandshake : null })) })); wireguard = { interfaces: ifs, onlinePeers: ifs.reduce((a, i) => a + i.peers.filter(p => p.online).length, 0), totalPeers: ifs.reduce((a, i) => a + i.peers.length, 0) }; if (wgJson) wgJson = { ...wgJson, interfaces: ifs }; } catch (e) { errors.push("wg parse: " + e.message); }
  const l = await runX("ss", ["-Hltnup"]); if (l.e) errors.push("ss -l: " + l.e);
  const xpid = shown.find(s => s.name === "openclaw-xray-reality")?.pid;
  const readCfg = () => { try { return JSON.parse(fs.readFileSync("/run/credentials/openclaw-xray-reality.service/config.json", "utf8")); } catch { return null; } };
  const cfg = readCfg();
  const xrayPort = resolveXrayPort({ ssLntp: l.o, pid: xpid, config: cfg, envPort: process.env.HOSINO_XRAY_PORT });
  const hy2Port = resolveHy2Port({ envPort: process.env.HOSINO_HY2_PORT });
  const c = await runX("ss", ["-Htn", "state", "established", "( sport = :" + xrayPort + " )"]); if (c.e) errors.push("ss est: " + c.e);
  const c8444 = await runX("ss", ["-Htn", "state", "established", "( sport = :8444 )"]); if (c8444.e) errors.push("ss est 8444: " + c8444.e);
  const hx = wgJson?.xray || null;
  return assembleLinkStatus({
    now,
    units: shown,
    ssListen: l.e ? "" : l.o,
    estabByKey: {
      ["tcp:" + xrayPort]: c.e ? { ok: false, reason: "ss_failed" } : { ok: true, text: c.o },
      "tcp:8444": c8444.e ? { ok: false, reason: "ss_failed" } : { ok: true, text: c8444.o },
    },
    xrayPort,
    hy2Port,
    xray8444Port: 8444,
    hy2443Port: 443,
    wgJson,
    hx,
    xrayStatsApi: !!(cfg && "stats" in cfg && "api" in cfg) || !!(hx && hx.config && hx.config.statsApi),
    reachability: await reachability,
    errors,
  });
});
const memAll = () => cached("memall", 10 * 60e3, async () => {
  const out = []; let off = null;
  do { const r = await q(`/collections/${MEMCOL}/points/scroll`, { limit: 1000, offset: off, with_vector: false, with_payload: ["data", "createdAt", "updatedAt", "user_id", "oc_visibility", "oc_source_channel", "oc_stated_by", "oc_subject_id", "source_session_key", "source_openid_or_peer", "channel"] }); for (const p of r.points) out.push({ id: p.id, ...p.payload }); off = r.next_page_offset; } while (off);
  out.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))); return out;
});

// ---------- Claude 用量（只读 CLI 凭据，绝不刷新/写入/输出令牌） ----------
const CLAUDE_CRED = process.env.CLAUDE_CREDENTIALS || path.join(os.homedir(), ".claude", ".credentials.json");
const clampP = n => Math.max(0, Math.min(100, Number(n)));
const tsOf = v => { const t = Date.parse(v); return Number.isFinite(t) ? t : undefined; };
function claudeWin(w, label, reset = true) { if (!w || typeof w !== "object" || !Number.isFinite(Number(w.utilization)) || w.utilization === null) return null; return { label, usedPercent: clampP(w.utilization), ...(reset && w.resets_at ? { resetAt: tsOf(w.resets_at) } : {}) }; }
const claudeUsage = () => cached("claude", 120e3, async () => {
  const base = { provider: "anthropic", displayName: "Claude" };
  const na = why => ({ ...base, windows: [], error: why, summary: "暂不可用" });
  let o; try { o = JSON.parse(fs.readFileSync(CLAUDE_CRED, "utf8")).claudeAiOauth || {}; } catch { return na("读取 CLI 凭据失败"); }
  const tok = typeof o.accessToken === "string" ? o.accessToken : "";
  if (!tok) return na("CLI 未登录");
  if (o.expiresAt && +o.expiresAt < Date.now()) return na("令牌已过期，等待 Claude CLI 自行刷新");
  try {
    const r = await fetch("https://api.anthropic.com/api/oauth/usage", { headers: { Authorization: "Bearer " + tok, "User-Agent": "hosino-console", Accept: "application/json", "anthropic-version": "2023-06-01", "anthropic-beta": "oauth-2025-04-20" }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return na("Anthropic 返回 HTTP " + r.status);
    const u = await r.json();
    const windows = [claudeWin(u.five_hour, "5h"), claudeWin(u.seven_day, "Week"), claudeWin(u.seven_day_sonnet, "Sonnet") || claudeWin(u.seven_day_opus, "Opus")].filter(Boolean);
    const plan = o.subscriptionType ? o.subscriptionType[0].toUpperCase() + o.subscriptionType.slice(1) : undefined;
    const ex = u.extra_usage;
    const billing = ex?.is_enabled && Number.isFinite(ex.used_credits) && Number.isFinite(ex.monthly_limit) ? [{ type: "budget", used: ex.used_credits / 100, limit: ex.monthly_limit / 100, unit: (ex.currency || "USD").toUpperCase(), period: "month" }] : undefined;
    const summary = windows.map(w => `${w.label} ${Math.round(w.usedPercent)}%`).join(" · ") || "暂无额度窗口";
    return { ...base, windows, ...(plan ? { plan } : {}), ...(billing ? { billing } : {}), summary };
  } catch (e) { return na(e?.name === "TimeoutError" ? "请求超时" : "网络错误"); }
});

// ---------- 小米 MiMo Token Plan 用量（控制台 Cookie，非公开接口；绝不输出/记录 Cookie，不用 tp- Key） ----------
const MIMO_BASE = "https://platform.xiaomimimo.com/api/v1";
const mimoNum = v => { const n = Number(v); return Number.isFinite(n) ? n : undefined; };
const mimoTs = v => { if (v == null || v === "") return undefined; const n = Number(v); if (Number.isFinite(n)) return n < 1e12 ? n * 1000 : n; const t = Date.parse(v); return Number.isFinite(t) ? t : undefined; };
const MIMO_LABEL = { plan_total_token: "套餐总额度", month_total_token: "本月额度" };
const mimoUsage = () => cached("mimo", 10 * 60e3, async () => {
  const na = why => ({ windows: [], error: why, summary: "暂不可用（Cookie 过期，请重新粘贴）" });
  const ck = (process.env.MIMO_COOKIE || "").trim().replace(/^cookie:\s*/i, "");
  if (!ck || !/api-platform_serviceToken=/.test(ck)) return na("未配置 MiMo Cookie");
  const get = async p => { const r = await fetch(MIMO_BASE + p, { headers: { Cookie: ck, Accept: "application/json", "Accept-Language": "zh-CN", "User-Agent": "hosino-console" }, signal: AbortSignal.timeout(10000), redirect: "manual" }); if (!r.ok) return { _status: r.status }; try { return await r.json(); } catch { return { _status: "非 JSON" }; } };
  try {
    const [u, d] = await Promise.all([get("/tokenPlan/usage"), get("/tokenPlan/detail").catch(() => null)]);
    if (u._status || (u.code != null && u.code !== 0)) return na(u._status ? "MiMo 返回 " + u._status : "MiMo 错误码 " + u.code);
    const usage = u.data?.usage || u.data?.monthUsage || {};
    const dd = d && !d._status && (d.code == null || d.code === 0) ? (d.data || {}) : {};
    const resetAt = mimoTs(typeof dd.currentPeriodEnd === "string" && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(dd.currentPeriodEnd) ? dd.currentPeriodEnd.replace(" ", "T") + "+08:00" : dd.currentPeriodEnd) ?? mimoTs(dd.periodEndTime ?? dd.periodEnd ?? dd.expireTime ?? dd.expiredTime ?? dd.endTime ?? dd.expireAt);
    const plan = dd.planName || dd.planCode || dd.plan || undefined;
    const windows = []; const parts = [];
    for (const it of Array.isArray(usage.items) ? usage.items : []) {
      const used = mimoNum(it.used), limit = mimoNum(it.limit); if (!limit) continue;
      const label = MIMO_LABEL[it.name] || it.name || "额度";
      windows.push({ label, usedPercent: clampP(100 * used / limit), used, limit, ...(resetAt ? { resetAt } : {}) });
      parts.push(`${label} ${(used / 1e8).toFixed(2)} / ${(limit / 1e8).toFixed(2)} 亿 Credits`);
    }
    if (!windows.length) return { windows: [], summary: "MiMo 未返回额度数据", ...(plan ? { plan } : {}) };
    return { windows, ...(plan ? { plan: String(plan) } : {}), summary: parts.join(" · ") };
  } catch (e) { return na(e?.name === "TimeoutError" ? "请求超时" : "网络错误"); }
});
const openaiApiUsage = makeOpenAIApiUsage({ cached, fs, env: process.env, fetch });

// ---------- v2：写操作审计 / 确认 ----------
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OPSLOG = path.join(ROOT, "logs", "ops.log"), BACKUPS = path.join(ROOT, "backups");
const httpErr = (code, msg) => Object.assign(new Error(msg), { http: code });
const need = (b, ...ks) => { for (const k of ks) if (b?.[k] == null || b[k] === "") throw httpErr(400, "缺少参数：" + k); };
const confirmOk = b => { if (b?.confirm !== true) throw httpErr(400, "需要 confirm:true 确认"); };
// Error messages are untrusted gateway output. Audit only locally defined codes.
const OP_ERROR_CODES = new Set(["quiet_window", "unknown_model", "rate_limited", "busy", "restart_required", "not_whitelisted", "baseHash_mismatch", "plan_expired", "conflict", "oauth_managed", "inline_key", "credential_write_failed", "attachments_unsupported", "DUPLICATE", "too_many_attachments", "rate_session", "rate_hour", "rate_day", "dup_id", "dup_name", "locked"]);
const normalizedEscapes = s => s.replace(/%[\da-f]{2}/gi, x => x.toUpperCase()).replace(/\\u([\da-f]{4})/gi, (_, h) => "\\u" + h.toUpperCase());
function redactKnownSecrets(value, secrets = []) {
  let text = normalizedEscapes(String(value ?? "")); const variants = new Set();
  for (const secret of secrets) {
    if (typeof secret !== "string" || !secret) continue;
    const forms = [secret, JSON.stringify(secret).slice(1, -1), secret.split("").map(c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")).join("")];
    try { forms.push(encodeURIComponent(secret), encodeURI(secret), new URLSearchParams({ v: secret }).toString().slice(2)); } catch {}
    const base64 = Buffer.from(secret).toString("base64"); forms.push(base64, base64.replace(/=+$/, ""), Buffer.from(secret).toString("base64url"));
    for (const form of forms) { variants.add(normalizedEscapes(form)); variants.add(normalizedEscapes(JSON.stringify(form).slice(1, -1))); variants.add(normalizedEscapes(form.replace(/\//g, "\\/"))); }
  }
  for (const variant of [...variants].sort((a, b) => b.length - a.length)) text = text.split(variant).join("••••••");
  return text;
}
const operationText = (value, secrets = [], limit = 300) => redactText(redactKnownSecrets(value, secrets)).replace(/\s+/g, " ").trim().slice(0, limit);
const operationErrorCode = err => OP_ERROR_CODES.has(err?.code) ? err.code : Number.isInteger(err?.http) && err.http >= 400 && err.http <= 599 ? "http_" + err.http : "operation_failed";
function opLog(req, ep, target, ok, err, secrets = []) {
  try { fs.mkdirSync(path.dirname(OPSLOG), { recursive: true, mode: 0o700 }); const line = JSON.stringify({ t: new Date().toISOString(), ip: req ? ipOf(req) : "", ep, target: operationText(target, secrets, 200), ok, ...(err ? { err: operationErrorCode(err) } : {}) }) + "\n"; fs.appendFileSync(OPSLOG, line, { mode: 0o600 }); fs.chmodSync(OPSLOG, 0o600); } catch {}
}
const dropCache = (...pre) => { historyWindows.invalidate(pre); for (const k of [...cache.keys()]) if (pre.some(p => k.startsWith(p))) cache.delete(k); };
// 包装写操作：确认、审计、清缓存
// HOSINO-QUIET-WINDOW v1：每天 21:55-22:10（含两端，新加坡时间）只拦写操作/重启，读不拦。HOSINO_QUIET_WINDOW=off 关闭。
const QUIET = (() => { const v = process.env.HOSINO_QUIET_WINDOW ?? "21:55-22:10"; const m = /^(\d\d):(\d\d)-(\d\d):(\d\d)$/.exec(v); return m ? { a: +m[1] * 60 + +m[2], b: +m[3] * 60 + +m[4] } : null; })();
const QUIET_READ_EPS = new Set(["models.ping", "models.auth.login.cancel"]); // 检测和登录清理不写配置、不重启
function quietLeftMs(now = Date.now()) {
  if (!QUIET) return 0; const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(now)).map(x => [x.type, +x.value]));
  const m = (p.hour % 24) * 60 + p.minute; if (m < QUIET.a || m > QUIET.b) return 0; return ((QUIET.b - m + 1) * 60 - p.second) * 1000;
}
const quietGuard = ep => { if (QUIET_READ_EPS.has(ep)) return; const left = quietLeftMs(); if (left > 0) throw Object.assign(httpErr(423, "每天 21:55-22:10（新加坡时间）是静默窗口，暂停写操作和重启，读不受影响"), { code: "quiet_window", body: { retryAfterMs: left } }); };
const W = (ep, target, fn, { confirm = false, drop = [] } = {}) => async (u, b, req) => {
  b = b || {}; const tg = typeof target === "function" ? target(b) : target; const secrets = Object.entries(b).filter(([k, v]) => /^(?:apiKey|value|password|token|secret|clientSecret)$/i.test(k) && typeof v === "string").flatMap(([, v]) => [v, v.trim()]);
  try { quietGuard(ep); if (confirm) confirmOk(b); const r = await fn(b, u, req); dropCache(...drop); opLog(req, ep, tg, true, null, secrets); return r ?? { ok: true }; }
  catch (e) { opLog(req, ep, tg, false, e, secrets); throw e; }
};
const qi = (u, k, d, max) => { const v = parseInt(u.searchParams.get(k)); return Number.isFinite(v) && v > 0 ? Math.min(max || v, v) : d; };

// ---------- v2.1：媒体预览 / QQ 直发 ----------
const MEDIA_ROOT = process.env.MEDIA_ROOT || path.join(STATE_DIR, "media");
const MEDIA_HOSTS = new Set((process.env.MEDIA_HOSTS || "qqbot.ugcimg.cn").split(",").map(x => x.trim()).filter(Boolean));
const MEDIA_MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".amr": "audio/amr", ".silk": "application/octet-stream", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8", ".json": "text/plain; charset=utf-8", ".pdf": "application/pdf", ".zip": "application/zip" };
const inlineOk = ct => /^(image\/(jpeg|png|gif|webp|bmp)|audio\/|video\/)/.test(ct);
let mediaRootReal = null;
function mediaHeaders(ct, name, len) { const inl = inlineOk(ct); return { "content-type": inl ? ct : (ct.startsWith("text/plain") ? ct : "application/octet-stream"), "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "content-disposition": `${inl ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`, ...(len != null ? { "content-length": String(len) } : {}) }; }
async function serveMedia(req, res, u) {
  const p = u.searchParams.get("path"), url = u.searchParams.get("url");
  if (p) {
    if (!path.isAbsolute(p) || p.includes("\0")) return send(res, 400, { error: "path 必须是绝对路径" });
    try { mediaRootReal ??= fs.realpathSync(MEDIA_ROOT); } catch { return send(res, 404, { error: "媒体目录不存在" }); }
    let real; try { real = fs.realpathSync(p); } catch { return send(res, 404, { error: "文件不存在" }); }
    if (!real.startsWith(mediaRootReal + path.sep)) return send(res, 403, { error: "只允许访问网关媒体目录" });
    const st = fs.statSync(real); if (!st.isFile()) return send(res, 404, { error: "不是文件" });
    const ct = MEDIA_MIME[path.extname(real).toLowerCase()] || "application/octet-stream";
    const h = mediaHeaders(ct, path.basename(real)); h["accept-ranges"] = "bytes";
    return streamFile(res, real, h, req.headers.range);
  }
  if (url) {
    let t; try { t = new URL(url); } catch { return send(res, 400, { error: "url 无效" }); }
    if (!/^https?:$/.test(t.protocol) || !MEDIA_HOSTS.has(t.hostname) || t.port || t.username) return send(res, 403, { error: "该域名不在允许列表" });
    const r = await fetch(t, { redirect: "error", signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!r || !r.ok) return send(res, 502, { error: "远程获取失败" });
    let ct = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase(); if (!inlineOk(ct)) ct = "application/octet-stream";
    const len = +r.headers.get("content-length"); if (len > 20e6) return send(res, 413, { error: "文件过大" });
    const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > 20e6) return send(res, 413, { error: "文件过大" });
    res.writeHead(200, mediaHeaders(ct, path.basename(t.pathname) || "media", buf.length)); return res.end(buf);
  }
  return send(res, 400, { error: "需要 path 或 url" });
}
const QQ_SEND = () => /^(1|true|on|yes)$/i.test(process.env.QQ_SEND_ENABLED || "");

// ---------- v2.2：会话别名（控制台自有文件，不写网关） ----------
const ALIASES = path.join(ROOT, "data", "aliases.json");
const ALIAS_DEFAULT = {};
let aliasMem = null;
function loadAliases() { if (aliasMem) return aliasMem; try { aliasMem = JSON.parse(fs.readFileSync(ALIASES, "utf8")); } catch { aliasMem = { ...ALIAS_DEFAULT }; saveAliases(aliasMem); } return aliasMem; }
function saveAliases(a) {
  fs.mkdirSync(path.dirname(ALIASES), { recursive: true, mode: 0o700 });
  try { if (fs.existsSync(ALIASES)) fs.copyFileSync(ALIASES, ALIASES + ".bak"); fs.chmodSync(ALIASES + ".bak", 0o600); } catch {}
  const tmp = ALIASES + ".tmp-" + process.pid; fs.writeFileSync(tmp, JSON.stringify(a, null, 1), { mode: 0o600 }); fs.renameSync(tmp, ALIASES); fs.chmodSync(ALIASES, 0o600); aliasMem = a;
}
const qqIdOf = k => { const m = /([0-9a-f]{32})$/i.exec(String(k || "")); return m ? m[1].toLowerCase() : null; };
function aliasFor(key) { const a = loadAliases(); return a[key] || (qqIdOf(key) && a[qqIdOf(key)]) || null; }
const normAliasKey = k => { k = String(k || "").trim(); return /^[0-9a-f]{32}$/i.test(k) ? k.toLowerCase() : k; };

// ---------- v2.4：控制台自有 JSON 存储（data/*.json，600，原子写 + .bak） ----------
const DATA = path.join(ROOT, "data");
const sampleHostHealth = createHostHealthSampler();
const serviceTrends = createServiceTrends({
  filename: path.join(DATA, "service-trends.jsonl"),
  gatewayUrl: GW,
  gatewayPid: () => gwHello?.server?.pid,
});
const checkLinkReachability = createLinkReachability({
  sampleUrl: process.env.HOSINO_BEIJING_SAMPLE_URL,
  historyPath: path.join(DATA, "link-history.jsonl"),
});
const linkReachability = () => cached("linkReachability", 30e3, checkLinkReachability);
// Continuous polling is opt-in. Otherwise reuse only the existing authenticated link reads.
if (process.env.HOSINO_LINK_HISTORY_POLL === "1" && checkLinkReachability.configured) {
  const refreshLinkReachability = () => linkReachability().catch(() => {});
  refreshLinkReachability();
  setInterval(refreshLinkReachability, 60e3).unref();
}

const nookSignals = createNookSignals();
const nook = createNookService({ file: path.join(DATA, "nook.json"), signals: nookSignals });
function jsonStore(file, init) {
  const f = path.join(DATA, file); let mem = null;
  const save = v => {
    fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
    try { if (fs.existsSync(f)) { fs.copyFileSync(f, f + ".bak"); fs.chmodSync(f + ".bak", 0o600); } } catch {}
    const tmp = f + ".tmp-" + process.pid; fs.writeFileSync(tmp, JSON.stringify(v, null, 1), { mode: 0o600 }); fs.renameSync(tmp, f); fs.chmodSync(f, 0o600); mem = v;
  };
  const load = () => { if (mem) return mem; try { mem = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { if (e.code !== "ENOENT") throw httpErr(500, file + " 读取失败"); mem = init(); } return mem; };
  return { load, save, file: f };
}
const isOpenId = s => /^[0-9a-f]{32}$/i.test(String(s || ""));
// 发言人：网关 senderName 优先；缺名字用别名（32 位十六进制 openid，大小写不敏感）；记住每个 openid 最近一次的网关名字
const seenNames = new Map();
function senderOf(o) {
  const id = o.senderId ? String(o.senderId) : null; if (!id) return null;
  const name = typeof o.senderName === "string" && o.senderName.trim() ? o.senderName.trim() : null;
  if (name && isOpenId(id)) seenNames.set(id.toLowerCase(), name);
  if (name) return { id, name, source: "gateway" };
  const al = isOpenId(id) ? loadAliases()[id.toLowerCase()] : null;
  if (al) return { id, name: al, source: "alias" };
  return { id, name: null, source: null };
}
const profiles = jsonStore("profiles.json", () => ({}));
const groups = jsonStore("groups.json", () => ({ groups: [] }));
function groupOf(key) { for (const g of groups.load().groups) if (g.sessionKeys.includes(key)) return g.id; return null; }
const strLen = v => [...String(v ?? "")].length;

// ---------- HOSINO-PLUGIN-PROTECT v1：GET /api/plugins 的 protected/error（只读）----------
// protected = 控制台不许停用的插件：插件槽位占用者（plugins.slots.*，如 memory→openclaw-mem0）、已配置渠道对应的插件（channels.qqbot→openclaw-qqbot）、
// plugins.load.paths 里的本地守卫插件（qq-group-owner-guard、qq-group-followup-gate），外加固定兜底名单。每次现读 openclaw.json（只读）。
const PLUGIN_PROTECT_FIXED = ["openclaw-mem0", "openclaw-qqbot", "qq-group-owner-guard", "qq-group-followup-gate"];
const PLUGIN_PROTECT_RULE = "槽位占用者（plugins.slots）、已配置渠道的插件、plugins.load.paths 本地守卫插件、固定名单 " + PLUGIN_PROTECT_FIXED.join("/");
function pluginProtected() {
  const m = new Map(PLUGIN_PROTECT_FIXED.map(id => [id, "fixed"]));
  let c = {}; try { c = JSON.parse(fs.readFileSync(CFG, "utf8")) || {}; } catch {}
  for (const [slot, id] of Object.entries(c.plugins?.slots || {})) if (typeof id === "string" && id) m.set(id, `slot:${slot}`);
  const ids = Object.keys(c.plugins?.entries || {});
  for (const ch of Object.keys(c.channels || {})) for (const id of ids) if (id === ch || id === `openclaw-${ch}`) m.set(id, `channel:${ch}`);
  for (const lp of c.plugins?.load?.paths || []) if (typeof lp === "string") { const id = path.basename(lp.replace(/\/+$/, "")); if (id) m.set(id, "local-guard"); }
  return m;
}
// ---------- 路由 ----------
// ---------- HOSINO-MODEL-PING v2：经网关测单个模型（临时 incognito 会话，测完即删；不投递、不订阅事件、不碰网关配置） ----------
// 普通模型：agent{modelRun:true,promptMode:"none"} 裸调一次模型（无工具/无系统提示/不落会话）；
// CLI/外部运行时模型（claude-cli、codex 等）：raw 模式会绕开运行时，改走 promptMode:"minimal" 的真实运行时一轮。
const PING_TIMEOUT = Math.max(1000, +process.env.MODEL_PING_TIMEOUT_MS || 20000);
const PING_TIMEOUT_CLI = Math.max(PING_TIMEOUT, +process.env.MODEL_PING_CLI_TIMEOUT_MS || 60000);
const PING_GAP = 10e3, PING_MAX = 2, PING_MSG = "Connectivity test. Reply with exactly: ok";
const pingLast = new Map(); let pingActive = 0;
const pingSan = s => redactText(String(s ?? "")).replace(/\s+/g, " ").trim().slice(0, 300);
const pingStr = (v, n = 120) => typeof v === "string" && v ? v.slice(0, n) : null;
// 等 agent 请求的最终响应（网关对同一 id 先回 accepted 再回最终结果）
function callFinal(method, params, timeout, onAccepted) {
  return connect().then(s => new Promise((res, rej) => {
    const id = "r" + (++seq); const t = setTimeout(() => { pend.delete(id); rej(Object.assign(new Error("网关调用超时：" + method), { code: "PING_TIMEOUT" })); }, timeout);
    pend.set(id, { socket: s, accepted: v => { try { onAccepted?.(v); } catch {} }, res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
    try { s.send(JSON.stringify({ type: "req", id, method, params })); } catch (e) { pend.delete(id); clearTimeout(t); rej(e); }
  }));
}
// ---------- HOSINO-MODEL-PING-DIRECT v1：deepseek/qianfan/xiaomi 直连上游测（不经网关，避免插件 discovery 卡网关）----------
// 凭证只读：~/.openclaw/.env（只解析指定变量名）与 ~/.openclaw/state/openclaw.sqlite 的 secret_store_entries（只读打开）。key 绝不回显/记日志。
const OC_HOME = process.env.OPENCLAW_HOME || STATE_DIR;
const DIRECT_ENV_FILE = process.env.PING_DIRECT_ENV_FILE || path.join(OC_HOME, ".env");
const DIRECT_SECRET_DB = process.env.PING_DIRECT_SECRET_DB || path.join(OC_HOME, "state", "openclaw.sqlite");
const PING_DIRECT_TIMEOUT = Math.max(1000, +process.env.MODEL_PING_DIRECT_TIMEOUT_MS || 20000);
const DIRECT_PROV = {
  deepseek: { env: "DEEPSEEK_API_KEY", src: "env", defBase: "https://api.deepseek.com" },
  qianfan: { env: "QIANFAN_API_KEY", src: "env", defBase: "https://qianfan.baidubce.com/v2" },
  "xiaomi-token-plan": { env: "XIAOMI_MIMO_API_KEY", src: "secret", defBase: "https://token-plan-cn.xiaomimimo.com/v1" },
};
const GATEWAY_STALL_PROV = new Set(["xai"]);
const GATEWAY_STALL_MSG = "此检测通过网关执行，耗时和结果包含网关路由；与供应商直连检测的验证范围不同。";
const DIRECT_NOTE = "直连测试只证明上游接口和 key 可用，不经过网关（不验证网关路由/回退/插件）";
function directEnvKey(name) {
  let txt; try { txt = fs.readFileSync(DIRECT_ENV_FILE, "utf8"); } catch { return null; }
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m || m[1] !== name) continue;
    let v = m[2].trim(); const q = v[0];
    if ((q === '"' || q === "'") && v.endsWith(q) && v.length >= 2) v = v.slice(1, -1); else v = v.replace(/\s+#.*$/, "");
    return v || null;
  }
  return null;
}
async function directSecretKey(name) {
  if (!fs.existsSync(DIRECT_SECRET_DB)) return null;
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(DIRECT_SECRET_DB, { readOnly: true });
  try { const r = db.prepare("SELECT value FROM secret_store_entries WHERE scope_kind='team' AND scope_id='' AND name=? AND deleted_at_ms IS NULL").get(name); return r && typeof r.value === "string" && r.value ? r.value : null; }
  finally { try { db.close(); } catch {} }
}
async function directKey(prov) {
  const d = DIRECT_PROV[prov]; if (!d) return { key: null, from: null };
  const from = d.src === "env" ? `${DIRECT_ENV_FILE}#${d.env}` : `${DIRECT_SECRET_DB}:secret_store_entries/${d.env}`;
  let key = null; try { key = d.src === "env" ? directEnvKey(d.env) : await directSecretKey(d.env); } catch { key = null; }
  return { key, from };
}
function directBase(prov) {
  let pc = null; try { pc = JSON.parse(fs.readFileSync(CFG, "utf8"))?.models?.providers?.[prov] || null; } catch {}
  const api = pc?.api || "openai-completions";
  const base = String(pc?.baseUrl || DIRECT_PROV[prov].defBase).replace(/\/+$/, "");
  return { base, api };
}
const directRedact = (s, key) => { let t = String(s ?? ""); if (key) t = t.split(key).join("••••"); return pingSan(t.replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer ••••")); };
async function directPing(ref, prov, id, t0, base0) {
  const base = { ...base0, mode: "direct", timeoutMs: PING_DIRECT_TIMEOUT, via: "direct", note: DIRECT_NOTE };
  const { key, from } = await directKey(prov);
  const fail = (error, extra = {}) => ({ ok: false, status: "error", latencyMs: Date.now() - t0, modelLatencyMs: null, upstreamModel: null, effectiveModel: null, modelMismatch: false, fallbackUsed: false, replyPreview: null, stopReason: null, harness: "direct", error: directRedact(error, key) || "未知错误", credentialSource: from, ...extra, ...base });
  if (!key) return fail("凭证里没找到这个供应商的 key", { stage: "key" });
  const { base: url0, api } = directBase(prov);
  if (api !== "openai-completions") return fail(`直连只支持 openai-completions 接口（当前 ${api}）`, { stage: "config" });
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), PING_DIRECT_TIMEOUT);
  const t1 = Date.now();
  try {
    let r; try {
      r = await fetch(url0 + "/chat/completions", { method: "POST", signal: ac.signal, headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: id, messages: [{ role: "user", content: PING_MSG }], max_tokens: 1, stream: false }) });
    } catch (e) {
      if (ac.signal.aborted) return fail(`超时（${Math.round(PING_DIRECT_TIMEOUT / 1000)} 秒内没有完成）`, { status: "timeout", stage: "run" });
      return fail("连不上上游：" + (e?.cause?.code || e?.message || e), { stage: "run" });
    }
    const raw = await r.text().catch(() => ""); const ml = Date.now() - t1;
    let j = null; try { j = JSON.parse(raw); } catch {}
    if (!r.ok) return fail(`上游返回 HTTP ${r.status}：` + (j?.error?.message || j?.message || raw.slice(0, 200)), { stage: "run", httpStatus: r.status, modelLatencyMs: ml });
    const ch = j?.choices?.[0]; if (!ch) return fail("上游响应里没有 choices", { stage: "run", httpStatus: r.status, modelLatencyMs: ml });
    const up = pingStr(j?.model), txt = ch?.message?.content ?? ch?.text ?? "";
    const usage = j?.usage && typeof j.usage === "object" ? Object.fromEntries(Object.entries(j.usage).filter(([, v]) => typeof v === "number")) : undefined;
    return { ok: true, status: "ok", latencyMs: Date.now() - t0, modelLatencyMs: ml, upstreamModel: up, effectiveModel: ref, modelMismatch: !!up && up !== id, fallbackUsed: false,
      replyPreview: typeof txt === "string" ? directRedact(txt, key).slice(0, 200) : null, stopReason: pingStr(ch?.finish_reason, 40), harness: "direct", error: null, credentialSource: from, ...(usage ? { usage } : {}), ...base };
  } finally { clearTimeout(tm); }
}
async function modelPing(b) {
  need(b, "modelRef"); const ref = String(b.modelRef).trim(); if (ref.length > 200) throw httpErr(400, "modelRef 太长");
  const i = ref.indexOf("/"); if (i <= 0 || i === ref.length - 1) throw httpErr(400, "modelRef 格式应为 provider/model");
  const prov = ref.slice(0, i), id = ref.slice(i + 1);
  const list = (await R["GET /api/models"]()).models || [];
  const m = list.find(x => x.provider === prov && x.id === id) || list.find(x => `${x.provider}/${x.id}` === ref);
  if (!m) throw Object.assign(httpErr(400, "不是网关已配置的模型"), { code: "unknown_model" });
  const runtime = m.runtime && !["pi", "openclaw", "default"].includes(m.runtime) ? m.runtime : null;
  const mode = runtime ? "runtime" : "raw", limit = runtime ? PING_TIMEOUT_CLI : PING_TIMEOUT;
  const last = pingLast.get(ref) || 0, wait = last + PING_GAP - Date.now();
  if (wait > 0) throw Object.assign(httpErr(429, `同一模型 10 秒内只能测一次，请 ${Math.ceil(wait / 1000)} 秒后再试`), { code: "rate_limited" });
  if (pingActive >= PING_MAX) throw Object.assign(httpErr(429, "同时最多测 2 个模型，请稍后"), { code: "busy" });
  pingLast.set(ref, Date.now()); pingActive++;
  const at = new Date().toISOString(), t0 = Date.now();
  const base = { modelRef: ref, requestedModel: id, provider: prov, runtime: runtime || "openclaw", mode, timeoutMs: limit, at };
  let key = null, runId = null, timedOut = false;
  const stall = GATEWAY_STALL_PROV.has(prov) ? { warn: "gateway_stall", warnMessage: GATEWAY_STALL_MSG } : {};
  const fail = (error, extra = {}) => ({ ok: false, status: "error", latencyMs: Date.now() - t0, upstreamModel: null, effectiveModel: null, replyPreview: null, error: pingSan(error) || "未知错误", ...extra, ...stall, ...base });
  try {
    if (DIRECT_PROV[prov] && !runtime) return await directPing(ref, prov, id, t0, base);
    let cr; try { cr = await call("sessions.create", { incognito: true, model: ref, displayName: "模型连通性测试（自动删除）", permissionMode: "read-only", toolOverrides: { webSearch: false } }, 15000); }
    catch (e) { return fail("开临时会话失败：" + e.message, { stage: "create" }); }
    key = cr?.key; if (!key) return fail("网关没返回临时会话 key", { stage: "create" });
    const left = () => Math.max(1000, limit - (Date.now() - t0));
    const p = { sessionKey: key, message: PING_MSG, provider: prov, model: id, deliver: false, disableMessageTool: true, timeout: Math.ceil(left() / 1000), idempotencyKey: crypto.randomUUID(),
      ...(mode === "raw" ? { modelRun: true, promptMode: "none" } : { promptMode: "minimal", bootstrapContextMode: "lightweight" }) };
    let fin; try { fin = await callFinal("agent", p, left() + 2000, a => { runId = a?.runId || runId; }); }
    catch (e) { if (e.code === "PING_TIMEOUT") { timedOut = true; return fail(`超时（${Math.round(limit / 1000)} 秒内没有完成）`, { status: "timeout", stage: "run" }); } return fail(e.message, { stage: "run" }); }
    const meta = fin?.result?.meta || {}, am = meta.agentMeta || {}, rc = am.terminalReceipt || {}, eff = rc.effective || {}, tr = meta.executionTrace || {};
    const txt = meta.finalAssistantVisibleText ?? (fin?.result?.payloads || []).map(x => x?.text || "").join("");
    const effModel = eff.provider && eff.model ? `${eff.provider}/${eff.model}` : (tr.winnerProvider && tr.winnerModel ? `${tr.winnerProvider}/${tr.winnerModel}` : null);
    const fellBack = tr.fallbackUsed === true || rc.rerouted === true || (!!effModel && effModel !== ref);
    const usage = am.usage && typeof am.usage === "object" ? Object.fromEntries(Object.entries(am.usage).filter(([, v]) => typeof v === "number")) : undefined;
    const ok = fin?.status === "ok" && !fellBack && meta.aborted !== true;
    const errMsg = ok ? null : fellBack ? `目标模型没有直接响应，网关改用了 ${effModel || "其它模型"}` : pingSan(fin?.error?.message ?? fin?.error ?? meta.error ?? fin?.summary ?? "运行未成功");
    return { ok, status: ok ? "ok" : "error", latencyMs: Date.now() - t0, modelLatencyMs: Number.isFinite(meta.durationMs) ? meta.durationMs : null,
      upstreamModel: pingStr(eff.responseModel), effectiveModel: effModel, modelMismatch: !!eff.responseModel && eff.responseModel !== id, fallbackUsed: fellBack,
      replyPreview: typeof txt === "string" ? pingSan(txt).slice(0, 200) : null, stopReason: pingStr(meta.stopReason || meta.completion?.stopReason, 40), harness: pingStr(am.agentHarnessId, 40),
      error: errMsg, ...(usage ? { usage } : {}), ...stall, ...base };
  } finally {
    pingActive--;
    if (key) { const k = key;
      await (async () => { if (timedOut) await call("chat.abort", { sessionKey: k, ...(runId ? { runId } : {}) }, 10000).catch(() => {});
        for (let n = 0; n < 3; n++) { try { await call("sessions.delete", { key: k, deleteTranscript: true }, 8000); return; } catch (e) { if (n === 2) console.error("[model-ping] 临时会话删除失败", k, e.message); else await new Promise(r => setTimeout(r, 2000)); } } })();
    }
  }
}
// ===== HOSINO-MODEL-MANAGE v1：模型/供应商管理（只走网关官方 RPC：config.get/config.patch、secrets.store.set、models.authSetApiKey）=====
// 只允许改 models.providers.* / agents.defaults.model / agents.defaults.models（网关热更新，不重启）；凭证只写不读；改配置前自动备份可回滚。
const MM_DIR = path.join(BACKUPS, "model-manage");
const MM_API = ["openai-completions", "openai-responses", "anthropic-messages", "google-generative-ai", "ollama"];
const MM_OAUTH = new Set(["xai", "openai", "openai-codex", "anthropic", "claude-cli", "google-gemini-cli"]);
const MM_PROTECT = new Set(["xai", "openai", "anthropic"]); // 不允许删除供应商（OAuth/Claude 配置）
const MM_ENVKEY = { "xiaomi-token-plan": "XIAOMI_MIMO_API_KEY" }; // 已知走 secret store 的供应商
const MM_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i, MM_MID = /^[A-Za-z0-9][A-Za-z0-9._:@\/+-]{0,127}$/;
// <MM-RELOAD> 移植自 openclaw 2026.9.8 dist/config-reload-plan-rRfXEBRU.mjs（CORE_RELOAD_POLICIES + DEFAULT_RELOAD_POLICIES，只读照抄，未匹配=restart）
const MM_RL_CORE = [
  [["gateway.remote", "gateway.reload"], "none"],
  [["gateway.auth.token", "gateway.auth.password", "mcp.apps", "secrets.egressProxy", "gateway.portals"], "restart"],
  [["gateway.http.endpoints", "gateway.http.securityHeaders.strictTransportSecurity", "gateway.tools", "gateway.uploads", "gateway.cliAgents", "gateway.controlUi.enabled", "gateway.controlUi.environment", "gateway.controlUi.communityInvite", "gateway.controlUi.newSessionModelDefaults", "gateway.controlUi.github", "gateway.controlUi.sessionObserver", "gateway.controlUi.embedSandbox", "gateway.controlUi.allowExternalEmbedUrls", "gateway.controlUi.automaticallyFetchFavicons", "gateway.controlUi.experimental.customPlugins", "gateway.controlUi.allowedOrigins", "gateway.controlUi.dangerouslyAllowHostHeaderOriginFallback", "gateway.nodes.browser", "gateway.nodes.pairing", "gateway.nodes.commands", "gateway.nodes.pluginTools.enabled", "gateway.nodes.allowSkills", "gateway.push.apns.relay", "gateway.terminal", "gateway.auth.rateLimit", "gateway.roles", "gateway.trustedProxies", "gateway.allowRealIpFallback", "gateway.auth.allowTailscale", "gateway.auth.identityScopes", "gateway.auth.trustedProxy", "diagnostics.enabled", "discovery.mdns.mode", "mcp.apps.sandboxOrigin", "agents.defaults", "desktop.host", "cloudWorkers"], "hot"],
  [["hooks.gmail", "hooks.internal", "agents.defaults.workspace", "hooks"], "hot"],
  [["agents.defaults.heartbeat", "agents.defaults.models", "agents.defaults.modelPolicy", "agents.defaults.model", "models", "agent.heartbeat"], "hot"],
  [["agents.entries", "agents.entries.*.decisionModel", "agents.defaults.sessionStore", "agents.ownership", "skills.workshop.autonomous.mode", "agents.defaults.decisionModel", "plugins.load", "plugins.installs", "cron", "transcripts", "cloudWorkers.profiles", "mcp", "gateway.publicOrigin", "talk.provider", "talk.realtime.provider"], "hot"],
];
const MM_RL_DEFAULT = [
  [["meta", "identity", "wizard", "logging", "agents", "bindings", "audio", "agent", "routing", "messages", "session", "talk", "skills", "secrets", "tui", "ui"], "none"],
  [["tools", "approvals.exec", "approvals.plugin", "auth.order", "auth.profiles", "broadcast", "memory.citations", "worktreeRoot", "worktreeAcceleration", "security.audit.suppressions", "security.installPolicy", "diagnostics.cacheTrace.enabled", "acp", "attachments.ttlHours", "update.checkOnStart", "update.channel", "update.auto.enabled", "telemetry.enabled", "telemetry.consentedAt"], "hot"],
  [["plugins"], "hot"], [["channels"], "hot"], [["gateway", "discovery"], "restart"],
];
const mmRlMatch = (p, pre) => pre.includes("*") ? (s => pre.split(".").every((g, i) => g === "*" ? !!s[i] : g === s[i]))(p.split(".")) : p === pre || p.startsWith(pre + ".");
const mmRlCmp = (a, b) => { const l = a.prefix.split("."), r = b.prefix.split("."); return r.length - l.length || l.filter(x => x === "*").length - r.filter(x => x === "*").length; };
// 与网关一致：先 CORE 再 session.scope/store 再 DEFAULT，各自展开后整体按段数稳定排序，取第一个匹配
const MM_RL_RULES = [...MM_RL_CORE, [["session.scope", "session.store"], "hot"], ...MM_RL_DEFAULT].flatMap(([ps, kind]) => ps.map(prefix => ({ prefix, kind }))).sort(mmRlCmp);
const mmIsObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
function mmDiffPaths(a, b, prefix = "", out = []) { // 同 diffConfigPaths：两边都是普通对象就往下走，否则整段算一个变更路径
  if (mmIsObj(a) && mmIsObj(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) mmDiffPaths(a[k], b[k], prefix ? `${prefix}.${k}` : k, out); return out; }
  if (JSON.stringify(a) !== JSON.stringify(b)) out.push(prefix || "<root>"); return out;
}
const mmLocalKind = p => /^plugins\.installs\..+\.(installedAt|resolvedAt)$/.test(p) ? "none" : (MM_RL_RULES.find(r => mmRlMatch(p, r.prefix))?.kind ?? "restart");
const MM_RL_RANK = { none: 0, hot: 1, restart: 2 }, MM_RL_LABEL = { none: "immediate", hot: "reload", restart: "restart" };
const mmStricter = (a, b) => (MM_RL_RANK[b] ?? 2) > (MM_RL_RANK[a] ?? 2) ? b : a;
const MM_ALLOW_PATH = /^(models\.providers\.[^.]+(\.|$)|agents\.defaults\.models\.|agents\.defaults\.model(\.|$))/;
// 写前判定：restart 类一律拒（只有管理员能批准重启）；白名单外（gateway.* / plugins.* 等，哪怕网关算作 hot）也拒
function mmGuardVerdict(paths) { const restart = paths.filter(x => x.kind === "restart").map(x => x.path), outside = paths.filter(x => !MM_ALLOW_PATH.test(x.path)).map(x => x.path);
  return restart.length ? { code: "restart_required", paths: restart } : outside.length ? { code: "not_whitelisted", paths: outside } : null; }
// </MM-RELOAD>
// 本地规则 + 网关 config.schema.lookup 实时 reloadKind（含插件注册的规则），取更严的；网关查不到就只用本地
async function mmReloadPlan(src, next) {
  const paths = mmDiffPaths(src, next); const out = [];
  for (const p of paths) { const local = mmLocalKind(p); let live = null;
    try { const r = await call("config.schema.lookup", { path: p.replace(/[^A-Za-z0-9_./\[\]\-*]/g, "*").slice(0, 1024) }, 8000); if (r && ["none", "hot", "restart"].includes(r.reloadKind)) live = r.reloadKind; } catch {}
    const kind = live ? mmStricter(local, live) : local; out.push({ path: p, kind, label: MM_RL_LABEL[kind], local, live }); }
  return { paths: out, restartRequired: out.some(x => x.kind === "restart"), label: out.some(x => x.kind === "restart") ? "restart" : out.some(x => x.kind === "hot") ? "reload" : "immediate" };
}
function mmBlockRestart(rp, extra = {}) { const v = mmGuardVerdict(rp.paths); if (!v) return;
  throw Object.assign(httpErr(v.code === "restart_required" ? 409 : 403, v.code === "restart_required" ? "这些改动会让网关自动重启（" + v.paths.join("、") + "），只有管理员能批准重启，控制台不写" : "这些路径不在控制台允许修改的范围：" + v.paths.join("、")), { code: v.code, body: { reload: rp, blockedPaths: v.paths, ...extra } }); }
const mmPlans = new Map(); const MM_PLAN_TTL = 10 * 60e3;
const mmClone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const mmGet = (o, p) => p.reduce((a, k) => a == null ? undefined : a[k], o);
function mmSet(o, p, v) { let a = o; for (const k of p.slice(0, -1)) { if (a[k] == null || typeof a[k] !== "object") a[k] = {}; a = a[k]; } if (v === undefined) delete a[p.at(-1)]; else a[p.at(-1)] = v; }
const mmSplit = ref => { const s = String(ref ?? "").trim(), i = s.indexOf("/"); if (i <= 0 || i === s.length - 1) throw httpErr(400, "模型格式应为 provider/model"); return [s.slice(0, i), s.slice(i + 1)]; };
async function mmSnapshot() {
  const r = await call("config.get", {}, 15000); let c = r.config || r.parsed; if (!c && r.raw) try { c = JSON.parse(r.raw); } catch { c = null; }
  if (!c || typeof c !== "object") throw httpErr(502, "网关没返回配置"); if (r.valid === false) throw httpErr(409, "网关当前配置校验不通过，先修好再改");
  return { cfg: c, hash: r.hash || r.baseHash || null };
}
function mmRefsInPlugins(cfg) { const s = JSON.stringify({ plugins: cfg.plugins, memory: cfg.memory, embedding: cfg.embedding }); return p => s.includes(`"${p}"`) || s.includes(`"${p}/`); }
async function mmSecretNames() { try { const r = await call("secrets.store.list", {}, 10000); return new Map((r?.entries || []).map(e => [e.name, e.kind])); } catch { return new Map(); } } // 只留名字和类型，值当场丢弃
// HOSINO-CLI-RUNTIME-HEALTH v1：只保留已分类的账号异常与时间，不外传日志原文。
const cliRuntimeHealth = () => consoleLogs.cliHealth();
function mmCredOf(prov, pc, names, authProv, liveOf = [], allow = {}) { // HOSINO-MODEL-STATUS v1：登录状态按网关 authStatus 判断，见 model-status.mjs
  return credentialOf({ prov, pc: pc || {}, names, authRow: authProv, oauthSet: MM_OAUTH, envKey: MM_ENVKEY, liveOf, allow, runtimeHealth: cliRuntimeHealth() });
}
async function mmOverview() {
  await consoleLogs.refresh();
  const [{ cfg, hash }, names, live, auth, oa] = await Promise.all([mmSnapshot(), mmSecretNames(), R["GET /api/models"]().catch(() => null), call("models.authStatus", {}, 20000).catch(() => null), openaiApiModels.list().catch(() => ({ models: [], error: "拉取 OpenAI 模型失败" }))]);
  const provs = cfg.models?.providers || {}, d = cfg.agents?.defaults || {}, allow = d.models || {}, prim = typeof d.model === "string" ? d.model : d.model?.primary, fb = d.model?.fallbacks || [];
  const extraOf = p => p === OA_PROVIDER && provs[p] ? oa.models || [] : []; // openai-api：控制台直连 /v1/models 的目录（不经网关）
  const liveList = live?.models || [], liveSet = new Set(liveList.map(m => `${m.provider}/${m.id}`)), inPlug = mmRefsInPlugins(cfg);
  const canSelect = chatRouteSelector(cfg, live);
  const authOf = p => (auth?.providers || []).find(x => x.provider === p) || null;
  const { ids, addable } = providerIds({ provs, allow, auth }); // providerCapabilities 只进 addableProviders，不再生成空卡片
  const providers = ids.map(p => { const pc = provs[p] || {}, liveOf = liveList.filter(m => m.provider === p);
    const ext = extraOf(p), refs = modelRefs({ prov: p, pc, allow, liveOf, extra: ext });
    const authInfo = modelAuth.describe(auth, p), credential = mmCredOf(p, pc, names, authOf(p), liveOf, allow);
    if (credential.kind === "oauth" && authInfo.capabilities.login) credential.note = credential.present ? credential.note : "OAuth 凭据由登录向导管理，请用下方登录入口授权或重新登录";
    return { provider: p, configured: !!provs[p], baseUrl: pc.baseUrl || null, api: pc.api || null, auth: pc.auth || null, credential, protected: MM_PROTECT.has(p), usedByPlugins: inPlug(p), ...authInfo,
      models: [...refs].filter(ref => canSelect(ref, ext.some(m => `${p}/${m.id}` === ref))).sort().map(ref => { const id = ref.slice(p.length + 1), pm = (pc.models || []).find(m => m.id === id), a = allow[ref], lm = liveOf.find(m => m.id === id), em = ext.find(m => m.id === id);
        return { ref, id, name: pm?.name || lm?.name || em?.name || null, alias: a?.alias || lm?.alias || null, inProvider: !!pm, inAllowlist: !!a, inGateway: liveSet.has(ref), catalogOnly: !pm && !a && !!(lm || em), catalogSource: lm ? "gateway" : em ? "openai-direct" : null, available: lm ? lm.available !== false : em ? true : null, isPrimary: prim === ref, fallbackIndex: fb.indexOf(ref), agentRuntime: a?.agentRuntime?.id || a?.agentRuntime || null,
          contextWindow: pm?.contextWindow ?? lm?.contextWindow ?? null, maxTokens: pm?.maxTokens ?? null, reasoning: pm?.reasoning ?? lm?.reasoning ?? null,
          ...(a && !liveSet.has(ref) ? { problem: "missing_in_gateway", fix: { op: "addModel", provider: p, id } } : {}) }; }) }; });
  return { logSource: consoleLogs.status(), baseHash: hash, primary: prim || null, fallbacks: fb, apiTypes: MM_API, providers, addableProviders: addable, ...(provs[OA_PROVIDER] ? { openaiApiCatalog: { count: (oa.models || []).length, error: oa.error || null, fetchedAt: oa.fetchedAt || null } } : {}) };
}
const mmStr = (v, w, max = 200) => { if (v == null) return undefined; if (typeof v !== "string" || v.length > max) throw httpErr(400, `${w} 应为 ≤${max} 字符的字符串`); return v.trim(); };
const mmInt = (v, w) => { if (v == null) return undefined; if (!Number.isInteger(v) || v < 1 || v > 1e8) throw httpErr(400, `${w} 应为正整数`); return v; };
function mmModelFields(o) { const f = {}; const name = mmStr(o.name, "name", 120), cw = mmInt(o.contextWindow, "contextWindow"), mt = mmInt(o.maxTokens, "maxTokens");
  if (name !== undefined) f.name = name; if (cw !== undefined) f.contextWindow = cw; if (mt !== undefined) f.maxTokens = mt;
  if (o.reasoning != null) { if (typeof o.reasoning !== "boolean") throw httpErr(400, "reasoning 应为布尔值"); f.reasoning = o.reasoning; }
  if (o.input != null) { if (!Array.isArray(o.input) || o.input.some(x => !["text", "image"].includes(x))) throw httpErr(400, "input 只能是 text/image"); f.input = [...new Set(o.input)]; } return f; }
// 把 ops 套到配置副本上，返回 after 与被改动的路径
function mmApplyOps(cfg, ops, live = new Map()) { // live：ref → 目录来源（网关 models.list 或 openai-api 直连 /v1/models）；目录里的模型设默认/备用时自动加进 allowlist
  const adopt = ref => { const src = live.get(ref); if (!src) return false; const [p, id] = mmSplit(ref);
    if (src.kind === "openai-direct") { const pc = provs()[p]; if (!pc) return false; const arr = pc.models ??= []; if (!arr.some(m => m.id === id)) { arr.push(oaProviderEntry(id)); T(["models", "providers", p, "models"], true); } allow()[ref] = { alias: src.name }; }
    else allow()[ref] = {};
    T(["agents", "defaults", "models", ref]); return true; };
  const next = mmClone(cfg), touched = new Map(), inPlug = mmRefsInPlugins(cfg); const T = (p, arr = false) => touched.set(JSON.stringify(p), { path: p, arr });
  const provs = () => (next.models ??= {}).providers ??= {}; const defs = () => (next.agents ??= {}).defaults ??= {};
  const allow = () => defs().models ??= {}; const model = () => { const d = defs(); if (typeof d.model === "string") d.model = { primary: d.model }; return d.model ??= {}; };
  const needProv = p => { const pc = provs()[p]; if (!pc) throw httpErr(404, `供应商 ${p} 不存在`); return pc; };
  if (!Array.isArray(ops) || !ops.length || ops.length > 20) throw httpErr(400, "ops 应为 1–20 项的数组");
  for (const o of ops) { if (!o || typeof o !== "object") throw httpErr(400, "op 格式不对");
    switch (o.op) {
      case "addProvider": { const p = String(o.provider || ""); if (!MM_ID.test(p)) throw httpErr(400, "provider 只能用字母数字 _ -"); if (provs()[p]) throw httpErr(409, `供应商 ${p} 已存在`);
        let u; try { u = new URL(String(o.baseUrl || "")); } catch { throw httpErr(400, "baseUrl 不是合法网址"); } if (!/^https?:$/.test(u.protocol)) throw httpErr(400, "baseUrl 只能是 http/https");
        if (!MM_API.includes(o.api)) throw httpErr(400, "api 类型不支持"); provs()[p] = { baseUrl: u.href.replace(/\/$/, ""), api: o.api, models: [] }; T(["models", "providers", p]); break; }
      case "updateProvider": { const p = String(o.provider || ""), pc = needProv(p); if (pc.auth === "oauth" || MM_PROTECT.has(p)) throw httpErr(409, `${p} 是 OAuth/受保护供应商，不改连接参数`);
        if (o.baseUrl != null) { let u; try { u = new URL(String(o.baseUrl)); } catch { throw httpErr(400, "baseUrl 不是合法网址"); } if (!/^https?:$/.test(u.protocol)) throw httpErr(400, "baseUrl 只能是 http/https"); pc.baseUrl = u.href.replace(/\/$/, ""); T(["models", "providers", p, "baseUrl"]); }
        if (o.api != null) { if (!MM_API.includes(o.api)) throw httpErr(400, "api 类型不支持"); pc.api = o.api; T(["models", "providers", p, "api"]); } break; }
      case "removeProvider": { const p = String(o.provider || ""), pc = needProv(p); if (MM_PROTECT.has(p) || pc.auth === "oauth") throw httpErr(409, `${p} 受保护，不能删`); if (inPlug(p)) throw httpErr(409, `${p} 被插件（记忆/嵌入等）引用，不能删`);
        if (pc.apiKey != null || pc.headers != null) throw httpErr(409, `${p} 配置里带凭证字段，控制台无法安全回滚，不能在这里删`);
        const used = [model().primary, ...(model().fallbacks || [])].filter(r => r && r.startsWith(p + "/")); if (used.length) throw httpErr(409, `先把 ${used.join("、")} 从默认/备用里去掉`);
        delete provs()[p]; T(["models", "providers", p]); for (const r of Object.keys(allow())) if (r.startsWith(p + "/")) { delete allow()[r]; T(["agents", "defaults", "models", r]); } break; }
      case "addModel": { const p = String(o.provider || ""), id = String(o.id || "").trim(), pc = needProv(p); if (!MM_MID.test(id)) throw httpErr(400, "模型 id 格式不对");
        const arr = pc.models ??= []; if (arr.some(m => m.id === id)) throw httpErr(409, `${p}/${id} 已在供应商模型列表里`);
        arr.push({ id, name: id, ...mmModelFields(o) }); T(["models", "providers", p, "models"], true);
        if (o.addToAllowlist !== false) { const ref = `${p}/${id}`, a = allow()[ref] || {}; const al = mmStr(o.alias, "alias", 40); allow()[ref] = { ...a, ...(al ? { alias: al } : {}) }; T(["agents", "defaults", "models", ref]); } break; }
      case "updateModel": { const [p, id] = mmSplit(o.ref), ref = `${p}/${id}`; const pc = provs()[p]; const pm = pc?.models?.find(m => m.id === id); const f = mmModelFields(o);
        if (Object.keys(f).length) { if (!pm) throw httpErr(404, `${ref} 不在供应商模型列表里，先 addModel`); Object.assign(pm, f); T(["models", "providers", p, "models"], true); }
        if ("alias" in o) { const al = o.alias === null || o.alias === "" ? null : mmStr(o.alias, "alias", 40); const a = { ...(allow()[ref] || {}) }; if (al) a.alias = al; else delete a.alias; allow()[ref] = a; T(["agents", "defaults", "models", ref]); } break; }
      case "removeModel": { const [p, id] = mmSplit(o.ref), ref = `${p}/${id}`; const a = allow()[ref]; let hit = false;
        if (a?.agentRuntime) throw httpErr(409, `${ref} 带 Claude/CLI 运行时配置，不在这里删`); if (model().primary === ref) throw httpErr(409, "这是默认模型，先换默认再删");
        const pc = provs()[p]; if (pc?.models?.some(m => m.id === id)) { pc.models = pc.models.filter(m => m.id !== id); hit = true; T(["models", "providers", p, "models"], true); }
        if (a) { delete allow()[ref]; hit = true; T(["agents", "defaults", "models", ref]); }
        const fb = model().fallbacks || []; if (fb.includes(ref)) { model().fallbacks = fb.filter(r => r !== ref); T(["agents", "defaults", "model", "fallbacks"], true); }
        if (!hit) throw httpErr(404, `${ref} 不存在`); break; }
      case "setPrimary": { const [p, id] = mmSplit(o.ref), ref = `${p}/${id}`; if (!allow()[ref] && !provs()[p]?.models?.some(m => m.id === id)) { if (!adopt(ref)) throw httpErr(404, `${ref} 不是已配置的模型`); }
        model().primary = ref; T(["agents", "defaults", "model", "primary"]); if ((model().fallbacks || []).includes(ref)) { model().fallbacks = model().fallbacks.filter(r => r !== ref); T(["agents", "defaults", "model", "fallbacks"], true); } break; }
      case "setFallbacks": { if (!Array.isArray(o.refs) || o.refs.length > 8) throw httpErr(400, "refs 应为 ≤8 项的数组"); const refs = [...new Set(o.refs.map(r => mmSplit(r).join("/")))];
        for (const r of refs) { const [p, id] = mmSplit(r); if (!allow()[r] && !provs()[p]?.models?.some(m => m.id === id)) { if (!adopt(r)) throw httpErr(404, `${r} 不是已配置的模型`); } if (r === model().primary) throw httpErr(400, "备用里不能放默认模型"); }
        model().fallbacks = refs; T(["agents", "defaults", "model", "fallbacks"], true); break; }
      default: throw httpErr(400, "未知 op：" + o.op);
    } }
  for (const { path: p } of touched.values()) { const s = p.join("."); if (!(s.startsWith("models.providers.") || s.startsWith("agents.defaults.model.") || s.startsWith("agents.defaults.models."))) throw httpErr(500, "内部错误：越界路径 " + s); }
  return { next, touched: [...touched.values()] };
}
// 由 touched 路径生成 merge patch（数组整段替换），以及逆向 patch（回滚用）
function mmPatch(src, dst, touched) { const patch = {}, replacePaths = []; const under = p => touched.some(x => x.path.length < p.length && x.path.every((k, i) => k === p[i])); for (const { path: p, arr } of touched) { if (under(p)) continue; const v = mmGet(dst, p); mmSet(patch, p, v === undefined ? null : mmClone(v)); if (arr && v !== undefined) replacePaths.push(p.join(".")); } return { patch, replacePaths }; }
function mmDiff(src, dst, touched) { return touched.map(({ path: p }) => ({ path: p.join("."), keys: p, before: redact(mmClone(mmGet(src, p)) ?? null), after: redact(mmClone(mmGet(dst, p)) ?? null) })).filter(x => JSON.stringify(x.before) !== JSON.stringify(x.after)); }
function mmPingRefs(ops, next) { const out = new Set(); for (const o of ops) { if (o.op === "addModel") out.add(`${o.provider}/${String(o.id).trim()}`); if (o.op === "updateModel" || o.op === "setPrimary") out.add(mmSplit(o.ref).join("/")); if (o.op === "updateProvider") for (const m of next.models?.providers?.[o.provider]?.models || []) out.add(`${o.provider}/${m.id}`); if (o.op === "setFallbacks") for (const r of o.refs) out.add(r); } return [...out].slice(0, 10); }
const mmLiveSet = async catalog => { const m = new Map(); for (const x of catalog?.models || []) m.set(`${x.provider}/${x.id}`, { kind: "gateway" });
  for (const x of (await openaiApiModels.list().catch(() => ({ models: [] }))).models || []) { const r = `${x.provider}/${x.id}`; if (!m.has(r)) m.set(r, { kind: "openai-direct", name: x.name }); } return m; };
function mmCheckRoutes(cfg, next, catalog, live) {
  const before = cfg.agents?.defaults?.model, after = next.agents?.defaults?.model;
  const primary = model => typeof model === "string" ? model : model?.primary;
  const added = (after?.fallbacks || []).filter(ref => !before?.fallbacks?.includes(ref));
  if (primary(after) && primary(before) !== primary(after)) added.push(primary(after));
  const canSelect = chatRouteSelector(cfg, catalog);
  for (const ref of added) {
    if (!catalog) throw httpErr(503, "暂时无法从网关确认聊天模型策略，请稍后重试");
    if (!canSelect(ref, live.get(ref)?.kind === "openai-direct")) throw Object.assign(httpErr(409, `网关聊天模型策略未允许 ${ref}`), { code: "model_policy_denied" });
  }
}
async function mmPlan(b) {
  const { cfg, hash } = await mmSnapshot(); const catalog = await readModelCatalog(call).catch(() => null);
  const live = await mmLiveSet(catalog), { next, touched } = mmApplyOps(cfg, b.ops, live);
  mmCheckRoutes(cfg, next, catalog, live);
  const diff = mmDiff(cfg, next, touched); if (!diff.length) throw httpErr(400, "没有实际改动");
  const { patch, replacePaths } = mmPatch(cfg, next, touched), inv = mmPatch(next, cfg, touched);
  const reload = await mmReloadPlan(cfg, next); mmBlockRestart(reload, { diff });
  for (const [k, v] of mmPlans) if (v.t + MM_PLAN_TTL < Date.now()) mmPlans.delete(k);
  const planId = "mp_" + crypto.randomBytes(8).toString("hex"); mmPlans.set(planId, { t: Date.now(), baseHash: hash, ops: b.ops, patch, replacePaths, inv, diff, pingRefs: mmPingRefs(b.ops, next) });
  return { ok: true, dryRun: true, planId, baseHash: hash, expiresInSec: MM_PLAN_TTL / 1000, restart: "none", apply: reload.label, reload, diff, pingRefs: mmPlans.get(planId).pingRefs };
}
function mmCommitResult(r) { const rs = r?.restart; const unexpected = !!(rs && (rs.required === true || rs.scheduled === true || rs.kind === "restart")) || r?.requiresRestart === true; // 写前已拦截；这里只做异常告警
  if (unexpected) console.error("[model-manage] 网关回报需要重启，但写前判定为热更新；请人工检查"); return { restart: "none", ...(unexpected ? { warning: "网关回报需要重启（写前判定为热更新，可能规则不一致），请立刻告诉管理员" } : {}) }; }
async function mmCall(patch, replacePaths, baseHash, note) {
  const p = { raw: JSON.stringify(patch), note: "hosino-console: " + note }; if (baseHash) p.baseHash = baseHash; if (replacePaths.length) p.replacePaths = replacePaths;
  try { return await call("config.patch", p, 30000); } catch (e) { if (/hash|revision|stale|changed/i.test(e.message)) throw Object.assign(httpErr(409, "配置在你预览后被改过了，请重新预览"), { code: "baseHash_mismatch", body: { legacyCode: "stale" } }); throw httpErr(502, "网关拒绝了改动：" + pingSan(e.message)); }
}
function mmSaveBackup(o) { fs.mkdirSync(MM_DIR, { recursive: true, mode: 0o700 }); const id = new Date().toISOString().replace(/[:.]/g, "-") + "-" + crypto.randomBytes(3).toString("hex"); fs.writeFileSync(path.join(MM_DIR, id + ".json"), JSON.stringify({ id, ...o }, null, 1), { mode: 0o600 });
  const all = fs.readdirSync(MM_DIR).filter(f => f.endsWith(".json")).sort(); for (const f of all.slice(0, -50)) fs.rmSync(path.join(MM_DIR, f), { force: true }); return id; }
async function mmApply(b) {
  need(b, "planId"); const pl = mmPlans.get(b.planId); if (!pl || pl.t + MM_PLAN_TTL < Date.now()) throw Object.assign(httpErr(410, "预览已过期，请重新预览"), { code: "plan_expired" });
  mmPlans.delete(b.planId);
  { const { cfg } = await mmSnapshot(); const catalog = await readModelCatalog(call).catch(() => null);
    const live = await mmLiveSet(catalog);
    let nx; try { nx = mmApplyOps(cfg, pl.ops, live).next; } catch (e) { throw Object.assign(httpErr(409, "配置在你预览后被改过了，请重新预览"), { code: "baseHash_mismatch", body: { legacyCode: "stale" } }); }
    mmCheckRoutes(cfg, nx, catalog, live); mmBlockRestart(await mmReloadPlan(cfg, nx)); }
  const backupId = mmSaveBackup({ at: new Date().toISOString(), baseHash: pl.baseHash, ops: pl.ops, diff: pl.diff, inverse: pl.inv, forward: { patch: pl.patch, replacePaths: pl.replacePaths } });
  let r; try { r = await mmCall(pl.patch, pl.replacePaths, pl.baseHash, "model-manage " + backupId); } catch (e) { fs.rmSync(path.join(MM_DIR, backupId + ".json"), { force: true }); throw e; }
  dropCache("models", "cfg", "mauth"); return { ok: true, backupId, diff: pl.diff, ...mmCommitResult(r), pingRefs: pl.pingRefs, pingHint: "保存后可逐个调用 POST /api/models/ping 测试（同一模型 10 秒一次）" };
}
async function mmRollback(b) {
  need(b, "backupId"); if (!/^[0-9TZ-]+-[0-9a-f]{6}$/.test(b.backupId)) throw httpErr(400, "backupId 格式不对"); let bk; try { bk = JSON.parse(fs.readFileSync(path.join(MM_DIR, b.backupId + ".json"), "utf8")); } catch { throw httpErr(404, "备份不存在"); }
  const { cfg, hash } = await mmSnapshot(); const conflicts = bk.diff.filter(x => JSON.stringify(redact(mmClone(mmGet(cfg, x.keys)) ?? null)) !== JSON.stringify(x.after));
  if (conflicts.length && b.force !== true) throw Object.assign(httpErr(409, "这些地方之后又被改过，回滚会覆盖：" + conflicts.map(x => x.path).join("、") + "；确认覆盖请带 force:true"), { code: "conflict", body: { conflicts: conflicts.map(x => x.path) } });
  const rnext = mmClone(cfg); for (const x of bk.diff) mmSet(rnext, x.keys, mmClone(x.before) ?? undefined);
  const catalog = await readModelCatalog(call).catch(() => null);
  mmCheckRoutes(cfg, rnext, catalog, await mmLiveSet(catalog));
  const reload = await mmReloadPlan(cfg, rnext); mmBlockRestart(reload);
  if (b.dryRun === true) return { ok: true, dryRun: true, reload, diff: bk.diff.map(x => ({ path: x.path, before: x.after, after: x.before })), conflicts: conflicts.map(x => x.path) };
  confirmOk(b);
  const r = await mmCall(bk.inverse.patch, bk.inverse.replacePaths, hash, "model-manage rollback " + b.backupId); dropCache("models", "cfg", "mauth");
  return { ok: true, rolledBack: b.backupId, ...mmCommitResult(r) };
}
async function mmCredential(b) {
  await consoleLogs.refresh();
  const key = typeof b?.apiKey === "string" ? b.apiKey.trim() : "";
  try {
    need(b, "provider"); const p = String(b.provider); if (!MM_ID.test(p)) throw httpErr(400, "provider 格式不对");
    if (b.dryRun !== true && (key.length < 8 || key.length > 4096 || /\s/.test(key))) throw httpErr(400, "apiKey 应为 8–4096 位、不含空白");
    const [{ cfg }, names, auth] = await Promise.all([mmSnapshot(), mmSecretNames(), call("models.authStatus", {}, 20000).catch(() => null)]);
    const pc = cfg.models?.providers?.[p]; if (!pc && !Object.keys(cfg.agents?.defaults?.models || {}).some(r => r.startsWith(p + "/"))) throw httpErr(404, `供应商 ${p} 不存在`);
    const cr = mmCredOf(p, pc, names, (auth?.providers || []).find(x => x.provider === p)); if (!cr.editable) throw Object.assign(httpErr(409, `${p} 用 OAuth 登录，不能在这里改 key`), { code: "oauth_managed" });
    if (cr.kind === "inline") throw Object.assign(httpErr(409, `${p} 的 key 直接写在配置里，控制台不改这种（避免明文落盘），请改成 secret store`), { code: "inline_key" });
    const method = cr.kind === "secret-store" ? "secrets.store.set" : "models.authSetApiKey"; const hint = key ? "…" + key.slice(-4) : null;
    if (b.dryRun === true) return { ok: true, dryRun: true, provider: p, method, target: cr.target || null, restart: "none" };
    confirmOk(b); let r;
    try { r = method === "secrets.store.set" ? await call("secrets.store.set", { name: cr.target, value: key, kind: names.get(cr.target) === "secret" ? "secret" : "env" }, 20000) : await call("models.authSetApiKey", { provider: p, apiKey: key }, 20000); }
    catch (e) { throw Object.assign(httpErr(502, "网关拒绝了新 key：" + operationText(e?.message, [key])), { code: "credential_write_failed" }); }
    dropCache("models", "mauth"); const pingRefs = Object.keys(cfg.agents?.defaults?.models || {}).filter(r => r.startsWith(p + "/")).slice(0, 5);
    return { ok: true, provider: p, method, keyHint: hint, reloaded: r?.reloaded !== false, ...(r?.warning ? { warning: operationText(r.warning, [key]) } : {}), restart: "none", rollback: "旧 key 不保留（只写不读），要恢复只能再填一次旧 key", pingRefs };
  } catch (e) {
    // Rebuild the error: upstream code/body can contain the submitted key too.
    const err = httpErr(Number.isInteger(e?.http) && e.http >= 400 && e.http <= 599 ? e.http : 502, operationText(e?.message || "凭据操作失败", [key]));
    if (OP_ERROR_CODES.has(e?.code) && e.code !== key) err.code = e.code;
    throw err;
  }
}
const MM_ROUTES = {
  "GET /api/models/manage": async () => mmOverview(),
  "POST /api/models/manage/plan": W("models.manage.plan", b => (b.ops || []).map(o => o?.op).join(",").slice(0, 200), b => mmPlan(b)),
  "POST /api/models/manage/apply": W("models.manage.apply", b => String(b.planId || "").slice(0, 40), b => mmApply(b), { confirm: true }),
  "POST /api/models/manage/credential": W("models.manage.credential", b => `${String(b.provider || "").slice(0, 64)}${b.dryRun === true ? " dry" : ""}`, b => mmCredential(b)),
  "GET /api/models/manage/backups": async () => { let fl = []; try { fl = fs.readdirSync(MM_DIR).filter(f => f.endsWith(".json")).sort().reverse(); } catch {} return { backups: fl.slice(0, 50).map(f => { try { const j = JSON.parse(fs.readFileSync(path.join(MM_DIR, f), "utf8")); return { id: j.id, at: j.at, ops: (j.ops || []).map(o => o.op), paths: (j.diff || []).map(x => x.path) }; } catch { return { id: f.replace(/\.json$/, ""), broken: true }; } }) }; },
  "POST /api/models/manage/rollback": W("models.manage.rollback", b => String(b.backupId || "").slice(0, 60), b => mmRollback(b), { confirm: false }),
};
// Reuse the gateway deduplication key only for a retry of the same delivery.
function chatDeliveryId(requestId, fields) {
  if (requestId == null) return crypto.randomUUID();
  if (typeof requestId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId)) {
    throw httpErr(400, "消息请求标识无效");
  }
  const hex = crypto.createHash("sha256").update(JSON.stringify([requestId, ...fields])).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), "4" + hex.slice(13, 16), "8" + hex.slice(17, 20), hex.slice(20, 32)].join("-");
}
const LUNA_SUBSCRIPTION_MODEL = "openai/gpt-6-luna";

function lunaSessionAgent(key) {
  return typeof key === "string" && /^agent:([a-z0-9_-]{1,64}):[^:\s][^\s]*$/.exec(key)?.[1];
}

function canOfferLunaSubscriptionOff(catalog) {
  const luna = catalog.models.find(m => m.provider + "/" + m.id === LUNA_SUBSCRIPTION_MODEL);
  return luna?.runtime === "codex" && luna.available !== false && luna.manualSelectionAllowed !== false &&
    Array.isArray(luna.thinkingLevels) && !luna.thinkingLevels.some(level => level.id === "off") &&
    !luna.runtimeChoices?.some(choice => choice.runtime === "openclaw" &&
      (choice.available === false || choice.manualSelectionAllowed === false));
}

async function readLunaSubscriptionProfile(agentId) {
  const status = await call("models.authStatus", { agentId });
  const provider = status?.providers?.find(row => row.provider === "openai" && row.authProvider === "openai");
  // Do not choose a billing account for the user if more than one is available.
  if (provider?.apiKey || !Array.isArray(provider?.profiles) || provider.profiles.length !== 1) return null;
  const [profile] = provider.profiles;
  const id = profile?.profileId;
  return profile?.type === "oauth" && profile.status === "ok" &&
    (profile.source === "saved" || profile.source === "inherited") &&
    typeof id === "string" && /^openai:[\w.@+:-]{1,240}$/.test(id) &&
    !/token.sharing|siwc/i.test(id) ? id : null;
}

async function patchLunaSubscriptionOff(b) {
  const agentId = lunaSessionAgent(b.key);
  if (!agentId || b.thinkingLevel !== "off" ||
      (Object.hasOwn(b, "model") && b.model !== LUNA_SUBSCRIPTION_MODEL) ||
      Object.hasOwn(b, "agentRuntime")) {
    throw httpErr(400, "订阅 Luna 的关闭思考需选中该模型并使用 OpenClaw 内嵌引擎");
  }
  let session, catalog;
  try {
    ({ session } = await call("sessions.describe", { key: b.key, agentId }));
  } catch {
    throw httpErr(502, "暂时无法核对当前会话的可用引擎，请刷新后再试");
  }
  if (!session) throw httpErr(404, "没有找到该会话");
  if (session.modelSelectionLocked || session.runtimeSelectionLocked || /(^|:)acp(:|$)/i.test(b.key)) {
    throw httpErr(409, "当前会话的模型或引擎已锁定");
  }
  if (!Object.hasOwn(b, "model") &&
      (session.modelProvider !== "openai" ||
        (session.model !== "gpt-6-luna" && session.model !== LUNA_SUBSCRIPTION_MODEL))) {
    throw httpErr(409, "当前会话未选中订阅版 GPT-6 Luna，请刷新后重选");
  }
  try {
    catalog = await readModelCatalog(call, b.key);
  } catch {
    throw httpErr(502, "暂时无法核对当前会话的可用引擎，请刷新后再试");
  }
  if (!canOfferLunaSubscriptionOff(catalog)) throw httpErr(409, "此会话的订阅 Luna 档位已变化，请刷新后再试");
  const profile = await readLunaSubscriptionProfile(agentId).catch(() => null);
  if (!profile) throw httpErr(409, "无法确认唯一可用的 Codex 订阅账号，未切换引擎");
  try {
    await call("sessions.patch", {
      key: b.key,
      agentId,
      ...(session.sessionId ? { expectedSessionId: session.sessionId } : {}),
      model: LUNA_SUBSCRIPTION_MODEL + "@" + profile,
      agentRuntime: "openclaw",
      thinkingLevel: "off",
    });
  } catch {
    // Gateway errors and the returned entry can contain the internal profile ID.
    throw httpErr(409, "网关未能确认保存关闭思考，请刷新会话后核对当前设置");
  }
  return { ok: true };
}

const selectionWrites = new Set();
// Remove an explicit @provider:profile suffix without changing namespaced IDs such as @org/model.
const publicModelId = value => typeof value === "string" ? value.replace(/^(.+?)@[\w.-]+:.+$/, "$1") || undefined : undefined;
async function readSessionSelection(key) {
  // The list can be older than the open picker. Project only the selector's own fields.
  const { session: s } = await call("sessions.describe", { key }, 5000);
  if (!s || (s.key && s.key !== key)) return null;
  return {
    model: publicModelId(s.model), modelProvider: publicModelId(s.modelProvider),
    activeModel: publicModelId(s.activeModel) ?? null, activeModelProvider: publicModelId(s.activeModelProvider) ?? null,
    modelOverrideSource: s.modelOverrideSource, agentRuntime: s.agentRuntime?.id,
    modelSelectionLocked: s.modelSelectionLocked, runtimeSelectionLocked: s.runtimeSelectionLocked,
    thinkingLevel: s.thinkingLevel ?? null, thinkingDefault: s.thinkingDefault ?? null,
    thinkingLevels: s.thinkingLevels ?? null, thinkingOptions: s.thinkingOptions ?? null,
  };
}
async function verifySessionSelection(b) {
  // Describe the exact session, independent of page size and the sessions.list cache.
  let s;
  try { ({ session: s } = await call("sessions.describe", { key: b.key }, 5000)); }
  catch { return "unavailable"; }
  if (!s || (s.key && s.key !== b.key)) return "unavailable";
  if (b.thinkingLevel != null && s.thinkingLevel == null) return "unavailable";
  if ("thinkingLevel" in b && (s.thinkingLevel ?? null) !== b.thinkingLevel) return "mismatch";
  if (b.lunaSubscriptionOff || "model" in b) {
    if (b.model === null && !b.lunaSubscriptionOff) {
      if (s.modelOverrideSource === undefined) return "unavailable";
      if (s.modelOverrideSource !== null) return "mismatch";
    } else {
      const id = publicModelId(s.model), provider = publicModelId(s.modelProvider);
      if (!id || !provider) return "unavailable";
      const actual = id.startsWith(provider + "/") ? id : provider + "/" + id;
      if (actual !== (b.lunaSubscriptionOff ? LUNA_SUBSCRIPTION_MODEL : b.model)) return "mismatch";
    }
  }
  if (b.lunaSubscriptionOff || typeof b.agentRuntime === "string") {
    if (!s.agentRuntime?.id) return "unavailable";
    if (s.agentRuntime.id !== (b.lunaSubscriptionOff ? "openclaw" : b.agentRuntime)) return "mismatch";
  }
  if (b.agentRuntime === null) {
    // The configured runtime can legitimately resolve to the same ID after reset.
    if (!s.agentRuntime?.source) return "unavailable";
    if (s.agentRuntime.source === "session") return "mismatch";
  }
  return "confirmed";
}

async function patchSession(b) {
  need(b, "key");
  const selection = b.lunaSubscriptionOff === true || ["model", "thinkingLevel", "agentRuntime"].some(k => Object.hasOwn(b, k));
  if (selection && selectionWrites.has(b.key)) throw httpErr(409, "这个会话的模型设置正在保存，请稍后刷新再试");
  if (selection) selectionWrites.add(b.key);
  try {
    let result;
    if (b.lunaSubscriptionOff === true) result = await patchLunaSubscriptionOff(b);
    else {
      const p = { key: b.key };
      for (const k of ["model", "agentRuntime", "thinkingLevel", "label", "pinned", "fastMode"]) if (k in b) p[k] = b[k];
      result = await call("sessions.patch", p);
    }
    if (selection && b.verifySelection === true) return { ok: true, verification: await verifySessionSelection(b) };
    return result;
  } finally {
    if (selection) selectionWrites.delete(b.key);
    dropCache("ss:", "hist-sess");
  }
}


// A trace resolves a gateway assistant ID again on demand. No local page indexes,
// chat bodies, tool arguments, transcript-wide pricing or client-supplied run IDs.
const traceStamp = value => Number.isSafeInteger(value) && value >= 1e12 && value < 1e13 ? value : null;
const traceMs = value => Number.isFinite(value) && value >= 0 && value <= 864e5 ? value : null;
const traceId = value => typeof value === "string" && /^[^\s\x00-\x1f"'\\[\]]{1,256}$/.test(value) && value !== "unknown";
const traceBlocks = row => Array.isArray(row?.content) ? row.content : [];
const traceResults = row => row?.role === "toolResult" || (row?.role === "user" &&
  traceBlocks(row).length > 0 && row.content.every(isResBlock));
const traceStart = row => row?.role === "system" || (row?.role === "user" && !traceResults(row));
const traceMatch = (row, id) => {
  const key = row?.__openclaw?.id;
  return key === id || (Number.isSafeInteger(key) && key >= 0 && String(key) === id);
};
const traceModel = value => {
  const id = publicModelId(value);
  return id && /^[a-z0-9][a-z0-9_.:/+-]{0,159}$/i.test(id) && !/^(?:sk-|gh[pousr]_|github_pat_)/i.test(id)
    && redactText(id) === id ? id : null;
};
const traceSilenceToken = text => /^(NO_REPLY|HEARTBEAT_OK|No response requested\.?)$/i.test(text);
function traceSilenceMarker(row) {
  if (!row || row.__openclaw?.truncated || row.truncated || row.isError || row.is_error ||
      ["aborted","cancelled","canceled","length","content_filter","error"].includes(row.stopReason)) return false;
  const media = b => [b?.mediaUrl,b?.mediaUrls,b?.attachments].some(x=>Array.isArray(x) ? x.length : x!=null && x!=="");
  if (media(row)) return false;
  if (typeof row.content === "string") return traceSilenceToken(row.content.trim());
  const blocks = traceBlocks(row), texts = blocks.filter(b=>b?.type==="text");
  return texts.length===1 && typeof texts[0].text==="string" && traceSilenceToken(texts[0].text.trim()) &&
    blocks.every(b=>!media(b) && !b?.truncated && !b?.__openclaw?.truncated && !b?.isError && !b?.is_error &&
      (b===texts[0] || b?.type==="thinking"));
}
function tracePrice(row, usage, provider, model) {
  // Use the bundled API comparison rates only. A transcript cost, a zero
  // counter or a subscription cannot establish a charge for this reply.
  if (!provider || !model || !usage || !["input","output","cacheRead","cacheWrite"].every(k => Number.isSafeInteger(usage[k])) ||
      !usage.totalTokens || usage.totalTokens !== usage.input + usage.output + usage.cacheRead + usage.cacheWrite) return null;
  try {
    const rate = traceEstimateRecord({provider, model, usage:row.usage});
    if (rate.status !== "priced" || rate.priceKind !== "official" || rate.pricedTokens !== usage.totalTokens ||
        !Number.isFinite(rate.cost?.total) || !Number.isFinite(rate.costUpper?.total)) return null;
    return {usd:rate.cost.total, upperUsd:rate.costUpper.total, priceDate:rate.priceDate};
  } catch { return null; }
}

function traceTurn(rows, index) {
  let start = index - 1, end = index + 1;
  while (start >= 0 && !traceStart(rows[start])) start--;
  if (start < 0) return null;
  while (end < rows.length && !traceStart(rows[end])) end++;
  const trigger = rows[start], selected = rows[index], source = trigger.__openclaw?.transport;
  if (selected.model === "delivery-mirror") return null;
  const runIds = new Set(), inbound = source?.channel === "qqbot" ? source.messageId : null;
  for (let i = start; i < end; i++) {
    const row = rows[i], info = row?.__openclaw;
    if (info?.runId != null) {
      if (!traceId(info.runId)) return null;
      runIds.add(info.runId);
    }
    if (runIds.size > 1 || row?.customType === "run-failed-before-reply") return null;
    if (row?.role !== "assistant" || row.model === "delivery-mirror") continue;
    if (info?.transport?.replyToId && info.transport.replyToId !== source?.messageId) return null;
    // A tool-only planning step can precede this reply. Other replies,
    // retries or later steps make the boundaries ambiguous.
    if (i !== index && (i > index || !isQqToolPlan(row))) return null;
  }
  if (inbound && rows.some((row, i) => i !== start && traceStart(row) &&
      row.__openclaw?.transport?.channel === "qqbot" && row.__openclaw?.transport?.messageId === inbound)) return null;
  const begin = traceStamp(trigger.timestamp), at = traceStamp(selected.timestamp);
  const interval = begin && at && at >= begin && at - begin <= 1800e3 ? at - begin : null;
  return {trigger, inbound, interval, at, rows:rows.slice(start + 1, end)};
}

function traceTools(turn) {
  // Pair results by a unique call ID inside this turn only. Timestamp
  // differences are observation windows, not tool CPU or TTS service time.
  const calls = new Map(), spans = [];
  let count = 0, failed = 0, voice = false;
  for (const row of turn.rows) {
    const at = traceStamp(row?.timestamp);
    if (row?.role === "assistant" && row.model !== "delivery-mirror") {
      for (const block of traceBlocks(row).filter(isToolBlock)) {
        count++;
        if (["tts","voice_tts","xingye_tts"].includes(block.name)) voice = true;
        if (traceId(block.id)) calls.set(block.id, calls.has(block.id) ? null : {at});
      }
    }
    if (!traceResults(row)) continue;
    const results = row.role === "toolResult" ? [row] : row.content;
    for (const result of results) {
      const id = result.tool_use_id ?? result.toolCallId;
      const call = calls.get(id);
      if (!call) continue;
      if ("end" in call) { calls.set(id, null); continue; }
      call.end = at;
      call.error = (result.isError ?? result.is_error) === true;
    }
  }
  const begin = traceStamp(turn.trigger.timestamp);
  for (const call of calls.values()) {
    if (call?.error) failed++;
    if (call?.at && call.end && (!begin || call.at >= begin) && (!turn.at || call.end <= turn.at) &&
        traceMs(call.end - call.at) != null) spans.push(call);
  }
  spans.sort((a,b) => a.at - b.at);
  let total = 0, end = 0;
  for (const span of spans) {
    total += Math.max(0, span.end - Math.max(end, span.at));
    end = Math.max(end, span.end);
  }
  return {count, timed:spans.length, failed, voice, ms:spans.length ? traceMs(total) : null};
}

// A missing file timestamp need not discard the interval to a confirmed
// receipt. Verify each clock on its own origin. A measured file interval
// remains primary. Only the supplemental journal estimate has a 180s limit.
// An unreliable interval never invalidates the confirmation itself.
function journalReceiptDelay(host, confirmed, fileAt, fileFirst, measured) {
  if (host?.version !== 1 || host.state !== "matched" || !traceStamp(host.receivedAt)) return null;
  const elapsed = confirmed - host.receivedAt, before = host.beforeAgentMs;
  if (!Number.isSafeInteger(before) || before < 0 || before > elapsed) return null;
  const first = host.firstTextMs;
  if (first != null && (!Number.isSafeInteger(first) || first < before || first > elapsed)) return null;
  const delay = fileAt == null ? elapsed : measured;
  if (!Number.isSafeInteger(delay) || delay < 0 ||
      (fileAt == null ? delay > 180000 : delay !== confirmed - fileAt)) return null;
  if (fileFirst != null && (!Number.isSafeInteger(fileFirst) || fileFirst < 0 || fileFirst > delay)) return null;
  return delay;
}

async function replyTrace(raw, key, id, at, refresh = false, onTrace = null) {
  const missing = {schema:1, status:"not_found"};
  if (!Array.isArray(raw?.messages) || (raw.sessionKey != null && raw.sessionKey !== key)) return missing;
  const rows = raw.messages.slice(-1000);
  const index = rows.findIndex(m => traceMatch(m, id));
  const row = rows[index], stamp = traceStamp(row?.timestamp);
  if (row?.role !== "assistant" || rows.some((m,i) => i !== index && traceMatch(m, id)) ||
      (at != null && at !== String(stamp))) return missing;
  const turn = traceTurn(rows, index), mirror = row.model === "delivery-mirror";
  const usage = mirror ? null : messageUsage(row) ?? null;
  const provider = traceModel(row.provider), model = mirror ? null : traceModel(row.model);
  // Optional explicit timings must be attached to this exact message.
  // Never substitute QQ first-partial, message timestamps or audio length.
  const detail = mirror ? null : row.__openclaw?.timing;
  const modelMs = traceMs(detail?.modelMs), first = traceMs(detail?.firstTokenMs);
  const result = {
    schema:1, status:"ok", at:stamp, scope:mirror ? "mirror" : turn ? "turn" : "message",
    model, provider, usage, estimate:tracePrice(row, usage, provider, model), billing:"unknown",
    intervalMs:turn?.interval ?? null, tools:turn ? traceTools(turn) : null,
    phases:{ firstTokenMs:modelMs != null && first > modelMs ? null : first, modelMs, ttsMs:traceMs(detail?.ttsMs),
      receivedAt:null, queueMs:null, firstTextMs:null },
    delivery:{status:"unknown"}, logStatus:null,
  };
  if (mirror) {
    const text = textOf(row).trim();
    if (text && !/not confirmed/i.test(text)) result.delivery.status = "mirror";
    return result;
  }
  if (!turn) return result;
  const silent = traceSilenceMarker(row);
  if (silent) result.delivery.status = "silent";
  if (!traceId(turn.inbound) || turn.trigger.role !== "user") {
    if (!silent && !/:qqbot:/i.test(key) && !turn.trigger.__openclaw?.transport) result.delivery.status = "no_qq_source";
    return result;
  }
  let session;
  try {
    const list = await cached("hist-sess", 30e3, () => call("sessions.list", {limit:500}));
    session = list.sessions?.find(s => s.key === key);
  } catch {}
  if (raw.sessionId && session?.sessionId && raw.sessionId !== session.sessionId) return missing;
  let timing;
  try { timing = await qqReplyTiming({sessionKey:key, messageId:id, raw, session, includeHost:true, refresh}); }
  catch { result.logStatus = "unavailable"; return result; }
  const phase = timing?.phases || {}, status = timing?.logSource?.status;
  if (["ready","stale","partial","missing"].includes(status)) result.logStatus = status;
  const logs = result.logStatus === "ready" || result.logStatus === "partial";
  if (logs) Object.assign(result.phases, {receivedAt:traceStamp(phase.receivedAt),
    queueMs:traceMs(phase.queueMs), firstTextMs:traceMs(phase.firstTextMs)});
  if (logs && traceMs(phase.preflightMs) != null && Math.round(phase.preflightMs) === result.phases.queueMs)
    result.phases.preflightMs = phase.preflightMs;
  const fileReceivedAt = result.phases.receivedAt;
  if (timing?.hostTiming) {
    result.hostTiming = timing.hostTiming;
    if (timing.hostTiming.state === "matched") {
      result.phases.receivedAt ??= traceStamp(timing.hostTiming.receivedAt);
      result.phases.firstTextMs ??= traceMs(timing.hostTiming.firstTextMs);
    }
  }
  const observed = () => onTrace?.({key, id, inbound:turn.inbound, result, sourceRun:turn.trigger.__openclaw?.runId,
    replyRun:row.__openclaw?.runId, triggerAt:turn.trigger.timestamp});
  const confirmed = traceStamp(timing?.firstDeliveryAt), scope = timing?.deliveryScope;
  if (confirmed && ["reply","turn"].includes(scope) &&
      (timing.deliverySource === "receipt" || (logs && timing.deliverySource === "qq_send_log"))) {
    if (silent || traceSilenceToken(textOf(row).trim())) {
      result.delivery.status = "conflict";
      observed();
      return result;
    }
    result.delivery = {status:timing.deliverySource, scope, at:confirmed,
      afterMs:logs ? traceMs(phase.deliveredMs) : null,
      ...(logs && timing.deliverySource==="qq_send_log" && traceMs(phase.firstSendMs)!=null ?
        { firstSendMs:traceMs(phase.firstSendMs) } : {})};
    if (timing.deliverySource === "receipt" && result.hostTiming?.state === "matched") {
      const d = result.delivery;
      d.afterMs = timing.journalReceiptConflict ? null : journalReceiptDelay(
        result.hostTiming, confirmed, fileReceivedAt, logs ? phase.firstTextMs : null, d.afterMs);
      if (d.afterMs != null && fileReceivedAt == null) d.afterMsSource = "journal";
    }
  }
  observed();
  return result;
}
// End single-reply projection.

const R = {
  "GET /api/nook/letters": (u, b, req) => weeklyLetters.get(req, u.searchParams),
  "POST /api/nook/letters": W("nook.letters", "nook", (b, u, req) => weeklyLetters.change(req, b)),
  "GET /api/nook": () => nook.get(),
  "POST /api/nook/action": W("nook.action", "nook", b => {
    const snap = nook.action(b);
    conversationLab.noteNook(b.action, snap);
    return snap;
  }),



  // ===== v2.4 个人档案 / 搜索 / 分组 =====
  "GET /api/profiles": async () => { const p = profiles.load(); return { profiles: Object.entries(p).map(([id, v]) => ({ id, ...v, alias: loadAliases()[id] || null, lastSeenName: seenNames.get(id) || null })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) }; },
  "GET /api/qq/avatar": async u => ({ __raw: await qqAvatars.image(u.searchParams.get("ref")) }),
  "GET /api/profiles/:id": async (u, id) => { if (!isOpenId(id)) throw httpErr(400, "id 应为 32 位十六进制 QQ openid"); id = id.toLowerCase(); const p = profiles.load()[id]; return { id, qqAvatarRef: qqAvatars.known(id), profile: p || null, alias: loadAliases()[id] || null, lastSeenName: seenNames.get(id) || null }; },
  "POST /api/profiles/set": W("profiles.set", b => `${String(b.id || "").slice(0, 40)} name=${strLen(b.name)} note=${strLen(b.note)}`, async b => {
    need(b, "id"); if (!isOpenId(b.id)) throw httpErr(400, "id 应为 32 位十六进制 QQ openid");
    if (b.name != null && typeof b.name !== "string" || b.note != null && typeof b.note !== "string") throw httpErr(400, "name/note 必须是字符串");
    const id = b.id.toLowerCase(), name = String(b.name ?? "").trim(), note = String(b.note ?? "").trim();
    if (strLen(name) > 40) throw httpErr(400, "名字最多 40 个字"); if (note.length > 4000) throw httpErr(400, "备注最多 4000 字符");
    const p = { ...profiles.load() };
    if (!name && !note) { const existed = id in p; delete p[id]; profiles.save(p); return { ok: true, id, deleted: existed }; }
    p[id] = { name: name || null, note, updatedAt: Date.now() }; profiles.save(p); return { ok: true, id, profile: p[id] };
  }),
  "GET /api/search": async u => {
    const q = (u.searchParams.get("q") || "").trim(); if (!q) throw httpErr(400, "缺少参数：q"); if (q.length > 4096) throw httpErr(400, "q 过长（≤4096）");
    const limit = Math.min(25, qi(u, "limit", 10, 25)); const sk = u.searchParams.get("sessionKey");
    const p = { query: q, limit }; if (sk) { if (sk.length > 300) throw httpErr(400, "sessionKey 过长"); p.sessionKeys = [sk]; }
    const r = await call("sessions.search", p, 20000);
    return { truncated: !!r.truncated, results: (r.results || []).map(x => { const alias = aliasFor(x.sessionKey); return { ...x, alias, displayName: alias || qqIdOf(x.sessionKey) || x.sessionKey, groupId: groupOf(x.sessionKey) }; }) };
  },
  "GET /api/groups": async () => ({ groups: [...groups.load().groups].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt) }),
  "POST /api/groups/set": W("groups.set", b => `${b.id || "new"} name=${strLen(b.name)} keys=${Array.isArray(b.sessionKeys) ? b.sessionKeys.length : "?"}`, async b => {
    if (typeof b.name !== "string" || !b.name.trim()) throw httpErr(400, "缺少参数：name"); const name = b.name.trim(); if (strLen(name) > 40) throw httpErr(400, "分组名最多 40 个字");
    if (!Array.isArray(b.sessionKeys) || b.sessionKeys.length > 500 || b.sessionKeys.some(k => typeof k !== "string" || !k || k.length > 300)) throw httpErr(400, "sessionKeys 应为字符串数组（≤500 项）");
    if (b.order != null && !Number.isInteger(b.order)) throw httpErr(400, "order 应为整数");
    if (b.id != null && !/^g_[0-9a-f]{8}$/.test(b.id)) throw httpErr(400, "id 格式不对");
    const keys = [...new Set(b.sessionKeys)]; const st = groups.load(); const all = st.groups.map(g => ({ ...g, sessionKeys: g.sessionKeys.filter(k => !keys.includes(k) || g.id === b.id) }));
    let g = b.id ? all.find(x => x.id === b.id) : null; if (b.id && !g) throw httpErr(404, "分组不存在");
    if (!g) { if (all.length >= 50) throw httpErr(400, "分组最多 50 个"); g = { id: "g_" + crypto.randomBytes(4).toString("hex"), createdAt: Date.now(), order: all.length ? Math.max(...all.map(x => x.order)) + 1 : 0 }; all.push(g); }
    Object.assign(g, { name, sessionKeys: keys, updatedAt: Date.now() }); if (b.order != null) g.order = b.order;
    groups.save({ ...st, groups: all }); return { ok: true, group: g };
  }),
  "POST /api/groups/rename": W("groups.rename", b => String(b.id || "").slice(0, 20), async b => {
    if (typeof b.id !== "string" || !/^g_[0-9a-f]{8}$/.test(b.id)) throw httpErr(400, "分组 id 格式不对");
    const name = typeof b.name === "string" ? b.name.trim() : "";
    if (!name || strLen(name) > 40) throw httpErr(400, "分组名应为 1 至 40 个字");
    const st = groups.load(), current = st.groups.find(g => g.id === b.id);
    if (!current) throw httpErr(404, "分组不存在");
    const renamed = { ...current, name, updatedAt: Date.now() };
    groups.save({ ...st, groups: st.groups.map(g => g.id === b.id ? renamed : g) });
    return { ok: true, group: renamed };
  }),
  "POST /api/groups/move": W("groups.move", b => String(b.groupId ?? "ungrouped").slice(0, 20), async b => {
    const { key, fromGroupId, groupId } = b;
    if (typeof key !== "string" || !key.trim() || key.length > 300) throw httpErr(400, "会话标识无效");
    const validId = id => id === null || (typeof id === "string" && /^g_[0-9a-f]{8}$/.test(id));
    if (!validId(fromGroupId) || !validId(groupId)) throw httpErr(400, "请指定原分组和目标分组，未分组用 null");
    const st = groups.load(), current = st.groups.find(g => g.sessionKeys.includes(key));
    const target = st.groups.find(g => g.id === groupId);
    if (groupId !== null && !target) throw httpErr(404, "目标分组不存在，请刷新后重试");
    const result = { ok: true, groupId, name: target?.name ?? null };
    if ((current?.id ?? null) === groupId) return result;
    if ((current?.id ?? null) !== fromGroupId) throw httpErr(409, "这个会话的分组已改变，请刷新后重试");
    if (target && target.sessionKeys.length >= 500) throw httpErr(400, "目标分组已达到 500 个会话上限");
    const updatedAt = Date.now();
    const next = st.groups.map(g => {
      if (g === current) return { ...g, sessionKeys: g.sessionKeys.filter(k => k !== key), updatedAt };
      if (g === target) return { ...g, sessionKeys: [...g.sessionKeys, key], updatedAt };
      return g;
    });
    groups.save({ ...st, groups: next });
    return result;
  }),
  "POST /api/groups/delete": W("groups.delete", b => String(b.id || "").slice(0, 20), async b => {
    need(b, "id"); const st = groups.load(); if (!st.groups.some(g => g.id === b.id)) throw httpErr(404, "分组不存在");
    groups.save({ ...st, groups: st.groups.filter(g => g.id !== b.id) }); return { ok: true, id: b.id };
  }, { confirm: true }),
  // ===== v2.2 别名 =====
  "GET /api/aliases": async () => ({ aliases: loadAliases() }),
  "POST /api/aliases/set": W("aliases.set", b => `${b.key} len=${String(b.alias || "").length}`, async b => {
    need(b, "key"); const key = normAliasKey(b.key); if (key.length > 200) throw httpErr(400, "key 过长");
    const alias = String(b.alias ?? "").trim(); if ([...alias].length > 40) throw httpErr(400, "别名最多 40 个字");
    const a = { ...loadAliases() }; if (alias) a[key] = alias; else delete a[key]; saveAliases(a); return { ok: true, key, alias: alias || null };
  }),
  // ===== v2.1 =====
  "GET /api/features": async () => ({ qqSend: QQ_SEND(), mediaProxy: true, mediaRemoteHosts: [...MEDIA_HOSTS], chatRecall: CHAT_RECALL(), chatRegenerate: true }),
  "GET /api/chat/recallable": async u => chatActions.recallable(u.searchParams.get("key"), u.searchParams.get("id")),
  "POST /api/chat/recall": W("chat.recall", b => `${b.mode} ${b.key} ${String(b.id || "").slice(0, 40)}`, async b => chatActions.recall(b)),
  "POST /api/chat/regenerate": W("chat.regenerate", b => `${b.key} ${String(b.id || "").slice(0, 40)} deliver=${b.deliver === true}`, async b => { const r = await chatActions.regenerate(b); dropCache("hist:", "ss:"); return r; }),
  "POST /api/qq/send": async (u, b, req) => {
    b = b || {}; if (b.attachments != null && !(Array.isArray(b.attachments) && !b.attachments.length)) throw Object.assign(httpErr(400, "QQ 直发不支持附件"), { code: "attachments_unsupported" }); const text = typeof b.text === "string" ? b.text : ""; let tg = b.target || b.sessionKey || "";
    try {
      if (!QQ_SEND()) throw httpErr(403, "QQ 直发功能未开启");
      confirmOk(b);
      if (!text.trim()) throw httpErr(400, "缺少参数：text"); if (text.length > 4000) throw httpErr(400, "内容过长（≤4000 字）");
      let to = null, accountId = "default", sessionKey;
      if (b.sessionKey) {
        const r = await call("sessions.list", { limit: 500 }); const s = (r.sessions || []).find(x => x.key === b.sessionKey);
        if (!s) throw httpErr(400, "会话不存在");
        const resolved = resolveQqSendTo({ sessionKey: b.sessionKey, session: s });
        if (!resolved.ok) throw Object.assign(httpErr(400, resolved.reason === "missing-to" ? "该会话不是 QQ 会话或没有投递目标" : "投递目标无法解析为合法的 QQ 对象，已取消发送"), { code: "qq_target_invalid" });
        to = resolved.to; accountId = resolved.accountId || "default"; sessionKey = s.key;
      } else if (b.target) {
        const resolved = resolveQqSendTo({ target: b.target });
        if (!resolved.ok) throw Object.assign(httpErr(400, "投递目标无法解析为合法的 QQ 对象，已取消发送"), { code: "qq_target_invalid" });
        to = resolved.to; accountId = resolved.accountId || "default";
      } else throw httpErr(400, "需要 sessionKey 或 target");
      tg = to;
      const r = await call("send", { to, channel: "qqbot", accountId, message: text, ...(sessionKey ? { sessionKey } : {}), idempotencyKey: chatDeliveryId(b.requestId, ["qq", sessionKey, accountId, to, text]) }, 30000);
      dropCache("ss:", ...(sessionKey ? ["hist:" + sessionKey] : [])); opLog(req, "qq.send", `${to} len=${text.length}`, true); return r;
    } catch (e) { opLog(req, "qq.send", `${tg} len=${text.length}`, false, e.message); throw e; }
  },
  // ===== v2 批次二：7 技能详情 / 8 QQ 配对 / 9 工具·MCP·Hooks / 10 审计·诊断 / 11 Agent 文件 =====
  "GET /api/skills/detail": async u => { const slug = u.searchParams.get("slug"); need({ slug }, "slug"); return cached("skd:" + slug, 600e3, () => call("skills.detail", { slug }, 20000)); },
  "GET /api/pairing": async () => call("channels.pairing.list", {}),
  "POST /api/pairing/approve": W("channels.pairing.approve", b => `${b.channel}/${b.accountId}/${b.requestId}`, async b => { need(b, "channel", "accountId", "requestId"); return call("channels.pairing.approve", { channel: b.channel, accountId: b.accountId, requestId: b.requestId, notify: false }); }),
  "POST /api/pairing/dismiss": W("channels.pairing.dismiss", b => `${b.channel}/${b.accountId}/${b.requestId}`, async b => { need(b, "channel", "accountId", "requestId"); return call("channels.pairing.dismiss", { channel: b.channel, accountId: b.accountId, requestId: b.requestId }); }),
  "GET /api/tools": async u => { const key = u.searchParams.get("key") || "agent:main:main"; return cached("tools:" + key, 60e3, () => call("tools.effective", { sessionKey: key }, 20000)); },
  "GET /api/mcp/tools": async u => { const sessionKey = u.searchParams.get("key"), viewId = u.searchParams.get("viewId"); need({ sessionKey, viewId }, "sessionKey", "viewId"); return call("mcp.app.listTools", { sessionKey, viewId }, 20000); },
  "GET /api/mcp/resources": async u => { const sessionKey = u.searchParams.get("key"), viewId = u.searchParams.get("viewId"); need({ sessionKey, viewId }, "sessionKey", "viewId"); return call("mcp.app.listResources", { sessionKey, viewId }, 20000); },
  "GET /api/hooks": async () => cached("hooks", 60e3, () => call("hooks.status", {}).then(redact)),
  "GET /api/audit": async u => { const p = { limit: qi(u, "limit", 50, 500) }; for (const k of ["cursor", "kind", "status", "sessionKey", "runId"]) if (u.searchParams.get(k)) p[k] = u.searchParams.get(k); return call("audit.list", p, 20000); },
  "GET /api/audit/activity": async u => { const p = { limit: qi(u, "limit", 50, 500) }; if (u.searchParams.get("cursor")) p.cursor = u.searchParams.get("cursor"); return call("audit.activity.list", p, 20000); },
  "GET /api/diagnostics/stability": async () => cached("diag:st", 8000, () => call("diagnostics.stability", {})),
  "GET /api/diagnostics/lanes": async () => cached("diag:ln", 8000, () => call("diagnostics.lanes", {})),
  "GET /api/agent-files": async u => call("agents.files.list", { agentId: u.searchParams.get("agentId") || "main" }),
  "GET /api/agent-files/get": async u => { const name = u.searchParams.get("name"); need({ name }, "name"); return call("agents.files.get", { agentId: u.searchParams.get("agentId") || "main", name }); },
  "POST /api/agent-files/set": W("agents.files.set", b => `${b.agentId || "main"}/${b.name}`, async b => {
    need(b, "name"); if (typeof b.content !== "string") throw httpErr(400, "缺少参数：content"); if (b.content.length > 1e6) throw httpErr(400, "内容过大");
    const agentId = b.agentId || "main";
    const cur = await call("agents.files.get", { agentId, name: b.name });
    const f = cur.file || {};
    let backup = null;
    if (!f.missing) {
      if (typeof f.content !== "string") throw httpErr(502, "读取旧内容失败，未写入");
      fs.mkdirSync(BACKUPS, { recursive: true, mode: 0o700 });
      const ts = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "");
      backup = path.join(BACKUPS, `${agentId}__${path.basename(b.name).replace(/[^\w.-]/g, "_")}__${ts}`);
      fs.writeFileSync(backup, f.content, { mode: 0o600, flag: "wx" });
    }
    const p = { agentId, name: b.name, content: b.content, ...(f.missing ? { expectedMissing: true } : f.hash ? { expectedHash: f.hash } : {}) };
    const r = await call("agents.files.set", p, 20000);
    return { ok: true, file: r.file ? { ...r.file, content: undefined } : undefined, backup };
  }, { confirm: true }),
  // ===== v2 批次一：1 cron / 2 会话 / 3 审批 / 4 费用 / 5 模型认证 =====
  "GET /api/cron/status": async () => cached("cron:status", 15e3, () => call("cron.status")),
  "GET /api/cron/get": async u => { need({ id: u.searchParams.get("id") }, "id"); return redact(await call("cron.get", { id: u.searchParams.get("id") })); },
  "GET /api/cron/runs": async u => { const p = { scope: u.searchParams.get("id") ? "job" : "all", limit: qi(u, "limit", 20, 200), offset: +u.searchParams.get("offset") || 0 }; if (u.searchParams.get("id")) p.id = u.searchParams.get("id"); const st = u.searchParams.get("status"); if (st) p.status = st; return redact(await call("cron.runs", p)); },
  "GET /api/cron/history": async u => { const id = u.searchParams.get("id"), runId = u.searchParams.get("runId"), runAtMs = +u.searchParams.get("runAtMs"); need({ id }, "id"); if (!runId && !runAtMs) throw httpErr(400, "需要 runId 或 runAtMs"); return call("cron.history", { id, ...(runId ? { runId } : { runAtMs }), limit: qi(u, "limit", 100, 200) }, 20000); },
  "POST /api/cron/add": W("cron.add", b => b.name, async b => { need(b, "name", "schedule", "sessionTarget", "wakeMode", "payload"); const p = {}; for (const k of ["name", "displayName", "description", "enabled", "schedule", "sessionTarget", "wakeMode", "payload", "delivery", "agentId", "deleteAfterRun"]) if (k in b) p[k] = b[k]; if (!p.delivery) p.delivery = { mode: "none" }; return call("cron.add", p); }, { drop: ["cron"] }),
  "POST /api/cron/update": W("cron.update", b => b.id, async b => { need(b, "id", "patch"); return call("cron.update", { id: b.id, patch: b.patch }); }, { drop: ["cron"] }),
  "POST /api/cron/remove": W("cron.remove", b => b.id, async b => { need(b, "id"); return call("cron.remove", { id: b.id }); }, { confirm: true, drop: ["cron"] }),
  "POST /api/cron/run": W("cron.run", b => b.id, async b => { need(b, "id"); return call("cron.run", { id: b.id, mode: ["force", "if-enabled", "due"].includes(b.mode) ? b.mode : "force" }, 30000); }, { drop: ["cron"] }),
  "POST /api/sessions/create": W("sessions.create", b => b.label || b.displayName || "", async b => { const p = {}; for (const k of ["label", "displayName", "model", "agentRuntime", "thinkingLevel", "agentId"]) if (b[k]) p[k] = b[k]; return call("sessions.create", p); }, { drop: ["ss:"] }),
  "POST /api/sessions/reset": W("sessions.reset", b => b.key, async b => { need(b, "key"); return call("sessions.reset", { key: b.key, reason: b.reason === "new" ? "new" : "reset" }, 30000); }, { confirm: true, drop: ["ss:"] }),
  "POST /api/sessions/compact": W("sessions.compact", b => b.key, async b => { need(b, "key"); const p = { key: b.key }; if (Number.isInteger(b.maxLines) && b.maxLines > 0) p.maxLines = b.maxLines; return call("sessions.compact", p, 120000); }, { drop: ["ss:"] }),
  "POST /api/sessions/delete": W("sessions.delete", b => b.key, async b => { need(b, "key"); return call("sessions.delete", { key: b.key, deleteTranscript: b.deleteTranscript === true }, 30000); }, { confirm: true, drop: ["ss:"] }),
  "GET /api/approvals": async () => { const [pending, g] = await Promise.all([call("exec.approval.list"), call("exec.approval.grants.list", { limit: 500 })]); return { pending: redact(pending || []), grants: g?.grants || [] }; },
  "POST /api/approvals/resolve": W("exec.approval.resolve", b => `${b.id} ${b.decision}`, async b => { need(b, "id", "decision"); if (!["allow-once", "allow-always", "deny"].includes(b.decision)) throw httpErr(400, "decision 只能是 allow-once / allow-always / deny"); const p = { id: b.id, decision: b.decision }; if (Number.isInteger(b.grantExpiresInDays)) p.grantExpiresInDays = b.grantExpiresInDays; return call("exec.approval.resolve", p); }),
  "POST /api/approvals/revoke-grant": W("exec.approval.grants.revoke", b => b.grantId, async b => { need(b, "grantId"); return call("exec.approval.grants.revoke", { grantId: b.grantId }); }, { confirm: true }),
  "GET /api/usage/cost": async u => { const sd = u.searchParams.get("startDate"), ed = u.searchParams.get("endDate"); const p = sd || ed ? { startDate: sd, endDate: ed } : { days: qi(u, "days", 30, 366) }; return usageEstimateService.get({ ...p, detail: u.searchParams.get("detail") === "1", scope: u.searchParams.get("scope") ?? "all", model: u.searchParams.get("model") ?? "" }, { refresh: u.searchParams.get("refresh") === "1" }); },
  "GET /api/models/auth": async () => cached("mauth", 60e3, () => call("models.authStatus", {}, 20000).then(redact)),
  "POST /api/models/probe": W("models.probe", probeAuditLabel, async b => {
    try { return await checkModelProbe(b, { call, profileRef }); }
    finally { dropCache("mauth"); }
  }),
  "POST /api/models/ping": W("models.ping", b => String(b.modelRef ?? "").slice(0, 200), b => modelPing(b)),
  "GET /api/ops-log": async u => { let t = ""; try { t = fs.readFileSync(OPSLOG, "utf8"); } catch {} const lines = t.trim().split("\n").filter(Boolean).slice(-qi(u, "limit", 200, 2000)).reverse().map(l => { try { return JSON.parse(l); } catch { return { raw: l }; } }); return { lines }; },

  "GET /api/overview": async () => cached("ov", 8000, async () => {
    const [info, health, status] = await Promise.all([call("system.info"), call("health"), call("status")]);
    sysPid = info.pid;
    return { info: { ...info, env: undefined }, health: redact(health), status: redact(status), host: { cpu: cpuPct(), load: fs.readFileSync("/proc/loadavg", "utf8").split(" ").slice(0, 3).map(Number), mem: mem(), disk: disk(), uptime: +fs.readFileSync("/proc/uptime", "utf8").split(" ")[0] }, gw: await gwUnit(), server: gwHello?.server };
  }),
  "GET /api/sessions": async u => { const r = await R["__sessionsRaw"](u); const q = (u.searchParams.get("q") || "").trim().toLowerCase(); const ss = r.sessions.map(x => { const alias = aliasFor(x.key); return { ...x, alias, groupId: groupOf(x.key), gatewayDisplayName: x.displayName, displayName: alias || qqIdOf(x.key) || x.displayName || x.key }; }); return { ...r, sessions: q ? ss.filter(x => [x.alias, x.displayName, x.label, x.key].some(v => String(v || "").toLowerCase().includes(q))) : ss }; },
  "__sessionsRaw": async u => cached("ss:" + u.searchParams.get("offset"), 4000, async () => {
    const r = await call("sessions.list", { limit: 200, offset: +u.searchParams.get("offset") || 0 });
    return { totalCount: r.totalCount, defaults: r.defaults, sessions: r.sessions.map(s => ({ key: s.key, qqAvatarRef: qqAvatars.direct(s), displayName: s.displayName, label: s.label, kind: s.kind, chatType: s.chatType, channel: s.channel, updatedAt: s.updatedAt, pinned: s.pinned, unread: s.unread, archived: s.archived, status: s.status, hasActiveRun: s.hasActiveRun, model: s.model, modelProvider: s.modelProvider, modelOverrideSource: s.modelOverrideSource, activeModelProvider: publicModelId(s.activeModelProvider), activeModel: publicModelId(s.activeModel), modelSelectionLocked: s.modelSelectionLocked === true, runtimeSelectionLocked: s.runtimeSelectionLocked === true, agentRuntime: s.agentRuntime?.id, thinkingLevel: s.thinkingLevel, thinkingDefault: s.thinkingDefault, thinkingLevels: s.thinkingLevels, thinkingOptions: s.thinkingOptions, totalTokens: s.totalTokens, contextTokens: s.contextTokens, participantCount: s.participantCount, isMain: s.isMain, sessionId: s.sessionId, runtimeMs: s.runtimeMs, ...publicSessionDelivery(s) })) };
  }),
  "GET /api/history": async (u, b, req) => {
    const key = u.searchParams.get("key"); need({ key }, "key");
    const sid = authed(req);
    if (!sid) throw httpErr(401, "请先登录");
    // Gateway cursors are unreliable. Always associate calls using the same full response.
    const raw = await readHistory(key, req);
    if (raw.sessionKey && raw.sessionKey !== key) throw httpErr(404, "会话记录不匹配");
    let sess = null; try { sess = (await cached("hist-sess", 30e3, () => call("sessions.list", { limit: 500 }))).sessions?.find(x => x.key === key); } catch {}
    const qq = /:qqbot:/i.test(key) || [sess?.deliveryContext?.channel, sess?.delivery?.context?.channel, sess?.channel, sess?.lastChannel]
      .some(c => typeof c === "string" && c.toLowerCase() === "qqbot");
    const group = qq && qqHistoryScope(key, sess) === "group";
    if (group) await consoleLogs.refresh();
    // A logout can invalidate pending raw reads or happen during log refresh.
    // After the final await, recheck this exact login before populating any view.
    if (authed(req) !== sid) {
      historyWindows.logout(sid);
      throw httpErr(401, "登录状态已变化，请重新登录");
    }
    const view = historyWindows.project(raw, {
      key, sid, sessionId: sess?.sessionId,
      account: sess?.deliveryContext?.accountId || sess?.lastAccountId,
      limit: qi(u, "limit", 60, 200), before: u.searchParams.get("before"),
      after: u.searchParams.get("after"), around: u.searchParams.get("around")
    });
    // Delivery is deliberately evaluated against the current consoleLogs.version on
    // every read. A receipt can arrive while chat.history itself is still cached.
    const h = formatHistory(raw, sess, view, key);
    const page = view.expose((messages, window) => chatAttIdx.merge(key, messages, window));
    if (group) try { replyPerformance.observePage({ key, page, view, session: sess, raw }, sid); }
    catch { /* The history endpoint stays available when statistics cannot be derived. */ }
    if (sess && (!raw.sessionKey || raw.sessionKey === key)) for (const m of page) {
      const ref = qqAvatars.sender(sess, m);
      if (ref) m.qqAvatarRef = ref;
    }
    const { start, windowCount, nextBefore, nextAfter } = view.range;
    return { ...h, messages: page, windowCount, gatewayHasMore: !!raw.hasMore,
      hasMore: start > 0 || !!raw.hasMore, nextBefore, nextAfter,
      ...(group ? { logSource: consoleLogs.status() } : {}) };
  },
  "GET /api/chat/reply-trace": async (u, b, req) => {
    const key = u.searchParams.get("key"), id = u.searchParams.get("id"), at = u.searchParams.get("at");
    if (!key || key.length > 512 || /[\s\x00-\x1f]/.test(key) || !traceId(id) ||
        (at != null && !/^\d{13}$/.test(at))) throw httpErr(400, "会话或消息标识无效");
    const sid = authed(req);
    if (!sid) throw httpErr(401, "请先登录");
    const flags = u.searchParams.getAll("refresh");
    const refresh = flags.length === 1 && flags[0] === "1";
    let observed;
    const result = await replyTrace(await readHistory(key, req), key, id, at, refresh, data => { observed = data; });
    if (authed(req) !== sid) {
      historyWindows.logout(sid);
      throw httpErr(401, "登录状态已变化，请重新登录");
    }
    if (observed) try { replyPerformance.observe(observed, sid); } catch { /* Optional summary must not block reply details. */ }
    return result;
  },
  "GET /api/qq/reply-timing": async (u, b, req) => {
    const key = u.searchParams.get("key"), id = u.searchParams.get("id");
    need({ key, id }, "key", "id");
    if (!/:qqbot:/i.test(key) || key.length > 512 || id.length > 256) throw httpErr(400, "会话或消息标识无效");
    const sid = authed(req);
    if (!sid) throw httpErr(401, "请先登录");
    const raw = await readHistory(key, req);
    let session;
    try { session = (await cached("hist-sess", 30e3, () => call("sessions.list", { limit: 500 }))).sessions?.find(x => x.key === key); } catch {}
    const result = await qqReplyTiming({ sessionKey: key, messageId: id, raw, session });
    if (authed(req) !== sid) {
      historyWindows.logout(sid);
      throw httpErr(401, "登录状态已变化，请重新登录");
    }
    return result;
  },
  "POST /api/send": async (u, b, req) => {
    const ups = upResolve(b.attachments, "chat"); if (!b.key || (!b.message?.trim() && !ups.length)) throw httpErr(400, "缺少会话或内容");
    if (ups.some(m => m.session !== b.key)) throw httpErr(403, "附件是为别的会话上传的");
    const atts = ups.length ? chatAttachments(ups) : undefined;
    const idem = chatDeliveryId(b.requestId, ["chat", b.key, b.message || "", !!b.deliver, ups.map(m => m.id)]);
    const r = await call("chat.send", { sessionKey: b.key, message: b.message || "", deliver: !!b.deliver, idempotencyKey: idem, ...(atts ? { attachments: atts } : {}) }, ups.length ? 120000 : 30000);
    dropCache("ss:", "hist:" + b.key);
    if (ups.length) { opLog(req, "chat.send.attachments", `${b.key} ${ups.map(m => m.id).join(",")}`, true); upMarkAttached(ups); chatAttIdx.add({ key: b.key, ts: Date.now(), idem, runId: r?.runId || null, text: String(b.message || ""), ids: ups.map(m => m.id) }); }
    return ups.length ? { ...r, attachments: ups.map(upPub) } : r;
  },
  "POST /api/abort": async (u, b) => call("chat.abort", { sessionKey: b.key }),
  "POST /api/patch": async (u, b) => patchSession(b),
  "GET /api/models": async u => {
    const key = u?.searchParams.get("sessionKey")?.trim();
    if (!key) return cached("models", 60e3, () => readModelCatalog(call));
    const [catalog, selection] = await Promise.all([readModelCatalog(call, key), readSessionSelection(key).catch(() => null)]);
    catalog.sessionSelection = selection;
    const agentId = lunaSessionAgent(key);
    if (!agentId || /(^|:)acp(:|$)/i.test(key) || !canOfferLunaSubscriptionOff(catalog)) return catalog;
    const available = await cached("luna-subscription-off:" + agentId, 15e3,
      async () => Boolean(await readLunaSubscriptionProfile(agentId))).catch(() => false);
    return available ? { ...catalog, lunaSubscriptionOffAvailable: true } : catalog;
  },
  "GET /api/usage/openai-api": async () => openaiApiUsage(),
  "GET /api/usage": async () => cached("usage", 120e3, async () => { const [u, c, mi, oa] = await Promise.all([call("usage.status").then(redact), claudeUsage(), mimoUsage(), openaiApiUsage()]); const providers = (u.providers || []).filter(p => p.provider !== "anthropic"); providers.push(c); const xi = providers.findIndex(p => p.provider === "xiaomi-token-plan"); if (xi >= 0) providers[xi] = { ...providers[xi], ...mi }; else providers.push({ provider: "xiaomi-token-plan", displayName: "Xiaomi MiMo Token Plan", ...mi }); const oi = providers.findIndex(p => p.provider === "openai"); if (oi >= 0) providers.splice(oi + 1, 0, oa); else providers.push(oa); return { ...u, providers }; }),
  "GET /api/vpn": async () => vpnStatus(),
  "GET /api/link": async () => vpnStatus(), // 线路状态（与旧接口同一份数据；HOSINO-LINK-REAL-STATUS v1）
  "GET /api/server-status": async () => serverStatusService.getStatus(), // HOSINO-SERVER-STATUS v1 只读，忽略 force/refresh
  "GET /api/sub2api-status": async () => sub2apiStatusService.getStatus(), // HOSINO-SUB2API-STATUS v1 只读，后端 30s 缓存
  "GET /api/service-trends": async () => serviceTrends.getHistory(),
  "GET /api/host-health": async () => {
    const local = await cached("hostHealth", 8e3, async () => sampleHostHealth());
    return {
      losAngeles: { status: local ? "sampled" : "error", metrics: local },
      beijing: checkLinkReachability.getRemoteHealth(),
    };
  },
  "GET /api/link/history": async () => checkLinkReachability.getHistory(),
  "GET /api/link/reachability": async () => linkReachability(),
  "POST /api/link/reachability/run": W("link.reachability.run", b => `${String(b?.host || "").slice(0, 64)} ${(Array.isArray(b?.protos) ? b.protos : []).join(",")}`.slice(0, 200), async b => {
    const cfg = readProbeConfig(process.env);
    if (!cfg.configured) return unconfiguredProbeResult();
    const st = await vpnStatus();
    const hy2Port = st.instances?.find(i => i.id === "udp-backup")?.port;
    const extra = (st.instances || []).map(i => i.port).filter(Boolean);
    const allowedPorts = knownLinkPorts({ xrayPort: st.xray?.port, hy2Port, webPorts: [80, 443, ...extra] });
    const host = (b && b.host) || cfg.selfHosts[0];
    const ports = Array.isArray(b?.ports) && b.ports.length ? b.ports : allowedPorts;
    const protos = Array.isArray(b?.protos) && b.protos.length ? b.protos : ["icmp", "tcp"];
    const planned = planProbeRun({ host, ports, protos, config: cfg, allowedPorts });
    // 暂存：即使配置了提供商也不自动向第三方发请求。生产启用需另行授权。
    return { configured: true, status: "not_dispatched", message: "探测后端已记录但尚未向第三方或探测点发出请求。", plan: { jobs: planned.jobs || [], rejected: planned.rejected || [], provider: planned.provider || cfg.provider }, sampledAt: null, checks: [] };
  }),
  "GET /api/channels": async () => cached("ch", 8000, () => call("channels.status").then(redact)),
  "GET /api/plugins": async () => cached("pl", 60e3, async () => { const r = await call("plugins.list"); const prot = pluginProtected(); return { protectedRule: PLUGIN_PROTECT_RULE, plugins: r.plugins.filter(p => p.installed || p.enabled).map(p => { const pr = prot.get(p.id) || null; const err = typeof p.runtime?.error === "string" && p.runtime.error ? redactText(p.runtime.error).slice(0, 500) : null;
    return { id: p.id, name: p.name, description: p.description, version: p.version, origin: p.origin, enabled: p.enabled, state: p.state, runtime: p.runtime?.state, protected: !!pr, protectedReason: pr, error: err }; }) }; }),
  "GET /api/skills": async () => cached("sk", 60e3, () => call("skills.status").then(redact)),
  "GET /api/cron": async () => cached("cron", 15e3, () => call("cron.list").then(redact)),
  "GET /api/logs": async u => { const r = await call("logs.tail", { limit: Math.min(500, +u.searchParams.get("limit") || 200) }, 20000); const LV = ["TRACE","DEBUG","INFO","WARN","ERROR","FATAL"]; const min = LV.indexOf(String(u.searchParams.get("level") || "").toUpperCase()); return { file: r.file, lines: (r.lines || []).map(l => { try { const j = JSON.parse(l); let sub = ""; try { sub = JSON.parse(j[0]).subsystem; } catch {} return { t: j.time || j._meta?.date, lv: j._meta?.logLevelName, sub, msg: redactText(String(j.message ?? j[1] ?? "")).slice(0, 2000) }; } catch { return { msg: redactText(String(l)).slice(0, 2000) }; } }).filter(x => min < 0 || (x.lv && LV.indexOf(String(x.lv).toUpperCase()) >= min)) }; },
  "GET /api/config": async () => cached("cfg", 30e3, async () => { const r = await call("config.get"); let c = r.config || r.parsed; if (!c && r.raw) try { c = JSON.parse(r.raw); } catch { c = null; } return { path: r.path, config: redact(c) }; }),
  "POST /api/memory/search": async (u, b, req) => memSearch.search(b, "sid:" + crypto.createHash("sha256").update(String(cookieSid(req))).digest("hex").slice(0, 16)),
  "GET /api/memory/users": async () => cached("memusers", 60e3, () => memSearch.users()),
  "GET /api/memory": async u => {
    const all = await memAll(); const qs = (u.searchParams.get("q") || "").trim().toLowerCase(); const off = +u.searchParams.get("offset") || 0;
    const hit = qs ? all.filter(m => String(m.data || "").toLowerCase().includes(qs)) : all;
    const info = await cached("memcol", 60e3, () => q(`/collections/${MEMCOL}`));
    return { collection: MEMCOL, points: info.points_count, total: hit.length, items: hit.slice(off, off + 50).map(({source_session_key,source_openid_or_peer,channel,...item})=>item) };
  },
};
const openaiApiModels = makeOpenaiApiModels({ fs, cfgPath: CFG });
// HOSINO-ASR-MIMO v2：语音转文字代理。只用独立 HS_ASR_API_KEY + HS_ASR_BASE(默认 api.xiaomimimo.com/v1)，不复用 Token Plan key；缺 key 返回 503；不受静默窗口限制（不改状态）
const asr = makeAsr({ log: (req, target, ok, status) => opLog(req, "asr.transcribe", target, ok, ok ? null : { http: status }) });
const modelAuth = makeModelAuth({ call, quietGuard, onChanged: () => dropCache("mauth", "models", "cfg") });
const allowlists = makeAllowlist({ call, reloadPlan: mmReloadPlan, quietLeftMs, onApplied: () => dropCache("cfg", "ch", "models") });
const secretStore = makeSecrets({ call, onChanged: () => dropCache("cfg", "mauth", "models") });
const pluginCenter = makePluginCenter({ call, reloadPlan: mmReloadPlan, protectedPlugins: pluginProtected, quietGuard, onChanged: () => dropCache("pl", "sk", "cfg") });
Object.assign(R, MM_ROUTES, {
  "GET /api/plugin-center": () => pluginCenter.list(),
  "GET /api/plugin-center/detail": u => pluginCenter.detail(u.searchParams.get("id")),
  "POST /api/plugin-center/plan": (u, b, req) => pluginCenter.plan(b, cookieSid(req)),
  "POST /api/plugin-center/apply": W("plugin-center.apply", "native-plugin-config", (b, u, req) => pluginCenter.apply(b, cookieSid(req)), { confirm: true }),
  "GET /api/allowlist": () => allowlists.read(),
  "POST /api/allowlist/preview": (u, b) => allowlists.preview(b),
  "POST /api/allowlist/apply": W("allowlist.apply", b => Array.isArray(b.changes) ? b.changes.map(c => c?.path).join(",").slice(0, 200) : "", b => allowlists.apply(b), { confirm: true }),
  "GET /api/secrets": () => secretStore.list(),
  "POST /api/secrets/set": W("secrets.set", b => b.name, b => secretStore.set(b), { confirm: true }),
  "POST /api/secrets/clear": W("secrets.clear", b => b.name, b => secretStore.clear(b), { confirm: true }),
  "POST /api/models/auth/login": W("models.auth.login", "oauth", (b, u, req) => modelAuth.start(b, cookieSid(req)), { confirm: true }),
  "POST /api/models/auth/order": W("models.auth.order", "profiles", b => modelAuth.order(b), { confirm: true }),
});
function modelAuthRoute(method, pathname) {
  const match = /^\/api\/models\/auth\/login\/([^/]+)(?:\/(answer|cancel))?$/.exec(pathname);
  if (!match) return null;
  let id; try { id = decodeURIComponent(match[1]); } catch { throw httpErr(400, "登录流程编号无效"); }
  if (method === "GET" && !match[2]) return (u, b, req) => modelAuth.poll(id, cookieSid(req));
  if (method === "POST" && match[2] === "answer") return W("models.auth.login.answer", "oauth", (b, u, req) => modelAuth.answer(id, b, cookieSid(req)), { confirm: true });
  if (method === "POST" && match[2] === "cancel") return W("models.auth.login.cancel", "oauth", (b, u, req) => modelAuth.cancel(id, b, cookieSid(req)), { confirm: true });
  return null;
}

// ---------- v2.6：每日群报 / 星野日记 / 互动统计 / 表情库 / 主动行为参数 ----------
// 生成阶段不向 QQ 发送（生图与总结走本机 CLI `openclaw infer`，一次性推理、无会话、无投递）。v2.13 起新增“投递”阶段，见下方 HS-DIGEST-DELIVER v1：只发送已生成好的群报，开关默认开，可在 digest-settings.json / API 调整。
const WORKSPACE = process.env.OPENCLAW_WORKSPACE || path.join(STATE_DIR, "workspace");
const OPENCLAW_BIN = process.env.OPENCLAW_BIN || "openclaw";
const DIGEST_IMAGE_MODEL = process.env.DIGEST_IMAGE_MODEL || "openai/gpt-6-luna";
const DIGEST_TEXT_MODEL = process.env.DIGEST_TEXT_MODEL || ""; // 空 = 网关默认模型
const TZ = "Asia/Singapore";
const DIGEST_DIR = path.join(DATA, "digests");
const sgParts = (ms = Date.now()) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(ms).map(x => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` }; };
const sgDayOf = ms => sgParts(ms).day;
const atomicWrite = (f, data) => { fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 }); const tmp = f + ".tmp-" + process.pid; fs.writeFileSync(tmp, data, { mode: 0o600 }); fs.renameSync(tmp, f); fs.chmodSync(f, 0o600); };
const digestSettings = jsonStore("digest-settings.json", () => ({ enabled: true, time: "22:00", sessions: {}, lastRun: {}, deliver: { enabled: true, sessions: {} } }));
// Enabling a schedule never authorizes an old report or a previously blocked retry.
function digestSettingsRevision(s) {
  return crypto.createHash("sha256").update(JSON.stringify([s.enabled, s.time, s.sessions, s.deliver, s.scheduleSince, s.scheduleSinceBySession, DIGEST_DELIVER_DRY])).digest("hex");
}
function saveDigestSettings(next, key, revision, now = Date.now()) {
  const prior = digestSettings.load();
  const enable = !prior.enabled && next.enabled;
  const addGroup = key && !prior.sessions?.[key] && next.sessions?.[key];
  const allow = prior.deliver?.enabled === false && next.deliver?.enabled !== false;
  const allowGroup = key && prior.deliver?.sessions?.[key] === false && next.deliver?.sessions?.[key] !== false;
  // Older clients lack the affected-group confirmation. They can still pause a schedule.
  if (revision == null && (enable || addGroup || allow || allowGroup || next.time !== prior.time)) throw httpErr(409, "请刷新群报页面，核对定时时间和投递范围后再开启。");
  if (enable || next.time !== prior.time) next.scheduleSince = now;
  if (addGroup) next.scheduleSinceBySession = { ...prior.scheduleSinceBySession, [key]: now };
  if (allow || allowGroup) {
    next.deliver = { ...next.deliver };
    if (allow) next.deliver.enabledSince = now;
    if (allowGroup) next.deliver.enabledSinceBySession = { ...prior.deliver?.enabledSinceBySession, [key]: now };
  }
  digestSettings.save(next);
}
function digestWindowOpen(s, key, day, d) {
  if (!s.enabled || !s.sessions?.[key]) return false;
  const scheduled = Date.parse(day + "T" + s.time + ":00+08:00");
  if (!Number.isFinite(scheduled) || day !== sgParts().day || scheduled > Date.now()) return false;
  if (d && (!Number.isSafeInteger(d.startedAt) || d.startedAt < scheduled || d.startedAt > Date.now())) return false;
  let since = Math.max(s.scheduleSince || 0, s.scheduleSinceBySession?.[key] || 0);
  if (d) {
    if (s.deliver?.enabled === false || s.deliver?.sessions?.[key] === false || !digestScheduled(d, s)) return false;
    since = Math.max(since, s.deliver?.enabledSince || 0, s.deliver?.enabledSinceBySession?.[key] || 0);
    if (since && !(Number(d.startedAt) > since)) return false;
  }
  // Same clock as sgParts. A change after today's slot applies to the next scheduled day.
  return scheduled > since;
}
const isHM = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ""));
const runCli = (args, t) => new Promise(r => execFile(OPENCLAW_BIN, args, { timeout: t, maxBuffer: 8 << 20, env: { ...process.env, NO_COLOR: "1" } }, (e, o, er) => r({ e: e ? String(er || e.message).trim().slice(-400) : null, o: o || "" })));
const lastJson = s => { const i = s.indexOf("{"); if (i < 0) return null; try { return JSON.parse(s.slice(i)); } catch { for (const l of s.trim().split("\n").reverse()) { try { return JSON.parse(l); } catch {} } return null; } };
const usageOf = j => { if (!j || typeof j !== "object") return null; const u = j.usage || j.result?.usage || j.meta?.usage || j.attempts?.find?.(a => a.usage)?.usage || null; const cost = j.cost ?? j.usage?.cost ?? j.meta?.cost ?? null; return u || cost != null ? { ...(u || {}), ...(cost != null ? { cost } : {}) } : null; };
const textOfJson = j => j?.outputs?.map?.(o => o?.text).filter(Boolean).join("\n") || j?.text || j?.output || j?.payloads?.map?.(p => p.text).filter(Boolean).join("\n") || j?.result?.text || null;
const digestRunning = new Set();
const digestActive = new Set(); // Generation and delivery share one lock per persisted report id.
const digestIdFor = (key, day) => `${day}__${crypto.createHash("sha1").update(key).digest("hex").slice(0, 10)}`;
async function runDigest(key, day, opts = {}) {
  if (digestRunning.has(key + day)) throw httpErr(409, "该会话当天群报正在生成");
  const t0 = Date.now();
  const id = digestIdFor(key, day);
  if (digestActive.has(id)) throw httpErr(409, "该群报正在生成或投递中");
  const delivered = digestDelivery.load().records?.[id];
  if (delivered?.status === "delivered" || delivered?.image === "sent" || delivered?.text === "sent") throw httpErr(409, "该群报已有内容发出，不能覆盖；请继续投递或重发原群报");
  const rec = { id, sessionKey: key, name: aliasFor(key) || key, day, startedAt: t0, trigger: opts.trigger === "schedule" ? "schedule" : "manual", status: "running", messageCount: 0, text: null, image: null, usage: { text: null, image: null }, errors: [] };
  const save = () => atomicWrite(path.join(DIGEST_DIR, id + ".json"), JSON.stringify(rec, null, 1));
  let generatedImage = null;
  digestRunning.add(key + day); digestActive.add(id);
  try {
    const raw = await call("chat.history", { sessionKey: key, limit: 1000 }, 20000);
    await consoleLogs.refresh();
    const h = buildHistory(raw, null);
    const lines = [];
    for (const m of h.messages) {
      if (!m.ts || sgDayOf(m.ts) !== day) continue; const t = textOf(m).trim(); if (!t) continue;
      if (m.role === "user") lines.push(`[${sgParts(m.ts).hm}] ${m.sender?.name || aliasFor(m.senderId || "") || "群友"}: ${t.slice(0, 400)}`);
      else if (m.role === "assistant" && m.delivery === "sent" && m.model !== "delivery-mirror") lines.push(`[${sgParts(m.ts).hm}] 星野: ${t.slice(0, 400)}`);
    }
    rec.messageCount = lines.length;
    // Workspace daily memories have no reliable conversation/visibility metadata.
    // A group digest must use only the history returned for that target session.
    rec.notesUsed = false;
    if (!lines.length) { rec.status = "empty"; rec.text = "今天这个会话没有消息。"; return rec; }
    const chat = lines.join("\n").slice(-16000);
    const prompt = `你是群聊日报编辑。下面是 QQ 会话「${rec.name}」在 ${day}（${TZ}）的聊天记录。请只根据这份聊天记录，用中文写一份简短有趣的“今日群报”：标题一行、3–6 条要点（谁聊了什么、有趣瞬间）、一句总结。不要编造记录里没有的内容，不要输出 QQ openid。最后单独一行以“画面：”开头，用一句话描述一张适合作为今日群报插图的可爱插画场景（不出现真实人名和文字）。\n\n【聊天记录】\n${chat}`;
    const tr = await runCli(["infer", "model", "run", "--local", "--json", ...(DIGEST_TEXT_MODEL ? ["--model", DIGEST_TEXT_MODEL] : []), "--prompt", prompt], 180e3);
    if (tr.e) throw new Error("总结失败：" + tr.e);
    const tj = lastJson(tr.o); const text = (textOfJson(tj) || tr.o).trim(); rec.usage.text = usageOf(tj); rec.textModel = tj?.model || tj?.provider ? `${tj.provider || ""}/${tj.model || ""}` : null;
    const sm = /^画面[:：]\s*(.+)$/m.exec(text); rec.text = text.replace(/^画面[:：].*$/m, "").trim(); rec.imagePrompt = sm ? sm[1].trim().slice(0, 500) : `一只可爱的星野猫娘在群聊里和大家热闹聊天，${day} 夜晚，温暖插画风`;
    const out = path.join(DIGEST_DIR, `${id}--${crypto.randomBytes(6).toString("hex")}.png`); generatedImage = out;
    const ir = await runCli(["infer", "image", "generate", "--model", DIGEST_IMAGE_MODEL, "--prompt", rec.imagePrompt + "。温暖可爱的日系插画风格，画面中不要出现文字。", "--size", "1024x1024", "--output", out, "--json"], 300e3);
    if (ir.e || !fs.existsSync(out)) rec.errors.push("生图失败：" + (ir.e || "未生成文件"));
    else { fs.chmodSync(out, 0o600); rec.image = path.basename(out); rec.usage.image = usageOf(lastJson(ir.o)); rec.imageModel = DIGEST_IMAGE_MODEL; }
    rec.status = rec.errors.length ? "partial" : "ok"; return rec;
  } catch (e) { rec.status = "error"; rec.errors.push(String(e.message || e).slice(0, 400)); return rec; }
  finally {
    rec.finishedAt = Date.now(); rec.durationMs = rec.finishedAt - t0;
    try { save(); } catch (e) { rec.status = "error"; rec.errors.push("保存失败：" + e.message); console.error("digest save", e.message); }
    if (generatedImage && (!rec.image || rec.status === "error")) {
      // A failed atomic write can have an uncertain outcome: remove only an
      // image we can establish is not referenced by the committed report.
      let referenced = false;
      try { referenced = JSON.parse(fs.readFileSync(path.join(DIGEST_DIR, id + ".json"), "utf8")).image === path.basename(generatedImage); }
      catch (e) { referenced = e.code !== "ENOENT"; }
      if (!referenced) try { fs.rmSync(generatedImage, { force: true }); } catch (e) { console.error("digest image cleanup", e.message); }
    }
    digestRunning.delete(key + day); digestActive.delete(id);
  }
}
// Each day's successful/empty report is final for the scheduler. Failed generation
// gets at most three attempts with 1/3 minute backoff; manual runs stay available.
const DIGEST_GENERATE_MAX = 3, DIGEST_GENERATE_BACKOFF = [60e3, 180e3, 300e3];
let digestTick = false;
async function digestGenerateTick() {
  if (digestTick) return; digestTick = true;
  try {
    const s = digestSettings.load(); if (!s.enabled) return; const { day, hm } = sgParts(); if (hm < s.time) return;
    for (const [key, on] of Object.entries(s.sessions || {})) {
      const cur = digestSettings.load();
      if (!on || !digestWindowOpen(cur, key, day) || digestRunning.has(key + day)) continue;
      const id = digestIdFor(key, day), delivery = digestDelivery.load().records?.[id];
      if (digestActive.has(id)) continue;
      if (delivery?.status === "delivered" || delivery?.image === "sent" || delivery?.text === "sent") continue;
      let existing;
      try { existing = JSON.parse(fs.readFileSync(path.join(DIGEST_DIR, id + ".json"), "utf8")); } catch (e) { if (e.code !== "ENOENT") { console.error("digest read", e.message); continue; } }
      if (["ok", "partial", "empty"].includes(existing?.status)) {
        if (cur.lastRun?.[key] !== day) digestSettings.save({ ...cur, lastRun: { ...(cur.lastRun || {}), [key]: day } });
        continue;
      }
      const prior = cur.lastAttempt?.[key], attempt = prior?.day === day ? prior : { day, attempts: 0 };
      if (cur.lastRun?.[key] === day && ["ok", "partial", "empty"].includes(attempt.status)) continue;
      if (attempt.attempts >= DIGEST_GENERATE_MAX || attempt.nextAt > Date.now()) continue;
      const next = { day, attempts: attempt.attempts + 1, at: Date.now(), status: "running" };
      next.nextAt = next.at + DIGEST_GENERATE_BACKOFF[Math.min(next.attempts - 1, DIGEST_GENERATE_BACKOFF.length - 1)];
      const lastRun = { ...(cur.lastRun || {}) }; if (lastRun[key] === day) delete lastRun[key]; // Migrate the old pre-attempt marker.
      digestSettings.save({ ...cur, lastRun, lastAttempt: { ...(cur.lastAttempt || {}), [key]: next } });
      let result;
      try { result = await runDigest(key, day, { trigger: "schedule" }); }
      catch (e) { result = { status: "error", errors: [e.message] }; }
      const latest = digestSettings.load(), success = ["ok", "partial", "empty"].includes(result.status);
      const finished = { ...next, status: result.status, finishedAt: Date.now() };
      if (success) delete finished.nextAt;
      else finished.nextAt = finished.finishedAt + DIGEST_GENERATE_BACKOFF[Math.min(next.attempts - 1, DIGEST_GENERATE_BACKOFF.length - 1)];
      digestSettings.save({ ...latest, ...(success ? { lastRun: { ...(latest.lastRun || {}), [key]: day } } : {}), lastAttempt: { ...(latest.lastAttempt || {}), [key]: finished } });
    }
  } catch (e) { console.error("digest tick", e.message); } finally { digestTick = false; }
}
setInterval(digestGenerateTick, 60e3).unref();
// ---------- HS-DIGEST-DELIVER v1（v2.13）：把当天已生成的群报（图片 + 文字）发到对应 QQ 群 ----------
// 通道：网关 RPC `send`（控制台“QQ 直发”同一条已验证的路径，target=qqbot:group:<大写ID>）；图片用 base64 buffer 随 RPC 传入（不经本地路径，因此消息里绝不会出现路径或 MEDIA:）。
// 开关：digest-settings.json 的 deliver.enabled（默认 true）+ deliver.sessions[key]=false 可单独关某个群；不依赖 QQ_SEND_ENABLED（那是手动直发的闸）。
// 防重：data/digest-delivery.json，每个 日期+群（= 群报 id）一条记录，图片/文字分别记 sent，已 sent 的步骤永不重发。
// 失败：每次 tick 最多尝试一次，最多 DIGEST_DELIVER_MAX_ATTEMPTS 次（默认 3，间隔 1/3/5 分钟），之后标 failed 停止（手动 /api/digests/deliver 可 force 重试）；失败写 ops.log，不影响生成。
// 只投递 trigger=schedule 的群报（手动“立即生成”不会自动发群）；没有 trigger 字段的旧记录，若生成时间不早于设定时间点，也按定时处理（兼容部署当天由旧代码生成的群报）。
// DIGEST_DELIVER_DRY=1：只打印目标与内容、不调用网关（staging 用）。
const DIGEST_DELIVER_DRY = /^(1|true|on|yes)$/i.test(process.env.DIGEST_DELIVER_DRY || "");
const DIGEST_DELIVER_MAX = Math.max(1, Math.min(5, Math.floor(+process.env.DIGEST_DELIVER_MAX_ATTEMPTS) || 3));
const DIGEST_DELIVER_BACKOFF = [60e3, 180e3, 300e3, 300e3, 300e3].map(x => x * (+process.env.DIGEST_DELIVER_BACKOFF_SCALE || 1));
const DIGEST_IMG_MAX = 12 << 20;
const digestDelivery = jsonStore("digest-delivery.json", () => ({ records: {} }));
const digestDeliverCfg = s => ({ enabled: s?.deliver?.enabled !== false, sessions: s?.deliver?.sessions && typeof s.deliver.sessions === "object" ? s.deliver.sessions : {} });
const digestTargetOf = key => { const m = /^agent:[^:]+:qqbot:group:([0-9a-fA-F]{32})$/.exec(String(key || "")); return m ? `qqbot:group:${m[1].toUpperCase()}` : null; };
// 发给群的文字：去掉本地路径、MEDIA: 行、markdown 图片/本地链接、qqmedia 标签；限长
function digestSafeText(text) {
  let t = String(text || "");
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\((?:\/|file:|~)[^)]*\)/g, "$1").replace(/<\/?qqmedia>/gi, "");
  t = t.split("\n").filter(l => !/^\s*MEDIA:/i.test(l)).join("\n").replace(/MEDIA:\S*/gi, "");
  t = t.replace(/(?:file:\/\/)?\S*\/\S+\.(?:png|jpe?g|gif|webp|mp3|wav|silk)\b/gi, "").replace(/(?:file:\/\/)?\/(?:home|opt|tmp|root|var|srv|etc|workspace)\/[^\s)）]+/g, "");
  t = t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return t.length > 1800 ? t.slice(0, 1800).replace(/\s+\S*$/, "") + "…" : t;
}
const digestScheduled = (d, s) => d.trigger === "schedule" || (d.trigger == null && sgParts(d.startedAt).hm >= (s?.time || "22:00") && sgDayOf(d.startedAt) === d.day);
// Missing provenance in legacy reports is not evidence of conversation isolation.
const digestDeliverable = d => !!d && d.notesUsed === false && (d.status === "ok" || d.status === "partial") && typeof d.text === "string" && d.text.trim() && !!digestTargetOf(d.sessionKey);
const digestSleep = ms => new Promise(r => setTimeout(r, ms));
const digestDelivering = new Set();
function digestImagePath(id, file) {
  if (!isDigestId(id) || typeof file !== "string") return null;
  return file === `${id}.png` || (file.startsWith(`${id}--`) && /^[0-9a-f]{12}\.png$/.test(file.slice(id.length + 2))) ? path.join(DIGEST_DIR, file) : null;
}
function digestPlan(d) {
  const to = digestTargetOf(d.sessionKey); const text = digestSafeText(d.text);
  let file = null, bytes = 0;
  const f = digestImagePath(d.id, d.image); if (f) try { const st = fs.statSync(f); if (st.isFile() && st.size > 0 && st.size <= DIGEST_IMG_MAX) { file = f; bytes = st.size; } } catch {}
  return { to, text, file, bytes };
}
// 一次投递尝试（只做还没 sent 的步骤）。返回 { done, rec }。opt.send 可注入（单元测试用）
async function digestDeliverOnce(d, opt = {}) {
  if (digestActive.has(d.id)) throw httpErr(409, "该群报正在生成或投递中");
  if (d.notesUsed !== false) throw httpErr(400, "该旧群报无法确认记忆隔离，请重新生成后再发送");
  digestActive.add(d.id); digestDelivering.add(d.id);
  try {
  d = { ...d }; // Keep text and image bytes from the same report before the first await.
  const plan = digestPlan(d); let imageBuffer = null, imageError = null;
  if (plan.file) try { imageBuffer = fs.readFileSync(plan.file); } catch (e) { imageError = e; }
  const mayContinue = () => !opt.automatic || digestWindowOpen(digestSettings.load(), d.sessionKey, d.day, d);
  if (!mayContinue()) return { done: true, rec: { status: "skipped", reason: "settings-changed" } };
  const callFn = opt.call || call; const store = digestDelivery.load(); const recs = (store.records ||= {});
  let r = recs[d.id];
  if (r?.status === "delivered" && !opt.restart) return { done: true, rec: r };
  const original = r;
  if (opt.restart || !r) r = { ...r, id: d.id, day: d.day, sessionKey: d.sessionKey, status: "pending", attempts: 0, image: d.image ? "pending" : "none", text: "pending", createdAt: r?.createdAt || Date.now() };
  if (opt.restart) { r.batch = crypto.randomBytes(8).toString("hex"); delete r.nextAt; }
  recs[d.id] = r;
  if (opt.restart) try { digestDelivery.save(store); } catch (e) { if (original) recs[d.id] = original; else delete recs[d.id]; throw e; }
  const batchKey = r.batch ? `${d.id}-${r.batch}` : d.id;
  const last = r.attempts + 1 >= DIGEST_DELIVER_MAX || opt.force === true;
  if (!plan.to) { r.status = "skipped"; r.reason = "not-qq-group"; digestDelivery.save(store); return { done: true, rec: r }; }
  r.attempts += 1; r.lastAttemptAt = Date.now(); r.errors = r.errors || [];
  let to = plan.to, accountId = "default", sessionKey, targetMismatch = false;
  try { const ss = (await callFn("sessions.list", { limit: 500 }, 15000)).sessions || []; const s = ss.find(x => x.key === d.sessionKey); const dc = s?.deliveryContext || {}; if (s && (dc.channel || s.channel) === "qqbot" && dc.to) {
    if (String(dc.to).trim().replace(/^group:/i, "qqbot:group:").toLowerCase() !== plan.to.toLowerCase()) targetMismatch = true;
    else { to = plan.to; accountId = dc.accountId || "default"; sessionKey = s.key; }
  } } catch {}
  if (targetMismatch) {
    r.status = "skipped"; r.reason = "target-mismatch"; r.lastError = "QQ 投递目标与群报会话不符，已停止发送。";
    delete r.nextAt; digestDelivery.save(store); return { done: true, rec: r };
  }
  const fail = (step, e) => { const m = `${step}: ${String(e?.message || e).slice(0, 200)}`; r.errors.push(m); if (r.errors.length > 8) r.errors.shift(); r.lastError = m; };
  let stopped = false;
  try {
    if (!mayContinue()) { stopped = true; return { done:true, rec:r }; }
    if (r.image === "pending") {
      if (!plan.file) { r.image = "none"; r.errors.push("image: 文件缺失或过大，仅发文字"); }
      else {
        try { if (imageError) throw imageError; await callFn("send", { to, channel: "qqbot", accountId, buffer: imageBuffer.toString("base64"), filename: "digest.png", contentType: "image/png", idempotencyKey: `digest-${batchKey}-image` }, 60000); r.image = "sent"; r.imageAt = Date.now(); await digestSleep(opt.gapMs ?? 1500); }
        catch (e) { fail("image", e); if (!last) { r.status = "retry"; r.nextAt = Date.now() + DIGEST_DELIVER_BACKOFF[Math.min(r.attempts - 1, DIGEST_DELIVER_BACKOFF.length - 1)]; digestDelivery.save(store); return { done: false, rec: r }; } }
      }
    }
    if (r.text === "pending") {
      if (!mayContinue()) { stopped = true; return { done:true, rec:r }; }
      try { await callFn("send", { to, channel: "qqbot", accountId, message: plan.text, ...(sessionKey ? { sessionKey } : {}), idempotencyKey: `digest-${batchKey}-text` }, 30000); r.text = "sent"; r.textAt = Date.now(); }
      catch (e) { fail("text", e); }
    }
  } finally {
    const ok = r.text === "sent" && (r.image === "sent" || r.image === "none");
    if (stopped) { r.status = "skipped"; r.reason = "settings-changed"; delete r.nextAt; }
    else if (ok) { r.status = "delivered"; r.deliveredAt = Date.now(); delete r.nextAt; delete r.lastError; }
    else if (r.attempts >= DIGEST_DELIVER_MAX || opt.force === true) { r.status = "failed"; delete r.nextAt; }
    else { r.status = "retry"; r.nextAt = Date.now() + DIGEST_DELIVER_BACKOFF[Math.min(r.attempts - 1, DIGEST_DELIVER_BACKOFF.length - 1)]; }
    try { digestDelivery.save(store); } catch (e) { console.error("digest-delivery save", e.message); }
    opLog(null, "digest.deliver", `${d.id} -> ${plan.to} attempt=${r.attempts} image=${r.image} text=${r.text} status=${r.status}`, r.status === "delivered", r.status === "delivered" ? null : r.lastError);
  }
  return { done: r.status === "delivered" || r.status === "failed", rec: r };
  } finally { digestDelivering.delete(d.id); digestActive.delete(d.id); }
}
// 预演：只返回/打印将要发送的内容与目标，不调用网关
function digestDryRun(d) {
  const p = digestPlan(d); const out = { dry: true, id: d.id, sessionKey: d.sessionKey, target: p.to, imageAttached: !!p.file, imageBytes: p.bytes, imageAs: p.file ? "base64 buffer（附件，不带路径）" : null, textLength: p.text.length, text: p.text };
  console.log("[digest-deliver DRY]", JSON.stringify({ id: out.id, target: out.target, imageAttached: out.imageAttached, imageBytes: out.imageBytes, textLength: out.textLength, textPreview: p.text.slice(0, 120) }));
  return out;
}
async function digestDeliverTick() {
  const s = digestSettings.load(); const cfg = digestDeliverCfg(s); if (!s.enabled || !cfg.enabled) return; const today = sgParts().day; const store = digestDelivery.load();
  for (let d of listDigests().filter(x => x.day === today && !digestRunning.has(x.sessionKey + x.day))) {
    if (digestActive.has(d.id)) continue;
    // Earlier reports may await the gateway while this queued report is regenerated.
    try { d = JSON.parse(fs.readFileSync(path.join(DIGEST_DIR, d.id + ".json"), "utf8")); } catch { continue; }
    if (!digestDeliverable(d) || !digestWindowOpen(digestSettings.load(), d.sessionKey, d.day, d)) continue;
    const r = store.records?.[d.id]; if (r && (r.status === "delivered" || r.status === "failed" || r.status === "skipped" || r.status === "dry-run")) continue; if (!DIGEST_DELIVER_DRY && r?.nextAt && r.nextAt > Date.now()) continue;
    if (digestDelivering.has(d.id)) continue;
    if (DIGEST_DELIVER_DRY) {
      digestDryRun(d);
      const rec = r || { id: d.id, day: d.day, sessionKey: d.sessionKey, attempts: 0, image: d.image ? "pending" : "none", text: "pending", createdAt: Date.now() };
      rec.status = "dry-run"; delete rec.nextAt; store.records[d.id] = rec;
      digestDelivery.save(store); continue;
    }
    try { await digestDeliverOnce(d, { automatic: true }); } catch (e) { console.error("digest deliver", e.message); opLog(null, "digest.deliver", d.id, false, e.message); }
  }
}
let digestDeliverBusy = false;
setInterval(async () => { if (digestDeliverBusy) return; digestDeliverBusy = true; try { await digestDeliverTick(); } catch (e) { console.error("digest deliver tick", e.message); } finally { digestDeliverBusy = false; } }, +process.env.DIGEST_DELIVER_TICK_MS || 60e3).unref();
const listDigests = () => { let fsx = []; try { fsx = fs.readdirSync(DIGEST_DIR).filter(f => f.endsWith(".json")); } catch {} return fsx.map(f => { try { return JSON.parse(fs.readFileSync(path.join(DIGEST_DIR, f), "utf8")); } catch { return null; } }).filter(Boolean).sort((a, b) => b.startedAt - a.startedAt); };
const isDigestId = s => /^\d{4}-\d\d-\d\d__[0-9a-f]{10}$/.test(String(s || ""));

// 表情库（只读 workspace/stickers）+ 控制台自己从现在开始累计的使用排行
const STICKER_DIR = path.join(WORKSPACE, "stickers");
const stickerStats = jsonStore("sticker-stats.json", () => ({ since: Date.now(), counts: {}, seen: [], lastScan: null }));
const stickerFiles = () => { try { return fs.readdirSync(STICKER_DIR).filter(f => !f.startsWith(".") && /\.(png|jpe?g|gif|webp)$/i.test(f)).sort(); } catch { return []; } };
const stickerMeta = f => { const b = f.replace(/\.[^.]+$/, ""); const i = b.indexOf("-"); return { file: f, emotion: i > 0 ? b.slice(0, i) : b, source: i > 0 ? b.slice(i + 1) : null }; };
let stickerScanPending = null;
async function scanStickers() {
  if (!stickerScanPending) stickerScanPending = collectStickerStats().finally(() => { stickerScanPending = null; });
  return stickerScanPending;
}
async function collectStickerStats() {
  const logSource = await consoleLogs.refresh();
  const st = stickerStats.load(); const files = stickerFiles(); const byEmo = new Map(files.map(f => [stickerMeta(f).emotion, f]));
  const seen = new Set(st.seen), counts = Object.assign(Object.create(null), st.counts); let added = 0;
  const logSeen = new Set(st.logSeen || [...seen].filter(uid => uid.startsWith("log:")));
  const hit = (uid, f, via, ts) => { if (!f || seen.has(uid) || (ts && ts < st.since)) return; seen.add(uid); if (counts[f] && st.counts[f] === counts[f]) counts[f] = { ...counts[f], byVia: { ...counts[f].byVia } }; counts[f] ||= { total: 0, byVia: {} }; counts[f].total++; counts[f].byVia[via] = (counts[f].byVia[via] || 0) + 1; counts[f].last = Math.max(counts[f].last || 0, ts || Date.now()); added++; };
  // 1) 网关日志里的潜水表情（插件直发，不进会话历史）
  for (const { uid, file, at } of consoleLogs.stickerEvents()) {
    if (!logSeen.has(uid)) { hit(uid, file, "lurk", at); logSeen.add(uid); }
  }
  // 2) QQ 会话历史：工具 media:"stickers/xxx" 与 &&分类&& 标签
  try {
    const ss = (await call("sessions.list", { limit: 500 })).sessions || [];
    for (const s of ss.filter(x => /:qqbot:/.test(x.key))) {
      let raw; try { raw = await call("chat.history", { sessionKey: s.key, limit: 1000 }, 20000); } catch { continue; }
      for (const m of buildHistory(raw, s).messages) {
        if (m.role !== "assistant" || !m.ts || m.ts < st.since) continue;
        for (const c of m.tools || []) { const a = JSON.stringify(c.args || ""); for (const mm of a.matchAll(/stickers\/([^"\\]+?\.(?:png|jpe?g|gif|webp))/gi)) hit(`h:${m.id}:${c.id}:${mm[1]}`, mm[1], "tool", m.ts); }
        if (m.delivery === "sent") for (const mm of textOf(m).matchAll(/&&([^&\s]{1,8})&&/g)) hit(`t:${m.id}:${mm[1]}`, byEmo.get(mm[1]) || mm[1], "tag", m.ts);
      }
    }
  } catch {}
  stickerStats.save({ ...st, counts, seen: [...seen].slice(-20000), logSeen: [...logSeen].slice(-8192), logSource, lastScan: Date.now() }); return added;
}
setTimeout(() => scanStickers().catch(() => {}), 30e3).unref(); setInterval(() => scanStickers().catch(() => {}), 10 * 60e3).unref();

// 互动统计：群会话里每个发言人的消息数、她回复数（本轮有确认/推断已发出的回复）、静默数、最近互动
async function interactions(key) {
  const raw = await readHistory(key);
  await consoleLogs.refresh();
  const h = buildHistory(raw, null); const per = new Map(); const turnSender = new Map();
  for (const m of h.messages) {
    if (m.role === "user" && m.senderId) { const id = String(m.senderId).toLowerCase(); const p = per.get(id) || { id, name: null, messages: 0, replies: 0, silences: 0, unknown: 0, lastAt: 0 }; p.messages++; p.name = m.sender?.name || p.name; p.lastAt = Math.max(p.lastAt, m.ts || 0); per.set(id, p); turnSender.set(m.turnId, id); }
  }
  const turnOutcome = new Map(); for (const m of h.messages) if (m.role === "assistant" && m.delivery) { const cur = turnOutcome.get(m.turnId); if (m.delivery === "sent") turnOutcome.set(m.turnId, "sent"); else if (cur !== "sent") turnOutcome.set(m.turnId, m.delivery === "silent" && cur !== "unknown" ? "silent" : "unknown"); }
  for (const [tid, id] of turnSender) { const p = per.get(id), o = turnOutcome.get(tid); if (!o) continue; if (o === "sent") p.replies++; else if (o === "silent") p.silences++; else p.unknown++; }
  const first = h.messages.find(m => m.ts)?.ts || null;
  return { sessionKey: key, name: aliasFor(key) || key, windowFrom: first, windowCount: h.messages.length, note: "只统计网关返回的最近一个历史窗口（最多约 1000 条）；回复/静默按“轮”计，归给触发该轮的发言人", people: [...per.values()].map(p => ({ ...p, alias: loadAliases()[p.id] || null })).sort((a, b) => b.messages - a.messages) };
}

// 主动行为参数（只读 openclaw.json，敏感字段打码）
const maskCfg = o => Array.isArray(o) ? o.map(maskCfg) : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, /key|token|secret|password|hash/i.test(k) ? (v ? "已设置" : "未设置") : maskCfg(v)])) : o;
const serveFile = (res, f, ct, cache = "private, max-age=3600") => streamFile(res, f, {
  "content-type":ct, "cache-control":cache, "x-content-type-options":"nosniff"
});

Object.assign(R, {
  "GET /api/digest/settings": async () => {
    let ss = []; try { ss = (await cached("hist-sess", 30e3, () => call("sessions.list", { limit: 500 }))).sessions || []; } catch {}
    const s = digestSettings.load();
    const keys = new Set([...ss.map(x => x.key), ...Object.keys(s.sessions || {})]);
    const dc = digestDeliverCfg(s), dl = digestDelivery.load().records || {}; return { revision: digestSettingsRevision(s), enabled: !!s.enabled, time: s.time, timeZone: TZ, imageModel: DIGEST_IMAGE_MODEL, deliver: { enabled: dc.enabled, dry: DIGEST_DELIVER_DRY, maxAttempts: DIGEST_DELIVER_MAX }, sessions: [...keys].map(k => { const last = Object.values(dl).filter(x => x.sessionKey === k).sort((a, b) => b.day.localeCompare(a.day))[0]; return { sessionKey: k, name: aliasFor(k) || ss.find(x => x.key === k)?.displayName || k, kind: /:group:/.test(k) && !/:c2c:/.test(k) ? "group" : "other", enabled: !!s.sessions?.[k], lastRunDay: s.lastRun?.[k] || null, deliver: dc.sessions[k] !== false, canDeliver: !!digestTargetOf(k), lastDelivery: last ? { day: last.day, status: last.status, reason: last.reason, image: last.image, text: last.text, attempts: last.attempts, at: last.deliveredAt || last.lastAttemptAt || null } : null }; }) };
  },
  "POST /api/digest/settings/set": W("digest.settings.set", b => `${b.sessionKey || "global"} enabled=${b.enabled} time=${b.time ?? ""} global=${b.globalEnabled ?? ""} deliver=${b.deliverEnabled ?? ""}`, async b => {
    const s = { ...digestSettings.load() };
    if (b.revision != null && b.revision !== digestSettingsRevision(s)) throw httpErr(409, "群报设置已在别处修改，请按最新状态重新核对。");
    s.sessions = { ...(s.sessions || {}) };
    if (b.deliverEnabled != null) { /* HS-DIGEST-DELIVER v1 */
      if (typeof b.deliverEnabled !== "boolean") throw httpErr(400, "deliverEnabled 必须是布尔值");
      s.deliver = { enabled: s.deliver?.enabled !== false, ...(s.deliver || {}), sessions: { ...(s.deliver?.sessions || {}) } };
      if (b.sessionKey != null) { if (typeof b.sessionKey !== "string" || !b.sessionKey || b.sessionKey.length > 300) throw httpErr(400, "sessionKey 无效"); if (b.deliverEnabled) delete s.deliver.sessions[b.sessionKey]; else s.deliver.sessions[b.sessionKey] = false; }
      else s.deliver.enabled = b.deliverEnabled;
      saveDigestSettings(s, b.sessionKey, b.revision); return { ok: true, deliver: digestDeliverCfg(s) };
    }
    if (b.time != null) { if (!isHM(b.time)) throw httpErr(400, "time 格式应为 HH:MM（24 小时制）"); s.time = b.time; }
    if (b.globalEnabled != null) { if (typeof b.globalEnabled !== "boolean") throw httpErr(400, "globalEnabled 必须是布尔值"); s.enabled = b.globalEnabled; }
    if (b.sessionKey != null) { if (typeof b.sessionKey !== "string" || !b.sessionKey || b.sessionKey.length > 300) throw httpErr(400, "sessionKey 无效"); if (typeof b.enabled !== "boolean") throw httpErr(400, "enabled 必须是布尔值"); if (b.enabled) s.sessions[b.sessionKey] = true; else delete s.sessions[b.sessionKey]; }
    if (b.sessionKey == null && b.time == null && b.globalEnabled == null) throw httpErr(400, "没有要修改的项");
    saveDigestSettings(s, b.sessionKey, b.revision); return { ok: true, enabled: s.enabled, time: s.time, sessions: s.sessions };
  }, { confirm: true }),
  "GET /api/digests": async u => { const k = u.searchParams.get("key"); const all = listDigests().filter(d => !k || d.sessionKey === k); const lim = qi(u, "limit", 30, 200); const dl = digestDelivery.load().records || {}; return { digests: all.slice(0, lim).map(({ text, ...d }) => ({ ...d, delivery: dl[d.id] ? { status: dl[d.id].status, image: dl[d.id].image, text: dl[d.id].text, attempts: dl[d.id].attempts, at: dl[d.id].deliveredAt || dl[d.id].lastAttemptAt || null, error: dl[d.id].lastError || null } : null, preview: String(text || "").slice(0, 120) })), total: all.length }; },
  "POST /api/digests/run-now": W("digest.run-now", b => b.sessionKey, async b => { need(b, "sessionKey"); if (!digestSettings.load().sessions?.[b.sessionKey]) throw httpErr(400, "该会话没有开启群报"); const day = sgParts().day, id = digestIdFor(b.sessionKey, day); if (digestActive.has(id)) throw httpErr(409, "该群报正在生成或投递中"); const delivered = digestDelivery.load().records?.[id]; if (delivered?.status === "delivered" || delivered?.image === "sent" || delivered?.text === "sent") throw httpErr(409, "该群报已有内容发出，不能覆盖；请继续投递或重发原群报"); runDigest(b.sessionKey, day).catch(() => {}); return { ok: true, started: true, day }; }, { confirm: true }),
  "POST /api/digests/deliver": W("digest.deliver", b => `${b.id} dry=${!!b.dry} force=${!!b.force}`, async b => { /* HS-DIGEST-DELIVER v1：手动投递/预演；dry 不发送；force 才会对已 delivered/failed 的重发 */
    need(b, "id"); if (!isDigestId(b.id)) throw httpErr(400, "id 无效");
    if (digestActive.has(b.id)) throw httpErr(409, "该群报正在生成或投递中");
    let d; try { d = JSON.parse(fs.readFileSync(path.join(DIGEST_DIR, b.id + ".json"), "utf8")); } catch { throw httpErr(404, "群报不存在"); }
    if (d.notesUsed === true) throw httpErr(400, "该旧群报使用全局记忆，请重新生成后再发送");
    if (d.notesUsed !== false) throw httpErr(400, "该旧群报无法确认记忆隔离，请重新生成后再发送");
    if (!digestDeliverable(d)) throw httpErr(400, "该群报没有可发送的内容，或不是 QQ 群会话");
    if (b.dry === true || DIGEST_DELIVER_DRY) return digestDryRun(d);
    if (!digestSettings.load().sessions?.[d.sessionKey]) throw httpErr(400, "该会话没有开启群报");
    const store = digestDelivery.load(); const r0 = store.records?.[b.id];
    if (r0?.status === "delivered" && b.force !== true) throw httpErr(409, "该群报已投递过（防重复）；确需重发请带 force:true");
    const r = await digestDeliverOnce(d, { force: true, restart: b.force === true }); return { ok: r.rec.status === "delivered", status: r.rec.status, image: r.rec.image, text: r.rec.text, attempts: r.rec.attempts, error: r.rec.lastError || null };
  }, { confirm: true }),
  "GET /api/digests/get": async u => { const id = u.searchParams.get("id"); if (!isDigestId(id)) throw httpErr(400, "id 无效"); try { return JSON.parse(fs.readFileSync(path.join(DIGEST_DIR, id + ".json"), "utf8")); } catch { throw httpErr(404, "群报不存在"); } },
  "GET /api/diary": async () => cached("diary", 60e3, async () => { const r = await call("doctor.memory.dreamDiary", { agentId: "main" }, 15000); return { agentId: r.agentId || "main", found: !!r.found, path: r.path || null, content: r.content || "", updatedAtMs: r.updatedAtMs || null }; }),
  "GET /api/interactions": async u => {
    const key = u.searchParams.get("key");
    if (key) return cached("ia:" + key, 60e3, () => interactions(key));
    const ss = (await cached("hist-sess", 30e3, () => call("sessions.list", { limit: 500 }))).sessions || [];
    const gs = ss.filter(x => /:qqbot:/.test(x.key) && /:group:/.test(x.key) && !/:c2c:/.test(x.key));
    const groups = await Promise.all(gs.map(g => cached("ia:" + g.key, 60e3, () => interactions(g.key)).catch(e => ({ sessionKey: g.key, error: e.message }))));
    nookSignals.groups(groups);
    return { groups };
  },
  "GET /api/stickers": async () => { const logSource = await consoleLogs.refresh(); const st = stickerStats.load(); const items = stickerFiles().map(f => { let s = null; try { s = fs.statSync(path.join(STICKER_DIR, f)); } catch {} return { ...stickerMeta(f), size: s?.size ?? null, mtime: s?.mtimeMs ?? null, uses: st.counts[f]?.total || 0, byVia: st.counts[f]?.byVia || {}, lastUsed: st.counts[f]?.last || null }; }); const extra = Object.entries(st.counts).filter(([f]) => !items.some(i => i.file === f)).map(([f, c]) => ({ file: f, missing: true, uses: c.total, byVia: c.byVia, lastUsed: c.last })); return { since: st.since, lastScan: st.lastScan, logSource, items, ranking: [...items, ...extra].filter(i => i.uses).sort((a, b) => b.uses - a.uses), note: "排行从 since 起由控制台累计；来源：tool=她用工具发表情，tag=回复里的 &&分类&& 标签，lurk=插件潜水表情（网关日志，只保留约两天，控制台每 10 分钟扫描）" }; },
  "GET /api/behavior": async () => cached("behavior", 30e3, async () => {
    const c = JSON.parse(fs.readFileSync(CFG, "utf8")); const gate = c.plugins?.entries?.["qq-group-followup-gate"] || {};
    let last = null; try { last = await call("last-heartbeat", {}, 8000); } catch (e) { last = { error: e.message }; }
    return { heartbeat: maskCfg(c.agents?.defaults?.heartbeat || null), lastHeartbeat: maskCfg(last), mediaTags: maskCfg(c.channels?.qqbot?.mediaTags || null), followupGate: { enabled: gate.enabled !== false, keepalive: maskCfg(gate.config?.keepalive || null), lurkSticker: maskCfg(gate.config?.lurkSticker || null) }, groupNames: loadAliases(), readOnly: true };
  }),
});

// ---------- v2.7：表情库管理（写 workspace/stickers：manifest.json / params.json / .trash/；需要单元 drop-in 放开该目录） ----------
const STK_TRASH = path.join(STICKER_DIR, ".trash");
const STK_MANUAL = "手动入库";
const STK_EXT = { png: "png", jpg: "jpg", webp: "webp", gif: "gif" };
const isCat = s => /^[\p{Script=Han}A-Za-z0-9]{1,16}$/u.test(String(s || ""));
const sniff = b => b.length > 12 && b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG" ? "png" : b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "jpg" : b.toString("latin1", 0, 4) === "GIF8" ? "gif" : b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP" ? "webp" : null;
const sha256f = f => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const stkCatOf = f => f.replace(/\.[^.]+$/, "").split("-")[0];
function stkReadJ(name, init) { try { return JSON.parse(fs.readFileSync(path.join(STICKER_DIR, name), "utf8")); } catch (e) { if (e.code === "ENOENT") return init(); throw httpErr(500, name + " 读取失败：" + e.message); } }
function stkTrashCopy(f, tag) { fs.mkdirSync(STK_TRASH, { recursive: true, mode: 0o755 }); const ts = new Date().toISOString().replace(/[:.]/g, "-"); const dst = path.join(STK_TRASH, `${ts}-${tag || ""}${path.basename(f)}`); fs.copyFileSync(f, dst, fs.constants.COPYFILE_EXCL); return path.basename(dst); }
function stkWriteJ(name, obj) {
  const f = path.join(STICKER_DIR, name); try { if (fs.existsSync(f)) stkTrashCopy(f); } catch {}
  obj.updatedAt = Date.now(); const tmp = path.join(STICKER_DIR, `.${name}.tmp-${process.pid}`);
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 1), { mode: 0o644 }); fs.renameSync(tmp, f);
}
const stkManifest = () => stkReadJ("manifest.json", () => ({ version: 1, categories: {}, files: {} }));
const stkParams = () => stkReadJ("params.json", () => ({ version: 1 }));
function stkFreeName(cat, ext) { const used = new Set(stickerFiles().map(f => f.replace(/\.[^.]+$/, ""))); for (let n = 1; n < 1000; n++) { const stem = n === 1 ? `${cat}-${STK_MANUAL}` : `${cat}-${STK_MANUAL}${n}`; if (!used.has(stem)) return `${stem}.${ext}`; } throw httpErr(409, "序号用完了"); }
function stkDup(hash) { const m = stkManifest(); for (const [f, v] of Object.entries(m.files || {})) if (v.sha256 === hash && fs.existsSync(path.join(STICKER_DIR, f))) return f; for (const f of stickerFiles()) if (!m.files?.[f]) { try { if (sha256f(path.join(STICKER_DIR, f)) === hash) return f; } catch {} } return null; }
async function stkImport(req, u) {
  const cat = u.searchParams.get("category"); if (!isCat(cat)) throw httpErr(400, "category 需为 1–16 个中文/字母/数字（不能含 -）");
  if (u.searchParams.get("confirm") !== "1") throw httpErr(400, "需要 confirm=1 确认");
  const chunks = []; let n = 0;
  await new Promise((r, j) => { req.on("data", c => { n += c.length; if (n > 5 * 1024 * 1024) { j(httpErr(413, "图片不能超过 5MB")); req.destroy(); } else chunks.push(c); }); req.on("end", r); req.on("error", j); });
  const buf = Buffer.concat(chunks); if (!buf.length) throw httpErr(400, "空文件");
  const ext = sniff(buf); if (!ext) throw httpErr(415, "只支持 png / jpg / webp / gif（按文件内容判断）");
  const hash = crypto.createHash("sha256").update(buf).digest("hex"); const dup = stkDup(hash);
  if (dup) throw Object.assign(httpErr(409, `和已有表情重复：${dup}`), { code: "DUPLICATE" });
  const name = stkFreeName(cat, STK_EXT[ext]); const f = path.join(STICKER_DIR, name);
  const tmp = path.join(STICKER_DIR, `.import-${process.pid}-${Date.now()}.${ext}`); fs.writeFileSync(tmp, buf, { mode: 0o664 });
  try { fs.linkSync(tmp, f); } finally { try { fs.unlinkSync(tmp); } catch {} }
  const m = stkManifest(); m.categories ||= {}; m.files ||= {}; const isNewCat = !m.categories[cat];
  if (!m.categories[cat]) m.categories[cat] = { desc: "", scene: "", synonyms: [], enabled: true };
  m.files[name] = { category: cat, sha256: hash, size: buf.length, source: "manual", addedAt: Date.now() }; stkWriteJ("manifest.json", m);
  return { ok: true, file: name, category: cat, sha256: hash, size: buf.length, format: ext, newCategory: isNewCat };
}
const stkGenJobs = new Map();
function stkGenState() { const p = stkParams(); const tz = p.quietHours?.tz || "Asia/Singapore"; const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date()); let s = {}; try { s = JSON.parse(fs.readFileSync(path.join(STICKER_DIR, ".gen-state.json"), "utf8")); } catch {} const cap = Number.isFinite(+p.genDailyCap) ? +p.genDailyCap : 10; return { day, count: s.day === day ? s.count || 0 : 0, cap, enabled: p.genEnabled !== false }; }
function stkGenBump() { const g = stkGenState(); const f = path.join(STICKER_DIR, ".gen-state.json"), t = f + ".tmp-c"; fs.writeFileSync(t, JSON.stringify({ day: g.day, count: g.count + 1 })); fs.renameSync(t, f); }
// ---------- v2.11：语音参数（params.json 的 voice 段，HOSINO-VOICE-PARAMS v1） ----------
const QQ_MT_STATE = path.join(path.dirname(WORKSPACE), "qqbot", "media-tag-state.json");
const VOICE_DEFAULTS = { enabled: true, probability: 0.12, cooldownReplies: 4, tz: "Asia/Singapore", quietHours: [{ start: "00:00", end: "08:00" }], defaultEnabled: false, perConversation: {}, maxChars: 40, dailyLimit: 20, exclusiveWithSticker: true, explicitRequestOverride: false };
const isTZ = s => { try { new Intl.DateTimeFormat("en-CA", { timeZone: s }); return true; } catch { return false; } };
function voiceMerge(cur, v) {
  if (v === null) return null; // 传 null = 删除 voice 段，回到旧行为（模型自己决定）
  if (!v || typeof v !== "object" || Array.isArray(v)) throw httpErr(400, "voice 必须是对象或 null");
  const o = { ...VOICE_DEFAULTS, ...(cur && typeof cur === "object" ? cur : {}) };
  for (const [k, x] of Object.entries(v)) {
    if (["enabled", "defaultEnabled", "exclusiveWithSticker", "explicitRequestOverride"].includes(k)) { if (typeof x !== "boolean") throw httpErr(400, `voice.${k} 必须是布尔值`); o[k] = x; }
    else if (k === "probability") { if (typeof x !== "number" || !(x >= 0 && x <= 1)) throw httpErr(400, "voice.probability 应在 0–1"); o[k] = x; }
    else if (k === "cooldownReplies") { if (!Number.isInteger(x) || x < 0 || x > 100) throw httpErr(400, "voice.cooldownReplies 应为 0–100 的整数"); o[k] = x; }
    else if (k === "maxChars") { if (!Number.isInteger(x) || x < 1 || x > 200) throw httpErr(400, "voice.maxChars 应为 1–200 的整数"); o[k] = x; }
    else if (k === "dailyLimit") { if (!Number.isInteger(x) || x < 0 || x > 1000) throw httpErr(400, "voice.dailyLimit 应为 0–1000 的整数（0=不限）"); o[k] = x; }
    else if (k === "tz") { if (typeof x !== "string" || !isTZ(x)) throw httpErr(400, "voice.tz 不是有效时区"); o[k] = x; }
    else if (k === "quietHours") {
      if (x === null) { o.quietHours = []; continue; }
      if (!Array.isArray(x) || x.length > 6) throw httpErr(400, "voice.quietHours 应为最多 6 段的数组 [{start,end}]，或 null");
      o.quietHours = x.map((q, i) => { if (!isHM(q?.start) || !isHM(q?.end)) throw httpErr(400, `voice.quietHours[${i}] 需要 start/end（HH:MM）`); return { start: q.start, end: q.end }; });
    } else if (k === "perConversation") {
      if (!x || typeof x !== "object" || Array.isArray(x)) throw httpErr(400, "voice.perConversation 必须是对象"); const pc = { ...(o.perConversation || {}) };
      for (const [ck, cv] of Object.entries(x)) {
        if (!/^group:[0-9a-f]{32}$/.test(ck)) throw httpErr(400, `会话键应为 group:<32位小写hex>（私聊第二期）：${ck}`);
        if (cv === null) { delete pc[ck]; continue; }
        if (typeof cv?.enabled !== "boolean") throw httpErr(400, `${ck}.enabled 必须是布尔值`); const e = { enabled: cv.enabled };
        if (cv.probability != null) { if (typeof cv.probability !== "number" || !(cv.probability >= 0 && cv.probability <= 1)) throw httpErr(400, `${ck}.probability 应在 0–1`); e.probability = cv.probability; }
        pc[ck] = e;
      }
      o.perConversation = pc;
    } else throw httpErr(400, "不支持的语音参数：" + k);
  }
  return o;
}
function voiceToday(p) {
  const v = p?.voice; if (!v || typeof v !== "object") return { configured: false };
  const tz = v.tz || "Asia/Singapore"; const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  let groups = {}; try { groups = JSON.parse(fs.readFileSync(QQ_MT_STATE, "utf8"))?.groups || {}; } catch {}
  const limit = Number.isFinite(+v.dailyLimit) ? +v.dailyLimit : 20; const per = {};
  for (const [gid, g] of Object.entries(groups)) per["group:" + gid.toLowerCase()] = { count: g.voiceDay === day ? g.voiceDayCount || 0 : 0, lastVoiceAt: g.lastVoiceAt || null, repliesSinceVoice: g.lastVoiceReply == null ? null : (g.replies || 0) - g.lastVoiceReply };
  return { configured: true, day, tz, limit, perConversation: per };
}
const STK_PARAM_KEYS = { enabled: "bool", attachProbability: "prob", cooldownReplies: "int", defaultEnabled: "bool", genEnabled: "bool", genDailyCap: "int" };

Object.assign(R, {
  "GET /api/stickers/manifest": async () => ({ manifest: stkManifest(), genToday: stkGenState() }),
  "GET /api/stickers/params": async () => { const p = stkParams(); return { params: p, genToday: stkGenState(), voiceToday: voiceToday(p), voiceDefaults: VOICE_DEFAULTS }; },
  "POST /api/stickers/params/set": W("stickers.params.set", b => Object.keys(b.params || {}).join(","), async b => {
    const inP = b.params; if (!inP || typeof inP !== "object") throw httpErr(400, "需要 params 对象");
    const p = { ...stkParams() };
    for (const [k, v] of Object.entries(inP)) {
      const t = STK_PARAM_KEYS[k];
      if (t === "bool") { if (typeof v !== "boolean") throw httpErr(400, `${k} 必须是布尔值`); p[k] = v; }
      else if (t === "prob") { if (typeof v !== "number" || v < 0 || v > 1) throw httpErr(400, `${k} 应在 0–1`); p[k] = v; }
      else if (t === "int") { if (!Number.isInteger(v) || v < 0 || v > 1000) throw httpErr(400, `${k} 应为 0–1000 的整数`); p[k] = v; }
      else if (k === "quietHours") { if (v === null) p.quietHours = null; else { if (!isHM(v?.start) || !isHM(v?.end)) throw httpErr(400, "quietHours 需要 start/end（HH:MM）"); p.quietHours = { start: v.start, end: v.end, tz: typeof v.tz === "string" && v.tz ? v.tz : "Asia/Singapore" }; } }
      else if (k === "sessions") {
        if (!v || typeof v !== "object") throw httpErr(400, "sessions 必须是对象"); const ss = { ...(p.sessions || {}) };
        for (const [sk, sv] of Object.entries(v)) { if (!/^(group|c2c):[0-9a-f]{32}$/.test(sk)) throw httpErr(400, `会话键应为 group:<32位小写hex> 或 c2c:<openid>：${sk}`); if (sv === null) { delete ss[sk]; continue; } if (typeof sv?.enabled !== "boolean") throw httpErr(400, `${sk}.enabled 必须是布尔值`); const e = { enabled: sv.enabled }; if (sv.probability != null) { if (typeof sv.probability !== "number" || sv.probability < 0 || sv.probability > 1) throw httpErr(400, `${sk}.probability 应在 0–1`); e.probability = sv.probability; } ss[sk] = e; }
        p.sessions = ss;
      } else if (k === "voice") { const nv = voiceMerge(p.voice, v); if (nv === null) delete p.voice; else p.voice = nv; } /* v2.11 */
      else throw httpErr(400, "不支持的参数：" + k);
    }
    stkWriteJ("params.json", p); return { ok: true, params: p, voiceToday: voiceToday(p) };
  }, { confirm: true }),
  "POST /api/stickers/manifest/set": W("stickers.manifest.set", b => `look=${b.look != null} style=${b.style != null} cats=${Object.keys(b.categories || {}).join(",")}`, async b => {
    const m = stkManifest();
    if (b.look != null) { if (typeof b.look !== "string" || strLen(b.look) > 2000) throw httpErr(400, "look 最长 2000 字"); m.look = b.look; }
    if (b.style != null) { if (typeof b.style !== "string" || strLen(b.style) > 1000) throw httpErr(400, "style 最长 1000 字"); m.style = b.style; }
    if (b.categories != null) {
      if (typeof b.categories !== "object") throw httpErr(400, "categories 必须是对象"); m.categories ||= {};
      for (const [c, v] of Object.entries(b.categories)) {
        if (!isCat(c)) throw httpErr(400, "分类名无效：" + c);
        if (v === null) { if (stickerFiles().some(f => stkCatOf(f) === c)) throw httpErr(409, `分类 ${c} 下还有图片，不能删除分类`); delete m.categories[c]; continue; }
        const cur = { desc: "", scene: "", synonyms: [], enabled: true, ...(m.categories[c] || {}) };
        if (v.desc != null) { if (typeof v.desc !== "string" || strLen(v.desc) > 40) throw httpErr(400, "desc 最长 40 字"); cur.desc = v.desc; }
        if (v.scene != null) { if (typeof v.scene !== "string" || strLen(v.scene) > 40) throw httpErr(400, "scene 最长 40 字"); cur.scene = v.scene; }
        if (v.synonyms != null) { if (!Array.isArray(v.synonyms) || v.synonyms.length > 40 || v.synonyms.some(x => typeof x !== "string" || !x.trim() || strLen(x) > 16)) throw httpErr(400, "synonyms 最多 40 个、每个 ≤16 字"); cur.synonyms = [...new Set(v.synonyms.map(x => x.trim()))]; }
        if (v.enabled != null) { if (typeof v.enabled !== "boolean") throw httpErr(400, "enabled 必须是布尔值"); cur.enabled = v.enabled; }
        m.categories[c] = cur;
      }
    }
    stkWriteJ("manifest.json", m); return { ok: true, manifest: m };
  }, { confirm: true }),
  "POST /api/stickers/rename": W("stickers.rename", b => `${b.file} -> ${b.category}`, async b => {
    need(b, "file", "category"); if (!stickerFiles().includes(b.file)) throw httpErr(404, "表情不存在"); if (!isCat(b.category)) throw httpErr(400, "category 无效");
    const old = b.file, oldCat = stkCatOf(old); if (oldCat === b.category) throw httpErr(400, "分类没变");
    const ext = old.split(".").pop().toLowerCase(); const rest = old.slice(oldCat.length + 1).replace(/\.[^.]+$/, "");
    let nn;
    if (rest.startsWith(STK_MANUAL)) nn = stkFreeName(b.category, ext);
    else { const used = new Set(stickerFiles()); nn = `${b.category}-${rest.replace(/-v\d+$/, "")}.${ext}`; for (let i = 2; used.has(nn); i++) nn = `${b.category}-${rest.replace(/-v\d+$/, "")}-v${i}.${ext}`; }
    const backup = stkTrashCopy(path.join(STICKER_DIR, old), "rename-");
    fs.linkSync(path.join(STICKER_DIR, old), path.join(STICKER_DIR, nn)); fs.unlinkSync(path.join(STICKER_DIR, old));
    const m = stkManifest(); m.files ||= {}; m.categories ||= {}; const e = m.files[old] || { sha256: sha256f(path.join(STICKER_DIR, nn)), source: rest.startsWith(STK_MANUAL) ? "manual" : "generated:" + rest };
    delete m.files[old]; m.files[nn] = { ...e, category: b.category, renamedFrom: old, renamedAt: Date.now() };
    if (!m.categories[b.category]) m.categories[b.category] = { desc: "", scene: "", synonyms: [], enabled: true };
    stkWriteJ("manifest.json", m); return { ok: true, from: old, to: nn, backup };
  }, { confirm: true }),
  "POST /api/stickers/delete": W("stickers.delete", b => b.file, async b => {
    need(b, "file"); if (!stickerFiles().includes(b.file)) throw httpErr(404, "表情不存在");
    fs.mkdirSync(STK_TRASH, { recursive: true, mode: 0o755 }); const ts = new Date().toISOString().replace(/[:.]/g, "-"); const dst = `${ts}-deleted-${b.file}`;
    fs.renameSync(path.join(STICKER_DIR, b.file), path.join(STK_TRASH, dst));
    const m = stkManifest(); if (m.files?.[b.file]) { delete m.files[b.file]; stkWriteJ("manifest.json", m); }
    return { ok: true, movedTo: ".trash/" + dst };
  }, { confirm: true }),
  "GET /api/stickers/trash": async () => { let fs_ = []; try { fs_ = fs.readdirSync(STK_TRASH).filter(f => !f.startsWith(".")).sort().reverse(); } catch {} return { items: fs_.map(f => { let s = null; try { s = fs.statSync(path.join(STK_TRASH, f)); } catch {} return { file: f, size: s?.size ?? null, mtime: s?.mtimeMs ?? null }; }) }; },
  // 生成：不弹确认（李的要求），只要 X-HS；受 genEnabled / genDailyCap 约束（与群聊自动生图共用当天计数 .gen-state.json）
  "POST /api/stickers/generate": W("stickers.generate", b => b.category, async b => {
    if (!isCat(b.category)) throw httpErr(400, "category 无效"); const g = stkGenState();
    if (!g.enabled) throw httpErr(403, "params.genEnabled 已关闭");
    if (g.count >= g.cap) throw httpErr(429, `今天已生成 ${g.count}/${g.cap} 张（genDailyCap）`);
    if ([...stkGenJobs.values()].some(j => j.status === "running")) throw httpErr(409, "已有一张正在生成");
    stkGenBump(); const id = crypto.randomBytes(6).toString("hex"); const job = { id, category: b.category, status: "running", startedAt: Date.now() }; stkGenJobs.set(id, job);
    execFile("python3", [path.join(WORKSPACE, "scripts", "sticker_manager.py"), "get", b.category, "--new"], { cwd: WORKSPACE, timeout: 300e3, maxBuffer: 1 << 20, env: { ...process.env, PATH: path.join(os.homedir(), ".npm-global/bin") + ":" + path.join(os.homedir(), ".local/bin") + ":" + (process.env.PATH || "/usr/local/bin:/usr/bin:/bin") } }, (e, o, er) => {
      let j = null; try { j = JSON.parse(String(o || "").trim().split("\n").pop()); } catch {}
      Object.assign(job, { finishedAt: Date.now(), durationMs: Date.now() - job.startedAt });
      if (e || j?.status !== "ok") Object.assign(job, { status: "error", error: String(j?.error || er || e?.message || "失败").slice(-400), attempts: j?.attempts });
      else Object.assign(job, { status: "ok", file: path.basename(j.path), model: j.model, source: j.source, fallbackFrom: j.chain_tried?.length ? j.chain_tried : undefined });
      if (stkGenJobs.size > 50) stkGenJobs.delete(stkGenJobs.keys().next().value);
    });
    return { ok: true, jobId: id, genToday: { ...g, count: g.count + 1 } };
  }),
  "GET /api/stickers/generate/status": async u => { const id = u.searchParams.get("id"); if (id) { const j = stkGenJobs.get(id); if (!j) throw httpErr(404, "任务不存在（控制台重启会清空）"); return j; } return { jobs: [...stkGenJobs.values()].reverse(), genToday: stkGenState() }; },
});

// ---------- v2.8：记忆浏览 / 标错 / 先备份再删除 / 还原（直接 Qdrant REST；不重算向量；不碰 mem0-history.db 和向量模型配置） ----------
const MEM_ENT = MEMCOL + "_entities";
const MEM_BK = path.join(DATA, "memory-backup");
const MEM_BK_DAYS = 90, MEM_BK_MAX = 500;
const MEM_FILES = path.join(WORKSPACE, "memory");
const memFlags = jsonStore("memory-flags.json", () => ({}));
async function qx(method, p, body, signal = AbortSignal.timeout(30000)) { const r = await fetch(QDRANT + p, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal }); const j = await r.json().catch(() => ({})); if (!r.ok || j.status && j.status !== "ok" && typeof j.status !== "object") throw httpErr(502, `Qdrant ${r.status} ${JSON.stringify(j.status || "").slice(0, 200)}`); return j.result; }
const isPointId = s => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || "")) || /^\d{1,19}$/.test(String(s || ""));
const MEM_IDX_FIELDS = ["user_id", "source_session_key", "source_openid_or_peer", "channel", "createdAt", "attributedTo", "data"];
// v2.8.2: mem0 插件配置里的 userId（如“管理员”）是整个共享库的桶名，不是某个人
const MEM_BUCKET_DEFAULT = process.env.MEM0_USER_ID || "default";
const memBucketId = () => cached("mem0uid", 10 * 60e3, async () => { try { const r = await call("config.get"); let c = r.config || r.parsed; if (!c && r.raw) c = JSON.parse(r.raw); const u = c?.plugins?.entries?.["openclaw-mem0"]?.config?.userId; return typeof u === "string" && u.trim() ? u.trim() : MEM_BUCKET_DEFAULT; } catch { return MEM_BUCKET_DEFAULT; } });
const MEM_PREFIX_RE = /^\[\s*(?:([^\]\(\)]{0,40}?)\s*\(\s*)?([0-9a-f]{32})\s*\)?\s*\]/i;
const memPrefix = d => { const m = MEM_PREFIX_RE.exec(String(d || "")); return m ? { id: m[2].toLowerCase(), name: (m[1] || "").trim() || null } : null; };
const MEM_UNATTR = "unattributed";
const memIndex = () => cached("memidx", 5 * 60e3, async () => {
  const out = []; let off = null;
  do { const r = await qx("POST", `/collections/${MEMCOL}/points/scroll`, { limit: 1000, offset: off, with_vector: false, with_payload: MEM_IDX_FIELDS }); for (const p of r.points) { const { data, ...rest } = p.payload || {}; const pf = memPrefix(data); out.push({ id: p.id, ...rest, _prefix: pf }); } off = r.next_page_offset; } while (off);
  return out;
});
function memNameToId() { const m = new Map(); for (const [k, v] of Object.entries(loadAliases())) if (isOpenId(k) && v) m.set(String(v).trim(), k.toLowerCase()); for (const [k, v] of Object.entries(profiles.load())) if (v?.name) m.set(String(v.name).trim(), k.toLowerCase()); for (const [k, v] of seenNames) if (v && !m.has(v)) m.set(v, k); return m; }
// 归属：会话/来源字段（source）给出群和私聊对象；非共享库桶的 user_id（peer:/openid）给出说话人；
// 都没有“人”时，才用正文开头 [名字 (OPENID)] 推断（prefix）；什么都没有 → 未归属（共享库）。
// attrSrc 表示“人”是怎么定的：user_id | source | prefix | group（只知道群）| none
function memAttr(p, n2i, bucket) {
  const s = new Set(); const uid = String(p.user_id || "").trim(), sk = String(p.source_session_key || ""), src = String(p.source_openid_or_peer || "");
  let m, attrSrc = null, inferredName;
  if ((m = /:group:([0-9a-f]{32})$/i.exec(sk))) s.add("group:" + m[1].toLowerCase());
  if ((m = /:direct:([0-9a-f]{32})$/i.exec(sk))) s.add("person:" + m[1].toLowerCase());
  if (isOpenId(src)) s.add((p.channel === "group" && !/:direct:/.test(sk) ? "group:" : "person:") + src.toLowerCase());
  const srcPerson = [...s].some(k => k.startsWith("person:"));
  if (uid && uid !== bucket) {
    const n = s.size;
    if ((m = /^peer:group:([0-9a-f]+)$/i.exec(uid))) s.add("group:" + m[1].toLowerCase());
    else if ((m = /^peer:(.+)$/i.exec(uid))) { const v = m[1].trim(); if (isOpenId(v)) s.add("person:" + v.toLowerCase()); else if (n2i.get(v)) s.add("person:" + n2i.get(v)); else s.add("name:" + v); attrSrc = "user_id"; }
    else if (isOpenId(uid)) { s.add("person:" + uid.toLowerCase()); attrSrc = "user_id"; }
    else { s.add("name:" + uid); attrSrc = "user_id"; } // 裸 user_id 不按别名映射
  }
  if (!attrSrc && srcPerson) attrSrc = "source";
  if (!attrSrc) { const pf = p._prefix !== undefined ? p._prefix : memPrefix(p.data); if (pf) { s.add("person:" + pf.id); attrSrc = "prefix"; inferredName = pf.name; } }
  if (!attrSrc) attrSrc = s.size ? "group" : "none";
  if (!s.size) s.add(MEM_UNATTR);
  return { keys: [...s], attrSrc, inferredName };
}
const memSubjects = (p, n2i, bucket) => memAttr(p, n2i, bucket).keys;
async function memSubjectMap() {
  const idx = await memIndex(), n2i = memNameToId(), bucket = await memBucketId(); const map = new Map();
  for (const p of idx) { const a = memAttr(p, n2i, bucket); for (const k of a.keys) { let e = map.get(k); if (!e) map.set(k, e = { key: k, count: 0, lastAt: null, attr: { user_id: 0, source: 0, prefix: 0, group: 0, none: 0 }, raw: { user_id: new Map(), source_session_key: new Map(), source_openid_or_peer: new Map() }, ids: [] }); e.count++; e.attr[a.attrSrc]++; e.ids.push({ id: p.id, createdAt: p.createdAt || "" }); if ((p.createdAt || "") > (e.lastAt || "")) e.lastAt = p.createdAt; for (const f of ["user_id", "source_session_key", "source_openid_or_peer"]) if (p[f] != null) { const v = String(p[f]); e.raw[f].set(v, (e.raw[f].get(v) || 0) + 1); } } }
  return map;
}
function memSubjectName(k) { const [t, v] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)]; if (t === "person" || t === "group") return loadAliases()[v] || profiles.load()[v]?.name || seenNames.get(v) || null; if (t === "name") return v; if (k === MEM_UNATTR) return "未归属（共享库）"; return null; }
const memPublic = (pt, ctx) => { const p = pt.payload || {}; const { textLemmatized, ...rest } = p; const o = { id: pt.id, ...rest, flag: memFlags.load()[String(pt.id)] || null }; if (ctx) { const a = memAttr(p, ctx.n2i, ctx.bucket); o.subjects = a.keys; o.attrSrc = a.attrSrc; o.attrInferred = a.attrSrc === "prefix"; if (a.inferredName) o.inferredName = a.inferredName; } return o; };
async function memGetPoints(col, ids, withVector) { if (!ids.length) return []; return await qx("POST", `/collections/${col}/points`, { ids, with_payload: true, with_vector: !!withVector }); }
const bkFile = id => path.join(MEM_BK, `${MEMCOL}__${String(id).replace(/[^0-9a-zA-Z-]/g, "")}.json`);
function memPruneBackups() {
  let fsx = []; try { fsx = fs.readdirSync(MEM_BK).filter(f => f.endsWith(".json")).map(f => ({ f, t: fs.statSync(path.join(MEM_BK, f)).mtimeMs })).sort((a, b) => b.t - a.t); } catch { return 0; }
  let n = 0; const cut = Date.now() - MEM_BK_DAYS * 864e5;
  fsx.forEach((x, i) => { if (i >= MEM_BK_MAX || x.t < cut) { try { fs.unlinkSync(path.join(MEM_BK, x.f)); n++; } catch {} } });
  return n;
}
async function memDelete(id, reason, dryRun) {
  const [pt] = await memGetPoints(MEMCOL, [id], true); if (!pt) throw httpErr(404, "记忆不存在（可能已删除）");
  if (!Array.isArray(pt.vector) || !pt.vector.length) throw httpErr(500, "取不到向量，为安全起见不删除");
  const ents = (await qx("POST", `/collections/${MEM_ENT}/points/scroll`, { limit: 1000, with_vector: true, with_payload: true, filter: { must: [{ key: "linkedMemoryIds", match: { any: [String(id)] } }] } }).catch(e => { if (/404/.test(e.message)) return { points: [] }; throw e; })).points || [];
  const rec = { v: 1, collection: MEMCOL, entitiesCollection: MEM_ENT, id: pt.id, vector: pt.vector, payload: pt.payload, entities: ents.map(e => ({ id: e.id, vector: e.vector, payload: e.payload })), backedUpAt: Date.now(), reason: String(reason || "").slice(0, 300), vectorDims: pt.vector.length };
  const body = JSON.stringify(rec); const hash = crypto.createHash("sha256").update(body).digest("hex");
  if (dryRun) return { ok: true, dryRun: true, id: pt.id, backup: path.basename(bkFile(pt.id)), backupExists: fs.existsSync(bkFile(pt.id)), entities: ents.length, backupBytes: body.length, vectorDims: pt.vector.length };
  fs.mkdirSync(MEM_BK, { recursive: true, mode: 0o700 }); const f = bkFile(pt.id);
  if (fs.existsSync(f)) fs.renameSync(f, f.replace(/\.json$/, `.prev-${Date.now()}.json`));
  atomicWrite(f, body);
  const back = fs.readFileSync(f, "utf8"); if (crypto.createHash("sha256").update(back).digest("hex") !== hash) throw httpErr(500, "备份校验失败，未删除");
  try { const chk = JSON.parse(back); if (chk.vector.length !== pt.vector.length || chk.id !== pt.id) throw 0; } catch { throw httpErr(500, "备份内容校验失败，未删除"); }
  await qx("POST", `/collections/${MEMCOL}/points/delete?wait=true`, { points: [pt.id] });
  let entFixed = 0;
  for (const e of ents) { const ids = (e.payload?.linkedMemoryIds || []).filter(x => String(x) !== String(pt.id)); await qx("POST", `/collections/${MEM_ENT}/points/payload?wait=true`, { payload: { linkedMemoryIds: ids }, points: [e.id] }); entFixed++; }
  dropCache("memidx", "memall"); const pruned = memPruneBackups();
  return { ok: true, id: pt.id, backup: path.basename(f), sha256: hash, entitiesUpdated: entFixed, prunedBackups: pruned };
}
async function memRestore(file) {
  if (!/^[\w-]+__[0-9a-zA-Z-]+(\.prev-\d+)?\.json$/.test(String(file || ""))) throw httpErr(400, "备份文件名无效");
  let rec; try { rec = JSON.parse(fs.readFileSync(path.join(MEM_BK, file), "utf8")); } catch { throw httpErr(404, "备份不存在或损坏"); }
  if (rec.collection !== MEMCOL) throw httpErr(409, `备份属于集合 ${rec.collection}，当前在用 ${MEMCOL}，拒绝还原`);
  if (!Array.isArray(rec.vector) || rec.vector.length !== rec.vectorDims) throw httpErr(500, "备份向量不完整");
  const [cur] = await memGetPoints(MEMCOL, [rec.id], false); if (cur) throw httpErr(409, "这条记忆现在还在库里，不需要还原");
  await qx("PUT", `/collections/${MEMCOL}/points?wait=true`, { points: [{ id: rec.id, vector: rec.vector, payload: rec.payload }] });
  let ent = 0;
  for (const e of rec.entities || []) {
    const [ce] = await memGetPoints(MEM_ENT, [e.id], false);
    if (ce) { const ids = [...new Set([...(ce.payload?.linkedMemoryIds || []).map(String), String(rec.id)])]; await qx("POST", `/collections/${MEM_ENT}/points/payload?wait=true`, { payload: { linkedMemoryIds: ids }, points: [e.id] }); }
    else await qx("PUT", `/collections/${MEM_ENT}/points?wait=true`, { points: [{ id: e.id, vector: e.vector, payload: e.payload }] });
    ent++;
  }
  rec.restoredAt = Date.now(); atomicWrite(path.join(MEM_BK, file), JSON.stringify(rec)); dropCache("memidx", "memall");
  return { ok: true, id: rec.id, entitiesRestored: ent };
}

Object.assign(R, {
  "GET /api/mem/subjects": async () => {
    const map = await memSubjectMap(); const flags = memFlags.load();
    return { collection: MEMCOL, bucket: await memBucketId(), subjects: [...map.values()].map(e => ({ key: e.key, type: e.key.split(":")[0], name: memSubjectName(e.key), count: e.count, attr: e.attr, lastAt: e.lastAt, flagged: e.ids.filter(x => flags[String(x.id)]).length, raw: Object.fromEntries(Object.entries(e.raw).map(([f, m]) => [f, [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([value, count]) => ({ value, count }))])) })).sort((a, b) => b.count - a.count), note: "一条记忆可能同时出现在“人”和“群”下；raw 是原始字段值（最多 20 个）；attr 是各归属来源的条数；unattributed = 未归属（共享库）" };
  },
  "GET /api/mem/list": async u => {
    const key = u.searchParams.get("subject"); need({ subject: key }, "subject"); const map = await memSubjectMap(); const e = map.get(key); if (!e) return { subject: key, total: 0, items: [] };
    const qs = (u.searchParams.get("q") || "").trim().toLowerCase(), onlyFlagged = u.searchParams.get("flagged") === "1";
    let ids = e.ids.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(x => x.id);
    if (onlyFlagged) { const fl = memFlags.load(); ids = ids.filter(i => fl[String(i)]); }
    const off = Math.max(0, +u.searchParams.get("offset") || 0), lim = qi(u, "limit", 50, 200);
    if (qs) { const all = await memAll(); const hit = new Set(all.filter(m => String(m.data || "").toLowerCase().includes(qs)).map(m => String(m.id))); ids = ids.filter(i => hit.has(String(i))); }
    const page = ids.slice(off, off + lim); const ctx = { n2i: memNameToId(), bucket: await memBucketId() }; const pts = await memGetPoints(MEMCOL, page, false); const byId = new Map(pts.map(p => [String(p.id), p]));
    return { subject: key, name: memSubjectName(key), total: ids.length, offset: off, items: page.map(i => byId.get(String(i))).filter(Boolean).map(pt => memPublic(pt, ctx)) };
  },
  "GET /api/mem/get": async u => { const id = u.searchParams.get("id"); if (!isPointId(id)) throw httpErr(400, "id 无效"); const [pt] = await memGetPoints(MEMCOL, [id], false); if (!pt) throw httpErr(404, "记忆不存在"); return memPublic(pt, { n2i: memNameToId(), bucket: await memBucketId() }); },
  "GET /api/mem/files": async () => { const out = []; const walk = (d, rel) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const x of es) { if (x.name.startsWith(".")) continue; const p = path.join(d, x.name), r = rel ? rel + "/" + x.name : x.name; if (x.isDirectory()) walk(p, r); else if (x.isFile() && x.name.endsWith(".md")) { const st = fs.statSync(p); out.push({ file: r, size: st.size, mtime: st.mtimeMs }); } } }; walk(MEM_FILES, ""); return { root: "workspace/memory", files: out.sort((a, b) => b.mtime - a.mtime) }; },
  "GET /api/mem/file": async u => { const f = u.searchParams.get("file") || ""; if (!/^[\w./-]+\.md$/.test(f) || f.split("/").some(s => s === ".." || s.startsWith("."))) throw httpErr(400, "文件名无效"); const p = path.join(MEM_FILES, f); let real; try { real = fs.realpathSync(p); } catch { throw httpErr(404, "文件不存在"); } if (!real.startsWith(fs.realpathSync(MEM_FILES) + path.sep)) throw httpErr(403, "拒绝"); const st = fs.statSync(real); if (st.size > 512 * 1024) throw httpErr(413, "文件过大"); return { file: f, size: st.size, mtime: st.mtimeMs, content: fs.readFileSync(real, "utf8") }; },
  "GET /api/mem/flags": async () => ({ flags: memFlags.load() }),
  "POST /api/mem/flag": W("mem.flag", b => `${b.id} ${b.wrong === false ? "unmark" : "mark"}`, async b => {
    if (!isPointId(b.id)) throw httpErr(400, "id 无效"); const f = { ...memFlags.load() }; const k = String(b.id);
    if (b.wrong === false) delete f[k]; else { if (b.note != null && (typeof b.note !== "string" || strLen(b.note) > 500)) throw httpErr(400, "note 最长 500 字"); f[k] = { wrong: true, note: b.note || "", at: Date.now() }; }
    memFlags.save(f); return { ok: true, id: k, flag: f[k] || null };
  }, { confirm: true }),
  "POST /api/mem/delete": W("mem.delete", b => `${b.id}${b.dryRun ? " dry-run" : ""}`, async b => { if (!isPointId(b.id)) throw httpErr(400, "id 无效"); return memDelete(b.id, b.reason, b.dryRun === true); }, { confirm: true }),
  "POST /api/mem/restore": W("mem.restore", b => b.file, async b => memRestore(b.file), { confirm: true }),
  "GET /api/mem/backups": async () => { let fsx = []; try { fsx = fs.readdirSync(MEM_BK).filter(f => f.endsWith(".json")); } catch {} return { retention: { days: MEM_BK_DAYS, maxFiles: MEM_BK_MAX }, backups: fsx.map(f => { try { const r = JSON.parse(fs.readFileSync(path.join(MEM_BK, f), "utf8")); return { file: f, id: r.id, backedUpAt: r.backedUpAt, restoredAt: r.restoredAt || null, reason: r.reason, entities: (r.entities || []).length, preview: String(r.payload?.data || "").slice(0, 80), user_id: r.payload?.user_id ?? null, source_session_key: r.payload?.source_session_key ?? null }; } catch { return { file: f, error: "损坏" }; } }).sort((a, b) => (b.backedUpAt || 0) - (a.backedUpAt || 0)) }; },
});

// ---------- v2.9：原生 CLI（Claude Code / Codex / Gemini），无记忆无人设，完整权限 ----------
// 子进程通过 `sudo -n systemd-run` 启动为独立的瞬态单元（hs-cli-<runId>），跳出控制台自身的 systemd 沙箱，
// 因此权限与 ubuntu 终端一致（可写家目录、可 sudo），控制台本身的 ProtectSystem 加固保持不变。
// CLI_LAUNCH=direct 时直接 spawn（需要 staging/30-native-cli.conf 放开写权限）。
const CLI_HOME = process.env.HOSINO_CLI_HOME || os.homedir();
const CLI_ROOT = process.env.CLI_ROOT || path.join(CLI_HOME, "cli-sandbox");
const CLI_DATA = path.join(ROOT, "data", "cli");
const CLI_AUDIT = path.join(ROOT, "logs", "cli-audit.log");
const CLI_TIMEOUT = +process.env.CLI_TIMEOUT_MS || 10 * 60e3;
const CLI_MAX_RUNS = +process.env.CLI_MAX_RUNS || 1;
const CLI_MAX_PROMPT = +process.env.CLI_MAX_PROMPT || 32000;
const CLI_LAUNCH = process.env.CLI_LAUNCH || "systemd-run";
const CLI_PATH = `${CLI_HOME}/.npm-global/bin:${CLI_HOME}/.local/bin:/usr/local/bin:/usr/bin:/bin`;
const CLI_TOOLS = {
  claude: { name: "Claude Code", bin: `${CLI_HOME}/.local/bin/claude` },
  codex: { name: "Codex", bin: `${CLI_HOME}/.npm-global/bin/codex` },
  gemini: { name: "Gemini CLI", bin: `${CLI_HOME}/.npm-global/bin/gemini` },
  antigravity: { name: "Antigravity", bin: `${CLI_HOME}/.local/bin/agy`, timeout: +process.env.CLI_TIMEOUT_AGY_MS || 15 * 60e3, defaultModel: process.env.AGY_DEFAULT_MODEL || "gemini-3.8-flash-medium" },
};
const cliTimeout = tool => CLI_TOOLS[tool]?.timeout || CLI_TIMEOUT;
const isModelId = s => typeof s === "string" && /^[\w.:-]{1,80}$/.test(s);
const cliPausedFamilies = new Set((process.env.HOSINO_CLI_DISABLED_MODEL_FAMILIES || "").toLowerCase().split(/[\s,]+/).filter(Boolean));
function cliModelPaused(tool, model) {
  if (tool === "claude" && cliPausedFamilies.has("claude")) return true;
  const id = model || CLI_TOOLS[tool]?.defaultModel || "";
  const family = /^(?:(?:anthropic|claude-cli|xai|xiaomi(?:-token-plan)?)[/.:_-])?(claude|grok|mimo)(?=$|[-_.:\s]|\d)/i.exec(id)?.[1];
  return Boolean(family && cliPausedFamilies.has(family.toLowerCase()));
}
const cliPausedError = { code: "model_policy_denied", error: "这个原生 CLI 聊天模型已暂停，可以查看已有对话。" };
let agyModelsCache = null; // agy models：10 分钟缓存
async function agyModels() {
  if (agyModelsCache && agyModelsCache.at > Date.now() - 600e3) return agyModelsCache.v;
  const r = await run1(CLI_TOOLS.antigravity.bin, ["models"], 30000);
  const v = r.ok ? r.out.split("\n").map(l => l.split("\t")).filter(x => x.length >= 2 && isModelId(x[0].trim())).map(([id, name]) => ({ id: id.trim(), name: name.trim() })) : [];
  agyModelsCache = { at: Date.now(), v, ok: r.ok && v.length > 0, err: r.ok ? null : r.out.trim().slice(-300) }; return v;
}
const { spawn } = await import("node:child_process");
const cliRuns = new Map(); // sessionId -> { child, unit, runId, started, cancel }
const isCliId = s => /^[a-f0-9]{16}$/.test(s || "");
const cliMetaFile = id => path.join(CLI_DATA, id + ".json");
const cliMsgFile = id => path.join(CLI_DATA, id + ".jsonl");
function cliAudit(req, o) { try { fs.mkdirSync(path.dirname(CLI_AUDIT), { recursive: true, mode: 0o700 }); fs.appendFileSync(CLI_AUDIT, JSON.stringify({ t: new Date().toISOString(), ip: req ? ipOf(req) : "", ...o }) + "\n", { mode: 0o600 }); } catch {} }
const cliLoad = id => { try { return JSON.parse(fs.readFileSync(cliMetaFile(id), "utf8")); } catch { return null; } };
const cliDeleted = new Set(); // 已删除会话：运行中的进程收尾时不再写回
const cliSave = m => cliDeleted.has(m.id) ? null : atomicWrite(cliMetaFile(m.id), JSON.stringify(m));
const cliPush = (id, msg) => { if (cliDeleted.has(id)) return; fs.mkdirSync(CLI_DATA, { recursive: true, mode: 0o700 }); fs.appendFileSync(cliMsgFile(id), JSON.stringify(msg) + "\n", { mode: 0o600 }); };
const cliPub = m => ({ id: m.id, tool: m.tool, title: m.title, model: m.model || null, createdAt: m.createdAt, updatedAt: m.updatedAt, running: cliRuns.has(m.id) });
// 干净的环境：不继承控制台的 LOGIN_HASH / MiMo 密钥 / OPENCLAW_* 等
const cliEnv = () => ({ HOME: CLI_HOME, USER: "ubuntu", LOGNAME: "ubuntu", SHELL: "/bin/bash", PATH: CLI_PATH, LANG: "C.UTF-8", TERM: "dumb", NO_COLOR: "1", GEMINI_CLI_TRUST_WORKSPACE: "true" });
const run1 = (cmd, args, ms = 8000) => new Promise(r => execFile(cmd, args, { timeout: ms, env: cliEnv(), cwd: "/tmp" }, (e, so, se) => r({ ok: !e, out: String(so || "") + String(se || "") })));
let cliToolsCache = null;
async function cliTools(force) {
  if (!force && cliToolsCache && cliToolsCache.at > Date.now() - 60e3) return cliToolsCache.v;
  const tools = Object.entries(CLI_TOOLS).filter(([id]) => id !== "claude" || !cliPausedFamilies.has("claude"));
  const v = await Promise.all(tools.map(async ([id, t]) => {
    if (id === "gemini") return { id, name: t.name, version: fs.existsSync(t.bin) ? "0.63.0" : null, available: false, authed: false, reason: "Google 已于 2026-06-18 停止个人账号登录 Gemini CLI（IneligibleTierError），请改用 Antigravity", models: [] };
    const available = fs.existsSync(t.bin); if (!available) return { id, name: t.name, version: null, available: false, authed: false, reason: "未安装", models: [] };
    const ver = await run1(t.bin, ["--version"]); const version = (ver.out.match(/\d+\.\d+\.\d+[\w.-]*/) || [null])[0];
    let authed = false, reason = null;
    if (id === "claude") { authed = fs.existsSync(`${CLI_HOME}/.claude/.credentials.json`) || fs.existsSync(`${CLI_HOME}/.claude.json`); reason = authed ? null : "未登录（在服务器上运行 claude 登录）"; }
    if (id === "codex") { const s = await run1(t.bin, ["login", "status"]); authed = s.ok && !/not logged in/i.test(s.out); reason = authed ? null : "未登录（在服务器上运行 codex login）"; }
    if (id === "gemini") { authed = false; reason = "Google 拒绝登录：IneligibleTierError（免费版 Code Assist 个人 OAuth 已不再支持，需改用 API Key 或付费账号）"; if (process.env.GEMINI_API_KEY_FILE && fs.existsSync(process.env.GEMINI_API_KEY_FILE)) { authed = true; reason = null; } }
    let models = [];
    if (id === "antigravity") {
      models = (await agyModels()).filter(m => !cliModelPaused(id, m.id));
      authed = agyModelsCache.ok; reason = authed ? null : "未登录或拉不到模型列表" + (agyModelsCache.err ? "：" + agyModelsCache.err : "（在服务器上运行 agy 登录）");
      if (authed && !models.length && cliModelPaused(id)) return { id, name: t.name, version, available: false, authed, reason: cliPausedError.error, models };
    }
    const defaultModel = cliModelPaused(id) ? null : t.defaultModel;
    return { id, name: t.name, version, available, authed, reason, models, ...(defaultModel ? { defaultModel } : {}) };
  }));
  cliToolsCache = { at: Date.now(), v }; return v;
}
function cliArgs(m, prompt) {
  if (m.tool === "antigravity") return ["-p", prompt, "--output-format", "stream-json", "--dangerously-skip-permissions", "--disable-slash-commands", "--model", m.model || CLI_TOOLS.antigravity.defaultModel, ...(m.cliSessionId ? ["--conversation", m.cliSessionId] : [])];
  const mm = m.model ? [m.tool === "claude" ? "--model" : "-m", m.model] : [];
  const a = cliArgs0(m, prompt); if (m.tool === "codex" && mm.length) a.splice(a.length - 1, 0, ...mm); else a.push(...mm); return a;
}
function cliArgs0(m, prompt) {
  if (m.tool === "claude") return ["-p", prompt, "--output-format", "stream-json", "--verbose", "--dangerously-skip-permissions", ...(m.cliSessionId ? ["--resume", m.cliSessionId] : [])];
  if (m.tool === "codex") return m.cliSessionId ? ["exec", "resume", m.cliSessionId, "--json", "--dangerously-bypass-approvals-and-sandbox", "--skip-git-repo-check", prompt] : ["exec", "--json", "--dangerously-bypass-approvals-and-sandbox", "--skip-git-repo-check", prompt];
  if (m.tool === "gemini") return ["-p", prompt, "--yolo", "--skip-trust", "--output-format", "stream-json", ...(m.cliSessionId ? ["--resume", "latest"] : [])];
}
const txt = c => typeof c === "string" ? c : Array.isArray(c) ? c.map(x => x?.text ?? (typeof x === "string" ? x : "")).join("") : c == null ? "" : JSON.stringify(c);
// 每行 JSON → 统一事件 [{type:'delta'|'tool'|'session'|'error', ...}]
function cliParse(tool, o, st) {
  const ev = [];
  if (tool === "claude") {
    if (o.type === "system" && o.subtype === "init" && o.session_id) ev.push({ type: "session", id: o.session_id });
    if (o.type === "assistant") for (const b of o.message?.content || []) { if (b.type === "text" && b.text) ev.push({ type: "delta", text: b.text }); if (b.type === "tool_use") st.pend.set(b.id, { name: b.name, input: b.input }); }
    if (o.type === "user") for (const b of o.message?.content || []) if (b.type === "tool_result") { const p = st.pend.get(b.tool_use_id) || { name: "tool", input: null }; st.pend.delete(b.tool_use_id); ev.push({ type: "tool", name: p.name, input: p.input, output: txt(b.content).slice(0, 20000) }); }
    if (o.type === "result" && o.is_error) ev.push({ type: "error", message: String(o.result || o.subtype || "失败").slice(0, 2000) });
  } else if (tool === "codex") {
    if (o.type === "thread.started" && o.thread_id) ev.push({ type: "session", id: o.thread_id });
    const it = o.item; if (o.type === "item.completed" && it) {
      if (it.type === "agent_message") ev.push({ type: "delta", text: it.text || "" });
      else if (it.type === "command_execution") ev.push({ type: "tool", name: "shell", input: it.command, output: String(it.aggregated_output ?? "").slice(0, 20000) });
      else if (it.type === "file_change") ev.push({ type: "tool", name: "file_change", input: it.changes, output: it.status || "" });
      else if (it.type === "mcp_tool_call" || it.type === "web_search") ev.push({ type: "tool", name: it.tool || it.type, input: it.arguments || it.query, output: txt(it.result).slice(0, 20000) });
      else if (it.type === "error" && !/^(Reconnecting|Falling back)/.test(it.message || "")) ev.push({ type: "error", message: it.message });
    }
    if ((o.type === "turn.failed" || o.type === "error") && !/^(Reconnecting|Falling back)/.test(o.error?.message || o.message || "")) ev.push({ type: "error", message: String(o.error?.message || o.message || "失败").slice(0, 2000) });
  } else if (tool === "antigravity") {
    if (o.event === "init" && o.conversation_id) ev.push({ type: "session", id: o.conversation_id });
    const su = o.step_update;
    if (o.event === "step_update" && su) {
      if (su.step_type === "agent_response" && su.text_delta) ev.push({ type: "delta", text: su.text_delta });
      if (su.step_type === "tool" && su.state === "DONE") { const ti = su.tool_info || {}; ev.push({ type: "tool", name: su.tool_name || ti.name || "tool", input: ti.parameters ?? null, output: txt(ti.output ?? ti.error ?? "").slice(0, 20000) }); }
      if (su.state === "ERROR" || su.state === "FAILED") ev.push({ type: "error", message: String(su.error?.message || su.error || `${su.step_type || "step"} 失败`).slice(0, 2000) });
    }
    if (o.event === "result" && o.result && o.result.status !== "SUCCESS") ev.push({ type: "error", message: String(o.result.error?.message || o.result.error || o.result.response || o.result.status).slice(0, 2000) });
  } else if (tool === "gemini") {
    if (o.type === "init" && o.session_id) ev.push({ type: "session", id: o.session_id });
    if (o.type === "message" && o.role === "assistant" && o.content) ev.push({ type: "delta", text: o.content });
    if (o.type === "tool_use") st.pend.set(o.tool_id, { name: o.tool_name, input: o.parameters });
    if (o.type === "tool_result") { const p = st.pend.get(o.tool_id) || { name: "tool", input: null }; st.pend.delete(o.tool_id); ev.push({ type: "tool", name: p.name, input: p.input, output: txt(o.output ?? o.error?.message).slice(0, 20000) }); }
    if (o.type === "error" || (o.type === "result" && o.status === "error")) ev.push({ type: "error", message: String(o.message || o.error?.message || "失败").slice(0, 2000) });
  }
  return ev;
}
async function cliRun(req, res, id) {
  const m = cliLoad(id); if (!m) return send(res, 404, { error: "会话不存在" });
  const b = await body(req); const hasAtt = Array.isArray(b.attachments) && b.attachments.length > 0;
  if (Array.isArray(b.attachments) && b.attachments.length > UP_MAX_PER_MSG) return send(res, 400, { error: `每条最多 ${UP_MAX_PER_MSG} 个附件`, code: "too_many_attachments" });
  let prompt = typeof b.prompt === "string" ? b.prompt : ""; if (!prompt.trim() && hasAtt) prompt = "请看看我上传的附件。";
  if (!prompt.trim()) return send(res, 400, { error: "缺少参数：prompt" });
  if (strLen(prompt) > CLI_MAX_PROMPT) return send(res, 413, { error: `prompt 最长 ${CLI_MAX_PROMPT} 字` });
  if (cliModelPaused(m.tool, m.model)) return send(res, 403, cliPausedError);
  let ups; try { ups = upResolve(b.attachments, "cli", id); } catch (e) { return send(res, e.http || 400, { error: e.message }); }
  const t = (await cliTools()).find(x => x.id === m.tool); if (!t?.available) return send(res, 409, { error: t?.reason || `${m.tool} 未安装`, code: "not_installed" }); if (!t.authed) return send(res, 409, { error: t.reason || `${m.tool} 未登录`, code: "not_authed" });
  // No await is allowed between these checks and registering the spawned run.
  if (cliDeleted.has(id)) return send(res, 404, { error: "会话不存在" });
  if (cliRuns.has(id)) return send(res, 409, { error: "这个会话正在运行" });
  if (cliRuns.size >= CLI_MAX_RUNS) return send(res, 429, { error: `同时只能运行 ${CLI_MAX_RUNS} 个` });
  const dir = path.join(CLI_ROOT, id); const runId = crypto.randomBytes(6).toString("hex"); const unit = `hs-cli-${runId}`;
  upMarkAttached(ups); const files = ups.map(x => ({ up: x, src: upFile(x), rel: `uploads/${x.id.slice(0, 6)}-${x.name}` }));
  const imgs = files.filter(f => f.up.kind === "image");
  const fullPrompt = files.length ? `${prompt}\n\n[用户上传的附件，已放在当前工作目录下]\n${files.map(f => `- ${f.rel}（${f.up.mime}，${f.up.size} 字节）`).join("\n")}` : prompt;
  const claudeImgs = m.tool === "claude" ? imgs.filter(f => f.up.size <= 5 * 1024 * 1024) : [];
  let args = cliArgs(m, fullPrompt), stdinData = null; const bin = CLI_TOOLS[m.tool].bin; const started = Date.now();
  if (claudeImgs.length) { // Claude：stream-json 输入，图片以 base64 内容块直接给模型
    const i = args.indexOf("-p"); args.splice(i, 2, "-p", "--input-format", "stream-json");
    stdinData = JSON.stringify({ type: "user", message: { role: "user", content: [...claudeImgs.map(f => ({ type: "image", source: { type: "base64", media_type: f.up.mime, data: fs.readFileSync(f.src).toString("base64") } })), { type: "text", text: fullPrompt }] } }) + "\n";
  }
  if (m.tool === "codex" && imgs.length) args.splice(args.length - 1, 0, ...imgs.map(f => `--image=${f.rel}`));
  let child, timer, ping, open = false, finished = false, exited = false, stopping = false;
  const run = { child: null, unit, runId, started, reason: null };
  const stopChild = () => {
    if (stopping || exited || !child) return; stopping = true;
    if (CLI_LAUNCH !== "direct") try { execFile("sudo", ["-n", "/usr/bin/systemctl", "kill", "--signal=SIGKILL", unit], () => {}); } catch {}
    // An ENOENT spawn error has no PID: never signal an unrelated process group.
    if (Number.isInteger(child.pid) && child.pid > 0) {
      try { process.kill(-child.pid, "SIGTERM"); } catch {}
      setTimeout(() => { if (!exited) try { process.kill(-child.pid, "SIGKILL"); } catch {} }, 3000).unref();
    }
  };
  const kill = why => { if (finished || run.reason) return; run.reason = why; stopChild(); };
  run.cancel = () => kill("cancelled");
  const sse = (event, data) => { if (open) try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { open = false; } };
  const reportError = message => {
    try { cliPush(id, { role: "error", text: message, ts: Date.now() }); } catch {}
    sse("error", { message });
  };
  const st = { pend: new Map() }; let answer = "", buf = "", errTail = "";
  const flushAns = () => { if (answer) { cliPush(id, { role: "assistant", text: answer, ts: Date.now() }); answer = ""; } };
  const onLine = line => {
    if (!line.trim()) return; let o; try { o = JSON.parse(line); } catch { errTail = (errTail + line + "\n").slice(-4000); return; }
    for (const e of cliParse(m.tool, o, st)) {
      if (e.type === "session") { if (!m.cliSessionId) { m.cliSessionId = e.id; cliSave(m); } }
      else if (e.type === "delta") { answer += e.text; sse("delta", { text: e.text }); }
      else if (e.type === "tool") { e.name = String(e.name || "tool"); e.input = e.input == null ? "" : typeof e.input === "string" ? e.input : JSON.stringify(e.input); e.output = e.output == null ? "" : String(e.output); flushAns(); cliPush(id, { role: "tool", text: `${e.name}: ${e.input}\n${e.output}`.slice(0, 20000), name: e.name, input: e.input, output: e.output, ts: Date.now() }); sse("tool", { name: e.name, input: e.input, output: e.output }); }
      else if (e.type === "error") { flushAns(); cliPush(id, { role: "error", text: e.message, ts: Date.now() }); sse("error", { message: e.message }); }
    }
  };
  const finish = (code, sig, error) => {
    if (finished) return; finished = true;
    clearTimeout(timer); clearInterval(ping);
    if (cliRuns.get(id) === run) cliRuns.delete(id);
    const durationMs = Date.now() - started, exitCode = code ?? null;
    try {
      if (error) throw error;
      if (buf) onLine(buf); flushAns();
      if (!run.reason && exitCode !== 0) reportError(`退出码 ${exitCode}${sig ? " " + sig : ""}${errTail.trim() ? "：" + errTail.trim().slice(-1500) : ""}`);
      m.updatedAt = Date.now(); cliSave(m);
    } catch (e) { stopChild(); reportError(e.message); }
    finally {
      try { cliAudit(req, { ev: "end", session: id, tool: m.tool, runId, exitCode, signal: sig, reason: run.reason, durationMs }); } catch {}
      sse("done", { exitCode, durationMs, ...(run.reason ? { reason: run.reason } : {}) });
      if (open) { open = false; try { res.end(); } catch {} }
    }
  };
  const stdio = [stdinData ? "pipe" : "ignore", "pipe", "pipe"];
  if (CLI_LAUNCH === "direct") { fs.mkdirSync(path.join(dir, "uploads"), { recursive: true, mode: 0o700 }); for (const f of files) fs.copyFileSync(f.src, path.join(dir, f.rel)); child = spawn(bin, args, { cwd: dir, env: cliEnv(), detached: true, stdio }); }
  else child = spawn("sudo", ["-n", "/usr/bin/systemd-run", "--quiet", "--collect", "--wait", "--pipe", "--uid=ubuntu", "--gid=ubuntu", `--unit=${unit}`, `-p`, `RuntimeMaxSec=${Math.ceil(cliTimeout(m.tool) / 1000) + 30}`, ...Object.entries(cliEnv()).map(([k, v]) => `--setenv=${k}=${v}`), "/bin/bash", "-c", 'd=$0; n=$1; shift; mkdir -p -m 700 "$d/uploads" && cd "$d" || exit 97; while [ "$n" -gt 0 ]; do cp -f -- "$1" "$2" || exit 98; shift 2; n=$((n-1)); done; exec "$@"', dir, String(files.length), ...files.flatMap(f => [f.src, f.rel]), bin, ...args], { env: { PATH: CLI_PATH }, detached: true, stdio });
  run.child = child; cliRuns.set(id, run);
  // Install terminal handlers before any persistence or stdin operation can fail.
  child.on("error", e => finish(null, null, new Error("启动失败：" + e.message)));
  child.on("close", (code, sig) => { exited = true; finish(code, sig); });
  child.stdout.on("data", d => {
    if (finished) return;
    try { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { onLine(buf.slice(0, i)); buf = buf.slice(i + 1); } }
    catch (e) { finish(null, null, e); }
  });
  child.stderr.on("data", d => { if (!finished) errTail = (errTail + d).slice(-4000); });
  res.on("close", () => { open = false; }); // 断开不杀进程：结果照样写进会话记录
  try {
    timer = setTimeout(() => kill("timeout"), cliTimeout(m.tool));
    m.updatedAt = Date.now(); if (m.title === "新会话") m.title = prompt.replace(/\s+/g, " ").slice(0, 40); cliSave(m);
    cliPush(id, { role: "user", text: prompt, ts: started, ...(files.length ? { attachments: files.map(f => ({ ...upPub(f.up), path: f.rel })) } : {}) });
    cliAudit(req, { ev: "start", session: id, tool: m.tool, model: m.model || null, runId, prompt: prompt.slice(0, 4000), promptLen: strLen(prompt), ...(files.length ? { attachments: files.map(f => `${f.up.id} ${f.up.name} ${f.up.size}B ${f.up.mime}`) } : {}) });
    res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no", connection: "keep-alive" }); open = true;
    ping = setInterval(() => { if (open) try { res.write(": ping\n\n"); } catch { open = false; } }, 15e3);
    sse("start", { sessionId: id, runId, tool: m.tool, ts: started });
    if (stdinData) { child.stdin.on("error", () => {}); child.stdin.end(stdinData); }
  } catch (e) {
    const streaming = open; finish(null, null, e);
    if (!streaming) throw e;
  }
}
async function cliRoute(req, res, u) {
  const p = u.pathname, M = req.method; let mt;
  if (p === "/api/cli/tools" && M === "GET") return send(res, 200, await cliTools(u.searchParams.get("refresh") === "1"));
  if (p === "/api/cli/sessions" && M === "GET") { let fsx = []; try { fsx = fs.readdirSync(CLI_DATA).filter(f => /^[a-f0-9]{16}\.json$/.test(f)); } catch {} return send(res, 200, fsx.map(f => cliLoad(f.slice(0, 16))).filter(Boolean).map(cliPub).sort((a, b) => b.updatedAt - a.updatedAt)); }
  if (p === "/api/cli/sessions" && M === "POST") { const b = await body(req); if (!CLI_TOOLS[b.tool]) return send(res, 400, { error: "tool 只能是 claude / codex / gemini / antigravity" });
    if (b.model != null && b.model !== "" && !isModelId(b.model)) return send(res, 400, { error: "model 无效" });
    if (cliModelPaused(b.tool, b.model)) return send(res, 403, cliPausedError);
    { const t = (await cliTools()).find(x => x.id === b.tool); if (!t?.available) return send(res, 409, { error: t?.reason || "未安装", code: "not_installed" }); }
    let model = null; if (b.model != null && b.model !== "") { if (b.tool === "antigravity") { const ms = await agyModels(); if (ms.length && !ms.some(x => x.id === b.model)) return send(res, 400, { error: "Antigravity 没有这个模型：" + b.model }); } model = b.model; }
    if (b.tool === "antigravity" && !model) model = CLI_TOOLS.antigravity.defaultModel;
    const now = Date.now(); const m = { id: crypto.randomBytes(8).toString("hex"), tool: b.tool, title: typeof b.title === "string" && b.title.trim() ? b.title.trim().slice(0, 60) : "新会话", createdAt: now, updatedAt: now, cliSessionId: null, model }; cliSave(m); cliAudit(req, { ev: "create", session: m.id, tool: m.tool, model }); return send(res, 200, cliPub(m)); }
  if ((mt = /^\/api\/cli\/sessions\/([a-f0-9]{16})(\/run|\/cancel)?$/.exec(p))) {
    const id = mt[1], act = mt[2];
    if (!act && M === "GET") { const m = cliLoad(id); if (!m) return send(res, 404, { error: "会话不存在" }); let msgs = []; try { msgs = fs.readFileSync(cliMsgFile(id), "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)); } catch {} return send(res, 200, { session: cliPub(m), messages: msgs }); }
    if (!act && M === "DELETE") { req.resume(); const m = cliLoad(id); if (!m) return send(res, 404, { error: "会话不存在" }); cliDeleted.add(id); cliRuns.get(id)?.cancel(); for (const f of [cliMetaFile(id), cliMsgFile(id)]) fs.rmSync(f, { force: true }); try { for (const d of fs.readdirSync(UP_DIR)) { const um = upMeta(d); if (um?.scope === "cli" && um.session === id) fs.rmSync(path.join(UP_DIR, d), { recursive: true, force: true }); } } catch {} cliAudit(req, { ev: "delete", session: id, tool: m.tool }); return send(res, 200, { ok: true }); }
    if (act === "/run" && M === "POST") return cliRun(req, res, id);
    if (act === "/cancel" && M === "POST") { const r = cliRuns.get(id); if (!r) return send(res, 409, { error: "没有在运行" }); r.cancel(); cliAudit(req, { ev: "cancel", session: id, runId: r.runId }); return send(res, 200, { ok: true }); }
  }
  return send(res, 404, { error: "接口不存在" });
}

// ---------- v2.10：上传文件 / 图片（聊天页 + 原生 CLI 页） ----------
// 原始请求体流式写盘（不走 JSON/base64）；文件存在 data/uploads/<id>/，meta.json 记录类型与归属。
const UP_DIR = path.join(ROOT, "data", "uploads");
const UP_MAX = +process.env.UPLOAD_MAX_BYTES || 20 * 1024 * 1024;
const UP_TTL = (+process.env.UPLOAD_TTL_DAYS || 30) * 864e5;
const UP_MAX_PER_MSG = 10;
const CHAT_IMG_MAX = 6 * 1024 * 1024; // 网关 agent-hydration 上限
const isUpId = s => /^[a-f0-9]{24}$/.test(s || "");
const activeUploads = new Set(); // Protect in-flight files before meta.json is committed.
const safeName = n => { let s = String(n || "").split(/[\\/]/).pop().normalize("NFC").replace(/[\u0000-\u001f\u007f"'`$<>|:*?\\]/g, "").replace(/\s+/g, " ").trim().replace(/^\.+/, ""); if (!s) s = "file"; if ([...s].length > 100) { const e = path.extname(s).slice(0, 12); s = [...s].slice(0, 100 - e.length).join("") + e; } return s; };
const UP_EXT_MIME = { ".txt": "text/plain", ".md": "text/markdown", ".csv": "text/csv", ".json": "application/json", ".log": "text/plain", ".py": "text/x-python", ".js": "text/javascript", ".ts": "text/plain", ".html": "text/html", ".xml": "application/xml", ".yaml": "text/yaml", ".yml": "text/yaml", ".sh": "text/x-shellscript" };
function upSniff(buf, name) {
  const img = sniff(buf); if (img) return { mime: img === "jpg" ? "image/jpeg" : "image/" + img, kind: "image" };
  const h = buf.toString("latin1", 0, 8);
  if (h.startsWith("%PDF-")) return { mime: "application/pdf", kind: "file" };
  if (h.startsWith("PK\u0003\u0004")) { const e = path.extname(name).toLowerCase(); return { mime: { ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation" }[e] || "application/zip", kind: "file" }; }
  if (h.startsWith("\u001f\u008b")) return { mime: "application/gzip", kind: "file" };
  if (/^(ID3|OggS|fLaC)/.test(h) || h.startsWith("RIFF") && buf.toString("latin1", 8, 12) === "WAVE") return { mime: h.startsWith("ID3") ? "audio/mpeg" : h.startsWith("OggS") ? "audio/ogg" : h.startsWith("fLaC") ? "audio/flac" : "audio/wav", kind: "file" };
  if (buf.toString("latin1", 4, 8) === "ftyp") return { mime: "video/mp4", kind: "file" };
  const head = buf.subarray(0, 64 * 1024); let text = !head.includes(0); if (text) try { new TextDecoder("utf-8", { fatal: true }).decode(head.subarray(0, head.length - 4 > 0 ? head.length - 4 : head.length)); } catch { text = false; }
  if (text) return { mime: UP_EXT_MIME[path.extname(name).toLowerCase()] || "text/plain", kind: "file" };
  return { mime: "application/octet-stream", kind: "file" };
}
const upMeta = id => { if (!isUpId(id)) return null; try { return JSON.parse(fs.readFileSync(path.join(UP_DIR, id, "meta.json"), "utf8")); } catch { return null; } };
const upFile = m => path.join(UP_DIR, m.id, "f");
const upPub = m => ({ id: m.id, name: m.name, mime: m.mime, kind: m.kind, size: m.size, url: `/api/uploads/${m.id}`, createdAt: m.createdAt, attachedAt: m.attachedAt || null, expiresAt: (m.attachedAt || m.createdAt) + (m.attachedAt ? UP_TTL : UP_TTL_UNATTACHED) });
async function upReceive(req, u) {
  const scope = u.searchParams.get("scope"), session = u.searchParams.get("session") || null;
  if (scope !== "chat" && scope !== "cli") throw httpErr(400, "scope 只能是 chat / cli");
  if (scope === "cli" && (!isCliId(session) || !cliLoad(session))) throw httpErr(404, "CLI 会话不存在");
  if (scope === "chat" && (!session || session.length > 300)) throw httpErr(400, "缺少参数：session（会话 key）");
  const name = safeName(u.searchParams.get("name") || req.headers["x-filename"] && decodeURIComponent(String(req.headers["x-filename"])));
  const len = +req.headers["content-length"]; if (len > UP_MAX) { req.resume(); throw httpErr(413, `文件不能超过 ${Math.round(UP_MAX / 1048576)}MB`); }
  const id = crypto.randomBytes(12).toString("hex"), dir = path.join(UP_DIR, id); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const f = path.join(dir, "f"), out = fs.createWriteStream(f, { mode: 0o600 }); const hash = crypto.createHash("sha256"); let n = 0, head = [];
  activeUploads.add(id);
  try {
    await new Promise((r, j) => {
      out.on("error", j);
      req.on("data", c => { n += c.length; if (n > UP_MAX) { j(httpErr(413, `文件不能超过 ${Math.round(UP_MAX / 1048576)}MB`)); req.destroy(); return; } hash.update(c); if (head.reduce((a, b) => a + b.length, 0) < 65536) head.push(c); if (!out.write(c)) { req.pause(); out.once("drain", () => req.resume()); } });
      req.on("end", () => out.end(r)); req.on("error", j); req.on("aborted", () => j(httpErr(400, "上传中断")));
    });
    if (!n) throw httpErr(400, "空文件");
    const { mime, kind } = upSniff(Buffer.concat(head), name);
    const m = { id, scope, session, name, mime, kind, size: n, sha256: hash.digest("hex"), createdAt: Date.now() };
    atomicWrite(path.join(dir, "meta.json"), JSON.stringify(m)); return upPub(m);
  } catch (e) { out.destroy(); fs.rmSync(dir, { recursive: true, force: true }); throw e; }
  finally { activeUploads.delete(id); }
}
const UP_TTL_UNATTACHED = (+process.env.UPLOAD_TTL_UNATTACHED_HOURS || 24) * 3600e3;
function upMarkAttached(ups) { const t = Date.now(); for (const m of ups) if (!m.attachedAt) { m.attachedAt = t; try { atomicWrite(path.join(UP_DIR, m.id, "meta.json"), JSON.stringify(m)); } catch {} } }
const upExpired = (m, now) => m.attachedAt ? m.attachedAt + UP_TTL < now : m.createdAt + UP_TTL_UNATTACHED < now;
const upSweep = () => { try { const now = Date.now(); for (const d of fs.readdirSync(UP_DIR)) { if (activeUploads.has(d)) continue; const m = upMeta(d); if (!m || upExpired(m, now)) fs.rmSync(path.join(UP_DIR, d), { recursive: true, force: true }); } } catch {} };
setTimeout(upSweep, 60e3).unref();
setInterval(upSweep, 3600e3).unref();
// 取一组上传，校验归属
function upResolve(ids, scope, session) {
  if (ids == null) return []; if (!Array.isArray(ids)) throw httpErr(400, "attachments 需为上传 id 数组"); if (ids.length > UP_MAX_PER_MSG) throw Object.assign(httpErr(400, `每条最多 ${UP_MAX_PER_MSG} 个附件`), { code: "too_many_attachments" });
  return ids.map(id => { const m = upMeta(id); if (!m || !fs.existsSync(upFile(m)) || upExpired(m, Date.now())) throw httpErr(404, "上传不存在或已过期：" + id); if (m.scope !== scope || (scope === "cli" ? m.session !== session : false)) throw httpErr(403, "这个上传不属于当前会话"); return m; });
}
// 控制台发出的附件索引：网关 chat.history 的用户消息里不带附件信息，这里按 会话+时间+文本 合并回去
const CHAT_ATT_IDX = path.join(ROOT, "data", "chat-attachments.jsonl");
const chatAttIdx = {
  add(rec) { try { fs.mkdirSync(path.dirname(CHAT_ATT_IDX), { recursive: true, mode: 0o700 }); fs.appendFileSync(CHAT_ATT_IDX, JSON.stringify(rec) + "\n", { mode: 0o600 }); } catch {} },
  load(key) { try { return fs.readFileSync(CHAT_ATT_IDX, "utf8").split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(x => x && x.key === key); } catch { return []; } },
  // 1) 稳定 id：用户消息上的 idempotencyKey / runId（网关已提交的消息带 __openclaw.idempotencyKey/runId）
  // 2) 兜底（仅限没有 idempotencyKey 的消息）：一对一匹配——文本完全相同、时间差 ≤ 5 秒、取时间最接近的记录，每条记录最多用一次
  merge(key, page, fullWindow) {
    const recs = this.load(key); if (!recs.length) return page;
    // Match records once across the window. Only read upload metadata for this page.
    const { start, messages: msgs } = fullWindow(); const usedRec = new Set(), usedMsg = new Set(); const hit = new Map();
    const byIdem = new Map(), byRun = new Map(); recs.forEach((x, i) => { if (x.idem) byIdem.set(x.idem, i); if (x.runId) byRun.set(x.runId, i); });
    msgs.forEach((m, j) => { if (m.role !== "user") return; const ik = String(m.idempotencyKey || "").replace(/:user$/, ""); const i = byIdem.get(ik) ?? byRun.get(m.runId) ?? byRun.get(ik); if (i != null && !usedRec.has(i)) { usedRec.add(i); usedMsg.add(j); hit.set(j, recs[i]); } });
    const norm = m => (typeof m.content === "string" ? m.content : Array.isArray(m.content) ? m.content.filter(c => c?.type === "text").map(c => c.text || "").join("") : "").trim();
    msgs.forEach((m, j) => { if (m.role !== "user" || usedMsg.has(j) || m.idempotencyKey) return; const t = norm(m); let best = -1, bd = 5e3 + 1; recs.forEach((x, i) => { const d = Math.abs((m.ts || 0) - x.ts); if (!usedRec.has(i) && d < bd && String(x.text || "").trim() === t) { best = i; bd = d; } }); if (best >= 0) { usedRec.add(best); usedMsg.add(j); hit.set(j, recs[best]); } });
    // 3) 网关把“忙时排队”的多条消息合并成一条 followup-collect 用户消息：把文本出现在其中、且在它之前 120 秒内发出的未匹配记录全部挂上
    msgs.forEach((m, j) => { if (m.role !== "user" || usedMsg.has(j) || !/^followup-collect:/.test(String(m.idempotencyKey || ""))) return; const t = norm(m); const xs = recs.filter((x, i) => !usedRec.has(i) && x.ts <= (m.ts || 0) + 5e3 && x.ts >= (m.ts || 0) - 120e3 && x.text.trim() && t.includes(x.text.trim()) && (usedRec.add(i), true)); if (xs.length) { usedMsg.add(j); hit.set(j, { ids: xs.flatMap(x => x.ids) }); } });
    return page.map((m, j) => { const rec = hit.get(j + start); if (!rec) return m; return { ...m, attachments: rec.ids.map(id => { const um = upMeta(id); return um ? upPub(um) : { id, expired: true }; }) }; });
  },
};
// 聊天：按网关原生方式随 chat.send 发送（图片内联，其他文件由网关存入媒体库并在消息里附 [media attached: …]）
function chatAttachments(ups) {
  const maxPayload = +gwHello?.policy?.maxPayload || 25 * 1024 * 1024, maxBytes = +gwHello?.policy?.attachments?.maxBytes || 20 * 1024 * 1024, maxImg = +gwHello?.policy?.attachments?.maxImageBytes || CHAT_IMG_MAX;
  let total = 0; const out = ups.map(m => {
    if (m.kind === "image" && m.size > maxImg) throw httpErr(413, `图片 ${m.name} 超过网关上限 ${Math.round(maxImg / 1048576)}MB`);
    if (m.size > maxBytes) throw httpErr(413, `文件 ${m.name} 超过网关上限 ${Math.round(maxBytes / 1048576)}MB`);
    const content = fs.readFileSync(upFile(m)).toString("base64"); total += content.length + 512;
    return { type: m.kind === "image" ? "image" : "file", mimeType: m.mime, fileName: m.name, origin: "file", sizeBytes: m.size, content };
  });
  if (total > maxPayload - 256 * 1024) throw httpErr(413, `附件合计太大（base64 后约 ${Math.round(total / 1048576)}MB，网关单帧上限 ${Math.round(maxPayload / 1048576)}MB）`);
  return out;
}
async function upRoute(req, res, u) {
  if (u.pathname === "/api/uploads" && req.method === "POST") { try { const r = await upReceive(req, u); opLog(req, "uploads.put", `${r.id} ${u.searchParams.get("scope")}:${u.searchParams.get("session")} ${r.name} ${r.size}B ${r.mime}`, true); return send(res, 200, r); } catch (e) { opLog(req, "uploads.put", `${u.searchParams.get("scope")}:${u.searchParams.get("session")} ${u.searchParams.get("name")}`, false, e.message); return send(res, e.http || 500, { error: e.message, code: e.http === 413 ? "too_large" : undefined }); } }
  if (u.pathname === "/api/uploads/limits" && req.method === "GET") { try { await connect(); } catch {} const p = gwHello?.policy || {}; return send(res, 200, { maxBytes: UP_MAX, maxPerMessage: UP_MAX_PER_MSG, ttlDays: UP_TTL / 864e5, chat: { maxBytes: Math.min(UP_MAX, +p.attachments?.maxBytes || 20971520), maxImageBytes: +p.attachments?.maxImageBytes || CHAT_IMG_MAX, maxPayload: +p.maxPayload || 26214400, fromGateway: !!p.attachments }, cli: { maxBytes: UP_MAX, claudeInlineImageMax: 5242880 } }); }
  const mt = /^\/api\/uploads\/([a-f0-9]{24})$/.exec(u.pathname); const m = mt && upMeta(mt[1]); if (!m) return send(res, 404, { error: "上传不存在或已过期" });
  if (req.method === "GET") { if (upExpired(m, Date.now())) return send(res, 404, { error: "上传不存在或已过期" }); const f = upFile(m); const inl = u.searchParams.get("download") !== "1"; return streamFile(res, f, mediaHeaders(inl ? m.mime : "application/octet-stream", m.name)); }
  if (req.method === "DELETE") { req.resume(); fs.rmSync(path.join(UP_DIR, m.id), { recursive: true, force: true }); opLog(req, "uploads.delete", m.id, true); return send(res, 200, { ok: true }); }
  return send(res, 404, { error: "接口不存在" });
}

// ---------- v2.12：小脾气参数（记仇小本本 / 群梗回旋镖 / 吃醋；写 workspace/fun：params.json / grudges.json / gags.json / .trash/；需要单元 drop-in 40-fun-rw.conf） ----------
// 注意：消费这些参数的技能、脚本和 gate 补丁还没做；在它们上线前，这里只负责存设置，不改变星野的行为。
const FUN_DIR = process.env.HS_FUN_DIR || path.join(WORKSPACE, "fun");
const FUN_TRASH = path.join(FUN_DIR, ".trash");
const FUN_GK = /^group:[0-9a-f]{32}$/;
const FUN_PID = /^[0-9A-F]{32}$/;
const FUN_FEATS = ["grudge", "gag", "jealousy", "lexicon"];
const FUN_DEFAULTS = {
  enabled: false, killPhrase: "星野正经点", killOwnerOnly: true, optOutAllPhrase: "别整我", optOut: {},
  grudge: { enabled: false, defaultEnabled: false, perGroup: {}, recallProbability: 0.10, recallCooldownDays: 7, maxEntriesPerPerson: 20, maxQuoteChars: 40, optOutPhrase: "别记我仇", clearPhrase: "撕本本" },
  gag: { enabled: false, defaultEnabled: false, perGroup: {}, minScore: 4, minDistinctPeople: 2, windowMin: 3, requireApproval: true, cooldownDays: 3, maxUses: 5, perGroupDailyCap: 2, optOutPhrase: "别拿我的话玩梗", deletePhrase: "这梗删了" },
  jealousy: { enabled: false, tierA: true, tierB: false, tierBProbability: 0.3, defaultEnabled: false, perGroup: {}, otherBots: [], perPersonDailyCap: 1, personCooldownMin: 30, groupCooldownMin: 120, optOutPhrase: "星野别吃醋" },
  lexicon: { enabled: false, defaultEnabled: false, perGroup: {}, maxSlang: 3, maxNames: 3, includeDerogatory: false },
};
// 类型：b=布尔 p=0–1 i:min:max=整数 s:max=非空短文本
const FUN_SPEC = {
  grudge: { enabled: "b", defaultEnabled: "b", recallProbability: "p", recallCooldownDays: "i:1:365", maxEntriesPerPerson: "i:1:200", maxQuoteChars: "i:10:200", optOutPhrase: "s:20", clearPhrase: "s:20" },
  gag: { enabled: "b", defaultEnabled: "b", minScore: "i:1:50", minDistinctPeople: "i:1:20", windowMin: "i:1:60", requireApproval: "b", cooldownDays: "i:0:365", maxUses: "i:1:100", perGroupDailyCap: "i:0:50", optOutPhrase: "s:20", deletePhrase: "s:20" },
  jealousy: { enabled: "b", tierA: "b", tierB: "b", tierBProbability: "p", defaultEnabled: "b", perPersonDailyCap: "i:0:20", personCooldownMin: "i:0:1440", groupCooldownMin: "i:0:1440", optOutPhrase: "s:20" },
  lexicon: { enabled: "b", defaultEnabled: "b", maxSlang: "i:0:10", maxNames: "i:0:10", includeDerogatory: "b" },
};
// 按群覆盖允许改的字段（enabled 必填）
const FUN_GROUP_KEYS = { grudge: ["recallProbability", "recallCooldownDays"], gag: ["minScore", "minDistinctPeople", "requireApproval", "perGroupDailyCap"], jealousy: ["tierA", "tierB", "tierBProbability", "groupCooldownMin"], lexicon: ["maxSlang", "maxNames"] };
function funVal(where, t, x) {
  const [k, a, b] = t.split(":");
  if (k === "b") { if (typeof x !== "boolean") throw httpErr(400, `${where} 必须是布尔值`); return x; }
  if (k === "p") { if (typeof x !== "number" || !(x >= 0 && x <= 1)) throw httpErr(400, `${where} 应在 0–1`); return x; }
  if (k === "i") { if (!Number.isInteger(x) || x < +a || x > +b) throw httpErr(400, `${where} 应为 ${a}–${b} 的整数`); return x; }
  if (k === "s") { if (typeof x !== "string" || !x.trim() || x.length > +a || /[\r\n]/.test(x)) throw httpErr(400, `${where} 应为 1–${a} 字的单行文本`); return x.trim(); }
  throw httpErr(500, "spec 错误");
}
function funReadJ(name, init) { try { return JSON.parse(fs.readFileSync(path.join(FUN_DIR, name), "utf8")); } catch (e) { if (e.code === "ENOENT") return init(); throw httpErr(500, name + " 读取失败：" + e.message); } }
function funTrashCopy(name, tag) { const f = path.join(FUN_DIR, name); if (!fs.existsSync(f)) return null; fs.mkdirSync(FUN_TRASH, { recursive: true, mode: 0o755 }); const ts = new Date().toISOString().replace(/[:.]/g, "-"); for (let n = 0; ; n++) { const dst = path.join(FUN_TRASH, `${ts}${n ? "-" + n : ""}-${tag ? tag + "-" : ""}${name}`); try { fs.copyFileSync(f, dst, fs.constants.COPYFILE_EXCL); return path.basename(dst); } catch (e) { if (e.code !== "EEXIST" || n >= 50) throw e; } } }
function funWriteJ(name, obj, tag) {
  fs.mkdirSync(FUN_DIR, { recursive: true, mode: 0o755 });
  const backup = funTrashCopy(name, tag); // 先备份，备份失败直接报错，不写
  obj.updatedAt = Date.now(); const f = path.join(FUN_DIR, name), tmp = path.join(FUN_DIR, `.${name}.tmp-${process.pid}`);
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 1), { mode: 0o644 }); fs.renameSync(tmp, f); return backup;
}
const funStored = () => funReadJ("params.json", () => ({ version: 1 }));
function funEffective(s) {
  const o = { ...FUN_DEFAULTS, ...s, optOut: { ...(s.optOut || {}) } };
  for (const f of FUN_FEATS) o[f] = { ...FUN_DEFAULTS[f], ...(s[f] && typeof s[f] === "object" ? s[f] : {}) };
  delete o.updatedAt; return o;
}
function funMergeFeat(f, cur, v) {
  if (v === null) return undefined; // null = 删除整段，回到默认（默认关闭）
  if (!v || typeof v !== "object" || Array.isArray(v)) throw httpErr(400, `${f} 必须是对象或 null`);
  const o = { ...(cur && typeof cur === "object" ? cur : {}) };
  for (const [k, x] of Object.entries(v)) {
    if (k === "perGroup") {
      if (!x || typeof x !== "object" || Array.isArray(x)) throw httpErr(400, `${f}.perGroup 必须是对象`); const pg = { ...(o.perGroup || {}) };
      for (const [gk, gv] of Object.entries(x)) {
        if (!FUN_GK.test(gk)) throw httpErr(400, `群键应为 group:<32位小写hex>：${gk}`);
        if (gv === null) { delete pg[gk]; continue; }
        if (!gv || typeof gv !== "object" || typeof gv.enabled !== "boolean") throw httpErr(400, `${f}.perGroup.${gk}.enabled 必须是布尔值`);
        const e = { enabled: gv.enabled };
        for (const [gk2, gx] of Object.entries(gv)) { if (gk2 === "enabled" || gx == null) continue; if (!FUN_GROUP_KEYS[f].includes(gk2)) throw httpErr(400, `${f} 的按群覆盖不支持：${gk2}`); e[gk2] = funVal(`${f}.perGroup.${gk}.${gk2}`, FUN_SPEC[f][gk2], gx); }
        pg[gk] = e;
      }
      o.perGroup = pg;
    } else if (f === "jealousy" && k === "otherBots") {
      if (x === null) { delete o.otherBots; continue; } // 清空额外机器人
      if (!Array.isArray(x) || x.length > 20) throw httpErr(400, "jealousy.otherBots 应为最多 20 项的数组 [{id,name}]，或 null");
      const seen = new Set(); o.otherBots = x.map((b, i) => { const id = String(b?.id || "").toUpperCase(); if (!FUN_PID.test(id)) throw httpErr(400, `jealousy.otherBots[${i}].id 应为 32 位 QQ openid`); if (seen.has(id)) throw httpErr(400, `jealousy.otherBots 里 id 重复：${id}`); seen.add(id); return { id, name: funVal(`jealousy.otherBots[${i}].name`, "s:20", b?.name) }; });
    } else if (FUN_SPEC[f][k]) { if (x === null) delete o[k]; else o[k] = funVal(`${f}.${k}`, FUN_SPEC[f][k], x); }
    else throw httpErr(400, `不支持的 ${f} 参数：${k}`);
  }
  return o;
}
function funPhrases(p) {
  return [p.killPhrase, p.optOutAllPhrase, p.grudge.optOutPhrase, p.grudge.clearPhrase, p.gag.optOutPhrase, p.gag.deletePhrase, p.jealousy.optOutPhrase];
}
function hlPhrases(p) {
  return [p.optOutPhrase, p.techMode.ownerPhraseOn, p.techMode.ownerPhraseOff];
}
// 只检查本次改变了实际值的口令，旧配置重名时仍能改别的设置、逐个解除冲突。重置也检查恢复后的默认口令。
function checkChangedPhrases(before, after, readOther) {
  const old = before.map(hlNorm), next = after.map(hlNorm);
  const changed = next.filter((value, index) => value !== old[index]);
  if (!changed.length) return;
  if (changed.some(value => next.indexOf(value) !== next.lastIndexOf(value))) throw httpErr(400, "各口令不能重复（忽略空白和大小写）");
  const other = readOther().map(hlNorm);
  if (changed.some(value => other.includes(value))) throw httpErr(400, "拟人化口令不能和小脾气口令重复（忽略空白和大小写）");
}
// Read and compare inside the same synchronous turn as the atomic write.
// Older clients can still save. New forms include their original changed sections only.
function checkPersonaSave(expected, current) {
  if (expected === undefined) return;
  if (!expected || typeof expected !== "object" || Array.isArray(expected)) throw httpErr(400, "设置基线无效");
  for (const [key, before] of Object.entries(expected)) {
    if (JSON.stringify(current[key] ?? null) !== JSON.stringify(before))
      throw httpErr(409, "这部分设置已在别处修改。本页草稿已保留，请核对最新设置后再编辑。");
  }
}
function funMerge(stored, inP) {
  if (!inP || typeof inP !== "object" || Array.isArray(inP)) throw httpErr(400, "需要 params 对象");
  const s = { ...stored };
  for (const [k, v] of Object.entries(inP)) {
    if (FUN_FEATS.includes(k)) { const m = funMergeFeat(k, s[k], v); if (m === undefined) delete s[k]; else s[k] = m; }
    else if (k === "enabled" || k === "killOwnerOnly") { if (v === null) delete s[k]; else s[k] = funVal(k, "b", v); }
    else if (k === "killPhrase" || k === "optOutAllPhrase") { if (v === null) delete s[k]; else s[k] = funVal(k, "s:20", v); }
    else if (k === "optOut") {
      if (!v || typeof v !== "object" || Array.isArray(v)) throw httpErr(400, "optOut 必须是对象 {<openid>: [\"all\"|\"grudge\"|\"gag\"|\"jealousy\"|\"lexicon\"] | null}");
      const oo = { ...(s.optOut || {}) };
      for (const [pid0, list] of Object.entries(v)) {
        const pid = pid0.toUpperCase(); if (!FUN_PID.test(pid)) throw httpErr(400, `optOut 的键应为 32 位 QQ openid：${pid0}`);
        if (list === null) { delete oo[pid]; continue; }
        if (!Array.isArray(list) || !list.length || list.some(x => !["all", ...FUN_FEATS].includes(x))) throw httpErr(400, `optOut.${pid} 应为非空数组，元素取 all/grudge/gag/jealousy/lexicon`);
        oo[pid] = list.includes("all") ? ["all"] : [...new Set(list)];
      }
      s.optOut = oo;
    } else throw httpErr(400, "不支持的参数：" + k);
  }
  checkChangedPhrases(funPhrases(funEffective(stored)), funPhrases(funEffective(s)), () => hlPhrases(hlEffective(hlStored())));
  return s;
}
const funGrudges = () => funReadJ("grudges.json", () => ({ version: 1, people: {} }));
const funGags = () => funReadJ("gags.json", () => ({ version: 1, groups: {} }));
function funLine(where, x, min, max) {
  if (typeof x !== "string") throw httpErr(400, `${where} 应为 ${min}–${max} 字的单行文本`);
  const t = x.trim();
  if (t.length < min || t.length > max || /[\r\n]/.test(x)) throw httpErr(400, `${where} 应为 ${min}–${max} 字的单行文本`);
  return t;
}
// gate 补丁已装（fun-context.mjs 存在且 index.js 带标记）→ consumers:true；网关重启后才真正生效
const personaPluginRoot = path.join(WORKSPACE, "..", "plugins");
const personaConsumers = () => personaPluginStatus({ configFile: CFG, pluginsDir: personaPluginRoot });
const funConsumers = (info = personaConsumers()) => info.gateInstalled;
const personaConsumerNote = info => info.gateState === "disabled" ? "QQ 跟进插件已禁用。设置仍可保存。" :
  info.gateState === "unknown" ? "未能确认 QQ 插件配置。已保存的设置是否生效仍需核对。" :
  info.gateInstalled ? "已检测到配置目录中的插件，实际触发以运行记录为准。" :
  "当前插件目录缺少拟人化模块，设置仍可保存。";
// 未安装 gate 补丁时：说明什么都还不生效；已安装：只保留纯信息（候选统计这类还没做的周边），不写“不生效”
const FUN_REQUIRES_PENDING = { all: "需要启用并加载 QQ 跟进插件才能执行。" };
const FUN_INFO = {
  "gag": "候选梗在群梗页里点「找出候选」才统计。你点头之前不会写进 gags.json。",
  "lexicon": "候选黑话在黑话词典页里点「找出候选」才统计，含义要你填，确认后才写进词典。黑话不是违禁词。请确保 QQ 插件与网页使用相同的词典目录。",
};
const funRequires = info => (funConsumers(info) ? FUN_INFO : FUN_REQUIRES_PENDING);
function funPidArg(b) { const p = String(b?.person || "").toUpperCase(); if (!FUN_PID.test(p)) throw httpErr(400, "person 应为 32 位 QQ openid"); return p; }

Object.assign(R, {
  "GET /api/fun/params": async () => {
    const s = funStored(), info = personaConsumers();
    return { params: funEffective(s), stored: s, defaults: FUN_DEFAULTS, requires: funRequires(info), consumers: funConsumers(info), note: personaConsumerNote(info) };
  },
  "POST /api/fun/params/set": W("fun.params.set", b => Object.keys(b.params || {}).join(","), async b => {
    const saved = funStored(); checkPersonaSave(b.expected, funEffective(saved));
    const s = funMerge(saved, b.params); s.version = 1; const backup = funWriteJ("params.json", s);
    return { ok: true, params: funEffective(s), requires: funRequires(), backup };
  }, { confirm: true }),
  "GET /api/fun/grudges": async () => {
    const g = funGrudges(), oo = funEffective(funStored()).optOut;
    nookSignals.grudges(fs.existsSync(path.join(FUN_DIR, "grudges.json")) ? g.people : null);
    return { people: Object.entries(g.people || {}).map(([id, p]) => ({ id, name: p.name || null, entries: (p.entries || []).map(e => ({ id: e.id, group: e.group, quote: e.quote, at: e.at, count: e.count || 1 })), lastRecallAt: p.lastRecallAt || null, optOut: !!(oo[id] && (oo[id].includes("all") || oo[id].includes("grudge"))) })), updatedAt: g.updatedAt || null };
  },
  "POST /api/fun/grudges/delete": W("fun.grudges.delete", b => `${b.person} ${b.entryId}`, async b => {
    const pid = funPidArg(b); if (typeof b.entryId !== "string" || !b.entryId) throw httpErr(400, "需要 entryId");
    const g = funGrudges(); const p = g.people?.[pid]; const i = (p?.entries || []).findIndex(e => e.id === b.entryId); if (i < 0) throw httpErr(404, "条目不存在");
    p.entries.splice(i, 1); if (!p.entries.length) delete g.people[pid]; const backup = funWriteJ("grudges.json", g, "delete");
    return { ok: true, backup };
  }, { confirm: true }),
  // 撕本本：清空某人的全部条目
  "POST /api/fun/grudges/clear": W("fun.grudges.clear", b => String(b.person), async b => {
    const pid = funPidArg(b); const g = funGrudges(); const n = g.people?.[pid]?.entries?.length || 0; if (!g.people?.[pid]) throw httpErr(404, "这个人的本本是空的");
    delete g.people[pid]; const backup = funWriteJ("grudges.json", g, "clear"); return { ok: true, removed: n, backup };
  }, { confirm: true }),
  "GET /api/fun/gags": async u => {
    const grp = u.searchParams.get("group"); if (grp && !FUN_GK.test(grp)) throw httpErr(400, "group 应为 group:<32位小写hex>");
    const gg = funGags().groups || {}; const keys = grp ? [grp] : Object.keys(gg);
    return { groups: keys.map(k => ({ group: k, items: (gg[k]?.items || []).map(x => ({ id: x.id, quote: x.quote, context: x.context, keywords: x.keywords || [], score: x.score, addedAt: x.addedAt, uses: x.uses || 0, lastUsedAt: x.lastUsedAt || null, retired: !!x.retired, promotedToSlang: !!x.promotedToSlang })) })) };
  },
  "POST /api/fun/gags/add": W("fun.gags.add", b => String(b.group || ""), async b => {
    if (!FUN_GK.test(String(b.group || ""))) throw httpErr(400, "group 应为 group:<32位小写hex>");
    const quote = funLine("quote", b.quote, 1, 40);
    const context = b.context == null || b.context === "" ? "" : funLine("context", b.context, 0, 40);
    let keywords = b.keywords == null ? [] : b.keywords;
    if (!Array.isArray(keywords) || keywords.length > 8) throw httpErr(400, "keywords 应为最多 8 个的数组");
    keywords = keywords.map((k, i) => funLine(`keywords[${i}]`, k, 1, 20));
    if (!keywords.length) keywords = [quote.slice(0, 20)]; // 回旋镖只在消息包含 keyword 时接旧梗；空关键词永远接不上
    const kn = keywords.map(x => String(x).replace(/\s+/g, "").toLowerCase());
    if (new Set(kn).size !== kn.length) throw httpErr(400, "keywords 有重复项");
    const g = funGags();
    if (!g.groups || typeof g.groups !== "object" || Array.isArray(g.groups)) g.groups = {};
    const bucket = g.groups[b.group] && typeof g.groups[b.group] === "object" ? g.groups[b.group] : (g.groups[b.group] = { items: [] });
    if (!Array.isArray(bucket.items)) bucket.items = [];
    if (bucket.items.some(x => String(x.quote || "") === quote)) throw httpErr(409, "这个群已经有同一句梗");
    const item = { id: "gag-" + Date.now().toString(36) + "-" + crypto.randomBytes(3).toString("hex"), quote, context, keywords, addedAt: Date.now(), uses: 0, retired: false, promotedToSlang: false };
    bucket.items.push(item);
    g.version = 1;
    const backup = funWriteJ("gags.json", g, "add");
    return { ok: true, group: b.group, item, backup };
  }, { confirm: true }),
  "POST /api/fun/gags/delete": W("fun.gags.delete", b => `${b.group} ${b.id}`, async b => {
    if (!FUN_GK.test(String(b.group || ""))) throw httpErr(400, "group 应为 group:<32位小写hex>"); if (typeof b.id !== "string" || !b.id) throw httpErr(400, "需要 id");
    const g = funGags(); const arr = g.groups?.[b.group]?.items || []; const i = arr.findIndex(x => x.id === b.id); if (i < 0) throw httpErr(404, "梗不存在");
    arr.splice(i, 1); const backup = funWriteJ("gags.json", g, "delete"); return { ok: true, backup };
  }, { confirm: true }),
  "GET /api/fun/trash": async () => { let fs_ = []; try { fs_ = fs.readdirSync(FUN_TRASH).filter(f => !f.startsWith(".")).sort().reverse(); } catch {} return { items: fs_.map(f => { let s = null; try { s = fs.statSync(path.join(FUN_TRASH, f)); } catch {} return { file: f, size: s?.size ?? null, mtime: s?.mtimeMs ?? null }; }) }; },
});

// ---------- 黑话词典录入 ----------
// 黑话只解释词义，不是违禁词拦截，不拦消息。
const LEX_DIR = process.env.HS_LEXICON_DIR || path.join(DATA, "lexicon");
function lexPath(groupKey) {
  const m = String(groupKey || "").match(/^group:([0-9a-f]{32})$/);
  if (!m) throw httpErr(400, "group 应为 group:<32位小写hex>");
  return path.join(LEX_DIR, m[1] + ".json");
}
function lexEmpty() { return { version: 1, slang: [], names: [], style: { general: [], triggered: [] } }; }
function lexRead(groupKey) {
  const fp = lexPath(groupKey);
  try { return { path: fp, data: JSON.parse(fs.readFileSync(fp, "utf8")), exists: true }; }
  catch (e) { if (e.code === "ENOENT") return { path: fp, data: lexEmpty(), exists: false }; throw httpErr(500, "无法读取本群词典，请检查文件格式和读写权限。"); }
}
function lexTrashCopy(fp, tag) {
  if (!fs.existsSync(fp)) return null;
  const trash = path.join(LEX_DIR, ".trash");
  fs.mkdirSync(trash, { recursive: true, mode: 0o700 });
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const base = path.basename(fp);
  for (let n = 0; ; n++) {
    const dst = path.join(trash, `${ts}${n ? "-" + n : ""}-${tag ? tag + "-" : ""}${base}`);
    try { fs.copyFileSync(fp, dst, fs.constants.COPYFILE_EXCL); return path.basename(dst); } catch (e) { if (e.code !== "EEXIST" || n >= 50) throw e; }
  }
}
function lexWrite(groupKey, data) {
  fs.mkdirSync(LEX_DIR, { recursive: true, mode: 0o700 });
  const fp = lexPath(groupKey);
  const backup = lexTrashCopy(fp, "write");
  const out = { ...data, version: 1, updatedAt: new Date().toISOString() };
  const tmp = fp + ".tmp-" + crypto.randomUUID();
  try {
    fs.writeFileSync(tmp, JSON.stringify(out, null, 1), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, fp);
  } finally { fs.rmSync(tmp, { force:true }); }
  return { data: out, backup };
}
function lexValidate(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw httpErr(400, "需要对象");
  const slang = Array.isArray(data.slang) ? data.slang : [];
  const names = Array.isArray(data.names) ? data.names : [];
  for (const x of slang) {
    if (!x || typeof x.term !== "string" || !x.term.trim() || x.term.length > 40 || /[\r\n]/.test(x.term)) throw httpErr(400, "slang.term 必填且 ≤40 字的单行文本");
    if (x.meaning != null && (typeof x.meaning !== "string" || x.meaning.length > 80)) throw httpErr(400, "slang.meaning ≤80 字");
  }
  for (const x of names) {
    const id = String(x?.id || "").toUpperCase();
    if (!/^[0-9A-F]{32}$/.test(id)) throw httpErr(400, "names.id 应为 32 位 openid");
    x.id = id;
  }
  const style = data.style && typeof data.style === "object" && !Array.isArray(data.style) ? data.style : { general: [], triggered: [] };
  return { ...data, version: 1, slang, names, style };
}
Object.assign(R, {
  "GET /api/fun/lexicon": async u => {
    const group = u.searchParams.get("group");
    const { data, exists } = lexRead(group);
    return { group, lexicon: data, exists };
  },
  "POST /api/fun/lexicon/set": W("fun.lexicon.set", b => String(b.group || ""), async b => {
    const src = b.lexicon && typeof b.lexicon === "object" ? { ...b.lexicon } : { ...b };
    delete src.group; delete src.confirm;
    const data = lexValidate(src);
    const w = lexWrite(b.group, data);
    return { ok: true, ...w };
  }),
  "POST /api/fun/lexicon/entry": W("fun.lexicon.entry", b => `${b.group || ""} ${b.kind || "slang"}`, async b => {
    const kind = (b.kind === "name" || b.kind === "names") ? "names" : "slang";
    const { data } = lexRead(b.group);
    const list = Array.isArray(data[kind]) ? data[kind] : [];
    const entry = b.entry;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw httpErr(400, "需要 entry");
    if (b.delete === true) {
      const i = list.findIndex(x => (entry.id && String(x.id) === String(entry.id)) || (kind === "slang" && entry.term && x.term === entry.term) || (kind === "names" && entry.id && String(x.id).toUpperCase() === String(entry.id).toUpperCase()));
      if (i < 0) throw httpErr(404, "词条不存在");
      list.splice(i, 1);
      data[kind] = list;
      const w = lexWrite(b.group, lexValidate(data));
      return { ok: true, removed: 1, ...w };
    }
    const id = entry.id || (kind === "slang" ? `e-${Date.now()}` : entry.id);
    if (kind === "names" && !id) throw httpErr(400, "names.id 应为 32 位 openid");
    const i = list.findIndex(x => String(x.id) === String(id) || (kind === "slang" && entry.term && x.term === entry.term));
    const next = { ...entry, id };
    if (i >= 0) list[i] = { ...list[i], ...next }; else list.push(next);
    data[kind] = list;
    const w = lexWrite(b.group, lexValidate(data));
    return { ok: true, ...w };
  }),
});

// HOSINO-CANDIDATE-REVIEW v1：点了才扫描，不新增定时器。确认前不写 gags.json / 词典。
async function loadGagHistory(group) {
  const ss = (await call("sessions.list", { limit: 500 })).sessions || [];
  const want = group ? group.slice("group:".length) : "";
  const picked = ss.filter((x) => {
    const m = /:group:([0-9a-f]{32})$/i.exec(String(x.key || ""));
    if (!m || /:c2c:/i.test(String(x.key || ""))) return false;
    return !want || m[1].toLowerCase() === want;
  });
  const groups = {};
  for (const sess of picked) {
    const m = /:group:([0-9a-f]{32})$/i.exec(String(sess.key || ""));
    const gk = "group:" + m[1].toLowerCase();
    const raw = await call("chat.history", { sessionKey: sess.key, limit: 1000 }, 20000);
    await consoleLogs.refresh();
    const h = buildHistory(raw, sess);
    const arr = groups[gk] || (groups[gk] = []);
    for (const msg of h.messages || []) {
      if (msg.role !== "user" && msg.role !== "assistant") continue;
      const text = textOf(msg).trim();
      const image = /\[CQ:image|\[图片\]|\[Image/i.test(text) || (Array.isArray(msg.content) && msg.content.some((b) => b?.type === "image"));
      if (!text && !image) continue;
      const ts = typeof msg.ts === "number" ? msg.ts : Date.parse(msg.ts); arr.push({ at: Number.isFinite(ts) ? ts : 0, pid: String(msg.senderId || "").toUpperCase(), text, isBot: msg.role === "assistant", image });
    }
  }
  return { source: "chat.history", groups };
}

installCandidateRoutes(R, {
  W, httpErr, FUN_GK,
  funDir: FUN_DIR,
  lexDir: LEX_DIR,
  funGags,
  funWriteJ,
  lexRead,
  lexWrite,
  lexValidate,
  loadHistory: loadGagHistory,
  params: () => funEffective(funStored()),
});

// ---------- v2.12：拟人化参数（写 workspace/fun/humanlike.json；和小脾气共用 .trash/） ----------
const HL_FEATS = ["techMode", "followup", "opinion", "dontKnow", "proactive", "quirk", "mood", "sensitive", "protect", "morning", "robotBit", "mbti",
  "c2c", "c2cMerge", "c2cClosing", "c2cTyping", "c2cContinuity", "c2cFollowup", "c2cProactive",
  "applyToPrivate", "applyToMain", "lifeDay", "favourTone", "sulk", "lexiconStyle", "hackerBit", "terseReply", "stubborn", "playGuard"]; // HOSINO-PRIVATE-COMPANION + HOSINO-HUMANLIKE-FUN7 v1 v1：私聊各项（只对管理员的 QQ 私聊）；补上网关已有、默认关的六键
const HL_QUIRK_SUGGESTIONS = ["嗯……怎么说呢", "算了不说了", "就那种感觉你懂吧"];
const HL_DEFAULTS = {
  enabled: false, optOutPhrase: "别拟人", optOut: {}, perGroup: {},
  techMode: { enabled: true, stickyMin: 10, keywords: ["报错", "error", "Traceback", "日志", "ssh", "systemctl", "npm", "```"], ownerPhraseOn: "技术模式", ownerPhraseOff: "聊天模式", allowPersonaLine: true },
  followup: { enabled: false, perPersonDailyCap: 1, onceOnly: true, minWaitHours: 12, maxAgeDays: 14 },
  opinion: { enabled: false, strength: "gentle", yieldWhenCares: true, techDisagree: true },
  dontKnow: { enabled: false, maxHedgePerReply: 1, inTechMode: true },
  proactive: { mode: "off", quietThresholdMin: 180, triggerProbability: 0.2, minIntervalMin: 180, perGroupDailyCap: 2, requireReason: true, backoffAfterIgnored: 2, quietHoursStart: 1, quietHoursEnd: 8, heartbeatIntervalMin: 60 },
  quirk: { enabled: false, probability: 0.067, phrases: [], selfCorrect: false, trailOff: false },
  mood: { enabled: false, perPersonDailyCap: 1, deviation: 0.6, minBaselineMsgs: 30 },
  sensitive: { mode: "never", topics: ["医疗", "生病", "分手", "去世", "裁员", "考试挂科"] },
  protect: { enabled: false, roastWindowMin: 5, roastMinHits: 3, roastMinPeople: 1, probability: 0.5, perGroupDailyCap: 2, perTargetDailyCap: 1, mediateRealFights: true, roastKeywords: ["菜", "笨", "丑", "胖", "废物", "滚"], fightKeywords: ["闭嘴", "有病", "拉黑", "真生气了", "别说了"] },
  morning: { enabled: false, mode: "passive", greetingKeywords: ["早", "早安", "早上好", "早啊", "morning"], windowStartHour: 5, windowEndHour: 11, habitWindowDays: 14, habitMinDays: 4, perGroupDailyCap: 1, heartbeatHour: 7 },
  robotBit: { enabled: false, keywords: ["人机", "机器人吧", "你是AI吧", "bot吧"], sincereKeywords: ["你是真人吗", "说真的你是不是AI", "认真问", "你到底是不是人"], segmentGapMin: 30, perGroupDailyCap: 3 },
  mbti: { enabled: false, includeZodiac: false, minPublicMsgs: 20, perPersonDailyCap: 1, perGroupDailyCap: 5, forbiddenTopics: ["健康", "疾病", "性取向", "宗教", "政治", "家庭", "收入"] },
  /* HOSINO-PRIVATE-COMPANION v1：和网关 private-companion.mjs 的 PC_DEFAULTS 一致 */
  c2c: { enabled: false, respectTechMode: true },
  c2cMerge: { enabled: false, minMs: 1500, maxMs: 4000, totalMs: 8000 },
  c2cClosing: { enabled: false, windowMin: 30, hint: true },
  c2cTyping: { enabled: false },
  c2cContinuity: { enabled: false, lookbackMin: 30, maxLines: 3 },
  c2cFollowup: { enabled: false },
  c2cProactive: { enabled: false, quietThresholdMin: 240, minIntervalMin: 360, dailyCap: 1, quietHoursStart: 0, quietHoursEnd: 9, checkEveryMin: 30, pauseAfterUnanswered: 2, requireReason: true },
  /* 网关已有、控制台原先不能保存；默认全关，不新增心跳 */
  applyToPrivate: { enabled: false },
  applyToMain: { enabled: false },
  lifeDay: { enabled: false },
  favourTone: { enabled: false, knowAt: 5, familiarAt: 30, closeAt: 100 },
  sulk: { enabled: false, minEntries: 5, ignoreTurns: 2, probability: 0.35, cooldownMin: 180 },
  lexiconStyle: { enabled: false, maxGeneral: 3 },
  /* HOSINO-HUMANLIKE-FUN7 v1 */
  hackerBit: { enabled: false, payLine: "缺少支付权限，建议 V 我 50", keywords: ["管理员","群主","管理权限","红包","转账","查IP","查我ip","ip地址","定位","人肉","黑进","入侵","提权","黑客","破解","开挂"], ownerExempt: true, alwaysClarify: false, perPersonDailyCap: 1, perGroupDailyCap: 3, cooldownMin: 10 },
  terseReply: { enabled: false, probability: 0.15, triggerWords: ["哈","嘿","嘻","hhh","233","草","笑死","绷不住","蚌埠住了","666"], maxLen: 8, maxChars: 2, includeAddressed: false, allowSticker: false, perGroupDailyCap: 3, cooldownMin: 20 },
  stubborn: { enabled: false, probability: 0.5, correctionKeywords: ["说错了","你错了","不对","搞错了","弄错了","记错了","算错了","你说反了","不是这样","应该是","更正"], applyToOwner: false, perPersonDailyCap: 2, perGroupDailyCap: 3, cooldownMin: 30 },
  playGuard: { enabled: true, windowMin: 10 },
};

// 类型：b p i:min:max s:max e:a|b l:最多条数:每条最长（字符串数组，去重忽略空白/大小写）
const HL_SPEC = {
  techMode: { enabled: "b", stickyMin: "i:0:240", keywords: "l:50:40", ownerPhraseOn: "s:20", ownerPhraseOff: "s:20", allowPersonaLine: "b" },
  followup: { enabled: "b", perPersonDailyCap: "i:0:5", onceOnly: "b", minWaitHours: "i:0:168", maxAgeDays: "i:1:90" },
  opinion: { enabled: "b", strength: "e:gentle|firm", yieldWhenCares: "b", techDisagree: "b" },
  dontKnow: { enabled: "b", maxHedgePerReply: "i:1:3", inTechMode: "b" },
  proactive: { mode: "e:off|passive|heartbeat", quietThresholdMin: "i:10:4320", triggerProbability: "p", minIntervalMin: "i:10:4320", perGroupDailyCap: "i:0:10", requireReason: "b", backoffAfterIgnored: "i:0:10", quietHoursStart: "i:0:23", quietHoursEnd: "i:0:23", heartbeatIntervalMin: "i:10:1440" },
  quirk: { enabled: "b", probability: "p", phrases: "l:10:20", selfCorrect: "b", trailOff: "b" },
  mood: { enabled: "b", perPersonDailyCap: "i:0:3", deviation: "p", minBaselineMsgs: "i:5:500" },
  sensitive: { mode: "e:never|dmOnly|always", topics: "l:50:20" },
  protect: { enabled: "b", roastWindowMin: "i:1:60", roastMinHits: "i:1:20", roastMinPeople: "i:1:10", probability: "p", perGroupDailyCap: "i:0:10", perTargetDailyCap: "i:0:5", mediateRealFights: "b", roastKeywords: "l:50:20", fightKeywords: "l:50:20" },
  morning: { enabled: "b", mode: "e:passive|heartbeat", greetingKeywords: "l:20:20", windowStartHour: "i:0:23", windowEndHour: "i:1:24", habitWindowDays: "i:3:60", habitMinDays: "i:0:60", perGroupDailyCap: "i:0:1", heartbeatHour: "i:0:23" },
  robotBit: { enabled: "b", keywords: "l:30:20", sincereKeywords: "l:30:30", segmentGapMin: "i:5:720", perGroupDailyCap: "i:0:20" },
  mbti: { enabled: "b", includeZodiac: "b", minPublicMsgs: "i:0:500", perPersonDailyCap: "i:0:5", perGroupDailyCap: "i:0:20", forbiddenTopics: "l:30:20" },
  c2c: { enabled: "b", respectTechMode: "b" },
  c2cMerge: { enabled: "b", minMs: "i:300:10000", maxMs: "i:500:15000", totalMs: "i:1000:30000" },
  c2cClosing: { enabled: "b", windowMin: "i:1:120", hint: "b" },
  c2cTyping: { enabled: "b" },
  c2cContinuity: { enabled: "b", lookbackMin: "i:5:180", maxLines: "i:1:6" },
  c2cFollowup: { enabled: "b" },
  c2cProactive: { enabled: "b", quietThresholdMin: "i:60:4320", minIntervalMin: "i:60:4320", dailyCap: "i:0:4", quietHoursStart: "i:0:23", quietHoursEnd: "i:0:23", checkEveryMin: "i:10:240", pauseAfterUnanswered: "i:1:10", requireReason: "b" },
  applyToPrivate: { enabled: "b" },
  applyToMain: { enabled: "b" },
  lifeDay: { enabled: "b" },
  favourTone: { enabled: "b", knowAt: "i:1:500", familiarAt: "i:1:2000", closeAt: "i:1:10000" },
  sulk: { enabled: "b", minEntries: "i:1:50", ignoreTurns: "i:1:10", probability: "p", cooldownMin: "i:10:1440" },
  lexiconStyle: { enabled: "b", maxGeneral: "i:0:10" },
  /* HOSINO-HUMANLIKE-FUN7 v1 */
  hackerBit: { enabled: "b", payLine: "s:30", keywords: "l:30:20", ownerExempt: "b", alwaysClarify: "b", perPersonDailyCap: "i:0:10", perGroupDailyCap: "i:0:20", cooldownMin: "i:0:240" },
  terseReply: { enabled: "b", probability: "p", triggerWords: "l:30:12", maxLen: "i:1:12", maxChars: "i:1:4", includeAddressed: "b", allowSticker: "b", perGroupDailyCap: "i:0:20", cooldownMin: "i:0:240" },
  stubborn: { enabled: "b", probability: "p", correctionKeywords: "l:30:12", applyToOwner: "b", perPersonDailyCap: "i:0:5", perGroupDailyCap: "i:0:20", cooldownMin: "i:0:240" },
  playGuard: { enabled: "b", windowMin: "i:1:240" },
};

const HL_GROUP_KEYS = ["followup", "opinion", "dontKnow", "proactive", "quirk", "mood", "protect", "morning", "robotBit", "mbti", "hackerBit", "terseReply", "stubborn"]; // HOSINO-HUMANLIKE-FUN7 v1：playGuard 不分群
const hlNorm = x => String(x).replace(/\s+/g, "").toLowerCase();
function hlVal(where, t, x) {
  const [k, a, b] = t.split(":");
  if (k === "e") { const opts = a.split("|"); if (!opts.includes(x)) throw httpErr(400, `${where} 只能取 ${opts.join("/")}`); return x; }
  if (k === "l") {
    if (!Array.isArray(x) || x.length > +a) throw httpErr(400, `${where} 应为最多 ${a} 条的数组`);
    const out = x.map((y, i) => funVal(`${where}[${i}]`, "s:" + b, y)); const n = out.map(hlNorm);
    if (new Set(n).size !== n.length) throw httpErr(400, `${where} 有重复项（忽略空白和大小写）`); return out;
  }
  return funVal(where, t, x);
}
function hlEffective(s) {
  const o = { ...HL_DEFAULTS, ...s, optOut: { ...(s.optOut || {}) }, perGroup: { ...(s.perGroup || {}) } };
  for (const f of HL_FEATS) o[f] = { ...HL_DEFAULTS[f], ...(s[f] && typeof s[f] === "object" ? s[f] : {}) };
  return o;
}
const hlStored = () => funReadJ("humanlike.json", () => ({ version: 1 }));
const opinions = createOpinionService({
  dir:FUN_DIR, humanlike:hlStored,
  installed:() => personaConsumers().opinionsInstalled,
});
function skyProjection() {
  let labels=aliasMem, bucket=MEM_BUCKET_DEFAULT;
  if (!labels) {
    try { labels=JSON.parse(fs.readFileSync(ALIASES,"utf8")); }
    catch { labels=ALIAS_DEFAULT; }
  }
  try {
    const id=JSON.parse(fs.readFileSync(CFG,"utf8")).plugins?.entries?.["openclaw-mem0"]?.config?.userId;
    if (typeof id==="string" && id.trim()) bucket=id.trim();
  } catch { /* No gateway round-trip for this page. */ }
  // Display names can change or collide. Never use them to join people.
  const noNames=new Map(), people=profiles.load();
  return {
    flags:memFlags.load(),attribute:p=>memAttr(p,noNames,bucket),
    nameOf:key=>{const id=key.split(":")[1]; return labels?.[id] || people[id]?.name || seenNames.get(id);},
  };
}
async function skyMemories() {
  const signal=AbortSignal.timeout(4000);
  return readSkyMemories({
    scroll:body=>qx("POST",`/collections/${MEMCOL}/points/scroll`,body,signal),
    ...skyProjection(),
  });
}
const conversationLab = createConversationLab({
  dir:FUN_DIR, humanlike:hlStored, aliases:loadAliases,
  installed:() => personaConsumers().labInstalled,
  groups:() => (cache.get("hist-sess")?.v?.sessions || []).flatMap(s => {
    const match = /^agent:main:qqbot:group:([0-9a-f]{32})$/i.exec(s.key);
    return match ? [{id:match[1],name:aliasFor(s.key) || s.groupSubject || s.displayName}] : [];
  }),
});
// Use the intersection of live group sessions and groups supported by this gateway process.
const personaInputs = {
  dir: FUN_DIR,
  gatewayStart: () => readPersonaGatewayStart(GW, gwHello?.server?.pid),
  listGroups: async force => {
    const fetchSessions = () => call("sessions.list", { limit: 500 }, 3500);
    const list = force ? await fetchSessions() : await cached("hist-sess", 30000, fetchSessions);
    if (!Array.isArray(list?.sessions)) throw Error("群列表暂不可用");
    return list.sessions.flatMap(row => {
      const match = typeof row?.key === "string" && /^agent:main:qqbot:group:([a-f0-9]{32})$/i.exec(row.key);
      if (!match) return [];
      return [{ key: "group:" + match[1].toLowerCase(), name: aliasFor(row.key) || row.groupSubject || row.displayName }];
    });
  }
};
const personaEvidence = createPersonaEvidence(personaInputs);
function hlMerge(stored, inP) {
  if (!inP || typeof inP !== "object" || Array.isArray(inP)) throw httpErr(400, "需要 params 对象");
  const s = { ...stored };
  for (const [k, v] of Object.entries(inP)) {
    if (HL_FEATS.includes(k)) {
      if (v === null) { delete s[k]; continue; }
      if (typeof v !== "object" || Array.isArray(v)) throw httpErr(400, `${k} 必须是对象或 null`);
      const o = { ...(s[k] || {}) };
      for (const [kk, x] of Object.entries(v)) { if (!Object.hasOwn(HL_SPEC[k], kk)) throw httpErr(400, `${k} 不支持的参数：${kk}`); if (x === null) delete o[kk]; else o[kk] = hlVal(`${k}.${kk}`, HL_SPEC[k][kk], x); }
      if (Object.keys(o).length) s[k] = o; else delete s[k];
    } else if (k === "enabled") { if (v === null) delete s[k]; else s[k] = funVal(k, "b", v); }
    else if (k === "optOutPhrase") { if (v === null) delete s[k]; else s[k] = funVal(k, "s:20", v); }
    else if (k === "perGroup") {
      if (!v || typeof v !== "object" || Array.isArray(v)) throw httpErr(400, "perGroup 必须是对象 {group:<hex>: {enabled, 各功能开关} | null}");
      const pg = { ...(s.perGroup || {}) };
      for (const [gk, gv] of Object.entries(v)) {
        if (!FUN_GK.test(gk)) throw httpErr(400, `群键应为 group:<32位小写hex>：${gk}`);
        if (gv === null) { delete pg[gk]; continue; }
        if (!gv || typeof gv.enabled !== "boolean") throw httpErr(400, `perGroup.${gk}.enabled 必填（布尔）`);
        const e = { enabled: gv.enabled };
        for (const [f, x] of Object.entries(gv)) { if (f === "enabled" || x == null) continue; if (!HL_GROUP_KEYS.includes(f)) throw httpErr(400, `按群覆盖不支持：${f}`); e[f] = funVal(`perGroup.${gk}.${f}`, "b", x); }
        pg[gk] = e;
      }
      s.perGroup = pg;
    } else if (k === "optOut") {
      if (!v || typeof v !== "object" || Array.isArray(v)) throw httpErr(400, "optOut 必须是对象 {<openid>: [\"all\"|功能名] | null}");
      const oo = { ...(s.optOut || {}) };
      for (const [pid0, list] of Object.entries(v)) {
        const pid = pid0.toUpperCase(); if (!FUN_PID.test(pid)) throw httpErr(400, `optOut 的键应为 32 位 QQ openid：${pid0}`);
        if (list === null) { delete oo[pid]; continue; }
        if (!Array.isArray(list) || !list.length || list.some(x => !["all", ...HL_GROUP_KEYS].includes(x))) throw httpErr(400, `optOut.${pid} 应为非空数组，元素取 all/${HL_GROUP_KEYS.join("/")}`);
        oo[pid] = list.includes("all") ? ["all"] : [...new Set(list)];
      }
      s.optOut = oo;
    } else throw httpErr(400, "不支持的参数：" + k);
  }
  const e = hlEffective(s);
  if (e.proactive.quietHoursStart === e.proactive.quietHoursEnd && s.proactive && ("quietHoursStart" in s.proactive || "quietHoursEnd" in s.proactive)) throw httpErr(400, "proactive.quietHoursStart 和 quietHoursEnd 不能相同");
  const greeting = e.morning, previous = hlEffective(stored).morning;
  // Permit unrelated changes when an older installation has a legacy schedule.
  const scheduleChanged = ["mode", "enabled", "windowStartHour", "windowEndHour", "perGroupDailyCap", "heartbeatHour"]
    .some(key => previous[key] !== greeting[key]);
  if (scheduleChanged && greeting.windowStartHour >= greeting.windowEndHour)
    throw httpErr(400, "请将早安开始时间设在结束时间之前。");
  if (scheduleChanged && greeting.enabled && greeting.mode === "heartbeat" &&
      greeting.perGroupDailyCap > 0 && greeting.heartbeatHour >= greeting.windowEndHour)
    throw httpErr(400, "没有可用的主动早安时段，请将最早主动道早时间调到结束时间之前。");
  if (e.c2cMerge.maxMs < e.c2cMerge.minMs) throw httpErr(400, "c2cMerge.maxMs 必须 ≥ c2cMerge.minMs"); /* HOSINO-PRIVATE-COMPANION v1 */
  if (e.c2cMerge.totalMs < e.c2cMerge.maxMs) throw httpErr(400, "c2cMerge.totalMs 必须 ≥ c2cMerge.maxMs");
  if (e.c2cProactive.quietHoursStart === e.c2cProactive.quietHoursEnd) throw httpErr(400, "c2cProactive.quietHoursStart 和 quietHoursEnd 不能相同");
  if (e.morning.habitMinDays > e.morning.habitWindowDays) throw httpErr(400, "morning.habitMinDays 不能大于 habitWindowDays");
  { const a = e.robotBit.keywords.map(hlNorm), b2 = e.robotBit.sincereKeywords.map(hlNorm); if (a.some(x => b2.includes(x))) throw httpErr(400, "robotBit.keywords 和 sincereKeywords 不能有相同项"); }
  { const a = e.hackerBit.keywords.map(hlNorm), b2 = e.terseReply.triggerWords.map(hlNorm); if (a.some(x => b2.includes(x))) throw httpErr(400, "hackerBit.keywords 和 terseReply.triggerWords 不能有相同项"); } /* HOSINO-HUMANLIKE-FUN7 v1 */
  checkChangedPhrases(hlPhrases(hlEffective(stored)), hlPhrases(e), () => funPhrases(funEffective(funStored())));
  return s;
}
let PR_ = null; const personaRuntime = () => (PR_ ||= makePersonaRuntime({ logs: consoleLogs, funDir: FUN_DIR, configFile: CFG, pluginsDir: personaPluginRoot, dataFile: path.join(DATA, "persona-runtime.json") })); // HOSINO-PERSONA-RUNTIME v1
personaRuntime(); // Register before the shared reader scans the first log.
const HL_REQUIRES_PENDING = FUN_REQUIRES_PENDING;
const HL_INFO = {
  "proactive.mode=heartbeat": "提示：心跳模式由 gate 自带的定时器按 heartbeatIntervalMin 检查，条件都满足才跑一次心跳轮（会用一次模型调用），没理由就不说话；没开时不产生任何调用",
  "morning.mode=heartbeat": "主动早安需同时满足开始时段和最早道早时间，结束后不发。当天已有早安时不抢先，不调用模型。",
  "robotBit": "提示：认真问是不是真人时一律如实回答，不受开关影响",
};
const hlFun7Live = (info = personaConsumers()) => info.fun7Installed;
const hlRequires = (info = personaConsumers()) => {
  if (!funConsumers(info)) return HL_REQUIRES_PENDING;
  if (hlFun7Live(info)) return HL_INFO;
  const tip = "当前插件未检测到这项能力，暂时只能保存设置。";
  return { ...HL_INFO, hackerBit: tip, terseReply: tip, stubborn: tip, playGuard: tip };
};
function hlView(s) {
  const info = personaConsumers();
  return { params: hlEffective(s), stored: s, defaults: HL_DEFAULTS, suggestions: { quirkPhrases: HL_QUIRK_SUGGESTIONS }, requires: hlRequires(info),
    c2cConsumers: pcConsumers(info), consumers: funConsumers(info), note: personaConsumerNote(info) };
}
/* HOSINO-PRIVATE-COMPANION v1：网关私聊补丁装没装（gate 插件里有 private-companion.mjs 且 index.js 带标记） */
function pcConsumers(info = personaConsumers()) { return info.pcInstalled; }
Object.assign(R, {
  "GET /api/fun/humanlike": async () => hlView(hlStored()),
  "GET /api/hoshino/summary": async () => {
    // Home only needs counts. Do not enumerate memories, private photos, or diary entries.
    const out={};
    try{
      const room=nook.get();
      out.room={outfit:room.outfit,period:room.period,lamp:room.lamp,sleeping:room.sleeping,garden:room.garden};
      out.visits=room.stats?.visits;
      if(Array.isArray(room.diary))out.diaries=room.diary.length;
    }catch{}
    try{
      const o=opinions.view();
      out.opinions={enabled:o.enabled,installed:o.installed,lab:o.lab,privateEnabled:o.privateEnabled,reason:o.reason,available:o.available,count:Array.isArray(o.items)?o.items.length:null};
    }catch{}
    try{
      const col=await cached("memcol",60e3,()=>q(`/collections/${MEMCOL}`));
      if(Number.isSafeInteger(col?.points_count)&&col.points_count>=0)out.points=col.points_count;
    }catch{}
    return out;
  },
  "POST /api/memory/keyword": (u,b) => keywordMemories(b,{read:memAll,projection:skyProjection}),
  "GET /api/memory/sky": () => composeSky({memories:skyMemories,diary:()=>nook.get().diary,opinions:opinions.view}),
  "GET /api/fun/opinions": () => opinions.view(),
  "POST /api/fun/opinions/set": W("fun.opinions.set", "opinions", b => opinions.change(b), { confirm:true }),
  "GET /api/fun/conversation-lab": async () => {
    try { await cached("hist-sess", 30e3, () => call("sessions.list", { limit: 500 }, 3000)); } catch { /* retain configured groups */ }
    return conversationLab.view();
  },
  "POST /api/fun/conversation-lab/set": W("fun.conversation.set", "conversation", b => conversationLab.save(b,settingChanges.capture), { confirm:true }),
  "POST /api/fun/conversation-lab/person": W("fun.conversation.person", "conversation", b => {const result=conversationLab.person(b);settingChanges.invalidate();return result;}, { confirm:true }),
  "POST /api/fun/humanlike/set": W("fun.humanlike.set", b => Object.keys(b.params || {}).join(","), async b => {
    const saved = hlStored(); checkPersonaSave(b.expected, hlEffective(saved));
    const s = hlMerge(saved, b.params); s.version = 1; const backup = funWriteJ("humanlike.json", s);
    return { ok: true, ...hlView(s), backup };
  }, { confirm: true }),
  /* HOSINO-PERSONA-RUNTIME v1：只读，拟人化每项在网关里有没有真的跑、卡在哪 */
  "GET /api/fun/humanlike/runtime": async () => {
    const h = hlEffective(hlStored());
    return personaEvidence.runtime(await personaRuntime().viewAsync(h), h);
  },
  "GET /api/fun/group-scenes": () => personaEvidence.scenes(),
  "POST /api/fun/group-scenes/set": W("fun.group-scenes.set", "group scene", (b, u, req) => {
    const sid = authed(req);
    if (!sid) throw httpErr(401, "请重新登录。");
    return personaEvidence.save(b, () => {
      if (authed(req) !== sid) throw httpErr(401, "登录已失效，未修改群场景。");
      quietGuard("fun.group-scenes.set");
    },settingChanges.capture);
  }, { confirm: true }),
  /* HOSINO-PRIVATE-COMPANION v1：私聊主动“没回已暂停”→ 恢复。只写 fun/c2c-resume.json，网关 5 秒内读到；不发消息 */
  "POST /api/fun/humanlike/c2c/resume": W("fun.humanlike.c2c.resume", () => "c2c-resume", async () => {
    if (!personaRuntime().ownerConfigured) throw httpErr(409, "请先配置有效的 HOSINO_OWNER_OPENID，再恢复私聊主动搭话。");
    const o = { version: 1, requestedAt: Date.now() }; funWriteJ("c2c-resume.json", o); return { ok: true, requestedAt: o.requestedAt };
  }, { confirm: true }),
  "GET /api/fun/humanlike/followups": async () => {
    const record = v => !!v && typeof v === "object" && !Array.isArray(v);
    const validTs = t => (typeof t === "number" || (typeof t === "string" && /^\d{1,15}$/.test(t))) &&
      Number.isSafeInteger(+t) && +t > 0 && +t <= 8640000000000000 ? +t : null;
    const clean = (s, n) => typeof s === "string" ? s.trim().slice(0,n) : "";
    const read = name => {
      try {
        const r = funReadJ(name, () => ({}));
        if (record(r)) return r;
      } catch { /* Do not leak storage paths or raw parse errors. */ }
      throw httpErr(503, "暂时无法读取追问记录，请稍后重试。");
    };
    const state = name => {
      const x = read(name);
      if (x.asked == null) return {};
      if (!record(x.asked)) throw httpErr(503, "追问状态暂时无法读取，请稍后重试。");
      return x.asked;
    };
    const d = read("followups.json");
    if (d.items === undefined && Object.keys(d).length === 0) return {items:[],updatedAt:null};
    if (!Array.isArray(d.items) || !d.items.every(record)) throw httpErr(503, "待追问的记录格式异常，请检查后重试。");
    const group = d.items.length ? state("gate-state.json") : {};
    const direct = d.items.length ? state("c2c-state.json") : {};
    const evidence = (map,id) => id != null && Object.hasOwn(map,id) ? validTs(map[id]) : null;
    // Both QQ paths can prompt the owner about the same event. An entry marks a model prompt, not delivery.
    const items = d.items.map(x => {
      const id = typeof x.id === "string" && x.id || (Number.isSafeInteger(x.id) ? String(x.id) : null);
      const groupAt = x.group ? evidence(group,id) : null;
      const privateAt = evidence(direct,id);
      const legacyAt = validTs(x.askedAt);
      const askedAt = Math.max(groupAt||0,privateAt||0,legacyAt||0) || null;
      const topic = clean(x.event,120) || clean(x.topic,120);
      return {topic, askedAt, groupAt, privateAt,
        name:clean(x.name,48), person:isOpenId(x.person) ? String(x.person) : undefined,
        group:typeof x.group === "string" && /^(?:group:)?[a-f0-9]{32}$/i.test(x.group) ? x.group : undefined,
        createdAt:validTs(x.createdAt), dueAt:validTs(x.dueAt)};
    });
    return {items,updatedAt:validTs(d.updatedAt)};
  },
});

// ---------- HOSINO-VOICE-TTS v1：语音设置（写 workspace/fun/voice-tts.json；xingye_tts.py 每次合成读，gate 5 秒内读） ----------
const VT_TAGS = ["playful", "tsundere", "annoyed", "gentle", "calm", "shy", "proud", "whispering", "sleepy", "sad", "excited"];
const VT_EMAP = { "委屈": "sad", "难过": "sad", "伤心": "sad", "哭": "sad", "傲娇": "tsundere", "哼": "tsundere", "嘴硬": "tsundere", "生气": "annoyed", "不满": "annoyed", "烦": "annoyed", "炸毛": "annoyed", "温柔": "gentle", "安慰": "gentle", "撒娇": "playful", "调皮": "playful", "坏笑": "playful", "平静": "calm", "认真": "calm", "害羞": "shy", "脸红": "shy", "得意": "proud", "骄傲": "proud", "小声": "whispering", "悄悄": "whispering", "困": "sleepy", "犯困": "sleepy", "打哈欠": "sleepy", "开心": "excited", "兴奋": "excited", "惊喜": "excited" };
const VT_DEFAULTS = {
  provider: "fish",
  voiceEmotion: { enabled: false, markers: [] },
  fish: { model: "s3-pro-free", referenceId: process.env.FISH_REFERENCE_ID || "", temperature: 0.5, topP: 0.6, timeoutSec: 30, perSentence: true, stripLeadingUm: true, emotionTags: true, defaultTag: "", emotionMap: VT_EMAP, fallback: "none" },
  mimo: { model: "mimo-v2.5-tts", voice: "冰糖" },
};
const VT_KEYFILE = process.env.HS_FISH_ENV || path.join(os.homedir(), ".config", "hosino", "fish.env");
function vtStored() {
  const s = funReadJ("voice-tts.json", () => ({ version: 1 }));
  if (!s || typeof s !== "object" || Array.isArray(s) ||
      ["fish", "mimo", "voiceEmotion"].some(k => s[k] != null && (typeof s[k] !== "object" || Array.isArray(s[k]))))
    throw httpErr(503, "语音设置格式异常，已暂停写入。");
  return s;
}
// The server reports the operator's daily route; neither a web edit nor a
// preview authorizes paid speech. The optional QQ script enforces its own gate.
const VV_PREVIEW_MODEL = "s3-pro-free";
const VV_DEFAULT_TEXT = "你好，欢迎试听这段语音。";
const VT_MODELS = new Set(["s3-pro", "s3-pro-free"]);
function vtRouteLocked() { throw httpErr(409, "模型、引擎和回退由服务器管理。请刷新后再修改其他语音设置。"); }
function vtPublic(s) {
  // Only expose supported voice preferences, even for an older file containing credentials.
  const result = {};
  for (const k of ["version", "updatedAt", "provider"]) if (Object.hasOwn(s, k)) result[k] = s[k];
  for (const k of ["voiceEmotion", "fish", "mimo"]) if (s[k])
    result[k] = Object.fromEntries(Object.keys(VT_DEFAULTS[k]).filter(f => Object.hasOwn(s[k], f)).map(f => [f, s[k][f]]));
  return result;
}
function vtEffective(s) {
  const stored = vtPublic(s), o = { ...VT_DEFAULTS, ...stored };
  for (const k of ["voiceEmotion", "fish", "mimo"]) o[k] = { ...VT_DEFAULTS[k], ...stored[k] };
  if (!VT_MODELS.has(o.fish.model)) o.fish.model = VT_DEFAULTS.fish.model;
  o.provider = VT_DEFAULTS.provider;
  o.fish.fallback = VT_DEFAULTS.fish.fallback;
  delete o.updatedAt; delete o.version; return o;
}
function vtNum(where, x, lo, hi) { if (typeof x !== "number" || !Number.isFinite(x) || x < lo || x > hi) throw httpErr(400, `${where} 应在 ${lo}–${hi}`); return x; }
function vtBool(where, x) { if (typeof x !== "boolean") throw httpErr(400, `${where} 必须是布尔值`); return x; }
function vtMarker(where, k) { if (typeof k !== "string" || !k.trim() || k.length > 8 || /[【】\[\]]/.test(k)) throw httpErr(400, `${where} 标记应为 1–8 字，不含括号`); return k.trim(); }
function vtMerge(stored, inP) {
  if (!inP || typeof inP !== "object" || Array.isArray(inP)) throw httpErr(400, "需要 params 对象");
  const s = { ...stored };
  for (const [k, v] of Object.entries(inP)) {
    if (k === "provider") vtRouteLocked();
    if (!["voiceEmotion", "fish", "mimo"].includes(k)) throw httpErr(400, "不支持的参数：" + k);
    if (v === null) {
      // Preserve routing and unrelated script-specific keys when resetting the editor.
      const kept = { ...s[k] };
      for (const key of Object.keys(VT_DEFAULTS[k])) if (key !== "model" && key !== "fallback") delete kept[key];
      if (Object.keys(kept).length) s[k] = kept; else delete s[k];
      continue;
    }
    if (typeof v !== "object" || Array.isArray(v)) throw httpErr(400, `${k} 必须是对象或 null`);
    const o = { ...(s[k] && typeof s[k] === "object" ? s[k] : {}) };
    for (const [kk, x] of Object.entries(v)) {
      const w = `${k}.${kk}`;
      if ((k === "fish" && (kk === "model" || kk === "fallback")) || (k === "mimo" && kk === "model")) vtRouteLocked();
      if (!Object.hasOwn(VT_DEFAULTS[k], kk)) throw httpErr(400, "不支持的语音参数");
      if (x === null) { delete o[kk]; continue; }
      if (k === "voiceEmotion") {
        if (kk === "enabled") o[kk] = vtBool(w, x);
        else if (kk === "markers") { if (!Array.isArray(x) || x.length > 30) throw httpErr(400, `${w} 应为最多 30 条的数组`); const m = x.map((y, i) => vtMarker(`${w}[${i}]`, y)); if (new Set(m).size !== m.length) throw httpErr(400, `${w} 有重复项`); o[kk] = m; }
        else throw httpErr(400, `${k} 不支持的参数：${kk}`);
      } else if (k === "fish") {
        if (kk === "referenceId") { if (typeof x !== "string" || !/^[0-9a-f]{32}$/.test(x)) throw httpErr(400, `${w} 应为 32 位小写十六进制`); o[kk] = x; }
        else if (kk === "temperature" || kk === "topP") o[kk] = vtNum(w, x, 0, 1);
        else if (kk === "timeoutSec") o[kk] = vtNum(w, x, 3, 120);
        else if (["perSentence", "stripLeadingUm", "emotionTags"].includes(kk)) o[kk] = vtBool(w, x);
        else if (kk === "defaultTag") { if (x !== "" && !VT_TAGS.includes(x)) throw httpErr(400, `${w} 只能为空或 ${VT_TAGS.join("/")}`); o[kk] = x; }
        else if (kk === "emotionMap") {
          if (typeof x !== "object" || Array.isArray(x) || Object.keys(x).length > 60) throw httpErr(400, `${w} 应为最多 60 项的对象 {中文标记: 标签}`);
          const m = {}; for (const [mk, mv] of Object.entries(x)) { const kk2 = vtMarker(`${w} 的键`, mk); if (!VT_TAGS.includes(mv)) throw httpErr(400, `${w}.${mk} 只能取 ${VT_TAGS.join("/")}`); m[kk2] = mv; } o[kk] = m;
        } else throw httpErr(400, `${k} 不支持的参数：${kk}`);
      } else {
        if (kk === "voice") { if (typeof x !== "string" || !x.trim() || x.length > 40) throw httpErr(400, `${w} 应为 1–40 字`); o[kk] = x.trim(); }
        else throw httpErr(400, `${k} 不支持的参数：${kk}`);
      }
    }
    if (Object.keys(o).length) s[k] = o; else delete s[k];
  }
  const e = vtEffective(s);
  if (e.voiceEmotion.markers.length) { const mk = Object.keys(e.fish.emotionMap); const bad = e.voiceEmotion.markers.filter(m => !mk.includes(m)); if (bad.length) throw httpErr(400, `voiceEmotion.markers 里这些不在情绪映射表中：${bad.join("、")}`); }
  return s;
}
function vtKeyPresent() { if (process.env.FISH_API_KEY?.trim()) return true; try { const st = fs.statSync(VT_KEYFILE); return st.isFile() && st.size > "FISH_API_KEY=".length + 1; } catch (e) { return e.code === "ENOENT" ? false : null; } }
function vtVoices() { try { const d = JSON.parse(fs.readFileSync(path.join(WORKSPACE, "voices", "voices.json"), "utf8")); return (Array.isArray(d.voices) ? d.voices : []).filter(v => v && /^[0-9a-f]{32}$/.test(v.id)).map(v => ({ alias: String(v.alias || ""), id: v.id, title: String(v.title || v.alias || v.id), default: !!v.default })); } catch { return []; } }
function vtPreviewRoutes(s, { fish } = vtEffective(s)) {
  const source = (s.provider != null && s.provider !== "fish") ||
    (s.fish?.fallback != null && s.fish.fallback !== "none") ||
    (Object.hasOwn(s.fish || {}, "model") && !VT_MODELS.has(s.fish.model))
    ? "unsupported" : VT_MODELS.has(s.fish?.model) ? "configured" : "default";
  // Match the ordinary call service. An unknown model must never fall back to a paid one.
  const call = process.env.HS_CALL_TTS_MODEL?.trim() || VV_PREVIEW_MODEL;
  const normalModel = [VV_PREVIEW_MODEL, "drama-3"].includes(call) ? call : null;
  const referenceId = typeof fish.referenceId === "string" && /^[0-9a-f]{32}$/.test(fish.referenceId) ? fish.referenceId : null;
  const enabled = process.env.HS_VOICE_PREVIEW_ALLOW_PAID === "1" && referenceId !== null && source !== "unsupported";
  // QQ's separate script and process permissions cannot be verified by the web service.
  return {
    source, dailyModel: fish.model, normalModel, previewModel: VV_PREVIEW_MODEL, referenceId, sample: VV_DEFAULT_TEXT,
    dailyPaid: enabled && s.provider === "fish" && s.fish?.model === "s3-pro" && s.fish.fallback === "none",
    normalPaid: enabled && normalModel === "drama-3",
  };
}
function vtView(s) {
  const params = vtEffective(s), stored = vtPublic(s), previewRoutes = vtPreviewRoutes(s, params);
  const { source } = previewRoutes;
  // Older dashboards use this flag to offer a free-only repair. Such a repair
  // is rejected by vtMerge, including attempts to null out routing keys.
  const voiceRouteReady = s.provider === "fish" && s.fish?.model === VV_PREVIEW_MODEL && s.fish?.fallback === "none";
  return { params, stored, previewRoutes, voiceRoute: { source, previewModel: VV_PREVIEW_MODEL }, voiceRouteReady, defaults: VT_DEFAULTS,
    keyPresent: vtKeyPresent(), note: "日常模型由服务器管理，实际合成取决于 QQ 端脚本。音色卡固定使用免费模型。另行启用的付费试听须逐次确认。" };
}
Object.assign(R, {
  "GET /api/fun/voice-tts": async () => vtView(vtStored()),
  "GET /api/fun/voice-tts/options": async () => ({ providers: [{ id: "fish", label: "Fish Audio" }], fallbacks: ["none"], emotionTags: VT_TAGS, voices: vtVoices(), voiceParams: "GET /api/stickers/params 的 voice 段（概率/冷却/每日上限/静音时段），用 POST /api/stickers/params/set 修改" }),
  "POST /api/fun/voice-tts/set": W("fun.voicetts.set", b => Object.keys(b.params || {}).join(","), async b => {
    const s = vtMerge(vtStored(), b.params); s.version = 1; const backup = funWriteJ("voice-tts.json", s);
    return { ok: true, ...vtView(s), backup };
  }, { confirm: true }),
});

// ---------- HOSINO-VOICES v1：音色库（读写 workspace/voices/voices.json + 音色手册.md 表格；Fish 搜索/试听/封面代理） ----------
const VV_DIR = process.env.HS_VOICES_DIR || path.join(WORKSPACE, "voices");
const VV_FILE = path.join(VV_DIR, "voices.json"), VV_MANUAL = path.join(VV_DIR, "音色手册.md"), VV_TRASH = path.join(VV_DIR, ".trash");
const VV_DATA = process.env.HS_VOICES_DATA || path.join(DATA, "voices");
const VV_FISH = process.env.HS_FISH_API || "https://api.fish.audio";
const VV_LIM = { sessionGapMs: 10e3, perHour: 30, perDay: 100, textMax: 40, cacheMaxBytes: 50e6, coverMaxBytes: 2e6, coverCacheMaxBytes: 30e6, searchPageMax: 20, timeoutMs: 15e3, metaTtlMs: 24 * 3600e3, searchTtlMs: 10 * 60e3 };
const VV_ID = /^[0-9a-f]{32}$/, VV_ALIAS = /^[a-z][a-z0-9_]{1,23}$/;
const vvFetch = (...a) => (globalThis.__vvFetch || fetch)(...a);
function vvKey() {
  if (process.env.FISH_API_KEY) return process.env.FISH_API_KEY;
  try { const m = /^\s*FISH_API_KEY\s*=\s*["']?([^"'\s]+)/m.exec(fs.readFileSync(VT_KEYFILE, "utf8")); if (m) return m[1]; } catch {}
  throw httpErr(503, "服务器没有配置 Fish 密钥");
}
async function vvFish(p, opt = {}) {
  let r; try { r = await vvFetch(VV_FISH + p, { ...opt, headers: { Authorization: "Bearer " + vvKey(), ...(opt.headers || {}) }, signal: AbortSignal.timeout(VV_LIM.timeoutMs) }); }
  catch (e) { if (e.http) throw e; throw httpErr(502, "连接 Fish 失败：" + (e.name === "TimeoutError" ? "超时" : "网络错误")); }
  if (r.status === 404) throw httpErr(404, "Fish 上找不到这个音色");
  if (!r.ok) throw httpErr(502, "Fish 返回错误 " + r.status);
  return r;
}
// ---- voices.json 读写（单进程串行锁 + 备份 + tmp/rename） ----
let vvChain = Promise.resolve();
const vvLocked = fn => { const p = vvChain.then(fn, fn); vvChain = p.catch(() => {}); return p; };
function vvRead() { let d; try { d = JSON.parse(fs.readFileSync(VV_FILE, "utf8")); } catch (e) { throw httpErr(500, "voices.json 读取失败：" + (e.code || e.message)); } if (!d || !Array.isArray(d.voices)) throw httpErr(500, "voices.json 格式不对"); return d; }
function vvBackup(f, tag) { if (!fs.existsSync(f)) return null; fs.mkdirSync(VV_TRASH, { recursive: true, mode: 0o755 }); const ts = new Date().toISOString().replace(/[:.]/g, "-"); const dst = path.join(VV_TRASH, `${ts}-${tag}-${path.basename(f)}`); fs.copyFileSync(f, dst, fs.constants.COPYFILE_EXCL); return path.basename(dst); }
function vvAtomic(f, text) { const tmp = path.join(path.dirname(f), `.${path.basename(f)}.tmp-${process.pid}`); fs.writeFileSync(tmp, text, { mode: 0o644 }); fs.renameSync(tmp, f); }
const vvDefAlias = d => d.default || (d.voices.find(v => v.default) || {}).alias;
const vvRow = (v, def) => `| ${v.alias === def ? "⭐ " : ""}\`${v.alias}\` | ${v.title || ""} | ${(v.nicknames || []).join(" / ")} | \`${v.id}\` | ${[].concat(v.source_lang || []).join("/") || "?"} | ${[].concat(v.output_langs || []).join("/")} | ${v.alias === def ? "默认" : "备用（仅点名）"} |`;
function vvManualText(md, d) {
  const L = md.split("\n"), h = L.findIndex(l => /^\|\s*alias\s*\|/.test(l));
  if (h < 0 || !/^\|[-| ]+\|$/.test(L[h + 1] || "")) throw httpErr(500, "音色手册.md 找不到音色表格");
  let e = h + 2; while (e < L.length && L[e].startsWith("|")) e++;
  const def = vvDefAlias(d); return [...L.slice(0, h + 2), ...d.voices.map(v => vvRow(v, def)), ...L.slice(e)].join("\n");
}
function vvValidate(d) {
  const ids = new Set(), names = new Map(); const def = vvDefAlias(d);
  for (const v of d.voices) {
    if (!VV_ID.test(v.id) || ids.has(v.id)) throw httpErr(500, "voices.json id 无效或重复：" + v.id); ids.add(v.id);
    for (const n of [v.alias, ...(v.nicknames || [])].map(x => String(x).toLowerCase())) { if (names.has(n) && names.get(n) !== v.alias) throw httpErr(409, `名字「${n}」和 ${names.get(n)} 冲突`); names.set(n, v.alias); }
  }
  if (!d.voices.some(v => v.alias === def)) throw httpErr(500, "默认音色丢失");
}
function vvCommit(d, tag) {
  vvValidate(d); const md = fs.readFileSync(VV_MANUAL, "utf8"), md2 = vvManualText(md, d);
  const b1 = vvBackup(VV_FILE, tag), b2 = vvBackup(VV_MANUAL, tag);
  vvAtomic(VV_FILE, JSON.stringify(d, null, 2) + "\n"); vvAtomic(VV_MANUAL, md2);
  return { voicesBackup: b1, manualBackup: b2 };
}
// ---- Fish 元数据缓存 ----
const vvMeta = new Map(), vvSearchC = new Map();
async function vvMetaGet(id) {
  const c = vvMeta.get(id); if (c && c.at > Date.now() - VV_LIM.metaTtlMs) return c.m;
  const j = await (await vvFish("/model/" + id)).json();
  const m = { id: j._id || id, title: String(j.title || ""), description: String(j.description || "").slice(0, 300), languages: Array.isArray(j.languages) ? j.languages.map(String) : [], like_count: j.like_count ?? null, use_count: j.task_count ?? null, cover: typeof j.cover_image === "string" ? j.cover_image : "", author: j.author?.nickname ? String(j.author.nickname) : "", visibility: j.visibility || "" };
  vvMeta.set(id, { at: Date.now(), m }); return m;
}
const vvCoverUrl = id => `/api/fun/voices/cover?id=${id}`;
async function vvList() {
  const d = vvRead(), def = vvDefAlias(d);
  return { default: def, voices: await Promise.all(d.voices.map(async v => {
    let like = v.like_count ?? null, use = v.use_count ?? null, src = "stored";
    if (like == null || use == null) { try { const m = await vvMetaGet(v.id); like ??= m.like_count; use ??= m.use_count; src = "fish"; } catch { src = "unknown"; } }
    return { alias: v.alias, title: v.title || "", nicknames: v.nicknames || [], id: v.id, description: v.style || "", source_lang: [].concat(v.source_lang || []), output_langs: [].concat(v.output_langs || []), like_count: like, use_count: use, countsFrom: src, isDefault: v.alias === def, locked: v.alias === def, coverUrl: vvCoverUrl(v.id), previewUrl: `/api/fun/voices/preview?id=${v.alias}` };
  })) };
}
function vvResolve(x) {
  const s = String(x || "").trim().toLowerCase(); if (!s) throw httpErr(400, "缺少参数：id");
  if (VV_ID.test(s)) return s;
  const v = vvRead().voices.find(v => [v.alias, v.title, ...(v.nicknames || [])].some(n => String(n).toLowerCase() === s)); if (!v) throw httpErr(404, "音色库里没有：" + x); return v.id;
}
function vvParseId(b) { const raw = String(b?.id || b?.url || "").trim(); const m = /^(?:https?:\/\/(?:www\.)?fish\.audio\/(?:[a-z-]+\/)?m\/)?([0-9a-f]{32})\/?(?:[?#].*)?$/i.exec(raw); if (!m) throw httpErr(400, "id 应为 32 位十六进制，或 https://fish.audio/m/<id> 链接"); return m[1].toLowerCase(); }
// ---- 试听：限流 + 磁盘缓存 ----
const vvRate = { last: new Map(), hits: [] };
function vvRateCheck(sid, checkOnly = false) {
  const now = Date.now(), l = vvRate.last.get(sid) || 0;
  if (now - l < VV_LIM.sessionGapMs) throw Object.assign(httpErr(429, `试听太频繁了，请 ${Math.ceil((VV_LIM.sessionGapMs - now + l) / 1e3)} 秒后再试`), { code: "rate_session" });
  vvRate.hits = vvRate.hits.filter(t => t > now - 86400e3);
  if (vvRate.hits.filter(t => t > now - 3600e3).length >= VV_LIM.perHour) throw Object.assign(httpErr(429, `这一小时试听次数已用完（上限 ${VV_LIM.perHour} 次）`), { code: "rate_hour" });
  if (vvRate.hits.length >= VV_LIM.perDay) throw Object.assign(httpErr(429, `今天试听次数已用完（上限 ${VV_LIM.perDay} 次）`), { code: "rate_day" });
  if (checkOnly) return;
  const prev = vvRate.last.get(sid); vvRate.last.set(sid, now); vvRate.hits.push(now);
  return () => { const i = vvRate.hits.lastIndexOf(now); if (i >= 0) vvRate.hits.splice(i, 1); if (vvRate.last.get(sid) === now) { if (prev === undefined) vvRate.last.delete(sid); else vvRate.last.set(sid, prev); } };
}
function vvCacheTrim(dir, max) { try { const fl = fs.readdirSync(dir).map(f => { const s = fs.statSync(path.join(dir, f)); return { f, s: s.size, t: s.mtimeMs }; }).sort((a, b) => a.t - b.t); let tot = fl.reduce((a, x) => a + x.s, 0); for (const x of fl) { if (tot <= max) break; fs.rmSync(path.join(dir, x.f), { force: true }); tot -= x.s; } } catch {} }
const vvPaid = createVoicePreview({
  ownerSession: authed, current: () => vtPreviewRoutes(vtStored()), requireKey: vvKey,
  fish: vvFish, checkRate: vvRateCheck, gapMs: VV_LIM.sessionGapMs,
});
async function vvPreview(q, req) {
  const id = vvResolve(q.id ?? q.alias); let text = String(q.text ?? "").replace(/[\r\n]+/g, " ").trim() || VV_DEFAULT_TEXT;
  if ([...text].length > VV_LIM.textMax) throw httpErr(400, `试听台词最多 ${VV_LIM.textMax} 字`);
  const model = VV_PREVIEW_MODEL, dir = path.join(VV_DATA, "preview");
  const f = path.join(dir, crypto.createHash("sha256").update(`${model}\0${id}\0${text}`).digest("hex").slice(0, 40) + ".mp3");
  try { const buf = fs.readFileSync(f); const now = new Date(); fs.utimesSync(f, now, now); return { __raw: { type: "audio/mpeg", buf, headers: { "x-voice-cache": "hit" } } }; } catch {}
  vvKey(); // 没有密钥时直接 503，不占试听额度
  const undo = vvRateCheck(cookieSid(req) || "?");
  let buf;
  try {
    const r = await vvFish("/v1/tts", { method: "POST", redirect: "error", headers: { "Content-Type": "application/json", model }, body: JSON.stringify({ text, reference_id: id, format: "mp3", temperature: 0.5, top_p: 0.6 }) });
    buf = Buffer.from(await r.arrayBuffer()); if (buf.length < 200) throw httpErr(502, "Fish 返回的音频为空");
  } catch (e) { undo(); throw e; } // 合成失败退回这次额度
  try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); vvAtomic(f, buf); vvCacheTrim(dir, VV_LIM.cacheMaxBytes); } catch {}
  return { __raw: { type: "audio/mpeg", buf, headers: { "x-voice-cache": "miss" } } };
}
async function vvCover(id) {
  if (!VV_ID.test(id || "")) throw httpErr(400, "id 无效"); const dir = path.join(VV_DATA, "cover");
  for (const ext of ["png", "jpeg", "webp", "gif"]) { const f = path.join(dir, `${id}.${ext}`); try { return { __raw: { type: "image/" + ext, buf: fs.readFileSync(f), headers: { "cache-control": "private, max-age=86400" } } }; } catch {} }
  const m = await vvMetaGet(id); if (!m.cover) throw httpErr(404, "这个音色没有封面");
  const url = /^https:\/\//.test(m.cover) ? m.cover : "https://public-platform.r2.fish.audio/" + m.cover.replace(/^\/+/, "");
  if (!/^https:\/\/([a-z0-9-]+\.)*fish\.audio\//.test(url)) throw httpErr(502, "封面地址不在 fish.audio");
  let r; try { r = await vvFetch(url, { signal: AbortSignal.timeout(VV_LIM.timeoutMs) }); } catch { throw httpErr(502, "封面下载失败"); }
  const ct = String(r.headers.get("content-type") || "").split(";")[0].trim(), ext = { "image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp", "image/gif": "gif" }[ct];
  if (!r.ok || !ext) throw httpErr(502, "封面不是图片");
  const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > VV_LIM.coverMaxBytes) throw httpErr(502, "封面太大");
  try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); vvAtomic(path.join(dir, `${id}.${ext}`), buf); vvCacheTrim(dir, VV_LIM.coverCacheMaxBytes); } catch {}
  return { __raw: { type: ct, buf, headers: { "cache-control": "private, max-age=86400" } } };
}
function vvNames(b) {
  const alias = String(b?.alias || "").trim(); if (!VV_ALIAS.test(alias)) throw httpErr(400, "alias 应为 2–24 位小写字母/数字/下划线，字母开头");
  const nn = b?.nicknames == null ? [] : b.nicknames; if (!Array.isArray(nn) || nn.length > 10) throw httpErr(400, "nicknames 应为最多 10 个的数组");
  const nick = [...new Set(nn.map(x => String(x).trim()))]; if (nick.some(x => !x || x.length > 16 || /[|`\r\n]/.test(x))) throw httpErr(400, "每个中文叫法 1–16 字，不能含 | 或 `");
  const desc = String(b?.description ?? "").trim(); if (desc.length > 120 || /[\r\n|]/.test(desc)) throw httpErr(400, "description 最多 120 字的单行文本，不能含 |");
  return { alias, nick, desc };
}
Object.assign(R, {
  "GET /api/fun/voices": async () => {
    const list = await vvList();
    try { list.previewRoutes = vtPreviewRoutes(vtStored()); } catch { list.previewRoutes = null; }
    return list;
  },
  "POST /api/fun/voices/paid-preview/prepare": W("fun.voices.paid.prepare", "fish", (b, u, req) => vvPaid.prepare(b, req)),
  "POST /api/fun/voices/paid-preview/confirm": W("fun.voices.paid.confirm",
    b => ["daily", "normal"].includes(b?.route) ? b.route : "unknown", (b, u, req) => vvPaid.confirm(b, req), { confirm: true }),
  "GET /api/fun/voices/search": async u => {
    const q = u.searchParams, title = (q.get("title") || "").trim().slice(0, 40), ps = Math.min(Math.max(parseInt(q.get("page_size") || "10", 10) || 10, 1), VV_LIM.searchPageMax), page = Math.min(Math.max(parseInt(q.get("page_number") || "1", 10) || 1, 1), 50);
    const sort = ["score", "task_count", "created_at"].includes(q.get("sort_by")) ? q.get("sort_by") : "score", lang = /^[a-z]{2}$/.test(q.get("language") || "") ? q.get("language") : "";
    const p = new URLSearchParams({ page_size: ps, page_number: page, sort_by: sort }); if (title) p.set("title", title); if (lang) p.set("language", lang);
    const k = p.toString(), c = vvSearchC.get(k); if (c && c.at > Date.now() - VV_LIM.searchTtlMs) return { ...c.v, cached: true };
    const j = await (await vvFish("/model?" + k)).json(); const have = new Set(vvRead().voices.map(v => v.id));
    const v = { total: j.total ?? null, page, pageSize: ps, items: (Array.isArray(j.items) ? j.items : []).filter(x => VV_ID.test(x?._id || "")).map(x => ({ id: x._id, title: String(x.title || ""), description: String(x.description || "").slice(0, 200), languages: Array.isArray(x.languages) ? x.languages : [], like_count: x.like_count ?? null, use_count: x.task_count ?? null, author: x.author?.nickname ? String(x.author.nickname) : "", coverUrl: vvCoverUrl(x._id), inLibrary: have.has(x._id), fishUrl: `https://fish.audio/m/${x._id}` })) };
    if (vvSearchC.size > 200) vvSearchC.clear(); vvSearchC.set(k, { at: Date.now(), v }); return { ...v, cached: false };
  },
  "GET /api/fun/voices/preview": async (u, b, req) => vvPreview({ id: u.searchParams.get("id"), text: u.searchParams.get("text") }, req),
  "POST /api/fun/voices/preview": async (u, b, req) => vvPreview(b || {}, req),
  "GET /api/fun/voices/cover": async u => vvCover(u.searchParams.get("id")),
  "POST /api/fun/voices/add": W("fun.voices.add", b => `${b?.alias} ${b?.id || b?.url}${b?.confirm === true ? "" : " preview"}`, async b => vvLocked(async () => {
    const id = vvParseId(b), { alias, nick, desc } = vvNames(b), d = vvRead();
    if (d.voices.some(v => v.id === id)) throw Object.assign(httpErr(409, "这个音色已经在库里了：" + d.voices.find(v => v.id === id).alias), { code: "dup_id" });
    const taken = new Map(); for (const v of d.voices) for (const n of [v.alias, v.id, v.title, ...(v.nicknames || [])]) taken.set(String(n).toLowerCase(), v.alias);
    for (const n of [alias, ...nick]) if (taken.has(n.toLowerCase())) throw Object.assign(httpErr(409, `名字「${n}」已被 ${taken.get(n.toLowerCase())} 使用`), { code: "dup_name" });
    const m = await vvMetaGet(id);
    const entry = { alias, id, title: m.title || alias, nicknames: nick, like_count: m.like_count, use_count: m.use_count, style: desc, note: "", default: false, source_lang: m.languages.length ? m.languages : ["zh"], output_langs: ["zh", "ja", "en"], lang_note: "控制台添加；非母语发音需人耳确认" };
    const row = vvRow(entry, vvDefAlias(d));
    if (b.confirm !== true) return { ok: false, needConfirm: true, preview: { entry, manualRow: row, fish: { title: m.title, author: m.author, visibility: m.visibility }, coverUrl: vvCoverUrl(id) }, note: "确认无误后带 confirm:true 再提交一次" };
    d.voices.push(entry); const bk = vvCommit(d, "add-" + alias); return { ok: true, added: entry, ...bk, count: d.voices.length };
  })),
  "POST /api/fun/voices/delete": W("fun.voices.delete", b => `${b?.alias}${b?.confirm === true ? "" : " preview"}`, async b => vvLocked(async () => {
    const d = vvRead(), def = vvDefAlias(d), a = String(b?.alias || "").trim(); if (!a) throw httpErr(400, "缺少参数：alias");
    const v = d.voices.find(v => v.alias === a); if (!v) throw httpErr(404, "音色库里没有：" + a);
    if (a === def || v.default) throw Object.assign(httpErr(423, "默认音色已锁定，不能删除"), { code: "locked" });
    if (b.confirm !== true) return { ok: false, needConfirm: true, preview: { remove: v, manualRowRemoved: vvRow(v, def), remaining: d.voices.length - 1 }, note: "确认无误后带 confirm:true 再提交一次" };
    d.voices = d.voices.filter(x => x.alias !== a); const bk = vvCommit(d, "del-" + a); return { ok: true, deleted: a, ...bk, count: d.voices.length };
  })),
  "POST /api/fun/voices/regen-manual": W("fun.voices.regen", () => "manual", async b => vvLocked(async () => {
    const d = vvRead(); vvValidate(d); const md = fs.readFileSync(VV_MANUAL, "utf8"), md2 = vvManualText(md, d);
    if (b?.confirm !== true) return { ok: false, needConfirm: true, changed: md !== md2, preview: md2.split("\n").filter(l => l.startsWith("| ")).slice(1) };
    if (md === md2) return { ok: true, changed: false };
    const manualBackup = vvBackup(VV_MANUAL, "regen"); vvAtomic(VV_MANUAL, md2); return { ok: true, changed: true, manualBackup };
  })),
});

function send(res, code, obj, h = {}) { if (code >= 400 && obj && typeof obj.error === "string") obj = { ...obj, error: redactText(obj.error), ...(code === 404 && !obj.code && obj.error !== "接口不存在" ? { code: "not_found" } : {}) }; /* HOSINO-5FEATURES v2：业务 404 一律带 code，只有未知路由是 {error:"接口不存在"} */ const b = JSON.stringify(obj); res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...h }); res.end(b); }
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const SEC = { "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer", "strict-transport-security": "max-age=31536000", "content-security-policy": "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'" };
// HOSINO-CHAT-ACTIONS v1：撤回（self/admin，QQ 官方 DELETE 接口）+ 重新生成（sessions.rewind + chat.send）
const CHAT_RECALL = () => !/^(0|false|off|no)$/i.test(process.env.QQ_RECALL_ENABLED || "");
for (const m of ["log", "error", "warn"]) { const o = console[m].bind(console); console[m] = (...a) => o(...a.map(x => typeof x === "string" ? redactText(x) : x instanceof Error ? redactText(String(x.message)) : x)); } // HOSINO-REDACT v2：控制台日志也过一遍
const memSearch = makeMemorySearch({ readCfg: () => JSON.parse(fs.readFileSync(CFG, "utf8")), envFile: path.join(path.dirname(CFG), ".env"), onSecret: rememberSecret, qdrantUrl: QDRANT, collection: MEMCOL, log: (ep, target, ok, msg) => console.log(`[memsearch] ${ep} ${ok ? "ok" : "fail"} ${target}${msg ? " " + msg : ""}`) });
const qqHostPhases = createQqHostPhases({
  gatewayUrl: GW, audit: params => call("audit.list", params, 2600),
});
const qqReplyTiming = createQqReplyTiming({ logs: consoleLogs, hostPhases: qqHostPhases, receiptsDir: process.env.QQ_RECEIPT_DIR || path.join(STATE_DIR, "qqbot/delivery-receipts") });
const chatActions = makeChatActions({ call, readCfg: () => JSON.parse(fs.readFileSync(CFG, "utf8")), receiptsDir: process.env.QQ_RECEIPT_DIR || path.join(STATE_DIR, "qqbot/delivery-receipts"), enabled: CHAT_RECALL });
const memUserName = uid => { const id = String(uid || "").trim(); let m, key = null; if (!id) return null; /* HOSINO-5FEATURES v2：/api/memory/users 带名字，规则同 memAttr */
  if ((m = /^peer:group:([0-9a-f]+)$/i.exec(id))) key = "group:" + m[1].toLowerCase(); else if ((m = /^peer:(.+)$/i.exec(id))) { const v = m[1].trim(), n2i = memNameToId(); key = isOpenId(v) ? "person:" + v.toLowerCase() : n2i.get(v) ? "person:" + n2i.get(v) : "name:" + v; } else if (isOpenId(id)) key = "person:" + id.toLowerCase(); else key = "name:" + id;
  return { key, name: memSubjectName(key) }; };
registerFiveFeatureRoutes(R, { W, call, sameOrigin, memUserName, reloadPlan: mmReloadPlan, pluginProtected, quietLeftMs, dropCache, memSearch: () => memSearch, readCfg: () => JSON.parse(fs.readFileSync(CFG, "utf8")), envFile: path.join(path.dirname(CFG), ".env"), fishEnvFile: VT_KEYFILE }); // HOSINO-CONSOLE-5FEATURES v1
const body = req => new Promise((resolve, reject) => {
  const chunks = []; let size = 0, failed = false;
  const fail = error => { if (!failed) { failed = true; reject(error); } };
  req.on("data", chunk => {
    if (failed) return;
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk); size += bytes.length;
    if (size > 2e5) { fail(httpErr(413, "请求过大")); req.destroy(); return; }
    chunks.push(bytes);
  });
  req.on("end", () => {
    if (failed) return;
    const text = Buffer.concat(chunks).toString("utf8");
    try { resolve(text ? JSON.parse(text) : {}); } catch { fail(httpErr(400, "JSON 无效")); }
  });
  req.on("error", fail); req.on("aborted", () => fail(httpErr(400, "请求中断")));
});

const companion = createCompanionService({
  data: DATA, workspace: WORKSPACE, isOwner: authed, sameOrigin, cookieSid, asr, quietGuard, log: opLog,
  getVoice: () => ({ key: vvKey(), referenceId: vtEffective(vtStored()).fish.referenceId }),
});
const weeklyLetters = createWeeklyLetters({
  assertCurrent:(req,write)=>{
    if(!authed(req))throw httpErr(401,"登录已失效，请重新登录。");
    if(write)quietGuard("nook.letters");
  },
  file: path.join(DATA, "nook-letters.json"), diary: () => nook.get().diary, opinions: () => opinions.view(),
  photos: async req => (await companion.handle({ method: "GET", headers: req.headers }, { pathname: "/api/companion/album" })).items,
});
// These features share the owner session. Keep samples and transient prompts out of access logs.
async function performanceGroups() {
  const list=await cached("hist-sess",30000,()=>call("sessions.list",{limit:500},3500));
  if (!Array.isArray(list?.sessions)) throw httpErr(503,"无法确认可查看的群，请稍后重试。");
  return list.sessions.flatMap(row=>{
    if (typeof row?.key!=="string" || !/^agent:main:qqbot:(?:default:)?group:[a-f0-9]{32}$/i.test(row.key) ||
        row.archived || qqHistoryScope(row.key,row)!=="group") return [];
    const types=[row.chatType,row.origin?.chatType,row.deliveryContext?.chatType,row.delivery?.context?.chatType];
    if(types.some(kind=>kind!=null && !/^(?:group|groupchat)$/i.test(kind))) return [];
    const accounts=[row.accountId,row.lastAccountId,row.origin?.accountId,row.deliveryContext?.accountId,row.delivery?.context?.accountId];
    if (accounts.some(id=>id!=null && id!=="default"))return [];
    return [{key:row.key,label:aliasFor(row.key)||row.groupSubject||row.displayName}];
  });
}
const replyPerformance = createReplyPerformance({
  logs:consoleLogs, cleanModel:traceModel, groups:performanceGroups
});
const qqWhy = createQqWhy({
  gatewayUrl:GW, logs:consoleLogs, audit:params=>call("audit.list",params,2600), qqReplyTiming, groupAliasFor
});
const promiseBook = createPromiseBook({
  file:path.join(DATA,"nook-promises.json"),
  assertCurrent:(req,write)=>{
    if(!authed(req)) throw httpErr(401,"请重新登录。");
    if(write) quietGuard("nook.promises");
  }
});
const socialStore = createSocialStore({...personaInputs, aliases:loadAliases});
const settingsHealth = createSettingsHealth({
  routes:R, dir:FUN_DIR, gatewayStart:personaInputs.gatewayStart, gatewayUrl:GW,
  gatewayPid:()=>gwHello?.server?.pid, stickerDir:STICKER_DIR, social:()=>socialStore.summary(),
  counters:()=>personaRuntime()._state().c
});
const settingChanges = createSettingChanges({
  dir:DATA,liveIdentity:()=>gwHello,scenes:force=>personaEvidence.scenes(force),social:(force,accept)=>socialStore.audit(force,accept),
  lab:()=>conversationLab.view(),health:()=>settingsHealth.view()
});
const personaCompare = createPersonaCompare({
  dir:FUN_DIR, human:()=>hlEffective(hlStored()), owner:authed, quietGuard, phoneBusy:()=>companion.busy()
});

function ownerOperation(action) {
  return async (u,b,req) => {
    const sid=authed(req);
    if(!sid) throw httpErr(401,"请重新登录。");
    const check = () => {
      if (authed(req)!==sid) {
        historyWindows.logout(sid);
        replyPerformance.logout?.(sid);
        qqWhy.logout?.(sid);
        throw httpErr(401,"登录状态已变化，请重新登录。");
      }
    };
    try {
      const data=await action(u,b,req,sid,check);
      check();
      return data;
    } catch(error) {
      check();
      const code=error?.http ?? error?.status;
      // Only return controlled application failures, never raw filesystem or gateway errors.
      if(Number.isInteger(code) && code>=400 && code<=599) {
        const issue=httpErr(code,operationText(error.message || "操作未完成"));
        if (typeof error.code==="string" && /^[a-z][a-z0-9_]{0,63}$/i.test(error.code)) issue.code=error.code;
        if (error.code==="quiet_window") issue.body=error.body;
        throw issue;
      }
      throw httpErr(503,"这部分暂时不可用，请稍后重试。");
    }
  };
}

Object.assign(R,{
  "GET /api/qq/performance":ownerOperation((u,b,req,sid)=>replyPerformance.read(u.searchParams,sid)),
  "GET /api/qq/why":ownerOperation(async(u,b,req,sid,check)=>{
    const q=u.searchParams, key=q.get("key"), id=q.get("id"), at=q.get("at");
    if (["key","id","at"].some(n=>q.getAll(n).length!==1) ||
        !/^agent:main:qqbot:(?:default:)?group:[a-f0-9]{32}$/i.test(key) ||
        !traceId(id) || !/^\d{13}$/.test(at)) throw httpErr(400,"请从 QQ 群聊中选择一条收到的消息。");
    const refresh=q.getAll("refresh");
    if(refresh.length>1 || (refresh.length && refresh[0]!=="1")) throw httpErr(400,"刷新参数无效。");
    const raw=await readHistory(key,req);
    check();
    if (raw?.sessionKey && raw.sessionKey!==key) throw httpErr(404,"会话记录不匹配。");
    let session;
    try {
      const list=await cached("hist-sess",30000,()=>call("sessions.list",{limit:500}));
      session=list?.sessions?.find(x=>x.key===key);
    } catch {}
    check();
    if (session?.sessionId && raw?.sessionId && session.sessionId!==raw.sessionId) throw httpErr(404,"会话记录已切换，请刷新。");
    return qqWhy({sessionKey:key,messageId:id,at,raw,session,sid,refresh:refresh.length===1});
  }),
  "GET /api/settings/health":ownerOperation(()=>settingsHealth.view()),
  "GET /api/settings/changes":ownerOperation((u,b,req,sid,check)=>{
    const q=u.searchParams;
    const keys=[...q.keys()].sort().join(",");
    if(q.size>0 && !(q.size===1&&keys==="brief"&&q.get("brief")==="1") &&
      !(q.size===2&&["draft,seen","locate,seen"].includes(keys)&&[...q.values()].every(v=>/^[0-9a-f]{24}$/.test(v))))
      throw httpErr(400,"请核对读取选项。");
    return settingChanges.view({check,draft:q.get("draft"),locate:q.get("locate"),seenVersion:q.get("seen"),brief:q.has("brief")});
  }),
  "GET /api/nook/promises":ownerOperation((u,b,req)=>promiseBook.get(req,u.searchParams)),
  "POST /api/nook/promises":ownerOperation(W("nook.promises","nook",(b,u,req)=>promiseBook.change(req,b),{confirm:true})),
  "GET /api/fun/social":ownerOperation(()=>socialStore.view()),
  "POST /api/fun/social":ownerOperation(W("fun.social.set","social",(b,u,req)=>{
    const sid=authed(req);
    if(!sid) throw httpErr(401,"请重新登录。");
    return socialStore.change(b,()=>{
      if (authed(req)!==sid) throw httpErr(401,"登录已失效，未保存设置。");
      quietGuard("fun.social.set");
    },settingChanges.capture);
  },{confirm:true})),
  "POST /api/fun/persona-compare":ownerOperation((u,b,req)=>personaCompare.compare(b,req)),
  "POST /api/fun/persona-compare/cancel":ownerOperation((u,b,req)=>personaCompare.cancel(b,req))
});
const webServer = http.createServer(async (req, res) => {
  try {
    let u; try { u = new URL(req.url, "http://x"); } catch { return send(res, 400, { error: "请求地址无效" }); }
    if (u.pathname.startsWith("/api/") && req.method === "POST" && req.headers["x-hs"] !== "1") return send(res, 403, { error: "拒绝跨站请求", code: "missing_xhs" });
    if (u.pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(req.method)) sameOrigin(req); // HOSINO-CONSOLE-5FEATURES v2：所有写接口统一同源检查（Origin / Referer / Sec-Fetch-Site）
    if (u.pathname === "/api/login" && req.method === "POST") {
      const ip = ipOf(req), now = Date.now(); let f = fails.get(ip);
      if (f?.lockUntil > now) return send(res, 429, { error: `尝试次数过多，请 ${Math.ceil((f.lockUntil - now) / 60e3)} 分钟后再试` });
      if (loginPending.has(ip)) return send(res, 429, { error: "正在验证登录，请稍后再试" });
      if (!f || f.first + WIN <= now) { f = { n: 0, first: now, lockUntil: 0 }; fails.set(ip, f); }
      loginPending.add(ip); let timer;
      try {
        const b = await Promise.race([body(req), new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error("登录请求超时，请重试"), { http: 408 })), 10000); })]);
        clearTimeout(timer);
        if (typeof b.password === "string" && b.password.length < 200 && HASH && await bcrypt.compare(b.password, HASH)) {
          fails.delete(ip); const sid = crypto.randomBytes(32).toString("hex"); sessions.set(sid, Date.now() + TTL);
          return send(res, 200, { ok: true }, { "set-cookie": `hs_sid=${sid}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${TTL / 1000}` });
        }
        if (f.first + WIN <= Date.now()) { f.n = 0; f.first = Date.now(); }
        f.n++; if (f.n >= MAXF) f.lockUntil = Date.now() + WIN;
        await new Promise(r => setTimeout(r, 600));
        return send(res, 401, { error: f.lockUntil > Date.now() ? "密码错误次数过多，已锁定 15 分钟" : `密码不对（还可再试 ${MAXF - f.n} 次）` });
      } finally {
        clearTimeout(timer); loginPending.delete(ip);
      }
    }
    if (u.pathname === "/api/logout") { const s = cookieSid(req); if (s) { sessions.delete(s); historyWindows.logout(s); replyPerformance.logout?.(s); qqWhy.logout?.(s); personaCompare.logout(s); companion.logout(s); modelAuth.closeOwner(s); } return send(res, 200, { ok: true }, { "set-cookie": "hs_sid=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0" }); }
    if (u.pathname === "/api/me") { const a = !!authed(req); return send(res, 200, { authed: a, isOwner: a }); } // 单密码登录：登录即主人
    if (u.pathname.startsWith("/api/cli/") && !authed(req)) return send(res, 403, { error: "仅主人可用", code: "forbidden" });
    if (u.pathname.startsWith("/api/")) {
      if (!authed(req)) return send(res, 401, { error: "请先登录" });
      if (u.pathname.startsWith("/api/companion/")) {
        const payload = req.method === "POST" ? await body(req) : null;
        const run = () => companion.handle(req, u, payload);
        const result = u.pathname === "/api/companion/ticket" && req.method === "POST"
          ? await personaCompare.withTicket(run) : await run();
        if (result?.__raw) {
          const { buf, type } = result.__raw;
          res.writeHead(200, { "content-type": type, "content-length": buf.length, "cache-control": "private, no-store",
            "x-content-type-options": "nosniff", "cross-origin-resource-policy": "same-origin" });
          return res.end(buf);
        }
        return send(res, 200, result, { "cache-control": "private, no-store" });
      }
      if (u.pathname === "/api/media" && req.method === "GET") return await serveMedia(req, res, u);
      if (u.pathname === "/api/digests/image" && req.method === "GET") { const id = u.searchParams.get("id"); if (!isDigestId(id)) return send(res, 400, { error: "id 无效" }); let d; try { d = JSON.parse(fs.readFileSync(path.join(DIGEST_DIR, id + ".json"), "utf8")); } catch { return send(res, 404, { error: "没有图片" }); } const f = digestImagePath(id, d.image); if (!f || !fs.existsSync(f)) return send(res, 404, { error: "没有图片" }); return serveFile(res, f, "image/png", "no-store"); }
      if (u.pathname === "/api/stickers/import" && req.method === "POST") { if (req.headers["x-hs"] !== "1") return send(res, 403, { error: "拒绝跨站请求", code: "missing_xhs" }); const cat = u.searchParams.get("category"); try { const r = await stkImport(req, u); opLog(req, "stickers.import", `${cat} ${r.file}`, true); return send(res, 200, r); } catch (e) { opLog(req, "stickers.import", cat, false, e.message); return send(res, e.http || 500, { error: e.message, code: e.code }); } }
      if (u.pathname === "/api/stickers/image" && req.method === "GET") { const n = u.searchParams.get("file"); if (!stickerFiles().includes(n)) return send(res, 404, { error: "表情不存在" }); const real = fs.realpathSync(path.join(STICKER_DIR, n)); if (!real.startsWith(fs.realpathSync(STICKER_DIR) + path.sep)) return send(res, 403, { error: "拒绝" }); return serveFile(res, real, MEDIA_MIME[path.extname(n).toLowerCase()] || "application/octet-stream"); }
      if (req.method === "POST" && req.headers["x-hs"] !== "1") return send(res, 403, { error: "拒绝跨站请求", code: "missing_xhs" });
      if (u.pathname === "/api/asr/transcribe") { if (req.method !== "POST") { req.resume(); return send(res, 405, { error: "只支持 POST", code: "method_not_allowed" }); } const r = await asr.transcribe(req, cookieSid(req), u); return send(res, r.status, r.body); } // HOSINO-ASR-MIMO v2 原始音频体
      if (u.pathname === "/api/asr/status" && req.method === "GET") return send(res, 200, await asr.status());
      if (u.pathname === "/api/uploads" || u.pathname.startsWith("/api/uploads/")) { if (req.method === "DELETE" && req.headers["x-hs"] !== "1") return send(res, 403, { error: "拒绝跨站请求", code: "missing_xhs" }); return await upRoute(req, res, u); }
      if (u.pathname.startsWith("/api/cli/")) { if (req.method === "DELETE" && req.headers["x-hs"] !== "1") return send(res, 403, { error: "拒绝跨站请求", code: "missing_xhs" }); return await cliRoute(req, res, u); }
      const pm = req.method === "GET" && /^\/api\/profiles\/([^/]+)$/.exec(u.pathname); const h = modelAuthRoute(req.method, u.pathname) || (pm ? (u2 => R["GET /api/profiles/:id"](u2, decodeURIComponent(pm[1]))) : R[req.method + " " + u.pathname]); if (!h) return send(res, 404, { error: "接口不存在" });
      const b = req.method === "POST" ? await body(req) : null;
      const out = await h(u, b, req); if (out?.__raw) { res.writeHead(200, { "content-type": out.__raw.type, "content-length": out.__raw.buf.length, "cache-control": "no-store", "x-content-type-options": "nosniff", ...out.__raw.headers }); return res.end(out.__raw.buf); } /* HOSINO-VOICES v1 raw audio/image */
      return send(res, 200, out);
    }
    let p = path.normalize(u.pathname).replace(/^(\.\.[/\\])+/, ""); if (p === "/" || !path.extname(p)) p = "/index.html";
    const fp = path.join(PUB, p); if (!fp.startsWith(PUB)) return send(res, 403, {});
    return await serveStatic(req, res, PUB, fp, { "content-type": MIME[path.extname(fp)] || "application/octet-stream",
      "cache-control": ["index.html","sw.js"].includes(path.basename(fp)) ? "no-cache" : "max-age=3600", ...SEC });
  } catch (e) { send(res, e.http || 502, { error: e.message, code: e.code, ...(e.body && typeof e.body === "object" ? e.body : {}) }); }
}).listen(PORT, "127.0.0.1", () => console.log("hosino-console on", PORT));
companion.attach(webServer);
webServer.once("listening", () => serviceTrends.start());
webServer.once("close", () => serviceTrends.stop());

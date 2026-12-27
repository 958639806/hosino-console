// HOSINO-PERSONA-RUNTIME v1 (2026-11-10)：拟人化「到底有没有在跑」的只读证据。
// 只读：共享的 OpenClaw 网关日志 里 [qq-group-followup-gate] fun … 行、workspace/fun/*.json、
// 两个网关插件源码（只做字符串探测，判断已知的卡点还在不在）。唯一写的是控制台自己的 data/persona-runtime.json（累计计数，
// 网关日志轮换后还能查看历史统计）。本模块不调网关 RPC，不发消息。
import fs from "node:fs";
import path from "node:path";
import { createConsoleLogs } from "./console-logs.mjs";
import { decision, decisionIndex, receipt } from "./heartbeat-facts.mjs";

const TAG = "[qq-group-followup-gate] fun";
const PC_TAG = "[qq-group-followup-gate] p"; // HOSINO-PRIVATE-COMPANION v1：私聊行（"pc …" 和 "private-companion …"）
const DAY = 864e5;
const sgDay = ms => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);
export const sgText = ms => (ms ? new Date(ms + 8 * 3600e3).toISOString().slice(5, 16).replace("T", " ") + "（新加坡时间）" : null);

// 提示句 → 功能（句子都是 fun-context.mjs 里写死的，日志里只记前 160 字）
const HINT_RULES = [
  ["safety", /【星野·认真】/], ["sincere", /认真问你是不是真人/], ["techMode", /技术模式：本轮/],
  ["mediate", /真生气了：劝和/], ["protect", /被连着损了几句/], ["robotBit", /叫你人机：可以破防|已经破防过了/],
  ["jealousy", /吃个醋|小醋/], ["morning", /第一个说早安/], ["followup", /可以顺口问一句/], ["mood", /话比平时少很多/],
  ["grudge", /翻个旧账/], ["gag", /可接的旧梗/], ["proactive", /冷场了 \d+ 小时，有人刚开口/], ["quirk", /口癖「/],
  ["opinion", /有主见：/], ["dontKnow", /拿不准就直说/],
];
export function classifyPc(msg) {
  const m = String(msg || ""); if (!m.startsWith(PC_TAG)) return [];
  const r = m.slice(PC_TAG.length - 1);
  if (r.startsWith("private-companion load failed")) return ["c2c.loadFailed"];
  if (!r.startsWith("pc ")) return [];
  const x = r.slice(3);
  if (x.startsWith("merge ")) return ["c2c.merge"];
  if (x.startsWith("closing silent")) return ["c2c.closing"];
  if (x.startsWith("hint error")) return ["c2c.error"];
  if (x.startsWith("hint ")) { const o = ["c2c.hint"]; if (/私聊·收尾/.test(x)) o.push("c2c.closingHint"); if (/私聊·接上话/.test(x)) o.push("c2c.continuity"); if (/可以顺口问一句/.test(x)) o.push("c2c.followup"); return o; }
  if (/^proactive:? (?:runHeartbeatOnce|heartbeat) unavailable/.test(x)) return ["c2c.proactive.unavailable"];
  if (x==="proactive result=runtime_unavailable") return ["c2c.proactive.unavailable"];
  if (/^proactive result=(?:failed|aborted|rejected|silent|completed|delivered|unconfirmed|target_unavailable|timeout|busy|config_changed)$/.test(x)) return ["c2c.proactive.result"];
  if (x.startsWith("proactive-heartbeat result=")) return ["c2c.proactive.result"];
  if (x.startsWith("proactive SENT")) return ["c2c.proactive.sent"];
  if (x.startsWith("proactive circuit open")) return ["c2c.proactive.circuit"];
  if (x.startsWith("proactive send failed") || x.startsWith("proactive-heartbeat failed")) return ["c2c.proactive.failed"];
  if (x.startsWith("proactive nothing sent")) return ["c2c.proactive.skipped"];
  if (x.startsWith("tick error")) return ["c2c.error"];
  return [];
}
export function classify(msg) {
  const m = String(msg || ""); if (m.startsWith(PC_TAG) && !m.startsWith(TAG)) return classifyPc(m); if (!m.startsWith(TAG)) return [];
  const r = m.slice(TAG.length).trimStart();
  if (/^(dispatch|hint|tick|heartbeat hint) error/.test(r)) return ["error"];
  if (r.startsWith("hint ")) { const out = HINT_RULES.filter(([, re]) => re.test(r)).map(([k]) => "hint." + k); return out.length ? ["hint", ...out] : ["hint"]; }
  if (r.startsWith("heartbeat hint")) return ["proactive.hb.hinted"];
  // Only the QQ driver's completed decisions count as checks. Periodic scans,
  // generic messages and the old heartbeat return status have different meanings.
  if (r.startsWith("proactive result=")) return decision(r)?.keys || [];
  if (r==="proactive check failed") return ["proactive.check_error"];
  if (r==="morning-heartbeat submitted") return ["morning.hb.submitted"];
  if (/^proactive-heartbeat (?:unavailable|unsupported)/.test(r)) return ["proactive.hb.unavailable"];
  if (r.startsWith("proactive-heartbeat failed")) return ["proactive.hb.failed"];
  if (r.startsWith("proactive-heartbeat")) { const st = /"status"\s*:\s*"([a-z-]+)"/.exec(r)?.[1]; return ["proactive.hb." + (["ran", "skipped", "failed"].includes(st) ? st : "unknown")]; }
  if (r.startsWith("morning-heartbeat SENT")) return ["morning.hb.sent"];
  if (r.startsWith("morning-heartbeat send failed")) return ["morning.hb.failed"];
  if (r.startsWith("cap refunded")) return ["refunded"];
  if (r.startsWith("kill ")) return ["kill"];
  if (r.startsWith("-context load failed") || r.startsWith("context load failed")) return ["loadFailed"];
  return [];
}
/* HOSINO-PERSONA-FIX3 v1（控制台说明）：和网关 fun-context.mjs isMorningGreeting 一致：≤30 字、早安词在前 4 个字内（跳过开头的 @ 和标点，「早点睡/太早/早餐」不算）、在 windowStartHour–windowEndHour 点（新加坡时间）内。 */
export function morningWindow(m) { /* HOSINO-MORNING-STATUS v1：抽出来给 morningStatus 共用 */
  const hr = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  let ws = hr(m?.windowStartHour, 0, 23, 5), we = hr(m?.windowEndHour, 1, 24, 11); if (ws >= we) { ws = 5; we = 11; }
  return [ws, we];
}
export function morningRuleText(m) {
  const [ws, we] = morningWindow(m);
  return `30 字以内、早安词出现在前 4 个字里（会跳过开头的 @ 和标点，「早点睡」「太早了」「早餐」这类不算）、在 ${ws}–${we} 点（新加坡时间）之间`;
}
/* HOSINO-MORNING-STATUS v1：抢早安的真实状态（纯函数，便于测试）。算法和网关 fun-context.mjs 一致：
   habit = gate-state.json 里该群 morning 记录中「今天以前、且距今天不超过 habitWindowDays 天」的天数；星野自己抢到的那天（值为 HOSINO）也算。 */
export function morningStatus({ h, groups, gate, names = {}, today }) {
  const M = h?.morning || {};
  const intOr = (v, lo, hi, d) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : d; };
  const minD = intOr(M.habitMinDays, 0, 60, 4), win = intOr(M.habitWindowDays, 3, 60, 14); /* HOSINO-MORNING-MIN0 v1：0 是合法值，不能再用 || 4 */
  const nm = (gk) => { const id = gk.slice(6); const n = names[id] || names[id.toLowerCase()]; return n ? String(n) : "群" + id.slice(0, 6); };
  const habit = (groups || []).map(([gk, g]) => { const ds = Object.keys(g?.morning || {}).filter((d) => d < today && Date.parse(today) - Date.parse(d) <= win * 864e5); return { group: gk, name: nm(gk), days: ds.length, lastDay: ds.sort().pop() || null }; });
  const list = habit.map((x) => minD === 0 ? `${x.name} 不需攒天数` : `${x.name} ${Math.min(x.days, minD)}/${minD} 天`).join("、") || "还没有群";
  const [from,until]=morningWindow(M), start=Math.max(from,intOr(M.heartbeatHour,0,23,7));
  const mode = M.mode === "heartbeat" ? `每天 ${start} 点至 ${until} 点前可抢先道早` : "有人先说早安时接一句";
  if(M.perGroupDailyCap===0)return {code:"collecting",label:"已暂停",habit,notes:["每群每天上限为 0。"],blockers:[]};
  if(M.mode==="heartbeat" && start>=until)return {code:"notWorking",label:"没有有效早安时段",habit,notes:["请把最早主动道早时间调到早安时段结束之前。"],blockers:["当前时间设置没有可用的交集。"]};
  const notes = minD === 0 ? [`不需要先攒早安天数，${mode}`] : [`各群最近 ${win} 天记到的早安天数：${list}（够 ${minD} 天才会${mode}）`];
  if (gate && gate.morningRuleNew === false) return { code: "notWorking", label: "🔴 没生效", habit, notes, blockers: [`网关里的早安记录规则还是旧版（字数卡得太死、必须以早安开头），群里的早安基本记不上，攒不够天数就永远不会抢`] };
  if (habit.some((x) => x.days >= minD)) return { code: null, label: null, habit, notes, blockers: [] };
  if (!habit.length || habit.every((x) => x.days === 0)) return { code: "notWorking", label: "🔴 没生效", habit, notes, blockers: [`最近 ${win} 天${habit.length > 1 ? "所有群" : "群里"}一天都没记到有人在早上 ${morningWindow(M).join("–")} 点（新加坡时间）说早安。记录规则没问题，是群里早上没人说早安，攒不到 ${minD} 天，所以一次都不会抢`] };
  return { code: "collecting", label: `🟡 攒早安记录中：${list}`, habit, notes, blockers: [] };
}
// Resolve both plugins from the same configuration snapshot on every request.
// A named override takes precedence even if the selected directory is unreadable.
// The browser receives feature flags only, never paths or plugin source.
const GATE_NAME = "qq-group-followup-gate", GUARD_NAME = "qq-group-owner-guard";
const plainObject = v => !!v && typeof v === "object" && !Array.isArray(v);
function pluginLocation(config, pluginsDir, id) {
  const missing = { dir: null, state: "unknown" };
  if (!plainObject(config)) return missing;
  const p = config.plugins === undefined ? {} : config.plugins;
  if (!plainObject(p) || (p.entries != null && !plainObject(p.entries)) || (p.load != null && !plainObject(p.load))) return missing;
  for (const list of [p.allow, p.deny, p.load?.paths]) {
    if (list != null && (!Array.isArray(list) || list.some(v => typeof v !== "string" || !v.trim()))) return missing;
  }
  if (p.enabled === false || p.entries?.[id]?.enabled === false ||
      p.deny?.includes(id) || (p.allow?.length && !p.allow.includes(id))) return { dir: null, state: "disabled" };
  const candidates = new Set();
  for (const raw of p.load?.paths ?? []) {
    const loc = path.normalize(raw.trim());
    const dir = /^index\.[cm]?js$/i.test(path.basename(loc)) ? path.dirname(loc) : loc;
    if (path.basename(dir) === id) {
      if (!path.isAbsolute(dir)) return missing;
      candidates.add(path.resolve(dir));
    }
  }
  if (candidates.size > 1) return missing;
  const dir = [...candidates][0] || (pluginsDir && path.join(pluginsDir, id));
  return dir ? {dir, state:"selected"} : missing;
}
function pluginText(dir, name) {
  if (!dir) return null;
  try {
    const file = path.join(dir, name);
    const st = fs.statSync(file);
    return st.isFile() && st.size > 0 && st.size <= 4 * 1024 * 1024 ? fs.readFileSync(file, "utf8") : null;
  } catch { return null; }
}
export function personaPluginStatus({configFile, pluginsDir, detailed = false} = {}) {
  let doc = {};
  if (configFile) {
    try { doc = JSON.parse(fs.readFileSync(configFile, "utf8")); }
    catch { doc = null; }
  }
  const location = pluginLocation(doc, pluginsDir, GATE_NAME);
  const dir = location.dir;
  const gateIdx = pluginText(dir, "index.js") || "";
  const gate = pluginText(dir, "fun-context.mjs") || "";
  const gateInstalled = !!gate && gateIdx.includes("HOSINO-FUN-CONTEXT v");
  const pcInstalled = gateIdx.includes("HOSINO-PRIVATE-COMPANION v1") &&
    !!pluginText(dir, "private-companion.mjs")?.includes("HOSINO-PRIVATE-COMPANION v1");
  const has = name => {
    try { const stat = dir && fs.statSync(path.join(dir, name)); return !!stat && stat.isFile() && stat.size > 0; }
    catch { return false; }
  };
  const labInstalled = gateIdx.includes("HOSINO-QQ-CONVERSATION v2") && [
    "conversation-runtime.mjs", "conversation-policy.mjs", "conversation-lab.mjs", "conversation-rps.mjs",
    "conversation-social.mjs", "conversation-etiquette.mjs"
  ].every(has);
  const opinionsInstalled = labInstalled && has("opinion-store.mjs") && has("conversation-opinions.mjs") &&
    !!pluginText(dir, "conversation-runtime.mjs")?.includes("HOSINO-QQ-OPINIONS v1");
  const flags = {
    gateInstalled, pcInstalled, labInstalled, opinionsInstalled,
    gateState: location.state !== "selected" ? location.state : gateInstalled ? "installed" : "missing",
    fun7Installed: gateInstalled && gate.includes("HOSINO-HUMANLIKE-FUN7 v1")
  };
  if (!detailed) return flags;
  const guard = pluginText(pluginLocation(doc, pluginsDir, GUARD_NAME).dir, "execution-policy.mjs");
  return {
    ...flags, guardKnown: guard != null,
    followupScriptAllowed: guard == null ? null : guard.includes("fun_followup.py"),
    mbtiScriptAllowed: guard == null ? null : guard.includes("fun_mbti.py"),
    tildeScriptPath: gate.includes("python3 ~/.openclaw/workspace/scripts/fun_"),
    mbtiTopicsHardcoded: !gate.includes("HOSINO-MBTI-CFG v1") && gate.includes("不涉及健康、性取向、宗教、政治、家庭、收入"),
    dmCovered: gateInstalled && ((gate.includes("HOSINO-FUN-DM v") && gateIdx.includes("HOSINO-FUN-DM v")) ||
      (gate.includes("function hintPrivate(") && gateIdx.includes("hsFun?.hintPrivate"))),
    dmOnlyFixed: gate.includes("HOSINO-SENSITIVE-DMONLY v"),
    morningRuleNew: gate.includes("export function isMorningGreeting")
  };
}

export function makePersonaRuntime({ logDir, logs, funDir, pluginsDir, configFile, dataFile, aliasesFile, now = Date.now, keepDays = 30, minScanGapMs = 30e3, ownerId = process.env.HOSINO_OWNER_OPENID || "" } = {}) {
  const reader = logs || createConsoleLogs({ logDir, configFile, now, minScanGapMs });
  const MAX_STAMPS = 6144;
  let S = null, dirty = false, seen = new Map(), unwritable = false, hbIndex;
  function load() {
    if (S) return S;
    try {
      if (dataFile && fs.statSync(dataFile).size > 2 * 1024 * 1024) throw new Error("oversize");
      S = dataFile ? JSON.parse(fs.readFileSync(dataFile, "utf8")) : {};
      if (!plainObject(S)) throw new Error("bad_state");
    } catch (e) { S = {}; unwritable = e.code !== "ENOENT"; }
    if (!plainObject(S.c)) S.c = {};
    if (S.version !== 2) {
      // v1 saved filename offsets without directory/inode/content. Reconcile old
      // day totals conservatively; never seek into a different file by name.
      S.legacy = {};
      for (const [k, c] of Object.entries(S.c)) if (plainObject(c?.days) && c.n > 0) {
        S.legacy[k] = { last: c.last || S.updatedAt || 0, days: { ...c.days } };
      }
      S.version = 2;
      delete S.off; delete S.seen;
      dirty = Object.keys(S.legacy).length > 0;
    }
    if (Array.isArray(S.stamps)) {
      seen = new Map(S.stamps.slice(-MAX_STAMPS).filter(x => Array.isArray(x) &&
        /^[a-f0-9]{24}$/.test(x[0]) && Number.isSafeInteger(x[1])));
    }
    hbIndex=decisionIndex(S);
    return S;
  }
  function save() {
    if (!dataFile || !dirty || unwritable) return;
    try {
      fs.mkdirSync(path.dirname(dataFile), { recursive: true, mode: 0o700 });
      const tmp = dataFile + ".tmp-" + process.pid;
      S.stamps = [...seen];
      hbIndex.store();
      fs.writeFileSync(tmp, JSON.stringify(S), { mode: 0o600 });
      fs.renameSync(tmp, dataFile);
      dirty = false;
    } catch { unwritable = true; }
  }
  function bump(k, at, day) {
    const old = S.legacy?.[k];
    if (old && at <= old.last && old.days[day] > 0) {
      old.days[day]--;
      return;
    }
    const c = (S.c[k] ||= { n: 0, last: null, days: {} });
    c.n++;
    if (!c.last || at > c.last) c.last = at;
    c.days[day] = (c.days[day] || 0) + 1;
  }
  function event(msg, at, { uid }) {
    const check=msg.startsWith(TAG+" proactive result=")?decision(msg.slice(TAG.length+1)):null;
    const kinds = check?.keys||classify(msg);
    if (!kinds.length || at < now() - keepDays * DAY || (check && at>now()+2000)) return;
    load();
    if (check) {
      const state=hbIndex.add(uid,at,check.code,seen.has(uid));
      if(state==="repeat")return;
      dirty=true;
      if(state==="backfill")return;
    } else if (seen.has(uid) || at <= (S.beforeAt || 0)) return;
    const day = sgDay(at);
    for (const k of kinds) bump(k, at, day);
    seen.set(uid, at);
    if (seen.size > MAX_STAMPS) {
      // Old files can be discovered after today's file. Drop the oldest
      // timestamps in a batch rather than assuming insertion order is time order.
      const ordered = [...seen].sort((a, b) => a[1] - b[1]);
      const cutoff = ordered[Math.floor(MAX_STAMPS / 8)][1];
      S.beforeAt = Math.max(S.beforeAt || 0, cutoff);
      for (const [key, time] of ordered) {
        if (time > cutoff) break;
        seen.delete(key);
      }
    }
    S.updatedAt = now(); dirty = true;
  }
  function finish(src) {
    load();
    const cut = sgDay(now() - keepDays * DAY);
    if (S.prunedDay !== cut) {
      for (const c of [...Object.values(S.c), ...Object.values(S.legacy || {})])
        for (const day of Object.keys(c.days || {})) if (day < cut) delete c.days[day];
      for (const [key, time] of seen) if (sgDay(time) < cut) seen.delete(key);
      hbIndex.trim(Date.parse(cut+"T00:00:00+08:00"));
      S.prunedDay = cut;
      if (S.since) dirty = true;
    }
    if (src.lastLogAt && src.lastLogAt >= (S.source?.lastLogAt || 0)) {
      if (!S.since) { S.since = now(); dirty = true; }
      if (src.lastReadAt > (S.source?.lastReadAt || 0) + 300e3) dirty = true;
      if (dirty) S.source = { source: src.source, lastReadAt: src.lastReadAt, lastLogAt: src.lastLogAt };
    }
    save();
  }
  reader.onPersona({ event, finish });
  function logStatus() {
    const src = reader.status(), saved = S.source;
    if (unwritable) return { ...src, status: "partial", complete: false, reason: "state_unavailable" };
    if (Number.isSafeInteger(saved?.lastLogAt) && saved.lastLogAt > (src.lastLogAt || 0)) return { ...src,
      source: ["state", "legacy", "configured"].includes(saved.source) ? saved.source : src.source,
      lastReadAt: Number.isSafeInteger(saved.lastReadAt) ? saved.lastReadAt : null, lastLogAt: saved.lastLogAt,
      status: "stale", reason: src.reason || "expired", complete: false };
    if (!src.lastLogAt && S.updatedAt && Object.keys(S.c).length) {
      const lastLogAt = Math.max(0, ...Object.values(S.c).map(c => Number(c.last) || 0));
      return { ...src, status: "stale", lastReadAt: S.updatedAt, lastLogAt: lastLogAt || null, complete: false };
    }
    if (src.complete && S.beforeAt >= now() - 7 * DAY)
      return { ...src, status: "partial", complete: false, reason: "bounded" };
    return src;
  }
  function scan() { reader.refreshSync({ force: true }); return load(); }
  function view(H) { reader.refreshSync(); return snapshot(H); }
  async function viewAsync(H) { await reader.refresh(); return snapshot(H); }
  const rdJ = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  // Absent state is normal before the first turn. Unreadable state is not evidence of a working feature.
  function stateFile(name) {
    try { const v = JSON.parse(fs.readFileSync(path.join(funDir, name), "utf8")); return plainObject(v) ? v : null; }
    catch (e) { return e.code === "ENOENT" ? {} : null; }
  }
  const fresh = (counter, after) => counter?.n7 > 0 && counter.last > after && counter.last <= now();
  const probes = () => personaPluginStatus({ configFile, pluginsDir, detailed: true });
  function count(k, days = 7) { const c = S.c[k]; if (!c) return { n7: 0, total: 0, last: null }; const cut = sgDay(now() - (days - 1) * DAY); let n7 = 0; for (const [d, n] of Object.entries(c.days || {})) if (d >= cut) n7 += n; return { n7, total: c.n, last: c.last }; }
  const aliases = () => rdJ(aliasesFile || path.join(path.dirname(dataFile || "."), "aliases.json")) || {}; /* HOSINO-MORNING-STATUS v1：群名 */
  function snapshot(H) {
    load();
    const logSource = logStatus();
    const showCount = n => n > 0 || logSource.complete ? n : null;
    const P = probes(); P.gateSrc = { morningRuleNew: P.morningRuleNew }; const gateState = stateFile("gate-state.json"), st = gateState || {}; const fu = rdJ(path.join(funDir, "followups.json")); const mu = rdJ(path.join(funDir, "mbti-usage.json"));
    const h = H || {};
    // fun-context runs when either root is on. Tech detection has its own switch and defaults to on.
    const params = stateFile("params.json");
    const badState = !gateState || (st.selfOptOut != null && (!plainObject(st.selfOptOut) || !Object.values(st.selfOptOut).every(Array.isArray)));
    const invalid = badState || !params || (params.enabled != null && typeof params.enabled !== "boolean");
    const savedAt = Math.max(Number(h.updatedAt) || 0, Number(params?.updatedAt) || 0);
    const any = h.enabled === true || params?.enabled === true;
    const techConfigured = h.techMode?.enabled !== false;
    const on = f => f === "techMode" ? any && techConfigured : h.enabled === true &&
      (f === "proactive" ? h.proactive?.mode && h.proactive.mode !== "off" : f === "sensitive" || h[f]?.enabled === true);
    const hint = count("hint"), loadFailed = count("loadFailed");
    const recentLoadFailure = loadFailed.n7 > 0 && (!hint.last || !loadFailed.last || loadFailed.last >= hint.last);
    const dmConfigured = P.dmCovered && (h.applyToPrivate?.enabled === true || h.applyToMain?.enabled === true);
    const live = { logSource, gateInstalled: P.gateInstalled, lastHintAt: hint.last, lastHintText: sgText(hint.last), hints7d: showCount(hint.n7), loadFailed: recentLoadFailure, stateUnknown: invalid, running: logSource.complete && !invalid && any && P.gateInstalled && !recentLoadFailure && fresh(hint, savedAt) && now() - hint.last < 3 * DAY, scope: !P.gateInstalled ? "执行端未确认" : dmConfigured ? "群聊与已启用的私聊规则" : "群聊", countingSince: S.since || null };
    const groups = Object.entries(st.groups || {}).filter(([k, v]) => /^group:[0-9a-f]{32}$/.test(k) && plainObject(v));
    const people = Object.entries(st.people || {}).filter(([k, v]) => /^[0-9A-F]{32}$/.test(k) && plainObject(v));
    const F = {};
    const mk = (f, fired, extra = {}) => { const enabled = !!on(f); const blockers = (extra.blockers || []).filter(Boolean); const notes = (extra.notes || []).filter(Boolean);
      const observed = fresh(fired, f === "techMode" ? savedAt : Number(h.updatedAt) || 0);
      const status = !P.gateInstalled ? "notInstalled" : !enabled ? "off" : blockers.length ? (observed ? "partial" : "blocked") : observed ? "active" : "idle";
      F[f] = { enabled, status, fired: fired ? { n7: showCount(fired.n7), total: showCount(fired.total), last: fired.last, lastText: sgText(fired.last) } : null, notes, blockers }; };
    const dmNote = P.dmCovered ? "" : "只在群聊里生效，私聊不读这项";
    mk("techMode", count("hint.techMode"), { notes: [
      techConfigured && !any ? "技术模式已设置，拟人化和小脾气总开关均关闭，当前不触发。" :
      techConfigured && h.enabled !== true ? "小脾气总开关已开，技术模式仍可触发。" : "",
      dmNote,
    ] });
    F.techMode.configured = techConfigured;
    if (techConfigured && !any && P.gateInstalled) F.techMode.statusText = "已设置，当前未启用";
    { const items = Array.isArray(fu?.items) ? fu.items : [];
      mk("followup", count("hint.followup"), { notes: [`待追问 ${items.length} 条`], blockers: [
        h.followup?.perPersonDailyCap === 0 ? "每天的追问上限为 0" : "",
        P.followupScriptAllowed === false ? "记录脚本 fun_followup.py 不在群成员命令白名单里：群友提到的事记不下来，所以「待追问」一直是空的" : "",
        P.tildeScriptPath ? "提示里给的脚本路径带 ~，白名单按真实路径校验，会被拦" : ""] }); }
    mk("opinion", count("hint.opinion"), { notes: ["每轮常驻规则", dmNote] });
    mk("dontKnow", count("hint.dontKnow"), { notes: ["每轮常驻规则（日志只记前 160 字，计数偏少）", dmNote] });
    { const ran = count("proactive.hb.ran"), hinted = count("proactive.hb.hinted"), failed = count("proactive.hb.failed"), skipped = count("proactive.hb.skipped");
      const mode = h.proactive?.mode || "off"; const pas = count("hint.proactive");
      const actualHints=count("group.hint.yes");
      const fired = mode === "heartbeat" ? actualHints : pas;
      const ign = groups.map(([, g]) => g.ignored || 0);
      const legacy=mode==="heartbeat" && (ran.n7 || hinted.n7 || skipped.n7 || failed.n7)
        ? `旧版近 7 天记录中，网关报告已执行 ${ran.n7} 次，带搭话提示 ${hinted.n7} 次，跳过 ${skipped.n7} 次，失败 ${failed.n7} 次。旧记录单独保留。`:"";
      const checkErrors=count("proactive.check_error");
      mk("proactive", fired, {notes:[legacy, checkErrors.n7 ? `最近 7 天还有 ${checkErrors.n7} 次检查异常。`:"",
        ign.some(x=>x>0) && Number(h.proactive?.backoffAfterIgnored)>0?`连续未获回应达到 ${h.proactive.backoffAfterIgnored} 次的群会降低一半触发概率。`:"",
        "带上提示后仍可能保持安静。最终送达情况请看 QQ 回执。"].filter(Boolean)});
    }
    { const ph = Array.isArray(h.quirk?.phrases) ? h.quirk.phrases.length : 0; mk("quirk", count("hint.quirk"), { notes: [dmNote], blockers: [on("quirk") && !ph ? "口癖表是空的：开着也不会出现" : ""] }); }
    { const minB = Number(h.mood?.minBaselineMsgs) || 30; const ready = people.filter(([, p]) => (p.n || 0) >= minB).length; mk("mood", count("hint.mood"), { notes: [`已攒够基线的人：${ready} / ${people.length}`, dmNote] }); }
    { const s = h.sensitive || {}; F.sensitive = { enabled: true, status: P.gateInstalled && h.enabled === true ? (s.mode === "dmOnly" && !P.dmOnlyFixed ? "partial" : "active") : "off", fired: null, notes: [`现在：${({ never: "从不", dmOnly: "只在私聊", always: "都可以" })[s.mode] || "从不"}；影响「追问近况」和「察觉情绪」`, Array.isArray(s.topics) && !s.topics.length ? "敏感话题列表是空的：等于不拦任何话题" : ""].filter(Boolean), blockers: [s.mode === "dmOnly" && !P.dmOnlyFixed ? "「只在私聊」现在没意义：拟人化只在群里跑；群里追问会被拦，但察觉情绪不会被拦（两处判断不一致）" : ""].filter(Boolean) }; }
    mk("protect", (() => { const a = count("hint.protect"), b = count("hint.mediate"); return { n7: a.n7 + b.n7, total: a.total + b.total, last: Math.max(a.last || 0, b.last || 0) || null }; })(), { notes: ["要窗口内同一个人被连着损够条数才会出手，平时安静是正常的"] });
    { /* HOSINO-MORNING-STATUS v1 (2026-11-11)：不再笼统写「开着但卡住了」。按网关的算法（habitWindowDays 天内、今天以前）数每个群真记到的早安天数：
         够天数 → 照常 active/idle；有群记到过但不够 → 「攒早安记录中：群A 2/4 天」；一个群都没记到 → 「没生效」并写清原因；记录规则还是旧版 → 「没生效：记录规则太严」。 */
      const ms = morningStatus({ h, groups, gate: P.gateSrc, names: aliases(), today: sgDay(now()) });
      const submitted=count("morning.hb.submitted"), sent = count("morning.hb.sent"), pas = count("hint.morning"), failed = count("morning.hb.failed");
      mk("morning", { n7: submitted.n7 + sent.n7 + pas.n7, total: submitted.total + sent.total + pas.total, last: Math.max(submitted.last||0,sent.last || 0, pas.last || 0) || null }, { notes: [...ms.notes,submitted.n7?`近 7 天提交早安 ${submitted.n7} 次，暂无独立送达确认。`:"",failed.n7 ? `近 7 天心跳抢早安发送失败 ${failed.n7} 次` : ""], blockers: ms.blockers });
      if (F.morning.enabled && F.morning.status !== "off" && F.morning.status !== "notInstalled" && ms.code) { F.morning.code = ms.code; F.morning.status = ms.label; F.morning.statusText = ms.label; F.morning.habit = ms.habit; } }
    mk("robotBit", count("hint.robotBit"), { notes: ["被认真问是不是真人时一律如实回答（不受开关影响）"] });
    mk("mbti", null, { notes: [mu ? `今天已猜：${Object.values(mu.people || {}).reduce((a, b) => a + b, 0)} 次` : "还没真正猜过（没有用量记录）"], blockers: [
      P.mbtiScriptAllowed === false ? "检查脚本 fun_mbti.py 不在群成员命令白名单里：上限、星座开关、素材门槛都没法生效" : "",
      P.mbtiTopicsHardcoded ? "「绝不涉及的话题」没读你的设置：提示里写死了 7 个话题" : "",
      P.tildeScriptPath ? "提示里给的脚本路径带 ~，白名单按真实路径校验，会被拦" : ""] });
    const so = Object.values(st.selfOptOut || {}).filter(a => Array.isArray(a) && a.some(x => String(x).startsWith("hl:"))).length;
    for (const feature of Object.values(F)) {
      if (P.gateInstalled && feature.enabled && feature.status !== "off" && recentLoadFailure) {
        feature.status = "blocked";
        delete feature.code;
        feature.statusText = "最近一次加载失败，尚未看到恢复记录";
      }
      if (invalid && P.gateInstalled && feature.status !== "blocked") {
        feature.status = "unknown";
        delete feature.code;
        feature.statusText = "设置或退出记录读取异常，暂时无法验证";
      } else if (feature.status === "idle" && feature.fired?.n7) feature.statusText = "已保存，尚无更新后的触发记录";
      if (!logSource.complete && feature.fired && ["idle", "active"].includes(feature.status)) {
        feature.status = "unknown";
        feature.statusText = "日志缺失、过期或未读完，触发情况暂未确认";
      }
      if (P.gateState === "disabled") feature.statusText = "QQ 插件已禁用";
      if (P.gateState === "unknown") feature.statusText = "未能确认 QQ 插件配置";
    }
    const top = { optOut: { status: P.gateInstalled ? "active" : "notInstalled", notes: [`自己用口令退出的人：${so}`] }, perGroup: { status: P.gateInstalled ? "active" : "notInstalled" } };
    let c2c = null; try { c2c = c2cView(h, P, st, badState, logSource, showCount); } catch { c2c = null; } /* HOSINO-PRIVATE-COMPANION v1 */
    const decisions=count("group.check");
    const measure=phase=>{
      const yes=count("group."+phase+".yes").n7,no=count("group."+phase+".no").n7;
      // A missing, old or ambiguous record never certifies a zero.
      const unknown=Math.max(0,decisions.n7-yes-no);
      return {yes:yes || (decisions.n7 && !unknown && logSource.complete ? 0:null),unknown};
    };
    const heartbeatWeek={checks:decisions.n7||null,latest:decisions.n7?decisions.last:null,
      execution:measure("exec"),hint:measure("hint"),delivery:measure("send")};
    hbIndex.week(heartbeatWeek,Date.parse(sgDay(now()-6*DAY)+"T00:00:00+08:00"),now(),logSource.complete);
    if(h.proactive?.mode==="heartbeat" && !F.proactive?.fired?.n7 && F.proactive?.fired)
      F.proactive.fired.n7=heartbeatWeek.hint.yes;
    return { live, features: F, top, probes: P, c2c, logSource, heartbeatWeek };
  }
  // HOSINO-PRIVATE-COMPANION v1：私聊各项的状态（字段见 FRONTEND-SPEC v1）
  const PC_OWNER = typeof ownerId === "string" && /^[0-9a-f]{32}$/i.test(ownerId) ? ownerId.toUpperCase() : null;
  const PC_FEATS = ["c2cMerge", "c2cClosing", "c2cTyping", "c2cContinuity", "c2cFollowup", "c2cProactive"];
  const PC_WHY = { off: "没开", circuit: "QQ 连续拒发，暂停中", unanswered: "连着没回，已暂停", tech: "技术模式中", console_active: "控制台 1 小时内用过，不打扰", typing: "管理员正在连发", quiet_hours: "免打扰时段", never_talked: "还没在私聊里聊过", recent_talk: "最近刚聊过", interval: "离上次主动还不够久", daily_cap: "今天的条数用完了", ran: "跑过一次" };
  const TXT = { unknown: "状态未确认", active: "在生效", idle: "开着，最近没触发", blocked: "卡住了", off: "没开", pending: "执行端未就绪，设置仍可保存" };
  function c2cView(h, P, gs, badState, logSource, showCount) {
    const g = (k) => ({ ...(h[k] || {}) });
    // Match pcConfig's union of explicit choices and hl: self-exclusions.
    const choices = PC_OWNER ? [h.optOut?.[PC_OWNER], h.optOut?.[PC_OWNER.toLowerCase()]] : [];
    const excluded = new Set(choices.filter(Array.isArray).flat());
    const self = PC_OWNER ? gs.selfOptOut?.[PC_OWNER] : undefined;
    if (Array.isArray(self)) for (const v of self) if (typeof v === "string" && v.startsWith("hl:")) excluded.add(v.slice(3));
    const optedOut = excluded.has("all");
    const master = !!PC_OWNER && h.enabled === true && g("c2c").enabled === true && !optedOut;
    const state = PC_OWNER ? stateFile("c2c-state.json") : null, ps = state || {}, pro = ps.pro || {}, t = now();
    const invalid = badState || !state || !plainObject(pro) || (pro.fails != null && !Array.isArray(pro.fails)) ||
      choices.some(a => a != null && !Array.isArray(a));
    const tech = !invalid && P.pcInstalled && master && g("c2c").respectTechMode !== false && h.techMode?.enabled !== false && h.techMode?.stickyMin !== 0 && Number(ps.techUntil) > t;
    const PP = { pauseAfterUnanswered: 2, checkEveryMin: 30, ...g("c2cProactive") };
    const day = sgDay(t); const paused = (pro.unanswered || 0) >= PP.pauseAfterUnanswered; const circuitOpen = Number(pro.circuitUntil) > t;
    const cnt = { c2cMerge: count("c2c.merge"), c2cClosing: count("c2c.closing"), c2cContinuity: count("c2c.continuity"), c2cFollowup: count("c2c.followup"), c2cProactive: count("c2c.proactive.sent") };
    const unavailable = count("c2c.proactive.unavailable");
    const lastPcSuccess = Math.max(count("c2c.proactive.result").last || 0, cnt.c2cProactive.last || 0);
    const pcUnavailable = unavailable.n7 > 0 && unavailable.last > lastPcSuccess;
    const pcFail = count("c2c.loadFailed");
    const pcLast = Math.max(count("c2c.hint").last || 0, ...Object.values(cnt).map(c => c.last || 0));
    const loadFailed = pcFail.n7 > 0 && (!pcLast || !pcFail.last || pcFail.last >= pcLast);
    const features = {};
    for (const f of PC_FEATS) {
      const on = master && g(f).enabled === true; const c = cnt[f]; let status, detail = "";
      if (!PC_OWNER) { status = "pending"; detail = "未配置 HOSINO_OWNER_OPENID，无法核对私聊对象及退出状态"; }
      else if (!P.pcInstalled) status = "pending"; else if (!on) status = "off";
      else if (loadFailed) { status = "blocked"; detail = "私聊模块最近一次加载失败，尚未看到恢复记录"; }
      else if (invalid) { status = "unknown"; detail = "私聊状态或退出记录读取异常"; }
      else if (f === "c2cTyping") { status = "active"; detail = "这项只有开关状态，网关没有单独的触发回执"; }
      else if (f === "c2cProactive" && excluded.has("proactive")) { status = "blocked"; detail = "已经单独退出主动搭话"; }
      else if (f === "c2cProactive" && PP.dailyCap === 0) { status = "blocked"; detail = "每日主动消息上限为 0"; }
      else if (f === "c2cProactive" && (paused || circuitOpen)) { status = "blocked"; detail = circuitOpen ? `QQ 连续拒发，${sgText(Number(pro.circuitUntil))}前暂停` : `连着 ${pro.unanswered} 次没回，已暂停`; }
      else if (f === "c2cFollowup" && excluded.has("followup")) { status = "blocked"; detail = "已经单独退出追问，不会生成追问提示"; }
      else if (f === "c2cFollowup" && h.followup?.perPersonDailyCap === 0) { status = "blocked"; detail = "每天的追问上限为 0"; }
      else if (f === "c2cFollowup" && h.followup?.enabled !== true) { status = "blocked"; detail = "上面的「追问近况」没开，私聊里没有可问的事"; }
      else if (tech && ["c2cContinuity", "c2cFollowup", "c2cProactive"].includes(f)) { status = "blocked"; detail = "技术模式期间暂停"; }
      else if (f === "c2cProactive" && pcUnavailable) { status = "unknown"; detail = "最近记录到私聊心跳接口不可用，尚未看到恢复记录"; }
      else if (!logSource.complete) { status = "unknown"; detail = "日志缺失、过期或未读完，触发情况暂未确认"; }
      else status = fresh(c, Number(h.updatedAt) || 0) ? "active" : "idle";
      if (status === "off" && !optedOut && g(f).enabled === true) detail = h.enabled !== true ? "拟人化总开关未开" : "私聊陪伴总开关未开";
      if (status === "off" && optedOut) detail = "管理员在退出名单里（「别拟人」或控制台退出），私聊各项都不跑";
      if (!detail && f === "c2cMerge" && c?.n7) detail = `近 7 天合并了 ${c.n7} 次`;
      if (!detail && f === "c2cClosing" && c?.n7) detail = `近 7 天少回了 ${c.n7} 句收尾`;
      if (!detail && f === "c2cProactive" && on && pro.lastCheck?.why) {
        const why = pro.lastCheck.why;
        const known = { ...PC_WHY, runtime_unavailable:"心跳入口不可用", unconfirmed:"送达待核对", rejected:"未获准", failed:"执行失败", silent:"这次选择保持安静", timeout:"执行超时", aborted:"回合已取消", delivered:"平台已确认发送", completed:"执行完成", pending:"等待执行", config_changed:"设置已变更", target_unavailable:"会话暂不可用", busy:"忙碌中" };
        const status=pro.hbStatus;
        const fresh=status?.version===1 && Number.isSafeInteger(status.checkedAt) && status.checkedAt===pro.lastCheck.at && status.checkedAt<=t+2000 &&
          t-status.checkedAt<=Math.max(12,PP.checkEveryMin+6)*60e3 && status.reason===why && status.available===true;
        if(fresh){
          const verdict=receipt(status);
          known.interval="距上次发送还没到最短间隔";
          known.delivered=verdict===true?"平台已确认发送":"送达未确认";
          known.completed=verdict===true?"平台已确认发送":verdict===false?"已执行，未发出":"发送结果待核对";
          known.failed=status.platformAttempted===false?"失败，未提交给 QQ":"执行失败";
          detail="上次检查 · "+(Object.hasOwn(known,why)?known[why]:"原因未确认");
        }else detail="等待新的私聊检查记录";
      }
      const text = f === "c2cTyping" && status === "active" ? "开关已开" :
        status === "idle" && c?.n7 ? "保存后暂无触发记录" : TXT[status];
      features[f] = { status, text: PC_OWNER ? text : "未配置私聊对象", n7d: PC_OWNER && c ? showCount(c.n7) : null, last: PC_OWNER && c ? sgText(c.last) : null, detail };
    }
    const rs = PC_OWNER ? rdJ(path.join(funDir, "c2c-resume.json")) : null; const resumePending = !!(rs && Number(rs.requestedAt) > (Number(pro.resumedAt) || 0));
    const fails = Array.isArray(pro.fails) ? pro.fails.filter((x) => t - x < 10 * 60e3).length : 0;
    return {
      ownerConfigured: !!PC_OWNER, installed: !!P.pcInstalled, loadFailed, techUntil: tech && !loadFailed ? sgText(Number(ps.techUntil)) : null, features,
      optedOut: PC_OWNER ? !!optedOut : null,
      proactive: { optedOut: PC_OWNER ? excluded.has("proactive") : null, exitKnown: !!PC_OWNER && !invalid,
        unavailable7d: PC_OWNER ? showCount(unavailable.n7) : null, lastUnavailableAt: PC_OWNER ? unavailable.last || null : null,
        unanswered: pro.unanswered || 0, paused, resumePending, lastSentAt: sgText(Number(pro.lastSentAt) || 0), todayCount: (pro.days || {})[day] || 0,
        circuit: { open: circuitOpen, until: circuitOpen ? sgText(Number(pro.circuitUntil)) : null,
          untilMs: circuitOpen && Number.isSafeInteger(pro.circuitUntil) ? pro.circuitUntil : null, recentFailures: fails },
        nextCheckAt: Number.isSafeInteger(pro.lastCheck?.at) && pro.lastCheck.at<=t+2000 && pro.lastCheck.at+PP.checkEveryMin*60e3>t && !pcUnavailable && P.pcInstalled && !invalid && !loadFailed && master && PP.dailyCap !== 0 && !excluded.has("proactive") && g("c2cProactive").enabled === true ? sgText(Number(pro.lastCheck.at) + PP.checkEveryMin * 60e3) : null },
      errors7d: PC_OWNER ? showCount(count("c2c.error").n7 + count("c2c.loadFailed").n7 + unavailable.n7) : null,
    };
  }
  return { scan, view, viewAsync, classify, ownerConfigured: !!PC_OWNER, _state: () => S };
}

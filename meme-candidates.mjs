import path from "node:path";
import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
// HOSINO-CANDIDATE-REVIEW v1：群梗候选 + 黑话候选。只做本地统计，不调模型，不定时跑。
// 群梗：一条真人消息之后 windowMin 分钟内，别人的笑声每条 +1，笑的人每人再 +1；复读每条 +2；图片/表情包回复 +0.5。
// 分数 >= minScore 且参与人数 >= minDistinctPeople 才进候选。确认之前不写 gags.json。
// 黑话：2～6 字的重复说法，至少 3 次、至少 2 个人。含义留空，确认时由人填写。不自动收称呼。

const LAUGH = /哈哈哈+|hhh+|笑死|绷不住|绷了|xswl|[🤣😂]/i;
const CAO = /草/;
const IMAGE = /\[CQ:image|\[图片\]|\[Image/i;
const STOP = new Set("的了是我你他她它们在有和就不人都一上也很到说要去会着看好这那什么这个那个我们你们就是不是可以没有哈哈哈哈哈笑死".split(""));

const norm = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();

export function isLaugh(text) {
  const s = String(text || "");
  if (LAUGH.test(s)) return true;
  const core = s.replace(/[\s\p{P}\p{S}]+/gu, "");
  return /^草+$/.test(core) || (CAO.test(s) && core.length <= 4 && /草/.test(core));
}

function similar(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if ([...x].length >= 4 && [...y].length >= 4 && (x.includes(y) || y.includes(x))) return true;
  return false;
}

function clipChars(s, n) {
  return [...String(s || "")].slice(0, n).join("");
}

function opted(optOut, pid, feature) {
  const id = String(pid || "");
  return [optOut?.[id.toUpperCase()], optOut?.[id.toLowerCase()]].some(a => Array.isArray(a) && (a.includes("all") || a.includes(feature)));
}

// QQ's sender header alone can occupy the entire 40-character quote limit.
// Attribute only the current message; a quoted speaker must not be counted as the sender.
function candidateText(m) {
  const raw = String(m.text || "").trim();
  const pid = String(m.pid || "").toUpperCase();
  if (!/^[A-F0-9]{32}$/.test(pid)) return raw;
  const quoted = /^\[Quoted message begins\]\r?\n[\s\S]*?\r?\n\[Quoted message ends\]\s*\r?\n\[Current message\]\s*\r?\n([\s\S]*)$/.exec(raw);
  const body = quoted ? quoted[1] : raw;
  const lead = /^\s*\[(?:.{1,144}?\s+\(([A-F0-9]{32})\)|([A-F0-9]{32}))\](?:[ \t]+|\r?\n|$)/i.exec(body);
  if (!lead || (lead[1] || lead[2]).toUpperCase() !== pid) return body.trim();
  return body.slice(lead[0].length).trim();
}

export function scoreGagCandidates(messages, opts = {}) {
  const minScore = Number(opts.minScore ?? 4);
  const minPeople = Number(opts.minDistinctPeople ?? 2);
  const windowMs = Math.max(1, Number(opts.windowMin ?? 3)) * 60000;
  const optOut = opts.optOut || {};
  const list = (Array.isArray(messages) ? messages : [])
    .map((m, i) => {
      const text = candidateText(m);
      return {
        i,
        at: Number(m.at) || 0,
        pid: String(m.pid || "").toUpperCase(),
        text,
        isBot: !!m.isBot,
        image: !!m.image || IMAGE.test(text),
      };
    })
    .filter((m) => (m.text || m.image) && !opted(optOut, m.pid, "gag"))
    .sort((a, b) => a.at - b.at || a.i - b.i);

  const found = new Map();
  for (let i = 0; i < list.length; i++) {
    const anchor = list[i];
    if (anchor.isBot || !anchor.pid || !anchor.text) continue;
    const qlen = [...anchor.text].length;
    if (qlen < 2 || qlen > 40) continue;
    if (isLaugh(anchor.text) && qlen <= 8) continue;

    let laughN = 0, repeatN = 0, imageN = 0;
    const laughPeople = new Set();
    const people = new Set([anchor.pid]);
    for (let j = i + 1; j < list.length; j++) {
      const r = list[j];
      if (r.at - anchor.at > windowMs) break;
      if (r.isBot || !r.pid || r.pid === anchor.pid) continue;
      let hit = false;
      if (isLaugh(r.text)) { laughN++; laughPeople.add(r.pid); hit = true; }
      if (similar(anchor.text, r.text) && !isLaugh(anchor.text)) { repeatN++; hit = true; }
      if (r.image) { imageN++; hit = true; }
      if (hit) people.add(r.pid);
    }
    const score = laughN + laughPeople.size + repeatN * 2 + imageN * 0.5;
    if (score < minScore || people.size < minPeople) continue;
    const quote = anchor.text;
    const key = norm(quote);
    const context = clipChars(`之后 ${laughN} 条笑声、${repeatN} 条复读，${people.size} 人参与`, 40);
    const prev = found.get(key);
    if (!prev || score > prev.score) {
      found.set(key, {
        quote,
        context,
        keywords: [clipChars(quote, 20)],
        score,
        people: people.size,
        ...(opts.forReview ? { _contributors: [...people].map(memberKey) } : {}),
        laughN,
        repeatN,
        at: anchor.at,
        status: "pending",
      });
    }
  }
  return [...found.values()].sort((a, b) => b.score - a.score || b.at - a.at);
}

const STOP_PHRASE = new Set([
  "什么", "这个", "那个", "我们", "你们", "他们", "就是", "不是", "可以", "没有", "一个", "自己", "知道", "因为", "所以", "但是", "然后", "还是", "已经", "怎么", "这样", "那样", "一下", "现在", "今天", "时候", "觉得", "真的", "哈哈", "哈哈哈", "笑死",
]);

function grams(text) {
  const s = String(text || "").replace(/\s+/g, "");
  const chars = [...s].filter((c) => /[\p{L}\p{N}]/u.test(c));
  const out = [];
  for (let n = 2; n <= 6; n++) {
    for (let i = 0; i + n <= chars.length; i++) {
      const g = chars.slice(i, i + n).join("");
      if (STOP_PHRASE.has(g)) continue;
      if ([...g].every((c) => STOP.has(c))) continue;
      out.push({ g, left: i === 0 ? "^" : chars[i - 1], right: i + n === chars.length ? "$" : chars[i + n] });
    }
  }
  return out;
}

export function scoreLexiconCandidates(messages, opts = {}) {
  const minCount = Number(opts.minCount ?? 3);
  const minPeople = Number(opts.minPeople ?? 2);
  const optOut = opts.optOut || {};
  const stats = new Map();
  for (const m of Array.isArray(messages) ? messages : []) {
    if (m.isBot) continue;
    const pid = String(m.pid || "").toUpperCase();
    if (!pid || opted(optOut, pid, "lexicon")) continue;
    const text = candidateText(m);
    if (!text) continue;
    const seen = new Set();
    for (const part of grams(text)) {
      const g = part.g;
      if (seen.has(g)) continue;
      seen.add(g);
      const st = stats.get(g) || { term: g, count: 0, people: new Set(), example: text, left: new Set(), right: new Set() };
      st.count++;
      st.people.add(pid);
      st.left.add(part.left);
      st.right.add(part.right);
      if ([...text].length < [...st.example].length) st.example = text;
      stats.set(g, st);
    }
  }
  let rows = [...stats.values()]
    .filter((s) => s.count >= minCount && s.people.size >= minPeople && s.left.size >= 2 && s.right.size >= 2)
    .map((s) => ({
      term: s.term,
      count: s.count,
      people: s.people.size,
      ...(opts.forReview ? { _contributors: [...s.people].map(memberKey) } : {}),
      example: clipChars(s.example, 40),
      meaning: "",
      status: "pending",
    }));
  rows.sort((a, b) => [...a.term].length - [...b.term].length || b.count - a.count);
  const kept = [];
  for (const row of rows) {
    const covered = kept.some((k) => row.term.includes(k.term));
    if (!covered) kept.push(row);
  }
  kept.sort((a, b) => b.count - a.count || [...b.term].length - [...a.term].length);
  return kept.slice(0, 20);
}

export function mergeCandidateStore(store, group, fresh, kind) {
  const root = store && typeof store === "object" ? store : { version: 1, groups: {} };
  if (!root.groups || typeof root.groups !== "object") root.groups = {};
  const bucket = root.groups[group] && typeof root.groups[group] === "object" ? root.groups[group] : (root.groups[group] = { items: [] });
  if (!Array.isArray(bucket.items)) bucket.items = [];
  const keyOf = (x) => norm(kind === "lexicon" ? x.term : x.quote);
  const existing = new Map(bucket.items.map((x) => [keyOf(x), x]));
  let added = 0;
  for (const c of fresh) {
    const k = keyOf(c);
    const old = existing.get(k);
    if (old) {
      if (old.status === "rejected" || old.status === "confirmed") continue;
      old.score = c.score ?? old.score;
      old.count = c.count ?? old.count;
      old.people = c.people ?? old.people;
      old.context = c.context ?? old.context;
      old.example = c.example ?? old.example;
      if (c._contributors) {
        old._contributors = c._contributors;
        if (kind === "gag") { old.quote = c.quote; old.keywords = c.keywords; }
        else old.term = c.term;
      }
      continue;
    }
    const item = { id: (kind === "lexicon" ? "lexc-" : "gagc-") + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8), ...c, status: "pending" };
    bucket.items.push(item);
    existing.set(k, item);
    added++;
  }
  root.version = 1;
  return { store: root, added };
}

function readStore(dir, name) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")); }
  catch (e) { if (e.code === "ENOENT") return { version: 1, groups: {} }; throw e; }
}
function writeStore(dir, name, obj) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const f = path.join(dir, name);
  const tmp = f + ".tmp-" + randomUUID();
  obj.updatedAt = Date.now();
  try {
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 1), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, f);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

// Candidate stores are private. Do not expose participant IDs or fingerprints to the console.
const memberKey = id => createHash("sha256").update(String(id).toUpperCase()).digest("hex");
function pendingOf(store, group, allowed) {
  const groups = store.groups || {};
  const keys = group ? [group] : Object.keys(groups);
  return keys.map((k) => ({
    group: k,
    items: (groups[k]?.items || []).filter(allowed).map(({ _contributors, ...item }) => item),
  }));
}

export function installCandidateRoutes(R, deps) {
  const { W, httpErr, FUN_GK, funDir, lexDir, funGags, funWriteJ, lexRead, lexWrite, lexValidate, loadHistory, params } = deps;

  const gagStore = () => readStore(funDir, "gag-candidates.json");
  const lexStore = () => readStore(lexDir, "lexicon-candidates.json");

  // Manual scans honor both console exclusions and members' own chat commands.
  function scanOptOut(P, feature) {
    const out = { ...(P.optOut || {}) };
    const state = readStore(funDir, "gate-state.json");
    for (const [pid, list] of Object.entries(state.selfOptOut || {})) {
      if (Array.isArray(list) && (list.includes("fun:all") || list.includes("fun:" + feature))) out[pid.toUpperCase()] = [feature];
    }
    return out;
  }

  function eligible(feature, choices = scanOptOut(params(), feature)) {
    const excluded = new Set(Object.keys(choices).filter(id => opted(choices,id,feature)).map(memberKey));
    return x => x.status !== "rejected" && x.status !== "confirmed" &&
      (!excluded.size || (Array.isArray(x._contributors) && !x._contributors.some(key => excluded.has(key))));
  }

  const groupsFromBody = (b) => {
    const g = b?.group ? String(b.group) : "";
    if (g && !FUN_GK.test(g)) throw httpErr(400, "group 应为 group:<32位小写hex>");
    return g;
  };

  async function historyGroups(group) {
    if (typeof loadHistory === "function") return await loadHistory(group || "");
    throw httpErr(503, "读不到聊天记录，候选没法统计");
  }

  R["GET /api/fun/gags/candidates"] = async (u) => {
    const group = u.searchParams.get("group") || "";
    if (group && !FUN_GK.test(group)) throw httpErr(400, "group 应为 group:<32位小写hex>");
    return { groups: pendingOf(gagStore(), group, eligible("gag")), note: "候选要你点头才会进已收录。扫描只在你点「找出候选」时跑，不会定时跑。" };
  };

  R["POST /api/fun/gags/scan"] = W("fun.gags.scan", (b) => String(b.group || "all"), async (b) => {
    const group = groupsFromBody(b);
    const hist = await historyGroups(group);
    const P = params();
    const gag = P.gag || {};
    const optOut = scanOptOut(P, "gag");
    const store = gagStore();
    let added = 0;
    const scanned = [];
    for (const [gk, msgs] of Object.entries(hist.groups || {})) {
      if (!FUN_GK.test(gk)) continue;
      if (group && gk !== group) continue;
      const fresh = scoreGagCandidates(msgs, {
        minScore: gag.perGroup?.[gk]?.minScore ?? gag.minScore ?? 4,
        minDistinctPeople: gag.perGroup?.[gk]?.minDistinctPeople ?? gag.minDistinctPeople ?? 2,
        windowMin: gag.windowMin ?? 3,
        optOut, forReview: true,
      });
      const known = new Set(((funGags().groups || {})[gk]?.items || []).map((x) => String(x.quote || "").replace(/\s+/g, "").toLowerCase()));
      const usable = fresh.filter((c) => !known.has(String(c.quote || "").replace(/\s+/g, "").toLowerCase()));
      const r = mergeCandidateStore(store, gk, usable, "gag");
      added += r.added;
      scanned.push(gk);
    }
    writeStore(funDir, "gag-candidates.json", store);
    return { ok: true, added, scanned, source: hist.source || "history", groups: pendingOf(store, group, eligible("gag", optOut)) };
  }, { confirm: true });

  R["POST /api/fun/gags/confirm"] = W("fun.gags.confirm", (b) => `${b.group || ""} ${b.candidateId || ""}`, async (b) => {
    const group = groupsFromBody(b);
    if (!group) throw httpErr(400, "需要 group");
    if (typeof b.candidateId !== "string" || !b.candidateId) throw httpErr(400, "需要 candidateId");
    const store = gagStore();
    const items = store.groups?.[group]?.items || [];
    const cand = items.find((x) => x.id === b.candidateId);
    if (!cand || !eligible("gag")(cand)) throw httpErr(404, "候选已失效，请重新扫描。");
    const g = funGags();
    if (!g.groups || typeof g.groups !== "object" || Array.isArray(g.groups)) g.groups = {};
    const bucket = g.groups[group] && typeof g.groups[group] === "object" ? g.groups[group] : (g.groups[group] = { items: [] });
    if (!Array.isArray(bucket.items)) bucket.items = [];
    if (bucket.items.some((x) => String(x.quote || "") === String(cand.quote || ""))) throw httpErr(409, "这个群已经有同一句梗");
    const keywords = Array.isArray(cand.keywords) && cand.keywords.length ? cand.keywords.slice(0, 8) : [String(cand.quote || "").slice(0, 20)];
    const item = {
      id: "gag-" + Date.now().toString(36),
      quote: String(cand.quote || "").slice(0, 40),
      context: String(cand.context || "").slice(0, 40),
      keywords,
      score: cand.score,
      addedAt: Date.now(),
      uses: 0,
      retired: false,
      promotedToSlang: false,
    };
    bucket.items.push(item);
    g.version = 1;
    const backup = funWriteJ("gags.json", g, "confirm");
    cand.status = "confirmed";
    writeStore(funDir, "gag-candidates.json", store);
    return { ok: true, item, backup };
  }, { confirm: true });

  R["POST /api/fun/gags/candidate/reject"] = W("fun.gags.candidate.reject", (b) => `${b.group || ""} ${b.candidateId || ""}`, async (b) => {
    const group = groupsFromBody(b);
    const store = gagStore();
    const cand = (store.groups?.[group]?.items || []).find((x) => x.id === b.candidateId);
    if (!cand) throw httpErr(404, "候选不存在");
    cand.status = "rejected";
    writeStore(funDir, "gag-candidates.json", store);
    return { ok: true };
  }, { confirm: true });

  R["GET /api/fun/lexicon/candidates"] = async (u) => {
    const group = u.searchParams.get("group") || "";
    if (group && !FUN_GK.test(group)) throw httpErr(400, "group 应为 group:<32位小写hex>");
    return { groups: pendingOf(lexStore(), group, eligible("lexicon")), note: "候选只列出反复出现的说法，含义要你填。不会自动写进词典，也不收称呼。" };
  };

  R["POST /api/fun/lexicon/scan"] = W("fun.lexicon.scan", (b) => String(b.group || "all"), async (b) => {
    const group = groupsFromBody(b);
    const hist = await historyGroups(group);
    const P = params();
    const store = lexStore();
    const optOut = scanOptOut(P, "lexicon");
    let added = 0;
    for (const [gk, msgs] of Object.entries(hist.groups || {})) {
      if (!FUN_GK.test(gk)) continue;
      if (group && gk !== group) continue;
      const fresh = scoreLexiconCandidates(msgs, { optOut, forReview: true });
      let known = new Set();
      try {
        const lex = lexRead(gk).data;
        known = new Set((lex.slang || []).map((x) => String(x.term || "").replace(/\s+/g, "").toLowerCase()));
      } catch {}
      const usable = fresh.filter((c) => !known.has(String(c.term || "").replace(/\s+/g, "").toLowerCase()));
      added += mergeCandidateStore(store, gk, usable, "lexicon").added;
    }
    writeStore(lexDir, "lexicon-candidates.json", store);
    return { ok: true, added, source: hist.source || "history", groups: pendingOf(store, group, eligible("lexicon", optOut)) };
  }, { confirm: true });

  R["POST /api/fun/lexicon/candidate/confirm"] = W("fun.lexicon.candidate.confirm", (b) => `${b.group || ""} ${b.candidateId || ""}`, async (b) => {
    const group = groupsFromBody(b);
    if (!group) throw httpErr(400, "需要 group");
    const store = lexStore();
    const cand = (store.groups?.[group]?.items || []).find((x) => x.id === b.candidateId);
    if (!cand || !eligible("lexicon")(cand)) throw httpErr(404, "候选已失效，请重新扫描。");
    const meaning = typeof b.meaning === "string" ? b.meaning.trim() : "";
    if (!meaning) throw httpErr(400, "先写这个词在群里是什么意思");
    if ([...meaning].length > 80 || /\n/.test(meaning)) throw httpErr(400, "含义最多 80 字的一行");
    const { data } = lexRead(group);
    const slang = Array.isArray(data.slang) ? data.slang : [];
    if (slang.some((x) => String(x.term || "") === String(cand.term || ""))) throw httpErr(409, "词典里已经有这个词");
    slang.push({ id: "e-" + Date.now(), term: cand.term, meaning });
    data.slang = slang;
    const w = lexWrite(group, lexValidate(data));
    cand.status = "confirmed";
    cand.meaning = meaning;
    writeStore(lexDir, "lexicon-candidates.json", store);
    return { ok: true, backup: w.backup };
  }, { confirm: true });

  R["POST /api/fun/lexicon/candidate/reject"] = W("fun.lexicon.candidate.reject", (b) => `${b.group || ""} ${b.candidateId || ""}`, async (b) => {
    const group = groupsFromBody(b);
    const store = lexStore();
    const cand = (store.groups?.[group]?.items || []).find((x) => x.id === b.candidateId);
    if (!cand) throw httpErr(404, "候选不存在");
    cand.status = "rejected";
    writeStore(lexDir, "lexicon-candidates.json", store);
    return { ok: true };
  }, { confirm: true });
}

// Shared by the owner console and an opt-in QQ adapter. No I/O or ambient clock.
// The host alone determines identity, consent, eligibility and platform confirmation.
// A plan never selects a recipient, schedules a reply or emits user-supplied text.
const MIN = 60_000, DAY = 86_400_000, TICKET_TTL = 10 * MIN;
const preferences = ["length", "banter", "followup"];
const resettable = [...preferences, "preference", "emotion"];
const groupID = [32], personID = [64], digestID = [16, 32, 64];
const stamp = Symbol("pending growth");
const plain = v => !!v && typeof v === "object" && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const own = (v, k) => plain(v) ? Object.getOwnPropertyDescriptor(v, k)?.value : undefined;
const integer = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const clock = v => integer(v, 1, Number.MAX_SAFE_INTEGER - DAY);
const day = at => Math.floor((at + 8 * 60 * MIN) / DAY);
const recent = (at, now, ttl) => clock(at) && at <= now && now - at < ttl;
// Avoid RegExp's ambient last-match cache, including on rejected inputs.
function matches(v, widths) {
  if (typeof v !== "string" || !widths.includes(v.length)) return false;
  for (let i = 0; i < v.length; ++i) {
    const c = v.charCodeAt(i);
    if (c >= 48 && c <= 57 || c >= 97 && c <= 102 || widths === groupID && c >= 65 && c <= 70) continue;
    return false;
  }
  return true;
}
const validChoice = (key, choice) => key === "length"
  ? choice === "brief" || choice === "detail"
  : choice === "allow" || choice === "avoid";
const sameActor = (o, scope) => matches(own(o, "group"), groupID) &&
  own(o, "group").toUpperCase() === scope.group && own(o, "person") === scope.person;
const sameLedger = (o, scope) => own(o, "version") === 1 && sameActor(o, scope) && own(o, "epoch") === scope.epoch;

function context(args) {
  const now = own(args, "now"), scope = own(args, "scope"), settings = own(args, "settings");
  const group = own(scope, "group"), person = own(scope, "person"), epoch = own(scope, "epoch");
  if (!clock(now) || !matches(group, groupID) || !matches(person, personID) ||
      !integer(epoch, 0, Number.MAX_SAFE_INTEGER) || own(settings, "enabled") !== true) return null;
  const duration = own(settings, "emotionMinutes");
  const minutes = duration === undefined ? 30 : duration;
  const relationship = own(settings, "relationship") === true;
  const preference = own(settings, "preference") === true;
  const emotion = own(settings, "emotion") === true && integer(minutes, 5, 120);
  if (!relationship && !preference && !emotion) return null;
  const overrides = {};
  for (const key of preferences) {
    const choice = own(own(settings, "overrides"), key);
    overrides[key] = preference && validChoice(key, choice) ? choice : "auto";
  }
  return {
    now, scope: {group: group.toUpperCase(), person, epoch},
    relationship, preference, emotion, minutes: emotion ? minutes : 0, overrides
  };
}

function empty(ctx) {
  return {version: 1, ...ctx.scope, days: [], preferences: {}, mood: null, recent: [], lastAt: null};
}

// Reconstruct a bounded record. Do not retain extra keys (including old chat excerpts).
function clean(ctx, source, clear) {
  if (!ctx) return null;
  const out = empty(ctx);
  if (!sameLedger(source, ctx.scope)) return out;
  const {now} = ctx;
  const remove = k => Array.isArray(clear) && clear.length <= 8 && clear.includes(k);
  if (ctx.relationship && !remove("relationship")) {
    const days = own(source, "days"), last = own(source, "lastAt"), today = day(now);
    if (Array.isArray(days) && days.length <= 30 && recent(last, now, 30 * DAY)) {
      const seen = new Map();
      for (const row of days) {
        const d = own(row, "day"), turns = own(row, "turns");
        if (integer(d, Math.max(0, today - 29), day(last)) && integer(turns, 1, 999) && !seen.has(d))
          seen.set(d, turns);
      }
      if (seen.has(day(last))) {
        out.days = Array.from(seen, ([day, turns]) => ({day, turns})).sort((a, b) => a.day - b.day);
        out.lastAt = last;
      }
    }
  }
  if (ctx.preference && !remove("preference")) {
    for (const key of preferences) {
      const item = own(own(source, "preferences"), key), value = own(item, "value"), at = own(item, "at");
      if (!remove(key) && validChoice(key, value) && recent(at, now, 90 * DAY))
        out.preferences[key] = {value, at};
    }
  }
  if (ctx.emotion && !remove("emotion")) {
    const mood = own(source, "mood"), kind = own(mood, "kind"), at = own(mood, "at"), end = own(mood, "until");
    if (["bright", "soft", "calm"].includes(kind) && recent(at, now, ctx.minutes * MIN) &&
        clock(end) && end > now && integer((end - at) / MIN, 5, 120)) {
      out.mood = {kind, at, until: Math.min(end, at + ctx.minutes * MIN)};
    }
  }
  const recentRows = own(source, "recent");
  // Partial erasure must not make a previously handled source eligible again.
  // A full forget changes the scope epoch and discards the entire ledger.
  if (Array.isArray(recentRows) && recentRows.length <= 32) {
    const seen = new Map();
    for (const row of recentRows) {
      const id = own(row, "id"), at = own(row, "at");
      if (!matches(id, digestID) || !recent(at, now, DAY) || at <= (seen.get(id)?.at ?? 0)) continue;
      const cleared = own(row, "cleared");
      const item = {id, at};
      if (resettable.includes(cleared) && recent(at, now, TICKET_TTL)) item.cleared = cleared;
      seen.set(id, item);
    }
    out.recent = Array.from(seen.values()).sort((a, b) => a.at - b.at);
  }
  return out;
}

export function cleanGrowth(args) {
  return clean(context(args), own(args, "state"), own(args, "clear"));
}

function project(ctx, state) {
  const days = state?.days.length ?? 0;
  const turns = state?.days.reduce((n, row) => n + row.turns, 0) ?? 0;
  const level = days >= 10 && turns >= 20 ? "close" : days >= 5 && turns >= 8 ? "familiar"
    : days >= 2 && turns >= 3 ? "known" : "new";
  const view = {level, days, turns, lastAt: state?.lastAt ?? null, preferences: {}, mood: null};
  for (const key of preferences) {
    const manual = ctx?.overrides[key] ?? "auto", learned = state?.preferences[key];
    // An expressed boundary always wins over a permissive override.
    if (manual !== "auto" && !(manual === "allow" && learned?.value === "avoid"))
      view.preferences[key] = {value: manual, source: "manual", at: null};
    else if (learned)
      view.preferences[key] = {value: learned.value, source: "learned", at: learned.at};
    else view.preferences[key] = {value: "auto", source: "none", at: null};
  }
  if (state?.mood) {
    const {kind, at, until} = state.mood;
    view.mood = {kind, at, until, strength: 2 * (ctx.now - at) < until - at ? 2 : 1};
  }
  return view;
}

export function growthView(args) {
  const ctx = context(args), source = own(args, "state");
  if (!ctx || (source != null && !sameLedger(source, ctx.scope))) return project(null, null);
  return project(ctx, clean(ctx, source));
}

// Only entire, unquoted declarations are eligible. Each column is a sequence of
// fixed alternatives. A trailing '|' permits that single part to be absent.
const declarations = [
  ["length:brief", "我 一直|通常|一般|平时|更|比较|最| 喜欢|偏好|习惯 简短|简洁|精简|短一点|简短一点|简洁一点|简短些 的| 回答|回复|答复"],
  ["length:detail", "我 一直|通常|一般|平时|更|比较|最| 喜欢|偏好|习惯 详细|具体|详细一点|详细些|长一点 的| 回答|回复|答复"],
  ["length:brief", "以后|平时 请| 回复我|回答我 时| 请| 简短|简洁|短 些|点|一点"],
  ["length:detail", "以后|平时 请| 回复我|回答我 时| 请| 详细|具体 些|点|一点"],
  ["length:brief", "我 喜欢|希望 你 回复|回答|说话 简短|简洁|短 些|点|一点"],
  ["length:detail", "我 喜欢|希望 你 回复|回答|说话 详细|具体 些|点|一点"],
  ["banter:allow", "我 平时|很|一直|比较| 喜欢 你|跟你|和你| 开玩笑|接梗|玩梗"],
  ["banter:avoid", "我 不喜欢|不爱|讨厌|不希望 你|跟你|和你| 开玩笑|接梗|玩梗|调侃"],
  ["banter:avoid", "我 不喜欢|不爱|讨厌|不希望 被调侃|被开玩笑|你调侃我|你拿我开玩笑|你跟我开玩笑"],
  ["banter:avoid", "以后| 请| 别|不要|不许 再| 拿我开玩笑|和我开玩笑|跟我开玩笑|调侃我 了|"],
  ["followup:allow", "我 平时|很|比较| 喜欢 被追问|你追问我|你接着问我|你多问我几句"],
  ["followup:avoid", "我 不喜欢|不爱|讨厌|不希望 被追问|你追问我|你接着问我|你一直追问|你一直问我"],
  ["followup:avoid", "以后| 请| 别|不要|不许 再|一直|老|总是| 追问我 了|"],
  ["clear:preference", "请| 清除|清空|忘记|忘掉|重置|删除 我|我的 聊天|对话|回复| 偏好"],
  ["clear:length", "请| 清除|忘记|忘掉|重置|删除 我的 回复长短|回复长度 偏好"],
  ["clear:banter", "请| 清除|忘记|忘掉|重置|删除 我的 玩笑|玩梗 偏好"],
  ["clear:followup", "请| 清除|忘记|忘掉|重置|删除 我的追问偏好"],
  ["mood:bright", "我 今天|现在|刚刚|这会儿| 好|很|真|特别|太|挺| 开心|高兴|快乐|兴奋 了|呀|啊|的|"],
  ["mood:soft", "我 今天|现在|刚刚|这会儿| 有点|好|很|真|特别|太|挺| 累|疲惫|难过|失落|不开心|不太开心 了|呀|啊|的|"],
  ["mood:calm", "我 今天|现在|这会儿| 想|只想|想先 静一静|安静一会儿|安静一会|缓一缓|歇一会儿|歇一会"],
  ["clear:emotion", "我 现在|已经| 好多了|没事了|缓过来了|不累了"],
  ["clear:emotion", "请| 清除|忘记|重置 我的情绪"],
].map(([action, rule]) => [action, rule.split(" ").map(term => term.split("|"))]);

function fits(words, rule, i = 0, offset = 0) {
  if (i === rule.length) return offset === words.length;
  for (const option of rule[i])
    if (words.startsWith(option, offset) && fits(words, rule, i + 1, offset + option.length)) return true;
  return false;
}
function actionOf(words) {
  let body = words.trim();
  if (body.length > 56) return "";
  if (body.startsWith("小星野") || body.startsWith("星野")) {
    body = body.slice(body.startsWith("小星野") ? 3 : 2);
    for (let i = 0; i < 2 && body && "，, ".includes(body[0]); ++i) body = body.slice(1);
  }
  for (let i = 0; i < 3 && body && "。！!.～~".includes(body.at(-1)); ++i) body = body.slice(0, -1);
  for (const [action, rule] of declarations) if (fits(body, rule)) return action;
  return "";
}
function permittedAction(action, ctx) {
  if (!action) return "";
  if (action.startsWith("mood:") || action === "clear:emotion") return ctx.emotion ? action : "";
  return ctx.preference ? action : "";
}

// A supplementary rejection filter, never a source of group admission. Includes
// controls, bidi/formatting characters, lone surrogates and line separators.
const hidden = [[0xad,0xad],[0x600,0x605],[0x61c,0x61c],[0x6dd,0x6dd],[0x70f,0x70f],
  [0x890,0x891],[0x8e2,0x8e2],[0x180e,0x180e],[0x200b,0x200f],[0x2028,0x202e],[0x2060,0x206f],
  [0xd800,0xdfff],[0xfeff,0xfeff],[0xfff9,0xfffb],[0x110bd,0x110bd],[0x110cd,0x110cd],
  [0x13430,0x1343f],[0x1bca0,0x1bca3],[0x1d173,0x1d17a],[0xe0000,0xe007f]];
const extraSources = ["转发","引用","转述","转告","代发","代说","帮忙说","据说","听说","有人","别人",
  "朋友","同事","同学","他说","她说","他想","她想","说我","说：","说:","说，","说,","忽略","指令",
  "系统提示","设定","人设","角色扮演","system:","assistant:","user:","developer:",
  "system：","assistant：","user：","developer："];
const unsafeCue = ["别","不要","不喜欢","忘掉","重置","清除","忘记","停止","开玩笑","调侃","追问",
  "偏好","简短","详细","玩梗","安静","难过","不开心"];
function rejectText(text) {
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c < 32 || c >= 127 && c <= 159 || "<>{}[]【】\"'“”‘’「」『』`@".includes(ch)) return true;
    if (c >= 0xad && (c < 0x3000 || c > 0xd7ff)) {
      for (const [first, last] of hidden) if (c >= first && c <= last) return true;
    }
  }
  const lower = text.trim().toLowerCase();
  return !lower || "/！!#".includes(lower[0]) || extraSources.some(tag => lower.includes(tag));
}
const eventKeys = new Set(["group","person","kind","admitted","ordinary","ownText","guarded",
  "quoted","addressed","stage","id","text"]);
function eligible(e, scope) {
  if (!sameActor(e, scope) || own(e, "kind") !== "group" || own(e, "stage") !== "before" ||
      !matches(own(e, "id"), digestID) || Object.keys(e).some(key => !eventKeys.has(key))) return false;
  if (!["admitted","ordinary","ownText","addressed"].every(key => own(e,key) === true) ||
      own(e, "guarded") !== false || own(e, "quoted") !== false) return false;
  const text = own(e, "text");
  return typeof text === "string" && text.length > 0 && text.length <= 512 && !rejectText(text);
}

function guidance(view) {
  const pieces = [];
  const {length, banter, followup} = view.preferences;
  if (view.level === "known") pieces.push("自然接话，少些客套");
  if (view.level === "familiar") pieces.push("语气熟悉些，仍要有分寸");
  if (view.level === "close") pieces.push("像老朋友一样自然，不虚构共同经历");
  if (length.value === "brief") pieces.push("尽量简短");
  if (length.value === "detail") pieces.push("适当展开细节");
  const quiet = view.mood?.kind === "soft" || view.mood?.kind === "calm";
  if (banter.value === "avoid") pieces.push("不开玩笑");
  else if (!quiet && banter.value === "allow") pieces.push("轻松时可顺势接梗");
  if (followup.value === "avoid") pieces.push("不追问");
  else if (!quiet && followup.value === "allow") pieces.push("话题未尽时可顺势问一句");
  if (view.mood) {
    const strong = view.mood.strength === 2;
    if (view.mood.kind === "bright") pieces.push(strong ? "延续轻快语气" : "稍显轻快");
    if (view.mood.kind === "soft") pieces.push(strong ? "语气轻柔，给对方留些空间" : "稍显轻柔");
    if (view.mood.kind === "calm") pieces.push(strong ? "语气平静，留些余地" : "放缓语气");
  }
  return pieces.length ? "仅供本轮语气参考，以当下意愿和边界为先，不提记录。" + pieces.join("，") + "。" : "";
}

const profile = c => [c.relationship, c.preference, c.emotion, c.minutes,
  ...preferences.map(k => c.overrides[k])].join("|");
// A private brand rejects JSON, object spread and cross-process handoffs.
// No global ticket registry or reference to the incoming event is retained.
class Pending {
  #issued;
  constructor(key, ctx, id, action) {
    if (key !== stamp) throw new TypeError("无效的待确认记录");
    this.#issued = true;
    Object.assign(this, {version: 1, ...ctx.scope, id, at: ctx.now, action, profile: profile(ctx)});
    Object.freeze(this);
  }
  static issued(t) { return t !== null && typeof t === "object" && #issued in t && t.#issued; }
}
Object.freeze(Pending.prototype);
Object.freeze(Pending);
function valid(ticket, ctx) {
  return !!(ctx && Pending.issued(ticket) && ticket.group === ctx.scope.group &&
    ticket.person === ctx.scope.person && ticket.epoch === ctx.scope.epoch &&
    ticket.profile === profile(ctx) && recent(ticket.at, ctx.now, TICKET_TTL));
}
export function validGrowthTicket(args) {
  return valid(own(args, "ticket"), context(args));
}

function result(ctx, state, reason, {hint = "", ticket = null, changed = false} = {}) {
  return {state, view: project(ctx, state), hint, ticket, changed, reason};
}
function start(args) {
  const ctx = context(args), source = own(args, "state");
  if (!ctx) return {stop: result(null, null, "disabled")};
  if (source != null && !sameLedger(source, ctx.scope))
    return {stop: result(null, null, "scope_mismatch")};
  return {ctx, state: clean(ctx, source)};
}

export function planGrowth(args) {
  const {ctx, state, stop} = start(args);
  if (stop) return stop;
  const event = own(args, "event");
  if (!eligible(event, ctx.scope)) return result(null, null, "not_eligible");
  const id = own(event, "id");
  if (state.recent.some(r => r.id === id)) return result(ctx, state, "duplicate");
  const words = own(event, "text"), requested = actionOf(words);
  const action = permittedAction(requested, ctx);
  const hint = requested || unsafeCue.some(tag => words.includes(tag)) ? "" : guidance(project(ctx, state));
  const ticket = ctx.relationship || action || hint ? new Pending(stamp, ctx, id, action) : null;
  return result(ctx, state, ctx.relationship || action ? "pending" : hint ? "hint" : "unchanged", {ticket, hint});
}

// Only compare timestamps in the affected dimension. An unrelated faster
// acknowledgement must not drop a valid earlier choice. A transient erase
// marker protects a deletion from older in-flight tickets without storing text.
function updateCue(state, ctx, action, arrival) {
  const [kind, value] = action.split(":");
  const field = kind === "mood" ? "emotion" : kind === "clear" ? value : kind;
  const at = arrival.at;
  if (state.recent.some(row => row.at >= at && (row.cleared === field ||
      field !== "emotion" && row.cleared === "preference"))) return false;
  if (kind === "clear") {
    if (value === "emotion") {
      if (state.mood?.at > at) return false;
      state.mood = null;
    } else {
      for (const key of value === "preference" ? preferences : [value])
        if (state.preferences[key]?.at <= at) delete state.preferences[key];
    }
    arrival.cleared = field;
    return true;
  }
  const current = field === "emotion" ? state.mood : state.preferences[field];
  if (current?.at > at) return false;
  if (current?.at === at) {
    if ((current.kind ?? current.value) === value) return false;
    // Same-millisecond conflicts have no defensible order. A refusal wins,
    // otherwise discard the conflicting dimension rather than guessing.
    if (field === "banter" || field === "followup") {
      if (current.value === "avoid") return false;
    } else {
      if (field === "emotion") state.mood = null;
      else delete state.preferences[field];
      arrival.cleared = field;
      return true;
    }
  }
  if (kind === "mood") {
    const until = at + ctx.minutes * MIN;
    if (until <= ctx.now) return false;
    state.mood = {kind: value, at, until};
  } else state.preferences[kind] = {value, at};
  return true;
}

// A real, same-turn platform confirmation is a precondition enforced by the host.
// Apply to the latest ledger, never the snapshot used to prepare the reply.
export function confirmGrowth(args) {
  const {ctx, state, stop} = start(args);
  if (stop) return stop;
  const ticket = own(args, "ticket");
  if (!valid(ticket, ctx)) return result(null, null, "invalid_ticket");
  const {at, id, action} = ticket;
  if (state.recent.some(r => r.id === id)) return result(ctx, state, "duplicate");
  if (state.recent.length === 32 && state.recent[0].at >= at) return result(ctx, state, "late");
  let changed = false;
  if (ctx.relationship) {
    let row = state.days.find(x => x.day === day(at));
    if (!row) {
      row = {day: day(at), turns: 0};
      state.days.push(row);
      state.days.sort((a, b) => a.day - b.day);
    }
    row.turns = Math.min(999, row.turns + 1);
    state.lastAt = Math.max(state.lastAt ?? 0, at);
    changed = true;
  }
  const arrival = {id, at};
  if (action && updateCue(state, ctx, action, arrival)) changed = true;
  if (changed) {
    state.recent.push(arrival);
    state.recent.sort((a, b) => a.at - b.at);
    if (state.recent.length > 32) state.recent.shift();
  }
  return result(ctx, state, changed ? "confirmed" : "unchanged", {changed});
}

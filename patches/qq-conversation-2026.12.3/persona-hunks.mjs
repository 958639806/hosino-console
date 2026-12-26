// Anchored edits only. The caller verifies the complete source before any output is written.
// Preserve local identities, prompts, transport and settings from the supplied installation.
function edit(source, before, after) {
  const i = source.indexOf(before);
  if (i < 0 || source.indexOf(before, i + 1) >= 0) throw Error("Missing or ambiguous persona patch anchor");
  return source.slice(0, i) + after + source.slice(i + before.length);
}

export function updateGroup(s, legacy = false) {
  s = edit(s, `    if (c && t - c.at < 5000) return c.data;
`,
    `    // The console atomically replaces settings. Recheck file identity on the next turn.
    const setting = name === "humanlike.json" || name === "params.json" || name === "c2c-state.json" ||
      name === "gags.json" || name === "grudges.json" || name === "followups.json" || base === lexDir;
    if (!setting && c && t - c.at < 5000) return c.data;
`);
  s = edit(s, `    try { const st = fs.statSync(f); mtime = st.mtimeMs; data = c && c.mtime === mtime ? c.data : JSON.parse(fs.readFileSync(f, "utf8")); } catch { data = null; }
`,
    `    try {
      const st = fs.statSync(f);
      mtime = setting ? [st.ino, st.size, st.mtimeMs, st.ctimeMs].join(":") : st.mtimeMs;
      data = c && c.mtime === mtime ? c.data : JSON.parse(fs.readFileSync(f, "utf8"));
    } catch { data = null; }
`);
  s = edit(s, `  function cfg() { const p = rd("params.json"), h = rd("humanlike.json"); const F = merge(FUN_D, p), H = merge(HL_D, h); return { F, H, any: F.enabled === true || H.enabled === true }; }
`,
    `  function cfg() {
    const F = merge(FUN_D, rd("params.json")), H = merge(HL_D, rd("humanlike.json"));
    const any = F.enabled === true || H.enabled === true;
    // This window belongs to techMode only. playGuard uses its own techSeen timer.
    if (!any || !H.techMode.enabled || H.techMode.stickyMin === 0) mem.tech.clear();
    return { F, H, any };
  }
`);
  s = edit(s, `  const nameOf = (pid, gk) => { const lx = lexicon(gk); const n = lx?.names?.find?.((x) => pidOf(x.id) === pid && !x.derogatory); return n?.name || (Array.isArray(n?.names) ? n.names[0] : "") || KNOWN_NAMES[pid] || "这位群友"; };
`,
    "");
  s = edit(s, `  const funPg = (F, f, gk, k) => { const pg = obj(obj(F[f]).perGroup[gk]); return pg[k] ?? F[f][k]; };
`,
    `  const funPg = (F, f, gk, k) => { const pg = obj(obj(F[f]?.perGroup)[gk]); return pg[k] ?? F[f][k]; };
`);
  s = edit(s, `    const st = state(); const so = obj(st.selfOptOut)[pid] || []; const l1 = (kind === "fun" ? F.optOut[pid] : H.optOut[pid]) || [];
`,
    `    const st = state(); const so = obj(st.selfOptOut)[pid] || [];
    const list = kind === "fun" ? F.optOut : H.optOut;
    const l1 = [list[pid], list[String(pid).toLowerCase()]].filter(Array.isArray).flat();
`);
  s = edit(s, `      if (H.techMode.enabled && pid === OWNER && n === norm(H.techMode.ownerPhraseOn)) mem.tech.set(gk, t + Math.max(1, H.techMode.stickyMin) * 60000);
      if (H.techMode.enabled && pid === OWNER && n === norm(H.techMode.ownerPhraseOff)) mem.tech.delete(gk);
`,
    "");
  s = edit(s, `    if (H.techMode.enabled && !isBot && (hit(text, H.techMode.keywords) || CODEISH.test(text))) mem.tech.set(gk, t + H.techMode.stickyMin * 60000);
`,
    `    if (H.techMode.enabled && !isBot) {
      const n = norm(text);
      if (pid === OWNER && n === norm(H.techMode.ownerPhraseOff)) mem.tech.delete(gk);
      else if ((pid === OWNER && n === norm(H.techMode.ownerPhraseOn)) || hit(text, H.techMode.keywords) || CODEISH.test(text)) {
        rec.tech = true; // A zero-minute setting applies only to this message.
        if (H.techMode.stickyMin > 0) mem.tech.set(gk, t + H.techMode.stickyMin * 60000);
      }
    }
`);
  s = edit(s, `    const { F, H, any } = cfg(); if (!any) return "";
`,
    `    const { F, H, any } = cfg(); if (!any) return "";
    // A generated prompt must not bypass the member or group wordbook preference.
    const nameOf = (pid, gk) => {
      const useNames = funOn(F, "lexicon", gk) && funPg(F, "lexicon", gk, "maxNames") > 0 &&
        !optedOut(F, H, pid, "lexicon", "fun");
      const n = useNames && lexicon(gk)?.names?.find?.(x => pidOf(x.id) === pid && x.enabled !== false && !x.derogatory);
      return n?.name || (Array.isArray(n?.names) ? n.names[0] : "") || KNOWN_NAMES[pid] || "这位群友";
    };
`);
  if (!legacy) s = edit(s, `      const tech = techActive(gk) || (H.techMode?.enabled && (hit(text, H.techMode.keywords) || CODEISH.test(text)));
`,
    `      const pcTech = globalThis[Symbol.for("hosino.privateCompanion.v1")]?.isTechnicalTurn?.(ctx);
      const tech = techActive(gk) || (H.techMode?.enabled && (pcTech || hit(text, H.techMode.keywords) || CODEISH.test(text)));
`);
  s = edit(s, `    const tech = techActive(gk);
`,
    `    const tech = H.techMode.enabled && (cur.tech === true || techActive(gk));
`);
  s = edit(s, `    if (budget() && addressed && funok("jealousy") && F.jealousy.tierA) {
`,
    `    if (budget() && addressed && funok("jealousy") && funPg(F, "jealousy", gk, "tierA")) {
`);
  s = edit(s, `      if (((b && PRAISE.test(text)) || SWITCH_AI.test(text)) && cnt("people", pid + ":jealousy", day, J.perPersonDailyCap) && t - (G.jealPerson?.[pid] || 0) >= J.personCooldownMin * 60000 && t - (G.jealAt || 0) >= J.groupCooldownMin * 60000) {
`,
    `      if (((b && PRAISE.test(text)) || SWITCH_AI.test(text)) && cnt("people", pid + ":jealousy", day, J.perPersonDailyCap) && t - (G.jealPerson?.[pid] || 0) >= J.personCooldownMin * 60000 && t - (G.jealAt || 0) >= funPg(F, "jealousy", gk, "groupCooldownMin") * 60000) {
`);
  s = edit(s, `    if (budget() && !addressed && funok("jealousy") && F.jealousy.tierB) {
`,
    `    if (budget() && !addressed && funok("jealousy") && funPg(F, "jealousy", gk, "tierB")) {
`);
  s = edit(s, `      if (b && (PRAISE.test(text) || cur.replyTo === pidOf(b.id) || text.startsWith("@" + b.name)) && cnt("people", pid + ":jealousy", day, J.perPersonDailyCap) && cnt("groups", gk + ":jealousyB", day, 3) && t - (G.jealPerson?.[pid] || 0) >= J.personCooldownMin * 60000 && t - (G.jealAt || 0) >= J.groupCooldownMin * 60000 && rnd() < (Number(J.tierBProbability) || 0)) {
`,
    `      if (b && (PRAISE.test(text) || cur.replyTo === pidOf(b.id) || text.startsWith("@" + b.name)) && cnt("people", pid + ":jealousy", day, J.perPersonDailyCap) && cnt("groups", gk + ":jealousyB", day, 3) && t - (G.jealPerson?.[pid] || 0) >= J.personCooldownMin * 60000 && t - (G.jealAt || 0) >= funPg(F, "jealousy", gk, "groupCooldownMin") * 60000 && rnd() < (Number(funPg(F, "jealousy", gk, "tierBProbability")) || 0)) {
`);
  s = edit(s, `    if (budget() && hlok("followup")) {
`,
    `    if (budget() && hlok("followup") && H.followup.perPersonDailyCap > 0) {
`);
  s = edit(s, `      const it = items.find((x) => pidOf(x.person) === pid && (!x.group || x.group === gk) && !(FU.onceOnly && st.asked[x.id]) && Number(x.dueAt) && t >= Number(x.dueAt) + FU.minWaitHours * 3600_000 && t - Number(x.dueAt) <= FU.maxAgeDays * DAY && !(H.sensitive.mode !== "always" && (x.sensitive || sens(x.event))));
      if (it && cnt("people", pid + ":followup", day, FU.perPersonDailyCap)) { bump("people", pid + ":followup", day); st.asked[it.id] = t; undos.push(() => { delete st.asked[it.id]; dirty = true; }); dirty = true; `,
    `      const title = x => [x.event,x.topic].find(v => typeof v === "string" && v.trim())?.trim() || "";
      const privatelyAsked = pid === OWNER && FU.onceOnly ? obj(rd("c2c-state.json")?.asked) : {};
      const it = items.find((x) => x?.id && pidOf(x.person) === pid && String(x.group || "").toLowerCase().replace(/^group:/, "") === gk.slice(6) && title(x) && !(FU.onceOnly && (x.askedAt || st.asked[x.id] || privatelyAsked[x.id])) && Number(x.dueAt) && t >= Number(x.dueAt) + FU.minWaitHours * 3600_000 && t - Number(x.dueAt) <= FU.maxAgeDays * DAY && !(H.sensitive.mode !== "always" && (x.sensitive || sens(title(x)))));
      if (it && cnt("people", pid + ":followup", day, FU.perPersonDailyCap)) {
        bumpR(undos, "people", pid + ":followup", day);
        const previous = st.asked[it.id];
        st.asked[it.id] = t;
        undos.push(() => {
          if (st.asked[it.id] !== t) return;
          if (previous == null) delete st.asked[it.id]; else st.asked[it.id] = previous;
          dirty = true;
        });
        dirty = true;
        if (pid === OWNER && FU.onceOnly) flush(true);
        `);
  s = edit(s, "String(it.event).slice(0, 40)",
    "title(it).slice(0, 40)");
  s = edit(s, "只问这一次，对方不想说就带过`); }", "只问这一次，对方不想说就带过`);\n      }");
  if (!legacy) s = edit(s, `      const lx = lexicon(gk); const gens = (lx?.style?.general || []).filter((x) => typeof x === "string" && x.trim()).slice(0, H.lexiconStyle.maxGeneral || 3);
`,
    `      const lx = lexicon(gk); const gens = (lx?.style?.general || []).filter((x) => typeof x === "string" && x.trim()).slice(0, H.lexiconStyle.maxGeneral ?? 3);
`);
  s = edit(s, `      const sl = (lx?.slang || []).filter((x) => x && x.enabled !== false && x.term && text.includes(x.term) && (X.includeDerogatory || !x.derogatory)).slice(0, X.maxSlang);
`,
    `      const sl = (lx?.slang || []).filter((x) => x && x.enabled !== false && x.term && text.includes(x.term) && (X.includeDerogatory || !x.derogatory)).slice(0, funPg(F, "lexicon", gk, "maxSlang"));
`);
  s = edit(s, `      const ids = [...new Set(recs.map((x) => x.pid).filter(Boolean))]; const nm = (lx?.names || []).filter((x) => ids.includes(pidOf(x.id)) && (X.includeDerogatory || !x.derogatory)).slice(0, X.maxNames);
`,
    `      const ids = new Set(recs.map((x) => x.pid).filter((id) => id && !optedOut(F, H, id, "lexicon", "fun"))); const nm = (lx?.names || []).filter((x) => x.enabled !== false && ids.has(pidOf(x.id)) && (X.includeDerogatory || !x.derogatory)).slice(0, funPg(F, "lexicon", gk, "maxNames"));
`);
  s = edit(s, `          const P = H.proactive; if (t - (G.hbCheckAt || 0) < P.heartbeatIntervalMin * 60000) continue;
`,
    `          // Recheck the group after any earlier asynchronous heartbeats. Only a confirmed
          // previous pick can become ignored; an unconsumed reservation is still refundable.
          const current = cfg().H;
          if (!hlOn(current, "proactive", gk) || current.proactive.mode !== "heartbeat") continue;
          const P = current.proactive; if (t - (G.hbCheckAt || 0) < P.heartbeatIntervalMin * 60000) continue;
          if (G.lastPick && G.pickOpen && !pend.has(gk) && t - G.lastPick > 30 * 60000) {
            G.ignored = (G.ignored || 0) + 1; G.pickOpen = false; dirty = true;
          }
`);
  s = edit(s, `  function heartbeatHint(sk) { const p = hbPending.get(String(sk || "")); if (!p || p.until < now()) return ""; hbPending.delete(String(sk)); log(\`fun heartbeat hint \${String(sk).slice(-6)}\`); return p.line; }
`,
    `  function heartbeatHint(sk) {
    const key = String(sk || ""), p = hbPending.get(key);
    if (!p || p.until < now()) return "";
    hbPending.delete(key);
    const gk = gkOf(key), { H } = cfg();
    if (!gk || H.proactive.mode !== "heartbeat" || !hlOn(H, "proactive", gk) || killed(gk) || techActive(gk)) return "";
    // A newly zeroed cap or probability also cancels an admitted, unconsumed turn.
    if (H.proactive.perGroupDailyCap === 0 || H.proactive.triggerProbability === 0) return "";
    log(\`fun heartbeat hint \${key.slice(-6)}\`); return p.line;
  }
`);
  return s;
}

export function updatePrivate(s) {
  s = edit(s, `export function pcConfig(raw) {
`,
    `export function pcConfig(raw, selfOptOut = []) {
`);
  s = edit(s, `  out.optedOut = (Array.isArray(obj(H.optOut)[OWNER]) && H.optOut[OWNER].includes("all")) || false;
  out.on = (sec) => out.enabled && out.c2c.enabled && !out.optedOut && out[sec]?.enabled === true;
`,
    `  const excluded = new Set();
  for (const key of [OWNER, OWNER.toLowerCase()]) {
    const choices = obj(H.optOut)[key];
    if (Array.isArray(choices)) for (const choice of choices) excluded.add(choice);
  }
  if (Array.isArray(selfOptOut)) for (const choice of selfOptOut) {
    if (typeof choice === "string" && choice.startsWith("hl:")) excluded.add(choice.slice(3));
  }
  out.optedOut = excluded.has("all");
  const blocked = sec => (sec === "c2cFollowup" && excluded.has("followup")) ||
    (sec === "c2cProactive" && excluded.has("proactive"));
  out.on = (sec) => out.enabled && out.c2c.enabled && !out.optedOut && !blocked(sec) && out[sec]?.enabled === true;
`);
  s = edit(s, `    if (c && t - c.at < 5000) return c.data;
`,
    `    // The console atomically replaces settings. Recheck file identity on the next turn.
    const setting = name === "humanlike.json" || name === "params.json" || name === "gate-state.json";
    if (!setting && c && t - c.at < 5000) return c.data;
`);
  s = edit(s, `    try { const st = fs.statSync(f); mtime = st.mtimeMs; data = c && c.mtime === mtime ? c.data : JSON.parse(fs.readFileSync(f, "utf8")); } catch { data = null; }
`,
    `    try {
      const st = fs.statSync(f);
      mtime = setting ? [st.ino, st.size, st.mtimeMs, st.ctimeMs].join(":") : st.mtimeMs;
      data = c && c.mtime === mtime ? c.data : JSON.parse(fs.readFileSync(f, "utf8"));
    } catch { data = null; }
`);
  s = edit(s, `  const cfg = () => { const C = pcConfig(rd("humanlike.json")); const so = obj(obj(rd("gate-state.json")).selfOptOut)[OWNER]; if (Array.isArray(so) && so.includes("hl:all")) C.optedOut = true; return C; };
`,
    `  const cfg = () => { const C = pcConfig(rd("humanlike.json"), obj(obj(rd("gate-state.json")).selfOptOut)[OWNER]);
    if (!C.on("c2cContinuity")) mem.group.length = 0;
    if (!techAllowed(C) || C.techMode.stickyMin === 0 && mem.techUntil) {
      mem.techUntil = 0; mem.techOnce = false;
      if (S?.techUntil) { S.techUntil = 0; dirty = true; flush(true); }
    }
    return C;
  };
`);
  s = edit(s, `  function noteTech(text, C) {
`,
    `  const techAllowed = C => C.enabled && C.c2c.enabled && !C.optedOut && C.techMode.enabled && C.c2c.respectTechMode;
  function noteTech(text, C) {
`);
  s = edit(s, `    const T = C.techMode; if (!T.enabled) return; const n = norm(text);
`,
    `    mem.techOnce = false;
    const T = C.techMode; if (!techAllowed(C)) return; const n = norm(text);
`);
  s = edit(s, `      mem.techUntil = now() + Math.max(1, Number(T.stickyMin) || 10) * 60_000;
`,
    `      if (T.stickyMin === 0) mem.techOnce = true;
      else mem.techUntil = now() + Math.max(1, Number(T.stickyMin) || 10) * 60_000;
`);
  s = edit(s, `  const techActive = (C) => C.c2c.respectTechMode && mem.techUntil > now();
`,
    `  const techActive = (C) => techAllowed(C) && mem.techUntil > now();
`);
  s = edit(s, `      const t = now(); const g = mem.group;
`,
    `      if (!cfg().on("c2cContinuity")) return;
      const t = now(); const g = mem.group;
`);
  s = edit(s, `  function hint(sk, ctx) {
`,
    `  // The same prompt hook next calls the general persona helper, sometimes without the message body.
  const technicalTurns = new WeakSet();
  function hint(sk, ctx) {
`);
  s = edit(s, `      if (String(sk) !== MAIN_SK) return "";
`,
    `      technicalTurns.delete(ctx);
      if (String(sk) !== MAIN_SK) return "";
`);
  s = edit(s, `      const out = []; const t = now(); const tech = techActive(C);
`,
    `      const out = []; const t = now(); const tech = techActive(C) || (techAllowed(C) && mem.techOnce);
      if (tech && ctx && typeof ctx === "object") technicalTurns.add(ctx);
      mem.techOnce = false;
`);
  s = edit(s, `      if (!tech && C.on("c2cFollowup") && C.followup.enabled) {
`,
    `      if (!tech && C.on("c2cFollowup") && C.followup.enabled && C.followup.perPersonDailyCap > 0) {
`);
  s = edit(s, `        const sensOk = (x) => C.sensitive.mode !== "never" || !(x.sensitive || (Array.isArray(C.sensitive.topics) && C.sensitive.topics.some((k) => k && String(x.event || "").includes(k))));
`,
    `        const title = x => [x.event,x.topic].find(v => typeof v === "string" && v.trim())?.trim() || "";
        const sensOk = (x) => C.sensitive.mode !== "never" || !(x.sensitive || (Array.isArray(C.sensitive.topics) && C.sensitive.topics.some((k) => k && title(x).includes(k))));
`);
  s = edit(s, `        const it = items.find((x) => String(x.person || "").toUpperCase() === OWNER && !(FU.onceOnly && (asked[x.id] || mine[x.id])) && Number(x.dueAt) && t >= Number(x.dueAt) + FU.minWaitHours * 3600_000 && t - Number(x.dueAt) <= FU.maxAgeDays * DAY && sensOk(x));
        if (it && (s.fuDay !== day || (s.fuN || 0) < Math.max(1, FU.perPersonDailyCap))) { s.asked = { ...mine, [it.id]: t }; s.fuN = s.fuDay === day ? (s.fuN || 0) + 1 : 1; s.fuDay = day; dirty = true; flush(true); count("followup"); `,
    `        const it = items.find((x) => x?.id && String(x.person || "").toUpperCase() === OWNER && title(x) && !(FU.onceOnly && (x.askedAt || asked[x.id] || mine[x.id])) && Number(x.dueAt) && t >= Number(x.dueAt) + FU.minWaitHours * 3600_000 && t - Number(x.dueAt) <= FU.maxAgeDays * DAY && sensOk(x));
        if (it && (s.fuDay !== day || (s.fuN || 0) < FU.perPersonDailyCap)) { s.asked = { ...mine, [it.id]: t }; s.fuN = s.fuDay === day ? (s.fuN || 0) + 1 : 1; s.fuDay = day; dirty = true; flush(true); count("followup"); `);
  s = edit(s, "String(it.event).slice(0, 40)",
    "title(it).slice(0, 40)");
  s = edit(s, `    const line = mem.hb.line; mem.hb.line = ""; log("pc heartbeat hint"); return line;
`,
    `    const current = cfg();
    // Discard a cancelled turn before a later message can be mistaken for its receipt.
    if (!current.on("c2cProactive") || current.c2cProactive.dailyCap === 0) { mem.hb = null; return ""; }
    const line = mem.hb.line; mem.hb.line = ""; log("pc heartbeat hint"); return line;
`);
  s = edit(s, `  function status() { const s = st(); return { techUntil: mem.techUntil > now() ? mem.techUntil : null, pro: s.pro, counts: s.counts, pending: mem.pending.size }; }
`,
    `  function status() { cfg(); const s = st(); return { techUntil: mem.techUntil > now() ? mem.techUntil : null, pro: s.pro, counts: s.counts, pending: mem.pending.size }; }
`);
  s = edit(s, `  return { ingress, typingEarly, onSent, noteGroup, hint, heartbeatHint, tick, start, stop, status, flush: () => flush(true), _mem: mem, _proactiveBlock: (t) => proactiveBlock(cfg(), t ?? now()) };
`,
    `  return { ingress, typingEarly, onSent, noteGroup, hint, heartbeatHint, tick, start, stop, status, flush: () => flush(true), isTechnicalTurn: ctx => technicalTurns.has(ctx), _mem: mem, _proactiveBlock: (t) => proactiveBlock(cfg(), t ?? now()) };
`);
  return s;
}

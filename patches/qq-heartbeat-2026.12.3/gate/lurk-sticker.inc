  async function maybeLurk(gid) {
    gid = typeof gid === "string" ? gid.trim().toUpperCase() : "";
    if (!lurkGroups.has(gid)) return; // Before state/day/RNG/sticker lookup/send.
    if (!ls.enabled || !/^[0-9A-F]{32}$/.test(gid)) return;
    const guarded = Object.hasOwn(deps, "sceneMention111");
    const sceneBlocks = () => {
      if (!guarded) return false;
      try {
        const decision = deps.sceneMention111(gid);
        if (decision instanceof Promise) decision.catch(() => {});
        return decision !== false; // Only an explicit, synchronous false permits this optional sticker.
      } catch { return true; }
    };
    if (sceneBlocks()) return;
    const s = g(gid);
    const t = now();
    const clock = localClock(ls.timeZone, t);
    const activity = s.lastRealAt, previousDay = s.stickers.day;
    if (!guarded && previousDay !== clock.day) s.stickers = { day: clock.day, count: 0 };
    const count = () => s.stickers.day === clock.day ? s.stickers.count : 0;
    const quiet = t - (Number(s.lastRealAt) || t);
    const why = [];
    if (quiet < ls.minQuietMin * 60_000) why.push(`quiet ${min(quiet)}m<${ls.minQuietMin}m`);
    if (inWindow(clock.hm, ls.nightStart, ls.nightEnd)) why.push(`night ${clock.hm}`);
    if (count() >= ls.dailyCap) why.push(`cap ${count()}/${ls.dailyCap}`);
    if (ls.noConsecutive && s.lurkSinceActivity) why.push("previous sticker not followed by activity");
    if (why.length) { log(`lurk sticker skip group=${gid.slice(0, 6)}: ${why.join(", ")}`); return; }
    const roll = random();
    if (roll >= ls.probability) { log(`lurk sticker roll group=${gid.slice(0, 6)} ${roll.toFixed(3)} >= p=${ls.probability}: no`); return; }
    const mt = mediaTagsCfg();
    const ent = stickerEntries(mt.stickerDir, ls.key)[0];
    if (!ent) { log(`lurk sticker: no "${ls.key}" sticker in ${mt.stickerDir}`); return; }
    const src = await ensureStickerCache(ent, mt.side);
    if (sceneBlocks()) return;
    // Never restore an old group snapshot. With the scene dependency, charge only
    // at the final synchronous boundary, using the current day, activity and cap.
    let counted = false;
    const countAttempt = () => {
      if (counted) return true;
      if (guarded) {
        const current = localClock(ls.timeZone, now());
        if (!ls.enabled || state.groups[gid] !== s || s.lastRealAt !== activity ||
            current.day !== clock.day || inWindow(current.hm, ls.nightStart, ls.nightEnd) ||
            (s.stickers.day !== previousDay && s.stickers.day !== clock.day) ||
            count() >= ls.dailyCap || (ls.noConsecutive && s.lurkSinceActivity) || sceneBlocks()) return false;
        if (s.stickers.day !== clock.day) s.stickers = { day: clock.day, count: 0 };
      }
      s.stickers.count += 1;
      s.lurkSinceActivity = true;
      s.lastLurkAt = t;
      counted = true;
      save();
      return true;
    };
    if ((!guarded || ls.dryRun || ka.mode === "log-only") && !countAttempt()) return;
    if (ls.dryRun || ka.mode === "log-only") { log(`lurk sticker DRY-RUN group=${gid.slice(0, 6)} would send ${path.basename(src)} (${s.stickers.count}/${ls.dailyCap} today)`); return; }
    try {
      const adapter = await api.runtime.channel.outbound.loadAdapter("qqbot");
      if (sceneBlocks()) return;
      const sendMedia = adapter?.sendMedia;
      if (typeof sendMedia !== "function") throw new Error("qqbot outbound adapter has no sendMedia");
      const cfg = api.runtime.config?.current?.() ?? api.config;
      const payload = { cfg, to: `qqbot:group:${gid}`, text: "", mediaUrl: src, accountId: ls.accountId };
      if (!countAttempt()) return;
      const r = await Reflect.apply(sendMedia, adapter, [payload]);
      log(`lurk sticker SENT group=${gid.slice(0, 6)} file=${path.basename(src)} messageId=${r?.messageId || "?"} (${s.stickers.count}/${ls.dailyCap} today)`);
      mtNote(gid, { kind: "sticker", status: "sent", file: path.basename(src), reason: "群里冷场时你自己发的" }); /* HOSINO-OUTCOME v1 */
    } catch (e) {
      // Preserve the original failure accounting except when a new veto precludes the attempt.
      if (!countAttempt()) return;
      log(`lurk sticker send FAILED group=${gid.slice(0, 6)}: ${String(e?.message || e).slice(0, 300)}`);
      mtNote(gid, { kind: "sticker", status: "failed", file: "", reason: "群里冷场时想自己发表情，没发出去" }); /* HOSINO-OUTCOME v1 */
    }
  }

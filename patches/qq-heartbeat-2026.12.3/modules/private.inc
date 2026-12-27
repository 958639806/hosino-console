  const reasons = new Set([
    "runtime_unavailable", "target_unavailable", "busy", "pending", "config_changed", "rejected",
    "aborted", "failed", "completed", "silent", "delivered", "unconfirmed", "timeout",
    "off", "circuit", "unanswered", "tech", "console_active", "typing", "quiet_hours",
    "never_talked", "recent_talk", "interval", "daily_cap",
  ]);
  // 只结算总控已关联到本次任务和唯一目标的结果。普通消息、进度和未知结果不扣额。
  function settle(result, previousUser) {
    const s = st(); const p = s.pro; const t = now();
    if (result?.sent === true) {
      const day = sgParts(t).day;
      p.days[day] = (p.days[day] || 0) + 1;
      p.lastSentAt = t;
      // 发出后等待终态期间，主人可能已经回复。
      if (s.lastUser === previousUser) p.unanswered = (p.unanswered || 0) + 1;
      count("proactive");
      log("pc proactive SENT unanswered=" + (p.unanswered || 0));
    } else if (result?.attempted === true && (result.sent === false ||
        result.reason === "unconfirmed" && result.sent === null && result.transportFailed === true)) {
      p.fails = [...p.fails.filter(x => t - x < CIRCUIT_WINDOW), t]; dirty = true;
      log("pc proactive send failed");
      if (p.fails.length >= CIRCUIT_FAILS) {
        p.circuitUntil = t + CIRCUIT_COOLDOWN; p.fails = [];
        log("pc proactive circuit open 120min");
      }
    }
  }
  let timer = null, startTimer = null, ticking = false, lastCheck = 0, cancelTurn = null, stopped = false;
  async function tick() {
    if (stopped || ticking) return; ticking = true;
    try {
      const C = cfg(true); const t = now();
      if (!C.on("c2cProactive")) return;
      applyResume(); // 每分钟都看一次，「恢复」最多 1 分钟内生效
      if (t - lastCheck < C.c2cProactive.checkEveryMin * 60_000) return; lastCheck = t;
      const runner = opts.proactive111;
      let available = false;
      try { available = typeof runner?.run === "function" && runner.available(MAIN_SK) === true; } catch { /* 无运行入口 */ }
      const s = st(), previousUser = s.lastUser, p = s.pro;
      // 上个实例在平台调用和回执之间中断。取提示、工具授权都不能单独触发这个保护。
      if (p.hbPendingDay) { p.hbUnknownDay = p.hbPendingDay; delete p.hbPendingDay; }
      const why = !available ? "runtime_unavailable" :
        p.hbUnknownDay === sgParts(t).day ? "unconfirmed" : proactiveBlock(C, t);
      p.hbStatus = { version: 1, scannedAt: t, checkedAt: available ? t : 0, available,
        reason: why || "pending", executed: false, hinted: false, sent: why && why !== "unconfirmed" ? false : null };
      let open = true, terminal = false;
      function observe(fields) {
        if (!open || terminal) return;
        const status = p.hbStatus;
        if (fields?.reason !== undefined) status.reason = reasons.has(fields.reason) ? fields.reason : "failed";
        if (status.reason === "runtime_unavailable") { status.available = false; status.checkedAt = 0; }
        for (const key of ["executed", "hinted", "sent"]) {
          if (typeof fields?.[key] === "boolean" || fields?.[key] === null) status[key] = fields[key];
        }
        if (fields?.platformAttempted === true && fields.sent == null && !p.hbPendingDay) p.hbPendingDay = sgParts(now()).day;
        if (fields?.reason === "delivered" && fields.sent === true) {
          // 成功凭据可能早于事件终态和网关停止。即刻结算，后续终态不得覆盖或重复扣额。
          terminal = true; delete p.hbPendingDay;
          settle(fields, previousUser);
        } else if (fields?.reason === "failed" && fields.sent === false) {
          delete p.hbPendingDay;
        } else if (fields?.reason === "unconfirmed" && fields.sent === null && (p.hbPendingDay || fields.attempted === true)) {
          // 平台已接手但结果未知。组件明确报错时仍计入熔断，当天不重发也不扣成功额度。
          terminal = true; p.hbUnknownDay = p.hbPendingDay || sgParts(now()).day;
          delete p.hbPendingDay; settle(fields, previousUser);
        }
        p.lastCheck = { at: t, why: status.reason }; dirty = true; flush(true);
      }
      function finish(result) {
        if (!open || terminal) return;
        const failed = result?.attempted === true && result.sent === false;
        if (failed) {
          delete p.hbPendingDay;
          settle(result, previousUser);
        }
        if (!failed && (result?.attempted === true && result.sent === null ||
            p.hbPendingDay && !(result?.reason === "delivered" && result.sent === true))) {
          observe({ ...result, reason: "unconfirmed", sent: null, attempted: true });
        } else {
          observe(result?.reason ? result : { reason: "failed" });
        }
      }
      observe();
      if (why) return;
      const timeoutMs = 90_000;
      const check = () => {
        if (!open || stopped || terminal) return "aborted";
        const current = cfg(true); const at = now();
        if (at - t >= timeoutMs) return "timeout";
        const block = proactiveBlock(current, at);
        if (block) return block;
        return current.c2cProactive.requireReason && !C.c2cProactive.requireReason ? "config_changed" : "";
      };
      const hrs = Math.round((t - Math.max(s.lastUser?.at || 0, s.lastBot?.at || 0)) / 3600_000);
      const line = __LOCAL_PROMPT__;
      cancelTurn = () => {
        if (!open) return;
        cancelTurn = null;
        try { finish({ reason: "aborted", sent: false }); }
        finally {
          open = false;
          try { Promise.resolve(runner.cancel?.(MAIN_SK)).catch(() => {}); } catch { /* 仅撤销本实例在途票据 */ }
        }
      };
      try {
        let result;
        try { result = await runner.run({ sk: MAIN_SK, target: "qqbot:c2c:" + OWNER, timeoutMs, line, check, observe }); }
        catch { result = { reason: "failed" }; }
        if (!open) return;
        finish(result);
        log("pc proactive result=" + p.hbStatus.reason);
      } finally { open = false; cancelTurn = null; }
    } catch { log("pc tick error"); } finally { ticking = false; }
  }
  // 老钩子不能借其他心跳、会话或普通消息取走本次提示。
  function heartbeatHint() { return ""; }
  function start() { if (timer || startTimer || !opts.api) return; stopped = false; startTimer = setT(() => { startTimer = null; timer = setInterval(() => { tick(); }, 60_000); timer.unref?.(); }, opts.startDelayMs ?? 180_000); startTimer?.unref?.(); }
  function stop() { stopped = true; cancelTurn?.(); if (startTimer) clearT(startTimer); if (timer) clearInterval(timer); startTimer = timer = null; for (const k of [...mem.pending.keys()]) fire(k, "stop"); flush(true); }

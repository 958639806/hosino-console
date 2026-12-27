  // Keep the existing minute scan. A scan is not an admission, model call or receipt.
  let timer = null, startTimer = null, ticking = false, stopped = false, firstScan = true, cancelCurrent;
  const runner = opts.proactive111;
  const morningFlights111 = new Map();
  let scanSerial111=0;
  function decisionLog111(s) {
    if (!s.available || !s.checkedAt || s.reason==="pending") return;
    const flag=x=>x===true?"yes":x===false?"no":"unknown";
    const code=(++scanSerial111).toString(16).padStart(12,"0");
    log("fun proactive result="+s.reason+" executed="+flag(s.executed)+" hinted="+flag(s.hinted)+
        " sent="+flag(s.sent)+" check="+code);
  }
  function enabled111(H,gk,kind) {
    if (H.enabled!==true || !hlOn(H,kind,gk)) return false;
    const room=H.perGroup[gk];
    return room===undefined || (room && typeof room==="object" && !Array.isArray(room) &&
      [room.enabled,room[kind]].every(x=>x===undefined || x===true));
  }
  function recordMorning111(gk,pid,text,L,G,H) {
    const m=morningFlights111.get(gk);
    if (!m || m.first || !pid || m.day!==L.day || G.morning[L.day]!=="HOSINO" ||
        !enabled111(H,gk,"morning") || L.hour<H.morning.windowStartHour || L.hour>=H.morning.windowEndHour ||
        !isMorningGreeting(text,H.morning.greetingKeywords)) return;
    m.first=pid;
  }
  const groupsSeen = () => Object.keys(state().groups).filter(k => /^group:[0-9a-f]{32}$/.test(k));
  const keyOf111 = gk => "agent:main:qqbot:" + gk;
  function allowed111(gk) {
    try { return runner?.inScope?.(keyOf111(gk)) === true; } catch { return false; }
  }
  function quietScene111(gk, at) {
    try {
      return opts.inspectGroupScenes111?.(dir)?.valid !== true ||
        !["normal","friends"].includes(opts.readGroupScene111?.(dir,gk,at));
    } catch { return true; }
  }
  function scanScenes111(t) {
    const root = state();
    let next = {valid:false,exists:false,updatedAt:0}, supportedGroups = [];
    try {
      const s = opts.inspectGroupScenes111?.(dir);
      if (s) next = {valid:s.valid===true,exists:s.exists===true,updatedAt:s.valid && Number.isSafeInteger(s.updatedAt) ? s.updatedAt : 0};
      supportedGroups = [...new Set((opts.supportedGroups111?.() || [])
        .filter(gk => /^group:[0-9a-f]{32}$/.test(gk) && allowed111(gk)))].sort();
    } catch { next.valid = false; }
    const old = root.scenes;
    if (firstScan || old?.version!==1 || t-(old.scannedAt||0)>=300000 ||
        old.valid!==next.valid || old.exists!==next.exists || old.updatedAt!==next.updatedAt ||
        JSON.stringify(old.supportedGroups)!==JSON.stringify(supportedGroups)) {
      root.scenes = {version:1,scannedAt:t,...next,supportedGroups};
      dirty = true;
    }
    firstScan = false;
    return supportedGroups;
  }
  // Only this reservation owns a greeting. Re-read limits and scene after the adapter awaits.
  function morningOK111(gk,G,H,L,at) {
    const M = H.morning;
    if (stopped || !allowed111(gk) || quietScene111(gk, at) || killed(gk) || techActive(gk) ||
        M.mode!=="heartbeat" || !enabled111(H,gk,"morning") ||
        ![M.heartbeatHour,M.windowStartHour,M.windowEndHour,M.habitWindowDays,M.habitMinDays,M.perGroupDailyCap]
          .every(x=>Number.isSafeInteger(x)&&x>=0) || M.heartbeatHour>23 || M.windowStartHour>23 || M.windowEndHour>24 || L.hour < Math.max(M.windowStartHour,M.heartbeatHour) ||
        L.hour >= M.windowEndHour || !!G.morning[L.day]) return false;
    const habit = Object.keys(G.morning).filter(d => d<L.day && Date.parse(L.day)-Date.parse(d)<=M.habitWindowDays*DAY).length;
    return habit >= M.habitMinDays && M.perGroupDailyCap > 0 &&
      cnt("groups",gk+":morning",L.day,M.perGroupDailyCap);
  }
  async function sendMorning111(gk,G,L,at) {
    const mus = [];
    const flight={day:L.day,first:null};
    let reserved=false;
    const last=G.lastMsgAt;
    let started=false;
    try {
      const api=opts.api, adapter=await api.runtime.channel.outbound.loadAdapter("qqbot");
      if (!adapter?.sendText) return;
      const cfgx=api.runtime.config.current(), when=now(), current=local(when);
      if (current.day!==L.day || when<at || last!==G.lastMsgAt ||
          !morningOK111(gk,G,cfg().H,current,when)) return;
      const line=MORNING_LINES[Math.floor(rnd()*MORNING_LINES.length)];
      bumpR(mus,"groups",gk+":morning",L.day);
      G.morning[L.day]="HOSINO"; dirty=true; reserved=true; flush(true);
      if (dirty || stopped) return;
      morningFlights111.set(gk,flight);
      const result=await adapter.sendText({cfg:cfgx,to:"qqbot:group:"+gk.slice(6).toUpperCase(),text:line,accountId:"default"});
      if (result?.success===false || result?.ok===false) return;
      started=true;
      log("fun morning-heartbeat submitted");
    } catch { log("fun morning-heartbeat send failed"); }
    finally {
      morningFlights111.delete(gk);
      if (reserved && !started && !stopped) {
        for (const undo of mus) try { undo(); } catch {}
        if (G.morning[L.day]==="HOSINO") {
          if (flight.first) G.morning[L.day]=flight.first; else delete G.morning[L.day];
        }
        dirty=true; flush(true);
      }
    }
  }
  const reasons111 = new Set(["disabled","group_disabled","paused","tech_mode","scene_mention","quiet_hours",
    "no_activity","not_idle","cooldown","daily_cap","probability_zero","probability_miss","backoff",
    "runtime_unavailable","pending","aborted","rejected","failed","completed","silent","delivered",
    "unconfirmed","config_changed","busy","target_unavailable","timeout"]);
  function disabled111(H,gk) {
    if (H.enabled!==true || H.proactive.mode!=="heartbeat") return "disabled";
    return enabled111(H,gk,"proactive") ? "" : "group_disabled";
  }
  function reason111(gk,G,H,t,L,last) {
    const off=disabled111(H,gk), P=H.proactive;
    if (off) return off;
    if (stopped || killed(gk)) return "paused";
    if (techActive(gk)) return "tech_mode";
    if (quietScene111(gk,t)) return "scene_mention";
    if (![P.heartbeatIntervalMin,P.triggerProbability,P.perGroupDailyCap,P.minIntervalMin,
        P.quietThresholdMin,P.backoffAfterIgnored,P.quietHoursStart,P.quietHoursEnd].every(x=>Number.isFinite(x)&&x>=0) ||
        P.triggerProbability>1 || P.heartbeatIntervalMin<1 || P.quietHoursStart>23 || P.quietHoursEnd>24 ||
        !Number.isSafeInteger(P.perGroupDailyCap) || typeof P.requireReason!=="boolean") return "config_changed";
    if (P.triggerProbability<=0) return "probability_zero";
    if (!cnt("groups",gk+":proactive",L.day,P.perGroupDailyCap)) return "daily_cap";
    if (G.hbUnknownDay===L.day) return "unconfirmed";
    if (inHours(L.hour,P.quietHoursStart,P.quietHoursEnd)) return "quiet_hours";
    if (!Number.isFinite(last) || last<=0) return "no_activity";
    if (t-last < P.quietThresholdMin*60000) return "not_idle";
    if (t-(G.lastPick||0) < P.minIntervalMin*60000) return "cooldown";
    if (pend.has(gk)) return "busy";
    return "";
  }
  function roll111(P,G,dice) {
    const backoff=P.backoffAfterIgnored>0 && (G.ignored||0)>=P.backoffAfterIgnored;
    return dice >= P.triggerProbability ? "probability_miss" :
      backoff && dice >= P.triggerProbability/2 ? "backoff" : "";
  }
  const last111 = (gk,G) => mem.lastMsg.get(gk) || G.lastMsgAt || 0;
  async function active111(gk,G) {
    if (!allowed111(gk)) return;
    const sk=keyOf111(gk), t=now(), L=local(t), H=cfg().H, P=H.proactive;
    let available=false;
    try { available=typeof runner?.run==="function" && runner.available(sk)===true; } catch {}
    const blocked=disabled111(H,gk) || (!available?"runtime_unavailable":"");
    const previous=G.hbStatus;
    // Crash during an attempt: do not retry an ambiguous delivery or bill it as a success.
    if (previous?.reason==="pending" && previous.sent===null) {
      const uncertain=previous.platformAttempted===true || previous.platformAttempted==null && previous.hinted===true;
      if (uncertain && Number.isSafeInteger(previous.checkedAt) && previous.checkedAt>0)
        G.hbUnknownDay=local(previous.checkedAt).day;
      previous.reason=uncertain?"unconfirmed":"aborted";
      previous.sent=uncertain?null:false;
      dirty=true;
    }
    if (blocked) {
      if (previous?.reason!==blocked || previous.available!==available || t-(previous.scannedAt||0)>=300000) {
        G.hbStatus={version:1,scannedAt:t,checkedAt:G.hbCheckAt||0,available,reason:blocked,executed:false,hinted:false,sent:false};
        dirty=true;
      }
      return;
    }
    if (t-(G.hbCheckAt||0) < P.heartbeatIntervalMin*60000) return;
    if (G.lastPick && G.pickOpen && !pend.has(gk) && t-G.lastPick>30*60000) {
      G.ignored=(G.ignored||0)+1; G.pickOpen=false; dirty=true;
    }
    const last=last111(gk,G), quietMin=(t-last)/60000;
    let why=reason111(gk,G,H,t,L,last);
    const dice=why ? null : rnd();
    if (!why) why=roll111(P,G,dice);
    const priorAt=G.hbCheckAt || 0;
    G.hbCheckAt=t;
    const status=G.hbStatus={version:1,scannedAt:t,checkedAt:t,available,reason:why||"pending",
      executed:false,hinted:false,platformAttempted:false,sent:why==="unconfirmed"||!why?null:false};
    dirty=true;
    if (why) { decisionLog111(status);return; }
    flush(true);
    if (dirty) { status.reason="failed"; status.sent=false; decisionLog111(status);return; }
    let open=true, charged=false;
    function check() {
      if (!open || stopped || G.hbStatus!==status) return "aborted";
      const at=now(), cur=cfg().H, l=local(at);
      if (at<t || at-t>=60000 || L.day!==l.day || last!==last111(gk,G) || !allowed111(gk) ||
          (cur.proactive.requireReason && !P.requireReason) ||
          cur.proactive.heartbeatIntervalMin!==P.heartbeatIntervalMin) return "config_changed";
      return reason111(gk,G,cur,at,l,last) || roll111(cur.proactive,G,dice);
    }
    function observe(patch) {
      if (!open || charged || G.hbStatus!==status) return;
      if (patch?.platformAttempted===true) status.platformAttempted=true;
      if (patch?.reason!==undefined) status.reason=reasons111.has(patch.reason)?patch.reason:"failed";
      for (const k of ["executed","hinted","sent"]) if (typeof patch?.[k]==="boolean" || patch?.[k]===null) status[k]=patch[k];
      if (status.reason==="runtime_unavailable") {
        status.available=false; status.checkedAt=priorAt; G.hbCheckAt=priorAt;
      }
      if (status.sent===true && status.reason==="delivered" && !charged) {
        charged=true;
        const at=now();
        bump("groups",gk+":proactive",local(at).day);
        G.lastPick=at; G.pickOpen=last111(gk,G)===last;
      }
      if (status.reason==="unconfirmed" && status.sent===null) G.hbUnknownDay=local(now()).day;
      dirty=true; flush(true);
    }
    const line=__LOCAL_PROMPT__;
    cancelCurrent=()=>{
      try { runner?.cancel?.(sk); } catch {}
      if (!charged) observe({reason:status.platformAttempted?"unconfirmed":"aborted",sent:status.platformAttempted?null:false});
      open=false;
    };
    try {
      const result=await runner.run({sk,target:"qqbot:group:"+gk.slice(6).toUpperCase(),line,timeoutMs:60000,check,observe});
      observe(result || {reason:"failed",sent:false});
    } catch { observe({reason:status.platformAttempted?"unconfirmed":"failed",sent:status.platformAttempted?null:false}); }
    finally { open=false; cancelCurrent=null; decisionLog111(status); }
  }
  async function tick() {
    if (stopped||ticking) return;
    ticking=true;
    try {
      const supported=scanScenes111(now());
      for (const gk of groupsSeen()) {
        if (stopped) break;
        if (!supported.includes(gk) || !allowed111(gk)) continue;
        try {
          const G=g(gk), t=now(), L=local(t);
          if (morningOK111(gk,G,cfg().H,L,t)) {
            await sendMorning111(gk,G,L,t);
          }
          if (!stopped) await active111(gk,G);
        } catch { log("fun proactive check failed"); }
      }
    } catch { log("fun tick error"); }
    finally { if (!stopped) flush(true); ticking=false; }
  }
  // Generic heartbeats cannot consume plugin-event hints.
  function heartbeatHint() { return ""; }
  function start() {
    if (timer || startTimer || !opts.api) return;
    stopped=false;
    startTimer=setTimeout(()=>{
      startTimer=null;
      timer=setInterval(()=>{ tick(); },60000); timer.unref?.();
    },opts.startDelayMs??120000); startTimer.unref?.();
  }
  function stop() {
    stopped=true;
    try { cancelCurrent?.(); } catch {}
    if (startTimer) clearTimeout(startTimer);
    if (timer) clearInterval(timer);
    startTimer=timer=null;
  }

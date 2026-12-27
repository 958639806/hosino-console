import { AsyncLocalStorage } from "node:async_hooks";
// QQ scoped proactive session events. This module is inlined in the verified loader.
// No install-time work and no imports of independently evaluated runtime copies.
// An event permit narrows the ordinary Message tool. It is never a source of authority.
// The normal per-tool approval and source assertions still run on every invocation.
const qqProactiveRuns111 = new Map(), qqProactiveEvents111 = new Map();
const qqProactiveScope111 = new AsyncLocalStorage();
function qqNeed111(ok) {
  if (!ok) throw Object.assign(new Error("Proactive message no longer eligible."),{code:"QQ_PROACTIVE_DENIED"});
}
function registerScopedQQEvent111({id,key,generation,signal,assertCurrent}) {
  qqNeed111(typeof id==="string" && /^qq-proactive:[0-9a-f-]{36}$/.test(id) &&
    (key==="agent:main:main" || /^agent:main:qqbot:group:[0-9a-f]{32}$/.test(key)) &&
    typeof generation==="string" && generation && typeof assertCurrent==="function" &&
    !signal.aborted && !qqProactiveEvents111.has(id));
  const token=Object.freeze({});
  let run, check, used=false, closed=false, invoking=false;
  function valid() {
    qqNeed111(!closed && !signal.aborted && qqProactiveEvents111.get(id)===permit);
    assertCurrent();
  }
  function bind(runId,verify) {
    valid();
    qqNeed111(!run && typeof runId==="string" && runId.trim()===runId && runId.length>0 &&
      typeof verify==="function" && !qqProactiveRuns111.has(runId));
    run=runId;check=verify;
    qqProactiveRuns111.set(run,permit);
    return () => !closed && invoking && qqProactiveScope111.getStore()===token;
  }
  function close() {
    if (closed) return;
    closed=true;
    if (qqProactiveRuns111.get(run)===permit) qqProactiveRuns111.delete(run);
    if (qqProactiveEvents111.get(id)===permit) qqProactiveEvents111.delete(id);
    signal.removeEventListener("abort",close);
    check=undefined;
  }
  function take(options,toolCallId,params,caller,abort) {
    valid();
    const src=options?.inputProvenance;
    qqNeed111(!used && run && qqProactiveRuns111.get(run)===permit &&
      src?.kind==="internal_system" && src.sourceTool==="plugin" && src.runId===id &&
      (!options.trigger || options.trigger==="event") && !options.jobId &&
      options.agentId==="main" && options.agentSessionKey===key &&
      (options.runSessionKey==null || options.runSessionKey===key) && options.sessionId===generation &&
      options.runId===run && (caller?.runId==null || caller.runId===run) &&
      (options.agentAccountId==null || options.agentAccountId==="default") &&
      !options.sandboxRoot && !options.scheduledToolPolicy && !options.scheduledToolTargets &&
      typeof toolCallId==="string" && toolCallId.trim() && !abort?.aborted);
    used=true;
    const base={id,runId:run,sessionId:generation,sessionKey:key,toolCallId};
    function test(stage,data) {
      valid();
      qqNeed111(!abort?.aborted && check?.(stage,base,data)===true);
    }
    test("authorized",params);
    const current=()=>test("current");
    let routed=false, started=false, wrapped=false;
    function route(facts) {
      qqNeed111(!routed && invoking && qqProactiveScope111.getStore()===token);
      test("route",facts); routed=true;
    }
    function platform() {
      qqNeed111(!started && routed && invoking && qqProactiveScope111.getStore()===token);
      test("platform"); started=true;
    }
    function invoke(fn) {
      qqNeed111(!wrapped);
      current();wrapped=true;
      invoking=true;
      try {
        const result=qqProactiveScope111.run(token,fn);
        if (result && typeof result.then==="function")
          return Promise.resolve(result).finally(()=>{invoking=false;});
        invoking=false;
        return result;
      } catch(err) { invoking=false; throw err; }
    }
    return Object.freeze({current,route,platform,invoke});
  }
  const permit=Object.freeze({take});
  qqProactiveEvents111.set(id,permit);
  signal.addEventListener("abort",close,{once:true});
  return Object.freeze({bind,close});
}
export function requireScopedQQAction111(opts,toolCallId,params,caller,signal) {
  const id=opts?.inputProvenance?.runId;
  const known=qqProactiveRuns111.get(opts?.runId) ?? qqProactiveRuns111.get(caller?.runId);
  if (!known && !(typeof id==="string" && id.startsWith("qq-proactive:"))) return;
  const ev=qqProactiveEvents111.get(id);
  qqNeed111(known && known===ev);
  return known.take(opts,toolCallId,params,caller,signal);
}


function createSiteQQProactiveEvents111(env) {
  const gate = "qq-group-followup-gate", guard = "qq-group-owner-guard";
  const body = "星野主动检查。仅当本次有已核验的主动搭话提示时才按提示判断，否则直接回复 NO_REPLY。";
  const base = new WeakMap(), pending = new Map();
  const error = code => Object.assign(new Error("QQ proactive event unavailable: " + code), {code});
  function need(ok, code) { if (!ok) throw error(code); }
  function nativeSignal(s) {
    try { return Reflect.getOwnPropertyDescriptor(AbortSignal.prototype, "aborted").get.call(s) === false; }
    catch { return false; }
  }
  function exact(args) {
    const x = args[0];
    need(args.length === 1 && x && typeof x === "object" && !Array.isArray(x) &&
      [Object.prototype, null].includes(Object.getPrototypeOf(x)) && Reflect.ownKeys(x).length === 2, "invalid-request");
    const key = Object.getOwnPropertyDescriptor(x, "sessionKey")?.value;
    const signal = Object.getOwnPropertyDescriptor(x, "signal")?.value;
    need(typeof key === "string" && nativeSignal(signal), "invalid-request");
    const group = /^agent:main:qqbot:group:([a-f0-9]{32})$/.exec(key)?.[1];
    need(key === "agent:main:main" || (group && env.groupHashes.includes(env.hash(group))), "invalid-session");
    return {key, signal, group};
  }
  function permitted(config, group) {
    const entries = config?.plugins?.entries, q = config?.channels?.qqbot;
    need(config?.plugins?.enabled !== false && entries?.[gate] && entries[gate].enabled !== false &&
      entries[guard] && entries[guard].enabled !== false && entries["openclaw-qqbot"]?.enabled !== false &&
      q?.enabled === true && q.accounts == null && q.defaultAccount == null, "channel-unavailable");
    const unified = entries[guard].config?.unifiedTools;
    need(unified?.enabled === true, "guard-unavailable");
    if (group) {
      const rules = q.groups;
      need(q.groupPolicy === "open" && q.groupAllowFrom == null && rules &&
        typeof rules === "object" && !Array.isArray(rules) && rules["*"]?.enabled !== false &&
        Array.isArray(unified.groups) && unified.groups.some(g => typeof g === "string" && g.toLowerCase() === group),
        "group-policy");
      const matches = Object.keys(rules).filter(k => k.toLowerCase() === group);
      const policy = rules[matches[0]];
      need(matches.length === 1 && policy && typeof policy === "object" && !Array.isArray(policy) &&
        policy.enabled !== false && policy.allowFrom == null && rules["*"]?.allowFrom == null, "group-policy");
    } else {
      need(q.dmPolicy === "allowlist" && Array.isArray(q.allowFrom) && q.allowFrom.some(
        id => typeof id === "string" && /^[a-fA-F0-9]{32}$/.test(id) && env.hash(id.toLowerCase()) === env.ownerHash),
        "private-policy");
    }
  }
  function validateTarget(t, key, group) {
    need(t?.agentId === "main" && t.sessionKey === key && typeof t.sessionId === "string" &&
      t.sessionId.length > 0 && t.sessionId.length <= 512 && t.sessionId.trim() === t.sessionId &&
      typeof t.storePath === "string" && t.storePath.length > 0 && t.chatType === (group ? "group" : "direct"),
      "unbound-session");
    const r = t.deliveryContext;
    need(r?.channel === "qqbot" && r.accountId === "default" && r.threadId == null &&
      typeof r.to === "string", "unbound-route");
    const m = /^qqbot:(group|c2c):([a-fA-F0-9]{32})$/.exec(r.to);
    need(m && (group ? m[1] === "group" && m[2].toLowerCase() === group :
      m[1] === "c2c" && env.hash(m[2].toLowerCase()) === env.ownerHash), "route-mismatch");
    // This is the captured intersection. An empty intersection cannot promote message.
    need(Array.isArray(t.toolsAllow) && t.toolsAllow.length === 1 && t.toolsAllow[0] === "message", "message-unavailable");
    return r.to;
  }
  function registration(reg, record) {
    const single = id => {
      const rows = reg.plugins.filter(r => r.id === id);
      need(rows.length === 1 && rows[0].enabled === true && rows[0].status === "loaded" &&
        !env.borrowed(reg, rows[0]) && env.active(reg, rows[0]), "registration-unavailable");
      return rows[0];
    };
    need(single(gate) === record && record.origin === "config", "registration-unavailable");
    const guardRecord = single(guard);
    const channels = reg.channels.filter(c => c.plugin?.id === "qqbot");
    need(channels.length === 1 && channels[0].pluginId === "openclaw-qqbot" && channels[0].borrowedRuntimeRecord === undefined &&
      typeof channels[0].resolveChannelRuntime === "function", "channel-unavailable");
    const channel = single("openclaw-qqbot");
    const toolChecks = reg.typedHooks.filter(h => h.pluginId === guard && h.hookName === "before_tool_call");
    const prepared = reg.typedHooks.some(h => h.pluginId === gate && h.hookName === "before_prompt_build" && typeof h.handler === "function");
    const restricted = reg.typedHooks.some(h => h.pluginId === gate && h.hookName === "before_tool_call" && typeof h.handler === "function");
    need(toolChecks.length === 1 && typeof toolChecks[0].handler === "function" && prepared && restricted, "guard-unavailable");
    return [guardRecord, channel, channels[0], toolChecks[0].handler];
  }
  function surface(e, route) {
    const record = e.record;
    if (!e.qqProactiveFull || record?.id !== gate || record.origin !== "config" || !record.enabled ||
        e.state.registryParams.activateGlobalSideEffects === false || !env.installed(record)) return;
    const enqueue = base.get(e.system?.enqueueSessionEvent);
    if (!enqueue) return;
    const runtime = e.state.registryParams.runtime;
    const prepare = async (...args) => {
      const {key, signal, group} = exact(args);
      need(!pending.has(key), "already-active");
      const instance = env.instance(record), live = env.registry(), origin = e.currentRegistry();
      const epoch = live && env.epoch(live);
      const life = instance?.lifecycle?.signal;
      need(live && epoch?.() && env.owner(live) === origin && instance?.acceptingCalls === true &&
        nativeSignal(life) && env.installed(record), "inactive-gate");
      const gateway = env.gateway(runtime), owner = gateway?.();
      need(typeof gateway === "function" && owner, "inactive-gateway");
      const registered = registration(live, record);
      const local = new AbortController();
      const stop = AbortSignal.any([signal, life, local.signal]);
      const lease = Object.freeze({});
      const duration = group ? 60_000 : 90_000;
      let deadline, expires = 0, snapshot, target, seal, started = false;
      function release() {
        clearTimeout(deadline);
        seal?.close();
        stop.removeEventListener("abort", release);
        if (pending.get(key) === lease) pending.delete(key);
      }
      function limit(ms) {
        clearTimeout(deadline);
        expires = Date.now() + ms;
        deadline = setTimeout(() => local.abort(), ms);
        deadline.unref?.();
      }
      function current() {
        need(pending.get(key) === lease && !stop.aborted && Date.now() < expires, "expired-event");
        e.assertRuntimeCurrent();
        need(epoch() && live === env.registry() && origin === e.currentRegistry() && env.owner(live) === origin &&
          instance === env.instance(record) && instance.acceptingCalls === true &&
          instance.lifecycle.signal === life && gateway === env.gateway(runtime) && gateway() === owner,
          "retired-gate");
        need(registration(live, record).every((v,i) => v === registered[i]), "registration-changed");
        permitted(runtime.config.current(), group);
        if (snapshot) {
          need(target.sessionId === snapshot.id && target.lifecycleRevision === snapshot.rev &&
            target.storePath === snapshot.path && validateTarget(target,key,group) === snapshot.to, "session-changed");
        }
      }
      function scoped() {
        const scope = env.scope();
        need(scope?.pluginId === gate && typeof scope.assertSystemOwnerCurrent === "function", "unowned-scope");
        const assert = scope.assertSystemOwnerCurrent;
        return () => { assert(); current(); };
      }
      pending.set(key, lease);
      stop.addEventListener("abort", release, {once:true});
      limit(15_000);
      try {
        const captured = route(async () => {
          const assertCurrent = scoped();
          assertCurrent();
          const capture = await env.loadCapture();
          assertCurrent();
          target = await capture("main", key, {assertCurrent, producerPolicy:{toolsAllow:["message"]}});
          assertCurrent();
          const to = validateTarget(target,key,group);
          snapshot = {id:target.sessionId, rev:target.lifecycleRevision, path:target.storePath, to};
          current();
        });
        // Never retain a ticket when an async capture stalls or the caller has cancelled.
        let onAbort;
        const aborted = new Promise((_, reject) => {
          onAbort = () => reject(error("expired-event"));
          if (stop.aborted) onAbort();
          else stop.addEventListener("abort", onAbort, {once:true});
        });
        try { await Promise.race([captured,aborted]); }
        finally { stop.removeEventListener("abort", onAbort); }
        current();
        const eventId = "qq-proactive:" + env.uuid();
      const register = registerScopedQQEvent111;
      current();
      seal = register({id:eventId,key,generation:snapshot.id,signal:stop,assertCurrent:current});
      need(typeof seal?.bind==="function" && typeof seal?.close==="function","missing-seal");
        function start(...extra) {
          need(!started, "invalid-start");
          started = true;
          try {
            need(extra.length === 0, "invalid-start");
            need(env.installed(record), "inactive-gate");
            current();
            limit(duration);
            const receipt = route(() => {
              const assertCurrent = scoped();
              assertCurrent();
              return enqueue(body, {agentId:"main",sessionKey:key,source:"plugin",contextKey:eventId,
                sourceRunId:eventId,deliver:false,expectedTarget:target,abortSignal:stop,assertCurrent});
            });
            need(receipt?.accepted && typeof receipt.accepted.then === "function" &&
              typeof receipt?.settled?.then === "function" && typeof receipt.cancel === "function","invalid-receipt");
            receipt.settled.then(release, release);
            return receipt;
          } catch (cause) { local.abort(); release(); throw cause; }
        }
        return Object.freeze({eventId,sessionId:snapshot.id,start,bind:seal.bind});
      } catch (cause) { local.abort(); release(); throw cause; }
    };
    return {qqProactiveEvent:Object.freeze({prepare})};
  }
  return Object.freeze({surface, bind(fn,enqueue){base.set(fn,enqueue);return fn;}});
}
export { createSiteQQProactiveEvents111 };

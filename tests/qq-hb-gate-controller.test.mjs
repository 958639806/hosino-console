import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import { setImmediate as nextTurn } from "node:timers/promises";

// Compile only the shipped fragment, never an installed gate or SDK.
const fragment = new URL("../patches/qq-heartbeat-2026.12.3/gate/controller.inc", import.meta.url);
const create = compileFunction(readFileSync(fragment, "utf8") + "\nreturn createProactive111;")();
const group = "b".repeat(32), second = "c".repeat(32), owner = "D".repeat(32);
const session = id => "agent:main:qqbot:group:" + id;
const primary = session(group), direct = "agent:main:main";
const rooms = new Set([primary, session(second)]);

function setup() {
  const qq = {
    enabled:true, groupPolicy:"open", groups:{[group]:{}, [second]:{}},
    dmPolicy:"allowlist", allowFrom:[owner],
  };
  const guard = {enabled:true, config:{unifiedTools:{enabled:true, groups:[group, second]}}};
  const config = {channels:{qqbot:qq}, plugins:{entries:{
    "qq-group-owner-guard":guard,
    "qq-group-followup-gate":{enabled:true},
  }}};
  const system = {qqProactiveEvent:{prepare:async () => {throw Error("unexpected preparation");}}};
  const api = {runtime:{config:{current:() => config}, system}};
  const controller = create(api, owner, rooms);
  return {controller, config, qq, guard, system};
}

async function begin(sk = primary) {
  const state = setup(), c = state.controller;
  const target = sk === direct ? "qqbot:c2c:" + owner : "qqbot:group:" + group.toUpperCase();
  const eventId = "qq-proactive:" + randomUUID();
  const sessionId = "local-session", runId = "local-run", toolCallId = "local-call";
  const settled = Promise.withResolvers();
  let verify;
  state.system.qqProactiveEvent.prepare = async ({sessionKey, signal}) => {
    assert.equal(sessionKey, sk);
    assert.equal(signal.aborted, false);
    return {
      eventId, sessionId,
      start:() => ({accepted:Promise.resolve({ok:true}), settled:settled.promise}),
      bind:(id, fn) => { assert.equal(id, runId); verify = fn; return () => true; },
    };
  };
  const observed = [];
  const args = {sk, target, line:"local hint", timeoutMs:sk === direct ? 90000 : 60000,
    check:() => "", observe:status => observed.push(status)};
  const result = c.run(args);
  await nextTurn();
  const ctx = {sessionKey:sk, sessionId, runId, agentId:"main", channelId:"qqbot", accountId:"default", trigger:"event",
    inputProvenance:{kind:"internal_system", sourceTool:"plugin", runId:eventId}};
  assert.equal(c.belongs(ctx), true);
  assert.deepEqual(c.hint(ctx), {appendContext:args.line});
  const params = {action:"send", message:"sample", target, channel:"qqbot"};
  const request = {toolName:"message", toolCallId, params};
  const envelope = {to:target, content:params.message};
  const facts = {id:eventId, sessionKey:sk, sessionId, runId, toolCallId};
  const route = {channel:"qqbot", accountId:"default", to:target, text:params.message, sessionKey:sk, agentId:"main", direct:true};
  const authorize = () => {
    assert.equal(c.tool(request, ctx), undefined);
    assert.equal(verify("authorized", facts, params), true);
    assert.equal(verify("route", facts, route), true);
  };
  const submit = () => {
    authorize();
    assert.equal(c.sending(envelope, ctx), undefined);
    assert.equal(verify("platform", facts), true);
    assert.equal(verify("platform", facts), false);
  };
  const finish = async (fields = {}) => {
    settled.resolve({executionStarted:true, status:"completed", ...fields});
    return await result;
  };
  return {...state, args, ctx, params, request, envelope, observed, authorize, submit, finish, facts, verify, route};
}

test("QQ heartbeat gate uses the intersection of registered sessions, room access and owner guard", () => {
  const {controller:c, qq, guard, system} = setup();
  assert.equal(c.available(primary), true);
  assert.equal(c.available(direct), true);
  const outside = "e".repeat(32);
  qq.groups[outside] = {};
  guard.config.unifiedTools.groups.push(outside);
  assert.equal(c.available(session(outside)), false);
  qq.groups[group].enabled = false;
  assert.equal(c.available(primary), false);
  assert.equal(c.available(session(second)), true);
  qq.groups[group].enabled = true;
  guard.config.unifiedTools.groups = [second];
  assert.equal(c.available(primary), false);
  qq.allowFrom = [];
  assert.equal(c.available(direct), false);
  qq.groups["*"] = {allowFrom:[]};
  assert.equal(c.available(session(second)), false);
  delete qq.groups["*"];
  delete system.qqProactiveEvent;
  assert.equal(c.inScope(session(second)), true);
  assert.equal(c.available(session(second)), false);
  guard.enabled = false;
  assert.equal(c.inScope(session(second)), false);
  c.stop();
});

test("QQ heartbeat gate isolates ordinary turns, silences and unverified completions", async () => {
  const s = await begin();
  assert.equal(s.controller.tool({toolName:"message"}, {sessionKey:session(second)})?.block, true);
  assert.equal((await s.controller.run(s.args)).reason, "busy");
  const silent = await s.finish({deliverySuppressionReason:"silent"});
  assert.equal(silent.reason, "silent");
  assert.equal(silent.sent, false);
  assert.equal(silent.hinted, true);
  assert.equal(s.controller.belongs({sessionKey:primary, trigger:"user", runId:"ordinary"}), false);
  assert.equal(s.controller.tool(s.request, {sessionKey:primary, trigger:"user", runId:"ordinary"}), undefined);
  assert.equal(s.controller.tool(s.request, s.ctx).block, true);
  const clean = await (await begin()).finish();
  assert.equal(clean.reason, "completed");
  assert.equal(clean.sent, false);
});

test("QQ heartbeat gate classifies failed message tools before platform handoff even on a completed ticket", async () => {
  for (const fault of ["quote", "media", "different recipient", "route rejected", "no callback"]) {
    const s = await begin();
    if (fault === "quote") s.params.replyToId = "event";
    if (fault === "media") s.params.media = "fixture";
    if (fault === "different recipient") s.params.target = "qqbot:group:" + second;
    if (fault === "route rejected") {
      assert.equal(s.controller.tool(s.request, s.ctx), undefined);
      assert.equal(s.verify("authorized", s.facts, s.params), true);
      assert.equal(s.verify("route", s.facts, {...s.route, replyTo:"event"}), false);
    } else if (fault === "no callback") {
      assert.equal(s.controller.tool(s.request, s.ctx), undefined);
    } else {
      assert.equal(s.controller.tool(s.request, s.ctx).block, true);
    }
    const result = await s.finish({deliverySuppressionReason:"silent"});
    assert.equal(result.reason, "failed", fault);
    assert.equal(result.sent, false);
    assert.equal(result.attempted, false);
    assert.equal(s.observed.some(status => status.platformAttempted === true), false);
  }
});

test("QQ heartbeat gate requires a platform receipt bound to the approved run and target", async () => {
  for (const sk of [primary, direct]) {
    const s = await begin(sk);
    s.submit();
    assert.equal(s.controller.tool(s.request, s.ctx).block, true);
    assert.equal(s.controller.sending(s.envelope, s.ctx).cancel, true);
    s.controller.sent({...s.envelope, success:true, messageId:"receipt"}, s.ctx);
    const result = await s.finish();
    assert.equal(result.reason, "delivered");
    assert.equal(result.sent, true);
    assert.equal(result.platformAttempted, true);
  }
  const s = await begin();
  s.submit();
  s.controller.after({...s.request, result:{details:{messageDelivery:{
    status:"settled", partialDelivery:false, primaryPlatformMessageId:"receipt",
  }}}}, s.ctx);
  assert.equal((await s.finish()).reason, "delivered");
});

test("QQ heartbeat gate keeps ambiguous platform outcomes unconfirmed", async () => {
  for (const event of [
    null, {success:false}, {success:true, messageId:"unknown"},
    {success:true, messageId:"receipt", to:"qqbot:group:" + second},
    {success:true, messageId:"receipt", runId:"other-run"},
  ]) {
    const s = await begin();
    s.submit();
    if (event) s.controller.sent({...s.envelope, ...event}, s.ctx);
    const outcome = await s.finish();
    assert.equal(outcome.reason, "unconfirmed");
    assert.equal(outcome.sent, null);
    assert.equal(outcome.attempted, true);
  }
});

test("QQ heartbeat gate rechecks scope before sending and cancels pending work on user activity or shutdown", async () => {
  const s = await begin();
  s.authorize();
  s.qq.groups[group].enabled = false;
  assert.equal(s.controller.sending(s.envelope, s.ctx).cancel, true);
  assert.equal((await s.finish()).reason, "config_changed");
  for (const cause of ["user", "stop"]) {
    const run = await begin();
    if (cause === "user") run.controller.cancel(primary);
    else run.controller.stop();
    const outcome = await run.finish();
    assert.equal(outcome.reason, "aborted");
    assert.equal(outcome.sent, false);
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { createSiteQQProactiveEvents111, requireScopedQQAction111 }
  from "../patches/qq-heartbeat-2026.12.3/host/event-scope.mjs";
import { hunks, runner, tools } from "../patches/qq-heartbeat-2026.12.3/host/hunks.mjs";

// Only the distributed fragments run here, using artificial values and callbacks.
const gate = "qq-group-followup-gate", guard = "qq-group-owner-guard", channel = "openclaw-qqbot";
const hash = s => createHash("sha256").update(s).digest("hex");
const group = "ab".repeat(16), owner = "cd".repeat(16), other = "de".repeat(16);
const prefix = "agent:main:qqbot:group:";
const denied = { code: "QQ_PROACTIVE_DENIED" };

function harness(t, direct = false) {
  const lifecycle = new AbortController(), request = new AbortController();
  t.after(() => lifecycle.abort());
  const instance = { acceptingCalls: true, lifecycle };
  const sessionKey = direct ? "agent:main:main" : prefix + group;
  const groupPolicy = { enabled: true };
  const qqbot = {
    enabled: true, dmPolicy: "allowlist", allowFrom: [owner.toUpperCase()],
    groupPolicy: "open", groups: { [group]: groupPolicy },
  };
  const unifiedTools = { enabled: true, groups: [group] };
  const entries = { [gate]: {}, [guard]: { config: { unifiedTools } }, [channel]: {} };
  const config = { plugins: { entries }, channels: { qqbot } };
  const registry = {
    plugins: [gate, guard, channel].map(id => ({ id, enabled: true, origin: "config", status: "loaded" })),
    channels: [{ plugin: { id: "qqbot" }, pluginId: channel, resolveChannelRuntime() {} }],
    typedHooks: [[gate, "before_prompt_build"], [gate, "before_tool_call"], [guard, "before_tool_call"]]
      .map(([pluginId, hookName]) => ({ pluginId, hookName, handler() {} })),
  };
  const target = {
    agentId: "main", sessionKey, sessionId: randomUUID(), lifecycleRevision: 1,
    storePath: "synthetic", chatType: direct ? "direct" : "group", toolsAllow: ["message"],
    deliveryContext: { channel: "qqbot", accountId: "default", to: direct ? "qqbot:c2c:" + owner : "qqbot:group:" + group },
  };
  const gateway = () => instance;
  const env = {
    ownerHash: hash(owner), groupHashes: [hash(group)], hash, uuid: randomUUID,
    registry: () => registry, owner: () => registry, epoch: () => () => true,
    instance: () => instance, active: () => true, borrowed: () => false, installed: () => true,
    gateway: () => gateway, scope: () => ({ pluginId: gate, assertSystemOwnerCurrent() {} }),
    loadCapture: async () => async (agent, key, { producerPolicy, assertCurrent }) => {
      assertCurrent();
      assert.equal(agent, "main");
      assert.equal(key, sessionKey);
      assert.deepEqual(producerPolicy.toolsAllow, ["message"]);
      return target;
    },
  };
  const runtime = createSiteQQProactiveEvents111(env);
  const queued = [], result = Promise.withResolvers();
  const receipt = { accepted: Promise.resolve(), settled: result.promise, cancel: () => request.abort() };
  const enqueue = runtime.bind(() => {}, (body, options) => {
    queued.push({ body, options });
    return receipt;
  });
  const context = {
    record: registry.plugins[0], qqProactiveFull: true, currentRegistry: () => registry,
    system: { enqueueSessionEvent: enqueue }, assertRuntimeCurrent() {},
    state: { registryParams: { runtime: { config: { current: () => config } } } },
  };
  const surface = () => runtime.surface(context, fn => fn());
  const api = surface().qqProactiveEvent;
  const prepare = (args = {}) => api.prepare({ sessionKey, signal: request.signal, ...args });
  return { surface, prepare, context, groupPolicy, target, env, queued, registry, receipt, qqbot,
    request, lifecycle, unifiedTools, settle: result.resolve };
}

test("only the eligible full plugin gets the scoped API", t => {
  const h = harness(t);
  h.context.qqProactiveFull = false;
  assert.equal(h.surface(), undefined);
  h.context.qqProactiveFull = true;
  h.env.installed = () => false;
  assert.equal(h.surface(), undefined);
  h.env.installed = () => true;
  h.context.system.enqueueSessionEvent = () => {};
  assert.equal(h.surface(), undefined);
});

test("scope requires guard hooks, channel policy, eligible group and captured message permission", async t => {
  const h = harness(t);
  await assert.rejects(h.prepare({ text: "extra" }), { code: "invalid-request" });
  await assert.rejects(h.prepare({ sessionKey: prefix + other }), { code: "invalid-session" });
  h.unifiedTools.groups = [];
  await assert.rejects(h.prepare(), { code: "group-policy" });
  h.unifiedTools.groups = [group];
  h.qqbot.accounts = {};
  await assert.rejects(h.prepare(), { code: "channel-unavailable" });
  delete h.qqbot.accounts;
  h.target.toolsAllow = [];
  await assert.rejects(h.prepare(), { code: "message-unavailable" });
  h.target.toolsAllow = ["message", "extra"];
  await assert.rejects(h.prepare(), { code: "message-unavailable" });
  h.target.toolsAllow = ["message"];
  h.registry.typedHooks.pop();
  await assert.rejects(h.prepare(), { code: "guard-unavailable" });
  assert.equal(h.queued.length, 0);
});

test("private events require the local owner both in the policy and in the captured route", async t => {
  const h = harness(t, true);
  h.qqbot.allowFrom = [other];
  await assert.rejects(h.prepare(), { code: "private-policy" });
  h.qqbot.allowFrom = [owner];
  h.target.deliveryContext.to = "qqbot:c2c:" + other;
  await assert.rejects(h.prepare(), { code: "route-mismatch" });
  h.target.deliveryContext.to = "qqbot:c2c:" + owner;
  const ticket = await h.prepare();
  assert.equal(ticket.start(), h.receipt);
  assert.equal(h.queued[0].options.deliver, false);
});

test("replacing a captured session or canceling a pending event prevents dispatch", async t => {
  const h = harness(t);
  const ticket = await h.prepare();
  await assert.rejects(h.prepare(), { code: "already-active" });
  h.target.lifecycleRevision++;
  assert.throws(ticket.start, { code: "session-changed" });
  const again = await h.prepare();
  h.request.abort();
  assert.throws(again.start, { code: "expired-event" });
  assert.equal(h.queued.length, 0);
});

test("canceling a stalled capture releases the session", async t => {
  const h = harness(t), original = h.env.loadCapture;
  h.env.loadCapture = () => new Promise(() => {});
  const pending = h.prepare();
  h.request.abort();
  await assert.rejects(pending, { code: "expired-event" });
  h.env.loadCapture = original;
  assert.ok(await h.prepare({ signal: new AbortController().signal }));
});

function bind(ticket, target, verify) {
  const runId = randomUUID(), caller = { runId };
  const opts = {
    runId, trigger: "event", agentId: "main", agentSessionKey: target.sessionKey, sessionId: ticket.sessionId,
    inputProvenance: { kind: "internal_system", sourceTool: "plugin", runId: ticket.eventId },
  };
  const active = ticket.bind(runId, verify);
  const take = (extras = {}, context = caller) => requireScopedQQAction111(
    { ...opts, ...extras }, "call", { action: "send" }, context);
  return { active, take };
}

// Synthetic adapter stubs compile only the package's own hunk text.
const toolOptions = new Function("event111", "j", "V", "return ({" + hunks[tools][4][1] + "});");
const route = new Function("c", "m", "p", "x", "n", `
  const r="qqbot", a="default", y=undefined, l="main", b=undefined, v=undefined, o=false;
  const i={id:r,outbound:{deliveryMode:"direct"}};
  ${hunks[runner][1][1]} }
`);
const reply = new Function("c", "n", "r", "resolveAndApplyOutboundReplyToId",
  hunks[runner][2][1] + "});return _;");

test("one bound event reaches an artificial platform callback once, after both checks", async t => {
  const h = harness(t);
  const ticket = await h.prepare();
  ticket.start();
  assert.throws(ticket.start, { code: "invalid-start" });
  const [{ body, options }] = h.queued;
  assert.match(body, /NO_REPLY/);
  assert.equal(options.deliver, false);
  assert.equal(options.contextKey, ticket.eventId);
  assert.equal(options.sourceRunId, ticket.eventId);
  assert.equal(options.expectedTarget, h.target);
  const stages = [];
  const { active, take } = bind(ticket, h.target, (stage, facts, data) => {
    stages.push(stage);
    assert.equal(facts.sessionId, ticket.sessionId);
    if (stage === "route") return data.to === h.target.deliveryContext.to &&
      data.direct && !data.media && !data.unsafe && !data.replyTo && !data.threadId;
    return true;
  });
  assert.throws(() => take({ jobId: "scheduled" }), denied);
  assert.throws(() => take({ sessionId: "stale" }), denied);
  assert.throws(() => take({ inputProvenance: {} }), denied);
  assert.throws(() => take({}, { runId: "different" }), denied);
  const event = take();
  assert.throws(take, denied);
  assert.throws(() => event.route({}), denied);
  let checks = 0;
  const params = toolOptions(event, {}, () => checks++);
  params.assertDirectAdapterHandoff = () => checks++;
  params.sessionKey = h.target.sessionKey;
  assert.equal(params.skipQueue, true);
  assert.equal(active(), false);
  await event.invoke(async () => {
    assert.throws(event.platform, denied);
    await Promise.resolve();
    assert.equal(active(), true);
    route(params, { message: "sample", payload: { text: "sample" } }, h.target.deliveryContext.to, {}, {});
    await params.onPlatformSendDispatch();
    assert.throws(event.platform, denied);
  });
  assert.equal(checks, 2);
  assert.deepEqual(stages, ["authorized", "current", "route", "platform"]);
  assert.equal(active(), false);
  assert.throws(() => event.invoke(() => {}), denied);
  h.settle();
  await h.receipt.settled;
  assert.throws(event.current, denied);
  assert.throws(take, denied);
});

test("revoked policy and guard rejection stop subsequent dispatch", async t => {
  const h = harness(t);
  const ticket = await h.prepare();
  ticket.start();
  const { take } = bind(ticket, h.target, () => true);
  const event = take();
  h.groupPolicy.enabled = false;
  assert.throws(event.current, { code: "group-policy" });
  h.lifecycle.abort();
  assert.throws(event.current, denied);
  const blocked = harness(t), next = await blocked.prepare();
  next.start();
  const rejected = bind(next, blocked.target, () => false);
  assert.throws(rejected.take, denied);
});

test("runner exposes explicit replies, attachments and unsafe payloads for the gate to reject", () => {
  let facts;
  const c = {
    siteQQText111: data => { facts = data; }, forceCoreDelivery: true, skipQueue: true,
    assertDirectAdapterHandoff() {}, onPlatformSendDispatch() {},
  };
  const m = { message: "sample", payload: { text: "sample", mediaUrl: "synthetic" } };
  route(c, m, "synthetic", { replyToId: "explicit" }, { filePath: "synthetic" });
  assert.equal(facts.replyTo, "explicit");
  assert.equal(facts.media, true);
  assert.equal(facts.unsafe, true);
  assert.throws(() => route({ ...c, skipQueue: false }, m), /Missing proactive boundary/);
});

test("scheduled event IDs do not turn into reply IDs, explicit references remain visible", () => {
  const context = Object.freeze({ replyToMode: "all", messageId: "timer-event" });
  const resolve = (params, { toolContext }) =>
    params.replyTo ?? (toolContext?.replyToMode === "all" ? toolContext.messageId : undefined);
  const scoped = { siteQQText111() {}, toolContext: context };
  assert.equal(reply(scoped, {}, "qqbot", resolve), undefined);
  assert.equal(reply(scoped, { replyTo: "explicit" }, "qqbot", resolve), "explicit");
  assert.equal(reply(scoped, {}, "another", resolve), "timer-event");
  assert.equal(reply({ toolContext: context }, {}, "qqbot", resolve), "timer-event");
  assert.equal(reply({ ...scoped, siteQQText111: true }, {}, "qqbot", resolve), "timer-event");
  assert.equal(context.replyToMode, "all");
  assert.equal(requireScopedQQAction111({ runId: "normal" }), undefined);
  const ordinary = toolOptions(undefined, {}, () => {});
  assert.equal(ordinary.skipQueue, false);
  assert.equal(ordinary.siteQQText111, undefined);
  assert.equal(ordinary.onPlatformSendDispatch, undefined);
});

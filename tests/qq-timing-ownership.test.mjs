import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createQqReplyTiming, qqDeliveryFromLogs, qqHistoryScope } from "../qq-reply-timing.mjs";

const group = "ab".repeat(16), other = "cd".repeat(16);
const target = "qqbot:group:" + group, key = "agent:example:" + target;
const at = Date.UTC(2025, 7, 1), incoming = "fixture-input", outgoing = "fixture-output";
const hash = text => createHash("sha256").update(text).digest("hex");

function fixture() {
  const input = { role: "user", timestamp: at, content: "question", __openclaw: {
    id: "trigger", runId: "run", senderIdentity: { pluginId: "qqbot", accountId: "default" },
    transport: { channel: "qqbot", accountId: "default", messageId: incoming },
  } };
  const reply = { role: "assistant", timestamp: at + 700, content: "answer", __openclaw: {
    id: 91, runId: "run", transport: {
      channel: "qqbot", accountId: "default", replyToId: incoming, messageId: outgoing,
    },
  } };
  const session = { key, sessionId: "generation", lastChannel: "qqbot", lastAccountId: "default",
    deliveryContext: { channel: "qqbot", accountId: "default", to: target } };
  const raw = { sessionKey: key, sessionId: session.sessionId, messages: [input, reply] };
  const request = { raw, session, sessionKey: key, messageId: "91", includeHost: true };
  const calls = [];
  const rows = [["received", 0], ["first-partial", 420], ["qq-send-ok", 750]].map(([phase, elapsed]) => ({
    phase, elapsed, id: incoming, at: at + elapsed, group, accountId: "default", prefix: "[qqbot] [default] ",
  }));
  const logs = {
    async refresh() { calls.push("refresh"); return { status: "ready" }; },
    recordsFor(id, date) {
      calls.push("lookup");
      assert.equal(id, incoming);
      assert.equal(date, at);
      return rows;
    },
  };
  const hostPhases = async () => { calls.push("audit"); return { state: "matched" }; };
  return {
    input, reply, request, session, raw, rows, calls,
    changeKey(value) { request.sessionKey = raw.sessionKey = session.key = value; },
    read: receiptsDir => createQqReplyTiming({ logs, hostPhases, receiptsDir })(request),
    badge: () => qqDeliveryFromLogs(logs, input, request.sessionKey, request.session, reply.__openclaw),
  };
}

async function receiptFile(t, to, messageId = outgoing) {
  const dir = await mkdtemp(join(tmpdir(), "qq-timing-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const key = hash(JSON.stringify(["default", to, incoming]));
  const item = { type: "delivery", state: "confirmed", messageId, preparedAt: at + 710, confirmedAt: at + 740 };
  await writeFile(join(dir, key + ".json"), JSON.stringify({ v: 1, key, operations: { [hash("fixture")]: item } }));
  return dir;
}

function unassigned(result, status = "unknown") {
  assert.equal(result.status, status);
  assert.equal(result.deliverySource, null);
  assert.equal(result.deliveryScope, null);
  assert.equal(result.firstDeliveryAt, null);
  assert.equal(result.hostTiming, undefined);
  assert.ok(Object.values(result.phases).every(value => value === null));
}

for (const [label, change] of [
  ["different session key", v => v.session.key += "-other"],
  ["session channel", v => v.session.channel = "other"],
  ["last channel", v => v.session.lastChannel = "other"],
  ["non-string channel", v => v.session.deliveryContext.channel = 17],
  ["alternate channel", v => v.session.delivery = { context: { channel: "other" } }],
  ["sender plugin", v => v.input.__openclaw.senderIdentity.pluginId = "other"],
  ["inbound channel", v => v.input.__openclaw.transport.channel = "other"],
  ["reply channel", v => v.reply.__openclaw.transport.channel = "other"],
  ["session account", v => v.session.accountId = "other"],
  ["last account", v => v.session.lastAccountId = "other"],
  ["alternate account", v => v.session.delivery = { context: { accountId: "other" } }],
  ["origin account", v => v.session.origin = { accountId: "other" }],
  ["numeric account", v => v.session.deliveryContext.accountId = 0],
  ["unsafe account", v => v.session.deliveryContext.accountId = "not an account"],
  ["inbound account", v => v.input.__openclaw.transport.accountId = "other"],
  ["outbound account", v => v.reply.__openclaw.transport.accountId = "other"],
  ["sender account", v => v.input.__openclaw.senderIdentity.accountId = "other"],
  ["account in key", v => v.changeKey(key.replace("qqbot:", "qqbot:secondary:"))],
  ["target in primary context", v => v.session.deliveryContext.to = "group:" + other],
  ["target in alternate context", v => v.session.delivery = { context: { to: "group:" + other } }],
  ["origin target", v => v.session.origin = { to: "group:" + other }],
  ["last target", v => v.session.lastTo = "group:" + other],
  ["reply target", v => v.reply.__openclaw.transport.to = "group:" + other],
  ["non-string target", v => v.session.deliveryContext.to = {}],
  ["session key as target", v => v.session.deliveryContext.to = key],
  ["bare private ID as group", v => v.session.deliveryContext.to = group],
  ["mixed target scopes", v => v.session.deliveryContext.to = "qqbot:group:c2c:" + group],
  ["mixed session scopes", v => v.changeKey(key.replace("group:", "group:c2c:"))],
  ["unknown session scope", v => v.changeKey(key.replace("group:", "other:"))],
  ["invalid target without a channel", v => {
    delete v.session.deliveryContext.channel;
    v.session.deliveryContext.to = "invalid";
  }],
  ["wrong run", v => v.reply.__openclaw.runId = "retry"],
  ["wrong parent", v => v.reply.__openclaw.transport.replyToId = "previous"],
  ["malformed outbound ID", v => v.reply.__openclaw.transport.messageId = "bad id"],
]) {
  test("conflicting " + label + " prevents association before a lookup", async () => {
    const v = fixture();
    change(v);
    unassigned(await v.read());
    assert.equal(v.badge(), "conflict");
    assert.deepEqual(v.calls, []);
  });
}

for (const [label, change] of [
  ["exact context", () => {}],
  ["mixed case", v => v.session.deliveryContext.to = "GROUP:" + group.toUpperCase()],
  ["omitted session", v => delete v.request.session],
  ["omitted destination", v => delete v.session.deliveryContext.to],
  ["omitted sender identity", v => delete v.input.__openclaw.senderIdentity],
  ["missing primary channel", v => delete v.session.deliveryContext.channel],
  ["empty destination and matching origin", v => {
    v.session.deliveryContext.to = "";
    v.session.origin = { to: "group:" + group };
  }],
  ["legacy delivery context", v => {
    v.session.delivery = { context: v.session.deliveryContext };
    delete v.session.deliveryContext;
  }],
  ["consistent aliases", v => {
    v.session.lastTo = "group:" + group.toUpperCase();
    v.session.origin = { to: "QQBOT:GROUP:" + group };
  }],
  ["explicit default key", v => v.changeKey(key.replace("qqbot:", "qqbot:default:"))],
]) {
  test("valid " + label + " retains its group evidence", async () => {
    const v = fixture();
    change(v);
    const result = await v.read();
    assert.equal(result.deliverySource, "qq_send_log");
    assert.equal(result.phases.deliveredMs, 750);
    assert.equal(result.phases.firstTextMs, 420);
    assert.equal(result.hostTiming.state, "matched");
    assert.deepEqual(v.calls, ["refresh", "lookup", "audit"]);
    assert.equal(v.badge(), "sent");
    assert.doesNotMatch(JSON.stringify(result), /fixture-|qqbot:|generation|default/);
  });
}

test("changed generation and duplicate IDs across roles cannot select a reply", async () => {
  const changed = fixture();
  changed.session.sessionId = "other";
  unassigned(await changed.read(), "not_found");
  assert.deepEqual(changed.calls, []);
  for (const id of [91, "91"]) for (const role of ["assistant", "user", "system", "toolResult"]) {
    const v = fixture();
    v.raw.messages.unshift({ role, timestamp: at - 50, __openclaw: { id } });
    unassigned(await v.read());
    assert.deepEqual(v.calls, []);
  }
});

test("replayed inputs on either side are distinct from user-shaped tool results", async () => {
  for (const earlier of [true, false]) {
    const v = fixture(), copy = structuredClone(v.input);
    copy.__openclaw.id = "retry";
    copy.__openclaw.runId = "another-run";
    if (earlier) v.raw.messages.unshift(copy);
    else v.raw.messages.push(copy);
    unassigned(await v.read());
    assert.deepEqual(v.calls, []);
  }
  const v = fixture();
  v.raw.messages.splice(1, 0,
    { role: "assistant", timestamp: at + 40, content: [{ type: "toolCall", id: "read" }] },
    { ...v.input, timestamp: at + 120, content: [{ type: "tool_result", tool_use_id: "read" }] });
  const result = await v.read();
  assert.equal(result.phases.toolMs, 80);
  assert.equal(result.phases.firstTextMs, 420);
});

test("same source in a different group cannot borrow either a log or a receipt", async t => {
  const dir = await receiptFile(t, target), a = fixture(), b = fixture();
  b.changeKey(key.replace(group, other));
  b.session.deliveryContext.to = "group:" + other;
  b.request.includeHost = false;
  const [left, right] = await Promise.all([a.read(dir), b.read(dir)]);
  assert.equal(left.deliverySource, "receipt");
  assert.equal(left.firstDeliveryAt, at + 740);
  unassigned(right);
});

test("two real ingress times prevent turn-wide receipt and audit fallback", async t => {
  const dir = await receiptFile(t, target), v = fixture();
  v.rows.push({ ...v.rows[0], at: at + 40 });
  delete v.reply.__openclaw.transport.messageId;
  unassigned(await v.read(dir));
  assert.equal(v.badge(), "conflict");
  assert.ok(!v.calls.includes("audit"));
});

test("an explicit log account cannot override a conflicting source prefix", async () => {
  for (const prefix of ["[qqbot:secondary] ", "[qqbot] [secondary] "]) {
    const v = fixture();
    v.request.includeHost = false;
    for (const row of v.rows) row.prefix = prefix;
    unassigned(await v.read());
    assert.notEqual(v.badge(), "sent");
  }
});

test("private aliases with omitted account share only the matching direct receipt", async t => {
  const to = "qqbot:c2c:" + group, dir = await receiptFile(t, to);
  for (const scope of ["direct", "c2c", "dm", "default:direct", "direct:c2c"]) {
    const v = fixture();
    v.changeKey("agent:example:qqbot:" + scope + ":" + group);
    delete v.input.__openclaw.senderIdentity;
    delete v.input.__openclaw.transport.accountId;
    delete v.reply.__openclaw.transport.accountId;
    delete v.reply.__openclaw.transport.channel;
    delete v.request.session;
    assert.equal(qqHistoryScope(v.request.sessionKey), "c2c");
    const result = await v.read(dir);
    assert.equal(result.deliverySource, "receipt");
    assert.equal(result.deliveryScope, "reply");
    assert.equal(result.firstDeliveryAt, at + 740);
    assert.equal(result.phases.firstTextMs, null);
    assert.equal(v.badge(), null);
    assert.deepEqual(v.calls, []);
  }
});

test("ambiguous targets cannot inherit an incidental transport destination", async t => {
  const v = fixture(), dir = await receiptFile(t, target);
  v.changeKey("agent:example:main");
  delete v.session.deliveryContext.to;
  v.reply.__openclaw.transport.to = target;
  unassigned(await v.read(dir));
  assert.equal(v.badge(), "unresolved");
  assert.deepEqual(v.calls, []);
});

test("a stale last channel and target cannot assign an unscoped session to a group", async t => {
  const v = fixture(), dir = await receiptFile(t, target);
  v.changeKey("agent:example:main");
  delete v.session.deliveryContext;
  v.session.lastTo = target;
  assert.equal(qqHistoryScope(v.request.sessionKey, v.session), undefined);
  unassigned(await v.read(dir));
  assert.equal(v.badge(), "unresolved");
  assert.deepEqual(v.calls, []);
});

test("missing ingress date cannot borrow the assistant timestamp for a log or audit query", async () => {
  const v = fixture();
  delete v.input.timestamp;
  unassigned(await v.read());
  assert.deepEqual(v.calls, []);
});

test("a reply fragment can use its own receipt but no turn-wide group phases", async t => {
  const v = fixture(), dir = await receiptFile(t, target);
  const sibling = structuredClone(v.reply);
  sibling.__openclaw.id = "second";
  sibling.__openclaw.transport.messageId = "sibling";
  v.raw.messages.push(sibling);
  const exact = await v.read(dir);
  assert.equal(exact.deliveryScope, "reply");
  assert.equal(exact.firstDeliveryAt, at + 740);
  assert.ok(Object.values(exact.phases).every(value => value === null));
  v.request.messageId = "second";
  unassigned(await v.read(dir));
  assert.deepEqual(v.calls, []);
});

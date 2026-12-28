// Exercise the actual read handlers with a synthetic gateway. Do not start the console.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { appendFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHistoryWindow } from "../history-window.mjs";
import { createConsoleLogs } from "../console-logs.mjs";
import { createQqReplyTiming, qqDeliveryFromLogs, qqHistoryScope, isQqToolPlan } from "../qq-reply-timing.mjs";
import { estimateRecord } from "../usage-pricing.mjs";
import { messageUsage } from "../message-usage.mjs";

const source = readFileSync(new URL("../server.mjs", import.meta.url), "utf8").replaceAll("\r\n", "\n");
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert(a >= 0 && b > a, start);
  return source.slice(a, b);
}
const line = start => section(start, "\n");
const code = [
  ...["cookieSid", "authed", "qi", "publicModelId", "httpErr"].map(name => line("const " + name + " = ")),
  section("const SECRET = ", "// qq-send-ok"),
  section("function sendOkIds() {", "// ---------- 主机指标"),
  section("const traceStamp = ", "// End single-reply projection."),
  "const chatAttIdx = { load: loadAttachments,", section("  merge(key, ", "\n};"), "};",
  "const routes = {", section('  "GET /api/history":', '  "POST /api/send":'), "};",
  "return { routes, historyWindows, rememberSecret };",
].join("\n");

const epoch = Date.UTC(2025, 6, 1);
const group = "ab".repeat(16), key = "agent:example:qqbot:group:" + group;
const session = { key, sessionId: "generation", deliveryContext: {
  channel: "qqbot", accountId: "example", to: "qqbot:group:" + group,
} };
const trigger = { role: "user", timestamp: epoch, content: "example question",
  __openclaw: { id: "question", runId: "run", transport: { channel: "qqbot", messageId: "inbound" } } };
const step = { role: "assistant", timestamp: epoch + 100, __openclaw: { id: "step", runId: "run" },
  content: ["a", "b"].map(id => ({ type: "toolCall", name: "read", id, arguments: { password: "fixture-hidden" } })) };
const results = [
  { role: "toolResult", toolCallId: "a", timestamp: epoch + 220, content: "fixture-output" },
  { role: "user", timestamp: epoch + 300, content: [{ type: "tool_result", tool_use_id: "b", content: "ok", is_error: true }] },
];
const answer = { role: "assistant", timestamp: epoch + 500, content: "example answer",
  model: "gpt-6-luna@profile:fixture-profile", provider: "openai",
  usage: { input: 10, output: 5, cacheRead: 5, cacheWrite: 0, totalTokens: 20, cost: { total: 12345 } },
  __openclaw: { id: "answer", runId: "run", transport: { channel: "qqbot", replyToId: "inbound" } } };
const logLine = (phase, ms, extra = "") => JSON.stringify({
  time: new Date(epoch + ms).toISOString(),
  message: "[qqbot:example] [qq-latency] id=inbound group=" + group.slice(0, 6) +
    " phase=" + phase + " elapsedMs=" + ms + extra,
}) + "\n";

async function setup(t, messages = [trigger, step, ...results, answer]) {
  const dir = await mkdtemp(join(tmpdir(), "history-evidence-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "openclaw-2025-07-01.log");
  const sid = "a".repeat(64), sessions = new Map([[sid, Number.MAX_SAFE_INTEGER]]);
  const req = { headers: { cookie: "hs_sid=" + sid } };
  const state = { loads: 0, attachments: [], scans: [], audits: 0, now: epoch + 1000, sessions: [structuredClone(session)],
    raw: { sessionKey: key, sessionId: session.sessionId, messages: structuredClone(messages) } };
  const logs = createConsoleLogs({ logDir: dir, now: () => state.now, minScanGapMs: 0, onScan: s => state.scans.push(s) });
  const deps = {
    sessions, messageUsage, isQqToolPlan, qqDeliveryFromLogs, qqHistoryScope, consoleLogs: logs, traceEstimateRecord: estimateRecord,
    qqReplyTiming: createQqReplyTiming({ logs, receiptsDir: dir, async hostPhases() { state.audits++; } }),
    createHistoryWindow: opts => createHistoryWindow({ ...opts, now: () => state.now }),
    senderOf: () => null, loadAttachments: () => state.attachments, upMeta: () => null, upPub: v => v,
    qqAvatars: { sender: () => null }, need() {}, cached: (k, ttl, load) => load(),
    async call(method) {
      if (method === "sessions.list") return { sessions: state.sessions };
      assert.equal(method, "chat.history");
      state.loads++;
      await state.onRead?.();
      return structuredClone(state.raw);
    },
  };
  const { routes, historyWindows, rememberSecret } = new Function(...Object.keys(deps), code)(...Object.values(deps));
  const get = (path, options = {}) => routes["GET /api/" + path]({
    searchParams: new URLSearchParams({ key, id: "answer", ...options }),
  }, null, req);
  return { state, historyWindows, rememberSecret, get, file, dir, logs, expire: () => sessions.delete(sid) };
}

test("a late QQ send marker updates a cached page and only a single reply trace", async t => {
  const h = await setup(t);
  await writeFile(h.file, logLine("received", 0) + logLine("first-partial", 60));
  const first = await h.get("history", { limit: 1 });
  assert.equal(first.messages[0].delivery, "unknown");
  const added = logLine("qq-send-ok", 620, " sendMs=83");
  await appendFile(h.file, added);
  const second = await h.get("history", { limit: 1 });
  assert.equal(second.messages[0].deliveryReason, "qq-send-ok");
  assert.equal(second.messages[0].model, "gpt-6-luna");
  assert.equal(h.state.scans.at(-1).bytes, Buffer.byteLength(added));
  const trace = await h.get("chat/reply-trace", { at: answer.timestamp });
  assert.equal(h.state.scans.at(-1).bytes, 0);
  assert.equal(h.state.loads, 1);
  assert.equal(trace.scope, "turn");
  assert.deepEqual(trace.tools, { count: 2, timed: 2, failed: 1, voice: false, ms: 200 });
  assert.deepEqual(trace.delivery, { status: "qq_send_log", scope: "turn", at: epoch + 620, afterMs: 620, firstSendMs: 83 });
  assert.equal(trace.phases.firstTextMs, 60);
  assert.equal(trace.phases.firstTokenMs, null);
  assert.equal(trace.usage.totalTokens, 20);
  assert.equal(trace.billing, "unknown");
  assert.equal(trace.estimate.usd, estimateRecord({ ...answer, model: "gpt-6-luna" }).cost.total);
  assert.doesNotMatch(JSON.stringify(trace), /fixture-|example |inbound|12345|qqbot:/);
  assert.equal((await h.get("chat/reply-trace", { at: trigger.timestamp })).status, "not_found");
  h.state.now += 40 * 60_000;
  const stale = await h.get("chat/reply-trace");
  assert.equal(stale.logStatus, "stale");
  assert.equal(stale.delivery.status, "unknown");
  assert.equal(stale.phases.firstTextMs, null);
});

test("replayed inbound IDs cannot attach confirmation to another reply", async t => {
  const h = await setup(t, [trigger, answer, { ...trigger, __openclaw: { ...trigger.__openclaw, id: "retry" } }]);
  await writeFile(h.file, logLine("qq-send-ok", 620));
  const page = await h.get("history", { around: "answer", limit: 1 });
  assert.equal(page.messages[0].turnConflict, true);
  assert.equal(page.messages[0].delivery, "unknown");
  assert.equal((await h.get("qq/reply-timing")).status, "unknown");
  assert.equal((await h.get("chat/reply-trace")).scope, "message");
});

test("an off-page gateway ID collision blocks history, detail and legacy timing", async t => {
  for (const role of ["user", "system", "assistant", "toolResult"]) {
    const collision = { role, timestamp: epoch - 20, content: "older", __openclaw: { id: "91" } };
    const selected = { ...answer, __openclaw: { ...answer.__openclaw, id: 91 } };
    const h = await setup(t, [collision, trigger, selected]);
    await writeFile(h.file, logLine("qq-send-ok", 620));
    const [row] = (await h.get("history", { limit: 1 })).messages;
    assert.equal(row.id, 91);
    assert.equal(row.turnConflict, true);
    assert.equal(row.delivery, "unknown");
    assert.equal((await h.get("chat/reply-trace", { id: "91", at: answer.timestamp })).status, "not_found");
    assert.equal((await h.get("qq/reply-timing", { id: "91" })).status, "unknown");
    assert.equal(h.state.audits, 0);
  }
});

for (const [name, change] of [
  ["alternate target", s => s.delivery = { context: { to: "group:" + "dd".repeat(16) } }],
  ["last account", s => s.lastAccountId = "another"],
  ["last channel", s => s.lastChannel = "another"],
  ["invalid destination", s => { delete s.deliveryContext.channel; s.deliveryContext.to = "invalid"; }],
  ["session generation", s => s.sessionId = "another"],
]) {
  test("cached history rechecks a changed " + name + " across all three readers", async t => {
    const h = await setup(t);
    await writeFile(h.file, logLine("received", 0) + logLine("first-partial", 60) + logLine("qq-send-ok", 620));
    const page = () => h.get("history", { limit: 1 });
    assert.equal((await page()).messages[0].deliveryReason, "qq-send-ok");
    assert.equal((await h.get("chat/reply-trace")).delivery.status, "qq_send_log");
    assert.equal((await h.get("qq/reply-timing")).deliverySource, "qq_send_log");
    const audits = h.state.audits;
    change(h.state.sessions[0]);
    const [row] = (await page()).messages;
    assert.equal(row.turnConflict, true);
    assert.equal(row.delivery, "unknown");
    const legacy = await h.get("qq/reply-timing");
    assert.equal(legacy.deliverySource, null);
    assert.equal(legacy.firstDeliveryAt, null);
    assert.ok(Object.values(legacy.phases).every(value => value === null));
    const detail = await h.get("chat/reply-trace");
    if (name === "session generation") {
      assert.equal(detail.status, "not_found");
      assert.equal(legacy.status, "not_found");
    } else {
      assert.equal(detail.delivery.status, "unknown");
      assert.equal(detail.phases.firstTextMs, null);
      assert.equal(detail.phases.receivedAt, null);
      assert.equal(detail.tools.ms, 200);
      assert.equal(detail.usage.totalTokens, 20);
    }
    assert.equal(h.state.audits, audits);
    assert.equal(h.state.loads, 1);
    h.state.sessions = [structuredClone(session)];
    assert.equal((await page()).messages[0].deliveryReason, "qq-send-ok");
  });
}

test("conflicting outbound account is never repaired by the final-reply inference", async t => {
  const altered = structuredClone(answer);
  altered.__openclaw.transport.accountId = "other";
  const h = await setup(t, [trigger, altered]);
  const row = (await h.get("history", { limit: 1 })).messages[0];
  assert.equal(row.turnConflict, true);
  assert.equal(row.delivery, "unknown");
  assert.equal((await h.get("chat/reply-trace")).delivery.status, "unknown");
  assert.equal((await h.get("qq/reply-timing")).status, "unknown");
  assert.equal(h.state.audits, 0);
});

test("a direct reply with no session listing uses the exact receipt without a group scan", async t => {
  const selected = structuredClone(answer);
  selected.__openclaw.transport.messageId = "outgoing";
  delete selected.__openclaw.transport.channel;
  const h = await setup(t, [trigger, step, ...results, selected]);
  const directKey = "agent:example:qqbot:direct:" + group, options = { key: directKey };
  h.state.sessions = [];
  delete h.state.raw.sessionKey;
  const sha = value => createHash("sha256").update(value).digest("hex");
  const ledger = sha(JSON.stringify(["default", "qqbot:c2c:" + group, "inbound"]));
  const delivery = { type: "delivery", state: "confirmed", messageId: "outgoing",
    preparedAt: epoch + 510, confirmedAt: epoch + 625 };
  await writeFile(join(h.dir, ledger + ".json"), JSON.stringify({ v: 1, key: ledger,
    operations: { [sha("operation")]: delivery } }));
  await writeFile(h.file, logLine("qq-send-ok", 620));
  const page = await h.get("history", { ...options, limit: 1 });
  assert.equal(page.channel, "qqbot");
  assert.equal(page.sessionKey, directKey);
  assert.equal(page.sendLogFrom, null);
  assert.equal(page.logSource, undefined);
  assert.notEqual(page.messages[0].deliveryReason, "qq-send-ok");
  const detail = await h.get("chat/reply-trace", options);
  const legacy = await h.get("qq/reply-timing", options);
  assert.deepEqual(detail.delivery, { status: "receipt", scope: "reply", at: epoch + 625, afterMs: null });
  assert.equal(detail.tools.ms, 200);
  assert.equal(legacy.firstDeliveryAt, epoch + 625);
  assert.equal(legacy.phases.toolMs, 200);
  assert.equal(legacy.phases.firstTextMs, null);
  assert.equal(h.state.audits, 0);
  assert.deepEqual(h.state.scans, []);
});

test("non-QQ pages still render local evidence and never read QQ timings", async t => {
  const origin = { ...trigger, __openclaw: { id: "question", runId: "run" } };
  const selected = { ...answer, __openclaw: { id: "answer", runId: "run" } };
  const h = await setup(t, [origin, step, ...results, selected]);
  const options = { key: "agent:example:main" };
  h.state.raw.sessionKey = options.key;
  h.state.sessions = [{ key: options.key, channel: "web" }];
  const page = await h.get("history", { ...options, limit: 1 });
  assert.equal(page.channel, null);
  assert.equal(page.messages[0].deliveryReason, "no-channel");
  const detail = await h.get("chat/reply-trace", options);
  assert.equal(detail.delivery.status, "no_qq_source");
  assert.equal(detail.tools.ms, 200);
  assert.equal(detail.usage.totalTokens, 20);
  assert.equal(h.state.audits, 0);
  assert.deepEqual(h.state.scans, []);
});

test("a newly learned secret invalidates sanitized conversions across visible pages", async t => {
  const h = await setup(t);
  const opts = { around: "step", limit: 1 };
  const page = await h.get("history", opts);
  assert.equal(page.windowCount, 3);
  assert.doesNotMatch(JSON.stringify(page), /fixture-hidden/);
  assert.equal(page.messages[0].tools[0].result.text, "fixture-output");
  page.messages[0].tools[0].result.text = "changed";
  assert.equal((await h.get("history", opts)).messages[0].tools[0].result.text, "fixture-output");
  h.rememberSecret("fixture-output");
  assert.equal(h.historyWindows.stats().rendered.entries, 0);
  assert.doesNotMatch(JSON.stringify(await h.get("history", opts)), /fixture-output/);
  assert.equal(h.state.loads, 1);
});

test("attachment matching considers stable IDs outside the current page before text", async t => {
  const second = { ...trigger, __openclaw: { id: "other", idempotencyKey: "fixed:user" } };
  const h = await setup(t, [trigger, answer, second]);
  h.state.attachments = [{ text: trigger.content, ts: epoch, idem: "fixed", ids: ["upload"] }];
  assert.equal((await h.get("history", { around: "question", limit: 1 })).messages[0].attachments, undefined);
  const page = await h.get("history", { around: "other", limit: 1 });
  assert.deepEqual(page.messages[0].attachments, [{ id: "upload", expired: true }]);
});

for (const path of ["history", "chat/reply-trace", "qq/reply-timing"]) {
  test(path + " refuses a login that expires during history retrieval", async t => {
    const h = await setup(t);
    h.state.onRead = h.expire;
    await assert.rejects(h.get(path), { http: 401 });
    assert.equal(h.historyWindows.stats().raw.entries, 0);
    assert.equal(h.historyWindows.stats().rendered.entries, 0);
    await assert.rejects(h.get(path), { http: 401 });
    assert.equal(h.state.loads, 1);
  });
}

test("pending reads cannot repopulate a session invalidated by a write", async () => {
  const cache = createHistoryWindow({}), gate = Promise.withResolvers();
  const p = cache.read("example", "owner", () => gate.promise);
  const other = cache.read("example", "owner", () => assert.fail("duplicate load"));
  cache.invalidate(["hist:example"]);
  await cache.read("example", "owner", () => ({ value: "fresh" }));
  gate.resolve({ value: "old" });
  await Promise.all([p, other]);
  assert.equal((await cache.read("example", "owner", () => assert.fail("miss"))).value, "fresh");
  cache.logout("owner");
  assert.equal(cache.stats().raw.entries, 0);
});

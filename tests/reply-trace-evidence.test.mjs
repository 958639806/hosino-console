import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash, randomUUID} from "node:crypto";
import {appendFileSync, mkdtempSync, readFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {parseHTML} from "linkedom";
import {createQqHostPhases} from "../qq-host-phases.mjs";
import {createQqReplyTiming, isQqToolPlan} from "../qq-reply-timing.mjs";
import {messageUsage} from "../message-usage.mjs";
import {showReplyTrace} from "../public/reply-trace.js";

// Use the same projection and GET handler as the console without starting a server.
function traceRoute(history, session, timing) {
  const source = readFileSync(new URL("../server.mjs", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const section = (a, b) => {
    const start = source.indexOf(a), end = source.indexOf(b, start);
    assert.ok(start >= 0 && end > start, a);
    return source.slice(start, end);
  };
  const lines = source.split("\n");
  const factory = new Function("readHistory", "cached", "qqReplyTiming", "authed", "messageUsage", "isQqToolPlan", [
    section("const SECRET_TXT = [", "const clip = "),
    ...["publicModelId","textOf","isToolBlock","isResBlock","httpErr"].map(name =>
      lines.find(line => line.startsWith("const " + name + " = "))),
    section("const traceStamp = value", "// End single-reply projection."),
    "return {" + section('  "GET /api/chat/reply-trace":', '  "GET /api/qq/reply-timing":') + "};"
  ].join("\n"));
  return factory(() => history, () => ({sessions:[session]}), timing, () => true, messageUsage, isQqToolPlan);
}

function ready(runId, sessionId, sessionKey) {
  // The gateway emits both a compact rendering and a structured echo.
  const names = ["connection","runtime","tools","context","prompt","runtime-start","thread-route","turn-request"];
  let total = 0;
  const stages = [16,32,64,128,16,128,16,16].map((durationMs, i) =>
    ({name:names[i], durationMs, elapsedMs:total += durationMs}));
  const text = stages.map(s => `${s.name}:${s.durationMs}ms@${s.elapsedMs}ms`).join(",");
  const ids = `runId=${runId} sessionId=${sessionId}`;
  const status = `stage=native-turn-handoff outcome=ready totalMs=${total} stages=`;
  return `codex app-server preparation timings ${ids} ${status}${text} ${ids} sessionKey=${sessionKey} ${status}${JSON.stringify(stages)}`;
}

test("opening a late QQ turn and refreshing joins new file and journal evidence in the same sheet", async t => {
  const dir = mkdtempSync(join(tmpdir(), "trace-evidence-"));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const base = Math.floor(Date.now() / 86400000) * 86400000;
  const now = () => base + 9000;
  const file = join(dir, "openclaw-" + new Date(base).toISOString().slice(0,10) + ".log");
  const append = (ms, message) => appendFileSync(file, JSON.stringify({time:base+ms, message}) + "\n");
  const hash = s => createHash("sha256").update(s).digest("hex").slice(0,16);
  const group = "fe".repeat(16), sessionKey = "agent:main:qqbot:group:" + group;
  const sessionId = randomUUID(), runId = "ROBOT-" + randomUUID(), run = hash(runId);
  const session = {key:sessionKey, sessionId, deliveryContext:{channel:"qqbot", accountId:"default", to:"qqbot:group:"+group}};
  const mirrorIdentity = randomUUID() + ":assistant";
  const idempotencyKey = "codex-app-server:" + randomUUID() + ":" + mirrorIdentity;
  const messages = [
    {role:"user", timestamp:base+2600, content:"sample input", __openclaw:{id:"in", runId,
      transport:{channel:"qqbot", accountId:"default", messageId:runId}}},
    {role:"assistant", timestamp:base+3100, __openclaw:{id:"plan", runId},
      content:[{type:"text", text:" \n"}, {type:"toolCall", name:"lookup", id:"job"}]},
    {role:"toolResult", timestamp:base+3140, toolCallId:"job", content:"sample result"},
    {role:"assistant", timestamp:base+4600, content:"sample reply", model:"gpt-6-luna",
      __openclaw:{id:"out", runId, mirrorOrigin:"codex-app-server", mirrorIdentity, idempotencyKey}}
  ];
  const event = {runId, sessionId, sessionKey, agentId:"main", kind:"agent_run"};
  const events = [
    {...event, action:"agent.run.started", status:"started", occurredAt:base+3000},
    {...event, action:"agent.run.finished", status:"succeeded", occurredAt:base+4900}
  ];
  const rows = [];
  const log = (ms, MESSAGE) => rows.push({MESSAGE, __REALTIME_TIMESTAMP:String((base+ms)*1000),
    _PID:"71", _UID:"17", _SYSTEMD_USER_UNIT:"openclaw-gateway.service",
    _SYSTEMD_INVOCATION_ID:"a".repeat(32), _BOOT_ID:"b".repeat(32)});
  const latency = `[qqbot] [default] [qq-latency] id=${runId} group=${group.slice(0,6)} phase=`;
  // The transcript alone starts too late. The file widens the lookup but cannot prove the turn.
  append(0, latency + "received elapsedMs=0");
  log(0, latency + "received elapsedMs=0");
  log(2400, "[qq-admission-passive] " + JSON.stringify({v:1, phase:"mailbox-selected", runH:run,
    sessionH:hash(sessionKey), reserveToSelectMs:2250, anotherClaimHeldMs:2000, withoutClaimMs:250}));
  log(2764, "[qq-setup119] " + JSON.stringify({v:1, run, wall:base+2700, ms:64, module:16, catalog:16, policy:16, vision:16}));
  log(4200, latency + "first-partial elapsedMs=4200");
  let reads = 0;
  const hostPhases = createQqHostPhases({gatewayUrl:"ws://localhost", uid:17, now, audit:async () => ({events}),
    readJournal:async ({lo, hi}) => {
      reads++;
      return rows.filter(r => +r.__REALTIME_TIMESTAMP/1000 >= lo && +r.__REALTIME_TIMESTAMP/1000 <= hi)
        .map(r => JSON.stringify(r)).join("\n");
    }});
  const timing = createQqReplyTiming({now, logDir:dir, hostPhases});
  const routes = traceRoute({sessionKey, sessionId, messages}, session, timing);
  const {document} = parseHTML("<html><body></body></html>");
  const flags = [];
  let pending, firstUrl;
  showReplyTrace({
    key:sessionKey, m:{role:"assistant", id:"out", ts:messages.at(-1).timestamp},
    sheet(html, mount) { document.body.innerHTML = html; mount(document.body, () => {}); },
    rawReq(method, path) {
      const url = new URL(path, "https://example.invalid");
      firstUrl ??= url;
      flags.push(url.searchParams.get("refresh"));
      return pending = routes[method+" "+url.pathname](url);
    }
  });
  const summary = part => document.querySelector(`[data-rt-part="${part}"] summary b`)?.textContent;
  const first = await pending;
  assert.equal(first.tools.count, 1);
  assert.equal(first.hostTiming.beforeAgentMs, 3000);
  assert.equal(summary("mailbox"), "2.25 秒");
  assert.equal(summary("handoff"), undefined);
  assert.equal(first.phases.preflightMs, undefined);

  // Keep the clock frozen. Only the explicit reload should pick up both updates.
  append(5, "[qqbot] [default] [qq-queue] " + JSON.stringify({schema:1, layer:"sdk", phase:"preflight-end",
    resolvedDisposition:"acquired", messageHash:run, keyHash:hash(group), waitMs:0.312}));
  const phases = ("source scope workspace media session model directives inline resolverTail rebind prepared runtimeScope " +
    "admission skills thinking embedded account runner queuePrompt route images cron").split(" ");
  const parts = Object.fromEntries(phases.map((name,i) => [name+"Ms", i+1]));
  log(2653, "[qq-preclock128] " + JSON.stringify({v:1, sourceHash:run, wall:base+2400, totalMs:253, ...parts}));
  log(3200, "[qq-history-fast-v1] " + JSON.stringify({sourceH:run, coldAccepted:false, hotAccepted:true, elapsedMs:37.5}));
  log(3240, `codex app-server context breakdown runHash=${run} totalMs=128 stages=history-initial-read:92ms@112ms`);
  log(3416, ready(runId, sessionId, sessionKey));
  assert.deepEqual(await routes["GET /api/chat/reply-trace"](firstUrl), first);
  assert.equal(reads, 1);
  await document.querySelector("[data-rt-retry]").onclick();
  const next = await pending;
  assert.deepEqual(flags, [null, "1"]);
  assert.equal(reads, 2);
  assert.equal(next.phases.queueMs, 0);
  assert.equal(next.phases.preflightMs, 0.312);
  assert.match(document.body.textContent, /预检排队0\.312 毫秒/);
  assert.equal(summary("mailbox"), "2.25 秒");
  assert.equal(document.querySelector('[data-rt-ms="otherMs"] dd').textContent, "250 毫秒");
  assert.equal(summary("preclock"), "253 毫秒");
  assert.equal(document.querySelectorAll('[data-rt-part="preclock"] [data-rt-ms]').length, 22);
  assert.equal(summary("history-fast"), "37.5 毫秒");
  assert.equal(summary("handoff"), "416 毫秒");
  assert.equal(next.hostTiming.handoff.historyReadMs, 92);
  assert.match(document.querySelector('[data-rt-part="handoff"]').textContent, /92 毫秒/);
  assert.equal(next.phases.firstTextMs, 4200);
  assert.equal(next.phases.firstTokenMs, null);
  for (const item of [runId, sessionId, sessionKey, mirrorIdentity, run, "sample input", "sample result", "sample reply"]) {
    assert.ok(!document.body.innerHTML.includes(item) && !JSON.stringify(next).includes(item));
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createQqHostPhases } from "../../../../qq-host-phases.mjs";
import { T, group, sessionKey, uuid, wire, pair, fixture, frames } from "./fixtures.mjs";

// 接入示例。host 是已有中继，对外请求和本地转发均由它完成。
// host.forward 在两个成功回调都结束后才返回，遇到错误则拒绝。
async function forward(host, timing, source, now) {
  const received = now();
  const prepareStart = now();
  const d = await host.prepare(source);
  try {
    timing.prepared(source, d, { received, prepareStart });
    timing.mark(d, "uploadWait");
    const payload = await host.acquireUpload(d);
    timing.mark(d, "uploadReady");
    host.assertCurrent(d);
    timing.mark(d, "send", payload);
    return await host.forward(d, {
      sent: () => timing.mark(d, "sent"),
      event: decoded => timing.event(d, decoded),
      delivered: () => timing.mark(d, "delivered"),
    });
  } finally {
    timing.cancel(d);
    host.release(d);
  }
}

async function sample({ stream = frames(), late = false, fail = false } = {}) {
  const p = pair(), f = fixture();
  const host = {
    async prepare(s) {
      f.at(15);
      f.live.set(p.dispatch, s);
      return p.dispatch;
    },
    async acquireUpload() { f.at(20); return wire; },
    assertCurrent(d) { assert.equal(f.live.get(d), p.source); },
    async forward(d, callbacks) {
      assert.equal(d, p.dispatch);
      if (!late) { f.at(21); callbacks.sent(); }
      for (const [time, decoded] of stream) {
        f.at(time);
        callbacks.event(decoded);
      }
      assert.equal(f.lines.length, 0);
      if (fail) throw new Error("simulated write failure");
      f.at(50);
      callbacks.delivered();
      if (late) {
        assert.equal(f.lines.length, 0);
        f.at(55);
        callbacks.sent();
      }
      return "original host result";
    },
    release(d) { f.live.delete(d); },
  };
  f.at(10);
  const job = forward(host, f.timing, p.source, f.now);
  if (fail) await assert.rejects(job, /simulated write failure/);
  else assert.equal(await job, "original host result");
  assert.equal(f.live.has(p.dispatch), false);
  return { ...f, ...p };
}

// 将模块的真实输出交给控制台。所有宿主记录和时钟均为合成值，不读系统日志。
async function consume(f, { turn = f.dispatch.turnId, invocation = "b", copies = 1 } = {}) {
  const runId = f.source.runId, sessionId = uuid(999);
  const agent = { runId, sessionId, sessionKey, kind: "agent_run", agentId: "main" };
  const events = [
    { ...agent, action: "agent.run.started", status: "started", occurredAt: T },
    { ...agent, action: "agent.run.finished", status: "succeeded", occurredAt: T + 100 },
  ];
  const entry = (ms, MESSAGE, key = "b") => ({
    _UID: "42", _PID: "234", _BOOT_ID: "c".repeat(32), _SYSTEMD_INVOCATION_ID: key.repeat(32),
    _SYSTEMD_USER_UNIT: "openclaw-gateway.service", __REALTIME_TIMESTAMP: String((T + ms) * 1000), MESSAGE,
  });
  const prefix = "[qqbot] [default] [qq-latency] id=" + runId + " group=" + group + " phase=";
  const entries = [
    entry(-50, prefix + "received elapsedMs=0"),
    ...Array.from({ length: copies }, () => entry(f.now(), f.lines[0], invocation)),
    entry(60, prefix + "first-partial elapsedMs=110"),
  ];
  const hostPhases = createQqHostPhases({
    uid: 42, gatewayUrl: "ws://localhost", audit: async () => ({ events }),
    readJournal: async () => entries.map(row => JSON.stringify(row)).join("\n"),
  });
  const mirrorIdentity = turn + ":assistant";
  const result = await hostPhases({
    sessionKey, session: { key: sessionKey, sessionId }, rawSessionId: sessionId, inbound: runId,
    route: { scope: "group", accountId: "default", targetId: group },
    trigger: { role: "user", timestamp: T - 100, __openclaw: { runId,
      transport: { channel: "qqbot", accountId: "default", messageId: runId } } },
    selected: { role: "assistant", model: "gpt-6-luna", timestamp: T + 75, __openclaw: {
      runId, mirrorIdentity, mirrorOrigin: "codex-app-server",
      idempotencyKey: "codex-app-server:" + f.source.threadId + ":" + mirrorIdentity,
    } },
  });
  assert.equal(result.state, "matched");
  return result.relay;
}

test("同轮端到端匹配，首个非空增量与首事件、QQ 局部回复分开", async () => {
  const f = await sample();
  assert.equal(f.lines.length, 1);
  const hash = id => createHash("sha256").update(id, "utf8").digest("hex").slice(0, 16);
  assert.deepEqual(f.data(), {
    v: 1, source: hash(f.source.runId), nativeTurn: hash(f.dispatch.turnId), ordinal: 1,
    receivedWallMs: T + 10, ...wire, offsets: [0, 5, 5, 10, 10, 11, 13, 15, 16, 20, 25.123, 32, 35, 40],
    plain: true, partial: false, metricsSeen: true, metricsAmbiguous: false,
    metrics: [2.123, 10, 0, null], usage: [15, 12, 3, 0], tier: "default",
  });
  assert.equal(f.lines[0], "[qq-first120] " + JSON.stringify(f.data()));
  for (const s of [f.source.runId, f.source.threadId, f.dispatch.turnId, group, "item-example",
    "response-example", "演示", "omit-this", "model", "effort", "thinking", "reasoning"]) {
    assert.equal(f.lines[0].includes(s), false);
  }
  const r = await consume(f);
  assert.equal(r.state, "matched");
  assert.equal(r.clock, "aligned");
  assert.equal(r.agentToRelayMs, 10);
  assert.equal(r.firstEventToTextMs, 12.123);
  assert.equal(r.relayToTextMs, 25.123);
  assert.equal(r.textToQqPartialMs, 24.877);
  assert.equal(r.relayToClientMs, 40);
  assert.equal(r.metrics.engineIapiTtftMs, 0);
  assert.equal(r.metrics.engineServiceTtftMs, null);
});

test("本机发送回调可以晚于首事件和本机回传", async () => {
  const f = await sample({ late: true });
  const r = await consume(f);
  assert.equal(r.state, "matched");
  assert.equal(r.sendCallbackMs, 35);
  assert.equal(r.sendToFirstEventMs, 3);
});

test("缺失或不全的增量不能由终态正文倒推首字", async () => {
  for (const stream of [frames().filter(([, e]) => !e.type.endsWith(".delta")),
    frames().filter(([at]) => at !== 37)]) {
    const f = await sample({ stream });
    assert.equal(f.data().offsets[10], null);
    const r = await consume(f);
    assert.equal(r.state, "partial");
    assert.equal(r.relayToTextMs, null);
    assert.equal(r.agentToTextMs, null);
    assert.equal(r.relayToClientMs, 40);
  }
});

test("原生回合不同、进程实例不同、歧义日志不会合并", async () => {
  const f = await sample();
  for (const options of [{ turn: uuid(456) }, { invocation: "d" }, { copies: 2 }])
    assert.equal((await consume(f, options)).state, "unverified");
});

test("本机回传失败无输出，宿主照常清理和报错", async () => {
  assert.equal((await sample({ fail: true })).lines.length, 0);
});

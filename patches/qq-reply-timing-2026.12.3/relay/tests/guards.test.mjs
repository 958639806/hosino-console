import { test } from "node:test";
import assert from "node:assert/strict";
import { createQqFirst120 } from "../qq-first120.mjs";
import { T, group, uuid, wire, offsets, pair, fixture, frames, begin, complete } from "./fixtures.mjs";

test("配置或时钟异常时返回无副作用的空观察器", () => {
  for (const config of [null, undefined, { wall: null }, { now() { throw Error("clock"); } },
    { get allowedGroups() { throw Error("config"); } }]) {
    const timing = createQqFirst120(config);
    assert.doesNotThrow(() => {
      const f = fixture();
      f.timing = timing;
      run({ f });
      timing.stop();
      assert.equal(f.lines.length, 0);
    });
  }
});

function run({ f = fixture(), p = pair(), timing, payload, mutate, stream } = {}) {
  begin(f, p, timing, payload);
  mutate?.(f, p);
  complete(f, p, stream);
  return f;
}

test("未显式允许、已到期、宿主拒绝或无法确认时关闭", () => {
  for (const options of [
    { allowedGroups: [] }, { allowedGroups: undefined }, { allowedGroups: [group, "*"] },
    { allowedGroups: ["b".repeat(32)] }, { expiresAt: T }, { expiresAt: undefined },
    { expiresAt: T + 45 }, { isCurrent: undefined }, { isCurrent: () => false },
    { isCurrent: () => { throw Error("denied"); } }, { isCurrent: async () => true },
  ]) assert.deepEqual(run({ f: fixture(options) }).lines, []);
});

test("仅接受已绑定的原始用户文字、同一默认账号和同一主回合", () => {
  for (const a of [
    { channel: "other" }, { accountId: "other" }, { sessionKey: "agent:main:qqbot:direct:" + group },
    { kind: "scheduler" }, { kind: "audio" }, { thinking: "low" }, { messageId: "ROBOT-different" },
    { signal: null }, { generation: "" },
  ]) assert.equal(run({ p: pair(1, a) }).lines.length, 0);
  for (const b of [
    { kind: "subagent" }, { protocol: "http" }, { model: "other" }, { runId: "ROBOT-different" },
    { source: pair().source }, { generation: "wrong" }, { threadId: uuid(402) },
    { turnId: "bad" }, { signal: undefined },
  ]) assert.equal(run({ p: pair(1, {}, b) }).lines.length, 0);
  const p = pair();
  const cloned = Object.freeze({ ...p.dispatch, get turnId() { return p.dispatch.turnId; } });
  assert.equal(run({ p: { ...p, dispatch: cloned } }).lines.length, 0);
  for (const effort of ["medium", "none", undefined]) {
    const f = run({ p: pair(1, {}, { reasoning: { effort } }) });
    assert.equal(f.lines.length, 1);
    assert.ok(!f.lines[0].includes("effort"));
  }
});

test("双侧撤销、权限变化、中继中断和主动停用均丢弃在途样本", () => {
  for (const mutate of [
    (_, p) => p.input.abort(), (_, p) => p.outgoing.abort(),
    (f, p) => f.live.delete(p.dispatch), f => f.timing.stop(),
    (f, p) => f.timing.cancel(p.dispatch), (f, p) => f.timing.mark(p.dispatch, "error"),
  ]) assert.equal(run({ mutate }).lines.length, 0);
  const f = fixture(), p = pair();
  begin(f, p);
  for (const [at, event] of frames()) { f.at(at); f.timing.event(p.dispatch, event); }
  f.timing.mark(p.dispatch, "delivered");
  p.outgoing.abort();
  f.timing.mark(p.dispatch, "sent");
  assert.equal(f.lines.length, 0);
});

test("一个实例最多登记八次，撤销不退还名额，已见来源和原生回合拒绝重复绑定", () => {
  const f = fixture();
  for (let n = 1; n <= 10; n++) run({ f, p: pair(n), mutate: n === 2 ? (_, p) => p.outgoing.abort() : null });
  assert.deepEqual(f.lines.map(line => JSON.parse(line.slice(14)).ordinal), [1, 3, 4, 5, 6, 7, 8]);
  for (const second of [pair(1, {}, { turnId: uuid(2) }), pair(2, {}, { turnId: uuid(1) })]) {
    const x = fixture(), p = pair();
    begin(x, p);
    begin(x, second);
    complete(x, p);
    complete(x, second);
    assert.deepEqual(x.lines, []);
  }
});

test("名额耗尽或已到截止时间后不再调用宿主校验，墙钟回拨不会重新启用", () => {
  let calls = 0;
  const live = new WeakMap();
  const f = fixture({ isCurrent(s, d) { calls++; return live.get(d) === s; } });
  for (let i = 1; i <= 8; i++) {
    const p = pair(i);
    live.set(p.dispatch, p.source);
    run({ f, p });
  }
  assert.equal(f.lines.length, 8);
  const previous = calls;
  run({ f, p: pair(9) });
  assert.equal(calls, previous);
  const x = fixture({ expiresAt: T + 100 });
  x.skew(100);
  run({ f: x });
  x.skew(0);
  run({ f: x, p: pair(2) });
  assert.equal(x.lines.length, 0);
});

test("四小时和单轮三分钟硬上限，墙钟偏移不伪造对齐", () => {
  const f = fixture(), p = pair();
  f.live.set(p.dispatch, p.source);
  const start = 4 * 3600000;
  f.at(start);
  f.timing.prepared(p.source, p.dispatch, { received: start, prepareStart: start });
  for (const stage of ["uploadWait", "uploadReady", "send", "sent"]) f.timing.mark(p.dispatch, stage, wire);
  for (const [, event] of frames()) f.timing.event(p.dispatch, event);
  f.timing.mark(p.dispatch, "delivered");
  assert.equal(f.lines.length, 0);
  const x = fixture(), q = pair();
  begin(x, q);
  x.at(180011);
  x.timing.mark(q.dispatch, "sent");
  for (const [, event] of frames()) x.timing.event(q.dispatch, event);
  x.timing.mark(q.dispatch, "delivered");
  assert.equal(x.lines.length, 0);
  assert.equal(run({ mutate: y => y.skew(45) }).data().receivedWallMs, null);
});

test("时钟、上传阶段、发送与回传不得倒序、重复或越界", () => {
  for (const timing of [
    { ...offsets, received: -1 }, { ...offsets, received: 11 }, { ...offsets, prepareStart: 16 },
  ]) assert.equal(run({ timing }).lines.length, 0);
  for (const bytes of [0, 1.2, 33554433, NaN, Infinity])
    assert.equal(run({ payload: { ...wire, bytes } }).lines.length, 0);
  for (const stage of ["send", "sent", "uploadWait", "uploadReady", "delivered"])
    assert.equal(run({ mutate: (f, p) => f.timing.mark(p.dispatch, stage, wire) }).lines.length, 0);
  const stream = frames();
  stream[4][0] = 22;
  assert.equal(run({ stream }).lines.length, 0);
});

test("错序、其他响应、多项、错模型、重复终态或不一致的最终正文均无日志", () => {
  for (const mutate of [
    a => a.splice(2, 0, a[1]),
    a => a[4][1].item_id = "other",
    a => a[6][1].response_id = "different",
    a => a[7][1].content_index = 1,
    a => a[9][1].part = { type: "output_text", text: "different" },
    a => a[11][1].response.output = [{ ...a[10][1].item, content: [{ type: "output_text", text: "other" }] }],
    a => a[11][1].response.model = "other",
    a => a[11][1].response.output.push(a[10][1].item),
    a => a[11][1].response.status = "incomplete",
    a => a[11][1].type = "response.failed",
    a => a.push(a.at(-1)),
    a => a.splice(5, 0, [31, { type: "response.function_call_arguments.delta" }]),
    a => a.splice(9, 0, [38, a[6][1]]),
    a => a.forEach(([, e], i) => e.sequence_number = i === 3 ? 2 : i),
    a => a.splice(2, 0, ...Array.from({ length: 120 }, () => a[2])),
  ]) {
    const stream = frames();
    mutate(stream);
    assert.equal(run({ stream }).lines.length, 0, String(mutate));
  }
  assert.equal(run({ stream: frames("x".repeat(65537)) }).lines.length, 0);
});

test("缺帧只保留部分计时，服务端指标不明确时留空，明确零保留", () => {
  const stream = frames();
  stream.forEach(([, e], i) => e.sequence_number = i > 4 ? i + 1 : i);
  const x = run({ stream }).data();
  assert.ok(x.partial);
  assert.equal(x.offsets[10], null);
  assert.equal(x.metrics, null);
  const a = frames();
  a.splice(1, 0, a[0]);
  const y = run({ stream: a }).data();
  assert.ok(y.metricsAmbiguous);
  assert.equal(y.metrics, null);
  const b = frames().slice(1);
  b.at(-1)[1].response.usage = { input_tokens: 0, output_tokens: 1e7 };
  b.at(-1)[1].response.service_tier = "arbitrary";
  const z = run({ stream: b }).data();
  assert.deepEqual(z.usage, [0, null, null, null]);
  assert.equal(z.metricsSeen, false);
  assert.equal(z.metrics, null);
  assert.equal(z.tier, null);
});

test("并发样本按对象分别记账，日志异常不改变原调用", () => {
  const f = fixture(), a = pair(1), b = pair(2);
  begin(f, a);
  begin(f, b);
  complete(f, b);
  complete(f, a);
  assert.deepEqual(f.lines.map(line => JSON.parse(line.slice(14)).ordinal), [2, 1]);
  assert.doesNotThrow(() => run({ f: fixture({ writeLine() { throw new Error("sink"); } }) }));
});

test("时钟在启动、登记、事件或发布前返回被拒绝的 Promise 均无输出且不冒泡", async () => {
  for (const name of ["now", "wall"]) {
    for (const rejectedAt of [1, 2, 7, 20]) {
      let f, calls = 0;
      f = fixture({ [name]() {
        if (++calls === rejectedAt) return Promise.reject(new Error("clock"));
        const t = f?.now() ?? 0;
        return name === "now" ? t : T + Math.floor(t);
      } });
      run({ f });
      assert.ok(calls >= rejectedAt);
      assert.equal(f.lines.length, 0);
    }
  }
  await new Promise(resolve => setImmediate(resolve));
});

test("线程 UUID 允许大小写，原生回合仅小写，非法身份不占名额", () => {
  const f = fixture();
  const mixed = uuid(5).replace(/^0{8}/, "ABCDef01");
  for (const threadId of ["unsupported-thread", uuid(3).replace("-", ""), mixed.replace("A", "G")])
    run({ f, p: pair(1, { threadId }) });
  run({ f, p: pair(1, {}, { turnId: mixed }) });
  assert.equal(f.lines.length, 0);
  for (let i = 1; i <= 8; i++) run({ f, p: pair(i, { threadId: mixed }) });
  assert.equal(f.lines.length, 8);
  assert.equal(f.data().ordinal, 1);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { setImmediate as settle } from "node:timers/promises";
import { encode, decode } from "@msgpack/msgpack";
import { createFishDuplex } from "../fish-duplex.mjs";
import { createCompanionReply } from "../companion-speech.mjs";

const KEY = "synthetic-private-value", REF = "a".repeat(32);
class Socket extends EventEmitter {
  readyState = 0;
  bufferedAmount = 0;
  frames = [];
  open() { this.readyState = 1; this.emit("open"); }
  send(bytes, options, cb) {
    assert.equal(options.binary, true);
    assert.ok(bytes instanceof Uint8Array);
    this.frames.push(decode(bytes));
    cb?.();
  }
  message(type, fields = {}) { this.emit("message", encode({ type, ...fields }), true); }
  start(limits, codec = {}) {
    this.message("session.started", {
      seq: 0, limits,
      audio: { encoding: "pcm_s16le", sample_rate: 16000, output_sample_rate: 24000, ...codec },
    });
  }
  close() { this.readyState = 3; queueMicrotask(() => this.emit("close", 1000)); }
  terminate() { this.close(); }
}

function fixture(t, generate = async () => "今天一起散步吗？", { abort, virtual = false } = {}) {
  let elapsed = 0;
  if (virtual) t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const ws = new Socket(), events = [], errors = [], packets = [], replies = [], heard = [], connections = [];
  function reply(text, options) {
    replies.push({ text, ...options });
    return generate(text, options);
  }
  reply.onHeard = (text, meta) => heard.push({ text, ...meta });
  const call = createFishDuplex({
    key: KEY, referenceId: REF, reply, signal: abort?.signal,
    connect: (url, options) => { connections.push({ url, options }); return ws; },
    emit: event => events.push(event), fail: reason => errors.push(reason),
    audio: (bytes, rate) => packets.push({ bytes, rate }),
    ...(virtual ? { now: () => elapsed } : {}),
  });
  t.after(() => call.close());
  return {
    ...call, events, errors, packets, replies, heard, connections, ws,
    tick(ms) { elapsed += ms; t.mock.timers.tick(ms); },
    start(limits) { ws.open(); ws.start(limits); return call.ready; },
    turn(id = "t1", text = "你好") { ws.message("turn.committed", { kind: "turn", turn_id: id, text }); },
    sent(type) { return ws.frames.filter(frame => frame.type === type); },
  };
}

test("Converse uses binary MessagePack, server-side authorization and a negotiated PCM clock", async t => {
  const f = fixture(t, undefined, { virtual: true });
  const [{ url, options }] = f.connections;
  assert.equal(url, "wss://api.fish.audio/v1/duplex/converse");
  assert.equal(options.headers.Authorization, "Bearer " + KEY);
  assert.equal(options.followRedirects, false);
  assert.equal(f.push(Buffer.alloc(320, 1)), true);
  assert.equal(f.push(Buffer.alloc(320, 2)), true);
  f.ws.open();
  f.tick(200);
  assert.equal(f.ws.frames.length, 1);
  const [start] = f.ws.frames;
  assert.equal(start.type, "session.start");
  assert.equal(start.language, "zh");
  assert.equal(start.voice.reference_id, REF);
  assert.equal(start.audio.sample_rate, 16000);
  assert.equal(start.audio.encoding, "pcm_s16le");
  assert.equal(start.turns.interim, true);
  assert.equal(JSON.stringify(start).includes(KEY), false);
  f.ws.start();
  assert.deepEqual(await f.ready, { sampleRate: 24000 });
  f.tick(20);
  f.tick(20);
  const sent = f.sent("audio");
  assert.deepEqual(Buffer.from(sent[0].data), Buffer.concat([Buffer.alloc(320, 1), Buffer.alloc(320, 2)]));
  assert.deepEqual(Buffer.from(sent[1].data), Buffer.alloc(640));
  const voice = Buffer.from([0, 1, 2, 3]);
  f.ws.message("audio", { data: voice });
  assert.deepEqual(f.packets, [{ bytes: voice, rate: 24000 }]);
  assert.equal(f.push(Buffer.alloc(3)), false);
  assert.equal(f.push(Buffer.alloc(64000)), false);
  f.push(Buffer.alloc(1280, 3));
  f.mute(true);
  assert.equal(f.push(Buffer.alloc(640, 4)), false);
  f.tick(20);
  f.mute(false);
  f.tick(20);
  assert.ok(f.sent("audio").slice(-2).every(frame => frame.data.every(byte => byte === 0)));
  f.close();
  f.tick(60000);
  assert.equal(f.sent("audio").length, 4);
  assert.equal(f.push(Buffer.alloc(640)), false);
  assert.deepEqual(f.errors, []);
});

test("interims, silence and asides never launch a reply; text streaming speaks each token once", async t => {
  const f = fixture(t, async (_text, { onDelta }) => {
    onDelta("嗯，");
    onDelta("今天是");
    return "嗯，今天是晴天。";
  });
  await f.start();
  for (const type of ["turn.speech_started", "turn.interim", "turn.eager", "turn.resumed", "turn.dropped"])
    f.ws.message(type, { turn_id: "t0", text: "刚刚" });
  f.ws.message("turn.committed", { kind: "aside", turn_id: "t0", text: "嗯" });
  f.turn("empty", "  ");
  assert.equal(f.replies.length, 0);
  f.turn();
  f.turn();
  await settle();
  assert.equal(f.replies.length, 1);
  assert.equal(f.replies[0].deferHistory, true);
  const pieces = f.sent("reply.text");
  assert.deepEqual(pieces.map(x => x.last), [false, false, true]);
  assert.equal(pieces.map(x => x.text).join(""), "嗯，今天是晴天。");
  assert.ok(pieces.every(x => x.reply_id === pieces[0].reply_id && !("for" in x)));
  const id = { reply_id: pieces[0].reply_id };
  f.ws.message("reply.started", id);
  f.ws.message("reply.progress", { ...id, spoken_chars: 2 });
  f.ws.message("turn.committed", { kind: "aside", text: "对", turn_id: "t2" });
  f.ws.message("turn.speech_started", { turn_id: "t3" });
  assert.equal(f.sent("reply.cancel").length, 0);
  assert.equal(f.heard.length, 0);
  f.ws.message("reply.done", { ...id, status: "completed", heard_text: "嗯，今天是晴天。" });
  assert.deepEqual(f.heard, [{ text: "嗯，今天是晴天。", interrupted: false, replyId: id.reply_id, turnId: "t1" }]);
  assert.deepEqual(f.events.filter(e => e.type === "state").map(e => e.state), ["listening", "thinking", "speaking", "listening"]);
  assert.deepEqual(f.events.filter(e => e.role === "assistant").map(e => e.text), ["嗯，", "嗯，今天是晴天。"]);
  assert.equal(f.errors.length, 0);
});

test("caller interrupts streaming speech, only heard_text survives, stale audio and late tokens are suppressed", async t => {
  const pending = Promise.withResolvers();
  const f = fixture(t, async (text, { onDelta }) => {
    if (text === "继续") return "好呀。";
    onDelta("刚才我正准备出去。");
    return pending.promise;
  });
  await f.start();
  f.turn();
  const id = { reply_id: f.sent("reply.text")[0].reply_id };
  f.ws.message("reply.started", id);
  f.ws.message("reply.interrupted", { ...id, final: false });
  f.ws.message("reply.interrupted", { ...id, final: true });
  assert.equal(f.events.filter(e => e.type === "interrupt").length, 1);
  assert.equal(f.sent("reply.cancel").length, 0);
  assert.equal(f.replies[0].signal.aborted, true);
  f.ws.message("audio", { data: Buffer.alloc(640, 3) });
  assert.equal(f.packets.length, 0);
  f.turn("t2", "继续");
  f.replies[0].onDelta("迟到的内容");
  pending.resolve("刚才我正准备出去。迟到的内容");
  await settle();
  f.ws.message("reply.done", { ...id, status: "interrupted", heard_text: "刚才", unheard_text: "我正准备出去。" });
  assert.equal(f.sent("reply.text").length, 2);
  assert.equal(f.heard.length, 1);
  assert.equal(f.heard[0].text, "刚才");
  assert.equal(f.heard[0].interrupted, true);
  assert.ok(!JSON.stringify(f.events).includes("出去"));
  assert.equal(f.replies[1].signal.aborted, false);
  const newId = f.sent("reply.text")[1].reply_id;
  f.ws.message("reply.started", { reply_id: newId });
  f.ws.message("audio", { data: Buffer.alloc(640, 5) });
  assert.equal(f.packets.length, 1);
  f.interrupt();
  assert.deepEqual(f.sent("reply.cancel"), [{ type: "reply.cancel", reply_id: newId }]);
});

test("barge-in before first token cancels work without cancelling an unknown Fish reply", async t => {
  const wait = Promise.withResolvers();
  const abort = new AbortController();
  const f = fixture(t, () => wait.promise, { abort });
  await f.start();
  f.turn();
  f.turn("t2");
  assert.equal(f.replies[0].signal.aborted, true);
  assert.equal(f.heard[0].text, "");
  assert.equal(f.sent("reply.cancel").length, 0);
  abort.abort();
  assert.equal(f.replies[1].signal.aborted, true);
  wait.resolve("不应发送");
  await settle();
  assert.deepEqual(f.sent("reply.text"), []);
  assert.equal(f.ws.readyState, 3);
  assert.deepEqual(f.errors, []);
});

test("UTF-8 frame limits and an all-delta response are finalized exactly once", async t => {
  const f = fixture(t, async (_text, { onDelta }) => {
    onDelta("今天下雪了🌨");
    return "今天下雪了🌨";
  });
  await f.start({ max_text_bytes: 7 });
  f.turn();
  await settle();
  const frames = f.sent("reply.text");
  assert.equal(frames.map(x => x.text).join(""), "今天下雪了🌨");
  assert.ok(frames.every(x => Buffer.byteLength(x.text) <= 7));
  assert.equal(frames.at(-1).last, true);
  assert.equal(frames.filter(x => x.last).length, 1);
});

test("connection refusal, shutdown and protocol errors are sanitized and never auto-retried", async t => {
  for (const [status, pattern] of [[401, /密钥/], [402, /余额/], [403, /realtime:write/], [429, /繁忙/]]) {
    const f = fixture(t);
    let destroyed = false;
    f.ws.emit("unexpected-response", {}, { statusCode: status, statusMessage: KEY, destroy() { destroyed = true; } });
    await assert.rejects(f.ready, pattern);
    f.ws.emit("error", new Error(KEY));
    assert.equal(destroyed, true);
    assert.equal(f.connections.length, 1);
    assert.equal(f.errors.length, 1);
    assert.ok(!JSON.stringify(f.errors).includes(KEY));
  }
  const f = fixture(t);
  await f.start();
  f.ws.message("error", { recoverable: false, code: "api_key_spend_limit_exceeded", message: KEY });
  assert.match(f.errors[0], /上限/);
  assert.ok(!JSON.stringify(f.events).includes(KEY));
  const wrong = fixture(t);
  wrong.ws.open();
  wrong.ws.start({}, { sample_rate: 24000 });
  await assert.rejects(wrong.ready, /数据/);
  const malformed = fixture(t);
  await malformed.start();
  malformed.ws.emit("message", Buffer.from("text"), false);
  assert.match(malformed.errors[0], /数据/);
});

test("timeouts, slow sends and aborted startup release the paid socket", async t => {
  const f = fixture(t, undefined, { virtual: true });
  f.ws.open();
  f.tick(20001);
  await assert.rejects(f.ready, /启动超时/);
  const stop = new AbortController();
  stop.abort();
  const cancelled = fixture(t, undefined, { abort: stop });
  await assert.rejects(cancelled.ready, /取消/);
  assert.equal(cancelled.connections.length, 0);
  const blocked = fixture(t);
  await blocked.start();
  blocked.ws.bufferedAmount = 70000;
  blocked.turn();
  await settle();
  assert.match(blocked.errors[0], /拥堵/);
  assert.equal(blocked.ws.readyState, 3);
});

test("second real companion request includes only the heard prefix from the Fish receipt", async t => {
  const ws = new Socket(), requests = [], errors = [];
  const reply = createCompanionReply({
    generate: async ({ messages, onDelta }) => {
      requests.push({ messages });
      onDelta("我在看星星。");
      return "我在看星星。";
    },
  });
  const call = createFishDuplex({
    key: KEY, referenceId: REF, connect: () => ws, reply,
    emit() {}, audio() {}, fail: message => errors.push(message),
  });
  t.after(() => call.close());
  ws.open();
  ws.start();
  await call.ready;
  ws.message("turn.committed", { kind: "turn", turn_id: "first", text: "在忙吗？" });
  await settle();
  const { reply_id } = ws.frames.find(event => event.type === "reply.text");
  ws.message("reply.interrupted", { reply_id, final: true });
  ws.message("reply.done", { reply_id, status: "interrupted", heard_text: "我在", unheard_text: "看星星。" });
  ws.message("turn.committed", { kind: "turn", turn_id: "second", text: "稍等。" });
  await settle();
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1].messages.filter(x => x.role === "assistant"), [{ role: "assistant", content: "我在" }]);
  assert.deepEqual(errors, []);
});

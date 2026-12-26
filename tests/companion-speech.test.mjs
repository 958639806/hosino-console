import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as tick, setTimeout as wait } from "node:timers/promises";
import { inspectWav } from "../asr-mimo.mjs";
import { createCompanionReply, createNormalSpeech } from "../companion-speech.mjs";

const key = "test-only", referenceId = "a".repeat(32);
const silent = Buffer.alloc(640);
const tone = Buffer.alloc(640);
for (let i = 0; i < 320; i++) tone.writeInt16LE(Math.round(1500 * Math.sin(Math.PI * i / 20)), i * 2);
const mp3 = Buffer.alloc(417);
mp3.set([0xff, 0xfb, 0x90, 0xc0]);
const audioResponse = () => new Response(Buffer.concat([mp3, mp3]), { headers: { "content-type": "audio/mpeg" } });

function exercise(overrides = {}) {
  const asr = [], chat = [], requests = [], events = [], played = [], failed = [];
  const call = createNormalSpeech({
    key, referenceId,
    emit: x => events.push(x), audio: (...args) => played.push(args), fail: x => failed.push(x),
    transcribe: async buf => { asr.push(buf); return "你好"; },
    reply: async text => { chat.push(text); return "听得见。"; },
    fetchImpl: async (...args) => { requests.push(args); return audioResponse(); },
    ...overrides,
  });
  function push(buf, count) { for (let i = 0; i < count; i++) call.push(buf); }
  function speak() { push(tone, 12); push(silent, 26); }
  return { call, asr, chat, requests, events, played, failed, push, speak };
}

test("ordinary call sends one bounded 16k WAV then one free Fish request, suppresses echoes during playback", async () => {
  const h = exercise();
  await h.call.ready;
  h.push(silent, 100);
  h.speak();
  h.speak();
  await tick();
  assert.equal(h.asr.length, 1);
  const meta = inspectWav(h.asr[0]);
  assert.equal(meta.recommended, true);
  assert.equal(meta.durationMs, (10 + 12 + 9) * 20);
  assert.deepEqual(h.chat, ["你好"]);
  assert.equal(h.requests.length, 1);
  const [[url, opts]] = h.requests;
  assert.equal(url, "https://api.fish.audio/v1/tts");
  assert.equal(opts.headers.model, "s3-pro-free");
  assert.equal(opts.redirect, "error");
  assert.deepEqual(JSON.parse(opts.body), {
    text: "听得见。", reference_id: referenceId, format: "mp3", temperature: 0.5, top_p: 0.6,
  });
  assert.deepEqual(h.played, [[Buffer.concat([mp3, mp3]), 0]]);
  assert.deepEqual(h.events, [
    { type: "state", state: "thinking" },
    { type: "caption", role: "user", text: "你好", final: true },
    { type: "caption", role: "assistant", text: "听得见。", final: true },
    { type: "state", state: "speaking" },
  ]);
  h.speak();
  assert.equal(h.asr.length, 1);
  h.call.played();
  assert.deepEqual(h.events.at(-1), { type: "state", state: "listening" });
  h.speak();
  await tick();
  assert.equal(h.played.length, 2);
  h.call.close();
  assert.deepEqual(h.failed, []);
});

test("silence, constant DC, brief noise, mute and split frames do not trigger stray requests", async () => {
  const h = exercise();
  h.push(silent, 1000);
  h.push(Buffer.alloc(640, 30), 400);
  h.push(tone, 6);
  h.push(silent, 100);
  h.push(tone, 5);
  h.call.mute(true);
  h.speak();
  h.call.mute(false);
  h.push(tone, 4);
  h.push(silent, 100);
  assert.equal(h.asr.length, 0);
  const pcm = Buffer.concat([...Array(13).fill(tone), ...Array(30).fill(silent)]);
  for (let i = 0; i < pcm.length; i += 1378) h.call.push(pcm.subarray(i, i + 1378));
  await tick();
  assert.equal(h.asr.length, 1);
  assert.deepEqual(h.failed, []);
  h.call.close();
});

test("long utterance is clipped at 14s; an empty transcript resumes without calling chat", async () => {
  let wav;
  const h = exercise({ transcribe: async audio => { wav = audio; return "  "; } });
  h.push(tone, 850);
  await tick();
  assert.equal(inspectWav(wav).durationMs, 14000);
  assert.equal(h.events.at(-1).state, "listening");
  assert.equal(h.chat.length + h.played.length + h.failed.length, 0);
  h.call.close();
});

test("manual interruption and call abort suppress late results even with an uncooperative adapter", async () => {
  const ac = new AbortController();
  const turns = [];
  const h = exercise({ signal: ac.signal, transcribe: (buf, { signal }) => new Promise(resolve => turns.push({ signal, resolve })) });
  h.speak();
  h.call.interrupt();
  assert.equal(turns[0].signal.aborted, true);
  assert.equal(h.events.at(-2).type, "interrupt");
  assert.equal(h.events.at(-1).state, "listening");
  h.speak();
  turns[0].resolve("迟到的回答");
  ac.abort();
  assert.equal(turns[1].signal.aborted, true);
  turns[1].resolve("已挂断");
  h.speak();
  await tick();
  assert.equal(turns.length, 2);
  assert.equal(h.chat.length + h.requests.length + h.failed.length, 0);
  assert.equal(h.events.some(e => e.type === "caption"), false);
});

test("Fish failures are terminal, sanitized and never trigger a paid retry", async () => {
  for (const response of [
    () => new Response("should not leak", { status: 429 }),
    () => new Response("should not leak", { headers: { "content-type": "audio/mpeg" } }),
    () => new Response(Buffer.alloc(1024 * 1024 + 1), { headers: { "content-type": "audio/mpeg" } }),
    () => new Response(mp3, { headers: { "content-type": "audio/mpeg", "content-length": "3000000" } }),
    () => Response.json({ error: "should not leak" }),
  ]) {
    const attempts = [];
    const h = exercise({ fetchImpl: async (url, opts) => { attempts.push(opts.headers.model); return response(); } });
    h.speak();
    await tick();
    h.speak();
    assert.deepEqual(attempts, ["s3-pro-free"]);
    assert.equal(h.played.length, 0);
    assert.equal(h.failed.length, 1);
    assert.match(h.failed[0], /免费语音/);
    assert.doesNotMatch(h.failed[0], /should not leak/);
  }
});

test("a stalled ASR stage stops the call once, and malformed PCM cannot reach ASR", async () => {
  const h = exercise({ asrTimeoutMs: 5, transcribe: () => new Promise(() => {}) });
  h.speak();
  await wait(30);
  assert.equal(h.failed.length, 1);
  assert.match(h.failed[0], /识别/);
  assert.equal(h.chat.length, 0);
  const invalid = exercise();
  invalid.call.push(Buffer.alloc(7));
  invalid.speak();
  assert.equal(invalid.failed.length, 1);
  assert.equal(invalid.asr.length, 0);
  assert.throws(() => exercise({ referenceId: "" }), /音色/);
});

function client(opts = {}) {
  const requests = [];
  const reply = createCompanionReply({
    persona: "角色设定", generate: async request => {
      requests.push(request);
      request.onDelta("星野");
      request.onDelta("在呢。");
      return "星野在呢。";
    }, ...opts,
  });
  return { requests, reply };
}

test("chat uses only the supplied subscription adapter and bounds per-call history", async () => {
  assert.throws(() => createCompanionReply({ key: "unused" }), /订阅/);
  const { requests, reply } = client();
  const deltas = [];
  assert.equal(await reply("喂？", { onDelta: d => deltas.push(d) }), "星野在呢。");
  assert.deepEqual(deltas, ["星野", "在呢。"]);
  assert.deepEqual(Object.keys(requests[0]).sort(), ["messages", "onDelta", "signal"]);
  assert.match(requests[0].messages[0].content, /角色设定/);
  for (let i = 0; i < 8; i++) await reply("第" + i + "句");
  assert.equal(requests.at(-1).messages.length, 14);
  assert.equal(requests.at(-1).messages[1].content, "第1句");
  assert.ok(requests.at(-1).messages.every(m => Object.keys(m).sort().join(",") === "content,role"));
  reply.close();
  await assert.rejects(reply("已挂断"), { name: "AbortError" });
  const other = client();
  await other.reply("新通话");
  assert.equal(other.requests[0].messages.length, 2);
  other.reply.close();
});

test("Duplex deferred history includes only heard words and de-duplicates late acknowledgements", async () => {
  const { requests, reply } = client();
  const ids = { turnId: "turn", replyId: "reply", deferHistory: true };
  await reply("今天", ids);
  reply.onHeard("星野", { ...ids, interrupted: true });
  reply.onHeard("不可重复", ids);
  const other = { ...ids, replyId: "another" };
  await reply("随即打断", other);
  reply.onHeard("", other);
  await reply("继续");
  assert.deepEqual(requests[2].messages.slice(1).map(x => x.content), ["今天", "星野", "继续"]);
  reply.close();
});

test("normal chat commits only after playback, and interrupt clears the discarded response", async () => {
  const { requests, reply } = client();
  const h = exercise({ reply });
  h.speak(); await tick();
  h.call.interrupt();
  h.speak(); await tick();
  assert.equal(requests[1].messages.length, 2);
  h.call.played();
  h.speak(); await tick();
  assert.equal(requests[2].messages.length, 4);
  h.call.close();
  await assert.rejects(reply("已结束"), { name: "AbortError" });
});

test("subscription failures and canceled responses do not leak or trigger a retry", async () => {
  const replies = [null, "", { text: "malformed" }, new Error("sensitive details")];
  for (const value of replies) {
    let n = 0;
    const { reply } = client({ generate: async () => {
      n++;
      if (value instanceof Error) throw value;
      return value;
    } });
    await assert.rejects(reply("hello"), { message: "GPT 订阅暂时不可用，请稍后再试" });
    assert.equal(n, 1);
    reply.close();
  }
  const { requests, reply } = client();
  const ac = new AbortController();
  let count = 0;
  await assert.rejects(reply("先不说", { signal: ac.signal, onDelta: () => { count++; ac.abort(); } }), { name: "AbortError" });
  await reply("重新说");
  assert.equal(count, 1);
  assert.equal(requests[1].messages.length, 2);
  reply.close();
});

test("deferred acknowledgements preserve turn order and playback cap even when received out of order", async () => {
  const requests = [];
  const { reply } = client({ deferHistory: true, generate: async request => {
    requests.push(request);
    request.onDelta("早".repeat(300));
    return "早".repeat(300);
  } });
  const first = { turnId: "t1", replyId: "r1" }, second = { turnId: "t2", replyId: "r2" };
  let played = "";
  const original = await reply("第一", { ...first, onDelta: text => { played += text; } });
  assert.equal(played.length, 220);
  assert.equal(original, played);
  await reply("第二", second);
  reply.onHeard("二", second);
  reply.onHeard("一", first);
  await reply("第三", { turnId: "t3", replyId: "r3" });
  assert.deepEqual(requests[2].messages.slice(1).map(x => x.content), ["第一", "一", "第二", "二", "第三"]);
  reply.close();
});

test("ordinary calls can opt into Drama 3 without changing the voice or accepting unknown models",async()=>{
  for (const name of [null,"","s3-pro","drama3","DRAMA-3"]) assert.throws(()=>exercise({ttsModel:name}),/模型/);
  const f=exercise({ttsModel:"drama-3"});f.speak();await tick();
  assert.equal(f.requests.length,1);
  assert.equal(f.requests[0][1].headers.model,"drama-3");
  assert.equal(JSON.parse(f.requests[0][1].body).reference_id,referenceId);
  f.call.close();
  const attempted=[];
  const g=exercise({ttsModel:"drama-3",fetchImpl:async(_,init)=>{attempted.push(init.headers.model);return new Response("oops",{status:429});}});
  g.speak();await tick();g.speak();
  assert.deepEqual(attempted,["drama-3"]);assert.match(g.failed[0],/Drama 3/);assert.doesNotMatch(g.failed[0],/oops/);
  g.call.close();
});

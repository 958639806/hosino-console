import { inspectMp3 } from "./asr-mimo.mjs";

const RATE = 16000, FRAME = 640; // One 20 ms frame of mono PCM16.
const MAX_SPEECH_FRAMES = 700;
const clip = (s, n) => typeof s === "string" ? Array.from(s.trim().slice(0, n * 2)).slice(0, n).join("") : "";
const abortError = () => new DOMException("通话已中断", "AbortError");

// Bound decoded bytes even when an upstream omits Content-Length or sends a compressed response.
async function* chunks(res, max, type, signal) {
  if (!res.ok || !type.test(res.headers.get("content-type") || "") ||
      Number(res.headers.get("content-length")) > max || !res.body) {
    res.body?.cancel().catch(() => {});
    throw new Error("上游响应不可用");
  }
  const reader = res.body.getReader();
  let total = 0, complete = false;
  const cancel = () => { reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) { complete = true; return; }
      total += value.byteLength;
      if (total > max) throw new Error("上游响应过大");
      yield value;
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!complete) cancel();
    reader.releaseLock();
  }
}

// A canceled turn must stop immediately even when a downstream adapter ignores AbortSignal.
async function bounded(parent, timeout, action) {
  const signal = AbortSignal.any([parent, AbortSignal.timeout(timeout)]);
  signal.throwIfAborted();
  let cancel;
  const stopped = new Promise((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
  });
  try {
    return await Promise.race([action(signal), stopped]);
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

// Both modes share the same per-call subscription adapter. No key, endpoint or fallback here.
export function createCompanionReply({
  generate, persona = "", signal, deferHistory: deferByDefault = false, timeoutMs = 22000,
} = {}) {
  if (typeof generate !== "function") throw new Error("通话需要可用的 GPT 订阅");
  const system = [
    clip(persona, 1600) || "你是星野，正在和熟悉的人打电话。",
    "现在是私人语音通话。用对方的语言自然接话，通常一两句，尽量在六十字内。只说适合朗读的口语，省略舞台动作、标签和排版。没有执行工具，不能假装已经拍照、发送或完成操作。",
  ].join("\n");
  const lifetime = new AbortController();
  const history = [], pending = new Map();
  let active = null, sequence = 0;
  function commit(item, text) {
    const answer = clip(text, 220);
    if (!answer || lifetime.signal.aborted) return;
    history.push({ ...item, answer });
    history.sort((a, b) => a.sequence - b.sequence);
    if (history.length > 6) history.shift();
  }
  async function reply(text, { signal: turn, onDelta, deferHistory = deferByDefault, turnId, replyId } = {}) {
    const user = clip(text, 600);
    if (lifetime.signal.aborted || turn?.aborted) throw abortError();
    if (!user) throw new Error("没有听清这一句");
    if (active && !active.aborted) throw new Error("上一句还在回答中");
    if (deferHistory && (!turnId || !replyId || pending.has(replyId))) throw new Error("通话回合标识无效");
    const current = turn ? AbortSignal.any([lifetime.signal, turn]) : lifetime.signal;
    active = current;
    const item = { user, turnId, sequence: ++sequence };
    if (deferHistory) {
      if (pending.size >= 4) pending.delete(pending.keys().next().value);
      pending.set(replyId, item);
    }
    const messages = [{ role: "system", content: system }];
    for (const pair of history) {
      messages.push({ role: "user", content: pair.user }, { role: "assistant", content: pair.answer });
    }
    messages.push({ role: "user", content: user });
    let remaining = 220;
    try {
      const text = await bounded(current, timeoutMs, s => generate({
        messages, signal: s,
        onDelta(delta) {
          if (s.aborted || active !== current || sequence !== item.sequence ||
              !remaining || typeof delta !== "string" || !delta) return;
          const fragment = Array.from(delta.slice(0, remaining * 2)).slice(0, remaining);
          remaining -= fragment.length;
          return onDelta?.(fragment.join(""));
        },
      }));
      current.throwIfAborted();
      const answer = clip(text, 220);
      if (!answer) throw new Error("没有收到回答");
      if (!deferHistory) commit(item, answer);
      return answer;
    } catch {
      if (current.aborted) throw abortError();
      throw new Error("GPT 订阅暂时不可用，请稍后再试");
    } finally {
      if (active === current) active = null;
    }
  }
  // Duplex reports only the text actually spoken before a barge-in. Discard unseen words.
  reply.onHeard = (text, { turnId, replyId } = {}) => {
    const item = pending.get(replyId);
    if (!item || item.turnId !== turnId) return;
    pending.delete(replyId);
    commit(item, text);
  };
  reply.close = () => {
    lifetime.abort();
    signal?.removeEventListener("abort", reply.close);
    history.length = 0;
    pending.clear();
  };
  if (signal?.aborted) reply.close();
  else signal?.addEventListener("abort", reply.close, { once: true });
  return reply;
}

function wav(frames) {
  const length = frames.length * FRAME;
  const header = Buffer.alloc(44);
  header.write("RIFF"); header.writeUInt32LE(length + 36, 4);
  header.write("WAVEfmt ", 8); header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24); header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write("data", 36); header.writeUInt32LE(length, 40);
  return Buffer.concat([header, ...frames], length + 44);
}

// DC-corrected energy avoids triggering on a microphone offset.
function energy(frame) {
  let sum = 0, squares = 0;
  for (let i = 0; i < FRAME; i += 2) {
    const sample = frame.readInt16LE(i);
    sum += sample;
    squares += sample * sample;
  }
  const n = FRAME / 2;
  return Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2));
}

export function createNormalSpeech({
  transcribe, reply, key, referenceId, emit, audio, fail, signal, fetchImpl = fetch,
  asrTimeoutMs = 22000, replyTimeoutMs = 24000, ttsTimeoutMs = 30000, ttsModel = "s3-pro-free",
} = {}) {
  if (ttsModel !== "s3-pro-free" && ttsModel !== "drama-3") throw new Error("普通通话语音模型配置无效");
  if (typeof key !== "string" || !key.trim() || !/^[0-9a-f]{32}$/.test(referenceId)) {
    throw new Error("请先设置 Fish 密钥和音色");
  }
  let closed = false, muted = false, current = null, watchdog, sequence = 0;
  let carry = Buffer.alloc(0), frames = [], voiced = 0, quiet = 0, floor = 60;
  const state = value => emit({ type: "state", state: value });
  const caption = (role, text) => emit({ type: "caption", role, text, final: true });
  function reset() {
    carry = Buffer.alloc(0);
    frames = [];
    voiced = quiet = 0;
  }
  function finish(heard = false) {
    clearTimeout(watchdog);
    const turn = current;
    current = null;
    reset();
    if (!turn) return;
    turn.controller.abort();
    reply.onHeard?.(heard ? turn.answer : "", turn.ids);
  }
  function close() {
    if (closed) return;
    closed = true;
    signal?.removeEventListener("abort", close);
    finish();
    reply.close?.();
  }
  function end(reason) {
    if (closed) return;
    close();
    fail(reason);
  }
  async function synth(text, s) {
    const r = await fetchImpl("https://api.fish.audio/v1/tts", {
      method: "POST", signal: s, redirect: "error",
      headers: { authorization: "Bearer " + key.trim(), "content-type": "application/json", model: ttsModel },
      body: JSON.stringify({ text, reference_id: referenceId, format: "mp3", temperature: 0.5, top_p: 0.6 }),
    });
    const parts = [];
    for await (const part of chunks(r, 1024 * 1024, /^(?:audio\/(?:mpeg|mp3)|application\/octet-stream)(?:;|$)/i, s)) parts.push(part);
    const buf = Buffer.concat(parts);
    const metadata = inspectMp3(buf);
    if (!metadata?.ok || metadata.durationMs > 60000) throw new Error("语音格式无效");
    return { buf, durationMs: metadata.durationMs };
  }
  async function run(input) {
    const id = "normal-" + (++sequence);
    const turn = { controller: new AbortController(), ids: { turnId: id, replyId: id } };
    current = turn;
    const s = turn.controller.signal;
    let error = "语音识别暂时不可用，通话已结束";
    try {
      state("thinking");
      const heard = clip(await bounded(s, asrTimeoutMs, signal => transcribe(input, { signal })), 600);
      if (s.aborted) return;
      if (!heard) { finish(); state("listening"); return; }
      caption("user", heard);
      error = "GPT 订阅暂时不可用，通话已结束";
      turn.answer = clip(await bounded(s, replyTimeoutMs, signal => reply(heard, {
        signal, ...turn.ids, deferHistory: true,
      })), 220);
      if (s.aborted) return;
      if (!turn.answer) throw new Error("没有收到回复");
      error = ttsModel === "drama-3" ? "Fish Drama 3 语音合成失败，通话已结束，未自动重试。" :
        "免费语音合成暂时不可用，已结束通话，未切换付费语音";
      const { buf, durationMs } = await bounded(s, ttsTimeoutMs, signal => synth(turn.answer, signal));
      if (s.aborted) return;
      caption("assistant", turn.answer);
      turn.speaking = true;
      state("speaking");
      if (s.aborted) return;
      watchdog = setTimeout(() => end("没有收到播放完成通知，通话已结束"), durationMs + 12000);
      watchdog.unref?.();
      audio(buf, 0);
    } catch {
      if (!s.aborted && current === turn) end(error);
    }
  }
  function frame(data) {
    const rms = energy(data);
    // 200 ms pre-roll, 160 ms minimum voice, 520 ms endpoint, 14 s total including pre-roll.
    const speech = rms >= Math.max(voiced ? 190 : 280, floor * (voiced ? 2.2 : 3.2));
    if (!voiced && !speech) {
      floor = Math.max(35, Math.min(400, floor * 0.96 + rms * 0.04));
      if (frames.length >= 10) frames.shift();
      frames.push(data);
      return;
    }
    frames.push(data);
    if (speech) { voiced++; quiet = 0; }
    else quiet++;
    if (frames.length < MAX_SPEECH_FRAMES && quiet < 26) return;
    const speechFrames = voiced >= 8 ? frames.slice(0, frames.length - Math.max(0, quiet - 9)) : null;
    reset();
    if (speechFrames) void run(wav(speechFrames));
  }
  if (signal?.aborted) close();
  else signal?.addEventListener("abort", close, { once: true });
  return {
    ready: Promise.resolve(),
    push(buffer) {
      if (closed || muted || current) return;
      if (!(buffer instanceof Uint8Array) || !buffer.byteLength || buffer.byteLength > 6400 || buffer.byteLength % 2) {
        end("麦克风音频格式不正确");
        return;
      }
      const input = carry.length ? Buffer.concat([carry, buffer]) : Buffer.from(buffer);
      let offset = 0;
      while (!closed && !current && offset + FRAME <= input.length) {
        frame(input.subarray(offset, offset + FRAME));
        offset += FRAME;
      }
      if (!closed && !current) carry = input.subarray(offset);
    },
    mute(value) { muted = !!value; reset(); },
    played() {
      if (closed || !current?.speaking) return;
      finish(true);
      state("listening");
    },
    interrupt() {
      if (closed) return;
      finish();
      emit({ type: "interrupt" });
      state("listening");
    },
    close,
  };
}

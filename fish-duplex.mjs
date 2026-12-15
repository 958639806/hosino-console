// Fish Live 3 Converse. Keep one authenticated, server-side connection per call.
// https://docs.fish.audio/api-reference/endpoint/websocket/duplex-api-converse
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { encode, decode } = require("@msgpack/msgpack");
const WebSocket = require("ws");

const ENDPOINT = "wss://api.fish.audio/v1/duplex/converse";
const HZ = 16000, TICK = 20, FRAME = HZ * 2 * TICK / 1000;
const SILENCE = Buffer.alloc(FRAME);
const MAX_FRAME = 131072;
const ERRORS = {
  401: "Fish 密钥无效，请检查服务端配置。",
  402: "Fish 余额不足或已达到密钥消费上限。",
  403: "Fish 密钥缺少实时通话权限（realtime:write）。",
  429: "Fish 实时通话繁忙，请稍后重拨。",
  1000: "Fish 已结束通话。",
  1002: "Fish 实时音频协议不兼容。",
  1009: "通话数据超出 Fish 单帧限制。",
  1012: "Fish 服务正在重启，请稍后重拨。",
  4002: "Fish 密钥已达到消费上限，通话已结束。",
  4400: "Fish 未接受通话参数，请检查音色与音频设置。",
  4408: "Fish 等待音频超时，通话已结束。",
  4409: "通话网络拥堵，已断开连接。",
  4413: "已达到 Fish 单次通话时长上限。",
  4429: "Fish 实时通话繁忙，请稍后重拨。",
  4500: "Fish 实时语音服务暂不可用。",
};
const DISCONNECTED = "Fish 实时通话连接中断，请重新拨打。";
const BAD_FRAME = "Fish 返回了无法识别的通话数据。";
const replyError = "本次语音回复失败，已结束通话。";
const openFish = (url, options) => new WebSocket(url, options);

// push() accepts PCM16-LE mono from the browser. No credentials, provider frames,
// exception strings or unplayed assistant text leave this adapter.
export function createFishDuplex({
  key, referenceId, reply, emit, audio, fail, signal, onHeard = reply?.onHeard,
  connect = openFish, now = () => performance.now(),
}) {
  if (typeof key !== "string" || !/^[\x21-\x7e]{1,2048}$/.test(key) ||
      typeof referenceId !== "string" || !/^[a-f0-9]{32}$/.test(referenceId)) {
    throw new Error("低延迟通话需要可用的 Fish 密钥和音色。");
  }
  const { promise: ready, resolve, reject } = Promise.withResolvers();
  let socket, startup, pump, duration, active, closed = false, started = false;
  let mic = Buffer.alloc(0), muted = false, outputRate, frameLimit = MAX_FRAME, textLimit = 4096;
  let lastRx = 0, nextFrame = 0, counter = 0, lastSeq = -1, discardAudio = false;
  const turns = new Set(), pending = new Map();
  const notify = (state) => emit({ type: "state", state });
  const caption = (role, text, final, id) => emit({ type: "caption", role, text, final, id });
  function end(reason) {
    if (closed) return;
    closed = true;
    signal?.removeEventListener("abort", close);
    clearTimeout(startup);
    clearInterval(pump);
    clearTimeout(duration);
    mic = Buffer.alloc(0);
    for (const run of pending.values()) {
      clearTimeout(run.timer);
      run.controller.abort();
    }
    pending.clear();
    active = null;
    reply.close?.();
    if (!started) reject(new Error(reason || "通话已取消。"));
    // Never reconnect automatically. The API bills even when the mic is muted.
    if (socket?.readyState === WebSocket.CONNECTING) socket.terminate();
    else if (socket?.readyState === WebSocket.OPEN) {
      socket.close(1000);
      const force = setTimeout(() => socket.terminate(), 1000);
      force.unref();
      socket.once("close", () => clearTimeout(force));
    }
    if (reason) fail(reason);
  }
  function close() { end(); }
  function send(frame) {
    if (closed) return false;
    if (socket.readyState !== WebSocket.OPEN) { end(DISCONNECTED); return false; }
    if (socket.bufferedAmount > 65536) { end(ERRORS[4409]); return false; }
    try {
      const bytes = encode(frame);
      if (bytes.byteLength > frameLimit) { end(ERRORS[1009]); return false; }
      socket.send(bytes, { binary: true }, error => { if (error) end(DISCONNECTED); });
      return true;
    } catch { end(DISCONNECTED); return false; }
  }
  function push(buffer) {
    if (closed || muted || !(buffer instanceof Uint8Array) || !buffer.length ||
        buffer.length % 2 || buffer.length > HZ * 2) return false;
    // Keep 500 ms at most, dropping stale input if the browser gets behind.
    mic = Buffer.concat([mic, buffer]).subarray(-HZ);
    return true;
  }
  function mute(value) {
    muted = !!value;
    if (muted) mic = Buffer.alloc(0);
  }
  function tick() {
    const at = now();
    if (at - lastRx > 15000) return end("Fish 实时音频响应超时，已结束通话。");
    if (at + 1 < nextFrame) return;
    // Send up to 100 ms in one frame if the event loop slipped. Do not build
    // up a burst after lengthy suspension. Pad missing samples with silence.
    const n = Math.min(5, 1 + Math.floor((at + 1 - nextFrame) / TICK));
    nextFrame += n * TICK;
    if (nextFrame <= at) nextFrame = at + TICK;
    const size = n * FRAME;
    let chunk;
    if (mic.length >= size) chunk = mic.subarray(0, size);
    else if (mic.length === 0 && n === 1) chunk = SILENCE;
    else {
      chunk = Buffer.alloc(size);
      mic.copy(chunk);
    }
    mic = mic.subarray(size);
    send({ type: "audio", data: chunk });
  }
  function begin(m) {
    if (started || m.audio?.encoding !== "pcm_s16le" || m.audio.sample_rate !== HZ) return end(BAD_FRAME);
    outputRate = m.audio.output_sample_rate;
    if (!Number.isInteger(outputRate) || outputRate < 8000 || outputRate > 48000) return end(BAD_FRAME);
    const limit = (value, max) => Number.isSafeInteger(value) && value > 0 ? Math.min(value, max) : max;
    frameLimit = limit(m.limits?.max_message_bytes, MAX_FRAME);
    textLimit = Math.min(limit(m.limits?.max_text_bytes, 4096), frameLimit - 128);
    if (frameLimit < FRAME * 5 + 32 || textLimit < 4) return end(BAD_FRAME);
    started = true;
    clearTimeout(startup);
    duration = setTimeout(() => end(ERRORS[4413]), 1000 * limit(m.limits?.max_session_s, 1800));
    nextFrame = now() + TICK;
    pump = setInterval(tick, TICK);
    resolve({ sampleRate: outputRate });
    notify("listening");
  }
  function heard(run, text, interrupted) {
    clearTimeout(run.timer);
    pending.delete(run.id);
    onHeard?.(text, { turnId: run.turnId, replyId: run.id, interrupted });
    caption("assistant", text, true, run.id);
  }
  function interrupt(remote = false) {
    if (closed || !started) return;
    const run = active;
    if (!run) {
      if (!remote) emit({ type: "interrupt" });
      return;
    }
    active = null;
    run.controller.abort();
    run.interrupted = true;
    if (run.sent) {
      if (!remote && !send({ type: "reply.cancel", reply_id: run.id })) return;
      discardAudio = true;
      // The authoritative heard prefix arrives later, in reply.done.
      clearTimeout(run.timer);
      run.timer = setTimeout(() => {
        if (!closed && pending.has(run.id)) heard(run, "", true);
      }, 5000);
    } else heard(run, "", true);
    emit({ type: "interrupt" });
    notify("listening");
  }
  function speak(run, text, last) {
    if (closed || run !== active || run.finished) return;
    if (typeof text !== "string" || run.sent.length + text.length > 4096) return end(replyError);
    // Limit each MessagePack request by UTF-8 bytes without splitting a code point.
    const parts = [];
    let part = "", bytes = 0;
    for (const char of text) {
      const count = Buffer.byteLength(char);
      if (bytes + count > textLimit) { parts.push(part); part = ""; bytes = 0; }
      part += char;
      bytes += count;
    }
    if (part || last) parts.push(part);
    for (let i = 0; i < parts.length; i++) {
      if (!send({ type: "reply.text", reply_id: run.id, text: parts[i], last: last && i === parts.length - 1 })) return;
      run.sent += parts[i];
    }
    run.finished = last;
  }
  async function answer(m) {
    if (typeof m.text !== "string" || !m.text.trim() || !m.turn_id || typeof m.turn_id !== "string") return;
    if (turns.has(m.turn_id)) return;
    turns.add(m.turn_id);
    if (turns.size > 256) turns.delete(turns.values().next().value);
    if (active) interrupt();
    if (closed) return;
    caption("user", m.text, true, m.turn_id);
    notify("thinking");
    const run = { id: "r-" + (++counter), turnId: m.turn_id, controller: new AbortController(), sent: "" };
    pending.set(run.id, run);
    active = run;
    run.timer = setTimeout(() => end("等待通话回复超时，已结束通话。"), 35000);
    try {
      const full = await reply(m.text, {
        signal: run.controller.signal, onDelta: delta => speak(run, delta, false),
        turnId: m.turn_id, replyId: run.id, deferHistory: true,
      });
      if (closed || active !== run) return;
      if (typeof full !== "string" || !full.trim()) return end(replyError);
      // Some adapters send deltas only for part of the final response. Never
      // repeat the complete answer if a normalized return value differs.
      speak(run, full.startsWith(run.sent) ? full.slice(run.sent.length) : "", true);
      if (!closed && active === run) {
        clearTimeout(run.timer);
        run.timer = setTimeout(() => end("等待语音播放完成超时，已结束通话。"), 90000);
      }
    } catch { if (!closed && active === run) end(replyError); }
  }
  function receive(raw, binary) {
    if (closed) return;
    try {
      if (!binary || raw.byteLength > MAX_FRAME) return end(BAD_FRAME);
      const m = decode(raw, { maxStrLength: 16384, maxBinLength: MAX_FRAME, maxArrayLength: 128, maxMapLength: 128 });
      if (typeof m?.type !== "string") return end(BAD_FRAME);
      if (Number.isSafeInteger(m.seq)) {
        if (m.seq <= lastSeq) return;
        lastSeq = m.seq;
      }
      lastRx = now();
      if (m.type === "error") {
        if (m.code === "api_key_spend_limit_exceeded") return end(ERRORS[4002]);
        if (m.code === "invalid_session_start") return end(ERRORS[4400]);
        return end(ERRORS[4500]);
      }
      if (m.type === "session.started") return begin(m);
      if (!started) return end(BAD_FRAME);
      const run = pending.get(m.reply_id);
      switch (m.type) {
        case "audio": {
          if (!(m.data instanceof Uint8Array) || m.data.length % 2) return end(BAD_FRAME);
          if (!discardAudio && m.data.length) audio(Buffer.from(m.data.buffer, m.data.byteOffset, m.data.byteLength), outputRate);
          break;
        }
        case "turn.interim":
          if (typeof m.text === "string") caption("user", m.text, false, m.turn_id);
          break;
        case "turn.dropped":
          caption("user", "", true, m.turn_id);
          break;
        case "turn.committed":
          // No speculative LLM/tool calls. An aside never interrupts a reply.
          if (m.kind === "turn") void answer(m).catch(() => end(replyError));
          else if (m.kind === "aside") caption("user", "", true, m.turn_id);
          break;
        case "reply.started":
          if (run && run === active) { discardAudio = false; notify("speaking"); }
          break;
        case "reply.progress":
          if (run && run === active && Number.isSafeInteger(m.spoken_chars) && m.spoken_chars > 0)
            caption("assistant", Array.from(run.sent).slice(0, m.spoken_chars).join(""), false, run.id);
          break;
        case "reply.interrupted":
          if (run && run === active) interrupt(true);
          break;
        case "reply.done":
          if (!run) break;
          if (run === active) {
            active = null;
            if (!run.finished) run.controller.abort();
            if (m.status !== "completed") emit({ type: "interrupt" });
            notify("listening");
          }
          if (!active) discardAudio = false;
          heard(run, typeof m.heard_text === "string" ? m.heard_text : "", !!run.interrupted || m.status !== "completed");
          break;
      }
    } catch { end(BAD_FRAME); }
  }

  if (signal?.aborted) close();
  else {
    signal?.addEventListener("abort", close, { once: true });
    try {
      socket = connect(ENDPOINT, {
        headers: { Authorization: "Bearer " + key },
        handshakeTimeout: 10000, maxPayload: MAX_FRAME, perMessageDeflate: false, followRedirects: false,
      });
      startup = setTimeout(() => end("Fish 通话启动超时，请稍后重拨。"), 20000);
      socket.on("open", () => send({
        type: "session.start", language: "zh",
        voice: { reference_id: referenceId },
        audio: { encoding: "pcm_s16le", sample_rate: HZ, noise_cancellation: true },
        turns: { interim: true, eager: false, backchannel: true },
        playback: { delay_ms: 240 },
      }));
      socket.on("message", receive);
      socket.on("unexpected-response", (_request, response) => {
        response.destroy();
        end(ERRORS[response.statusCode] || DISCONNECTED);
      });
      socket.on("error", () => end(DISCONNECTED));
      socket.on("close", code => end(ERRORS[code] || DISCONNECTED));
    } catch { end(DISCONNECTED); }
  }
  return { ready, push, mute, interrupt: () => interrupt(), close };
}

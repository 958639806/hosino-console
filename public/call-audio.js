// Transport is per call. The owner cookie is same-origin and the one-use ticket
// is sent only in the first WebSocket frame, never in a URL or a log.
const workletURL = new URL("./call-processor.js", import.meta.url);
workletURL.search = new URL(import.meta.url).search;
const ignore = () => {};
const safe = fn => { try { fn(); } catch {} };
const micError = error => ({
  NotAllowedError: "请允许这个网站使用麦克风后再拨打",
  SecurityError: "浏览器禁止访问麦克风，请检查网站权限",
  NotFoundError: "没有找到可用的麦克风",
  NotReadableError: "麦克风正被占用，请检查设备后再拨打",
  OverconstrainedError: "麦克风不支持所需的采集方式",
  AbortError: "麦克风启动被中断，请重新拨打",
})[error?.name] || "无法启动麦克风，请检查设备与浏览器权限";

function makePlayback(ctx, played, fail) {
  const gain = ctx.createGain(), sources = new Set();
  gain.connect(ctx.destination);
  let queued = 0, until = 0, generation = 0, chain = Promise.resolve(), doneTimer;

  function clear() {
    ++generation;
    clearTimeout(doneTimer);
    chain = Promise.resolve();
    queued = until = 0;
    for (const node of sources) {
      node.onended = null;
      safe(() => node.stop());
      safe(() => node.disconnect());
    }
    sources.clear();
  }

  function schedule(buf, delay) {
    if (!buf || !Number.isFinite(buf.duration) || buf.duration <= 0 || buf.duration > 120 ||
        sources.size >= 1024 || until - ctx.currentTime > 30) throw new Error();
    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.connect(gain);
    source.onended = () => {
      source.disconnect();
      sources.delete(source);
      if (!sources.size && !queued) doneTimer = setTimeout(played, 65);
    };
    sources.add(source);
    const start = until > ctx.currentTime ? until : ctx.currentTime + delay;
    source.start(start);
    until = start + buf.duration;
  }

  function append(bytes, format) {
    if (!format || !bytes.byteLength || bytes.byteLength > 4 * 1024 * 1024 ||
        (format.format === "pcm16" && (bytes.byteLength % 2 || bytes.byteLength > format.sampleRate * 4)) ||
        queued + bytes.byteLength > 5 * 1024 * 1024) return fail("通话音频格式异常");
    clearTimeout(doneTimer);
    // decodeAudioData can detach the input ArrayBuffer.
    const size = bytes.byteLength;
    queued += size;
    const revision = generation;
    // Serialise decodeAudioData without letting a cancelled decode block a new turn.
    chain = chain.then(async () => {
      if (revision !== generation) return;
      let buf;
      if (format.format === "mp3") {
        buf = await ctx.decodeAudioData(bytes);
      } else {
        const frame = new DataView(bytes);
        buf = ctx.createBuffer(1, bytes.byteLength / 2, format.sampleRate);
        const samples = buf.getChannelData(0);
        for (let i = 0; i < samples.length; ++i) samples[i] = frame.getInt16(i * 2, true) / 32768;
      }
      if (revision !== generation) return;
      // Match Live 3's playback.delay_ms on startup and after an underrun.
      schedule(buf, format.format === "pcm16" ? 0.240 : 0.035);
      queued -= size;
    }).catch(() => { if (revision === generation) fail("无法播放通话音频，请重新拨打"); });
  }

  return {
    append, clear,
    audible(value) { gain.gain.value = value ? 1 : 0; },
    close() { clear(); gain.disconnect(); },
  };
}

export function createCallAudio({ onEvent = ignore, onLevel = ignore, onEnd = ignore,
                                  request, signal, host = globalThis } = {}) {
  let socket, ctx, stream, input, capture, output, format, timer, begin, resolveStart;
  let ended = false, ready = false, muted = false, audible = true, interrupting = false, epoch = 0;
  const state = value => onEvent({ type: "state", state: value });
  const stop = () => finish("已挂断");
  const hidden = () => { if (host.document?.hidden) finish("页面已隐藏，通话已结束"); };
  const offline = () => finish("网络已断开，通话已结束", true);
  const stopTracks = source => source?.getTracks().forEach(track => {
    track.onended = null;
    safe(() => track.stop());
  });

  function finish(reason, failed = false) {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
    host.removeEventListener?.("pagehide", stop);
    host.removeEventListener?.("offline", offline);
    host.document?.removeEventListener("visibilitychange", hidden);
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
      if (socket.readyState === 1) safe(() => socket.send(JSON.stringify({ type: "stop" })));
      safe(() => socket.close(1000));
    }
    stopTracks(stream);
    if (capture) {
      capture.port.onmessage = capture.onprocessorerror = null;
      safe(() => capture.port.close());
      safe(() => capture.disconnect());
    }
    safe(() => input?.disconnect());
    safe(() => output?.close());
    if (ctx) {
      ctx.onstatechange = null;
      safe(() => Promise.resolve(ctx.close()).catch(ignore));
    }
    resolveStart?.(false);
    safe(() => onLevel(0));
    if (failed) safe(() => onEvent({ type: "error", message: reason }));
    safe(() => onEnd(reason));
  }

  const fail = reason => finish(reason, true);
  function deadline(ms, reason, error = true) {
    clearTimeout(timer);
    timer = setTimeout(() => finish(reason, error), ms);
  }
  function send(value) {
    if (ended) return;
    try {
      if (socket?.readyState !== 1 || socket.bufferedAmount > 65536) return fail("网络延迟过高，通话已结束");
      socket.send(value instanceof ArrayBuffer ? value : JSON.stringify(value));
    } catch { offline(); }
  }
  function syncMic() {
    const active = ready && !muted && !ended;
    for (const track of stream?.getAudioTracks() || []) track.enabled = active;
    capture?.port.postMessage({ active, epoch: ++epoch });
    if (!active) onLevel(0);
  }

  function receive(data, mode) {
    if (ended) return;
    if (data instanceof ArrayBuffer) {
      if (ready && !interrupting) output.append(data, format);
      return;
    }
    if (typeof data !== "string" || data.length > 65536) return fail("通话数据异常");
    const msg = JSON.parse(data);
    if (msg.type === "error") return fail(String(msg.message || "通话暂时不可用").slice(0, 180));
    if (msg.type === "end") return finish(String(msg.reason || "通话已结束").slice(0, 180));
    if (msg.type === "ready") {
      if (ready || msg.mode !== mode || !Number.isFinite(msg.maxSeconds) ||
          msg.maxSeconds <= 0 || msg.maxSeconds > 86400) return fail("通话参数无效");
      if (ctx.state !== "running") return fail("浏览器暂停了音频，请回到前台重新拨打");
      ready = true;
      deadline(msg.maxSeconds * 1000, "已达到单次通话时限", false);
      syncMic();
      if (muted) send({ type: "mute", value: true });
      if (ended) return;
      resolveStart(true);
      onEvent(msg);
      return;
    }
    if (!ready) return;
    if (msg.type === "audio") {
      if (msg.format !== "mp3" && !(msg.format === "pcm16" && Number.isInteger(msg.sampleRate) &&
          msg.sampleRate >= 8000 && msg.sampleRate <= 96000)) return fail("不支持的通话音频格式");
      format = { format: msg.format, sampleRate: msg.sampleRate };
    } else if (msg.type === "interrupt") {
      interrupting = false;
      output.clear();
      onEvent(msg);
    } else if (msg.type === "state" && ["listening", "thinking", "speaking"].includes(msg.state)) {
      if (msg.state !== "speaking") interrupting = false;
      onEvent(msg);
    } else if (msg.type === "caption" && ["user", "assistant"].includes(msg.role) && typeof msg.text === "string") {
      onEvent(msg);
    }
  }

  async function connect(mode, normalTtsFeeConfirmed) {
    if (signal?.aborted) return stop();
    if (!["normal", "low"].includes(mode)) return fail("不支持这种通话方式");
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(host.location?.hostname);
    const secure = host.location?.protocol === "https:";
    if (host.isSecureContext === false || (!secure && !(local && host.location?.protocol === "http:")))
      return fail("请使用 HTTPS 打开控制台后再拨打");
    const Audio = host.AudioContext || host.webkitAudioContext;
    if (!Audio || !host.AudioWorkletNode || !host.navigator?.mediaDevices?.getUserMedia || !host.WebSocket)
      return fail("当前浏览器不支持语音通话，请使用新版浏览器");
    signal?.addEventListener("abort", stop, { once: true });
    host.addEventListener?.("pagehide", stop);
    host.addEventListener?.("offline", offline);
    host.document?.addEventListener("visibilitychange", hidden);
    hidden();
    if (ended) return;
    state("connecting");
    if (ended) return;
    deadline(45000, "等待麦克风授权超时，请重新拨打");
    // Unlock playback and ask for a microphone in the original click handler.
    // No ticket or paid connection is created until both paths are usable.
    ctx = new Audio({ latencyHint: "interactive" });
    const mic = Promise.resolve(host.navigator.mediaDevices.getUserMedia({
      video: false,
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })).then(value => {
      if (ended) return stopTracks(value);
      stream = value;
      const tracks = stream.getAudioTracks();
      if (!tracks.length || tracks.some(t => t.readyState === "ended")) return fail("未找到可用的麦克风");
      for (const track of tracks) {
        track.enabled = false;
        track.onended = () => fail("麦克风已断开，通话已结束");
      }
    }, error => fail(micError(error)));
    await Promise.all([mic, ctx.resume(), ctx.audioWorklet.addModule(workletURL.href)]);
    if (ended) return;
    if (ctx.state !== "running") return fail("无法启动音频，请点击拨打按钮重试");
    ctx.onstatechange = () => {
      if (ready && ctx.state !== "running") fail("浏览器暂停了音频，通话已结束");
    };
    output = makePlayback(ctx, () => send({ type: "played" }), fail);
    output.audible(audible);
    input = ctx.createMediaStreamSource(stream);
    capture = new host.AudioWorkletNode(ctx, "hosino-call-capture", {
      numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit", outputChannelCount: [1],
    });
    capture.onprocessorerror = () => fail("麦克风处理异常，通话已结束");
    capture.port.onmessage = ({ data }) => {
      if (ended || !ready || muted || data.epoch !== epoch) return;
      send(data.pcm);
      if (!ended) onLevel(data.level);
    };
    input.connect(capture);
    capture.connect(ctx.destination);
    deadline(20000, "通话连接超时，请重新拨打");
    let reply;
    const ticketBody = { mode, confirm: true };
    if (mode === "normal" && normalTtsFeeConfirmed === true) ticketBody.normalTtsFeeConfirmed = true;
    try { reply = await request("/api/companion/ticket", ticketBody); }
    catch (err) {
      return fail(err?.status === 401 ? "请重新登录后拨打" :
        err?.status === 428 ? "请刷新页面并重新确认普通通话的语音合成费用" :
        err?.status === 429 ? "通话次数或时长已达上限，稍后再试" :
        err?.status === 409 ? "已有通话进行中" : "暂时无法申请通话，请检查连接和服务配置");
    }
    if (ended) return;
    if (typeof reply?.ticket !== "string" || !reply.ticket) return fail("未获得有效通话凭证");
    const url = new URL("/api/companion/call", host.location.origin);
    url.protocol = secure ? "wss:" : "ws:";
    socket = new host.WebSocket(url.href);
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      send({ type: "start", mode, ticket: reply.ticket });
      reply = null;
    };
    socket.onmessage = ({ data }) => {
      try { receive(data, mode); } catch { fail("通话数据异常，连接已关闭"); }
    };
    socket.onerror = () => fail("无法连接通话服务，请稍后再试");
    socket.onclose = () => fail("通话连接已断开");
  }

  return {
    start(mode, consent) {
      if (ended) return Promise.resolve(false);
      if (!begin) {
        begin = new Promise(resolve => { resolveStart = resolve; });
        connect(mode, consent?.normalTtsFeeConfirmed).catch(() => fail("无法启动通话，请检查浏览器和音频设备"));
      }
      return begin;
    },
    mute(value) {
      if (ended || muted === !!value) return;
      muted = !!value;
      syncMic();
      if (ready) send({ type: "mute", value: muted });
    },
    speaker(value) {
      if (ended) return;
      audible = !!value;
      output?.audible(audible);
    },
    interrupt() {
      if (!ready || ended || interrupting) return;
      interrupting = true;
      output.clear();
      send({ type: "interrupt" });
    },
    stop,
  };
}

import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { setTimeout as sleep, setImmediate as tick } from "node:timers/promises";
import { createCallAudio } from "../public/call-audio.js?v=synthetic";

const processor = readFileSync(new URL("../public/call-processor.js", import.meta.url), "utf8");
function harness(rate) {
  let Capture;
  const packets = [];
  vm.runInNewContext(processor, {
    sampleRate: rate,
    AudioWorkletProcessor: class { port = { postMessage: event => packets.push(event) }; },
    registerProcessor(name, ctor) { assert.equal(name, "hosino-call-capture"); Capture = ctor; },
  });
  const worklet = new Capture();
  const toggle = (active, epoch) => worklet.port.onmessage({ data: { active, epoch } });
  function feed(count, fn) {
    for (let i = 0; i < count; i += 128) {
      const samples = Float32Array.from({ length: Math.min(128, count - i) }, (_, j) => fn(i + j));
      assert.equal(worklet.process([[samples]]), true);
    }
  }
  return { packets, toggle, feed };
}

test("capture produces exactly 50 little-endian 16 kHz mono frames per second at browser rates", () => {
  for (const rate of [44100, 48000, 96000]) {
    const { packets, toggle, feed } = harness(rate);
    feed(128, () => 1);
    assert.equal(packets.length, 0);
    toggle(true, 1);
    feed(rate, () => -0.5);
    assert.equal(packets.length, 50);
    for (const packet of packets) {
      assert.equal(packet.epoch, 1);
      assert.equal(packet.pcm.byteLength, 640);
      assert.equal(packet.level, 1);
      assert.equal(new DataView(packet.pcm).getInt16(100, true), -16384);
    }
  }
});

test("capture resists aliasing and does not leak a partial utterance across mute", () => {
  const { packets, toggle, feed } = harness(48000);
  toggle(true, 1);
  feed(48000 / 4, i => Math.sin(2 * Math.PI * i / 4));
  assert.ok(packets.slice(1).every(x => x.level < 0.01));
  feed(128, () => 1);
  toggle(false, 2);
  feed(4800, () => 1);
  const before = packets.length;
  toggle(true, 3);
  feed(960, () => 0);
  assert.equal(packets.length, before + 1);
  assert.equal(packets.at(-1).epoch, 3);
  assert.ok(new Uint8Array(packets.at(-1).pcm).every(b => b === 0));
});

function setup(t, { permission, ticket, decode, origin = "https://example.test" } = {}) {
  const requests = [], events = [], levels = [], ends = [], sources = [], sockets = [], contexts = [];
  const controller = new AbortController();
  const track = { enabled: true, stopped: 0, stop() { this.stopped++; } };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const host = new EventTarget();
  const node = () => ({ connect() {}, disconnect() { this.disconnected = true; } });
  Object.assign(host, {
    isSecureContext: true, location: new URL(origin), document: new EventTarget(),
    navigator: { mediaDevices: { getUserMedia(options) {
      assert.equal(options.video, false);
      assert.equal(options.audio.echoCancellation, true);
      return permission ? permission(stream) : Promise.resolve(stream);
    } } },
    WebSocket: class {
      constructor(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }
      open() { this.readyState = 1; this.onopen(); }
      send(frame) { this.sent.push(typeof frame === "string" ? JSON.parse(frame) : frame); }
      receive(data) { this.onmessage({ data: data instanceof ArrayBuffer ? data : JSON.stringify(data) }); }
      close() { this.readyState = 3; }
    },
    AudioContext: class {
      constructor() {
        contexts.push(this);
        this.currentTime = 5;
        this.audioWorklet = { addModule: url => { this.moduleURL = url; } };
      }
      resume() { this.state = "running"; }
      close() { this.state = "closed"; }
      createGain() { return this.gain = { ...node(), gain: { value: 1 } }; }
      createMediaStreamSource() { return this.input = node(); }
      createBuffer(channels, n, sampleRate) {
        const data = new Float32Array(n);
        assert.equal(channels, 1);
        return { duration: n / sampleRate, getChannelData: () => data };
      }
      createBufferSource() {
        const source = { ...node(), start(at) { this.started = at; }, stop() { this.stopped = true; } };
        sources.push(source);
        return source;
      }
      decodeAudioData(bytes) {
        structuredClone(bytes, { transfer: [bytes] });
        return decode ? decode() : Promise.resolve({ duration: 1 });
      }
    },
    AudioWorkletNode: class {
      constructor(ctx, name) {
        assert.equal(name, "hosino-call-capture");
        ctx.capture = this;
        Object.assign(this, node());
        this.port = { postMessage: data => { this.config = data; }, close: () => { this.closed = true; } };
      }
      push(epoch = this.config.epoch) {
        this.port.onmessage({ data: { epoch, level: 0.5, pcm: new ArrayBuffer(640) } });
      }
    },
  });
  const call = createCallAudio({
    host, signal: controller.signal, onEvent: e => events.push(e), onLevel: x => levels.push(x),
    onEnd: msg => ends.push(msg), request: async (path, body) => {
      requests.push({ path, body });
      return ticket ? ticket() : { ticket: "test-only" };
    },
  });
  t.after(call.stop);
  async function start(mode = "normal") {
    const result = call.start(mode);
    await tick();
    const ws = sockets[0];
    assert.equal(ws.binaryType, "arraybuffer");
    ws.open();
    ws.receive({ type: "ready", maxSeconds: 60, mode });
    assert.equal(await result, true);
    return { ws, ctx: contexts[0] };
  }
  return { call, host, start, sockets, contexts, track, events, levels, ends, sources, requests, controller };
}

test("same-origin one-use ticket, mic gating and controls survive mute races", async t => {
  const { call, start, requests, track, levels, ends, events } = setup(t);
  const { ws, ctx } = await start("low");
  assert.equal(ws.url, "wss://example.test/api/companion/call");
  assert.match(ctx.moduleURL, /call-processor\.js\?v=synthetic$/);
  assert.deepEqual(requests, [{ path: "/api/companion/ticket", body: { mode: "low", confirm: true } }]);
  assert.deepEqual(ws.sent, [{ type: "start", mode: "low", ticket: "test-only" }]);
  const first = ctx.capture.config.epoch;
  ctx.capture.push();
  assert.equal(ws.sent.at(-1).byteLength, 640);
  assert.equal(levels.at(-1), 0.5);
  call.mute(true);
  assert.equal(track.enabled, false);
  ctx.capture.push();
  call.mute(false);
  ctx.capture.push(first);
  assert.equal(track.enabled, true);
  assert.deepEqual(ws.sent.slice(2), [{ type: "mute", value: true }, { type: "mute", value: false }]);
  ws.receive({ type: "caption", role: "assistant", text: "你好", final: true });
  assert.equal(events.at(-1).text, "你好");
  call.stop();
  call.stop();
  assert.equal(track.stopped, 1);
  assert.equal(ws.sent.at(-1).type, "stop");
  assert.equal(ctx.state, "closed");
  assert.ok(ctx.capture.closed && ctx.input.disconnected && ctx.gain.disconnected);
  assert.equal(ends.length, 1);
  assert.equal(await call.start("low"), false);
});

test("PCM frames are scheduled contiguously and a local or remote interruption clears playback", async t => {
  const { call, start, sources } = setup(t);
  const { ws, ctx } = await start("low");
  ws.receive({ type: "audio", format: "pcm16", sampleRate: 24000 });
  const buf = new ArrayBuffer(960);
  new DataView(buf).setInt16(0, -16384, true);
  ws.receive(buf);
  ws.receive(buf);
  await tick();
  assert.equal(sources[0].buffer.getChannelData(0)[0], -0.5);
  assert.equal(sources[0].started, ctx.currentTime + 0.240);
  assert.equal(sources[1].started, sources[0].started + 0.02);
  call.interrupt();
  assert.ok(sources.every(n => n.stopped && n.disconnected));
  assert.equal(ws.sent.at(-1).type, "interrupt");
  ws.receive(buf);
  await tick();
  assert.equal(sources.length, 2);
  ctx.currentTime = 9;
  ws.receive({ type: "interrupt" });
  ws.receive(buf);
  await tick();
  assert.equal(sources.length, 3);
  assert.equal(sources[2].started, ctx.currentTime + 0.240);
  ws.receive({ type: "interrupt" });
  assert.ok(sources[2].stopped);
});

test("MP3 acknowledges playback with disabled speaker and a detached decode buffer", async t => {
  const { call, start, sources } = setup(t);
  const { ws, ctx } = await start();
  call.speaker(false);
  assert.equal(ctx.gain.gain.value, 0);
  ws.receive({ type: "audio", format: "mp3" });
  ws.receive(new ArrayBuffer(128));
  await tick();
  assert.equal(sources[0].started, ctx.currentTime + 0.035);
  sources[0].onended();
  await sleep(90);
  assert.equal(ws.sent.at(-1).type, "played");
  call.speaker(true);
  assert.equal(ctx.gain.gain.value, 1);
});

test("a late decode cannot play over a new turn, and hangup cancels the final played event", async t => {
  const deferred = Promise.withResolvers();
  const { start, sources, call } = setup(t, { decode: () => deferred.promise });
  const { ws } = await start();
  ws.receive({ type: "audio", format: "mp3" });
  ws.receive(new ArrayBuffer(128));
  await tick();
  ws.receive({ type: "interrupt" });
  ws.receive({ type: "audio", format: "pcm16", sampleRate: 16000 });
  ws.receive(new ArrayBuffer(640));
  await tick();
  deferred.resolve({ duration: 5 });
  await tick();
  assert.equal(sources.length, 1);
  sources[0].onended();
  call.stop();
  await sleep(90);
  assert.ok(!ws.sent.some(e => e.type === "played"));
});

test("denied, hidden or insecure contexts never create a paid session", async t => {
  const denied = setup(t, { permission: () => Promise.reject({ name: "NotAllowedError" }) });
  assert.equal(await denied.call.start("low"), false);
  assert.match(denied.ends[0], /允许/);
  assert.equal(denied.requests.length, 0);
  assert.equal(denied.contexts[0].state, "closed");
  const insecure = setup(t, { origin: "http://outside.test" });
  assert.equal(await insecure.call.start("low"), false);
  assert.equal(insecure.contexts.length, 0);
  const hidden = setup(t);
  hidden.host.document.hidden = true;
  assert.equal(await hidden.call.start("normal"), false);
  assert.equal(hidden.contexts.length, 0);
});

test("abort while awaiting permission or a ticket cannot leave the mic open or dial late", async t => {
  const permission = Promise.withResolvers();
  const x = setup(t, { permission: async stream => { await permission.promise; return stream; } });
  const a = x.call.start("low");
  x.controller.abort();
  assert.equal(await a, false);
  permission.resolve();
  await tick();
  assert.equal(x.track.stopped, 1);
  assert.equal(x.requests.length, 0);
  const ticket = Promise.withResolvers();
  const y = setup(t, { ticket: () => ticket.promise });
  const b = y.call.start("low");
  await tick();
  y.call.stop();
  ticket.resolve({ ticket: "test-only" });
  assert.equal(await b, false);
  await tick();
  assert.equal(y.sockets.length, 0);
  assert.equal(y.track.stopped, 1);
});

test("malformed audio, network congestion, tab hide and device failure all end exactly once", async t => {
  for (const which of ["format", "congestion", "hide", "device", "server"]) {
    const { call, start, host, ends, track } = setup(t, { origin: "http://127.0.0.1:3020" });
    const { ws, ctx } = await start();
    assert.equal(ws.url, "ws://127.0.0.1:3020/api/companion/call");
    if (which === "format") ws.receive({ type: "audio", format: "pcm16", sampleRate: 1 });
    if (which === "congestion") { ws.bufferedAmount = 65537; ctx.capture.push(); }
    if (which === "hide") { host.document.hidden = true; host.document.dispatchEvent(new Event("visibilitychange")); }
    if (which === "device") track.onended();
    if (which === "server") ws.receive({ type: "end", reason: "通话已结束" });
    call.stop();
    assert.equal(ends.length, 1);
    assert.equal(ws.readyState, 3);
    assert.equal(track.stopped, 1);
    assert.equal(ctx.state, "closed");
  }
});

test("only an explicit paid normal consent reaches the ticket endpoint", async t => {
  for (const mode of ["normal","low"]) {
    const f=setup(t);
    const started=f.call.start(mode,{normalTtsFeeConfirmed:true});await tick();
    f.sockets[0].open();f.sockets[0].receive({type:"ready",maxSeconds:60,mode});
    assert.equal(await started,true);
    assert.deepEqual(f.requests[0].body,mode==="normal"?{mode,confirm:true,normalTtsFeeConfirmed:true}:{mode,confirm:true});
    assert.deepEqual(f.sockets[0].sent[0],{type:"start",ticket:"test-only",mode});
    f.call.stop();
  }
});

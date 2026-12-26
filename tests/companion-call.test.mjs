import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import WebSocket from "ws";
import { createCompanionCall } from "../companion-call.mjs";
import { makeSameOrigin } from "../five-features.mjs";

const OWNER = "owner", OTHER = "other-owner-cookie";
const voice = { key: "private-fake-key", referenceId: "a".repeat(32) };

async function fixture(t, overrides = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "companion-call-test-"));
  const dir = path.join(base, "budget");
  const users = new Set([OWNER, OTHER]);
  const calls = [], upstream = [], asrCalls = [];
  let utc = Date.parse("2026-12-15T04:00:00Z");
  const server = http.createServer((_req, res) => { res.writeHead(404).end(); });
  const factory = mode => opts => {
    const p = {
      mode, ...opts, ready: Promise.resolve(), events: [], frames: [],
      push(data) { this.frames.push(data); },
      mute(value) { this.events.push(["mute", value]); },
      interrupt() { this.events.push(["interrupt"]); opts.emit({ type: "interrupt" }); },
      played() { this.events.push(["played"]); },
      close() { this.events.push(["close"]); },
    };
    calls.push(p);
    return p;
  };
  const opts = {
    dir, cookieSid: r => r.headers.cookie, isOwner: r => users.has(r.headers.cookie),
    sameOrigin: makeSameOrigin({ allowed: ["https://unrelated.example"] }),
    getVoice: async () => voice, getPersona: () => "测试角色", subscriptionReady: async () => true,
    generate: async args => { upstream.push(args); args.onDelta?.("听到了"); return "听到了"; },
    asr: {
      status: async () => ({ configured: true }),
      async transcribe(req, sid, url, { signal }) {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        asrCalls.push({ data: Buffer.concat(chunks), headers: req.headers, sid, lang: url.searchParams.get("lang"), signal });
        return { status: 200, body: { text: "早上好" } };
      },
    },
    normalFactory: factory("normal"), lowFactory: factory("low"), now: () => utc,
    ...overrides,
  };
  const api = createCompanionCall(opts);
  api.attach(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const host = "127.0.0.1:" + server.address().port;
  const origin = "http://" + host;
  const req = (cookie = OWNER) => ({ headers: { cookie, host, origin } });
  const issue = async (mode = "normal", cookie = OWNER) =>
    (await api.ticket(req(cookie), { mode, confirm: true })).ticket;
  const url = "ws://" + host + "/api/companion/call";
  const clients = new Set();
  const open = async (cookie = OWNER) => {
    const sock = new WebSocket(url, { origin, headers: { cookie } });
    clients.add(sock);
    const pending = [], waiters = [];
    sock.on("message", (bytes, binary) => {
      const value = binary ? bytes : JSON.parse(bytes.toString());
      if (waiters.length) waiters.shift()(value);
      else pending.push(value);
    });
    const closed = once(sock, "close");
    await once(sock, "open");
    function next() {
      if (pending.length) return Promise.resolve(pending.shift());
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("No WebSocket response")), 2000);
        waiters.push(value => { clearTimeout(timer); resolve(value); });
      });
    }
    const send = obj => sock.send(Buffer.isBuffer(obj) ? obj : JSON.stringify(obj));
    const start = (ticket, mode = "normal") => send({ type: "start", ticket, mode });
    return { sock, next, send, start, closed };
  };
  const dial = async (mode = "normal") => {
    const ticket = await issue(mode);
    const c = await open();
    c.start(ticket, mode);
    const msg = await c.next();
    assert.equal(msg.type, "ready");
    assert.equal(msg.mode, mode);
    assert.deepEqual(await c.next(), { type: "state", state: "listening" });
    return { ...c, max: msg.maxSeconds };
  };
  t.after(async () => {
    api.close();
    for (const ws of clients) ws.terminate();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(base, { force: true, recursive: true });
  });
  return { api, opts, host, origin, url, req, issue, users, calls, upstream, asrCalls, open, dial, dir,
    advance(ms) { utc += ms; } };
}

async function refused(url, origin, cookie = OWNER) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { origin, headers: { cookie }, handshakeTimeout: 1500 });
    ws.on("unexpected-response", (_req, res) => { res.resume(); res.destroy(); resolve(res.statusCode); });
    ws.on("open", () => { ws.terminate(); reject(Error("Unexpected WebSocket upgrade")); });
    ws.on("error", reject);
  });
}

test("only an exact owner origin can request a confirmed ticket and upgrade, with no secret in URLs", async t => {
  const f = await fixture(t);
  const status = await f.api.status();
  assert.equal(status.normal.ready, true);
  assert.equal(status.low.remainingSeconds, 1800);
  assert.doesNotMatch(JSON.stringify(status), /private-fake-key|a{32}/);
  assert.equal(fs.existsSync(f.dir), false);
  await assert.rejects(f.issue("low", "unknown"), { http: 401 });
  await assert.rejects(f.issue("gpt"), { http: 400 });
  await assert.rejects(f.api.ticket(f.req(), { mode: "low", confirm: "true" }), { http: 400 });
  const fake = f.req(); fake.headers.origin = "https://unrelated.example";
  await assert.rejects(f.api.ticket(fake, { mode: "low", confirm: true }), { http: 403 });
  assert.equal(await refused(f.url, f.origin, "anonymous"), 401);
  assert.equal(await refused(f.url, undefined), 403);
  assert.equal(await refused(f.url, "https://unrelated.example"), 403);
  assert.equal(await refused(f.url, f.origin + "/foo"), 403);
  assert.equal(await refused(f.url + "?ticket=oops", f.origin), 404);
  assert.equal(f.calls.length, 0);
});

test("one-use handshake is bound to login, mode and 30 second expiry; no provider runs for stray frames", async t => {
  const f = await fixture(t, { handshakeMs: 100 });
  const token = await f.issue();
  for (const [sid, mode] of [[OTHER, "normal"], [OWNER, "low"]]) {
    const c = await f.open(sid); c.start(token, mode);
    assert.equal((await c.next()).type, "error");
    await c.closed;
  }
  f.advance(30000);
  const late = await f.open(); late.start(token);
  assert.equal((await late.next()).type, "error");
  const early = await f.open(); early.send(Buffer.alloc(640));
  assert.equal((await early.next()).type, "error");
  const blank = await f.open();
  assert.equal((await blank.next()).type, "error");
  assert.equal(f.calls.length, 0);
  const next = await f.issue();
  const good = await f.open(); good.start(next);
  assert.equal((await good.next()).type, "ready");
  await assert.rejects(f.issue(), { http: 409 });
  good.send({ type: "stop" }); await good.closed;
  const replay = await f.open(); replay.start(next);
  assert.equal((await replay.next()).type, "error");
  assert.equal(f.calls.length, 1);
});

test("normal call routes exact PCM frames, recognizer, subscription, MP3, controls and logout", async t => {
  const f = await fixture(t);
  const c = await f.dial(), p = f.calls[0];
  assert.equal(p.mode, "normal"); assert.equal(p.referenceId, voice.referenceId);
  const controller = new AbortController(), wav = Buffer.from("virtual input");
  assert.equal(await p.transcribe(wav, { signal: controller.signal }), "早上好");
  assert.deepEqual(f.asrCalls[0], { data: wav, headers: { "content-type": "audio/wav", "content-length": String(wav.length) },
    sid: OWNER, lang: "zh", signal: controller.signal });
  assert.equal(await p.reply("你好"), "听到了");
  assert.match(f.upstream[0].messages[0].content, /测试角色/);
  const voicePacket = Buffer.alloc(640, 3);
  c.send(voicePacket);
  c.send({ type: "mute", value: true }); c.send(voicePacket); c.send({ type: "mute", value: false });
  c.send({ type: "played" }); c.send({ type: "interrupt" });
  assert.equal((await c.next()).type, "interrupt");
  assert.deepEqual(p.events, [["mute", true], ["mute", false], ["played"], ["interrupt"]]);
  assert.deepEqual(p.frames, [voicePacket]);
  p.audio(Buffer.from("fake mp3"), 0);
  assert.equal((await c.next()).format, "mp3"); assert.deepEqual(await c.next(), Buffer.from("fake mp3"));
  f.api.logout(OWNER);
  assert.equal((await c.next()).type, "error"); await c.closed;
  assert.equal(p.signal.aborted, true);
  assert.equal(p.events.filter(e => e[0] === "close").length, 1);
  assert.equal(fs.existsSync(f.dir), false);
});

test("low calls reserve before starting, include muted time, settle once, and retain the limit after restart", async t => {
  const f = await fixture(t, { dailyLimitSeconds: 60 });
  const c = await f.dial("low"), p = f.calls[0];
  assert.equal(c.max, 60);
  assert.equal(p.mode, "low");
  const second = createCompanionCall(f.opts);
  t.after(() => second.close());
  assert.equal((await second.status()).low.remainingSeconds, 0);
  await assert.rejects(second.ticket(f.req(), { mode: "low", confirm: true }), { http: 429 });
  c.send({ type: "mute", value: true }); c.send({ type: "interrupt" });
  assert.equal((await c.next()).type, "interrupt");
  p.audio(Buffer.alloc(640), 24000);
  assert.deepEqual(await c.next(), { type: "audio", format: "pcm16", sampleRate: 24000 });
  assert.equal((await c.next()).length, 640);
  f.advance(3050);
  c.send({ type: "stop" }); await c.closed;
  assert.equal((await second.status()).low.remainingSeconds, 56);
  const b = await f.dial("low");
  assert.equal(b.max, 56);
  f.advance(56000);
  b.sock.terminate(); await b.closed;
  for (let i = 0; i < 20 && !f.calls[1].signal.aborted; i++) await tick();
  assert.equal(f.calls[1].signal.aborted, true);
  await assert.rejects(f.issue("low"), { http: 429 });
  assert.equal((await second.status()).normal.ready, true);
  f.advance(12 * 3600000);
  assert.equal((await second.status()).low.remainingSeconds, 60);
});

test("call ends on a hard time limit, even while the user is muted", async t => {
  const f = await fixture(t, { dailyLimitSeconds: 1 });
  const c = await f.dial("low");
  c.send({ type: "mute", value: true });
  assert.equal((await c.next()).type, "end");
  await c.closed;
  assert.equal((await f.api.status()).low.remainingSeconds, 0);
  assert.ok(f.calls[0].signal.aborted);
});

test("server-side rate and format checks terminate malformed calls without retries", async t => {
  const f = await fixture(t);
  const c = await f.dial();
  c.send(Buffer.alloc(641));
  assert.equal((await c.next()).type, "error"); await c.closed;
  for (let i = 0; i < 5; ++i) await f.issue();
  await assert.rejects(f.issue(), { http: 429 });
  assert.equal(f.calls.length, 1);
});

test("subscription loss and startup cancellation never start a substitute provider", async t => {
  let loggedIn = true;
  const f = await fixture(t, { subscriptionReady: async () => loggedIn, heartbeatMs: 20 });
  const ticket = await f.issue("low"), c = await f.open();
  loggedIn = false;
  c.start(ticket, "low");
  assert.equal((await c.next()).type, "error"); await c.closed;
  assert.equal(f.calls.length, 0);
  assert.equal((await f.api.status()).normal.ready, false);
  assert.equal(fs.existsSync(f.dir), false);
  loggedIn = true;
  const live = await f.dial();
  f.users.clear();
  assert.equal((await live.next()).type, "error"); await live.closed;
  assert.ok(f.calls[0].signal.aborted);
});

test("invalid storage disables low calls only, ASR failure disables normal calls only", async t => {
  const f = await fixture(t);
  fs.writeFileSync(f.dir, "not a directory");
  const status = await f.api.status();
  assert.equal(status.low.ready, false); assert.equal(status.normal.ready, true);
  await assert.rejects(f.issue("low"), { http: 503 });
  const b = await fixture(t, { asr: { status: async () => ({ configured: false }) } });
  assert.equal((await b.api.status()).normal.ready, false);
  assert.equal((await b.api.status()).low.ready, true);
});

test("hanging up while a credential check is pending does not start a billed connection", async t => {
  const checking = Promise.withResolvers(), release = Promise.withResolvers();
  let count = 0;
  const f = await fixture(t, { subscriptionReady: async () => {
    if (++count === 1) return true;
    checking.resolve();
    return release.promise;
  } });
  const ticket = await f.issue("low"), c = await f.open();
  c.start(ticket, "low");
  await checking.promise;
  c.send({ type: "stop" });
  await c.closed;
  release.resolve(true);
  await tick();
  assert.equal(f.calls.length, 0);
  assert.equal(fs.existsSync(f.dir), false);
});

test("a failed provider startup hides internal errors, closes exactly once and never switches mode", async t => {
  let starts = 0, closes = 0;
  const f = await fixture(t, {
    lowFactory: () => {
      starts++;
      return { ready: Promise.reject(Error(voice.key)), close() { closes++; } };
    },
  });
  const ticket = await f.issue("low"), c = await f.open();
  c.start(ticket, "low");
  const error = await c.next();
  assert.equal(error.type, "error");
  assert.ok(!JSON.stringify(error).includes(voice.key));
  await c.closed;
  assert.equal(starts, 1);
  assert.equal(closes, 1);
  assert.equal(f.calls.length, 0);
  assert.equal((await f.api.status()).normal.ready, true);
});

test("only the operator can set the normal model; old normal tickets cannot authorize Drama 3", async t => {
  const paid=await fixture(t,{normalTtsModel:"drama-3"});
  assert.equal((await paid.api.status()).normal.ttsModel,"drama-3");
  await assert.rejects(paid.issue(),{http:428});
  const confirm={mode:"normal",confirm:true,normalTtsFeeConfirmed:true};
  await assert.rejects(paid.api.ticket(paid.req(),{...confirm,model:"drama-3"}),{http:400});
  const bad=await paid.open(),one=await paid.api.ticket(paid.req(),confirm);
  bad.send({type:"start",mode:"normal",ticket:one.ticket,ttsModel:"s3-pro"});
  assert.equal((await bad.next()).type,"error");assert.equal(paid.calls.length,0);
  const client=await paid.open(),two=await paid.api.ticket(paid.req(),confirm);
  client.start(two.ticket);assert.equal((await client.next()).type,"ready");
  assert.equal(paid.calls[0].ttsModel,"drama-3");
  assert.equal(paid.calls[0].referenceId,voice.referenceId);
  const invalid=await fixture(t,{normalTtsModel:"typo"});
  const state=await invalid.api.status();
  assert.equal(state.normal.ready,false);assert.equal(state.normal.ttsModel,null);
  await assert.rejects(invalid.issue(),{http:503});
  assert.equal(state.low.ready,true);
  await invalid.dial("low");assert.equal(invalid.calls[0].ttsModel,undefined);
});

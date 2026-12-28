import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { randomUUID, randomBytes } from "node:crypto";
import { Duplex } from "node:stream";
import { fileURLToPath } from "node:url";
import { defaults, keys } from "../conversation-lab.mjs";
import { createPersonaCompare, projectCompare } from "../persona-compare.mjs";
import { createCompanionCall } from "../companion-call.mjs";
import { createCompanionService } from "../companion-service.mjs";
import { compareShape } from "../public/persona-compare.js";

// No provider, credentials, WebSocket listener or gateway is used by these tests.
const group = "a".repeat(32);
const scope = "group:" + group;
const status = expected => e => e.http === expected && e.status === expected;
function request() {
  return Object.assign(new EventEmitter(), {
    socket: new EventEmitter(), owner: "owner-fixture",
    method: "POST", headers: { "x-hs": "1", origin: "http://localhost", host: "localhost" },
  });
}
function fixture(overrides = {}) {
  const h = {
    enabled: true, applyToPrivate: { enabled: true }, applyToMain: { enabled: false },
    opinion: { enabled: true, strength: "gentle" }, c2c: { enabled: true },
    dontKnow: { enabled: true }, lifeDay: { enabled: false }, favourTone: { enabled: false },
    quirk: { enabled: true, phrases: ["never-send-this-phrase"], probability: 0.2 },
    perGroup: { [scope]: { enabled: true } }, optOut: { ["b".repeat(32)]: ["style"] },
  };
  const lab = { ...defaults(), enabled: true, private: true, groups: [group.toUpperCase()] };
  const calls = [], req = request();
  let time = 0;
  const service = createPersonaCompare({
    owner: r => r.owner, human: () => h, lab: () => lab, quietGuard: () => {},
    phoneBusy: () => false, now: () => time,
    subscription: { available: () => true, text: input => { calls.push(input); return "示例回答"; } },
    ...overrides,
  });
  function body(key = scope) {
    const expected = projectCompare({ h, lab }, key);
    return {
      confirm: true, requestId: randomUUID(), scope: key, text: "今天好累啊", prior: "none",
      target: "self", tech: false, expected, draft: { ...structuredClone(expected), opinion: "firm" },
      candidates: { saved: ["style"], draft: ["listen", "style"] },
    };
  }
  return { service, req, h, lab, calls, body, advance: ms => time += ms };
}

test("compare projects the public lab settings without identities, phrase lists or opt-outs", async () => {
  const { h, lab, service, req, body, calls } = fixture();
  for (const key of [scope, "private", "group:" + "f".repeat(32)]) {
    const value = projectCompare({ h, lab }, key);
    assert.deepEqual(value, compareShape({ h, lab }, key));
    assert.deepEqual(Object.keys(value.features).sort(), [...keys].sort());
    assert.equal(value.labScope, key === scope || key === "private");
    assert.doesNotMatch(JSON.stringify(value), /never-send|optOut|[0-9a-f]{32}/);
  }
  const input = body();
  const original = structuredClone(input);
  const response = await service.compare(input, req);
  assert.deepEqual(original, input);
  assert.equal(response.ok, true);
  assert.equal(response.source, "subscription");
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0].messages[0].content, calls[1].messages[0].content);
  for (const turn of calls) {
    assert.deepEqual(Object.keys(turn).sort(), ["messages", "signal"]);
    assert.deepEqual(turn.messages.map(x => x.role), ["system", "user"]);
    assert.equal(turn.messages[1].content, input.text);
    assert.doesNotMatch(JSON.stringify(turn.messages), /never-send|owner-fixture|optOut|[0-9a-f]{32}/);
  }
  assert.equal(req.listenerCount("aborted"), 0);
  assert.equal(req.socket.listenerCount("close"), 0);
});

test("malformed, identical, stale or private examples never start a subscription request", async () => {
  let called = 0;
  const { service, req, body, h } = fixture({ subscription: { available() { called++; return false; } } });
  for (const edit of [
    b => b.confirm = false, b => b.provider = "other", b => b.tech = true,
    b => b.scope = "other", b => b.prior = "invented", b => b.target = "other",
    b => b.text = "a".repeat(32), b => b.text = randomUUID(), b => b.text = "有换\n行",
    b => b.text = "\ud800", b => b.text = "字".repeat(241), b => b.text = " ",
    b => b.text = "密码：" + "模拟输入", b => b.expected.raw = true,
    b => b.draft.quirk = -1, b => b.draft.features.style.cooldownMin = 1441,
    b => b.draft.features.listen.probability = 101, b => b.candidates.saved.push("style"),
    b => b.candidates.draft.push("invalid"), b => delete b.expected.features.listen,
    b => { b.draft = structuredClone(b.expected); b.candidates.draft = [...b.candidates.saved]; },
  ]) {
    const payload = body();
    edit(payload);
    await assert.rejects(service.compare(payload, req), status(400));
  }
  const old = body();
  h.opinion.strength = "firm";
  await assert.rejects(service.compare(old, req), status(409));
  req.owner = null;
  await assert.rejects(service.compare(body(), req), status(401));
  assert.equal(called, 0);
});

test("only one subscription response runs at a time and a new saved setting stops the second", async () => {
  const started = Promise.withResolvers(), first = Promise.withResolvers();
  let count = 0;
  const { service, req, body, lab } = fixture({
    subscription: { available: async () => true, text: () => { count++; started.resolve(); return first.promise; } },
  });
  const pending = service.compare(body(), req);
  await started.promise;
  assert.equal(count, 1);
  await assert.rejects(service.compare(body(), req), status(429));
  await assert.rejects(service.withTicket(() => assert.fail()), status(409));
  lab.features.listen.enabled = false;
  first.resolve("第一份");
  await assert.rejects(pending, status(409));
  assert.equal(count, 1);
  assert.equal(await service.withTicket(() => "available"), "available");
});

test("comparison rechecks the login, maintenance window and call state on both arms", async () => {
  for (const trigger of ["logout", "quiet", "phone", "last"]) {
    let quiet = false, phone = false, count = 0;
    const { service, req, body } = fixture({
      quietGuard(op) {
        assert.equal(op, "fun.persona-compare");
        if (quiet) throw Object.assign(new Error("maintenance"), { status: 423, http: 423 });
      },
      phoneBusy: () => phone,
      subscription: {
        available: () => true,
        text() {
          count++;
          if (trigger === "logout" || trigger === "last" && count === 2) req.owner = null;
          if (trigger === "quiet") quiet = true;
          if (trigger === "phone") phone = true;
          return "示例";
        },
      },
    });
    await assert.rejects(service.compare(body("private"), req),
      status(trigger === "phone" ? 409 : trigger === "quiet" ? 423 : 401));
    assert.equal(count, trigger === "last" ? 2 : 1);
  }
});

test("cancellation, tab disconnect and timeout abort the pending arm and release the call slot", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const mode of ["cancel", "close", "abort", "logout", "timeout"]) {
    const started = Promise.withResolvers();
    const { service, req, body } = fixture({
      timeoutMs: 500, subscription: {
        available: () => true,
        text({ signal }) { started.resolve(signal); return new Promise(() => {}); },
      },
    });
    const payload = body();
    const cancel = { requestId: payload.requestId, confirm: true };
    const pending = service.compare(payload, req);
    const signal = await started.promise;
    service.cancel(cancel, { owner: "different-owner" });
    service.logout("different-owner");
    assert.equal(signal.aborted, false);
    if (mode === "close") req.socket.emit("close");
    if (mode === "abort") req.emit("aborted");
    if (mode === "logout") service.logout(req.owner);
    if (mode === "cancel") service.cancel(cancel, req);
    if (mode === "timeout") t.mock.timers.tick(500);
    await assert.rejects(pending, status(mode === "logout" ? 401 : mode === "timeout" ? 504 : 409));
    assert.equal(signal.aborted, true);
    await assert.rejects(service.compare(payload, req), status(409));
    assert.equal(await service.withTicket(() => true), true);
    assert.equal(req.socket.listenerCount("close"), 0);
    assert.equal(req.listenerCount("aborted"), 0);
  }
});

test("cancel-before-arrival and repeat attempts are idempotent and rate limited", async () => {
  const { service, req, body, advance, calls } = fixture();
  const pending = body();
  service.cancel({ requestId: pending.requestId.toUpperCase(), confirm: true }, req);
  await assert.rejects(service.compare(pending, req), status(409));
  assert.equal(calls.length, 0);
  const first = body();
  await service.compare(first, req);
  await assert.rejects(service.compare(first, req), status(409));
  await assert.rejects(service.compare(body(), req), status(429));
  for (let i = 1; i < 4; i++) {
    advance(3000);
    await service.compare(body(), req);
  }
  await assert.rejects(service.compare(body(), req), status(429));
  advance(60000);
  await service.compare(body(), req);
  assert.equal(calls.length, 10);
});

test("no subscription or incomplete text produces no fallback, partial or internal result", async () => {
  for (const mode of ["unavailable", "invalid", "failed", "garbled", "second"]) {
    let count = 0;
    const { service, body, req } = fixture({
      subscription: { available: () => mode !== "unavailable", text() {
        count++;
        if (mode === "failed") throw new Error("internal-only-detail");
        if (mode === "second" && count === 1) return "first-only-answer";
        return mode === "garbled" ? "\ud800" : "";
      }},
    });
    await assert.rejects(service.compare(body(), req), e => {
      assert.equal(e.http, 503);
      assert.doesNotMatch(e.message, /internal-only-detail|first-only-answer/);
      return true;
    });
    assert.equal(count, mode === "unavailable" ? 0 : mode === "second" ? 2 : 1);
    assert.equal(await service.withTicket(() => true), true);
  }
});

test("phone booking, unexpired tickets and in-memory handshake take priority over comparisons", async t => {
  let now = 1;
  const dir = fileURLToPath(new URL("./uncreated-" + randomUUID(), import.meta.url));
  const phone = createCompanionService({
    data: dir, workspace: dir, env: {}, isOwner: r => !!r.owner, cookieSid: r => r.owner,
    sameOrigin: () => {}, asr: { status: () => ({ configured: true }), transcribe: () => assert.fail() },
    getVoice: () => ({ referenceId: group, key: randomUUID() }),
    subscription: { available: () => true, text: () => assert.fail(), selfie: () => assert.fail() },
    callFactory: opts => createCompanionCall({ ...opts, now: () => now }),
  });
  t.after(() => phone.close());
  const { service, req, body, calls } = fixture({ phoneBusy: phone.busy });
  const gate = Promise.withResolvers();
  const booking = service.withTicket(() => gate.promise);
  await assert.rejects(service.compare(body(), req), status(409));
  gate.reject(new Error("cancelled"));
  await assert.rejects(booking, /cancelled/);
  assert.equal(phone.busy(), false);
  for (const mode of ["low", "normal"]) {
    const result = await service.withTicket(() => phone.handle(req, { pathname: "/api/companion/ticket" }, { confirm: true, mode }));
    assert.ok(result.ticket);
    assert.equal(phone.busy(), true);
    await assert.rejects(service.compare(body(), req), status(409));
    if (mode === "normal") phone.logout(req.owner);
    else now += 30000;
    assert.equal(phone.busy(), false);
  }
  const host = new EventEmitter();
  phone.attach(host);
  const socket = new Duplex({ read() {}, write(chunk, encoding, done) { done(); } });
  const headers = { ...req.headers, upgrade: "websocket", "sec-websocket-version": "13",
    "sec-websocket-key": randomBytes(16).toString("base64") };
  host.emit("upgrade", { ...req, method: "GET", url: "/api/companion/call", headers }, socket, Buffer.alloc(0));
  assert.equal(phone.busy(), true);
  await assert.rejects(service.compare(body(), req), status(409));
  phone.logout(req.owner);
  socket.destroy();
  assert.equal(phone.busy(), false);
  assert.equal(calls.length, 0);
  await service.compare(body(), req);
  assert.equal(calls.length, 2);
});

// Local synthetic fixtures only. No image provider or real credentials are needed.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { createRoleSelfie } from "../role-selfie.mjs";

const ref = fs.readFileSync(new URL("../public/icon-192.png", import.meta.url));
// Solid black 16 by 16 JPEG.
const jpeg = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==";
const picture = () => Buffer.from(jpeg, "base64");
const request = { requestId: "test-selfie-1", confirm: true };
function setup(t, override = {}) {
  const root = fs.mkdtempSync(path.join(tmpdir(), "role-selfie-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "album"), calls = [];
  let at = Date.parse("2026-12-15T08:15:00+08:00");
  const open = options => createRoleSelfie({ dir, getReference: async () => ref,
    getPersona: () => "星野", available: async () => true, now: () => at,
    generate: async input => { calls.push(input); return picture(); }, ...override, ...options });
  return { root, dir, calls, service: open(), open, advance: ms => { at += ms; } };
}

test("status and listing don't touch disk, call a provider, or expose credentials", async t => {
  const { service, dir, open, calls } = setup(t);
  assert.deepEqual(await service.list(), []);
  const s = await service.status();
  assert.equal(s.ready, true);
  assert.equal(s.used, 0);
  assert.equal(s.limit, 5);
  assert.equal(s.model, "chatgpt-subscription");
  await assert.rejects(service.read("../outside"), { status: 404 });
  for (const options of [{ available: async () => false }, { available: () => "yes" }, { generate: undefined }, { getReference: () => null },
    { getReference: () => Buffer.from("<svg/>") }, { getReference: () => ref.subarray(0, 30) },
    { getReference: () => Buffer.alloc(10 * 1024 * 1024 + 1) },
    { available: () => { throw Error("synthetic-key"); } }]) {
    const svc = open(options);
    assert.equal((await svc.status()).ready, false);
    await assert.rejects(svc.create(request), e => e.status === 503 && !e.message.includes("synthetic-key"));
  }
  assert.equal(fs.existsSync(dir), false);
  assert.equal(calls.length, 0);
});

test("rejects absent confirmation, unrecognized enums, traversal, overlong prompts, and duplicate conflicts", async t => {
  const { service, dir, calls } = setup(t);
  for (const invalid of [{ confirm: 1 }, { requestId: "../file/../../bad" }, { scene: "constructor" }, { shot: "__proto__" },
    { outfit: ["casual"] }, { prompt: "🐱".repeat(121) }, { prompt: "a\nb" }, { prompt: 12 }]) {
    await assert.rejects(service.create({ ...request, ...invalid }), { status: 400 });
  }
  assert.equal(fs.existsSync(dir), false);
  const first = await service.create(request);
  assert.deepEqual(await service.create(request), first);
  await assert.rejects(service.create({ ...request, shot: "close" }), { status: 409 });
  assert.equal(calls.length, 1);
  assert.deepEqual([first.scene, first.outfit, first.shot], ["park", "sport", "candid"]);
});

test("only the subscription callback receives the local reference and composition; inputs stay out of the album", async t => {
  const { dir, calls, open, service } = setup(t, { getPersona: () => "private\nchat transcript" });
  const opts = { ...request, scene: "cafe", outfit: "date", shot: "close", prompt: "一只折纸小船",
    key: "wrong", image: "https://example.invalid/untrusted", model: "another-provider", url: "http://localhost" };
  const item = await service.create(opts);
  assert.equal(calls.length, 1);
  const [r] = calls;
  assert.deepEqual(Object.keys(r).sort(), ["prompt", "reference", "requestId", "signal"]);
  assert.deepEqual(r.reference, ref);
  assert.equal(r.requestId, request.requestId);
  assert.ok(r.signal instanceof AbortSignal);
  assert.match(r.prompt, /咖啡馆.*连衣裙.*近景.*折纸小船/);
  assert.doesNotMatch(r.prompt, /synthetic-key|private|localhost|example\.invalid/);
  assert.equal(item.favorite, false);
  assert.deepEqual([item.scene, item.outfit, item.shot], ["cafe", "date", "close"]);
  assert.deepEqual(await open().create(opts), item);
  assert.equal(calls.length, 1);
  const { buf, type } = await open().read(item.id);
  assert.equal(type, "image/jpeg");
  assert.equal(buf.toString("base64"), jpeg);
  const db = path.join(dir, "album.sqlite");
  assert.doesNotMatch(fs.readFileSync(db).toString("utf8"), /synthetic-key|折纸小船|test-selfie-1|transcript/);
  if (process.platform !== "win32") {
    assert.equal(fs.statSync(dir).mode & 0o077, 0);
    assert.equal(fs.statSync(db).mode & 0o077, 0);
  }
});

test("SGT budget survives deletion and restart, resets at midnight, and an old receipt never pays twice", async t => {
  const { service, open, calls, advance } = setup(t, { limit: 1 });
  const first = await service.create(request);
  const second = { ...request, requestId: "new-request" };
  await assert.rejects(open().favorite(first.id, "true"), { status: 400 });
  assert.equal((await open().favorite(first.id, true)).favorite, true);
  assert.deepEqual(await service.list(), [{ ...first, favorite: true }]);
  assert.equal((await open().remove(first.id)).ok, true);
  assert.deepEqual(await service.list(), []);
  for (const op of [service.read(first.id), service.favorite(first.id, true), service.remove(first.id)]) {
    await assert.rejects(op, { status: 404 });
  }
  assert.equal((await open().status()).used, 1);
  await assert.rejects(service.create(second), { status: 429 });
  advance((15 * 60 + 44) * 60_000);
  await assert.rejects(open().create(second), { status: 429 });
  advance(60_000);
  assert.equal((await open().status()).used, 0);
  await assert.rejects(open().create(request), { status: 409 });
  assert.equal((await open().create(second)).scene, "home");
  assert.equal(calls.length, 2);
});

test("shared reservation allows one subscription request and protects an album at its storage cap", async t => {
  const { promise, resolve } = Promise.withResolvers(), sent = Promise.withResolvers();
  let n = 0;
  const { service, open } = setup(t, { capacity: 1, generate: async () => { n++; sent.resolve(); return promise; } });
  const pending = service.create(request);
  await sent.promise;
  assert.equal((await open().status()).busy, true);
  const other = { ...request, requestId: "new-request" };
  await assert.rejects(open().create(other), { status: 409 });
  await assert.rejects(service.create(other), { status: 409 });
  resolve(picture());
  const item = await pending;
  assert.equal((await open().status()).busy, false);
  assert.equal((await open().status()).ready, false);
  await assert.rejects(open().create(other), { status: 409 });
  assert.equal(n, 1);
  assert.deepEqual(await open().list(), [item]);
});

test("unusable subscription results are sanitized, counted once, and never followed or retried", async t => {
  let calls = 0;
  for (const make of [
    () => ({ url: "http://127.0.0.1/secret" }),
    () => Buffer.from("<html>"),
    () => picture().subarray(0, -8),
    () => ref.subarray(0, -8),
    () => Buffer.alloc(12 * 1024 * 1024 + 1),
    () => { throw Object.assign(Error("private"), { status: 429 }); },
    () => { throw Object.assign(Error("private"), { http: 502, status: 502 }); },
  ]) {
    const { service, open } = setup(t, { generate: async () => { calls++; return make(); } });
    const before = calls;
    await assert.rejects(service.create(request), e => [429, 502].includes(e.status) && !/secret|private/.test(e.message));
    assert.equal((await open().status()).used, 1);
    assert.equal((await open().status()).busy, false);
    await assert.rejects(open().create(request), { status: 409 });
    assert.deepEqual(await open().list(), []);
    assert.equal(calls, before + 1);
  }
});

test("bad database and stale or corrupt image bytes fail safely", async t => {
  const { dir, service, calls } = setup(t);
  await assert.rejects(service.remove("../../outside"), { status: 404 });
  const { id } = await service.create(request);
  const file = path.join(dir, "album.sqlite");
  const db = new DatabaseSync(file);
  try { db.prepare("UPDATE album SET image=? WHERE id=?").run(Buffer.from("not an image"), id); }
  finally { db.close(); }
  await assert.rejects(service.read(id), { status: 502 });
  fs.writeFileSync(file, "broken");
  await assert.rejects(service.status(), { status: 503 });
  await assert.rejects(service.create({ ...request, requestId: "new-request" }), { status: 503 });
  assert.equal(calls.length, 1);
});

test("PNG from the subscription is validated and served with the right MIME type", async t => {
  const { service } = setup(t, { getReference: picture, generate: async () => ref });
  const item = await service.create(request);
  assert.deepEqual(await service.read(item.id), { buf: ref, type: "image/png" });
});

test("a hung subscription task expires after the five-minute generation window and cannot be replayed", async t => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, "timeout", ms => {
    assert.equal(ms, 330_000);
    return controller.signal;
  });
  const started = Promise.withResolvers(), late = Promise.withResolvers();
  let n = 0;
  const { service, open } = setup(t, { generate: ({ signal }) => {
    n++;
    assert.equal(signal, controller.signal);
    started.resolve();
    return late.promise;
  } });
  const pending = service.create(request);
  await started.promise;
  controller.abort();
  await assert.rejects(pending, { status: 504 });
  late.resolve(picture());
  assert.deepEqual(await open().list(), []);
  assert.equal((await service.status()).busy, false);
  await assert.rejects(open().create(request), { status: 409 });
  assert.equal(n, 1);
});

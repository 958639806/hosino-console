import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { createNookService, createNookSignals } from "../nook-state.mjs";

const day = 86_400_000;
const award = (snapshot, id) => snapshot.achievements.find(item => item.id === id);
function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "hosino-nook-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function setup(t, start = "2026-12-13T09:00:00+08:00") {
  const file = path.join(sandbox(t), "data", "nook.json");
  let at = Date.parse(start);
  const now = () => at, signals = createNookSignals(now);
  const reopen = () => createNookService({ file, now, signals });
  const service = reopen();
  return { file, signals, reopen, get: service.get, act: (action, body = {}) => service.action({ action, ...body }),
    advance: ms => { at += ms; } };
}

test("GET leaves an empty nook untouched, visit is idempotent and history has no invented data", t => {
  const { file, get, act, reopen, advance } = setup(t, "2026-12-31T23:59:59+08:00");
  const empty = get();
  assert.equal(fs.existsSync(path.dirname(file)), false);
  assert.equal(empty.stats.visits, 0);
  assert.equal(empty.today.chats, null);
  assert.equal(empty.today.grudges, null);
  assert.equal(empty.diary.length, 0);
  assert.deepEqual(empty.history.map(r => r.score), Array(7).fill(null));
  const first = act("visit");
  assert.equal(first.period, "night");
  assert.equal(first.stats.visits, 1);
  assert.equal(first.stats.streak, 1);
  assert.equal(first.date, "2026-12-31");
  assert.deepEqual(first, act("visit"));
  assert.deepEqual(first, reopen().get());
  assert.equal(award(first, "visit").unlockedAt, first.now);
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  advance(1000);
  assert.equal(get().history.at(-1).score, null);
  const second = act("pet");
  assert.equal(second.date, "2027-01-01");
  assert.equal(second.stats.streak, 2);
  assert.equal(second.today.pet, 1);
  assert.equal(second.diary.length, 2);
  assert.equal(second.history.at(-2).score, first.mood.score);
  advance(2 * day);
  assert.equal(get().stats.streak, 0);
  const again = act("visit");
  assert.equal(again.stats.streak, 1);
  assert.equal(again.stats.visits, 3);
  assert.equal(again.today.pet, 0);
  assert.equal(again.history.at(-2).score, null);
  assert.equal(again.history.at(-3).score, second.mood.score);
});

test("outfits, sleep and achievements persist, and changing the lamp does not wake her or fake a night", t => {
  const { act, get, advance, reopen } = setup(t);
  assert.equal(act("sleep").sleeping, true);
  assert.equal(act("sleep").today.sleep, 1);
  assert.equal(act("outfit", { outfit: "blue" }).sleeping, true);
  assert.equal(award(act("outfit", { outfit: "mint" }), "outfit").unlocked, true);
  advance(11 * 3_600_000);
  const lamp = act("lamp", { lamp: true });
  assert.equal(lamp.sleeping, true);
  assert.equal(award(lamp, "night").unlocked, false);
  assert.equal(act("wake").sleeping, false);
  assert.equal(award(act("sleep"), "night").unlocked, true);
  for (const a of ["pet", "feed", "read", "play"]) {
    assert.equal(act(a).sleeping, false);
    assert.equal(act("sleep").mood.id, "asleep");
  }
  advance(day);
  const tomorrow = reopen().get();
  assert.equal(tomorrow.outfit, "mint");
  assert.equal(tomorrow.lamp, true);
  assert.equal(tomorrow.sleeping, false);
  for (const [action, target] of [["pet", 10], ["feed", 10], ["play", 5], ["read", 3]]) {
    while (get().stats[action] < target - 1) act(action);
    assert.equal(award(get(), action).unlocked, false);
    assert.equal(award(act(action), action).unlocked, true);
  }
  assert.equal(get().mood.id, "excited");
});

test("notes allow Unicode, can be erased and reject stale tabs and a crossed Singapore date", t => {
  const { file, act, get, advance } = setup(t);
  const date = get().date;
  const note = "🐾".repeat(200);
  for (const invalid of [{ action: "note", note: note + "!" }, { action: "note", note: 1 },
    { action: "outfit", outfit: "red" }, { action: "lamp", lamp: 1 }, { action: "__proto__" }]) {
    assert.throws(() => act(invalid.action, invalid), { http: 400 });
  }
  assert.equal(fs.existsSync(file), false);
  const snapshot = act("note", { date, note, previousNote: "" });
  assert.equal(snapshot.diary[0].note, note);
  assert.equal(snapshot.stats.visits, 1);
  const before = fs.readFileSync(file, "utf8");
  assert.throws(() => act("note", { date, note: "overwrite", previousNote: "" }), { http: 409 });
  assert.equal(fs.readFileSync(file, "utf8"), before);
  const cleared = act("note", { note: "", previousNote: note });
  assert.equal(cleared.diary[0].note, "");
  assert.equal(award(cleared, "note").unlocked, true);
  advance(day);
  assert.throws(() => act("note", { date, note: "yesterday", previousNote: "" }), { http: 409 });
  assert.equal(get().stats.visits, 1);
  assert.equal(act("note", { date: get().date, note: "今天" }).diary[0].note, "今天");
});

test("only aggregate counts survive, today's mood agrees with diary/history through cache expiry and restart", t => {
  const { file, signals, act, get, advance, reopen } = setup(t);
  const first = act("visit"), now = first.now;
  const before = fs.readFileSync(file, "utf8");
  signals.groups([{ people: [{ lastAt: now / 1000, name: "SECRET_NAME" }, { lastAt: now }] },
    { people: [{ lastAt: now - day }] }, { people: [{ lastAt: new Date(now).toISOString() }] }]);
  signals.grudges({ SECRET_ID: { entries: [{ at: now, quote: "SECRET_QUOTE" }, { at: now - day }, { at: now }] } });
  const read = get();
  assert.equal(fs.readFileSync(file, "utf8"), before);
  assert.equal(read.today.chats, 2);
  assert.equal(read.today.grudges, 2);
  assert.equal(read.mood.id, "sulky");
  assert.deepEqual(read.diary[0].mood, read.mood);
  assert.equal(read.history.at(-1).score, read.mood.score);
  const updated = act("visit");
  assert.equal(updated.stats.visits, 1);
  assert.ok(updated.revision > first.revision);
  assert.deepEqual(act("visit"), updated);
  assert.doesNotMatch(JSON.stringify(updated) + fs.readFileSync(file, "utf8"), /SECRET_/);
  advance(360_000);
  assert.equal(signals.read(now + 360_000).chats, null);
  assert.equal(reopen().get().today.chats, 2);
  const pet = act("pet");
  assert.equal(pet.today.grudges, 2);
  assert.deepEqual(pet.mood, pet.diary[0].mood);
  signals.groups([{ error: "unavailable" }]);
  assert.equal(get().today.chats, 2);
  signals.grudges({});
  assert.equal(act("visit").today.grudges, 0);
  advance(day);
  assert.equal(get().today.chats, null);
  assert.equal(get().today.grudges, null);
});

test("history is bounded, unlocked awards remain after a missed day, corrupt files are preserved", t => {
  const { act, advance, file, get } = setup(t);
  for (let i = 0; i < 95; i++) { act("visit"); advance(day); }
  advance(day);
  const snapshot = act("visit");
  assert.equal(snapshot.diary.length, 90);
  assert.equal(snapshot.history.length, 7);
  assert.equal(snapshot.stats.visits, 96);
  assert.equal(snapshot.stats.streak, 1);
  assert.equal(snapshot.stats.affection, 100);
  assert.equal(snapshot.stats.level, 6);
  assert.equal(award(snapshot, "streak").unlocked, true);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["nook.json"]);
  for (const bad of ["{invalid", "{}", '{"version":2}']) {
    fs.writeFileSync(file, bad);
    assert.throws(() => get(), { http: 503 });
    assert.throws(() => act("pet"), { http: 503 });
    assert.equal(fs.readFileSync(file, "utf8"), bad);
  }
});

test("real HTTP routes require owner and same origin, serialize concurrent actions and keep notes out of audit logs", async t => {
  // Local disposable installation only. The guard blocks external network access and host commands.
  const root = path.resolve(import.meta.dirname, ".."), dir = sandbox(t);
  for (const name of fs.readdirSync(root)) {
    if (/\.[cm]js$/.test(name)) fs.copyFileSync(path.join(root, name), path.join(dir, name));
  }
  const probe = createServer();
  probe.listen(0, "127.0.0.1"); await once(probe, "listening");
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const base = "http://127.0.0.1:" + port, password = randomUUID();
  const child = spawn(process.execPath, ["--import", new URL("./helpers/network-guard.mjs", import.meta.url).href, "server.mjs"], {
    cwd: dir, stdio: ["ignore", "pipe", "pipe"],
    env: { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, PORT: String(port), NODE_PATH: path.join(root, "node_modules"),
      HOSINO_QUIET_WINDOW: "off", OPENCLAW_HOME: dir, HOSINO_CLI_HOME: dir, LOGIN_HASH: await bcrypt.hash(password, 4) },
  });
  const closed = once(child, "close");
  try {
    let output = "";
    await Promise.race([new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Startup timed out: " + output)), 10_000);
      timeout.unref();
      child.stderr.on("data", b => { output += b; });
      child.stdout.on("data", b => {
        output += b;
        if (output.includes("hosino-console on")) { clearTimeout(timeout); resolve(); }
      });
    }), closed.then(() => { throw new Error("Early exit: " + output); })]);
    const headers = { origin: base, "content-type": "application/json", "x-hs": "1" };
    const post = (body, extra = {}, endpoint = "/api/nook/action") => fetch(base + endpoint,
      { method: "POST", headers: { ...headers, ...extra }, body: JSON.stringify(body) });
    assert.equal((await fetch(base + "/api/nook")).status, 401);
    assert.equal((await post({ action: "pet" })).status, 401);
    const auth = await post({ password }, {}, "/api/login");
    assert.equal(auth.status, 200);
    headers.cookie = auth.headers.get("set-cookie").split(";")[0];
    assert.equal((await post({ action: "pet" }, { origin: "https://invalid.example" })).status, 403);
    assert.equal((await post({ action: "pet" }, { "x-hs": "" })).status, 403);
    assert.equal((await fetch(base + "/api/nook", { headers })).status, 200);
    assert.equal(fs.existsSync(path.join(dir, "data", "nook.json")), false);
    const note = randomUUID();
    assert.equal((await post({ action: "note", note })).status, 200);
    const responses = await Promise.all(Array.from({ length: 15 }, () => post({ action: "pet" })));
    assert.ok(responses.every(r => r.status === 200));
    const snapshot = await (await fetch(base + "/api/nook", { headers })).json();
    assert.equal(snapshot.stats.pet, 15);
    assert.equal(snapshot.stats.visits, 1);
    assert.equal(snapshot.diary[0].note, note);
    const logs = fs.readFileSync(path.join(dir, "logs", "ops.log"), "utf8");
    assert.match(logs, /nook\.action/);
    assert.ok(!logs.includes(note));
  } finally { child.kill(); await closed; }
});

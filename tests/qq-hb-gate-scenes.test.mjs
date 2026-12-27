import test from "node:test";
import assert from "node:assert/strict";
import { compileFunction } from "node:vm";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "../patches/qq-heartbeat-2026.12.3/gate/prepare.mjs";

const gate = new URL("../patches/qq-heartbeat-2026.12.3/gate/", import.meta.url);
const fragment = key => fs.readFileSync(new URL(key + ".inc", gate), "utf8");
// The two readers and the sticker hook are repository code. No SDK, plugin, timers or network.
const scene = compileFunction(fragment("scene-reader") + "\n" + fragment("scene-input") +
  "\nreturn {readGroupScene111,inspectGroupScenes111,sceneAddress111,onSceneDispatch111,sceneFriendsHint111};",
  ["fs", "path", "QQ_STABLE_WRAPPER_GROUP_KEYS", "process", "mediaCfg", "hash35", "classifyTurn35"]);
const gid = "b".repeat(32), key = "group:" + gid, sk = "agent:main:qqbot:" + key;
const senderId = "d".repeat(32), messageId = "sample-id";
const names = {self:["SampleBot"], other:["SamplePeer"]};
function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "qq-gate-unit-"));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  return root;
}
function setup(t, localNames) {
  const root = temp(t), dir = path.join(root, "fun");
  fs.mkdirSync(dir);
  const write = (name, data) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file + ".next", typeof data === "string" ? data : JSON.stringify(data));
    fs.renameSync(file + ".next", file);
  };
  const choose = (mode, night = false, quietUntil = 0) =>
    write("group-scenes.json", {version:1, updatedAt:10, groups:{[key]:{mode, night, quietUntil}}});
  const config = {env:{HOSINO_QQ_SCENE_NAMES:JSON.stringify(localNames)}};
  const reader = scene(fs, path, new Set([sk]), config, () => ({workspace:root}), () => "selection",
    () => ({task:false, question:false, sensitive:false}));
  const event = {sessionKey:sk, channel:"qqbot", senderId, messageId, siteQQGroupTarget:"ordinary", content:"sample"};
  const ctx = {sessionKey:sk, senderId, messageId, channelId:"qqbot", accountId:"default"};
  return {root, dir, write, choose, event, ctx, ...reader};
}

test("QQ group scenes compute UTC+8 night and temporary expiry at read time", t => {
  const s = setup(t);
  const read = now => s.readGroupScene111(s.dir, key, now);
  assert.deepEqual(s.inspectGroupScenes111(s.dir), {valid:true, exists:false, updatedAt:0});
  s.choose("friends", true);
  const night = Date.UTC(2026, 0, 1, 15);
  const dawn = Date.UTC(2026, 0, 2);
  assert.equal(read(night - 1), "friends");
  assert.equal(read(night), "mention");
  assert.equal(read(dawn - 1), "mention");
  assert.equal(read(dawn), "friends");
  s.choose("normal", true, dawn + 1);
  assert.equal(read(dawn), "mention");
  assert.equal(read(dawn + 1), "normal");
  assert.equal(s.readGroupScene111(s.dir, "group:" + "a".repeat(32), night), "normal");
  assert.deepEqual(s.inspectGroupScenes111(s.dir), {valid:true, exists:true, updatedAt:10});
});

test("QQ group scenes retain the last valid local rule on read error and clear it on removal", t => {
  const s = setup(t);
  s.choose("mention");
  const read = () => s.readGroupScene111(s.dir, key);
  assert.equal(read(), "mention");
  for (const invalid of ["{", {version:2, updatedAt:10, groups:{}}, {version:1, updatedAt:10, groups:{[key]:{mode:"other"}}}]) {
    s.write("group-scenes.json", invalid);
    assert.deepEqual(s.inspectGroupScenes111(s.dir), {valid:false, exists:true, updatedAt:0});
    assert.equal(read(), "mention");
  }
  fs.unlinkSync(path.join(s.dir, "group-scenes.json"));
  assert.equal(read(), "normal");
  assert.deepEqual(s.inspectGroupScenes111(s.dir), {valid:true, exists:false, updatedAt:0});
  s.choose("mention");
  assert.equal(read(), "mention");
  s.write("group-scenes.json", {version:1, updatedAt:20, groups:{}});
  assert.equal(read(), "normal");
});

test("QQ group scenes trust SDK recipient evidence, opt in to local literal names and reject ambiguous inputs", t => {
  const ordinary = {siteQQGroupTarget:"ordinary", content:"SampleBot 你好"};
  for (const invalid of [undefined, {self:[".*"], other:[]}, {self:["SampleBot"], other:["samplebot"]}, {self:["SampleBot"]}]) {
    const {sceneAddress111:address} = setup(t, invalid);
    assert.equal(address(ordinary), false);
    assert.equal(address({siteQQGroupTarget:"self"}), true);
  }
  const {sceneAddress111:address} = setup(t, names);
  assert.equal(address(ordinary), true);
  assert.equal(address({...ordinary, content:"你好，SampleBot"}), true);
  assert.equal(address(ordinary, true), false);
  for (const extra of [
    {siteQQGroupTarget:"other"}, {siteQQGroupTarget:"unknown"}, {replyToId:"quoted"}, {replyToSender:senderId},
    {quotedMessage:{}}, {forwarded:true}, {mergedMessages:[]}, {qqSingleText:false}, {attachments:[]},
    {content:"SampleBot2"}, {content:"SampleBot 你好 SamplePeer"}, {content:"SampleBot @third"}, {content:"SampleBot\n你好"},
  ]) assert.equal(address({...ordinary, ...extra}), false);
});

test("QQ mention mode discards only the current unconsumed hint after normal observers", t => {
  const s = setup(t);
  s.choose("mention");
  const prior = [{pid:"earlier", at:Date.now()}];
  const recent = new Map([[sk, [...prior, {pid:senderId.toUpperCase()}]]]);
  const fun = {_mem:{recent}};
  assert.deepEqual(s.onSceneDispatch111(s.event, s.ctx, fun, false, prior), {handled:true});
  assert.deepEqual(recent.get(sk), prior);
  const dispatch = (event, ctx = {}) => s.onSceneDispatch111({...s.event, ...event}, {...s.ctx, ...ctx}, fun);
  assert.deepEqual(dispatch({siteQQGroupTarget:"other"}), {handled:true});
  assert.equal(dispatch({siteQQGroupTarget:"self"}), undefined);
  assert.equal(dispatch({content:"/status"}), undefined);
  assert.equal(dispatch({isHeartbeat:true}), undefined);
  assert.equal(dispatch({}, {accountId:"other"}), undefined);
  assert.equal(dispatch({}, {sessionKey:"agent:main:main"}), undefined);
  s.choose("normal");
  assert.equal(dispatch({}), undefined);
});

test("QQ friends hints require a matching current ordinary turn and retain opt-out and technical exclusions", t => {
  const s = setup(t);
  s.choose("friends");
  s.write("humanlike.json", {enabled:true});
  const entry = {pid:senderId.toUpperCase(), text:s.event.content};
  const mem = {recent:new Map([[sk, [entry]]]), kill:new Map(), tech:new Map()};
  const fun = {_mem:mem, _state:() => ({})};
  const ctx = {...s.ctx, agentId:"main", trigger:"user", channel:"qqbot", siteQQGroupTransportId:messageId};
  const source = {u:senderId, text:entry.text};
  const row = {id:messageId, ...source, source};
  const hint = () => s.sceneFriendsHint111(ctx, {}, row, fun, {}, "", () => false);
  assert.equal(hint(), "");
  s.onSceneDispatch111(s.event, s.ctx, fun, false);
  assert.match(hint(), /本群闲聊/u);
  mem.tech.set(key, Date.now() + 60000);
  assert.equal(hint(), "");
  mem.tech.clear();
  s.write("humanlike.json", {enabled:true, optOut:{[entry.pid]:["all"]}});
  assert.equal(hint(), "");
  s.write("humanlike.json", {enabled:true});
  ctx.siteQQGroupTransportId = "later";
  assert.equal(hint(), "");
});

const stickerArgs = ["lurkGroups", "ls", "deps", "g", "now", "localClock", "min", "inWindow", "log",
  "random", "mediaTagsCfg", "stickerEntries", "ensureStickerCache", "state", "save", "ka", "path", "api", "mtNote"];
const sticker = compileFunction(fragment("lurk-sticker") + "\nreturn maybeLurk;", stickerArgs);
function lurk(guard, update = () => {}) {
  const group = gid.toUpperCase();
  const record = {lastRealAt:1, stickers:{day:0, count:2}};
  const tally = {lookups:0, saved:0, submitted:0};
  const config = {enabled:true, minQuietMin:1, dailyCap:1, probability:1, noConsecutive:true};
  const api = {runtime:{channel:{outbound:{loadAdapter:async () => {
    update(record);
    return {sendMedia:async () => { tally.submitted++; return {messageId:"fixture"}; }};
  }}}}};
  const run = sticker(new Set([group]), config, {sceneMention111:guard}, () => record, () => 600000,
    () => ({day:1, hm:"12:00"}), n => n / 60000, () => false, () => {}, () => 0.1,
    () => {tally.lookups++;return {};}, () => [{}], async () => "fixture.png",
    {groups:{[group]:record}}, () => tally.saved++, {mode:"live"}, path, api, () => {});
  return {run, record, tally};
}

test("QQ optional sticker requires a fresh synchronous allow at every handoff", async () => {
  for (const guard of [() => true, () => undefined, async () => false, () => {throw Error("fixture");}]) {
    const s = lurk(guard);
    await s.run(gid);
    assert.deepEqual(s.tally, {lookups:0, saved:0, submitted:0});
  }
  for (const veto of [2, 3, 4]) {
    let checks = 0;
    const s = lurk(() => ++checks === veto);
    await s.run(gid);
    assert.equal(checks, veto);
    assert.deepEqual(s.tally, {lookups:1, saved:0, submitted:0});
    assert.deepEqual(s.record.stickers, {day:0, count:2});
  }
  const changed = lurk(() => false, record => record.lastRealAt++);
  await changed.run(gid);
  assert.equal(changed.tally.submitted, 0);
  assert.equal(changed.tally.saved, 0);
});

test("QQ optional sticker integrates the group scene reader and preserves the current cap", async t => {
  const s = setup(t);
  const send = lurk(room => !s.inspectGroupScenes111(s.dir).valid ||
    s.readGroupScene111(s.dir, "group:" + room.toLowerCase()) === "mention");
  s.choose("mention");
  await send.run(gid);
  s.write("group-scenes.json", "{");
  await send.run(gid);
  assert.equal(send.tally.lookups, 0);
  s.choose("normal");
  await send.run("e".repeat(32));
  await send.run(gid);
  await send.run(gid);
  assert.deepEqual(send.tally, {lookups:1, saved:1, submitted:1});
  assert.deepEqual(send.record.stickers, {day:1, count:1});
});

test("QQ gate preparation rejects changed inputs, nested output and existing directories before writing", t => {
  const root = temp(t), input = path.join(root, "input"), output = path.join(root, "output");
  fs.mkdirSync(input);
  for (const file of ["index.js", "keepalive.js"]) {
    fs.writeFileSync(path.join(input, file), 'throw Error("must not execute");\n');
  }
  assert.throws(() => build(input, output), /Unsupported QQ gate baseline/);
  assert.equal(fs.existsSync(output), false);
  assert.throws(() => build(input, path.join(input, "nested")), /outside/);
  fs.mkdirSync(output);
  assert.throws(() => build(input, output), /already exists/);
  assert.deepEqual(fs.readdirSync(output), []);
  assert.deepEqual(fs.readdirSync(input).sort(), ["index.js", "keepalive.js"]);
});

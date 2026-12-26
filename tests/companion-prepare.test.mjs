import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { wireSubscriptionBridge } from "../patches/companion-2026.12.3/connect.mjs";

const root = path.resolve(import.meta.dirname, "..");
const cli = path.join(root, "patches/companion-2026.12.3/prepare.mjs");
const names = ["console-codex-service.mjs", "console-codex-gateway.mjs",
  "companion-gateway.mjs", "companion-codex-session.mjs"];
const digest = value => createHash("sha256").update(value).digest("hex");
const mock = "throw new Error('do-not-execute-input');";
const invoke = (...args) => {
  const child = spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8", timeout: 10000, windowsHide: true, cwd: root,
  });
  assert.ifError(child.error);
  return child;
};
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "companion-prepare-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, "input");
  fs.mkdirSync(source);
  for (const name of names.slice(0, 2)) fs.writeFileSync(path.join(source, name), mock);
  const output = path.join(dir, "new");
  const reject = (pattern, ...args) => {
    const c = invoke(...args);
    assert.equal(c.status, 1);
    assert.match(c.stderr, pattern);
    assert.doesNotMatch(c.stderr + c.stdout, /do-not-execute-input/);
    assert.ok(!(c.stderr + c.stdout).includes(dir));
  };
  return { dir, source, output, reject };
}

test("the preparation CLI documents separate check, creation and verification actions", () => {
  const help = invoke("--help");
  assert.equal(help.status, 0);
  for (const option of ["--check", "--input", "--output", "--verify"]) assert.ok(help.stdout.includes(option));
  assert.equal(invoke("--force").status, 1);
});

test("a wrong input digest fails before any output and never executes the two modules", t => {
  const {source, output, reject} = fixture(t);
  assert.throws(() => wireSubscriptionBridge({service:Buffer.from(mock), bridge:Buffer.from(mock)}), /version/);
  reject(/bridge version/, "--check", source);
  reject(/bridge version/, "--input", source, "--output", output);
  assert.equal(fs.existsSync(output), false);
  assert.deepEqual(fs.readdirSync(source).sort(), names.slice(0,2).sort());
  assert.equal(fs.readFileSync(path.join(source, names[0]), "utf8"), mock);
});

test("existing, nested and repository destinations are rejected without overwriting", t => {
  const {source, output, reject} = fixture(t);
  fs.mkdirSync(output);
  fs.writeFileSync(path.join(output, "untouched"), "keep");
  reject(/拒绝覆盖/, "--input", source, "--output", output);
  assert.equal(fs.readFileSync(path.join(output, "untouched"), "utf8"), "keep");
  reject(/之外/, "--input", source, "--output", path.join(source, "nested"));
  reject(/之外/, "--input", source, "--output", path.join(root, "candidate-in-repo"));
});

test("linked directories, redirected output parents and hardlinked inputs fail closed", t => {
  const {dir, source, output, reject} = fixture(t);
  const link = path.join(dir, "linked");
  fs.symlinkSync(source, link, process.platform === "win32" ? "junction" : "dir");
  reject(/链接/, "--check", link);
  reject(/链接/, "--input", source, "--output", path.join(link, "new"));
  reject(/拒绝覆盖/, "--input", source, "--output", link);
  fs.linkSync(path.join(source, names[0]), output);
  reject(/普通文件/, "--check", source);
  assert.equal(fs.readFileSync(output, "utf8"), mock);
});

test("a forged checksum list cannot authorize modified modules or unrelated files", t => {
  const {source, reject} = fixture(t);
  for (const name of names.slice(2)) fs.writeFileSync(path.join(source, name), mock);
  fs.writeFileSync(path.join(source, "SHA256SUMS"), names.map(n => digest(mock) + "  " + n + "\n").join(""));
  reject(/摘要不匹配/, "--verify", source);
  fs.writeFileSync(path.join(source, "unexpected"), "");
  reject(/只能包含/, "--verify", source);
});

test("the two companion files from this release still match the pinned LF build", () => {
  const code = fs.readFileSync(cli, "utf8");
  for (const name of names.slice(2)) {
    const bytes = fs.readFileSync(path.join(root, name), "utf8").replaceAll("\r\n", "\n");
    assert.ok(code.includes(JSON.stringify(name) + ": " + JSON.stringify(digest(bytes))));
  }
});

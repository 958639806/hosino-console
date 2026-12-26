#!/usr/bin/env node
// Offline only. Never import an operator's bridge, inspect their account, or change a running installation.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs, { constants as F } from "node:fs";
import path from "node:path";
import { wireSubscriptionBridge } from "./connect.mjs";

const repo = path.resolve(import.meta.dirname, "../..");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const expected = Object.freeze({
  "console-codex-service.mjs": "d8b882579256a25a8bda416e6612eddcd2ee5f940e1cf377dcadc89ce8389e14",
  "console-codex-gateway.mjs": "7755b122720f4573569569b72da2f9a36b1617247aa89751aa9eb1cdade6d6e0",
  "companion-gateway.mjs": "58ca5fe700d87ba5c1e2d4732863d194cd7025b025d824074ed949fc687993f5",
  "companion-codex-session.mjs": "e566a3d541bb9a2ab58e9f4fac8a4cdc1ba2cc518ceb7e97ff641cb6bc4671e4",
});
const manifest = Object.entries(expected).map(([name, digest]) => digest + "  " + name + "\n").join("");
const usage = `node patches/companion-2026.12.3/prepare.mjs --check INPUT_DIR
node patches/companion-2026.12.3/prepare.mjs --input INPUT_DIR --output NEW_DIR
node patches/companion-2026.12.3/prepare.mjs --verify NEW_DIR`;
const requireSafe = (ok, message) => { if (!ok) throw Error(message); };
const same = (a, b) => a.dev === b.dev && a.ino === b.ino;
function checkDirectory(dir) {
  // Inspect ancestors as well as the last component (junctions included).
  const abs = path.resolve(dir);
  const { root } = path.parse(abs);
  let segment = root;
  for (const item of abs.slice(root.length).split(path.sep).filter(Boolean)) {
    segment = path.join(segment, item);
    const st = fs.lstatSync(segment);
    requireSafe(!st.isSymbolicLink() && st.isDirectory(), "目录必须存在，路径中不能有链接。");
  }
  requireSafe(path.relative(abs, fs.realpathSync.native(abs)) === "", "不接受重定向目录。");
  return abs;
}
function readFile(dir, name) {
  const target = path.join(checkDirectory(dir), name);
  const entry = fs.lstatSync(target, { bigint: true });
  requireSafe(entry.isFile() && entry.nlink === 1n && entry.size <= 65536n, name + " 必须是独立的普通文件。");
  const fd = fs.openSync(target, F.O_RDONLY | (F.O_NOFOLLOW ?? 0) | (F.O_NONBLOCK ?? 0));
  try {
    const st = fs.fstatSync(fd, { bigint: true });
    requireSafe(same(entry, st) && st.size === entry.size, name + " 已变化。");
    const bytes = fs.readFileSync(fd);
    const end = fs.fstatSync(fd, { bigint: true });
    requireSafe(end.ctimeNs === st.ctimeNs && end.nlink === 1n && BigInt(bytes.length) === st.size, name + " 在读取时变化。");
    return bytes;
  } finally { fs.closeSync(fd); }
}
function validate(name, bytes) {
  requireSafe(sha(bytes) === expected[name], name + " 的输出摘要不匹配。");
  return bytes;
}
function prepare(source) {
  const { service, bridge } = wireSubscriptionBridge({
    service: readFile(source, "console-codex-service.mjs"),
    bridge: readFile(source, "console-codex-gateway.mjs"),
  });
  const generated = { "console-codex-service.mjs": service, "console-codex-gateway.mjs": bridge };
  // Git may expand the distributed LF files to CRLF. Never normalize the two operator inputs.
  for (const name of ["companion-gateway.mjs", "companion-codex-session.mjs"])
    generated[name] = Buffer.from(readFile(repo, name).toString("utf8").replaceAll("\r\n", "\n"));
  for (const [name, data] of Object.entries(generated)) validate(name, data);
  return generated;
}
function verify(dir) {
  const names = Object.keys(expected);
  const items = fs.readdirSync(checkDirectory(dir));
  requireSafe(items.length === names.length + 1 && items.includes("SHA256SUMS") && names.every(n => items.includes(n)),
    "候选目录只能包含四份模块和 SHA256SUMS。");
  for (const name of names) validate(name, readFile(dir, name));
  requireSafe(readFile(dir, "SHA256SUMS").equals(Buffer.from(manifest)), "SHA256SUMS 不匹配。");
}
function outside(target, parent) {
  const rel = path.relative(parent, target);
  return rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel);
}
function restrictNewDirectory(dir) {
  if (process.platform !== "win32") return;
  // POSIX mode bits do not secure Windows directories. Before writing any
  // file, turn off inherited grants only for this newly created directory.
  const bin = path.join(process.env.SystemRoot, "System32");
  const opts = { windowsHide:true, stdio:["ignore","pipe","pipe"], timeout:10000 };
  try {
    const identity = execFileSync(path.join(bin, "whoami.exe"), ["/user", "/fo", "csv", "/nh"], opts);
    const sid = identity.toString("latin1").match(/"(S-1-[0-9-]+)"\s*$/)?.[1];
    if (!sid) throw Error();
    execFileSync(path.join(bin, "icacls.exe"),
      [dir, "/inheritance:r", "/grant:r", "*" + sid + ":(OI)(CI)F"], opts);
  } catch { throw Error("未能保护新建目录，未写入候选文件。请使用当前账户可管理的本地私有目录。"); }
}
function build(input, output) {
  const source = checkDirectory(input);
  const dir = path.resolve(output);
  const parent = checkDirectory(path.dirname(dir));
  requireSafe(outside(dir, repo) && outside(dir, source), "请在仓库和原件目录之外指定新目录。");
  requireSafe(!fs.lstatSync(dir, { throwIfNoEntry:false }), "输出目录已存在，拒绝覆盖。");
  const files = prepare(source);
  checkDirectory(parent);
  fs.mkdirSync(dir, { mode:0o700, recursive:false });
  const owner = fs.lstatSync(dir, { bigint:true });
  const made = [];
  try {
    requireSafe(owner.isDirectory() && !owner.isSymbolicLink(), "输出目录已变化。");
    restrictNewDirectory(checkDirectory(dir));
    for (const [name, bytes] of Object.entries({ ...files, SHA256SUMS: manifest })) {
      requireSafe(same(owner, fs.lstatSync(checkDirectory(dir), { bigint:true })), "输出目录已变化。");
      const file = path.join(dir, name);
      const fd = fs.openSync(file, F.O_WRONLY | F.O_CREAT | F.O_EXCL | (F.O_NOFOLLOW ?? 0), 0o600);
      try {
        made.push([file, fs.fstatSync(fd, { bigint:true })]);
        fs.writeFileSync(fd, bytes);
        fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
    }
    verify(dir);
  } catch (error) {
    // Do not recursively remove a directory or unlink an entry substituted by another process.
    try {
      if (same(owner, fs.lstatSync(checkDirectory(dir), { bigint:true }))) {
        for (const [file, st] of made.reverse()) {
          const current = fs.lstatSync(file, { bigint:true, throwIfNoEntry:false });
          if (current && same(current, st)) fs.unlinkSync(file);
        }
        fs.rmdirSync(dir);
      }
    } catch { /* preserve the original failure */ }
    throw error;
  }
}
function main(args) {
  if (args.length === 1 && args[0] === "--help") return console.log(usage);
  if (args.length === 2 && args[0] === "--check" && args[1]) {
    prepare(args[1]);
    console.log("输入和候选校验通过，未写入文件。");
  } else if (args.length === 2 && args[0] === "--verify" && args[1]) {
    verify(args[1]);
    console.log("四份候选文件和校验清单均通过。");
  } else if (args.length === 4 && args[0] === "--input" && args[1] && args[2] === "--output" && args[3]) {
    build(args[1], args[3]);
    console.log("已生成四份候选文件和 SHA256SUMS，尚未安装。");
  } else throw Error(usage);
}
if (import.meta.main) {
  try { main(process.argv.slice(2)); }
  catch (e) {
    // Don't include absolute paths or file contents in operator logs.
    console.error(e.code ? "本机文件检查失败，错误码 " + e.code : e.message);
    process.exitCode = 1;
  }
}

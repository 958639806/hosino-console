// Offline generator for the two v2026.12.26 QQ persona modules. Inputs are never executed.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const group = "fun-context.mjs";
const direct = "private-companion.mjs";
const files = [group, direct];
const installed = {
  before: "629eb17d276c727a2f9ead1a3b97dcb1d026f6f62eceb34fee911eec48624524",
  after: "e17fd51662c332d42c2392622b5ca141f0c4a95c80b32ef13be05a7227a6c87e",
};
const templates = {
  before: {
    [group]: "64cf7691b6481b457eb787f7c0c98873a03f00ffb57551dc64ad8ac35f4035da",
    [direct]: "165be76c4b88ed144d41b28cc92a89c39b7f9aa19c27f31e75be3cd1be6c7b2c",
  },
  after: {
    [group]: "0027fd70a39ad65bb45b96a10c0e73d81e424df4cc6f86c50d23177479b4e55f",
    [direct]: "edfc988bbeb69813f8975e8b4444d57452b2fe233cf200673eb775afabe54a11",
  },
};
const hash = value => createHash("sha256").update(value).digest("hex");
const lf = bytes => bytes.toString("utf8").replaceAll("\r\n", "\n");

// Number local IDs once across both modules. A changed relationship or any other
// source edit changes the digest. Only the comparison uses these placeholders.
function shape(source) {
  const ids = new Map();
  const normalized = files.map(file => {
    if (/<32#\d+>/.test(source[file])) throw Error("Unexpected identity placeholder");
    return source[file].replace(/[a-fA-F0-9]{32,}/g, token => {
      if (token.length !== 32) throw Error("Unexpected identifier width");
      const id = token.toLowerCase();
      if (!ids.has(id)) ids.set(id, ids.size);
      return "<32#" + ids.get(id) + ">";
    });
  });
  return hash(JSON.stringify(normalized));
}
function matches(source, profile, step) {
  if (profile === "templates") return files.every(name => hash(source[name]) === templates[step][name]);
  return shape(source) === installed[step] &&
    /^const OWNER = "[A-F0-9]{32}";$/m.test(source[group]) &&
    /^export const OWNER = "[A-F0-9]{32}";$/m.test(source[direct]);
}

function read(dir, name) {
  const file = path.join(dir, name);
  if (!fs.lstatSync(file).isFile()) throw Error("Expected a regular file: " + name);
  const bytes = fs.readFileSync(file);
  if (bytes.includes(0) || !Buffer.from(bytes.toString("utf8")).equals(bytes)) throw Error("Expected UTF-8: " + name);
  return bytes;
}
function at(text, anchor) {
  const i = text.indexOf(anchor);
  if (i < 0 || i !== text.lastIndexOf(anchor)) throw Error("Missing or ambiguous patch anchor");
  return i;
}
function replace(text, anchor, value) {
  const i = at(text, anchor);
  return text.slice(0, i) + value + text.slice(i + anchor.length);
}
function section(text, first, end, render) {
  const start = at(text, first), stop = at(text, end);
  if (start >= stop) throw Error("Unexpected patch order");
  return text.slice(0, start) + render(text.slice(start, stop)) + text.slice(stop);
}

// Reuse the existing, version-checked template literal. No local names or prompt text in the patch.
function schedule(block, anchor, fragment) {
  const line = block.slice(at(block, anchor)).split("\n", 1)[0];
  const prompt = /line: (\x60[^\x60]+\x60) \}\)?;$/.exec(line)?.[1];
  if (!prompt) throw Error("Missing local prompt");
  return replace(lf(read(here, fragment)), "__LOCAL_PROMPT__", prompt);
}
function updateGroup(text, profile) {
  const morning = '      if (hlOn(H, "morning", gk)) { const M = H.morning; if (isMorningGreeting(';
  text = replace(text, morning, "      recordMorning111(gk,pid,text,L,G,H);\n" + morning);
  text = replace(text, "runHeartbeatOnce 跑一次带提示的心跳轮", "按当前会话和许可发起带提示的插件事件");
  const boundary = profile === "installed"
    ? "  function hintPrivate(sk, ctx, info = {})"
    : "  return { onDispatch, hint, heartbeatHint,";
  return section(text, "  const hbPending = new Map();", boundary,
    block => schedule(block, "hbPending.set(sk,", "group.inc") + "\n");
}
function updatePrivate(text) {
  text = replace(text, "runHeartbeatOnce（target=none，只能用 message 工具发）", "受控主动事件");
  text = replace(text, "  const cfg = () => { const C = pcConfig(", "  const cfg = (proactiveScan = false) => { const C = pcConfig(");
  text = replace(text, "      if (S?.techUntil) {",
    "      // 暂停时定时扫描不能为了清理旧的技术模式时间而写状态。\n" +
    '      if (S?.techUntil && (!proactiveScan || C.on("c2cProactive"))) {');
  text = replace(text, "group: [], hb: null", "group: []");
  text = replace(text, "出站：记住", "出站：只记");
  text = replace(text, "上一句（收尾判断、主动结果）", "上一句。普通消息回执不能证明主动投递。");
  text = replace(text, " && !mem.hb) return;", ") return;");
  text = replace(text, "      const hb = mem.hb && mem.hb.until > t ? mem.hb : null;\n", "");
  text = section(text, "      if (hb) {", "      flush(true);\n    } catch { /* observe only */ }", () => "");
  return section(text, "  let timer = null, startTimer = null, ticking = false, lastCheck = 0;",
    "  function status() { cfg();", block => schedule(block, "mem.hb = { until:", "private.inc"));
}

export function plan(input) {
  const dir = path.resolve(input);
  if (!fs.lstatSync(dir).isDirectory()) throw Error("Expected a local input directory");
  const source = {}, bases = {}, digests = {};
  for (const name of files) {
    const bytes = read(dir, name);
    source[name] = lf(bytes);
    bases[name] = hash(bytes);
  }
  const profile = ["templates", "installed"].find(key => matches(source, key, "before"));
  if (!profile) throw Error("Expected a matching v2026.12.26 pair. Check the local baseline.");
  const targets = { [group]: updateGroup(source[group], profile), [direct]: updatePrivate(source[direct]) };
  if (!matches(targets, profile, "after")) throw Error("Unexpected module output. Check patch integrity.");
  const identifiers = text => (text.match(/[a-fA-F0-9]{32,}/g) ?? []).join(",");
  for (const name of files) {
    if (identifiers(source[name]) !== identifiers(targets[name])) throw Error("Unexpected change to local identities");
    if (hash(read(dir, name)) !== bases[name]) throw Error("Input changed: " + name);
    digests[name] = hash(targets[name]);
  }
  return { targets, manifest: { profile, bases, digests } };
}

export function prepare(input, output) {
  const src = fs.realpathSync(path.resolve(input));
  output = path.resolve(output);
  const dst = path.join(fs.realpathSync(path.dirname(output)), path.basename(output));
  const relative = path.relative(src, dst);
  if (!(path.isAbsolute(relative) || relative.startsWith(".." + path.sep) || relative === "..")) {
    throw Error("Output must be outside the input directory");
  }
  const { targets, manifest } = plan(input);
  // Only a previously absent sibling or external directory is allowed. Never merge or overwrite.
  fs.mkdirSync(dst, { recursive: false, mode: 0o700 });
  for (const [name, value] of Object.entries({ ...targets, "manifest.json": JSON.stringify(manifest, null, 2) + "\n" })) {
    fs.writeFileSync(path.join(dst, name), value, { flag: "wx", mode: 0o600 });
    if (hash(read(dst, name)) !== hash(value)) throw Error("Output verification failed: " + name);
  }
  return manifest;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4) throw Error("Usage: node prepare.mjs INPUT_GATE NEW_OUTPUT");
  console.log(JSON.stringify(prepare(...process.argv.slice(2)), null, 2));
}

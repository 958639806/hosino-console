// Prepare a fresh, local set of files. Never evaluate any installation code.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hunks, identitySlot, loader, tools, runner } from "./hunks.mjs";

// Output SHA-256 is measured before filling local identities. For the loader
// this means the literal identitySlot, not a hash from any installation.
const pins = {
  [loader]: {
    before: "89a847960417bf8ddec997d7fcd7cdef7ce8d4dec320c2dc79cda8c77cd05616",
    normalized: "7f1a7fc177d56d0fee934c09aa274f42302b91d6360f5fcd87cdc7e2a340d980",
  },
  [tools]: {
    before: "4d00ea7229932c5d5a8ba42a2099c52b69a5bcb5114a1c0b53b22e804d839bf3",
    normalized: "e7eb0ed04351c3dbb0ac9c84e0009d16dcec4b5778ff79bc30efc8dcc99f4b3a",
  },
  [runner]: {
    before: "44955ea7b6cd8968255364a5c6603f414657382c3b35b680b02f0fbc1039129b",
    normalized: "65db6c29623fdd52af00cfef2f2c8f5f224cb52175829b10deed92d5ad10e4aa",
  },
};
const sha = data => createHash("sha256").update(data).digest("hex");
const stopped = message => { throw new Error(message); };

export function replaceOnce(text, from, to) {
  const at = text.indexOf(from);
  if (!from || at < 0 || at !== text.lastIndexOf(from)) stopped("Missing or ambiguous host hunk");
  return text.slice(0, at) + to + text.slice(at + from.length);
}

// Only accept the exact, static declarations used by the companion and gate.
// Nothing in either file runs. Invalid lines are never printed in diagnostics.
export function localScope(index, companion) {
  const groups = /^const QQ_STABLE_WRAPPER_GROUP_KEYS = new Set\(\["agent:main:qqbot:group:([a-f0-9]{32})", "agent:main:qqbot:group:([a-f0-9]{32})"\]\);$/m.exec(index);
  const owner = /^export const OWNER = "([A-Fa-f0-9]{32})";$/m.exec(companion);
  if (!groups || !owner ||
      index.match(/\b(?:let|var|const)\s+QQ_STABLE_WRAPPER_GROUP_KEYS\b/g)?.length !== 1 ||
      companion.match(/\b(?:let|var|const)\s+OWNER\b/g)?.length !== 1)
    stopped("Expected one configured owner and two configured groups");
  const ids = [owner[1].toLowerCase(), groups[1], groups[2]];
  if (new Set(ids).size !== 3 || ids.some(id => /^0+$/.test(id)))
    stopped("Empty or duplicate local identity");
  const [ownerHash, ...groupHashes] = ids.map(sha);
  return `ownerHash:"${ownerHash}",groupHashes:${JSON.stringify(groupHashes)}`;
}

function directory(requested) {
  if (typeof requested !== "string" || !requested.trim() || /^[\\/]{2}/.test(requested))
    stopped("Expected a local directory");
  const dir = path.resolve(requested);
  if (!fs.lstatSync(dir).isDirectory() || path.relative(dir, fs.realpathSync(dir)) !== "")
    stopped("Expected a physical directory");
  return dir;
}

function read(dir, file) {
  const name = path.join(dir, file);
  const meta = fs.lstatSync(name);
  if (!meta.isFile() || meta.size > 1024 * 1024) stopped("Expected a regular host input: " + file);
  return fs.readFileSync(name);
}

function transform(name, bytes, scope) {
  const pin = pins[name];
  if (sha(bytes) !== pin.before) stopped("Unsupported host baseline: " + name);
  const original = bytes.toString("utf8");
  const edits = hunks[name];
  let text = original;
  for (const [from, to] of edits) text = replaceOnce(text, from, to);
  if (sha(text) !== pin.normalized) stopped("Unexpected host output: " + name);

  const personalized = name === loader ? replaceOnce(text, identitySlot, scope) : text;
  let reversed = name === loader ? replaceOnce(personalized, scope, identitySlot) : personalized;
  if (reversed !== text) stopped("Unexpected local scope");
  for (const [from, to] of edits.toReversed()) reversed = replaceOnce(reversed, to, from);
  if (reversed !== original || sha(reversed) !== pin.before) stopped("Host reversal failed: " + name);
  return Buffer.from(personalized);
}

export function assemble(inputs, index, companion) {
  const scope = localScope(index, companion);
  const files = {}, manifest = { version: 1, openclaw: "2026.12.3", files: {} };
  for (const [name, pin] of Object.entries(pins)) {
    const output = transform(name, inputs[name], scope);
    files[name] = output;
    manifest.files[name] = { ...pin, after: sha(output), bytes: output.length };
  }
  return { files, manifest };
}

export function candidate(localDist, localGate) {
  const dist = directory(localDist), gate = directory(localGate);
  const inputs = Object.fromEntries(Object.keys(pins).map(name => [name, read(dist, name)]));
  const index = read(gate, "index.js"), companion = read(gate, "private-companion.mjs");
  const result = assemble(inputs, index.toString(), companion.toString());
  if (!read(gate, "index.js").equals(index) || !read(gate, "private-companion.mjs").equals(companion) ||
      Object.keys(pins).some(name => !read(dist, name).equals(inputs[name])))
    stopped("Local input changed during preparation");
  return result;
}

function outside(dir, target) {
  const rel = path.relative(dir, target);
  return path.isAbsolute(rel) || rel === ".." || rel.startsWith(".." + path.sep);
}

export function build(localDist, localGate, destination) {
  if (typeof destination !== "string" || !destination.trim() || /^[\\/]{2}/.test(destination))
    stopped("Expected a new local output directory");
  const output = path.resolve(destination);
  directory(path.dirname(output));
  if (![localDist, localGate].every(input => outside(directory(input), output)))
    stopped("Output must be outside both input directories");
  if (fs.existsSync(output)) stopped("Output already exists");
  const { files, manifest } = candidate(localDist, localGate);
  fs.mkdirSync(output, { mode: 0o700 }); // Never merge with an existing directory.
  const write = (name, bytes) => {
    fs.writeFileSync(path.join(output, name), bytes, { flag: "wx", mode: 0o600 });
    if (!read(output, name).equals(bytes)) stopped("Output verification failed: " + name);
  };
  for (const [name, bytes] of Object.entries(files)) write(name, bytes);
  write("manifest.json", Buffer.from(JSON.stringify(manifest, null, 2) + "\n"));
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 3) stopped("Usage: node prepare.mjs LOCAL_DIST LOCAL_GATE NEW_HOST | --check LOCAL_DIST LOCAL_GATE");
    if (args[0] === "--check") {
      candidate(args[1], args[2]);
      console.log("Verified three local host files in memory. No files written.");
    } else {
      build(...args);
      console.log("Verified three local host files and manifest.json. No installation changes.");
    }
  } catch (error) {
    // Native filesystem errors can contain private paths.
    console.error(error.code ? "Host preparation stopped: " + error.code : error.message);
    process.exitCode = 1;
  }
}

// Offline, explicit local inputs only. Never import installation or configuration files.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { plan as gatePlan } from "./gate/prepare.mjs";
import { plan as modulePlan } from "./modules/prepare.mjs";
import { assemble as hostPlan } from "./host/prepare.mjs";
import { loader, tools, runner } from "./host/hunks.mjs";

const gateFiles = ["index.js", "keepalive.js", "fun-context.mjs", "private-companion.mjs"];
const hostFiles = [loader, tools, runner];
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
function check(value, message) {
  if (!value) throw new Error(message);
}
function local(value) {
  check(typeof value === "string" && value.trim() && !/^[\\/]{2}/.test(value), "Expected a local path");
  return path.resolve(value);
}
function directory(value) {
  const dir = local(value);
  check(fs.lstatSync(dir).isDirectory() && path.relative(dir, fs.realpathSync(dir)) === "",
    "Expected a local directory without links");
  return dir;
}
function read(dir, name) {
  const file = path.join(dir, name);
  const stat = fs.lstatSync(file);
  check(stat.isFile() && stat.size > 0 && stat.size <= 1024 * 1024, "Invalid input: " + name);
  return fs.readFileSync(file);
}
function outside(dir, output) {
  const relative = path.relative(dir, output);
  return path.isAbsolute(relative) || relative === ".." || relative.startsWith(".." + path.sep);
}

// Compare the positions and equality relationships of owner, peers, groups and
// peer digests. Neither the identifiers nor their values are part of this pin.
export function verifyScope(files) {
  const ids = new Map();
  const relation = gateFiles.map(name =>
    (files[name].match(/[a-fA-F0-9]{32,}/g) ?? []).map(token => {
      const id = token.toLowerCase();
      check(!/^0+$/.test(id), "An identifier is not configured");
      if (!ids.has(id)) ids.set(id, ids.size);
      return [id.length, ids.get(id)];
    }));
  check(sha(JSON.stringify(relation)) === "c3fda473c21d42842244ea922dcc75a20a8fba8b436293eae9936077be08a266",
    "Inconsistent identifiers across the four plugin files");
}

export function prepare(localGate, localDist, destination) {
  const gate = directory(localGate), dist = directory(localDist);
  const checkOnly = destination === undefined;
  const out = checkOnly ? null : local(destination);
  if (!checkOnly) {
    directory(path.dirname(out));
    check(outside(gate, out) && outside(dist, out), "Output must be outside both inputs");
    check(!fs.lstatSync(out, { throwIfNoEntry: false }), "Use a new output directory");
  }
  // Read and recheck the entire set. A partial upgrade must not look deployable.
  const pairs = [[gate, gateFiles], [dist, hostFiles]];
  const inputs = Object.fromEntries(pairs.flatMap(([dir, names]) => names.map(n => [n, read(dir, n)])));
  const entry = gatePlan(gate), modules = modulePlan(gate);
  check(modules.manifest.profile === "installed", "This bundle requires installed modules");
  const plugin = { ...entry.targets, ...modules.targets };
  verifyScope(plugin);
  const host = hostPlan(inputs, plugin["index.js"], plugin["private-companion.mjs"]);
  const manifest = { version: 1, openclaw: "2026.12.3", gate: {}, dist: {} };
  const targets = [];
  for (const [dir, names] of pairs) {
    for (const name of names) {
      const kind = names === gateFiles ? "gate" : "dist";
      const built = kind === "gate" ? (name in entry.targets ? entry : modules) : host;
      const bytes = kind === "gate" ? Buffer.from(built.targets[name]) : host.files[name];
      const before = sha(inputs[name]), after = sha(bytes);
      const pin = kind === "gate"
        ? { before: built.manifest.bases[name], after: built.manifest.digests[name] }
        : host.manifest.files[name];
      check(pin.before === before && pin.after === after && after !== before, "Digest mismatch: " + name);
      check(inputs[name].equals(read(dir, name)), "Input changed during preparation: " + name);
      manifest[kind][name] = { before, after, bytes: bytes.length };
      targets.push({ kind, name, bytes });
    }
  }
  if (checkOnly) return manifest;
  // Claim a new directory exclusively. Write the completion manifest last.
  fs.mkdirSync(out, { mode: 0o700 });
  function emit(dir, name, bytes) {
    fs.writeFileSync(path.join(dir, name), bytes, { flag: "wx", mode: 0o600 });
    check(read(dir, name).equals(bytes), "Output verification failed: " + name);
  }
  for (const kind of ["gate", "dist"]) fs.mkdirSync(path.join(out, kind), { mode: 0o700 });
  for (const { kind, name, bytes } of targets) emit(path.join(out, kind), name, bytes);
  emit(out, "manifest.json", Buffer.from(JSON.stringify(manifest, null, 2) + "\n"));
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const preflight = args[0] === "--check";
    check(args.length === 3 && !args.slice(preflight ? 1 : 0).some(x => x.startsWith("--")),
      "Usage: node prepare.mjs --check LOCAL_GATE LOCAL_DIST | LOCAL_GATE LOCAL_DIST NEW_OUTPUT");
    prepare(...(preflight ? args.slice(1) : args));
    console.log(preflight ? "Verified seven local candidates in memory. No files written."
      : "Verified four plugin files, three host files and manifest.json. No changes to installed services.");
  } catch (error) {
    console.error("Preparation stopped. " + (error.code || error.message));
    process.exitCode = 1;
  }
}

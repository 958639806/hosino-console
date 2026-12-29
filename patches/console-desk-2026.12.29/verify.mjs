// Read-only verification of the 36 web files covered by this one update.
import { readFileSync, realpathSync, lstatSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const [stage, ...args] = process.argv.slice(2);
if (!["before", "after"].includes(stage) || args.length !== 1) {
  console.error("Usage: node verify.mjs before|after PATH_TO_CONSOLE");
  process.exit(2);
}
const folder = dirname(fileURLToPath(import.meta.url));
const root = realpathSync(resolve(args[0]));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const plan = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8"));
const entries = Object.entries(plan.files);
if (entries.length !== 36 || plan.fromVersion !== "v2026.12.28.2" || plan.toVersion !== "v2026.12.29" ||
    sha(readFileSync(join(folder, "web.patch"))) !== plan.patchSha256) {
  throw Error("Patch or manifest mismatch");
}
const allowed = /^(?:VERSION|package(?:-lock)?\.json|(?:setting-changes|server|social-store|conversation-lab|persona-evidence)\.mjs|public\/(?:rd\/)?[a-z][a-z0-9-]*\.(?:js|css|html))$/;
const failures = [];
for (const [name, pair] of entries) {
  if (!allowed.test(name)) throw Error("Unexpected path in manifest");
  const wanted = pair[stage];
  const target = join(root, name);
  try {
    if (realpathSync(dirname(target)) !== dirname(target)) throw Error();
    const st = lstatSync(target, {throwIfNoEntry: false});
    if (wanted === null && stage === "before" && st === undefined) continue;
    if (!st?.isFile() || st.size > 3200000 || realpathSync(target) !== target ||
        !/^[0-9a-f]{64}$/.test(wanted) || sha(readFileSync(target)) !== wanted) throw Error();
  } catch {
    failures.push(name);
  }
}
if (failures.length) {
  console.error("Stop. Files differ from the published version.\n" + failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log((stage === "before" ? plan.fromVersion : plan.toVersion) + " · 36 web paths verified · no changes made");
}

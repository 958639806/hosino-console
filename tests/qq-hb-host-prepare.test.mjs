import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { assemble, build, localScope, replaceOnce } from "../patches/qq-heartbeat-2026.12.3/host/prepare.mjs";
import { hunks, loader, identitySlot } from "../patches/qq-heartbeat-2026.12.3/host/hunks.mjs";

const digest = value => createHash("sha256").update(value).digest("hex");
const first = "a0".repeat(16), second = "b1".repeat(16), owner = "c2".repeat(16);
const groups = (a, b) =>
  `const QQ_STABLE_WRAPPER_GROUP_KEYS = new Set(["agent:main:qqbot:group:${a}", "agent:main:qqbot:group:${b}"]);`;
const privateId = id => `export const OWNER = "${id}";`;
const index = groups(first, second), companion = privateId(owner);

test("host identities come only from local declarations, case-normalized before hashing", () => {
  const scope = localScope(index, companion);
  assert.equal(scope, `ownerHash:"${digest(owner)}",groupHashes:["${digest(first)}","${digest(second)}"]`);
  assert.equal(localScope(index + "\r\n", privateId(owner.toUpperCase()) + "\r\n"), scope);
  assert.notEqual(localScope(groups(second, first), companion), scope);
  for (const id of [owner, first, second]) assert.equal(scope.includes(id), false);
  assert.equal(localScope(index, companion + "\nthrow Error('never run');\n"), scope);
});

test("missing, duplicate, empty and noncanonical identity declarations cannot activate a host", () => {
  for (const [entry, config] of [
    ["", companion], [index, ""], [index + "\n" + index, companion], [index, companion + "\n" + companion],
    [groups(first, first), companion], [groups(first, second), privateId(first.toUpperCase())],
    [groups(first, "0".repeat(32)), companion], [index, privateId("0".repeat(32))],
    [index, privateId("__LOCAL_OWNER__")], [groups(first, second.toUpperCase()), companion],
    [index, "export const OWNER = getOwner();"], [index.replace("new Set", "customSet"), companion],
  ]) assert.throws(() => localScope(entry, config), /Expected|Empty/);
});

test("synthetic host integrations are unambiguous, local and reversible", () => {
  for (const [name, edits] of Object.entries(hunks)) {
    const original = edits.map(([from]) => from).join("\n// synthetic boundary\n");
    let patched = original;
    for (const [from, to] of edits) patched = replaceOnce(patched, from, to);
    if (name === loader) {
      const scope = localScope(index, companion);
      const specialized = replaceOnce(patched, identitySlot, scope);
      assert.equal(specialized.includes(identitySlot), false);
      assert.equal(replaceOnce(specialized, scope, identitySlot), patched);
      assert.doesNotMatch(patched, /import \{ AsyncLocalStorage|export \{ createSiteQQ/);
      assert.match(patched, /export function requireScopedQQAction111/);
    } else assert.equal(patched.includes(identitySlot), false);
    for (const [from, to] of edits.toReversed()) patched = replaceOnce(patched, to, from);
    assert.equal(patched, original);
    const [anchor, text] = edits[0];
    assert.throws(() => replaceOnce(original + anchor, anchor, text), /ambiguous/);
    assert.throws(() => replaceOnce("", anchor, text), /Missing/);
  }
});

test("a shape match cannot replace the pinned host digest", () => {
  const fake = Object.fromEntries(Object.entries(hunks).map(([name, edits]) =>
    [name, Buffer.from(edits.map(([from]) => from).join("\n"))]));
  assert.throws(() => assemble(fake, index, companion), /Unsupported host baseline/);
});

test("host preparation refuses existing or nested output before reading input files", () => {
  const source = fileURLToPath(new URL("../patches/qq-heartbeat-2026.12.3/host/", import.meta.url));
  const existing = fileURLToPath(new URL("./", import.meta.url));
  assert.throws(() => build(source, source, existing), /already exists/);
  assert.throws(() => build(source, existing, source), /outside both/);
  assert.throws(() => build(source, existing, existing), /outside both/);
  assert.throws(() => build(source, existing, ""), /new local output/);
});

// Synthetic values only. No connector, account setup or external fixture is used.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {
  blankSocialSettings, commitSocialConfig, readSocialConfig, readSocialLedger,
} from "../modules/social-adapter.mjs";

export const sum = value => createHash("sha256").update(value).digest("hex");
export const digest = value => sum(JSON.stringify(value));
const hex = label => sum("fixture:" + label).slice(0, 32).toUpperCase();
export const start = Date.UTC(2020, 0, 1);
export const defaults = () => ({
  ...blankSocialSettings(), enabled:true, relationship:true, preference:true, emotion:true,
});

export function actor(room = 1, user = 1) {
  const group = hex("room-" + room), sender = hex("user-" + user);
  const key = "group:" + group.toLowerCase();
  const sessionKey = "agent:main:qqbot:" + key;
  const person = digest(["default", sessionKey, sender]);
  return Object.freeze({group, sender, key, sessionKey, person});
}

export function workspace(t) {
  const parent = fs.realpathSync(fileURLToPath(new URL(".", import.meta.url)));
  const root = fs.mkdtempSync(path.join(parent, ".social-test-"));
  assert.equal(path.dirname(root), parent);
  const dir = path.join(root, "state"), receipts = path.join(root, "receipts");
  fs.mkdirSync(dir, {mode:0o700});
  fs.mkdirSync(receipts, {mode:0o700});
  let wall = start, tick = 0n;
  const cleanup = [];
  t.after(async () => {
    try {
      for (const close of cleanup.reverse()) await close();
      for (const leaf of fs.readdirSync(dir, {recursive:true})) {
        assert.doesNotMatch(leaf, /\.(?:claim|tmp)$/u);
      }
    } finally {
      assert.equal(fs.realpathSync(root), root);
      assert.equal(path.dirname(root), parent);
      assert.ok(path.basename(root).startsWith(".social-test-"));
      fs.rmSync(root, {recursive:true, maxRetries:3});
    }
  });
  const now = () => wall;
  function configure(profiles, settings = defaults()) {
    const prior = readSocialConfig(dir);
    const members = Object.fromEntries(profiles.map(({person,group}) => [person, {
      group, epoch:1, labEpoch:0, cleared:{relationship:0,preference:0,emotion:0}, settings,
    }]));
    const doc = {version:1, revision:prior.doc.revision+1, updatedAt:++wall, members};
    const config = commitSocialConfig(dir, prior, doc);
    assert.deepEqual(config?.doc, doc);
    return config;
  }
  return {
    dir, receipts, now, clock:() => tick, configure,
    advance(ms) { wall += ms; tick += BigInt(ms) * 1_000_000n; },
    closeWith(fn) { cleanup.push(fn); },
    ledger: profile => readSocialLedger(dir, profile.person, readSocialConfig(dir).doc, now()),
    file: profile => path.join(dir, "social-growth-v1", profile.person + ".json"),
  };
}

// The real SDK owns the event and the archive result. This fixture only models
// that boundary, using a frozen per-turn proof and a separate on-disk receipt.
export function delivery(w, profile, index = 1, {block = false, text = "我喜欢简短的回答"} = {}) {
  const {key, sessionKey, sender, person, group} = profile;
  const sourceId = "input-" + index, messageId = "output-" + index;
  const to = "qqbot:" + key, reply = "合成回复" + index;
  const replyHash = sum(reply);
  const operationHash = sum(block ? "block:text:" + replyHash : "reply-final:text");
  const leaf = digest(["default",to,sourceId]);
  const at = w.now();
  const operation = {
    type:"delivery", kind:"output", state:"confirmed", attempts:1, meta:{}, messageId,
    text:reply, payloadHash:digest({text:reply}), idHash:operationHash, preparedAt:at, confirmedAt:at,
  };
  const ledger = {
    v:1, key:leaf, accountHash:sum("default"), targetHash:sum(to), sourceHash:sum(sourceId),
    operations:{[operationHash]:operation}, createdAt:at, updatedAt:at,
  };
  const filename = path.join(w.receipts, leaf + ".json");
  const write = (raw = JSON.stringify(ledger)) => fs.writeFileSync(filename, raw, {mode:0o600});
  let live = true;
  const proof = Object.freeze({
    accountId:"default", agentId:"main", kind:"group", sessionKey, senderId:sender,
    sourceId, messageId, inputHash:sum(text), replyHash, operationHash,
    current:Object.freeze(function current(item) {
      return live && this === proof && item === proof;
    }),
  });
  const base = {
    id:digest(["social-observation-v1","default",sessionKey,sourceId]), person, group, sender,
    sessionKey, labEpoch:0, kind:"group", admitted:true, ordinary:true, ownText:true, addressed:true,
    guarded:false, quoted:false,
  };
  return {
    at, text, reply, sourceId, messageId, filename, ledger, operation, proof, write,
    revoke() { live = false; },
    current: item => item === proof && proof.current(item),
    before:{...base, stage:"before", text}, after:{...base, stage:"confirmed", delivered:true},
    sent:{to, sessionKey, runId:sourceId, content:reply, success:true},
    sentContext:{channelId:"qqbot", accountId:"default", runId:sourceId, sessionKey},
  };
}

import {test} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {sum} from "./social-fixture.mjs";

// Only the pure registry predicates are used. No plugin gets loaded by the fixture.
process.env.HOSINO_ARCHIVE_ROOT = "";
process.env.HOSINO_SOCIAL_SKIP_NAMES = "";
const {sameOwner,selectChannel} = await import("../modules/social-runtime.mjs");
delete process.env.HOSINO_ARCHIVE_ROOT;
delete process.env.HOSINO_SOCIAL_SKIP_NAMES;

function registry() {
  const here = fileURLToPath(new URL(".",import.meta.url));
  const entry = path.join(here,"synthetic","node_modules","@tencent-connect",
    "openclaw-qqbot","dist","index.cjs").split(path.sep).join("/");
  const rootDir = path.dirname(path.dirname(entry));
  const source = path.join(rootDir,"preload.cjs");
  const record = {id:"openclaw-qqbot",enabled:true,status:"loaded",rootDir,source};
  const release = sum("local-only-fixture");
  const sdk = {
    id:"qqbot", settledProofVersion:2, qqArchiveRelease:release,
    takeSettledProof() { assert.fail("inspection must not consume proofs"); },
    subscribeConfirmedQqArchiveText() { assert.fail("inspection must not subscribe"); },
  };
  const channel = {plugin:sdk,pluginId:record.id,rootDir,source};
  const view = {plugins:[record], channels:[channel]};
  const instance = {pluginId:record.id,disposing:false,lifecycle:{signal:{aborted:false}}};
  const owner = {record,instance,revoked:false};
  const identities = new Map([sdk,sdk.takeSettledProof,sdk.subscribeConfirmedQqArchiveText]
    .map(value => [value,instance]));
  const scope = {
    a:r => r === record ? instance : undefined,
    s:r => r === record ? owner : undefined,
    d:value => identities.get(value),
  };
  const choose = () => selectChannel(view,entry,release,(...args)=>sameOwner(scope,...args));
  return {choose,channel,view,record,instance,owner,identities,sdk};
}

test("the sole loaded channel and both callbacks must share one live owner", () => {
  const r = registry();
  const chosen = r.choose();
  assert.equal(chosen.sdk,r.sdk);
  assert.equal(chosen.owner,r.record);
  assert.equal(chosen.channel,r.channel);
  assert.equal(chosen.take,r.sdk.takeSettledProof);
  assert.equal(chosen.sink,r.sdk.subscribeConfirmedQqArchiveText);
});

test("registry ambiguity, replacement, release drift or revoked ownership reject the channel", () => {
  const changes = [
    r => r.view.plugins.push({...r.record}),
    r => r.view.channels.push({...r.channel}),
    r => { r.channel.source += ".other"; },
    r => { r.record.enabled = false; },
    r => { r.sdk.settledProofVersion = 1; },
    r => { r.sdk.qqArchiveRelease = sum("another-build"); },
    r => { r.owner.revoked = true; },
    r => { r.instance.disposing = true; },
    r => { r.instance.lifecycle.signal.aborted = true; },
    r => { r.identities.set(r.sdk.takeSettledProof,{...r.instance}); },
    r => { r.identities.delete(r.sdk.subscribeConfirmedQqArchiveText); },
    r => { r.channel.plugin = {...r.sdk}; },
  ];
  for (const mutate of changes) {
    const r = registry();
    assert.ok(r.choose());
    mutate(r);
    assert.equal(r.choose(),undefined);
  }
});

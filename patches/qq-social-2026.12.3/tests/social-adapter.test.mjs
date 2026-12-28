import assert from "node:assert/strict";
import {test} from "node:test";
import fs from "node:fs";
import path from "node:path";
import {
  blankSocialSettings, createSocialAdapter, readSocialConfig, socialReceipt,
} from "../modules/social-adapter.mjs";
import {actor, delivery, start, workspace} from "./social-fixture.mjs";

function setup(t) {
  const w = workspace(t);
  const profile = actor();
  const policy = {allow:true};
  const issued = new Map();
  const adapter = createSocialAdapter({
    dir:w.dir, now:w.now,
    isAuthorized(event, settings, proof) {
      return policy.allow && settings.enabled &&
        (event.stage !== "confirmed" || issued.get(event.id) === proof);
    },
  });
  w.closeWith(() => adapter.stop());
  function open(index, text) {
    const turn = delivery(w, profile, index, {text});
    issued.set(turn.before.id,turn.proof);
    const plan = adapter.before(turn.before);
    return {
      ...turn, ...plan,
      commit:(proof=turn.proof, current=turn.current) =>
        adapter.confirmed(turn.after,plan.token,proof,current),
    };
  }
  const receipt = () => socialReceipt(w.dir, readSocialConfig(w.dir),
    {pid:process.pid, startedAt:start-1}, w.now());
  async function enable() {
    w.configure([profile]);
    assert.equal(await adapter.scan(),true);
    assert.equal(adapter.ready(),true);
  }
  return {w, profile, policy, adapter, open, receipt, enable};
}

test("a default-off scan is acknowledged without enabling any learning", async t => {
  const {w,profile,adapter,open,receipt} = setup(t);
  assert.equal(await adapter.scan(),true);
  assert.equal(adapter.ready(),false);
  assert.deepEqual(receipt(), {connected:true,readAt:start,revision:0,applied:true});
  assert.equal(open(1).token,null);
  assert.equal(fs.existsSync(w.file(profile)),false);
  w.configure([profile]);
  assert.equal(receipt().applied,false);
  assert.equal(open(2).token,null);
  assert.equal(await adapter.scan(),true);
  assert.equal(receipt().applied,true);
  assert.equal(receipt().revision,1);
  assert.equal(open(3).hint,"");
  w.advance(12*60000+1);
  assert.equal(receipt().connected,false);
  assert.equal(adapter.ready(),false);
  adapter.stop();
  assert.equal(fs.existsSync(path.join(w.dir,"social-ack.json")),false);
});

test("a ticket is single-use and only the next turn may see a confirmed preference", async t => {
  const {w,profile,open,enable} = setup(t);
  await enable();
  const turn = open(1);
  assert.ok(turn.token);
  assert.equal(turn.hint,"");
  assert.equal(w.ledger(profile),null);
  const [first,replay] = await Promise.all([turn.commit(),turn.commit()]);
  assert.equal(first,true);
  assert.equal(replay,false);
  assert.equal(await turn.commit(),false);
  assert.equal(open(1).token,null);
  const state = w.ledger(profile).state;
  assert.equal(state.preferences.length.value,"brief");
  assert.equal(state.days[0].turns,1);
  w.advance(10);
  assert.match(open(2,"今天天气很好").hint,/简短/u);
  const raw = fs.readFileSync(w.file(profile),"utf8");
  for (const fragment of [turn.text,turn.reply,turn.sourceId,turn.messageId,profile.sender]) {
    assert.equal(raw.includes(fragment),false);
  }
});

test("same member in a different group and another member in the same group stay isolated", async t => {
  const {w,profile,open,adapter,enable} = setup(t);
  await enable();
  assert.equal(await open(1).commit(),true);
  for (const other of [actor(2), actor(1,2)]) {
    const packet = delivery(w,other,2);
    assert.deepEqual(adapter.before(packet.before),{hint:"",token:null});
    assert.equal(fs.existsSync(w.file(other)),false);
  }
  assert.equal(w.ledger(profile).state.recent.length,1);
});

for (const cause of ["cancel","policy","configuration","shutdown"]) {
  test("a queued write is dropped on " + cause, async t => {
    const {w,profile,policy,adapter,open,enable} = setup(t);
    await enable();
    const turn = open(1);
    assert.ok(turn.token);
    const inFlight = turn.commit();
    if (cause === "cancel") turn.revoke();
    if (cause === "policy") policy.allow = false;
    if (cause === "configuration") w.configure([profile],blankSocialSettings());
    if (cause === "shutdown") adapter.stop();
    assert.equal(await inFlight,false);
    policy.allow = true;
    assert.equal(await turn.commit(),false);
    assert.equal(fs.existsSync(w.file(profile)),false);
  });
}

test("a competing configuration claim is left intact and no partial ledger is published", async t => {
  const {w,profile,open,enable} = setup(t);
  await enable();
  const claim = path.join(w.dir,".social-"+readSocialConfig(w.dir).digest+".claim");
  fs.writeFileSync(claim,"",{mode:0o600,flag:"wx"});
  try {
    const turn = open(1);
    assert.ok(turn.token);
    assert.equal(await turn.commit(),false);
    assert.equal(fs.statSync(claim).size,0);
    assert.equal(fs.existsSync(w.file(profile)),false);
  } finally { fs.unlinkSync(claim); }
  assert.equal(await open(2).commit(),true);
});

test("a failed confirmation cannot be retried with the original capability", async t => {
  const {w,profile,open,enable} = setup(t);
  await enable();
  let index = 0;
  for (const reject of [
    a => a.commit(null),
    a => a.commit(Object.freeze({...a.proof}), () => true),
    a => a.commit(open(++index).proof, () => true),
    a => a.commit(a.proof, async () => true),
    a => a.commit(a.proof, () => Promise.resolve(true)),
    a => a.commit(a.proof, () => false),
  ]) {
    const turn = open(++index);
    assert.ok(turn.token);
    assert.equal(await reject(turn),false);
    assert.equal(await turn.commit(),false);
    assert.equal(fs.existsSync(w.file(profile)),false);
  }
});

test("emotion expires on its configured clock and removing a scope clears its ledger", async t => {
  const {w,profile,adapter,open,enable} = setup(t);
  await enable();
  assert.equal(await open(1,"我想静一静").commit(),true);
  assert.equal(w.ledger(profile).state.mood.kind,"calm");
  w.advance(30*60000+1);
  assert.equal(await adapter.scan(),true);
  assert.equal(w.ledger(profile).state.mood,null);
  w.configure([]);
  assert.equal(await adapter.scan(),true);
  assert.equal(adapter.ready(),false);
  assert.equal(fs.existsSync(w.file(profile)),false);
});

test("revocation under the final configuration lock preserves the old bytes", async t => {
  const {w,profile,enable,open} = setup(t);
  await enable();
  assert.equal(await open(1).commit(),true);
  const original = fs.readFileSync(w.file(profile));
  const claim = path.join(w.dir,".social-"+readSocialConfig(w.dir).digest+".claim");
  const turn = open(2,"我很开心");
  let witnessed = false;
  const guard = proof => {
    if (fs.existsSync(claim)) {
      witnessed = true;
      return false;
    }
    return turn.current(proof);
  };
  assert.equal(await turn.commit(turn.proof,guard),false);
  assert.equal(witnessed,true);
  assert.equal(fs.existsSync(claim),false);
  assert.deepEqual(fs.readFileSync(w.file(profile)),original);
  assert.equal(await turn.commit(),false);
});

test("stopping an older adapter cannot remove the new adapter's scan receipt", async t => {
  const {w,adapter,enable,receipt} = setup(t);
  await enable();
  const other = createSocialAdapter({dir:w.dir,now:w.now,isAuthorized:() => false});
  w.closeWith(() => other.stop());
  const ack = path.join(w.dir,"social-ack.json");
  const old = fs.readFileSync(ack);
  assert.equal(await other.scan(),true);
  const replacement = fs.readFileSync(ack);
  assert.notDeepEqual(old,replacement);
  adapter.stop();
  assert.deepEqual(fs.readFileSync(ack),replacement);
  assert.equal(receipt().applied,true);
  other.stop();
  assert.equal(fs.existsSync(ack),false);
});

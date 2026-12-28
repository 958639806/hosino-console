import assert from "node:assert/strict";
import {test} from "node:test";
import fs from "node:fs";
import {verifySocialReceipt} from "../modules/social-receipt.mjs";
import {actor, delivery, digest, sum, workspace} from "./social-fixture.mjs";

function verify(w, turn, witness = turn.current, proof = turn.proof) {
  return verifySocialReceipt(w.receipts, proof, turn.at, w.now(), witness);
}

for (const block of [false,true]) {
  test("receipt accepts one confirmed " + (block ? "text block" : "final reply") + " without modifying it", async t => {
    const w = workspace(t), turn = delivery(w, actor(), 1, {block});
    turn.write();
    const original = fs.readFileSync(turn.filename);
    assert.equal(await verify(w,turn), true);
    assert.deepEqual(fs.readFileSync(turn.filename), original);
    turn.revoke();
    assert.equal(await verify(w,turn), false);
  });
}

test("the live witness is required and has to stay valid throughout the read", async t => {
  const w = workspace(t), turn = delivery(w,actor());
  turn.write();
  assert.equal(await verify(w,turn,null), false);
  assert.equal(await verify(w,turn,async () => true), false);
  assert.equal(await verify(w,turn,() => Promise.resolve(true)), false);
  assert.equal(await verify(w,turn,() => { throw Error(); }), false);
  assert.equal(await verify(w,turn,turn.current,Object.freeze({...turn.proof})), false);
  let calls = 0;
  assert.equal(await verify(w,turn,() => ++calls !== 4), false);
  assert.equal(calls,4);
  assert.equal(await verify(w,turn), true);
});

const corrupt = {
  "wrong account": ({ledger}) => { ledger.accountHash = sum("other"); },
  "wrong group": ({ledger}) => { ledger.targetHash = sum("qqbot:" + actor(2).key); },
  "wrong source": ({ledger}) => { ledger.sourceHash = sum("unrelated"); },
  "wrong operation": ({operation}) => { operation.idHash = sum("unknown"); },
  "second operation": ({ledger,operation}) => { ledger.operations[sum("extra")] = {...operation}; },
  "wrong platform receipt": ({operation}) => { operation.messageId = "other"; },
  "pending state": ({operation}) => { operation.state = "pending"; },
  "multiple attempts": ({operation}) => { operation.attempts++; },
  "nonempty metadata": ({operation}) => { operation.meta = {media:true}; },
  "rewritten reply": ({operation}) => {
    operation.text += "。";
    operation.payloadHash = digest({text:operation.text});
  },
  "wrong payload": ({operation}) => { operation.payloadHash = digest({text:""}); },
  "future confirmation": ({operation}) => { operation.confirmedAt++; },
  "created before turn": ({ledger}) => { ledger.createdAt--; },
};

for (const [name,change] of Object.entries(corrupt)) {
  test("receipt rejects " + name, async t => {
    const w = workspace(t), turn = delivery(w,actor());
    change(turn);
    turn.write();
    assert.equal(await verify(w,turn),false);
  });
}

test("receipt rejects absent, ambiguous or oversized data and expired evidence", async t => {
  const w = workspace(t), turn = delivery(w,actor());
  assert.equal(await verify(w,turn),false);
  const text = JSON.stringify(turn.ledger);
  for (const raw of ["{", text + "\n", '{"v":1,' + text.slice(1), "x".repeat(262145)]) {
    turn.write(raw);
    assert.equal(await verify(w,turn),false);
  }
  turn.write();
  w.advance(600000);
  assert.equal(await verify(w,turn),true);
  w.advance(1);
  assert.equal(await verify(w,turn),false);
});

test("receipt cannot move between two group scopes for the same synthetic sender", async t => {
  const w = workspace(t), a = delivery(w,actor()), b = delivery(w,actor(2));
  assert.notEqual(a.filename,b.filename);
  a.write();
  b.write(fs.readFileSync(a.filename));
  assert.equal(await verify(w,a),true);
  assert.equal(await verify(w,b),false);
});

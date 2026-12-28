import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mailboxTag,parseMailbox,readMailbox} from "../qq-mailbox.mjs";

const sha = s => createHash("sha256").update(s).digest("hex").slice(0,16);
const sessionKey = "agent:main:qqbot:group:" + "de".repeat(16);
const base = Date.UTC(2025,4,2,6,3);
const ctx = {runHash:sha("ROBOT-fixture"),sessionKey,received:base-0.321,start:base+2200,
  process:"a".repeat(32)+"/23/"+"b".repeat(32)};
const body = {v:1,phase:"mailbox-selected",runH:ctx.runHash,messageH:null,sessionH:sha(sessionKey),
  seq:2,initialHolderSeq:1,initialHolderRunH:sha("previous"),initialHolderMessageH:null,
  reserveToSelectMs:1600,anotherClaimHeldMs:1599,withoutClaimMs:1};
const msg = (over={}) => mailboxTag+JSON.stringify({...body,...over});
const row = (over={},dt=1640,owner=ctx.process) => parseMailbox(msg(over),base+dt,owner);
const read = (rows,change={}) => readMailbox(rows,{...ctx,...change});
const good = {mailbox:{waitMs:1600,heldMs:1599,otherMs:1}};
const bad = {mailboxInvalid:true};

test("only the selected run receives the group wait, never its holder or message hash",()=>{
  assert.deepEqual(read([row(),row()]),good);
  assert.deepEqual(read([row()],{runHash:body.initialHolderRunH}),{});
  const foreign = row({runH:sha("other"),messageH:ctx.runHash,initialHolderRunH:ctx.runHash});
  assert.deepEqual(read([foreign]),{});
  assert.deepEqual(read([foreign,row()]),good);
  assert.deepEqual(read([row({runH:sha("other"),withoutClaimMs:-1}),row()]),good);
  for (const missing of [undefined,[],null,[undefined]]) assert.deepEqual(read(missing),{});
  assert.deepEqual(read([row({runH:sha("other")}),row({sessionH:sha("different group")})]),bad);
  for (const value of [ctx.runHash,sha(sessionKey),body.initialHolderRunH,ctx.process,"fingerprint"])
    assert(!JSON.stringify(read([row()])).includes(value));
});

test("same process, full session and audit window are mandatory",()=>{
  for (const x of [{process:undefined},{process:"23"},{sessionKey:"agent:main:qqbot:direct:"+"de".repeat(16)},
    {start:null},{received:NaN},{start:base-1},{start:base+180001}]) assert.deepEqual(read([row()],x),{});
  for (const p of [null,"",ctx.process.replace("/23/","/24/"),ctx.process.replace(/^a/,"d"),ctx.process.replace(/b$/,"a")]) {
    assert.deepEqual(read([row({},1640,p)]),bad);
    assert.deepEqual(read([row(),row({},1640,p)]),bad);
  }
  assert.deepEqual(read([row({sessionH:sha("different group")})]),bad);
  for (const dt of [-10,1500,2241,NaN]) assert.deepEqual(read([row({},dt)]),bad);
  assert.deepEqual(read([row({},2240)]),good);
  assert.deepEqual(read([row()],{start:base+1598}),bad);
});

test("only byte-equivalent rows at the exact same timestamp deduplicate",()=>{
  for (const x of [row({seq:3}),row({},1640.001),row({initialHolderSeq:null}),
    row({initialHolderRunH:null}),row({anotherClaimHeldMs:1600,withoutClaimMs:0})]) {
    assert.deepEqual(read([x,row()]),bad);
    assert.deepEqual(read([row(),x]),bad);
  }
  const shuffled = Object.fromEntries(Object.entries(body).reverse());
  const other = parseMailbox(mailboxTag+JSON.stringify(shuffled),base+1640,ctx.process);
  assert.deepEqual(read([row(),other]),bad);
});

test("rounding may differ by one ms, missing values and impossible partitions never fabricate a wait",()=>{
  for (const n of [0,1,2])
    assert.deepEqual(read([row({withoutClaimMs:n})]),{mailbox:{...good.mailbox,otherMs:n}});
  assert.deepEqual(read([row({reserveToSelectMs:250,anotherClaimHeldMs:0,withoutClaimMs:250})]),
    {mailbox:{waitMs:250,heldMs:0,otherMs:250}});
  for (const x of [{withoutClaimMs:3},{withoutClaimMs:null},{withoutClaimMs:undefined},
    {anotherClaimHeldMs:"1599"},{anotherClaimHeldMs:1599.1},{anotherClaimHeldMs:-1},
    {reserveToSelectMs:249,anotherClaimHeldMs:248},{anotherClaimHeldMs:1601,withoutClaimMs:0},
    {reserveToSelectMs:1590},{reserveToSelectMs:180001},{reserveToSelectMs:2700,anotherClaimHeldMs:2699}]) {
    assert.deepEqual(read([row(x)]),bad);
    assert.deepEqual(read([row(x),row()]),bad);
  }
});

test("foreign schemas are absent and damage is isolated to the attributable mailbox evidence",()=>{
  const parse = s => parseMailbox(s,base+1640,ctx.process);
  for (const s of ["payload "+msg(),msg({v:2}),msg({phase:"mailbox-reserved"}),msg({runH:"bad"}),
    mailboxTag+"{",msg({extra:"x".repeat(1200)})]) assert.equal(parse(s),undefined);
  for (const s of [msg()+"\n",msg().replace('{"v":1','{"v":2,"v":1'),msg({seq:"2"}),
    msg({sessionH:null}),msg({unknown:"opaque"}),msg({messageH:"opaque"})]) {
    assert.deepEqual(read([parse(s),row()]),bad);
    assert.deepEqual(Object.keys(parse(s)).sort(),["invalid","runHash"]);
  }
  const internal=JSON.stringify(row());
  for (const text of [sha("previous"),sessionKey,"initialHolder","phase","mailbox-selected"])
    assert(!internal.includes(text));
});

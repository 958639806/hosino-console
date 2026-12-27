import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import {createQqReplyTiming} from "../qq-reply-timing.mjs";

const sha = value => createHash("sha256").update(value).digest("hex");
const peer = "ac".repeat(16);
const sessionKey = "agent:demo:qqbot:group:" + peer;
const target = "qqbot:group:" + peer;
const begin = Date.UTC(2025,0,1,23,59,59,900);
const inbound = "fixture-in";
const outbound = "fixture-out";
const id = "fixture-reply";
const meta = (messageId, opaque) => ({
  id:opaque, runId:"fixture-run", transport:{channel:"qqbot",messageId},
  senderIdentity:{pluginId:"qqbot",accountId:"example"}
});
const source = {role:"user",timestamp:begin,content:"an unrelated example",__openclaw:meta(inbound,"trigger")};
const reply = {role:"assistant", timestamp:begin+400, content:"fixture", __openclaw:meta(outbound,id)};
const query = (messages=[source,reply], extra={}) => ({
  sessionKey,messageId:id, raw:{sessionKey,messages}, ...extra
});

async function harness(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),"hs-timing-"));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const log = (date, lines) => fs.writeFile(path.join(dir,"openclaw-"+date+".log"),
    lines.map(line=>JSON.stringify(line)).join("\n")+"\n");
  const receipt = async (messageId, state="confirmed", override={}) => {
    const key = sha(JSON.stringify(["example",target,inbound]));
    const record = {type:"delivery",state,messageId,preparedAt:begin+401,confirmedAt:begin+560,...override};
    await fs.writeFile(path.join(dir,key+".json"), JSON.stringify({v:1,key,operations:{[sha("example")]:record}}));
  };
  return {dir,log,receipt,read:createQqReplyTiming({logDir:dir,receiptsDir:dir,now:()=>begin+1000})};
}

function row(phase, ms, delta=0, account="example") {
  return {
    time:new Date(begin+ms+delta).toISOString(),
    message:`[qqbot:${account}] [qq-latency] id=${inbound} group=${peer.slice(0,6)} phase=${phase} elapsedMs=${ms}`
  };
}

test("Cross-day records, matching account and receipt produce a strictly numeric projection", async t=>{
  const {log,receipt,read}=await harness(t);
  const queue={schema:1,layer:"sdk",phase:"preflight-end",resolvedDisposition:"acquired",
    messageHash:sha(inbound).slice(0,16),keyHash:sha(peer).slice(0,16),waitMs:21};
  await log("2025-01-01",[row("received",0),{time:new Date(begin+21).toISOString(),message:"[example] [qq-queue] "+JSON.stringify(queue)}]);
  await log("2025-01-02",[row("first-partial",190), row("qq-send-ok",450),row("first-partial",160,0,"other")]);
  await receipt(outbound);
  const result=await read(query());
  assert.deepEqual(result.phases,{receivedAt:begin,queueMs:21,firstTextMs:190,toolMs:null,deliveredMs:560});
  assert.equal(result.status,"observed");
  assert.equal(result.deliverySource,"receipt");
  assert.equal(result.deliveryScope,"reply");
  assert.equal(result.firstDeliveryAt,begin+560);
  for(const secret of [inbound,outbound,id,source.content,peer,target,"example"]) {
    assert(!JSON.stringify(result).includes(secret));
  }
});

test("Overlapping tool intervals are counted once; uncompleted tools stay unknown", async ()=>{
  const read=createQqReplyTiming();
  const blocks=[{role:"assistant",timestamp:begin+10,content:["a","b","c"].map(id=>({type:"toolCall",id}))},
    {role:"toolResult",timestamp:begin+150,toolCallId:"a"},
    {role:"user",timestamp:begin+200,content:[{type:"tool_result",tool_use_id:"b"}]}];
  const d=await read(query([source,...blocks,reply]));
  assert.equal(d.toolCount,3);assert.equal(d.knownToolCount,2);
  assert.equal(d.phases.toolMs,190);assert.equal(d.phases.receivedAt,null);
  assert.equal(d.deliverySource,null);assert.equal(d.status,"observed");
  const otherRun=await read(query([source,{...blocks[0],__openclaw:{runId:"another"}},...blocks.slice(1),reply]));
  assert.equal(otherRun.toolCount,0);
});

test("No timing is invented for mismatched metadata, repeated IDs or unrelated logs", async t=>{
  const {read,log,receipt}=await harness(t);
  await log("2025-01-01",[row("received",0),row("received",0,100),row("qq-send-ok",200)]);
  await receipt("other-outbound");
  assert.equal((await read(query())).status,"unknown");
  assert.equal((await read(query([source,reply,reply]))).status,"unknown");
  assert.equal((await read(query([source,{...reply,__openclaw:{...reply.__openclaw,runId:"different"}}]))).status,"unknown");
  assert.equal((await read(query([source,{role:"system"},reply]))).status,"unknown");
  assert.equal((await read(query([source]))).status,"not_found");
  assert.equal((await read(query(undefined,{sessionKey:"agent:demo:elsewhere"}))).status,"not_qq");
  assert.equal((await read(query(undefined,{raw:{sessionKey:"unrelated",messages:[source,reply]}}))).status,"not_found");
});

test("The session and transport must agree before looking up a receipt",async t=>{
  const {receipt,read}=await harness(t);await receipt(outbound);
  const matching={key:sessionKey,channel:"qqbot",deliveryContext:{to:target,accountId:"example"}};
  assert.equal((await read(query(undefined,{session:matching}))).deliveryScope,"reply");
  for(const session of [{...matching,key:"unrelated"},{...matching,channel:"other"},
      {...matching,lastAccountId:"other"},{...matching,deliveryContext:{to:"qqbot:group:"+"d".repeat(32)}},
      {...matching,deliveryContext:{to:"not-a-qq-target"}}]){
    assert.equal((await read(query(undefined,{session}))).status,"unknown");
  }
});

test("A confirmed send log belongs to a single turn, never implicitly to every reply",async t=>{
  const {log,read}=await harness(t);
  await log("2025-01-01",[row("received",0),row("qq-send-ok",80)]);
  const d=await read(query());
  assert.equal(d.deliverySource,"qq_send_log");assert.equal(d.deliveryScope,"turn");
  assert.equal(d.phases.deliveredMs,80);
  const sibling={...reply,__openclaw:meta("sibling","another")};
  const ambiguous=await read(query([source,sibling,reply]));
  assert.equal(ambiguous.deliverySource,null);assert.equal(ambiguous.firstDeliveryAt,null);
});

test("A receipt without an exact matching reply is only applicable to an unambiguous turn",async t=>{
  const {receipt,read}=await harness(t);
  await receipt(outbound,"prepared");assert.equal((await read(query())).status,"unknown");
  await receipt(outbound,"confirmed",{confirmedAt:begin});assert.equal((await read(query())).status,"unknown");
  await receipt(outbound);
  const missing={...reply,__openclaw:{id}};
  const single=await read(query([source,missing]));
  assert.equal(single.deliveryScope,"turn");assert.equal(single.phases.deliveredMs,null);
  assert.equal((await read(query([source,{...reply,__openclaw:{id:"earlier"}},missing]))).firstDeliveryAt,null);
});

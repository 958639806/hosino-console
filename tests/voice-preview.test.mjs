import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import path from "node:path";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { createVoicePreview } from "../voice-preview.mjs";

const server = readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
const source = server.slice(server.indexOf("// ---------- HOSINO-VOICE-TTS v1"), server.indexOf("function send(res, code, obj"));
const owner = {sid:"owner1"}, second = {sid:"owner2"};
const id = "a".repeat(32), other = "b".repeat(32), sample = "你好，欢迎试听这段语音。";
const daily = {route:"daily", model:"s3-pro", referenceId:id, sample};
const normal = {route:"normal", model:"drama-3", referenceId:id, sample};
const summary = {dailyModel:"s3-pro", source:"configured", referenceId:id, previewModel:"s3-pro-free", normalModel:"drama-3", dailyPaid:true, normalPaid:true, sample};
const audio = () => {const b = Buffer.alloc(417); b.set([255,251,144,0]); return b;};
const response = (buf=audio(), headers={}) => new Response(buf, {headers: {"content-type":"audio/mpeg", ...headers}});
const expected = http => e => e.http===http;

function fixture() {
  let state = {version:1, provider:"fish", fish:{model:"s3-pro",referenceId:id,fallback:"none"}};
  let clock = 1_800_000_000_000, writes=0, quiet=false, fish=()=>response();
  const calls = [], R={}, env={FISH_API_KEY:"synthetic", HS_FISH_API:"fixture",
    HS_CALL_TTS_MODEL:"drama-3", HS_VOICE_PREVIEW_ALLOW_PAID:"1"};
  const lib = {default:"voice",voices:[{id,alias:"voice",default:true,title:"合成音色",like_count:1,use_count:1}]};
  const fs = {
    readFileSync(f) {if(f.endsWith("voices.json"))return JSON.stringify(lib);throw new Error("mock only");},
    statSync() {return {isFile:()=>true,size:100};}, mkdirSync() {throw new Error("no disk");},
  };
  const httpErr=(http,msg)=>Object.assign(new Error(msg),{http});
  const context = {
    createVoicePreview:opts=>createVoicePreview({...opts,now:()=>clock}),
    Date:class extends Date{static now(){return clock;}}, crypto, path, fs, os:{homedir:()=>"fixture"}, Buffer, URLSearchParams, DATA:"fixture",
    AbortSignal, process:{env}, WORKSPACE:"fixture", httpErr,
    R, W:(ep,tg,fn,{confirm}={})=>async(u,b,req)=>{
      if(quiet) throw httpErr(423,"quiet");
      if(confirm && b?.confirm!==true)throw httpErr(400,"confirm");
      return fn(b,u,req);
    },
    cookieSid:req=>req?.sid, authed:req=>req?.sid,
    funReadJ:()=>structuredClone(state), funWriteJ:(f,s)=>{state=s;writes++;return "mock";},
    __vvFetch:async(url,opts)=>{
      assert.equal(url,"fixture/v1/tts");
      calls.push({url,model:opts.headers.model,body:JSON.parse(opts.body),redirect:opts.redirect});
      return fish();
    },
  };
  vm.runInNewContext(source,context);
  const send=(route,body,req=owner)=>R["POST /api/fun/voices/paid-preview/"+route](null,body,req);
  const prepare=async(spec=daily,req=owner)=>{
    const {token,validSeconds,...out}=await send("prepare",spec,req);
    assert.deepEqual(out,spec);
    assert.match(token,/^[0-9a-f]{48}$/);
    assert.equal(validSeconds,60);
    return {...spec,token,confirm:true,feeConfirmed:true};
  };
  const confirm=(body,req=owner)=>send("confirm",body,req);
  return {R,calls,env,prepare,confirm,advance:ms=>clock+=ms,setFish:fn=>fish=fn,setQuiet:v=>quiet=v,
    get state(){return state;},get writes(){return writes;}};
}

test("current routes are read-only metadata on both pages; no dispatch", async()=>{
  const f=fixture();
  for(const ep of ["GET /api/fun/voices","GET /api/fun/voice-tts"]) {
    const d=await f.R[ep]();assert.deepEqual(structuredClone(d.previewRoutes),summary);
    assert.ok(!JSON.stringify(d).includes("synthetic"));
  }
  assert.equal(f.writes,0);assert.equal(f.calls.length,0);
  assert.equal(f.R["GET /api/fun/voices/paid-preview/confirm"],undefined);
  assert.match(server,/if \(!authed\(req\)\) return send\(res, 401/);
  assert.match(server,/!.*includes\(req\.method\)\) sameOrigin\(req\)/);
  assert.match(server,/req\.headers\["x-hs"\] !== "1"/);
});

for (const spec of [daily,normal]) test("exact sample and shared reference sent once for "+spec.route,async()=>{
  const f=fixture(), request=await f.prepare(spec);
  assert.equal(f.calls.length,0);assert.equal(f.writes,0);
  const result=await f.confirm(request);
  assert.equal(result.__raw.type,"audio/mpeg");
  assert.equal(result.__raw.headers["x-voice-model"],spec.model);
  assert.equal(result.__raw.headers["cache-control"],"private, no-store");
  assert.deepEqual(result.__raw.buf,audio());
  assert.deepEqual(f.calls,[{url:"fixture/v1/tts",model:spec.model,redirect:"error",body:{text:sample,reference_id:id,format:"mp3",temperature:0.5,top_p:0.6}}]);
  assert.equal(f.writes,0);assert.equal(f.state.fish.model,"s3-pro");
  await assert.rejects(f.confirm(request),expected(409));
  assert.equal(f.calls.length,1);
});

test("legacy preview GET and POST with model, chat or billing fields always stay free",async()=>{
  const f=fixture();
  const arg={id,model:"drama-3",text:"--model s3-pro",route:"daily",confirm:true,feeConfirmed:true};
  await f.R["GET /api/fun/voices/preview"]({searchParams:new URLSearchParams(arg)},null,owner);
  f.advance(11000);
  await f.R["POST /api/fun/voices/preview"](null,arg,owner);
  assert.deepEqual(f.calls.map(c=>c.model),["s3-pro-free","s3-pro-free"]);
  assert.equal(f.writes,0);
});

test("voice setting changes preserve saved model and cannot trigger paid routes",async()=>{
  const f=fixture(), set=b=>f.R["POST /api/fun/voice-tts/set"](null,{params:b,confirm:true},owner);
  await assert.rejects(set({fish:{model:"s3-pro-free"}}),expected(409));
  await assert.rejects(set({fish:{fallback:"free"}}),expected(409));
  await set({fish:{temperature:0.9}});
  assert.equal(f.state.fish.model,"s3-pro");
  await set({fish:null});
  assert.equal(f.state.fish.model,"s3-pro");assert.equal(f.state.fish.fallback,"none");
  assert.equal(f.calls.length,0);
});

test("owner binding, quiet window, explicit confirmations, rate limit and expiry",async()=>{
  const f=fixture();
  await assert.rejects(f.prepare(daily,{}),expected(401));
  const req=await f.prepare();
  await assert.rejects(f.confirm(req,{}),expected(401));
  await assert.rejects(f.confirm(req,second),expected(409));
  f.setQuiet(true);await assert.rejects(f.confirm(req),expected(423));f.setQuiet(false);
  await assert.rejects(f.confirm({...req,confirm:"true"}),expected(400));
  await assert.rejects(f.confirm({...req,feeConfirmed:false}),expected(428));
  await assert.rejects(f.confirm(req),expected(409));
  const expired=await f.prepare(); f.advance(60000);
  await assert.rejects(f.confirm(expired),expected(409));
  const old=await f.prepare();await f.prepare(normal);
  await assert.rejects(f.confirm(old),expected(409));
  assert.equal(f.calls.length,0);
});

test("arbitrary text, injected route and changes to sample or saved settings are rejected",async()=>{
  const f=fixture();
  for(const edit of [{text:"聊天内容"},{model:"s3-pro-free"},{sample:"另一个示例"},{route:"__proto__"},{referenceId:other},{model:["s3-pro"]},{...normal,route:"daily"}]){
    await assert.rejects(f.prepare({...daily,...edit}));
    await assert.rejects(f.confirm({...await f.prepare(),...edit}));
  }
  await assert.rejects(f.confirm({...await f.prepare(),...normal}),expected(409));
  const change=await f.prepare(); f.state.fish.referenceId=other;
  await assert.rejects(f.confirm(change),expected(409));
  f.state.fish.referenceId=id;
  const changed=await f.prepare();f.state.fish.model="s3-pro-free";
  await assert.rejects(f.confirm(changed),expected(409));
  await assert.rejects(f.prepare(),expected(409));
  f.state.fish.model="unsupported";
  await assert.rejects(f.prepare(),expected(409));
  await assert.rejects(f.prepare(normal),expected(409));
  f.state.fish.referenceId="invalid";
  await assert.rejects(f.prepare(normal),expected(409));
  assert.equal(f.calls.length,0);assert.equal(f.writes,0);
});

test("only the first of simultaneous requests runs, including cross-session and in-flight requests",async()=>{
  const f=fixture(), a=await f.prepare(), b=await f.prepare(normal,second);
  let finish;
  f.setFish(()=>new Promise(r=>{finish=r;}));
  const pending=f.confirm(a);
  await assert.rejects(f.confirm(a),expected(409));
  await assert.rejects(f.confirm(b,second),expected(409));
  f.advance(11000);
  await assert.rejects(f.prepare(normal,second),expected(409));
  finish(response()); await pending;
  await assert.rejects(f.prepare(normal,second),expected(429));
  f.advance(10001);await f.prepare(normal,second);
  assert.equal(f.calls.length,1);
});

test("free preview and paid preview share rate budget; preflight does not consume budget",async()=>{
  const f=fixture();
  await f.R["POST /api/fun/voices/preview"](null,{id},owner);
  await assert.rejects(f.prepare(),expected(429));f.advance(10001);
  for(let i=0;i<35;i++) await f.prepare();
  for(let i=0;i<29;i++){await f.confirm(await f.prepare());f.advance(10001);}
  await assert.rejects(f.prepare(normal,second),expected(429));
  assert.equal(f.calls.length,30);
});

test("malformed/oversize, timeout and upstream errors never cause retries, fallback, audio cache or leaks",async()=>{
  for(const fish of [
    ()=>{throw new Error("secret");},
    ()=>response("invalid"),
    ()=>response(audio(),{"content-length":"2000000"}),
    ()=>response(Buffer.alloc(1048577)),
    ()=>response(audio(),{"content-type":"text/html"}),
    ()=>new Response("error",{status:503}),
  ]) {
    const f=fixture();f.setFish(fish);
    const req=await f.prepare(normal);
    await assert.rejects(f.confirm(req),e=>e.http===502 && /可能已计费/.test(e.message) && !e.message.includes("secret"));
    await assert.rejects(f.confirm(req),expected(409));
    await assert.rejects(f.prepare(),expected(429));
    assert.equal(f.calls.length,1);assert.equal(f.calls[0].model,"drama-3");assert.equal(f.writes,0);
  }
});

test("missing key cannot dispatch or consume a second try",async()=>{
  const f=fixture();
  const req=await f.prepare();
  delete f.env.FISH_API_KEY;
  await assert.rejects(f.confirm(req),e=>e.http===503&&e.code==="voice_preview_key_missing"&&/未提交合成/.test(e.message));
  await assert.rejects(f.confirm(req),expected(409));
  await assert.rejects(f.prepare(),expected(503));
  f.env.FISH_API_KEY=" ";
  await assert.rejects(f.prepare(),expected(503));
  assert.equal(f.calls.length,0);
});

const readRoutes = async f => (await f.R["GET /api/fun/voices"]()).previewRoutes;

test("web previews require their own exact opt-in even when QQ and calls are already paid", async () => {
  for (const flag of [undefined, "", "0", "on", "true", "1 ", "yes"]) {
    const f = fixture();
    f.env.HS_VOICE_PREVIEW_ALLOW_PAID = flag;
    f.env.HS_QQ_TTS_ALLOW_PAID = "1";
    const routes = await readRoutes(f);
    assert.equal(routes.dailyPaid, false);
    assert.equal(routes.normalPaid, false);
    assert.equal(routes.dailyModel, daily.model);
    assert.equal(routes.normalModel, normal.model);
    for (const spec of [daily, normal]) await assert.rejects(f.prepare(spec), expected(409));
    assert.equal(f.calls.length, 0);
  }
});

test("fresh installations remain free, while opt-in and selection are independent per route", async () => {
  const f = fixture();
  delete f.env.HS_CALL_TTS_MODEL;
  delete f.env.HS_VOICE_PREVIEW_ALLOW_PAID;
  delete f.state.provider;
  delete f.state.fish;
  const defaults = await readRoutes(f);
  assert.deepEqual(structuredClone(defaults), {
    source: "default", dailyModel: "s3-pro-free", normalModel: "s3-pro-free", previewModel: "s3-pro-free",
    dailyPaid: false, normalPaid: false, referenceId: null, sample,
  });
  f.env.HS_VOICE_PREVIEW_ALLOW_PAID = "1";
  f.state.fish = { referenceId: id };
  for (const spec of [daily, normal]) await assert.rejects(f.prepare(spec), expected(409));
  f.env.HS_CALL_TTS_MODEL = "drama-3";
  await assert.rejects(f.prepare(daily), expected(409));
  const t = await f.prepare(normal);
  f.env.HS_CALL_TTS_MODEL = "s3-pro-free";
  await assert.rejects(f.confirm(t), expected(409));
  await assert.rejects(f.prepare(normal), expected(409));
  f.env.HS_CALL_TTS_MODEL = "other-model";
  assert.equal((await readRoutes(f)).normalModel, null);
  await assert.rejects(f.prepare(normal), expected(409));
  f.state.fish.model = "s3-pro";
  await assert.rejects(f.prepare(daily), expected(409));
  f.state.provider = "fish";
  await assert.rejects(f.prepare(daily), expected(409));
  f.state.fish.fallback = "none";
  await f.prepare(daily);
  assert.equal((await readRoutes(f)).normalPaid, false);
  assert.equal(f.calls.length, 0);
  assert.equal(f.writes, 0);
});

test("permission and saved configuration are rechecked after issuing a ticket", async () => {
  for (const spec of [daily, normal]) {
    for (const update of [
      f => delete f.env.HS_VOICE_PREVIEW_ALLOW_PAID,
      f => { f.state.provider = "other"; },
      f => { f.state.fish.fallback = "other"; },
      f => { f.state.fish.referenceId = ""; },
      f => { f.state.fish = []; },
    ]) {
      const f = fixture(), request = await f.prepare(spec);
      update(f);
      await assert.rejects(f.confirm(request), expected(409));
      assert.equal(f.calls.length, 0);
      assert.equal(f.writes, 0);
    }
  }
  const f = fixture();
  f.state.fish = [];
  assert.equal(await readRoutes(f), null);
  await f.R["POST /api/fun/voices/preview"](null, { id }, owner);
  assert.deepEqual(f.calls.map(c => c.model), ["s3-pro-free"]);
});

test("voice changes apply to the next preview, never to a pending confirmation", async () => {
  const f = fixture(), pending = await f.prepare(normal);
  const saved = await f.R["POST /api/fun/voice-tts/set"](null,
    { params: { fish: { referenceId: other } }, confirm: true }, owner);
  assert.equal(saved.previewRoutes.referenceId, other);
  assert.equal((await readRoutes(f)).referenceId, other);
  await assert.rejects(f.confirm(pending), expected(409));
  await f.confirm(await f.prepare({ ...normal, referenceId: other }));
  assert.deepEqual(f.calls.map(c => [c.model, c.body.reference_id]), [["drama-3", other]]);
  assert.equal(f.state.fish.model, "s3-pro");
  assert.equal(f.state.fish.fallback, "none");
  assert.equal(f.writes, 1);
});

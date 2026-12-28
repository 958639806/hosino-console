import {test} from "node:test";
import vm from "node:vm";
import {DatabaseSync} from "node:sqlite";
import {Readable} from "node:stream";
import {makeSameOrigin} from "../five-features.mjs";
import {createCompanionService} from "../companion-service.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {createWeeklyLetters} from "../weekly-letter.mjs";
import {createNookService} from "../nook-state.mjs";
import {listOpinions,TOPICS} from "../conversation-opinions.mjs";

const stamp=Date.parse("2026-12-27T15:59:59.000Z");
const when=days=>stamp-86_400_000*days;
const photoID="11111111-2222-4333-8444-555555555555";
function fixture() {
  const temp=fs.mkdtempSync(path.join(tmpdir(),"hosino-weekly-test-"));
  const file=path.join(temp,"nook-letters.json");
  let turn=0, now=stamp;
  const room=createNookService({file:path.join(temp,"nook.json"),now:()=>now});
  for (const [days,action] of [[8,"feed"],[6,"pet"],[5,"read"],[3,"play"],[0,"feed"]]) {
    now=when(days);
    room.action({action});
  }
  room.action({action:"note",note:"手写纸条不入信"});
  const ev=(days,stance=1)=>({at:when(days),stance,why:"plain",turnId:(++turn).toString(16).padStart(64,"0")});
  const state={books:[ev(5),ev(3),ev(1)],tea:[ev(2)],rain:[ev(10),ev(9),ev(4)],music:[ev(5),ev(4),ev(2,-1)]};
  const sample={
    room,diary:room.get().diary,
    photos:[{id:photoID,createdAt:when(2),caption:"模拟图片素材",favorite:true,scene:"night",outfit:"cozy",shot:"close",prompt:"拍照备注永不复制"},
      {id:"aaaa1111-2222-4333-8444-555555555555",createdAt:when(2),caption:"没有收藏的照片",favorite:false}],
    opinions:{enabled:true,paused:[],reason:null,installed:true,lab:true,privateEnabled:true,topics:TOPICS,items:listOpinions(state,stamp)},
    fetchPhotos(){return sample.photos},
    clock:stamp
  };
  const svc=createWeeklyLetters({file,diary:()=>sample.diary,photos:()=>sample.fetchPhotos(),opinions:()=>sample.opinions,now:()=>sample.clock});
  const get=(q="")=>svc.get({},new URLSearchParams(q));
  const change=async b=>svc.change({},b);
  const save=(snapshot,rows=snapshot.items)=>change({action:"save",week:snapshot.week,revision:snapshot.revision,refs:rows.map(x=>x.ref)});
  const closable=()=>{for(const name of fs.readdirSync(temp))fs.unlinkSync(path.join(temp,name));fs.rmdirSync(temp)};
  return {temp,file,sample,svc,get,change,save,close:closable};
}


const run=(name,fn)=>test(name,async t=>{ const f=fixture();t.after(f.close);await fn(f) });
run("UTC+8 Monday, cross-year and midnight use the server clock", async ({get,sample})=>{
  const a=await get();
  assert.equal(a.week,"2026-12-21");assert.equal(a.end,"2026-12-27");
  sample.clock=stamp+1000;
  const b=await get();
  assert.equal(b.week,"2026-12-28");assert.equal(b.end,"2027-01-03");assert.equal(b.items.length,0);
  for (const invalid of ["week=2026-12-27","week=2027-01-04","week=2026-02-30","week=2026-12-15","week=..","week=2026-12-21&week=2026-12-14","edit=0","source=qq"])
    await assert.rejects(async()=>get(invalid),{http:400});
});
run("only actual diaries, favorite photos and the formation date of stable opinions",async({get,sample,file})=>{
  const a=await get();assert.deepEqual(a.selected,[]);assert.equal(a.savedAt,null);assert(!fs.existsSync(file));
  assert.equal(a.items.filter(x=>x.kind==="diary").length,4);
  assert.deepEqual(a.items.filter(x=>x.kind==="photo").map(x=>x.id),[photoID]);
  assert.deepEqual(a.items.filter(x=>x.kind==="opinion").map(x=>[x.id,x.date,x.title]),[["books","2026-12-24","我喜欢阅读"]]);
  for (const forbidden of ["手写纸条不入信","拍照备注永不复制","没有收藏的照片","evidence","turnId","stance","note","reason","prompt"])
    assert(!JSON.stringify(a).includes(forbidden));
  const last=await get("week=2026-12-14");
  assert.deepEqual(last.items.filter(x=>x.kind==="opinion").map(x=>x.id),["rain"]);
  sample.opinions.paused=["books"];assert(!(await get()).items.some(x=>x.kind==="opinion"));
  sample.opinions.paused=[];sample.opinions.reason="optOut";assert(!(await get()).items.some(x=>x.kind==="opinion"));
});
run("a saved letter persists fingerprints only and hides unselected candidates by default",async({get,save,file})=>{
  const a=await get(), rows=a.items.filter(x=>x.kind!=="diary" || x.date==="2026-12-27");
  const b=await save(a,rows);
  assert.equal(b.items.length,3);assert.deepEqual(b.selected,rows.map(x=>x.ref));
  assert.deepEqual((await get()).items,b.items);
  assert.equal((await get("edit=1")).items.length,a.items.length);
  const text=fs.readFileSync(file,"utf8");
  assert.deepEqual(JSON.parse(text),{v:1,revision:1,weeks:{[a.week]:{at:stamp,refs:b.selected}}});
  assert(!text.includes("books") && !text.includes(photoID) && !text.includes("小鱼干"));
  const prev=await get("week=2026-12-14");await save(prev);
  assert.deepEqual((await get()).archive,[a.week,prev.week]);
});
run("no stale source is copied back or silently replaced",async({get,save,sample})=>{
  const a=await get();await save(a);
  sample.diary[0].text="当日更新后的日记正文";sample.diary.splice(1,1);
  sample.photos[0].favorite=false;sample.opinions.items=[];
  const b=await get();assert.equal(b.missing,4);assert.equal(b.items.length,2);
  assert(!JSON.stringify(b).includes("当日更新后的日记正文"));assert(!JSON.stringify(b).includes(photoID));
  const c=await get("edit=1");assert(c.items.some(x=>x.text==="当日更新后的日记正文"));
  assert.equal(c.selected.length,2);
  sample.diary=[];sample.photos=[];
  assert.equal((await get()).items.length,0);
  await assert.rejects(save(c),{http:409});
});
run("forged content, duplicates, invalid refs, cross-week refs and stale revisions are blocked",async({get,save,change,file})=>{
  const a=await get(), earlier=await get("week=2026-12-14"), key=a.items[0].ref;
  const base={action:"save",week:a.week,revision:a.revision,refs:[key]};
  for (const bad of [{refs:[]},{revision:-1},{refs:[key,key]},{refs:Array(25).fill("a".repeat(64))},{refs:["../file"]},{refs:["qq"]},{text:"手动附带正文"},{model:"paid"},{action:"send"},{week:null}])
    await assert.rejects(change({...base,...bad}),{http:400});
  await assert.rejects(save(a,earlier.items),{http:409});
  assert(!fs.existsSync(file));
  await save(a);await assert.rejects(change(base),{http:409});
});
run("simultaneous writes do not lose an update",async({get,save})=>{
  const a=await get();
  const writes=await Promise.allSettled([save(a,a.items.slice(0,1)),save(a,a.items.slice(1,3))]);
  assert.equal(writes.filter(x=>x.status==="fulfilled").length,1);assert.equal(writes.find(x=>x.status==="rejected").reason.http,409);
  assert.equal((await get()).revision,1);
});
run("removal is confirmed, scoped to the week, and works through source outages",async({get,save,change,sample})=>{
  const b=await save(await get());
  const other=await save(await get("week=2026-12-14"));
  sample.fetchPhotos=()=>{throw new Error("private internal path")};
  const c=await get();assert.deepEqual(c.unavailable,["photo"]);assert(!JSON.stringify(c).includes("private internal path"));
  await assert.rejects(save(c),{http:503});
  const remove={action:"remove",week:b.week,revision:other.revision};
  await assert.rejects(change(remove),{http:400});
  await assert.rejects(change({...remove,confirm:false}),{http:400});
  assert.deepEqual(await change({...remove,confirm:true}),{removed:true});
  assert.deepEqual((await get()).archive,[other.week]);assert.equal(sample.photos[0].favorite,true);
});
run("album ownership errors propagate and corrupted mailbox is never replaced",async({get,save,sample,file})=>{
  const a=await get();
  sample.fetchPhotos=()=>{throw Object.assign(new Error("expired"),{http:401})};
  await assert.rejects(get(),{http:401});await assert.rejects(save(a),{http:401});
  sample.fetchPhotos=()=>[];
  fs.writeFileSync(file,"not JSON");
  await assert.rejects(get(),{http:503});await assert.rejects(save(a),{http:503});
  assert.equal(fs.readFileSync(file,"utf8"),"not JSON");
});

// Exercise the weekly router, cookie check, CSRF guards, body reader, W, JSON
// sender and real album read in process. No listener, startup or production data.
test("weekly route authenticates owners, honors quiet writes, and reads SQLite favorites on GET and POST",async t=>{
  const src=fs.readFileSync(new URL("../server.mjs",import.meta.url),"utf8").replaceAll("\r\n","\n");
  const take=(a,b)=>{
    const from=src.indexOf(a),until=src.indexOf(b,from);
    assert(from!==-1 && until>from,a);
    return src.slice(from,until);
  };
  const f=fixture(), folder=path.join(f.temp,"role-selfie"), file=path.join(folder,"album.sqlite");
  fs.mkdirSync(folder,{mode:0o700});
  const db=new DatabaseSync(file);
  t.after(()=>{db.close();fs.unlinkSync(file);fs.rmdirSync(folder);f.close()});
  db.exec("CREATE TABLE album(id TEXT, createdAt INTEGER, scene TEXT, outfit TEXT, shot TEXT, caption TEXT, favorite INTEGER, state TEXT)");
  db.prepare("INSERT INTO album VALUES(?,?,'night','cozy','close','测试图',1,'done')").run(photoID,stamp);
  let quiet=false, afterAlbum=()=>{};
  const makeCompanion=opts=>{
    const service=createCompanionService(opts);
    return {handle:async (...args)=>{
      const result=await service.handle(...args);
      afterAlbum();
      return result;
    }};
  };
  const log=[],sid="c".repeat(64);
  const scope={
    Buffer,URL,DATA:f.temp,path,
    httpErr:(http,message)=>Object.assign(new Error(message),{http}),
    sessions:new Map([[sid,Date.now()+1000*60]]),
    sameOrigin:makeSameOrigin({allowed:["http://fixture.invalid"]}),
    nook:f.sample.room,opinions:{view:()=>f.sample.opinions},
    createWeeklyLetters:opts=>createWeeklyLetters({...opts,now:()=>stamp}),
    createCompanionService:makeCompanion,
    modelAuthRoute:()=>null,redactText:v=>v,dropCache:()=>{},
    quietGuard:()=>{if(quiet)throw Object.assign(new Error("quiet"),{http:423})},
    opLog:(req,ep,target,ok)=>log.push({ep,target,ok}),
  };
  const handler=vm.runInNewContext(`
    ${take("const cookieSid =","setInterval(() =>")}
    ${take("const W = (ep,","const qi =")}
    ${take("function send(res, code,","const MIME =")}
    ${take("const body = req =>","const companion = createCompanionService(")}
    const companion=createCompanionService({data:DATA,workspace:DATA,isOwner:authed,env:{},subscription:{},callFactory:()=>({})});
    ${take("const weeklyLetters = createWeeklyLetters(","// These features share the owner session.")}
    const R={${take('  "GET /api/nook/letters"','  "GET /api/nook":')}};
    (${take("const webServer = http.createServer(",").listen(PORT,").split("http.createServer(")[1]})
  `,scope);
  const call=async(payload,custom={})=>{
    const req=Readable.from(payload?[JSON.stringify(payload)]:[]);
    Object.assign(req,{url:"/api/nook/letters",method:payload?"POST":"GET",headers:{cookie:"hs_sid="+sid,"x-hs":"1",origin:"http://fixture.invalid",...custom}});
    const result={};await handler(req,{writeHead:(code,h)=>Object.assign(result,{code,h}),end:text=>result.json=JSON.parse(text)});
    assert.equal(result.h["cache-control"],"no-store");return result;
  };
  assert.equal((await call(null,{cookie:""})).code,401);
  assert.equal((await call({},{cookie:""})).code,401);
  assert.equal((await call({},{"x-hs":""})).code,403);
  assert.equal((await call({},{origin:"http://another.invalid"})).code,403);
  const a=await call();assert.equal(a.code,200);assert.deepEqual(a.json.unavailable,[]);
  const photo=a.json.items.find(x=>x.kind==="photo");assert.equal(photo.id,photoID);
  const payload={action:"save",week:a.json.week,revision:a.json.revision,refs:[photo.ref]};
  quiet=true;assert.equal((await call(payload)).code,423);assert.equal((await call()).code,200);
  assert(!fs.existsSync(f.file));
  quiet=false;
  const saved=await call(payload);assert.equal(saved.code,200);assert.deepEqual(saved.json.items,[photo]);
  assert.deepEqual(log,[{ep:"nook.letters",target:"nook",ok:false},{ep:"nook.letters",target:"nook",ok:true}]);
  // The album read is asynchronous. Session revocation or quiet time may
  // occur after entry but before a write. Neither should change the mailbox.
  const before=fs.readFileSync(f.file,"utf8"), update={...payload,revision:saved.json.revision};
  afterAlbum=()=>{quiet=true;};
  assert.equal((await call(update)).code,423);
  quiet=false;
  afterAlbum=()=>scope.sessions.delete(sid);
  assert.equal((await call(update)).code,401);
  assert.equal(fs.readFileSync(f.file,"utf8"),before);
  scope.sessions.set(sid,Date.now()+60_000);
  assert.equal((await call()).code,401);
  scope.sessions.set(sid,Date.now()+60_000);
  afterAlbum=()=>{};
  db.exec("UPDATE album SET favorite=0");
  const hidden=await call();assert.equal(hidden.json.missing,1);assert.deepEqual(hidden.json.items,[]);
  assert(!JSON.stringify(hidden.json).includes(photoID));
});

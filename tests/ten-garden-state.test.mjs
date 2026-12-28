import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { createNookService } from "../nook-state.mjs";

const DAY = 86_400_000;
const daily = {action:"play", daily:true};
const water = {action:"water"};
const deco = (slot, value) => ({action:"decorate", slot, value});
function gardenFixture(t, start = "2026-12-28T15:04:03+08:00") {
  const root = fs.mkdtempSync(path.join(tmpdir(), "nook-garden-"));
  const file = path.join(root, "nook.json");
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)),fs.realpathSync(tmpdir()));
    assert.match(path.basename(root),/^nook-garden-[A-Za-z0-9]+$/);
    fs.rmSync(file,{force:true});
    fs.rmdirSync(root);
  });
  let clock = Date.parse(start);
  const create = () => createNookService({file,now:()=>clock});
  const {get,action} = create();
  const post = (body, {revision,date}=get())=>action({...body,confirm:true,revision,date});
  return {root,file, get, action, post, next:(ms=DAY)=>{clock+=ms;}, reopen:create,
    bytes:()=>fs.readFileSync(file,"utf8"), replace:s=>fs.writeFileSync(file,JSON.stringify(s))};
}

test("garden extends v1 only on successful writes, leaves diary history, notes and outfit intact", t => {
  const f=gardenFixture(t);
  assert.deepEqual(f.get().garden,{points:0,progress:0,blooms:0,species:"peach",watered:false,bonded:false,
    rug:"rose",weather:"clear",pin:"none"});
  assert.equal(fs.existsSync(f.file),false);
  f.action({action:"note",note:"小窝的纸条"});
  f.action({action:"lamp",lamp:true});
  f.action({action:"outfit",outfit:"blue"});
  f.next();
  f.action({action:"note",note:"第二页"});
  f.action({action:"sleep"});
  const old=JSON.parse(f.bytes()); delete old.garden; f.replace(old);
  const frozen=f.bytes(), before=f.get();
  assert.equal(f.bytes(),frozen);
  assert.deepEqual(f.action({action:"visit"}),before);
  assert.equal(f.bytes(),frozen);
  const after=f.post(water);
  assert.equal(after.revision,before.revision + 1);
  assert.deepEqual(after.garden,{...before.garden,points:1,progress:1,watered:true});
  assert.deepEqual(after.achievements.map(x=>x.id),["visit","pet","feed","play","read","outfit","note","streak","night"]);
  assert.equal(after.gardenAchievements.find(x=>x.id==="water").unlocked,true);
  assert.deepEqual(f.reopen().get(),after);
  for(const k of ["diary","today","history","lamp","outfit","sleeping","stats"]) assert.deepEqual(after[k],before[k],k);
  assert.equal(after.diary[1].note,"小窝的纸条");
  assert.deepEqual(fs.readdirSync(f.root),["nook.json"]);
  if (process.platform !== "win32") assert.equal(fs.statSync(f.file).mode & 0o777,0o600);
});

test("a single owner may have concurrent tabs; stale and duplicate care never pay twice", async t=>{
  const f=gardenFixture(t), start=f.action({action:"visit"});
  const tabs=Array.from({length:24},()=>f.reopen());
  const results=await Promise.allSettled(tabs.map(async svc=>svc.action({
    ...water,revision:start.revision,date:start.date,confirm:true})));
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(results.filter(r=>r.reason?.http===409).length,23);
  const one=f.bytes();
  assert.throws(()=>f.post(water),{http:409});
  assert.throws(()=>f.post(daily,start),{http:409});
  assert.equal(f.bytes(),one);
  const both=f.post(daily);
  assert.equal(both.garden.points,2);
  assert.equal(both.today.play,1);
  assert.throws(()=>f.post(daily),{http:409});
  for(const action of ["pet","read","play","feed","sleep","wake","visit"]) f.action({action});
  const again=f.get();
  assert.equal(again.garden.points,2);
  assert.equal(again.today.play,2);
  const stale=again;
  const changed=f.post(deco("rug","mint"));
  assert.throws(()=>f.post(deco("rug","rose"),stale),{http:409});
  assert.deepEqual(f.reopen().get(),changed);
  assert.deepEqual(f.post(deco("rug","mint")),changed);
});

test("Singapore midnight, missed dates and backwards clock cannot award phantom days", t=>{
  const f=gardenFixture(t,"2026-12-31T23:59:59.500+08:00");
  f.post(water); const yesterday=f.action({action:"read"});
  const old=f.bytes();
  f.next(500);
  const today=f.get();
  assert.equal(today.date,"2027-01-01");
  assert.equal(today.garden.watered,false);
  assert.equal(today.garden.bonded,false);
  assert.equal(today.garden.points,2);
  assert.equal(today.stats.visits,1);
  assert.throws(()=>f.post(water,yesterday),{http:409});
  assert.equal(f.bytes(),old);
  f.post(water);
  f.next(DAY*50);
  assert.equal(f.get().garden.points,3);
  assert.equal(f.get().stats.visits,2);
  const after=f.action({action:"feed"});
  assert.equal(after.garden.points,4);
  assert.equal(after.stats.streak,1);
  assert.equal(after.stats.visits,3);
  f.next(-DAY);
  const frozen=f.bytes();
  assert.throws(()=>f.post(water),{http:409});
  assert.equal(f.bytes(),frozen);
});

test("three flowering cycles unlock real decor; missing a month keeps a bloom and pin", t=>{
  const f=gardenFixture(t);
  assert.throws(()=>f.post(deco("rug","mint")),{http:409});
  for (let i=0;i<12;i++){
    if (i) f.next();
    const before=f.get();
    const species=["peach","honey","moon"][Math.floor(i/4)];
    assert.throws(()=>f.post(deco("pin",species)),{http:409});
    const first=f.post(water);
    assert.equal(first.garden.progress,1+(i%4)*2);
    assert.equal(first.garden.species,species);
    assert.equal(first.garden.points,before.garden.points+1);
    const full=f.action({action:["pet","play","feed","read"][i%4]});
    assert.equal(full.garden.progress,2+(i%4)*2);
    assert.equal(full.garden.blooms,Math.floor((i+1)/4));
    if (i===0) f.post(deco("rug","mint"));
    if (i<3) assert.throws(()=>f.post(deco("rug","night")),{http:409});
    if (i%4===3) assert.equal(f.post(deco("pin",species)).garden.pin,species);
  }
  f.post(deco("rug","night"));
  f.action({action:"outfit",outfit:"mint"});
  for(const weather of ["clear","petals","rain","snow"]){
    const after=f.post(deco("weather",weather));
    assert.equal(after.garden.weather,weather);
    assert.deepEqual(f.reopen().get(),after);
  }
  f.next(30*DAY);
  const visited=f.action({action:"visit"});
  assert.equal(visited.stats.streak,1);
  assert.equal(visited.garden.progress,8);
  assert.equal(visited.garden.species,"moon");
  assert.equal(visited.garden.pin,"moon");
  assert.equal(visited.garden.rug,"night");
  assert.equal(visited.garden.weather,"snow");
  assert.equal(visited.outfit,"mint");
  assert.equal(visited.gardenAchievements.filter(a=>["water","bloom","bouquet"].includes(a.id)&&a.unlocked).length,3);
  const next=f.post(daily);
  assert.equal(next.garden.progress,1);
  assert.equal(next.garden.species,"peach");
  assert.equal(next.garden.points,25);
  assert.equal(next.garden.blooms,3);
  assert.equal(next.garden.pin,"moon");
});

test("malformed, unauthorized, unknown and forged inputs fail without altering saved data", t=>{
  const f=gardenFixture(t);
  const {date,revision}=f.action({action:"visit"});
  const cmd={...water,confirm:true,date,revision};
  const frozen=f.bytes();
  for(const bad of [
    {confirm:undefined},{confirm:1},{date:"2026-02-31"},{date:undefined},{revision:-1},
    {revision:"0"},{revision:null},{action:"__proto__"}, {daily:true}, {action:"play",daily:1},
    deco("constructor","prototype"),deco("__proto__","prototype"),deco("rug","__proto__"),
    deco("rug",["night"]),deco("rug","forged"),deco("weather","<script>"),deco(null,"rose")
  ]) assert.throws(()=>f.action({...cmd,...bad}),{http:400});
  for(const cmd of [deco("pin","moon"),deco("rug","night")]) assert.throws(()=>f.post(cmd),{http:409});
  assert.equal(f.bytes(),frozen);
  const ok=JSON.parse(frozen);
  for(const bad of [null,{},[],{...ok.garden,points:90,pin:"moon"},{...ok.garden,waters:-1},
    {...ok.garden,waters:1,waterDate:"2026-02-30"},{...ok.garden,waterDate:date},
    {...ok.garden,waterDate:"2046-02-21",waters:1},{...ok.garden,weather:"unknown"},{...ok.garden,version:2}]){
    f.replace({...ok,garden:bad}); const held=f.bytes();
    assert.throws(()=>f.reopen().get(),{http:503});
    assert.throws(()=>f.action({action:"play"}),{http:503});
    assert.equal(f.bytes(),held);
  }
});

test("growth and accessories survive 90-entry journal pruning without growing the archive shape",t=>{
  const f=gardenFixture(t);
  for(let i=0;i<103;i++){f.post(water);f.action({action:"pet"});f.next();}
  const result=f.reopen().get();
  assert.equal(result.diary.length,90);
  assert.equal(result.garden.points,206);
  assert.equal(result.garden.blooms,25);
  assert.ok(JSON.stringify(JSON.parse(f.bytes()).garden).length < 230);
  assert.equal(result.garden.progress,6);
});

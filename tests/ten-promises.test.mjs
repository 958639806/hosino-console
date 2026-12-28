import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPromiseBook } from "../promise-book.mjs";

const owner = Symbol("owner");
const when = "2028-02-29T00:10";
const at = s=>Date.parse(s+":00+08:00");
const text = {title:"和星野看海",note:"留一张纪念照。",when,leadMinutes:30};
const compact = new URLSearchParams("summary=1");
const status = n=>e=>e.status===n && e.http===n && !e.message.includes(text.title);
const body = (revision,action,fields={})=>({confirm:true,action,revision,...fields});
function setup(t) {
  const tmp=fs.realpathSync(os.tmpdir());
  const dir=fs.mkdtempSync(path.join(tmp,"ten-promises-"));
  const file=path.join(dir,"book.json");
  t.after(()=>{
    assert.equal(path.dirname(fs.realpathSync(dir)),tmp);
    assert.match(path.basename(dir),/^ten-promises-[A-Za-z0-9]+$/);
    for (const name of fs.readdirSync(dir)) {
      const entry=path.join(dir,name);
      if (fs.lstatSync(entry).isDirectory()) fs.rmdirSync(entry);
      else fs.unlinkSync(entry);
    }
    fs.rmdirSync(dir);
  });
  let clock=at("2028-02-28T23:30");
  const factory=()=>createPromiseBook({file,now:()=>clock,assertCurrent(req){return req===owner;}});
  const instance=factory();
  const get=q=>instance.get(owner,q);
  const act=(action,fields,rev=get().revision)=>instance.change(owner,body(rev,action,fields));
  return {instance,get,act,file,dir,factory,set(s){clock=typeof s==="string"?at(s):s;}};
}

test("owner-only reads, explicit writes and summary projection never expose private fields",t=>{
  const {instance,get,file,dir,act}=setup(t);
  assert.throws(()=>instance.get({},compact),status(401));
  assert.throws(()=>instance.change(null,body(0,"add",text)),status(401));
  assert.throws(()=>instance.change(owner,{...body(0,"add",text),confirm:false}),status(400));
  assert.throws(()=>instance.change(owner,{...body(0,"add",text),revision:"0"}),status(400));
  assert.throws(()=>instance.change(owner,{...body(0,"add",text),channel:"qq"}),status(400));
  assert.throws(()=>get(new URLSearchParams("summary=0")),status(400));
  assert.throws(()=>get(new URLSearchParams("summary=1&summary=1")),status(400));
  assert.equal(get().revision,0);
  assert.deepEqual(fs.readdirSync(dir),[]);
  const saved=act("add",text);
  const one=saved.items[0], mini=get(compact);
  assert.equal(mini.items,undefined);
  assert.deepEqual({...mini,items:saved.items},saved);
  for (const s of [one.id,text.title,text.note]) assert(!JSON.stringify(mini).includes(s));
  assert.deepEqual(fs.readdirSync(dir),["book.json"]);
  if(process.platform!=="win32") assert.equal(fs.statSync(file).mode&0o777,0o600);
});

test("lead reminder, leap day and due time use the UTC+8 calendar independent of process timezone",t=>{
  const {act,set,get}=setup(t);
  const first=act("add",text);
  assert.equal(first.items[0].dueAt,Date.parse("2028-02-28T16:10:00Z"));
  assert.equal(first.nextChangeAt,at("2028-02-28T23:40"));
  assert.equal(first.items[0].badge,"later");
  set(first.nextChangeAt-1);
  assert.equal(get().summary.alert,0);
  set(first.nextChangeAt);
  assert.equal(get().summary.lead,1);
  assert.equal(get().summary.today,0);
  assert.equal(get().items[0].badge,"lead");
  assert.equal(get().nextChangeAt,at("2028-02-29T00:00"));
  set("2028-02-29T00:00");
  assert.equal(get().today,"2028-02-29");
  assert.equal(get().summary.today,1);
  assert.equal(get().nextChangeAt,at(when));
  set(when);
  assert.equal(get().summary.due,1);
  assert.equal(get().summary.lead,0);
  assert.equal(get().items[0].badge,"due");
  set("2028-03-01T00:00");
  assert.equal(get().summary.today,0);
  assert.equal(get().summary.overdue,1);
  assert.equal(get().items[0].badge,"overdue");
  assert.equal(get().revision,1);
});

test("snoozing preserves the event and survives reload; moving the appointment resets snooze",t=>{
  const {act,set,get,factory}=setup(t);
  const {id}=act("add",text).items[0];
  assert.throws(()=>act("snooze",{id,minutes:10}),status(400));
  set("2028-02-28T23:45");
  assert.throws(()=>act("snooze",{id,minutes:0}),status(400));
  const after=act("snooze",{id,minutes:60});
  assert.deepEqual(factory().get(owner),after);
  assert.equal(after.summary.alert,0);
  assert.equal(after.items[0].badge,"snoozed");
  assert.equal(after.summary.nextAt,at("2028-02-29T00:45"));
  set("2028-02-29T00:20");
  assert.equal(get().summary.alert,0);
  assert.equal(get().items[0].when,when);
  act("edit",{id,...text,title:"小海湾"});
  assert.equal(get().items[0].badge,"snoozed");
  set("2028-02-29T00:45");
  assert.equal(get().summary.alert,1);
  assert.equal(get().items[0].snoozedUntil,null);
  act("snooze",{id,minutes:10});
  assert.equal(act("resume",{id}).summary.due,1);
  act("snooze",{id,minutes:1440});
  const moved=act("edit",{id,...text,when:"2028-02-29T01:00",leadMinutes:0});
  assert.equal(moved.items[0].snoozedUntil,null);
  assert.equal(moved.items[0].badge,"today");
  assert.equal(moved.nextChangeAt,at("2028-02-29T01:00"));
  assert.deepEqual(factory().get(owner).items,moved.items);
});

test("completion, withdrawal, reopen and permanent removal are discrete owner actions",t=>{
  const {act,get,set,factory}=setup(t);
  const {id}=act("add",text).items[0];
  set(when);
  assert.throws(()=>act("delete",{id}),status(400));
  assert.equal(act("done",{id}).summary.done,1);
  assert.equal(get(compact).summary.alert,0);
  assert.equal(get(compact).summary.today,0);
  assert.throws(()=>act("cancel",{id}),status(409));
  assert.throws(()=>act("edit",{id,...text}),status(409));
  assert.equal(act("reopen",{id}).summary.alert,1);
  assert.equal(act("cancel",{id}).summary.cancelled,1);
  assert.equal(factory().get(owner).items[0].badge,"cancelled");
  assert.equal(act("reopen",{id}).summary.pending,1);
  act("done",{id});
  const cleared=act("delete",{id});
  assert.deepEqual(cleared.items,[]);
  assert.equal(factory().get(owner).revision,7);
  assert.throws(()=>act("done",{id}),status(409));
});

test("parallel tabs cannot overwrite a stale revision, including delayed retries and a second service instance",async t=>{
  const {instance,get,factory}=setup(t);
  const contender=factory();
  const results=await Promise.allSettled([instance,contender].map((srv,i)=>Promise.resolve().then(
    ()=>srv.change(owner,body(0,"add",{...text,title:text.title+i})))));
  assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(results.find(x=>x.status==="rejected").reason.status,409);
  assert.equal(get().items.length,1);
  const {id}=get().items[0];
  instance.change(owner,body(1,"edit",{...text,id,title:"晚上一起看海"}));
  assert.throws(()=>contender.change(owner,body(1,"done",{id})),status(409));
  assert.equal(contender.get(owner).items[0].title,"晚上一起看海");
  assert.equal(get().summary.pending,1);
});

test("authorization is rechecked before persistence, including quiet window restrictions",t=>{
  const {file}=setup(t);
  let calls=0;
  const service=createPromiseBook({file,assertCurrent(_,write){
    assert(write);
    if (++calls===2) throw Object.assign(new Error("quiet"),{http:423});
  }});
  assert.throws(()=>service.change(owner,body(0,"add",text)),{http:423});
  assert.equal(fs.existsSync(file),false);
});

test("invalid times, malformed titles, unsupported commands and unknown properties cannot create data",t=>{
  const {get,act,dir}=setup(t);
  for (const when of ["2027-02-29T00:10","2028-02-29T24:00","2029-14-17T00:00","2100-02-29T03:01","2028-02-29T10:00Z","1999-12-31T14:12","2200-01-01T00:00",null,4])
    assert.throws(()=>act("add",{...text,when}),status(400));
  for (const title of [" ","a\nb","\u200b","\u202eabc","一".repeat(65),"\ud800",true])
    assert.throws(()=>act("add",{...text,title}),status(400));
  for (const extra of [{note:"a".repeat(241)},{note:null},{leadMinutes:"30"},{leadMinutes:5},{source:"qq"}])
    assert.throws(()=>act("add",{...text,...extra}),status(400));
  assert.throws(()=>act("do-something",{id:"x"}),status(400));
  assert.equal(get().revision,0);
  assert.deepEqual(fs.readdirSync(dir),[]);
});

test("broken files, unexpected schema and untrusted filesystem entries fail closed",t=>{
  const {get,file,act}=setup(t);
  const saved=act("add",text);
  const raw=JSON.parse(fs.readFileSync(file,"utf8"));
  for (const bytes of ["{",JSON.stringify(saved),JSON.stringify({...raw,items:[raw.items[0],raw.items[0]]}),JSON.stringify({...raw,v:2}),"x".repeat(256*1024+1)]) {
    fs.writeFileSync(file,bytes);
    assert.throws(()=>get(),status(503));
    assert.throws(()=>act("add",text,1),status(503));
    assert.equal(fs.readFileSync(file,"utf8"),bytes);
  }
  fs.unlinkSync(file);
  fs.mkdirSync(file);
  assert.throws(()=>get(),status(503));
});

test("cap includes completed items, never drops older agreements and deletion makes space",t=>{
  const {get,file,act}=setup(t);
  const state=act("add",{...text,title:"雨".repeat(64),note:"风".repeat(240)});
  const raw=JSON.parse(fs.readFileSync(file,"utf8"));
  raw.items=Array.from({length:state.limit},()=>({...raw.items[0],id:crypto.randomUUID()}));
  fs.writeFileSync(file,JSON.stringify(raw));
  assert.throws(()=>act("add",text),status(400));
  const {id}=get().items[0];
  act("done",{id});
  assert.throws(()=>act("add",text),status(400));
  act("delete",{id});
  assert.equal(act("add",text).items.length,state.limit);
  assert.equal(get().summary.pending,state.limit);
});

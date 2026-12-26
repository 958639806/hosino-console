import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createQqAvatars,directPeer,configuredApp} from "../qq-avatar.mjs";
import os from "node:os";
import path from "node:path";
const top="1".repeat(10), A="a".repeat(32), B="b".repeat(32), C="c".repeat(32);
const group={key:"agent:main:qqbot:group:"+B,channel:"qqbot",chatType:"group"};
const user=(id=A)=>({role:"user",sender:{id}});
const direct={key:"agent:main:qqbot:direct:"+A,channel:"qqbot",chatType:"direct"};
const ok=()=>new Response(Buffer.from("89504e470d0a1a0a0000000d49484452","hex"),{headers:{"content-type":"image/png"}});
const setup=options=>createQqAvatars({resolveApp:()=>top,fetcher:async()=>ok(),...options});
test("direct peers, default account, main delivery context, malformed and ambiguous keys",()=>{
 assert.equal(directPeer(direct),A.toUpperCase());
 for(const prefix of ["default:direct:","direct:c2c:","dm:","c2c:"])assert.equal(directPeer({...direct,key:"agent:main:qqbot:"+prefix+A}),A.toUpperCase());
 assert.equal(directPeer({key:"agent:main:main",isMain:true,deliveryContext:{channel:"qqbot",to:"qqbot:c2c:"+B}}),B.toUpperCase());
 assert.equal(directPeer({...direct,deliveryContext:{channel:"qqbot",to:"qqbot:c2c:"+C}}),"");
 assert.equal(directPeer({...direct,deliveryContext:{channel:"qqbot",to:"qqbot:group:"+C}}),"");
 for(const s of [group,{...group,key:group.key+":c2c:"+A,deliveryContext:{to:"qqbot:c2c:"+A}},{...direct,channel:"other"},{...direct,accountId:"secondary"},{...direct,delivery:{context:{channel:"other"}}},{...direct,deliveryContext:{accountId:"default"},lastAccountId:"secondary"},{...direct,deliveryContext:{accountId:"secondary"}},{key:"agent:main:other:"+A}])assert.equal(directPeer(s),"");
});
test("data origin and fixed destination, opaque by-id refs and case-insensitive matching", async()=>{
 const calls=[];const svc=setup({fetcher:async (url,o)=>{calls.push({url,o});return ok()}});
 assert.equal(svc.known(A),undefined);
 for(const m of [{role:"user",content:"昵称 ("+A+")"},{role:"user",senderName:A},{role:"user",sender:{id:"abc"}},{role:"assistant",sender:{id:A}}])assert.equal(svc.sender(group,m),undefined);
 assert.equal(svc.sender({channel:"other"},user()),undefined);
 const id=svc.sender(group,user());
 assert.match(id,/^[\w-]{24}$/);assert.equal(id,svc.known(A.toUpperCase()));assert.equal(id,svc.direct(direct));assert.notEqual(id,svc.sender(group,user(B)));
 for(const r of [null,A,'invalid',B,'https://example.test'])await assert.rejects(svc.image(r),{http:404});
 assert.equal(calls.length,0);const result=await svc.image(id);assert.equal(calls.length,1);
 assert.equal(calls[0].url,"https://q.qlogo.cn/qqapp/"+top+"/"+A.toUpperCase()+"/100");
 assert.equal(calls[0].o.redirect,"error");assert.equal(calls[0].o.credentials,"omit");assert.equal(calls[0].o.headers.Authorization,undefined);
 assert.equal(result.headers["cache-control"],"private, no-store");
});
test("single-flight, bounded worker pool and load shedding",async()=>{
 let pending=0,peak=0,hits=0,go;const released=new Promise(resolve=>go=resolve);
 const svc=setup({fetcher:async()=>{hits++;pending++;peak=Math.max(peak,pending);await released;pending--;return ok()}});
 const ids=Array.from({length:29},(_,i)=>svc.sender(group,user(i.toString(16).padStart(32,'0'))));
 const work=ids.slice(0,27).map(k=>svc.image(k));
 work.push(svc.image(ids[0]),svc.image(ids[1]));
 await assert.rejects(svc.image(ids[27]),{http:429});go();await Promise.all(work);
 assert.equal(peak,3);assert.equal(hits,27);
});
test("response type, magic, redirect, oversized content-length and actual byte limit",async()=>{
 const cases=[
  ()=>new Response("unavailable",{status:503}),
  ()=>new Response("<svg/>",{headers:{"content-type":"image/svg+xml"}}),
  ()=>new Response("not a real photo",{headers:{"content-type":"image/png"}}),
  ()=>new Response(Buffer.alloc(10),{headers:{"content-type":"image/png","content-length":"200000"}}),
  ()=>new Response(Buffer.alloc(131073),{headers:{"content-type":"image/png"}}),
  ()=>new Response(null,{status:302}),
  ()=>{throw Error("LOCAL upstream exception")},
 ];
 for(const f of cases){
  let n=0;const svc=setup({fetcher:()=>{n++;return f()}});const id=svc.direct(direct);
  await assert.rejects(svc.image(id),{http:404,message:"头像暂不可用"});await assert.rejects(svc.image(id),{http:404});assert.equal(n,1);
 }
});
test("positive/negative cache expiry, application replacement invalidates references",async()=>{
 let t=100000,hits=0,app=top;const svc=setup({now:()=>t,resolveApp:()=>app,fetcher:()=>{hits++;return hits===1?new Response(null,{status:404}):ok()}});
 const id=svc.direct(direct);
 await assert.rejects(svc.image(id),{http:404});t+=46000;await svc.image(id);await svc.image(id);assert.equal(hits,2);
 t+=905000;await svc.image(id);assert.equal(hits,3);app="2".repeat(10);t+=61000;
 await assert.rejects(svc.image(id),{http:404});assert.notEqual(svc.direct(direct),id);
});
test("server configuration only consumes explicit AppID or exact QQBOT_APP_ID reference",()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),"hs-qq-only-"));const where=path.join(folder,"openclaw.json");const env=path.join(folder,".env");
 const resolve=(id,other={},custom={})=>{fs.writeFileSync(where,JSON.stringify({channels:{qqbot:{appId:id,...other}}}));return configuredApp(where,custom)};
 const ref="${QQBOT_APP_ID}";
 try{
  assert.equal(resolve(top),top);assert.equal(resolve(ref),"");assert.equal(resolve(ref,{}, {QQBOT_APP_ID:top}),top);
  fs.writeFileSync(env,"# comment\r\nexport QQBOT_APP_ID = '"+top+"' # app\r\nOTHER=unused\r\n");assert.equal(resolve(ref),top);
  assert.equal(resolve("${OTHER}"),"");assert.equal(resolve(ref,{enabled:false}),"");assert.equal(resolve(ref,{accounts:{another:{enabled:true}}}),"");
  fs.writeFileSync(env,"QQBOT_APP_ID="+top+"\nQQBOT_APP_ID=2222222\n");assert.equal(resolve(ref),"");
 }finally{for(const f of [env,where])if(fs.existsSync(f))fs.unlinkSync(f);fs.rmdirSync(folder)}
});
test("empty configuration causes no network and de-duplicates work even with repeated renders", async()=>{
 let n=0;const svc=setup({resolveApp:()=>"",fetcher:()=>{n++;return ok()}});assert.equal(svc.sender(group,user()),undefined);
 await assert.rejects(svc.image(undefined),{http:404});assert.equal(n,0);
});
test("bounded memory expels older images and expired references",async()=>{
 let n=0;const svc=setup({fetcher:()=>{n++;return new Response(Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),Buffer.alloc(128*1024-8)]),{headers:{"content-type":"image/png"}})}});
 const make=i=>svc.sender(group,user(i.toString(16).padStart(32,'0')));
 const id=make(1);
 for(let i=1;i<=17;i++)await svc.image(make(i));await svc.image(id);assert.equal(n,18);
 for(let i=18;i<=2050;i++)make(i);await assert.rejects(svc.image(id),{http:404});assert.equal(n,18);
});

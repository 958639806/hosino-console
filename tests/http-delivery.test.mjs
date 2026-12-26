import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import { once } from "node:events";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { serveStatic, streamFile } from "../http-delivery.mjs";

async function harness(t, handler) {
  const srv = http.createServer(handler);
  srv.listen(0, "127.0.0.1");
  await once(srv,"listening");
  t.after(async()=>{srv.closeAllConnections();await new Promise(resolve=>srv.close(resolve));});
  return "http://127.0.0.1:"+srv.address().port;
}

test("a removed media file or access refusal is handled before committing headers", async t=>{
  const base=await harness(t,(req,res)=>streamFile(res,"unused",{},undefined,async()=>{
    throw Object.assign(new Error("private filename"),{code:req.url==="/gone"?"ENOENT":"EACCES"});
  }));
  for (const [path,status] of [["/gone",404],["/private",403],["/gone",404]]) {
    const r=await fetch(base+path);
    assert.equal(r.status,status);
    assert.equal(r.headers.get("cache-control"),"no-store");
    assert.doesNotMatch(await r.text(),/private filename/);
  }
});

test("a disconnected media client releases its stream and file descriptor", {timeout:5000}, async t=>{
  let closed,handleClosed=false,streamClosed=false;
  const done=new Promise(resolve=>{closed=resolve});
  const base=await harness(t,(req,res)=>streamFile(res,"unused",{},null,async()=>({
    stat:async()=>({size:64*1024*1024,isFile:()=>true}),
    createReadStream(){
      let sent=false;
      return new Readable({read(){if(!sent){sent=true;this.push(Buffer.alloc(16384));}},
        destroy(e,next){streamClosed=true;next(e);}});
    },
    async close(){handleClosed=true;closed();}
  })));
  await new Promise((resolve,reject)=>{
    const req=http.get(base,res=>res.once("data",()=>{res.destroy();resolve();}));
    req.on("error",reject);
  });
  await done;
  assert.ok(handleClosed && streamClosed);
});

test("range and suffix requests use the open descriptor and return correct bounds",async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"hs-range-"));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,"sample.txt");
  await fs.writeFile(file,"0123456789");
  const base=await harness(t,(req,res)=>streamFile(res,file,{"accept-ranges":"bytes"},req.headers.range));
  for(const [range,status,expected,content] of [
    ["bytes=2-5",206,"bytes 2-5/10","2345"],["bytes=6-",206,"bytes 6-9/10","6789"],
    ["bytes=-3",206,"bytes 7-9/10","789"],["bytes=12-",416,"bytes */10",""],
    ["bytes=2-1",416,"bytes */10",""],["bytes=-0",416,"bytes */10",""],
  ]){
    const r=await fetch(base,{headers:{range}});
    assert.equal(r.status,status);assert.equal(r.headers.get("content-range"),expected);
    assert.equal(await r.text(),content);
  }
  await fs.truncate(file);
  const empty=await fetch(base);
  assert.equal(empty.status,200);assert.equal(await empty.text(),"");
});

test("gzip negotiation, HEAD and replacing a source file refresh the static response",async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"hs-asset-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const file=path.join(root,"app.js"), text="a".repeat(5000);
  await fs.writeFile(file,text);
  const base=await harness(t,(req,res)=>serveStatic(req,res,root,file,{"content-type":"text/javascript"}));
  const get=(encoding,method="GET")=>fetch(base,{method,headers:{"accept-encoding":encoding}});
  const first=await get("gzip");
  assert.equal(first.headers.get("content-encoding"),"gzip");assert.equal(first.headers.get("vary"),"Accept-Encoding");
  assert.equal(await first.text(),text);
  const head=await get("gzip","HEAD");assert.equal(head.status,200);assert.equal(await head.text(),"");
  const plain=await get("gzip;q=0, *;q=1");assert.equal(plain.headers.has("content-encoding"),false);
  assert.equal(await plain.text(),text);
  const replacement=text.replaceAll("a","b");
  await fs.writeFile(file+".next",replacement);await fs.rename(file+".next",file);
  assert.equal(await (await get("gzip")).text(),replacement);
});

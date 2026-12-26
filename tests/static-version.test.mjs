import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, cpSync, mkdtempSync, rmSync, mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";
import vm from "node:vm";

const root=path.resolve(import.meta.dirname,"..");
const read=(n,dir=root)=>readFileSync(path.join(dir,n),"utf8");
const version=read("VERSION").trim();
const worker=read("public/sw.js");
function checkGraph(dir,version){
  const files=readdirSync(path.join(dir,"public"),{recursive:true}).filter(x=>/\.(js|css)$/.test(x)&&x!=="sw.js").map(f=>f.replaceAll("\\","/"));
  const assets=JSON.parse(/const STATIC = new Set\((\[.*?\])\);/.exec(read("public/sw.js",dir))[1]);
  assert.deepEqual(assets,[...files,"icon.svg"].map(x=>"/"+x+"?v="+version).sort());
  for(const f of ["index.html",...files]){
    const source=read("public/"+f,dir);
    for(const [,filename,v] of source.matchAll(/["'\x60]([\w./-]+\.(?:css|js|svg))\?v=([\w.-]+)["'\x60]/g)){
      assert.equal(v,version,f+" -> "+filename);
      const id=path.posix.resolve("/",path.posix.dirname(f),filename);
      assert.ok(assets.includes(id+"?v="+v)||id==="/sw.js",id);
    }
    for(const [,name] of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*)["']([^"']+\.js)["']/g))assert.fail(f+" imports an unversioned script "+name);
  }
}
test("the release uses one revision including nested and lazy assets",()=>{
  execFileSync(process.execPath,["scripts/version-assets.mjs","--check"],{cwd:root});
  checkGraph(root,version);
});
test("a new revision updates script, styles, imports, shell and worker together",t=>{
  const dir=mkdtempSync(path.join(tmpdir(),"hs-version-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  cpSync(path.join(root,"public"),path.join(dir,"public"),{recursive:true});
  mkdirSync(path.join(dir,"scripts"));
  cpSync(path.join(root,"scripts/version-assets.mjs"),path.join(dir,"scripts/version-assets.mjs"));
  const rev="2026.12.26-test";
  for(const args of [[rev],["--check",rev]])execFileSync(process.execPath,["scripts/version-assets.mjs",...args],{cwd:dir});
  checkGraph(dir,rev);
});
test("worker preserves a good shell after a 502 and never caches private or unrelated responses",async()=>{
  const hooks={},data=new Map(),removed=[];
  const origin="https://console.example";
  const self={addEventListener:(k,f)=>hooks[k]=f,clients:{claim:async()=>{}},skipWaiting:async()=>{}};
  const cache={put:async(k,r)=>data.set(k,r),match:async k=>data.get(k)?.clone()};
  const caches={open:async()=>cache,keys:async()=>["hosino-assets-old","other-site","hosino-2026.11.15.1","hosino-assets-"+version],delete:async k=>removed.push(k)};
  let result=()=>new Response("OK",{headers:{"content-type":"text/html"}});
  vm.runInNewContext(worker,{self,URL,location:new URL(origin+"/sw.js?v="+version),caches,Request,fetch:async()=>result()});
  let task;hooks.activate({waitUntil:p=>task=p});await task;assert.deepEqual(removed,["hosino-assets-old","hosino-2026.11.15.1"]);
  async function send(url,mode="navigate",method="GET"){
    let response,saved;
    hooks.fetch({request:{url,mode,method},respondWith:p=>response=p,waitUntil:p=>saved=p});
    if(!response)return null;
    await saved;return (await response).text();
  }
  assert.equal(await send(origin+"/"),"OK");
  result=()=>new Response("unavailable",{status:502,headers:{"content-type":"text/html"}});
  assert.equal(await send(origin+"/"),"unavailable");
  result=()=>{throw Error("offline")};
  assert.equal(await send(origin+"/"),"OK");
  for(const path of ["/api","/api/me","/api/history?test=1","/api/qq/avatar?ref=example"])assert.equal(await send(origin+path),null);
  assert.equal(await send(origin+"/other.js?v=test","cors"),null);
  assert.equal(await send(origin+"/","navigate","POST"),null);
  assert.equal(await send("https://another.example/"),null);
  assert.equal(data.size,1);
});

import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readdirSync} from "node:fs";
import vm from "node:vm";
const version=readFileSync(new URL('../VERSION',import.meta.url),'utf8').trim();
const assets=readdirSync(new URL('../public/',import.meta.url),{recursive:true})
  .map(name=>name.replaceAll('\\','/')).filter(name=>/\.(?:css|js)$/.test(name)&&name!=='sw.js');
const expected=new Set([...assets,'icon.svg'].map(name=>'/'+name));
const graph={version,prior:'2000.01.01'};
const text=k=>readFileSync(new URL('../'+k,import.meta.url),'utf8');
const key=raw=>{const url=new URL(raw?.url||raw,home);return url.pathname+url.search};
const home='https://six-local.invalid';
const sw=text('public/sw.js');
const cache='hosino-assets-'+graph.version;
function install(){
 const db=new Map([['unrelated',new Map()],['hosino-'+graph.prior,new Map()]]);
 const events=new Map(),network=[],writes=[];
 let claims=0,wait=0,offline=false,reply;
 class Req{constructor(url,opts={}){this.url=new URL(url,home).href;this.method='GET';this.mode='same-origin';Object.assign(this,opts)}}
 const caches={
  async open(active){assert.equal(active,cache);if(!db.has(cache))db.set(cache,new Map());const store=db.get(active);return {
   addAll:async rows=>{for(const r of rows){assert.equal(r.cache,"reload");const k=key(r);store.set(k,{body:text(k==="/"?"public/index.html":"public/offline.html")})}},
   match:async r=>store.get(key(r)),
   put:async(r,x)=>{writes.push(key(r));store.set(key(r),x)}
  }},
  async keys(){return [...db.keys()]},async delete(name){assert.equal(name,"hosino-"+graph.prior);return db.delete(name)}
 };
 const respond=(status,body,mime="text/javascript",redirected=false)=>reply={status,body,headers:{get:()=>mime},ok:status>=200&&status<300,redirected,clone:()=>({status,body})};
 const fetch=async(request,options)=>{network.push(key(request));if(request.mode==='navigate')assert.equal(options.cache,'no-cache');if(offline)throw Error("offline");return reply};
 const self={addEventListener:(name,fn)=>events.set(name,fn),skipWaiting:async()=>{wait++},clients:{claim:async()=>{claims++}}};
 const sandbox=vm.createContext({self,location:new URL("/sw.js?v="+graph.version,home),URL,caches,fetch,Request:Req});
 vm.runInContext(sw,sandbox,{timeout:1000});
 return {respond,network,writes,db,
  boot:async()=>{for(const mode of ['install','activate']){let p;events.get(mode)({waitUntil:v=>p=v});await p}assert.equal(claims,1);assert.equal(wait,1)},
  get:async(url,options)=>{let p,v;events.get("fetch")({request:new Req(url,options),waitUntil:x=>p=x,respondWith:x=>v=x});await p;return v},
  offline:v=>offline=v
 };
}
test("frontend graph: unique paths, one version for every changed dependency and 12 deferred links",()=>{
 assert(expected.size>=75);
 const list=JSON.parse(sw.match(/^const STATIC = new Set\((\[.*\])\);/m)[1]);assert.equal(list.length,expected.size);
 const refs=new Set();
 for(const item of list){
   const u=new URL(item,home);assert.equal(u.origin,home);
   assert(!refs.has(u.pathname));refs.add(u.pathname);
   assert(expected.has(u.pathname));
   assert.equal(u.searchParams.get("v"),version);
   assert(text("public"+u.pathname).length>0);
 }
 const index=text('public/index.html');assert.equal((index.match(/<template data-sx-css>/g)||[]).length,12);
 assert(index.includes('desk-six.css?v='+graph.version));assert(index.includes('app.js?v='+graph.version));
 assert(text("public/app.js").includes("sw.js?v="+graph.version));
});
test("service worker ignores stale versions, API reads, unauthorized and error pages",async()=>{
 const m=install();await m.boot();
 assert.deepEqual([...m.db.keys()],['unrelated',cache]);
 const nav={mode:"navigate"};
 for(const q of ["/api/settings/changes","/api/settings/changes?brief=1","/api/fun/social","/api/history","/api/search?q=sample","/api/nook/promises?summary=1"]){
  assert.equal(await m.get(q),undefined);assert.equal(await m.get(q,nav),undefined)
 }
 for(const path of expected){
   const name='public'+path,asset=path+'?v='+version;
   assert.equal(await m.get(path+"?v="+graph.prior),undefined);
   assert.equal(await m.get(asset+"&mix=1"),undefined);
   assert.equal(await m.get(asset,{method:"POST"}),undefined);
   assert.equal(await m.get("https://other.invalid"+asset),undefined);
   const n=m.writes.length;
   m.respond(502,"proxy");assert.equal((await m.get(asset)).status,502);assert.equal(m.writes.length,n);
   m.respond(200,"redirect","text/html",true);await m.get(asset);assert.equal(m.writes.length,n);
   m.respond(200,text(name));await m.get(asset);assert.equal(m.writes.length,n+1);
   m.offline(true);assert.equal((await m.get(asset)).body,text(name));m.offline(false);
 }
 const before=m.writes.length;
 for(const status of [401,403,502,503,206,204]){
  m.respond(status,"not home","text/html");await m.get("/",nav);assert.equal(m.writes.length,before);
 }
 m.offline(true);assert.equal((await m.get("/",nav)).body,text("public/index.html"));
 m.offline(false);m.respond(200,"not html","application/json");await m.get("/",nav);assert.equal(m.writes.length,before);
 m.respond(200,"current","text/html");await m.get("/",nav);assert.equal(m.writes.length,before+1);
 m.offline(true);assert.equal((await m.get("/",nav)).body,"current");
});

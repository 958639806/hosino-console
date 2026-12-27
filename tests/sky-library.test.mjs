import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {skySelection,skySources} from "../public/memory-sky.js";
import {makeMemSearch,makeMemoryTrail} from "../public/memsearch-adapter.js";
import {redact} from "../memory-search.mjs";
import {readSkyMemories,composeSky,keywordMemories} from "../memory-sky.mjs";
import {readFileSync} from "node:fs";

const server=readFileSync(new URL("../server.mjs",import.meta.url),"utf8").replaceAll("\r\n","\n");
const attr=vm.runInNewContext(
  server.slice(server.indexOf("const MEM_PREFIX_RE"),server.indexOf("const memIndex ="))+
  server.slice(server.indexOf("function memAttr("),server.indexOf("const memSubjects ="))+";memAttr",
  {isOpenId:s=>/^[0-9a-f]{32}$/i.test(s)});
const now=Date.parse("2026-12-27T09:12:00Z"), a="a".repeat(32), b="b".repeat(32), g="c".repeat(32);
const rows=Array.from({length:120},(_,i)=>({
  id:1+i,createdAt:new Date(now-3600000*(i+1)).toISOString(),
  data:i===89?"纸船第九十条":i===90?"望远镜第九十一条":i===100?"待隐藏的错误记录":"这是一条合成记忆 "+(i+1),
  channel:i%3===0?"group":"private",
  source_session_key:i%3===0?"agent:fixture:group:"+g:"agent:fixture:direct:"+(i%2?b:a),
  user_id:"peer:"+(i%2?b:a)
}));
const projection=()=>({
  flags:{101:{wrong:true}},
  attribute:p=>attr(p,new Map(),"共享测试"),
  nameOf:key=>key.startsWith("group:")?"示例群":"示例成员"
});
const find=(body,extra={})=>keywordMemories(body,{read:async()=>rows,projection,now,...extra});
const sky=await composeSky({
  memories:()=>readSkyMemories({...projection(),scroll:async()=>({points:rows.map(({id,...payload})=>({id,payload}))})}),
  diary:()=>[{date:"2026-12-26",title:"合成日记",text:"今天看到了银河。"}],
  opinions:()=>({items:[],paused:[]})
});


test("90/91 · includes 90 from the projection, reaches 91 only in the library",async()=>{
  assert.equal(sky.nodes.length,91);
  assert.equal(sky.limited,true);
  assert.equal(sky.nodes.filter(n=>n.kind==="memory").length,90);
  assert.equal(skySelection(sky.nodes,{query:"纸船第九十条"}).length,1);
  assert.equal(skySelection(sky.nodes,{query:"望远镜第九十一条"}).length,0);
  assert.equal((await find({q:"望远镜第九十一条"})).total,1);
  assert.equal((await find({q:"待隐藏的错误记录"})).total,0);
  assert.equal((await find({q:"合成日记"})).total,0);
});
test("Labeled sources use stable identities, not an alias shared by two people",async()=>{
  const people=skySources(sky.nodes).filter(([id,label])=>label.startsWith("人物"));
  assert.equal(people.length,2);
  assert.notEqual(people[0][1],people[1][1]);
  const one=sky.nodes.find(n=>n.kind==="memory"&&n.group).subject;
  const other=people.find(([id])=>id!==one)[0];
  const group=sky.nodes.find(n=>n.kind==="memory"&&n.group).group;
  for (const [scope,n] of [[one,1],[other,0],[group,1],["group",1],["private",0]]) {
    const result=await find({q:"望远镜",scope,days:7});
    assert.equal(result.total,n);
    for(const raw of [a,b,g,"source_session_key","user_id","agent:fixture","oc_visibility"]) assert.ok(!JSON.stringify(result).includes(raw));
    assert.ok(skySelection(sky.nodes,{scope,days:7,now}).every(n=>n.kind==="memory" && [n.group,n.subject,n.visibility].includes(scope)));
  }
});
test("Date boundaries, missing/invalid dates, future records, unsupported scopes",async()=>{
  const read=async()=>[now-7*864e5,now-7*864e5-1,now+1,null,"invalid"].map((createdAt,id)=>({id,data:"日期样本",createdAt}));
  assert.equal((await find({q:"日期",days:7},{read})).total,1);
  assert.equal((await find({q:"日期"},{read})).total,5);
  let n=0;
  for (const body of [{},{q:"  "},{q:"a".repeat(501)},{q:[]},{q:"x",days:"7"},{q:"x",scope:"person:"+a},{q:"x",scope:"bad"},{q:"x",offset:-1},{q:"x",offset:0.1},{q:"x",user_ids:[a]},{q:"x",model:"other"}])
    await assert.rejects(find(body,{read:async()=>{n++;return [];}}),{http:400,code:"bad_params"});
  assert.equal(n,0);
});
test("No inferred identity joins, no hidden text, no raw errors, long lines searchable",async()=>{
  const read=async()=>[
    {id:1,data:"[同名 ("+a+")] 样本",user_id:"共享测试"},
    {id:2,data:"样本 "+"星".repeat(2500)+"望远镜密码 token=synthetic-hide https://synthetic.invalid/a"},
  ];
  const one=sky.nodes.find(n=>n.kind==="memory"&&n.group).subject;
  assert.equal((await find({q:"样本",scope:one},{read})).total,0);
  assert.equal((await find({q:"synthetic-hide"},{read})).total,0);
  assert.equal((await find({q:"synthetic.invalid"},{read})).total,0);
  const x=await find({q:"望远镜密码"},{read});
  assert.match(x.items[0].text,/望远镜密码/);
  assert.doesNotMatch(x.items[0].text,/synthetic/);
  assert.equal(redact("a".repeat(1000)).length,300);
  await assert.rejects(find({q:"x"},{read:async()=>{throw Error("private upstream data");}}),e=>e.http===502&&!e.message.includes("private"));
});
test("Pagination and raw POST body only, no semantic search",async()=>{
  const calls=[];
  const api=makeMemSearch(async(method,path,b)=>{calls.push([method,path,b]);return find(b);});
  const first=await api.keyword({query:" 合成记忆 ",days:7});
  const next=await api.keyword({query:"合成记忆",days:7,offset:30});
  assert.equal(first.items.length,30);
  assert.equal(first.total,117);
  assert.equal(next.items.length,30);
  assert.equal(new Set([...first.items,...next.items].map(x=>x.text)).size,60);
  assert.deepEqual(calls[0],["POST","/api/memory/keyword",{q:"合成记忆",scope:"",days:7,offset:0}]);
  assert.ok(calls.every(([,path])=>path==="/api/memory/keyword"));
});
test("Group/subject metadata needed by keyword route stays out of legacy GET",async()=>{
  const src=server.slice(server.indexOf("const memAll ="),server.indexOf("// ---------- Claude 用量"));
  const route=server.slice(server.indexOf('  "GET /api/memory":'),server.indexOf("};\nconst openaiApiModels"));
  const get=vm.runInNewContext(src+';({'+route+'})["GET /api/memory"]',{
    cached:(_k,_t,f)=>f(),MEMCOL:"fixture",q:async(_k,body)=>body?{points:rows.map(({id,...payload})=>({id,payload}))}:{points_count:rows.length}
  });
  const r=await get(new URL("https://synthetic.invalid/?q=望远镜"));
  assert.equal(r.total,1);
  assert.deepEqual(Object.keys(r.items[0]).sort(),["createdAt","data","id","user_id"]);
});
test("Patched dispatcher still checks authentication and X-HS before the new read",async()=>{
  const dispatcher=server.slice(server.indexOf('    if (u.pathname.startsWith("/api/")) {'),server.indexOf("    let p = path.normalize(u.pathname)"));
  const route=server.split("\n").find(s=>s.includes('"POST /api/memory/keyword"'));
  assert.ok(route);
  let calls=0;
  const f=vm.runInNewContext('const R={'+route+'};(async(req,u,res)=>{'+dispatcher+'})',{
    send:(_res,status,out)=>({status,out}),authed:req=>req.auth,body:async req=>req.body,modelAuthRoute:()=>null,
    keywordMemories:async b=>{calls++;return find(b);},memAll:()=>{},skyProjection:()=>{}
  });
  const u=new URL("https://synthetic.invalid/api/memory/keyword");
  for(const [auth,method,headers,status] of [[false,"POST",{"x-hs":"1"},401],[true,"POST",{},403],[true,"GET",{},404],[true,"POST",{"x-hs":"1"},200]]) {
    const r=await f({auth,method,headers,body:{q:"望远镜"}},u,{});
    assert.equal(r.status,status);
  }
  assert.equal(calls,1);
});
test("Memory drafts are separate per history entry, bounded, and disposable",()=>{
  const drafts=makeMemoryTrail();
  drafts.page("sky",1).query="temporary";
  assert.equal(drafts.page("lookup",1).query,undefined);
  assert.equal(drafts.page("sky",2).query,undefined);
  assert.equal(drafts.page("sky",1).query,"temporary");
  for(let i=3;i<20;i++) drafts.page("sky",i);
  assert.equal(drafts.page("sky",1).query,undefined);
  drafts.page("lookup",21).query="temporary";drafts.clear();
  assert.equal(drafts.page("lookup",21).query,undefined);
});

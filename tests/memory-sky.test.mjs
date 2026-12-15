import test from "node:test";
import assert from "node:assert/strict";
import {readSkyMemories,composeSky} from "../memory-sky.mjs";
import {skyEdges} from "../public/sky-edges.js";

const who = "A".repeat(32), peer = "B".repeat(32), team = "C".repeat(32);
const at = Date.parse("2026-12-10T10:00:00+08:00");
test("one failing source never hides the other two, and diary notes stay out of the map and topic matches",async()=>{
  const state=await composeSky({
    memories:async()=>{throw new Error("secret failure");},
    diary:()=>[{date:"2026-12-10",title:"今天",text:"听了音乐",note:"secret coffee"}],
    opinions:()=>({items:[{id:"music",label:"音乐",at,summary:"我喜欢音乐",evidence:[]}],paused:["music"]})
  });
  assert.deepEqual(state.unavailable,["memory"]);
  assert.deepEqual(state.nodes.map(n=>n.kind),["opinion","diary"]);
  assert.equal(state.nodes[0].paused,true);
  assert.deepEqual(state.nodes[1].topics,["music"]);
  assert.equal(state.nodes[1].at,Date.parse("2026-12-10T00:00:00+08:00"));
  assert(!JSON.stringify(state).includes("secret"));
  assert.equal(skyEdges(state.nodes)[0].reason,"共同话题 · 音乐");
  const failed=()=>{throw Error("private");};
  const partial=await composeSky({memories:async()=>({nodes:[],limited:false,ordered:true}),diary:failed,opinions:failed});
  assert.deepEqual(partial,{nodes:[],unavailable:["diary","opinion"],limited:false,ordered:true});
});
const point = (id, data, more={}) => ({id,payload:{data,createdAt:at,...more}});
const ordinary = () => ({keys:["unattributed"],attrSrc:"none"});
const read = (points, rest={}) => readSkyMemories({
  scroll:async () => ({points,next_page_offset:null}),attribute:ordinary,...rest,
});

test("memory sky asks only for bounded scalar fields, discards errors and never returns raw identities",async()=>{
  const raw = "marker-" + "never-forward";
  const sk = "agent:main:qqbot:group:"+team;
  const rows = [
    point(1,"["+raw+" ("+who+")] 被推荐了拿铁。还想尝尝蛋糕。",{createdAt:"2026-12-10T09:45:00+08:00",user_id:who,source_session_key:sk,privateNote:raw}),
    point(2,"听音乐 "+who+" "+sk+" token="+raw+" https://example.test/"+raw,{user_id:who}),
    point(3,raw,{user_id:peer}),point(4,null),point(5,"    "),point(1,"duplicate"),
  ];
  const requests=[];
  const {nodes,limited,ordered}=await read(rows,{
    scroll:async body=>{requests.push(body);return {points:rows};},
    flags:{"3":{wrong:true,note:raw}},
    attribute:p=>({keys:["person:"+p.user_id,"group:"+team],attrSrc:"user_id"}),
    nameOf:k=>k.startsWith("person:") ? "茉莉" : "读书会",
  });
  assert.ok(requests.length<=2);
  assert.deepEqual(requests[0].order_by,{key:"createdAt",direction:"desc"});
  for (const req of requests) {
    assert.equal(req.with_vector,false);
    assert.ok(Array.isArray(req.with_payload) && req.with_payload.includes("data") && !req.with_payload.includes("privateNote"));
    assert.ok(req.limit<=150 && req.limit>0);
    assert.equal(req.offset,undefined);
  }
  assert.equal(ordered,true);assert.equal(limited,false);assert.equal(nodes.length,2);
  const [music,coffee] = nodes;
  assert.equal(music.at,at);assert.equal(coffee.at,at-900000);
  assert.equal(coffee.title,"被推荐了拿铁");
  assert.equal(coffee.topic,"咖啡");assert.deepEqual(coffee.topics,["coffee","sweets"]);
  assert.equal(coffee.source,"读书会 · 茉莉");
  assert.equal(coffee.subject,music.subject);assert.notEqual(coffee.subject,coffee.group);
  assert.match(coffee.id,/^mem-[a-f0-9]+$/);
  for (const x of [raw,who,team,sk,"duplicate","example.test"]) assert.ok(!JSON.stringify(nodes).includes(x));
  assert.deepEqual(skyEdges(nodes),[{from:music.id,to:coffee.id,reason:"同一位朋友"}]);
});

test("indexed scroll reads a single bounded page from a busy collection and selects at most 90 stars", async()=>{
  let calls=0;
  const data = await readSkyMemories({
    attribute:ordinary,
    scroll: async req=>{
      assert.equal(++calls,1);
      return {points:Array.from({length:req.limit},(_,i)=>point(i,"书签"+i,{createdAt:at-1000*i}))};
    },
  });
  assert.equal(data.nodes.length,90);assert.equal(data.limited,true);assert.equal(data.ordered,true);
  assert.equal(data.nodes[0].title,"书签0");assert.equal(data.nodes.at(-1).at,at-89000);
});

test("unindexed and undated collections give an honest sample, including the legacy records",async()=>{
  for (const mode of ["unindexed","empty","partial"]) {
    const dated=point(8,"去年一起散步",{createdAt:at/1000});
    const legacy=point(0,"不记得日期",{createdAt:"bad-date"});
    let calls=0;
    const data=await readSkyMemories({
      attribute:ordinary,scroll:async req=>{
        calls++;
        if (req.order_by) {
          if (mode==="unindexed") throw new Error("Qdrant 400 index required");
          return {points:mode==="empty"?[]:[dated]};
        }
        return {points:[legacy,dated],next_page_offset:0};
      },
    });
    assert.equal(calls,2);assert.equal(data.ordered,false);assert.equal(data.limited,true);
    assert.deepEqual(data.nodes.map(n=>n.at),[at,null]);
    assert.equal(data.nodes[1].topic,"日常");
    assert.deepEqual(skyEdges(data.nodes),[]);
  }
  const empty=await read([]);
  assert.equal(empty.nodes.length,0);assert.equal(empty.limited,false);
});

test("errors never return upstream data or masquerade as an empty sky",async()=>{
  for(const scroll of [
    async()=>{throw new Error("Qdrant 500 private-sample");},
    async()=>({error:"private-sample"}),
    async req=>req.order_by ? {points:[]} : Promise.reject(new Error("private-sample")),
  ]) await assert.rejects(readSkyMemories({attribute:ordinary,scroll}),e=>e.http===502&&!e.message.includes("private-sample"));
});

test("no invented joins via shared buckets, aliases or inferred prefixes",async()=>{
  const a = {keys:["person:"+who],attrSrc:"prefix",inferredName:"重名"};
  const b = {keys:["name:shared-bucket"],attrSrc:"user_id"};
  const c = {keys:["person:"+who,"person:"+peer],attrSrc:"source"};
  const rows=[a,a,b,b,c,c,ordinary(),ordinary()].map((attribution,id)=>point(id,"日常一笔"+id,{attribution}));
  const data = await read(rows,{attribute:p=>p.attribution,nameOf:()=>"重名"});
  assert.equal(data.nodes.length,8);
  assert.ok(data.nodes.every(n=>!n.subject));
  assert.deepEqual(skyEdges(data.nodes),[]);
  const persons=await read([point(2,"今天很好"),point(4,"路上买了花")],{
    attribute:p=>({keys:["person:"+(p.data.startsWith("路") ? who : peer)],attrSrc:"user_id"}),
    nameOf:()=>"重名",
  });
  assert.notEqual(persons.nodes[0].subject,persons.nodes[1].subject);
  assert.deepEqual(skyEdges(persons.nodes),[]);
  const ambiguous = await read([point(1,"没有标识",{user_id:"peer:别名"}),point(2,"来源字段重复")],{
    attribute:p => p.user_id ? {keys:["person:"+who],attrSrc:"user_id"} :
      {keys:["group:"+team,"person:"+team.toLowerCase()],attrSrc:"source"},
  });
  assert.equal(ambiguous.nodes[0].subject,"");
  assert.equal(ambiguous.nodes[1].subjectType,"group");
  assert.deepEqual(skyEdges(ambiguous.nodes),[]);
});

test("explanations connect real shared topics, groups and archives after filtering without dangling edges",async()=>{
  const data=await read([point(42,"拿铁很好喝"),point(99,"下午开完会了"),point(100,"最近买了新衣服")],{
    attribute:p=>({keys:["person:"+(p.data.startsWith("拿") ? who : peer),"group:"+team],attrSrc:"user_id"}),
  });
  const opinion = {id:"o",kind:"opinion",topic:"咖啡",topics:["coffee"],at:at+10000};
  const diary = {id:"d",kind:"diary",topic:"咖啡",topics:["coffee"],at:at-10000};
  const list = [opinion,...data.nodes,diary], edges = skyEdges(list);
  assert.ok(edges.some(e=>e.reason==="共同话题 · 咖啡"&&e.from==="o"));
  assert.ok(edges.some(e=>e.reason==="来自同一个群"));
  const filtered = [opinion,diary];
  assert.deepEqual(skyEdges(filtered),[{from:"o",to:"d",reason:"共同话题 · 咖啡"}]);
  assert.equal(filtered[0],opinion);
  assert.deepEqual(skyEdges([diary,diary]),[]);
});

test("graph remains sparse and stable even when every memory shares several attributes",async()=>{
  const {nodes}=await read(Array.from({length:90},(_,i)=>point(i,"去海边，买咖啡，听音乐，读小说"+i)),{
    attribute:()=>({keys:["person:"+who,"group:"+team],attrSrc:"source"}),
  });
  const edges=skyEdges(nodes);
  assert.deepEqual(skyEdges(nodes),edges);
  assert.ok(edges.length>60&&edges.length<=90);
  assert.equal(new Set(edges.map(x=>[x.from,x.to].sort().join(","))).size,edges.length);
  for(const n of nodes)assert.ok(edges.filter(e=>e.from===n.id||e.to===n.id).length<=3);
});

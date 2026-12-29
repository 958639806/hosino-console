import {mkdtempDisposableSync,readFileSync,writeFileSync,existsSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {after} from "node:test";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {defaults} from "../../conversation-lab.mjs";
import {createSocialAdapter} from "../../social-adapter.mjs";
import {createSocialStore} from "../../social-store.mjs";

export const hash=t=>createHash("sha256").update(t).digest("hex");
const create=(g,p)=>{
  const group=g.repeat(32), sender=p.repeat(32), key="group:"+group.toLowerCase(), sessionKey="agent:main:qqbot:"+key;
  return {group,sender,key,sessionKey,person:hash(JSON.stringify(["default",sessionKey,sender]))};
};
export const a=create("A","D"), b=create("B","D"), c=create("A","C");
export const all={enabled:true,relationship:true,emotion:true,preference:true,emotionMinutes:30,overrides:{length:"auto",banter:"auto",followup:"auto"}};
export const body=(revision,action,who,settings=all,example="")=>({revision,action,confirm:true,group:who.group,person:who.person,...(["set","preview"].includes(action)?{settings}:{}),...(action==="preview"?{event:{text:example}}:{})});
export const who=(s,m=a)=>s.groups.find(g=>g.group===m.group)?.members.find(x=>x.person===m.person);
export const ev=(m=a,i,t)=>({group:m.group,person:m.person,sessionKey:m.sessionKey,sender:m.sender,ownText:true,quoted:false,kind:"group",ordinary:true,admitted:true,addressed:true,guarded:false,labEpoch:0,id:hash("event-"+i),text:t,stage:"before"});
export const ack=({text,...e})=>({...e,stage:"confirmed",delivered:true});
export function setup(){
  const temp=mkdtempDisposableSync(join(tmpdir(),"console-desk-"));
  after(()=>temp.remove());
  const dir=temp.path;
  const write=(k,data)=>writeFileSync(join(dir,k+".json"),JSON.stringify(data));
  const read=k=>JSON.parse(readFileSync(join(dir,k+".json"),"utf8"));
  const list=()=>readdirSync(dir,{recursive:true}).filter(n=>n.endsWith(".json")).map(n=>readFileSync(join(dir,n),"utf8"));
  const control={ts:Date.UTC(2027,2,8,7),allowed:true}, now=()=>control.ts;
  const gatewayStart=()=>({pid:process.pid,startedAt:Date.UTC(2027,2,8,6)});
  const groups=[{key:a.key,name:"Alpha"},{key:b.key,name:"Beta"}];
  write("gate-state",{scenes:{version:1,updatedAt:0,exists:false,valid:true,scannedAt:now(),supportedGroups:groups.map(g=>g.key)},selfOptOut:{}});
  write("humanlike",{enabled:true});write("params",{});
  write("conversation-lab",{version:1,revision:1,lifeEpoch:0,settings:{...defaults(),enabled:true,groups:[a.group,b.group]},overrides:{}});
  write("conversation-observed",{version:1,at:now(),people:Object.fromEntries([a,b,c].map(m=>[m.person,{group:m.group,alias:hash(m.sender),epoch:0,at:now(),state:{},inferred:"new",used:{}}])),recent:[]});
  const web=createSocialStore({dir,gatewayStart,now,listGroups:()=>groups});
  const newApp=()=>createSocialAdapter({dir,now,isAuthorized:()=>control.allowed});
  const app=newApp();
  const tick=(n=100)=>control.ts+=n;
  const save=async (m=a,x=all)=>{
    const cur=await web.view();
    const v=await web.change(body(cur.revision,"set",m,x));
    assert.equal(await app.scan(),true);
    tick();
    return v;
  };
  const queue=(id,t,m=a)=>{
    tick();
    const input=ev(m,id,t), reply=app.before(input);
    return {...reply, sent:()=>app.confirmed(ack(input),reply.token)};
  };
  const ledger=(m=a)=>read("social-growth-v1/"+m.person);
  return {dir,control,now,app,web,tick,save,queue,newApp,read,write,list,ledger,groups};
}

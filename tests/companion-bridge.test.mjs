import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import path from "node:path";
import { startCompanionGateway } from "../companion-gateway.mjs";
import { createCompanionSubscription } from "../companion-subscription.mjs";
import { createCompanionService } from "../companion-service.mjs";
import { createCompanionReply } from "../companion-speech.mjs";

const icon = await readFile(new URL("../public/icon-192.png", import.meta.url));
const model = "gpt-6-luna";
const messages = [{ role: "system", content: "你是星野" }, { role: "user", content: "你好" }];
const account = id => ({ accountId: id, profileId: "openai:fixture", ref: createHash("sha256").update(id).digest("hex") });
async function setup(t, opts = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), "hs-companion-"));
  const socketPath = process.platform === "win32" ? "\\\\.\\pipe\\hosino-test-" + randomUUID() : path.join(directory, "companion.sock");
  const capability = randomBytes(32);
  const credentials = async () => ({ key: Buffer.from(capability), socketPath });
  const state = { binding: account("fake-profile"), launches: [], turns: [], closed: 0 };
  const fake = async options => {
    state.launches.push(options);
    const client = {
      addRequestHandler() {}, addCloseHandler() {},
      addNotificationHandler(cb) { this.cb = cb; },
      closeAndWait() { state.closed++; },
      async request(method, args) {
        if (method === "account/read") return { account: { type: "chatgpt", accountId: "fake-profile", ...opts.account } };
        if (method === "config/read") return { config: {}, layers: [] };
        if (method === "configRequirements/read") return { requirements: null };
        if (method === "model/list") return { data: [{ id:model, model, inputModalities: ["text","image"] }] };
        if (method === "modelProvider/capabilities/read") return { imageGeneration: !opts.noImage };
        if (method === "thread/start") return { thread: { id:"thread", model, ephemeral:true, modelProvider:"openai" },
          model, modelProvider:"openai", sandbox:{ type:"readOnly", networkAccess:false }, approvalPolicy:"never" };
        if (method === "mcpServerStatus/list") return { data: [] };
        if (method === "turn/interrupt") return {};
        assert.equal(method, "turn/start");
        state.turns.push(args);
        const image = args.input.length === 2;
        if (!image) client.cb({method:"item/agentMessage/delta",params:{threadId:"thread",turnId:"t",itemId:"a",delta:"你好"}});
        const item = image
          ? { type:"imageGeneration", id:"ig", status:"completed", result:icon.toString("base64") }
          : { type:"agentMessage", id:"a", text:"你好呀", phase:"final_answer" };
        if (opts.changed) state.binding = account("changed");
        return { turn:{ id:"t",status:"completed",items:[item] } };
      },
    };
    return client;
  };
  const gateway = await startCompanionGateway({
    socketPath, capability, home:directory, getConfig:()=>({}), getBinding:()=>state.binding,
    createClient: fake, run: opts.run,
    startOptions: (home,cwd)=>({cwd,commandSource:"config",transport:"stdio",env:opts.env||{HOME:home}}),
  });
  t.after(async () => { await gateway.close(); await rm(directory, {recursive:true,force:true}); });
  return { state, socketPath, directory, sub: createCompanionSubscription({credentials}) };
}
test("local subscription bridge streams a phone reply through the managed chatgpt session and keeps no transcript",async t => {
  const {state,sub}=await setup(t);
  assert.equal(await sub.available(),true);
  assert.equal(state.launches.length,0);
  const deltas = [], reply = createCompanionReply({generate:sub.text});
  assert.equal(await reply("你好",{onDelta:v=>deltas.push(v)}),"你好呀");
  assert.equal(deltas.join(""),"你好");
  assert.equal(state.launches.length,1);
  const opts=state.launches[0];
  assert.equal(opts.authRequirement,"subscription");
  assert.equal(opts.authProfileId,"openai:fixture");
  assert.equal(opts.startOptions.transport,"stdio");
  assert.equal(state.closed,1);
  reply.close();
});
test("owner-only reference selfie travels over local IPC, remains private and is not re-generated on retry",async t=>{
  const {state,sub,directory}=await setup(t);
  const file=path.resolve(import.meta.dirname,"../public/icon-192.png");
  const service=createCompanionService({data:directory,workspace:directory,isOwner:req=>req.owner,cookieSid:()=>null,
    getVoice:()=>null,env:{HS_COMPANION_REFERENCE:file},sameOrigin:()=>{},subscription:sub});
  t.after(()=>service.close());
  const call=(route,body,owner=true)=>service.handle({method:body?"POST":"GET",owner,headers:{"x-hs":"1"}},
    new URL("https://example.invalid/api/companion/"+route),body);
  await assert.rejects(call("album",null,false),{http:401});
  assert.equal((await call("status")).selfie.ready,true);
  assert.deepEqual((await call("avatar")).__raw.buf,icon);
  const order={confirm:true,requestId:randomUUID(),scene:"cafe",outfit:"casual",shot:"mirror"};
  const image=await call("selfie",order);
  assert.deepEqual(await call("selfie",order),image);
  assert.equal(state.turns.length,1);
  assert.equal(state.turns[0].input[1].url,"data:image/png;base64,"+icon.toString("base64"));
  assert.match(state.turns[0].input[0].text,/咖啡馆/);
  assert.deepEqual((await call("photo/"+image.id)).__raw.buf,icon);
  await assert.rejects(call("photo/"+image.id,null,false),{http:401});
  assert.equal((await call("favorite",{id:image.id,value:true})).favorite,true);
  await assert.rejects(call("delete",{id:image.id}),{http:400});
  await call("delete",{id:image.id,confirm:true});
  assert.deepEqual((await call("album")).items,[]);
  await assert.rejects(call("photo/"+image.id),{http:404});
});
test("account changes, API logins and unavailable image capability stop without fallback", async t=>{
  for (const options of [{account:{type:"apiKey"}},{account:{accountId:"other"}},{env:{OPENAI_API_KEY:"fake"}},{noImage:true},{changed:true}]) {
    const {state,sub}=await setup(t,options);
    await assert.rejects(sub.selfie({prompt:"test",reference:icon}),{http:503});
    assert.equal(state.turns.length,options.changed?1:0);
    assert.ok(state.launches.length<=1);
    assert.equal(state.closed,state.launches.length);
  }
});
test("invalid local authenticator cannot use a subscription and hangup aborts an active turn",async t=>{
  const started=Promise.withResolvers(), halted=Promise.withResolvers();
  const {state,sub,socketPath}=await setup(t,{run:async({signal})=>{
    started.resolve();
    await new Promise((_,reject)=>signal.addEventListener("abort",()=>{halted.resolve();reject(signal.reason);},{once:true}));
  }});
  const other=createCompanionSubscription({credentials:async()=>({key:randomBytes(32),socketPath})});
  assert.equal(await other.available(),false);
  assert.equal(state.launches.length,0);
  const ctrl=new AbortController();
  const turn=sub.text({messages,signal:ctrl.signal});
  await started.promise;
  ctrl.abort();
  await assert.rejects(turn,{name:"AbortError"});
  await halted.promise;
  assert.equal(state.launches.length,1);
});

test("normal billing selection comes only from the server environment and leaves the daily voice alone",async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),"hs-call-route-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const voice={key:"fake-local",referenceId:"e".repeat(32),model:"s3-pro"};
  for(const [setting,expected] of [[undefined,"s3-pro-free"],["s3-pro-free","s3-pro-free"],["drama-3","drama-3"],["s3-pro",null]]){
    const service=createCompanionService({data:dir,workspace:dir,isOwner:()=>true,cookieSid:()=>"fake",
      sameOrigin:()=>{},getVoice:()=>voice,env:{HS_CALL_TTS_MODEL:setting},
      asr:{status:async()=>({configured:true}),transcribe:async()=>{}},
      subscription:{available:async()=>true,text:async()=>"",selfie:async()=>{}}});
    try{
      const state=await service.handle({method:"GET"},new URL("https://example.invalid/api/companion/status"));
      assert.equal(state.normal.ttsModel,expected);
      assert.equal(state.normal.ready,expected!==null);
      assert.equal(state.low.ready,true);
      assert.equal(state.low.ttsModel,undefined);
      assert.equal(voice.model,"s3-pro");
      assert.doesNotMatch(JSON.stringify(state),/fake-local|e{32}/);
    }finally{service.close();}
  }
});

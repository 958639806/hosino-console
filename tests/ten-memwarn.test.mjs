import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rmdir, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { parseHTML } from "linkedom";
import { createServiceTrends } from "../service-trends.mjs";
import { createHostHealthSampler } from "../host-health.mjs";
import { mountServiceTrends } from "../public/service-trends.js";

const epoch = Date.parse("2026-01-02T02:10:00+08:00"), minute = 60_000, step = minute * 5, M = 1024 ** 2;
const mb = n => n === null ? null : Math.round(n * M);
const proc = (rss, service=200, props={}) => ({
  id: 401, ticks: 51, startedAt: epoch - 1000, rssBytes: mb(rss),
  serviceBytes: mb(service), privateField: "ignore_this", ...props,
});
const ramp = (n=9, increment=10, base=100) => Array.from({length:n}, (_,i) => base+i*increment);
const basic = value => ({ gateway: proc(value), console: proc(120,160,{id:402}) });

async function capture(values, {row = basic, at = i => epoch+i*step, late=0, filename, platform="linux"}={}) {
  let now=epoch, i=0, calls=0;
  const store = createServiceTrends({platform, filename, sample:() => {
    calls++;
    return row(values[i],i);
  }, clock:() => now});
  for (; i<values.length; ++i) {
    now=at(i);
    await store.start();
    store.stop();
  }
  now+=late;
  return { data: store.getHistory(), store, calls:() => calls };
}
const metric = (data, key="gateway", field="rssBytes") => data.memoryCheck.services[key][field];

test("current sampler, one warning only for the growing metric and no private process metadata", async () => {
  const {data,store,calls}=await capture(ramp());
  assert.equal(data.memoryCheck.version,1);
  assert.deepEqual(metric(data),{state:"rising",count:9,spanMs:40*minute,deltaBytes:65*M,fromBytes:105*M,toBytes:170*M});
  assert.equal(metric(data, "gateway","serviceBytes").state,"quiet");
  assert.equal(metric(data, "console").state,"quiet");
  assert.doesNotMatch(JSON.stringify(data),/ignore_this|"id"|ticks|boot|privateField/);
  metric(data).state="quiet";data.rows[0].gateway.rssBytes=0;
  for (let i=0;i<20;i++) assert.equal(metric(store.getHistory()).state,"rising");
  assert.equal(calls(),9);
});

test("slow growth, short and long windows, cgroup-specific floor, relative gate and floor cap",async () => {
  for (const [n,slope] of [[9,10],[25,4],[73,1.25],[145,.7]]) {
    const {data}=await capture(ramp(n,slope));
    assert.equal(metric(data).state,"rising",String(n));
    assert.equal(metric(data).count,n);
  }
  const {data}=await capture(ramp(9,20),{row:v=>({gateway:proc(100,v),console:proc(v,1400)})});
  assert.equal(metric(data).state,"quiet");
  assert.equal(metric(data,"gateway","serviceBytes").state,"rising");
  assert.equal(metric(data,"console").state,"rising");
  const service = await capture(ramp(9,10),{row:v=>({gateway:proc(100,v)})});
  assert.equal(metric(service.data,"gateway","serviceBytes").state,"quiet");
  assert.equal(metric((await capture(ramp(9,10,1500))).data).state,"quiet");
  assert.equal(metric((await capture(ramp(9,40,9000))).data).state,"rising");
});

test("bursts, plateau, rejection of a late decline and ordinary fluctuations",async () => {
  for(const [series,expected] of [
    [ramp(8),"learning"],
    [[100,100,100,100,100,99,103,101,250],"jump"],
    [[100,100,100,100,100,99,103,250,275],"jump"],
    [[100,100,100,100,100,250,275,103,99],"recovered"],
    [[100,100,100,100,100,99,290,101,100],"recovered"],
    [[100,100,100,350,350,350,350,350,350],"quiet"],
    [[100,100,100,100,100,99,109,102,100],"quiet"],
    [[...ramp(8,20),101],"quiet"],
    [[...ramp(20,10),290,290,290,290,290,290,290,290,290],"quiet"],
    [Array(20).fill(0),"quiet"],
  ]) {
    const {data}=await capture(series);
    assert.equal(metric(data).state,expected,series.toString());
  }
});

test("skip short-lived duplicate samples and never bridge time gaps, PID, ticks or machine boot boundaries", async () => {
  for (const boundary of ["missing","zero","id","ticks","boot","failure"]) {
    const {data}=await capture(ramp(),{row:(v,i)=>{
      if (i===4 && boundary==="failure") throw Error("synthetic failure");
      return {gateway:boundary==="missing"&&i===4?null:proc(boundary==="zero"&&i===4?null:v,v*2,{
        id:boundary==="id"&&i>=4?555:444,
        ticks:boundary==="ticks"&&i>=4?57:56,
        boot:(boundary==="boot"&&i>=4?"b":"a").repeat(36),
      }),console:proc(v,100,{id:333})};
    }});
    assert.equal(metric(data).state,"learning",boundary);
    assert.ok(metric(data).count<=5,boundary);
    if (boundary==="zero") assert.equal(metric(data,"gateway","serviceBytes").state,"rising");
    if (boundary!=="failure") assert.equal(metric(data,"console").state,"rising",boundary);
  }
  const gap=await capture(ramp(),{at:i=>epoch+i*step+(i>=6?step:0)});
  assert.deepEqual(metric(gap.data),{state:"learning",count:3,spanMs:2*step});
  for(const interval of [40_000,240_000,400_000]) {
    const {data}=await capture(ramp(),{at:i=>epoch+i*interval});
    assert.equal(metric(data).state,"learning");
  }
  const badLast=await capture([...ramp(),null]);
  assert.equal(metric(badLast.data).state,"missing");
  const late=await capture(ramp(),{late:step*1.5+1});
  assert.equal(metric(late.data).state,"stale");
  const unsupported=await capture(ramp(),{platform:"win32"});
  assert.equal(metric(unsupported.data).state,"missing");
  assert.equal(unsupported.calls(),0);
});

test("restore previous rows from disk without storing advisory state or adding samples on GET",async t=>{
  const root=await realpath(tmpdir());
  const dir=await mkdtemp(join(root,"console-memory-fixture-"));
  const filename=join(dir,"service-trends.jsonl");
  t.after(async()=>{
    assert.equal(await realpath(dir),dir);
    assert.equal(dirname(dir),root);
    await unlink(filename).catch(e=>{if(e.code!=="ENOENT")throw e;});
    await rmdir(dir);
  });
  await capture(ramp(8),{filename});
  const {data,store}=await capture([180],{filename,at:()=>epoch+8*step});
  assert.equal(metric(data).state,"rising");
  const before=await readFile(filename,"utf8");
  assert.equal(before.trim().split("\n").length,9);
  assert.doesNotMatch(before,/memoryCheck|rising|deltaBytes|ignore_this/);
  for(let k=0;k<10;k++)store.getHistory();
  assert.equal(await readFile(filename,"utf8"),before);
});

function dashboard(data) {
  const {document}=parseHTML('<html data-theme="dark"><body><main><div data-rd-pending hidden></div><div class="rd-hosts"></div></main></body></html>');
  const home=document.querySelector("main");
  let now=data.generatedAt, feed=async()=>data;
  const requests=[];
  const refresh=mountServiceTrends(home,{request:async(...args)=>{requests.push(args);return feed();},clock:()=>now});
  return {home,refresh,requests,advance:ms=>{now+=ms;},setFeed:fn=>{feed=fn;},
    alert:home.querySelector(".st-attention"), section:home.querySelector(".st-check"),
    text:selector=>home.querySelector(selector).textContent,
  };
}
const host=(sampledAt,available=750,total=1000,status="sampled")=>({status,metrics:{sampledAt,memory:{available:mb(available),total:mb(total)}}});
const unknown={status:"unconfigured"};

test("DOM uses the actual service report, shows one shortcut, preserves diagnosis and chart interactions",async()=>{
  const {data}=await capture(ramp());
  const {home,refresh,requests,alert,section,text}=dashboard(data);
  await refresh();
  const when=data.generatedAt;
  refresh.observeHost(host(when),unknown);
  assert.deepEqual(requests,[["GET","/api/service-trends"]]);
  assert.equal(alert.hidden,false);
  assert.equal(alert.dataset.level,"warn");
  assert.match(alert.textContent,/网关进程 RSS.*40 分钟.*65 MiB/);
  assert.match(text(".st-observations"),/105 → 170 MiB/);
  assert.doesNotMatch(text(".st-observations"),/泄漏/);
  alert.click();
  assert.equal(section.open,true);
  home.querySelector('[data-st-mode="serviceBytes"]').click();
  assert.match(text(".st-description"),/服务 cgroup/);
  assert.equal(text(".st-gateway .st-reading strong"),"200 MiB");
  assert.equal(section.open,true);
  await refresh();
  assert.equal(section.open,true);
  assert.equal(home.querySelectorAll(".st-attention").length,1);
  assert.equal(home.querySelectorAll(".st-check").length,1);
  const chart=home.querySelector(".st-gateway .st-plot");
  const key=new home.ownerDocument.defaultView.Event("keydown");key.key="Home";chart.dispatchEvent(key);
  assert.equal(chart.getAttribute("aria-valuenow"),"1");
});

test("live available-memory pressure for each host, stale clearing and exact threshold handling",async()=>{
  const {data}=await capture(Array(11).fill(100));
  const {home,refresh,requests,alert,section,text}=dashboard(data);
  const when=data.generatedAt;
  refresh.observeHost(host(when,0),unknown);
  assert.equal(alert.dataset.level,"bad");
  await refresh();
  assert.match(text(".st-capacity"),/本机可用 0 MiB（0%）/);
  for (const [available,level] of [[50,"bad"],[51,"warn"],[100,"warn"],[101,"quiet"]]){
    refresh.observeHost(host(when,available),unknown);
    assert.equal(section.dataset.level,level);
    assert.equal(alert.hidden,level==="quiet");
  }
  refresh.observeHost(host(when,75),host(when,1));
  assert.match(alert.textContent,/探测端主机可用/);
  assert.equal(alert.dataset.level,"bad");
  refresh.observeHost(host(when,55),host(when,1,1000,"stale"));
  assert.match(alert.textContent,/本机可用/);
  assert.match(text(".st-capacity"),/探测端主机读数过期/);
  refresh.observeHost(host(when,850),host(when,1,1000,"error"));
  assert.equal(alert.hidden,true);
  assert.equal(alert.textContent,"");
  assert.equal(requests.length,1);
  assert.equal(home.querySelectorAll(".st-attention").length,1);
});

test("expired, pending, unconfigured, missing or malformed host inputs cannot activate alarms",async()=>{
  const {data}=await capture(Array(9).fill(100));
  const {refresh,alert,text}=dashboard(data);
  const at=data.generatedAt;
  await refresh();
  for(const invalid of [null,{},unknown,host(at,10,0),host(at,-1),host(at,1010),host(at,99,1000,"stale"),
    host(at,99,1000,"pending"),host(at-60_001,1),host(at+30_001,10),host(at,null),host(null,50),
    {status:"sampled",metrics:{sampledAt:at,memory:{total:1000,available:"0<img src=x>"}}}
  ]) {
    refresh.observeHost(invalid,host(at-240_001,1));
    assert.equal(alert.hidden,true,JSON.stringify(invalid));
  }
  assert.doesNotMatch(text(".st-capacity"),/<img/);
  assert.match(text(".st-check-state"),/待核对/);
});

test("recovered spike, burst and missing readings are not escalated as sustained growth",async()=>{
  for (const [values,label] of [
    [[100,100,100,100,100,99,290,101,100],/短峰已回落/],
    [[100,100,100,100,100,100,101,100,300],/短时升高/],
    [[100,100,100],/积累连续/],
    [[100,100,null],/无法判断/],
  ]) {
    const {data}=await capture(values);
    const {refresh,alert,text}=dashboard(data);
    await refresh();
    assert.equal(alert.hidden,true);
    assert.match(text(".st-check-state"),label);
  }
});

test("local labels and unconfigured probe never imply a second measured host",async()=>{
  const {data}=await capture(Array(9).fill(100));
  const {home,refresh,alert,text}=dashboard(data);
  await refresh();
  refresh.observeHost(host(data.generatedAt,400),unknown);
  assert.equal(home.querySelector(".hs-trends").getAttribute("aria-label"),"本机服务内存趋势");
  assert.match(text(".st-capacity"),/本机可用 400 MiB/);
  assert.match(text(".st-capacity"),/探测端主机未接入/);
  assert.doesNotMatch(text(".st-capacity"),/探测端主机可用/);
  assert.equal(alert.hidden,true);
});

test("unsupported, pending or unknown collection status cannot activate a stored warning",async()=>{
  const {data}=await capture(ramp());
  for(const storageStatus of ["pending","unsupported","other",null]) {
    const {refresh,alert,text}=dashboard({...data,storageStatus});
    await refresh();
    assert.equal(alert.hidden,true);
    assert.doesNotMatch(text(".st-observations"),/持续增长/);
    refresh.observeHost(host(data.generatedAt,40),unknown);
    assert.equal(alert.hidden,false);
    assert.equal(alert.dataset.level,"bad");
  }
});

test("failed refresh never shows stale growth as current; live pressure remains independently detectable",async()=>{
  const {data}=await capture(ramp());
  const {refresh,advance,setFeed,alert,text}=dashboard(data);
  await refresh();
  assert.equal(alert.hidden,false);
  setFeed(async()=>{throw Error("fake");});
  await refresh();
  assert.equal(alert.hidden,true);
  assert.match(text(".st-observations"),/过期/);
  assert.match(text(".st-notice"),/读取失败/);
  advance(61_000);
  refresh.observeHost(host(data.generatedAt,1),unknown);
  assert.equal(alert.hidden,true);
  refresh.observeHost(host(data.generatedAt+61_000,1),unknown);
  assert.equal(alert.dataset.level,"bad");
  refresh.observeHost(host(data.generatedAt+61_000),unknown);
  setFeed(async()=>({...data,generatedAt:data.generatedAt+61_000}));
  await refresh();
  assert.match(alert.textContent,/持续增长/);
  advance(step*1.5);
  refresh.observeHost(host(data.generatedAt+61_000+step*1.5),unknown);
  assert.equal(alert.hidden,true);
});

test("legacy and unsupported history, invalid statuses and untrusted fields are conservative",async()=>{
  const {data}=await capture(ramp());
  const {home,refresh,alert,text}=dashboard(data);
  const r=metric(data);
  r.state='rising<img src=x>';
  await refresh();
  assert.equal(alert.hidden,true);
  assert.match(text(".st-check-state"),/部分趋势/);
  assert.equal(home.querySelectorAll("img").length,0);
  r.state="rising";r.deltaBytes=NaN;
  await refresh();
  assert.equal(alert.hidden,true);
  delete data.memoryCheck;
  await refresh();
  assert.equal(alert.hidden,true);
  assert.match(text(".st-observations"),/暂无分析/);
  assert.equal(home.querySelectorAll(".st-service").length,2);
});

test("Linux measurement to dashboard • service growth, real host parsers and immediate available memory changes", async () => {
  const cg = "/user.slice/user-42.slice/user@42.service/app.slice/openclaw-gateway.service";
  const web = "/system.slice/hosino-console.service";
  let now = epoch, free = 20, total = 400;
  const reads = [];
  const texts = new Map([
    ["/proc/uptime", "10000 555\n"],
    ["/proc/419/cgroup", "0::"+cg+"\n"],
    ["/proc/420/cgroup", "0::"+web+"\n"],
    ["/sys/fs/cgroup"+cg+"/cgroup.procs", "419\n"],
    ["/sys/fs/cgroup"+web+"/memory.current", String(M*125)],
    ["/proc/419/status", "VmRSS: 102400 kB"],
    ["/proc/420/status", "VmRSS: 81920 kB"],
  ]);
  for (const pid of [419,420]) texts.set("/proc/"+pid+"/stat",
    pid+" (MainThread) S 1 "+Array(17).fill(0).join(" ")+" 3800\n");
  const svc = createServiceTrends({
    gatewayUrl:"ws://127.0.0.1:12345",gatewayPid:()=>419,uid:42,pid:420,
    clock:()=>now,platform:"linux",readFile:async f => {
      reads.push(f);
      if (!texts.has(f)) throw Error("no such file");
      return texts.get(f);
    }
  });
  for(let i=0;i<9;++i){
    now=epoch+i*step;
    texts.set("/sys/fs/cgroup"+cg+"/memory.current",String(mb(total+30*i)));
    await svc.start();svc.stop();
  }
  assert.ok(reads.length>0);
  assert.equal(reads.some(f=>/cmdline|environ|\/tmp|\/fd|\/proc\/net/.test(f)),false);
  const hostSampler=createHostHealthSampler({
    clock:()=>now,
    readFile:f=>f==="/proc/meminfo" ? "MemTotal: 1024000 kB\nMemAvailable: "+free*1024+" kB\n" : null,
    statfs:()=>{throw Error("no disk in fixture");}
  });
  const count=reads.length;
  const report=svc.getHistory();
  assert.equal(metric(report).state,"quiet");
  assert.equal(metric(report,"gateway","serviceBytes").state,"rising");
  const {refresh,alert,text,requests}=dashboard(report);
  await refresh();
  refresh.observeHost({status:"sampled",metrics:hostSampler()},unknown);
  assert.equal(alert.dataset.level,"bad");
  assert.match(alert.textContent,/本机可用 20 MiB/);
  assert.match(text(".st-advice"),/缓存/);
  free=600;
  refresh.observeHost({status:"sampled",metrics:hostSampler()},unknown);
  assert.equal(alert.dataset.level,"warn");
  assert.match(alert.textContent,/网关服务总量/);
  assert.doesNotMatch(alert.textContent,/RSS/);
  assert.doesNotMatch(text(".st-advice"),/Swap/);
  assert.deepEqual(requests,[["GET","/api/service-trends"]]);
  assert.equal(reads.length,count);
});

test("in-flight trend lookup coalescing, host refresh without extra HTTP and late result after detach", async()=>{
  const {data}=await capture(ramp());
  const {home,refresh,setFeed,requests,alert}=dashboard(data);
  let finish;
  setFeed(()=>new Promise(resolve=>{finish=resolve;}));
  const waiting=refresh();
  await refresh();
  for(let i=0;i<12;i++)refresh.observeHost(host(data.generatedAt),unknown);
  assert.equal(requests.length,1);
  home.remove();
  finish(data);
  await waiting;
  refresh.observeHost(host(data.generatedAt,1),unknown);
  await refresh();
  assert.equal(alert.hidden,true);
  assert.equal(requests.length,1);
});

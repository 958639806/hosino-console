// Only synthetic sessions, archive files and ledger entries are used here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync, zstdCompressSync } from 'node:zlib';
import { readUsageTranscripts } from '../usage-transcripts.mjs';
import { readMemoryUsageLedger } from '../usage-memory-ledger.mjs';
import { summarizeRecords } from '../usage-pricing.mjs';
import { loadUsageEstimate, projectUsage, usageDateRange } from '../usage-estimate.mjs';
import { createUsageService } from '../usage-service.mjs';
import { sceneFor } from '../usage-daily.mjs';

// Compare the daily index to a fresh per-record estimate from the public pricing API.
async function reference(options) {
  const source = await readUsageTranscripts(options);
  const ledger = await readMemoryUsageLedger(options);
  const range = usageDateRange(options);
  const result = summarizeRecords([...source.records, ...ledger.records], { ...range, overrides: options.overrides });
  return {
    ...result, agents: source.agents,
    complete: !source.sourceErrors.length && !ledger.sourceErrors.length && !result.totals.missingCostEntries &&
      !result.totals.missingUsageEntries && !result.totals.invalidUsageEntries && !result.untimestampedEntries,
  };
}

const root = tmpdir();
const stamp = Date.parse('2026-12-26T16:00:00.000Z');
const a = 'a'.repeat(32), b = 'b'.repeat(32), c = 'c'.repeat(32);
const ga = 'agent:main:qqbot:group:' + a;
const gb = 'agent:main:qqbot:group:' + b;
const dc = 'agent:main:qqbot:direct:' + c;
const privateBody = 'PRIVATE_MESSAGE_DO_NOT_KEEP';
const key = k => sceneFor(k).scope;
const event = (id, tokens, provider = 'openai', model = 'gpt-6-luna', timestamp = stamp) =>
  ({ id, type: 'message', timestamp: new Date(timestamp).toISOString(),
    message: { role: 'assistant', provider, model, content: privateBody,
      usage: typeof tokens === 'number' ? { input: tokens, output: 1, cacheRead: 2, cacheWrite: 0 } : tokens } });
const lines = (...events) => events.map(x => JSON.stringify(x) + '\n').join('');
async function fixture(t) {
  const stateDir = await fs.mkdtemp(join(root, 'hs-usage-synthetic-'));
  assert.match(relative(root,stateDir), /^hs-usage-synthetic-[A-Za-z0-9]+$/);
  t.after(() => fs.rm(stateDir,{force:true,recursive:true}));
  const sessions = join(stateDir, 'agents', 'main', 'sessions'), ledgerDir = join(stateDir,'ledger');
  await fs.mkdir(sessions, { recursive:true });
  await fs.mkdir(ledgerDir);
  const dbDir = join(stateDir, 'agents','main','agent');
  await fs.mkdir(dbDir);
  const database = () => new DatabaseSync(join(dbDir,'openclaw-agent.sqlite'));
  const opts = { stateDir, ledgerDir, aliases:{ [a]:'示例群甲', [gb]:'示例群乙', [c]:'示例用户' }, detail:true, now:stamp };
  const file = name => join(sessions,name);
  const snap = (previous, other) => loadUsageEstimate({...opts, snapshotOnly:true, previous, ...other});
  const get = (snapshot, other={}) => projectUsage(snapshot,usageDateRange({...opts,...other}),{detail:true,...other});
  return { stateDir, sessions, ledgerDir, database, opts, file, snap, get };
}
function approx(a,b,k) {
  if (typeof b === 'number') assert.ok(Math.abs(a-b)<1e-9, k+' '+a+' vs '+b);
  else assert.deepEqual(a,b,k);
}
function reconcile(actual, expected) {
  assert.equal(actual.complete,expected.complete);
  for (const [k,v] of Object.entries(expected.totals)) approx(actual.totals[k],v,'totals.'+k);
  for (const [items,id] of [['models','model'],['providers','provider'],['daily','date'],['sources','source']]) {
    assert.equal(actual[items].length, expected[items].length);
    for (const item of expected[items]) {
      const found=actual[items].find(x=>x[id]===item[id]);
      assert.ok(found);
      for(const [k,v] of Object.entries(item)) approx(found[k],v,items+'.'+k);
    }
  }
  for (const items of ['models','providers','daily','sources','scenes']) {
    for (const [name,total] of Object.entries(actual.totals)) {
      if (name.endsWith('Coverage')) continue;
      approx(actual[items].reduce((n,r)=>n+r[name],0),total,items+'.'+name);
    }
  }
  for (const field of ['assumptions','agents']) assert.deepEqual(actual[field].sort(),expected[field].sort());
  assert.equal(actual.untimestampedEntries,expected.untimestampedEntries);
}
async function rich(f) {
  const db = f.database();
  db.exec('CREATE TABLE session_windows(session_id TEXT PRIMARY KEY, session_key TEXT, transcript_updated_at INTEGER);'+
    'CREATE TABLE session_nodes(current_session_id TEXT,session_key TEXT);'+
    'CREATE TABLE transcript_rewrite_watermarks(session_id TEXT,generation TEXT);'+
    'CREATE TABLE transcript_events(session_id TEXT,seq INTEGER,event_json TEXT,event_zstd BLOB,created_at INTEGER,PRIMARY KEY(session_id,seq));'+
    'CREATE TABLE session_transcript_archives(session_id TEXT, session_key TEXT,archive_name TEXT,archive_blob BLOB,encoding TEXT,archive_sha256 TEXT);'+
    'CREATE TABLE session_transcript_cold_archives(session_id TEXT,archive_name TEXT,archive_blob BLOB,storage TEXT,archive_sha256 TEXT);');
  const win=db.prepare('INSERT INTO session_windows VALUES(?,?,1)');
  win.run('one',ga); win.run('two',gb); win.run('three',dc); win.run('cold',dc);
  const put=db.prepare('INSERT INTO transcript_events VALUES(?,?,?,?,?)');
  put.run('one',1,JSON.stringify(event('first',200000)),null,stamp);
  put.run('one',2,null,zstdCompressSync(Buffer.from(JSON.stringify(event('second',200000)))),stamp);
  put.run('two',1,JSON.stringify(event('third',100,'openai-api')),null,stamp);
  put.run('three',1,JSON.stringify(event('d',500,'openai','deepseek-flash',stamp-1)),null,stamp);
  db.prepare('INSERT INTO session_transcript_archives VALUES(?,?,?,?,?,?)').run('archive',ga,'archive.jsonl.reset.zst',zstdCompressSync(Buffer.from(lines(event('fourth',{input:2,output:1,cacheWrite:30})))),'zstd','hash');
  db.prepare('INSERT INTO session_transcript_cold_archives VALUES(?,?,?,?,?)').run('cold','cold.jsonl.zst',null,'file','hash2');
  await fs.writeFile(f.file('cold.jsonl.zst'),zstdCompressSync(Buffer.from(lines(event('fifth',20,'xai','grok-4.7-build-fast')))));
  db.close();
  await fs.writeFile(f.file('two.jsonl'),lines(event('third',100,'openai-api')));
  await fs.writeFile(f.file('legacy.jsonl.gz'),gzipSync(lines(event('sixth',1000,'anthropic','claude-haiku-5-5'))));
  await fs.writeFile(f.file('sessions.json'),JSON.stringify({[dc]:{sessionId:'legacy',example:privateBody}}));
  await fs.writeFile(f.file('unknown.jsonl'),lines(event('seven',null),event('eight',{total_tokens:332}),event('nine',453,'test','no-price')));
  const ledger = { id:'memory-item', timestamp:stamp, source:'memory-extract', provider:'deepseek', model:'deepseek-flash', usage:{input:5,output:1}, extra:privateBody };
  await fs.writeFile(join(f.ledgerDir,'memory-extract-2026-12.jsonl'),lines(ledger,ledger));
}

test('all original amounts and dimensions reconcile across mixed sources, privacy and exact provider filters',async t=>{
  const f=await fixture(t); await rich(f);
  const s=await f.snap(), all=f.get(s);
  reconcile(all,await reference(f.opts));
  assert.equal(all.scenes.length,5);
  assert.equal(f.get(s,{scope:key(ga)}).totals.totalTokens,400039);
  assert.equal(f.get(s,{scope:key(gb)}).totals.totalTokens,103);
  assert.equal(f.get(s,{scope:'group'}).totals.totalTokens,400142);
  assert.equal(f.get(s,{scope:'group',model:'openai-api/gpt-6-luna'}).totals.totalTokens,103);
  assert.equal(f.get(s,{scope:'group',model:'openai/gpt-6-luna'}).totals.totalTokens,400039);
  assert.equal(f.get(s,{scope:'direct',days:1}).totals.totalTokens,1026);
  assert.equal(f.get(s,{scope:'direct',startDate:'2026-12-26',endDate:'2026-12-26'}).totals.totalTokens,503);
  assert.equal(f.get(s,{scope:'memory'}).totals.totalTokens,6);
  assert.equal(all.choices.scopes.find(x=>x.scope===key(ga)).label,'示例群甲');
  assert.equal(all.scenes.find(x=>x.kind==='other').missingUsageEntries,1);
  assert.equal(all.scenes.find(x=>x.kind==='other').missingCostEntries,2);
  const safe=JSON.stringify([all,s],(_,v)=>v instanceof Map?[...v.entries()]:v);
  for (const raw of ['agent:main',a,b,c,privateBody,'memory-item','legacy.jsonl','"content"']) assert.ok(!safe.includes(raw),raw);
  assert.ok(!('scenes' in await loadUsageEstimate({...f.opts,detail:false})));
  assert.equal(key('agent:main:qqbot:c2c:'+c),key(dc));
  assert.equal(key('agent:main:main'),'other');
});
test('same snapshot, SQLite append, duplicate IDs and rewrite epoch',async t=>{
  const f=await fixture(t); await rich(f);
  let old=await f.snap(), current=await f.snap(old);
  assert.equal(current.stats.decoded,0);
  assert.ok(current.stats.reused>=5);
  let db=f.database();
  const put=db.prepare('INSERT INTO transcript_events VALUES(?,?,?,?,?)');
  put.run('one',3,JSON.stringify(event('appended',91)),null,stamp);
  put.run('one',4,JSON.stringify(event('appended',91)),null,stamp);
  db.exec("UPDATE session_windows SET transcript_updated_at=2 WHERE session_id='one'");db.close();
  old=current; current=await f.snap(old);
  assert.equal(current.stats.appended,1);
  assert.equal(current.stats.decoded,2);
  assert.equal(f.get(current).totals.totalTokens-f.get(old).totals.totalTokens,94);
  reconcile(f.get(current),await reference(f.opts));
  db=f.database();
  db.prepare("UPDATE transcript_events SET event_json=? WHERE session_id='one' AND seq=1").run(JSON.stringify(event('replacement',17)));
  db.exec("INSERT INTO transcript_rewrite_watermarks VALUES('one','v2')");db.close();
  old=current;current=await f.snap(old);
  assert.equal(current.stats.rebuilt,1);assert.equal(current.stats.decoded,4);
  reconcile(f.get(current),await reference(f.opts));
  assert.equal(f.get(old).totals.totalTokens-f.get(current).totals.totalTokens,199983);
});
test('plain append, same inode rewritten and enlarged, partial line repair, truncation, deletion and alias changes',async t=>{
  const f=await fixture(t), file=f.file('one.jsonl');
  await fs.writeFile(f.file('sessions.json'),JSON.stringify({[ga]:{sessionId:'one'}}));
  await fs.writeFile(file,lines(event('a',50),event('b',60)));
  let s=await f.snap();
  await fs.appendFile(file,lines(event('a',50),event('c',70)));
  s=await f.snap(s);
  assert.equal(s.stats.decoded,2);assert.equal(s.stats.appended,1);
  assert.equal(f.get(s).totals.totalTokens,189);
  await fs.writeFile(file,lines(event('a',50),event('b',20),event('a',50),event('c',70),event('z',21)));
  s=await f.snap(s);
  assert.equal(s.stats.rebuilt,1);assert.equal(f.get(s).totals.totalTokens,173);
  await fs.appendFile(file,'{"id":"x",');
  s=await f.snap(s);assert.equal(f.get(s).complete,false);
  await fs.appendFile(file,JSON.stringify(event('x',3)).slice(1)+'\n');
  s=await f.snap(s);assert.equal(f.get(s).complete,true);
  assert.equal(f.get(s).totals.totalTokens,179);
  await fs.writeFile(file,lines(event('final',2)));
  s=await f.snap(s); assert.equal(f.get(s).totals.totalTokens,5);
  s=await f.snap(s,{aliases:{[a]:'已改名'}});
  assert.equal(s.stats.decoded,0);assert.equal(f.get(s).scenes[0].label,'已改名');
  await fs.unlink(file); s=await f.snap(s);
  assert.equal(f.get(s).totals.totalTokens,0);assert.deepEqual(f.get(s).daily,[]);
});
test('one shared scan per generation, SGT midnight and stale cache without cross-filter contamination',async t=>{
  const f=await fixture(t);await rich(f);
  let clock=stamp-1,calls=0,broken=false;
  const svc=createUsageService({indexed:true,now:()=>clock,load:async p=>{
    calls++;if(broken)throw Error('failed');return loadUsageEstimate({...f.opts,...p});
  }});
  const [first,period]=await Promise.all([svc.get({days:1,scope:'direct'}),svc.get({days:7,scope:'group'})]);
  assert.equal(first.totals.totalTokens,503);assert.equal(period.totals.totalTokens,0);
  assert.equal(calls,1);clock++;
  const second=await svc.get({days:1,scope:'group'});assert.equal(calls,2);assert.equal(second.totals.totalTokens,400142);
  assert.equal((await svc.get({days:30,scope:'memory'})).refresh.cacheHit,true);assert.equal(calls,2);
  broken=true;
  const stale=await svc.get({days:1,scope:'direct'},{refresh:true});
  assert.equal(stale.refresh.status,'stale');assert.equal(stale.totals.totalTokens,1026);
  assert.equal(stale.complete,false);
  assert.equal((await svc.get({days:1,scope:'group'})).refresh.status,'stale');
  assert.equal(calls,4);
  await assert.rejects(svc.get({scope:ga}),{http:400});
  await assert.rejects(svc.get({model:'gpt-6-luna'}),{http:400});
  await assert.rejects(svc.get({days:367}),{http:400});
  assert.equal(calls,4);
});
test('price change invalidates old day cells and no data is reported as empty',async t=>{
  const f=await fixture(t);
  const blank=await f.snap();assert.deepEqual(f.get(blank).scenes,[]);
  await fs.writeFile(f.file('s.jsonl'),lines(event('x',500)));
  const old=await f.snap(blank);
  const next=await f.snap(old,{overrides:{'openai/gpt-6-luna':{input:1,output:1,cacheRead:1,cacheWrite:1}}});
  assert.equal(next.stats.rebuilt,1);assert.equal(f.get(next).totals.customTokens,503);
  assert.equal(f.get(old).totals.customTokens,0);
});
test('memory ledgers advance across month boundaries and require revalidation after edits',async t=>{
 const f=await fixture(t);
 const record=(id,n)=>({id,source:'memory-extract',provider:'openai',model:'gpt-6-luna',timestamp:stamp,usage:{input:n,output:1}});
 const l1=join(f.ledgerDir,'memory-extract-2026-11.jsonl'),l2=join(f.ledgerDir,'memory-extract-2026-12.jsonl');
 await fs.writeFile(l1,lines(record('a',1)));
 let snapshot=await f.snap();
 await fs.writeFile(l2,lines(record('a',1),record('b',10)));
 snapshot=await f.snap(snapshot);
 assert.equal(snapshot.stats.decoded,2);assert.equal(snapshot.stats.appended,1);
 assert.equal(f.get(snapshot).totals.totalTokens,13);
 await fs.appendFile(l2,lines(record('c',20)));
 snapshot=await f.snap(snapshot);
 assert.equal(snapshot.stats.decoded,1);assert.equal(f.get(snapshot).totals.totalTokens,34);
 await fs.writeFile(l2,lines(record('a',1),record('b',40),record('c',20),record('d',4)));
 snapshot=await f.snap(snapshot);
 assert.equal(snapshot.stats.decoded,5);
 reconcile(f.get(snapshot),await reference(f.opts));
 await fs.writeFile(l1,lines(record('a',7)));
 snapshot=await f.snap(snapshot);reconcile(f.get(snapshot),await reference(f.opts));
});
test('damaged compressed archive retains verified mirror once with explicit source error',async t=>{
 const f=await fixture(t);await rich(f);
 const db=f.database();
 db.exec("UPDATE session_transcript_archives SET archive_blob=x'0001'");
 db.close();
 await fs.writeFile(f.file('archive.jsonl.reset.zst'),zstdCompressSync(Buffer.from(lines(event('fourth',{input:2,output:1,cacheWrite:30})))));
 const d=f.get(await f.snap());
 assert.equal(d.complete,false); assert.ok(d.sourceErrors.some(x=>x.code==='archive_decode_failed'));
 reconcile(d,await reference(f.opts));
});
test('conflicting QQ mappings are not attributed, undated gaps respect model and scope',async t=>{
 const f=await fixture(t);await rich(f);
 const db=f.database();db.prepare('INSERT INTO session_nodes VALUES(?,?)').run('one',gb);db.close();
 const miss=event('no-time',10,'openai-api');delete miss.timestamp;
 await fs.writeFile(f.file('orphan.jsonl'),lines(miss));
 const s=await f.snap();
 assert.equal(f.get(s,{scope:'group'}).totals.totalTokens,136);
 assert.equal(f.get(s,{scope:'other'}).untimestampedEntries,1);
 assert.equal(f.get(s,{scope:'other',model:'openai/gpt-6-luna'}).untimestampedEntries,0);
 assert.equal(f.get(s,{scope:'other',model:'openai-api/gpt-6-luna'}).untimestampedEntries,1);
});
test('concurrent reads that straddle midnight get separate days even before the first scan resolves',async t=>{
 const f=await fixture(t);await rich(f);let clock=stamp-1,release,calls=0;
 const barrier=new Promise(resolve=>{release=resolve});
 const service=createUsageService({indexed:true,now:()=>clock,load:async p=>{
   ++calls;if(calls===1)await barrier;
   return loadUsageEstimate({...f.opts,...p});
 }});
 const yesterday=service.get({days:1,scope:'group'});clock++;
 const today=service.get({days:1,scope:'group'});release();
 const [a,b]=await Promise.all([yesterday,today]);
 assert.equal(calls,2);assert.equal(a.totals.totalTokens,0);assert.equal(b.totals.totalTokens,400142);
 assert.equal(a.range.endMs,b.range.startMs);
});
test('lost source serves previously verified results as stale until recovery',async t=>{
 const f=await fixture(t);await rich(f);
 const service=createUsageService({indexed:true,now:()=>stamp,load:p=>loadUsageEstimate({...f.opts,...p})});
 const input={days:1,scope:'direct'};
 const first=await service.get(input);
 const dbpath=f.file('cold.jsonl.zst'),tmp=f.file('temporarily-absent');
 await fs.rename(dbpath,tmp);
 const second=await service.get(input,{refresh:true});
 assert.equal(second.refresh.status,'stale'); assert.equal(second.totals.totalTokens,first.totals.totalTokens);
 await fs.rename(tmp,dbpath);
 const third=await service.get(input);
 assert.equal(third.refresh.status,'fresh');assert.equal(third.totals.totalTokens,first.totals.totalTokens);
});

test('known ledger disappearance and SQLite disappearance are stale, never fresh zero; first absent ledger is optional',async t=>{
 const f=await fixture(t);
 const hidden=join(f.stateDir,'hidden-ledger');
 await fs.rename(f.ledgerDir,hidden);
 const initial=await f.snap();assert.deepEqual(initial.sourceErrors,[]);
 await fs.rename(hidden,f.ledgerDir);
 await rich(f);
 let captured;
 const service=createUsageService({indexed:true,now:()=>stamp,load:async p=>(captured=await loadUsageEstimate({...f.opts,...p}))});
 const current=await service.get({days:30,scope:'memory'});assert.equal(current.totals.totalTokens,6);
 await fs.rename(f.ledgerDir,hidden);
 let lost=await service.get({days:30,scope:'memory'},{refresh:true});
 assert.equal(lost.refresh.status,'stale');assert.equal(lost.complete,false);assert.equal(lost.totals.totalTokens,6);
 assert.ok(captured.sourceErrors.some(e=>e.code==='ledger_unavailable'));
 await fs.rename(hidden,f.ledgerDir);
 const restored=await service.get({days:30,scope:'group'});
 assert.equal(restored.refresh.status,'fresh');
 const src=join(f.stateDir,'agents','main','agent','openclaw-agent.sqlite');
 await fs.rename(src,src+'.hidden');
 lost=await service.get({days:30,scope:'group'},{refresh:true});
 assert.equal(lost.refresh.status,'stale');assert.equal(lost.complete,false);assert.equal(lost.totals.totalTokens,restored.totals.totalTokens);
 assert.ok(captured.sourceErrors.some(e=>e.code==='database_unavailable'));
 await fs.rename(src+'.hidden',src);
 assert.equal((await service.get({days:30,scope:'group'})).refresh.status,'fresh');
});
test('embedded single line over limit with trailing LF, oversized event_json, multibyte file, valid next lines retained',async t=>{
 const f=await fixture(t);
 const db=f.database();
 db.exec('CREATE TABLE transcript_events(session_id TEXT,seq INTEGER,event_json TEXT,PRIMARY KEY(session_id,seq));CREATE TABLE session_transcript_archives(session_id TEXT,archive_name TEXT,archive_blob BLOB,encoding TEXT);');
 const row=JSON.stringify({...event('oversized',7),message:{...event('oversized',7).message,content:'x'.repeat(16*1024*1024+32)}})+'\n';
 db.prepare('INSERT INTO session_transcript_archives VALUES(?,?,?,NULL)').run('one','synthetic.jsonl',Buffer.from(row+lines(event('a',3))));
 db.prepare('INSERT INTO transcript_events VALUES(?,?,?)').run('two',1,row);
 db.prepare('INSERT INTO transcript_events VALUES(?,?,?)').run('two',2,JSON.stringify(event('b',4)));
 db.close();
 const utf=JSON.stringify({...event('too-big',7),message:{...event('too-big',7).message,content:'天'.repeat(5600000)}})+'\n';
 await fs.writeFile(f.file('regular.jsonl'),utf+lines(event('c',5)));
 const s=await f.snap(),d=f.get(s);
 assert.equal(d.complete,false);assert.equal(s.stats.decoded,3);
 assert.equal(d.totals.totalTokens,21);
 for(const src of ['file','archive','sqlite'])assert.ok(d.sourceErrors.some(e=>e.source===src&&e.code==='record_too_large'),src);
});
test('uncompressed 18 MiB embedded archive in chunks and UTF-8 split across a chunk boundary',async t=>{
 const f=await fixture(t);
 const db=f.database();
 db.exec('CREATE TABLE transcript_events(session_id TEXT,seq INTEGER,event_json TEXT,PRIMARY KEY(session_id,seq));CREATE TABLE session_transcript_archives(session_id TEXT,archive_name TEXT,archive_blob BLOB,encoding TEXT);');
 const make=i=>{const e=event('event-'+i,17);e.message.content='活'.repeat(43691);return JSON.stringify(e)+'\n';};
 const bytes=Buffer.from(Array.from({length:144},(_,i)=>make(i)).join(''));
 assert.ok(bytes.length>16*1024*1024);
 db.prepare('INSERT INTO session_transcript_archives VALUES(?,?,?,?)').run('one','synthetic.jsonl',bytes,'identity');
 db.close();
 const s=await f.snap(),d=f.get(s);
 assert.deepEqual(s.sourceErrors,[]);assert.equal(s.stats.decoded,144);assert.equal(d.complete,true);assert.equal(d.totals.totalTokens,144*20);
});

// Evaluate the registered handler and its real service factory with isolated synthetic paths.
// No listening socket, production process, account or machine configuration is needed.
test('cost route shares scans between overview, detail and explicit model and group filters', async t => {
  const f = await fixture(t);
  await rich(f);
  const aliasFile = join(f.stateDir, 'aliases.json');
  await fs.writeFile(aliasFile, JSON.stringify({ [ga]: '演示群甲', [gb]: '演示群乙' }));
  const src = await fs.readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  const { runInNewContext } = await import('node:vm');
  const line = prefix => src.split('\n').find(s => s.trimStart().startsWith(prefix));
  const route = line('"GET /api/usage/cost":').trim().slice('"GET /api/usage/cost":'.length).replace(/,$/, '');
  const service = line('const usageEstimateService =');
  let scans = 0;
  const get = runInNewContext([line('const qi ='), service, '(' + route + ')'].join('\n'), {
    process: { env: { HOSINO_USAGE_STATE_DIR: f.stateDir, HOSINO_USAGE_LEDGER_DIR: f.ledgerDir } },
    ALIASES: aliasFile,
    loadUsageEstimate: params => { scans++; return loadUsageEstimate(params); },
    createUsageService: params => createUsageService({ ...params, now: () => stamp }),
  });
  const request = query => get({ searchParams: new URLSearchParams(query) });
  const summary = await request({ days: '30' });
  assert.ok(!('choices' in summary || 'scenes' in summary || 'filters' in summary));
  const detail = await request({ detail: '1', days: '7' });
  const scope = detail.choices.scopes.find(s => s.label === '演示群乙').scope;
  assert.equal(scope, key(gb));
  assert.equal(detail.totals.totalTokens, summary.totals.totalTokens);
  const model = 'openai-api/gpt-6-luna';
  const selected = await request({ detail: '1', scope, model, startDate: '2026-12-27', endDate: '2026-12-27' });
  assert.deepEqual(selected.filters, { scope, model });
  assert.equal(selected.totals.totalTokens, 103);
  assert.equal(selected.days, 1);
  assert.equal(scans, 1);
  await assert.rejects(request({ scope: gb }), { http: 400 });
  await assert.rejects(request({ model: 'invalid' }), { http: 400 });
  await assert.rejects(request({ startDate: '2026-02-31', endDate: '2026-03-01' }), { http: 400 });
  assert.equal(scans, 1);
  await fs.writeFile(aliasFile, JSON.stringify({ [gb]: '演示群改名' }));
  const changed = await request({ detail: '1', refresh: '1', scope, model });
  assert.equal(scans, 2);
  assert.equal(changed.scenes[0].label, '演示群改名');
  assert.equal(changed.scenes[0].scope, scope);
  for (const raw of [a, b, c, privateBody, 'agent:main', 'archive.jsonl']) assert.ok(!JSON.stringify(changed).includes(raw));
});

test('legacy SQLite TEXT archives use byte offsets and keep multibyte records intact', async t => {
  const f = await fixture(t);
  const db = f.database();
  db.exec('CREATE TABLE transcript_events(session_id TEXT,seq INTEGER,event_json TEXT,PRIMARY KEY(session_id,seq));' +
    'CREATE TABLE session_transcript_archives(session_id TEXT,archive_name TEXT,archive_blob BLOB,encoding TEXT);');
  const first = event('legacy-text-1', 4);
  first.message.content = '例'.repeat(350000);
  const raw = lines(first, event('legacy-text-2', 6));
  db.prepare('INSERT INTO session_transcript_archives VALUES(?,?,?,?)').run('legacy', 'legacy.jsonl', raw, 'identity');
  db.close();
  const index = await f.snap();
  const result = f.get(index);
  assert.deepEqual(index.sourceErrors, []);
  assert.equal(index.stats.decoded, 2);
  assert.equal(result.totals.totalTokens, 16);
  assert.equal(result.complete, true);
});

test('configured price file reprices the same records and invalid changes retain the prior estimate', async t => {
  const f = await fixture(t);
  await fs.writeFile(f.file('price.jsonl'), lines(event('price', 100)));
  const priceFile = join(f.stateDir, 'fixture-prices.json');
  const writePrice = input => fs.writeFile(priceFile, JSON.stringify({
    'openai/gpt-6-luna': { input, output: 1, cacheRead: 2, cacheWrite: 1 },
  }));
  const service = createUsageService({
    indexed: true, now: () => stamp,
    load: params => loadUsageEstimate({ ...f.opts, ...params, priceFile }),
  });
  await assert.rejects(service.get({ days: 1 }), { http: 503 });
  await writePrice(3);
  const first = await service.get({ days: 1 });
  assert.equal(first.complete, true);
  assert.equal(first.totals.customTokens, 103);
  approx(first.totals.totalCost, 305 / 1e6, 'initial custom price');
  await writePrice(-1);
  const stale = await service.get({ days: 1 }, { refresh: true });
  assert.equal(stale.refresh.status, 'stale');
  assert.equal(stale.complete, false);
  assert.equal(stale.totals.totalCost, first.totals.totalCost);
  await writePrice(5);
  const next = await service.get({ days: 1 });
  assert.equal(next.refresh.status, 'fresh');
  assert.equal(next.totals.customTokens, first.totals.customTokens);
  approx(next.totals.totalCost, 505 / 1e6, 'updated custom price');
  assert.ok(!JSON.stringify(next).includes('fixture-prices.json'));
});

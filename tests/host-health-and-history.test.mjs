import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHostHealthSampler, normalizeHostHealth } from '../host-health.mjs';
import { createLinkReachability } from '../link-reachability.mjs';
import { createLineHistory } from '../line-history.mjs';

const sample = sampledAt => ({sampledAt, status:'reachable', httpStatus:200, delayMs:7});
const start = 1_700_000_000_000;
const sampleUrl = 'https://sample.invalid/observations';
const outgoing = 'losAngelesToBeijing';
const incoming = 'beijingToLosAngeles';
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'line-history-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  return join(dir, 'history.jsonl');
}

test('unconfigured and invalid endpoints do not request a sample or expose old history', async t => {
  const filename = fixture(t);
  const db = createLineHistory(filename);
  db.record({[incoming]:sample(start)},start);
  let requests=0;
  for(const url of [undefined, 'not a URL', 'http://sample.invalid/', sampleUrl+'#test', 'https://sample.invalid:0/']) {
    const check = createLinkReachability({sampleUrl:url,historyPath:filename,clock:()=>start,fetch:()=>requests++});
    assert.equal(check.configured,false);
    assert.equal((await check()).configured,false);
    assert.equal(check.getRemoteHealth().status,'unconfigured');
    assert.equal(check.getHistory().storageStatus,'unconfigured');
    assert.deepEqual(check.getHistory().directions[incoming],[]);
  }
  assert.equal(requests,0);
});

test('remote link and host reuse one request, keep the last valid sample and age independently', async t => {
  let now=start, count=0;
  const filename=fixture(t);
  let body = JSON.stringify({...sample(now),host:{sampledAt:now,cpuPercent:43,privateField:'discard'}});
  const check=createLinkReachability({sampleUrl,historyPath:filename,clock:()=>now,fetch:async()=>{
    count++;
    return {reverse:sample(now), body};
  }});
  assert.equal(check.getRemoteHealth().status,'pending');
  await Promise.all([check(),check()]);
  assert.equal(count,1);
  assert.equal(check.getRemoteHealth().metrics.cpuPercent,43);
  assert.equal(check.getRemoteHealth().status,'sampled');
  assert.ok(!JSON.stringify(check.getRemoteHealth()).includes('discard'));
  assert.doesNotMatch(readFileSync(filename,'utf8'),/cpuPercent|discard|sample\.invalid/);
  now+=60_000;
  body=JSON.stringify({...sample(now),host:{sampledAt:start,cpuPercent:90}});
  await check();
  assert.equal(check.getRemoteHealth().metrics.cpuPercent,43);
  now+=185_000;body='not-json';
  assert.equal((await check()).directions[incoming].status,'reachable');
  assert.equal(check.getRemoteHealth().status,'stale');
  now+=60_000;
  assert.equal((await check()).directions[incoming].status,'stale');
  const history=check.getHistory();
  assert.equal(history.directions[incoming].length,2);
  assert.equal(history.directions[outgoing].length,4);
  assert.equal(history.generatedAt,now);
  const reload=createLinkReachability({sampleUrl,historyPath:filename,clock:()=>now,fetch:async()=>({reverse:sample(now),body})});
  assert.deepEqual(reload.getHistory(),history);
  assert.equal((await reload()).directions[incoming].sampledAt,start+60_000);
  assert.equal(reload.getRemoteHealth().status,'pending');
});

test('remote host values allow known fields only and ignore out-of-range clocks and counters',()=>{
  assert.equal(normalizeHostHealth({...sample(start),cpuPercent:101},start),null);
  assert.equal(normalizeHostHealth({sampledAt:start+30_001,load:[0,0,1]},start),null);
  const m=normalizeHostHealth({sampledAt:start,swap:{total:0,available:0},memory:{total:10,available:12},cpuPercent:-1},start);
  assert.equal(m.memory.available,null);assert.equal(m.cpuPercent,null);
  assert.deepEqual(m.swap,{total:0,available:0});
});

test('local counters use Linux CPU deltas and available bytes and tolerate unsupported metrics',()=>{
  let changed=false;
  const readFile=file=>({
    '/proc/stat':changed?'cpu 100 0 50 150 0 0 0 0 20':'cpu 50 0 25 125 0 0 0 0 10',
    '/proc/meminfo':'MemTotal: 100 kB\nMemAvailable: 50 kB\nSwapTotal: 4 kB\nSwapFree: 1 kB\n',
    '/proc/loadavg':'0.23 0.68 0.41 1/3 1234',
    '/proc/uptime':'42.0 102.0',
  })[file];
  const statfs=file=>({blocks:100,bavail:5,bsize:1024,files:200,ffree:40,type:file==='/tmp'?0x01021994:0});
  const run=createHostHealthSampler({readFile,clock:()=>start,statfs});
  changed=true;const m=run();
  assert.equal(m.cpuPercent,75);assert.equal(m.memory.available,51200);assert.equal(m.swap.available,1024);
  assert.equal(m.tmp.isTmpfs,true);assert.equal(m.disk.inodesAvailable,40);assert.equal(m.uptimeSec,42);
  const unsupported=()=>{throw new Error('unavailable')};
  assert.equal(createHostHealthSampler({readFile:unsupported,statfs:unsupported})(),null);
});

test('minute deduplication, bounded history, damaged tails and unavailable storage',t=>{
  const filename=fixture(t);
  writeFileSync(filename,'{"partial":');
  const db=createLineHistory(filename);
  const step=60_000;
  for(let i=0;i<=1450;i++){
    const now=start+i*step;
    const m=sample(now);
    db.record({[incoming]:m,[outgoing]:m},now);
    db.record({[incoming]:m},now);
  }
  const end=start+1450*step;
  const expected=db.getHistory(end);
  assert.equal(expected.directions[incoming].length,1440);
  assert.equal(expected.directions[outgoing].length,1440);
  assert.deepEqual(createLineHistory(filename).getHistory(end),expected);
  assert.doesNotMatch(readFileSync(filename,'utf8'),/partial/);
  const bad=createLineHistory(join(filename,'missing'));
  bad.record({[outgoing]:sample(start)},start);
  assert.equal(bad.getHistory(start).storageStatus,'memory_only');
  assert.equal(bad.getHistory(start).directions[outgoing].length,1);
  assert.equal(bad.getHistory(start+1440*step).directions[outgoing].length,0);
});

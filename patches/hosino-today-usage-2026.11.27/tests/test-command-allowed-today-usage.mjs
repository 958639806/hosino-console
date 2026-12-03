import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Apply the shipped diff to the shipped guard in an isolated fixture.
const publishedGuard = new URL('../../openclaw/plugins/qq-group-owner-guard/execution-policy.mjs', import.meta.url);
const patch = new URL('../patches/qq-group-owner-guard-execution-policy.mjs.diff', import.meta.url);
const fixtureWorkspace = '/fixtures/hosino/workspace';
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'hosino-guard-'));
async function loadPatchedGuard() {
  try {
    const target = path.join(fixture, 'plugins', 'qq-group-owner-guard', 'execution-policy.mjs');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, fs.readFileSync(publishedGuard, 'utf8').replaceAll('\r\n', '\n'));
    execFileSync('git', ['-c', 'core.autocrlf=false', 'apply', fileURLToPath(patch)], { cwd: fixture });
    const matcher = path.join(fixture, 'matcher.mjs');
    fs.writeFileSync(matcher, 'export function r() { throw new Error("tool matcher is outside this fixture"); }\n');
    const source = fs.readFileSync(target, 'utf8')
      .replace('__HS_OPENCLAW_PKG__/dist/tool-policy-match-COwlx5YS.mjs', pathToFileURL(matcher).href)
      .replace('__HS_OPENCLAW_HOME__/workspace', fixtureWorkspace);
    fs.writeFileSync(target, source);
    return await import(pathToFileURL(target).href);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
}
const { commandAllowed, todayUsageArgsAllowed, isTodayUsageNode, WORKSPACE } = await loadPatchedGuard();
const script = path.posix.join(WORKSPACE, 'scripts/today_usage.mjs');
const fixturePaths = new Set([WORKSPACE, script, path.posix.join(WORKSPACE, 'scripts/baidu_search.py')]);
const io = {
  realpathSync(name) {
    if (fixturePaths.has(name)) return name;
    throw new Error('fixture path not found');
  },
};

function allowed(cmd, extra = {}) {
  return commandAllowed({ cmd, workdir: WORKSPACE, ...extra }, io);
}

test('todayUsage helpers accept only help or no args', () => {
  assert.equal(isTodayUsageNode('node'), true);
  assert.equal(isTodayUsageNode('/usr/bin/node'), true);
  assert.equal(isTodayUsageNode('python3'), false);
  assert.equal(todayUsageArgsAllowed([]), true);
  assert.equal(todayUsageArgsAllowed(['--help']), true);
  assert.equal(todayUsageArgsAllowed(['-h']), true);
  assert.equal(todayUsageArgsAllowed(['--date', '2026-11-27']), false);
  assert.equal(todayUsageArgsAllowed(['--state-dir=/tmp']), false);
});

test('commandAllowed allows node today_usage.mjs and no other node scripts', () => {
  assert.equal(allowed('node scripts/today_usage.mjs'), true);
  assert.equal(allowed('nodejs scripts/today_usage.mjs'), true);
  assert.equal(allowed('/usr/bin/node scripts/today_usage.mjs'), true);
  assert.equal(allowed('/usr/bin/node ' + script), true);
  assert.equal(allowed('node scripts/today_usage.mjs --help'), true);
  assert.equal(allowed('node scripts/today_usage.mjs -h'), true);
  assert.equal(allowed('node scripts/today_usage.mjs --date 2026-11-27'), false);
  assert.equal(allowed('node scripts/today_usage.mjs --state-dir /tmp'), false);
  assert.equal(allowed('python3 scripts/today_usage.mjs'), false);
  assert.equal(allowed('node scripts/baidu_search.py --short hello'), false);
  assert.equal(allowed('node scripts/today_usage.mjs', { env: { FOO: '1' } }), false);
  assert.equal(allowed('node scripts/today_usage.mjs', { elevated: true }), false);
  assert.equal(allowed('node scripts/today_usage.mjs; id'), false);
  assert.equal(allowed('node scripts/today_usage.mjs && id'), false);
});

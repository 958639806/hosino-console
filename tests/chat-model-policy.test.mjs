import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { rootCertificates } from 'node:tls';
import bcrypt from 'bcryptjs';
import { WebSocketServer } from 'ws';
import { chatRouteSelector, readModelCatalog } from '../model-status.mjs';

const root = path.resolve(import.meta.dirname, '..');

test('direct API entries require the effective chat model grant', () => {
  const cfg = { agents: { defaults: { modelPolicy: { allow: ['openai-api/gpt-*'] }, systemAgent: { agentId: 'main' } }, entries: { main: {} } } };
  const catalog = { models: [{ provider: 'alias-source', id: 'resolved' }, { provider: 'openai-api', id: 'gpt-blocked', manualSelectionAllowed: false }] };
  const allowed = chatRouteSelector(cfg, catalog);
  assert.equal(allowed('alias-source/resolved'), true);
  assert.equal(allowed('openai-api/gpt-blocked', true), false);
  assert.equal(allowed('openai-api/gpt-new', true), true);
  assert.equal(allowed('openai-api/other', true), false);
  assert.equal(allowed('unrelated/model'), false);
  assert.equal(chatRouteSelector(cfg, { ...catalog, modelSelectionPolicy: { restricted: true } })('openai-api/gpt-new', true), false);
  cfg.agents.defaults.modelPolicy = { allow: [] };
  assert.equal(chatRouteSelector(cfg, catalog)('unrelated/model'), true);
  assert.equal(chatRouteSelector(cfg, null)('openai-api/gpt-new', true), false);
});

test('catalog fallback retains session scope when includeDetails is unsupported', async () => {
  const requests = [];
  const sessionKey = 'agent:test:contract';
  await readModelCatalog(async (method, params) => {
    assert.equal(method, 'models.list');
    requests.push(params);
    if (params.includeDetails) throw Object.assign(new Error("unexpected property 'includeDetails'"), { code: 'INVALID_REQUEST' });
    return { models: [] };
  }, sessionKey);
  assert.deepEqual(requests, [{ includeDetails: true, sessionKey }, { sessionKey }]);
  let attempts = 0;
  await assert.rejects(readModelCatalog(async () => {
    attempts++;
    throw Object.assign(new Error('session is inaccessible'), { code: 'INVALID_REQUEST' });
  }, sessionKey), /inaccessible/);
  assert.equal(attempts, 1);
});

test('model management and native CLI enforce chat policy on create, apply, rollback and resume', { timeout: 20_000 }, async t => {
  // Each child uses a disposable installation so audit logs, backups and CLI history stay local to the test.
  const dir = await mkdtemp(path.join(tmpdir(), 'hosino-chat-policy-'));
  const sessionKey = 'agent:test:contract';
  const cliId = '1a2b3c4d5e6f7890';
  const cliDir = path.join(dir, 'data', 'cli');
  const backupDir = path.join(dir, 'backups', 'model-manage');
  const backupId = '2000-01-01T00-00-00-000Z-abc123';
  let child, closed, gateway;
  t.after(async () => {
    if (child) { child.kill(); await closed; }
    if (gateway) {
      for (const socket of gateway.clients) socket.terminate();
      await new Promise(resolve => gateway.close(resolve));
    }
    await rm(dir, { recursive: true, force: true });
  });
  for (const name of await readdir(root)) {
    if (/\.[cm]js$/.test(name)) await copyFile(path.join(root, name), path.join(dir, name));
  }
  const config = path.join(dir, 'openclaw.json');
  const cert = path.join(dir, 'test-ca.pem');
  await writeFile(config, JSON.stringify({ gateway: { auth: { token: 'FAKE_TEST_GATEWAY_TOKEN' } } }));
  await writeFile(cert, rootCertificates[0]);
  await mkdir(cliDir, { recursive: true });
  await writeFile(path.join(cliDir, cliId + '.json'), JSON.stringify({ id: cliId, tool: 'antigravity', model: 'claude-sonnet-5-5' }));
  await writeFile(path.join(cliDir, cliId + '.jsonl'), JSON.stringify({ role: 'assistant', text: 'saved earlier' }) + '\n');
  await mkdir(backupDir, { recursive: true });
  await writeFile(path.join(backupDir, backupId + '.json'), JSON.stringify({ diff: [{ keys: ['agents', 'defaults', 'model', 'primary'], before: 'local/private', after: 'local/current' }] }));

  let manualTestAllowed = true;
  let thinkingLevel = 'low';
  const thinkingLevels = [{ id: 'off', label: 'Disabled' }, { id: 'low', label: 'Low' }];
  const seen = [];
  const modelConfig = {
    models: { providers: { local: { models: [{ id: 'private' }, { id: 'test' }] } } },
    agents: { defaults: { models: { 'local/test': {} }, model: { primary: 'local/current', fallbacks: [] }, modelPolicy: { allow: ['local/test'] } } },
  };
  gateway = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(gateway, 'listening');
  gateway.on('connection', socket => {
    let policyCap = false;
    socket.send(JSON.stringify({ type: 'event', event: 'connect.challenge', payload: {} }));
    socket.on('message', raw => {
      const { id, method, params } = JSON.parse(raw);
      seen.push({ method, params });
      if (method === 'connect') policyCap = params.caps?.includes('model-selection-policy') === true;
      if (method === 'sessions.patch') {
        assert.deepEqual(params, { key: sessionKey, thinkingLevel: 'off' });
        thinkingLevel = params.thinkingLevel;
      }
      const responses = {
        'sessions.patch': { ok: true },
        'sessions.list': { sessions: [{ key: sessionKey, thinkingLevel, thinkingLevels }], totalCount: 1 },
        connect: { type: 'hello-ok', protocol: 4, features: { methods: [] } },
        'models.list': { models: [
          { provider: 'local', id: 'auto', available: true, ...(policyCap && { manualSelectionAllowed: false }) },
          { provider: 'local', id: 'test', thinkingLevels, ...(policyCap && { manualSelectionAllowed: manualTestAllowed }) },
        ], ...(policyCap && { modelSelectionPolicy: { restricted: true, defaultModel: null } }) },
        'config.get': { valid: true, config: modelConfig, hash: 'fixture' },
        'config.schema.lookup': { reloadKind: 'hot' },
        'models.authStatus': { providers: [] },
        'secrets.store.list': { entries: [] },
      };
      const ok = Object.hasOwn(responses, method);
      socket.send(JSON.stringify({ type: 'res', id, ok, ...(ok ? { payload: responses[method] } : { error: { code: 'INVALID_REQUEST', message: 'unexpected method' } }) }));
    });
  });
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const password = randomUUID();
  child = spawn(process.execPath, ['--import', new URL('./helpers/network-guard.mjs', import.meta.url).href, path.join(dir, 'server.mjs')], {
    cwd: dir, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, NODE_PATH: path.join(root, 'node_modules'), HOME: dir, USERPROFILE: dir, PORT: String(port),
      OPENCLAW_CONFIG: config, OPENCLAW_HOME: dir, HOSINO_QUIET_WINDOW: 'off', LOGIN_HASH: await bcrypt.hash(password, 4),
      HOSINO_CLI_HOME: dir, HOSINO_CLI_DISABLED_MODEL_FAMILIES: 'claude,GROK,mimo', AGY_DEFAULT_MODEL: 'claude-sonnet-5-5',
      GATEWAY_URL: `ws://127.0.0.1:${gateway.address().port}`, GATEWAY_CERT: cert },
  });
  closed = once(child, 'close');
  let output = '';
  await Promise.race([new Promise(resolve => child.stdout.on('data', chunk => {
    output += chunk.toString();
    if (output.includes('hosino-console on')) resolve();
  })), closed.then(([code]) => { throw new Error(`console exited during startup (${code})`); })]);
  const headers = { origin: base, 'x-hs': '1', 'content-type': 'application/json' };
  const post = (endpoint, payload) => fetch(base + endpoint, { method: 'POST', headers, body: JSON.stringify(payload) });
  const auth = await post('/api/login', { password });
  assert.equal(auth.status, 200);
  headers.cookie = auth.headers.get('set-cookie').split(';')[0];
  async function get(endpoint) {
    const response = await fetch(base + endpoint, { headers });
    assert.equal(response.status, 200);
    return response.json();
  }
  async function denied(promise, status) {
    const response = await promise;
    assert.equal(response.status, status);
    assert.equal((await response.json()).code, 'model_policy_denied');
  }
  const catalog = await get('/api/models?sessionKey=' + encodeURIComponent(sessionKey));
  assert.equal(catalog.models[0].manualSelectionAllowed, false);
  assert.deepEqual(catalog.models.find(m => m.id === 'test').thinkingLevels, thinkingLevels);
  const before = (await get('/api/sessions')).sessions[0];
  assert.equal(before.thinkingLevel, 'low');
  assert.deepEqual(before.thinkingLevels, thinkingLevels);
  assert.equal((await post('/api/patch', { key: sessionKey, thinkingLevel: 'off' })).status, 200);
  assert.equal((await get('/api/sessions')).sessions[0].thinkingLevel, 'off');
  assert.deepEqual(catalog.modelSelectionPolicy, { restricted: true, defaultModel: null });
  assert.ok(seen.some(r => r.method === 'models.list' && r.params.sessionKey === sessionKey));
  const managed = await get('/api/models/manage');
  assert.deepEqual(managed.providers[0].models.map(m => m.ref), ['local/test']);
  const plan = ops => post('/api/models/manage/plan', { ops });
  await denied(plan([{ op: 'setPrimary', ref: 'local/private' }]), 409);
  await denied(plan([{ op: 'setFallbacks', refs: ['local/private'] }]), 409);
  const permitted = await plan([{ op: 'setPrimary', ref: 'local/test' }]);
  assert.equal(permitted.status, 200);
  const { planId } = await permitted.json();
  manualTestAllowed = false;
  await denied(post('/api/models/manage/apply', { planId, confirm: true }), 409);
  await denied(post('/api/models/manage/rollback', { backupId, dryRun: true }), 409);
  assert.ok(!seen.some(r => r.method === 'config.patch'));
  assert.ok(!(await get('/api/cli/tools')).some(tool => tool.id === 'claude'));
  for (const [tool, model] of [['claude', null], ['codex', 'grok-4.7'], ['antigravity', 'MiMo-v2.6-pro'], ['antigravity', null]]) {
    await denied(post('/api/cli/sessions', { tool, model }), 403);
  }
  for (const model of ['gemini-3.8-flash', 'grokking', 'mimosa', 'unrelated-claude']) {
    const response = await post('/api/cli/sessions', { tool: 'antigravity', model });
    assert.equal((await response.json()).code, 'not_installed'); // permitted by policy, CLI absent in fixture
  }
  const history = '/api/cli/sessions/' + cliId;
  await denied(post(history + '/run', { prompt: 'keep going' }), 403);
  assert.deepEqual((await get(history)).messages.map(m => m.text), ['saved earlier']);
});

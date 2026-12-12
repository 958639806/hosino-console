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
  const lunaKey = 'agent:billing:session-luna';
  const unrelatedKey = 'agent:billing:session-api';
  const profileId = 'openai:fixture-owner@example.test';
  let lunaNativeOff = false;
  let lunaLocked = false;
  let failEmbeddedPatch = false;
  let readback = { thinkingLevel: 'off', agentRuntime: { id: 'openclaw', source: 'session' } };
  let holdDescription;
  let billingProfiles = [{ profileId, type: 'oauth', status: 'ok', source: 'saved' }];
  let billingApiKey;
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
      if (method === 'sessions.patch' && params.key === sessionKey) {
        assert.deepEqual(params, { key: sessionKey, thinkingLevel: 'off' });
        thinkingLevel = params.thinkingLevel;
      }
      if (method === 'sessions.patch' && params.key === lunaKey && failEmbeddedPatch) {
        socket.send(JSON.stringify({ type: 'res', id, ok: false, error: {
          code: 'INVALID_REQUEST', message: 'auth failure for ' + profileId,
        } }));
        return;
      }
      if (method === 'sessions.describe' && params.key === lunaKey && holdDescription) {
        const hold = holdDescription;
        holdDescription = null;
        hold.resolve(() => socket.send(JSON.stringify({ type: 'res', id, ok: true, payload: { session: {
          key: lunaKey, sessionId: 'billing-session-id', model: 'gpt-6-luna', modelProvider: 'openai',
        } } })));
        return;
      }
      const billingSession = params.key === lunaKey || params.key === unrelatedKey ? {
        sessionId: 'billing-session-id',
        authProfileOverride: profileId,
        modelProvider: params.key === lunaKey ? 'openai' : 'openai-api',
        model: 'gpt-6-luna',
        runtimeSelectionLocked: lunaLocked,
        ...readback,
      } : null;
      const responses = {
        'chat.send': { status: 'started', runId: params.idempotencyKey },
        'chat.history': { sessionKey, messages: Array.from({ length: 120 }, (_, i) => ({
          role: 'assistant', content: 'fixture ' + i, timestamp: i + 1, __openclaw: { id: 'msg-' + i },
        })) },
        'sessions.patch': { ok: true, entry: { authProfileOverride: profileId } },
        'sessions.describe': { session: billingSession },
        'sessions.list': { sessions: [{ key: sessionKey, thinkingLevel, thinkingLevels, modelProvider: 'openai', model: 'gpt-6-luna',
          activeModelProvider: 'openai-api', activeModel: 'gpt-6-luna@' + profileId, authProfileOverride: profileId }], totalCount: 1 },
        connect: { type: 'hello-ok', protocol: 4, features: { methods: [] } },
        'models.list': { models: [
          { provider: 'local', id: 'auto', available: true, ...(policyCap && { manualSelectionAllowed: false }) },
          { provider: 'local', id: 'test', thinkingLevels, ...(policyCap && { manualSelectionAllowed: manualTestAllowed }) },
        ].concat([lunaKey, unrelatedKey].includes(params.sessionKey) ? [{
          provider: 'openai', id: 'gpt-6-luna', agentRuntime: { id: 'codex' },
          manualSelectionAllowed: true, thinkingLevels: lunaNativeOff ? thinkingLevels : [{ id: 'low' }],
        }] : []), ...(policyCap && { modelSelectionPolicy: { restricted: true, defaultModel: null } }) },
        'config.get': { valid: true, config: modelConfig, hash: 'fixture' },
        'config.schema.lookup': { reloadKind: 'hot' },
        'models.authStatus': { providers: params.agentId === 'billing' ? [{
          provider: 'openai', authProvider: 'openai', profiles: billingProfiles, apiKey: billingApiKey,
        }] : [] },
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
  assert.equal((await post('/api/patch', { key: lunaKey, thinkingLevel: 'off', lunaSubscriptionOff: true })).status, 401);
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
  assert.equal(before.modelProvider, 'openai');
  assert.equal(before.activeModelProvider, 'openai-api');
  assert.equal(before.activeModel, 'gpt-6-luna');
  assert.ok(!JSON.stringify(before).includes(profileId));
  assert.equal((await post('/api/patch', { key: sessionKey, thinkingLevel: 'off' })).status, 200);
  assert.equal((await get('/api/sessions')).sessions[0].thinkingLevel, 'off');
  assert.deepEqual(catalog.modelSelectionPolicy, { restricted: true, defaultModel: null });
  assert.ok(seen.some(r => r.method === 'models.list' && r.params.sessionKey === sessionKey));
  // Only the loopback gateway above receives these requests. No model turn is started.
  const message = { key: sessionKey, message: 'fixture', requestId: randomUUID() };
  const send = async fields => {
    const r = await post('/api/send', { ...message, ...fields });
    assert.equal(r.status, 200);
    return (await r.json()).runId;
  };
  const initialRun = await send();
  assert.equal(await send(), initialRun);
  assert.notEqual(await send({ message: 'another' }), initialRun);
  assert.notEqual(await send({ requestId: randomUUID() }), initialRun);
  assert.equal((await post('/api/send', { ...message, requestId: 'invalid' })).status, 400);
  const around = await get('/api/history?key=' + sessionKey + '&around=msg-50&limit=5');
  assert.deepEqual(around.messages.map(m => m.id), ['msg-48', 'msg-49', 'msg-50', 'msg-51', 'msg-52']);
  assert.equal(around.nextBefore, 'msg-48');
  assert.equal(around.nextAfter, 'msg-52');
  const recent = await get('/api/history?key=' + sessionKey + '&after=' + around.nextAfter + '&limit=2');
  assert.deepEqual(recent.messages.map(m => m.id), ['msg-53', 'msg-54']);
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

  const capability = key => get('/api/models?sessionKey=' + encodeURIComponent(key));
  const describeCount = () => seen.filter(r => r.method === 'sessions.describe' && r.params.key === lunaKey).length;
  const priorDescriptions = describeCount();
  const fresh = await capability(lunaKey);
  assert.equal(describeCount(), priorDescriptions + 1);
  assert.equal(fresh.lunaSubscriptionOffAvailable, true);
  assert.equal(fresh.sessionSelection.thinkingLevel, 'off');
  assert.equal(fresh.sessionSelection.activeModel, null);
  assert.equal(fresh.sessionSelection.activeModelProvider, null);
  assert.equal(fresh.sessionSelection.agentRuntime, 'openclaw');
  assert.ok(!JSON.stringify(fresh).includes(profileId));
  assert.equal((await capability(lunaKey)).lunaSubscriptionOffAvailable, true);
  assert.equal(seen.filter(r => r.method === 'models.authStatus' && r.params.agentId === 'billing').length, 1);

  const chooseOff = (fields = {}) => post('/api/patch', { key: lunaKey, thinkingLevel: 'off', lunaSubscriptionOff: true, ...fields });
  const lunaPatches = () => seen.filter(r => r.method === 'sessions.patch' && r.params.key === lunaKey).map(r => r.params);
  assert.equal((await chooseOff({ model: 'openai-api/gpt-6-luna' })).status, 400);
  assert.equal((await chooseOff({ agentRuntime: 'codex' })).status, 400);
  assert.equal((await chooseOff({ key: unrelatedKey })).status, 409);
  lunaLocked = true;
  assert.equal((await chooseOff()).status, 409);
  lunaLocked = false;
  lunaNativeOff = true;
  assert.equal((await capability(lunaKey)).lunaSubscriptionOffAvailable, undefined);
  lunaNativeOff = false;
  assert.equal(lunaPatches().length, 0);

  const initialProfiles = billingProfiles;
  for (const profiles of [
    [{ ...initialProfiles[0], type: 'api_key' }],
    [{ ...initialProfiles[0], profileId: 'openai:token-sharing-fixture' }],
    [...initialProfiles, { ...initialProfiles[0], profileId: 'openai:another' }],
  ]) {
    billingProfiles = profiles;
    assert.equal((await chooseOff()).status, 409);
  }
  billingProfiles = initialProfiles;
  billingApiKey = { source: 'env' };
  assert.equal((await chooseOff()).status, 409);
  billingApiKey = undefined;
  assert.equal(lunaPatches().length, 0);

  const saved = await chooseOff();
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { ok: true });
  assert.deepEqual(lunaPatches(), [{
    key: lunaKey, agentId: 'billing', expectedSessionId: 'billing-session-id',
    model: 'openai/gpt-6-luna@' + profileId, agentRuntime: 'openclaw', thinkingLevel: 'off',
  }]);
  assert.equal((await chooseOff({ key: unrelatedKey, model: 'openai/gpt-6-luna' })).status, 200);
  const ordinary = await post('/api/patch', { key: lunaKey, thinkingLevel: 'high' });
  assert.equal(ordinary.status, 200);
  assert.deepEqual(lunaPatches().at(-1), { key: lunaKey, thinkingLevel: 'high' });

  failEmbeddedPatch = true;
  const failed = await chooseOff();
  assert.equal(failed.status, 409);
  assert.ok(!(await failed.text()).includes(profileId));

  // The slower subscription path must not race another tab's model selection.
  failEmbeddedPatch = false;
  const priorCount = lunaPatches().length;
  holdDescription = Promise.withResolvers();
  const held = holdDescription.promise;
  const first = chooseOff({ verifySelection: true });
  const resume = await held;
  const concurrent = await post('/api/patch', { key: lunaKey, thinkingLevel: 'high' });
  assert.equal(concurrent.status, 409);
  assert.equal((await post('/api/patch', { key: unrelatedKey, thinkingLevel: 'low' })).status, 200);
  resume();
  assert.deepEqual(await (await first).json(), { ok: true, verification: 'confirmed' });
  assert.deepEqual(lunaPatches().slice(priorCount).map(p => p.thinkingLevel), ['off']);
  const verify = async fields => {
    const res = await post('/api/patch', { key: lunaKey, ...fields, verifySelection: true });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(!JSON.stringify(data).includes(profileId));
    assert.ok(!('verifySelection' in lunaPatches().at(-1)));
    return data.verification;
  };
  assert.equal(await verify({ thinkingLevel: 'high' }), 'mismatch');
  assert.equal(await verify({ model: 'openai-api/gpt-6-luna' }), 'mismatch');
  assert.equal(await verify({ agentRuntime: null }), 'mismatch');
  assert.equal(await verify({ model: null }), 'unavailable');
  readback = { modelOverrideSource: null, agentRuntime: { id: 'codex', source: 'model' } };
  assert.equal(await verify({ agentRuntime: null, thinkingLevel: null }), 'confirmed');
  assert.equal(await verify({ model: null }), 'confirmed');
  assert.equal(await verify({ thinkingLevel: 'off' }), 'unavailable');
});

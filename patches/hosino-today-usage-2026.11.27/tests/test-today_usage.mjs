import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  sgtToday,
  formatTokenCount,
  formatMoney,
  formatCostRange,
  formatReport,
  fetchUsdCnyRate,
  FX_SOURCES,
  buildTodayUsageText,
  DEFAULT_CONSOLE_DIR,
  DEFAULT_STATE_DIR,
  loadTodayEstimate,
} from '../scripts/today_usage.mjs';

test('sgtToday uses Singapore calendar date', () => {
  // 2026-11-26 16:00 UTC = 2026-11-27 00:00 SGT
  assert.equal(sgtToday(Date.parse('2026-11-26T16:00:00Z')), '2026-11-27');
  assert.equal(sgtToday(Date.parse('2026-11-26T15:59:59Z')), '2026-11-26');
});

test('defaults resolve the release root and current user state', () => {
  assert.equal(DEFAULT_CONSOLE_DIR, resolve(fileURLToPath(new URL('../../..', import.meta.url))));
  assert.equal(DEFAULT_STATE_DIR, join(homedir(), '.openclaw'));
});

test('today usage loads the selected console module and state without host-specific paths', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'hosino usage '));
  try {
    await writeFile(join(temp, 'usage-estimate.mjs'), 'export function loadUsageEstimate(options) { return options; }\n');
    const requestedState = join(temp, 'state');
    const ledgerDir = join(temp, 'ledger');
    const env = {
      HOSINO_CONSOLE_DIR: temp,
      HOSINO_USAGE_STATE_DIR: requestedState,
      HOSINO_USAGE_LEDGER_DIR: ledgerDir,
      OPENCLAW_HOME: join(temp, 'unused-openclaw-home'),
    };
    const now = Date.parse('2026-11-26T16:00:00Z');
    const { estimate } = await loadTodayEstimate({ env, now });
    assert.deepEqual(estimate, { stateDir: requestedState, ledgerDir, startDate: '2026-11-27', endDate: '2026-11-27', now });
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test('formatTokenCount uses 万/亿 and separators', () => {
  assert.equal(formatTokenCount(0), '0');
  assert.equal(formatTokenCount(39), '39');
  assert.equal(formatTokenCount(2497), '2,497');
  assert.equal(formatTokenCount(2640000), '264 万');
  assert.equal(formatTokenCount(196000000), '1.96 亿');
});

test('formatMoney and cost range', () => {
  assert.equal(formatMoney(12.345, 'CNY'), '¥12.35');
  assert.equal(formatMoney(0.0028, 'USD'), '$0.0028');
  assert.equal(formatCostRange(9, 18, 'CNY'), '¥9.00～¥18.00');
  assert.equal(formatCostRange(1.5, 1.5, 'USD'), '$1.50');
});

function sampleEstimate({ tokens = {}, cost = {}, flags = {}, sources = [] } = {}) {
  return {
    billingMode: 'api-equivalent',
    currency: 'USD',
    totals: {
      input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
      totalCost: 0, totalCostUpper: 0, pricedEntries: 0,
      missingCostEntries: 0, missingUsageEntries: 0, invalidUsageEntries: 0,
      ...tokens, ...cost, ...flags,
    },
    sources,
  };
}

test('formatReport prefers CNY and cites FX source and date', () => {
  const text = formatReport({
    today: '2026-11-27',
    estimate: sampleEstimate({
      tokens: { input: 2640000, output: 670000, cacheRead: 196000000, totalTokens: 199310000 },
      cost: { totalCost: 1.35, totalCostUpper: 2.7 },
      flags: { pricedEntries: 4 },
      sources: [{ source: 'memory-extract', totalTokens: 5743, pricedEntries: 4 }],
    }),
    fx: { ok: true, rate: 6.6602, date: '2026-11-26', source: '欧洲央行参照汇率（Frankfurter）' },
  });
  assert.match(text, /今天（2026-11-27，新加坡时间）实例合计：/);
  assert.match(text, /输入 264 万、输出 67 万、缓存读取 1\.96 亿，共 1\.99 亿 token。/);
  assert.match(text, /记忆抽取：今天已计入采集上线后有记录的部分；上线前没记下 token 的无法补计。/);
  assert.match(text, /估价约 ¥8\.99～¥17\.98（约 \$1\.35～\$2\.70）/);
  assert.match(text, /按预估汇率 1 美元 ≈ 6\.6602 人民币（来源：欧洲央行参照汇率（Frankfurter），汇率日期 2026-11-26）/);
  assert.match(text, /这是 API 等价估价，不是真实账单，不含订阅月费。/);
  assert.doesNotMatch(text, /\/home\/|openclaw|session_status|hs_sid|密码|\/status/);
});

test('formatReport falls back to USD when FX is unavailable', () => {
  const text = formatReport({
    today: '2026-11-27',
    estimate: sampleEstimate({
      tokens: { input: 100, output: 20, cacheRead: 0, totalTokens: 120 },
      cost: { totalCost: 0.01, totalCostUpper: 0.02 },
      flags: { pricedEntries: 1 },
    }),
    fx: { ok: false },
  });
  assert.match(text, /估价约 \$0\.01～\$0\.02（美元）。刚才没拿到公开汇率，换不了人民币。/);
  assert.match(text, /不是真实账单/);
  assert.doesNotMatch(text, /¥/);
});

test('formatReport does not invent a zero cost when unpriced', () => {
  const text = formatReport({
    today: '2026-11-27',
    estimate: sampleEstimate({
      tokens: { input: 100, output: 0, cacheRead: 0, totalTokens: 100 },
      flags: { pricedEntries: 0, missingCostEntries: 2 },
    }),
    fx: { ok: true, rate: 6.66, date: '2026-11-26', source: 'x' },
  });
  assert.match(text, /费用暂时估不出/);
  assert.doesNotMatch(text, /¥0|估价约/);
});

test('formatReport mentions missing records without treating them as zero', () => {
  const text = formatReport({
    today: '2026-11-27',
    estimate: sampleEstimate({
      tokens: { input: 10, output: 2, cacheRead: 0, totalTokens: 12 },
      cost: { totalCost: 0.1, totalCostUpper: 0.1 },
      flags: { pricedEntries: 1, missingCostEntries: 3 },
    }),
    fx: { ok: true, rate: 7, date: '2026-11-26', source: '测试来源' },
  });
  assert.match(text, /另有部分记录缺价或缺 token，没有算进金额，也没有当成 0。/);
});

test('formatReport labels partial data without exposing source details', () => {
  const estimate = {
    ...sampleEstimate({ tokens: { input: 10, output: 2, totalTokens: 12 } }),
    complete: false,
    sourceErrors: [{ source: 'memory-ledger', file: '/fake/ledger.jsonl', agent: 'fixture-agent' }],
  };
  const text = formatReport({ estimate });
  assert.match(text, /部分统计/);
  assert.match(text, /共 12 token/);
  assert.match(text, /部分数据源读取失败/);
  assert.match(text, /账本读取不完整/);
  assert.doesNotMatch(text, /实例合计|没有计入新的抽取记录|ledger\.jsonl|fixture-agent/);
  assert.match(formatReport({ estimate: { ...estimate, sourceErrors: [] } }), /部分统计/);
});

test('formatReport distinguishes unavailable data from a complete empty day', () => {
  const empty = sampleEstimate();
  const unavailable = formatReport({
    estimate: { ...empty, complete: false, sourceErrors: [{ source: 'agents' }] },
  });
  assert.match(unavailable, /用量暂不可用/);
  assert.doesNotMatch(unavailable, /共 0 token|实例合计/);
  const complete = formatReport({ estimate: { ...empty, complete: true } });
  assert.match(complete, /实例合计/);
  assert.match(complete, /共 0 token/);
});

test('fetchUsdCnyRate uses the first valid public source', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return {
      ok: true,
      json: async () => ({ amount: 1, base: 'USD', date: '2026-11-26', rates: { CNY: 6.6602 } }),
    };
  };
  const fx = await fetchUsdCnyRate({ fetchImpl, now: 1 });
  assert.equal(fx.ok, true);
  assert.equal(fx.rate, 6.6602);
  assert.equal(fx.date, '2026-11-26');
  assert.equal(fx.source, '欧洲央行参照汇率（Frankfurter）');
  assert.equal(calls.length, 1);
  assert.equal(calls[0], FX_SOURCES[0].url);
});

test('fetchUsdCnyRate falls back to the second public source', async () => {
  const fetchImpl = async (url) => {
    if (url.includes('frankfurter')) throw new Error('network down');
    return {
      ok: true,
      json: async () => ({
        result: 'success',
        rates: { CNY: 6.674963 },
        time_last_update_unix: 1795737751,
      }),
    };
  };
  const fx = await fetchUsdCnyRate({ fetchImpl });
  assert.equal(fx.ok, true);
  assert.equal(fx.rate, 6.674963);
  assert.equal(fx.source, 'ExchangeRate-API 公开接口');
  assert.equal(fx.date, '2026-11-27');
});

test('fetchUsdCnyRate times out during JSON reading and falls back', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  const { promise: readingBody, resolve: startBody } = Promise.withResolvers();
  const fetchImpl = async (url, { signal }) => {
    calls.push(url);
    if (url === FX_SOURCES[0].url) {
      return {
        ok: true,
        json: () => new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
          startBody(signal);
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({ result: 'success', rates: { CNY: 6.67 }, time_last_update_unix: 1795737751 }),
    };
  };
  const ratePromise = fetchUsdCnyRate({ fetchImpl });
  const signal = await readingBody;
  t.mock.timers.tick(8000);
  assert.equal(signal.aborted, true);
  assert.equal((await ratePromise).rate, 6.67);
  assert.deepEqual(calls, FX_SOURCES.map((source) => source.url));
});

test('fetchUsdCnyRate reports failure when every source fails', async () => {
  const fetchImpl = async () => { throw new Error('offline'); };
  const fx = await fetchUsdCnyRate({ fetchImpl });
  assert.equal(fx.ok, false);
  assert.ok(Array.isArray(fx.errors) && fx.errors.length >= 2);
});

test('buildTodayUsageText composes load + fx', async () => {
  const load = async (p) => {
    assert.equal(p.startDate, '2026-11-27');
    assert.equal(p.endDate, '2026-11-27');
    return sampleEstimate({
      tokens: { input: 10, output: 5, cacheRead: 0, totalTokens: 15 },
      cost: { totalCost: 1, totalCostUpper: 1 },
      flags: { pricedEntries: 1 },
    });
  };
  const text = await buildTodayUsageText({
    now: Date.parse('2026-11-26T16:30:00Z'),
    load,
    fx: { ok: true, rate: 6.66, date: '2026-11-26', source: '测试来源' },
  });
  assert.match(text, /今天（2026-11-27，新加坡时间）/);
  assert.match(text, /¥6\.66/);
});

test('buildTodayUsageText skips FX when no cost is available', async () => {
  let calls = 0;
  const text = await buildTodayUsageText({
    load: async () => sampleEstimate(),
    fetchImpl: async () => { calls++; throw new Error('unexpected FX request'); },
  });
  assert.match(text, /没有费用数字/);
  assert.equal(calls, 0);
});

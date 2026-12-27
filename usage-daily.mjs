import { createHash } from 'node:crypto';
import { addUsageEstimate, emptyTotals, estimateRecord, resolveOfficialProvider, summarizeRecords } from './usage-pricing.mjs';

const DAY = 86400000, OFFSET = 8 * 3600000;
const fields = Object.keys(emptyTotals());
export const digest = text => createHash('sha256').update(text).digest('hex');
const labelFor = { group: '群聊', direct: '私聊', memory: '记忆抽取', other: '其他或未归属' };

// A session ID alone (or a shared main window) is not sufficient evidence of a QQ destination.
export function sceneFor(key, aliases = {}) {
  const match = /^agent:[^:]+:qqbot:(group|direct|c2c):([0-9a-f]{32})$/i.exec(String(key || ''));
  if (!match) return { scope: 'other', kind: 'other', label: labelFor.other };
  const kind = match[1].toLowerCase() === 'group' ? 'group' : 'direct';
  const peer = match[2].toLowerCase();
  const scope = kind + '.' + digest(kind + '\0' + peer).slice(0, 24);
  const alias = aliases[key] || aliases[key.toLowerCase()] || aliases[peer];
  // Only explicitly assigned console aliases are suitable labels. Never use message previews.
  const name = typeof alias === 'string' && !/[a-f0-9]{32}/i.test(alias) ?
    alias.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 64) : '';
  return { scope, kind, label: name || labelFor[kind] + ' · ' + scope.slice(-6) };
}

export function usageFilters({ scope = 'all', model = '', detail = false } = {}) {
  if (typeof scope !== 'string' || !/^(?:all|other|memory|(?:direct|group)(?:\.[a-f0-9]{24})?)$/.test(scope)
      || typeof model !== 'string' || model.length > 400 || /[\u0000-\u001f\u007f]/.test(model)
      || (model && !/^[^/]+\/.+$/.test(model))) {
    throw Object.assign(new Error('用量筛选条件无效'), { http: 400 });
  }
  return { scope, model, detail: detail === true || detail === '1' || scope !== 'all' || !!model };
}

function merge(target, increment) {
  for (const k of fields) target[k] += increment[k];
}
function collect(map, key, data) {
  if (!map.has(key)) map.set(key, { ...data, ...emptyTotals() });
  return map.get(key);
}
function mergeReasons(target, reasons) {
  for (const [k, n] of Object.entries(reasons)) target[k] = (target[k] ?? 0) + n;
}

// One cell per source session, local day and provider/model. Apply per-call thresholds and
// cache lifetimes BEFORE adding values. The cache contains no transcript text or raw usage.
export function createDailyCells(overrides, prior) {
  const cells = prior ? new Map(prior.cells) : new Map();
  let untimestamped = prior?.untimestamped ?? 0;
  const undated = new Map(prior?.undated);
  function add(r) {
    const time = typeof r.timestamp === 'number' ? r.timestamp : Date.parse(r.timestamp);
    const day = Math.floor((time + OFFSET) / DAY) * DAY - OFFSET;
    const provider = resolveOfficialProvider(r.provider, r.model);
    const model = typeof r.model === 'string' && r.model.trim() ? r.model.trim() : 'unknown';
    const key = provider + '/' + model;
    if (!Number.isFinite(day) || Math.abs(day) > 8640000000000000 - DAY) {
      untimestamped++;
      undated.set(key, (undated.get(key) ?? 0) + 1);
      return;
    }
    const estimate = estimateRecord({ provider, model, usage: r.usage }, overrides);
    const id = day + '\0' + key;
    let cell = cells.get(id);
    if (!cell) {
      cell = { day, provider, key, totals: emptyTotals(), reasons: {}, assumptions: new Set() };
      cells.set(id, cell);
    } else if (cell === prior?.cells.get(id)) {
      // A failed incremental read must leave the previous snapshot intact.
      cell = { ...cell, totals: { ...cell.totals }, assumptions: new Set(cell.assumptions), reasons: { ...cell.reasons } };
      cells.set(id, cell);
    }
    addUsageEstimate(cell.totals, estimate);
    if (estimate.reason) cell.reasons[estimate.reason] = (cell.reasons[estimate.reason] ?? 0) + 1;
    for (const a of estimate.assumptions ?? []) cell.assumptions.add(a);
    if (estimate.priceSource && !cell.price) {
      cell.price = { model: key, kind: estimate.priceKind, url: estimate.priceSource, verifiedAt: estimate.priceDate, reference: estimate.reference };
    }
  }
  return { add, finish: () => ({ cells, untimestamped, undated }) };
}

export function selectDailyUsage(snapshot, range, filters) {
  const { scope, model, detail } = usageFilters(filters);
  const totals = emptyTotals(), models = new Map(), providers = new Map(), daily = new Map();
  const sources = new Map(), scenes = new Map(), assumptions = new Set(), priceSources = new Map();
  const options = new Map(), modelOptions = new Set();
  let untimestampedEntries = 0;
  for (const shard of snapshot.shards.values()) {
    const scene = shard.scene;
    const match = scope === 'all' || scope === scene.kind || scope === scene.scope;
    // Time-less records cannot be assigned to this range. Report them separately as before.
    if (match) untimestampedEntries += model ? (shard.undated?.get(model) ?? 0) : shard.untimestamped;
    for (const cell of shard.cells.values()) {
      if (cell.day < range.startMs || cell.day >= range.endMs) continue;
      if (detail) { options.set(scene.scope, scene); modelOptions.add(cell.key); }
      if (!match || (model && model !== cell.key)) continue;
      const date = new Date(cell.day + OFFSET).toISOString().slice(0, 10);
      const source = scene.kind === 'memory' ? 'memory-extract' : 'session';
      const m = collect(models, cell.key, { model: cell.key, reasons: {} });
      mergeReasons(m.reasons, cell.reasons);
      merge(totals, cell.totals);
      merge(m, cell.totals);
      merge(collect(daily, date, { date }), cell.totals);
      merge(collect(providers, cell.provider, { provider: cell.provider }), cell.totals);
      merge(collect(sources, source, { source }), cell.totals);
      if (detail) merge(collect(scenes, scene.scope, scene), cell.totals);
      for (const a of cell.assumptions) assumptions.add(a);
      if (cell.price) priceSources.set(cell.key + ':' + cell.price.kind, cell.price);
    }
  }
  totals.tokenCoverage = totals.totalTokens ? totals.pricedTokens / totals.totalTokens : null;
  totals.officialTokenCoverage = totals.totalTokens ? (totals.pricedTokens - totals.referenceTokens - totals.customTokens) / totals.totalTokens : null;
  const result = {
    ...summarizeRecords([]), updatedAt: snapshot.updatedAt, totals, range, days: (range.endMs - range.startMs) / DAY,
    daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
    models: [...models.values()], providers: [...providers.values()], sources: [...sources.values()],
    assumptions: [...assumptions], priceSources: [...priceSources.values()], untimestampedEntries,
    agents: snapshot.agents, sourceErrors: snapshot.sourceErrors,
    complete: !snapshot.sourceErrors.length && !totals.missingCostEntries && !totals.missingUsageEntries &&
      !totals.invalidUsageEntries && !untimestampedEntries,
  };
  if (detail) {
    result.filters = { scope, model };
    if (model || scope !== 'all') result.scope = 'filtered-recorded-openclaw-usage';
    result.scenes = [...scenes.values()].sort((a, b) => b.totalTokens - a.totalTokens);
    result.choices = {
      scopes: [...options.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label, 'zh-CN')),
      models: [...modelOptions].sort(),
    };
  }
  return result;
}

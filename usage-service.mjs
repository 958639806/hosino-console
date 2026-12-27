import { projectUsage, usageDateRange } from './usage-estimate.mjs';
import { usageFilters } from './usage-daily.mjs';

export function createUsageService({ load, ttlMs = 120000, now = Date.now, indexed = false }) {
  // Production owns exactly one in-process daily index and one scan in flight. Filtered
  // responses are short-lived projections, never a second copy per date/model/session.
  const cache = new Map();
  const unavailable = () => Object.assign(new Error('用量统计暂不可用，请稍后重试'), { http: 503 });

  function view(entry, status, cacheHit, range, filters) {
    const t = now();
    const data = indexed ? projectUsage(entry.data, range, filters) : entry.data;
    return { ...data, ...(status === 'stale' && entry.failureSources ? { sourceErrors: entry.failureSources } : {}),
      complete: status === 'stale' ? false : data.complete,
      refresh: { status, pending: false, cacheHit, ttlMs, generatedAt: entry.generatedAt,
        expiresAt: entry.generatedAt + ttlMs, ageMs: Math.max(0, t - entry.generatedAt) } };
  }

  return { async get(params, { refresh = false } = {}) {
    const requestedAt = now();
    const filters = usageFilters(params);
    let range;
    try { range = usageDateRange({ ...params, now: requestedAt }); }
    catch { throw Object.assign(new Error('用量日期范围无效'), { http: 400 }); }
    const day = Math.floor((requestedAt + 8 * 3600e3) / 864e5);
    const key = indexed ? 'daily' : JSON.stringify([range, filters]);
    let entry = cache.get(key);
    if (!entry) {
      entry = {};
      cache.set(key, entry);
      if (cache.size > 64) cache.delete(cache.keys().next().value);
    }
    if (entry.promise && indexed && entry.requestDay !== day) {
      // A read that started yesterday must finish before a post-midnight rescan.
      await entry.promise.catch(() => {});
    }
    if (!entry.promise && !refresh && !entry.failed && entry.data && entry.generatedAt + ttlMs > requestedAt &&
        (!indexed || entry.requestDay === day)) return view(entry, 'fresh', true, range, filters);
    if (!entry.promise) {
      entry.requestDay = day;
      entry.failureSources = null;
      const options = { ...params, now: requestedAt };
      if (indexed) Object.assign(options, { snapshotOnly: true, previous: entry.data });
      entry.promise = Promise.resolve().then(() => load(options)).then(data => {
        // Don't silently replace a good snapshot with a partial result when a source goes away.
        if (indexed && entry.data && data.sourceErrors.some(e => /unavailable|read_failed|decode_failed/.test(e.code))) {
          entry.failureSources = data.sourceErrors;
          throw unavailable();
        }
        entry.data = data;
        entry.failed = false;
        entry.generatedAt = now();
      }).catch(() => {
        entry.failed = true;
        if (!entry.data) throw unavailable();
      }).finally(() => { entry.promise = null; });
    }
    await entry.promise;
    return view(entry, entry.failed ? 'stale' : 'fresh', !!entry.failed, range, filters);
  } };
}

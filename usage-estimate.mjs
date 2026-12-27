import fs from 'node:fs/promises';
import { digest, selectDailyUsage, usageFilters } from './usage-daily.mjs';
import { readDailyUsage } from './usage-transcripts.mjs';
import { ledgerDir as defaultLedger } from './append-usage.mjs';
const DAY = 864e5, OFFSET = 8 * 3600e3;
function dateStart(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? '')) throw new Error('invalid usage date');
  const t = Date.parse(s + 'T00:00:00+08:00');
  if (!Number.isFinite(t) || new Date(t + OFFSET).toISOString().slice(0,10) !== s) throw new Error('invalid usage date');
  return t;
}
export function usageDateRange({ days = 30, startDate, endDate, now = Date.now() } = {}) {
  let startMs, endMs;
  if (startDate !== undefined || endDate !== undefined) { startMs = dateStart(startDate); endMs = dateStart(endDate) + DAY; }
  else {
    if (!Number.isInteger(days) || days < 1 || days > 366) throw new Error('invalid usage date range');
    endMs = dateStart(new Date(now + OFFSET).toISOString().slice(0,10)) + DAY; startMs = endMs - days * DAY;
  }
  if (endMs <= startMs || endMs - startMs > 366 * DAY) throw new Error('invalid usage date range');
  return { startMs, endMs };
}
const provenance = 'Read-only retained OpenClaw transcript usage across all agent directories, plus post-collection memory-extract ledger records; native CLI records without a proven run mapping are not added twice. Memory extraction before the collector started has no token records and is not backfilled.';

export async function loadUsageEstimate(options = {}) {
  const { stateDir, priceFile, ledgerDir = defaultLedger(), aliasFile, previous, snapshotOnly } = options;
  const range = usageDateRange(options);
  const filters = usageFilters(options);
  let overrides = options.overrides ?? {}, aliases = options.aliases ?? {};
  if (priceFile) {
    try {
      overrides = JSON.parse(await fs.readFile(priceFile, 'utf8'));
      if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw new Error();
    } catch { throw new Error('usage custom price file unavailable or invalid'); }
  }
  if (aliasFile) {
    try { aliases = JSON.parse(await fs.readFile(aliasFile, 'utf8')) || {}; }
    catch { aliases = {}; } // Missing aliases must not trigger writes or reveal IDs.
  }
  const identity = digest(JSON.stringify([stateDir, ledgerDir, overrides]));
  const result = await readDailyUsage({
    stateDir, ledgerDir, aliases, overrides,
    previous: previous?.identity === identity ? previous : undefined,
  });
  const snapshot = { ...result, identity, updatedAt: Date.now() };
  return snapshotOnly ? snapshot : projectUsage(snapshot, range, filters);
}

export function projectUsage(snapshot, range, filters) {
  return { ...selectDailyUsage(snapshot, range, filters), provenance };
}

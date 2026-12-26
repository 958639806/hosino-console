import { readFileSync, statfsSync } from "node:fs";

const tmpfsType = 0x01021994;

const nonnegative = value => Number.isFinite(value) && value >= 0 ? value : null;
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function normalizeCapacity(value) {
  const total = count(value?.total);
  const available = count(value?.available);
  if (total === null && available === null) return null;
  return { total, available: total !== null && available > total ? null : available };
}

function normalizeFilesystem(value) {
  const bytes = normalizeCapacity(value);
  const inodes = normalizeCapacity({ total: value?.inodesTotal, available: value?.inodesAvailable });
  const isTmpfs = typeof value?.isTmpfs === "boolean" ? value.isTmpfs : null;
  if (!bytes && !inodes && isTmpfs === null) return null;
  return {
    total: bytes?.total ?? null,
    available: bytes?.available ?? null,
    inodesTotal: inodes?.total ?? null,
    inodesAvailable: inodes?.available ?? null,
    isTmpfs,
  };
}

export function normalizeHostHealth(value, now = Date.now()) {
  const sampledAt = value?.sampledAt;
  if (!Number.isSafeInteger(sampledAt) || sampledAt < 1 || sampledAt > now + 30_000) return null;

  const parsedLoad = Array.isArray(value.load) && value.load.length === 3
    ? Array.from(value.load, nonnegative) : null;
  const cpuPercent = nonnegative(value.cpuPercent);
  const metrics = {
    cpuPercent: cpuPercent !== null && cpuPercent <= 100 ? cpuPercent : null,
    load: parsedLoad && parsedLoad.every(metric => metric !== null) ? parsedLoad : null,
    uptimeSec: nonnegative(value.uptimeSec),
    memory: normalizeCapacity(value.memory),
    swap: normalizeCapacity(value.swap),
    disk: normalizeFilesystem(value.disk),
    tmp: normalizeFilesystem(value.tmp),
  };
  return Object.values(metrics).some(metric => metric !== null) ? { sampledAt, ...metrics } : null;
}

function cpuTicks(text) {
  const [name, ...values] = text?.split("\n", 1)[0].trim().split(/\s+/) || [];
  // Linux includes guest and guest_nice in user and nice already.
  const ticks = values.slice(0, 8).map(Number);
  if (name !== "cpu" || ticks.length < 4 || ticks.some(tick => count(tick) === null)) return null;
  return { idle: ticks[3] + (ticks[4] || 0), total: ticks.reduce((sum, tick) => sum + tick, 0) };
}

function cpuUsage(previous, current) {
  if (!previous || !current) return null;
  const elapsed = current.total - previous.total;
  const idle = current.idle - previous.idle;
  if (elapsed <= 0 || idle < 0 || idle > elapsed) return null;
  return Math.round(1000 * (1 - idle / elapsed)) / 10;
}

function memoryBytes(text) {
  const fields = {};
  for (const [, name, value] of (text || "").matchAll(/^(MemTotal|MemAvailable|SwapTotal|SwapFree):\s+(\d+)\s+kB\s*$/gm)) {
    fields[name] = Number(value) * 1024;
  }
  return fields;
}

export function createHostHealthSampler({ readFile = readFileSync, statfs = statfsSync, clock = Date.now } = {}) {
  function read(path) {
    try { return readFile(path, "utf8"); } catch { return null; }
  }

  function filesystem(path) {
    try {
      const stats = statfs(path);
      return {
        total: stats.blocks * stats.bsize,
        available: stats.bavail * stats.bsize,
        inodesTotal: stats.files > 0 ? stats.files : null,
        inodesAvailable: stats.files > 0 ? stats.ffree : null,
        isTmpfs: Number.isInteger(stats.type) ? stats.type === tmpfsType : null,
      };
    } catch {
      return null;
    }
  }

  let previous = cpuTicks(read("/proc/stat"));
  return () => {
    const sampledAt = clock();
    const current = cpuTicks(read("/proc/stat"));
    const cpuPercent = cpuUsage(previous, current);
    if (current) previous = current;
    const memory = memoryBytes(read("/proc/meminfo"));
    const load = read("/proc/loadavg")?.trim().split(/\s+/).slice(0, 3).map(Number);
    const uptime = read("/proc/uptime")?.trim().split(/\s+/, 1)[0];
    return normalizeHostHealth({
      sampledAt,
      cpuPercent,
      load,
      uptimeSec: uptime ? Number(uptime) : null,
      memory: { total: memory.MemTotal, available: memory.MemAvailable },
      swap: { total: memory.SwapTotal, available: memory.SwapFree },
      disk: filesystem("/"),
      tmp: filesystem("/tmp"),
    }, sampledAt);
  };
}

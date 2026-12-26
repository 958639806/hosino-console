import fs from "node:fs";
import path from "node:path";

const intervalMs = 60_000;
const windowMs = 24 * 60 * intervalMs;
const maxRowsPerDirection = windowMs / intervalMs;
const compactAfterRows = 2 * maxRowsPerDirection + 120;
const maxReadBytes = 512 * 1024;
const directions = ["beijingToLosAngeles", "losAngelesToBeijing"];

export function parseProbeMeasurement(value, now) {
  if (!value || typeof value !== "object") return null;
  const { status, sampledAt, delayMs, httpStatus } = value;
  if (!["reachable", "timeout", "error"].includes(status)) return null;
  if (!Number.isSafeInteger(sampledAt) || sampledAt < 1 || sampledAt > now + 30_000) return null;
  if (delayMs !== null && (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 60_000)) return null;
  if (httpStatus !== null && (!Number.isInteger(httpStatus) || httpStatus < 100 || httpStatus > 599)) return null;
  return { status, sampledAt, delayMs, httpStatus };
}

function readBoundedText(filename) {
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | (fs.constants.O_NOFOLLOW || 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > maxReadBytes) throw new Error("invalid history file");
    const buffer = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < buffer.length) {
      const count = fs.readSync(fd, buffer, offset, buffer.length - offset, null);
      if (!count) break;
      offset += count;
    }
    return buffer.toString("utf8", 0, offset);
  } finally {
    fs.closeSync(fd);
  }
}

const encodeRow = (direction, sample) => JSON.stringify({ direction, ...sample }) + "\n";

export function createLineHistory(filename, { clock = Date.now } = {}) {
  const entries = new Map(directions.map(direction => [direction, new Map()]));
  let loaded = false;
  let rowsOnDisk = 0;
  let needsCompaction = false;
  let writable = true;
  let storageStatus = filename ? "ok" : "memory_only";

  function add(direction, sample, now) {
    const minute = Math.floor(sample.sampledAt / intervalMs);
    const bucket = entries.get(direction);
    if (!bucket || sample.sampledAt <= now - windowMs || bucket.has(minute)) return false;
    bucket.set(minute, sample);
    if (bucket.size > maxRowsPerDirection) bucket.delete(Math.min(...bucket.keys()));
    return true;
  }

  function load(now) {
    if (loaded || !filename) return;
    loaded = true;
    try {
      const text = readBoundedText(filename);
      if (text && !text.endsWith("\n")) needsCompaction = true;
      for (const line of text.split("\n")) {
        if (!line) continue;
        rowsOnDisk++;
        try {
          const value = JSON.parse(line);
          const sample = parseProbeMeasurement(value, now);
          if (!sample || !add(value.direction, sample, now)) needsCompaction = true;
        } catch {
          needsCompaction = true;
        }
      }
    } catch (error) {
      if (error.code !== "ENOENT") {
        storageStatus = "memory_only";
        writable = false;
      }
    }
  }

  function recent(direction, now) {
    const bucket = entries.get(direction);
    for (const [minute, sample] of bucket) {
      if (sample.sampledAt <= now - windowMs) bucket.delete(minute);
    }
    return [...bucket.values()].sort((a, b) => a.sampledAt - b.sampledAt);
  }

  function compact(now) {
    const rows = directions.flatMap(direction => recent(direction, now).map(sample => encodeRow(direction, sample)));
    let created = false;
    const temporary = `${filename}.tmp-${process.pid}`;
    try {
      const fd = fs.openSync(temporary, "wx", 0o600);
      created = true;
      try { fs.writeFileSync(fd, rows.join("")); } finally { fs.closeSync(fd); }
      fs.renameSync(temporary, filename);
    } finally {
      if (created) fs.rmSync(temporary, { force: true });
    }
    rowsOnDisk = rows.length;
    needsCompaction = false;
  }

  function record(samples, now = clock()) {
    load(now);
    const pending = [];
    for (const direction of directions) {
      // Ordered probes normally make this a single deletion at the window edge.
      const bucket = entries.get(direction);
      for (const [minute, sample] of bucket) {
        if (sample.sampledAt > now - windowMs) break;
        bucket.delete(minute);
      }
      const sample = parseProbeMeasurement(samples[direction], now);
      if (sample && add(direction, sample, now)) pending.push(encodeRow(direction, sample));
    }
    if (!filename || !writable || !pending.length) return;
    try {
      fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
      if (needsCompaction || rowsOnDisk + pending.length > compactAfterRows) {
        compact(now);
      } else {
        const flags = fs.constants.O_CREAT | fs.constants.O_APPEND | fs.constants.O_WRONLY |
          fs.constants.O_NONBLOCK | (fs.constants.O_NOFOLLOW || 0);
        const fd = fs.openSync(filename, flags, 0o600);
        try {
          const stat = fs.fstatSync(fd);
          if (!stat.isFile() || stat.nlink !== 1) throw new Error("invalid history file");
          fs.writeFileSync(fd, pending.join(""));
        } finally { fs.closeSync(fd); }
        rowsOnDisk += pending.length;
      }
      storageStatus = "ok";
    } catch {
      storageStatus = "memory_only";
      needsCompaction = true;
    }
  }

  function getHistory(now = clock()) {
    load(now);
    return {
      windowMs,
      intervalMs,
      storageStatus,
      directions: Object.fromEntries(directions.map(direction => [direction, recent(direction, now)])),
    };
  }

  return {
    record,
    getHistory,
    latest(direction, now = clock()) {
      load(now);
      return recent(direction, now).at(-1);
    },
  };
}

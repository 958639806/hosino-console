import { constants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { endianness } from "node:os";

// Independent of page traffic. The authenticated GET omits process identifiers.
// Never run ps/systemctl or contact the gateway.
const intervalMs = 5 * 60_000, windowMs = 24 * 60 * 60_000;
const maxRows = windowMs / intervalMs + 32; // allow extra samples on console restart
const maxFileBytes = 192 * 1024;
const keys = ["gateway", "console"];
const uint = v => Number.isSafeInteger(v) && v >= 0;
const positive = v => uint(v) && v > 0;
const pidOk = pid => positive(pid) && pid <= 4_194_304;
const decimal = s => /^\d+$/.test(s) && uint(Number(s)) ? Number(s) : null;

function localGateway(url) {
  try {
    const { hostname, protocol } = new URL(url);
    return ["ws:", "wss:"].includes(protocol) && ["127.0.0.1", "localhost", "[::1]"].includes(hostname);
  } catch { return false; }
}

// Linux procfs exports starttime in USER_HZ, not milliseconds. AT_CLKTCK (17)
// gives the conversion without spawning getconf or assuming a fixed tick rate.
function clockTicks(auxv) {
  if (!Buffer.isBuffer(auxv)) return null;
  const size = ["ia32", "arm", "mips", "mipsel", "ppc"].includes(process.arch) ? 4 : 8;
  const read = size === 8 ? `readBigUInt64${endianness()}` : `readUInt32${endianness()}`;
  for (let i = 0; i + size * 2 <= auxv.length; i += size * 2) {
    const type = Number(auxv[read](i));
    if (!type) break;
    if (type === 17) {
      const hz = Number(auxv[read](i + size));
      return positive(hz) && hz <= 1e6 ? hz : null;
    }
  }
  return null;
}

function parseStat(text, pid) {
  // A comm field can contain spaces and parentheses. Index 19 after comm is field 22.
  if (!text?.startsWith(`${pid} (`)) return null;
  const end = text.lastIndexOf(")");
  if (end < 0) return null;
  const parts = text.slice(end + 1).trim().split(/\s+/);
  const start = decimal(parts[19]);
  if (start === null || !/^[A-Za-z]$/.test(parts[0]) || /[ZXx]/.test(parts[0])) return null;
  const parent = decimal(parts[1]);
  return parent === null ? null : { comm: text.slice(text.indexOf("(") + 1, end), start, parent };
}

export function createServiceSampler({
  gatewayUrl, gatewayPid = () => null, pid = process.pid, uid = process.getuid?.(),
  readFile = fs.readFile, readdir = fs.readdir, readlink = fs.readlink,
} = {}) {
  const local = localGateway(gatewayUrl);
  const webGroup = "/system.slice/hosino-console.service";
  const gatewayGroups = [];
  if (uint(uid)) {
    const base = `/user.slice/user-${uid}.slice/user@${uid}.service`;
    gatewayGroups.unshift(`${base}/app.slice/openclaw-gateway.service`, `${base}/openclaw-gateway.service`);
  }
  const read = async (file, encoding = "utf8") => {
    try { return await readFile(file, encoding); } catch { return null; }
  };
  const stat = async id => parseStat(await read(`/proc/${id}/stat`), id);
  const group = async id => /^0::(\/[^\n]*)$/m.exec(await read(`/proc/${id}/cgroup`))?.[1] ?? null;

  // Only used when the service has multiple plausible roots. Compare the
  // loopback listening inode, without opening sockets or reading argv/environ.
  async function listeningRoot(roots) {
    const url = new URL(gatewayUrl);
    const port = Number(url.port || (url.protocol === "wss:" ? 443 : 80)).toString(16).padStart(4, "0").toUpperCase();
    const inodes = new Set();
    const tables = [
      ["tcp", "0100007F"],
      ["tcp6", "00000000000000000000000001000000"],
    ];
    for (const [table, address] of tables) {
      if (url.hostname === "[::1]" && table === "tcp" || url.hostname === "127.0.0.1" && table === "tcp6") continue;
      const listeners = await read(`/proc/net/${table}`);
      for (const line of (listeners || "").split("\n")) {
        const parts = line.trim().split(/\s+/);
        if (parts[1] === `${address}:${port}` && parts[3] === "0A" && positive(decimal(parts[9]))) inodes.add(`socket:[${parts[9]}]`);
      }
    }
    if (!inodes.size) return null;
    const owners = [];
    for (const candidate of roots) {
      const base = `/proc/${candidate.id}/fd`;
      let fds;
      try { fds = await readdir(base); } catch { return null; }
      if (fds.length > 256) return null;
      for (const fd of fds) {
        if (!/^\d+$/.test(fd)) continue;
        try {
          if (inodes.has(await readlink(`${base}/${fd}`))) { owners.push(candidate); break; }
        } catch { /* a transient descriptor closed */ }
      }
    }
    return owners.length === 1 ? owners[0] : null;
  }

  async function findGateway() {
    if (!local) return null;
    // Never use the overview's cached PID. A live gateway handshake is an
    // additional hint, but the process must still belong to the expected unit.
    const live = gatewayPid();
    // No open WebSocket is needed. Resolve only known units for this UID,
    // never walk /proc, trust the first cgroup member or count Node helpers.
    const found = [];
    for (const cg of gatewayGroups) {
      const members = await read(`/sys/fs/cgroup${cg}/cgroup.procs`);
      if (!members) continue;
      const ids = [...new Set(members.trim().split(/\s+/).map(decimal).filter(pidOk))];
      if (ids.length > 64) return null;
      if (ids.includes(live) && live !== pid) {
        const entry = await stat(live);
        if (entry && !ids.includes(entry.parent)) return { id: live, cg, ticks: entry.start };
      }
      for (const id of ids) {
        const entry = await stat(id);
        if (!entry || id === pid || ids.includes(entry.parent)) continue;
        if (/^(?:MainThread|node|openclaw-gatewa(?:y)?)$/.test(entry.comm)) found.push({ id, cg, ticks: entry.start });
      }
    }
    return found.length === 1 ? found[0] : found.length ? listeningRoot(found) : null;
  }

  let hz, boot;
  return async (sampledAt, onlyGatewayStart = false) => {
    if (hz == null) hz = clockTicks(await read("/proc/self/auxv", null));
    if (!onlyGatewayStart && boot === undefined) {
      const value = (await read("/proc/sys/kernel/random/boot_id"))?.trim();
      boot = /^[0-9a-f-]{36}$/.test(value) ? value : null;
    }
    const uptime = Number((await read("/proc/uptime"))?.trim().split(/\s+/)[0]);
    async function measure(id, expected, isGateway, ticks) {
      if (!pidOk(id)) return null;
      const before = await stat(id);
      if (!before || (ticks !== undefined && before.start !== ticks)) return null;
      const cg = await group(id);
      if (isGateway && cg !== expected) return null;
      const [status, current] = onlyGatewayStart ? [] : await Promise.all([
        read(`/proc/${id}/status`),
        cg === expected ? read(`/sys/fs/cgroup${expected}/memory.current`) : null,
      ]);
      // Guard against process exit, PID reuse and cgroup migration mid-sample.
      if ((await stat(id))?.start !== before.start || await group(id) !== cg) return null;
      const kb = decimal(/^VmRSS:\s*(\d+)\s+kB\s*$/m.exec(status)?.[1]);
      const age = hz && Number.isFinite(uptime) ? Math.round((uptime - before.start / hz) * 1000) : null;
      return {
        id, ticks: before.start, boot,
        startedAt: uint(age) && age < sampledAt ? sampledAt - age : null,
        rssBytes: kb !== null && uint(kb * 1024) ? kb * 1024 : null,
        serviceBytes: decimal(current?.trim()),
      };
    }
    const [gateway, web] = await Promise.all([
      findGateway().then(g => g ? measure(g.id, g.cg, true, g.ticks) : null),
      onlyGatewayStart ? null : measure(pid, webGroup, false),
    ]);
    return { gateway, console: web };
  };
}

// Live, local check for feature availability. Do not trust a 5-minute sample
// or silently substitute a different process for a supplied gateway PID.
export async function readGatewayStart(gatewayUrl, livePid, options = {}) {
  if (livePid != null && !pidOk(livePid)) return null;
  const sample = createServiceSampler({ ...options, gatewayUrl, gatewayPid: () => livePid });
  const { gateway } = await sample((options.clock ?? Date.now)(), true);
  if (!gateway?.startedAt || (livePid != null && gateway.id !== livePid)) return null;
  return { pid: gateway.id, startedAt: gateway.startedAt };
}

function cleanProcess(p, sampledAt) {
  if (!pidOk(p?.id) || !uint(p.ticks)) return null;
  return {
    id: p.id, ticks: p.ticks,
    boot: typeof p.boot === "string" && /^[0-9a-f-]{36}$/.test(p.boot) ? p.boot : null,
    startedAt: positive(p.startedAt) && p.startedAt <= sampledAt ? p.startedAt : null,
    rssBytes: uint(p.rssBytes) ? p.rssBytes : null,
    serviceBytes: uint(p.serviceBytes) ? p.serviceBytes : null,
    restarted: p.restarted === true,
  };
}

const recent = (when, now) => positive(when) && when > now - windowMs && when <= now;
const changed = (a, b) => a.id !== b.id || a.ticks !== b.ticks || !!(a.boot && b.boot && a.boot !== b.boot);
const rowText = row => JSON.stringify(row) + "\n";
const publicProcess = p => p && ({
  rssBytes: p.rssBytes, serviceBytes: p.serviceBytes, startedAt: p.startedAt, restarted: p.restarted,
});

export function createServiceTrends(options = {}) {
  const { filename, clock = Date.now, platform = process.platform, sample = createServiceSampler(options) } = options;
  let rows = [], timer, pending, loaded = false, diskBytes = 0, diskRows = 0;
  let storageStatus = platform !== "linux" ? "unsupported" : filename ? "pending" : "memory_only";

  async function load(now) {
    loaded = true;
    if (!filename) return;
    let fh;
    try {
      fh = await fs.open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      const info = await fh.stat();
      if (!info.isFile() || info.size > maxFileBytes) throw new Error("invalid history");
      const data = Buffer.alloc(info.size);
      const { bytesRead } = await fh.read(data, 0, data.length, 0);
      const text = data.toString("utf8", 0, bytesRead);
      diskBytes = info.size;
      let rewrite = bytesRead !== info.size || !text.endsWith("\n") || (info.mode & 0o077);
      for (const line of text.split("\n")) {
        if (!line) continue;
        diskRows++;
        try {
          const p = JSON.parse(line), t = p.sampledAt;
          if (!recent(t, now) || t <= (rows.at(-1)?.sampledAt || 0)) { rewrite = true; continue; }
          rows.push({ sampledAt: t, gateway: cleanProcess(p.gateway, t), console: cleanProcess(p.console, t) });
        } catch { rewrite = true; }
      }
      rows = rows.slice(-maxRows);
      if (rewrite) diskBytes = maxFileBytes;
    } catch (err) {
      if (err.code !== "ENOENT") diskBytes = maxFileBytes;
    } finally { await fh?.close(); }
  }

  async function persist(row) {
    if (!filename) return;
    const line = rowText(row);
    let temp;
    try {
      await fs.mkdir(path.dirname(filename), { recursive: true, mode: 0o700 });
      if (diskBytes + line.length > maxFileBytes || diskRows >= maxRows + 20) {
        const compact = rows.map(rowText).join("");
        if (compact.length > maxFileBytes) throw new Error("oversized history");
        const tmp = `${filename}.tmp-${process.pid}`;
        const fh = await fs.open(tmp, "wx", 0o600);
        temp = tmp;
        try { await fh.writeFile(compact); } finally { await fh.close(); }
        await fs.rename(tmp, filename);
        temp = null;
        diskBytes = compact.length;
        diskRows = rows.length;
      } else {
        const flag = constants.O_APPEND | constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK;
        await fs.appendFile(filename, line, { flag, mode: 0o600 });
        diskBytes += line.length;
        diskRows++;
      }
      storageStatus = "ok";
    } catch {
      diskBytes = maxFileBytes;
      storageStatus = "memory_only";
      if (temp) await fs.unlink(temp).catch(() => {});
    }
  }

  async function collect() {
    const sampledAt = clock();
    if (!loaded) await load(sampledAt);
    if (rows.at(-1)?.sampledAt === sampledAt) return;
    if (rows.at(-1)?.sampledAt > sampledAt) diskBytes = maxFileBytes;
    rows = rows.filter(row => recent(row.sampledAt, sampledAt));
    let result;
    try { result = await sample(sampledAt); } catch { /* mark a real gap */ }
    const row = { sampledAt };
    for (const key of keys) {
      const p = row[key] = cleanProcess(result?.[key], sampledAt);
      if (!p) continue;
      const last = rows.findLast(r => r[key]);
      p.restarted = !!last && changed(last[key], p);
      if (last && !p.restarted && last[key].startedAt) p.startedAt = last[key].startedAt;
      if (p.restarted && p.startedAt <= last.sampledAt) p.startedAt = null;
    }
    rows.push(row);
    if (rows.length > maxRows) rows.shift();
    await persist(row);
  }

  function tick() {
    if (platform !== "linux") return;
    return pending ??= collect().catch(() => { storageStatus = "memory_only"; }).finally(() => { pending = null; });
  }
  return {
    start() {
      if (platform !== "linux" || timer) return;
      timer = setInterval(tick, intervalMs);
      timer.unref();
      return tick();
    },
    stop() { clearInterval(timer); timer = null; },
    getHistory() {
      const generatedAt = clock();
      return {
        generatedAt, intervalMs, windowMs, storageStatus,
        rows: rows.filter(r => recent(r.sampledAt, generatedAt)).map(r => ({
          sampledAt: r.sampledAt, gateway: publicProcess(r.gateway), console: publicProcess(r.console),
        })),
      };
    },
  };
}

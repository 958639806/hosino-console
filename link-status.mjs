// HOSINO-LINK-REAL-STATUS v1
// 纯函数：把 systemctl / ss / wg 采样装配成线路状态。不在这里执行命令。
// 约定：UDP 会话没有可读计数时标为不可检测，禁止填 0；ss 失败时连接数为 null，禁止假装 0；
// 监听 ≠ 对端可达；TCP ESTABLISHED ≠ 在线用户；累计流量 ≠ 当前速度。

import { parseEnvPort, resolveXrayPort, countEstablished, listenEntries, parseSsLine } from "./xray-port.mjs";

export const DEFAULT_HY2_PORT = 8443;
export const DEFAULT_XRAY_UNIT = "openclaw-xray-reality";
export const DEFAULT_HY2_UNIT = "hysteria2-temp";

export const DEFAULT_XRAY_8444_PORT = 8444;
export const DEFAULT_HY2_443_PORT = 443;
export const XRAY_8444_UNIT = "openclaw-xray-reality-8444";
export const HY2_443_UNIT = "hysteria2-udp443";

export const LINK_UNITS = [
  { id: "primary", unit: DEFAULT_XRAY_UNIT, role: "primary", label: "主线路", transport: "tcp", portSource: "xray", defaultPort: 2087 },
  { id: "tcp-8444", unit: XRAY_8444_UNIT, role: "backup", label: "备用线路 TCP 8444", transport: "tcp", portSource: "fixed", defaultPort: DEFAULT_XRAY_8444_PORT },
  { id: "udp-backup", unit: DEFAULT_HY2_UNIT, role: "backup", label: "备用线路 UDP 8443", transport: "udp", portSource: "hy2", defaultPort: DEFAULT_HY2_PORT },
  { id: "udp-443", unit: HY2_443_UNIT, role: "backup", label: "备用线路 UDP 443", transport: "udp", portSource: "fixed", defaultPort: DEFAULT_HY2_443_PORT },
  { id: "wg-la", unit: "openclaw-wireguard-la", role: "backup", label: "备用线路 LA", transport: "udp", portSource: "wg", defaultPort: 51820 },
  { id: "wg-phone", unit: "openclaw-wireguard-phone", role: "backup", label: "备用线路 手机", transport: "udp", portSource: "wg", defaultPort: 51821 },
];

export function parseHy2Port(v) {
  return parseEnvPort(v);
}

export function resolveHy2Port({ envPort, fallback = DEFAULT_HY2_PORT } = {}) {
  return parseHy2Port(envPort) || parseEnvPort(fallback) || DEFAULT_HY2_PORT;
}

export function protoListening(ssOut, proto, port) {
  const p = parseEnvPort(port);
  if (!p) return false;
  const keys = listenEntries(ssOut, [p]);
  return keys.includes(String(proto).toLowerCase() + ":" + p);
}

export function inventoryListenSpecs({ xrayPort, hy2Port, xray8444Port = DEFAULT_XRAY_8444_PORT, hy2443Port = DEFAULT_HY2_443_PORT, wgPorts = [51820, 51821] } = {}) {
  const specs = [
    { proto: "tcp", port: xrayPort },
    { proto: "tcp", port: xray8444Port },
    { proto: "udp", port: hy2Port },
    { proto: "udp", port: hy2443Port },
    ...wgPorts.map(p => ({ proto: "udp", port: p })),
  ];
  return specs.filter(s => parseEnvPort(s.port)).map(s => ({ proto: s.proto, port: parseEnvPort(s.port) }));
}

export function knownLinkListenKeys(ssOut, opts = {}) {
  const specs = opts.specs || inventoryListenSpecs(opts);
  const ports = specs.map(s => s.port);
  const allow = listenEntries(ssOut, ports);
  // 只保留清单内的协议+端口，避免把 nginx 的 TCP 443 当成 hy2 UDP 443
  const want = new Set(specs.map(s => s.proto + ":" + s.port));
  return allow.filter(k => want.has(k));
}

export function tcpEstablished(sample) {
  if (!sample || sample.ok === false) {
    return {
      available: false,
      connections: null,
      uniqueRemoteAddrs: null,
      reason: sample?.reason || "ss_failed",
      note: "采样失败，连接数未知，不是 0",
    };
  }
  const est = countEstablished(sample.text || "");
  return {
    available: true,
    connections: est.connections,
    uniqueRemoteAddrs: est.uniqueClients,
    reason: null,
    note: "当前 TCP ESTABLISHED（含探测/回落），不等于在线用户数",
  };
}

export function udpSessionsUnavailable(reason = "udp_sessions_not_observable") {
  return {
    available: false,
    connections: null,
    uniqueRemoteAddrs: null,
    reason,
    note: "UDP 无响应不能等同关闭，也没有与 TCP ESTABLISHED 对等的会话计数，标记为不可检测",
  };
}

export function trafficUnavailable(reason) {
  return { available: false, rxBytes: null, txBytes: null, reason, note: "未启用或无法读取分线路统计，不是 0", reset: null };
}

export function helperSafeOverlay(hx) {
  if (!hx || typeof hx !== "object") return {};
  const out = {};
  for (const k of ["sub", "uptimeSec", "restarts", "memoryBytes", "cpuSec", "version"]) {
    if (hx[k] != null) out[k] = hx[k];
  }
  // 故意不拷贝 connections / uniqueClients / listening / port：旧助手曾写死 8443。
  if (hx.config && typeof hx.config === "object") {
    const c = hx.config;
    out.config = {
      protocol: c.protocol,
      network: c.network,
      security: c.security,
      serverNames: c.serverNames,
      target: c.target,
      clients: typeof c.clients === "number" ? c.clients : undefined,
      flows: c.flows,
      shortIdCount: c.shortIdCount,
      outbounds: c.outbounds,
      routingRules: c.routingRules,
      logLevel: c.logLevel,
      statsApi: c.statsApi,
    };
  }
  return out;
}

function findUnit(units, name) {
  return (units || []).find(u => u.name === name) || null;
}

function serviceView(u) {
  if (!u) return { running: false, state: null, sub: null, since: null, sinceMs: null, pid: null };
  const running = u.active === true || u.state === "active";
  return {
    running,
    state: u.state || (running ? "active" : u.active === false ? "inactive" : null),
    sub: u.sub || null,
    since: u.since || null,
    sinceMs: u.sinceMs || null,
    pid: u.pid || null,
  };
}

function wgView(wgJson, unit, nowSec) {
  const ifs = wgJson?.interfaces || [];
  const name = String(unit || "").replace("openclaw-wireguard-", "wg-");
  const i = ifs.find(x => x.name === name) || null;
  if (!i) return { interfaceFound: false, peerOnline: false, peers: 0, onlinePeers: 0, lastHandshakeSec: null, traffic: trafficUnavailable("no_interface_dump") };
  const peers = Array.isArray(i.peers) ? i.peers : [];
  const online = peers.filter(p => p.latestHandshake && nowSec - p.latestHandshake < 180);
  const last = peers.reduce((a, p) => Math.max(a, p.latestHandshake || 0), 0) || null;
  const rx = peers.reduce((a, p) => a + (Number(p.rxBytes) || 0), 0);
  const tx = peers.reduce((a, p) => a + (Number(p.txBytes) || 0), 0);
  return {
    interfaceFound: true,
    peerOnline: online.length > 0,
    peers: peers.length,
    onlinePeers: online.length,
    lastHandshakeSec: last,
    traffic: {
      available: true,
      rxBytes: rx,
      txBytes: tx,
      reason: null,
      note: "wg show 累计字节，进程重启或握手重置后会清零，不是当前速度",
      source: "wg show all dump",
      reset: "interface or process restart",
    },
  };
}

export function assembleLinkStatus({
  now = Date.now(),
  units = [],
  ssListen = "",
  estabByKey = {},
  xrayPort,
  hy2Port,
  xray8444Port = DEFAULT_XRAY_8444_PORT,
  hy2443Port = DEFAULT_HY2_443_PORT,
  wgPorts = [51820, 51821],
  wgJson = null,
  hx = null,
  xrayStatsApi = null,
  reachability = null,
  errors = [],
} = {}) {
  const ts = Number.isFinite(now) ? now : Date.now();
  const nowSec = Math.floor(ts / 1000);
  const xp = parseEnvPort(xrayPort);
  const hp = parseEnvPort(hy2Port);
  const p8444 = parseEnvPort(xray8444Port) || DEFAULT_XRAY_8444_PORT;
  const p443 = parseEnvPort(hy2443Port) || DEFAULT_HY2_443_PORT;
  const listening = knownLinkListenKeys(ssListen, { xrayPort: xp, hy2Port: hp, xray8444Port: p8444, hy2443Port: p443, wgPorts });

  const instances = LINK_UNITS.map(meta => {
    const svc = serviceView(findUnit(units, meta.unit));
    const port = meta.portSource === "xray" ? xp : meta.portSource === "hy2" ? hp : meta.id === "tcp-8444" ? p8444 : meta.id === "udp-443" ? p443 : meta.defaultPort;
    const listenOk = protoListening(ssListen, meta.transport, port);
    const inst = {
      id: meta.id,
      unit: meta.unit,
      role: meta.role,
      label: meta.label,
      transport: meta.transport,
      port,
      service: svc,
      listen: {
        proto: meta.transport,
        port,
        state: listenOk ? "listening" : "not_listening",
        how: "ss",
      },
      sessions: meta.transport === "tcp"
        ? tcpEstablished(estabByKey["tcp:" + port] || { ok: false, reason: "missing_sample" })
        : udpSessionsUnavailable(),
      traffic: trafficUnavailable(meta.portSource === "xray"
        ? (xrayStatsApi === true ? "stats_api_not_collected" : "stats_api_not_enabled")
        : meta.portSource === "wg" ? "see_wireguard" : "no_per_ingress_counters"),
      lastActivity: { available: false, at: null, reason: "not_collected" },
      sampledAt: ts,
    };

    if (meta.portSource === "xray") {
      Object.assign(inst, helperSafeOverlay(hx));
      inst.listening = listenOk; // 兼容旧布尔字段
    }
    if (meta.portSource === "wg") {
      const w = wgView(wgJson, meta.unit, nowSec);
      inst.wireguard = {
        online: !!(svc.running && w.interfaceFound),
        peerOnline: w.peerOnline,
        peers: w.peers,
        onlinePeers: w.onlinePeers,
        lastHandshakeSec: w.lastHandshakeSec,
      };
      inst.traffic = w.traffic;
      inst.lastActivity = w.lastHandshakeSec
        ? { available: true, at: w.lastHandshakeSec * 1000, reason: null, note: "最近握手，180 秒内视为有设备在线" }
        : { available: true, at: null, reason: "no_handshake", note: "服务在线但暂无设备握手" };
    }
    return inst;
  });

  const primary = instances.find(i => i.id === "primary") || null;
  const tcp = primary?.sessions || tcpEstablished({ ok: false, reason: "missing_sample" });
  const xs = serviceView(findUnit(units, DEFAULT_XRAY_UNIT));
  const xray = primary ? {
    active: xs.running,
    since: xs.since,
    port: xp,
    connections: tcp.connections,
    uniqueClients: tcp.uniqueRemoteAddrs,
    listening: !!primary.listen && primary.listen.state === "listening",
    note: tcp.note || "连接数含探测/回落，不等于用户数",
    sessionsNote: tcp.available === false ? tcp.note : undefined,
    ...helperSafeOverlay(hx),
    // overlay 之后再锁回真实采样，避免旧 8443 助手覆盖
    port: xp,
    connections: tcp.connections,
    uniqueClients: tcp.uniqueRemoteAddrs,
    listening: !!primary.listen && primary.listen.state === "listening",
  } : null;

  const wg = instances.filter(i => i.id.startsWith("wg-")).map(i => ({
    name: i.id === "wg-la" ? "wg-la" : i.id === "wg-phone" ? "wg-phone" : i.unit,
    unit: i.unit,
    port: i.port,
    online: i.wireguard?.online ?? false,
    peerOnline: i.wireguard?.peerOnline ?? false,
    label: i.label,
  }));

  const services = (units || []).map(({ pid, ...s }) => s);

  return {
    schema: "HOSINO-LINK-REAL-STATUS v1",
    services,
    listening,
    instances,
    wireguard: wgJson ? { interfaces: wgJson.interfaces, onlinePeers: (wgJson.interfaces || []).reduce((a, i) => a + (i.peers || []).filter(p => p.online || (p.latestHandshake && nowSec - p.latestHandshake < 180)).length, 0), totalPeers: (wgJson.interfaces || []).reduce((a, i) => a + (i.peers || []).length, 0) } : null,
    wg,
    xray,
    reachability: reachability || unconfiguredReachability(ts),
    error: errors.length ? errors.join("; ") : null,
    ts,
    sample: { at: ts, zone: "Asia/Singapore", kind: "live-host-commands" },
  };
}

export function unconfiguredReachability(ts = Date.now()) {
  return {
    configured: false,
    status: "unconfigured",
    message: "未配置大陆探测源，无法判断国内是否可达。服务器本机自测或境外结果都不能代表大陆线路。",
    region: null,
    sampledAt: null,
    checks: [],
    ts,
  };
}

export { parseSsLine, resolveXrayPort };

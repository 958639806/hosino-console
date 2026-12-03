// HOSINO-LINK-REACHABILITY v1
// 大陆到本机入口的按需探测：只允许探测已配置的自有主机 + 已知入口端口。
// 没有大陆探测源时返回 unconfigured，绝不由本机自测或境外结果宣称「未被墙」。

export const PROBE_PROTOS = ["icmp", "tcp", "udp", "tls", "hy2"];

export function parseAllowedHosts(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || "").split(/[\s,]+/);
  const out = [];
  for (const h of list) {
    const s = String(h || "").trim().toLowerCase();
    if (!s) continue;
    if (isIpv4(s) || isHostname(s)) out.push(s);
  }
  return [...new Set(out)];
}

export function isIpv4(s) {
  const p = String(s || "").split(".");
  return p.length === 4 && p.every(x => /^(0|[1-9]\d{0,2})$/.test(x) && +x <= 255);
}

export function isHostname(s) {
  return /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(String(s || "").toLowerCase());
}

export function knownLinkPorts({ xrayPort, hy2Port, webPorts = [80, 443], wgPorts = [51820, 51821] } = {}) {
  return [...new Set([xrayPort, hy2Port, ...webPorts, ...wgPorts].map(n => Number(n)).filter(n => Number.isInteger(n) && n >= 1 && n <= 65535))];
}

export function isPrivateOrLocalHost(host) {
  const h = String(host || "").toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "0.0.0.0") return true;
  if (!isIpv4(h)) return false;
  const [a, b] = h.split(".").map(Number);
  if (a === 10 || a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 169 && b === 254) return true;
  return false;
}

/**
 * SSRF / 扫描防护：主机必须在自有允许名单（精确匹配），端口必须在已知入口端口内。
 * 不在这里做 DNS 解析；若传入主机名，也必须先出现在允许名单。禁止任意 URL / 内网地址。
 */
export function allowProbeTarget({ host, port, proto } = {}, { selfHosts, allowedPorts } = {}) {
  const reasons = [];
  const h = String(host || "").trim().toLowerCase();
  const p = Number(port);
  const pr = String(proto || "tcp").toLowerCase();
  if (!h) reasons.push("missing_host");
  if (!selfHosts || !selfHosts.length) reasons.push("self_hosts_unconfigured");
  if (h && isPrivateOrLocalHost(h)) reasons.push("private_or_local_host");
  if (h && selfHosts?.length && !selfHosts.map(s => String(s).toLowerCase()).includes(h)) reasons.push("host_not_allowlisted");
  if (pr === "icmp") {
    if (port != null && port !== "" && Number.isFinite(p) && p !== 0) reasons.push("icmp_has_no_port");
  } else {
    if (!Number.isInteger(p) || p < 1 || p > 65535) reasons.push("invalid_port");
    else if (!allowedPorts?.includes(p)) reasons.push("port_not_allowlisted");
  }
  if (pr === "hy2") reasons.push("hy2_handshake_untested"); // 调用方可单独处理
  return { ok: reasons.length === 0, reasons, host: h, port: pr === "icmp" ? null : p, proto: pr };
}

export function unconfiguredProbeResult(ts = Date.now(), extra = {}) {
  return {
    configured: false,
    status: "unconfigured",
    message: "未配置大陆探测源，无法判断国内是否可达。服务器本机自测或境外结果都不能代表大陆线路。",
    region: null,
    sampledAt: null,
    checks: [],
    ts,
    ...extra,
  };
}

export function isMainlandRegion(row) {
  const code = String(row?.regionCode || row?.countryCode || "").toUpperCase();
  const name = String(row?.region || row?.country || "");
  // 仅中国大陆。HK/MO/TW 不当作大陆探测点。
  if (code === "CN" || code === "CHN") return true;
  if (code === "HK" || code === "MO" || code === "TW") return false;
  if (/中国大陆|内地/.test(name)) return true;
  if (/hong\s*kong|macao|macau|taiwan|香港|澳门|台湾/i.test(name)) return false;
  return false;
}

/**
 * 把单次探测点结果解释成语义，不做「被墙」总判。
 */
export function interpretCheck(row) {
  const mainland = isMainlandRegion(row);
  const outcome = row?.outcome;
  const proto = String(row?.proto || "").toLowerCase();
  const notes = [];
  if (!mainland) notes.push("非大陆探测点，不能用来宣称大陆可达或被墙");
  if (outcome === "timeout") notes.push("单次超时不足以判定被墙");
  if (proto === "icmp" && outcome === "ok") notes.push("ICMP 通不等于入口协议可用");
  if (proto === "tcp" && outcome === "ok") notes.push("TCP 握手成功只说明该端口可连接，不等于代理可用");
  if (proto === "udp" && (outcome === "timeout" || outcome === "no_response")) notes.push("UDP 无响应不能等同端口关闭");
  if (proto === "tls" || proto === "https" || proto === "http") notes.push("HTTP/TLS 结果受 SNI 和证书域名影响，与入口端口探测不是同一回事");
  if (proto === "hy2") notes.push("没有大陆受控客户端时，hy2 实际握手标为未测");
  let status = "unknown";
  if (outcome === "untested" || proto === "hy2") status = "untested";
  else if (outcome === "ok") status = mainland ? "reachable" : "reachable_offshore_only";
  else if (outcome === "timeout" || outcome === "no_response") status = "inconclusive";
  else if (outcome === "error") status = "error";
  else if (outcome === "pending") status = "pending";
  return { ...row, mainland, status, notes };
}

export function summarizeChecks(checks) {
  const rows = (checks || []).map(interpretCheck);
  const mainland = rows.filter(r => r.mainland);
  const offshore = rows.filter(r => !r.mainland);
  if (!rows.length) return { verdict: "unconfigured", message: "没有探测结果", rows };
  if (!mainland.length) {
    return {
      verdict: "offshore_only",
      message: "只有境外探测结果，不能宣称大陆畅通或被墙",
      rows,
    };
  }
  const timeouts = mainland.filter(r => r.outcome === "timeout" || r.outcome === "no_response");
  const oks = mainland.filter(r => r.outcome === "ok");
  const errors = mainland.filter(r => r.outcome === "error");
  const untested = mainland.filter(r => r.status === "untested");
  if (oks.length && timeouts.length) {
    return { verdict: "inconclusive", message: "大陆探测点结果不一致，单次超时不直接判墙", rows };
  }
  if (timeouts.length === 1 && mainland.length === 1) {
    return { verdict: "inconclusive", message: "仅一次超时，不直接判墙，需换协议或复测", rows };
  }
  if (oks.length && !timeouts.length && !errors.length) {
    return { verdict: "partial_reachable", message: "所列大陆探测仅表示这些协议/端口可达，不等于代理可用，也不覆盖未测协议", rows };
  }
  if (!oks.length && timeouts.length > 1 && untested.length === 0 && errors.length === 0) {
    return { verdict: "inconclusive", message: "多次超时仍不能单独定为被墙，需结合多协议与更多探测点", rows };
  }
  return { verdict: "inconclusive", message: "结果不足以给出是否被墙的结论", rows };
}

/**
 * 配置探测后端。默认不启用。公开 API 密钥不得写进仓库。
 * provider 仅记录已查证过的官方接口名，调用方自行实现网络请求。
 */
export function readProbeConfig(env = {}) {
  const provider = String(env.HOSINO_PROBE_PROVIDER || "").trim().toLowerCase();
  const selfHosts = parseAllowedHosts(env.HOSINO_PUBLIC_IP || env.HOSINO_PROBE_SELF_HOSTS || "");
  const regions = String(env.HOSINO_PROBE_REGIONS || "CN").split(/[\s,]+/).filter(Boolean);
  const hasKey = Boolean(String(env.HOSINO_PROBE_API_KEY || "").trim());
  if (!provider || !selfHosts.length) {
    return { configured: false, provider: provider || null, selfHosts, regions, hasKey, reason: !provider ? "no_provider" : "no_self_hosts" };
  }
  return { configured: true, provider, selfHosts, regions, hasKey, reason: null };
}

export function planProbeRun({ host, ports, protos, config, allowedPorts }) {
  if (!config?.configured) return { ok: false, status: 200, body: unconfiguredProbeResult(Date.now(), { reason: config?.reason || "no_provider" }) };
  const jobs = [];
  const rejected = [];
  for (const proto of protos || ["tcp"]) {
    const list = proto === "icmp" ? [null] : (ports || allowedPorts || []);
    for (const port of list) {
      const verdict = allowProbeTarget({ host, port, proto }, { selfHosts: config.selfHosts, allowedPorts });
      if (proto === "hy2") {
        rejected.push({ host, port, proto, reasons: ["hy2_handshake_untested"], status: "untested" });
        continue;
      }
      if (!verdict.ok) rejected.push({ host, port, proto, reasons: verdict.reasons });
      else jobs.push({ host: verdict.host, port: verdict.port, proto: verdict.proto, regions: config.regions });
    }
  }
  return { ok: true, jobs, rejected, provider: config.provider };
}

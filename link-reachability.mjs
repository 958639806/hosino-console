import { normalizeHostHealth } from "./host-health.mjs";
import { Agent, get } from "node:https";
import { unconfiguredReachability } from "./link-status.mjs";
import { createLineHistory, parseProbeMeasurement } from "./line-history.mjs";

const sampleLimit = 2048;
const maxAgeMs = 4 * 60_000;
const agent = new Agent({ keepAlive: false });

function readSample(body, now) {
  try {
    const payload = JSON.parse(body);
    const sample = parseProbeMeasurement(payload, now);
    return sample ? { sample, host: payload.host } : null;
  } catch {
    return null;
  }
}

function fetchSample(url, timeoutMs) {
  const signal = AbortSignal.timeout(timeoutMs);
  const started = performance.now();
  return new Promise(resolve => {
    let reverse;
    const request = get(url, { agent, signal }, response => {
      const httpStatus = response.statusCode;
      reverse = {
        status: httpStatus >= 200 && httpStatus < 500 ? "reachable" : "error",
        sampledAt: Date.now(),
        delayMs: Math.round(performance.now() - started),
        httpStatus,
      };
      if (httpStatus !== 200) {
        response.destroy();
        resolve({ reverse });
        return;
      }

      let bytes = 0;
      const chunks = [];
      response.on("data", chunk => {
        bytes += chunk.length;
        if (bytes > sampleLimit) {
          response.destroy();
          resolve({ reverse });
          return;
        }
        chunks.push(chunk);
      });
      response.once("end", () => resolve({ reverse, body: Buffer.concat(chunks).toString("utf8") }));
      response.once("error", () => resolve({ reverse }));
      response.once("close", () => resolve({ reverse }));
    });
    request.once("error", () => resolve({
      reverse: reverse || {
        status: signal.aborted ? "timeout" : "error",
        sampledAt: Date.now(),
        delayMs: null,
        httpStatus: null,
      },
    }));
  });
}

export function createLinkReachability({ sampleUrl, timeoutMs = 5_000, historyPath, fetch = fetchSample, clock = Date.now } = {}) {
  let url;
  try {
    const candidate = new URL(sampleUrl);
    if (candidate.protocol === "https:" && !candidate.username && !candidate.password && !candidate.hash && candidate.port !== "0") url = candidate;
  } catch {}

  const history = createLineHistory(url ? historyPath : undefined, { clock });
  let lastForward;
  let remoteHost = null;
  let inFlight;

  async function poll() {
    if (!url) return unconfiguredReachability();
    const { reverse, body } = await fetch(url, timeoutMs);
    const now = clock();
    lastForward ??= history.latest("beijingToLosAngeles", now);
    const result = readSample(body, now);
    const sample = result?.sample;
    const currentForward = sample && (!lastForward || sample.sampledAt >= lastForward.sampledAt);
    if (currentForward) {
      lastForward = sample;
      const host = normalizeHostHealth(result.host, now);
      if (host && Math.abs(host.sampledAt - sample.sampledAt) <= 30_000 &&
          now - host.sampledAt <= maxAgeMs && host.sampledAt > (remoteHost?.sampledAt || 0)) remoteHost = host;
    }
    history.record({ beijingToLosAngeles: currentForward ? sample : null, losAngelesToBeijing: reverse }, now);
    const forward = lastForward && now - lastForward.sampledAt > maxAgeMs
      ? { ...lastForward, status: "stale" }
      : lastForward || { status: "pending", sampledAt: null, delayMs: null, httpStatus: null };

    return {
      configured: true,
      status: "sampled",
      sampledAt: reverse.sampledAt,
      directions: { beijingToLosAngeles: forward, losAngelesToBeijing: reverse },
    };
  }

  function check() {
    if (!inFlight) inFlight = poll().finally(() => { inFlight = undefined; });
    return inFlight;
  }

  check.configured = !!url;
  check.getRemoteHealth = () => ({
    status: !url ? "unconfigured" : !remoteHost ? "pending" :
      clock() - remoteHost.sampledAt > maxAgeMs ? "stale" : "sampled",
    metrics: remoteHost,
  });
  check.getHistory = () => {
    const result = history.getHistory();
    if (!url) result.storageStatus = "unconfigured";
    return { ...result, generatedAt: clock() };
  };
  return check;
}

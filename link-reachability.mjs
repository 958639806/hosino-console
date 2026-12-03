import { Agent, get } from "node:https";
import { unconfiguredReachability } from "./link-status.mjs";

const sampleLimit = 2048;
const maxAgeMs = 4 * 60_000;
const agent = new Agent({ keepAlive: false });

function readSample(body, now) {
  try {
    const { status, sampledAt, delayMs, httpStatus } = JSON.parse(body);
    if (!["reachable", "timeout", "error"].includes(status)) return null;
    if (!Number.isSafeInteger(sampledAt) || sampledAt < 1 || sampledAt > now + 30_000) return null;
    if (delayMs !== null && (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 60_000)) return null;
    if (httpStatus !== null && (!Number.isInteger(httpStatus) || httpStatus < 100 || httpStatus > 599)) return null;
    return { status, sampledAt, delayMs, httpStatus };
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

export function createLinkReachability({ sampleUrl, timeoutMs = 5_000 } = {}) {
  let url;
  try {
    const candidate = new URL(sampleUrl);
    if (candidate.protocol === "https:" && !candidate.username && !candidate.password && !candidate.hash) url = candidate;
  } catch {}

  let lastForward;
  return async () => {
    if (!url) return unconfiguredReachability();
    const { reverse, body } = await fetchSample(url, timeoutMs);
    const now = Date.now();
    const sample = readSample(body, now);
    if (sample && (!lastForward || sample.sampledAt >= lastForward.sampledAt)) lastForward = sample;
    const forward = lastForward && now - lastForward.sampledAt > maxAgeMs
      ? { ...lastForward, status: "stale" }
      : lastForward || { status: "pending", sampledAt: null, delayMs: null, httpStatus: null };

    return {
      configured: true,
      status: "sampled",
      sampledAt: reverse.sampledAt,
      directions: { beijingToLosAngeles: forward, losAngelesToBeijing: reverse },
    };
  };
}

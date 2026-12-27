import { randomBytes } from "node:crypto";
import { inspectMp3 } from "./asr-mimo.mjs";

// The ordinary player never enters this code. Only the fixed server sample may be billed.
const TTL_MS = 60_000, MAX_BYTES = 1024 * 1024;
const fail = (http, message) => Object.assign(new Error(message), { http });
const expired = () => fail(409, "确认已失效或音色、型号有变化，请刷新后重新确认。");
const exactKeys = (value, keys) => value && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));

async function readAudio(response) {
  const type = response.headers.get("content-type") || "";
  if (!response.ok || !response.body || !/^(?:audio\/(?:mpeg|mp3)|application\/octet-stream)(?:;|$)/i.test(type)
    || Number(response.headers.get("content-length")) > MAX_BYTES) {
    await response.body?.cancel().catch(() => {});
    throw new Error("audio response");
  }
  const parts = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new Error("audio size");
    parts.push(chunk);
  }
  const buf = Buffer.concat(parts), info = inspectMp3(buf);
  if (!info?.ok || info.durationMs > 60_000) throw new Error("audio format");
  return buf;
}

export function createVoicePreview({ ownerSession, current, fish, checkRate, requireKey, gapMs, now = Date.now }) {
  const tickets = new Map();
  let busy = false, nextTime = 0;

  function owner(req) {
    // A session can expire or be logged out while reading the POST body.
    const sid = ownerSession(req);
    if (typeof sid !== "string" || !sid) throw fail(401, "请先以主人身份登录。");
    return sid;
  }

  function selection(body, confirming) {
    const keys = ["route", "model", "referenceId", "sample"];
    if (confirming) keys.push("token", "confirm", "feeConfirmed");
    if (!exactKeys(body, keys) || !["daily", "normal"].includes(body.route)) throw fail(400, "请使用音色库的付费试听入口。");

    // Re-read the saved selection at each step. Never accept a route, voice or text override.
    let r;
    try { r = current(); } catch { throw expired(); }
    const daily = body.route === "daily", model = daily ? "s3-pro" : "drama-3";
    const allowed = daily ? r?.dailyPaid === true && r.source === "configured" && r.dailyModel === model
      : r?.normalPaid === true && ["configured", "default"].includes(r.source) && r.normalModel === model;
    if (!allowed || r.previewModel !== "s3-pro-free" || typeof r.referenceId !== "string" || !/^[0-9a-f]{32}$/.test(r.referenceId)
      || typeof r.sample !== "string" || !r.sample || r.sample.length > 40) {
      throw fail(409, "当前未开放这条付费试听线路，请核对服务器设置和音色。");
    }
    if (body.model !== model || body.referenceId !== r.referenceId || body.sample !== r.sample) throw expired();
    return { route: body.route, model, referenceId: r.referenceId, sample: r.sample };
  }

  function available() {
    if (busy) throw fail(409, "已有付费试听在生成，请等待结果。");
    const left = nextTime - now();
    if (left > 0) throw fail(429, "请等 " + Math.ceil(left / 1000) + " 秒后再试听。");
    try {
      if (!requireKey()?.trim()) throw new Error("missing");
    } catch {
      throw Object.assign(fail(503, "服务器未配置 Fish 密钥，本次未提交合成。"), { code: "voice_preview_key_missing" });
    }
  }

  function prepare(body, req) {
    const sid = owner(req), spec = selection(body, false);
    available();
    checkRate(sid, true);
    const time = now();
    for (const [id, ticket] of tickets) if (ticket.expires <= time) tickets.delete(id);
    if (!tickets.has(sid) && tickets.size >= 64) throw fail(429, "待确认的请求过多，请稍后再试。");
    const token = randomBytes(24).toString("hex");
    tickets.set(sid, { spec, token, expires: time + TTL_MS });
    return { ...spec, token, validSeconds: TTL_MS / 1000 };
  }

  async function confirm(body, req) {
    const sid = owner(req), ticket = tickets.get(sid);
    if (!ticket || ticket.token !== body?.token) throw expired();
    tickets.delete(sid); // One attempt per confirmation, including failed attempts.
    if (body.confirm !== true || body.feeConfirmed !== true) throw fail(428, "请先确认本次试听费用。");
    if (ticket.expires <= now()) throw expired();
    const spec = selection(body, true);
    if (Object.keys(spec).some(k => spec[k] !== ticket.spec[k])) throw expired();
    available();
    checkRate(sid, false);
    busy = true;
    tickets.clear(); // Only the first concurrent confirmation may reach the provider.
    try {
      const response = await fish("/v1/tts", {
        method: "POST", redirect: "error", headers: { "Content-Type": "application/json", model: spec.model },
        body: JSON.stringify({ text: spec.sample, reference_id: spec.referenceId, format: "mp3", temperature: 0.5, top_p: 0.6 }),
      });
      const buf = await readAudio(response);
      return { __raw: { type: "audio/mpeg", buf, headers: {
        "cache-control": "private, no-store", "cross-origin-resource-policy": "same-origin", "x-voice-model": spec.model,
      } } };
    } catch {
      throw fail(502, "未取得可播放的音频。可能已计费，请核对 Fish 账单。未重试或切换线路。");
    } finally {
      busy = false;
      nextTime = now() + gapMs;
    }
  }

  return { prepare, confirm };
}

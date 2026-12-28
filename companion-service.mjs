import path from "node:path";
import fs from "node:fs/promises";
import { constants } from "node:fs";
import { createCompanionCall } from "./companion-call.mjs";
import { createRoleSelfie, imageType } from "./role-selfie.mjs";
import { createCompanionSubscription } from "./companion-subscription.mjs";

const problem = (http, message) => Object.assign(new Error(message), { http });
const maxImage = 10 * 1024 * 1024;
async function referenceImage(file) {
  if (!path.isAbsolute(file) || await fs.realpath(file) !== file) return null;
  const fd = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const st = await fd.stat();
    if (!st.isFile() || st.nlink !== 1 || st.size > maxImage || st.size < 24) return null;
    const bytes = Buffer.alloc(st.size);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await fd.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) return null;
      offset += bytesRead;
    }
    if ((await fd.stat()).ctimeMs !== st.ctimeMs || !imageType(bytes, maxImage)) return null;
    return bytes;
  } finally { await fd.close(); }
}
function count(value, fallback, max) {
  if (value == null || value === "") return fallback;
  return /^\d+$/.test(value) && +value <= max ? +value : 0;
}

export function createCompanionService({
  data, workspace, isOwner, sameOrigin, cookieSid, getVoice, asr, quietGuard, log,
  env = process.env, subscription = createCompanionSubscription(), callFactory = createCompanionCall,
}) {
  const name = "星野";
  const ref = env.HS_COMPANION_REFERENCE || path.join(workspace, "stickers", "星野形象-gpt-image-2.png");
  const getReference = () => referenceImage(ref).catch(() => null);
  const album = createRoleSelfie({
    dir: path.join(data, "role-selfie"), getReference, getPersona: () => name,
    available: subscription.available, generate: subscription.selfie, limit: count(env.HS_SELFIE_DAILY, 5, 100),
  });
  const phone = callFactory({
    dir: path.join(data, "voice-calls"), isOwner, sameOrigin, cookieSid, getVoice, asr,
    getPersona: () => env.HS_COMPANION_PERSONA?.trim().slice(0, 1500) ||
      "你是星野，正在和主人一对一通话。说话亲近，偶尔俏皮，有自己的主见。认真听对方说什么，不捏造线下经历或没听过的往事。",
    subscriptionReady: subscription.available, generate: subscription.text,
    normalTtsModel: env.HS_CALL_TTS_MODEL?.trim() || "s3-pro-free",
    dailyLimitSeconds: count(env.HS_LIVE_DAILY_SECONDS, 1800, 1800),
  });
  async function handle(req, url, body) {
    if (!isOwner(req)) throw problem(401, "请先登录");
    const route = url.pathname.slice("/api/companion/".length);
    if (req.method === "GET") {
      if (route === "status") {
        const [voice, selfie] = await Promise.all([phone.status(), album.status()]);
        return { name, ...voice, selfie };
      }
      if (route === "album") return { items: await album.list() };
      if (route === "avatar") {
        const buf = await getReference();
        if (!buf) throw problem(404, "尚未设置角色参考图");
        return { __raw: { buf, type: imageType(buf) } };
      }
      if (route.startsWith("photo/")) return { __raw: await album.read(route.slice(6)) };
    }
    if (req.method !== "POST" || !["ticket", "selfie", "delete", "favorite"].includes(route)) throw problem(404, "接口不存在");
    if (req.headers["x-hs"] !== "1") throw problem(403, "拒绝跨站请求");
    sameOrigin(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw problem(400, "请求格式不正确");
    const op = "companion." + route;
    try {
      quietGuard?.(op);
      let result;
      if (route === "ticket") result = await phone.ticket(req, body);
      if (route === "selfie") result = await album.create(body);
      if (route === "delete") {
        if (body.confirm !== true) throw problem(400, "请先确认删除照片");
        result = await album.remove(body.id);
      }
      if (route === "favorite") result = await album.favorite(body.id, body.value);
      log?.(req, op, "", true);
      return result;
    } catch (e) {
      log?.(req, op, "", false, e);
      if (Number.isInteger(e.http)) throw e;
      throw problem(503, "暂时无法完成操作，请先检查当前状态");
    }
  }
  return { handle, attach: phone.attach, logout: phone.logout, close: phone.close, busy: phone.busy };
}

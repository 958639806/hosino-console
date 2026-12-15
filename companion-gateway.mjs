import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import net from "node:net";
import path from "node:path";
import fs from "node:fs/promises";
import { runCompanionTurn } from "./companion-codex-session.mjs";

const fail = () => { throw new Error("订阅连接不可用"); };
const MAX = 14 * 1024 * 1024;
function authenticate(line, proof, secret, nonce) {
  if (proof.length !== 64 || !/^[0-9a-f]{64}$/.test(proof)) fail();
  const expected = createHmac("sha256", secret).update("hosino-companion-1\0")
    .update(nonce).update("\0").update(line).digest();
  if (!timingSafeEqual(expected, Buffer.from(proof, "hex"))) fail();
  const job = JSON.parse(line.toString("utf8"));
  const keys = Object.keys(job).sort().join(",");
  if (job.kind === "status" && keys === "kind") return job;
  if (job.kind === "text" && keys === "kind,messages" && line.length <= 65536 && Array.isArray(job.messages)) return job;
  if (job.kind === "selfie" && keys === "image,kind,prompt" && typeof job.image === "string" &&
      typeof job.prompt === "string" && job.prompt.length <= 2048) {
    const reference = Buffer.from(job.image, "base64");
    if (!reference.length || reference.length > 10 * 1024 * 1024 || reference.toString("base64") !== job.image) fail();
    return { kind: job.kind, prompt: job.prompt, reference };
  }
  fail();
}
const bindingId = b => {
  if (!b?.profileId || !b.accountId || b.ref !== createHash("sha256").update(b.accountId).digest("hex")) fail();
  return b.profileId + "\0" + b.ref;
};

// Reuse only the gateway's managed subscription login and fixed, memory-limited
// launcher. This endpoint has no interface for arbitrary models, paths or CLI args.
export async function startCompanionGateway({
  socketPath, capability, home, getConfig, getBinding, createClient, startOptions,
  run = runCompanionTurn, uid = process.getuid?.(),
}) {
  if (!Buffer.isBuffer(capability) || capability.length !== 32 || !path.isAbsolute(home)) fail();
  const windows = process.platform === "win32";
  if (windows) {
    if (!socketPath.startsWith("\\\\.\\pipe\\hosino-test-") || uid !== undefined) fail();
  } else {
    const parent = path.dirname(socketPath), dir = await fs.lstat(parent);
    if (!path.isAbsolute(socketPath) || path.basename(socketPath) !== "companion.sock" ||
        await fs.realpath(parent) !== parent || !dir.isDirectory() || (dir.mode & 0o777) !== 0o700 ||
        dir.uid !== uid || uid !== process.getuid()) fail();
    const stale = await fs.lstat(socketPath).catch(err => { if (err.code !== "ENOENT") throw err; });
    if (stale) {
      if (!stale.isSocket() || stale.uid !== uid) fail();
      await new Promise((resolve, reject) => {
        const probe = net.createConnection(socketPath);
        probe.setTimeout(1000, () => probe.destroy(new Error("busy")));
        probe.on("connect", () => probe.destroy(new Error("busy")));
        probe.on("error", e => e.code === "ECONNREFUSED" ? resolve() : reject(e));
      });
      const now = await fs.lstat(socketPath);
      if (now.dev !== stale.dev || now.ino !== stale.ino) fail();
      await fs.unlink(socketPath);
    }
  }
  const key = Buffer.from(capability);
  const sockets = new Set(), jobs = new Map();
  const cwd = path.parse(home).root;
  let closing;
  async function turn(job, signal, onDelta) {
    const binding = await getBinding(), identity = bindingId(binding);
    const assertCurrentAsync = async () => {
      signal.throwIfAborted();
      if (bindingId(await getBinding()) !== identity) fail();
    };
    if (job.kind === "status") return { ready: true };
    const config = await getConfig();
    if (!config || typeof config !== "object") fail();
    const options = startOptions(home, cwd);
    if (options.transport !== "stdio" || options.commandSource !== "config" || options.cwd !== cwd ||
        Object.keys(options.env).some(k => /TOKEN|PASSWORD|SECRET|API_KEY|BASE_URL|PROXY/i.test(k))) fail();
    await assertCurrentAsync();
    const client = await createClient({
      config, agentId: "main", agentDir: path.join(home, ".openclaw/agents/main/agent"),
      authProfileId: binding.profileId, authRequirement: "subscription", abandonSignal: signal,
      timeoutMs: 18000, assertCurrentAsync, startOptions: options,
    });
    try {
      await assertCurrentAsync();
      const { account } = await client.request("account/read", { refreshToken: false });
      if (account?.type !== "chatgpt" || (account.accountId && account.accountId !== binding.accountId)) fail();
      const value = await run({ ...job, client, signal, onDelta, cwd, codexHome: path.join(home, ".codex"), model: "gpt-6-luna" });
      await assertCurrentAsync();
      if (job.kind === "text" && typeof value === "string" && value.length <= 4096) return { text: value };
      if (job.kind === "selfie" && Buffer.isBuffer(value) && value.length <= 12 * 1024 * 1024) return { image: value.toString("base64") };
      fail();
    } finally { await client.closeAndWait(); }
  }
  const server = net.createServer(socket => {
    if (closing || sockets.size >= 4) return socket.destroy();
    sockets.add(socket);
    const nonce = randomBytes(32).toString("hex"), ctrl = new AbortController();
    let received = false, size = 0, proof, chunks = [];
    let timer = setTimeout(() => socket.destroy(), 5000);
    socket.on("error", () => socket.destroy());
    socket.once("close", () => {
      ctrl.abort(); clearTimeout(timer); sockets.delete(socket);
    });
    const send = (event, last) => {
      if (socket.destroyed || socket.writableEnded || ctrl.signal.aborted) return;
      if (socket.writableLength > 256 * 1024) return socket.destroy();
      const wire = JSON.stringify(event) + "\n";
      if (last) socket.end(wire); else socket.write(wire);
    };
    socket.write(nonce + "\n");
    socket.on("data", bytes => {
      if (received || (size += bytes.length) > MAX + 66) return socket.destroy();
      try {
        while (bytes.length) {
          const lf = bytes.indexOf(10);
          if (lf < 0) { chunks.push(bytes); return; }
          chunks.push(bytes.subarray(0, lf));
          const line = Buffer.concat(chunks);
          chunks = []; bytes = bytes.subarray(lf + 1);
          if (proof === undefined) {
            if (line.length !== 64) return socket.destroy();
            proof = line.toString("utf8");
            continue;
          }
          if (bytes.length) return socket.destroy();
          received = true;
          const job = authenticate(line, proof, key, nonce);
          const kind = job.kind;
          if (jobs.has(kind) && kind !== "status") return send({ type: "error" }, true);
          clearTimeout(timer);
          timer = setTimeout(() => socket.destroy(), kind === "selfie" ? 324000 : kind === "text" ? 31000 : 2500);
          const task = turn(job, ctrl.signal, text => send({ type: "delta", text }))
            .then(result => send({ type: "result", kind, ...result }, true))
            .catch(() => send({ type: "error" }, true))
            .finally(() => { if (jobs.get(kind) === task) jobs.delete(kind); });
          if (kind !== "status") jobs.set(kind, task);
        }
      } catch { socket.destroy(); }
    });
  });
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, () => { server.off("error", reject); resolve(); });
    });
    if (!windows) await fs.chmod(socketPath, 0o600);
  } catch (e) {
    key.fill(0);
    if (server.listening) server.close();
    throw e;
  }
  const handle = {
    close() {
      if (!closing) closing = (async () => {
        key.fill(0);
        const stopped = new Promise(resolve => server.close(resolve));
        for (const socket of sockets) socket.destroy();
        await Promise.allSettled([stopped, ...jobs.values()]);
      })();
      return closing;
    },
  };
  // An optional peer must never surface an unhandled error in the QQ gateway.
  server.on("error", () => { void handle.close(); });
  return handle;
}

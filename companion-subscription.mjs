import fs from "node:fs/promises";
import { constants } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createHmac } from "node:crypto";

// The browser never sees the local capability, the OAuth profile or a provider selector.
const offline = () => Object.assign(new Error("无法使用已登录的 ChatGPT 订阅"), { http: 503 });
const begin = (key, challenge, frame) => createHmac("sha256", key)
  .update("hosino-companion-1\0").update(challenge).update("\0").update(frame).digest("hex");

async function authorize(directory) {
  if (process.platform === "win32" || !path.isAbsolute(directory) || await fs.realpath(directory) !== directory) throw offline();
  const socketPath = path.join(directory, "companion.sock");
  const uid = process.getuid();
  const safe = (st, mode) => st.uid === uid && (st.mode & 0o777) === mode && !st.isSymbolicLink();
  const folder = await fs.lstat(directory), sock = await fs.lstat(socketPath);
  if (!folder.isDirectory() || !safe(folder, 0o700) || !sock.isSocket() || !safe(sock, 0o600)) throw offline();
  const file = await fs.open(path.join(directory, "capability"), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const st = await file.stat();
    if (!st.isFile() || st.nlink !== 1 || st.size !== 32 || !safe(st, 0o600)) throw offline();
    const key = await file.readFile();
    if (key.length !== 32) throw offline();
    return { key, socketPath };
  } finally { await file.close(); }
}

export function createCompanionSubscription({
  directory = path.join(os.homedir(), ".local/state/hosino-native-codex"), credentials = authorize,
  connect = socketPath => net.createConnection(socketPath),
} = {}) {
  async function invoke(request, { signal, onDelta } = {}) {
    signal?.throwIfAborted();
    const { key, socketPath } = await credentials(directory);
    try {
      signal?.throwIfAborted();
      const frame = Buffer.from(JSON.stringify(request));
      const picture = request.kind === "selfie", probe = request.kind === "status";
      if (frame.length > (picture ? 14 * 1024 * 1024 : 65536)) throw offline();
      const max = picture ? 17 * 1024 * 1024 : 65536;
      return await new Promise((resolve, reject) => {
        const socket = connect(socketPath);
        let ended = false, sent = false, parts = [], length = 0, total = 0;
        const timer = setTimeout(() => finish(false), probe ? 3000 : picture ? 325000 : 32000);
        const abort = () => finish(false);
        function finish(ok, value) {
          if (ended) return;
          ended = true;
          clearTimeout(timer);
          signal?.removeEventListener("abort", abort);
          socket.destroy();
          if (ok) resolve(value);
          else reject(signal?.aborted ? signal.reason : offline());
        }
        signal?.addEventListener("abort", abort, { once: true });
        if (signal?.aborted) return abort();
        socket.on("error", abort).on("close", abort);
        function line(raw) {
          if (!sent) {
            const challenge = raw.toString("ascii");
            if (!/^[0-9a-f]{64}$/.test(challenge)) throw offline();
            sent = true;
            socket.write(begin(key, challenge, frame) + "\n");
            socket.write(frame);
            socket.write("\n");
            return;
          }
          const v = JSON.parse(raw.toString("utf8"));
          if (v.type === "delta" && request.kind === "text" && typeof v.text === "string") {
            if (onDelta) Promise.resolve(onDelta(v.text)).catch(abort);
          } else if (v.type === "result" && v.kind === request.kind) {
            if (probe && v.ready === true) return finish(true, true);
            if (picture && typeof v.image === "string") {
              const buf = Buffer.from(v.image, "base64");
              if (buf.length && buf.length <= 12 * 1024 * 1024 && buf.toString("base64") === v.image) return finish(true, buf);
            }
            if (!probe && !picture && typeof v.text === "string" && v.text.trim() && v.text.length <= 4096)
              return finish(true, v.text);
            throw offline();
          } else throw offline();
        }
        socket.on("data", bytes => {
          if (ended) return;
          try {
            total += bytes.length;
            if (total > max) throw offline();
            while (bytes.length && !ended) {
              const ix = bytes.indexOf(10);
              const part = ix < 0 ? bytes : bytes.subarray(0, ix);
              parts.push(part); length += part.length;
              if (ix < 0) break;
              line(Buffer.concat(parts, length));
              parts = []; length = 0;
              bytes = bytes.subarray(ix + 1);
            }
          } catch { abort(); }
        });
      });
    } finally { key.fill(0); }
  }
  let checking;
  return {
    async available() {
      checking ||= invoke({ kind: "status" }).catch(() => false).finally(() => { checking = null; });
      return checking;
    },
    text: ({ messages, signal, onDelta }) => invoke({ kind: "text", messages }, { signal, onDelta }),
    selfie: ({ prompt, reference, signal }) => invoke({ kind: "selfie", prompt, image: reference.toString("base64") }, { signal }),
  };
}

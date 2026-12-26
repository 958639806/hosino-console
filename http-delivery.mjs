import { open, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { pipeline } from "node:stream/promises";
import { gzip } from "node:zlib";
import { promisify } from "node:util";

import path from "node:path";

function rejectFile(res, error) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) { res.destroy(); return; }
  const code = ["EACCES","EPERM","ELOOP"].includes(error.code) ? 403 :
    ["ENOENT","ENOTDIR","EISDIR"].includes(error.code) ? 404 : 500;
  res.writeHead(code, {"content-type":"application/json; charset=utf-8","cache-control":"no-store"});
  res.end(JSON.stringify({error:code === 403 ? "无法访问文件" : code === 404 ? "文件不存在" : "文件读取失败"}));
}

// Open before committing headers. Use the same descriptor for size, range and data.
export async function streamFile(res, file, headers, range, openFile = open) {
  let handle;
  try {
    handle = await openFile(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const info = await handle.stat();
    if (res.destroyed || res.writableEnded) return;
    if (!info.isFile()) return rejectFile(res, {code:"EISDIR"});
    const size = info.size;
    let start = 0, end = size - 1, status = 200;
    const h = {...headers};
    const m = /^bytes=(\d*)-(\d*)$/.exec(range || "");
    if (m && (m[1] || m[2])) {
      start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      if (m[1] && m[2]) end = Math.min(end, Number(m[2]));
      if (start > end || start >= size) {
        res.writeHead(416, {"content-range":"bytes */" + size, "content-length":"0"});
        res.end(); return;
      }
      status = 206;
      h["content-range"] = "bytes " + start + "-" + end + "/" + size;
    }
    h["content-length"] = String(end - start + 1);
    if (!size) { res.writeHead(status, h); res.end(); return; }
    res.writeHead(status, h);
    const stream = handle.createReadStream({ start, end });
    await pipeline(stream, res);
  } catch (error) { rejectFile(res, error); }
  finally { await handle?.close().catch(() => {}); }
}

const compress = promisify(gzip);
const packed = new Map();
const MAX_CACHE = 1024 * 1024;
let cachedBytes = 0;
function acceptsGzip(header) {
  let wildcard = false;
  for (const entry of String(header || "").toLowerCase().split(",")) {
    const [name, ...args] = entry.trim().split(";");
    const quality = args.find(x => /^\s*q\s*=/.test(x));
    const enabled = !quality || Number(quality.split("=")[1]) > 0;
    if (name.trim() === "gzip") return enabled;
    if (name.trim() === "*") wildcard = enabled;
  }
  return wildcard;
}

export async function serveStatic(req, res, root, file, headers) {
  try {
    const info = await stat(file, {bigint:true});
    if (!info.isFile() || !file.startsWith(root + path.sep)) return rejectFile(res, {code:"ENOENT"});
    const eligible = info.size >= 1024n && /\.(?:js|css|svg|html|webmanifest)$/i.test(file);
    const zip = eligible && acceptsGzip(req.headers["accept-encoding"]);
    const h = {...headers};
    if (eligible) h.vary = "Accept-Encoding";
    const key = [info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs].join("-");
    let data = zip && packed.get(file)?.key === key ? packed.get(file).data : null;
    if (!data) {
      const fd = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try { data = await fd.readFile(); } finally { await fd.close(); }
      if (zip) {
        data = await compress(data, {level:6});
        cachedBytes -= packed.get(file)?.data.length ?? 0;
        packed.delete(file);
        if (data.length <= MAX_CACHE) {
          packed.set(file, {key,data}); cachedBytes += data.length;
          while (cachedBytes > MAX_CACHE) {
            const first = packed.keys().next().value;
            cachedBytes -= packed.get(first).data.length; packed.delete(first);
          }
        }
      }
    }
    if (res.destroyed) return;
    if (zip) h["content-encoding"] = "gzip";
    h["content-length"] = String(data.length);
    res.writeHead(200, h); res.end(req.method === "HEAD" ? undefined : data);
  } catch (error) { rejectFile(res,error); }
}

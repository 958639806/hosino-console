#!/usr/bin/env node
/**
 * Fetch Keyline Icons (MIT) stroke SVGs via Iconify and vendor inner markup
 * into public/icons.keyline.json. No runtime CDN.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MAP = {
  home: "home",
  chat: "message",
  term: "terminal",
  model: "cpu",
  logs: "list",
  more: "more-horizontal",
  people: "users",
  group: "group",
  smile: "face-smile",
  voice: "mic",
  brain: "brain",
  plug: "plug",
  gear: "settings",
  clock: "clock",
  channel: "radio",
  shield: "shield",
  wrench: "wrench",
  file: "file",
  pulse: "activity",
  digest: "notebook",
  book: "book",
  bolt: "zap",
  flame: "flame",
  back: "arrow-left",
  chev: "chevron-right",
  up: "chevron-up",
  plus: "plus",
  search: "search",
  sun: "sun",
  moon: "moon",
  out: "log-out",
  trash: "delete",
  refresh: "refresh-cw",
  tune: "sliders-horizontal",
  send: "send",
  play: "play",
  stop: "square",
  pencil: "pen-line",
  download: "download",
  clip: "paperclip",
  image: "image",
  quote: "quote",
  pin: "pin",
  check: "check",
  close: "x",
  checkCircle: "circle-check",
  closeCircle: "circle-x",
  warn: "triangle-alert",
  lock: "lock",
  ban: "ban",
  bell: "bell",
  sleep: "moon-star",
  paw: "paw-print",
  sparkle: "sparkles",
  sad: "face-frown",
  heart: "heart",
  user: "user",
  statusOn: "circle-check",
  statusOff: "circle",
  statusWait: "loader-circle",
  filePdf: "file-text",
  fileZip: "archive",
  fileAudio: "file-audio",
  fileVideo: "file-video",
  fileDoc: "file-text",
  fileSheet: "file-spreadsheet",
  fileText: "file-text",
  fileImage: "file-image",
};

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outPath = join(root, "public", "icons.keyline.json");
const cache = new Map();
const sleep = ms => new Promise(r => setTimeout(r, ms));

function stripOuterSvg(svgText) {
  const m = svgText.match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/i);
  if (!m) throw new Error("no <svg> wrapper in response");
  return m[1]
    .replace(/\s*stroke-width(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "")
    .replace(/\s*width(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "")
    .replace(/\s*height(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "")
    .trim();
}

async function fetchBody(keylineName) {
  if (cache.has(keylineName)) return cache.get(keylineName);
  const url = `https://api.iconify.design/keyline-icons/${keylineName}.svg`;
  let lastErr;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt) await sleep(400 * 2 ** attempt);
    const res = await fetch(url);
    if (res.status === 200) {
      const text = await res.text();
      const body = stripOuterSvg(text);
      if (!body) throw new Error(`empty body for ${keylineName}`);
      cache.set(keylineName, body);
      return body;
    }
    if (res.status === 404) {
      throw new Error(`HTTP 404 for ${keylineName} (${url})`);
    }
    lastErr = new Error(`HTTP ${res.status} for ${keylineName} (${url})`);
    if (res.status !== 429 && res.status < 500) throw lastErr;
  }
  throw lastErr;
}

const out = {};
const unique = [...new Set(Object.values(MAP))];
for (const name of unique) {
  await fetchBody(name);
  await sleep(120);
}
for (const [semantic, keyline] of Object.entries(MAP)) {
  out[semantic] = { keyline, body: cache.get(keyline) };
}

writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n");
console.log(`wrote ${Object.keys(out).length} icons -> ${outPath}`);

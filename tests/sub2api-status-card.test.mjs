import assert from "node:assert/strict";
import test from "node:test";
import { parseHTML } from "linkedom";
import { renderSub2apiStatusCard } from "../public/sub2api-status-card.js";

const helpers = {
  esc: v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
  bytes: n => n == null || isNaN(n) ? "—" : n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(1) + " GB" : (n / 1024 ** 2).toFixed(0) + " MB",
  dur: s => s == null ? "—" : `${Math.floor(s / 3600)} 小时 ${Math.floor(s % 3600 / 60)} 分`,
  fmtTime: t => t ? "12:30" : "",
  pill: (t, c = "", live) => `<span class="pill ${c}">${t}</span>`,
  ic: n => `<svg data-icon="${n}"></svg>`,
};
const doc = html => parseHTML(`<html><body>${html}</body></html>`).document.body;

const okData = {
  status: "ok", issues: [],
  service: { unit: "sub2api", found: true, active: true, state: "active", sub: "running", restarts: 0, memoryBytes: 256 * 1024 ** 2, memoryLimitBytes: 1024 ** 3, memoryLimitSource: "default-1g", uptimeSec: 7200, version: "0.2.28" },
  health: { local: { ok: true, httpStatus: 200, bodyStatus: "ok", latencyMs: 3 }, public: { ok: true, httpStatus: 200, bodyStatus: "ok", latencyMs: 21 } },
  dependencies: { postgresql: { unit: "postgresql@18-main", found: true, active: true, state: "active", sub: "running" }, redis: { unit: "redis-server", found: true, active: true, state: "active", sub: "running" } },
  publicUrl: "https://relay.example.test:8443", sampledAt: 1, cacheTtlSec: 30, errors: [],
};

test("healthy card shows overall ok, memory bar against 1G, deps and public link, no control buttons", () => {
  const d = doc(renderSub2apiStatusCard(okData, helpers));
  assert.match(d.querySelector(".link-h").textContent, /sub2api/);
  assert.equal(d.querySelector(".link-h .pill").textContent, "正常");
  assert.ok(d.querySelector('.avatar svg[data-icon="bolt"]'));
  const tiles = [...d.querySelectorAll(".s2-tile")];
  assert.deepEqual(tiles.map(t => t.querySelector("h3").textContent), ["内存", "已运行", "重启次数", "版本"]);
  assert.match(tiles[0].textContent, /256\s?MB/);
  assert.match(tiles[0].textContent, /上限 1.0 GB · 25%/);
  assert.match(tiles[0].querySelector(".bar i").getAttribute("style"), /width:25\.0%/);
  assert.match(tiles[1].textContent, /2\s?小时 0 分/);
  assert.match(tiles[3].textContent, /0\.2\.28/);
  const norm = t => t.replace(/\s+/g, "");
  const rows = [...d.querySelectorAll(".s2-row")].map(r => norm(r.textContent));
  assert.deepEqual(rows, ["sub2api服务运行中", "本机/health3ms正常", "公网/health21ms正常", "PostgreSQL18运行中", "Redis运行中"]);
  assert.equal(d.querySelector(".s2-link a").getAttribute("href"), "https://relay.example.test:8443");
  assert.match(d.querySelector(".ss-sample").textContent, /采样于 12:30/);
  assert.equal(d.querySelectorAll("button").length, 0);
});

test("unhealthy card lists issues and marks failed checks", () => {
  const bad = structuredClone(okData);
  bad.status = "bad";
  bad.issues = ["sub2api 未运行", "公网 /health 不正常"];
  bad.service = { ...bad.service, active: false, state: "failed", sub: "failed", uptimeSec: null, memoryBytes: null };
  bad.health.public = { ok: false, httpStatus: null, latencyMs: 2500, error: "timeout" };
  const d = doc(renderSub2apiStatusCard(bad, helpers));
  assert.equal(d.querySelector(".link-h .pill").textContent, "异常");
  assert.deepEqual([...d.querySelectorAll(".s2-issues .pill")].map(p => p.textContent), ["sub2api 未运行", "公网 /health 不正常"]);
  const rows = [...d.querySelectorAll(".s2-row")].map(r => r.textContent.replace(/\s+/g, " ").trim());
  assert.match(rows[0], /^sub2api 服务\s*failed\s*失败$/);
  assert.match(rows[2], /^公网 \/health\s*超时$/);
});

test("frontend request failure shows unknown instead of throwing", () => {
  const d = doc(renderSub2apiStatusCard({ __fail: true, error: "后台还没开放这个接口" }, helpers));
  assert.match(d.textContent, /后台还没开放这个接口/);
  assert.match(d.textContent, /未知/);
});

test("escapes untrusted version text and rejects non-https public url", () => {
  const x = structuredClone(okData);
  x.service.version = "<img src=x>";
  x.publicUrl = "javascript:alert(1)";
  const html = renderSub2apiStatusCard(x, helpers);
  assert.doesNotMatch(html, /<img/);
  assert.equal(doc(html).querySelector(".s2-link a"), null);
});

test("missing public monitor is distinguished from a failed health check", () => {
  const data = structuredClone(okData);
  data.publicUrl = null;
  data.health.public = { configured: false, ok: null, latencyMs: null };
  const page = doc(renderSub2apiStatusCard(data, helpers));
  assert.equal(page.querySelector(".s2-link a"), null);
  assert.match(page.querySelectorAll(".s2-row")[2].textContent, /未配置/);
  assert.equal(page.querySelector(".link-h .pill").textContent, "正常");
});

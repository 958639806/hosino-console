import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { ApiError } from "../public/api.js";
import { renderLinkHistory } from "../public/monitoring.js";
import { mountOverview } from "./helpers/overview-dom.mjs";

const live = { reachability: { directions: {
  beijingToLosAngeles: { status: "reachable" }, losAngelesToBeijing: { status: "timeout" },
} } };
const history = { directions: { beijingToLosAngeles: [], losAngelesToBeijing: [] } };
const button = root => root.querySelector("[data-link-history]");

test("live bidirectional readings work without a history endpoint", async () => {
  for (const status of [404, 501]) {
    let probes = 0;
    const api = { link: async () => live, linkHistory: async () => {
      probes++;
      throw new ApiError("接口不存在", status);
    } };
    const page = await mountOverview({}, {}, { api });
    assert.match(page.root.querySelector("#linkst").textContent, /探测端 → 本机.*可达/);
    assert.equal(button(page.root), null);
    await page.pollLink();
    assert.equal(probes, 1);
    assert.equal(button(page.root), null);
  }
});

test("temporary failure retries discovery, then the visible button reads fresh history", async () => {
  let requests = 0, content;
  const api = { link: async () => live, linkHistory: async () => {
    if (++requests === 1) throw new ApiError("超时", 504);
    return history;
  } };
  const renderers = { renderLinkHistory, sheet(html, mount) {
    const el = page.root.ownerDocument.createElement("div");
    el.innerHTML = html;
    content = el.querySelector("[data-history-content]");
    return mount(el);
  } };
  const page = await mountOverview({}, {}, { api, renderers });
  assert.equal(button(page.root), null);
  await page.pollLink();
  assert.equal(requests, 1);
  await page.pollLink();
  assert.ok(button(page.root));
  await page.pollLink();
  assert.equal(requests, 2);
  button(page.root).click();
  await settle();
  assert.equal(requests, 3);
  assert.match(content.textContent, /0 次采样/);
});

test("unconfigured links do not probe history and unusable responses do not enable it", async () => {
  let probes = 0, report = {}, response = {};
  const api = { link: async () => report, linkHistory: async () => { probes++; return response; } };
  const page = await mountOverview({}, {}, { api });
  assert.equal(probes, 0);
  report = live;
  await page.pollLink();
  assert.equal(probes, 1);
  assert.equal(button(page.root), null);
  response = { ...history, storageStatus: "unconfigured" };
  await page.pollLink();
  assert.equal(button(page.root), null);
});

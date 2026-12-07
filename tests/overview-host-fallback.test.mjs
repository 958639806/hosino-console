import assert from "node:assert/strict";
import test from "node:test";
import { ApiError } from "../public/api.js";
import { mountOverview } from "./helpers/overview-dom.mjs";

function swapRow(card) {
  return [...card.querySelectorAll(".hs-extra-item")].find(row => row.firstElementChild.textContent === "Swap");
}

const oldMemory = { available: 400, total: 1000, swapFree: 1024, swapTotal: 4096 };

test("older servers show an unconfigured Beijing host and use the overview Swap counters", async () => {
  const { bj, la } = await mountOverview(oldMemory, new ApiError("接口不存在", 404));
  assert.match(bj.textContent, /未配置/);
  assert.match(swapRow(la).textContent, /3072 B \/ 4096 B/);
  assert.match(swapRow(la).querySelector(".bar i").getAttribute("style"), /width:75(?:\.0)?%/);

  const noSwap = await mountOverview({ ...oldMemory, swapFree: 0, swapTotal: 0 }, new ApiError("未实现", 501));
  assert.match(noSwap.bj.textContent, /未配置/);
  assert.match(swapRow(noSwap.la).textContent, /未启用/);

  const missingFree = await mountOverview({ ...oldMemory, swapFree: null }, new ApiError("接口不存在", 404));
  assert.match(swapRow(missingFree.la).textContent, /未知/);
});

test("transient errors before any sample show the Beijing reading as unknown", async () => {
  for (const error of [new ApiError("连接超时", 504), new ApiError("断网", 0), new ApiError("业务资源缺失", 404, "not_found")]) {
    const { bj } = await mountOverview(oldMemory, error);
    assert.doesNotMatch(bj.textContent, /未配置/);
    assert.match(bj.textContent, /读数未知|读取失败/);
  }
});

test("an interrupted poll keeps the last Beijing sample until a fresh sample arrives", async () => {
  const report = cpuPercent => ({
    losAngeles: { status: "pending" },
    beijing: { status: "ok", metrics: { cpuPercent, sampledAt: 1700000000000 } },
  });
  const { bj, refresh } = await mountOverview(oldMemory, report(53));
  assert.match(bj.textContent, /53%/);
  for (const error of [new ApiError("断网", 0), new ApiError("连接超时", 504)]) {
    await refresh(error);
    assert.match(bj.textContent, /数据过期/);
    assert.match(bj.textContent, /53%/);
    assert.match(bj.textContent, /1700000000000/);
    assert.doesNotMatch(bj.textContent, /未配置/);
  }
  await refresh(report(17));
  assert.match(bj.textContent, /17%/);
  assert.doesNotMatch(bj.textContent, /数据过期|53%/);

  await refresh({ beijing: { status: "unconfigured" } });
  assert.match(bj.textContent, /未配置/);
  await refresh(new ApiError("断网", 0));
  assert.match(bj.textContent, /读数未知|读取失败/);
  assert.doesNotMatch(bj.textContent, /17%|数据过期/);
});

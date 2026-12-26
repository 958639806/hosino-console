import test from "node:test";
import assert from "node:assert/strict";
import { parseHTML } from "linkedom";
import { usageOf, tokenBreakdown, splitBody, modelCheck, clock, when, dayKey } from "../public/rd/conversation.js";
import { chartHTML, bindChart } from "../public/rd/charts.js";
import { guardComposition } from "../public/rd/signals.js";

test("a missing token count is different from a reported zero or a partial measurement", () => {
  for (const usage of [undefined, null, { firstTimestamp: 1 }, { input: -1, output: 1.2, totalTokens: "2" }]) {
    const html = usageOf(usage);
    assert.match(html, /用量未记录/);
    assert.doesNotMatch(html, /data-show-tokens/);
  }
  assert.match(usageOf({ totalTokens: 0 }), />0 token</);
  assert.match(usageOf({ output: 3 }), /用量不完整/);
  const html = usageOf({ inputInclusive: 1000, output: 51, cacheRead: 730, totalTokens: 1051 });
  assert.match(html, />1,051 token</);
  assert.match(html, /输入 1,000.*输出 51.*缓存读取 730.*缓存写入 未记录/);
});

test("tool-step and reply breakdowns retain their own totals and reference model", () => {
  const input = { model: "<model>", provider: "example", tokenUsage: { totalTokens: 9, inputInclusive: 7, output: 2, cacheRead: 5 } };
  const body = tokenBreakdown(input);
  assert.match(body, /这条回复的用量/);
  assert.match(body, /example\/&lt;model&gt;/);
  assert.match(body, /未重复相加/);
  assert.doesNotMatch(body, /<model>|14 <small>/);
  const tool = tokenBreakdown({ tokenUsage: { totalTokens: 0 } }, true);
  assert.match(tool, /这个模型步骤的用量/);
  assert.match(tool, /无法据此确认实际费用/);
});

test("only remove an envelope when transport identity and name both match", () => {
  const id = "ad".repeat(16);
  const sender = { role: "user", sender: { id, name: "示例甲" } };
  const expected = `[示例甲 (${id.toUpperCase()})] `;
  const quote = "[Quoted message begins]\n原句\n[Quoted message ends]\n[Current message]\n";
  assert.deepEqual(splitBody(quote + expected + "回复", sender), { text: "回复", quote: "原句" });
  for (const text of [expected, quote + "原文", expected.replace("甲", "乙") + "文本", expected.replace("AD", "AB") + "文本"]) {
    assert.deepEqual(splitBody(text, sender), { text });
  }
  assert.deepEqual(splitBody(expected + "示例", { ...sender, role: "assistant" }), { text: expected + "示例" });
  assert.equal(splitBody(`[${id}] 文本`, sender).text, "文本");
});

test("model fallback, unverified result and catalog mismatch remain distinguishable", () => {
  const model = { modelRef: "provider/demo", effectiveModel: "provider/demo", upstreamModel: "demo" };
  assert.match(modelCheck(model), /型号一致/);
  assert.match(modelCheck({ ...model, upstreamModel: null }), /上游型号未确认/);
  assert.match(modelCheck({ ...model, effectiveModel: "other/demo" }), /网关已改用/);
  assert.match(modelCheck({ ...model, upstreamModel: "demo-preview" }), /返回型号不同/);
  assert.doesNotMatch(modelCheck({ ...model, upstreamModel: "<strong>spoof" }), /<strong>spoof/);
});

test("calendar keys, timestamps and the cost chart use the same UTC+8 day boundary", () => {
  const midnight = Date.parse("2026-04-05T16:00:00Z");
  assert.equal(dayKey(midnight), "2026-04-06");
  assert.equal(clock(midnight), "00:00");
  assert.equal(when(midnight - 1000, midnight), "昨天 23:59");
  assert.equal(clock(NaN), "");
  const data = { billingMode: "api-equivalent", range: { endMs: midnight }, totals: { totalTokens: 40, totalCost: 1, totalCostUpper: 1.5 },
    daily: [{ date: "2026-04-05", totalTokens: 40, totalCost: 1 }] };
  const { document } = parseHTML(`<html><body>${chartHTML(data)}</body></html>`);
  bindChart(document.body, data);
  assert.equal(document.querySelectorAll(".xy-null").length, 6);
  assert.match(document.querySelector("[data-read]").textContent, /04\/05.*40 token/);
  assert.match(document.body.textContent, /API 等价估价/);
  assert.match(document.body.textContent, /\$1\.00 – \$1\.50/);
  assert.match(chartHTML({ billingMode: "api-equivalent", totals: { missingCostEntries: 4 }, daily: [] }), /无法生成趋势/);
});

test("Enter stays with the input method during and immediately after composition", async () => {
  const field = new EventTarget(), guarded = guardComposition(field);
  assert.equal(guarded({}), false);
  assert.equal(guarded({ keyCode: 229 }), true);
  field.dispatchEvent(new Event("compositionstart"));
  assert.equal(guarded({}), true);
  field.dispatchEvent(new Event("compositionend"));
  assert.equal(guarded({}), true);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(guarded({}), false);
});

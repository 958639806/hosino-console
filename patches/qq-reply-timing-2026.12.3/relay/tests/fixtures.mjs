import { createQqFirst120 } from "../qq-first120.mjs";

export const T = Date.UTC(2026, 0, 1);
export const group = "a".repeat(32);
export const sessionKey = "agent:main:qqbot:group:" + group;
export const uuid = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
export const wire = { bytes: 1234, compressedRequested: false };
export const offsets = { received: 10, prepareStart: 10 };

export function pair(n = 1, a = {}, b = {}) {
  const input = new AbortController(), outgoing = new AbortController();
  const runId = "ROBOT-demo-" + n;
  const source = Object.freeze({
    kind: "external-user-text", channel: "qqbot", accountId: "default", groupId: group,
    sessionKey, runId, messageId: runId, thinking: "off", threadId: uuid(n + 100),
    generation: "example-" + n, signal: input.signal, ...a,
  });
  const dispatch = Object.freeze({
    source, runId, threadId: source.threadId, generation: source.generation, turnId: uuid(n),
    kind: "turn", protocol: "websocket", model: "gpt-6-luna", signal: outgoing.signal, ...b,
  });
  return { source, dispatch, input, outgoing };
}

export function fixture(options = {}) {
  const lines = [], live = new WeakMap();
  let ms = 0, skew = 0;
  const now = () => ms;
  // A fake host registry for tests only. An actual host must also check its
  // original receipt, routing, current generation and non-revoked grant.
  const timing = createQqFirst120({
    allowedGroups: [group], expiresAt: T + 10 * 3600000,
    isCurrent: (s, d) => live.get(d) === s,
    writeLine: line => lines.push(line),
    now, wall: () => T + Math.floor(ms) + skew, ...options,
  });
  return {
    lines, live, now, timing, at: t => { ms = t; }, skew: t => { skew = t; },
    data: () => JSON.parse(lines[0].slice("[qq-first120] ".length)),
  };
}

export function frames(text = "演示🌓") {
  const model = "gpt-6-luna", id = "response-example";
  const item = { id: "item-example", type: "message", role: "assistant", phase: "final_answer" };
  const part = { type: "output_text", text };
  const completed = { ...item, status: "completed", content: [part] };
  const key = { item_id: item.id, output_index: 0, content_index: 0 };
  const usage = { input_tokens: 15, input_tokens_details: { cached_tokens: 12 },
    output_tokens: 3, output_tokens_details: { reasoning_tokens: 0 } };
  return [
    [23, { type: "responsesapi.websocket_timing", timing_metrics: {
      responses_duration_excl_engine_and_client_tool_time_ms: 2.12345, engine_service_total_ms: 10,
      engine_iapi_ttft_total_ms: 0, unrelated: "omit-this",
    } }],
    [25, { type: "response.created", response: { id, model, status: "in_progress", output: [] } }],
    [26, { type: "response.in_progress", response_id: id }],
    [30, { type: "response.output_item.added", output_index: 0,
      item: { ...item, status: "in_progress", content: [] } }],
    [31, { type: "response.content_part.added", ...key, part: { type: "output_text", text: "" } }],
    [32, { type: "response.output_text.delta", ...key, delta: "" }],
    [35.12345, { type: "response.output_text.delta", ...key, delta: text.slice(0, -1) }],
    [37, { type: "response.output_text.delta", ...key, delta: text.slice(-1) }],
    [38, { type: "response.output_text.done", ...key, text }],
    [39, { type: "response.content_part.done", ...key, part }],
    [42, { type: "response.output_item.done", output_index: 0, item: completed }],
    [45, { type: "response.completed", response: { id, model, status: "completed",
      output: [completed], usage, service_tier: "default" } }],
  ];
}

export function begin(f, p, details = offsets, payload = wire) {
  const { source: s, dispatch: d } = p;
  f.live.set(d, s);
  f.at(15);
  f.timing.prepared(s, d, details);
  f.timing.mark(d, "uploadWait");
  f.at(20);
  f.timing.mark(d, "uploadReady");
  f.timing.mark(d, "send", payload);
}

export function complete(f, p, stream = frames()) {
  const d = p.dispatch;
  f.at(21);
  f.timing.mark(d, "sent");
  for (const [at, event] of stream) {
    f.at(at);
    f.timing.event(d, event);
  }
  f.at(50);
  f.timing.mark(d, "delivered");
}

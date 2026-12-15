import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { runCompanionTurn } from "../companion-codex-session.mjs";

const icon = await readFile(new URL("../public/icon-192.png", import.meta.url));
const photo = await readFile(new URL("../public/icon-512.png", import.meta.url));
const cwd = path.resolve(".");
const model = "gpt-6-luna";
const threadId = "test-thread", turnId = "test-turn";
const messages = [{ role: "system", content: "请按角色回复" }, { role: "user", content: "你好" }];
const voice = { kind: "text", messages, cwd };
const camera = { kind: "selfie", prompt: "一张室外自拍", reference: icon, cwd };
const picture = { type: "imageGeneration", id: "ig_1", status: "completed", result: photo.toString("base64") };
const answer = { type: "agentMessage", id: "a1", text: "你好呀", phase: "final_answer" };
const ok = { id: turnId, status: "completed" };

function fixture(overrides = {}) {
  const calls = [], callbacks = {};
  const add = key => fn => { callbacks[key] = fn; return () => { delete callbacks[key]; }; };
  const emit = (method, p = {}) => callbacks.notify?.({ method, params: { threadId, turnId, ...p } });
  const responses = {
    "account/read": { account: { type: "chatgpt" } },
    "config/read": { config: { mcp_servers: { local: { command: "no-launch" } } },
      layers: [{ name: { type: "user" } }] },
    "configRequirements/read": { requirements: null },
    "model/list": { data: [{ id: model, model, inputModalities: ["text", "image"], supportedReasoningEfforts: [{ reasoningEffort: "none" }] }] },
    "modelProvider/capabilities/read": { imageGeneration: true },
    "thread/start": { thread: { id: threadId, ephemeral: true, modelProvider: "openai", model }, model, modelProvider: "openai",
      approvalPolicy: "never", sandbox: { type: "readOnly", networkAccess: false }, instructionSources: [] },
    "mcpServerStatus/list": { data: [{ name: "local", tools: {}, serverInfo: null }] },
    "turn/start": { turn: { id: turnId, status: "inProgress" } },
    "turn/interrupt": {}, ...overrides,
  };
  const started = Promise.withResolvers();
  const client = {
    addNotificationHandler: add("notify"), addCloseHandler: add("close"), addRequestHandler: add("request"),
    async request(method, params) {
      calls.push({ method, params });
      if (method === "turn/start") started.resolve();
      assert.ok(Object.hasOwn(responses, method));
      const value = responses[method];
      return typeof value === "function" ? value(emit) : value;
    },
  };
  const rpc = method => calls.filter(c => c.method === method).map(c => c.params);
  return {
    client, callbacks, calls, rpc, emit, responses, started: started.promise,
    run: (input = voice) => runCompanionTurn({ ...input, client }),
  };
}

test("subscription only, no external capabilities, correlated deltas and final result", async () => {
  const f = fixture({ "turn/start"(emit) {
    emit("item/agentMessage/delta", { threadId: "different", itemId: "a1", delta: "错" });
    emit("item/agentMessage/delta", { turnId: "different", itemId: "a1", delta: "错" });
    emit("item/started", { item: { type: "agentMessage", id: "progress", phase: "commentary" } });
    emit("item/agentMessage/delta", { itemId: "progress", delta: "过程" });
    emit("item/agentMessage/delta", { itemId: "a1", delta: "你好" });
    emit("item/agentMessage/delta", { itemId: "a1", delta: "呀" });
    emit("item/completed", { item: answer });
    emit("turn/completed", { turn: { ...ok, items: [answer] } });
    return { turn: { id: turnId, status: "inProgress" } };
  } });
  const stream = [];
  assert.equal(await f.run({ ...voice, onDelta: s => stream.push(s) }), "你好呀");
  assert.deepEqual(stream, ["你好", "呀"]);
  const [t] = f.rpc("thread/start");
  assert.equal(t.ephemeral, true);
  assert.equal(t.modelProvider, "openai");
  assert.equal(t.allowProviderModelFallback, false);
  assert.equal(t.approvalPolicy, "never");
  assert.equal(t.sandbox, "read-only");
  assert.deepEqual(t.environments, []);
  assert.deepEqual(t.dynamicTools, []);
  for (const feature of ["multi_agent", "multi_agent_v2", "apps", "plugins", "hooks", "code_mode", "shell_tool", "view_image", "image_generation", "unified_exec"]) {
    assert.equal(t.config["features." + feature], false);
  }
  assert.equal(t.config.forced_login_method, "chatgpt");
  assert.equal(t.config.web_search, "disabled");
  assert.deepEqual(t.config.mcp_servers, { local: { enabled: false } });
  assert.deepEqual(JSON.parse(f.rpc("turn/start")[0].input[0].text), messages.slice(1));
  assert.equal(f.rpc("turn/start")[0].effort, "none");
  assert.equal(f.rpc("modelProvider/capabilities/read").length, 0);
  assert.deepEqual(f.callbacks, {});
});

test("selfie submits one inline reference, enables only subscription image generation and waits for completion", async () => {
  const f = fixture();
  let resolved = false;
  const call = f.run(camera).then(b => { resolved = true; return b; });
  await f.started;
  f.emit("item/started", { item: { type: picture.type, id: picture.id, status: "in_progress" } });
  f.emit("item/completed", { item: picture });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(resolved, false);
  f.emit("turn/completed", { turn: ok });
  assert.deepEqual(await call, photo);
  const [t] = f.rpc("thread/start");
  assert.equal(t.config["features.image_generation"], true);
  assert.equal(t.config["features.defer_image_generation"], false);
  assert.match(t.developerInstructions, /num_last_images_to_include=1/);
  const [{ input }] = f.rpc("turn/start");
  assert.equal(input.length, 2);
  assert.equal(input[0].text, camera.prompt);
  assert.equal(input[1].type, "image");
  assert.equal(input[1].url, "data:image/png;base64," + icon.toString("base64"));
  assert.deepEqual(f.callbacks, {});
});

test("0.174 defaults allow absent modality and network flags but never override explicit incompatibility", async () => {
  const f = fixture({ "model/list": { data: [{ id: model, model }] },
    "turn/start": { turn: { ...ok, items: [picture] } } });
  delete f.responses["thread/start"].sandbox.networkAccess;
  delete f.responses["thread/start"].thread.model;
  assert.deepEqual(await f.run(camera), photo);
  const bad = fixture({ "model/list": { data: [{ id: model, model, inputModalities: null }] } });
  await assert.rejects(bad.run(camera));
  assert.equal(bad.rpc("turn/start").length, 0);
});

test("missing account, unavailable model, unsupported image input or generation all stop before submission", async () => {
  for (const overrides of [
    { "account/read": { account: { type: "apiKey" } } },
    { "model/list": { data: [] } },
    { "model/list": { data: [{ model, inputModalities: ["text"] }] } },
    { "modelProvider/capabilities/read": { imageGeneration: false } },
    { "config/read": { config: { model_provider: "openai-api" }, layers: [] } },
    { "config/read": { config: { openai_base_url: "https://invalid.example" }, layers: [] } },
    { "config/read": { config: {}, layers: [{ name: { type: "legacyManagedConfigTomlFromFile" } }] } },
    { "configRequirements/read": { requirements: { featureRequirements: { shell_tool: true } } } },
    { "configRequirements/read": { requirements: { hooks: { PreToolUse: [{}] } } } },
  ]) {
    const f = fixture(overrides);
    await assert.rejects(f.run(camera), /ChatGPT 订阅/);
    assert.equal(f.rpc("thread/start").length, 0);
    assert.deepEqual(f.callbacks, {});
  }
  for (const invalid of [{ ...voice, model: "openai-api/gpt-6-luna" },
    { ...camera, reference: Buffer.from("https://invalid.example") }, { ...voice, messages: [] }]) {
    const f = fixture();
    await assert.rejects(f.run(invalid));
    assert.equal(f.calls.length, 0);
  }
});

test("a complete empty MCP list is valid when configured servers are disabled", async () => {
  const f = fixture({ "mcpServerStatus/list": { data: [], nextCursor: null },
    "turn/start": { turn: { ...ok, items: [answer] } } });
  assert.equal(await f.run(), "你好呀");
  assert.deepEqual(f.rpc("thread/start")[0].config.mcp_servers, { local: { enabled: false } });
});

test("refuse relaxed permission, provider/model substitution and active tool servers", async () => {
  for (const invalid of [
    { modelProvider: "api" }, { model: "other" }, { approvalPolicy: "on-request" },
    { sandbox: { type: "readOnly", networkAccess: true } }, { instructionSources: ["/unrelated"] },
    { thread: { id: threadId, ephemeral: false, modelProvider: "openai" } },
  ]) {
    const f = fixture();
    Object.assign(f.responses["thread/start"], invalid);
    await assert.rejects(f.run(), /订阅/);
    assert.equal(f.rpc("turn/start").length, 0);
  }
  for (const status of [{ data: [], nextCursor: "another-page" }, { data: [{ name: "local", serverInfo: {}, tools: {} }] },
    { data: [{ name: "local", serverInfo: null, tools: { shell: {} } }] }]) {
    const f = fixture({ "mcpServerStatus/list": status });
    await assert.rejects(f.run());
    assert.equal(f.rpc("turn/start").length, 0);
  }
});

test("unexpected tool requests are declined and the stream cannot be used afterwards", async () => {
  for (const [method, expected] of [
    ["item/commandExecution/requestApproval", { decision: "decline" }],
    ["item/fileChange/requestApproval", { decision: "decline" }],
    ["item/permissions/requestApproval", { permissions: {}, scope: "turn" }],
    ["item/tool/call", { success: false, contentItems: [] }],
  ]) {
    const f = fixture();
    const call = f.run();
    await f.started;
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.callbacks.request({ method, params: { threadId, turnId } }), expected);
    await assert.rejects(call);
    assert.deepEqual(f.rpc("turn/interrupt"), [{ threadId, turnId }]);
    assert.deepEqual(f.callbacks, {});
  }
});

test("refuse foreign actions, changed routes, partial failures and mismatching output", async () => {
  for (const [method, params] of [
    ...["imageGeneration", "commandExecution", "fileChange", "webSearch", "dynamicToolCall", "mcpToolCall", "imageView", "collabAgentToolCall"].map(type => ["item/started", { item: { type, id: "x" } }]),
    ["model/rerouted", { toModel: "other" }],
    ["account/updated", { authMode: "apikey" }],
    ["error", { error: { message: "never forward this" } }],
    ["turn/completed", { turn: { ...ok, status: "failed", items: [answer] } }],
    ["turn/completed", { turn: { ...ok, items: [] } }],
  ]) {
    const f = fixture();
    const call = f.run();
    await f.started;
    f.emit(method, params);
    await assert.rejects(call, e => e.message.includes("ChatGPT") && !e.message.includes("never forward"));
    assert.equal(f.rpc("turn/start").length, 1);
    assert.deepEqual(f.callbacks, {});
  }
});

test("failed or ambiguous image generation never treats text, paths or a second image as the answer", async () => {
  for (const items of [[answer], [{ ...picture, status: "failed" }], [{ ...picture, failure: {} }],
    [{ ...picture, result: "not a picture" }], [{ ...picture, result: "", savedPath: "/tmp/file.png" }],
    [picture, { ...picture, id: "ig_2" }]]) {
    const f = fixture({ "turn/start": { turn: { ...ok, items } } });
    await assert.rejects(f.run(camera), /订阅/);
    assert.equal(f.rpc("turn/start").length, 1);
  }
});

test("file-backed result accepts only a new single-link artifact of this thread and call", async t => {
  const home = await mkdtemp(path.join(tmpdir(), "codex-image-test-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const dir = path.join(home, "generated_images", threadId);
  await mkdir(dir, { recursive: true });
  const savedPath = path.join(dir, picture.id + ".png");
  await writeFile(savedPath, photo);
  const read = (p, root) => fixture({ "turn/start": { turn: { ...ok,
    items: [{ ...picture, result: "", savedPath: p, fileId: "file123" }] } } }).run({ ...camera, codexHome: root });
  assert.deepEqual(await read(savedPath, home), photo);
  await assert.rejects(read(savedPath));
  await assert.rejects(read(path.join(dir, "other.png"), home));
  await assert.rejects(read(savedPath, cwd));
});

test("aborted turns do not return late output or leave listeners", async () => {
  const f = fixture();
  const abort = new AbortController();
  const call = f.run({ ...voice, signal: abort.signal });
  await f.started;
  await new Promise(resolve => setImmediate(resolve));
  abort.abort();
  f.emit("turn/completed", { turn: { ...ok, items: [answer] } });
  await assert.rejects(call, { name: "AbortError" });
  assert.equal(f.rpc("turn/interrupt").length, 1);
  assert.deepEqual(f.callbacks, {});
  const blocked = fixture({ "model/list": () => new Promise(() => {}) });
  const closing = blocked.run();
  blocked.callbacks.close();
  await assert.rejects(closing, /ChatGPT/);
  assert.deepEqual(blocked.callbacks, {});
  const prior = fixture();
  await assert.rejects(prior.run({ ...voice, signal: abort.signal }), { name: "AbortError" });
  assert.equal(prior.calls.length, 0);
});

import test from "node:test";
import assert from "node:assert/strict";
import { chatRouteSelector } from "../model-status.mjs";

const catalog = {
  models: [
    { provider: "ops", id: "wide", manualSelectionAllowed: true },
    { provider: "shared", id: "chat-fast", manualSelectionAllowed: true },
    { provider: "shared", id: "chat-admin", manualSelectionAllowed: false },
  ],
};
function config(globalAllow, ownerAllow) {
  return { agents: {
    defaults: { systemAgent: { agentId: "ops" }, modelPolicy: { allow: globalAllow } },
    entries: { ops: ownerAllow === undefined ? {} : { modelPolicy: { allow: ownerAllow } }, second: {} },
  } };
}

test("neither an ambient model grant nor an agent alias authorizes a wider shared route", () => {
  const select = chatRouteSelector(config(["shared/chat-*", "private-alias"], ["ops/*", "shared/*"]), catalog);
  assert.equal(select("ops/wide"), false);
  assert.equal(select("shared/chat-fast"), true);
  assert.equal(select("shared/chat-admin"), false);
});

test("new direct chat models require the global grant and the ambient grant", () => {
  const select = chatRouteSelector(config(["openai-api/gpt-6*"], ["openai-api/gpt-6.1*", "openai-api/gpt-7*"]), catalog);
  assert.equal(select("openai-api/gpt-6.1-new", true), true);
  assert.equal(select("openai-api/gpt-6.2-new", true), false);
  assert.equal(select("openai-api/gpt-7", true), false);
});

test("an empty list clears its own scope without removing a different scope's restriction", () => {
  assert.equal(chatRouteSelector(config(["shared/*"], []), catalog)("ops/wide"), false);
  assert.equal(chatRouteSelector(config([], []), catalog)("ops/wide"), true);
  assert.equal(chatRouteSelector(config([], []), catalog)("shared/chat-admin"), false);
  assert.equal(chatRouteSelector(config([], ["shared/*"]), catalog)("missing/model", true), false);
  const only = config(["alias-resolved-by-gateway"], undefined);
  delete only.agents.entries.second;
  assert.equal(chatRouteSelector(only, catalog)("shared/chat-fast"), true);
});

test("legacy metadata grants protect the shared default when a different agent supplied the catalog", () => {
  const cfg = config([], []);
  delete cfg.agents.defaults.modelPolicy;
  cfg.agents.defaults.models = { "shared/chat-fast": {} };
  assert.equal(chatRouteSelector(cfg, catalog)("ops/wide"), false);
  cfg.meta = { migrations: { modelPolicyAllowlist: true } };
  assert.equal(chatRouteSelector(cfg, catalog)("ops/wide"), true);
});

test("a roster with no identifiable ambient owner cannot broaden shared or direct model choices", () => {
  const cfg = config(["shared/*"], ["ops/*"]);
  delete cfg.agents.defaults.systemAgent;
  const select = chatRouteSelector(cfg, catalog);
  assert.equal(select("ops/wide"), false);
  assert.equal(select("shared/chat-fast"), true);
  assert.equal(select("shared/undiscovered", true), false);
});

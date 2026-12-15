import { createHash } from "node:crypto";

// Pure build step for the existing, independently deployed native-Codex gateway.
// Do not introduce another authentication path or a second gateway process.
const digest = data => createHash("sha256").update(data).digest("hex");
const replace = (s, from, to) => {
  if (s.split(from).length !== 2) throw new Error("Unexpected gateway integration point");
  return s.replace(from, () => to);
};
export function wireSubscriptionBridge({ service, bridge }) {
  if (digest(service) !== "8585f2d9037c31069cad624a2be61f92f5cfe5a9eedea62ef7d6a85a68272427" ||
      digest(bridge) !== "4398e090c65f60f6a5b88980642e8bdc5975c8c6ffd00dd72717f3905f734aa1")
    throw new Error("Check the installed Codex bridge version before applying this patch");
  const transport = replace(bridge.toString(), "function startOptions(home, cwd) {", "export function startOptions(home, cwd) {");
  let source = replace(service.toString(), "import { startConsoleCodexBridge }", "import { startConsoleCodexBridge, startOptions }");
  source = replace(source, "  let bridge;", "  let bridge, companion;");
  source = replace(source, "      } finally { capability.fill(0); }", [
    "        // A failed optional feature must not disable the CLI or block QQ startup.",
    "        try {",
    "          const { startCompanionGateway } = await import('./companion-gateway.mjs');",
    "          companion = await startCompanionGateway({",
    "            socketPath: path.join(directory, 'companion.sock'), capability, home, startOptions,",
    "            getConfig: () => api.runtime.config.current(), getBinding: () => accountBinding(home),",
    "            createClient: async options => (await loadClient()).o({ ...options,",
    "              startOptions: { ...options.startOptions, command: launcher } }),",
    "          });",
    "        } catch { api.logger?.warn?.('Companion subscription channel unavailable'); }",
    "      } finally { capability.fill(0); }",
  ].join("\n"));
  source = replace(source, "    async stop() { const previous = bridge; bridge = undefined; await previous?.close(); },", [
    "    async stop() {",
    "      const previous = [bridge, companion]; bridge = companion = undefined;",
    "      await Promise.all(previous.map(item => item?.close()));",
    "    },",
  ].join("\n"));
  return { service: Buffer.from(source), bridge: Buffer.from(transport) };
}

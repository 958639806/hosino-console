// Offline only. No discovery of installations, no writes to the input, no activation.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hash } from "../../conversation-lab.mjs";
import { updateGroup, updatePrivate } from "./persona-hunks.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const group = "fun-context.mjs", direct = "private-companion.mjs";
const current = {
  [group]: "f832924c8ddac5ff0521ebedc1da9de233ecfd36092e5cc41a15af86bf19e5c7",
  [direct]: "1edae6f93a28367a955363aef500f171025566eb1099496eed5a3b4bf0609040",
};
const installed = {
  [group]: "85c9df02eab50aa9ebdc57b8b4ef0353e8fbb2b14a04bd7f6867e7466db99ce5",
  [direct]: "d87cae485c6211b5656d8706039fd3c800ffc0ae2807262129a519a6df4b15b4",
  "conversation-runtime.mjs": "09150ef2f7dc84841683f10af739c28ee11ccc908d35cbe68125e6160b27669b",
  "conversation-rps.mjs": "f8c2ab752c64bdc29aabbb3809d42612eea79f0d48930122c04b699ea9789a2b",
  "conversation-policy.mjs": "feda91fc1abbd9c3c48744b9c46709ae5b8d55114026f921f69c8328f3ff7ffc",
  "conversation-etiquette.mjs": "86e8e9b489f232b1c8fabbea51a5410ddcfd99157f180d3a308f87359fbfbd2e",
  "conversation-lab.mjs": "269009cbb4a502da48b589c5df51d89c1a3972046ca1dffa4e57f35b7700f2b4",
  "conversation-social.mjs": "c987c505d93fbe9b3c9c77922539efb3c2e7521e52d3000c54bd8eb680768908",
  "conversation-opinions.mjs": "aba0f85a21b22b037e82ee4a770634acc690d4ce15c4e8fe3790db4a9548283a",
  "opinion-store.mjs": "5f20cbc8918dc237513581e30e2fb1444cf43198eec2cbb1b10e899d32d7d533",
};
const templates = {
  [group]: "15c5eeb00c8ae3d4dfede3293a019ad5ed09889bb24034e532eead4fa7311da7",
  [direct]: "a77c55d898c66c1c5ec977e290ee155de0c68d10d487f4d571c9e3575160d071",
};
const legacyTargets = {
  [group]: "64cf7691b6481b457eb787f7c0c98873a03f00ffb57551dc64ad8ac35f4035da",
  [direct]: "165be76c4b88ed144d41b28cc92a89c39b7f9aa19c27f31e75be3cd1be6c7b2c",
};
const lf = text => text.replaceAll("\r\n", "\n");
function check(content, expected, label) {
  if (hash(content) !== expected) throw Error("Unexpected digest for " + label + ". Stop and review the source.");
  return content;
}
export function personaFiles(groupText, privateText, legacy = false) {
  const base = legacy ? templates : installed;
  const result = legacy ? legacyTargets : current;
  return {
    ["gate/" + group]: check(updateGroup(check(groupText, base[group], group), legacy), result[group], group),
    ["gate/" + direct]: check(updatePrivate(check(privateText, base[direct], direct)), result[direct], direct),
  };
}
export function runtimeFile() {
  const source = lf(fs.readFileSync(path.join(here, "conversation-runtime.mjs"), "utf8"));
  const text = source.replace('"../../conversation-lab.mjs"', '"./conversation-lab.mjs"')
    .replace('"../../opinion-store.mjs"', '"./opinion-store.mjs"');
  return check(text, "98853baedb8428b77dcd921f01ba89b85bf5a917fdf56e18d95bb9798da67e35", "conversation-runtime.mjs");
}
export function gameFile() {
  const text = lf(fs.readFileSync(path.join(here, "../../conversation-rps.mjs"), "utf8"));
  return check(text, "359eadb224e6070fd1f6aac5031a78f7e198fef154874aaa3bf0eddcd1d84fb5", "conversation-rps.mjs");
}
export function writeCandidate(output, bases, targets) {
  // Never accept an existing output directory, including a link to the input.
  for (const name of Object.keys(targets)) {
    if (!/^(?:gate\/[a-z-]+\.(?:js|mjs)|connector\/dist\/index\.cjs)$/.test(name)) throw Error("Unexpected candidate filename");
  }
  fs.mkdirSync(output, {recursive:false, mode:0o700});
  const digests = {};
  for (const [name, text] of Object.entries(targets)) {
    const file = path.join(output, name);
    fs.mkdirSync(path.dirname(file), {recursive:true, mode:0o700});
    fs.writeFileSync(file, text, {flag:"wx", mode:0o600});
    digests[name] = hash(text);
    check(fs.readFileSync(file), digests[name], name);
  }
  fs.writeFileSync(path.join(output, "manifest.json"), JSON.stringify({bases,digests}, null, 2) + "\n", {flag:"wx", mode:0o600});
  return digests;
}
export function upgrade(mode, input, output) {
  if (mode !== "--installed" && mode !== "--legacy-templates") throw Error("Choose --installed or --legacy-templates");
  const legacy = mode === "--legacy-templates";
  const baseline = legacy ? templates : installed;
  const source = {}, bases = {};
  for (const [name, expected] of Object.entries(baseline)) {
    const file = path.join(input, name);
    if (!fs.lstatSync(file).isFile()) throw Error("Expected a regular input file: " + name);
    const bytes = fs.readFileSync(file);
    bases[name] = hash(bytes);
    source[name] = check(lf(bytes.toString("utf8")), expected, name);
  }
  const targets = personaFiles(source[group], source[direct], legacy);
  if (!legacy) {
    targets["gate/conversation-runtime.mjs"] = runtimeFile();
    targets["gate/conversation-rps.mjs"] = gameFile();
  }
  for (const [name, sha] of Object.entries(bases)) check(fs.readFileSync(path.join(input, name)), sha, name);
  return writeCandidate(output, bases, targets);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 5) throw Error("Usage: node upgrade.mjs --installed|--legacy-templates LOCAL_INPUT NEW_LOCAL_OUTPUT");
  console.log(upgrade(...process.argv.slice(2)));
}

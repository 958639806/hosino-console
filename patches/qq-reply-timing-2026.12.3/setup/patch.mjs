// 用法见 README.md。只处理两个固定文件，绝不执行或加载目标模块。
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createQqSampler } from "./probe.mjs";

const setup = "agent-runner-utils-CoGRbhxt.mjs";
const tools = "user-input-CfhA5hG4.mjs";
const hashes = {
  [setup]: "88a42fdbf093da74d25a362159947afc2b156ae34f1865d440e611f04e8238b5",
  [tools]: "a0ae36663867f43cd8e9651bb51eac399bffe95cea8c055a6cc8ba1aec7152f5",
};
const sha = data => createHash("sha256").update(data).digest("hex");
const sampler = "\nconst qqSampler119 = (" + createQqSampler.toString().replaceAll("\r\n", "\n") + ")();\n";
const before = (anchor, addition) => [anchor, addition + anchor];
const after = (anchor, addition) => [anchor, anchor + addition];
const edits = {
  [setup]: [
    before("async function buildEmbeddedRunExecutionParams(e){", sampler),
    before("let l;if(e.agentRuntime){", "const qqTick119=i?void 0:qqSampler119?.(e,n,false);"),
    after("await import(`./agents/model-catalog.runtime.js`);", "qqTick119?.(1);"),
    before("const i=findModelInCatalog(n,", "qqTick119?.(2);"),
    before("const d=await resolveRunModelHasVision(e);", "qqTick119?.(3);"),
    before("return{...n,providerReviewAcknowledgment:", "qqTick119?.(4);"),
  ],
  [tools]: [
    before("async function buildDynamicTools(e){", sampler),
    after("i.mark(`create-openclaw-coding-tools`);", "const qqTick119=qqSampler119?.(e,t,true);"),
    after("const g=filterProviderNormalizableTools(m);", "qqTick119?.(1);"),
    before("const x=await addShellDynamicTools(", "qqTick119?.(2);"),
    ["):b,_,e,c);i.mark(`codex-filtering`);", "):b,_,e,c,qqTick119);i.mark(`codex-filtering`);qqTick119?.(5);"],
    ["async function addShellDynamicTools(e,t,n,r){", "async function addShellDynamicTools(e,t,n,r,qqTick119=void 0){"],
    before("const e=await createNodeExecAliasDynamicTool(i,r.node,", "qqTick119?.(3);"),
    after("n.runAbortController.signal,n.nodeExecAvailability);", "qqTick119?.(4);"),
    after("phase=${n} totalMs=${P.totalMs} stages=${formatStageTimings(P.stages)}", '${qqTick119?.("suffix")??""}'),
  ],
};

function transform(name, input, undo) {
  let code = input;
  for (const [a, b] of undo ? [...edits[name]].reverse() : edits[name]) {
    const [needle, result] = undo ? [b, a] : [a, b];
    if (code.split(needle).length !== 2) throw Error("补丁锚点缺少或重复");
    code = code.replace(needle, () => result);
  }
  return code;
}

function contains(root, target) {
  const path = relative(root, target);
  return path !== ".." && !path.startsWith(".." + sep) && !isAbsolute(path);
}

function build() {
  const [mode, input, destination, ...extra] = process.argv.slice(2);
  if (!["prepare", "restore"].includes(mode) || !input || !destination || extra.length) {
    throw Error("用法为 node patch.mjs prepare|restore 输入目录 全新输出目录");
  }
  const undo = mode === "restore";
  const source = realpathSync(input);
  const out = join(realpathSync(dirname(resolve(destination))), basename(resolve(destination)));
  const protectedRoot = !undo && basename(source).toLowerCase() === "dist" ? dirname(source) : source;
  if (contains(protectedRoot, out) || contains(out, source)) throw Error("输出必须在源目录和安装目录之外");
  const results = [];
  for (const name of [setup, tools]) {
    const path = join(source, name);
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > 131072) throw Error("输入不是受支持的普通文件");
    const bytes = readFileSync(path);
    const inputHash = sha(bytes);
    if (!undo && inputHash !== hashes[name]) throw Error(name + " 原件摘要不匹配");
    const code = bytes.toString("utf8");
    const output = transform(name, code, undo);
    const outputHash = sha(output);
    if ((undo && outputHash !== hashes[name]) || sha(transform(name, output, !undo)) !== inputHash) {
      throw Error(name + " 回退校验失败");
    }
    const check = spawnSync(process.execPath, ["--input-type=module", "--check", "-"], {
      input: output, timeout: 10000, windowsHide:true, env: { NODE_DISABLE_COMPILE_CACHE:"1" },
    });
    if (check.status !== 0) throw Error(name + " 语法检查失败");
    results.push({name, inputHash, outputHash, output});
  }
  // 成功创建独占目录后才写入。中断时丢弃未生成清单的整个输出。
  mkdirSync(out, {mode:0o700});
  const write = (name, data) => {
    const file = join(out, name);
    writeFileSync(file, data, {flag:"wx", mode:0o600});
    if (sha(readFileSync(file)) !== sha(data)) throw Error("写入后摘要不匹配");
  };
  for (const {name, output} of results) write(name, output);
  const files = results.map(({name, inputHash, outputHash}) => ({name, inputHash, outputHash}));
  const manifest = JSON.stringify({version:1, mode, files}, null, 2);
  write("manifest.json", manifest + "\n");
  console.log(manifest);
}

try {
  build();
} catch (error) {
  console.error(error.code ?? error.message);
  process.exitCode = 1;
}

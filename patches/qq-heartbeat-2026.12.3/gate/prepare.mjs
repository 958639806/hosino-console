// Offline source transformation for the paired QQ gate files. No plugin is imported or started.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const files = ["index.js", "keepalive.js"];
const sha = value => createHash("sha256").update(value).digest("hex");
const lf = text => text.replaceAll("\r\n", "\n");
const before = "723758f3ba290b28b05496eff0c9b94940cd2484a1c823291f6f676bcbcdba50";
const after = "941030b1d4024b941ad01f832e444ab31dca2e79cdf7e8084ff4f89963b8d21f";

function check(ok, message) {
  if (!ok) throw Error(message);
}

// Local identifiers and peer digests may differ. Retain their lengths, order and
// cross-file equality relationships. Never substitute anything in the output.
function shape(sources) {
  const ids = new Map();
  const template = files.map(key => lf(sources[key]).replace(/[a-fA-F0-9]{32,}/g, token => {
    check(token.length === 32 || token.length === 64, "Unexpected identifier width");
    const id = token.toLowerCase();
    if (!ids.has(id)) ids.set(id, ids.size);
    return "<" + token.length + "#" + ids.get(id) + ">";
  }));
  return sha(JSON.stringify(template));
}

function snippet(name) {
  const file = path.join(here, name);
  check(fs.lstatSync(file).isFile(), "Missing regular patch fragment");
  return lf(fs.readFileSync(file, "utf8")).trimEnd();
}

function edit(text, anchor, value, count = 1) {
  const parts = text.split(anchor);
  check(parts.length === count + 1, "Unexpected or ambiguous QQ integration point");
  return parts.join(value);
}

function entry(source) {
  let code = source;
  const sub = (anchor, value, n) => { code = edit(code, anchor, value, n); };
  const group = "const QQ_STABLE_WRAPPER_GROUP_KEYS =";
  const reader = "function useQQStableWrapperContext(ctx) {";
  sub(group, snippet("controller.inc") + "\n\n" + group);
  sub(reader, snippet("scene-reader.inc") + "\n\n" + snippet("scene-input.inc") + "\n\n" + reader);
  sub("    let hsFun = null;", `    const proactive111=createProactive111(api,labOwner,QQ_STABLE_WRAPPER_GROUP_KEYS);
    let stopped111=false;
    api.on("gateway_stop",()=>{stopped111=true;proactive111.stop();});
    const supportedGroups111=()=>[...QQ_STABLE_WRAPPER_GROUP_KEYS]
      .filter(sk=>proactive111.inScope(sk)).map(sk=>sk.slice("agent:main:qqbot:".length));
    let hsFun = null;`);
  sub('import("./fun-context.mjs").then((m) => { const hsK',
      'import("./fun-context.mjs").then((m) => { if (stopped111) return; const hsK');
  sub('hsFun = m.createFunContext({ dir: path.join(mediaCfg().workspace, "fun"), log, api });',
      'hsFun = m.createFunContext({ dir: path.join(mediaCfg().workspace, "fun"), log, api, readGroupScene111, inspectGroupScenes111, supportedGroups111, proactive111 });');
  sub('import("./private-companion.mjs").then((m) => { try',
      'import("./private-companion.mjs").then((m) => { if (stopped111) return; try');
  sub('hsPc = m.createPrivateCompanion({ dir: path.join(mediaCfg().workspace, "fun"), log, api });',
      'hsPc = m.createPrivateCompanion({ dir: path.join(mediaCfg().workspace, "fun"), log, api, proactive111 });');
  const tools = 'api.on("before_tool_call",(e,c)=>observer35.tool(e,c),{priority:120});';
  sub(tools, tools + `
    api.on("before_tool_call",(e,c)=>proactive111.tool(e,c),{priority:110});
    api.on("after_tool_call",(e,c)=>{ if(proactive111.belongs(c,e)) proactive111.after(e,c); });
    api.on("message_sent",(e,c)=>{ if(proactive111.belongs(c,e)) proactive111.sent(e,c); });
    api.on("message_sending",(e,c)=>proactive111.sending(e,c),{priority:-100000});`);
  sub("createKeepalive(api, log, kaCfg, lsCfg)", `createKeepalive(api, log, kaCfg, lsCfg, {sceneMention111:gid=>{
      const dir=path.join(mediaCfg().workspace,"fun");
      return !inspectGroupScenes111(dir).valid || readGroupScene111(dir,"group:"+gid.toLowerCase(),Date.now())==="mention";
    }})`);
  for (const hook of ["onAgentEnd", "onLlmOutput"]) {
    const call = "ka." + hook + "(event, ctx);";
    sub("try { " + call, "try { if (!proactive111.belongs(ctx,event)) " + call);
  }
  sub("if (isGroupSessionKey(sk)) hsFun?.onTurnEnd?.(sk);",
      "if (isGroupSessionKey(sk) && !proactive111.belongs(ctx,_event)) hsFun?.onTurnEnd?.(sk);");
  sub("    // 1) Never drop: only note whether this group message addresses the bot.",
      "    // 1) Keep existing receive, command, and opt-out observers ahead of the optional scene.");
  const dispatch = 'if (sk==="agent:main:main" && channels.has(channel)) return lab.dispatch(event,ctx);';
  sub(dispatch, `if (channel==="qqbot" && (ctx?.accountId??event.accountId??"default")==="default" &&
            (sk==="agent:main:main" || QQ_STABLE_WRAPPER_GROUP_KEYS.has(sk))) proactive111.cancel(sk);
        ` + dispatch);
  const observe = "        try { hsFun?.onDispatch(event, ctx); }";
  sub(observe, "        const scenePrior111=hsFun?._mem?.recent?.get(sk);\n" + observe);
  sub("        return; // full receive: let everything through",
      "        if (channels.has(channel)) return onSceneDispatch111(event,ctx,hsFun,other35,scenePrior111);");
  const prompt = 'api.on("before_prompt_build", (_event, ctx) => {';
  sub(prompt, prompt + "\n      if (proactive111.belongs(ctx,_event)) return proactive111.hint(ctx);");
  const lab = "      const labHint=lab.prompt(_event,ctx,row);";
  sub(lab, lab + "\n      const sceneHint111=sceneFriendsHint111(ctx,_event,row,hsFun,lab,labHint,observer35.peer);");
  const hint = 'if (hsFh) hint += (hint ? "\\n" : "") + hsFh;';
  sub(hint, hint + '\n        if (sceneHint111 && !/NO_REPLY|技术模式|不玩梗|别玩梗|不接梗|认真】|旁观|静默|不追问|不再补梗|不喜欢被调侃/u.test((hsFh||"")+" "+(labHint||""))) hint += "\\n"+sceneHint111;\n     ');
  const sent = "hsFun?.onSent?.(isGroupSessionKey(sk) ? sk : to);";
  sub(sent, "if (!proactive111.belongs(ctx,event)) " + sent, 2);
  const note = 'isGroupSessionKey(sk) && String(event.content || "").trim() && !isSilentReplyToken(event.content)) { try { hsPc?.noteGroup?.(sk, "bot", event.content);';
  sub("if (" + note, "if (!proactive111.belongs(ctx,event) && " + note);
  return code;
}

function keepalive(source) {
  const start = "  async function maybeLurk(gid) {";
  const stop = "  // ---- beat ----";
  const from = source.indexOf(start), to = source.indexOf(stop);
  check(from >= 0 && to > from && from === source.lastIndexOf(start) && to === source.lastIndexOf(stop),
        "Unexpected lurk sticker integration point");
  return source.slice(0, from) + snippet("lurk-sticker.inc") + "\n\n" + source.slice(to);
}

function readInput(input, key) {
  const file = path.join(input, key);
  check(fs.lstatSync(file).isFile(), "Expected regular input " + key);
  const bytes = fs.readFileSync(file);
  check(!bytes.includes(0) && Buffer.from(bytes.toString("utf8")).equals(bytes), "Expected UTF-8 " + key);
  return bytes;
}

function localDirectory(p) {
  check(fs.lstatSync(p).isDirectory() && path.relative(p, fs.realpathSync(p)) === "", "Expected a local directory without links");
}

export function plan(input) {
  const dir = path.resolve(input);
  localDirectory(dir);
  const source = {}, bases = {}, digests = {};
  for (const key of files) {
    const bytes = readInput(dir, key);
    bases[key] = sha(bytes);
    source[key] = bytes.toString("utf8");
  }
  check(shape(source) === before, "Unsupported QQ gate baseline or inconsistent local identities");
  const sessions = source["index.js"].match(/^const QQ_STABLE_WRAPPER_GROUP_KEYS = new Set\(\["agent:main:qqbot:group:([a-f0-9]{32})", "agent:main:qqbot:group:([a-f0-9]{32})"\]\);$/m);
  check(sessions && sessions[1] !== sessions[2] &&
        /^const DEFAULT_OWNER = "[A-F0-9]{32}";$/m.test(source["keepalive.js"]), "Unexpected local QQ declarations");
  const result = {"index.js": entry(source["index.js"]), "keepalive.js": keepalive(source["keepalive.js"])};
  check(shape(result) === after, "QQ patch result changed, check bundle integrity");
  for (const key of files) {
    const ids = text => (text.match(/[a-fA-F0-9]{32,}/g) ?? []).join(",");
    check(ids(result[key]) === ids(source[key]), "Unexpected change to local identifiers");
    check(sha(readInput(dir, key)) === bases[key], "Input changed during preparation");
    if (!/(?<!\r)\n/.test(source[key])) result[key] = lf(result[key]).replaceAll("\n", "\r\n");
    digests[key] = sha(result[key]);
  }
  return {targets:result, manifest:{bases, digests}};
}

export function build(input, output) {
  const dir = path.resolve(input), out = path.resolve(output), parent = path.dirname(out);
  localDirectory(parent);
  const relative = path.relative(dir, out);
  check(path.isAbsolute(relative) || relative === ".." || relative.startsWith(".." + path.sep),
        "Output must be outside the input tree");
  check(!fs.lstatSync(out, {throwIfNoEntry:false}), "Output already exists");
  const {targets:result, manifest} = plan(dir);
  fs.mkdirSync(out, {mode:0o700});
  for (const [key, text] of Object.entries({...result, "manifest.json": JSON.stringify(manifest, null, 2) + "\n"})) {
    const file = path.join(out, key);
    fs.writeFileSync(file, text, {flag:"wx", mode:0o600});
    check(sha(fs.readFileSync(file)) === sha(text), "Could not verify candidate " + key);
  }
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4) throw Error("Usage: node prepare.mjs LOCAL_GATE NEW_OUTPUT");
  console.log(JSON.stringify(build(process.argv[2], process.argv[3])));
}

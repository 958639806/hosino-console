import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { prepare, verifyScope } from "../patches/qq-heartbeat-2026.12.3/prepare.mjs";
import { loader, tools, runner } from "../patches/qq-heartbeat-2026.12.3/host/hunks.mjs";

const gate = ["index.js", "keepalive.js", "fun-context.mjs", "private-companion.mjs"];
function artificial() {
  const [owner, one, two, peer, group, other, first, second] =
    Array.from("abcdef78", (s, i) => s.repeat(i > 5 ? 64 : 32));
  return {
    "index.js": [peer,group,other,owner,one,two,peer,group,group,group,group,first,second,first,
      first,first,second,first,second,owner,owner,group,other].join(" "),
    "keepalive.js": [owner,group,group,group].join(" "),
    "fun-context.mjs": [owner,owner,one,two,peer,peer].join(" "),
    "private-companion.mjs": owner.toUpperCase(),
  };
}
test("the plugin consistency check accepts a synthetic mapping, but not a mixed installation", () => {
  verifyScope(artificial());
  for (const file of gate) {
    const files=artificial();
    files[file]=files[file].replace(/[a-fA-F0-9]{32}/,"9".repeat(32));
    assert.throws(()=>verifyScope(files),/Inconsistent identifiers/);
  }
  const empty=artificial();
  empty["private-companion.mjs"]="0".repeat(32);
  assert.throws(()=>verifyScope(empty),/not configured/);
});
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"hb-local-"));
  t.after(()=>fs.rmSync(root,{recursive:true, force:true}));
  const dirs=["plugin","dist","candidate"].map(x=>path.join(root,x));
  for (const [index, files] of [gate,[loader,tools,runner]].entries()) {
    fs.mkdirSync(dirs[index]);
    for (const f of files) fs.writeFileSync(path.join(dirs[index],f), 'throw Error("this input must not be evaluated");\n');
  }
  return dirs;
}
test("the joint command validates inputs in memory and refuses unsupported files before creating a candidate",t=>{
  const [plugin,dist,out]=fixture(t);
  for(const args of [[plugin,dist],[plugin,dist,out]])
    assert.throws(()=>prepare(...args),e=>!e.message.includes("must not be evaluated"));
  assert.equal(fs.existsSync(out),false);
  const cli=path.resolve(import.meta.dirname,"../patches/qq-heartbeat-2026.12.3/prepare.mjs");
  for(const args of [["--check",plugin,dist],[plugin,dist,out],[plugin,dist]]) {
    const result=spawnSync(process.execPath,[cli,...args],{encoding:"utf8"});
    assert.equal(result.status,1);
    assert.match(result.stderr,/Preparation stopped/);
    assert(!result.stderr.includes(plugin) && !result.stderr.includes("must not be evaluated"));
  }
  assert.equal(fs.existsSync(out),false);
  for (const file of gate) assert.equal(fs.readFileSync(path.join(plugin,file),"utf8"),'throw Error("this input must not be evaluated");\n');
});
test("a prior candidate and either local installation are never output locations",t=>{
  const [plugin,dist,out]=fixture(t);
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out,"keep"),"leave alone");
  assert.throws(()=>prepare(plugin,dist,out),/new output/);
  for(const dir of [plugin,dist]) {
    assert.throws(()=>prepare(plugin,dist,path.join(dir,"copy")),/outside both/);
    assert.equal(fs.existsSync(path.join(dir,"copy")),false);
  }
  assert.equal(fs.readFileSync(path.join(out,"keep"),"utf8"),"leave alone");
});

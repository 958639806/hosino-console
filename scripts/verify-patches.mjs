// Verify local distribution files. Never access a running gateway or private inputs.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const patches=realpathSync(fileURLToPath(new URL("../patches/",import.meta.url)));
const hash=b=>createHash("sha256").update(b).digest("hex");
let total=0;
for(const name of ["openclaw","qq-conversation-2026.12.3","companion-2026.12.3","qq-voice-2026.12.3"]){
  const dir=path.join(patches,name);
  if(!lstatSync(dir).isDirectory() || realpathSync(dir)!==dir)throw Error("Unexpected bundle path: "+name);
  const seen=new Set();
  for(const line of readFileSync(path.join(dir,"SHA256SUMS"),"utf8").trimEnd().split(/\r?\n/)){
    const m=/^([0-9a-f]{64})  (.+)$/.exec(line);
    if(!m||m[2].includes("\\")||m[2].split("/").some(k=>!k||k===".."||k===".")||seen.has(m[2]))
      throw Error("Invalid manifest: "+name);
    const filename=path.resolve(dir,m[2]);
    if(!filename.startsWith(dir+path.sep)||!lstatSync(filename).isFile()||realpathSync(filename)!==filename)
      throw Error("Unexpected patch path: "+m[2]);
    const bytes=readFileSync(filename);
    if(hash(bytes)!==m[1]&&(bytes.includes(0)||hash(Buffer.from(bytes.toString("utf8").replace(/\r\n/g,"\n")))!==m[1]))
      throw Error("Checksum mismatch: "+name+"/"+m[2]);
    seen.add(m[2]);
  }
  if(!seen.size)throw Error("Empty manifest: "+name);
  total+=seen.size;
  console.log(name+" · "+seen.size+" files matched");
}
console.log("Verified "+total+" patch files. No changes made.");

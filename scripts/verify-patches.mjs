// Verify local distribution files. Never access a running gateway or private inputs.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const patches=realpathSync(fileURLToPath(new URL("../patches/",import.meta.url)));
const hash=b=>createHash("sha256").update(b).digest("hex");
let total=0;
const heartbeat="qq-heartbeat-2026.12.3";
const timing="qq-reply-timing-2026.12.3";
const social="qq-social-2026.12.3";
const desk="console-desk-2026.12.29";
for(const name of ["openclaw","qq-conversation-2026.12.3","companion-2026.12.3","qq-voice-2026.12.3",heartbeat,timing,social,desk]){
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
  if(name===heartbeat || name===timing || name===social || name===desk) {
    function inventory(base, prefix=""){
      for(const file of readdirSync(base,{withFileTypes:true})){
        const rel=prefix+file.name;
        if(file.isDirectory())inventory(path.join(base,file.name),rel+"/");
        else if(!file.isFile() || (rel!=="SHA256SUMS" && !seen.has(rel)))
          throw Error("Unlisted or unexpected patch file in "+name);
      }
    }
    inventory(dir);
  }
  if(name===heartbeat) {
    for(const component of ["gate","modules","host"]){
      const sums=readFileSync(path.join(dir,component,"SHA256SUMS"),"utf8").trimEnd().split(/\r?\n/);
      const top=readFileSync(path.join(dir,"SHA256SUMS"),"utf8").trimEnd().split(/\r?\n/)
        .filter(line=>line.slice(66).startsWith(component+"/") && line.slice(66)!==component+"/SHA256SUMS")
        .map(line=>line.slice(0,66)+line.slice(67+component.length));
      if(!top.length || JSON.stringify(sums.sort())!==JSON.stringify(top.sort()))throw Error("Manifest mismatch for "+component);
    }
  }
  total+=seen.size;
  console.log(name+" · "+seen.size+" files matched");
}
console.log("Verified "+total+" patch files. No changes made.");

// Rewrite references, including lazy imports in nested components, before publishing.
import {readdirSync, readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join, posix} from "node:path";
const dir=fileURLToPath(new URL("../public/",import.meta.url));
const arg=process.argv.slice(2);
const check=arg.includes("--check");
const v=arg.find(x=>x!=="--check") ?? (check
  ? readFileSync(new URL("../VERSION",import.meta.url),"utf8").trim()
  : new Date().toISOString().replace(/\D/g,"").slice(0,17));
if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(v))throw new Error("Invalid asset revision");
function discover(relative=""){
  const all=[];
  for(const e of readdirSync(join(dir,relative),{withFileTypes:true})){
    const key=posix.join(relative,e.name);
    if(e.isDirectory())all.push(...discover(key));
    else if(e.isFile() && /\.(?:js|css)$/.test(key) && key!=="sw.js") all.push(key);
  }
  return all;
}
const assets=discover().sort(),known=new Set([...assets,"sw.js","icon.svg"]);
const updated=new Map();
function rewrite(filename){
  const source=readFileSync(join(dir,filename),"utf8");
  let next=source.replace(/(["'\x60])((?:\/|(?:\.\.?\/)*)[\w./-]+\.(?:js|css|svg))\?v=[\w.-]+\1/g,(_,q,ref)=>{
    const key=posix.normalize(ref.startsWith("/")?ref.slice(1):posix.join(posix.dirname(filename),ref));
    if (!known.has(key))throw new Error(filename+" references missing asset "+ref);
    return q+ref+"?v="+v+q;
  });
  if(filename==="sw.js"){
    const list=[...assets.map(n=>"/"+n+"?v="+v),"/icon.svg?v="+v].sort();
    const pattern=/^const STATIC = new Set\(\[.*?\]\);$/m;
    if(!pattern.test(next))throw new Error("Missing service worker asset list");
    next=next.replace(pattern,"const STATIC = new Set("+JSON.stringify(list)+");");
  }
  if(next!==source)updated.set(filename,next);
}
for(const file of [...assets,"index.html","sw.js"])rewrite(file);
if(check&&updated.size)throw new Error("Asset version drift: "+[...updated.keys()].join(", "));
for(const [file,body] of updated)writeFileSync(join(dir,file),body,"utf8");
console.log(v+" · "+assets.length+" scripts and styles · "+updated.size+" files updated");

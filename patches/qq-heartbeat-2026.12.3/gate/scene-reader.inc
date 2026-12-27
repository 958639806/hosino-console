// QQ-GROUP-SCENES v1. Read only. A removed file or group clears the previous choice.
// A malformed replacement retains only settings already seen in this same workspace.
const {readGroupScene111,inspectGroupScenes111,scenePreference111}=(()=>{
  let root, previous=Object.create(null), stamp, status;
  const settings=new Map();
  const plain=o=>o!==null && typeof o==="object" && !Array.isArray(o);
  const time=t=>Number.isSafeInteger(t) && t>=0;
  const identity=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(":");
  const statOptions={bigint:true,throwIfNoEntry:false};
  // The console replaces these small files atomically. Never follow a linked
  // fun directory or file, and never accept a different file after opening.
  function json(dir,name,limit) {
    if (typeof dir!=="string" || !path.isAbsolute(dir)) throw Error();
    const parent=fs.lstatSync(dir,statOptions);
    if (!parent) { settings.clear(); return; }
    if (!parent.isDirectory()) throw Error();
    const file=path.join(dir,name), stat=fs.lstatSync(file,statOptions);
    if (!stat) { settings.delete(name); return; }
    if (!stat.isFile() || stat.size<2 || stat.size>limit) throw Error();
    const key=[dir,parent.dev,parent.ino,identity(stat)].join(":");
    const cached=settings.get(name);
    if (cached?.key===key) return cached;
    const fd=fs.openSync(file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW||0) | (fs.constants.O_NONBLOCK||0));
    try {
      const opened=fs.fstatSync(fd,statOptions);
      if (!opened.isFile() || identity(opened)!==identity(stat)) throw Error();
      const bytes=Buffer.alloc(Number(opened.size));
      if (fs.readSync(fd,bytes)!==bytes.length || identity(fs.fstatSync(fd,statOptions))!==identity(opened)) throw Error();
      const data=JSON.parse(bytes.toString("utf8"));
      if (!plain(data)) throw Error();
      const parsed={key,data};
      settings.set(name,parsed);
      return parsed;
    } finally { fs.closeSync(fd); }
  }
  function scenePreference111(dir,name) {
    return json(dir,name,512*1024)?.data || {};
  }
  function missing() {
    previous=Object.create(null);
    stamp=undefined;
    return status={valid:true,exists:false,updatedAt:0};
  }
  function invalid() { return status={valid:false,exists:true,updatedAt:0}; }
  function refresh(dir) {
    if (dir!==root) { root=dir; settings.clear(); missing(); }
    try {
      const current=json(dir,"group-scenes.json",65536);
      if (!current) return missing();
      const {key,data}=current;
      if (key===stamp) return status;
      stamp=undefined;
      if (data.version!==1 || !time(data.updatedAt) || !plain(data.groups)) return invalid();
      let valid=true;
      const next=Object.create(null);
      for (const [gk,g] of Object.entries(data.groups)) {
        if (!/^group:[0-9a-f]{32}$/.test(gk) || !plain(g) || !["normal","friends","mention"].includes(g.mode) ||
            typeof g.night!=="boolean" || !time(g.quietUntil)) {
          valid=false;
          if (previous[gk]) next[gk]=previous[gk];
          continue;
        }
        if (QQ_STABLE_WRAPPER_GROUP_KEYS.has("agent:main:qqbot:"+gk))
          next[gk]={mode:g.mode,night:g.night,quietUntil:g.quietUntil};
      }
      previous=next;
      stamp=key;
      return status={valid,exists:true,updatedAt:valid ? data.updatedAt : 0};
    } catch { stamp=undefined; return invalid(); }
  }
  function readGroupScene111(dir,gk,now=Date.now()) {
    if (typeof gk!=="string" || !QQ_STABLE_WRAPPER_GROUP_KEYS.has("agent:main:qqbot:"+gk)) return "normal";
    refresh(dir);
    const g=previous[gk];
    if (!g) return "normal";
    const hour=(Math.floor(now/3600000)+8)%24;
    return g.quietUntil>now || g.night && (hour>=23 || hour<8) ? "mention" : g.mode;
  }
  function inspectGroupScenes111(dir) { return {...refresh(dir)}; }
  return {readGroupScene111,inspectGroupScenes111,scenePreference111};
})();

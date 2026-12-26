// Use only measured data. Gaps in the chart represent missing samples.
const paths=[["beijingToLosAngeles","探测端 → 本机"],["losAngelesToBeijing","本机 → 探测端"]];
const labels={reachable:"可达",timeout:"超时",error:"探测失败",stale:"数据过期",unconfigured:"未配置",pending:"待采样"};
const numeric = n => Number.isFinite(n) && n>=0;
export function latency(el,link,history,esc,fmtTime) {
  if(!el)return;
  const live=link?.reachability?.directions;
  if(!live&&!history?.directions){
    el.innerHTML=`<div class="rd-block rd-empty">${link?.__fail?"线路暂时无法读取":link?"暂无双向探测数据":"正在读取线路…"}</div>`;return;
  }
  const end=Number.isFinite(history?.generatedAt)?history.generatedAt:Date.now(),span=Number.isFinite(history?.windowMs)&&history.windowMs>0?history.windowMs:86400000;
  const from=end-span;
  const open=new Set([...el.querySelectorAll("details[open]")].map(x=>x.dataset.way));
  el.innerHTML=`<div class="rd-block xy-linkcharts">${paths.map(([id,name])=>{
    const d=live?.[id],state=d?.status;
    const cells=Array.from({length:48},()=>({bad:0,ok:0,high:null}));
    const rows=(Array.isArray(history?.directions?.[id])?history.directions[id]:[]).filter(r=>numeric(r?.sampledAt)&&r.sampledAt>from&&r.sampledAt<=end);
    const delays=[];
    for(const r of rows){
      const i=Math.min(47,Math.floor((r.sampledAt-from)*48/span)), c=cells[i];
      if(r.status==="reachable"){
        c.ok++;
        if(numeric(r.delayMs)){c.high=Math.max(c.high??0,r.delayMs);delays.push(r.delayMs)}
      }else if(["error","timeout"].includes(r.status))c.bad++;
    }
    delays.sort((a,b)=>a-b);
    const pct=q=>delays.length?Math.round(delays[Math.ceil(delays.length*q)-1])+" ms":"—";
    const good=cells.reduce((s,c)=>s+c.ok,0),bad=cells.reduce((s,c)=>s+c.bad,0);
    const max=Math.max(1,...cells.map(c=>c.high??0)), min=delays.length?delays[0]:0;
    const title=state==="reachable"&&numeric(d.delayMs)?Math.round(d.delayMs)+" ms":Object.hasOwn(labels,state)?labels[state]:link?.__fail?"读取失败":"未知";
    const bars=cells.map((c,i)=>{
      const txt=fmtTime(from+i*span/48)+" · "+(c.bad?c.bad+" 次失败":c.high!=null?"最高 "+Math.round(c.high)+" ms":c.ok?"可达，延迟未记录":"未采样");
      const h=c.bad?100:c.high!=null?22+76*(c.high-min)/Math.max(1,max-min):c.ok?20:5;
      return `<i class="${c.bad?"rd-fail":c.ok?"rd-ok":"rd-gap"}" style="height:${h.toFixed(2)}%" title="${esc(txt)}"></i>`;
    }).join("");
    const color=state==="reachable"?"rd-green":["error","timeout"].includes(state)?"rd-alert":"";
    const detail=[["采样",rows.length+" 次"],["失败",bad+" 次"],["中位",pct(.5)],["P95",pct(.95)]];
    return `<details data-way="${id}" class="rd-latency xy-direction" ${open.has(id)?"open":""}><summary><div class="xy-dir-title"><b>${name}</b><strong class="${color}">${title}</strong></div>
    ${rows.length?`<div class="rd-bars" role="img" aria-label="${name}，${rows.length} 次采样，${bad} 次失败">${bars}</div>`:""}
    <small>${rows.length?`<span>近 24 小时 · ${rows.length} 次采样</span><span>${bad?"失败 "+bad+" 次":good===rows.length?"全部可达":"部分无状态"} ›</span>`:d?.sampledAt?"采样于 "+esc(fmtTime(d.sampledAt)):"暂无历史样本"}</small></summary>
    <div class="xy-link-stats">${detail.map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join("")}</div>
    <p>${d?.sampledAt?"最近采样 "+esc(fmtTime(d.sampledAt))+" · ":""}绿色为可达，红色表示时段内有失败，灰色为缺测。高度按本方向的延迟范围显示。</p></details>`;
  }).join("")}${history?.directions?'<button type="button" class="rd-history" data-link-history>查看 24 小时历史 ›</button>':""}</div>`;
}

const prefix="hs-live:draft:v1:";
const writes=new Map();
export const readDraft = key => {
  try{return sessionStorage.getItem(prefix+key)||""}catch{return ""}
};
export function saveDraft(key,value){
  clearTimeout(writes.get(key)?.timer);writes.delete(key);
  try{
    if(!value) sessionStorage.removeItem(prefix+key);
    else sessionStorage.setItem(prefix+key,value);
    return true;
  }catch{return false}
}
export function scheduleDraft(key,draft,notice){
  clearTimeout(writes.get(key)?.timer);
  const timer=setTimeout(()=>{
    if(!saveDraft(key,draft.text))notice?.();
  },160);
  writes.set(key,{timer,draft});
}
export function hasDrafts(){
  try{for(let i=0;i<sessionStorage.length;i++)if(sessionStorage.key(i)?.startsWith(prefix))return true;}catch{}
  return false;
}
export function clearDrafts(){
  for(const {timer} of writes.values())clearTimeout(timer);
  writes.clear();
  try{
    for(let i=sessionStorage.length-1;i>=0;i--){
      const k=sessionStorage.key(i);
      if(k?.startsWith(prefix))sessionStorage.removeItem(k);
    }
  }catch{}
}
function flush(){
  for(const [key,{draft}] of writes)saveDraft(key,draft.text);
}
globalThis.addEventListener?.("pagehide",flush);
globalThis.document?.addEventListener("visibilitychange",()=>{if(document.hidden)flush()});
export function guardComposition(ta,form) {
  let composing=false,justEnded=false;
  ta.addEventListener("compositionstart",()=>{composing=true;});
  ta.addEventListener("compositionend",()=>{composing=false;justEnded=true;setTimeout(()=>{justEnded=false},0);});
  return e=>composing||justEnded||e?.isComposing||e?.keyCode===229;
}

const esc = x => String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const valid = n=>Number.isFinite(n)&&n>=0;
const format = n=>valid(n)?n.toLocaleString("en-US"):"未记录";
const money = n=>valid(n)?"$"+n.toFixed(n>0&&n<.01?6:2):"未估算";
const short=n=>!valid(n)?"—":n>=1e8?(n/1e8).toFixed(2)+" 亿":n>=1e4?(n/1e4).toFixed(1)+" 万":format(n);
const gaps=x=>["missingUsageEntries","invalidUsageEntries","missingCostEntries"].some(k=>x?.[k]>0);
const unknown=x=>!x||(!x.pricedEntries&&!x.pricedTokens&&!x.totalCost&&gaps(x));
const range=x=>unknown(x)||!valid(x.totalCost)?"未估算":money(x.totalCost)+(valid(x.totalCostUpper)&&x.totalCostUpper>x.totalCost+1e-9?" – "+money(x.totalCostUpper):"");
const labels=[["input","输入"],["output","输出"],["cacheRead","缓存读取"],["cacheWrite","缓存写入"]];
const colors=["var(--xy-rose)","var(--xy-tangerine)","var(--xy-teal)","var(--xy-violet)"];
const dateText=d=>/^\d{4}-\d\d-\d\d$/.test(d)?d.slice(5).replace("-","/"):"日期未知";
const rowsOf=d=>Array.isArray(d?.daily)?d.daily.filter(x=>x&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)).slice().sort((a,b)=>a.date.localeCompare(b.date)):[];
function timeline(data,days){
 const rows=rowsOf(data),stamp=Number.isFinite(data?.range?.endMs)?data.range.endMs-1:Date.now();
 const end=new Date(stamp+28800000).toISOString().slice(0,10);
 const byDay=new Map(rows.map(r=>[r.date,r]));
 return Array.from({length:days},(_,i)=>{
   const date=new Date(Date.parse(end+"T00:00:00Z")-(days-i-1)*86400000).toISOString().slice(0,10);
   return byDay.get(date)||{date,blank:true};
 });
}
function breakdown(t){
 const entries=labels.map(([k,title],i)=>({title,n:t[k],color:colors[i]}));
 const sum=entries.reduce((s,x)=>s+(valid(x.n)?x.n:0),0);
 const known=entries.every(x=>valid(x.n))&&sum>0;
 const composed=known&&sum===t.totalTokens;
 let offset=0;
 const strokes=known?entries.map(x=>{
 const pct=x.n/sum*100,seg=pct?`<circle cx="60" cy="60" r="49" pathLength="100" stroke="${x.color}" stroke-dasharray="${pct} ${100-pct}" stroke-dashoffset="-${offset}"/>`:"";
 offset+=pct;return seg}).join(""):"";
 return `<div class="xy-split-usage"><div class="xy-ring" aria-hidden="true"><svg viewBox="0 0 120 120" fill="none" stroke-width="13"><circle cx="60" cy="60" r="49" stroke="var(--line)"/>${strokes}</svg><span><b>${short(t.totalTokens)}</b><small>token</small></span></div>
  <div class="xy-legend">${entries.map(x=>`<div><i style="background:${x.color}"></i><span>${x.title}</span><strong>${format(x.n)}</strong>${known?`<small>${(x.n/sum*100).toFixed(1)}%</small>`:""}</div>`).join("")}</div></div>${!composed?'<small class="xy-chart-note">'+(known?"比例按已记录的四项分量计算，网关总量另列。":"分项记录不全时不计算占比。")+'</small>':""}`;
}
function leaders(data){
 const models=Array.isArray(data?.models)?data.models.filter(r=>valid(r?.totalTokens)&&r.totalTokens).slice().sort((a,b)=>b.totalTokens-a.totalTokens):[];
 const total=data.totals?.totalTokens;
 if(!models.length||!valid(total)||!total)return "";
 return `<div class="xy-topmodels"><h3>用量最多的模型</h3>${models.slice(0,4).map(x=>{
  const pct=Math.floor(1000*x.totalTokens/total)/10;
  let title=x.model||"型号未记录";
  if(x.provider&&!title.startsWith(x.provider+"/"))title=x.provider+"/"+title;
  return `<div class="xy-rank"><b>${esc(title)}</b><span>${format(x.totalTokens)} token</span><div><i style="width:${Math.min(pct,100)}%"></i></div><em>${pct}%</em></div>`;
 }).join("")}</div>`;
}
function chartBox({detail=false}={}){
 return `<section class="xy-graph" data-chart><header><div><h3>每日用量</h3><small>新加坡时间</small></div><div class="xy-switch" aria-label="趋势指标"><button type="button" data-metric="totalTokens" aria-pressed="true">Token</button><button type="button" data-metric="totalCost" aria-pressed="false">估价</button></div></header><div class="xy-cross" data-read aria-live="polite"></div><div class="xy-plot" data-plot></div>
 <footer><div class="xy-switch"><button type="button" data-window="7" aria-pressed="${!detail}">7 天</button><button type="button" data-window="30" aria-pressed="${detail}">30 天</button></div>${detail?'<small>可逐日查看明细</small>':'<a href="#/models/cost">查看消耗详情 ›</a>'}</footer></section>`;
}
export function chartHTML(data,detail=false){
 const t=data?.totals||{};
 if(data?.billingMode!=="api-equivalent"||!Array.isArray(data?.daily))return "";
 const none=!valid(t.totalTokens)||t.totalTokens===0;
 if(none&&!data.daily.some(x=>valid(x?.totalTokens)&&x.totalTokens>0))return `<section class="xy-no-chart">${unknown(t)||data?.sourceErrors?.length?"部分来源未读到用量，无法生成趋势。":"本期尚无可绘制的用量记录。"}${detail?"":'<a href="#/models/cost">消耗详情 ›</a>'}</section>`;
 return `<div class="xy-analytics${detail?" is-breakdown":""}">${chartBox({detail})}<section class="xy-portion"><header><div><h3>Token 构成</h3><small>近 30 天 · 按已记录用量</small></div><strong title="API 等价估价，不含订阅费">${esc(range(t))}</strong></header>${breakdown(t)}<p>API 等价估价，不含订阅费。${data.complete===false||gaps(t)?"部分记录缺失。":""}${data.refresh?.status==='stale'?'上次快照，刷新失败。':''}</p></section></div>${detail?leaders(data):""}`;
}
export function bindChart(root,data,detail=false){
 const box=root.querySelector("[data-chart]");if(!box)return;
 let metric="totalTokens",days=detail?30:7;
 let rows=[];
 const plot=box.querySelector("[data-plot]"),read=box.querySelector("[data-read]");
 function select(i){
  const row=rows[i];if(!row)return;
  const token=valid(row.totalTokens)?format(row.totalTokens)+" token":"用量未记录";
  read.innerHTML=`<span>${dateText(row.date)}</span> <b>${esc(metric==="totalTokens"?token:range(row))}</b><small>${esc(metric==="totalTokens"?range(row):token)}</small>`;
  for(const b of plot.querySelectorAll("[data-day]"))b.setAttribute("aria-pressed",String(Number(b.dataset.day)===i));
 }
 function draw(){
  rows=timeline(data,days);
  const val=r=>metric==='totalCost'&&unknown(r)?null:r[metric];
  const values=rows.map(val),max=Math.max(1e-8,...values.filter(valid));
  const count=days===7?7:6;
  const slots=new Set(Array.from({length:count},(_,i)=>Math.round(i*(days-1)/(count-1))));
  const unit=metric==="totalTokens"?"token":"USD";
  const title=r=>r.date+" · "+(valid(val(r))?(metric==="totalTokens"?format(val(r))+" token":range(r)):"未记录");
  plot.dataset.days=days;
  plot.innerHTML=`<div class="xy-plot-area">${rows.map((r,i)=>{
   const v=values[i],h=valid(v)&&v>0?Math.max(2,(v/max)*100):0;
   return `<button type="button" data-day="${i}" class="${valid(v)?v>0?"":"xy-zero":"xy-null"}" aria-label="${esc(title(r))}" title="${esc(title(r))}" style="--h:${h.toFixed(3)}%"><i></i></button>`;
  }).join("")}</div><div class="xy-axes" aria-hidden="true">${rows.map((r,i)=>`<i>${slots.has(i)?dateText(r.date):""}</i>`).join("")}</div>`;
  plot.setAttribute("aria-label","过去 "+days+" 天 · "+unit);
  for(const el of box.querySelectorAll("[data-metric]"))el.setAttribute("aria-pressed",String(el.dataset.metric===metric));
  for(const el of box.querySelectorAll("[data-window]"))el.setAttribute("aria-pressed",String(+el.dataset.window===days));
  const idx=values.findLastIndex(valid);select(idx<0?days-1:idx);
 }
 box.addEventListener("click",e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.window){days=Number(b.dataset.window);draw()}
  if(b.dataset.metric){metric=b.dataset.metric;draw()}
  if(b.hasAttribute("data-day"))select(+b.dataset.day);
 });
 for(const event of ["pointerover","focusin"])plot.addEventListener(event,e=>{const b=e.target.closest("[data-day]");if(b)select(+b.dataset.day)});
 plot.addEventListener("keydown",e=>{if(!["ArrowLeft","ArrowRight"].includes(e.key))return;const b=e.target.closest("[data-day]");if(!b)return;e.preventDefault();const n=e.key==="ArrowLeft"?b.previousElementSibling:b.nextElementSibling;n?.focus()});
 draw();
}

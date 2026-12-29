import {ic} from "./icons.js?v=2026.12.29";
import {moveTo} from "./desk-six.js?v=2026.12.29";
const api="/api/settings/changes";
const families={scene:"本群接话",social:"相处手帐",lab:"拟人化实验室"};
const opts={normal:"照常",friends:"熟人群",mention:"仅点名",auto:"跟随学习",brief:"简短",detail:"详细",allow:"可以",avoid:"尽量避免"};
const words={mode:"平时怎么接话",night:"夜间安静",quietUntil:"临时安静至",enabled:"开关",emotionMinutes:"语气保留",relationship:"关系成长",preference:"偏好学习",emotion:"情绪延续",length:"回复长度",banter:"开玩笑",followup:"继续追问",private:"允许私聊",groupCount:"选群数量",closingMinutes:"收尾判断",interruptMs:"等待补充",probability:"触发概率",cooldownMin:"冷却"};
const behavior={recall:"突然想起来",selective:"少插话",interrupt:"接住改口",emotion:"情绪余波",relationship:"因人而异",nook:"小窝联动",style:"少点客服腔",closing:"自然收尾",nickname:"专属称呼",preference:"记住口味",reunion:"久别重逢",story:"等你报喜",listen:"先听我说",boundary:"玩笑刹车",audience:"围观接梗",rps:"猜拳记分"};
const when=s=>Number.isSafeInteger(s)&&s>0&&s<8e15?new Date(s+28800000).toISOString().slice(5,19).replace("T"," "):"未设置";
const validId=id=>typeof id==="string"&&/^[a-f0-9]{24}$/.test(id);
function value(key,v){
 if(typeof v==="boolean")return v?"启用":"关闭";
 if(key==="quietUntil")return when(v);
 if(Number.isSafeInteger(v))return v+(key==="groupCount"?" 个":key==="probability"?"%":key==="interruptMs"?" 毫秒":" 分钟");
 return Object.hasOwn(opts,v)?opts[v]:"未记录"
}
export function settingDiff(changes,esc){
 return Object.entries(changes||{}).map(([k,p])=>{
  const path=k.split("."),label=path.pop();
  if(!Object.hasOwn(words,label)||!Array.isArray(p)||p.length!==2||path.length&&(!Object.hasOwn(behavior,path[0])||path.length>1))return "";
  return `<div><span>${esc((path.length?behavior[path[0]]+" · ":"")+words[label])}</span><del>${value(label,p[0])}</del>${ic("chev")}<b>${value(label,p[1])}</b></div>`
 }).join("")
}
export async function mount(root,ctx){
 const {alive,rawReq,esc}=ctx;
 let token=0,stop=false,rows=[],busy=false,scope="all",id=validId(ctx.focus)?ctx.focus:"",abort;
 // The filter and each expanded item belong to this page visit. Keep only opaque
 // row IDs during a background refresh; drop entries omitted by a new read.
 let expanded=null,explicit=!!id;
 function remember(){
  const nodes=list.querySelectorAll(".sx-record[data-change]");
  if(nodes.length)expanded=new Set(Array.from(nodes).filter(d=>d.open).map(d=>d.dataset.change));
 }
 const here=()=>!stop&&alive();
 const check=()=>!stop&&alive()&&!root.ownerDocument.hidden;
 root.innerHTML=`<section class="sx-changes"><div class="sx-topline"><a href="#/settings-health">${ic("back")}生效检查</a><h1>改动记录</h1><button type="button" data-sx-read>${ic("refresh")}重新核对</button></div>
 <p class="sx-subtle">这里保留最近 30 天内从网页保存的改动，最多显示 48 条。恢复后需核对草稿并手动保存。时间按 UTC+8。</p>
 <div class="sx-choice" role="group" aria-label="按设置筛选">${Object.entries({all:"全部",...families}).map(([k,t])=>`<button type="button" data-filter-kind="${k}">${t}</button>`).join("")}</div>
 <p data-sx-status role="status"></p><div class="sx-log"></div></section>`;
 const find=sel=>root.querySelector(sel),note=find("[data-sx-status]"),list=find(".sx-log");
 function message(v){note.textContent=v}
 function draw(){
  for(const b of root.querySelectorAll("[data-filter-kind]"))b.setAttribute("aria-pressed",String(scope===b.dataset.filterKind));
  const filtered=rows.filter(r=>scope==="all"||r.kind===scope);
  if(!filtered.length){
   if(expanded)expanded.clear();
   list.innerHTML=`<div class="sx-blank">${ic("clock")}<h2>当前没有可核对的改动</h2><p>修改并保存后再回来查看。已退出、已清除或当前无权限的记录不展示。</p><a href="#/persona">调整性格与对话 ${ic("chev")}</a></div>`;
   return;
  }
  const selected=explicit?filtered.find(x=>x.id===id):filtered[0];
  if(!expanded)expanded=new Set(selected?[selected.id]:[]);
  else expanded=new Set(filtered.filter(x=>expanded.has(x.id)).map(x=>x.id));
  list.innerHTML=filtered.map(r=>{
   const badge=!r.current?"旧版本":r.read===true?"网关已读取":r.read===false?"等待读取":r.labActivity?"有行为记录":r.kind==="lab"?"已保存":"读取待核实";
   const lab=r.kind==="lab";
   const explanation=!r.current?"现在使用的设置版本已有变化，历史回执仅供对应版本核对。":lab?"实验室没有逐项读取回执，可到「最近触发」查看本版的行为记录。":r.read===true?
    "网关已读取这版设置。是否触发行为，要看具体消息和当时的条件。":
    r.read===false?"还没收到匹配的网关读取记录，稍后点“重新核对”。":
    "目前缺少本次运行与此版本对应的读取证据。";
   const activity=r.labActivity===true&&r.current?"本版已有行为记录，具体触发的规则请看明细。":"";
   const feature=Object.keys(r.diff||{}).map(k=>k.split(".")[0]).find(k=>Object.hasOwn(behavior,k));
   return `<details class="sx-record" ${expanded.has(r.id)?"open":""} data-change="${r.id}"><summary><div><small>${when(r.at)} · ${families[r.kind]}</small><b>${esc(r.name)}</b></div><span class="sx-badge" data-state="${r.current&&r.read===true?"ok":r.current?"wait":"old"}">${badge}</span>${ic("chev")}</summary>
    <div class="sx-record-detail"><small class="sx-version">${/^[0-9a-f]{8}$/.test(r.versionTag)?"版本标记 · "+r.versionTag:"当前记录"}</small><div class="sx-diff">${settingDiff(r.diff,esc)}</div>
    ${r.rangeChanged?'<p>实验室范围发生变化。群名单与授权不会回填。</p>':""}
    <ol class="sx-stages">${[["网页保存","已保存",true],["网关读取",r.current&&r.read===true?when(r.readAt):r.current?(lab?"无单项回执":badge):"未沿用",r.current&&r.read===true],["实际触发",r.current&&r.labActivity?"本版有行为记录":lab?"暂无本版记录":"需核对具体消息",false],["平台回执","需从单条回复核对",false]].map(([a,b,on])=>`<li>${ic(on?"checkCircle":"clock")}<b>${a}</b><span>${b}</span></li>`).join("")}</ol>
    <p class="sx-subtle">${explanation}${activity}</p>
    ${r.excluded?'<p class="sx-caution">恢复时保留当前授权与手帐开关，不延长或重新开启旧安静时段。</p>':""}
    <div class="sx-buttons">${lab?`<a href="#/persona#conversation-lab${feature?"/"+feature:""}">查看设置 ${ic("chev")}</a>`:`<button type="button" data-change-open="${r.id}">查看${r.kind==="scene"?"本群":"成员"}设置 ${ic("chev")}</button>`}${r.canDraft?`<button type="button" class="btn" data-change-undo="${r.id}">${ic("refresh")}恢复为草稿</button>`:'<small>目前没有能安全回填的字段</small>'}</div>
   </div></details>`
  }).join("");
  if(ctx.focus&&ctx.focus===selected?.id){find('[data-change="'+selected.id+'"]')?.scrollIntoView?.({block:"start"});ctx.focus=""}
 }
 function lock(v){busy=v;for(const b of root.querySelectorAll(".sx-changes button"))b.disabled=v}
 async function refresh(){
  if(!check())return;
  const rev=++token;abort?.abort();abort=new AbortController();
  message("正在核对当前版本…");lock(true);
  try{
   const res=await rawReq("GET",api,undefined,abort.signal);
   if(!here()||token!==rev)return;
   if(res?.version!==1||!Array.isArray(res.rows))throw Error();
   remember();
   rows=res.rows.filter(r=>r&&Object.hasOwn(families,r.kind)&&validId(r.id));
   message(res.partial?"有些范围暂时无法核对，只展示当前可确认的记录。":explicit&&!rows.some(r=>r.id===id)?"指定记录暂时不可用，以下为当前可核对的记录。":"");
   draw()
  }catch(e){if(here()&&token===rev){list.replaceChildren();rows=[];message(e?.status===401?"请重新登录。":"暂时无法核对改动，请重试。")}}
  finally{if(here()&&token===rev)lock(false)}
 }
 async function restore(value,viewOnly=false){
  if(busy||!check()||!rows.some(x=>x.id===value&&(viewOnly||x.canDraft)))return;
  const n=++token;abort?.abort();abort=new AbortController();lock(true);
  try{
   const seen=rows.find(x=>x.id===value)?.seenVersion;
   if(!validId(seen))throw Error();
   const r=await rawReq("GET",api+(viewOnly?"?locate=":"?draft=")+value+"&seen="+seen,undefined,abort.signal);
   if(!check()||token!==n)return;
   const d=viewOnly?r?.location:r?.draft;
   if(!d||d.id!==value||!viewOnly&&(!d.patch||!Object.keys(d.patch).length))throw Error();
   const restore=viewOnly?undefined:d;
   message(viewOnly?"":"只生成草稿。核对后需手动保存。");
   if(d.kind==="scene"&&/^group:[a-f0-9]{32}$/.test(d.group)){
    ctx.openScene(d.group,root,{restore,onSaved:()=>{id="";explicit=false;expanded=null;list.replaceChildren();void refresh()}});
   }else if(d.kind==="social"&&/^[A-F0-9]{32}$/.test(d.group)&&/^[a-f0-9]{64}$/.test(d.person)){
    moveTo("#/social/"+d.group.toLowerCase(),{personId:d.person,restore,requirePick:true,fromChanges:true});
   }else if(!viewOnly&&d.kind==="lab")moveTo("#/persona#conversation-lab",{restore:d});
   else throw Error();
  }catch(e){
   if(here()&&n===token){
    rows=[];list.replaceChildren();message(e?.status===409?"原设置已变化或不在当前范围，请重新核对。":"暂时无法打开这次的改动，请重新核对。")
   }
  }finally{if(here()&&n===token)lock(false)}
 }
 function click(e){
  const item=e.target.closest("button");
  if(!item||busy||!here())return;
  if(item.hasAttribute("data-sx-read"))void refresh();
  if(item.dataset.filterKind&&item.dataset.filterKind!==scope){
   scope=item.dataset.filterKind;explicit=false;expanded=null;ctx.focus="";message("");draw()
  }
  if(item.dataset.changeUndo)void restore(item.dataset.changeUndo);
  if(item.dataset.changeOpen)void restore(item.dataset.changeOpen,true);
 }
 const update=()=>{if(!check()){remember();abort?.abort();token++;rows=[];list.replaceChildren();message("回到前台后重新读取。");lock(false)}else if(!busy)void refresh()};
 root.addEventListener("click",click);
 root.ownerDocument.addEventListener("visibilitychange",update);
 root.ownerDocument.defaultView?.addEventListener("online",update);
 await refresh();
 return ()=>{stop=true;token++;abort?.abort();root.removeEventListener("click",click);root.ownerDocument.removeEventListener("visibilitychange",update);root.ownerDocument.defaultView?.removeEventListener("online",update)}
}

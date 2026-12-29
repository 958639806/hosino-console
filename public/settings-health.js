// Read-only. No implicit gateway action, edit, test, audio preview or polling.
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const destinations=new Set([
  "/persona#humanlike","/persona#fun","/persona#humanlike/c2c","/persona#humanlike/c2cProactive",
  "/persona#conversation-lab","/persona#conversation-lab/groups","/persona#proactive",
  "/voice#tts","/voice#rules","/groups#overview","/sky/opinions","/social"
]);
const states={ready:"已开启",unknown:"待核对",blocked:"有阻碍",waiting:"等待中",attention:"需留意",off:"已关"};
const paths=[
  ["all","全部项目",()=>true],
  ["attention","优先处理",r=>["blocked","attention","unknown"].includes(r.state)],
  ["read","已回读",r=>r.read===true],
  ["trigger","有触发",r=>r.triggered===true],
  ["confirmed","有回执",r=>r.sent===true]
];
const at=t=>Number.isSafeInteger(t) && t>0 && t<253402270000000 ? new Date(t+28800000).toISOString().slice(5,19).replace("T"," "):"";
const time=t=>at(t)?'<time datetime="'+new Date(t).toISOString()+'">'+at(t)+'</time>':"";
const badge=(word,signal)=>'<em data-sh-flag="'+(signal===true?"yes":signal===false?"no":"empty")+'">'+esc(word)+'</em>';
const box=(label,word,signal)=>'<div><dt>'+label+'</dt><dd>'+badge(word,signal)+'</dd></div>';
const panelSize=12;
function stateOf(r) { return Object.hasOwn(states,r.state)?r.state:"unknown"; }
function item(r,id,opened) {
  const real=r.saved==="saved",preset=r.saved==="default";
  const name=esc(r.name),title=esc(r.title);
  const detail=Array.isArray(r.details)?r.details.filter(s=>typeof s==="string"):[];
  const read=r.read===true?"已读取":r.read===false?"版本未同步":"未确认";
  const run=r.triggered===true?r.kind==="heartbeat"?"已执行":"有记录":r.triggered===false?"未执行":"未确认";
  const link=destinations.has(r.link)?'<a href="#'+r.link+'">查看设置<span class="sh-vh"> '+name+' · '+title+'</span><span aria-hidden="true"> →</span></a>':"";
  const stamps=[
    [real?"设置保存":"",r.savedAt], ["网关读取",r.readAt],
    ["条件检查",r.checkedAt], [r.checkedAt===r.triggerAt?"":"行为记录",r.triggerAt]
  ].filter(([label,t])=>label && at(t)).map(([label,t])=>'<li>'+label+' '+time(t)+'</li>');
  if(real && Number.isSafeInteger(r.revision) && r.revision>0)stamps.unshift('<li>设置版本 '+r.revision+'</li>');
  const hb=r.kind==="heartbeat" && r.checkedAt ? '<dl class="sh-morefacts">'+
    box("搭话提示",r.hinted===true?"已带上":r.hinted===false?"未带上":"未确认",r.hinted)+
    box("提交 QQ",r.attempted===true?"已尝试":r.attempted===false?"未尝试":"未确认",r.attempted)+'</dl>':"";
  const state=stateOf(r);
  const label=state==="ready"?"条件可用":states[state];
  return '<details class="sh-record" data-sh-item="'+id+'" data-sh-state="'+state+'"'+(opened?' open':'')+'>'+
    '<summary><div class="sh-key"><div><b>'+title+'</b><small>'+name+'</small></div><span class="sh-status">'+label+'</span><i aria-hidden="true"></i></div>'+
    '<p>'+esc(r.note)+'</p><dl class="sh-strip">'+
      box("配置",real?"已保存":preset?"默认值":"未确认",real || (preset?false:null))+
      box("网关回读",read,r.read)+box("参与或触发",run,r.triggered)+
      box("QQ 发送",r.sent===true?"平台确认":r.sent===false?"未发出":"未确认",r.sent)+'</dl></summary>'+
    '<div class="sh-body">'+(stamps.length?'<ul>'+stamps.join("")+'</ul>':"")+hb+
    (r.read==null && r.state!=="off" && r.kind!=="scene"?'<p>没有当前版本的读取回执。行为记录只能说明发生过对应事件。</p>':"")+
    detail.map(s=>'<p>'+esc(s)+'</p>').join("")+link+'</div></details>';
}
function shell() {
  return '<section class="sh-center view" aria-labelledby="sh-title">'+
    '<header class="sh-head"><div><a href="#/persona">性格与对话</a><h1 id="sh-title">设置生效检查</h1><a class="sx-history-link" href="#/changes">查看改动记录和恢复草稿</a></div>'+
    '<button type="button" class="sh-button" data-sh-refresh>重新核对</button></header>'+
    '<p class="sh-guide">保存后，网关读到了吗？展开各项查看本次运行的记录。时间按 UTC+8 显示。</p>'+
    '<p data-sh-live role="status" aria-live="polite"></p><div data-sh-page></div></section>';
}
function validate(data) {
  if(data?.version!==1 || !Array.isArray(data.rows) || data.rows.length>2100 ||
     data.rows.some(r=>!r || typeof r.title!=="string" || !/^(?:group-[a-f0-9]{1,16}|all|private|groups)$/.test(r.scope)||
       typeof r.name!=="string" || typeof r.note!=="string"))throw Error("malformed");
}
export async function mount(host,ctx) {
  const {rawReq,alive=()=>true}=ctx;
  let dead=false,seq=0,snapshot=null,filter="all",scope="*",count=panelSize;
  const active=()=>!dead && alive() && host.contains(root);
  if(!alive())return ()=>{};
  host.innerHTML=shell();
  const root=host.querySelector(".sh-center"), live=root.querySelector("[data-sh-live]");
  const panel=root.querySelector("[data-sh-page]"), refresh=root.querySelector("[data-sh-refresh]");
  const doc=host.ownerDocument;
  function render({keep=0,focus=null}={}) {
    if(!snapshot || !active())return;
    const entries=snapshot.rows.map((row,id)=>({row,id}));
    const visible=entries.filter(({row})=>scope==="*" || row.scope===scope);
    const results=visible.filter(({row})=>paths.find(([key])=>key===filter)[2](row));
    const page=results.slice(0,count);
    const grouped=new Map(entries.map(({row})=>[row.scope,row.name]));
    const groups=[["*","所有范围"],...grouped].map(([id,label])=>'<option value="'+id+'"'+(scope===id?' selected':'')+'>'+esc(label)+'</option>').join("");
    const metrics=paths.map(([key,label,select])=>'<button type="button" data-sh-filter="'+key+'" aria-pressed="'+(filter===key)+'">'+
      '<span>'+label+'</span><b>'+visible.filter(({row})=>select(row)).length+'</b></button>').join("");
    const open=new Set(Array.from(panel.querySelectorAll("details[open]"),el=>el.dataset.shItem));
    const warns=Array.isArray(snapshot.issues)?snapshot.issues.filter(s=>typeof s==="string"):[];
    const cards=page.map(({row,id})=>item(row,id,open.has(String(id)))).join("");
    panel.innerHTML='<div class="sh-tools"><label>范围<select data-sh-scope>'+groups+'</select></label>'+
      '<span>'+(at(snapshot.gatewayStartedAt)?'网关启动 '+time(snapshot.gatewayStartedAt):'网关启动时间未确认')+'</span></div>'+
      '<div class="sh-metrics" role="group" aria-label="按检查结果筛选">'+metrics+'</div>'+
      (warns.length?'<div class="sh-warning" role="status">'+warns.map(x=>'<p>'+esc(x)+'</p>').join("")+'</div>':"")+
      '<header class="sh-list-head"><h2>'+paths.find(([key])=>key===filter)[1]+' <small>'+results.length+' 项</small></h2>'+
      '<button type="button" data-sh-explain aria-expanded="false" aria-controls="sh-help">怎么看</button></header>'+
      '<div id="sh-help" hidden><p>条件可用只说明已通过本页检查的开关与前置条件。网关回读要求看到当前设置版本的读取记录。</p>'+
      '<p>触发只统计本次网关启动后、晚于相关设置保存的证据。发送仅看同一轮 QQ 回执，平台确认不代表已读。未确认可能是没有回执或这项功能本身不发送消息。</p>'+
      '<p>一个项目可以同时符合多种筛选。切换范围只显示该范围对应的项目，全局开关仍然适用。</p></div>'+
      (cards?'<div class="sh-list">'+cards+'</div>':'<div class="sh-empty"><p>当前范围没有符合条件的项目。</p><button type="button" data-sh-clear>查看全部项目</button></div>')+
      (results.length>page.length?'<button type="button" class="sh-button sh-more" data-sh-more>再看 '+Math.min(panelSize,results.length-page.length)+' 项</button>':"");
    if(keep>0)panel.querySelectorAll(".sh-record summary")[keep]?.focus();
    else if(focus)panel.querySelector(focus)?.focus({preventScroll:true});
  }
  async function reload(reset=false) {
    if(!active())return;
    const ticket=++seq;
    snapshot=null;
    // Never retain checks from a previous login, gateway or revision while
    // a newer read is pending, even if the request then fails.
    panel.replaceChildren();live.textContent="正在核对已保存的设置和运行记录…";
    root.setAttribute("aria-busy","true");refresh.disabled=true;
    try {
      const data=await rawReq("GET","/api/settings/health");
      if(!active() || ticket!==seq)return;
      validate(data);
      snapshot=data;
      if(!data.rows.some(r=>r.scope===scope))scope="*";
      if(reset)filter="all";
      count=panelSize;
      live.textContent=at(data.at)?"上次核对 "+at(data.at):"已重新核对";
      render();
    } catch(error) {
      if(!active() || ticket!==seq)return;
      snapshot=null;panel.replaceChildren();
      live.textContent=error?.status===401?"登录已过期，重新登录后再核对。":"暂时无法核对，请稍后重试。";
    } finally {
      if(active() && ticket===seq) { root.removeAttribute("aria-busy"); refresh.disabled=false; }
    }
  }
  function onChange(e) {
    if(!active() || !e.target.matches("[data-sh-scope]") || !snapshot)return;
    scope=e.target.value;count=panelSize;render({focus:"[data-sh-scope]"});
  }
  function onClick(e) {
    const button=e.target.closest("button");
    if(!button || !active())return;
    if(button===refresh) {if(!refresh.disabled)void reload();return;}
    if(!snapshot)return;
    if(button.hasAttribute("data-sh-explain")) {
      const guide=panel.querySelector("#sh-help");
      guide.hidden=!guide.hidden;
      button.setAttribute("aria-expanded",String(!guide.hidden));
      return;
    }
    if(button.hasAttribute("data-sh-more")) {
      count+=panelSize;
      render({keep:count-panelSize});return;
    }
    if(button.hasAttribute("data-sh-clear")){scope="*";filter="all";}
    else if(paths.some(([key])=>key===button.dataset.shFilter))filter=button.dataset.shFilter;
    else return;
    count=panelSize;
    render({focus:'[data-sh-filter="'+filter+'"]'});
  }
  const onSave=()=>{if(active())void reload(true);};
  const dispose=()=>{
    if(dead)return;
    dead=true;seq++;snapshot=null;
    root.removeEventListener("click",onClick);root.removeEventListener("change",onChange);
    doc?.removeEventListener("xy-settings-saved",onSave);
  };
  root.addEventListener("click",onClick);root.addEventListener("change",onChange);
  doc?.addEventListener("xy-settings-saved",onSave);
  await reload();
  if(!active())dispose();
  return dispose;
}

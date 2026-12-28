import { mountConstellation } from "./memory-constellation.js?v=2026.12.28.2";
import { skyEdges } from "./sky-edges.js?v=2026.12.28.2";
import { ic } from "./icons.js?v=2026.12.28.2";

const symbols={memory:"记忆",opinion:"观点",diary:"小窝"};
const stages={forming:"初步印象",settled:"已形成",shifting:"在动摇",fading:"已淡化"};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=t=>Number.isFinite(t) && t>=0 && t<253402272000000?new Date(t+28800000).toISOString().slice(0,10).replaceAll("-","."):"日期未知";
const pretty=(t,short=false)=>short && date(t).length===10?date(t).slice(5):date(t);
const dot=k=>`<i class="ms-dot ms-${k}" aria-hidden="true"></i>`;
const phase=(item,paused)=>`<span class="ms-stage ms-${paused?"paused":esc(item.stage)}">${paused?"已暂停":esc(stages[item.stage])}</span>`;
const orbit=`<svg class="ms-orbit" viewBox="0 0 56 56" fill="none" aria-hidden="true"><g stroke="currentColor" stroke-width="1.5"><circle cx="28" cy="28" r="18" opacity=".45"/><ellipse cx="28" cy="28" rx="28" ry="9" transform="rotate(-35 28 28)"/></g><path fill="currentColor" d="M27 13q0 13-13 14 13 0 13 14 0-13 13-14-13-1-13-14M43 5q0 6-6 6 6 0 6 6 0-6 6-6-6 0-6-6"/><circle cx="42" cy="41" r="2.3" fill="currentColor"/></svg>`;
const timeline=(o,limit=12)=>`<ol class="ms-history">${o.evidence.slice(0,limit).map(e=>`<li><time>${pretty(e.at,true)}</time><i class="${e.stance===1?"ms-yes":"ms-no"}"></i><span>${esc(e.reason)}</span></li>`).join("")}</ol>`;
const linkToOpinion=id=>"#/sky/opinions/"+encodeURIComponent(id);
const indexTitle=n=>n.kind==="opinion"?n.opinion.summary:n.title;
const batch=24;
export function skySelection(nodes,{kind="all",query="",days=0,scope="",now=Date.now()}={}) {
  const q=query.trim().toLowerCase();
  return nodes.filter(n=>(kind==="all"||n.kind===kind) &&
    (!scope || (n.kind==="memory" && [n.subject,n.group,n.visibility].includes(scope))) &&
    (!days || (Number.isFinite(n.at) && n.at<=now && n.at>=now-days*86400000)) &&
    (!q || [n.title,n.text,n.source,n.topic,...Object.values(n.topicLabels||{})].some(s=>String(s||"").toLowerCase().includes(q))));
}
export function skySources(nodes) {
  const options=new Map([["","全部人物与来源"],["private","私聊"],["group","群聊"]]);
  for (const n of nodes) {
    if (n.kind!=="memory") continue;
    if (n.subjectType==="person" && !n.inferred && /^[0-9a-f]{20}$/.test(n.subject))
      options.set(n.subject,"人物 · "+(n.personName || n.source));
    if (/^[0-9a-f]{20}$/.test(n.group)) options.set(n.group,"群 · "+n.groupName);
  }
  const counts=new Map();
  for (const label of options.values()) counts.set(label,(counts.get(label)||0)+1);
  return [...options].map(([id,label])=>[id,counts.get(label)>1?label+" · "+id.slice(0,4):label]);
}
function mountMap(host,data,{sub,draft={},searchLibrary}) {
  const {nodes,unavailable=[]}=data;
  let map,shown=[],edges=[],all=[];
  let {selected,page=0,kind="all",days=0,scope="",query="",open=false}=draft;
  const sources=skySources(nodes);
  if (scope && !sources.some(([id])=>scope===id)) sources.push([scope,draft.label||"上次选择的来源"]);
  const longCount=nodes.filter(n=>n.kind==="memory").length;
  const coverage=unavailable.includes("memory")?"长期记忆暂不可读":`已载入 ${longCount} 条长期记忆`;
  const libraryButton=()=>`<button type="button" class="ms-library" data-library>${query.trim()?"带关键词去记忆库":"去记忆库搜索"} ${ic("chev")}</button>`;
  function remember() {
    const label=sources.find(([id])=>scope===id)?.[1];
    Object.assign(draft,{kind,days,query,scope,label,selected,page,open});
  }
  const q=s=>host.querySelector(s);
  const first=sub?.split("/")[1];
  if (!selected && first && nodes.some(n=>n.id===first)) selected=first;
  const unavailableText=unavailable.length?`<div class="ms-notice">${unavailable.map(k=>symbols[k]).join("、")}暂时无法读取。已显示其他可用记录。<button data-reload>重试</button></div>`:"";
  host.innerHTML=`${unavailableText}<div class="ms-tools">
    <div class="ms-filters" role="group" aria-label="星星类型">${["all",...Object.keys(symbols)].map(k=>`<button data-kind="${k}" aria-pressed="${k==="all"}">${k==="all"?"全部":dot(k)+symbols[k]}<small>${k==="all"?nodes.length:nodes.filter(n=>n.kind===k).length}</small></button>`).join("")}</div>
    <div class="ms-find"><label>${ic("search")}<input type="search" placeholder="搜话题、朋友或内容" aria-label="搜索星空" aria-describedby="ms-coverage" maxlength="80" autocomplete="off" spellcheck="false"></label>
    <select data-days aria-label="按时间筛选"><option value="0">全部时间</option><option value="7">近 7 天</option><option value="30">近 30 天</option><option value="90">近 90 天</option></select>
    <select data-source aria-label="按人物或来源筛选长期记忆">${sources.map(([id,label])=>`<option value="${esc(id)}">${esc(label)}</option>`).join("")}</select></div>
    <div class="ms-coverage"><span id="ms-coverage"><strong>仅搜当前星图</strong> · ${coverage}</span>${libraryButton()}</div></div>
    <section class="ms-space"><div class="ms-cosmos"><div class="ms-canvas"></div><div class="ms-pager"></div></div>
      <aside class="ms-info" aria-live="polite" aria-label="星星详情"></aside></section>
    <div class="ms-line"><h2>星图索引</h2><span data-stats></span><button class="ms-subtle" data-expand></button></div>
    <div class="ms-index"></div><footer class="ms-about">${data.limited || !data.ordered?"星图只展示本次读到的部分记录。":"这里只显示有内容的记录。"}连线表示话题或来源相同，不代表因果关系。小窝最多展示 30 篇日记，不含手写留言。<a href="#/memory#people">浏览记忆库 ↗</a></footer>`;
  const canvas=q(".ms-canvas"), info=q(".ms-info"), pager=q(".ms-pager"), index=q(".ms-index");
  function detail() {
    const n=shown.find(x=>x.id===selected);
    if (!n) {
      const failed=unavailable.includes("memory") && (scope || kind==="memory" || kind==="all");
      const hint=failed?"长期记忆还没读到，可以稍后重试。":scope && !["all","memory"].includes(kind)?"人物和来源只用于长期记忆。":"可以换个关键词，或到记忆库搜索全部长期记忆。";
      info.innerHTML=`<div class="ms-empty">${orbit}<h2>${failed?"部分记忆暂时无法读取":nodes.length?"当前星图里没找到":"还没有点亮的星星"}</h2><p>${hint}</p>${nodes.length?'<button data-reset>清除筛选</button>':unavailable.length?'<button data-reload>重新读取</button>':'<a href="#/nook">去小窝 ↗</a>'}${libraryButton()}</div>`;
      return;
    }
    const links=edges.filter(e=>e.from===n.id||e.to===n.id);
    const title=n.kind==="memory"?n.topic:n.title;
    info.innerHTML=`<div class="ms-origin">${dot(n.kind)}${symbols[n.kind]}<time>${pretty(n.at)}</time></div>
      <h2>${esc(title)} ${n.opinion?phase(n.opinion,n.paused):""}</h2>
      <div class="ms-text">${esc(n.text)}</div><p class="ms-source">${esc(n.source)}</p>
      ${n.opinion?timeline(n.opinion,2)+`<a class="ms-follow" href="${linkToOpinion(n.opinion.id)}">查看观点变化 ${ic("chev")}</a>`:n.kind==="diary"?'<a class="ms-follow" href="#/nook">打开小窝 ↗</a>':""}
      <div class="ms-rel"><h3>和它相连的星星</h3>${links.map(e=>{
        const to=shown.find(m=>m.id===(e.from===n.id?e.to:e.from));
        return `<button data-go="${esc(to.id)}">${dot(to.kind)}<span>${esc(to.title)}<small>${esc(e.reason)}</small></span>${ic("chev")}</button>`;
      }).join("")||'<p>这一页暂时没有相同话题或来源的记录。</p>'}</div>`;
  }
  function catalog() {
    const toggle=q("[data-expand]");
    toggle.hidden=all.length<=6;
    toggle.textContent=open?"收起":"展开全部 "+all.length+" 条";
    index.innerHTML=all.slice(0,open?all.length:6).map(n=>`<button data-index="${esc(n.id)}" aria-pressed="${n.id===selected}">${dot(n.kind)}<span>${esc(indexTitle(n))}<small>${esc(n.source)} · ${pretty(n.at,true)}</small></span>${ic("chev")}</button>`).join("");
  }
  function choose(id) {
    if (!shown.some(n=>n.id===id)) return;
    selected=id;map?.select(id);detail();remember();
    for (const b of index.querySelectorAll("[data-index]")) b.setAttribute("aria-pressed",String(b.dataset.index===id));
  }
  function render(focusId) {
    all=skySelection(nodes,{kind,query,days,scope});
    const pos=all.findIndex(n=>n.id===focusId);
    if (pos!==-1) page=Math.floor(pos/batch);
    const pages=Math.ceil(all.length/batch);
    page=Math.max(0,Math.min(page,pages-1));
    shown=all.slice(page*batch,(page+1)*batch);
    selected=pos!==-1?focusId:shown.find(n=>n.kind==="opinion")?.id||shown[0]?.id;
    edges=skyEdges(shown);
    map?.destroy();
    map=mountConstellation(canvas,{nodes:shown,edges,selected,onSelect:choose});
    const count=all.length?`${page*batch+1}–${page*batch+shown.length} / ${all.length}`:"0";
    pager.innerHTML=`<span>${shown.length?"点亮一颗星，查看回忆":"暂无记录"}</span>${pages>1?`<button data-pg="-1" aria-label="上一页" ${page===0?"disabled":""}>‹</button><b>${count}</b><button data-pg="1" aria-label="下一页" ${page+1>=pages?"disabled":""}>›</button>`:`<b>${shown.length} 颗星 · ${edges.length} 条连线</b>`}`;
    q("[data-stats]").textContent=all.length+" 条";
    for (const b of host.querySelectorAll("[data-kind]")) b.setAttribute("aria-pressed",String(kind===b.dataset.kind));
    q(".ms-space").classList.toggle("ms-no-hits",!all.length);
    q(".ms-coverage [data-library]").firstChild.textContent=query.trim()?"带关键词去记忆库 ":"去记忆库搜索 ";
    detail();catalog();remember();
  }
  function filter(){open=false;page=0;render();}
  const input=q("input"), select=q("[data-days]"), source=q("[data-source]");
  const selectItem=(el,value)=>{
    const item=[...el.querySelectorAll("option")].find(o=>o.value===value);
    if(item)item.selected=true;
  };
  input.value=query;selectItem(select,String(days));selectItem(source,scope);
  input.oninput=()=>{query=input.value;filter();};
  select.onchange=()=>{days=Number(select.value);filter();};
  source.onchange=()=>{scope=source.value;filter();};
  host.onclick=e=>{
    const b=e.target.closest("button");
    if (!b || b.disabled) return;
    const d=b.dataset;
    if (d.kind) {kind=d.kind;filter();}
    else if (d.pg) {page+=Number(d.pg);render();}
    else if (d.go) {choose(d.go); info.querySelector("h2")?.scrollIntoView?.({block:"nearest"});}
    else if (d.index) {
      if (shown.some(n=>n.id===d.index)) choose(d.index); else render(d.index);
      info.scrollIntoView?.({block:"nearest"});
    } else if (d.expand!=null) {open=!open;catalog();remember();}
    else if (d.library!=null) {
      if (searchLibrary) searchLibrary({query,days,scope,sources});
      else location.hash="#/memory#search";
    }
    else if (d.reset!=null) {query=input.value="";scope="";selectItem(source,scope);days=0;selectItem(select,"0");kind="all";filter();}
  };
  render(selected);
  return ()=>{map?.destroy();host.onclick=null;};
}

function story(item,paused) {
  return `<article class="ms-story"><div class="ms-origin">${dot("opinion")}${esc(item.label)}${phase(item,paused)}<time>${pretty(item.at)}</time></div>
    <h2>${esc(item.summary)}</h2><p>${esc(item.reason)}</p>
    <div class="ms-line"><h3>变化记录</h3><span>${item.days} 个有记录的日子</span></div>${timeline(item)}
    <a class="ms-follow" href="#/sky/star/opinion-${esc(item.id)}">在星空里看 ${ic("chev")}</a></article>`;
}
function mountOpinions(host,initial,{sub,request,toast,confirmDialog}) {
  let data=initial,active=sub?.split("/")[1]||initial.items[0]?.id||initial.topics[0]?.id,busy=false,disposed=false;
  function render(){
    const {items,topics,paused,enabled,privateEnabled,installed,lab}=data;
    const selected=topics.find(o=>o.id===active) || topics[0];active=selected.id;
    const item=items.find(o=>o.id===active), off=paused.includes(active);
    const ordered=[...items,...topics.filter(t=>!items.some(o=>o.id===t.id))];
    const why={optOut:"主人已退出私聊实验，本次设置不会恢复追踪或引用。",excluded:"主人私聊的例外规则阻止了观点积累与引用。",unknown:"暂时无法核实主人私聊的生效范围，请稍后刷新。",topics:"全部话题都已暂停，可在下方恢复需要的话题。"};
    const warning=why[data.reason]||(!installed?"网关还没安装观点模块，设置可以先保存。":!privateEnabled?"私聊拟人尚未开启。":!lab?"拟人化实验室的主人私聊尚未启用，或没有可用行为。":"");
    const destination=(data.reason==="topics"||!installed)?"":data.reason==="private"||data.reason==="excluded"||!privateEnabled?"humanlike":"conversation-lab";
    const follow=destination?` <a href="#/persona#${destination}">${destination==="humanlike"?"查看拟人化":"查看实验室"} ↗</a>`:"";
    host.innerHTML=`<section class="ms-pref"><div><div class="ms-origin">${dot("opinion")}主人 QQ 私聊</div><h2>让星野慢慢形成自己的喜好</h2>
      <p>只看她成功发出的明确表态。同一天只记一次，不同日子说过两次相同的看法，才会在聊天时参考。</p></div>
      <button data-enable role="switch" aria-checked="${enabled}" aria-label="启用独立观点">${!enabled?"已关闭":data.reason==="unknown"?"已开 · 待核实":warning?"已开 · 未生效":"已开启"}<i></i></button></section>
      ${warning?`<div class="ms-notice">${warning}${follow}</div>`:""}
      <div class="ms-line"><h2>她的看法</h2><span>${items.length} / ${topics.length} 个话题有记录</span></div>
      <div class="ms-book"><div class="ms-topics" role="group" aria-label="选择话题">${ordered.map(o=>`<button data-topic="${esc(o.id)}" aria-pressed="${active===o.id}"><span>${esc(o.label)}</span><small>${paused.includes(o.id)?"已暂停":stages[o.stage]||"暂无表态"}</small></button>`).join("")}</div>
      <div class="ms-paper">${item?story(item,off):`<div class="ms-empty">${orbit}<h2>关于${esc(selected.label)}，还没留下看法</h2><p>${off?"这个话题已暂停。":enabled&&data.reason==="unknown"?"积累条件待核实，可稍后刷新。":enabled&&warning?"当前暂不能积累新看法。":enabled?"可以在 QQ 私聊里问她喜不喜欢"+esc(selected.label)+"。":"开启后，从下一次私聊慢慢积累。"}</p></div>`}
      <div class="ms-actions"><button data-pause>${off?"恢复这个话题":"暂停这个话题"}</button>${item?'<button data-forget>忘记这条观点</button>':""}</div></div></div>
      <details class="ms-notes"><summary>观点会怎么改变？</summary><p>她表达相反看法后，旧观点会先停止影响回复。另一天再次表达相同的新看法，才会转向。重复系统刚提示的偏好不会续期。30 天没有新表态就淡化，90 天前的记录不再展示。</p><p>这里只保留话题、倾向、原因类别、日期和去重标记。不会把你的偏好或群聊当作她的观点。暂停会保留已有记录，忘记会让这个话题从头开始，原始聊天和记忆库不受影响。</p></details>`;
    const tab=host.querySelector("[data-topic][aria-pressed=true]"), group=host.querySelector(".ms-topics");
    if (tab && group.scrollWidth>group.clientWidth) {
      group.scrollLeft=tab.getBoundingClientRect().left-group.getBoundingClientRect().left-(group.clientWidth-tab.offsetWidth)/2;
    }
  }
  host.onclick=async e=>{
    const b=e.target.closest("button"); if (!b || busy || disposed) return;
    const d=b.dataset;
    if (d.topic) {active=d.topic;render();host.querySelector("[aria-pressed=true]")?.focus({preventScroll:true});return;}
    const label=data.topics.find(t=>t.id===active)?.label;
    const paused=data.paused.includes(active);
    let change,title,body,ok;
    if (d.enable!=null) {
      change={action:"enable",enabled:!data.enabled};
      title=data.enabled?"关闭独立观点？":"开启独立观点？";
      body=data.enabled?"停止收集和引用，已有记录会保留。":"只用于主人 QQ 私聊。根据星野自己成功发出的回复记录偏好变化，不保存聊天原文。";
      ok=data.enabled?"关闭":"开启";
    } else if (d.pause!=null) {
      change={action:"pause",id:active,paused:!paused};
      title=(paused?"恢复":"暂停")+"「"+label+"」？";
      body=paused?"总开关打开时，这个话题可继续积累和使用观点。":"暂时不记录或引用这个话题，已有记录会保留。"; ok=paused?"恢复":"暂停";
    } else if (d.forget!=null) {
      change={action:"forget",id:active};
      title="忘记关于「"+label+"」的看法？";body="这条观点和变化记录会立即失效，无法恢复。聊天记录和记忆库不变。";ok="忘记";
    } else return;
    busy=true;
    try {
      if (!await confirmDialog({title,body,ok,danger:change.action==="forget"}) || disposed || !host.isConnected) return;
      b.disabled=true;
      data=await request("POST","/api/fun/opinions/set",{...change,revision:data.revision,confirm:true});
      if (disposed) return;
      render();toast(change.action==="forget"?"已忘记这条观点":data.enabled&&data.reason?"已保存，请核对生效条件":"设置已保存");
    } catch (error) {
      if (disposed || error.status===401) return;
      if (error.status===409) {
        try {data=await request("GET","/api/fun/opinions");if(!disposed)render();}
        catch { if(!disposed) toast("更新失败，请刷新后再试");return; }
        if (!disposed) toast("设置已变化，已重新读取。请核对后再操作");
      } else toast(error.message||"保存失败，请重试");
    } finally {busy=false;b.disabled=false;}
  };
  render();
  return ()=>{disposed=true;host.onclick=null;};
}

export async function mountMemorySky(v,ctx) {
  const opinions=ctx.sub?.split("/")[0]==="opinions";
  v.innerHTML=`<div class="view ms-view"><header class="ms-header"><a href="#/hoshino" class="ms-back" aria-label="返回星野">${ic("back")}</a>
    <div class="ms-brand">${orbit}<h1>星野的记忆</h1></div>
    <nav aria-label="记忆视图"><a href="#/sky" ${!opinions?'aria-current="page"':""}>记忆星空</a><a href="#/sky/opinions" ${opinions?'aria-current="page"':""}>独立观点</a></nav>
    <button data-reload aria-label="刷新" title="刷新">${ic("refresh")}</button></header><div class="ms-host"></div></div>`;
  const host=v.querySelector(".ms-host");
  let seq=0, dispose, ended=false;
  async function load() {
    const n=++seq;
    dispose?.(); dispose=null;
    host.innerHTML='<div class="ms-loading" role="status">'+orbit+'正在整理回忆…</div>';
    try {
      const data=await ctx.request("GET",opinions?"/api/fun/opinions":"/api/memory/sky");
      if (ended || n!==seq || !host.isConnected) return;
      dispose=(opinions?mountOpinions:mountMap)(host,data,ctx);
    } catch(error) {
      if (ended || n!==seq || error.status===401) return;
      host.innerHTML=`<div class="ms-loading" role="alert">${opinions?"观点":"记忆"}暂时无法读取<button data-reload>重新加载</button></div>`;
    }
  }
  const click=e=>{if(e.target.closest("[data-reload]")) load();};
  v.addEventListener("click",click);
  v._releaseSky=()=>{ended=true;dispose?.();v.removeEventListener("click",click);delete v._resumeSky;delete v._releaseSky;};
  v._resumeSky=load;
  await load();
}

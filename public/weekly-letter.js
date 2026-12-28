import { ic } from "./icons.js?v=2026.12.28.2";
import { pixel } from "./nook-pixels.js?v=2026.12.28.2";

const api="/api/nook/letters";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const shift=(week,n)=>new Date(Date.parse(week+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
const smallDay=date=>`${+date.slice(5,7)}月${+date.slice(8)}日`;
const dayLabel=date=>`周${"日一二三四五六"[new Date(date+"T00:00:00Z").getUTCDay()]} · ${smallDay(date)}`;
const route=week=>"#/nook/letters/"+week;
const kinds={
  diary:{label:"日记",icon:"read",open:"翻回日记",hint:"只取小窝日记的正文，不带手写纸条。",empty:"这一周还没有日记。",link:"#/nook",action:"回小窝看看"},
  photo:{label:"收藏照",icon:"heart",open:"查看原照",hint:"按拍摄日期归入这一周，只列出已收藏的照片。",empty:"这一周没有收藏的照片。",link:"#/companion/album",action:"去相册收藏"},
  opinion:{label:"新观点",icon:"streak",open:"查看观点变化",hint:"只列出这周明确下来的观点，不摘录聊天原文。",empty:"这一周还没有新形成的观点。",link:"#/sky/opinions",action:"看看独立观点"},
};
const target=item=>item.kind==="diary" ? "#/nook/diary/"+item.date :
  (item.kind==="photo" ? "#/companion/album/" : "#/sky/opinions/")+encodeURIComponent(item.id);
const photo=(item,small=false)=>`<img decoding="async" loading="lazy" alt="${small?"":esc(item.title)}" src="/api/companion/photo/${encodeURIComponent(item.id)}">`;
const dates=week=>{
  const end=shift(week,6);
  return smallDay(week)+" — "+(week.slice(0,4)===end.slice(0,4)?"":end.slice(0,4)+"年")+smallDay(end);
};
const stamp = `<span class="wl-stamp" aria-hidden="true">${pixel("pet")}<i>星野小窝</i></span>`;

function header(data) {
  const {week,current,archive}=data;
  const older=shift(week,-7), newer=shift(week,7), thisWeek=week===current;
  const step=(next,disabled,title,icon)=>`<a ${disabled?'aria-disabled="true"':`href="${route(next)}"`} aria-label="${title}">${ic(icon)}</a>`;
  return `<header class="wl-top">
    <a href="#/nook" aria-label="返回小窝">${ic("back")}</a>
    <h1>${pixel("note")}每周来信</h1>
    <span>${ic("lock")}仅主人可见</span>
  </header>
  <nav class="wl-calendar" aria-label="按周翻阅">
    <div>${step(older,older<"1970-01-05","上一周","back")}
      <div><small>${week.slice(0,4)} 年 · ${thisWeek?"本周":"周一至周日"}</small><b>${dates(week)}</b></div>
      ${step(newer,thisWeek,"下一周","chev")}
    </div>
    <div>${thisWeek?"":`<a href="#/nook/letters">回本周</a>`}
      <label>${ic("book")}信箱 · ${archive.length} 封${archive.length?ic("chev"):""}
        <select aria-label="打开已保存的来信" ${archive.length?"":"disabled"}>
          <option value="">已保存的来信</option>
          ${archive.map(key=>`<option value="${key}">${key.slice(0,4)} 年 ${dates(key)}${key===week?"（正在看）":""}</option>`).join("")}
        </select>
      </label>
    </div>
  </nav>`;
}

function letter(data, selected, editing) {
  const items=data.items.filter(x=>selected.has(x.ref));
  const body=items.map(x=>`<section class="wl-excerpt">
    <div><time datetime="${x.date}">${dayLabel(x.date)}</time>
      <a href="${target(x)}" aria-label="${kinds[x.kind].open}，${esc(x.title)}">${kinds[x.kind].open}${ic("chev")}</a></div>
    ${x.kind==="photo" ? `<a class="wl-print" href="${target(x)}">${photo(x)}<span>${esc(x.title)}</span></a>` :
      `<p>${x.kind==="diary"?esc(x.text):`有个想法，这回定下来了。${esc(x.title)}。`}</p>`}
  </section>`).join("");
  const greeting=items.length===1 ? "这一周，我想把这一刻留给你。" : "翻着这一周的日子，有几件小事想留给你。";
  return `<div class="wl-letterhead"><div><small>${editing?"信纸预览":"小窝来信"}　${data.week.replaceAll("-",".")}</small>
    <h2>见字如面，</h2></div>${stamp}</div>
    ${body?`<p class="wl-greeting">${greeting}</p>${body}`:
      `<div class="wl-blank">${pixel("note")}<b>${editing?"这张信纸，等你来填。":"这封信的原件已不可见。"}</b>
      <span>${editing?"勾选一项，就能看到它写进信里的样子。":"信箱没有另存原文或照片。"}</span></div>`}
    <div class="wl-sign">${items.length?"下周见。":""}<b>星野 ${pixel("heart")}</b></div>`;
}

function choose(data, tab, selected) {
  const list=data.items.filter(x=>x.kind===tab), meta=kinds[tab];
  return `<div class="wl-tabs" role="group" aria-label="选择来源">
    ${Object.entries(kinds).map(([id,v])=>`<button type="button" data-category="${id}" aria-pressed="${id===tab}">${v.label}<span>${data.unavailable.includes(id)?"—":data.items.filter(x=>x.kind===id).length}</span></button>`).join("")}
    </div>
    <p class="wl-hint">${meta.hint}</p>
    <div class="wl-items">
      ${list.map(x=>`<label><input type="checkbox" value="${x.ref}" ${selected.has(x.ref)?"checked":""}>
        ${tab==="photo"?photo(x,true):""}<span><small>${dayLabel(x.date)}</small>
        <b>${esc(x.title)}</b>${tab==="diary"?`<span>${esc(x.text)}</span>`:""}</span></label>`).join("") ||
        `<div class="wl-nothing">${pixel(meta.icon)}${data.unavailable.includes(tab)?
          `暂时没读到${meta.label}。<button data-wl="reload">重新读取</button>`:
          `${meta.empty}<a href="${meta.link}">${meta.action}${ic("chev")}</a>`}</div>`}
    </div>`;
}

function sidebar(data, editing) {
  const saved=data.savedAt!=null;
  const changeDisabled=saved && data.unavailable.length;
  const opened=saved?new Date(data.savedAt+28800000).toISOString().slice(0,16).replace("T"," ").replaceAll("-","."):"";
  const unavailable=data.unavailable.map(k=>kinds[k].label).join("、");
  return `<section class="wl-box nk-panel">
    <div class="wl-box-title"><h2>${pixel(editing?"read":"note")}${editing?"挑选这一周的片段":"已收进信箱"}</h2>
    ${editing?'<span data-count aria-live="polite"></span>':`<span>${data.selected.length} 项可读</span>`}</div>
    ${!editing?`<p class="wl-hint">${opened} 保存 · 北京时间</p>`:""}
    ${unavailable?`<p class="wl-alert" role="status">${unavailable}暂时读不到。${saved?"核对前暂不能修改。":""}<button data-wl="reload">重新读取</button></p>`:""}
    ${data.missing?`<p class="wl-alert" role="status">${data.missing} 项原件已变化或暂时不可见，信中已隐藏。${editing?"保存后只保留当前勾选。":""}</p>`:""}
    ${editing?'<div data-picker></div>':""}
    <div class="wl-actions">
      ${editing?`<button data-wl="preview">预览来信</button><button class="wl-primary" data-wl="save" disabled>${saved?"保存修改":"收进信箱"}</button>`:
      `<button data-wl="remove">${ic("trash")}移除</button><button class="wl-primary" data-wl="edit" ${changeDisabled?"disabled":""}>${ic("pencil")}重新选材</button>`}
    </div>
    ${editing && saved?'<button class="wl-cancel" data-wl="cancel">放弃修改，回到来信</button>':""}
    <p class="wl-error" role="alert"></p>
    </section>
    <div class="wl-fine"><p>${ic("lock")}只保存勾选记录。原件变动、删除或取消收藏后，重开来信将隐藏对应内容。</p>
    <p>${ic("sparkle")}不摘录聊天，不调用模型，不对外发送。</p></div>`;
}

export async function mountWeeklyLetter(view,{request,confirm,toast,sub}) {
  const doc=view.ownerDocument, win=doc.defaultView, q=sel=>view.querySelector(sel);
  doc.title="每周来信 · 星野的小窝";
  let week=sub==="letters"?"":sub.slice("letters/".length);
  let data, tab="diary", editing=false, selected=new Set(), draft, busy=false, stopped=false, paused=false, epoch=0;
  const live=token=>token===epoch && !stopped && !paused && view.isConnected;
  const isDirty=()=>!!q("[data-letter-dirty]");
  const draftChanged=()=>data && (selected.size!==data.selected.length || data.selected.some(ref=>!selected.has(ref)));
  function renderLetter() {
    q(".wl-paper").innerHTML=letter(data,selected,editing);
    if (!editing) return;
    const dirty=draftChanged();
    q(".wl").toggleAttribute("data-letter-dirty",dirty);
    q("[data-count]").textContent=`已选 ${selected.size} / ${data.limit}`;
    q('[data-wl="save"]').disabled=!selected.size || !dirty || (data.savedAt!=null && data.unavailable.length>0);
    q('[data-wl="preview"]').disabled=!selected.size;
  }
  function render(next,edit=false,keep) {
    data=next;
    week=next.week;
    editing=edit || next.savedAt==null;
    selected=new Set(next.selected);
    if (keep?.revision===data.revision && editing) {
      selected=new Set(next.items.filter(x=>keep.selected.has(x.ref)).map(x=>x.ref));
      if (selected.size<keep.selected.size) toast("部分原件有变化，请重新勾选。");
    }
    if (!keep) tab=Object.keys(kinds).find(k=>next.items.some(x=>x.kind===k)) || "diary";
    view.innerHTML=`<div class="view nk wl">${header(data)}
      <div class="wl-layout"><aside>${sidebar(data,editing)}</aside>
      <div class="wl-desk"><article tabindex="-1" aria-label="${editing?"信纸预览":"已保存的来信"}" class="wl-paper nk-panel"></article>
      ${editing?'<button class="wl-return" data-wl="picker">返回选材</button>':""}</div></div></div>`;
    if (editing) q("[data-picker]").innerHTML=choose(data,tab,selected);
    renderLetter();
  }
  const waiting=()=>{ view.innerHTML='<div class="nk-load" role="status">正在打开信箱…</div>'; };
  async function read(edit=false,keep) {
    if (stopped || paused) return;
    const token=++epoch;
    busy=true; waiting();
    const query=new URLSearchParams();
    if (week) query.set("week",week);
    if (edit) query.set("edit","1");
    try {
      const next=await request("GET",api+(query.size?"?"+query:""));
      if (live(token)) render(next,edit,keep);
    } catch (e) {
      if (live(token)) {
        data=null;
        view.innerHTML=`<div class="nk-load" role="alert">${pixel("note")}<b>信箱暂时打不开</b>
          <span>${esc(e.message)}</span><button data-wl="reload" class="btn">再试一次</button><a class="btn" href="#/nook/letters">回本周</a><a href="#/nook">回小窝</a></div>`;
      }
    } finally { if (token===epoch) busy=false; }
  }
  async function write(remove) {
    if (busy || !data) return;
    const token=epoch;
    if (remove && !await confirm({title:"从信箱移除这封信？",body:"会清除这周的勾选记录。日记、照片和观点都会保留。",danger:true,ok:"移除来信"})) return;
    if (!live(token) || busy) return;
    busy=true;
    const host=q(".wl");
    host.inert=true; host.setAttribute("aria-busy","true");
    try {
      const action=remove ? {action:"remove",confirm:true} : {action:"save",refs:[...selected]};
      const result=await request("POST",api,{week,revision:data.revision,...action});
      if (!live(token)) return;
      toast(remove?"已从信箱移除，原件还在。":"这封信已收好。");
      if (remove) { await read(); return; }
      render(result);
      q(".wl-paper").focus({preventScroll:true});
      q(".wl").scrollIntoView({block:"start"});
    } catch (e) {
      if (!live(token)) return;
      if (e.status===409 || e.status===403) {
        toast(e.message);
        await read(editing,{revision:data.revision,selected});
      } else {
        const alert=q(".wl-error");
        alert.textContent=e.message || "没能确认保存结果，请重新打开核对。";
        alert.scrollIntoView({block:"nearest"});
      }
    } finally {
      if (token===epoch) { busy=false; host.inert=false; host.removeAttribute("aria-busy"); }
    }
  }
  function click(event) {
    const b=event.target.closest("button");
    if (!b || b.disabled || busy || stopped || paused) return;
    const act=b.dataset.wl;
    if (act==="reload") return void read(editing,data?{revision:data.revision,selected}:undefined);
    if (!data) return;
    if (b.dataset.category) {
      tab=b.dataset.category;
      q("[data-picker]").innerHTML=choose(data,tab,selected);
      q(`[data-category="${tab}"]`).focus({preventScroll:true});
    }
    if (act==="preview" || act==="picker") {
      const node=act==="preview"?q(".wl-paper"):q(".wl-box");
      node.tabIndex=-1; node.focus({preventScroll:true}); node.scrollIntoView({block:"start"});
    }
    if (act==="edit") void read(true);
    if (act==="cancel") void read();
    if (act==="save" || act==="remove") void write(act==="remove");
  }
  function change(event) {
    if (!data || busy || stopped || paused) return;
    const input=event.target;
    if (input.matches(".wl-calendar select")) {
      const key=input.value; input.value="";
      if (key && key!==week) win.location.hash=route(key);
    } else if (input.matches(".wl-items input")) {
      if (input.checked && selected.size>=data.limit) {
        input.checked=false; toast(`每封信最多选 ${data.limit} 项。`); return;
      }
      if (input.checked) selected.add(input.value); else selected.delete(input.value);
      renderLetter();
    }
  }
  function imageError(event) {
    const image=event.target;
    if (!image.matches?.(".wl img")) return;
    image.alt="原照暂不可见"; image.classList.add("wl-unreadable");
  }
  // Keep at most ephemeral fingerprints across a hidden tab or re-login.
  // Do not restore stale photos or text from a detached DOM.
  function conceal() {
    ++epoch;
    if (data && editing) draft={revision:data.revision,selected};
    data=null; selected=new Set(); busy=false; waiting();
  }
  function reveal() {
    if (paused || stopped || doc.hidden || !view.isConnected) return;
    const keep=draft; draft=null; void read(!!keep,keep);
  }
  function visibility() { if (doc.hidden) conceal(); else reveal(); }
  function beforeUnload(event) { if (isDirty()) { event.preventDefault(); event.returnValue=true; } }
  view._pauseNook=()=>{ paused=true; conceal(); };
  view._resumeNook=()=>{ paused=false; reveal(); };
  view._releaseNook=()=>{
    stopped=true; ++epoch; data=null; draft=null; selected.clear();
    view.removeEventListener("click",click);
    view.removeEventListener("change",change);
    view.removeEventListener("error",imageError,true);
    doc.removeEventListener("visibilitychange",visibility);
    win.removeEventListener("beforeunload",beforeUnload);
    delete view._pauseNook; delete view._resumeNook; delete view._releaseNook;
  };
  view.addEventListener("click",click);
  view.addEventListener("change",change);
  view.addEventListener("error",imageError,true);
  doc.addEventListener("visibilitychange",visibility);
  win.addEventListener("beforeunload",beforeUnload);
  if (doc.hidden) waiting(); else await read();
}

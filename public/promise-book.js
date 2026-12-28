import { ic } from "./icons.js?v=2026.12.28.2";
import { pixel } from "./nook-pixels.js?v=2026.12.28.2";
import { reminderRecovery } from "./promise-summary.js?v=2026.12.28.2";

const api = "/api/nook/promises";
const MIN=60_000, DAY=86_400_000, OFFSET=480*MIN;
const esc = s => String(s ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const day = ms => new Date(ms+OFFSET).toISOString().slice(0,10);
const local = ms => new Date(ms+OFFSET).toISOString().slice(0,16);
const short = when => `${+when.slice(5,7)} 月 ${+when.slice(8,10)} 日`;
const weekday = ms => "日一二三四五六"[new Date(ms+OFFSET).getUTCDay()];
const dayMark = (ms,now) => {
  const t=day(ms), today=day(now);
  if(t===today) return "今天";
  if(t===day(now+DAY)) return "明天";
  if(t===day(now-DAY)) return "昨天";
  return (t.slice(0,4)===today.slice(0,4) ? "" : t.slice(0,4)+" 年 ")+short(t);
};
const stamp = (ms,now) => dayMark(ms,now)+" "+local(ms).slice(11);
const choices = [[0,"到点提醒"],[10,"提前 10 分钟"],[30,"提前 30 分钟"],[60,"提前 1 小时"],[180,"提前 3 小时"],[1440,"提前 1 天"],[4320,"提前 3 天"],[10080,"提前 1 周"]];
const badgeNames={done:"已完成",cancelled:"已撤回",snoozed:"稍后提醒",overdue:"已过期",due:"到时间了",lead:"提前提醒",today:"今天",later:"待赴约"};
const leadName = n => choices.find(([k])=>k===n)?.[1] || "";
const alerting = x=>["overdue","due","lead"].includes(x.badge);
const byTab = {
  pending:x=>x.state==="open",
  today:x=>x.state==="open" && x.today,
  alert:alerting,
  archive:x=>x.state!=="open",
};
const tabs = {pending:"待完成",today:"今天",alert:"提醒中",archive:"已归档"};
const amount = (s,k) => k==="archive"?s.done+s.cancelled:s[k];
const changedFields = x=>[x.title,x.when,x.note,x.leadMinutes].join("\x1e");
const visible = doc=>!doc?.hidden;
const wait = data => Math.max(250,Math.min(DAY,data.nextChangeAt-data.now+60));
const friendly = (e,fallback) => [400,409,423,503].includes(e?.status) && e.message ? e.message : fallback;

const button = (act,caption,icon="",cls="",attrs="")=>`<button type="button" class="pb-btn ${cls}" data-pb="${act}" ${attrs}>${icon?ic(icon):""}${caption}</button>`;
const countUnit=`<span class="pb-sr">个约定</span>`;
function shell() {
  return `<div class="pb-book">
    <header class="pb-heading"><a href="#/nook" aria-label="回到星野的小窝">${ic("back")}</a>
      <h1>${pixel("note")}约定簿</h1><span>${ic("lock")}只给主人看</span>
      ${button("reload","更新","refresh","pb-circle",'aria-label="更新约定簿"')}</header>
    <div class="pb-flash" role="status" aria-live="polite">正在翻开约定簿…</div>
    <div class="pb-main" hidden>
      <section class="pb-ribbon" aria-label="约定提醒"></section>
      <section class="pb-layout">
        <div class="pb-left">
          <nav aria-label="筛选约定" class="pb-filters"></nav>
          <label class="pb-search">${ic("search")}<input type="search" autocomplete="off" maxlength="120" placeholder="找一条约定或备注" aria-label="在当前分类中搜索"></label>
          <div class="pb-list"></div>
        </div>
        <aside class="pb-aside">
          <form class="pb-form" autocomplete="off">
            <div class="pb-formhead"><h2>记下新约定</h2>${button("close-form","取消","","pb-link")}</div>
            <label>约好了什么？<input name="title" maxlength="64" required placeholder="比如，周六一起看日落"></label>
            <div class="pb-dates">
              <label>日期<input name="day" required type="date" min="2000-01-01" max="2199-12-31"></label>
              <label>时间 · 东八区<input name="time" required type="time" step="60"></label>
            </div>
            <div class="pb-quick">${button("soon","一小时后")}${button("tomorrow","明早九点")}</div>
            <label>提醒时间<select name="lead">${choices.map(([n,label])=>`<option value="${n}">${label}</option>`).join("")}</select></label>
            <p class="pb-preview"></p>
            <label>备注（选填）<textarea rows="3" maxlength="240" name="note" placeholder="想带的东西，或一句悄悄话"></textarea></label>
            <div class="pb-check" role="alert" hidden></div>
            <button type="submit" class="pb-btn pb-primary" data-pb-submit>${ic("plus")}记下约定</button>
            <small class="pb-fine">只在控制台里提醒，不会发到 QQ 或交给模型。<br>关闭页面后，下次打开还能看到。</small>
          </form>
        </aside>
      </section>
    </div>
  </div>`;
}

function ribbon({summary:s,now,today}) {
  const title=s.alert ? `有 ${s.alert} 件事要提醒你` : s.today ? `今天有 ${s.today} 个约定` : s.pending ? "下一个约定" : "今天留点时间给自己吧";
  const notes=s.alert ? [s.due&&`${s.due} 项已到时间`,s.lead&&`${s.lead} 项提前提醒`].filter(Boolean).join(" · ")
    : s.nextDueAt ? stamp(s.nextDueAt,now)+" 赴约" : s.nextAt ? "下次提醒在 "+stamp(s.nextAt,now) : "把想一起做的事写在这里。";
  const compact=[s.due&&`到期 ${s.due}`,s.lead&&`提前 ${s.lead}`].filter(Boolean).join(" · ");
  const link=button("alerts",`<span class="pb-wide">${esc(notes)}</span><span class="pb-compact">${esc(compact)}</span>${ic("chev")}`,"","pb-link");
  return `<div class="pb-calendar" aria-label="${esc(today)} 周${weekday(now)}"><span>${+today.slice(5,7)} 月 · 周${weekday(now)}</span><b>${+today.slice(8)}</b></div>
    <div class="pb-lede"><b>${title}</b>${s.alert?link:`<span>${esc(notes)}</span>`}</div>
    ${button("new","新约定","plus","pb-primary")}`;
}

function blockPrompt(action) {
  if(action==="snooze")return `<div class="pb-box" role="group" aria-label="稍后提醒">
    <span>原定时间不变，只推迟这次提醒。</span>
    <div>${[["10","10 分钟后"],["60","1 小时后"],["1440","明天此时"]].map(([n,label])=>button("defer",label,"","",`data-min="${n}"`)).join("")}${button("back","算了","","pb-link")}</div></div>`;
  const deleting=action==="delete";
  return `<div class="pb-box" role="group" aria-label="再次确认"><span>${deleting?"删除后无法恢复，确定要删掉这条约定吗？":"撤回后会停止提醒，你可以从已归档中恢复。"}</span>
    <div>${button("back","再想想")}${button("confirm",deleting?"永久删除":"撤回约定","","pb-danger")}</div></div>`;
}

function card(x,data,prompt,editing) {
  const active=x.state==="open";
  const tag=Object.hasOwn(badgeNames,x.badge)?x.badge:"later";
  const time=active ? x.snoozedUntil ? stamp(x.snoozedUntil,data.now)+" 再提醒"
    : alerting(x) ? leadName(x.leadMinutes) : stamp(x.reminderAt,data.now)+" 提醒"
    : stamp(x.updatedAt,data.now)+(x.state==="done"?" 完成":" 撤回");
  let actions;
  if(prompt.item===x.id) actions=blockPrompt(prompt.action);
  else if(active)actions=`<div class="pb-actions">
    ${button("done","完成","check","pb-finish")}
    ${alerting(x)?button("snooze","稍后提醒","bell"):x.snoozedUntil?button("resume","恢复提醒","bell"):""}
    ${button("edit",'<span>编辑<span class="pb-wide">或改期</span></span>',"pencil","pb-link",'aria-label="编辑或改期"')}
    ${button("cancel","撤回","","pb-link")}</div>`;
  else actions=`<div class="pb-actions">${button("reopen",x.state==="done"?"撤销完成":"恢复约定","refresh")}${button("delete","删除","trash","pb-link")}</div>`;
  return `<article data-item="${esc(x.id)}" class="pb-card pb-${tag}${editing?" pb-editing":""}" tabindex="-1">
    <div class="pb-stamp"><time datetime="${esc(x.when)}+08:00">${esc(x.when.slice(11))}</time><span>${editing?"正在编辑":badgeNames[tag]}</span></div>
    <div class="pb-body"><h3 dir="auto">${esc(x.title)}</h3>${x.note?`<p dir="auto">${esc(x.note)}</p>`:""}
      <small>${ic(active?"bell":"clock")}${esc(time)}</small></div>${actions}
  </article>`;
}

const freshPrompt=()=>({item:null,action:""});
const PAGE=16;
// Only an explicit "记成约定" action supplies this text. Keep it in the
// current view, never in history, URLs, local storage or request parameters.
const cut = (s,n)=>s.slice(0,n).replace(/[\ud800-\udbff]$/,"");
function splitDraft(s) {
  if (typeof s!=="string") return null;
  const clean=s.replace(/\r\n?/g,"\n").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g," ").trim();
  if (!clean) return null;
  const line=cut(clean.split("\n",1)[0],64);
  const more=clean.slice(line.length).trim();
  const note=cut(more,240);
  return {title:line.trim(),note,cut:note.length<more.length};
}
export async function mount(host,ctx) {
  const doc=host.ownerDocument, win=doc.defaultView, alive=ctx.alive || (()=>host.isConnected);
  const {rawReq}=ctx;
  let stopped=false,paused=false,token=0,timer,book,busy=false,tab="pending",term="",limit=PAGE;
  let prompt=freshPrompt(), editor=null, baseline="", needsReview=false, dirtySwitch=null;
  let loadedAt=0, readFailed=false, initialDraft=splitDraft(ctx.draftText);
  const live=()=>!stopped && !paused && alive();
  const recovery=reminderRecovery(doc,live,()=>load(true));
  const now=()=>book.now+Math.max(0,Date.now()-loadedAt);
  host.innerHTML=shell();
  const q=s=>host.querySelector(s), form=q(".pb-form"), main=q(".pb-main"), flash=q(".pb-flash");
  const input=name=>form.querySelector(`[name="${name}"]`);
  const pills=q(".pb-filters"), list=q(".pb-list"), search=q(".pb-search input"), review=q(".pb-check");
  const focus=(el,scroll=false)=>{
    el?.focus?.({preventScroll:true});
    if (scroll) el?.scrollIntoView?.({block:"nearest"});
  };
  const values=()=>({title:input("title").value, note:input("note").value, leadMinutes:Number(input("lead").value),
    when:input("day").value+"T"+input("time").value});
  const dirty=()=>changedFields(values())!==baseline;
  const tell=(message="",buttonHtml="")=>{
    flash.hidden=!message;
    flash.innerHTML=message?`<span>${esc(message)}</span>${buttonHtml}`:"";
  };
  const setBusy=flag=>{
    busy=flag;
    q(".pb-book").setAttribute("aria-busy",String(flag));
    for(const el of host.querySelectorAll("button,input,textarea,select")) el.disabled=flag;
    lockForm();
  };
  const lockForm=()=>{
    q("[data-pb-submit]").disabled=busy || needsReview || !!dirtySwitch || (!editor && book && book.items.length>=book.limit);
  };
  function preview() {
    if(!book) return;
    const v=values();
    const t=Date.parse(v.when+":00+08:00"), r=t-v.leadMinutes*MIN;
    const same=editor?.when===v.when && editor?.leadMinutes===v.leadMinutes;
    const msg=!Number.isFinite(r) ? "请选好约定的日期和时间。" :
      same && editor.snoozedUntil>now()? "已推迟至 "+stamp(editor.snoozedUntil,now())+" 提醒。" :
      r<=now()?"保存后立即显示提醒。":stamp(r,now())+" 提醒。";
    q(".pb-preview").textContent=msg;
  }
  function reviewBox() {
    let html="";
    if(dirtySwitch) {
      html=`<p>还有没保存的内容，要放弃这份草稿吗？</p><div>${button("stay","继续填写")}${button("discard","放弃草稿","","pb-danger")}</div>`;
    } else if(needsReview) {
      const current=editor && book.items.find(x=>x.id===editor.id && x.state==="open");
      const lost=editor && !current;
      const notice=current?`<p>现在的记录</p><p dir="auto">${esc(current.title)} · ${esc(current.when.replace("T"," "))} · ${leadName(current.leadMinutes)}</p>${current.note?`<p dir="auto">${esc(current.note)}</p>`:""}`
        : lost ? "<p>原约定已归档或删除。</p>" : "<p>请核对列表中是否已有这条约定。</p>";
      html=`<p>列表已更新，草稿还在。请核对后再保存。</p>${notice}<div>${button("use-latest",current?"改用新记录":"清空草稿")}${button("keep-draft",lost?"改为新约定":"继续用草稿")}</div>`;
    } else if(!editor && book.items.length>=book.limit) {
      html=`<p>已经记满 ${book.limit} 项，请先从「已归档」删除不用的约定。</p>`;
    }
    review.hidden=!html;
    review.innerHTML=html;
    lockForm();
  }
  const defaultWhen=()=>local(Math.ceil((now()+60*MIN)/(15*MIN))*15*MIN);
  function datePick(when) {
    input("day").value=when.slice(0,10);
    input("time").value=when.slice(11,16);
    preview();
  }
  function setForm(x=null,open=false) {
    editor=x; needsReview=false; dirtySwitch=null;
    input("title").value=x?.title || "";
    input("note").value=x?.note || "";
    const lead=String(x?.leadMinutes ?? 10);
    const selected=[...input("lead").querySelectorAll("option")].find(opt=>opt.value===lead);
    if(selected) selected.selected=true;
    datePick(x?.when || defaultWhen());
    baseline=changedFields(values());
    q(".pb-formhead h2").textContent=x?"编辑约定":"记下新约定";
    q("[data-pb-submit]").innerHTML=ic(x?"check":"plus")+(x?"保存更改":"记下约定");
    main.classList.toggle("pb-write",open);
    reviewBox(); renderList();
    if(open)focus(input("title"),true);
  }
  function openForm(x,open=true) {
    if(dirty() || needsReview) {
      dirtySwitch={x,open};
      main.classList.add("pb-write");
      reviewBox(); focus(review.querySelector("button"),true);
    } else setForm(x,open);
  }
  function renderList() {
    const filtered=book.items.filter(x=>byTab[tab](x) && (!term || (x.title+"\n"+x.note).toLowerCase().includes(term)));
    let html="", prior="";
    for(const x of filtered.slice(0,limit)) {
      const key=x.when.slice(0,10);
      if(prior!==key) {
        html+=`<h2 class="pb-day">${esc(dayMark(x.dueAt,book.now))} <span>周${weekday(x.dueAt)}</span></h2>`;
        prior=key;
      }
      html+=card(x,book,prompt,editor?.id===x.id);
    }
    if(!html) {
      const label=term?"这里没有匹配的约定":{pending:"还没有待完成的约定",today:"今天还没有安排",alert:"眼下没有待处理的提醒",archive:"已完成和撤回的约定会收在这里"}[tab];
      html=`<div class="pb-empty">${pixel("pet")}<b>${label}</b>
        ${term?button("clear","清除搜索"):tab==="pending"?button("new","写下一条约定","plus"):button("pending","看待完成的约定")}</div>`;
    }
    if(filtered.length>limit) html+=button("more",`展开更多 · 还有 ${filtered.length-limit} 项`,"","pb-more");
    list.innerHTML=html;
  }
  function paint() {
    q(".pb-ribbon").innerHTML=ribbon(book);
    pills.innerHTML=Object.keys(tabs).map(k=>button("tab",`${tabs[k]}<b>${amount(book.summary,k)}</b>${countUnit}`,"","",`data-tab="${k}" aria-pressed="${k===tab}"`)).join("");
    renderList(); reviewBox(); preview();
  }
  function schedule() {
    clearTimeout(timer);
    if(!live() || !visible(doc) || !book) return;
    timer=setTimeout(()=>void load(),wait({...book,now:now()}));
    timer.unref?.();
  }
  async function load(manual=false) {
    if(!live() || busy || !visible(doc)) return;
    recovery.begin();
    clearTimeout(timer);
    const run=++token;
    try {
      const next=await rawReq("GET",api);
      if(!live() || run!==token || !visible(doc)) return;
      if(!Array.isArray(next?.items)||!next.summary || !(next.nextChangeAt>next.now)) throw new Error();
      recovery.reset();
      const initial=!book, stale=book && book.revision!==next.revision;
      const redraw=initial || stale || manual || readFailed || next.today!==book.today || next.nextChangeAt!==book.nextChangeAt;
      readFailed=false;
      const reset=initial || (!!stale && !dirty() && !editor);
      book=next; loadedAt=Date.now();
      if(initial) main.hidden=false;
      if(reset) setForm();
      else if(stale) { needsReview=true; dirtySwitch=null; main.classList.add("pb-write"); }
      if(redraw) {
        prompt=freshPrompt();
        paint();
        tell(needsReview?"约定簿有更新，请核对保留的草稿。":manual?"已更新约定簿。":"");
        if(initial && initialDraft) {
          main.classList.add("pb-write");
          input("title").value=initialDraft.title;
          input("note").value=initialDraft.note;
          tell(initialDraft.cut?"原消息较长，已截取到标题与备注。请核对草稿，再选择时间保存。":"已带入消息，选好时间再保存。");
          initialDraft=null;
          focus(input("title"),true);
        }
      }
      schedule();
    } catch(e) {
      if(!live() || run!==token || !visible(doc)) return;
      readFailed=true;recovery.failed(e);
      tell(friendly(e,book?"更新失败，显示的是上次读到的约定。":"暂时打不开约定簿，请稍后再试。"),button("reload","再试一次"));
    }
  }
  function pick(key) {
    tab=key; search.value=term="";limit=PAGE;prompt=freshPrompt();
    paint();
  }
  async function change(payload) {
    if(busy || !book || !live() || needsReview || dirtySwitch) return;
    const run=++token, prior=book;
    readFailed=false;recovery.reset();
    let reread=false;
    clearTimeout(timer);
    setBusy(true); tell("正在收好这条约定…");
    try {
      const next=await rawReq("POST",api,{...payload,confirm:true,revision:book.revision});
      if(!live() || run!==token) return;
      if(!Array.isArray(next?.items) || next.revision!==prior.revision+1) throw new Error();
      book=next;loadedAt=Date.now();prompt=freshPrompt();
      const action=payload.action, saving=action==="add" || action==="edit";
      const message={add:"已记下约定。",edit:"已保存更改。",done:"约定完成了，收进已归档。",cancel:"已撤回，可在已归档中恢复。",reopen:"已恢复到待完成。",delete:"已永久删除。",snooze:"已推迟这次提醒。",resume:"已恢复提醒。"}[action];
      const undo=["done","cancel"].includes(action)?button("undo","撤销","","pb-link",`data-id="${esc(payload.id)}"`):"";
      if(saving || (editor && editor.id===payload.id)) setForm();
      if(saving || action==="reopen") {
        pick("pending");
        const id=payload.id ?? next.items.find(x=>!prior.items.some(y=>x.id===y.id))?.id;
        const idx=next.items.findIndex(x=>x.id===id);
        if(idx>=limit) { limit=idx+1; renderList(); }
        if(idx>=0) focus([...list.querySelectorAll("[data-item]")].find(n=>n.dataset.item===id),true);
      } else paint();
      tell(message,undo);
      if(win?.Event) doc.dispatchEvent(new win.Event("xy-promises-saved"));
    } catch(e) {
      if(!live() || run!==token) return;
      if(e?.status===409) {
        setBusy(false);
        await load(true);
        if(live() && !needsReview && book!==prior) tell("别处已更新，已为你重新读取，请再核对一次。");
        return;
      }
      // A write may already be committed. Only read back the current revision.
      reread=recovery.failed(e) || e?.status===401 || e?.status===403;
      tell(friendly(e,"暂时无法确认是否保存。请更新列表再核对。"),button("reload","更新列表"));
    } finally {
      if(live() && run===token) { setBusy(false);if(!reread)schedule(); }
    }
  }
  function submit(e) {
    e.preventDefault();
    if(!live() || !book || busy || needsReview || dirtySwitch) return;
    const row=values();
    if(!row.title.trim()) {
      tell("请先写下约定。");
      focus(input("title"),true);return;
    }
    void change(editor?{action:"edit",id:editor.id,...row}:{action:"add",...row});
  }
  function click(e) {
    const btn=e.target.closest?.("[data-pb]");
    if(!btn || !live() || busy) return;
    const key=btn.dataset.pb;
    if(key==="reload") { void load(true); return; }
    if(!book) return;
    const id=btn.closest("[data-item]")?.dataset.item || btn.dataset.id;
    const x=book.items.find(row=>row.id===id);
    switch(key) {
      case "tab":pick(btn.dataset.tab); focus(pills.querySelector('[aria-pressed="true"]'));return;
      case "alerts":pick("alert");focus(pills.querySelector('[aria-pressed="true"]'),true);return;
      case "pending":pick("pending");return;
      case "more":limit+=PAGE;renderList();return;
      case "clear":search.value=term="";renderList();focus(search);return;
      case "new":openForm(null);return;
      case "close-form":openForm(null,false);return;
      case "soon":datePick(local(Math.ceil((now()+60*MIN)/MIN)*MIN));return;
      case "tomorrow":datePick(day(now()+DAY)+"T09:00");return;
      case "stay":dirtySwitch=null;reviewBox();return;
      case "discard":if(dirtySwitch)setForm(dirtySwitch.x,dirtySwitch.open);return;
      case "use-latest":setForm(book.items.find(row=>row.id===editor?.id && row.state==="open") || null,true);return;
      case "keep-draft":
        editor=book.items.find(row=>row.id===editor?.id && row.state==="open") || null;
        baseline=editor?changedFields(editor):"";
        needsReview=false;
        if(!editor) {q(".pb-formhead h2").textContent="记下新约定"; q("[data-pb-submit]").innerHTML=ic("plus")+"记下约定";}
        reviewBox();preview();tell("");return;
    }
    if(!x)return;
    if(key==="edit") { openForm(x); return; }
    if(needsReview || dirtySwitch || editor?.id===id && dirty()) {
      tell("请先保存或取消正在编辑的约定。");
      focus(input("title"),true);return;
    }
    if(["snooze","cancel","delete","back"].includes(key)){
      prompt=key==="back"?freshPrompt():{action:key,item:id};
      renderList();
      focus([...list.querySelectorAll("[data-item]")].find(n=>n.dataset.item===id)?.querySelector("button"),true);
    } else if(key==="defer" && prompt.item===id && prompt.action==="snooze") {
      void change({action:"snooze",id,minutes:Number(btn.dataset.min)});
    } else if(key==="confirm" && prompt.item===id && ["cancel","delete"].includes(prompt.action)) {
      void change({action:prompt.action,id});
    } else if(["done","undo","resume","reopen"].includes(key)) void change({action:key==="undo"?"reopen":key,id});
  }
  function inputEvent(e) {
    if(!book || busy || !live()) return;
    if(e.target===search) {
      term=search.value.trim().toLowerCase();limit=PAGE;prompt=freshPrompt();renderList();
    } else if(form.contains(e.target)) preview();
  }
  function visibility() {
    if(!visible(doc)) {
      if(!busy)++token;
      clearTimeout(timer);recovery.reset();
    }
    else if(live()) void load();
  }
  function pause() {
    paused=true; ++token; clearTimeout(timer);recovery.reset();
  }
  function resume() {
    if(stopped) return;
    paused=false;setBusy(false);void load(true);
  }
  function release() {
    if(stopped)return;
    stopped=true;pause();recovery.stop();
    host.removeEventListener("click",click);
    host.removeEventListener("input",inputEvent);
    form.removeEventListener("submit",submit);
    doc.removeEventListener("visibilitychange",visibility);
    win?.removeEventListener?.("pageshow",visibility);
    if(host._releaseNook===release) {
      delete host._releaseNook;delete host._pauseNook;delete host._resumeNook;delete host._promiseDirty;
    }
  }
  host._releaseNook=release;host._pauseNook=pause;host._resumeNook=resume;
  host._promiseDirty=()=>!stopped && (!!initialDraft || (!!book && (dirty() || needsReview)));
  host.addEventListener("click",click);
  host.addEventListener("input",inputEvent);
  form.addEventListener("submit",submit);
  doc.addEventListener("visibilitychange",visibility);
  win?.addEventListener?.("pageshow",visibility);
  await load();
  return release;
}

import { ic } from "./icons.js?v=2026.12.28.1";

const API = "/api/companion/";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
const two = n => String(n).padStart(2, "0");
const clock = sec => two(Math.floor(sec / 60)) + ":" + two(sec % 60);
const timeText = sec => sec > 0 ? (sec >= 60 ? Math.floor(sec / 60) + " 分钟" : "") + (sec % 60 ? sec % 60 + " 秒" : "") : "0 秒";
const day = ms => Number.isFinite(ms) && ms > 0 && ms < 253402272000000 ? new Date(ms + 28800000).toISOString().slice(0, 10).replaceAll("-", ".") : "日期未知";
const validItem = item => typeof item?.id === "string" && /^[\w-]{1,96}$/.test(item.id);
const photoUrl = item => API + "photo/" + encodeURIComponent(item.id);
const names = { normal:"普通", low:"低延迟" };
const states = { connecting:"正在连接", listening:"在听你说", speaking:"正在说话", thinking:"正在想" };
const fields = {
  scene: { auto:"随时间", home:"家里", cafe:"咖啡馆", street:"街头", park:"公园", night:"夜景" },
  outfit: { auto:"随场景", casual:"日常", cozy:"居家", date:"约会", sport:"运动" },
  shot: { auto:"随场景", close:"近景", mirror:"镜子", candid:"抓拍" }
};
const labels = { scene:"场景", outfit:"穿搭", shot:"构图" };
const describe = item => Object.keys(fields).map(k => fields[k][item[k]]).filter(x => typeof x === "string").join(" · ");
const svg = d => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const phone = svg('<path d="M8.3 3.1 10 7.6q.3 1-.5 1.7l-1.6 1.3a14 14 0 0 0 5.6 5.6l1.4-1.6q.7-.9 1.7-.5l4.3 1.6q.9.3.8 1.4l-.3 2.7q-.1 1.7-2 1.6C10.7 20.9 3 13.3 2.6 4.6q-.1-1.5 1.5-1.8l2.7-.5q1.1-.2 1.5.8Z"/>');
const camera = svg('<path d="M3 7h3.8L9 4h6l2.2 3H21a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/><path d="M18.7 10H19"/>');
const speaker = svg('<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>');
const wave = svg('<path d="M2 10v4m4-7v10m4-13v16m4-13v10m4-8v6m4-5v4"/>');
const fallback = `<svg viewBox="0 0 140 140" aria-hidden="true" class="cp-cat">
  <circle cx="70" cy="70" r="70" fill="#e3eee2"/>
  <path fill="#b4d7c7" d="M0 96 140 48V140H0z"/>
  <path fill="#29504c" d="M15 140q1-20 13-28C15 95 16 60 28 30q3-7 10-2l18 13q14-3 28 0l18-13q7-5 10 2c12 30 13 65 0 82q11 8 13 28"/>
  <path fill="#fbe3b0" d="M36 40 47 49l-15 9zm68 0L93 49l15 9zM82 53q-9 13-19 10 10-2 10-14 0-2-2-3 6 0 11 7"/>
  <g fill="none" stroke="#fff3d0" stroke-width="3.4" stroke-linecap="round"><path d="M40 84q6-9 13 0m34 0q7-9 13 0M63 96q3 5 7 0 4 5 7 0"/></g>
  <path fill="#eba889" d="M66 89h8l-4 4z"/><g fill="#f5b089"><ellipse cx="41" cy="94" rx="6" ry="2"/><ellipse cx="99" cy="94" rx="6" ry="2"/></g>
  <path fill="#f4bc6c" d="M41 118q29 13 58 0v8q-29 13-58 0z"/><circle cx="70" cy="131" r="6" fill="#ffde8f"/>
</svg>`;
// Decorative contour lines sit behind the portrait. The small meter below is live microphone input.
const contours = `<svg class="cp-contour" aria-hidden="true" viewBox="0 0 500 400" preserveAspectRatio="none" fill="none">
  ${Array.from({length:15}, (_, i) => `<path d="M-20 ${118+i*7}C130 ${120+i*2} 140 ${380-i*8} 270 ${261-i*3}S445 ${86+i*8} 550 ${102+i*6}"/>`).join("")}</svg>`;
const sceneOptions = Object.entries(fields).map(([key, options]) =>
  `<fieldset><legend>${labels[key]}</legend><div class="cp-chips">${Object.entries(options).map(([value, text]) =>
    `<button data-key="${key}" data-choice="${value}" aria-pressed="${value === "auto"}">${text}</button>`).join("")}</div></fieldset>`).join("");
const tabs = {call:[phone,"电话"],selfie:[camera,"自拍"],album:[ic("image"),"相册"]};
const tabButtons = Object.entries(tabs).map(([k,[icon,text]]) => `<button data-tab="${k}">${icon}${text}</button>`).join("");
const controls = [["mute",ic("mic"),"静音"],["speaker",speaker,"外放"],["interrupt",ic("stop"),"打断"],["camera",camera,"自拍"]];
const galleryDate = item => day(item.createdAt);
const statusText = (mode,data) => {
  if (!data?.ready) return data?.reason || "暂时无法连接，请稍后刷新。";
  const limit = data.maxSeconds > 0 ? "每次最多 " + timeText(data.maxSeconds) : "";
  const remaining = mode === "low" && Number.isFinite(data.remainingSeconds) ? "今天还可通话 " + timeText(data.remainingSeconds) : "";
  return [limit,remaining].filter(Boolean).join("，");
};

export async function mountCompanion(root, { signal, initialTab="call", initialPhoto, request, confirm, toast=()=>{}, avatarUrl, makeCall, canAdjustVoice=false }) {
  if (signal?.aborted) return;
  root.innerHTML = `<div class="view cp-view">
    <header class="cp-header">
      <a class="cp-back" href="#/hoshino" aria-label="返回星野">${ic("back")}</a>
      <h1>星野的日常</h1>
      <div class="cp-tabs" role="group" aria-label="选择功能">${tabButtons}</div>
      <button class="cp-back" data-act="refresh" aria-label="刷新状态和相册">${ic("refresh")}</button>
    </header>
    <div class="cp-error" role="alert" hidden></div>
    <aside class="cp-mini" hidden><button data-act="return">${wave}<span data-mini></span><time data-timer>00:00</time></button><button data-act="hang">${phone}挂断</button></aside>
    <section data-page="call" aria-label="星野电话">
      <div class="cp-call-grid">
        <div class="cp-stage">
          ${contours}
          <div class="cp-topline"><span>${ic("lock")}主人专属</span><span class="cp-time" data-session></span></div>
          <div class="cp-portrait"><div class="cp-face">${fallback}</div><i></i><b></b></div>
          <h2 data-name>星野</h2>
          <div class="cp-state" role="status" data-state></div>
          <div class="cp-meter" aria-hidden="true">${Array.from({length:25}, () => "<i></i>").join("")}</div>
          <div class="cp-dial"><button data-act="dial" class="cp-action" disabled>${phone}<span>拨打电话</span></button></div>
          <div class="cp-controls" hidden>${controls.map(([k,icon,title]) =>
            `<button data-act="${k}"><span>${icon}</span><b>${title}</b></button>`).join("")}
            <button data-act="hang"><span>${phone}</span><b>挂断</b></button></div>
        </div>
        <div class="cp-box cp-options">
          <h2>通话模式</h2>
          <div class="cp-modes" role="group" aria-label="通话模式">
            <button data-mode="normal"><span>${wave}</span><div><b>普通</b><small>停顿后接话 · 逐句合成</small></div><i>${ic("check")}</i></button>
            <button data-mode="low"><span>${ic("bolt")}</span><div><b>低延迟</b><small>实时双向语音 · 可以插话</small></div><i>${ic("check")}</i></button>
          </div>
          <div class="cp-billing" aria-live="polite"><b></b><p></p><small></small></div>
          ${canAdjustVoice ? `<div class="cp-shared-voice">
            <div><b>与 QQ 日常语音共用音色</b><small data-voice-note></small></div>
            <a data-act="voice-settings" aria-disabled="true">调整音色${ic("chev")}</a>
          </div>` : ""}
          <div class="cp-note">${ic("mic")}<span>接通时需允许麦克风。切到后台或离开页面会挂断。</span></div>
        </div>
        <section class="cp-box cp-transcript" hidden>
          <div class="cp-row"><h2>实时字幕</h2><button data-act="captions" aria-pressed="true">隐藏字幕</button></div>
          <div class="cp-dialog" role="log" aria-label="当前通话字幕" aria-live="polite"></div>
          <p class="cp-note" data-call-info></p>
        </section>
      </div>
      <div class="cp-call-result" role="status" hidden></div>
      <div class="cp-recent"></div>
    </section>
    <section data-page="selfie" aria-label="角色自拍" hidden>
      <div class="cp-call-grid cp-studio">
        <div class="cp-film"></div>
        <div class="cp-box cp-form">
          <div class="cp-row"><h2>拍一张自拍</h2><span data-quota></span></div>
          ${sceneOptions}
          <label class="cp-detail"><span>想拍什么？<small>选填</small></span><textarea rows="2" autocomplete="off" maxlength="120" placeholder="比如，坐在靠窗的位置，手里拿着热可可"></textarea></label>
          <p class="cp-hint" data-generation role="status"></p>
          <button class="cp-action" data-act="create" disabled>${camera}<span>生成自拍</span></button>
          <p class="cp-note">${ic("lock")}<span>使用 ChatGPT 订阅的图片额度。照片仅存入私人相册，不会发到 QQ。</span></p>
        </div>
      </div>
    </section>
    <section data-page="album" aria-label="私人相册" hidden>
      <div class="cp-row cp-collection"><h2>私人相册</h2><button data-act="filter">${ic("heart")}只看收藏</button><button data-act="camera">${camera}去自拍</button></div>
      <div class="cp-gallery"></div>
    </section>
  </div>`;
  const view = root.firstElementChild;
  const q = s => view.querySelector(s);
  const all = s => [...view.querySelectorAll(s)];
  const button = k => q(`[data-act="${k}"]`);
  if (typeof avatarUrl === "string" && /^\/(?![\/\\])/.test(avatarUrl)) {
    const img = root.ownerDocument.createElement("img");
    img.alt = ""; img.onerror = () => img.remove(); img.src = avatarUrl;
    q(".cp-face").append(img);
  }
  const meter = all(".cp-meter i");
  let tab = Object.hasOwn(tabs,initialTab) ? initialTab : "call";
  let status, items=[], fetchingAlbum=true, albumFailed=false, generationError="", shooting=false;
  let mode="normal", choice={scene:"auto",outfit:"auto",shot:"auto"}, favorites=false, selected="", pageSize=24;
  let ended=false, dialing=false, call=null, muted=false, sound=true, captions=true;
  let state="", began=0, elapsed=0, limit=0, callError="", poll, timer, pending=false;
  let version=0, albumVersion=0, meterTime=0;
  const filters={scene:"",outfit:""};
  const alive = () => !ended && view.isConnected;
  const voiceLink = button("voice-settings"), voiceHref = "#/voice#tts/voice";
  let checkingDraft=false, lastSelfie="";
  const recipeKey = () => JSON.stringify({...choice,prompt:q(".cp-detail textarea").value.trim()});
  function voiceHold() {
    if (status===undefined) return "正在读取服务状态…";
    if (dialing || call) return "通话结束后可调整";
    if (asking || shooting || status?.selfie?.busy) return "自拍完成后可调整";
    if (pending) return "相册更新后可调整";
    if (checkingDraft) return "正在确认是否离开";
    return "";
  }
  function voiceEntry() {
    if (!voiceLink) return;
    const hold=voiceHold();
    if (hold) voiceLink.removeAttribute("href"); else voiceLink.setAttribute("href",voiceHref);
    voiceLink.setAttribute("aria-disabled",String(!!hold));
    q("[data-voice-note]").textContent=hold || (mode==="low" ? "实时对话，下次接通时生效" : "逐句合成，下次拨打时生效");
  }
  async function leaveForVoice(event) {
    if (!voiceLink || voiceHold()) { event.preventDefault();return; }
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    const draft=recipeKey();
    if (draft===lastSelfie || (!q(".cp-detail textarea").value.trim() && Object.values(choice).every(x=>x==="auto"))) return;
    event.preventDefault();
    checkingDraft=true;voiceEntry();
    let ok=false;
    try {
      ok=await confirm({title:"离开前放弃自拍草稿？",body:"尚未生成的自拍描述和选择会丢失。",ok:"放弃并调整音色",danger:true});
    } finally {
      checkingDraft=false;
      if (alive()) voiceEntry();
    }
    if (ok && alive() && tab==="call" && !voiceHold() && draft===recipeKey()) root.ownerDocument.defaultView.location.hash=voiceHref;
  }
  function pages() {
    for (const b of all("[data-tab]")) b.setAttribute("aria-pressed",String(b.dataset.tab === tab));
    for (const s of all("[data-page]")) s.hidden = s.dataset.page !== tab;
    q(".cp-mini").hidden = !call || tab === "call";
  }
  function go(target) {
    tab=target; pages();
    if (tab === "album") showAlbum();
    view.scrollIntoView?.({block:"start"});
    q(`[data-tab="${tab}"]`)?.focus({preventScroll:true});
  }
  const paidSpeech = data => data?.ttsModel === "drama-3";
  let activePaidSpeech = false;
  function updateCost() {
    voiceEntry();
    const current = status?.[mode];
    for (const b of all("[data-mode]")) {
      b.setAttribute("aria-pressed",String(mode === b.dataset.mode));
      b.disabled=!!call || dialing;
    }
    const low = mode === "low";
    q(".cp-billing b").textContent = low ? "Fish Live 3 · 1 美元 / 小时" :
      !current || current.ttsModel === null ? "普通通话 · 合成模型待确认" :
      paidSpeech(current) ? "Fish Drama 3 · 按量计费" : "Fish S3 Pro · 免费合成";
    q(".cp-billing p").textContent = low ? "连接后按秒计费，静音时也计费。文字对话使用 ChatGPT 订阅。" : "MiMo 语音识别可能收费，文字对话使用 ChatGPT 订阅。";
    q(".cp-billing small").textContent = status ? statusText(mode,current) : status===null ? "服务状态未知，刷新后再试。" : "正在检查可用性…";
    q(".cp-billing small").classList.toggle("cp-warning",!!status && !current?.ready);
    const canDial = current?.ready && !(low && current.remainingSeconds === 0);
    button("dial").disabled = dialing || !!call || !canDial;
    q("[data-act=dial] span").textContent = dialing ? "等待确认" : status && !canDial ? "当前不可用" : "拨打电话";
    if (!call) {
      q("[data-session]").textContent = names[mode] + "通话";
      q(".cp-state").textContent = status===undefined ? "正在连接服务…" : canDial ? "准备好就拨给我吧" : "暂时无法拨打";
    }
  }
  function updateState() {
    const speaking = state === "speaking";
    q(".cp-stage").dataset.state = call ? state : "idle";
    q(".cp-controls").hidden = q(".cp-transcript").hidden = !call;
    q(".cp-dial").hidden = q(".cp-options").hidden = !!call;
    pages();
    if (!call) { updateCost(); return; }
    const text = (states[state] || "通话中") + (muted ? " · 已静音" : "") + (!sound ? " · 已关声音" : "");
    q(".cp-state").textContent=text;
    q("[data-mini]").textContent=names[mode]+" · "+text;
    for (const [key,on,label] of [["mute",muted,muted?"取消静音":"静音"],["speaker",sound,sound?"关声音":"开声音"]]) {
      const el=button(key);
      el.setAttribute("aria-pressed",String(on));
      el.querySelector("b").textContent=label;
    }
    button("interrupt").disabled=!speaking && state!=="thinking";
    for (const k of ["mute","speaker"]) button(k).disabled=state==="connecting";
    q(".cp-dialog").hidden=!captions;
    button("captions").setAttribute("aria-pressed",String(captions));
    button("captions").textContent=captions?"隐藏字幕":"显示字幕";
    syncTime();
  }
  function syncTime() {
    if (!call || !alive()) return;
    elapsed=began ? Math.max(0,Math.floor((Date.now()-began)/1000)) : 0;
    q("[data-session]").textContent=names[mode]+"  ·  "+clock(elapsed);
    q("[data-timer]").textContent=clock(elapsed);
    const cost = mode==="low" ? `语音费约 $${(elapsed/3600).toFixed(3)}，文字走订阅` :
      activePaidSpeech ? "Fish Drama 3 合成按量计费，识别可能收费，文字走订阅" : "语音合成免费，识别可能收费，文字走订阅";
    q("[data-call-info]").textContent=(limit?`剩余 ${clock(Math.max(0,limit-elapsed))} · `:"")+cost+"。切到后台会挂断。";
    if (began && limit && elapsed>=limit) finish("已到本次通话时限");
  }
  function level(input) {
    const now=Date.now();
    if (now - meterTime < 46) return;
    meterTime=now;
    const latestLevel=muted ? 0 : Math.max(0,Math.min(1,Number(input)||0));
    for (let i=0;i<meter.length-1;i++) meter[i].style.height=meter[i+1].style.height || "4px";
    meter.at(-1).style.height=4+Math.round(latestLevel*25)+"px";
    q(".cp-portrait").style.setProperty("--cp-level",String(latestLevel));
  }
  function caption(e) {
    if (!["user","assistant"].includes(e.role) || typeof e.text!=="string") return;
    const log=q(".cp-dialog");
    const id=typeof e.id==="string" ? e.id.slice(0,128) : "";
    let line=[...log.querySelectorAll("[data-live]")].find(p=>p.dataset.role===e.role && p.dataset.turn===id);
    if (!e.text.trim()) {if (e.final) line?.remove(); return;}
    if (!line) {
      line=root.ownerDocument.createElement("p");
      line.dataset.role=e.role;line.dataset.turn=id;
      line.innerHTML="<b></b><span></span>";
      line.querySelector("b").textContent=e.role==="user" ? "你" : status?.name || "星野";
      log.append(line);
      while (log.childElementCount>80) log.firstElementChild.remove();
    }
    line.toggleAttribute("data-live",!e.final);
    line.querySelector("span").textContent=e.text.slice(0,3000);
    log.scrollTop=log.scrollHeight;
  }
  function finish(reason="") {
    const active=call;
    if (!active) return;
    call=null; clearInterval(timer);
    active.stop();
    meter.forEach(bar => bar.style.removeProperty("height"));
    q(".cp-portrait").style.removeProperty("--cp-level");
    q(".cp-dialog").replaceChildren();
    if (!alive()) return;
    const result=q(".cp-call-result");
    result.hidden=false;
    result.textContent=callError || [typeof reason === "string" && reason || "通话结束",began && clock(elapsed)].filter(Boolean).join(" · ");
    updateState();
    if (tab!=="call") toast(result.textContent);
    refreshStatus();
  }
  async function dial() {
    if (call || dialing || button("dial").disabled || !status?.[mode]?.ready) return;
    const picked=mode, data=status[picked];
    dialing=true; updateCost();
    let session;
    try {
      const cost = picked==="low" ? "Fish Live 3 每小时 1 美元，接通后按秒计费，静音也计费。文字对话使用 ChatGPT 订阅。" :
        paidSpeech(data) ? "Fish Drama 3 语音合成按量计费，实际费用以 Fish 账单为准。MiMo 语音识别可能收费，文字对话使用 ChatGPT 订阅。" :
        "MiMo 语音识别可能收费，Fish S3 Pro 语音合成免费。文字对话使用 ChatGPT 订阅。";
      const ok=await confirm({title:"拨打"+names[picked]+"电话？",body:cost+"<br>"+esc(statusText(picked,data))+"<br>仅在允许后使用麦克风，切到后台会挂断。",ok:"确认拨打"});
      if (!ok || !alive() || tab!=="call" || !status?.[picked]?.ready) return;
      if (picked==="normal" && status.normal.ttsModel!==data.ttsModel) {
        toast("通话设置已变更，请重新确认费用"); return;
      }
      activePaidSpeech = picked==="normal" && paidSpeech(data);
      muted=false; sound=true; captions=true; began=elapsed=0; callError="";
      state="connecting"; limit=data.maxSeconds||0;
      q(".cp-call-result").hidden=true;
      const current=()=>alive() && session && call===session;
      session=makeCall({
        onLevel: value => { if (current()) level(value); },
        onEvent(e) {
          if (!current()) return;
          if (e.type==="caption") {caption(e);return;}
          if (e.type==="ready" && !began) {
            began=Date.now(); state="listening"; limit=e.maxSeconds||limit;
            timer=setInterval(syncTime,1000);
          } else if (e.type==="state" && Object.hasOwn(states,e.state)) state=e.state;
          else if (e.type==="interrupt") {
            state="listening";
            q('[data-role="assistant"][data-live]')?.removeAttribute("data-live");
          } else if (e.type==="error") {
            callError=e.message || "通话连接中断";
            finish(); return;
          }
          updateState();
        },
        onEnd: reason => { if (current()) finish(reason); }
      });
      call=session; updateState();
      const connected=await session.start(picked, activePaidSpeech ? { normalTtsFeeConfirmed:true } : undefined);
      if (connected===false && current()) finish("未能接通，请检查麦克风和网络。");
    } catch {
      if (session && session===call) finish("无法接通，请检查麦克风权限后重试。");
      else if (alive() && !session) toast("无法启动通话，请检查浏览器权限。");
    } finally { dialing=false; if (alive()) updateCost(); }
  }

  function photo(item, cls="") {
    return `<button class="cp-photo ${cls}" data-id="${item.id}" aria-label="查看${esc(item.caption || "自拍")}"><img loading="lazy" alt="${esc(item.caption || "角色自拍")}" src="${photoUrl(item)}">${item.favorite ? ic("heart") : ""}</button>`;
  }
  function studio() {
    voiceEntry();
    const info=status?.selfie;
    const busy=shooting || info?.busy;
    const current=items[0];
    const full=info?.capacity>0 && info.count>=info.capacity;
    const can=info?.ready && !busy && info.used<info.limit && !full;
    const hint=busy?"正在生成，可能需要几分钟。可以切到电话，请勿重复提交。":full?"相册已满，先删除不需要的照片。":
      info?.reason || (info && info.used>=info.limit?"今天的次数已用完。":info?"每次生成 1 张，提交即占用次数。":status===null?"暂时无法读取自拍设置。":"正在读取设置…");
    q("[data-generation]").textContent=generationError||hint;
    q("[data-generation]").classList.toggle("cp-warning",!!generationError || (!busy && !!info && !can));
    q("[data-quota]").textContent=info ? `今日 ${info.used} / ${info.limit} 次` : "";
    button("create").disabled=!can;
    button("create").querySelector("span").textContent=busy?"正在生成…":"生成自拍";
    for (const input of all(".cp-form :is([data-key],textarea)")) input.disabled=!!busy;
    q(".cp-film").innerHTML=`<div class="cp-frame">
      ${current?photo(current):`<div class="cp-camera-art">${fallback}<i></i><span>${camera}</span></div>`}
      <div class="cp-row"><b>${current?esc(current.caption || describe(current)):"第一张，想在哪里拍？"}</b><button data-act="album">打开相册 ${ic("chev")}</button></div>
      <small>${current?galleryDate(current)+" · 最近一张":"角色自拍 · AI 生成"}</small></div>${busy?'<div class="cp-wait">正在成像…</div>':""}`;
    q(".cp-recent").innerHTML=`<button data-act="camera">${camera}<span>${busy?"自拍正在生成":"让星野拍张自拍"}<small>${busy?"拍好后会自动放进私人相册":"选一处风景，留下今天的模样"}</small></span>${ic("chev")}</button>
      <button data-act="album"><span>私人相册<small>${albumFailed?"重新读取":fetchingAlbum?"正在整理…":items.length+" 张照片"}</small></span>${items.slice(0,3).map(item=>`<img src="${photoUrl(item)}" alt="" loading="lazy">`).join("")}${ic("chev")}</button>`;
  }
  function showAlbum() {
    const host=q(".cp-gallery"), current=items.find(i=>i.id===selected);
    button("filter").setAttribute("aria-pressed",String(favorites));
    if (current) {
      host.innerHTML=`<article class="cp-page">
        <button class="cp-return" data-act="back">${ic("back")}返回相册</button>
        <img alt="${esc(current.caption || "自拍")}" src="${photoUrl(current)}">
        <div class="cp-photo-foot"><div><h3>${esc(current.caption || "自拍")}</h3><p>${galleryDate(current)} · ${esc(describe(current))}</p></div>
        <div class="cp-edits"><button data-act="favorite" aria-pressed="${!!current.favorite}" ${pending?"disabled":""}>${ic("heart")}${current.favorite?"已收藏":"收藏"}</button>
        <a download="${galleryDate(current)}-${current.id}" href="${photoUrl(current)}">${ic("download")}保存</a>
        <button data-act="delete" ${pending?"disabled":""}>${ic("trash")}删除</button></div></div></article>`;
      return;
    }
    const entries=items.filter(i=>(!favorites||i.favorite) && Object.entries(filters).every(([key,v])=>!v || i[key]===v));
    const filtered=Object.values(filters).some(Boolean);
    const choices=items.length || filtered ? '<div class="cp-filters">'+Object.keys(filters).map(key=>
      `<select data-filter="${key}" aria-label="筛选${labels[key]}"><option value="">全部${labels[key]}</option>${Object.entries(fields[key]).slice(1).map(([v,s])=>
        `<option value="${v}" ${filters[key]===v?"selected":""}>${s}</option>`).join("")}</select>`).join("")+`<span>${entries.length} 张照片</span></div>` : "";
    const notice=albumFailed?'<p class="cp-error" role="alert">相册读取失败，已保留可用照片。<button data-act="refresh">重新读取</button></p>':"";
    if (!entries.length) {
      host.innerHTML=notice+choices+`<div class="cp-empty">${ic(favorites?"heart":"image")}<h3>${fetchingAlbum?"正在整理相册…":albumFailed?"相册暂时不可用":filtered?"没有符合条件的照片":favorites?"还没有收藏":"还没有照片"}</h3>
        ${fetchingAlbum||albumFailed?"":favorites||filtered?'<button data-act="clear">查看全部</button>':'<button data-act="camera">去拍第一张</button>'}</div>`;
      return;
    }
    let stamp="";
    host.innerHTML=notice+choices+'<div class="cp-grid">'+entries.slice(0,pageSize).map(item=>{
      const next=galleryDate(item), title=next===stamp?"":`<h3>${next}</h3>`;
      stamp=next;
      return title+`<figure>${photo(item)}<figcaption>${esc(item.caption || describe(item))}</figcaption></figure>`;
    }).join("")+'</div>'+(entries.length>pageSize?'<button class="cp-load" data-act="more">加载更多</button>':"");
  }
  async function refreshStatus() {
    const id=++version;
    clearTimeout(poll);
    try {
      const data=await request(API+"status");
      if (!alive() || id!==version) return;
      status=data;
      q(".cp-error").hidden=true;
      q("[data-name]").textContent=data.name || "星野";
      if (data.selfie?.busy) poll=setTimeout(async()=>{
        await refreshStatus();
        if (alive() && !status?.selfie?.busy) await refreshAlbum();
      },4500);
    } catch {
      if (!alive() || id!==version) return;
      status=null;
      q(".cp-error").hidden=false;
      q(".cp-error").innerHTML='暂时无法获取服务状态。<button data-act="refresh">重新读取</button>';
    }
    updateCost(); studio();
  }
  async function refreshAlbum() {
    const id=++albumVersion;
    try {
      const result=await request(API+"album");
      if (!alive() || id!==albumVersion) return;
      items=result.items.filter(validItem).sort((a,b)=>b.createdAt-a.createdAt);
      if (initialPhoto && tab==="album") {
        const index=items.findIndex(item=>item.id===initialPhoto && item.favorite===true);
        if (index>=0) {
          selected=initialPhoto;
          pageSize=Math.max(pageSize,index+1);
        } else toast("这张照片已移除或取消收藏。");
      }
      initialPhoto=undefined;
      albumFailed=false;
    } catch {
      if (!alive() || id!==albumVersion) return;
      albumFailed=true;
    }
    fetchingAlbum=false; studio();
    if (tab==="album") showAlbum();
  }
  let asking=false;
  async function create() {
    if (button("create").disabled || asking || shooting) return;
    const prompt=q(".cp-detail textarea").value.replace(/[\u0000-\u001f\u007f]+/gu," ").trim();
    if ([...prompt].length>120) {toast("请把补充描述缩短到 120 个字以内");return;}
    const recipe={...choice,prompt};
    asking=true;voiceEntry();
    try {
      const ok=await confirm({title:"生成一张角色自拍？",body:`<b>${esc(describe(recipe))}</b>${prompt?"<br>"+esc(prompt):""}<br>将把角色参考图和描述提交给 ChatGPT，消耗订阅图片额度，不调用付费 API。提交即占用今天 1 次，可能需要几分钟，请勿重复提交。`,ok:"确认生成"});
      if (!ok || !alive() || button("create").disabled) return;
      shooting=true; generationError=""; studio();
      const requestId=globalThis.crypto.randomUUID();
      const fresh=await request(API+"selfie",{...recipe,requestId,confirm:true});
      if (!alive()) return;
      if (!validItem(fresh)) throw new Error();
      ++albumVersion; fetchingAlbum=false; albumFailed=false;
      items=[fresh,...items.filter(i=>i.id!==fresh.id)];
      lastSelfie=JSON.stringify(recipe);
      toast("自拍已收入私人相册");
    } catch(error) {
      if (alive()) {
        generationError=error.status===429 ? "次数已用完或请求过快，请稍后再试。" :
          "未能确认生成结果。请先查看相册和次数，再决定是否重试。";
        toast(generationError);
        void refreshAlbum();
      }
    } finally {
      asking=false;
      if (alive()) voiceEntry();
      if (shooting && alive()) {
        await refreshStatus();
        shooting=false;
        if (alive()) {studio();if(tab==="album")showAlbum();}
      }
    }
  }
  async function editPhoto(action) {
    const item=items.find(i=>i.id===selected);
    if (!item || pending) return;
    pending=true;voiceEntry();
    try {
      const id=item.id;
      if (action==="delete") {
        const ok=await confirm({title:"删除这张自拍？",body:"只会从私人相册删除这一张，删除后无法恢复。",ok:"删除",danger:true});
        if (!ok || !alive() || selected!==id) return;
        await request(API+"delete",{id,confirm:true});
        if (!alive()) return;
        items=items.filter(i=>i.id!==id);
        if (selected===id) selected="";
        void refreshStatus();
      } else {
        const value=!item.favorite;
        await request(API+"favorite",{id,value});
        if (!alive()) return;
        items=items.map(i=>i.id===id?{...i,favorite:value}:i);
      }
      ++albumVersion; fetchingAlbum=false;
    } catch {
      if (alive()) {toast("相册更新失败，已尝试重新读取");void refreshAlbum();}
    } finally {
      pending=false;
      if (alive()) {studio();if(tab==="album")showAlbum();}
    }
  }
  function click(event) {
    if (alive() && voiceLink?.contains(event.target)) {
      if (!event.defaultPrevented) void leaveForVoice(event);
      return;
    }
    const b=event.target.closest("button");
    if (!alive() || !b || b.disabled || !view.contains(b)) return;
    const d=b.dataset;
    if (d.tab) {selected="";go(d.tab);return;}
    if (d.mode && !call && !dialing) {mode=d.mode;updateCost();return;}
    if (d.key) {
      choice[d.key]=d.choice;
      for (const opt of all(`[data-key="${d.key}"]`)) opt.setAttribute("aria-pressed",String(opt===b));
      return;
    }
    if (d.id) {selected=d.id;go("album");button("back")?.focus({preventScroll:true});return;}
    switch (d.act) {
      case "dial": void dial(); break;
      case "hang": finish("已挂断"); break;
      case "return": go("call"); break;
      case "mute": if (call) {
        muted=!muted;call.mute(muted);
        if (muted) {meter.forEach(bar=>bar.style.removeProperty("height"));q(".cp-portrait").style.removeProperty("--cp-level");}
        updateState();
      } break;
      case "speaker": if (call) {sound=!sound;call.speaker(sound);updateState();} break;
      case "captions": captions=!captions;updateState();break;
      case "interrupt": call?.interrupt();break;
      case "camera": go("selfie");break;
      case "album": selected="";go("album"); if (albumFailed) void refreshAlbum();break;
      case "back": {const prev=selected;selected="";showAlbum();q(`.cp-gallery [data-id="${prev}"]`)?.focus();break;}
      case "filter": selected="";favorites=!favorites;pageSize=24;showAlbum();break;
      case "clear": filters.scene=filters.outfit="";favorites=false;pageSize=24;showAlbum();break;
      case "more": pageSize+=24;showAlbum();break;
      case "favorite":case "delete": void editPhoto(d.act);break;
      case "create":void create();break;
      case "refresh":generationError="";void refreshStatus();void refreshAlbum();break;
    }
  }
  function filter(event) {
    const key=event.target.dataset.filter;
    if (!Object.hasOwn(filters,key)) return;
    filters[key]=event.target.value;
    pageSize=24;
    showAlbum();
    q(`[data-filter="${key}"]`)?.focus({preventScroll:true});
  }
  function destroy() {
    if (ended) return;
    ended=true;
    signal?.removeEventListener("abort", destroy);
    view.removeEventListener("click",click);
    view.removeEventListener("change",filter);
    clearInterval(timer);clearTimeout(poll);
    const running=call;call=null;running?.stop();
    q(".cp-dialog")?.replaceChildren();
  }
  signal?.addEventListener("abort",destroy,{once:true});
  view.addEventListener("click",click);
  view.addEventListener("change",filter);
  pages();updateState();studio();showAlbum();
  await Promise.all([refreshStatus(),refreshAlbum()]);
  return destroy;
}

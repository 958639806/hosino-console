import { ic } from "./icons.js?v=2026.12.29";

const endpoint = "/api/fun/social";
const esc = v => String(v ?? "").replace(/[&<>"']/g, c =>
  ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
// Never reflect a scope key as a display label, including from imported aliases.
const text = (v, fallback, max=80) => typeof v==="string"
  ? [...v.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,"").replace(/[a-f0-9]{24,}/ig,"").trim()].slice(0,max).join("")||fallback : fallback;
const integer = value => Number.isSafeInteger(value) && value >= 0;
const time = v => integer(v) && v>0 && v<8640000000000000-28800000;
const pad = n => String(n).padStart(2,"0");
function date(v, short=false) {
  if (!time(v)) return "暂无记录";
  const d = new Date(v+28800000);
  return (short ? "" : `${d.getUTCMonth()+1}月${d.getUTCDate()}日 `) + `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
const flag = yes => yes ? " disabled" : "";
const selected = yes => yes ? " selected" : "";
const levels = [
  ["new","初识",0,0],["known","认识",2,3],["familiar","渐熟",5,8],["close","老朋友",10,20],
];
const preferences = {
  length:["回复长短", {auto:"跟随学习", brief:"简短些", detail:"详细些"}],
  banter:["开玩笑", {auto:"跟随学习", allow:"可以开玩笑", avoid:"少开玩笑"}],
  followup:["接着问", {auto:"跟随学习", allow:"可以追问", avoid:"少追问"}],
};
const moods = {bright:["轻快","sun"],soft:["轻柔","moon"],calm:["沉静","sleep"]};
const switches = ["relationship","preference","emotion"];
const controls = {
  reset:["重置成长","本群的相处天数、交流轮次和熟悉程度将重置。偏好和语气不变。"],
  clearMood:["结束余韵","让星野现在回到平常的语气，保留后续设置。"],
  clearPreferences:["清空偏好","已学到的偏好和手动指定的选择都会清空。成长与语气保留。"],
  forget:["忘记并关闭","这页的成长、偏好和语气记录都会清空，手帐同时关闭。无法撤销。"],
};
const examples = ["我喜欢简短的回复","我不喜欢开玩笑","我今天好开心","我今天有点累","我想静一静"];
function settings(s) {
  if (!s || !["enabled",...switches].every(k=>typeof s[k]==="boolean")
      || !integer(s.emotionMinutes) || s.emotionMinutes<5 || s.emotionMinutes>120
      || !Object.keys(preferences).every(k=>typeof s.overrides?.[k]==="string" && Object.hasOwn(preferences[k][1],s.overrides[k]))) return null;
  return {enabled:s.enabled,relationship:s.relationship,preference:s.preference,emotion:s.emotion,
    emotionMinutes:s.emotionMinutes,overrides:{length:s.overrides.length,banter:s.overrides.banter,followup:s.overrides.followup}};
}
function checkData(data) {
  if (data?.version!==1 || typeof data.ready!=="boolean" || !integer(data.revision) || !time(data.now) || !Array.isArray(data.groups))
    throw new Error("invalid data");
  if (!data.ready) return {...data,groups:[]};
  const seen=new Set();
  for (const g of data.groups) {
    if (typeof g?.group!=="string" || !/^[A-F0-9]{32}$/.test(g.group) || seen.has(g.group) || !Array.isArray(g.members))
      throw new Error("invalid group");
    seen.add(g.group);
    const people=new Set();
    for (const m of g.members) {
      if (typeof m?.person!=="string" || !/^[a-f0-9]{64}$/.test(m.person) || people.has(m.person) ||
          typeof m.blocked!=="boolean" || !settings(m.settings) || !m.view) throw new Error("invalid member");
      people.add(m.person);
    }
  }
  return data;
}
function names(list, fallback) {
  const counts = new Map(), ordinal=new Map();
  const clean = list.map(item=>text(item.name,fallback,36));
  for (const name of clean) counts.set(name,(counts.get(name)||0)+1);
  return clean.map((name,i)=>{
    if (counts.get(name)===1) return name;
    const at=list[i].seenAt;
    ordinal.set(name,(ordinal.get(name)||0)+1);
    return name+` · ${ordinal.get(name)}${time(at) ? "（"+date(at)+"）":""}`;
  });
}
function readStatus(data) {
  if (!data.ready) return ["warn", "等待授权", text(data.reason,"暂时无法核实已授权的群，请稍后刷新。")];
  const rt=data.runtime;
  if (rt?.connected!==true) return ["warn","暂未确认读取","网关未接入、刚重启或读取记录过期时，都可能出现这种情况。可以先试演，稍后刷新确认。"];
  if (rt.applied!==true || rt.revision!==data.revision)
    return ["warn","等待读取","网关还没有确认读到这次设置。稍后刷新可核对进度。"];
  return ["ok","网关已读取", (time(rt.readAt)?date(rt.readAt)+" 读取。":"")+"实际采用要看这位成员的后续对话。"];
}
function prefLine(pref, id, when=true) {
  const options=preferences[id][1];
  if (!pref || pref.value==="auto" || typeof pref.value!=="string" || !Object.hasOwn(options,pref.value)
      || !["manual","learned"].includes(pref.source)) return "还没有明确偏好";
  const source=pref.source==="manual"?"手动指定":"已学到";
  return source+" · "+options[pref.value]+(when && time(pref.at)?" · "+date(pref.at):"");
}
function moodInfo(row, now) {
  if (!row || !time(row.at) || !time(row.until) || now>=row.until || row.at>now || !Object.hasOwn(moods,row.kind)) return null;
  const remain=row.until-now;
  const fraction=remain/(row.until-row.at);
  const [name,icon]=moods[row.kind];
  return {name,icon,percent:Math.max(1,Math.round(100*fraction)),fading:fraction<=.5||row.strength===1,
    duration:Math.ceil(remain/60000),end:date(row.until,true)};
}
function observing(m, k) {
  return m.settings.enabled && m.settings[k] && !m.blocked && !m.reason;
}
function moodBlock(m, now) {
  const enabled=observing(m,"emotion");
  const mood=enabled?moodInfo(m.view?.mood,now):null;
  return `<div class="sg-tone-line"><strong>${ic(mood?.icon||"heart")}星野的语气</strong>
    <span>${mood ? mood.name+" · "+(mood.fading?"渐淡":"余韵中") : enabled?"平常":"未启用"}</span></div>
    ${mood ? `<div class="sg-bar" aria-hidden="true"><i style="width:${mood.percent}%"></i></div>
      <p>约剩 ${mood.duration} 分钟，${mood.end} 恢复平常。</p>` :
    `<p>${enabled?"暂时没有延续中的语气。":"开启情绪延续后，星野会短暂沿用刚才的语气。"}</p>`}`;
}
// Four stages of the same little desk plant. No photo, ID or external resource is needed.
function plant(index) {
  const petals=(x,y,s,c)=>`<g transform="translate(${x} ${y}) scale(${s})" fill="${c}">
    <ellipse rx="5" ry="6.5" cy="-6"/><ellipse rx="5" ry="6.5" cy="6"/>
    <ellipse ry="5" rx="6.5" cx="-6"/><ellipse ry="5" rx="6.5" cx="6"/>
    <circle r="4.5" fill="var(--sg-sun)"/></g>`;
  return `<svg class="sg-plant" viewBox="0 0 134 112" fill="none" aria-hidden="true">
    <g transform="translate(6 2) rotate(-5 60 58)">
      <path d="M16 50Q21 14 56 14T109 49Q121 89 67 90T16 50Z" fill="var(--sg-halo)"/>
      <g fill="var(--sg-sun)"><path d="M21 23l3 8 8 3-8 3-3 8-3-8-8-3 8-3zM104 9l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><circle cx="40" cy="16" r="2"/><circle cx="111" cy="65" r="2.5"/></g>
      <ellipse cx="63" cy="97" rx="39" ry="4.5" fill="var(--accent)" opacity=".12"/>
      <g stroke="var(--sg-leaf)" stroke-width="3.7" stroke-linecap="round" fill="none">
        <path d="M63 66Q49 41 43 43M63 67Q64 48 78 42"/>
        ${index>=1?'<path d="M62 65Q66 42 55 27"/>':""}
        ${index>=2?'<path d="M63 67Q74 47 82 31"/>':""}
        ${index>=3?'<path d="M73 60L92 56"/>':""}
      </g>
      <g fill="var(--sg-leaf)">
        <path d="M51 50C44 57 30 42 32 37C42 36 50 37 51 50ZM69 50Q71 32 91 37Q85 51 69 50Z"/>
        ${index>=1?'<path d="M63 43Q43 36 50 25Q66 29 63 43Z"/>':""}
      </g>
      ${index===1?'<path d="M64 32Q64 14 78 18Q79 33 64 32Z" fill="var(--sg-leaf)"/>':""}
      ${index>=2?petals(82,26,1.14,"var(--accent)"):""}
      ${index>=3?petals(50,19,.87,"var(--sg-petal)")+petals(97,53,.8,"var(--sg-petal)"):""}
      <path d="M36 64H89L84 86Q81 96 69 96H56Q44 96 41 86Z" fill="var(--sg-pot)"/>
      <rect x="32" y="59" width="61" height="11" rx="5" fill="var(--sg-rim)"/>
      <g stroke="var(--sg-pot-face)" stroke-width="2.6" stroke-linecap="round">
        <path d="M51 78v2M74 78v2M58 82q2 4 5 0q3 4 5 0"/>
      </g>
    </g></svg>`;
}
function growth(m, now) {
  const v=m.view;
  const index=levels.findIndex(([key])=>key===v.level);
  const known=observing(m,"relationship") && index>=0 && integer(v.days) && integer(v.turns);
  const next=levels[index+1];
  const message=!known?"关系成长启用后，只统计星野已确认回复的交流。":!next?"最近三十天里，已经聊得很熟了。":
    `近 30 天聊满 ${next[2]} 天、${next[3]} 轮，就到「${next[1]}」。`;
  return `<section class="sg-card sg-register" aria-label="这位群友的相处记录">
    <div class="sg-cover">
      <div><span>近 30 天 · 关系成长</span><h2>${known?levels[index][1]:m.configured===false?"从初识开始":"暂未记录"}</h2>
      <p>${known?`相处 <b>${v.days}</b> 天 · 聊过 <b>${v.turns}</b> 轮`:"启用后显示成长进度"}</p></div>
      ${plant(index)}
    </div>
    <div class="sg-record">
      <ol class="sg-milestones" aria-label="相处阶段">${levels.map(([,label],i)=>`<li ${known && i<=index?'class="sg-met"':""} ${known && i===index?'aria-current="step"':""}><i></i>${label}</li>`).join("")}</ol>
      <p>${message}</p>
      <div class="sg-tone" data-mood>${moodBlock(m,now)}</div>
      <dl class="sg-facts">
        <div><dt>最近交流</dt><dd>${known?date(v.lastAt):"未显示"}</dd></div>
        <div><dt>上次学习</dt><dd>${date(m.recordedAt)}</dd></div>
      </dl>
    </div>
  </section>`;
}

function toggle(id,label,enabled,locked,desc,extra="") {
  return `<label class="sg-toggle ${id==="enabled"?"sg-master":""}">
    <span><strong>${label}${extra}</strong><small>${desc}</small></span>
    <input type="checkbox" role="switch" data-key="${id}" aria-label="${label}"${enabled?" checked":""}${flag(locked)}>
  </label>`;
}
function options(values, current) {
  return Object.entries(values).map(([id,label])=>`<option value="${id}"${selected(id===current)}>${label}</option>`).join("");
}
function selector(id,label,rows,key,chosen,values,hold) {
  const found=rows.some(row=>row[key]===chosen);
  return `<label><span>${ic(id==="group"?"group":"user")}${label}</span>
    <select aria-label="${label}" data-key="${id}"${flag(hold||!rows.length)}>
      ${found?"":`<option selected value="">${rows.length?"请选择"+label:"暂无可选"+label}</option>`}
      ${rows.map((row,i)=>`<option value="${i}"${selected(row[key]===chosen)}>${esc(values[i])}</option>`).join("")}
    </select>
  </label>`;
}
function restriction(m,k) {
  return text(m?.unavailable?.[k],"",110);
}
function form(m, draft, hold) {
  const inactive=hold || m.blocked;
  const fixed=inactive || !draft.enabled;
  const item=(k,name,desc)=>{
    const reason=restriction(m,k);
    const control=toggle(k,name,draft[k],fixed || (!!reason&&!draft[k]),desc);
    return !reason ? control : control+`<div class="sg-restriction">${esc(reason)} <a href="#/persona#conversation-lab/${k}">核对设置 ${ic("chev")}</a></div>`;
  };
  const fields=Object.entries(preferences).map(([k,[label,values]])=>`<label class="sg-pref">
     <span>${label}<small>${observing(m,"preference")?esc(prefLine(m.view.preferences?.[k],k)):"启用后显示"}</small></span>
     <select data-key="${k}" aria-label="${label}"${flag(fixed||!draft.preference||restriction(m,"preference"))}>${options(values,draft.overrides[k])}</select>
   </label>`).join("");
  return `<section class="sg-card sg-settings" aria-label="本群的个人设置">
    ${toggle("enabled","启用相处手帐",draft.enabled,inactive,
      m.blocked?"可以暂停或清理记录。":"仅对当前群的这位成员生效。暂停会保留原有记录。")}
    <div class="sg-setting">${item("relationship","关系成长",
      "按近 30 天实际交流的天数和轮次调整熟悉程度。")}</div>
    <div class="sg-setting">${item("preference","个人偏好学习",
      "只记本人明确说出的偏好，学习记录保留 90 天。")}
      <div class="sg-prefs">${fields}</div>
      <small>小字是已记录的偏好。对方明确拒绝玩笑或追问时，尊重对方的选择。</small>
    </div>
    <div class="sg-setting">${item("emotion","情绪延续",
      "延续星野回应时的语气，过半后逐渐变淡。不判断群友的心理状态。")}
      <label class="sg-minutes"><span>语气保留时间 <small>5 至 120 分钟</small></span>
        <span><input aria-label="语气保留分钟数" type="number" step="1" min="5" max="120" inputmode="numeric" value="${esc(draft.emotionMinutes)}"
          data-key="emotionMinutes"${flag(fixed||!draft.emotion||restriction(m,"emotion"))}> 分钟</span>
      </label>
    </div>
  </section>`;
}
function previewResult(result) {
  if (!result) return "";
  if (result.error) return `<p role="alert" class="sg-error">${esc(result.error)}</p>`;
  const view=result.view;
  const level=levels.find(([key])=>key===view?.level)?.[1];
  const mood=moods[view?.mood?.kind];
  return `<div class="sg-result">
    <strong>${ic("sparkle")}试演结果 · 未保存</strong>
    <p>${esc(text(result.reason, result.changed?"如果这次交流成功，下一轮会参考以下变化。":"这句话没有产生新的记录。",160))}</p>
    <ul>
      ${result.includeGrowth&&level&&integer(view.days)&&integer(view.turns)?`<li>${level} · ${view.days} 天，${view.turns} 轮</li>`:""}
      ${Object.keys(preferences).filter(k=>["learned","manual"].includes(view?.preferences?.[k]?.source)).map(k=>
        `<li>${preferences[k][0]} · ${esc(prefLine(view.preferences[k],k,false))}</li>`).join("")}
      ${mood?`<li>星野的语气 · ${esc(mood[0])}</li>`:""}
    </ul>
    <p><b>下一轮提示</b>　${esc(text(result.hint,"这次没有新增提示。",360))}</p>
  </div>`;
}
function rehearsal(trial, canShow, hold) {
  return `<section class="sg-card sg-trial" aria-label="试演">
    <h2>${ic("chat")}试一句</h2>
    <p>按当前选择模拟一次交流。例句仅交给控制台检查，不保存、不发到群里。</p>
    <div class="sg-examples" aria-label="选一句试试">${examples.map((line,i)=>
      `<button type="button" data-action="sample" data-n="${i}"${flag(hold)}>${line}</button>`).join("")}</div>
    <div class="sg-compose"><input data-key="line" type="text" placeholder="选一句，或自己输入短句" aria-label="试演例句" maxlength="80" autocomplete="off"
      value="${esc(trial.line)}"${flag(hold)}><button type="button" class="sg-button" data-action="preview"${flag(hold || !canShow || trial.wait || !trial.line.trim())}>${trial.wait?"试演中…":"试演"}</button></div>
    <small data-trial-desc>${canShow?"按回车也能试演。":"先启用手帐并选好记录内容，无需保存即可试演。"}</small>
    <div data-trial-result aria-live="polite">${previewResult(trial.result)}</div>
  </section>`;
}
// Members with a different lab epoch can start over or revoke their old page.
// Partial reset would otherwise look like a mutation of the wrong epoch.
function canClear(member,action) {
  return !!member && member.configured!==false && (!member.stale || action==="forget");
}
function verified(member,body) {
  if (!member || member.stale) return false;
  switch (body.action) {
    case "set":return member.configured!==false && JSON.stringify(settings(member.settings))===JSON.stringify(body.settings);
    case "reset":return member.view.days===0 && member.view.turns===0;
    case "clearMood":return member.view.mood===null;
    case "clearPreferences":return Object.keys(preferences).every(k=>
      member.settings.overrides[k]==="auto" && !["manual","learned"].includes(member.view.preferences?.[k]?.source));
    case "forget":return !member.settings.enabled && member.configured!==true;
    default:return false;
  }
}
function management(member, open, hold, dirty) {
  return `<details class="sg-card sg-manage"${open?" open":""}>
    <summary>${ic("gear")}管理本页记录 ${ic("chev")}</summary>
    <p>${member.configured===false?"这位群友还没有已保存的设置，无需清理。":"只影响这位群友在当前群的相处手帐，不会删除聊天或记忆库里的内容。"}</p>
    ${dirty?"<p>请先保存或撤销未保存的改动。</p>":""}
    <div>${Object.keys(controls).filter(name=>!member.stale||name==="forget").map(name=>
      `<button type="button" class="sg-button${name==="forget"?" sg-danger":""}" data-action="${name}"${flag(hold||dirty||member.configured===false)}>${controls[name][0]}</button>`).join("")}
    </div>
  </details>`;
}
function message(e) {
  switch (Number(e?.status)) {
    case 401:return "登录已过期，请重新登录。";
    case 403:return text(e?.message,"当前账号或群不允许此操作，请刷新核对权限。",100);
    case 404:return "找不到这页手帐，请刷新核对成员和服务版本。";
    case 409:return e?.message?.includes?.("128 人")?"手帐已满，请先移除不再使用的记录。":"设置已在别处改动。请刷新后核对，避免覆盖新设置。";
    case 423:return "现在暂停写入。请稍后重试。";
    case 429:return "操作过于频繁，请稍后重试。";
    case 400:case 422:return text(e?.message,"请核对设置或例句。",120);
    default:return "暂时无法核对最新状态，请稍后刷新。";
  }
}

const mounts = new WeakMap();
export async function mount(host,ctx) {
  mounts.get(host)?.();
  let disposed=false, state=null, viewTime=0, loadN=0, previewN=0, timer;
  let groupKey="", personId="", draft=null, pending=null, busy="", feedback="", failed=false;
  let editLink="",restored=ctx.restore;
  const fromChat=typeof ctx.fromChat==="string"&&/^#\/sessions\/[^#?\s]+$/.test(ctx.fromChat)?ctx.fromChat:"";
  let stale=false, opened=false, trial={line:"",wait:false,result:null};
  const live=()=>!disposed && (typeof ctx.alive!=="function"||ctx.alive());
  const now=()=>state.now+Math.max(0,Date.now()-viewTime);
  const group=()=>state?.groups.find(g=>g.group===groupKey);
  const member=()=>group()?.members.find(m=>m.person===personId);
  const personLabel=()=>names(group().members,"群友")[group().members.indexOf(member())];
  const field=k=>host.querySelector(`[data-key="${k}"]`);
  const button=k=>host.querySelector(`[data-action="${k}"]`);
  const dirty=()=>!!draft && JSON.stringify(draft)!==JSON.stringify(settings(member()?.settings));
  const issue=()=> {
    if (draft?.enabled && !switches.some(k=>draft[k])) return "请选择至少一项记录内容。";
    if (draft?.enabled && switches.some(k=>draft[k] && restriction(member(),k))) return "请先关闭受限项或调整实验室设置。";
    if (draft && !settings(draft)) return "语气保留时间需要 5 至 120 之间的整数。";
    return "";
  };
  const previewable=()=>!!draft?.enabled && !issue() && !member()?.blocked;
  function invalidate() {
    ++previewN;
    trial.wait=false;
    trial.result=null;
  }
  function freshPage(g,p) {
    groupKey=g;personId=p;editLink="";
    draft=settings(member()?.settings);
    trial={line:"",wait:false,result:null};
    pending=null;opened=false;feedback="";failed=false;
    invalidate();
  }
  function adopt(reply, first) {
    const next=checkData(reply);
    const prev=state;
    if (prev && next.revision<prev.revision) throw new Error("older");
    state=next;viewTime=Date.now();stale=false;
    if (first) {
      const incoming=typeof ctx.groupKey==="string"?ctx.groupKey.replace(/^(agent:main:qqbot:(default:)?)?group:/i,"").toUpperCase():"";
      const g=(ctx.groupKey||ctx.personId)?next.groups.find(g=>g.group===incoming):next.groups.find(g=>g.members.length)||next.groups[0];
      const who=ctx.personId ? g?.members.find(m=>m.person===ctx.personId):(ctx.requirePick||ctx.requestedMember||ctx.groupKey?null:g?.members[0]);
      freshPage(g?.group||"",who?.person||"");
      if(ctx.requestedMember&&!who)inform("没有找到可核对的同群成员，请按群和成员手动选择。");
      if(restored){
        const d=restored;restored=null;
        const proposed=settings(draft), patch=d.patch;
        if(d.kind==="social"&&proposed&&who&&!who.blocked&&!who.stale&&!who.reason&&who.configured&&d.group===groupKey&&d.person===personId&&
           d.revision===state.revision&&patch&&Object.keys(patch).length&&
           Object.keys(patch).every(k=>k==="emotionMinutes"||Object.hasOwn(preferences,k))){
          for(const [k,val] of Object.entries(patch)){
            if(k==="emotionMinutes")proposed.emotionMinutes=val;
            else proposed.overrides[k]=val;
          }
          if(settings(proposed)){
            draft=proposed;
            inform("已回填这位群友的草稿，未修改开关。核对后再保存。");
            return;
          }
        }
        inform("当前范围或版本与记录不一致，未回填草稿。",true);
      }
    } else {
      const current=group(),who=member();
      freshPage(current?.group||"",who?.person||"");
    }
  }
  function inform(msg, error=false) {feedback=msg; failed=error;}
  function error(e, uncertain=false) {
    if ([401,403].includes(e?.status)) {state=null;freshPage("","");}
    stale=stale || e?.status===409 || (!!state && uncertain && ![400,422,423,429].includes(e?.status));
    inform(message(e),true);
  }
  async function load() {
    if (busy || !live()) return;
    const ticket=++loadN, initial=!state&&!failed;
    busy="read"; pending=null;invalidate();inform("");
    render();
    try {
      const data=await ctx.rawReq("GET",endpoint);
      if (!live()||ticket!==loadN) return;
      adopt(data,!state);
    } catch(e) {
      if (!live()||ticket!==loadN) return;
      error(e,true);
    }
    if (live()&&ticket===loadN) {busy="";render(initial?null:"refresh");}
  }
  function cancelTimer() {clearTimeout(timer);timer=undefined;}
  // Re-read independently of the save flow. Switching tabs must never post a
  // draft or silently rebase it over a newer revision for the same member.
  let resume,waitingForResume=false;
  function stopResume(){
    resume?.abort();
    resume=null;
  }
  function visibility(){
    stopResume();
    if(host.ownerDocument?.hidden){cancelTimer();waitingForResume=true;return}
    ticker();
    if(waitingForResume)void recheck();
  }
  async function recheck(){
    if(!live()||host.ownerDocument?.hidden||busy||pending)return;
    waitingForResume=false;
    if(stale||!state)return;
    const controller=resume=new AbortController(),base=state,ticket=loadN;
    const current=()=>live()&&state===base&&ticket===loadN&&resume===controller&&
      !controller.signal.aborted&&!host.ownerDocument?.hidden;
    const badge=host.querySelector("[data-sx-scene-badge]");
    if(badge){badge.classList.remove("sg-active");badge.textContent="核对中"}
    try{
      const response=await ctx.rawReq("GET",endpoint,undefined,controller.signal);
      if(!current()||busy||stale)return;
      if(pending){waitingForResume=true;return}
      const next=checkData(response);
      if(next.revision<base.revision)throw Error("older");
      const m=member(), g=next.groups.find(x=>x.group===groupKey);
      const same=g?.members.find(x=>x.person===personId);
      const lost=!!m&&(!same||same.blocked||same.stale||m.configured&&!same.configured);
      if(!next.ready||lost){
        adopt(next,false);
        inform("群或成员状态有变化，请重新核对。",true);
      }else if(dirty()&&(next.revision!==base.revision||
         JSON.stringify(settings(same?.settings))!==JSON.stringify(settings(m?.settings)))){
        stale=true;invalidate();
        inform("其他页面更新了设置。已保留草稿，需刷新核对。",true);
      }else{
        const preserve=dirty();
        state=next;viewTime=Date.now();
        if(!preserve)draft=settings(member()?.settings);
        if(!g){groupKey="";personId=""}
        if(m&&!same)personId="";
        invalidate();
      }
    }catch(e){
      if(!current()||busy)return;
      if(pending){waitingForResume=true;return}
      invalidate();error(e,true);
      if(state)stale=true;
    }finally{
      if(resume===controller){
        resume=null;
        if(live()&&!host.ownerDocument?.hidden&&loadN===ticket&&!busy&&!pending){
          const focus=host.ownerDocument?.activeElement;
          render(focus&&host.contains(focus)?focus.dataset?.key||focus.dataset?.action:null);
        }
      }
    }
  }
  function sceneInfo(g,clock) {
    const scene=g?.scene;
    if(!scene){
      const loaded=member()?.active===true&&readStatus(state)[0]==="ok";
      return {message:(loaded?"手帐模块已就绪。":"")+"当前版本缺少本群场景，请到本群设置核对。",blocked:true,label:loaded?"待核对":"待生效",left:0};
    }
    const left=scene?.until-clock;
    const sceneState=Number.isSafeInteger(scene?.until)&&left>0?scene.state:"pending";
    const limit={mention:"仅点名",night:"夜间安静",quiet:"临时安静"};
    const valid=Object.hasOwn(limit,sceneState);
    const message=sceneState==="open"?"":valid
     ?"本群处于「"+limit[sceneState]+"」，暂不使用或学习相处偏好。设置可以保存，恢复正常接话后再核对。"
     :"群场景尚待核对。设置可以保存，稍后刷新查看当前是否可用。";
    return {message,blocked:sceneState!=="open",label:valid?"本群暂缓":"待核对",left:sceneState==="pending"?0:left};
  }
  function ticker() {
    cancelTimer();
    const m=member(), part=host.querySelector("[data-mood]");
    if (!live() || host.ownerDocument?.hidden || !state) return;
    const clock=now(),scene=sceneInfo(group(),clock);
    const note=host.querySelector("[data-sx-scene-policy]");
    const badge=host.querySelector("[data-sx-scene-badge]");
    if(note&&scene.blocked&&!stale){
      note.hidden=false;
      if(note.textContent!==scene.message)note.textContent=scene.message;
      if(badge){
        badge.classList.remove("sg-active");
        if(badge.textContent!==scene.label)badge.textContent=scene.label;
      }
    }
    if (m&&part)part.innerHTML=moodBlock(m,clock);
    const row=m?.view?.mood;
    let next=scene.left>0?scene.left:Infinity;
    if (part&&m&&moodInfo(row,clock)) {
      const left=row.until-clock, half=(row.until+row.at)/2-clock;
      next=Math.min(next,left,(left%60000)||60000,half>0?half:60000,30000);
    }
    if(Number.isFinite(next)){
      timer=setTimeout(ticker,Math.max(40,next));
      timer?.unref?.();
    }
  }
  function clearTrial() {
    invalidate();
    const result=host.querySelector("[data-trial-result]");
    if (result) result.innerHTML="";
    sync();
  }
  async function runTrial() {
    if (!live() || busy || stale || pending || trial.wait || !previewable() || !trial.line.trim()) return;
    invalidate();
    const ticket=previewN;
    trial.wait=true;
    sync();
    const body={action:"preview",confirm:true,revision:state.revision,group:groupKey,person:personId,settings:settings(draft),event:{text:trial.line.trim()}};
    const box=host.querySelector("[data-trial-result]");
    box.textContent="";
    try {
      const reply=await ctx.rawReq("POST",endpoint,body);
      if (!live()||ticket!==previewN) return;
      if (reply?.preview!==true || !reply.view) throw new Error("bad preview");
      trial.result={...reply,includeGrowth:body.settings.relationship};
    } catch(e) {
      if (!live()||ticket!==previewN) return;
      if ([401,403,409].includes(e?.status)) {invalidate();error(e);render("refresh");return;}
      trial.result={error:message(e)};
    }
    if (!live()||ticket!==previewN) return;
    trial.wait=false;
    box.innerHTML=previewResult(trial.result);
    sync();
  }
  async function write(action) {
    const m=member();
    if (!live() || busy || stale || !m || !state.ready) return;
    if (action==="set" && (!dirty()||issue()||m.blocked)) return;
    if (action==="pause" && !m.settings.enabled) return;
    if (Object.hasOwn(controls,action) && (dirty()||!canClear(m,action))) return;
    const original=state.revision;
    const body={action:action==="pause"?"set":action,confirm:true,revision:original,group:groupKey,person:personId};
    if (action==="set") body.settings=settings(draft);
    if (action==="pause") body.settings={...settings(m.settings),enabled:false};
    const ticket=++loadN;
    invalidate();pending=null;busy="save";inform("");render();
    try {
      const reply=await ctx.rawReq("POST",endpoint,body);
      if (!live()||ticket!==loadN) return;
      // Updated servers return a change marker. Confirm the committed version
      // independently before clearing the editor after a confirmed save.
      const check=reply?.change && body.action==="set" ? await ctx.rawReq("GET",endpoint) : reply;
      if(!live()||ticket!==loadN)return;
      if(reply?.change && body.action==="set" && (check?.revision!==reply?.revision||!verified(check?.groups?.find(g=>g.group===body.group)?.members?.find(p=>p.person===body.person),body))){
        throw Object.assign(new Error("readback conflict"),{status:409});
      }
      adopt(check,false);
      const updated=member();
      if (state.revision<=original || !verified(updated,body)) {
        stale=true;
        inform("返回的状态与操作不一致。请先刷新核对。",true);
      } else {
        const ok=action==="set"?"设置已保存":action==="pause"?"手帐已暂停":controls[action][0]+"完成";
        if(/^[a-f0-9]{24}$/.test(reply.change?.id))editLink=reply.change.id;
        inform(ok+"。"+(reply.change?.unavailable?"改动记录未能写入，请勿重复保存。":""));ctx.toast?.(ok);
      }
    } catch(e) {if (!live()||ticket!==loadN) return;error(e,true);}
    if (live()&&ticket===loadN) {busy="";render(failed?"refresh":"notice");}
  }

  function sync() {
    if (!draft || !live()) return;
    const hold=!!busy||!!pending||stale;
    const changed=dirty(), warning=issue();
    const bar=host.querySelector("[data-footer]");
    if (!bar) return;
    bar.hidden=!changed;
    const status=bar.querySelector("span");
    status.classList.toggle("sg-error",!!warning||stale);
    status.textContent=busy==="save"?"正在保存…":stale?"版本已变，刷新后再保存。":warning||"有尚未保存的选择";
    button("save").disabled=hold||!changed||!!warning||!!member()?.blocked;
    button("cancel").disabled=hold||!changed;
    const run=button("preview");
    if (run) {
      run.disabled=hold || trial.wait || !previewable() || !trial.line.trim();
      run.textContent=trial.wait?"试演中…":"试演";
      host.querySelector("[data-trial-desc]").textContent=previewable()
        ?"按回车也能试演。":"先启用手帐并选好记录内容，无需保存即可试演。";
    }
    for (const k of Object.keys(controls)) {
      const el=button(k);
      if (el) el.disabled=hold||changed||!canClear(member(),k);
    }
  }
  function confirmation(m) {
    const [title,body]=Object.hasOwn(controls,pending.action)?controls[pending.action]:
      ["放弃未保存的改动",pending.action==="reload"?"将重新读取最新的设置。":"切换后，当前草稿会被丢弃。"];
    return `<section class="sg-confirm" role="alertdialog" aria-label="${title}" aria-describedby="sg-confirm-text">
      <strong>${title}？</strong>
      <p id="sg-confirm-text">${m?`${esc(text(group().name,"当前群",36))} · ${esc(personLabel())}。`:""}${body}</p>
      <div><button type="button" data-action="keep" class="sg-button">取消</button>
        <button type="button" data-action="confirm" class="sg-button sg-danger">${Object.hasOwn(controls,pending.action)?"确认"+title:"放弃改动"}</button></div></section>`;
  }
  function content() {
    const g=group(),m=member();
    const hold=!!busy||!!pending, locked=hold||stale;
    const [tone,title,explanation]=stale?["warn","需要刷新","这里仍是上次读到的状态，刷新后才能继续操作。"]:readStatus(state);
    const selectors=state.ready && state.groups.length ? `<div class="sg-scopes">
      ${selector("group","群聊",state.groups,"group",groupKey,names(state.groups,"群聊"),locked)}
      ${selector("member","群友",g?.members||[],"person",personId,names(g?.members||[],"群友"),locked)}
      </div>`:"";
    const scene=sceneInfo(g,now());
    const intro=`<div class="sg-runtime sg-${tone}" role="status">
      <strong>${ic(tone==="ok"?"checkCircle":"clock")}${title}</strong><span>${esc(explanation)}</span></div>${selectors}
      ${g?`<p class="sg-blocked" role="status" data-sx-scene-policy ${scene.blocked&&!stale?"":"hidden"}>${esc(scene.message)}</p>`:""}`;
    if (!m) {
      const msg=!state.ready?"暂时看不到相处记录":!state.groups.length?"还没有可选的群":
        !g?"请选择群聊":!g.members.length?"这个群还没有可选的成员":"请选择一位群友";
      return `${intro}<section class="sg-empty">${plant(0)}<h2>${msg}</h2>
        <p>只有已获授权的群和实验室记录过的成员会出现在这里。</p>
        <a class="sg-button" href="#/persona#conversation-lab/groups">去看看实验室范围 ${ic("chev")}</a></section>`;
    }
    const sceneRelevant=m.settings.enabled&&!m.blocked&&!m.reason&&!m.stale&&!stale;
    const active=sceneRelevant&&!scene.blocked&&m.active===true&&tone==="ok";
    const label=stale?"待核对":m.blocked||(m.settings.enabled&&m.reason)?"使用受限":m.stale?"待重建":m.configured===false?"未启用":!m.settings.enabled?"已暂停":scene.blocked?scene.label:active?"已就绪":"待生效";
    return `${intro}
      ${pending?confirmation(m):""}
      <div class="sg-who"><b>${esc(personLabel())}</b><span ${sceneRelevant?"data-sx-scene-badge":""} class="sg-badge ${active?"sg-active":""}">${label}</span>
       ${!m.blocked?`<button type="button" class="sg-link sx-sg-try" data-action="try-first"${flag(locked)}>${ic("play")}试一句</button>`:""}
       ${m.settings.enabled&&!m.blocked?`<button type="button" class="sg-link" data-action="pause"${flag(locked||dirty())}>暂停手帐</button>`:""}</div>
      ${m.stale?`<div class="sg-blocked"><p>实验室中的成员资料已重置。旧记录未沿用，可忘记旧手帐，或在允许时从头设置。</p></div>`:""}
      ${m.blocked?`<div class="sg-blocked">
        <p>${esc(text(m.reason,"这位成员已退出或当前群未允许记录。"))}</p>
        <a href="#/persona#conversation-lab/groups">查看允许范围 ${ic("chev")}</a>
        ${m.settings.enabled?`<button type="button" data-action="pause" class="sg-button"${flag(locked)}>暂停手帐</button>`:""}
        </div>`:""}
      <div class="sg-grid">
        <div class="sg-side">
          ${growth(m,now())}
          <p class="sg-note">${ic("lock")}<span>只在本群里记相处方式，不留聊天原文。星野仍按原有规则决定是否接话。</span></p>
        </div>
        <div class="sg-main">
          ${form(m,draft,locked)}
          ${!m.blocked?rehearsal(trial,previewable(),locked):""}
          ${management(m,opened,locked,dirty())}
        </div>
      </div>
      <div class="sg-footer" data-footer hidden><span role="status"></span>
      ${stale?`<button type="button" data-action="reload" class="sg-button"${flag(hold)}>重新核对</button>`:""}
      ${!m.blocked?'<button type="button" data-action="try-first" class="sg-button">试一句</button>':""}
      <button type="button" data-action="cancel" class="sg-button">撤销</button>
      <button type="button" data-action="save" class="sg-button sg-primary">保存设置</button></div>`;
  }
  function render(focus) {
    if (!live()) return;
    if(waitingForResume&&!busy&&!pending&&!host.ownerDocument?.hidden)
      queueMicrotask(()=>{if(waitingForResume)void recheck()});
    const main=state ? content() : busy ? `<div class="sg-empty" role="status">正在打开相处手帐…</div>`:"";
    host.innerHTML=`<div class="sg-book">
      <header class="sg-top">
        <a href="${esc(fromChat || (ctx.fromChanges?"#/changes":"#/persona"))}" class="sg-back" aria-label="${fromChat?"返回群会话":ctx.fromChanges?"返回改动记录":"返回性格与对话"}">${ic("back")}</a>
        <div><h1>相处手帐</h1><p>仅对选定群里的这位成员生效。<a class="sx-history-link" href="#/changes">改动记录</a></p></div>
        <button type="button" data-action="refresh" class="sg-button"${flag(busy||pending)}>${ic("refresh")}刷新</button>
      </header>
      ${feedback?`<div class="sg-feedback ${failed?"sg-error":""}" data-key="notice" tabindex="-1" role="${failed?"alert":"status"}">${esc(feedback)}${editLink&&!failed?` <a class="sx-history-link" href="#/changes/${editLink}">查看本次记录</a>`:""}${failed&&!state?' <a href="#/persona#conversation-lab">查看拟人化实验室</a>':""}</div>`:""}
      ${main}</div>`;
    sync();
    ticker();
    if (focus) {
      const el=field(focus)||button(focus);
      el?.focus?.({preventScroll:true});
      if (focus==="keep" || focus==="refresh" && failed) el?.scrollIntoView?.({block:"center",behavior:"instant"});
    }
  }
  function changeTarget(target) {
    invalidate();
    if (dirty()) {pending=target;render("keep");}
    else apply(target);
  }
  function apply(target) {
    pending=null;
    if (target.action==="reload") return void load();
    if (target.action==="pick") {
      freshPage(target.group,target.person);
      render(target.key);
      return;
    }
    void write(target.action);
  }
  function changed(e) {
    const el=e.target,key=el?.dataset?.key;
    if (!key || el.disabled || busy || pending || !live()) return;
    if (key==="group" || key==="member") {
      const groupSwap=key==="group";
      const list=groupSwap?state.groups:group()?.members;
      const item=/^\d+$/.test(el.value)?list?.[Number(el.value)]:null;
      if (!item || (groupSwap?item===group():item===member())) return;
      return changeTarget({action:"pick",key,group:groupSwap?item.group:groupKey,person:groupSwap?(ctx.requirePick||ctx.groupKey||ctx.personId?"":item.members[0]?.person||""):item.person});
    }
    if (!draft || stale || member().blocked) return;
    if (key==="line" || key==="emotionMinutes") return edited(e);
    if (key==="enabled"||switches.includes(key)) {
      draft[key]=el.checked;
      if ((!draft.emotion||!draft.enabled) && (!integer(draft.emotionMinutes)||draft.emotionMinutes<5||draft.emotionMinutes>120))
        draft.emotionMinutes=member().settings.emotionMinutes;
    } else if (Object.hasOwn(preferences,key)&&Object.hasOwn(preferences[key][1],el.value)) draft.overrides[key]=el.value;
    else return;
    invalidate(); inform("");render(key);
  }
  function edited(e) {
    const el=e.target,key=el?.dataset?.key;
    if (!live() || !draft || !key || el.disabled || busy || pending || stale || member()?.blocked) return;
    if (key==="line") trial.line=el.value;
    else if (key==="emotionMinutes") {
      draft.emotionMinutes=Number(el.value);
      if (feedback && dirty()) { inform(""); field("notice")?.remove(); }
    }
    else return;
    const pause=button("pause");
    if (pause) pause.disabled=dirty();
    clearTrial();
  }
  function clicked(e) {
    const el=e.target?.closest?.("[data-action]");
    if (!el || !host.contains(el) || !live() || busy || el.disabled) return;
    const action=el.dataset.action;
    if (pending) {
      if (action==="keep") {const target=pending;pending=null;render(target.key||target.action);}
      if (action==="confirm") apply(pending);
      return;
    }
    if (action==="refresh" || action==="reload") return changeTarget({action:"reload",key:"refresh"});
    if (stale || !member()) return;
    if(action==="try-first"){
      if(!member().blocked){
        field("line")?.scrollIntoView?.({block:"center"});
        field("line")?.focus?.({preventScroll:true});
      }
      return;
    }
    if (action==="cancel") {
      draft=settings(member().settings); invalidate();inform("");render("enabled");
    } else if (action==="sample") {
      const line=examples[Number(el.dataset.n)];
      if (line) {trial.line=line;field("line").value=line;clearTrial();field("line").focus?.();}
    } else if (action==="preview") void runTrial();
    else if (action==="save") void write("set");
    else if (action==="pause") void write("pause");
    else if (Object.hasOwn(controls,action) && !dirty() && canClear(member(),action)) {
      invalidate();pending={action};opened=true;render("keep");
    }
  }
  function keys(e) {
    if (!live() || e.isComposing || e.keyCode===229) return;
    if (e.key==="Escape" && pending) {
      e.preventDefault();button("keep")?.click();
    }
    if (e.key==="Enter" && e.target?.dataset?.key==="line" && !e.repeat) {
      e.preventDefault();void runTrial();
    }
  }
  function toggled(e) {if (e.target?.matches?.(".sg-manage")) opened=e.target.open;}
  function cleanup() {
    if (disposed) return;
    disposed=true;loadN++;invalidate();cancelTimer();stopResume();
    host.removeEventListener("click",clicked);
    host.removeEventListener("input",edited);
    host.removeEventListener("change",changed);
    host.removeEventListener("keydown",keys);
    host.removeEventListener("toggle",toggled,true);
    host.ownerDocument?.removeEventListener("visibilitychange",visibility);
    if (mounts.get(host)===cleanup) mounts.delete(host);
    if (host._socialDirty===dirty) delete host._socialDirty;
    state=null;draft=null;trial.line="";
  }
  mounts.set(host,cleanup);
  host._socialDirty=dirty;
  host.addEventListener("click",clicked);
  host.addEventListener("input",edited);
  host.addEventListener("change",changed);
  host.addEventListener("keydown",keys);
  host.addEventListener("toggle",toggled,true);
  host.ownerDocument?.addEventListener("visibilitychange",visibility);
  await load();
  return cleanup;
}

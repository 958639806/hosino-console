import {ic} from "./icons.js?v=2026.12.28.2";
import {behaviorNames} from "./persona-rehearsal-rules.js?v=2026.12.28.2";

// The two drafts live in their original editors. Keep the judge local until the
// owner explicitly requests a pair. Never serialize editor or runtime objects.
const path="/api/fun/persona-compare";
const features=Object.keys(behaviorNames);
const own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
const flag=v=>typeof v==="boolean";
const integer=(n,hi)=>Number.isInteger(n)&&n>=0&&n<=hi;
const ownChoice=(value,choices)=>choices.includes(value);
function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(k=>own(b,k)&&same(a[k],b[k]));
}
const hints={enabled:"拟人化",scopeOn:"范围开关",shared:"私聊常驻规则",opinion:"有主见",
  dontKnow:"老实说不知道",lifeDay:"生活状态",favourTone:"熟悉程度",quirk:"口癖",
  labOn:"实验室",labScope:"实验范围"};
const refresh="设置或草稿有变化。请关闭试聊，在原页核对后重新打开。";
const plain="请输入 1 至 240 字的例句，去掉首尾空格、换行和结构标记。";
const unsupported="这个场景只支持本地规则预演。可换一句直接说给对方听的话。";
const privateText=/(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|\b(?:sk-|gh[pousr]_|github_pat_|Bearer\s+)[a-z0-9_.-]{8,}|(?:password|token|api[_ -]?key|密钥|密码)\s*[=:：]|:\/\/[^\s/@]+:[^\s/@]+@)/i;
const noChange="还没有影响这句语气的草稿。比如，先改「有主见」的坚持程度，暂时不要保存，再回来试聊。";
const messages={
  400:"这两版没有可比较的语气差异，或例句不适合试聊。请换句话或调整设置。",
  401:"登录已失效。请重新登录后打开试聊。",
  403:"当前账号或场景不能使用订阅试聊。",
  404:"此版本尚未接入订阅试聊。仍可比较本地规则。",
  409:refresh, 423:"试聊暂时暂停。仍可比较本地规则。",
  429:"上一次试聊尚未结束，或请求太频繁。请稍后再试。",
  503:"订阅暂不可用。请检查订阅连接，或先比较本地规则。",
  504:"等待回复超时，未自动重试。可稍后再试。"
};

// Mirrors the server's projectCompare shape. In particular opt-outs, phrases,
// group membership, user names, credentials, notes and transcripts are absent.
export function compareShape(cfg,scope){
  const h=cfg?.h,lab=cfg?.lab,dm=scope==="private";
  if(!dm&&!/^group:[a-f0-9]{32}$/.test(scope))return null;
  if(!flag(h?.enabled)||!flag(lab?.enabled)||!flag(lab?.private)||!Array.isArray(lab?.groups))return null;
  if(!["opinion","dontKnow","lifeDay","favourTone","quirk","applyToPrivate","applyToMain","c2c"]
      .every(k=>flag(h[k]?.enabled)))return null;
  const g=h.perGroup?.[dm?"private:owner":scope];
  if(!ownChoice(h.opinion.strength,["gentle","firm"])||
     !Array.isArray(h.quirk.phrases)||!Number.isFinite(h.quirk.probability)||
     h.quirk.probability<0||h.quirk.probability>1)return null;
  const picked={};
  for(const k of features){
    const f=lab.features?.[k];
    if(!flag(f?.enabled)||!integer(f.probability,100)||!integer(f.cooldownMin,1440))return null;
    picked[k]={enabled:f.enabled,probability:f.probability,cooldownMin:f.cooldownMin};
  }
  return {
    enabled:h.enabled, scopeOn:g?.enabled!==false,
    shared:!dm||h.applyToPrivate.enabled||h.applyToMain.enabled,
    opinion:h.opinion.enabled&&g?.opinion!==false?h.opinion.strength:"off",
    dontKnow:h.dontKnow.enabled&&g?.dontKnow!==false,
    lifeDay:h.lifeDay.enabled&&g?.lifeDay!==false,
    favourTone:h.favourTone.enabled&&g?.favourTone!==false,
    quirk:h.quirk.enabled&&g?.quirk!==false&&h.quirk.phrases.length>0?h.quirk.probability:0,
    labOn:lab.enabled,labScope:dm?lab.private&&(h.applyToPrivate.enabled||h.c2c.enabled)
      :lab.groups.some(id=>typeof id==="string"&&"group:"+id.toLowerCase()===scope),
    features:picked
  };
}

function editorState(editors,data,revision){
  const state=[];
  for(const edit of editors){
    if(edit.busy||edit.stale||edit.invalid)return null;
    if(edit.lab){
      if(same(edit.lab,edit.before))continue;
      if(edit.revision!==revision||!same(edit.before,data.saved.lab))return null;
      state.push({section:"conversation-lab",before:edit.before,edit:edit.lab,revision});
    }else if(edit.patch&&Object.keys(edit.patch).length){
      for(const k of Object.keys(edit.patch))if(!same(edit.before?.[k],data.saved.h?.[k]))return null;
      state.push({section:edit.section||"humanlike",edit:edit.patch});
    }
  }
  return state;
}
function changes(left,right){
  const rows=[];
  const show=v=>flag(v)?v?"开":"关":typeof v==="number"?Math.round(v*1e5)/1000+"%":
    ({off:"关",firm:"坚定",gentle:"温和"})[v]||"待核对";
  for(const [k,label] of Object.entries(hints))
    if(left[k]!==right[k])rows.push(`${label} ${show(left[k])} → ${show(right[k])}`);
  for(const k of features){
    const a=left.features[k],b=right.features[k];
    if(same(a,b))continue;
    const mod=[];
    if(a.enabled!==b.enabled)mod.push(`${show(a.enabled)} → ${show(b.enabled)}`);
    if(a.probability!==b.probability)mod.push(`${a.probability}% → ${b.probability}%`);
    if(a.cooldownMin!==b.cooldownMin)mod.push(`冷却 ${a.cooldownMin} → ${b.cooldownMin} 分`);
    rows.push(behaviorNames[k]+" "+mod.join(" · "));
  }
  return rows;
}

// A different frequency setting can produce the exact same style for this
// particular example. Do not spend a turn comparing identical instructions.
function tone(v,selected,{scope,target}){
  if(!v.enabled||!v.scopeOn)return [];
  const dm=scope==="private";
  const used=features.filter(k=>v.labOn&&v.labScope&&
    (dm?k!=="selective"&&k!=="audience":k!=="nook"&&target!=="quote")&&
    selected.includes(k)&&v.features[k].enabled&&v.features[k].probability>0);
  const regular=v.shared?[v.opinion!=="off"&&v.opinion,v.dontKnow&&"dontKnow",v.lifeDay&&"lifeDay",
    v.favourTone&&!used.includes("relationship")&&"favourTone",v.quirk>0&&(v.quirk>=.5?"often":"sometimes")]:[];
  return [...regular.filter(Boolean),...used];
}
function preview(data,s,invalid){
  if(s.mode!=="text")return {reason:"请选择「有人说话」并输入一句话。"};
  if(!s.text||s.text!==s.text.trim()||s.text.length>240||s.text.isWellFormed?.()===false||
     /[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069<>[\]{}]/u.test(s.text))
    return {reason:plain};
  if(privateText.test(s.text))return {reason:"例句可能含标识或凭证。请换一句不含私密信息的话。"};
  if(invalid)return {reason:"请先修正标出的场景条件。"};
  const dm=s.scope==="private";
  if(s.tech||(!dm&&(s.paused||s.target==="other"||!["owner","unknown","member"].includes(s.actor))))return {reason:unsupported};
  const expected=compareShape(data.saved,s.scope), draft=compareShape(data.draft,s.scope);
  if(!expected||!draft||!dm&&!data.groups.has(s.scope))return {reason:"未读到完整设置。请重新打开试聊再核对。"};
  const left=data.engine.evaluate(data.saved,s), right=data.engine.evaluate(data.draft,s);
  if([left,right].some(({rows})=>["personal","input","tech","replyGate","pause"].some(k=>rows[k]?.tone==="stop")))
    return {reason:unsupported};
  const candidates={saved:left.lab.candidates.filter(k=>features.includes(k)),draft:right.lab.candidates.filter(k=>features.includes(k))};
  const diff=changes(expected,draft);
  const body={scope:s.scope,text:s.text,prior:s.prior,target:dm?"ordinary":s.target,tech:false,expected,draft,candidates};
  if(!expected.enabled&&!draft.enabled||!expected.scopeOn&&!draft.scopeOn)return {reason:"两版都未开启这里的拟人化。可先在草稿中开启，再比较回复。"};
  if(!diff.length&&same(candidates.saved,candidates.draft)){
    if(dm&&!expected.shared&&!expected.labScope)return {reason:"当前私聊未使用这些规则。请选择已启用的群，或先在草稿中允许私聊使用。"};
    return {reason:noChange};
  }
  if(same(tone(expected,candidates.saved,s),tone(draft,candidates.draft,s)))
    return {reason:"这句用到的语气提示相同。请换个符合改动的例句，或调整「有主见」等风格。",diff};
  return {body,diff};
}

function editorLink(section){
  return section==="conversation-lab"?["conversation-lab","实验室"]:["humanlike","拟人化"];
}
function editorTarget(items,id){
  const row=items.find(x=>x.section===id);
  if(!row)return;
  if(id==="conversation-lab")
    return features.find(k=>!same(row.before.features[k],row.edit.features[k]));
  if(id==="humanlike"){
    if(own(row.edit,"enabled"))return "master";
    const setting=["opinion","dontKnow","lifeDay","favourTone","quirk"].find(k=>own(row.edit,k));
    if(setting)return setting;
    if(own(row.edit,"perGroup"))return "groups";
    if(own(row.edit,"c2c"))return "c2c";
  }
}
function answerShape(x){
  return !!x&&typeof x.text==="string"&&x.text.trim()&&x.text.length<=4096&&
    Array.isArray(x.features)&&x.features.length<=features.length&&x.features.every(k=>features.includes(k));
}
function requestId(){
  const uuid=globalThis.crypto?.randomUUID?.();
  if(!uuid)throw new Error();
  return uuid;
}
const answer=(side,code,title)=>`<article class="xy-ab-answer" data-version="${side}">
  <h4><i aria-hidden="true">${code}</i>${title}</h4>
  <p dir="auto" data-response></p><small data-effects></small></article>`;
const markup=`<section class="xy-ab-panel" aria-labelledby="xy-ab-title">
  <div class="xy-ab-head"><h3 id="xy-ab-title" tabindex="-1">同一句话，两种回法</h3><span>ChatGPT 订阅</span></div>
  <p class="xy-ab-utterance" dir="auto"></p>
  <div class="xy-ab-differences"></div>
  <p class="xy-ab-reason"></p>
  <div class="xy-ab-cards">${answer("saved","A","已保存")}${answer("draft","B","当前草稿")}</div>
  <p class="xy-ab-status" role="status" aria-live="polite"></p>
  <div class="xy-ab-decision" hidden>
    <strong>喜欢草稿的回法？</strong><p>返回原设置核对，再点「保存设置」。试聊不会替你保存。</p>
    <div class="xy-ab-links"></div>
  </div>
  <div class="xy-ab-guide" hidden>
    <button type="button" data-xy-ab-edit="humanlike">${ic("tune")}调整拟人化</button>
    <button type="button" data-xy-ab-edit="conversation-lab">调整实验室${ic("chev")}</button>
  </div>
  <p class="xy-ab-foot" id="xy-ab-privacy">生成时将例句、模拟情境和语气提示交给 ChatGPT，最多用两次订阅额度。请勿输入隐私信息。试聊不发 QQ、不写记忆，也不保证实际会触发。</p>
  <div class="xy-ab-actions">
    <button type="button" data-xy-ab-generate aria-describedby="xy-ab-privacy">${ic("sparkle")}<span>用订阅生成两份回答</span></button>
    <button type="button" data-xy-ab-cancel hidden>${ic("stop")}停止试聊</button>
  </div>
</section>`;

export function attachCompare(host,{data,revision,editors,readEditors,request,alive,edit}){
  host.innerHTML=markup;
  const q=sel=>host.querySelector(sel);
  const panel=q(".xy-ab-panel"), gen=q("[data-xy-ab-generate]"), stop=q("[data-xy-ab-cancel]");
  const reason=q(".xy-ab-reason"), status=q(".xy-ab-status"), decision=q(".xy-ab-decision");
  const links=q(".xy-ab-links"), chips=q(".xy-ab-differences"), guide=q(".xy-ab-guide");
  const initial=editorState(editors,data,revision);
  const sections=[...new Set((initial||[]).map(x=>x.section).filter(k=>["humanlike","conversation-lab"].includes(k)))];
  const cards=["saved","draft"].map(side=>q(`[data-version="${side}"]`));
  let active=false,scenario=null,bad=false,current=null,result=null,stale=false,disposed=false,checking=false,stamp=0;
  let expired=false;
  const live=()=>!disposed&&alive()&&host.isConnected;
  const unchanged=()=>initial!=null&&same(initial,editorState(readEditors(),data,revision));
  for(const section of sections){
    const [name,label]=editorLink(section),b=host.ownerDocument.createElement("button");
    b.type="button";b.dataset.xyAbReview=name;b.textContent="返回"+label+"核对";
    links.append(b);
  }
  function project(){
    if(editors.some(e=>e.invalid))return {reason:"有未通过校验的设置。请返回修正，再打开试聊。"};
    if(editors.some(e=>e.busy))return {reason:"设置正在保存。完成后请重新打开试聊。"};
    if(stale||!unchanged())return {reason:refresh};
    return preview(data,scenario,bad);
  }
  function show(note="",error=false){
    const projection=project();
    const can=!!projection.body;
    if(!can)result=null;
    panel.dataset.state=current?"busy":checking?"checking":result?"ready":error?"error":"idle";
    const sensitive=privateText.test(scenario?.text||"");
    q(".xy-ab-utterance").hidden=expired;
    q(".xy-ab-utterance").textContent=expired?"":sensitive?"当前例句已隐藏":scenario?.text||"请先输入例句";
    reason.hidden=can||expired;reason.textContent=expired?"":projection.reason||"";
    chips.replaceChildren();
    for(const label of projection.diff||[]){
      const chip=host.ownerDocument.createElement("span");chip.textContent=label;chips.append(chip);
    }
    chips.hidden=!chips.childElementCount;
    cards.forEach((card,i)=>{
      const item=result?.[card.dataset.version];
      card.querySelector("[data-response]").textContent=item?item.text.trim():current?"等待两份回复…":i?"看看改动后的语气":"看看现在的回法";
      card.querySelector("[data-effects]").textContent=item&&item.features.length?
        "试用行为 · "+item.features.map(k=>behaviorNames[k]).join("、"):"";
    });
    q(".xy-ab-cards").hidden=!can;
    decision.hidden=!result||!sections.length;
    guide.hidden=can||expired;
    for(const b of host.querySelectorAll("[data-xy-ab-review]"))b.disabled=checking;
    gen.hidden=!can||!!current;
    gen.disabled=!can||!!current||checking;
    gen.querySelector("span").textContent=result?"再用订阅生成两份":"用订阅生成两份回答";
    stop.hidden=!current;
    stop.disabled=!current;
    panel.setAttribute("aria-busy",String(!!current||checking));
    status.dataset.error=String(error||expired);
    status.textContent=expired?messages[401]:note||(checking?"正在核对最新设置…":current?"正依次生成，通常需要一点时间。":result?"已生成两份回答，仅在本次试聊中显示。":"");
    status.hidden=!status.textContent;
  }
  function cancel(ticket){
    if(!ticket)return;
    clearTimeout(ticket.timer);
    if(ticket.cancelled)return;
    ticket.cancelled=true;
    try{Promise.resolve(request("POST",path+"/cancel",{requestId:ticket.id,confirm:true})).catch(()=>{});}catch{}
  }
  function invalidate(transmit=true){
    stamp++;
    checking=false;
    result=null;
    const ticket=current;current=null;
    if(transmit)cancel(ticket);
    else if(ticket)clearTimeout(ticket.timer);
  }
  function suspend(){
    if(disposed)return;
    invalidate(false);
    stale=true;expired=true;
    if(scenario)show();
  }
  function outdated(){
    stale=true;invalidate();
    show();
  }
  async function generate(){
    if(!live()||!active||current||checking)return;
    const {body}=project();
    if(!body){show();return;}
    let id;
    try{id=requestId();}catch{show("当前浏览器无法安全发起试聊，请使用 HTTPS 页面。",true);return;}
    result=null;
    const ticket=current={id};
    ticket.timer=setTimeout(()=>{
      if(current!==ticket)return;
      invalidate();
      if(live())show(messages[504],true);
    },65000);
    show();
    stop.focus({preventScroll:true});
    try{
      const response=await request("POST",path,{confirm:true,requestId:id,...body});
      if(current!==ticket||!live()||!active)return;
      current=null;
      if(!unchanged()||!same(project().body,body)){outdated();return;}
      if(response?.ok!==true||response.source!=="subscription"||!answerShape(response.saved)||!answerShape(response.draft)){
        show("未取得完整的两份订阅回复。没有自动重试。",true);return;
      }
      const following=host.ownerDocument.activeElement===stop;
      result={saved:response.saved,draft:response.draft};
      show();
      if(following){
        const heading=q("#xy-ab-title");
        heading.focus({preventScroll:true});
        heading.scrollIntoView?.({block:"nearest",behavior:"instant"});
      }
    }catch(e){
      if(current!==ticket||!live()||!active)return;
      current=null;
      if(!e?.status||e?.status===502)cancel(ticket);
      if(e?.status===409&&/通话|拨打/.test(e.message)){
        show("通话正在连接或进行中。请在通话结束后再试。",true);return;
      }
      if(e?.status===401){suspend();return;}
      if(e?.status===409){outdated();return;}
      show(messages[e?.status]||"没能核对两份回复。请稍后重试。",true);
    }finally{
      clearTimeout(ticket.timer);
      if(live()&&active&&!current&&host.ownerDocument.activeElement===stop&&!gen.hidden)gen.focus({preventScroll:true});
    }
  }
  async function review(name){
    if(!live()||!active||!result||current||checking)return;
    if(!unchanged()){outdated();return;}
    const serial=++stamp;
    checking=true;show();
    try{
      const [human,lab]=await Promise.all([request("GET","/api/fun/humanlike"),request("GET","/api/fun/conversation-lab")]);
      if(!live()||!active||serial!==stamp)return;
      if(!unchanged()||!same(human?.params,data.saved.h)||!same(lab?.settings,data.saved.lab)||lab?.revision!==revision){
        outdated();return;
      }
      checking=false;
      show();
      edit(name,editorTarget(initial,name));
    }catch(e){
      if(!live()||!active||serial!==stamp)return;
      if(e?.status===401){suspend();return;}
      checking=false;show("未能核对最新设置，已保留草稿。请稍后再试。",true);
    }
  }
  gen.onclick=()=>void generate();
  stop.onclick=()=>{
    if(!current)return;
    invalidate();show("已请求停止，已发起的调用可能仍会消耗订阅额度。");
    if(!gen.hidden)gen.focus({preventScroll:true});
  };
  links.onclick=e=>{
    const b=e.target.closest("[data-xy-ab-review]");
    if(b&&links.contains(b)&&sections.some(k=>editorLink(k)[0]===b.dataset.xyAbReview))void review(b.dataset.xyAbReview);
  };
  guide.onclick=e=>{
    const b=e.target.closest("[data-xy-ab-edit]");
    if(b&&guide.contains(b)&&live()&&active&&!guide.hidden){
      const id=b.dataset.xyAbEdit;
      const target=id==="humanlike"&&data.draft.h?.enabled?"opinion":id==="conversation-lab"&&data.draft.lab?.enabled?"listen":undefined;
      edit(id,target);
    }
  };
  return {
    update(s,invalid,visible=true){
      if(disposed)return;
      const changed=!same(s,scenario)||invalid!==bad;
      const wasWaiting=!!current;
      if(changed||!visible&&(current||checking))invalidate();
      const wasActive=active;
      active=visible;scenario={...s};bad=invalid;
      if(active&&(changed||!wasActive||!unchanged()))show(wasWaiting&&changed?"场景已变化，已请求停止上一轮。":"");
    },
    suspend,
    dispose(){
      disposed=true;active=false;invalidate();host.replaceChildren();
    }
  };
}

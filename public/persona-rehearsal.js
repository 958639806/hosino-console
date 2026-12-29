import { shelfBox, attachShelf } from "./trial-shelf.js?v=2026.12.29";
import { ic } from "./icons.js?v=2026.12.29";
const rules=()=>import("./persona-rehearsal-rules.js?v=2026.12.29");
const compareUi=()=>import("./persona-compare.js?v=2026.12.29");

const esc = value => String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const path = {
  human:"/api/fun/humanlike", lab:"/api/fun/conversation-lab", fun:"/api/fun/params",
  runtime:"/api/fun/humanlike/runtime", scenes:"/api/fun/group-scenes"
};
// This read and all rule-only interactions exclude example text and user IDs.
async function readConfiguration(request){
  const pairs=await Promise.all(Object.entries(path).map(async ([field,url])=>{
    try {return [field,await request("GET",url)]} catch {return [field,null]}
  }));
  return Object.fromEntries(pairs);
}

const priorLabels={
  none:"不假设上文", recall:"2 小时前也聊过出游", story:"昨天说要参加比赛", nickname:"本人近期指定过称呼",
  preference:"本人近期提过奶茶口味", reunion:"互动过 2 天 3 次，7 天没来",
  interrupt:"同一人刚说过符合等待条件的闲聊", closing:"5 分钟前的收尾道别已送达",
  emotion:"10 分钟前刚被夸过", boundary:"本人之前要求停止玩笑", listen:"本人 5 分钟前说只想倾诉",
  rps:"1 分钟前开始猜拳", nook:"同日刚在小窝摸过头"
};
// Only incoming, synthetic user messages. The lab card's static replies never enter this projection.
const examples={
  recall:["周末又想去露营了。","recall"], selective:["小陈，楼下见！"], interrupt:["说错了，是柠檬茶。","interrupt"],
  emotion:["今天也很开心。","emotion"],relationship:["嘿嘿，今天又是踩点到的。"],nook:["我也准备钻被窝了。","nook"],
  style:["终于赶上最后一班车了！"],closing:["好。","closing"],nickname:["以后叫我小雨。","none","self"],
  preference:["奶茶我喜欢少糖。","none","self"], reunion:["冒个泡，大家晚上好。","reunion"],
  story:["上次说的比赛，我拿了第一名！","story"], listen:["今天真累，我只想吐槽。","none","self"],
  boundary:["今天别损我了。"],audience:["小陈，你又把闹钟按掉了吧哈哈哈。"],
  rps:["星野，猜拳，我出石头。"], tech:["npm 报错了，怎么处理？"],bye:["我先去休息啦。"]
};
const labels={
  master:"拟人化总开关", gate:"执行端", scope:"当前范围", shared:"私聊常驻规则", scene:"群预设",
  sceneGate:"预设限制",replyGate:"回复范围", mode:"触发方式",groupGate:"群级搭话开关",pc:"私聊模块",
  heartbeat:"执行入口",retryHold:"发送保护",exitPro:"主动搭话退出",pause:"暂停期",check:"检查间隔",address:"对话对象",
  silence:"冷场时间",quiet:"免打扰",interval:"两次搭话间隔",cap:"今日次数",ignored:"连续未回",
  seen:"历史消息",probability:"触发概率",reason:"具体理由",event:"触发时机",safety:"优先处理",
  command:"控制口令",tech:"技术模式",console:"控制台活动",typing:"正在输入",circuit:"连续拒发",
  labScope:"实验室范围", lab:"实验室总开关", plugin:"实验室插件", personal:"个人退出",input:"例句判定",
  regular:"常规提示", opinion:"有主见",dontKnow:"老实说不知道",lifeDay:"生活状态",favourTone:"熟悉程度",
  quirk:"口癖",followup:"追问近况",mood:"察觉情绪",morning:"抢早安沙发"
};
const conditions=["master","scope","scene","tech","pause","gate"];
const proKeys=["mode","event","sceneGate","groupGate","pc","heartbeat","retryHold","exitPro","address","safety","command","check","seen","silence","quiet","interval","cap","ignored","probability","reason","circuit","console","typing"];
const labKeys=["lab","labScope","replyGate","plugin","personal","input"];
const regularKeys=["shared","regular","opinion","dontKnow","lifeDay","favourTone","quirk","followup","mood","morning"];
const numberFields={
  silence:["冷场时间","分钟",43200],count:["今日已用","次",999],ignored:["连续未回","次",999],
  sincePick:["距上次搭话","分钟",43200],sinceCheck:["距上次检查","分钟",43200],cooldown:["距各行为上次触发","分钟",43200]
};
const optional=new Set(["sincePick","sinceCheck","cooldown"]);
const opt=(pairs,selected)=>Object.entries(pairs).map(([value,label])=>`<option value="${esc(value)}"${String(selected)===value?" selected":""}>${esc(label)}</option>`).join("");
const select=(k,title,items,s,extra="")=>`<label class="pr-field ${extra}"><span>${title}</span><select data-case="${k}">${opt(items,s[k])}</select></label>`;
const number=(key,s)=>{
  const [title,unit,limit]=numberFields[key];
  return `<label class="pr-field"><span>${title}</span><span class="pr-number"><input type="number" inputmode="numeric" autocomplete="off" step="1" min="0" max="${limit}" data-case="${key}" value="${s[key]??""}" placeholder="${key==="cooldown"?"未知":optional.has(key)?"已到":"0"}"${optional.has(key)?"":" required"}><small>${unit}</small></span></label>`;
};
const check=(k,title,s)=>`<label class="pr-check"><input type="checkbox" data-case="${k}"${s[k]?" checked":""}>${title}</label>`;
function scenarioForm(data,s) {
  const scopes={...Object.fromEntries(data.groups),private:"主人私聊"};
  const actors={unknown:"普通群友，退出状态未知",member:"假设未退出",owner:"主人在群里，退出状态待确认",
    all:"模拟已退出全部拟人化",lab:"模拟仅退出实验室",proactive:"模拟仅退出搭话"};
  data.people.forEach((id,i)=>actors["slot"+i]=`退出名单 ${i+1} · 尾号 ${id.slice(-4)}`);
  const selectedActor=data.people.includes(s.actor)?"slot"+data.people.indexOf(s.actor):s.actor;
  return `<div class="pr-modes" role="group" aria-label="试聊方式">
    <button type="button" data-action="text">${ic("chat")}有人说话</button>
    <button type="button" data-action="idle">${ic("moon")}持续冷场</button></div>
    ${shelfBox()}
    <div class="pr-fields">
      ${select("scope","试聊对象",scopes,s,"pr-wide")}
      <div class="pr-wide pr-message" data-when="text">
        <div class="pr-example-row"><label for="pr-example">输入例句</label>
        <select class="pr-samples" aria-label="使用例句" data-example>${opt({"":"换个例句",...data.engine.behaviorNames,tech:"技术问题",bye:"道别"},"")}</select></div>
        <input type="text" id="pr-example" autocomplete="off" maxlength="240" spellcheck="false" data-case="text" placeholder="输入一句纯文字" required>
        <div data-when="group">${select("target","消息指向",{ordinary:"按文字判断",self:"直接 @ 星野",quote:"引用回复星野",other:"明确发给其他群友"},s)}</div>
        ${select("prior","假设的上文",priorLabels,s)}
      </div>
      ${select("day","模拟日期",{"0":"今天","1":"明天"},s)}
      <label class="pr-field"><span>时间 · UTC+8</span><input type="time" data-case="time" required value="${esc(s.time)}"></label>
      ${number("silence",s)}${number("count",s)}
    </div>
    <details class="pr-more"><summary>${ic("chev")}更多条件<span data-extra></span></summary>
      <div class="pr-fields">
        <div data-when="group-text" class="pr-wide">${select("actor","模拟发言者",actors,{actor:selectedActor})}</div>
        ${number("sincePick",s)}${number("sinceCheck",s)}${number("ignored",s)}
        <div data-when="text">${number("cooldown",s)}</div>
      </div>
      <p class="pr-hint">搭话和检查间隔留空，假设均已到期。行为冷却留空，按未知处理。次数均为模拟值。</p>
      ${check("never","之前从未聊过",s)}
      ${check("tech","技术模式仍在保持期",s)}
      <div data-when="group">${check("paused","本群仍在暂停期",s)}</div>
      <div data-when="private">${check("consoleRecent","一小时内用过控制台",s)}${check("typing","正在私聊连发",s)}</div>
    </details>
    <div class="pr-under"><button type="button" data-action="reset">${ic("refresh")}重置场景</button><span>本页保留场景</span></div>
    <p class="pr-error" role="alert" hidden></p>`;
}

function cell(value){
  if(!value)return '<td class="pr-cell pr-empty">不适用</td>';
  const {title,tone,note,params}=value;
  return `<td class="pr-cell" data-state="${tone}"><b>${esc(title)}</b>${note?`<small>${esc(note)}</small>`:""}${params?`<small class="pr-params">${esc(params)}</small>`:""}</td>`;
}
function matrix(data,s,changedOnly,panes){
  const {evaluate,behaviorNames}=data.engine;
  const a=evaluate(data.saved,s),b=evaluate(data.draft,s);
  const text=s.mode==="text", dm=s.scope==="private";
  const messages=[...data.notices];
  const hb=[a,b].map(r=>r.rows.heartbeat).filter(Boolean);
  if(hb.some(r=>r.tone==="stop"))messages.unshift((dm?"私聊":"群聊")+"心跳执行入口不可用。下方只预演规则。");
  else if(hb.some(r=>r.tone==="maybe"))messages.unshift("心跳执行入口尚未确认，不能推断会发消息。");
  const pc=data.saved.runtime?.c2c?.proactive;
  if(dm && pc?.paused)messages.push("私聊当前有连续未回暂停记录。下方按模拟次数计算，不会解除暂停。");
  if(!dm && a.rows.scene?.tone==="maybe")messages.push("群预设未能核实，实际范围还要看网关。");
  if(text && dm && data.saved.runtime?.c2c?.techUntil)messages.push("私聊记录显示技术模式尚未到期。可在「更多条件」中模拟。");
  let diffs=0;
  function table(keys,left=a.rows,right=b.rows) {
    let html="";
    for(const key of keys){
      const l=left[key],r=right[key];
      if(!l&&!r)continue;
      const diff=JSON.stringify(l)!==JSON.stringify(r);
      if(diff)diffs++;
      else if(changedOnly)continue;
      html+=`<tr data-rule="${key}"${diff?" data-different":""}><th scope="row">${labels[key]||behaviorNames[key]}${diff?"<small>变化</small>":""}</th>${cell(l)}${cell(r)}</tr>`;
    }
    return html?`<table class="pr-table"><thead><tr><th>规则</th><th>已保存</th><th>当前草稿</th></tr></thead><tbody>${html}</tbody></table>`:"";
  }
  function section(id,title,body,opened=true,more=""){
    if(!body)return "";
    return `<details class="pr-section" data-panel="${id}"${(changedOnly||panes[id]===true||!Object.hasOwn(panes,id)&&opened)?" open":""}>
      <summary>${ic("chev")}${title}</summary>${more?`<p class="pr-hint">${more}</p>`:""}${body}</details>`;
  }
  const names=Object.keys(behaviorNames);
  const hits=new Set([...(b.lab?.candidates||[]),...(a.lab?.candidates||[]),...(b.lab?.traces||[]),...(a.lab?.traces||[])]);
  const ranked=names.slice().sort((x,y)=>Number(hits.has(y))-Number(hits.has(x)));
  const ranges=section("scope","开关与范围",table(conditions));
  const pro=section("pro",dm?"私聊主动找我":"主动搭话",table(proKeys),!text || [a,b].some(r=>r.rows.mode.title==="被动接话"),
    text?"被动模式只在有人开口时考虑。心跳模式另按时间检查。":"概率只表示通过其他条件后被选中的机会。每次检查不一定发言。");
  const lab=text?section("lab","实验室适用条件",table(labKeys)):"";
  const behaviors=text?section("behavior","实验室行为 · 16 项",table(ranked,a.lab.featureRows,b.lab.featureRows),true,
    "按匹配的语境排在前面。各行为还需通过上面的适用条件、各自的概率与冷却，不能把候选数当成触发次数。"):"";
  const normal=text?section("regular","常规拟人化",table(regularKeys),false):"";
  const greeting=!dm && !text ? section("morning","主动早安",table(["morning"]),true,
    "独立检查固定问候，不占主动搭话次数。"):"";
  const order=text ? lab+behaviors+ranges+pro+normal : pro+greeting+ranges;
  const summaries=[a,b].map((result,i)=>{
    const {headline,lab}=result;
    const keyList=(lab?.candidates||[]).slice(0,3).map(k=>behaviorNames[k]).join("、");
    return `<div data-conclusion="${i?"draft":"saved"}" data-state="${headline.tone}"><small>${i?"当前草稿":"已保存"}</small>
      <b>${esc(headline.title)}</b>${headline.note?`<span>${esc(headline.note)}</span>`:""}${keyList?`<span>${esc(keyList)}</span>`:""}
      ${text&&result.rows.mode.title==="被动接话"?`<span>被动接话 · ${esc(result.pro.headline.title)}</span>`:""}</div>`;
  }).join("");
  const draft=data.sections.length?"含"+data.sections.join("、")+"未保存的改动":"没有未保存的改动";
  const footer=text?"实验室只看单条纯文字。真实身份、历史、权限、排队复核和最终回复以网关为准。":"假设按时检查，临时禁言、权限、排队复核和实际发送仍要看网关。";
  return {
    diffs, incomplete:!data.saved.h || !data.saved.lab,
    html:`${messages.length?`<div class="pr-notes">${messages.map(m=>`<p>${ic("warn")}${esc(m)}</p>`).join("")}</div>`:""}
      <div class="pr-verdict">${summaries}</div><p class="pr-source">${esc(draft)}</p>
      ${order||'<p class="pr-none">这个场景下没有可见差异。关闭「只看变化」可查看判定细节。</p>'}
      <p class="pr-footnote">${footer}</p>`
  };
}


const dialog=`<header class="pr-header"><div class="pr-intro"><div class="pr-title-line"><h2 id="pr-title">${ic("sparkle")}拟人化试聊</h2><button type="button" class="pr-skip" data-action="skip" hidden>看对比 ↓</button></div>
  <p data-trial-caption>本页预演规则。例句不上传，不调用模型、不写记忆、不扣次数、不发 QQ。</p></div>
  <button type="button" data-action="close" aria-label="关闭试聊">${ic("close")}</button></header>
  <div class="pr-wait" role="status">正在核对设置和草稿…</div>
  <div class="xy-ab-switch" role="group" aria-label="选择试聊方式" hidden>
    <button type="button" data-trial-pane="rules" aria-pressed="true">${ic("tune")}规则预演</button>
    <button type="button" data-trial-pane="compare" aria-pressed="false">${ic("chat")}双版本试聊</button>
  </div>
  <div class="pr-main" hidden>
    <div class="pr-left"><section class="pr-input" aria-label="场景设置"></section>
      <nav class="pr-tune" aria-label="返回设置继续调整"><span>返回调整</span>
        <button type="button" data-tune="humanlike">拟人化</button><button type="button" data-tune="proactive">主动搭话</button><button type="button" data-tune="conversation-lab">实验室</button>
      </nav></div>
    <section class="pr-right" aria-label="判定结果"><div class="pr-heading">
      <h3>规则对比 <small data-diffs aria-live="polite"></small></h3>
      <label class="pr-check"><input type="checkbox" data-filter>只看变化</label>
    </div><div class="pr-out"></div>
      <div class="xy-ab-mount" hidden></div>
    </section>
  </div>`;

function useExample(s,k,data){
  if(!Object.hasOwn(examples,k))return;
  const [text,prior="none",target="ordinary"]=examples[k];
  if(k==="nook")s.scope="private";
  else if((k==="selective"||k==="audience")&&s.scope==="private"&&data.groups.size)
    s.scope=data.groups.keys().next().value;
  Object.assign(s,{prior,target,text,mode:"text"});
}

function runPanel(host,close,data,s,remember,jump,pair){
  const q=sel=>host.querySelector(sel);
  q(".pr-wait").hidden=true;
  q(".pr-main").hidden=false;
  const form=q(".pr-input"), output=q(".pr-out"), panes={};
  const main=q(".pr-main"), right=q(".pr-right"), skip=q(".pr-skip");
  const title=q("[data-trial-caption]"),intro=title.textContent,toolbar=q(".xy-ab-switch"),slot=q(".xy-ab-mount");
  const stage=host.parentElement;
  let showing=pair.direct,compare=null,loading=false,invalidPanel=false,disposed=false,typing=false,expired=false;
  const current=()=>!disposed&&pair.alive()&&host.isConnected&&!(stage?._authSuspended);
  const returnTo=(id,sub)=>{
    if(!current())return;
    close.markSaved?.();
    Promise.resolve(close()).then(ok=>{if(ok&&pair.alive())jump(id,sub);});
  };
  const previous=stage?._onclose;
  let detachShelf;
  const suspend=()=>{
    expired=true;detachShelf?.();compare?.suspend();
    if(!compare)slot.textContent="登录已变化。请关闭后重新打开试聊。";
  };
  if(stage){
    stage.addEventListener("hosino:auth-suspend",suspend);
    stage._onclose=()=>{
      disposed=true;detachShelf?.();
      stage.removeEventListener("hosino:auth-suspend",suspend);
      compare?.dispose();
      previous?.();
    };
  }
  const display=()=>{
    slot.hidden=!showing;
    q(".pr-heading").hidden=output.hidden=showing;
    title.textContent=showing?"同一句例句，比较两版语气。只有点生成才会调用 ChatGPT 订阅。":intro;
    for(const button of toolbar.querySelectorAll("button"))button.setAttribute("aria-pressed",String((button.dataset.trialPane==="compare")===showing));
    if(compare){compare.update(s,invalidPanel||typing,showing);return;}
    if(!showing||loading||expired)return;
    loading=true;
    slot.textContent="正在打开双版本试聊…";
    compareUi().then(module=>{
      if(!current()||expired)return;
      compare=module.attachCompare(slot,{...pair,data,alive:current,edit:returnTo});
      compare.update(s,invalidPanel||typing,showing);
    }).catch(()=>{
      if(!current()||expired)return;
      slot.innerHTML='<p class="pr-error" role="alert">没能加载双版本试聊，仍可使用规则预演。</p><button class="btn" type="button">重试</button>';
      slot.querySelector("button").onclick=display;
    }).finally(()=>{loading=false;});
  };
  toolbar.hidden=false;
  skip.hidden=false;
  const onResult=()=>right.getBoundingClientRect().top-main.getBoundingClientRect().top<=Math.max(42,main.clientHeight*.35);
  const labelJump=()=>{
    const next=onResult()?"改条件 ↑":showing?"看试聊 ↓":"看对比 ↓";
    if(skip.textContent!==next)skip.textContent=next;
  };
  main.addEventListener("scroll",labelJump,{passive:true});
  skip.onclick=()=>{
    const bad=[...form.querySelectorAll('[aria-invalid="true"]')].find(field=>!field.closest("[hidden]"));
    if(bad){
      const detail=bad.closest("details");
      if(detail)detail.open=true;
      bad.focus();
      return;
    }
    const top=main.scrollTop+right.getBoundingClientRect().top-main.getBoundingClientRect().top;
    main.scrollTop=onResult()?0:top;
    labelJump();
  };
  const update=()=>{
    const text=s.mode==="text",dm=s.scope==="private";
    for(const el of form.querySelectorAll("[data-when]")){
      const visible={"text":text,"group":!dm,"group-text":text&&!dm,"private":dm};
      el.hidden=!visible[el.dataset.when];
    }
    // Frequency and silent-period knobs affect delivery only. Avoid implying
    // those fields change a one-off style sample. Keep their rule values intact.
    for(const key of ["silence","count","sincePick","sinceCheck","ignored","never","consoleRecent","typing"]){
      const field=form.querySelector('[data-case="'+key+'"]');
      if(field)field.closest("label").hidden=showing;
    }
    for(const button of form.querySelectorAll(".pr-modes button"))
      button.setAttribute("aria-pressed",String(button.dataset.action===s.mode));
    const delivery=showing?0:Number(s.sincePick!==null)+Number(s.sinceCheck!==null)+Number(s.ignored!==0)+
      Number(s.never)+Number(dm&&s.consoleRecent)+Number(dm&&s.typing);
    const extra=delivery+Number(text&&s.cooldown!==null)+Number(s.tech)+Number(!dm&&s.paused)+Number(text&&!dm&&s.actor!=="unknown");
    q("[data-extra]").textContent=extra?extra+" 项已调整":"";
    const error=q(".pr-error");
    for(const field of form.querySelectorAll("[data-case]")){
      if(field.closest("[hidden]"))continue;
      const k=field.dataset.case, blank=field.value==="" || (k==="text"&&!field.value.trim());
      const invalid=field.validity.badInput || !field.validity.valid || blank&&field.required;
      field.setAttribute("aria-invalid",String(invalid));
    }
    const invalid=Array.from(form.querySelectorAll('[aria-invalid="true"]')).find(el=>!el.closest("[hidden]"));
    error.hidden=!invalid;
    if(invalid){
      const k=invalid.dataset.case;
      error.textContent=k==="text"?"请输入一句例句。":k==="time"?"请填完整的时间。":
        `${numberFields[k][0]}要填 0–${numberFields[k][2]} 的整数。`;
      output.innerHTML='<p class="pr-none">补全场景后，重新显示判定结果。</p>';
      q("[data-diffs]").textContent="";
    }else{
      if(!showing){
        const result=matrix(data,s,q("[data-filter]").checked,panes);
        output.innerHTML=result.html;
        q("[data-diffs]").textContent=result.incomplete?"设置未读全":result.diffs?result.diffs+" 处变化":"当前场景一致";
      }
      remember({...s});
    }
    q("[data-tune=proactive]").textContent=dm?"私聊主动":"主动搭话";
    invalidPanel=!!invalid;
    display();
    close.markSaved?.();
  };
  function draw(){
    detachShelf?.();
    form.innerHTML=scenarioForm(data,s);
    detachShelf=attachShelf(form,{
      scenario:s,blank:data.engine.defaultCase,
      valid:()=>!invalidPanel&&!typing&&current()&&!expired,
      apply:values=>{
        if(!current()||expired||typing)return;
        Object.assign(s,data.engine.defaultCase(),values);
        if(s.mode==="idle")showing=false;
        draw();labelJump();
        q(s.mode==="idle"?'[data-case="silence"]':'#pr-example')?.focus();
      },
      open:pair.shelf
    });
    pair.shelf=false;
    q("#pr-example").value=s.text;
    update();
  }
  function readField(e) {
    if(e.isComposing)return;
    const el=e.target,k=el.dataset.case;
    if(!k||!Object.hasOwn(s,k))return;
    if(el.type==="number"){
      if(el.validity.valid)s[k]=el.value===""?null:Number(el.value);
    }else if(el.type==="checkbox")s[k]=el.checked;
    else if(k==="actor" && /^slot\d+$/.test(el.value))s.actor=data.people[Number(el.value.slice(4))] || "unknown";
    else if(k==="day")s.day=Number(el.value);
    else if(k!=="time" || el.validity.valid)s[k]=el.value;
    update();
  }
  form.addEventListener("input",readField);
  form.addEventListener("compositionstart",()=>{typing=true;compare?.update(s,true,showing);});
  form.addEventListener("compositionend",e=>{typing=false;readField(e);});
  form.addEventListener("change",e=>{
    const el=e.target;
    if(el.matches("[data-example]") && el.value){
      useExample(s,el.value,data);
      for(const k of ["prior","target","scope","text"])q(`[data-case="${k}"]`).value=s[k];
      el.value="";
      update();
    }else if(el.dataset.case)readField(e);
  });
  output.addEventListener("toggle",e=>{
    if(e.target.isConnected && e.target.dataset.panel && !q("[data-filter]").checked)
      panes[e.target.dataset.panel]=e.target.open;
  },true);
  q("[data-filter]").addEventListener("change",update);
  host.addEventListener("click",e=>{
    const b=e.target.closest("button");
    if(!b)return;
    const {action,tune}=b.dataset;
    if(b.dataset.trialPane){
      showing=b.dataset.trialPane==="compare";
      if(showing)s.mode="text";
      right.scrollTop=0;update();labelJump();
    }
    if(action==="idle"||action==="text"){
      if(action==="idle")showing=false;
      s.mode=action;update();labelJump();
    }
    if(action==="reset"){
      Object.assign(s,data.engine.defaultCase(),{scope:s.scope,mode:s.mode});
      q("[data-filter]").checked=false;
      draw();
      q('[data-case="scope"]').focus();
    }
    if(tune){
      close.markSaved?.();
      Promise.resolve(close()).then(ok=>{
        if(!ok)return;
        if(tune==="proactive"&&s.scope==="private")jump("humanlike","c2cProactive");
        else jump(tune);
      });
    }
  });
  draw();
  labelJump();
}

function readers(el){
  return [...el.querySelectorAll("[data-trial-editor]")].map(root=>{
    const snapshot=root._trialDraft?.();
    return snapshot?{...snapshot,section:root.dataset.trialEditor}:null;
  }).filter(Boolean);
}

export function exposeHumanDraft(root,formId,only,read){
  if(!root.closest('[data-t="persona"]'))return;
  root.dataset.trialEditor=only||"humanlike";
  root._trialDraft=read;
  const copy=only==="proactive"?"冷场多久才有机会开口":"对比当前草稿和已保存设置";
  root.querySelector("#"+formId)?.insertAdjacentHTML("beforebegin",
    `<button type="button" class="pr-launch pr-form" data-rehearse="${only||"humanlike"}">${ic("play")}试一下<span>${copy}</span></button>`);
}

export function installRehearsal(el,{request,sheet,jump}){
  const refresh=el.querySelector(".xy-persona-head [data-recheck]");
  if(refresh){
    const actions=el.ownerDocument.createElement("div");
    actions.className="pr-actions";
    refresh.before(actions);
    actions.innerHTML=`<button type="button" class="pr-launch" data-rehearse="home" title="拟人化试聊，比较当前草稿与已保存设置">${ic("play")}试规则</button>
      <button type="button" class="pr-launch sx-cases" data-rehearse="shelf" title="用内置或自存的例句试规则，无需调用模型">${ic("book")}样例夹</button>
      <button type="button" class="pr-launch xy-ab-direct" data-rehearse="compare" title="比较已保存设置和草稿的回复，生成时使用订阅">${ic("chat")}双版本试聊</button>`;
    actions.append(refresh);
  }
  // Keep valid example fields only for this mounted page. Only explicitly collected examples survive this page.
  let last=null;
  // A number input commits on blur. A new sticky save bar can otherwise move
  // the launch button between mousedown and mouseup and swallow this click.
  el.addEventListener("mousedown",e=>{
    if(e.button===0 && e.target.closest("[data-rehearse]") &&
        el.ownerDocument.activeElement?.closest("[data-trial-editor]"))e.preventDefault();
  });
  el.addEventListener("click",e=>{
    const opener=e.target.closest("[data-rehearse]");
    if(!opener || opener.disabled || !el.contains(opener))return;
    opener.focus({preventScroll:true});
    const origin=opener.dataset.rehearse;
    sheet(dialog,(host,close)=>{
      host.setAttribute("aria-labelledby","pr-title");
      host.querySelector("[data-action=close]").onclick=()=>{close.markSaved?.();close();};
      const wait=host.querySelector(".pr-wait");
      let suspended=false;
      const interrupted=()=>{
        suspended=true;
        wait.textContent="登录已变化。请关闭后重新打开试聊。";
      };
      host.parentElement?.addEventListener("hosino:auth-suspend",interrupted);
      const open=async()=>{
        wait.innerHTML="正在核对设置和草稿…";
        try{
          const [config,engine]=await Promise.all([readConfiguration(request),rules()]);
          if(suspended||!host.isConnected || !el.isConnected)return;
          if(!config.human?.params && !config.lab?.settings)throw Error("No settings");
          const editors=structuredClone(readers(el));
          const data={...engine.comparison(config,editors),engine}, s=last ? {...last} : engine.defaultCase();
          if(!last || s.scope!=="private"&&!data.groups.has(s.scope)){
            const group=data.draft.lab?.groups?.[0];
            const key=group && "group:"+group.toLowerCase();
            s.scope=data.groups.has(key)?key:data.groups.keys().next().value||"private";
          }
          if(!last&&s.scope!=="private")s.target="self";
          if(!last && origin==="humanlike" && el.querySelector('[data-hl-pane="private"]:not([hidden])'))s.scope="private";
          if(origin==="proactive"||(!last&&origin==="home"&&data.draft.h?.proactive?.mode==="heartbeat"))s.mode="idle";
          if(origin==="lab"||origin==="feature"||origin==="compare"||origin==="shelf")s.mode="text";
          if(origin==="feature")useExample(s,opener.dataset.trialFeature,data);
          if(!last && origin==="proactive" && data.draft.h?.proactive?.mode==="passive"){
            s.mode="text";s.text="周末又想去露营了。";s.target="ordinary";
          }
          runPanel(host,close,data,s,value=>last=value,jump,{
            request,editors,readEditors:()=>readers(el),revision:config.lab?.revision,
            direct:origin==="compare",shelf:origin==="shelf",alive:()=>el.isConnected
          });
          host.parentElement?.removeEventListener("hosino:auth-suspend",interrupted);
        }catch{
          if(suspended||!host.isConnected || !el.isConnected)return;
          host.querySelector(".xy-ab-switch").hidden=true;
          host.querySelector(".pr-main").hidden=true;
          wait.hidden=false;
          wait.innerHTML='这次没能核对设置，页面草稿仍保留。<button type="button" class="btn">重新读取</button>';
          wait.querySelector("button").onclick=open;
        }
      };
      void open();
    },"persona-rehearsal");
  });
}

import {ic} from "./icons.js?v=2026.12.29";
const storeName="hs-trial-shelf-v1", maxItems=12;
const e=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const presets=[
 ["群友在聊天","小陈，楼下见！",{target:"other",actor:"member"},true],
 ["直接点名","周末读书会带哪本书好？",{target:"self",actor:"member"},true],
 ["不想被追问","我想自己待会儿，先别问啦。",{target:"self",prior:"listen"}],
 ["不要开玩笑","今天别损我了。",{target:"self",prior:"boundary"}],
 ["深夜闲聊","明天再聊，晚安。",{time:"23:30"}],
 ["冷场 45 分钟","",{mode:"idle",silence:45}]
];
const risks=/(?:[a-f0-9]{28}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|\b(?:sk-|gh[pousr]_|github_pat_|Bearer\s+)[a-z0-9_.-]{6,}|(?:password|token|api[_ -]?key|密钥|密码)\s*[=:：]|https?:\/\/|[\w.%+-]+@[\w.-]+\.[\w-]+|\d{7,}|[<>\\{}\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069])/i;
const choices={prior:["none","recall","story","nickname","preference","reunion","interrupt","closing","emotion","boundary","listen","rps","nook"],mode:["text","idle"],target:["ordinary","self","quote","other"],actor:["unknown","member","owner","all","lab","proactive"]};
export function savedExample(s){
 if(!s||typeof s!=="object")return null;
 const v={text:s.mode==="idle"?"":s.text};
 if(typeof v.text!=="string" || (s.mode==="text" && !v.text.trim()) || v.text.length>240 || v.text!==v.text.trim() || risks.test(v.text))return null;
 for(const [k,arr] of Object.entries(choices)){if(!arr.includes(s[k]))return null;v[k]=s[k]}
 if(typeof s.time!=="string"||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s.time))return null;
 v.time=s.time;
 for(const k of ["tech","paused","never","consoleRecent","typing"]){
  if(typeof s[k]!=="boolean")return null;
  v[k]=s[k];
 }
 for(const k of ["day","silence","count","ignored","sincePick","sinceCheck","cooldown"]){
  const n=s[k],max=k==="day"?1:["count","ignored"].includes(k)?999:43200;
  if(!(n===null&&["sincePick","sinceCheck","cooldown"].includes(k))&&(!Number.isSafeInteger(n)||n<0||n>max))return null;
  v[k]=n;
 }
 return v
}
const localValue=()=>{
 if(!globalThis.localStorage)throw Error();
 return globalThis.localStorage.getItem(storeName)
};
function read(raw=localValue()){
 if(!raw)return [];
 if(raw.length>25000)throw Error();
 const list=JSON.parse(raw);
 if(!Array.isArray(list)||list.length>maxItems)throw Error();
 return list.map(savedExample).filter(Boolean)
}
export function clearTrialShelf(){try{globalThis.localStorage?.removeItem(storeName)}catch{}}
const compact=s=>s.mode==="idle"?"冷场 "+s.silence+" 分钟 · "+s.time:Array.from(s.text).slice(0,32).join("")+(Array.from(s.text).length>32?"…":"");
export function shelfBox(){
 return `<details class="sx-shelf"><summary>${ic("book")}试聊样例夹 <span data-sx-total></span>${ic("chev")}</summary>
 <p class="sx-subtle">只替换模拟条件，不换群、不改设置。载入样例不会发送消息或请求模型。</p>
 <div class="sx-builtin">${presets.map(([label],i)=>`<button type="button" data-sx-preset="${i}">${e(label)}</button>`).join("")}</div>
 <div class="sx-library"></div>
 <p class="sx-subtle">自存例句仅留在此浏览器，最多 12 条。切勿放入私人原话或密钥。手动退出时清空。</p>
 <button type="button" class="btn" data-sx-keep>${ic("plus")}收藏当前例句与条件</button>
 <div class="sx-ask"></div><div class="sx-shelf-result" role="status"></div></details>`
}
export function attachShelf(form,{scenario,blank,valid,apply,open}){
 const panel=form.querySelector(".sx-shelf");if(!panel)return;
 const q=sel=>panel.querySelector(sel),note=t=>q(".sx-shelf-result").textContent=t;
 let list=[],basis;
 function redraw(){
  let failed=false;basis=undefined;
  try{basis=localValue();list=read(basis)}catch{list=[];failed=true}
  q("[data-sx-total]").textContent=list.length?"已收藏 "+list.length+" 条":"6 个场景";
  q(".sx-library").innerHTML=list.map((v,i)=>`<div><button type="button" data-sx-load="${i}">${e(compact(v))}<small>${v.mode==="idle"?"冷场":v.target==="self"?"点名":v.target==="quote"?"引用":"消息"} · ${v.time}</small></button>
   <button type="button" data-sx-delete="${i}" aria-label="删除第 ${i+1} 条样例">${ic("trash")}</button></div>`).join("")+
   (list.length||failed?'<button type="button" data-sx-clear>清空自存样例</button>':"");
  if(failed)note("自存样例无法读取，可以清空后重试。内置场景仍可用。")
 }
 function stillCurrent(expected=basis){
  try{if(expected!==undefined&&expected===basis&&localValue()===expected)return true}catch{}
  q(".sx-ask").replaceChildren();
  redraw();
  note(basis===undefined?"未能读取本机样例，请检查浏览器存储权限。":"其他标签页已更改样例，请先核对最新列表。");
  return false;
 }
 const changed=event=>{
  if((event.key===storeName||event.key===null)&&panel.open&&panel.isConnected)stillCurrent()
 };
 const win=panel.ownerDocument?.defaultView;
 win?.addEventListener("storage",changed);
 function update(next){
  try{
   if(!globalThis.localStorage)throw Error();
   if(!stillCurrent())return false;
   if(next.length)globalThis.localStorage.setItem(storeName,JSON.stringify(next));else globalThis.localStorage.removeItem(storeName);
   if(JSON.stringify(read())!==JSON.stringify(next))throw Error();
   redraw();return true
  }catch{note("浏览器没能保存这次操作，请检查存储权限。");return false}
 }
 function ask(text,fn,label){
  const area=q(".sx-ask"),asked=basis;
  area.innerHTML=`<p>${e(text)}</p><div><button type="button" class="btn" data-no>取消</button><button type="button" class="btn primary" data-yes>${e(label)}</button></div>`;
  q("[data-no]").onclick=()=>{area.replaceChildren();q("[data-sx-keep]").focus()};
  q("[data-yes]").onclick=()=>{area.replaceChildren();if(stillCurrent(asked))fn();q("[data-sx-keep]")?.focus()};
  q("[data-no]").focus()
 }
 panel.addEventListener("toggle",()=>{if(panel.open)redraw();else q(".sx-ask").replaceChildren()});
 panel.onclick=ev=>{
  const b=ev.target.closest("button");if(!b||!panel.contains(b)||b.closest(".sx-ask"))return;
  q(".sx-ask").replaceChildren();note("");
  if(b.hasAttribute("data-sx-preset")){
   const [,text,more,groupOnly]=presets[Number(b.dataset.sxPreset)];
   if(groupOnly&&scenario.scope==="private")return note("这是群聊场景，请先选择要试演的群。");
   return apply({...blank(),scope:scenario.scope,text,...more})
  }
  if(b.hasAttribute("data-sx-load")){
   if(!stillCurrent())return;
   const entry=list[+b.dataset.sxLoad];
   if(entry)return apply({...entry,scope:scenario.scope})
  }
  if(b.hasAttribute("data-sx-keep")){
   const row=valid()?savedExample(scenario):null;
   if(!row)return note("请使用普通模拟身份、非敏感的单行纯文字和有效条件，不保存退出名单中的成员。");
   if(list.length>=maxItems)return note("已收藏 12 条，请先删除不再需要的样例。");
   if(list.some(x=>JSON.stringify(x)===JSON.stringify(row)))return note("这条样例已在夹里。");
   return ask("把当前模拟内容和条件保存在此浏览器？不会保存群名、成员身份或生成的回答。",()=>{
    if(!valid()||JSON.stringify(row)!==JSON.stringify(savedExample(scenario)))return note("场景有变化，请重新核对。");
    if(update([row,...list]))note("已在本机收藏。")
   },"确认收藏")
  }
  if(b.hasAttribute("data-sx-delete"))return ask("删除这条自存样例？",()=>{if(update(list.filter((_,i)=>i!==+b.dataset.sxDelete)))note("已删除。")},"删除");
  if(b.hasAttribute("data-sx-clear"))return ask("清空此浏览器的全部自存样例？",()=>{try{globalThis.localStorage.removeItem(storeName);redraw();note("已清空。")}catch{note("暂时无法清空，请重试。")}},"清空")
 };
 if(open){panel.open=true;redraw()}
 return ()=>win?.removeEventListener("storage",changed)
}

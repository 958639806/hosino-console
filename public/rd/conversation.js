const safe = x => String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const valid = n=>Number.isSafeInteger(n)&&n>=0;
const number=n=>valid(n)?n.toLocaleString("en-US"):"未记录";
const usageRows = u => [["输入",u.input??u.inputInclusive],["输出",u.output??u.outputInclusive],["缓存读取",u.cacheRead],["缓存写入",u.cacheWrite]];
export function usageOf(usage){
  if(!usage||(!valid(usage.totalTokens)&&!usageRows(usage).some(([,n])=>valid(n))))return '<span class="xy-unreported" title="网关没有记录这条回复的用量">用量未记录</span>';
  const total=valid(usage.totalTokens)?number(usage.totalTokens)+" token":"用量不完整";
  const data=usageRows(usage);
  return `<button type="button" class="xy-usage" data-show-tokens aria-label="查看本条用量，${total}" title="${data.map(([k,n])=>k+" "+number(n)).join(" · ")}">${total}</button>`;
}
export function tokenBreakdown(record,toolStep=false){
  const u=record?.tokenUsage||{};
  const rows=usageRows(u);
  return `<div class="xy-tokens"><h2>${toolStep?"这个模型步骤的用量":"这条回复的用量"}</h2><div class="xy-model-id">${safe([record.provider,record.model].filter(Boolean).join("/")||"模型未记录")}</div>
    <strong>${valid(u.totalTokens)?number(u.totalTokens)+' <small>token</small>':'总量未记录'}</strong>
    <dl>${rows.map(([k,n])=>`<div><dt>${k}</dt><dd>${number(n)}</dd></div>`).join("")}</dl>
    <p>${u.derived?"总量由四项记录相加得到。":"数值来自网关记录。"}${u.inputInclusive!=null?"输入项可能已经包含缓存，未重复相加。":""}不含同一轮的其他模型调用。${toolStep&&u.totalTokens===0?"网关记录为 0，无法据此确认实际费用。":""}</p>
    <button type="button" class="btn primary" data-done>知道了</button></div>`;
}
// QQ may decorate the body with a name/ID it has already included as metadata.
// Only remove a leading transport envelope if both the ID and any supplied name match.
export function splitBody(text,m){
  if(m?.role!=="user" || typeof text!=="string")return {text};
  const id=m.sender?.id??m.senderId;
  if(typeof id!=="string"||!/^[A-F0-9]{32}$/i.test(id))return {text};
  let body=text,quote=null;
  const quoted=/^\s*\[Quoted message begins\]\r?\n([\s\S]*?)\r?\n\[Quoted message ends\]\s*\r?\n\[Current message\]\s*\r?\n([\s\S]*)$/.exec(body);
  if(quoted)body=quoted[2];
  const lead=/^\s*\[(?:(.{1,144}?)\s+\(([A-F0-9]{32})\)|([A-F0-9]{32}))\](?:[ \t]+|\r?\n|$)/i.exec(body);
  if(!lead||String(lead[2]||lead[3]).toUpperCase()!==id.toUpperCase())return {text};
  const name=String(m.senderName||m.sender?.name||"").trim();
  if(lead[1]&&(!name||lead[1].trim()!==name))return {text};
  body=body.slice(lead[0].length);
  if(!body.trim())return {text};
  if(quoted)quote=quoted[1];
  return {text:body,quote};
}
export function modelCheck(r,ref){
  const requested=String(ref||r.modelRef||r.requestedModel||"");
  const actual=typeof r.upstreamModel==="string"?r.upstreamModel.trim():"";
  const effective=typeof r.effectiveModel==="string"?r.effectiveModel.trim():"";
  const short=requested.includes("/")?requested.slice(requested.indexOf("/")+1):requested;
  const changed=!!r.fallbackUsed||!!(effective&&requested&&effective!==requested&&effective!==short);
  const match=actual&&requested&&(actual===short||actual===requested);
  const label=changed?"网关已改用其他模型":!actual||!requested?"上游型号未确认":match&&!r.modelMismatch?"型号一致":"返回型号不同";
  const values=[["请求模型",requested],["网关实际选择",effective],["上游返回",actual]];
  return `<div class="xy-model-result"><strong class="${label==="型号一致"?"positive":"notice"}">${label}</strong><dl>${values.map(([title,v])=>`<div><dt>${title}</dt><dd>${v?safe(v):"未返回"}</dd></div>`).join("")}</dl></div>`;
}
const parts=ms=>new Date(ms+28800000);
const pad=x=>String(x).padStart(2,"0");
const safeDate=ms=>Number.isFinite(ms)&&Math.abs(ms)<8.64e15-28800000;
export const dayKey=ms=>safeDate(ms)?parts(ms).toISOString().slice(0,10):"";
export const clock=ms=>safeDate(ms)?pad(parts(ms).getUTCHours())+":"+pad(parts(ms).getUTCMinutes()):"";
export function day(ms,now=Date.now()){
 if(!safeDate(ms))return "";
 const k=dayKey(ms);
 return k===dayKey(now)?"今天":k===dayKey(now-864e5)?"昨天":(parts(ms).getUTCMonth()+1)+"月"+parts(ms).getUTCDate()+"日";
}
export function when(ms,now=Date.now()){
 const d=day(ms,now);return !d?"":(d==="今天"?"":d+" ")+clock(ms);
}

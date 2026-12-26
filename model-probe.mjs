// The auth card exposes scoped references, not a reusable email address.
// Resolve against the current gateway status; never broaden a stale or missing selection.
const providerPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const referencePattern = /^pref_[0-9a-f]{24}$/;
const safeId = x => typeof x === "string" && x.length > 0 && x.length <= 512 &&
  x === x.trim() && !/[\x00-\x1f\x7f*•…]/u.test(x);
const reject = (http,code,message) => Object.assign(new Error(message),{http,code});
const stale = () => reject(409,"probe_stale","账号列表已变化，请刷新模型页，重新选择要检测的账号。");
const validProvider = value => typeof value === "string" && providerPattern.test(value);
export const probeAuditLabel = b => validProvider(b?.provider) ? b.provider : "invalid-provider";

export async function resolveModelProbe(body,{call,profileRef}){
  if(!validProvider(body?.provider)) throw reject(400,"bad_request","服务商名称无效。");
  const provider=body.provider;
  const byRef=Object.hasOwn(body,"profileRef"), byId=Object.hasOwn(body,"profileId");
  if(byRef && byId) throw reject(400,"bad_request","请选择一个账号。");
  const key=byRef ? body.profileRef : body.profileId;
  const ref = typeof key==="string" && referencePattern.test(key);
  if((byRef||byId) && (!safeId(key)||((byRef||key.startsWith("pref_"))&&!ref))) throw stale();
  let snapshot;
  try { snapshot=await call("models.authStatus",{},20000); }
  catch { throw reject(502,"probe_status","暂时读不到账号状态，请稍后重试。"); }
  const rows=Array.isArray(snapshot?.providers)?snapshot.providers.filter(p=>p?.provider===provider):[];
  if(rows.length!==1 || rows[0].status==="missing") throw stale();
  const row=rows[0];
  if(row.profiles!=null && !Array.isArray(row.profiles)) throw stale();
  const profiles=row.profiles??[];
  const params={provider,timeoutMs:Number.isInteger(body.timeoutMs)?Math.min(30000,Math.max(5000,body.timeoutMs)):20000};
  if(byRef||byId){
    const found=profiles.filter(p=>{
      const id=p?.profileId??p?.id;
      return safeId(id) && (ref?profileRef(id)===key:id===key);
    });
    if(found.length!==1) throw stale();
    const account=found[0];
    if(account.status==="missing") throw stale();
    if(provider==="openai" && (account.type!=="oauth" || (row.authProvider && row.authProvider!=="openai")))
      throw reject(409,"probe_channel","订阅账号与当前渠道不匹配，请刷新后重试。");
    params.profileId=account.profileId??account.id;
  } else if(profiles.length || provider==="openai" ||
            !(row.apiKey || row.hasKey===true || ["ok","valid","static","expiring","refreshable"].includes(row.status))){
    // A capability listing or absent profile must not authorize a blanket probe.
    throw stale();
  }
  return params;
}

const messages={
  auth:"账号验证失败，请核对登录状态。",billing:"服务商返回计费或额度异常。",rate_limit:"服务商正在限流，请稍后再试。",
  timeout:"连接超时，请稍后重试。",format:"服务商拒绝了检测请求。",no_model:"没有可用于检测的模型。",
  no_target:"网关没有找到可检测的账号，本次没有验证连通性。",unknown:"未取得有效的连通性结果，请稍后重试。",
};
export async function checkModelProbe(body,deps){
  const params=await resolveModelProbe(body,deps);
  let raw;
  try { raw=await deps.call("models.probe",params,45000); }
  catch { throw reject(502,"probe_upstream","网关未能完成检测，请稍后重试。"); }
  const items=Array.isArray(raw?.results)?raw.results:[];
  if(raw?.provider!==params.provider || items.some(i=>i?.provider!=null && i.provider!==params.provider)) throw reject(502,"probe_mismatch","服务商返回的检测结果与选择不一致。");
  if(params.profileId && items.length && (items.length!==1||items[0]?.profileId!==params.profileId))
    throw reject(502,"probe_mismatch","检测结果与所选账号不一致，请刷新后重试。");
  const normalize = value => typeof value==="string" && (value==="ok" || Object.hasOwn(messages,value)) ? value : "unknown";
  const ms = v => Number.isFinite(v)&&v>=0 ? {latencyMs:Math.round(v)} : {};
  const status = !items.length?"no_target":raw.status==="ok" && (raw.error || !items.some(x=>x?.status==="ok"&&!x?.error))?"unknown":normalize(raw.status);
  // Labels and raw gateway errors can contain an email or the real profile ID.
  const results=items.map(i=>({status:i?.status==="ok" && i.error ? "unknown" : normalize(i?.status),...ms(i?.latencyMs)}));
  return {provider:params.provider,status,results,...(items.length?ms(raw.latencyMs):{}),...(status==="ok"?{}:{error:messages[status]})};
}

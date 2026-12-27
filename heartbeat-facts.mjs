// Per-turn state and rolling counters are separate evidence sources. An old
// snapshot may have an explicit platform receipt without the later stage flag.
const blocked = new Set(("paused tech_mode scene_mention quiet_hours no_activity not_idle cooldown daily_cap probability_zero probability_miss backoff config_changed busy target_unavailable").split(" "));
const outcomes = new Set(["aborted","rejected","failed","completed","silent","delivered","unconfirmed","timeout"]);
const b=x=>typeof x==="boolean"?x:null;
const flag=s=>s==="yes"?true:s==="no"?false:null;
const short=x=>x===true?"y":x===false?"n":"u";
const key=x=>x===true?"yes":x===false?"no":"unknown";
export function receipt(row,fromLog=false){
 const {reason}=row, sent=b(row.sent);
 if (sent===true) {
   if((row.platformAttempted!=null && row.platformAttempted!==true) ||
      (row.executed!=null && row.executed!==true))return null;
   if(reason==="delivered")return true;
   if(!fromLog && reason==="completed" && row.platformAttempted==null && row.executed===true)return true;
   return null;
 }
 if(sent===false && (reason==="delivered" || reason==="unconfirmed" || reason==="pending"))return null;
 return sent;
}
export function decision(text){
 const m=/^proactive result=([a-z_]{1,36}) executed=(yes|no|unknown) hinted=(yes|no|unknown) sent=(yes|no|unknown)(?: check=([a-f0-9]{12}))?$/.exec(text);
 if(!m || !blocked.has(m[1]) && !outcomes.has(m[1]))return null;
 const [,reason,model,hint,raw]=m;
 const executed=flag(model), hinted=flag(hint), sent=receipt({reason,executed,sent:flag(raw)},true);
 // Do not equate a later check against a same-day hold with a new send.
 const category = reason==="failed" && sent===false ? "failed" :
  reason==="unconfirmed" && executed===false && hinted===false && raw==="unknown" ? "held" :
  sent===null ? "unconfirmed" : reason==="silent" && sent===false ? "silent" :
  reason==="completed" && executed===true && sent===false ? "unsent" : "other";
 return {keys:["group.check","group.exec."+model,"group.hint."+hint,"group.send."+key(sent)],
   code:[short(executed),short(hinted),short(sent)].join("")+"."+category};
}
const columns=["execution","hint","delivery"];
export function decisionIndex(S,limit=4096){
 const marks=new Map();
 const valid=/^[ynu]{3}\.(?:other|failed|unsent|silent|held|unconfirmed)$/;
 if(!Array.isArray(S.hbMarks)){
  // Only old data with pruned IDs can be ambiguous on migration.
  S.hbLegacyBefore=Number.isSafeInteger(S.beforeAt) && S.c["group.check"]?.n>0 ? S.beforeAt : 0;
 }else for(const r of S.hbMarks.slice(-limit)){
  if(Array.isArray(r)&&r.length===3&&typeof r[0]==="string"&&/^[a-f0-9]{24}$/.test(r[0])&&
     Number.isSafeInteger(r[1])&&r[1]>0&&typeof r[2]==="string"&&valid.test(r[2]))marks.set(r[0],[r[1],r[2]]);
 }
 const trim=cut=>{for(const [id,[at]] of marks)if(at<cut)marks.delete(id);};
 return {
  add(uid,at,code,seen){
   const prior=marks.get(uid);
   if(prior) {
    // Mirrored rows with a shared identifier must not turn a race into success.
    if(prior[1]===code)return "repeat";
    const shared=[0,1].map(i=>prior[1][i]===code[i]?code[i]:"u").join("");
    const merged=shared+"u.unconfirmed";
    if(prior[1]===merged)return "repeat";
    marks.set(uid,[at,merged]);return "backfill";
   }
   if(at<=(S.hbPrunedAt||0))return "repeat";
   marks.set(uid,[at,code]);
   if(marks.size>limit){
    const times=Array.from(marks.values(),v=>v[0]).sort((a,b)=>a-b);
    S.hbPrunedAt=times[Math.floor(limit/8)];
    trim(S.hbPrunedAt+1);
   }
   return seen||at<=(S.hbLegacyBefore||0)?"backfill":"new";
  },
  trim,
  store(){S.hbMarks=Array.from(marks,([uid,[at,code]])=>[uid,at,code]);},
  week(summary,cut,now,complete){
   const detail={covered:0,silent:0,failed:0,unsent:0,held:0,unconfirmed:0};
   const totals=columns.map(()=>({yes:0,unknown:0}));
   let last=null;
   for(const [at,code] of marks.values()){
    if(at<cut||at>now+2000)continue;
    last=Math.max(last||0,at);detail.covered++;
    const bucket=code.slice(4);
    if(bucket!=="other")detail[bucket]++;
    for(let i=0;i<3;i++){
     if(code[i]==="y")totals[i].yes++;
     if(code[i]==="u")totals[i].unknown++;
    }
   }
   // If historical logs have disappeared, keep old totals and label any
   // subset as partial. Never extrapolate a cause for a missing entry.
   if(detail.covered>0 && detail.covered>=(summary.checks||0)){
    summary.checks=detail.covered;summary.latest=last;
    columns.forEach((col,i)=>{
     const {yes,unknown}=totals[i];summary[col]={yes:yes||(!unknown&&complete?0:null),unknown};
    });
   }
   summary.outcomes=detail;
  }
 };
}

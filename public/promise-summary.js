const api="/api/nook/promises";
const ongoing=()=>true;
const visible=doc=>!doc?.hidden;
const wait=data=>Math.max(250,Math.min(86400000,data.nextChangeAt-data.now+60));

// Share the recovery policy across the private book and its count-only badges.
// Only retry a read while this view is visible. After the last delay, wait
// for a browser event or an explicit user action instead of polling.
const retryDelays=[10_000,30_000,90_000,300_000];
export function reminderRecovery(doc,alive,read) {
  const win=doc?.defaultView;
  let timer,attempt=0,waiting=false,stopped=false;
  const active=()=>!stopped && alive() && visible(doc);
  function begin() {
    clearTimeout(timer);
    waiting=false;
  }
  function reset() { begin();attempt=0; }
  function recover() {
    if(!waiting || !active())return;
    begin();
    void read();
  }
  function later() {
    if(attempt>=retryDelays.length)return;
    timer=setTimeout(()=>{
      if(!waiting || !active())return;
      // An online event can be missed. Recheck the browser flag on a
      // bounded schedule, without sending requests while visibly offline.
      if(win?.navigator?.onLine===false)later();
      else recover();
    },retryDelays[attempt++]);
    timer.unref?.();
  }
  function failed(error) {
    begin();
    const status=error?.status;
    if(!active() || !(status==null || status===0 || status===408 ||
        status===429 || (status>=500 && status<600)))return false;
    waiting=true;later();
    return true;
  }
  function stop() {
    stopped=true;reset();
    win?.removeEventListener?.("online",recover);
  }
  win?.addEventListener?.("online",recover);
  return {begin,reset,failed,stop};
}

// Only the notice counts are fetched outside the private book. Refresh exactly
// on a state transition or visibility restore; there is no background interval.
export function watchPromiseSummary({rawReq,alive=ongoing,document:doc=globalThis.document}, render) {
  let active=true, timer, seq=0, last;
  const win=doc?.defaultView;
  const recovery=reminderRecovery(doc,()=>active && alive(),reload);
  const show = (data,revision)=>{
    // The same count can represent a different set of due appointments.
    const rev=Number.isSafeInteger(revision)&&revision>=0?revision:null;
    const key=JSON.stringify([rev,data]);
    if (last!==key) { last=key; render(data,rev); }
  };
  function stop() {
    if(!active) return;
    active=false; ++seq;
    recovery.stop();
    clearTimeout(timer);
    doc?.removeEventListener("visibilitychange",reload);
    doc?.removeEventListener("xy-promises-saved",reload);
    win?.removeEventListener?.("pageshow",reload);
  }
  async function reload() {
    const token=++seq;
    clearTimeout(timer);
    recovery.begin();
    if(!active || !alive() || !visible(doc)) { recovery.reset(); return; }
    let data,error;
    try {
      data=await rawReq("GET",api+"?summary=1");
      if(!data?.summary || !Number.isSafeInteger(data.nextChangeAt) || !Number.isSafeInteger(data.now) ||
        data.nextChangeAt<=data.now || !Number.isSafeInteger(data.summary.alert)) data=null;
    } catch(e) { data=null;error=e; }
    if(!active || token!==seq || !alive() || !visible(doc)) return;
    if(data)recovery.reset();
    else recovery.failed(error);
    show(data?.summary || null,data?.revision);
    if(data && active && token===seq && alive()) { timer=setTimeout(reload,wait(data));timer.unref?.(); }
  }
  doc?.addEventListener("visibilitychange",reload);
  doc?.addEventListener("xy-promises-saved",reload);
  win?.addEventListener?.("pageshow",reload);
  void reload();
  return stop;
}

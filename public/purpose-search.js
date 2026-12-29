import { ic } from "./icons.js?v=2026.12.29";
const compact=s=>String(s||"").normalize("NFKC").toLowerCase().replace(/[\s,，.。!！?？、"“”「」]/g,"").slice(0,100);
// Only rank destinations that the host included in the current user's page index.
const intent=[
 ["changes","改动记录","谁读到了这些设置、改了什么和恢复草稿",/改了|改过|改动|还原|撤[销回]设置|恢复.*设置|上[一回次个]+修改|变更|版本历史/],
 ["settings-health","设置生效检查","核对保存、运行版本、触发与平台确认",/生效|读到|起作用|有没有用|存上|保存.*没|是否保存|改好没/],
 ["try-pair","双版本试聊","打开对比页，主动生成才会使用订阅",/双版本|对比.*(试聊|回复|回答|草稿)|比较.*回复|订阅试聊|两种回答|草稿对比/],
 ["try-cases","试聊样例夹","例句和规则预演，点生成前不会调用模型",/样[例本]|例句|试聊|试一句|先试|试一下|预演/],
 ["quick-scene","本群设置","仅当前群 · 先核对范围与安静时长",/太吵|静[一两0-9]|暂时|半小时|免打扰|歇会|安静|一会儿别|只.*(?:@|喊|叫|提到|点名|艾特)|(?:@|艾特|喊她|叫她).*回|仅点名|不点名|本群设置/],
 ["groups#overview","群聊场景","按群单独选临时安静、仅点名或夜间规则",/太吵|静[一两0-9]|暂时|半小时|免打扰|歇会|安静|一会儿别|只.*(?:@|喊|叫|提到|点名|艾特)|(?:@|艾特|喊她|叫她).*回|仅点名|不点名|本群设置/],
 ["persona#conversation-lab/selective","少插话","实验室 · 多群共用闲聊时的触发概率",/插[话嘴]|抢[话答]|接茬|少[些点]?说|少接|别打断|老是接/],
 ["social","群友偏好","相处手帐 · 选群和成员，再决定回复长短、玩笑和追问",/追问|少问|老问|接着问|继续问|别问|一直问|玩笑|开涮|损我|别损|调侃|简短|短一|太长|精简|啰嗦|简洁|长篇|手帐|手账|熟悉|偏好|关系成长|情绪延续/],
 ["persona#proactive","主动搭话","群聊主动消息 · 不改变私聊",/主动|冷场|自动找我|自己说话/],
 ["persona#humanlike/c2cProactive","私聊主动搭话","仅主人私聊 · 先核对私聊范围",/主动|冷场|自动找我|自己说话/],
 ["why-route","为什么没回复？","到群聊，点收到的消息旁的「…」查看处理与回执",/没.*(?:回|理|答)|不(?:肯|再|怎么|给我)?(?:回|理|答)|没反应|沉默|不吭声|无回应/],
 ["reply-performance","回复性能","按群看首段、发送确认和各阶段等待",/回复性能|性能分析|慢|延迟|首字|首段|耗时|速度|卡了多久|回复过程|诊断卡/],
 ["nook/promises","约定簿","查看今天的约定与提醒",/提醒|约定|别忘|闹钟|待办/],
 ["nook/garden","窗边花园","浇水、陪伴和装扮小窝",/花[开园]|[朵看浇种养]花|开花|浇水|花盆|小窝养成|植物/],
 ["voice#rules","QQ 发语音规则","语音发送概率、上限和按群设置",/发.*语音|语音.*(?:几|频|发|别)|语音消息/],
 ["voice#tts/voice","切换音色","语音合成 · 选择使用的声音",/声音|音色|换声|声线|嗓音|换个音/],
 ["sessions","当前会话的模型和思考","选中会话，点右上角的「模型和思考」",/换.*模型|思考|推理档|当前.*模型/],
 ["models#manage","默认模型与备用顺序","全局设置 · 不改会话的单独选择",/模型|推理档|思考/],
 ["overview","内存预警","概览 · 选主机查看剩余内存和最近 24 小时趋势",/内存|卡死|ram|oom|机器.*卡/]
];
export function searchTasks(pages,query,defaultRows) {
 const q=compact(query);
 if(!q)return defaultRows;
 const seen=new Set(),out=[];
 const add=row=>{if(!row)return;const key=row.openTune?"tune":row.tool||row.href;
  if(!seen.has(key)){seen.add(key);out.push(row)}};
 for(const row of defaultRows)if(compact(row.t)===q||row.openTune)add(row);
 for(const [id,t,d,pattern]of intent){
  if(!pattern.test(q))continue;
  if(id==="persona#proactive"&&q.includes("私聊"))continue;
  if(id==="sessions"&&q.includes("默认"))continue;
  const row=pages.find(p=>!p.openTune&&(p.tool||p.href?.slice(2))===id);
  if(row)add({...row,t,d});
 }
 defaultRows.forEach(add);
 return out;
}
export function openFinder({sheet,esc,highlight,api,buildExtra,sessionList,pages,match,trackViewport,select,sessionHit,messageHit,permitted,initial,canAdmin}) {
 const modes=[["tasks","功能","例如 少插嘴、保存生效了吗"],["sessions","会话","找会话、群聊或模型"],["messages","消息","输入至少两个字搜历史消息"],...(canAdmin?[["extra","技能与配置","查找技能名或配置字段"]]:[])];
 let scope=modes.find(r=>r[0]===initial)?.[0]||"tasks";
 sheet(`<div class="sx-search-head"><h2 id="sx-find-title">查找</h2><button type="button" data-sx-close aria-label="关闭查找">完成</button></div>
  <div class="sx-search-modes" role="group" aria-label="查找范围">${modes.map(([k,title])=>`<button type="button" data-mode="${k}">${title}</button>`).join("")}</div>
  <div class="search">${ic("search")}<input class="input" id="gq" type="search" maxlength="240" role="combobox" aria-label="搜索内容" aria-controls="gr" aria-expanded="false" aria-autocomplete="list" autocomplete="off"></div>
  <div class="sx-query-hint" role="status"></div>
  <div id="gr" class="gres" role="listbox" aria-label="查找结果"></div><button class="btn sx-more-hits" type="button" data-sx-more hidden>显示更多</button>`,(el,close)=>{
   const host=el.closest("[data-v3sheet]"),q=el.querySelector("#gq"),box=el.querySelector("#gr"),hint=el.querySelector(".sx-query-hint");
   el.setAttribute("aria-labelledby","sx-find-title");
   el.querySelector("[data-sx-close]").onclick=()=>close(true);
   let sel=0,hits=[],seq=0,tmr,abort,typing=false,dead=false,extra=null;
   const more=el.querySelector("[data-sx-more]");
   let result=[],hintLabel="",sessionIndex=null;
   const alive=()=>!dead&&el.isConnected&&!host?._authSuspended&&permitted();
   const clear=()=>{seq++;clearTimeout(tmr);abort?.abort();abort=null};
   const stop=()=>{dead=true;clear();hits=[];result=[];extra=null;sessionIndex=null;q.value="";box.replaceChildren()};
   const prev=host._onclose,untrack=trackViewport?.(el);
   host._onclose=()=>{stop();untrack?.();prev?.()};
   host.addEventListener("hosino:auth-suspend",()=>{stop();void close(true)},{once:true});
   function mark(move){
    const buttons=[...box.querySelectorAll("[data-i]")];
    q.setAttribute("aria-expanded",String(buttons.length>0));
    if(buttons[sel])q.setAttribute("aria-activedescendant",buttons[sel].id);
    else q.removeAttribute("aria-activedescendant");
    buttons.forEach((b,i)=>{b.setAttribute("aria-selected",String(i===sel));if(i===sel)b.setAttribute("aria-current","true");else b.removeAttribute("aria-current")});
    if(move&&buttons[sel]){buttons[sel].scrollIntoView({block:"nearest"});hint.textContent=`第 ${sel+1} 条，共 ${result.length} 条 · ${hits[sel].t}`}
   }
   const paint=(rows,note,start=0)=>{
    if(!alive())return;
    result=rows;hintLabel=note;
    hits=rows.slice(0,start+40);sel=start;
    more.hidden=rows.length<=hits.length;
    more.textContent="显示更多（"+hits.length+" / "+rows.length+"）";
    const counts="共 "+rows.length+" 条，已显示 "+hits.length+" 条";
    hint.textContent=more.hidden?note:scope==="sessions"&&!note.includes("部分")?counts+" · 不搜正文":
      scope==="tasks"?"仅查本地功能 · "+counts:note+" "+counts;
    box.innerHTML=hits.length?hits.map((x,i)=>`<button type="button" role="option" tabindex="-1" id="sx-hit-${i}" class="row" data-i="${i}">
     ${ic(x.icon)}<div class="grow"><div class="t ${x.msg?"snip":""}">${x.msg?highlight(x.t,q.value.trim()):esc(x.t)}</div>${x.d?`<div class="d">${esc(x.d)}</div>`:""}</div><span class="pill">${esc(x.kind)}</span></button>`).join(""):
     `<div class="empty">${scope==="tasks"?"换个说法，或切到会话、消息查找。":q.value.trim()?"当前范围没有匹配结果。":"先输入要找的内容。"}</div>`;
    box.scrollTop=0;mark(!!start);
   };
   more.onclick=()=>{
    if(!alive()||typing||!hits.length||hits.length>=result.length)return;
    q.focus({preventScroll:true});paint(result,hintLabel,hits.length)
   };
   const refresh=(focus=false)=>{
    clear();
    if(!alive())return;
    const id=seq,s=q.value.trim(),text=s.toLowerCase();
    for(const b of el.querySelectorAll("[data-mode]"))b.setAttribute("aria-pressed",String(b.dataset.mode===scope));
    q.placeholder=modes.find(k=>k[0]===scope)[2];
    if(focus)q.focus({preventScroll:true});
    if(scope!=="sessions")sessionIndex=null;
    if(scope==="tasks"){
     const found=searchTasks(pages,s,match(pages,text));
     return paint(found,`仅查本地功能，不读取聊天记录。${s?"找到 "+found.length+" 个入口。":""}`)
    }
    if(scope==="messages"&&[...s].length<2)return paint([],"输入至少两个字才查历史消息。");
    if(scope==="extra"&&extra)return paint(s?match(extra,text):extra,"只显示已获权限的技能和配置字段名。");
    const presentSessions=(index,partial=false)=>paint(s?match(index,text):index,partial?"部分会话未读到，请重新查找。":"会话列表 · 不检索消息正文。");
    if(scope==="sessions"&&sessionIndex&&Date.now()-sessionIndex.at<4000)return presentSessions(sessionIndex.rows);
    hits=[];result=[];more.hidden=true;box.replaceChildren();mark(false);hint.textContent="正在查找…";
    tmr=setTimeout(async()=>{
     if(id!==seq||!alive())return;
     const token=abort=new AbortController();
     try {
      const x=scope==="messages"?await api.search(s,15,undefined,token.signal):scope==="sessions"?await sessionList(token.signal):await buildExtra(token.signal);
      if(!alive()||id!==seq||token.signal.aborted)return;
      if(scope==="extra"){extra=x;return paint(s?match(extra,text):extra,"只显示已获权限的技能和配置字段名。")}
      if(scope==="sessions"){
       const rows=(x.sessions||[]).map(sessionHit);
       sessionIndex=x.partial?null:{rows,at:Date.now()};
       return presentSessions(rows,x.partial)
      }
      paint((x.results||[]).map(messageHit),x.truncated?"仅显示前 15 条，请缩小范围。":"仅查历史消息。");
     }catch{if(alive()&&id===seq){box.replaceChildren();hint.textContent="这次没能读到结果，请稍后重试。"}}
    },s?260:0);
   };
   async function go(x){
    if(!x||!alive()||typing)return;
    const source=extra;clear();
    if(await close(true)&&permitted())select(x,source);
   }
   q.addEventListener("compositionstart",()=>{typing=true;clear()});
   q.addEventListener("compositionend",()=>{typing=false;refresh()});
   q.oninput=e=>{if(!typing&&!e.isComposing)refresh()};
   q.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229||typing)return;
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close(true);return}
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
     if(e.key==="ArrowDown"&&sel===hits.length-1&&hits.length<result.length){
      e.preventDefault();paint(result,hintLabel,hits.length);return;
     }
     if(hits.length)sel=(sel+(e.key==="ArrowDown"?1:-1)+hits.length)%hits.length;
     e.preventDefault();mark(true);
    }else if(e.key==="Enter"){e.preventDefault();if(!e.repeat)go(hits[sel])}
   };
   box.onclick=e=>{const b=e.target.closest("[data-i]");if(b)go(hits[+b.dataset.i])};
   el.querySelector(".sx-search-modes").onclick=e=>{const b=e.target.closest("[data-mode]");if(b){scope=b.dataset.mode;typing=false;refresh(true)}};
   refresh();queueMicrotask(()=>{if(alive())q.focus({preventScroll:true})})
 },"search")
}

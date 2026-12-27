// 记忆库关键词与语义搜索。关键词检索不访问向量服务。
//   POST /api/memory/keyword → {items,total,offset}
//   GET  /api/memory/status（只读）
//   GET  /api/memory/users → {users:[{user_id,count,name,subjectKey}], count}
//   POST /api/memory/search
//     指定人：{q, user_ids, limit, minScore}（scope:"users"）
//     全部：  {q, all:true, limit, minScore}（推荐；勿同时带 user_ids）
// 语义搜索优先使用管理员分区，未配置时选择第一个可用分区。
// 从星图携带关键词时仅查一次。语义搜索需要手动提交。不持久化或记录查询内容。
export const ALL = "__all__";
export const DEFAULT_USER = "管理员";
const mask = id => { const s = String(id || ""); return s.length > 10 ? "…" + s.slice(-6) : s; };
const tailOf = id => { const s = String(id || ""); return s.length > 6 ? s.slice(-6) : s; };
const isWanted = (s, want) => s.id === want || s.name === want || s.label === want;
export const pickDefaultScope = (scopes, want = DEFAULT_USER) => {
  const list = scopes || [];
  return (list.find(s => isWanted(s, want)) || list[0] || {}).id || "";
};
export const makeMemSearch = rawReq => ({
  async keyword({query,scope="",days=0,offset=0}) {
    const result=await rawReq("POST","/api/memory/keyword",{q:query.trim(),scope,days,offset});
    if (!Array.isArray(result?.items) || !Number.isSafeInteger(result.total) || result.total<0 || result.offset!==offset)
      throw new Error("记忆库暂时无法读取");
    return result;
  },
  async status() {
    try { return await rawReq("GET", "/api/memory/status"); }
    catch (e) { if ((e.status === 404 || e.status === 501) && !e.code) return null; throw e; }
  },
  async scopes() {
    try {
      const r = await rawReq("GET", "/api/memory/users");
      return (r?.users || []).map(u => {
        const id = String(u.user_id ?? "");
        const name = u.name != null && String(u.name).trim() ? String(u.name).trim() : "";
        const tail = tailOf(id);
        const label = name ? (name === id ? name : `${name} · …${tail}`) : mask(id);
        return { id, name, label, count: u.count ?? null, tail, subjectKey: u.subjectKey || null };
      }).filter(s => s.id);
    } catch (e) { if (e.status === 404 && !e.code) return []; throw e; }
  },
  async search({ q, scope, limit = 20, minScore = 0 }) {
    const body = { q, limit: Math.max(1, Math.min(50, limit | 0)), minScore: Math.max(0, Math.min(1, +minScore || 0)) };
    if (!scope || scope === ALL) body.all = true;
    else { body.scope = "users"; body.user_ids = [scope]; }
    const r = await rawReq("POST", "/api/memory/search", body);
    return {
      model: "", cached: !!r?.cached, count: r?.count ?? (r?.results || []).length, scope: r?.scope || (body.all ? "all" : body.scope), tookMs: r?.tookMs || null,
      items: (r?.results || []).map(x => {
        const id = x.user_id == null ? "" : String(x.user_id);
        return {
          id: x.id, text: x.memory ?? "", score: typeof x.score === "number" ? x.score : null,
          category: x.visibility === "group" ? "群聊" : x.visibility === "private" ? "私聊" : "",
          createdAt: x.createdAt ?? null, channel: x.channel ?? "",
          scope: id ? mask(id) : "", who: id ? { name: "", tail: tailOf(id), id } : null,
        };
      }),
    };
  },
});

// The router already numbers entries. Keep searches only in this tab's live JS
// context, never in URLs, history.state or browser storage. No result cache.
export function makeMemoryTrail() {
  const entries=new Map();
  return {
    page(kind,index) {
      const key=kind+":"+index;
      if (!entries.has(key)) entries.set(key,{});
      if (entries.size>16) entries.delete(entries.keys().next().value);
      return entries.get(key);
    },
    clear(){entries.clear();}
  };
}

export function mountMemoryLookup(body,{draft,keyword,semantic,esc,fmtTime}) {
  const choices=draft.sources || [["","全部人物与来源"],["private","私聊"],["group","群聊"]];
  body.innerHTML=`<div class="cpx mk-lookup">
    <div class="mk-head"><div class="seg" role="group" aria-label="搜索方式">
      <button type="button" data-keyword aria-pressed="true">关键词</button>
      <button type="button" data-semantic aria-pressed="false">语义搜索</button>
    </div>${draft.fromSky?'<button type="button" data-sky-back>返回星空</button>':""}</div>
    <div data-by-word>
      <form role="search" aria-label="记忆库关键词搜索" autocomplete="off">
        <label class="field"><span>查找长期记忆</span><input class="input" id="mk-q" type="search" placeholder="输入记忆正文里的关键词" enterkeyhint="search" autocomplete="off" spellcheck="false" maxlength="500"></label>
        <div class="cp-row">
          <label class="field cp-grow"><span>人物或来源</span><select class="select" id="mk-source">${choices.map(([k,v])=>`<option value="${esc(k)}">${esc(v)}</option>`).join("")}</select></label>
          <label class="field"><span>时间</span><select class="select" id="mk-days"><option value="0">全部时间</option><option value="7">近 7 天</option><option value="30">近 30 天</option><option value="90">近 90 天</option></select></label>
        </div>
        <button type="submit" class="btn primary cp-go">搜记忆库</button>
        <p class="faint cp-note">按正文搜索全库长期记忆，不含日记、观点和标为记错的内容。使用 10 分钟内的缓存，不调用模型。${draft.fromSky?"人物和群的选项来自当前星图。":""}</p>
      </form>
      <div class="mk-status faint" role="status"></div>
      <div class="mk-results"></div>
      <button type="button" class="btn cp-wide" data-more hidden>再看 30 条</button>
    </div>
    <div data-by-meaning hidden><p class="faint cp-note">语义搜索按用户库单独筛选，提交搜索时可能产生费用。关键词页的筛选仍会保留。</p><div data-semantic-form></div></div>
  </div>`;
  const find=s=>body.querySelector(s), form=find("form"), q=find("#mk-q"), source=find("#mk-source"), time=find("#mk-days");
  const go=find("button[type=submit]"), more=find("[data-more]"), out=find(".mk-results"), status=find(".mk-status");
  const words=find("[data-by-word]"), meaning=find("[data-by-meaning]"), byWord=find("[data-keyword]"), byMeaning=find("[data-semantic]");
  function selectOption(select,value){
    const match=[...select.options].find(o=>o.value===value);
    if (match) match.selected=true;
  }
  q.value=draft.query || "";
  selectOption(source,draft.scope || "");
  selectOption(time,String(draft.days || 0));
  let revision=0, count=0, busy=false, semanticMounted=false;
  function save(){
    Object.assign(draft,{query:q.value,scope:source.value,days:Number(time.value)});
  }
  function loading(value){
    busy=value;go.disabled=more.disabled=value;
    out.setAttribute("aria-busy",String(value));
  }
  function edited(){
    revision++;loading(false);save();count=0;out.replaceChildren();more.hidden=true;
    status.textContent=q.value.trim()?"点「搜记忆库」或回车查看结果。":"";
  }
  function mark(text,term){
    const pos=text.toLowerCase().indexOf(term.toLowerCase());
    if (pos<0) return esc(text);
    return esc(text.slice(0,pos))+"<mark>"+esc(text.slice(pos,pos+term.length))+"</mark>"+esc(text.slice(pos+term.length));
  }
  async function run(append=false){
    if (busy || !form.isConnected || words.hidden) return;
    save();
    if (!draft.query.trim()) {status.textContent="先输入关键词。";q.focus();return;}
    if (!append) {count=0;out.replaceChildren();more.hidden=true;}
    const current=++revision;
    loading(true);status.textContent="正在查找长期记忆…";
    try {
      const result=await keyword({query:draft.query,days:draft.days,scope:draft.scope,offset:count});
      if (!form.isConnected || current!==revision) return;
      const n=result.items.length;
      if (n) {
        const rows=result.items.map(x=>`<div class="row"><div class="grow"><div class="mem-t">${mark(x.text,draft.query.trim())}</div><div class="d">${esc(x.source)} · ${x.at?esc(fmtTime(x.at)):"日期未知"}</div></div></div>`).join("");
        if (!count) out.innerHTML='<div class="list"></div>';
        out.firstChild.insertAdjacentHTML("beforeend",rows);
      }
      count+=n;
      more.hidden=!n || count>=result.total;
      status.textContent=result.total?`找到 ${result.total} 条${more.hidden?"":" · 已显示 "+count+" 条"}`:"在所选范围内没有找到。试试其他关键词，或调整人物和时间。";
    } catch (e) {
      if (current!==revision) return;
      status.textContent=e.status===401?"重新登录后请再次搜索。":e.status===403?"当前账号无法搜索记忆库。":e.status===400?"请检查关键词和筛选条件。":"记忆库暂时无法读取，请稍后重试。";
    } finally {
      if (current===revision) loading(false);
    }
  }
  q.oninput=source.onchange=time.onchange=edited;
  form.onsubmit=e=>{e.preventDefault();void run();};
  more.onclick=()=>void run(true);
  const back=find("[data-sky-back]");
  if (back) back.onclick=()=>history.back();
  async function mode(pay) {
    words.hidden=pay;meaning.hidden=!pay;
    byWord.setAttribute("aria-pressed",String(!pay));
    byMeaning.setAttribute("aria-pressed",String(pay));
    if (!pay || semanticMounted) return;
    const panel=find("[data-semantic-form]");
    semanticMounted=true;
    panel.innerHTML='<div class="skel"></div>';
    try {
      await semantic(panel);
      const input=panel.querySelector("#cp-q");
      if (!input) return;
      input.value=draft.semanticQuery??q.value;
      input.addEventListener("input",()=>{draft.semanticQuery=input.value;});
      for (const id of ["cp-scope","cp-min"]) {
        const select=panel.querySelector("#"+id);
        if (!select) continue;
        selectOption(select,draft[id]);
        select.addEventListener("change",()=>{draft[id]=select.value;});
      }
    } catch {
      semanticMounted=false;
      panel.textContent="语义搜索暂时无法读取。点击「语义搜索」重试。";
    }
  }
  byWord.onclick=()=>mode(false);byMeaning.onclick=()=>mode(true);
  const once=draft.runOnce;
  draft.runOnce=false;
  if (once && q.value.trim()) void run();
  else if (q.value.trim()) edited();
}

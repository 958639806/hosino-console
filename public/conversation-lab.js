import { ic } from "./icons.js?v=2026.12.8.2-keyline";
import { drawPortrait } from "./nook-cat.js?v=2026.12.13.1-nook";

const endpoint = "/api/fun/conversation-lab";
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const message = e => e.status === 409 ? "别处已改过设置。请先核对最新版本。" :
  e.status === 423 ? "静默时段暂时不能保存，改动还在这里。" :
  e.status === 401 ? "重新登录后可以继续操作。" :
  e.status === 404 ? "控制台尚未安装拟人化实验室接口。" : e.message || "请求失败，请稍后重试。";
const roles = { auto: "自动判断", new: "新朋友", friend: "老朋友", banter: "损友", tech: "技术搭子" };
const tabs = { behaviors: "聊天行为", people: "相处方式", recent: "最近触发" };
const features = {
  recall: { title: "突然想起来", icon: "brain", summary: "聊到熟悉的话题，再自然地接上", tip: "只在同一段会话里回想共同话题。没有把握时，不替对方编经历。",
    demo: ["周末又想去露营了。", "上次也聊到露营了。这回想往哪儿跑？"] },
  selective: { title: "少插话", icon: "people", summary: "群友聊得正欢，先听一会儿", tip: "仅限群聊。路过的闲聊可以不接，直接提问、点名和正事优先回应。",
    demo: ["小陈，楼下见！", null], silence: "他们在约时间，星野没有插话" },
  interrupt: { title: "接住改口", icon: "refresh", summary: "同一个人紧接着纠正，按新意思接话", tip: "只为能对上同一轮的纯文字闲聊短暂等候。已经发出的消息不会撤回。",
    demo: ["晚上喝奶茶吧。", "说错了，是柠檬茶。", "那我投少冰柠檬茶一票。"], field: ["interruptMs","等补充消息",200,2500,"毫秒"] },
  emotion: { title: "情绪余波", icon: "heart", summary: "玩笑留点余韵，再慢慢恢复", tip: "短暂延续上一轮的情绪，遇到认真请求就先处理正事。",
    demo: ["好啦好啦，刚才逗你的。", "哼，我都听出来了。分我块饼干就好。"], field: ["emotionMinutes","情绪持续",5,1440,"分钟"] },
  relationship: { title: "因人而异", icon: "user", summary: "按熟悉程度和相处方式调整语气", tip: "每个群和私聊分别记。可以在「相处方式」里修改或退出，称呼和语气不影响权限。",
    demo: ["嘿嘿，今天又是踩点到的。", "又让打卡机见识你的极限操作了。"] },
  nook: { title: "小窝联动", icon: "paw", summary: "把生活状态带到主人私聊", tip: "仅限主人私聊。偶尔提到小窝里的状态，不引用日记或纸条，不主动发送消息。",
    demo: ["我也准备钻被窝了。", "唔……我刚把尾巴塞进被窝。"] },
  style: { title: "少点客服腔", icon: "chat", summary: "闲聊说人话，不用句句追问", tip: "闲聊尽量简短，不强凑分点、客套话或反问。需要具体步骤时仍可详细回答。",
    demo: ["终于赶上最后一班车了！", "好险！差点就得跟站台过夜了。"] },
  closing: { title: "自然收尾", icon: "moon", summary: "话说完了，就让聊天停在这里", tip: "在能认出上下文的情况下，收尾后的短应答可以不再接话。新问题仍然照常处理。",
    demo: ["先去休息啦。", "嗯，晚安。", "好。", null], silence: "这段对话到这里就好", field: ["closingMinutes","收尾判断窗口",1,120,"分钟"] },
  nickname: { title: "专属称呼", icon: "quote", summary: "本人说想怎么被叫，才记下来", tip: "只记本人直接告诉星野的简短称呼，最多保留 30 天。说「别再这么叫我」可清除称呼。",
    demo: ["以后叫我小雨。", "好呀，小雨。"] },
  preference: { title: "记住口味", icon: "heart", summary: "聊到饮料时，想起对方的偏好", tip: "只记本人明确说过的奶茶、咖啡口味，最多保留 30 天。说「忘记我的口味」可以清除。",
    demo: ["奶茶我喜欢少糖。", "记住啦，少糖派的。"] },
  reunion: { title: "久别重逢", icon: "clock", summary: "熟面孔回来，顺口打声招呼", tip: "之前至少有两天、三次互动的熟人，间隔 7 到 30 天回来时，星野会偶尔打声招呼，不追问行踪。",
    demo: ["冒个泡，大家晚上好。", "哟，好久不见！给你留个位。"] },
  story: { title: "等你报喜", icon: "book", summary: "听到新进展，接上之前的话题", tip: "提过比赛、面试、烘焙等计划后，等本人在同一段会话里说进展。只接已说出的结果，不主动催问。",
    demo: ["上次说的比赛，我拿了第一名！", "真拿第一啦！这回得给你鼓个掌。"] },
  listen: { title: "先听我说", icon: "chat", summary: "只想吐槽时，先把建议收起来", tip: "明确说只想吐槽后，接下来 15 分钟先听着，少给解决方案。后来主动求助，照常帮忙。",
    demo: ["今天真累，我只想吐槽。", "嗯，我听着。你慢慢说。"] },
  boundary: { title: "玩笑刹车", icon: "shield", summary: "说了别损我，就把玩笑收住", tip: "说「别损我」或「别玩梗」后，星野收起调侃。等本人明确说「可以开玩笑了」再恢复。",
    demo: ["今天别损我了。", "好，今天认真听你说。"] },
  audience: { title: "围观接梗", icon: "people", summary: "听出群友在互逗，不抢别人的话", tip: "只在群里用。看出话是说给别人的，就在旁边听着，有机会再轻轻接个梗，不替当事人回答。",
    demo: ["小陈，你又把闹钟按掉了吧哈哈哈。", "闹钟申请调岗了。"] },
  rps: { title: "猜拳记分", icon: "play", summary: "石头剪刀布，记住你俩的比分", tip: "三局两胜，平局重出。开局后 3 分钟内可接「我出剪刀」。说「星野，猜拳战绩」或「星野，清空猜拳战绩」，只查看或清除你在这段会话里的战绩。",
    demo: ["星野，猜拳，我出石头。", "我出剪刀！这局你赢。现在 1∶0，接着出吧。"] },
};
const categories = [
  ["熟人记忆", ["recall","preference","story","reunion"]],
  ["聊天节奏", ["interrupt","selective","style","closing"]],
  ["相处分寸", ["nickname","relationship","listen","boundary"]],
  ["趣味互动", ["rps","audience","nook","emotion"]],
];
const categoryOf = key => categories.findIndex(([,items])=>items.includes(key));
const keys = Object.keys(features);
const idPattern = /^[0-9A-F]{32}$/;
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const when = ms => Number.isFinite(ms) && ms > 0 && ms < 8.64e15
  ? new Intl.DateTimeFormat("zh-CN", {timeZone:"Asia/Singapore",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).format(ms)
  : "暂无时间";
const toggle = (key, title, enabled) => `<button type="button" class="ql-switch" role="switch" aria-label="${esc(title)}" aria-checked="${enabled}" data-switch="${key}"><i></i></button>`;
const field = (key,label,min,max,unit,value) => `<label class="ql-field"><span>${label}</span><span class="ql-number"><input type="number" inputmode="numeric" min="${min}" max="${max}" step="1" value="${esc(value)}" data-field="${key}" aria-label="${label}"><small>${unit}</small></span></label>`;
const button = (action,label,icon="") => `<button type="button" class="ql-text" data-ql="${action}">${icon ? ic(icon) : ""}${label}</button>`;

function validate(snap) {
  if (!Number.isInteger(snap?.revision) || typeof snap?.settings?.enabled !== "boolean" ||
      !keys.every(k => typeof snap.settings.features?.[k]?.enabled === "boolean") ||
      ![snap.groups,snap.settings.groups,snap.people,snap.recent].every(Array.isArray) || !snap.status)
    throw Error("实验室设置不完整，请核对服务端版本。");
  return snap;
}

function runtime(data) {
  const s = data.status;
  const status = (on,yes,no) => `<span class="${on ? "ql-good" : ""}">${ic(on ? "checkCircle" : "statusWait")}${on ? yes : no}</span>`;
  return `<div class="ql-runtime">
    ${status(s.installed,"已安装插件","未检测到插件")}
    ${status(s.humanlike,"拟人化总开关已开","拟人化总开关已关")}
    ${status(s.privateEnabled,"私聊拟人已开","私聊拟人未开")}
    <span>${ic("clock")}${s.observedAt ? "最近收到事件 "+esc(when(s.observedAt)) : "尚未收到事件"}</span>
  </div>`;
}

function behaviorList(settings, selected) {
  const current = categoryOf(selected);
  return `<div class="ql-columns"><div class="ql-menu">
    <div class="ql-categories" role="group" aria-label="行为分类">${categories.map(([title,items],i) =>
      `<button type="button" data-category="${i}" aria-pressed="${current===i}" title="${items.map(k=>features[k].title).join("、")}">${title}<small></small></button>`).join("")}</div>
    <div class="ql-choices">${categories[current][1].map((key,i) => {
    const item = features[key];
    return `<div class="ql-choice" style="order:${i*2}" data-selected="${key === selected}">
      <button class="ql-show" type="button" data-feature="${key}" aria-pressed="${key === selected}">
        <span class="ql-symbol">${ic(item.icon)}</span>
        <span><b>${item.title}</b><small>${item.summary}</small></span>
      </button>${toggle(key,item.title,settings.features[key].enabled)}
    </div>`;
  }).join("")}</div></div><section class="ql-editor" aria-label="行为示例与参数"></section></div>`;
}

function preview(settings,key) {
  const item = features[key], f = settings.features[key];
  const bubbles = item.demo.map((text,i) => {
    if (text == null) return `<div class="ql-silence">${ic("moon")}${item.silence}</div>`;
    const fromStar = key === "closing" ? i===1 : i===item.demo.length-1;
    return `<div class="ql-bubble ${fromStar ? "ql-star" : "ql-other"}">
      ${fromStar ? '<canvas width="48" height="48" role="img" aria-label="星野"></canvas>' : ""}<span>${text}</span></div>`;
  }).join("");
  return `<div class="ql-chat">
    <div class="ql-caption"><b>${ic("sparkle")}${item.title}</b><span>本地例句 · 不发到 QQ</span></div>
    ${bubbles}</div>
    <p class="ql-tip">${item.tip}</p>
    <div class="ql-rate">${field("probability","触发概率",0,100,"%",f.probability)}
      <input data-rate type="range" min="0" max="100" step="1" value="${esc(f.probability)}" aria-label="拖动调整触发概率">
    </div>
    ${field("cooldownMin","冷却时间",0,1440,"分钟",f.cooldownMin)}
    ${item.field ? field(...item.field,settings[item.field[0]]) : ""}
    <div class="ql-invalid" role="alert"></div>
    <p class="ql-fine">仅在符合条件时按概率触发。冷却设为 0 分钟可取消间隔。</p>`;
}

function peopleView(people) {
  return `<p class="ql-explain">同一个人在不同群和私聊里各自记录。退出后，这段关系不再学习。</p>
    <div class="ql-persons">${people.map((p,i) => {
      const role = p.relationship === "auto" ? roles[p.inferred] || roles.auto : roles[p.relationship] || roles.auto;
      return `<button type="button" class="ql-person" data-person="${i}"><span class="ql-symbol">${ic("user")}</span>
        <span class="ql-grow"><b>${esc(p.name || "未命名")}</b><small>${esc(p.scope)} · ${when(p.at)}</small></span>
        <span>${esc(p.optOut ? "已退出" : role)}${ic("chev")}</span></button>`;
    }).join("") || `<div class="ql-empty">${ic("people")}<b>还没有相处记录</b><p>范围内有符合条件的 QQ 互动后，再来看看吧。</p></div>`}</div>`;
}
function personFacts(facts = {}) {
  const entries = [
    ["专属称呼", facts?.nickname],
    ["口味偏好", facts?.preference],
    ["玩笑刹车", facts?.boundary === true && "暂不调侃"],
    ["先听我说", facts?.listen === true && "先听对方倾诉"],
    ["猜拳战绩", facts?.score],
  ].filter(([,value]) => typeof value === "string" && value.trim());
  if (!entries.length) return '<p class="ql-explain ql-nofacts">这段会话还没有记下称呼、口味、聊天偏好或猜拳战绩。</p>';
  return `<dl class="ql-facts" aria-label="这段会话的记录">${entries.map(([name,value]) =>
    `<div><dt>${name}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`;
}
function recentView(recent) {
  return `<p class="ql-explain">按新加坡时间展示网关记录的判断原因。触发一项行为不代表 QQ 已经发出消息。</p>
    ${recent.map(row => `<article class="ql-log"><span class="ql-symbol">${ic(features[row.key]?.icon || "pulse")}</span>
      <div class="ql-grow"><b>${esc(features[row.key]?.title || "聊天行为")}</b> <small>${esc(row.scope)}</small>
      <p>${esc(row.reason)}</p></div><time>${when(row.at)}</time></article>`).join("") ||
      `<div class="ql-empty">${ic("clock")}<b>暂无触发记录</b><p>这里仅显示网关实际记录的事件。</p></div>`}`;
}

function panel(title, content) {
  return `<div class="ql-sheet"><div class="ql-head"><h2>${title}</h2>
    <button type="button" class="ql-x" aria-label="关闭" data-dismiss>${ic("close")}</button></div>
    ${content}<div role="alert" class="ql-error"></div></div>`;
}
function groupPicker(sheet, data, draft, accept) {
  const labels = new Map(data.groups.map(g => [g.id.toUpperCase(),g.name]));
  const ids = new Set(draft.groups);
  for (const id of ids) if (!labels.has(id)) labels.set(id,"未命名群");
  sheet(panel("选择 QQ 群",`<p class="ql-explain">最多选择 100 个群。留空后，实验室不参与任何群聊。</p>
    <div class="ql-group-list"></div>
    <div class="ql-add"><input class="input" placeholder="32 位群 OpenID" aria-label="手动添加群 OpenID" maxlength="64" spellcheck="false" autocomplete="off">${button("add","添加","plus")}</div>
    <div class="ql-actions">${button("clear","全部取消")}<button type="button" class="btn primary" data-accept>确定</button></div>`), (el,close) => {
    el.setAttribute("aria-label","选择 QQ 群");
    const q = s => el.querySelector(s), list = q(".ql-group-list"), input = q(".ql-add input");
    function rows() {
      list.innerHTML = [...labels].map(([id,name]) => `<button type="button" data-id="${esc(id)}" aria-pressed="${ids.has(id)}">
        <span class="ql-grow"><b>${esc(name || "未命名群")}</b><small>${esc(id)}</small></span>${ic("check")}</button>`).join("") ||
        '<p class="ql-fine">尚未发现 QQ 群，也可以手动添加。</p>';
      count();
    }
    function count() { q("[data-accept]").textContent = `选好了（${ids.size}）`; }
    function roomFor(id) {
      const full = !ids.has(id) && ids.size>=100;
      q(".ql-error").textContent=full ? "最多选择 100 个群，请先取消其他群。" : "";
      return !full;
    }
    close.isDirty = () => !same([...ids].sort(),[...draft.groups].sort()) || !!input.value.trim();
    q("[data-dismiss]").onclick = () => close();
    list.onclick = e => {
      const b=e.target.closest("[data-id]"); if (!b) return;
      const id=b.dataset.id;
      if (!roomFor(id)) return;
      if (ids.has(id)) ids.delete(id); else ids.add(id);
      b.setAttribute("aria-pressed",ids.has(id)); count();
    };
    function add() {
      const id=input.value.trim().toUpperCase();
      if (!idPattern.test(id)) { q(".ql-error").textContent="请填写由 32 个十六进制字符组成的群 OpenID。"; return false; }
      if (!roomFor(id)) return false;
      if (!labels.has(id)) labels.set(id,"手动添加");
      ids.add(id); input.value=""; q(".ql-error").textContent=""; rows(); return true;
    }
    q('[data-ql="add"]').onclick = add;
    input.onkeydown = e => { if (e.key==="Enter" && !e.isComposing) { e.preventDefault(); add(); } };
    q('[data-ql="clear"]').onclick = () => { ids.clear(); input.value=""; q(".ql-error").textContent=""; rows(); };
    q("[data-accept]").onclick = () => {
      if (input.value.trim() && !add()) return;
      accept([...ids]); close(true);
    };
    rows();
  },"conversation-groups");
}

export async function mountConversationLab(body, {request, toast, confirmDialog, sheet}) {
  // V3 can redraw an expanded section in place. Keep its draft rather than starting a second editor.
  if (body.querySelector(".ql-lab")) return;
  const root = body.ownerDocument.createElement("section");
  root.className = "ql-lab";
  root.setAttribute("aria-label","拟人化实验室");
  body.replaceChildren(root);
  const q = sel => root.querySelector(sel);
  let data, draft, tab = "behaviors", selected = "recall", busy = false;
  const mounted = () => body.contains(root);
  const dirty = () => !same(data.settings,draft);
  const load = async () => validate(await request("GET", endpoint));
  const notice = text => { q(".ql-error").textContent = text; };
  const posting = async (part, payload) => validate(await request("POST",endpoint+"/"+part,{confirm:true, revision:data.revision, ...payload}));
  function renderEditor() {
    const editor = q(".ql-editor");
    editor.style.setProperty("--ql-order",String(categories[categoryOf(selected)][1].indexOf(selected)*2+1));
    editor.innerHTML = preview(draft,selected);
    const canvas = editor.querySelector("canvas");
    const ctx = canvas?.getContext?.("2d");
    if (ctx) drawPortrait(ctx,{frame:.3,action:selected==="nook" ? "sleep" : "idle",outfit:"pink"});
    root.querySelectorAll("[data-feature]").forEach(b => {
      const on = b.dataset.feature === selected;
      b.setAttribute("aria-pressed",on); b.closest(".ql-choice").dataset.selected=on;
    });
  }
  function counts() {
    const count = ids => ids.filter(k=>draft.features[k].enabled).length;
    q("[data-count]").textContent = `${count(keys)} / ${keys.length} 项已选`;
    root.querySelectorAll("[data-category]").forEach(b => {
      const [name,items] = categories[+b.dataset.category];
      b.querySelector("small").textContent=`${count(items)}/${items.length}`;
      b.setAttribute("aria-label",`${name}，已选 ${count(items)} 项，共 ${items.length} 项`);
    });
  }
  function sync() {
    q(".savebar").hidden = !dirty() && !q('[data-field][aria-invalid="true"]');
    q("[data-groups]").textContent = draft.groups.length ? `已选 ${draft.groups.length} 个群` : "未选群";
    counts();
    const summary = !draft.enabled ? "实验室未启用，可先调整参数。" :
      !draft.private && !draft.groups.length ? "还没有选择生效范围。" :
      !data.status.installed ? "设置可保存，待网关安装插件。" :
      !data.status.humanlike ? "请先打开拟人化总开关。" :
      draft.private && !data.status.privateEnabled ? "主人私聊需要先在拟人化设置中启用私聊拟人。" :
      !data.status.observedAt ? "还未收到网关事件，暂时无法确认运行效果。" : "以网关最近记录的判断为准。";
    q("[data-summary]").textContent = summary;
  }
  function drawPane() {
    root.querySelectorAll("[data-pane]").forEach(b => b.setAttribute("aria-pressed",b.dataset.pane===tab));
    q(".ql-content").innerHTML = tab==="behaviors" ? behaviorList(draft,selected) : tab==="people" ? peopleView(data.people) : recentView(data.recent);
    if (tab==="behaviors") { renderEditor(); counts(); }
  }
  function draw() {
    root.innerHTML = `<header class="ql-header">
        <div class="ql-master"><div class="ql-grow"><h3>QQ 聊天实验</h3><p data-summary></p></div>${toggle("enabled","实验室总开关",draft.enabled)}</div>
        ${runtime(data)}
      </header>
      <div class="ql-scope"><div>${ic("user")}<b>主人私聊</b>${toggle("private","主人私聊",draft.private)}</div>
        <button type="button" data-ql="groups">${ic("group")}<b>QQ 群聊</b><span data-groups></span>${ic("chev")}</button></div>
      <div class="ql-bar">
        <div class="ql-tabs" role="group" aria-label="浏览实验室">${Object.entries(tabs).map(([k,t])=>`<button type="button" data-pane="${k}">${t}</button>`).join("")}</div>
        <span data-count></span><button type="button" data-ql="refresh" aria-label="同步最新配置与记录" title="同步最新配置与记录">${ic("refresh")}</button>
      </div>
      <div class="ql-content"></div>
      <div class="savebar" hidden><div class="ql-grow"><span>尚未保存</span><p role="alert" class="ql-error"></p></div>
        <button type="button" class="btn" data-ql="revert">撤销</button><button type="button" class="btn primary" data-ql="save">保存设置</button>
      </div>`;
    drawPane(); sync();
  }
  function adopt(snapshot) {
    data=snapshot; draft=structuredClone(data.settings); draw();
  }
  function setBusy(on) {
    busy=on;
    root.setAttribute("aria-busy",String(on));
    root.querySelectorAll("button,input").forEach(b=>{ b.disabled=on; });
  }
  function valid(focus = true) {
    const bad=q('[data-field][aria-invalid="true"]');
    const err=q(".ql-invalid");
    if (err) err.textContent=bad ? `${bad.getAttribute("aria-label")}请输入 ${bad.getAttribute("min")} 到 ${bad.getAttribute("max")} 之间的整数。` : "";
    if (bad && focus) bad.focus();
    return !bad;
  }
  async function refresh() {
    setBusy(true);
    try {
      const snapshot=await load();
      if (!mounted()) return;
      if (!dirty()) { adopt(snapshot); toast("已读取最新设置与记录"); return; }
      // Reapply only fields edited here. Ask explicitly if the same field changed elsewhere.
      const proposed=structuredClone(snapshot.settings), conflicts=[];
      function merge(old,mine,next,key,title) {
        if (same(old[key],mine[key])) return;
        if (!same(old[key],next[key]) && !same(mine[key],next[key])) conflicts.push(title);
        next[key]=structuredClone(mine[key]);
      }
      for (const [key,title] of Object.entries({enabled:"总开关",private:"主人私聊",groups:"群聊范围",emotionMinutes:"情绪持续",interruptMs:"等补充消息",closingMinutes:"收尾判断窗口"}))
        merge(data.settings,draft,proposed,key,title);
      for (const key of keys) for (const field of ["enabled","probability","cooldownMin"])
        merge(data.settings.features[key],draft.features[key],proposed.features[key],field,features[key].title);
      if (conflicts.length && !await confirmDialog({title:"有设置被同时修改", body:`${[...new Set(conflicts)].join("、")}有冲突。继续会保留你对这些项目的修改，并同步其他设置。核对后还需手动保存。`,ok:"保留我的改动"})) return;
      if (!mounted()) return;
      data=snapshot; draft=proposed; draw(); toast(dirty() ? "已同步，当前改动仍需保存" : "已是最新设置");
    } catch(e) { toast(message(e)); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!dirty()) return;
    setBusy(true); notice("");
    try {
      const result=await posting("set",{settings:structuredClone(draft)});
      if (!mounted()) return;
      adopt(result); toast("实验室设置已保存");
    } catch(e) {
      notice(e.status===409 ? "别处已修改。点上方刷新按钮核对，当前改动会保留。" : message(e));
    } finally { setBusy(false); }
  }
  function editPerson(p) {
    if (dirty()) { toast("请先保存或撤销当前的行为设置。"); return; }
    let role=p.relationship, optOut=p.optOut;
    const title=esc(p.name || "未命名");
    const choices=Object.entries(roles).map(([key,t]) => `<button type="button" data-role="${key}" aria-pressed="${role===key}">${t}</button>`).join("");
    sheet(panel("相处方式",`<p class="ql-who"><b>${title}</b><span>${esc(p.scope)}</span></p>
      ${personFacts(p.facts)}
      <div class="ql-roles" role="group" aria-label="相处方式">${choices}</div>
      <p class="ql-explain">自动判断为${esc(roles[p.inferred] || "暂无结论")}。修改只影响相处语气。</p>
      <div class="ql-opt"><span>退出这段关系的学习</span>${toggle("opt","退出这段关系的学习",optOut)}</div>
      <div class="ql-actions">${button("reset","重置关系","refresh")}<button type="button" class="btn primary" data-commit>保存关系</button></div>`),
    (el,close) => {
      el.setAttribute("aria-label","相处方式");
      const get=s=>el.querySelector(s), commit=get("[data-commit]"), err=get(".ql-error");
      const changed=()=>role!==p.relationship || optOut!==p.optOut;
      const check=()=>{ commit.disabled=!changed() || busy; };
      close.isDirty=changed; close.isBusy=()=>busy;
      get("[data-dismiss]").onclick=()=>close();
      get("[data-switch]").onclick=e=>{ if (!busy) { optOut=!optOut;e.currentTarget.setAttribute("aria-checked",optOut);check(); } };
      el.querySelectorAll("[data-role]").forEach(b=>{ b.onclick=()=>{
        if (busy) return;
        role=b.dataset.role;
        el.querySelectorAll("[data-role]").forEach(c=>c.setAttribute("aria-pressed",role===c.dataset.role));check();
      }; });
      const apply=async action=>{
        if (busy || (action==="set" && !changed())) return;
        if (action==="reset" && !await confirmDialog({title:"重置这段关系？",body:`清除「${title}」在${esc(p.scope)}的学习记录、指定关系、称呼、口味、聊天偏好和猜拳战绩。保留已保存的退出选择。其他人和会话不受影响。`,ok:"确认重置",danger:true})) return;
        if (busy || !el.isConnected || !mounted()) return;
        setBusy(true); err.textContent="";
        el.querySelectorAll("button").forEach(b=>{b.disabled=true;});
        try {
          const next=await posting("person",{id:p.id,action,...(action==="set" ? {relationship:role,optOut} : {})});
          close(true); if (mounted()) { adopt(next); toast(action==="set" ? "相处方式已保存" : "关系已重置"); }
        } catch(e) { err.textContent=e.status===409 ? "这段关系可能已改变。请关闭后刷新记录再编辑。" : message(e); }
        finally { setBusy(false); el.querySelectorAll("button").forEach(b=>{b.disabled=false;});check(); }
      };
      get('[data-ql="reset"]').onclick=()=>apply("reset");commit.onclick=()=>apply("set");check();
    },"conversation-person");
  }
  root.oninput=e=>{
    if (busy) return;
    const input=e.target;
    if (input.hasAttribute("data-rate")) {
      const number=q('[data-field="probability"]');
      number.value=input.value; number.setAttribute("aria-invalid","false");
      draft.features[selected].probability=Number(input.value); valid(false); sync(); return;
    }
    const key=input.dataset.field;
    if (!key) return;
    const n=Number(input.value);
    const ok=input.value.trim()!=="" && Number.isInteger(n) && n>=Number(input.getAttribute("min")) && n<=Number(input.getAttribute("max"));
    input.setAttribute("aria-invalid",!ok);
    valid(false);
    if (!ok) { sync(); return; }
    if (key==="probability") q("[data-rate]").value=input.value;
    if (key==="probability" || key==="cooldownMin") draft.features[selected][key]=n;
    else draft[key]=n;
    sync();
  };
  root.onclick=async e=>{
    const b=e.target.closest("button"); if (!b || busy || b.disabled) return;
    const {feature, switch:sw, person, pane, category, ql:action}=b.dataset;
    if (action==="retry") return start();
    if (action==="revert") return adopt(data);
    if (!valid()) return;
    if (category != null) {
      if (+category === categoryOf(selected)) return;
      selected=categories[+category][1][0];
      drawPane();
      q(`[data-category="${category}"]`).focus({preventScroll:true});
    } else if (feature) {
      if (selected===feature) return;
      selected=feature; renderEditor();
      if (root.clientWidth && root.clientWidth<=690) {
        const y=b.getBoundingClientRect().top;
        if (y<175 || y>root.ownerDocument.defaultView.innerHeight*.58) b.closest(".ql-choice").scrollIntoView({block:"start"});
      }
    } else if (sw) {
      const target=sw in features ? draft.features[sw] : draft;
      const key=sw in features ? "enabled" : sw;
      target[key]=!target[key]; b.setAttribute("aria-checked",target[key]); sync();
    } else if (pane) { tab=pane; drawPane(); }
    else if (person!=null) editPerson(data.people[Number(person)]);
    else if (action==="groups") groupPicker(sheet,data,draft,groups=>{ draft.groups=groups;sync(); });
    else if (action==="refresh") await refresh();
    else if (action==="save") await save();
  };
  async function start() {
    busy=true;
    root.innerHTML='<p class="ql-loading" role="status">正在读取聊天设置…</p>';
    try { const snapshot=await load(); if (mounted()) adopt(snapshot); }
    catch(e) {
      if (mounted()) root.innerHTML=`<div class="ql-empty" role="alert">${ic("warn")}<p>${esc(message(e))}</p>${button("retry","再试一次","refresh")}</div>`;
    } finally { busy=false; }
  }
  await start();
}

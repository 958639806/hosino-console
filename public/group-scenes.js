// Per-group presets are independent of the humanlike editor's unsaved fields.
const PATH = "/api/fun/group-scenes";
const KEY = /^group:[a-f0-9]{32}$/;
const HOUR = 3600000, DAY = 24 * HOUR;
const MODES = { normal: "照常", friends: "熟人群", mention: "仅点名" };
const HINTS = {
  normal: "沿用本群原有的回复规则。",
  friends: "在原本允许的回复里适当接梗，不额外触发回复。",
  mention: "只在有人点名星野时才考虑回复。"
};
const MINUTES = [30, 60, 120, 480];
const DEFAULT = { mode: "normal", night: false, quietUntil: 0 };
const validTime = n => Number.isSafeInteger(n) && n >= 0 && n < 8e15;
const shortId = key => key.slice(6,12) + "…" + key.slice(-4);
const duration = minutes => minutes === 30 ? "30 分钟" : minutes / 60 + " 小时";
const clock = stamp => new Date(stamp + 8 * HOUR).toISOString().slice(5,16).replace("T"," ");
const nowOf = data => data.now + Math.floor(performance.now() - data.at);

// Fail closed on malformed or partial responses. Only a listed group without
// an explicit record inherits the standard preset.
function snapshot(data) {
  if (data?.version !== 1 || data.ok === false || typeof data.ready !== "boolean" ||
      typeof data.revision !== "string" || !data.revision.trim() || !validTime(data.now) ||
      !data.groups || typeof data.groups !== "object" || Array.isArray(data.groups) ||
      !Array.isArray(data.available)) throw Error("invalid group-scene response");
  const items = new Map();
  for (const group of data.available) {
    if (!KEY.test(group?.key) || typeof group.key !== "string" || items.has(group.key) ||
        typeof group.name !== "string") throw Error("invalid group list");
    const saved = Object.hasOwn(data.groups, group.key) ? data.groups[group.key] : DEFAULT;
    if (typeof saved?.mode !== "string" || !Object.hasOwn(MODES, saved.mode) ||
        typeof saved.night !== "boolean" || !validTime(saved.quietUntil)) throw Error("invalid group scene");
    items.set(group.key, { name:group.name, saved });
  }
  const applied = typeof data.applied === "boolean" ? data.applied : null;
  const observedAt = validTime(data.observedAt) ? data.observedAt : null;
  return { items, ready:data.ready, now:data.now, revision:data.revision, at:performance.now(),
    applied, observedAt, reason:data.reason };
}

function gatewayStatus(data, justSaved) {
  if (!data) return "";
  const when = data.observedAt ? "（" + clock(data.observedAt) + "）" : "";
  const ack = data.applied === true ? "网关已读取此版本" + when : data.applied === false
    ? "等待网关读取，可刷新核对" : "暂时无法确认网关是否已读取，可刷新核对";
  const blocked = { stale:"运行状态已过期", invalid:"运行状态异常", not_ready:"执行端未就绪" };
  return (justSaved ? "设置已保存，" : "") + ack + "。" + (data.ready ? "" :
    (blocked[data.reason] || "执行端未就绪") + "。可以预览，暂时不能保存。");
}

// The daily window is [23:00, 08:00) in UTC+8, including when a one-time
// quiet period runs into the following morning. No timer writes any setting.
function nightEnd(stamp) {
  const hour = (stamp + 8 * HOUR) % DAY;
  if (hour < 8 * HOUR) return stamp + 8 * HOUR - hour;
  if (hour >= 23 * HOUR) return stamp + DAY + 8 * HOUR - hour;
  return 0;
}

export function scenePlan(saved, draft, now) {
  const { mode, night, quietMinutes } = draft;
  const previous = saved.quietUntil > now ? saved.quietUntil : 0;
  const until = quietMinutes === null ? previous : quietMinutes ? now + quietMinutes * 60000 : 0;
  const changes = [];
  if (mode !== saved.mode) changes.push(["回复方式", MODES[saved.mode], MODES[mode]]);
  if (night !== saved.night) changes.push(["夜间安静", saved.night ? "开" : "关", night ? "每天 23:00–08:00" : "关"]);
  if (quietMinutes || (quietMinutes === 0 && previous)) {
    changes.push(["临时安静", previous ? "至 " + clock(previous) : "无", until ?
      "从保存起 " + duration(quietMinutes) + "，预计至 " + clock(until) : "取消"]);
  }
  const end = Math.max(until, night ? nightEnd(until || now) : 0);
  const reasons = [until && "临时安静", night && (nightEnd(now) || nightEnd(until || now)) && "夜间安静"].filter(Boolean);
  const effect = mode === "mention" ? "仅被点名时可回，安静时段结束后也一样。" :
    end ? reasons.join("和") + "期间仅被点名时可回，" + (quietMinutes ? "预计 " : "") + clock(end) + " 恢复「" + MODES[mode] + "」。" :
    "按「" + MODES[mode] + "」回复。" + (night ? "每天 23:00 到次日 08:00 仅被点名时可回。" : "");
  return { changes, effect, end, until };
}

const scope = "只改本群，不影响其他群和私聊。原有开关、权限、退出名单、技术模式和限额仍然有效。";
const mentionRule = "安静或仅点名时，可 @星野或直接回复她。网关配置了称呼后，也能直接叫她的名字。暂停主动搭话、主动早安和潜水贴图。相处手帐也会暂停使用和学习，已保存的设置保留。未点名的普通消息不触发新回复，也不写入本轮长期记忆。";
const preview = plan => `<div class="gs-preview">
  <strong>${plan.changes.length ? "变更预览" : "当前设置"}</strong>
  ${plan.changes.map(([name, from, to]) => `<div class="gs-diff"><span>${name}</span><span>${from} → <b>${to}</b></span></div>`).join("")}
  <div class="gs-effect">${plan.effect}</div></div>`;

function fields(saved, draft, now) {
  const active = saved.quietUntil > now;
  return `<fieldset class="gs-modes"><legend>回复方式</legend>
    ${Object.entries(MODES).map(([key, label]) => `<label>
      <input type="radio" name="group-scene-mode" value="${key}" ${draft.mode === key ? "checked" : ""}>
      <span><b>${label}</b><small>${HINTS[key]}</small></span></label>`).join("")}
    </fieldset><small data-gs-hint>${HINTS[draft.mode]}</small>
    <label class="gs-night"><span><b>夜间安静</b><small>每天 23:00 到次日 08:00</small></span>
      <input type="checkbox" data-gs-night ${draft.night ? "checked" : ""}></label>
    <label class="gs-timer"><span><b>临时安静</b><small data-gs-until>${active ? "至 " + clock(saved.quietUntil) : "未设置"}</small></span>
      <select data-gs-quiet class="input" aria-label="临时安静">
        <option value="">${active ? "保持到期时间" : "不设置"}</option>
        ${active ? '<option value="0">取消临时安静</option>' : ""}
        ${MINUTES.map(n => `<option value="${n}">${duration(n)}</option>`).join("")}
      </select></label>
    <div data-gs-preview aria-live="polite"></div>
    <p class="gs-note">${mentionRule}</p>
    <p class="gs-note">${scope}</p>`;
}

export function makeGroupScenes({read, sheet, confirm, esc, icon, onMember}) {
  const pages = new WeakMap();
  const fetchState = async () => snapshot(await read("GET", PATH));
  const button = key => typeof key === "string" && KEY.test(key)
    ? `<button type="button" class="gs-entry" data-gs-open="${key}" aria-haspopup="dialog"><span>群场景</span><span data-gs-status>读取中</span>${icon("chev")}</button>` : "";

  function paint(page, state) {
    clearTimeout(state.timer);
    if (!page.isConnected) return;
    const data = state.data;
    const now = data && nowOf(data);
    let timed = false;
    for (const b of page.querySelectorAll("[data-gs-open]")) {
      const key = b.dataset.gsOpen;
      const row = data?.items.get(key);
      let text = data === undefined ? "读取中" : data === null ? "未读到" : !row ? "范围外" : "未就绪";
      if (row && data.ready && data.applied !== true) text = data.applied === false ? "待网关读取" : "待核对";
      if (row && data.ready && data.applied === true) {
        const {mode, night, quietUntil} = row.saved;
        const quiet = quietUntil > now;
        timed ||= quiet || night;
        text = quiet ? "临时安静" : night && nightEnd(now) ? "夜间安静" : MODES[mode] + (night ? " · 夜间安静" : "");
      }
      const target = b.querySelector("[data-gs-status]");
      if (target.textContent !== text) target.textContent = text;
      b.setAttribute("aria-label", (row?.name || shortId(key)) + " · 群场景 · " + text);
    }
    if (timed) state.timer = setTimeout(() => paint(page, state), 30000);
  }

  function publish(page, state, data) {
    ++state.seq;
    state.data = data;
    paint(page, state);
  }

  function bind(root, refresh = true) {
    const buttons = root.querySelectorAll("[data-gs-open]");
    if (!buttons.length) return;
    const page = root.closest(".v3page") || root;
    let state = pages.get(page);
    if (!state) {
      state = { seq:0 };
      pages.set(page, state);
    }
    for (const b of buttons) {
      b.onclick = () => open(b.dataset.gsOpen, page, state);
    }
    paint(page, state);
    if (refresh || !state.seq) {
      const id = ++state.seq;
      fetchState().catch(() => null).then(data => {
        if (state.seq === id) publish(page, state, data);
      });
    }
  }

  function enter(key,page,options={}) {
    if(typeof key!=="string" || !KEY.test(key) || !page?.isConnected)return;
    let state=pages.get(page);
    if(!state){state={seq:0};pages.set(page,state)}
    return open(key,page,state,options);
  }
  function open(key, page, state, options={}) {
    if (!KEY.test(key)) return;
    return sheet(`<div class="gs-header"><h2 id="gs-title">群聊场景</h2>
      <button type="button" class="btn sm" data-gs-reload>${icon("refresh")}刷新</button></div>
      <div class="gs-group"><b data-gs-name></b><small>${shortId(key)} · UTC+8</small></div>
      <div class="sx-range"><span>只改这个群的接话方式。多群共用的「少插话」在拟人化实验室。</span>
      ${options.from && onMember?'<button type="button" class="btn sm" data-gs-member disabled>本群成员偏好</button>':""}</div>
      <fieldset data-gs-fields disabled></fieldset>
      <div class="gs-foot"><div role="status" data-gs-feedback></div>
        <div class="gs-actions"><button type="button" class="btn sm" data-gs-record hidden>改动记录</button><button type="button" class="btn" data-gs-cancel>取消</button>
        <button type="button" class="btn primary" data-gs-save disabled>核对更改</button></div></div>`, (el, close) => {
      el.classList.add("gs-sheet");
      el.setAttribute("aria-labelledby","gs-title");
      const pick = name => el.querySelector(`[data-gs-${name}]`);
      const area = pick("fields"), refresh = pick("reload"), cancel = pick("cancel"), save = pick("save");
      let data, saved, draft, locked = true, pending = "", feedback = "", lastPreview = "", poll, pollGeneration = 0;
      let justSaved = false, unverifiedTimer, wanted=options.restore, recordId="";
      const members=pick("member"),record=pick("record");
      if(members)members.onclick=async()=>{
        if(pending||locked||!data?.items.has(key))return;
        if(await close()!==false && page.isConnected)onMember({group:key,from:options.from});
      };
      if(record)record.onclick=async()=>{
        if(!recordId||!justSaved||pending)return;
        if(await close()!==false&&page.isConnected)location.hash="#/changes/"+recordId;
      };
      const plan = () => scenePlan(saved, draft, nowOf(data));
      close.isBusy = () => pending === "save";
      close.isDirty = () => !!draft && !!plan().changes.length;
      cancel.onclick = () => { if (!close.isBusy()) close(true); };

      const paintForm = () => {
        const busy = !!pending;
        const summary = draft && plan();
        if (draft) {
          const html = preview(summary);
          if (html !== lastPreview) {
            pick("preview").innerHTML = lastPreview = html;
            pick("hint").textContent = HINTS[draft.mode];
            pick("until").textContent = draft.quietMinutes ? "从保存时起算" :
              saved.quietUntil > nowOf(data) ? "至 " + clock(saved.quietUntil) : "未设置";
          }
          if (saved.quietUntil && saved.quietUntil <= nowOf(data)) {
            if (!draft.quietMinutes) pick("until").textContent = "已到期";
            const selector = pick("quiet");
            selector.options[0].textContent = "不设置";
            if (draft.quietMinutes === 0) {
              draft.quietMinutes = null;
              selector.value = "";
              close.markSaved();
            }
            selector.querySelector('[value="0"]')?.remove();
          }
        }
        refresh.disabled = area.disabled = busy;
        cancel.disabled = close.isBusy();
        if(members)members.disabled=busy||locked||!data?.items.has(key);
        if(record)record.hidden=!recordId||!justSaved||locked||busy;
        save.disabled = busy || locked || !data?.ready || !summary?.changes.length;
        const editing = summary?.changes.length && data?.ready;
        const message = pending === "load" ? "正在读取群场景…" : feedback ||
          (editing ? "改动尚未保存，核对后再确认。" : gatewayStatus(data, justSaved));
        pick("feedback").dataset.tone = locked || !data?.ready ? "warn" : data.applied === true ? "ok" : "waiting";
        if (pick("feedback").textContent !== message) pick("feedback").textContent = message;
      };

      function stopPolling() {
        ++pollGeneration;
        clearTimeout(poll);
      }

      function watchReadback(index = 0) {
        if (data.applied === true || index >= 3 || !el.isConnected) return;
        const id = pollGeneration;
        const active = () => id === pollGeneration && el.isConnected && !pending && !close.isDirty();
        poll = setTimeout(async () => {
          if (!active()) return;
          try {
            const next = await fetchState();
            if (!active()) return;
            publish(page, state, next);
            if (next.revision !== data.revision || !next.items.has(key)) {
              locked = true;
              feedback = "设置已变化，请刷新核对最新版本。";
            } else {
              data = next;
              watchReadback(index + 1);
            }
          } catch {
            if (!active()) return;
            feedback = "已保存，暂时无法核对网关状态。请刷新重试。";
          }
          paintForm();
        }, [2000, 4000, 8000][index]);
      }

      function accept(next, preserve) {
        const item = next.items.get(key);
        // A POST can succeed even if the follow-up read fails. Avoid
        // accidentally restarting a one-time quiet period after recovery.
        if (preserve && unverifiedTimer && data.revision !== next.revision &&
            Math.abs(item.saved.quietUntil - unverifiedTimer) < 30000) draft.quietMinutes = null;
        unverifiedTimer = undefined;
        // Keep only deliberate local edits after refresh or conflict.
        draft = {
          mode: preserve && draft.mode !== saved.mode ? draft.mode : item.saved.mode,
          night: preserve && draft.night !== saved.night ? draft.night : item.saved.night,
          quietMinutes: preserve ? draft.quietMinutes : null
        };
        data = next;
        saved = item.saved;
        let note="";
        if(wanted){
          const d=wanted, p=d.patch;wanted=null;
          if(!preserve&&data.ready&&d.group===key&&d.kind==="scene"&&d.revision===data.revision&&p&&
             Object.keys(p).length&&Object.keys(p).every(k=>(
               k==="mode"&&typeof p.mode==="string"&&Object.hasOwn(MODES,p.mode)||
               k==="night"&&typeof p.night==="boolean"||
               k==="quietMinutes"&&p.quietMinutes===0&&saved.quietUntil>nowOf(data)))){
            Object.assign(draft,p);
            note="已回填可恢复的草稿，请核对下方差异再保存。";
          }else note="范围或版本有变化，未回填草稿。请返回改动记录重新核对。";
        }
        pick("name").textContent = item.name || "本群";
        area.innerHTML = fields(saved, draft, nowOf(data));
        lastPreview = "";
        if (draft.quietMinutes === 0 && saved.quietUntil <= nowOf(data)) draft.quietMinutes = null;
        pick("quiet").value = draft.quietMinutes ?? "";
        close.markSaved();
        locked = false;
        feedback = note || (preserve && data.ready && close.isDirty() ? "已刷新，保留了你的改动。请重新核对变更预览。" : "");
      }

      async function load() {
        if (pending) return;
        stopPolling();
        justSaved = false;
        const requestId = ++state.seq;
        pending = "load";
        locked = true;
        paintForm();
        try {
          const next = await fetchState();
          if (state.seq === requestId) publish(page, state, next);
          const item = next.items.get(key);
          if (!item) {
            feedback = "本群不在可设置范围内，无法保存。";
            return;
          }
          accept(next, close.isDirty());
        } catch {
          if (state.seq === requestId) publish(page, state, null);
          feedback = draft ? "暂时读不到最新设置。草稿还在，请刷新后再核对。" : "暂时读不到本群场景，请刷新重试。";
        } finally {
          pending = "";
          paintForm();
        }
      }
      refresh.onclick = load;
      area.onchange = () => {
        if (!draft || pending) return;
        stopPolling();
        justSaved = false;
        cancel.textContent = "取消";
        const mode = area.querySelector('[name="group-scene-mode"]:checked')?.value;
        const value = pick("quiet").value;
        const minutes = value === "" ? null : Number(value);
        if (!Object.hasOwn(MODES, mode) || ![null,0,...MINUTES].includes(minutes)) return;
        if (minutes !== draft.quietMinutes) unverifiedTimer = undefined;
        draft = { mode, night:pick("night").checked, quietMinutes:minutes };
        close.markSaved();
        if (!locked) feedback = "";
        paintForm();
      };

      save.onclick = async () => {
        if (pending || locked || !data?.ready || !close.isDirty()) return;
        const payload = { confirm:true, revision:data.revision, key, ...draft };
        const label = esc(data.items.get(key).name || "本群") + " · " + shortId(key);
        pending = "save";
        feedback = "";
        paintForm();
        try {
          const ok = await confirm({ title:"确认保存群场景？", ok:"确认保存", body:
            `<div class="gs-confirm"><b>${label}</b><small>UTC+8</small>${preview(plan())}<p>${scope}</p><p>${mentionRule}</p></div>` });
          if (!ok || !el.isConnected || !page.isConnected || !close.isDirty()) return;
          locked = true;
          feedback = "正在保存并核对…";
          paintForm();
          if (payload.quietMinutes) unverifiedTimer = nowOf(data) + payload.quietMinutes * 60000;
          const response = await read("POST", PATH + "/set", payload);
          const result = snapshot(response);
          const fresh = await fetchState();
          publish(page, state, fresh);
          const submitted = result.items.get(key)?.saved;
          const found = fresh.items.get(key)?.saved;
          const minutes = payload.quietMinutes;
          const expiryMatches = submitted && (minutes === null
            ? submitted.quietUntil === saved.quietUntil || (!submitted.quietUntil && saved.quietUntil <= result.now)
            : minutes === 0 ? submitted.quietUntil === 0
            : Math.abs(submitted.quietUntil - result.now - minutes * 60000) < 30000);
          if (!found || !expiryMatches || result.revision === payload.revision || result.revision !== fresh.revision || found.quietUntil !== submitted.quietUntil ||
              [submitted, found].some(r => r.mode !== payload.mode || r.night !== payload.night)) {
            feedback = "回读结果与预览不一致，请刷新核对。草稿已保留。";
            return;
          }
          accept(fresh, false);
          justSaved = true;
          recordId=/^[a-f0-9]{24}$/.test(response.change?.id)?response.change.id:"";
          if(response.change?.unavailable)feedback=gatewayStatus(data,true)+" 改动记录未能写入，请勿重复保存。";
          try{options.onSaved?.()}catch{}
          cancel.textContent = "完成";
          watchReadback();
        } catch (err) {
          locked = true;
          if ([400,403,409].includes(err?.status)) unverifiedTimer = undefined;
          feedback = err?.status === 409 ? "设置已在别处更改。草稿已保留，请刷新后重新核对。"
            : err?.status === 403 ? "当前没有修改权限，请刷新核对。"
            : "暂时无法确认保存结果。请先刷新核对，避免重复设置。";
        } finally {
          pending = "";
          paintForm();
          if (el.isConnected) (locked ? refresh : justSaved ? cancel : save).focus({preventScroll:true});
        }
      };
      const timer = setInterval(() => {
        if (el.isConnected && !pending && draft) paintForm();
      }, 15000);
      const host = el.closest("[data-v3sheet]");
      const previous = host._onclose;
      host._onclose = () => { stopPolling(); clearInterval(timer); previous?.(); };
      void load();
    }, "group-scenes");
  }
  return { button, bind, open:enter };
}

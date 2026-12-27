const endpoint = "/api/fun/voices/paid-preview/";
const title = route => route === "daily" ? "QQ 日常配置" : "普通通话";
const paidModel = route => route === "daily" ? "s3-pro" : "drama-3";
const validId = value => typeof value === "string" && /^[0-9a-f]{32}$/.test(value);
const knownRoutes = r => r?.previewModel === "s3-pro-free" && ["drama-3", "s3-pro-free", null].includes(r.normalModel)
  && ["s3-pro", "s3-pro-free"].includes(r.dailyModel) && ["configured", "default", "unsupported"].includes(r.source)
  && typeof r.dailyPaid === "boolean" && typeof r.normalPaid === "boolean";
const hasSample = r => validId(r.referenceId) && typeof r.sample === "string" && r.sample.length > 0 && r.sample.length <= 40;
function canPay(r, owner, route) {
  if (owner !== true || !knownRoutes(r) || r.source === "unsupported" || !hasSample(r)) return false;
  if (route === "daily") return r.dailyPaid && r.source === "configured" && r.dailyModel === "s3-pro";
  return route === "normal" && r.normalPaid && r.normalModel === "drama-3";
}

export function voicePreviewPanel(r, voices, owner, esc) {
  if (!knownRoutes(r)) return '<p class="muted vv-quota" role="status">音色卡可用 s3-pro-free 免费试听。暂时无法核实线路，已暂停付费试听。</p>';
  const ref = r.referenceId, saved = voices.find(v => v.id === ref), def = voices.find(v => v.isDefault === true);
  const matches = validId(ref) && validId(def?.id) && ref === def.id;
  const shared = validId(ref) ? (saved ? esc(saved.title || saved.alias) : "手动设置的音色") : "请先在合成设置中选择音色";
  const slot = route => '<div class="vv-acts"><button type="button" class="btn" data-vvpaid="' + route + '">付费试听 · '
    + title(route) + '</button></div><div data-vvresult="' + route + '"></div>';
  const compare = validId(ref) && validId(def?.id) && !matches
    ? '<p class="hl-need" role="status" data-vvmismatch>音色库默认与已保存的音色不同。对比用已保存音色，音色卡用各自的音色。</p>'
    : "";
  const routes = ["daily", "normal"].filter(route => canPay(r, owner, route));
  const options = routes.length
    ? '<details class="vv-adv"><summary>对比付费线路</summary><p class="muted vv-meta">每条线路单独确认，按 Fish 账单计费。只合成上面的示例句，不加情绪标记，不改设置、不发 QQ、不拨号。</p>'
      + routes.map(slot).join("") + '<p class="muted vv-meta" aria-live="polite" data-vvstatus></p></details>'
    : '<p class="muted vv-meta">当前仅开放免费试听。</p>';
  const daily = r.source === "unsupported" ? "请核对服务器配置" : r.dailyModel + (r.dailyModel === "s3-pro" ? " · 可能计费" : " · 免费版");
  const normal = r.normalModel === "drama-3" ? "drama-3 · 按量计费" : r.normalModel === "s3-pro-free" ? "s3-pro-free · 免费合成" : "请核对服务器配置";
  return '<div class="card vv-item" data-vvcompare><b>用同一音色对比</b>'
    + '<div class="vv-kv"><span>免费试听</span><em>s3-pro-free</em></div>'
    + '<div class="vv-kv"><span>QQ 日常配置</span><em>' + daily + '</em></div>'
    + '<div class="vv-kv"><span>普通通话合成</span><em>' + normal + '</em></div>'
    + '<p class="muted vv-meta">QQ 实际使用的型号取决于后台脚本及授权。低延迟通话使用独立的实时双工线路，不参与试听。</p>'
    + '<div class="vv-kv"><span>共用音色</span><em>' + shared + (matches ? " · 与音色库默认一致" : "") + '</em></div>'
    + (validId(ref) ? '<code class="vv-id">' + ref + '</code>' : "") + compare
    + (hasSample(r) ? '<p class="vv-desc">“' + esc(r.sample) + '”</p><div class="vv-acts"><button type="button" class="btn vv-play" data-vvfixed data-vvplay="' + ref + '"><span>免费试听</span></button></div>' : "")
    + options + '</div>';
}

async function requestAudio(data) {
  const res = await fetch(endpoint + "confirm", {
    method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json", "X-HS": "1" },
    body: JSON.stringify({ ...data, confirm: true, feeConfirmed: true }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    if (body?.error && ([400, 401, 403, 409, 423, 428, 429].includes(res.status) || body.code === "voice_preview_key_missing")) {
      throw Object.assign(new Error(body.error), { beforeDispatch: true });
    }
  }
  if (!res.ok || res.headers.get("x-voice-model") !== data.model
      || res.headers.get("content-type")?.split(";")[0] !== "audio/mpeg") throw new Error("audio");
  const blob = await res.blob();
  if (!blob.size) throw new Error("audio");
  return blob;
}

// Replays stay in this view. The paid path never uses the free fallback URL.
let release;
export function bindVoicePreview(root, r, { owner, post, confirmDialog, esc, stopFree }) {
  if (!root.isConnected) return;
  release?.();
  const box = root.querySelector("[data-vvcompare]");
  if (!box || !["daily", "normal"].some(route => canPay(r, owner, route))) return;
  const buttons = [...box.querySelectorAll("[data-vvpaid]")], players = [];
  const status = box.querySelector("[data-vvstatus]");
  let dead = false, busy = false, epoch = 0;
  const pause = except => { for (const audio of players) if (audio !== except) audio.pause(); };
  const invalidate = () => { epoch++; pause(); };
  const hidden = () => { if (document.hidden) invalidate(); };
  const closed = e => { if (!e.target.open) invalidate(); };
  const sections = [box.closest("details.v3sec"), box.querySelector("details")].filter(Boolean);
  const observer = new window.MutationObserver(() => { if (!box.isConnected) dispose(); });
  const dispose = () => {
    if (dead) return;
    dead = true;
    observer.disconnect();
    root.removeEventListener("click", freeClick, true);
    for (const el of sections) el.removeEventListener("toggle", closed);
    pause();
    for (const audio of players) URL.revokeObjectURL(audio.src);
    document.removeEventListener("visibilitychange", hidden);
    window.removeEventListener("hashchange", invalidate);
    window.removeEventListener("pagehide", invalidate);
    release = null;
  };
  release = dispose;
  document.addEventListener("visibilitychange", hidden);
  // 同一页内导航可能复用折叠面板，保留已生成的音频，卸载视图时才撤销本地地址。
  window.addEventListener("hashchange", invalidate);
  window.addEventListener("pagehide", invalidate);
  for (const el of sections) el.addEventListener("toggle", closed);
  for (let el = box.parentElement; el; el = el.parentElement) observer.observe(el, { childList: true });
  const freeClick = e => { if (e.target.closest("[data-vvplay]")) pause(); };
  root.addEventListener("click", freeClick, true);

  for (const btn of buttons) btn.onclick = async () => {
    if (busy || dead || btn.disabled || document.hidden || !box.isConnected) return;
    const route = btn.dataset.vvpaid;
    if (!canPay(r, owner, route)) return;
    const spec = { route, model: paidModel(route), referenceId: r.referenceId, sample: r.sample };
    const start = epoch, stale = () => dead || !box.isConnected || document.hidden || epoch !== start;
    busy = true;
    for (const b of buttons) b.disabled = true;
    let sent = false;
    status.textContent = "正在核对已保存音色和型号…";
    try {
      const p = await post("POST", endpoint + "prepare", spec);
      if (stale()) return;
      if (p?.validSeconds !== 60 || typeof p.token !== "string" || !/^[0-9a-f]{48}$/.test(p.token) || Object.keys(spec).some(k => p[k] !== spec[k])) throw new Error("音色或型号已变化，请刷新后再试。");
      status.textContent = "";
      const ok = await confirmDialog({
        title: "确认付费试听？", ok: "确认付费试听", danger: true, typeText: "付费",
        body: "<b>" + title(route) + " · " + spec.model + '</b><br>音色 <code class="vv-id">' + spec.referenceId
          + "</code><p>“" + esc(spec.sample) + "”</p>本次只合成这一句，按量计费，以 Fish 账单为准。提交后即使离开页面也可能计费。确认在 60 秒内有效。",
      });
      if (ok !== true || stale()) return;
      stopFree(); pause();
      sent = true;
      status.textContent = "已提交一次付费试听，请等待结果。";
      const blob = await requestAudio({ ...spec, token: p.token });
      if (dead || !box.isConnected) return;
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.style.cssText = "width:100%;max-width:100%;margin-top:8px";
      audio.setAttribute("aria-label", title(route) + "试听结果");
      audio.onplay = () => { stopFree(); pause(audio); };
      audio.onerror = () => { status.textContent = "浏览器无法播放这段音频，未重新合成。请核对 Fish 账单。"; };
      audio.src = URL.createObjectURL(blob);
      players.push(audio);
      box.querySelector('[data-vvresult="' + route + '"]').append(audio);
      btn.dataset.completed = "1";
      btn.textContent = title(route) + " · 已生成";
      status.textContent = "在本页重播无需再次付费。";
      if (!stale()) audio.play().catch(() => {});
    } catch (e) {
      if (dead || !box.isConnected) return;
      if (sent && !e?.beforeDispatch) {
        btn.dataset.completed = "1";
        btn.textContent = title(route) + " · 结果未知";
        status.textContent = "未取得可播放的音频，可能已计费。请核对 Fish 账单，页面不会自动重试。";
      } else status.textContent = e?.message || "请求未通过，请刷新后再试。";
    } finally {
      if (!sent && stale()) status.textContent = "确认已取消。";
      busy = false;
      for (const b of buttons) b.disabled = b.dataset.completed === "1";
    }
  };
}

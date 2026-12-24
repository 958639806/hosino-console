// 后台六页：原生 CLI、能力与任务、渠道与线路、权限、日志与诊断、网关配置。数据都写在本文件里，不发请求。
(() => {
  const { $, safe, icon, subbar } = HS;
  const $$ = (s, el) => [...el.querySelectorAll(s)];

  // ---------- 公共小件 ----------
  const code = s => `<code class="ad-code">${safe(s).replace(/([./])(?=\w)/g, "$1<wbr>")}</code>`;
  const tag = (t, c = "") => `<span class="tag ${c}">${t}</span>`;
  const sec = (title, body, side = "", cls = "") => `<section class="sec ${cls}"><header><h2>${title}</h2>${side}</header>${body}</section>`;
  const facts = rows => `<dl class="block ad-facts">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
  const stats = rows => `<div class="block ad-stats">${rows.map(([k, v, d]) => `<div><span>${k}</span><b class="num">${v}</b>${d ? `<small class="num">${d}</small>` : ""}</div>`).join("")}</div>`;
  const find = (label, hint) => `<label class="find">${icon("search")}<input type="search" data-find placeholder="${hint}" aria-label="${label}" autocomplete="off"></label>`;
  const sw = (key, on, label) => `<label class="ad-sw"><input type="checkbox" role="switch" data-sw="${safe(key)}" data-k="sw-${safe(key)}" ${on ? "checked" : ""} aria-label="${safe(label)}"><i></i></label>`;
  const chev = `<span class="dim">${icon("chev")}</span>`;

  // 渲染函数包一层 .ad；局部刷新时保住滚动位置和焦点
  const page = (name, render, wire) => {
    const html = id => `<div class="ad">${render(id)}</div>`;
    const mount = (main, id) => {
      const el = main.querySelector(".ad");
      const again = () => {
        if (!el.isConnected) return;
        const y = scrollY, k = document.activeElement?.dataset?.k;
        main.innerHTML = html(id); mount(main, id); scrollTo(0, y);
        if (k) $(`[data-k="${CSS.escape(k)}"]`, main)?.focus({ preventScroll: true });
      };
      wire?.(el, id, again);
    };
    HS.page(name, html, mount);
  };
  // 元素离开文档后自己停
  const every = (el, ms, fn) => { const t = setInterval(() => el.isConnected ? fn() : clearInterval(t), ms); };

  const toast = msg => {
    $(".ad-toast")?.remove();
    const t = document.createElement("div"); t.className = "ad-toast"; t.setAttribute("role", "status"); t.textContent = msg;
    document.body.append(t); setTimeout(() => t.remove(), 2800);
  };

  let seq = 0;
  function sheet(host, { title, body, foot }, wire) {
    const d = document.createElement("dialog"), h = "ad-h" + ++seq, from = document.activeElement;
    let dirty = false;
    d.className = "ad-sheet"; d.setAttribute("aria-labelledby", h);
    d.innerHTML = `<form novalidate autocomplete="off"><header><h2 id="${h}" ${/autofocus/.test(body + foot) ? "" : 'tabindex="-1" autofocus'}>${title}</h2><button type="button" class="ib" data-no aria-label="关闭">${icon("close")}</button></header><div class="ad-body">${body}</div><footer>${foot}</footer></form>`;
    const close = () => d.close();
    d.addEventListener("close", () => { d.remove(); if (from?.isConnected) from.focus({ preventScroll: true }); });
    d.addEventListener("input", e => { dirty = true; e.stopPropagation(); });
    d.addEventListener("change", e => e.stopPropagation());
    d.addEventListener("submit", e => { e.preventDefault(); e.stopPropagation(); });
    d.addEventListener("click", e => { e.stopPropagation(); if (e.target.closest("[data-no]") || (e.target === d && !dirty)) close(); });
    host.append(d); wire?.(d, close); d.showModal();
  }
  const ask = (host, { title, body = "", ok, danger, type }) => new Promise(res => {
    let yes = false;
    sheet(host, {
      title, body: body + (type ? `<label class="ad-field"><span>输入 ${safe(type)} 确认</span><input class="ad-mono" name="t" autocapitalize="off" spellcheck="false" autofocus></label>` : ""),
      foot: `<button type="button" class="btn" data-no ${type ? "" : "autofocus"}>取消</button><button class="btn ${danger ? "ad-solid" : "pri"}" data-yes ${type ? "disabled" : ""}>${ok}</button>`,
    }, (d, close) => {
      if (type) d.addEventListener("input", () => { $("[data-yes]", d).disabled = $("input", d).value.trim() !== type; });
      d.addEventListener("submit", () => { yes = true; close(); });
      d.addEventListener("close", () => res(yes));
    });
  });
  // 列表过滤：只藏行，不重绘，输入框不丢焦点
  const wireFind = el => $("[data-find]", el)?.addEventListener("input", e => {
    const q = e.target.value.trim().toLowerCase(); let n = 0;
    $$("[data-s]", el).forEach(r => { r.hidden = !!q && !r.dataset.s.toLowerCase().includes(q); if (!r.hidden) n++; });
    $$(".sec", el).forEach(s => { if ($("[data-s]", s)) s.hidden = !$$("[data-s]", s).some(r => !r.hidden); });
    const none = $("[data-none]", el); if (none) none.hidden = n > 0;
  });
  const none = `<p class="ad-empty" data-none hidden>没有找到</p>`;

  // 静默时段、配置版本：只在本页里记，不发请求
  const QUIET = { from: "21:55", to: "22:10" };
  const sgHM = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const sgNow = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Singapore" }).slice(0, 16).replace(" ", "T");
  const quietOn = () => { try { if (sessionStorage.getItem("hs-quiet") === "1") return true; } catch {} const t = sgHM(); return t >= QUIET.from && t < QUIET.to; };
  const quietBar = () => quietOn() ? `<div class="ad-quietbar" role="status">${icon("sleep")}<span>现在是静默时段（${QUIET.from}–${QUIET.to}，新加坡时间），只能查看，现在不能保存。</span></div>` : "";
  const REV = { n: 1 };
  const revNow = () => { try { const s = +sessionStorage.getItem("hs-rev"); if (s > 0) REV.n = s; } catch {} return REV.n; };
  const bumpRev = () => { REV.n = revNow() + 1; try { sessionStorage.setItem("hs-rev", String(REV.n)); } catch {} };
  const staleAsk = host => ask(host, { title: "预览之后配置又变了", body: "<p>刚才预览之后，配置被别处改过。请重新预览，这次没有保存。</p>", ok: "重新预览" });
  const bytes = n => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB";
  const PAGE = 5;
  const PG = { audit: 0, ops: 0 };
  const pager = (key, total) => {
    const pages = Math.max(1, Math.ceil(total / PAGE)), p = Math.min(PG[key], pages - 1); PG[key] = p;
    return total <= PAGE ? "" : `<div class="ad-pager"><button type="button" class="btn" data-pg="${key}" data-to="${p - 1}" ${p ? "" : "disabled"}>上一页</button><span class="num">第 ${p + 1} / ${pages} 页</span><button type="button" class="btn" data-pg="${key}" data-to="${p + 1}" ${p < pages - 1 ? "" : "disabled"}>下一页</button></div>`;
  };
  const slice = (key, xs) => xs.slice(PG[key] * PAGE, PG[key] * PAGE + PAGE);
  const saveBlob = (name, text, type = "text/plain;charset=utf-8") => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copyText = async text => { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } };
  const demoPic = label => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect fill="#efe6d6" width="320" height="180"/><text x="160" y="98" text-anchor="middle" fill="#3d3428" font-size="18">${label}</text></svg>`);
  const md = src => {
    const blocks = [];
    let s = safe(String(src ?? "")).replace(/\r\n/g, "\n");
    s = s.replace(/```([\w+-]*)\n?([\s\S]*?)(?:```|$)/g, (_, lang, code) => `\n\u0002${blocks.push(`<pre class="ad-md-code"${lang ? ` data-lang="${safe(lang)}"` : ""}><code>${code.replace(/\n$/, "")}</code></pre>`) - 1}\u0002\n`);
    const inline = t => t.replace(/`([^`\n]+)`/g, "<code>$1</code>").replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    const out = []; let list = null, para = [];
    const flushP = () => { if (para.length) { out.push(`<p>${para.map(inline).join("<br>")}</p>`); para = []; } };
    const flushL = () => { if (list) { out.push(`<${list.t}>${list.items.map(i => `<li>${inline(i)}</li>`).join("")}</${list.t}>`); list = null; } };
    for (const line of s.split("\n")) {
      let m;
      if ((m = /^\u0002(\d+)\u0002$/.exec(line))) { flushP(); flushL(); out.push(blocks[m[1]]); }
      else if ((m = /^(#{1,4})\s+(.*)$/.exec(line))) { flushP(); flushL(); out.push(`<h${Math.min(4, m[1].length) + 2}>${inline(m[2])}</h${Math.min(4, m[1].length) + 2}>`); }
      else if ((m = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(line))) { flushP(); const t = /\d/.test(m[1]) ? "ol" : "ul"; if (!list || list.t !== t) { flushL(); list = { t, items: [] }; } list.items.push(m[2]); }
      else if (!line.trim()) { flushP(); flushL(); }
      else { flushL(); para.push(line); }
    }
    flushP(); flushL();
    return out.join("");
  };

  // ================= 原生 CLI =================
  const CLI_CAP = 20 * 1024 * 1024;
  const isImgFile = f => /^image\//.test(f.type || "") || /\.(png|jpe?g|gif|webp)$/i.test(f.name || "");
  const TOOLS = [
    { id: "claude", n: "Claude Code", v: "2.1.80", d: "一般几秒到一两分钟", models: ["Opus", "Sonnet", "Haiku"], installed: 1, available: 1, authed: 1 },
    { id: "codex", n: "Codex", v: "0.98.0", d: "一般几秒到一两分钟", models: ["gpt-6-luna", "gpt-6-luna-mini"], installed: 1, available: 1, authed: 1 },
    { id: "antigravity", n: "Antigravity", v: "1.4.2", d: "比较慢，一般 20 秒到 2 分钟", models: ["gemini-3-pro", "gpt-oss-120b"], installed: 1, available: 1, authed: 1 },
    { id: "gemini", n: "Gemini CLI", v: "0.31.0", d: "要先在服务器上登录", models: [], installed: 1, available: 1, authed: 0, reason: "没有登录，要先在服务器上登录" },
    { id: "aider", n: "Aider", v: "", d: "服务器上还没有这个命令", models: [], installed: 0, available: 0, authed: 0, reason: "服务器上还没有安装这个命令" },
    { id: "opencode", n: "OpenCode", v: "0.4.1", d: "进程启动失败", models: [], installed: 1, available: 0, authed: 1, reason: "进程启动失败，暂时不可用" },
  ];
  const cliOk = t => t && t.installed !== 0 && t.available !== 0 && t.authed !== 0;
  const cliState = t => t.installed === 0 ? ["未安装", "ad-bad"] : t.available === 0 ? ["不可用", "ad-bad"] : t.authed === 0 ? ["未登录", "ad-warn"] : ["可用", ""];
  const cliSpeed = (tool, model) => tool !== "antigravity" ? "" : /gpt-oss/i.test(model || "") ? "快 · 几秒" : "慢 · 约 20–120 秒";
  const CLI_OWN = { on: true };
  try { if (sessionStorage.getItem("hs-cli-owner") === "0") CLI_OWN.on = false; } catch {}
  const setOwner = on => { CLI_OWN.on = !!on; try { sessionStorage.setItem("hs-cli-owner", on ? "1" : "0"); } catch {} };
  const CLI = [
    { id: "disk", n: "看看谁在占磁盘", tool: "Claude Code", model: "Opus", at: "昨天 23:48", msgs: [
      { u: "磁盘用到 86% 了，看看是谁在占，先别删" },
      { t: "df -h / && du -xh --max-depth=1 /var 2>/dev/null | sort -rh | head -5", s: "3.4 秒", o: "Filesystem      Size  Used Avail Use% Mounted on\n/dev/vda1        40G   34G  5.6G  86% /\n16G   /var\n12G   /var/lib\n3.1G  /var/log\n412M  /var/cache\n18M   /var/backups" },
      { t: "docker system df", s: "1.1 秒", o: "TYPE            TOTAL     ACTIVE    SIZE      RECLAIMABLE\nImages          23        9         11.2GB    7.9GB (70%)\nContainers      9         9         184MB     0B (0%)\nLocal Volumes   6         6         612MB     0B (0%)" },
      { a: "## 占用情况\n\n占得最多的是 Docker 旧镜像，一共 11.2 GB，其中 7.9 GB 没有容器在用。其次是系统日志，3.1 GB。\n\n- Docker 旧镜像 11.2 GB\n- 系统日志 3.1 GB\n\n可以先清两周前的旧镜像，不影响正在运行的 9 个容器：\n\n```\ndocker image prune -a --filter \"until=336h\"\n```\n\n大约能腾出 7.9 GB。要我执行吗？" },
      { u: "这是刚才的截图和记录", f: [{ n: "df.png", s: 18200, img: 1, url: demoPic("磁盘截图") }, { n: "df.txt", s: 420, img: 0, body: "Filesystem Size Used Avail Use%\n/dev/vda1 40G 34G 5.6G 86%" }] },
      { d: "完成，用时 38.4 秒" }] },
    { id: "cert", n: "证书还有几天到期", tool: "Codex", model: "gpt-6-luna", at: "昨天 20:15", msgs: [
      { u: "gw.example.com 的证书还有几天到期" },
      { t: "echo | openssl s_client -connect gw.example.com:443 -servername gw.example.com 2>/dev/null | openssl x509 -noout -enddate", s: "0.8 秒", o: "notAfter=Feb  3 02:14:09 2027 GMT" },
      { a: "2027 年 2 月 3 日到期，还有 41 天。自动续期已经开着，不用处理。" },
      { d: "完成，用时 9.7 秒" }] },
    { id: "backup", n: "升级前先备份数据", tool: "Antigravity", model: "gemini-3-pro", at: "12月22日", bad: 1, msgs: [
      { u: "把 /srv/sub2api/data 打包到 /srv/backup" },
      { t: "tar -czf /srv/backup/sub2api-20261222.tar.gz -C /srv/sub2api data", s: "2.0 秒", o: "tar: data: Cannot open: Permission denied\ntar: Exiting with failure status due to previous errors" },
      { a: "没有读取 `data` 目录的权限，备份没有完成。这个目录属于 root，需要换用有权限的账号再试。" },
      { d: "没有成功，退出码 2，用时 26.1 秒", bad: 1 }] },
    { id: "hang", n: "等一份很慢的报告", tool: "Antigravity", model: "gemini-3-pro", at: "12月21日", bad: 1, msgs: [
      { u: "把上周的巡检报告整理出来" },
      { t: "执行命令", in: "python3 /srv/report/weekly.py --wait", s: "超时", o: "" },
      { a: "这次等到上限还没有结果，已经停下来了。" },
      { d: "超时，已终止，用时 600.0 秒", bad: 1 }] },
  ];
  // 一次运行的时间线，画面只由已过去的时间决定，离开再回来也接得上
  const STEPS = [
    { t: "执行命令", in: "uptime", from: 1400, to: 2500, s: "1.1 秒", o: " 01:02:31 up 41 days,  3:17,  1 user,  load average: 0.32, 0.28, 0.25" },
    { t: "执行命令", in: "free -h && systemctl --failed --no-legend", from: 2700, to: 4100, s: "1.4 秒", o: "               total        used        free      shared  buff/cache   available\nMem:           3.8Gi       2.6Gi       214Mi        38Mi       1.0Gi       1.1Gi\nSwap:          2.0Gi       310Mi       1.7Gi" },
  ];
  const REPLY = "## 现在的状态\n\n服务器很空闲。已经连续运行 41 天，最近 15 分钟的负载是 0.25。\n\n- 内存用了 2.6 GB，还有 1.1 GB 可以用\n- 交换分区占用不高\n- 没有启动失败的服务\n\n唯一要留意的是磁盘，根分区用到 86%，还剩 5.6 GB。\n\n```\ndf -h /\n```";
  const TALK = 4500, PER = 45, TOTAL = TALK + REPLY.length * PER;
  const prog = r => { const ms = Date.now() - r.t0; return { ms, end: ms >= TOTAL, steps: STEPS.filter(x => ms >= x.from).map(x => ({ ...x, busy: ms < x.to })), text: REPLY.slice(0, Math.max(0, Math.floor((ms - TALK) / PER))) }; };
  const finish = (s, stopped) => {
    const p = prog(s.run);
    p.steps.forEach(x => s.msgs.push({ t: x.t, in: x.in, o: x.busy ? "" : x.o, s: x.busy ? "已中止" : x.s }));
    if (p.text) s.msgs.push({ a: p.text });
    s.msgs.push(stopped ? { d: `已中止，用时 ${(p.ms / 1000).toFixed(1)} 秒。已经执行的命令不会撤回。` } : { d: `完成，用时 ${(TOTAL / 1000).toFixed(1)} 秒` });
    delete s.run;
  };
  const settle = () => CLI.forEach(s => { if (s.run && prog(s.run).end) finish(s); });
  const para = t => md(t);
  const toolRow = x => `<details class="ad-tool"><summary>${icon("chev")}<code>${safe(x.t)}</code><span class="num">${x.busy ? "执行中" : x.s}</span></summary>${x.in || x.t ? `<div class="ad-ioh">输入</div><pre tabindex="0" aria-label="输入">${safe(x.in || x.t)}</pre>` : ""}${!x.in && !x.t && !(x.o && !x.busy) ? `<p class="ad-note">没有输入和输出</p>` : ""}<div class="ad-ioh">输出</div><pre tabindex="0" aria-label="输出">${safe(x.o && !x.busy ? x.o : "还没有输出")}</pre></details>`;
  const attName = f => typeof f === "string" ? f : f.n;
  const attUrl = f => typeof f === "object" ? (f.url || (f.img ? demoPic(f.n) : "")) : "";
  const attChip = (f, i, rm) => {
    const n = attName(f), s = typeof f === "object" && f.s != null ? bytes(f.s) : "", img = typeof f === "object" && f.img, url = attUrl(f);
    const body = `${icon(img ? "image" : "file")}<span class="grow"><b class="cut">${safe(n)}</b>${s ? `<small class="num">${s}</small>` : ""}</span>`;
    if (rm) return `<span class="ad-att">${body}<button type="button" class="ib" data-rm="${i}" aria-label="移除附件 ${safe(n)}">${icon("close")}</button></span>`;
    if (img && url) return `<button type="button" class="ad-att ad-att-img" data-full="${safe(url)}" aria-label="放大 ${safe(n)}">${url.startsWith("data:") || url.startsWith("blob:") ? `<img src="${safe(url)}" alt="">` : ""}${body}</button>`;
    return `<button type="button" class="ad-att" data-dlatt="${i}" data-name="${safe(n)}" aria-label="下载 ${safe(n)}">${body}</button>`;
  };
  const cliMsg = m => m.u != null ? `<div class="m me"><div class="bub">${safe(m.u).replace(/\n/g, "<br>")}${m.f ? `<div class="ad-atts">${m.f.map((f, i) => attChip(f, i)).join("")}</div>` : ""}</div></div>`
    : m.t ? toolRow(m) : m.a ? `<div class="ad-out">${para(m.a)}</div>` : `<div class="ad-end num ${m.bad ? "bad" : ""}">${m.d}</div>`;
  const takeAtt = (list, files) => {
    const next = [...list];
    for (const f of files) {
      if (next.length >= 10) { toast("每条最多 10 个附件"); break; }
      if (!f.size) { toast(`「${f.name || "附件"}」是空文件`); continue; }
      if (f.size > CLI_CAP) { toast(`「${f.name || "图片"}」有 ${bytes(f.size)}，超过单个文件上限 ${bytes(CLI_CAP)}`); continue; }
      const img = isImgFile(f);
      next.push({ n: f.name || (img ? "粘贴的图片" : "粘贴的文件"), s: f.size, img, url: URL.createObjectURL(f), body: img ? "" : f.name });
    }
    return next;
  };
  const showPic = (host, url, name) => sheet(host, { title: name || "图片", body: `<img class="ad-full" src="${safe(url)}" alt="${safe(name || "图片")}">`, foot: `<button type="button" class="btn" data-no>关闭</button>` });
  const dlAtt = f => {
    const name = attName(f), blob = typeof f === "object" && f.url && f.url.startsWith("blob:") ? null : new Blob([typeof f === "object" && f.body || name], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a"); a.href = blob ? URL.createObjectURL(blob) : f.url; a.download = name; a.click();
    if (blob) setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const attPicks = () => `<label class="ib ad-clip" aria-label="从相册选图片">${icon("image")}<input type="file" accept="image/*" multiple data-pick="img"></label><label class="ib ad-clip" aria-label="选择文件">${icon("clip")}<input type="file" multiple data-pick="file"></label>`;
  const modelOpts = t => (t.models || []).map((m, i) => `<option value="${safe(m)}">${safe(m)}${i ? "" : "（默认）"}${cliSpeed(t.id, m) ? " — " + cliSpeed(t.id, m) : ""}</option>`).join("");
  const toolPick = (name = "tool") => `<fieldset class="ad-opts"><legend hidden>工具</legend><div class="block">${TOOLS.map((t, i) => { const [st, cls] = cliState(t), ok = cliOk(t); return `<label class="ad-opt"><input type="radio" name="${name}" value="${t.id}" ${i || !ok ? "" : "checked"} ${ok ? "" : "disabled"}><span class="grow"><b>${t.n}</b><small>${ok ? t.d : (t.reason || t.d)}</small></span>${tag(st, cls)}<span class="ad-quiet num">${t.v}</span></label>`; }).join("")}</div></fieldset>`;
  const cliRows = id => `<a class="item" href="#/cli/new"><span class="grow"><b>新建会话</b><small>选工具、写指令，发送后才创建</small></span>${chev}</a>` + (CLI.map(s => `<a class="item" href="#/cli/${s.id}" ${s.id === id ? 'aria-current="true"' : ""}><span class="grow"><b class="cut">${safe(s.n)}</b><small class="cut">${s.tool}，${safe(s.model)}</small></span><span class="when num">${s.at}${s.run ? tag("运行中", "run") : s.bad ? tag("失败", "ad-bad") : ""}</span></a>`).join("") || `<p class="ad-empty">还没有会话</p>`);
  const power = (cls = "") => `<div class="ad-power ${cls}">${icon("warn")}<div><b>有服务器的完整权限</b><p>指令会直接在洛杉矶服务器上执行，中途不再询问。这里没有星野的人设和记忆。</p></div></div>`;
  const clock = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

  const wireAtt = (form, get, set, chips) => {
    $$("[data-pick]", form).forEach(inp => inp.addEventListener("change", e => { set(takeAtt(get(), e.target.files)); chips(); e.target.value = ""; }));
    const ta = $("textarea", form);
    ta?.addEventListener("paste", e => { const fs = [...(e.clipboardData?.files || [])]; if (!fs.length) return; e.preventDefault(); set(takeAtt(get(), fs)); chips(); });
    form.addEventListener("dragover", e => e.preventDefault());
    form.addEventListener("drop", e => { e.preventDefault(); if (e.dataTransfer?.files?.length) { set(takeAtt(get(), e.dataTransfer.files)); chips(); } });
  };
  const startCli = (toolId, model, title, text, att) => {
    const t = TOOLS.find(x => x.id === toolId) || TOOLS.find(cliOk);
    const n = { id: "s" + Date.now().toString(36), n: (title || text.split("\n")[0] || "新会话").slice(0, 80), tool: t.n, model: model || t.models[0] || "", at: "刚刚", msgs: [{ u: text || "看看附件", ...(att.length ? { f: att } : {}) }], run: { t0: Date.now() } };
    CLI.unshift(n); location.hash = "#/cli/" + n.id;
  };

  page("cli", id => {
    settle();
    if (!CLI_OWN.on) return `${subbar("原生 CLI", "more")}<div class="block"><p class="ad-empty">原生 CLI 只有主人能用，你的账号没有这个权限。</p></div>`;
    const s = CLI.find(x => x.id === id), v = s ? "chat" : id === "new" ? "new" : "list";
    const list = `<div class="list">${subbar("原生 CLI", "more", `<a class="ib" href="#/cli/new" aria-label="新建会话">${icon("plus")}</a>`)}${power("ad-m")}
      <section class="sec"><header><h2>会话</h2><span class="dim">同时只能运行一个</span></header><div class="block" data-rows>${cliRows(id)}</div></section></div>`;
    const fresh = () => `<form class="ad-new">${subbar("新建会话", "cli")}${power()}
      <p class="ad-note">选工具、写指令、加附件。发送时才创建会话。</p>
      <div class="ad-acts"><button type="button" class="btn" data-rf>${icon("refresh")}刷新工具状态</button></div>
      ${sec("工具", toolPick())}
      <label class="ad-field"><span>会话标题，可以不填</span><input name="title" maxlength="80" placeholder="不填就用第一句，最多 80 字" autocomplete="off"></label>
      <label class="ad-field"><span>型号</span><span class="ad-pick"><select name="model"></select>${icon("chev")}</span></label>
      <label class="ad-field"><span>指令</span><textarea name="text" rows="3" maxlength="32000" placeholder="例如：看看服务器现在忙不忙"></textarea><small class="num" data-count>0 / 32000</small><small class="ad-err" role="alert" hidden></small></label>
      <div class="ad-files" hidden></div>
      <div class="ad-acts">${attPicks()}</div>
      <p class="ad-note">单次最多运行 10 到 15 分钟。相册和文件分开选，也可以粘贴或拖进附件，最多 10 个。空文件和超过 ${bytes(CLI_CAP)} 的会拦住。</p>
      <button class="btn pri">开始运行</button></form>`;
    const wait = () => `<div class="none ad-cli-wait"><p>从左边选一个会话，或新建一个。</p><a class="btn pri" href="#/cli/new">新建会话</a></div>`;
    const chat = () => `<div class="chat"><div class="bar"><a class="ib back" href="#/cli" aria-label="返回会话列表">${icon("back")}</a><h1 class="cut">${safe(s.n)}<small class="cut">${s.tool}，${safe(s.model)}</small></h1><button class="ib" data-del aria-label="删除会话">${icon("trash")}</button></div>
      <div class="msgs"></div><div class="ad-run" hidden></div>
      <form class="comp"><textarea rows="1" maxlength="32000" placeholder="输入指令" aria-label="指令"></textarea><small class="num" data-count>0 / 32000</small><div class="ad-files"></div>
        <div class="row">${attPicks()}<span class="ad-root">${icon("warn")}<span class="cut">完整权限，直接执行</span></span><button class="ib go" aria-label="发送">${icon("send")}</button></div></form></div>`;
    return `<div class="split ad-cli" data-v="${v}">${list}${s ? chat() : id === "new" ? fresh() : wait()}</div>`;
  }, (el, id, again) => {
    if (!CLI_OWN.on) return;
    const s = CLI.find(x => x.id === id), rows = () => { const box = $("[data-rows]", el); if (box) box.innerHTML = cliRows(id); };
    const histClick = e => {
      const pic = e.target.closest("[data-full]"); if (pic) { showPic(el, pic.dataset.full, pic.getAttribute("aria-label")); return true; }
      const dl = e.target.closest("[data-dlatt]"); if (dl) {
        const msg = CLI.flatMap(x => x.msgs).find(m => m.f && m.f[+dl.dataset.dlatt] && attName(m.f[+dl.dataset.dlatt]) === dl.dataset.name);
        const f = msg?.f?.[+dl.dataset.dlatt] || { n: dl.dataset.name };
        dlAtt(f); toast("已开始下载"); return true;
      }
    };
    if (!s) {
      const f = $(".ad-new", el); if (!f) return every(el, 500, () => { const was = CLI.some(x => x.run); settle(); if (was && !CLI.some(x => x.run)) rows(); });
      let att = [];
      const files = $(".ad-files", f), chips = () => { files.innerHTML = att.map((x, i) => attChip(x, i, 1)).join(""); files.hidden = !att.length; };
      const toolOf = () => TOOLS.find(t => t.id === (f.tool?.value || f.querySelector("[name=tool]:checked")?.value)) || TOOLS.find(cliOk);
      const models = () => { const t = toolOf(); if (f.model) f.model.innerHTML = modelOpts(t) || `<option value="">没有可选型号</option>`; };
      models();
      f.addEventListener("change", e => { if (e.target.name === "tool") models(); });
      $("[data-rf]", f)?.addEventListener("click", () => { toast("已刷新工具状态"); again(); });
      wireAtt(f, () => att, xs => { att = xs; }, chips); chips();
      f.addEventListener("click", e => { const rm = e.target.closest("[data-rm]"); if (rm) { att.splice(+rm.dataset.rm, 1); chips(); } });
      const count = () => { const elc = $("[data-count]", f), ta = f.text; if (elc && ta) elc.textContent = `${ta.value.length} / 32000`; };
      f.text?.addEventListener("input", count); count();
      f.addEventListener("submit", e => {
        e.preventDefault(); e.stopPropagation();
        const text = (f.text?.value || "").trim(), err = $("[role=alert]", f), busy = CLI.find(x => x.run), t = toolOf();
        if (!cliOk(t)) { if (err) { err.hidden = false; err.textContent = t.reason || "这个工具现在不能用"; } else toast(t.reason || "这个工具现在不能用"); return; }
        if (busy) { const msg = `「${busy.n}」还在运行，等它结束或先中止`; if (err) { err.hidden = false; err.textContent = msg; } else toast(msg); return; }
        if (!text && !att.length) { if (err) { err.hidden = false; err.textContent = "先写一句要做什么"; } f.text?.setAttribute("aria-invalid", "true"); return f.text?.focus(); }
        startCli(t.id, f.model?.value, f.title?.value?.trim(), text, att);
      });
      return every(el, 500, () => { const was = CLI.some(x => x.run); settle(); if (was && !CLI.some(x => x.run)) rows(); });
    }
    const box = $(".msgs", el), bar = $(".ad-run", el), form = $(".comp", el), ta = $("textarea", form), go = $(".go", form), files = $(".ad-files", form);
    let att = [], sig = "", other;
    const end = () => { box.scrollTop = box.scrollHeight; };
    const paint = () => { box.innerHTML = s.msgs.map(cliMsg).join("") + `<div class="ad-live"></div>`; sig = ""; end(); };
    const state = () => {
      other = CLI.find(x => x.run && x !== s); go.disabled = !!(s.run || other); bar.hidden = !(s.run || other);
      if (s.run) bar.innerHTML = `<span class="ad-beat"></span><span class="grow"><span role="status">${s.tool} 正在运行</span> <span class="num" data-t aria-hidden="true"></span></span><button type="button" class="btn" data-stop>${icon("stop")}中止</button>`;
      else if (other) bar.innerHTML = `<span class="grow">「${safe(other.n)}」还在运行，同时只能运行一个</span><a class="btn" href="#/cli/${other.id}">去看看</a>`;
    };
    const tick = () => {
      if (s.run) {
        const p = prog(s.run);
        if (p.end) { finish(s); paint(); state(); rows(); return; }
        const live = $(".ad-live", box), near = box.scrollHeight - box.scrollTop - box.clientHeight < 80, now = p.steps.map(x => +x.busy).join();
        if (now !== sig || !live.children.length) { live.innerHTML = p.steps.map(toolRow).join("") + `<div class="ad-out"></div>`; sig = now; }
        live.lastElementChild.innerHTML = p.text ? para(p.text) : "";
        $("[data-t]", bar).textContent = clock(p.ms); if (near) end();
      } else if (other) { settle(); if (!other.run) { state(); rows(); } }
    };
    const chips = () => { files.innerHTML = att.map((f, i) => attChip(f, i, 1)).join(""); files.hidden = !att.length; };
    paint(); state(); tick(); chips(); every(el, 90, tick);
    ta.addEventListener("input", () => { ta.style.height = "auto"; ta.style.height = Math.min(160, ta.scrollHeight) + "px"; });
    ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); } });
    wireAtt(form, () => att, xs => { att = xs; }, chips);
    const count = () => { const elc = $("[data-count]", form); if (elc) elc.textContent = `${ta.value.length} / 32000`; };
    ta.addEventListener("input", count); count();
    form.addEventListener("submit", e => {
      e.preventDefault(); e.stopPropagation(); const v = ta.value.trim(); if (go.disabled || !(v || att.length)) return;
      s.msgs.push({ u: v || "看看附件", ...(att.length ? { f: att } : {}) }); s.run = { t0: Date.now() }; s.at = "刚刚"; delete s.bad;
      att = []; chips(); ta.value = ""; ta.style.height = ""; paint(); state(); tick(); rows();
    });
    el.addEventListener("click", async e => {
      if (histClick(e)) return;
      const rm = e.target.closest("[data-rm]"); if (rm) { att.splice(+rm.dataset.rm, 1); chips(); return ta.focus(); }
      if (e.target.closest("[data-stop]") && s.run) { finish(s, true); paint(); state(); rows(); return ta.focus(); }
      if (e.target.closest("[data-del]") && await ask(el, { title: "删除这个会话？", body: `<p>「${safe(s.n)}」的聊天记录会被删掉，找不回来。${s.run ? "正在运行的指令也会马上中止，已经执行过的命令不会撤回。" : ""}</p><p>服务器上的工作文件不会删除。</p>`, ok: "继续", danger: 1 }) && await ask(el, { title: "确定删除？", body: `<p>删掉后找不回来。请再确认一次。</p>`, ok: "删除", danger: 1 })) {
        CLI.splice(CLI.indexOf(s), 1); location.hash = "#/cli"; toast("已删除");
      }
    });
  });

  // ================= 能力与任务 =================
  // 记录：[多少分钟前, 时间, 结果, 用时, 说明]
  const R = (ago, t, s, dur, d = "") => ({ ago, t, s, dur, d });
  const JOBS = [
    { id: "quota", n: "额度巡检", when: "每小时整点", ex: "0 * * * *", tz: "Asia/Singapore", next: "今天 02:00", on: 1, to: "只在控制台显示", msg: "读取各家模型的剩余额度，低于 15% 时提醒我。",
      runs: [R(2, "今天 01:00", "bad", "20.0 秒", "Claude 用量接口 20 秒没有回应"), R(62, "今天 00:00", "bad", "20.0 秒", "Claude 用量接口 20 秒没有回应"), R(122, "昨天 23:00", "bad", "20.0 秒", "Claude 用量接口 20 秒没有回应"), R(182, "昨天 22:00", "ok", "3.8 秒")] },
    { id: "beat", n: "心跳", when: "每 25 分钟", tz: "Asia/Singapore", next: "今天 01:12", on: 1, sys: 1, to: "由星野自己决定要不要说话", msg: "看看有没有要跟进的事，没有就安静。",
      runs: [R(15, "今天 00:47", "ok", "6.2 秒", "没有要跟进的事"), R(40, "今天 00:22", "ok", "5.9 秒", "没有要跟进的事"), R(65, "昨天 23:57", "skip", "", "有对话正在进行，跳过这一次")] },
    { id: "mem", n: "整理记忆", when: "每天 04:00", ex: "0 4 * * *", tz: "Asia/Singapore", next: "今天 04:00", on: 1, to: "只在控制台显示", msg: "合并重复的记忆，把过期的标出来。",
      runs: [R(1262, "昨天 04:00", "ok", "1 分 12 秒", "合并 6 条，标出 2 条"), R(2702, "12月22日 04:00", "ok", "58 秒", "合并 3 条")] },
    { id: "morning", n: "早安", when: "每天 08:00", ex: "0 8 * * *", tz: "Asia/Singapore", next: "今天 08:00", on: 1, to: "主人私聊", msg: "看一眼今天的天气和日程，用两三句话说早安。",
      runs: [R(1022, "昨天 08:00", "ok", "14.6 秒", "已发到主人私聊"), R(2462, "12月22日 08:00", "ok", "12.1 秒", "已发到主人私聊")] },
    { id: "digest", n: "群报", when: "每天 23:30", ex: "30 23 * * *", tz: "Asia/Singapore", next: "今天 23:30", on: 1, to: "摸鱼小分队", msg: "整理今天群里聊了什么，分三到五条，每条一句话。写好后发到 QQ 群「摸鱼小分队」。",
      runs: [R(92, "昨天 23:30", "ok", "41.3 秒", "已发到 QQ 群「摸鱼小分队」"), R(1532, "12月22日 23:30", "ok", "38.0 秒", "已发到 QQ 群「摸鱼小分队」")] },
    { id: "game", n: "开黑提醒", when: "12月26日 20:15，只一次", once: "2026-12-26T20:15", tz: "Asia/Singapore", next: "周六 20:15", on: 1, to: "周末开黑", msg: "提醒大家八点半开黑。", runs: [] },
    { id: "logs", n: "清理旧日志", when: "每周一 05:00", ex: "0 5 * * 1", tz: "Asia/Singapore", next: "", on: 0, to: "只在控制台显示", msg: "删除 30 天前的网关日志。",
      runs: [R(4082, "12月21日 05:00", "ok", "2.3 秒", "删掉 48 MB")] },
    { id: "sync", n: "同步线路状态", when: "每 30 秒", everyMs: 30000, tz: "Asia/Singapore", next: "30 秒后", on: 1, kind: "systemEvent", to: "只在控制台显示", text: "同步一次线路状态", msg: "同步一次线路状态", runs: [] },
    { id: "boot", n: "开机自检", when: "网关启动后一次", tz: "Asia/Singapore", next: "下次启动", on: 1, lockSched: 1, to: "只在控制台显示", msg: "启动后检查一次磁盘和证书。", runs: [] },
  ];
  const RES = { ok: ["成功", ""], bad: ["失败", "ad-bad"], skip: ["跳过", ""] };
  const res = s => RES[s][1] ? tag(...RES[s]) : `<span class="ad-quiet">${RES[s][0]}</span>`;
  const settleJobs = () => { let n = 0; JOBS.forEach(j => { if (j.busy && Date.now() - j.busy > 2600) { delete j.busy; j.runs.unshift(R(0, "刚刚", "ok", "2.6 秒", "手动运行")); n++; } }); return n; };
  const lastOf = j => { const r = j.runs[0]; return j.busy ? `<span class="ad-care">正在运行</span>` : !r ? `<span>还没运行过</span>` : r.s === "bad" ? `<span class="ad-err"><i>上次 </i>${r.t} 失败</span>` : `<span><i>上次 </i>${r.t} ${RES[r.s][0]}</span>`; };
  const pad2 = n => String(n).padStart(2, "0");
  const liveNext = j => {
    if (!j.on) return j.next;
    const now = sgHM(), [h, m] = now.split(":").map(Number);
    if (j.id === "quota") { const nh = m ? h + 1 : h; return nh >= 24 ? "明天 00:00" : `今天 ${pad2(nh)}:00`; }
    if (j.id === "beat") { const next = Math.ceil((h * 60 + m + 1) / 25) * 25; return next >= 1440 ? "明天 00:00" : `今天 ${pad2(Math.floor(next / 60))}:${pad2(next % 60)}`; }
    const daily = { mem: "04:00", morning: "08:00", digest: "23:30" }[j.id];
    return daily ? `${now < daily ? "今天" : "明天"} ${daily}` : j.next;
  };
  const qqHow = to => to === "只在控制台显示" ? "不会发到 QQ，只在控制台显示" : to === "由星野自己决定要不要说话" ? "由星野决定，可能发到 QQ" : /私聊|小分队|开黑|群/.test(to || "") ? `会发到 QQ「${safe(to)}」` : "不会发到 QQ";
  const jobRow = j => `<div class="item ${j.on ? "" : "ad-off"}"><a class="ad-hit" href="#/abilities/cron-${j.id}"><b>${safe(j.n)}</b><small>${safe(j.when)}${j.tz ? ` · ${safe(j.tz)}` : ""}${j.to ? ` · ${safe(j.to)}` : ""}</small></a>
    <div class="ad-meta num"><span>${j.on ? `<i>下次 </i>${liveNext(j)}` : "已停用"}</span>${lastOf(j)}</div>
    <button type="button" class="ib" data-run="${j.id}" data-k="run-${j.id}" ${j.busy ? "disabled" : ""} aria-label="立即运行${safe(j.n)}">${icon("play")}</button>${sw("job-" + j.id, j.on, "启用" + j.n)}</div>`;
  const runItem = (r, name) => `<div class="item"><span class="grow"><b class="num">${name ? safe(name) : r.t}</b><small class="num ${r.s === "bad" ? "ad-err" : ""}">${[name && r.t, safe(r.d), r.dur && "用时 " + r.dur].filter(Boolean).join("，")}</small></span>${res(r.s)}</div>`;

  const SECRETS = [
    { n: "IMAGE_API_KEY", set: 0, use: ["自拍生成"] },
    { n: "QQBOT_CLIENT_SECRET", set: 1, at: "11月2日", use: ["QQ 渠道"] },
    { n: "OPENAI_API_KEY", set: 1, at: "12月8日", use: ["OpenAI 模型", "长期记忆"] },
    { n: "GITHUB_TOKEN", set: 1, at: "10月19日", use: ["代码仓库技能"] },
    { n: "WEATHER_API_KEY", set: 1, at: "9月30日", use: [] },
    { n: "FISH_API_KEY", set: 1, use: ["Fish 语音"], file: 1 },
    { n: "QIANFAN_API_KEY", set: 1, use: ["记忆搜索"], file: 1 },
    { n: "QIANFAN_AK", set: 1, use: ["记忆搜索"], file: 1 },
    { n: "QIANFAN_SK", set: 1, use: ["记忆搜索"], file: 1 },
    { n: "DEEPSEEK_API_KEY", set: 1, use: ["DeepSeek 模型"], file: 1 },
  ];
  const SHADOW = new Set(["FISH_API_KEY", "QIANFAN_API_KEY", "QIANFAN_AK", "QIANFAN_SK", "DEEPSEEK_API_KEY"]);
  const secretOf = n => SECRETS.find(s => s.n === n);

  const PLUG = [
    { id: "selfie", n: "自拍生成", v: "0.6.2", on: 1, need: "IMAGE_API_KEY", d: "按星野的形象画自拍", src: "工作区插件", tools: ["generate_selfie"], cmds: ["/自拍"], readme: "按星野当前的形象生成一张自拍。没有密钥时插件会停在出错状态，配好密钥后重新载入就能用。", feats: [["工具", "generate_selfie"], ["聊天命令", "/自拍"]], cfg: [{ k: "ratio", n: "画面比例", v: "3:4", t: "enum", o: { "1:1": "1:1", "3:4": "3:4", "9:16": "9:16" } }, { k: "daily", n: "每天最多", v: 20, t: "int", min: 1, max: 50, u: "张" }, { k: "style", n: "画面说明", v: "按当前形象", t: "str" }] },
    { id: "fish", n: "Fish 语音", v: "1.3.0", on: 1, d: "把回复念成语音", src: "工作区插件", tools: ["tts_speak"], cmds: ["/语音"], readme: "把这一轮的回复合成语音再发出。音色和情绪标记可以在这里改，改完先预览再确认。", feats: [["工具", "tts_speak"], ["聊天命令", "/语音"]], cfg: [{ k: "voice", n: "音色", v: "星野 v3", t: "enum", o: { "星野 v3": "星野 v3", "星野 v2": "星野 v2" } }, { k: "emo", n: "情绪标记", v: true, t: "bool" }, { k: "temp", n: "温度", v: 0.7, t: "num", min: 0, max: 1 }] },
    { id: "stickers", n: "表情", v: "2.0.4", on: 1, d: "挑表情、发表情", src: "工作区插件", tools: ["send_sticker", "search_sticker"], cmds: ["/表情"], readme: "从表情库里挑一张发出。发送概率越高，闲聊时越常配表情。", feats: [["工具", "send_sticker、search_sticker"], ["聊天命令", "/表情"]], cfg: [{ k: "rate", n: "发送概率", v: 18, t: "int", min: 0, max: 100, u: "%" }, { k: "nsfw", n: "允许擦边表情", v: false, t: "bool" }] },
    { id: "web", n: "网页阅读", v: "0.9.1", on: 1, d: "打开链接，读正文", src: "npm 安装", tools: ["web_fetch", "web_search"], cmds: [], readme: "打开链接并抽出正文。单页上限用来挡住特别长的页面，避免一次读太多。", feats: [["工具", "web_fetch、web_search"]], cfg: [{ k: "cap", n: "单页上限", v: 50, t: "int", min: 10, max: 200, u: "KB" }, { k: "timeout", n: "单页超时", v: 12.5, t: "num", min: 1, max: 60, u: "秒" }] },
    { id: "digest", n: "群报", v: "1.1.0", on: 1, d: "整理每天的群聊", src: "工作区插件", tools: ["group_digest"], cmds: ["/群报"], readme: "把当天群聊收成几条要点。条数可以改，定时任务「群报」会用到这个插件。", feats: [["工具", "group_digest"], ["聊天命令", "/群报"]], cfg: [{ k: "n", n: "条数", v: "3 到 5 条", o: { "3 到 5 条": "3 到 5 条", "正好 3 条": "正好 3 条", "正好 5 条": "正好 5 条" } }] },
    { id: "browser", n: "浏览器", v: "3.2.0", on: 0, d: "操作网页、截图", src: "网关自带", tools: ["browser_open", "browser_click"], cmds: [], readme: "打开网页、点击和截图。现在是停用的，启用前会先预览影响。", feats: [["工具", "browser_open、browser_click"]], cfg: [{ k: "headless", n: "无头模式", v: "开", o: { 开: "开", 关: "关" } }] },
    { id: "qqbot", n: "QQ 渠道", v: "1.8.3", on: 1, lock: "关掉后收不到 QQ 消息", d: "连接 QQ，收发消息", src: "npm 安装", tools: ["qq_send"], cmds: [], readme: "连接 QQ 官方机器人接口，收发私聊和群消息。这是受保护的插件，配置只能查看。", feats: [["消息渠道", "QQ"], ["工具", "qq_send"]], cfg: [{ k: "mode", n: "连接方式", v: "长连接" }] },
    { id: "memory", n: "长期记忆", v: "0.12.0", on: 1, lock: "关掉后星野记不住也想不起来", d: "记住和回想聊过的事", src: "工作区插件", tools: ["memory_search", "memory_add"], cmds: [], readme: "写入和检索长期记忆。受保护，不能在这里改配置。这里的 412 条是长期库总数；记忆页能按人、按群翻看的是 86 条。", feats: [["工具", "memory_search、memory_add"]], cfg: [{ k: "n", n: "条目", v: "412 条" }] },
    { id: "guard", n: "本地守卫", v: "1.0.7", on: 1, lock: "命令审批靠它拦截", d: "拦下危险命令，等你同意", src: "工作区插件", tools: [], cmds: [], readme: "执行命令前先对照授权。不在授权里的会停下来等你点头。", feats: [["事件处理", "命令审批"]], cfg: [{ k: "ask", n: "默认动作", v: "先问我" }] },
    { id: "openai", n: "OpenAI 模型", v: "2026.12", on: 1, lock: "默认模型 gpt-6-luna 由它提供", d: "提供 GPT 系列模型", src: "网关自带", tools: [], cmds: [], readme: "向网关提供 GPT 系列模型。默认模型在用量页管理，这里只看插件状态。", feats: [["模型服务", "OpenAI"]], cfg: [{ k: "model", n: "默认模型", v: "gpt-6-luna" }] },
  ];
  PLUG.forEach(p => { p.cfg0 = p.cfg.map(f => ({ ...f })); });
  const PF = { st: "all" };
  const plugErr = p => p.on && p.need && !secretOf(p.need)?.set ? `缺少密钥 ${p.need}` : "";
  const plugSt = p => plugErr(p) ? "err" : p.on ? "on" : "off";
  const plugShow = f => f.t === "bool" ? (f.v ? "开" : "关") : f.o ? f.o[f.v] ?? String(f.v) : f.u ? `${f.v} ${f.u}` : String(f.v);
  const plugParse = (f, raw) => {
    if (f.t === "bool") return raw === true || raw === "true" || raw === "1" || raw === "开";
    if (f.t === "int") { if (!/^-?\d+$/.test(String(raw).trim()) || +raw < f.min || +raw > f.max) return { err: `要填 ${f.min} 到 ${f.max} 之间的整数` }; return +raw; }
    if (f.t === "num") { const n = Number(raw); if (!Number.isFinite(n) || n < f.min || n > f.max) return { err: `要填 ${f.min} 到 ${f.max} 之间的数字` }; return n; }
    if (f.o && !(String(raw) in f.o) && !Object.values(f.o).includes(raw)) return { err: "请选列表里的一项" };
    return typeof raw === "string" ? raw.trim() : raw;
  };
  const plugRow = p => { const err = plugErr(p); return `<div class="item ad-plug ${p.on ? "" : "ad-off"}" data-s="${safe(p.n + p.d + p.id)}" data-st="${plugSt(p)}" data-lock="${p.lock ? 1 : 0}"><a class="ad-hit grow" href="#/abilities/plugin-${p.id}"><b>${p.n}</b><small class="${err ? "ad-err" : ""}">${err ? safe(err) : p.lock || p.d}</small>${err ? `<small class="ad-err ad-nowrap">现在用不了</small>` : ""}</a><span class="ad-plug-side">${err ? tag("异常", "ad-bad") : p.on ? "" : tag("已停用")}${p.lock ? `<span class="dim" role="img" aria-label="受保护，不能关闭">${icon("lock")}</span>` : sw("plug-" + p.id, p.on, "启用" + p.n)}</span></div>`; };

  const SKILLS = [
    { id: "video", n: "视频剪辑", emoji: "🎬", on: 1, miss: "缺少命令 ffmpeg，在服务器上装好后就能用", d: "截取、压缩、转格式", src: "工作区技能", intro: "按你说的时间点截一段，或把视频压小、换成常见格式。没有 ffmpeg 时技能会显示缺依赖，装好后不用改控制台。", need: ["命令：ffmpeg"] },
    { id: "github", n: "代码仓库", emoji: "🐙", pinned: 1, on: 1, d: "看提交、提问题、查构建结果", src: "工作区技能", intro: "查看提交记录、打开的问题和最近一次构建。需要服务器上已经配好仓库访问。" },
    { id: "weather", n: "天气", emoji: "🌤️", pinned: 1, on: 1, d: "查当前天气和未来三天", src: "内置技能", intro: "查一个地方现在的天气，以及未来三天的概况。" },
    { id: "translate", n: "翻译", emoji: "文", on: 1, d: "中英日互译，保留语气", src: "内置技能", intro: "在中文、英文、日文之间翻译，尽量保住原来的语气。" },
    { id: "summary", n: "长文总结", emoji: "📝", on: 1, d: "把文章和聊天记录压成要点", src: "内置技能", intro: "把长文或一段聊天收成几条要点，方便回头看。" },
    { id: "docker", n: "容器管理", emoji: "📦", on: 1, d: "看容器状态和日志", src: "工作区技能", intro: "列出正在跑的容器，并读最近的日志。改容器状态仍要走命令审批。" },
    { id: "draw", n: "画图表", emoji: "📈", on: 0, d: "把数据画成折线图或柱状图", src: "工作区技能", intro: "把一组数字画成折线图或柱状图。现在是停用的。" },
    { id: "trip", n: "行程规划", emoji: "🗺️", on: 0, d: "按天安排路线和时间", src: "ClawHub", intro: "按天数排出路线和时间。现在是停用的，安装和更新仍只在服务器上做。" },
  ];
  const HANDS = [
    ["服务器", [["执行命令", "exec", "在服务器上运行命令，需要审批", "high", "网关自带"], ["写文件", "write_file", "新建或覆盖文件", "high", "网关自带"], ["读文件", "read_file", "读取工作目录里的文件", "low", "网关自带"]]],
    ["消息", [["发 QQ 消息", "qq_send", "发到私聊或群", "medium", "QQ 渠道"], ["发表情", "send_sticker", "从表情库里挑一张发出", "low", "表情插件"], ["发语音", "tts_speak", "合成语音再发送", "low", "Fish 语音"]]],
    ["记忆", [["搜索记忆", "memory_search", "按意思找记过的事", "low", "长期记忆"], ["记一件事", "memory_add", "写入长期记忆", "low", "长期记忆"], ["删除记忆", "memory_delete", "删掉一条记忆", "medium", "长期记忆"]]],
    ["网络", [["读网页", "web_fetch", "打开链接并提取正文", "low", "网页阅读"], ["搜索网页", "web_search", "返回前十条结果", "low", "网页阅读"]]],
    ["任务", [["管理定时任务", "cron_manage", "新建、修改、删除任务", "medium", "网关自带"], ["查看定时任务", "cron_list", "列出全部任务", "low", "网关自带"]]],
  ];
  const RISK = { low: ["低风险", ""], medium: ["中风险", "ad-warn"], high: ["高风险", "ad-bad"] };
  const HOOKS = [
    ["记录命令", "command-logger", "每次执行命令后写一条记录", ["command:after"], "on"],
    ["补上时间", "inject-clock", "每轮对话前告诉她现在几点", ["agent:bootstrap"], "on"],
    ["会话存档", "session-memory", "会话重置时把要点存进记忆", ["session:reset"], "off"],
    ["同步日历", "calendar-sync", "启动时拉一次日程", ["agent:bootstrap"], "miss"],
  ];
  const HOOK_ST = { on: ["启用", ""], off: ["关闭", ""], miss: ["缺依赖", "ad-warn"] };

  const previewChange = (el, { title, body, ok, danger, at, ack }) => new Promise(res => {
    const quiet = quietOn(); let done = false, decided = false;
    const fin = v => { if (!done) { done = true; res(v); } };
    sheet(el, { title, body: body + (ack ? `<label class="ad-ack"><input type="checkbox" data-ack> ${safe(ack)}</label>` : "") + (quiet ? `<div class="ad-stop">${icon("sleep")}<span>现在是静默时段，现在不能保存。过了 ${QUIET.to} 再来。</span></div>` : ""),
      foot: `<button type="button" class="btn" data-no>取消</button><button type="button" class="btn ${danger ? "ad-solid" : "pri"}" data-yes ${quiet || ack ? "disabled" : ""}>${ok}</button>` }, (d, close) => {
      const yes = $("[data-yes]", d), box = $("[data-ack]", d);
      if (box) box.addEventListener("change", () => { yes.disabled = quietOn() || !box.checked; });
      yes.addEventListener("click", async () => {
        if (quietOn() || (box && !box.checked)) return;
        decided = true;
        if (at != null && revNow() !== at) { close(); await staleAsk(el); fin(false); return; }
        close(); fin(true);
      });
      d.addEventListener("close", () => { if (!decided) fin(false); });
    });
  });
  const togglePlug = async (el, p, again) => {
    const on = !p.on, at = revNow();
    const yes = await previewChange(el, { title: `${on ? "启用" : "停用"}「${p.n}」？`, body: `<p>状态从${p.on ? "已启用" : "已停用"}改为${on ? "已启用" : "已停用"}。</p><p>${on ? `启用后星野可以${p.d}。` : `停用后星野不能再${p.d}。`}</p><p>网关会重新载入插件，不用重启。这几秒里 QQ 可能收不到回复。</p>`, ok: on ? "确认启用" : "确认停用", danger: !on, at, ack: "我知道重载期间 QQ 可能短暂收不到回复" });
    if (yes) { p.on = on; bumpRev(); toast(`已${on ? "启用" : "停用"}${p.n}`); } again();
  };
  const toggleSkill = async (el, s, again) => {
    const on = !s.on, at = revNow();
    const yes = await previewChange(el, { title: `${on ? "启用" : "停用"}技能「${s.n}」？`, body: `<p>状态从${s.on ? "可用" : "已停用"}改为${on ? "可用" : "已停用"}。</p><p>从下一轮对话起${on ? "会再用它" : "不再用它"}。安装和更新仍只在服务器上做。</p>`, ok: on ? "确认启用" : "确认停用", danger: !on, at, ack: on ? "" : "我知道停用后，下一轮对话起不再用这个技能" });
    if (yes) { s.on = on; bumpRev(); toast(`已${on ? "启用" : "停用"}${s.n}`); } again();
  };
  const plugCtl = (f, name = "v") => f.t === "bool" ? `<fieldset class="ad-opts"><legend>改成</legend>${[["true", "开"], ["false", "关"]].map(([k, t]) => `<label class="ad-opt"><input type="radio" name="${name}" value="${k}" ${String(!!f.v) === k ? "checked" : ""}><span class="grow"><b>${t}</b>${String(!!f.v) === k ? "<small>现在用的</small>" : ""}</span></label>`).join("")}</fieldset>`
    : f.o ? `<fieldset class="ad-opts"><legend>改成</legend>${Object.entries(f.o).map(([k, t]) => `<label class="ad-opt"><input type="radio" name="${name}" value="${safe(k)}" ${k === String(f.v) ? "checked autofocus" : ""}><span class="grow"><b>${t}</b>${k === String(f.v) ? "<small>现在用的</small>" : ""}</span></label>`).join("")}</fieldset>`
    : `<label class="ad-field"><span>改成${f.u ? `（${f.u}）` : ""}</span><input name="${name}" ${f.t === "int" ? `type="number" inputmode="numeric" min="${f.min}" max="${f.max}"` : f.t === "num" ? `type="number" inputmode="decimal" step="any" min="${f.min}" max="${f.max}"` : ""} value="${safe(f.v)}" autofocus><small>${f.t === "int" || f.t === "num" ? `${f.min} 到 ${f.max}，现在是 ${plugShow(f)}` : `现在是 ${safe(String(f.v))}`}</small></label>`;
  const plugPlanText = (p, diffs) => JSON.stringify({ plugin: p.id, action: "config", apply: "reload", diff: diffs.map(x => ({ path: p.id + "." + x.k, before: x.before, after: x.after })) }, null, 2);
  function plugPlanSheet(el, p, diffs, at, again, apply) {
    const text = plugPlanText(p, diffs);
    sheet(el, { title: "配置变更单", body: `<p>${safe(p.n)}。下面是这次改动，确认后才保存。也可以先复制或下载变更单。</p>${DIFF(diffs.map(x => `<li><b>${safe(x.n)}</b>${code(p.id + "." + x.k)}<del>${safe(x.before)}</del><ins>${safe(x.after)}</ins><small>网关会重新载入这一项，不用重启。</small></li>`))}${quietOn() ? `<div class="ad-stop">${icon("sleep")}<span>现在是静默时段，现在不能保存。过了 ${QUIET.to} 再来。</span></div>` : ""}`,
      foot: `<button type="button" class="btn" data-no>取消</button><button type="button" class="btn" data-dl>下载变更单</button><button type="button" class="btn" data-copy>复制变更单</button><button type="button" class="btn pri" data-yes ${quietOn() ? "disabled" : ""}>确认保存</button>` }, (d, close) => {
      $("[data-copy]", d).addEventListener("click", async () => { toast(await copyText(text) ? "已复制变更单" : "没能复制，浏览器不允许访问剪贴板"); });
      $("[data-dl]", d).addEventListener("click", () => { saveBlob("openclaw-plugin-change.json", text, "application/json;charset=utf-8"); toast("已下载变更单"); });
      $("[data-yes]", d).addEventListener("click", async () => {
        if (quietOn()) return;
        if (at != null && revNow() !== at) { close(); await staleAsk(el); again(); return; }
        apply(); bumpRev(); close(); toast("已保存"); again();
      });
    });
  }
  function plugCfgSheet(el, p, f, again) {
    sheet(el, { title: f.n, body: `<p>${p.n}的配置。改完先预览差异，确认后才保存。</p>${plugCtl(f)}<p class="ad-err" role="alert" hidden></p>`, foot: `<button type="button" class="btn" data-no>取消</button><button class="btn pri">预览差异</button>` }, (d, close) => {
      $("form", d).addEventListener("submit", async () => {
        const raw = ($("input[name=v]:checked", d) || $("[name=v]", d)).value, parsed = plugParse(f, f.t === "bool" ? raw === "true" : raw);
        const err = $("[role=alert]", d); if (parsed && parsed.err) { err.textContent = parsed.err; err.hidden = false; return; }
        if (String(parsed) === String(f.v) || parsed === f.v) { close(); return; }
        const at = revNow(), before = plugShow(f), after = plugShow({ ...f, v: parsed });
        close();
        plugPlanSheet(el, p, [{ k: f.k, n: f.n, before, after }], at, again, () => { f.v = parsed; });
      });
    });
  }
  function plugBatch(el, p, again) {
    sheet(el, { title: "一次改多项", body: `<p>可以同时改几项，先预览再确认。</p><div class="ad-pbatch">${p.cfg.map(f => `<div class="ad-pitem"><b>${safe(f.n)}</b>${plugCtl(f, "f-" + f.k)}</div>`).join("")}</div><p class="ad-err" role="alert" hidden></p>`,
      foot: `<button type="button" class="btn" data-no>取消</button><button class="btn pri">预览变更</button>` }, (d, close) => {
      $("form", d).addEventListener("submit", () => {
        const diffs = [], next = [];
        for (const f of p.cfg) {
          const raw = ($(`input[name="f-${f.k}"]:checked`, d) || $(`[name="f-${f.k}"]`, d))?.value;
          const parsed = plugParse(f, f.t === "bool" ? raw === "true" : raw);
          if (parsed && parsed.err) { const err = $("[role=alert]", d); err.textContent = `${f.n}：${parsed.err}`; err.hidden = false; return; }
          next.push([f, parsed]);
          if (String(parsed) !== String(f.v) && parsed !== f.v) diffs.push({ k: f.k, n: f.n, before: plugShow(f), after: plugShow({ ...f, v: parsed }) });
        }
        if (!diffs.length) { close(); toast("还没有修改配置"); return; }
        const at = revNow(); close();
        plugPlanSheet(el, p, diffs, at, again, () => { next.forEach(([f, v]) => { f.v = v; }); });
      });
    });
  }
  function installPlan(el) {
    sheet(el, { title: "生成安装变更单", body: `<p>登记要装的插件包。这里只生成变更单，不会安装。</p>
      <label class="ad-field"><span>来源</span><span class="ad-pick"><select name="src">${[["npm", "npm"], ["official", "官方插件"], ["clawhub", "ClawHub"]].map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select>${icon("chev")}</span></label>
      <label class="ad-field"><span>插件包名称</span><input class="ad-mono" name="spec" maxlength="512" placeholder="例如 @example/hosino-plugin" autocomplete="off" spellcheck="false" autofocus></label>
      <p class="ad-err" role="alert" hidden></p>`, foot: `<button type="button" class="btn" data-no>取消</button><button class="btn pri">生成变更单</button>` }, (d, close) => {
      $("form", d).addEventListener("submit", async () => {
        const spec = $("[name=spec]", d).value.trim(), src = $("[name=src]", d).value, err = $("[role=alert]", d);
        if (!spec) { err.textContent = "先写插件包名称"; err.hidden = false; return $("[name=spec]", d).focus(); }
        close();
        const text = `动作：安装插件\n来源：${src}\n插件包：${spec}\n说明：只生成变更单，本次不安装。维护时再按这张单处理。`;
        sheet(el, { title: "安装变更单", body: `<p>下面是给维护时核对的内容。当前不会安装这个插件。</p><pre class="ad-plan" tabindex="0">${safe(text)}</pre>`,
          foot: `<button type="button" class="btn" data-no>关闭</button><button type="button" class="btn" data-dl>下载变更单</button><button type="button" class="btn pri" data-copy>复制变更单</button>` }, (box, shut) => {
          $("[data-copy]", box).addEventListener("click", async () => { try { await navigator.clipboard.writeText(text); shut(); toast("已复制变更单"); } catch { toast("没能复制，浏览器不允许访问剪贴板"); } });
          $("[data-dl]", box).addEventListener("click", () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" })); a.download = "openclaw-plugin-change.txt"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast("已下载变更单"); });
        });
      });
    });
  }
  const runJob = async (el, j, again) => {
    if (/私聊|小分队|开黑|群/.test(j.to) && !await ask(el, { title: `现在运行「${safe(j.n)}」？`, body: `<p>结果会马上发到「${j.to}」，发出后不能撤回。</p>`, ok: "运行" })) return;
    j.busy = Date.now(); again();
  };
  function jobSheet(el, j, done) {
    const m = j && /(\d\d:\d\d)/.exec(j.when), everySec = j && (j.everyMs && j.everyMs % 60000 !== 0 || /每 (\d+) 秒/.exec(j.when)), everyMin = j && /每 (\d+) 分钟/.exec(j.when);
    const kind = j?.lockSched ? "lock" : !j || /^每天/.test(j.when) ? "day" : j.once ? "once" : /^每周/.test(j.when) ? "week" : everySec || everyMin || j?.everyMs ? "every" : "expr";
    const unit0 = everySec ? "sec" : "min", everyVal = everySec ? (j.everyMs ? j.everyMs / 1000 : +(/每 (\d+) 秒/.exec(j.when) || [])[1]) : (everyMin?.[1] || (j?.everyMs ? j.everyMs / 60000 : 60));
    const sys = j?.kind === "systemEvent";
    sheet(el, { title: j ? "编辑任务" : "新建定时任务", body: `
      <label class="ad-field"><span>名称</span><input name="n" maxlength="40" value="${safe(j?.n || "")}" placeholder="例如：晚间总结" autofocus></label>
      ${j?.lockSched ? `<div class="ad-field"><span>频率（只读）</span><p>${safe(j.when)}。保存时保留原执行计划。</p></div>` : `<div class="ad-pair"><label class="ad-field"><span>多久一次</span><span class="ad-pick"><select name="kind">${[["day", "每天"], ["week", "每周"], ["every", "每隔一段时间"], ["once", "只一次"], ["expr", "自定义表达式"]].map(([k, t]) => `<option value="${k}" ${k === kind ? "selected" : ""}>${t}</option>`).join("")}</select>${icon("chev")}</span></label>
        <label class="ad-field" data-for="day week"><span>几点</span><input type="time" name="time" value="${m?.[1] || "09:00"}"></label>
        <label class="ad-field" data-for="every"><span>间隔</span><input type="number" name="min" min="1" max="86400" value="${everyVal}"></label>
        <label class="ad-field" data-for="every"><span>单位</span><span class="ad-pick"><select name="unit"><option value="sec" ${unit0 === "sec" ? "selected" : ""}>秒</option><option value="min" ${unit0 === "min" ? "selected" : ""}>分钟</option></select>${icon("chev")}</span></label>
        <label class="ad-field" data-for="once"><span>什么时候</span><input type="datetime-local" name="at" value="${j?.once || sgNow().slice(0, 11) + "09:00"}" min="${sgNow()}"></label>
        <label class="ad-field" data-for="expr"><span>分 时 日 月 周</span><input class="ad-mono" name="ex" value="${safe(j?.ex || "0 9 * * *")}" spellcheck="false"></label></div>
      <label class="ad-field" data-for="week"><span>星期几</span><span class="ad-pick"><select name="dow">${["一", "二", "三", "四", "五", "六", "日"].map(d => `<option ${j?.when.includes("每周" + d) ? "selected" : ""}>周${d}</option>`).join("")}</select>${icon("chev")}</span></label>`}
      <label class="ad-field"><span>时区</span><input name="tz" list="ad-job-tz" value="${safe(j?.tz || "Asia/Singapore")}" spellcheck="false"><small>这是时区字段值。页面给人看的时间按新加坡时间。</small></label>
      <datalist id="ad-job-tz">${["Asia/Singapore", "Asia/Shanghai", "Asia/Tokyo", "America/Los_Angeles", "UTC"].map(z => `<option value="${z}">`).join("")}</datalist>
      <label class="ad-field"><span>${sys ? "系统事件内容" : "让星野做什么"}</span><textarea name="msg" rows="3" placeholder="例如：整理今天群里的待办">${safe(sys ? (j.text || j.msg) : (j?.msg || ""))}</textarea></label>
      ${j ? "" : `<label class="ad-field"><span>任务类型</span><span class="ad-pick"><select name="pk"><option value="agentTurn">让星野做事</option><option value="systemEvent">系统事件</option></select>${icon("chev")}</span></label>`}
      <label class="ad-field"><span>发送目标</span><span class="ad-pick"><select name="to">${["只在控制台显示", "主人私聊", "摸鱼小分队", "前端互助群", "周末开黑"].map(t => `<option ${t === j?.to ? "selected" : ""}>${t}</option>`).join("")}</select>${icon("chev")}</span><small>选群或私聊时，结果会发到 QQ。</small></label>
      <p class="ad-err" role="alert" hidden></p>`, foot: `<button type="button" class="btn" data-no>取消</button><button class="btn pri">${j ? "保存" : "创建"}</button>` }, (d, close) => {
      const f = $("form", d), sync = () => { if (!f.kind) return; $$("[data-for]", d).forEach(x => { x.hidden = !x.dataset.for.split(" ").includes(f.kind.value); }); };
      sync(); f.kind?.addEventListener("change", sync);
      f.pk?.addEventListener("change", () => { const lab = $("textarea[name=msg]", d)?.previousElementSibling; if (lab) lab.textContent = f.pk.value === "systemEvent" ? "系统事件内容" : "让星野做什么"; });
      f.addEventListener("submit", () => {
        const n = f.n.value.trim(), msg = f.msg.value.trim(), k = j?.lockSched ? "lock" : f.kind.value, err = $("[role=alert]", d), unit = f.unit?.value || "min", iv = +f.min?.value;
        const bad = !n ? "名称还没写" : !msg ? (sys || f.pk?.value === "systemEvent" ? "还没写系统事件内容" : "还没写让星野做什么") : k === "every" && !(iv >= 1 && (unit === "sec" ? iv <= 86400 : iv <= 1440)) ? (unit === "sec" ? "间隔要在 1 到 86400 秒之间" : "间隔要在 1 到 1440 分钟之间") : k === "once" && !(f.at.value > sgNow()) ? "时间要晚于现在" : k === "expr" && f.ex.value.trim().split(/\s+/).length !== 5 ? "表达式要有五段，例如 0 9 * * *" : "";
        if (bad) { err.textContent = bad; err.hidden = false; return; }
        try { new Intl.DateTimeFormat("en", { timeZone: f.tz.value.trim() }); } catch { err.textContent = "没有这个时区，例如 Asia/Singapore"; err.hidden = false; return; }
        const t = f.time?.value || "09:00", [h, mi] = t.split(":").map(Number), i = (f.dow?.selectedIndex ?? 0) + 1, at = (f.at?.value || "").replace(/^\d+-0?(\d+)-0?(\d+)T/, "$1月$2日 ");
        const event = sys || f.pk?.value === "systemEvent";
        const o = j?.lockSched ? { n, msg: event ? j.msg : msg, text: event ? msg : j.text, to: f.to.value, tz: f.tz.value.trim() } : { n, msg, text: event ? msg : "", kind: event ? "systemEvent" : "agentTurn", to: f.to.value, tz: f.tz.value.trim(), when: k === "day" ? `每天 ${t}` : k === "week" ? `每${f.dow.value} ${t}` : k === "every" ? (unit === "sec" ? `每 ${iv} 秒` : `每 ${iv} 分钟`) : k === "once" ? `${at}，只一次` : "自定义时间表", once: k === "once" ? f.at.value : "", everyMs: k === "every" ? iv * (unit === "sec" ? 1000 : 60000) : 0, ex: k === "day" ? `${mi} ${h} * * *` : k === "week" ? `${mi} ${h} * * ${i % 7}` : k === "expr" ? f.ex.value.trim() : "", next: k === "day" ? `${t > sgHM() ? "今天" : "明天"} ${t}` : k === "week" ? `${f.dow.value} ${t}` : k === "every" ? (unit === "sec" ? `${iv} 秒后` : `${iv} 分钟后`) : k === "once" ? at : "等网关排期" };
        if (j) Object.assign(j, o); else JOBS.push({ id: "n" + Date.now().toString(36), on: 1, runs: [], ...o });
        close(); toast(j ? "已保存" : "已创建"); done();
      });
    });
  }

  const AB = {
    main() {
      const bad = PLUG.filter(plugErr), fail = JOBS.filter(j => j.on && j.runs[0]?.s === "bad" && !j.busy), n = bad.length + fail.length;
      const streak = j => { const i = j.runs.findIndex(r => r.s !== "bad"); return i < 0 ? j.runs.length : i; };
      const fix = n ? sec("出错了", `<div class="block ad-fix">${bad.map(p => `<div class="item">${icon("plug")}<span class="grow"><b>插件「${p.n}」用不了</b><small>${safe(plugErr(p))}</small></span><a class="btn sm" href="#/access/secrets">去设置</a></div>`).join("")}${fail.map(j => `<div class="item">${icon("clock")}<span class="grow"><b>「${safe(j.n)}」连续失败 ${streak(j)} 次</b><small>${safe(j.runs[0].d)}</small></span><a class="btn sm" href="#/abilities/cron-${j.id}">看记录</a></div>`).join("")}</div>`) : "";
      const go = (k, i, b, d, c = "") => `<a class="item" href="#/abilities/${k}">${icon(i)}<span class="grow"><b>${b}</b><small class="${c}">${d}</small></span>${chev}</a>`;
      const miss = SKILLS.filter(s => s.on && s.miss).length;
      return `${subbar("能力与任务", "more", `<button type="button" class="ib" data-new aria-label="新建定时任务">${icon("plus")}</button>`)}${fix}
        ${sec("定时任务", `<div class="block ad-jobs"><div class="item ad-head" aria-hidden="true"><span>任务</span><span>下次运行</span><span>上次结果</span><span></span><span></span></div>${JOBS.map(jobRow).join("")}</div>`, `<a href="#/abilities/runs">运行记录</a>`)}
        ${sec("星野会用的", `<div class="block ad-entry">${go("plugins", "plug", "插件", `${PLUG.length} 个${bad.length ? `，${bad.length} 个出错` : "，都正常"}`, bad.length ? "ad-err" : "")}${go("skills", "book", "技能", `${SKILLS.filter(s => s.on && !s.miss).length} 个可用${miss ? `，${miss} 个缺依赖` : ""}`)}${go("tools", "wrench", "工具", `${HANDS.reduce((a, g) => a + g[1].length, 0)} 个，按用途分组`)}</div>`)}`;
    },
    runs: () => `${subbar("运行记录", "abilities")}<div class="block">${JOBS.flatMap(j => j.runs.map(r => [r, j.n])).sort((a, b) => a[0].ago - b[0].ago).map(x => runItem(...x)).join("")}</div>`,
    job(j) {
      const r = j.runs[0];
      return `${subbar(safe(j.n), "abilities")}<div class="cols"><div>
        ${sec("设置", facts([["启用", sw("job-" + j.id, j.on, "启用" + j.n)], ["时间", `${safe(j.when)}${j.ex ? ` ${code(j.ex)}` : ""}`], ["时区", `${safe(j.tz || "Asia/Singapore")}${j.tz === "Asia/Singapore" || !j.tz ? "，新加坡时间" : "，字段值"}`], ["下次", j.on ? liveNext(j) : "停用中，不会运行"], ["上次", j.busy ? `<span class="ad-care">正在运行</span>` : r ? `${r.t}，<span class="${r.s === "bad" ? "ad-err" : ""}">${RES[r.s][0]}</span>` : "还没运行过"], [j.kind === "systemEvent" ? "系统事件" : "做什么", safe(j.kind === "systemEvent" ? (j.text || j.msg) : j.msg)], ["发送目标", safe(j.to)], ["发到 QQ", qqHow(j.to)]]))}
        <div class="ad-acts"><button type="button" class="btn pri" data-run="${j.id}" data-k="run" ${j.busy ? "disabled" : ""}>${icon("play")}${j.busy ? "正在运行" : "立即运行"}</button>${j.sys ? "" : `<button type="button" class="btn" data-edit data-k="edit">${icon("pencil")}编辑</button><button type="button" class="btn ad-danger" data-del>${icon("trash")}删除</button>`}</div>
        ${j.id === "digest" ? `<p class="ad-note">这项定时任务每天 23:30、时区 Asia/Singapore，结果发到 QQ 群「摸鱼小分队」。性格页的群报与此对齐：每天 23:30，新加坡时间，发到摸鱼小分队。</p>` : ""}
        ${j.sys ? `<p class="ad-note">心跳由网关自动安排，不能编辑或删除。间隔在 <a href="#/config">网关配置</a> 里改。</p>` : j.lockSched ? `<p class="ad-note">这项计划不能改，编辑时会只读保留。</p>` : ""}</div>
        <div>${sec("运行记录", `<div class="block">${j.runs.map(x => runItem(x)).join("") || `<p class="ad-empty">还没运行过</p>`}</div>`)}</div></div>`;
    },
    plugins() {
      const chips = [["all", "全部"], ["on", "已启用"], ["off", "已停用"], ["err", "运行异常"], ["lock", "受保护"]].map(([k, t]) => `<button type="button" data-pst="${k}" aria-pressed="${PF.st === k}">${t}</button>`).join("");
      return `${subbar("插件", "abilities", `<button type="button" class="ib" data-plan aria-label="生成安装变更单">${icon("plus")}</button>`)}${quietBar()}${find("搜索插件", "搜名字或用途")}
        <div class="ad-chips ad-pst" role="group" aria-label="按状态筛选">${chips}</div>${none}
        <p class="ad-note num">共 ${PLUG.length} 个插件</p>
        <div class="ad-acts"><button type="button" class="btn" data-prefresh>刷新</button></div>
        <div class="block" data-plist>${PLUG.map(plugRow).join("")}</div>
        <div class="ad-acts"><button type="button" class="btn" data-plan>生成安装变更单</button></div>
        <p class="ad-note">安装、更新和卸载只能在服务器上做。这里可以生成安装变更单，不会真的安装。</p>`;
    },
    plugin(p) {
      const err = plugErr(p), edit = !p.lock;
      const cfg = p.cfg.map(f => edit ? `<button type="button" class="item" data-pcfg="${safe(f.k)}" data-k="pcfg-${safe(f.k)}"><span class="grow"><b>${safe(f.n)}</b></span><span class="ad-val">${safe(plugShow(f))}</span>${icon("chev")}</button>` : `<div class="item"><span class="grow"><b>${safe(f.n)}</b></span><span class="ad-val">${safe(plugShow(f))}</span></div>`).join("") + (edit ? `<div class="ad-acts"><button type="button" class="btn" data-pbatch>一次改多项</button></div>` : "");
      return `${subbar(p.n, "abilities/plugins")}${quietBar()}${err ? `<div class="block ad-fix"><div class="item">${icon("warn")}<span class="grow"><b>现在用不了</b><small>${safe(err)}</small></span><a class="btn sm" href="#/access/secrets">去设置</a></div></div>` : ""}
        <div class="cols"><div>${sec("说明", `<div class="block ad-readme"><p>${safe(p.readme || p.d)}</p><p><a href="https://example.invalid/plugins/${safe(p.id)}" target="_blank" rel="noopener noreferrer">打开来源说明</a></p></div>`)}
          ${sec("状态", facts([["启用", p.lock ? `一直开着<small>${p.lock}</small>` : sw("plug-" + p.id, p.on, "启用" + p.n)], ["用途", p.d], ["版本", `<span class="num">${p.v}</span>`], ["来源", p.src], ["状态", err ? tag("运行异常", "ad-bad") : p.on ? "已启用" : "已停用"]]))}</div>
        <div>${sec("功能", `<div class="block">${(p.feats || []).map(([k, v]) => `<div class="item"><span class="grow"><b>${safe(k)}</b><small>${safe(v)}</small></span></div>`).join("") || `<p class="ad-empty">没有声明功能</p>`}</div>`)}
          ${sec("聊天命令", `<div class="block">${(p.cmds || []).length ? p.cmds.map(c => `<div class="item">${code(c)}</div>`).join("") : `<p class="ad-empty">没有聊天命令</p>`}</div>`)}
          ${sec("配置", `<div class="block">${cfg}</div>${p.id === "memory" ? `<p class="ad-note">这里的 412 条是长期库总数。记忆页能按人、按群翻看的是 86 条，两边不是同一份清单。</p>` : ""}`, edit ? `<span class="dim">先预览再确认</span>` : `<span class="dim">只读</span>`)}</div></div>`;
    },
    skills() {
      const row = s => `<div class="item ${s.on ? "" : "ad-off"}" data-s="${safe(s.n + s.d + s.id)}"><a class="ad-hit grow" href="#/abilities/skill-${s.id}"><b>${s.pinned ? `<span class="ad-pin" role="img" aria-label="已固定">${icon("pin")}</span>` : ""}${s.emoji ? safe(s.emoji) + " " : ""}${s.n}</b><small>${s.d}</small>${s.on && s.miss ? `<small class="ad-care">${s.miss}</small>` : ""}</a>${sw("skill-" + s.id, s.on, "启用" + s.n)}</div>`;
      return `${subbar("技能", "abilities")}${quietBar()}${find("搜索技能", "搜名字或用途")}${none}<div class="cols"><div>${sec("已启用", `<div class="block">${SKILLS.filter(s => s.on).map(row).join("")}</div>`)}</div><div>${SKILLS.some(s => !s.on) ? sec("已停用", `<div class="block">${SKILLS.filter(s => !s.on).map(row).join("")}</div>`) : ""}<p class="ad-note">点开技能可以看介绍、缺什么和来源。开关会先预览。安装和更新只能在服务器上做。</p></div></div>`;
    },
    skill(s) {
      return `${subbar((s.emoji ? s.emoji + " " : "") + s.n, "abilities/skills")}${quietBar()}<div class="cols"><div>
        ${sec("介绍", `<div class="block ad-readme"><p>${s.pinned ? "已固定。" : ""}${safe(s.intro || s.d)}</p></div>`)}
        ${sec("状态", facts([["启用", sw("skill-" + s.id, s.on, "启用" + s.n)], ["现在", s.on ? (s.miss ? tag("缺依赖", "ad-warn") : "可用") : "已停用"], ["来源", s.src || "未提供"], ["版本", s.ver || "未提供"], ["作者", s.owner || "未提供"], ["主页", s.home || "没有"]]))}</div>
        <div>${s.need?.length || s.miss ? sec("还缺这些", `<div class="block">${(s.need || [s.miss]).map(x => `<div class="item"><span class="grow"><b>${safe(x)}</b></span></div>`).join("")}</div>`) : sec("依赖", `<div class="block"><p class="ad-empty">没有缺的依赖</p></div>`)}
        ${sec("安装方式", `<div class="block"><div class="item"><span class="grow"><b>只能在服务器上装</b><small>${safe(s.how || "控制台不安装、不更新技能")}</small></span></div></div>`)}
        <p class="ad-note">为了安全，技能的安装和更新只能在服务器上操作，这里只能查看。</p></div></div>`;
    },
    tools() {
      return `${subbar("工具", "abilities")}${find("搜索工具", "搜名字或用途")}${none}<div class="ad-flow">${HANDS.map(([g, xs]) => sec(g, `<div class="block">${xs.map(([n, k, d, r, src]) => `<div class="item" data-s="${safe(n + k + d + src)}"><span class="grow"><b>${n} ${code(k)}</b><small>${d}</small><small>来源：${safe(src)}</small></span>${tag(...RISK[r])}</div>`).join("")}</div>`)).join("")}
        ${sec("自动动作", `<div class="block">${HOOKS.map(([n, k, d, ev, st]) => `<div class="item" data-s="${safe(n + k + d + ev.join(""))}"><span class="grow"><b>${n} ${code(k)}</b><small>${d}</small><small>事件：${ev.map(safe).join("、")}</small></span>${tag(...HOOK_ST[st])}</div>`).join("")}</div>`)}</div>`;
    },
  };
  page("abilities", id => {
    settleJobs();
    const [, k, v] = /^(cron|plugin|skill)-(.+)$/.exec(id) || [], j = k === "cron" && JOBS.find(x => x.id === v), p = k === "plugin" && PLUG.find(x => x.id === v), sk = k === "skill" && SKILLS.find(x => x.id === v);
    const inner = j ? AB.job(j) : p ? AB.plugin(p) : sk ? AB.skill(sk) : ["runs", "plugins", "skills", "tools"].includes(id) ? AB[id]() : "";
    return inner ? `<div class="ad-detail">${inner}</div>` : AB.main();
  }, (el, id, again) => {
    wireFind(el);
    const plugFilt = () => {
      const q = ($("[data-find]", el)?.value || "").trim().toLowerCase(); let n = 0;
      $$("[data-plist] [data-s]", el).forEach(r => {
        const hitQ = !q || r.dataset.s.toLowerCase().includes(q);
        const hitS = PF.st === "all" || PF.st === "lock" && r.dataset.lock === "1" || r.dataset.st === PF.st;
        r.hidden = !(hitQ && hitS); if (!r.hidden) n++;
      });
      const empty = $("[data-none]", el); if (empty && $("[data-plist]", el)) empty.hidden = n > 0;
    };
    if (id === "plugins") { plugFilt(); $("[data-find]", el)?.addEventListener("input", plugFilt); }
    every(el, 300, () => { if (JOBS.some(j => j.busy) && !$("dialog", el) && settleJobs()) { again(); toast("运行完成"); } });
    el.addEventListener("change", async e => {
      const [, k, v] = /^(job|plug|skill)-(.+)$/.exec(e.target.dataset.sw || "") || []; if (!k) return;
      if (k === "job") { const j = JOBS.find(x => x.id === v); j.on = e.target.checked ? 1 : 0; if (j.on && !j.next) j.next = "周一 05:00"; toast(j.on ? `已启用${j.n}` : `已停用${j.n}`); return again(); }
      if (k === "plug") { e.target.checked = !e.target.checked; return togglePlug(el, PLUG.find(x => x.id === v), again); }
      e.target.checked = !e.target.checked; return toggleSkill(el, SKILLS.find(x => x.id === v), again);
    });
    el.addEventListener("click", async e => {
      const run = e.target.closest("[data-run]"), j = JOBS.find(x => "cron-" + x.id === id), p = PLUG.find(x => "plugin-" + x.id === id);
      if (run) return runJob(el, JOBS.find(x => x.id === run.dataset.run), again);
      if (e.target.closest("[data-new]")) return jobSheet(el, null, again);
      if (e.target.closest("[data-edit]")) return jobSheet(el, j, again);
      if (e.target.closest("[data-plan]")) return installPlan(el);
      if (e.target.closest("[data-prefresh]")) { toast("已刷新插件列表"); return again(); }
      const pst = e.target.closest("[data-pst]"); if (pst) { PF.st = pst.dataset.pst; $$("[data-pst]", el).forEach(x => x.setAttribute("aria-pressed", x === pst)); return plugFilt(); }
      const pcfg = e.target.closest("[data-pcfg]"); if (pcfg && p) return plugCfgSheet(el, p, p.cfg.find(f => f.k === pcfg.dataset.pcfg), again);
      if (e.target.closest("[data-pbatch]") && p) return plugBatch(el, p, again);
      if (e.target.closest("[data-del]") && await ask(el, { title: `删除「${safe(j.n)}」？`, body: "<p>以后不会再运行，运行记录也一起删掉，找不回来。</p><p>只是暂时不用的话，关掉开关就行。</p>", ok: "删除", danger: 1 })) { JOBS.splice(JOBS.indexOf(j), 1); location.hash = "#/abilities"; toast("已删除"); }
    });
  });

  // ================= 渠道与线路 =================
  const LINES = [
    { n: "备用 UDP 一", p: "UDP 8443", c: "", up: "", bad: "服务在运行，但端口没有监听", ips: null, rx: "未采集", tx: "未采集" },
    { n: "主线路", p: "TCP 2087", c: "14 条", up: "已运行 41 天", ips: 11, rx: "42.1 GB", tx: "18.6 GB" },
    { n: "备用 TCP", p: "TCP 8444", c: "0 条", up: "已运行 41 天", ips: 0, rx: "1.2 GB", tx: "860 MB" },
    { n: "备用 UDP 二", p: "UDP 443", c: "", up: "已运行 12 天", ips: null, rx: "未采集", tx: "未采集" },
    { n: "WireGuard 洛杉矶", p: "UDP 51820", c: "2 台", up: "已运行 41 天", ips: 2, rx: "18.4 GB", tx: "6.2 GB" },
    { n: "WireGuard 手机", p: "UDP 51821", c: "0 台", up: "已运行 41 天", ips: 1, rx: "3.1 GB", tx: "9.8 GB" },
  ];
  const CHANS = [
    { n: "QQ", st: "在线", acc: [{ n: "主账号，尾号 5e07", st: "在线" }], err: "" },
    { n: "Telegram", st: "异常", acc: [{ n: "hosino_bot", st: "未登录" }], err: "登录失败，机器人账号没有通过授权", raw: "ETELEGRAM: 401 Unauthorized" },
    { n: "飞书", st: "未配置", acc: [], err: "" },
    { n: "Discord", st: "离线", acc: [{ n: "星野#1024", st: "离线" }], err: "连接已断开，登录校验失败", raw: "WebSocket closed: 4004 Authentication failed" },
  ];
  const PROBES = [
    { n: "北京 → 洛杉矶", st: "reachable", ms: 168, http: 200, at: "今天 01:02" },
    { n: "洛杉矶 → 北京", st: "timeout", ms: null, http: null, at: "今天 01:02" },
    { n: "备用探测", st: "error", ms: null, http: 502, at: "今天 01:01" },
    { n: "过期样本", st: "stale", ms: 190, http: 200, at: "昨天 22:10" },
    { n: "大陆探测源", st: "unconfigured", ms: null, http: null, at: "" },
    { n: "新线路探测", st: "pending", ms: null, http: null, at: "" },
  ];
  const PROBE_ST = { reachable: "可达", timeout: "超时", error: "失败", stale: "过期", unconfigured: "未配置", pending: "待采样" };
  const PEERS = [["北京服务器", "203.0.113.18", "24 秒前", "18.4 GB", "6.2 GB", 1], ["我的手机", "203.0.113.77", "1 分钟前", "3.1 GB", "9.8 GB", 1], ["笔记本", "203.0.113.140", "3 天前", "812 MB", "2.4 GB", 0]];
  const WAYS = [
    { n: "北京到洛杉矶", ms: 168, mid: 166, p95: 184, seed: 1, bad: [17, 18], empty: [5, 6], fail: 14, samples: 1440, cellFail: { 17: 8, 18: 6 }, cut: "昨天 09:52 断开，10:06 恢复，共 14 分钟" },
    { n: "洛杉矶到北京", ms: 171, mid: 169, p95: 188, seed: 3, bad: [47], empty: [40], fail: 2, samples: 1440, cellFail: { 47: 2 }, cut: "今天 01:02 探测超时" },
  ];
  const slot = i => { const m = 60 + i * 30, h = Math.floor(m / 60) % 24; return `${m >= 1440 ? "今天" : "昨天"} ${String(h).padStart(2, "0")}:${m % 60 ? "30" : "00"}`; };
  const cellOf = (w, i) => {
    if ((w.empty || []).includes(i)) return { empty: 1, n: 0, bad: 0, h: 0 };
    const h = 38 + Math.round(24 * Math.abs(Math.sin(i * .7 + w.seed)) + 14 * Math.abs(Math.cos(i * 1.9 + w.seed)));
    return { empty: 0, n: 30, bad: w.bad.includes(i) ? (w.cellFail?.[i] ?? 4) : 0, h };
  };
  const histStat = w => { const xs = Array.from({ length: 48 }, (_, i) => cellOf(w, i)); return { n: w.samples ?? 1440, bad: w.fail ?? xs.reduce((a, x) => a + x.bad, 0), empty: xs.filter(x => x.empty).length }; };
  const bars = w => Array.from({ length: 48 }, (_, i) => { const c = cellOf(w, i); return c.empty ? `<i class="gap" data-r="${slot(i)} 起半小时，没有样本"></i>` : c.bad ? `<i class="x" data-r="${slot(i)} 起半小时，采样 ${c.n} 次，失败 ${c.bad} 次"></i>` : `<i style="--h:${c.h}%" data-r="${slot(i)} 起半小时，采样 ${c.n} 次，最高 ${Math.round(c.h * 2.9)} ms"></i>`; }).join("");
  const wayProbe = n => PROBES.find(p => p.n.replace(/\s*→\s*/, "到") === n);
  const way = (w, tall) => { const st = histStat(w), p = wayProbe(w.n), late = p && p.st !== "reachable"; const story = late ? (w.cut || `当前探测${PROBE_ST[p.st]}`) : (w.cut || "24 小时没有断过"); return `<div class="link"><div class="link-top"><b>${w.n}</b><span class="num">${late ? PROBE_ST[p.st] : w.ms + " ms"}</span></div><div class="strip" role="img" aria-label="过去 24 小时，${story}">${bars(w)}</div><div class="axis num"><span>昨天 01:00</span><span>现在</span></div>
    <p class="num">过去 24 小时每分钟采样，共 ${st.n} 次，失败 ${st.bad} 次${st.empty ? `，图上 ${st.empty} 格没有样本` : ""}。和概览同一窗口。</p>
    ${late ? `<p class="ad-care">刚才测到 ${w.ms} ms。当前探测${PROBE_ST[p.st]}${p.at ? "，采样于 " + p.at : ""}。曲线是过去 24 小时采样，末段按这次超时标出。</p>` : `<p class="num">刚才测到 ${w.ms} ms，当前探测可达</p>`}
    ${tall ? `<output class="num" aria-live="off">中位 ${w.mid} ms，95% 的采样在 ${w.p95} ms 以内。这是 24 小时历史，当前状态以上面的探测为准。</output>` : `<p class="num">${story}</p>`}</div>`; };
  const qqBoard = () => `<div class="block ad-qq">
      <div class="ad-qq-live"><i class="ad-lamp" aria-hidden="true"></i><div><b>在线</b><small>连续 6 天 4 小时</small></div>
        <div class="ad-drop" aria-label="24 小时掉线 0 次"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="14"/><circle class="ad-drop-on" cx="18" cy="18" r="14" pathLength="100" stroke-dasharray="0 100"/></svg><span><b class="num">0</b><small>次掉线</small></span></div></div>
      <div class="ad-qq-flow">
        <div><i class="in" aria-hidden="true"></i><b class="num">00:58</b><small>最近收到，主人私聊</small></div>
        <div><i class="out" aria-hidden="true"></i><b class="num">00:58</b><small>最近发出，主人私聊</small></div>
      </div>
      <div class="ad-qq-acc"><span class="num">尾号 5e07</span><small>官方机器人接口</small></div>
    </div>`;
  const connOf = l => { const m = String(l.c || "").match(/^(\d+)/); return m ? +m[1] : null; };
  const daysOf = l => +((l.up || "").match(/(\d+)/) || [0, 0])[1];
  const lineUnk = l => !l.bad && (l.ips == null || l.rx === "未采集" || l.tx === "未采集");
  const lineSt = l => l.bad ? "异常" : lineUnk(l) ? "测不到" : "正常";
  const lineCard = l => {
    const n = connOf(l), max = /台/.test(l.c || "") ? 4 : 20, days = daysOf(l), st = lineSt(l);
    const meter = n == null
      ? `<div class="ad-meter na" role="img" aria-label="连接数测不到"></div><span class="dim ad-nowrap">测不到</span>`
      : `<div class="ad-meter" role="img" aria-label="连接 ${l.c}" style="--v:${Math.min(100, Math.round(100 * n / max))}%"><i></i></div><span class="num">${l.c}</span>`;
    const io = s => s === "未采集" ? `<span class="ad-nowrap">未采集</span>` : s;
    return `<article class="ad-line ${l.bad ? "bad" : lineUnk(l) ? "unk" : ""}" aria-label="${l.n}，${l.p}，${l.c || "连接数测不到"}，${st}">
      <i class="ad-lamp" aria-hidden="true"></i>
      <div class="grow"><div class="ad-line-top"><b>${l.n}</b><span class="ad-port num">${l.p}</span></div>
        <div class="ad-line-mid">${meter}</div>
        <small>${l.bad || l.up}</small>
        <small>不同来源 IP ${l.ips == null ? "测不到" : l.ips + " 个"}，累计收 ${io(l.rx)} / 发 ${io(l.tx)}</small>
        ${days ? `<div class="ad-up" style="--v:${Math.round(100 * days / 41)}%" role="img" aria-label="${l.up}"><i></i></div>` : ""}</div>
      <span class="ad-st">${st}</span></article>`;
  };
  const toMb = s => s.endsWith("GB") ? parseFloat(s) * 1024 : parseFloat(s);
  const maxIo = Math.max(...PEERS.flatMap(p => [toMb(p[3]), toMb(p[4])]));
  const peerCard = p => `<article class="ad-peer ${p[5] ? "" : "stale"}">
      <div class="ad-peer-top"><b>${p[0]}</b><small>${p[1]}</small></div>
      <div class="ad-hs"><i style="--v:${p[5] ? 92 : 14}%"></i><span class="num">${p[2]}</span></div>
      <div class="ad-io"><span>收</span><i style="--v:${Math.round(100 * toMb(p[3]) / maxIo)}%"></i><em class="num">${p[3]}</em></div>
      <div class="ad-io"><span>发</span><i style="--v:${Math.round(100 * toMb(p[4]) / maxIo)}%"></i><em class="num">${p[4]}</em></div>
    </article>`;
  page("links", id => id === "history" ? `<div class="ad-detail">${subbar("24 小时历史", "links")}<div class="block ad-ways ad-tall">${WAYS.map(w => way(w, 1)).join("")}</div>
      ${sec("断开记录", `<div class="block">${WAYS.filter(w => w.cut).map(w => `<div class="item"><span class="grow"><b>${w.n}</b><small class="num">${w.cut}</small></span></div>`).join("")}</div>`)}
      <p class="ad-note">过去 24 小时每分钟采样一次，共 1440 次，每格半小时。柱子越高延迟越大，红色表示这半小时里有失败，灰色表示没有样本。上面写出采样次数和失败次数，和概览同一窗口。</p></div>`
    : `${subbar("渠道与线路")}
      ${sec("QQ", qqBoard())}
      ${sec("其他渠道", `<div class="block">${CHANS.filter(c => c.n !== "QQ").map(c => `<div class="item"><span class="grow"><b>${safe(c.n)}</b><small>${c.acc.length ? c.acc.map(a => `${safe(a.n)}，${safe(a.st)}`).join("；") : "还没有账号"}</small>${c.err ? `<small class="ad-err">${safe(c.err)}</small>` : ""}${c.raw ? `<details class="ad-rawin"><summary>原始说明</summary><small class="ad-code">${safe(c.raw)}</small></details>` : ""}</span>${tag(c.st, c.st === "在线" ? "" : c.st === "未配置" ? "" : "ad-bad")}</div>`).join("")}</div>`)}
      <div class="cols"><div>
        ${sec("线路", `<div class="block ad-line-list">${LINES.map(lineCard).join("")}</div><p class="ad-note">连接数里有探测流量，不等于在线人数。不同来源 IP 也含探测。UDP 线路没法统计连接数。流量是累计收发，不是当前速度。</p>`)}
        ${sec("WireGuard 对端", `<div class="block ad-peers">${PEERS.map(peerCard).join("")}</div>`)}
      </div><div>${sec("探测状态", `<div class="block">${PROBES.map(p => `<div class="item"><span class="grow"><b>${safe(p.n)}</b><small>${[PROBE_ST[p.st], p.ms != null ? p.ms + " ms" : "", p.http ? "HTTP " + p.http : "", p.at ? "采样于 " + p.at : ""].filter(Boolean).join("，")}</small></span>${tag(PROBE_ST[p.st], p.st === "reachable" ? "" : p.st === "pending" || p.st === "unconfigured" || p.st === "stale" ? "ad-warn" : "ad-bad")}</div>`).join("")}</div>`)}
        ${sec("延迟状态", `<div class="block ad-ways">${WAYS.map(w => way(w)).join("")}</div>`, `<a href="#/links/history">24 小时历史</a>`)}</div></div>
      <details class="fold ad-raw"><summary>原始状态 ${icon("chev")}</summary><pre class="fold-in" tabindex="0">${safe(JSON.stringify({ sampledAt: "今天 01:02", qq: { online: true, account: "尾号 5e07", lastInbound: "00:58", drops24h: 0 }, channels: CHANS, probes: PROBES, lines: LINES.map(l => ({ name: l.n, port: l.p, connections: l.c || null, uniqueIps: l.ips, rx: l.rx, tx: l.tx, status: lineSt(l) })), peers: PEERS.map(p => ({ name: p[0], ip: p[1], handshake: p[2] })) }, null, 2))}</pre></details>`,
  el => $$(".ad-tall .link", el).forEach(l => {
    const out = $("output", l), rest = out.textContent, s = $(".strip", l);
    const read = e => { const t = e.target.closest("[data-r]"); if (t) out.textContent = t.dataset.r; };
    s.addEventListener("pointermove", read); s.addEventListener("pointerdown", read); s.addEventListener("pointerleave", () => { out.textContent = rest; });
  }));

  // ================= 权限 =================
  const PAIR = [];
  const CMDS = [
    { id: "a1", cmd: "docker logs --since 1h sub2api 2>&1 | tail -n 80", cwd: "/srv/sub2api", from: "主人私聊", till: () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(Date.now() + 4 * 60000)) + " 前有效" },
    { id: "a2", cmd: "find /var/log/hosino -type f -name '*.log.gz' -mtime +14 -delete && journalctl --vacuum-time=14d", cwd: "/var/log/hosino", from: "定时任务「清理旧日志」", till: () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(Date.now() + 18 * 60000)) + " 前有效", care: "会删除 14 天前的日志，删掉后找不回来" },
  ];
  const GRANTS = [
    { cmd: "docker ps --format '{{.Names}} {{.Status}}'", at: "12月2日", used: "用过 214 次", from: "额度巡检" },
    { cmd: "systemctl status hosino-gateway", at: "11月27日", used: "用过 38 次" },
    { cmd: "df -h /", at: "11月15日", used: "用过 9 次" },
  ];
  const ALLOW = [
    { id: "dm", n: "私聊", d: "谁能私聊星野", unit: "人", path: "channels.qqbot.allowFrom", hint: " QQ 尾号", items: ["主人，尾号 a91c", "阿澈，尾号 3f10", "小满，尾号 b8d2", "北北，尾号 90ce"] },
    { id: "group", n: "群聊", d: "星野在哪些群里说话", unit: "个群", path: "channels.qqbot.groupAllowFrom", hint: "群尾号", items: ["摸鱼小分队，尾号 51d7", "前端互助群，尾号 c03a", "周末开黑，尾号 e6f4"] },
    { id: "deny", n: "禁用的工具", d: "星野不能用这些", unit: "个", path: "tools.deny", hint: "工具名", mono: 1, items: ["browser_click", "write_file"] },
    { id: "allow", n: "允许的工具", d: "只让星野用这些。空着表示不额外限制", unit: "个", path: "tools.allow", hint: "工具名", mono: 1, items: [] },
    { id: "tg", n: "Telegram 私聊", d: "谁能在 Telegram 私聊星野", unit: "人", path: "channels.telegram.allowFrom", hint: "用户名或编号", items: ["@ache", "10086"] },
    { id: "fs", n: "飞书群", d: "星野在哪些飞书群里说话", unit: "个群", path: "channels.feishu.groupAllowFrom", hint: "群编号", items: ["值班群"] },
    { id: "qqacc", n: "QQ 主账号私聊", d: "只对主账号生效的私聊名单", unit: "人", path: "channels.qqbot.accounts.main.allowFrom", hint: " QQ 尾号", items: ["主人，尾号 a91c"], apply: "restart" },
  ];
  ALLOW.forEach(a => { a.cur = [...a.items]; });
  const delta = a => ({ add: a.cur.filter(x => !a.items.includes(x)), del: a.items.filter(x => !a.cur.includes(x)) });

  const secretRow = s => `<div class="item"><span class="grow"><b class="ad-cmd">${s.n}</b><small class="${s.set || !s.use.length ? "" : "ad-err"}">${!s.set ? (s.use.length ? `${s.use.join("、")}在等它` : "没有功能在用") : (s.use.length ? s.use.join("、") + "在用" : "没有功能在用")}${s.file ? "，存在服务器文件里" : s.at ? `，${s.at}更新` : ""}</small></span>${s.file ? `<span class="ad-quiet">已设置，只读</span>` : `${s.set ? `<span class="ad-quiet">已设置</span>` : tag("未设置", "ad-bad")}<button type="button" class="btn sm" data-key="${s.n}" data-k="key-${s.n}" aria-label="${s.set ? "替换" : "设置"} ${s.n}">${s.set ? "替换" : "设置"}</button>`}</div>`;
  function keySheet(el, s, done) {
    sheet(el, { title: !s ? "新增密钥" : s.set ? "替换密钥" : "设置密钥", body: `${s ? `<p><code class="ad-cmd">${s.n}</code></p>` : `<label class="ad-field"><span>名字</span><input class="ad-mono" name="n" maxlength="64" placeholder="SERVICE_API_KEY" autocapitalize="characters" spellcheck="false" autofocus><small>大写字母开头，只能有大写字母、数字和下划线</small></label>`}
      <label class="ad-field"><span>密钥内容</span><input type="password" name="v" maxlength="8192" autocomplete="new-password" spellcheck="false" ${s ? "autofocus" : ""}><small>保存后不再显示。${s?.set ? "旧的内容不留底，换了就回不去。" : ""}</small></label><p class="ad-err" role="alert" hidden></p>`,
      foot: `${s?.set && !s.use.length ? `<button type="button" class="btn ad-danger" data-clear>清除</button>` : `<button type="button" class="btn" data-no>取消</button>`}<button class="btn pri">${s?.set ? "替换" : "保存"}</button>` }, (d, close) => {
      const f = $("form", d), err = $("[role=alert]", d), say = t => { err.textContent = t; err.hidden = false; };
      f.addEventListener("submit", async () => {
        const n = s ? s.n : f.n.value.trim().toUpperCase();
        if (!s && !/^[A-Z][A-Z0-9_]{1,63}$/.test(n)) return say("名字不合规，例如 SERVICE_API_KEY");
        if (!s && SHADOW.has(n)) return say(`${n} 走专门入口，不能在这里新增。请到上面的常用密钥位置处理。`);
        if (!s && secretOf(n)) return say("已经有这个名字了，在列表里点替换");
        if (!f.v.value.trim()) return say("密钥内容还没填");
        if (s?.set && !await ask(el, { title: "确认替换？", body: "<p>旧值不留底，替换后没法换回旧的。</p>", ok: "替换", danger: 1 })) return;
        f.v.value = "";
        if (s) Object.assign(s, { set: 1, at: "刚刚" }); else SECRETS.push({ n, set: 1, at: "刚刚", use: [] });
        close(); toast("已保存"); done();
      });
      $("[data-clear]", d)?.addEventListener("click", async () => { close(); if (await ask(el, { title: "清除这个密钥？", body: `<p>清掉就找不回来了。现在没有功能在用它。</p>`, ok: "清除", danger: 1, type: s.n })) { s.set = 0; delete s.at; toast("已清除"); done(); } });
    });
  }
  const DIFF = xs => `<ul class="ad-diff">${xs.join("")}</ul>`;

  page("access", id => {
    const a = ALLOW.find(x => "allow-" + x.id === id);
    if (a) {
      const { add, del } = delta(a), n = add.length + del.length, cls = a.mono ? "ad-cmd" : "";
      return `<div class="ad-detail">${subbar(a.n + "白名单".slice(a.id === "deny" ? 3 : 0), "access")}<div class="cols"><div>
        <div class="block ad-names">${a.cur.map((x, i) => `<div class="item"><span class="grow"><b class="${cls}">${safe(x)}</b></span>${add.includes(x) ? tag("新加", "run") : ""}<button type="button" class="ib" data-rm="${i}" aria-label="移除 ${safe(x)}">${icon("close")}</button></div>`).join("")}${del.map(x => `<div class="item ad-gone"><span class="grow"><b class="${cls}">${safe(x)}</b></span><button type="button" class="btn sm" data-back="${safe(x)}">放回</button></div>`).join("")}${a.cur.length + del.length ? "" : `<p class="ad-empty">空的</p>`}</div>
        <form class="ad-add"><label class="ad-field"><span>添加${a.hint}</span><input name="v" data-k="add" maxlength="256" class="${a.mono ? "ad-mono" : ""}" placeholder="${a.mono ? "例如 web_fetch" : "例如 尾号 4d1b"}" autocomplete="off"></label><button class="btn">添加</button></form>
        ${n ? `<div class="ad-save"><span>还要保存，改了 ${n} 处</span><button type="button" class="btn" data-reset>撤销</button><button type="button" class="btn pri" data-diff>看差异</button></div>` : ""}</div>
        <div>${quietBar()}<p class="ad-note">${a.d}。${a.apply === "restart" ? "这项改动要重启网关才生效，控制台不会保存，可以复制改动。" : "保存后网关会重新载入这一项，不用重启。"}</p><p class="ad-note">${code(a.path)}</p></div></div></div>`;
    }
    const unset = SECRETS.filter(s => !s.set && s.use.length);
    if (id === "secrets") return `<div class="ad-detail">${subbar("密钥", "access", `<button type="button" class="ib" data-newkey aria-label="新增密钥">${icon("plus")}</button>`)}${quietBar()}
      ${sec("常用密钥放在哪", `<div class="block">${[["Fish 语音", "FISH_API_KEY", "Fish 独立文件", "控制台语音试听在用，这个文件只读"], ["千帆", "QIANFAN_API_KEY", "网关环境文件", "记忆搜索用，这里只看有没有"], ["千帆 AK", "QIANFAN_AK", "网关环境文件", "记忆搜索用，这里只看有没有"], ["千帆 SK", "QIANFAN_SK", "网关环境文件", "记忆搜索用，这里只看有没有"], ["DeepSeek", "DEEPSEEK_API_KEY", "网关环境文件", "换密钥走模型管理"], ["Grok", "xai", "模型账号", "账号状态在用量页看"]].map(([n, k, where, note]) => `<div class="item"><span class="grow"><b>${n}</b><small>${k}，${where}。${note}</small></span><span class="ad-quiet">${SECRETS.find(s => s.n === k)?.set ? "已设置" : k === "xai" ? "去模型页" : "未设置"}</span></div>`).join("")}</div>`)}
      <div class="block">${[...SECRETS].sort((x, y) => x.set - y.set).map(secretRow).join("")}</div><p class="ad-note">这里从不显示密钥内容。写着只读的存在服务器文件里，要在服务器上改。名字和 FISH、千帆、DeepSeek 撞车时，以专门入口为准。</p></div>`;
    const n = CMDS.length;
    const todo = n ? `<div class="block">${CMDS.map(c => `<div class="ad-ask"><div class="ad-ask-top"><b>星野想执行命令</b></div><small>来自${c.from}，${typeof c.till === "function" ? c.till() : c.till}</small><code class="ad-cmd" id="ad-c-${c.id}">${safe(c.cmd)}</code><small>在 ${code(c.cwd)} 执行</small>${c.care ? `<span class="ad-care">${c.care}</span>` : ""}<div class="ad-acts"><button type="button" class="btn ad-danger" data-cmd="${c.id}" aria-describedby="ad-c-${c.id}" data-to="no">拒绝</button><button type="button" class="btn" data-cmd="${c.id}" aria-describedby="ad-c-${c.id}" data-to="always">一直允许</button><button type="button" class="btn pri" data-cmd="${c.id}" aria-describedby="ad-c-${c.id}" data-to="once">允许一次</button></div></div>`).join("")}</div>` : `<div class="block"><p class="ad-empty">没有等你处理的事</p></div>`;
    const pair = PAIR.length ? `<div class="block">${PAIR.map(p => `<div class="ad-ask"><div class="ad-ask-top"><b>${p.who} 想和星野私聊</b></div><small>${p.at}申请，${p.till}。同意后会加进私聊白名单。</small><div class="ad-acts"><button type="button" class="btn ad-danger" data-pair="${p.id}" data-to="no">拒绝</button><button type="button" class="btn pri" data-pair="${p.id}" data-to="yes">同意</button></div></div>`).join("")}</div>` : `<div class="block"><p class="ad-empty">暂无配对请求。QQ Bot 不走配对流程，大家可以直接和星野聊天，这里会一直是空的。</p></div>`;
    return `${subbar("权限")}<div class="cols"><div>${sec(n ? `等你处理 ${n}` : "等你处理", todo)}
      ${sec("QQ 配对请求", pair)}
      ${sec("一直允许的命令", `<div class="block">${GRANTS.map((g, i) => `<div class="item"><span class="grow"><b class="ad-cmd">${safe(g.cmd)}</b><small>${g.at}授权，${g.used}${g.from ? `，${g.from}在用` : ""}</small></span><button type="button" class="btn sm" data-revoke="${i}" aria-label="撤销 ${safe(g.cmd)}">撤销</button></div>`).join("") || `<p class="ad-empty">没有长期授权的命令</p>`}</div>`)}</div>
      <div>${sec("白名单", `<div class="block">${ALLOW.map(x => `<a class="item" href="#/access/allow-${x.id}"><span class="grow"><b>${x.n}</b><small>${x.d}</small></span><span class="ad-quiet num">${x.items.length} ${x.unit}</span>${chev}</a>`).join("")}</div>`)}
      ${sec("密钥", `<div class="block">${unset.map(secretRow).join("")}<a class="item" href="#/access/secrets"><span class="grow"><b>全部密钥</b><small>${SECRETS.filter(s => s.set).length} 个已设置${unset.length ? `，还缺 ${unset.length} 个` : ""}</small></span>${chev}</a></div>`)}</div></div>`;
  }, (el, id, again) => {
    const a = ALLOW.find(x => "allow-" + x.id === id);
    $(".ad-add", el)?.addEventListener("submit", e => {
      e.preventDefault(); e.stopPropagation(); const v = e.target.v.value.trim(); if (!v) return e.target.v.focus();
      if (a.cur.includes(v)) return toast("已经在名单里了");
      a.cur.push(v); again(); $("[data-k=add]", $(".main")).focus({ preventScroll: true });
    });
    el.addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return; const { pair, cmd, to, revoke, rm, back, key } = b.dataset;
      if (pair) {
        const p = PAIR.find(x => x.id === pair); PAIR.splice(PAIR.indexOf(p), 1);
        if (to === "yes") { ALLOW[0].items.push(p.who); ALLOW[0].cur.push(p.who); }
        toast(to === "yes" ? "已同意，可以私聊了" : "已拒绝"); return again();
      }
      if (cmd) {
        const c = CMDS.find(x => x.id === cmd);
        if (to === "no" && !await ask(el, { title: "拒绝这条命令？", body: `<p>星野这次不会执行。命令不会在服务器上运行，也不会记成授权。过了有效期后这条申请会作废，她需要的话会再问一次。</p><code class="ad-cmd">${safe(c.cmd)}</code>`, ok: "拒绝", danger: 1 })) return;
        if (to === "always" && !await ask(el, { title: "以后都不再询问？", body: `<p>星野再执行同样的命令时会直接运行。${c.care ? `这条命令${c.care}。` : ""}</p><p>可以随时在「一直允许的命令」里撤销。</p><code class="ad-cmd">${safe(c.cmd)}</code>`, ok: "一直允许", danger: !!c.care })) return;
        CMDS.splice(CMDS.indexOf(c), 1); if (to === "always") GRANTS.unshift({ cmd: c.cmd, at: "刚刚", used: "还没用过" });
        toast(to === "no" ? "已拒绝" : to === "once" ? "已允许这一次" : "以后会直接执行"); return again();
      }
      if (revoke != null) { const g = GRANTS[+revoke]; if (await ask(el, { title: "撤销授权？", body: `<p>下次执行这条命令会重新问你${g.from ? `，「${g.from}」会停在等待审批` : ""}。</p><code class="ad-cmd">${safe(g.cmd)}</code>`, ok: "撤销", danger: 1 })) { GRANTS.splice(+revoke, 1); toast("已撤销"); again(); } return; }
      if (rm != null) { a.cur.splice(+rm, 1); return again(); }
      if (back != null) { a.cur.push(back); return again(); }
      if ("reset" in b.dataset) { a.cur = [...a.items]; return again(); }
      if (key) return keySheet(el, secretOf(key), again);
      if ("newkey" in b.dataset) return keySheet(el, null, again);
      if ("diff" in b.dataset) {
        const { add, del } = delta(a), restart = a.apply === "restart", quiet = quietOn();
        const text = `${a.path}\n- ${del.join(", ")}\n+ ${add.join(", ")}`;
        sheet(el, { title: restart ? "这些改动不会保存" : "确认改动", body: `${DIFF([`<li><b>${a.n}</b>${code(a.path)}${del.map(x => `<del>${safe(x)}</del>`).join("")}${add.map(x => `<ins>${safe(x)}</ins>`).join("")}<small>${restart ? "要重启网关才生效，控制台不会保存。" : "网关会重新载入这一项，不用重启。"}${a.id === "dm" && del.length ? "移除的人马上不能再私聊星野。" : ""}</small></li>`])}${restart ? `<div class="ad-stop">${icon("lock")}<span>这项改动要重启网关才生效，控制台不会保存。可以复制改动，到服务器上处理。</span></div>` : ""}${quiet ? `<div class="ad-stop">${icon("sleep")}<span>现在是静默时段，现在不能保存。过了 ${QUIET.to} 再来。</span></div>` : ""}`,
          foot: `<button type="button" class="btn" data-no>取消</button>${restart ? `<button type="button" class="btn pri" data-copy>复制改动</button>` : `<button type="button" class="btn pri" data-yes ${quiet ? "disabled" : ""}>确认保存</button>`}` }, (d, close) => {
          $("[data-copy]", d)?.addEventListener("click", async () => { toast(await copyText(text) ? "已复制改动" : "没能复制，浏览器不允许访问剪贴板"); });
          $("[data-yes]", d)?.addEventListener("click", () => { if (quietOn() || restart) return; a.items = [...a.cur]; close(); toast("已保存"); again(); });
        });
      }
    });
  });

  // ================= 日志与诊断 =================
  const LV = { error: "错误", warn: "警告", info: "信息", debug: "调试" };
  const L = (t, lv, src, msg, more) => ({ t, lv, src, msg, more });
  const LOGS = [
    L("01:02:06", "info", "QQ", "收到私聊消息，来自主人，32 字"),
    L("01:01:58", "debug", "网关", "主通道空闲，排队 0"),
    L("01:01:40", "trace", "网关", "通道心跳，序号 1842"),
    L("01:01:12", "info", "模型", "gpt-6-luna 回复完成，用时 4.8 秒，输出 212 token"),
    L("01:00:20", "error", "定时任务", "额度巡检失败：读取 Claude 用量超时（20000 ms）", "TimeoutError: request timed out after 20000ms\n    at fetchUsage (/srv/hosino/plugins/quota-watch/dist/providers/claude.js:84:13)\n    at async runJob (/srv/hosino/gateway/dist/cron/runner.js:212:7)"),
    L("01:00:00", "info", "定时任务", "开始运行：额度巡检"),
    L("00:58:41", "info", "QQ", "消息已送达，主人私聊，用时 0.6 秒"),
    L("00:55:03", "warn", "模型", "Claude 本周额度剩 12%，低于提醒线 15%"),
    L("00:47:06", "info", "定时任务", "心跳完成，没有要跟进的事，用时 6.2 秒"),
    L("00:41:17", "error", "插件", "自拍生成启动失败：没有找到密钥 IMAGE_API_KEY，插件目录 /srv/hosino/plugins/selfie-studio/dist/index.js"),
    L("00:40:52", "info", "记忆", "写入 1 条记忆，来自摸鱼小分队"),
    L("00:39:30", "warn", "线路", "UDP 8443 没有监听，服务进程仍在运行，已重试 3 次"),
    L("00:31:09", "warn", "网关", "根分区已用 86%，剩 5.6 GB"),
    L("00:22:44", "debug", "记忆", "检索「周六开黑」，命中 4 条，用时 118 ms"),
    L("00:20:01", "info", "网关", "配置已重新载入，改动：messages.groupChat.historyLimit"),
    L("00:12:35", "info", "QQ", "收到群消息，来自前端互助群，未提到星野，忽略"),
  ];
  const STREAM = [["info", "QQ", "收到群消息，来自摸鱼小分队，未提到星野，忽略"], ["debug", "网关", "主通道空闲，排队 0"], ["info", "记忆", "检索「开黑时间」，命中 2 条，用时 96 ms"], ["warn", "模型", "gpt-6-luna 首字用时 6.1 秒，比平时慢"], ["info", "QQ", "消息已送达，摸鱼小分队，用时 0.5 秒"]];
  const V = { lv: (() => { try { return localStorage.getItem("hs-loglv") || "all"; } catch { return "all"; } })(), q: "", auto: true, held: [], sec: 3726, n: 0 };
  const hms = s => [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, "0")).join(":");
  const RANK = { trace: 0, debug: 1, info: 2, warn: 3, error: 4 };
  const LVN = { ...LV, trace: "追踪" };
  const logRow = l => `<div class="ad-log ${l.lv}"><time>${l.t}</time>${l.lv === "error" ? tag("错误", "ad-bad") : l.lv === "warn" ? tag("警告", "ad-warn") : `<span class="ad-src">${LVN[l.lv] || l.lv}</span>`}<span class="ad-src">${l.src}</span><div>${safe(l.msg)}${l.more ? `<details><summary>完整内容</summary><pre tabindex="0">${safe(l.more)}</pre></details>` : ""}</div></div>`;
  const logHit = l => {
    const r = RANK[l.lv] ?? 2;
    const okLv = V.lv === "all" || (V.lv === "debug" ? r <= 1 : r >= (RANK[V.lv] ?? 0));
    return okLv && (!V.q || (l.msg + l.src + (l.more || "")).toLowerCase().includes(V.q.toLowerCase()));
  };
  const logList = () => LOGS.filter(logHit).map(logRow).join("") || `<p class="ad-empty">没有符合条件的日志</p>`;
  const lvSeg = () => [["all", "全部"], ...Object.entries(LV)].map(([k, t]) => { const n = LOGS.filter(l => l.lv === k).length; return `<button type="button" data-lv="${k}" aria-pressed="${V.lv === k}">${t}${k === "error" && n ? ` <span class="ad-n num">${n}</span>` : ""}</button>`; }).join("");
  // [做了什么, 原始名, 谁, 时间, 结果, 原因]
  const AUDIT = [
    ["运行定时任务「额度巡检」", "cron.run", "系统", "今天 01:00", "bad", "Claude 用量接口 20 秒没有回应"], ["请求执行命令", "exec.approval.request", "星野", "今天 00:52", "wait"],
    ["修改网关配置", "config.patch", "管理员", "今天 00:20", "ok"], ["执行命令", "exec.run", "星野", "昨天 23:31", "ok"], ["读取工作目录外的文件", "fs.read", "星野", "昨天 22:08", "deny", "路径 /etc/shadow 不在允许范围"],
    ["发送 QQ 消息", "message.send", "星野", "昨天 21:07", "ok"], ["写入长期记忆", "memory.add", "星野", "昨天 21:07", "ok"],
    ["运行定时任务「心跳」", "cron.run", "系统", "昨天 20:47", "ok"], ["检索长期记忆", "memory.search", "星野", "昨天 20:12", "ok"],
    ["读取网页", "web.fetch", "星野", "昨天 19:40", "ok"], ["发送群消息", "message.send", "星野", "昨天 18:05", "ok"],
    ["运行定时任务「早安」", "cron.run", "系统", "昨天 08:00", "ok"], ["执行命令", "exec.run", "星野", "12月22日 23:18", "deny", "不在授权里，已拦下"],
    ["整理记忆", "memory.compact", "系统", "12月22日 04:00", "ok"], ["读取工作目录文件", "fs.read", "星野", "12月22日 01:16", "ok"],
  ];
  const OPS = [
    ["把群聊带入历史从 30 条改为 40 条", "config.fields.apply", "203.0.113.24", "今天 00:20", "ok"], ["停用插件「浏览器」", "plugins.toggle", "203.0.113.24", "昨天 22:46", "ok"], ["替换密钥 OPENAI_API_KEY", "secrets.set", "203.0.113.24", "12月8日 19:02", "ok"],
    ["以星野身份发消息到摸鱼小分队", "message.sendAs", "203.0.113.24", "12月7日 13:40", "bad", "QQ 接口限流，没有发出"], ["撤销命令授权", "exec.approval.grants.revoke", "203.0.113.24", "12月5日 10:11", "ok"],
    ["启用技能「翻译」", "skills.toggle", "203.0.113.24", "12月4日 21:08", "ok"], ["把私聊白名单加上尾号 90ce", "allowlist.apply", "203.0.113.18", "12月3日 16:22", "ok"],
    ["生成插件安装变更单", "plugins.plan", "203.0.113.24", "12月2日 11:05", "ok"], ["拒绝一条命令申请", "exec.approval.resolve", "203.0.113.24", "12月1日 09:44", "ok"],
    ["修改心跳间隔", "config.fields.apply", "203.0.113.77", "11月28日 18:30", "ok"], ["停用技能「画图表」", "skills.toggle", "203.0.113.24", "11月26日 14:12", "ok"],
  ];
  const REC = { ok: `<span class="ad-quiet">成功</span>`, bad: tag("失败", "ad-bad"), deny: tag("已拦下", "ad-warn"), wait: tag("等你处理") };
  const rec = ([what, raw, who, t, s, why]) => `<div class="item ad-rec"><b>${what}</b><span class="num">${who}，${t}</span>${code(raw)}<span class="ad-res">${REC[s]}</span>${why ? `<span class="ad-why ${s}">${safe(why)}</span>` : ""}</div>`;
  const LANES = [["主对话", "main", 1, 4, 0, ""], ["定时任务", "cron", 0, 2, 0, ""], ["子任务", "subagent", 0, 4, 0, ""], ["记忆写入", "memory", 1, 1, 2, "等主对话"]];

  page("logs", id => {
    const tab = ["audit", "ops", "health"].includes(id) ? id : "", tabs = `<nav class="ad-seg ad-tabs" aria-label="日志与诊断">${[["", "日志"], ["audit", "审计"], ["ops", "操作"], ["health", "诊断"]].map(([k, t]) => `<a href="#/logs${k && "/" + k}" ${k === tab ? 'aria-current="page"' : ""}>${t}</a>`).join("")}</nav>`;
    const body = tab === "audit" ? sec("审计记录", `<div class="block">${slice("audit", AUDIT).map(rec).join("")}</div>${pager("audit", AUDIT.length)}<p class="ad-note">星野和网关做过的事，一共 ${AUDIT.length} 条。</p>`)
      : tab === "ops" ? sec("操作记录", `<div class="block">${slice("ops", OPS).map(rec).join("")}</div>${pager("ops", OPS.length)}<p class="ad-note">在这个控制台里做过的修改，一共 ${OPS.length} 条。</p>`)
      : tab === "health" ? `${sec("最近 24 小时", stats([["收到消息", "486", "全部处理完"], ["已处理", "486"], ["送达回复", "171"], ["模型调用", "312", "失败 3 次"], ["网关内存", "612 MB", "峰值 840 MB"], ["堆内存", "418 MB"], ["最近事件", "128", "容量 500"], ["内存吃紧", "0 次"]]))}
        <div class="cols"><div>${sec("任务通道", `<div class="block"><table class="hosts ad-lanes"><thead><tr><th>通道</th><th>正在运行</th><th>排队</th><th>阻塞</th><th>占用</th></tr></thead><tbody>${LANES.map(([n, k, a, m, w, b]) => `<tr><td><b>${n}</b><small>${code(k)}</small></td><td>${a} / ${m}</td><td>${w ? `<span class="hot">${w}</span>` : `<span class="dim">0</span>`}</td><td>${b ? `<span class="hot">${safe(b)}</span>` : `<span class="dim">没有</span>`}</td><td><div class="meter ${a === m ? "hi" : ""}" style="--v:${a / m * 100}%"><i></i></div></td></tr>`).join("")}</tbody></table><p class="ad-note">4 个 worker，2 个池。</p></div>`)}</div>
        <div>${sec("模型调用失败", `<div class="block"><div class="item"><span class="grow"><b>Claude</b><small>3 次，都是读取用量超时</small></span><span class="ad-quiet num">最近 01:00</span></div></div>`)}</div></div>`
      : `<div class="ad-bar"><div class="ad-tools"><div class="ad-chips" role="group" aria-label="级别" data-lvs>${lvSeg()}</div><label class="find">${icon("search")}<input type="search" data-q value="${safe(V.q)}" placeholder="搜内容或来源" aria-label="过滤日志" autocomplete="off"></label></div>
        <div class="ad-auto"><span class="num" data-at>gateway.log，更新到 ${hms(V.sec)}</span><button type="button" class="btn sm" data-reload>刷新</button><label for="ad-auto">自动刷新</label>${sw("auto", V.auto, "自动刷新").replace("<input", '<input id="ad-auto"')}</div></div>
        <button type="button" class="btn sm pri ad-fresh" data-fresh hidden></button><div class="block ad-logs">${logList()}</div>`;
    return `${subbar("日志与诊断")}${tabs}${body}`;
  }, (el, id, again) => {
    el.addEventListener("click", e => { const b = e.target.closest("[data-pg]"); if (!b || b.disabled) return; PG[b.dataset.pg] = +b.dataset.to; again(); });
    const list = $(".ad-logs", el); if (!list) return;
    const fresh = $("[data-fresh]", el), draw = () => { list.innerHTML = logList(); };
    const flush = () => { LOGS.unshift(...V.held); LOGS.splice(200); V.held = []; fresh.hidden = true; };
    flush(); draw();
    $("[data-q]", el).addEventListener("input", e => { V.q = e.target.value.trim(); draw(); });
    $("[data-sw=auto]", el).addEventListener("change", e => { V.auto = e.target.checked; toast(V.auto ? "已打开自动刷新" : "已停止自动刷新"); });
    $("[data-lvs]", el).addEventListener("click", e => { const b = e.target.closest("[data-lv]"); if (!b) return; V.lv = b.dataset.lv; try { localStorage.setItem("hs-loglv", V.lv); } catch {} $$("[data-lv]", el).forEach(x => x.setAttribute("aria-pressed", x === b)); draw(); });
    $("[data-reload]", el)?.addEventListener("click", () => { flush(); draw(); toast("已刷新日志"); });
    fresh.addEventListener("click", () => { flush(); draw(); scrollTo({ top: 0 }); });
    // 往下翻着看时不插新行，先攒着
    every(el, 3000, () => {
      if (!V.auto || document.hidden) return;
      const [lv, src, msg] = STREAM[V.n++ % STREAM.length], l = L(hms(V.sec += 3), lv, src, msg);
      $("[data-at]", el).textContent = "更新到 " + hms(V.sec);
      const reading = scrollY > 200 || $("details[open]", list) || list.contains(document.activeElement);
      if (reading) { V.held.unshift(l); const n = V.held.filter(logHit).length; if (n) { fresh.textContent = `${n} 条新日志`; fresh.hidden = false; } }
      else { V.held.unshift(l); flush(); if (logHit(l)) { $(".ad-empty", list)?.remove(); list.insertAdjacentHTML("afterbegin", logRow(l)); while (list.children.length > 200) list.lastElementChild.remove(); } }
    });
  });

  // ================= 网关配置 =================
  const HOW = { now: "保存后马上生效", reload: "网关会重新载入这一项，不用重启", restart: "要重启网关才生效" };
  const THINK = { off: "关", minimal: "极少", low: "低", medium: "中", high: "高", xhigh: "很高" };
  const YES = { true: "开", false: "关" };
  const CFG = [
    { g: "回复", xs: [
      { p: "agents.defaults.thinkingDefault", n: "默认思考强度", d: "越高越慢，也越费额度", v: "low", o: { ...THINK, max: "最高", ultra: "极高", adaptive: "自适应" }, a: "reload" },
      { p: "agents.defaults.fastModeDefault", n: "默认快速模式", d: "回得更快，额度用得更多", v: "false", o: YES, a: "reload" },
      { p: "agents.defaults.silentReply.group", n: "群里可以不出声", d: "没必要接话时保持安静", v: "allow", o: { allow: "允许", disallow: "不允许" }, a: "reload" },
      { p: "agents.defaults.userTimezone", n: "时区", d: "影响她说的时间和定时任务", v: "Asia/Singapore", t: "tz", a: "reload" },
      { p: "agents.defaults.verboseDefault", n: "默认详细过程", d: "没设时跟网关默认走", v: "false", o: YES, a: "reload", isSet: false }] },
    { g: "群聊", xs: [
      { p: "messages.groupChat.historyLimit", n: "带入多少条历史", d: "条数越多越懂上下文，也越费额度", v: 40, t: "int", min: 0, max: 200, u: "条", a: "now" },
      { p: "messages.groupChat.visibleReplies", n: "回复方式", d: "自动回复，或只在她主动发消息时回", v: "automatic", o: { automatic: "自动回复", message_tool: "主动发送" }, a: "now" }] },
    { g: "心跳", xs: [
      { p: "agents.defaults.heartbeat.every", n: "间隔", d: "可以写 25m、1h 或 90s", v: "25m", t: "duration", a: "reload" },
      { p: "agents.defaults.heartbeat.timeoutSeconds", n: "单次最长", d: "超过就停下，等下一次", v: 120, t: "int", min: 10, max: 900, u: "秒", a: "reload" }] },
    { g: "网关", restart: 1, xs: [
      { p: "gateway.port", n: "监听端口", d: "控制台和渠道都连这个端口", v: 18789, t: "int", min: 1024, max: 65535, a: "restart" },
      { p: "gateway.bind", n: "谁能连进来", d: "仅本机最安全", v: "loopback", o: { loopback: "仅本机", lan: "局域网" }, a: "restart" }] },
  ];
  const READ = [
    { g: "模型", why: "到用量页改", go: "#/usage", xs: [["默认模型", "agents.defaults.model.primary", "GPT-6 Luna", "openai/gpt-6-luna"], ["备用模型", "agents.defaults.model.fallbacks", "MiMo、Claude Sonnet", "MiMo 在配置里写作 mimo/mimo-v3，用量页写作 xiaomi/mimo，是同一个模型"], ["看图模型", "agents.defaults.imageModel", "GPT-6 Luna", "openai/gpt-6-luna"]] },
    { g: "QQ 渠道", why: "改了会让 QQ 重连", xs: [["启用", "channels.qqbot.enabled", "开"], ["应用编号", "channels.qqbot.appId", 0], ["应用密钥", "channels.qqbot.clientSecret", 0], ["合并连续消息", "messages.inbound.debounceMs", "1.5 秒"]] },
    { g: "会话", why: "改了会拆散现有会话", xs: [["私聊怎么分", "session.dmScope", "每人一个会话"], ["多久没聊就重开", "session.reset.idleMinutes", "不自动重开"]] },
    { g: "安全", why: "在服务器上改", xs: [["访问令牌", "gateway.auth.token", 0], ["执行命令前", "tools.exec.ask", "不在授权里的都问我"], ["远程入口", "gateway.remote.url", "wss://gw.example.com/ws"]] },
  ];
  const ALL = CFG.flatMap(g => g.xs), STAGE = new Map();
  const show = (f, v) => f.isSet === false && v === f.v && !STAGE.has(f.p) ? `没设，用网关默认：${f.o ? f.o[v] : v}` : f.o ? f.o[v] : f.u ? `${v} ${f.u}` : String(v);
  const showVal = (f, v) => f.isSet === false && v === f.v && !STAGE.has(f.p) ? `<span class="ad-unset">没设</span><small>用网关默认：${safe(f.o ? f.o[v] : v)}</small>` : safe(show(f, v));
  const parseDur = s => {
    if (!/^\d+(s|m|h)$/.test(s)) return "请用 25m、1h、90s 这种格式";
    const m = /^(\d+)(s|m|h)$/.exec(s), n = +m[1], sec = m[2] === "h" ? n * 3600 : m[2] === "m" ? n * 60 : n;
    if (sec < 60 || sec > 86400) return "心跳间隔要在 1 分钟到 24 小时之间";
    return "";
  };
  function cfgSheet(el, f, again) {
    const cur = STAGE.has(f.p) ? STAGE.get(f.p) : f.v;
    const ctl = f.o ? `<fieldset class="ad-opts"><legend>改成</legend>${Object.entries(f.o).map(([k, t]) => `<label class="ad-opt"><input type="radio" name="v" value="${k}" ${k === String(cur) ? "checked autofocus" : ""}><span class="grow"><b>${t}</b>${k === String(f.v) ? "<small>现在用的</small>" : ""}</span></label>`).join("")}</fieldset>`
      : `<label class="ad-field"><span>改成${f.u ? `（${f.u}）` : ""}</span><input name="v" ${f.t === "int" ? `type="number" inputmode="numeric" min="${f.min}" max="${f.max}"` : 'list="ad-tz" spellcheck="false"'} value="${safe(cur)}" autofocus><small>${f.t === "int" ? `${f.min} 到 ${f.max}，现在是 ${show(f, f.v)}` : `现在是 ${f.v}`}</small></label><datalist id="ad-tz">${["Asia/Singapore", "Asia/Shanghai", "Asia/Tokyo", "America/Los_Angeles", "UTC"].map(z => `<option value="${z}">`).join("")}</datalist>`;
    sheet(el, { title: f.n, body: `<p>${f.d}。</p><p>${code(f.p)}</p>${ctl}<p class="ad-err" role="alert" hidden></p>${f.a === "restart" ? `<div class="ad-stop">${icon("lock")}<span>${HOW.restart}，控制台不会保存。改好后可以复制改动，到服务器上处理。</span></div>` : `<p class="ad-note">${HOW[f.a]}。先记下后还要保存。</p>`}`, foot: `<button type="button" class="btn" data-no>取消</button><button class="btn pri">先记下</button>` }, (d, close) => {
      $("form", d).addEventListener("submit", e => {
        let v = e.target.elements.v.value.trim(), bad = "";
        if (f.t === "int") { if (!/^\d+$/.test(v) || +v < f.min || +v > f.max) bad = `要填 ${f.min} 到 ${f.max} 之间的整数`; else v = +v; }
        if (f.t === "tz") try { new Intl.DateTimeFormat("en", { timeZone: v }); } catch { bad = "没有这个时区，例如 Asia/Singapore"; }
        if (f.t === "duration") bad = parseDur(v);
        const err = $("[role=alert]", d); if (bad) { err.textContent = bad; err.hidden = false; return; }
        if (v === f.v) STAGE.delete(f.p); else STAGE.set(f.p, v);
        close(); again();
      });
    });
  }
  function cfgDiff(el, again) {
    const xs = ALL.filter(f => STAGE.has(f.p)), can = xs.filter(f => f.a !== "restart"), cannot = xs.filter(f => f.a === "restart"), at = revNow(), quiet = quietOn();
    const li = f => `<li><b>${f.n}</b>${code(f.p)}<del>${safe(show(f, f.v))}</del><ins>${safe(show(f, STAGE.get(f.p)))}</ins><small>${HOW[f.a]}</small></li>`;
    sheet(el, { title: can.length ? "确认改动" : "这些改动不会保存", body: `${can.length ? DIFF(can.map(li)) : ""}${cannot.length ? `<div class="ad-stop">${icon("lock")}<span>下面 ${cannot.length} 项要重启网关才生效，控制台不会保存。复制改动，到服务器上处理。</span></div>${DIFF(cannot.map(li))}` : ""}${quiet && can.length ? `<div class="ad-stop">${icon("sleep")}<span>现在是静默时段，现在不能保存。过了 ${QUIET.to} 再来。</span></div>` : ""}`,
      foot: `<button type="button" class="btn" data-no>取消</button>${cannot.length ? `<button type="button" class="btn ${can.length ? "" : "pri"}" data-copy>复制改动</button>` : ""}${can.length ? `<button class="btn pri" ${quiet ? "disabled" : ""}>保存 ${can.length} 项</button>` : ""}` }, (d, close) => {
      $("[data-copy]", d)?.addEventListener("click", async () => {
        const text = cannot.map(f => `${f.p}: ${f.v} -> ${STAGE.get(f.p)}`).join("\n");
        try { await navigator.clipboard.writeText(text); close(); toast("已复制"); } catch { close(); toast("没能复制，浏览器不允许访问剪贴板"); }
      });
      d.addEventListener("submit", async () => {
        if (!can.length || quietOn()) return;
        if (revNow() !== at) { close(); await staleAsk(el); return; }
        can.forEach(f => { f.v = STAGE.get(f.p); if (f.isSet === false) f.isSet = true; STAGE.delete(f.p); }); bumpRev(); close(); toast(`已保存 ${can.length} 项`); again();
      });
    });
  }
  page("config", () => {
    const row = f => { const on = STAGE.has(f.p); return `<button type="button" class="item ${on ? "ad-touched" : ""}" data-cfg="${f.p}" data-k="${f.p}" data-s="${safe(f.n + f.p + f.d + show(f, f.v))}"><span><b class="ad-cfg-n">${f.n}</b><small>${f.d}</small>${code(f.p)}</span><span class="ad-val num">${on ? `<s>${safe(show(f, f.v))}</s>${safe(show(f, STAGE.get(f.p)))}` : showVal(f, f.v)}</span>${icon("chev")}</button>`; };
    const fixed = (g, x) => { const [n, p, v, note] = x; const val = note ? `<span class="ad-human">${safe(v)}</span>` : (v ? safe(v) : `<span aria-label="已设置，内容不显示">••••••••</span>`); return g.go ? `<a class="item" href="${g.go}" data-s="${safe(n + p + (v || "") + (note || ""))}"><span><b class="ad-cfg-n">${n}</b>${note ? `<small>${safe(note)}</small>` : ""}${code(p)}</span><span class="ad-val">${val}</span>${icon("chev")}</a>` : `<div class="item" data-s="${safe(n + p + (v || ""))}"><span><b class="ad-cfg-n">${n}</b>${code(p)}</span><span class="ad-val">${v ? safe(v) : `<span aria-label="已设置，内容不显示">••••••••</span>`}</span></div>`; };
    const tree = { agents: { defaults: { thinkingDefault: "low", model: { primary: "openai/gpt-6-luna" } } }, messages: { groupChat: { historyLimit: 40 } }, gateway: { port: 18789, auth: { token: "已隐藏" } }, channels: { qqbot: { enabled: true, clientSecret: "已隐藏" } } };
    const branch = (k, v, open) => v && typeof v === "object" ? `<details ${open ? "open" : ""}><summary>${safe(k)} <span class="dim">${Array.isArray(v) ? v.length + " 项" : Object.keys(v).length + " 项"}</span></summary>${Object.entries(v).map(([a, b]) => branch(a, b, false)).join("")}</details>` : `<div class="item"><span class="grow"><b>${safe(k)}</b></span><span class="ad-val">${safe(String(v))}</span></div>`;
    return `${subbar("网关配置")}${quietBar()}${find("搜索配置", "搜名字、字段或当前值")}${none}<div class="cols ad-cfg"><div>${CFG.map(g => sec(g.g, `<div class="block">${g.xs.map(row).join("")}</div>`, g.restart ? `<span class="dim">要重启，控制台不保存</span>` : "")).join("")}</div>
      <div>${READ.map(g => sec(g.g, `<div class="block">${g.xs.map(x => fixed(g, x)).join("")}</div>`, g.go ? `<a href="${g.go}">去用量页</a>` : `<span class="dim">只读，${g.why}</span>`)).join("")}
      ${sec("完整配置", `<div class="block ad-tree"><p class="ad-note">只读。密钥已经藏好。文件在 /srv/hosino/.openclaw/openclaw.json。</p>${Object.entries(tree).map(([k, v], i) => branch(k, v, i === 0)).join("")}</div>`)}</div></div>
      ${STAGE.size ? `<div class="ad-save"><span>还要保存，改了 ${STAGE.size} 项</span><button type="button" class="btn" data-reset>撤销</button><button type="button" class="btn pri" data-diff data-k="diff">看差异</button></div>` : ""}`;
  }, (el, id, again) => {
    wireFind(el);
    const redo = () => { const q = $("[data-find]", el).value; again(); if (q) { const i = $(".main [data-find]"); i.value = q; i.dispatchEvent(new Event("input", { bubbles: true })); } };
    el.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.cfg) return cfgSheet(el, ALL.find(f => f.p === b.dataset.cfg), redo);
      if ("diff" in b.dataset) return cfgDiff(el, redo);
      if ("reset" in b.dataset) { STAGE.clear(); redo(); }
    });
  });
})();

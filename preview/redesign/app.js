// 星野控制台：界面数据写在页面里，不连接后端。
(() => {
  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const safe = v => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const icon = n => `<span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" stroke-width="1.8">${ICONS[n]}</svg></span>`;

  // 左点 = 网关，右点 = QQ
  const live = { gw: true, qq: true };
  const cat = (s = live) => `<canvas class="hs-face" width="48" height="48" role="img" aria-label="星野，网关${s.gw ? "在线" : "离线"}，QQ ${s.qq ? "在线" : "离线"}" data-gw="${s.gw ? 1 : 0}" data-qq="${s.qq ? 1 : 0}"></canvas>`;

  const SESS = [
    { id: "owner", n: "主人私聊", dm: 1, sub: "私聊，gpt-6-luna", t: "00:58", run: 1 },
    { id: "moyu", n: "摸鱼小分队", sub: "群聊，gpt-6-luna", t: "00:41", un: 3 },
    { id: "fe", n: "前端互助群", sub: "群聊，gpt-6-luna", t: "昨天 23:20" },
    { id: "game", n: "周末开黑", sub: "群聊，MiMo", t: "昨天 21:07" },
    { id: "main", n: "控制台主会话", dm: 1, sub: "仅控制台，gpt-6-luna", t: "12月22日" },
  ];
  const row = (s, cur) => `<a class="item" href="#/sessions/${s.id}" ${cur === s.id ? 'aria-current="true"' : ""}>
      <span class="av ${s.dm ? "dm" : ""}">${s.n[0]}</span>
      <span class="grow"><b class="cut">${s.n}</b><small class="cut">${s.sub}</small></span>
      <span class="when num">${s.t}${s.run ? '<span class="tag run">正在回复</span>' : s.un ? `<span class="tag">${s.un} 条未读</span>` : ""}</span></a>`;

  const QUOTA = [
    { n: "ChatGPT 订阅", left: "剩 38%", v: 62, d: "5 小时窗口，02:15 重置" },
    { n: "Claude", left: "剩 12%", v: 88, c: "hi", d: "本周窗口，周日 08:00 重置" },
    { n: "MiMo Token Plan", left: "剩 71%", v: 29, d: "本月，1 月 1 日重置" },
  ];
  const quota = () => `<div class="block quota">${QUOTA.map(q => `<div class="q"><div class="q-top"><b>${q.n}</b><span class="left num">${q.left}</span></div>
      <div class="meter ${q.c || ""}" style="--v:${q.v}%"><i></i></div><small>${q.d}</small></div>`).join("")}</div>`;

  // 机器：平时一行，点开看全部读数
  const opened = new Set();
  const fold = (k, sum, body) => `<details class="fold" data-fold="${k}" ${opened.has(k) ? "open" : ""}><summary>${sum}</summary><div class="fold-in">${body}</div></details>`;
  const HOSTS = [
    { k: "la", n: "洛杉矶", up: "开机 41 天", cpu: 18, mem: ["2.6 GB", "共 4 GB"], disk: [86, "剩 5.6 GB"], d: [
      ["CPU", "18%", 18, "负载 0.42、0.51、0.48"], ["内存", "2.6 / 4 GB", 65, "剩 1.4 GB"], ["系统盘", "34.4 / 40 GB", 86, "文件数用了 21%"], ["Swap", "0.3 / 2 GB", 15, "剩 1.7 GB"], ["/tmp 内存盘", "0.1 / 2 GB", 5, "文件数用了 1%"]] },
    { k: "bj", n: "北京", up: "开机 12 天", cpu: 4, mem: ["0.9 GB", "共 2 GB"], disk: [41, "剩 23 GB"], d: [
      ["CPU", "4%", 4, "负载 0.05、0.07、0.06"], ["内存", "0.9 / 2 GB", 45, "剩 1.1 GB"], ["系统盘", "16 / 39 GB", 41, "文件数用了 18%"], ["Swap", "未启用", null, ""], ["/tmp 内存盘", "0.1 / 1 GB", 10, "文件数用了 1%"]] },
  ];
  const tone = v => v > 90 ? "max" : v > 75 ? "hi" : "";
  const hosts = () => `<div class="block mach"><div class="mach-row head" aria-hidden="true"><span>主机</span><span>CPU</span><span>内存</span><span>磁盘</span><span></span></div>${HOSTS.map(h => fold("host-" + h.k,
    `<span class="mach-row num"><span><b>${h.n}</b><small>${h.up}</small></span><span>${h.cpu}%</span><span>${h.mem[0]}<small>${h.mem[1]}</small></span><span><span class="${h.disk[0] > 75 ? "hot" : ""}">${h.disk[0]}%</span><small>${h.disk[1]}</small></span>${icon("chev")}</span>`,
    `<div class="reads">${h.d.map(([n, v, p, s]) => `<div><div class="q-top"><b>${n}</b><span class="num">${v}</span></div>${p == null ? "" : `<div class="meter ${tone(p)}" style="--v:${p}%"><i></i></div>`}<small class="num">${s}</small></div>`).join("")}</div>`)).join("")}</div>`;

  // 线路：每格 15 分钟，共 96 格；简略图把两格并成一格
  const LINKS = [
    { k: "b2l", n: "北京到洛杉矶", now: 168, mid: 166, p95: 184, seed: 1, bad: { 35: 8, 36: 6 }, inc: "昨天 09:52 起连续 14 次没连上，10:06 恢复，共 14 分钟" },
    { k: "l2b", n: "洛杉矶到北京", now: null, mid: 169, p95: 188, seed: 3, bad: { 94: 1, 95: 1 }, inc: "今天 01:02 探测超时，和渠道页探测状态一致" },
  ];
  LINKS.forEach(l => {
    const noise = i => { const x = Math.sin(i * 127.1 + l.seed * 311.7) * 43758.5453; return x - Math.floor(x); };
    l.ms = Array.from({ length: 96 }, (_, i) => Math.round(l.mid + 4 + 78 * noise(i) ** 3)); l.top = Math.max(...l.ms);
    l.fail = Object.values(l.bad).reduce((a, b) => a + b, 0);
  });
  const clock = i => { const m = 60 + i * 15; return `${m >= 1440 ? "今天" : "昨天"} ${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
  const slot = (l, i) => `${clock(i)} 到 ${clock(i + 1).slice(3)}，${l.bad[i] ? `${l.bad[i]} 次没连上，` : ""}${l.now == null && i >= 94 ? "探测超时" : `最高 ${l.ms[i]} ms`}`;
  const latTone = (l, i) => l.bad[i] ? "x" : "";
  const brief = l => Array.from({ length: 48 }, (_, i) => {
    const a = i * 2, b = a + 1, fail = l.bad[a] || l.bad[b], ms = Math.max(l.ms[a], l.ms[b]);
    return fail ? '<i class="x"></i>' : `<i style="--h:${Math.round(100 * ms / l.top)}%"></i>`;
  }).join("");
  const axis = '<div class="axis num"><span>昨天 01:00</span><span>现在</span></div>';
  const links = () => `<div class="block">${LINKS.map((l, n) => fold("link-" + l.k,
    `<span class="link-top"><b>${l.n}</b><span class="num">${l.now == null ? "超时" : l.now + " ms"}</span>${icon("chev")}</span><div class="brief"><div class="strip" role="img" aria-label="过去 24 小时有 ${l.fail} 次没连上">${brief(l)}</div>${n === LINKS.length - 1 ? axis : ""}</div>`,
    `<dl class="nums num"><div><dt>中位延迟</dt><dd>${l.now == null ? "—" : l.mid + " ms"}</dd></div><div><dt>95% 低于</dt><dd>${l.now == null ? "—" : l.p95 + " ms"}</dd></div><div><dt>没连上</dt><dd>过去 24 小时 ${l.fail} / 1440 次</dd></div></dl>
     <div class="strip tall" data-scrub="${n}" tabindex="0" role="slider" aria-label="${l.n}，按时间查看延迟" aria-valuemin="0" aria-valuemax="95" aria-valuenow="95" aria-valuetext="${slot(l, 95)}">${l.ms.map((v, i) => `<i class="${latTone(l, i)}${i === 95 ? " on" : ""}" style="--h:${Math.round(100 * v / l.top)}%"></i>`).join("")}</div>${axis}
     <p class="pick num">${slot(l, 95)}</p>${l.inc ? `<p class="inc num">${l.inc}</p>` : ""}`)).join("")}</div>`;
  const pick = (el, i) => {
    const l = LINKS[el.dataset.scrub]; i = Math.max(0, Math.min(95, i));
    $(".on", el)?.classList.remove("on"); el.children[i].classList.add("on");
    el.setAttribute("aria-valuenow", i); el.setAttribute("aria-valuetext", slot(l, i));
    $(".pick", el.parentElement).textContent = slot(l, i);
  };
  const bar = (title, more = "") => `<div class="bar"><h1>${title}</h1>${more}<button class="ib" data-search aria-label="搜索">${icon("search")}</button><button class="ib" data-theme-btn aria-label="切换深浅色">${icon(root.dataset.theme === "dark" ? "sun" : "moon")}</button></div>`;

  const P = {
    overview() {
      const ok = live.gw && live.qq;
      const head = ok ? "网关和 QQ 都在线" : !live.gw ? "网关连不上" : "QQ 掉线了";
      const sub = ok ? "已连续运行 6 天 4 小时" : !live.gw ? "00:52 断开，控制台正在重连" : "00:52 断开，网关仍在运行";
      return `<div class="bar" style="justify-content:flex-end;margin-bottom:0"><button class="ib" data-search aria-label="搜索">${icon("search")}</button><button class="ib" data-theme-btn aria-label="切换深浅色">${icon(root.dataset.theme === "dark" ? "sun" : "moon")}</button></div>
      <div class="state"><button data-cat aria-label="切换网关和 QQ 状态">${cat()}</button><div><h1>${head}</h1><p>${sub}</p>
        <div class="eyes-key"><span class="${live.gw ? "" : "off"}" style="--c:var(--eye-l)"><i></i>网关${live.gw ? "" : "离线"}</span><span class="${live.qq ? "" : "off"}" style="--c:var(--eye-r)"><i></i>QQ${live.qq ? "" : " 离线"}</span></div></div></div>
      <section class="sec"><header><h2>等你处理</h2></header><div class="block todo">
        <div class="item">${icon("shield")}<span class="grow"><b>星野想执行命令</b><small>主人私聊，稍后到期</small></span><a class="btn sm" href="#/access">查看</a></div>
        <div class="item">${icon("shield")}<span class="grow"><b>星野想删旧日志</b><small>定时任务「清理旧日志」，稍后到期，会删除文件</small></span><a class="btn sm" href="#/access">查看</a></div>
        <div class="item">${icon("model")}<span class="grow"><b>Claude 本周额度剩 12%</b><small>周日 08:00 重置</small></span><a class="btn sm" href="#/usage">用量</a></div></div></section>
      <section class="sec"><header><h2>机器</h2><small class="num">${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(Date.now() - 60000))} 采样</small></header>${hosts()}</section>
      <div class="cols"><div>
        <section class="sec"><header><h2>最近会话</h2><a href="#/sessions">全部 23 个</a></header><div class="block rows">${SESS.slice(0, 4).map(s => row(s)).join("")}</div></section>
      </div><div>
        <section class="sec"><header><h2>延迟状态</h2><a href="#/links">渠道与线路</a></header>${links()}</section>
      </div></div>`;
    },

    sessions(id) {
      const s = SESS.find(x => x.id === id);
      const list = `<div class="list">${bar("会话", `<button class="ib" aria-label="新建会话">${icon("plus")}</button>`)}
        <label class="find">${icon("search")}<input placeholder="搜名字或聊天内容" aria-label="搜索会话"></label>
        <section class="sec"><header><h2>置顶</h2></header><div class="block rows">${row(SESS[0], id)}</div></section>
        <section class="sec"><header><h2>群聊</h2></header><div class="block rows">${SESS.slice(1, 4).map(x => row(x, id)).join("")}</div></section>
        <section class="sec"><header><h2>其他</h2></header><div class="block rows">${row(SESS[4], id)}</div></section></div>`;
      if (!s) return `<div class="split">${list}<div class="none">从左边选一个会话</div></div>`;
      return `<div class="split">${list}<div class="chat">
        <div class="bar"><a class="ib back" href="#/sessions" aria-label="返回">${icon("back")}</a><h1 class="cut">${s.n}<small class="cut">${s.sub}，思考：低</small></h1><button class="ib" aria-label="模型和思考">${icon("tune")}</button><button class="ib" aria-label="会话菜单">${icon("more")}</button></div>
        <div class="msgs"><span class="day">今天</span>
          <div class="m"><div class="who">阿澈</div><div class="bub">星野，周六开黑几点来着？我忘了</div></div>
          <div class="m bot">${cat({ gw: 1, qq: 1 })}<div><details class="tools"><summary>${icon("chev")}查了 2 处，用时 1.8 秒</summary><ol><li><code>memory_search</code><span class="num dim">0.6 秒</span></li><li><code>cron_list</code><span class="num dim">1.2 秒</span></li></ol></details>
            <p>周六晚上八点半，上次是你自己定的。</p><p>到场的有这几个：</p><ul><li>阿澈，也就是你</li><li>小满，会晚到十分钟</li><li>北北，说要带新人</li></ul>
            <div class="foot num"><span class="sent">已发到 QQ</span><span>gpt-6-luna</span><span>00:39</span></div></div></div>
          <div class="m"><div class="who">小满</div><div class="bub">我尽量不迟到</div></div>
          <div class="m me"><div class="who">管理员</div><div class="bub">到点提醒一下大家</div></div>
          <div class="m bot">${cat({ gw: 1, qq: 1 })}<div><p>记下了，周六 20:15 我在群里喊一声。</p><div class="foot num"><span class="sent">已发到 QQ</span><span>gpt-6-luna</span><span>00:41</span></div></div></div>
        </div>
        <form class="comp" data-dest="self"><textarea rows="1" placeholder="给星野发消息" aria-label="消息"></textarea><div class="note">会直接以星野的身份发到「${s.n}」，发出后无法撤回。</div>
          <div class="row"><div class="dest" role="group" aria-label="发到哪里"><button type="button" data-d="self" aria-pressed="true">控制台</button><button type="button" data-d="qq" aria-pressed="false">同步 QQ</button><button type="button" data-d="as" aria-pressed="false">以她发言</button></div>
          <button type="button" class="ib" aria-label="添加附件">${icon("clip")}</button><button class="ib go" aria-label="发送">${icon("send")}</button></div></form>
      </div></div>`;
    },

    hoshino() {
      const r = (k, i, b, d) => `<a class="item" href="#/${k}">${icon(i)}<span class="grow"><b>${b}</b><small class="cut">${d}</small></span><span class="dim">${icon("chev")}</span></a>`;
      const world = (k, cls, i, b, d) => `<a class="hs-world ${cls}" href="#/${k}">${icon(i)}<span><b>${b}</b><small>${d}</small></span>${icon("chev")}</a>`;
      return `<div class="hs-home">
        <div class="hs-hero">
          <canvas class="hs-room" width="384" height="176" aria-label="星野的小窝"></canvas>
          <div class="hs-hero-copy">
            <canvas class="hs-face hs-face-lg" width="48" height="48" aria-hidden="true"></canvas>
            <div>
              <h1>星野のねこ</h1>
              <p>今天有人来陪她聊过</p>
              <small>14 个人聊过，记仇本 3 条</small>
            </div>
          </div>
        </div>
        <div class="hs-quick">
          <a class="btn pri" href="#/phone">${icon("voice")}打电话</a>
          <a class="btn" href="#/selfie">${icon("image")}拍自拍</a>
        </div>
        <div class="hs-worlds">
          ${world("nook", "nook", "paw", "星野の小窝", "第 37 天")}
          ${world("sky", "sky", "sparkle", "记忆星空", "最近 30 条")}
          ${world("album", "album", "image", "私人相册", "28 张照片")}
          ${world("opinions", "mind", "heart", "独立观点", "关着，先不引用")}
        </div>
        <section class="sec"><header><h2>她的设置</h2></header><div class="block" style="--inset:46px">${r("persona", "people", "性格", "说话方式、记性、情绪、主动开口")}${r("voice", "voice", "语音", "什么时候发语音，用什么声音")}${r("stickers", "smile", "表情", "表情库、生成、发送频率")}${r("memory", "brain", "记忆", "可翻看 86 条；长期库共 412 条")}${r("groups", "group", "群", "群报和互动统计")}</div></section>
      </div>`;
    },

    usage() {
      const days = [["五", 46], ["六", 72], ["日", 88], ["一", 51], ["二", 39], ["三", 64], ["今天", 22]];
      return `${bar("用量")}<div class="sum"><div><strong class="num">$41.80</strong><span>近 30 天，按 API 价估算</span></div></div>
        <div class="cols"><div><section class="sec"><header><h2>剩余额度</h2></header>${quota()}</section></div>
        <div><section class="sec"><header><h2>最近 7 天</h2></header><div class="block"><div class="days">${days.map(([d, v], i) => `<div class="${i === 6 ? "on" : ""}"><i style="--h:${v}%"></i>${d}</div>`).join("")}</div><div class="cap num">今天 $0.62，最高是周日 $2.48</div></div></section></div></div>`;
    },

    more() {
      const r = (k, i, b, d) => `<a class="item" href="#/${k}">${icon(i)}<span class="grow"><b>${b}</b><small class="cut">${d}</small></span><span class="dim">${icon("chev")}</span></a>`;
      return `${bar("更多")}<div class="block" style="--inset:46px">${r("usage", "model", "用量", "额度、模型、估价、凭据")}${r("cli", "term", "原生 CLI", "直接调用服务器上的命令行工具")}${r("abilities", "plug", "能力与任务", "插件、技能、工具、定时任务")}${r("links", "channel", "渠道与线路", "QQ 连接、双向线路")}${r("access", "shield", "权限", "审批、配对、白名单、密钥")}${r("logs", "logs", "日志与诊断", "运行日志、审计记录")}${r("config", "gear", "网关配置", "只读查看，按项修改")}</div>
        <section class="sec"><div class="block" style="--inset:46px"><button class="item" data-theme-btn>${icon("moon")}<span class="grow"><b>切换深浅色</b></span></button><button class="item" data-logout>${icon("out")}<span class="grow"><b>退出登录</b></span></button></div></section>`;
    },
  };

  const TABS = [["overview", "概览", "home"], ["sessions", "会话", "chat"], ["hoshino", "星野", "paw"], ["usage", "用量", "model"], ["more", "更多", "more"]];
  const SIDE = [
    ["", [["overview", "概览", "home"], ["sessions", "会话", "chat"], ["usage", "用量", "model"]]],
    ["星野", [["hoshino", "电话、自拍、小窝", "paw"], ["persona", "性格", "people"], ["voice", "语音", "voice"], ["stickers", "表情", "smile"], ["memory", "记忆", "brain"], ["groups", "群", "group"]]],
    ["后台", [["cli", "原生 CLI", "term"], ["abilities", "能力与任务", "plug"], ["links", "渠道与线路", "channel"], ["access", "权限", "shield"], ["logs", "日志与诊断", "logs"], ["config", "网关配置", "gear"]]],
  ];
  // 二级页面在手机底栏和桌面侧栏里归到哪一项
  const PARENT = { persona: "hoshino", voice: "hoshino", stickers: "hoshino", memory: "hoshino", groups: "hoshino", behavior: "hoshino", phone: "hoshino", selfie: "hoshino", album: "hoshino", nook: "hoshino", sky: "hoshino", opinions: "hoshino", cli: "more", abilities: "more", links: "more", access: "more", logs: "more", config: "more" };
  const link = (on, [k, t, i]) => `<a href="#/${k}" ${on ? 'aria-current="page"' : ""}>${icon(i)}<span>${t}</span></a>`;
  const sideKeys = new Set(SIDE.flatMap(([, xs]) => xs.map(x => x[0])));

  function draw() {
    $(".main")?._releaseNook?.();
    document.querySelectorAll("dialog.cr-dlg").forEach(d => { if (d.open) d.close(); d.remove(); });
    if (HS.authed && !HS.authed()) { HS.login?.(); HS.paintNookArt?.(); return; }
    const [, name = "overview", id = ""] = location.hash.split("/");
    const cur = P[name] ? name : "overview";
    const sideCur = sideKeys.has(cur) ? cur : PARENT[cur], tabCur = PARENT[cur] || cur;
    $("#app").innerHTML = `<aside class="side"><div class="brand">${cat()}星野控制台</div>${SIDE.map(([g, xs]) => (g ? `<h3>${g}</h3>` : "") + `<nav>${xs.map(x => link(x[0] === sideCur, x)).join("")}</nav>`).join("")}<div class="end"><button data-search>${icon("search")}搜索</button><button data-theme-btn>${icon(root.dataset.theme === "dark" ? "sun" : "moon")}切换深浅色</button><button data-logout>${icon("out")}退出登录</button></div></aside>
      <main class="main">${P[cur](id)}</main><nav class="tabs">${TABS.map(x => link(x[0] === tabCur, x)).join("")}</nav>`;
    mounts[cur]?.($(".main"), id);
    HS.paintNookArt?.();
    HS.paintCall?.();
    const m = $(".msgs"); if (m) m.scrollTop = m.scrollHeight; else scrollTo(0, 0);
  }

  // 子页顶栏：手机上带返回，桌面靠侧栏
  const subbar = (title, back = "more", more = "") => `<div class="bar sub"><a class="ib back" href="#/${back}" aria-label="返回">${icon("back")}</a><h1>${title}</h1>${more}</div>`;
  // 其他页面文件用 HS.page(路由名, 渲染函数, 可选的挂载函数) 注册
  const mounts = {};
  window.HS = { $, safe, icon, cat, bar, subbar, live, fold, opened, hosts, links, quota, QUOTA, PARENT, redraw: () => draw(), page: (name, render, mount) => { P[name] = render; if (mount) mounts[name] = mount; } };

  document.addEventListener("click", e => {
    if (e.target.closest("[data-theme-btn]")) { root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark"; try { localStorage.setItem("hs-theme", root.dataset.theme); } catch {} draw(); return; }
    if (e.target.closest("[data-cat]")) { // 正常 → QQ 掉线 → 网关掉线
      if (live.gw && live.qq) live.qq = false; else if (live.gw) { live.gw = false; } else { live.gw = live.qq = true; }
      draw(); return;
    }
    const d = e.target.closest("[data-d]");
    if (d) { const f = d.closest("form"); f.dataset.dest = d.dataset.d; f.querySelectorAll("[data-d]").forEach(b => b.setAttribute("aria-pressed", b === d)); }
  });
  document.addEventListener("toggle", e => { const k = e.target.dataset?.fold; if (k) opened[e.target.open ? "add" : "delete"](k); }, true);
  const scrub = e => {
    const el = e.target.closest?.("[data-scrub]"); if (!el) return;
    const r = el.getBoundingClientRect(); pick(el, Math.floor((e.clientX - r.left) / r.width * 96));
  };
  document.addEventListener("pointerdown", scrub); document.addEventListener("pointermove", scrub);
  document.addEventListener("keydown", e => {
    const el = e.target.closest?.("[data-scrub]"), by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (el && by) { e.preventDefault(); pick(el, +el.getAttribute("aria-valuenow") + by); }
  });
  document.addEventListener("submit", e => {
    if (e.target.matches(".comp[data-dest]")) e.preventDefault();
  });
  root.dataset.theme = new URLSearchParams(location.search).get("theme") || (() => { try { return localStorage.getItem("hs-theme"); } catch { return ""; } })() || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  addEventListener("hashchange", draw); addEventListener("DOMContentLoaded", draw);
})();

# Keyline 图标与密度整理 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 hosino-console 主要可见页的图标换成 Keyline rounded stroke，并收齐卡片/列表/导航密度，保持温暖手机优先气质。

**Architecture:** 继续用 `public/icons.js` 的语义键与 `ic()` / `fileIcon()`；用脚本从 Iconify `keyline-icons` 拉取 rounded stroke SVG，抽出内部 markup 写入 `ICONS`（vendoring，无 CDN）。`icons.css` / `app.css` 用 CSS 变量统一间距与图标尺寸；`app.js` 模板尽量不改。单独开功能分支提 PR，不合并不部署。

**Tech Stack:** 纯静态 HTML/CSS/JS（ESM）、Node test runner、已登录 `gh`/`git`、Keyline Icons（MIT，经 Iconify 拉取 stroke SVG）。

## Global Constraints

- 气质：温暖、手机优先（约 390 宽）；不往冷静桌面面板靠。
- 覆盖：导航、概览、会话列表、会话聊天顶栏/输入条、更多页及主要入口列表。
- 画法：Keyline rounded stroke；选中可读性优先靠现有 `accent-soft` 行/tab 背景；Keyline 无 `.hs-fill` 闭合区时不伪造填色 path。
- 无构建、无运行时 CDN；SVG 必须进仓库。
- 品牌 `public/icon.svg` 与 PWA 图标不动（`tests/icons.test.mjs` 中 `BRAND_SHA` 必须仍通过）。
- 输入 ≥16px；触控热区 ≥44px；敏感文案规则不变。
- 与 PR #5（概览进度条）分 PR；本分支从最新 `origin/main` 拉出；不 merge、不部署、不碰网关/`~/.openclaw`。
- 设计依据：`docs/superpowers/specs/2026-12-08-keyline-ui-polish-design.md`。

## File map

| 文件 | 职责 |
| --- | --- |
| `scripts/fetch-keyline-icons.mjs` | 按映射表拉 SVG，写出 `public/icons.keyline.json` |
| `public/icons.js` | 语义 `ICONS` 换成 Keyline；`ICON_STROKE=2`；MIT 头注释；保留 API |
| `public/icons.css` | 图标尺寸与选中兜底 |
| `public/app.css` | 间距阶梯与卡片/列表/顶底栏密度 |
| `public/index.html` / `public/app.js` 等 | cache-bust |
| `tests/icons.test.mjs` | `stroke-width` 期望改为 2 |

### 语义 → Keyline 映射

| 语义键 | Keyline 名 |
| --- | --- |
| home | home |
| chat | message |
| term | terminal |
| model | cpu |
| logs | list |
| more | more-horizontal |
| people | users |
| group | group |
| smile | face-smile |
| voice | mic |
| brain | brain |
| plug | plug |
| gear | settings |
| clock | clock |
| channel | radio |
| shield | shield |
| wrench | wrench |
| file | file |
| pulse | activity |
| digest | notebook |
| book | book |
| bolt | zap |
| flame | flame |
| back | arrow-left |
| chev | chevron-right |
| up | chevron-up |
| plus | plus |
| search | search |
| sun | sun |
| moon | moon |
| out | log-out |
| trash | delete |
| refresh | refresh-cw |
| tune | sliders-horizontal |
| send | send |
| play | play |
| stop | square |
| pencil | pen-line |
| download | download |
| clip | paperclip |
| image | image |
| quote | quote |
| pin | pin |
| check | check |
| close | x |
| checkCircle | circle-check |
| closeCircle | circle-x |
| warn | triangle-alert |
| lock | lock |
| ban | ban |
| bell | bell |
| sleep | moon-star |
| paw | paw-print |
| sparkle | sparkles |
| sad | face-frown |
| heart | heart |
| user | user |
| statusOn | circle-check |
| statusOff | circle |
| statusWait | loader-circle |
| filePdf | file-text |
| fileZip | archive |
| fileAudio | file-audio |
| fileVideo | file-video |
| fileDoc | file-text |
| fileSheet | file-spreadsheet |
| fileText | file-text |
| fileImage | file-image |

拉取 URL：`https://api.iconify.design/keyline-icons/{name}.svg`（只要 base stroke）。

---

### Task 1: 拉取脚本与中间 JSON

**Files:**
- Create: `scripts/fetch-keyline-icons.mjs`
- Create: `public/icons.keyline.json`
- Test: `node scripts/fetch-keyline-icons.mjs`

**Interfaces:**
- Consumes: 上表映射
- Produces: `{ "home": { "keyline": "home", "body": "<path.../>" }, ... }`；`body` 为去掉外层 `<svg>` 且去掉 path 上 `stroke-width` 的内部节点

- [ ] **Step 1: 写入拉取脚本** `scripts/fetch-keyline-icons.mjs`

脚本须：硬编码完整 MAP；对每个 name `fetch` Iconify SVG；HTTP 非 200 则 `throw`；用正则取 `<svg>...</svg>` 内部；去掉 `stroke-width`/`width`/`height` 属性；`writeFileSync` 到 `public/icons.keyline.json`；打印写入数量。

- [ ] **Step 2: 运行脚本**

Run: `node scripts/fetch-keyline-icons.mjs`  
Expected: 退出码 0，打印 wrote N icons（N=映射键数）；任一 404 失败。

- [ ] **Step 3: 抽查 JSON**

Run: `node -e 'const j=require("./public/icons.keyline.json"); console.log(Object.keys(j).length, j.home.body.slice(0,80))'`  
Expected: 键数正确；`home.body` 含 path。

- [ ] **Step 4: Commit**

```bash
git add scripts/fetch-keyline-icons.mjs public/icons.keyline.json
git commit -m "chore: vendor Keyline stroke paths as icons.keyline.json"
```

---

### Task 2: 打进 icons.js 并改测试

**Files:**
- Modify: `public/icons.js`
- Modify: `tests/icons.test.mjs`
- Test: `tests/icons.test.mjs`

**Interfaces:**
- Consumes: `icons.keyline.json`
- Produces: `ICON_STROKE = 2`；`ICONS` 为 Keyline body；`ic`/`fileIcon`/`LEGACY_KEYS`/`ALIASES`/`ICON_META` 保留

- [ ] **Step 1: 改测试期望**

`tests/icons.test.mjs` 中 `stroke-width="1.8"` 改为 `stroke-width="2"`。

- [ ] **Step 2: 跑测试确认失败**

Run: `node --test tests/icons.test.mjs`  
Expected: 因仍为 1.8 而失败。

- [ ] **Step 3: 更新 icons.js**

- 头注释注明 Keyline MIT + vendoring。
- `ICON_STROKE = 2`。
- 用 node 一次性把 JSON 生成 `ICONS` 字面量写进文件；保留 `ALIASES`、`LEGACY_KEYS`、`ICON_META`、`GROUPS`、`resolveName`、`ic`、`fileIcon`、`svgDocument`。
- 删除无引用的旧 `f()` / `FILE_BODY`。
- 禁止引入 CDN URL。

- [ ] **Step 4: 再跑测试**

Run: `node --test tests/icons.test.mjs`  
Expected: 全部 PASS；品牌 SHA 仍 PASS。

- [ ] **Step 5: Commit**

```bash
git add public/icons.js tests/icons.test.mjs
git commit -m "feat: swap console icons to Keyline rounded stroke"
```

---

### Task 3: icons.css 尺寸与选中态

**Files:**
- Modify: `public/icons.css`
- Test: `tests/icons.test.mjs`

**Interfaces:**
- Consumes: 无 `.hs-fill` 的 Keyline path
- Produces: `.iconbtn`/`.mic`/空状态约 20–28px 字形；选中靠 nav/tab 背景

- [ ] **Step 1: 更新 icons.css**

保留 `.hs-icon`、`.st-icon`、`.empty-ic`、`.iconbtn .hs-icon`、`.mic .hs-icon`、`.file-ic`；`.hs-fill` 置为 fill/stroke none 兼容；当前页依赖现有 accent 背景，不伪造 fill path。`.iconbtn` 热区与 `app.css` 中 44px 对齐。

- [ ] **Step 2: 跑测试**

Run: `node --test tests/icons.test.mjs`  
Expected: PASS。

- [ ] **Step 3: Commit**

```bash
git add public/icons.css
git commit -m "style: align icon sizes for Keyline stroke"
```

---

### Task 4: app.css 全局密度

**Files:**
- Modify: `public/app.css`
- Test: `tests/icons.test.mjs` `tests/detail-dom.test.mjs` `tests/model-collapse.test.mjs`

**Interfaces:**
- Produces: `--space-1:8px; --space-2:12px; --space-3:16px; --space-4:24px`；`.card` padding 约 14px；`.nav a`/` .mrow`/` .top`/` .hero` 用阶梯；统一冲突的 `.tab svg` 规则（字形 ~20–22px，热区 ≥44px）

- [ ] **Step 1: 增加 spacing 变量并改通用块数值**（不改选择器语义，不改色板）

- [ ] **Step 2: 合并打架的 `.tab svg` 规则为一条清晰规则**

- [ ] **Step 3: 跑测试**

Run: `node --test tests/icons.test.mjs tests/detail-dom.test.mjs tests/model-collapse.test.mjs`  
Expected: PASS。

- [ ] **Step 4: Commit**

```bash
git add public/app.css
git commit -m "style: tighten layout density with shared spacing scale"
```

---

### Task 5: 分页面微调与 cache-bust

**Files:**
- Modify: `public/app.css`（仅当仍不齐：`.sesslist.grouped` gap、`.composer` padding）
- Modify: `public/index.html`、`public/app.js`，以及所有 `icons.js?v=` / `icons.css?v=` / 需同步的 `app.css?v=`
- Test: 同上 + `tests/release.test.mjs`

**Interfaces:**
- Produces: 版本号 `2026.12.8.1-keyline`

- [ ] **Step 1: 会话列表/输入条仅必要微调；不改气泡不对称圆角**

- [ ] **Step 2: 所有相关 `?v=` 改为 `2026.12.8.1-keyline`**

- [ ] **Step 3: 跑测试**

Run: `node --test tests/icons.test.mjs tests/detail-dom.test.mjs tests/model-collapse.test.mjs tests/release.test.mjs`  
Expected: PASS。

- [ ] **Step 4: Commit**

```bash
git add public/app.css public/index.html public/app.js public/usage-detail.js
git commit -m "style: finish page density pass and bust icon cache"
```

---

### Task 6: 开 PR（不合并不部署）

- [ ] **Step 1:** `git fetch origin main && git rebase origin/main`（冲突时进度条相关按 #5 优先、密度包裹）

- [ ] **Step 2:** `git push -u origin HEAD` 后 `gh pr create --base main`，标题：`Keyline 图标与密度整理（不合并不部署）`；正文写清改动、未做、与 #5 分 PR、自查命令。

- [ ] **Step 3:** 回报 PR URL；**不要** `gh pr merge`、不要部署、不要 SSH 生产。

---

## Spec coverage

| 设计要求 | 任务 |
| --- | --- |
| Keyline vendor、无 CDN | 1–2 |
| 语义键 / ic() | 2 |
| 选中可读 | 3 |
| 间距与卡片列表导航 | 4–5 |
| 主要可见页 | 4–5 |
| 品牌不动 | 2 |
| 分 PR、不合并不部署 | 6 |

## Placeholder scan

无 TBD/TODO；映射与命令已写明。

# 今日星野心情卡 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在概览问候卡的值班句下面、状态胶囊上面，加一句按新加坡今天拼出来的心情。

**Architecture:** 纯函数放在新文件 `public/today-mood.js`，输入记仇本与互动统计的读取结果，输出一句中文。`public/app.js` 的 `gatewayCards` 把这句插进 `overviewHero`。不新增后端接口。

**Tech Stack:** 纯静态 HTML/CSS/JS（ESM）、Node test runner。

## Global Constraints

- 位置：值班句下面、状态胶囊上面。
- 值班句文案与判断不改。系统异常不另写一句。
- 心情句，按顺序取第一条成立的：
  1. 记仇本或互动统计任一读取失败：`心情神秘。`
  2. 记仇本里至少一条 `entries[].at` 落在新加坡今天：`今天有点记仇，小本本多了一笔。`
  3. 没有今天的新账，但互动统计至少一人 `lastAt` 落在新加坡今天：`今天有人来陪她聊过。`
  4. 两样都读到了，但今天都没有：`今天挺安静。`
- 加载中：`正在看看她今天的心情…`
- 「今天」= `Asia/Singapore` 自然日。
- 时间缺失或无法解析：该条不算今天。
- 只展示，不跳转。
- 不引用旧账原话，不改记仇本。
- 不合并不部署，不碰网关 / `~/.openclaw`。
- 设计：`docs/superpowers/specs/2026-12-10-today-mood-card-design.md`

## File map

| 文件 | 职责 |
| --- | --- |
| `public/today-mood.js` | `todayMoodLine` 与新加坡日期判断 |
| `tests/today-mood.test.mjs` | 五种文案与优先级 |
| `public/app.js` | 问候卡插入心情句；概览加载时请求两份现成接口 |
| `public/index.html` | 若 `app.js?v=` 需要刷新则更新 |

---

### Task 1: 心情句纯函数

**Files:**
- Create: `public/today-mood.js`
- Create: `tests/today-mood.test.mjs`

**Interfaces:**
- Produces:
  - `singaporeDay(ms)` → `YYYY-MM-DD` in Asia/Singapore
  - `todayMoodLine({ loading, grudgesFailed, interactionsFailed, grudges, interactions, now })` → string

`grudges` 形状：`{ people: [{ entries: [{ at }] }] }`  
`interactions` 形状：`{ groups: [{ people: [{ lastAt }] }] }`  
`now` 为 Date 或毫秒。

时间解析与现有 `toMs` 一致：`null` 忽略；数字 `< 1e12` 视为秒，否则毫秒；字符串 `Date.parse`。

- [ ] **Step 1: 写失败测试** `tests/today-mood.test.mjs`

覆盖：
- loading → `正在看看她今天的心情…`
- 任一侧 failed → `心情神秘。`（即使另一侧有今天的账）
- 今天有记仇 → `今天有点记仇，小本本多了一笔。`（优先于有人来聊）
- 无今天记仇、有人 lastAt 今天 → `今天有人来陪她聊过。`
- 都成功但今天没有 → `今天挺安静。`
- 新加坡日界：`2026-12-09T16:30:00Z` 是新加坡 12-10 00:30，算 12-10；`2026-12-09T15:30:00Z` 是新加坡 12-09 23:30，不算 12-10。

- [ ] **Step 2: 跑测试确认失败**

Run: `node --test tests/today-mood.test.mjs`  
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现 `public/today-mood.js`**

用 `Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" })` 得到 `YYYY-MM-DD`。

- [ ] **Step 4: 再跑测试**

Run: `node --test tests/today-mood.test.mjs`  
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add public/today-mood.js tests/today-mood.test.mjs
git commit -m "feat: derive today's mood line from grudges and interactions"
```

---

### Task 2: 插进问候卡

**Files:**
- Modify: `public/app.js`
- Modify: `public/index.html`（cache-bust）
- Test: `tests/today-mood.test.mjs` 以及现有 overview 测试

**Interfaces:**
- Consumes: `todayMoodLine`
- 在 `overviewHero` 的值班句 `div.muted` 之后、胶囊行之前插入：
  `<div class="muted hero-mood" style="margin:-6px 0 14px">${mood}</div>`
- 概览加载并行请求 `api.funGrudges()` 与 `api.interactions()`，各自 catch 记 failed。不要阻塞主机/网关卡片。
- 心情句不是链接。

cache-bust：把 `public/index.html` 里 `app.js?v=` 改为 `2026.12.10.1-mood`。若 `app.js` 内部 import 带版本，同步 today-mood 的引用版本。

- [ ] **Step 1: 接线**

- [ ] **Step 2: 跑测试**

Run: `node --test tests/today-mood.test.mjs tests/overview-host-fallback.test.mjs tests/icons.test.mjs tests/release.test.mjs`  
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add public/app.js public/index.html
git commit -m "feat: show today's mood under the overview duty line"
```

---

### Task 3: 开 PR（不合并不部署）

- [ ] `git push -u origin HEAD`
- [ ] `gh pr create --base main`，标题：`今日星野心情卡（不合并不部署）`
- [ ] 正文写清文案表、数据来源、未做、未部署
- [ ] 不要 merge，不要部署


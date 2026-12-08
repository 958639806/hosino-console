# 星野控制台 · Keyline 图标与密度整理设计

日期：2026-12-08（新加坡时间）  
状态：待凛最终确认后写实现计划 / 提 PR  
仓库：958639806/hosino-console  
参考：[Keyline Icons](https://keylineicons.com/)（MIT）

## 目标

让自制控制台（hosino.ume.wiki）主要可见页「看着顺眼」：换成 Keyline 圆角描边图标，并收拾排版密度与卡片节奏。保持现有温暖、手机优先气质，不另起设计体系，不往冷静桌面面板靠。

## 已确认决策

| 项 | 选择 |
| --- | --- |
| 接法 | 方案 2：保留 `icons.js` / `ic()` 语义表，路径换 Keyline；`app.css` 做一轮密度整理 |
| 气质 | 温暖、手机优先（390 宽第一）；暖中文文案保留 |
| 覆盖 | 导航、概览、会话列表、会话聊天、更多页及主要入口列表等主要可见页一轮做完 |
| 图标画法 | Keyline **rounded stroke**；选中态沿用轻微填色（现 `.hs-fill` 思路） |
| 运行时 | 纯 HTML/CSS/JS，无构建；SVG **vendoring 进仓库**，不依赖 CDN / React 包 |
| 品牌 | `public/icon.svg` 与 PWA 掩膜图本轮不动 |

## 非目标

- 不合并不自行部署；不动 OpenClaw 网关、`~/.openclaw`、插件
- 不改信息架构 / 路由 / 后端 API
- 不把聊天气泡重做成 shadcn 风
- 不改登录页大结构、官方 Control UI、v4Overview（各群一览）大改
- 不叫挑刺喵做正式验收（除非凛另行安排）
- 不把未合并的概览进度条 PR #5 强行上线；本改版与 #5 分 PR，合并顺序由凛定

## 图标设计

### 接入方式

- 继续 `import { ic, fileIcon } from "./icons.js"` 与现有语义键（`home`、`chat`、`gear`…）。
- 将 Keyline rounded stroke 的 path 写入 `ICONS`（或等价内联 SVG 片段），`viewBox="0 0 24 24"`，描边约 2，`stroke-linecap/join=round`，`currentColor`。
- 仓库内保留 MIT 归属说明（README 或 `icons.js` 头注释：来源 Keyline Icons）。
- 选中 / 当前页：保留或微调 `.hs-fill` 轻微填色，与 Keyline 描边共存。

### 映射原则

- 语义键名稳定，内部映射到最接近的 Keyline 名，例如：  
  `gear→settings`，`chat→message-circle`（或 `messages-square`），`term→terminal`，`out→log-out`，`tune→sliders-horizontal`，`clip→paperclip`，`warn→triangle-alert`，`sparkle→sparkles`，`sad→frown` 等。
- Keyline 无直接对应的少量键（如 `paw`、部分 `file*`、`statusOn/Off/Wait`）：用最接近图标，或保留现自制路径；禁止硬凑语义错误的图标。
- 约 68 个现有键全覆盖检查；缺图用现有 `hs-icon--missing` 兜底，实现时清单化。

### 尺寸

- 底栏 / 顶栏图标按钮：约 20px  
- 侧栏导航：18–20px  
- 列表行前导图标：固定列宽，图标约 18–20px  
- 触控目标仍 ≥44px（按钮热区，不是字形本身）

## 密度与卡片设计

在现有色板与 `--r` / `--line` / 深浅色变量上收齐，不改色。

- **间距阶梯**：收敛为少数档（建议 8 / 12 / 16 / 24），统一卡片外边距、区块 gap、顶栏 margin。
- **卡片**：主内容区内边距可由 16px 收到约 14px；同级卡片垂直间距一致；英雄卡保留渐变，高度/内边距与邻卡同一档节奏。
- **列表**（会话行、更多页 `mrow`）：行高、左右 padding、图标列宽一致；主副文案基线整齐。
- **顶栏 / 底栏**：图标与文字对齐；底栏 tab 略收图标与 label 间距。
- **空状态**：统一 empty 底托尺寸与圆角，暖文案不变。
- **与 PR #5**：保留 `.big` / `.bar` / 主机进度条视觉；仅保证与新密度不打架。若 #5 尚未合入，本 PR 基于 `main` 实现密度；合入后若有冲突按「进度条优先、密度包裹」处理。

## 分页面改动范围

| 区域 | 改动 |
| --- | --- |
| 侧栏 + 底栏导航 | Keyline 图标；选中填色；间距/字号按密度档 |
| 概览 | 卡片间距、英雄区、与进度条卡对齐密度 |
| 会话列表 | 行高、分组、钉选/更多、宽屏分栏空隙 |
| 会话聊天 | 顶栏/输入条/附件发送等图标；气泡形状基本不动 |
| 更多页与主要入口 | `mrow` 图标与行距；空状态底托 |
| 全局 | 搜索、主题、返回、关闭、警告等通用图标 |

## 实现约束

- 无构建步骤；改 `public/icons.js`、`public/icons.css`、`public/app.css`，必要时极小改 `app.js` 模板 class（避免大范围 DOM 重构）。
- `index.html` 仅在 cache-bust 版本号需要时更新。
- 输入字号 ≥16px；CSP 图片规则不变。
- 文案敏感词规则不变（线路相关用「线路状态 / 主线路 / 备用线路」等既有说法）。
- 用已登录 `gh`/`git` 提 PR；不用连接器逐文件顶替；无 Grok Build 云端代理。

## 验收（实现后、合并前）

- 手机宽约 390：底栏、概览、会话列表、更多页目视不挤、不飘。
- 深色 / 浅色切换后图标与卡片描边仍清晰。
- 导航当前页选中态仍有轻微填色。
- 无对应 Keyline 的语义键有明确回退，无大片 missing 框。
- 静态自查 + 现有相关 `node --test`（若有 icons 测试则更新期望）。
- PR 说明含：映射表摘要、密度改动要点、与 #5 关系、不合并不部署。

## 风险

- Keyline 线宽 2 在 18px 下可能比旧 1.8 略粗：用尺寸与少量 CSS 对齐，避免再手改 path。
- 双 PR（#5 与本改版）合并冲突：进度条 HTML/CSS 与密度规则可能交叠，需 rebase 时手工对齐。
- 语义映射主观：实现前用清单让凛可抽查若干关键图标（导航 5 个 + 会话常用）。

## 下一步

1. 凛确认本文档无修改意见。  
2. 再写实现计划（writing-plans），然后按计划改代码并提 PR。  
3. 凛过目 PR 后再决定是否合并 / 是否交后端喵部署。

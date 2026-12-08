# 星野·线标

从 v2026.12.8 起，控制台的导航、按钮和费用详情页使用 Keyline 圆角描边 SVG 图标。图标使用 24×24 网格和 2 单位描边，通过 `currentColor` 跟随文字颜色。浏览器从控制台本地加载图标。

## 来源

`public/icons.keyline.json` 保存 68 个界面图标键及对应的 Keyline 路径。`scripts/fetch-keyline-icons.mjs` 通过 Iconify 更新这份清单。运行时由 `public/icons.js` 提供 `ic()` 和 `fileIcon()`。控制台品牌图标单独位于 `public/icon.svg`。

图标版权为 Copyright (c) 2026 Keyline Icons，采用 MIT 许可证。再分发时请随附许可原文。[随包许可](../LICENSES/Keyline-Icons.txt) · [上游项目](https://github.com/keyline-icons/keyline-icons)

## 2026-11-17 历史对照图

以下图片记录 11 月版图标，在切换至 Keyline 之前生成。

- [浅色旧/新对比](icons/compare-light.png)
- [深色旧/新对比](icons/compare-dark.png)
- [浅色图标库](icons/library-light.png)
- [深色图标库](icons/library-dark.png)

## 约定

- 装饰性 SVG 使用 `aria-hidden="true"`，纯图标按钮需要 `aria-label`
- 导航和底栏使用背景色标识选中态，图标使用描边
- 状态同时用形状和颜色区分
- 会话列表里用户自己的 emoji（`x.emoji`）保持原样

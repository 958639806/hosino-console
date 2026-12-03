# 星野控制台最小修复 · 2026-12-03

本次发布提供三个独立补丁，适用于与下表 SHA-256 一致的文件。完整安装包仍见 [v2026.11.18.1](https://github.com/958639806/hosino-console/releases/tag/v2026.11.18.1)。

| 补丁 | 应用目录 | 改动 |
| --- | --- | --- |
| console-runtime.patch | 控制台的实际运行目录 | 按完整 MP3 帧统计语音时长。兼容常见的四列 ss 输出，正确统计 Xray 来源 IP。 |
| server-status-refresh.patch | 控制台的实际运行目录 | 一次点击只发一次请求，只有当前视图的最新响应可以更新状态卡。 |
| qq-today-usage.patch | OpenClaw 工作区 | 标出部分或不可用的用量。汇率超时覆盖响应体，失败时尝试备用来源。 |

## 应用前核对

在对应目录核对基线。以下 SHA-256 为补丁前的完整文件哈希。

| 文件 | SHA-256 |
| --- | --- |
| asr-mimo.mjs | f5305817d87929dda522d6834af742673c32259be8e27ff2f8305a955bcc31fa |
| xray-port.mjs | 7818c572dafd1a0d514cc03ae1e0093a1a015d9f159b4e00c7227d97941c9b2f |
| public/app.js | 85bdd144547b5afe2534874530642bda7c224f83d1de161d240e79a0ebb8cb2c |
| scripts/today_usage.mjs | a5e8958f18c71d8d4b4b135ae2edc0966f8699dc0868c4b4452debeed416a18f |

备份补丁涉及的文件，再在对应的应用目录使用 `git apply --check /path/to/补丁文件`。校验成功后使用 `git apply /path/to/补丁文件`。遇到基线差异时，先逐项对照待修文件。

控制台后端补丁需要在获批的控制台重启后生效。状态卡补丁刷新页面即可使用，若仍命中旧静态资源，应更新资源版本戳或清理对应缓存。用量脚本在下次调用时加载。

回退某个补丁时，优先检查 `git apply --reverse --check /path/to/补丁文件`，确认可回退后执行反向应用。后续若已改动同一文件，先比较本次备份和当前内容，再恢复相关改动。

## 发布范围

默认 SNI 的 nginx 配置属于部署层，待确认目标 TCP 后端及旧客户端需求后单独处理。11 月 27 日用量补丁原附件的校验清单见 [原发行标签](https://github.com/958639806/hosino-console/tree/patches-2026.11.27-today-usage/patches/hosino-today-usage-2026.11.27)。

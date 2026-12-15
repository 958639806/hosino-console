# 星野电话和角色自拍

使用主人账号进入「更多 → 星野电话与自拍」。页面支持 `#/companion`、`#/companion/selfie`、`#/companion/album`。通话在浏览器中进行。星野回复时可以切换到自拍页，确认生成后可以继续聊天。切到后台、退出或离开页面会结束通话。

## 账号和计费

两档文字回复和自拍共用 OpenClaw 管理的 ChatGPT 订阅。通话使用 `gpt-6-luna`，自拍使用相同订阅的内置生图工具并上传一张角色参考图。登录方式、账号、目标型号或生图权限不符时停止，不切到付费 OpenAI API、GPT Live 或其他聊天服务。订阅仍有自身的使用限额。控制台的其他模型、QQ 聊天和原生 CLI 保持各自的设置。

| 功能 | 处理方式 | 限额和费用 |
| --- | --- | --- |
| 普通 | MiMo 逐段识别，订阅回复，Fish `s3-pro-free` 合成 | 识别按原服务计费并沿用原来的限流，免费合成受公平使用限制，单次最长 30 分钟 |
| 低延迟 | Fish Live 3 双向语音和插话，按实际听到的内容续聊 | Fish 按连接时长计费，包含静音。默认每日合计 1800 秒，单次最多 1795 秒。断线不自动重拨 |
| 自拍 | 单张参考图、场景、穿搭、构图和可选备注 | 每天默认 5 次，提交后占一次，同一请求号不会重复生成。相册默认最多 60 张，预留容量上限 96 MiB |

价格提示依据 [Fish 定价](https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits)。详见 [Fish 双向通话](https://docs.fish.audio/features/duplex-api)、[Codex 登录](https://developers.openai.com/codex/auth)和 [App Server 协议](https://developers.openai.com/codex/app-server)。通话计时只用于限制支出，实际账单以服务商记录为准。低延迟档开始连接前先预留时长，失败或挂断后按已用时间结算。服务意外退出时保守保留预约额度。

## 运行条件

- 网页端需要安全上下文、AudioWorklet、麦克风权限和同源 WebSocket。反代应只为 `/api/companion/call` 放行 Upgrade，覆盖转发 Host、X-Forwarded-Host 和 X-Forwarded-Proto。给 `/api/companion/selfie` 单独留出 360 秒响应时间。
- 通话复用控制台的 Fish 密钥及默认音色。普通档复用独立的 MiMo 识别配置。低延迟档需具备 Fish 实时语音权限，现有音色能否用于 Live 3 需单独验证。
- `HS_COMPANION_REFERENCE` 可指定服务器上的 PNG、JPG 或 WebP 普通文件绝对路径，最多 10 MiB。缺省使用工作区 stickers 里的星野形象图。通过 `HS_COMPANION_PERSONA` 指定通话角色短介绍。不要写入密钥或整份聊天记录。
- `HS_SELFIE_DAILY` 和 `HS_LIVE_DAILY_SECONDS` 分别限制自拍次数及低延迟秒数。设为 0 可暂停对应功能。按新加坡日历日结算。
- 相册和用时记录在控制台私有 data 目录。控制台不保存通话录音或完整字幕。语音服务会处理相关音频，ChatGPT 处理当前通话的文字上下文和用户确认的自拍内容。上游及 Codex 自身的保留策略独立于相册删除。

## 订阅桥

此增量面向已经带有网页原生 Codex 桥的 OpenClaw 2026.12.3 部署。没有相应插件时控制台仍可启动，电话和拍照会提示订阅不可用。

在本地构建时，向 connect.mjs 的 wireSubscriptionBridge 传入原版 console-codex-service.mjs 和 console-codex-gateway.mjs 两份 Buffer。它核对版本并返回修改后的 service 和 bridge。将这两份文件和本项目根目录的 companion-gateway.mjs、companion-codex-session.mjs 作为同一网关增量审核。保留原生 CLI 的账号、启动器和资源限制。新增的 companion.sock 与原桥同目录，只处理状态、通话文字和自拍请求，拒绝自选命令、外部链接和改变模型的字段。凭据只在服务器上使用。

先在本机运行 `node --test tests/*.test.mjs`。上线后先查匿名访问、跨站拒绝、本人状态、网关连接和可用资源。有实际使用授权时再检查两轮语音、播放中打断和一张自拍。不要用模拟结果推断订阅权限或实际延迟。

# 星野电话和角色自拍

使用主人账号从「星野」进入电话与自拍。页面支持 `#/companion`、`#/companion/selfie`、`#/companion/album`。通话在浏览器中进行。星野回复时可以切换到自拍页，确认生成后可以继续聊天。切到后台、退出或离开页面会结束通话。

## 账号和计费

两档文字回复和自拍共用 OpenClaw 管理的 ChatGPT 订阅。通话使用 `gpt-6-luna`，自拍使用相同订阅的内置生图工具并上传一张角色参考图。登录方式、账号、目标型号或生图权限不符时停止，不切到付费 OpenAI API、GPT Live 或其他聊天服务。订阅仍有自身的使用限额。控制台的其他模型、QQ 聊天和原生 CLI 保持各自的设置。

| 功能 | 处理方式 | 限额和费用 |
| --- | --- | --- |
| 普通 | MiMo 逐段识别，订阅回复，Fish 默认 `s3-pro-free` 合成 | 识别可能收费，免费合成受公平使用限制。可单独启用按量计费的 `drama-3`，单次最长 30 分钟 |
| 低延迟 | Fish Live 3 双向语音和插话，按实际听到的内容续聊 | Fish 按连接时长计费，包含静音。默认每日合计 1800 秒，单次最多 1795 秒。断线不自动重拨 |
| 自拍 | 单张参考图、场景、穿搭、构图和可选备注 | 每天默认 5 次，提交后占一次，同一请求号不会重复生成。相册默认最多 60 张，预留容量上限 96 MiB |

价格提示依据 [Fish 定价](https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits)。详见 [Fish 双向通话](https://docs.fish.audio/features/duplex-api)、[Codex 登录](https://developers.openai.com/codex/auth)和 [App Server 协议](https://developers.openai.com/codex/app-server)。通话计时只用于限制支出，实际账单以服务商记录为准。低延迟档开始连接前先预留时长，失败或挂断后按已用时间结算。服务意外退出时保守保留预约额度。

## 运行条件

- 普通通话在网页服务进程中读取 `HS_CALL_TTS_MODEL`。缺省或设为 `s3-pro-free` 时使用免费合成。显式设为 `drama-3` 时会显示收费提示，每次拨打须重新确认。旧页面缺少专用费用确认时会收到 HTTP 428，请刷新后再拨。其他值会暂停普通通话，避免将未知型号传给供应商。变更环境变量后按本地流程重新加载网页服务。两档都不会自动重拨。
- 通话和 QQ 日常语音共用默认音色。普通通话不会改写 `voice-tts.json` 或调用 QQ 语音脚本。网页的音色库试听固定使用免费档。[日常语音补丁](../qq-voice-2026.12.3/README.md)单独管理 QQ 的付费选择。

- 网页端需要安全上下文、AudioWorklet、麦克风权限和同源 WebSocket。反代应只为 `/api/companion/call` 放行 Upgrade，覆盖转发 Host、X-Forwarded-Host 和 X-Forwarded-Proto。给 `/api/companion/selfie` 单独留出 360 秒响应时间。
- 通话复用控制台的 Fish 密钥及默认音色。普通档复用独立的 MiMo 识别配置。低延迟档需具备 Fish 实时语音权限，现有音色能否用于 Live 3 需单独验证。
- `HS_COMPANION_REFERENCE` 可指定服务器上的 PNG、JPG 或 WebP 普通文件绝对路径，最多 10 MiB。缺省使用工作区 stickers 里的星野形象图。通过 `HS_COMPANION_PERSONA` 指定通话角色短介绍。不要写入密钥或整份聊天记录。
- `HS_SELFIE_DAILY` 和 `HS_LIVE_DAILY_SECONDS` 分别限制自拍次数及低延迟秒数。设为 0 可暂停对应功能。按新加坡日历日结算。
- 相册和用时记录在控制台私有 data 目录。控制台不保存通话录音或完整字幕。语音服务会处理相关音频，ChatGPT 处理当前通话的文字上下文和用户确认的自拍内容。上游及 Codex 自身的保留策略独立于相册删除。

## 订阅桥

此增量面向已经带有网页原生 Codex 桥的 OpenClaw 2026.12.3 部署。没有相应插件时控制台仍可启动，电话和拍照会提示订阅不可用。

使用 [prepare.mjs](prepare.mjs) 在自己的开发机准备候选文件。脚本不访问网络、不运行输入模块、不读账号配置、不安装文件、不重启服务。仓库不包含任何部署方的原生桥原件。请先取得自己有权限使用的两份原件，放在仓库外的私有目录中，只需要以下两个文件。

| 原件 | SHA-256，按原始字节 |
| --- | --- |
| `console-codex-service.mjs` | `8585f2d9037c31069cad624a2be61f92f5cfe5a9eedea62ef7d6a85a68272427` |
| `console-codex-gateway.mjs` | `4398e090c65f60f6a5b88980642e8bdc5975c8c6ffd00dd72717f3905f734aa1` |

从完整发行包根目录运行。假设同级的 `bridge-original` 已存放上述原件，`bridge-candidate` 尚不存在，两个目录的父级均由当前用户管理。

```sh
node patches/companion-2026.12.3/prepare.mjs --check ../bridge-original
node patches/companion-2026.12.3/prepare.mjs --input ../bridge-original --output ../bridge-candidate
node patches/companion-2026.12.3/prepare.mjs --verify ../bridge-candidate
node --test tests/companion-prepare.test.mjs
```

1. `--check` 调用 [connect.mjs](connect.mjs) 里的 `wireSubscriptionBridge`，严格核对两份原件，并在内存中生成和核对四份模块。仅随仓库提供的两个新增模块统一为 LF。原件不转换换行符。任何摘要不符都应先核对版本和文件传输方式，不能直接跳过校验。
2. `--input` 和 `--output` 在仓库及原件目录之外创建全新私有目录，已有目录或文件会被拒绝。路径不能经过符号链接或目录联接。POSIX 目录和文件权限分别限制为 `0700` 和 `0600`。Windows 仅给当前账户授予新目录的访问权限，若本地系统不支持 ACL 则停止。不要使用多人可写的父目录。
3. 结果包括接入订阅桥后的两份同名原件、`companion-gateway.mjs`、`companion-codex-session.mjs` 和 `SHA256SUMS`。`--verify` 独立比对四个固定摘要及清单，同时拒绝缺失或额外文件。不要将生成的私有内容或任何账号文件提交到仓库。

审核后按自己安装环境的变更流程将四份模块一起部署到原生桥所在目录，保留原来的账号、启动器和资源限制。新增的 `companion.sock` 与原桥同目录，只处理状态、通话文字和自拍请求，拒绝自选命令、外部链接和改变模型的字段。没有匹配的原生桥时，请跳过此增量。

先在本机运行 `node --test tests/*.test.mjs`。上线后先查匿名访问、跨站拒绝、本人状态、网关连接和可用资源。有实际使用授权时再检查两轮语音、播放中打断和一张自拍。不要用模拟结果推断订阅权限或实际延迟。

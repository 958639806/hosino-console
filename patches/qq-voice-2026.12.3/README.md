# QQ 日常语音的可选 S3 Pro 补丁

网页、QQ 和实时通话分别选择合成模型。只更新网页或运行目录里的校验脚本，都不会开通付费服务。希望继续使用免费版时，无需应用这个补丁。

| 场景 | 默认 | 可选配置 |
| --- | --- | --- |
| QQ 日常语音、复用同一脚本的朗读 | `s3-pro-free` | 下述三个条件同时满足时使用 `s3-pro`，该档可能计费 |
| 音色卡和普通试听接口 | `s3-pro-free` | 固定免费档，限流或失败时停止 |
| 网页音色库的付费对比 | 关闭 | 单独启用后，只试听已配置的付费线路，每次都要由主人确认 |
| 普通网页通话 | `s3-pro-free` | 可在网页服务中单独设置 [Drama 3](../companion-2026.12.3/README.md)，使用前确认费用 |
| 低延迟网页通话 | Fish Live 3 | 独立的实时连接，不读取日常 TTS 模型 |

## 适用范围

这是一个可选的 Python 工作区脚本增量，面向已接入 `xingye_tts.py` 的安装。构建器仅接受本包 [免费脚本模板](../openclaw/workspace-scripts/xingye_tts.py)，按 LF 归一后核对 SHA-256，不接受定制过或已替换占位符的文件。请先审阅 [差异](daily-s3-pro.patch)。它只改合成模型的读取和请求校验，保留原有别名、发音参数和输出格式。不改 OpenClaw 核心、控制台服务或任何运行配置。

仅此语音增量可独立构建。不需要为了它在 2026.12.3 上运行旧版的 2026.9.8 核心安装器。没有现成工作区语音入口时，应先核对自己版本的媒体执行器和脚本调用方式。本包未对任意第三方发行版承诺兼容。

## 离线准备

在本机解压完整包，使用 Python 3.10 或更新版本，从仓库根目录运行以下命令。第一次只打印候选文件的摘要，第二次写到一个全新的输出路径，已有同名文件时会拒绝覆盖。

```sh
python3 -B patches/qq-voice-2026.12.3/build.py
mkdir candidate
python3 -B patches/qq-voice-2026.12.3/build.py --output candidate/xingye_tts.py
python3 -B -m unittest discover -s tests -p 'test_voice_*.py'
```

由安装者在本机准备私有的占位符配置，至少填写 `OPENCLAW_HOME`、`USER_HOME`、`OPENCLAW_PKG` 和与自己环境一致的 `GATEWAY_CERT_IP`。使用 [configure.py](../openclaw/tools/configure.py) 先检查，再渲染上一步得到的候选。不要提交渲染后的文件、个人配置、证书或凭证。

```sh
python3 -B patches/openclaw/tools/configure.py --ids my-ids.json --check candidate/xingye_tts.py
python3 -B patches/openclaw/tools/configure.py --ids my-ids.json candidate/xingye_tts.py
```

核对渲染结果。沿用已有的 `media_deadline.py` 和 FFmpeg 依赖，按现有权限和发布流程替换工作区脚本。若使用受控媒体，必须核对最终渲染文件的摘要并同步受控脚本清单。不要关闭校验。请保留原件以便恢复。

## 明确启用或停用

QQ 日常付费合成需要全部满足以下条件。

1. 实际执行的是该增量生成、核对并安装后的脚本。
2. 仅对启动语音脚本的服务配置 `HS_QQ_TTS_ALLOW_PAID=1`，确认受控子进程能收到这个变量。密钥沿用该服务原有的 `FISH_API_KEY`。如果执行器过滤自定义环境变量，保留原限制并先确认兼容性。
3. 将工作区 `fun/voice-tts.json` 的 `provider` 设为 `fish`，`fish.model` 设为 `s3-pro`，`fish.fallback` 设为 `none`。保留原有 `fish.referenceId` 和其他音色、情绪设置。已有同等设置的文件无需重写。

未满足任一条件时，随包的工作区脚本只会选择免费版。服务配置改变后按本地运维约定让新环境生效。每次合成读取工作区设置。模型不能通过聊天内容、命令行的历史 `--model` 参数或网页音色编辑器指定。请求失败时不会重试其他型号或转到备用引擎。

网页合成页只报告配置内容，无法验证 QQ 子进程收到的环境变量和安装版本。旧网页提供的「同步免费版设置」不再适用。要停用付费选择，移除授权变量并让它生效，或将 `fish.model` 改为 `s3-pro-free`。若要完全还原脚本，恢复原文件及对应的受控清单摘要。

## 网页音色库的可选付费对比

更新网页不会开启付费试听。默认情况下，音色卡和同一句示例都用 `s3-pro-free`。普通试听接受自填台词，不能用它指定付费模型。

需要对比付费线路时，仅在网页服务中设置 `HS_VOICE_PREVIEW_ALLOW_PAID=1`，按本地流程让新环境生效。还需配置网页使用的 Fish 密钥和有效音色。网页会根据保存的设置显示以下入口。

- QQ 日常配置需明确指定 `provider=fish`、`fish.model=s3-pro`、`fish.fallback=none`。试听由网页直接合成，不能证明 QQ 执行器安装了补丁或得到了授权。
- 普通通话需在网页服务中明确指定 `HS_CALL_TTS_MODEL=drama-3`。低延迟实时双工通话不参与对比。

主人在音色库展开「对比付费线路」，核对型号、音色和固定示例句，输入「付费」后再确认。确认单与当前登录会话绑定，60 秒内有效，只能提交一次。试听沿用保存的音色，不读取聊天内容，不拨号、不发 QQ，也不改设置。提交后即使离开页面或音频获取失败，也可能产生费用，请以 Fish 账单为准。网页不重试、不换线路，已取得的音频可在当前页重播。

移除 `HS_VOICE_PREVIEW_ALLOW_PAID` 并令网页服务重新加载环境即可关闭付费对比。此开关与 QQ 日常合成授权、普通通话选模相互独立。

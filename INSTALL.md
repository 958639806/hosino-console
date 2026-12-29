# 安装与升级

本版提供[六项日常操作、九处修复及手机和桌面示例](docs/UPGRADE-2026.12.29.md)。只升级网页无需更改 QQ 网关。手帐的三种行为均默认关闭。若需实际学习，先核对[相处手帐安装条件](patches/qq-social-2026.12.3/README.md)，包括指定连接器、投递账本和归档宿主。用于试聊的订阅、语音等外部能力需自行配置。

## 环境

- 正式部署使用 Linux、Node.js **24.21.0 或更高版本**和 npm。用量归档读取使用 Node.js 内置 SQLite 与 zstd。
- 具备所需功能的 OpenClaw 网关与自己的配置。控制台进程可以独立启动；网关、QQ、Qdrant、语音等外部功能仍需由安装者提供对应依赖。
- Python 3 / systemd / voice CLI / ffmpeg 等是特定管理功能的可选宿主依赖；缺失时不会变成虚假成功。
- 本包不安装、修改或重启网关/xray，不包含网关证书或设备配对实验。

已有安装请先看[本版升级清单](docs/UPGRADE-2026.12.29.md)。网页、网关、语音和采样端分别升级，按需选择。

从 [v2026.12.28.2 升级网页](patches/console-desk-2026.12.29/README.md)可以使用独立补丁包。完整安装包已含全部变更，不能叠加应用两种增量。请保留现有环境和数据目录，包括新增的 `setting-changes.v1.json`。核对历史时请使用原先的主人账号。

## 完整安装包

下载发布页的 `hosino-console-v2026.12.29.tar.gz`（或 ZIP）与 `SHA256SUMS`，校验后解包。

```sh
sha256sum --check --ignore-missing SHA256SUMS
tar -xzf hosino-console-v2026.12.29.tar.gz
cd hosino-console-v2026.12.29
npm ci --omit=dev
node scripts/verify-patches.mjs
node scripts/version-assets.mjs --check
```

安装时保留完整的运行模块、`public/`、`package.json` 和 `package-lock.json`。需要联动网关时，先通过 [依赖与补丁索引](patches/DEPENDENCIES.md) 核对组件版本、补丁适用范围和应用顺序。

### 升级回复计时

建议先升级网页和后端，再在一条已有 QQ 群聊回复中打开「查看回复过程」。已有所需日志的网关无须改动。缺少同群等待、启动前 22 项、历史预读或原生交接明细时，按[计时组件对照表](patches/qq-reply-timing-2026.12.3/README.md)确认观察点。补丁包中的模块需要宿主接入，默认关闭。

网页服务重启会使当前网页登录失效。请在空闲时更新，保留服务环境、私有配置、证书与运行数据。前端、后端、Service Worker 和动态导入资源应保持同一版本。增量升级、验证和回退见[本版说明](docs/UPGRADE-2026.12.29.md)。

### 升级主动搭话与群场景

只升级控制台可跳过网关操作。需要完整群场景、主动搭话和执行回执时，先看[七件补丁说明](patches/qq-heartbeat-2026.12.3/README.md)。在开发机准备匹配的插件和宿主原件。下列命令只读取指定文件并在内存核对候选，不会写入运行目录。

```sh
node patches/qq-heartbeat-2026.12.3/prepare.mjs --check LOCAL_GATE LOCAL_DIST
```

控制台与网关须使用同一工作区。请在升级后等网关自然扫描，再通过「群聊 → 各群一览」核对可调整的群和当前模式。使用不同的网关构建、旧模板或远程网关时，缺少本地进程与授权证据会限制可用功能。不要复制其他部署的状态文件来启用入口。

## 配置与启动

本程序读取进程环境变量，**不自动读取 `.env`**。使用自己的进程管理器注入。不要把密码、token、私钥或真实配置提交到仓库。

| 环境变量 | 默认 / 用途 |
| --- | --- |
| `PORT` | `18890`；仅监听 `127.0.0.1` |
| `LOGIN_HASH` | 必填登录密码 bcrypt 哈希；未设置时登录不会成功 |
| `OPENCLAW_CONFIG` | `$HOME/.openclaw/openclaw.json`；自己的网关配置 |
| `OPENCLAW_HOME` | 配置文件所在目录；资源状态根目录 |
| `OPENCLAW_WORKSPACE` | 状态根目录的 `workspace` |
| `HOSINO_ORIGIN` | 默认不额外信任任何固定站点；按请求 Host 校验同源。可逗号分隔显式设置自己的允许源，代理须覆盖外来 X-Forwarded-Host |
| `GATEWAY_URL` | `wss://127.0.0.1:18789` |
| `GATEWAY_CERT` | 程序目录的 `gateway-cert.pem`；安装者自己的网关公共证书/CA，仅用于校验网关 |
| `GATEWAY_FP` | 可选 SHA-256 指纹；未填时从上述公共证书计算；不关闭全局 TLS 校验 |
| `QDRANT_URL` / `MEM_COLLECTION` | `http://127.0.0.1:6333` / `memories`；按自己的实例配置 |
| `HOSINO_OWNER_OPENID` | 可选自己的 QQ owner openid；未配置则私聊证据标记未配置，不冒认私聊对象；不修改网关权限 |
| `MEM0_USER_ID` | 默认 `default`；按自己的共享记忆桶显式配置。包内不内置私人别名/QQ身份映射 |
| `OPENCLAW_BIN` | PATH 中的 `openclaw` |
| `HOSINO_CLI_HOME` | `$HOME`；CLI 管理的用户目录 |
| `HOSINO_CLI_DISABLED_MODEL_FAMILIES` | 原生 CLI 聊天暂停的模型系列，用逗号分隔，可选 `claude`、`grok`、`mimo`。默认为空。移除对应词并重新加载控制台进程后即可恢复。 |
| `CLAUDE_CREDENTIALS` | `$HOME/.claude/.credentials.json`；只在相应功能需要时加载，不随包提供 |
| `MEDIA_ROOT` / `QQ_RECEIPT_DIR` | 状态根目录下 `media` / `qqbot/delivery-receipts` |
| `HS_FISH_ENV` | `$HOME/.config/hosino/fish.env`；自己的语音配置文件 |
| `HS_VOICES_DATA` | 状态根目录下 `console-data/voices` |
| `HOSINO_USAGE_STATE_DIR` | 默认配置文件所在目录；读取所有 agent 的已保留 usage |
| `HOSINO_USAGE_PRICE_FILE` | 可选精确 provider/model 自定义价格 JSON，始终标记非官方 |
| `HOSINO_SUB2API_PUBLIC_URL` | 可选的公网 HTTPS 源地址，例如 `https://relay.example.com`。控制台访问该地址下的 `/health`。不配置时跳过公网探测，仍可读取本机状态。 |
| `HOSINO_BEIJING_SAMPLE_URL` | 可选的探测端 HTTPS 结果地址，沿用旧版变量名 |
| `HOSINO_LINK_HISTORY_POLL` | 设为 `1` 且已配置探测地址时才每分钟采样。默认按访问采样 |
| `OPENCLAW_LOG_DIR` | 显式指定的日志目录优先。未指定时依次查找状态目录下的 `logs/` 和旧日志目录。统计仅使用其中一处 |
| `HS_VOICE_PREVIEW_ALLOW_PAID` | 网页服务默认关闭付费对比。设为 `1` 后，仅已配置的线路可以由主人逐次确认试听 |
| `HOSINO_QQ_SCENE_NAMES` | 可选，只用于匹配版本的 QQ 网关进程。按[群场景称呼说明](patches/qq-heartbeat-2026.12.3/gate/README.md#场景与称呼)配置。未配置时只用 QQ 适配器确认的点名 |
| `HS_LEXICON_DIR` | 每群词典目录，默认控制台 `data/lexicon`。QQ 插件必须读取同一份词典，已有目录请先核对 |
| `HS_CALL_TTS_MODEL` | 普通网页电话默认 `s3-pro-free`。可单独指定 `drama-3`，需按次确认费用 |
| `HS_ASR_API_KEY` / `FISH_API_KEY` | 自有语音识别和合成服务凭据，由服务环境注入，按功能选配 |

**临时停用聊天模型。** 在 OpenClaw 2026.12.3 中，`agents.defaults.modelPolicy.allow` 是允许选择的型号列表，空列表表示不限型号。启用限制前先记录原策略，保留仍需使用的 `provider/model` 或 `provider/*`，并检查各 agent 的独立策略、当前聊天的模型覆盖、默认模型和备用模型。恢复时还原原策略。图像、ASR 和 TTS 各自使用独立配置。

控制台的「原生 CLI」直接调用本机工具，单独读取 `HOSINO_CLI_DISABLED_MODEL_FAMILIES`。例如，要暂停 Claude、Grok 和小米 MiMo，可将其设为 `claude,grok,mimo`，然后重启网页控制台。已有 CLI 对话仍可查阅。若 Antigravity 的默认型号也已暂停，请在新建对话时选择可用型号。

用自己的密码在本地生成哈希（输入不回显，不将明文写入文件或命令参数）：

```bash
read -rs -p '控制台登录密码: ' PASSWORD; printf '\n'
export LOGIN_HASH="$(printf '%s' "$PASSWORD" | node --input-type=commonjs -e 'let s="";process.stdin.on("data",b=>s+=b).on("end",async()=>process.stdout.write(await require("bcryptjs").hash(s,12)))')"
unset PASSWORD
export OPENCLAW_CONFIG="$HOME/.openclaw/openclaw.json"
export GATEWAY_CERT="/path/to/your/gateway-public-cert.pem"
npm start
```

通过自己的 **HTTPS 同源反向代理**访问：登录 cookie 带 Secure/HttpOnly/SameSite=Strict，不能把本地纯 HTTP 浏览器登录当作正式部署配置。不要开放未经 HTTPS 保护的控制台或去掉原有鉴权。

**代理与登录。** 控制台仅监听本机回环地址。外部入口必须通过受信反向代理。代理应覆盖来自浏览器的 `X-Real-IP`、`X-Forwarded-Host` 和 `X-Forwarded-Proto`，不要把客户端自报的地址作为登录限流依据。示例适用于直接接受浏览器请求的同源 nginx，另有上游代理时先按部署情况配置真实来源。

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-Host $host;
proxy_set_header X-Forwarded-Proto $scheme;
```

### 双向线路与第二台主机

在探测端使用低权限账户定时运行以下命令，替换目标地址和输出路径。输出目录应只允许采样账户写入，并由受限的 HTTPS 服务读取。

```sh
python3 tools/sample-link-reachability.py https://console.example.com/ /var/lib/hosino-probe/latest.json
```

将控制台的 `HOSINO_BEIJING_SAMPLE_URL` 设为该文件的固定 HTTPS 地址。限制来源，只向控制台服务器提供这个文件，并禁用代理缓存。若还要显示探测端的 Linux 资源指标，在采样命令末尾加入 `--include-host`。默认只提供线路读数。

`/api/host-health` 和 `/api/link/history` 已随控制台提供。两端分别记录时延和时间，超过四分钟的旧读数标记为过期。历史按需记入 `data/link-history.jsonl`，图中空白表示没有样本。需持续记录时再开启 `HOSINO_LINK_HISTORY_POLL=1`。详见[采样与历史](patches/host-tools/README.md)。

## 会话模型与关闭思考

先从会话行或聊天页的三点菜单进入「模型和思考」。订阅版 `openai/gpt-6-luna` 与同名 API 型号按服务商区分。「低」对应 `low`，「关闭思考」对应会话档位 `off`。

优先使用网关公布的原生档位。当订阅版 Luna 的 Codex 路由未公布 `off` 时，控制台只在会话允许切换引擎、型号可选、能确认唯一可用的订阅 OAuth 账号等条件满足时提供替代入口。选择该入口并保存会为当前会话指定 OpenClaw 内嵌引擎，保留网关原有的失败回退策略，回退时仍可能走 API。可在同一页恢复自动引擎和默认思考设置。

保存后控制台尝试读回设置。若提示无法确认，请重新打开选择器核对。只有网关上报了实际运行信息时，页面才显示实际渠道。已保存的 `off` 不能证明某次请求的上游推理参数或计费渠道。

## 电话、自拍和语音升级

1. 先按锁文件安装依赖。电话和自拍依赖特定 OpenClaw 2026.12.3 安装上已有的原生 Codex 桥。核对[订阅桥接入说明](patches/companion-2026.12.3/README.md)后再应用。没有这层集成时，控制台仍可独立启动。
2. 为同源 HTTPS 反代配置 `/api/companion/call` 的 WebSocket 升级，保留原站点的访问控制和来源检查。仅为 `/api/companion/selfie` 将上游读取超时放宽到 360 秒。麦克风由浏览器在拨打时请求。
3. 普通档沿用独立的 `HS_ASR_API_KEY`。Fish 使用 `FISH_API_KEY` 和音色设置，低延迟档还需要实时语音权限。可通过 `HS_COMPANION_REFERENCE` 选择自有角色参考图。将 `HS_LIVE_DAILY_SECONDS` 或 `HS_SELFIE_DAILY` 设为 0 可分别停用低延迟档或自拍。
4. 修改音色不会改写日常路由。音色卡和普通试听固定使用 `s3-pro-free`。另有[付费对比](patches/qq-voice-2026.12.3/README.md#网页音色库的可选付费对比)，默认关闭。普通通话可以通过 `HS_CALL_TTS_MODEL=drama-3` 单独启用付费合成。QQ 日常如已使用付费版，保留原配置，核对[日常语音脚本及授权](patches/qq-voice-2026.12.3/README.md)。网页显示的路由不能证明后台脚本已经启用。使用受控脚本清单的部署还要核对对应文件摘要。
5. 升级前保留整个私有 `data/`，包括小窝记录、相册和时长账本，另保留 OpenClaw 工作区中的拟人化与语音配置。不要把任何运行数据、音色凭据或参考图提交到公开仓库。

## 已有部署升级

1. 记录现有启动命令、服务环境变量和数据位置，备份当前程序与自己的配置。自定义过网页或接口的实例先比较 `public/app.js`、`public/api.js` 和 `server.mjs`，保留现有功能及其配套接口。
2. 校验发布附件，在新目录解包，运行 `npm ci --omit=dev`。沿用自己的状态目录、证书、反向代理及 `MEM_COLLECTION`、`MEM0_USER_ID`、`HOSINO_OWNER_OPENID` 等配置；若曾在程序目录下存放数据，请一并迁移自己的数据。
3. 同时更新后端与网页资源。先处理未发送的草稿，等待正在执行的控制台任务结束，再将网页控制台服务切到新目录并重启该服务。重新登录，再核对概览、线路和当前会话的模型渠道。恢复旧版时将服务切回已备份的程序和相应配置。

如果原先使用了预览目录，务必切回正式的 `public/`。首次刷新时等待资源更新，确认导航中的「星野日常」和「性格与对话」都能打开。若页面仍旧，先保存草稿，再重新打开页面。自行修改静态资源后，在发布目录运行 `node scripts/version-assets.mjs`，会同步更新嵌套脚本、样式、入口和 Service Worker 的资源清单。官方发行包可用 `npm run check:assets` 对照 `VERSION`。

## 自动化验证（不调用真实模型或 QQ）

```sh
npm ci
npm test
npm run check:assets
npm run check:patches
python3 -B -m unittest discover -s tests -p 'test_voice_*.py'
```

测试使用合成凭据、会话和用量。完整进程测试使用临时用户目录与回环模拟服务，屏蔽外部网络请求和宿主命令。非 Linux 环境用合成 `/proc/stat` 数据测试控制台启动，真实 Linux 运行与网关集成需要分别验收。

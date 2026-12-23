# 安装与升级

## 环境

- 正式部署使用 Linux、Node.js **24.21.0 或更高版本**和 npm。用量归档读取使用 Node.js 内置 SQLite 与 zstd。
- 具备所需功能的 OpenClaw 网关与自己的配置。控制台进程可以独立启动；网关、QQ、Qdrant、语音等外部功能仍需由安装者提供对应依赖。
- Python 3 / systemd / voice CLI / ffmpeg 等是特定管理功能的可选宿主依赖；缺失时不会变成虚假成功。
- 本包不安装、修改或重启网关/xray，不包含网关证书或设备配对实验。

## 完整安装包

下载发布页的 `hosino-console-v2026.12.24.tar.gz`（或 ZIP）与 `SHA256SUMS`，校验后解包。

```sh
sha256sum --check --ignore-missing SHA256SUMS
tar -xzf hosino-console-v2026.12.24.tar.gz
cd hosino-console-v2026.12.24
npm ci --omit=dev
```

安装时保留完整的运行模块、`public/`、`package.json` 和 `package-lock.json`。需要联动网关时，先通过 [依赖与补丁索引](patches/DEPENDENCIES.md) 核对组件版本、补丁适用范围和应用顺序。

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
| `HOSINO_BEIJING_SAMPLE_URL` | 可选北京探测结果的固定 HTTPS 地址，启用北京与洛杉矶双向可达性 |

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

### 北京与洛杉矶双向可达性

在北京以现有服务的低权限账户每分钟运行一次以下命令。结果目录需提前创建，并允许该账户写入、HTTPS 服务读取。

```bash
python3 tools/sample-link-reachability.py https://your-la-console.example/ /var/lib/hosino-link-probe/latest.json
```

用北京现有的 HTTPS 服务把该文件提供在一个固定路径，仅允许洛杉矶探测主机访问，并设置 `Cache-Control: no-store`。将该路径的 URL 设为洛杉矶控制台的 `HOSINO_BEIJING_SAMPLE_URL`。控制台读取它时同时采样洛杉矶到北京的 HTTPS 状态。若无法取到北京的新样本，最后一次北京到洛杉矶的结果会保留，并在超过四分钟后标为过期。两项结果各自带采样时间，延迟计算到收到 HTTP 响应头为止。

## 会话模型与关闭思考

先从会话行或聊天页的三点菜单进入「模型和思考」。订阅版 `openai/gpt-6-luna` 与同名 API 型号按服务商区分。「低」对应 `low`，「关闭思考」对应会话档位 `off`。

优先使用网关公布的原生档位。当订阅版 Luna 的 Codex 路由未公布 `off` 时，控制台只在会话允许切换引擎、型号可选、能确认唯一可用的订阅 OAuth 账号等条件满足时提供替代入口。选择该入口并保存会为当前会话指定 OpenClaw 内嵌引擎，保留网关原有的失败回退策略，回退时仍可能走 API。可在同一页恢复自动引擎和默认思考设置。

保存后控制台尝试读回设置。若提示无法确认，请重新打开选择器核对。只有网关上报了实际运行信息时，页面才显示实际渠道。已保存的 `off` 不能证明某次请求的上游推理参数或计费渠道。

## 电话、自拍和语音升级

1. 先按锁文件安装依赖。电话和自拍依赖特定 OpenClaw 2026.12.3 安装上已有的原生 Codex 桥。核对[订阅桥接入说明](patches/companion-2026.12.3/README.md)后再应用。没有这层集成时，控制台仍可独立启动。
2. 为同源 HTTPS 反代配置 `/api/companion/call` 的 WebSocket 升级，保留原站点的访问控制和来源检查。仅为 `/api/companion/selfie` 将上游读取超时放宽到 360 秒。麦克风由浏览器在拨打时请求。
3. 普通档沿用独立的 `HS_ASR_API_KEY`。Fish 使用 `FISH_API_KEY` 和音色设置，低延迟档还需要实时语音权限。可通过 `HS_COMPANION_REFERENCE` 选择自有角色参考图。将 `HS_LIVE_DAILY_SECONDS` 或 `HS_SELFIE_DAILY` 设为 0 可分别停用低延迟档或自拍。
4. 本版语音合成和试听固定使用 `s3-pro-free`。旧部署如需继续使用其他引擎，请先评估此变更。启用受控媒体时，更新工作区脚本要同步校验摘要。在「语音 → 合成」按提示同步，确认实时配置为 `fish / s3-pro-free / none`。详见[工作区脚本说明](patches/openclaw/README.md)。
5. 升级前保留整个私有 `data/`，包括小窝记录、相册和时长账本，另保留 OpenClaw 工作区中的拟人化与语音配置。不要把任何运行数据、音色凭据或参考图提交到公开仓库。

## 已有部署升级

1. 记录现有启动命令、服务环境变量和数据位置，备份当前程序与自己的配置。自定义过网页或接口的实例先比较 `public/app.js`、`public/api.js` 和 `server.mjs`，保留现有功能及其配套接口。
2. 校验发布附件，在新目录解包，运行 `npm ci --omit=dev`。沿用自己的状态目录、证书、反向代理及 `MEM_COLLECTION`、`MEM0_USER_ID`、`HOSINO_OWNER_OPENID` 等配置；若曾在程序目录下存放数据，请一并迁移自己的数据。
3. 同时更新后端与网页资源。先处理未发送的草稿，等待正在执行的控制台任务结束，再将网页控制台服务切到新目录并重启该服务。重新登录，再核对概览、线路和当前会话的模型渠道。恢复旧版时将服务切回已备份的程序和相应配置。

公开后端通过 `/api/overview` 提供本机资源，通过 `/api/link` 提供已配置的双向线路读数。`/api/host-health` 和 `/api/link/history` 属于扩展部署接口。使用公开包自带后端时，概览从旧接口读取本机 CPU、内存、磁盘、Swap 和运行时长，北京主机显示「未配置」。配置北京探测源能启用双向可达性；第二台主机资源和 24 小时历史各自需要对应的后端接口。

## 自动化验证（不调用真实模型或 QQ）

```sh
npm ci
npm test
node --test tests/startup.test.mjs
```

测试使用合成凭据、会话和用量。完整进程测试使用临时用户目录与回环模拟服务，屏蔽外部网络请求和宿主命令。非 Linux 环境用合成 `/proc/stat` 数据测试控制台启动，真实 Linux 运行与网关集成需要分别验收。

# OpenClaw 2026.12.3 主动搭话宿主补丁

这部分为 QQ 跟进插件提供受限的会话事件入口，配合本版 [gate](../gate/) 的资格检查和发送结果判定使用。仓库只包含集成片段和离线准备工具。工具不会启动或替换网关，不调用模型，也不会通过 QQ 投递消息。

## 适用范围

仅支持下表对应的三个宿主原件。加载器基线已有 QQ 保温入口，包含 `siteWarmRegistrationFull`、`qqIssuerFilePath` 和对 `site-qq-warm-admission.mjs` 的依赖。普通 npm 安装、不同构建以及已经应用部分变更的文件可能同名，仍须核对 SHA-256。工具按原始字节校验，不自动替换换行、安装依赖或猜测其他版本的接入点。

| LOCAL_DIST 下的原件 | 输入 SHA-256 |
| --- | --- |
| `loader-runtime-load-DRVSLrfM.mjs` | `89a847960417bf8ddec997d7fcd7cdef7ce8d4dec320c2dc79cda8c77cd05616` |
| `openclaw-tools-BY9JYZsY.mjs` | `4d00ea7229932c5d5a8ba42a2099c52b69a5bcb5114a1c0b53b22e804d839bf3` |
| `message-action-runner-CZTvCtTg.mjs` | `44955ea7b6cd8968255364a5c6603f414657382c3b35b680b02f0fbc1039129b` |

使用安装者自行确认的 `LOCAL_GATE` 离线副本。工具仅读取以下两个文件中的固定单行声明，不执行插件代码，也不搜索本机的其他配置。

- `index.js` 中的 `QQ_STABLE_WRAPPER_GROUP_KEYS` 必须用原版 `new Set([...])` 声明，包含两个不同的 `agent:main:qqbot:group:` 会话键，后缀为 32 位小写十六进制。
- `private-companion.mjs` 中的 `export const OWNER` 必须已配置为 32 位十六进制。两项声明均只允许出现一次。拒绝缺失、全零、身份重复及未填写的模板。

这两份文件用于提取本地授权范围。宿主工具不会校验其余插件逻辑，插件本身须另行完成同版补丁的校验。授权变动后，从保留的宿主原件重新生成，核对本地权限和实际会话，避免沿用旧范围。

## 在开发机准备

在仓库根目录使用项目要求的 Node.js 版本。将下列目录名换成自己的本机路径。`NEW_HOST` 的父目录须已存在，输出目录须全新且位于两个输入目录之外。前两行可先单独执行。

```sh
node --test tests/qq-hb-host*.test.mjs
node patches/qq-heartbeat-2026.12.3/host/prepare.mjs --check LOCAL_DIST LOCAL_GATE
node patches/qq-heartbeat-2026.12.3/host/prepare.mjs LOCAL_DIST LOCAL_GATE NEW_HOST
```

`--check` 在内存中执行全部三份转换及逆向还原校验。最后一行写出三个同名候选文件，再写入 `manifest.json`。清单中每项的 `before` 为原件摘要，`normalized` 为填入本地身份前的候选摘要，`after` 和 `bytes` 为本机实际输出的摘要与长度。可用下表核对非身份部分。

| 候选 | 规范化 SHA-256 |
| --- | --- |
| 加载器 | `7f1a7fc177d56d0fee934c09aa274f42302b91d6360f5fcd87cdc7e2a340d980` |
| 工具 | `e7eb0ed04351c3dbb0ac9c84e0009d16dcec4b5778ff79bc30efc8dcc99f4b3a` |
| 消息路由 | `65db6c29623fdd52af00cfef2f2c8f5f224cb52175829b10deed92d5ad10e4aa` |

只有加载器会把 [hunks.mjs](hunks.mjs) 的 `identitySlot` 换成三个本地身份转小写后的 SHA-256。其余两项的 `normalized` 与 `after` 相同。工具逐一核对集成点、生成内容、逆向恢复、输入复读及落盘内容。失败后停止使用本次输出，保留原件，核对差异后更换全新的输出路径。候选和本地清单均须私下保管，勿提交到公开仓库。

## 运行时边界和验收

- 运行端限 Linux。完整启用的跟进插件必须来自宿主包内 `site/qq-group-followup-gate/index.js` 的真实路径。插件目录和入口文件均须由 root 所有，组及其他用户不可写。依赖原有 QQ 通道、权限守卫和插件钩子。仅支持 `main` 智能体、默认 QQ 账号和已有会话。多账号或权限形态不匹配时停止。
- 插件调用 `api.runtime.system.qqProactiveEvent.prepare({sessionKey, signal})`，取得 `{eventId, sessionId, start, bind}`。宿主复核会话、现行群权限或主人白名单及工具交集。准备限时 15 秒，启动后群聊限 60 秒，私聊限 90 秒。插件退出、取消、会话变更或授权失效都会阻断后续调用。
- 事件固定为 `deliver:false`，绑定同一回合后最多允许一次经原有审批与插件复核的纯文字发送。受控 QQ 事件单独关闭自动引用，避免计时事件号被当作平台消息号。显式引用、媒体和非预期目标仍交给跟进插件拒绝。正常会话和其他渠道沿用原来的引用规则。
- 离线测试使用合成会话和回执。部署前先确认同版插件与三件宿主候选一致，备份原件，按安装环境的完整性校验与维护流程成组更新或回退。新进程首次自然扫描、策略检查、回合执行和平台送达须分别核验。仅有队列接纳、回合完成或进入平台调用都不能证明已送达。

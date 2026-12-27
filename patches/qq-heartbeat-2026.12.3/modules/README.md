# QQ 群聊和私聊主动搭话模块

适用于 [v2026.12.26 拟人化补丁](../../qq-conversation-2026.12.3/README.md) 的两个输出模块。工具只在开发机生成候选，保留输入里的身份、称呼、原有话术和普通消息处理逻辑。它不读取用户设置，不启动服务，不调用模型或 QQ。

## 生成候选

从仓库根目录运行。将已安装版本的 `fun-context.mjs` 和 `private-companion.mjs` 放在开发机的 `INPUT_GATE` 目录下。

```sh
node patches/qq-heartbeat-2026.12.3/modules/prepare.mjs INPUT_GATE NEW_OUTPUT
node --check NEW_OUTPUT/fun-context.mjs
node --check NEW_OUTPUT/private-companion.mjs
```

安装版以 v2026.12.26 的同一对输出模块为基线。校验时先统一换行，再按群聊、私聊文件中的出现顺序，为每个不同的 32 位十六进制身份编号，对两份规范化内容一起计算 SHA-256。允许不同实例使用自己的身份值，重复出现的同一身份须保持一致，两个 OWNER 声明须使用大写。编号仅用于比对，工具会逐一核对输出保留原始身份值和大小写。公开模板仍按两个固定摘要校验。

除这些身份值和换行外，其他内容必须与对应版本一致。混版、重复应用、逻辑变更、文件链接或身份关系不一致都会被拒绝。若基线不匹配，请先在本机逐段核对差异，保留现有权限和实例配置。

`NEW_OUTPUT` 必须是输入目录以外、尚不存在的目录，父目录应由维护者独占并已存在。工具会写出两个同名模块和 `manifest.json`。清单里的 `profile` 为 `installed` 或 `templates`，`bases` 记录输入原始字节摘要，`digests` 记录输出摘要。输出统一使用 LF。安装版候选含原件中的个性化信息，只留在本机受控目录，不要上传。

## 用公开模板离线检查

未填写身份的仓库模板需要先通过上版工具。以下路径用于离线验证，不可把模板输出覆盖到已安装的插件上。

```sh
node patches/qq-conversation-2026.12.3/upgrade.mjs --legacy-templates patches/openclaw/plugins/qq-group-followup-gate PRIOR_OUTPUT
node patches/qq-heartbeat-2026.12.3/modules/prepare.mjs PRIOR_OUTPUT/gate TEMPLATE_OUTPUT
node --test tests/qq-hb-modules.test.mjs
```

## 运行边界

- 正式使用还需要同版 [插件入口](../gate/README.md) 和 [宿主补丁](../host/README.md)。群聊只检查入口提供的支持范围，场景无效时禁止主动发言。私聊暂停时不因定时扫描创建或刷新状态。
- 定时扫描、完成策略检查、实际执行、取用提示和平台确认是不同阶段。普通消息的回执不能给主动任务记账。已尝试提交但没有确认的任务保留未知状态，当天不自动重试，也不计入成功额度。
- 早安受开始时间和早安时段共同限制。等待适配器后会再次检查权限、场景和群内活动。
- 生成工具不会更新运行中的文件或重新签发清单。集成前请在开发机核对两个模块、入口和宿主版本。回退时保留本地原件和原清单，按原配套版本整体恢复。

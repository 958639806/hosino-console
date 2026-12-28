# QQ 群收件与首段计时

`qq-ingress.cjs` 是可选的连接器适配模块。它默认关闭，提供 `received` 和 `first-partial` 两个观察点。模块没有安装器，不修改 QQ SDK、授权、队列、消息内容或发送流程。若当前连接器已经输出下述事件，请沿用现有实现。两个观察器同时记录同一来源会让宿主匹配出现歧义。

## 先检查现有环境

| 证据 | 来源和限制 |
| --- | --- |
| 收到消息、首段 | 旧版 [QQ 2.0.4 补丁](../../openclaw/patches/qqbot-2.0.4.diff) 中的 `__qqLatencyLog`、收件中间件及 `onPartialReply` 已有两个观察点。该包针对 2026.9.8。12.3 的[拟人化升级工具](../../qq-conversation-2026.12.3/prepare.mjs) 没有新增这两个观察点。 |
| 队列、发送 | 旧版 QQ 补丁另有 `[qq-queue]` 的 `preflight-end/acquired`、`qq-send-ok` 及发送账本。此模块不生成这些信息。首段不能证明 QQ 已发送。 |
| 主任务 | 网关须支持按会话和运行 ID 调用 `audit.list` 并返回完整的 `events`。仅有方法名无法证明兼容。当前解析器要求不足 32 项、无下一页，恰有同会话同运行 ID 的两项 `agent_run`，分别是 `agent.run.started/started` 和 `agent.run.finished/succeeded`，时间取毫秒 `occurredAt`。 |
| 本机日志 | 主任务细分要求本机回环网关、Linux 同用户可读的 `openclaw-gateway.service` 用户单元 journal，含原始时间、UID、PID、启动 ID 和单元调用 ID。独立的文件日志由 [console-logs.mjs](../../../console-logs.mjs) 读取。缺少其中一个来源时，保留另一个来源能单独证明的部分。 |
| 原生回合 | 中继和原生交接细分另需可信的 `gpt-6-luna` 助手镜像。其 `__openclaw.mirrorOrigin` 为 `codex-app-server`，`mirrorIdentity` 为 `<turnUUID>:assistant`，去重键为 `codex-app-server:<threadUUID>:<turnUUID>:assistant`。用户侧如有原生镜像也必须一致。旧 Codex 补丁中读取相关字段的代码无法证明新主机会产生这些字段。 |
| 可选细分 | 旧 [Codex 补丁](../../openclaw/patches/codex-2026.9.8.diff) 有受慢日志阈值限制的 `native-turn-handoff`。工具慢日志还需要对应版本的 `qqFilter` 字段，历史和线程细分分别依赖上下文和运行时日志。仅接入收件模块不会生成这些证据。 |

最终条件见 [qq-host-phases.mjs](../../../qq-host-phases.mjs) 和 [qq-reply-timing.mjs](../../../qq-reply-timing.mjs)。网页只对单一可归属的回复按需读取宿主信息。历史必须保留主账号、会话 ID、双方 `__openclaw.runId` 及入站 `__openclaw.transport.messageId` 的关联。历史记录、审计与日志不完整时保留未知，不能按正文、邻近时间或匿名阶段编号猜测。

## 接入自己的连接器

以下函数属于本目录的适配接口。调用方须在自己的连接器中确认下列事实。缺少可信来源或无法在收件时确定绑定关系时，请保持关闭。

1. 每个连接器实例只创建一个观察器。传给 `createQqIngress` 的 `allowedGroups` 是本地明确授权的一到两个群，使用 32 位小写十六进制字符串，前六位不得相同。指定 `limit` 为 1 至 20 个来源，`expiresAt` 为 24 小时内的截止时间，使用 Unix 毫秒。两者任一到达即不再接收新来源。已经开始的回合仍受截止时间限制。
2. 宿主提供同步的 `isCurrent(source, dispatch)`，从宿主已有的授权与去重状态确认本次来源真实、仍获授权且未取消、重放、重试或合并。收件时第二个参数是 `undefined`，首段时还要核对活动回合。只有布尔值 `true` 通过。切勿将来自聊天内容的字段当作授权依据。
3. 收件时调用 `received(source)`。传入冻结的元数据对象，字段为 `kind="external-user-text"`、`channel="qqbot"`、`accountId="default"`、`groupId`、`sessionKey="agent:main:qqbot:group:<groupId>"`、`fresh=true`、`generation` 以及相同的 `runId` 与 `messageId`。其中 `generation` 是宿主提供的非空回合标记。只对有明确 `ROBOT` 来源 ID 的真实用户文字执行。若只能在稍后的分派阶段确认身份，不要把该时刻冒充收件时间。
4. 原有插件收到非空文字片段时调用 `firstPartial(source, dispatch, hasText)`。前两个参数必须是原收件对象和冻结的分派元数据。后者持有同一 `source` 引用及独立核对过的 `accountId`、`sessionKey`、`runId`、`generation`。从原回调已取得的文本判断 `hasText`，只传布尔值。原回调的参数、返回值、异常及执行顺序由连接器保留。每个来源最多记录一次首次非空回调。
5. 在取消、失败或结束时调用 `cancel(source)`。卸载时调用 `stop()`。实例在采样期内拒绝重复 ID，并取消该 ID 尚未完成的首段观察。已经写入的记录无法撤销。跨实例重放仍依赖宿主自身去重和完整审计，观察器不维护持久索引。

`writeLine(message)` 接收整条日志。使用已有的同步、受限本机日志通道，保留一次且仅一次下列前缀。如果日志框架会自动加账号前缀，须在适配层避免重复。journal 的记录应来自同一网关进程。不要把这些日志发到聊天、浏览器或公开仓库。

```text
[qqbot] [default] [qq-latency] id=ROBOT-demo-1 group=aaaaaa phase=received elapsedMs=0
[qqbot] [default] [qq-latency] id=ROBOT-demo-1 group=aaaaaa phase=first-partial elapsedMs=1700
```

**日志包含完整原始消息 ID 和群标识前六位。** 这是现有解析器的关联条件。仅在允许记录这些元数据的环境启用。无法满足时请保留关闭状态。日志不含正文、完整群标识、会话键或回合标记。收件事件的 `elapsedMs` 包括同步授权检查的耗时，检查超过 50 毫秒时放弃该样本。首段计时止于原插件的回调入口，和模型首个 token、QQ 发送确认各自独立。

## 离线演示

在控制台仓库根目录使用 Node.js 24.21 或更高版本运行以下命令。

```sh
node --test patches/qq-reply-timing-2026.12.3/ingress/ingress.test.mjs
```

[演示与断言](ingress.test.mjs) 在内存构造两轮交错到达的同群消息，调用真实控制台文件解码器、宿主解析器和回合关联逻辑。两轮的收件至首段分别为 1800 和 1450 毫秒。文件系统读取、journal 和审计均由合成输入替代。测试不连接 QQ 或网关，不代表任何指定网关版本已完成安装或线上验收。

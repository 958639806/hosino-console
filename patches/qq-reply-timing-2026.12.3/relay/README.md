# QQ 文字中继首字计时

[qq-first120.mjs](./qq-first120.mjs) 为已有的 WebSocket 中继提供一个可选观察器，对接仓库根目录的 [qq-host-phases.mjs](../../../qq-host-phases.mjs)。它沿用 `[qq-first120]` v1 的 14 项时间偏移和两项回合摘要。只用 Node.js 内置模块，按本仓库 Node.js 版本运行。

## 适用范围

需要已有中继提供经授权的用户消息、原生回合、同轮响应流和本机回传成功回调。公开仓库未附这套 2026.12.3 宿主。旧版补丁中的同名事件不足以绑定这几个对象。此目录不能直接覆盖原版 OpenClaw，也不会修改路由、请求、压缩、权限或模型设置。

网页还依赖同一网关进程的 QQ 收件日志、主任务审计和原生助手镜像。浏览器不读取原始日志。缺少任一绑定时保留缺失状态，不用时间相近的另一条记录补齐。

## 宿主接入

在网关内初始化一个实例，全程复用。参数由本机管理员指定。不要从请求体、聊天内容或网页查询参数中接受允许群、截止时间或授权结果。

```js
import { createQqFirst120 } from "./qq-first120.mjs";

export function attachTiming({ allowedGroups, expiresAt, host }) {
  return createQqFirst120({
    allowedGroups,
    expiresAt,
    isCurrent: (source, dispatch) => host.isCurrent(source, dispatch),
    writeLine: line => console.info(line),
  });
}
```

- `allowedGroups` 使用明确允许的群 ID 数组，每项为 32 位小写十六进制。还须通过宿主本身的现行群权限检查。缺省不开启。截止时间 `expiresAt` 为 Unix 毫秒，和实例启动后 4 小时取较早者。最多登记 8 次，失败和撤销也计入。单轮最长 180 秒，计时结束不自动续期。
- `host.isCurrent(source, dispatch)` 必须依据宿主已有的登记表、用户消息回执、路由和实时授权状态同步确认这两个**原始对象**仍属于同一有效回合。撤回、重试冲突、路由切换、代次改变、权限丢失或身份不明都应返回 `false` 并通知撤销。只有布尔值 `true` 有效。不要用恒真函数替代授权检查。
- 默认使用同步的 `performance.now()` 与 `Date.now()`。如在离线环境注入 `now` 或 `wall`，须同步返回单调毫秒数或 Unix 整数毫秒。任一时钟返回 Promise 时停用采样，模块会接住其拒绝结果。
- 宿主先确认是真实外部用户的普通群文字，排除媒体、私聊、内部任务、隐身、续跑、子任务、预热和非生成请求。只接入既有会话选择为 `off` 的 `gpt-6-luna` 主回合。此选择只限定采样范围。顶层请求的 effort、日志标签和推理用量为零都不能证明实际思考档位。
- 为已授权对象提供下表中的冻结快照，使用 `Object.freeze` 和普通数据属性。可由宿主用 WeakMap 把快照绑定到已有原件。不要放入正文、密钥、请求头或整份请求。每次回调传同一份 `dispatch`。两个 `signal` 均为宿主已有的 AbortSignal，任一撤销立即丢弃样本。

| 对象 | 必需字段 |
| --- | --- |
| `source` | `kind="external-user-text"`、`channel="qqbot"`、`accountId="default"`、`groupId`、`sessionKey="agent:main:qqbot:group:"+groupId`、`thinking="off"`、`runId`、`messageId`、`threadId`、`generation`、`signal` |
| `dispatch` | `source` 为上述对象本身，`kind="turn"`、`protocol="websocket"`、`model="gpt-6-luna"`、`runId`、`threadId`、`generation`、`turnId`、`signal` |

`source.messageId` 须等于原始 `ROBOT` 开头的 `runId`。两边的 `runId`、`threadId`、`generation` 须一致，`generation` 为非空字符串。`threadId` 必须是助手镜像所属线程的标准连字符 UUID，十六进制字母可大写或小写，两侧需逐字一致。原生 `turnId` 是助手镜像里的小写 UUID。非法标识不占采样名额。宿主应在发出请求和释放授权之间保留有效关联，不能只凭连接、时刻或用户文本认定回合。

[可执行示例](./tests/integration.test.mjs) 的 `forward` 函数展示所有接入点。[合成夹具](./tests/fixtures.mjs) 提供快照格式、单调时钟和事件序列。按以下顺序把观察调用放到原流程中，始终保留宿主自己的校验和错误处理。

1. 本机收到原生请求和开始准备时，分别记录同一进程的 `performance.now()` 值 `received`、`prepareStart`。准备并验证完成后调用 `timing.prepared(source, dispatch, { received, prepareStart })`。
2. 等待上传许可前后依次调用 `timing.mark(dispatch, "uploadWait")` 和 `timing.mark(dispatch, "uploadReady")`。实际发送前调用 `timing.mark(dispatch, "send", { bytes, compressedRequested })`。这里记录未压缩帧的应用层字节数和实际请求压缩的布尔值，字节数范围为 1 到 33554432。
3. 在发送成功回调调用 `timing.mark(dispatch, "sent")`。按接收顺序对每个已解析的上游事件调用 `timing.event(dispatch, decoded)`。宿主应先保证事件来自该请求且连接没有混流。未解码、遗漏、归属不清或出错的帧应调用 `timing.cancel(dispatch)`，不要跳过后继续计时。
4. 在成功终态已回传给本机原生客户端的回调调用 `timing.mark(dispatch, "delivered")`。两次成功回调都到达才记录，允许发送回调晚到。此处不证明已向 QQ 发送。异常、断开或放弃时调用 `timing.cancel(dispatch)`，并在两个回调结束后照常释放宿主资源。

## 输出与停用

只输出一行 `[qq-first120] ` 加紧凑 JSON，交给网关当前的本机日志输出。来源和原生回合各取原 ID 的 UTF-8 SHA-256 前 16 位小写十六进制。这些摘要可用于同轮关联，仍需限制日志访问。输出还包括序号、估计墙钟时间、请求大小、压缩标记、事件完整性、可用的服务端耗时、用量及服务档。无正文、正文摘要、原始标识、群号或思考档位。

偏移均以本机收帧为零点，单位为毫秒。顺序为准备开始、准备完成、上传等待、上传就绪、发送、发送回调、首事件、响应创建、进行中、助手消息项、首个非空文本增量、消息项完成、成功终态、本机回传。发送回调可以晚于首事件。墙钟漂移时保留相对值，绝对时间为 `null`。

仅处理每轮至多 128 个已解析事件和单条助手文本，最多 65536 个 UTF-16 码元。增量与完成文本在内存里比对。缺失或不完整时 `partial=true` 且首字偏移为 `null`。错序、多个输出项、身份矛盾、非文字事件或撤销时保守丢弃。可选服务端指标独立记账，不加到中继时长上。

调用 `timing.stop()` 立即停用并清除在途样本。永久撤下时移除观察器初始化和各观察调用，保留原有授权、收发及清理流程。模块不创建计时器、连接、持久文件或服务。

在仓库根目录运行离线验收。使用合成事件和真实控制台读取器，不访问网关、平台、系统日志或模型。

```sh
node --test patches/qq-reply-timing-2026.12.3/relay/tests/*.test.mjs
```

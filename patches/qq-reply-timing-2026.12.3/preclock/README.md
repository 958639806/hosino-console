# QQ 群聊启动前准备与历史预读

「回复过程」里的「启动前准备」把收到消息后、主任务启动前的一段工作分成 22 项。「历史准备」单独记录已有的历史预读。两段可能交叠，不能把它们相加，也不能用预读耗时代替原生请求交接中的首次历史读取。

[观察模块](./qq-preclock.mjs) 提供给可以修改消息处理流程的宿主维护者。它默认关闭，没有安装器。目录名说明配套的协议版本，无法保证各个 OpenClaw 构建都有这些回调。若网关已经记录 `[qq-preclock128]` 或 `[qq-history-fast-v1]`，请保留原有记录器，只接入缺失的一路。重复记录会影响同轮核对。

## 1. 先确认能核对同一轮回复

- 使用主代理 `main` 和 QQ 主账号 `default` 的外部用户群聊文字回合。先核对[收件观察点](../ingress/README.md)、历史中的来源标识和主任务成功审计。
- 这两行新记录要由原网关进程写入自己的本机系统日志。控制台还要核对收件记录、群会话、运行标识、进程、系统启动及服务实例。旁路进程输出、相近的时间或相同的消息内容都不足以建立对应关系。
- 需要复用宿主已核实的来源对象和权限状态。无法区分重试、重放、合并、内部任务或授权已撤销的情况时，请保持关闭。没有历史预读逻辑的宿主可只观察启动前准备。

## 2. 每个网关实例创建一次

以下变量和回调由宿主提供。沿用已有的授权群集合、截止时间和本机日志通道。不要根据聊天内容决定采样范围，也不要给每条消息创建一个新实例。

```js
import { createQqPreclock } from "./qq-preclock.mjs"

const timing = createQqPreclock({
  allowedGroups: approvedGroupIds,
  expiresAt: approvedEndTimeMs,
  limit: sampleCount,
  isCurrent: checkCurrentGroupTurn,
  writeLine: writeLocalJournalMessage
})
```

| 参数 | 接入要求 |
| --- | --- |
| `allowedGroups` | 本地批准的 1 至 2 个群标识，各为 32 位小写十六进制，前 6 位互不相同。使用群会话键末段 |
| `expiresAt` | 绝对截止时间，Unix 毫秒整数。创建时剩余时间须大于零且不超过 4 小时 |
| `limit` | 1 至 8 的整数。启动前准备和历史预读各自计数，各群共享所在一路的额度 |
| `isCurrent(source)` | 只读的同步检查。仅在该来源仍属于原回合、仍在授权范围且没有取消、重试或改派时返回布尔值 `true` |
| `writeLine(message)` | 使用现有的受限本机日志通道，按原样写入单行消息，避免重复前缀、换行、缩进或附加字段 |
| `now`、`wall` | 通常省略。默认分别使用单调时钟 `performance.now()` 和 Unix 毫秒时钟 `Date.now()`。离线测试可传入同步函数替代两者 |

计数从合格观察开始时扣除。取消、出错或未完成都不退回。到达额度后已登记的样本仍可在截止前完成。截止时间、单调时钟计算出的最长寿命以先到者为准。时钟回退或失效会关闭观察。进程重新加载会重新计数，绝对截止时间应保持原值。

## 3. 从原回合传递同一个来源对象

复用连接器在收件时冻结的元数据对象 `source`，所有调用传入同一个对象引用。生成和绑定对象的环节应已有权限、来源和去重检查。无需把消息正文、历史内容、工具参数、用户资料或授权数据放入快照。

| 字段 | 值 |
| --- | --- |
| `kind`、`channel`、`accountId` | 依次为 `external-user-text`、`qqbot`、`default` |
| `groupId`、`sessionKey` | 已批准群标识和对应的 `agent:main:qqbot:group:<群标识>` |
| `messageId`、`runId` | 两者逐字一致，使用原始入站标识。以 `ROBOT` 开头，共 6 至 256 个字符，后缀使用英文字母、数字及 `._:+/=-` |
| `fresh`、`generation` | 已核实本轮为新来源，`fresh` 为布尔值 `true`，`generation` 为宿主分配的非空回合标记，最长 512 个字符 |
| `signal` | 可选的原回合 `AbortSignal`。省略时仍由 `isCurrent` 核对撤销状态 |

字段应为对象自身的数据属性。模块拒绝代理对象和所需字段的访问器。若请求改派、不同处理链无法共用该对象，或运行状态失去可信关联，调用 `timing.cancel(source)`。不要按群名、时间或文字重新拼接来源。

## 4. 在真实完成点记录启动前的 22 段

在宿主开始准备消息来源之前调用一次 `timing.begin(source)`。下表每行都在对应工作完成后调用 `timing.mark(source, "字段名")`。这一项的起点是上一个观察点，首项的起点是 `begin`。每段包含两次记录之间的全部等待和执行时间，不能据此推算单个函数的 CPU 用时。

| 顺序 | 字段 | 在宿主已有流程中的位置 |
| ---: | --- | --- |
| 1 | `sourceMs` | 入站消息已转换为本轮解析所需的来源与输入对象 |
| 2 | `scopeMs` | 已判定消息渠道、会话范围及处理上下文 |
| 3 | `workspaceMs` | 已完成本轮工作区定位和准备 |
| 4 | `mediaMs` | 已完成入口处的媒体与链接预处理 |
| 5 | `sessionMs` | 会话初始化及现有状态读取已完成 |
| 6 | `modelMs` | 已确定本轮模型与提供方 |
| 7 | `directivesMs` | 消息指令解析已结束 |
| 8 | `inlineMs` | 内联操作处理完毕，确认仍走正常回复流程 |
| 9 | `resolverTailMs` | 已完成解析末段，得到最终交给执行层的消息与会话参数 |
| 10 | `rebindMs` | 执行层已重新核对并绑定原始消息来源 |
| 11 | `preparedMs` | 已判定是否存在预备好的运行上下文 |
| 12 | `runtimeScopeMs` | 已完成预备运行环境和许可范围的处理。明确跳过该分支时使用下面的专用调用 |
| 13 | `admissionMs` | 已确定队列准入与线程处理方式 |
| 14 | `skillsMs` | 已获得本轮使用的技能快照 |
| 15 | `thinkingMs` | 已完成模型思考能力与相关参数检查 |
| 16 | `embeddedMs` | 内置执行器已可供本轮使用 |
| 17 | `accountMs` | 已完成本轮所用授权账号的选择 |
| 18 | `runnerMs` | 任务运行器已加载 |
| 19 | `queuePromptMs` | 本阶段排队和提示词组装已完成 |
| 20 | `routeMs` | 已完成回复路由和相关权限处理 |
| 21 | `imagesMs` | 已完成本轮模型输入所需图片的读取或对应分支判断 |
| 22 | `cronMs` | 已完成消息记录及定时任务权限核对，即将启动主任务 |

第 12 项只有在宿主明确跳过这一分支时，才用 `timing.skipRuntime(source)` 代替这一次 `mark`。它会保留 `runtimeScopeMs: null`，这段间隔中其他工作的耗时显示为未细分。实际计时得出的零仍是零。其余位置缺失、重复或乱序都会使这一路失去有效读数。若宿主缺少对应的完成点，请跳过该路，避免用循环补齐或按比例拆分。

下列片段展示如何把调用插入已有逻辑。以 `existing` 开头的名称代表宿主已有代码，保留原先的同步或异步方式、参数、分支、返回值和异常处理。

```js
timing.begin(source)
const input = existingPrepareSource()
timing.mark(source, "sourceMs")
const scope = existingResolveScope(input)
timing.mark(source, "scopeMs")

// Keep stages 3–10 at their original completion points.
const prepared = existingPreparedContext(scope)
timing.mark(source, "preparedMs")
if (prepared) {
  existingApplyRuntimeScope(prepared)
  timing.mark(source, "runtimeScopeMs")
} else {
  timing.skipRuntime(source)
}
// Continue at stages 13–22, without changing host control flow.
```

最后一个标记自动完成该路。整段最长 120 秒。`preclockFields` 导出的冻结数组方便核对字段顺序和编写合成测试。

## 5. 独立观察历史预读

仅当宿主本来就会准备历史并能核对最终采用结果时接入。开始准备前调用 `timing.beginHistory(source)`。在宿主已经作出最终决定的回调里调用 `timing.finishHistory(source, coldAccepted, hotAccepted)`。这两个观察点可以与上表交错，不能为采样多读一次历史。

| 冷路径被采用 | 热路径被采用 | 含义 |
| --- | --- | --- |
| `true` | `false` | 宿主采用冷路径准备结果 |
| `false` | `true` | 宿主采用热路径准备结果 |
| `false` | `false` | 宿主明确两种结果都未采用 |

只传入实际采用结果。仅知道缓存命中、请求已启动或操作完成时，无法确认是否采用，跳过结束记录。两者同时为真、非布尔值、重复完成或用时超过 180 秒不会生成新的有效记录。历史观察不依赖 22 段全部成功。

## 6. 核对、停用和移除

- 在宿主确认该轮失败、取消、改派或不再处理时调用 `timing.cancel(source)`。正常结束时，在相关回调都已完成后也可以调用。取消会丢弃两路未完成的样本，无法撤回已经写入的日志。
- `timing.stop()` 可立即关闭整个实例。长期停用时移除观察调用和初始化代码，保留原有的权限检查、消息处理和清理逻辑。模块不开启网络连接、后台定时器或独立服务，也不创建持久文件。
- 每个观察点都重新检查宿主授权，回调需保持轻量。检查超过 30 毫秒、采样期间两种时钟的时长差超过 100 毫秒、撤销或回调异常时放弃对应读数。写日志失败不会重试。宿主无需等待诊断输出。
- 输出由 `[qq-preclock128] ` 或 `[qq-history-fast-v1] ` 和紧凑 JSON 组成。前者包含版本 1、`sourceHash`、起始 Unix 毫秒 `wall`、`totalMs` 和 22 个分段。后者包含 `sourceH`、`coldAccepted`、`hotAccepted` 和 `elapsedMs`。两个来源字段都使用原始运行标识 UTF-8 字节的 SHA-256 前 16 个小写十六进制字符。它们可关联同一轮，日志仍须限制访问。
- [分段读取器](../../../qq-preclock.mjs) 和[宿主读取器](../../../qq-host-phases.mjs) 还会检查来源、时窗和各段合计。只有部分证据时只展示能核实的读数。以已有的群聊文字回复打开「回复过程」即可检查，不必为验证另发消息。

在包含控制台源码和本目录的仓库根目录使用 Node.js 24.21 或更高版本运行以下命令。

```sh
node --unhandled-rejections=strict --test patches/qq-reply-timing-2026.12.3/preclock/preclock.test.mjs
```

[离线测试](./preclock.test.mjs) 使用合成时钟、合成来源和真实读取器，覆盖交错回合、额度、取消、时钟异常、顺序错误和回调失败。它不访问网关、真实系统日志、QQ 或模型。

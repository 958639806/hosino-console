# QQ 群聊等待计时

[qq-wait.cjs](qq-wait.cjs) 提供两个可分开使用的观察器，默认关闭。它们只读取宿主已掌握的身份、队列状态和时钟。模块不调度任务、不创建连接、不发送消息，也不会改写已有日志或历史记录。接入点由连接器或网关维护者在自己的代码中绑定。

| 控制台中的问题 | 观察范围 | 输出位置 |
| --- | --- | --- |
| QQ SDK 获得准入前等了多久 | 从 SDK 开始预检等待，到这一条输入实际获准 | SDK 现有的本地结构化文件日志 |
| 同群前一轮是否占着队列 | 从当前输入被同群邮箱接纳，到它最终获选。记录总等待、其他任务占用和其余等待 | 网关进程现有的 journal 日志 |

这两个阶段的起止点不同。请分开查看，避免把分项重复加进主任务启动前的总耗时。“其余等待”只表达没有被其他占用覆盖的部分，不能单独证明模型、网络或调度器慢。

## 先看已有的记录

1. 如果已有可匹配的 `mailbox-selected` 或 SDK `preflight-end` 精确记录，继续使用原记录器。单次恰好为整数也可能是精确采样，是否取整应查写日志的位置。
2. 缺少某一类记录时，只在该类观察器的配置里显式设置 `coverage: "missing"`。模块不会扫描日志来猜当前宿主装了什么。
3. 如果 SDK 只在写日志时取整且原始小数仍在，可选 `coverage: "rounded"`，只替换本次计算的日志字段。已经丢失的精度不能补算。
4. 覆盖情况不明、已有精确采集、无法确定输入归属或没有接入授权时，省略 `coverage` 或传 `enabled: false`。这种情况下没有额外输出。两个观察器分别配置，不需要同时开启。

## 安装与配置

使用 Node.js 24.21 或以上版本，无额外依赖。先保存宿主原件并核对当前版本。在本地把 `qq-wait.cjs` 放在接入代码旁，按需要从 CommonJS 引入或在 ES 模块中使用具名导入。保留原来的授权、去重、取消和队列处理。通过本地验证后，按自己宿主的更新流程加载模块。复制文件到控制台目录不会自动启用网关采样。

以下变量由宿主提供。示例仅适用于已核实两类记录都缺失的情形。每个进程中，每类观察器只创建一个实例，并由所有相关队列共享。

```js
import {createQqMailbox, createQqPreflight} from "./qq-wait.cjs";

const options = {allowedGroups, limit, expiresAt, isCurrent};
const mailboxClock = createQqMailbox({...options, coverage:"missing", writeLine:writeJournal});
const sdkClock = createQqPreflight({...options, coverage:"missing", writeLine:writeSdkLog});
```

| 参数 | 由宿主提供的值 |
| --- | --- |
| `allowedGroups` | 明确授权的一到两个群，各为 32 位小写十六进制字符串，前六位不得相同。完整群标识需匹配，通配符无效。 |
| `limit` | 每个实例允许接纳 1 至 20 个不同来源。开始后即占额度，取消、重复或低于记录阈值都不返还。用完后不再接纳新来源。 |
| `expiresAt` | 指定未来 24 小时内的截止时刻，单位为 Unix 毫秒。墙钟或单调计时先到期即停止，也会拦下尚未输出的来源。 |
| `isCurrent(source, dispatch)` | 同步检查宿主的实际准入、去重、取消状态及会话归属。开始时第二个参数为 `undefined`，结束时须同时核对实际分派。仅严格返回布尔值 `true` 才通过。重试、回放、合并多条输入、非用户消息和归属不清的回合应拒绝。 |
| `writeLine(message)` | 交给宿主已有的同步、受限本地日志接口。模块已生成完整一行。避免二次加前缀、再次序列化整行、额外输出原始对象或重复记录。仅替换旧整数的模式不调用此函数。 |
| `now()`、`wall()` | 可选同步时钟。默认分别为单调毫秒 `performance.now()` 和整数毫秒 `Date.now()`，测试可注入同一时间基准。 |

### 复用已有的收件身份

可以与[收件和首段观察器](../ingress/README.md)共用相同的冻结元数据对象。由可信宿主从真实外部群聊文字提取，不传聊天正文、附件、请求头或完整任务对象。

- `source` 使用自有只读数据字段。要求 `kind` 为 `external-user-text`，`channel` 为 `qqbot`，`accountId` 为 `default`，`fresh` 为 `true`。另带原始 `groupId`、与它对应的完整 `sessionKey`、相同的 `runId` 和 `messageId`，以及非空的 `generation`。会话键由 `agent:main:qqbot:group:` 加完整群标识构成。来源 ID 沿用收件模块的 `ROBOT` 格式。
- `dispatch` 也应冻结，含宿主从本次实际获准或获选对象独立核实的 `runId`、`sessionKey`、`accountId`、`generation`。其中 `source` 字段必须指向原来的对象。不可只复制一遍收件字段来代替核对。
- 两种观察器可以共用 `source`。若两个阶段的分派对象不同，在各自调用结束回调前分别创建对应的冻结 `dispatch`。如果在某阶段还不能确认来源或分派身份，就跳过这个阶段。

## SDK 预检的接入位置

在连接器既有的预检等待起点调用 `sdkClock.begin(source)`。到等待结束的原回调中调用 `sdkClock.end(source, dispatch, disposition)`。必须传入宿主的真实结果，仅 `acquired` 会生成计时。失败、取消或早退时调用 `sdkClock.cancel(source)`。保留原队列逻辑的返回值、异常和调用顺序，无需增加等待或异步任务。

缺失模式输出一条带 `[qqbot] [default] [qq-queue]` 前缀的记录。文件日志应由已有框架附上事件时间，并将完整消息放到控制台能读取的字段。内容固定为版本 1、SDK 层、`preflight-end`、`acquired`、来源与目标的短摘要以及单调时钟差 `waitMs`。零和不足一毫秒的差值均会保留。

### 已经有整数日志时

只创建下面这个 SDK 实例，保留原有的日志调用。等待开始时仍调用一次 `begin`。在同一次获准、原记录即将写入时计算字段。

```js
const sdkClock = createQqPreflight({...options, coverage:"rounded"});
// At the existing preflight wait boundary:
sdkClock.begin(source);
// In the existing completion callback, use only for the log field:
const waitMs = sdkClock.end(source, dispatch, disposition, oldRoundedMs, rawElapsedMs);
```

`oldRoundedMs` 是原本将写入的值，`rawElapsedMs` 是同一次等待取整前的原始数值。模块只在原始耗时与观察区间相差不超过 2 毫秒、取整后一致且身份与时钟检查通过时返回原始数值。其他情况保留旧值。这个模式不会自行再写一条事件。不要把返回值传给队列调度、超时或授权逻辑。

## 同群等待的接入位置

这里的“邮箱”指保存同一会话待处理输入的宿主队列。观察器只用对象引用识别队列及占用者。可传稳定的空对象令牌，不需要检查或复制占用者的消息。

| 在宿主原逻辑中的时点 | 调用 |
| --- | --- |
| 单条新输入完成登记 | `mailboxClock.reserve(source, mailbox, activeClaim)`。空闲时第三个参数显式传 `null`，已被占用时传当前占用令牌。未知时不要登记。 |
| 任何任务获得该队列的独占权 | `mailboxClock.claimStarted(mailbox, claim)`。每次占用使用一个独立对象。 |
| 对应独占权释放 | `mailboxClock.claimEnded(mailbox, claim)`。传入开始时的同一对象，包括登记前已经存在的占用。 |
| 本轮确定获选 | `mailboxClock.selected(source, dispatch, mailbox)`。放在上次占用已释放、当前任务尚未取得独占权的最终选择点，在主任务启动前执行。 |
| 输入被撤销、失败或并入其他请求 | `mailboxClock.cancel(source)`。后续仍须通知其他等待者所经历的占用变化。 |

需要覆盖同一队列上的全部占用和释放，包括其他任务、失败后的释放和早退清理。若只观察两次选中而看不到中间的占用切换，无法证明其余时间，应停用该项。观察器会放弃已发现的令牌错配、重叠占用、未释放或换队列的样本。对完全未通知的占用变化无法自动侦测。

只在等待达到 250 毫秒时生成以 `[qq-admission-passive]` 开头的单行紧凑 JSON 事件，阶段为 `mailbox-selected`。归属字段 `runH` 与 `sessionH` 来自当前获选输入和完整会话键。三个毫秒字段为 `reserveToSelectMs`、`anotherClaimHeldMs` 和 `withoutClaimMs`，各自四舍五入，分项和与总量最多相差 1 毫秒。低于阈值或没有合格证据时，控制台保留未知。

## 核对结果与停用

- 归属摘要采用原字符串 UTF-8 编码的 SHA-256 小写十六进制前 16 位。SDK 的 `messageHash` 来自原始入站 ID，`keyHash` 来自完整群标识。两种观察器均不输出正文、原始 ID、会话键、占用者标识或授权数据。短摘要仍可关联，应限制日志访问和保留期限。
- 同群事件必须由收件记录所在进程写入同一个 journal。控制台还需要完整的同轮审计和收件记录来核对群、运行、进程、启动实例与时间窗。SDK 预检由文件日志独立核对。打开「回复过程」时可读精确 `preflightMs`，普通接口的 `queueMs` 保持整数。精确读数冲突时不取平均。
- 两种观察最多接受 180 秒的单次区间。时钟回退、过期、明显偏移、授权失败、异步授权结果及回调异常均不能作为有效数据。观察器不重试、不发起额外请求。宿主提供的回调仍应轻量同步，避免阻塞原队列。
- 从完整控制台仓库根目录运行下列测试。第一份检查计时、限额、异常和取消。第二份用合成内存日志通过真实控制台读取器核对归属、冲突和精度。测试不读取本机日志，不连接外部服务。

```sh
node --test patches/qq-reply-timing-2026.12.3/mailbox/qq-wait.test.mjs patches/qq-reply-timing-2026.12.3/mailbox/readers.test.mjs
```

需要停止时，调用对应实例的 `stop()`，撤下观察回调。整数增强模式恢复原来的日志字段表达式。需要回退代码时按原宿主维护流程恢复接入前保存的文件，再撤下新增模块并确认加载的是原版本。停用后没有后台任务需要清理，既有日志按原保留规则处理。

# 原生请求交接、历史读取与线程处理

**已有标准交接日志时，只升级控制台。** 这次修复在[网页读取器](../../../qq-host-phases.mjs)。部分 OpenClaw 2026.12.3 构建会在准备耗时的警告行末尾再次附上结构化元数据。新读取器同时接受纯文本和整份元数据完全吻合的八段回显。重复写入同一轮就绪事件会造成歧义。

先在现有的 QQ 群聊文字回复里查看「回复过程」。如果本机已有 `codex app-server preparation timings`、`stage=native-turn-handoff` 和 `outcome=ready` 同时出现的日志，优先核对会话镜像、主任务审计和进程归属。部分构建只在越过慢日志阈值时写一条。没有记录的轮次保留未知。

[qq-handoff.mjs](qq-handoff.mjs) 是给**缺少这些观察点**的兼容宿主使用的可选模块。它不会安装、扫描或修改网关。只有能接触真实阶段边界、授权与取消状态的宿主维护者才能接入。无需改动现有模型、群权限、路由、消息内容或重试策略。它无法补出过去没有测量的耗时。

## 如何读这些数字

| 页面数据 | 实际测量范围 |
| --- | --- |
| 原生请求交接 | 从当前原生尝试开始准备，到构造好本轮请求并确认可交接。包含阶段间的空隙，不代表收到群消息至进入模型的总时间。 |
| 连接、运行环境、工具、上下文、提示词、运行时启动 | 各自对应一次真实操作的开始和完成。控制台从八个阶段中展示这六项。 |
| 首次读取历史 | 上下文准备中的首次历史读取子段。没有读取事件就不产生该项。 |
| 原生会话处理 | 运行时启动中的线程生命周期子段。只有宿主实际报告 `started` 或 `resumed` 才分别标识新建或恢复。 |
| 交接就绪至 QQ 首段 | 网页根据同进程就绪日志的时间与经核实的首次局部文字事件估算。这段仍含本机客户端、传输与插件处理，不能作为纯模型首字耗时或平台发送确认。 |

子段已经包含在所属父段内。不能把历史、线程或中继计时再加回交接总时长。测得的零毫秒有效，缺失和零毫秒按不同状态处理。

## 接入前提

1. 沿用[收件模块](../ingress/README.md)的来源、授权、主任务审计和本机日志条件。来源必须是当前已授权群的真实、独立用户文字，主账号 `default`、主代理 `main`，同一条入站消息标识同时作为本轮运行标识。重放、合并、重试、主动任务、其他账号和私聊不参与。
2. 宿主必须已有可信的原生尝试及其审计会话 UUID。后续回复需要真实的 `gpt-6-luna` 助手镜像，`mirrorOrigin` 为 `codex-app-server`，原生回合身份和去重键一致。准备时未产生的线程或回合 ID 无需预填。切勿从文本、临近时间或会话昵称猜测身份。
3. 网页读取器仍会核对收件、完整主任务审计、运行和会话标识，以及日志所属的启动实例、服务调用与进程。它只接受同轮唯一有效的交接记录。历史与线程分别需要唯一、同进程且时间吻合的子记录。某个子段冲突时，其他独立证据仍可显示。

## 观察器配置

每个运行实例只创建一个观察器，复用连接器传给 `createQqIngress` 的同一份配置。缺少配置时默认关闭。

- `allowedGroups` 为明确获准的一到两个群，每项是 32 位小写十六进制，两项的前六位不能相同。`limit` 为每个实例可登记的 1 至 20 个来源。`expiresAt` 为未来 24 小时内的固定 Unix 毫秒截止值。样本用完后停止登记，已登记的尝试仍受截止时间限制。不能按请求重建实例或滚动续期。
- `isCurrent(source, dispatch)` 必须同步核实当前授权、来源、会话、实际原生尝试、代际与取消状态，且只在原始尝试仍有效时返回布尔值 `true`。使用已有的本地判断，不发请求，不从消息正文或前端参数获取授权。
- `writeLine(line)` 使用同一网关进程的同步本机日志通道，每次只写一行。接口接收完整文本，避免再次自动添加同一份元数据。可选 `now` 和 `wall` 分别为单调毫秒钟与 Unix 毫秒钟，默认使用运行时的真实时钟。示例测试才注入合成时钟。
- `records` 默认是 `["ready","history","thread"]`。如果宿主已经输出就绪日志而缺少子项，可以只选 `["history","thread"]` 或对应的单项。仍需在同一组准备边界收集证据，并在宿主原有就绪记录处调用 `ready`。没有同轮就绪日志时，子项不会单独显示。
- `format` 默认 `"plain"`。只有需要完整复现结构化日志的兼容宿主才使用 `"echo"`。两种形式都在主记录中包含运行标识和会话 UUID。回显还包含完整会话键。子记录用运行标识 UTF-8 字节的 SHA-256 前 16 位小写十六进制关联，也属于可关联数据。仅保留在受控日志中，不要公开上传原始记录或截图中的标识。

## 在真实边界接线

沿用 `received(source)` 收件时的同一个冻结来源对象。宿主在进入原生准备时提供同一轮的冻结 `dispatch` 元数据，包含 `source` 原对象引用、匹配的 `runId`、`sessionKey`、`accountId`、`generation` 和实际 `model`。第三个参数 `sessionId` 是主任务审计中的会话 UUID。若另有 `kind`，其值须为 `turn`。可选 `signal` 须为真实的 `AbortSignal`。各项都须为自有数据属性。只传观察所需元数据，不传提示词、正文、回复或凭证。

尚未分配的 `threadId` 与 `turnId` 直接省略。若已提供，则必须是有效 UUID，双方已知值须完全一致，原生回合 ID 使用小写。不要为启用观察而自行生成标识。

以下为接线示例，函数名表示宿主需要具备的观察点。它们不会替代宿主的原始任务。

```js
import { createQqHandoff } from "./qq-handoff.mjs";

const h = createQqHandoff(ingressOptions);
const hooks = {
  preparationStarted(source, dispatch, sessionId) {
    h.begin(source, dispatch, sessionId);
  },
  stageStarted(dispatch, name) { h.start(dispatch, name); },
  stageCompleted(dispatch, name) { h.end(dispatch, name); },
  initialReadStarted(dispatch) { h.start(dispatch, "history-initial-read"); },
  initialReadCompleted(dispatch) { h.end(dispatch, "history-initial-read"); },
  threadStarted(dispatch) { h.start(dispatch, "thread-lifecycle"); },
  threadCompleted(dispatch, actualAction) {
    h.end(dispatch, "thread-lifecycle", actualAction);
  },
  handoffReady(dispatch) { h.ready(dispatch); },
  abandoned(dispatch) { h.cancel(dispatch); },
};
```

对一次准备只调用一次 `begin`。每个阶段在真实入口调用 `start`，成功返回后调用同名的 `end`。每次使用原来的 `dispatch` 对象。必须按下表顺序完整覆盖八个主阶段。

| 顺序 | 阶段名 | 对应操作 |
| --- | --- | --- |
| 1 | `connection` | 准备原生连接 |
| 2 | `runtime` | 准备运行环境 |
| 3 | `tools` | 准备本轮工具 |
| 4 | `context` | 准备上下文。可在其中单独包围一次 `history-initial-read` |
| 5 | `prompt` | 构造本轮提示词 |
| 6 | `runtime-start` | 启动原生运行时。可在其中单独包围一次 `thread-lifecycle` |
| 7 | `thread-route` | 确定线程路由 |
| 8 | `turn-request` | 构造原生回合请求 |

子段必须在所属父段完成前结束。没有看到子段的真实边界就省略对应调用。八个主阶段有缺失、乱序或重复时丢弃该次样本，不补占位。仅在宿主确认本次原生请求就绪时调用 `ready`，此时才写出已选记录。各段使用真实起止时钟，写日志的时刻不参与计算子段时长。

失败、取消、撤销、改派或重试前调用 `cancel(dispatch)`，保留宿主自己的异常传播、取消和清理流程。已登记来源不会退还名额。同一标识再次登记会使仍在进行的观察失效。观察器不能撤回已写出的历史日志。卸载时调用 `h.stop()` 并移除回调。它不创建定时器、服务或持久文件。

单次准备超过 180 秒、两种时钟的相对变化偏差超过 100 毫秒，或同步授权失效时，观察器放弃该次记录。时钟倒退会停用实例。日志写入前再核对授权，距就绪超过 30 毫秒则停止写入余下的行。请使用轻量同步回调，避免给正常回复增加等待。

## 离线验证

从包含网页读取器的仓库根目录执行。测试使用合成时钟、虚构身份、内存审计和日志，经过现有收件模块与控制台读取器，不连接运行中的服务。

```sh
node --unhandled-rejections=strict --test patches/qq-reply-timing-2026.12.3/handoff/handoff.test.mjs
```

测试覆盖两种日志形态、缺子项、授权与身份不符、撤销、重复、乱序、进程不符、时钟异常、限量到期和日志写入异常。安装者仍须根据自己的宿主版本核对观察点与权限。

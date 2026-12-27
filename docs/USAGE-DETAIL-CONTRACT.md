# 消耗详情接口与统计口径

控制台的“模型与用量”和“消耗详情”共用 `GET /api/usage/cost`。页面位于 `#/models/cost`，通过同源的 `rawReq` 请求助手读取数据，沿用控制台登录验证。统计过程只读本地数据，不调用网关、模型或上游账单接口。

## 查询参数

| 参数 | 取值及作用 |
| --- | --- |
| `days` | 最近的自然日数，含今天，默认 30，最多 366。页面提供今天、近 7 天和近 30 天。 |
| `startDate`、`endDate` | 成对传入 `YYYY-MM-DD`，优先于 `days`，含首尾日期。查看单日时两者相同。范围最多 366 天。 |
| `detail` | 传 `1` 获取场景汇总、筛选项和已应用的条件。未筛选的概览默认不含这些字段。 |
| `scope` | 默认 `all`。可传 `group`、`direct`、`memory`、`other`，或 `choices.scopes` 返回的单个群聊或私聊的 `scope`。 |
| `model` | 默认空字符串。按 `choices.models` 中完整的 `provider/model` 精确匹配，同名模型的不同服务商分开统计。 |
| `refresh` | 传 `1` 强制复查来源。已有扫描进行时，等待该次扫描结果。 |

所有日期按新加坡时间（UTC+8）计算。返回的 `range.startMs` 含起点，`range.endMs` 是末日次日零点，不含该时刻。二者均为 Unix 毫秒。指定非默认场景或模型时自动返回详情，两个条件取交集。显式日期范围或筛选参数的格式无效时返回 HTTP 400。

先读取可选场景和模型，再使用返回的值筛选。下例查看近七天全部群聊中一个模型的记录。

```http
GET /api/usage/cost?days=7&detail=1
GET /api/usage/cost?days=7&detail=1&scope=group&model=openai%2Fgpt-6-luna
```

## 响应与归属

- `totals`、`models`、`providers`、`daily`、`sources` 汇总当前条件下的记录。`sources` 区分会话（`session`）与记忆抽取（`memory-extract`）。记忆抽取仅含启用采集后实际写入账本的记录。
- 详情另含 `scenes`、`filters`、`choices`。`scenes` 每项含 `scope`、`kind`、`label` 和汇总值。`filters.scope` 与 `filters.model` 表示已应用的条件。`choices.scopes` 和 `choices.models` 取自所选日期范围内的全部记录，方便直接切换选项。有合法条件但无匹配记录时，明细数组为空。
- 单个群聊或私聊使用形如 `group.<24 位小写十六进制摘要>` 或 `direct.<24 位小写十六进制摘要>` 的标识。直接使用返回值，避免将原始 QQ 地址、会话键或展示名称作为请求参数。展示名称取自显式配置的控制台别名，缺少别名时使用类型和短摘要。新增筛选字段不含聊天正文、文件名或原始 QQ 地址。
- 归属依据为 SQLite 会话窗口、当前节点、归档中的会话键，或缺少上述映射时旧版 `sessions.json` 的唯一映射。只识别明确的 QQ 群聊或私聊会话键。冲突、共享主会话和缺少映射的记录归入 `other`。记忆抽取单列为 `memory`，不推断所属群聊。
- `agents` 和 `sourceErrors` 反映扫描的整体范围。读取异常可能影响任意筛选，所以筛选后仍保留提示。`untimestampedEntries` 表示符合场景和模型条件但无法分配到日期的记录数，这些记录不计入期间合计。

## 金额与覆盖率

`billingMode` 为 `api-equivalent`。金额为美元浮点数，表示按公开价目或自定义单价重算的 API 等价估价，不能用于确认实际扣费。订阅费、工具和音视频的独立计费不在范围内。具体单价与映射见 [API 等价估价](./API-EQUIVALENT-ESTIMATE.md)。

每条记录先根据本次请求的输入量、缓存期限和型号估价，再按日期与场景聚合。所有明细维度按以下口径分别与总计对账。

| 字段 | 含义 |
| --- | --- |
| `input`、`output`、`cacheRead`、`cacheWrite` | 输入、输出、缓存读取和缓存写入的 token 数。仅有总数的记录可以贡献 `totalTokens`，无法分摊到四项。 |
| `inputCost` 等、`inputCostUpper` 等 | 对应项估价的下界和上界。`totalCost` 与 `totalCostUpper` 为总估价区间。 |
| `referenceCost`、`referenceCostUpper`、`referenceTokens`、`referencePriceEntries` | 采用变体参考价的部分，已计入合计。自定义价另列 `customPriceEntries` 和 `customTokens`。 |
| `totals.tokenCoverage`、`totals.officialTokenCoverage` | 已记录 token 中可估价的比例，以及扣除变体参考价和自定义价后的官方价覆盖比例。无分母时为 `null`。 |

未知型号、缺少用量、用量无效或明细不足会单独计数。没有可估金额时页面显示“无法计算”，部分可估时显示已知合计并列出缺口。已知零用量单独计数。Claude 和 OpenAI 缓存写入期限不明、DeepSeek 峰谷时段不明时使用相应估价区间。

## 增量读取与刷新

每个服务进程维护一份按会话、自然日和模型聚合的内存快照。首次读取或服务重启后扫描保留数据。概览、日期范围、场景和模型筛选共享快照，默认有效期为 120 秒。请求开始时确定日期范围，跨午夜重新检查来源。重新读取配置时，价格变化使旧估价失效，别名变化只更新展示。

SQLite 使用只读事务核对会话、序号、记录数、更新时间和改写标记。只有能够确认连续追加时才解析新增行。普通 JSONL 文件增长时以流式摘要复核旧前缀。发生改写、截断、混合来源变化或缺少可靠追加依据时，重新核算受影响的会话。按会话与事件身份去重，无法证明关联的原生 CLI 记录不叠加。

增量去重保留的二进制摘要总量上限为 8 MiB。单条记录读取上限为 16 MiB，内嵌归档上限为 64 MiB。遇到过大归档时可尝试已有文件镜像，无法完整处理的来源写入 `sourceErrors`，`complete` 为 `false`。这些上限不代表整个进程的内存用量。

`refresh` 返回 `status`、`pending`、`cacheHit`、`ttlMs`、`generatedAt`、`expiresAt` 和 `ageMs`。服务等待读取完成后返回，`pending` 为 `false`。页面等待期间显示刷新状态，切换条件后只接收最新请求的结果。

- `fresh` 表示本次读取成功或命中有效缓存。完整性另看 `complete`、缺口计数和 `sourceErrors`。
- `stale` 表示刷新失败或已知数据源不可用，返回上次保留的快照并标记 `complete: false`。下一次请求会重试。
- 没有可用快照且读取抛出错误时返回 HTTP 503。页面提供重试入口，切换筛选失败时不会显示其他条件的合计。

## 本地回归

使用项目要求的 Node.js 版本并安装锁定依赖后，在仓库根目录运行 `node --test tests/usage-*.test.mjs tests/detail-dom.test.mjs`。用例使用合成数据，覆盖金额对账、增量与改写、去重、日期边界、来源中断和恢复、筛选以及 DOM 交互。文件权限位断言仅在支持 POSIX 权限的平台运行。

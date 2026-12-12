# Hosino Console

OpenClaw QQ bot 的 Web 控制台，提供 Node.js 后端、同源鉴权 API 和移动端界面。

当前正式版本为 [**v2026.12.12**](https://github.com/958639806/hosino-console/releases/tag/v2026.12.12)。发布页提供相同内容的 ZIP 和 tar.gz 完整包，以及 SHA-256 校验文件。

- [独立安装、环境变量及升级说明](INSTALL.md)
- [API 等价估价定义、官方来源及缓存规则](docs/API-EQUIVALENT-ESTIMATE.md)
- [费用详情数据契约](docs/USAGE-DETAIL-CONTRACT.md)
- [版本变更](CHANGELOG.md)
- [依赖与补丁索引](patches/DEPENDENCIES.md)
- [OpenClaw 配套补丁与基础版本](patches/openclaw/README.md)

控制台可单独启动。QQ 收发、网关管理、记忆和语音功能由安装者配置各自的依赖。补丁需按适用版本手动启用。

## 星野の小窝

开发版已加入主人的互动房间。电脑从侧栏进入，手机打开「更多」就能找到。点「互动点」可以查看房间里能点的物件。点窗户预览四种天色，点书桌写纸条，点星野摸摸头。换装、灯光和亲密度会在下次打开时保留。

日记按新加坡时间每天一篇，只在来访时记录，保留最近 90 篇。七天心情图会留出没来过的日子。日记和心情由互动规则生成，若已有当天的群聊及记仇统计，也会用到这两项计数。小窝不主动拉取聊天记录，不调用模型，也不向 QQ 发消息。

记录保存在控制台的 `data/nook.json`，其中包含主人写的纸条。升级时保留此文件，公开打包时排除整个 `data/` 目录。静默时段可查看已有记录，结束后点「恢复互动」继续。

## QQ 拟人化实验室

开发版的「性格 → 拟人化实验室」提供 16 项 QQ 聊天行为，按熟人记忆、聊天节奏、相处分寸和趣味互动分组。星野可以记住本人指定的称呼、接上比赛后续、听人吐槽，或陪你猜拳。实验室默认关闭，群聊需要逐个选择。页面内的对话是本地例句，「最近触发」只显示网关实际记录过的判断。小窝状态仅用于主人的 QQ 私聊。

需要单独适配 QQ 网关。已提供[面向特定 OpenClaw 2026.12.3 安装的补丁说明](patches/qq-conversation-2026.12.3/README.md)。单独更新网页可以保存配置，无法改变 QQ 的回复行为。

## 本次更新

- **会话和草稿**　聊天列表的三点菜单、长按和桌面分栏都可以打开会话操作。发送过程中连续按回车只提交一次。保存模型、切换会话或等待上一条发送结果时，网页会保留未发送的文字和新附件。草稿只放在当前页面内存，刷新网页或退出登录后不保留。
- **模型和思考**　打开选择器时分别读取当前设置和网关报告的实际渠道。保存时防止同一会话的两次写入相互覆盖，并按会话核对结果。符合条件的订阅版 GPT-6 Luna 支持为当前会话选择「关闭思考」，详情见[模型说明](INSTALL.md#会话模型与关闭思考)。
- **搜索和历史**　搜索按消息 ID 定位，可向前或向后翻页，也能一键回到最新消息。聊天空闲时降低刷新频率，网页隐藏时暂停轮询。
- **任务与分组**　给定时任务改名时只提交名称，保留单次计划、精确间隔和原有任务内容。调整会话分组时检查原分组，避免不同页面互相覆盖。
- **概览与用量**　新增今日心情和只读 sub2api 状态卡。未计价用量显示「无法计算」，断开的渠道不再误报在线。

安装、升级和采样端配置见[安装说明](INSTALL.md)。各次变更见[版本记录](CHANGELOG.md)。

## License

Original Hosino Console code and documentation contributed by the project authors
are licensed under the [MIT License](LICENSE).

Third-party dependencies, upstream source snapshots, and third-party portions of
patched files retain their respective upstream licenses and copyrights. This
project does not relicense those materials. In particular, historical snapshots
under `staging/voice/` include Tencent QQBot plugin code, and snapshots under
`staging/toolcat/` include OpenClaw runtime code. Refer to their upstream projects
and the existing maintenance notes for provenance; the root MIT license does not
replace any required third-party permissions or notices.

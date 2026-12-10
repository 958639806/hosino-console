# 交接：黑话词典、拟人化、五插件移植与空壳修复（已上线）

> 公开发布版：主机 IP 和群编号已按仓库惯例换成占位符。我电脑上的原文仍保留真实编号。

- 整理：探路喵
- 时间：2026-12-10 18:31 之后核对（新加坡时间，UTC+8）
- 给后续接手的人。本文不含密码、Token、密钥。
- 生产：洛杉矶星野主机 `<美国主机IP>`，SSH 端口 `4335`。生产默认只读，改线上要凛批准。

## 一句话

凛 17:57 说「上线」。18:01 把副本 `/workspace/hosino/staging-hollow-fix/` 里补好的空壳功能装到线上，并重启了控制台和网关。线上文件哈希和准备上线的副本一致。`humanlike.json` 没有被改。没有登录控制台去点候选按钮，也没有用一条新的真实群消息验证玩梗有没有注入。

## 凛定下的规矩（接手时不要违反）

- 任何上线、回滚、重启，都要凛先说。
- 不要替凛保存设置。她要的是修好保存功能，让她自己下次能保存。
- 新的拟人化开关默认关。不要因为「修好了」就把默认关的项打开。
- 新功能只在收到消息时触发，不新增心跳，不让星野在群里频繁主动插话。
- 黑话词典不是违禁词。它不拦消息，只在这轮消息出现某个词时，告诉模型这个词在群里是什么意思。
- 奶龙是群梗，不是黑话。两个群的群梗都是「感觉，不如奶龙」。黑话里只有「本本」。
- 「玩梗」菜单是假装黑客、惜字如金、嘴硬三秒认错。它和「小脾气 → 群梗回旋镖」不是同一个功能。群梗回旋镖才是把群里的旧梗再丢回来。
- 不要碰代理、证书、向量记忆，不要碰韩国机 `<韩国主机IP>`。
- 避开 21:55–22:10（新加坡时间）重启。
- 不要运行 `openclaw update`、`repair`、`plugins update`、`plugins install`。

## 今天这条线怎么走过来的

| 时间（新加坡时间） | 凛的话 | 结果 |
|---|---|---|
| 09:53 | 全修，然后合理化移植我给的 5 个插件 | 在副本里修黑话和拟人化，并把五个 AstrBot 插件的行为重写进现有拟人化 |
| 10:58 | 部署，确定真实生效 | 上午那一版网关逻辑上线。之后仍没有新的真实群消息走过它 |
| 11:49 | 不是让你看这个，是保存不了 | 控制台拟人化保存被整单拒绝 |
| 13:05 | 你保存什么，我让你修 | 只修保存，不替她保存 |
| 13:56 | 为什么奶龙是黑话 | 奶龙应在群梗，不在黑话 |
| 14:12 | 黑话我还以为是违禁词……你还不如加玩梗功能里，那个功能自从做好之后就是坏的 | 说明黑话不拦消息。坏掉的是群梗回旋镖：开关开着，但当时没有可回旋的梗文件 |
| 16:01 | 修呗，把一些还没有实际功能的全修了 | 补空壳，不打开默认关的开关 |
| 17:14 | 少发的意思是你修，给我汇报成果就可以 | 自己修完再汇报一次 |
| 17:57 | 上线 | 18:01 部署并重启 |

五个插件，只重写行为，没有复制源码：

| 插件 | 许可 | 落成什么 | 默认 |
|---|---|---|---|
| life_scheduler | MIT | 生活日程与状态 `lifeDay` | 关 |
| LivelyState | AGPL-3.0 | 不单独做。体力、情绪约束并进生活日程 | 关 |
| FavourPro | AGPL-3.0 | 关系语气 `favourTone`。不公开好感，不报数字。发送前清掉 `[Favour:/Attitude:/Relationship:]` | 关 |
| anka humanlike | MIT | 记仇后晾一晾 `sulk`。只晾闲聊，正经问题照答 | 关 |
| iearning_style | AGPL-3.0 | 入乡随俗 `lexiconStyle`。读词典里的 `style`，不另做全量学习 | 关 |

另外两个可选接入，也默认关：私聊 `applyToPrivate`、主会话 `applyToMain`。

## 线上现在是哪一份

正在跑的控制台是 `/opt/hosino-console-v2026.11.4/server.mjs`。systemd 主单元仍写着 `/opt/hosino-console/server.mjs`，真正生效的是 drop-in `60-release-v2026.11.4.conf`。不要把文件装到 `/opt/hosino-console`。

网关实际加载的插件目录是 release：

`/opt/openclaw/releases/2026.12.3-hoshino-1a0be6c2/openclaw/site/qq-group-followup-gate`

`openclaw.json` 的 `plugins.load.paths` 包含这个目录。`/home/ubuntu/.openclaw/plugins/qq-group-followup-gate/` 是另一份。控制台判断「网关有没有这项」读的是 home 这份的 `fun-context.mjs`，所以 18:01 两份 `fun-context.mjs` 都换成了同一份。

release 的 `index.js` 会动态加载同目录的 `fun-context.mjs`。加载失败才会记 `fun-context load failed`。今天这份日志里这个失败是 0 次。这只能说明没有失败记录，不能当成「新模块已经执行过」的正面证据。

**不要用副本里的 gate `index.js` 覆盖 release 的 `index.js`。** 副本和 home 的 `index.js` 哈希是 `863f1668…`，没有订单状态。release 的 `index.js` 哈希是 `23ce9b81…`，里面有 `order-state`。18:01 没有换任何一份 `index.js`。

## 18:01 装上的文件

准备上线的副本在我电脑上：`/workspace/hosino/deploy-online-20261210/`。18:31 之后再核，线上哈希与这份一致。

| 线上路径 | sha256 | 换行 |
|---|---|---|
| `/opt/hosino-console-v2026.11.4/server.mjs` | `1fa82fd0b6a3ab94c975651c33c3c3b1ea4d5132a2558cd86da2d6c161fa0034` | CRLF |
| `/opt/hosino-console-v2026.11.4/meme-candidates.mjs` | `8887f1ee8f427f04dc852ee7bf901cb8f28699704a6d51b5802f4fc79cef99e0` | LF |
| `/opt/hosino-console-v2026.11.4/public/app.js` | `d2ea70f4a35e86c3c39948d4ccbf515296f7eb192814547934dfa38a834c6a71` | CRLF |
| `/opt/hosino-console-v2026.11.4/public/api.js` | `cfaa423ca9fe0797d22ce53f5891772637ce6e4cb5d15806f0fb81f87fa09a93` | LF |
| `/opt/hosino-console-v2026.11.4/public/index.html` | `24c3436a80b8e0eee8cc8706681b533ef3eb24702e145efd12009e9ed7b32ed6` | LF |
| release `fun-context.mjs` | `f30e211769590e4e619407082dd401b02b78eaec78732ee4cee1287d6b3d0a34` | LF |
| home `fun-context.mjs` | 同上 | LF |
| release `index.js`（未换） | `23ce9b818b693028c2a7a4e177f9cbb4874fe2ff55104fe0c4eae22bd937c3b2` | |
| home `index.js`（未换） | `863f1668eb4429df018e4c507e40f3eb89571557c0a13bcdbdb6274abe4a7d6d` | |

页面缓存版本：`index.html` 引用 `app.js?v=2026.12.10.6-cand`，`app.js` 引用 `api.js?v=2026.12.10.6-cand`。带 `?v=` 的静态文件会被缓存，改前端时要一起改这个版本号。

五个插件的模块在 release 里，时间是 11:06，18:01 没换它们：

- `life-day.mjs` `045893c60806837c54ec231785c72def6fbad29d547de8e49abc74b6b8e00d3e`
- `favour-tone.mjs` `2ca5cef1c7d73629d64a857671b373b31871094a673a0bc2ca1e6dc682bd16d6`
- `sulk.mjs` `b32af93df6e15fa07183f3de4b4063fca8c3a6ac3e0cfbfe5eeb99a626ec4f94`

release 的 `index.js` 会调用 `hintPrivate` 和 `sanitizeOutgoing`。私聊、主会话只有对应开关打开才注入常驻拟人句。关系语气打开时，发送前才清标记。

## 重启

| 服务 | 当前进程 | 启动时间 |
|---|---|---|
| 控制台 `hosino-console.service` | pid 2215799 | 2026-12-10 18:01:09 |
| 网关 `openclaw-gateway.service` | pid 2220501 | 2026-12-10 18:12:08 |

我们部署时的网关重启是 18:01:28，pid 2216021，QQ 在 18:01:49 重新连上。之后网关又在 18:12:06 收到重启信号并停下，18:12:08 再起来。QQ 在 18:12:28 再次 `Gateway ready`。这次 18:12 的重启不是这次交接核对时做的，日志只写了 restart-signal，没有写是谁发的。

18:12 之后，release 和 home 的 `fun-context.mjs` 仍是 `f30e2117…`。`qq-group-followup-gate` 在 18:12 启动时 `loadFailedCount=0`。

控制台重启会清掉内存里的登录状态，刷新后要重新登录。

## 页面上现在有什么

- 小脾气 → 群梗：可以手工收录。有「找出候选」。点了才去看聊天记录，不会定时跑。候选要凛点「收录」才写入 `gags.json`。
- 小脾气 → 黑话词典：按群维护黑话和称呼，也能维护入乡随俗的语气。页面写明不是违禁词、不会拦消息。候选黑话要先填「这个词在群里是什么意思」，再点收录。不自动收称呼。
- 菜单「玩梗」，副标题「默认都关」。四行入口：假装黑客、惜字如金、嘴硬三秒认错、玩梗安全锁。点进去跳到拟人化里对应的一块。线上页面没有「玩梗（准备中）」。
- 拟人化设置里有一节「更多拟人效果 · 默认都关，要你打开才生效」：生活日程与状态、关系语气、记仇后晾一晾、入乡随俗，以及一张卡里的「私聊」「主会话」。

这些开关能否保存，取决于后台 `HL_DEFAULTS` 里有没有对应键。线上控制台后端已经有这些键，所以不应再显示「后台还没接上这个开关」。这是读代码得出的，没有登录页面点保存。

## 候选接口

`server.mjs` 引入 `meme-candidates.mjs` 并调用 `installCandidateRoutes`。未登录访问会先返回 401「请先登录」，所以 401 不能证明路由在不在。路由是从已安装的源码确认的：

- `GET /api/fun/gags/candidates`
- `POST /api/fun/gags/scan`（要 `confirm: true`）
- `POST /api/fun/gags/confirm`
- `POST /api/fun/gags/candidate/reject`
- `GET /api/fun/lexicon/candidates`
- `POST /api/fun/lexicon/scan`
- `POST /api/fun/lexicon/candidate/confirm`（含义为空则 400）
- `POST /api/fun/lexicon/candidate/reject`

候选存在：

- 群梗：`/home/ubuntu/.openclaw/workspace/fun/gag-candidates.json`
- 黑话：`/opt/hosino-console/data/lexicon/lexicon-candidates.json`

18:31 之后看目录，这两个候选文件还不存在。说明上线后还没有人点过「找出候选」，或者点了但没有写出文件。没有登录去点。

手工收录和词典读写仍是原来的接口：`POST /api/fun/gags/add`、`GET /api/fun/lexicon`、`POST /api/fun/lexicon/entry`、`POST /api/fun/lexicon/set`。前端删除黑话或称呼时，是先读整份词典，去掉那一条，再整份写回，并保留 `style`。

## 玩梗三项在网关里怎么触发

都只在群里。要拟人化总开关开着，这一项自己开着。三项互斥，优先级是假装黑客，然后嘴硬，然后惜字如金。

- 假装黑客：被叫到，并且在要权限、红包、查 IP 这类话。凛本人默认豁免。只给一句玩笑提示，不调用工具，不给真实 IP、账号、收款方式。对方当真就马上说清是开玩笑。
- 嘴硬三秒认错：被叫到，并且像是在纠正她。先嘴硬一句，同一条消息里认错并改对。借口必须明显是玩笑。技术、安全、钱、医疗、隐私，或对方认真生气时，不找借口。凛本人默认不套用。
- 惜字如金：当前这句只是笑声一类没有信息量的话。只回一两个字或一个 emoji。不要只回「？」「……」这种纯标点，那种发不出去。默认不在被叫到时触发。
- 玩梗安全锁 `playGuard` 默认开。最近一段时间在聊技术时，上面三项都不触发。它不依赖技术模式开关本身是否打开。

关着的玩梗项不会多消耗随机数，避免改变其它功能的概率。副本测试 `fun7-gate` 12/12 通过。

## 保存修复

页面上的可选范围曾超出后台接受的范围，导致拟人化保存整单 400。前端现在把范围收成双方都接受的交集。其中「每天最多」`c2cProactive.dailyCap` 前端是 `[0, 4]`，后台校验是 `i:0:4`。不要把前端范围改回去。不要替凛点保存。

## 数据现状（没有改）

`/home/ubuntu/.openclaw/workspace/fun/humanlike.json`

- 文件时间仍是 2026-11-20 10:56。
- sha256 `cad6bc939afc53315292c1379d7c768b01b2895ef4dc6ab30cf1d5b491445c9e`，与 18:01 上线前备份相同。
- 总开关开着。存档里已开的有：追问近况、有主见、老实说不知道、察觉情绪、护短、抢早安沙发、被叫人机破防、盲猜 MBTI、口癖。技术模式存档是关。
- 口癖词是「感觉，不如奶龙」。存档里没有 `probability`。
- 没有这些键：`hackerBit`、`terseReply`、`stubborn`、`playGuard`、`lifeDay`、`favourTone`、`sulk`、`lexiconStyle`、`applyToPrivate`、`applyToMain`。缺键时走代码默认：新效果关，玩梗安全锁开。

口癖概率有一处不一致，不要擅自改存档：

- 网关 `fun-context.mjs` 的默认是 `0.22`。
- 控制台 `server.mjs` 的默认是 `0.067`。
- 存档没写这个数。控制台页面若按后台默认显示，会显示 6.7%；网关实际按 0.22。要不要统一，等凛决定。

`/home/ubuntu/.openclaw/workspace/fun/params.json`（2026-12-10 11:06）

- 小脾气总开关开。
- 群梗、记仇、吃醋：总开关开，两个群都开。
- 黑话：总开关开，两个群都开。`maxSlang` 3，`maxNames` 3。

`/home/ubuntu/.openclaw/workspace/fun/gags.json`（2026-12-10 16:06）

- 两个群各一条：`gag-nailong`，原文「感觉，不如奶龙」，关键词「奶龙」。

`/opt/hosino-console/data/lexicon/`

- 两个群的黑话都只有「本本」。
- 称呼各有「凛」。
- `style` 里已有入乡随俗的内容：常驻「语气偏轻松短句」「爱接烂梗但不连环刷屏」；提到「熬夜」时的提示。这些只有 `lexiconStyle` 打开、并且黑话开关打开时才会注入。`lexiconStyle` 现在没有存在存档里，默认关。

两个群的编号：

- `group:<群一>`
- `group:<群二>`

## 自测

2026-12-10 18:31 之后在副本上重跑：

- `tests/run.mjs` 43/43
- `tests/fun7-console.mjs` 14/14
- `tests/fun7-gate.mjs` 12/12

这些是副本测试，不是登录后的页面验收，也不是群里的真实对话。

## 还没核实、不要写成已经生效

- 没有登录控制台，没有点「找出候选」、收录、保存。
- 上线之后没有一条新的真实群消息，用来看玩梗提示有没有进模型。
- 五个移植功能默认关，存档里也没有打开它们的键。代码在，不代表星野现在会表现出来。
- 提示是塞给模型的。模型仍可能不照做。

## 回滚

上线前备份：

`/home/ubuntu/backups/hollow-online-20261210-1801/`

里面有：

- `console/server.mjs` `5ea305da8827fb94972f3bcaf4450cd7d8c524b942c97d3c8b08b6e9ab6e5b6c`
- `console/public/app.js` `b4283965e536e62b296155e98f771a0d69371d16514ed7df2e706ec900e0a34e`
- `console/public/api.js` `bc394e8ae8f70a8926fb939932b974e50dcdac72f6f8a7f9d971db0d0eae0906`
- `console/public/index.html` `8d280a4f37b5af6252783bf0c173be455c938d3ac092baa6fd68c23c9c718bd5`
- `release-gate/fun-context.mjs` 和 `home-gate/fun-context.mjs` `60faaebdf965385662d24cc926262703e8282aafc0bd1e016b3419db7940431c`
- `fun/humanlike.json`、`fun/gags.json`、`lexicon/`

备份里没有 `meme-candidates.mjs`，因为上线前线上没有这个文件。回滚控制台时，如果把 `server.mjs` 换回备份，要同时处理这个新模块：旧的 `server.mjs` 不引用它。回滚要凛确认。回滚控制台要重启控制台，回滚网关的 `fun-context.mjs` 要重启网关。

## 给后续的注意

- 下次改控制台，以 `/opt/hosino-console-v2026.11.4` 为准，不要以 `/opt/hosino-console` 为准。
- 下次改网关拟人逻辑，改 release 的 `fun-context.mjs`，并同步 home 的那一份，否则控制台可能误报网关还没更新。
- 不要用副本 gate 的 `index.js` 覆盖 release。
- 控制台 `server.mjs` 和 `app.js` 是 CRLF。副本若是 LF，上线前转回 CRLF，但不要改内容。
- 静态资源改了要改 `?v=`。
- 候选扫描只在按钮触发。不要加定时任务。
- 不要把奶龙写进黑话。
- 不要替凛打开默认关的开关，也不要替她保存。

## 相关资料

- 上午方案：`/workspace/hosino/fun-fix-and-five-plugins.md`
- 前端空壳说明：`/workspace/hosino/staging-hollow-fix/FRONTEND-HOLLOW-20261210.md`
- 保存问题说明：`/workspace/hosino/staging-console-save/README.md`
- 上线用的文件副本：`/workspace/hosino/deploy-online-20261210/`

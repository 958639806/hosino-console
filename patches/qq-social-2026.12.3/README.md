# QQ 相处手帐 · OpenClaw 2026.12.3

关系成长、偏好学习、情绪延续都默认关闭。只想查看页面、试演例句或使用约定簿和花园的读者，安装[完整控制台](https://github.com/958639806/hosino-console/releases/tag/v2026.12.28.2)即可。群聊中更新手帐还需要下面的宿主能力。

## 先判断现有网关能否接入

这组增量适用于**已有兼容群处理器、会话运行模块、QQ 单发账本和已确认出站归档**的定制 2026.12.3 构建。单凭版本号无法判定兼容。全新 OpenClaw、旧版示例插件、只有实验室或心跳补丁的环境，可能缺少前置能力。没有确认和归档链路时，让手帐保持关闭。

- 群处理器需要支持群场景、群权限、按轮次识别的入站消息、现有扫描定时器和对话实验室。详见[拟人化实验室](../qq-conversation-2026.12.3/README.md)和[群场景](../qq-heartbeat-2026.12.3/README.md)。
- QQ 连接器需要现成的唯一归档订阅、投递账本、主动取消信号、实际出站文字及可归属的平台回执。普通事件广播、仅有成功标记或仅有相近时间都不能确认一次投递。
- 宿主使用 Linux、Node.js 24.21 以上、受控的 QQ 插件和 SDK 绑定。`modules/social-runtime.mjs` 明确列出所需的注册表和实例作用域模块。核对本机发布目录中的这两个模块及导出接口。构建文件名或加载协议不同时，请先做独立适配和测试。
- 网页和网关应访问同一工作区和配置版本。不同主机、不同工作区或无法校验当前网关时，网页可能只显示保存状态。

## 要准备的五件原件

在**开发机**建立一个新的 `input` 目录，只放下列五个常规文件的独立副本。保持二进制原貌，不用编辑器转换换行。不要放运行配置、聊天、密钥、群名单、凭据目录或软链接。

| 相对位置 | 本次作用 |
| --- | --- |
| `gate/index.js` | 保留原群准入，在已有扫描和合格群聊回合中挂接观察器。五个源码模块静态合入入口。 |
| `gate/conversation-runtime.mjs` | 识别本轮未混合的成员输入，提供只在本轮有效的对象引用。 |
| `qqbot/index.cjs` | 从实际投递和原归档的返回值生成一次性凭据。原有投递和归档各执行一次。 |
| `outbound/release.mjs` | 核对原发行标识和连接器摘要，保留发行标识，更新连接器文件摘要。 |
| `outbound/site-qq-delivered.mjs` | 归档失败时不能让日志函数的返回值被当成成功回执。 |

## 在开发机生成与验证

从本目录执行，需要 Python 3.10 以上、Git 和 Node.js。`inspect` 仅读取上表五件原件并输出摘要。请和自己留存的可信发行记录核对。仅对同批文件现算摘要无法证明来源。Windows PowerShell 旧版可改用 `python -B prepare.py inspect input | Set-Content -Encoding utf8 baseline.json`。

```sh
python3 -I -B prepare.py inspect input > baseline.json
# 审核 baseline.json 与原件后再运行下一条
python3 -I -B prepare.py prepare input candidate --baseline baseline.json
python3 -I -B tests/test_prepare.py
node --test tests/*.test.mjs
```

工具校验本包清单、原件摘要、SDK 绑定、单次匹配与插入顺序。条件不符会报错退出。`candidate` 必须是尚不存在的新目录。请检查五个文件以及 `manifest.json` 的前后摘要。输出还含 `forward.patch` 与 `reverse.patch`，可在另一份干净的原件副本上核验。

```sh
cp -R input roundtrip
git -C roundtrip init -q
git -C roundtrip -c core.autocrlf=false apply --check ../candidate/forward.patch
git -C roundtrip -c core.autocrlf=false apply ../candidate/forward.patch
git -C roundtrip -c core.autocrlf=false apply --check ../candidate/reverse.patch
git -C roundtrip -c core.autocrlf=false apply ../candidate/reverse.patch
git diff --no-index --exit-code input/gate roundtrip/gate
git diff --no-index --exit-code input/qqbot roundtrip/qqbot
git diff --no-index --exit-code input/outbound roundtrip/outbound
```

生成器不执行输入的 JavaScript、不连接服务、不安装或重启网关。生成物会带有安装者自己原件中的内容，**请只在本地保管**。若准备中断，保留原件并检查报错，改用新的输出路径。原始代码块可在 `edits.json` 审查，静态装配规则见 `bundle.json`。

## 宿主配置与验收

1. 在网关的受信任服务环境里设置 `HOSINO_ARCHIVE_ROOT`，它应是归档宿主的真实绝对路径。其下需有 `node_modules/openclaw/package.json` 和 `gateway-plugin/outbound/release.mjs`，归档接收器与后者同目录。不要写进聊天消息或公开仓库。
2. 保持原有持久化回执。宿主优先使用 `OPENCLAW_QQ_RECEIPT_DIR`，否则使用状态目录下的 `qqbot/delivery-receipts`。可选的 `HOSINO_SOCIAL_SKIP_NAMES` 是英文逗号分隔的额外排除词，仅能收紧范围。无须提供成员名单。
3. 按所在环境的原发布流程备份并复核五件原件。网关空闲后协调更换，保持原授权和归档策略。启用受控清单的环境必须同步更新对应绑定，按真实新进程完成验收、签发和自然续期。这个包没有提供凭证、机器专属策略或代签脚本。
4. 先保持成员关闭。等到「相处手帐」显示网关已经读取，再到「设置生效检查」观察上级开关和群范围。可用合成例句试演。真实互动还需逐群、逐成员启用，且实验室对应的行为允许触发。操作路径见[十项更新指南](../../docs/UPGRADE-2026.12.28.2.md)。
5. 如需回退，在确认文件与本次输出完全一致后，按同一维护流程恢复配套的五件原件及相应注册信息。恢复后依照实际新进程重新核对连接和归档。不要套用其他实例的签发记录。保留成员设置和数据备份，单独决定是否清除。

手帐自身存储有限的偏好、短时语气和互动计数。没有新增聊天原文副本。只有同群同成员、同一输入及确切发送、账本确认、原归档明确成功且许可仍有效的互动，才会更新。在途退订、超时、停用、换代、证据冲突或重复回执均会丢弃本次学习。

# 控制台换模型同步到 QQ 渠道会话（CHANNEL-PARENT-MODEL-PATCH v1）

适用于 OpenClaw **2026.9.8**。当官方控制台对着一条 QQ 对话下面新开的子对话换模型时，网关会同时把同一个模型写到这条 QQ 会话上。

这个补丁不改任何现有会话的当前模型，也不改默认模型。

## 安装

1. 确认网关当时没有正在回复。
2. 停用户级网关：`sudo -u ubuntu XDG_RUNTIME_DIR=/run/user/1001 systemctl --user stop openclaw-gateway.service`
3. 备份后打补丁：

```bash
TARGET=/home/ubuntu/.npm-global/lib/node_modules/openclaw/dist/sessions-mutations-vs2tk5cP.mjs
cp -a "$TARGET" "$TARGET.bak-channel-parent-model-v1"
patch -p1 -d /home/ubuntu/.npm-global/lib/node_modules/openclaw < patches/openclaw-2026.9.8/files/dist__sessions-mutations-vs2tk5cP.mjs.diff
node --check "$TARGET"
```

4. 启动网关，等到 `[gateway] ready` 和 `[qqbot] gateway READY`。

若目标文件里已经有标记 `CHANNEL-PARENT-MODEL-PATCH v1`，说明已经打过，不要重复打。

## 回滚

停网关后，用备份的 `sessions-mutations-vs2tk5cP.mjs.bak-channel-parent-model-v1` 覆盖安装目录中的同名文件，再启动网关。

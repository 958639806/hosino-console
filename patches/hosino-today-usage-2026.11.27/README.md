# 当天用量只读查询（2026.11.27）

这是 OpenClaw 用量查询补丁，不是完整控制台发行版。完整控制台仍以 `v2026.11.18.1` 为准。本补丁只增加只读的当天实例合计查询与对应群聊白名单，不含私人人设或私聊陪伴逻辑。

变更说明、影响和回滚见 `CHANGELOG.md`。GitHub Release：`patches-2026.11.27-today-usage`。

查询命令（在 workspace 下）：

```
node scripts/today_usage.mjs
```

在发行包内运行时，脚本自动加载发行包根目录的用量模块。将脚本复制到 OpenClaw 工作区后，默认从 `/opt/hosino-console` 加载模块。安装在其他位置时，在网关或脚本运行账户的受信任环境中设置 `HOSINO_CONSOLE_DIR` 为控制台安装目录。会话状态目录依次读取 `HOSINO_USAGE_STATE_DIR`、`OPENCLAW_HOME` 或 `OPENCLAW_CONFIG` 所在目录，默认使用运行账户的 `~/.openclaw`。通过 `HOSINO_USAGE_LEDGER_DIR` 指定与控制台相同的账本目录。

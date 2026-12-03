# Codex 工具调用用量补丁

为 `@openclaw/codex` 2026.9.8 的三个运行模块补记用量。事件投影保留最近一次模型调用的 token 用量，工具调用投影将其写进对应的助手消息，运行流程在必要时刷新会话记录。补丁只修改安装包源码。

先应用 [Codex 2026.9.8 基础补丁](../openclaw/patches/codex-2026.9.8.diff)。确认当前包是网关实际加载的那一代，再在 Codex 包根目录按编号应用以下文件。若使用 Git，先用 `git apply --check` 校验，再用 `git apply` 写入。三个文件应作为一个整体安装。

- `01-event-projector-usage.diff`
- `02-native-subagent-monitor.diff`
- `03-run-attempt.diff`

已在本机临时目录对 npm 的原版 Codex 2026.9.8 应用基础补丁和这三份差分，并对修改后的文件执行 `node --check`。这组差分也通过了发布前代码夹具的正向和反向应用校验。正式重启和真实会话验证由安装者在自己的环境安排。

安装前留存三个目标源码文件。回滚可从备份恢复，或用 `git apply --reverse --check` 核对后按倒序反向应用。本包不提供会话库、私有用量记录或历史数据回填脚本。

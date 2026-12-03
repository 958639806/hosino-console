# QQ 原生上下文压缩阈值补丁

按需用于已安装 @openclaw/codex 2026.9.8 基础补丁的部署。补丁只更新 dist/.setup/qq-native-auto-compact.mjs。适用群由部署者通过配置提供。

目标上限为 272000。较低限制仍生效，131072 被视为旧补丁的继承值。需要维持 131072 上限的部署应保留原补丁。

先在包副本执行 git apply --check，再应用补丁。使用 git apply --reverse --check 核对回退条件。

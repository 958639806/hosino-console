# WireGuard 状态读取

启用线路面板的 WireGuard 指标时，在有 WireGuard 的 Linux 宿主机安装 `hosino-wg-status`。将该文件放在 `/usr/local/sbin/hosino-wg-status`，设为 root 所有、权限 0755。为控制台账户授予该程序无参数的 sudo 执行权限，使用 `visudo` 校验配置。

该工具查询监听、握手和流量计数，输出脱敏的端点。安装者自备 WireGuard 和 Xray 配置。控制台通过已有的 `ss` 和 systemd 查询展示 Xray 状态。

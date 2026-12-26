# 双主机概览与线路历史

控制台从现有的 HTTPS 探测结果读取反向线路和可选的第二台主机资源。接口与 UI 继续兼容旧字段名 `losAngeles` 和 `beijing`，分别指本机和探测端，实际部署位置由安装者选择。

1. 在探测端使用低权限账号定时运行 [采样工具](../../tools/sample-link-reachability.py)。目标是安装者指定的本机 HTTPS 入口，输出文件位于事先创建且受访问限制的目录。默认仅生成线路状态、时间、时延与 HTTP 状态码。
2. 如需同步 Linux 资源读数，仅在输出文件已经限制为控制台服务器可读时增加 `--include-host`。它会额外提供采样期间的 CPU 使用率、负载、开机时长、内存、Swap、根目录和临时文件系统容量与 inode。无法采集的指标保留未知。采样脚本仍只发起一次 HTTPS 请求。
3. 使用已有的 HTTPS 服务发布这个 JSON，禁用缓存，并将控制台环境变量 `HOSINO_BEIJING_SAMPLE_URL` 指向该固定地址。地址必须是 HTTPS，不能带用户名、密码或锚点。探测结果文件应由网络访问控制保护，不能暴露在公网。
4. 控制台默认按需在读取线路状态时收集历史。要在无人访问时保持采样，显式设置 `HOSINO_LINK_HISTORY_POLL=1`，该选项与有效的探测 URL 同时存在时才会启用每分钟的采样。未配置 URL 时不请求外部资源。

登录后访问 `/api/host-health` 可查看两端资源。主机状态与线路连通性分别判定。探测端没提供 `host` 字段时显示待采样，超过四分钟的旧读数标为过期。`/api/link/history` 按方向返回近 24 小时的样本，每分钟每个方向至多一条。不保存探测 URL、主机指标或响应正文。历史写入 `data/link-history.jsonl`，存储不可用时退回内存，重启后内存记录会消失。图中的空白时间表示没有样本，不计入失败。

## WireGuard 状态读取

启用线路面板的 WireGuard 指标时，在有 WireGuard 的 Linux 宿主机安装 `hosino-wg-status`。将该文件放在 `/usr/local/sbin/hosino-wg-status`，设为 root 所有、权限 0755。为控制台账户授予该程序无参数的 sudo 执行权限，使用 `visudo` 校验配置。

该工具查询监听、握手和流量计数，输出脱敏的端点。安装者自备 WireGuard 和 Xray 配置。控制台通过已有的 `ss` 和 systemd 查询展示 Xray 状态。

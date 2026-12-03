# 北京 ↔ 洛杉矶双向可达性增量补丁

基线为完整版 `v2026.12.3`（`6fc135369a8c1fccc582f89b342b77d6ddb89b65`）。升级后，控制台的「线路状态」会分别显示两个方向的 HTTPS 状态、延迟、HTTP 响应码和采样时间。

## 校验并应用

下载 `hosino-console-link-reachability-2026.12.03.tar.gz` 和 `SHA256SUMS`，在下载目录校验并解包：

```bash
sha256sum -c SHA256SUMS
tar -xzf hosino-console-link-reachability-2026.12.03.tar.gz
```

备份现有控制台配置和补丁涉及的文件。在控制台实际运行目录校验补丁上下文，再应用：

```bash
git apply --check /path/to/hosino-console-link-reachability-2026.12.03/console.patch
git apply /path/to/hosino-console-link-reachability-2026.12.03/console.patch
```

如上下文校验失败，先核对本地改动或所用基线。控制台的运行依赖和 OpenClaw 网关配置沿用现有部署。

## 北京端采样

脚本只需 Python 3.8 及以上。把 `tools/sample-link-reachability.py` 安装到北京主机，以低权限账户运行，每分钟采样一次。下面的示例使用现有 Caddy 账户，运行目录仅允许此账户及其组访问。替换示例域名为洛杉矶控制台公开入口：

```bash
sudo install -d -o root -g root -m 0755 /usr/local/lib/hosino-link-probe
sudo install -m 0644 tools/sample-link-reachability.py /usr/local/lib/hosino-link-probe/sample-link-reachability.py
sudo install -d -o caddy -g caddy -m 0750 /var/lib/hosino-link-probe
sudo -u caddy /usr/bin/python3 /usr/local/lib/hosino-link-probe/sample-link-reachability.py \
  https://your-la-console.example/ /var/lib/hosino-link-probe/latest.json
```

可将上面的采样命令交给现有调度器。使用 systemd 时，把等效命令作为 `Type=oneshot` 服务的 `ExecStart`，设置 `User=caddy` 和 `Group=caddy`，用 `OnBootSec=15s`、`OnUnitActiveSec=60s` 的 timer 启动。

在北京现有 HTTPS 站点中仅对洛杉矶主机公开这个固定 JSON。下面的 Caddy 片段适用于直连的反向探测请求。把 `192.0.2.10/32` 换成洛杉矶探测主机实际的出口 IP：

```caddyfile
@hosinoProbe path /.well-known/hosino-link-probe.json
handle @hosinoProbe {
    @hosinoProbeSource remote_ip 192.0.2.10/32
    route {
        header Cache-Control no-store
        rewrite @hosinoProbeSource /latest.json
        root * /var/lib/hosino-link-probe
        file_server @hosinoProbeSource
        respond 404
    }
}
```

校验及重载北京的 HTTPS 服务后，从洛杉矶用 HTTPS GET 确认收到样本 JSON。再从非允许来源确认取不到文件：

```bash
curl --noproxy '*' --fail --max-time 5 \
  https://your-beijing-node.example/.well-known/hosino-link-probe.json
```

## 洛杉矶端启用

在控制台进程环境中设置北京结果的固定 HTTPS URL，例如：

```ini
HOSINO_BEIJING_SAMPLE_URL=https://your-beijing-node.example/.well-known/hosino-link-probe.json
```

重启控制台并重新登录，在「线路状态」核对两个方向和各自的采样时间。洛杉矶读取北京结果时采样反向线路。北京样本超过四分钟会标为「数据过期」，首次尚无样本显示「待采样」。延迟计算到收到 HTTPS 响应头为止。

回退时移除新增环境项，对 `console.patch` 运行 `git apply --reverse --check`，检查通过后反向应用并重启控制台。停止本次新增的北京采样任务，移除对应 HTTPS 路由并重新校验配置。

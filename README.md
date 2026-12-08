# Hosino Console

OpenClaw QQ bot 的 Web 控制台，提供 Node.js 后端、同源鉴权 API 和移动端界面。

当前正式版本为 **v2026.12.8**。发布页提供相同内容的 ZIP 和 tar.gz 完整包，以及 SHA-256 校验文件。

- [独立安装、环境变量及升级说明](INSTALL.md)
- [API 等价估价定义、官方来源及缓存规则](docs/API-EQUIVALENT-ESTIMATE.md)
- [费用详情数据契约](docs/USAGE-DETAIL-CONTRACT.md)
- [版本变更](CHANGELOG.md)
- [依赖与补丁索引](patches/DEPENDENCIES.md)
- [OpenClaw 配套补丁与基础版本](patches/openclaw/README.md)

控制台可单独启动。QQ 收发、网关管理、记忆和语音功能由安装者配置各自的依赖。补丁需按适用版本手动启用。

## 本次更新

- **主机与线路。** 概览用进度条展示 CPU、内存和磁盘，单列运行时长。配置北京采样源后，可分别查看北京到洛杉矶、洛杉矶到北京的 HTTPS 可达性、延迟和采样时间。后端提供主机监测接口时，页面还会显示北京主机读数；历史接口返回可用数据后才显示「24 小时历史」。
- **模型和思考。** 订阅与 API 的同名 GPT 按完整渠道区分。会话菜单读取本会话的可选型号，管理页保存或回滚默认、备用模型时重新核对权限。思考强度按所选型号提供的档位保存，`low` 显示为「低」，`off` 显示为「关闭思考」。
- **图标和布局。** 导航、会话菜单、工具和用量详情采用 68 个本地 Keyline 圆角描边图标。桌面主机卡为四列，窄屏为两列；品牌猫头及会话自定义 emoji 沿用原样。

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

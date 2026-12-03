# Hosino Console

OpenClaw QQ bot 的 Web 控制台，提供 Node.js 后端、同源鉴权 API 和移动端界面。

当前正式版本为 **v2026.12.3**。发布附件包含完整控制台源码、静态资源、npm 锁文件和配套补丁。

- [独立安装、环境变量及升级说明](INSTALL.md)
- [API 等价估价定义、官方来源及缓存规则](docs/API-EQUIVALENT-ESTIMATE.md)
- [费用详情数据契约](docs/USAGE-DETAIL-CONTRACT.md)
- [版本变更](CHANGELOG.md)
- [依赖与补丁索引](patches/DEPENDENCIES.md)
- [OpenClaw 配套补丁与基础版本](patches/openclaw/README.md)

控制台可单独启动。QQ 收发、网关管理、记忆和语音功能由安装者配置各自的依赖。补丁需按适用版本手动启用。

## 本次更新

- 合入可变码率 MP3 时长、QQ 今日用量提示与汇率超时、服务器状态刷新和 Xray 来源 IP 计数修复。
- 用量详情展示已记录的会话与记忆抽取，按模型、服务商和日期汇总 API 等价估价。实际账单以服务商账单为准。
- 公开包使用可配置的安装路径、服务配置与身份占位符。凭据、证书、人设和运行数据由安装者自行保管。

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

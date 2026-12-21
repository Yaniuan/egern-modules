# 天翼云盘自动签到

基于 `fadetube/cloud189-checkin` 适配的纯 JS Egern 独立签到模块：

- 开启 `cloud.189.cn`、`api.cloud.189.cn`、`open.e.189.cn` MITM 自动捕获 `accessToken` / `refreshToken` / `sessionKey`（也支持在模块 Env 手动填写兜底）。
- 支持 `refreshToken` 自动续期、个人签到与可选家庭组签到、容量复查。
- 统一遵循方案 A 随机时间窗口、自适应 `refreshAfter`、Davflare 跨设备同步与一次性补传。
- 状态页：`https://cloud.189.cn/__egern/status`；立即签到：`https://cloud.189.cn/__egern/checkin`（支持 `?format=json`）。

## 安装

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/cloud189-checkin/cloud189-checkin.yaml
```

# B站每日任务

基于 `goooxyz/qinglong-scripts` 中 `bili_daily.py` 适配的 Egern 独立签到模块（内置纯 JS MD5 + WBI 签名）：

- 开启 `api.bilibili.com`、`api.live.bilibili.com`、`manga.bilibili.com` MITM 后登录访问一次 B站即可自动捕获 `SESSDATA` 与 `bili_jct`（或填写 `BILI_COOKIE`）。
- 自动执行观看视频、分享视频、直播签到、漫画签到、银瓜子换硬币；投币数量默认 `0`（`BILI_COIN_NUM=1~5` 可开启自动投币）。
- 支持方案 A 随机时间窗口、自适应 `refreshAfter`、Davflare 跨设备同步与一次性补传。
- 状态页：`https://api.bilibili.com/__egern/status`；立即执行：`https://api.bilibili.com/__egern/checkin`（支持 `?format=json`）。

## 安装

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/bili-checkin/bili-checkin.yaml
```

# V2EX 每日签到

基于 `goooxyz/qinglong-scripts` 中 `v2ex_checkin.py` 适配的 Egern 独立签到模块：

- 开启 `www.v2ex.com` MITM 后登录访问一次 V2EX 即可自动捕获 `A2` Cookie（也支持在 `V2EX_COOKIE` 手动填写）。
- 默认启用方案 A 随机时间窗口调度（`*/5 8-10 * * *` + `08-11` + `0–14` 秒抖动）、自适应 `refreshAfter`（今日已签次日 UTC+8 `00:05` 恢复）、Davflare 授权码跨设备同步与一次性补传。
- 状态页：`https://www.v2ex.com/__egern/status`；立即签到：`https://www.v2ex.com/__egern/checkin`（均支持 `?format=json`）。

## 安装

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/v2ex-checkin/v2ex-checkin.yaml
```

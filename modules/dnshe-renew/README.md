# DNSHE 域名自动续期

基于 `goooxyz/qinglong-scripts` 中 `dnshe_renew.py` 适配的免 MITM Egern 独立模块：

- 无需 MITM：在模块 Env 中填写 `DNSHE_API_AUTH`（格式：`API Key&API Secret`）。
- 自动跳过永久有效与未到续期阈值（默认 `30` 天）的域名；临期域名自动调用 `action=renew` 续期。
- 支持方案 A 随机时间窗口、自适应 `refreshAfter`、Davflare 跨设备同步（**仅同步脱敏结果，绝不上传 API Key/Secret**）。
- 状态页：`http://dnshe-renew.egern/status`；立即检查：`http://dnshe-renew.egern/renew`（支持 `?format=json`）。

## 安装

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/dnshe-renew/dnshe-renew.yaml
```

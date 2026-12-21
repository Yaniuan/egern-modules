# 百度贴吧每日签到

基于 `goooxyz/qinglong-scripts` 中 `tieba_checkin.py` 适配的 Egern 独立签到模块（内置纯 JS RFC 1321 MD5 实现 `tiebaclient!!!` 签名）：

- 开启 `tieba.baidu.com` MITM 后打开一次贴吧自动捕获 `BDUSS`（或填写 `TIEBA_BDUSS`）。
- 自动拉取关注列表并批量签到未签贴吧，支持方案 A 随机时间窗口、自适应 `refreshAfter`、Davflare 跨设备同步与一次性补传。
- 状态页：`https://tieba.baidu.com/__egern/status`；立即签到：`https://tieba.baidu.com/__egern/checkin`（支持 `?format=json`）。

## 安装

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/tieba-checkin/tieba-checkin.yaml
```

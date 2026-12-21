# 微博超话每日签到

基于 `goooxyz/qinglong-scripts` 中 `weibo_checkin.py` 适配的 Egern 独立签到模块：

- 开启 `api.weibo.cn` MITM 后打开微博 App 一次自动捕获 `gsid` 与公共参数（或填写 `WEIBO_GSID`）。
- 自动分页拉取关注的超话列表并批量签到未签超话，支持方案 A 随机时间窗口、自适应 `refreshAfter`、Davflare 跨设备同步与一次性补传。
- 状态页：`https://api.weibo.cn/__egern/status`；立即签到：`https://api.weibo.cn/__egern/checkin`（支持 `?format=json`）。

## 安装

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/weibo-checkin/weibo-checkin.yaml
```

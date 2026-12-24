# QQ音乐 签到与金币领奖

本模块将 ZenmoFeiShi/Qx 的「QQ音乐 签到与金币领奖」签到脚本适配为 Egern 模块，保留原脚本的登录态捕获、定时执行和结果通知行为。

## 安装

在 Egern 中导入：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/qqmusic/qqmusic.yaml?v=2.0.1
```

首次使用时，打开对应 App、小程序或网页，触发模块声明的 MITM 请求以保存登录态；然后按模块参数中的 `CHECKIN_CRON` 等待定时任务，或手动运行「立即执行」。

## 配置

- `QQMUSIC_CAPTURE`：控制登录态捕获，默认开启。
- `QQMUSIC_CAPTURE_NOTIFY`：控制捕获提示，默认开启。
- `QQMUSIC_CHECKIN_ENABLED`：控制计划任务，默认开启。
- `QQMUSIC_CHECKIN_NOTIFY`：控制签到结果通知，默认开启。
- `QQMUSIC_POLICY`：可选的 Egern 策略组名称。
- `CHECKIN_CRON`：默认 `0,5,10,15,20,25,30,35,40,45,50,55 * * * *`，可在模块参数中调整。

凭据只保存在 Egern 本地脚本存储中，不写入仓库。模块中的「状态」入口和桌面小组件只显示最近一条脱敏结果。

## 说明

原脚本来自 [ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx)，当前版本：`2.0.1`。接口或登录态变化时，可能需要同步更新原始脚本逻辑。

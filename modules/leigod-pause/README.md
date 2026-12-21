# 雷神加速器定时暂停

每日定时检查雷神加速器是否仍在计时，如未暂停则自动暂停并复核状态，防止忘记关闭浪费时长。

## 导入链接

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/leigod-pause/leigod-pause.yaml
```

## 安全说明

- 开启 `webapi.leigod.com`、`www.leigod.com` 的 MITM 即可自动捕获 `account_token`（也可通过 `LEIGOD_TOKEN` / `LEIGOD_COOKIE` 手动填写）。
- Davflare 同步**仅上传脱敏后的状态与统计**，绝不上传 `account_token` 或 Cookie。

## 网页状态页与小组件

- 状态页：`https://webapi.leigod.com/__egern/status`（支持 `?format=json`）
- 手动暂停：`https://webapi.leigod.com/__egern/pause`
- 支持全部 7 种桌面/锁屏尺寸，零 `flex`。

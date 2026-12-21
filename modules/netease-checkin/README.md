# 网易云音乐自动签到

内置纯 JS `weapi`（AES-128-CBC + RSA 1024-bit）加密，无需外部依赖或 MITM 抓包后的手动算签，自动完成手机端签到、网页端签到（`403` 自动降级）与云贝签到。

## 导入链接

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/netease-checkin/netease-checkin.yaml
```

## 使用步骤

1. 在 Egern 中开启并信任 `music.163.com`、`interface.music.163.com` 的 MITM 证书。
2. 打开网易云音乐 App 或网页版登录，模块自动捕获 `MUSIC_U` / `__csrf`（也可在模块环境变量填写 `NETEASE_COOKIE`）。
3. 每日按「方案 A」随机时间窗口（默认 `08-11` + `0–14` 秒抖动）自动签到。

## 网页状态页与小组件

- 状态页：`https://music.163.com/__egern/status`（支持 `?format=json`）
- 手动签到：`https://music.163.com/__egern/checkin`（支持 `?force=1` 强刷）
- 小组件支持全部 7 种桌面/锁屏尺寸，零 `flex`，接入 `NETEASE_SYNC_CODE` 后底栏显示 Davflare 同步状态。

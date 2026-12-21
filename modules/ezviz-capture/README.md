# 萤石定时抓拍

免 MITM 调用萤石开放平台 API（`open.ys7.com`），定时从摄像头抓拍一张画面并推送照片链接。

## 导入链接

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/ezviz-capture/ezviz-capture.yaml
```

## 安全说明

- 仅在本机模块环境变量填写 `EZVIZ_AUTH`（格式 `AppKey&Secret`）或 `EZVIZ_APP_KEY` + `EZVIZ_APP_SECRET`。
- Davflare 同步**仅上传脱敏后的抓拍结果与图片链接**，绝不上传 `AppKey`、`AppSecret` 或 `accessToken`。

## 网页状态页与小组件

- 状态页：`http://ezviz-capture.egern/status`（支持 `?format=json`）
- 手动抓拍：`http://ezviz-capture.egern/capture`
- 支持全部 7 种桌面/锁屏尺寸，零 `flex`。

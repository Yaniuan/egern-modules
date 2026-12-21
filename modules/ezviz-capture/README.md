# 萤石定时抓拍

**免 MITM** 调用萤石开放平台 API（`open.ys7.com`），按 Cron 定时从摄像头抓拍一张画面并推送照片链接。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/ezviz-capture/ezviz-capture.yaml
```

## 文件

- `ezviz-capture.yaml`：Egern 模块配置（免 MITM，声明 `CHECKIN_CRON`、`env_schema`、虚拟触发页与桌面小组件）。
- `ezviz-capture.js`：换取 `accessToken`、自动选取在线摄像头、抓拍图片、网页状态页与 7 尺寸状态小组件脚本。

## 使用步骤

1. **无需 MITM**：导入并启用模块即可，无需配置 HTTPS 证书解密。
2. **填写开放平台凭据**：登录 [萤石开放平台](https://open.ys7.com) 查看应用 `AppKey` 与 `AppSecret`，在本机模块环境变量填写 `EZVIZ_AUTH`（格式 `AppKey&Secret` 或分号分隔），或分别填写 `EZVIZ_APP_KEY` 与 `EZVIZ_APP_SECRET`。
3. **查看状态与手动抓拍**：在 Egern 代理环境中访问：
   - 状态页：`http://ezviz-capture.egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即抓拍：`http://ezviz-capture.egern/capture`（追加 `?format=json` 返回 JSON）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「萤石抓拍状态」**（支持全部 7 种尺寸，零 `flex`）。
4. **定时抓拍频率**：默认 `CHECKIN_CRON` 为 `0 8-20/2 * * *`（每天 `08:00–20:00` 每 2 小时抓拍一次，不会跳过同日重复执行）。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `CHECKIN_CRON` | `0 8-20/2 * * *` | 标准 5 字段 Cron，默认每天 `08:00–20:00` 每 2 小时抓拍一次。 |

### 环境变量（`env_schema`）

| 参数名 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :--- | :--- | :--- |
| `EZVIZ_CAPTURE_ENABLED` | `true` | `true` / `false` | 定时自动抓拍开关（不影响手动触发）。 |
| `EZVIZ_CAPTURE_NOTIFY` | `true` | `true` / `false` | 抓拍结果通知开关（包含抓拍图片链接）。 |
| `EZVIZ_AUTH` | *(留空，必填其一)* | `AppKey&Secret` | 萤石开放平台应用凭据（也支持 `;` 分隔），仅在本机 Env 填写。 |
| `EZVIZ_APP_KEY` | *(留空)* | 字符串 | 备用 `AppKey`（与 `EZVIZ_APP_SECRET` 配合使用）。 |
| `EZVIZ_APP_SECRET` | *(留空)* | 字符串 | 备用 `AppSecret`（与 `EZVIZ_APP_KEY` 配合使用）。 |
| `EZVIZ_DEVICE_SERIAL` | *(留空)* | 设备序列号 | 可选，留空时自动选择账号下第一台在线摄像头。 |
| `EZVIZ_CHANNEL_NO` | `1` | 通道号 | 默认 `1`。 |
| `EZVIZ_POLICY` | *(留空)* | Egern 策略组名 | 可选，指定请求策略组；留空使用默认策略。 |
| `EZVIZ_SYNC_CODE` | *(留空)* | Davflare 授权码 | 可选，填写 Davflare「Egern 同步」授权码以启用脱敏状态同步；留空仅本地使用。 |
| `EZVIZ_SYNC_URL` | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务地址；仅在填写 `EZVIZ_SYNC_CODE` 后生效。 |

## 注意事项与安全说明

- 留空 `EZVIZ_SYNC_CODE`（或授权码未通过）时保持纯本地 `ctx.storage` 模式。
- 填写授权码后，Davflare `/api/egern/sync?module=ezviz-capture` **仅上传脱敏后的抓拍结果与图片元数据（`serial` / `channelNo` / `picUrl`），绝不上传 `AppKey`、`AppSecret`、`accessToken` 或授权码**。
- 本模块属于工具模块，默认不纳入「每日签到总览」（`checkin-hub`）。

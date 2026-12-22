# 萤石定时抓拍（`ezviz-capture`）

**免 MITM** 调用萤石开放平台 API（`open.ys7.com`），按 Cron 定时从摄像头抓拍画面并推送照片链接。

- **适用场景**：拥有萤石云摄像头及萤石开放平台账号，希望定时留存快照并接收通知的用户。
- **使用前提**：在萤石开放平台创建应用并获取 `AppKey` 与 `AppSecret`（设备须处于在线状态）。无需开启 MITM。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 填入模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/ezviz-capture/ezviz-capture.yaml
```

## 萤石开放平台 API 与凭据获取步骤

### 实际调用的接口（依据源码）

- 获取令牌：`POST https://open.ys7.com/api/lapp/token/get`（参数：`appKey`、`appSecret`）
- 设备列表（未指定序列号时自动选用第一台在线设备 `status === '1'`）：`POST <areaDomain>/api/lapp/device/list`
- 抓拍图片：`POST <areaDomain>/api/lapp/device/capture`（参数：`accessToken`、`deviceSerial`、`channelNo`）

### 后台获取路径

1. 打开并登录 **[萤石开放平台](https://open.ys7.com)** 开发者控制台。
2. 进入 **应用管理 / 我的应用**，查看或创建应用以获取 `AppKey` 与 `AppSecret`（具体菜单名称以萤石开放平台当前控制台界面为准）。
3. 确保目标摄像头已绑定到该账号下并处于在线状态；如需指定固定设备，可在设备详情页查看 **设备序列号（`deviceSerial`）** 与 **通道号（`channelNo`，单摄通常为 `1`）**。
4. 将获取的凭据填入模块环境变量：
   - 方式 A：`EZVIZ_AUTH` 填 `AppKey&AppSecret`（也支持 `;` 分隔），例如：`ez_demo_key&ez_demo_secret`。
   - 方式 B：分开填入 `EZVIZ_APP_KEY` 与 `EZVIZ_APP_SECRET`。

> **区别提醒**：`EZVIZ_AUTH` 是萤石开放平台应用密钥（**仅本机保存，绝不上传 Davflare**）；`EZVIZ_SYNC_CODE` 是 Davflare 授权码，用于同步脱敏抓拍结果。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `0 8-20/2 * * *` | 标准 5 字段 Cron，默认每天 `08:00–20:00` 每 2 小时抓拍一次。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 格式 / 可选值 | 说明与脱敏示例 |
| :--- | :--- | :--- | :--- | :--- |
| `EZVIZ_CAPTURE_ENABLED` | 否 | `true` | `true` / `false` | 定时自动抓拍开关（不影响手动触发）。 |
| `EZVIZ_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 抓拍结果通知开关（通知内包含图片链接）。 |
| `EZVIZ_AUTH` | **是（或填下方两项）** | *(留空)* | `AppKey&Secret` | 例：`ez_demo_key&ez_demo_secret`（也支持 `;`）。 |
| `EZVIZ_APP_KEY` | 条件必填 | *(留空)* | 字符串 | 备用 `AppKey`。 |
| `EZVIZ_APP_SECRET` | 条件必填 | *(留空)* | 字符串 | 备用 `AppSecret`。 |
| `EZVIZ_DEVICE_SERIAL` | 否 | *(留空)* | 设备序列号 | 例：`C12345678`；留空自动选取第一台在线摄像头。 |
| `EZVIZ_CHANNEL_NO` | 否 | `1` | 正整数 | 通道号，默认 `1`。 |
| `EZVIZ_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，留空使用默认策略。 |
| `EZVIZ_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填后同步脱敏抓拍元数据；留空仅本地使用。 |
| `EZVIZ_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅在填写 `EZVIZ_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`http-status`、`capture`、`status`、`capture-manual`、`notification-test`），无需也不要手动配置。

## 数据获取与触发条件（免 MITM）

- **无需 MITM、无需手动抓包**：本模块不声明任何 `mitm.hostnames`，凭据仅通过 `EZVIZ_AUTH`（或 `EZVIZ_APP_KEY` + `EZVIZ_APP_SECRET`）配置。
- **虚拟控制页匹配规则**：`^http://ezviz-capture\.egern/(?:status|capture)(?:[/?#]|$)`（无需开启 HTTPS MITM）。
- **触发方式**：按 `CHECKIN_CRON` 定时调用萤石开放平台 `open.ys7.com` 换取 `accessToken` 并抓拍；也可通过手动脚本或访问 `http://ezviz-capture.egern/capture` 立即触发，打开 `status` 时若存在未同步快照会自动向 Davflare 补传。

## 执行方式与入口区别

- **定时自动**：`萤石 · 定时抓拍`（按 `CHECKIN_CRON` 每次触发都抓拍，不按日跳过）。
- **手动脚本**：`萤石 · 立即抓拍`（立即抓拍并返回小组件）。
- **Web 状态页**：`http://ezviz-capture.egern/status`（支持 `?format=json`）。
- **Web 手动抓拍**：`http://ezviz-capture.egern/capture`（支持 `?format=json`）。
- **桌面 / 锁屏小组件**：**「萤石抓拍状态」**（7 种尺寸，零 `flex`）。
- **通知测试**：`萤石 · 通知测试`。

## 本地存储、Davflare 同步与总览关联

- **本地存储键**：`ezviz.last_result`、`ezviz.last_success`、`ezviz.last_stats`、`ezviz.sync_status`、`ezviz.last_synced_sig`。
- **Davflare 同步**：`/api/egern/sync?module=ezviz-capture`，**仅上传脱敏后的 `lastSuccess` / `lastResult` 与元数据（`serial` / `channelNo` / `picUrl`），绝不上传 `AppKey`、`AppSecret`、`accessToken` 或授权码**（`meta.hasAuth` 固定为 `false`）。失败结果也会同步并保留上次成功快照。
- **总览关联（`checkin-hub` & Davflare `#/egern`）**：已默认纳入 **「工具与自动化」** 分区，跨日不视为过期；状态语义为 `已抓拍` / `离线`（`no_online_device`）/ `失败` / `未配置` / `凭据失效` / `未运行`。
- **验证方法**：访问 `http://ezviz-capture.egern/capture` → 在 Davflare `#/egern` 确认出现 `ezviz-capture` → 刷新 `http://checkin-hub.egern/refresh` 确认总览展示。

## 常见错误与排查

- **`换取 Token 失败`**：核对 `AppKey` / `AppSecret` 是否成对且无多余空格，或应用状态是否受限。
- **`账号下没有在线摄像头`（`离线`）**：确认设备已通电联网并绑定在当前萤石账号下，或检查 `EZVIZ_DEVICE_SERIAL` 是否填错。
- **`抓拍失败`**：部分设备开启视频加密或配额用尽时开放平台会返回错误码，可在状态页查看具体 `msg` / `code`。
- **总览未显示**：确认已填写 `EZVIZ_SYNC_CODE`、已执行过一次抓拍或打开状态页触发补传，且授权码包含 `ezviz-capture`（或 `*`）。

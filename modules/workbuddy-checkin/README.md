# WorkBuddy 每日签到

**免 MITM** 调用 WorkBuddy 官方接口完成每日两段式签到（先查状态、未签再签）、`refresh_token` 到期自动续期与剩余积分查询的 Egern 模块。协议适配自 [Yaniuan/CF-Workers-WBDaily](https://github.com/Yaniuan/CF-Workers-WBDaily)（上游 [CMToolbox/CF-Workers-WBDaily](https://github.com/CMToolbox/CF-Workers-WBDaily)）。

```text
POST https://copilot.tencent.com/v2/plugin/auth/token/refresh
POST https://copilot.tencent.com/v2/billing/meter/checkin-status
POST https://copilot.tencent.com/v2/billing/meter/daily-checkin
POST https://copilot.tencent.com/billing/meter/get-user-resource-summary
```

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/workbuddy-checkin/workbuddy-checkin.yaml
```

## 文件

- `workbuddy-checkin.yaml`：Egern 模块配置（免 MITM、`env_schema`、Cron、虚拟状态/触发页与桌面小组件）。
- `workbuddy-checkin.js`：凭据解析与轮换持久化、JWT 过期检测与自动续期、两段式签到、剩余积分摘要、方案 A 随机调度、Davflare 脱敏同步、HTML/JSON 状态页与 7 尺寸小组件。

## 使用步骤（免 MITM）

1. **导入并启用模块**：无需开启 MITM 或抓包。
2. **填写凭据（仅存本机 Env）**：打开 **工具 → 模块 → WorkBuddy 每日签到 → 环境变量**，填写：
   - `WORKBUDDY_TOKEN`：WorkBuddy `access_token`（支持裸 JWT、带 `Bearer ` 前缀，或直接粘贴单账号 JSON 对象）；
   - `WORKBUDDY_REFRESH_TOKEN`：**强烈建议同时填写**（`access_token` 仅短期有效且会被上游轮换，填写后会在到期前 5 分钟或遇 HTTP `401` 时自动续期并回写本地存储）；
   - `WORKBUDDY_UID`（可选）：填写后随请求发送 `X-User-Id`，部分账号查剩余积分需要此字段。
3. **查看状态与手动签到**：
   - 状态页（Safari / 快捷指令）：`http://workbuddy-checkin.egern/status`（追加 `?format=json` 返回 JSON）
   - 手动立即签到：`http://workbuddy-checkin.egern/checkin`（追加 `?force=1` 强制重跑）
   - 桌面 / 锁屏小组件：添加 **「WorkBuddy 签到状态」**（仅用于展示状态，点击跳转 Egern App）。
4. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的 `WORKBUDDY_RANDOM_SCHEDULE`，每天在 `WORKBUDDY_RANDOM_WINDOW`（默认 `08-11`）内随机挑选时间点并附带 `0–14` 秒抖动执行一次。

## 模块参数与环境变量说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时按固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `WORKBUDDY_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 控制每日定时签到开关（不影响手动触发）。 |
| `WORKBUDDY_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 控制签到结果系统通知。 |
| `WORKBUDDY_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 开启后每天在时间窗口内随机执行一次；关闭后按 Cron 每次直接执行。 |
| `WORKBUDDY_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 随机执行小时区间；修改后请确保 `CHECKIN_CRON` 覆盖该时段。 |
| `WORKBUDDY_TOKEN` | 是 | *(留空)* | JWT / `Bearer ...` / 单账号 JSON | 仅存本机 Env 的 `access_token`。 |
| `WORKBUDDY_REFRESH_TOKEN` | 建议 | *(留空)* | 字符串 | 仅存本机 Env 的 `refresh_token`，用于自动续期。 |
| `WORKBUDDY_UID` | 否 | *(留空)* | 字符串 | 可选，`X-User-Id` 请求头，积分配额查询建议填写。 |
| `WORKBUDDY_ENTERPRISE_ID` | 否 | *(留空)* | 字符串 | 可选，同时发送 `X-Enterprise-Id` 与 `X-Tenant-Id`。 |
| `WORKBUDDY_DOMAIN` | 否 | *(留空)* | 字符串 | 可选，`X-Domain` 请求头。 |
| `WORKBUDDY_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，指定请求 `copilot.tencent.com` 的策略组。 |
| `WORKBUDDY_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，开启跨设备**脱敏状态同步**（绝不上传 token）。 |
| `WORKBUDDY_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 服务地址；仅填 `WORKBUDDY_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本自动注入，无需手动配置。

## 关键机制与错误区分

- **自动续期与轮换持久化**：先解码 JWT `exp`（不验签），到期前 5 分钟自动调用 `POST /v2/plugin/auth/token/refresh` 换新并持久化到 `ctx.storage`；若环境变量中的 `WORKBUDDY_TOKEN` / `WORKBUDDY_REFRESH_TOKEN` 发生变更（指纹不同），会自动覆盖本地旧轮换值。
- **幂等已签处理**：先调用 `checkin-status`，已签直接跳过 `daily-checkin`；若 `daily-checkin` 返回非 2xx 且业务体包含 `code: 10001`，同样视为今日已签到成功。
- **HTTP `401` vs `403`**：
  - `401`（若带 `refresh_token` 会先强刷重试 1 次，仍失败）→ 判定为 `auth_expired`（登录失效）；
  - `403` → 按上游实际行为判定为 `network_error`（出口 IP 风控/限流），**不会误报为登录失效**。
- **本地存储键**：`workbuddy.access_token`、`workbuddy.refresh_token`、`workbuddy.expires_at`、`workbuddy.domain`、`workbuddy.env_auth_sig`、`workbuddy.auth_updated_at`、`workbuddy.last_result`、`workbuddy.last_success`、`workbuddy.last_stats`、`workbuddy.daily_plan`、`workbuddy.sync_status`、`workbuddy.last_synced_sig`。
- **Davflare 同步边界**：仅上传脱敏后的签到状态、摘要、剩余积分与连续天数，**绝不上传 `access_token` / `refresh_token` 或任何凭据**。

# 雷神加速器定时暂停（`leigod-pause`）

自动捕获雷神加速器 `account_token`，每日定时检查账号是否仍在计时；若未暂停则自动发起暂停并二次查询复核，防止忘记关闭加速器白白扣除时长。

- **适用场景**：使用雷神加速器时长套餐、希望每日自动兜底暂停的用户。
- **使用前提**：在 Egern 开启 MITM 并信任根证书（用于自动抓包），或手动填入 `LEIGOD_TOKEN` / `LEIGOD_COOKIE`。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 填入模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/leigod-pause/leigod-pause.yaml
```

## 凭据来源与获取步骤

### 方式一：Egern MITM 自动捕获（推荐）

1. 在 Egern 开启 **HTTPS 解密（MITM）** 并确认已信任根证书。模块自动声明域名：`webapi.leigod.com`、`www.leigod.com`。
2. 在 Egern VPN 运行期间，打开雷神加速器网页或客户端并登录账号，发起任意接口请求。
3. 模块会从请求 Cookie / JSON Body 的 `account_token` 字段或响应体 `data.login_info.account_token` 自动保存凭证，并推送 **「雷神加速器凭证抓取完成」** 通知。

### 方式二：手动获取（无法开启 MITM 时备用）

1. 在电脑浏览器登录雷神加速器官网（`https://www.leigod.com/`），打开开发者工具（F12 → Network）。
2. 查看发往 `webapi.leigod.com` 的请求（如 `/api/user/info`），从 Cookie 或 JSON 请求体中复制 `account_token` 的值（仅填值本身，不要带 `account_token=` 前缀）。
3. 填入模块环境变量 `LEIGOD_TOKEN`；或直接将整段 Cookie 填入 `LEIGOD_COOKIE`（脚本会自动提取）。

> **区别提醒**：`LEIGOD_TOKEN` / `LEIGOD_COOKIE` 是雷神账号登录凭证（**仅本机保存，绝不上传 Davflare**）；`LEIGOD_SYNC_CODE` 是 Davflare 授权码，用于同步脱敏暂停状态。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `0 3 * * *` | 标准 5 字段 Cron，默认每天凌晨 `03:00` 检查一次；若开启随机窗口请设为覆盖对应时段（如 `*/5 3-3 * * *`）。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 格式 / 可选值 | 说明与脱敏示例 |
| :--- | :--- | :--- | :--- | :--- |
| `LEIGOD_CAPTURE` | 否 | `true` | `true` / `false` | 是否自动捕获 `account_token`。 |
| `LEIGOD_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 捕获凭证时是否发送通知。 |
| `LEIGOD_PAUSE_ENABLED` | 否 | `true` | `true` / `false` | 定时自动暂停开关（不影响手动触发）。 |
| `LEIGOD_PAUSE_NOTIFY` | 否 | `true` | `true` / `false` | 暂停结果通知开关。 |
| `LEIGOD_NOTIFY_ON_NOOP` | 否 | `false` | `true` / `false` | 已处于暂停状态时是否也推送通知。 |
| `LEIGOD_RANDOM_SCHEDULE` | 否 | `false` | `true` / `false` | 是否启用随机窗口执行（默认关闭，按固定 Cron 执行）。 |
| `LEIGOD_RANDOM_WINDOW` | 否 | `03-04` | `开始-结束`（UTC+8） | 开启随机窗口时使用。 |
| `LEIGOD_TOKEN` | 条件必填 | *(留空)* | 字符串 | 备用 `account_token`（例：`lg_demo_token_xxx`），优先级高于自动捕获。 |
| `LEIGOD_COOKIE` | 否 | *(留空)* | Cookie 字符串 | 备用 Cookie（例：`account_token=lg_demo_token_xxx`）。 |
| `LEIGOD_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，留空使用默认策略。 |
| `LEIGOD_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填后同步脱敏暂停状态；留空仅本地使用。 |
| `LEIGOD_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅在填写 `LEIGOD_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`capture-request`、`capture-response`、`http-pause`、`http-status`、`pause`、`status`、`pause-manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则与通知机制

- **MITM 声明域名**：`webapi.leigod.com`、`www.leigod.com`。
- **实际匹配规则（YAML 与脚本一致）**：
  - 请求抓包（`capture-request`）：`^https://(?:webapi\.leigod\.com/(?!__egern/)|www\.leigod\.com/)`（提取请求 Cookie 或 JSON 请求体中的 `account_token`，排除 `/__egern/` 虚拟页）。
  - 响应抓包（`capture-response`）：`^https://(?:webapi\.leigod\.com/(?!__egern/)|www\.leigod\.com/)`（提取 JSON 响应中的 `data.login_info.account_token` 或 `data.account_token`）。
- **提取字段与用途**：保存 `leigod.account_token`，用于调用雷神接口查询加速状态并执行自动暂停及二次复核。
- **统一抓取与通知行为**：
  - **每次访问都会重新抓取并比对**，不会因为本地已有缓存而跳过。
  - **参与变化比对的关键字段**：`accountToken`（忽略其他 Cookie、空白字符和时间戳）。
  - 首次捕获 → 弹窗「雷神加速器凭证抓取完成」；值完全相同 → **静默不弹窗**；`account_token` 变化 → 更新存储并弹窗「雷神加速器凭证已更新」；空值/无效响应 → 忽略，不覆盖已有有效数据、不误报。
  - 同一页面短时间并发触发多次匹配请求时，内置 2 秒 `WeakMap` 去重守卫，最多弹窗 1 次。

## 执行方式与入口区别

- **定时自动**：`雷神加速器 · 定时暂停`（默认每天 `03:00` 检查；若已在暂停状态不重复发暂停请求）。
- **手动脚本**：`雷神加速器 · 立即暂停`（跳过定时限制立即执行并复核）。
- **Web 状态页**：`https://webapi.leigod.com/__egern/status`（追加 `?format=json` 返回脱敏 JSON）。
- **Web 手动暂停**：`https://webapi.leigod.com/__egern/pause`（立即检查并暂停，支持 `?format=json`）。
- **桌面 / 锁屏小组件**：**「雷神加速器暂停状态」**（7 种尺寸，零 `flex`）。
- **通知测试**：`雷神加速器 · 通知测试`。

## 本地存储、Davflare 同步与总览关联

- **本地存储键**：`leigod.account_token`、`leigod.auth_updated_at`、`leigod.last_result`、`leigod.last_success`、`leigod.last_stats`、`leigod.daily_plan`、`leigod.capture_notice_state`、`leigod.sync_status`、`leigod.last_synced_sig`。
- **Davflare 同步**：`/api/egern/sync?module=leigod-pause`，**仅上传脱敏后的 `lastSuccess` / `lastResult` 与状态统计（`paused` / `pauseStatusId` / `lastPauseTime`），绝不上传 `account_token` 或 Cookie**（`meta.hasAuth` 固定为 `false`）。失败结果也会同步并保留上次成功快照。
- **总览关联（`checkin-hub` & Davflare `#/egern`）**：已默认纳入 **「工具与自动化」** 分区，跨日不视为过期；状态为 `已暂停` / `待确认` / `失败` / `未配置` / `凭据失效` / `未运行`。
- **验证方法**：访问 `https://webapi.leigod.com/__egern/pause` → 在 Davflare `#/egern` 确认出现 `leigod-pause` → 刷新 `http://checkin-hub.egern/refresh` 确认总览展示。

## 常见错误与排查

- **未登录 / 凭证失效（`400006`）**：雷神 `account_token` 有有效期，重新在客户端/网页登录（保持 Egern MITM 开启）或更新 `LEIGOD_TOKEN` 即可恢复。
- **待确认**：暂停接口返回成功但二次查询 `/api/user/info` 未确认到 `pause_status_id === 1`，建议打开雷神客户端手动核实。
- **总览未显示**：确认已填 `LEIGOD_SYNC_CODE`、已执行过一次暂停或打开状态页触发补传，且授权码允许 `leigod-pause`（或 `*`）。

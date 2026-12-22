# V2EX 每日签到

面向 **V2EX** 的每日自动签到 Egern 模块。开启 HTTPS MITM 后访问 `www.v2ex.com` 即可自动捕获 `A2` 登录 Cookie，按随机时间窗口解析 `once` 参数完成每日铜币领取与连签天数统计。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/v2ex-checkin/v2ex-checkin.yaml
```

## 文件

- `v2ex-checkin.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、虚拟触发页与桌面小组件）。
- `v2ex-checkin.js`：`A2` Cookie 捕获、每日任务页面解析与领取、随机时间窗口调度、网页状态页与 7 尺寸状态小组件脚本。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块自动声明以下 MITM 域名：
   - `www.v2ex.com`
2. **启用模块并捕获登录态**：在 Egern VPN 运行期间登录并访问一次 `https://www.v2ex.com`，模块自动捕获 `A2` 等 Cookie（也可在模块 Env 填写 `V2EX_COOKIE`）。
3. **查看状态与手动签到**：
   - 状态页：`https://www.v2ex.com/__egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即签到：`https://www.v2ex.com/__egern/checkin`（追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「V2EX签到状态」**（支持全部 7 种尺寸，零 `flex`）。
4. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的 `V2EX_RANDOM_SCHEDULE` 与 `V2EX_RANDOM_WINDOW`（`08-11`），每天在窗口内随机挑选时间点并附带 `0–14` 秒抖动执行一次；未到点或今日已签时毫秒级跳过。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时改为固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `V2EX_CAPTURE` | 否 | `true` | `true` / `false` | 访问 `www.v2ex.com` 时自动捕获 `A2` 等 Cookie；关闭后保留已有凭据但不再更新。 |
| `V2EX_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 首次抓取或 `A2` 变化时的通知开关；关闭后静默保存。 |
| `V2EX_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 每日自动签到开关（不影响手动触发）。 |
| `V2EX_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 签到结果通知开关。 |
| `V2EX_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 是否启用随机时间窗口调度。 |
| `V2EX_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 随机执行时间窗口，需与 `CHECKIN_CRON` 覆盖时段一致。 |
| `V2EX_COOKIE` | 条件必填 | *(留空)* | 完整 Cookie 字符串 | 备用 V2EX Cookie（含 `A2`，仅本机 Env）；自动抓包不可用时填写。 |
| `V2EX_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，填写访问 `www.v2ex.com` 所使用的策略组名称；留空使用默认策略。 |
| `V2EX_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填写 Davflare「Egern 同步」授权码以启用跨设备同步；留空仅本地使用。 |
| `V2EX_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务地址；仅在填写 `V2EX_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`capture-request`、`http-checkin`、`http-status`、`checkin`、`status`、`checkin-manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则与通知机制

- **触发页面与操作**：在 Egern VPN 与 MITM 运行期间，登录并访问一次 `https://www.v2ex.com`。
- **MITM 声明域名**：`www.v2ex.com`。
- **实际匹配规则（YAML 与脚本一致）**：
  - 请求抓包（`capture-request`）：`^https://www\.v2ex\.com/(?!__egern/)`（自动排除 `/__egern/` 虚拟页）。
- **提取字段与用途**：从请求头 `Cookie` 提取并合并保存 `A2` 等 Cookie 至 `v2ex.cookies`，用于访问每日签到页解析 `once` 参数并领取铜币。
- **统一抓取与通知行为**：
  - **每次访问都会重新抓取并比对**，不会因为本地已有缓存而跳过。
  - **参与变化比对的关键字段**：`cookies.A2`（忽略 `PB3_SESSION`、`V2EX_TAB` 等易变/无关 Cookie、顺序和时间戳）。
  - 首次捕获 `A2` → 弹窗「V2EX 登录态抓取完成」；`A2` 未变 → **静默不弹窗**；`A2` 变化 → 更新存储并弹窗「V2EX 登录态已更新」；缺失/为空 → 忽略，不覆盖已有有效数据、不误报。
  - 同一页面短时间并发触发多次匹配请求时，内置 2 秒 `WeakMap` 去重守卫，最多弹窗 1 次。

## 凭据来源与备用获取

- **自动捕获（推荐）**：开启 Egern MITM（已声明 `www.v2ex.com`）后，在 VPN 开启状态下登录并访问 `https://www.v2ex.com`，模块自动捕获 `A2` Cookie。
- **手动获取（备用）**：电脑浏览器登录 `https://www.v2ex.com` → F12 → Application/存储 → Cookies → `https://www.v2ex.com`，复制完整 Cookie（必须包含 `A2=...`）填入 `V2EX_COOKIE`（例：`A2=demo_a2_value`）。
- **区别提醒**：`V2EX_COOKIE` 是 V2EX 登录态；`V2EX_SYNC_CODE` 是 Davflare `#/egern` 授权码。

## 本地存储、总览关联与验证

- **本地存储键**：`v2ex.cookies`、`v2ex.auth_updated_at`、`v2ex.last_result`、`v2ex.last_success`、`v2ex.last_stats`、`v2ex.daily_plan`、`v2ex.capture_notice_state`、`v2ex.sync_status`、`v2ex.last_synced_sig`。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区与 Davflare `#/egern` 总览；展示连续登录天数与签到状态。
- **验证步骤**：访问 `https://www.v2ex.com/__egern/checkin` → 查看领取结果与秒级 `数据日期` → 如已填 `V2EX_SYNC_CODE`，在 Davflare `#/egern` 确认 `v2ex-checkin` 后刷新 `http://checkin-hub.egern/refresh`。

## 常见错误与排查

- **连接超时 / 无法访问 `www.v2ex.com`**：在 `V2EX_POLICY` 指定可访问 V2EX 的代理策略组。
- **未找到 `once` 参数 / 跳转登录页**：说明 `A2` 已过期，重新在浏览器或 App 登录一次（开启 MITM）或更新 `V2EX_COOKIE`。
- **总览未显示**：确认授权码允许 `v2ex-checkin`（或 `*`）且已至少执行过一次签到上传。

## 跨设备同步与安全说明

- 留空 `V2EX_SYNC_CODE`（或授权码未通过）时保持纯本地 `ctx.storage` 模式。
- 填写授权码后，模块会将签到结果、连签天数与捕获的 Cookie 同步至你自建的 Davflare `/api/egern/sync?module=v2ex-checkin`，供多设备复用；刷新失败不会覆盖最后一次成功结果。
- 小组件、HTML/JSON 状态页与通知中**绝不**展示 `A2` Cookie 或授权码。
- `schedule` 与 `__egern/*` 虚拟页均依赖 Egern VPN 与 MITM 处于运行状态。

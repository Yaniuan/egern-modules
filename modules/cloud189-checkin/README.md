# 天翼云盘自动签到

面向 **天翼云盘** 的每日自动签到 Egern 模块。开启 HTTPS MITM 后登录或访问天翼云盘即可自动捕获 OAuth 令牌（`accessToken` / `refreshToken` / `sessionKey`），支持 `refreshToken` 自动续期，按随机时间窗口完成个人签到、可选家庭签到及云盘容量查询。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/cloud189-checkin/cloud189-checkin.yaml
```

## 文件

- `cloud189-checkin.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、虚拟触发页与桌面小组件）。
- `cloud189-checkin.js`：OAuth 令牌捕获与自动续期、个人/家庭签到、容量查询、随机时间窗口调度、网页状态页与 7 尺寸状态小组件脚本。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块自动声明以下 MITM 域名：
   - `cloud.189.cn`
   - `api.cloud.189.cn`
   - `open.e.189.cn`
2. **启用模块并捕获令牌**：在 Egern VPN 运行期间打开天翼云盘 App 或网页版登录，模块会同时从请求与响应中自动捕获 `accessToken`、`refreshToken` 与 `sessionKey`（也可在模块 Env 手动填写备用值）。
3. **查看状态与手动签到**：
   - 状态页：`https://cloud.189.cn/__egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即签到：`https://cloud.189.cn/__egern/checkin`（追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「天翼云盘签到状态」**（支持全部 7 种尺寸，零 `flex`）。
4. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的 `CLOUD189_RANDOM_SCHEDULE` 与 `CLOUD189_RANDOM_WINDOW`（`08-11`），每天在窗口内随机挑选时间点并附带 `0–14` 秒抖动执行一次；未到点或今日已签时毫秒级跳过。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时改为固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `CLOUD189_CAPTURE` | 否 | `true` | `true` / `false` | 是否自动抓取天翼云盘登录令牌；关闭后保留已有凭据但不再更新。 |
| `CLOUD189_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 首次抓取或关键令牌变化时的通知开关；关闭后静默保存。 |
| `CLOUD189_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 每日自动签到开关（不影响手动触发）。 |
| `CLOUD189_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 签到结果通知开关。 |
| `CLOUD189_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 是否启用随机时间窗口调度。 |
| `CLOUD189_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 随机执行时间窗口，需与 `CHECKIN_CRON` 覆盖时段一致。 |
| `CLOUD189_ACCESS_TOKEN` | 条件必填 | *(留空)* | 字符串 | 备用 `accessToken`（仅本机 Env）；自动抓包不可用时填写。 |
| `CLOUD189_REFRESH_TOKEN` | 否 | *(留空)* | 字符串 | 备用 `refreshToken`（用于 `accessToken` 失效时自动续期，仅本机 Env）。 |
| `CLOUD189_SESSION_KEY` | 否 | *(留空)* | 字符串 | 备用 `sessionKey`（仅本机 Env）。 |
| `CLOUD189_FAMILIES` | 否 | *(留空)* | 英文逗号分隔或 JSON 数组 | 家庭组名称列表；留空仅执行个人签到。 |
| `CLOUD189_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，指定请求策略组；留空使用默认策略。 |
| `CLOUD189_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填写 Davflare「Egern 同步」授权码以启用跨设备同步；留空仅本地使用。 |
| `CLOUD189_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务地址；仅在填写 `CLOUD189_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`capture-request`、`capture-response`、`http-checkin`、`http-status`、`checkin`、`status`、`checkin-manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则与通知机制

- **触发页面与操作**：在 Egern VPN 与 MITM 运行期间，打开 **天翼云盘 App** 或登录网页版 `https://cloud.189.cn` 即可自动触发。
- **MITM 声明域名**：`cloud.189.cn`、`api.cloud.189.cn`、`open.e.189.cn`。
- **实际匹配规则（YAML 与脚本一致）**：
  - 请求抓包（`capture-request`）：`^https://(?:cloud\.189\.cn/(?!__egern/)|api\.cloud\.189\.cn/|open\.e\.189\.cn/)`（从 URL 查询串/请求体提取 `accessToken`、`refreshToken`、`sessionKey`，自动排除 `/__egern/` 虚拟页）。
  - 响应抓包（`capture-response`）：`^https://(?:cloud\.189\.cn/(?!__egern/)|api\.cloud\.189\.cn/|open\.e\.189\.cn/)`（从 JSON 响应提取 `accessToken`、`refreshToken`、`sessionKey`）。
- **提取字段与用途**：保存 `cloud189.access_token`、`cloud189.refresh_token`、`cloud189.session_key`，用于获取/续期 `sessionKey` 并执行个人签到、家庭签到及容量查询。
- **统一抓取与通知行为**：
  - **每次访问都会重新抓取并比对**，不会因为本地已有缓存而跳过。
  - **参与变化比对的关键字段**：`accessToken`、`refreshToken`、`sessionKey`（忽略空白、无关参数和时间戳）。
  - 首次捕获 `accessToken` 或 `sessionKey` → 弹窗「天翼云盘登录态抓取完成」（仅 `refreshToken` 时为「抓取进行中」）；关键字段未变 → **静默不弹窗**；任意核心字段变化 → 更新存储并弹窗「天翼云盘登录态已更新」；空白/非 JSON 响应 → 忽略，不覆盖已有有效数据、不误报。
  - 同一页面短时间并发触发多次匹配请求时，内置 2 秒 `WeakMap` 去重守卫，最多弹窗 1 次。

## 凭据来源与备用获取

- **自动捕获（推荐）**：开启 Egern MITM（已声明 `cloud.189.cn`、`api.cloud.189.cn`、`open.e.189.cn`）后，在 VPN 开启状态下打开天翼云盘 App 或登录网页版 `https://cloud.189.cn`，模块同时从请求与响应中自动捕获 `accessToken`、`refreshToken` 与 `sessionKey`。
- **手动获取（备用）**：若需手动填写，可从抓包工具（过滤 `cloud.189.cn` / `open.e.189.cn` 的登录或刷新接口响应/请求头）提取对应字段值分别填入 `CLOUD189_ACCESS_TOKEN`、`CLOUD189_REFRESH_TOKEN`、`CLOUD189_SESSION_KEY`（均填脱敏后的纯值，不要填授权码）。
- **区别提醒**：上述三项为天翼云盘 OAuth 凭据；`CLOUD189_SYNC_CODE` 是 Davflare `#/egern` 授权码。

## 本地存储、总览关联与验证

- **本地存储键**：`cloud189.access_token`、`cloud189.refresh_token`、`cloud189.session_key`、`cloud189.auth_updated_at`、`cloud189.last_result`、`cloud189.last_success`、`cloud189.last_stats`、`cloud189.daily_plan`、`cloud189.capture_notice_state`、`cloud189.sync_status`、`cloud189.last_synced_sig`。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区与 Davflare `#/egern` 总览；展示当日奖励空间（如 `+120M`）与签到状态。
- **验证步骤**：访问 `https://cloud.189.cn/__egern/checkin` → 查看奖励空间与秒级 `数据日期` → 如已填 `CLOUD189_SYNC_CODE`，在 Davflare `#/egern` 确认 `cloud189-checkin` 后刷新 `http://checkin-hub.egern/refresh`。

## 常见错误与排查

- **令牌失效且自动续期失败**：检查是否捕获到有效的 `refreshToken`；重新打开天翼云盘 App 登录一次即可刷新整套令牌。
- **家庭签到未执行**：确认 `CLOUD189_FAMILIES` 填写的家庭名称与账号内一致（留空仅执行个人签到）。
- **总览未显示**：确认已填 `CLOUD189_SYNC_CODE`、已执行过签到上传，且授权范围允许 `cloud189-checkin`（或 `*`）。

## 跨设备同步与安全说明

- 留空 `CLOUD189_SYNC_CODE`（或授权码未通过）时保持纯本地 `ctx.storage` 模式。
- 填写授权码后，模块会将签到结果、容量统计与捕获的 OAuth 令牌同步至你自建的 Davflare `/api/egern/sync?module=cloud189-checkin`，供多设备复用；刷新失败不会覆盖最后一次成功结果。
- 小组件、HTML/JSON 状态页与通知中**绝不**展示 `accessToken`、`refreshToken`、`sessionKey` 或授权码。
- `schedule` 与 `__egern/*` 虚拟页均依赖 Egern VPN 与 MITM 处于运行状态。

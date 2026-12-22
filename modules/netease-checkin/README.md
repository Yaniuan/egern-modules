# 网易云音乐自动签到

面向 **网易云音乐** 的每日自动签到 Egern 模块。内置纯 JS `weapi`（AES-128-CBC + 1024-bit RSA）加密，无需外部依赖即可自动完成**手机端签到、网页端签到（遇到 `403` 风控自动降级）与云贝签到**。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/netease-checkin/netease-checkin.yaml
```

## 文件

- `netease-checkin.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、虚拟触发页与桌面小组件）。
- `netease-checkin.js`：纯 JS `weapi` 加密、Cookie 捕获与最小 Cookie 回退、每日签到、随机时间窗口调度、网页状态页与 7 尺寸状态小组件脚本。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块自动声明以下 MITM 域名：
   - `music.163.com`
   - `interface.music.163.com`
2. **启用模块并捕获登录态**：在 Egern VPN 运行期间打开网易云音乐 App 或网页版登录，模块会自动捕获 `MUSIC_U` / `__csrf` 与完整 Cookie（也可在模块 Env 手动填写 `NETEASE_COOKIE`）。
3. **查看状态与手动签到**：
   - 状态页：`https://music.163.com/__egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即签到：`https://music.163.com/__egern/checkin`（追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「网易云音乐签到状态」**（支持全部 7 种尺寸，零 `flex`）。
4. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的 `NETEASE_RANDOM_SCHEDULE` 与 `NETEASE_RANDOM_WINDOW`（`08-11`），每天在窗口内随机挑选时间点并附带 `0–14` 秒抖动执行一次；未到点或今日已签时毫秒级跳过。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时改为固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `NETEASE_CAPTURE` | 否 | `true` | `true` / `false` | 是否自动抓取网易云音乐登录 Cookie；关闭后保留已有凭据但不再更新。 |
| `NETEASE_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 首次抓取或关键字段变化时的通知开关；关闭后静默保存。 |
| `NETEASE_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 每日自动签到开关（不影响手动触发）。 |
| `NETEASE_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 签到结果通知开关。 |
| `NETEASE_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 是否启用随机时间窗口调度。 |
| `NETEASE_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 随机执行时间窗口，需与 `CHECKIN_CRON` 覆盖时段一致。 |
| `NETEASE_COOKIE` | 条件必填 | *(留空)* | 完整 Cookie 或 `MUSIC_U` 值 | 备用 Cookie（仅本机 Env）；自动抓包不可用时填写。 |
| `NETEASE_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，指定请求策略组；留空使用默认策略。 |
| `NETEASE_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填写 Davflare「Egern 同步」授权码以启用跨设备同步；留空仅本地使用。 |
| `NETEASE_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务地址；仅在填写 `NETEASE_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`capture-request`、`http-checkin`、`http-status`、`checkin`、`status`、`checkin-manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则与通知机制

- **触发页面与操作**：在 Egern VPN 与 MITM 运行期间，打开 **网易云音乐 App** 或登录网页版 `https://music.163.com` 发起请求即可触发。
- **MITM 声明域名**：`music.163.com`、`interface.music.163.com`。
- **实际匹配规则（YAML 与脚本一致）**：
  - 请求抓包（`capture-request`）：`^https://(?:music\.163\.com/(?!__egern/)|interface\.music\.163\.com/)`（自动排除 `/__egern/` 虚拟页）。
- **提取字段与用途**：从请求头 `Cookie` 提取并保存 `musicU`（`MUSIC_U`）、`csrf`（`__csrf`）与 `fullCookie` 至 `netease.cookies`，用于纯 JS `weapi` 加密完成手机端、网页端及云贝签到。
- **统一抓取与通知行为**：
  - **每次访问都会重新抓取并比对**，不会因为本地已有缓存而跳过。
  - **参与变化比对的关键字段**：`musicU`、`csrf`（忽略 `fullCookie` 顺序、`NMTID`/`WEVNSM` 等无关 Cookie 和时间戳）。
  - 首次捕获有效 `MUSIC_U` → 弹窗「网易云音乐登录态抓取完成」；`musicU` 与 `csrf` 未变 → **静默不弹窗**；任意变化 → 更新存储并弹窗「网易云音乐登录态已更新」；缺失 `MUSIC_U` → 忽略，不覆盖已有有效数据、不误报。
  - 同一页面短时间并发触发多次匹配请求时，内置 2 秒 `WeakMap` 去重守卫，最多弹窗 1 次。

## 凭据来源与备用获取

- **自动捕获（推荐）**：开启 Egern MITM（已声明 `music.163.com`、`interface.music.163.com`）后，打开网易云音乐 App 或登录网页版 `https://music.163.com`，自动捕获 `MUSIC_U` / `__csrf` 与完整 Cookie。
- **手动获取（备用）**：在电脑浏览器登录 `https://music.163.com` → F12 开发者工具 → Application/存储 → Cookies → `https://music.163.com`，复制 `MUSIC_U` 值（或完整 Cookie 字符串）填入 `NETEASE_COOKIE`（例：`MUSIC_U=demo_music_u; __csrf=demo_csrf`）。
- **区别提醒**：`NETEASE_COOKIE` 为网易云音乐登录态；`NETEASE_SYNC_CODE` 为 Davflare `#/egern` 授权码。

## 本地存储、总览关联与验证

- **本地存储键**：`netease.cookies`、`netease.auth_updated_at`、`netease.last_result`、`netease.last_success`、`netease.last_stats`、`netease.daily_plan`、`netease.capture_notice_state`、`netease.sync_status`、`netease.last_synced_sig`。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区与 Davflare `#/egern` 总览；展示云贝数量（如 `+10云贝`）或 `云贝已签`。
- **验证步骤**：访问 `https://music.163.com/__egern/checkin` → 查看各端签到结果与秒级 `数据日期` → 如已填 `NETEASE_SYNC_CODE`，在 Davflare `#/egern` 确认 `netease-checkin` 后刷新 `http://checkin-hub.egern/refresh`。

## 常见错误与排查

- **`网页:风控跳过`**：网易云网页端签到偶发返回 HTTP `403`，模块会自动降级并保留手机端与云贝签到结果，属正常保护行为。
- **登录态失效**：在 Egern MITM 开启时重新打开网易云音乐 App/网页版刷新 `MUSIC_U`，或更新 `NETEASE_COOKIE`。
- **总览未显示**：确认授权码允许 `netease-checkin`（或 `*`）且已至少成功运行上传一次。

## 注意事项与安全说明

- 若完整 Cookie 调用 `/weapi/nuser/account/get` 失败，脚本会自动回退使用最小 Cookie（`MUSIC_U` + `__csrf`）重试一次；若网页端签到返回 `403` 风控，会记录「网页:风控跳过」而不影响手机端与云贝签到结果。
- 填写 `NETEASE_SYNC_CODE` 后会同步签到结果、云贝统计与捕获的 Cookie 至你自建的 Davflare `/api/egern/sync?module=netease-checkin`；留空则纯本地使用。
- 小组件、HTML/JSON 状态页与通知中**绝不**展示 `MUSIC_U`、`__csrf` 或授权码。

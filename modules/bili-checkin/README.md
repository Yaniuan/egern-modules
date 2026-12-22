# B站每日任务

面向 **哔哩哔哩（B站）** 的每日自动任务 Egern 模块。开启 HTTPS MITM 后访问 B站 App 或网页即可自动捕获 `SESSDATA` 与 `bili_jct`，内置纯 JS WBI 签名，按随机时间窗口自动完成**观看视频、分享视频、直播签到、漫画签到与银瓜子换硬币**（默认不消费硬币，可选开启投币）。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/bili-checkin/bili-checkin.yaml
```

## 文件

- `bili-checkin.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、虚拟触发页与桌面小组件）。
- `bili-checkin.js`：登录态捕获、纯 JS WBI 签名、每日任务执行、随机时间窗口调度、网页状态页与 7 尺寸状态小组件脚本。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块自动声明以下 MITM 域名：
   - `api.bilibili.com`
   - `api.live.bilibili.com`
   - `manga.bilibili.com`
2. **启用模块并捕获登录态**：在 Egern VPN 运行期间打开 B站 App 或登录网页版，模块会自动捕获 `SESSDATA` 与 `bili_jct`（也可在模块 Env 手动填写 `BILI_COOKIE` 作兜底）。
3. **查看状态与手动执行**：
   - 状态页：`https://api.bilibili.com/__egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即执行：`https://api.bilibili.com/__egern/checkin`（追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「B站签到状态」**（支持全部 7 种尺寸，零 `flex`）。
4. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的 `BILI_RANDOM_SCHEDULE` 与 `BILI_RANDOM_WINDOW`（`08-11`），每天在窗口内随机挑选时间点并附带 `0–14` 秒抖动执行一次；未到点或今日已完成时毫秒级跳过。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时改为固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `BILI_CAPTURE` | 否 | `true` | `true` / `false` | 是否自动抓取 B站登录 Cookie；关闭后保留已有凭据但不再更新。 |
| `BILI_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 首次抓取或关键字段变化时的通知开关；关闭后静默保存。 |
| `BILI_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 每日自动任务开关（不影响手动触发）。 |
| `BILI_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 任务结果通知开关。 |
| `BILI_COIN_NUM` | 否 | `0` | `0`–`5` 整数 | 每日投币数量；默认 `0`（不自动消费硬币），填 `1–5` 可自动投币获取经验。 |
| `BILI_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 是否启用随机时间窗口调度。 |
| `BILI_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 随机执行时间窗口，需与 `CHECKIN_CRON` 覆盖时段一致。 |
| `BILI_COOKIE` | 条件必填 | *(留空)* | 完整 Cookie 字符串 | 备用 B站 Cookie（含 `SESSDATA` 与 `bili_jct`，仅本机 Env）；自动抓包失败时填写。 |
| `BILI_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，指定请求策略组；留空使用默认策略。 |
| `BILI_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填写 Davflare「Egern 同步」授权码以启用跨设备同步；留空仅本地使用。 |
| `BILI_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务地址；仅在填写 `BILI_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`capture-request`、`http-checkin`、`http-status`、`checkin`、`status`、`checkin-manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则与通知机制

- **触发页面与操作**：在 Egern VPN 与 MITM 运行期间，打开 **B站 App** 或登录网页版 `https://www.bilibili.com` 发起任意接口请求即可自动触发。
- **MITM 声明域名**：`api.bilibili.com`、`api.live.bilibili.com`、`manga.bilibili.com`。
- **实际匹配规则（YAML 与脚本一致）**：
  - 请求抓包（`capture-request`）：`^https://(?:api\.bilibili\.com/(?!__egern/)|api\.live\.bilibili\.com/|manga\.bilibili\.com/)`（自动排除 `/__egern/` 虚拟页）。
- **提取字段与用途**：从请求头 `Cookie` 提取并合并保存 `SESSDATA`、`bili_jct`（及 `DedeUserID` 等字段）至 `bili.cookies`，用于后续观看/分享视频、直播/漫画签到及 WBI 签名请求。
- **统一抓取与通知行为**：
  - **每次访问都会重新抓取并比对**，不会因为本地已有缓存而跳过。
  - **参与变化比对的关键字段**：`SESSDATA`、`bili_jct`、`DedeUserID`（忽略 Cookie 顺序以及 `buvid3`、`_uuid` 等无关字段和时间戳）。
  - 首次捕获完整凭证 → 弹窗「B站登录态抓取完成」（仅有部分字段时为「抓取进行中」）；关键字段完全一致 → **静默不弹窗**；关键字段实质变化 → 更新存储并弹窗「B站登录态已更新」；未包含任何核心字段 → 忽略，不覆盖已有有效数据、不误报。
  - 同一页面短时间并发触发多次匹配请求时，内置 2 秒 `WeakMap` 去重守卫，最多弹窗 1 次。

## 凭据来源与备用获取

- **自动捕获（推荐）**：开启 Egern MITM（已声明 `api.bilibili.com`、`api.live.bilibili.com`、`manga.bilibili.com`）后，在 VPN 开启状态下打开 B站 App 或登录网页版 `https://www.bilibili.com`，模块自动捕获 `SESSDATA` 与 `bili_jct`（以及 `DedeUserID` 等字段）。
- **手动获取（备用）**：在电脑浏览器登录 `https://www.bilibili.com` → 按 F12 打开开发者工具 → Application/存储 → Cookies → `https://www.bilibili.com`，或 Network 中任意 `api.bilibili.com` 请求的 `Cookie` 请求头，复制包含 `SESSDATA=...; bili_jct=...` 的完整 Cookie 字符串填入 `BILI_COOKIE`（例：`SESSDATA=demo_s; bili_jct=demo_j`）。
- **区别提醒**：`BILI_COOKIE` 是 B站登录凭证；`BILI_SYNC_CODE` 是 Davflare `#/egern` 生成的跨设备同步授权码。

## 本地存储、总览关联与验证

- **本地存储键**：`bili.cookies`、`bili.auth_updated_at`、`bili.last_result`、`bili.last_success`、`bili.last_stats`、`bili.daily_plan`、`bili.capture_notice_state`、`bili.sync_status`、`bili.last_synced_sig`。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区与 Davflare `#/egern` 总览；展示等级（`LvX`）、硬币数与签到状态（跨日凭据有效性独立判断）。
- **验证步骤**：访问 `https://api.bilibili.com/__egern/checkin` → 确认状态页显示任务结果与秒级 `数据日期` → 若填了 `BILI_SYNC_CODE`，到 Davflare `#/egern` 确认出现 `bili-checkin` 后刷新 `http://checkin-hub.egern/refresh`。

## 常见错误与排查

- **未登录 / 登录态失效**：重新在 Egern MITM 开启时打开 B站 App/网页刷新 `SESSDATA` 与 `bili_jct`，或更新 `BILI_COOKIE`。
- **风控或部分子任务失败**：部分任务（如直播/漫画/分享）偶发风控或接口变动时会记录在摘要中，不影响其他任务；确认 `BILI_COIN_NUM` 默认为 `0` 避免误耗硬币。
- **总览未显示**：确认 `BILI_SYNC_CODE` 与 `checkin-hub` 一致且授权范围包含 `bili-checkin`（或 `*`），并至少执行过一次签到。

## 跨设备同步与安全说明

- 留空 `BILI_SYNC_CODE`（或授权码未通过）时保持纯本地 `ctx.storage` 模式。
- 填写授权码后，模块会将任务结果、统计摘要与捕获的登录态同步至你自建的 Davflare `/api/egern/sync?module=bili-checkin`，供多设备复用；刷新失败不会覆盖最后一次成功结果。
- 小组件、HTML/JSON 状态页与通知中**绝不**展示 `SESSDATA`、`bili_jct` 或授权码。
- `schedule` 与 `__egern/*` 虚拟页均依赖 Egern VPN 与 MITM 处于运行状态。

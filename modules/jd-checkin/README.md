# 京东每日签到

面向 **京东 App** 的每日自动签到 Egern 模块。开启 Egern HTTPS MITM 后，打开京东 App「领京豆 / 权益中心」页面一次，即可自动捕获 `api.m.jd.com` 的 `pt_key` 与 `pt_pin` 登录态，随后按 **随机时间窗口** 自动完成 **京豆签到 + 权益中心签到 + 京豆余额查询**（均无需 `h5st` 签名）：

```text
POST https://api.m.jd.com/api?functionId=bff_rightsCenter_interaction&scene=commonDoInteractiveAssignment
POST https://api.m.jd.com/api?functionId=bff_rights_center_index_sign&scene=signBlindDaily
POST https://api.m.jd.com/api?functionId=bff_rightsCenter_userInfo&scene=userInfo
```

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/jd-checkin/jd-checkin.yaml
```

## 文件

- `jd-checkin.yaml`：Egern 模块配置（声明 `api.m.jd.com` MITM 域名、`env_schema`、随机时间窗口 Cron、虚拟触发页与桌面小组件）。
- `jd-checkin.js`：`pt_key`/`pt_pin` 捕获、京豆 + 权益中心双签到、余额查询、随机时间窗口调度、浏览器控制页与状态小组件脚本。

## 使用步骤

> **关于 Egern 运行机制**：模块声明的 `scriptings` 会直接合入后台运行（不会显示在「工具 → 脚本」列表中）；桌面小组件仅用于展示状态（点击小组件默认跳转到 Egern App）。如需手动补签或查看详细状态，可使用下方提供的 `__egern/*` 网页触发地址。

1. **开启 MITM 并信任证书**：确认 Egern 已开启 HTTPS 解密（MITM），且已在 iOS「设置 → 通用 → 关于本机 → 证书信任设置」中启用 Egern 根证书。模块会自动添加 `api.m.jd.com` 到 MITM 主机列表。
2. **启用模块**：在 Egern 中导入并启用「京东每日签到」。
3. **捕获登录态**：
   - 在 Egern VPN 与 MITM 运行期间，打开 **京东 App → 领京豆 / 权益中心** 页面。
   - 模块会自动从 `api.m.jd.com` 请求与响应中提取并保存 `pt_key` 与 `pt_pin`，同时捕获完成后弹出「京东登录态抓取完成」提示。
4. **查看状态与一键立即签到**：
   - **方式 A（Safari / 快捷指令直达，推荐）**：在开启 Egern VPN 与 MITM 时，访问以下内置本地触发地址：
     - 查看登录态、京豆余额、签到计划与最近结果：`https://api.m.jd.com/__egern/status`（追加 `?format=json` 返回 JSON）
     - 一键触发立即签到：`https://api.m.jd.com/__egern/checkin`（追加 `?format=json` 返回 JSON）
   - **方式 B（桌面 / 锁屏小组件，仅展示状态）**：在 iOS 桌面或锁屏添加 Egern 小组件并选择 **「京东签到状态」**，可查看今日是否已签（或计划签到时间）、凭证完整度与当前京豆余额。
5. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`（`08:00–10:55` 每 5 分钟轻检一次），配合默认开启的 `JD_RANDOM_SCHEDULE`，脚本每天会在 `JD_RANDOM_WINDOW`（默认 `08-11`，即 `08:00–10:59`）内随机挑选一个目标时间点并附带 `0–14` 秒随机抖动后执行一次签到；未到点或今日已签时毫秒级跳过，不发网络请求。如需改为固定时间，可将 `JD_RANDOM_SCHEDULE` 设为 `false` 并调整 `CHECKIN_CRON`（如 `30 8 * * *`）。

> **重要前提**：Egern 的 `schedule` 定时脚本与 `__egern/*` 虚拟控制页均依赖 **Egern VPN 与 MITM 处于运行状态**。

## 模块参数与环境变量说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时改为固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `JD_CAPTURE` | 否 | `true` | `true` / `false` | 访问 `api.m.jd.com` 时自动捕获 `pt_key` / `pt_pin`；关闭后保留已保存凭据但不再更新。 |
| `JD_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 首次抓取或关键字段变化时的通知开关；关闭后静默保存。 |
| `JD_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 控制每日 `schedule` 自动任务是否执行（不影响手动访问 `/__egern/checkin`）。 |
| `JD_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 每日自动签到成功、已签或异常时发送系统通知。 |
| `JD_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 开启后每天在时间窗口内随机选点执行一次签到（附带 `0–14` 秒微抖动），已签或未到点毫秒级跳过；关闭后按 `CHECKIN_CRON` 每次直接执行。 |
| `JD_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 随机时间窗口（如 `08-11` 表示 `08:00–10:59`）；修改后请同步确保 `CHECKIN_CRON` 覆盖该时段。 |
| `JD_COOKIE` | 条件必填 | *(留空)* | `pt_key=...; pt_pin=...` | 可选备用 Cookie（仅本机 Env）；自动抓包不可用时填写。 |
| `JD_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，指定请求 `api.m.jd.com` 使用的 Egern 策略组名称；留空使用默认策略。 |
| `JD_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填写在 Davflare「Egern 同步」页面生成的授权码以启用跨设备同步；留空时仅在本地使用，不连接 Davflare。 |
| `JD_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 可选，Davflare 同步服务基础地址；仅在填写 `JD_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`capture-request`、`capture-response-cookie`、`http-checkin`、`http-status`、`checkin`、`status`、`checkin-manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则与通知机制

- **触发页面与操作**：在 Egern VPN 与 MITM 运行期间，打开 **京东 App → 领京豆 / 权益中心** 页面触发 `api.m.jd.com` 请求。
- **MITM 声明域名**：`api.m.jd.com`。
- **实际匹配规则（YAML 与脚本一致）**：
  - 请求抓包（`capture-request`）：`^https://api\.m\.jd\.com/(?!__egern/)`（从请求头 `Cookie` 仅提取 `pt_key`、`pt_pin`）。
  - 响应 Cookie 同步（`capture-response-cookie`）：`^https://api\.m\.jd\.com/(?!__egern/)`（合并响应 `Set-Cookie`，支持过期移除）。
- **提取字段与用途**：保存 `jd.cookies`（`pt_key`、`pt_pin`），用于京豆签到、权益中心签到与京豆余额查询。
- **统一抓取与通知行为**：
  - **每次访问都会重新抓取并比对**，不会因为本地已有缓存而跳过。
  - **参与变化比对的关键字段**：`cookies.pt_key`、`cookies.pt_pin`（忽略 Cookie 顺序以及 `__jda` 等无关字段和时间戳）。
  - 首次捕获完整 `pt_key` + `pt_pin` → 弹窗「京东登录态抓取完成」（仅有其一时为「抓取进行中」）；关键字段未变 → **静默不弹窗**；任意字段变化 → 更新存储并弹窗「京东登录态已更新」；未包含 `pt_key`/`pt_pin` → 忽略，不覆盖已有有效数据、不误报。
  - 同一页面短时间并发触发多次匹配请求时，内置 2 秒 `WeakMap` 去重守卫，最多弹窗 1 次。

## 协议与安全说明

- **为什么不依赖 `h5st` 签名**：实测验证上述 3 个 BFF 接口（`bff_rightsCenter_interaction` / `bff_rights_center_index_sign` / `bff_rightsCenter_userInfo`）仅凭 `pt_key` + `pt_pin` 即可返回真实业务状态（京豆签到 `code: "0"` 成功 / `"1711001"` 已签；权益中心签到 `code: "1711000"` 成功 / `"1711002"` 已签；未登录/过期返回 `code: "F10002"`），无需携带短时效的 `h5st` 参数。
- **独立容错**：第一步京豆签到若返回登录过期（`F10002`），直接中止并提示刷新 Cookie；若第一步正常而权益中心签到偶发异常，仍会保留京豆签到结果并继续查询余额。
- **排查与安全提示**：
  - 提示「登录态已过期」时，重新打开京东 App 进入一次「领京豆 / 权益中心」页即可自动更新 `pt_key` / `pt_pin`。
  - 分享截图 / 反馈问题前，请勿公开包含 `pt_key`、`pt_pin` 或原始 `.har` 抓包文件；验证完成后建议及时删除本地导出的 `.har` 样本。

## 本地存储、总览关联与验证

- **本地存储键**：`jd.cookies`、`jd.auth_updated_at`、`jd.last_result`、`jd.last_success`、`jd.last_stats`、`jd.daily_plan`、`jd.capture_notice_state`、`jd.capture_completeness`、`jd.sync_status`、`jd.last_synced_sig`。
- **凭据与同步区别**：`JD_COOKIE`（`pt_key=...; pt_pin=...`）为京东登录态；`JD_SYNC_CODE` 为 Davflare `#/egern` 授权码。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区与 Davflare `#/egern` 总览；展示京豆余额与凭据有效性。
- **验证步骤**：访问 `https://api.m.jd.com/__egern/checkin` → 查看京豆余额与秒级 `数据日期` → 如填了 `JD_SYNC_CODE`，在 Davflare `#/egern` 确认 `jd-checkin` 后刷新 `http://checkin-hub.egern/refresh`。

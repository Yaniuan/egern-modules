# 华住会每日签到

面向 **华住会微信小程序** 的每日自动签到 Egern 模块。开启 Egern HTTPS MITM 后，在微信小程序打开签到页并手动签到一次，即可自动捕获 `appgw.huazhu.com` 的会话 Cookie（`userToken`）与设备指纹参数（`deviceToken`），随后按每日 Cron 自动检查状态并完成签到：

```text
GET https://appgw.huazhu.com/game/sign_header
GET https://appgw.huazhu.com/game/sign_in?date=<unix_sec>&deviceToken=<token>
```

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/huazhu-checkin/huazhu-checkin.yaml
```

## 文件

- `huazhu-checkin.yaml`：Egern 模块配置（声明 `appgw.huazhu.com` MITM 域名、`env_schema`、Cron 定时任务、虚拟触发页与桌面小组件）。
- `huazhu-checkin.js`：登录态与 `deviceToken` 捕获、签到状态预检、自动签到、浏览器控制页与状态小组件脚本。

## 使用步骤

> **关于 Egern 运行机制**：模块声明的 `scriptings` 会直接合入后台运行（不会显示在「工具 → 脚本」列表中）；桌面小组件仅用于展示状态（点击小组件默认跳转到 Egern App）。如需手动补签或查看详细状态，可使用下方提供的 `__egern/*` 网页触发地址。

1. **开启 MITM 并信任证书**：确认 Egern 已开启 HTTPS 解密（MITM），且已在 iOS「设置 → 通用 → 关于本机 → 证书信任设置」中启用 Egern 根证书。模块会自动添加 `appgw.huazhu.com` 到 MITM 主机列表。
2. **启用模块**：在 Egern 中导入并启用「华住会每日签到」。
3. **捕获登录态与设备指纹**：
   - 在 Egern VPN 与 MITM 运行期间，打开 **微信 → 华住会小程序 → 会员/签到页面**。
   - 仅进入签到页时，模块会先从 `/game/sign_header` 等请求中捕获 `userToken` Cookie（此时通知提示「抓取进行中」）。
   - **在页面点击一次「签到」** 触发 `/game/sign_in`，即可同步捕获 `deviceToken`（同盾设备指纹参数），通知会变为「抓取完成」。
4. **查看状态与一键立即签到**：
   - **方式 A（Safari / 快捷指令直达，推荐）**：在开启 Egern VPN 与 MITM 时，访问以下内置本地触发地址：
     - 查看登录态、积分统计与最近签到结果：`https://appgw.huazhu.com/__egern/status`（追加 `?format=json` 返回 JSON）
     - 一键触发立即签到：`https://appgw.huazhu.com/__egern/checkin`（追加 `?format=json` 返回 JSON）
   - **方式 B（桌面 / 锁屏小组件，仅展示状态）**：在 iOS 桌面或锁屏添加 Egern 小组件并选择 **「华住会签到状态」**，可查看今日是否已签、凭证完整度、当前积分与年度累计签到次数。
5. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`（`08:00–10:55` 每 5 分钟轻检一次），配合默认开启的 `HUAZHU_RANDOM_SCHEDULE`，脚本每天会在 `HUAZHU_RANDOM_WINDOW`（默认 `08-11`，即 `08:00–10:59`）内随机挑选一个目标时间点并附带 `0–14` 秒随机抖动后执行一次签到；未到点或今日已签时毫秒级跳过，不发网络请求。如需改为固定时间，可将 `HUAZHU_RANDOM_SCHEDULE` 设为 `false` 并调整 `CHECKIN_CRON`（如 `30 8 * * *`）。

> **重要前提**：Egern 的 `schedule` 定时脚本与 `__egern/*` 虚拟控制页均依赖 **Egern VPN 与 MITM 处于运行状态**。

## 模块参数与环境变量说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时改为固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `HUAZHU_CAPTURE` | 否 | `true` | `true` / `false` | 访问 `appgw.huazhu.com` 时自动捕获 Cookie 与 `/game/sign_in` 的 `deviceToken`；关闭后保留已保存凭据但不再更新。 |
| `HUAZHU_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 首次抓取或关键字段变化时的通知开关；关闭后静默保存。 |
| `HUAZHU_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 控制每日 `schedule` 自动任务是否执行（不影响手动访问 `/__egern/checkin`）。 |
| `HUAZHU_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 每日自动签到成功、已签或异常时发送系统通知。 |
| `HUAZHU_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 开启后每天在时间窗口内随机选点执行一次签到（附带 `0–14` 秒微抖动），已签或未到点毫秒级跳过；关闭后按 `CHECKIN_CRON` 每次直接执行。 |
| `HUAZHU_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 随机时间窗口（如 `08-11` 表示 `08:00–10:59`）；修改后请同步确保 `CHECKIN_CRON` 覆盖该时段。 |
| `HUAZHU_USER_TOKEN` | 条件必填 | *(留空)* | 纯值或 `userToken=...` | 可选备用 `userToken`（仅本机 Env）；自动抓包不可用时填写。 |
| `HUAZHU_DEVICE_TOKEN` | 条件必填 | *(留空)* | 字符串 | 可选备用 `deviceToken`（仅本机 Env）；未通过 MITM 捕获 `/game/sign_in` 时作兜底。 |
| `HUAZHU_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，指定请求 `appgw.huazhu.com` 使用的 Egern 策略组名称；留空使用默认策略。 |
| `HUAZHU_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填写在 Davflare「Egern 同步」页面生成的授权码以启用跨设备同步；留空时仅在本地使用，不连接 Davflare。 |
| `HUAZHU_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 可选，Davflare 同步服务基础地址；仅在填写 `HUAZHU_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`capture-request`、`capture-response-cookie`、`http-checkin`、`http-status`、`checkin`、`status`、`checkin-manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则与通知机制

- **触发页面与操作**：在 Egern VPN 与 MITM 运行期间，打开 **微信 → 华住会小程序 → 会员/签到页面**（先从 `/game/sign_header` 捕获 `userToken`），再**点击一次「签到」**触发 `/game/sign_in` 补齐 `deviceToken`。
- **MITM 声明域名**：`appgw.huazhu.com`。
- **实际匹配规则（YAML 与脚本一致）**：
  - 请求抓包（`capture-request`）：`^https://appgw\.huazhu\.com/(?!__egern/)`（合并多段 HTTP/2 `Cookie`、`User-Agent`、`client-platform`，并仅在 `/game/sign_in` 查询参数提取 `deviceToken`）。
  - 响应 Cookie 同步（`capture-response-cookie`）：`^https://appgw\.huazhu\.com/(?!__egern/)`（合并响应 `Set-Cookie`，支持过期移除）。
- **提取字段与用途**：保存 `huazhu.cookies`（含 `userToken`）、`huazhu.device_token`、`huazhu.user_agent`、`huazhu.client_platform`，用于 `/game/sign_header` 预检与 `/game/sign_in` 自动签到。
- **统一抓取与通知行为**：
  - **每次访问都会重新抓取并比对**，不会因为本地已有缓存而跳过。
  - **参与变化比对的关键字段**：`cookies.userToken`、`deviceToken`（忽略 Cookie 顺序、其他跟踪 Cookie、`User-Agent` 和时间戳）。
  - 首次捕获两者 → 弹窗「华住会登录态抓取完成」（仅有其中之一时为「抓取进行中」）；关键字段未变 → **静默不弹窗**；`userToken` 或 `deviceToken` 变化 → 更新存储并弹窗「华住会登录态已更新」；未包含核心字段 → 忽略，不覆盖已有有效数据、不误报。
  - 同一页面短时间并发触发多次匹配请求时，内置 2 秒 `WeakMap` 去重守卫，最多弹窗 1 次。

## 协议与限制说明

- **协议验证情况**：
  - `GET https://appgw.huazhu.com/game/sign_header` 返回当前用户今日是否已签（`content.signToday`）、基础积分（`content.point`）、当前积分（`content.memberPoint`）与年度累计签到次数（`content.yearSignInCount`）。若 `signToday === true`，模块直接记录为「今日已签到」而不再重复请求 `sign_in`。
  - `GET https://appgw.huazhu.com/game/sign_in?date=<unix_sec>&deviceToken=<token>` 执行签到并返回 `content.signResult`、`content.point`、`content.yearSignInCount` 与风控字段 `content.riskResult`。
- **已知限制**：
  1. **`userToken` 有效期**：`appgw.huazhu.com` 的登录态由 `userToken` Cookie 维持，且小程序本身无独立的静默续签令牌；若长时间未登录或账号在其他端退出导致服务端判定会话失效（HTTP `401`/`403` 或未登录提示），需重新打开一次华住会小程序签到页以刷新捕获 `userToken`。
  2. **`deviceToken` 与风控 (`riskResult`)**：抓包样本中的 `deviceToken` 为同盾 SDK 生成的设备指纹参数。多数情况下捕获一次可长期复用；但若服务端返回非空 `riskResult` 或触发安全风控，请重新打开华住会小程序手动签到一次以刷新 `deviceToken`。
  3. **多段 HTTP/2 Cookie**：微信内嵌 H5 对 `appgw.huazhu.com` 发送请求时可能拆分为多条 `cookie` 请求头，脚本会完整合并保留全部字段，无需手动拼接。

## 排查与安全提示

- **提示「已捕获 userToken 登录态，请点击一次签到」**：说明只访问了 `sign_header` 尚未点击页面签到按钮，请在小程序内点击一次「签到」即可补齐 `deviceToken`。
- **分享截图 / 反馈问题前**：请勿公开包含 `userToken`、`deviceToken` 或原始 `.har` 抓包文件；如曾通过 iCloud 等目录导出过抓包样本，验证完成后建议及时删除原 `.har` 文件。

## 本地存储、总览关联与验证

- **本地存储键**：`huazhu.cookies`、`huazhu.device_token`、`huazhu.user_agent`、`huazhu.client_platform`、`huazhu.auth_updated_at`、`huazhu.last_result`、`huazhu.last_success`、`huazhu.last_stats`、`huazhu.daily_plan`、`huazhu.capture_notice_state`、`huazhu.capture_completeness`、`huazhu.sync_status`、`huazhu.last_synced_sig`。
- **凭据与同步区别**：`HUAZHU_USER_TOKEN` / `HUAZHU_DEVICE_TOKEN` 为华住会小程序登录/设备参数；`HUAZHU_SYNC_CODE` 为 Davflare `#/egern` 授权码。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区与 Davflare `#/egern` 总览；展示会员积分、年签天数与凭据有效性。
- **验证步骤**：访问 `https://appgw.huazhu.com/__egern/checkin` → 查看积分与秒级 `数据日期` → 如填了 `HUAZHU_SYNC_CODE`，在 Davflare `#/egern` 确认 `huazhu-checkin` 后刷新 `http://checkin-hub.egern/refresh`。

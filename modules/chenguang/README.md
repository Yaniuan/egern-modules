# 晨光牛奶签到

由 Quantumult X 规则 [`ZenmoFeiShi/Qx/chenguang.js`](https://raw.githubusercontent.com/ZenmoFeiShi/Qx/main/chenguang.js)（作者：`TG@ZenMoFiShi`，版本：`1.0.2`）适配的 Egern 每日签到模块。保留原脚本全部接口调用、任务顺序与通知语义，并已对齐仓库统一能力：**随机时间窗口调度、Davflare 跨设备脱敏同步、重复抓取去重、认证失效与网络错误区分、HTML/JSON 状态页及 7 尺寸零 `flex` 桌面/锁屏小组件**。

> **功能说明**：晨光牛奶新鲜订（天上订）小程序每日自动签到，核对今日实得积分、连签天数与 10/20/30 天档位奖励，测算目标商品积分缺口与预计兑换天数，vipId/openid 自动重解刷新。

> **说明**：不自动补签、不扣积分；目标商品可用 `CHENGUANG_TARGET` 指定关键词或 spid 测算兑换缺口。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 填入以下模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/chenguang/chenguang.yaml
```

## 文件

- `chenguang.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、请求/响应抓包规则、虚拟触发页与桌面小组件）。
- `chenguang.js`：Qx → Egern 运行时兼容层、随机调度、Davflare 脱敏同步、7 尺寸小组件及原脚本完整签到逻辑。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块声明以下 MITM 域名：
   - `www.tianshangding.net`
   - `vip.tianshangding.net`
2. **启用模块并捕获登录态**：在 Egern VPN 与 MITM 运行期间，打开「晨光牛奶新鲜订」微信小程序进入签到页一次，openid 或 vipId 任一捕获即保存（任务运行时自动重解刷新会员信息），登录态保存至本地 `ctx.storage`（重复相同凭证与 2 秒内并发请求自动静默去重）。
3. **查看状态与手动执行**：
   - 状态页：`https://www.tianshangding.net/__egern/chenguang/status`（追加 `?format=json` 返回脱敏 JSON，带 `Accept: text/html` 浏览器打开返回深浅色 HTML 状态页）
   - 立即执行：`https://www.tianshangding.net/__egern/chenguang/checkin`（当日已签时自动复用缓存；追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「晨光牛奶签到 状态」**（绑定脚本「晨光牛奶签到 · 状态」，支持全部 7 种尺寸与自适应 `refreshAfter`）。
   - 手动脚本入口：可在 Egern 脚本列表中直接运行 **「晨光牛奶签到 · 立即执行」** 或 **「晨光牛奶签到 · 通知测试」**。
4. **定时自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的随机时间执行（`RANDOM_WINDOW: "08-11"`），每天在窗口内随机选点并附带 `0–14` 秒抖动执行一次；未到点或今日已完成时毫秒级跳过。手动运行与网页入口不受随机窗口或关闭开关限制。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 标准 5 字段 Cron，默认每天 08:00–10:55 每 5 分钟轻检一次，配合随机时间窗口每天随机选点执行一次。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHENGUANG_CAPTURE` | 否 | `true` | `true` / `false` | 匹配页面请求或响应时保存原脚本所需的登录态。关闭后保留已保存凭据，但不再更新。 |
| `CHENGUANG_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 控制登录态抓取提示，不影响凭据保存。 |
| `CHENGUANG_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 控制计划任务；手动运行仍可执行。 |
| `CHENGUANG_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 控制签到结果通知，不影响签到请求。 |
| `CHENGUANG_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 是否在随机时间窗口内每天随机挑选时间点并附带 0–14 秒抖动执行一次；关闭后按 Cron 每次触发直接执行。 |
| `CHENGUANG_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | UTC+8 小时区间（格式 开始-结束，如 08-11），需与 CHECKIN_CRON 覆盖时段一致。 |
| `CHENGUANG_TARGET` | 否 | *(留空)* | 商品关键词或 spid | 积分商城目标商品关键词或 spid（如「保鲜盒」），用于测算积分缺口与预计兑换天数；留空按默认目标估算，也可读取本地 chenguang_target。 |
| `CHENGUANG_POLICY` | 否 | *(留空)* | Egern 策略组名 | 填写 Egern 中已有的策略组名称；留空使用默认策略。 |
| `CHENGUANG_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 填写 Davflare「Egern 同步」授权码以跨设备同步脱敏状态与结果（不上传 Cookie/Token）；留空仅本地使用。 |
| `CHENGUANG_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务基础地址；仅在填写授权码后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`http-status`、`http-checkin`、`capture-response`、`capture-request`、`schedule`、`status`、`manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则

- **MITM 声明域名**：`www.tianshangding.net`、`vip.tianshangding.net`。
- **实际匹配规则（与 YAML 一致）**：
- **`http_response`**（`MODE: "capture-response"`, `body_required: true`、`max_size: 262144`）：`^https:\/\/www\.tianshangding\.net\/XcxWebService\/TsdXcx\.asmx\/(?:get_vipId|GetOpenid_v2|Get_sessionKey)(?:\?|$)`
- **`http_request`**（`MODE: "capture-request"`）：`^https:\/\/www\.tianshangding\.net\/(?!__egern/).*[?&](?:nzid|openid|vipId)=`
- **`http_request`**（`MODE: "capture-request"`）：`^https:\/\/vip\.tianshangding\.net\/api\/`
- **防误拦截保护**：抓包规则不拦截 `/__egern/` 虚拟控制路径，不会拦截状态页与手动签到入口。
- **凭据安全**：捕获的 Cookie、Token 等登录态仅保存在 Egern 本机 `ctx.storage` 中，不写入仓库，也不上传至 Davflare。

## 本地存储、同步与说明

- **适配器本地存储键**：`chenguang.legacy.last_result`、`chenguang.last_success`、`chenguang.auth_captured`、`chenguang.auth_updated_at`、`chenguang.daily_plan`、`chenguang.capture_notice_state`、`chenguang.sync_status`、`chenguang.last_synced_sig`（原脚本使用的 Qx `$prefs` 键 `chenguang_milk_qx_v1`、`chenguang_target` 同样按原键名保存在本机 `ctx.storage` 中）。
- **Davflare 跨设备同步**：留空 `*_SYNC_CODE` 时仅本地运行；填写后按 `?module=chenguang` 隔离同步**脱敏后的签到结果、状态与时间元数据（绝不上传 Cookie/Token/Secret）**。授权码无效（`401`/`403`）或网络失败时自动降级本地，不影响主签到流程。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区，同步读取 `daily_plan` 与 `auth_updated_at`。
- **有效性区分与脱敏**：明确认证失效（`401`/`403` 或登录失效通知）时小组件与 Web 页同步显示「已失效」；网络异常仅标记为 `network_error` 不误报失效。所有输出均自动脱敏常见凭据字段与授权码。
- **来源与维护**：原脚本来自 [ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx)（当前适配版本：`1.0.2`）；若上游接口或登录态规则变动，需同步更新原始脚本逻辑。

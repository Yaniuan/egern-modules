# 卫岗牛奶签到

由 Quantumult X 规则 [`ZenmoFeiShi/Qx/weigang.js`](https://raw.githubusercontent.com/ZenmoFeiShi/Qx/main/weigang.js)（作者：`TG@ZenMoFiShi`，版本：`1.0.0`）适配的 Egern 每日签到模块。保留原脚本全部接口调用、任务顺序与通知语义，并已对齐仓库统一能力：**随机时间窗口调度、Davflare 跨设备脱敏同步、重复抓取去重、认证失效与网络错误区分、HTML/JSON 状态页及 7 尺寸零 `flex` 桌面/锁屏小组件**。

> **功能说明**：卫岗牛奶微信小程序每日自动签到，核对连签天数与累计签到档位奖励（已发放 / 发放异常 / 还差天数），通过 `login_ticket` 自动滚动续期会话，按 `appId` 与 `kdt_id` 严格隔离店铺凭证（打开卫岗牛奶小程序进入「我的」或签到页一次即可自动获取或恢复 CK）。

> **路径说明**：有赞域名为多店铺共用，本模块虚拟状态与手动签到路径使用独立前缀 `/__egern/weigang/status` 与 `/__egern/weigang/checkin`，避免与其他有赞店铺模块冲突。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 填入以下模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/weigang/weigang.yaml
```

## 文件

- `weigang.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、请求/响应抓包规则、虚拟触发页与桌面小组件）。
- `weigang.js`：Qx → Egern 运行时兼容层、随机调度、Davflare 脱敏同步、7 尺寸小组件及原脚本完整签到逻辑。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块声明以下 MITM 域名：
   - `uic.youzan.com`
   - `h5.youzan.com`
2. **启用模块并捕获登录态**：在 Egern VPN 与 MITM 运行期间，打开「卫岗牛奶」微信小程序进入「我的」或签到页一次，模块会按 `appId`/`kdt_id` 校验店铺后自动将登录态保存至本地 `ctx.storage`（非卫岗店铺的有赞请求会被忽略以防串店；重复相同凭证与 2 秒内并发请求自动静默去重）。
3. **查看状态与手动执行**：
   - 状态页：`https://h5.youzan.com/__egern/weigang/status`（追加 `?format=json` 返回脱敏 JSON，带 `Accept: text/html` 浏览器打开返回深浅色 HTML 状态页）
   - 立即执行：`https://h5.youzan.com/__egern/weigang/checkin`（当日已签时自动复用缓存；追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「卫岗牛奶签到 状态」**（绑定脚本「卫岗牛奶签到 · 状态」，支持全部 7 种尺寸与自适应 `refreshAfter`）。
   - 手动脚本入口：可在 Egern 脚本列表中直接运行 **「卫岗牛奶签到 · 立即执行」** 或 **「卫岗牛奶签到 · 通知测试」**。
4. **定时自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的随机时间执行（`RANDOM_WINDOW: "08-11"`），每天在窗口内随机选点并附带 `0–14` 秒抖动执行一次；未到点或今日已完成时毫秒级跳过。手动运行与网页入口不受随机窗口或关闭开关限制。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 标准 5 字段 Cron，默认每天 08:00–10:55 每 5 分钟轻检一次，配合随机时间窗口每天随机选点执行一次。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `WEIGANG_CAPTURE` | 否 | `true` | `true` / `false` | 匹配页面请求或响应时保存原脚本所需的登录态。关闭后保留已保存凭据，但不再更新。 |
| `WEIGANG_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 控制登录态抓取提示，不影响凭据保存。 |
| `WEIGANG_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 控制计划任务；手动运行仍可执行。 |
| `WEIGANG_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 控制签到结果通知，不影响签到请求。 |
| `WEIGANG_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 是否在随机时间窗口内每天随机挑选时间点并附带 0–14 秒抖动执行一次；关闭后按 Cron 每次触发直接执行。 |
| `WEIGANG_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | UTC+8 小时区间（格式 开始-结束，如 08-11），需与 CHECKIN_CRON 覆盖时段一致。 |
| `WEIGANG_POLICY` | 否 | *(留空)* | Egern 策略组名 | 填写 Egern 中已有的策略组名称；留空使用默认策略。 |
| `WEIGANG_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 填写 Davflare「Egern 同步」授权码以跨设备同步脱敏状态与结果（不上传 Cookie/Token）；留空仅本地使用。 |
| `WEIGANG_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务基础地址；仅在填写授权码后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`http-status`、`http-checkin`、`capture-response`、`capture-request`、`schedule`、`status`、`manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则

- **MITM 声明域名**：`uic.youzan.com`、`h5.youzan.com`。
- **实际匹配规则（与 YAML 一致）**：
- **`http_response`**（`MODE: "capture-response"`，`body_required: true`、`max_size: 262144`）：`^https?:\/\/uic\.youzan\.com\/passport\/general\/auth\.json`
- **`http_request`**（`MODE: "capture-request"`）：`^https?:\/\/uic\.youzan\.com\/passport\/(?!__egern/).*`
- **`http_request`**（`MODE: "capture-request"`）：`^https?:\/\/h5\.youzan\.com\/(?!__egern/).*`
- **防误拦截保护**：所有根路径请求抓包规则均已排除 `/__egern/` 虚拟控制路径，不会拦截状态页与手动签到入口；抓取时另按 `appId`/`kdt_id` 校验卫岗店铺，非本店请求不保存凭证。
- **凭据安全**：捕获的 Cookie、Token 等登录态仅保存在 Egern 本机 `ctx.storage` 中，不写入仓库，也不上传至 Davflare。

## 本地存储、同步与说明

- **适配器本地存储键**：`weigang.legacy.last_result`、`weigang.last_success`、`weigang.auth_captured`、`weigang.auth_updated_at`、`weigang.daily_plan`、`weigang.capture_notice_state`、`weigang.sync_status`、`weigang.last_synced_sig`（原脚本使用的 Qx `$prefs` 键 `weigang_qx_auth_v1`、`weigang_qx_seen_v1`、`weigang_qx_meta_v1` 同样按原键名保存在本机 `ctx.storage` 中）。
- **Davflare 跨设备同步**：留空 `*_SYNC_CODE` 时仅本地运行；填写后按 `?module=weigang` 隔离同步**脱敏后的签到结果、状态与时间元数据（绝不上传 Cookie/Token/Secret）**。授权码无效（`401`/`403`）或网络失败时自动降级本地，不影响主签到流程。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区，同步读取 `daily_plan` 与 `auth_updated_at`。
- **有效性区分与脱敏**：明确认证失效（`401`/`403` 或登录失效通知）时小组件与 Web 页同步显示「已失效」；网络异常仅标记为 `network_error` 不误报失效。所有输出均自动脱敏常见凭据字段与授权码。
- **来源与维护**：原脚本来自 [ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx)（当前适配版本：`1.0.0`）；若上游接口或登录态规则变动，需同步更新原始脚本逻辑。

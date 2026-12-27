# 中国移动净化与签到

由 Surge 模块 [Tag36/Surge `cmcc.sgmodule`](https://github.com/Tag36/Surge)（净化与多账号签到二合一，感谢 ccyykk666、ZenmoFeiShi）适配的 Egern 模块：**App 去广告净化 + 每日多账号自动签到**，保留上游存储键与接口逻辑，并已对齐仓库统一能力：**随机时间窗口调度、Davflare 跨设备脱敏同步、重复抓取去重、认证失效与网络错误区分、HTML/JSON 状态页及 7 尺寸零 `flex` 桌面/锁屏小组件**。原「中国移动签到」用户直接更新模块即可，导入链接与已捕获登录态不变。

> **功能说明**：去广告净化改写首页/底栏/我的页等接口响应，广告域名（cfgc.zztfly.com、cfgc.flysleep.cn、ad.mcloud.139.com）以脚本拦截替代 Surge REJECT；净化开关可用环境变量 `CMCC_HIDE_*` 调整，也可在 App 内「我的 → 我的服务 → 净化设置」修改（App 内保存优先）。签到为多账号版：打开中国移动 App → 我的 → 签到有礼 进入签到页一次捕获，切换账号重复进入即可追加。Surge Map Local 的设置页图标（base64 PNG）在 Egern 无等价能力，设置页入口图标可能不显示，不影响开关功能。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 填入以下模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/cmcc-sign/cmcc-sign.yaml
```

## 文件

- `cmcc-sign.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、请求/响应抓包规则、虚拟触发页与桌面小组件）。
- `cmcc-sign.js`：Qx → Egern 运行时兼容层、随机调度、Davflare 脱敏同步、7 尺寸小组件及原脚本完整签到逻辑。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块声明以下 MITM 域名：
   - `wx.10086.cn`
   - `client.app.coc.10086.cn`
   - `h.app.coc.10086.cn`
   - `cfgc.zztfly.com`、`cfgc.flysleep.cn`、`ad.mcloud.139.com`（广告域名拦截）
2. **启用模块并捕获登录态**：在 Egern VPN 与 MITM 运行期间，打开对应 App、小程序或网页完成一次相关请求（或登录），模块会自动将登录态保存至本地 `ctx.storage`（重复相同凭证与 2 秒内并发请求自动静默去重）。
3. **查看状态与手动执行**：
   - 状态页：`https://wx.10086.cn/__egern/status`（追加 `?format=json` 返回脱敏 JSON，带 `Accept: text/html` 浏览器打开返回深浅色 HTML 状态页）
   - 立即执行：`https://wx.10086.cn/__egern/checkin`（当日已签时自动复用缓存；追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「中国移动签到 状态」**（绑定脚本「中国移动签到 · 状态」，支持全部 7 种尺寸与自适应 `refreshAfter`）。
   - 手动脚本入口：可在 Egern 脚本列表中直接运行 **「中国移动签到 · 立即执行」** 或 **「中国移动签到 · 通知测试」**。
4. **定时自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的随机时间执行（`RANDOM_WINDOW: "08-11"`），每天在窗口内随机选点并附带 `0–14` 秒抖动执行一次；未到点或今日已完成时毫秒级跳过。手动运行与网页入口不受随机窗口或关闭开关限制。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 标准 5 字段 Cron，默认每天 08:00–10:55 每 5 分钟轻检一次，配合随机时间窗口每天随机选点执行一次。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CMCC_CAPTURE` | 否 | `true` | `true` / `false` | 匹配页面请求或响应时保存原脚本所需的登录态。关闭后保留已保存凭据，但不再更新。 |
| `CMCC_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 控制登录态抓取提示，不影响凭据保存。 |
| `CMCC_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 控制计划任务；手动运行仍可执行。 |
| `CMCC_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 控制签到结果通知，不影响签到请求。 |
| `CMCC_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 是否在随机时间窗口内每天随机挑选时间点并附带 0–14 秒抖动执行一次；关闭后按 Cron 每次触发直接执行。 |
| `CMCC_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | UTC+8 小时区间（格式 开始-结束，如 08-11），需与 CHECKIN_CRON 覆盖时段一致。 |
| `CMCC_AD_CLEAN_ENABLED` | 否 | `true` | `true` / `false` | 去广告净化总开关；关闭后仅保留签到。 |
| `CMCC_HIDE_TOP_FAMILY` / `CMCC_HIDE_TOP_AGE` / `CMCC_HIDE_TOP_PHONE` / `CMCC_HIDE_TOP_NEARBY` / `CMCC_HIDE_TOP_AI` / `CMCC_HIDE_TOP_ENTERPRISE` | 否 | `false` | `true` / `false` | 分别隐藏首页顶部「爱家/网龄/手机/附近厅/AI 尝鲜/政企」。 |
| `CMCC_HIDE_BOTTOM_AI` | 否 | `true` | `true` / `false` | 隐藏底部 AI/灵犀入口。 |
| `CMCC_HIDE_BOTTOM_VIDEO` | 否 | `false` | `true` / `false` | 安全隐藏底栏「视频/探索/娱乐」。 |
| `CMCC_POLICY` | 否 | *(留空)* | Egern 策略组名 | 填写 Egern 中已有的策略组名称；留空使用默认策略。 |
| `CMCC_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 填写 Davflare「Egern 同步」授权码以跨设备同步脱敏状态与结果（不上传 Cookie/Token）；留空仅本地使用。 |
| `CMCC_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务基础地址；仅在填写授权码后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`http-status`、`http-checkin`、`capture-request`、`capture-response`、`ad-clean`、`pure-settings`、`ad-reject`、`schedule`、`status`、`manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则

- **MITM 声明域名**：`wx.10086.cn`、`client.app.coc.10086.cn`。
- **实际匹配规则（与 YAML 一致）**：
- **`http_request`**（`MODE: "capture-request"`）：`^https:\/\/wx\.10086\.cn\/qwhdhub\/api\/mark\/`
- **`http_response`**（`MODE: "capture-response"`）：`^https:\/\/wx\.10086\.cn\/qwhdhub\/qwhdmark\/`
- **`http_request`**（`MODE: "capture-request"`，`body_required: true`、`max_size: 65536`）：`^https:\/\/wx\.10086\.cn\/qwhdsso\/appTokenLogin`
- **`http_response`**（`MODE: "capture-response"`，`body_required: true`、`max_size: 65536`）：`^https:\/\/wx\.10086\.cn\/qwhdsso\/appTokenLogin`
- **`http_request`**（`MODE: "capture-request"`，`body_required: true`、`max_size: 65536`）：`^https:\/\/client\.app\.coc\.10086\.cn\/biz-orange\/LN\/.+autoLogin`
- **`http_response`**（`MODE: "capture-response"`，`body_required: true`、`max_size: 65536`）：`^https:\/\/client\.app\.coc\.10086\.cn\/biz-orange\/LN\/.+autoLogin`
- **防误拦截保护**：所有根路径请求抓包规则均已排除 `/__egern/` 虚拟控制路径，不会拦截状态页与手动签到入口。
- **凭据安全**：捕获的 Cookie、Token 等登录态仅保存在 Egern 本机 `ctx.storage` 中，不写入仓库，也不上传至 Davflare。

## 本地存储、同步与说明

- **适配器本地存储键**：`cmcc-sign.legacy.last_result`、`cmcc-sign.last_success`、`cmcc-sign.auth_captured`、`cmcc-sign.auth_updated_at`、`cmcc-sign.daily_plan`、`cmcc-sign.capture_notice_state`、`cmcc-sign.sync_status`、`cmcc-sign.last_synced_sig`（原脚本使用的 Qx `$prefs` 键同样按原键名保存在本机 `ctx.storage` 中）。
- **Davflare 跨设备同步**：留空 `*_SYNC_CODE` 时仅本地运行；填写后按 `?module=cmcc-sign` 隔离同步**脱敏后的签到结果、状态与时间元数据（绝不上传 Cookie/Token/Secret）**。授权码无效（`401`/`403`）或网络失败时自动降级本地，不影响主签到流程。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区，同步读取 `daily_plan` 与 `auth_updated_at`。
- **有效性区分与脱敏**：明确认证失效（`401`/`403` 或登录失效通知）时小组件与 Web 页同步显示「已失效」；网络异常仅标记为 `network_error` 不误报失效。所有输出均自动脱敏常见凭据字段与授权码。
- **来源与维护**：上游 [Tag36/Surge](https://github.com/Tag36/Surge) `cmcc.sgmodule` / `cmcc-ad-clean.js` / `cmcc_sign.js`（原逻辑 ZenmoFeiShi/Qx，感谢 ccyykk666）；若上游接口变动需同步更新。

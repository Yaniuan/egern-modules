# 一点点奶茶签到

由 Quantumult X 规则 [`ZenmoFeiShi/Qx/alittle_sign.js`](https://raw.githubusercontent.com/ZenmoFeiShi/Qx/main/alittle_sign.js)（作者：`TG@ZenMoFiShi`，版本：`1.0.0`）适配的 Egern 每日签到模块。保留原脚本全部接口调用、任务顺序与通知语义，通过内置兼容层将 Qx 存储、网络与通知 API 映射到 Egern 运行环境。

> **功能说明**：一点点奶茶（alittleTea+）小程序每日签到与连签天数奖励核对、自动补签（默认开启，仅消耗已有次数、不自动下单）、订阅保持50积分自动领取与分享积分任务（每周上限100积分），自动捕获并用 openid+unionid 自动刷新 CK（无需 wx.login code）；支持配置首次自动补全资料参数

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 填入以下模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/alittle/alittle.yaml?v=1.0.0
```

（也可直接导入不带版本参数的 URL：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/alittle/alittle.yaml`。）

## 文件

- `alittle.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、请求/响应抓包规则、虚拟触发页与桌面小组件）。
- `alittle.js`：Qx → Egern 运行时兼容层与原脚本完整签到逻辑。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块声明以下 MITM 域名：
   - `crmapi.alittle-group.cn`
2. **启用模块并捕获登录态**：在 Egern VPN 与 MITM 运行期间，打开对应 App、小程序或网页完成一次相关请求（或登录），模块会自动将登录态保存至本地 `ctx.storage`。
3. **查看状态与手动执行**：
   - 状态页（JSON）：`https://crmapi.alittle-group.cn/__egern/status`
   - 立即执行（网页触发）：`https://crmapi.alittle-group.cn/__egern/checkin`
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「一点点奶茶签到 状态」**（绑定脚本「一点点奶茶签到 · 状态」）。
   - 手动脚本入口：可在 Egern 脚本列表中直接运行 **「一点点奶茶签到 · 立即执行」** 或 **「一点点奶茶签到 · 通知测试」**。
4. **定时自动执行**：模块默认 `CHECKIN_CRON` 为 `38 8 * * *`（沿用原 Qx 任务时间，按设备时区运行）；如需调整频率或执行时间，请在 Egern 模块参数中修改 `CHECKIN_CRON`。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `38 8 * * *` | 标准 5 字段 Cron | 标准 5 字段 Cron，默认沿用 Qx 原任务时间，按设备时区运行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `ALITTLE_CAPTURE` | 否 | `true` | `true` / `false` | 匹配页面请求或响应时保存原脚本所需的登录态。关闭后保留已保存凭据，但不再更新。 |
| `ALITTLE_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 控制登录态抓取提示，不影响凭据保存。 |
| `ALITTLE_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 控制计划任务；手动运行仍可执行。 |
| `ALITTLE_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 控制签到结果通知，不影响签到请求。 |
| `ALITTLE_POLICY` | 否 | *(留空)* | Egern 策略组名 | 填写 Egern 中已有的策略组名称；留空使用默认策略。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`http-status`、`http-checkin`、`capture-request`、`schedule`、`status`、`manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则

- **MITM 声明域名**：`crmapi.alittle-group.cn`。
- **实际匹配规则（与 YAML 一致）**：
- **`http_request`**（`MODE: "capture-request"`）：`^https:\/\/crmapi\.alittle-group\.cn\/(?!__egern/)`
- **防误拦截保护**：所有根路径请求抓包规则均已排除 `/__egern/` 虚拟控制路径，不会拦截状态页与手动签到入口。
- **凭据安全**：捕获的 Cookie、Token 等登录态仅保存在 Egern 本机 `ctx.storage` 中，不写入仓库。

## 本地存储、总览关联与说明

- **适配器本地存储键**：`alittle.legacy.last_result`、`alittle.last_success`、`alittle.auth_captured`（原脚本使用的 Qx `$prefs` 键同样按原键名保存在本机 `ctx.storage` 中）。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区，展示最近签到状态与脱敏摘要。
- **通知与脱敏**：状态接口与桌面小组件仅返回最近一条脱敏结果，自动屏蔽常见 Cookie / Token / Authorization / 签名字段。
- **来源与维护**：原脚本来自 [ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx)（当前适配版本：`1.0.0`）；若上游接口或登录态规则变动，需同步更新原始脚本逻辑。

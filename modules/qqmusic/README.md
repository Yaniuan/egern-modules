# QQ音乐 签到与金币领奖

由 Quantumult X 规则 [`ZenmoFeiShi/Qx/qqmusic.js`](https://raw.githubusercontent.com/ZenmoFeiShi/Qx/main/qqmusic.js)（作者：`TG@ZenMoFiShi`，版本：`2.0.1`）适配的 Egern 每日签到模块。保留原脚本全部接口调用、任务顺序与通知语义，通过内置兼容层将 Qx 存储、网络与通知 API 映射到 Egern 运行环境。

> **功能说明**：每日签到、续期、抽奖和已达标任务领奖。每轮启动及每次签到、领奖、抽奖前等待 2 秒。听歌、收藏、看视频等需在客户端完成。已移除两组无效活动查询；累计视频合并显示，未获取到进度时显示「未知」。首次使用进入金币签到页，登录信息仅存本机、只用于 QQ 音乐官方接口。更新时替换旧重写和定时任务，不要重复添加。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 填入以下模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/qqmusic/qqmusic.yaml?v=2.0.1
```

（也可直接导入不带版本参数的 URL：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/qqmusic/qqmusic.yaml`。）

## 文件

- `qqmusic.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、请求/响应抓包规则、虚拟触发页与桌面小组件）。
- `qqmusic.js`：Qx → Egern 运行时兼容层与原脚本完整签到逻辑。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块声明以下 MITM 域名：
   - `u6.y.qq.com`
2. **启用模块并捕获登录态**：在 Egern VPN 与 MITM 运行期间，打开对应 App、小程序或网页完成一次相关请求（或登录），模块会自动将登录态保存至本地 `ctx.storage`。
3. **查看状态与手动执行**：
   - 状态页（JSON）：`https://u6.y.qq.com/__egern/status`
   - 立即执行（网页触发）：`https://u6.y.qq.com/__egern/checkin`
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「QQ音乐 签到与金币领奖 状态」**（绑定脚本「QQ音乐 签到与金币领奖 · 状态」）。
   - 手动脚本入口：可在 Egern 脚本列表中直接运行 **「QQ音乐 签到与金币领奖 · 立即执行」** 或 **「QQ音乐 签到与金币领奖 · 通知测试」**。
4. **定时自动执行**：模块默认 `CHECKIN_CRON` 为 `0,5,10,15,20,25,30,35,40,45,50,55 * * * *`（沿用原 Qx 任务时间，按设备时区运行）；如需调整频率或执行时间，请在 Egern 模块参数中修改 `CHECKIN_CRON`。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `0,5,10,15,20,25,30,35,40,45,50,55 * * * *` | 标准 5 字段 Cron | 标准 5 字段 Cron，默认沿用 Qx 原任务时间，按设备时区运行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `QQMUSIC_CAPTURE` | 否 | `true` | `true` / `false` | 匹配页面请求或响应时保存原脚本所需的登录态。关闭后保留已保存凭据，但不再更新。 |
| `QQMUSIC_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 控制登录态抓取提示，不影响凭据保存。 |
| `QQMUSIC_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 控制计划任务；手动运行仍可执行。 |
| `QQMUSIC_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 控制签到结果通知，不影响签到请求。 |
| `QQMUSIC_POLICY` | 否 | *(留空)* | Egern 策略组名 | 填写 Egern 中已有的策略组名称；留空使用默认策略。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`http-status`、`http-checkin`、`capture-request`、`schedule`、`status`、`manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则

- **MITM 声明域名**：`u6.y.qq.com`。
- **实际匹配规则（与 YAML 一致）**：
- **`http_request`**（`MODE: "capture-request"`，`body_required: true`、`max_size: 65536`）：`^https:\/\/u6\.y\.qq\.com\/cgi-bin\/musics\.fcg\?(?:[^&]*&)*_webcgikey=GetSignInSummary(?:_[A-Za-z0-9_]+)?(?:&|$)`
- **防误拦截保护**：所有根路径请求抓包规则均已排除 `/__egern/` 虚拟控制路径，不会拦截状态页与手动签到入口。
- **凭据安全**：捕获的 Cookie、Token 等登录态仅保存在 Egern 本机 `ctx.storage` 中，不写入仓库。

## 本地存储、总览关联与说明

- **适配器本地存储键**：`qqmusic.legacy.last_result`、`qqmusic.last_success`、`qqmusic.auth_captured`（原脚本使用的 Qx `$prefs` 键同样按原键名保存在本机 `ctx.storage` 中）。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区，展示最近签到状态与脱敏摘要。
- **通知与脱敏**：状态接口与桌面小组件仅返回最近一条脱敏结果，自动屏蔽常见 Cookie / Token / Authorization / 签名字段。
- **来源与维护**：原脚本来自 [ZenmoFeiShi/Qx](https://github.com/ZenmoFeiShi/Qx)（当前适配版本：`2.0.1`）；若上游接口或登录态规则变动，需同步更新原始脚本逻辑。

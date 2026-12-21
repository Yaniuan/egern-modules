# 拼多多每日签到

参照 `IBL3ND/module@13ac8fe0`（`ZenmoFeiShi/Qx pdddk.js v1.2.0`）重构适配本仓库规范的拼多多 Egern 独立签到模块：

- **百亿补贴会员打卡**：自动查询当日打卡状态并执行签到（抽奖日自动跳过，不自动抽奖），复查并记录最新积分与连续打卡天数。
- **百亿补贴消费券点亮**：自动抓取并刷新 `encrypt_access_from` 入口参数，执行 `start_task` → 浏览等待 → `end_task`（含重试与复查）完成点亮。
- **随机时间窗口（方案 A）**：默认 `*/5 8-10 * * *` 搭配 `08-11` 随机窗口与 `0–14` 秒抖动，今日已签或未到点毫秒级跳过。
- **状态页与小组件**：提供 `https://m.pinduoduo.net/__egern/status` 与 `/checkin` 网页控制页（支持 `?format=json`、秒级 `数据日期`）以及全 7 种尺寸小组件，今日已签后当日不再刷新（次日 UTC+8 `00:05` 自动恢复）。
- **Davflare 跨设备同步（可选）**：填写授权码后自动同步并在多设备间复用，留空时仅在本地使用。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/pdd-checkin/pdd-checkin.yaml
```

## 抓包步骤

1. 在 Egern 中开启并信任 `m.pinduoduo.net`、`api.pinduoduo.com`、`mobile.yangkeduo.com` 的 MITM 证书。
2. 打开拼多多 App，进入一次「**百亿补贴 → 会员打卡页**」，自动捕获 `PDDAccessToken`、`pdd_user_id`、`ETag` 与可选 `anti-token`。
3. 若需同时执行消费券点亮，再进入一次「**百亿补贴 → 消费券页**」，自动捕获 `encrypt_access_from` 或 `brand_activity_subsidy.html` 页面 URL 供自动刷新。
4. **查看状态与手动签到**：
   - 状态页：`https://m.pinduoduo.net/__egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即签到：`https://m.pinduoduo.net/__egern/checkin`（追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「拼多多签到状态」**（支持全部 7 种尺寸，零 `flex`）。
5. **定时规则（`CHECKIN_CRON`）**：模块参数 `CHECKIN_CRON` 默认为 `*/5 8-10 * * *`（`08:00–10:55` 每 5 分钟轻检一次），配合 `PDD_RANDOM_SCHEDULE` 与 `PDD_RANDOM_WINDOW`（`08-11`）每天随机选点执行一次。

## 环境变量说明（`env_schema`）

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PDD_CAPTURE` | `true` | 是否自动捕获登录态与消费券入口参数。 |
| `PDD_CAPTURE_NOTIFY` | `true` | 抓包状态通知开关。 |
| `PDD_CHECKIN_ENABLED` | `true` | 每日自动签到总开关。 |
| `PDD_SIGN_ENABLED` | `true` | 百亿补贴会员打卡开关。 |
| `PDD_LIGHT_ENABLED` | `true` | 百亿补贴消费券点亮开关。 |
| `PDD_CHECKIN_NOTIFY` | `true` | 签到结果通知开关。 |
| `PDD_RANDOM_SCHEDULE` | `true` | 是否启用随机时间窗口调度。 |
| `PDD_RANDOM_WINDOW` | `08-11` | 随机时间窗口（UTC+8 小时范围）。 |
| `PDD_COOKIE` | *(留空)* | 备用 Cookie 字符串（仅本机 Env）。 |
| `PDD_POLICY` | *(留空)* | 请求策略组名称（可选）。 |
| `PDD_SYNC_CODE` | *(留空)* | Davflare 跨设备同步授权码（可选）。 |
| `PDD_SYNC_URL` | `https://davflare.anixuan.org` | Davflare 服务地址（仅填写授权码后生效）。 |

## 本地存储、总览关联与验证

- **本地存储键**：`pdd.token`、`pdd.uid`、`pdd.auth_updated_at`、`pdd.last_success`、`pdd.last_result`、`pdd.last_stats`、`pdd.daily_plan`。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区与 Davflare `#/egern` 总览；展示积分、连续天数或消费券点亮进度（如 `点亮2/3`）。
- **验证步骤**：抓包后访问 `https://m.pinduoduo.net/__egern/checkin` → 查看打卡与点亮结果及秒级 `数据日期` → 如已填 `PDD_SYNC_CODE`，在 Davflare `#/egern` 确认 `pdd-checkin` 后刷新 `http://checkin-hub.egern/refresh`。

## 常见错误与排查

- **未捕获 `encrypt_access_from`**：须在拼多多 App 进入一次「百亿补贴 → 消费券页」触发对应页面 URL 捕获；若只需打卡可关闭 `PDD_LIGHT_ENABLED`。
- **抽奖日跳过**：属模块主动安全保护，不自动消耗/触发抽奖。
- **风控或 `PDDAccessToken` 失效**：重新进入一次拼多多「百亿补贴 → 会员打卡页」刷新登录态。
- **`PDD_COOKIE` 与 `PDD_SYNC_CODE` 区别**：前者是拼多多登录 Cookie（仅本机兜底），后者是 Davflare `#/egern` 同步授权码。

## 安全说明

- 捕获的 Cookie、`PDDAccessToken`、`ETag`、`anti-token`、`encrypt_access_from` 仅保存在本机 `ctx.storage`（或经你主动授权的 Davflare 同步记录中）。
- 小组件、HTML/JSON 状态页与通知中**绝不**展示任何 Cookie、Token、UID 或授权码。

# 老娘舅每日签到

由 Quantumult X 规则 [`ZenmoFeiShi/Qx/laoniangjiu.snippet`](https://raw.githubusercontent.com/ZenmoFeiShi/Qx/main/docs/qx/laoniangjiu.snippet) 移植并按本仓库规范重构的 **老娘舅中式快餐** 微信小程序 Egern 签到模块。开启 HTTPS MITM 后打开小程序首页即可自动捕获 `Qm-User-Token` 与 `store-id`，按随机时间窗口自动完成**每日签到、积分查询与积分商城可兑换商品提醒**。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/laoniangjiu-checkin/laoniangjiu-checkin.yaml
```

## 文件

- `laoniangjiu-checkin.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、请求/响应抓包规则、虚拟触发页与桌面小组件）。
- `laoniangjiu-checkin.js`：登录态捕获、企迈（Qmai）签到与积分商城查询、随机时间窗口调度、网页状态页与 7 尺寸状态小组件脚本。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块自动声明以下 MITM 域名：
   - `webapi.qmai.cn`
   - `qmwebapi.qmai.cn`
2. **启用模块并捕获登录态**：在 Egern VPN 运行期间打开微信「老娘舅中式快餐」小程序首页一次，模块会自动捕获 `Qm-User-Token` 与 `store-id`（也可在模块 Env 手动填写 `LNJ_TOKEN` 作兜底）。
   - 模块会检查请求头 `Referer` 中的小程序 AppID，仅接收老娘舅（`wx6970ed1a10abf76e`）流量，避免误抓其他使用企迈系统的小程序凭证。
3. **查看状态与手动签到**：
   - 状态页：`https://webapi.qmai.cn/__egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即签到：`https://webapi.qmai.cn/__egern/checkin`（追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「老娘舅签到状态」**（支持全部 7 种尺寸，零 `flex`）。
4. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的 `LNJ_RANDOM_SCHEDULE` 与 `LNJ_RANDOM_WINDOW`（`08-11`），每天在窗口内随机挑选时间点并附带 `0–14` 秒抖动执行一次；未到点或今日已完成时毫秒级跳过。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时改为固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `LNJ_CAPTURE` | 否 | `true` | `true` / `false` | 是否自动抓取老娘舅登录态；关闭后保留已有凭据但不再更新。 |
| `LNJ_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 首次抓取或关键字段变化时的通知开关；关闭后静默保存。 |
| `LNJ_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 每日自动签到开关（不影响手动触发）。 |
| `LNJ_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 签到结果通知开关。 |
| `LNJ_CHECK_GOODS` | 否 | `true` | `true` / `false` | 签到后是否查询积分商城可兑换商品并在通知中列出前 5 件（或最低兑换门槛）。 |
| `LNJ_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 是否启用随机时间窗口调度。 |
| `LNJ_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 随机执行时间窗口，需与 `CHECKIN_CRON` 覆盖时段一致。 |
| `LNJ_TOKEN` | 条件必填 | *(留空)* | 纯字符串 | 备用 `Qm-User-Token`（仅本机 Env）；自动抓包失败时填写，优先级高于自动捕获值。 |
| `LNJ_STORE_ID` | 否 | `32090` | 数字字符串 | 默认门店 ID（请求头 `store-id`）；捕获到新门店 ID 后自动使用最新值。 |
| `LNJ_ACTIVITY_ID` | 否 | `1211599998900015105` | 数字字符串 | 签到活动 ID；如活动升级变动可在此覆写。 |
| `LNJ_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，指定请求策略组；留空使用默认策略。 |
| `LNJ_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填写 Davflare「Egern 同步」授权码以启用跨设备同步；留空仅本地使用。 |
| `LNJ_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务地址；仅在填写 `LNJ_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`http-checkin`、`http-status`、`capture-request`、`capture-login-response`、`checkin`、`status`、`checkin-manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则与通知机制

- **触发页面与操作**：在 Egern VPN 与 MITM 运行期间，打开微信 **「老娘舅中式快餐」** 小程序首页或完成一次登录即可触发。
- **MITM 声明域名**：`webapi.qmai.cn`、`qmwebapi.qmai.cn`。
- **实际匹配规则（YAML 与脚本一致）**：
  - 请求头抓包（`capture-request`）：`^https?://(?:webapi|qmwebapi)\.qmai\.cn/web/`
  - 登录响应体抓包（`capture-login-response`）：`^https?://(?:webapi|qmwebapi)\.qmai\.cn/web/account-center/oauth/mini-app-login(?:[/?#]|$)`（`body_required: true`，`max_size: 65536`）
- **AppID 隔离**：若请求头 `Referer` 包含 `servicewechat.com/<appid>/` 且不等于 `wx6970ed1a10abf76e`，脚本直接跳过不写入。
- **提取字段与用途**：从请求头提取 `Qm-User-Token` 与 `store-id`，从登录响应提取 `data.token` 与数字 `data.store.storeId`，保存至 `laoniangjiu.auth`。
- **统一抓取与通知行为**：
  - **每次访问都会重新抓取并比对**，不会因为本地已有缓存而跳过。
  - **参与变化比对的关键字段**：`token`、`storeId`（忽略时间戳与无关响应字段）。
  - 首次捕获完整 `token` → 弹窗「老娘舅登录态抓取完成」；关键字段完全一致 → **静默不弹窗**；关键字段实质变化 → 更新存储并弹窗「老娘舅登录态已更新」；未包含有效 `token` → 不覆盖已有有效数据、不误报成功。
  - 同一页面短时间并发触发多次匹配请求时，内置 2 秒 `WeakMap` 去重守卫，最多弹窗 1 次。

## 凭据来源与备用获取

- **自动捕获（推荐）**：开启 Egern MITM 后打开微信「老娘舅中式快餐」小程序首页即可自动抓取。
- **手动获取（备用）**：在抓包工具中过滤 `webapi.qmai.cn/web/` 任意已登录请求，复制请求头中的 `Qm-User-Token` 值填入 `LNJ_TOKEN`（例：`lnj_demo_token`），如有需要同步填写 `store-id` 到 `LNJ_STORE_ID`。
- **区别提醒**：`LNJ_TOKEN` 是老娘舅小程序登录令牌；`LNJ_SYNC_CODE` 是 Davflare `#/egern` 生成的跨设备同步授权码。

## 本地存储、总览关联与验证

- **本地存储键**：`laoniangjiu.auth`、`laoniangjiu.auth_updated_at`、`laoniangjiu.last_result`、`laoniangjiu.last_success`、`laoniangjiu.last_stats`、`laoniangjiu.daily_plan`、`laoniangjiu.capture_notice_state`、`laoniangjiu.sync_status`、`laoniangjiu.last_synced_sig`。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区；展示当前积分与连续签到天数（跨日凭据有效性独立判断）。
- **验证步骤**：访问 `https://webapi.qmai.cn/__egern/checkin` → 确认状态页显示签到结果、积分与秒级 `数据日期` → 若填了 `LNJ_SYNC_CODE`，到 Davflare `#/egern` 确认出现 `laoniangjiu-checkin` 后刷新 `http://checkin-hub.egern/refresh`。

## 常见错误与排查

- **登录态失效（`code: 9001` / `401` / 登录超时）**：小组件与 Web 状态页均会显示「已失效」并提示重新抓取；请重新打开老娘舅小程序首页刷新令牌，或更新 `LNJ_TOKEN`。
- **网络错误或积分商城查询失败**：网络超时/5xx 不会将已有有效令牌误标为「已失效」；积分或商品列表查询失败时仅降级提示，不影响已完成签到的成功记录。
- **总览未显示**：确认 `checkin-hub` 已更新至最新版本；若开启跨设备同步，确认授权范围包含 `laoniangjiu-checkin`（或 `*`）。

## 跨设备同步与安全说明

- 留空 `LNJ_SYNC_CODE`（或授权码未通过）时保持纯本地 `ctx.storage` 模式。
- 填写授权码后，模块会将签到结果、积分统计与捕获的登录态同步至你自建的 Davflare `/api/egern/sync?module=laoniangjiu-checkin`，供多设备复用；刷新失败不会覆盖最后一次成功结果。
- 小组件、HTML/JSON 状态页、日志与通知中**绝不**展示 `Qm-User-Token` 或授权码。
- `schedule` 与 `__egern/*` 虚拟页均依赖 Egern VPN 与 MITM 处于运行状态。

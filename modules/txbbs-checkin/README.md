# 提现笔笔省每日领券

面向 **微信支付「提现笔笔省」小程序**（`X-Appid: wxdb3c0e388702f785`）的每日自动领券 Egern 模块。开启 Egern HTTPS MITM 后，打开小程序触发一次请求即可自动捕获 `discount.wxpapp.wechatpay.cn` 的 `session-token`，随后按每日随机时间窗口查询并领取平台提现免费券（`DGCT_PLATFORM`，如「60提现免费券」），并查询当前免费提现额度。

```text
GET  https://discount.wxpapp.wechatpay.cn/txbbs-mall/coupon/querydailygiftcoupons
POST https://discount.wxpapp.wechatpay.cn/txbbs-mall/coupon/claimdailygiftcoupon
GET  https://discount.wxpapp.wechatpay.cn/txbbs-mall/cashoutfree/getbalance
```

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/txbbs-checkin/txbbs-checkin.yaml
```

## 文件

- `txbbs-checkin.yaml`：Egern 模块配置（声明 `discount.wxpapp.wechatpay.cn` MITM、`env_schema`、Cron、虚拟状态/触发页与桌面小组件）。
- `txbbs-checkin.js`：`session-token` 捕获与去重、查询/领取（含 `errcode: 268594069` 单次刷新重试）、余额查询、方案 A 随机窗口调度、Davflare 脱敏同步、HTML/JSON 状态页与 7 尺寸小组件。

## 使用步骤

1. **开启 MITM 并信任证书**：确认 Egern 已开启 HTTPS 解密并信任根证书。模块会自动将 `discount.wxpapp.wechatpay.cn` 加入 MITM 主机列表。
2. **捕获登录态**：在 Egern VPN 与 MITM 运行期间，打开 **微信 → 提现笔笔省小程序** 进入首页（无需手动领券），脚本会从请求头自动捕获 `session-token` 并提示「抓取成功」。
3. **查看状态与手动领券**：
   - 状态页（Safari / 快捷指令）：`https://discount.wxpapp.wechatpay.cn/__egern/status`（追加 `?format=json` 返回 JSON）
   - 手动立即领券：`https://discount.wxpapp.wechatpay.cn/__egern/checkin`（追加 `?force=1` 强制重跑）
   - 桌面 / 锁屏小组件：添加 **「提现笔笔省领券状态」**（仅用于展示状态，点击跳转到 Egern App）。
4. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的 `TXBBS_RANDOM_SCHEDULE`，每天在 `TXBBS_RANDOM_WINDOW`（默认 `08-11`，即 `08:00–10:59`）内随机挑选时间点并附带 `0–14` 秒抖动执行一次；已领或未到点毫秒级跳过。

## 模块参数与环境变量说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时按固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `TXBBS_CAPTURE` | 否 | `true` | `true` / `false` | 访问 `discount.wxpapp.wechatpay.cn` 时自动捕获 `session-token`；关闭后保留已有凭据但不再更新。 |
| `TXBBS_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 首次抓取或 `session-token` 变化时弹窗通知；内容未变时静默处理。 |
| `TXBBS_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 控制每日定时领券开关（不影响手动触发）。 |
| `TXBBS_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 控制领券结果系统通知。 |
| `TXBBS_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 开启后每天在时间窗口内随机执行一次；关闭后按 Cron 每次直接执行。 |
| `TXBBS_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 随机执行小时区间；修改后请确保 `CHECKIN_CRON` 覆盖该时段。 |
| `TXBBS_SESSION_TOKEN` | 否 | *(留空)* | 不透明令牌字符串 | 仅本机 Env 填写的可选兜底 `session-token`。 |
| `TXBBS_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，指定请求使用的策略组；留空走默认策略。 |
| `TXBBS_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，开启跨设备**脱敏状态同步**（绝不上传 `session-token`）。 |
| `TXBBS_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 服务地址；仅填 `TXBBS_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本自动注入，无需手动配置。

## 数据抓取规则与限制说明

- **MITM 域名**：`discount.wxpapp.wechatpay.cn`
- **抓取正则**：`^https://discount\.wxpapp\.wechatpay\.cn/(?!__egern/)`（自动排除 `/__egern/` 控制页）
- **去重与防覆盖**：每次访问都会重新提取 `session-token` 并做 FNV-1a 指纹比对 + 2 秒 `WeakMap` 防抖；首次捕获或变更才弹窗，相同则静默；缺少或过短的无效值不会覆盖已有有效令牌。
- **单次重试策略**：若 `claimdailygiftcoupon` 返回 `errcode: 268594069`（`暂无法领取`），脚本会等待 1 秒后重新请求 `querydailygiftcoupons` 刷新 `exposure_token`，并重试领取 1 次。
- **仅领平台券**：默认仅领取 `DGCT_PLATFORM`（如「60提现免费券」），不触碰需要绑定特定银行卡的 `DGCT_BANK` 券。
- **重要限制（`session-token` 有效期）**：小程序冷启动换取新 `session-token` 依赖微信客户端 `wx.login()` 产生的一次性 `jscode`，Egern 无法离线续签。若微信支付服务端使 `session-token` 过期，模块会明确标注为 `登录失效（auth_expired）` 并通知提醒，此时重新打开一次「提现笔笔省」小程序即可自动更新。

## 安全与存储

- **本地存储键**：`txbbs.session_token`、`txbbs.user_agent`、`txbbs.referer`、`txbbs.appid`、`txbbs.module_name`、`txbbs.auth_updated_at`、`txbbs.last_result`、`txbbs.last_success`、`txbbs.last_stats`、`txbbs.daily_plan`、`txbbs.capture_notice_state`、`txbbs.sync_status`、`txbbs.last_synced_sig`。
- **Davflare 同步边界**：仅上传脱敏后的领券状态、摘要、免费额度与时间戳，**绝不上传 `session-token` 或任何登录凭据**。
- **总览关联**：已接入 `checkin-hub` **「每日签到」** 分区，展示免费提现额度与今日领券状态。

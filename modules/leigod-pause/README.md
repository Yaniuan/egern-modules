# 雷神加速器定时暂停

每日定时检查雷神加速器是否仍在计时，如未暂停则自动发起暂停并二次查询复核状态，防止忘记关闭加速器白白扣除时长。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/leigod-pause/leigod-pause.yaml
```

## 文件

- `leigod-pause.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、虚拟触发页与桌面小组件）。
- `leigod-pause.js`：`account_token` 捕获、账号状态查询、自动暂停与复核、网页状态页与 7 尺寸状态小组件脚本。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块自动声明以下 MITM 域名：
   - `webapi.leigod.com`
   - `www.leigod.com`
2. **启用模块并捕获凭证**：在 Egern VPN 运行期间登录或打开雷神加速器网页/客户端，模块会从请求 Cookie/Body 与登录响应中自动捕获 `account_token`（也可在模块 Env 手动填写 `LEIGOD_TOKEN` 或 `LEIGOD_COOKIE`）。
3. **查看状态与手动暂停**：
   - 状态页：`https://webapi.leigod.com/__egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即检查暂停：`https://webapi.leigod.com/__egern/pause`（追加 `?format=json` 返回 JSON）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「雷神加速器暂停状态」**（支持全部 7 种尺寸，零 `flex`）。
4. **定时执行策略**：默认 `CHECKIN_CRON` 为 `0 3 * * *`（每天凌晨 `03:00` 检查一次），默认 `LEIGOD_RANDOM_SCHEDULE` 为 `false`（如开启随机窗口，请将 `CHECKIN_CRON` 改为覆盖 `LEIGOD_RANDOM_WINDOW` 时段如 `*/5 3-3 * * *`）。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `CHECKIN_CRON` | `0 3 * * *` | 标准 5 字段 Cron，默认每天凌晨 `03:00` 检查一次是否仍在计时。 |

### 环境变量（`env_schema`）

| 参数名 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :--- | :--- | :--- |
| `LEIGOD_CAPTURE` | `true` | `true` / `false` | 是否自动抓取 `account_token` 凭证。 |
| `LEIGOD_CAPTURE_NOTIFY` | `true` | `true` / `false` | 抓取状态通知开关。 |
| `LEIGOD_PAUSE_ENABLED` | `true` | `true` / `false` | 定时自动暂停开关（不影响手动触发）。 |
| `LEIGOD_PAUSE_NOTIFY` | `true` | `true` / `false` | 暂停结果通知开关。 |
| `LEIGOD_NOTIFY_ON_NOOP` | `false` | `true` / `false` | 已处于暂停状态时是否也发送通知。 |
| `LEIGOD_RANDOM_SCHEDULE` | `false` | `true` / `false` | 是否启用随机窗口执行（默认关闭，按固定 Cron 执行）。 |
| `LEIGOD_RANDOM_WINDOW` | `03-04` | `开始-结束`（UTC+8 小时） | 开启随机窗口时使用的执行时段。 |
| `LEIGOD_TOKEN` | *(留空)* | 字符串 | 备用 `account_token`（仅本机 Env）。 |
| `LEIGOD_COOKIE` | *(留空)* | Cookie 字符串 | 备用 Cookie（脚本会自动从中提取 `account_token` 等字段）。 |
| `LEIGOD_POLICY` | *(留空)* | Egern 策略组名 | 可选，指定请求策略组；留空使用默认策略。 |
| `LEIGOD_SYNC_CODE` | *(留空)* | Davflare 授权码 | 可选，填写 Davflare「Egern 同步」授权码以启用脱敏状态同步；留空仅本地使用。 |
| `LEIGOD_SYNC_URL` | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务地址；仅在填写 `LEIGOD_SYNC_CODE` 后生效。 |

## 注意事项与安全说明

- 雷神 `account_token` 通常有有效期（到期时模块会提示凭证失效并推送通知），重新登录即可自动刷新。
- 填写 `LEIGOD_SYNC_CODE` 后，Davflare `/api/egern/sync?module=leigod-pause` **仅上传脱敏后的状态与暂停结果（`paused` / `pauseStatusId` / `lastPauseTime`），绝不上传 `account_token`、Cookie 或授权码**。
- 本模块属于工具模块，默认不纳入「每日签到总览」（`checkin-hub`）。

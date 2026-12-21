# DNSHE 域名自动续期

**免 MITM** 自动检查 DNSHE 免费域名到期时间，并在剩余天数达到阈值时自动发起续期（自动跳过永久有效域名与暂不可续期返回 `422 renewal_not_yet_available` 的域名）。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/dnshe-renew/dnshe-renew.yaml
```

## 文件

- `dnshe-renew.yaml`：Egern 模块配置（免 MITM，声明 `CHECKIN_CRON`、`env_schema`、虚拟触发页与桌面小组件）。
- `dnshe-renew.js`：DNSHE 域名列表拉取、临期续期、随机时间窗口调度、网页状态页与 7 尺寸状态小组件脚本。

## 使用步骤

1. **无需 MITM**：导入并启用模块即可，无需配置 HTTPS 证书解密。
2. **填写 API 凭据**：在模块环境变量中填写 `DNSHE_API_AUTH`（格式 `API Key&API Secret` 或分号分隔），或分别填写 `DNSHE_API_KEY` 与 `DNSHE_API_SECRET`。
3. **查看状态与手动续期**：在 Egern 代理环境中访问：
   - 状态页：`http://dnshe-renew.egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即检查续期：`http://dnshe-renew.egern/renew`（追加 `?format=json` 返回 JSON）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「DNSHE续期状态」**（支持全部 7 种尺寸，零 `flex`）。
4. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的 `DNSHE_RANDOM_SCHEDULE` 与 `DNSHE_RANDOM_WINDOW`（`08-11`），每天在窗口内随机挑选时间点执行一次检查与续期。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `CHECKIN_CRON` | `*/5 8-10 * * *` | 标准 5 字段 Cron，默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时改为固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :--- | :--- | :--- |
| `DNSHE_CHECKIN_ENABLED` | `true` | `true` / `false` | 每日自动检查续期开关（不影响手动触发）。 |
| `DNSHE_CHECKIN_NOTIFY` | `true` | `true` / `false` | 续期结果通知开关。 |
| `DNSHE_RANDOM_SCHEDULE` | `true` | `true` / `false` | 是否启用随机时间窗口执行。 |
| `DNSHE_RANDOM_WINDOW` | `08-11` | `开始-结束`（UTC+8 小时） | 随机执行时间窗口，需与 `CHECKIN_CRON` 覆盖时段一致。 |
| `DNSHE_API_AUTH` | *(留空，必填其一)* | `API Key&API Secret` | DNSHE API 凭据（也支持 `;` 分隔），仅在本机 Env 填写。 |
| `DNSHE_API_KEY` | *(留空)* | 字符串 | 备用 API Key（与 `DNSHE_API_SECRET` 配合使用）。 |
| `DNSHE_API_SECRET` | *(留空)* | 字符串 | 备用 API Secret（与 `DNSHE_API_KEY` 配合使用）。 |
| `DNSHE_RENEW_DAYS` | `30` | 整数天数 | 提前续期天数阈值，默认到期前 `30` 天内触发续期。 |
| `DNSHE_DOMAIN_FILTER` | *(留空)* | 域名文本 | 可选，仅检查指定域名；留空检查账号下全部域名。 |
| `DNSHE_POLICY` | *(留空)* | Egern 策略组名 | 可选，指定请求策略组；留空使用默认策略。 |
| `DNSHE_SYNC_CODE` | *(留空)* | Davflare 授权码 | 可选，填写 Davflare「Egern 同步」授权码以启用脱敏状态同步；留空仅本地使用。 |
| `DNSHE_SYNC_URL` | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务地址；仅在填写 `DNSHE_SYNC_CODE` 后生效。 |

## 跨设备同步与安全说明

- 留空 `DNSHE_SYNC_CODE`（或授权码未通过）时保持纯本地 `ctx.storage` 模式。
- 填写授权码后，Davflare `/api/egern/sync?module=dnshe-renew` **仅上传脱敏后的检查结果与统计数字（`total` / `renewed` / `skipped` / `failed` / `minDaysLeft`），绝不上传 API Key、API Secret 或授权码**。
- 本模块属于域名续期工具，默认不纳入「每日签到总览」（`checkin-hub`）。

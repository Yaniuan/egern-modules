# DNSHE 域名自动续期（`dnshe-renew`）

**免 MITM** 自动检查 DNSHE（Domain Hub v2.0）免费子域名到期时间，并在剩余天数达到阈值时自动发起续期；自动跳过永久有效域名（`never_expires`）与暂不可续期（返回 HTTP `422 renewal_not_yet_available`）的域名。

- **适用场景**：持有 DNSHE 免费子域名、希望定期自动检查与续期的用户。
- **使用前提**：拥有 DNSHE 账号并已在管理后台创建可用的 API 密钥（`API Key` 与 `API Secret`）。无需开启 MITM 或信任 HTTPS 证书。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 填入模块 URL 并启用：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/dnshe-renew/dnshe-renew.yaml
```

> 启用后会自动注册定时任务、虚拟状态/续期触发页（`http://dnshe-renew.egern/status` 与 `/renew`）及 7 尺寸桌面/锁屏小组件 **「DNSHE续期状态」**。

## 文件说明

- `dnshe-renew.yaml`：Egern 模块清单（免 MITM，声明 `CHECKIN_CRON`、`env_schema`、5 个脚本绑定与小组件）。
- `dnshe-renew.js`：API 调用、临期筛选与续期、随机窗口调度、脱敏 Davflare 同步、Web 状态页及 7 尺寸小组件脚本。

## DNSHE API 来源与凭据获取步骤

### 实际调用的接口（依据源码与公开资料核实）

- **接口地址**：`https://api005.dnshe.com/index.php?m=domain_hub&endpoint=subdomains`
- **认证方式**：DNSHE Domain Hub API v2.0 **仅支持 HTTP 请求头认证**（不支持通过 URL Query 或 Body 传递密钥）：
  - `X-API-Key: <API Key>`（公开资料常见前缀为 `cfsd_`）
  - `X-API-Secret: <API Secret>`
- **常用动作**：
  - 列表查询：`GET ...&endpoint=subdomains&action=list&page=1&per_page=200`
  - 发起续期：`POST ...&endpoint=subdomains&action=renew`（请求体 `{"subdomain_id": <id>}`）
- **速率限制**：公开资料记载默认限制为 **60 请求/分钟**（本模块每天默认仅检查 1 次，远低于限制）。

### 后台申请与获取路径

> 以下菜单路径整理自公开 DNSHE Domain Hub API v2.0 文档资料；若 DNSHE 面板改版，具体文字以实际后台界面为准。

1. 登录 **DNSHE 客户区（Client Area）**。
2. 进入 **「我的域名管理」** 或 **「免费域名」** 页面。
3. 在侧边栏或页面底部找到 **「API 管理」** 入口。
4. 点击 **「创建 API 密钥」**，生成一组 `API Key` 和 `API Secret`。
5. **立即妥善保存 `API Secret`**：公开资料提示 Secret 仅在创建时显示一次，若遗失需重新创建。
6. 若界面提供权限/IP 白名单选项，请确保允许 **子域名列表查询（list）** 与 **续期（renew）**；*(具体权限开关名称因后台版本而异，若无法核实请保留默认全功能或查看后台提示)*。

### 填写到模块的哪些配置项

- **方式 A（推荐，二选一）**：填入 `DNSHE_API_AUTH`，格式为 `API Key&API Secret`（也支持分号 `;` 分隔），例如：`cfsd_example_key&example_secret_value`。
- **方式 B（分开填写）**：分别填入 `DNSHE_API_KEY` 与 `DNSHE_API_SECRET`。
- **优先级**：若 `DNSHE_API_AUTH` 有效，脚本优先使用 `DNSHE_API_AUTH`；否则回退读取 `DNSHE_API_KEY` + `DNSHE_API_SECRET`。

> **`DNSHE_API_AUTH` 与 `DNSHE_SYNC_CODE` 的区别**（非常重要，切勿混填）：
>
> | 配置项 | 签发来源 | 用途 | 是否上传至 Davflare |
> | :--- | :--- | :--- | :--- |
> | `DNSHE_API_AUTH`（或 `DNSHE_API_KEY` / `DNSHE_API_SECRET`） | DNSHE 官方客户区「API 管理」 | 调用 DNSHE 接口查询与续期你的域名 | **绝不上传**（仅保留本机 Env） |
> | `DNSHE_SYNC_CODE` | 你自建的 Davflare `#/egern`「生成授权码」 | 将脱敏后的检查结果/统计/失败状态同步到多设备与总览 | 仅用于 HTTP 鉴权头，**不写入快照或页面** |

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron，配合随机时间窗口每天 `08:00–10:55` 轻检一次；关闭随机调度时请改为固定时间如 `0 9 * * *`。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 格式 / 可选值 | 脱敏示例与说明 |
| :--- | :--- | :--- | :--- | :--- |
| `DNSHE_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 每日自动检查续期开关（不影响手动触发）。 |
| `DNSHE_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 续期结果系统通知开关。 |
| `DNSHE_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 是否启用随机时间窗口执行。 |
| `DNSHE_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 例如 `08-11`，需与 `CHECKIN_CRON` 覆盖范围一致。 |
| `DNSHE_API_AUTH` | **是（或填下方两项）** | *(留空)* | `Key&Secret` 或 `Key;Secret` | 例：`cfsd_demo123&demo_secret_xyz`。仅本机保存。 |
| `DNSHE_API_KEY` | 条件必填 | *(留空)* | 字符串 | 例：`cfsd_demo123`，与 `DNSHE_API_SECRET` 配合使用。 |
| `DNSHE_API_SECRET` | 条件必填 | *(留空)* | 字符串 | 例：`demo_secret_xyz`，与 `DNSHE_API_KEY` 配合使用。 |
| `DNSHE_RENEW_DAYS` | 否 | `30` | 整数天数 | 例：`30`，到期前 30 天内触发续期。 |
| `DNSHE_DOMAIN_FILTER` | 否 | *(留空)* | 域名文本 | 例：`sub.example.com`；留空检查账号下全部子域名。 |
| `DNSHE_POLICY` | 否 | *(留空)* | Egern 策略组名 | 例：`DIRECT` 或代理策略名；留空使用默认策略。 |
| `DNSHE_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 例：`egc_demo_code_123`。留空仅本地使用。 |
| `DNSHE_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅在填写 `DNSHE_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`http-status`、`checkin`、`status`、`checkin-manual`、`notification-test`），无需也不要手动配置。

## 数据获取与触发条件（免 MITM）

- **无需 MITM、无需手动抓包**：本模块不声明任何 `mitm.hostnames`，凭据仅通过 `DNSHE_API_AUTH`（或 `DNSHE_API_KEY` + `DNSHE_API_SECRET`）配置。
- **虚拟控制页匹配规则**：`^http://dnshe-renew\.egern/(?:status|renew)(?:[/?#]|$)`（无需开启 HTTPS MITM）。
- **触发方式**：按 `CHECKIN_CRON`（搭配随机窗口 `DNSHE_RANDOM_SCHEDULE` / `DNSHE_RANDOM_WINDOW`）自动调用 `api005.dnshe.com` 查询与续期；也可通过手动脚本或访问 `http://dnshe-renew.egern/renew` 立即触发，打开 `status` 时若存在未同步快照会自动向 Davflare 补传。

## 执行方式与各入口区别

| 方式 | 入口 / 脚本名称 | 行为说明 |
| :--- | :--- | :--- |
| 自动定时 | `DNSHE · 每日检查续期` | 按 `CHECKIN_CRON` + 随机时间窗口执行；当日已有成功记录时自动跳过（若开启同步且未上传则自动补传）。 |
| 手动脚本 | `DNSHE · 立即检查续期` | 立即跳过窗口与缓存限制发起检查续期，并返回刷新后的小组件。 |
| Web 状态页 | `http://dnshe-renew.egern/status` | 只读查看当前数据状态、秒级数据日期、域名统计与最近结果；追加 `?format=json` 返回脱敏 JSON。 |
| Web 手动续期 | `http://dnshe-renew.egern/renew` | 立即触发一次检查续期并展示结果横幅（同样支持 `?format=json`）。 |
| 小组件 | **DNSHE续期状态** | 支持全部 7 种桌面/锁屏尺寸（零 `flex`），已配置同步时底栏显示 `Davflare` 徽标。 |
| 通知测试 | `DNSHE · 通知测试` | 仅验证 Egern 系统通知通道是否正常。 |

## 本地存储、Davflare 同步与总览关联

- **本地存储键（`ctx.storage`）**：`dnshe.last_result`、`dnshe.last_success`、`dnshe.last_stats`、`dnshe.daily_plan`、`dnshe.sync_status`、`dnshe.last_synced_sig`。
- **Davflare 同步**：
  - 端点：`/api/egern/sync?module=dnshe-renew`（需在 Davflare `#/egern` 创建授权码，允许 `*` 或包含 `dnshe-renew`）。
  - 上传内容：**仅脱敏后的检查结果（`lastSuccess` / `lastResult`）与统计数字（`total` / `renewed` / `skipped` / `failed` / `minDaysLeft`）**，并自动脱敏消息中的 API Key/Secret/授权码；`meta.hasAuth` 固定为 `false`。
  - **失败状态也会同步**：即使某次检查返回 `missing_auth` / `auth_expired` / `network_error`，也会上传脱敏 `lastResult`（保留上次 `lastSuccess` 不被覆盖），确保总览能实时识别异常状态。
  - **跨日自动补传**：打开 `http://dnshe-renew.egern/status` 或刷新小组件时，若本地存在尚未同步的成功或失败记录，会自动补传一次至 Davflare（`dnshe.last_synced_sig` 防重复上传）。
- **总览关联（`checkin-hub` 与 Davflare `#/egern`）**：
  - 已纳入 **「工具与自动化」** 分区（默认在 `CHECKIN_HUB_UTILITY_MODULES` 中，不需要额外配置）。
  - 展示域名数量、最短剩余天数、续期结果；**跨日不视为过期**，状态语义为 `正常` / `已续期` / `临期`（最短 ≤ 7 天）/ `失败` / `未配置` / `凭据失效` / `未运行`。

## 验证步骤（从安装到出现在总览）

1. 导入 `dnshe-renew.yaml` 后填入 `DNSHE_API_AUTH`（若需跨设备/总览汇总，再填入与 `checkin-hub` 相同的 `DNSHE_SYNC_CODE`）。
2. 在 Egern 代理开启状态下访问 `http://dnshe-renew.egern/renew`，确认返回 `域名统计` 与 `上次成功`（及秒级 `数据日期`）。
3. 打开 **Davflare Web**（`https://davflare.anixuan.org/#/egern`）并强制刷新页面，确认「工具与自动化」中 **DNSHE 续期** 变为 `正常`（或对应异常状态），且「已同步模块数据」列表中存在 `dnshe-renew`。
4. 更新并打开 **Egern 总览 Web**（`http://checkin-hub.egern/refresh`），确认「工具与自动化」分区出现 **DNSHE 续期** 卡片与域名摘要。

## 常见错误与排查

| 现象 | 可能原因 | 排查步骤 |
| :--- | :--- | :--- |
| 提示 `未配置 DNSHE_API_AUTH` | 未填写凭据，或 `DNSHE_API_AUTH` 缺少 `&` / `;` 分隔符 | 检查是否误把 `DNSHE_SYNC_CODE` 填进了 `DNSHE_API_AUTH`；或改用 `DNSHE_API_KEY` + `DNSHE_API_SECRET` 分开填写。 |
| `拉取域名列表失败（HTTP 401/403）` | API Key/Secret 错误、被吊销或权限不足 | 回 DNSHE 客户区「API 管理」核对或重新生成密钥，注意 Secret 仅创建时显示一次。 |
| `拉取域名列表异常` / 超时 | 当前网络无法直连 `api005.dnshe.com` | 在 `DNSHE_POLICY` 指定可正常访问该域名的策略组，或先用 `http://dnshe-renew.egern/renew?format=json` 查看报错。 |
| 域名未续期（计入 `跳过`） | 域名为永久有效、剩余天数 > `DNSHE_RENEW_DAYS`，或接口返回 `422 renewal_not_yet_available` | 属正常保护逻辑；如需查看具体天数可检查状态页 `最短X天`。 |
| 总览 Web 看不到 `DNSHE 续期` | 未执行过同步上传、授权码未包含 `dnshe-renew`、`CHECKIN_HUB_UTILITY_MODULES` 排除了它，或总览仍为旧缓存 | 先访问 `http://dnshe-renew.egern/renew` 触发上传 → 在 Davflare 核实出现 `dnshe-renew` → 再访问 `http://checkin-hub.egern/refresh` 强制刷新。 |

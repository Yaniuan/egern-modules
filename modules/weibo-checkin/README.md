# 微博超话签到

面向 **微博 App** 的超话每日自动签到 Egern 模块。开启 HTTPS MITM 后打开微博超话页面即可自动捕获 `gsid` 登录凭证及必要请求参数，按随机时间窗口分页拉取全部关注超话并批量完成签到。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/weibo-checkin/weibo-checkin.yaml
```

## 文件

- `weibo-checkin.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、虚拟触发页与桌面小组件）。
- `weibo-checkin.js`：`gsid` 参数捕获、超话列表分页拉取与批量签到、随机时间窗口调度、网页状态页与 7 尺寸状态小组件脚本。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块自动声明以下 MITM 域名：
   - `api.weibo.cn`
2. **启用模块并捕获登录态**：在 Egern VPN 运行期间打开微博 App 进入「超话」页，模块自动从 `api.weibo.cn` 请求中捕获 `gsid` 等参数（也可在模块 Env 填写 `WEIBO_GSID`）。
3. **查看状态与手动签到**：
   - 状态页：`https://api.weibo.cn/__egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即签到：`https://api.weibo.cn/__egern/checkin`（追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「微博超话签到状态」**（支持全部 7 种尺寸，零 `flex`）。
4. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的 `WEIBO_RANDOM_SCHEDULE` 与 `WEIBO_RANDOM_WINDOW`（`08-11`），每天在窗口内随机挑选时间点并附带 `0–14` 秒抖动执行一次；未到点或今日已签时毫秒级跳过。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 必填 | 默认值 | 格式 / 要求 | 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` | 否 | `*/5 8-10 * * *` | 标准 5 字段 Cron | 默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时改为固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `WEIBO_CAPTURE` | 否 | `true` | `true` / `false` | 是否自动抓取微博 `gsid` 等请求参数；关闭后保留已有凭据但不再更新。 |
| `WEIBO_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 首次抓取或 `gsid` 变化时的通知开关；关闭后静默保存。 |
| `WEIBO_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 每日自动签到开关（不影响手动触发）。 |
| `WEIBO_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 签到结果通知开关。 |
| `WEIBO_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 是否启用随机时间窗口调度。 |
| `WEIBO_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 随机执行时间窗口，需与 `CHECKIN_CRON` 覆盖时段一致。 |
| `WEIBO_GSID` | 条件必填 | *(留空)* | 含 `gsid=...` 的 URL 或纯 `gsid` | 备用微博 `gsid`（仅本机 Env）；自动抓包不可用时填写。 |
| `WEIBO_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，指定请求策略组；留空使用默认策略。 |
| `WEIBO_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填写 Davflare「Egern 同步」授权码以启用跨设备同步；留空仅本地使用。 |
| `WEIBO_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务地址；仅在填写 `WEIBO_SYNC_CODE` 后生效。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`capture-request`、`http-checkin`、`http-status`、`checkin`、`status`、`checkin-manual`、`notification-test`），无需也不要手动配置。

## 数据抓取规则与通知机制

- **触发页面与操作**：在 Egern VPN 与 MITM 运行期间，打开 **微博 App → 超话** 页面触发 `api.weibo.cn` 请求。
- **MITM 声明域名**：`api.weibo.cn`。
- **实际匹配规则（YAML 与脚本一致）**：
  - 请求抓包（`capture-request`）：`^https://api\.weibo\.cn/(?!__egern/)`（自动排除 `/__egern/` 虚拟页）。
- **提取字段与用途**：从请求 URL 查询串按 `KEEP_PARAMS` 白名单提取 `gsid` 及客户端参数并保存至 `weibo.params`，用于分页拉取关注超话列表并批量签到。
- **统一抓取与通知行为**：
  - **每次访问都会重新抓取并比对**，不会因为本地已有缓存而跳过。
  - **参与变化比对的关键字段**：`gsid`（忽略易变参数 `s`、`from`、`wm`、`c`、`ua` 等以及时间戳，但仍会静默合并更新客户端参数）。
  - 首次捕获 `gsid` → 弹窗「微博超话登录态抓取完成」；`gsid` 未变 → **静默不弹窗**；`gsid` 变化 → 更新存储并弹窗「微博超话登录态已更新」；缺失 `gsid` → 忽略，不覆盖已有有效数据、不误报。
  - 同一页面短时间并发触发多次匹配请求时，内置 2 秒 `WeakMap` 去重守卫，最多弹窗 1 次。

## 凭据来源与备用获取

- **自动捕获（推荐）**：开启 Egern MITM（已声明 `api.weibo.cn`）后，在 VPN 开启状态下打开微博 App 并进入 **「超话」** 页面，模块自动从请求参数中捕获 `gsid` 等必要字段。
- **手动获取（备用）**：若无法自动捕获，可从抓包工具过滤 `api.weibo.cn` 请求 URL 中的 `gsid` 参数（或完整含 `gsid=...` 的查询串），填入 `WEIBO_GSID`（例：`gsid_demo_value`）。
- **区别提醒**：`WEIBO_GSID` 是微博客户端登录凭证；`WEIBO_SYNC_CODE` 是 Davflare `#/egern` 授权码。

## 本地存储、总览关联与验证

- **本地存储键**：`weibo.params`、`weibo.auth_updated_at`、`weibo.last_result`、`weibo.last_success`、`weibo.last_stats`、`weibo.daily_plan`、`weibo.capture_notice_state`、`weibo.sync_status`、`weibo.last_synced_sig`。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区与 Davflare `#/egern` 总览；展示已签超话比例与状态。
- **验证步骤**：访问 `https://api.weibo.cn/__egern/checkin` → 查看超话签到统计与秒级 `数据日期` → 如已填 `WEIBO_SYNC_CODE`，在 Davflare `#/egern` 确认 `weibo-checkin` 后刷新 `http://checkin-hub.egern/refresh`。

## 常见错误与排查

- **提示未捕获或登录失效**：确认已进入微博 App「超话」页（触发 `api.weibo.cn` 请求）且 Egern MITM 已生效；若 `gsid` 过期重新打开一次超话页即可。
- **部分超话未签成功**：微博客户端接口对频繁请求可能触发风控，属正常平台限制；次日或稍后可手动 `/checkin?force=1` 补签。
- **总览未显示**：确认授权码允许 `weibo-checkin`（或 `*`）且已至少执行过一次签到上传。

## 跨设备同步与安全说明

- 留空 `WEIBO_SYNC_CODE`（或授权码未通过）时保持纯本地 `ctx.storage` 模式。
- 填写授权码后，模块会将签到结果、超话统计与捕获的 `weiboParams` 同步至你自建的 Davflare `/api/egern/sync?module=weibo-checkin`，供多设备复用；刷新失败不会覆盖最后一次成功结果。
- 小组件、HTML/JSON 状态页与通知中**绝不**展示 `gsid` 或授权码。
- `schedule` 与 `__egern/*` 虚拟页均依赖 Egern VPN 与 MITM 处于运行状态。

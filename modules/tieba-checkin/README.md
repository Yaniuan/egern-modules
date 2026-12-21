# 百度贴吧签到

面向 **百度贴吧** 的每日自动签到 Egern 模块。开启 HTTPS MITM 后访问贴吧页面即可自动捕获 `BDUSS` 登录态，内置纯 JS MD5 客户端签名，按随机时间窗口自动批量签到全部关注贴吧。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/tieba-checkin/tieba-checkin.yaml
```

## 文件

- `tieba-checkin.yaml`：Egern 模块配置（声明 MITM 域名、`CHECKIN_CRON`、`env_schema`、虚拟触发页与桌面小组件）。
- `tieba-checkin.js`：`BDUSS` 捕获、纯 JS MD5 签名、关注贴吧批量签到、随机时间窗口调度、网页状态页与 7 尺寸状态小组件脚本。

## 使用步骤

1. **开启 MITM 并信任证书**：在 Egern 中开启 HTTPS 解密并信任根证书。模块自动声明以下 MITM 域名：
   - `tieba.baidu.com`
2. **启用模块并捕获登录态**：在 Egern VPN 运行期间打开百度贴吧 App 或网页版，模块会自动从请求 Cookie 中捕获 `BDUSS`（也可在模块 Env 手动填写 `TIEBA_BDUSS`）。
3. **查看状态与手动签到**：
   - 状态页：`https://tieba.baidu.com/__egern/status`（追加 `?format=json` 返回脱敏 JSON，含秒级 `数据日期`）
   - 立即签到：`https://tieba.baidu.com/__egern/checkin`（追加 `?force=1` 可强刷跳过当日缓存）
   - 桌面 / 锁屏小组件：添加 Egern 小组件并选择 **「贴吧签到状态」**（支持全部 7 种尺寸，零 `flex`）。
4. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`，配合默认开启的 `TIEBA_RANDOM_SCHEDULE` 与 `TIEBA_RANDOM_WINDOW`（`08-11`），每天在窗口内随机挑选时间点并附带 `0–14` 秒抖动执行一次；未到点或今日已签时毫秒级跳过。

## 配置参数说明

### 模块参数（`compat_arguments`）

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `CHECKIN_CRON` | `*/5 8-10 * * *` | 标准 5 字段 Cron，默认每天 `08:00–10:55` 每 5 分钟轻检一次；关闭随机调度时改为固定时间执行。 |

### 环境变量（`env_schema`）

| 参数名 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :--- | :--- | :--- |
| `TIEBA_CAPTURE` | `true` | `true` / `false` | 是否自动抓取贴吧 `BDUSS`。 |
| `TIEBA_CAPTURE_NOTIFY` | `true` | `true` / `false` | 抓取状态通知开关。 |
| `TIEBA_CHECKIN_ENABLED` | `true` | `true` / `false` | 每日自动签到开关（不影响手动触发）。 |
| `TIEBA_CHECKIN_NOTIFY` | `true` | `true` / `false` | 签到结果通知开关。 |
| `TIEBA_RANDOM_SCHEDULE` | `true` | `true` / `false` | 是否启用随机时间窗口调度。 |
| `TIEBA_RANDOM_WINDOW` | `08-11` | `开始-结束`（UTC+8 小时） | 随机执行时间窗口，需与 `CHECKIN_CRON` 覆盖时段一致。 |
| `TIEBA_BDUSS` | *(留空)* | `BDUSS` 值或完整 Cookie | 备用贴吧 `BDUSS`（仅本机 Env）。 |
| `TIEBA_POLICY` | *(留空)* | Egern 策略组名 | 可选，指定请求策略组；留空使用默认策略。 |
| `TIEBA_SYNC_CODE` | *(留空)* | Davflare 授权码 | 可选，填写 Davflare「Egern 同步」授权码以启用跨设备同步；留空仅本地使用。 |
| `TIEBA_SYNC_URL` | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | Davflare 同步服务地址；仅在填写 `TIEBA_SYNC_CODE` 后生效。 |

## 凭据来源与备用获取

- **自动捕获（推荐）**：开启 Egern MITM（已声明 `tieba.baidu.com`）后，在 VPN 开启状态下打开百度贴吧 App 或访问 `https://tieba.baidu.com` 并登录，模块自动捕获 `BDUSS`。
- **手动获取（备用）**：电脑浏览器登录 `https://tieba.baidu.com` → F12 → Application/存储 → Cookies → `https://tieba.baidu.com`（或 `.baidu.com`），复制 `BDUSS` 的值（或整段 Cookie）填入 `TIEBA_BDUSS`（例：`demo_bduss_value`）。
- **区别提醒**：`TIEBA_BDUSS` 是百度账号登录态；`TIEBA_SYNC_CODE` 是 Davflare `#/egern` 授权码。

## 本地存储、总览关联与验证

- **本地存储键**：`tieba.bduss`、`tieba.auth_updated_at`、`tieba.last_success`、`tieba.last_result`、`tieba.last_stats`、`tieba.daily_plan`。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区与 Davflare `#/egern` 总览；展示已完成贴吧进度（如 `5/5吧`）。
- **验证步骤**：访问 `https://tieba.baidu.com/__egern/checkin` → 查看签到吧数与秒级 `数据日期` → 如已填 `TIEBA_SYNC_CODE`，在 Davflare `#/egern` 确认 `tieba-checkin` 后刷新 `http://checkin-hub.egern/refresh`。

## 常见错误与排查

- **`BDUSS` 失效 / 提示未登录**：在 Egern MITM 开启下重新打开贴吧 App/网页刷新捕获，或更新 `TIEBA_BDUSS`。
- **部分吧返回 `160002`**：表示该贴吧今日已签到，脚本会正常计入 `already`（已签）。
- **总览未显示**：确认授权码允许 `tieba-checkin`（或 `*`）且已至少执行过一次签到上传。

## 跨设备同步与安全说明

- 留空 `TIEBA_SYNC_CODE`（或授权码未通过）时保持纯本地 `ctx.storage` 模式。
- 填写授权码后，模块会将签到结果、统计摘要与捕获的 `BDUSS` 同步至你自建的 Davflare `/api/egern/sync?module=tieba-checkin`，供多设备复用；刷新失败不会覆盖最后一次成功结果。
- 小组件、HTML/JSON 状态页与通知中**绝不**展示 `BDUSS` 或授权码。
- `schedule` 与 `__egern/*` 虚拟页均依赖 Egern VPN 与 MITM 处于运行状态。

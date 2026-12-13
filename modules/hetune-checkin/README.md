# 河图每日签到

> 本模块已从独立仓库 `Yaniuan/hetune-egern-checkin` 迁移至 [egern-modules](https://github.com/Yaniuan/egern-modules) 作为独立模块维护，并修复了 Egern 运行时 HTTP 状态校验、MITM 原始请求/响应体透传与 `refresh_token` 自动续签等关键问题。

这个模块面向 `hetune.top` 会员中心的每日自动签到。它会在 Egern 的 HTTPS MITM 流量中安全捕获河图的 Cookie、Bearer 访问令牌、刷新令牌及过期时间，并在每日定时任务触发时自动完成续签与签到请求：

```text
POST https://hetune.top/api/v1/hetu/member/checkin
```

## 安装

在 Egern 中添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hetune-checkin/hetune-checkin.yaml
```

## 文件

- `hetune-checkin.yaml`：Egern 模块配置（含 MITM 域名、`env_schema`、定时任务与手动诊断脚本）。
- `hetune-checkin.js`：登录态捕获、令牌自动刷新、每日自动签到与状态诊断脚本。

## 使用步骤

> **关于 Egern 运行机制**：模块内声明的 `scriptings` 会直接合入后台运行（不显示在「工具 → 脚本」中）；模块 `widgets` 点击后会跳转到绑定的 URL。因此本模块在 `hetune.top` 下内置了本地拦截触发页，支持 **浏览器一键签到 / 查状态**、**桌面小组件点击触发** 与 **每日 Cron 自动签到** 三种方式。

1. **开启 MITM**：确认 Egern 已开启 MITM 并已在 iOS 系统中信任证书（模块会自动声明 `hetune.top`）。
2. **启用模块**：在 Egern 导入并启用「河图每日签到」。
3. **捕获登录态**：在 Egern VPN 与 MITM 生效期间打开 `hetune.top` 并登录一次（或访问会员页触发 `/api/v1/auth/refresh`）。
   - 如果此前已登录网页且暂时没有触发刷新接口，可在浏览器开发工具查看 `localStorage.refresh_token`，手动填入模块环境变量 `HETUNE_REFRESH_TOKEN` 作为兜底。
4. **查看状态与一键立即签到**：
   - **方式 A（浏览器 / 快捷指令直达，推荐）**：在开启 Egern VPN 与 MITM 时，Safari 直接访问：
     - 查看登录态与最近签到结果：`https://hetune.top/__egern/status`（加 `?format=json` 可返回 JSON 供快捷指令调用）
     - 一键触发立即签到：`https://hetune.top/__egern/checkin`（加 `?format=json` 可返回 JSON）
   - **方式 B（桌面小组件）**：在桌面添加 Egern 小组件并选择 **「河图签到状态」**，可直接在桌面查看登录态与最近一次结果；**点击该桌面小组件** 会自动打开 `https://hetune.top/__egern/checkin` 执行一次即时签到。
5. **每日自动执行**：默认每天 `08:00` 按设备本地时间通过 `schedule` 自动签到。需修改时间时，在模块配置中调整 `CHECKIN_CRON`（标准 5 字段 Cron，例如 `30 9 * * *`）。

> **重要前提**：Egern 的 `schedule` 定时脚本与 `__egern/*` 本地触发页都依赖 **Egern VPN 与 MITM 处于运行状态**。若设备在设定时间点关闭了 Egern，系统不会在后台触发定时签到；可以在开启 Egern 后用 Safari 打开 `https://hetune.top/__egern/checkin` 或点击桌面小组件补签。

## 模块环境变量说明（`env_schema`）

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `HETUNE_CAPTURE` | `true` | 访问河图时自动捕获 Cookie 和登录令牌；关闭后保留已保存凭据但不再更新。 |
| `HETUNE_CAPTURE_NOTIFY` | `true` | 捕获到登录态变化时弹出系统通知。 |
| `HETUNE_CHECKIN_ENABLED` | `true` | 控制每日 `schedule` 定时任务是否执行（不影响手动运行「河图 · 立即签到」）。 |
| `HETUNE_CHECKIN_NOTIFY` | `true` | 每日定时签到成功或失败时弹出通知。 |
| `HETUNE_REFRESH_TOKEN` | *(留空)* | 可选备用 `refresh_token`，仅保存在本机模块 Env；本地未通过 MITM 捕获到刷新令牌时自动使用该值续签。 |
| `HETUNE_POLICY` | *(留空)* | 可选，指定请求 `hetune.top` 所用的 Egern 策略组名称；留空则使用默认策略。 |

## 自动续签与容错机制

- **令牌过期自动刷新**：每次签到前若发现 `access_token` 缺失或距离 `expires_in` 过期不足 60 秒，或者签到返回 `401` / `403` / 业务码 `401`，会自动调用 `POST /api/v1/auth/refresh` 换取新令牌并同步轮换保存 `access_token`、`refresh_token` 与 `Set-Cookie`，随后重放签到请求。
- **响应格式与瞬时错误重试**：按河图前端协议校验 HTTP 2xx 与业务返回码 `code === 0`，网络瞬时异常或 5xx/429 时自动重试一次；若今日已签到，明确识别为「今日已签到，无需重复领取」。
- **无损 MITM 透传**：读取请求/响应原文后原样放行，不破坏网页正常的登录与刷新响应结构。

## 排查

- **之前老版本提示错误或一直没签到**：旧版脚本使用了 Egern `ctx.http` 未保证提供的 `response.ok` 字段，导致 HTTP 200 也会误判失败。请在 Egern 中更新/重新导入本模块（脚本 URL 已带 `?v=20261214-4`），然后在 Safari 打开 `https://hetune.top/__egern/status` 或 `https://hetune.top/__egern/checkin` 验证。
- **提示「未捕获到河图登录态」**：确认 Egern VPN 与 MITM 开关均已打开且已信任证书，并在浏览器中访问 `hetune.top` 重新登录一次，或填入 `HETUNE_REFRESH_TOKEN`。
- **日志/截图安全**：分享截图或排查日志前请勿包含 Cookie、`access_token` 或 `refresh_token`。

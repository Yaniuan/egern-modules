# 淘宝红包每日签到

面向 **淘宝 App 红包签到** 的每日自动签到 Egern 模块。开启 Egern HTTPS MITM 后，在淘宝打开「红包签到」页面一次，即可自动捕获 `acs.m.taobao.com` / `h5api.m.taobao.com` 的完整会话 Cookie，随后通过 **纯 JS H5 MTOP MD5 签名** 按每日 Cron 自动调用 `mtop.taobao.irises.hbqd.majorpage/1.0/` 完成自动签到与元宝/现金/红包状态查询：

```text
GET https://h5api.m.taobao.com/h5/mtop.taobao.irises.hbqd.majorpage/1.0/?jsv=2.7.2&appKey=12574478&t=<ms>&sign=<md5>&api=mtop.taobao.irises.hbqd.majorpage&v=1.0&type=originaljson&dataType=json&data=<json>
```

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/taobao-hbqd-checkin/taobao-hbqd-checkin.yaml
```

## 文件

- `taobao-hbqd-checkin.yaml`：Egern 模块配置（声明 `acs.m.taobao.com` 与 `h5api.m.taobao.com` MITM 域名、`env_schema`、Cron 定时任务、虚拟触发页与桌面小组件）。
- `taobao-hbqd-checkin.js`：纯 JS RFC 1321 MD5 实现、H5 MTOP 签名、Cookie 与页面参数捕获、`_m_h5_tk` 自动续签、每日自动签到、浏览器控制页与状态小组件脚本。

## 使用步骤

> **关于 Egern 运行机制**：模块声明的 `scriptings` 会直接合入后台运行（不会显示在「工具 → 脚本」列表中）；桌面小组件仅用于展示状态（点击小组件默认跳转到 Egern App）。如需手动补签或查看详细状态，可使用下方提供的 `__egern/*` 网页触发地址。

1. **开启 MITM 并信任证书**：确认 Egern 已开启 HTTPS 解密（MITM），且已在 iOS「设置 → 通用 → 关于本机 → 证书信任设置」中启用 Egern 根证书。模块会自动添加 `acs.m.taobao.com` 与 `h5api.m.taobao.com` 到 MITM 主机列表。
2. **启用模块**：在 Egern 中导入并启用「淘宝红包每日签到」。
3. **捕获完整登录态 Cookie**：
   - 在 Egern VPN 与 MITM 运行期间，打开 **淘宝 App → 红包签到** 页面。
   - 模块会从 `mtop.taobao.irises.hbqd.*` 请求中合并保存完整 Cookie（支持 HTTP/2 多段 `Cookie` 头与响应 `Set-Cookie`），并记录 `pageType`、`spmb` 页面参数。
   - 当同时捕获到 `cookie2` 与任一辅助会话 Cookie（`sgcookie` / `unb` / `cookie17` / `skt`）时，通知提示「抓取完成」。
4. **查看状态与一键立即签到**：
   - **方式 A（Safari / 快捷指令直达，推荐）**：在开启 Egern VPN 与 MITM 时，访问以下内置本地触发地址：
     - 查看登录态、签到进度、账户余额与最近结果：`https://h5api.m.taobao.com/__egern/status`（追加 `?format=json` 返回 JSON）
     - 一键触发立即签到：`https://h5api.m.taobao.com/__egern/checkin`（追加 `?format=json` 返回 JSON）
   - **方式 B（桌面 / 锁屏小组件，仅展示状态）**：在 iOS 桌面或锁屏添加 Egern 小组件并选择 **「淘宝红包签到状态」**，可查看今日是否已签、凭证完整度、签到进度与元宝/现金/红包余额。
5. **每日随机时间自动执行**：默认 `CHECKIN_CRON` 为 `*/5 8-10 * * *`（`08:00–10:55` 每 5 分钟轻检一次），配合默认开启的 `TAOBAO_RANDOM_SCHEDULE`，脚本每天会在 `TAOBAO_RANDOM_WINDOW`（默认 `08-11`，即 `08:00–10:59`）内随机挑选一个目标时间点并附带 `0–14` 秒随机抖动后执行一次签到；未到点或今日已签时毫秒级跳过，不发网络请求。如需改为固定时间，可将 `TAOBAO_RANDOM_SCHEDULE` 设为 `false` 并调整 `CHECKIN_CRON`（如 `30 8 * * *`）。

> **重要前提**：Egern 的 `schedule` 定时脚本与 `__egern/*` 虚拟控制页均依赖 **Egern VPN 与 MITM 处于运行状态**。

## 模块环境变量说明（`env_schema`）

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `TAOBAO_CAPTURE` | `true` | 访问 `mtop.taobao.irises.hbqd.*` 时自动捕获完整 Cookie（含多段 HTTP/2 Cookie）与页面参数；关闭后保留已保存凭据但不再覆盖更新。 |
| `TAOBAO_CAPTURE_NOTIFY` | `true` | 登录态抓取完成或状态变化时发送系统通知。 |
| `TAOBAO_CHECKIN_ENABLED` | `true` | 控制每日 `schedule` 自动任务是否执行（不影响手动访问 `/__egern/checkin`）。 |
| `TAOBAO_COIN_ENABLED` | `true` | 红包签到成功后自动调用 `mtop.taobao.pc.growth.taocoin.pcSign4Sync`（POST）与 `mtop.coingame.town.index.get.pc`（GET）完成淘金币签到与余额查询；遇风控或异常自动降级跳过，不影响红包签到结果。 |
| `TAOBAO_COIN_TASKS_ENABLED` | `true` | 淘金币签到成功后，自动尝试执行逛商品、浏览跳转及领奖等 H5 日常任务（带步数/时间上限，遇风控自动降级跳过，不影响红包签到与淘金币签到）。 |
| `TAOBAO_CHECKIN_NOTIFY` | `true` | 每日自动签到成功、已签或异常时发送系统通知。 |
| `TAOBAO_RANDOM_SCHEDULE` | `true` | 开启后每天在时间窗口内随机选点执行一次签到（附带 `0–14` 秒微抖动），已签或未到点毫秒级跳过；关闭后按 `CHECKIN_CRON` 每次直接执行。 |
| `TAOBAO_RANDOM_WINDOW` | `08-11` | 随机时间窗口（UTC+8 小时范围 `开始-结束`，如 `08-11` 表示 `08:00–10:59`）；修改后请同步确保 `CHECKIN_CRON` 覆盖该时段。 |
| `TAOBAO_COOKIE` | *(留空)* | 可选备用完整 Cookie 字符串；仅保存在本机模块 Env，在未通过 MITM 捕获到 Cookie 时作兜底覆盖。 |
| `TAOBAO_POLICY` | *(留空)* | 可选，指定请求 `h5api.m.taobao.com` 使用的 Egern 策略组名称；留空使用默认策略。 |
| `TAOBAO_SYNC_CODE` | *(留空)* | 可选，填写在 Davflare「Egern 同步」页面生成的授权码以启用跨设备同步；留空时仅在本机使用，不连接 Davflare。 |
| `TAOBAO_SYNC_URL` | `https://davflare.anixuan.org` | 可选，Davflare 同步服务基础地址；仅在填写 `TAOBAO_SYNC_CODE` 后生效。 |

### 可选：多设备授权同步（Davflare）

如需在多台设备间同步捕获的登录态、页面参数及每日签到结果（手机抓取后电脑可直接复用缓存，次日也可使用同步的登录态刷新）：

1. 登录自建 Davflare 管理后台，打开左侧 **「Egern 同步」**（`#/egern`）页面，点击 **「生成授权码」**。
2. 在手机和电脑的 Egern 模块 Env 中填写相同的 `TAOBAO_SYNC_CODE`（`TAOBAO_SYNC_URL` 默认已指向 `https://davflare.anixuan.org`）。
3. **未填写授权码**（或授权码已停用/吊销/过期）时，模块自动保持纯本机 `ctx.storage` 模式正常运行。

授权码仅在验证通过后允许读写对应模块范围的 `/api/egern/sync` 数据；刷新失败时不会覆盖本地或远端最后一次成功结果。授权码本身绝不会写入同步数据或展示页面。

## 协议与限制说明

- **为什么走 H5 MTOP 而不是原生 `acs.m.taobao.com`**：
  - 淘宝原生 App 请求 `acs.m.taobao.com/gw/mtop.taobao.irises.hbqd.majorpage/1.0/` 时携带客户端 SecurityGuard 签名头（`x-sign`、`x-mini-wua`、`x-sgext`、`x-umt`），无法在纯 JS 环境中复现。
  - 实测验证 `https://h5api.m.taobao.com/h5/mtop.taobao.irises.hbqd.majorpage/1.0/` 可接受标准 H5 MTOP MD5 签名（`appKey=12574478`，`jsv=2.7.2`）并复用从 `acs.m.taobao.com` 捕获的完整 Cookie Jar，自动完成 `autoSign: true` 签到并返回 `signTask` 与 `yuanbaoAccount`。
- **自动获取/刷新 `_m_h5_tk`**：
  - 首次请求若无 `_m_h5_tk` 或令牌过期（`FAIL_SYS_TOKEN_EMPTY` / `FAIL_SYS_TOKEN_EXOIRED` / `FAIL_SYS_TOKEN_EXPIRED`），脚本会自动合并响应中的 `Set-Cookie: _m_h5_tk=...` 并立即重算签名重试一次，同时持久化到本地存储。
- **已知限制**：
  1. **必须保留完整 Cookie Jar**：实测仅传 `cookie2` 会返回 `FAIL_SYS_SESSION_EXPIRED::Session过期`，因此脚本会合并保存全部 Cookie，并以 `cookie2` + 至少一个辅助会话字段（`sgcookie` / `unb` / `cookie17` / `skt`）作为完整捕获标准。
  2. **部分子接口受 H5 入口限制**：例如 `mtop.taobao.irises.hbqd.major.hongbao.query` 在 H5 入口会返回 `FAIL_SYS_UNAUTHORIZED_ENTRANCE`，本模块仅依赖已验证可用的 `mtop.taobao.irises.hbqd.majorpage/1.0/`。
  3. **会话过期与风控**：若接口返回 `FAIL_SYS_SESSION_EXPIRED` 或风控错误（如 `RGV587_ERROR` / `FAIL_SYS_USER_VALIDATE`），脚本会明确记录对应状态并提醒重新打开淘宝 App「红包签到」页刷新 Cookie 或完成验证。
  4. **淘金币接口集成与降级**：默认开启 `TAOBAO_COIN_ENABLED`，在红包签到成功后自动调用 `pcSign4Sync` 与 `town.index.get.pc` 记录金币余额（`coinAmount` / `coinSaving` / `coinSignDesc`）；如淘金币接口因缺乏霸下参数触发风控，仅记录降级状态，不影响红包签到成功状态。

## 排查与安全提示

- **提示「抓取进行中（尚未凑齐完整会话字段）」**：请确保完整加载淘宝「红包签到」页面（触发 `majorpage` 请求）并确认 Egern 已开启 `acs.m.taobao.com` MITM 解密。
- **分享截图 / 反馈问题前**：请勿公开包含完整 Cookie、`_m_h5_tk` 或原始 `.har` 抓包文件；验证完成后建议及时删除本地导出的 `.har` 样本。

## 本地存储、总览关联与验证

- **本地存储键**：`taobao.hbqd.cookies`、`taobao.hbqd.cookies_updated_at`、`taobao.hbqd.last_success`、`taobao.hbqd.last_result`、`taobao.hbqd.last_stats`、`taobao.hbqd.daily_plan`。
- **凭据与同步区别**：`TAOBAO_COOKIE` 为淘宝登录 Cookie；`TAOBAO_SYNC_CODE` 为 Davflare `#/egern` 授权码。
- **总览关联**：已默认纳入 `checkin-hub` **「每日签到」** 分区与 Davflare `#/egern` 总览；展示元宝余额/折算金额与凭据有效性。
- **验证步骤**：访问 `https://h5api.m.taobao.com/__egern/checkin` → 查看红包签到与元宝余额及秒级 `数据日期` → 如填了 `TAOBAO_SYNC_CODE`，在 Davflare `#/egern` 确认 `taobao-hbqd-checkin` 后刷新 `http://checkin-hub.egern/refresh`。
- **关于淘金币日常任务开关**：代码当前已内置 `TAOBAO_COIN_TASKS_ENABLED`（默认 `true`），会按步数与耗时上限尽力尝试 H5 淘金币任务并在遇风控/缺少验证参数时自动降级；如需关闭仅保留红包与淘金币签到，可将其设为 `false`。

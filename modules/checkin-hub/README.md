# 每日签到总览

将本仓库全部每日签到模块（**河图、华住会、京东、拼多多、淘宝红包、B站、贴吧、V2EX、微博超话、天翼云盘、网易云音乐**）的今日签到状态、凭据有效性（`有效` / `已失效` / `未捕获`）、计划执行时间与核心余额/积分摘要汇总到同一个桌面/锁屏小组件中。

> **仅需导入即可使用**：本模块无需 MITM、无需填写任何环境变量即可在本地汇总已启用的签到模块状态。导入后在 iOS 桌面或锁屏添加 Egern 小组件并选择 **「每日签到总览」** 即可。

- **无需 MITM**：只读汇总各签到模块已保存的状态字段，不发起任何上游签到平台请求。
- **双模式兼容**：
  - **纯本地模式**（默认）：留空 `CHECKIN_HUB_SYNC_CODE` 时仅读取本机 `ctx.storage`（0 网络请求）。
  - **跨设备汇总模式**：填入在 Davflare「Egern 同步」（`#/egern`）生成的授权码后，并发从 `/api/egern/sync?module=<slug>` 拉取各模块最新状态，手机与电脑均可展示同一份 11 合 1 汇总。
- **自适应 `refreshAfter`**：全部签到完成后当日不再刷新（次日 UTC+8 `00:05` 自动恢复待签）；未全签时按窗口节奏刷新。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/checkin-hub/checkin-hub.yaml
```

## 环境变量说明（`env_schema`）

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `CHECKIN_HUB_MODULES` | `hetune-checkin,huazhu-checkin,jd-checkin,pdd-checkin,taobao-hbqd-checkin,bili-checkin,tieba-checkin,v2ex-checkin,weibo-checkin,cloud189-checkin,netease-checkin` | 英文逗号分隔的汇总模块 ID 列表。 |
| `CHECKIN_HUB_TITLE` | `每日签到总览` | 自定义小组件顶部标题。 |
| `CHECKIN_HUB_SYNC_CODE` | *(留空)* | 可选，填写 Davflare「Egern 同步」授权码以启用跨设备汇总；留空仅读本机存储。 |
| `CHECKIN_HUB_SYNC_URL` | `https://davflare.anixuan.org` | 可选，Davflare 服务基础地址；仅在填写授权码后生效。 |
| `CHECKIN_HUB_RANDOM_WINDOW` | `08-11` | 未全签时的自适应刷新参考窗口（UTC+8）。 |

## Web 状态页（无需 MITM）

启用模块后，在 Egern 代理环境中可直接访问：

- 状态页：`http://checkin-hub.egern/status`（支持 `?format=json` 输出脱敏 JSON）
- 强制刷新云端缓存：`http://checkin-hub.egern/refresh`

页面展示全部 11 个签到模块的汇总进度、凭据状态（`凭据有效` / `凭据失效` / `未捕获`，与 24 点跨日解耦）、秒级数据日期（`YYYY-MM-DD HH:mm:ss`）、数据来源（本机 / Davflare）及同步状态，并提供各模块状态页与签到/重抓快捷入口。

## 安全说明

- 本模块仅读取并展示脱敏状态与统计信息，**绝不**在本地缓存、小组件或日志中写入/展示任何 Cookie、Token 或授权码。

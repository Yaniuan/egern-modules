# 综合任务总览（`checkin-hub`）

分区汇总本仓库全部 **11 个每日签到模块** 与 **3 个工具与自动化模块** 的运行状态与核心摘要，签到统计与工具任务统计相互独立、互不干扰：

- **每日签到分区**（11 个）：河图、华住会、京东、拼多多、淘宝红包、B站、贴吧、V2EX、微博超话、天翼云盘、网易云音乐。沿用每日签到判定、计划时间与凭据有效性（`有效` / `已失效` / `未捕获`，与 24 点跨日解耦）。
- **工具与自动化分区**（3 个）：
  - **DNSHE 续期**（`dnshe-renew`）：展示域名数量、最短剩余天数与续期结果；按业务语义展示 `正常` / `已续期` / `临期`（最短 ≤ 7 天）/ `失败` / `未配置` / `凭据失效` / `未运行`。
  - **雷神暂停**（`leigod-pause`）：展示最近暂停状态与时间；跨日不视为过期，状态为 `已暂停` / `待确认` / `失败` / `未配置` / `凭据失效` / `未运行`。
  - **萤石抓拍**（`ezviz-capture`）：展示设备序列号与最近抓拍时间；跨日不视为过期，状态为 `已抓拍` / `离线` / `失败` / `未配置` / `凭据失效` / `未运行`。

> **仅展示已接入模块**：
> - **跨设备汇总模式**（已填 `CHECKIN_HUB_SYNC_CODE`）：总览的「每日签到」与「工具与自动化」两个分区均**仅展示已在 Davflare 中有同步记录（已接入）的模块**；未接入（返回 `404` / `403`）的模块不会列出，避免未导入 Egern 使用的仓库模块占用视图。
> - **纯本地模式**（留空 `CHECKIN_HUB_SYNC_CODE`）：仅读取本机 `ctx.storage`（0 网络请求），且仅展示本机已有凭据或运行/计划数据的模块。
>
> 本模块无需 MITM，导入后在 iOS 桌面或锁屏添加 Egern 小组件并选择 **「综合任务总览」** 即可。

- **双模式兼容**：
  - **纯本地模式**（默认）：留空 `CHECKIN_HUB_SYNC_CODE` 时仅读取本机 `ctx.storage`（0 网络请求）。
  - **跨设备汇总模式**：填入在 Davflare「Egern 同步」（`#/egern`）生成的授权码后，并发从 `/api/egern/sync?module=<slug>` 拉取各模块脱敏状态并缓存复用。
- **自适应 `refreshAfter`**：全部签到完成后当日不再刷新（次日 UTC+8 `00:05` 自动恢复待签）；未全签时按窗口节奏刷新。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/checkin-hub/checkin-hub.yaml
```

## 环境变量说明（`env_schema`）

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `CHECKIN_HUB_MODULES` | `hetune-checkin,huazhu-checkin,jd-checkin,pdd-checkin,taobao-hbqd-checkin,bili-checkin,tieba-checkin,v2ex-checkin,weibo-checkin,cloud189-checkin,netease-checkin` | 英文逗号分隔的每日签到模块候选 ID 列表；仅展示已接入 Davflare（或纯本地有数据）的模块。 |
| `CHECKIN_HUB_UTILITY_MODULES` | `dnshe-renew,leigod-pause,ezviz-capture` | 英文逗号分隔的工具与自动化模块候选 ID 列表；仅展示已接入 Davflare（或纯本地有数据）的模块，填 `none` 可隐藏该分区。 |
| `CHECKIN_HUB_TITLE` | `综合任务总览` | 自定义小组件顶部标题。 |
| `CHECKIN_HUB_SYNC_CODE` | *(留空)* | 可选，填写 Davflare「Egern 同步」授权码以启用跨设备汇总；留空仅读本机存储。 |
| `CHECKIN_HUB_SYNC_URL` | `https://davflare.anixuan.org` | 可选，Davflare 服务基础地址；仅在填写授权码后生效。 |
| `CHECKIN_HUB_RANDOM_WINDOW` | `08-11` | 未全签时的自适应刷新参考窗口（UTC+8）。 |

## 小组件尺寸适配

- **Medium / Large / ExtraLarge**：分区展示「每日签到」与「工具与自动化」两个卡片区及各自独立角标。
- **Small**：展示签到列表与底部一行紧凑「工具」状态汇总。
- **锁屏 Rectangular**：有工具任务时展示前 3 个签到模块 + 1 行「工具任务」汇总；无已接入工具模块或禁用工具分区时展示前 4 个签到模块；仅接入工具模块时展示最多 4 个工具模块。
- **锁屏 Inline**：同时呈现签到进度与工具正常数；仅接入工具模块时展示工具进度；无模块时显示 `暂无模块`。
- **锁屏 Circular**：保持简洁签到进度；仅接入工具模块时展示工具正常数；无模块时显示 `0`。

## Web 状态页（无需 MITM）

启用模块后，在 Egern 代理环境中可直接访问：

- 状态页：`http://checkin-hub.egern/status`（支持 `?format=json` 输出脱敏 JSON）
- 强制刷新云端缓存：`http://checkin-hub.egern/refresh`

页面分区展示「每日签到」与「工具与自动化」各自汇总进度、凭据状态、秒级时间（`YYYY-MM-DD HH:mm:ss`）、数据来源（本机 / Davflare）及快捷操作入口（`检查续期` / `立即暂停` / `立即抓拍` 等）。

## 安全说明

- 本模块仅读取并展示脱敏状态与统计信息，**绝不**在本地缓存、小组件、HTML/JSON 或日志中写入/展示任何 Cookie、Token、API Key、Secret 或授权码。

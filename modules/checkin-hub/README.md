# 综合任务总览（`checkin-hub`）

分区汇总本仓库全部 **49 个数据模块** 的运行状态与核心业务摘要，三大分区统计相互独立、互不干扰：

1. **每日签到**（候选 44 个）：
   - **原生适配模块（14 个）**：河图（`hetune-checkin`）、华住会（`huazhu-checkin`）、京东（`jd-checkin`）、拼多多（`pdd-checkin`）、淘宝红包（`taobao-hbqd-checkin`）、B站（`bili-checkin`）、贴吧（`tieba-checkin`）、V2EX（`v2ex-checkin`）、微博超话（`weibo-checkin`）、天翼云盘（`cloud189-checkin`）、网易云音乐（`netease-checkin`）、老娘舅（`laoniangjiu-checkin`）、提现笔笔省（`txbbs-checkin`）、WorkBuddy（`workbuddy-checkin`，免 MITM）。保留每日签到/领券判定、计划时间与凭据有效性（`有效` / `已失效` / `未捕获`，与 24 点跨日解耦）。
   - **Qx/Surge 适配模块（30 个）**：特来电（`teld`）、一点点奶茶（`alittle`）、中国移动净化与签到（`cmcc-sign`）、中国联通净化与签到（`unicom`）、WeTalk（`wetalk`）、T3打车（`t3cx`）、PingMe（`pingme`）、美的服务（`midea`）、悦马星空（`ymxk`）、QQ音乐（`qqmusic`）、皖小能/芜湖充换电（`wxnwhchd`）、芜优停车（`wytc`）、锅圈食汇（`guoquan`）、星星充电（`xxcd`）、莱充（`laichong`）、蔚来（`nio`）、洪泽论坛（`hongze`）、CalShot（`calshot`）、一点万象（`mixc`）、NS论坛（`nodeseek`）、老百姓大药房（`lbx`）、随乐游（`suileyoo`）、奶茶先生（`ncxs`）、茉莉奶白（`mlnb`）、拼多多打卡（`pdddk`）、卫岗牛奶（`weigang`）、晨光牛奶（`chenguang`）、白帝订奶（`baidi`）、活力伊利（`hlyl`）、无忧行（`wuyouxing`）。均已统一支持随机调度（`qqmusic` 默认 `false`）、Davflare 脱敏同步、`daily_plan` 与 `auth_updated_at`。
2. **工具与自动化**（候选 3 个）：
   - `dnshe-renew`（DNSHE 续期）：展示域名数量、最短剩余天数、续期结果；跨日不视为过期（`正常` / `已续期` / `临期` / `失败` / `未配置` / `凭据失效` / `未运行`）。
   - `leigod-pause`（雷神暂停）：展示暂停状态与最近时间；跨日不视为过期（`已暂停` / `待确认` / `失败` / `未配置` / `凭据失效` / `未运行`）。
   - `ezviz-capture`（萤石抓拍）：展示设备序列号与最近抓拍时间；跨日不视为过期（`已抓拍` / `离线` / `失败` / `未配置` / `凭据失效` / `未运行`）。
3. **行情与资产**（候选 2 个）：
   - `yjb-fund`（养基宝持仓）：展示基金只数、当日涨跌金额合计与开/休市状态（`正常` / `休市` / `延迟` / `凭据失效` / `未配置` / `未运行`）；**仅读取缓存与状态元数据，绝不读取/缓存 `YJB_TOKEN`**。
   - `exchange-rate`（实时汇率）：展示基准货币、币种数量与数据源（`正常` / `未运行`）。

> **仅展示已接入模块**：
> - **跨设备汇总模式**（已填 `CHECKIN_HUB_SYNC_CODE`）：三个分区均**仅展示已在 Davflare 中有同步记录（返回 `200`）的模块**；返回 `404` / `403` 的模块不会列出并自动清理旧缓存，避免未导入 Egern 的仓库模块占用视图。
> - **纯本地模式**（留空 `CHECKIN_HUB_SYNC_CODE`）：仅读取本机 `ctx.storage`（0 网络请求），且仅展示本机已有凭据或运行/缓存数据的模块。
>
> 本模块**无需 MITM**，导入后在 iOS 桌面或锁屏添加 Egern 小组件并选择 **「综合任务总览」** 即可。

## 安装

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 填入模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/checkin-hub/checkin-hub.yaml
```

## 环境变量说明（`env_schema`）

| 参数名 | 必填 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `CHECKIN_HUB_MODULES` | 否 | `hetune-checkin,huazhu-checkin,jd-checkin,pdd-checkin,taobao-hbqd-checkin,bili-checkin,tieba-checkin,v2ex-checkin,weibo-checkin,cloud189-checkin,netease-checkin,laoniangjiu-checkin,teld,alittle,cmcc-sign,unicom,wetalk,t3cx,pingme,midea,ymxk,qqmusic,wxnwhchd,wytc,guoquan,xxcd,laichong,nio,hongze,calshot,mixc,nodeseek,lbx,suileyoo,ncxs,mlnb,pdddk,weigang,chenguang,baidi,hlyl,wuyouxing,txbbs-checkin,workbuddy-checkin` | 每日签到候选模块 ID 列表（英文逗号分隔）；仅展示已接入 Davflare 或本地有数据的模块。 |
| `CHECKIN_HUB_UTILITY_MODULES` | 否 | `dnshe-renew,leigod-pause,ezviz-capture` | 工具与自动化候选模块 ID 列表；填 `none` 可隐藏该分区。 |
| `CHECKIN_HUB_MARKET_MODULES` | 否 | `yjb-fund,exchange-rate` | 行情与资产候选模块 ID 列表；填 `none` 可隐藏该分区。 |
| `CHECKIN_HUB_TITLE` | 否 | `综合任务总览` | 自定义小组件与 Web 页面标题。 |
| `CHECKIN_HUB_SYNC_CODE` | 否 | *(留空)* | 在 Davflare `#/egern`「生成授权码」获得的授权码（建议范围设为 `*` 或勾选全部需要汇总的模块）；留空仅读取本机存储。 |
| `CHECKIN_HUB_SYNC_URL` | 否 | `https://davflare.anixuan.org` | Davflare 服务基础地址；仅在填写 `CHECKIN_HUB_SYNC_CODE` 后生效。 |
| `CHECKIN_HUB_RANDOM_WINDOW` | 否 | `08-11` | 未全部签到时的自适应刷新参考窗口（UTC+8 小时）。 |

> **内部变量 `MODE`**：由 YAML 按脚本绑定自动注入（`http-status`、`status`），无需也不要手动配置；本模块无 `compat_arguments`（无 `CHECKIN_CRON`）。

## 数据获取与触发条件（免 MITM）

- **无需 MITM、无需手动抓包**：本模块不声明任何 `mitm.hostnames`，不捕获任何账号凭据。
- **实际匹配规则**：仅拦截本地虚拟地址 `^http://checkin-hub\.egern/(?:status|refresh)(?:[/?#]|$)` 用于展示网页总览与强刷缓存。
- **触发方式**：
  - 添加桌面/锁屏小组件 **「综合任务总览」**，由 iOS WidgetKit 按 `refreshAfter` 自动刷新（纯本地模式 0 网络请求；同步模式按随机窗口前/中/后自适应间隔拉取）。
  - 浏览器访问 `http://checkin-hub.egern/status` 读取缓存或 `http://checkin-hub.egern/refresh` 忽略缓存立即向 Davflare 重新拉取全部候选模块脱敏快照。

## 小组件尺寸适配（零 `flex`）

- **Medium / Large / ExtraLarge**：按「每日签到」「工具与自动化」「行情与资产」三区展示各自卡片与独立角标。
- **Small**：展示签到列表并在底部显示紧凑「工具」「行情」汇总条。
- **锁屏 Rectangular**：有工具任务时展示前 3 个签到 + 1 行「工具任务」汇总；仅工具或仅行情时展示对应最多 4 条模块。
- **锁屏 Inline**：同时呈现签到进度与工具/行情正常数；无模块时显示 `暂无模块`。
- **锁屏 Circular**：优先展示签到进度；无签到模块时依次回退展示工具/行情正常数或 `0`。

## Web 状态页（无需 MITM）

- 状态页：`http://checkin-hub.egern/status`（追加 `?format=json` 输出脱敏 JSON）
- 强制刷新云端缓存：`http://checkin-hub.egern/refresh`（忽略本地 `remote_cache` 立即重新探测全部候选模块）

页面分三区展示进度、凭据状态、秒级时间（`YYYY-MM-DD HH:mm:ss`）、数据来源（`本机` / `Davflare`）及各模块快捷入口。

## 同步状态说明与排查

| 状态文本 | 含义 | 排查方式 |
| :--- | :--- | :--- |
| `Davflare 已同步` | 至少一个模块命中有效同步数据 | 正常。如刚接入新模块仍未显示，点页面底部「刷新云端缓存」。 |
| `云端暂无数据` | 全部候选模块均返回 `404` / `403` | 确认各子模块已填入同一授权码并至少运行一次上传快照。 |
| `授权未通过·仅本地` | 出现 HTTP `401` | 核对 `CHECKIN_HUB_SYNC_CODE` 是否正确、是否被停用/吊销/过期。 |
| `同步请求失败` | 网络错误或服务端 `5xx` | 检查设备网络、Davflare 域名可达性及 `CHECKIN_HUB_SYNC_URL`。 |
| `未配置同步` | 留空了 `CHECKIN_HUB_SYNC_CODE` | 正常纯本地模式；如需跨设备汇总请填入授权码。 |

> **401 与 403 区别**：单模块不在授权码范围返回 `403` 时，仅隐藏该模块，不会将整个总览误判为未授权。

## 安全说明

- 仅读取并缓存脱敏状态、业务统计与时间元数据（`checkin_hub.remote_cache`）。
- **绝不**在缓存、小组件、HTML/JSON 或日志中存储/展示任何 Cookie、Token、API Key、Secret 或授权码。

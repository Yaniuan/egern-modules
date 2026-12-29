# 订阅流量监控（sub-traffic）

在 Egern iOS 小组件中监控最多 **3 条代理订阅**的已用流量、剩余流量、总流量、使用百分比、24 小时用量柱状图、今日已用、到期时间及每月重置倒计时。免 MITM、无需 Cron，导入后填写环境变量即可使用。

## 远程导入 URL

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/sub-traffic/sub-traffic.yaml
```

> 导入路径：Egern → 工具 → 模块 → `+` → 从链接导入（远程）。

## 功能与优化亮点

- **保留原版视觉与核心能力**：延续深色渐变卡片风格、每条订阅独立强调色、24 小时流量变化柱状图、剩余流量进度条、今日已用、协议标签与到期时间。
- **全 7 档零 `flex` 重构**：覆盖 `systemSmall`（1 条）、`systemMedium`（最多 2 条）、`systemLarge` / `systemExtraLarge`（最多 3 条）以及锁屏三档（`accessoryInline` / `accessoryCircular` / `accessoryRectangular`）。柱状图与进度条改为内联 base64 SVG `<image>`，彻底移除原版 `flex` 与字符串字号，符合 `egern-widget-kit` 真机防崩与锁屏单色规范。
- **严格流量解析与异常区分**：校验 `subscription-userinfo` 响应头，拒绝负值 / `NaN` / `total <= 0`；区分 **订阅失效（HTTP 401/403/404/410）**、**缺少流量响应头**、**网络异常/超时** 与 **订阅已过期**。
- **单键存储与隐私保护**：合并为单键 `sub_traffic.state`（最多保留 6 条记录），仅存储 URL 短哈希 `urlHash` 用于隔离不同订阅的缓存与 24h 历史，**绝不将原始订阅链接或 Token 写入本地存储或错误文案**。
- **自动兼容原脚本别名**：除标准 `SUB_*` 变量外，兼容原脚本 `url1`/`URL1`/`SUB1_URL`、`name1`、`protocol1`、`reset1`、`accent1`、`show`、`refreshMinutes`。

## 适用边界说明

- **无需 MITM**：仅向你主动填写的订阅 URL 发起 `HEAD`/`GET` 请求读取 `subscription-userinfo` 响应头。
- **无需 Cron / 方案 A 随机时间执行**：属于实时展示类小组件，通过 WidgetKit `refreshAfter`（默认 `15` 分钟，受 iOS 调度控制）刷新。
- **暂未接入 `checkin-hub`**：本模块不包含签到任务或 Davflare 同步，避免将私密订阅信息暴露至外部服务。

## 环境变量

| 变量名 | 必填 | 默认值 | 说明 |
| :--- | :---: | :--- | :--- |
| `SUB_URL_1` | **是** | *(留空)* | 第 1 条订阅 URL（占位示例：`https://example.com/sub?token=demo`）。 |
| `SUB_NAME_1` | 否 | `订阅 1` | 第 1 条订阅显示名称。 |
| `SUB_PROTOCOL_1` | 否 | `Mixed` | 第 1 条订阅底栏协议标签（如 `Clash`、`VLESS`、`Mixed`）。 |
| `SUB_RESET_1` | 否 | *(留空)* | 每月重置日（`1`–`31` 整数，UTC+8 计算剩余天数）。 |
| `SUB_ACCENT_1` | 否 | `#46D66B` | 第 1 条订阅强调色（`#RRGGBB`）。 |
| `SUB_URL_2` / `SUB_URL_3` | 否 | *(留空)* | 第 2 / 第 3 条订阅 URL（配套 `SUB_NAME_2/3`、`SUB_PROTOCOL_2/3`、`SUB_RESET_2/3`、`SUB_ACCENT_2/3`）。 |
| `SUB_SHOW` | 否 | *(留空)* | 按槽位序号（如 `1,3`）或名称（如 `主力,备用`）筛选展示。 |
| `SUB_REFRESH_MINUTES` | 否 | `15` | 建议刷新间隔（`5`–`1440` 分钟）。 |
| `SUB_WIDGET_TITLE` | 否 | `流量监控` | 小组件顶部标题。 |
| `SUB_POLICY` | 否 | *(留空)* | 请求订阅接口时使用的 Egern 策略组名；留空走默认路由。 |

## 配置示例（占位值）

```text
SUB_URL_1=https://example.com/sub?token=demo_token_1
SUB_NAME_1=主力订阅
SUB_PROTOCOL_1=Clash
SUB_RESET_1=1
SUB_ACCENT_1=#46D66B

SUB_URL_2=https://example.org/sub?token=demo_token_2
SUB_NAME_2=备用订阅
SUB_PROTOCOL_2=VLESS
SUB_RESET_2=15
SUB_ACCENT_2=#7A84E8

SUB_REFRESH_MINUTES=15
SUB_WIDGET_TITLE=流量监控
```

> **安全提示**：切勿将真实订阅链接或 Token 写入 Git 仓库、公开 Issue 或截图。如需请求走特定策略组，可在 `SUB_POLICY` 中填写 Egern 策略组名称。

## 致谢与来源

- 参考脚本与原始设计：[Harley0214/Egern-widgest-SUBTraffic-monitor](https://github.com/Harley0214/Egern-widgest-SUBTraffic-monitor)（`ModernSubTraffic-Egern-Generic.js`）。

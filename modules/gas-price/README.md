# 全国油价（gas-price）

在 Egern iOS 小组件中查看中国各省市 `92#`、`95#`、`98#` 与 `0#` 柴油实时油价、涨跌幅、调价倒计时、临近预测及历史走势折线图。免 MITM、免 API Key，开箱即用。

## 远程导入 URL

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/gas-price/gas-price.yaml
```

> 导入路径：Egern → 工具 → 模块 → `+` → 从链接导入（远程）。

## 功能特性

- **实时油价与严格价区匹配**：直连中石化油价数据接口（`cx.sinopecsales.com`），支持 31 个省/直辖市/自治区（含乙醇汽油 `E92`/`E95`/`爱跑E98` 与 `爱跑98#` 回退）。仅填写 `GAS_CITY` 时自动反查唯一所属省份（如填「金华」自动匹配浙江 `33`）；省市冲突、城市未知/歧义、接口返回省份不一致或无法确认所属价区（如青海、黑龙江未列名地市、泛指「贵阳」）时明确显示「未匹配到当地油价 / 地区配置冲突」，**绝不静默回退到其他省份或首条价区数据**。
- **调价倒计时与临近预测**：内置 2026 年发改委法定调价日历（UTC+8 24:00），不足 1 天自动精确到 `XhYm后`；距调价 ≤ 3 天时尝试从汽油价格网（`m.qiyoujiage.com`）抓取本轮预测涨跌幅并高亮预警；进入 2027 年后优先读取预测页真实日期，否则显示「待更新」，不伪造日历。
- **全 7 档零 `flex` 小组件**：支持 `systemSmall`、`systemMedium`、`systemLarge`、`systemExtraLarge`、`accessoryInline`、`accessoryCircular`、`accessoryRectangular`。大号与超大号小组件内置 base64 SVG 历史走势折线图；锁屏三档采用纯单色层级排版（无底色/药丸/边框）。
- **单键缓存与严格地区隔离**：使用 `gas_price.cache`（`{ v: 2, m: {...} }`，按 `省编码:地区/价区` 隔离且最多保留 8 个地区）缓存结果；切换省市后绝不复用其他地区缓存。仅在同地区网络异常时回退「离线缓存」，冷启动或配置/价区不匹配时直接展示明确错误提示。
- **可选 Davflare 脱敏同步**：配置 `GAS_SYNC_CODE` 后同步脱敏后的油价快照至 Davflare（`module=gas-price`），同步失败或未授权均不阻塞小组件渲染。

## 适用边界说明

- **无需 MITM**：仅访问公共油价与预测接口，不抓取任何个人登录态或 Cookie。
- **无需 Cron / 方案 A 随机执行**：本模块为纯展示类行情小组件，不涉及每日签到或定时任务，通过 WidgetKit `refreshAfter` 按 `GAS_REFRESH_MINUTES` 建议周期刷新。

## 环境变量

| 变量名 | 必填 | 默认值 | 说明 |
| :--- | :---: | :--- | :--- |
| `GAS_PROVINCE` | 否 | *(留空)* | 省份名称（如「浙江」「四川」「陕西」）或两位编码（如 `33`、`51`、`61`）。留空且填 `GAS_CITY` 时自动反查省份；两者均留空默认 `51`（四川）。 |
| `GAS_CITY` | 否 | *(留空)* | 城市/地区名称（如「金华」「攀枝花」「大理」），用于自动识别省份、严格匹配多价区及小组件标题；仅填本项即可定位唯一省份；两者均留空默认「成都」。 |
| `GAS_AREA_INDEX` | 否 | *(留空)* | 多价区非负整数索引，填写后优先于 `GAS_CITY` 匹配（青海等无地区说明价区或「贵阳」等跨价区城市需填此项或具体区县）。 |
| `GAS_OFFSET_SCALE` | 否 | `1` | 涨跌幅系数缩放值（正数，通常无需修改）。 |
| `GAS_REFRESH_MINUTES` | 否 | `360` | 本地缓存有效期与建议刷新间隔（15–1440 分钟）。 |
| `GAS_WIDGET_TITLE` | 否 | *(留空)* | 自定义小组件顶部标题；留空时默认「{地区}油价」。 |
| `GAS_POLICY` | 否 | *(留空)* | 指定 Egern 策略组名称；留空时走默认路由。 |
| `GAS_SYNC_CODE` | 否 | *(留空)* | Davflare 跨设备同步授权码；留空仅本地运行，不连接同步服务。 |
| `GAS_SYNC_URL` | 否 | `https://davflare.anixuan.org` | Davflare 服务地址（仅填写 `GAS_SYNC_CODE` 后生效）。 |

> 注意：Egern 模块表单中的 `default_value` 仅为 UI 占位提示，脚本内置了相同默认值，留空即可正常工作。

## 数据来源与致谢

- 参考脚本与思路：[jnlaoshu/MySelf - GasPrice.js](https://raw.githubusercontent.com/jnlaoshu/MySelf/master/Egern/Widget/GasPrice.js)（感谢原作者 `jnlaoshu`）。
- 实时油价与历史走势：中石化油价查询平台（`cx.sinopecsales.com`）。
- 临近调价预测（可选）：汽油价格网（`m.qiyoujiage.com`），抓取失败时自动回退「较上次调整」。
- 日历说明：内置日历覆盖 **2026 年**发改委法定调价窗口（含 `9.24`）；2027 年及之后若页面未提供明确调价日则显示「待更新」，需待官方公告后更新脚本日历。

## 注意事项

- 本模块不保存任何账号凭据、Cookie 或令牌；如配置 `GAS_SYNC_CODE`，请妥善保管授权码。
- iOS WidgetKit 会按系统电量与访问频率调度刷新，`GAS_REFRESH_MINUTES` 仅作为下界建议。
- 实际字体渲染、锁屏透明材质及不同机型边缘留白请以 iOS Egern 真机效果为准。

# 实时汇率看板（Egern 模块）

用于 **Egern** 的原生 iOS 桌面 / 锁屏小组件模块，通过免费免密钥汇率接口实时查看常用货币兑换比例，内置多数据源故障转移与本地离线缓存兜底。

## 功能亮点

- **零注册、零密钥**：内置 4 个免费公开汇率数据源，无需申请 API Key。
- **多源自动故障切换**：主数据源超时、报错或不可用时自动切换至备用源，并优先选择完整覆盖目标币种的数据源。
- **常用货币开箱即用**：内置人民币（`CNY`）、美元（`USD`）、港币（`HKD`）、欧元（`EUR`）、日元（`JPY`）、英镑（`GBP`）等近 30 种货币的中文名称与符号映射。
- **灵活自定义配置**：通过 `env_schema` 在 Egern App 内直接图形化配置基准货币、展示币种列表、换算方向、刷新间隔与策略组。
- **简洁中文多尺寸界面**：适配 `systemSmall`、`systemMedium`、`systemLarge`、`systemExtraLarge` 及锁屏 `accessoryInline` / `accessoryCircular` / `accessoryRectangular` 小组件，支持浅色/深色模式自适应。
- **智能缓存与状态提示**：使用 `ctx.storage` 本地缓存汇率数据并在 `refreshAfter` 控制下定时刷新；所有接口异常时回退上次成功缓存，并在界面明确标注 **`本地缓存`** / **`离线缓存`** / **`备用源`** 状态。

---

## 安装链接

在 Egern 的 **模块 → 从链接导入** 中填入以下地址：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml
```

---

## 在 Egern 中启用步骤

1. 在 Egern 中导入上方 `.yaml` 模块链接并开启模块开关。
2. 点击该模块查看环境变量配置项，按需要调整参数（默认即可直接查看美元、港币、欧元、日元、英镑兑人民币汇率）。
3. 在 iOS 桌面长按空白处添加 **Egern** 小组件，长按小组件选择 **编辑小组件** → 绑定 **「实时汇率」**。

---

## 配置参数

| 参数名 | 默认值 | 可选值 / 格式 | 说明 |
| :--- | :--- | :--- | :--- |
| `BASE_CURRENCY` | `CNY` | 3 位货币代码 | 基准/兑换目标货币（如 `CNY`、`USD`、`HKD`、`EUR`、`JPY`、`GBP`）。 |
| `CURRENCIES` | `USD,HKD,EUR,JPY,GBP` | 英文逗号分隔货币代码 | 小组件展示的货币列表；自动去重并排除 `BASE_CURRENCY`。留空时若基准货币非 `CNY`，会自动把 `CNY` 加入默认展示列表。 |
| `DISPLAY_MODE` | `to_base` | `to_base` / `from_base` | `to_base` 显示 `1 外币 = X 基准货币`；`from_base` 显示 `1 基准货币 = X 目标货币`。 |
| `REFRESH_MINUTES` | `60` | `5`–`1440` 整数 | 缓存有效期与建议刷新间隔（分钟）。受 iOS WidgetKit 调度预算限制，实际后台刷新时间由系统统筹安排。 |
| `WIDGET_TITLE` | `实时汇率` | 任意文本 | 小组件顶部标题。 |
| `POLICY` | *(留空)* | Egern 策略组名 | 为汇率 API 请求指定代理/分流策略组，留空则沿用默认路由。 |

---

## 使用示例

### 1. 默认：外币兑人民币（`to_base`）

- `BASE_CURRENCY`: `CNY`
- `CURRENCIES`: `USD,HKD,EUR,JPY,GBP`
- `DISPLAY_MODE`: `to_base`

展示效果：`1 USD = 6.6956 CNY`、`1 JPY = 0.0415 CNY`。

### 2. 出行换汇：1 人民币可换多少外币（`from_base`）

- `BASE_CURRENCY`: `CNY`
- `CURRENCIES`: `JPY,HKD,THB,KRW,USD`
- `DISPLAY_MODE`: `from_base`

展示效果：`1 CNY = 24.07 JPY`、`1 CNY = 1.1704 HKD`。

### 3. 以港币或美元为基准

- `BASE_CURRENCY`: `HKD`
- `CURRENCIES`: `CNY,USD,EUR,JPY,GBP`
- `DISPLAY_MODE`: `to_base`

---

## 数据来源与接口限制

| 顺序 | 名称 | 接口地址模板 | 更新频次与限制 |
| :--- | :--- | :--- | :--- |
| 1 | ExchangeRate-API | `https://open.er-api.com/v6/latest/{BASE}` | 免费免密钥，每日更新一次；官方建议避免高频率请求，建议 `REFRESH_MINUTES` 不低于 15–60 分钟 |
| 2 | Currency-API (jsDelivr) | `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/{base}.json` | 开源免费 CDN，支持 200+ 货币，每日构建更新 |
| 3 | Frankfurter (ECB) | `https://api.frankfurter.dev/v1/latest?base={BASE}&symbols=...` | 欧洲央行公开数据，工作日更新，无密钥与限流压力；不支持部分地区货币（如 `TWD`、`MOP`） |
| 4 | Currency-API (CF Pages) | `https://latest.currency-api.pages.dev/v1/currencies/{base}.json` | 与 jsDelivr 同源的备用 CDN 入口 |

## 缓存与状态徽标说明

- **实时**（绿色）：本次从主数据源成功拉取最新数据并刷新缓存。
- **备用源**（蓝色）：主数据源异常，已自动切换至备用数据源并更新缓存。
- **本地缓存**（青色）：命中 `REFRESH_MINUTES` 有效期内的本地缓存，未发起外部请求。
- **离线缓存**（琥珀色）：所有数据源本次均请求失败，已自动回退展示上次成功数据，并在 5 分钟后重试。
- **请求失败**（红色）：首次运行或无历史缓存且全部接口不可用，5 分钟后自动重试。

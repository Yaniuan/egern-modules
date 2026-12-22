# 实时汇率

用于 **Egern** 的原生 iOS 桌面 / 锁屏小组件模块，通过免费免密钥汇率接口实时查看常用货币兑换比例，内置多数据源故障转移与本地离线缓存兜底。

> **仅需导入即可使用**：本模块无需 MITM、无需 API Key，也无需填写任何环境变量；导入模块并在桌面绑定 **「实时汇率」** 小组件后即可开箱展示美元、港币、欧元、日元、英镑兑人民币汇率。

## 功能亮点

- **零注册、零密钥**：内置 4 个免费公开汇率数据源，无需申请 API Key。
- **多源自动故障切换**：主数据源超时、报错或不可用时自动切换至备用源，并优先选择完整覆盖目标币种的数据源。
- **常用货币开箱即用**：内置人民币（`CNY`）、美元（`USD`）、港币（`HKD`）、欧元（`EUR`）、日元（`JPY`）、英镑（`GBP`）等近 30 种货币的中文名称与符号映射。
- **灵活自定义配置**：通过 `env_schema` 在 Egern App 内直接图形化配置基准货币、展示币种列表、换算方向、刷新间隔与策略组。
- **简洁中文多尺寸界面**：适配 `systemSmall`、`systemMedium`、`systemLarge`、`systemExtraLarge` 及锁屏 `accessoryInline` / `accessoryCircular` / `accessoryRectangular` 小组件，支持浅色/深色模式自适应。
- **智能缓存与状态提示**：使用 `ctx.storage` 本地缓存汇率数据并在 `refreshAfter` 控制下定时刷新；所有接口异常时回退上次成功缓存，并在界面明确标注 **`本地缓存`** / **`离线缓存`** / **`备用源`** 状态。
- **近 N 天汇率新高/新低提醒**：定时检查目标币种是否突破近 `N` 天（默认 30 天，读取 `ALERT_LOOKBACK_DAYS`）历史极值并发送去重通知，同时在桌面/锁屏小组件**每一行**均展示同一 `N` 日窗口的算术平均值（**`均 X.XXXX`**，历史缺失/覆盖不足时显示 **`均 --`**），并在命中极值的货币行均值右侧叠加带回看天数的 **`近N日新高`/`近N日新低`**（小尺寸/双列/矩形锁屏为 **`N日高`/`N日低`**）徽标；不伪造均值、不误报。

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

> **全部为可选项**：本模块无需 API Key、Cookie 或 MITM，导入后不填任何参数即可使用。`MODE` 由 YAML 内部自动注入（`alert-check`、`alert-manual`），无需也不要手动配置。

| 参数名 | 必填 | 默认值 | 可选值 / 格式 | 说明与设置方式 |
| :--- | :---: | :--- | :--- | :--- |
| `BASE_CURRENCY` | 否 | `CNY` | 3 位 ISO 4217 货币代码 | 基准/兑换目标货币（如 `CNY`、`USD`、`HKD`、`EUR`、`JPY`、`GBP`）。 |
| `CURRENCIES` | 否 | `USD,HKD,EUR,JPY,GBP` | 英文逗号分隔货币代码 | 小组件展示的货币列表；自动去重并排除 `BASE_CURRENCY`。留空时若基准货币非 `CNY`，会自动把 `CNY` 加入默认展示列表。 |
| `DISPLAY_MODE` | 否 | `to_base` | `to_base` / `from_base` | `to_base` 显示 `1 外币 = X 基准货币`；`from_base` 显示 `1 基准货币 = X 目标货币`。 |
| `REFRESH_MINUTES` | 否 | `60` | `5`–`1440` 整数 | 缓存有效期与建议刷新间隔（分钟）。受 iOS WidgetKit 调度预算限制，实际后台刷新时间由系统统筹安排。 |
| `WIDGET_TITLE` | 否 | `实时汇率` | 任意文本 | 小组件顶部标题。 |
| `POLICY` | 否 | *(留空)* | Egern 策略组名 | 为汇率 API 请求指定代理/分流策略组，留空则沿用默认路由。 |
| `ALERT_CRON` | 否 | `0 9 * * *` | 标准 5 字段 Cron（模块参数 `compat_arguments`） | 极值提醒定时检查时间，默认每天 `09:00` 按设备时区执行。 |
| `ALERT_ENABLED` | 否 | `true` | `true` / `false` | 控制每日定时检查近 N 天汇率极值并发送通知；关闭后不影响手动运行 `exchange-rate-alert-manual`。 |
| `ALERT_LOOKBACK_DAYS` | 否 | `30` | `2`–`365` 整数 | 自然日回看窗口 `N`（含当前数据日期），默认 30 天。 |
| `ALERT_CURRENCIES` | 否 | *(留空)* | 英文逗号分隔货币代码 | 指定参与极值检查的币种；留空时默认与 `CURRENCIES` 相同。 |
| `ALERT_TYPES` | 否 | `both` | `both` / `high` / `low` | 按当前 `DISPLAY_MODE` 换算方向判断：`both` 新高与新低都提醒，`high` 仅新高，`low` 仅新低。 |
| `SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，填写在 Davflare「Egern 同步」页面生成的授权码以启用跨设备缓存与历史同步；留空时仅本地使用。 |
| `SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 可选，Davflare 同步服务基础地址；仅在填写 `SYNC_CODE` 后生效。 |

## 数据获取与触发条件（免 MITM）

- **无需 MITM、无需手动抓包**：本模块不声明任何 `mitm.hostnames`，无需任何第三方账号或密钥。
- **自动触发方式**：
  1. **小组件刷新**：按 `REFRESH_MINUTES`（缓存未过期时直接复用本地缓存，过期后按主源 + 3 个备用源顺序自动故障切换拉取；全部失败时回退上次成功缓存并标注「离线缓存」）。
  2. **定时极值检查**：由 `exchange-rate-alert` 按 `ALERT_CRON`（默认每天 `09:00`）自动触发，基于 Frankfurter 真实历史序列（或本地累计日快照）检查近 `N` 天新高/新低并去重通知。
  3. **手动极值检查**：可在 Egern 脚本入口手动运行 `exchange-rate-alert-manual` 查看检查摘要。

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

---

## 近 N 天汇率新高/新低提醒说明

1. **方向与极值口径**：严格基于当前 `DISPLAY_MODE` 的展示汇率判断（`to_base` 下 `1 USD = X CNY`，`X` 创新高表示美元兑人民币走强；`from_base` 下 `1 CNY = X JPY`，`X` 创新高表示人民币兑日元走强）。仅在严格突破前高/前低时触发提醒，**持平不提醒**。
2. **数据来源与同源比较（避免跨源价差误报）**：
   - **主历史源（ECB / Frankfurter）**：单次请求 `https://api.frankfurter.dev/v1/{start}..{end}?base={BASE}&symbols=...` 获取真实带日期的工作日时间序列，并在**同一序列内**比较最新日期与窗口内先前日期。
   - **备用历史源（本机累计日快照）**：对 ECB 未覆盖的币种（如 `TWD`、`MOP`、`VND`、`AED`、`SAR`、`RUB`）或 Frankfurter 不可用时，模块会在每次拉取实时汇率时将日快照写入 `egern_fx_history_v1_{BASE}`（最多保留 400 天），用于后续极值评估。
3. **回看窗口与覆盖不足保护**：
   - 回看窗口为自然日 `[currentDate - (N - 1), currentDate]`，基准极值严格取 `currentDate` 之前的窗口内日期。
   - **覆盖不足视为未知、不提醒**：
     - Frankfurter（工作日数据）：窗口内需至少有先前 2 个数据点（`N < 7` 时至少 1 个），且最早基准日期不得晚于窗口起点后 4 天（兼容周末/节假日）；
     - 本地累计快照：窗口内需至少有先前 `min(N - 1, 2)` 个数据点，且最早基准日期不得晚于窗口起点后 1 天。
4. **通知去重与运行前提**：
   - 通过 `egern_fx_alert_state_v1` 按 `基准|方向|N|币种|数据日期|极值类型` 去重，周末/节假日同一数据日期不会重复推送；通知正文包含币种与换算方向、前高/前低及日期、数据源和实际覆盖范围。
   - `schedule` 定时检查（`exchange-rate-alert`）依赖 Egern 在设定时间点处于运行状态；也可随时手动运行 `exchange-rate-alert-manual` 查看检查摘要。

---

## 本地存储、Davflare 同步与总览关联

- **是否需要 API / Cookie / MITM**：**全部不需要**（内置 4 个免费免密钥公开汇率接口）。若填写 `SYNC_CODE`（来自 Davflare `#/egern`「生成授权码」），则仅用于同步汇率缓存与历史日快照。
- **本地存储键**：`egern_fx_cache_v1_{BASE}`、`egern_fx_history_v1_{BASE}`、`egern_fx_extreme_cache_v2_{BASE}`、`egern_fx_alert_state_v1`、`egern_fx_sync_status_v1`。
- **总览关联**：已默认纳入 `checkin-hub` **「行情与资产」** 分区（`CHECKIN_HUB_MARKET_MODULES`）与 Davflare `#/egern` 总览；展示基准货币、币种数量与数据源，状态语义为 `正常` / `未运行`。
- **验证步骤**：添加桌面小组件「实时汇率」完成一次拉取 → 若填写 `SYNC_CODE`，在 Davflare `#/egern` 确认出现 `exchange-rate` → 刷新 `http://checkin-hub.egern/refresh` 查看「行情与资产」卡片。
- **常见排查**：全部数据源失败时检查 `POLICY` 是否指向可用网络策略；总览未显示时确认已填写 `SYNC_CODE` 且小组件至少成功刷新过一次。

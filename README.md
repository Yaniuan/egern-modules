# Egern Modules

个人维护的 [Egern](https://egernapp.com) 模块集合，采用按模块独立分包的结构组织，支持通过远程 YAML 链接直接导入 Egern 使用，并方便后续持续扩展更多功能模块。

## 目录结构

```text
egern-modules/
├── README.md                              # 仓库总览与使用说明
├── package.json                           # 本地语法检查与自动化测试脚本
├── modules/                               # 各独立 Egern 模块目录
│   └── exchange-rate/                     # 实时汇率看板模块
│       ├── exchange-rate.yaml             # Egern 模块配置（含 env_schema 与 widgets）
│       ├── exchange-rate.js               # Egern Generic Widget 脚本（ESM）
│       └── README.md                      # 汇率模块详细中文说明
└── tests/                                 # 单元测试与在线接口冒烟测试
    └── exchange-rate.test.mjs
```

> **扩展新模块规范**：新增模块时在 `modules/<module-name>/` 下放置 `<module-name>.yaml`、配套脚本文件以及独立 `README.md`，并在 `tests/` 下补充对应校验测试。

## 模块列表

| 模块名称 | 功能简介 | 远程导入链接 | 详细文档 |
| :--- | :--- | :--- | :--- |
| **实时汇率看板** | 基于多个免费免密钥数据源展示常见币种汇率，支持自定义基准货币、展示币种、本地缓存与多源故障回退 | [`exchange-rate.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml) | [查看文档](./modules/exchange-rate/README.md) |

---

## 快速安装：实时汇率看板

### 1. 复制模块导入链接

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml
```

### 2. 导入到 Egern

1. 打开 **Egern** → 进入 **模块（Modules）** 页面。
2. 点击右上角 **+** → 选择 **从链接导入 / Add from URL**。
3. 粘贴上方 `exchange-rate.yaml` 链接并保存，确认启用该模块。
4. 点击模块详情页，在自动生成的 **环境变量（Env）** 表单中按需修改基准货币、展示币种或刷新频率。
5. 添加桌面/锁屏小组件：
   - **方法 A（从分析/小组件库添加）**：进入 Egern **分析（Analytics）** → 左上角 **小组件（Widgets）**，确认存在 **「实时汇率」**（已自动绑定脚本 `exchange-rate-widget`）。
   - **方法 B（iOS 桌面）**：长按主屏幕 → 点击 **+** → 搜索 **Egern** → 选择小号/中号/大号或锁屏小组件 → 长按已添加的小组件点击 **编辑小组件** → 选择 **「实时汇率」**。

---

## 配置参数说明（`env_schema`）

| 参数名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `BASE_CURRENCY` | `CNY` | 基准/兑换目标货币（3 位 ISO 4217 代码，如 `CNY`、`USD`、`HKD`、`EUR`、`JPY`、`GBP`）。 |
| `CURRENCIES` | `USD,HKD,EUR,JPY,GBP` | 需要展示的货币代码列表，使用英文逗号分隔；留空时自动展示常用货币并避开基准货币。 |
| `DISPLAY_MODE` | `to_base` | `to_base`：显示 `1 外币 = X 基准货币`；`from_base`：显示 `1 基准货币 = X 目标货币`。 |
| `REFRESH_MINUTES` | `60` | 本地缓存有效期与 `refreshAfter` 建议刷新间隔（单位分钟，允许范围 `5`–`1440`）。 |
| `WIDGET_TITLE` | `实时汇率` | 小组件顶部显示标题。 |
| `POLICY` | *(空)* | 可选，填写 Egern 中已有的策略组名称用于接口请求；留空则使用默认网络策略。 |

---

## 使用示例

### 示例 1：默认配置（外币兑换人民币）

保持默认配置即可查看美元、港币、欧元、日元、英镑兑人民币汇率：

```text
1 USD = 6.6956 CNY
1 HKD = 0.8551 CNY
1 EUR = 7.2248 CNY
1 JPY = 0.0415 CNY
1 GBP = 8.6542 CNY
```

### 示例 2：以美元为基准，查看含人民币在内的常用货币

- `BASE_CURRENCY`: `USD`
- `CURRENCIES`: `CNY,HKD,EUR,JPY,GBP`
- `DISPLAY_MODE`: `from_base`

小组件将展示：

```text
1 USD = 6.6956 CNY
1 USD = 7.8299 HKD
...
```

### 示例 3：高频追踪港币、澳元、新加坡元

- `BASE_CURRENCY`: `CNY`
- `CURRENCIES`: `HKD,AUD,SGD,USD,EUR`
- `REFRESH_MINUTES`: `15`

---

## 数据来源与接口限制说明

本模块全部采用 **免费、无需注册、无需 API Key** 的公开汇率接口，按以下优先级自动切换：

| 优先级 | 数据源 | 接口特征与更新频率 | 限制说明 |
| :--- | :--- | :--- | :--- |
| 主数据源 | **ExchangeRate-API** (`open.er-api.com`) | 支持 160+ 货币，每日更新 | 开放端点有合理频率限制（建议保持刷新间隔 ≥ 15 分钟，避免高频轮询触发限流） |
| 备用源 1 | **Currency-API · jsDelivr** (`cdn.jsdelivr.net/.../currency-api`) | 支持 200+ 货币（含法币与部分特殊币种），每日更新 | 依托 CDN 静态分发，稳定性高；数据按日同步，非毫秒级盘口行情 |
| 备用源 2 | **Frankfurter** (`api.frankfurter.dev`) | 基于欧洲央行（ECB）参考汇率，每个工作日更新 | 免费无限制，但仅覆盖约 30 余种主流货币（不含 `TWD`、`MOP` 等）；缺失部分币种时脚本会自动优先尝试更完整的备用源 |
| 备用源 3 | **Currency-API · Cloudflare Pages** (`latest.currency-api.pages.dev`) | 与备用源 1 同源的独立域名镜像 | 作为 jsDelivr 异常时的冗余备份 |

### 缓存与异常回退机制

1. **TTL 本地缓存**：请求成功后会通过 `ctx.storage.setJSON` 按基准货币分别持久化缓存；在 `REFRESH_MINUTES` 有效期内优先读取本地缓存（标注 **`本地缓存`**），有效控制接口请求频率。
2. **多源自动切换**：缓存过期后先请求主数据源；若超时（单源 6 秒超时）、返回非 `2xx`、解析失败或缺少目标币种，自动顺延切换至下一可用备用源（标注 **`备用源`**）。
3. **离线缓存兜底**：若全部数据源均请求失败且本地存在历史缓存，小组件优先展示上次成功获取的汇率数据，状态徽标明确标注 **`离线缓存`** 与原数据时间，并将 `refreshAfter` 缩短为 5 分钟后重试。
4. **冷启动异常提示**：首次运行且无任何可用缓存时，清晰展示失败提示与 5 分钟自动重试说明。

> **免责声明**：免费公开汇率数据通常为每日中间价/参考汇率，仅用于日常参考，不构成金融交易或结售汇报价依据（实际结算请以银行或支付机构实时牌价为准）。

---

## 本地开发与验证

需要 Node.js 20+（本仓库在 Node.js `v24.23.0` 验证）：

```bash
npm run check   # 检查脚本语法
npm test        # 运行单元测试与在线 API 冒烟测试
```

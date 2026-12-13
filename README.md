# Egern Modules

个人维护的 [Egern](https://egernapp.com) 独立模块仓库。每个模块按独立目录组织、各自拥有独立的 `.yaml` 导入链接与说明文档，可在 Egern 中**按需单独导入、单独启用和独立配置环境变量**。

## 目录结构

```text
egern-modules/
├── README.md                                  # 仓库总览、各模块导入链接与开发说明
├── package.json                               # 全仓脚本语法检查与自动化测试
├── modules/                                   # 各独立 Egern 模块目录（互不耦合）
│   ├── exchange-rate/                         # 1. 实时汇率看板（桌面/锁屏小组件）
│   │   ├── exchange-rate.yaml                 # Egern 模块配置
│   │   ├── exchange-rate.js                   # Generic Widget 脚本（ESM）
│   │   └── README.md                          # 详细中文说明
│   ├── hetune-checkin/                        # 2. 河图每日签到（MITM 抓包 + Cron 签到）
│   │   ├── hetune-checkin.yaml                # Egern 模块配置
│   │   ├── hetune-checkin.js                  # 抓包与签到脚本
│   │   └── README.md                          # 详细中文说明
│   └── yjb-fund-widget/                       # 3. 养基宝基金持仓（桌面/锁屏小组件）
│       ├── yjb-fund-widget.yaml               # Egern 模块配置
│       ├── yjb-fund-widget.js                 # Generic Widget 脚本
│       ├── yjb-widget-config.yaml             # 本地配置合并示例
│       ├── scripts/preview.mjs                # 零依赖本地可视化预览服务
│       └── README.md                          # 详细中文说明
└── tests/                                     # 自动化校验与回归测试
    ├── exchange-rate.test.mjs
    ├── hetune-checkin.test.mjs
    └── yjb-fund-widget.test.mjs
```

> **扩展新模块规范**：新增模块时在 `modules/<module-name>/` 下放置独立的 `<module-name>.yaml`、配套脚本与 `README.md`，并在 `tests/` 下补充对应校验测试。

---

## 模块列表（各模块独立导入）

| 模块名称 | 类型 | 功能简介 | 远程导入链接（在 Egern 中单独添加） | 详细文档 |
| :--- | :--- | :--- | :--- | :--- |
| **实时汇率看板** | 小组件 (`generic` + `widgets`) | 多免费免密钥数据源实时汇率看板，支持自适应尺寸/列数、等宽对齐、自定义基准货币与离线缓存回退 | [`exchange-rate.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml) | [查看文档](./modules/exchange-rate/README.md) |
| **河图每日签到** | MITM + 定时签到 (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获 `hetune.top` 登录 Cookie、Bearer 访问令牌与刷新令牌，并按 Cron 每日自动执行签到 | [`hetune-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hetune-checkin/hetune-checkin.yaml) | [查看文档](./modules/hetune-checkin/README.md) |
| **养基宝基金持仓** | 小组件 (`generic` + `widgets`) | 在桌面/锁屏小组件展示养基宝全部可用基金持仓、当日涨幅金额与涨跌幅、开休市状态及 Token 鉴权状态 | [`yjb-fund-widget.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/yjb-fund-widget/yjb-fund-widget.yaml) | [查看文档](./modules/yjb-fund-widget/README.md) |

---

## 快速导入链接

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 中，按需要复制对应模块的独立 `.yaml` 链接即可：

### 1. 实时汇率看板

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml
```

- 适用场景：桌面 / 锁屏快速查看人民币、美元、港币、欧元、日元、英镑等常用货币兑换比例。
- 主要功能：内置 4 个免费免密钥汇率接口（`ExchangeRate-API`、`Currency-API jsDelivr`、`Frankfurter ECB`、`Currency-API CF Pages`）自动故障切换、按币种数量自适应排版与 `Menlo` 等宽列对齐、TTL 本地缓存及离线缓存兜底。
- 完整参数与数据来源限制见：[modules/exchange-rate/README.md](./modules/exchange-rate/README.md)

### 2. 河图每日签到

> 从原独立仓库 `Yaniuan/hetune-egern-checkin` 迁移而来，保持独立模块结构。

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hetune-checkin/hetune-checkin.yaml
```

- 适用场景：`hetune.top` 会员中心每日自动签到（需开启并信任 `hetune.top` 的 Egern MITM 证书）。
- 主要功能：自动捕获 Cookie、Bearer 访问令牌和刷新令牌；支持 `CHECKIN_CRON` 自定义签到时间（默认 `0 8 * * *`）；提供抓取开关、抓取通知、每日签到开关、签到结果通知 4 个模块开关及「河图 · 通知测试」脚本。
- 使用步骤、凭据说明与排查见：[modules/hetune-checkin/README.md](./modules/hetune-checkin/README.md)

### 3. 养基宝基金持仓

> 从原独立仓库 `Yaniuan/egern-yjb-widget` 迁移而来，保持独立模块结构。

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/yjb-fund-widget/yjb-fund-widget.yaml
```

- 适用场景：iOS 桌面 / 锁屏查看养基宝基金持仓当日涨跌金额、涨跌幅、开/休市状态及 Token 验证状态。
- 主要功能：支持 `increase-rate` / 估值 / 净值多行情源回退、A 股节假日休市日历、自适应 `refreshAfter` 刷新调度，以及所有 Sizes（Small / Medium / Large / XL / 锁屏）适配；个人 `YJB_TOKEN` 仅保存在 Egern 本机模块 Env。
- `YJB_TOKEN` 获取方式、全部参数与本地预览见：[modules/yjb-fund-widget/README.md](./modules/yjb-fund-widget/README.md)

---

## 本地开发与验证

需要 Node.js 20+（本仓库在 Node.js `v24.23.0` 验证）：

```bash
npm run check                                       # 检查全部 3 个模块脚本语法
npm test                                            # 运行全部模块单元测试、清单校验与在线冒烟测试
node modules/yjb-fund-widget/scripts/preview.mjs --check   # 校验养基宝 77 组 DSL 预览渲染
```

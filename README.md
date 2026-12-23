# Egern Modules

个人自维护的 [Egern](https://egernapp.com) 模块仓库，采用 `modules/<slug>/<slug>.{yaml,js}`、`modules/<slug>/README.md`、`tests/<slug>.test.mjs` 的统一结构。共收录 **18 个模块**（**17 个数据模块** + **1 个综合任务总览模块 `checkin-hub`**），全部数据模块均已接入 `checkin-hub` 与 Davflare `#/egern` 三大分区：

- **每日签到（12 个）**：河图、华住会、京东、拼多多、淘宝红包、B站、贴吧、V2EX、微博超话、天翼云盘、网易云音乐、老娘舅
- **工具与自动化（3 个）**：DNSHE 域名续期、雷神加速器暂停、萤石定时抓拍
- **行情与资产（2 个）**：养基宝持仓、实时汇率
- **综合总览（1 个）**：`checkin-hub`（免 MITM，分区汇总以上 17 个数据模块；**仅展示已接入 Davflare 或纯本地有数据的模块**）

> 全部签到模块统一遵循「时间窗口 + 每日随机目标时间 + 秒级抖动」调度方案（默认 `08:00–11:00`），并支持可选的 **Davflare 授权码跨设备同步**（留空授权码时保持纯本地运行）。全部 **14 个 MITM 数据抓取模块**统一采用「每次进入匹配页面自动抓取，首次获取或关键字段实质变化才弹窗，相同数据与短时并发静默去重，无效数据不覆盖」机制。全部 **219 个可配置环境变量与获取方式**详见 **[环境变量总手册（docs/ENV_VARS.md）](docs/ENV_VARS.md)**。

## 目录结构

```text
egern-modules/
├── package.json
├── README.md
├── docs/
│   └── ENV_VARS.md           # 全量 18 模块环境变量与获取方式总手册
├── modules/
│   ├── checkin-hub/          # 综合任务总览（17 个数据模块三区汇总，免 MITM）
│   ├── hetune-checkin/       # 河图每日签到
│   ├── huazhu-checkin/       # 华住会每日签到
│   ├── jd-checkin/           # 京东每日签到
│   ├── pdd-checkin/          # 拼多多每日签到
│   ├── taobao-hbqd-checkin/  # 淘宝红包每日签到（含可选淘金币签到与日常任务）
│   ├── bili-checkin/         # B站每日任务
│   ├── tieba-checkin/        # 百度贴吧签到
│   ├── v2ex-checkin/         # V2EX 每日签到
│   ├── weibo-checkin/        # 微博超话签到
│   ├── cloud189-checkin/     # 天翼云盘自动签到
│   ├── netease-checkin/      # 网易云音乐自动签到
│   ├── laoniangjiu-checkin/  # 老娘舅每日签到
│   ├── dnshe-renew/          # DNSHE 域名自动续期（免 MITM）
│   ├── leigod-pause/         # 雷神加速器定时暂停
│   ├── ezviz-capture/        # 萤石定时抓拍（免 MITM）
│   ├── exchange-rate/        # 实时汇率小组件（免 MITM）
│   └── yjb-fund/             # 养基宝持仓小组件
└── tests/                    # 对应 18 套回归测试
```

## 模块清单

| 分类 | 模块 | 名称 | MITM | 总览分区 | 文档 |
| :--- | :--- | :--- | :---: | :--- | :--- |
| 总览 | `checkin-hub` | 综合任务总览 | 否 | 总览入口 | [README](modules/checkin-hub/README.md) |
| 签到 | `hetune-checkin` | 河图每日签到 | 是 | 每日签到 | [README](modules/hetune-checkin/README.md) |
| 签到 | `huazhu-checkin` | 华住会每日签到 | 是 | 每日签到 | [README](modules/huazhu-checkin/README.md) |
| 签到 | `jd-checkin` | 京东每日签到 | 是 | 每日签到 | [README](modules/jd-checkin/README.md) |
| 签到 | `pdd-checkin` | 拼多多每日签到 | 是 | 每日签到 | [README](modules/pdd-checkin/README.md) |
| 签到 | `taobao-hbqd-checkin` | 淘宝红包每日签到 | 是 | 每日签到 | [README](modules/taobao-hbqd-checkin/README.md) |
| 签到 | `bili-checkin` | B站每日任务 | 是 | 每日签到 | [README](modules/bili-checkin/README.md) |
| 签到 | `tieba-checkin` | 百度贴吧签到 | 是 | 每日签到 | [README](modules/tieba-checkin/README.md) |
| 签到 | `v2ex-checkin` | V2EX 每日签到 | 是 | 每日签到 | [README](modules/v2ex-checkin/README.md) |
| 签到 | `weibo-checkin` | 微博超话签到 | 是 | 每日签到 | [README](modules/weibo-checkin/README.md) |
| 签到 | `cloud189-checkin` | 天翼云盘自动签到 | 是 | 每日签到 | [README](modules/cloud189-checkin/README.md) |
| 签到 | `netease-checkin` | 网易云音乐自动签到 | 是 | 每日签到 | [README](modules/netease-checkin/README.md) |
| 签到 | `laoniangjiu-checkin` | 老娘舅每日签到 | 是 | 每日签到 | [README](modules/laoniangjiu-checkin/README.md) |
| 工具 | `dnshe-renew` | DNSHE 域名自动续期 | 否 | 工具与自动化 | [README](modules/dnshe-renew/README.md) |
| 工具 | `leigod-pause` | 雷神加速器定时暂停 | 是 | 工具与自动化 | [README](modules/leigod-pause/README.md) |
| 工具 | `ezviz-capture` | 萤石定时抓拍 | 否 | 工具与自动化 | [README](modules/ezviz-capture/README.md) |
| 行情 | `yjb-fund` | 养基宝持仓 | 是 | 行情与资产 | [README](modules/yjb-fund/README.md) |
| 行情 | `exchange-rate` | 实时汇率 | 否 | 行情与资产 | [README](modules/exchange-rate/README.md) |

## 快速导入（Egern 远程模块 URL）

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 中粘贴对应 YAML URL 即可：

- **综合任务总览**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/checkin-hub/checkin-hub.yaml`
- **河图**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hetune-checkin/hetune-checkin.yaml`
- **华住会**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/huazhu-checkin/huazhu-checkin.yaml`
- **京东**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/jd-checkin/jd-checkin.yaml`
- **拼多多**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/pdd-checkin/pdd-checkin.yaml`
- **淘宝红包**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/taobao-hbqd-checkin/taobao-hbqd-checkin.yaml`
- **B站**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/bili-checkin/bili-checkin.yaml`
- **贴吧**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/tieba-checkin/tieba-checkin.yaml`
- **V2EX**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/v2ex-checkin/v2ex-checkin.yaml`
- **微博超话**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/weibo-checkin/weibo-checkin.yaml`
- **天翼云盘**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/cloud189-checkin/cloud189-checkin.yaml`
- **网易云音乐**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/netease-checkin/netease-checkin.yaml`
- **老娘舅**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/laoniangjiu-checkin/laoniangjiu-checkin.yaml`
- **DNSHE 续期**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/dnshe-renew/dnshe-renew.yaml`
- **雷神暂停**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/leigod-pause/leigod-pause.yaml`
- **萤石抓拍**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/ezviz-capture/ezviz-capture.yaml`
- **养基宝持仓**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/yjb-fund/yjb-fund.yaml`
- **实时汇率**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml`

## 开发与校验

```bash
npm run check
npm test
```

## 安全约定

- 所有 Cookie、Token、API Key、API Secret 与 Davflare 授权码仅在 Egern 本机环境变量或运行时存储中维护，**绝不写入代码、YAML 或提交至 Git 仓库**。
- 工具类模块（`dnshe-renew`、`leigod-pause`、`ezviz-capture`）及 `checkin-hub` 仅向 Davflare 上传或缓存脱敏后的状态与业务统计。

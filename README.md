# Egern Modules

个人自维护的 [Egern](https://egernapp.com) 模块仓库，采用 `modules/<slug>/<slug>.{yaml,js}`、`modules/<slug>/README.md`、`tests/<slug>.test.mjs` 的统一结构。共收录 **42 个模块**（**41 个数据模块** + **1 个综合任务总览模块 `checkin-hub`**），全部数据模块均已接入 `checkin-hub` 与 Davflare `#/egern` 三大分区：

- **每日签到（36 个）**：河图、华住会、京东、拼多多、淘宝红包、B站、贴吧、V2EX、微博超话、天翼云盘、网易云音乐、老娘舅、奶茶先生、茉莉奶白、特来电、一点点奶茶、中国移动、WeTalk、T3打车、PingMe、美的服务、悦马星空、拼多多打卡、QQ音乐、皖小能/芜湖充换电、芜优停车、锅圈食汇、星星充电、莱充、蔚来、洪泽论坛、CalShot、一点万象、NS论坛、老百姓大药房、随乐游
- **工具与自动化（3 个）**：DNSHE 域名续期、雷神加速器暂停、萤石定时抓拍
- **行情与资产（2 个）**：养基宝持仓、实时汇率
- **综合总览（1 个）**：`checkin-hub`（免 MITM，分区汇总以上 41 个数据模块；**仅展示已接入 Davflare 或纯本地有数据的模块**）

> 全部签到模块均提供 Egern 原生 YAML 配置、MITM 凭据捕获、计划任务、手动执行、状态小组件和通知测试入口。新增的 Qx 适配模块保留原脚本的接口调用、任务顺序和通知语义，并通过兼容层把 Qx 存储、网络和通知 API 映射到 Egern。全部 **38 个 MITM 数据抓取模块**的变量与获取方式详见 **[环境变量总手册（docs/ENV_VARS.md）](docs/ENV_VARS.md)**。

## 目录结构

```text
egern-modules/
├── package.json
├── README.md
├── docs/
│   └── ENV_VARS.md           # 全量 42 模块环境变量与获取方式总手册
├── modules/
│   ├── checkin-hub/          # 综合任务总览（41 个数据模块三区汇总，免 MITM）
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
│   ├── teld/                 # 特来电签到（Qx 适配）
│   ├── alittle/              # 一点点奶茶签到（Qx 适配）
│   ├── cmcc-sign/            # 中国移动签到（Qx 适配）
│   ├── wetalk/               # WeTalk 签到与视频奖励（Qx 适配）
│   ├── t3cx/                 # T3 打车签到与福气任务（Qx 适配）
│   ├── pingme/               # PingMe 签到与视频奖励（Qx 适配）
│   ├── midea/                # 美的服务签到（Qx 适配）
│   ├── ymxk/                 # 悦马星空签到（Qx 适配）
│   ├── qqmusic/              # QQ 音乐签到与金币领奖（Qx 适配）
│   ├── wxnwhchd/             # 皖小能/芜湖充换电签到（Qx 适配）
│   ├── wytc/                 # 芜优停车签到与积分任务（Qx 适配）
│   ├── guoquan/              # 锅圈食汇签到与积分任务（Qx 适配）
│   ├── xxcd/                 # 星星充电签到与任务（Qx 适配）
│   ├── laichong/             # 莱充签到与视频任务（Qx 适配）
│   ├── nio/                  # 蔚来签到与惊喜商城（Qx 适配）
│   ├── hongze/               # 洪泽论坛多账号签到（Qx 适配）
│   ├── calshot/              # CalShot 每日打卡（Qx 适配）
│   ├── mixc/                 # 一点万象签到（Qx 适配）
│   ├── nodeseek/             # NS 论坛签到（Qx 适配）
│   ├── lbx/                  # 老百姓大药房签到（Qx 适配）
│   ├── suileyoo/             # 随乐游签到（Qx 适配）
│   ├── ncxs/                 # 奶茶先生签到（Qx 适配）
│   ├── mlnb/                 # 茉莉奶白签到（Qx 适配）
│   ├── pdddk/                # 拼多多打卡签到（Qx 适配，独立于 pdd-checkin）
│   ├── dnshe-renew/          # DNSHE 域名自动续期（免 MITM）
│   ├── leigod-pause/         # 雷神加速器定时暂停
│   ├── ezviz-capture/        # 萤石定时抓拍（免 MITM）
│   ├── exchange-rate/        # 实时汇率小组件（免 MITM）
│   └── yjb-fund/             # 养基宝持仓小组件
└── tests/                    # 18 套独立模块测试 + 1 套 Qx 适配总测试（覆盖 24 个 Qx 模块）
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
| 签到 | `teld` | 特来电签到 | 是 | 每日签到 | [README](modules/teld/README.md) |
| 签到 | `alittle` | 一点点奶茶签到 | 是 | 每日签到 | [README](modules/alittle/README.md) |
| 签到 | `cmcc-sign` | 中国移动签到 | 是 | 每日签到 | [README](modules/cmcc-sign/README.md) |
| 签到 | `wetalk` | WeTalk 签到与视频奖励 | 是 | 每日签到 | [README](modules/wetalk/README.md) |
| 签到 | `t3cx` | T3 打车签到与福气任务 | 是 | 每日签到 | [README](modules/t3cx/README.md) |
| 签到 | `pingme` | PingMe 签到与视频奖励 | 是 | 每日签到 | [README](modules/pingme/README.md) |
| 签到 | `midea` | 美的服务签到 | 是 | 每日签到 | [README](modules/midea/README.md) |
| 签到 | `ymxk` | 悦马星空签到 | 是 | 每日签到 | [README](modules/ymxk/README.md) |
| 签到 | `qqmusic` | QQ 音乐签到与金币领奖 | 是 | 每日签到 | [README](modules/qqmusic/README.md) |
| 签到 | `wxnwhchd` | 皖小能/芜湖充换电签到 | 是 | 每日签到 | [README](modules/wxnwhchd/README.md) |
| 签到 | `wytc` | 芜优停车签到与积分任务 | 是 | 每日签到 | [README](modules/wytc/README.md) |
| 签到 | `guoquan` | 锅圈食汇签到与积分任务 | 是 | 每日签到 | [README](modules/guoquan/README.md) |
| 签到 | `xxcd` | 星星充电签到与任务 | 是 | 每日签到 | [README](modules/xxcd/README.md) |
| 签到 | `laichong` | 莱充签到与视频任务 | 是 | 每日签到 | [README](modules/laichong/README.md) |
| 签到 | `nio` | 蔚来签到与惊喜商城 | 是 | 每日签到 | [README](modules/nio/README.md) |
| 签到 | `hongze` | 洪泽论坛多账号签到 | 是 | 每日签到 | [README](modules/hongze/README.md) |
| 签到 | `calshot` | CalShot 每日打卡 | 是 | 每日签到 | [README](modules/calshot/README.md) |
| 签到 | `mixc` | 一点万象签到 | 是 | 每日签到 | [README](modules/mixc/README.md) |
| 签到 | `nodeseek` | NS 论坛签到 | 是 | 每日签到 | [README](modules/nodeseek/README.md) |
| 签到 | `lbx` | 老百姓大药房签到 | 是 | 每日签到 | [README](modules/lbx/README.md) |
| 签到 | `suileyoo` | 随乐游签到 | 是 | 每日签到 | [README](modules/suileyoo/README.md) |
| 签到 | `ncxs` | 奶茶先生 | 是 | 每日签到 | [README](modules/ncxs/README.md) |
| 签到 | `mlnb` | 茉莉奶白 | 是 | 每日签到 | [README](modules/mlnb/README.md) |
| 签到 | `pdddk` | 拼多多打卡（自动获取 CK） | 是 | 每日签到 | [README](modules/pdddk/README.md) |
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
- **特来电**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/teld/teld.yaml`
- **一点点奶茶**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/alittle/alittle.yaml`
- **中国移动**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/cmcc-sign/cmcc-sign.yaml`
- **WeTalk**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/wetalk/wetalk.yaml`
- **T3 打车**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/t3cx/t3cx.yaml`
- **PingMe**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/pingme/pingme.yaml`
- **美的服务**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/midea/midea.yaml`
- **悦马星空**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/ymxk/ymxk.yaml`
- **QQ 音乐**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/qqmusic/qqmusic.yaml`
- **皖小能/芜湖充换电**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/wxnwhchd/wxnwhchd.yaml`
- **芜优停车**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/wytc/wytc.yaml`
- **锅圈食汇**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/guoquan/guoquan.yaml`
- **星星充电**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/xxcd/xxcd.yaml`
- **莱充**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/laichong/laichong.yaml`
- **蔚来**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/nio/nio.yaml`
- **洪泽论坛**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hongze/hongze.yaml`
- **CalShot**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/calshot/calshot.yaml`
- **一点万象**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/mixc/mixc.yaml`
- **NS 论坛**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/nodeseek/nodeseek.yaml`
- **老百姓大药房**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/lbx/lbx.yaml`
- **随乐游**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/suileyoo/suileyoo.yaml`
- **奶茶先生**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/ncxs/ncxs.yaml`
- **茉莉奶白**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/mlnb/mlnb.yaml`
- **拼多多打卡**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/pdddk/pdddk.yaml`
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

### Star History



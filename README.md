# Egern Modules

个人自维护的 [Egern](https://egernapp.com) 模块仓库，采用 `modules/<slug>/<slug>.{yaml,js}`、`modules/<slug>/README.md`、`tests/<slug>.test.mjs` 的统一结构。共收录 **52 个模块**（**51 个数据模块** + **1 个综合任务总览模块 `checkin-hub`**），其中 49 个数据模块已接入 `checkin-hub` 与 Davflare `#/egern` 三大分区（`gas-price`、`sub-traffic` 为独立小组件模块）：

- **每日签到（44 个）**：河图、华住会、京东、拼多多、淘宝红包、B站、贴吧、V2EX、微博超话、天翼云盘、网易云音乐、老娘舅、提现笔笔省、WorkBuddy、奶茶先生、茉莉奶白、特来电、一点点奶茶、中国移动净化与签到、中国联通净化与签到、WeTalk、T3打车、PingMe、美的服务、悦马星空、拼多多打卡、QQ音乐、皖小能/芜湖充换电、芜优停车、锅圈食汇、星星充电、莱充、蔚来、洪泽论坛、CalShot、一点万象、NS论坛、老百姓大药房、随乐游、卫岗牛奶、晨光牛奶、白帝订奶、活力伊利、无忧行
- **工具与自动化（4 个）**：DNSHE 域名续期、雷神加速器暂停、萤石定时抓拍、订阅流量监控
- **行情与资产（3 个）**：养基宝持仓、实时汇率、全国油价
- **综合总览（1 个）**：`checkin-hub`（免 MITM，分区汇总以上 49 个已接入数据模块；**仅展示已接入 Davflare 或纯本地有数据的模块**）

> 全部 **44 个签到模块**均已统一支持 Egern 原生 YAML 配置、随机时间窗口调度（`qqmusic` 因周期领金币默认 `false`）、Davflare 跨设备同步、计划任务、手动执行、认证失效与网络错误区分、HTML/JSON 状态页及 7 尺寸零 `flex` 状态小组件。全部 **45 个 MITM 数据抓取模块**的变量与获取方式详见 **[环境变量总手册（docs/ENV_VARS.md）](docs/ENV_VARS.md)**。

## 目录

- [目录结构](#目录结构)
- [模块清单](#模块清单)
- [快速导入（Egern 远程模块 URL）](#快速导入egern-远程模块-url)
- [开发与校验](#开发与校验)
- [安全约定](#安全约定)
- [anixuan自用配置](#anixuan自用配置)
- [授权码申请与问题反馈](#授权码申请与问题反馈)
- [致谢](#致谢)
- [免责声明](#免责声明)
- [Star History](#star-history)

## 目录结构

```text
egern-modules/
├── package.json
├── README.md
├── docs/
│   └── ENV_VARS.md           # 全量 43 模块环境变量与获取方式总手册
├── modules/
│   ├── checkin-hub/          # 综合任务总览（43 个数据模块三区汇总，免 MITM）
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
│   ├── cmcc-sign/            # 中国移动净化与签到（Surge 适配）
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
│   ├── weigang/              # 卫岗牛奶签到（Qx 适配）
│   ├── chenguang/            # 晨光牛奶签到（Qx 适配）
│   ├── baidi/                # 白帝订奶签到（Qx 适配）
│   ├── hlyl/                 # 活力伊利签到（Qx 适配）
│   ├── wuyouxing/            # 无忧行签到与每日任务（Qx 适配）
│   ├── unicom/               # 中国联通净化与签到（Surge 适配）
│   ├── txbbs-checkin/        # 提现笔笔省每日领券（微信支付小程序）
│   ├── workbuddy-checkin/    # WorkBuddy 每日签到（免 MITM）
│   ├── dnshe-renew/          # DNSHE 域名自动续期（免 MITM）
│   ├── leigod-pause/         # 雷神加速器定时暂停
│   ├── ezviz-capture/        # 萤石定时抓拍（免 MITM）
│   ├── sub-traffic/          # 订阅流量监控小组件（免 MITM）
│   ├── exchange-rate/        # 实时汇率小组件（免 MITM）
│   ├── gas-price/            # 全国油价小组件（免 MITM）
│   └── yjb-fund/             # 养基宝持仓小组件
└── tests/                    # 20 套独立模块测试 + 1 套 Qx 适配总测试（覆盖 30 个 Qx/Surge 适配模块）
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
| 签到 | `cmcc-sign` | 中国移动净化与签到 | 是 | 每日签到 | [README](modules/cmcc-sign/README.md) |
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
| 签到 | `weigang` | 卫岗牛奶签到 | 是 | 每日签到 | [README](modules/weigang/README.md) |
| 签到 | `chenguang` | 晨光牛奶签到 | 是 | 每日签到 | [README](modules/chenguang/README.md) |
| 签到 | `baidi` | 白帝订奶签到 | 是 | 每日签到 | [README](modules/baidi/README.md) |
| 签到 | `hlyl` | 活力伊利签到 | 是 | 每日签到 | [README](modules/hlyl/README.md) |
| 签到 | `wuyouxing` | 无忧行签到与每日任务 | 是 | 每日签到 | [README](modules/wuyouxing/README.md) |
| 签到 | `unicom` | 中国联通净化与签到 | 是 | 每日签到 | [README](modules/unicom/README.md) |
| 签到 | `txbbs-checkin` | 提现笔笔省每日领券 | 是 | 每日签到 | [README](modules/txbbs-checkin/README.md) |
| 签到 | `workbuddy-checkin` | WorkBuddy 每日签到 | 否 | 每日签到 | [README](modules/workbuddy-checkin/README.md) |
| 工具 | `dnshe-renew` | DNSHE 域名自动续期 | 否 | 工具与自动化 | [README](modules/dnshe-renew/README.md) |
| 工具 | `leigod-pause` | 雷神加速器定时暂停 | 是 | 工具与自动化 | [README](modules/leigod-pause/README.md) |
| 工具 | `ezviz-capture` | 萤石定时抓拍 | 否 | 工具与自动化 | [README](modules/ezviz-capture/README.md) |
| 工具 | `sub-traffic` | 订阅流量监控 | 否 | 独立小组件 | [README](modules/sub-traffic/README.md) |
| 行情 | `yjb-fund` | 养基宝持仓 | 是 | 行情与资产 | [README](modules/yjb-fund/README.md) |
| 行情 | `exchange-rate` | 实时汇率 | 否 | 行情与资产 | [README](modules/exchange-rate/README.md) |
| 行情 | `gas-price` | 全国油价 | 否 | 独立小组件 | [README](modules/gas-price/README.md) |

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
- **中国移动净化与签到**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/cmcc-sign/cmcc-sign.yaml`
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
- **卫岗牛奶**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/weigang/weigang.yaml`
- **晨光牛奶**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/chenguang/chenguang.yaml`
- **白帝订奶**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/baidi/baidi.yaml`
- **活力伊利**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hlyl/hlyl.yaml`
- **无忧行**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/wuyouxing/wuyouxing.yaml`
- **中国联通净化与签到**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/unicom/unicom.yaml`
- **提现笔笔省每日领券**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/txbbs-checkin/txbbs-checkin.yaml`
- **WorkBuddy 每日签到**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/workbuddy-checkin/workbuddy-checkin.yaml`
- **DNSHE 续期**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/dnshe-renew/dnshe-renew.yaml`
- **雷神暂停**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/leigod-pause/leigod-pause.yaml`
- **萤石抓拍**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/ezviz-capture/ezviz-capture.yaml`
- **订阅流量监控**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/sub-traffic/sub-traffic.yaml`
- **养基宝持仓**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/yjb-fund/yjb-fund.yaml`
- **实时汇率**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml`
- **全国油价**：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/gas-price/gas-price.yaml`

## 开发与校验

```bash
npm run check
npm test
```

## 安全约定

- 所有 Cookie、Token、API Key、API Secret 与 Davflare 授权码仅在 Egern 本机环境变量或运行时存储中维护，**绝不写入代码、YAML 或提交至 Git 仓库**。
- 工具类模块（`dnshe-renew`、`leigod-pause`、`ezviz-capture`）、全部 30 个 Qx/Surge 适配签到模块及 `checkin-hub` 仅向 Davflare 上传或缓存脱敏后的状态与业务统计，**绝不上传 Cookie/Token/API Key**。

## anixuan自用配置

作者自用 Egern 配置的脱敏公开版，人人可导入：已移除作者的订阅链接、自用节点、全部模块与 MITM 证书，仅保留策略组结构、通用规则、DNS 与通用设置。导入后把占位订阅换成你自己的订阅链接、在 Egern 里生成自己的 MITM 证书即可使用；各策略组带有正则过滤（filter，如地区分组、排除电信节点等），是按作者订阅的节点命名习惯写的，请按你自己订阅的节点命名自行修改这些正则，否则分组可能筛不到节点。配置不含模块，如需签到等模块可按下方模块清单自行添加。

导入链接：https://raw.githubusercontent.com/Yaniuan/egern-modules/main/anixuan%E8%87%AA%E7%94%A8%E9%85%8D%E7%BD%AE.yaml

## 授权码申请与问题反馈

- **申请 Davflare 同步授权码**：授权码仅用于 Davflare 跨设备同步（`<PREFIX>_SYNC_CODE`），**没有授权码不影响模块正常使用**，抓取、签到、状态页与小组件等本地功能照常可用，只是不同步到 Davflare、综合总览里可能不展示该模块。授权码不公开分发，需要的请通过 [GitHub Issues](https://github.com/Yaniuan/egern-modules/issues) 提 Issue 向作者申请，写明想使用的模块和用途，审核后发放。申请时不要在 Issue 里贴任何真实 Cookie、Token 或其他凭据，发放方式以作者在 Issue 中的回复为准；拿到的授权码请妥善保管，不要转借或公开发布。
- **欢迎提交模块**：欢迎提交其他 Egern 可用模块，一起把仓库做大。可以直接提 Pull Request 新增模块（请遵循仓库统一结构 `modules/<slug>/<slug>.{yaml,js}` + `modules/<slug>/README.md`，提交前跑通 `npm run check` 与 `npm test`，不要在代码里写真实凭据），也可以先提 [Issue](https://github.com/Yaniuan/egern-modules/issues) 说明模块用途和来源，确认后再提交。
- **使用问题反馈**：使用模块时遇到问题（抓取不到登录态、签到失败、状态页或小组件异常等），也请提 [Issue](https://github.com/Yaniuan/egern-modules/issues) 反馈，尽量写清模块名、Egern 与 iOS 版本、复现步骤和报错信息，日志与截图请先脱敏，不要包含真实凭据。

## 致谢

本仓库部分模块在编写与适配过程中参考或直接基于以下开源项目、公共接口与工具，特此致谢：

- **[CMToolbox/CF-Workers-WBDaily](https://github.com/CMToolbox/CF-Workers-WBDaily)**（及 Fork [Yaniuan/CF-Workers-WBDaily](https://github.com/Yaniuan/CF-Workers-WBDaily)）：`workbuddy-checkin` 模块的签到、积分摘要与 `refresh_token` 续期协议参考来源。
- **[Tag36/Surge](https://github.com/Tag36/Surge)**：`cmcc-sign`（中国移动净化与签到）与 `unicom`（中国联通净化与签到）的净化与多账号签到脚本来源（感谢 ccyykk666、ZenmoFeiShi）。
- **[ZenmoFeiShi/Qx（鲸屿 · QX 规则库）](https://github.com/ZenmoFeiShi/Qx)**（规则站：[zenmofeishi.github.io/Qx](https://zenmofeishi.github.io/Qx/)，作者署名：`TG@ZenMoFiShi` / `怎么肥事`）：`laoniangjiu-checkin` 及仓库中全部 25 个 Qx 适配签到模块的原始脚本逻辑与抓取规则来源。
- **[jnlaoshu/MySelf](https://github.com/jnlaoshu/MySelf)**：`gas-price`（全国油价小组件）接口思路与参考脚本来源（`Egern/Widget/GasPrice.js`）。
- **[Harley0214/Egern-widgest-SUBTraffic-monitor](https://github.com/Harley0214/Egern-widgest-SUBTraffic-monitor)**：`sub-traffic`（订阅流量监控小组件）原始脚本与视觉设计来源（`ModernSubTraffic-Egern-Generic.js`）。
- **[Ye-Yu-Mo/yjb-api](https://github.com/Ye-Yu-Mo/yjb-api)**：`yjb-fund`（养基宝持仓小组件）接口协议参考来源。
- **公共免费汇率数据源**（`exchange-rate` 模块）：[ExchangeRate-API（Open Access）](https://open.er-api.com/)、[Frankfurter API](https://frankfurter.dev/) 与 [@fawazahmed0/exchange-api](https://github.com/fawazahmed0/exchange-api)（经由 jsDelivr 分发）。
- **[CryptoJS](https://github.com/brix/crypto-js)**：`guoquan` 原脚本内嵌使用的开源加密算法库。
- **[Egern](https://egernapp.com)**：提供 iOS 模块、HTTPS MITM 与桌面/锁屏小组件运行环境。

所有第三方脚本、接口协议与开源组件均归其原作者或对应组织所有，并应遵循各自仓库声明的许可证及使用条款。

## 免责声明

1. **项目用途**：本仓库提供的全部 Egern 模块、脚本与文档仅用于个人学习、技术研究及自动化配置交流，不以任何商业盈利为目的。
2. **第三方平台规则与账号风险**：部分模块涉及自动签到、任务执行或定时接口请求，可能受到各第三方平台服务条款、风控或反自动化策略的限制，存在任务失败、积分扣除、接口限流、账号冻结或封禁等风险。请在使用前自行评估并承担由此产生的一切后果。
3. **MITM 与个人隐私安全**：需要登录态的模块依赖 HTTPS MITM 在本机捕获 Cookie、Token 或请求参数，相关数据仅保存于使用者本机 Egern 存储（或使用者主动配置并授权的自建同步服务）中。请妥善保管根证书、本机环境变量与同步授权码，切勿在公开 Issue、截图或抓包文件中泄露真实凭据。
4. **第三方脚本版权归属**：本仓库中基于第三方开源项目适配或引用的模块，其原始脚本逻辑、接口定义与版权归原作者所有，本仓库仅维护 Egern 适配层、模块配置清单与说明文档；当前仓库未附带独立的根目录 `LICENSE` 文件，使用任何源自第三方的内容时请一并遵守原作者的许可要求。
5. **服务变更与可用性**：因第三方平台接口调整、风控升级、客户端更新、网络异常或数据源停服等不可控因素导致模块失效、数据延迟或结果偏差的，本仓库不作持续可用性或准确性保证。
6. **使用者责任**：使用者应严格遵守所在地法律法规及目标平台相关协议，不得将本仓库任何内容用于非法用途或超出个人合法授权范围的自动化操作。
7. **侵权联系与处理**：如认为本仓库中的任何内容侵犯了您的合法权益或版权，请通过 [GitHub Issues](https://github.com/Yaniuan/egern-modules/issues) 联系并附上相关权属说明，核实后将第一时间修改或下架处理。

## Star History

<a href="https://www.star-history.com/#Yaniuan/egern-modules&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Yaniuan/egern-modules&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Yaniuan/egern-modules&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Yaniuan/egern-modules&type=Date" />
  </picture>
</a>



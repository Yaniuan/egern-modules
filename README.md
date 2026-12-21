# Egern Modules

个人维护的 [Egern](https://egernapp.com) 独立模块仓库（共 **17** 个模块：1 个总览汇总 + 11 个每日签到 + 3 个自动化工具 + 2 个信息小组件）。每个模块统一按 `modules/<slug>/` 组织、各自拥有独立的 `<slug>.yaml` 导入链接与说明文档，可在 Egern 中**按需单独导入、单独启用和独立配置环境变量**。

## 目录结构

```text
egern-modules/
├── README.md                              # 仓库总览、各模块导入链接与开发说明
├── package.json                           # 全仓脚本语法检查与自动化测试
├── modules/                               # 各独立 Egern 模块目录（互不耦合，共 17 个）
│   ├── bili-checkin/                      # B站每日任务
│   │   ├── bili-checkin.yaml              # Egern 模块配置
│   │   ├── bili-checkin.js                # 抓包、纯 JS WBI 签名与任务脚本
│   │   └── README.md                      # 详细中文说明
│   ├── checkin-hub/                       # 综合任务总览（11 个签到 + 3 个工具分区）
│   │   ├── checkin-hub.yaml               # Egern 模块配置
│   │   ├── checkin-hub.js                 # 只读汇总与跨设备同步小组件脚本
│   │   └── README.md                      # 详细中文说明
│   ├── cloud189-checkin/                  # 天翼云盘自动签到
│   │   ├── cloud189-checkin.yaml          # Egern 模块配置
│   │   ├── cloud189-checkin.js            # OAuth 抓包续期、个人/家庭签到与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── dnshe-renew/                       # DNSHE 域名自动续期（免 MITM）
│   │   ├── dnshe-renew.yaml               # Egern 模块配置
│   │   ├── dnshe-renew.js                 # 临期域名检查续期与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── exchange-rate/                     # 实时汇率
│   │   ├── exchange-rate.yaml             # Egern 模块配置
│   │   ├── exchange-rate.js               # Generic Widget 脚本（ESM）
│   │   └── README.md                      # 详细中文说明
│   ├── ezviz-capture/                     # 萤石定时抓拍（免 MITM）
│   │   ├── ezviz-capture.yaml             # Egern 模块配置
│   │   ├── ezviz-capture.js               # 开放平台抓拍与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── hetune-checkin/                    # 河图每日签到
│   │   ├── hetune-checkin.yaml            # Egern 模块配置
│   │   ├── hetune-checkin.js              # 抓包与签到脚本
│   │   └── README.md                      # 详细中文说明
│   ├── huazhu-checkin/                    # 华住会每日签到
│   │   ├── huazhu-checkin.yaml            # Egern 模块配置
│   │   ├── huazhu-checkin.js              # 抓包、签到与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── jd-checkin/                        # 京东每日签到
│   │   ├── jd-checkin.yaml                # Egern 模块配置
│   │   ├── jd-checkin.js                  # 抓包、京豆+权益中心双签到与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── leigod-pause/                      # 雷神加速器定时暂停
│   │   ├── leigod-pause.yaml              # Egern 模块配置
│   │   ├── leigod-pause.js                # 凭证抓包、定时暂停与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── netease-checkin/                   # 网易云音乐自动签到
│   │   ├── netease-checkin.yaml           # Egern 模块配置
│   │   ├── netease-checkin.js             # 抓包、纯 JS weapi 加密与签到脚本
│   │   └── README.md                      # 详细中文说明
│   ├── pdd-checkin/                       # 拼多多每日签到
│   │   ├── pdd-checkin.yaml               # Egern 模块配置
│   │   ├── pdd-checkin.js                 # 抓包、百亿补贴会员打卡+消费券点亮与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── taobao-hbqd-checkin/               # 淘宝红包每日签到（含淘金币）
│   │   ├── taobao-hbqd-checkin.yaml       # Egern 模块配置
│   │   ├── taobao-hbqd-checkin.js         # 抓包、H5 MTOP 签名、红包/淘金币签到与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── tieba-checkin/                     # 百度贴吧签到
│   │   ├── tieba-checkin.yaml             # Egern 模块配置
│   │   ├── tieba-checkin.js               # 抓包、纯 JS MD5 客户端签名批量签到脚本
│   │   └── README.md                      # 详细中文说明
│   ├── v2ex-checkin/                      # V2EX 每日签到
│   │   ├── v2ex-checkin.yaml              # Egern 模块配置
│   │   ├── v2ex-checkin.js                # 抓包、铜币领取与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── weibo-checkin/                     # 微博超话签到
│   │   ├── weibo-checkin.yaml             # Egern 模块配置
│   │   ├── weibo-checkin.js               # 抓包、超话分页批量签到与状态脚本
│   │   └── README.md                      # 详细中文说明
│   └── yjb-fund/                          # 养基宝持仓
│       ├── yjb-fund.yaml                  # Egern 模块配置
│       ├── yjb-fund.js                    # Generic Widget 脚本
│       ├── yjb-fund-local.yaml            # 本地配置合并示例
│       ├── scripts/preview.mjs            # 零依赖本地可视化预览服务
│       └── README.md                      # 详细中文说明
└── tests/                                 # 一对一模块回归与清单校验测试（共 17 个）
    ├── bili-checkin.test.mjs
    ├── checkin-hub.test.mjs
    ├── cloud189-checkin.test.mjs
    ├── dnshe-renew.test.mjs
    ├── exchange-rate.test.mjs
    ├── ezviz-capture.test.mjs
    ├── hetune-checkin.test.mjs
    ├── huazhu-checkin.test.mjs
    ├── jd-checkin.test.mjs
    ├── leigod-pause.test.mjs
    ├── netease-checkin.test.mjs
    ├── pdd-checkin.test.mjs
    ├── taobao-hbqd-checkin.test.mjs
    ├── tieba-checkin.test.mjs
    ├── v2ex-checkin.test.mjs
    ├── weibo-checkin.test.mjs
    └── yjb-fund.test.mjs
```

> **命名与扩展规范**：新增模块统一使用 `modules/<slug>/<slug>.yaml`、`modules/<slug>/<slug>.js`、`modules/<slug>/README.md` 与 `tests/<slug>.test.mjs`，并将 YAML 中的 `author` 设为 `Yaniuan`、`homepage` 与 `manual` 指向本仓库对应位置。
>
> **签到模块随机时间规范（方案 A，永久默认）**：所有现有及新增每日签到模块统一采用「时间窗口 + 每日随机目标时间 + 秒级抖动」策略：默认 `CHECKIN_CRON: "*/5 8-10 * * *"`，声明 `<PREFIX>_RANDOM_SCHEDULE`（默认 `true`）与 `<PREFIX>_RANDOM_WINDOW`（默认 `"08-11"`）；每日首次触发生成当天随机时间点并附带 `0–14` 秒随机抖动，今日已签或未到点时毫秒级跳过，同时在网页状态页与小组件展示「今日计划 HH:MM 签到」。小组件采用自适应刷新：**今日已签后当日不再刷新（次日 UTC+8 `00:05` 自动刷新恢复待签状态）**，随机窗口开始前等待至窗口开始后 5 分钟刷新，窗口内每 10 分钟刷新一次，窗口结束后仍未签则每 30 分钟刷新一次。
>
> **跨设备授权同步（Davflare，全模块可选）**：全部 **17 个模块**（含「每日签到总览」）均支持填写授权码（`<PREFIX>_SYNC_CODE` 或 `SYNC_CODE`，对应 `*_SYNC_URL` / `SYNC_URL` 默认指向 `https://davflare.anixuan.org`）启用多设备数据同步；其中工具模块（`dnshe-renew`、`leigod-pause`、`ezviz-capture`）**仅上传脱敏后的状态与统计，绝不上传 API Key、Secret、`account_token` 或 `accessToken`**。在自建 Davflare 的「Egern 同步」（`#/egern`）页面生成授权码后填入各设备即可；**留空或授权未通过时保持纯本地 `ctx.storage` 模式**。

---

## 模块列表（各模块独立导入）

| 模块名称 | 标识 (`slug`) | 分类 / 类型 | 功能简介 | 远程导入链接（在 Egern 中单独添加） | 详细文档 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **综合任务总览** | `checkin-hub` | 总览 (`generic` + `http_request` + `widgets`) | 无需 MITM，分区汇总全部 **11 个**签到模块与 **3 个**工具模块（`dnshe-renew`、`leigod-pause`、`ezviz-capture`），统计相互独立，支持本地与 Davflare 跨设备同步 | [`checkin-hub.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/checkin-hub/checkin-hub.yaml) | [查看文档](./modules/checkin-hub/README.md) |
| **河图每日签到** | `hetune-checkin` | 签到 · MITM (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获 `hetune.top` 登录 Cookie、Bearer 访问令牌与刷新令牌，按随机窗口每日自动签到 | [`hetune-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hetune-checkin/hetune-checkin.yaml) | [查看文档](./modules/hetune-checkin/README.md) |
| **华住会每日签到** | `huazhu-checkin` | 签到 · MITM (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获华住会微信小程序 `appgw.huazhu.com` 的 `userToken` Cookie 与 `deviceToken`，支持预检、每日自动签到、网页控制页与状态小组件 | [`huazhu-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/huazhu-checkin/huazhu-checkin.yaml) | [查看文档](./modules/huazhu-checkin/README.md) |
| **京东每日签到** | `jd-checkin` | 签到 · MITM (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获京东 `api.m.jd.com` 的 `pt_key`/`pt_pin`，免 `h5st` 自动完成京豆 + 权益中心每日签到与余额查询，支持网页控制页与状态小组件 | [`jd-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/jd-checkin/jd-checkin.yaml) | [查看文档](./modules/jd-checkin/README.md) |
| **拼多多每日签到** | `pdd-checkin` | 签到 · MITM (`http_request` / `schedule` / `generic`) | 自动捕获拼多多 `PDDAccessToken`/`pdd_user_id`/`ETag` 与消费券入口参数，自动完成百亿补贴会员打卡与消费券点亮 | [`pdd-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/pdd-checkin/pdd-checkin.yaml) | [查看文档](./modules/pdd-checkin/README.md) |
| **淘宝红包每日签到** | `taobao-hbqd-checkin` | 签到 · MITM (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获淘宝红包与淘金币 Cookie，纯 JS H5 MTOP MD5 签名自动刷新 `_m_h5_tk` 并完成红包签到与 H5 淘金币签到/余额查询 | [`taobao-hbqd-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/taobao-hbqd-checkin/taobao-hbqd-checkin.yaml) | [查看文档](./modules/taobao-hbqd-checkin/README.md) |
| **B站每日任务** | `bili-checkin` | 签到 · MITM (`http_request` / `schedule` / `generic`) | 自动捕获 B站 `SESSDATA`/`bili_jct`，纯 JS WBI 签名自动完成观看/分享/直播签到/漫画签到/银瓜子换硬币（可选投币） | [`bili-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/bili-checkin/bili-checkin.yaml) | [查看文档](./modules/bili-checkin/README.md) |
| **百度贴吧签到** | `tieba-checkin` | 签到 · MITM (`http_request` / `schedule` / `generic`) | 自动捕获 `BDUSS`，纯 JS MD5 客户端签名批量签到关注贴吧 | [`tieba-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/tieba-checkin/tieba-checkin.yaml) | [查看文档](./modules/tieba-checkin/README.md) |
| **V2EX 每日签到** | `v2ex-checkin` | 签到 · MITM (`http_request` / `schedule` / `generic`) | 自动捕获 `A2` Cookie，完成每日铜币领取与连签统计 | [`v2ex-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/v2ex-checkin/v2ex-checkin.yaml) | [查看文档](./modules/v2ex-checkin/README.md) |
| **微博超话签到** | `weibo-checkin` | 签到 · MITM (`http_request` / `schedule` / `generic`) | 自动捕获 `gsid` 参数，分页拉取关注超话并批量完成签到 | [`weibo-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/weibo-checkin/weibo-checkin.yaml) | [查看文档](./modules/weibo-checkin/README.md) |
| **天翼云盘自动签到** | `cloud189-checkin` | 签到 · MITM (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获天翼云盘 OAuth 令牌（支持 `refreshToken` 自动续期），自动完成个人与家庭签到及容量查询 | [`cloud189-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/cloud189-checkin/cloud189-checkin.yaml) | [查看文档](./modules/cloud189-checkin/README.md) |
| **网易云音乐自动签到** | `netease-checkin` | 签到 · MITM (`http_request` / `schedule` / `generic`) | 纯 JS `weapi`（AES-128-CBC + RSA）自动完成手机端、网页端（`403` 降级）与云贝签到 | [`netease-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/netease-checkin/netease-checkin.yaml) | [查看文档](./modules/netease-checkin/README.md) |
| **DNSHE 域名自动续期** | `dnshe-renew` | 工具 · 免 MITM (`schedule` / `http_request` / `generic`) | 免 MITM 自动检查 DNSHE 免费域名到期时间，临期域名自动续期，Davflare 仅同步脱敏状态 | [`dnshe-renew.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/dnshe-renew/dnshe-renew.yaml) | [查看文档](./modules/dnshe-renew/README.md) |
| **雷神加速器定时暂停** | `leigod-pause` | 工具 · MITM (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获 `account_token`，每日定时检查并暂停计时防止浪费时长，Davflare 仅同步脱敏状态 | [`leigod-pause.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/leigod-pause/leigod-pause.yaml) | [查看文档](./modules/leigod-pause/README.md) |
| **萤石定时抓拍** | `ezviz-capture` | 工具 · 免 MITM (`schedule` / `http_request` / `generic`) | 免 MITM 调用萤石开放平台 API 定时抓拍摄像头画面并推送链接，Davflare 仅同步脱敏状态 | [`ezviz-capture.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/ezviz-capture/ezviz-capture.yaml) | [查看文档](./modules/ezviz-capture/README.md) |
| **实时汇率** | `exchange-rate` | 小组件 (`generic` + `schedule` + `widgets`) | 多免费免密钥数据源实时汇率看板，支持自适应尺寸/列数、等宽对齐、自定义基准货币、离线缓存回退与近 N 天新高/新低提醒 | [`exchange-rate.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml) | [查看文档](./modules/exchange-rate/README.md) |
| **养基宝持仓** | `yjb-fund` | 小组件 (`generic` + `widgets`) | 在桌面/锁屏小组件展示养基宝全部可用基金持仓、当日涨幅金额与涨跌幅、开休市状态及 Token 鉴权状态 | [`yjb-fund.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/yjb-fund/yjb-fund.yaml) | [查看文档](./modules/yjb-fund/README.md) |

---

## 快速导入链接

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 中，按需要复制对应模块的独立 `.yaml` 链接即可：

### 0. 综合任务总览 (`checkin-hub`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/checkin-hub/checkin-hub.yaml
```

- 适用场景：一个桌面 / 锁屏小组件分区查看全部 **11 个**签到模块（`11/11 已签`）与 **3 个**工具自动化模块（`3/3 正常`：`dnshe-renew`、`leigod-pause`、`ezviz-capture`），两类统计互不干扰。
- 主要功能：无需 MITM，只读本机 `ctx.storage`，可选填入 `CHECKIN_HUB_SYNC_CODE` 从 Davflare 跨设备汇总（支持 `CHECKIN_HUB_UTILITY_MODULES=none` 隐藏工具分区）；提供 `http://checkin-hub.egern/status`（支持 `?format=json`）与 `/refresh` 强刷云端缓存。
- 完整参数见：[modules/checkin-hub/README.md](./modules/checkin-hub/README.md)

### 1. 河图每日签到 (`hetune-checkin`)

> 从原独立仓库 `Yaniuan/hetune-egern-checkin` 迁移而来，保持独立模块结构。

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hetune-checkin/hetune-checkin.yaml
```

- 适用场景：`hetune.top` 会员中心每日自动签到（需开启并信任 `hetune.top` 的 Egern MITM 证书）。
- 主要功能：自动捕获 Cookie、Bearer 访问令牌和刷新令牌；默认开启方案 A 随机时间窗口签到；提供状态页、手动签到与通知测试脚本。
- 详细说明见：[modules/hetune-checkin/README.md](./modules/hetune-checkin/README.md)

### 2. 华住会每日签到 (`huazhu-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/huazhu-checkin/huazhu-checkin.yaml
```

- 适用场景：华住会微信小程序每日自动签到（需开启并信任 `appgw.huazhu.com` 的 Egern MITM 证书）。
- 主要功能：自动合并捕获多段 HTTP/2 Cookie（`userToken`）与 `/game/sign_in` 的 `deviceToken`；每日签到前自动调用 `/game/sign_header` 预检；提供 `https://appgw.huazhu.com/__egern/status` 与 `/checkin` 网页控制页及状态小组件。
- 详细说明见：[modules/huazhu-checkin/README.md](./modules/huazhu-checkin/README.md)

### 3. 京东每日签到 (`jd-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/jd-checkin/jd-checkin.yaml
```

- 适用场景：京东 App 京豆 + 权益中心每日自动签到（需开启并信任 `api.m.jd.com` 的 Egern MITM 证书）。
- 主要功能：自动捕获 `pt_key` 与 `pt_pin`，免 `h5st` 调用京豆签到、权益中心签到与余额查询；提供 `https://api.m.jd.com/__egern/status` 与 `/checkin` 网页控制页及状态小组件。
- 详细说明见：[modules/jd-checkin/README.md](./modules/jd-checkin/README.md)

### 4. 拼多多每日签到 (`pdd-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/pdd-checkin/pdd-checkin.yaml
```

- 适用场景：拼多多 App 百亿补贴会员打卡与消费券点亮每日自动任务（需开启并信任 `m.pinduoduo.net`、`api.pinduoduo.com` 与 `mobile.yangkeduo.com` 的 Egern MITM 证书）。
- 主要功能：自动捕获 `PDDAccessToken`、`pdd_user_id`、`ETag`、可选 `anti-token` 及消费券入口参数；提供 `https://m.pinduoduo.net/__egern/status` 与 `/checkin` 网页控制页及状态小组件。
- 详细说明见：[modules/pdd-checkin/README.md](./modules/pdd-checkin/README.md)

### 5. 淘宝红包每日签到 (`taobao-hbqd-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/taobao-hbqd-checkin/taobao-hbqd-checkin.yaml
```

- 适用场景：淘宝 App 红包签到与 H5 淘金币每日自动签到（需开启并信任 `acs.m.taobao.com` 与 `h5api.m.taobao.com` 的 Egern MITM 证书）。
- 主要功能：自动合并捕获多段 HTTP/2 Cookie 与页面参数，内置纯 JS RFC 1321 MD5 实现通过 H5 MTOP 接口（`appKey=12574478`）自动刷新 `_m_h5_tk`，完成 `mtop.taobao.irises.hbqd.majorpage/1.0/` 红包签到，并集成 H5 淘金币签到（`pcSign4Sync/1.0`）与余额查询（`town.index.get.pc/1.0`，支持 `TAOBAO_COIN_ENABLED` 开关与风控优雅降级）；提供 `https://h5api.m.taobao.com/__egern/status` 与 `/checkin` 网页控制页及状态小组件。
- 详细说明见：[modules/taobao-hbqd-checkin/README.md](./modules/taobao-hbqd-checkin/README.md)

### 6. B站每日任务 (`bili-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/bili-checkin/bili-checkin.yaml
```

- 适用场景：B站每日任务自动化（需开启并信任相关 `bilibili.com` 域名的 Egern MITM 证书）。
- 主要功能：自动捕获 `SESSDATA` / `bili_jct`，纯 JS WBI 签名自动完成观看、分享、直播签到、漫画签到与银瓜子换硬币（可选投币）；默认开启方案 A 随机时间窗口，提供状态页与 7 尺寸小组件。
- 详细说明见：[modules/bili-checkin/README.md](./modules/bili-checkin/README.md)

### 7. 百度贴吧签到 (`tieba-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/tieba-checkin/tieba-checkin.yaml
```

- 适用场景：百度贴吧关注吧批量每日签到（需开启并信任 `tieba.baidu.com` 的 Egern MITM 证书）。
- 主要功能：自动捕获 `BDUSS`，纯 JS MD5 客户端签名批量签到关注贴吧；默认开启方案 A 随机时间窗口，提供 `https://tieba.baidu.com/__egern/status` 与 `/checkin` 控制页及 7 尺寸小组件。
- 详细说明见：[modules/tieba-checkin/README.md](./modules/tieba-checkin/README.md)

### 8. V2EX 每日签到 (`v2ex-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/v2ex-checkin/v2ex-checkin.yaml
```

- 适用场景：V2EX 每日登录铜币领取（需开启并信任 `www.v2ex.com` 的 Egern MITM 证书）。
- 主要功能：自动捕获 `A2` Cookie，解析 `once` 参数完成领取与连签统计；默认开启方案 A 随机时间窗口，提供 `https://www.v2ex.com/__egern/status` 与 `/checkin` 控制页及 7 尺寸小组件。
- 详细说明见：[modules/v2ex-checkin/README.md](./modules/v2ex-checkin/README.md)

### 9. 微博超话签到 (`weibo-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/weibo-checkin/weibo-checkin.yaml
```

- 适用场景：微博关注超话每日批量签到（需开启并信任 `api.weibo.cn` 的 Egern MITM 证书）。
- 主要功能：自动捕获 `gsid` 参数，分页拉取关注超话并批量完成签到；默认开启方案 A 随机时间窗口，提供 `https://api.weibo.cn/__egern/status` 与 `/checkin` 控制页及 7 尺寸小组件。
- 详细说明见：[modules/weibo-checkin/README.md](./modules/weibo-checkin/README.md)

### 10. 天翼云盘自动签到 (`cloud189-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/cloud189-checkin/cloud189-checkin.yaml
```

- 适用场景：天翼云盘个人与家庭空间每日签到（需开启并信任 `cloud.189.cn`、`api.cloud.189.cn`、`open.e.189.cn` 的 Egern MITM 证书）。
- 主要功能：自动捕获 OAuth `accessToken` / `refreshToken` / `sessionKey` 并支持 `refreshToken` 自动续期，完成个人与可选家庭签到及容量查询；提供 `https://cloud.189.cn/__egern/status` 与 `/checkin` 控制页及 7 尺寸小组件。
- 详细说明见：[modules/cloud189-checkin/README.md](./modules/cloud189-checkin/README.md)

### 11. 网易云音乐自动签到 (`netease-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/netease-checkin/netease-checkin.yaml
```

- 适用场景：网易云音乐手机端、网页端与云贝每日签到（需开启并信任 `music.163.com`、`interface.music.163.com` 的 Egern MITM 证书）。
- 主要功能：内置纯 JS `weapi`（AES-128-CBC + 1024-bit RSA）加密，自动捕获 `MUSIC_U`/`__csrf`，支持整串→最小 Cookie 回退与网页端 `403` 风控降级；提供 `https://music.163.com/__egern/status` 与 `/checkin` 控制页及 7 尺寸小组件。
- 详细说明见：[modules/netease-checkin/README.md](./modules/netease-checkin/README.md)

### 12. DNSHE 域名自动续期 (`dnshe-renew`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/dnshe-renew/dnshe-renew.yaml
```

- 适用场景：免 MITM 定时检查 DNSHE 免费域名到期时间并自动续期临期域名。
- 主要功能：在本机 Env 填写 `DNSHE_API_AUTH`（`Key&Secret`），自动跳过 `never_expires` 与 `422 renewal_not_yet_available`；Davflare 同步**仅上传脱敏状态，不上传 API Key/Secret**；提供 `http://dnshe-renew.egern/status` 与 `/renew` 控制页。
- 详细说明见：[modules/dnshe-renew/README.md](./modules/dnshe-renew/README.md)

### 13. 雷神加速器定时暂停 (`leigod-pause`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/leigod-pause/leigod-pause.yaml
```

- 适用场景：定时检查雷神加速器是否仍在计时，未暂停时自动暂停防止浪费时长（需开启并信任 `webapi.leigod.com`、`www.leigod.com` 的 Egern MITM 证书）。
- 主要功能：自动捕获 `account_token`（也支持 `LEIGOD_TOKEN`/`LEIGOD_COOKIE` 手动填写），暂停后二次查询确认；Davflare 同步**仅上传脱敏状态，不上传 `account_token`/Cookie**；提供 `https://webapi.leigod.com/__egern/status` 与 `/pause` 控制页。
- 详细说明见：[modules/leigod-pause/README.md](./modules/leigod-pause/README.md)

### 14. 萤石定时抓拍 (`ezviz-capture`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/ezviz-capture/ezviz-capture.yaml
```

- 适用场景：免 MITM 定时调用萤石开放平台 API（`open.ys7.com`）抓拍摄像头画面并推送照片链接。
- 主要功能：在本机 Env 填写 `EZVIZ_AUTH`（`AppKey&Secret`），自动选取在线摄像头或指定序列号抓拍；Davflare 同步**仅上传脱敏结果与链接，不上传 `AppKey`/`AppSecret`/`accessToken`**；提供 `http://ezviz-capture.egern/status` 与 `/capture` 控制页。
- 详细说明见：[modules/ezviz-capture/README.md](./modules/ezviz-capture/README.md)

### 15. 实时汇率 (`exchange-rate`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml
```

- 适用场景：桌面 / 锁屏快速查看人民币、美元、港币、欧元、日元、英镑等常用货币兑换比例。
- 主要功能：内置 4 个免费免密钥汇率接口自动故障切换、自适应排版与 `Menlo` 等宽列对齐、TTL 本地缓存与离线回退，以及基于 Frankfurter 时间序列与本机日快照的**近 N 天新高/新低提醒**。
- 详细说明见：[modules/exchange-rate/README.md](./modules/exchange-rate/README.md)

### 16. 养基宝持仓 (`yjb-fund`)

> 从原独立仓库 `Yaniuan/egern-yjb-widget` 迁移而来，保持独立模块结构。

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/yjb-fund/yjb-fund.yaml
```

- 适用场景：iOS 桌面 / 锁屏查看养基宝基金持仓当日涨跌金额、涨跌幅、开/休市状态及 Token 验证状态。
- 主要功能：支持 `increase-rate` / 估值 / 净值多行情源回退、A 股节假日休市日历、自适应 `refreshAfter` 刷新调度、全尺寸适配，并支持开启 Egern MITM 后登录养基宝 App **自动捕获** `YJB_TOKEN`（也可在模块 Env 手动填写覆盖）。
- 详细说明见：[modules/yjb-fund/README.md](./modules/yjb-fund/README.md)

---

## 本地开发与验证

需要 Node.js 20+（本仓库在 Node.js `v24.23.0` 验证）：

```bash
npm run check                                 # 检查全部 17 个模块脚本语法
npm test                                      # 运行全部模块单元测试、清单校验与在线冒烟测试
node modules/yjb-fund/scripts/preview.mjs --check   # 校验养基宝 77 组 DSL 预览渲染
```

---

## 免责声明

- **学习与自用目的**：本仓库内所有 Egern 模块与脚本仅供个人学习、技术交流与自用自动化参考，请勿用于任何商业用途或违反法律法规的场景。
- **第三方服务与账号风险**：本仓库与 Egern 官方及各模块涉及的第三方平台/服务无任何关联或授权关系。使用者应自行遵守目标平台的用户协议及相关规定；因目标接口变动、风控策略调整、频繁请求或违规使用导致的账号异常、功能失效或其他损失，均由使用者自行承担。
- **隐私与凭据安全**：涉及 MITM 捕获或手动填写的 Cookie、Token、设备指纹等凭据仅保存在使用者本机 Egern 存储或模块环境变量中，本仓库脚本不会向作者或任何无关第三方上传用户凭据；请妥善保管个人配置与抓包文件，切勿公开分享或提交至公开仓库。
- **数据仅供参考**：实时汇率、基金持仓估值等模块展示的数据来源于第三方接口，可能存在延迟、缓存或误差，仅供参考，不构成任何投资、理财或交易建议。
- **按现状提供**：本仓库代码按“现状（AS IS）”提供，不附带任何明示或暗示的适用性、稳定性或持续维护保证。

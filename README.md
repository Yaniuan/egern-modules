# Egern Modules

个人维护的 [Egern](https://egernapp.com) 独立模块仓库。每个模块统一按 `modules/<slug>/` 组织、各自拥有独立的 `<slug>.yaml` 导入链接与说明文档，可在 Egern 中**按需单独导入、单独启用和独立配置环境变量**。

## 目录结构

```text
egern-modules/
├── README.md                              # 仓库总览、各模块导入链接与开发说明
├── package.json                           # 全仓脚本语法检查与自动化测试
├── modules/                               # 各独立 Egern 模块目录（互不耦合）
│   ├── checkin-hub/                       # 1. 每日签到总览（汇总全部签到模块）
│   │   ├── checkin-hub.yaml               # Egern 模块配置
│   │   ├── checkin-hub.js                 # 只读汇总与跨设备同步小组件脚本
│   │   └── README.md                      # 详细中文说明
│   ├── exchange-rate/                     # 2. 实时汇率
│   │   ├── exchange-rate.yaml             # Egern 模块配置
│   │   ├── exchange-rate.js               # Generic Widget 脚本（ESM）
│   │   └── README.md                      # 详细中文说明
│   ├── hetune-checkin/                    # 2. 河图每日签到
│   │   ├── hetune-checkin.yaml            # Egern 模块配置
│   │   ├── hetune-checkin.js              # 抓包与签到脚本
│   │   └── README.md                      # 详细中文说明
│   ├── huazhu-checkin/                    # 3. 华住会每日签到
│   │   ├── huazhu-checkin.yaml            # Egern 模块配置
│   │   ├── huazhu-checkin.js              # 抓包、签到与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── jd-checkin/                        # 4. 京东每日签到
│   │   ├── jd-checkin.yaml                # Egern 模块配置
│   │   ├── jd-checkin.js                  # 抓包、京豆+权益中心双签到与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── pdd-checkin/                       # 5. 拼多多每日签到
│   │   ├── pdd-checkin.yaml               # Egern 模块配置
│   │   ├── pdd-checkin.js                 # 抓包、百亿补贴会员打卡+消费券点亮与状态脚本
│   │   └── README.md                      # 详细中文说明
│   ├── taobao-hbqd-checkin/               # 6. 淘宝红包每日签到
│   │   ├── taobao-hbqd-checkin.yaml       # Egern 模块配置
│   │   ├── taobao-hbqd-checkin.js         # 抓包、H5 MTOP 签名、签到与状态脚本
│   │   └── README.md                      # 详细中文说明
│   └── yjb-fund/                          # 7. 养基宝持仓
│       ├── yjb-fund.yaml                  # Egern 模块配置
│       ├── yjb-fund.js                    # Generic Widget 脚本
│       ├── yjb-fund-local.yaml            # 本地配置合并示例
│       ├── scripts/preview.mjs            # 零依赖本地可视化预览服务
│       └── README.md                      # 详细中文说明
└── tests/                                 # 一对一模块回归与清单校验测试
    ├── checkin-hub.test.mjs
    ├── exchange-rate.test.mjs
    ├── hetune-checkin.test.mjs
    ├── huazhu-checkin.test.mjs
    ├── jd-checkin.test.mjs
    ├── pdd-checkin.test.mjs
    ├── taobao-hbqd-checkin.test.mjs
    └── yjb-fund.test.mjs
```

> **命名与扩展规范**：新增模块统一使用 `modules/<slug>/<slug>.yaml`、`modules/<slug>/<slug>.js`、`modules/<slug>/README.md` 与 `tests/<slug>.test.mjs`，并将 YAML 中的 `author` 设为 `Yaniuan`、`homepage` 与 `manual` 指向本仓库对应位置。
>
> **签到模块随机时间规范（方案 A，永久默认）**：所有现有及新增每日签到模块统一采用「时间窗口 + 每日随机目标时间 + 秒级抖动」策略：默认 `CHECKIN_CRON: "*/5 8-10 * * *"`，声明 `<PREFIX>_RANDOM_SCHEDULE`（默认 `true`）与 `<PREFIX>_RANDOM_WINDOW`（默认 `"08-11"`）；每日首次触发生成当天随机时间点并附带 `0–14` 秒随机抖动，今日已签或未到点时毫秒级跳过，同时在网页状态页与小组件展示「今日计划 HH:MM 签到」。小组件采用自适应刷新：**今日已签后当日不再刷新（次日 UTC+8 `00:05` 自动刷新恢复待签状态）**，随机窗口开始前等待至窗口开始后 5 分钟刷新，窗口内每 10 分钟刷新一次，窗口结束后仍未签则每 30 分钟刷新一次。
>
> **跨设备授权同步（Davflare，全模块可选）**：全部 8 个模块（含「每日签到总览」）均支持填写授权码（`CHECKIN_HUB_SYNC_CODE` / `HETUNE_SYNC_CODE` / `HUAZHU_SYNC_CODE` / `JD_SYNC_CODE` / `PDD_SYNC_CODE` / `TAOBAO_SYNC_CODE` / `YJB_SYNC_CODE` / `SYNC_CODE`，对应 `*_SYNC_URL` / `SYNC_URL` 默认指向 `https://davflare.anixuan.org`）启用多设备数据同步。在自建 Davflare 的「Egern 同步」（`#/egern`）页面生成授权码后填入各设备即可；**留空或授权未通过时保持纯本地 `ctx.storage` 模式**。

---

## 模块列表（各模块独立导入）

| 模块名称 | 标识 (`slug`) | 类型 | 功能简介 | 远程导入链接（在 Egern 中单独添加） | 详细文档 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **每日签到总览** | `checkin-hub` | 小组件 (`generic` + `widgets`) | 无需 MITM，只读汇总河图、华住会、京东、拼多多、淘宝红包全部签到状态、计划时间与余额摘要，支持本地与 Davflare 授权码跨设备同步 | [`checkin-hub.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/checkin-hub/checkin-hub.yaml) | [查看文档](./modules/checkin-hub/README.md) |
| **实时汇率** | `exchange-rate` | 小组件 + 定时提醒 (`generic` + `schedule` + `widgets`) | 多免费免密钥数据源实时汇率看板，支持自适应尺寸/列数、等宽对齐、自定义基准货币、离线缓存回退与近 N 天新高/新低提醒 | [`exchange-rate.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml) | [查看文档](./modules/exchange-rate/README.md) |
| **河图每日签到** | `hetune-checkin` | MITM + 定时签到 (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获 `hetune.top` 登录 Cookie、Bearer 访问令牌与刷新令牌，并按 Cron 每日自动执行签到 | [`hetune-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hetune-checkin/hetune-checkin.yaml) | [查看文档](./modules/hetune-checkin/README.md) |
| **华住会每日签到** | `huazhu-checkin` | MITM + 定时签到 (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获华住会微信小程序 `appgw.huazhu.com` 的 `userToken` Cookie 与 `deviceToken`，支持预检、每日 Cron 自动签到、网页控制页与状态小组件 | [`huazhu-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/huazhu-checkin/huazhu-checkin.yaml) | [查看文档](./modules/huazhu-checkin/README.md) |
| **京东每日签到** | `jd-checkin` | MITM + 定时签到 (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获京东 `api.m.jd.com` 的 `pt_key`/`pt_pin`，免 `h5st` 自动完成京豆 + 权益中心每日签到与余额查询，支持随机时间窗口、网页控制页与状态小组件 | [`jd-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/jd-checkin/jd-checkin.yaml) | [查看文档](./modules/jd-checkin/README.md) |
| **B站每日任务** | `bili-checkin` | MITM + 定时任务 (`http_request` / `schedule` / `generic`) | 自动捕获 B站 `SESSDATA`/`bili_jct`，纯 JS WBI 签名自动完成观看/分享/直播签到/漫画签到/银瓜子换硬币（可选投币） | [`bili-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/bili-checkin/bili-checkin.yaml) | [查看文档](./modules/bili-checkin/README.md) |
| **百度贴吧签到** | `tieba-checkin` | MITM + 定时签到 (`http_request` / `schedule` / `generic`) | 自动捕获 `BDUSS`，纯 JS MD5 客户端签名批量签到关注贴吧 | [`tieba-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/tieba-checkin/tieba-checkin.yaml) | [查看文档](./modules/tieba-checkin/README.md) |
| **V2EX 每日签到** | `v2ex-checkin` | MITM + 定时签到 (`http_request` / `schedule` / `generic`) | 自动捕获 `A2` Cookie，完成每日铜币领取与连签统计 | [`v2ex-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/v2ex-checkin/v2ex-checkin.yaml) | [查看文档](./modules/v2ex-checkin/README.md) |
| **微博超话签到** | `weibo-checkin` | MITM + 定时签到 (`http_request` / `schedule` / `generic`) | 自动捕获 `gsid` 参数，分页拉取关注超话并批量完成签到 | [`weibo-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/weibo-checkin/weibo-checkin.yaml) | [查看文档](./modules/weibo-checkin/README.md) |
| **天翼云盘自动签到** | `cloud189-checkin` | MITM + 定时签到 (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获天翼云盘 OAuth 令牌（支持 `refreshToken` 自动续期），按随机时间窗口自动完成个人与家庭签到及容量查询 | [`cloud189-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/cloud189-checkin/cloud189-checkin.yaml) | [查看文档](./modules/cloud189-checkin/README.md) |
| **DNSHE 域名自动续期** | `dnshe-renew` | 定时任务 + 小组件 (`schedule` / `http_request` / `generic`) | 免 MITM 自动检查 DNSHE 免费域名到期时间，临期域名自动续期，支持随机时间窗口与脱敏 Davflare 同步 | [`dnshe-renew.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/dnshe-renew/dnshe-renew.yaml) | [查看文档](./modules/dnshe-renew/README.md) |
| **网易云音乐自动签到** | `netease-checkin` | MITM + 定时签到 (`http_request` / `schedule` / `generic`) | 纯 JS `weapi`（AES-128-CBC + RSA）自动完成手机端、网页端（`403` 降级）与云贝签到，支持随机时间窗口与 Davflare 同步 | [`netease-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/netease-checkin/netease-checkin.yaml) | [查看文档](./modules/netease-checkin/README.md) |
| **雷神加速器定时暂停** | `leigod-pause` | MITM + 定时任务 (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获 `account_token`，每日定时检查并暂停计时防止浪费时长，Davflare 仅上传脱敏状态 | [`leigod-pause.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/leigod-pause/leigod-pause.yaml) | [查看文档](./modules/leigod-pause/README.md) |
| **萤石定时抓拍** | `ezviz-capture` | 定时任务 + 小组件 (`schedule` / `http_request` / `generic`) | 免 MITM 调用萤石开放平台 API 定时抓拍摄像头画面并推送链接，Davflare 仅上传脱敏状态 | [`ezviz-capture.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/ezviz-capture/ezviz-capture.yaml) | [查看文档](./modules/ezviz-capture/README.md) |
| **拼多多每日签到** | `pdd-checkin` | MITM + 定时签到 (`http_request` / `schedule` / `generic`) | 自动捕获拼多多 `PDDAccessToken`/`pdd_user_id`/`ETag` 与消费券入口参数，自动完成百亿补贴会员打卡与消费券点亮，支持随机时间窗口、网页控制页与状态小组件 | [`pdd-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/pdd-checkin/pdd-checkin.yaml) | [查看文档](./modules/pdd-checkin/README.md) |
| **淘宝红包每日签到** | `taobao-hbqd-checkin` | MITM + 定时签到 (`http_request` / `http_response` / `schedule` / `generic`) | 自动捕获淘宝红包签到完整 Cookie，通过纯 JS H5 MTOP MD5 签名与 `_m_h5_tk` 自动续签每日签到，提供网页控制页与状态小组件 | [`taobao-hbqd-checkin.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/taobao-hbqd-checkin/taobao-hbqd-checkin.yaml) | [查看文档](./modules/taobao-hbqd-checkin/README.md) |
| **养基宝持仓** | `yjb-fund` | 小组件 (`generic` + `widgets`) | 在桌面/锁屏小组件展示养基宝全部可用基金持仓、当日涨幅金额与涨跌幅、开休市状态及 Token 鉴权状态 | [`yjb-fund.yaml`](https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/yjb-fund/yjb-fund.yaml) | [查看文档](./modules/yjb-fund/README.md) |

---

## 快速导入链接

在 Egern **工具 → 模块 → + → 从链接导入（远程）** 中，按需要复制对应模块的独立 `.yaml` 链接即可：

### 0. 每日签到总览 (`checkin-hub`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/checkin-hub/checkin-hub.yaml
```

- 适用场景：一个桌面 / 锁屏小组件集中查看全部 5 个签到模块的今日状态（`5/5 已签` / `计划 HH:MM` / `异常`）与余额摘要。
- 主要功能：无需 MITM，只读本机 `ctx.storage`，可选填入 `CHECKIN_HUB_SYNC_CODE` 从 Davflare 跨设备汇总；全部已签后当日不再刷新（次日 UTC+8 `00:05` 自动恢复）。
- 完整参数见：[modules/checkin-hub/README.md](./modules/checkin-hub/README.md)

### 1. 实时汇率 (`exchange-rate`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/exchange-rate/exchange-rate.yaml
```

- 适用场景：桌面 / 锁屏快速查看人民币、美元、港币、欧元、日元、英镑等常用货币兑换比例。
- 主要功能：内置 4 个免费免密钥汇率接口（`ExchangeRate-API`、`Currency-API jsDelivr`、`Frankfurter ECB`、`Currency-API CF Pages`）自动故障切换、按币种数量自适应排版与 `Menlo` 等宽列对齐、TTL 本地缓存及离线缓存兜底，以及基于 Frankfurter 时间序列与本机日快照的**近 N 天新高/新低提醒**（历史覆盖不足时不误报）。
- 完整参数与数据来源限制见：[modules/exchange-rate/README.md](./modules/exchange-rate/README.md)

### 2. 河图每日签到 (`hetune-checkin`)

> 从原独立仓库 `Yaniuan/hetune-egern-checkin` 迁移而来，保持独立模块结构。

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hetune-checkin/hetune-checkin.yaml
```

- 适用场景：`hetune.top` 会员中心每日自动签到（需开启并信任 `hetune.top` 的 Egern MITM 证书）。
- 主要功能：自动捕获 Cookie、Bearer 访问令牌和刷新令牌；默认开启随机时间窗口签到（`*/5 8-10 * * *` + `08-11` 随机选点与 `0–14` 秒抖动，支持 `HETUNE_RANDOM_SCHEDULE` 关闭改回固定 Cron）；提供抓取开关、抓取通知、每日签到开关、签到结果通知与「河图 · 通知测试」脚本。
- 使用步骤、凭据说明与排查见：[modules/hetune-checkin/README.md](./modules/hetune-checkin/README.md)

### 3. 华住会每日签到 (`huazhu-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/huazhu-checkin/huazhu-checkin.yaml
```

- 适用场景：华住会微信小程序每日自动签到（需开启并信任 `appgw.huazhu.com` 的 Egern MITM 证书）。
- 主要功能：自动合并捕获多段 HTTP/2 Cookie（`userToken`）与 `/game/sign_in` 的 `deviceToken`；每日签到前自动调用 `/game/sign_header` 预检，未签时请求 `/game/sign_in`；默认开启随机时间窗口签到（`*/5 8-10 * * *` + `08-11` 随机选点与 `0–14` 秒抖动）；提供 `https://appgw.huazhu.com/__egern/status` 与 `/checkin` 网页控制页及桌面状态小组件。
- 使用步骤、环境变量与风控说明见：[modules/huazhu-checkin/README.md](./modules/huazhu-checkin/README.md)

### 4. 京东每日签到 (`jd-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/jd-checkin/jd-checkin.yaml
```

- 适用场景：京东 App 京豆 + 权益中心每日自动签到（需开启并信任 `api.m.jd.com` 的 Egern MITM 证书）。
- 主要功能：自动捕获 `pt_key` 与 `pt_pin`，免 `h5st` 调用 `bff_rightsCenter_interaction`（京豆签到）、`bff_rights_center_index_sign`（权益中心签到）与 `bff_rightsCenter_userInfo`（余额查询）；默认开启随机时间窗口签到（`*/5 8-10 * * *` + `08-11` 随机选点与 `0–14` 秒抖动）；提供 `https://api.m.jd.com/__egern/status` 与 `/checkin` 网页控制页及桌面状态小组件。
- 使用步骤、环境变量与安全说明见：[modules/jd-checkin/README.md](./modules/jd-checkin/README.md)

### 5. 拼多多每日签到 (`pdd-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/pdd-checkin/pdd-checkin.yaml
```

- 适用场景：拼多多 App 百亿补贴会员打卡与消费券点亮每日自动任务（需开启并信任 `m.pinduoduo.net`、`api.pinduoduo.com` 与 `mobile.yangkeduo.com` 的 Egern MITM 证书）。
- 主要功能：自动捕获 `PDDAccessToken`、`pdd_user_id`、`ETag`、可选 `anti-token` 及消费券入口参数（支持从 `brand_activity_subsidy.html` 自动刷新 `encrypt_access_from`）；默认开启随机时间窗口签到（`*/5 8-10 * * *` + `08-11` 随机选点与 `0–14` 秒抖动）；提供 `https://m.pinduoduo.net/__egern/status` 与 `/checkin` 网页控制页及桌面状态小组件。
- 使用步骤、环境变量与安全说明见：[modules/pdd-checkin/README.md](./modules/pdd-checkin/README.md)

### 6. 淘宝红包每日签到 (`taobao-hbqd-checkin`)

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/taobao-hbqd-checkin/taobao-hbqd-checkin.yaml
```

- 适用场景：淘宝 App 红包签到每日自动签到（需开启并信任 `acs.m.taobao.com` 与 `h5api.m.taobao.com` 的 Egern MITM 证书）。
- 主要功能：自动合并捕获多段 HTTP/2 Cookie 与页面参数，内置纯 JS RFC 1321 MD5 实现通过 H5 MTOP 接口（`appKey=12574478`）自动刷新 `_m_h5_tk` 并完成 `mtop.taobao.irises.hbqd.majorpage/1.0/` 签到；默认开启随机时间窗口签到（`*/5 8-10 * * *` + `08-11` 随机选点与 `0–14` 秒抖动）；提供 `https://h5api.m.taobao.com/__egern/status` 与 `/checkin` 网页控制页及桌面状态小组件。
- 使用步骤、环境变量与风控说明见：[modules/taobao-hbqd-checkin/README.md](./modules/taobao-hbqd-checkin/README.md)

### 7. 养基宝持仓 (`yjb-fund`)

> 从原独立仓库 `Yaniuan/egern-yjb-widget` 迁移而来，保持独立模块结构。

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/yjb-fund/yjb-fund.yaml
```

- 适用场景：iOS 桌面 / 锁屏查看养基宝基金持仓当日涨跌金额、涨跌幅、开/休市状态及 Token 验证状态。
- 主要功能：支持 `increase-rate` / 估值 / 净值多行情源回退、A 股节假日休市日历、自适应 `refreshAfter` 刷新调度、全尺寸（Small / Medium / Large / XL / 锁屏）适配，并支持开启 Egern MITM 后登录养基宝 App **自动捕获** `YJB_TOKEN`（也可在模块 Env 手动填写覆盖）。
- 自动捕获说明、全部参数与本地预览见：[modules/yjb-fund/README.md](./modules/yjb-fund/README.md)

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

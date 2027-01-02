# Egern Modules 环境变量与获取方式总手册

本文档对照仓库全部 **44 个模块** 的 `*.yaml` 清单与 `*.js` 源码，梳理各模块的 `env_schema`、`compat_arguments` 及脚本内部注入变量 `MODE`。新增的 Qx 签到适配模块均采用独立前缀配置。

> 所有示例值均为明显的占位格式（如 `demo_token_xxx`、`egc_demo_code_123`），**严禁写入或提交任何真实凭据**。如代码逻辑与某处旧文档不一致，以代码实际读取与校验为准（本次已同步修正 `taobao-hbqd-checkin` 与 `yjb-fund` README 中的遗漏）。

---

## 1. 配置位置、注入方式与生效验证

### 1.1 四类参数及注入位置

| 类型 | 声明位置 | 用户配置入口（Egern App） | 备注 |
| :--- | :--- | :--- | :--- |
| **模块环境变量（`env_schema`）** | `modules/<slug>/<slug>.yaml` 的 `env_schema` | **工具 → 模块 → 点开对应模块 → 环境变量**（自动生成输入框与下拉选择器） | 留空时脚本使用代码默认值；敏感值仅存本机。 |
| **模块兼容参数（`compat_arguments`）** | `modules/<slug>/<slug>.yaml` 的 `compat_arguments` | **工具 → 模块 → 点开对应模块 → 参数** | 目前仅用于 `CHECKIN_CRON` 与 `ALERT_CRON`（标准 5 字段 Cron），通过 `{{{CHECKIN_CRON}}}` 模板注入 `schedule.cron`。 |
| **代码兼容 / 高级变量** | 仅在 JS 中读取（未在远程 YAML 的 `env_schema` 展示） | 本地配置或自定义模块 `env:`（如 `yjb-fund-local.yaml`） | 仅 `yjb-fund` 包含 4 个：`YJB_OPEN_REFRESH_SECONDS`、`YJB_API`、`YJB_API_BASE`、`YJB_SIGNING_SECRET`。 |
| **内部运行模式（`MODE`）** | `scriptings[*].env.MODE` | **无需也不要手动配置** | 由 YAML 自动按脚本绑定注入（如 `capture-request`、`checkin`、`status`、`http-status`、`alert-check` 等）。 |

### 1.2 通用生效验证方法

1. **查看状态页（推荐）**：在 Egern VPN（及对应模块要求的 MITM）开启时，访问模块的 `__egern/status` 地址（追加 `?format=json` 可直接查看脱敏 JSON）。
2. **手动触发验证**：访问 `/__egern/checkin`（工具类为 `/renew`、`/pause`、`/capture`，养基宝为 `/refresh`），确认业务状态与秒级 `数据日期`。
3. **小组件底栏徽标**：已配置 `*_SYNC_CODE` / `SYNC_CODE` 的模块会在桌面小组件底栏显示 `Davflare 已同步` / `Davflare 未授权` / `Davflare 同步`；未配置时保持本地提示。
4. **Davflare Web 验证**：打开 `https://davflare.anixuan.org/#/egern`（或自建 `SYNC_URL`），在对应分区与「已同步模块数据」确认目标模块出现。
5. **总览 Web 验证**：访问 `http://checkin-hub.egern/refresh` 强刷缓存，确认对应模块出现在正确分区。

---

## 2. 多模块共用模式变量 vs 模块专属变量

> **重要机制**：Egern 按模块隔离注入 `ctx.env`，**仓库内没有跨模块全局共享环境变量**；即使多个模块都使用相同用途的配置，也需要分别在各自模块中填写对应前缀的变量名。

### 2.1 全仓统一约定的「共用模式变量」

| 模式变量名 | 适用模块范围 | 默认值 / 不配置时的行为 | 用途与获取方式 |
| :--- | :--- | :--- | :--- |
| `<PREFIX>_SYNC_CODE`（`exchange-rate` 为 `SYNC_CODE`） | 已声明该变量的模块 | 留空 → 纯本地 `ctx.storage` 模式，不发起任何 Davflare 请求 | **Davflare 跨设备同步授权码**。获取：登录自建 Davflare 管理后台 → 左侧 **「Egern 同步」（`#/egern`）** → 点击 **「生成授权码」** → 设置备注与允许模块范围（建议 `*` 或列出所需模块 ID）→ **立即复制仅展示一次的明文**（示例：`egc_demo_code_123`）。 |
| `<PREFIX>_SYNC_URL`（`exchange-rate` 为 `SYNC_URL`） | 已声明该变量的模块 | `https://davflare.anixuan.org` | Davflare 服务基础地址（须为 `http://` 或 `https://`）；仅在填写对应 `*_SYNC_CODE` 后生效。若自建其他域名请统一改为你的地址（示例：`https://davflare.example.com`）。 |
| `<PREFIX>_POLICY`（`exchange-rate` 为 `POLICY`） | 数据模块 | 留空 → 使用 Egern 默认路由/策略 | 填写 Egern 中**已存在的策略组名称**（如 `DIRECT`、`Proxy`、`香港节点`）。获取：Egern App → **策略** 页查看已有组名并精确复制。 |
| `CHECKIN_CRON` / `ALERT_CRON` | 41 个定时模块（`checkin-hub`、`yjb-fund` 无） | 各模块默认值见下方签到表或对应 YAML；工具与行情默认值见各自小节 | 标准 5 字段 Cron（`分 时 日 月 周`），按设备时区运行。旧版随机调度模块须覆盖 `<PREFIX>_RANDOM_WINDOW` 时段。 |
| `<PREFIX>_RANDOM_SCHEDULE` | 全部 38 个签到模块 + `dnshe-renew` + `leigod-pause` | 37 个签到与 DNSHE：`true`；`qqmusic` 与雷神：`false` | `true` 时在随机窗口内随机挑 1 个目标时间点 + `0–14` 秒抖动执行；`false` 时按 Cron 每次触发直接执行（`ezviz-capture` 周期抓拍、`exchange-rate` 极值检查、`yjb-fund`/`checkin-hub` 无 Cron，不适用）。 |
| `<PREFIX>_RANDOM_WINDOW` | 全部 38 个签到模块 + `dnshe-renew` + `leigod-pause` + `checkin-hub` | 签到/DNSHE/总览：`08-11`；雷神：`03-04` | UTC+8 小时区间，格式 `开始小时-结束小时`（`0–24` 整数且开始 < 结束），如 `08-11` 表示 `08:00–10:59`。 |
| `<PREFIX>_CAPTURE` / `YJB_AUTO_CAPTURE` | 有 MITM 凭据抓取的签到模块 + `leigod-pause` + `yjb-fund` | `true` | 开启 MITM 自动抓取凭证开关；关闭后保留已有凭据但不再更新。 |
| `<PREFIX>_CAPTURE_NOTIFY` | 有 MITM 凭据抓取的签到模块 + `leigod-pause` + `yjb-fund` | `true` | 控制凭据抓取状态通知；具体提示策略按模块原生实现。 |
| `<PREFIX>_CHECKIN_ENABLED` / `LEIGOD_PAUSE_ENABLED` / `EZVIZ_CAPTURE_ENABLED` | 签到模块 + 3 个工具 | `true` | 每日定时自动执行总开关（不影响手动脚本或网页触发）。 |
| `<PREFIX>_CHECKIN_NOTIFY` / `LEIGOD_PAUSE_NOTIFY` / `EZVIZ_CAPTURE_NOTIFY` | 签到模块 + 3 个工具 | `true` | 自动/定时执行结果系统通知开关。 |

### 2.2 切勿混淆：同步授权码 vs 第三方业务凭据

| 变量类别 | 示例 | 签发方 | 填写错误后果 |
| :--- | :--- | :--- | :--- |
| **Davflare 同步授权码** | `DNSHE_SYNC_CODE`、`TAOBAO_SYNC_CODE`、`YJB_SYNC_CODE`、`CHECKIN_HUB_SYNC_CODE` | 自建 Davflare `#/egern` | 填错或未授权会导致同步返回 `401`/`403`（自动降级本地，不影响主任务）。 |
| **第三方服务凭据** | `DNSHE_API_AUTH`、`EZVIZ_AUTH`、`YJB_TOKEN`、`JD_COOKIE`、`BILI_COOKIE` 等 | 对应第三方平台/App/开放平台 | 误填为 `*_SYNC_CODE` 会直接报缺少凭据或 HTTP `401`。 |

---

## 3. 脱敏、存储边界与泄露防护要求

1. **本地持久化（`ctx.storage`）**：各模块仅在设备本地存储凭据与运行缓存；环境变量仅保存在本机 Egern 配置中，**绝不写入仓库 JS/YAML/README 或提交至 Git**。
2. **Davflare 云端上传边界**：
   - **会同步登录态以供多设备复用的模块**：原生 12 个签到模块 + `yjb-fund`（仅在你主动填写对应 `*_SYNC_CODE` 且授权码通过验证后上传至你自建的 Davflare）。
   - **仅上传脱敏状态/统计、绝不上传凭据的模块**：30 个 Qx/Surge 适配签到模块、`dnshe-renew`（不上传 API Key/Secret）、`leigod-pause`（不上传 `account_token`/Cookie）、`ezviz-capture`（不上传 `AppKey`/`AppSecret`/`accessToken`）、`exchange-rate`（无凭据）、`checkin-hub`（仅缓存脱敏汇总，不读取/缓存 `YJB_TOKEN` 或任何 Cookie）。
3. **日志、通知、小组件与 Web 页面脱敏**：脚本在报错消息、HTML/JSON 状态页、小组件与通知中均会对已配置密钥、Cookie、Token 与授权码执行 `***` 脱敏，并禁止在截图或反馈中附带完整 Cookie、Token、`.har` 抓包文件。
4. **若怀疑凭据泄露的处理步骤**：
   - **Davflare 授权码**：打开 `#/egern` 点击 **「吊销」**（会自动清除该授权码关联的全部云端缓存），重新生成新授权码。
   - **API Key/Secret（DNSHE、萤石）**：回对应平台控制台删除/重新生成密钥并更新本机 Env。
   - **Cookie / Token（签到、雷神、养基宝）**：在对应 App/网站退出重登使其旧会话失效，再重新抓包捕获。

---

## 4. 全量 43 模块环境变量与获取方式

> 下表中「默认/不配行为」均与代码逻辑及 YAML `default_value` 一一对齐；标注「需要外部前置条件」的项无法由仓库推断，须在对应第三方产品账号/后台自行开通获取。

### 4.1 综合总览（1 个）

#### `checkin-hub`（综合任务总览 · 免 MITM）

- **声明文件**：[checkin-hub.yaml](../modules/checkin-hub/checkin-hub.yaml) / [checkin-hub.js](../modules/checkin-hub/checkin-hub.js)
- **Web 入口**：`http://checkin-hub.egern/status`（`?format=json`）、`http://checkin-hub.egern/refresh`
- **说明**：全部变量均为可选；留空 `CHECKIN_HUB_SYNC_CODE` 时仅读取本机有数据的模块，填写后**仅展示已在 Davflare 有记录的模块**。

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与占位示例 | 用途与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_HUB_MODULES` | 否 | 全部 38 个签到模块 ID | 英文逗号分隔；`jd-checkin,taobao-hbqd-checkin` | 「每日签到」分区候选模块范围；填写模块目录名（slug），不存在的 ID 会被自动忽略；留空回退默认 38 个。 |
| `CHECKIN_HUB_UTILITY_MODULES` | 否 | `dnshe-renew,leigod-pause,ezviz-capture` | 逗号分隔或 `none`；`dnshe-renew` | 「工具与自动化」分区候选范围；填 `none`/`off`/`false`/`0`/`-` 可隐藏该分区。 |
| `CHECKIN_HUB_MARKET_MODULES` | 否 | `yjb-fund,exchange-rate` | 逗号分隔或 `none`；`yjb-fund` | 「行情与资产」分区候选范围；填 `none`/`off`/`false`/`0`/`-` 可隐藏该分区。 |
| `CHECKIN_HUB_TITLE` | 否 | `综合任务总览` | 任意短文本；`我的任务总览` | 自定义桌面小组件与 Web 页面顶部标题。 |
| `CHECKIN_HUB_SYNC_CODE` | 否 | *(留空)* → 纯本地模式 | Davflare 授权码；`egc_demo_hub_123` | 获取：Davflare `#/egern` →「生成授权码」（建议模块范围填 `*`）。填后并发拉取各候选模块脱敏状态。 |
| `CHECKIN_HUB_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅填 `CHECKIN_HUB_SYNC_CODE` 后生效。 |
| `CHECKIN_HUB_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8 小时） | 未全签时控制小组件自适应 `refreshAfter` 节奏。 |

---

### 4.2 每日签到（38 个）

> **通用说明**：全部 **44 个签到模块**均已统一支持 `<PREFIX>_CHECKIN_ENABLED`、`<PREFIX>_CHECKIN_NOTIFY`、`<PREFIX>_RANDOM_SCHEDULE`、`<PREFIX>_RANDOM_WINDOW`（默认 `08-11`）、`<PREFIX>_POLICY`、`<PREFIX>_SYNC_CODE`、`<PREFIX>_SYNC_URL` 与模块参数 `CHECKIN_CRON`（除免 MITM 的 `workbuddy-checkin` 外，其余 43 个亦支持 `<PREFIX>_CAPTURE` / `<PREFIX>_CAPTURE_NOTIFY`）。其中 `qqmusic` 因周期领取金币默认 `QQMUSIC_RANDOM_SCHEDULE=false` 且保留每 5 分钟 Cron，其余 43 个签到模块默认 `RANDOM_SCHEDULE=true` + `CHECKIN_CRON="*/5 8-10 * * *"`。30 个 Qx/Surge 适配模块、`txbbs-checkin` 与 `workbuddy-checkin` 的 Davflare 同步**仅上传脱敏状态与结果（绝不上传 Cookie/Token/Secret）**。除 `mlnb`（`/__egern/mlnb/{status,checkin}`）、`pdddk`（`/__egern/pdddk/{status,checkin}`）`weigang`（`/__egern/weigang/{status,checkin}`）、`chenguang`（`/__egern/chenguang/{status,checkin}`）、`baidi`（`/__egern/baidi/{status,checkin}`）`hlyl`（`/__egern/hlyl/{status,checkin}`）和 `wuyouxing`（`/__egern/wuyouxing/{status,checkin}`）使用独立虚拟路径避免同域名冲突外，其余模块均提供 `/__egern/status` 与 `/__egern/checkin` 入口。

#### 1. `hetune-checkin`（河图每日签到）
- **MITM**：`hetune.top` · **验证入口**：`https://hetune.top/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`HETUNE_CAPTURE`、`HETUNE_CAPTURE_NOTIFY`、`HETUNE_CHECKIN_ENABLED`、`HETUNE_CHECKIN_NOTIFY`、`HETUNE_RANDOM_SCHEDULE`、`HETUNE_RANDOM_WINDOW`、`HETUNE_POLICY`、`HETUNE_SYNC_CODE`、`HETUNE_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式（需河图账号） |
| :--- | :---: | :--- | :--- | :--- |
| `HETUNE_REFRESH_TOKEN` | 否 | *(留空)* → 仅用 MITM 捕获值 | 纯字符串；`rt_demo_hetune_xxx` | 自动：开启 MITM 访问 `hetune.top` 登录或触发 `/api/v1/auth/refresh`。手动备用：浏览器登录 `hetune.top` → F12 → Application → Local Storage → `localStorage.refresh_token`。 |

#### 2. `huazhu-checkin`（华住会每日签到）
- **MITM**：`appgw.huazhu.com` · **验证入口**：`https://appgw.huazhu.com/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`HUAZHU_CAPTURE`、`HUAZHU_CAPTURE_NOTIFY`、`HUAZHU_CHECKIN_ENABLED`、`HUAZHU_CHECKIN_NOTIFY`、`HUAZHU_RANDOM_SCHEDULE`、`HUAZHU_RANDOM_WINDOW`、`HUAZHU_POLICY`、`HUAZHU_SYNC_CODE`、`HUAZHU_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式（需华住会账号/小程序） |
| :--- | :---: | :--- | :--- | :--- |
| `HUAZHU_USER_TOKEN` | 否 | *(留空)* → 仅用 MITM 捕获值 | token 值或 `userToken=demo_xxx` | 自动：微信打开「华住会」小程序 → 会员/签到页（触发 `/game/sign_header`）。手动备用：抓包工具从 `appgw.huazhu.com` 请求头 Cookie 提取 `userToken`。 |
| `HUAZHU_DEVICE_TOKEN` | 否 | *(留空)* → 仅用 MITM 捕获值 | 字符串；`dt_demo_xxx` | 自动：在签到页**手动点击一次「签到」**（触发 `/game/sign_in` query 参数 `deviceToken`）。手动备用：同上抓包提取。 |

#### 3. `jd-checkin`（京东每日签到）
- **MITM**：`api.m.jd.com` · **验证入口**：`https://api.m.jd.com/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`JD_CAPTURE`、`JD_CAPTURE_NOTIFY`、`JD_CHECKIN_ENABLED`、`JD_CHECKIN_NOTIFY`、`JD_RANDOM_SCHEDULE`、`JD_RANDOM_WINDOW`、`JD_POLICY`、`JD_SYNC_CODE`、`JD_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式（需京东账号） |
| :--- | :---: | :--- | :--- | :--- |
| `JD_COOKIE` | 否 | *(留空)* → 仅用 MITM 捕获值 | `pt_key=demo_k; pt_pin=demo_p` | 自动：开启 MITM 打开京东 App →「领京豆 / 权益中心」。手动备用：浏览器登录京东移动版（如 `m.jd.com`）→ F12 → Cookies 提取 `pt_key` 与 `pt_pin` 拼接。 |

#### 4. `pdd-checkin`（拼多多每日签到）
- **MITM**：`m.pinduoduo.net`、`api.pinduoduo.com`、`mobile.yangkeduo.com` · **验证入口**：`https://m.pinduoduo.net/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`PDD_CAPTURE`、`PDD_CAPTURE_NOTIFY`、`PDD_CHECKIN_ENABLED`、`PDD_CHECKIN_NOTIFY`、`PDD_RANDOM_SCHEDULE`、`PDD_RANDOM_WINDOW`、`PDD_POLICY`、`PDD_SYNC_CODE`、`PDD_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式 / 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `PDD_SIGN_ENABLED` | 否 | `true` | `true` / `false` | 是否执行「百亿补贴会员打卡」（抽奖日自动跳过）。 |
| `PDD_LIGHT_ENABLED` | 否 | `true` | `true` / `false` | 是否执行「百亿补贴消费券点亮」（需先进入消费券页捕获入口参数）。 |
| `PDD_COOKIE` | 否 | *(留空)* → 仅用 MITM 捕获值 | Cookie 字符串；`PDDAccessToken=demo_t; pdd_user_id=10001` | 自动：开启 MITM 打开拼多多 App →「百亿补贴 → 会员打卡页」（及消费券页）。手动备用：抓包工具从 `m.pinduoduo.net` / `mobile.yangkeduo.com` 请求头复制 Cookie。*(需拼多多账号)* |

#### 5. `taobao-hbqd-checkin`（淘宝红包每日签到）
- **MITM**：`acs.m.taobao.com`、`h5api.m.taobao.com` · **验证入口**：`https://h5api.m.taobao.com/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`TAOBAO_CAPTURE`、`TAOBAO_CAPTURE_NOTIFY`、`TAOBAO_CHECKIN_ENABLED`、`TAOBAO_CHECKIN_NOTIFY`、`TAOBAO_RANDOM_SCHEDULE`、`TAOBAO_RANDOM_WINDOW`、`TAOBAO_POLICY`、`TAOBAO_SYNC_CODE`、`TAOBAO_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式 / 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `TAOBAO_COIN_ENABLED` | 否 | `true` | `true` / `false` | 红包签到成功后是否调用 H5 淘金币签到与余额查询（遇风控自动降级，不影响红包签到）。 |
| `TAOBAO_COIN_TASKS_ENABLED` | 否 | `true` | `true` / `false` | 淘金币签到成功后是否尝试 H5 日常任务（带步数/时间上限，遇风控自动降级跳过）。 |
| `TAOBAO_COOKIE` | 否 | *(留空)* → 仅用 MITM 捕获值 | 完整 Cookie（需含 `cookie2` 及辅助会话字段） | 自动：开启 MITM 打开淘宝 App「红包签到」页（如需淘金币功能，再打开一次淘金币 H5 页）。手动备用：抓包提取完整 `Cookie` 请求头（仅传 `cookie2` 会报 Session 过期）。*(需淘宝账号)* |

#### 6. `bili-checkin`（B站每日任务）
- **MITM**：`api.bilibili.com`、`api.live.bilibili.com`、`manga.bilibili.com` · **验证入口**：`https://api.bilibili.com/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`BILI_CAPTURE`、`BILI_CAPTURE_NOTIFY`、`BILI_CHECKIN_ENABLED`、`BILI_CHECKIN_NOTIFY`、`BILI_RANDOM_SCHEDULE`、`BILI_RANDOM_WINDOW`、`BILI_POLICY`、`BILI_SYNC_CODE`、`BILI_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式 / 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `BILI_COIN_NUM` | 否 | `0`（不消耗硬币） | `0`–`5` 整数；`0` | 每日自动投币数量，填 `1–5` 才消费硬币换经验。 |
| `BILI_COOKIE` | 否 | *(留空)* → 仅用 MITM 捕获值 | `SESSDATA=demo_s; bili_jct=demo_j` | 自动：开启 MITM 打开 B站 App 或网页。手动备用：浏览器登录 `https://www.bilibili.com` → F12 → Application → Cookies → 复制 `SESSDATA` 与 `bili_jct`。*(需 B站账号)* |

#### 7. `tieba-checkin`（百度贴吧签到）
- **MITM**：`tieba.baidu.com` · **验证入口**：`https://tieba.baidu.com/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`TIEBA_CAPTURE`、`TIEBA_CAPTURE_NOTIFY`、`TIEBA_CHECKIN_ENABLED`、`TIEBA_CHECKIN_NOTIFY`、`TIEBA_RANDOM_SCHEDULE`、`TIEBA_RANDOM_WINDOW`、`TIEBA_POLICY`、`TIEBA_SYNC_CODE`、`TIEBA_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式（需百度贴吧账号） |
| :--- | :---: | :--- | :--- | :--- |
| `TIEBA_BDUSS` | 否 | *(留空)* → 仅用 MITM 捕获值 | 纯值 `demo_bduss` 或含 `BDUSS=` 的 Cookie | 自动：开启 MITM 打开贴吧 App 或 `https://tieba.baidu.com`。手动备用：浏览器登录贴吧 → F12 → Application → Cookies → 复制 `BDUSS`。 |

#### 8. `v2ex-checkin`（V2EX 每日签到）
- **MITM**：`www.v2ex.com` · **验证入口**：`https://www.v2ex.com/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`V2EX_CAPTURE`、`V2EX_CAPTURE_NOTIFY`、`V2EX_CHECKIN_ENABLED`、`V2EX_CHECKIN_NOTIFY`、`V2EX_RANDOM_SCHEDULE`、`V2EX_RANDOM_WINDOW`、`V2EX_POLICY`、`V2EX_SYNC_CODE`、`V2EX_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式（需 V2EX 账号） |
| :--- | :---: | :--- | :--- | :--- |
| `V2EX_COOKIE` | 否 | *(留空)* → 仅用 MITM 捕获值 | `A2=demo_a2_value` | 自动：开启 MITM 访问并登录 `https://www.v2ex.com`。手动备用：浏览器登录 → F12 → Application → Cookies → 复制 `A2`（若直连超时请配 `V2EX_POLICY`）。 |

#### 9. `weibo-checkin`（微博超话签到）
- **MITM**：`api.weibo.cn` · **验证入口**：`https://api.weibo.cn/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`WEIBO_CAPTURE`、`WEIBO_CAPTURE_NOTIFY`、`WEIBO_CHECKIN_ENABLED`、`WEIBO_CHECKIN_NOTIFY`、`WEIBO_RANDOM_SCHEDULE`、`WEIBO_RANDOM_WINDOW`、`WEIBO_POLICY`、`WEIBO_SYNC_CODE`、`WEIBO_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式（需微博账号） |
| :--- | :---: | :--- | :--- | :--- |
| `WEIBO_GSID` | 否 | *(留空)* → 仅用 MITM 捕获值 | 纯值 `gsid_demo_xxx` 或含 `gsid=...` 的 URL | 自动：开启 MITM 打开微博 App 进入「超话」页。手动备用：抓包工具过滤 `api.weibo.cn` 请求 URL 中 `gsid` 参数。 |

#### 10. `cloud189-checkin`（天翼云盘自动签到）
- **MITM**：`cloud.189.cn`、`api.cloud.189.cn`、`open.e.189.cn` · **验证入口**：`https://cloud.189.cn/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`CLOUD189_CAPTURE`、`CLOUD189_CAPTURE_NOTIFY`、`CLOUD189_CHECKIN_ENABLED`、`CLOUD189_CHECKIN_NOTIFY`、`CLOUD189_RANDOM_SCHEDULE`、`CLOUD189_RANDOM_WINDOW`、`CLOUD189_POLICY`、`CLOUD189_SYNC_CODE`、`CLOUD189_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式 / 说明 |
| :--- | :---: | :--- | :--- | :--- |
| `CLOUD189_ACCESS_TOKEN` | 否 | *(留空)* → 仅用 MITM 捕获值 | 字符串；`at_demo_xxx` | 自动：开启 MITM 打开天翼云盘 App/网页登录。手动备用：抓包过滤 `cloud.189.cn` / `open.e.189.cn` 登录或刷新接口响应/请求头提取。*(需天翼云盘账号)* |
| `CLOUD189_REFRESH_TOKEN` | 否 | *(留空)* | 字符串；`rt_demo_xxx` | 同上，用于 `accessToken` 失效时自动续期。 |
| `CLOUD189_SESSION_KEY` | 否 | *(留空)* | 字符串；`sk_demo_xxx` | 同上，辅助会话参数。 |
| `CLOUD189_FAMILIES` | 否 | *(留空)* → 仅执行个人签到 | 英文逗号分隔或 JSON 数组；`我的家庭,家2` | 填写天翼云盘 App 内家庭空间名称以开启家庭签到。 |

#### 11. `netease-checkin`（网易云音乐自动签到）
- **MITM**：`music.163.com`、`interface.music.163.com` · **验证入口**：`https://music.163.com/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`NETEASE_CAPTURE`、`NETEASE_CAPTURE_NOTIFY`、`NETEASE_CHECKIN_ENABLED`、`NETEASE_CHECKIN_NOTIFY`、`NETEASE_RANDOM_SCHEDULE`、`NETEASE_RANDOM_WINDOW`、`NETEASE_POLICY`、`NETEASE_SYNC_CODE`、`NETEASE_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式（需网易云音乐账号） |
| :--- | :---: | :--- | :--- | :--- |
| `NETEASE_COOKIE` | 否 | *(留空)* → 仅用 MITM 捕获值 | `MUSIC_U=demo_mu; __csrf=demo_csrf` 或纯 `MUSIC_U` 值 | 自动：开启 MITM 打开网易云音乐 App 或网页版。手动备用：浏览器登录 `https://music.163.com` → F12 → Application → Cookies → 复制 `MUSIC_U` 与 `__csrf`。 |

#### 12. `laoniangjiu-checkin`（老娘舅每日签到）
- **MITM**：`webapi.qmai.cn`、`qmwebapi.qmai.cn` · **验证入口**：`https://webapi.qmai.cn/__egern/status`、`/checkin`
- **共用参数**：`CHECKIN_CRON`、`LNJ_CAPTURE`、`LNJ_CAPTURE_NOTIFY`、`LNJ_CHECKIN_ENABLED`、`LNJ_CHECKIN_NOTIFY`、`LNJ_RANDOM_SCHEDULE`、`LNJ_RANDOM_WINDOW`、`LNJ_POLICY`、`LNJ_SYNC_CODE`、`LNJ_SYNC_URL`
- **专属变量**：

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 获取方式（需老娘舅小程序账号） |
| :--- | :---: | :--- | :--- | :--- |
| `LNJ_CHECK_GOODS` | 否 | `true` | `true` / `false` | 签到后是否查询积分商城可兑换商品并在通知中列出。 |
| `LNJ_TOKEN` | 否 | *(留空)* → 仅用 MITM 捕获值 | 纯字符串；`lnj_demo_token` | 自动：开启 MITM 打开微信「老娘舅中式快餐」小程序首页。手动备用：抓包过滤 `webapi.qmai.cn/web/` 复制请求头 `Qm-User-Token`。 |
| `LNJ_STORE_ID` | 否 | `32090` | 数字字符串；`32090` | 默认门店 ID（请求头 `store-id`）；自动捕获到新值后优先使用抓取结果。 |
| `LNJ_ACTIVITY_ID` | 否 | `1211599998900015105` | 数字字符串 | 签到活动 ID；如活动升级变动可在此覆写。 |

#### Qx/Surge 适配模块（30 个，均已统一支持随机调度 + Davflare 脱敏同步 + 7 尺寸小组件）

以下 30 个模块均统一包含 `<PREFIX>_CAPTURE`、`<PREFIX>_CAPTURE_NOTIFY`、`<PREFIX>_CHECKIN_ENABLED`、`<PREFIX>_CHECKIN_NOTIFY`、`<PREFIX>_RANDOM_SCHEDULE`、`<PREFIX>_RANDOM_WINDOW`（默认 `08-11`）、`<PREFIX>_POLICY`、`<PREFIX>_SYNC_CODE`、`<PREFIX>_SYNC_URL`（默认 `https://davflare.anixuan.org`）与 `CHECKIN_CRON`。除 `qqmusic` 默认 `RANDOM_SCHEDULE=false` 外，其余 29 个默认 `true` 且 `CHECKIN_CRON="*/5 8-10 * * *"`。

| 模块 | 默认 `CHECKIN_CRON` | 默认随机 | MITM 域名 | 配置前缀 | 状态页 / 立即签到入口 |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `teld`（特来电） | `*/5 8-10 * * *` | `true` | `sgi.teld.cn`、`sgi.teld.cc` | `TELD` | `https://sgi.teld.cn/__egern/status`、`/checkin` |
| `alittle`（一点点奶茶） | `*/5 8-10 * * *` | `true` | `crmapi.alittle-group.cn` | `ALITTLE` | `https://crmapi.alittle-group.cn/__egern/status`、`/checkin` |
| `cmcc-sign`（中国移动净化与签到） | `*/5 8-10 * * *` | `true` | `wx.10086.cn`、`client.app.coc.10086.cn`、`h.app.coc.10086.cn` | `CMCC`（另有 `CMCC_AD_CLEAN_ENABLED`、`CMCC_HIDE_*` 净化开关） | `https://wx.10086.cn/__egern/status`、`/checkin` |
| `wetalk`（WeTalk） | `*/5 8-10 * * *` | `true` | `api.wetalkapp.com` | `WETALK` | `https://api.wetalkapp.com/__egern/status`、`/checkin` |
| `t3cx`（T3 打车） | `*/5 8-10 * * *` | `true` | `passenger.t3go.cn` | `T3` | `https://passenger.t3go.cn/__egern/status`、`/checkin` |
| `pingme`（PingMe） | `*/5 8-10 * * *` | `true` | `api.pingmeapp.net` | `PINGME` | `https://api.pingmeapp.net/__egern/status`、`/checkin` |
| `midea`（美的服务） | `*/5 8-10 * * *` | `true` | `mcsp.midea.com`、`mcsp-api.midea.com` | `MIDEA` | `https://mcsp.midea.com/__egern/status`、`/checkin` |
| `ymxk`（悦马星空） | `*/5 8-10 * * *` | `true` | `appapi.changan-mazda.com.cn` | `YMXK` | `https://appapi.changan-mazda.com.cn/__egern/status`、`/checkin` |
| `qqmusic`（QQ 音乐） | `0,5,10,15,20,25,30,35,40,45,50,55 * * * *` | `false` | `u6.y.qq.com` | `QQMUSIC` | `https://u6.y.qq.com/__egern/status`、`/checkin` |
| `wxnwhchd`（皖小能/芜湖充换电） | `*/5 8-10 * * *` | `true` | `ahzhyy-xcx.ahcce.com`、`ahzhyy.ahcce.com` | `WXNWHCHD` | `https://ahzhyy-xcx.ahcce.com/__egern/status`、`/checkin` |
| `wytc`（芜优停车） | `*/5 8-10 * * *` | `true` | `parking.whcsbc.com` | `WYTC` | `https://parking.whcsbc.com/__egern/status`、`/checkin` |
| `guoquan`（锅圈食汇） | `*/5 8-10 * * *` | `true` | `apigw.zzgqsh.com` | `GUOQUAN` | `https://apigw.zzgqsh.com/__egern/status`、`/checkin` |
| `xxcd`（星星充电） | `*/5 8-10 * * *` | `true` | `gateway.starcharge.com`、`gateway.sccncdn.com` | `XXCD` | `https://gateway.starcharge.com/__egern/status`、`/checkin` |
| `laichong`（莱充） | `*/5 8-10 * * *` | `true` | `saas.laichon.com` | `LAICHONG` | `https://saas.laichon.com/__egern/status`、`/checkin` |
| `nio`（蔚来） | `*/5 8-10 * * *` | `true` | `app.nio.com`、`gateway-front-external.nio.com` | `NIO` | `https://app.nio.com/__egern/status`、`/checkin` |
| `hongze`（洪泽论坛） | `*/5 8-10 * * *` | `true` | `app.hongze.net` | `HONGZE` | `https://app.hongze.net/__egern/status`、`/checkin` |
| `calshot`（CalShot） | `*/5 8-10 * * *` | `true` | `calshotapi.sdtsdt.net` | `CALSHOT` | `https://calshotapi.sdtsdt.net/__egern/status`、`/checkin` |
| `mixc`（一点万象） | `*/5 8-10 * * *` | `true` | `app.mixcapp.com` | `MIXC` | `https://app.mixcapp.com/__egern/status`、`/checkin` |
| `nodeseek`（NS 论坛） | `*/5 8-10 * * *` | `true` | `www.nodeseek.com` | `NODESEEK` | `https://www.nodeseek.com/__egern/status`、`/checkin` |
| `lbx`（老百姓大药房） | `*/5 8-10 * * *` | `true` | `mall.lbxcn.com` | `LBX` | `https://mall.lbxcn.com/__egern/status`、`/checkin` |
| `suileyoo`（随乐游） | `*/5 8-10 * * *` | `true` | `m.suileyoo.com` | `SUILEYOO` | `https://m.suileyoo.com/__egern/status`、`/checkin` |
| `ncxs`（奶茶先生） | `*/5 8-10 * * *` | `true` | `pos.meituan.com`、`rms.meituan.com` | `NCXS`（另支持可选 `NCXS_ARGS`） | `https://pos.meituan.com/__egern/status`、`/checkin` |
| `mlnb`（茉莉奶白） | `*/5 8-10 * * *` | `true` | `webapi.qmai.cn` | `MLNB` | `https://webapi.qmai.cn/__egern/mlnb/status`、`/checkin` |
| `pdddk`（拼多多打卡） | `*/5 8-10 * * *` | `true` | `m.pinduoduo.net`、`api.pinduoduo.com`、`mobile.yangkeduo.com` | `PDDDK` | `https://api.pinduoduo.com/__egern/pdddk/status`、`/checkin` |
| `weigang`（卫岗牛奶） | `*/5 8-10 * * *` | `true` | `uic.youzan.com`、`h5.youzan.com` | `WEIGANG` | `https://h5.youzan.com/__egern/weigang/status`、`/checkin` |
| `chenguang`（晨光牛奶） | `*/5 8-10 * * *` | `true` | `www.tianshangding.net`、`vip.tianshangding.net` | `CHENGUANG`（另支持可选 `CHENGUANG_TARGET` 目标兑换商品） | `https://www.tianshangding.net/__egern/chenguang/status`、`/checkin` |
| `baidi`（白帝订奶） | `*/5 8-10 * * *` | `true` | `h5.youzan.com`、`h5.m.youzan.com`、`shop19400645.m.youzan.com`、`shop19400645.youzan.com` | `BAIDI` | `https://h5.youzan.com/__egern/baidi/status`、`/checkin` |
| `hlyl`（活力伊利） | `*/5 8-10 * * *` | `true` | `msmarket.msx.digitalyili.com` | `HLYL` | `https://msmarket.msx.digitalyili.com/__egern/hlyl/status`、`/checkin` |
| `wuyouxing`（无忧行） | `*/5 8-10 * * *` | `true` | `app.jegotrip.com.cn`、`app3.jegotrip.com.cn` | `WUYOUXING`（另支持可选 `WUYOUXING_COMMENT`/`WUYOUXING_SCOPE`/`WUYOUXING_MAX_PRAISE`） | `https://app3.jegotrip.com.cn/__egern/wuyouxing/status`、`/checkin` |
| `unicom`（中国联通净化与签到） | `*/5 8-10 * * *` | `true` | `m.client.10010.com`、`img.client.10010.com`、`activity.10010.com`、`act.10010.com`、`loginxx.10010.com` | `UNICOM`（另有 `UNICOM_AD_CLEAN_ENABLED`、`UNICOM_HIDE_*` 净化开关） | `https://act.10010.com/__egern/status`、`/checkin` |
| `txbbs-checkin`（提现笔笔省每日领券） | `*/5 8-10 * * *` | `true` | `discount.wxpapp.wechatpay.cn` | `TXBBS`（另支持可选 `TXBBS_SESSION_TOKEN`，Davflare 仅同步脱敏状态） | `https://discount.wxpapp.wechatpay.cn/__egern/status`、`/checkin` |
| `workbuddy-checkin`（WorkBuddy 每日签到） | `*/5 8-10 * * *` | `true` | *(免 MITM)* | `WORKBUDDY`（必填 `WORKBUDDY_TOKEN`，强烈建议 `WORKBUDDY_REFRESH_TOKEN`，可选 `WORKBUDDY_UID`/`WORKBUDDY_ENTERPRISE_ID`/`WORKBUDDY_DOMAIN`） | `http://workbuddy-checkin.egern/status`、`/checkin` |

---

### 4.3 工具与自动化（4 个，Davflare 仅上传脱敏状态、绝不上传密钥/令牌）

#### 1. `dnshe-renew`（DNSHE 域名自动续期 · 免 MITM）
- **Web 入口**：`http://dnshe-renew.egern/status`、`http://dnshe-renew.egern/renew`
- **外部前置条件**：需拥有 DNSHE 账号并在客户区生成 API 密钥；详见 [modules/dnshe-renew/README.md](../modules/dnshe-renew/README.md)。

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 用途与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` *(compat)* | 否 | `*/5 8-10 * * *` | 5 字段 Cron | 配合随机窗口每天轻检一次。 |
| `DNSHE_CHECKIN_ENABLED` | 否 | `true` | `true` / `false` | 自动检查续期开关。 |
| `DNSHE_CHECKIN_NOTIFY` | 否 | `true` | `true` / `false` | 结果通知开关。 |
| `DNSHE_RANDOM_SCHEDULE` | 否 | `true` | `true` / `false` | 随机时间窗口执行开关。 |
| `DNSHE_RANDOM_WINDOW` | 否 | `08-11` | `开始-结束`（UTC+8） | 随机窗口小时区间。 |
| `DNSHE_API_AUTH` | **是（或填下两项）** | *(留空)* → 报 `missing_auth` | `Key&Secret` 或 `Key;Secret`；`cfsd_demo&secret_demo` | 登录 **DNSHE 客户区 → 我的域名管理/免费域名 → API 管理 → 创建 API 密钥**（`Secret` 仅创建时显示一次；具体菜单以当前后台为准）。优先于下两项。 |
| `DNSHE_API_KEY` | 条件必填 | *(留空)* | `cfsd_demo` | 同上，与 `DNSHE_API_SECRET` 配合使用。 |
| `DNSHE_API_SECRET` | 条件必填 | *(留空)* | `secret_demo` | 同上，与 `DNSHE_API_KEY` 配合使用。 |
| `DNSHE_RENEW_DAYS` | 否 | `30` | 整数天数；`30` | 剩余天数 ≤ 该阈值时发起续期（永久域与 `422` 自动跳过）。 |
| `DNSHE_DOMAIN_FILTER` | 否 | *(留空)* → 检查全部子域名 | 完整域名；`sub.example.com` | 仅检查并续期指定的单个子域名。 |
| `DNSHE_POLICY` | 否 | *(留空)* | Egern 策略组名 | 无法直连 `api005.dnshe.com` 时指定策略组。 |
| `DNSHE_SYNC_CODE` | 否 | *(留空)* | `egc_demo_code` | Davflare `#/egern` 授权码（仅同步脱敏结果与统计，**绝不上传 API Key/Secret**）。 |
| `DNSHE_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅填 `DNSHE_SYNC_CODE` 后生效。 |

#### 2. `leigod-pause`（雷神加速器定时暂停 · 需 MITM 或手动 Token）
- **MITM**：`webapi.leigod.com`、`www.leigod.com` · **Web 入口**：`https://webapi.leigod.com/__egern/status`、`/pause`

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 用途与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` *(compat)* | 否 | `0 3 * * *` | 5 字段 Cron | 默认每天凌晨 `03:00` 检查一次。 |
| `LEIGOD_CAPTURE` | 否 | `true` | `true` / `false` | 自动抓取 `account_token` 开关。 |
| `LEIGOD_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 抓取状态通知开关。 |
| `LEIGOD_PAUSE_ENABLED` | 否 | `true` | `true` / `false` | 定时自动暂停开关。 |
| `LEIGOD_PAUSE_NOTIFY` | 否 | `true` | `true` / `false` | 暂停结果通知开关。 |
| `LEIGOD_NOTIFY_ON_NOOP` | 否 | `false` | `true` / `false` | 账号原本已暂停时是否仍发通知。 |
| `LEIGOD_RANDOM_SCHEDULE` | 否 | `false` | `true` / `false` | 是否启用随机窗口（默认关闭）。 |
| `LEIGOD_RANDOM_WINDOW` | 否 | `03-04` | `开始-结束`（UTC+8） | 开启随机窗口时使用。 |
| `LEIGOD_TOKEN` | 条件必填 | *(留空)* → 回退 Cookie/MITM | 纯字符串；`lg_demo_token` | *(需雷神账号)* 自动：MITM 开启时登录网页/客户端。手动：浏览器登录 `https://www.leigod.com/` → F12 → Network 查看 `webapi.leigod.com` 请求体或 Cookie 中的 `account_token`。 |
| `LEIGOD_COOKIE` | 否 | *(留空)* | `account_token=lg_demo_token` | 同上备用 Cookie（脚本自动提取 `account_token`）。 |
| `LEIGOD_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，留空使用默认策略。 |
| `LEIGOD_SYNC_CODE` | 否 | *(留空)* | `egc_demo_code` | Davflare `#/egern` 授权码（**绝不上传 `account_token`/Cookie**）。 |
| `LEIGOD_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅填 `LEIGOD_SYNC_CODE` 后生效。 |

#### 3. `ezviz-capture`（萤石定时抓拍 · 免 MITM）
- **Web 入口**：`http://ezviz-capture.egern/status`、`http://ezviz-capture.egern/capture`
- **外部前置条件**：需拥有萤石开放平台账号、创建应用并绑定在线摄像头。

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 用途与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `CHECKIN_CRON` *(compat)* | 否 | `0 8-20/2 * * *` | 5 字段 Cron | 默认 `08:00–20:00` 每 2 小时抓拍一次。 |
| `EZVIZ_CAPTURE_ENABLED` | 否 | `true` | `true` / `false` | 定时自动抓拍开关。 |
| `EZVIZ_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 抓拍结果通知开关（含图片链接）。 |
| `EZVIZ_AUTH` | **是（或填下两项）** | *(留空)* → 报 `missing_auth` | `AppKey&AppSecret`（或 `;`）；`ez_demo_k&ez_demo_s` | 登录 **[萤石开放平台](https://open.ys7.com)** → 控制台「应用管理 / 我的应用」获取（具体菜单以当前页面为准）。 |
| `EZVIZ_APP_KEY` | 条件必填 | *(留空)* | `ez_demo_k` | 同上，与 `EZVIZ_APP_SECRET` 配合使用。 |
| `EZVIZ_APP_SECRET` | 条件必填 | *(留空)* | `ez_demo_s` | 同上，与 `EZVIZ_APP_KEY` 配合使用。 |
| `EZVIZ_DEVICE_SERIAL` | 否 | *(留空)* → 自动选首台在线设备 | 设备序列号；`C12345678` | 萤石 App 或开放平台设备列表查看。 |
| `EZVIZ_CHANNEL_NO` | 否 | `1` | 正整数；`1` | 摄像头通道号（单摄通常为 `1`）。 |
| `EZVIZ_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，留空使用默认策略。 |
| `EZVIZ_SYNC_CODE` | 否 | *(留空)* | `egc_demo_code` | Davflare `#/egern` 授权码（**绝不上传 `AppKey`/`AppSecret`/`accessToken`**）。 |
| `EZVIZ_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅填 `EZVIZ_SYNC_CODE` 后生效。 |

#### 4. `sub-traffic`（订阅流量监控 · 免 MITM、免 Cron）
- **说明**：仅读取用户填写的订阅 URL 的 `subscription-userinfo` 响应头，支持最多 3 条订阅；**不接入 Davflare**，不将原始订阅链接写入存储或日志。

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 用途与说明 |
| :--- | :---: | :--- | :--- | :--- |
| `SUB_URL_1` | **是** | *(留空)* → 提示待配置 | HTTP(S) URL；`https://example.com/sub?token=demo` | 第 1 条订阅链接（兼容 `url1`/`URL1`/`SUB1_URL`）。 |
| `SUB_NAME_1` | 否 | `订阅 1` | 任意文本 | 第 1 条订阅显示名称（`SUB_NAME_2`/`3` 同理）。 |
| `SUB_PROTOCOL_1` | 否 | `Mixed` | 任意文本；`Clash` / `VLESS` | 底栏协议标识（`SUB_PROTOCOL_2`/`3` 同理）。 |
| `SUB_RESET_1` | 否 | *(留空)* | `1`–`31` 整数 | 每月重置日（UTC+8，`SUB_RESET_2`/`3` 同理）。 |
| `SUB_ACCENT_1` | 否 | `#46D66B` | 十六进制颜色 `#RRGGBB` | 强调色（槽位 2/3 默认 `#7A84E8` / `#58A6FF`）。 |
| `SUB_URL_2` / `SUB_URL_3` | 否 | *(留空)* | HTTP(S) URL | 第 2/3 条订阅链接（中号最多 2 条，大号/超大号最多 3 条）。 |
| `SUB_SHOW` | 否 | *(留空)* → 按槽位顺序 | 逗号分隔序号或名称；`1,3` | 筛选需要展示的订阅。 |
| `SUB_REFRESH_MINUTES` | 否 | `15` | `5`–`1440` 整数 | 建议 WidgetKit 刷新间隔（分钟）。 |
| `SUB_WIDGET_TITLE` | 否 | `流量监控` | 任意文本 | 小组件顶部标题。 |
| `SUB_POLICY` | 否 | *(留空)* | Egern 策略组名 | 请求订阅链接的策略组（留空默认路由）。 |

---

### 4.4 行情与资产（3 个）

#### 1. `yjb-fund`（养基宝持仓）
- **MITM**：`app-api.yangjibao.com` · **Web 入口**：`https://app-api.yangjibao.com/__egern/status`、`/refresh`

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 用途与获取方式 |
| :--- | :---: | :--- | :--- | :--- |
| `YJB_TOKEN` | 条件必填 | *(留空)* → 使用 MITM 捕获值 | 字符串；`yjb_demo_token` | *(需养基宝账号)* 自动：开启 MITM 打开/登录养基宝 App。备用：使用 `yjb_tool.py --sms-login`（详见 [modules/yjb-fund/README.md](../modules/yjb-fund/README.md)）。优先级高于自动捕获。 |
| `YJB_AUTO_CAPTURE` | 否 | `true` | `true` / `false` | 自动捕获开关；若 App 强 SSL Pinning 可关闭并手填 `YJB_TOKEN`。 |
| `YJB_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 捕获结果通知开关。 |
| `YJB_ACCOUNT_ID` | 否 | *(留空)* → 自动选首个基金账户 | 字符串；`acc_demo_01` | 可通过 MITM 自动捕获，多账户时可手填指定。 |
| `YJB_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，留空使用默认策略。 |
| `YJB_SHOW_DAILY_CHANGE_AMOUNT` | 否 | `1` | `1` / `0`（也接受 `true`/`false`） | 是否显示当日涨幅金额。 |
| `YJB_SHOW_DAILY_CHANGE_PCT` | 否 | `1` | `1` / `0`（也接受 `true`/`false`） | 是否显示当日涨幅百分比。 |
| `YJB_MAX_FIELDS` | 否 | `2` | `0` / `1` / `2` | 每只基金最多显示的涨幅字段数（不含基金名）。 |
| `YJB_REFRESH_SECONDS` | 否 | `60` | `15`–`3600` 整数 | 开市建议刷新间隔秒数（延迟/失败时自动缩短至 `30` 秒）。 |
| `YJB_CLOSED_DATES` | 否 | *(留空)* | 逗号分隔日期或区间；`2026-12-25,2027-02-06..2027-02-14` | 接口缺少市场状态字段时补充临时休市日期。 |
| `YJB_FORCE_CLOSED` | 否 | `0` | `0` / `1` | 无显式市场状态字段时强制按休市频率刷新。 |
| `YJB_WIDGET_URL` | 否 | *(留空)* → 不跳转 | URL 或 App Scheme；`https://example.com` | 点击桌面小组件时跳转的地址。 |
| `YJB_SYNC_CODE` | 否 | *(留空)* | `egc_demo_code` | Davflare `#/egern` 授权码（总览 `checkin-hub` 仅读缓存统计，**绝不读取/缓存 `YJB_TOKEN`**）。 |
| `YJB_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅填 `YJB_SYNC_CODE` 后生效。 |
| `YJB_OPEN_REFRESH_SECONDS` *(JS 兼容)* | 否 | 回退 `YJB_REFRESH_SECONDS`（`60`） | `15`–`3600` 整数 | 旧版别名，仅在 `YJB_REFRESH_SECONDS` 未填时生效；不建议新配置使用。 |
| `YJB_API` *(JS 高级)* | 否 | `new` | `new` / `old` | 切回旧版 HTTP 兼容接口需显式设为 `old`（不推荐）。 |
| `YJB_API_BASE` *(JS 高级)* | 否 | 新版 `https://app-api.yangjibao.com`；旧版 `http://browser-plug-api.yangjibao.com` | HTTP(S) 基础地址 | 自建兼容网关时覆盖；普通用户留空即可。 |
| `YJB_SIGNING_SECRET` *(JS 高级)* | 否 | 新版内置默认签名常量；旧版无默认值（需手填） | 字符串 | 留空或填 `""` 时新版自动回退代码内置常量；一般无需配置。 |

#### 2. `exchange-rate`（实时汇率 · 免 MITM、免密钥）
- **说明**：开箱即用，无需注册任何第三方账号或申请 API Key。

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 用途与说明 |
| :--- | :---: | :--- | :--- | :--- |
| `ALERT_CRON` *(compat)* | 否 | `0 9 * * *` | 5 字段 Cron | 每日极值提醒检查时间（按设备时区）。 |
| `BASE_CURRENCY` | 否 | `CNY` | 3 位 ISO 4217 代码；`USD` | 基准/兑换目标货币（支持近 30 种常见货币）。 |
| `CURRENCIES` | 否 | `USD,HKD,EUR,JPY,GBP` | 英文逗号分隔代码 | 展示币种列表，自动去重并排除 `BASE_CURRENCY`。 |
| `DISPLAY_MODE` | 否 | `to_base` | `to_base` / `from_base` | `to_base`：`1 外币 = X 基准`；`from_base`：`1 基准 = X 外币`。 |
| `REFRESH_MINUTES` | 否 | `60` | `5`–`1440` 整数 | 缓存有效期与建议刷新间隔（分钟）。 |
| `WIDGET_TITLE` | 否 | `实时汇率` | 任意文本 | 自定义小组件顶部标题。 |
| `POLICY` | 否 | *(留空)* | Egern 策略组名 | 汇率接口请求策略组（留空默认路由）。 |
| `ALERT_ENABLED` | 否 | `true` | `true` / `false` | 启用近 N 天汇率新高/新低提醒。 |
| `ALERT_LOOKBACK_DAYS` | 否 | `30` | `2`–`365` 整数 | 极值回看窗口天数 `N`（自然日）。 |
| `ALERT_CURRENCIES` | 否 | *(留空)* → 同 `CURRENCIES` | 英文逗号分隔代码 | 仅检查指定币种是否突破极值。 |
| `ALERT_TYPES` | 否 | `both` | `both` / `high` / `low` | 按当前 `DISPLAY_MODE` 判断：`high` 仅新高、`low` 仅新低、`both` 均提醒。 |
| `SYNC_CODE` | 否 | *(留空)* | `egc_demo_code` | Davflare `#/egern` 授权码（同步汇率缓存与历史快照，不含凭据）。 |
| `SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅填 `SYNC_CODE` 后生效。 |

#### 3. `gas-price`（全国油价 · 免 MITM、免密钥）
- **说明**：开箱即用，无需注册账号或申请 API Key；非定时纯行情小组件，无 `CHECKIN_CRON` / 随机时间执行。

| 变量名 | 必填 | 默认值 / 不配行为 | 格式与示例 | 用途与说明 |
| :--- | :---: | :--- | :--- | :--- |
| `GAS_PROVINCE` | 否 | *(留空)* → 按 `GAS_CITY` 自动识别；两者皆空默认 `51` | 省份名或两位编码；`33`、`浙江`、`陕西` | 目标省份（支持 31 省/直辖市/自治区）；与 `GAS_CITY` 冲突时明确报错。 |
| `GAS_CITY` | 否 | *(留空)* → 两者皆空默认 `成都` | 城市/地区名；`金华`、`攀枝花`、`大理` | 自动识别省份、严格匹配多价区及小组件标题；仅填本项即可定位唯一省份。 |
| `GAS_AREA_INDEX` | 否 | *(留空)* → 按 `GAS_CITY` 严格匹配 | 非负整数；`0` | 多价区手动索引（青海价区无地区说明或「贵阳」跨价区等场景使用）。 |
| `GAS_OFFSET_SCALE` | 否 | `1` | 正数；`1` | 涨跌幅系数缩放，通常无需修改。 |
| `GAS_REFRESH_MINUTES` | 否 | `360` | `15`–`1440` 整数 | 本地缓存有效期与建议刷新间隔（分钟）。 |
| `GAS_WIDGET_TITLE` | 否 | *(留空)* → `{地区}油价` | 任意文本 | 自定义小组件顶部标题。 |
| `GAS_POLICY` | 否 | *(留空)* | Egern 策略组名 | 请求油价与预测接口的策略组（留空默认路由）。 |
| `GAS_SYNC_CODE` | 否 | *(留空)* | `egc_demo_code` | Davflare `#/egern` 授权码（仅同步脱敏油价快照）。 |
| `GAS_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅填 `GAS_SYNC_CODE` 后生效。 |

---

## 5. 一致性自检说明

仓库中各模块 `env_schema`、`compat_arguments` 与 JS 源码读取逻辑可通过以下方式核对：

```bash
npm run check
npm test
```

> 新增或修改任何模块环境变量时，请同步更新对应 `modules/<slug>/<slug>.yaml`、`modules/<slug>/README.md` 与本文档 `docs/ENV_VARS.md`。

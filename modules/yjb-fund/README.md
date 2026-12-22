# 养基宝持仓

> 本模块已从独立仓库 `Yaniuan/egern-yjb-widget` 迁移至 [egern-modules](https://github.com/Yaniuan/egern-modules) 作为独立模块维护，可单独通过下方链接导入 Egern 使用。

此仓库目录提供一个独立的 Egern 远程模块，在桌面或锁屏小组件中显示基金名称、当日涨幅金额、当日涨幅、开市/休市状态和 Token 鉴权状态。开市时脚本每次运行都会请求养基宝行情，并将下一次刷新安排在约 60 秒后；组件会明确标注“实时”“部分实时”“数据延迟”“行情源请求失败”或“更新失败”。右上角显示市场状态，桌面组件底部显示“Token 验证成功/失败/验证中”及对应请求时间。单次数据拉取最多等待 55 秒，模块脚本执行超时设为 60 秒，避免多基金行情回退请求被过早丢弃。iOS/Egern 的小组件调度仍可能延迟实际刷新，不能保证秒级更新。

## 远程安装

在 Egern 中打开“工具 → 模块”，点“+”并填写：

- 名称：`养基宝持仓`（可选）
- 文件位置：远程
- URL：`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/yjb-fund/yjb-fund.yaml`
- 更新间隔：留空使用 Egern 默认的 86400 秒，或自行设置
- 启用：打开

保存并启用模块后，有两种方式提供登录凭证：

1. **自动捕获（免手动填写，推荐）**：确认已在 iOS 系统和 Egern 中开启 MITM 并信任 CA 证书（模块会自动声明 `app-api.yangjibao.com`）。保持 Egern VPN 与 MITM 运行，打开并登录养基宝 iOS App（或切换到持仓页触发一次接口请求），脚本会自动捕获 `YJB_TOKEN` 与账户 ID 到 Egern 本机持久化存储，并弹出「养基宝登录态自动获取成功」提示；随后桌面小组件即可自动展示持仓数据。
2. **手动填写（兜底）**：如不方便开启 MITM，或未来养基宝 App 客户端开启了 HTTPS 证书固定（SSL Pinning）导致无法解密请求，可在模块环境变量中手动填写 `YJB_TOKEN`（手填值优先级高于自动捕获）。

新接口所需的固定 `YJB_SIGNING_SECRET` 已放在模块和脚本内，不需要手动填写；`YJB_AUTO_CAPTURE`（默认 `true`）、`YJB_CAPTURE_NOTIFY`（默认 `true`）、`YJB_ACCOUNT_ID`、`YJB_POLICY`、`YJB_REFRESH_SECONDS`、`YJB_CLOSED_DATES`、`YJB_FORCE_CLOSED`、`YJB_WIDGET_URL`、`YJB_SYNC_CODE`（可选，填入 Davflare「Egern 同步」授权码后启用跨设备同步，留空仅本地使用）和 `YJB_SYNC_URL`（默认 `https://davflare.anixuan.org`）为可选项。账户 ID 留空时优先复用自动捕获的账户 ID 或读取账号返回的第一个基金账户（成功读取后缓存账户 ID 以减少重复探测请求），策略组留空时走 Egern 默认策略，`YJB_REFRESH_SECONDS` 可设置开市建议刷新间隔（15–3600 秒，默认 60 秒），`YJB_CLOSED_DATES` / `YJB_FORCE_CLOSED` 可在接口缺少市场状态字段时补充临时休市日期或强制休市回退，`YJB_WIDGET_URL` 可填写点击小组件时打开的 URL 或应用 Scheme（留空则不跳转）。模块文件声明的环境变量会由 Egern 自动生成输入项和下拉选择器。

显示字段可通过模块环境变量控制：`YJB_SHOW_DAILY_CHANGE_AMOUNT` 和 `YJB_SHOW_DAILY_CHANGE_PCT` 使用 `0`/`1`（或 `false`/`true`）分别关闭或开启当日涨幅金额、当日涨幅百分比；`YJB_MAX_FIELDS` 设置每只基金最多显示的涨幅字段数，范围为 `0`–`2`，不含基金名称，默认 `2`。桌面组件页脚只显示 Token 鉴权结果和时间，不再显示字段上限或市场更新时间；市场状态徽章保留在右上角。桌面中号、大号和超大号组件在有可用金额时会在标题下方展示汇总卡片：全量实时时显示“当日涨幅金额”，部分实时只汇总实时行并显示“实时涨幅金额”，休市或数据延迟时显示“最后有效涨幅金额”。小号和锁屏组件会隐藏汇总金额卡片，避免窄空间中的标题、状态和金额互相挤压。例如只显示涨幅百分比可设置金额为 `0`、百分比为 `1`、字段上限为 `1`。

即使模块级 Env 中残留了空的 `YJB_SIGNING_SECRET`，脚本也会自动回退到内置签名常量，避免空值覆盖导致鉴权失败。

添加模块后，打开 Egern 的小组件图库，在“模块小组件”中找到“养基宝持仓”并添加到主屏幕或锁屏。模块里的脚本会通过同仓库的 GitHub Raw 地址加载：
`https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/yjb-fund/yjb-fund.js`

如果已经安装过旧模块，请在模块详情中执行一次刷新/重新保存；无法立即刷新时可删除旧模块后用上面的远程模块配置重新添加。模块脚本 URL 带有版本参数，用于避免 Egern 或网络缓存继续使用旧脚本。

## 凭据与认证

默认使用 HTTPS App API `https://app-api.yangjibao.com`。凭证读取优先级为：**本机模块 Env 中的 `YJB_TOKEN` > MITM 自动捕获并保存在 Egern `ctx.storage` 的本地令牌**。仓库文件不包含账户凭据；捕获与渲染日志及通知中均不会输出真实 Token 原文。脚本不会替你登录或绕过短信验证，只复用你在养基宝 App 登录后的既有凭证。

- **捕获校验与统一通知规则**：
  - **MITM 声明域名**：`app-api.yangjibao.com`。
  - **实际匹配规则（YAML 与脚本一致）**：
    - 请求抓包（`capture-request`）：`^https://app-api\.yangjibao\.com/(?!__egern/)`（提取请求头 `Authorization` 中的令牌及 URL `/fund-accounts/<id>/` 中的 `accountId`，排除 `/__egern/` 虚拟页）。
    - 登录响应抓包（`capture-auth-response`）：`^https://app-api\.yangjibao\.com/.*(?:login|auth)`（从 HTTP `2xx` 且业务码成功 `200`/`0` 的 JSON 响应提取 `token`/`access_token`/`auth_token` 与 `account_id`/`fund_account_id`，原样透传响应体）。
  - **每次访问都会重新抓取并比对**，以 `(tokenHash, accountId)`（`tokenHash = md5(token)`，不存储明文比对到通知状态）判断是否发生变化：
    - 首次捕获或从失效状态恢复 → 保存并弹窗「养基宝登录态自动获取成功」；
    - 令牌哈希与账户 ID 完全一致 → **静默跳过**，不重复写存储、不弹窗；
    - 已有有效登录态下令牌或账户 ID 变化 → 更新存储并弹窗「养基宝登录态已更新」；
    - 请求头格式错误、登录接口返回非 `2xx`/业务错误或存储写入失败 → 明确弹出失败提示，**绝不覆盖已有有效凭证**、不误报成功或更新；
    - 短时间并发重复请求内置 2 秒 `WeakMap` 去重守卫，最多弹窗 1 次。
- **令牌失效自动标记**：使用自动捕获令牌请求持仓遇到 `401`/`403` 时，脚本会立即将本地捕获状态标记为失效并展示「登录令牌已失效」，提示重新打开/登录养基宝 App 自动刷新或手动更新 `YJB_TOKEN`。
- **平台限制说明**：自动捕获依赖 Egern MITM 能正常解密 `app-api.yangjibao.com` 的 HTTPS 流量。如果当前系统未安装/未信任 Egern CA 证书，或者养基宝 iOS App 后续版本启用了强 SSL Pinning（证书绑定）导致 App 内请求被拒，请关闭 `YJB_AUTO_CAPTURE` 并改用下方 `yjb_tool.py --sms-login` 方案手动获取 `YJB_TOKEN`。

组件中的“Token 验证成功”表示本次带 Token 的养基宝 API 请求已经返回可解析的成功响应，并不表示组件会自动替你完成短信登录。缺少 Token 时显示“Token 验证失败 · 未配置”；网络错误、响应解析失败或其他请求错误会显示失败原因和尝试时间；HTTP 401/403 或接口返回对应鉴权错误时显示“Token 验证失败 · 令牌无效 · 时间”。

模块内置的是新 App API 使用的固定签名常量；你的个人 `YJB_TOKEN` 只保存在 Egern 本机。若接口未来更换签名常量，只需更新模块版本。若要让数据请求经指定策略组发出，可设置 `YJB_POLICY` 为现有策略组名称。

## 手动获取 YJB_TOKEN（无法使用 MITM 时的备用方案）

Token 需要通过养基宝 API 工具使用手机号验证码登录获取。请在本机执行：

```bash
git clone https://github.com/Ye-Yu-Mo/yjb-api.git
cd yjb-api
python3 -m pip install requests
python3 yjb_tool.py --sms-login 你的手机号
```

输入短信验证码后，工具会将 Token 保存到 `~/.yjb_token.json`。文件中的 `token` 是要填入 Egern 的值；`timestamp` 只是保存时间记录，不需要填写。可以在本机复制 Token 到剪贴板：

```bash
python3 -c 'import json, pathlib; print(json.loads(pathlib.Path.home().joinpath(".yjb_token.json").read_text())["token"], end="")' | pbcopy
```

然后在 Egern 模块 Env 中粘贴为 `YJB_TOKEN`。不要将该文件、Token 或手机号提交到 GitHub，也不要发送到聊天中。

## 请求与认证

默认使用 `https://app-api.yangjibao.com`。每个请求都使用 Token、模块内置的签名常量和当前 Unix 时间戳计算 `Request-Sign`，并发送 `Authorization: ios:<token>`、`Request-Time`、`Request-Sign`。如你在本机部署了兼容网关，可用 `YJB_API_BASE` 改为该地址；网关仍需按 API 文档验证签名。脚本不会执行登录，也不会收集手机号或验证码。令牌失效时，重新运行短信登录并更新本地环境中的 `YJB_TOKEN`。

脚本默认使用 HTTPS 新接口，并优先请求轻量的 `increase-rate` 行情接口，再按需回退到估值接口；代码保留旧接口兼容分支，但旧接口基于 HTTP，不建议启用。

## 状态与限制

- 尚未配置凭据或请求报错：显示具体的配置/请求状态；单次拉取超过约 55 秒仍未完成时显示“加载中”；若 24 小时内有成功缓存则显示缓存，并标出缓存数据。
- 空账户或无持仓：显示“暂无基金持仓”。
- 每只基金显示可配置的“当日涨幅金额”和“当日涨幅百分比”。金额优先使用行情接口提供的当日涨幅金额，否则按持仓市值与当日涨幅计算；不再展示持有收益或持仓比例。
- 列表按状态分组并按收益排序：绿点项目在上、红点项目居中、灰点项目在下；每组内按当日涨幅金额从高到低排列，金额相同时按涨幅百分比从高到低。开市和休市都使用该排序，缺少收益字段的项目排在所在组末尾，同值时保持原顺序。
- 当两个涨幅字段都关闭，组件会显示“当日涨幅字段已关闭”。每只基金名称前的圆点表示数据状态：开市且本次行情在 10 分钟内更新为绿色，延迟或缓存为红色，完全没有可用行情为灰色；休市时若本次成功取得有效最新净值则显示绿色，否则有其他有效数据时显示红色、无可用数据时显示灰色。休市状态文字仍明确显示“休市 · 最后成功”，不会将净值误标为开市实时行情。
- 开市时右上角会显示“开市 · 实时”“开市 · 部分实时”“开市 · 数据延迟”“开市 · 行情源请求失败”或“开市 · 更新失败”；桌面页脚显示本次 Token 验证结果和对应时间。休市时右上角显示“休市 · 最后成功”，页脚仍显示 Token 验证结果，不会把休市数据标成实时。
- 行情补充按基金逐项读取，但使用最多 3 个并发请求，并对空响应、超时和临时限流自动重试；组件优先读取 `increase-rate` 的 `weighted_increase_rate` 或 `average_increase_rate`，再按需回退到估值、基金概览，最后用历史净值计算最近两日涨幅。这样可以避免一次同时请求多只基金时只成功一部分。若某个行情源连续 3 个基金没有可用字段，会在本次刷新中暂时熔断该源并直接尝试下一个来源；若所有接口都没有返回可计算的字段，该基金仍会显示 `--`，不会把缺失数据伪装成实时值。
- `increase-rate` 对某些基金返回业务码 `1001`（暂无持仓重仓股信息）时会继续尝试其他行情源。`overview` 的有效涨幅位于 `data.nv_info`，脚本读取其中的 `vgszzl`、`time` 和估值日期；基金对象中的 `code` 是基金代码，不会再被误判为 API 错误。若估值日期仍是前一日，仍标为延迟，不会因本次接口请求成功就标为实时。
- 单个 HTTP 请求最多等待 12 秒，单次完整拉取的截止时间为 55 秒，远程和本地示例脚本超时配置为 60 秒。该上限覆盖账户、持仓、批量详情和多行情源回退链路；全部行情源都发生请求异常时，右上角明确显示“开市 · 行情源请求失败”，仍可展示缓存值但状态点保持非实时颜色。若接口请求成功但没有可识别行情字段，则显示“开市 · 数据延迟”。
- 所有可用持仓都会保留在数据模型中。大号、超大号（最多展示 10 只）和持仓较多的中号组件（3–5 只全量展示，超过 5 只展示前 4 只并附“另有 N 只”）使用紧凑卡片列表；小号和锁屏组件受系统可用面积限制，显示首只基金及“另有 N 只”摘要。
- 市场状态按养基宝返回的显式状态字段（`market_status` / `is_open`）优先；缺少状态字段时按中国大陆工作日 `09:30–11:30`、`13:00–15:00` 判断，并内置 2025–2027 年 A 股法定节假日休市日历，同时支持通过 `YJB_CLOSED_DATES`（日期或 `YYYY-MM-DD..YYYY-MM-DD` 区间）和 `YJB_FORCE_CLOSED` 补充临时休市。只要接口返回明确状态，仍以接口为准。
- 小组件刷新由 iOS/Egern 系统调度控制，脚本通过 `refreshAfter` 执行自适应调度：开市全量实时默认每 `60` 秒（可通过 `YJB_REFRESH_SECONDS` 自定义，范围 `15`–`3600` 秒）；若处于部分实时、数据延迟或行情源请求失败，自动缩短为 `30` 秒快速恢复；Token 未配置/失效退避至 `15` 分钟，开市空持仓退避至 `5` 分钟；收盘后净值结算窗口（15:00–21:30）存在未结算净值时按 `5` 分钟检查，其余休市时段按 `15` 分钟检查；仅在非休市工作日临近 `09:30` 或 `13:00` 开盘前自动将 `refreshAfter` 对齐至开盘时刻。

## 实时更新、精度与生命周期优化

- **收益精度与边界保护**：统一使用 `round2` 对称四舍五入并消除 `-0.00` 负零幻影；仅当数值实际舍入为 `0.00` 时标为中性色，微持仓金额归零但百分比不为零时保留真实涨跌方向；按份额计算收益时严格以昨日净值基准估算，避免估值变化后的“二次复利放大”；空白符或纯货币符号（如 `"%"`、`"-¥12.34"`）精准解析且不会误判为 `0`。
- **请求去重与生命周期隔离**：单次运行创建独立 `RunScope`，按请求方法、路径与请求体去重并发请求，并将子请求超时动态钳制在剩余截止时间内；发生超时或执行结束后立即销毁内部定时器并中止迟到回调更新状态；遇到 `code: 1001`（无重仓股信息）直接跳过重试且不触发主行情源熔断。
- **实时预览服务支持 SSE 推送**：`node modules/yjb-fund/scripts/preview.mjs` 启动后默认通过 `/api/stream`（Server-Sent Events）每 3 秒推送行情 Tick 并执行无闪烁原位 DOM 刷新，当 SSE 断开或不可用时自动降级为 `/api/renders` 指数退避轮询，页面隐藏或离开时自动释放连接和定时器。

## 本地配置安装

如果不使用模块管理，可将 `yjb-fund.js` 放在配置文件旁边，并将 `yjb-fund-local.yaml` 中的 `scriptings` 与 `widgets` 两项合并到 Egern 配置。不要同时安装本地条目和远程模块，否则可能产生同名小组件。

## 验证与限制

基金接口字段可能变化。脚本优先读取 `/market/v1/fund/increase-rate` 的实时涨幅字段，必要时回退到 `/market/v1/fund/gz-data`、`/market/v1/fund/overview`，或用 `/market/v1/fund-nav/fund-history-nav` 的最近两条净值计算涨幅；金额优先使用接口返回的当日涨幅金额，否则按持仓市值与当日涨幅计算。行情请求采用限并发与短重试，减少部分基金因接口超时或临时限流而显示空值的情况。组件刷新由 iOS/Egern 系统调度控制。真实账户端到端验证只需要在 Egern 本机填写有效 Token。

## 本次结构与性能优化

- 列表解析兼容 `data.list`、`funds`、`items`、`rows`、`fund_list`、`result` 以及按基金代码键控的对象，减少接口包装变化导致的“空持仓”。
- 基金详情批量请求只提交去重后的基金 ID，但渲染仍保留所有持仓行；行情请求继续限为 3 路并发，避免重复 ID 放大请求量。
- 如果持仓或基金详情明确返回休市，跳过不必要的实时行情回退请求，直接使用已有字段和缓存，降低休市期间的网络负载。
- 行情带有时间戳时会检查 10 分钟新鲜度；过期的实时字段降级为延迟，状态点和右上角市场状态会同步反映。没有时间戳的接口响应仍按接口来源判断，兼容旧版本字段。底部 Token 状态只表示鉴权请求结果，与行情是否实时独立。
- 缓存读写失败不会覆盖成功的接口结果，也不会把可选的存储故障误报为登录或网络错误。
- **统一数据有效期与网页刷新入口**：小组件与内置本地网页视图（`https://app-api.yangjibao.com/__egern/status` 与 `https://app-api.yangjibao.com/__egern/refresh`，均支持 `?format=json`）共用 `loadFundData` 与 `yjb-fund-widget-cache-v2` 内的 `expiresAt` / `ttlSeconds`（沿用 `computeRefreshSeconds` 规则：开市默认 `60s`、休市 `15m`、结算窗口 `5m`，上限 `24h`）。数据未过期时直接复用缓存且不重复抓取；数据过期时，网页视图被动展示过期状态并提示点击「重新抓取」；重新抓取成功后同步更新缓存、数据和更新时间，抓取失败时保留上次成功数据且明确标注「数据已过期」，绝不误标为已刷新或有效。
- 基金批量详情接口属于补充数据源；该接口失败时仍会保留持仓原始名称、金额和行情结果，避免单个元数据接口故障导致整组持仓消失。账户发现和持仓主接口仍需要有效 Token；若这两个主接口失败，则使用 24 小时内缓存，过期后显示更新失败。
- 桌面大号组件显示全部持仓，小号和锁屏组件按系统空间显示首项及摘要；长名称和双字段使用单行缩放，避免挤压和重叠。

仓库附带无外部依赖的回归脚本，可在本地运行：

```bash
node tests/yjb-fund.test.mjs
```

该脚本覆盖各小组件尺寸、休市状态点、`code` 基金代码与 API 响应码区分、`nv_info` 估值回退、慢请求、行情源失败、缓存存储失败隔离、Egern DSL 结构校验、空/错误/禁用字段视觉状态与长名称紧凑排版；Egern 应用内显示仍需安装更新后的远程模块验证。

## 界面美化与本地视觉预览

- 采用深色金融仪表盘视觉体系（`#141926 → #0A0D16` 渐变底板、半透明玻璃卡片边框、带图标的语义状态胶囊与涨跌色调标签），锁屏组件保留系统原生透明材质。
- 优化不同尺寸下的布局层级：中号/大号/超大号展示独立汇总金额卡片，长持仓列表按数量自适应行间距与字号缩放，避免不同分辨率下的溢出和挤压。
- 完善加载中、空持仓、Token 未配置/失效、网络错误、缓存降级提示条以及字段全部关闭时的禁用提示样式，并支持通过 `YJB_WIDGET_URL` 配置点击跳转链接。

仓库内置零依赖的本地可视化预览器，可在浏览器中交互预览全部 7 种小组件尺寸与 11 种状态：

```bash
# 启动本地预览服务（默认 http://127.0.0.1:4173）
node modules/yjb-fund/scripts/preview.mjs

# 仅校验全部 77 组小组件 DSL 结构是否合法
node modules/yjb-fund/scripts/preview.mjs --check

# 生成静态预览页面 preview/index.html
node modules/yjb-fund/scripts/preview.mjs --build
```

## 完整环境变量参数表（`env_schema`）

| 参数名 | 必填 | 默认值 | 格式 / 可选值 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `YJB_TOKEN` | 条件必填 | *(留空)* | 字符串 | 手动覆盖令牌（优先于 MITM 自动捕获）；留空时依赖 MITM 自动捕获。 |
| `YJB_AUTO_CAPTURE` | 否 | `true` | `true` / `false` | 开启 MITM 时自动捕获令牌与账户 ID。 |
| `YJB_CAPTURE_NOTIFY` | 否 | `true` | `true` / `false` | 捕获结果通知开关。 |
| `YJB_ACCOUNT_ID` | 否 | *(留空)* | 字符串 | 留空时默认读取第一个基金账户并缓存。 |
| `YJB_POLICY` | 否 | *(留空)* | Egern 策略组名 | 可选，留空走默认策略。 |
| `YJB_SHOW_DAILY_CHANGE_AMOUNT` | 否 | `1` | `1` / `0` | 是否显示当日涨幅金额。 |
| `YJB_SHOW_DAILY_CHANGE_PCT` | 否 | `1` | `1` / `0` | 是否显示当日涨幅百分比。 |
| `YJB_MAX_FIELDS` | 否 | `2` | `0` / `1` / `2` | 每只基金最多显示的涨幅字段数。 |
| `YJB_REFRESH_SECONDS` | 否 | `60` | `15`–`3600` 整数 | 开市建议刷新间隔秒数。 |
| `YJB_CLOSED_DATES` | 否 | *(留空)* | 日期或区间 | 例：`2026-12-25,2027-02-06..2027-02-14`。 |
| `YJB_FORCE_CLOSED` | 否 | `0` | `0` / `1` | 无市场状态字段时是否强制按休市刷新。 |
| `YJB_WIDGET_URL` | 否 | *(留空)* | URL / Scheme | 点击小组件跳转链接。 |
| `YJB_SYNC_CODE` | 否 | *(留空)* | Davflare 授权码 | 可选，来自 Davflare `#/egern`；留空仅本地使用。 |
| `YJB_SYNC_URL` | 否 | `https://davflare.anixuan.org` | HTTP(S) 基础地址 | 仅填写 `YJB_SYNC_CODE` 后生效。 |

### 代码支持的高级 / 兼容变量（未在远程 YAML `env_schema` 中展示）

| 参数名 | 默认值 / 不配行为 | 格式 / 可选值 | 说明 |
| :--- | :--- | :--- | :--- |
| `YJB_OPEN_REFRESH_SECONDS` | 回退 `YJB_REFRESH_SECONDS`（默认 `60`） | `15`–`3600` 整数 | 旧版别名变量，仅在 `YJB_REFRESH_SECONDS` 未填写时读取。 |
| `YJB_API` | `new` | `new` / `old` | 接口版本切换；切回旧版 HTTP 接口需显式设为 `old`（不推荐）。 |
| `YJB_API_BASE` | 新版 `https://app-api.yangjibao.com`；旧版 `http://browser-plug-api.yangjibao.com` | HTTP(S) 基础地址 | 自建兼容网关时覆盖；普通用户留空即可。 |
| `YJB_SIGNING_SECRET` | 新版自动回退内置默认常量；旧版无默认值 | 字符串 | 新版留空或空字符串都会使用内置签名常量；通常无需填写。 |

> **区别提醒**：`YJB_TOKEN` 是养基宝 App 登录令牌；`YJB_SYNC_CODE` 是 Davflare `#/egern` 跨设备同步授权码。
>
> **模块参数说明**：本模块没有 `compat_arguments`（无 `CHECKIN_CRON` 定时任务，依赖小组件 `refreshAfter` 与 `/__egern/refresh` 按需刷新）；`MODE` 由 YAML 内部自动注入（`capture-request`、`capture-auth-response`、`http-refresh`、`http-status`），无需也不要手动配置。

## 本地存储、Davflare 同步与总览关联

- **本地存储键**：`yjb-fund-widget-cache-v2`、`yjb-fund-auth-v1`、`yjb-fund-capture-notice-v1`、`yjb-fund-sync-status-v1`。
- **总览关联**：已默认纳入 `checkin-hub` **「行情与资产」** 分区（`CHECKIN_HUB_MARKET_MODULES`）与 Davflare `#/egern` 总览；展示基金只数、当日涨跌金额合计与市场状态（`正常` / `休市` / `延迟` / `凭据失效` / `未配置` / `未运行`）。**总览仅读取缓存与状态元数据，绝不读取或缓存 `YJB_TOKEN`**。
- **验证步骤**：访问 `https://app-api.yangjibao.com/__egern/refresh`（或刷新桌面小组件）→ 确认状态页显示持仓与秒级时间 → 如填 `YJB_SYNC_CODE`，在 Davflare `#/egern` 确认 `yjb-fund` 后刷新 `http://checkin-hub.egern/refresh`。

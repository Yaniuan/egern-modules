# 河图 Egern 每日签到模块

> 本模块已从独立仓库 `Yaniuan/hetune-egern-checkin` 迁移至 [egern-modules](https://github.com/Yaniuan/egern-modules) 作为独立模块维护，可单独通过下方链接导入 Egern 使用。

这个模块面向 `hetune.top` 会员中心的每日签到。它会在 Egern 的 HTTPS MITM 流量中保存河图的 Cookie、Bearer 访问令牌和刷新令牌，然后按 Cron 调用：

```text
POST https://hetune.top/api/v1/hetu/member/checkin
```

当前河图网页实际使用浏览器 `localStorage` 中的 `auth_token` / `refresh_token` 生成 `Authorization: Bearer ...` 请求头，因此只抓 Cookie 不足以维持登录态。本模块保留 Cookie 抓取，同时捕获和刷新 Bearer 令牌。

## 安装

在 Egern 中添加模块 URL：

```text
https://raw.githubusercontent.com/Yaniuan/egern-modules/main/modules/hetune-checkin/hetune-checkin.yaml
```

模块和脚本托管在公开仓库中，只有不含个人凭据的代码会公开。

## 文件

- `hetune-checkin.yaml`：Egern 模块配置。
- `hetune-checkin.js`：捕获登录态和执行签到的脚本。

## 使用

1. 确认 Egern 已配置并信任 MITM 证书。模块会声明 `hetune.top` 的 MITM 主机名。
2. 在 Egern 中启用模块。
3. 先在 Egern 的脚本列表手动运行“河图 · 通知测试”。如果没有看到系统通知，先检查 iOS 对 Egern 的通知权限、横幅和通知中心设置。
4. 在 Egern MITM 生效时登录一次河图，或打开会员页触发认证请求。只捕获到访问令牌时，会提示“抓取进行中”；完整令牌对捕获成功后，会提示“抓取完成”。同一状态不会因普通网页请求重复通知；成功的重新登录会重新提示。
5. 默认每天 08:00 按设备本地时间签到。需要修改时间时，在模块参数中把 `CHECKIN_CRON` 改为标准五字段 Cron，例如 `30 9 * * *`。

模块设置页提供四个实际生效的开关：
默认均为开启，保持现有模块行为。

- `自动抓取登录信息`：关闭后停止捕获 Cookie 和令牌，但不会删除已经保存的凭据。
- `抓取状态通知`：关闭后仍捕获登录态，只静默抓取状态提示。
- `每日自动签到`：关闭后计划任务不发起签到请求。
- `签到结果通知`：关闭后签到仍会执行并保存结果，但不发送成功或失败通知。

模块通过 GitHub Raw 加载脚本，因此需要保持仓库公开，或自行改成本地脚本路径。
脚本更新间隔设为 300 秒。模块 YAML 更新后，需在 Egern 中刷新/更新模块，才能加载新增的“通知测试”入口。

## 说明

- 模块不会执行登录、读取账号密码或绕过验证码，只复用当前设备已经建立的登录态。
- 令牌和 Cookie 只写入 Egern 的脚本持久化存储，不写入仓库。
- “河图 · 通知测试”只验证通知链路，不读取账号数据，也不执行签到。
- 抓取进行中和抓取完成状态分别去重；认证响应失败不会报告抓取成功。
- 若刷新令牌失效，打开会员页重新登录一次即可重新捕获。
- 站点接口或认证方式变化时，签到可能需要同步调整。

## 排查

- 通知测试也不显示：检查 iOS 设置中的 Egern 通知权限，并确认横幅或通知中心至少启用一种显示方式。
- 通知测试显示、抓取提示不显示：确认 Egern MITM 正在运行、`hetune.top` 证书已信任，并在 Egern 请求记录中确认访问会员页时命中了河图脚本。
- 只出现“抓取进行中”：访问令牌已捕获，但刷新令牌还没在成功的认证/刷新流程中捕获；保持登录并再次访问会员页，或重新登录一次。
- 修改后仍像旧版本：在 Egern 中刷新模块；脚本文件的自动更新间隔为 5 分钟。
- 截图或日志不要包含 Cookie、访问令牌或刷新令牌。

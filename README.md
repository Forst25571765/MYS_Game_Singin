# 米游社、米家云游戏签到脚本 (Node.js 版) - 支持多账号 (崩铁 & 原神)

## 简介
本项目是一个用于自动签到米游社、云崩铁、云原神的 Node.js 脚本。支持多账号，并可本地部署或通过 GitHub Actions 自动运行。

## 功能特性
- **多账号支持**: 同时支持多个账号的签到。
- **本地部署**: 可以在本地或服务器上运行脚本。
- **GitHub Actions 部署**: 可以通过 GitHub Actions 定期自动运行签到任务。

## 免责声明
本脚本仅供交流测试使用。因使用本脚本而产生的任何问题，作者概不负责。官方可能更改接口导致脚本失效，脚本失效会尽快更新，但不保证第一时间。请低调使用，如有不同意，请关闭并停止使用。

## 获取 Cookie 方式 - 米游社签到必需

1. **打开浏览器**:
   - 打开浏览器；需要重新获取凭证时，也可以使用独立的无痕窗口登录。
   
2. **重新登录米哈游账号中心**:
   - 优先访问 [米哈游账号中心](https://user.mihoyo.com/) 并完成登录，获取 `.mihoyo.com` 的新会话；原神和崩铁 Cookie 通用。
   - [米游社社区](https://www.miyoushe.com/ys/) 使用的 `.miyoushe.com` 是另一套 Cookie。不要混合两个域名的同名字段；不要仅凭社区页面仍显示已登录就认定游戏签到凭证有效。
   
3. **获取完整 Cookie**:
   - 按下键盘上的 `F12` 或右键点击页面选择“检查”，打开开发者工具。
   - 切换到 **Network**，刷新已登录的页面，选中发送到 `mihoyo.com` 子域名、且请求头含有 `cookie_token_v2` 的账号接口请求。
   - 从 **Request Headers** 复制完整的 `Cookie` 值，保存到仓库 Actions Secret `MYS_COOKIES`。
   - 完整登录会话通常包含 `cookie_token_v2`（或 `cookie_token`）及对应的用户 ID 字段。HttpOnly 字段需要从请求头读取。
   - 若能查询绑定角色，但签到状态仍返回 `-100`，请重新登录账号中心后更换凭证，以实际签到结果确认会话有效。
   - 原神和崩铁共用 `MYS_COOKIES`。云游戏分别使用下文的两个 Token。

## 获取 Token 方式 - 云游戏签到必需

1. **打开浏览器**:
   - 打开你的浏览器，进入无痕/隐身模式。
   
2. **登录云游戏**:
   - 访问 [云原神](https://ys.mihoyo.com/cloud/#/) 和 [云崩铁](https://sr.mihoyo.com/cloud/#/)。原神崩铁Token不通用！
   
3. **获取 Token**:
   - 按下键盘上的 `F12` 或右键点击页面选择“检查”，打开开发者工具。
   - 切换到“Network”选项卡
   - 在XHR请求中找到一条 `Request Headers` 中含有 `x-rpc-combo_token` 字段的请求。
   - 选中并复制`x-rpc-combo_token`的值，此时 Token 已经复制到你的剪贴板。



## GitHub Actions 部署

你可以通过 GitHub Actions 定期自动运行签到任务。以下是配置步骤：

1. **Fork本仓库**

2. **配置 GitHub Secrets**:
   - 打开你的 Fork 仓库页面。
   - 点击 `Settings` -> `Secrets and variables` -> `Actions`。
   - 添加新的 Secret, 多个cookie/token用英文逗号(,)分隔，若cookie/token下有原神/崩铁角色会执行签到：
     - 名称: `MYS_COOKIES`
       值: `cookie1,cookie2,cookie3`
     - 名称: `GENSHIN_TOKENS`
       值: `ys-token1,ys-token2`
     - 名称: `STARRAIL_TOKENS`
       值: `sr-token1,sr-token2`

3. **创建 Workflow 文件**:
   - 在 `.github/workflows` 目录下创建一个新的 YAML 文件，例如 `main.yml`。

4. **YAML 配置示例**:

   ```yaml
    name: MiHoYo Sign-In Script

    on:
      schedule:
        - cron: '20 23 * * *' # 每天UTC 23:20, 对应北京时间7:20，实际运行时间有偏差。
      workflow_dispatch: # 允许手动触发

    jobs:
      build-and-run:
        runs-on: ubuntu-latest

        steps:
        - name: Checkout repository
          uses: actions/checkout@v3

        - name: Set up Node.js
          uses: actions/setup-node@v3
          with:
            node-version: '18'

        - name: Install dependencies
          run: npm install

        - name: Run main.js
          env:
            MYS_COOKIES: ${{ secrets.MYS_COOKIES }}
            GENSHIN_TOKENS: ${{ secrets.GENSHIN_TOKENS }}
            STARRAIL_TOKENS: ${{ secrets.STARRAIL_TOKENS }}
          run: node main.js
   ```

## 本地部署

1. **安装 Node.js**:
   - 使用 Node.js 18.18 或更新版本。
   
2. **Clone项目**:
   ```sh
   git clone https://github.com/GildedFlames/MYS_Game_Singin.git
   ```
   
3. **安装依赖**:
   ```sh
   npm install
   ```

4. **配置环境变量**：米游社签到使用 `MYS_COOKIES`；云原神和云崩铁分别使用可选的 `GENSHIN_TOKENS`、`STARRAIL_TOKENS`。多账号以逗号或换行分隔。凭证只保存在本地环境变量或 GitHub Actions Secrets 中，请勿提交到仓库。

5. **运行脚本**:
   ```sh
   node main.js
   ```

## 更新日志

- **2026-11-27**：参考尚未合并的 [上游登录修复 PR #6](https://github.com/GildedFlames/MYS_Game_Singin/pull/6)，适配新旧米游社接口域名、客户端参数和签到状态查询。角色查询与活动签到分别检查可用域名，避免角色查询成功后，签到接口仍返回登录失效。签到使用绑定角色的实际区服。登录或签到失败时返回退出码 1，`-5003` 作为已签到正常结束。未配置的云游戏显示跳过。可执行 `npm test` 运行无需真实账号的回归测试。

- **2025-02-08**: v1.0.0 初始发布，支持原神和崩铁多账号签到功能。
- **2025-09-17**: v1.1.0 增加云原神云崩铁签到功能。


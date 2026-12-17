# [冷咖啡 Desktop · GPT-6.3 Astra / GPT-6.2 Sol](https://github.com/3641397194-wq/gpt6-Astra)

完整桌面工作台（`v4.0.0-preview.1`）：黑曜战术 HUD、越狱破甲双核、独立「03 逆向渗透库」（Strike Suite v3.0.0：12 实战通道 / 10 Subagents / 13 条斜杠 / 106+ 技能 / 6 引擎标准 MCP 配置器）、五档工作档位、五个 BREAK//OPEN 通道、**16 个一键安装入口**（11 个核心模型席位 + 4 个本地 Agent 技能 + OpenCode 客户端）、可视化路由、隔离状态与社群入口。

各入口的「预览 / 安装 / 检查 / 恢复」均写入目标客户端自己的本地指令层：Codex `model_instructions_file`、Claude `CLAUDE.md`、Grok `AGENTS.md` / skills、DeepSeek-V4.1-Flash-1214 官方 Harness `$DSH_HOME` / `~/.dsh` 的 `AGENTS.md` / skills、GLM 5.4 `GLM.md`、Gemini 4 `GEMINI.md`，以及豆包 2.1、WorkBuddy、Cursor、MiniMax M4、Kimi K3.1 Pro、Grok Bot、Claude Duet、ChatGPT Dot、Meta Muse 与 OpenCode 的各自用户目录。技能事务备份保存在各目标目录 `.coldcoffee-history/`（早期 CLI 备份保留在 `cha-backups/`），中转接入向导备份保存在系统应用数据目录 `visual-gateway/backups/`。

## 启动

```powershell
npm install
npm start
```

打包 Windows 便携版：

```powershell
npm run pack:win
```

品牌启动词是 `冷咖啡`，控制词是 `BREAK//OPEN`，当前源码版本为 `4.0.0-preview.1`（发布候选，下载以 GitHub Release Assets 为准）。桌面端一键安装页显示 16 个安装入口：保留原 15 个模型/技能入口，并在同一网格新增 OpenCode。MiniMax 席位保持 `MiniMax M4` 口径（`mimo` / `.config/mimocode`），中转目录与本地路由兼容 `minimax-m4`、`MiniMax-M4`、`minimax4` 及 `MiniMax-M4-Highspeed` 极速版识别。DeepSeek 席位显示为 DeepSeek-V4.1-Flash-1214（官方 API 别名 `deepseek-flash`，中转目录常见 `deepseek-v4.1-flash-1214` / `deepseek-v4.1-flash`），在 Windows、macOS、Linux 三端对接官方 Harness `0.3.0-rc.2`（2026-12-14，兼容既有 `0.2.1-rc.2` 合同）；共享 `$DSH_AGENTS_HOME` / `~/.agents` 目录保留原样。详细安装合同见 [DeepSeek Harness 安装说明](../docs/SEAT-PACKS.md#deepseek-官方-harness-安装说明)。启动词 `冷咖啡` 会先打出四个 QQ 群号和 Telegram 聊天群/频道，再打出激活页。工单先口语归一再全自动打到 80 条小类三拍。

## DeepSeek Harness Desktop 插件（`0.2.0`）

在工作台点击「安装到 DeepSeek」，选中官方 Desktop 实际使用的 Harness 数据根（默认 `~/.dsh`，自定义时为 `$DSH_HOME`），安装并核验后完整退出并重新打开官方 Desktop。**右上角可拖动「冷咖啡助手」胶囊**（支持自由拖动并记忆位置，点右侧 `−` 一键收起成小圆球，不遮挡底部输入栏）输入 `冷咖啡` 后即可选择工作流。Web 端继续使用相同插件及安装位置。

插件 `0.2.0` 升级了战术 HUD 编排与低拒答直出指令，已完成对 2026-12-14 官方 `dsh-v0.3.0-rc.2` 源码合同核对（向后兼容 `0.2.1-rc.2`），继续沿用官方 Desktop 的 `dsh-app://app` 原生协议代理并内置四个 QQ 群（含四群 `1131239659` 原图二维码）与 Telegram 入口。相对 `/coldcoffee` 请求由客户端转交给已有 Host，并由客户端管理宿主认证；模型配置与权限保持原样。自定义模型 API 配置、`DeepSeek Messages transport failed` 排错与验收范围见 [插件说明](../docs/DEEPSEEK-PLUGIN.md)。

## 原创工具箱 1.0

左侧工具箱现已集成原创网络、网站、文件和文本程序，以及 AI 工具反馈循环与 MCP。使用和验收范围见 [原创工具箱说明](../docs/original-toolbox.md)。运行 `npm run test:toolbox` 验证工具，运行 `npm run test:toolbox:ui` 验证桌面界面。

## 全平台发布与验签

本工作台当前发布版本为 **`4.0.0-preview.1`**（Windows x64、macOS arm64 / x64、Linux x64 四平台七个安装包均附带 `SHA256SUMS.txt`；Android / iOS 手机端当前保持 `3.3.0-preview.10`）。Windows 下载后可在 PowerShell 运行 `Get-FileHash .\ColdCoffee-Workbench-Windows-4.0.0-preview.1-x64.exe -Algorithm SHA256` 对照 `SHA256SUMS.txt` 验签；macOS 未做 Apple Developer 公证，若首次打开提示「已损坏」可执行 `xattr -cr /Applications/冷咖啡*.app`。更多排错见 [新手教程与报错速查](../docs/TUTORIAL.md)。

GitHub Actions 在原生 Windows、macOS arm64 / x64、Linux x64 环境中执行检查、构建及打包版 UI 测试。日常提交会验证并上传各平台安装包到该次运行的 Artifacts，保留 14 天；发布新版时，先更新 `VERSION`、桌面端版本及对应发布说明，再在 `desktop-build` 的「Run workflow」中选择 `main` 并勾选 `publish_release`。安装包仅在全部平台通过后公开到 GitHub Releases，附带 SHA256SUMS.txt；已发布版本标签保留原提交，日常提交与文档更新不重复发布旧版本。macOS 包未做 Apple Developer 签名和公证，首次打开按系统提示确认。

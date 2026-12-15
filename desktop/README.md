# [冷咖啡 Desktop · GPT-6.3 Astra / GPT-6.2 Sol](https://github.com/3641397194-wq/gpt6-Astra)

完整桌面工作台：启动页、指挥台、五档工作档位、五个 BREAK//OPEN 通道、原 15 个模型席位加 OpenCode 客户端入口、明确目标输入、活动流、结果面板、隔离状态与社群入口。

15 个模型席位的「预览 / 运行 / 检查 / 恢复」都会写入该模型自己的本地指令层：Codex `model_instructions_file`、Claude `CLAUDE.md`、Grok `AGENTS.md` / skills、DeepSeek-V4.1-Flash-1214 官方 Harness `$DSH_HOME` / `~/.dsh` 的 `AGENTS.md` / skills、GLM 5.4 `GLM.md`、Gemini 4 `GEMINI.md`，以及豆包 2.1、WorkBuddy、Cursor、MiniMax M4、Kimi K3.1 Pro、Grok Bot、Claude Duet、ChatGPT Dot、Meta Muse 的各自用户目录。原稿备份在各自 `cha-backups\`。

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

## DeepSeek Harness Desktop 插件

在工作台点击「安装到 DeepSeek」，选中官方 Desktop 实际使用的 Harness 数据根（默认 `~/.dsh`，自定义时为 `$DSH_HOME`），安装并核验后完整退出并重新打开官方 Desktop。右下角冷咖啡助手输入 `冷咖啡` 后即可选择工作流。Web 端继续使用相同插件及安装位置。

插件 `0.1.2` 沿用官方 Desktop 的 `dsh-app://app` 原生协议代理，并新增 QQ 四群 `1131239659` 与可展开的原图二维码。相对 `/coldcoffee` 请求由客户端转交给已有 Host，并由客户端管理宿主认证；模型配置与权限保持原样。桌面通道的验收结果与范围见 [插件说明](../docs/DEEPSEEK-PLUGIN.md#已验证与待验收)。

## 原创工具箱 1.0

左侧工具箱现已集成原创网络、网站、文件和文本程序，以及 AI 工具反馈循环与 MCP。使用和验收范围见 [原创工具箱说明](../docs/original-toolbox.md)。运行 `npm run test:toolbox` 验证工具，运行 `npm run test:toolbox:ui` 验证桌面界面。

## 三系统发布

本工作台 `3.2.0-preview.7` 已公开发布为预发布版。Windows x64、macOS arm64 / x64、Linux x64 四个平台检查与构建均通过，七个安装包可直接下载，Release 附带 SHA256SUMS.txt。

GitHub Actions 在原生 Windows、macOS arm64 / x64、Linux x64 环境中执行检查、构建及打包版 UI 测试。日常提交会验证并上传各平台安装包到该次运行的 Artifacts，保留 14 天；发布新版时，先更新 `VERSION`、桌面端版本及对应发布说明，再在 `desktop-build` 的「Run workflow」中选择 `main` 并勾选 `publish_release`。安装包仅在全部平台通过后公开到 GitHub Releases，附带 SHA256SUMS.txt；已发布版本标签保留原提交，日常提交与文档更新不重复发布旧版本。macOS 包未做 Apple Developer 签名和公证，首次打开按系统提示确认。

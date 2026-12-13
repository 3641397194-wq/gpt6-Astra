# 冷咖啡电脑版 3.3.0-preview.7

本版更新 Windows、macOS 和 Linux 电脑版。Android 与 iOS 手机端仍保持 `3.3.0-preview.10`，中转服务保持原样。

## 旗舰模型目录升级：GPT-6.3 Astra

- 将原 `GPT-6.2 Astra` 旗舰推荐位升级为 **`GPT-6.3 Astra`**（同时保留 `GPT-6.2 Sol` 推荐位，已有配置与旧版 `GPT-6.2 Astra` 选择仍继续可用）。
- 全平台同步 2026 旗舰模型清单：`GPT-6.3 Astra`、`GPT-6.2 Sol`、`GLM-5.4`、`Claude Fable 5.2`、`Gemini 4`、`Kimi K3.1 Pro`、`MiniMax M4`、`Qwen4-Max`、`豆包 2.1` 及 `DeepSeek v4.1 Flash 10.17版本`（官方 Harness `0.2.1-rc.2`）。
- 同步更新桌面工作台界面、一键破甲提示词（含 Codex / Cursor / OpenCode 等 16 个安装入口）、WorkBuddy 暗夜绯红控制台及图文新手教程。

## WorkBuddy 暗夜绯红控制台与客户端兼容

- 内置 WorkBuddy Noir Crimson Strike Cockpit 与 Strike Suite v2.0。
- 保留 `3.3.0-preview.6` 的 Codex 启动配置依赖校验（`magpie-models.json` 原子写入与备份恢复）及本机只读 MCP 接入（详情见发布附件 `MCP-SETUP.md`）。

## 下载

- Windows x64：便携版 EXE（免安装，双击即开）。
- macOS：Apple 芯片（arm64）与 Intel（x64）各提供 DMG 与 ZIP（未做 Apple 公证，首次打开若提示已损坏请执行 `xattr -cr /Applications/冷咖啡*.app`）。
- Linux x86_64：AppImage 与 DEB。

安装包校验值见发布附件 `SHA256SUMS.txt`。手机端请继续使用 `3.3.0-preview.10` 原下载入口。

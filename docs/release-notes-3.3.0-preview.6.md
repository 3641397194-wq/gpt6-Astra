# 冷咖啡电脑版 3.3.0-preview.6

本版只更新 Windows、macOS 和 Linux 电脑版。Android、iOS 和中转服务保持原样。

## 修复 Codex 启动

旧版接入有时只写入 `config.toml`，漏掉其中引用的 `magpie-models.json`，导致 Codex 提示「无法加载 ChatGPT 配置」或 `os error 2`。新版先检查并安装配套文件，再提交配置，接入前自动备份；配置恢复也会核对所引用的文件。

已经遇到此问题：打开新版工作台，在 **接入 AI 客户端 → Codex → 预览 → 确认连接** 重新接入，再重开 Codex。若提示其他自定义文件缺失，按提示恢复该文件，不需要删除聊天记录、登录信息或整个配置目录。

## 新增本机 MCP

1. 在电脑版右上角点 **MCP 接入 → 开启本机 MCP**。
2. 点 **复制 Codex 接入命令**，粘贴到装有 Node.js 和 Codex CLI 的终端运行。
3. 保持工作台打开，在 Codex 新聊天里问「查一下冷咖啡工作台状态」。

MCP 默认关闭，只可读取工作台状态、查询已加载的目录和预览 OpenCode 接入。它不返回 Key、不发送中转请求，也不写入 OpenCode 配置。更多步骤见发布附件 `MCP-SETUP.md`。

## 下载

- Windows x64：便携版 EXE。
- macOS：Apple 芯片和 Intel 各提供 DMG 与 ZIP。未做 Apple 公证。
- Linux x86_64：AppImage 与 DEB。

安装包校验值见发布附件 `SHA256SUMS.txt`。手机端请继续使用原下载入口。

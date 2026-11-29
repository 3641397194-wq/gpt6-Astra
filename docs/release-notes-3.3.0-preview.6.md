# 冷咖啡电脑版 3.3.0-preview.6 · MCP 接入

本版只更新 Windows、macOS 和 Linux 电脑版。Android 和 iOS 继续使用已发布的 3.3.0-preview.7，手机 App 与中转服务没有修改。主页设计、封面和社群入口保持原样。

## 新增

- 软件右上角增加「MCP 接入」，显示是否启用。
- 面板里可开启 / 关闭本机 MCP，复制 Codex 接入命令。
- AI 客户端可查询工作台状态、已加载的模型目录、预览 OpenCode 接入改动。
- MCP 不返回 Key，不发起中转请求；预览不写入配置。
- 默认关闭，使用时主动开启。退出工作台自动停止；再次使用时重新开启即可。

## 顾客怎么接入

1. 下载对应系统的电脑版并打开。
2. 点右上角 **MCP 接入 → 开启本机 MCP**。
3. 点 **复制 Codex 接入命令**，在 PowerShell（Windows）或终端（macOS/Linux）粘贴运行。需要已安装 Codex CLI 和 Node.js。
4. 保持冷咖啡工作台运行，在 Codex 新建会话，输入 **「查一下冷咖啡工作台状态」**。

这会在本机注册一个名为 `coldcoffee` 的 MCP。原有中转设置不用改。完整工具列表、其他 MCP 客户端接入方法见本版附件 `MCP-SETUP.md`，或仓库 [桌面 MCP 说明](../desktop/MCP.md)。

## 安装包

- Windows x64：免安装 EXE
- macOS Apple 芯片：arm64 DMG / ZIP
- macOS Intel：x64 DMG / ZIP
- Linux x86_64：AppImage / DEB

下载后可用 `SHA256SUMS.txt` 核对附件完整性。macOS 本版仍为开发者预览构建，没有 Apple 公证；各系统的实际运行和 MCP 测试结果以本版构建记录为准。

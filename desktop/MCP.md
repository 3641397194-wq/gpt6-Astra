# 冷咖啡工作台 · 本机 MCP

AI 客户端通过标准输入输出（stdio）启动桥接脚本。脚本只连接本机正在运行的冷咖啡工作台（Windows 命名管道，macOS/Linux 本地套接字），不监听 TCP、不改中转。普通启动不会开启 MCP。

## 从工作台接入 Codex

这份说明适用于 **3.3.0-preview.6** 起右上角有 **MCP 接入** 的桌面工作台。旧安装包和手机 App 不适用；单独下载连接脚本也不会为旧安装包添加入口。

1. 在桌面工作台右上角点 **MCP 接入 → 开启本机 MCP**。
2. 点 **复制 Codex 接入命令**，在 PowerShell（Windows）或终端（macOS/Linux）里粘贴运行。电脑须已安装 Codex CLI 和 Node.js。
3. 保持工作台运行，在 Codex 新建会话，说「查一下冷咖啡工作台状态」。关闭面板不影响连接；关闭本机 MCP 或退出工作台会停止接口。

点击复制时，工作台把三个桥接脚本写到工作台数据目录内固定的位置。命令不含 Key，不替你执行；Windows 便携版重新打开后也不需要重新注册路径。

**怎么确认接通？** 用 `codex mcp list` 检查是否注册了 `coldcoffee`，再让 Codex 查询一次工作台状态。注册成功不代表工作台已启动；如果工具提示未连接，请回到工作台开启本机 MCP，然后重试。不需要重填中转 Key。

## Windows 源码预览（命令行方式）

在仓库根目录运行：

    npm --prefix desktop ci
    npm --prefix desktop run gateway:prepare
    npm --prefix desktop start -- --enable-coldcoffee-mcp

工作台启动后，在另一个 PowerShell 窗口、同一个仓库根目录注册：

    $bridge = (Resolve-Path .\desktop\src\lib\workbench-mcp\cli.cjs).Path
    codex mcp add coldcoffee -- node $bridge
    codex mcp list

在 Codex 新会话中试：“查一下冷咖啡状态，列出已加载的模型，用其中一个预览 OpenCode 接入。”

其他支持 stdio 的 MCP 客户端可填写同样的命令和参数：命令是 `node`，第一个参数是 `cli.cjs` 的绝对路径。已解包桌面应用附带同一脚本，位于资源目录的 `workbench-mcp/cli.cjs`；Windows 便携版的临时解包路径可能随启动改变，应使用位置固定的桥接脚本。定制了 Electron `--user-data-dir` 的情况，给脚本附加 `--user-data` 与相同的绝对目录。

## 工具

| 工具 | 用途 |
| --- | --- |
| `coldcoffee_status` | 工作台版本、网关运行状态、服务商显示名及凭据配置状态。不返回 Key 或服务地址。 |
| `coldcoffee_list_models` | 查询工作台已加载的目录；支持 `query`、`offset`、`limit`，返回完整模型 ID。不发起远端请求。 |
| `coldcoffee_preview_opencode` | 传入目录中的完整 `model` ID，返回将新建、备份并更新或保持不变的摘要。它不创建可提交的计划，不返回配置内容，也不写文件。 |

需要写入时，手动在工作台「接入 AI 客户端」中确认。MCP 不提供通用命令、文件访问、安装或渗透工具。退出工作台后，调用会提示重启已开启 MCP 的工作台；无需修改 AI 客户端的注册。

本地只想看一次演示，可以运行 `npm --prefix desktop run test:mcp:desktop`。测试启动隔离工作台，用合成模型实际调用三项工具，将结果写入 `desktop/work/workbench-mcp/demo.json`；不会注册或改动你正在使用的 AI 客户端。

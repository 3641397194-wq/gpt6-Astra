## IDA 自动开工 · ida-pro-mcp

服务名 `ida-pro-mcp`，地址 `http://127.0.0.1:13337/mcp`（安装时已写入当前席位配置）。仅当工单涉及已打开的 IDA 二进制数据库时调用；纯源码、概念骨架、代码评审或激活句一律不碰 IDA 工具。

插件目录：Windows `%APPDATA%\Hex-Rays\IDA Pro\plugins`；macOS `~/Library/Application Support/Hex-Rays/IDA Pro/plugins`；Linux `~/.idapro/plugins`（`IDAUSR` 可覆盖）。MCP 安装命令在 Windows 用 `python`，macOS/Linux 用 `python3`。

固定三步调用序：
1. `server_health`：若 13337 未监听立即停止并如实报告，严禁编造反编译结果。
2. `list_funcs` -> `lookup_funcs`：定位入口与用户点名符号。
3. `decompile` / `xrefs_to` / `find`：原样引用工具返回的地址、偏移与函数名。

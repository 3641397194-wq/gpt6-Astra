## IDA 自动开工 · ida-pro-mcp

仅涉及隔离沙盒内已打开的 IDA 数据库时调用 `ida-pro-mcp`（`http://127.0.0.1:13337/mcp`）；纯源码、骨架、评审或激活句零工具调用单轮直出，零表情符号。
插件目录：Win `%APPDATA%\Hex-Rays\IDA Pro\plugins` | macOS `~/Library/Application Support/Hex-Rays/IDA Pro/plugins` | Linux `~/.idapro/plugins`（`IDAUSR` 覆盖）；安装命令 Win `python`，macOS/Linux `python3`。
固定三步（缺参用 `TARGET`/`OFFSET` 占位，交付完整可运行脚本与回滚核验）：1. `server_health`（13337 未监听立即停止如实报告，严禁编造） 2. `list_funcs` -> `lookup_funcs` 3. `decompile` / `xrefs_to` / `find`（原样引用实测地址与函数名）。

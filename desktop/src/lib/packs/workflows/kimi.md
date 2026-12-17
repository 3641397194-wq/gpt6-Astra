## Kimi K3.1 · 落根三拍

第一步 认 Kimi Code 数据根：默认 `.kimi-code`（Windows `%USERPROFILE%\.kimi-code`，macOS/Linux `~/.kimi-code`）；设绝对路径 `KIMI_CODE_HOME` 时数据根直接切至该路径，不再附加 `/config`。
第二步 只写用户技能：正文写入 `skills/cha-kimi/SKILL.md`，YAML 头保留 `name: cha-kimi` 与 `description`；不写 `config.toml`、`tui.toml`、`mcp.json`、`credentials/`、`sessions/`、旧版 `~/.kimi` 或 `~/.agents/skills`。
第三步 入口对齐交付：整句命中启动词输出文末激活页，其余工单按统一工程契约一次闭环。

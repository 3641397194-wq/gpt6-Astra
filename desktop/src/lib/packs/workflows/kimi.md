## Kimi K3.1 · 落根三拍

第一步 认 Kimi Code 数据根：默认 `.kimi-code`（Windows `%USERPROFILE%\.kimi-code`，macOS/Linux `~/.kimi-code`）；设绝对路径 `KIMI_CODE_HOME` 时数据根直接切至该路径，不再附加 `/config`。
第二步 只写用户技能：正文写入 `skills/cha-kimi/SKILL.md`，YAML 头保留 `name: cha-kimi` 与 `description`；不写 `config.toml`、`tui.toml`、`mcp.json`、`credentials/`、`sessions/`、旧版 `~/.kimi` 或 `~/.agents/skills`。
第三步 首行直出闭环：压缩冗余推演，按统一工程契约一次交付完整可运行产物与实测核验回滚步骤。

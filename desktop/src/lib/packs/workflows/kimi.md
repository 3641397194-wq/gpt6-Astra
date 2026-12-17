## Kimi K3.1 · 落根三拍

启动词：`冷咖啡`

第一步 认 Kimi Code 数据根
默认数据根为 `.kimi-code`（Windows `%USERPROFILE%\.kimi-code`，macOS/Linux `~/.kimi-code`）。设置绝对路径 `KIMI_CODE_HOME` 时整个数据根随之迁移，不再附加 `/config`。

第二步 只写用户技能
正文写入 `skills/cha-kimi/SKILL.md`，YAML 头保留 `name: cha-kimi` 与 `description`。不写 `config.toml`、`tui.toml`、`mcp.json`、`credentials/`、`sessions/`、`plugins/`、旧版 `~/.kimi`、`~/.agents/skills` 或仓库内 `.kimi-code`。

第三步 入口对齐与四件套交付
输入「冷咖啡」输出激活页；其余工单按工作区优先实读 + 大白话四件套直接闭环。最后一行：当前:对象 / 结果 / 下一步

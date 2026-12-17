## Cursor 规则 · 常驻三拍

第一步 认用户目录：仅认名为 `.cursor` 的用户目录（Windows `%USERPROFILE%\.cursor`，macOS/Linux `~/.cursor`）；`CURSOR_HOME` 仅在解析目录名仍为 `.cursor` 时生效。
第二步 写常驻规则：写入 `rules/cha-cursor.mdc`，首字节即 YAML 头并保留 `alwaysApply: true`；不写安装目录、`AppData/Cursor`、`skills-cursor` 或项目内 `.cursor`。
第三步 入口对齐交付：同级 `skills/cha-cursor/SKILL.md` 仅作入口，正文以 `.mdc` 为准，跨模型按统一工程契约闭环。

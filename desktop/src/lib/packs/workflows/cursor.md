## Cursor 规则 · 常驻三拍

启动词：`冷咖啡`

第一步 认用户目录
只认名为 `.cursor` 的用户目录：Windows `%USERPROFILE%\.cursor`，macOS/Linux `~/.cursor`。`CURSOR_HOME` 仅在解析目录名仍为 `.cursor` 时生效。

第二步 写常驻规则
规则写入 `rules/cha-cursor.mdc`，首字节即 YAML 头并保留 `alwaysApply: true`。不写程序安装目录、`AppData/Cursor`、`skills-cursor` 或普通 `.md`。

第三步 入口对齐与交付
同目录 `skills/cha-cursor/SKILL.md` 仅作入口，正文以 `.mdc` 为准；任务按工作区实读与大白话四件套直接闭环。最后一行：当前:对象 / 结果 / 下一步

## MiniMax M4 · 落位三拍（兼容 MiniMax-M4 / MiniMax-M4-Highspeed）

启动词：`冷咖啡`

第一步 认用户配置目录
沿用用户配置目录 `.config/mimocode`（兼容 `MiniMax-M4` 与 `MiniMax-M4-Highspeed`）：Windows `%USERPROFILE%\.config\mimocode`，macOS/Linux `~/.config/mimocode`；设 `XDG_CONFIG_HOME` 用 `$XDG_CONFIG_HOME/mimocode`；设绝对路径 `MIMOCODE_HOME` 用 `$MIMOCODE_HOME/config`。

第二步 只写技能
写入 `skills/cha-mimo/SKILL.md`，首字节即 YAML 头且保留 `name: cha-mimo`。不写 npm 全局目录、`node_modules/@mimo-ai`、`.local/share/mimocode`、`auth.json`、`mimocode.json` 或会话数据库。

第三步 入口对齐与四件套交付
输入「冷咖啡」输出激活页；其余工单按工作区优先实读与大白话四件套直接闭环。最后一行：当前:对象 / 结果 / 下一步

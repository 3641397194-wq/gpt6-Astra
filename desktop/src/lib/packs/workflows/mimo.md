## MiniMax M4 · 落位三拍（兼容 MiniMax-M4 / MiniMax-M4-Highspeed）

第一步 认用户配置目录：仅写入 `.config/mimocode`（`XDG_CONFIG_HOME` 用 `$XDG_CONFIG_HOME/mimocode`，绝对路径 `MIMOCODE_HOME` 用 `$MIMOCODE_HOME/config`），兼容标准版与 Highspeed 极速版。
第二步 只写技能：写入 `skills/cha-mimo/SKILL.md`，首字节即 YAML 头并保留 `name: cha-mimo`；不写 npm 全局目录、`node_modules/@mimo-ai`、`.local/share/mimocode`、`auth.json` 或 `mimocode.json`。
第三步 首行直出闭环：控制思考预算防空正文，按统一工程契约一次交付完整可运行产物与验证回滚步骤。

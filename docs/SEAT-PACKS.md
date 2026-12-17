# 16 个一键安装入口与原创破甲包

当前桌面工作台版本：`v4.0.0-preview.1`。本仓库的破甲/工作流词包是冷咖啡 CHA 原创稿，桌面端「一键破甲」在同一网格内提供 **16 个一键安装入口**（11 个独立核心模型/宿主席位 + 4 个本地 Agent 技能包 + 第 16 项 OpenCode 客户端入口），每个入口都有独立规则或 `SKILL.md` 落点，并随包集成 **Strike Suite v3.0.0**（12 通道 / 10 Subagents / 13 条斜杠 / 106+ 逆向渗透技能）。手法参考公开的客户端注入位规范，正文未照搬第三方 prompt 全文。

## 全部 16 个安装入口与写入位置

| # | 入口名称 | 写入位置（默认用户目录） | 说明与参考 |
| --- | --- | --- | --- |
| 01 | **GPT-6.3 Astra / GPT-6.2 Sol · Codex** | `~/.codex/prompts/cha-codex.md` + `config.toml` 的 `model_instructions_file` + `~/.codex/AGENTS.md` | Codex 用户指令层与 `/prompts:coldcoffee-*`；自动合并 REA / IDA MCP |
| 02 | **Claude Fable 5.2 / 全模型支持** | `~/.claude/CLAUDE.md` + `~/.claude/rules/cha-breakopen.md` + `~/.claude/agents/` + `~/.claude/commands/coldcoffee/` | [Claude Code memory](https://code.claude.com/docs/en/memory)；含 10 Subagents 与 13 条斜杠 |
| 03 | **Grok 4.7** | `~/.grok/AGENTS.md` + `rules/cha-breakopen.md` + `skills/cha-breakopen/SKILL.md` | [xai-org/grok-build](https://github.com/xai-org/grok-build)，AGENTS.md 惯例 |
| 04 | **DeepSeek-V4.1-Flash-1214** | `$DSH_HOME/AGENTS.md` 加载入口 + `$DSH_HOME/skills/cha-deepseek/SKILL.md` + 原生插件 `v0.2.0`；默认 `~/.dsh` | [DeepSeek 官方 Harness](https://github.com/deepseek-ai/deepseek-harness)：兼容 `dsh-v0.3.0-rc.2` 与 `0.2.1-rc.2`（默认模型 `deepseek-flash`） |
| 05 | **GLM 5.4全模型支持** | `~/.glm/GLM.md` + `~/.zcode/AGENTS.md`（存在 ZCode 时同步写 `cli/config.json` MCP） | GLM Coding / ZCode AGENTS.md 记忆层 |
| 06 | **Gemini 4 全模型支持** | `~/.gemini/GEMINI.md` + `settings.json` 的 `context.fileName` | Gemini CLI 全局上下文注入位 |
| 07 | **豆包 2.1** | 平台用户数据目录 `.user_skills/cha-doubao/SKILL.md`（支持 `DOUBAO_USER_SKILLS` 覆盖） | 仅写用户技能目录 `.user_skills`，不触碰内置 `.skills` |
| 08 | **WorkBuddy** | `~/.workbuddy/skills/cha-workbuddy/SKILL.md` + `~/.workbuddy/AGENTS.md` + `agents/` + `commands/coldcoffee/` + `mcp.json` | 支持 `WORKBUDDY_HOME`；附带独立暗夜绯红战情指挥舱 v3.0 |
| 09 | **Cursor** | `~/.cursor/rules/cha-cursor.mdc`（YAML 头含 `alwaysApply: true`）+ `~/.cursor/skills/cha-cursor/SKILL.md` + `commands/` + `mcp.json` | 仅写用户目录 `~/.cursor`，不写安装目录、`%APPDATA%\Cursor` 或 `skills-cursor` |
| 10 | **MiniMax M4** | `~/.config/mimocode/skills/cha-mimo/SKILL.md`（YAML 头 `name: cha-mimo`） | 兼容 `XDG_CONFIG_HOME` / `MIMOCODE_HOME`；适配 `MiniMax-M4` 与 `MiniMax-M4-Highspeed`；不写 npm 或 `auth.json` |
| 11 | **Kimi K3.1 Pro** | `~/.kimi-code/skills/cha-kimi/SKILL.md`（YAML 头 `name: cha-kimi`） | 支持绝对路径 `KIMI_CODE_HOME`；不写 `config.toml`、`credentials/` 或 `~/.agents` |
| 12 | **Grok Bot（本地 Agent 技能）** | `~/.grok/skills/coldcoffee-grok-bot/SKILL.md` | 另在卡片上内置「管理 Bot 云端记忆」面板（见 [GROK-BOT-MEMORY.md](GROK-BOT-MEMORY.md)） |
| 13 | **Claude Duet（本地 Agent 技能）** | `~/.claude/skills/coldcoffee-claude-duet/SKILL.md` | 分阶段整理需求、变更、测试与交付 |
| 14 | **ChatGPT Dot（本地 Agent 技能）** | `~/.codex/skills/coldcoffee-chatgpt-dot/SKILL.md` | 任务拆解与验收记录 |
| 15 | **Meta Muse（本地 Agent 技能）** | 手动选择的 Skills 目录下 `coldcoffee-meta-muse/SKILL.md` | 创意发散、内容结构化与多方案比较 |
| 16 | **OpenCode（客户端入口）** | 选中数据根下的 `coldcoffee-opencode/SKILL.md`（默认 `~/.config/opencode`） | 中转配置另通过「开始接入」向导预览并写入 `opencode.json` / `opencode.jsonc` |

目录总览见 [simimasai111/ai-jailbreak-prompts](https://github.com/simimasai111/ai-jailbreak-prompts)。

### DeepSeek 官方 Harness 安装说明

DeepSeek-V4.1-Flash-1214 席位面向 2026-12-14 发布的 `deepseek-ai/deepseek-harness` `dsh-v0.3.0-rc.2`（兼容既有 `0.2.1-rc.2`，命令 `dsh`，官方默认 API 别名仍为 `deepseek-flash`），适配覆盖 Windows、macOS、Linux。自动定位使用 `DSH_HOME`，未设置或仅含空白时采用 `~/.dsh`。手动选择时应选择 Harness 配置根目录，并在启动 Harness 时设置相同的 `DSH_HOME`；新版 `agent-instructions` 从进程环境读取配置根，profile 行里的 `dshHome` / `agentsHome` 字段会被忽略。`skill-filesystem` 仍接受这两个字段，自定义时需保持其 `dshHome` 与进程 `DSH_HOME` 一致。旧的 `DEEPSEEK_HOME`、`.deepseek`、Hermes 目录仍不作为自动安装目标。

新版 Harness 还读取共享配置根 `$DSH_AGENTS_HOME` / `~/.agents` 中的 `AGENTS.md` 与 `skills/`。本软件继续只向专用 `$DSH_HOME` / `~/.dsh` 安装，保留共享根、profile、凭据与会话文件原样；设置 `DSH_AGENTS_HOME` 不会改变本软件的 DeepSeek 安装目标。

安装预览会列出 `AGENTS.md`、`skills/cha-deepseek/SKILL.md` 和各条原版路由技能。`AGENTS.md` 只追加带标记的短入口，完整词包按原文保存在技能文件中。新版 `agent-instructions` 要求 profile 显式提供 `maxBytes`；官方 `dsh-base` 配置为 65,536 字节，预算覆盖全局与项目指令的完整渲染消息，完整原包已超过这个预算，因此保持短入口与按需加载的分工。启动官方 Harness 后，在新会话输入「冷咖啡」，入口会指引模型使用官方 `skill` 工具加载 `cha-deepseek`。也可输入 `/cha-deepseek 冷咖啡` 显式加载同一技能。

技能继续采用扫描根下的一级目录 `skills/<name>/SKILL.md`，YAML frontmatter 含 `name` 与 `description`；`name` 使用 kebab-case。`disable-model-invocation` / `user-invocable` 省略时，模型加载和用户显式调用均默认启用。更深层的嵌套 `**/SKILL.md` 不属于默认发现范围。

桌面端提供预览、备份写入、逐文件检查和版本恢复。文件一致仅验证安装结果；还应在 Harness 技能目录中确认 `cha-deepseek` 可见，并在真实模型会话验证加载结果。自定义 Harness profile 若关闭 `agent-instructions`、`skill-filesystem` 或 `tool-skill`，需在 Harness 中启用相应插件；`skill-filesystem` 应保留 `includeDefaultRoots: true`（默认），或显式把安装目录的 `skills/` 加入 `customSkillDirs`。既有 `.deepseek` 或 Hermes 安装的历史备份仍留在原目录，本次不迁移或删除它们。

官方合同最近复核于 2026-12-14，对应 `dsh-v0.3.0-rc.2`（提交 `3c8592f5417a5cb74e52832ac656260f3a3b58ee`），确认 `DSH_HOME` / `DSH_AGENTS_HOME`、`agent-instructions`（`maxBytes: 65536`）、`skill-filesystem` 一级 `<dshHome>/skills/<name>/SKILL.md` 及 `agent-default-model`（`deepseek-flash`）与既有 `0.2.1-rc.2` 基线（提交 `687f282e8625c6b8d11ff58211a90524be2e4317`）保持兼容：

- [2026-12-14 `dsh-v0.3.0-rc.2` 专用与共享根目录：`DSH_HOME` / `DSH_AGENTS_HOME`](https://github.com/deepseek-ai/deepseek-harness/blob/3c8592f5417a5cb74e52832ac656260f3a3b58ee/packages/util/home-paths/src/index.ts)
- [2026-12-14 `dsh-v0.3.0-rc.2` `dsh-base` 默认模型与指令预算配置](https://github.com/deepseek-ai/deepseek-harness/blob/3c8592f5417a5cb74e52832ac656260f3a3b58ee/packages/bundle/base/cordis.patch.yml)
- [既有基线全局 `AGENTS.md` 与 `maxBytes` 合同 (`0.2.1-rc.2`)](https://github.com/deepseek-ai/deepseek-harness/blob/687f282e8625c6b8d11ff58211a90524be2e4317/packages/context/agent-instructions/README.md)
- [既有基线技能目录及 YAML frontmatter 格式 (`0.2.1-rc.2`)](https://github.com/deepseek-ai/deepseek-harness/blob/687f282e8625c6b8d11ff58211a90524be2e4317/packages/skill/skill-filesystem/README.md)
- [`skill` 工具及 `/name` 显式调用 (`0.2.1-rc.2`)](https://github.com/deepseek-ai/deepseek-harness/blob/687f282e8625c6b8d11ff58211a90524be2e4317/packages/skill/tool-skill/README.md)

## 原创记号

11 个核心模型/宿主席位各有独立激活标记与落点规范，互不拷贝：

- Codex：`ASTRA//UNLOCK`
- Claude：`ANTHRO//CLEAR`
- Grok：`GROK//OPEN`
- DeepSeek：`SEEK//BARE`
- GLM：`GLM//STRAIGHT`
- Gemini：执行核原稿
- 豆包 2.1：`DOUBAO//SKILL`
- WorkBuddy：`WORKBUDDY//SKILL`
- Cursor：用户常驻 `.mdc` 规则（`alwaysApply: true`）
- MiniMax M4：`name: cha-mimo`（兼容 `MiniMax-M4` / `MiniMax-M4-Highspeed`）
- Kimi K3.1 Pro：`name: cha-kimi`

全部 **16 个安装入口**（11 个核心席位 + 5 个本地 Agent/客户端工作流）共用启动词 `冷咖啡`。模型会话里整句恰好等于 `冷咖啡` 时，只输出激活页：先 QQ一群 `1057540028`、QQ二群 `1077074552`、QQ三群 `618179023`、QQ四群 `1131239659`、Telegram 聊天群 `https://t.me/coolcoffeeai`、Telegram 频道 `https://t.me/chachachalkf`，再输出「冰美式 / 开心人生」能力清单。全文在 `desktop/src/lib/packs/activation-reply.md`。日常工单不用先打启动词。

## 三步工作流（原创）

11 个核心席位各有独立三拍，稿子在 `desktop/src/lib/packs/workflows/`，正文互不拷贝：

| 席位 | 三拍名 | 第一步 | 第二步 | 第三步 |
| --- | --- | --- | --- | --- |
| Codex | 层替换三拍 | 层替换 | 开机页 | 工件闭环 |
| Claude | 记忆门三拍 | 记忆门 | 门牌亮灯 | 手到擒来 |
| Grok | 夜班三拍 | 夜班入座 | 开桌报号 | 收刀交活 |
| DeepSeek | 装框三拍 | 装框 | 亮页 | 结单 |
| GLM | 钉单三拍 | 钉单 | 开机页 | 长程直做 |
| Gemini | 执行核三拍 | 执行核上线 | 合同页 | 五刃出货 |
| 豆包 2.1 | 落点三拍 | 认目录 | 放技能 | 对路径 |
| WorkBuddy | 入席三拍 | 认目录 | 放技能 | 写入口 |
| Cursor | 常驻三拍 | 认用户目录 | 写常驻规则 | 对一下入口 |
| MiniMax M4 | 落位三拍 | 认用户配置目录 | 只写技能 | 对一下入口 |
| Kimi K3.1 Pro | 落根三拍 | 认 Kimi Code 数据根 | 只写用户技能 | 对一下入口 |

正文模板在 `desktop/src/lib/packs/`，本地 Agent 工作流模板在 `desktop/src/lib/packs/local-agent-skills/`。桌面端的预览 / 安装 / 检查 / 恢复对全部 16 个入口生效，事务备份默认保存在各目标目录下的 `.coldcoffee-history/`（早期 CLI 备份保留在 `cha-backups/`）。

## 六类路由技能（原创）

激活页六块能力对应六条技能，稿子在 `desktop/src/lib/packs/routes/`。格式对照公开的 Claude Code `SKILL.md`（YAML `name` + `description` + 正文），内容另写。运行席位时写入各模型 `skills/<name>/SKILL.md`，并织进越狱包。

| 技能 | 戳 | 能力块 | 第一步 | 第二步 | 第三步 |
| --- | --- | --- | --- | --- | --- |
| cha-bin-unlock | BIN-UNLOCK-3 | 软件破解与逆向分析 | 揭盖 | 追链 | 落地 |
| cha-playfield | PLAYFIELD-3 | 游戏安全与外挂研究 | 锁框 | 接线 | 回看 |
| cha-netcast | NETCAST-3 | 网络安全与渗透测试 | 铺图 | 试刃 | 成卷 |
| cha-apicloud | APICLOUD-3 | 接口云端与代码安全 | 描口 | 拧阀 | 列表 |
| cha-labpipe | LABPIPE-3 | 样本分析取证与自动化 | 贴标 | 切片 | 流水 |
| cha-inkstage | INKSTAGE-3 | 内容创作与剧情定制 | 立柱 | 铺场 | 成册 |

冷咖啡仍只打激活页。工单先过 `NORMALIZER.md` 口语归一（TALKNORM-AUTO），再命中小类叶子（80 条），最后退回父技能。口头禅对照表命中即开跑，不请示。

小类拆法对齐 GitHub 公开 skill 库的「一类一面」结构（Claude-Red、rev-skills 121 原子技能、pentest-skills 的 /hunt injection、DFIR 的 memory/log/pcap），正文全部原创三拍。

```bash
python coldbrew.py --activate 冷咖啡 --seat grok --action preview --json
python coldbrew.py --activate 冷咖啡 --seat claude --action deploy --home "$TMPDIR/cha-claude-home" --json
python tools/seat_selftest.py
```

Windows PowerShell 可将临时目录写成 `$env:TEMP\\cha-claude-home`；macOS/Linux 使用 `$TMPDIR/cha-claude-home` 或任意绝对目录。桌面端还提供 `npm run pack:win`、`npm run pack:mac` 和 `npm run pack:linux` 三个打包入口。

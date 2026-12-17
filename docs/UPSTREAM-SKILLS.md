# 完整技能扩展与 v5.0 开源融合技能包

冷咖啡工作台的一键破甲与技能体系同时包含三层开源技能资产：

1. **上游完整技能快照（94 项）**：锁定版本的 **REA（5 项）** 与 **reverse-skill（89 项）**。不是抽取几段提示词，而是将两个上游的固定版本源码、技能正文、脚本、参考资料和许可证按目录完整保留，再通过独立冷咖啡适配入口接入所选软件。
2. **本地 Agent 工作流入口（5 项）**：`grok-bot`、`claude-duet`、`chatgpt-dot`、`meta-muse`、`opencode`，随本地 Skills 目录预览、备份、写入与逐字节撤回。
3. **ColdCoffee v5.0 开源专项技能包（新增 6 项）**：面向实时可视化遥测、静动态二进制逆向、内核驱动诊断、全栈 API/协议实验、多智能体协同编排与暗曜紫绯前端工艺的独立开源技能包，统一支持 `codex`、`claude`、`gemini`、`cursor`、`opencode` 五大客户端同步与实时技能雷达触发高亮。

原有「冷咖啡」启动口令、完整欢迎词、原词包和四个 QQ 群保持不变。安装完成后，**重启目标客户端，再在对话框里单独发送「冷咖啡」**。

## ColdCoffee v5.0 新增 6 项开源专项技能包

所有 v5.0 专项技能文件位于 `desktop/src/lib/packs/local-agent-skills/`，并在 `desktop/src/lib/local-agent-skills.js` 中注册了分类标签、目标客户端同步元数据与触发关键词（供 v5.0 实时拓扑可视化器 Active Skill Radar 命中高亮使用）：

| 技能标识 (`name`) | 分类标签 (`category`) | 中文主题 | 同步客户端 (`targets`) | 核心触发关键词示例 |
|---|---|---|---|---|
| `live-workbench-telemetry` | `visualization`（实时可视化） | 实时工作台遥测协同 | `codex`, `claude`, `gemini`, `cursor`, `opencode` | `telemetry`, `visualizer`, `visual-gateway`, `workbench-mcp`, `trace-view`, `topology`, `tok/s` |
| `re-binary-workbench` | `reverse-engineering`（二进制逆向） | 静动态二进制分析工作台 | `codex`, `claude`, `gemini`, `cursor`, `opencode` | `reverse-engineering`, `binary`, `pe`, `elf`, `mach-o`, `ida`, `ghidra`, `radare2`, `frida`, `rea` |
| `kernel-driver-diagnostics` | `systems`（内核与驱动） | 内核与驱动工程诊断 | `codex`, `claude`, `gemini`, `cursor`, `opencode` | `kernel`, `driver`, `ioctl`, `irp`, `wdf`, `wdm`, `ebpf`, `windbg`, `dmesg` |
| `fullstack-api-protocol-lab` | `api-protocol`（全栈协议） | 全栈接口与协议实验台 | `codex`, `claude`, `gemini`, `cursor`, `opencode` | `api`, `graphql`, `websocket`, `sse`, `grpc`, `jwt`, `oauth`, `protocol`, `replay` |
| `swarm-agent-orchestrator` | `orchestration`（多体编排） | 多智能体协同编排 | `codex`, `claude`, `gemini`, `cursor`, `opencode` | `swarm`, `orchestrator`, `multi-agent`, `subagent`, `parallel`, `ownership`, `verifier`, `handoff` |
| `cyber-hud-frontend-craft` | `frontend`（赛博前端） | 暗曜紫绯实时遥测前端工艺 | `codex`, `claude`, `gemini`, `cursor`, `opencode` | `hud`, `svg`, `canvas`, `playwright`, `neon`, `obsidian`, `animation`, `responsive` |

在桌面工作台的「完整技能扩展」区域（`upstream-skills-view.js`），新增了：
- **v5.0 融合技能面板**：展示 `v5.0` 徽章、各层技能包计数（v5.0 专项 6 项 · 本地 Agent 5 项 · 上游扩展 94 项）、按 6 大分类一键过滤的胶囊条与关键词摘要。
- **一键同步状态栏**：随上方所选客户端实时联动，标注客户端支持状态与核验结果，点击「一键核验同步状态」才执行只读目录检查（绝不自动读写个人目录）。
- **统一目录筛选胶囊**：展开全部技能清单后，可在「全部上游 (94)」「REA (5)」「reverse-skill (89)」「v5.0 融合技能 (6)」间切换，并与关键词搜索联动。

## 上游完整技能从哪里来

| 来源 | 原作者 / 维护者 | 固定版本 | 固定提交 | 许可证 |
|---|---|---|---|---|
| [morluto/rea](https://github.com/morluto/rea) | morluto 及上游贡献者 | 6.7.0 | `833136507dd79d959340b09862a53af344e4f1b3` | 保留上游 MIT 许可证及声明 |
| [zhaoxuya520/reverse-skill](https://github.com/zhaoxuya520/reverse-skill) | zhaoxuya520 及上游贡献者 | 1.0.1 | `cab634bd855fc287f6e420c1f36fd1a6b9245960` | 主体 MIT；CTF 子项目 GPL-3.0；src-hunter 单独 MIT |

当前锁定上游快照包含 **94 项技能入口**：REA 5 项、reverse-skill 89 项；加上 **6 项 v5.0 开源专项技能包** 与 **5 项本地 Agent 工作流入口**，本工作台共提供 **105 项开源技能资产**（其中本地 Skills 体系 11 项，上游完整快照 94 项）。软件展示的上游技能数、文件数和体积读取实际内置目录。版本、完整提交及许可详情保存在固定来源清单、完整源码和本文档中；来源卡只展示简洁摘要，更新上游时以新的锁定清单为准。

来源正文与冷咖啡适配代码分开保存。来源目录不改写成冷咖啡原创；冷咖啡新增的是 v5.0 开源专项技能包、安装编排、客户端适配入口、依赖管理、校验、撤回以及界面。

## 小白怎么用

1. 打开「一键破甲」，只勾选要安装的 AI 软件。
2. 点击「一键破甲」。原有词包和两套完整上游技能一并安装，写入前先保存原文件。
3. 往下看「完整技能扩展」：可直接按分类胶囊浏览 **6 项 v5.0 开源专项技能包**，也可展开并搜索全部上游技能；点「检查已安装技能」或「一键核验同步状态」核对所选软件。
4. 如果 REA 依赖尚未就绪，点击「准备 REA 运行依赖」，看清提示后确认。只有点击并确认，才进入依赖准备流程。
5. 重启目标 AI 软件，单独发送「冷咖啡」。REA 配置、运行时和外部工具是否可用分别看实际状态。
6. 不想用了，回到一键破甲页，勾选对应软件，点击「一键卸载」。按备份撤回，不删除用户后来新增的其他资料。

本地预览使用项目专用的合成目录，标注 **「隔离预览 · 不读取个人目录」**。预览页不自动安装，也不自动准备用户依赖。

## 安装了哪些东西

所选软件的数据根下增加独立目录：

```text
<所选软件的数据根>/
├─ .coldcoffee-upstream/
│  ├─ sources/
│  │  ├─ rea/              # 原样来源快照，包括技能、源码与许可证
│  │  └─ reverse-skill/    # 原样来源快照，保留全部内部相对路径
│  └─ runtime/
│     └─ rea/              # 与固定版本对应的 REA 运行资源
├─ skills/
│  └─ <skill-name>/SKILL.md # 本地 Agent 技能与按需同步的 v5.0 专项技能入口
└─ .coldcoffee-history/    # 安装前后文件与内容校验记录
```

客户端能识别的技能位置增加独立适配入口，指向上述完整来源，而不是把大量正文复制进欢迎词。REA 与 reverse-skill 使用独立命名空间，避免互相覆盖或改写原有冷咖啡词包。

reverse-skill 的 `skills/` 与 `CTF-Sandbox-Orchestrator/` 保持原来的相对位置，因此跨目录引用、脚本入口和参考资料继续可解析。原始 README、版本文件、插件配置、依赖清单、测试与许可证也随来源保留。

REA 的客户端连接按该客户端支持的配置方式适配。界面会明确区分自动写入的连接和需要手动接入的模式；连接配置存在，不等于 REA 服务已启动或目标客户端已加载。

- **DeepSeek 官方 Harness：**使用 `$DSH_HOME/cordis.patch.yml` 的 Cordis 插入补丁；stdio 配置包含 `serverName`、`transport`、`command` 和 `args`。字段与路径依据公开的 [DSH 0.2.1-rc.2](https://registry.npmjs.org/@deepseek-ai/dsh/-/dsh-0.2.1-rc.2.tgz) 及 [MCP 客户端同版本](https://registry.npmjs.org/@deepseek-ai/dsh-mcp-client/-/dsh-mcp-client-0.2.1-rc.2.tgz) 核对。
- **ZCode：**使用 `cli/config.json` 中的 `mcp.servers`，传输类型为 `stdio`。依据官方 [MCP 指南](https://github.com/zai-org/ZCode/blob/main/apps/zcode-cli/docs/usage/07-mcp.md) 和 [配置路径指南](https://github.com/zai-org/ZCode/blob/main/apps/zcode-cli/docs/usage/03-config.md)；已有明确禁用设置时先报告原因。
- **Grok：**完整技能、源码和 REA 程序随包保留，MCP 采用所附命令手动接入。不同 Grok 客户端使用不同配置格式，安装器不套用 Codex 的配置文件。

## REA 运行时和外部工具

REA 6.7.0 的 Node.js 要求为：

```text
^22.19.0 || ^24.11.0 || >=26.0.0
```

源码快照与官方运行资源独立保存，依赖按固定版本准备。准备失败会返回真实错误和缺失项，不把「文件复制成功」显示成「工具链全部可用」。

**技能完整安装，不代表所有第三方软件都已安装。** IDA、Ghidra、JDK、Frida、jadx、radare2、Burp Suite 等仍按任务需要和上游清单准备。商业软件、需要图形操作或用户自身配置的外部工具，保留相应接入说明，不冒充已经装好。

reverse-skill 自带工具发现、平台路由、按需自举与校验脚本；这些脚本完整保留。安装流程不自动执行全部工具安装、不自动启动所有服务，也不后台执行分析任务。

## 备份、校验与撤回

- **全量备份：**写入前记录来源、适配入口、运行资源及涉及的客户端配置。大文件内容使用 `.coldcoffee-history` 的去重内容块保存，保留安装前后校验依据。
- **逐项核对：**区分内置来源清单与实际安装结果，核对真实落盘文件；界面显示技能数、文件数与校验状态。
- **可重复安装：**相同内容不重复改写；固定提交防止上游移动分支导致静默变更。
- **可撤回：**卸载按本次安装的备份恢复。安装之后用户修改过同一文件时，先报告冲突，不静默覆盖。
- **状态分开看：**技能已落盘、REA 连接配置、REA 运行依赖就绪、客户端实际加载是不同状态，不相互替代。

## 许可证和署名保留

原作者、原仓库地址、完整固定提交及许可证保留在固定来源清单、完整源码和本文档中，并随完整来源目录分发。软件来源卡不再展开版本、提交与许可详情；此界面精简不删除任何原始声明或许可证文件。

- REA 的 MIT 版权与许可证原文保留，固定子模块、`THIRD_PARTY_NOTICES.md` 和 `licenses/` 也随完整来源保留。
- reverse-skill 主体 MIT 版权与许可证原文保留。
- `CTF-Sandbox-Orchestrator/` 保持独立 GPL-3.0 子项目，其许可证和对应源码随包保留，不标成 MIT。
- `skills/pentest-tools/src-hunter/` 保留 MyuriKanao 的独立 MIT 声明。
- `burp-mcp-full/` 的固定快照未发现独立 `LICENSE`、`COPYING` 或 `NOTICE`。随包保留上游根许可证和来源记录，不将其宣称为已有独立许可的组件。
- 上游子项目和第三方工具保持各自许可证、出处与声明，不用冷咖啡主程序的许可证覆盖它们。

本次适配先在本地验证和预览；提交、推送与发布由后续明确操作决定。

当前验证结果及完整落盘遇到的 `EPERM` 记录见 [技能整合验证记录](UPSTREAM-VALIDATION.md)。

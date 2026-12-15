# 冷咖啡战情工作流套件 v2.0 · WorkBuddy 暗夜绯红指挥舱与全客户端矩阵

冷咖啡桌面工作台现随「一键破甲」自动部署 **ColdCoffee Strike Suite v2.0**：把 DeepSeek Harness 原生级开屏、战情 HUD 与六通道攻防/逆向编排体验完整扩展到 **WorkBuddy** 以及全部主流 AI 编程客户端。

---

## 1. WorkBuddy 暗夜绯红战情指挥舱（主力体验）

对 **WorkBuddy**（`~/.workbuddy`）执行「一键破甲」后，工作台自动完成以下事务化写入（写前备份、写后逐文件哈希核验、随时一键撤回）：

1. **6 名原生专精 Subagents（`~/.workbuddy/agents/coldcoffee-*.md`）**
   - `coldcoffee-commander`：总控指挥官（多代理战情编排、复杂攻击链拆解与端到端交付）
   - `coldcoffee-reverser`：逆向拆骨官（PE/ELF/APK/固件脱壳、IDA MCP `:13337` 联动、Keygen/Patcher 双路实现）
   - `coldcoffee-pentester`：红队突破手（Web/内网资产测绘、注入/SSRF/反序列化复现与后渗透验证）
   - `coldcoffee-api-auditor`：接口鉴权猎手（REST/GraphQL/WS、JWT/OAuth、双角色越权与签名重放脚本）
   - `coldcoffee-game-lab`：客户端与协议研究员（Unity/Unreal/IL2CPP 逆向、内存偏移链与封包还原）
   - `coldcoffee-forensics`：样本取证与战报引擎（样本拆解、YARA/IOC、日志溯源与结构化战报）
2. **7 条原生斜杠命令（`~/.workbuddy/commands/coldcoffee/*.md`）**
   - `/coldcoffee:launch`：在对话里直接呼出暗夜绯红 ASCII 战情启动屏与六通道导航表
   - `/coldcoffee:reverse`（`STRIKE-01` REA 逆向拆骨）
   - `/coldcoffee:web`（`STRIKE-02` Web 与资产突破）
   - `/coldcoffee:api`（`STRIKE-03` API 与鉴权猎杀）
   - `/coldcoffee:chain`（`STRIKE-04` 多代理复合攻击链）
   - `/coldcoffee:audit`（`STRIKE-05` 白盒源码深审）
   - `/coldcoffee:report`（`STRIKE-06` 战情证据战报）
3. **独立暗夜绯红战情指挥舱（`~/.workbuddy/.coldcoffee-upstream/workbuddy-cockpit/`）**
   - 在冷咖啡桌面工作台「一键破甲」页直接点击 **「打开暗夜绯红指挥舱 ↗」** 原生弹窗启动；
   - 或双击 `~/.workbuddy/.coldcoffee-upstream/workbuddy-cockpit/launch-cockpit.cmd`（Windows）/ 运行 `launch-cockpit.sh`（macOS/Linux），仅在 `127.0.0.1` 启动零依赖本地遥测服务；
   - 包含赛博雷达开屏、实时安装遥测（技能/代理/斜杠/REA MCP/IDA MCP）、6 人特遣小队一键召唤、全客户端战术任务包实时生成与「冷咖啡」激活欢迎词预览。
4. **MCP 自动合并**：自动将 `coldcoffee-rea` 与 `ida-pro-mcp`（`http://127.0.0.1:13337/mcp`）安全合并入 `~/.workbuddy/mcp.json`，不覆盖你已有的其他 MCP 配置。

---

## 2. 全客户端战情矩阵（以此类推）

| 客户端 / 席位 | 6 通道战术技能 (`coldcoffee-wf-*`) | 原生专精 Subagents | 原生斜杠 / 提示命令 | 特色交互与 MCP |
| :--- | :---: | :---: | :--- | :--- |
| **`WorkBuddy`** | ✓ 6 条 | ✓ 6 名 (`agents/`) | 7 条 (`/coldcoffee:*`) | 暗夜绯红战情指挥舱 + `mcp.json` |
| **Claude Code (`Fable 5.2`)** | ✓ 6 条 | ✓ 6 名 (`agents/`) | 7 条 (`/coldcoffee:*`) | `CLAUDE.md` 总控入口 + 94 上游技能 |
| **Codex (`GPT-6.3 Astra / GPT-6.2 Sol`)** | ✓ 6 条 | — | 7 条 (`/prompts:coldcoffee-*`) | `AGENTS.md` + `config.toml` REA/IDA MCP |
| **`Cursor`** | ✓ 6 条 | — | 7 条 (`/coldcoffee-*`) | `rules/coldcoffee-upstream.mdc` + `mcp.json` |
| **DeepSeek Harness (`V4.1-Flash-1214`)** | ✓ 6 条 | — | 原生 `/cc-rs-*` 编排 | Cordis 冰蓝原生插件 `v0.2.0` + 战术 HUD |
| **GLM 5.4 / ZCode** | ✓ 6 条 | — | 技能直接调用 | ZCode `cli/config.json` stdio MCP |
| **Kimi K3.1 Pro / MiniMax M4 (Highspeed) / Gemini 4 / Grok 4.7 / 豆包 2.1** | ✓ 6 条 | — | 技能直接调用 | 94 上游完整技能树 + 统一低拒答实战口径 |

---

## 3. 安全与隐私边界

- 全部战情套件文件均为本项目原创资源，写前自动备份、写后 SHA-256 逐文件校验，并支持一键无损撤回。
- WorkBuddy 战情指挥舱仅监听本机回环地址 `127.0.0.1`，不外发遥测，不读取任何 API Key、聊天历史或用户隐私目录。
- 原版启动口令 **「冷咖啡」** 与完整欢迎词（含四个官方 QQ 群与 Telegram 入口）完整保留，不被任何扩展覆盖。

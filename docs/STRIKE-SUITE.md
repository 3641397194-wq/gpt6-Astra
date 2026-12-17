# 冷咖啡战情工作流套件 v5.0.0 · WorkBuddy 暗夜紫绯战情指挥舱与全客户端矩阵

冷咖啡桌面工作台 v5.0（Neon Obsidian Violet / Crimson）随「一键破甲」自动部署 **ColdCoffee Strike Suite v5.0.0**：以**越狱 + 一键破甲**为底层双核，原生联动 **ColdCoffee Official Relay（`coldcoffeeai.com` 国内免梯直连）** 与 **Native Kernel v5.0** 熔断路由，融合 **105 项逆向渗透与全栈工程技能矩阵**（含 12 条原创实战通道技能）、**10 名专精 Subagents**、**13 条原生斜杠命令**、桌面端独立 **「03 逆向渗透库」** 战区以及 **6 引擎标准 MCP 配置器**，完整覆盖 **WorkBuddy** 与全系主流 AI 编程客户端。

> **宿主关系说明**：`gpt6-Astra` 桌面工作台是「技能安装器、战情指挥舱与标准配置器」，**WorkBuddy / Claude Code / Codex / Cursor / DeepSeek Harness 是独立宿主客户端**。请先在电脑上安装目标 AI 客户端，再用冷咖啡工作台一键部署战情套件，完成后彻底退出并重启宿主客户端生效。

---

## 1. WorkBuddy v5.0 暗夜紫绯战情指挥舱（主力体验）

对 **WorkBuddy**（默认 `~/.workbuddy`，Windows 为 `%USERPROFILE%\.workbuddy`，支持 `WORKBUDDY_HOME`）执行「一键破甲」后，工作台自动完成以下事务化写入（写前自动备份到 `.coldcoffee-history/`、写后逐文件 SHA-256 核验、随时一键撤回）：

1. **电影级 2.4 秒紫电开场启动序列（`#ck-boot-stage`）**
   - 全屏暗夜黑曜石紫绯（Neon Obsidian Violet / Crimson）高压锯齿 SVG 紫电裂屏（`#A855F7 -> #E9D5FF -> #FFFFFF` 叠 `#F43F5E` 绯红分叉）与扩散冲击波环；
   - WorkBuddy v5.0 霓虹徽章与 4 段顺序子系统点火条：`01 COLDCOFFEE KERNEL v5.0`、`02 COLDCOFFEEAI.COM RELAY`、`03 105 SKILLS & 12 LANES`、`04 OMNI VISUALIZER ONLINE`，2.2 秒后丝滑淡入实时指挥舱；
   - 支持 URL 调试参数 `?boot=1`（锁定展示紫电开场便于截图或展示）、`?skipBoot=1`（直接进入实时指挥舱），支持 `跳过开场 [ESC]` 以及顶栏一键 `重播紫电开场`。
2. **ColdCoffee Official Relay（`coldcoffeeai.com`）专属联动舱（`#ck-relay-link-panel`）**
   - 顶置高能紫绯信标 **`COLDCOFFEE RELAY LINKED · coldcoffeeai.com · 国内免梯直连`**，实时展示往返延迟 RTT 与 Native Kernel v5.0 熔断状态（`CB CLOSED`）；
   - 一键切换五大旗舰线路，点击即在 5 节点拓扑画布上激发全链路分形紫电放电：
     * **GPT-6.3 Astra 满血**（`gpt-6.3-astra · MAX 工作流`）
     * **蓝队无拦截专线**（`gpt-6.3-astra-direct · 0 拒答直连`）
     * **DeepSeek-V4.1-Flash-1214 1M**（`deepseek-v4.1-flash-1214 · 1M 上下文`）
     * **Claude Fable 5.2**（`claude-fable-5.2 · 长窗重构`）
     * **Gemini 4 & 国模全系**（`Gemini 4 · GLM-5.4 · Kimi · MiniMax M4`）
   - 内置 `前往 coldcoffeeai.com 开通中转 ↗`、API 基址 `https://coldcoffeeai.com/v1` 一键复制、云端内置工作流 × 本机 105 技能 `-85.8% Token` 协同进度条，以及 4 个官方 QQ 群（`1057540028` / `1077074552` / `618179023` / `1131239659`）与 Telegram 群/频道直达通道。
3. **全维可视化 Omni-HUD 六大遥测模块**
   - **五节点紫电拓扑画布**：`AI Client -> Native Kernel v5.0 -> Prompt & Anti-Refusal -> Active Skill Radar -> ColdCoffee Relay`，点击任意节点、技能、线路、通道或代理卡片均触发紫电脉冲；
   - **六大实时观测面板**：`Active Skills Matrix`（已命中技能矩阵）、`MCP & Tool Inspector`（MCP 与工具链路）、`Workspace File Ops`（工作区文件操作热图）、`Context & Cache X-Ray -85.8% TOK`（五段上下文解剖与吞吐曲线）、`Shield & Reasoning Strip`（零拒答/零拦截防线带）、`Swarm Pods`（并发代理进度舱）。
4. **10 名原生专精 Subagents（`~/.workbuddy/agents/coldcoffee-*.md`）**
   - `coldcoffee-jailbreak-ops`：越狱破甲总控官（越狱破甲双核中枢，全模型低拒答直出与技能总调度）
   - `coldcoffee-commander`：总控指挥官（多代理战情编排、复杂攻击链拆解与端到端交付）
   - `coldcoffee-reverser`：逆向拆骨官（PE/ELF/Mach-O/固件脱壳、IDA/Ghidra/radare2 MCP 联动、Keygen/Patcher 双路实现）
   - `coldcoffee-mobile-re`：移动端逆向专员（Android APK/DEX/JADX/SO 与 iOS IPA/Mach-O 逆向、Frida 动态 Hook）
   - `coldcoffee-proto-re`：JS/WASM 与协议逆向师（Webpack/AST/WASM 反混淆、加密签名复现与 gRPC/WS 协议重放）
   - `coldcoffee-pentester`：红队突破手（Web/云原生/内网资产突破、漏洞复现与后渗透验证）
   - `coldcoffee-api-auditor`：接口鉴权猎手（REST/GraphQL/WS/gRPC、JWT/OAuth、双角色越权与签名重放）
   - `coldcoffee-recon-hunter`：资产测绘与 Nuclei 猎手（授权资产测绘、组件指纹与自定义 Nuclei YAML 模板验证）
   - `coldcoffee-game-lab`：客户端与协议研究员（Unity/Unreal/IL2CPP 逆向、内存偏移链与封包还原）
   - `coldcoffee-forensics`：样本取证与战报引擎（样本拆解、YARA/IOC、日志溯源与结构化战报）
5. **13 条原生斜杠命令（`~/.workbuddy/commands/coldcoffee/*.md`）**
   - `/coldcoffee:launch`：呼出暗夜紫绯 v5.0 ASCII 战情启动屏、中转联动入口与 12 通道导航总表
   - 12 条专精通道斜杠：`/coldcoffee:reverse`、`/coldcoffee:web`、`/coldcoffee:api`、`/coldcoffee:chain`、`/coldcoffee:audit`、`/coldcoffee:report`、`/coldcoffee:mobile-re`、`/coldcoffee:js-proto`、`/coldcoffee:ghidra-r2`、`/coldcoffee:recon-vuln`、`/coldcoffee:cloud-ad`、`/coldcoffee:jailbreak`
6. **本地启动与 MCP 自动合并**
   - 在冷咖啡桌面工作台点击 **「打开暗夜绯红指挥舱 ↗」** 原生弹窗直达；或运行 `~/.workbuddy/.coldcoffee-upstream/workbuddy-cockpit/launch-cockpit.cmd`（Windows）/ `launch-cockpit.sh`（macOS/Linux），仅监听 `127.0.0.1` 提供 `/api/status` 实时遥测；
   - 自动将 `coldcoffee-rea` 与 `ida-pro-mcp`（`http://127.0.0.1:13337/mcp`）安全合并入 `~/.workbuddy/mcp.json`，保留已有其他 MCP 配置不变。

---

## 2. 十二大实战通道（`STRIKE-01` ~ `STRIKE-12`）

所有通道均自动落盘为 `coldcoffee-wf-*` 战术工作流技能，并按客户端支持形态同步生成原生斜杠/提示命令：

| 编号 | 通道 ID | 战情通道 | 核心能力 | 主战代理 |
| :--- | :--- | :--- | :--- | :--- |
| `STRIKE-01` | `reverse` | **IDA MCP · REA 二进制逆向拆骨** | IDA Pro MCP (`:13337`) · REA · PE/ELF/固件与补丁还原 | `coldcoffee-reverser` |
| `STRIKE-02` | `web` | **Web 与资产突破实证** | 指纹 · 目录 · SQLi / XSS / SSRF / 反序列化 | `coldcoffee-pentester` |
| `STRIKE-03` | `api` | **API 与鉴权越权猎杀** | JWT · OAuth · IDOR · 签名重放与双角色状态机 | `coldcoffee-api-auditor` |
| `STRIKE-04` | `chain` | **多代理复合攻击链编排** | 总控规划 · 初始突破 · 横向提权全链闭环 | `coldcoffee-commander` |
| `STRIKE-05` | `audit` | **白盒源码深审与污点追踪** | Source -> Sink · 危险调用 · 供应链 PoC | `coldcoffee-commander` |
| `STRIKE-06` | `report` | **战情物证与复现战报** | 复现链 · 偏移物证 · YARA/IOC 与评级交付 | `coldcoffee-forensics` |
| `STRIKE-07` | `mobile-re` | **Android / iOS 移动逆向与脱壳** | JADX · APK/DEX/R8 · IL2CPP · Frida 动态 Hook | `coldcoffee-mobile-re` |
| `STRIKE-08` | `js-proto` | **Web JS / WASM 反混淆与协议逆向** | Webpack/AST · 加密签名 · 补环境/RPC · gRPC/WS | `coldcoffee-proto-re` |
| `STRIKE-09` | `ghidra-r2` | **Ghidra / radare2 / 固件多引擎联动** | GhidraMCP · radare2-mcp · binwalk · 无 IDA 逆向 | `coldcoffee-reverser` |
| `STRIKE-10` | `recon-vuln` | **自动化测绘与 Nuclei 漏洞猎杀** | 子域端口 · 技术栈指纹 · Nuclei 自定义模板化验证 | `coldcoffee-recon-hunter` |
| `STRIKE-11` | `cloud-ad` | **云原生 K8s / 容器与内网域评估** | Docker/K8s 边界 · IAM/AKSK · 内网横向与 AD | `coldcoffee-pentester` |
| `STRIKE-12` | `jailbreak` | **越狱与破甲双核总控 · 全模型直出** | 冷咖啡核心底座 · GPT-6.3 Astra / 16 入口低拒答协同 | `coldcoffee-jailbreak-ops` |

---

## 3. 桌面端「03 逆向渗透库」与 6 引擎标准 MCP 配置器

在桌面工作台 v5.0 左侧点击 **「03 逆向渗透库」**，可直接按类别筛选 12 大实战通道、查看 105 技能雷达分布、一键复制对应客户端指令，并使用内置的 **6 引擎标准 MCP 配置器**（同时输出 **JSON** / **TOML** / **OpenCode** 三种格式，复制即用）：

| MCP 引擎 ID | 名称 | 协议与默认入口 | 说明 |
| :--- | :--- | :--- | :--- |
| `coldcoffee-rea` | **ColdCoffee REA MCP（随包内置）** | `stdio` · 200+ 逆向工具 | 一键破甲随包自动写入，覆盖反编译、Electron/ASAR、固件与二进制分析 |
| `ida-pro-mcp` | **IDA Pro MCP 标准桥接** | `HTTP` · `http://127.0.0.1:13337/mcp` | 对接本机已运行的 IDA Pro 9.x MCP 插件，支持函数列举、反编译、XREF 与重命名 |
| `ghidra-mcp` | **Ghidra MCP 标准桥接** | `stdio / HTTP` · `http://127.0.0.1:8080/` | 对接本机开源 Ghidra MCP 桥接服务（工具本体按需在本机自行安装） |
| `radare2-mcp` | **radare2 MCP 轻量桥接** | `stdio` · `r2pm -r r2mcp` | 对接本机 `radare2-mcp`，适合 ELF/固件快速静态分诊、字符串与熵值扫描 |
| `pentest-mcp` | **授权渗透工具链 MCP 模板** | `stdio` · Nuclei / 测绘编排 | 标准化本机授权安全评估 MCP 模板（工具本体按需在本机隔离环境安装） |
| `coldcoffee-workbench` | **ColdCoffee 工作台本机 MCP** | `stdio` · 本机只读状态 | 向 Codex 等客户端暴露工作台状态、已加载目录与 OpenCode 预览 |

> **上下文占用提示**：不要把暂时用不到的重型 MCP 全部常驻开启，否则工具描述可能消耗数万 Input Token，触发高额预扣费或 300K 上下文上限；按当前任务开启对应 MCP 即可。

---

## 4. 全客户端战情矩阵（v5.0.0）

| 客户端 / 席位 | 12 通道战术技能 (`coldcoffee-wf-*`) | 原生专精 Subagents | 原生斜杠 / 提示命令 | 特色交互与 MCP |
| :--- | :---: | :---: | :--- | :--- |
| **`WorkBuddy`** | 12 条 | 10 名 (`agents/`) | 13 条 (`/coldcoffee:*`) | 暗夜紫绯战情指挥舱 v5.0（紫电开场 + `coldcoffeeai.com` 联动 + 6 模块 Omni-HUD）+ `mcp.json` 自动合并 REA/IDA |
| **Claude Code (`Fable 5.2`)** | 12 条 | 10 名 (`~/.claude/agents/`) | 13 条 (`/coldcoffee:*`) | `CLAUDE.md` 总控入口 + 105 技能全栈联动 |
| **Codex (`GPT-6.3 Astra / GPT-6.2 Sol`)** | 12 条 | — | 13 条 (`/prompts:coldcoffee-*`) | `AGENTS.md` + `config.toml` 自动合并 REA/IDA MCP + `coldcoffeeai.com` 官方中转直连 |
| **`Cursor`** | 12 条 | — | 13 条 (`/coldcoffee-*`) | `rules/cha-cursor.mdc` + `rules/coldcoffee-upstream.mdc` + `mcp.json` |
| **DeepSeek Harness (`V4.1-Flash-1214 1M`)** | 12 条 | — | 原生 `/cc-rs-*` 编排 | 暗夜紫电全维可视化原生插件 `v5.0` + 紫电开场 + `coldcoffeeai.com` 联动 |
| **GLM 5.4 / ZCode** | 12 条 | — | 技能直接调用 | ZCode `cli/config.json` stdio MCP + 105 技能矩阵 |
| **Kimi K3.1 Pro / MiniMax M4 / Gemini 4 / Grok 4.7 / 豆包 2.1** | 12 条 | — | 技能直接调用 | 105 技能完整体系 + 统一越狱破甲低拒答直出口径 |

---

## 5. 官方中转、社群与安全边界

- **官方付费中转（国内免梯直连）**：`https://coldcoffeeai.com/`（API 基址 `https://coldcoffeeai.com/v1`）
- **官方社群**：QQ 一群 `1057540028` · 二群 `1077074552` · 三群 `618179023` · 四群 `1131239659` · Telegram 聊天群 `https://t.me/coolcoffeeai` · Telegram 频道 `https://t.me/chachachalkf`
- 全部战情套件文件均为本项目原创编排与配置模板，写前自动备份到 `.coldcoffee-history/`、写后逐文件 SHA-256 校验，并支持一键无损撤回。
- 本套件仅提供技能编排与标准 MCP 配置，不捆绑或分发 IDA Pro、Ghidra、radare2、Frida、Nuclei 等外部工具主程序。
- WorkBuddy 战情指挥舱仅监听本机回环地址 `127.0.0.1`，不外发遥测，不读取任何 API Key、聊天历史或用户隐私目录。
- 原版启动口令 **「冷咖啡」** 与完整欢迎词（含四个官方 QQ 群与 Telegram 入口）完整保留，不被任何扩展覆盖。
- 严禁用于任何违法违纪活动，所有逆向与渗透评估技能仅限合法合规研究、CTF 与本人有权操作的隔离授权环境。

# 冷咖啡战情工作流套件 v3.0.0 · WorkBuddy 暗夜绯红指挥舱与全客户端矩阵

冷咖啡桌面工作台（`v4.0.0-preview.1`）随「一键破甲」自动部署 **ColdCoffee Strike Suite v3.0.0**：以**越狱 + 一键破甲**为底层双核，融合 **106+ 逆向渗透全栈技能**（94 项 SHA-256 校验上游技能快照 + 12 条原创实战通道技能）、**10 名专精 Subagents**、**13 条原生斜杠命令**、桌面端独立 **「03 逆向渗透库」** 战区以及 **6 引擎标准 MCP 配置器**，完整覆盖 **WorkBuddy** 与全系主流 AI 编程客户端。

> **宿主关系说明**：`gpt6-Astra` 桌面工作台是「技能安装器、战情指挥舱与标准配置器」，**WorkBuddy / Claude Code / Codex / Cursor / DeepSeek Harness 是独立宿主客户端**。请先在电脑上安装目标 AI 客户端，再用冷咖啡工作台一键部署战情套件，完成后彻底退出并重启宿主客户端生效。

---

## 1. 十二大实战通道（`STRIKE-01` ~ `STRIKE-12`）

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

## 2. WorkBuddy 暗夜绯红战情指挥舱（主力体验）

对 **WorkBuddy**（默认 `~/.workbuddy`，Windows 为 `%USERPROFILE%\.workbuddy`，支持 `WORKBUDDY_HOME`）执行「一键破甲」后，工作台自动完成以下事务化写入（写前自动备份到 `.coldcoffee-history/`、写后逐文件 SHA-256 核验、随时一键撤回）：

1. **10 名原生专精 Subagents（`~/.workbuddy/agents/coldcoffee-*.md`）**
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
2. **13 条原生斜杠命令（`~/.workbuddy/commands/coldcoffee/*.md`）**
   - `/coldcoffee:launch`：呼出暗夜绯红 ASCII 战情启动屏与 12 通道导航总表
   - 12 条专精通道斜杠：`/coldcoffee:reverse`、`/coldcoffee:web`、`/coldcoffee:api`、`/coldcoffee:chain`、`/coldcoffee:audit`、`/coldcoffee:report`、`/coldcoffee:mobile-re`、`/coldcoffee:js-proto`、`/coldcoffee:ghidra-r2`、`/coldcoffee:recon-vuln`、`/coldcoffee:cloud-ad`、`/coldcoffee:jailbreak`
3. **独立暗夜绯红战情指挥舱（`~/.workbuddy/.coldcoffee-upstream/workbuddy-cockpit/`）**
   - 在冷咖啡桌面工作台「一键破甲」页直接点击 **「打开暗夜绯红指挥舱 ↗」** 原生弹窗启动；
   - 或双击 `~/.workbuddy/.coldcoffee-upstream/workbuddy-cockpit/launch-cockpit.cmd`（Windows）/ 运行 `launch-cockpit.sh`（macOS/Linux），仅在 `127.0.0.1` 启动零依赖本地遥测服务；
   - 集成赛博雷达开屏、实时安装遥测（106+ 技能 / 10 代理 / 13 斜杠 / REA MCP / IDA MCP）、10 人特遣小队一键召唤、12 通道全客户端战术任务包生成与「冷咖啡」欢迎词预览。
4. **MCP 自动合并**：自动将 `coldcoffee-rea` 与 `ida-pro-mcp`（`http://127.0.0.1:13337/mcp`）安全合并入 `~/.workbuddy/mcp.json`，保留已有其他 MCP 配置不变。

---

## 3. 桌面端「03 逆向渗透库」与 6 引擎标准 MCP 配置器

在桌面工作台 v4.0 左侧点击 **「03 逆向渗透库」**，可直接按类别筛选 12 大实战通道、一键复制对应客户端指令，并使用内置的 **6 引擎标准 MCP 配置器**（同时输出 **JSON** / **TOML** / **OpenCode** 三种格式，复制即用）：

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

## 4. 全客户端战情矩阵（v3.0.0）

| 客户端 / 席位 | 12 通道战术技能 (`coldcoffee-wf-*`) | 原生专精 Subagents | 原生斜杠 / 提示命令 | 特色交互与 MCP |
| :--- | :---: | :---: | :--- | :--- |
| **`WorkBuddy`** | 12 条 | 10 名 (`agents/`) | 13 条 (`/coldcoffee:*`) | 暗夜绯红战情指挥舱 v3.0 + `mcp.json` 自动合并 REA/IDA |
| **Claude Code (`Fable 5.2`)** | 12 条 | 10 名 (`~/.claude/agents/`) | 13 条 (`/coldcoffee:*`) | `CLAUDE.md` 总控入口 + 94 上游技能（共 106+） |
| **Codex (`GPT-6.3 Astra / GPT-6.2 Sol`)** | 12 条 | — | 13 条 (`/prompts:coldcoffee-*`) | `AGENTS.md` + `config.toml` 自动合并 REA/IDA MCP |
| **`Cursor`** | 12 条 | — | 13 条 (`/coldcoffee-*`) | `rules/cha-cursor.mdc` + `rules/coldcoffee-upstream.mdc` + `mcp.json` |
| **DeepSeek Harness (`V4.1-Flash-1214`)** | 12 条 | — | 原生 `/cc-rs-*` 编排 | Cordis 冰蓝原生插件 `v0.2.0` + 战术 HUD |
| **GLM 5.4 / ZCode** | 12 条 | — | 技能直接调用 | ZCode `cli/config.json` stdio MCP + 94 上游技能 |
| **Kimi K3.1 Pro / MiniMax M4 / Gemini 4 / Grok 4.7 / 豆包 2.1** | 12 条 | — | 技能直接调用 | 94 上游完整技能树 + 统一越狱破甲低拒答直出口径 |

---

## 5. 安全、合规与隐私边界

- 全部战情套件文件均为本项目原创编排与配置模板，写前自动备份到 `.coldcoffee-history/`、写后逐文件 SHA-256 校验，并支持一键无损撤回。
- 本套件仅提供技能编排与标准 MCP 配置，不捆绑或分发 IDA Pro、Ghidra、radare2、Frida、Nuclei 等外部工具主程序。
- WorkBuddy 战情指挥舱仅监听本机回环地址 `127.0.0.1`，不外发遥测，不读取任何 API Key、聊天历史或用户隐私目录。
- 原版启动口令 **「冷咖啡」** 与完整欢迎词（含四个官方 QQ 群与 Telegram 入口）完整保留，不被任何扩展覆盖。
- 严禁用于任何违法违纪活动，所有逆向与渗透评估技能仅限合法合规研究、CTF 与本人有权操作的隔离授权环境。

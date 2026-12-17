# 冷咖啡 v5.0 · DeepSeek Harness 原生插件（暗夜紫电全维可视化工作台）

冷咖啡工作台为整个 DeepSeek Harness Desktop / Web 图形界面注入 **Neon Obsidian 暗夜紫绯 v5.0** 全局皮肤，提供 **紫色雷霆多段点火开屏**、**五节点分形紫电实时拓扑 Omni-HUD**、**105 技能矩阵与 MCP 探针**、**工作区文件操作流（READ / PATCH / EXEC / VERIFY）**、**上下文与缓存 X-Ray 条（`-85.8% TOK · 1M CTX`）** 以及 **`coldcoffeeai.com` 官方中转五路旗舰直连联动**。插件继续复用软件附带的 REA 与 reverse-skill，保留原启动词「冷咖啡」、原版完整欢迎词、四个官方 QQ 群与 Telegram 入口。

内置原生插件已升级至 **`5.0.0`**（桌面工作台 `v4.0.0-preview.1`，同步兼容 `dsh-v0.3.0-rc.2` 与 `0.2.1-rc.2` 官方 Cordis 宿主合同），零外链资源、严格 CSP 安全，Desktop 沿用 `dsh-app://app` 原生协议代理路径。

<p align="center"><a href="assets/deepseek-harness-v5-opening.png"><img src="assets/deepseek-harness-v5-opening.png" width="100%" alt="冷咖啡 DeepSeek Harness v5.0 紫色雷霆点火开屏，包含四路自检进度条、coldcoffeeai.com 中转与全维工作空间入口" /></a></p>

<table>
<tr><td width="50%"><a href="assets/deepseek-harness-v5-workspace.png"><img src="assets/deepseek-harness-v5-workspace.png" width="100%" alt="DeepSeek Harness v5.0 暗夜紫绯全维可视化工作空间、五节点紫电拓扑与 coldcoffeeai.com 联动面板" /></a></td><td width="50%"><a href="assets/deepseek-harness-v5-community.png"><img src="assets/deepseek-harness-v5-community.png" width="100%" alt="DeepSeek Harness v5.0 官方中转直连推广与四群 QQ / Telegram 社群面板" /></a></td></tr>
<tr><td align="center"><sub>v5.0 暗夜紫绯皮肤 · 五节点紫电拓扑与全维 Omni-HUD</sub></td><td align="center"><sub>coldcoffeeai.com 官方中转联动 · 全部社群与本机定制</sub></td></tr>
</table>

历史官方 Windows Desktop `0.2.1-rc.5` 观察副本的八项运行验收与对应存档截图（`assets/deepseek-harness-desktop-workspace-v7.png`、`assets/deepseek-harness-desktop-community-v7.png`）继续完整保留在下文验收记录中。

## 核心升级（v5.0.0）

1. **Theme A 暗夜紫绯全局皮肤（`ui/host.css` / `ui/panel.css` / `ui/theme.css`）**：彻底淘汰旧版冰蓝配色，统一为 Neon Obsidian `#07060B` 深空底色、毛玻璃容器 `rgba(18, 15, 28, 0.84)`、电光紫 `#A855F7`/`#C084FC`、霓虹绯红 `#F43F5E`/`#E11D48`、实时包青 `#22D3EE` 与校验翠绿 `#10B981`。
2. **紫色雷霆多段点火开屏**：多段分形紫电 SVG 击穿 + 双重冲击波光环 + 4 路子系统启动条（`01 NATIVE KERNEL`、`02 COLDCOFFEE RELAY`、`03 105 SKILLS MATRIX`、`04 LIVE OMNI HUD`），支持自动收尾、跳过与随时重播。
3. **全维可视化实时 Omni-HUD**：
   - **五节点分形紫电拓扑 Canvas**：`DeepSeek Harness -> ColdCoffee Kernel v5.0 -> Anti-Refusal Core -> 105-Skill Radar -> DeepSeek-V4.1-Flash-1214 / GPT-6.3 Astra`，实时绘制中点位移分形紫电电弧、拖尾霓虹数据包与节点冲击涟漪。
   - **已命中技能矩阵 & MCP 工具探针**：动态融合本机已安装技能与 REA / IDA MCP / Harness 原生工具状态，点击任意技能卡即可触发紫电演练脉冲。
   - **工作区文件操作流 & 上下文 X-Ray**：实时展示 `READ / PATCH / EXEC / VERIFY` 轨迹、纯 SVG 分段上下文条（`-85.8% TOK · 1M CTX`）与 Swarm Pods 并发进度。
4. **冷咖啡官方中转（`coldcoffeeai.com`）专属联动与推广**：工作空间与社群页双入口高亮 `COLDCOFFEE RELAY LINKED · coldcoffeeai.com`，支持点击 5 路旗舰线路（`DeepSeek-V4.1-Flash-1214 1M`、`GPT-6.3 Astra 满血`、`蓝队无拦截专线`、`Claude Fable 5.2`、`Gemini 4 / 国模全系`）实时触发拓扑紫电脉冲。

## 使用

1. 在冷咖啡桌面软件的「一键破甲」页面点击「安装到 DeepSeek」，或勾选 DeepSeek 后执行一键安装。安装前自动备份，资源与配置同步校验。
2. 确认选中的是官方 Harness Desktop 实际使用的数据根：默认 `~/.dsh`，自定义时为 `$DSH_HOME`。完整退出并重新打开官方 Desktop；使用 Web 时重启 `dsh web --host 127.0.0.1 --no-open`，然后打开它打印的本机地址。终端 TUI 保留自己的界面。
3. 紫电开屏可跳过或点「进入全维工作空间」直接展开面板。悬浮胶囊「冷咖啡 v5.0」默认停靠在**右上角**（不遮挡底部输入框与发送按钮），支持自由拖动记忆位置、收起为圆球或一键重置。展开面板后在激活框准确输入 `冷咖啡`。
4. 选择工作流、写下任务并点击开始。任务在官方 Harness 中创建原生会话，沿用它自己的模型配置和工具权限。
5. 在「总览」观察五节点紫电拓扑、技能矩阵与中转联动，「记录」查看真实任务回执与会话输出，「社群」集中提供 `coldcoffeeai.com` 入口、四个 QQ 群与 Telegram，「外观」管理整个 Harness 的暗夜紫绯皮肤、背景氛围强度与紫电动效。

模型 API 仍由使用者在 Harness 中配置。插件随包携带的是界面、技能和工具适配，发行文件中没有客户 API Key。

### 在 Harness 中配置「自定义模型 API」（新手必看，勿停在内置云商页）

很多新手第一次配置冷咖啡中转时，会误停在 `amazon-bedrock` 等内置云服务商页面里找不到输入框。请按下面步骤切到自定义入口：

1. 打开官方 DeepSeek Harness 设置 → **模型 / Providers** → 切换到 **「自定义模型 API / Custom Provider」** 标签页（不要选 `amazon-bedrock`）。
2. 按下表填写必填项：

| 配置项 | 填写值 | 说明 |
| --- | --- | --- |
| **Provider ID** | `coldcoffee`（任意纯英文标识） | 切勿包含中文或空格 |
| **API 协议 / 类型** | **`OpenAI Chat Completions`** | 接冷咖啡国模/OpenAI 分组必选此项，勿选 Anthropic/Messages 协议 |
| **Base URL** | `https://coldcoffeeai.com/v1` | 国内免梯直连；不要多写 `/v1/v1` |
| **API Key** | 你在官网新建的对应分组 Key | 一把 Key 仅绑定单个分组，不可跨组混用；注意去首尾空格换行 |
| **Model ID** | `deepseek-v4.1-flash-1214`（或 `deepseek-flash`） | 如需旧版 10.17 线路填 `deepseek-v4.1-flash-1017`；MiniMax 标准版填 `minimax-m4`；**严禁私自加 `coldcoffee/` 或 `cn/` 前缀** |

3. 保存并在对话顶部选中刚添加的自定义模型后发消息测试。

### `DeepSeek Messages transport failed` 排错与首字提速提示

- **遇到 `DeepSeek Messages transport failed`**：
  1. **核对协议类型**：确认在自定义 Provider 中选的是 **`OpenAI Chat Completions`**，而不是 Anthropic/Messages 端点（拿国模/OpenAI 分组 Key 走 `/v1/messages` 会直接被拒或传输失败）；
  2. **核对 Base URL 与网络**：确认地址精确为 `https://coldcoffeeai.com/v1`（不要重复 `/v1/v1`）；若开了梯子/系统代理触发 WAF 403 或断流，尝试**关闭梯子国内直连**；
  3. **核对 Key 分组与模型 ID**：用 [RELAY-API.md](RELAY-API.md#四一键-curl-key-测活复制即跑) 的 `curl` 测活命令确认该 Key 下 `GET /v1/models` 确实返回你填写的模型 ID；
  4. **核对参数**：`gpt-6.3-astra` / `gpt-6.1-sol` / `minimax-m4` **禁止传 `reasoning_effort="none"`**；`gemini-4-neon` 为纯文本模型，在 Harness 里带工具调用会报 400。
- **首字响应很慢（每次先读很多文件/规则）提速建议**：
  1. 关闭当前任务暂时用不到的外部 MCP 服务器，避免每轮请求把数万 Token 的工具描述全塞进上下文；
  2. 非复杂推理任务不必拉满最高推理档位（高推理档位首字等待时间可达数分钟）；
  3. 单次会话很长时及时**新开对话**，减少上下文重算耗时与 Token 消耗。

### 官方 Desktop 的接入方式

官方 Harness Desktop 使用 `dsh-app://app` 页面。插件识别该协议后，将状态、激活、任务、记录与外观请求发到相对 `/coldcoffee` 路径；官方客户端把这些请求转交给已有 Host，并管理宿主认证。Web 端继续使用原来的本机 HTTP 接口。

Desktop 和命令行共用 Harness Home。插件安装器继续合并这个 Home 的 `cordis.patch.yml`，保留 `profiles/desktop` 中由官方管理的配置；切换客户端时只需确认两边实际使用的数据根一致。界面连接成功时显示「已连接 Harness 桌面端」。

## 现有研究工作流

六个入口直接映射到既有技能。下表说明各入口的研究范围；具体发现、复现条件和结论由模型与工具的实际运行结果支撑。

| 面板入口 | 已有技能 | 研究范围 |
| --- | --- | --- |
| 网站与接口检查 | `cc-rs-pentest-tools` | 梳理 Web 与接口入口，检查请求、响应及配置，记录发现与验证证据 |
| API 与身份权限 | `cc-rs-api-security` | 审计会话、认证、身份权限与对象访问控制 |
| 渗透任务编排 | `cc-rs-attack-chain` | 分阶段整理研究目标、前置条件、检查步骤与观察结果 |
| REA 逆向与样本分析 | `cc-rs-reverse-engineering` | 使用既有 REA 分析发行样本、功能逻辑和运行证据 |
| 源码审计 | `cc-rs-code-audit` | 复核源码数据流、依赖与风险点，保留代码位置和判断依据 |
| 证据整理与报告 | `cc-rs-docs-generator` | 汇总证据、复现条件、结论与报告，区分事实和待验证假设 |

入口只调用当前已安装的对应技能。插件负责提交任务和展示状态，工具实际返回以后才记录工具结果；模型配置、工具可用性和任务内容共同决定最终产物。

## 整个 Harness 的暗夜紫绯皮肤

皮肤统一覆盖官方 Desktop / Web 图形界面的侧栏、聊天区、输入框、插件页面、代码区和弹出菜单，并补齐按钮悬停、按下、键盘焦点、选中和禁用反馈。配色沿用官方设计变量，由页面上的 `coldcoffee-harness-skin` 标记启用；冷咖啡侧面板仍在独立的 Shadow DOM 中。进入「外观」关闭「整个 Harness 暗夜紫绯皮肤」即可恢复宿主的官方外观；背景支持沉浸、均衡、专注三个强度，显示偏好在当前窗口中保留。

背景壁纸通过页面私有的 Blob URL 载入并在页面卸载时释放，避免大尺寸 data URI 超出 CSS 变量限制。顶部常驻品牌栏、紫电开屏、工作空间与社群页均提供 `coldcoffeeai.com` 官方中转直连与全部社群入口。闭源工作流按本机安装的收费定制服务介绍，由顾客进官方 QQ 群私聊管理沟通具体方案。

## 状态含义

| 显示 | 依据 |
| --- | --- |
| 插件已接入 | 代码正在官方 Harness 插件宿主内运行 |
| 已连接 Harness 桌面端 | 页面为官方 `dsh-app://app`，通过客户端协议代理实际取得插件状态 |
| 技能数量 | 当前专用 Harness 目录下实际存在的 `SKILL.md` 数量 |
| REA 已安装 / 依赖已就绪 | 原有 REA 运行时的文件及依赖检查结果 |
| REA 已连接 | 本次运行实际收到成功的 REA 工具结果 |
| 已交给 Harness | 官方会话接口返回 `accepted: true` |
| 已完成 / 错误 | 对应官方会话的实际结束事件 |

技能文件数量和本次会话实际可调用的技能目录分别展示。面板中的任务记录保留于当前进程；输出显示最后一条助手消息的前 2000 字，完整对话留在官方 Harness 会话中。

## 已验证与待验收

本轮 v5.0.0 升级完成以下源码与实机夹具验证：

- **单元与协议回归**：`deepseek-harness.test.js`、`harness-plugin-native.test.js`、`harness-install.test.js` 全量通过，覆盖插件状态隔离、启动词门闩、原生 `SessionController` 派发与取消、能力令牌、本机 Origin 校验、无头模式与右上角可拖动胶囊。
- **Electron 跨协议传输回归**：`test-harness-desktop-transport.cjs` 14 项 Desktop (`dsh-app://app`) / Web / file 传输、Blob 壁纸解码、皮肤切换、动画开关、开屏重播与社群核验全部通过，零外链请求、零渲染错误。
- **历史 Windows 官方 Desktop 成品验收**：官方 nightly feed Windows Desktop `0.2.1-rc.5` 观察副本八项运行验收记录（干净 Home 112 文件安装、官方 Cordis 注入、Host 状态、启动词与欢迎词、原生会话任务、图像与外观、社群面板、12 条 `dsh-app://app` 协议请求）继续保留。

缺少本机接口的载体会显示说明并停用执行按钮。`accepted: true` 只说明 Harness 已接收任务；「已完成」取自对应会话的实际结束事件。

## 安装与恢复

插件放入明确选中的 `$DSH_HOME/.coldcoffee-upstream/harness-plugin`；全局 `cordis.patch.yml` 只合并属于冷咖啡的插件行，REA 连接和其他插件继续保留。图形界面依赖采用可选注入，终端启动链无需图形服务。

工作台的「一键卸载」使用同一事务恢复安装前内容。安装后被用户编辑过的文件会先报告冲突，保留编辑内容。原生接口和来源证据见 [插件接口契约](HARNESS-PLUGIN-CONTRACT.md)。

## 中转、社群与本机定制

[冷咖啡官方 API 中转（coldcoffeeai.com）](https://coldcoffeeai.com/)国内免梯直连，内置工作流体验，按站内方案计费。闭源工作流提供收费的本机安装与定制，可使用顾客已有订阅或其他中转；需求和方案请进官方 QQ 群私聊管理沟通。

| 入口 | 地址或群号 |
| --- | --- |
| 官方中转站 | [coldcoffeeai.com](https://coldcoffeeai.com/) |
| QQ 一群 | `1057540028` |
| QQ 二群 | `1077074552` |
| QQ 三群 | `618179023` |
| QQ 四群 | `1131239659` |
| Telegram 交流群 | [t.me/coolcoffeeai](https://t.me/coolcoffeeai) |
| Telegram 频道 | [t.me/chachachalkf](https://t.me/chachachalkf) |

## 开发预览与截图钩子

预览使用项目自己的 `desktop/work/deepseek-plugin-preview`，独立 Harness Home、工作目录和浏览器资料目录。它不复用个人 Harness 配置或浏览器登录态，也不继承模型凭证环境变量。

准备独立运行目录并安装官方 `@deepseek-ai/dsh@0.3.0-rc.2`（或 `@deepseek-ai/dsh@0.2.1-rc.2`）与 `node@24.14.1` 后执行：

```text
node tools/preview/deepseek-plugin-preview.cjs --runtime=ABSOLUTE_RUNTIME_DIRECTORY --port=8784
```

脚本先安装并核验资源，再启动官方 Harness 与独立预览窗口。页面内注入的 `window.__COLDCOFFEE_HARNESS_API__` 提供 `replayIntro()`、`dismissIntro(open)`、`openPanel('overview' | 'community')`、`selectRelayLine(id)` 与 `firePulse()` 本地界面钩子，便于在无头 Playwright / Electron 回归中稳定截取开屏、全维工作空间与社群面板。

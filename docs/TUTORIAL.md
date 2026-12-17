# 冷咖啡软件 · 新手保姆级图文使用教程与排错速查

> 桌面端 `v4.0.0-preview.1` 已全面升级黑曜战术 HUD、越狱破甲双核、106+ 逆向渗透技能库（Strike Suite v3.0）、6 引擎标准 MCP 配置器与 GPT-6.3 Astra 旗舰推荐位；Android `v3.3.0-preview.10` 和 iOS `v3.3.0-preview.10` 开发版保持原版本。
> 官方中转站：[https://coldcoffeeai.com/](https://coldcoffeeai.com/)（**国内免梯直连 `https://coldcoffeeai.com/v1`**）｜官方仓库：[3641397194-wq/gpt6-Astra](https://github.com/3641397194-wq/gpt6-Astra)

第一次打开仓库不知道下哪个文件、分不清开源工作台和中转 API、或接上客户端报 400/401/403/404/502？照着本教程 **6 步图文 + 客户端速查 + 报错秒查表** 走完即可跑通。

---

## 一、30 秒看懂三者关系（先选对路线，别走弯路）

很多新手把「免费开源工作台」「付费中转 API」「官方直连 / 收费闭源」混为一谈，先看这张对照表：

| 形态 | 它是什么 | 费用与依赖 | 适合谁 / 是否必须下载本软件 |
| --- | --- | --- | --- |
| **1. 免费开源工作台（本仓库 `gpt6-Astra`）** | 桌面安装器 + 本地技能包（16 入口、106+ 技能）+ 路由可视化 + 原创工具箱 | **软件本身完全免费开源**；不自带免费模型额度，模型额度来自你的中转 Key 或官方账号 | 想给 Codex / Claude Code / DeepSeek Harness / Cursor / WorkBuddy / OpenCode 等装开源工作流或一键写配置时，**需要下载桌面成品包** |
| **2. 冷咖啡按量中转 API（`coldcoffeeai.com`）** | 按实际调用量计费的 API 中转服务，提供 GPT-6.3 Astra、Claude、Gemini、DeepSeek、MiniMax、Kimi、GLM、Grok 等多分组，主力分组自带服务端工作流 | **按量充值计费**（官网买卡密兑换余额，无免费白嫖试用）；**国内可直接免梯直连 `https://coldcoffeeai.com/v1`** | 想最省心直接调用全线最新模型。**不强制下载本软件**，任何支持自定义 API 的客户端都能直接填 Key 使用 |
| **3. 官方直连（自有订阅 / 官方 Key）** | 直接用你自己在 OpenAI / Anthropic / Google 等官方充值的订阅或 API Key | 走你自己的官方费用 | 已有官方账号、只需给本机 AI 客户端加装开源技能包或配合收费闭源本机工作流 |
| **4. 独立收费闭源 / 专属定制工作流** | 独立交付并绑定安装到顾客本机的闭源工作流，可搭配你自己的官方订阅或其他兼容中转 | **独立收费服务**（与开源代码、中转余额分开计费） | 进文末四个官方 QQ 群之一联系群内管理咨询开通 |

> **一句话避坑**：
> - **下载成品认准 Releases，千万不要点绿色的 `Code → Download ZIP`**（那是源代码压缩包，里面没有 `.exe` / `.dmg` / `.apk`）。
> - **苹果手机提醒**：iOS 客户端当前**仅面向拥有 Mac + Xcode 的开发者自行编译签名**（尚未上架 App Store / TestFlight）；**普通 iPhone 用户建议直接使用支持自定义 OpenAI 接口的第三方 App（或网页端）填入冷咖啡中转地址与 Key**，不必花时间折腾无签名 `.app`。

---

## 二、第 1 步：认准成品安装包下载与验签

请直接点击下表对应系统的安装包直链（或打开仓库右侧 **Releases** 页面）：

| 你的设备 | 当前版本 | 应该下载哪个文件 |
| --- | --- | --- |
| **Windows 电脑**（最常用） | `4.0.0-preview.1` | [ColdCoffee-Workbench-Windows-4.0.0-preview.1-x64.exe ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-Windows-4.0.0-preview.1-x64.exe)（免安装便携版，双击即开） |
| **Mac 电脑（M1/M2/M3/M4 芯片）** | `4.0.0-preview.1` | [macOS arm64 .dmg ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-arm64-4.0.0-preview.1.dmg) · [.zip ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-arm64-4.0.0-preview.1.zip) |
| **Mac 电脑（老款 Intel 芯片）** | `4.0.0-preview.1` | [macOS x64 .dmg ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-x64-4.0.0-preview.1.dmg) · [.zip ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-x64-4.0.0-preview.1.zip) |
| **Linux 电脑** | `4.0.0-preview.1` | [.AppImage ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-Linux-x86_64-4.0.0-preview.1.AppImage) · [.deb ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-Linux-amd64-4.0.0-preview.1.deb) |
| **Android 安卓手机** | `3.3.0-preview.10` | [ColdCoffee-Mobile-Android-3.3.0-preview.10.apk ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/android-v3.3.0-preview.10/ColdCoffee-Mobile-Android-3.3.0-preview.10.apk)（直接安装） |
| **iPhone / iOS（仅开发者自签）** | `3.3.0-preview.10` | [iOS 源码 .zip ↗](https://github.com/3641397194-wq/gpt6-Astra/releases/download/ios-v3.3.0-preview.10/ColdCoffee-iOS-Source-3.3.0-preview.10.zip)（需 Mac + Xcode 自签，见 [IOS.md](IOS.md)；普通 iPhone 用户建议直接用第三方 OpenAI 兼容 App 填中转） |

### 安装前必看（SmartScreen / 杀软误报 / SHA-256 验签 / macOS）

- **Windows SmartScreen 蓝框**：首次打开若提示「Windows 已保护你的电脑」，点 **「更多信息 → 仍要运行」** 即可。
- **Windows Defender / 火绒报毒与 SHA-256 验签**：安装包为未购商业代码签名的 Electron 便携包，且内含安全研究技能文档，部分杀软可能启发式误报或在写盘时拦截。下载后先在 PowerShell 对照 Release 页面里的 `SHA256SUMS.txt` 核验完整性：
  ```powershell
  Get-FileHash .\ColdCoffee-Workbench-Windows-4.0.0-preview.1-x64.exe -Algorithm SHA256
  ```
  核对哈希与 `SHA256SUMS.txt` 一致后，把 `.exe` 与目标客户端目录（如 `%USERPROFILE%\.codex`、`%USERPROFILE%\.workbuddy`）加入 Windows Defender 或火绒排除项/白名单，再继续安装。
- **macOS 提示「已损坏，无法打开」或无法验证开发者**：拖入「应用程序」后，打开「终端」执行一次清除隔离属性命令再双击打开：
  ```bash
  xattr -cr /Applications/冷咖啡*.app
  ```

---

## 三、第 2 步：认识桌面工作台首页（打开后点哪里）

双击打开软件后，左侧导航和首屏只有 **4 个常用入口**，按图对号入座：

<p align="center">
  <a href="assets/tutorial/step1-home.png"><img src="assets/tutorial/step1-home.png" width="100%" alt="步骤1：冷咖啡桌面工作台首页标注图" /></a>
</p>

1. **① 一键破甲**：把开源技能包安装到你电脑里的 AI 软件（支持 Codex、Claude Code、Gemini、DeepSeek、GLM、Kimi、MiniMax、Grok、Cursor、WorkBuddy、OpenCode 等 **16 个入口**，含 Strike Suite v3.0 106+ 技能）。
2. **② 高级接入**：填写冷咖啡中转 Key、测试连通、查看真实模型目录、复制 Codex 配置或接入 OpenCode。
3. **③ 开始接入**：新手最推荐的 3 步图形向导，自动帮你把冷咖啡中转配置写进客户端并先做好备份。
4. **④ 去官网买 Key**：直达 [coldcoffeeai.com](https://coldcoffeeai.com/) 注册、买卡密兑换余额并新建分组 Key。

---

## 四、第 3 步：一键安装本地技能并激活（分清本地注入 vs 中转自带）

先分清两种工作流生效形态，避免装完还疑惑：
- **中转服务端自带工作流分组**：直接发任务即生效，无需强依赖本机装包。
- **本机「一键破甲」安装开源技能**：把规则写入本机客户端，适用于官方订阅直连、无工作流纯净分组或需要 106+ 逆向渗透技能/斜杠命令的场景；**安装后必须彻底重启目标软件并在新对话单独发 `冷咖啡` 验活**。

点左侧 **「一键破甲」** 进入 16 入口安装页：

<p align="center">
  <a href="assets/tutorial/step2-install.png"><img src="assets/tutorial/step2-install.png" width="100%" alt="步骤2：冷咖啡一键破甲安装标注图" /></a>
</p>

按下面 **3 步操作**：
1. **勾选目标软件**：右侧网格里勾选你电脑上要用的 AI 客户端（不想动的卡片点一下取消勾选，也可点左下角 **「只勾已发现」**）。
2. **点击红色「一键破甲」按钮**：程序先自动备份原始配置文件，再安全写入技能与规则；以后随时点下方 **「一键卸载」** 无损还原。
3. **彻底重启软件并发送激活口令**：
   - 安装提示成功后，**务必完全退出并重新打开目标 AI 软件**（确保系统托盘/后台进程也已退出）。
   - 新建一个对话，**单独发送三个字：`冷咖啡`**（不要加空格、标点或其他文字）。
   - 看到回复完整冷咖啡欢迎词，即代表本机技能已加载成功；日常发任务直接提需求即可，不必每轮都发激活词。

> 旧版本升级到 `v4.0.0-preview.1` 后，请重新点一次「一键破甲」覆盖写入，再重启目标软件以更新欢迎词与 Strike Suite v3.0 技能。更多机制说明见 [ACTIVATION.md](ACTIVATION.md)。

---

## 五、第 4 步：接入冷咖啡付费中转（分组选型 + 向导 + 客户端速查）

### 4.1 注册、查卡密充值与新建分组 Key

1. 打开 [https://coldcoffeeai.com/register](https://coldcoffeeai.com/register) 用邮箱注册并登录（遇人机验证或收不到验证码，见文末「注册登录排错」）。
2. 前往 [https://coldcoffeeai.com/buy-cards.html](https://coldcoffeeai.com/buy-cards.html) 购买卡密；下单完成后在订单页/发卡页查单复制卡密，到 [https://coldcoffeeai.com/redeem](https://coldcoffeeai.com/redeem) 兑换为站内余额（到账后若客户端仍提示余额不足，请刷新或重开会话）。
3. 在站内左侧点 **「API 密钥」→「新建 Key」**。

> **最关键规则（必读）**：
> 1. **建 Key 时选的是「分组」，不是具体某一个模型名**（比如新建页面里选 GPT 分组，客户端里再拉取或填写 `gpt-6.3-astra`）。
> 2. **一把 Key 严格绑定单个分组，绝对不能跨组混用**（拿 GPT 分组 Key 去调 Claude / Gemini / DeepSeek 必报 403/404；切模型大类必须换对应分组的新 Key）。
> 3. **客户端填写纯小写精确模型 ID，严禁私自加 `coldcoffee/` 或 `cn/` 前缀**（例如写 `gpt-6.3-astra`，切勿写成 `GPT-6.3 Astra`、`gpt-6.2-Astra` 或 `coldcoffee/deepseek-v4.1-flash`；一切以当前 Key 请求 `GET /v1/models` 返回的 `id` 字段为准）。

### 4.2 最新主力分组与精准模型 ID 选型表

| 场景 / 模型系列 | 建 Key 时选择 | 客户端填写的精准模型 ID（纯小写） | 关键注意点 |
| --- | --- | --- | --- |
| **GPT 旗舰主力（推荐首选）** | GPT 系列对应分组（两倍速 / 蓝队两倍速 / 八倍速 / Plus 等，按站内说明选带工作流或无工作流纯净线） | `gpt-6.3-astra`、`gpt-6.2-sol`、`gpt-6.1-sol` | `gpt-6.3-astra` / `gpt-6.1-sol` **禁止传 `reasoning_effort="none"`**；部分分组须保持 `stream: true`；部分分组不支持 Fast 开关（遇 502/503 先关 Fast） |
| **DeepSeek 高性价比国模（12.14 vs 10.17 必看）** | 国模 / DeepSeek 分组 | **新版 12.14**：`deepseek-v4.1-flash-1214`（别名 `deepseek-v4.1-flash` / `deepseek-flash`）<br>**旧版 10.17**：`deepseek-v4.1-flash-1017` | **12.14 与 10.17 是两套独立模型与独立线路**，按需选用精准 ID，不要把 `1017` 混当 `1214`；旧版 `deepseek-v3.1` 已下线 |
| **MiniMax M4** | 国模 / MiniMax 对应分组 | `minimax-m4`（兼容 `MiniMax-M4` / `minimax4`） | **中转当前主推标准版 `minimax-m4`**；客户端虽可识别 `MiniMax-M4-Highspeed` 名称，但中转若未上线极速版填之会报 404；同样**禁 `reasoning_effort="none"`** |
| **Kimi / GLM 国模** | 国模对应分组 | `kimi-k3.1-pro`、`glm-5.4` | 勿填过时的 `glm-5.3` 等旧名；走 OpenAI 兼容 `/v1`，勿用 Anthropic `/v1/messages` |
| **Claude 系列** | Claude 对应分组 | `claude-fable-5-2`（以及当前分组 `/v1/models` 返回的其他在售型号） | 严禁拼成不存在的 `claude-fable-5-1` 或旧日期后缀；`claude-fable-5-2` 要求 **adaptive thinking**（勿传旧式固定 `budget_tokens`）；Claude Code 填 `ANTHROPIC_BASE_URL=https://coldcoffeeai.com`（**不加 `/v1`**） |
| **Grok 系列** | Grok 对应分组 | `grok-4.7` | 旧版 `grok-4.3` 已下线；Grok 触发上游 403 内容审核拦截会按站内公示计次扣审核费 |
| **Gemini 4 系列** | Gemini 对应分组 | `gemini-4-neon`（以及其他当期 `/v1/models` 在售型号） | **`gemini-4-neon` 为纯文本模型**，必须关闭联网搜索、工具调用与图片/文件附件；原生接口 Base URL 填 `https://coldcoffeeai.com`（**勿加 `/v1beta`**），超时调至 **`>= 60s`**；旧版 `gemini-3.1-pro-preview-customtools` / `gemini-3-flash-preview` / `gemini-2.5-flash` 已下线 |
| **生图 / 视频专用** | 生图专用分组 / Seedance 视频专用分组 | 生图如 `gpt-image-2.6`；视频按 Seedance 分组说明 | **切勿填进普通聊天框**！生图走 `/v1/images/generations`，Seedance 视频走 `/v1/videos` |

> **计费与省钱提示**：
> - 中转按实际输入/输出 Token 与站内公示分组倍率计费；发起请求前网关会按最大可能消耗做**预扣费**（完成后按实扣结算多退少补），所以余额只剩几元时发起超长上下文或高推理档位请求仍可能触发 `insufficient balance`。
> - 省钱四招：① 定期开新会话控制上下文长度（避免触发超长上下文加价或 300K 上限）；② 关闭不用的 MCP 工具（单个重型 MCP 工具集定义即可多吃数万 Token）；③ 非难题不必拉满最高推理档位；④ 日常编码/对话优先选高性价比分组。

### 4.3 用工作台向导一键写入客户端（推荐新手）

在工作台首页点 **「开始接入」**，按图示 3 步完成：

<p align="center">
  <a href="assets/tutorial/step3-wizard.png"><img src="assets/tutorial/step3-wizard.png" width="100%" alt="步骤3：客户端中转接入向导标注图" /></a>
</p>

1. 选中你要接入的软件（**Codex / Claude Code / DeepSeek Harness / OpenCode**）。
2. 点 **「下一步：连接中转 →」**，粘贴你在官网新建的 Key，在返回的模型列表里选择可用模型（服务商返回 GPT-6.3 Astra 时会自动排在最前；刷新不会覆盖已选模型）。
3. 核对预览后点 **「确认连接」**（写前自动备份原配置），最后**完全退出并重启该客户端**。

如需手动查模型列表或复制 Codex 配置，可点左侧 **「高级接入」**：

<p align="center">
  <a href="assets/tutorial/step4-relay.png"><img src="assets/tutorial/step4-relay.png" width="100%" alt="步骤4：冷咖啡高级中转接入页标注图" /></a>
</p>

### 4.4 第三方客户端配置速查（覆盖全部主流工具）

**国内可免梯直连 `https://coldcoffeeai.com/v1`**，请勿多写一个 `/v1` 变成 `/v1/v1`：

| 客户端 | 接口地址（Base URL） | 关键配置与避坑要点 |
| --- | --- | --- |
| **Codex Desktop / CLI** | `https://coldcoffeeai.com/v1` | ① 若报错出现 `api.openai.com` 或 `CC Switch local proxy failed`，说明本机残留官方地址/环境变量或 CC Switch 反代冲突，先清除冲突并彻底重启；② 区分 **Responses API**（`wire_api = "responses"`）与 **Chat Completions**，部分账号仅支持 Chat Completions 而 `gpt-6.1-sol` 工具调用要求 Responses，报错时切换对应分组；③ **保持 `stream: true`**；④ 若不用本机网关，确认直连官网而非残留的 `127.0.0.1:xxxx`；⑤ 也可通过本机 MCP 挂载工作台（见 [RELAY-API.md](RELAY-API.md)）。 |
| **DeepSeek Harness (DSH)** | `https://coldcoffeeai.com/v1` | ① **别停在 `amazon-bedrock` 等内置云商页**！在设置里切到 **「自定义模型 API / Custom Provider」**，填自定义 Provider ID、协议选 **`OpenAI Chat Completions`**、Base URL 填 `https://coldcoffeeai.com/v1`、模型填 `deepseek-v4.1-flash-1214` 或 `deepseek-flash`；② **首字提速**：关闭无用规则/MCP、适当调低推理档位、定期新开会话清理超长上下文。详细见 [DEEPSEEK-PLUGIN.md](DEEPSEEK-PLUGIN.md)。 |
| **WorkBuddy** | 与宿主自身模型设置一致 | **宿主关系**：本工作台是「安装器与战情指挥舱」，**WorkBuddy 是独立宿主客户端**；先装好 WorkBuddy，再在工作台「一键破甲」勾选 WorkBuddy 写入 10 专精 Subagents + 13 条 `/coldcoffee:*` 斜杠 + REA/IDA MCP，重启后发 `冷咖啡` 生效。 |
| **Claude Code** | `ANTHROPIC_BASE_URL=https://coldcoffeeai.com` | **严禁在末尾加 `/v1`**（否则拼成 `/v1/v1/messages` 报 404）；`ANTHROPIC_AUTH_TOKEN` 填 Claude 分组 Key；遇 403 `content policy` 时客户端可能误弹 `Please run /login`，并非掉登录，调整措辞或新开对话即可。 |
| **Gemini 原生（喜鹊 / GeminiCLI 等）** | `https://coldcoffeeai.com` | **严禁在末尾加 `/v1beta`**；思考模型首字较慢，**超时时间务必调至 `>= 60s`**（建议 90–120s）；`gemini-4-neon` 须关闭联网搜索、工具调用和媒体附件。 |
| **Cherry Studio** | `https://coldcoffeeai.com/v1` | 新建自定义 OpenAI 兼容服务商，粘贴对应分组 Key 后点管理/拉取模型（或手动添加纯小写模型 ID）；使用推理模型时不要手动硬锁自定义 `temperature` 或把推理档位设为 `none`。 |
| **酒馆（SillyTavern）** | `https://coldcoffeeai.com/v1` | API 选 **Chat Completion** → 来源选 **Custom (OpenAI-compatible)** → Custom Endpoint 填 `https://coldcoffeeai.com/v1` → 填 Key 与纯小写模型 ID → **开启 Streaming（流式输出）**；调用推理模型或 `gemini-4-neon` 时关闭工具调用与非默认采样参数。 |
| **Cursor** | `https://coldcoffeeai.com/v1` | 在 `Models → OpenAI API Key` 勾选 **Override OpenAI Base URL** 填 `https://coldcoffeeai.com/v1` 与对应分组 Key，手动添加纯小写模型 ID；本地破甲规则由工作台一键写入 `~/.cursor/rules/cha-cursor.mdc`。 |
| **OpenCode** | 在工作台「开始接入 / 高级接入」一键写入 | 写入前先预览 `opencode.json` / `opencode.jsonc` 并自动备份；**使用 OpenCode 期间须保持冷咖啡桌面工作台本机网关运行**，关闭工作台会导致本地代理断连。 |
| **Seedance 视频 / 生图** | 视频 `/v1/videos` · 生图 `/v1/images/generations` | **不要把视频或生图模型填进普通聊天对话框**！使用对应专用分组 Key，按视频/生图专用端点或可视化页面提交任务。 |

完整 `config.toml`、`curl` 一键测活命令与协议端点表见 [RELAY-API.md](RELAY-API.md)。

---

## 六、第 5 步：Android / iPhone 手机端图文教程

Android 用户直接下载安装最新 `.apk` 即可（同签名支持从旧版直接覆盖安装，保留配置）；打开后按图示 3 步开聊：

<p align="center">
  <a href="assets/tutorial/step5-mobile.png"><img src="assets/tutorial/step5-mobile.png" width="100%" alt="步骤5：冷咖啡安卓手机端三步开聊教程图" /></a>
</p>

- **上传文件直接提问（`preview.10` 新功能）**：在「聊天」页点输入框左下角上传图片或文档，界面出现 **「正在引用：文件名」** 后直接发问或追问，随时可点取消引用。
- **安卓选型避坑**：填完 Key 后先点读取模型列表，优先选服务商返回的最新模型（如 `gpt-6.3-astra`、`deepseek-v4.1-flash-1214`、`minimax-m4`），不要保留老旧默认名导致 403/404。
- **iPhone 用户提醒**：iOS 开源端目前仅提供无签名开发附件与源码，需 Mac + Xcode 自签；普通苹果手机用户可直接用支持自定义 OpenAI 中转的第三方 App 填入 `https://coldcoffeeai.com/v1` 与 Key 使用。
- **隐私安全**：API Key 经 Android KeyStore / iOS Keychain 加密保存在本机，直连你配置的服务商。详见 [ANDROID.md](ANDROID.md)、[IOS.md](IOS.md) 与 [MOBILE-PRIVACY.md](MOBILE-PRIVACY.md)。

---

## 七、第 6 步：进阶功能（DeepSeek 冰蓝插件 / WorkBuddy 战情指挥舱 v3.0）

### 7.1 DeepSeek Harness 冰蓝插件 `v0.2.0`（悬浮条可自由拖动，不挡输入框）
在桌面工作台「一键破甲」勾选 **DeepSeek-V4.1-Flash-1214** 安装后，重启 DeepSeek Harness 即可开启冰蓝皮肤、动态开屏和 **「冷咖啡助手」** 悬浮入口：

<p align="center">
  <a href="assets/deepseek-harness-desktop-workspace-v7.png"><img src="assets/deepseek-harness-desktop-workspace-v7.png" width="100%" alt="DeepSeek Harness 冰蓝插件工作区截图" /></a>
</p>

- **悬浮条防遮挡操作技巧**：
  - 默认停靠在**右上角**，不压住底部的模型选择器、回退键和发送按钮；
  - **按住「冷咖啡助手」胶囊可自由拖到屏幕任意角落**，位置自动记忆；
  - 点胶囊右侧 **`−` 号** 可一键收起成**小圆球**；想复位时打开助手 →「外观」→ 点 **「重置位置」**。
- 详细插件说明、自定义 API 配置与 `DeepSeek Messages transport failed` 排错见 [DEEPSEEK-PLUGIN.md](DEEPSEEK-PLUGIN.md)。

### 7.2 WorkBuddy 暗夜绯红战情指挥舱 & 全客户端战情套件 v3.0
在「一键破甲」勾选 **WorkBuddy / Claude Code / Codex / Cursor** 即可自动部署 **Strike Suite v3.0**：**12 大实战通道、10 名专精 Subagents、13 条 `/coldcoffee:*` 斜杠命令、106+ 逆向渗透技能** 与 **6 引擎标准 MCP 配置器**（REA / IDA Pro / Ghidra / radare2 / 渗透工具链 / 工作台本机 MCP），并在桌面端新增独立 **「03 逆向渗透库」** 战区。详情见 [STRIKE-SUITE.md](STRIKE-SUITE.md)。

<p align="center">
  <a href="assets/workbuddy-strike-cockpit-v2.png"><img src="assets/workbuddy-strike-cockpit-v2.png" width="100%" alt="WorkBuddy 暗夜绯红战情指挥舱 v3.0 截图" /></a>
</p>

---

## 八、高频报错一表秒查（覆盖 80%+ 真实故障）

### 8.1 API 请求报错（400 / 401 / 403 / 404 / 429 / 502 / 503）

| 报错状态码 / 现象 | 真正原因 | 最快解决办法 |
| --- | --- | --- |
| **400 `does not support reasoning effort "none"`**（`gpt-6.1-sol` / `gpt-6.3-astra` / `minimax-m4`） | 推理模型不支持关闭思考（`none`） | 把 `reasoning_effort` 改为 `low` / `medium` / `high`，或在客户端删掉该字段 |
| **400 `claude-fable-5-2 requires adaptive thinking`** | 传了旧式固定 `budget_tokens` 思考参数 | 关闭旧式固定思考参数，改为 `thinking.type=adaptive` + `output_config.effort` 或留空 |
| **400 `temperature` / `top_p` 采样参数拒收** | 推理模型或 `claude-sonnet-5-5` 不接受非默认采样参数 | 在客户端重置或取消勾选自定义 `temperature` / `top_p` |
| **400 `Gemini 4 Neon is text-only: search, maps, other tools, media... disabled`** | `gemini-4-neon` 为纯文本模型，客户端开启了联网/工具/附件 | 关闭联网搜索、MCP/Function tools 与图片/文件附件，或换支持工具的模型分组 |
| **400 `Encrypted function output content could not be decrypted`** / **`这次请求没有被接受`** / **工具重名冲突** | 跨节点续传加密推理/工具状态失效，或客户端协作工具重名 | **直接新开一个对话**即可恢复，不要在原会话死循环重试 |
| **400 上下文超限（如超 `300000` Token / `context_length`）** | 单会话历史过长，或挂载了过多重型 MCP 工具描述 | **新开会话**，并在客户端关闭暂时不用的 MCP 服务器 |
| **400 协议/端点错配**（`requires Responses for tool calls; this account only supports Chat Completions` / `platform is not gemini` / `not supported on Chat Completions endpoint` / `Set stream to true` / `previous_response_id ... WebSocket v2`） | 分组平台、端点或流式开关与模型要求不一致 | ① 核对端点：OpenAI `/v1`、Claude `/v1/messages`、Gemini `/v1beta`、生图 `/v1/images/generations`、视频 `/v1/videos`；② 保持 **`stream: true`**；③ Codex 切到支持 Responses 的 GPT 分组，并清除 HTTP 模式下残留的 `previous_response_id` |
| **401 Unauthorized**（含 `Missing bearer ... api.openai.com`） | ① 客户端未切走官方地址或被 CC Switch 截胡；② Key 漏字/带空格换行/含全角字符；③ Key 已禁用或过期 | ① 检查环境变量与 `config.toml`，清掉 `api.openai.com` 与 CC Switch 冲突并彻底重启；② 重新纯净复制 Key（确保首尾无空格换行）；③ 用 [RELAY-API.md](RELAY-API.md#四一键-curl-key-测活复制即跑) 里的 `curl` 命令测活 |
| **403 `insufficient balance` / `Insufficient account balance`**（余额剩几元也报错） | 余额不足，或**长上下文/高倍率请求的预扣费门槛高于当前剩余余额** | 请求前网关按最大可能消耗预扣、结束后按实扣退还。请充值兑换卡密，或先新开短对话、调低推理档位 |
| **403 `a web page, not an API reply` / `403 Forbidden nginx`** | 代理/梯子出口 IP 被 WAF 网页拦截 | **关闭梯子直接国内直连 `https://coldcoffeeai.com/v1`**，或切换干净节点 |
| **403 `The upstream provider rejected this request under its content policy`（Claude Code 附带 `Please run /login`）** | 上游内容策略拦截触发 403，**不是账号掉登录** | **不用跑 `/login`**；精简/调整敏感表述或新开会话重试 |
| **403 `This group does not allow /v1/messages dispatch`** | 跨协议调用：拿 OpenAI/国模分组 Key 走了 Anthropic `/v1/messages` | 改走 OpenAI `/v1/chat/completions`，或换真正的 Claude 分组 Key |
| **403 `cyber_policy_session_blocked`** | 上游安全风控锁定了当前会话 | **立刻新开对话**继续任务，勿在被锁会话里反复重发 |
| **404 / 伪装 502 模型不可用**（`Model "..." is not supported` / `POST /v1/v1/messages`） | ① 跨组换 Key 忘了换模型名；② 误加了 `coldcoffee/` 或 `cn/` 前缀；③ 模型名有大写（如 `gpt-6.2-Astra`）；④ Base URL 多写了 `/v1` 或 `/v1beta`；⑤ 填了已下线老型号（`claude-fable-5-1`、`grok-4.3`、`gemini-3.1-pro-preview-customtools`、`gemini-3-flash-preview`、`deepseek-v3.1`、`MiniMax-M4-Highspeed`） | 先调 `GET /v1/models` 核对当前 Key 分组真实返回的**纯小写 `id`**；Claude Code 去掉 `/v1`，Gemini 原生去掉 `/v1beta`；不要私自拼前缀 |
| **429 `Too many pending requests` / `Concurrency limit exceeded` / `API key 额度已用完`** | 区分：① 单 Key 设了独立额度上限并已用尽；② 账号/渠道并发达到上限（并非总余额归零） | 去官网核对该 Key 是否设置了额度上限；若属并发限流，降低并发脚本速率、稍等几秒重试或切换分组 |
| **502 / 503 / 流式中断 / `127.0.0.1` 拒绝连接** | ① 报错指向 `http://127.0.0.1:xxxx`：客户端连着已关闭的本机工作台网关/反代；② 上游短时波动、Fast 模式不稳定或 `Billing service temporarily unavailable` | ① 重新打开工作台，或把客户端 Base URL 改回直连 `https://coldcoffeeai.com/v1`；② 关闭 Fast 模式、适当增大超时（`>= 60s`）并重试；持续故障请记录**北京时间 + 分组名 + 精确模型 ID + 状态码**发进官方群排查 |

### 8.2 下载、安装、注册、激活与退回官方订阅排错

| 遇到的问题 | 原因与最快解决办法 |
| --- | --- |
| **下载的压缩包里全是代码，没有 `.exe`** | 点成了 GitHub 绿色 `Code → Download ZIP`。回到本教程「第 1 步」直接点对应系统的 `.exe` / `.dmg` / `.apk` 成品链接。 |
| **Windows 写盘报错 `UNKNOWN` / `EPERM` / `EBUSY`（常见 `.coldcoffee-upstream/.../rce.md` 或 `.coldcoffee-history`）或火绒/Defender 报毒** | 杀毒软件实时监控拦截了安全研究技能文档写盘。先用 PowerShell `Get-FileHash` 对照 `SHA256SUMS.txt` 验签，确认无误后将软件及目标客户端目录（如 `%USERPROFILE%\.codex`、`%USERPROFILE%\.workbuddy`）加入白名单，彻底关闭目标软件后重试。 |
| **工作台报错「目标路径包含符号链接或目录联接」** | Windows 用户目录或目标目录被 OneDrive 重定向或设置了软链接/目录联接。按报错提示确认哪一层是链接，改选本机普通物理目录或解除目录重定向后重试。 |
| **工作台报错「配置文件类型或大小有误」/「REA 配置标记损坏或重复」/ `ByteString (>255)` / `new lines`** | ① 检查 API Key 与 Base URL 是否混入了中文、全角字符或多余换行，重新纯净复制；② 检查目标客户端的 `config.toml` 或 `AGENTS.md` 是否存在损坏或重复的冷咖啡标记段，备份后清理异常段落再重跑。 |
| **Codex 报错「无法加载 ChatGPT 配置」或 `os error 2`** | 旧版配置缺少 `magpie-models.json`。使用最新版工作台在 **「开始接入 → Codex → 预览 → 确认连接」** 重新写入一次，再彻底重启 Codex。 |
| **发了「冷咖啡」没弹出欢迎词 / 激活后依然拒答** | ① 确认安装后已**彻底退出并重启**目标软件；② 新开对话单独发 `冷咖啡` 三个字，不带空格标点；③ 确认没有选到「无工作流纯净分组」或被客户端自身 System Prompt 覆盖；④ 遇到上游云端安全拦截（403）属模型服务端策略，非本机装包失效，请新开会话调整表述。 |
| **官网 Cloudflare Turnstile 验证一直失败 / 注册收不到验证码（含 Gmail）/ 提示 `email already exists`** | ① **Turnstile 失败**：关闭或切换代理节点避开脏 IP，换 Chrome / Edge 无痕窗口重试；② **收不到验证码**：先查垃圾箱/推广箱（搜 `coldcoffee`），若 Gmail 延迟收不到建议换 QQ 邮箱或 Outlook 邮箱；③ **`email already exists`**：该邮箱已注册过（本站暂未开放自助找回密码），请直接尝试登录；如确已忘记密码，请加入下方官方 QQ 群私聊管理员人工核验处理，或改用其他邮箱重新注册。 |
| **不想用了怎么彻底还原 / 怎么切回官方订阅 / 备份文件在哪？** | **一键还原**：<br>- 技能卸载：工作台「一键破甲」→ 勾选对应软件 → 点 **「一键卸载」**，自动从原备份无损恢复；<br>- 中转恢复：工作台「开始接入」中点击恢复备份。<br>**备份磁盘位置**：<br>- 技能事务备份：各客户端配置目录下的 `.coldcoffee-history/`（如 `%USERPROFILE%\.codex\.coldcoffee-history\`、`~/.claude/.coldcoffee-history/`、`~/.workbuddy/.coldcoffee-history/`，旧版可能在 `cha-backups/`）；<br>- 中转接入向导备份：Windows `%APPDATA%\冷咖啡破甲工作台\visual-gateway\backups\`；macOS `~/Library/Application Support/冷咖啡破甲工作台/visual-gateway/backups/`；Linux `~/.config/冷咖啡破甲工作台/visual-gateway/backups/`。<br>**手动切回官方订阅 3 步**：<br>- **Codex**：编辑 `~/.codex/config.toml` 删除/注释 `model_provider = "coldcoffee"` 及 `[model_providers.coldcoffee]` 段，删除环境变量 `COLDCOFFEE_API_KEY`，重启 Codex 重新登录官方账号；<br>- **Claude Code**：删除系统/终端环境变量 `ANTHROPIC_BASE_URL` 与 `ANTHROPIC_AUTH_TOKEN`，重启 Claude Code 走官方登录；<br>- **DeepSeek Harness**：在设置里把当前模型切回官方默认 Provider 即可。 |

---

## 九、官方社群与技术支持

遇到排错表解决不了的问题，或想咨询 **独立收费闭源版 / 专属定制工作流**，请加入下方任意官方 QQ 群联系群内管理，或加入 Telegram 交流群与官方频道（提问报错请尽量附带：发生时间、分组名、精确模型 ID、完整状态码与脱敏报错信息，**切勿发送完整 API Key**）：

- **QQ 一群**：`1057540028` · **QQ 二群**：`1077074552` · **QQ 三群**：`618179023` · **QQ 四群**：`1131239659`
- **Telegram 聊天群**：[https://t.me/coolcoffeeai](https://t.me/coolcoffeeai) · **Telegram 更新频道**：[https://t.me/chachachalkf](https://t.me/chachachalkf)

<table>
<tr>
  <td width="25%" align="center"><a href="assets/qq-group-1.jpg"><img src="assets/qq-group-1.jpg" width="180" alt="冷咖啡 QQ 一群 1057540028 二维码" /></a><br /><strong>QQ 一群 <code>1057540028</code></strong></td>
  <td width="25%" align="center"><a href="assets/qq-group-2.jpg"><img src="assets/qq-group-2.jpg" width="180" alt="冷咖啡 QQ 二群 1077074552 二维码" /></a><br /><strong>QQ 二群 <code>1077074552</code></strong></td>
  <td width="25%" align="center"><a href="assets/qq-group-3.jpg"><img src="assets/qq-group-3.jpg" width="180" alt="冷咖啡 QQ 三群 618179023 二维码" /></a><br /><strong>QQ 三群 <code>618179023</code></strong></td>
  <td width="25%" align="center"><a href="assets/qq-group-4.jpg"><img src="assets/qq-group-4.jpg" width="180" alt="冷咖啡 QQ 四群 1131239659 二维码" /></a><br /><strong>QQ 四群 <code>1131239659</code></strong></td>
</tr>
</table>

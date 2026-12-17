# 冷咖啡中转 · API 协议、精准模型 ID 与排错速查

冷咖啡中转（[https://coldcoffeeai.com/](https://coldcoffeeai.com/)）是按量计费的付费 API 服务，**国内可直接免梯直连 `https://coldcoffeeai.com/v1`**。把 API 地址和 API Key 填进你常用的客户端即可使用，无需强制安装本桌面软件或本地 Skill 文件。主力分组内置服务端工作流随请求生效；具体工作流状态与可用模型以当前 Key 所属分组的实时返回为准。

本软件在「高级接入」与「开始接入」中提供连通测试、模型目录拉取、配置预览写入和自动备份恢复能力。

---

## 一、核心原则（90% 新手踩坑都在这 3 条）

1. **一把 Key 严格绑定单个分组，不可跨组混用**：在官网「API 密钥 → 新建 Key」时选的是**分组**（如 GPT、Claude、Gemini、国模、Grok、生图、Seedance 视频），不是具体某一个模型名；跨分组调用会直接报 `403` / `404`。
2. **模型 ID 必须纯小写且精准匹配 `/v1/models`**：切勿把展示名（如 `GPT-6.3 Astra`、`gpt-6.2-Astra`）当模型 ID，也**严禁私自拼接 `coldcoffee/` 或 `cn/` 前缀**（除非当前分组 `/v1/models` 返回项明确包含前缀）。
3. **协议与端点一一对应，严禁拼出 `/v1/v1` 或重复 `/v1beta`**：OpenAI、Anthropic、Gemini、生图、视频各自走独立协议端点，不要混用。

---

## 二、协议与端点对照表

| 协议 / 场景 | 客户端填写的 Base URL | 实际请求端点 | 鉴权方式 | 典型注意点 |
| --- | --- | --- | --- | --- |
| **OpenAI Chat Completions** | `https://coldcoffeeai.com/v1` | `POST /v1/chat/completions` | `Authorization: Bearer <KEY>` | 通用对话与大多数第三方客户端；部分分组须保持 `stream: true` |
| **OpenAI Responses（Codex 等）** | `https://coldcoffeeai.com/v1` | `POST /v1/responses` | `Authorization: Bearer <KEY>` | `gpt-6.1-sol` 工具调用等要求 Responses；若分组仅支持 Chat Completions 请换对应分组或改协议；HTTP 模式勿带 `previous_response_id` |
| **Anthropic Messages（Claude Code）** | **`https://coldcoffeeai.com`**（**勿加 `/v1`**） | `POST /v1/messages` | `x-api-key` 或 `ANTHROPIC_AUTH_TOKEN` | 加 `/v1` 会变成 `/v1/v1/messages` 报 404；非 Claude 分组（如国模）不支持 `/v1/messages`（报 403） |
| **Gemini 原生接口** | **`https://coldcoffeeai.com`**（**勿加 `/v1beta`**） | `POST /v1beta/models/<id>:generateContent` | `x-goog-api-key` 或查询参数 `key` | 仅限 Gemini 分组 Key；思考模型耗时较长，超时建议设 **`>= 60s`** |
| **生图专用接口** | `https://coldcoffeeai.com/v1` | `POST /v1/images/generations` | `Authorization: Bearer <KEY>` | 仅限生图专用分组（如 `gpt-image-2.6`），填进聊天端点会报 400 |
| **Seedance 视频专用接口** | `https://coldcoffeeai.com/v1` | `POST /v1/videos` | `Authorization: Bearer <KEY>` | 仅限 Seedance 视频专用分组，勿填进普通聊天对话框 |
| **查询当前 Key 可用模型** | `https://coldcoffeeai.com/v1` | `GET /v1/models` | `Authorization: Bearer <KEY>` | 免费验证 Key 连通性与精确模型 `id`，不扣生成费用 |
| **读取用量状态** | `https://coldcoffeeai.com/v1` | `GET /v1/usage` | `Authorization: Bearer <KEY>` | 异常或空值按实际状态显示；计费明细以官网控制台为准 |

---

## 三、主力模型精准 ID 对照表

> 以下模型 ID 供核对拼写；**每个账号/分组实际可调型号一律以当前 Key 的 `GET /v1/models` 返回为准**。

| 模型系列 | 精准模型 ID（纯小写） | 常见误填（会报 404/502） | 参数与使用注意点 |
| --- | --- | --- | --- |
| **GPT 旗舰** | `gpt-6.3-astra`、`gpt-6.2-sol`、`gpt-6.1-sol` | `GPT-6.3 Astra`、`gpt-6.2-Astra`、`gpt-6.3-sol`、`gpt-5.6-luna`、`coldcoffee/gpt-6.2-astra` | `gpt-6.3-astra` / `gpt-6.1-sol` **禁止 `reasoning_effort="none"`**；部分分组强制 `stream: true` |
| **DeepSeek（12.14 vs 10.17）** | **新版 12.14**：`deepseek-v4.1-flash-1214`（别名 `deepseek-v4.1-flash` / `deepseek-flash`）<br>**旧版 10.17**：`deepseek-v4.1-flash-1017` | `cn/deepseek-v4.1-flash`、`coldcoffee/deepseek-v4.1-flash`、`deepseek-v3.1` | **12.14 与 10.17 为独立模型与独立号池**，按需准确填写，不要混填；不支持 `/v1/messages` |
| **MiniMax M4** | `minimax-m4`（兼容 `MiniMax-M4` / `minimax4`） | `MiniMax-M4-Highspeed`（中转当前主推标准版，未上线时填极速版会 404） | **禁止 `reasoning_effort="none"`** |
| **Kimi / GLM** | `kimi-k3.1-pro`、`glm-5.4` | `glm-5.3`、`kimi-k3` | 走 OpenAI `/v1` 协议与对应国模分组 Key |
| **Claude** | `claude-fable-5-2`（及当期分组在售 Claude 型号） | `claude-fable-5-1`、`claude-sonnet-4-5-20250929`、`coldcoffee/claude-opus-5-5` | `claude-fable-5-2` 要求 **adaptive thinking**（勿传旧式固定 `budget_tokens`）；勿传非默认 `temperature` |
| **Grok** | `grok-4.7` | `grok-4.3`、`grok-4.5`（视当期分组列表） | 需 Grok 分组 Key；触发上游 403 内容审核拦截会按公示计次扣费 |
| **Gemini 4** | `gemini-4-neon`（及当期分组在售 Gemini 4 型号） | `gemini-3.1-pro-preview-customtools`、`gemini-3-flash-preview`、`gemini-2.5-flash`、`gemini-4-argon` | **`gemini-4-neon` 为纯文本模型**，必须关闭联网搜索、工具调用和媒体附件；超时 `>= 60s` |
| **生图 / 视频** | `gpt-image-2.6` / Seedance 分组对应型号 | 填进 `/v1/chat/completions` | 生图走 `/v1/images/generations`，视频走 `/v1/videos` |

---

## 四、一键 `curl` Key 测活（复制即跑）

拿到 Key 后不确定是 Key 问题还是客户端配置问题？直接把下面命令里的 `YOUR_API_KEY` 换成你的真实 Key 在终端执行（**切勿把带真实 Key 的命令或截图发到群里或公开仓库**）：

**macOS / Linux / Git Bash（查询当前 Key 绑定的真实模型 ID 列表）：**

```bash
curl -sS https://coldcoffeeai.com/v1/models \
  -H "Authorization: Bearer YOUR_API_KEY"
```

**Windows PowerShell（查询当前 Key 绑定的真实模型 ID 列表）：**

```powershell
curl.exe -sS https://coldcoffeeai.com/v1/models -H "Authorization: Bearer YOUR_API_KEY"
```

- 返回包含 `"data": [{"id": "..."}]`：说明 **Key 有效且本机网络直连畅通**，直接复制响应里的准确 `id` 填进客户端即可。
- 若需顺手测一次最小对话生成（将 `MODEL_ID` 替换为上一步返回的精确 `id`）：

```bash
curl -sS https://coldcoffeeai.com/v1/chat/completions \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"MODEL_ID","stream":true,"messages":[{"role":"user","content":"ping"}]}'
```

---

## 五、主流客户端配置速查

### 1. Codex Desktop / Codex CLI

文件位置：Windows `%USERPROFILE%\.codex\config.toml`，macOS / Linux `~/.codex/config.toml`。将 `MODEL_ID_FROM_MODELS` 替换为上一步 `GET /v1/models` 返回的精确小写 `id`；先检查本机是否残留官方 `OPENAI_BASE_URL` 或 CC Switch 本地代理冲突：

```toml
model_provider = "coldcoffee"
model = "MODEL_ID_FROM_MODELS"
# 仅在所选模型支持时启用（gpt-6.1-sol / gpt-6.3-astra 严禁填 "none"）：
# model_reasoning_effort = "high"

[model_providers.coldcoffee]
name = "冷咖啡中转"
base_url = "https://coldcoffeeai.com/v1"
env_key = "COLDCOFFEE_API_KEY"
wire_api = "responses"
requires_openai_auth = false
```

设置环境变量并启动（图形客户端须彻底退出重开以加载用户级环境变量）：

```powershell
# Windows PowerShell
$env:COLDCOFFEE_API_KEY = "YOUR_API_KEY"
codex
```

```bash
# macOS / Linux
export COLDCOFFEE_API_KEY='YOUR_API_KEY'
codex
```

> 配置字段参考：[Codex 官方配置参考](https://developers.openai.com/codex/config-reference/)。使用官方 Codex 时也可通过 `[mcp_servers.coldcoffee-workbench]` 挂载本工作台的只读 MCP，在工作台「03 逆向渗透库 → 6 引擎 MCP 配置器」一键复制 TOML 片段即可。

### 2. Claude Code

```bash
# macOS / Linux（Base URL 严禁加 /v1）
export ANTHROPIC_BASE_URL='https://coldcoffeeai.com'
export ANTHROPIC_AUTH_TOKEN='YOUR_CLAUDE_GROUP_API_KEY'
claude
```

```powershell
# Windows PowerShell
$env:ANTHROPIC_BASE_URL = "https://coldcoffeeai.com"
$env:ANTHROPIC_AUTH_TOKEN = "YOUR_CLAUDE_GROUP_API_KEY"
claude
```

### 3. DeepSeek Harness (DSH)

在官方 Harness 设置中切到 **「自定义模型 API / Custom Provider」**（不要停留在 `amazon-bedrock` 等内置云商页）：
- **Provider ID**：自定义英文标识（如 `coldcoffee`）
- **协议 / API 类型**：`OpenAI Chat Completions`
- **Base URL**：`https://coldcoffeeai.com/v1`
- **API Key**：国模/DeepSeek 分组 Key
- **Model ID**：`deepseek-v4.1-flash-1214`（或 `deepseek-flash`；需旧版填 `deepseek-v4.1-flash-1017`）

### 4. 其他常用客户端一句话配置

| 客户端 | 接入路径与要点 |
| --- | --- |
| **Gemini 原生（喜鹊 / GeminiCLI）** | Base URL 填 `https://coldcoffeeai.com`（**勿加 `/v1beta`**），超时设为 `>= 60s`，使用 `gemini-4-neon` 时关闭联网/工具/附件 |
| **Cherry Studio** | 新建自定义 OpenAI 兼容服务商，地址 `https://coldcoffeeai.com/v1`，填 Key 拉取纯小写模型 ID，推理模型不锁自定义 `temperature` |
| **酒馆（SillyTavern）** | `Chat Completion` → `Custom (OpenAI-compatible)` → Endpoint `https://coldcoffeeai.com/v1` → 开 `Streaming` → 推理/纯文本模型关闭工具与非默认采样参数 |
| **Cursor** | `Models → OpenAI API Key` 打开 `Override OpenAI Base URL` 填 `https://coldcoffeeai.com/v1`，手动添加纯小写模型 ID |
| **OpenCode** | 在冷咖啡工作台「开始接入 / 高级接入」走图形向导写入 `opencode.json` / `opencode.jsonc`；运行 OpenCode 期间保持桌面工作台本机网关开启 |
| **WorkBuddy** | WorkBuddy 为宿主 AI 客户端，先装好 WorkBuddy，再用冷咖啡桌面工作台一键部署 Strike Suite v3.0 技能、Subagents 与 MCP |
| **Seedance 视频 / 生图** | 分别走 `/v1/videos` 与 `/v1/images/generations`，使用对应专用分组 Key，切勿塞进聊天框 |

---

## 六、HTTP 400–503 报错排错速查表

| 状态码 | 典型报错特征 | 排查与修复动作 |
| --- | --- | --- |
| **400** | `does not support reasoning effort "none"` | `gpt-6.1-sol` / `gpt-6.3-astra` / `minimax-m4` 禁止 `none`，改为 `low`/`medium`/`high` 或省略 |
| **400** | `claude-fable-5-2 requires adaptive thinking` | 去掉旧式固定 `budget_tokens`，改用 `thinking.type=adaptive` + `output_config.effort` 或留空 |
| **400** | `temperature` / `top_p` / sampling 冲突 | 推理模型与 `claude-sonnet-5-5` 请保持默认采样参数，不要硬传自定义 `temperature` |
| **400** | `Gemini 4 Neon is text-only: ... disabled` | 关闭联网搜索、工具调用与图片/文件附件，或改用支持工具的模型 |
| **400** | `Encrypted function output could not be decrypted` / `这次请求没有被接受` | 加密推理/工具状态跨节点续传失败，**直接新开对话**即可，勿在原会话重试 |
| **400** | `requires Responses for tool calls; this account only supports Chat Completions` / `Set stream to true` / `platform is not gemini` / `not supported on Chat Completions endpoint` | 核对分组平台与端点协议，保持 `stream: true`，Codex 工具调用选支持 Responses 的 GPT 分组；生图/视频勿走聊天端点 |
| **400** | 上下文超限（如超 `300000` Token / `context_length`） | 新开对话，或关闭不必要的 MCP 工具以大幅压缩上下文占用 |
| **401** | `Invalid API key` / `Missing bearer ... api.openai.com` | 排查是否仍打到 `api.openai.com` 或被 CC Switch 截胡；确认 Key 无首尾空格/换行/中文全角字符；用上文 `curl` 测活 |
| **403** | `insufficient balance` / `Insufficient account balance` | 余额不足，或长上下文/高倍率**预扣费门槛**超过当前余额；请充值或新开短对话、降低推理档位 |
| **403** | `a web page, not an API reply` / `403 Forbidden nginx` | 代理节点触发 WAF，**关闭梯子改国内直连**或更换干净节点 |
| **403** | `content policy`（Claude Code 附带 `Please run /login`） | 上游内容策略拦截，并非掉登录，**不用运行 `/login`**，修改表述或新开会话 |
| **403** | `This group does not allow /v1/messages dispatch` | 拿 OpenAI/国模分组 Key 走了 Anthropic `/v1/messages`，切回 OpenAI 协议或换 Claude 分组 Key |
| **403** | `cyber_policy_session_blocked` | 上游风控锁住了当前会话，**立即新开对话**，勿在原会话反复重发 |
| **404** | `Model "..." is not supported` / `POST /v1/v1/messages` | ① 跨组换 Key 未换模型名；② 误加 `coldcoffee/` 或 `cn/` 前缀；③ 模型名含大写或拼错版本（如 `claude-fable-5-1`、`grok-4.3`、`gemini-3-flash-preview`、`MiniMax-M4-Highspeed`）；④ Base URL 多写了 `/v1` 或 `/v1beta` |
| **429** | `API key 额度已用完` / `Concurrency limit exceeded` / `Too many pending requests` | 区分单 Key 独立额度限额用尽（去官网调高或新建 Key）与并发超限（降并发、稍等重试或换分组） |
| **502 / 503** | `Upstream ... unavailable` / `stream interrupted` / `127.0.0.1` 连接被拒 / `Billing service temporarily unavailable` | ① 地址含 `127.0.0.1` 说明本地工作台网关/代理已关，重开工作台或改直连官网；② 关 Fast 模式、调大超时（`>= 60s`）重试；持续异常请附时间、分组、精确模型 ID 与状态码进群反馈 |

---

## 七、隐私、安全与独立服务边界

- 桌面端接入中转时仅将 Key 保存在当前会话内存，不自动写入公开仓库或配置导出文本；「复制 Key 设置命令」属于用户主动导出，执行后的环境变量保存在本机，请勿将含密钥的命令或截图发到群聊或工单。
- 中转用量费用与**收费闭源本机工作流 / 专属定制**分开计算。需要购买、定制或遇到疑难故障，请加入 [仓库主页四个官方 QQ 群](../README.md#冷咖啡社群)（`1057540028` / `1077074552` / `618179023` / `1131239659`）或 [Telegram 聊天群](https://t.me/coolcoffeeai)。更多图文步骤见 [新手保姆级图文教程](TUTORIAL.md)。

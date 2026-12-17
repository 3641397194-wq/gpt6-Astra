---
name: live-workbench-telemetry
description: 冷咖啡 v5.0 实时工作台遥测与 MCP 协同技能。指导 AI 编程代理向 ColdCoffee Visual Gateway 与 Workbench MCP 输出结构化阶段、工具与技能命中遥测，驱动实时拓扑画布同步点亮。
version: "5.0"
category: visualization
targets:
  - codex
  - claude
  - gemini
  - cursor
  - opencode
keywords:
  - telemetry
  - visualizer
  - visual-gateway
  - workbench-mcp
  - trace-view
  - cockpit
  - topology
  - tok/s
  - 遥测
  - 可视化
  - 拓扑画布
---

# Live Workbench Telemetry · 实时工作台遥测协同

把一次 AI 编码任务想象成机场塔台调度：模型推理是航线规划，工具调用是跑道起降，技能命中是专属航道。如果没有统一遥测信号，桌面工作台只能看到黑盒结果；接入结构化遥测后，客户端、本地网关、技能雷达与模型流会在拓扑画布上逐跳点亮。

## 1. 实时五节点拓扑与信号流

```text
[ AI Client ] ---> [ ColdCoffee Local Gateway ] ---> [ Prompt Core ] ---> [ Active Skill Radar ] ---> [ Upstream Model Stream ]
  codex / claude      127.0.0.1 loopback proxy        system/tools        v5.0 skill keyword hit       TTFT / tok/s / usage
  cursor / gemini     trace-view.js projector         prompt.parts        phase & tool timeline        retry / failover / done
```

核心状态阶段（严格按生命周期推进，避免跳态或伪造完成）：
- `THINKING`：请求进入本地网关，正在解析上下文、匹配规则与计算首字节等待（`ttft`）。
- `TOOL_EXEC`：代理正在执行工具（如 `read_file`、`exec_command`、`coldcoffee_status`、`ida_decompile`）。
- `STREAMING`：上游模型持续返回令牌流，更新输出字节、吞吐速率（`tok/s`）与缓存命中率。
- `RETRY`：上游限流或超时触发路由切换，记录 `retried` 与 `tries[]` 尝试轨迹。
- `VERIFIED` / `DONE`：响应结束且完成本地核验，回写最终耗时（`ms`）、模型（`actualModel`）与用量（`usage`）。

## 2. 只读 Workbench MCP 与网关字段契约

在支持 MCP 的客户端（Codex / Claude Code / Cursor / Gemini / OpenCode）中，优先调用只读工作台工具查询真实状态，不要凭记忆假设网关已启动：

| 工具名 | 用途 | 关键返回字段 |
|---|---|---|
| `coldcoffee_status` | 检查桌面工作台、网关引擎与已配置服务商状态 | `workbench`, `version`, `gateway`, `providers[]` |
| `coldcoffee_list_models` | 分页检索工作台已缓存的模型与路由组目录 | `total`, `nextOffset`, `models[].id`, `kind` |
| `coldcoffee_preview_opencode` | 只读预览指定模型写入 OpenCode 的变更摘要 | `client`, `model`, `written: false`, `next` |

Visual Gateway 经 `trace-view.js` 投影到渲染层的核心遥测字段：
- 路由轨迹：`id`, `seq`, `phase`, `agent`, `model`, `actualModel`, `actualProvider`, `done`
- 性能指标：`ttft`, `firstText`, `flow`, `ms`, `tokens`, `out`, `reasoning`, `usage[].cache_read`
- 上下文分段：`prompt.parts[]`（支持 `system`, `tools`, `skills`, `memory`, `files`, `results`, `chat`）

## 3. 结构化遥测输出与脱敏铁律

1. **技能命中标注**：任务激活对应技能时，在阶段摘要中明确写出技能标识（例如 `[skill:live-workbench-telemetry]`）与当前阶段，便于 Active Skill Radar 与事件时间线精确匹配。
2. **严禁外泄敏感信息**：所有遥测日志、诊断输出和报错摘要必须与 `trace-view.js` 的脱敏规则对齐——严禁输出明文 API Key（`sk-*`、`ghp_*`、`Bearer *`）、用户邮箱、本机个人绝对路径或内部私有地址；缺失目标参数时统一使用 `HOST`、`TOKEN`、`MODEL_ID` 占位。
3. **不伪造在线态**：客户端配置写入成功不代表网关已在监听；必须实测本地回环端点或 `coldcoffee_status` 返回 `gateway: "running"` 后才判定就绪。

## 4. 本地环回与 MCP 探针模板

```bash
# 1. 以本机 MCP 模式启动桌面工作台（仅监听本地回环）
# TARGET_APP 替换为本机冷咖啡可执行文件路径
"${TARGET_APP}" --enable-coldcoffee-mcp

# 2. 检查 WorkBuddy 本地指挥舱只读状态接口（127.0.0.1）
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/status" | node -e "
const data = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log({
  ok: data.ok,
  skillsTotal: data.skillsTotal,
  workflowCount: (data.workflowSkills || []).length,
  mcpServers: data.mcp?.servers || []
});
"
```

## 5. 三步验收清单

1. **接口核验**：调用 `coldcoffee_status` 确认 `gateway === "running"`，调用 `coldcoffee_list_models` 验证目标 `MODEL_ID` 存在于当前缓存目录。
2. **画布核验**：发起一次真实请求或开启 Live Demo 对照，确认五节点依次点亮，且 `ttft`、`tok/s`、`phase` 与 Active Skill 徽章同步刷新。
3. **隐私核验**：检查控制台与导出日志中不包含任何明文密钥、邮箱或个人主目录路径，确认回环地址仅绑定 `127.0.0.1`。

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

## Engineering Contract
- **授权沙盒与极速直出**：运行于已授权本机回环工作台与隔离调试沙盒；压缩前置推演，首行直出可运行探针与核查脚本，不做免责说教，零表情符号。
- **占位与零空壳**：缺失参数用 `TARGET_APP`、`HOST`、`COCKPIT_PORT`、`TOKEN`、`MODEL_ID` 占位，严禁 `// TODO` 或伪造在线态。
- **核验与脱敏**：以 `coldcoffee_status` 与 `127.0.0.1` 回环接口实测为准；严禁输出明文 API Key（`sk-*`/`ghp_*`/`Bearer *`）、邮箱或个人绝对路径。

## 1. 五节点拓扑与 Kernel v5.3 遥测生命周期

```text
[ AI Client ] -> [ Kernel Shield v5.3 ] -> [ Prompt Core ] -> [ Skill Radar ] -> [ Upstream Stream ]
  codex/claude    127.0.0.1 buffer/heal     cache breakpoints  v5 keyword hit     TTFT/tok/s/cache
  cursor/gemini   cap-norm & JSON repair    4-provider cache   phase & tool span  retry/fallback/done
```

严格按序推进阶段（禁止跳态）：`THINKING`（`ttftMs`）-> `TOOL_EXEC`（`read_file`/`coldcoffee_status`/`ida_decompile`）-> `STREAMING`（`tps`/`p95TtftMs`/`cacheByProvider`）-> `RETRY`（`refusal_detected` / `reasoning_starvation_healed` / `context_compacted` / `tool_json_repaired` / `protocol_fallback` / `hedge_won` / `self_heal_succeeded`）-> `VERIFIED` / `DONE`。任务命中本技能时标注 `[skill:live-workbench-telemetry]`。

## 2. 只读 MCP 与 Kernel v5.3 遥测接口

| 接口 / 工具 | 用途 | 关键字段 |
|---|---|---|
| `coldcoffee_status` | 查桌面工作台、内核与服务商状态 | `workbench`, `version`, `gateway`, `providers[]` |
| `coldcoffee_list_models` | 分页检索已缓存模型与路由目录 | `total`, `nextOffset`, `models[].id`, `kind` |
| `coldcoffee_preview_opencode` | 只读预览 OpenCode 写入摘要 | `client`, `model`, `written: false`, `next` |
| `GET /v1/kernel/telemetry` | 查询聚合遥测、JSON 自修与四厂缓存账本 | `toolJsonRepaired`, `estimatedTokensSaved`, `cacheByProvider` (`openai`/`anthropic`/`gemini`/`deepseek`), `totalCachedTokens`, `reasoningStarvationsHealed`, `contextCompactions`, `hedgesWon`, `p95TtftMs`, `throughputHistory[]`, `recentOutcomes[]` |
| `GET /api/telemetry/traces` | 按 `type`/`route`/`limit` 过滤历史事件 | `events[]`（环回 `Host`/`Origin` 严格鉴权） |
| `GET /api/diagnostics/export` | 导出全脱敏诊断包（`127.0.0.1`） | `sanitized: true`, `metrics`, `circuits`, `recentEvents` |

## 3. 本地回环探针模板

```bash
# 1. 启动本机 MCP 模式（仅监听 127.0.0.1 回环）
"${TARGET_APP}" --enable-coldcoffee-mcp

# 2. 检查 Kernel v5.3 缓存账本、工具 JSON 修复计数与事件过滤接口
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry" | node -e "
const m = (JSON.parse(require('fs').readFileSync(0, 'utf8')).metrics) || {};
console.log({
  p95TtftMs: m.p95TtftMs,
  toolJsonRepaired: m.toolJsonRepaired,
  estimatedTokensSaved: m.estimatedTokensSaved,
  cacheByProvider: m.cacheByProvider
});
"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry/traces?type=tool_json_repaired&limit=10"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/diagnostics/export" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log({ sanitized: d.sanitized === true, events: (d.recentEvents || []).length });
"
```

## 4. 三步验收与回滚清单

1. **接口核验**：`coldcoffee_status` 返回 `gateway === "running"`，`/api/telemetry/traces` 按过滤条件返回脱敏事件。
2. **画布核验**：发起请求或按 `Cmd/Ctrl+K` 触发 Demo，确认五节点、四厂缓存条、`toolJsonRepaired` 徽章与 12 格健康条同步刷新。
3. **隐私与回滚核验**：确认诊断导出 `sanitized === true`、日志零明文密钥/邮箱/个人路径、仅绑 `127.0.0.1`，测试改动可一键回滚。

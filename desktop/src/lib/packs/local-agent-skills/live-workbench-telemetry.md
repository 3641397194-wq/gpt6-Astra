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

## 1. 五节点拓扑与 Kernel v5.5 遥测生命周期

```text
[ AI Client ] -> [ Kernel Shield v5.5 ] -> [ Prompt Core ] -> [ Skill Radar ] -> [ Upstream Stream ]
  codex/claude    schema-heal & cascade     cache breakpoints  v5 keyword hit     headroom & 7-phase
  cursor/gemini   loop-break & auto-cont    4-provider cache   phase & tool span  waterfall / retry
```

严格按序推进阶段（禁止跳态）：`THINKING`（`ttftMs`）-> `TOOL_EXEC`（`read_file`/`coldcoffee_status`/`ida_decompile`）-> `STREAMING`（`tps`/`p95TtftMs`/`cacheByProvider`/`headroom`）-> `RETRY`（`refusal_detected` / `reasoning_starvation_healed` / `context_compacted` / `tool_json_repaired` / `loop_broken` / `stream_continued` / `headroom_low` / `schema_validation_failed` / `schema_healed` / `cascade_escalated` / `cascade_budget_warn` / `protocol_fallback` / `hedge_won` / `self_heal_succeeded`）-> `VERIFIED` / `DONE`。命中本技能时标注 `[skill:live-workbench-telemetry]`。

## 2. 只读 MCP 与 Kernel v5.5 遥测接口

| 接口 / 工具 | 用途 | 关键字段 |
|---|---|---|
| `coldcoffee_status` | 查桌面工作台、内核与服务商状态 | `workbench`, `version`, `gateway`, `providers[]` |
| `coldcoffee_list_models` | 分页检索已缓存模型与路由目录 | `total`, `nextOffset`, `models[].id`, `kind` |
| `coldcoffee_preview_opencode` | 只读预览 OpenCode 写入摘要 | `client`, `model`, `written: false`, `next` |
| `GET /v1/kernel/telemetry` | 查询聚合遥测、Schema 自愈、级联升级与 7 阶段瀑布 | `schemaValidationsFailed`, `schemaHealsLocal`, `schemaHealsRetry`, `escalationsTriggered`, `escalationsSucceeded`, `escalationRate`, `loopsBroken`, `streamContinuations`, `headroomLowEvents`, `toolJsonRepaired`, `estimatedTokensSaved`, `cacheByProvider`, `routes[].headroom`, `omni.waterfall[]` (`flags.{schemaHealed,escalated}`) |
| `GET /api/telemetry/traces` | 按 `type`/`route`/`limit` 过滤事件 | `all/heal/fallback/compact/hedge/tool/loop/continue/headroom/schema/cascade` |
| `GET /api/diagnostics/export` | 导出全脱敏诊断包（`127.0.0.1`） | `sanitized: true`, `schemaVersion: '5.5.0'`, `metrics`, `circuits`, `waterfall` |

## 3. 本地回环探针模板

```bash
# 1. 启动本机 MCP 模式（仅监听 127.0.0.1 回环）
"${TARGET_APP}" --enable-coldcoffee-mcp

# 2. 检查 Kernel v5.5 Schema 自愈、级联升级、循环熔断与脱敏诊断导出
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry" | node -e "
const t = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const m = t.metrics || {};
console.log({
  schemaHealsLocal: m.schemaHealsLocal, schemaHealsRetry: m.schemaHealsRetry,
  escalationsTriggered: m.escalationsTriggered, escalationRate: m.escalationRate,
  loopsBroken: m.loopsBroken, waterfallRows: (t.omni?.waterfall || []).length
});
"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry/traces?type=schema,cascade&limit=10"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/diagnostics/export" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log({ sanitized: d.sanitized === true, schemaVersion: d.schemaVersion });
"
```

## 4. 三步验收与回滚清单

1. **接口核验**：`coldcoffee_status` 返回 `gateway === "running"`，`/api/telemetry/traces` 按过滤条件返回脱敏事件。
2. **画布核验**：按 `Cmd/Ctrl+K` 触发 Demo，确认 7 阶段瀑布（`SCH`/`ESC` 徽章）、RPM/TPM 余量条与四厂缓存条同步刷新。
3. **隐私与回滚核验**：确认诊断导出 `sanitized === true`、日志零明文密钥/邮箱/个人路径、仅绑 `127.0.0.1`，测试改动可一键回滚。

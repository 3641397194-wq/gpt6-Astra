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

## 1. 五节点拓扑与 Kernel v5.7 遥测生命周期

```text
[ AI Client ] -> [ Kernel Shield v5.7 ] -> [ Prompt Core ] -> [ Skill Radar ] -> [ Upstream Stream ]
  codex/claude    OTLP & thinking guard     MCP tool minify    v5 keyword hit     Gradient2 SLO &
  cursor/gemini   0ms memo & cascade        12B MIME / cache   phase & tool span  7-phase waterfall
```

严格按序推进阶段（禁跳态）：`THINKING`（`ttftMs`/`thinkingTokensEst`/`thinkingMs`）-> `TOOL_EXEC`（`read_file`/`coldcoffee_status`/`ida_decompile`）-> `STREAMING`（`tps`/`p95TtftMs`/`cacheByProvider`/`headroom`/`sloTuner`）-> `RETRY`（`refusal_detected`/`tool_json_repaired`/`loop_broken`/`stream_continued`/`schema_healed`/`cascade_escalated`/`cache_memo_hit`/`request_coalesced`/`multimodal_repaired`（零 base64）/`slo_tuner_adjusted`/`tool_schema_minified`/`thinking_runaway_stopped`/`otlp_batch_exported`/`self_heal_succeeded`）-> `VERIFIED` / `DONE`。命中标 `[skill:live-workbench-telemetry]`。

## 2. 只读 MCP 与 Kernel v5.7 遥测接口

| 接口 / 工具 | 用途 | 关键字段 |
|---|---|---|
| `coldcoffee_status` / `coldcoffee_list_models` | 查状态与分页模型目录 | `gateway`, `providers[]`, `total`, `models[].id` |
| `coldcoffee_preview_opencode` | 只读预览 OpenCode 配置 | `client`, `model`, `written: false`, `next` |
| `GET /v1/kernel/telemetry` | 聚合遥测、OTLP、MCP 压缩、思考护栏与瀑布 | `otlpSpansExported`, `toolSchemasMinified`, `toolSchemaTokensSavedEst`, `thinkingRunawaysStopped`, `totalThinkingTokens`, `memoHits`, `coalescedRequests`, `multimodalRepairs`, `sloTuner`, `omni.waterfall[]` (`traceId`, `thinkingMs`, `flags.{thinkingRunaway,toolsMinified,memoHit,coalesced,mediaRepaired,schemaHealed,escalated}`) |
| `GET /v1/kernel/traces/otlp` | 脱敏 W3C OTLP/JSON 轨迹 | `resourceSpans[].scopeSpans[].spans[]`（Cockpit: `/api/telemetry/otlp?limit=64`） |
| `GET /api/telemetry/traces` | 按 `type`/`route` 过滤 | `all/heal/compact/hedge/tool/loop/continue/headroom/schema/cascade/memo/media/slo/otlp/thinking/minify` |
| `GET /api/diagnostics/export` | 脱敏诊断包（`127.0.0.1`） | `sanitized: true`, `schemaVersion: '5.7.0'`, `metrics`, `circuits`, `waterfall` |

## 3. 本地回环探针模板

```bash
# 1. 启动本机 MCP 模式（仅监听 127.0.0.1 回环）
"${TARGET_APP}" --enable-coldcoffee-mcp

# 2. 检查 Kernel v5.7 OTLP、MCP 压缩、思考护栏与脱敏诊断导出
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry" | node -e "
const t = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const m = t.metrics || {};
console.log({
  otlpExported: m.otlpSpansExported, toolMinifySaved: m.toolSchemaTokensSavedEst,
  thinkingCut: m.thinkingRunawaysStopped, memoHits: m.memoHits
});
"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry/otlp?limit=10"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/diagnostics/export" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log({ sanitized: d.sanitized === true, schemaVersion: d.schemaVersion });
"
```

## 4. 三步验收与回滚清单

1. **接口核验**：`coldcoffee_status` 返回 `gateway === "running"`，`/api/telemetry/otlp` 与 `/api/telemetry/traces` 返回脱敏 W3C 轨迹与事件且零 base64。
2. **画布核验**：按 `Cmd/Ctrl+K` 触发 Demo，确认 7 阶段瀑布（`THK`/`MIN`/`MEMO`/`COAL`/`MIME`/`SCH`/`ESC` 徽章）与 `[EXPORT OTLP]` 正常。
3. **隐私与回滚核验**：确认诊断导出 `sanitized === true`、零明文密钥/邮箱/个人路径、仅绑 `127.0.0.1`，改动可一键回滚。

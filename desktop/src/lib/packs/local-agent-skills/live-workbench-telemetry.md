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

## 1. 五节点拓扑与 Kernel v5.9 遥测生命周期

```text
[ AI Client ] -> [ Kernel Shield v5.9 ] -> [ Prompt Core ] -> [ Skill Radar ] -> [ Upstream Stream ]
  codex/claude    Chaos-Sim & Egress DLP    MCP minify & OTLP  v5 keyword hit     Gradient2 SLO &
  cursor/gemini   Budget / 0ms memo         12B MIME / cache   phase & tool span  7-phase + Diff
```

严格按序推进阶段（禁跳态）：`THINKING`（`ttftMs`/`thinkingTokensEst`）-> `TOOL_EXEC`（`read_file`/`coldcoffee_status`/`ida_decompile`）-> `STREAMING`（`tps`/`p95TtftMs`/`cacheByProvider`/`sloTuner`/`budget`）-> `RETRY`（`refusal_detected`/`loop_broken`/`schema_healed`/`cascade_escalated`/`cache_memo_hit`/`multimodal_repaired`（零 base64）/`tool_schema_minified`/`thinking_runaway_stopped`/`otlp_batch_exported`/`egress_secret_detected`（零原值）/`budget_downgraded`/`chaos_fault_injected`/`chaos_drill_completed`）-> `VERIFIED` / `DONE`。命中标 `[skill:live-workbench-telemetry]`。

## 2. 只读 MCP 与 Kernel v5.9 遥测接口

| 接口 / 工具 | 用途 | 关键字段 |
|---|---|---|
| `coldcoffee_status` / `list_models` / `preview_opencode` | 状态、模型与只读配置预览 | `gateway`, `providers[]`, `models[].id`, `written: false` |
| `GET /v1/kernel/telemetry` | 聚合遥测、Chaos、预算、DLP 与瀑布 | `chaos` (`grade`/`recoveryRatePct`/`recentDrills`), `budget`, `egressSecretsRedacted`, `otlpSpansExported`, `memoHits`, `omni.waterfall[]` (`traceId`, `transformDiff`, `flags.{chaosDrill,dlpRedacted,budgetAction,thinkingRunaway,toolsMinified,memoHit,schemaHealed,escalated}`) |
| `GET/POST /kernel/chaos` & `/kernel/budget` | 回环混沌压测（默认关、自动撤防）与预算上限 | `action: arm/disarm/run_battery/reset`, `maxFaultCount`, `ttlMs`, `maxUsdPerSession`（Cockpit: `/api/chaos`, `/api/budget`） |
| `GET /v1/kernel/traces/otlp` & `/api/telemetry/traces` | W3C OTLP/JSON 轨迹与事件过滤 | `resourceSpans[]`, `type=heal/schema/cascade/memo/media/slo/otlp/thinking/minify/dlp/budget/chaos` |
| `GET /api/diagnostics/export` | 脱敏诊断包（`127.0.0.1`） | `sanitized: true`, `schemaVersion: '5.9.0'`, `metrics`, `waterfall` |

## 3. 本地回环探针模板

```bash
# 1. 启动本机 MCP 模式并运行确定性种子模糊回归（>=1500 断言）
"${TARGET_APP}" --enable-coldcoffee-mcp
FUZZ_SEED=0xC0FFEE59 node --test desktop/tests/coldcoffee-kernel-fuzz.test.js

# 2. 检查 Kernel v5.9 Chaos 韧性评分、预算、DLP 与脱敏导出
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/chaos"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry" | node -e "
const t = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const m = t.metrics || {};
console.log({ chaos: m.chaos?.grade, budget: m.budget?.status, dlp: m.egressSecretsRedacted, otlp: m.otlpSpansExported });
"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/diagnostics/export" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log({ sanitized: d.sanitized === true, schemaVersion: d.schemaVersion });
"
```

## 4. 三步验收与回滚清单

1. **接口核验**：`coldcoffee_status` 返回 `gateway === "running"`，`/api/chaos`、`/api/budget`、`/api/telemetry/otlp` 返回脱敏数据且零密钥/零 base64。
2. **画布核验**：点击 `CHAOS A+` 或 `Cmd/Ctrl+K` `[RUN CHAOS BATTERY]`，确认 7 阶段瀑布（`CHS`/`DLP`/`BDG`/`THK`/`MIN`/`SCH`/`ESC`）与抽屉 `[TRANSFORM DIFF]` 正常。
3. **隐私与回滚核验**：确认诊断导出 `sanitized === true`、Chaos 默认关闭且仅绑 `127.0.0.1`，改动可一键回滚。

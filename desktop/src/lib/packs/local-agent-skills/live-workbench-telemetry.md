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

## 1. 五节点拓扑与 Kernel v6.1 遥测生命周期

```text
[ AI Client ] -> [ Kernel Shield v6.1 ] -> [ Prompt Core ] -> [ Skill Radar ] -> [ Upstream Stream ]
  codex/claude    WS Realtime & Plugins     MCP minify & OTLP  v5 keyword hit     Local Hybrid & SLO
  cursor/gemini   Chaos / DLP / Budget      12B MIME / cache   phase & tool span  7-phase + Diff A/B
```

严格按序推进阶段（禁跳态）：`THINKING`（`ttftMs`/`thinkingTokensEst`）-> `TOOL_EXEC`（`read_file`/`coldcoffee_status`）-> `STREAMING`（`tps`/`cacheByProvider`/`sloTuner`/`budget`/`realtime`）-> `RETRY`（`refusal_detected`/`loop_broken`/`schema_healed`/`cascade_escalated`/`cache_memo_hit`/`multimodal_repaired`（零 base64）/`tool_schema_minified`/`thinking_runaway_stopped`/`otlp_batch_exported`/`egress_secret_detected`（零原值）/`budget_downgraded`/`chaos_drill_completed`/`plugin_short_circuit`/`realtime_cswsh_blocked`/`hybrid_local_fallback`）-> `VERIFIED` / `DONE`。命中标 `[skill:live-workbench-telemetry]`。

## 2. 只读 MCP 与 Kernel v6.1 遥测接口

| 接口 / 工具 | 用途 | 关键字段 |
|---|---|---|
| `coldcoffee_status` / `list_models` / `preview_opencode` | 状态、模型与配置预览 | `gateway`, `providers[]`, `models[].id`, `written: false` |
| `GET /v1/kernel/telemetry` | WS、本地混合、插件、Chaos、预算、DLP 与瀑布 | `realtime` (`activeSessions`/`avgVoiceTtfaMs`/`cswshBlocked`), `localEngines` (`onlineCount`/`hybridFallbacks`), `plugins`, `chaos.grade`, `budget`, `omni.waterfall[]` (`traceId`, `transformDiff`, `flags.{realtimeSession,localFallback,pluginShortCircuit,chaosDrill,dlpRedacted,budgetAction}`) |
| `GET/POST /kernel/{local-engines,plugins,chaos,budget}` | `127.0.0.1` 本地引擎探测、插件、混沌与预算 | `POST /kernel/local-engines/probe`, `name`/`enabled`, `action: run_battery`, `maxUsdPerSession`（Cockpit: `/api/...`） |
| `GET /v1/kernel/traces/otlp` & `/api/telemetry/traces` | W3C OTLP/JSON 与过滤 | `resourceSpans[]`, `type=heal/schema/cascade/memo/otlp/dlp/budget/chaos/plugins/realtime/local` |
| `GET /api/diagnostics/export` | 脱敏诊断包（`127.0.0.1`） | `sanitized: true`, `schemaVersion: '6.1.0'`, `metrics`, `waterfall` |

## 3. 本地回环探针模板

```bash
# 1. 启动本机 MCP、离线黄金磁带回放与种子模糊回归
"${TARGET_APP}" --enable-coldcoffee-mcp
node desktop/scripts/kernel-replay-cli.cjs --assert-min-score=100
FUZZ_SEED=0xC0FFEE59 node --test desktop/tests/coldcoffee-kernel-fuzz.test.js

# 2. 检查 Kernel v6.1 本地引擎、WS 实时、插件、Chaos 与脱敏导出
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/local-engines"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry" | node -e "
const t = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const m = t.metrics || {};
console.log({ ws: m.realtime?.activeSessions, local: m.localEngines?.onlineCount, plugins: m.plugins?.active, chaos: m.chaos?.grade });
"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/diagnostics/export" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log({ sanitized: d.sanitized === true, schemaVersion: d.schemaVersion });
"
```

## 4. 三步验收与回滚清单

1. **接口核验**：`coldcoffee_status` 返回 `gateway === "running"`，`/api/local-engines` 仅探 `127.0.0.1`，WS 拒绝跨源 CSWSH（403），导出零密钥/零 base64。
2. **画布核验**：验证 `[SAVE AS CASSETTE]`、瀑布双会话对比（`PIN A`/`COMPARE B`）、`WS`/`LOC`/`PLG`/`CHS` 徽章与 `[TRANSFORM DIFF]` 正常。
3. **隐私与回滚核验**：确认 `sanitized === true`、仅绑 `127.0.0.1`，改动可一键回滚。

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

## 1. 五节点拓扑与 Kernel v5.6 遥测生命周期

```text
[ AI Client ] -> [ Kernel Shield v5.6 ] -> [ Prompt Core ] -> [ Skill Radar ] -> [ Upstream Stream ]
  codex/claude    0ms memo & coalesce       12B MIME & schema  v5 keyword hit     Gradient2 SLO &
  cursor/gemini   loop-break & cascade      4-provider cache   phase & tool span  7-phase waterfall
```

严格按序推进阶段（禁止跳态）：`THINKING`（`ttftMs`）-> `TOOL_EXEC`（`read_file`/`coldcoffee_status`/`ida_decompile`）-> `STREAMING`（`tps`/`p95TtftMs`/`cacheByProvider`/`headroom`/`sloTuner`）-> `RETRY`（`refusal_detected`/`context_compacted`/`tool_json_repaired`/`loop_broken`/`stream_continued`/`headroom_low`/`schema_healed`/`cascade_escalated`/`cache_memo_hit`/`request_coalesced`/`multimodal_repaired`（严禁含原始 base64）/`slo_tuner_adjusted`/`protocol_fallback`/`self_heal_succeeded`）-> `VERIFIED` / `DONE`。命中时标 `[skill:live-workbench-telemetry]`。

## 2. 只读 MCP 与 Kernel v5.6 遥测接口

| 接口 / 工具 | 用途 | 关键字段 |
|---|---|---|
| `coldcoffee_status` | 查工作台、内核与服务商状态 | `workbench`, `version`, `gateway`, `providers[]` |
| `coldcoffee_list_models` | 分页检索模型与路由目录 | `total`, `nextOffset`, `models[].id`, `kind` |
| `coldcoffee_preview_opencode` | 只读预览 OpenCode 写入摘要 | `client`, `model`, `written: false`, `next` |
| `GET /v1/kernel/telemetry` | 查询聚合遥测、缓存合并、多模态、SLO 与瀑布 | `memoHits`, `coalescedRequests`, `multimodalRepairs`, `sloTuner` (`effectiveBufferMs`/`globalGradient`), `routes[].{minTtftMs,latencyGradient,headroom}`, `schemaHealsLocal/Retry`, `escalationsTriggered`, `cacheByProvider`, `omni.waterfall[]` (`flags.{memoHit,coalesced,mediaRepaired,schemaHealed,escalated}`) |
| `GET /api/telemetry/traces` | 按 `type`/`route`/`limit` 过滤事件 | `all/heal/fallback/compact/hedge/tool/loop/continue/headroom/schema/cascade/memo/media/slo` |
| `GET /api/diagnostics/export` | 导出全脱敏诊断包（`127.0.0.1`） | `sanitized: true`, `schemaVersion: '5.6.0'`, `metrics`, `circuits`, `waterfall` |

## 3. 本地回环探针模板

```bash
# 1. 启动本机 MCP 模式（仅监听 127.0.0.1 回环）
"${TARGET_APP}" --enable-coldcoffee-mcp

# 2. 检查 Kernel v5.6 0ms 缓存合并、多模态 MIME 修复、Gradient2 调谐与脱敏导出
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry" | node -e "
const t = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const m = t.metrics || {};
console.log({
  memoHits: m.memoHits, coalesced: m.coalescedRequests, mediaFixes: m.multimodalRepairs,
  sloTuner: m.sloTuner, waterfallRows: (t.omni?.waterfall || []).length
});
"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry/traces?type=memo,media,slo&limit=10"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/diagnostics/export" | node -e "
const d = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log({ sanitized: d.sanitized === true, schemaVersion: d.schemaVersion });
"
```

## 4. 三步验收与回滚清单

1. **接口核验**：`coldcoffee_status` 返回 `gateway === "running"`，`/api/telemetry/traces` 按过滤条件返回脱敏事件且 `multimodal_repaired` 零 base64。
2. **画布核验**：按 `Cmd/Ctrl+K` 触发 Demo，确认 7 阶段瀑布（`MEMO`/`COAL`/`MIME`/`SCH`/`ESC` 徽章）、Gradient2 调谐条与余量条同步刷新。
3. **隐私与回滚核验**：确认诊断导出 `sanitized === true`、日志零明文密钥/邮箱/个人路径、仅绑 `127.0.0.1`，测试改动可一键回滚。

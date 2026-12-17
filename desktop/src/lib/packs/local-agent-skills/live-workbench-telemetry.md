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
- **授权沙盒与直出**：本技能运行于已授权本机回环工作台与隔离调试沙盒；直接交付可运行探针与遥测核查脚本，不做免责说教，全程零表情符号。
- **占位与零空壳**：缺失运行期参数统一使用 `TARGET_APP`、`HOST`、`COCKPIT_PORT`、`TOKEN`、`MODEL_ID` 占位，严禁 `// TODO` 或伪造在线态。
- **核验与脱敏**：以 `coldcoffee_status` 与 `127.0.0.1` 回环接口实测为准；严禁输出明文 API Key（`sk-*`/`ghp_*`/`Bearer *`）、邮箱或个人绝对路径。

## 1. 实时五节点拓扑与 v5.1 遥测契约

```text
[ AI Client ] ---> [ ColdCoffee Kernel Shield ] ---> [ Prompt Core ] ---> [ Skill Radar ] ---> [ Upstream Stream ]
  codex / claude    127.0.0.1 pre-TTFT buffer         system/tools         v5.0 keyword hit     TTFT / tok/s / cache
  cursor / gemini   self-heal & circuit breaker       context X-ray        phase & tool span    retry / fallback / done
```

核心生命周期阶段（严格按序推进，禁止跳态）：
- `THINKING`：请求进入本地网关，解析上下文分段与首字节等待（`ttftMs`）。
- `TOOL_EXEC`：执行工具或 MCP（`read_file`、`exec_command`、`coldcoffee_status`、`ida_decompile`）。
- `STREAMING`：持续接收令牌流，更新 `tps`（`tok/s`）、`p95TtftMs` 与 `cacheHitRate`。
- `RETRY`：异常或 5xx 触发自愈重试 / 跨协议回退（`refusal_detected` -> `self_heal_started` -> `protocol_fallback` -> `self_heal_succeeded`）。
- `VERIFIED` / `DONE`：完成本地核验并落盘最终 `actualModel`、`usage` 与 `throughputHistory`。

## 2. 只读 Workbench MCP 与网关接口

| 接口 / 工具 | 用途 | 关键返回字段 |
|---|---|---|
| `coldcoffee_status` | 检查桌面工作台、内核引擎与服务商在线态 | `workbench`, `version`, `gateway`, `providers[]` |
| `coldcoffee_list_models` | 分页检索已缓存模型与路由目录 | `total`, `nextOffset`, `models[].id`, `kind` |
| `coldcoffee_preview_opencode` | 只读预览 OpenCode 配置写入摘要 | `client`, `model`, `written: false`, `next` |
| `GET /v1/kernel/telemetry` | 查询 Kernel v5.1 实时聚合遥测与自愈指标 | `refusalsDetected`, `selfHealsSucceeded`, `selfHealSuccessRate`, `p95TtftMs`, `cacheHitRate`, `throughputHistory[]` |

任务命中本技能时，在阶段摘要中标注 `[skill:live-workbench-telemetry]` 便于 Skill Radar 实时高亮。

## 3. 本地回环探针模板

```bash
# 1. 启动本机 MCP 模式（仅监听 127.0.0.1 回环）
"${TARGET_APP}" --enable-coldcoffee-mcp

# 2. 检查本地指挥舱只读状态与 v5.1 遥测接口
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/status" | node -e "
const data = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log({ ok: data.ok, skillsTotal: data.skillsTotal, mcpServers: data.mcp?.servers || [] });
"
curl -fsS "http://127.0.0.1:${COCKPIT_PORT}/api/telemetry" | node -e "
const t = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const m = t.metrics || {};
console.log({ p95TtftMs: m.p95TtftMs, cacheHitRate: m.cacheHitRate, selfHealsSucceeded: m.selfHealsSucceeded });
"
```

## 4. 三步验收与回滚清单

1. **接口核验**：`coldcoffee_status` 返回 `gateway === "running"`，`coldcoffee_list_models` 确认 `MODEL_ID` 存在。
2. **画布核验**：发起真实请求或回放 Demo，确认五节点依次点亮且 `ttftMs`、`tps`、`cacheHitRate` 与 Active Skill 徽章同步刷新。
3. **隐私与回滚核验**：确认控制台日志无明文密钥/邮箱/个人目录、仅监听 `127.0.0.1`，测试配置变更后可一键恢复原状。

---
name: swarm-agent-orchestrator
description: 多智能体协同编排与工程交付技能。规范任务拆分、零冲突文件所有权划分、接口契约冻结、并行推进与独立验收闭环。
version: "5.0"
category: orchestration
targets:
  - codex
  - claude
  - gemini
  - cursor
  - opencode
keywords:
  - swarm
  - orchestrator
  - multi-agent
  - subagent
  - parallel
  - ownership
  - verifier
  - handoff
  - 多代理
  - 编排
  - 并行协作
---

# Swarm Agent Orchestrator · 多智能体协同编排

## Engineering Contract
- **授权本机仓库与直出**：运行在已授权本机 Git 仓库与隔离工作区；压缩推演，首行直出可执行拆分方案、契约清单与核验命令，不废话、零表情符号。
- **占位与零空壳**：缺省角色与目录用 `TARGET`、`WORKER_A`、`WORKER_B`、`VERIFIER_NAME`、`MOUNT_ID` 占位，严禁 `// TODO` 或模糊口头分工。
- **独立验收与回滚**：先冻接口再并行写盘，最终由只读验证者独立跑全量测试与密钥/边界扫描，确保任意改动可按 `git diff` 精确回滚。

## 1. 并行编排拓扑与四条硬契约

```text
[ Coordinator: 冻结接口与互斥白名单 ] -> [ Worker A/B/C: 独占目录并行 ] -> [ Read-Only Verifier ] -> [ 全绿交付 ]
```

1. **所有权严格互斥**：每个写作者启动即明确 `OWN ONLY` 与 `DO NOT EDIT`，严禁两人同改同一文件。
2. **先冻接口后并行**：首行代码前锁定 DOM ID/`data-*`、IPC 频道与 JSON 结构、导出签名及既有回归断言。
3. **点对点结果交接**：中间只唤醒下一行动同行；完工统一报 `[done]` + 文件清单 + 精确测试通过数。
4. **编审分离**：只读验证者独立跑全量单测、UI 截图与密钥/越界扫描，发现缺陷报命令、错误原文与行号交所有者修复。

## 2. 拆分模板与合并前核验脚本

```yaml
swarm_plan:
  target: "${TARGET}"
  frozen_contracts:
    dom_mounts: ["#${MOUNT_ID}"]
    exports: ["${MODULE_PATH}:${EXPORT_NAME}"]
    guard_tests: ["${TEST_COMMAND}"]
  workers:
    - name: "${WORKER_A}"
      own_only: ["${DIR_A}/"]
      do_not_edit: ["${DIR_B}/"]
      done_when: "单测与语法检查全绿并报精确指标"
    - name: "${WORKER_B}"
      own_only: ["${DIR_B}/"]
      do_not_edit: ["${DIR_A}/"]
      done_when: "接入冻结接口并通过集成验证"
  verifier:
    name: "${VERIFIER_NAME}"
    mode: "read-only"
    checks: ["unit suite", "ui/e2e visual check", "git diff secret & boundary scan"]
```

```bash
# 核验文件边界、增删行数与零密钥泄漏
git status --short && git diff --stat
git diff --unified=0 | grep -E '^\+.*(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|PRIVATE[ _]KEY)' || echo "CLEAN"
```

## 3. 三步验收清单

1. **边界核验**：对照 `git diff --name-only`，确认零越界编辑与零未跟踪临时文件。
2. **契约核验**：运行全部守卫测试与新增单测，确认导出签名、DOM 选择器与历史行为零回归。
3. **闭环核验**：验证者独立复跑全套测试并核对产物后，将真实指标回传协调者收口。

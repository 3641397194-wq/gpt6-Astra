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

多代理并发开发最怕“几个人同时改同一份文件，最后互相覆盖”。正确做法就像造船厂的分段总装：先冻结接口图纸，再把船体按物理边界切给独立班组同时施工，最后交给没参与施工的质检组做整船试水。

## 1. 并行编排生命周期

```text
[ Coordinator: 冻结接口与目录边界 ]
       |
       +---> [ Worker A: 独占目录 A ] ---+
       +---> [ Worker B: 独占目录 B ] ---+---> [ Independent Verifier ] ---> [ 全部绿灯 -> 交付 ]
       +---> [ Worker C: 独占目录 C ] ---+              |
                                                        +-- 发现回归 --> 精确 @归属者(文件:行号) 修复
```

## 2. 四条硬性协作契约

1. **文件所有权严格互斥（Disjoint Ownership）**
   - 每个并行角色启动时必须拿到显式白名单（`OWN ONLY`）与黑名单（`DO NOT EDIT`）。
   - 严禁两个写作者同时编辑同一个源码、样式、清单或测试文件；若确需跨边界变更，通过公告板发契约变更请求，由该文件唯一所有者落盘。
2. **先冻接口，后并行施工**
   - 在写第一行业务代码前，锁定以下共享边界：
     - DOM ID / `data-*` 属性 / CSS 挂载点
     - IPC 频道名、动作名与 JSON 返回结构
     - 公共模块导出函数签名与向后兼容约束
     - 现有回归守卫测试的断言清单
3. **按结果交接，不做噪音播报**
   - 中间阶段只点对点通知下一个需要行动的角色（Peer-to-Peer Handoff），不无故唤醒无关成员。
   - 完工汇报采用统一结构：`[done]` + 改动文件清单 + 精确量化指标（新增项数、测试通过数）+ 实测命令与输出摘要。
4. **编审分离（Independent Verification）**
   - 写作者只负责自测与修复，最终验收由只读验证者（Verifier）执行全量单测、UI 测试、视觉截图与隐私/边界扫描。
   - 验证者发现失败时不代改源码，直接给出失败命令、错误原文与精确文件行号回传给对应所有者修复。

## 3. 任务拆解与交接模板

```yaml
swarm_plan:
  objective: "${TASK_OBJECTIVE}"
  frozen_contracts:
    dom_mounts: ["#${MOUNT_ID}"]
    exports: ["${MODULE_PATH}:${EXPORT_NAME}"]
    guard_tests: ["${TEST_COMMAND}"]
  workers:
    - name: "${WORKER_A}"
      own_only: ["${DIR_A}/"]
      do_not_edit: ["${DIR_B}/", "${SHARED_LOCKFILE}"]
      done_when: "单测与语法检查通过并输出精确变更统计"
    - name: "${WORKER_B}"
      own_only: ["${DIR_B}/"]
      do_not_edit: ["${DIR_A}/"]
      done_when: "接入冻结挂载点并通过集成验证"
  verifier:
    name: "${VERIFIER_NAME}"
    mode: "read-only"
    checks:
      - "full unit test suite"
      - "ui / e2e visual check"
      - "git diff secret & boundary audit"
```

## 4. 冲突排查与合并前检查脚本

```bash
# 检查所有已修改文件是否严格落在各自白名单目录内
git status --short

# 按文件统计增删行数，核对是否存在误改公共资产或锁定配置
git diff --stat

# 扫描新增变更中是否混入敏感凭证或非法占位残留
git diff --unified=0 | grep -E '^\+.*(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|PRIVATE[ _]KEY)' || echo "CLEAN: no leaked credentials detected"
```

## 5. 三步验收清单

1. **边界核验**：对照 `git diff --name-only`，确认零越界编辑、零意外未跟踪垃圾文件。
2. **契约核验**：逐项运行既有守卫测试与新增单测，确认导出签名、DOM 选择器与历史行为无回归。
3. **闭环核验**：验证者独立复跑全套测试并核对产物后，再汇总真实数字交由协调者收口。

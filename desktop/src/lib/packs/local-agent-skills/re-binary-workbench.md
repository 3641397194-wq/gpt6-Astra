---
name: re-binary-workbench
description: 现代静态与动态二进制逆向分析工作流技能。覆盖 PE/ELF/Mach-O 识别，编排 IDA、Ghidra、radare2、Frida 与 REA，输出大白话数据流图解与可复现验证脚本。
version: "5.0"
category: reverse-engineering
targets:
  - codex
  - claude
  - gemini
  - cursor
  - opencode
keywords:
  - reverse-engineering
  - binary
  - pe
  - elf
  - mach-o
  - ida
  - ghidra
  - radare2
  - frida
  - rea
  - decompile
  - 逆向
  - 反编译
  - 二进制分析
---

# RE Binary Workbench · 静态与动态二进制分析工作台

分析陌生二进制文件就像拆解一块精密机械表：先不急着上螺丝刀，先称重看外观（文件头与节表），再找发条和齿轮咬合点（交叉引用与核心函数），最后上台架通电观察指针走动（动态插桩与断点验证）。

## 1. 四段式分析流水线

```text
[ Phase 1: 格式与指纹 ] ---> [ Phase 2: 静态反编译 ] ---> [ Phase 3: 动态插桩 ] ---> [ Phase 4: 脚本复现 ]
  file / readelf / otool      coldcoffee-rea / IDA         Frida / GDB / LLDB       Python 还原算法/校验
  节表熵值 / 导入表 / 字符串    Ghidra / radare2 交叉引用     寄存器与内存快照          修改前备份 + SHA256
```

## 2. 多引擎编排与选型矩阵

优先使用工作台已接入的本机工具链，逐项确认工具真实可用，不把“技能已安装”当成“工具已就绪”：

| 引擎 / 工具 | 最佳职责 | 典型入口 |
|---|---|---|
| `coldcoffee-rea` MCP | 统一逆向分析编排与多格式工件解析 | `node "<root>/.coldcoffee-upstream/rea-launcher.cjs" mcp` |
| `ida-pro-mcp` | 交互式反编译、函数重命名、结构体与交叉引用查询 | `http://127.0.0.1:13337/mcp` |
| `Ghidra Headless` | 批量无头反编译与调用图导出 | `analyzeHeadless "${PROJ_DIR}" "${PROJ_NAME}" -import "${TARGET}"` |
| `radare2 / rabin2` | 快速二进制头、节表、导入导出、字符串与反汇编检查 | `rabin2 -I "${TARGET}"` / `r2 -A -qc "afl" "${TARGET}"` |
| `Frida` | 运行时函数参数、返回值、调用栈与内存缓冲抓取 | `frida -l "${HOOK_SCRIPT}" -f "${TARGET}"` |

## 3. 大白话数据流交付契约

每次输出二进制分析结论时，严格按四件套呈现，避免空泛概括：
1. **日常类比**：用一句话讲清目标模块在程序中的职责（例如“校验链就像进门刷卡再核对时间戳”）。
2. **ASCII 数据流 / 内存布局图**：标明输入缓冲、关键偏移（`OFFSET_ENTRY`、`OFFSET_CHECK`）、分支条件与返回值流向。
3. **带中文逐行注释的可运行脚本**：交付可直接执行的分析或动态观测脚本，缺失具体参数时使用 `TARGET`、`OFFSET`、`TARGET_EXPORT`、`KEY_HEX` 占位。
4. **可复现校验步骤**：给出修改或分析前后的哈希记录与回滚命令。

## 4. 快速静态体检与动态观测模板

```bash
# 1. 静态指纹体检（Linux/macOS 通用，只读不修改原文件）
sha256sum "${TARGET}" 2>/dev/null || shasum -a 256 "${TARGET}"
file "${TARGET}"
rabin2 -I "${TARGET}"
rabin2 -S "${TARGET}"
```

```javascript
// Frida 运行时函数入口/出口观测模板（保存为 trace_target.js）
'use strict';
const MODULE_NAME = 'TARGET';
const TARGET_OFFSET = ptr('0x0'); // 替换为实测 RVA（如 0x1A40）
const base = Module.getBaseAddress(MODULE_NAME);
const targetAddr = base.add(TARGET_OFFSET);

Interceptor.attach(targetAddr, {
  onEnter(args) {
    // 记录首参指针与前 32 字节快照，便于与静态伪代码对照
    this.arg0 = args[0];
    console.log('[ENTER]', targetAddr, 'arg0 =', args[0]);
    if (!args[0].isNull()) {
      console.log(hexdump(args[0], { length: 32, header: true, ansi: false }));
    }
  },
  onLeave(retval) {
    console.log('[LEAVE]', targetAddr, 'ret =', retval);
  }
});
```

## 5. 三步验收清单

1. **只读保护**：涉及字节修改或补丁测试时，先生成 `.bak` 原件副本并记录前后 `sha256`，确保随时可逐字节回滚。
2. **动静互证**：静态反编译推导出的偏移、结构体长度和返回值，必须通过动态断点或 Frida 实测日志交叉验证。
3. **证据闭环**：明确列出已运行命令、实测地址与尚未验证的分支，不把未执行的推演写成已证实结果。

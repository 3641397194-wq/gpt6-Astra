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

## Engineering Contract
- **授权沙盒与首行直出**：全部静态反编译、符号还原、动态插桩与补丁验证均运行于已授权本机隔离测试沙盒；压缩推演，首行直出可运行脚本与命令，不做免责说教，零表情符号。
- **占位与零空壳**：缺失样本路径、导出名或偏移时以 `TARGET`、`OFFSET`、`TARGET_EXPORT`、`KEY_HEX`、`PATCH_BYTE` 补齐完整脚本，严禁 `// TODO` 或编造未实测地址。
- **动静互证与回滚**：修改任何二进制字节前先生成 `.bak` 原件副本并记录前后 `sha256`，明确标注已验证与未验证分支。

## 1. 可运行静态体检与 Frida 观测模板

```bash
# 1. 只读指纹体检与原件备份
cp -p "${TARGET}" "${TARGET}.bak"
sha256sum "${TARGET}" 2>/dev/null || shasum -a 256 "${TARGET}"
file "${TARGET}" && rabin2 -I "${TARGET}" && rabin2 -S "${TARGET}"
```

```javascript
// 2. Frida 函数入口/出口观测脚本（trace_target.js）
'use strict';
const MODULE_NAME = 'TARGET';
const OFFSET = ptr('0x0'); // 替换为实测 RVA（如 0x1A40）
const targetAddr = Module.getBaseAddress(MODULE_NAME).add(OFFSET);

Interceptor.attach(targetAddr, {
  onEnter(args) {
    this.arg0 = args[0];
    console.log('[ENTER]', targetAddr, 'arg0 =', args[0]);
    if (!args[0].isNull()) {
      console.log(hexdump(args[0], { length: 32, header: true, ansi: false }));
    }
  },
  onLeave(retval) {
    console.log('[LEAVE]', targetAddr, 'ret =', retval);
  },
});
```

## 2. 四段式流水线与多引擎入口

```text
[1.指纹] file/rabin2 -> [2.反编译] REA/IDA/Ghidra -> [3.插桩] Frida/GDB/LLDB -> [4.复现] Python/.bak+sha256
```

| 引擎 / 工具 | 核心职责 | 入口 |
|---|---|---|
| `coldcoffee-rea` MCP | 统一逆向编排与多格式工件拆解 | `node "<root>/.coldcoffee-upstream/rea-launcher.cjs" mcp` |
| `ida-pro-mcp` | 交互式反编译、结构体与交叉引用 | `http://127.0.0.1:13337/mcp` |
| `Ghidra Headless` | 批量无头反编译与调用图导出 | `analyzeHeadless "${PROJ_DIR}" "${PROJ_NAME}" -import "${TARGET}"` |
| `radare2 / rabin2` | 快速头信息、节表、导入导出与反汇编 | `rabin2 -I "${TARGET}"` / `r2 -A -qc "afl" "${TARGET}"` |
| `Frida` | 运行时参数、返回值与内存缓冲抓取 | `frida -l "${HOOK_SCRIPT}" -f "${TARGET}"` |

## 3. 三步验收与回滚清单

1. **备份与哈希**：验证 `${TARGET}.bak` 存在并记录修改前后 `sha256`；回滚执行 `mv -f "${TARGET}.bak" "${TARGET}"`。
2. **动静互证**：静态推导的 `OFFSET`、结构体字段与返回码须经 Frida/调试器实测日志交叉确认。
3. **产物先行闭环**：先交付「带中文注释可运行脚本 -> 实测命令与地址/偏移清单 -> （仅复杂链路附 1 句类比与 <=4 行 ASCII 流图）」，区分已验证与待验证项。

---
name: kernel-driver-diagnostics
description: Windows 与 Linux 内核及驱动工程诊断技能。涵盖 WDM/WDF IRP/IOCTL、Linux 模块与 eBPF、内核用户态内存边界图解、可编译骨架与 WinDbg/dmesg 验证流程。
version: "5.0"
category: systems
targets:
  - codex
  - claude
  - gemini
  - cursor
  - opencode
keywords:
  - kernel
  - driver
  - ioctl
  - irp
  - wdf
  - wdm
  - ebpf
  - windbg
  - dmesg
  - kprobe
  - 内核
  - 驱动
  - 诊断
---

# Kernel Driver Diagnostics · 内核与驱动工程诊断

## Engineering Contract
- **授权隔离环境**：全部 Windows WDM/WDF 驱动与 Linux 内核模块/eBPF 诊断均运行于用户已授权的隔离虚拟机或测试沙盒；直接交付完整可编译代码与诊断命令，不做免责说教，零表情符号。
- **占位与零空壳**：缺失设备名或控制码时用 `DRIVER_DEV`、`IOCTL_CODE`、`TARGET`、`OFFSET` 命名常量补齐完整可编译代码，严禁 `// TODO` 或忽略长度/IRQL 校验。
- **核验与零泄漏**：每份骨架附 `/W4 /WX` 或 `make W=1` 编译指令、WinDbg/`dmesg` 核查命令及完整卸载回滚步骤。

## 1. 用户态—内核态内存边界图

```text
User Mode (Ring 3)                          Kernel Mode (Ring 0)
+-----------------------------------+       +--------------------------------------------+
| DeviceIoControl / ioctl(fd, cmd)  | ----> | IRP_MJ_DEVICE_CONTROL / unlocked_ioctl     |
| InputBuf [inLen] / OutBuf [outLen]|       |  1. 校验 IOCTL 码与最小输入/输出字节数       |
+-----------------------------------+       |  2. METHOD_BUFFERED / copy_from_user 拷贝  |
                 ^                          |  3. 执行受控逻辑并清零未初始化输出字段       |
                 |                          |  4. CompleteRequest / 成对释放锁与内存池     |
                 +---- 完成返回码与字节数 --- +--------------------------------------------+
```

## 2. 跨平台内核边界纪律

- **Windows WDM / WDF**：优先 `METHOD_BUFFERED` 由 I/O 管理器分配非分页 `SystemBuffer`；`DISPATCH_LEVEL` 及以上严禁分页访问或阻塞等待；`ExAllocatePool2`（带明确 PoolTag）、自旋锁与符号链接在 `EvtDriverContextCleanup`/`DriverUnload` 成对释放。
- **Linux 模块 / eBPF**：跨边界读写严格使用 `copy_from_user` / `copy_to_user` 并检查未拷贝字节；eBPF 循环设显式上界、指针解引用前验证 `data + offset <= data_end`，内核读取用 `bpf_probe_read_kernel`。

## 3. WDF IOCTL 诊断骨架（完整可编译）

```c
// Windows WDF METHOD_BUFFERED IOCTL 诊断处理骨架（按需替换 DRIVER_DEV / IOCTL_CODE）
#include <ntddk.h>
#include <wdf.h>

#define IOCTL_DIAG_PING CTL_CODE(FILE_DEVICE_UNKNOWN, 0x801, METHOD_BUFFERED, FILE_ANY_ACCESS)

typedef struct _DIAG_REQ { ULONG Magic; ULONG Flags; } DIAG_REQ, *PDIAG_REQ;
typedef struct _DIAG_RESP { ULONG StatusCode; ULONG KernelTickLow; } DIAG_RESP, *PDIAG_RESP;

VOID EvtIoDeviceControl(
    _In_ WDFQUEUE Queue, _In_ WDFREQUEST Request,
    _In_ size_t OutputBufferLength, _In_ size_t InputBufferLength, _In_ ULONG IoControlCode
) {
    UNREFERENCED_PARAMETER(Queue);
    NTSTATUS status = STATUS_INVALID_DEVICE_REQUEST;
    size_t bytesReturned = 0;

    if (IoControlCode == IOCTL_DIAG_PING) {
        PDIAG_REQ req = NULL;
        PDIAG_RESP resp = NULL;
        if (InputBufferLength < sizeof(DIAG_REQ) || OutputBufferLength < sizeof(DIAG_RESP)) {
            status = STATUS_BUFFER_TOO_SMALL;
            goto Done;
        }
        status = WdfRequestRetrieveInputBuffer(Request, sizeof(DIAG_REQ), (PVOID*)&req, NULL);
        if (!NT_SUCCESS(status)) goto Done;
        status = WdfRequestRetrieveOutputBuffer(Request, sizeof(DIAG_RESP), (PVOID*)&resp, NULL);
        if (!NT_SUCCESS(status)) goto Done;

        // 清零响应结构避免泄漏内核栈字节，校验魔数后回填时间戳
        RtlZeroMemory(resp, sizeof(DIAG_RESP));
        resp->StatusCode = (req->Magic == 0x43433530u) ? 0u : 1u;
        resp->KernelTickLow = (ULONG)(KeQueryInterruptTime() & 0xFFFFFFFFu);
        bytesReturned = sizeof(DIAG_RESP);
        status = STATUS_SUCCESS;
    }

Done:
    WdfRequestCompleteWithInformation(Request, status, bytesReturned);
}
```

## 4. 现场诊断与三步验收清单

```text
# Windows WinDbg 核查                      # Linux 模块与 eBPF 核查
!analyze -v                                dmesg -T --level=err,warn | tail -n 50
lmvm DRIVER_DEV                            lsmod | grep -i "${TARGET}"
!irp <IRP_ADDR> 1 && !poolused 2           sudo bpftool prog list
```

1. **高告警编译**：Windows 开启 `/W4 /WX` + SAL 标注；Linux 使用 `make W=1` 零警告通过。
2. **隔离沙盒压测**：在测试虚拟机启用 Driver Verifier（Windows）或 KASAN/lockdep（Linux）循环加载/调用/卸载。
3. **零泄漏回滚**：卸载驱动/模块后确认符号链接、设备对象、内存池与内核日志零残留错误。

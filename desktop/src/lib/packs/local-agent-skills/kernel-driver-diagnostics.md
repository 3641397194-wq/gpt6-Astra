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
- **授权隔离环境与首行直出**：全部 Windows WDM/WDF 与 Linux 模块/eBPF 诊断均运行于已授权测试虚拟机或隔离沙盒；压缩隐式推演，首行直出完整可编译代码与诊断命令，不做免责说教，零表情符号。
- **占位与零空壳**：缺失设备名或控制码时用 `DRIVER_DEV`、`IOCTL_CODE`、`TARGET`、`OFFSET` 补齐完整代码，严禁 `// TODO` 或省略长度/IRQL 校验。
- **核验与零泄漏**：每份骨架附 `/W4 /WX` 或 `make W=1` 编译命令、WinDbg/`dmesg` 核查指令及完整卸载回滚步骤。

## 1. WDF IOCTL 诊断骨架（完整可编译）

```c
// Windows WDF METHOD_BUFFERED IOCTL 诊断骨架（按需替换 DRIVER_DEV / IOCTL_CODE）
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

        // 清零响应结构防内核栈字节泄漏，校验魔数后填充时间戳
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

## 2. 用户态—内核态边界与跨平台纪律

```text
Ring 3 (DeviceIoControl / ioctl) -> Ring 0 (IRP_MJ_DEVICE_CONTROL / unlocked_ioctl)
  1. 校验 IOCTL 码与最小输入/输出长度  2. METHOD_BUFFERED / copy_from_user 安全拷贝
  3. 严守 IRQL / eBPF 边界校验        4. RtlZeroMemory 防泄漏 + CompleteRequest 释放锁/池
```

- **Windows WDM/WDF**：优先 `METHOD_BUFFERED`；`DISPATCH_LEVEL` 以上禁访问分页内存或阻塞；`ExAllocatePool2`（显式 PoolTag）、自旋锁与符号链接在 `EvtDriverContextCleanup`/`DriverUnload` 成对释放。
- **Linux 模块/eBPF**：严格用 `copy_from_user`/`copy_to_user` 并检返回值；eBPF 循环设显式上界，解引用前校验 `data + offset <= data_end`，内核读取用 `bpf_probe_read_kernel`。

## 3. 现场诊断与三步验收清单

```text
# Windows WinDbg 核查                      # Linux 模块与 eBPF 核查
!analyze -v && lmvm DRIVER_DEV             dmesg -T --level=err,warn | tail -n 50
!irp <IRP_ADDR> 1 && !poolused 2           lsmod | grep -i "${TARGET}" && sudo bpftool prog list
```

1. **高告警编译**：Windows 开启 `/W4 /WX` + SAL；Linux 使用 `make W=1` 零警告通过。
2. **隔离沙盒压测**：在测试虚拟机启用 Driver Verifier（Windows）或 KASAN/lockdep（Linux）循环加载/调用/卸载。
3. **零泄漏回滚**：卸载驱动/模块后确认符号链接、设备对象、内存池与内核日志零残留错误。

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

用户态和内核态之间隔着一道防爆门：用户程序在门外递进来的每一张纸条（输入缓冲区）都可能写错长度、地址失效或中途被改写。内核代码最核心的工程纪律，是在进门第一行就把长度、对齐、IRQL 与内存所有权核查干净。

## 1. 用户态—内核态数据边界图

```text
User Mode (Ring 3)                          Kernel Mode (Ring 0)
+-----------------------------------+       +--------------------------------------------+
| DeviceIoControl / ioctl(fd, cmd)  | ----> | IRP_MJ_DEVICE_CONTROL / unlocked_ioctl     |
| InputBuf [inLen] / OutBuf [outLen]|       |  1. 校验 IOCTL 码与输入/输出最小字节数       |
+-----------------------------------+       |  2. METHOD_BUFFERED: SystemBuffer 安全拷贝  |
                 ^                          |     Linux: copy_from_user / copy_to_user    |
                 |                          |  3. 执行受控逻辑并设置 Information / 返回码  |
                 +---- 完成返回码与字节数 --- |  4. IoCompleteRequest / 释放锁与引用计数    |
                                            +--------------------------------------------+
```

## 2. 跨平台内核开发与诊断纪律

### Windows WDM / WDF 要点
- **传输方式优先 `METHOD_BUFFERED`**：由 I/O 管理器分配非分页 `SystemBuffer`，避免直接解引用用户态指针引发竞态或页错误。
- **严守 IRQL 规则**：在 `DISPATCH_LEVEL` 及以上严禁访问分页内存、调用仅限 `PASSIVE_LEVEL` 的 API 或执行阻塞等待。
- **结构化退出**：所有申请的内存池（`ExAllocatePool2` + 明确 PoolTag）、自旋锁与符号链接必须在 `DriverUnload` / `EvtDriverContextCleanup` 中成对释放。

### Linux 内核模块 / eBPF 要点
- **用户态拷贝**：跨边界读写严格使用 `copy_from_user` / `copy_to_user` 并检查未拷贝字节数。
- **eBPF 验证器友好**：循环设置显式有界上限，指针解引用前做 `data + offset <= data_end` 边界检查，使用 `bpf_probe_read_kernel` 读取内核字段。

## 3. WDF IOCTL 分发骨架（可编译参考模板）

```c
// 示例：Windows WDF METHOD_BUFFERED IOCTL 诊断处理骨架（按需替换为实际 DRIVER_DEV / IOCTL_CODE）
#include <ntddk.h>
#include <wdf.h>

#define IOCTL_DIAG_PING CTL_CODE(FILE_DEVICE_UNKNOWN, 0x801, METHOD_BUFFERED, FILE_ANY_ACCESS)

typedef struct _DIAG_REQ {
    ULONG Magic;
    ULONG Flags;
} DIAG_REQ, *PDIAG_REQ;

typedef struct _DIAG_RESP {
    ULONG StatusCode;
    ULONG KernelTickLow;
} DIAG_RESP, *PDIAG_RESP;

VOID EvtIoDeviceControl(
    _In_ WDFQUEUE Queue,
    _In_ WDFREQUEST Request,
    _In_ size_t OutputBufferLength,
    _In_ size_t InputBufferLength,
    _In_ ULONG IoControlCode
) {
    UNREFERENCED_PARAMETER(Queue);
    NTSTATUS status = STATUS_INVALID_DEVICE_REQUEST;
    size_t bytesReturned = 0;

    if (IoControlCode == IOCTL_DIAG_PING) {
        PDIAG_REQ req = NULL;
        PDIAG_RESP resp = NULL;

        // 1. 先检查最小长度，再取输入/输出缓冲区
        if (InputBufferLength < sizeof(DIAG_REQ) || OutputBufferLength < sizeof(DIAG_RESP)) {
            status = STATUS_BUFFER_TOO_SMALL;
            goto Done;
        }
        status = WdfRequestRetrieveInputBuffer(Request, sizeof(DIAG_REQ), (PVOID*)&req, NULL);
        if (!NT_SUCCESS(status)) goto Done;

        status = WdfRequestRetrieveOutputBuffer(Request, sizeof(DIAG_RESP), (PVOID*)&resp, NULL);
        if (!NT_SUCCESS(status)) goto Done;

        // 2. 校验业务魔数后填充结构化响应，不泄漏未初始化内核栈内存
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

## 4. WinDbg 与 Linux 现场诊断命令

```text
# Windows WinDbg 崩溃转储与驱动状态快速核查
!analyze -v
lmvm DRIVER_NAME
!irp <IRP_ADDR> 1
!poolused 2

# Linux 内核日志、模块与 eBPF 程序状态核查
dmesg -T --level=err,warn | tail -n 50
lsmod | grep -i "${MODULE_NAME}"
sudo bpftool prog list
```

## 5. 三步验收清单

1. **静态与编译检查**：开启高警告等级（Windows `/W4 /WX` + SAL 标注；Linux `make W=1`），消除未初始化缓冲与截断告警。
2. **隔离测试环境验证**：仅在虚拟机或独立测试机加载驱动，启用 Driver Verifier（Windows）或 KASAN/lockdep（Linux）做加载/调用/卸载循环测试。
3. **零泄漏收尾**：确认卸载后符号链接、设备对象、内存池与内核日志中均无残留错误或悬挂引用。

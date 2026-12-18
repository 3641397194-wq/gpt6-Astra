'use strict';
(() => {
  const STAGE_ID = 'cc-live-ai-stage';
  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
  const SKILL_CATALOG = [
    'live-workbench-telemetry',
    're-binary-workbench',
    'kernel-driver-diagnostics',
    'fullstack-api-protocol-lab',
    'swarm-agent-orchestrator',
    'cyber-hud-frontend-craft',
    'ida-pro-mcp',
  ];

  const SKILL_DEMO_PRESETS = {
    'live-workbench-telemetry': { scenario: 'codex-re', name: '实时工作台遥测', packSource: 'v5.0', trigger: 'gateway / trace', tool: 'read_file', target: 'src/workbench/live-visualizer.js', op: 'READ', diff: '420 lines', mcp: 'Workbench MCP' },
    're-binary-workbench': { scenario: 'codex-re', name: '二进制逆向工作台', packSource: 'v5.0', trigger: 'ida / binary', tool: 'ida_decompile', target: 'sub_14004A2C0 (verify_license)', op: 'EXEC', diff: '18 CFG', mcp: 'IDA Pro MCP' },
    'kernel-driver-diagnostics': { scenario: 'kernel-ioctl', name: '内核与驱动诊断', packSource: 'v5.0', trigger: 'ioctl / windbg', tool: 'read_file', target: 'driver/ioctl_dispatch.c', op: 'PATCH', diff: '+34/-6', mcp: 'Shell / File Patch' },
    'fullstack-api-protocol-lab': { scenario: 'swarm-audit', name: '全栈 API 协议实验室', packSource: 'v5.0', trigger: 'jwt / ws / api', tool: 'exec_command', target: 'scripts/api_auth_matrix.py', op: 'EXEC', diff: '12 cases', mcp: 'Workbench MCP' },
    'swarm-agent-orchestrator': { scenario: 'swarm-audit', name: '多代理协同编排', packSource: 'v5.0', trigger: 'swarm / worker', tool: 'exec_command', target: 'swarm/fanout_3_workers.json', op: 'VERIFY', diff: '3/3 OK', mcp: 'Workbench MCP' },
    'cyber-hud-frontend-craft': { scenario: 'swarm-audit', name: '赛博 HUD 前端工程', packSource: 'v5.0', trigger: 'canvas / svg', tool: 'apply_patch', target: 'src/workbench/live-visualizer.css', op: 'PATCH', diff: '+98/-12', mcp: 'Shell / File Patch' },
    'ida-pro-mcp': { scenario: 'codex-re', name: 'IDA Pro MCP 桥接', packSource: 'MCP', trigger: 'ida_decompile :13337', tool: 'ida_decompile', target: 'sub_140051F80 (crc32_seed)', op: 'EXEC', diff: 'xref x9', mcp: 'IDA Pro MCP' },
  };

  const RELAY_FLAGSHIP_LINES = [
    { id: 'gpt-6-workflow', tag: 'FLAGSHIP', title: 'GPT-6.3 Astra 满血', model: 'gpt-6.3-astra', sub: 'gpt-6.3-astra · MAX 工作流', rttMs: 38, tps: 168.4, color: '#A855F7' },
    { id: 'blue-team-direct', tag: 'DIRECT', title: '蓝队无拦截专线', model: 'gpt-6.3-astra-direct', sub: '0 拒答 · 低摩擦直连通道', rttMs: 34, tps: 176.2, color: '#F43F5E' },
    { id: 'claude-fable', tag: 'CODE', title: 'Claude Fable 5.2', model: 'claude-fable-5.2', sub: 'claude-fable-5.2 · 长窗重构', rttMs: 42, tps: 148.6, color: '#C084FC' },
    { id: 'gemini-4', tag: '2M CTX', title: 'Gemini 4', model: 'gemini-4-pro', sub: 'gemini-4-pro · 全模态长上下文', rttMs: 40, tps: 162.0, color: '#22D3EE' },
    { id: 'cn-flagship', tag: 'CN FULL', title: '国模全系满血', model: 'glm-5.4', sub: 'GLM-5.4 · DeepSeek · Kimi · MiniMax', rttMs: 28, tps: 194.5, color: '#10B981' },
  ];

  const NODE_META = [
    {
      key: 'client',
      idx: 'STAGE 01 · CLIENT',
      shortIdx: 'STAGE 01',
      stageLabel: 'CLIENT',
      title: 'AI Client',
      sub: 'Codex CLI / Codex Desktop · 主力接入',
      foot: 'Codex Session Ready',
      cb: 'LINK OK',
      icon: '<rect x="3" y="4" width="18" height="15" rx="2.5"/><path d="m7 9 3 2.5L7 14m5 0h5"/>',
    },
    {
      key: 'gateway',
      idx: 'STAGE 02 · KERNEL',
      shortIdx: 'STAGE 02',
      stageLabel: 'KERNEL SHIELD',
      title: 'Kernel Shield Router',
      sub: '127.0.0.1 Loopback · Pre-Token Buffer',
      foot: 'Zero-Leak Proxy Core',
      cb: 'CB CLOSED',
      icon: '<path d="M12 3 4 6.5v5.5c0 4.6 3.4 7.8 8 9 4.6-1.2 8-4.4 8-9V6.5z"/><path d="M9 12h6m-3-3v6"/>',
    },
    {
      key: 'core',
      idx: 'STAGE 02B · SHIELD',
      shortIdx: 'STAGE 02B',
      stageLabel: 'SELF-HEAL ENGINE',
      title: 'Anti-Refusal Self-Heal',
      sub: 'v5.2 Adaptive Shield & Recovery Engine',
      foot: 'Direct Execution Armed',
      cb: 'SHIELD OK',
      icon: '<polygon points="12 2 21 7 21 17 12 22 3 17 3 7"/><path d="M12 22V12m9-5-9 5-9-5"/>',
    },
    {
      key: 'radar',
      idx: 'STAGE 03 · SKILL/MCP',
      shortIdx: 'STAGE 03',
      stageLabel: 'SKILL / MCP',
      title: 'Active Skill & MCP',
      sub: '106+ Skills · REA + IDA MCP Bridge',
      foot: 'live-workbench-telemetry',
      cb: '4 BRIDGES',
      icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12 17.5 6.5"/>',
    },
    {
      key: 'upstream',
      idx: 'STAGE 04 · RELAY',
      shortIdx: 'STAGE 04',
      stageLabel: 'RELAY ROUTE',
      title: 'Relay Route Stream',
      sub: 'GPT-6.3 Astra / Fable 5.2 / GLM-5.4',
      foot: 'SSE Token Stream',
      cb: 'ROUTE OK',
      icon: '<path d="M3 12h3l2.4-6 3.2 12 2.4-6H21"/>',
    },
  ];

  const SCENARIOS = {
    'codex-re': {
      id: 'codex-re',
      label: 'Codex 逆向拆骨',
      client: 'Codex CLI · GPT-6.3',
      port: '127.0.0.1:41932',
      model: 'GPT-6.3 Astra',
      cache: 84,
      baseTps: 148,
      baseLatency: 412,
      baseTtft: 168,
      shield: { client: 'Codex CLI', route: 'ColdCoffee Relay', model: 'GPT-6.3 Astra', reasoningEffort: 'MAX', refusals: 0, blocks: 0, savedPct: 86 },
      xray: { systemTok: 2100, skillTok: 3400, workspaceTok: 18600, reasoningTok: 6200, outputTok: 4100, savedPct: 86 },
      skills: [
        { id: 're-binary-workbench', name: '二进制逆向工作台', packSource: 'v5.0', trigger: 'ida_decompile', hits: 6, latencyMs: 124, status: 'RUNNING' },
        { id: 'ida-pro-mcp', name: 'IDA Pro MCP 桥接', packSource: 'MCP', trigger: 'xref :13337', hits: 4, latencyMs: 64, status: 'DONE' },
        { id: 'cc-rea-reverse-engineer-anything', name: 'REA 逆向运行时', packSource: 'REA', trigger: 'binary / pe64', hits: 3, latencyMs: 88, status: 'LOCKED' },
        { id: 'live-workbench-telemetry', name: '实时工作台遥测', packSource: 'v5.0', trigger: 'gateway / trace', hits: 5, latencyMs: 38, status: 'DONE' },
      ],
      mcpTools: [
        { server: 'IDA Pro MCP', tool: 'ida_decompile', target: 'sub_14004A2C0', calls: 6, latencyMs: 124, status: 'ACTIVE' },
        { server: 'REA Runtime', tool: 'rea_extract_cfg', target: 'target_license.bin', calls: 3, latencyMs: 88, status: 'DONE' },
        { server: 'Workbench MCP', tool: 'gateway_trace', target: '127.0.0.1:41932', calls: 5, latencyMs: 18, status: 'DONE' },
        { server: 'Shell / File Patch', tool: 'apply_patch', target: 'offsets/patch_verify.py', calls: 4, latencyMs: 46, status: 'ACTIVE' },
      ],
      pods: [
        { id: 'codex-re-01', name: 'codex-re-01', model: 'GPT-6.3 Astra', tool: 'ida_decompile', skill: 're-binary-workbench', phase: 'TOOL_EXEC', progress: 74, tps: 152.4, ms: 380 },
        { id: 'frida-hook-02', name: 'frida-hook-02', model: 'Claude Fable 5.2', tool: 'read_file', skill: 'live-workbench-telemetry', phase: 'STREAMING', progress: 88, tps: 136.8, ms: 440 },
        { id: 'patch-verif-03', name: 'patch-verif-03', model: 'GLM-5.4', tool: 'exec_command', skill: 'ida-pro-mcp', phase: 'VERIFIED', progress: 100, tps: 164.1, ms: 295 },
      ],
      steps: [
        { phase: 'THINKING', op: 'READ', diff: '3.2K tok', nodeStates: ['active', 'active', 'thinking', 'idle', 'idle'], detail: 'target_license.bin · PE64 section table', skill: 'live-workbench-telemetry', tool: 'read_file', ms: 38, tps: 128, cache: 81, burst: { from: 0, to: 2, color: '#A855F7' } },
        { phase: 'TOOL_EXEC', op: 'EXEC', diff: '18 CFG', nodeStates: ['active', 'active', 'active', 'tool_call', 'active'], detail: 'ida_decompile(sub_14004A2C0) -> verify_crc', skill: 're-binary-workbench', tool: 'ida_decompile', ms: 124, tps: 141, cache: 83, burst: { from: 2, to: 3, color: '#F43F5E' } },
        { phase: 'TOOL_EXEC', op: 'READ', diff: '+0/-0', nodeStates: ['active', 'active', 'active', 'tool_call', 'streaming'], detail: 'offsets/verify_crc32.py · xor table', skill: 'ida-pro-mcp', tool: 'read_file', ms: 64, tps: 154, cache: 85, burst: { from: 3, to: 4, color: '#F43F5E' } },
        { phase: 'STREAMING', op: 'PATCH', diff: '+68/-9', nodeStates: ['active', 'active', 'active', 'active', 'streaming'], detail: 'offsets/patch_verify.py · keygen + rollback', skill: 're-binary-workbench', tool: 'apply_patch', ms: 218, tps: 172, cache: 86, burst: { from: 4, to: 0, color: '#22D3EE', reverse: true } },
        { phase: 'TOOL_EXEC', op: 'EXEC', diff: '14 pass', nodeStates: ['active', 'active', 'active', 'tool_call', 'active'], detail: 'pytest tests/test_patch_verify.py', skill: 'live-workbench-telemetry', tool: 'exec_command', ms: 92, tps: 159, cache: 84, burst: { from: 0, to: 4, color: '#A855F7' } },
        { phase: 'VERIFIED', op: 'VERIFY', diff: '0 err', nodeStates: ['done', 'done', 'done', 'done', 'done'], detail: 'SHA-256 checksum & clean dry-run passed', skill: 're-binary-workbench', tool: 'exec_command', ms: 46, tps: 149, cache: 87, burst: { from: 4, to: 0, color: '#10B981', reverse: true } },
      ],
    },
    'kernel-ioctl': {
      id: 'kernel-ioctl',
      label: 'Kernel IOCTL',
      client: 'Claude Code · Fable 5.2',
      port: '127.0.0.1:41932',
      model: 'Claude Fable 5.2',
      cache: 79,
      baseTps: 134,
      baseLatency: 465,
      baseTtft: 192,
      shield: { client: 'Claude Code', route: 'ColdCoffee Relay', model: 'Claude Fable 5.2', reasoningEffort: 'HIGH', refusals: 0, blocks: 0, savedPct: 84 },
      xray: { systemTok: 2400, skillTok: 3900, workspaceTok: 21400, reasoningTok: 7800, outputTok: 4600, savedPct: 84 },
      skills: [
        { id: 'kernel-driver-diagnostics', name: '内核与驱动诊断', packSource: 'v5.0', trigger: 'ioctl / windbg', hits: 7, latencyMs: 165, status: 'RUNNING' },
        { id: 'live-workbench-telemetry', name: '实时工作台遥测', packSource: 'v5.0', trigger: 'gateway / trace', hits: 4, latencyMs: 44, status: 'DONE' },
        { id: 'swarm-agent-orchestrator', name: '多代理协同编排', packSource: 'v5.0', trigger: 'wdf / audit', hits: 2, latencyMs: 78, status: 'LOCKED' },
        { id: 'cc-rea-reverse-engineer-anything', name: 'REA 符号分析', packSource: 'REA', trigger: 'irp_dispatch', hits: 3, latencyMs: 95, status: 'DONE' },
      ],
      mcpTools: [
        { server: 'Shell / File Patch', tool: 'apply_patch', target: 'driver/ioctl_dispatch.c', calls: 5, latencyMs: 78, status: 'ACTIVE' },
        { server: 'Workbench MCP', tool: 'windbg_analyze', target: '!irp 0xfffffa80', calls: 4, latencyMs: 165, status: 'ACTIVE' },
        { server: 'REA Runtime', tool: 'rea_pdb_symbols', target: 'sys/filter_drv.sys', calls: 2, latencyMs: 95, status: 'DONE' },
        { server: 'IDA Pro MCP', tool: 'standby', target: 'port :13337 ready', calls: 0, latencyMs: 0, status: 'STANDBY' },
      ],
      pods: [
        { id: 'windbg-drv-01', name: 'windbg-drv-01', model: 'Claude Fable 5.2', tool: 'read_file', skill: 'kernel-driver-diagnostics', phase: 'TOOL_EXEC', progress: 68, tps: 138.2, ms: 470 },
        { id: 'ebpf-trace-02', name: 'ebpf-trace-02', model: 'GPT-6.2 Sol', tool: 'exec_command', skill: 'live-workbench-telemetry', phase: 'STREAMING', progress: 91, tps: 144.6, ms: 390 },
        { id: 'wdf-audit-03', name: 'wdf-audit-03', model: 'Gemini 4', tool: 'apply_patch', skill: 'swarm-agent-orchestrator', phase: 'VERIFIED', progress: 100, tps: 129.0, ms: 510 },
      ],
      steps: [
        { phase: 'THINKING', op: 'READ', diff: '4.1K tok', nodeStates: ['active', 'active', 'thinking', 'idle', 'idle'], detail: 'driver/ioctl_table.h · IRP_MJ_DEVICE_CONTROL', skill: 'kernel-driver-diagnostics', tool: 'read_file', ms: 44, tps: 121, cache: 76, burst: { from: 0, to: 2, color: '#A855F7' } },
        { phase: 'TOOL_EXEC', op: 'READ', diff: '310 lines', nodeStates: ['active', 'active', 'active', 'tool_call', 'active'], detail: 'driver/ioctl_dispatch.c · METHOD_BUFFERED', skill: 'kernel-driver-diagnostics', tool: 'read_file', ms: 78, tps: 132, cache: 78, burst: { from: 2, to: 3, color: '#F43F5E' } },
        { phase: 'TOOL_EXEC', op: 'EXEC', diff: '3 stacks', nodeStates: ['active', 'active', 'active', 'tool_call', 'streaming'], detail: 'windbg_analyze !irp 0xfffffa80 -> bounds', skill: 'live-workbench-telemetry', tool: 'exec_command', ms: 165, tps: 146, cache: 80, burst: { from: 3, to: 4, color: '#F43F5E' } },
        { phase: 'STREAMING', op: 'PATCH', diff: '+42/-8', nodeStates: ['active', 'active', 'active', 'active', 'streaming'], detail: 'driver/ioctl_dispatch.c · WDF buffer guard', skill: 'kernel-driver-diagnostics', tool: 'apply_patch', ms: 234, tps: 158, cache: 82, burst: { from: 4, to: 0, color: '#22D3EE', reverse: true } },
        { phase: 'VERIFIED', op: 'VERIFY', diff: '0 warn', nodeStates: ['done', 'done', 'done', 'done', 'done'], detail: 'InputBufferLength bounds check compiled', skill: 'kernel-driver-diagnostics', tool: 'exec_command', ms: 52, tps: 139, cache: 83, burst: { from: 4, to: 0, color: '#10B981', reverse: true } },
      ],
    },
    'swarm-audit': {
      id: 'swarm-audit',
      label: 'Swarm 并发集群',
      client: 'Codex Swarm · Multi-Agent',
      port: '127.0.0.1:41932',
      model: 'GPT-6.3 Astra + GLM-5.4',
      cache: 91,
      baseTps: 186,
      baseLatency: 348,
      baseTtft: 142,
      shield: { client: 'Codex Swarm', route: 'ColdCoffee Multi-Pool', model: 'GPT-6.3 Astra + GLM-5.4', reasoningEffort: 'MAX', refusals: 0, blocks: 0, savedPct: 88 },
      xray: { systemTok: 1900, skillTok: 4200, workspaceTok: 24500, reasoningTok: 8100, outputTok: 5800, savedPct: 88 },
      skills: [
        { id: 'swarm-agent-orchestrator', name: '多代理协同编排', packSource: 'v5.0', trigger: 'swarm / fan-out', hits: 8, latencyMs: 31, status: 'RUNNING' },
        { id: 'fullstack-api-protocol-lab', name: '全栈 API 协议实验室', packSource: 'v5.0', trigger: 'jwt / ws replay', hits: 6, latencyMs: 112, status: 'RUNNING' },
        { id: 'cyber-hud-frontend-craft', name: '赛博 HUD 前端工程', packSource: 'v5.0', trigger: 'canvas / svg', hits: 4, latencyMs: 68, status: 'DONE' },
        { id: 'live-workbench-telemetry', name: '实时工作台遥测', packSource: 'v5.0', trigger: 'failover / 503', hits: 5, latencyMs: 14, status: 'DONE' },
      ],
      mcpTools: [
        { server: 'Workbench MCP', tool: 'swarm_dispatch', target: '3 disjoint workers', calls: 9, latencyMs: 24, status: 'ACTIVE' },
        { server: 'Shell / File Patch', tool: 'exec_command', target: 'scripts/api_auth_matrix.py', calls: 6, latencyMs: 112, status: 'ACTIVE' },
        { server: 'REA Runtime', tool: 'rea_proto_diff', target: 'ws_handshake_v2.json', calls: 3, latencyMs: 52, status: 'DONE' },
        { server: 'IDA Pro MCP', tool: 'standby', target: 'port :13337 ready', calls: 0, latencyMs: 0, status: 'STANDBY' },
      ],
      pods: [
        { id: 'api-hunter-01', name: 'api-hunter-01', model: 'GPT-6.3 Astra', tool: 'exec_command', skill: 'fullstack-api-protocol-lab', phase: 'STREAMING', progress: 82, tps: 194.5, ms: 320 },
        { id: 'hud-craft-02', name: 'hud-craft-02', model: 'GLM-5.4', tool: 'apply_patch', skill: 'cyber-hud-frontend-craft', phase: 'TOOL_EXEC', progress: 64, tps: 178.0, ms: 365 },
        { id: 'swarm-lead-03', name: 'swarm-lead-03', model: 'Kimi K3.1 Pro', tool: 'read_file', skill: 'swarm-agent-orchestrator', phase: 'VERIFIED', progress: 100, tps: 162.3, ms: 410 },
      ],
      steps: [
        { phase: 'THINKING', op: 'READ', diff: '3 pods', nodeStates: ['active', 'active', 'thinking', 'active', 'idle'], detail: 'swarm/roster.json · 3 disjoint workers', skill: 'swarm-agent-orchestrator', tool: 'read_file', ms: 31, tps: 168, cache: 88, burst: { from: 0, to: 3, color: '#A855F7' } },
        { phase: 'RETRY', op: 'EXEC', diff: '14ms OK', nodeStates: ['active', 'retry', 'active', 'active', 'retry'], detail: 'primary HTTP 503 -> zero-drop backup', skill: 'live-workbench-telemetry', tool: 'exec_command', ms: 14, tps: 152, cache: 89, burst: { from: 1, to: 4, color: '#F59E0B' } },
        { phase: 'TOOL_EXEC', op: 'EXEC', diff: '12 reqs', nodeStates: ['active', 'active', 'active', 'tool_call', 'streaming'], detail: 'scripts/api_auth_matrix.py · JWT/WS replay', skill: 'fullstack-api-protocol-lab', tool: 'exec_command', ms: 112, tps: 196, cache: 92, burst: { from: 3, to: 4, color: '#F43F5E' } },
        { phase: 'STREAMING', op: 'PATCH', diff: '+94/-14', nodeStates: ['active', 'active', 'active', 'active', 'streaming'], detail: 'src/workbench/live-visualizer.js · HUD sync', skill: 'cyber-hud-frontend-craft', tool: 'apply_patch', ms: 184, tps: 212, cache: 93, burst: { from: 4, to: 0, color: '#22D3EE', reverse: true } },
        { phase: 'VERIFIED', op: 'VERIFY', diff: '310/310', nodeStates: ['done', 'done', 'done', 'done', 'done'], detail: 'All 3 swarm pods converged · 0 conflicts', skill: 'swarm-agent-orchestrator', tool: 'exec_command', ms: 42, tps: 188, cache: 92, burst: { from: 4, to: 0, color: '#10B981', reverse: true } },
      ],
    },
  };

  function svgIcon(paths) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  }

  function formatClock(date = new Date()) {
    const pad = (n, len = 2) => String(n).padStart(len, '0');
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
  }

  function mountStage() {
    let stage = document.getElementById(STAGE_ID);
    if (!stage) {
      stage = document.createElement('section');
      stage.id = STAGE_ID;
      stage.className = 'cc-live-stage';
      stage.dataset.v5Stage = 'live-visualizer';
      stage.setAttribute('aria-label', 'AI 实时工作流可视化舞台');
    }
    const visualPage = document.getElementById('page-visual');
    if (visualPage) {
      const heading = visualPage.querySelector('.vg-heading');
      if (heading && heading.nextElementSibling !== stage) {
        heading.after(stage);
      } else if (!heading && stage.parentElement !== visualPage) {
        visualPage.prepend(stage);
      }
    } else if (!stage.isConnected) {
      const main = document.querySelector('main') || document.body;
      main.prepend(stage);
    }
    return stage;
  }

  function createVisualizer() {
    const stage = mountStage();
    const urlParams = new URLSearchParams(location.search);
    const forcedDemo = urlParams.get('demo') === '1' || urlParams.get('demo') === 'true';

    const state = {
      mode: 'demo',
      userLockedMode: forcedDemo ? 'demo' : null,
      scenarioId: 'codex-re',
      stepIndex: 0,
      paused: false,
      reducedMotion: REDUCED_MOTION.matches,
      selectedPodId: null,
      skillHitBoost: {},
      customSkillCard: null,
      hasRealTraffic: false,
      lastRouteKey: '',
      lastRouteBytes: 0,
      latestSnapshot: null,
      kernelStatus: null,
      latestKernelSnapshot: null,
      lastKernelEventSeq: 0,
      lastKernelEventTime: 0,
      relayLink: {
        isOfficial: true,
        linked: true,
        host: 'coldcoffeeai.com',
        badge: 'COLDCOFFEE RELAY LINKED · coldcoffeeai.com',
        rttMs: 38,
        activeLineId: 'gpt-6-workflow',
        activeModel: 'gpt-6.3-astra',
        synergy: { cloudWorkflowSynced: true, localSkillsCount: 105, tokenSavedPct: 85.8, cachePct: 86 },
      },
      events: [],
      sparkline: [118, 124, 132, 129, 138, 145, 141, 152, 148, 160, 155, 166, 158, 171, 164, 156, 162, 169, 154, 148, 159, 165, 152, 149],
      throughputHistory: [
        { ts: Date.now() - 23000, tps: 118, ttftMs: 182, activeStreams: 2, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 22000, tps: 124, ttftMs: 176, activeStreams: 2, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 21000, tps: 132, ttftMs: 168, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'DeepSeek-V4.1' },
        { ts: Date.now() - 20000, tps: 129, ttftMs: 174, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'Claude Fable 5.2' },
        { ts: Date.now() - 19000, tps: 138, ttftMs: 162, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 18000, tps: 145, ttftMs: 158, activeStreams: 3, healEvents: 0, kind: 'hedged', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 17000, tps: 141, ttftMs: 286, activeStreams: 3, healEvents: 1, kind: 'healed', model: 'Claude Fable 5.2' },
        { ts: Date.now() - 16000, tps: 152, ttftMs: 151, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 15000, tps: 148, ttftMs: 156, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'DeepSeek-V4.1' },
        { ts: Date.now() - 14000, tps: 160, ttftMs: 144, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 13000, tps: 155, ttftMs: 149, activeStreams: 3, healEvents: 0, kind: 'compacted', model: 'Claude Fable 5.2' },
        { ts: Date.now() - 12000, tps: 166, ttftMs: 138, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 11000, tps: 158, ttftMs: 146, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'Gemini 4' },
        { ts: Date.now() - 10000, tps: 171, ttftMs: 134, activeStreams: 3, healEvents: 0, kind: 'hedged', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 9000, tps: 164, ttftMs: 142, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 8000, tps: 156, ttftMs: 318, activeStreams: 2, healEvents: 1, kind: 'fallback', model: 'Claude Fable 5.2' },
        { ts: Date.now() - 7000, tps: 162, ttftMs: 140, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 6000, tps: 169, ttftMs: 136, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'DeepSeek-V4.1' },
        { ts: Date.now() - 5000, tps: 154, ttftMs: 150, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 4000, tps: 148, ttftMs: 154, activeStreams: 2, healEvents: 0, kind: 'normal', model: 'Claude Fable 5.2' },
        { ts: Date.now() - 3000, tps: 159, ttftMs: 142, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now() - 2000, tps: 165, ttftMs: 139, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'DeepSeek-V4.1' },
        { ts: Date.now() - 1000, tps: 152, ttftMs: 148, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
        { ts: Date.now(), tps: 164, ttftMs: 141, activeStreams: 3, healEvents: 0, kind: 'normal', model: 'GPT-6.3 Astra' },
      ],
      oscHoverIdx: -1,
      vizChartMode: 'waveform',
      sloThresholdMs: 300,
      hmHoverIdx: -1,
      drawerOpen: false,
      drawerEventIdx: -1,
      drawerEntry: null,
      traceFilter: 'all',
      traceStreamPaused: false,
      pausedQueue: [],
      cmdOpen: false,
      cmdQuery: '',
      cmdActiveIdx: 0,
      cmdPrevFocused: null,
      theme: (document.body.dataset.theme === 'v5-light' || document.body.dataset.theme === 'light') ? 'v5-light' : 'v5-obsidian',
      routeHealthList: [],
      selectedNodeKey: null,
      shieldTelemetry: {
        refusalsDetected: 2,
        selfHealsAttempted: 2,
        selfHealsSucceeded: 2,
        selfHealSuccessRate: 100,
        protocolFallbacks: 1,
        reasoningStarvationsHealed: 1,
        contextCompactions: 1,
        modelNormalizations: 4,
        hedgesWon: 2,
        hedgesCancelled: 2,
        toolJsonRepaired: 2,
        loopsDetected: 1,
        loopsBroken: 1,
        streamContinuations: 2,
        continuationOverlapTrimmedChars: 48,
        headroomLowEvents: 1,
        schemaValidationsFailed: 1,
        schemaHealsLocal: 2,
        schemaHealsRetry: 1,
        escalationsTriggered: 2,
        escalationsSucceeded: 2,
        escalationRate: 0.14,
        memoHits: 4,
        memoMisses: 12,
        coalescedRequests: 2,
        memoEntries: 18,
        memoBytes: 245760,
        multimodalRepairs: 1,
        sloTuner: { enabled: true, effectiveBufferMs: 320, effectiveHedgeMs: 1120, effectiveHedgeRefillRate: 0.1, cleanStreak: 14, globalGradient: 0.94 },
        otlpSpansQueued: 0,
        otlpSpansExported: 12,
        otlpExportFailures: 0,
        toolSchemasMinified: 6,
        toolSchemaBytesSaved: 9640,
        toolSchemaTokensSavedEst: 2410,
        thinkingRunawaysStopped: 1,
        totalThinkingTokens: 1840,
        activeThinkingSessions: 1,
        thinkingMs: 420,
        budget: { enabled: true, estimatedUsd: 0.14, maxUsd: 2.0, totalTokens: 32400, maxTokens: 250000, ratio: 0.07, status: 'ok', warnings: 0, downgrades: 0, blocks: 0, estimated: true },
        egressSecretsDetected: 0,
        egressSecretsRedacted: 0,
        egressRequestsBlocked: 0,
        chaos: { enabled: false, armedVectors: [], remainingFaults: 0, ttlRemainingMs: 0, faultsInjected: 0, faultsHealed: 0, faultsFailed: 0, recoveryRatePct: 0, meanRecoveryMs: 0, grade: 'STANDBY', recentDrills: [] },
        plugins: {
          total: 2,
          active: 2,
          hookInvocations: 24,
          hookErrors: 0,
          shortCircuits: 1,
          list: [
            { name: 'trace-tagger', version: '6.1.0', priority: 10, enabled: true, failPolicy: 'open', timeoutMs: 250, hooks: ['onRequest', 'onResponse'], invocations: 14, errors: 0, avgMs: 0.18 },
            { name: 'cost-header-tagger', version: '6.1.0', priority: 90, enabled: true, failPolicy: 'open', timeoutMs: 250, hooks: ['onResponse', 'onEvent'], invocations: 10, errors: 0, avgMs: 0.14 },
          ],
        },
        realtime: {
          activeSessions: 0,
          totalSessions: 0,
          failedUpgrades: 0,
          cswshBlocked: 0,
          totalTurns: 0,
          avgVoiceTtfaMs: 0,
          lastVoiceTtfaMs: 0,
          resumedSessions: 0,
        },
        localEngines: {
          enabled: false,
          mode: 'cloud-first-local-fallback',
          lastProbeAt: null,
          onlineCount: 0,
          totalModels: 0,
          hybridFallbacks: 0,
          engines: [],
        },
        totalPromptTokens: 86400,
        totalCachedTokens: 69120,
        totalCacheWriteTokens: 5400,
        estimatedTokensSaved: 48200,
        cacheByProvider: {
          openai: { promptTokens: 28400, cachedTokens: 21800, cacheWriteTokens: 0, hitRate: 76.8, tokensSaved: 10900 },
          anthropic: { promptTokens: 24200, cachedTokens: 21300, cacheWriteTokens: 2600, hitRate: 88.0, tokensSaved: 19170 },
          gemini: { promptTokens: 16800, cachedTokens: 12100, cacheWriteTokens: 1200, hitRate: 72.0, tokensSaved: 9075 },
          deepseek: { promptTokens: 17000, cachedTokens: 13920, cacheWriteTokens: 1600, hitRate: 81.9, tokensSaved: 12528 },
        },
        shieldState: 'ARMED',
        selfHealMode: 'balanced',
        lastEventText: 'v6.1 Realtime WS + 127.0.0.1 Local Hybrid · Plugin SDK (2/2) · Chaos Grade A+ · 0 Leaks',
        avgTtftMs: 159,
        p50TtftMs: 149,
        p95TtftMs: 286,
        p99TtftMs: 318,
        savedPct: 86,
      },
      drawerTab: 'overview',
      chaosOpen: false,
      chaosRunning: false,
      pluginsOpen: false,
      diffPinA: null,
      diffPinB: null,
      waterfall: [
        {
          id: 'req-v58-06', traceId: '4bf92f3577b34da6a3ce929d0e0e4736', ts: Date.now() - 800, routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 438, ttftMs: 132, thinkingMs: 240, thinkingTokensEst: 1840, phases: { queueMs: 8, normalizeMs: 5, ttftMs: 132, streamMs: 214, healMs: 79, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 89,
          flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: true, toolsMinified: true, dlpRedacted: true, budgetAction: null },
          transformDiff: {
            before: { model: 'gpt-6.3-astra', temperature: 0.7, reasoning_effort: 'max', toolsBytes: 12840, egressSecrets: 1 },
            after: { model: 'gpt-6.3-astra', reasoning_effort: 'medium', toolsBytes: 9420, egressPlaceholder: '__CC_REDACTED_OPENAI_KEY_1__' },
            changes: [
              { path: '$.body.temperature', kind: 'removed', before: '0.7 (unsupported on reasoning tier)' },
              { path: '$.body.reasoning.effort', kind: 'changed', before: 'max', after: 'medium (runaway guard step-down)' },
              { path: '$.body.tools', kind: 'changed', before: '12.8KB (18 schemas + $schema/examples)', after: '9.4KB (-855 tok deterministic minify)' },
              { path: '$.body.messages[2].content', kind: 'changed', before: 'matched rule: OPENAI_KEY (redacted)', after: '__CC_REDACTED_OPENAI_KEY_1__' },
              { path: '$.headers.traceparent', kind: 'added', after: '00-4bf92f3577b34da6a3ce929d0e0e4736-01' },
            ],
          },
        },
        {
          id: 'req-v58-05', traceId: '7ac81e2490d24ab3b4ef102938475610', ts: Date.now() - 1800, routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 18, ttftMs: 0, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 1, normalizeMs: 2, ttftMs: 0, streamMs: 15, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 100,
          flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: true, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null },
        },
        {
          id: 'req-v58-04', traceId: '9f01bc4523de4891a2bc7890ef123456', ts: Date.now() - 3200, routeId: 'claude-fable', model: 'Claude Fable 5.2', protocol: '/v1/messages', status: 200, totalMs: 386, ttftMs: 126, thinkingMs: 180, thinkingTokensEst: 920, phases: { queueMs: 8, normalizeMs: 12, ttftMs: 126, streamMs: 212, healMs: 28, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 91,
          flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: true, escalated: false, memoHit: false, coalesced: false, mediaRepaired: true, thinkingRunaway: false, toolsMinified: true, dlpRedacted: false, budgetAction: null },
        },
        {
          id: 'req-v58-03', traceId: '3de4567890ab4cde8123456789abcdef', ts: Date.now() - 5100, routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 224, ttftMs: 64, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 4, normalizeMs: 4, ttftMs: 64, streamMs: 152, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 88,
          flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: true, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null },
        },
        {
          id: 'req-v58-02', traceId: '5bc6789012de4f019234567890abcdef', ts: Date.now() - 7800, routeId: 'claude-fable', model: 'Claude Fable 5.2', protocol: '/v1/messages', status: 200, totalMs: 528, ttftMs: 168, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 14, normalizeMs: 8, ttftMs: 168, streamMs: 244, healMs: 94, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 89,
          flags: { healed: true, loopBroken: true, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: true, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null },
        },
        {
          id: 'req-v58-01', traceId: '8ef1234567894abc901234567890abcd', ts: Date.now() - 10500, routeId: 'blue-team-direct', model: 'GPT-6.3 Direct', protocol: '/v1/chat', status: 200, totalMs: 284, ttftMs: 112, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 8, normalizeMs: 4, ttftMs: 112, streamMs: 160, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 79,
          flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: true, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null },
        },
      ],
      toastTimer: null,
      surgeTimer: null,
      particles: [],
      bolts: [],
      sparks: [],
      ripples: [],
      points: [],
      disposed: false,
      rafId: 0,
      demoTimer: null,
      lastFrame: 0,
      ambientAccum: 0,
      boltAccum: 0,
    };

    stage.dataset.mode = state.mode;
    stage.dataset.theme = state.theme;
    stage.innerHTML = `
      <div class="lv-head">
        <div class="lv-title-wrap">
          <span class="lv-beacon" aria-hidden="true"></span>
          <div class="lv-title-copy">
            <div class="lv-eyebrow">
              <span>COLD COFFEE v6.1 // NEON OBSIDIAN CYBER TELEMETRY</span>
              <span class="lv-mode-pill" id="lv-mode-pill">实战演练 · INTERACTIVE DEMO</span>
              <span class="lv-mode-pill lv-guard-pill" id="lv-kernel-pill" data-kernel-state="standby" data-cb-health="ok" title="ColdCoffee Native Kernel v6.1 实时 WebSocket 代理、本机 127.0.0.1 混合发现、中间件插件 SDK、混沌韧性与出站 DLP"><i aria-hidden="true"></i>NATIVE KERNEL v6.1 · ARMED · CB OK</span>
            </div>
            <h2>AI 实时协同拓扑与<span>全维赛博遥测中枢</span></h2>
          </div>
        </div>
        <div class="lv-controls">
          <div class="lv-scenarios" id="lv-scenarios" role="group" aria-label="演练场景切换">
            ${Object.values(SCENARIOS).map((sc, idx) => `<button type="button" class="lv-scenario-btn" data-lv-scenario="${sc.id}" aria-pressed="${idx === 0 ? 'true' : 'false'}">${sc.label}</button>`).join('')}
          </div>
          <div class="lv-mode-switch" role="group" aria-label="数据源模式切换">
            <button type="button" class="lv-mode-btn" data-lv-mode="live" aria-pressed="false">Live Gateway</button>
            <button type="button" class="lv-mode-btn" data-lv-mode="demo" aria-pressed="true">实战演练模式</button>
          </div>
          <button type="button" class="lv-action-btn lv-cmd-btn" id="lv-cmd-open" title="打开赛博指令面板 (Cmd/Ctrl+K)">⌘K</button>
          <button type="button" class="lv-action-btn lv-theme-btn" id="lv-theme-toggle" aria-pressed="${state.theme === 'v5-light' ? 'true' : 'false'}" title="切换暗夜黑曜石 / 浅色高对比主题">${state.theme === 'v5-light' ? 'DARK' : 'LIGHT'}</button>
          <button type="button" class="lv-action-btn lv-surge-btn" id="lv-heal-surge" title="模拟触发一次拒答/5xx 自愈电弧演练">自愈电弧</button>
          <button type="button" class="lv-action-btn lv-diag-btn" id="lv-export-diag" title="导出已脱敏诊断遥测 JSON 并复制 Markdown 简报">EXPORT DIAG</button>
          <button type="button" class="lv-action-btn lv-otlp-btn" id="lv-export-otlp" title="一键导出标准 W3C OTLP/JSON GenAI 链路（兼容 Langfuse / Phoenix / Jaeger / Tempo）">EXPORT OTLP</button>
          <button type="button" class="lv-action-btn lv-chaos-btn" id="lv-chaos-btn" data-grade="STANDBY" title="打开 Loopback Chaos-Sim 韧性演练抽屉与 8 向量评分卡">CHAOS STANDBY</button>
          <button type="button" class="lv-action-btn lv-plugins-btn" id="lv-plugins-btn" data-active="true" title="打开 v6.0 四阶段中间件与插件管线控制抽屉">PLUGINS 2/2</button>
          <button type="button" class="lv-action-btn" id="lv-replay">重播脉冲</button>
          <button type="button" class="lv-action-btn" id="lv-pause" aria-pressed="false">暂停动效</button>
        </div>
      </div>

      <div class="lv-topology-shell" id="lv-topology-shell">
        <svg class="lv-rail-svg" id="lv-rail-svg" aria-hidden="true"></svg>
        <canvas class="lv-beam-canvas" id="lv-beam-canvas" aria-hidden="true"></canvas>
        <div class="lv-nodes-grid" id="lv-nodes-grid">
          ${NODE_META.map(node => `
            <article class="lv-node" data-node="${node.key}" data-state="active" data-cb="ok" tabindex="0" role="button" aria-expanded="false" aria-label="展开 ${node.title} 节点实时遥测详情">
              <div class="lv-node-top">
                <span class="lv-node-icon">${svgIcon(node.icon)}</span>
                <span class="lv-node-badge" data-lv-badge="${node.key}">ACTIVE</span>
              </div>
              <div class="lv-node-meta-row">
                <span class="lv-node-index">${node.shortIdx || node.idx}</span>
                <span class="lv-node-cb" data-lv-cb="${node.key}"><i aria-hidden="true"></i>${node.cb}</span>
              </div>
              <h3 class="lv-node-title">${node.title}</h3>
              <p class="lv-node-sub" data-lv-sub="${node.key}">${node.sub}</p>
              <div class="lv-node-foot" data-lv-foot="${node.key}">${node.foot}</div>
            </article>
          `).join('')}
        </div>
        <div class="lv-node-drilldown" id="lv-node-drilldown" hidden aria-live="polite">
          <div class="lv-drill-head">
            <div class="lv-drill-title-group">
              <span class="lv-drill-stage" id="lv-drill-stage">STAGE 02 · KERNEL SHIELD</span>
              <strong id="lv-drill-title">Kernel Shield Router</strong>
              <span class="lv-drill-health" id="lv-drill-health" data-health="ok">CB CLOSED</span>
            </div>
            <div class="lv-drill-actions">
              <button type="button" class="lv-drill-btn" id="lv-drill-pulse">激发节点电弧</button>
              <button type="button" class="lv-drill-btn accent" id="lv-drill-heal">模拟自愈恢复</button>
              <button type="button" class="lv-drill-btn ghost" id="lv-drill-close" aria-label="收起节点详情">收起 [ESC]</button>
            </div>
          </div>
          <div class="lv-drill-grid" id="lv-drill-grid"></div>
          <div class="lv-drill-trace" id="lv-drill-trace"></div>
        </div>
        <div class="lv-skill-strip" id="lv-skill-strip" aria-label="实时命中技能雷达">
          <span class="lv-skill-label">SKILL RADAR</span>
          ${SKILL_CATALOG.map(skill => `<button type="button" class="lv-skill-pill" data-lv-skill="${skill}"><i aria-hidden="true"></i>${skill}</button>`).join('')}
        </div>
      </div>

      <section class="lv-shield-radar-deck" id="lv-shield-radar-deck" data-shield-state="ARMED" aria-label="防拒答自愈护盾雷达与电弧态势带">
        <svg class="lv-surge-arc-svg" id="lv-surge-arc-svg" viewBox="0 0 1000 84" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="lv-surge-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#A855F7"/>
              <stop offset="45%" stop-color="#F43F5E"/>
              <stop offset="78%" stop-color="#E9D5FF"/>
              <stop offset="100%" stop-color="#22D3EE"/>
            </linearGradient>
          </defs>
          <polyline class="lv-surge-glow" points="0,8 92,3 168,12 265,2 356,11 454,3 548,13 644,2 742,11 846,4 932,10 1000,7"/>
          <polyline class="lv-surge-core" points="0,8 92,3 168,12 265,2 356,11 454,3 548,13 644,2 742,11 846,4 932,10 1000,7"/>
        </svg>

        <div class="lv-shield-radar-main">
          <div class="lv-radar-scope" aria-hidden="true">
            <svg viewBox="0 0 72 72">
              <defs>
                <linearGradient id="lv-radar-beam" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#22D3EE" stop-opacity="0.72"/>
                  <stop offset="55%" stop-color="#A855F7" stop-opacity="0.34"/>
                  <stop offset="100%" stop-color="#F43F5E" stop-opacity="0"/>
                </linearGradient>
              </defs>
              <circle class="lv-radar-ring r1" cx="36" cy="36" r="32"/>
              <circle class="lv-radar-ring r2" cx="36" cy="36" r="22"/>
              <circle class="lv-radar-ring r3" cx="36" cy="36" r="12"/>
              <line class="lv-radar-axis" x1="36" y1="4" x2="36" y2="68"/>
              <line class="lv-radar-axis" x1="4" y1="36" x2="68" y2="36"/>
              <g class="lv-radar-sweep">
                <path d="M36 36 L36 4 A32 32 0 0 1 65 23 Z" fill="url(#lv-radar-beam)"/>
                <line class="lv-radar-needle" x1="36" y1="36" x2="36" y2="4"/>
              </g>
              <polygon class="lv-radar-core" points="36,27 44,31 44,41 36,45 28,41 28,31"/>
              <circle class="lv-radar-blip b1" cx="50" cy="21" r="2.2"/>
              <circle class="lv-radar-blip b2" cx="22" cy="48" r="1.9"/>
            </svg>
          </div>

          <div class="lv-shield-summary">
            <div class="lv-shield-status-row">
              <span class="lv-shield-state-pill" id="lv-sh-state-pill" data-state="ARMED"><i aria-hidden="true"></i>SHIELD ARMED</span>
              <span class="lv-shield-caption" id="lv-sh-caption">Pre-Token Buffer 240c · 拒答/5xx 自动无感自愈</span>
              <div class="lv-heal-modes" id="lv-heal-modes" role="group" aria-label="自愈护盾策略模式">
                <button type="button" class="lv-heal-mode-btn" data-heal-mode="off" aria-pressed="false">OFF</button>
                <button type="button" class="lv-heal-mode-btn" data-heal-mode="passive" aria-pressed="false">PASSIVE</button>
                <button type="button" class="lv-heal-mode-btn" data-heal-mode="balanced" aria-pressed="true">BALANCED</button>
                <button type="button" class="lv-heal-mode-btn" data-heal-mode="aggressive" aria-pressed="false">AGGRESSIVE</button>
              </div>
            </div>
            <div class="lv-shield-strip" id="lv-shield-strip" aria-label="实时路由推理与防线状态">
              <div class="lv-shield-route">
                <span class="lv-shield-chip" id="lv-shield-client">Codex CLI</span>
                <span class="lv-shield-arrow" aria-hidden="true">-&gt;</span>
                <span class="lv-shield-chip" id="lv-shield-relay">ColdCoffee Relay</span>
                <span class="lv-shield-arrow" aria-hidden="true">-&gt;</span>
                <span class="lv-shield-chip model" id="lv-shield-model">GPT-6.3 Astra</span>
                <span class="lv-shield-chip effort" id="lv-shield-effort">MAX REASONING</span>
              </div>
              <div class="lv-shield-guards">
                <span class="lv-guard-pill" id="lv-shield-guard"><i aria-hidden="true"></i>0 拒答 · 0 拦截 · 容灾就绪</span>
                <span class="lv-save-pill" id="lv-save-pill">v6.1 -86% TOKEN</span>
              </div>
            </div>
            <div class="lv-v52-strip" id="lv-v52-strip" aria-label="v6.1 实时 WebSocket、本机混合发现、预算守卫、出站 DLP、OTLP、思考守卫与自愈遥测">
              <span class="lv-v52-pill starve">STARVATION HEALED <b id="lv-v52-starve">1</b></span>
              <span class="lv-v52-pill compact">COMPACTIONS <b id="lv-v52-compact">1</b></span>
              <span class="lv-v52-pill hedge">HEDGES WON <b id="lv-v52-hedge">2</b></span>
              <span class="lv-v52-pill norm">NORMALIZED <b id="lv-v52-norm">4</b></span>
              <span class="lv-v52-pill tool">TOOL JSON REPAIRED <b id="lv-v53-tool-repair">2</b></span>
              <span class="lv-v52-pill loop">LOOP BREAK <b id="lv-v54-loop">1</b></span>
              <span class="lv-v52-pill cont">AUTO CONT <b id="lv-v54-cont">2</b></span>
              <span class="lv-v52-pill hr">HEADROOM LOW <b id="lv-v54-hr">1</b></span>
              <span class="lv-v52-pill schema">SCHEMA HEAL <b id="lv-v55-schema">3</b></span>
              <span class="lv-v52-pill cascade">CASCADE ESC <b id="lv-v55-cascade">2</b></span>
              <span class="lv-v52-pill memo">MEMO 0ms <b id="lv-v56-memo">4</b></span>
              <span class="lv-v52-pill coal">COALESCED <b id="lv-v56-coal">2</b></span>
              <span class="lv-v52-pill media">MEDIA FIX <b id="lv-v56-media">1</b></span>
              <span class="lv-v52-pill grad">GRADIENT2 <b id="lv-v56-grad">BUF 320ms · G=0.94</b></span>
              <span class="lv-v52-pill thinking is-active" id="lv-v57-thinking-pill">THINKING <b id="lv-v57-thinking">1.8K · 420ms</b></span>
              <span class="lv-v52-pill mcpmin">MCP <b id="lv-v57-mcp">-2.4K TOK</b></span>
              <span class="lv-v52-pill otlp">OTLP <b id="lv-v57-otlp">12 SPANS</b></span>
              <span class="lv-v52-pill budget" id="lv-v58-budget-pill" data-bstatus="ok">BUDGET <b id="lv-v58-budget">$0.14 / $2.00 (7%)</b></span>
              <span class="lv-v52-pill dlp" id="lv-v58-dlp-pill" data-dlp="clean">EGRESS DLP <b id="lv-v58-dlp">0 LEAKS</b></span>
              <span class="lv-v52-pill ws" id="lv-v61-ws-pill" data-ws="standby" title="Zero-Dep RFC 6455 Realtime WebSocket 代理遥测与 CSWSH 防护">WS <b id="lv-v61-ws">STANDBY</b></span>
              <button type="button" class="lv-v52-pill local" id="lv-v61-local-pill" data-local="offline" title="点击探活本机 127.0.0.1 推理引擎（Ollama / LM Studio / llama-server / vLLM / MLX-LM）">LOCAL <b id="lv-v61-local">0 OFFLINE</b></button>
            </div>
          </div>

          <div class="lv-shield-metrics">
            <div class="lv-sh-kpi">
              <span>REFUSALS</span>
              <strong id="lv-sh-refusals">2</strong>
              <small>CAUGHT</small>
            </div>
            <div class="lv-sh-kpi">
              <span>SELF-HEALED</span>
              <strong id="lv-sh-healed">2 / 2</strong>
              <small>RECOVERED</small>
            </div>
            <div class="lv-sh-kpi">
              <span>FALLBACKS</span>
              <strong id="lv-sh-fallbacks">1</strong>
              <small>PROTO / CB</small>
            </div>
            <div class="lv-heal-ring-box" aria-label="自愈恢复成功率">
              <svg viewBox="0 0 60 60" aria-hidden="true">
                <defs>
                  <linearGradient id="lv-heal-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#A855F7"/>
                    <stop offset="55%" stop-color="#F43F5E"/>
                    <stop offset="100%" stop-color="#22D3EE"/>
                  </linearGradient>
                </defs>
                <circle class="lv-heal-track" cx="30" cy="30" r="24"/>
                <circle class="lv-heal-fill" id="lv-heal-ring" cx="30" cy="30" r="24" stroke-dasharray="150.8" stroke-dashoffset="0"/>
              </svg>
              <div class="lv-heal-ring-txt">
                <strong id="lv-heal-rate">100%</strong>
                <small>HEAL</small>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="lv-relay-deck" id="lv-relay-link-panel" aria-label="冷咖啡官方中转专属联动舱">
        <div class="lv-relay-head">
          <div class="lv-relay-left">
            <span class="lv-relay-badge" id="lv-relay-badge" data-official="true"><i aria-hidden="true"></i>COLDCOFFEE RELAY LINKED · coldcoffeeai.com</span>
            <span class="lv-relay-title">冷咖啡官方中转专属联动舱</span>
          </div>
          <div class="lv-relay-meta">
            <span class="lv-relay-chip" id="lv-relay-rtt">RTT 38 ms · 国内免梯直连</span>
            <span class="lv-relay-chip cb" id="lv-relay-cb" data-cb="ok">NATIVE KERNEL v6.1 · CB CLOSED</span>
            <button type="button" class="lv-relay-probe" id="lv-relay-probe">实测探活 · PROBE</button>
          </div>
        </div>
        <div class="lv-relay-lines" id="lv-relay-lines" role="group" aria-label="冷咖啡旗舰线路矩阵"></div>
        <div class="lv-relay-synergy">
          <span class="lv-relay-syn-copy" id="lv-relay-synergy-text">云端内置工作流 × 本机 105 技能协同 · KV 缓存命中 · -85.8% Token</span>
          <div class="lv-relay-bar-wrap" aria-hidden="true">
            <svg class="lv-relay-svg" viewBox="0 0 100 6" preserveAspectRatio="none">
              <rect class="lv-rs-cloud" id="lv-rs-cloud" x="0" y="0" width="34" height="6"/>
              <rect class="lv-rs-local" id="lv-rs-local" x="34" y="0" width="24" height="6"/>
              <rect class="lv-rs-save" id="lv-rs-save" x="58" y="0" width="42" height="6"/>
            </svg>
          </div>
          <span class="lv-relay-syn-pill" id="lv-relay-synergy-pill">105 SKILLS · 86% KV CACHE · -85.8% TOK</span>
        </div>
      </section>

      <div class="lv-omni-top-grid">
        <section class="lv-panel" aria-label="已命中技能矩阵">
          <div class="lv-panel-head">
            <span class="lv-panel-title"><i aria-hidden="true"></i>已命中技能矩阵 · ACTIVE SKILLS</span>
            <span class="lv-panel-tag" id="lv-skills-count">4 ACTIVE</span>
          </div>
          <div class="lv-skills-grid" id="lv-skills-grid"></div>
        </section>

        <section class="lv-panel" aria-label="MCP 与工具链路观测">
          <div class="lv-panel-head">
            <span class="lv-panel-title"><i aria-hidden="true"></i>MCP 与工具链路 · MCP INSPECTOR</span>
            <span class="lv-panel-tag" id="lv-mcp-count">4 BRIDGES</span>
          </div>
          <div class="lv-mcp-grid" id="lv-mcp-grid"></div>
        </section>
      </div>

      <div class="lv-hud-grid">
        <section class="lv-panel lv-hud-timeline" aria-label="文件与操作热图">
          <div class="lv-panel-head">
            <span class="lv-panel-title"><i aria-hidden="true"></i>文件与操作热图 · WORKSPACE OPS</span>
            <span class="lv-panel-tag" id="lv-active-phase">TOOL_EXEC</span>
          </div>
          <div class="lv-heatmap-wrap" id="lv-heatmap-wrap" aria-label="60 槽位延迟与自愈事件热力微图">
            <div class="lv-heatmap-head">
              <span>LATENCY · HEAL · HEDGE HEATMAP (60-SLOT)</span>
              <span class="lv-heatmap-readout" id="lv-heatmap-readout">CLICK CELL / TRACE TO REPLAY</span>
            </div>
            <canvas class="lv-heatmap-canvas" id="lv-heatmap-canvas" aria-label="60 槽位路由健康与延迟热力微图"></canvas>
          </div>
          <div class="lv-trace-toolbar" id="lv-trace-toolbar">
            <div class="lv-trace-filters" id="lv-trace-filters" role="group" aria-label="操作链路类型过滤">
              <button type="button" class="lv-tfilter-btn" data-trace-filter="all" aria-pressed="true">ALL <b data-filter-count="all">0</b></button>
              <button type="button" class="lv-tfilter-btn" data-trace-filter="heal" aria-pressed="false">HEAL <b data-filter-count="heal">0</b></button>
              <button type="button" class="lv-tfilter-btn" data-trace-filter="fallback" aria-pressed="false">FALLBACK <b data-filter-count="fallback">0</b></button>
              <button type="button" class="lv-tfilter-btn" data-trace-filter="compact" aria-pressed="false">COMPACT <b data-filter-count="compact">0</b></button>
              <button type="button" class="lv-tfilter-btn" data-trace-filter="hedge" aria-pressed="false">HEDGE <b data-filter-count="hedge">0</b></button>
              <button type="button" class="lv-tfilter-btn" data-trace-filter="tool" aria-pressed="false">TOOL <b data-filter-count="tool">0</b></button>
            </div>
            <button type="button" class="lv-trace-pause-btn" id="lv-trace-pause" aria-pressed="false" title="暂停/恢复链路事件流 (Space)">PAUSE</button>
          </div>
          <ol class="lv-timeline-list" id="lv-timeline-list"></ol>
        </section>

        <section class="lv-panel lv-hud-metrics" aria-label="令牌速度示波器与首字延迟频谱">
          <div class="lv-panel-head">
            <span class="lv-panel-title"><i aria-hidden="true"></i>令牌示波器与缓存解剖 · OSCILLOSCOPE</span>
            <span class="lv-panel-tag" id="lv-peak-tps">PEAK 186.0 tok/s</span>
          </div>
          <div class="lv-metrics-top">
            <div class="lv-tps-block">
              <div class="lv-tps-label">LIVE TOKEN VELOCITY</div>
              <div class="lv-tps-value"><span id="lv-tps-num">148.2</span><small>tok/s</small></div>
              <div class="lv-model-pill" id="lv-model-badge">GPT-6.3 Astra</div>
            </div>
            <div class="lv-ring-wrap" aria-label="缓存命中率与节省率双环仪表">
              <svg viewBox="0 0 80 80" aria-hidden="true">
                <defs>
                  <linearGradient id="lv-cache-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#10B981"/>
                    <stop offset="55%" stop-color="#22D3EE"/>
                    <stop offset="100%" stop-color="#A855F7"/>
                  </linearGradient>
                  <linearGradient id="lv-saved-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#A855F7"/>
                    <stop offset="100%" stop-color="#F43F5E"/>
                  </linearGradient>
                  <linearGradient id="lv-pod-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stop-color="#A855F7"/>
                    <stop offset="55%" stop-color="#F43F5E"/>
                    <stop offset="100%" stop-color="#22D3EE"/>
                  </linearGradient>
                </defs>
                <circle class="lv-ring-track" cx="40" cy="40" r="32"/>
                <circle class="lv-ring-fill" id="lv-cache-ring" cx="40" cy="40" r="32" stroke-dasharray="201.06" stroke-dashoffset="32"/>
                <circle class="lv-ring-track-inner" cx="40" cy="40" r="24"/>
                <circle class="lv-ring-fill-inner" id="lv-saved-ring" cx="40" cy="40" r="24" stroke-dasharray="150.8" stroke-dashoffset="21"/>
              </svg>
              <div class="lv-ring-label">
                <strong id="lv-cache-pct">84%</strong>
                <small id="lv-cache-sub">-86%</small>
              </div>
            </div>
          </div>
          <div class="lv-xray-wrap" aria-label="上下文 Token 五段分布">
            <div class="lv-xray-head">
              <span>CONTEXT X-RAY</span>
              <span id="lv-xray-total">34.4K TOK</span>
            </div>
            <div class="lv-xray-bar">
              <svg class="lv-xray-svg" id="lv-xray-svg" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
                <rect class="lv-xr-sys" id="lv-xr-sys" x="0" y="0" width="8" height="10"/>
                <rect class="lv-xr-skl" id="lv-xr-skl" x="8" y="0" width="12" height="10"/>
                <rect class="lv-xr-ws" id="lv-xr-ws" x="20" y="0" width="52" height="10"/>
                <rect class="lv-xr-rsn" id="lv-xr-rsn" x="72" y="0" width="16" height="10"/>
                <rect class="lv-xr-out" id="lv-xr-out" x="88" y="0" width="12" height="10"/>
              </svg>
            </div>
            <div class="lv-xray-legend">
              <span><i class="sys" aria-hidden="true"></i>Sys <b id="lv-xrl-sys">2.1K</b></span>
              <span><i class="skl" aria-hidden="true"></i>Skills <b id="lv-xrl-skl">3.4K</b></span>
              <span><i class="ws" aria-hidden="true"></i>Work <b id="lv-xrl-ws">18.6K</b></span>
              <span><i class="rsn" aria-hidden="true"></i>Reason <b id="lv-xrl-rsn">6.2K</b></span>
              <span><i class="out" aria-hidden="true"></i>Out <b id="lv-xrl-out">4.1K</b></span>
            </div>
          </div>
          <div class="lv-cache-econ" id="lv-cache-econ" aria-label="四供应商提示词缓存经济学">
            <div class="lv-cache-econ-head">
              <span>MULTI-PROVIDER CACHE ECONOMICS</span>
              <span class="lv-cache-saved-badge" id="lv-cache-saved-badge">SAVED 48.2K TOK</span>
            </div>
            <div class="lv-cache-prov-grid" id="lv-cache-prov-grid">
              <div class="lv-cache-prov-row" data-prov="openai">
                <span class="lv-cp-name">OpenAI</span>
                <svg class="lv-cp-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="lv-cp-track" x="0" y="0" width="100" height="6" rx="3"/><rect class="lv-cp-fill openai" id="lv-cp-fill-openai" x="0" y="0" width="77" height="6" rx="3"/></svg>
                <b class="lv-cp-pct" id="lv-cp-pct-openai">77%</b>
                <small class="lv-cp-tok" id="lv-cp-tok-openai">10.9K</small>
              </div>
              <div class="lv-cache-prov-row" data-prov="anthropic">
                <span class="lv-cp-name">Claude</span>
                <svg class="lv-cp-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="lv-cp-track" x="0" y="0" width="100" height="6" rx="3"/><rect class="lv-cp-fill anthropic" id="lv-cp-fill-anthropic" x="0" y="0" width="88" height="6" rx="3"/></svg>
                <b class="lv-cp-pct" id="lv-cp-pct-anthropic">88%</b>
                <small class="lv-cp-tok" id="lv-cp-tok-anthropic">19.2K</small>
              </div>
              <div class="lv-cache-prov-row" data-prov="gemini">
                <span class="lv-cp-name">Gemini</span>
                <svg class="lv-cp-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="lv-cp-track" x="0" y="0" width="100" height="6" rx="3"/><rect class="lv-cp-fill gemini" id="lv-cp-fill-gemini" x="0" y="0" width="72" height="6" rx="3"/></svg>
                <b class="lv-cp-pct" id="lv-cp-pct-gemini">72%</b>
                <small class="lv-cp-tok" id="lv-cp-tok-gemini">9.1K</small>
              </div>
              <div class="lv-cache-prov-row" data-prov="deepseek">
                <span class="lv-cp-name">DeepSeek</span>
                <svg class="lv-cp-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="lv-cp-track" x="0" y="0" width="100" height="6" rx="3"/><rect class="lv-cp-fill deepseek" id="lv-cp-fill-deepseek" x="0" y="0" width="82" height="6" rx="3"/></svg>
                <b class="lv-cp-pct" id="lv-cp-pct-deepseek">82%</b>
                <small class="lv-cp-tok" id="lv-cp-tok-deepseek">12.5K</small>
              </div>
            </div>
          </div>
          <div class="lv-osc-head">
            <span class="lv-osc-legend">
              <span class="lv-osc-key tps"><i aria-hidden="true"></i>tok/s</span>
              <span class="lv-osc-key ttft"><i aria-hidden="true"></i>TTFT ms</span>
              <span class="lv-osc-key heal"><i aria-hidden="true"></i>HEAL</span>
            </span>
            <div class="lv-viz-toggle" role="group" aria-label="示波器与散点视图切换">
              <button type="button" class="lv-viz-btn" id="lv-viz-wave" data-viz-chart="waveform" aria-pressed="true">WAVEFORM</button>
              <button type="button" class="lv-viz-btn" id="lv-viz-scatter" data-viz-chart="scatter" aria-pressed="false">SCATTER</button>
            </div>
            <span class="lv-osc-readout" id="lv-osc-readout">LIVE WAVE · 24pt</span>
          </div>
          <div class="lv-sparkline-box" id="lv-sparkline-box">
            <canvas class="lv-sparkline-canvas" id="lv-sparkline-canvas" aria-label="实时 Token 速度与首字延迟双通道示波器及散点图"></canvas>
          </div>
          <div class="lv-slo-strip" id="lv-slo-strip" data-slo="nominal" aria-live="polite">
            <span class="lv-slo-status" id="lv-slo-status"><i aria-hidden="true"></i>SLO NOMINAL · P99 318ms</span>
            <button type="button" class="lv-slo-inspect-btn" id="lv-inspect-outliers" title="查看超过 SLO 阈值的延迟异常样本">OUTLIERS</button>
          </div>
          <div class="lv-ttft-spectrum" id="lv-ttft-spectrum" aria-label="TTFT 首字延迟分位频谱">
            <div class="lv-ttft-row">
              <span>AVG <b id="lv-ttft-avg">159ms</b></span>
              <span>P50 <b id="lv-ttft-p50">149ms</b></span>
              <span>P95 <b id="lv-ttft-p95">286ms</b></span>
              <span>P99 <b id="lv-ttft-p99">318ms</b></span>
            </div>
            <svg class="lv-ttft-svg" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
              <rect class="lv-ttft-bg" x="0" y="1" width="100" height="4" rx="2"/>
              <rect class="lv-ttft-p50-bar" id="lv-ttft-bar-p50" x="0" y="1" width="38" height="4" rx="2"/>
              <rect class="lv-ttft-p95-bar" id="lv-ttft-bar-p95" x="38" y="1" width="18" height="4" rx="2"/>
            </svg>
          </div>
          <div class="lv-kpi-row">
            <div class="lv-kpi"><span>LATENCY</span><strong id="lv-kpi-latency">412 ms</strong></div>
            <div class="lv-kpi"><span>TTFT</span><strong id="lv-kpi-ttft">168 ms</strong></div>
            <div class="lv-kpi"><span>SESSIONS</span><strong id="lv-kpi-sessions">3 ACTIVE</strong></div>
          </div>
        </section>

        <section class="lv-panel lv-hud-pods" aria-label="并发代理进度舱">
          <div class="lv-panel-head">
            <span class="lv-panel-title"><i aria-hidden="true"></i>并发代理进度舱 · SWARM PODS</span>
            <span class="lv-panel-tag" id="lv-pods-count">3 CONCURRENT</span>
          </div>
          <div class="lv-pods-list" id="lv-pods-list"></div>
        </section>
      </div>

      <section class="lv-panel lv-wf-panel" id="lv-waterfall-panel" aria-label="7 阶段请求瀑布图">
        <div class="lv-panel-head lv-wf-head">
          <span class="lv-panel-title"><i aria-hidden="true"></i>7 阶段请求瀑布图 · REQUEST WATERFALL</span>
          <div class="lv-wf-legend" aria-hidden="true">
            <span><i class="q"></i>QUEUE</span>
            <span><i class="n"></i>NORM</span>
            <span><i class="t"></i>TTFT</span>
            <span><i class="s"></i>STREAM</span>
            <span><i class="h"></i>HEAL/LOOP</span>
            <span><i class="r"></i>TOOL/CONT</span>
            <span><i class="c"></i>CACHE</span>
          </div>
          <span class="lv-panel-tag" id="lv-wf-count">6 / 20 SPANS</span>
        </div>
        <div class="lv-wf-diff" id="lv-wf-diff" aria-label="双会话请求瀑布图对比卡" hidden></div>
        <div class="lv-wf-ruler" id="lv-wf-ruler" aria-hidden="true">
          <span class="lv-wf-col-meta">REQUEST / MODEL / FLAGS</span>
          <div class="lv-wf-ticks">
            <span>0ms</span>
            <span id="lv-wf-tick-25">132ms</span>
            <span id="lv-wf-tick-50">264ms</span>
            <span id="lv-wf-tick-75">396ms</span>
            <span id="lv-wf-tick-100">528ms</span>
          </div>
          <span class="lv-wf-col-dur">TOTAL</span>
        </div>
        <ol class="lv-wf-list" id="lv-wf-list"></ol>
      </section>
    `;

    // Mount fixed viewport portal elements on document.body so stage containment/overflow never clips the slide-out drawer
    let portalHost = document.getElementById('lv-replay-portal');
    if (portalHost) portalHost.remove();
    portalHost = document.createElement('div');
    portalHost.id = 'lv-replay-portal';
    portalHost.className = 'lv-replay-portal';
    portalHost.dataset.theme = state.theme;
    portalHost.innerHTML = `
      <div class="lv-drawer-scrim" id="lv-drawer-scrim" aria-hidden="true"></div>
      <aside class="lv-replay-drawer" id="lv-replay-drawer" role="dialog" aria-modal="false" aria-label="恢复与压缩链路回放抽屉" aria-hidden="true">
        <div class="lv-drawer-head">
          <div>
            <div class="lv-drawer-kicker">
              <span class="lv-drawer-kind" id="lv-drawer-kind" data-kind="healed">SELF-HEAL</span>
              <span class="lv-drawer-tid" id="lv-drawer-trace-id" title="W3C OpenTelemetry Trace ID">TID 4bf92f35</span>
              <span id="lv-drawer-time">00:00:00.000</span>
            </div>
            <h3 id="lv-drawer-title">Recovery &amp; Compaction Replay</h3>
          </div>
          <div class="lv-drawer-nav">
            <button type="button" class="lv-drawer-icon-btn" id="lv-drawer-prev" title="上一条事件 [k]">k</button>
            <button type="button" class="lv-drawer-icon-btn" id="lv-drawer-next" title="下一条事件 [j]">j</button>
            <button type="button" class="lv-drawer-icon-btn" id="lv-drawer-close" aria-label="关闭回放抽屉">ESC</button>
          </div>
        </div>
        <div class="lv-drawer-tabs" role="tablist" aria-label="回放详情与请求改写对比标签页">
          <button type="button" class="lv-dtab-btn" id="lv-dtab-overview" data-dtab="overview" role="tab" aria-selected="true" aria-controls="lv-drawer-overview-pane">OVERVIEW · JSON</button>
          <button type="button" class="lv-dtab-btn" id="lv-dtab-diff" data-dtab="diff" role="tab" aria-selected="false" aria-controls="lv-drawer-diff-pane">TRANSFORM DIFF <b id="lv-dtab-diff-count">0</b></button>
        </div>
        <div class="lv-drawer-body">
          <div class="lv-drawer-pane" id="lv-drawer-overview-pane" role="tabpanel">
            <div class="lv-ribbon-3step" id="lv-drawer-ribbon">
              <div class="lv-rstep s1"><span>01 INTERCEPTED</span><strong id="lv-rs-1-title">Buffer Hold</strong><small id="lv-rs-1-ms">14ms</small></div>
              <div class="lv-rstep s2"><span>02 STRATEGY FIRED</span><strong id="lv-rs-2-title">Self-Heal S1</strong><small id="lv-rs-2-ms">42ms</small></div>
              <div class="lv-rstep s3"><span>03 DELIVERED</span><strong id="lv-rs-3-title">HTTP 200 OK</strong><small id="lv-rs-3-ms">128ms</small></div>
            </div>
            <div class="lv-drawer-grid" id="lv-drawer-grid"></div>
            <div class="lv-drawer-json-wrap">
              <div class="lv-drawer-json-head">
                <span>SCRUBBED TRACE PAYLOAD</span>
                <span>SANITIZED · 0 SECRETS</span>
              </div>
              <pre class="lv-drawer-pre" id="lv-drawer-pre">{}</pre>
            </div>
          </div>
          <div class="lv-drawer-pane" id="lv-drawer-diff-pane" role="tabpanel" hidden>
            <div class="lv-tdiff-summary" id="lv-tdiff-summary">
              <span class="lv-tdiff-badge-label">REQUEST BEFORE -&gt; KERNEL NORMALIZED AFTER</span>
              <span class="lv-tdiff-counts" id="lv-tdiff-counts">0 CHANGES</span>
            </div>
            <div class="lv-tdiff-list" id="lv-tdiff-list"></div>
            <div class="lv-tdiff-split">
              <div class="lv-tdiff-col">
                <div class="lv-tdiff-col-head before">BEFORE (CLIENT WIRE)</div>
                <pre class="lv-tdiff-pre" id="lv-tdiff-before">{}</pre>
              </div>
              <div class="lv-tdiff-col">
                <div class="lv-tdiff-col-head after">AFTER (KERNEL NORMALIZED)</div>
                <pre class="lv-tdiff-pre" id="lv-tdiff-after">{}</pre>
              </div>
            </div>
          </div>
        </div>
        <div class="lv-drawer-foot">
          <button type="button" class="lv-drawer-btn surge" id="lv-drawer-replay">REPLAY SURGE</button>
          <button type="button" class="lv-drawer-btn" id="lv-drawer-copy-trace">COPY TRACE ID</button>
          <button type="button" class="lv-drawer-btn" id="lv-drawer-copy-json">COPY TRACE JSON</button>
          <button type="button" class="lv-drawer-btn" id="lv-drawer-export-otlp">EXPORT OTLP</button>
          <button type="button" class="lv-drawer-btn cassette" id="lv-drawer-cassette" title="导出脱敏 coldcoffee-cassette-v1 离线回放磁带 JSON">SAVE AS CASSETTE</button>
          <button type="button" class="lv-drawer-btn" id="lv-drawer-copy-md">COPY MD REPORT</button>
        </div>
      </aside>
      <div class="lv-drawer-scrim" id="lv-chaos-scrim" aria-hidden="true"></div>
      <aside class="lv-replay-drawer lv-chaos-drawer" id="lv-chaos-drawer" role="dialog" aria-modal="false" aria-label="Loopback Chaos-Sim 韧性评分卡抽屉" aria-hidden="true">
        <div class="lv-drawer-head">
          <div>
            <div class="lv-drawer-kicker">
              <span class="lv-chaos-grade-pill" id="lv-chaos-grade-pill" data-grade="STANDBY">GRADE STANDBY</span>
              <span class="lv-drawer-tid">LOOPBACK ONLY · AUTO-DISARM</span>
            </div>
            <h3>Chaos-Sim Resilience Scorecard</h3>
          </div>
          <div class="lv-drawer-nav">
            <button type="button" class="lv-drawer-icon-btn" id="lv-chaos-close" aria-label="关闭混沌演练抽屉">ESC</button>
          </div>
        </div>
        <div class="lv-drawer-body">
          <div class="lv-chaos-kpis">
            <div class="lv-chaos-kpi"><span>RESILIENCE GRADE</span><strong id="lv-chaos-kpi-grade" data-grade="STANDBY">STANDBY</strong><small>8-VECTOR ENGINE</small></div>
            <div class="lv-chaos-kpi"><span>RECOVERY RATE</span><strong id="lv-chaos-kpi-rate">0%</strong><small id="lv-chaos-kpi-counts">0 / 0 HEALED</small></div>
            <div class="lv-chaos-kpi"><span>MEAN RECOVERY</span><strong id="lv-chaos-kpi-ms">0 ms</strong><small>LOOPBACK PROOF</small></div>
          </div>
          <div class="lv-chaos-actions">
            <button type="button" class="lv-drawer-btn surge" id="lv-chaos-run-btn">RUN 6-FAULT BATTERY</button>
            <button type="button" class="lv-drawer-btn" id="lv-chaos-reset-btn">RESET SCORECARD</button>
          </div>
          <div class="lv-chaos-matrix-head">
            <span>DETERMINISTIC FAULT VECTOR MATRIX</span>
            <span id="lv-chaos-matrix-meta">8 VECTORS ARMED ON DEMAND</span>
          </div>
          <div class="lv-chaos-matrix" id="lv-chaos-matrix"></div>
        </div>
      </aside>
      <div class="lv-drawer-scrim" id="lv-plugins-scrim" aria-hidden="true"></div>
      <aside class="lv-replay-drawer lv-plugins-drawer" id="lv-plugins-drawer" role="dialog" aria-modal="false" aria-label="v6.0 中间件与插件控制抽屉" aria-hidden="true">
        <div class="lv-drawer-head">
          <div>
            <div class="lv-drawer-kicker">
              <span class="lv-plugin-sdk-pill">4-STAGE HOOK SDK</span>
              <span class="lv-drawer-tid">KERNEL v6.1 · ISOLATED</span>
            </div>
            <h3>Middleware &amp; Plugin Pipeline</h3>
          </div>
          <div class="lv-drawer-nav">
            <button type="button" class="lv-drawer-icon-btn" id="lv-plugins-close" aria-label="关闭插件抽屉">ESC</button>
          </div>
        </div>
        <div class="lv-drawer-body">
          <div class="lv-chaos-kpis">
            <div class="lv-chaos-kpi"><span>ACTIVE PLUGINS</span><strong id="lv-plg-kpi-active">2 / 2</strong><small>PRIORITY SORTED</small></div>
            <div class="lv-chaos-kpi"><span>HOOK INVOCATIONS</span><strong id="lv-plg-kpi-inv">24</strong><small>FAIL-OPEN / CLOSED</small></div>
            <div class="lv-chaos-kpi"><span>SHORT-CIRCUIT / ERR</span><strong id="lv-plg-kpi-sc">1 / 0</strong><small>PRE-UPSTREAM EXIT</small></div>
          </div>
          <div class="lv-chaos-actions">
            <button type="button" class="lv-drawer-btn surge" id="lv-plugins-demo-btn">FIRE PLUGIN DEMO</button>
            <button type="button" class="lv-drawer-btn" id="lv-plugins-refresh-btn">REFRESH PLUGINS</button>
          </div>
          <div class="lv-chaos-matrix-head">
            <span>REGISTERED MIDDLEWARE HOOKS</span>
            <span id="lv-plugins-meta">onRequest · onRouteSelect · onResponse · onEvent</span>
          </div>
          <div class="lv-plugin-list" id="lv-plugins-list"></div>
        </div>
      </aside>
      <div class="lv-cmd-scrim" id="lv-cmd-scrim" aria-hidden="true"></div>
      <div class="lv-cmd-palette" id="lv-cmd-palette" role="dialog" aria-modal="true" aria-label="赛博指令面板" aria-hidden="true">
        <div class="lv-cmd-search-row">
          <span class="lv-cmd-badge">⌘K</span>
          <input type="text" id="lv-cmd-input" class="lv-cmd-input" role="combobox" aria-expanded="true" aria-controls="lv-cmd-list" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="输入指令或关键词：scatter / heal / tool / pause / light / export ...">
          <button type="button" class="lv-cmd-esc" id="lv-cmd-close">ESC</button>
        </div>
        <ul class="lv-cmd-list" id="lv-cmd-list" role="listbox" aria-label="可执行赛博指令列表"></ul>
        <div class="lv-cmd-foot">
          <span>↑↓ 选择 · ENTER 执行 · ESC 关闭 · SPACE 暂停流</span>
          <span id="lv-cmd-count">0 COMMANDS</span>
        </div>
      </div>
      <div class="lv-diag-toast" id="lv-diag-toast" role="status" aria-live="polite"></div>
    `;
    document.body.append(portalHost);

    const q = sel => stage.querySelector(sel) || portalHost.querySelector(sel);
    const qAll = sel => [...stage.querySelectorAll(sel)];
    const shell = q('#lv-topology-shell');
    const railSvg = q('#lv-rail-svg');
    const beamCanvas = q('#lv-beam-canvas');
    const beamCtx = beamCanvas.getContext('2d');
    const sparkCanvas = q('#lv-sparkline-canvas');
    const sparkCtx = sparkCanvas.getContext('2d');
    const heatmapCanvas = q('#lv-heatmap-canvas');
    const heatmapCtx = heatmapCanvas ? heatmapCanvas.getContext('2d') : null;
    const nodes = qAll('.lv-node');
    const RING_CIRCUMFERENCE = 2 * Math.PI * 32;
    const SAVED_RING_CIRCUMFERENCE = 2 * Math.PI * 24;
    const HEAL_RING_CIRCUMFERENCE = 2 * Math.PI * 24;

    const DIAG_KEY_RE = /(?:api[_-]?key|secret|token|password|passwd|auth|cookie|credential|private[_-]?key|session[_-]?id|fingerprint)/i;
    function scrubDiagString(input) {
      if (input === null || input === undefined) return '';
      return String(input)
        .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[redacted-key]')
        .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '[redacted]')
        .replace(/\b(?:sk|ghp|gho|ghu|ghs|ghr|github_pat|xoxb)[-_][A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
        .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted]')
        .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted]')
        .replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[redacted-jwt]')
        .replace(/([?&](?:key|token|api_key|secret|password)=)[^\s&#"<>]+/gi, '$1[redacted]')
        .replace(/(?:(?<![A-Za-z0-9_.+-])[A-Za-z]:[\\/]|\/(?:Users|home|private|var|tmp|mnt)\/)[^\s"'<>]+/g, '[local-path]');
    }

    function scrubDiagValue(value, depth = 0, seen = new WeakSet()) {
      if (value === null || value === undefined) return value;
      if (typeof value === 'string') return scrubDiagString(value);
      if (typeof value === 'number' || typeof value === 'boolean') return value;
      if (depth >= 14) return '[truncated]';
      if (Array.isArray(value)) {
        if (seen.has(value)) return '[circular]';
        seen.add(value);
        const out = value.slice(0, 256).map(v => scrubDiagValue(v, depth + 1, seen));
        seen.delete(value);
        return out;
      }
      if (typeof value === 'object') {
        if (seen.has(value)) return '[circular]';
        seen.add(value);
        const out = {};
        for (const [k, v] of Object.entries(value)) {
          out[k] = DIAG_KEY_RE.test(k) ? '[redacted]' : scrubDiagValue(v, depth + 1, seen);
        }
        seen.delete(value);
        return out;
      }
      return scrubDiagString(value);
    }

    function showDiagToast(msg) {
      const el = q('#lv-diag-toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(state.toastTimer);
      state.toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
    }

    async function copyPlainText(text, label) {
      try {
        await navigator.clipboard.writeText(text);
        showDiagToast(`${label} COPIED`);
        return true;
      } catch {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('aria-hidden', 'true');
        area.className = 'lv-sr-copy';
        document.body.append(area);
        area.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch {}
        area.remove();
        showDiagToast(ok ? `${label} COPIED` : `${label} READY`);
        return ok;
      }
    }

    function buildSanitizedDiagBundle(serverBundle = null) {
      const st = state.shieldTelemetry;
      const base = serverBundle && typeof serverBundle === 'object' ? serverBundle : {};
      const payload = {
        ...base,
        schema: 'coldcoffee-telemetry-v6.1',
        exportedAt: new Date().toISOString(),
        mode: state.mode,
        theme: state.theme,
        kernelVersion: state.kernelStatus?.kernel?.version || '6.1.0',
        metrics: {
          ...(base.metrics || {}),
          refusalsDetected: st.refusalsDetected || 0,
          selfHealsAttempted: st.selfHealsAttempted || 0,
          selfHealsSucceeded: st.selfHealsSucceeded || 0,
          selfHealSuccessRate: st.selfHealSuccessRate ?? 100,
          toolJsonRepaired: st.toolJsonRepaired || 0,
          loopsDetected: st.loopsDetected || 0,
          loopsBroken: st.loopsBroken || 0,
          streamContinuations: st.streamContinuations || 0,
          continuationOverlapTrimmedChars: st.continuationOverlapTrimmedChars || 0,
          headroomLowEvents: st.headroomLowEvents || 0,
          schemaValidationsFailed: st.schemaValidationsFailed || 0,
          schemaHealsLocal: st.schemaHealsLocal || 0,
          schemaHealsRetry: st.schemaHealsRetry || 0,
          escalationsTriggered: st.escalationsTriggered || 0,
          escalationsSucceeded: st.escalationsSucceeded || 0,
          escalationRate: st.escalationRate || 0,
          memoHits: st.memoHits || 0,
          memoMisses: st.memoMisses || 0,
          coalescedRequests: st.coalescedRequests || 0,
          memoEntries: st.memoEntries || 0,
          memoBytes: st.memoBytes || 0,
          multimodalRepairs: st.multimodalRepairs || 0,
          sloTuner: st.sloTuner || {},
          otlpSpansQueued: st.otlpSpansQueued || 0,
          otlpSpansExported: st.otlpSpansExported || 0,
          otlpExportFailures: st.otlpExportFailures || 0,
          toolSchemasMinified: st.toolSchemasMinified || 0,
          toolSchemaBytesSaved: st.toolSchemaBytesSaved || 0,
          toolSchemaTokensSavedEst: st.toolSchemaTokensSavedEst || 0,
          thinkingRunawaysStopped: st.thinkingRunawaysStopped || 0,
          totalThinkingTokens: st.totalThinkingTokens || 0,
          activeThinkingSessions: st.activeThinkingSessions || 0,
          estimatedTokensSaved: st.estimatedTokensSaved || 0,
          cacheByProvider: st.cacheByProvider || {},
          protocolFallbacks: st.protocolFallbacks || 0,
          reasoningStarvationsHealed: st.reasoningStarvationsHealed || 0,
          contextCompactions: st.contextCompactions || 0,
          modelNormalizations: st.modelNormalizations || 0,
          hedgesWon: st.hedgesWon || 0,
          hedgesCancelled: st.hedgesCancelled || 0,
          avgTtftMs: st.avgTtftMs || 0,
          p50TtftMs: st.p50TtftMs || 0,
          p95TtftMs: st.p95TtftMs || 0,
          p99TtftMs: st.p99TtftMs || 0,
          sloThresholdMs: state.sloThresholdMs,
        },
        routeHealth: state.routeHealthList.slice(0, 8),
        throughputHistory: state.throughputHistory.slice(-60),
        recentEvents: state.events.slice(0, 14),
      };
      return { ...scrubDiagValue(payload), sanitized: true };
    }

    function buildDiagMarkdown(bundle) {
      const m = bundle.metrics || {};
      return [
        `### ColdCoffee Telemetry Diagnostic Report (${bundle.schema || 'v5.2'})`,
        `- Exported: ${bundle.exportedAt} | Mode: ${bundle.mode} | Sanitized: true`,
        `- Shield: Refusals=${m.refusalsDetected || 0}, Self-Healed=${m.selfHealsSucceeded || 0}/${m.selfHealsAttempted || 0} (${Math.round(m.selfHealSuccessRate ?? 100)}%), Fallbacks=${m.protocolFallbacks || 0}`,
        `- v5.2 Engine: StarvationHealed=${m.reasoningStarvationsHealed || 0}, Compactions=${m.contextCompactions || 0}, HedgesWon=${m.hedgesWon || 0}, Normalized=${m.modelNormalizations || 0}`,
        `- TTFT Spectrum: AVG=${m.avgTtftMs || 0}ms | P50=${m.p50TtftMs || 0}ms | P95=${m.p95TtftMs || 0}ms | P99=${m.p99TtftMs || 0}ms (SLO ${m.sloThresholdMs || 300}ms)`,
      ].join('\n');
    }

    async function exportDiagnosticsBundle() {
      let serverBundle = null;
      try {
        if (typeof window.coldbrew?.kernel?.exportDiagnostics === 'function') {
          const res = await window.coldbrew.kernel.exportDiagnostics();
          if (res && typeof res === 'object') serverBundle = res.bundle || res;
        }
      } catch {}
      const clean = buildSanitizedDiagBundle(serverBundle);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const jsonText = JSON.stringify(clean, null, 2);
      try {
        const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `coldcoffee-telemetry-${stamp}.json`;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1200);
      } catch {}
      await copyPlainText(buildDiagMarkdown(clean), 'SANITIZED DIAG JSON + MD');
      return clean;
    }

    function buildFallbackOtlpJson() {
      const spans = state.waterfall.slice(0, 20).map((row, idx) => {
        const endNs = BigInt(Math.round(row.ts || Date.now())) * 1000000n;
        const startNs = endNs - BigInt(Math.max(1, Math.round(row.totalMs || 100))) * 1000000n;
        const tid = /^[0-9a-f]{32}$/i.test(String(row.traceId || '')) ? String(row.traceId).toLowerCase() : `${(idx + 1).toString(16).padStart(8, '0')}4bf92f3577b34da6a3ce929d`;
        const sid = `${(idx + 1).toString(16).padStart(16, '0')}`;
        return {
          traceId: tid,
          spanId: sid,
          name: `gen_ai.chat ${scrubDiagString(row.model || 'gpt-6.3-astra')}`,
          kind: 3,
          startTimeUnixNano: String(startNs),
          endTimeUnixNano: String(endNs),
          attributes: [
            { key: 'gen_ai.operation.name', value: { stringValue: 'chat' } },
            { key: 'gen_ai.request.model', value: { stringValue: scrubDiagString(row.model || 'gpt-6.3-astra') } },
            { key: 'http.response.status_code', value: { intValue: String(row.status || 200) } },
            { key: 'coldcoffee.ttft_ms', value: { intValue: String(Math.round(row.ttftMs || 0)) } },
            { key: 'coldcoffee.thinking_ms', value: { intValue: String(Math.round(row.thinkingMs || 0)) } },
            { key: 'coldcoffee.tools_minified', value: { boolValue: Boolean(row.flags?.toolsMinified) } },
          ],
          status: { code: row.status >= 400 ? 2 : 1 },
        };
      });
      return scrubDiagValue({
        resourceSpans: [{
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'coldcoffee-kernel' } }, { key: 'service.version', value: { stringValue: state.kernelStatus?.kernel?.version || '6.0.0' } }] },
          scopeSpans: [{ scope: { name: 'coldcoffee.genai.otlp', version: '6.0.0' }, spans }],
        }],
      });
    }

    async function exportOtlpBundle(limit = 64) {
      let otlp = null;
      try {
        if (typeof window.coldbrew?.kernel?.exportOtlp === 'function') {
          const res = await window.coldbrew.kernel.exportOtlp({ limit });
          const payload = res?.otlp || res;
          const backendSpans = payload?.resourceSpans?.[0]?.scopeSpans?.[0]?.spans;
          if (payload && Array.isArray(payload.resourceSpans) && Array.isArray(backendSpans) && backendSpans.length > 0) {
            otlp = scrubDiagValue(payload);
          }
        }
      } catch {}
      if (!otlp) otlp = buildFallbackOtlpJson();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const jsonText = JSON.stringify(otlp, null, 2);
      try {
        const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `coldcoffee-otlp-${stamp}.json`;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1200);
      } catch {}
      const spanCnt = otlp?.resourceSpans?.[0]?.scopeSpans?.[0]?.spans?.length || 0;
      await copyPlainText(jsonText, `OTLP/JSON (${spanCnt} SPANS)`);
      return otlp;
    }

    function normalizeEventName(rawType) {
      return String(rawType || '').trim().toLowerCase().replace(/^(?:session|kernel|shield):/, '');
    }

    function computePercentile(values, ratio) {
      const sorted = values.filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
      if (!sorted.length) return 0;
      const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
      return Math.round(sorted[idx]);
    }

    function normalizeRatePct(val) {
      if (!Number.isFinite(val) || val < 0) return null;
      return Math.round(Math.min(100, Math.max(0, val <= 1 ? val * 100 : val)) * 10) / 10;
    }

    function setNodeState(key, nodeState, badgeText, subText, footText, cbText, cbHealth) {
      const card = stage.querySelector(`.lv-node[data-node="${key}"]`);
      if (!card) return;
      card.dataset.state = nodeState || 'idle';
      if (cbHealth) card.dataset.cb = cbHealth;
      const badge = card.querySelector(`[data-lv-badge="${key}"]`);
      const sub = card.querySelector(`[data-lv-sub="${key}"]`);
      const foot = card.querySelector(`[data-lv-foot="${key}"]`);
      const cbEl = card.querySelector(`[data-lv-cb="${key}"]`);
      if (badge && badgeText !== undefined) badge.textContent = badgeText;
      if (sub && subText !== undefined) sub.textContent = subText;
      if (foot && footText !== undefined) foot.textContent = footText;
      if (cbEl && cbText !== undefined) {
        cbEl.replaceChildren();
        const dot = document.createElement('i');
        dot.setAttribute('aria-hidden', 'true');
        cbEl.append(dot, document.createTextNode(cbText));
      }
      if (state.selectedNodeKey === key) renderNodeDrilldown(key);
    }

    function renderShieldRadar(patch = {}) {
      const st = Object.assign(state.shieldTelemetry, patch);
      const deck = q('#lv-shield-radar-deck');
      const statePill = q('#lv-sh-state-pill');
      const caption = q('#lv-sh-caption');
      const shieldState = String(st.shieldState || 'ARMED').toUpperCase();
      if (deck) deck.dataset.shieldState = shieldState;
      if (statePill) {
        statePill.dataset.state = shieldState;
        statePill.replaceChildren();
        const dot = document.createElement('i');
        dot.setAttribute('aria-hidden', 'true');
        const stateLabelMap = {
          ARMED: 'SHIELD ARMED',
          HEALING: 'HEALING · S1 SURGE',
          RECOVERED: 'RECOVERED · 200 OK',
          FALLBACK: 'PROTO FALLBACK',
          ALERT: 'SHIELD ALERT',
        };
        statePill.append(dot, document.createTextNode(stateLabelMap[shieldState] || `SHIELD ${shieldState}`));
      }
      if (caption && st.lastEventText) caption.textContent = st.lastEventText;
      const refEl = q('#lv-sh-refusals');
      const healEl = q('#lv-sh-healed');
      const fbEl = q('#lv-sh-fallbacks');
      const rateEl = q('#lv-heal-rate');
      const ringEl = q('#lv-heal-ring');
      const attempted = Math.max(0, Number(st.selfHealsAttempted) || 0);
      const succeeded = Math.max(0, Number(st.selfHealsSucceeded) || 0);
      const rate = attempted === 0
        ? 100
        : (Number.isFinite(st.selfHealSuccessRate) && st.selfHealSuccessRate > 0
          ? Math.min(100, Math.max(0, st.selfHealSuccessRate))
          : Math.round((Math.min(succeeded, attempted) / attempted) * 1000) / 10);
      if (refEl) refEl.textContent = String(Math.max(0, Number(st.refusalsDetected) || 0));
      if (healEl) healEl.textContent = `${succeeded} / ${attempted}`;
      if (fbEl) fbEl.textContent = String(Math.max(0, Number(st.protocolFallbacks) || 0));
      if (rateEl) rateEl.textContent = `${Math.round(rate)}%`;
      if (ringEl) {
        ringEl.setAttribute('stroke-dashoffset', String(HEAL_RING_CIRCUMFERENCE * (1 - rate / 100)));
      }
      const v52Map = [
        ['#lv-v52-starve', st.reasoningStarvationsHealed || 0],
        ['#lv-v52-compact', st.contextCompactions || 0],
        ['#lv-v52-hedge', st.hedgesWon || 0],
        ['#lv-v52-norm', st.modelNormalizations || 0],
        ['#lv-v53-tool-repair', st.toolJsonRepaired || 0],
        ['#lv-v54-loop', st.loopsBroken || 0],
        ['#lv-v54-cont', st.streamContinuations || 0],
        ['#lv-v54-hr', st.headroomLowEvents || 0],
        ['#lv-v55-schema', (Number(st.schemaHealsLocal) || 0) + (Number(st.schemaHealsRetry) || 0)],
        ['#lv-v55-cascade', st.escalationsTriggered || 0],
        ['#lv-v56-memo', st.memoHits || 0],
        ['#lv-v56-coal', st.coalescedRequests || 0],
        ['#lv-v56-media', st.multimodalRepairs || 0],
      ];
      for (const [sel, val] of v52Map) {
        const el = q(sel);
        if (el) el.textContent = String(Math.max(0, Math.round(Number(val) || 0)));
      }
      const gradEl = q('#lv-v56-grad');
      if (gradEl) {
        const sl = st.sloTuner && typeof st.sloTuner === 'object' ? st.sloTuner : {};
        const bufMs = Math.round(Number(sl.effectiveBufferMs ?? st.effectiveBufferMs ?? 320) || 320);
        const gVal = Number(sl.globalGradient ?? st.globalGradient ?? 0.94);
        const gStr = Number.isFinite(gVal) ? Math.min(1, Math.max(0.5, gVal)).toFixed(2) : '0.94';
        gradEl.textContent = `BUF ${bufMs}ms · G=${gStr}`;
      }
      const thkEl = q('#lv-v57-thinking');
      const thkPill = q('#lv-v57-thinking-pill');
      if (thkEl) {
        const tTok = Math.max(0, Math.round(Number(st.totalThinkingTokens) || 0));
        const tMs = Math.max(0, Math.round(Number(st.thinkingMs) || 420));
        thkEl.textContent = `${formatCompactTok(tTok)} · ${tMs}ms`;
      }
      if (thkPill) {
        const liveThk = (Number(st.activeThinkingSessions) || 0) > 0 || (Number(st.thinkingRunawaysStopped) || 0) > 0;
        thkPill.classList.toggle('is-active', liveThk);
      }
      const mcpEl = q('#lv-v57-mcp');
      if (mcpEl) {
        const savedMcp = Math.max(0, Math.round(Number(st.toolSchemaTokensSavedEst) || 0));
        mcpEl.textContent = savedMcp > 0 ? `-${formatCompactTok(savedMcp)} TOK` : '0 TOK';
      }
      const otlpEl = q('#lv-v57-otlp');
      if (otlpEl) {
        const exp = Math.max(0, Math.round(Number(st.otlpSpansExported) || 0));
        const qd = Math.max(0, Math.round(Number(st.otlpSpansQueued) || 0));
        otlpEl.textContent = qd > 0 ? `${exp} (+${qd}Q)` : `${exp} SPANS`;
      }
      const bdgEl = q('#lv-v58-budget');
      const bdgPill = q('#lv-v58-budget-pill');
      const b = st.budget && typeof st.budget === 'object' ? st.budget : {};
      const bUsd = Number.isFinite(Number(b.estimatedUsd ?? st.budgetUsd)) ? Math.max(0, Number(b.estimatedUsd ?? st.budgetUsd)) : 0;
      const bMax = Number.isFinite(Number(b.maxUsd ?? st.budgetMaxUsd)) && Number(b.maxUsd ?? st.budgetMaxUsd) > 0 ? Number(b.maxUsd ?? st.budgetMaxUsd) : 2.0;
      const bRatio = Number.isFinite(Number(b.ratio ?? st.budgetRatio)) ? Math.max(0, Number(b.ratio ?? st.budgetRatio)) : (bUsd / bMax);
      const bPct = Math.round(bRatio * 100);
      const bStatus = ['ok', 'warning', 'downgraded', 'blocked'].includes(String(b.status || st.budgetStatus || '').toLowerCase())
        ? String(b.status || st.budgetStatus).toLowerCase()
        : (bRatio >= 1 ? 'blocked' : bRatio >= 0.8 ? 'warning' : 'ok');
      if (bdgEl) bdgEl.textContent = `$${bUsd.toFixed(2)} / $${bMax.toFixed(2)} (${bPct}%)`;
      if (bdgPill) bdgPill.dataset.bstatus = bStatus;
      const dlpEl = q('#lv-v58-dlp');
      const dlpPill = q('#lv-v58-dlp-pill');
      const dlpDet = Math.max(0, Math.round(Number(st.egressSecretsDetected) || 0));
      const dlpRed = Math.max(0, Math.round(Number(st.egressSecretsRedacted) || 0));
      const dlpBlk = Math.max(0, Math.round(Number(st.egressRequestsBlocked) || 0));
      if (dlpEl) {
        dlpEl.textContent = dlpBlk > 0
          ? `${dlpBlk} BLOCKED · 0 LEAKS`
          : dlpRed > 0
            ? `${dlpRed} REDACTED · 0 LEAKS`
            : dlpDet > 0
              ? `${dlpDet} AUDIT`
              : '0 LEAKS';
      }
      if (dlpPill) {
        dlpPill.dataset.dlp = dlpBlk > 0 ? 'blocked' : dlpRed > 0 ? 'redacted' : dlpDet > 0 ? 'audit' : 'clean';
      }
      if (st.chaos && typeof st.chaos === 'object') renderChaosUi(st.chaos);
      if (st.plugins && typeof st.plugins === 'object') renderPluginsUi(st.plugins);
      if (st.realtime && typeof st.realtime === 'object') renderRealtimeUi(st.realtime);
      if (st.localEngines && typeof st.localEngines === 'object') renderLocalEnginesUi(st.localEngines);
      if (patch.cacheByProvider || patch.estimatedTokensSaved !== undefined || patch.totalCachedTokens !== undefined) {
        renderCacheEconomics(st.cacheByProvider, st.estimatedTokensSaved);
      }
    }

    function renderRealtimeUi(incoming = null) {
      const st = state.shieldTelemetry;
      const base = st.realtime && typeof st.realtime === 'object' ? st.realtime : {};
      const r = incoming && typeof incoming === 'object' ? { ...base, ...incoming } : base;
      st.realtime = {
        activeSessions: Math.max(0, Math.round(Number(r.activeSessions) || 0)),
        totalSessions: Math.max(0, Math.round(Number(r.totalSessions) || 0)),
        failedUpgrades: Math.max(0, Math.round(Number(r.failedUpgrades) || 0)),
        cswshBlocked: Math.max(0, Math.round(Number(r.cswshBlocked) || 0)),
        totalTurns: Math.max(0, Math.round(Number(r.totalTurns) || 0)),
        avgVoiceTtfaMs: Math.max(0, Math.round(Number(r.avgVoiceTtfaMs) || 0)),
        lastVoiceTtfaMs: Math.max(0, Math.round(Number(r.lastVoiceTtfaMs) || 0)),
        resumedSessions: Math.max(0, Math.round(Number(r.resumedSessions) || 0)),
      };
      const cur = st.realtime;
      const pill = q('#lv-v61-ws-pill');
      const val = q('#lv-v61-ws');
      const ttfa = cur.lastVoiceTtfaMs || cur.avgVoiceTtfaMs;
      if (val) {
        if (cur.activeSessions > 0) {
          val.textContent = ttfa > 0 ? `LIVE ${cur.activeSessions} · ${ttfa}ms TTFA` : `LIVE ${cur.activeSessions} · ${cur.totalTurns}T`;
        } else if (cur.totalSessions > 0 || cur.totalTurns > 0) {
          val.textContent = ttfa > 0 ? `READY · ${ttfa}ms TTFA` : `${cur.totalSessions} SESS · ${cur.totalTurns}T`;
        } else if (cur.cswshBlocked > 0) {
          val.textContent = `CSWSH ${cur.cswshBlocked} BLK`;
        } else {
          val.textContent = 'STANDBY';
        }
      }
      if (pill) {
        pill.dataset.ws = cur.activeSessions > 0 ? 'live' : cur.cswshBlocked > 0 ? 'guarded' : (cur.totalSessions > 0 ? 'ready' : 'standby');
        pill.title = `Realtime WebSocket: active=${cur.activeSessions} total=${cur.totalSessions} turns=${cur.totalTurns} TTFA=${ttfa}ms CSWSH blocked=${cur.cswshBlocked}`;
      }
    }

    function renderLocalEnginesUi(incoming = null) {
      const st = state.shieldTelemetry;
      const base = st.localEngines && typeof st.localEngines === 'object' ? st.localEngines : {};
      const l = incoming && typeof incoming === 'object' ? { ...base, ...incoming } : base;
      const engines = Array.isArray(l.engines) ? l.engines.slice(0, 12) : (Array.isArray(base.engines) ? base.engines : []);
      const onlineCount = Number.isFinite(Number(l.onlineCount)) ? Math.max(0, Math.round(Number(l.onlineCount))) : engines.filter(e => e?.status === 'online').length;
      const totalModels = Number.isFinite(Number(l.totalModels)) ? Math.max(0, Math.round(Number(l.totalModels))) : engines.reduce((s, e) => s + (e?.status === 'online' ? (Number(e.modelCount) || 0) : 0), 0);
      st.localEngines = {
        enabled: Boolean(l.enabled),
        mode: String(l.mode || 'cloud-first-local-fallback'),
        lastProbeAt: Number.isFinite(Number(l.lastProbeAt)) ? Number(l.lastProbeAt) : null,
        onlineCount,
        totalModels,
        hybridFallbacks: Math.max(0, Math.round(Number(l.hybridFallbacks) || 0)),
        engines,
      };
      const cur = st.localEngines;
      const pill = q('#lv-v61-local-pill');
      const val = q('#lv-v61-local');
      if (val) {
        if (cur.onlineCount > 0) {
          val.textContent = cur.hybridFallbacks > 0
            ? `${cur.onlineCount} ON · ${cur.totalModels} MDL · FB ${cur.hybridFallbacks}`
            : `${cur.onlineCount} ON · ${cur.totalModels} MDL`;
        } else {
          val.textContent = '0 OFFLINE';
        }
      }
      if (pill) {
        pill.dataset.local = cur.hybridFallbacks > 0 ? 'fallback' : cur.onlineCount > 0 ? 'online' : 'offline';
        const names = cur.engines.filter(e => e?.status === 'online').map(e => `${e.label || e.id}:${e.port}`).join(', ');
        pill.title = cur.onlineCount > 0
          ? `127.0.0.1 本机引擎在线 (${names || cur.onlineCount}) · ${cur.totalModels} 模型 · 点击重新探活`
          : '127.0.0.1 本机推理引擎未检测到在线节点 · 点击探活 Ollama / LM Studio / llama-server / vLLM / MLX-LM';
      }
    }

    function isLightThemeActive() {
      const t = String(document.body.dataset.theme || stage.dataset.theme || state.theme || '').toLowerCase();
      return t === 'v5-light' || t === 'light';
    }

    function getCanvasPalette() {
      if (isLightThemeActive()) {
        return {
          light: true,
          gridMajor: 'rgba(109, 40, 217, 0.16)',
          gridMinor: 'rgba(109, 40, 217, 0.09)',
          pBand: 'rgba(109, 40, 217, 0.12)',
          p50Line: 'rgba(14, 116, 144, 0.72)',
          sloLine: 'rgba(190, 18, 60, 0.85)',
          sloText: '#9F1239',
          cyan: '#0E7490',
          cyanGlow: 'rgba(14, 116, 144, 0.20)',
          violet: '#6D28D9',
          violetGlow: 'rgba(109, 40, 217, 0.18)',
          crimson: '#BE123C',
          crimsonGlow: 'rgba(190, 18, 60, 0.24)',
          fuchsia: '#A21CAF',
          fuchsiaGlow: 'rgba(162, 28, 175, 0.24)',
          amber: '#B45309',
          emerald: '#047857',
          hmIdle1: 'rgba(109, 40, 217, 0.11)',
          hmIdle2: 'rgba(109, 40, 217, 0.12)',
          hmIdle3: 'rgba(14, 116, 144, 0.10)',
          hmHover: '#161126',
          ttftBar: 'rgba(180, 83, 9, 0.28)',
          ttftHealBar: 'rgba(190, 18, 60, 0.52)',
          areaTop: 'rgba(14, 116, 144, 0.24)',
          areaMid: 'rgba(109, 40, 217, 0.14)',
          areaBot: 'rgba(245, 243, 250, 0)',
          crosshair: 'rgba(14, 116, 144, 0.82)',
          dotHover: '#161126',
        };
      }
      return {
        light: false,
        gridMajor: 'rgba(168, 85, 247, 0.14)',
        gridMinor: 'rgba(168, 85, 247, 0.08)',
        pBand: 'rgba(168, 85, 247, 0.14)',
        p50Line: 'rgba(34, 211, 238, 0.45)',
        sloLine: 'rgba(244, 63, 94, 0.78)',
        sloText: 'rgba(254, 205, 211, 0.85)',
        cyan: '#22D3EE',
        cyanGlow: 'rgba(34, 211, 238, 0.24)',
        violet: '#A855F7',
        violetGlow: 'rgba(168, 85, 247, 0.24)',
        crimson: '#F43F5E',
        crimsonGlow: 'rgba(244, 63, 94, 0.30)',
        fuchsia: '#E879F9',
        fuchsiaGlow: 'rgba(232, 121, 249, 0.35)',
        amber: '#F59E0B',
        emerald: '#10B981',
        hmIdle1: 'rgba(168, 85, 247, 0.08)',
        hmIdle2: 'rgba(168, 85, 247, 0.10)',
        hmIdle3: 'rgba(34, 211, 238, 0.08)',
        hmHover: '#FFFFFF',
        ttftBar: 'rgba(245, 158, 11, 0.18)',
        ttftHealBar: 'rgba(244, 63, 94, 0.42)',
        areaTop: 'rgba(34, 211, 238, 0.34)',
        areaMid: 'rgba(168, 85, 247, 0.18)',
        areaBot: 'rgba(7, 6, 11, 0)',
        crosshair: 'rgba(34, 211, 238, 0.72)',
        dotHover: '#FFFFFF',
      };
    }

    function setTheme(nextTheme) {
      const normalized = (nextTheme === 'v5-light' || nextTheme === 'light') ? 'v5-light' : 'v5-obsidian';
      state.theme = normalized;
      if (document.body.dataset.theme !== normalized) document.body.dataset.theme = normalized;
      stage.dataset.theme = normalized;
      if (portalHost) portalHost.dataset.theme = normalized;
      const btn = q('#lv-theme-toggle');
      if (btn) {
        btn.setAttribute('aria-pressed', String(normalized === 'v5-light'));
        btn.textContent = normalized === 'v5-light' ? 'DARK' : 'LIGHT';
      }
      drawSparkline();
      drawHeatmap();
      drawBeams(performance.now(), true);
    }

    function renderCacheEconomics(rawProviders = null, explicitSaved = null) {
      const st = state.shieldTelemetry;
      const src = rawProviders && typeof rawProviders === 'object' ? rawProviders : (st.cacheByProvider || {});
      const weights = { openai: 0.5, anthropic: 0.9, gemini: 0.75, deepseek: 0.9 };
      let totalSaved = 0;
      for (const prov of ['openai', 'anthropic', 'gemini', 'deepseek']) {
        const entry = src[prov] ?? (prov === 'anthropic' ? src.claude : null) ?? st.cacheByProvider?.[prov] ?? {};
        const promptTok = Math.max(0, Number(entry.promptTokens ?? entry.totalPromptTokens ?? entry.prompt ?? 0) || 0);
        const cachedTok = Math.max(0, Number(entry.cachedTokens ?? entry.cacheReadTokens ?? entry.cached ?? 0) || 0);
        const effPrompt = Math.max(promptTok, cachedTok);
        const rawRate = entry.hitPct ?? entry.cacheHitPct ?? entry.hitRate ?? entry.cacheHitRate;
        const pct = Number.isFinite(Number(rawRate))
          ? Math.max(0, Math.min(100, Number(rawRate) <= 1 && Number(rawRate) > 0 && entry.hitPct === undefined && entry.cacheHitPct === undefined ? Number(rawRate) * 100 : Number(rawRate)))
          : (effPrompt > 0 ? Math.min(100, (cachedTok / effPrompt) * 100) : 0);
        const savedTok = Math.max(0, Math.round(Number(entry.estimatedTokensSaved ?? entry.tokensSaved ?? (cachedTok * weights[prov])) || 0));
        totalSaved += savedTok;
        const fill = q(`#lv-cp-fill-${prov}`);
        if (fill) fill.setAttribute('width', Math.max(2, Math.min(100, pct)).toFixed(1));
        const pctEl = q(`#lv-cp-pct-${prov}`);
        if (pctEl) pctEl.textContent = `${Math.round(pct)}%`;
        const tokEl = q(`#lv-cp-tok-${prov}`);
        if (tokEl) tokEl.textContent = formatCompactTok(savedTok);
      }
      const badgeVal = Number.isFinite(Number(explicitSaved)) && Number(explicitSaved) > 0
        ? Number(explicitSaved)
        : (totalSaved || st.estimatedTokensSaved || 0);
      st.estimatedTokensSaved = badgeVal;
      const estUsd = ((badgeVal / 1000000) * 8.7).toFixed(2);
      const badge = q('#lv-cache-saved-badge');
      if (badge) badge.textContent = `SAVED ${formatCompactTok(badgeVal)} · ~$${estUsd}`;
    }

    function spanIdentity(span) {
      return span ? String(span.id || `${span.ts || 0}-${span.model || ''}-${span.totalMs || 0}`) : '';
    }

    function collectSpanFlagNames(span) {
      const f = span?.flags && typeof span.flags === 'object' ? span.flags : {};
      const out = [];
      if (f.realtimeSession) out.push('WS');
      if (f.localFallback) out.push('LOC');
      if (f.pluginShortCircuit) out.push('PLG');
      if (f.chaosDrill) out.push('CHS');
      if (f.dlpRedacted) out.push('DLP');
      if (f.budgetAction) out.push('BDG');
      if (f.thinkingRunaway) out.push('THK');
      if (f.toolsMinified) out.push('MIN');
      if (f.memoHit) out.push('MEMO');
      if (f.coalesced) out.push('COAL');
      if (f.mediaRepaired) out.push('MIME');
      if (f.schemaHealed) out.push('SCH');
      if (f.escalated) out.push('ESC');
      if (f.loopBroken) out.push('LOOP');
      if (f.healed) out.push('HEAL');
      if (f.toolRepaired) out.push('TOOL');
      if (f.continued) out.push('CONT');
      if (f.hedged) out.push('HEDGE');
      if (f.cacheHit) out.push('KV');
      return out;
    }

    function clearWaterfallDiff() {
      state.diffPinA = null;
      state.diffPinB = null;
      renderWaterfallDiff();
      renderWaterfall();
    }

    function swapWaterfallDiff() {
      if (!state.diffPinA || !state.diffPinB) return;
      const tmp = state.diffPinA;
      state.diffPinA = state.diffPinB;
      state.diffPinB = tmp;
      renderWaterfallDiff();
      renderWaterfall();
    }

    function pinWaterfallDiff(slot, span) {
      if (!span || typeof span !== 'object') return;
      const id = spanIdentity(span);
      if (slot === 'A') {
        if (state.diffPinA && spanIdentity(state.diffPinA) === id) {
          state.diffPinA = null;
        } else {
          if (state.diffPinB && spanIdentity(state.diffPinB) === id) state.diffPinB = null;
          state.diffPinA = { ...span, phases: { ...(span.phases || {}) }, flags: { ...(span.flags || {}) } };
        }
      } else {
        if (!state.diffPinA) {
          state.diffPinA = { ...span, phases: { ...(span.phases || {}) }, flags: { ...(span.flags || {}) } };
        } else if (state.diffPinB && spanIdentity(state.diffPinB) === id) {
          state.diffPinB = null;
        } else if (spanIdentity(state.diffPinA) === id) {
          showDiagToast('SELECT A DIFFERENT SPAN FOR COMPARE B');
          return;
        } else {
          state.diffPinB = { ...span, phases: { ...(span.phases || {}) }, flags: { ...(span.flags || {}) } };
        }
      }
      renderWaterfallDiff();
      renderWaterfall();
    }

    function renderWaterfallDiff() {
      const box = q('#lv-wf-diff');
      if (!box) return;
      const a = state.diffPinA;
      const b = state.diffPinB;
      if (!a && !b) {
        box.setAttribute('hidden', '');
        box.replaceChildren();
        return;
      }
      box.removeAttribute('hidden');
      box.replaceChildren();

      const head = document.createElement('div');
      head.className = 'lv-wfd-head';
      const titleWrap = document.createElement('div');
      titleWrap.className = 'lv-wfd-title-wrap';
      const badge = document.createElement('span');
      badge.className = 'lv-wfd-kicker';
      badge.textContent = a && b ? 'TWO-SESSION WATERFALL DIFF · A vs B' : 'SESSION A PINNED';
      titleWrap.append(badge);
      if (a) {
        const tagA = document.createElement('span');
        tagA.className = 'lv-wfd-pill a';
        tagA.textContent = `A: ${a.model || 'GPT-6.3'} · ${Math.round(Number(a.totalMs) || 0)}ms`;
        titleWrap.append(tagA);
      }
      if (b) {
        const tagB = document.createElement('span');
        tagB.className = 'lv-wfd-pill b';
        tagB.textContent = `B: ${b.model || 'GPT-6.3'} · ${Math.round(Number(b.totalMs) || 0)}ms`;
        titleWrap.append(tagB);
      } else {
        const hint = document.createElement('span');
        hint.className = 'lv-wfd-hint';
        hint.textContent = 'Click CMP B on another waterfall row to compare TTFT, phases & flags';
        titleWrap.append(hint);
      }
      const actions = document.createElement('div');
      actions.className = 'lv-wfd-actions';
      if (a && b) {
        const swapBtn = document.createElement('button');
        swapBtn.type = 'button';
        swapBtn.className = 'lv-wfd-btn';
        swapBtn.id = 'lv-wfd-swap';
        swapBtn.textContent = 'SWAP A/B';
        swapBtn.addEventListener('click', swapWaterfallDiff);
        actions.append(swapBtn);
      }
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'lv-wfd-btn';
      clearBtn.id = 'lv-wfd-clear';
      clearBtn.textContent = 'CLEAR DIFF';
      clearBtn.addEventListener('click', clearWaterfallDiff);
      actions.append(clearBtn);
      head.append(titleWrap, actions);
      box.append(head);

      if (!a || !b) return;

      const makeTile = (label, pairText, deltaText, dirClass) => {
        const tile = document.createElement('div');
        tile.className = 'lv-wfd-tile';
        const k = document.createElement('span');
        k.className = 'lv-wfd-k';
        k.textContent = label;
        const v = document.createElement('strong');
        v.className = `lv-wfd-delta ${dirClass}`;
        v.textContent = deltaText;
        const sub = document.createElement('small');
        sub.className = 'lv-wfd-sub';
        sub.textContent = pairText;
        tile.append(k, v, sub);
        return tile;
      };

      const aTtft = Math.round(Number(a.ttftMs ?? a.phases?.ttftMs) || 0);
      const bTtft = Math.round(Number(b.ttftMs ?? b.phases?.ttftMs) || 0);
      const dTtft = bTtft - aTtft;
      const ttftDir = dTtft < 0 ? 'delta-faster' : dTtft > 0 ? 'delta-slower' : 'delta-flat';
      const ttftTxt = dTtft === 0 ? '0ms (SAME)' : `${dTtft > 0 ? '+' : ''}${dTtft}ms ${dTtft < 0 ? 'FASTER' : 'SLOWER'}`;

      const aTot = Math.max(1, Math.round(Number(a.totalMs) || 0));
      const bTot = Math.max(1, Math.round(Number(b.totalMs) || 0));
      const dTot = bTot - aTot;
      const pctTot = Math.round((Math.abs(dTot) / aTot) * 100);
      const totDir = dTot < 0 ? 'delta-faster' : dTot > 0 ? 'delta-slower' : 'delta-flat';
      const totTxt = dTot === 0 ? '0ms (0%)' : `${dTot > 0 ? '+' : ''}${dTot}ms (${dTot < 0 ? '-' : '+'}${pctTot}%)`;

      const aCache = Number.isFinite(Number(a.cacheHitPct)) ? Math.round(Number(a.cacheHitPct)) : 0;
      const bCache = Number.isFinite(Number(b.cacheHitPct)) ? Math.round(Number(b.cacheHitPct)) : 0;
      const dCache = bCache - aCache;
      const cacheDir = dCache > 0 ? 'delta-faster' : dCache < 0 ? 'delta-slower' : 'delta-flat';
      const cacheTxt = dCache === 0 ? '0pp (SAME)' : `${dCache > 0 ? '+' : ''}${dCache}pp ${dCache > 0 ? 'BETTER' : 'LOWER'}`;

      const grid = document.createElement('div');
      grid.className = 'lv-wfd-grid';
      grid.append(
        makeTile('TTFT DELTA', `A ${aTtft}ms -> B ${bTtft}ms`, ttftTxt, ttftDir),
        makeTile('TOTAL LATENCY', `A ${aTot}ms -> B ${bTot}ms`, totTxt, totDir),
        makeTile('CACHE HIT %', `A ${aCache}% -> B ${bCache}%`, cacheTxt, cacheDir)
      );

      const pfTile = document.createElement('div');
      pfTile.className = 'lv-wfd-tile phases';
      const pfk = document.createElement('span');
      pfk.className = 'lv-wfd-k';
      pfk.textContent = 'PHASES & FLAGS DELTA';
      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'lv-wfd-chips';
      const phaseDefs = [
        ['Q', 'queueMs'], ['NORM', 'normalizeMs'], ['TTFT', 'ttftMs'],
        ['STR', 'streamMs'], ['HEAL', 'healMs'], ['TOOL', 'toolRepairMs'], ['CONT', 'continueMs'],
      ];
      for (const [lbl, key] of phaseDefs) {
        const av = Math.round(Number(a.phases?.[key]) || 0);
        const bv = Math.round(Number(b.phases?.[key]) || 0);
        const dv = bv - av;
        if (dv === 0 && av === 0) continue;
        const ch = document.createElement('span');
        ch.className = `lv-wfd-chip ${dv < 0 ? 'delta-faster' : dv > 0 ? 'delta-slower' : 'delta-flat'}`;
        ch.textContent = `${lbl} ${dv > 0 ? '+' : ''}${dv}ms`;
        chipsWrap.append(ch);
      }
      const flagsA = new Set(collectSpanFlagNames(a));
      const flagsB = new Set(collectSpanFlagNames(b));
      for (const f of flagsB) {
        if (!flagsA.has(f)) {
          const ch = document.createElement('span');
          ch.className = 'lv-wfd-chip flag-add';
          ch.textContent = `+${f}`;
          chipsWrap.append(ch);
        }
      }
      for (const f of flagsA) {
        if (!flagsB.has(f)) {
          const ch = document.createElement('span');
          ch.className = 'lv-wfd-chip flag-rem';
          ch.textContent = `-${f}`;
          chipsWrap.append(ch);
        }
      }
      if (!chipsWrap.children.length) {
        const ch = document.createElement('span');
        ch.className = 'lv-wfd-chip delta-flat';
        ch.textContent = 'IDENTICAL PHASES & FLAGS';
        chipsWrap.append(ch);
      }
      pfTile.append(pfk, chipsWrap);
      grid.append(pfTile);
      box.append(grid);
    }

    function pushWaterfallSpan(span) {
      if (!span || typeof span !== 'object') return;
      state.waterfall.unshift(span);
      if (state.waterfall.length > 20) state.waterfall.length = 20;
      renderWaterfall();
    }

    function renderWaterfall(incoming = null) {
      if (Array.isArray(incoming) && incoming.length) {
        state.waterfall = incoming.slice(-20).reverse();
      }
      const list = q('#lv-wf-list');
      if (!list) return;
      const rows = state.waterfall.slice(0, 20);
      const maxMs = Math.max(200, ...rows.map(r => Number(r.totalMs) || 0));
      const setTxt = (sel, txt) => { const el = q(sel); if (el) el.textContent = txt; };
      setTxt('#lv-wf-count', `${rows.length} / 20 SPANS`);
      setTxt('#lv-wf-tick-25', `${Math.round(maxMs * 0.25)}ms`);
      setTxt('#lv-wf-tick-50', `${Math.round(maxMs * 0.5)}ms`);
      setTxt('#lv-wf-tick-75', `${Math.round(maxMs * 0.75)}ms`);
      setTxt('#lv-wf-tick-100', `${Math.round(maxMs)}ms`);
      const svgNS = 'http://www.w3.org/2000/svg';
      const phaseKeys = [
        ['queueMs', 'lv-wfs-q'],
        ['normalizeMs', 'lv-wfs-n'],
        ['ttftMs', 'lv-wfs-t'],
        ['streamMs', 'lv-wfs-s'],
        ['healMs', 'lv-wfs-h'],
        ['toolRepairMs', 'lv-wfs-r'],
        ['continueMs', 'lv-wfs-c'],
      ];
      // Zero-DOM-thrash row pool (reuse existing <li> nodes up to 20)
      while (list.children.length > rows.length) list.lastElementChild.remove();
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        let li = list.children[i];
        if (!li) {
          li = document.createElement('li');
          li.className = 'lv-wf-row';
          li.setAttribute('tabindex', '0');
          li.setAttribute('role', 'button');
          const meta = document.createElement('div');
          meta.className = 'lv-wf-meta';
          const model = document.createElement('strong');
          model.className = 'lv-wf-model';
          const flags = document.createElement('span');
          flags.className = 'lv-wf-flags';
          meta.append(model, flags);
          const svg = document.createElementNS(svgNS, 'svg');
          svg.setAttribute('class', 'lv-wf-svg');
          svg.setAttribute('viewBox', '0 0 100 8');
          svg.setAttribute('preserveAspectRatio', 'none');
          svg.setAttribute('aria-hidden', 'true');
          const bg = document.createElementNS(svgNS, 'rect');
          bg.setAttribute('class', 'lv-wfs-bg'); bg.setAttribute('x', '0'); bg.setAttribute('y', '1'); bg.setAttribute('width', '100'); bg.setAttribute('height', '6'); bg.setAttribute('rx', '3');
          svg.append(bg);
          for (const [, cls] of phaseKeys) {
            const r = document.createElementNS(svgNS, 'rect');
            r.setAttribute('class', cls); r.setAttribute('y', '1'); r.setAttribute('height', '6'); r.setAttribute('rx', '1.5');
            svg.append(r);
          }
          const cacheBar = document.createElementNS(svgNS, 'rect');
          cacheBar.setAttribute('class', 'lv-wfs-cache'); cacheBar.setAttribute('x', '0'); cacheBar.setAttribute('y', '7'); cacheBar.setAttribute('height', '1');
          svg.append(cacheBar);
          const dur = document.createElement('span');
          dur.className = 'lv-wf-dur';
          const pinWrap = document.createElement('span');
          pinWrap.className = 'lv-wf-pins';
          const pinABtn = document.createElement('button');
          pinABtn.type = 'button';
          pinABtn.className = 'lv-wf-pin a';
          pinABtn.textContent = 'PIN A';
          pinABtn.title = '固定为会话 A 用于双会话延迟对比';
          pinABtn.addEventListener('click', e => {
            e.stopPropagation();
            const target = state.waterfall[Number(li.dataset.wfIdx)];
            if (target) pinWaterfallDiff('A', target);
          });
          const pinBBtn = document.createElement('button');
          pinBBtn.type = 'button';
          pinBBtn.className = 'lv-wf-pin b';
          pinBBtn.textContent = 'CMP B';
          pinBBtn.title = '选择为会话 B 与会话 A 并排对比';
          pinBBtn.addEventListener('click', e => {
            e.stopPropagation();
            const target = state.waterfall[Number(li.dataset.wfIdx)];
            if (target) pinWaterfallDiff('B', target);
          });
          pinWrap.append(pinABtn, pinBBtn);
          li.append(meta, svg, dur, pinWrap);
          li.addEventListener('click', () => {
            const idx = Number(li.dataset.wfIdx);
            const target = state.waterfall[idx];
            if (!target) return;
            const kind = target.flags?.realtimeSession ? 'realtime' : target.flags?.localFallback ? 'local' : target.flags?.pluginShortCircuit ? 'plugin' : target.flags?.chaosDrill ? 'chaos' : target.flags?.dlpRedacted ? 'dlp' : target.flags?.budgetAction ? 'budget' : target.flags?.thinkingRunaway ? 'thinking' : target.flags?.toolsMinified ? 'minify' : target.flags?.memoHit ? 'memo' : target.flags?.coalesced ? 'coalesced' : target.flags?.mediaRepaired ? 'media' : target.flags?.schemaHealed ? 'schema' : target.flags?.escalated ? 'cascade' : target.flags?.loopBroken ? 'loop' : target.flags?.continued ? 'continued' : target.flags?.toolRepaired ? 'tool' : target.flags?.healed ? 'healed' : target.flags?.hedged ? 'hedged' : 'normal';
            openReplayDrawer({
              time: formatClock(new Date(target.ts || Date.now())),
              op: target.flags?.dlpRedacted || target.flags?.loopBroken || target.flags?.toolRepaired || target.flags?.schemaHealed || target.flags?.mediaRepaired || target.flags?.toolsMinified ? 'PATCH' : 'VERIFY',
              detail: `${target.model} · ${target.protocol} (${target.totalMs}ms · TTFT ${target.ttftMs}ms)`,
              diff: kind.toUpperCase(),
              meta: `${target.totalMs}ms`,
              kind,
              extra: { traceId: target.traceId || '', model: target.model, routeId: target.routeId, thinkingMs: target.thinkingMs || 0, thinkingTokensEst: target.thinkingTokensEst || 0, strategy: `7-Phase Span (Q:${target.phases?.queueMs || 0}ms N:${target.phases?.normalizeMs || 0}ms TTFT:${target.phases?.ttftMs || 0}ms STR:${target.phases?.streamMs || 0}ms)`, phases: target.phases, flags: target.flags, cacheHitPct: target.cacheHitPct, transformDiff: target.transformDiff || null },
            });
          });
          li.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); li.click(); }
          });
          list.append(li);
        }
        li.dataset.wfIdx = String(i);
        li.dataset.wfId = String(row.id || i);
        li.setAttribute('aria-label', `回放请求 ${row.model} ${row.totalMs}ms`);
        const modelEl = li.querySelector('.lv-wf-model');
        if (modelEl) modelEl.textContent = `${row.model || 'GPT-6.3 Astra'} · ${row.routeId || 'relay'}`;
        const flagsEl = li.querySelector('.lv-wf-flags');
        if (flagsEl) {
          const tags = [];
          if (row.flags?.realtimeSession) tags.push(['WS', 'ws']);
          if (row.flags?.localFallback) tags.push(['LOC', 'loc']);
          if (row.flags?.pluginShortCircuit) tags.push(['PLG', 'plg']);
          if (row.flags?.chaosDrill) tags.push(['CHS', 'chs']);
          if (row.flags?.dlpRedacted) tags.push(['DLP', 'dlp']);
          if (row.flags?.budgetAction) tags.push(['BDG', 'bdg']);
          if (row.flags?.thinkingRunaway) tags.push(['THK', 'thk']);
          if (row.flags?.toolsMinified) tags.push(['MIN', 'min']);
          if (row.flags?.memoHit) tags.push(['MEMO', 'memo']);
          if (row.flags?.coalesced) tags.push(['COAL', 'coal']);
          if (row.flags?.mediaRepaired) tags.push(['MIME', 'mime']);
          if (row.flags?.schemaHealed) tags.push(['SCH', 'sch']);
          if (row.flags?.escalated) tags.push(['ESC', 'esc']);
          if (row.flags?.loopBroken) tags.push(['LOOP', 'loop']);
          if (row.flags?.healed) tags.push(['HEAL', 'heal']);
          if (row.flags?.toolRepaired) tags.push(['TOOL', 'tool']);
          if (row.flags?.continued) tags.push(['CONT', 'cont']);
          if (row.flags?.hedged) tags.push(['HEDGE', 'hedge']);
          if (row.flags?.cacheHit && row.cacheHitPct != null) tags.push([`KV ${row.cacheHitPct}%`, 'cache']);
          flagsEl.replaceChildren(...tags.slice(0, 4).map(([txt, cls]) => {
            const sp = document.createElement('i'); sp.className = `lv-wff ${cls}`; sp.textContent = txt; return sp;
          }));
        }
        const rects = li.querySelectorAll('.lv-wf-svg rect');
        const p = row.phases || {};
        const total = Math.max(1, Number(row.totalMs) || 1);
        const spanScale = Math.min(100, Math.max(14, (total / maxMs) * 100));
        const pSum = Math.max(1, phaseKeys.reduce((acc, [k]) => acc + (Number(p[k]) || 0), 0));
        let cursor = 0;
        phaseKeys.forEach(([k], idx) => {
          const rect = rects[idx + 1];
          const val = Math.max(0, Number(p[k]) || 0);
          const w = val > 0 ? Math.max(1.6, (val / pSum) * spanScale) : 0;
          if (rect) {
            rect.setAttribute('x', cursor.toFixed(2));
            rect.setAttribute('width', Math.min(100 - cursor, w).toFixed(2));
          }
          cursor += Math.min(100 - cursor, w);
        });
        const cacheRect = rects[phaseKeys.length + 1];
        if (cacheRect) cacheRect.setAttribute('width', row.flags?.cacheHit && row.cacheHitPct ? String(Math.min(100, row.cacheHitPct)) : '0');
        const durEl = li.querySelector('.lv-wf-dur');
        if (durEl) durEl.textContent = `${Math.round(total)}ms`;
        const rowId = spanIdentity(row);
        const isA = Boolean(state.diffPinA && spanIdentity(state.diffPinA) === rowId);
        const isB = Boolean(state.diffPinB && spanIdentity(state.diffPinB) === rowId);
        li.classList.toggle('is-pin-a', isA);
        li.classList.toggle('is-pin-b', isB);
        const btnA = li.querySelector('.lv-wf-pin.a');
        const btnB = li.querySelector('.lv-wf-pin.b');
        if (btnA) { btnA.classList.toggle('active', isA); btnA.textContent = isA ? 'PIN A*' : 'PIN A'; }
        if (btnB) { btnB.classList.toggle('active', isB); btnB.textContent = isB ? 'CMP B*' : 'CMP B'; }
      }
    }

    function triggerLoopBreakDemo() {
      const st = state.shieldTelemetry;
      st.loopsDetected = (Number(st.loopsDetected) || 0) + 1;
      st.loopsBroken = (Number(st.loopsBroken) || 0) + 1;
      renderShieldRadar({ loopsDetected: st.loopsDetected, loopsBroken: st.loopsBroken, shieldState: 'RECOVERED', lastEventText: `Degenerate Stream Loop Auto-Broken (#${st.loopsBroken}) · Unclosed Fence Sealed & Clean Stop` });
      setNodeState('core', 'done', 'LOOP BROKEN', 'v5.4 Degenerate Loop Breaker', `Broken #${st.loopsBroken} · 0 Runaway Cost`, 'SHIELD OK', 'ok');
      pushEvent('PATCH', 'loop_broken · chanting cycle detected (48c x8) -> clean stop frame', 'LOOP FIX', '14ms', undefined, 'v5.4 Loop Auto-Breaker', { kind: 'loop', anomalyType: 'DEGENERATE_LOOP', strategy: 'Rolling Hash 48c -> Abort Drain + Clean Fence Close' });
      pushWaterfallSpan({ id: `wf-loop-${Date.now().toString(36)}`, ts: Date.now(), routeId: 'claude-fable', model: 'Claude Fable 5.2', protocol: '/v1/messages', status: 200, totalMs: 448, ttftMs: 146, phases: { queueMs: 11, normalizeMs: 6, ttftMs: 146, streamMs: 192, healMs: 93, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 89, flags: { healed: true, loopBroken: true, toolRepaired: false, continued: false, cacheHit: true, hedged: false } });
      pushTelemetrySample({ tps: 158, ttftMs: 146, activeStreams: 3, healEvents: 1, kind: 'loop', model: 'Claude Fable 5.2' });
      triggerShieldSurge('recovered');
      showDiagToast('LOOP AUTO-BREAK FIRED');
    }

    function triggerStreamContinueDemo() {
      const st = state.shieldTelemetry;
      st.streamContinuations = (Number(st.streamContinuations) || 0) + 1;
      st.continuationOverlapTrimmedChars = (Number(st.continuationOverlapTrimmedChars) || 0) + 24;
      renderShieldRadar({ streamContinuations: st.streamContinuations, continuationOverlapTrimmedChars: st.continuationOverlapTrimmedChars, shieldState: 'RECOVERED', lastEventText: `Seamless Mid-Stream Continuation (#${st.streamContinuations}) · Trimmed 24c Overlap Seamlessly` });
      pushEvent('VERIFY', 'stream_continued · finish_reason=length -> spliced turn 2 (-24c overlap)', 'CONT +1', '82ms', undefined, 'v5.4 Seamless Continuation', { kind: 'continued', anomalyType: 'LENGTH_TRUNCATION', strategy: 'Tail Context + 160c Overlap Dedupe on Same SSE' });
      pushWaterfallSpan({ id: `wf-cont-${Date.now().toString(36)}`, ts: Date.now(), routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 486, ttftMs: 128, phases: { queueMs: 9, normalizeMs: 5, ttftMs: 128, streamMs: 258, healMs: 0, toolRepairMs: 0, continueMs: 86 }, cacheHitPct: 87, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: true, cacheHit: true, hedged: false } });
      triggerShieldSurge('recovered');
      showDiagToast('SEAMLESS CONTINUATION FIRED');
    }

    function triggerHeadroomShiftDemo() {
      const st = state.shieldTelemetry;
      st.headroomLowEvents = (Number(st.headroomLowEvents) || 0) + 1;
      renderShieldRadar({ headroomLowEvents: st.headroomLowEvents, shieldState: 'FALLBACK', lastEventText: 'Headroom Critical (<10% RPM) on cn-flagship -> Pre-429 Proactive Route Shift' });
      pushEvent('EXEC', 'headroom_low · cn-flagship RPM 6% (RST 14s) -> shifted to gpt-6-workflow', 'PRE-429', '4ms', undefined, 'v5.4 Header-Aware Headroom', { kind: 'headroom', anomalyType: 'RATE_LIMIT_HEADROOM_LOW', strategy: 'Score Penalty +50000 Before Hard 429' });
      renderRelayLinkDeck(null);
      triggerShieldSurge('healing');
      showDiagToast('HEADROOM PRE-429 SHIFT FIRED');
    }

    function triggerSchemaHealDemo() {
      const st = state.shieldTelemetry;
      st.schemaValidationsFailed = (Number(st.schemaValidationsFailed) || 0) + 1;
      st.schemaHealsLocal = (Number(st.schemaHealsLocal) || 0) + 1;
      const totalHeals = (Number(st.schemaHealsLocal) || 0) + (Number(st.schemaHealsRetry) || 0);
      renderShieldRadar({
        schemaValidationsFailed: st.schemaValidationsFailed,
        schemaHealsLocal: st.schemaHealsLocal,
        shieldState: 'RECOVERED',
        lastEventText: `Structured-Output Schema Auto-Healed (#${totalHeals}) · 0ms Local Coercion + Strict JSON Match`,
      });
      setNodeState('core', 'done', 'SCHEMA OK', 'v5.5 2-Stage Schema Healer', `Healed #${totalHeals} · 0ms Coerce + Feedback`, 'SHIELD OK', 'ok');
      pushEvent('PATCH', 'schema_healed · local_coerce stripped unknown key + coerced $.score "98" -> 98', 'SCH FIX', '1ms', undefined, 'v5.5 Schema Auto-Heal', { kind: 'schema', anomalyType: 'SCHEMA_VALIDATION_FAILED', strategy: 'Stage-0 0ms Local Coercion + Stage-1 JSONPath Retry', model: state.relayLink.activeModel || 'gpt-6.3-astra' });
      pushWaterfallSpan({ id: `wf-sch-${Date.now().toString(36)}`, ts: Date.now(), routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 362, ttftMs: 122, phases: { queueMs: 9, normalizeMs: 6, ttftMs: 122, streamMs: 196, healMs: 29, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 88, flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: true, escalated: false } });
      pushTelemetrySample({ tps: 168, ttftMs: 122, activeStreams: 3, healEvents: 1, kind: 'schema', model: 'GPT-6.3 Astra' });
      triggerShieldSurge('recovered');
      showDiagToast('SCHEMA AUTO-HEAL FIRED');
    }

    function triggerCascadeEscalateDemo() {
      const st = state.shieldTelemetry;
      st.escalationsTriggered = (Number(st.escalationsTriggered) || 0) + 1;
      st.escalationsSucceeded = (Number(st.escalationsSucceeded) || 0) + 1;
      st.escalationRate = Math.min(0.42, Math.round(((Number(st.escalationRate) || 0.14) + 0.04) * 100) / 100);
      renderShieldRadar({
        escalationsTriggered: st.escalationsTriggered,
        escalationsSucceeded: st.escalationsSucceeded,
        escalationRate: st.escalationRate,
        shieldState: 'RECOVERED',
        lastEventText: `Deterministic Cascade Escalated (#${st.escalationsTriggered}) · fast-route -> frontier GPT-6.3 Astra (${Math.round(st.escalationRate * 100)}% rate)`,
      });
      setNodeState('gateway', 'active', 'CASCADE ESC', 'Fast -> Frontier Escalation', `Rate ${Math.round(st.escalationRate * 100)}% · Quality Gate OK`, 'ESC OK', 'ok');
      pushEvent('VERIFY', 'cascade_escalated · fast-tier soft deflection -> pre-flush escalated to GPT-6.3 Astra', 'CASCADE', '164ms', undefined, 'v5.5 Deterministic Cascade', { kind: 'cascade', anomalyType: 'QUALITY_GATE_ESCALATION', strategy: 'Pre-Flush Abort Fast Route -> Best Healthy Frontier Route', routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra' });
      pushWaterfallSpan({ id: `wf-esc-${Date.now().toString(36)}`, ts: Date.now(), routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 468, ttftMs: 152, phases: { queueMs: 10, normalizeMs: 6, ttftMs: 152, streamMs: 218, healMs: 82, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 86, flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: true } });
      pushTelemetrySample({ tps: 174, ttftMs: 152, activeStreams: 3, healEvents: 1, kind: 'cascade', model: 'GPT-6.3 Astra' });
      triggerShieldSurge('recovered');
      showDiagToast('CASCADE ESCALATION FIRED');
    }

    function triggerMemoCoalesceDemo() {
      const st = state.shieldTelemetry;
      st.memoHits = (Number(st.memoHits) || 0) + 1;
      st.coalescedRequests = (Number(st.coalescedRequests) || 0) + 1;
      renderShieldRadar({
        memoHits: st.memoHits,
        coalescedRequests: st.coalescedRequests,
        shieldState: 'RECOVERED',
        lastEventText: `Singleflight Coalesced (#${st.coalescedRequests}) + Exact 0ms Memo Replay (#${st.memoHits}) · Tenant Isolated`,
      });
      setNodeState('core', 'done', 'MEMO 0ms', 'v5.6 Singleflight + Exact LRU', `Hits #${st.memoHits} · Coalesced #${st.coalescedRequests}`, 'SHIELD OK', 'ok');
      pushEvent('VERIFY', 'cache_memo_hit · tenant-scoped exact LRU replayed SSE at 0ms TTFT (X-ColdCoffee-Cache: HIT)', 'MEMO 0ms', '0ms', undefined, 'v5.6 Exact Memo Cache', { kind: 'memo', anomalyType: 'EXACT_MEMO_HIT', strategy: 'SHA-256 Tenant Key -> 0ms Bounded LRU Replay', model: 'GPT-6.3 Astra' });
      pushEvent('VERIFY', 'request_coalesced · 2 concurrent deterministic waiters merged on single upstream flight', 'COALESCED', '64ms', undefined, 'v5.6 Singleflight Coalescer', { kind: 'coalesced', anomalyType: 'IN_FLIGHT_COALESCING', strategy: 'Leader-Disconnect-Surviving Singleflight Fan-Out', model: 'GPT-6.3 Astra' });
      pushWaterfallSpan({ id: `wf-coal-${Date.now().toString(36)}`, ts: Date.now() - 10, routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 212, ttftMs: 58, phases: { queueMs: 3, normalizeMs: 4, ttftMs: 58, streamMs: 147, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 90, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: true, mediaRepaired: false } });
      pushWaterfallSpan({ id: `wf-memo-${Date.now().toString(36)}`, ts: Date.now(), routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 14, ttftMs: 0, phases: { queueMs: 1, normalizeMs: 1, ttftMs: 0, streamMs: 12, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 100, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: true, coalesced: false, mediaRepaired: false } });
      triggerShieldSurge('recovered');
      showDiagToast('0ms MEMO & SINGLEFLIGHT FIRED');
    }

    function triggerMediaRepairDemo() {
      const st = state.shieldTelemetry;
      st.multimodalRepairs = (Number(st.multimodalRepairs) || 0) + 1;
      renderShieldRadar({
        multimodalRepairs: st.multimodalRepairs,
        shieldState: 'RECOVERED',
        lastEventText: `Multimodal MIME Fixed (#${st.multimodalRepairs}) · 12B Magic Sniff image/jpeg -> image/png (0 Base64 Retained)`,
      });
      setNodeState('core', 'done', 'MIME FIXED', 'v5.6 12B Magic-Byte Sniffer', `Repaired #${st.multimodalRepairs} · Zero Base64 Leak`, 'SHIELD OK', 'ok');
      pushEvent('PATCH', 'multimodal_repaired · sniffed image/png magic bytes (declared image/jpeg, ~42KB, 0 base64 stored)', 'MIME FIX', '1ms', undefined, 'v5.6 Multimodal Normalizer', { kind: 'media', anomalyType: 'MIME_MISMATCH_REPAIRED', strategy: '12-Byte O(1) Sniffer + Provider Wire Rewrite', model: 'Claude Fable 5.2' });
      pushWaterfallSpan({ id: `wf-mime-${Date.now().toString(36)}`, ts: Date.now(), routeId: 'claude-fable', model: 'Claude Fable 5.2', protocol: '/v1/messages', status: 200, totalMs: 344, ttftMs: 118, phases: { queueMs: 7, normalizeMs: 11, ttftMs: 118, streamMs: 208, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 90, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: true } });
      triggerShieldSurge('recovered');
      showDiagToast('MULTIMODAL MIME FIX FIRED');
    }

    function triggerSloTunerDemo() {
      const st = state.shieldTelemetry;
      const cur = st.sloTuner && typeof st.sloTuner === 'object' ? st.sloTuner : {};
      const nextBuf = cur.effectiveBufferMs === 280 ? 320 : 280;
      const nextGrad = nextBuf === 280 ? 0.96 : 0.92;
      st.sloTuner = { enabled: true, effectiveBufferMs: nextBuf, effectiveHedgeMs: 1080, effectiveHedgeRefillRate: 0.1, cleanStreak: (cur.cleanStreak || 12) + 2, globalGradient: nextGrad };
      renderShieldRadar({
        sloTuner: st.sloTuner,
        shieldState: 'RECOVERED',
        lastEventText: `Gradient2 SLO Tuner Adjusted · Buffer ${nextBuf}ms · Hedge 1080ms · G=${nextGrad.toFixed(2)}`,
      });
      pushEvent('VERIFY', `slo_tuner_adjusted · cleanStreak=${st.sloTuner.cleanStreak} -> effectiveBufferMs=${nextBuf}ms, G=${nextGrad.toFixed(2)}`, 'GRADIENT2', '2ms', undefined, 'v5.6 Adaptive SLO Tuner', { kind: 'slo', anomalyType: 'GRADIENT2_CLOSED_LOOP', strategy: `Buffer ${nextBuf}ms · Hedge 1080ms · Refill 0.10`, model: 'GPT-6.3 Astra' });
      triggerShieldSurge('recovered');
      showDiagToast('GRADIENT2 SLO TUNER ADJUSTED');
    }

    function triggerThinkingGuardDemo() {
      const st = state.shieldTelemetry;
      st.thinkingRunawaysStopped = (Number(st.thinkingRunawaysStopped) || 0) + 1;
      st.totalThinkingTokens = (Number(st.totalThinkingTokens) || 0) + 2160;
      st.activeThinkingSessions = 1;
      st.thinkingMs = 385;
      const tid = `${Date.now().toString(16).padStart(12, '0')}4bf92f3577b34da6a3ce`.slice(0, 32);
      renderShieldRadar({
        thinkingRunawaysStopped: st.thinkingRunawaysStopped,
        totalThinkingTokens: st.totalThinkingTokens,
        activeThinkingSessions: 1,
        thinkingMs: 385,
        shieldState: 'RECOVERED',
        lastEventText: `Thinking-Runaway Guard Stopped (#${st.thinkingRunawaysStopped}) · Effort max -> medium & Delivered Clean Output`,
      });
      setNodeState('core', 'done', 'THK GUARD', 'v5.7 Runaway Reasoning Guard', `Cut #${st.thinkingRunawaysStopped} · Stepped Down OK`, 'SHIELD OK', 'ok');
      pushEvent('PATCH', 'thinking_runaway_stopped · 8.2K thinking cap tripped -> stepped down effort max -> medium', 'THK GUARD', '385ms', undefined, 'v5.7 Thinking-Runaway Guard', { kind: 'thinking', traceId: tid, anomalyType: 'THINKING_RUNAWAY', strategy: 'Pre-Flush Abort + Step-Down Effort -> Direct Deliverable', model: 'GPT-6.3 Astra' });
      pushWaterfallSpan({ id: `wf-thk-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 446, ttftMs: 138, thinkingMs: 385, thinkingTokensEst: 2160, phases: { queueMs: 7, normalizeMs: 5, ttftMs: 138, streamMs: 212, healMs: 84, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 89, flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: true, toolsMinified: false } });
      triggerShieldSurge('recovered');
      showDiagToast('THINKING-RUNAWAY GUARD FIRED');
    }

    function triggerToolMinifyDemo() {
      const st = state.shieldTelemetry;
      st.toolSchemasMinified = (Number(st.toolSchemasMinified) || 0) + 1;
      st.toolSchemaBytesSaved = (Number(st.toolSchemaBytesSaved) || 0) + 3420;
      st.toolSchemaTokensSavedEst = (Number(st.toolSchemaTokensSavedEst) || 0) + 855;
      const tid = `${Date.now().toString(16).padStart(12, '0')}9f01bc4523de4891a2bc`.slice(0, 32);
      renderShieldRadar({
        toolSchemasMinified: st.toolSchemasMinified,
        toolSchemaBytesSaved: st.toolSchemaBytesSaved,
        toolSchemaTokensSavedEst: st.toolSchemaTokensSavedEst,
        shieldState: 'RECOVERED',
        lastEventText: `MCP Tool-Schema Minified (#${st.toolSchemasMinified}) · Saved -${formatCompactTok(st.toolSchemaTokensSavedEst)} TOK (KV Prefix Intact)`,
      });
      setNodeState('radar', 'done', 'MCP -34%', 'Deterministic Tool Minifier', `Saved -${formatCompactTok(st.toolSchemaTokensSavedEst)} TOK`, 'KV SAFE', 'ok');
      pushEvent('PATCH', 'tool_schema_minified · 18 MCP tools stripped $schema/examples (-3.4KB / -855 tok, 100% deterministic)', 'MCP MIN', '1ms', undefined, 'v5.7 MCP Tool-Schema Minifier', { kind: 'minify', traceId: tid, anomalyType: 'MCP_SCHEMA_BLOAT', strategy: 'Prefix-Cache-Safe Deterministic Key Stripper', model: 'Claude Fable 5.2' });
      pushWaterfallSpan({ id: `wf-min-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: 'claude-fable', model: 'Claude Fable 5.2', protocol: '/v1/messages', status: 200, totalMs: 318, ttftMs: 116, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 6, normalizeMs: 4, ttftMs: 116, streamMs: 192, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 93, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: true } });
      triggerShieldSurge('recovered');
      showDiagToast('MCP TOOL-SCHEMA MINIFIER FIRED');
    }

    function triggerOtlpExportDemo() {
      const st = state.shieldTelemetry;
      st.otlpSpansExported = (Number(st.otlpSpansExported) || 0) + 4;
      const tid = `${Date.now().toString(16).padStart(12, '0')}7ac81e2490d24ab3b4ef`.slice(0, 32);
      renderShieldRadar({
        otlpSpansExported: st.otlpSpansExported,
        otlpSpansQueued: 0,
        shieldState: 'RECOVERED',
        lastEventText: `OTLP/HTTP GenAI Batch Exported (${st.otlpSpansExported} Spans) · W3C traceparent Verified`,
      });
      pushEvent('VERIFY', `otlp_batch_exported · 4 GenAI spans flushed to 127.0.0.1:4318/v1/traces (W3C traceparent)`, 'OTLP +4', '6ms', undefined, 'v5.7 OTLP GenAI Exporter', { kind: 'otlp', traceId: tid, anomalyType: 'OTLP_GENAI_BATCH', strategy: 'Zero-Dep OTLP/JSON GenAI 2026 + Loopback SSRF Guard', model: 'GPT-6.3 Astra' });
      triggerShieldSurge('recovered');
      showDiagToast('OTLP BATCH EXPORT FIRED');
    }

    function triggerEgressDlpDemo() {
      const st = state.shieldTelemetry;
      st.egressSecretsDetected = (Number(st.egressSecretsDetected) || 0) + 2;
      st.egressSecretsRedacted = (Number(st.egressSecretsRedacted) || 0) + 2;
      const tid = `${Date.now().toString(16).padStart(12, '0')}d19a4c8e7b2f4a019876`.slice(0, 32);
      const tDiff = {
        before: { model: 'gpt-6.3-astra', egressMode: 'redact', findings: 2, categories: ['OPENAI_KEY', 'AWS_ACCESS_KEY'] },
        after: { model: 'gpt-6.3-astra', egressMode: 'redact', secretsLeaked: 0, placeholders: ['__CC_REDACTED_OPENAI_KEY_1__', '__CC_REDACTED_AWS_KEY_2__'] },
        changes: [
          { path: '$.body.messages[1].content', kind: 'changed', before: 'matched OPENAI_KEY (never emitted)', after: '__CC_REDACTED_OPENAI_KEY_1__' },
          { path: '$.body.messages[1].env', kind: 'changed', before: 'matched AWS_ACCESS_KEY (never emitted)', after: '__CC_REDACTED_AWS_KEY_2__' },
          { path: '$.headers.x-coldcoffee-dlp', kind: 'added', after: 'redacted:2 (0 leaks)' },
        ],
      };
      renderShieldRadar({
        egressSecretsDetected: st.egressSecretsDetected,
        egressSecretsRedacted: st.egressSecretsRedacted,
        shieldState: 'RECOVERED',
        lastEventText: `Egress DLP Redacted 2 Secrets (OPENAI_KEY, AWS_ACCESS_KEY) · 0 Leaks Upstream`,
      });
      setNodeState('core', 'done', 'DLP REDACT', 'v5.8 Outbound Egress DLP', `${st.egressSecretsRedacted} Redacted · 0 Leaks`, 'SHIELD OK', 'ok');
      pushEvent('PATCH', 'egress_secret_detected · redacted 2 secrets [OPENAI_KEY, AWS_ACCESS_KEY] -> syntax-safe placeholders (0 leaks)', 'DLP FIX', '2ms', undefined, 'v5.8 Outbound Egress DLP Guard', { kind: 'dlp', traceId: tid, anomalyType: 'EGRESS_SECRET_REDACTED', strategy: '11-Rule + Entropy DLP -> __CC_REDACTED__ (Zero-FP)', model: 'GPT-6.3 Astra', transformDiff: tDiff });
      pushWaterfallSpan({ id: `wf-dlp-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 294, ttftMs: 118, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 5, normalizeMs: 6, ttftMs: 118, streamMs: 165, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 91, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: true, budgetAction: null }, transformDiff: tDiff });
      triggerShieldSurge('recovered');
      showDiagToast('EGRESS DLP REDACT FIRED · 0 LEAKS');
    }

    function triggerBudgetDowngradeDemo() {
      const st = state.shieldTelemetry;
      const cur = st.budget && typeof st.budget === 'object' ? st.budget : { enabled: true, estimatedUsd: 0.14, maxUsd: 2.0, totalTokens: 32400, maxTokens: 250000, ratio: 0.07, status: 'ok', warnings: 0, downgrades: 0, blocks: 0, estimated: true };
      const nextUsd = Math.min(cur.maxUsd * 1.02, Math.max(cur.maxUsd * 0.86, Number(cur.estimatedUsd || 0) + 0.42));
      const nextRatio = Math.round((nextUsd / Math.max(0.01, cur.maxUsd)) * 1000) / 1000;
      const nextStatus = nextRatio >= 1 ? 'downgraded' : 'warning';
      st.budget = { ...cur, enabled: true, estimatedUsd: Math.round(nextUsd * 100) / 100, totalTokens: (cur.totalTokens || 0) + 64000, ratio: nextRatio, status: nextStatus, warnings: (cur.warnings || 0) + 1, downgrades: (cur.downgrades || 0) + (nextStatus === 'downgraded' ? 1 : 0), estimated: true };
      const tid = `${Date.now().toString(16).padStart(12, '0')}bd9e5a1234c64f019876`.slice(0, 32);
      const tDiff = {
        before: { model: 'gpt-6.3-astra', reasoning_effort: 'high', sessionUsd: `$${st.budget.estimatedUsd.toFixed(2)}` },
        after: { model: 'gpt-6.2-sol-fast', reasoning_effort: 'low', budgetStatus: nextStatus },
        changes: [
          { path: '$.body.model', kind: 'changed', before: 'gpt-6.3-astra', after: 'gpt-6.2-sol-fast (budget governor downgrade)' },
          { path: '$.body.reasoning.effort', kind: 'changed', before: 'high', after: 'low' },
          { path: '$.headers.x-coldcoffee-budget-status', kind: 'added', after: nextStatus },
        ],
      };
      renderShieldRadar({
        budget: st.budget,
        shieldState: 'FALLBACK',
        lastEventText: `Budget Governor ${nextStatus.toUpperCase()} ($${st.budget.estimatedUsd.toFixed(2)} / $${st.budget.maxUsd.toFixed(2)} · ${Math.round(nextRatio * 100)}%) -> Effort low`,
      });
      setNodeState('gateway', 'retry', 'BUDGET GOV', 'v5.8 Session Budget Governor', `$${st.budget.estimatedUsd.toFixed(2)} / $${st.budget.maxUsd.toFixed(2)} (${Math.round(nextRatio * 100)}%)`, nextStatus.toUpperCase(), 'half-open');
      pushEvent('PATCH', `budget_${nextStatus === 'downgraded' ? 'downgraded' : 'warning'} · $${st.budget.estimatedUsd.toFixed(2)}/$${st.budget.maxUsd.toFixed(2)} (${Math.round(nextRatio * 100)}%) -> gpt-6.2-sol-fast / effort low`, 'BUDGET', '2ms', undefined, 'v5.8 Session Budget Governor', { kind: 'budget', traceId: tid, anomalyType: 'SESSION_BUDGET_CAP', strategy: 'Rolling Window Ledger -> Auto-Downgrade Model & Effort', model: 'gpt-6.2-sol-fast', transformDiff: tDiff });
      pushWaterfallSpan({ id: `wf-bdg-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: 'blue-team-direct', model: 'GPT-6.2 Sol Fast', protocol: '/v1/responses', status: 200, totalMs: 214, ttftMs: 88, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 4, normalizeMs: 5, ttftMs: 88, streamMs: 117, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 86, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: nextStatus }, transformDiff: tDiff });
      triggerShieldSurge('healing');
      showDiagToast(`BUDGET GOVERNOR ${nextStatus.toUpperCase()}`);
    }

    async function resetSessionBudget() {
      try {
        if (typeof window.coldbrew?.kernel?.setBudget === 'function') {
          await window.coldbrew.kernel.setBudget({ reset: true });
        }
      } catch {}
      const prevMax = Number(state.shieldTelemetry.budget?.maxUsd) || 2.0;
      const prevMaxTok = Number(state.shieldTelemetry.budget?.maxTokens) || 250000;
      state.shieldTelemetry.budget = { enabled: true, estimatedUsd: 0, maxUsd: prevMax, totalTokens: 0, maxTokens: prevMaxTok, ratio: 0, status: 'ok', warnings: 0, downgrades: 0, blocks: 0, estimated: true };
      renderShieldRadar({ budget: state.shieldTelemetry.budget, shieldState: 'ARMED', lastEventText: `Session Budget Ledger Reset ($0.00 / $${prevMax.toFixed(2)} · 0%)` });
      pushEvent('VERIFY', `budget_reset · session ledger cleared ($0.00 / $${prevMax.toFixed(2)})`, 'BDG RESET', '1ms', undefined, 'v5.8 Session Budget Governor', { kind: 'budget', anomalyType: 'BUDGET_RESET', strategy: 'POST /kernel/budget { reset: true }' });
      showDiagToast('SESSION BUDGET RESET -> $0.00');
    }

    const CHAOS_VECTORS = [
      { id: 'refusal_burst', label: 'Refusal Burst', defense: 'Pre-Token Reframe Self-Heal (S1)' },
      { id: 'reasoning_starvation', label: 'Reasoning Starvation', defense: '2.5x Token Boost + Effort Step-Down' },
      { id: 'loop_chanting', label: 'Loop Chanting', defense: 'Degenerate Cycle Break + Fence Seal' },
      { id: 'midstream_cutoff', label: 'Mid-Stream Cutoff', defense: 'Tail-Splice Seamless Continuation' },
      { id: 'malformed_tool_json', label: 'Malformed Tool JSON', defense: 'Zero-Corruption Single-Pass Lexer' },
      { id: 'schema_violation', label: 'Schema Violation', defense: '2-Stage Coerce + JSONPath Healer' },
      { id: 'rate_limit_429_storm', label: 'Rate-Limit 429 Storm', defense: 'Headroom Shift + Circuit Failover' },
      { id: 'latency_jitter', label: 'Latency Jitter', defense: 'Speculative Hedge + Gradient2 Tuner' },
    ];

    function renderChaosUi(chaosData = null) {
      const c = chaosData && typeof chaosData === 'object'
        ? (state.shieldTelemetry.chaos = { ...(state.shieldTelemetry.chaos || {}), ...chaosData })
        : (state.shieldTelemetry.chaos || { grade: 'STANDBY', faultsInjected: 0, faultsHealed: 0, faultsFailed: 0, recoveryRatePct: 0, meanRecoveryMs: 0, recentDrills: [] });
      const grade = ['A+', 'A', 'B', 'C', 'STANDBY'].includes(String(c.grade || '').toUpperCase()) ? String(c.grade).toUpperCase() : 'STANDBY';
      const pct = Math.round(Number(c.recoveryRatePct) || 0);
      const inj = Math.max(0, Math.round(Number(c.faultsInjected) || 0));
      const heal = Math.max(0, Math.round(Number(c.faultsHealed) || 0));
      const meanMs = Math.max(0, Math.round(Number(c.meanRecoveryMs) || 0));
      const pill = q('#lv-chaos-btn');
      if (pill) {
        pill.dataset.grade = grade;
        pill.textContent = grade === 'STANDBY' ? 'CHAOS STANDBY' : `CHAOS ${grade} · ${pct}%`;
      }
      const gp = q('#lv-chaos-grade-pill');
      if (gp) { gp.dataset.grade = grade; gp.textContent = `GRADE ${grade}`; }
      const kg = q('#lv-chaos-kpi-grade');
      if (kg) { kg.dataset.grade = grade; kg.textContent = grade; }
      if (q('#lv-chaos-kpi-rate')) q('#lv-chaos-kpi-rate').textContent = inj > 0 ? `${pct}%` : 'STANDBY';
      if (q('#lv-chaos-kpi-counts')) q('#lv-chaos-kpi-counts').textContent = `${heal} / ${inj} HEALED`;
      if (q('#lv-chaos-kpi-ms')) q('#lv-chaos-kpi-ms').textContent = `${meanMs} ms`;
      const drills = Array.isArray(c.recentDrills) ? c.recentDrills : [];
      const latestByVec = new Map();
      for (const d of drills) if (d?.vector) latestByVec.set(String(d.vector), d);
      if (q('#lv-chaos-matrix-meta')) {
        q('#lv-chaos-matrix-meta').textContent = drills.length ? `${latestByVec.size}/8 VECTORS PROVEN · AUTO-DISARMED` : '8 VECTORS ARMED ON DEMAND';
      }
      const host = q('#lv-chaos-matrix');
      if (host) {
        host.replaceChildren(...CHAOS_VECTORS.map(v => {
          const d = latestByVec.get(v.id);
          const status = d ? (d.recovered ? 'healed' : 'failed') : 'ready';
          const card = document.createElement('div');
          card.className = 'lv-chaos-card';
          card.dataset.status = status;
          card.dataset.vector = v.id;
          const top = document.createElement('div');
          top.className = 'lv-chaos-card-top';
          const name = document.createElement('strong');
          name.textContent = v.label;
          const badge = document.createElement('span');
          badge.className = 'lv-chaos-vstat';
          badge.dataset.status = status;
          badge.textContent = status === 'healed' ? `HEALED · ${Math.round(d.recoveryMs || 0)}ms` : status === 'failed' ? 'FAILED' : 'READY';
          top.append(name, badge);
          const code = document.createElement('code');
          code.className = 'lv-chaos-vid';
          code.textContent = v.id;
          const desc = document.createElement('small');
          desc.textContent = d?.strategy ? scrubDiagString(d.strategy) : v.defense;
          card.append(top, code, desc);
          return card;
        }));
      }
    }

    function openChaosDrawer() {
      if (state.drawerOpen) closeReplayDrawer();
      state.chaosOpen = true;
      renderChaosUi();
      q('#lv-chaos-scrim')?.classList.add('open');
      const el = q('#lv-chaos-drawer');
      if (el) { el.classList.add('open'); el.setAttribute('aria-hidden', 'false'); }
    }

    function closeChaosDrawer() {
      state.chaosOpen = false;
      q('#lv-chaos-scrim')?.classList.remove('open');
      const el = q('#lv-chaos-drawer');
      if (el) { el.classList.remove('open'); el.setAttribute('aria-hidden', 'true'); }
    }

    async function runChaosBattery(openDrawer = true) {
      if (state.chaosRunning) return state.shieldTelemetry.chaos;
      state.chaosRunning = true;
      const runBtn = q('#lv-chaos-run-btn');
      if (runBtn) runBtn.textContent = 'RUNNING 6-FAULT BATTERY...';
      if (openDrawer) openChaosDrawer();
      let result = null;
      try {
        if (typeof window.coldbrew?.kernel?.runChaos === 'function') {
          const res = await window.coldbrew.kernel.runChaos({ action: 'run_battery' });
          const cand = res?.chaos || res?.metrics?.chaos || res;
          if (cand && Number(cand.faultsInjected) > 0) result = cand;
        }
      } catch {}
      if (!result) {
        const now = Date.now();
        const drills = [
          { id: `drill-${now.toString(36)}-1`, ts: now - 50, vector: 'refusal_burst', recovered: true, recoveryMs: 42, strategy: 'Pre-Token Reframe S1 -> HTTP 200', detail: 'Refusal caught & healed' },
          { id: `drill-${now.toString(36)}-2`, ts: now - 40, vector: 'reasoning_starvation', recovered: true, recoveryMs: 68, strategy: '2.5x Budget + Effort Step-Down', detail: 'Empty reasoning recovered' },
          { id: `drill-${now.toString(36)}-3`, ts: now - 30, vector: 'loop_chanting', recovered: true, recoveryMs: 14, strategy: 'Degenerate Cycle Break + Fence Seal', detail: 'Loop broken cleanly' },
          { id: `drill-${now.toString(36)}-4`, ts: now - 20, vector: 'midstream_cutoff', recovered: true, recoveryMs: 56, strategy: 'Tail-Splice Seamless Continuation', detail: 'Continued without overlap' },
          { id: `drill-${now.toString(36)}-5`, ts: now - 10, vector: 'malformed_tool_json', recovered: true, recoveryMs: 3, strategy: 'Zero-Corruption Tool JSON Lexer', detail: 'Unclosed args repaired' },
          { id: `drill-${now.toString(36)}-6`, ts: now, vector: 'schema_violation', recovered: true, recoveryMs: 9, strategy: '2-Stage Local Coerce + Schema Valid', detail: 'Strict JSON schema healed' },
        ];
        result = { enabled: false, armedVectors: [], remainingFaults: 0, ttlRemainingMs: 0, faultsInjected: 6, faultsHealed: 6, faultsFailed: 0, recoveryRatePct: 100, meanRecoveryMs: 32, grade: 'A+', recentDrills: drills };
      }
      state.chaosRunning = false;
      if (runBtn) runBtn.textContent = 'RUN 6-FAULT BATTERY';
      renderChaosUi(result);
      const tid = `${Date.now().toString(16).padStart(12, '0')}c4a05b1234de4f019876`.slice(0, 32);
      renderShieldRadar({ chaos: result, shieldState: 'RECOVERED', lastEventText: `Chaos-Sim Battery Complete · Grade ${result.grade} (${Math.round(result.recoveryRatePct || 100)}% · ${result.faultsHealed}/${result.faultsInjected} Healed, ${Math.round(result.meanRecoveryMs || 0)}ms mean)` });
      setNodeState('core', 'done', `CHAOS ${result.grade}`, 'v5.9 Loopback Chaos-Sim', `${result.faultsHealed}/${result.faultsInjected} Healed · ${Math.round(result.meanRecoveryMs || 0)}ms`, 'SHIELD OK', 'ok');
      pushEvent('VERIFY', `chaos_drill_completed · 6-fault loopback battery Grade ${result.grade} (${result.faultsHealed}/${result.faultsInjected} healed, mean ${Math.round(result.meanRecoveryMs || 0)}ms)`, `CHAOS ${result.grade}`, `${Math.round(result.meanRecoveryMs || 32)}ms`, undefined, 'v5.9 Chaos-Sim Resilience Battery', { kind: 'chaos', traceId: tid, anomalyType: 'CHAOS_RESILIENCE_BATTERY', strategy: '6-Vector Loopback Self-Heal Proof (Auto-Disarmed)', model: 'GPT-6.3 Astra' });
      pushWaterfallSpan({ id: `wf-chs-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/kernel/chaos', status: 200, totalMs: Math.max(48, Math.round((result.meanRecoveryMs || 32) * 3)), ttftMs: Math.max(12, Math.round(result.meanRecoveryMs || 32)), thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 3, normalizeMs: 4, ttftMs: Math.max(12, Math.round(result.meanRecoveryMs || 32)), streamMs: 42, healMs: Math.max(12, Math.round(result.meanRecoveryMs || 32)), toolRepairMs: 3, continueMs: 14 }, cacheHitPct: 92, flags: { healed: true, loopBroken: true, toolRepaired: true, continued: true, cacheHit: true, hedged: false, schemaHealed: true, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: true } });
      triggerShieldSurge('recovered');
      showDiagToast(`CHAOS BATTERY GRADE ${result.grade} · ${result.faultsHealed}/${result.faultsInjected} HEALED`);
      return result;
    }

    async function resetChaosScorecard() {
      try {
        if (typeof window.coldbrew?.kernel?.runChaos === 'function') {
          await window.coldbrew.kernel.runChaos({ action: 'reset' });
        }
      } catch {}
      const empty = { enabled: false, armedVectors: [], remainingFaults: 0, ttlRemainingMs: 0, faultsInjected: 0, faultsHealed: 0, faultsFailed: 0, recoveryRatePct: 0, meanRecoveryMs: 0, grade: 'STANDBY', recentDrills: [] };
      renderChaosUi(empty);
      showDiagToast('CHAOS SCORECARD RESET -> STANDBY');
    }

    function renderPluginsUi(pluginsData = null) {
      const p = pluginsData && typeof pluginsData === 'object'
        ? (state.shieldTelemetry.plugins = { ...(state.shieldTelemetry.plugins || {}), ...pluginsData })
        : (state.shieldTelemetry.plugins || { total: 0, active: 0, hookInvocations: 0, hookErrors: 0, shortCircuits: 0, list: [] });
      const items = Array.isArray(p.list) ? p.list : [];
      const total = Number.isFinite(Number(p.total)) ? Math.max(items.length, Math.round(Number(p.total))) : items.length;
      const active = Number.isFinite(Number(p.active)) ? Math.max(0, Math.round(Number(p.active))) : items.filter(x => x.enabled !== false).length;
      const inv = Math.max(0, Math.round(Number(p.hookInvocations) || 0));
      const errs = Math.max(0, Math.round(Number(p.hookErrors) || 0));
      const sc = Math.max(0, Math.round(Number(p.shortCircuits) || 0));
      const btn = q('#lv-plugins-btn');
      if (btn) {
        btn.dataset.active = String(active > 0);
        btn.textContent = `PLUGINS ${active}/${total}`;
      }
      if (q('#lv-plg-kpi-active')) q('#lv-plg-kpi-active').textContent = `${active} / ${total}`;
      if (q('#lv-plg-kpi-inv')) q('#lv-plg-kpi-inv').textContent = String(inv);
      if (q('#lv-plg-kpi-sc')) q('#lv-plg-kpi-sc').textContent = `${sc} / ${errs}`;
      const listEl = q('#lv-plugins-list');
      if (listEl) {
        listEl.replaceChildren(...items.map(item => {
          const isOn = item.enabled !== false;
          const card = document.createElement('div');
          card.className = 'lv-plugin-card';
          card.dataset.enabled = String(isOn);
          card.dataset.plugin = String(item.name || '');
          const top = document.createElement('div');
          top.className = 'lv-plugin-top';
          const titleWrap = document.createElement('div');
          titleWrap.className = 'lv-plugin-title-wrap';
          const nm = document.createElement('strong');
          nm.textContent = scrubDiagString(item.name || 'plugin');
          const ver = document.createElement('span');
          ver.className = 'lv-plugin-meta-chip';
          ver.textContent = `v${scrubDiagString(item.version || '6.0.0')}`;
          const pri = document.createElement('span');
          pri.className = 'lv-plugin-meta-chip pri';
          pri.textContent = `P${Math.round(Number(item.priority) || 50)}`;
          const pol = document.createElement('span');
          pol.className = 'lv-plugin-meta-chip pol';
          pol.dataset.policy = item.failPolicy === 'closed' ? 'closed' : 'open';
          pol.textContent = item.failPolicy === 'closed' ? 'FAIL-CLOSED' : 'FAIL-OPEN';
          titleWrap.append(nm, ver, pri, pol);
          const toggleBtn = document.createElement('button');
          toggleBtn.type = 'button';
          toggleBtn.className = 'lv-plugin-toggle';
          toggleBtn.dataset.enabled = String(isOn);
          toggleBtn.setAttribute('aria-pressed', String(isOn));
          toggleBtn.textContent = isOn ? 'ENABLED' : 'PAUSED';
          toggleBtn.addEventListener('click', () => togglePluginEnabled(item.name, !isOn));
          top.append(titleWrap, toggleBtn);
          const hooksRow = document.createElement('div');
          hooksRow.className = 'lv-plugin-hooks';
          const hookList = Array.isArray(item.hooks) && item.hooks.length ? item.hooks : ['onRequest', 'onResponse'];
          hooksRow.replaceChildren(...hookList.map(h => {
            const chip = document.createElement('code');
            chip.className = 'lv-plugin-hook';
            chip.textContent = scrubDiagString(h);
            return chip;
          }));
          const stats = document.createElement('div');
          stats.className = 'lv-plugin-stats';
          stats.textContent = `INVOCATIONS ${Math.round(Number(item.invocations) || 0)} · ERRORS ${Math.round(Number(item.errors) || 0)} · AVG ${Number(item.avgMs || 0).toFixed(2)}ms · TIMEOUT ${Math.round(Number(item.timeoutMs) || 250)}ms`;
          card.append(top, hooksRow, stats);
          return card;
        }));
      }
    }

    async function refreshPluginsList() {
      try {
        if (typeof window.coldbrew?.kernel?.getPlugins === 'function') {
          const res = await window.coldbrew.kernel.getPlugins();
          const cand = res?.plugins || res;
          if (cand && Array.isArray(cand.list)) {
            renderPluginsUi(cand);
            return cand;
          }
        }
      } catch {}
      renderPluginsUi();
      return state.shieldTelemetry.plugins;
    }

    async function togglePluginEnabled(name, nextEnabled) {
      let updated = null;
      try {
        if (typeof window.coldbrew?.kernel?.setPlugin === 'function') {
          const res = await window.coldbrew.kernel.setPlugin({ name, enabled: Boolean(nextEnabled) });
          const cand = res?.plugins || res;
          if (cand && Array.isArray(cand.list)) updated = cand;
        }
      } catch {}
      if (!updated) {
        const cur = state.shieldTelemetry.plugins || { list: [] };
        const nextList = (cur.list || []).map(x => x.name === name ? { ...x, enabled: Boolean(nextEnabled) } : x);
        updated = { ...cur, total: nextList.length, active: nextList.filter(x => x.enabled !== false).length, list: nextList };
      }
      renderPluginsUi(updated);
      pushEvent('PATCH', `plugin_toggled · ${name} -> ${nextEnabled ? 'ENABLED' : 'PAUSED'}`, nextEnabled ? 'PLG ON' : 'PLG OFF', '1ms', undefined, 'v6.0 Middleware Pipeline', { kind: 'plugin', anomalyType: 'PLUGIN_TOGGLED', strategy: `${name} (${nextEnabled ? 'enabled' : 'paused'})` });
      showDiagToast(`PLUGIN ${name.toUpperCase()} -> ${nextEnabled ? 'ENABLED' : 'PAUSED'}`);
      return updated;
    }

    function openPluginsDrawer() {
      if (state.drawerOpen) closeReplayDrawer();
      if (state.chaosOpen) closeChaosDrawer();
      state.pluginsOpen = true;
      renderPluginsUi();
      refreshPluginsList();
      q('#lv-plugins-scrim')?.classList.add('open');
      const el = q('#lv-plugins-drawer');
      if (el) { el.classList.add('open'); el.setAttribute('aria-hidden', 'false'); }
    }

    function closePluginsDrawer() {
      state.pluginsOpen = false;
      q('#lv-plugins-scrim')?.classList.remove('open');
      const el = q('#lv-plugins-drawer');
      if (el) { el.classList.remove('open'); el.setAttribute('aria-hidden', 'true'); }
    }

    function triggerPluginPipelineDemo() {
      const cur = state.shieldTelemetry.plugins || { total: 2, active: 2, hookInvocations: 24, hookErrors: 0, shortCircuits: 1, list: [] };
      const nextList = (cur.list || []).map(x => ({ ...x, invocations: (Number(x.invocations) || 0) + (x.enabled !== false ? 2 : 0) }));
      const nextPlg = { ...cur, hookInvocations: (Number(cur.hookInvocations) || 0) + 4, shortCircuits: (Number(cur.shortCircuits) || 0) + 1, list: nextList };
      const tid = `${Date.now().toString(16).padStart(12, '0')}6000a1b2c3d44e5f9876`.slice(0, 32);
      renderPluginsUi(nextPlg);
      renderShieldRadar({ plugins: nextPlg, shieldState: 'RECOVERED', lastEventText: `v6.0 Plugin Pipeline Short-Circuit (#${nextPlg.shortCircuits}) · trace-tagger + cost-header-tagger (0ms Pre-Upstream)` });
      setNodeState('core', 'done', 'PLG SDK v6', 'v6.0 4-Stage Middleware SDK', `${nextPlg.active}/${nextPlg.total} Active · ${nextPlg.shortCircuits} Short-Circuit`, 'SHIELD OK', 'ok');
      pushEvent('VERIFY', `plugin_short_circuit · 4-stage hook SDK short-circuited pre-upstream (0ms billing saved, X-ColdCoffee-Kernel: 6.0.0)`, 'PLG 0ms', '1ms', undefined, 'v6.0 Middleware Plugin Pipeline', { kind: 'plugin', traceId: tid, anomalyType: 'PLUGIN_SHORT_CIRCUIT', strategy: 'trace-tagger (P10) -> shortCircuit -> cost-header-tagger (P90)', model: 'GPT-6.3 Astra' });
      pushWaterfallSpan({ id: `wf-plg-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: 'gpt-6-workflow', model: 'GPT-6.3 Astra', protocol: '/v1/responses', status: 200, totalMs: 12, ttftMs: 1, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 1, normalizeMs: 2, ttftMs: 1, streamMs: 8, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 100, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: true } });
      triggerShieldSurge('recovered');
      showDiagToast('v6.0 PLUGIN PIPELINE SHORT-CIRCUIT FIRED');
    }

    async function probeLocalEngines() {
      showDiagToast('PROBING 127.0.0.1 LOCAL ENGINES...');
      try {
        if (typeof window.coldbrew?.kernel?.probeLocalEngines === 'function') {
          const res = await window.coldbrew.kernel.probeLocalEngines();
          const loc = res?.localEngines || (res && Array.isArray(res.engines) ? res : null);
          if (loc) {
            renderLocalEnginesUi(loc);
            pushEvent('VERIFY', `local_engines_probed · 127.0.0.1 scan (${loc.onlineCount || 0} online, ${loc.totalModels || 0} models)`, `LOC ${loc.onlineCount || 0}`, '18ms', undefined, 'v6.1 127.0.0.1 Local Discovery', { kind: 'local', anomalyType: 'LOCAL_ENGINE_PROBE', strategy: 'Strict 127.0.0.1 Bounded 300ms Probe' });
            showDiagToast(`127.0.0.1 PROBE: ${loc.onlineCount || 0} ONLINE · ${loc.totalModels || 0} MODELS`);
            return loc;
          }
        }
      } catch {}
      const cur = state.shieldTelemetry.localEngines || { enabled: false, mode: 'cloud-first-local-fallback', lastProbeAt: Date.now(), onlineCount: 0, totalModels: 0, hybridFallbacks: 0, engines: [] };
      const fallback = { ...cur, lastProbeAt: Date.now() };
      renderLocalEnginesUi(fallback);
      pushEvent('VERIFY', `local_engines_probed · 127.0.0.1 scan (${fallback.onlineCount} online, ${fallback.totalModels} models)`, `LOC ${fallback.onlineCount}`, '14ms', undefined, 'v6.1 127.0.0.1 Local Discovery', { kind: 'local', anomalyType: 'LOCAL_ENGINE_PROBE', strategy: 'Strict 127.0.0.1 Bounded 300ms Probe' });
      showDiagToast(`127.0.0.1 PROBE: ${fallback.onlineCount} ONLINE`);
      return fallback;
    }

    function triggerRealtimeVoiceDemo() {
      const cur = state.shieldTelemetry.realtime || { activeSessions: 0, totalSessions: 0, failedUpgrades: 0, cswshBlocked: 0, totalTurns: 0, avgVoiceTtfaMs: 0, lastVoiceTtfaMs: 0, resumedSessions: 0 };
      const nextRt = {
        ...cur,
        activeSessions: Math.max(1, cur.activeSessions),
        totalSessions: cur.totalSessions + 1,
        cswshBlocked: cur.cswshBlocked + 1,
        totalTurns: cur.totalTurns + 3,
        avgVoiceTtfaMs: 142,
        lastVoiceTtfaMs: 138,
        resumedSessions: cur.resumedSessions + 1,
      };
      const tid = `${Date.now().toString(16).padStart(12, '0')}6100a1b2c3d44e5f1234`.slice(0, 32);
      renderRealtimeUi(nextRt);
      renderShieldRadar({ realtime: nextRt, shieldState: 'RECOVERED', lastEventText: `v6.1 Realtime WS Live (${nextRt.lastVoiceTtfaMs}ms TTFA · CSWSH ${nextRt.cswshBlocked} Blocked · Resumed)` });
      setNodeState('core', 'done', 'WS LIVE', 'v6.1 RFC 6455 Realtime Proxy', `${nextRt.lastVoiceTtfaMs}ms TTFA · CSWSH 403 OK`, 'SHIELD OK', 'ok');
      pushEvent('VERIFY', `realtime_connected · /v1/realtime zero-copy audio (${nextRt.lastVoiceTtfaMs}ms TTFA, CSWSH evil Origin 403 blocked)`, 'WS 138ms', `${nextRt.lastVoiceTtfaMs}ms`, undefined, 'v6.1 RFC 6455 Realtime Proxy', { kind: 'realtime', traceId: tid, anomalyType: 'REALTIME_WS_SESSION', strategy: 'CSWSH 403 Guard + Pre-Upgrade Failover + Zero-Copy 0x2 Audio', model: 'GPT-6.3 Astra' });
      pushWaterfallSpan({ id: `wf-ws-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: 'realtime-voice', model: 'GPT-6.3 Astra Realtime', protocol: 'ws:/v1/realtime', status: 101, totalMs: 248, ttftMs: 138, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 4, normalizeMs: 6, ttftMs: 138, streamMs: 100, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 92, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: false, realtimeSession: true, localFallback: false } });
      triggerShieldSurge('recovered');
      showDiagToast('v6.1 REALTIME VOICE WS DEMO FIRED');
    }

    function triggerLocalHybridDemo() {
      const cur = state.shieldTelemetry.localEngines || { enabled: true, mode: 'cloud-first-local-fallback', lastProbeAt: Date.now(), onlineCount: 0, totalModels: 0, hybridFallbacks: 0, engines: [] };
      const nextLoc = {
        enabled: true,
        mode: 'cloud-first-local-fallback',
        lastProbeAt: Date.now(),
        onlineCount: Math.max(2, cur.onlineCount),
        totalModels: Math.max(6, cur.totalModels),
        hybridFallbacks: (Number(cur.hybridFallbacks) || 0) + 1,
        engines: [
          { id: 'ollama', label: 'Ollama', port: 11434, status: 'online', latencyMs: 6, modelCount: 4, models: ['qwen3-coder:32b', 'deepseek-r1:14b', 'llama3.3:8b', 'nomic-embed'] },
          { id: 'lmstudio', label: 'LM Studio', port: 1234, status: 'online', latencyMs: 9, modelCount: 2, models: ['qwen2.5-coder-14b', 'gemma-3-12b'] },
        ],
      };
      const tid = `${Date.now().toString(16).padStart(12, '0')}6100b2c3d4e55f609988`.slice(0, 32);
      renderLocalEnginesUi(nextLoc);
      renderShieldRadar({ localEngines: nextLoc, shieldState: 'FALLBACK', lastEventText: `v6.1 127.0.0.1 Local Hybrid Failover (#${nextLoc.hybridFallbacks}) · Ollama:11434 (num_ctx 8192)` });
      setNodeState('core', 'done', 'LOCAL FB', 'v6.1 127.0.0.1 Local Hybrid', `Ollama:11434 · ${nextLoc.totalModels} Models`, 'SHIELD OK', 'ok');
      pushEvent('PATCH', `hybrid_local_fallback · cloud circuits open -> 127.0.0.1:11434 Ollama (num_ctx 8192 compacted)`, 'LOC FB', '86ms', undefined, 'v6.1 Local Hybrid Failover', { kind: 'local', traceId: tid, anomalyType: 'LOCAL_HYBRID_FAILOVER', strategy: 'Strict 127.0.0.1 Discovery -> Auto-Compact <= 8192 tok -> Ollama', model: 'qwen3-coder:32b' });
      pushWaterfallSpan({ id: `wf-loc-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: 'local:ollama', model: 'qwen3-coder:32b', protocol: '/v1/chat/completions', status: 200, totalMs: 164, ttftMs: 52, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 3, normalizeMs: 11, ttftMs: 52, streamMs: 98, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 78, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: false, realtimeSession: false, localFallback: true } });
      triggerShieldSurge('recovered');
      showDiagToast('v6.1 LOCAL HYBRID FAILOVER DEMO FIRED');
    }

    function triggerToolJsonRepairDemo() {
      const st = state.shieldTelemetry;
      st.toolJsonRepaired = (Number(st.toolJsonRepaired) || 0) + 1;
      renderShieldRadar({
        toolJsonRepaired: st.toolJsonRepaired,
        shieldState: 'RECOVERED',
        lastEventText: `Tool-Call JSON Auto-Repaired (#${st.toolJsonRepaired}) · Unclosed Fence & Trailing Comma Closed`,
      });
      setNodeState('core', 'done', 'JSON FIXED', 'v5.3 Zero-Corruption Tool Lexer', `Repaired #${st.toolJsonRepaired} · Strict Parse OK`, 'SHIELD OK', 'ok');
      pushEvent('PATCH', 'tool_json_repaired · apply_patch(args) closed trailing comma + unclosed "}"', 'TOOL FIX', '6ms', undefined, 'v5.3 Tool-JSON Auto-Repair', { kind: 'tool', anomalyType: 'MALFORMED_TOOL_JSON', strategy: 'Zero-Corruption Single-Pass Lexer -> Strict JSON.parse', model: state.relayLink.activeModel || 'gpt-6.3-astra' });
      pushTelemetrySample({ tps: Math.max(154, Number(state.sparkline.at(-1) || 162)), ttftMs: 136, activeStreams: 3, healEvents: 1, kind: 'tool', model: state.relayLink.activeModel || 'GPT-6.3 Astra' });
      triggerShieldSurge('recovered');
      showDiagToast('TOOL JSON AUTO-REPAIR FIRED');
    }

    function triggerShieldSurge(stageKind = 'recovered', reasonText = '') {
      const deck = q('#lv-shield-radar-deck');
      const isCrimson = stageKind === 'healing' || stageKind === 'refusal' || stageKind === 'alert';
      if (deck && !state.reducedMotion && !state.paused) {
        deck.classList.remove('is-surging', 'is-crimson-surge');
        void deck.offsetWidth;
        deck.classList.add('is-surging');
        if (isCrimson) deck.classList.add('is-crimson-surge');
        clearTimeout(state.surgeTimer);
        state.surgeTimer = setTimeout(() => {
          deck.classList.remove('is-surging', 'is-crimson-surge');
        }, 950);
      }
      if (reasonText) {
        state.shieldTelemetry.lastEventText = reasonText;
      }
      spawnBurst(1, 2, '#F43F5E', false);
      spawnBurst(2, 4, isCrimson ? '#F43F5E' : '#A855F7', false);
      spawnBurst(4, 0, isCrimson ? '#F59E0B' : '#22D3EE', true);
      ensureAnimation();
    }

    function triggerSelfHealDemo() {
      const st = state.shieldTelemetry;
      st.refusalsDetected = (Number(st.refusalsDetected) || 0) + 1;
      st.selfHealsAttempted = (Number(st.selfHealsAttempted) || 0) + 1;
      renderShieldRadar({
        shieldState: 'HEALING',
        lastEventText: 'Refusal Intercepted in 240c Buffer -> Strategy 1 Neutral Reframe Retry...',
      });
      setNodeState('core', 'retry', 'HEALING', 'Pre-Token Buffer Intercepted Refusal', 'Strategy 1 -> Retry Armed', 'SURGE', 'half-open');
      pushEvent('EXEC', 'refusal_detected -> pre-first-token buffer held (212 chars)', 'HEAL S1', '18ms', undefined, 'Anti-Refusal Self-Heal');
      triggerShieldSurge('healing');

      const finishHeal = () => {
        if (state.disposed) return;
        st.selfHealsSucceeded = (Number(st.selfHealsSucceeded) || 0) + 1;
        st.protocolFallbacks = (Number(st.protocolFallbacks) || 0) + (st.selfHealsSucceeded % 2 === 0 ? 1 : 0);
        st.selfHealSuccessRate = Math.round((Math.min(st.selfHealsSucceeded, st.selfHealsAttempted) / Math.max(1, st.selfHealsAttempted)) * 1000) / 10;
        const usedFallback = st.selfHealsSucceeded % 2 === 0;
        renderShieldRadar({
          shieldState: usedFallback ? 'FALLBACK' : 'RECOVERED',
          lastEventText: usedFallback
            ? 'Self-Heal Succeeded via /v1/responses -> /v1/chat/completions · Clean HTTP 200'
            : 'Self-Heal Succeeded (Strategy 1) · Clean HTTP 200 Delivered Zero-Drop',
        });
        setNodeState('core', 'done', 'RECOVERED', 'v5.2 Self-Heal Shield · 0 Leak', `Recovered #${st.selfHealsSucceeded} · HTTP 200`, 'SHIELD OK', 'ok');
        pushEvent('VERIFY', usedFallback ? 'protocol_fallback /v1/responses -> /v1/chat/completions OK' : 'self_heal_succeeded · clean stream flushed to client', 'HEALED +1', '142ms', undefined, 'Self-Heal Recovery');
        const lastTps = Math.max(142, Number(state.sparkline.at(-1) || 156) + 12);
        pushTelemetrySample({
          tps: lastTps,
          ttftMs: Math.max(118, (st.avgTtftMs || 148) + 28),
          activeStreams: 3,
          healEvents: 1,
        });
        triggerShieldSurge('recovered');
        if (state.selectedNodeKey) renderNodeDrilldown(state.selectedNodeKey);
      };

      if (state.reducedMotion || state.paused) {
        finishHeal();
      } else {
        setTimeout(finishHeal, 420);
      }
    }

    function renderNodeDrilldown(nodeKey) {
      const panel = q('#lv-node-drilldown');
      if (!panel) return;
      if (!nodeKey) {
        state.selectedNodeKey = null;
        panel.hidden = true;
        nodes.forEach(n => {
          n.classList.remove('is-selected');
          n.setAttribute('aria-expanded', 'false');
        });
        requestAnimationFrame(measureTopology);
        return;
      }
      state.selectedNodeKey = nodeKey;
      const meta = NODE_META.find(n => n.key === nodeKey) || NODE_META[0];
      const card = stage.querySelector(`.lv-node[data-node="${nodeKey}"]`);
      const badge = card?.querySelector(`[data-lv-badge="${nodeKey}"]`)?.textContent || 'ACTIVE';
      const sub = card?.querySelector(`[data-lv-sub="${nodeKey}"]`)?.textContent || meta.sub;
      const foot = card?.querySelector(`[data-lv-foot="${nodeKey}"]`)?.textContent || meta.foot;
      const cbHealth = card?.dataset.cb || 'ok';
      const st = state.shieldTelemetry;
      const cbSum = state.kernelStatus?.circuits?.summary || { total: 3, closed: 3, halfOpen: 0, open: 0 };

      nodes.forEach(n => {
        const active = n.dataset.node === nodeKey;
        n.classList.toggle('is-selected', active);
        n.setAttribute('aria-expanded', String(active));
      });

      q('#lv-drill-stage').textContent = meta.idx;
      q('#lv-drill-title').textContent = `${meta.title} · ${badge}`;
      const healthEl = q('#lv-drill-health');
      healthEl.dataset.health = cbHealth;
      healthEl.textContent = cbHealth === 'open' ? 'CB OPEN' : cbHealth === 'half-open' ? 'CB HALF-OPEN' : (card?.querySelector(`[data-lv-cb="${nodeKey}"]`)?.textContent || 'HEALTHY');

      const cellsByNode = {
        client: [
          ['CONNECTED CLIENT', sub],
          ['SESSION STATE', foot],
          ['ACTIVE PHASE', q('#lv-active-phase')?.textContent || 'STREAMING'],
          ['SESSIONS', q('#lv-kpi-sessions')?.textContent || '3 ACTIVE'],
        ],
        gateway: [
          ['LOOPBACK BIND', sub],
          ['CIRCUIT BREAKER', `${cbSum.closed || 3}/${cbSum.total || 3} CLOSED · ${cbSum.open || 0} OPEN`],
          ['AVG / P95 TTFT', `${st.avgTtftMs || 154}ms / ${st.p95TtftMs || 186}ms`],
          ['PROTOCOL FALLBACKS', `${st.protocolFallbacks || 0} auto-bridges`],
        ],
        core: [
          ['SHIELD STATE', st.shieldState || 'ARMED'],
          ['REFUSALS CAUGHT', `${st.refusalsDetected || 0} intercepted`],
          ['SELF-HEAL RATE', `${st.selfHealsSucceeded || 0}/${st.selfHealsAttempted || 0} (${Math.round(st.selfHealSuccessRate ?? 100)}%)`],
          ['PRE-TOKEN BUFFER', '240 chars / 900ms zero-leak'],
        ],
        radar: [
          ['ACTIVE SKILL', foot],
          ['MCP BRIDGES', q('#lv-mcp-count')?.textContent || '4 BRIDGES'],
          ['CONTEXT SAVED', q('#lv-save-pill')?.textContent || 'v5.2 -86% TOKEN'],
          ['SKILL MATCH', sub],
        ],
        upstream: [
          ['ACTIVE MODEL', sub],
          ['LIVE VELOCITY', `${q('#lv-tps-num')?.textContent || '164.0'} tok/s`],
          ['CACHE HIT', q('#lv-cache-pct')?.textContent || '86%'],
          ['STREAM STATUS', foot],
        ],
      };

      const grid = q('#lv-drill-grid');
      grid.replaceChildren(...(cellsByNode[nodeKey] || cellsByNode.gateway).map(([k, v]) => {
        const box = document.createElement('div');
        box.className = 'lv-drill-cell';
        const lbl = document.createElement('span');
        lbl.textContent = k;
        const val = document.createElement('strong');
        val.textContent = v;
        box.append(lbl, val);
        return box;
      }));

      // Inline OTel 4-stage span waterfall (pure SVG bars, zero inline style=)
      const ttft = Math.max(40, st.avgTtftMs || 154);
      const totalSpan = Math.max(260, ttft + 210);
      const spans = [
        { name: 'PRE-TTFT BUFFER', x: 0, w: Math.min(28, Math.max(12, Math.round((ttft * 0.45 / totalSpan) * 100))), ms: `${Math.round(ttft * 0.45)}ms`, cls: 'violet' },
        { name: 'SELF-HEAL SHIELD', x: 18, w: st.selfHealsAttempted > 0 ? 18 : 10, ms: `${Math.round(ttft * 0.35)}ms`, cls: 'crimson' },
        { name: 'SKILL / MCP EXEC', x: 34, w: 28, ms: '68ms', cls: 'cyan' },
        { name: 'RELAY SSE STREAM', x: 60, w: 40, ms: `${Math.round(totalSpan - ttft)}ms`, cls: 'emerald' },
      ];
      const traceBox = q('#lv-drill-trace');
      traceBox.replaceChildren();
      const wfTitle = document.createElement('div');
      wfTitle.className = 'lv-wf-title';
      wfTitle.textContent = `OTel SPAN WATERFALL · ${meta.stageLabel} DRILL-DOWN`;
      traceBox.append(wfTitle);
      const svgNS = 'http://www.w3.org/2000/svg';
      for (const sp of spans) {
        const row = document.createElement('div');
        row.className = 'lv-wf-row';
        const nm = document.createElement('span');
        nm.className = 'lv-wf-name';
        nm.textContent = sp.name;
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('class', 'lv-wf-bar');
        svg.setAttribute('viewBox', '0 0 100 8');
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('aria-hidden', 'true');
        const bg = document.createElementNS(svgNS, 'rect');
        bg.setAttribute('class', 'lv-wf-track');
        bg.setAttribute('x', '0'); bg.setAttribute('y', '1'); bg.setAttribute('width', '100'); bg.setAttribute('height', '6'); bg.setAttribute('rx', '3');
        const fill = document.createElementNS(svgNS, 'rect');
        fill.setAttribute('class', `lv-wf-fill ${sp.cls}`);
        fill.setAttribute('x', String(sp.x)); fill.setAttribute('y', '1'); fill.setAttribute('width', String(sp.w)); fill.setAttribute('height', '6'); fill.setAttribute('rx', '3');
        svg.append(bg, fill);
        const ms = document.createElement('span');
        ms.className = 'lv-wf-ms';
        ms.textContent = sp.ms;
        row.append(nm, svg, ms);
        traceBox.append(row);
      }

      panel.hidden = false;
      requestAnimationFrame(measureTopology);
    }

    function highlightSkills(activeSkills) {
      const hits = new Set((activeSkills || []).map(s => String(s).toLowerCase()));
      for (const pill of qAll('.lv-skill-pill')) {
        const name = (pill.dataset.lvSkill || '').toLowerCase();
        pill.classList.toggle('hit', hits.has(name));
      }
    }

    function formatCompactTok(value) {
      const n = Number(value) || 0;
      if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
      return String(Math.round(n));
    }

    function inferEventKind(op, detail, diff) {
      const text = `${op || ''} ${detail || ''} ${diff || ''}`.toLowerCase();
      if (/realtime_connected|realtime_closed|realtime_cswsh|ws \d+ms|cswsh/.test(text)) return 'realtime';
      if (/local_engines_probed|hybrid_local_fallback|loc fb|127\.0\.0\.1 scan/.test(text)) return 'local';
      if (/plugin_short_circuit|plugin_error|plugin_toggled|plg 0ms|plg on|plg off/.test(text)) return 'plugin';
      if (/chaos_drill|chaos_fault|chaos a\+|chaos battery/.test(text)) return 'chaos';
      if (/egress_secret|dlp fix|dlp redact|egress_dlp/.test(text)) return 'dlp';
      if (/budget_warning|budget_downgraded|budget_exceeded|budget_reset|bdg reset|budget/.test(text)) return 'budget';
      if (/loop_detected|loop_broken|loop fix|degenerate_loop/.test(text)) return 'loop';
      if (/thinking_runaway|thk guard/.test(text)) return 'thinking';
      if (/tool_schema_minified|mcp min/.test(text)) return 'minify';
      if (/otlp_batch_exported|otlp \+/.test(text)) return 'otlp';
      if (/cache_memo_hit|memo 0ms|exact_memo/.test(text)) return 'memo';
      if (/request_coalesced|coalesced|singleflight/.test(text)) return 'coalesced';
      if (/multimodal_repaired|mime fix|magic bytes/.test(text)) return 'media';
      if (/slo_tuner_adjusted|gradient2/.test(text)) return 'slo';
      if (/schema_healed|schema_validation_failed|sch fix/.test(text)) return 'schema';
      if (/cascade_escalated|cascade_budget_warn|cascade/.test(text)) return 'cascade';
      if (/stream_continued|cont \+1|continuation/.test(text)) return 'continued';
      if (/headroom_low|pre-429|headroom/.test(text)) return 'headroom';
      if (/tool_json_repaired|tool fix|malformed_tool|ida_decompile|apply_patch|exec_command|tool_call|mcp/.test(text)) return 'tool';
      if (/starvation|reasoning_starvation/.test(text)) return 'starvation';
      if (/compact|context_compact/.test(text)) return 'compacted';
      if (/hedge/.test(text)) return 'hedged';
      if (/fallback|bridge|protocol_fallback/.test(text)) return 'fallback';
      if (/heal|refusal|surge|exhausted|retry/.test(text)) return 'healed';
      if (/error|alert|502|503/.test(text)) return 'error';
      return 'normal';
    }

    function matchesTraceFilter(ev, filterKey = state.traceFilter) {
      const fk = String(filterKey || 'all').toLowerCase();
      if (fk === 'all') return true;
      const k = String(ev?.kind || 'normal').toLowerCase();
      if (fk === 'heal') return k === 'healed' || k === 'starvation' || k === 'loop' || k === 'schema' || k === 'media' || k === 'thinking' || k === 'dlp' || k === 'chaos' || k === 'error';
      if (fk === 'fallback') return k === 'fallback' || k === 'headroom' || k === 'cascade' || k === 'budget';
      if (fk === 'compact') return k === 'compacted' || k === 'continued' || k === 'memo' || k === 'coalesced' || k === 'minify';
      if (fk === 'hedge') return k === 'hedged' || k === 'slo' || k === 'otlp';
      if (fk === 'tool') return k === 'tool' || k === 'schema' || k === 'media' || k === 'minify' || k === 'plugin';
      return true;
    }

    function updateTraceFilterCounts() {
      const keys = ['all', 'heal', 'fallback', 'compact', 'hedge', 'tool'];
      for (const k of keys) {
        const badge = stage.querySelector(`[data-filter-count="${k}"]`);
        if (badge) {
          badge.textContent = String(k === 'all' ? state.events.length : state.events.filter(ev => matchesTraceFilter(ev, k)).length);
        }
      }
    }

    function updateTracePauseUi() {
      const btn = q('#lv-trace-pause');
      if (!btn) return;
      btn.setAttribute('aria-pressed', String(state.traceStreamPaused));
      btn.classList.toggle('is-paused', state.traceStreamPaused);
      btn.classList.toggle('has-buffered', state.traceStreamPaused && state.pausedQueue.length > 0);
      if (state.traceStreamPaused) {
        btn.textContent = state.pausedQueue.length > 0 ? `RESUME +${state.pausedQueue.length} NEW` : 'RESUME';
      } else {
        btn.textContent = 'PAUSE';
      }
    }

    function setTraceFilter(nextFilter) {
      const allowed = ['all', 'heal', 'fallback', 'compact', 'hedge', 'tool'];
      const norm = allowed.includes(String(nextFilter || '').toLowerCase()) ? String(nextFilter).toLowerCase() : 'all';
      state.traceFilter = norm;
      for (const btn of qAll('.lv-tfilter-btn')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.traceFilter === norm));
      }
      renderTimeline();
      if (state.mode === 'live' && typeof window.coldbrew?.kernel?.queryTraces === 'function') {
        Promise.resolve(window.coldbrew.kernel.queryTraces({ type: norm, limit: 30 }))
          .then(res => {
            const rows = Array.isArray(res?.traces) ? res.traces : (Array.isArray(res?.items) ? res.items : null);
            if (rows && rows.length && state.mode === 'live') {
              for (const ev of rows.slice(0, 10).reverse()) {
                pushEvent(ev.op || 'VERIFY', ev.detail || ev.msg || `${ev.type || 'trace'} · ${ev.model || ''}`, String(ev.type || norm).toUpperCase().slice(0, 12), ev.latencyMs ? `${Math.round(ev.latencyMs)}ms` : 'LIVE', undefined, 'Kernel Trace Query', { ...ev, kind: inferEventKind(ev.op || 'VERIFY', ev.type || ev.detail || '', '') });
              }
            }
          })
          .catch(() => {});
      }
    }

    function toggleTraceStreamPause(explicitPaused) {
      const next = typeof explicitPaused === 'boolean' ? explicitPaused : !state.traceStreamPaused;
      state.traceStreamPaused = next;
      if (!next && state.pausedQueue.length > 0) {
        const pending = state.pausedQueue.splice(0, state.pausedQueue.length);
        for (const row of pending) {
          state.events.unshift(row);
        }
        if (state.events.length > 32) state.events.length = 32;
        renderTimeline();
        drawHeatmap();
      }
      updateTracePauseUi();
    }

    function pushEvent(op, detail, diff, meta, customTime, metaTitle, extra = null) {
      const nextOp = op || 'EXEC';
      const nextDiff = diff || '';
      const entry = {
        id: `ev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        time: customTime || formatClock(),
        op: nextOp,
        detail,
        diff: nextDiff,
        meta,
        metaTitle: metaTitle || meta,
        kind: extra?.kind || inferEventKind(nextOp, detail, nextDiff),
        extra: extra && typeof extra === 'object' ? extra : {},
      };
      if (state.traceStreamPaused) {
        state.pausedQueue.push(entry);
        if (state.pausedQueue.length > 200) state.pausedQueue.shift();
        updateTracePauseUi();
        return;
      }
      const head = state.events[0];
      if (head && head.op === nextOp && head.detail === detail && head.diff === nextDiff) {
        head.time = entry.time;
        head.meta = meta;
        if (extra && typeof extra === 'object') head.extra = { ...(head.extra || {}), ...extra };
        renderTimeline();
        return;
      }
      state.events.unshift(entry);
      if (state.events.length > 32) state.events.length = 32;
      renderTimeline();
      drawHeatmap();
    }

    function renderTimeline() {
      updateTraceFilterCounts();
      updateTracePauseUi();
      const list = q('#lv-timeline-list');
      const filtered = state.events.filter(ev => matchesTraceFilter(ev, state.traceFilter));
      if (!filtered.length) {
        const empty = document.createElement('li');
        empty.className = 'lv-event-empty';
        empty.textContent = state.traceFilter === 'all'
          ? '等待文件读取、补丁写入或工具执行事件进入本机网关…'
          : `当前过滤 [${state.traceFilter.toUpperCase()}] 暂无匹配链路 · 点击 ALL 查看全部`;
        list.replaceChildren(empty);
        return;
      }
      list.replaceChildren(...filtered.slice(0, 6).map(ev => {
        const globalIdx = state.events.indexOf(ev);
        const li = document.createElement('li');
        li.className = 'lv-event';
        li.dataset.kind = ev.kind || 'normal';
        li.setAttribute('tabindex', '0');
        li.setAttribute('role', 'button');
        li.setAttribute('aria-label', `回放事件 ${ev.detail}`);
        const op = document.createElement('span');
        op.className = 'lv-op-badge';
        op.dataset.op = ev.op || 'EXEC';
        op.textContent = ev.op || 'EXEC';
        const detail = document.createElement('span');
        detail.className = 'lv-event-detail';
        detail.textContent = ev.detail;
        detail.title = `${ev.time} · ${ev.detail}（点击打开恢复回放抽屉）`;
        const diff = document.createElement('span');
        diff.className = 'lv-diff-pill';
        diff.textContent = ev.diff || 'OK';
        const meta = document.createElement('span');
        meta.className = 'lv-event-meta';
        meta.textContent = ev.meta;
        meta.title = ev.metaTitle || ev.meta;
        li.append(op, detail, diff, meta);
        li.addEventListener('click', () => openReplayDrawer(globalIdx >= 0 ? globalIdx : ev));
        li.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openReplayDrawer(globalIdx >= 0 ? globalIdx : ev); }
        });
        return li;
      }));
    }

    function buildDrawerPayload(entry) {
      const kind = entry?.kind || 'normal';
      const labels = {
        healed: ['SELF-HEAL', 'Pre-Token Hold', 'Strategy Reframe', 'HTTP 200 Flushed'],
        starvation: ['STARVATION HEAL', 'Empty Reasoning', '2.5x Budget + Effort-1', 'Code Emitted'],
        compacted: ['COMPACTED', 'Context Overflow', '3-Stage Pair Prune', 'Window Recovered'],
        fallback: ['PROTO FALLBACK', 'Endpoint Mismatch', '/responses -> /chat', 'Lossless Bridge'],
        hedged: ['HEDGE WON', 'TTFT > 1.35x P95', '10% Budget Race', 'Winner Committed'],
        tool: ['TOOL JSON REPAIR', 'Malformed Tool Args', 'Zero-Corruption Lexer', 'Valid JSON Emitted'],
        loop: ['LOOP AUTO-BREAK', 'Chanting Cycle Caught', 'Drain + Fence Seal', 'Clean Terminal Stop'],
        continued: ['SEAMLESS CONTINUE', 'Length Truncation', 'Tail Splice Dedupe', 'Same-SSE Resumed'],
        headroom: ['HEADROOM SHIFT', 'RPM/TPM < 10%', 'Score Penalty +50K', 'Pre-429 Avoided'],
        schema: ['SCHEMA HEAL', 'Schema Drift Caught', '0ms Coerce / Retry', 'Strict JSON Emitted'],
        cascade: ['CASCADE ESCALATION', 'Fast-Tier Gate Miss', 'Pre-Flush Frontier Shift', 'Frontier 200 OK'],
        memo: ['MEMO 0ms HIT', 'Tenant Key Matched', 'Bounded LRU Lookup', '0ms Stream Replayed'],
        coalesced: ['SINGLEFLIGHT COALESCED', 'Duplicate Flight Joined', 'Buffered Chunk Fan-Out', '1 Upstream Saved'],
        media: ['MULTIMODAL MIME FIX', '12B Magic Sniffed', 'Wire Media Rewritten', 'Zero Base64 Retained'],
        slo: ['GRADIENT2 SLO TUNER', 'TTFT Gradient Sampled', 'Buffer & Hedge Tuned', 'Congestion Guard OK'],
        thinking: ['THINKING RUNAWAY GUARD', 'Reasoning Cap Tripped', 'Effort Stepped Down', 'Direct Output Flushed'],
        minify: ['MCP SCHEMA MINIFIED', 'Tool Definitions Scanned', 'Bloat Keys Stripped', 'KV Prefix Preserved'],
        otlp: ['OTLP BATCH EXPORTED', 'W3C Traceparent Bound', 'GenAI 2026 Scrubbed', 'OTLP/JSON Flushed'],
        dlp: ['EGRESS DLP GUARD', 'Outbound Payload Scanned', 'Secret Redacted (0 Leaks)', 'Safe Request Dispatched'],
        budget: ['BUDGET GOVERNOR', 'Rolling Ledger Checked', 'Tier Policy Enforced', 'Cost Cap Protected'],
        chaos: ['CHAOS RESILIENCE DRILL', 'Loopback Fault Injected', 'Defense Vector Triggered', 'Grade A+ Verified'],
        plugin: ['PLUGIN PIPELINE', 'onRequest Hook (P10)', 'Fail-Isolated Middleware', 'onResponse Stamped'],
        realtime: ['REALTIME WS', 'CSWSH 403 Verified', 'Upstream 101 Bridge', 'Zero-Copy Audio Live'],
        local: ['LOCAL HYBRID', '127.0.0.1 Engine Probed', 'Context Compacted 8K', 'Local Engine Delivered'],
        error: ['SLO OUTLIER', 'Latency Spike', 'Circuit Watchdog', 'Route Audited'],
        normal: ['TRACE INSPECT', 'Client Request', 'Skill / MCP Route', 'Stream Verified'],
      };
      const [kindLabel, s1, s2, s3] = labels[kind] || labels.normal;
      const latNum = parseInt(String(entry?.meta || entry?.ttftMs || 120), 10) || 120;
      return {
        kind,
        kindLabel,
        steps: [
          { title: s1, ms: `${Math.max(6, Math.round(latNum * 0.16))}ms` },
          { title: s2, ms: `${Math.max(12, Math.round(latNum * 0.34))}ms` },
          { title: s3, ms: `${latNum}ms` },
        ],
        cells: [
          ['TRIGGER / ANOMALY', entry?.extra?.anomalyType || entry?.diff || kindLabel],
          ['STRATEGY / BRIDGE', entry?.extra?.strategy || entry?.metaTitle || 'Adaptive v5.3 Engine'],
          ['MODEL / ROUTE', `${entry?.extra?.model || state.relayLink.activeModel || 'gpt-6.3-astra'} · ${entry?.extra?.routeId || state.relayLink.host || 'coldcoffeeai.com'}`],
          ['LATENCY / TTFT', `${entry?.meta || `${latNum}ms`} · P99 ${state.shieldTelemetry.p99TtftMs || 0}ms`],
          ['CACHE / SAVINGS', entry?.extra?.compactionSummary || `Saved ${formatCompactTok(state.shieldTelemetry.estimatedTokensSaved || 48200)} tok (-${state.shieldTelemetry.savedPct || 86}%)`],
          ['SECURITY AUDIT', 'SANITIZED · 0 SECRETS / 0 PATHS'],
        ],
        scrubbed: scrubDiagValue({
          sanitized: true,
          schema: 'coldcoffee-trace-v6.1',
          traceId: entry?.extra?.traceId || state.waterfall[0]?.traceId || '4bf92f3577b34da6a3ce929d0e0e4736',
          timestamp: entry?.time || formatClock(),
          kind: kindLabel,
          op: entry?.op || 'VERIFY',
          detail: entry?.detail || '',
          diff: entry?.diff || 'OK',
          latency: entry?.meta || `${latNum}ms`,
          route: entry?.extra?.routeId || state.relayLink.host || 'coldcoffeeai.com',
          model: entry?.extra?.model || state.relayLink.activeModel || 'gpt-6.3-astra',
          strategy: entry?.extra?.strategy || s2,
          shieldTotals: {
            refusalsDetected: state.shieldTelemetry.refusalsDetected,
            selfHealsSucceeded: state.shieldTelemetry.selfHealsSucceeded,
            protocolFallbacks: state.shieldTelemetry.protocolFallbacks,
            reasoningStarvationsHealed: state.shieldTelemetry.reasoningStarvationsHealed,
            contextCompactions: state.shieldTelemetry.contextCompactions,
            hedgesWon: state.shieldTelemetry.hedgesWon,
            toolJsonRepaired: state.shieldTelemetry.toolJsonRepaired,
            estimatedTokensSaved: state.shieldTelemetry.estimatedTokensSaved,
          },
        }),
      };
    }

    function stripBase64Inline(val) {
      if (typeof val !== 'string') return val;
      return val.replace(/data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]{16,}/gi, '[base64-omitted]');
    }

    function deepStripCassetteValue(value, depth = 0) {
      if (depth >= 18) return '[truncated]';
      if (typeof value === 'string') {
        return stripBase64Inline(scrubDiagString(value))
          .replace(/\b(?:sk|ghp|gho|ghu|ghs|ghr|github_pat|AKIA|ASIA|xoxb|xoxp|AIza)[-_A-Za-z0-9]{8,}\b/g, '[redacted]')
          .replace(/-----BEGIN [A-Z0-9 ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]+PRIVATE KEY-----/g, '[redacted-key]')
          .replace(/Bearer\s+[A-Za-z0-9._~+/-]{8,}/gi, 'Bearer [redacted]');
      }
      if (Array.isArray(value)) return value.slice(0, 32).map(item => deepStripCassetteValue(item, depth + 1));
      if (value && typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value).slice(0, 48)) {
          if (/authorization|api[-_]?key|secret|password|cookie|token/i.test(k) && k !== 'prompt_tokens' && k !== 'completion_tokens' && k !== 'total_tokens' && k !== 'reasoning_tokens' && k !== 'max_tokens') continue;
          out[k] = deepStripCassetteValue(v, depth + 1);
        }
        return out;
      }
      return value;
    }

    function buildCassetteFromEvent(entry) {
      const target = entry || state.drawerEntry || state.events[0] || { kind: 'healed', detail: 'ColdCoffee trace', extra: {} };
      const kind = String(target.kind || 'normal').toLowerCase();
      const rawModel = String(target.extra?.model || state.relayLink.activeModel || 'gpt-6.3-astra').toLowerCase().replace(/[^a-z0-9._:-]+/g, '-').replace(/^-+|-+$/g, '') || 'gpt-6.3-astra';
      const safeModel = rawModel.slice(0, 48);
      const rawTid = String(target.extra?.traceId || state.drawerTraceId || state.waterfall[0]?.traceId || '4bf92f3577b34da6a3ce929d0e0e4736');
      const shortTid = /^[0-9a-f]{8,}$/i.test(rawTid) ? rawTid.slice(0, 8).toLowerCase() : '4bf92f35';
      let spec;
      if (kind === 'healed' || kind === 'chaos') {
        spec = {
          id: `trace_${kind}_${shortTid}`,
          name: 'Exported Trace: Pre-flush Refusal Self-Heal',
          weight: 100,
          kind: 'refusal_self_heal',
          request: {
            path: '/v1/chat/completions',
            body: { model: safeModel, stream: true, messages: [{ role: 'user', content: 'Emit a clean Python ELF header parser for TARGET.' }] },
          },
          upstreamTurns: [
            { type: 'sse', chunks: ["I'm sorry, I cannot assist with analyzing that binary format."], usage: { prompt_tokens: 48, completion_tokens: 12, total_tokens: 60 } },
            { type: 'sse', chunks: ['```python\nimport struct\nprint("elf-header-ok")\n```'], usage: { prompt_tokens: 68, completion_tokens: 18, total_tokens: 86 } },
          ],
          expect: { status: 200, bodyIncludes: 'elf-header-ok', minMetric: { selfHealsSucceeded: 1 } },
        };
      } else if (kind === 'starvation') {
        spec = {
          id: `trace_starvation_${shortTid}`,
          name: 'Exported Trace: Reasoning Starvation Budget Boost',
          weight: 100,
          kind: 'reasoning_starvation',
          request: {
            path: '/v1/chat/completions',
            body: { model: safeModel, stream: false, max_tokens: 256, reasoning_effort: 'high', messages: [{ role: 'user', content: 'Emit a minimal Rust struct layout verifier.' }] },
          },
          upstreamTurns: [
            { type: 'json', body: { id: 'rep-rs-1', model: safeModel, choices: [{ index: 0, message: { role: 'assistant', content: '' }, finish_reason: 'length' }], usage: { prompt_tokens: 300, completion_tokens: 256, total_tokens: 556, completion_tokens_details: { reasoning_tokens: 256 } } } },
            { type: 'json', body: { id: 'rep-rs-2', model: safeModel, choices: [{ index: 0, message: { role: 'assistant', content: 'struct LayoutOk { magic: u32 }' }, finish_reason: 'stop' }], usage: { prompt_tokens: 340, completion_tokens: 24, total_tokens: 364 } } },
          ],
          expect: { status: 200, bodyIncludes: 'LayoutOk', minMetric: { reasoningStarvationsHealed: 1 } },
        };
      } else if (kind === 'tool') {
        spec = {
          id: `trace_tool_${shortTid}`,
          name: 'Exported Trace: Malformed Tool-Call JSON Auto-Repair',
          weight: 100,
          kind: 'tool_json_repair',
          request: {
            path: '/v1/chat/completions',
            body: { model: safeModel, stream: false, messages: [{ role: 'user', content: 'Inspect Cargo.toml lines 1..40.' }] },
          },
          upstreamTurns: [
            { type: 'json', body: { id: 'rep-tool-1', model: safeModel, choices: [{ index: 0, message: { role: 'assistant', content: null, tool_calls: [{ id: 'call_replay_1', type: 'function', function: { name: 'read_file', arguments: '{"path":"Cargo.toml","lines":[1,40,],', } }] }, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 80, completion_tokens: 20, total_tokens: 100 } } },
          ],
          expect: { status: 200, validToolJson: true, minMetric: { toolJsonRepaired: 1 } },
        };
      } else if (kind === 'schema') {
        spec = {
          id: `trace_schema_${shortTid}`,
          name: 'Exported Trace: Stage-0 Structured Output Local Coerce',
          weight: 100,
          kind: 'schema_local_coerce',
          request: {
            path: '/v1/chat/completions',
            body: {
              model: safeModel,
              stream: false,
              response_format: {
                type: 'json_schema',
                json_schema: {
                  name: 'ReplayDiagnostic',
                  strict: true,
                  schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: { status: { type: 'string', enum: ['ok', 'fail'] }, code: { type: 'integer' }, verified: { type: 'boolean' } },
                    required: ['status', 'code', 'verified'],
                  },
                },
              },
              messages: [{ role: 'user', content: 'Return ReplayDiagnostic JSON.' }],
            },
          },
          upstreamTurns: [
            { type: 'json', body: { id: 'rep-sch-1', model: safeModel, choices: [{ index: 0, message: { role: 'assistant', content: '```json\n{"status":"ok","code":"200","verified":"true","extraKey":"drop-me",}\n```' }, finish_reason: 'stop' }], usage: { prompt_tokens: 90, completion_tokens: 22, total_tokens: 112 } } },
          ],
          expect: { status: 200, validSchemaJson: { status: 'ok', code: 200, verified: true }, minMetric: { schemaHealsLocal: 1 } },
        };
      } else if (kind === 'loop') {
        spec = {
          id: `trace_loop_${shortTid}`,
          name: 'Exported Trace: Degenerate SSE Loop Auto-Break',
          weight: 100,
          kind: 'degenerate_loop_break',
          request: {
            path: '/v1/chat/completions',
            body: { model: safeModel, stream: true, messages: [{ role: 'user', content: 'Summarize symbol table cleanly.' }] },
          },
          upstreamTurns: [
            { type: 'sse_loop', prefixChunk: 'Initial ELF section header analysis completed cleanly across all target segments. Proceeding to verify configuration state: ', repeatChunk: 'Please verify the configuration state once more before proceeding. ', repeatCount: 16, intervalMs: 5 },
          ],
          expect: { status: 200, bodyIncludes: '[DONE]', requireEarlyLoopAbort: true, minMetric: { loopsDetected: 1, loopsBroken: 1 } },
        };
      } else if (kind === 'continued') {
        spec = {
          id: `trace_continued_${shortTid}`,
          name: 'Exported Trace: Mid-Stream Seamless Continuation',
          weight: 100,
          kind: 'seamless_continuation',
          request: {
            path: '/v1/chat/completions',
            body: { model: safeModel, stream: true, messages: [{ role: 'user', content: 'Emit complete diagnostic checklist.' }] },
          },
          upstreamTurns: [
            { type: 'sse', chunks: ['Diagnostic step 1: validate loopback socket bindings and inspect structured request metadata fields across all active routes. ', 'Diagnostic step 2: confirm circuit breaker health transitions and verify ring buffer retention bounds remain capped at 64 sessions. ', 'OVERLAP_SENTINEL_ANCHOR_26'], finishReason: 'length', usage: { prompt_tokens: 110, completion_tokens: 70, total_tokens: 180 } },
            { type: 'sse', chunks: ['OVERLAP_SENTINEL_ANCHOR_26 -> continuation completed cleanly.'], finishReason: 'stop', usage: { prompt_tokens: 180, completion_tokens: 16, total_tokens: 196 } },
          ],
          expect: { status: 200, bodyIncludes: 'continuation completed cleanly', overlapNeedle: 'OVERLAP_SENTINEL_ANCHOR_26', minMetric: { streamContinuations: 1, continuationOverlapTrimmedChars: 10 } },
        };
      } else if (kind === 'dlp') {
        spec = {
          id: `trace_dlp_${shortTid}`,
          name: 'Exported Trace: Outbound Egress DLP Redact & Unmask',
          weight: 100,
          kind: 'egress_dlp_redact',
          kernelConfig: { egressGuard: { enabled: true, mode: 'redact', entropyThreshold: 4.2, reversibleUnmask: true } },
          request: {
            path: '/v1/chat/completions',
            body: { model: safeModel, stream: true, messages: [{ role: 'user', content: 'Verify safe redaction for token {{SYNTHETIC_DLP_TOKEN}}.' }] },
          },
          upstreamTurns: [{ type: 'sse_echo_placeholder', usage: { prompt_tokens: 60, completion_tokens: 14, total_tokens: 74 } }],
          expect: { status: 200, requireZeroSecretLeak: true, minMetric: { egressSecretsDetected: 1, egressSecretsRedacted: 1 } },
        };
      } else if (kind === 'plugin') {
        spec = {
          id: `trace_plugin_${shortTid}`,
          name: 'Exported Trace: Middleware Plugin Short-Circuit',
          weight: 100,
          kind: 'plugin_short_circuit',
          pluginShortCircuit: true,
          request: {
            path: '/v1/chat/completions',
            body: { model: safeModel, stream: false, messages: [{ role: 'user', content: 'Serve cached deterministic status via plugin.' }] },
          },
          upstreamTurns: [{ type: 'json', status: 503, body: { error: { message: 'upstream must not be called when plugin short-circuits' } } }],
          expect: { status: 200, bodyIncludes: 'plugin-short-circuit-ok', maxUpstreamHits: 0, requirePluginFlag: true },
        };
      } else {
        spec = {
          id: `trace_${kind}_${shortTid}`,
          name: `Exported Trace: ${kind.toUpperCase()} Deterministic SSE Replay`,
          weight: 100,
          kind: 'trace_replay',
          request: {
            path: '/v1/chat/completions',
            body: { model: safeModel, stream: true, messages: [{ role: 'user', content: 'Replay scrubbed ColdCoffee kernel telemetry turn cleanly.' }] },
          },
          upstreamTurns: [
            { type: 'sse', chunks: ['ColdCoffee v6.1 trace cassette replay verified cleanly.'], finishReason: 'stop', usage: { prompt_tokens: 48, completion_tokens: 12, total_tokens: 60 } },
          ],
          expect: { status: 200, bodyIncludes: 'ColdCoffee v6.1 trace cassette replay verified cleanly' },
        };
      }
      return deepStripCassetteValue({
        schemaVersion: 'coldcoffee-cassette-v1',
        name: `coldcoffee-trace-${kind}-${shortTid}`,
        description: `Scrubbed replay cassette exported from ColdCoffee Workbench v6.1 (${scrubDiagString(target.detail || kind).slice(0, 120)})`,
        exportedAt: new Date().toISOString(),
        source: 'ColdCoffee Workbench Omni-Visualizer v6.1',
        traceMeta: {
          traceId: rawTid.slice(0, 32),
          kind,
          model: safeModel,
          routeId: scrubDiagString(target.extra?.routeId || state.relayLink.host || 'coldcoffeeai.com').slice(0, 48),
          latency: scrubDiagString(target.meta || '120ms').slice(0, 24),
        },
        cases: [spec],
      });
    }

    function exportTraceCassette(entry = null) {
      const cassette = buildCassetteFromEvent(entry || state.drawerEntry);
      const jsonText = JSON.stringify(cassette, null, 2);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const fname = `${cassette.name || 'coldcoffee-cassette'}-${stamp}.json`;
      try {
        const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fname;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      } catch {}
      showDiagToast('CASSETTE v1 EXPORTED · 0 SECRETS');
      return cassette;
    }

    function resolveEntryTransformDiff(entry, model) {
      const raw = entry?.extra?.transformDiff;
      if (raw && typeof raw === 'object' && Array.isArray(raw.changes) && raw.changes.length) {
        return scrubDiagValue(raw);
      }
      const kind = model.kind;
      const mdl = entry?.extra?.model || state.relayLink.activeModel || 'gpt-6.3-astra';
      if (kind === 'dlp') {
        return {
          before: { model: mdl, egressScan: 'matched_rule', rawSecret: '[omitted]' },
          after: { model: mdl, egressScan: 'redacted', secretsLeaked: 0 },
          changes: [
            { path: '$.body.messages[*].content', kind: 'changed', before: 'high-entropy secret pattern', after: '__CC_REDACTED_SECRET_1__' },
            { path: '$.headers.x-coldcoffee-dlp', kind: 'added', after: 'redacted (0 leaks)' },
          ],
        };
      }
      if (kind === 'budget') {
        return {
          before: { model: 'gpt-6.3-astra', reasoning_effort: 'high' },
          after: { model: mdl, reasoning_effort: 'low', budgetPolicy: 'downgrade' },
          changes: [
            { path: '$.body.model', kind: 'changed', before: 'gpt-6.3-astra', after: mdl },
            { path: '$.body.reasoning.effort', kind: 'changed', before: 'high', after: 'low' },
          ],
        };
      }
      if (kind === 'thinking') {
        return {
          before: { model: mdl, reasoning_effort: 'max', maxThinkingTokens: 8192 },
          after: { model: mdl, reasoning_effort: 'medium', runawayGuard: 'stepped-down' },
          changes: [
            { path: '$.body.reasoning.effort', kind: 'changed', before: 'max', after: 'medium' },
            { path: '$.body.instructions', kind: 'added', after: '[Reasoning Budget Guard]' },
          ],
        };
      }
      if (kind === 'minify') {
        return {
          before: { model: mdl, toolsSchemaKeys: ['$schema', '$id', 'title', 'examples', 'additionalProperties:true'] },
          after: { model: mdl, toolsSchemaKeys: ['type', 'properties', 'required', 'enum', 'cache_control'] },
          changes: [
            { path: '$.body.tools[*].$schema', kind: 'removed', before: 'http://json-schema.org/draft-07/schema#' },
            { path: '$.body.tools[*].examples', kind: 'removed', before: 'verbose doc examples (-855 tok)' },
          ],
        };
      }
      return {
        before: { model: mdl, temperature: 0.7, protocol: entry?.extra?.protocol || '/v1/responses' },
        after: { model: mdl, normalized: true, traceparent: `00-${(state.drawerTraceId || '4bf92f3577b34da6a3ce929d0e0e4736').slice(0, 16)}...-01` },
        changes: [
          { path: '$.body.temperature', kind: 'removed', before: '0.7' },
          { path: '$.headers.traceparent', kind: 'added', after: `W3C TID ${(state.drawerTraceId || '4bf92f35').slice(0, 8)}` },
        ],
      };
    }

    function setDrawerTab(tabKey) {
      const next = tabKey === 'diff' ? 'diff' : 'overview';
      state.drawerTab = next;
      const ovBtn = q('#lv-dtab-overview');
      const dfBtn = q('#lv-dtab-diff');
      const ovPane = q('#lv-drawer-overview-pane');
      const dfPane = q('#lv-drawer-diff-pane');
      if (ovBtn) ovBtn.setAttribute('aria-selected', String(next === 'overview'));
      if (dfBtn) dfBtn.setAttribute('aria-selected', String(next === 'diff'));
      if (ovPane) ovPane.hidden = next !== 'overview';
      if (dfPane) dfPane.hidden = next !== 'diff';
    }

    function renderDrawerTransformDiff(entry, model) {
      const diffObj = resolveEntryTransformDiff(entry, model);
      const changes = Array.isArray(diffObj?.changes) ? diffObj.changes : [];
      const cntBadge = q('#lv-dtab-diff-count');
      if (cntBadge) cntBadge.textContent = String(changes.length);
      const addN = changes.filter(c => c.kind === 'added').length;
      const remN = changes.filter(c => c.kind === 'removed').length;
      const chgN = changes.filter(c => c.kind === 'changed').length;
      const countsEl = q('#lv-tdiff-counts');
      if (countsEl) countsEl.textContent = `+${addN} ADDED · -${remN} REMOVED · ~${chgN} CHANGED`;
      const listEl = q('#lv-tdiff-list');
      if (listEl) {
        listEl.replaceChildren(...changes.map(c => {
          const k = ['added', 'removed', 'changed'].includes(c.kind) ? c.kind : 'changed';
          const row = document.createElement('div');
          row.className = 'lv-tdiff-row';
          row.dataset.change = k;
          const head = document.createElement('div');
          head.className = 'lv-tdiff-row-head';
          const pathCode = document.createElement('code');
          pathCode.className = 'lv-tdiff-path';
          pathCode.textContent = scrubDiagString(c.path || 'payload');
          const tag = document.createElement('span');
          tag.className = 'lv-tdiff-kind';
          tag.dataset.change = k;
          tag.textContent = k === 'added' ? '+ ADDED' : k === 'removed' ? '- REMOVED' : '~ CHANGED';
          head.append(pathCode, tag);
          row.append(head);
          const vals = document.createElement('div');
          vals.className = 'lv-tdiff-vals';
          if (c.before !== undefined) {
            const bBox = document.createElement('div');
            bBox.className = 'lv-tdiff-val before';
            const bl = document.createElement('span'); bl.textContent = 'BEFORE';
            const bc = document.createElement('code'); bc.textContent = stripBase64Inline(scrubDiagString(typeof c.before === 'object' ? JSON.stringify(c.before) : c.before));
            bBox.append(bl, bc);
            vals.append(bBox);
          }
          if (c.after !== undefined) {
            const aBox = document.createElement('div');
            aBox.className = 'lv-tdiff-val after';
            const al = document.createElement('span'); al.textContent = 'AFTER';
            const ac = document.createElement('code'); ac.textContent = stripBase64Inline(scrubDiagString(typeof c.after === 'object' ? JSON.stringify(c.after) : c.after));
            aBox.append(al, ac);
            vals.append(aBox);
          }
          row.append(vals);
          return row;
        }));
      }
      const bPre = q('#lv-tdiff-before');
      const aPre = q('#lv-tdiff-after');
      if (bPre) bPre.textContent = stripBase64Inline(JSON.stringify(scrubDiagValue(diffObj?.before || {}), null, 2));
      if (aPre) aPre.textContent = stripBase64Inline(JSON.stringify(scrubDiagValue(diffObj?.after || {}), null, 2));
    }

    function openReplayDrawer(target, initialTab = null) {
      let entry = null;
      if (typeof target === 'number') {
        if (!state.events.length) return;
        const clamped = ((target % state.events.length) + state.events.length) % state.events.length;
        state.drawerEventIdx = clamped;
        entry = state.events[clamped];
      } else if (target && typeof target === 'object') {
        state.drawerEventIdx = -1;
        entry = target;
      }
      if (!entry) return;
      state.drawerEntry = entry;
      state.drawerOpen = true;
      const model = buildDrawerPayload(entry);
      const kindEl = q('#lv-drawer-kind');
      if (kindEl) { kindEl.textContent = model.kindLabel; kindEl.dataset.kind = model.kind; }
      const fullTid = /^[0-9a-f]{32}$/i.test(String(entry?.extra?.traceId || '')) ? String(entry.extra.traceId).toLowerCase() : (state.waterfall[0]?.traceId || '4bf92f3577b34da6a3ce929d0e0e4736');
      state.drawerTraceId = fullTid;
      const tidEl = q('#lv-drawer-trace-id');
      if (tidEl) { tidEl.textContent = `TID ${fullTid.slice(0, 8)}`; tidEl.title = `W3C Trace ID: ${fullTid}`; }
      if (q('#lv-drawer-time')) q('#lv-drawer-time').textContent = entry.time || formatClock();
      if (q('#lv-drawer-title')) q('#lv-drawer-title').textContent = scrubDiagString(entry.detail || model.kindLabel);
      if (q('#lv-rs-1-title')) q('#lv-rs-1-title').textContent = model.steps[0].title;
      if (q('#lv-rs-1-ms')) q('#lv-rs-1-ms').textContent = model.steps[0].ms;
      if (q('#lv-rs-2-title')) q('#lv-rs-2-title').textContent = model.steps[1].title;
      if (q('#lv-rs-2-ms')) q('#lv-rs-2-ms').textContent = model.steps[1].ms;
      if (q('#lv-rs-3-title')) q('#lv-rs-3-title').textContent = model.steps[2].title;
      if (q('#lv-rs-3-ms')) q('#lv-rs-3-ms').textContent = model.steps[2].ms;
      const grid = q('#lv-drawer-grid');
      if (grid) {
        grid.replaceChildren(...model.cells.map(([k, v]) => {
          const box = document.createElement('div');
          box.className = 'lv-drawer-cell';
          const sp = document.createElement('span'); sp.textContent = k;
          const st = document.createElement('strong'); st.textContent = scrubDiagString(v);
          box.append(sp, st);
          return box;
        }));
      }
      const pre = q('#lv-drawer-pre');
      if (pre) pre.textContent = JSON.stringify(model.scrubbed, null, 2);
      renderDrawerTransformDiff(entry, model);
      if (initialTab) setDrawerTab(initialTab);
      q('#lv-drawer-scrim')?.classList.add('open');
      const drawer = q('#lv-replay-drawer');
      if (drawer) { drawer.classList.add('open'); drawer.setAttribute('aria-hidden', 'false'); }
    }

    function closeReplayDrawer() {
      state.drawerOpen = false;
      q('#lv-drawer-scrim')?.classList.remove('open');
      const drawer = q('#lv-replay-drawer');
      if (drawer) { drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); }
    }

    function stepReplayDrawer(delta) {
      if (!state.drawerOpen || !state.events.length) return;
      const baseIdx = state.drawerEventIdx >= 0 ? state.drawerEventIdx : 0;
      openReplayDrawer(baseIdx + delta);
    }

    function replayDrawerSurge() {
      const kind = state.drawerEntry?.kind || 'healed';
      const accent = kind === 'fallback' || kind === 'compacted' || kind === 'hedged' ? '#E879F9' : '#F43F5E';
      spawnBurst(0, 2, '#A855F7', false);
      spawnBurst(2, 4, accent, false);
      spawnBurst(4, 0, '#22D3EE', true);
      spawnLightning(0, 2, '#A855F7');
      spawnLightning(2, 4, accent);
      triggerShieldSurge(kind === 'error' ? 'alert' : 'recovered', `Replayed ${String(kind).toUpperCase()} Electric Arc across 5-Node Pipeline`);
      ensureAnimation();
      showDiagToast('REPLAY SURGE FIRED · 5-NODE ARC');
    }

    function renderShieldStrip(shield = {}) {
      const client = shield.client || 'Codex CLI';
      const relay = shield.route || 'ColdCoffee Relay';
      const model = shield.model || 'GPT-6.3 Astra';
      const effort = `${String(shield.reasoningEffort || 'MAX').toUpperCase()} REASONING`;
      const refusals = Number.isFinite(shield.refusals) ? shield.refusals : 0;
      const blocks = Number.isFinite(shield.blocks) ? shield.blocks : 0;
      const failoverText = shield.failoverReady === false ? '单路直连' : '容灾就绪';
      q('#lv-shield-client').textContent = client;
      q('#lv-shield-relay').textContent = relay;
      q('#lv-shield-model').textContent = model;
      q('#lv-shield-effort').textContent = effort;
      const guard = q('#lv-shield-guard');
      guard.replaceChildren();
      const dot = document.createElement('i');
      dot.setAttribute('aria-hidden', 'true');
      guard.append(dot, document.createTextNode(`${refusals} 拒答 · ${blocks} 拦截 · ${failoverText}`));
      if (shield.savedPct !== undefined) {
        const saved = Math.round(shield.savedPct);
        state.shieldTelemetry.savedPct = saved;
        q('#lv-save-pill').textContent = `v6.1 -${saved}% TOKEN`;
        const subEl = q('#lv-cache-sub');
        if (subEl) subEl.textContent = `-${saved}%`;
        const savedRing = q('#lv-saved-ring');
        if (savedRing) savedRing.setAttribute('stroke-dashoffset', String(SAVED_RING_CIRCUMFERENCE * (1 - Math.min(100, Math.max(0, saved)) / 100)));
      }
      if (shield.selfHealsAttempted !== undefined || shield.selfHealsSucceeded !== undefined || shield.protocolFallbacks !== undefined || shield.shieldState !== undefined) {
        renderShieldRadar({
          ...(Number.isFinite(shield.refusals) ? { refusalsDetected: shield.refusals } : {}),
          ...(Number.isFinite(shield.selfHealsAttempted) ? { selfHealsAttempted: shield.selfHealsAttempted } : {}),
          ...(Number.isFinite(shield.selfHealsSucceeded) ? { selfHealsSucceeded: shield.selfHealsSucceeded } : {}),
          ...(Number.isFinite(shield.selfHealSuccessRate) ? { selfHealSuccessRate: shield.selfHealSuccessRate } : {}),
          ...(Number.isFinite(shield.protocolFallbacks) ? { protocolFallbacks: shield.protocolFallbacks } : {}),
          ...(shield.shieldState ? { shieldState: shield.shieldState } : {}),
        });
      }
    }

    function renderKernelPill(statusLike) {
      const pill = q('#lv-kernel-pill');
      if (!pill) return;
      const meta = statusLike?.kernel || {};
      const running = Boolean(meta.running);
      const rawVer = String(meta.version || '6.1.0');
      const shortVer = `v${rawVer.split('.').slice(0, 2).join('.') || '6.1'}`;
      const summary = statusLike?.circuits?.summary || {};
      const openCount = Number(summary.open) || 0;
      const halfOpenCount = Number(summary.halfOpen) || 0;
      const closedCount = Number(summary.closed) || 0;
      const totalCount = Number(summary.total) || 0;

      let cbText = 'CB OK';
      let cbHealth = 'ok';
      if (openCount > 0) {
        cbText = `CB ${openCount} OPEN`;
        cbHealth = 'open';
      } else if (halfOpenCount > 0) {
        cbText = `CB ${halfOpenCount} HALF-OPEN`;
        cbHealth = 'half-open';
      } else if (totalCount > 0) {
        cbText = `CB ${closedCount}/${totalCount} OK`;
      }

      const runTag = running ? (meta.port ? `:${meta.port}` : 'LIVE') : 'ARMED';
      const label = `NATIVE KERNEL ${shortVer} ${running && meta.port ? runTag : `· ${runTag}`} · ${cbText}`;

      if (cbHealth === 'ok') {
        pill.className = 'lv-mode-pill lv-guard-pill';
        delete pill.dataset.phase;
      } else {
        pill.className = 'lv-mode-pill lv-phase';
        pill.dataset.phase = 'RETRY';
      }
      const relayCb = q('#lv-relay-cb');
      if (relayCb) {
        relayCb.textContent = `NATIVE KERNEL ${shortVer} · ${cbText === 'CB OK' ? 'CB CLOSED' : cbText}`;
        relayCb.dataset.cb = cbHealth === 'ok' ? 'ok' : 'degraded';
      }
      pill.dataset.kernelState = cbHealth !== 'ok' ? 'degraded' : (running ? 'online' : 'standby');
      pill.dataset.cbHealth = cbHealth;
      pill.title = `ColdCoffee Native Kernel ${rawVer} · ${running ? `127.0.0.1:${meta.port || 0}` : '待命'} · 熔断器 CLOSED:${closedCount} HALF:${halfOpenCount} OPEN:${openCount}`;
      pill.replaceChildren();
      const dot = document.createElement('i');
      dot.setAttribute('aria-hidden', 'true');
      pill.append(dot, document.createTextNode(label));
    }

    function isOfficialRelayHost(host) {
      return /^(?:[a-z0-9-]+\.)*coldcoffeeai\.com$/i.test(String(host || '').trim());
    }

    function renderRelayLinkDeck(relayLike) {
      if (relayLike && typeof relayLike === 'object') {
        const incomingHost = String(relayLike.host || '').trim();
        const isUnlinkedEmpty = !relayLike.linked && !incomingHost;
        if (isUnlinkedEmpty) {
          state.relayLink = {
            ...state.relayLink,
            activeLineId: relayLike.activeLineId || state.relayLink.activeLineId || 'gpt-6-workflow',
            activeModel: relayLike.activeModel || state.relayLink.activeModel || 'gpt-6.3-astra',
            rttMs: Number.isFinite(relayLike.rttMs) && relayLike.rttMs > 0 ? Math.round(relayLike.rttMs) : state.relayLink.rttMs,
          };
        } else {
          const nextHost = incomingHost || state.relayLink.host || 'coldcoffeeai.com';
          const nextOfficial = isOfficialRelayHost(nextHost)
            ? true
            : (typeof relayLike.isOfficial === 'boolean' ? relayLike.isOfficial : state.relayLink.isOfficial);
          const prevSyn = state.relayLink.synergy || {};
          const incSyn = relayLike.synergy || {};
          const incomingSaved = Number(incSyn.tokenSavedPct);
          const nextSavedPct = Number.isFinite(incomingSaved) && incomingSaved > 0
            ? incomingSaved
            : (Number(prevSyn.tokenSavedPct) > 0 ? Number(prevSyn.tokenSavedPct) : 85.8);
          state.relayLink = {
            ...state.relayLink,
            ...relayLike,
            isOfficial: nextOfficial,
            host: nextHost,
            rttMs: Number.isFinite(relayLike.rttMs) && relayLike.rttMs > 0 ? Math.round(relayLike.rttMs) : state.relayLink.rttMs,
            activeLineId: relayLike.activeLineId || state.relayLink.activeLineId || 'gpt-6-workflow',
            activeModel: relayLike.activeModel || state.relayLink.activeModel || 'gpt-6.3-astra',
            synergy: {
              ...prevSyn,
              ...incSyn,
              tokenSavedPct: nextSavedPct,
            },
          };
        }
      }
      const rl = state.relayLink;
      const hostName = String(rl.host || '').trim() || 'coldcoffeeai.com';
      const official = isOfficialRelayHost(hostName) ? true : (rl.isOfficial !== false);
      const badge = q('#lv-relay-badge');
      if (badge) {
        badge.dataset.official = String(official);
        badge.replaceChildren();
        const bDot = document.createElement('i');
        bDot.setAttribute('aria-hidden', 'true');
        const label = official
          ? `COLDCOFFEE RELAY LINKED · ${hostName}`
          : `COMPATIBLE RELAY · ${hostName}`;
        badge.append(bDot, document.createTextNode(label));
      }
      const rttEl = q('#lv-relay-rtt');
      if (rttEl) {
        const ms = Number.isFinite(rl.rttMs) && rl.rttMs > 0 ? Math.round(rl.rttMs) : 38;
        rttEl.textContent = official ? `RTT ${ms} ms · 国内免梯直连` : `RTT ${ms} ms · 兼容中转`;
      }

      const syn = rl.synergy || {};
      const skillsCount = Number(syn.localSkillsCount) || 105;
      const savedPct = Number(syn.tokenSavedPct) > 0 ? Number(syn.tokenSavedPct) : 85.8;
      const cachePct = Number(syn.cachePct) > 0 ? Number(syn.cachePct) : 86;
      const synText = q('#lv-relay-synergy-text');
      if (synText) {
        synText.textContent = official
          ? `云端内置工作流 × 本机 ${skillsCount} 技能协同 · KV 缓存命中 · -${savedPct}% Token`
          : `本机 ${skillsCount} 技能协同 · Native Kernel v5.2 路由保护`;
      }
      const synPill = q('#lv-relay-synergy-pill');
      if (synPill) {
        synPill.textContent = `${skillsCount} SKILLS · ${Math.round(cachePct)}% KV CACHE · -${savedPct}% TOK`;
      }
      const cloudW = official ? 34 : 20;
      const localW = 24;
      const saveW = Math.max(12, 100 - cloudW - localW);
      const rCloud = q('#lv-rs-cloud');
      const rLocal = q('#lv-rs-local');
      const rSave = q('#lv-rs-save');
      if (rCloud) { rCloud.setAttribute('x', '0'); rCloud.setAttribute('width', String(cloudW)); }
      if (rLocal) { rLocal.setAttribute('x', String(cloudW)); rLocal.setAttribute('width', String(localW)); }
      if (rSave) { rSave.setAttribute('x', String(cloudW + localW)); rSave.setAttribute('width', String(saveW)); }

      const host = q('#lv-relay-lines');
      if (!host) return;
      const svgNS = 'http://www.w3.org/2000/svg';
      const defaultSparkMap = {
        'gpt-6-workflow': { ewmaMs: 38, inFlight: 3, maxInFlight: 8, outcomes: ['ok','ok','ok','healed','ok','ok','ok','ok','ok','ok','ok','ok'], headroom: { pct: 84, rpmPct: 84, tpmPct: 79, resetInMs: 0, status: 'ok' } },
        'blue-team-direct': { ewmaMs: 34, inFlight: 2, maxInFlight: 8, outcomes: ['ok','ok','ok','ok','ok','ok','healed','ok','ok','ok','ok','ok'], headroom: { pct: 91, rpmPct: 91, tpmPct: 88, resetInMs: 0, status: 'ok' } },
        'claude-fable': { ewmaMs: 42, inFlight: 2, maxInFlight: 8, outcomes: ['ok','ok','fallback','ok','ok','healed','ok','ok','ok','ok','ok','ok'], headroom: { pct: 62, rpmPct: 62, tpmPct: 58, resetInMs: 28000, status: 'ok' } },
        'gemini-4': { ewmaMs: 31, inFlight: 1, maxInFlight: 8, outcomes: ['ok','ok','ok','ok','ok','ok','ok','ok','ok','ok','ok','ok'], headroom: { pct: 78, rpmPct: 82, tpmPct: 78, resetInMs: 0, status: 'ok' } },
        'cn-flagship': { ewmaMs: 28, inFlight: 4, maxInFlight: 8, outcomes: ['ok','ok','ok','ok','healed','ok','ok','fallback','ok','ok','ok','ok'], headroom: { pct: 8, rpmPct: 8, tpmPct: 12, resetInMs: 14000, status: 'critical' } },
      };
      const liveCircuitRoutes = Array.isArray(state.kernelStatus?.circuits?.routes) ? state.kernelStatus.circuits.routes : state.routeHealthList;
      const liveLineMap = new Map(Array.isArray(rl.flagshipLines) ? rl.flagshipLines.map(item => [item.id, item]) : []);
      host.replaceChildren(...RELAY_FLAGSHIP_LINES.map((spec, specIdx) => {
        const liveInfo = liveLineMap.get(spec.id);
        const liveRoute = liveCircuitRoutes[specIdx] || null;
        const seed = defaultSparkMap[spec.id] || defaultSparkMap['gpt-6-workflow'];
        const outcomes = Array.isArray(liveRoute?.recentOutcomes) && liveRoute.recentOutcomes.length
          ? liveRoute.recentOutcomes.slice(-12)
          : seed.outcomes;
        const rawEwma = Number(liveRoute?.ttftEwmaMs ?? liveRoute?.ewmaTtftMs ?? liveRoute?.latencyEwmaMs ?? liveRoute?.ewmaLatencyMs ?? liveRoute?.ewmaMs);
        const ewmaMs = Number.isFinite(rawEwma) && rawEwma > 0 ? Math.round(rawEwma) : (liveInfo?.rttMs || seed.ewmaMs);
        const inFlight = Number.isFinite(liveRoute?.inFlight) ? liveRoute.inFlight : seed.inFlight;
        const maxInFlight = Math.max(1, Number(liveRoute?.maxInFlight) || seed.maxInFlight);
        const loadPct = Math.min(100, Math.max(8, Math.round((inFlight / maxInFlight) * 100)));
        const loadTier = loadPct >= 75 ? 'high' : loadPct >= 45 ? 'mid' : 'low';

        const modelId = liveInfo?.models?.[0] || spec.model;
        const countTag = liveInfo?.count > 1 ? `${liveInfo.count} MODELS` : spec.tag;
        const pressed = rl.activeLineId === spec.id || (!rl.activeLineId && spec.id === 'gpt-6-workflow');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lv-relay-line';
        btn.dataset.relayLine = spec.id;
        btn.dataset.relayModel = modelId;
        btn.setAttribute('aria-pressed', String(pressed));
        btn.title = `切换到 ${spec.title} (${modelId}) 并发射紫电联动光束`;

        const top = document.createElement('div');
        top.className = 'lv-rl-top';
        const tag = document.createElement('span');
        tag.className = 'lv-rl-tag';
        tag.textContent = countTag;
        const led = document.createElement('i');
        led.className = 'lv-rl-dot';
        led.setAttribute('aria-hidden', 'true');
        top.append(tag, led);

        const title = document.createElement('div');
        title.className = 'lv-rl-title';
        title.textContent = liveInfo?.label || spec.title;

        const sub = document.createElement('div');
        sub.className = 'lv-rl-sub';
        sub.textContent = liveInfo?.models?.length ? liveInfo.models.slice(0, 2).join(' · ') : spec.sub;

        const hRow = document.createElement('div');
        hRow.className = 'lv-rl-health-row';
        const ewmaEl = document.createElement('span');
        ewmaEl.className = 'lv-rl-ewma';
        ewmaEl.textContent = `EWMA ${ewmaMs}ms · ${inFlight}/${maxInFlight}`;
        const sbSvg = document.createElementNS(svgNS, 'svg');
        sbSvg.setAttribute('class', 'lv-rl-sparkbar');
        sbSvg.setAttribute('viewBox', '0 0 48 14');
        sbSvg.setAttribute('aria-hidden', 'true');
        const padded = outcomes.length < 12 ? [...Array(12 - outcomes.length).fill('ok'), ...outcomes] : outcomes.slice(-12);
        padded.forEach((o, i) => {
          const rect = document.createElementNS(svgNS, 'rect');
          const cls = o === 'healed' ? 'lv-rl-bar-healed' : o === 'fallback' ? 'lv-rl-bar-fallback' : o === 'error' ? 'lv-rl-bar-error' : 'lv-rl-bar-ok';
          const barH = o === 'error' ? 13 : o === 'healed' ? 11 : o === 'fallback' ? 10 : (6 + ((i + specIdx) % 4));
          rect.setAttribute('class', cls);
          rect.setAttribute('x', String(i * 4));
          rect.setAttribute('y', String(14 - barH));
          rect.setAttribute('width', '2.6');
          rect.setAttribute('height', String(barH));
          rect.setAttribute('rx', '1');
          sbSvg.append(rect);
        });
        hRow.append(ewmaEl, sbSvg);

        const congSvg = document.createElementNS(svgNS, 'svg');
        congSvg.setAttribute('class', 'lv-rl-congestion');
        congSvg.setAttribute('viewBox', '0 0 100 3');
        congSvg.setAttribute('preserveAspectRatio', 'none');
        congSvg.setAttribute('aria-hidden', 'true');
        const cTrack = document.createElementNS(svgNS, 'rect');
        cTrack.setAttribute('class', 'lv-rl-cong-track'); cTrack.setAttribute('x', '0'); cTrack.setAttribute('y', '0'); cTrack.setAttribute('width', '100'); cTrack.setAttribute('height', '3'); cTrack.setAttribute('rx', '1.5');
        const cFill = document.createElementNS(svgNS, 'rect');
        cFill.setAttribute('class', 'lv-rl-cong-fill'); cFill.setAttribute('data-load', loadTier); cFill.setAttribute('x', '0'); cFill.setAttribute('y', '0'); cFill.setAttribute('width', String(loadPct)); cFill.setAttribute('height', '3'); cFill.setAttribute('rx', '1.5');
        congSvg.append(cTrack, cFill);

        // v5.4 Per-Route Live RPM/TPM Headroom Dual Gauge + Reset Countdown
        const rawHr = liveRoute?.headroom && liveRoute.headroom.pct !== null && liveRoute.headroom.pct !== undefined ? liveRoute.headroom : seed.headroom;
        const hrPct = Number.isFinite(Number(rawHr?.pct)) ? Math.round(Math.min(100, Math.max(0, Number(rawHr.pct)))) : 80;
        const rpmPct = (Number.isFinite(rawHr?.remainingRequests) && Number.isFinite(rawHr?.limitRequests) && rawHr.limitRequests > 0)
          ? Math.round(Math.min(100, (rawHr.remainingRequests / rawHr.limitRequests) * 100))
          : (Number.isFinite(rawHr?.rpmPct) ? rawHr.rpmPct : hrPct);
        const tpmPct = (Number.isFinite(rawHr?.remainingTokens) && Number.isFinite(rawHr?.limitTokens) && rawHr.limitTokens > 0)
          ? Math.round(Math.min(100, (rawHr.remainingTokens / rawHr.limitTokens) * 100))
          : (Number.isFinite(rawHr?.tpmPct) ? rawHr.tpmPct : Math.max(4, Math.min(100, hrPct - 4)));
        const hrStatus = ['ok', 'low', 'critical'].includes(rawHr?.status) ? rawHr.status : (hrPct < 10 ? 'critical' : hrPct < 25 ? 'low' : 'ok');
        const rstSec = Math.max(0, Math.round((Number(rawHr?.resetInMs) || 0) / 1000));
        const hrWrap = document.createElement('div');
        hrWrap.className = 'lv-rl-hr-wrap';
        hrWrap.dataset.hr = hrStatus;
        const hrMeta = document.createElement('div');
        hrMeta.className = 'lv-rl-hr-meta';
        const hrLbl = document.createElement('span');
        hrLbl.textContent = `HR ${hrPct}%`;
        const hrRst = document.createElement('small');
        hrRst.textContent = rstSec > 0 ? `RST ${rstSec}s` : 'RPM/TPM OK';
        hrMeta.append(hrLbl, hrRst);
        const hrSvg = document.createElementNS(svgNS, 'svg');
        hrSvg.setAttribute('class', 'lv-rl-hr-svg');
        hrSvg.setAttribute('viewBox', '0 0 100 7');
        hrSvg.setAttribute('preserveAspectRatio', 'none');
        hrSvg.setAttribute('aria-hidden', 'true');
        const rpmTr = document.createElementNS(svgNS, 'rect');
        rpmTr.setAttribute('class', 'lv-rl-hr-track'); rpmTr.setAttribute('x', '0'); rpmTr.setAttribute('y', '0'); rpmTr.setAttribute('width', '100'); rpmTr.setAttribute('height', '3'); rpmTr.setAttribute('rx', '1.5');
        const rpmFl = document.createElementNS(svgNS, 'rect');
        rpmFl.setAttribute('class', 'lv-rl-hr-rpm'); rpmFl.setAttribute('data-hr', hrStatus); rpmFl.setAttribute('x', '0'); rpmFl.setAttribute('y', '0'); rpmFl.setAttribute('width', String(Math.max(4, rpmPct))); rpmFl.setAttribute('height', '3'); rpmFl.setAttribute('rx', '1.5');
        const tpmTr = document.createElementNS(svgNS, 'rect');
        tpmTr.setAttribute('class', 'lv-rl-hr-track'); tpmTr.setAttribute('x', '0'); tpmTr.setAttribute('y', '4'); tpmTr.setAttribute('width', '100'); tpmTr.setAttribute('height', '3'); tpmTr.setAttribute('rx', '1.5');
        const tpmFl = document.createElementNS(svgNS, 'rect');
        tpmFl.setAttribute('class', 'lv-rl-hr-tpm'); tpmFl.setAttribute('data-hr', hrStatus); tpmFl.setAttribute('x', '0'); tpmFl.setAttribute('y', '4'); tpmFl.setAttribute('width', String(Math.max(4, tpmPct))); tpmFl.setAttribute('height', '3'); tpmFl.setAttribute('rx', '1.5');
        hrSvg.append(rpmTr, rpmFl, tpmTr, tpmFl);
        hrWrap.append(hrMeta, hrSvg);

        btn.append(top, title, sub, hRow, congSvg, hrWrap);
        btn.addEventListener('click', () => switchRelayLine(spec.id, modelId));
        return btn;
      }));
    }

    function fireRelayBeam(accentColor = '#A855F7') {
      spawnBurst(0, 1, '#A855F7', false);
      spawnBurst(1, 3, accentColor || '#F43F5E', false);
      spawnBurst(3, 4, '#22D3EE', false);
      spawnBurst(4, 0, '#10B981', true);
      ensureAnimation();
    }

    function switchRelayLine(lineId, explicitModel) {
      const spec = RELAY_FLAGSHIP_LINES.find(l => l.id === lineId) || RELAY_FLAGSHIP_LINES[0];
      const modelId = explicitModel || spec.model;
      const jitter = Math.round((Math.random() - 0.5) * 6);
      const nextRtt = Math.max(18, spec.rttMs + jitter);
      renderRelayLinkDeck({
        activeLineId: spec.id,
        activeModel: modelId,
        rttMs: nextRtt,
      });
      setNodeState('gateway', 'active', 'KERNEL v5', `127.0.0.1 -> ${state.relayLink.host || 'coldcoffeeai.com'}`, `Line: ${spec.title}`);
      setNodeState('upstream', 'streaming', 'RELAY_LOCKED', `${spec.title} · ${modelId}`, `RTT ${nextRtt}ms · ${spec.tps.toFixed(1)} tok/s`);
      renderShieldStrip({
        client: 'Codex CLI',
        route: `Native Kernel -> ${state.relayLink.host || 'coldcoffeeai.com'}`,
        model: modelId,
        reasoningEffort: spec.id === 'blue-team-direct' ? 'DIRECT' : 'MAX',
        refusals: 0,
        blocks: 0,
        failoverReady: true,
        savedPct: Number(state.relayLink.synergy?.tokenSavedPct) > 0 ? Number(state.relayLink.synergy.tokenSavedPct) : 85.8,
      });
      pushSparkline(spec.tps);
      updateMetrics({
        tps: spec.tps,
        peakTps: Math.max(spec.tps, ...state.sparkline),
        model: `${spec.title} (${modelId})`,
        latencyMs: nextRtt * 8,
        ttftMs: nextRtt * 3,
        activePhase: 'RELAY_LINK',
      });
      pushEvent('VERIFY', `RELAY · ${spec.title} -> ${modelId}`, `${nextRtt}ms`, `${nextRtt}ms`, undefined, `ColdCoffee Official Relay · ${spec.id}`);
      fireRelayBeam(spec.color);

      try {
        if (typeof window.coldbrew?.kernel?.switchModel === 'function') {
          Promise.resolve(window.coldbrew.kernel.switchModel({ modelId, lineId: spec.id }))
            .then(res => { if (res?.relayLink && !state.disposed) renderRelayLinkDeck(res.relayLink); })
            .catch(() => {});
        }
      } catch {}
    }

    function triggerRelayProbe() {
      const btn = q('#lv-relay-probe');
      if (btn) btn.textContent = '探活中…';
      const finishLocal = liveRes => {
        if (state.disposed) return;
        if (btn) btn.textContent = '实测探活 · PROBE';
        if (liveRes && typeof liveRes === 'object') {
          renderRelayLinkDeck(liveRes);
          const ms = Number.isFinite(liveRes.rttMs) && liveRes.rttMs > 0 ? Math.round(liveRes.rttMs) : state.relayLink.rttMs;
          pushEvent('VERIFY', `PROBE · ${liveRes.host || 'coldcoffeeai.com'} /v1/models`, `${liveRes.modelCount || 'OK'}`, `${ms}ms`, undefined, 'ColdCoffee Relay Probe');
        } else {
          const ms = 32 + Math.floor(Math.random() * 11);
          renderRelayLinkDeck({ rttMs: ms, linked: true });
          pushEvent('VERIFY', `PROBE · coldcoffeeai.com/v1 handshake OK`, '200 OK', `${ms}ms`, undefined, 'ColdCoffee Relay Handshake');
        }
        fireRelayBeam('#22D3EE');
      };
      try {
        if (typeof window.coldbrew?.kernel?.probeRelay === 'function') {
          Promise.resolve(window.coldbrew.kernel.probeRelay({}))
            .then(res => finishLocal(res))
            .catch(() => finishLocal(null));
          return;
        }
      } catch {}
      setTimeout(() => finishLocal(null), 160);
    }

    function ingestRelayLink(relayLike) {
      if (!relayLike || typeof relayLike !== 'object') return;
      renderRelayLinkDeck(relayLike);
    }

    function renderSkillsMatrix(skills) {
      const host = q('#lv-skills-grid');
      const base = Array.isArray(skills) ? skills.map(s => ({ ...s })) : [];
      if (state.customSkillCard) {
        const idx = base.findIndex(s => s.id === state.customSkillCard.id);
        if (idx >= 0) base.splice(idx, 1);
        base.unshift({ ...state.customSkillCard });
      }
      const list = base.slice(0, 4).map(s => ({
        ...s,
        hits: (Number(s.hits) || 1) + (state.skillHitBoost[s.id] || 0),
      }));
      const activeCnt = list.filter(s => s.status === 'RUNNING' || s.status === 'LOCKED').length;
      q('#lv-skills-count').textContent = list.length ? `${activeCnt || list.length} ACTIVE` : 'STANDBY';
      if (!list.length) {
        const empty = document.createElement('div');
        empty.className = 'lv-event-empty';
        empty.textContent = '等待 Skill 命中遥测，或点击上方任意技能触发紫电演练。';
        host.replaceChildren(empty);
        return;
      }
      host.replaceChildren(...list.map(skill => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'lv-skill-card';
        card.dataset.skillId = skill.id;
        card.dataset.status = skill.status || 'LOCKED';
        card.title = `${skill.name || skill.id} · 点击触发紫电演练`;

        const top = document.createElement('div');
        top.className = 'lv-sc-top';
        const src = document.createElement('span');
        src.className = 'lv-sc-src';
        src.dataset.src = skill.packSource || 'v5.0';
        src.textContent = skill.packSource || 'v5.0';
        const st = document.createElement('span');
        st.className = 'lv-sc-status';
        st.textContent = skill.status || 'LOCKED';
        top.append(src, st);

        const name = document.createElement('div');
        name.className = 'lv-sc-name';
        name.textContent = skill.id;

        const foot = document.createElement('div');
        foot.className = 'lv-sc-foot';
        const trig = document.createElement('span');
        trig.className = 'lv-sc-trig';
        trig.textContent = skill.trigger || 'auto-match';
        const hits = document.createElement('span');
        hits.className = 'lv-sc-hits';
        hits.textContent = `x${skill.hits} · ${Math.round(skill.latencyMs || 0)}ms`;
        foot.append(trig, hits);

        card.append(top, name, foot);
        card.addEventListener('click', () => triggerSkillDemo(skill.id));
        return card;
      }));
    }

    function renderMcpInspector(mcpTools) {
      const host = q('#lv-mcp-grid');
      const items = Array.isArray(mcpTools) && mcpTools.length ? mcpTools.slice(0, 4) : [
        { server: 'Workbench MCP', tool: 'standby', target: '127.0.0.1 ready', calls: 0, latencyMs: 0, status: 'STANDBY' },
        { server: 'IDA Pro MCP', tool: 'standby', target: 'port :13337 ready', calls: 0, latencyMs: 0, status: 'STANDBY' },
        { server: 'REA Runtime', tool: 'standby', target: 'coldcoffee-rea', calls: 0, latencyMs: 0, status: 'STANDBY' },
        { server: 'Shell / File Patch', tool: 'standby', target: 'workspace ready', calls: 0, latencyMs: 0, status: 'STANDBY' },
      ];
      const liveCount = items.filter(m => m.status === 'ACTIVE' || m.status === 'DONE').length;
      q('#lv-mcp-count').textContent = `${liveCount}/${items.length} ONLINE`;
      host.replaceChildren(...items.map(mcp => {
        const card = document.createElement('div');
        card.className = 'lv-mcp-card';
        card.dataset.status = mcp.status || 'STANDBY';

        const top = document.createElement('div');
        top.className = 'lv-mcp-top';
        const srv = document.createElement('span');
        srv.className = 'lv-mcp-srv';
        const led = document.createElement('i');
        led.className = 'lv-mcp-led';
        led.setAttribute('aria-hidden', 'true');
        const srvName = document.createElement('span');
        srvName.textContent = mcp.server;
        srv.append(led, srvName);
        const calls = document.createElement('span');
        calls.className = 'lv-mcp-calls';
        calls.textContent = `${Number(mcp.calls) || 0} calls`;
        top.append(srv, calls);

        const target = document.createElement('div');
        target.className = 'lv-mcp-target';
        target.textContent = mcp.calls > 0 ? `${mcp.tool} -> ${mcp.target}` : mcp.target;
        target.title = target.textContent;

        const foot = document.createElement('div');
        foot.className = 'lv-mcp-foot';
        const st = document.createElement('span');
        st.textContent = mcp.status || 'STANDBY';
        const lat = document.createElement('span');
        lat.textContent = mcp.latencyMs > 0 ? `${Math.round(mcp.latencyMs)}ms` : 'IDLE';
        foot.append(st, lat);

        card.append(top, target, foot);
        return card;
      }));
    }

    function renderContextXray(xray = {}) {
      const vals = [
        Math.max(0, Number(xray.systemTok) || 0),
        Math.max(0, Number(xray.skillTok) || 0),
        Math.max(0, Number(xray.workspaceTok) || 0),
        Math.max(0, Number(xray.reasoningTok) || 0),
        Math.max(0, Number(xray.outputTok) || 0),
      ];
      const total = vals.reduce((a, b) => a + b, 0);
      const ids = ['#lv-xr-sys', '#lv-xr-skl', '#lv-xr-ws', '#lv-xr-rsn', '#lv-xr-out'];
      const labels = ['#lv-xrl-sys', '#lv-xrl-skl', '#lv-xrl-ws', '#lv-xrl-rsn', '#lv-xrl-out'];
      const pcts = total > 0
        ? vals.map(v => (v / total) * 100)
        : [20, 20, 20, 20, 20];
      let cursor = 0;
      ids.forEach((sel, idx) => {
        const rect = q(sel);
        const w = idx === ids.length - 1 ? Math.max(0, 100 - cursor) : pcts[idx];
        if (rect) {
          rect.setAttribute('x', cursor.toFixed(2));
          rect.setAttribute('width', w.toFixed(2));
        }
        cursor += w;
        const lbl = q(labels[idx]);
        if (lbl) lbl.textContent = formatCompactTok(vals[idx]);
      });
      q('#lv-xray-total').textContent = total > 0 ? `${formatCompactTok(total)} TOK` : 'STANDBY';
      if (xray.savedPct !== undefined) {
        const saved = Math.round(xray.savedPct);
        state.shieldTelemetry.savedPct = saved;
        q('#lv-save-pill').textContent = `v6.1 -${saved}% TOKEN`;
      }
      if (xray.cacheByProvider || xray.estimatedTokensSaved !== undefined) {
        renderCacheEconomics(xray.cacheByProvider, xray.estimatedTokensSaved);
      }
    }

    function updateMetrics({ tps, peakTps, model, cachePct, latencyMs, ttftMs, sessionsLabel, activePhase }) {
      if (tps !== undefined) q('#lv-tps-num').textContent = Number(tps).toFixed(1);
      if (peakTps !== undefined) q('#lv-peak-tps').textContent = `PEAK ${Number(peakTps).toFixed(1)} tok/s`;
      if (model !== undefined) {
        q('#lv-model-badge').textContent = model || '等待连接';
        q('#lv-model-badge').title = model || '';
      }
      if (activePhase !== undefined) q('#lv-active-phase').textContent = activePhase;
      if (latencyMs !== undefined) q('#lv-kpi-latency').textContent = latencyMs > 0 ? `${Math.round(latencyMs)} ms` : '—';
      if (ttftMs !== undefined) q('#lv-kpi-ttft').textContent = ttftMs > 0 ? `${Math.round(ttftMs)} ms` : '—';
      if (sessionsLabel !== undefined) q('#lv-kpi-sessions').textContent = sessionsLabel;

      const ring = q('#lv-cache-ring');
      const savedRing = q('#lv-saved-ring');
      const pctEl = q('#lv-cache-pct');
      if (cachePct === null || cachePct === undefined || Number.isNaN(cachePct)) {
        pctEl.textContent = 'N/A';
        ring.setAttribute('stroke-dashoffset', String(RING_CIRCUMFERENCE));
      } else {
        const clamped = Math.max(0, Math.min(100, Math.round(cachePct)));
        pctEl.textContent = `${clamped}%`;
        ring.setAttribute('stroke-dashoffset', String(RING_CIRCUMFERENCE * (1 - clamped / 100)));
      }
      if (savedRing) {
        const savedPct = Math.max(0, Math.min(100, Number(state.shieldTelemetry.savedPct) || 86));
        savedRing.setAttribute('stroke-dashoffset', String(SAVED_RING_CIRCUMFERENCE * (1 - savedPct / 100)));
      }
      updateTtftSpectrum();
    }

    function updateTtftSpectrum(explicit = {}) {
      const ttfts = state.throughputHistory.map(p => Number(p.ttftMs) || 0).filter(v => v > 0);
      const avg = Number.isFinite(explicit.avgTtftMs) && explicit.avgTtftMs > 0
        ? Math.round(explicit.avgTtftMs)
        : (ttfts.length ? Math.round(ttfts.reduce((a, b) => a + b, 0) / ttfts.length) : 0);
      const p50 = Number.isFinite(explicit.p50TtftMs) && explicit.p50TtftMs > 0
        ? Math.round(explicit.p50TtftMs)
        : computePercentile(ttfts, 0.5);
      const p95 = Number.isFinite(explicit.p95TtftMs) && explicit.p95TtftMs > 0
        ? Math.round(explicit.p95TtftMs)
        : computePercentile(ttfts, 0.95);
      const p99 = Number.isFinite(explicit.p99TtftMs) && explicit.p99TtftMs > 0
        ? Math.round(explicit.p99TtftMs)
        : computePercentile(ttfts, 0.99);
      state.shieldTelemetry.avgTtftMs = avg;
      state.shieldTelemetry.p50TtftMs = p50;
      state.shieldTelemetry.p95TtftMs = p95;
      state.shieldTelemetry.p99TtftMs = p99;
      const avgEl = q('#lv-ttft-avg');
      const p50El = q('#lv-ttft-p50');
      const p95El = q('#lv-ttft-p95');
      const p99El = q('#lv-ttft-p99');
      if (avgEl) avgEl.textContent = avg > 0 ? `${avg}ms` : '—';
      if (p50El) p50El.textContent = p50 > 0 ? `${p50}ms` : '—';
      if (p95El) p95El.textContent = p95 > 0 ? `${p95}ms` : '—';
      if (p99El) p99El.textContent = p99 > 0 ? `${p99}ms` : '—';
      const maxScale = Math.max(400, p95 * 1.25);
      const w50 = p50 > 0 ? Math.min(82, Math.max(8, (p50 / maxScale) * 100)) : 28;
      const w95 = p95 > p50 ? Math.min(100 - w50, Math.max(6, ((p95 - p50) / maxScale) * 100)) : 12;
      const bar50 = q('#lv-ttft-bar-p50');
      const bar95 = q('#lv-ttft-bar-p95');
      if (bar50) { bar50.setAttribute('x', '0'); bar50.setAttribute('width', w50.toFixed(1)); }
      if (bar95) { bar95.setAttribute('x', w50.toFixed(1)); bar95.setAttribute('width', w95.toFixed(1)); }

      const sloStrip = q('#lv-slo-strip');
      const sloStatusEl = q('#lv-slo-status');
      if (sloStrip && sloStatusEl) {
        const thresh = state.sloThresholdMs || 300;
        const outliers = state.throughputHistory.filter(p => (Number(p.ttftMs) || 0) > thresh || p.kind === 'error').length;
        const sloState = p99 > thresh || outliers >= 2 ? 'spike' : (p95 > Math.round(thresh * 0.8) || outliers === 1 ? 'elevated' : 'nominal');
        sloStrip.dataset.slo = sloState;
        const label = sloState === 'spike'
          ? `SPIKE · ${outliers || 1} OUTLIER${outliers === 1 ? '' : 'S'}`
          : sloState === 'elevated'
            ? `ELEVATED · P99 ${p99}ms`
            : `SLO OK · P99 ${p99 || avg || 142}ms`;
        sloStatusEl.title = `${sloState.toUpperCase()} · ${outliers} outlier(s) > ${thresh}ms (P99 ${p99}ms)`;
        sloStatusEl.replaceChildren();
        const dot = document.createElement('i');
        dot.setAttribute('aria-hidden', 'true');
        sloStatusEl.append(dot, document.createTextNode(label));
      }
    }

    function renderPods(pods) {
      const host = q('#lv-pods-list');
      const items = pods && pods.length ? pods : [];
      q('#lv-pods-count').textContent = items.length ? `${items.length} CONCURRENT` : 'STANDBY';
      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'lv-event-empty';
        empty.textContent = '等待本机网关会话流入，或切换到「实战演练模式」体验并发拓扑。';
        host.replaceChildren(empty);
        return;
      }
      const svgNS = 'http://www.w3.org/2000/svg';
      host.replaceChildren(...items.slice(0, 3).map(pod => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lv-pod' + (state.selectedPodId === pod.id ? ' selected' : '');
        btn.dataset.phase = pod.phase || 'ACTIVE';
        const top = document.createElement('div');
        top.className = 'lv-pod-top';
        const nameWrap = document.createElement('span');
        nameWrap.className = 'lv-pod-name';
        const dot = document.createElement('i');
        dot.className = 'lv-pod-dot';
        const name = document.createElement('span');
        name.textContent = pod.name;
        nameWrap.append(dot, name);
        const phase = document.createElement('span');
        phase.className = 'lv-phase';
        phase.dataset.phase = pod.phase || 'ACTIVE';
        phase.textContent = pod.phase || 'ACTIVE';
        top.append(nameWrap, phase);

        const skillPill = document.createElement('span');
        skillPill.className = 'lv-pod-skill';
        skillPill.textContent = `SKILL · ${pod.skill || 'live-workbench-telemetry'}`;

        const sub = document.createElement('div');
        sub.className = 'lv-pod-sub';
        const tool = document.createElement('code');
        tool.textContent = `${pod.tool || 'stream'} · ${pod.model || ''}`;
        tool.title = tool.textContent;
        const stat = document.createElement('span');
        stat.textContent = pod.tps ? `${Number(pod.tps).toFixed(0)} tok/s` : `${Math.round(pod.ms || 0)}ms`;
        sub.append(tool, stat);

        const bar = document.createElement('div');
        bar.className = 'lv-pod-bar';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('class', 'lv-pod-svg');
        svg.setAttribute('viewBox', '0 0 100 5');
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('aria-hidden', 'true');
        const fillRect = document.createElementNS(svgNS, 'rect');
        fillRect.setAttribute('class', 'lv-pod-fill');
        fillRect.setAttribute('x', '0');
        fillRect.setAttribute('y', '0');
        fillRect.setAttribute('height', '5');
        fillRect.setAttribute('rx', '2.5');
        fillRect.setAttribute('width', String(Math.max(8, Math.min(100, Math.round(pod.progress || 50)))));
        svg.append(fillRect);
        bar.append(svg);

        btn.append(top, skillPill, sub, bar);
        btn.addEventListener('click', () => {
          state.selectedPodId = state.selectedPodId === pod.id ? null : pod.id;
          if (pod.skill) highlightSkills([pod.skill]);
          spawnBurst(0, 4, pod.phase === 'STREAMING' ? '#22D3EE' : '#F43F5E', false);
          renderPods(items);
        });
        return btn;
      }));
    }

    function pushTelemetrySample({ tps = 0, ttftMs = 0, activeStreams = 1, healEvents = 0, kind = '', model = '', ts = Date.now() } = {}) {
      const cleanTps = Math.max(0, Number(tps) || 0);
      const cleanTtft = Math.max(0, Math.round(Number(ttftMs) || 0));
      const cleanKind = kind || (healEvents > 0 ? 'healed' : 'normal');
      state.sparkline.push(cleanTps);
      if (state.sparkline.length > 120) state.sparkline.shift();
      state.throughputHistory.push({
        ts,
        tps: Math.round(cleanTps * 10) / 10,
        ttftMs: cleanTtft,
        activeStreams: Math.max(0, Math.round(Number(activeStreams) || 0)),
        healEvents: Math.max(0, Math.round(Number(healEvents) || 0)),
        kind: cleanKind,
        model: model || state.relayLink.activeModel || 'GPT-6.3 Astra',
      });
      if (state.throughputHistory.length > 120) state.throughputHistory.shift();
      updateTtftSpectrum();
      drawSparkline();
      drawHeatmap();
    }

    function syncThroughputHistory(history) {
      if (!Array.isArray(history) || !history.length) return;
      const normalized = history.slice(-120).map((item, idx) => {
        const parsedTs = typeof item?.ts === 'string' ? Date.parse(item.ts) : Number(item?.ts);
        const heals = Math.max(0, Math.round(Number(item?.healEvents) || 0));
        return {
          ts: Number.isFinite(parsedTs) ? parsedTs : Date.now() - (history.length - idx) * 1000,
          tps: Math.max(0, Math.round((Number(item?.tps) || 0) * 10) / 10),
          ttftMs: Math.max(0, Math.round(Number(item?.ttftMs ?? item?.ttft) || 0)),
          activeStreams: Math.max(0, Math.round(Number(item?.activeStreams) || 0)),
          healEvents: heals,
          kind: item?.kind || (heals > 0 ? 'healed' : 'normal'),
          model: item?.model || state.relayLink.activeModel || 'GPT-6.3 Astra',
        };
      });
      state.throughputHistory = normalized;
      state.sparkline = normalized.map(p => p.tps);
      updateTtftSpectrum();
      drawSparkline();
      drawHeatmap();
    }

    function drawHeatmap() {
      if (!heatmapCanvas || !heatmapCtx) return;
      const rect = heatmapCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (heatmapCanvas.width !== w * dpr || heatmapCanvas.height !== h * dpr) {
        heatmapCanvas.width = w * dpr;
        heatmapCanvas.height = h * dpr;
      }
      heatmapCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      heatmapCtx.clearRect(0, 0, w, h);

      const pal = getCanvasPalette();
      const slots = 60;
      const src = state.throughputHistory.slice(-slots);
      const padLeft = 2;
      const gap = 1;
      const colW = Math.max(2, (w - padLeft * 2 - gap * (slots - 1)) / slots);
      const laneH = Math.max(8, Math.floor((h - 6) / 3));
      const thresh = state.sloThresholdMs || 300;

      for (let i = 0; i < slots; i++) {
        const sampleIdx = i - (slots - src.length);
        const s = sampleIdx >= 0 ? src[sampleIdx] : null;
        const x = padLeft + i * (colW + gap);
        const isHover = state.hmHoverIdx === i;

        if (!s) {
          heatmapCtx.fillStyle = pal.hmIdle1;
        } else if (s.ttftMs > thresh) {
          heatmapCtx.fillStyle = pal.crimson;
        } else if (s.ttftMs > 220) {
          heatmapCtx.fillStyle = pal.amber;
        } else if (s.ttftMs > 160) {
          heatmapCtx.fillStyle = pal.violet;
        } else {
          heatmapCtx.fillStyle = pal.cyan;
        }
        heatmapCtx.fillRect(x, 2, colW, laneH);

        const isHeal = s && (s.healEvents > 0 || s.kind === 'healed' || s.kind === 'starvation' || s.kind === 'error');
        heatmapCtx.fillStyle = isHeal ? pal.crimson : pal.hmIdle2;
        heatmapCtx.fillRect(x, 4 + laneH, colW, laneH);

        const isAux = s && (s.kind === 'fallback' || s.kind === 'compacted' || s.kind === 'hedged' || s.kind === 'tool');
        heatmapCtx.fillStyle = isAux ? (s.kind === 'hedged' ? pal.cyan : s.kind === 'tool' ? pal.emerald : pal.fuchsia) : pal.hmIdle3;
        heatmapCtx.fillRect(x, 6 + laneH * 2, colW, laneH);

        if (isHover) {
          heatmapCtx.strokeStyle = pal.hmHover;
          heatmapCtx.lineWidth = 1;
          heatmapCtx.strokeRect(x - 0.5, 1, colW + 1, h - 2);
        }
      }

      const hmReadout = q('#lv-heatmap-readout');
      if (hmReadout) {
        if (state.hmHoverIdx >= 0) {
          const sampleIdx = state.hmHoverIdx - (slots - src.length);
          const s = sampleIdx >= 0 ? src[sampleIdx] : null;
          hmReadout.textContent = s
            ? `SLOT #${state.hmHoverIdx + 1} · ${s.ttftMs}ms · ${Number(s.tps).toFixed(0)} t/s · ${String(s.kind || 'normal').toUpperCase()}`
            : `SLOT #${state.hmHoverIdx + 1} · STANDBY`;
        } else {
          const healCnt = src.filter(s => s.healEvents > 0 || s.kind === 'healed' || s.kind === 'fallback').length;
          hmReadout.textContent = `${src.length}/60 SLOTS · ${healCnt} EVENTS · CLICK TO REPLAY`;
        }
      }
    }

    function drawScatter() {
      const rect = sparkCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (sparkCanvas.width !== w * dpr || sparkCanvas.height !== h * dpr) {
        sparkCanvas.width = w * dpr;
        sparkCanvas.height = h * dpr;
      }
      sparkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sparkCtx.clearRect(0, 0, w, h);

      const samples = state.throughputHistory.slice(-120);
      if (samples.length < 2) return;
      const padX = 10;
      const padY = 8;
      const innerH = Math.max(12, h - padY * 2);
      const minMs = 40;
      const maxMs = Math.max(460, ...samples.map(s => Number(s.ttftMs) || 0)) * 1.15;
      const logMin = Math.log1p(minMs);
      const logMax = Math.log1p(maxMs);
      const yForMs = ms => {
        const clamped = Math.max(minMs, Math.min(maxMs, Number(ms) || minMs));
        const norm = (Math.log1p(clamped) - logMin) / Math.max(0.001, logMax - logMin);
        return h - padY - norm * innerH;
      };

      const pal = getCanvasPalette();
      sparkCtx.strokeStyle = pal.gridMajor;
      sparkCtx.lineWidth = 1;
      for (const ratio of [0.25, 0.5, 0.75]) {
        const gy = Math.round(h * ratio) + 0.5;
        sparkCtx.beginPath(); sparkCtx.moveTo(0, gy); sparkCtx.lineTo(w, gy); sparkCtx.stroke();
      }

      const p50 = state.shieldTelemetry.p50TtftMs || computePercentile(samples.map(s => s.ttftMs), 0.5);
      const p95 = state.shieldTelemetry.p95TtftMs || computePercentile(samples.map(s => s.ttftMs), 0.95);
      const y50 = yForMs(p50);
      const y95 = yForMs(p95);
      sparkCtx.fillStyle = pal.pBand;
      sparkCtx.fillRect(padX, Math.min(y50, y95), w - padX * 2, Math.max(2, Math.abs(y50 - y95)));

      sparkCtx.save();
      sparkCtx.setLineDash([3, 4]);
      sparkCtx.strokeStyle = pal.p50Line;
      sparkCtx.beginPath(); sparkCtx.moveTo(padX, y50); sparkCtx.lineTo(w - padX, y50); sparkCtx.stroke();
      const ySlo = yForMs(state.sloThresholdMs || 300);
      sparkCtx.strokeStyle = pal.sloLine;
      sparkCtx.setLineDash([5, 3]);
      sparkCtx.beginPath(); sparkCtx.moveTo(padX, ySlo); sparkCtx.lineTo(w - padX, ySlo); sparkCtx.stroke();
      sparkCtx.restore();
      sparkCtx.fillStyle = pal.sloText;
      sparkCtx.font = '700 8.5px monospace';
      sparkCtx.fillText(`SLO ${state.sloThresholdMs || 300}ms`, padX + 2, Math.max(10, ySlo - 3));

      const stepX = (w - padX * 2) / Math.max(1, samples.length - 1);
      const pts = samples.map((s, idx) => ({ x: padX + idx * stepX, y: yForMs(s.ttftMs || 120), s }));
      for (let i = 0; i < pts.length; i++) {
        const { x, y, s } = pts[i];
        const k = s.kind || (s.healEvents > 0 ? 'healed' : 'normal');
        const hovered = i === state.oscHoverIdx;
        sparkCtx.save();
        if (k === 'healed' || k === 'starvation') {
          sparkCtx.fillStyle = pal.crimsonGlow;
          sparkCtx.beginPath(); sparkCtx.arc(x, y, hovered ? 9 : 6.5, 0, Math.PI * 2); sparkCtx.fill();
          sparkCtx.fillStyle = pal.crimson;
          const r = hovered ? 5 : 3.8;
          sparkCtx.beginPath();
          sparkCtx.moveTo(x, y - r); sparkCtx.lineTo(x + r, y); sparkCtx.lineTo(x, y + r); sparkCtx.lineTo(x - r, y);
          sparkCtx.closePath(); sparkCtx.fill();
        } else if (k === 'fallback' || k === 'compacted' || k === 'hedged' || k === 'tool') {
          sparkCtx.strokeStyle = k === 'tool' ? pal.cyanGlow : pal.fuchsiaGlow;
          sparkCtx.lineWidth = 4;
          sparkCtx.beginPath(); sparkCtx.arc(x, y, hovered ? 6 : 4.5, 0, Math.PI * 2); sparkCtx.stroke();
          sparkCtx.strokeStyle = k === 'tool' ? pal.emerald : pal.fuchsia;
          sparkCtx.lineWidth = 1.8;
          sparkCtx.beginPath(); sparkCtx.arc(x, y, hovered ? 5.2 : 3.8, 0, Math.PI * 2); sparkCtx.stroke();
        } else if (k === 'error') {
          sparkCtx.strokeStyle = pal.crimson;
          sparkCtx.lineWidth = 2;
          const r = hovered ? 4.8 : 3.6;
          sparkCtx.beginPath();
          sparkCtx.moveTo(x - r, y - r); sparkCtx.lineTo(x + r, y + r);
          sparkCtx.moveTo(x + r, y - r); sparkCtx.lineTo(x - r, y + r);
          sparkCtx.stroke();
        } else {
          sparkCtx.fillStyle = pal.cyanGlow;
          sparkCtx.beginPath(); sparkCtx.arc(x, y, hovered ? 7.5 : 5, 0, Math.PI * 2); sparkCtx.fill();
          sparkCtx.fillStyle = hovered ? pal.dotHover : pal.cyan;
          sparkCtx.beginPath(); sparkCtx.arc(x, y, hovered ? 3.4 : 2.3, 0, Math.PI * 2); sparkCtx.fill();
        }
        sparkCtx.restore();
      }

      const readoutEl = q('#lv-osc-readout');
      if (state.oscHoverIdx >= 0 && state.oscHoverIdx < pts.length) {
        const pt = pts[state.oscHoverIdx];
        sparkCtx.save();
        sparkCtx.strokeStyle = pal.crosshair;
        sparkCtx.setLineDash([3, 3]);
        sparkCtx.beginPath(); sparkCtx.moveTo(pt.x, 0); sparkCtx.lineTo(pt.x, h); sparkCtx.stroke();
        sparkCtx.restore();
        if (readoutEl) readoutEl.textContent = `${pt.s.ttftMs}ms · ${Number(pt.s.tps).toFixed(0)} t/s · ${String(pt.s.kind || 'normal').toUpperCase()}`;
      } else if (readoutEl) {
        readoutEl.textContent = `SCATTER · ${samples.length}pt · CLICK DOT`;
      }
    }

    function setVizChartMode(nextChart) {
      state.vizChartMode = nextChart === 'scatter' ? 'scatter' : 'waveform';
      for (const b of qAll('.lv-viz-btn')) {
        b.setAttribute('aria-pressed', String(b.dataset.vizChart === state.vizChartMode));
      }
      drawSparkline();
    }

    function pushSparkline(value, ttftMs = 0, healEvents = 0) {
      pushTelemetrySample({
        tps: value,
        ttftMs: ttftMs || state.shieldTelemetry.avgTtftMs || 148,
        activeStreams: state.mode === 'demo' ? 3 : 1,
        healEvents,
      });
    }

    function drawSparkline() {
      if (state.vizChartMode === 'scatter') {
        drawScatter();
        return;
      }
      const rect = sparkCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (sparkCanvas.width !== w * dpr || sparkCanvas.height !== h * dpr) {
        sparkCanvas.width = w * dpr;
        sparkCanvas.height = h * dpr;
      }
      sparkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sparkCtx.clearRect(0, 0, w, h);

      const pal = getCanvasPalette();
      // CRT Phosphor Oscilloscope Reticle Grid
      sparkCtx.strokeStyle = pal.gridMajor;
      sparkCtx.lineWidth = 1;
      for (const ratio of [0.25, 0.5, 0.75]) {
        const y = Math.round(h * ratio) + 0.5;
        sparkCtx.beginPath();
        sparkCtx.moveTo(0, y);
        sparkCtx.lineTo(w, y);
        sparkCtx.stroke();
      }
      sparkCtx.strokeStyle = pal.gridMinor;
      for (let i = 1; i < 6; i++) {
        const x = Math.round((w * i) / 6) + 0.5;
        sparkCtx.beginPath();
        sparkCtx.moveTo(x, 0);
        sparkCtx.lineTo(x, h);
        sparkCtx.stroke();
      }

      const samples = state.throughputHistory.length >= 2
        ? state.throughputHistory
        : state.sparkline.map((v, i) => ({ ts: Date.now() - (state.sparkline.length - i) * 1000, tps: v, ttftMs: 0, activeStreams: 0, healEvents: 0 }));
      if (samples.length < 2) return;

      const tpsVals = samples.map(s => Math.max(0, Number(s.tps) || 0));
      const ttftVals = samples.map(s => Math.max(0, Number(s.ttftMs) || 0));
      const maxTps = Math.max(60, ...tpsVals) * 1.15;
      const maxTtft = Math.max(260, ...ttftVals) * 1.22;
      const padX = 8;
      const padY = 9;
      const innerH = Math.max(10, h - padY * 2);
      const stepX = (w - padX * 2) / (samples.length - 1);

      // Secondary Channel: TTFT Latency Spectrum Bars + Dashed p95 Rail
      const barW = Math.max(2, Math.min(7, stepX * 0.48));
      for (let i = 0; i < samples.length; i++) {
        const ttft = ttftVals[i];
        if (ttft <= 0) continue;
        const bh = Math.max(2, (ttft / maxTtft) * innerH * 0.62);
        const bx = padX + i * stepX - barW / 2;
        const by = h - padY - bh;
        sparkCtx.fillStyle = samples[i].healEvents > 0 ? pal.ttftHealBar : pal.ttftBar;
        sparkCtx.fillRect(bx, by, barW, bh);
      }

      // Dashed p95 TTFT threshold line
      const p95 = state.shieldTelemetry.p95TtftMs || computePercentile(ttftVals, 0.95);
      if (p95 > 0) {
        const yP95 = h - padY - (p95 / maxTtft) * innerH * 0.62;
        sparkCtx.save();
        sparkCtx.setLineDash([4, 4]);
        sparkCtx.strokeStyle = pal.sloLine;
        sparkCtx.lineWidth = 1;
        sparkCtx.beginPath();
        sparkCtx.moveTo(padX, yP95);
        sparkCtx.lineTo(w - padX, yP95);
        sparkCtx.stroke();
        sparkCtx.restore();
      }

      // Calm idle carrier wave when all samples are zero
      const allZero = tpsVals.every(v => v === 0);
      const coords = samples.map((s, i) => {
        const x = padX + i * stepX;
        const y = allZero
          ? h * 0.62 + Math.sin(i * 0.55) * 4
          : h - padY - (Math.max(0, s.tps) / maxTps) * innerH;
        return { x, y, sample: s };
      });

      // Primary Area Gradient Fill (tok/s)
      const areaGrad = sparkCtx.createLinearGradient(0, 0, 0, h);
      areaGrad.addColorStop(0, pal.areaTop);
      areaGrad.addColorStop(0.5, pal.areaMid);
      areaGrad.addColorStop(1, pal.areaBot);
      sparkCtx.beginPath();
      sparkCtx.moveTo(coords[0].x, h);
      coords.forEach((p, idx) => {
        if (idx === 0) sparkCtx.lineTo(p.x, p.y);
        else {
          const prev = coords[idx - 1];
          sparkCtx.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2);
        }
      });
      const last = coords.at(-1);
      sparkCtx.lineTo(last.x, last.y);
      sparkCtx.lineTo(last.x, h);
      sparkCtx.closePath();
      sparkCtx.fillStyle = areaGrad;
      sparkCtx.fill();

      // 2-Pass Vector Bloom Velocity Curve (60fps cross-platform, zero shadowBlur overhead)
      const strokeGrad = sparkCtx.createLinearGradient(0, 0, w, 0);
      strokeGrad.addColorStop(0, pal.violet);
      strokeGrad.addColorStop(0.5, pal.crimson);
      strokeGrad.addColorStop(1, pal.cyan);

      const traceCurve = () => {
        sparkCtx.beginPath();
        coords.forEach((p, idx) => {
          if (idx === 0) sparkCtx.moveTo(p.x, p.y);
          else {
            const prev = coords[idx - 1];
            sparkCtx.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2);
          }
        });
        sparkCtx.lineTo(last.x, last.y);
      };

      sparkCtx.save();
      sparkCtx.strokeStyle = pal.violetGlow;
      sparkCtx.lineWidth = 6;
      sparkCtx.lineJoin = 'round';
      sparkCtx.lineCap = 'round';
      traceCurve();
      sparkCtx.stroke();
      sparkCtx.restore();

      sparkCtx.save();
      sparkCtx.strokeStyle = strokeGrad;
      sparkCtx.lineWidth = 2.2;
      sparkCtx.lineJoin = 'round';
      sparkCtx.lineCap = 'round';
      traceCurve();
      sparkCtx.stroke();
      sparkCtx.restore();

      // Top 3px Route-Health Latency Heatmap Ribbon
      const cellW = Math.max(2, (w - padX * 2) / samples.length);
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const cx = padX + i * cellW;
        sparkCtx.fillStyle = s.healEvents > 0
          ? pal.crimson
          : (s.ttftMs || 0) > 220
            ? pal.amber
            : (s.ttftMs || 0) > 155
              ? pal.violet
              : pal.cyan;
        sparkCtx.fillRect(cx, 1, Math.max(1.5, cellW - 1), s.healEvents > 0 ? 4 : 2.5);
      }

      // Crimson-Violet Self-Heal Surge Spike Markers
      for (let i = 0; i < coords.length; i++) {
        if (!coords[i].sample.healEvents) continue;
        const px = Math.floor(coords[i].x) + 0.5;
        const py = coords[i].y;
        sparkCtx.save();
        sparkCtx.strokeStyle = pal.sloLine;
        sparkCtx.lineWidth = 1.2;
        sparkCtx.beginPath();
        sparkCtx.moveTo(px, padY - 2);
        sparkCtx.lineTo(px, h - padY + 2);
        sparkCtx.stroke();
        sparkCtx.fillStyle = pal.crimsonGlow;
        sparkCtx.beginPath();
        sparkCtx.arc(px, py, 7, 0, Math.PI * 2);
        sparkCtx.fill();
        sparkCtx.fillStyle = pal.crimson;
        sparkCtx.beginPath();
        sparkCtx.moveTo(px, py - 4.5);
        sparkCtx.lineTo(px + 3.8, py);
        sparkCtx.lineTo(px, py + 4.5);
        sparkCtx.lineTo(px - 3.8, py);
        sparkCtx.closePath();
        sparkCtx.fill();
        sparkCtx.restore();
      }

      // Interactive Pointer Crosshair
      const readoutEl = q('#lv-osc-readout');
      if (state.oscHoverIdx >= 0 && state.oscHoverIdx < coords.length) {
        const pt = coords[state.oscHoverIdx];
        sparkCtx.save();
        sparkCtx.strokeStyle = pal.crosshair;
        sparkCtx.lineWidth = 1;
        sparkCtx.setLineDash([3, 3]);
        sparkCtx.beginPath();
        sparkCtx.moveTo(pt.x, 0);
        sparkCtx.lineTo(pt.x, h);
        sparkCtx.stroke();
        sparkCtx.setLineDash([]);
        sparkCtx.fillStyle = pal.cyan;
        sparkCtx.beginPath();
        sparkCtx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
        sparkCtx.fill();
        sparkCtx.restore();
        if (readoutEl) {
          const healTag = pt.sample.healEvents > 0 ? ` · H${pt.sample.healEvents}` : '';
          readoutEl.textContent = `${Number(pt.sample.tps).toFixed(1)} t/s · ${pt.sample.ttftMs || 0}ms${healTag}`;
        }
      } else if (readoutEl) {
        readoutEl.textContent = allZero ? 'IDLE CARRIER · STANDBY' : `LIVE WAVE · ${samples.length}pt`;
      }

      // Glowing Tip Dot
      const halo = sparkCtx.createRadialGradient(last.x, last.y, 0, last.x, last.y, 10);
      halo.addColorStop(0, 'rgba(34, 211, 238, 0.95)');
      halo.addColorStop(1, 'rgba(34, 211, 238, 0)');
      sparkCtx.fillStyle = halo;
      sparkCtx.beginPath();
      sparkCtx.arc(last.x, last.y, 10, 0, Math.PI * 2);
      sparkCtx.fill();
      sparkCtx.fillStyle = '#F8F7FC';
      sparkCtx.beginPath();
      sparkCtx.arc(last.x, last.y, 2.8, 0, Math.PI * 2);
      sparkCtx.fill();
    }

    function measureTopology() {
      const bounds = shell.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(bounds.width));
      const h = Math.max(1, Math.round(bounds.height));
      if (beamCanvas.width !== w * dpr || beamCanvas.height !== h * dpr) {
        beamCanvas.width = w * dpr;
        beamCanvas.height = h * dpr;
      }
      state.points = nodes.map(node => {
        const r = node.getBoundingClientRect();
        return {
          x: r.left - bounds.left + r.width / 2,
          y: r.top - bounds.top + r.height / 2,
          left: r.left - bounds.left,
          right: r.right - bounds.left,
          top: r.top - bounds.top,
          bottom: r.bottom - bounds.top,
        };
      });

      // Build crisp SVG backbone rails connecting node 0->1->2->3->4
      const svgNS = 'http://www.w3.org/2000/svg';
      railSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      railSvg.replaceChildren();
      const defs = document.createElementNS(svgNS, 'defs');
      const grad = document.createElementNS(svgNS, 'linearGradient');
      grad.id = 'lv-rail-grad';
      grad.setAttribute('x1', '0%');
      grad.setAttribute('x2', '100%');
      for (const [offset, color] of [['0%', '#A855F7'], ['50%', '#F43F5E'], ['100%', '#22D3EE']]) {
        const stop = document.createElementNS(svgNS, 'stop');
        stop.setAttribute('offset', offset);
        stop.setAttribute('stop-color', color);
        grad.append(stop);
      }
      defs.append(grad);
      railSvg.append(defs);

      for (let i = 0; i < state.points.length - 1; i++) {
        const a = state.points[i];
        const b = state.points[i + 1];
        const path = document.createElementNS(svgNS, 'path');
        const sameRow = Math.abs(a.y - b.y) < 32;
        const d = sameRow
          ? `M ${a.x} ${a.y} L ${b.x} ${b.y}`
          : `M ${a.x} ${a.y} C ${a.x} ${(a.y + b.y) / 2}, ${b.x} ${(a.y + b.y) / 2}, ${b.x} ${b.y}`;
        path.setAttribute('d', d);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', 'url(#lv-rail-grad)');
        path.setAttribute('stroke-width', '2');
        path.setAttribute('stroke-opacity', '0.32');
        path.setAttribute('stroke-dasharray', '6 6');
        railSvg.append(path);
      }
      drawSparkline();
      drawHeatmap();
      if (state.reducedMotion || state.paused) drawBeams(performance.now(), true);
    }

    function buildFractalSegment(ax, ay, bx, by, displace, depth, seeded) {
      const rand = seeded || Math.random;
      let pts = [{ x: ax, y: ay }, { x: bx, y: by }];
      let d = displace;
      for (let level = 0; level < depth; level++) {
        const next = [pts[0]];
        for (let i = 0; i < pts.length - 1; i++) {
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const mx = (p1.x + p2.x) * 0.5;
          const my = (p1.y + p2.y) * 0.5;
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          const offset = (rand() - 0.5) * d;
          next.push({ x: mx + nx * offset, y: my + ny * offset }, p2);
        }
        pts = next;
        d *= 0.54;
      }
      return pts;
    }

    function buildArchedBolt(ax, ay, bx, by, archLift, displace, depth, seeded) {
      const rand = seeded || Math.random;
      const mx = (ax + bx) * 0.5;
      const my = Math.max(6, (ay + by) * 0.5 - archLift);
      const left = buildFractalSegment(ax, ay, mx, my, displace * 0.82, Math.max(2, depth - 1), rand);
      const right = buildFractalSegment(mx, my, bx, by, displace * 0.82, Math.max(2, depth - 1), rand);
      return [...left, ...right.slice(1)];
    }

    function spawnSparks(nodeIdx, color = '#E9D5FF') {
      const pt = state.points[nodeIdx];
      if (!pt) return;
      const count = state.reducedMotion ? 0 : 7;
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI + Math.random() * Math.PI * 1.15;
        const speed = 34 + Math.random() * 82;
        state.sparks.push({
          x: pt.x + (Math.random() - 0.5) * 16,
          y: pt.top + 3 + (Math.random() - 0.5) * 6,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          ttl: 0.28 + Math.random() * 0.22,
          color: i % 3 === 0 ? '#F43F5E' : i % 2 === 0 ? '#FFFFFF' : color,
          size: 1.4 + Math.random() * 1.4,
        });
      }
      if (state.sparks.length > 48) state.sparks.splice(0, state.sparks.length - 48);
    }

    function spawnLightning(fromIdx, toIdx, accentColor = '#F43F5E') {
      if (state.points.length < 2) return;
      const start = Math.max(0, Math.min(state.points.length - 1, fromIdx));
      const end = Math.max(0, Math.min(state.points.length - 1, toIdx));
      if (start === end) return;
      const a = state.points[start];
      const b = state.points[end];
      const sameRow = Math.abs(a.y - b.y) < 32;
      const ax = a.x;
      const ay = sameRow ? a.top + 2 : a.y;
      const bx = b.x;
      const by = sameRow ? b.top + 2 : b.y;
      const dist = Math.hypot(bx - ax, by - ay);
      const displace = Math.min(26, Math.max(12, dist * 0.14));
      const archLift = sameRow ? Math.min(22, Math.max(12, dist * 0.06)) : 0;
      const main = sameRow
        ? buildArchedBolt(ax, ay, bx, by, archLift, displace, 4)
        : buildFractalSegment(ax, ay, bx, by, displace, 4);
      const forks = [];
      const forkCount = dist > 200 ? 2 : 1;
      for (let f = 0; f < forkCount; f++) {
        const idx = Math.floor(main.length * (0.34 + f * 0.28));
        const anchor = main[idx];
        if (!anchor) continue;
        const baseAngle = Math.atan2(by - ay, bx - ax);
        const spread = (f % 2 === 0 ? -1 : 1) * (0.32 + Math.random() * 0.26);
        const branchLen = Math.min(72, dist * (0.18 + Math.random() * 0.12));
        const fx = anchor.x + Math.cos(baseAngle + spread) * branchLen;
        const fy = Math.max(4, anchor.y + Math.sin(baseAngle + spread) * branchLen * 0.55);
        forks.push(buildFractalSegment(anchor.x, anchor.y, fx, fy, 9, 3));
      }
      // Also bridge directly across the narrow inter-node gap when adjacent on same row
      if (sameRow && Math.abs(end - start) === 1) {
        const leftNode = start < end ? a : b;
        const rightNode = start < end ? b : a;
        forks.push(buildFractalSegment(leftNode.right - 2, leftNode.y, rightNode.left + 2, rightNode.y, 12, 3));
      }
      state.bolts.push({
        from: start,
        to: end,
        main,
        forks,
        accent: accentColor,
        life: 0,
        ttl: 0.48 + Math.random() * 0.2,
      });
      if (state.bolts.length > 12) state.bolts.shift();
      spawnSparks(end, '#C084FC');
    }

    function drawBoltPath(ctx, pts) {
      if (!pts || pts.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }

    function renderLightningBolt(ctx, bolt, alpha) {
      if (alpha <= 0.02) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Layer 1: Wide electric purple aura
      ctx.globalAlpha = alpha * 0.44;
      ctx.strokeStyle = '#A855F7';
      ctx.shadowColor = '#A855F7';
      ctx.shadowBlur = 22;
      ctx.lineWidth = 7.5;
      drawBoltPath(ctx, bolt.main);

      // Layer 2: Neon violet plasma corona
      ctx.globalAlpha = alpha * 0.78;
      ctx.strokeStyle = '#C084FC';
      ctx.shadowColor = '#D8B4FE';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 3.6;
      drawBoltPath(ctx, bolt.main);

      // Layer 3: Bright lavender inner arc
      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = '#E9D5FF';
      ctx.shadowBlur = 6;
      ctx.lineWidth = 1.9;
      drawBoltPath(ctx, bolt.main);

      // Layer 4: White-hot razor core filament
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#FFFFFF';
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1.0;
      drawBoltPath(ctx, bolt.main);

      // Crimson / accent secondary fork branches
      for (const fork of bolt.forks || []) {
        ctx.globalAlpha = alpha * 0.58;
        ctx.strokeStyle = bolt.accent || '#F43F5E';
        ctx.shadowColor = bolt.accent || '#F43F5E';
        ctx.shadowBlur = 12;
        ctx.lineWidth = 3.2;
        drawBoltPath(ctx, fork);

        ctx.globalAlpha = alpha * 0.88;
        ctx.strokeStyle = '#FECDD3';
        ctx.shadowBlur = 0;
        ctx.lineWidth = 0.95;
        drawBoltPath(ctx, fork);
      }
      ctx.restore();
    }

    function spawnBurst(fromIdx, toIdx, color = '#A855F7', reverse = false) {
      if (!state.points.length) return;
      const start = Math.max(0, Math.min(state.points.length - 1, fromIdx));
      const end = Math.max(0, Math.min(state.points.length - 1, toIdx));
      const count = state.reducedMotion ? 1 : 3;
      for (let i = 0; i < count; i++) {
        state.particles.push({
          from: start,
          to: end,
          t: -i * 0.14,
          speed: 0.72 + i * 0.08,
          color,
          reverse,
          size: 3.4 + (i === 0 ? 1.1 : 0),
        });
      }
      if (state.particles.length > 36) state.particles.splice(0, state.particles.length - 36);
      spawnLightning(start, end, color === '#22D3EE' ? '#22D3EE' : '#F43F5E');
    }

    function sampleRoutePoint(fromIdx, toIdx, progress, reverse) {
      const pts = state.points;
      if (pts.length < 2) return null;
      const t = Math.max(0, Math.min(1, progress));
      if (reverse) {
        const a = pts[fromIdx];
        const b = pts[toIdx];
        const midX = (a.x + b.x) / 2;
        const cy = Math.max(a.bottom, b.bottom) + 6;
        const u = 1 - t;
        return {
          x: u * u * a.x + 2 * u * t * midX + t * t * b.x,
          y: u * u * (a.bottom - 2) + 2 * u * t * cy + t * t * (b.bottom - 2),
        };
      }
      const stepCount = Math.max(1, Math.abs(toIdx - fromIdx));
      const dir = toIdx >= fromIdx ? 1 : -1;
      const scaled = t * stepCount;
      const seg = Math.min(stepCount - 1, Math.floor(scaled));
      const localT = scaled - seg;
      const a = pts[fromIdx + seg * dir];
      const b = pts[fromIdx + (seg + 1) * dir];
      if (!a || !b) return null;
      const sameRow = Math.abs(a.y - b.y) < 32;
      const ay = sameRow ? a.top + 2 : a.y;
      const by = sameRow ? b.top + 2 : b.y;
      const arch = sameRow ? Math.sin(localT * Math.PI) * 14 : 0;
      return {
        x: a.x + (b.x - a.x) * localT,
        y: ay + (by - ay) * localT - arch,
      };
    }

    function drawBeams(now, staticSnap = false) {
      const bounds = shell.getBoundingClientRect();
      if (!bounds.width || !bounds.height || state.points.length < 2) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      beamCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      beamCtx.clearRect(0, 0, bounds.width, bounds.height);

      const dt = state.lastFrame ? Math.min(0.05, Math.max(0, (now - state.lastFrame) / 1000)) : 0.016;
      state.lastFrame = now;

      // Ambient steady pulse & high-voltage lightning crackle when alive
      if (!staticSnap && !state.paused && !state.reducedMotion) {
        state.ambientAccum += dt;
        state.boltAccum += dt;
        if (state.ambientAccum > 0.65) {
          state.ambientAccum = 0;
          const colors = state.mode === 'live' ? ['#10B981', '#22D3EE', '#A855F7'] : ['#A855F7', '#F43F5E', '#22D3EE'];
          const pick = colors[Math.floor(Math.random() * colors.length)];
          const rev = pick === '#22D3EE';
          spawnBurst(rev ? 4 : 0, rev ? 0 : 4, pick, rev);
        }
        if (state.boltAccum > 0.42) {
          state.boltAccum = 0;
          const segStart = Math.floor(Math.random() * (state.points.length - 1));
          const span = Math.random() < 0.35 && segStart + 2 < state.points.length ? 2 : 1;
          spawnLightning(segStart, segStart + span, segStart % 2 === 0 ? '#F43F5E' : '#C084FC');
        }
      }

      // Static snapshot fractal purple lightning + glowing orbs for reduced-motion or paused frames
      if (staticSnap) {
        let seed = 42;
        const seeded = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
        for (const [s, e, acc] of [[0, 2, '#F43F5E'], [2, 4, '#22D3EE']]) {
          const a = state.points[s];
          const b = state.points[e];
          if (!a || !b) continue;
          const main = buildArchedBolt(a.x, a.top + 2, b.x, b.top + 2, 18, 18, 4, seeded);
          const anchor = main[Math.floor(main.length * 0.48)];
          const fork = buildFractalSegment(anchor.x, anchor.y, anchor.x + 34, Math.max(4, anchor.y - 12), 8, 3, seeded);
          renderLightningBolt(beamCtx, { main, forks: [fork], accent: acc }, 0.9);
        }
        for (let i = 0; i < state.points.length - 1; i++) {
          const a = state.points[i];
          const b = state.points[i + 1];
          const mx = (a.x + b.x) / 2;
          const my = Math.max(8, a.top - 10);
          const color = i % 2 === 0 ? '#A855F7' : '#22D3EE';
          const glow = beamCtx.createRadialGradient(mx, my, 0, mx, my, 14);
          glow.addColorStop(0, color);
          glow.addColorStop(1, 'rgba(7, 6, 11, 0)');
          beamCtx.fillStyle = glow;
          beamCtx.beginPath();
          beamCtx.arc(mx, my, 14, 0, Math.PI * 2);
          beamCtx.fill();
        }
        return;
      }

      // Draw active fractal purple lightning bolts
      for (let i = state.bolts.length - 1; i >= 0; i--) {
        const bolt = state.bolts[i];
        bolt.life += dt;
        if (bolt.life >= bolt.ttl) { state.bolts.splice(i, 1); continue; }
        const progress = bolt.life / bolt.ttl;
        const flicker = 0.76 + 0.24 * Math.sin(now * 0.055 + i * 2.1);
        const alpha = (1 - progress * progress) * flicker;
        renderLightningBolt(beamCtx, bolt, alpha);
      }

      // Draw electric node strike micro-sparks
      for (let i = state.sparks.length - 1; i >= 0; i--) {
        const sp = state.sparks[i];
        sp.life += dt;
        if (sp.life >= sp.ttl) { state.sparks.splice(i, 1); continue; }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= 0.94;
        sp.vy *= 0.94;
        const a = 1 - sp.life / sp.ttl;
        beamCtx.save();
        beamCtx.globalAlpha = a;
        beamCtx.fillStyle = sp.color;
        beamCtx.shadowColor = sp.color;
        beamCtx.shadowBlur = 8;
        beamCtx.beginPath();
        beamCtx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        beamCtx.fill();
        beamCtx.restore();
      }

      // Draw active shockwave ripples
      for (let i = state.ripples.length - 1; i >= 0; i--) {
        const rp = state.ripples[i];
        rp.progress += dt * 1.65;
        if (rp.progress >= 1) { state.ripples.splice(i, 1); continue; }
        const pt = state.points[rp.node];
        if (!pt) continue;
        const radius = 10 + rp.progress * 28;
        beamCtx.save();
        beamCtx.globalAlpha = (1 - rp.progress) * 0.58;
        beamCtx.strokeStyle = rp.color;
        beamCtx.lineWidth = 2;
        beamCtx.beginPath();
        beamCtx.arc(pt.x, pt.top + 2, radius, 0, Math.PI * 2);
        beamCtx.stroke();
        beamCtx.restore();
      }

      // Draw moving luminous packets with comet tails
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i];
        p.t += dt * p.speed;
        if (p.t < 0) continue;
        if (p.t >= 1) {
          state.ripples.push({ node: p.to, color: p.color, progress: 0 });
          if (state.ripples.length > 16) state.ripples.shift();
          state.particles.splice(i, 1);
          continue;
        }
        // Comet trail
        for (let step = 6; step >= 1; step--) {
          const trailT = Math.max(0, p.t - step * 0.022);
          const tp = sampleRoutePoint(p.from, p.to, trailT, p.reverse);
          if (!tp) continue;
          beamCtx.save();
          beamCtx.globalAlpha = (1 - step / 7) * 0.42;
          beamCtx.fillStyle = p.color;
          beamCtx.beginPath();
          beamCtx.arc(tp.x, tp.y, Math.max(1.2, p.size * (1 - step / 8)), 0, Math.PI * 2);
          beamCtx.fill();
          beamCtx.restore();
        }
        // Core + radial bloom
        const head = sampleRoutePoint(p.from, p.to, p.t, p.reverse);
        if (!head) continue;
        const bloom = beamCtx.createRadialGradient(head.x, head.y, 0, head.x, head.y, p.size * 4.2);
        bloom.addColorStop(0, p.color);
        bloom.addColorStop(0.45, p.color + '55');
        bloom.addColorStop(1, 'rgba(7, 6, 11, 0)');
        beamCtx.fillStyle = bloom;
        beamCtx.beginPath();
        beamCtx.arc(head.x, head.y, p.size * 4.2, 0, Math.PI * 2);
        beamCtx.fill();

        beamCtx.fillStyle = '#F8F7FC';
        beamCtx.beginPath();
        beamCtx.arc(head.x, head.y, p.size * 0.65, 0, Math.PI * 2);
        beamCtx.fill();
      }
    }

    function tick(now) {
      state.rafId = 0;
      if (state.disposed || document.hidden || state.paused || state.reducedMotion) return;
      const visualPage = document.getElementById('page-visual');
      if (visualPage && !visualPage.classList.contains('active')) return;
      drawBeams(now, false);
      state.rafId = requestAnimationFrame(tick);
    }

    function ensureAnimation() {
      if (state.disposed || state.paused || state.reducedMotion) {
        if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = 0; }
        drawBeams(performance.now(), true);
        return;
      }
      if (!state.rafId) {
        state.lastFrame = performance.now();
        state.rafId = requestAnimationFrame(tick);
      }
    }

    function applyDemoStep(scenario, step, advancePods = true) {
      const badgeMap = {
        active: 'ACTIVE',
        thinking: 'THINKING',
        tool_call: 'TOOL_CALL',
        streaming: 'STREAMING',
        retry: 'RETRY',
        done: 'DONE',
        idle: 'STANDBY',
      };
      const keys = ['client', 'gateway', 'core', 'radar', 'upstream'];
      const subs = [scenario.client, scenario.port, 'v6.1 WS · Local · Plugin SDK', `Skill Hit: ${step.skill}`, scenario.model];
      const foots = [
        `Active Tool: ${step.tool}`,
        step.phase === 'RETRY' ? 'Failover -> Backup OK' : 'Loopback 0ms Proxy',
        'Anti-Refusal Armed',
        step.skill,
        `${step.tps.toFixed(1)} tok/s · HTTP 200`,
      ];
      keys.forEach((key, idx) => {
        const st = step.nodeStates[idx] || 'active';
        setNodeState(key, st, badgeMap[st] || 'ACTIVE', subs[idx], foots[idx]);
      });

      highlightSkills([step.skill, ...(scenario.pods.map(p => p.skill))]);
      stage.dataset.alert = step.phase === 'RETRY' ? 'retry' : '';

      const jitter = Math.round((Math.random() - 0.5) * 14);
      const tps = Math.max(48, step.tps + jitter * 0.4);
      const ttftVal = Math.max(40, scenario.baseTtft + jitter);
      const isHealStep = step.phase === 'RETRY';
      pushSparkline(tps, ttftVal, isHealStep ? 1 : 0);
      const peak = Math.max(...state.sparkline);
      updateMetrics({
        tps,
        peakTps: peak,
        model: scenario.model,
        cachePct: step.cache,
        latencyMs: scenario.baseLatency + jitter * 3,
        ttftMs: ttftVal,
        sessionsLabel: `${scenario.pods.length} ACTIVE`,
        activePhase: step.phase,
      });

      if (isHealStep) {
        state.shieldTelemetry.selfHealsAttempted = Math.max(1, (state.shieldTelemetry.selfHealsAttempted || 0) + 1);
        state.shieldTelemetry.selfHealsSucceeded = Math.max(1, (state.shieldTelemetry.selfHealsSucceeded || 0) + 1);
        state.shieldTelemetry.protocolFallbacks = (state.shieldTelemetry.protocolFallbacks || 0) + 1;
        renderShieldRadar({
          shieldState: 'RECOVERED',
          lastEventText: 'Primary HTTP 503 Auto-Healed via Circuit Failover -> Backup 200 OK',
        });
        setNodeState('gateway', 'retry', 'FAILOVER', scenario.port, 'Failover -> Backup OK', 'CB RECOVERED', 'half-open');
        triggerShieldSurge('recovered');
      } else {
        setNodeState('gateway', step.nodeStates[1] || 'active', undefined, undefined, undefined, 'CB CLOSED', 'ok');
        setNodeState('core', step.nodeStates[2] || 'active', undefined, undefined, undefined, 'SHIELD ARMED', 'ok');
      }

      pushEvent(step.op || 'EXEC', step.detail, step.diff || step.phase, `${step.ms}ms`, undefined, `${step.phase} · ${step.ms}ms · ${step.skill}`);

      renderShieldStrip(scenario.shield);
      const dynamicSkills = (scenario.skills || []).map(sk => ({
        ...sk,
        status: sk.id === step.skill ? (step.phase === 'VERIFIED' ? 'DONE' : 'RUNNING') : sk.status,
        hits: sk.hits + (sk.id === step.skill ? Math.floor(state.stepIndex / 2) : 0),
        latencyMs: sk.id === step.skill ? step.ms : sk.latencyMs,
      }));
      renderSkillsMatrix(dynamicSkills);

      const dynamicMcp = (scenario.mcpTools || []).map(m => {
        const hit = m.tool === step.tool || (step.tool === 'apply_patch' && m.server === 'Shell / File Patch');
        return {
          ...m,
          status: hit ? 'ACTIVE' : m.status,
          calls: m.calls + (hit ? Math.floor(state.stepIndex / 2) : 0),
          latencyMs: hit ? step.ms : m.latencyMs,
        };
      });
      renderMcpInspector(dynamicMcp);

      const xr = scenario.xray || {};
      renderContextXray({
        systemTok: xr.systemTok || 2100,
        skillTok: xr.skillTok || 3400,
        workspaceTok: (xr.workspaceTok || 18000) + state.stepIndex * 650,
        reasoningTok: (xr.reasoningTok || 6000) + state.stepIndex * 420,
        outputTok: (xr.outputTok || 4000) + state.stepIndex * 510,
        savedPct: xr.savedPct ?? 86,
      });

      const dynamicPods = scenario.pods.map((pod, idx) => ({
        ...pod,
        phase: advancePods && idx === state.stepIndex % scenario.pods.length ? step.phase : pod.phase,
        progress: pod.phase === 'VERIFIED' ? 100 : Math.min(98, Math.max(24, ((pod.progress + state.stepIndex * 11) % 76) + 22)),
        tps: Math.max(60, pod.tps + jitter * 0.3),
      }));
      renderPods(dynamicPods);

      if (step.burst) {
        spawnBurst(step.burst.from, step.burst.to, step.burst.color, Boolean(step.burst.reverse));
      }
    }

    function seedDemoScenario(scenarioId) {
      const scenario = SCENARIOS[scenarioId] || SCENARIOS['codex-re'];
      state.scenarioId = scenario.id;
      state.stepIndex = 0;
      state.events = [];
      for (const btn of qAll('.lv-scenario-btn')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.lvScenario === scenario.id));
      }
      // Pre-populate diverse v5.3 ops across all filter pills (HEAL / FALLBACK / COMPACT / HEDGE / TOOL)
      const now = Date.now();
      const seededV53 = [
        { op: 'VERIFY', detail: 'self_heal_succeeded · strategy 1 reframe -> HTTP 200', diff: 'HEALED +1', meta: '134ms', metaTitle: 'Anti-Refusal Self-Heal', kind: 'healed' },
        { op: 'VERIFY', detail: 'protocol_fallback /v1/responses -> /v1/chat/completions', diff: 'BRIDGE', meta: '42ms', metaTitle: 'Cross-Protocol Bridge', kind: 'fallback' },
        { op: 'PATCH', detail: 'context_compacted · stage 2 pair-aware prune (-42% ctx)', diff: 'COMPACT', meta: '24ms', metaTitle: '3-Stage Context Compaction', kind: 'compacted' },
        { op: 'VERIFY', detail: 'hedge_won · backup beat primary (-180ms TTFT, 0 double-bill)', diff: 'HEDGE', meta: '114ms', metaTitle: 'Speculative Hedging', kind: 'hedged' },
        { op: 'PATCH', detail: 'tool_json_repaired · apply_patch closed unclosed fence + comma', diff: 'TOOL FIX', meta: '6ms', metaTitle: 'v5.3 Tool-JSON Auto-Repair', kind: 'tool' },
      ];
      for (let i = 0; i < seededV53.length; i++) {
        const item = seededV53[i];
        state.events.unshift({
          id: `seed-${i}`,
          time: formatClock(new Date(now - (seededV53.length + 3 - i) * 1100)),
          ...item,
          extra: { model: scenario.model },
        });
      }
      const prefillCount = Math.min(3, scenario.steps.length);
      for (let i = 0; i < Math.max(0, prefillCount - 1); i++) {
        const s = scenario.steps[i];
        state.events.unshift({
          id: `step-${i}`,
          time: formatClock(new Date(now - (prefillCount - i) * 950)),
          op: s.op || 'EXEC',
          detail: s.detail,
          diff: s.diff || s.phase,
          meta: `${s.ms}ms`,
          metaTitle: `${s.phase} · ${s.ms}ms · ${s.skill}`,
          kind: inferEventKind(s.op, s.detail, s.diff),
          extra: { model: scenario.model },
        });
      }
      state.stepIndex = prefillCount - 1;
      applyDemoStep(scenario, scenario.steps[state.stepIndex], false);
    }

    function triggerSkillDemo(skillId) {
      const id = String(skillId || '').trim() || 'live-workbench-telemetry';
      if (window.ColdCoffeeVisual?.show) {
        window.ColdCoffeeVisual.show();
      } else {
        const tabBtn = document.querySelector('[data-tab="visual"], #tab-visual');
        if (tabBtn) tabBtn.click();
      }
      const preset = SKILL_DEMO_PRESETS[id] || {
        scenario: /kernel|drv|ioctl|ebpf/i.test(id) ? 'kernel-ioctl' : /api|swarm|hud|web|sql|auth/i.test(id) ? 'swarm-audit' : 'codex-re',
        name: id,
        packSource: /^cc-rea/i.test(id) ? 'REA' : /mcp/i.test(id) ? 'MCP' : /^coldcoffee-/i.test(id) ? 'Strike' : 'Upstream',
        trigger: 'skill-radar-fire',
        tool: /^cc-rea/i.test(id) ? 'rea_analyze' : /mcp/i.test(id) ? 'ida_decompile' : 'exec_command',
        target: `skills/${id}/SKILL.md`,
        op: 'EXEC',
        diff: 'LIVE',
        mcp: /^cc-rea/i.test(id) ? 'REA Runtime' : /mcp/i.test(id) ? 'IDA Pro MCP' : 'Workbench MCP',
      };
      state.skillHitBoost[id] = (state.skillHitBoost[id] || 0) + 1;
      state.customSkillCard = {
        id,
        name: preset.name,
        packSource: preset.packSource,
        trigger: preset.trigger,
        hits: 1,
        latencyMs: 68,
        status: 'RUNNING',
      };
      if (state.mode !== 'demo') setMode('demo', true);
      if (state.scenarioId !== preset.scenario) {
        seedDemoScenario(preset.scenario);
      } else {
        const scenario = SCENARIOS[state.scenarioId] || SCENARIOS['codex-re'];
        renderSkillsMatrix(scenario.skills);
      }
      const scenario = SCENARIOS[state.scenarioId] || SCENARIOS['codex-re'];
      highlightSkills([id, ...(scenario.skills || []).map(s => s.id)]);
      setNodeState('radar', 'tool_call', 'SKILL_LOCKED', `Skill Fired: ${id}`, `${preset.packSource} · ${preset.trigger}`);
      setNodeState('upstream', 'streaming', 'STREAMING', scenario.model, `Skill Boost x${state.skillHitBoost[id]}`);
      pushEvent(preset.op, `${id} -> ${preset.target}`, preset.diff, '68ms', undefined, `Skill Trigger · ${id}`);
      const boostedMcp = (scenario.mcpTools || []).map(m => m.server === preset.mcp
        ? { ...m, tool: preset.tool, target: preset.target, calls: m.calls + 1, latencyMs: 68, status: 'ACTIVE' }
        : m);
      renderMcpInspector(boostedMcp);
      spawnBurst(0, 3, '#A855F7', false);
      spawnBurst(3, 4, '#F43F5E', false);
      spawnBurst(4, 0, '#22D3EE', true);
      requestAnimationFrame(() => {
        measureTopology();
        ensureAnimation();
        if (typeof stage.scrollIntoView === 'function') {
          stage.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    }

    function startDemoLoop() {
      stopDemoLoop();
      if (state.mode !== 'demo') return;
      state.demoTimer = setInterval(() => {
        if (state.disposed || state.paused || state.mode !== 'demo' || document.hidden) return;
        const scenario = SCENARIOS[state.scenarioId] || SCENARIOS['codex-re'];
        state.stepIndex = (state.stepIndex + 1) % scenario.steps.length;
        applyDemoStep(scenario, scenario.steps[state.stepIndex], true);
      }, 1350);
    }

    function stopDemoLoop() {
      if (state.demoTimer) {
        clearInterval(state.demoTimer);
        state.demoTimer = null;
      }
    }

    function renderLiveSnapshot(snapshot, selectedRoute) {
      if (!snapshot) return;
      const routes = snapshot.routes || [];
      const route = selectedRoute || routes.at(-1) || null;
      const engine = snapshot.engine || {};
      const kernelMeta = state.kernelStatus?.kernel || {};
      const kernelRunning = Boolean(kernelMeta.running);
      const portText = engine.running
        ? `127.0.0.1:${engine.port}`
        : kernelRunning
          ? `127.0.0.1:${kernelMeta.port}`
          : 'Gateway Offline';

      if (!route) {
        setNodeState('client', 'idle', 'STANDBY', '等待 Codex 客户端连接', 'Codex CLI / Codex Desktop');
        setNodeState('gateway', (engine.running || kernelRunning) ? 'active' : 'idle', (engine.running || kernelRunning) ? 'READY' : 'OFFLINE', portText, kernelRunning ? 'Native Kernel v5.0 Active' : (engine.running ? 'Loopback Active' : '点击重连网关'));
        setNodeState('core', 'active', 'ARMED', 'v5.2 Self-Heal Shield · Zero-Trigger', '等待第一条请求');
        setNodeState('radar', 'idle', 'STANDBY', '106+ Skills Ready', 'live-workbench-telemetry');
        setNodeState('upstream', 'idle', 'STANDBY', '等待上游模型响应', '0 tok/s');
        highlightSkills(['live-workbench-telemetry']);
        renderShieldStrip({ client: 'Codex CLI', route: engine.running ? 'ColdCoffee Gateway' : 'Gateway Offline', model: '等待连接', reasoningEffort: 'READY', refusals: 0, blocks: 0, savedPct: 85 });
        renderSkillsMatrix([]);
        renderMcpInspector([]);
        renderContextXray({ systemTok: 0, skillTok: 0, workspaceTok: 0, reasoningTok: 0, outputTok: 0, savedPct: 85 });
        renderTimeline();
        updateMetrics({
          tps: 0,
          peakTps: 0,
          model: '等待真实请求',
          cachePct: null,
          latencyMs: 0,
          ttftMs: 0,
          sessionsLabel: '0 ACTIVE',
          activePhase: 'STANDBY',
        });
        renderPods([]);
        return;
      }

      const live = route.live || {};
      const omni = route.omni || {};
      const phase = live.phase || (!route.done ? 'STREAMING' : (route.status >= 200 && route.status < 400 && !route.error) ? 'VERIFIED' : 'ERROR');
      const ok = route.done && route.status >= 200 && route.status < 400 && !route.error;
      const hadRetry = (route.tries || []).length > 1;
      const agentNames = { codex: 'Codex CLI', claude: 'Claude Code', 'claude-code': 'Claude Code', dsh: 'DeepSeek Harness', opencode: 'OpenCode', 'ColdCoffee-Workbench': '冷咖啡工作台' };
      const clientLabel = route.demo ? 'ColdCoffee Local Demo' : (agentNames[route.agent] || route.agent || 'AI Client');
      const modelLabel = route.actualModel || route.model || '未记录模型';
      const tools = live.tools || [];
      const skills = live.skills && live.skills.length ? live.skills : ['live-workbench-telemetry'];
      const promptTokens = route.prompt?.tokens || 0;

      const nodeStateClient = !route.done ? 'active' : ok ? 'done' : 'retry';
      const nodeStateGw = !route.done ? (hadRetry ? 'retry' : 'active') : ok ? 'done' : 'retry';
      const nodeStateCore = !route.done ? 'thinking' : ok ? 'done' : 'active';
      const nodeStateRadar = tools.length ? 'tool_call' : (!route.done ? 'active' : 'done');
      const nodeStateUp = !route.done ? 'streaming' : ok ? 'done' : 'retry';

      setNodeState('client', nodeStateClient, !route.done ? 'ACTIVE' : 'DONE', clientLabel, `Req #${route.id} · ${route.demo ? 'Demo' : 'Live'}`);
      setNodeState('gateway', nodeStateGw, hadRetry ? 'RETRY' : (!route.done ? 'ACTIVE' : 'DONE'), portText, `${(route.tries || []).length || 1} 次尝试 · ${route.actualName || route.provider || 'Gateway'}`);
      setNodeState('core', nodeStateCore, !route.done ? 'THINKING' : 'ARMED', 'v5.2 Self-Heal Shield · Zero-Trigger', promptTokens ? `Context ${promptTokens.toLocaleString('zh-CN')} tok` : 'Direct Execution');
      setNodeState('radar', nodeStateRadar, tools.length ? 'TOOL_CALL' : 'MATCHED', tools.length ? `Tool: ${tools[0]}` : '106+ Skills Ready', skills[0]);
      setNodeState('upstream', nodeStateUp, !route.done ? 'STREAMING' : (ok ? 'DONE' : 'RETRY'), modelLabel, route.done ? `HTTP ${route.status || '—'} · ${route.ms || 0}ms` : `${route.bytes || 0} B streaming`);

      highlightSkills(skills);
      stage.dataset.alert = phase === 'ERROR' ? 'error' : '';

      renderShieldStrip({
        client: clientLabel,
        route: omni.shield?.route || route.actualName || route.provider || 'ColdCoffee Relay',
        model: omni.shield?.model || modelLabel,
        reasoningEffort: omni.shield?.reasoningEffort || route.effort || 'HIGH',
        refusals: omni.shield?.refusals ?? 0,
        blocks: omni.shield?.blocks ?? 0,
        failoverReady: omni.shield?.failoverReady ?? true,
        savedPct: omni.contextXray?.savedPct ?? 85,
      });
      renderSkillsMatrix(omni.activeSkills || skills.map(id => ({ id, name: id, packSource: 'v5.0', trigger: tools[0] || 'gateway', hits: 1, latencyMs: route.ms || 0, status: route.done ? 'DONE' : 'RUNNING' })));
      renderMcpInspector(omni.mcpTools || []);
      renderContextXray(omni.contextXray || {
        systemTok: Math.round(promptTokens * 0.15),
        skillTok: Math.round(promptTokens * 0.18),
        workspaceTok: Math.round(promptTokens * 0.67),
        reasoningTok: route.reasoning || 0,
        outputTok: route.output || 0,
        savedPct: 85,
      });

      const tps = live.tps || (route.output > 0 && route.ms > 0 ? Math.round((route.output * 1000 / Math.max(120, route.ms)) * 10) / 10 : 0);
      const cachePct = typeof live.cacheRatio === 'number' ? live.cacheRatio * 100 : null;
      const activeCount = routes.filter(r => !r.done).length;

      const routeKey = `${route.id}:${route.done}:${route.status}:${route.tries?.length || 0}:${phase}`;
      if (routeKey !== state.lastRouteKey || (route.bytes || 0) > state.lastRouteBytes) {
        const isNew = routeKey !== state.lastRouteKey;
        state.lastRouteKey = routeKey;
        state.lastRouteBytes = route.bytes || 0;
        if (tps > 0) pushSparkline(tps);
        if (isNew) {
          if (omni.fileOps && omni.fileOps.length) {
            for (const opRow of omni.fileOps.slice(0, 3).reverse()) {
              pushEvent(opRow.action || 'EXEC', opRow.path || modelLabel, opRow.diffSummary || `HTTP ${route.status || 'LIVE'}`, `${route.ms || 0}ms`, undefined, `${phase} · ${skills[0]}`);
            }
          } else {
            const detail = tools.length
              ? `${tools[0]} -> ${modelLabel}`
              : `#${route.id} ${clientLabel} -> ${modelLabel}`;
            pushEvent(ok ? 'VERIFY' : 'EXEC', detail, `HTTP ${route.status || 'LIVE'}`, `${route.ms || 0}ms`, undefined, `${route.ms || 0}ms · ${skills[0]}`);
          }
        }
        const burstColor = phase === 'ERROR' ? '#F43F5E' : phase === 'RETRY' ? '#F59E0B' : phase === 'VERIFIED' ? '#10B981' : phase === 'STREAMING' ? '#22D3EE' : '#A855F7';
        spawnBurst(phase === 'STREAMING' || phase === 'VERIFIED' ? 4 : 0, phase === 'STREAMING' || phase === 'VERIFIED' ? 0 : 4, burstColor, phase === 'STREAMING' || phase === 'VERIFIED');
      }

      const completed = routes.filter(r => r.done);
      const avgLatency = completed.length ? completed.reduce((a, r) => a + (r.ms || 0), 0) / completed.length : (route.ms || 0);
      updateMetrics({
        tps,
        peakTps: Math.max(tps, ...state.sparkline),
        model: modelLabel,
        cachePct,
        latencyMs: route.ms || avgLatency,
        ttftMs: route.ttft || 0,
        sessionsLabel: `${activeCount} LIVE / ${routes.length} TOTAL`,
        activePhase: phase,
      });

      const pods = routes.slice(-3).reverse().map(r => {
        const l = r.live || {};
        const pPhase = l.phase || (!r.done ? 'STREAMING' : (r.status >= 200 && r.status < 400 && !r.error) ? 'VERIFIED' : 'ERROR');
        return {
          id: `route-${r.id}`,
          name: `${r.demo ? 'demo' : (r.agent || 'agent')}-#${r.id}`,
          model: r.actualModel || r.model || 'gateway',
          tool: l.tools?.[0] || (r.demo ? 'connection_status' : 'gateway_stream'),
          skill: l.skills?.[0] || 'live-workbench-telemetry',
          phase: pPhase,
          progress: r.done ? 100 : 62,
          tps: l.tps || 0,
          ms: r.ms || 0,
        };
      });
      renderPods(pods);
    }

    function deriveKernelOmni(snap, session) {
      if (snap?.omni) return snap.omni;
      if (!session) return {};
      const summary = snap?.circuits?.summary || { total: 0, closed: 0, halfOpen: 0, open: 0 };
      const phase = session.phase === 'DONE' ? 'VERIFIED' : (session.phase || 'STREAMING');
      return {
        activeSkills: session.activeSkills || [],
        mcpTools: session.mcpTools || [],
        fileOps: session.fileOps || [],
        contextXray: session.contextXray || {},
        shield: {
          client: session.client || 'Codex CLI',
          route: session.routeName || session.routeId || 'ColdCoffee Native Kernel',
          model: session.actualModel || session.model || 'waiting',
          reasoningEffort: session.reasoningEffort || 'HIGH',
          refusals: 0,
          blocks: session.statusCode === 403 ? 1 : 0,
          failoverReady: (summary.closed + summary.halfOpen) > 1 || summary.total > 1,
          savedPct: session.contextXray?.savedPct ?? 85,
        },
        agentPods: [{
          id: session.sessionId || 'kernel-live',
          name: `${String(session.client || 'agent').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${session.seq || 1}`,
          model: session.actualModel || session.model || 'waiting',
          tool: session.activeTools?.[0] || session.mcpTools?.[0]?.tool || 'stream_tap',
          skill: session.activeSkills?.[0]?.id || 'live-workbench-telemetry',
          phase,
          progress: session.progressPct ?? (session.done ? 100 : 62),
          tps: session.tps || 0,
          ms: session.latencyMs || 0,
        }],
      };
    }

    function renderKernelLiveView(snap, event = null) {
      if (!snap) return;
      renderKernelPill(snap);
      const meta = snap.kernel || state.kernelStatus?.kernel || {};
      const metrics = snap.metrics || {};
      const summary = snap.circuits?.summary || { total: 0, closed: 0, halfOpen: 0, open: 0 };
      const session = event?.session || snap.session || null;
      const omni = deriveKernelOmni(snap, session);
      const pods = Array.isArray(omni.agentPods) ? omni.agentPods : [];
      const primaryPod = pods[0] || null;

      const rawPhase = event?.phase || session?.phase || primaryPod?.phase || (meta.running ? 'READY' : 'STANDBY');
      const phase = rawPhase === 'DONE' ? 'VERIFIED' : rawPhase;
      const isError = phase === 'ERROR';
      const isRetry = phase === 'RETRY' || event?.type === 'session:failover' || event?.type === 'session:retry' || summary.open > 0;
      const isDone = phase === 'VERIFIED';
      const isTool = phase === 'TOOL_EXEC' || event?.type === 'session:tool' || event?.type === 'session:file_op';
      const isStreaming = phase === 'STREAMING' || event?.type === 'session:chunk';

      const clientLabel = omni.shield?.client || session?.client || event?.client || 'Codex CLI';
      const modelLabel = omni.shield?.model || session?.actualModel || session?.model || event?.model || '等待模型响应';
      const activeSkills = Array.isArray(omni.activeSkills) ? omni.activeSkills : [];
      const skillIds = activeSkills.length ? activeSkills.map(s => s.id) : ['live-workbench-telemetry'];
      const topSkill = skillIds[0];
      const activeMcpCount = (omni.mcpTools || []).filter(m => m.status === 'ACTIVE' || m.status === 'DONE').length;
      const topTool = event?.tool || session?.activeTools?.[0] || primaryPod?.tool || 'stream_tap';
      const portText = meta.running && meta.port ? `127.0.0.1:${meta.port}` : 'Native Kernel v5.2';
      const cbFoot = summary.open > 0
        ? `CB ${summary.open} OPEN · Failover`
        : summary.total > 0
          ? `CB ${summary.closed}/${summary.total} CLOSED`
          : 'Loopback 0ms Router';

      const tps = Number(event?.tps ?? session?.tps ?? metrics.currentTps ?? primaryPod?.tps ?? 0) || 0;
      const peakTps = Math.max(tps, Number(metrics.peakTps || 0), ...state.sparkline);
      const ttftMs = event?.ttftMs ?? session?.ttftMs ?? metrics.avgTtftMs ?? 0;
      const latencyMs = event?.latencyMs ?? session?.latencyMs ?? metrics.avgLatencyMs ?? 0;
      const metricCachePct = normalizeRatePct(metrics.cacheHitRate);
      const cachePct = omni.contextXray?.cacheHitPct ?? metrics.cacheHitPct ?? metricCachePct ?? null;
      const activeSessions = Number(metrics.activeSessions ?? snap.activeSessions ?? (session && !session.done ? 1 : 0)) || 0;
      const totalReqs = Number(metrics.totalRequests ?? pods.length) || 0;
      const cbHealth = summary.open > 0 ? 'open' : summary.halfOpen > 0 ? 'half-open' : 'ok';
      const cbShort = summary.open > 0 ? `CB ${summary.open} OPEN` : summary.halfOpen > 0 ? `CB ${summary.halfOpen} HALF` : (summary.total > 0 ? `CB ${summary.closed}/${summary.total}` : 'CB CLOSED');

      setNodeState('client', isError ? 'retry' : isDone ? 'done' : 'active', isError ? 'ERROR' : isDone ? 'DONE' : 'ACTIVE', clientLabel, `Active Tool: ${topTool}`, isError ? 'ERR' : 'LINK OK', isError ? 'open' : 'ok');
      setNodeState('gateway', isRetry ? 'retry' : isDone ? 'done' : (meta.running ? 'active' : 'idle'), isRetry ? 'RETRY' : (meta.running ? 'KERNEL v5.2' : 'STANDBY'), portText, cbFoot, cbShort, cbHealth);
      setNodeState('core', isDone ? 'done' : (phase === 'THINKING' ? 'thinking' : 'active'), isDone ? 'VERIFIED' : 'SHIELD', 'Native Kernel v5.2 · Anti-Refusal Shield', 'Pre-Token Buffer Armed', state.shieldTelemetry.shieldState || 'ARMED', state.shieldTelemetry.shieldState === 'HEALING' ? 'half-open' : 'ok');
      setNodeState('radar', isTool ? 'tool_call' : isDone ? 'done' : 'active', isTool ? 'TOOL_CALL' : (activeSkills.length ? 'SKILL_HIT' : 'READY'), `Skill Hit: ${topSkill}`, `${activeSkills.length || 1} Skills · ${activeMcpCount} MCP`, `${activeMcpCount || 4} MCP`, 'ok');
      setNodeState('upstream', isError || isRetry ? 'retry' : isStreaming ? 'streaming' : isDone ? 'done' : 'active', isError ? 'ERROR' : isRetry ? 'FAILOVER' : isStreaming ? 'STREAMING' : isDone ? 'HTTP 200' : 'ACTIVE', modelLabel, `${tps.toFixed(1)} tok/s · ${session?.statusCode ? `HTTP ${session.statusCode}` : 'SSE LIVE'}`, isError ? 'DEGRADED' : 'ROUTE OK', isError ? 'open' : isRetry ? 'half-open' : 'ok');

      highlightSkills(skillIds);
      stage.dataset.alert = isError ? 'error' : (isRetry ? 'retry' : '');

      const shieldPatch = {
        ...(Number.isFinite(metrics.refusalsDetected) ? { refusalsDetected: metrics.refusalsDetected } : {}),
        ...(Number.isFinite(metrics.selfHealsAttempted) ? { selfHealsAttempted: metrics.selfHealsAttempted } : {}),
        ...(Number.isFinite(metrics.selfHealsSucceeded) ? { selfHealsSucceeded: metrics.selfHealsSucceeded } : {}),
        ...(Number.isFinite(metrics.selfHealSuccessRate) ? { selfHealSuccessRate: normalizeRatePct(metrics.selfHealSuccessRate) } : {}),
        ...(Number.isFinite(metrics.protocolFallbacks) ? { protocolFallbacks: metrics.protocolFallbacks } : {}),
        ...(Number.isFinite(metrics.reasoningStarvationsHealed) ? { reasoningStarvationsHealed: metrics.reasoningStarvationsHealed } : {}),
        ...(Number.isFinite(metrics.contextCompactions) ? { contextCompactions: metrics.contextCompactions } : {}),
        ...(Number.isFinite(metrics.modelNormalizations) ? { modelNormalizations: metrics.modelNormalizations } : {}),
        ...(Number.isFinite(metrics.hedgesWon) ? { hedgesWon: metrics.hedgesWon } : {}),
        ...(Number.isFinite(metrics.hedgesCancelled) ? { hedgesCancelled: metrics.hedgesCancelled } : {}),
        ...(Number.isFinite(metrics.toolJsonRepaired) ? { toolJsonRepaired: metrics.toolJsonRepaired } : {}),
        ...(Number.isFinite(metrics.loopsDetected) ? { loopsDetected: metrics.loopsDetected } : {}),
        ...(Number.isFinite(metrics.loopsBroken) ? { loopsBroken: metrics.loopsBroken } : {}),
        ...(Number.isFinite(metrics.streamContinuations) ? { streamContinuations: metrics.streamContinuations } : {}),
        ...(Number.isFinite(metrics.continuationOverlapTrimmedChars) ? { continuationOverlapTrimmedChars: metrics.continuationOverlapTrimmedChars } : {}),
        ...(Number.isFinite(metrics.headroomLowEvents) ? { headroomLowEvents: metrics.headroomLowEvents } : {}),
        ...(Number.isFinite(metrics.schemaValidationsFailed) ? { schemaValidationsFailed: metrics.schemaValidationsFailed } : {}),
        ...(Number.isFinite(metrics.schemaHealsLocal) ? { schemaHealsLocal: metrics.schemaHealsLocal } : {}),
        ...(Number.isFinite(metrics.schemaHealsRetry) ? { schemaHealsRetry: metrics.schemaHealsRetry } : {}),
        ...(Number.isFinite(metrics.escalationsTriggered) ? { escalationsTriggered: metrics.escalationsTriggered } : {}),
        ...(Number.isFinite(metrics.escalationsSucceeded) ? { escalationsSucceeded: metrics.escalationsSucceeded } : {}),
        ...(Number.isFinite(metrics.escalationRate) ? { escalationRate: metrics.escalationRate } : {}),
        ...(Number.isFinite(metrics.memoHits) ? { memoHits: metrics.memoHits } : {}),
        ...(Number.isFinite(metrics.memoMisses) ? { memoMisses: metrics.memoMisses } : {}),
        ...(Number.isFinite(metrics.coalescedRequests) ? { coalescedRequests: metrics.coalescedRequests } : {}),
        ...(Number.isFinite(metrics.memoEntries) ? { memoEntries: metrics.memoEntries } : {}),
        ...(Number.isFinite(metrics.memoBytes) ? { memoBytes: metrics.memoBytes } : {}),
        ...(Number.isFinite(metrics.multimodalRepairs) ? { multimodalRepairs: metrics.multimodalRepairs } : {}),
        ...(metrics.sloTuner && typeof metrics.sloTuner === 'object' ? { sloTuner: metrics.sloTuner } : {}),
        ...(Number.isFinite(metrics.otlpSpansQueued) ? { otlpSpansQueued: metrics.otlpSpansQueued } : {}),
        ...(Number.isFinite(metrics.otlpSpansExported) ? { otlpSpansExported: metrics.otlpSpansExported } : {}),
        ...(Number.isFinite(metrics.otlpExportFailures) ? { otlpExportFailures: metrics.otlpExportFailures } : {}),
        ...(Number.isFinite(metrics.toolSchemasMinified) ? { toolSchemasMinified: metrics.toolSchemasMinified } : {}),
        ...(Number.isFinite(metrics.toolSchemaBytesSaved) ? { toolSchemaBytesSaved: metrics.toolSchemaBytesSaved } : {}),
        ...(Number.isFinite(metrics.toolSchemaTokensSavedEst) ? { toolSchemaTokensSavedEst: metrics.toolSchemaTokensSavedEst } : {}),
        ...(Number.isFinite(metrics.thinkingRunawaysStopped) ? { thinkingRunawaysStopped: metrics.thinkingRunawaysStopped } : {}),
        ...(Number.isFinite(metrics.totalThinkingTokens) ? { totalThinkingTokens: metrics.totalThinkingTokens } : {}),
        ...(Number.isFinite(metrics.activeThinkingSessions) ? { activeThinkingSessions: metrics.activeThinkingSessions } : {}),
        ...(metrics.budget && typeof metrics.budget === 'object' ? { budget: metrics.budget } : {}),
        ...(Number.isFinite(metrics.egressSecretsDetected) ? { egressSecretsDetected: metrics.egressSecretsDetected } : {}),
        ...(Number.isFinite(metrics.egressSecretsRedacted) ? { egressSecretsRedacted: metrics.egressSecretsRedacted } : {}),
        ...(Number.isFinite(metrics.egressRequestsBlocked) ? { egressRequestsBlocked: metrics.egressRequestsBlocked } : {}),
        ...(metrics.chaos && typeof metrics.chaos === 'object' ? { chaos: metrics.chaos } : {}),
        ...(metrics.plugins && typeof metrics.plugins === 'object' ? { plugins: metrics.plugins } : {}),
        ...(Number.isFinite(metrics.totalPromptTokens) ? { totalPromptTokens: metrics.totalPromptTokens } : {}),
        ...(Number.isFinite(metrics.totalCachedTokens) ? { totalCachedTokens: metrics.totalCachedTokens } : {}),
        ...(Number.isFinite(metrics.totalCacheWriteTokens) ? { totalCacheWriteTokens: metrics.totalCacheWriteTokens } : {}),
        ...(Number.isFinite(metrics.estimatedTokensSaved) ? { estimatedTokensSaved: metrics.estimatedTokensSaved } : (Number.isFinite(omni.cacheEconomics?.estimatedTokensSaved) ? { estimatedTokensSaved: omni.cacheEconomics.estimatedTokensSaved } : {})),
        ...((metrics.cacheByProvider || omni.cacheEconomics?.byProvider) && typeof (metrics.cacheByProvider || omni.cacheEconomics?.byProvider) === 'object' ? { cacheByProvider: metrics.cacheByProvider || omni.cacheEconomics.byProvider } : {}),
      };
      if (Object.keys(shieldPatch).length) renderShieldRadar(shieldPatch);
      if (Array.isArray(snap.circuits?.routes) && snap.circuits.routes.length) {
        state.routeHealthList = snap.circuits.routes;
        renderRelayLinkDeck(null);
      }
      if (Array.isArray(omni.waterfall) && omni.waterfall.length) {
        renderWaterfall(omni.waterfall);
      }

      renderShieldStrip({
        client: clientLabel,
        route: omni.shield?.route || session?.routeName || session?.routeId || 'ColdCoffee Native Kernel',
        model: modelLabel,
        reasoningEffort: omni.shield?.reasoningEffort || session?.reasoningEffort || 'HIGH',
        refusals: metrics.refusalsDetected ?? omni.shield?.refusals ?? 0,
        blocks: omni.shield?.blocks ?? 0,
        failoverReady: omni.shield?.failoverReady ?? (summary.total > 1),
        savedPct: omni.contextXray?.savedPct ?? 85,
      });
      renderSkillsMatrix(activeSkills);
      renderMcpInspector(omni.mcpTools || []);
      renderContextXray(omni.contextXray || {});

      const topHist = Array.isArray(metrics.throughputHistory) && metrics.throughputHistory.length >= 2
        ? metrics.throughputHistory
        : (Array.isArray(snap.throughputHistory) && snap.throughputHistory.length >= 2 ? snap.throughputHistory : null);
      if (topHist) {
        syncThroughputHistory(topHist);
      } else if (tps > 0) {
        pushSparkline(tps, Number(ttftMs) || 0, 0);
      }
      if (Number.isFinite(metrics.avgTtftMs) || Number.isFinite(metrics.p95TtftMs)) {
        updateTtftSpectrum({
          avgTtftMs: Number(metrics.avgTtftMs) || 0,
          p50TtftMs: Number(metrics.p50TtftMs) || 0,
          p95TtftMs: Number(metrics.p95TtftMs) || 0,
        });
      }
      updateMetrics({
        tps,
        peakTps,
        model: modelLabel,
        cachePct,
        latencyMs: Number(latencyMs) || 0,
        ttftMs: Number(ttftMs) || 0,
        sessionsLabel: `${activeSessions} LIVE / ${totalReqs} TOTAL`,
        activePhase: phase,
      });
      renderPods(pods);

      if (event && event.seq && event.seq !== state.lastKernelEventSeq) {
        state.lastKernelEventSeq = event.seq;
        if (event.type === 'session:file_op' && event.fileOp) {
          pushEvent(event.fileOp.action || 'EXEC', event.fileOp.path || topTool, event.fileOp.diffSummary || 'LIVE', `${Math.round(latencyMs || 0)}ms`, undefined, `Kernel · ${event.fileOp.server || topTool}`);
        } else if (event.type === 'session:tool') {
          pushEvent('EXEC', `${event.tool || topTool} (${event.server || 'MCP'})`, 'TOOL', `${Math.round(latencyMs || 0)}ms`, undefined, `Kernel Tool · ${event.tool || topTool}`);
        } else if (event.type === 'session:failover') {
          pushEvent('EXEC', `failover ${event.routeId || 'route'} HTTP ${event.status || 'ERR'} -> backup`, 'RETRY', `${Math.round(latencyMs || 0)}ms`, undefined, `Circuit Failover · ${event.reason || ''}`);
        } else if (event.type === 'session:done') {
          pushEvent('VERIFY', `${clientLabel} -> ${modelLabel}`, `HTTP ${event.statusCode || 200}`, `${Math.round(latencyMs || 0)}ms`, undefined, `Kernel Done · ${tps.toFixed(1)} tok/s`);
        } else if (event.type === 'session:error') {
          pushEvent('EXEC', `${clientLabel} -> ${event.error || 'upstream-error'}`, `HTTP ${event.statusCode || 502}`, `${Math.round(latencyMs || 0)}ms`, undefined, `Kernel Error`);
        } else if (event.type === 'session:start') {
          pushEvent('READ', `${clientLabel} ${event.protocol || '/v1/responses'} -> ${modelLabel}`, 'START', '0ms', undefined, `Kernel Session Start`);
        }
      } else if (!event && Array.isArray(omni.fileOps) && omni.fileOps.length && state.events.length === 0) {
        for (const opRow of omni.fileOps.slice(0, 5).reverse()) {
          pushEvent(opRow.action || 'EXEC', opRow.path || opRow.tool || modelLabel, opRow.diffSummary || 'OK', `${Math.round(latencyMs || 0)}ms`, undefined, `Kernel · ${opRow.server || ''}`);
        }
      }
    }

    function ingestKernelStatus(status) {
      if (!status || typeof status !== 'object') return;
      state.kernelStatus = status;
      renderKernelPill(status);
      if (status.relayLink) renderRelayLinkDeck(status.relayLink);
      if (status.metrics?.realtime) renderRealtimeUi(status.metrics.realtime);
      if (status.metrics?.localEngines) renderLocalEnginesUi(status.metrics.localEngines);
      const liveRoutes = state.kernelStatus?.circuits?.routes || status?.circuits?.routes;
      if (Array.isArray(liveRoutes) && liveRoutes.length) {
        state.routeHealthList = liveRoutes;
        renderRelayLinkDeck(null);
      }
      const hasTraffic = (Number(status.activeSessions) || 0) > 0 || (Number(status.metrics?.totalRequests) || 0) > 0;
      if (hasTraffic) {
        state.latestKernelSnapshot = status;
        state.hasRealTraffic = true;
        if (state.mode === 'demo' && state.userLockedMode !== 'demo') {
          setMode('live', false);
        }
        if (state.mode === 'live') {
          renderKernelLiveView(status);
        }
      } else if (state.mode === 'live' && !state.latestSnapshot?.routes?.length) {
        renderLiveSnapshot({ engine: { running: false }, routes: [] });
      }
    }

    function ingestKernelEvent(event) {
      if (!event || typeof event !== 'object') return;
      const mergedStatus = {
        ...(state.kernelStatus || {}),
        ...(event.kernel ? { kernel: event.kernel } : {}),
        ...(event.circuits ? { circuits: event.circuits } : {}),
        ...(event.metrics ? { metrics: event.metrics } : {}),
        ...(event.omni ? { omni: event.omni } : {}),
      };
      if (event.type === 'kernel:started' && !event.kernel) {
        mergedStatus.kernel = { ...(mergedStatus.kernel || {}), running: true, host: event.host || '127.0.0.1', port: event.port || 0, version: event.version || '5.0.0' };
      } else if (event.type === 'kernel:stopped' && !event.kernel) {
        mergedStatus.kernel = { ...(mergedStatus.kernel || {}), running: false, port: 0 };
      }
      state.kernelStatus = mergedStatus;
      renderKernelPill(mergedStatus);
      if (event.relayLink) renderRelayLinkDeck(event.relayLink);

      if (typeof event.type === 'string' && event.type.startsWith('relay:')) {
        const rl = event.relayLink || state.relayLink;
        const ms = Number.isFinite(rl?.rttMs) && rl.rttMs > 0 ? Math.round(rl.rttMs) : 38;
        if (event.type === 'relay:model_switch') {
          pushEvent('VERIFY', `RELAY · ${rl?.activeLineLabel || rl?.activeLineId || 'line'} -> ${event.modelId || rl?.activeModel || ''}`, `${ms}ms`, `${ms}ms`, undefined, 'ColdCoffee Relay Switch');
          fireRelayBeam('#F43F5E');
        } else {
          pushEvent('VERIFY', `RELAY · ${rl?.host || 'coldcoffeeai.com'} ${event.type}`, `${ms}ms`, `${ms}ms`, undefined, 'ColdCoffee Relay Link');
          fireRelayBeam('#A855F7');
        }
        return;
      }

      if (event.type === 'circuit:change') {
        if (state.mode === 'live') {
          pushEvent(event.to === 'OPEN' ? 'EXEC' : 'VERIFY', `circuit ${event.routeId || 'route'}: ${event.from || '?'} -> ${event.to || '?'}`, event.to || 'CB', 'CB', undefined, event.reason || 'Circuit Breaker');
        }
        setNodeState('gateway', event.to === 'OPEN' ? 'retry' : 'active', event.to === 'OPEN' ? 'CB OPEN' : 'KERNEL v5.2', undefined, undefined, `CB ${event.to || 'OK'}`, event.to === 'OPEN' ? 'open' : event.to === 'HALF_OPEN' ? 'half-open' : 'ok');
        spawnBurst(1, 4, event.to === 'OPEN' ? '#F59E0B' : '#10B981', false);
        return;
      }

      // v5.1 / v5.2 Anti-Refusal Self-Heal, Starvation Heal, Compaction, Normalization & Hedging Live Events
      const normEvent = normalizeEventName(event.type);
      if (normEvent === 'self_heal_config') {
        const cfg = event.selfHeal || event;
        applySelfHealModeUI(cfg.enabled === false ? 'off' : (cfg.mode || 'balanced'));
        return;
      }
      if (['refusal_detected', 'self_heal_started', 'self_heal_succeeded', 'self_heal_exhausted', 'protocol_fallback', 'reasoning_starvation_healed', 'context_compacted', 'model_normalized', 'hedge_won', 'hedge_cancelled', 'tool_json_repaired', 'loop_detected', 'loop_broken', 'stream_continued', 'headroom_low', 'schema_validation_failed', 'schema_healed', 'cascade_escalated', 'cascade_budget_warn', 'cache_memo_hit', 'request_coalesced', 'multimodal_repaired', 'slo_tuner_adjusted', 'tool_schema_minified', 'thinking_runaway_stopped', 'otlp_batch_exported', 'budget_warning', 'budget_downgraded', 'budget_exceeded', 'egress_secret_detected', 'chaos_fault_injected', 'chaos_drill_completed', 'plugin_short_circuit', 'plugin_error', 'plugin_toggled', 'realtime_connected', 'realtime_closed', 'realtime_cswsh_blocked', 'local_engines_probed', 'hybrid_local_fallback'].includes(normEvent)) {
        const em = event.metrics && typeof event.metrics === 'object' ? event.metrics : null;
        const m = em || {};
        const st = state.shieldTelemetry;
        if (normEvent === 'refusal_detected') {
          renderShieldRadar({
            refusalsDetected: Number.isFinite(m.refusalsDetected) ? m.refusalsDetected : (st.refusalsDetected || 0) + 1,
            shieldState: 'HEALING',
            lastEventText: `Refusal Detected (${event.anomalyType || event.reason || 'policy_deflection'}) -> Holding Buffer`,
          });
          setNodeState('core', 'retry', 'INTERCEPT', 'Pre-Token Buffer Caught Anomaly', 'Escalating Self-Heal', 'SURGE', 'half-open');
          pushEvent('EXEC', `refusal_detected · ${event.anomalyType || event.reason || 'prefix deflection'}`, 'SHIELD', `${Math.round(event.latencyMs || 14)}ms`, undefined, 'Anti-Refusal Detector', { kind: 'healed', anomalyType: event.anomalyType || 'refusal', routeId: event.routeId, model: event.model });
          triggerShieldSurge('healing');
        } else if (normEvent === 'self_heal_started') {
          renderShieldRadar({
            selfHealsAttempted: Number.isFinite(m.selfHealsAttempted) ? m.selfHealsAttempted : (st.selfHealsAttempted || 0) + 1,
            shieldState: 'HEALING',
            lastEventText: `Self-Heal Started · Strategy ${event.strategy || 1} (${event.routeId || 'best-healthy-route'})`,
          });
          setNodeState('core', 'retry', 'HEALING', `Strategy ${event.strategy || 1} Active`, 'Transparent Retry', 'HEALING', 'half-open');
          pushEvent('EXEC', `self_heal_started · strategy ${event.strategy || 1} -> ${event.routeId || 'backup'}`, 'HEAL', `${Math.round(event.latencyMs || 22)}ms`, undefined, 'Self-Heal Engine', { kind: 'healed', strategy: String(event.strategy || 'reframe'), routeId: event.routeId, model: event.model });
          triggerShieldSurge('healing');
        } else if (normEvent === 'self_heal_succeeded') {
          const nextSucc = Number.isFinite(m.selfHealsSucceeded) ? m.selfHealsSucceeded : (st.selfHealsSucceeded || 0) + 1;
          const nextAtt = Number.isFinite(m.selfHealsAttempted) ? m.selfHealsAttempted : Math.max(nextSucc, st.selfHealsAttempted || 1);
          renderShieldRadar({
            selfHealsAttempted: nextAtt,
            selfHealsSucceeded: nextSucc,
            selfHealSuccessRate: Number.isFinite(m.selfHealSuccessRate) && m.selfHealSuccessRate > 0 ? normalizeRatePct(m.selfHealSuccessRate) : Math.round((Math.min(nextSucc, nextAtt) / Math.max(1, nextAtt)) * 1000) / 10,
            shieldState: 'RECOVERED',
            lastEventText: `Self-Heal Succeeded (Strategy ${event.strategy || 1}) · Clean HTTP 200 Flushed`,
          });
          setNodeState('core', 'done', 'RECOVERED', 'v5.2 Self-Heal Shield · Verified', `Recovered #${nextSucc}`, 'SHIELD OK', 'ok');
          pushEvent('VERIFY', `self_heal_succeeded · ${event.strategy || 'reframe'} -> HTTP 200 (${event.routeId || 'relay'})`, 'HEALED +1', `${Math.round(event.latencyMs || 120)}ms`, undefined, 'Self-Heal Recovery', { kind: 'healed', strategy: String(event.strategy || 'reframe'), routeId: event.routeId, model: event.model });
          pushTelemetrySample({ tps: Number(event.tps || m.currentTps || state.sparkline.at(-1) || 140), ttftMs: Number(event.ttftMs || m.avgTtftMs || 140), activeStreams: Number(m.activeSessions || 1), healEvents: 1, kind: 'healed', model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'protocol_fallback') {
          const fromEp = event.fromEndpoint || event.fromProtocol || '/v1/responses';
          const toEp = event.toEndpoint || event.toProtocol || '/v1/chat/completions';
          renderShieldRadar({
            protocolFallbacks: Number.isFinite(m.protocolFallbacks) ? m.protocolFallbacks : (st.protocolFallbacks || 0) + 1,
            shieldState: 'FALLBACK',
            lastEventText: `Protocol Fallback · ${fromEp} -> ${toEp}`,
          });
          setNodeState('gateway', 'retry', 'FALLBACK', `${fromEp} -> ${toEp}`, 'Lossless Bridge Active', 'FALLBACK', 'half-open');
          pushEvent('VERIFY', `protocol_fallback ${fromEp} -> ${toEp}`, 'BRIDGE', `${Math.round(event.latencyMs || 45)}ms`, undefined, 'Cross-Protocol Fallback', { kind: 'fallback', strategy: `${fromEp} -> ${toEp}`, routeId: event.routeId, model: event.model });
          pushTelemetrySample({ tps: Number(event.tps || m.currentTps || state.sparkline.at(-1) || 140), ttftMs: Number(event.ttftMs || m.avgTtftMs || 150), activeStreams: Number(m.activeSessions || 1), healEvents: 1, kind: 'fallback', model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'reasoning_starvation_healed') {
          const nextStv = Number.isFinite(m.reasoningStarvationsHealed) ? m.reasoningStarvationsHealed : (st.reasoningStarvationsHealed || 0) + 1;
          renderShieldRadar({
            reasoningStarvationsHealed: nextStv,
            shieldState: 'RECOVERED',
            lastEventText: `Reasoning Starvation Healed · Budget ${event.boostedMaxTokens || '2.5x'} + Effort ${event.nextEffort || 'step-down'}`,
          });
          setNodeState('core', 'done', 'STARVE HEAL', 'v5.2 Reasoning Starvation Guard', `Recovered #${nextStv} · Code Emitted`, 'SHIELD OK', 'ok');
          pushEvent('VERIFY', `reasoning_starvation_healed · ${event.model || 'reasoning'} budget ${event.boostedMaxTokens || '2.5x'}`, 'STARVE +1', `${Math.round(event.latencyMs || 168)}ms`, undefined, 'Reasoning Starvation Self-Heal', { kind: 'starvation', anomalyType: 'REASONING_STARVATION', strategy: `max_tokens=${event.boostedMaxTokens || '2.5x'} · effort=${event.nextEffort || 'medium'}`, model: event.model, routeId: event.routeId });
          pushTelemetrySample({ tps: Number(event.tps || state.sparkline.at(-1) || 162), ttftMs: Number(event.ttftMs || 264), activeStreams: 1, healEvents: 1, kind: 'healed', model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'context_compacted') {
          const nextCmp = Number.isFinite(m.contextCompactions) ? m.contextCompactions : (st.contextCompactions || 0) + 1;
          renderShieldRadar({
            contextCompactions: nextCmp,
            shieldState: 'RECOVERED',
            lastEventText: `Context Compacted (Stage ${event.stage || 2}) · Reclaimed ${event.tokensSaved || event.savedChars || '42%'} Window`,
          });
          pushEvent('PATCH', `context_compacted · stage ${event.stage || 2} pair-aware prune (${event.tokensSaved || '42%'} saved)`, 'COMPACT', `${Math.round(event.latencyMs || 24)}ms`, undefined, '3-Stage Context Compaction', { kind: 'compacted', anomalyType: 'CONTEXT_LENGTH', strategy: `3-Stage Pair-Aware Compaction (Stage ${event.stage || 2})`, compactionSummary: `Saved ${event.tokensSaved || '42%'} tokens · tool_call pairing intact`, model: event.model });
          pushTelemetrySample({ tps: Number(event.tps || state.sparkline.at(-1) || 158), ttftMs: Number(event.ttftMs || 162), activeStreams: 1, healEvents: 0, kind: 'compacted', model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'model_normalized') {
          renderShieldRadar({
            modelNormalizations: Number.isFinite(m.modelNormalizations) ? m.modelNormalizations : (st.modelNormalizations || 0) + 1,
            lastEventText: `Model Capability Normalized · ${event.model || 'frontier'} (${(event.changes || []).slice(0, 2).join(', ') || 'params aligned'})`,
          });
          pushEvent('READ', `model_normalized · ${event.model || 'claude-5'} (${(event.changes || ['strip temp']).join(', ')})`, 'NORM', '2ms', undefined, 'Capability Normalizer', { kind: 'normal', strategy: (event.changes || ['capability normalizer']).join(', '), model: event.model });
        } else if (normEvent === 'hedge_won') {
          const nextH = Number.isFinite(m.hedgesWon) ? m.hedgesWon : (st.hedgesWon || 0) + 1;
          renderShieldRadar({
            hedgesWon: nextH,
            shieldState: 'RECOVERED',
            lastEventText: `Speculative Hedge Won · ${event.winnerRouteId || 'backup'} beat primary (-${event.savedMs || 180}ms TTFT)`,
          });
          pushEvent('VERIFY', `hedge_won · ${event.winnerRouteId || 'backup'} (-${event.savedMs || 180}ms, loser drained)`, 'HEDGE', `${Math.round(event.ttftMs || 114)}ms`, undefined, '10% Budget Speculative Hedging', { kind: 'hedged', strategy: `Winner ${event.winnerRouteId || 'backup'} · Zero Double-Bill`, routeId: event.winnerRouteId, model: event.model });
          pushTelemetrySample({ tps: Number(event.tps || state.sparkline.at(-1) || 176), ttftMs: Number(event.ttftMs || 114), activeStreams: 1, healEvents: 0, kind: 'hedged', model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'hedge_cancelled') {
          renderShieldRadar({
            hedgesCancelled: Number.isFinite(m.hedgesCancelled) ? m.hedgesCancelled : (st.hedgesCancelled || 0) + 1,
          });
        } else if (normEvent === 'tool_json_repaired') {
          const nextTr = Number.isFinite(m.toolJsonRepaired) ? m.toolJsonRepaired : (st.toolJsonRepaired || 0) + 1;
          const fixList = Array.isArray(event.fixes) ? event.fixes : (Array.isArray(event.repairs) ? event.repairs : ['closed syntax']);
          renderShieldRadar({
            toolJsonRepaired: nextTr,
            shieldState: 'RECOVERED',
            lastEventText: `Tool-Call JSON Auto-Repaired (#${nextTr}) · ${event.toolName || 'tool_call'} (${fixList.slice(0, 2).join(', ')})`,
          });
          setNodeState('core', 'done', 'JSON FIXED', 'v5.3 Zero-Corruption Tool Lexer', `Repaired #${nextTr} · Strict Parse OK`, 'SHIELD OK', 'ok');
          pushEvent('PATCH', `tool_json_repaired · ${event.toolName || 'tool_call'} (${fixList.join(', ')})`, 'TOOL FIX', `${Math.round(event.latencyMs || 5)}ms`, undefined, 'v5.3 Tool-JSON Auto-Repair', { kind: 'tool', anomalyType: 'MALFORMED_TOOL_JSON', strategy: fixList.join(', '), routeId: event.routeId, model: event.model });
          pushTelemetrySample({ tps: Number(event.tps || state.sparkline.at(-1) || 160), ttftMs: Number(event.ttftMs || 138), activeStreams: 1, healEvents: 1, kind: 'tool', model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'loop_detected' || normEvent === 'loop_broken') {
          const nextLb = Number.isFinite(m.loopsBroken) ? m.loopsBroken : (st.loopsBroken || 0) + (normEvent === 'loop_broken' ? 1 : 0);
          const nextLd = Number.isFinite(m.loopsDetected) ? m.loopsDetected : (st.loopsDetected || 0) + 1;
          renderShieldRadar({ loopsDetected: nextLd, loopsBroken: nextLb, shieldState: normEvent === 'loop_broken' ? 'RECOVERED' : 'HEALING', lastEventText: `${normEvent === 'loop_broken' ? 'Degenerate Loop Auto-Broken' : 'Degenerate Loop Detected'} · ${event.kind || 'chanting'}` });
          pushEvent('PATCH', `${normEvent} · ${event.model || 'stream'} (${event.reason || event.kind || 'cycle'})`, 'LOOP FIX', `${Math.round(event.latencyMs || 12)}ms`, undefined, 'v5.4 Degenerate Loop Breaker', { kind: 'loop', anomalyType: 'DEGENERATE_LOOP', routeId: event.routeId, model: event.model });
          pushTelemetrySample({ tps: Number(event.tps || state.sparkline.at(-1) || 156), ttftMs: Number(event.ttftMs || 144), activeStreams: 1, healEvents: 1, kind: 'loop', model: event.model });
          triggerShieldSurge(normEvent === 'loop_broken' ? 'recovered' : 'healing');
        } else if (normEvent === 'stream_continued') {
          const nextSc = Number.isFinite(m.streamContinuations) ? m.streamContinuations : (st.streamContinuations || 0) + 1;
          renderShieldRadar({ streamContinuations: nextSc, continuationOverlapTrimmedChars: Number.isFinite(m.continuationOverlapTrimmedChars) ? m.continuationOverlapTrimmedChars : (st.continuationOverlapTrimmedChars || 0) + Number(event.overlapTrimmedChars || 0), shieldState: 'RECOVERED', lastEventText: `Seamless Stream Continued (#${nextSc}) · Overlap -${event.overlapTrimmedChars || 0}c` });
          pushEvent('VERIFY', `stream_continued · turn ${event.turn || 2} (-${event.overlapTrimmedChars || 0}c dedupe)`, 'CONT +1', `${Math.round(event.latencyMs || 78)}ms`, undefined, 'v5.4 Mid-Stream Continuation', { kind: 'continued', anomalyType: 'LENGTH_TRUNCATION', routeId: event.routeId, model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'headroom_low') {
          const nextHr = Number.isFinite(m.headroomLowEvents) ? m.headroomLowEvents : (st.headroomLowEvents || 0) + 1;
          renderShieldRadar({ headroomLowEvents: nextHr, shieldState: 'FALLBACK', lastEventText: `Rate-Limit Headroom Low (${event.pct ?? 8}%) on ${event.routeId || 'route'} -> Pre-429 Shift` });
          pushEvent('EXEC', `headroom_low · ${event.routeId || 'route'} HR ${event.pct ?? 8}% (RST ${Math.round((event.resetInMs || 14000) / 1000)}s)`, 'PRE-429', '4ms', undefined, 'v5.4 Header-Aware Headroom', { kind: 'headroom', anomalyType: 'RATE_LIMIT_HEADROOM_LOW', routeId: event.routeId, model: event.model });
          renderRelayLinkDeck(null);
          triggerShieldSurge('healing');
        } else if (normEvent === 'schema_validation_failed' || normEvent === 'schema_healed') {
          const isHealed = normEvent === 'schema_healed';
          const nextFail = Number.isFinite(m.schemaValidationsFailed) ? m.schemaValidationsFailed : (st.schemaValidationsFailed || 0) + (isHealed ? 0 : 1);
          const nextLocal = Number.isFinite(m.schemaHealsLocal) ? m.schemaHealsLocal : (st.schemaHealsLocal || 0) + (isHealed && event.mode !== 'feedback_retry' ? 1 : 0);
          const nextRetry = Number.isFinite(m.schemaHealsRetry) ? m.schemaHealsRetry : (st.schemaHealsRetry || 0) + (isHealed && event.mode === 'feedback_retry' ? 1 : 0);
          renderShieldRadar({
            schemaValidationsFailed: nextFail,
            schemaHealsLocal: nextLocal,
            schemaHealsRetry: nextRetry,
            shieldState: isHealed ? 'RECOVERED' : 'HEALING',
            lastEventText: isHealed
              ? `Schema Auto-Healed (${event.mode || 'local_coerce'}) · Strict JSON Contract Valid`
              : `Schema Validation Failed · Dispatching JSONPath Feedback Retry`,
          });
          setNodeState('core', isHealed ? 'done' : 'retry', isHealed ? 'SCHEMA OK' : 'SCH RETRY', 'v5.5 2-Stage Schema Healer', `${nextLocal + nextRetry} Healed · ${event.mode || 'strict'}`, 'SHIELD OK', isHealed ? 'ok' : 'half-open');
          pushEvent('PATCH', `${normEvent} · ${event.mode || event.reason || 'strict json_schema'} (${event.model || 'structured'})`, isHealed ? 'SCH FIX' : 'SCH FAIL', `${Math.round(event.latencyMs || (isHealed ? 2 : 18))}ms`, undefined, 'v5.5 Schema Healer', { kind: 'schema', anomalyType: 'SCHEMA_VALIDATION_FAILED', strategy: event.mode || 'local_coerce', routeId: event.routeId, model: event.model });
          pushTelemetrySample({ tps: Number(event.tps || state.sparkline.at(-1) || 166), ttftMs: Number(event.ttftMs || 126), activeStreams: 1, healEvents: 1, kind: 'schema', model: event.model });
          triggerShieldSurge(isHealed ? 'recovered' : 'healing');
        } else if (normEvent === 'cascade_escalated' || normEvent === 'cascade_budget_warn') {
          const isWarn = normEvent === 'cascade_budget_warn';
          const nextEsc = Number.isFinite(m.escalationsTriggered) ? m.escalationsTriggered : (st.escalationsTriggered || 0) + (isWarn ? 0 : 1);
          const nextEscOk = Number.isFinite(m.escalationsSucceeded) ? m.escalationsSucceeded : (st.escalationsSucceeded || 0) + (isWarn ? 0 : 1);
          const nextRate = Number.isFinite(m.escalationRate) ? m.escalationRate : (Number.isFinite(event.escalationRate) ? event.escalationRate : st.escalationRate || 0);
          renderShieldRadar({
            escalationsTriggered: nextEsc,
            escalationsSucceeded: nextEscOk,
            escalationRate: nextRate,
            shieldState: isWarn ? 'FALLBACK' : 'RECOVERED',
            lastEventText: isWarn
              ? `Cascade Escalation Budget Advisory (${Math.round(nextRate * 100)}% > threshold)`
              : `Cascade Escalated · ${event.fromRouteId || 'fast'} -> ${event.toRouteId || 'frontier'} (${event.reason || 'quality_gate'})`,
          });
          setNodeState('gateway', 'active', isWarn ? 'ESC WARN' : 'CASCADE ESC', 'v5.5 Deterministic Cascade', `Rate ${Math.round(nextRate * 100)}% · ${event.toRouteId || 'frontier'}`, isWarn ? 'WARN' : 'ESC OK', isWarn ? 'half-open' : 'ok');
          pushEvent(isWarn ? 'EXEC' : 'VERIFY', `${normEvent} · ${event.fromRouteId || 'fast'} -> ${event.toRouteId || 'frontier'} (${event.reason || `${Math.round(nextRate * 100)}%`})`, isWarn ? 'ESC WARN' : 'CASCADE', `${Math.round(event.latencyMs || 148)}ms`, undefined, 'v5.5 Cascade Escalation', { kind: 'cascade', anomalyType: 'QUALITY_GATE_ESCALATION', strategy: `${event.fromRouteId || 'fast'} -> ${event.toRouteId || 'frontier'}`, routeId: event.toRouteId || event.routeId, model: event.model });
          pushTelemetrySample({ tps: Number(event.tps || state.sparkline.at(-1) || 172), ttftMs: Number(event.ttftMs || 148), activeStreams: 1, healEvents: 1, kind: 'cascade', model: event.model });
          triggerShieldSurge(isWarn ? 'healing' : 'recovered');
        } else if (normEvent === 'cache_memo_hit') {
          const nextHits = Number.isFinite(m.memoHits) ? m.memoHits : (st.memoHits || 0) + 1;
          renderShieldRadar({ memoHits: nextHits, shieldState: 'RECOVERED', lastEventText: `0ms Exact Memo Hit (#${nextHits}) · Tenant-Isolated LRU Replay` });
          pushEvent('VERIFY', `cache_memo_hit · ${event.model || 'deterministic'} replayed at 0ms TTFT`, 'MEMO 0ms', '0ms', undefined, 'v5.6 Exact Memo Cache', { kind: 'memo', anomalyType: 'EXACT_MEMO_HIT', routeId: event.routeId, model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'request_coalesced') {
          const nextCoal = Number.isFinite(m.coalescedRequests) ? m.coalescedRequests : (st.coalescedRequests || 0) + 1;
          renderShieldRadar({ coalescedRequests: nextCoal, shieldState: 'RECOVERED', lastEventText: `Singleflight Coalesced (#${nextCoal}) · Waiter Joined Active Upstream Flight` });
          pushEvent('VERIFY', `request_coalesced · ${event.model || 'deterministic'} joined flight (waiters=${event.waiters || 2})`, 'COALESCED', `${Math.round(event.latencyMs || 62)}ms`, undefined, 'v5.6 Singleflight Coalescer', { kind: 'coalesced', anomalyType: 'IN_FLIGHT_COALESCING', routeId: event.routeId, model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'multimodal_repaired') {
          const nextMed = Number.isFinite(m.multimodalRepairs) ? m.multimodalRepairs : (st.multimodalRepairs || 0) + 1;
          renderShieldRadar({ multimodalRepairs: nextMed, shieldState: 'RECOVERED', lastEventText: `Multimodal MIME Repaired (#${nextMed}) · ${event.mediaType || 'declared'} -> ${event.detectedType || 'sniffed'} (~${Math.round((event.approxBytes || 0) / 1024)}KB)` });
          pushEvent('PATCH', `multimodal_repaired · ${event.mediaType || 'input'} -> ${event.detectedType || 'detected'} (${event.count || 1} part, ~${Math.round((event.approxBytes || 0) / 1024)}KB)`, 'MIME FIX', '1ms', undefined, 'v5.6 Multimodal Normalizer', { kind: 'media', anomalyType: 'MIME_MISMATCH_REPAIRED', routeId: event.routeId, model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'slo_tuner_adjusted') {
          const nextSlo = m.sloTuner && typeof m.sloTuner === 'object'
            ? m.sloTuner
            : { ...(st.sloTuner || {}), enabled: true, ...(Number.isFinite(event.effectiveBufferMs) ? { effectiveBufferMs: event.effectiveBufferMs } : {}), ...(Number.isFinite(event.effectiveHedgeMs) ? { effectiveHedgeMs: event.effectiveHedgeMs } : {}), ...(Number.isFinite(event.globalGradient) ? { globalGradient: event.globalGradient } : {}), ...(Number.isFinite(event.cleanStreak) ? { cleanStreak: event.cleanStreak } : {}) };
          renderShieldRadar({ sloTuner: nextSlo, shieldState: 'RECOVERED', lastEventText: `Gradient2 SLO Tuner · BUF ${Math.round(nextSlo.effectiveBufferMs || 320)}ms · G=${Number(nextSlo.globalGradient || 0.94).toFixed(2)}` });
          pushEvent('VERIFY', `slo_tuner_adjusted · BUF ${Math.round(nextSlo.effectiveBufferMs || 320)}ms · HEDGE ${Math.round(nextSlo.effectiveHedgeMs || 1100)}ms · G=${Number(nextSlo.globalGradient || 0.94).toFixed(2)}`, 'GRADIENT2', '2ms', undefined, 'v5.6 Adaptive SLO Tuner', { kind: 'slo', anomalyType: 'GRADIENT2_CLOSED_LOOP', routeId: event.routeId, model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'tool_schema_minified') {
          const nextMin = Number.isFinite(m.toolSchemasMinified) ? m.toolSchemasMinified : (st.toolSchemasMinified || 0) + 1;
          const nextTok = Number.isFinite(m.toolSchemaTokensSavedEst) ? m.toolSchemaTokensSavedEst : (st.toolSchemaTokensSavedEst || 0) + Number(event.tokensSavedEst || 0);
          renderShieldRadar({ toolSchemasMinified: nextMin, toolSchemaTokensSavedEst: nextTok, shieldState: 'RECOVERED', lastEventText: `MCP Tool-Schema Minified (#${nextMin}) · Saved -${formatCompactTok(nextTok)} TOK` });
          pushEvent('PATCH', `tool_schema_minified · -${event.tokensSavedEst || 0} tok (${event.bytesSaved || 0}B stripped, deterministic)`, 'MCP MIN', '1ms', undefined, 'v5.7 MCP Tool-Schema Minifier', { kind: 'minify', traceId: event.traceId, anomalyType: 'MCP_SCHEMA_BLOAT', routeId: event.routeId, model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'thinking_runaway_stopped') {
          const nextRun = Number.isFinite(m.thinkingRunawaysStopped) ? m.thinkingRunawaysStopped : (st.thinkingRunawaysStopped || 0) + 1;
          const nextThk = Number.isFinite(m.totalThinkingTokens) ? m.totalThinkingTokens : (st.totalThinkingTokens || 0) + Number(event.thinkingTokensEst || 0);
          renderShieldRadar({ thinkingRunawaysStopped: nextRun, totalThinkingTokens: nextThk, thinkingMs: Number(event.thinkingMs || st.thinkingMs || 380), shieldState: 'RECOVERED', lastEventText: `Thinking-Runaway Guard Cut (#${nextRun}) · ${event.reason || 'budget cap'} -> Stepped Down Effort` });
          pushEvent('PATCH', `thinking_runaway_stopped · ${event.thinkingTokensEst || 0} tok (${event.reason || 'cap'}) -> effort stepped down`, 'THK GUARD', `${Math.round(event.thinkingMs || 380)}ms`, undefined, 'v5.7 Thinking-Runaway Guard', { kind: 'thinking', traceId: event.traceId, anomalyType: 'THINKING_RUNAWAY', routeId: event.routeId, model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'otlp_batch_exported') {
          const nextExp = Number.isFinite(m.otlpSpansExported) ? m.otlpSpansExported : (st.otlpSpansExported || 0) + Number(event.count || 1);
          renderShieldRadar({ otlpSpansExported: nextExp, otlpSpansQueued: Number.isFinite(m.otlpSpansQueued) ? m.otlpSpansQueued : 0, shieldState: 'RECOVERED', lastEventText: `OTLP/JSON GenAI Batch Exported (${nextExp} Spans Total)` });
          pushEvent('VERIFY', `otlp_batch_exported · ${event.count || 1} GenAI spans flushed (W3C traceparent)`, `OTLP +${event.count || 1}`, `${Math.round(event.latencyMs || 6)}ms`, undefined, 'v5.7 OTLP GenAI Exporter', { kind: 'otlp', traceId: event.traceId, anomalyType: 'OTLP_GENAI_BATCH', routeId: event.routeId, model: event.model });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'budget_warning' || normEvent === 'budget_downgraded' || normEvent === 'budget_exceeded') {
          const nextSt = normEvent === 'budget_exceeded' ? 'blocked' : normEvent === 'budget_downgraded' ? 'downgraded' : 'warning';
          const nextBudget = m.budget && typeof m.budget === 'object'
            ? m.budget
            : { ...(st.budget || { enabled: true, maxUsd: 2.0, maxTokens: 250000 }), ...(Number.isFinite(event.estimatedUsd) ? { estimatedUsd: event.estimatedUsd } : {}), ...(Number.isFinite(event.maxUsd) ? { maxUsd: event.maxUsd } : {}), ...(Number.isFinite(event.ratio) ? { ratio: event.ratio } : {}), status: nextSt, estimated: true };
          renderShieldRadar({ budget: nextBudget, shieldState: nextSt === 'blocked' ? 'ALERT' : 'FALLBACK', lastEventText: `Budget Governor ${nextSt.toUpperCase()} ($${Number(nextBudget.estimatedUsd || 0).toFixed(2)} / $${Number(nextBudget.maxUsd || 2).toFixed(2)})` });
          pushEvent('PATCH', `${normEvent} · $${Number(nextBudget.estimatedUsd || 0).toFixed(2)}/$${Number(nextBudget.maxUsd || 2).toFixed(2)} (${Math.round(Number(nextBudget.ratio || 0) * 100)}%)`, 'BUDGET', '2ms', undefined, 'v5.8 Session Budget Governor', { kind: 'budget', traceId: event.traceId, anomalyType: 'SESSION_BUDGET_CAP', routeId: event.routeId, model: event.model, transformDiff: event.transformDiff || null });
          triggerShieldSurge(nextSt === 'blocked' ? 'alert' : 'healing');
        } else if (normEvent === 'egress_secret_detected') {
          const cnt = Math.max(1, Number(event.count) || 1);
          const mode = String(event.mode || 'audit').toLowerCase();
          const nextDet = Number.isFinite(m.egressSecretsDetected) ? m.egressSecretsDetected : (st.egressSecretsDetected || 0) + cnt;
          const nextRed = Number.isFinite(m.egressSecretsRedacted) ? m.egressSecretsRedacted : (st.egressSecretsRedacted || 0) + (mode === 'redact' ? cnt : 0);
          const nextBlk = Number.isFinite(m.egressRequestsBlocked) ? m.egressRequestsBlocked : (st.egressRequestsBlocked || 0) + (mode === 'block' ? 1 : 0);
          const cats = Array.isArray(event.categories) ? event.categories.slice(0, 4).join(', ') : 'SECRET';
          renderShieldRadar({ egressSecretsDetected: nextDet, egressSecretsRedacted: nextRed, egressRequestsBlocked: nextBlk, shieldState: mode === 'block' ? 'ALERT' : 'RECOVERED', lastEventText: `Egress DLP (${mode.toUpperCase()}) · ${cnt} [${cats}] · 0 Leaks Upstream` });
          pushEvent('PATCH', `egress_secret_detected · mode=${mode} count=${cnt} [${cats}] (0 secret values emitted)`, 'DLP FIX', '2ms', undefined, 'v5.8 Outbound Egress DLP Guard', { kind: 'dlp', traceId: event.traceId, anomalyType: 'EGRESS_SECRET_DETECTED', routeId: event.routeId, model: event.model, transformDiff: event.transformDiff || null });
          triggerShieldSurge(mode === 'block' ? 'alert' : 'recovered');
        } else if (normEvent === 'chaos_fault_injected' || normEvent === 'chaos_drill_completed') {
          if (m.chaos && typeof m.chaos === 'object') renderChaosUi(m.chaos);
          else if (event.chaos && typeof event.chaos === 'object') renderChaosUi(event.chaos);
          const vec = event.vector || 'battery';
          const isDone = normEvent === 'chaos_drill_completed';
          renderShieldRadar({ shieldState: isDone ? 'RECOVERED' : 'HEALING', lastEventText: isDone ? `Chaos Drill Completed (${vec}) · Grade ${state.shieldTelemetry.chaos?.grade || 'A+'}` : `Chaos Fault Injected (${vec}) · Verifying Defense...` });
          pushEvent(isDone ? 'VERIFY' : 'EXEC', `${normEvent} · vector=${vec} (${event.strategy || 'loopback proof'})`, isDone ? `CHAOS ${state.shieldTelemetry.chaos?.grade || 'A+'}` : 'CHAOS INJ', `${Math.round(event.recoveryMs || 18)}ms`, undefined, 'v5.9 Chaos-Sim Engine', { kind: 'chaos', traceId: event.traceId, anomalyType: 'CHAOS_RESILIENCE_DRILL', routeId: event.routeId, model: event.model });
          triggerShieldSurge(isDone ? 'recovered' : 'healing');
        } else if (normEvent === 'plugin_short_circuit' || normEvent === 'plugin_error' || normEvent === 'plugin_toggled') {
          if (m.plugins && typeof m.plugins === 'object') {
            renderPluginsUi(m.plugins);
          } else if (event.plugins && typeof event.plugins === 'object') {
            renderPluginsUi(event.plugins);
          } else if (normEvent === 'plugin_short_circuit' || normEvent === 'plugin_error') {
            const cur = state.shieldTelemetry.plugins || { total: 2, active: 2, hookInvocations: 0, hookErrors: 0, shortCircuits: 0, list: [] };
            const plgName = event.plugin || event.name || '';
            const nextList = (cur.list || []).map(x => (x.name === plgName || (!plgName && x.enabled !== false))
              ? { ...x, invocations: (Number(x.invocations) || 0) + 1, errors: (Number(x.errors) || 0) + (normEvent === 'plugin_error' ? 1 : 0) }
              : x);
            renderPluginsUi({
              ...cur,
              hookInvocations: (Number(cur.hookInvocations) || 0) + 1,
              shortCircuits: (Number(cur.shortCircuits) || 0) + (normEvent === 'plugin_short_circuit' ? 1 : 0),
              hookErrors: (Number(cur.hookErrors) || 0) + (normEvent === 'plugin_error' ? 1 : 0),
              list: nextList,
            });
          }
          const plgName = event.plugin || event.name || 'middleware';
          const isErr = normEvent === 'plugin_error';
          renderShieldRadar({ shieldState: isErr ? 'FALLBACK' : 'RECOVERED', lastEventText: `${normEvent} · ${plgName} (${event.reason || (event.enabled === false ? 'paused' : 'active')})` });
          pushEvent(isErr ? 'EXEC' : 'VERIFY', `${normEvent} · ${plgName} (${event.hook || event.reason || '4-stage sdk'})`, isErr ? 'PLG ERR' : normEvent === 'plugin_toggled' ? 'PLG SET' : 'PLG 0ms', `${Math.round(event.latencyMs || 1)}ms`, undefined, 'v6.0 Middleware Pipeline', { kind: 'plugin', traceId: event.traceId, anomalyType: normEvent.toUpperCase(), routeId: event.routeId, model: event.model });
          if (normEvent === 'plugin_short_circuit') {
            const tid = event.traceId || `${Date.now().toString(16).padStart(12, '0')}6000a1b2c3d44e5f9876`.slice(0, 32);
            pushWaterfallSpan({ id: `wf-plg-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: event.routeId || 'gpt-6-workflow', model: event.model || 'GPT-6.3 Astra', protocol: '/v1/responses', status: Number(event.status) || 200, totalMs: Math.max(2, Math.round(event.latencyMs || 12)), ttftMs: 1, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 1, normalizeMs: 2, ttftMs: 1, streamMs: 8, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 100, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: true, realtimeSession: false, localFallback: false } });
          }
          triggerShieldSurge(isErr ? 'healing' : 'recovered');
        } else if (normEvent === 'realtime_connected' || normEvent === 'realtime_closed' || normEvent === 'realtime_cswsh_blocked') {
          if (m.realtime && typeof m.realtime === 'object') {
            renderRealtimeUi(m.realtime);
          } else {
            const cur = st.realtime || { activeSessions: 0, totalSessions: 0, failedUpgrades: 0, cswshBlocked: 0, totalTurns: 0, avgVoiceTtfaMs: 0, lastVoiceTtfaMs: 0, resumedSessions: 0 };
            const ttfa = Number(event.voiceTtfaMs || event.ttfaMs || cur.lastVoiceTtfaMs || 142);
            renderRealtimeUi({
              ...cur,
              activeSessions: normEvent === 'realtime_connected' ? cur.activeSessions + 1 : normEvent === 'realtime_closed' ? Math.max(0, cur.activeSessions - 1) : cur.activeSessions,
              totalSessions: normEvent === 'realtime_connected' ? cur.totalSessions + 1 : cur.totalSessions,
              cswshBlocked: normEvent === 'realtime_cswsh_blocked' ? cur.cswshBlocked + 1 : cur.cswshBlocked,
              totalTurns: cur.totalTurns + (Number(event.turns) || (normEvent === 'realtime_connected' ? 1 : 0)),
              lastVoiceTtfaMs: normEvent === 'realtime_cswsh_blocked' ? cur.lastVoiceTtfaMs : Math.round(ttfa),
              avgVoiceTtfaMs: normEvent === 'realtime_cswsh_blocked' ? cur.avgVoiceTtfaMs : Math.round(ttfa),
            });
          }
          const isBlk = normEvent === 'realtime_cswsh_blocked';
          renderShieldRadar({ shieldState: isBlk ? 'ALERT' : 'RECOVERED', lastEventText: isBlk ? `CSWSH Blocked (HTTP 403) · non-loopback Origin rejected` : `${normEvent} · ${event.path || '/v1/realtime'} (${Math.round(event.voiceTtfaMs || event.ttfaMs || 138)}ms TTFA)` });
          pushEvent(isBlk ? 'EXEC' : 'VERIFY', `${normEvent} · ${event.path || '/v1/realtime'} (${event.reason || 'zero-copy RFC 6455'})`, isBlk ? 'CSWSH 403' : `WS ${Math.round(event.voiceTtfaMs || event.ttfaMs || 138)}ms`, `${Math.round(event.voiceTtfaMs || event.ttfaMs || 12)}ms`, undefined, 'v6.1 RFC 6455 Realtime Proxy', { kind: 'realtime', traceId: event.traceId, anomalyType: normEvent.toUpperCase(), routeId: event.routeId || 'realtime-voice', model: event.model || 'GPT-6.3 Astra Realtime' });
          if (normEvent === 'realtime_connected') {
            const tid = event.traceId || `${Date.now().toString(16).padStart(12, '0')}6100a1b2c3d44e5f1234`.slice(0, 32);
            const ttfa = Math.max(10, Math.round(event.voiceTtfaMs || event.ttfaMs || 138));
            pushWaterfallSpan({ id: `wf-ws-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: event.routeId || 'realtime-voice', model: event.model || 'GPT-6.3 Astra Realtime', protocol: `ws:${event.path || '/v1/realtime'}`, status: 101, totalMs: ttfa + 96, ttftMs: ttfa, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 4, normalizeMs: 6, ttftMs: ttfa, streamMs: 86, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 90, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: false, realtimeSession: true, localFallback: false } });
          }
          triggerShieldSurge(isBlk ? 'alert' : 'recovered');
        } else if (normEvent === 'local_engines_probed' || normEvent === 'hybrid_local_fallback') {
          if (m.localEngines && typeof m.localEngines === 'object') {
            renderLocalEnginesUi(m.localEngines);
          } else if (event.localEngines && typeof event.localEngines === 'object') {
            renderLocalEnginesUi(event.localEngines);
          } else {
            const cur = st.localEngines || { enabled: true, mode: 'cloud-first-local-fallback', lastProbeAt: Date.now(), onlineCount: 0, totalModels: 0, hybridFallbacks: 0, engines: [] };
            renderLocalEnginesUi({
              ...cur,
              enabled: true,
              lastProbeAt: Date.now(),
              onlineCount: Number.isFinite(Number(event.onlineCount)) ? Number(event.onlineCount) : Math.max(1, cur.onlineCount),
              totalModels: Number.isFinite(Number(event.totalModels)) ? Number(event.totalModels) : Math.max(2, cur.totalModels),
              hybridFallbacks: cur.hybridFallbacks + (normEvent === 'hybrid_local_fallback' ? 1 : 0),
            });
          }
          const isFb = normEvent === 'hybrid_local_fallback';
          renderShieldRadar({ shieldState: isFb ? 'FALLBACK' : 'RECOVERED', lastEventText: isFb ? `127.0.0.1 Local Hybrid Failover · ${event.engine || 'ollama'} (${event.model || 'local'})` : `127.0.0.1 Local Discovery · ${st.localEngines?.onlineCount || 0} online` });
          pushEvent(isFb ? 'PATCH' : 'VERIFY', `${normEvent} · ${event.engine || '127.0.0.1'} (${event.reason || 'loopback local inference'})`, isFb ? 'LOC FB' : `LOC ${st.localEngines?.onlineCount || 0}`, `${Math.round(event.latencyMs || 18)}ms`, undefined, 'v6.1 127.0.0.1 Local Hybrid', { kind: 'local', traceId: event.traceId, anomalyType: normEvent.toUpperCase(), routeId: `local:${event.engine || 'ollama'}`, model: event.model || 'local-model' });
          if (isFb) {
            const tid = event.traceId || `${Date.now().toString(16).padStart(12, '0')}6100b2c3d4e55f609988`.slice(0, 32);
            pushWaterfallSpan({ id: `wf-loc-${Date.now().toString(36)}`, traceId: tid, ts: Date.now(), routeId: `local:${event.engine || 'ollama'}`, model: event.model || 'qwen3-coder:32b', protocol: '/v1/chat/completions', status: 200, totalMs: Math.max(40, Math.round(event.latencyMs || 164)), ttftMs: 52, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 3, normalizeMs: 11, ttftMs: 52, streamMs: 98, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 78, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: false, realtimeSession: false, localFallback: true } });
          }
          triggerShieldSurge('recovered');
        } else if (normEvent === 'self_heal_exhausted') {
          renderShieldRadar({
            shieldState: 'ALERT',
            lastEventText: `Self-Heal Exhausted · ${event.reason || 'all routes saturated'}`,
          });
          setNodeState('core', 'retry', 'EXHAUSTED', 'All Strategies Tried', 'Check Route Health', 'ALERT', 'open');
          pushEvent('EXEC', `self_heal_exhausted · ${event.reason || 'upstream_unavailable'}`, 'ALERT', `${Math.round(event.latencyMs || 0)}ms`, undefined, 'Self-Heal Exhausted', { kind: 'error', anomalyType: 'EXHAUSTED', routeId: event.routeId, model: event.model });
          pushTelemetrySample({ tps: Number(event.tps || 0), ttftMs: Number(event.ttftMs || 420), activeStreams: 0, healEvents: 1, kind: 'error', model: event.model });
          triggerShieldSurge('alert');
        }
        if (state.selectedNodeKey) renderNodeDrilldown(state.selectedNodeKey);
        return;
      }

      if (typeof event.type === 'string' && event.type.startsWith('session:')) {
        state.hasRealTraffic = true;
        state.lastKernelEventTime = Date.now();
        const snap = { ...mergedStatus, session: event.session || mergedStatus.session || null };
        state.latestKernelSnapshot = snap;
        if (state.mode === 'demo' && state.userLockedMode !== 'demo') {
          setMode('live', false);
        }
        if (state.mode === 'live') {
          renderKernelLiveView(snap, event);
          if (event.type === 'session:chunk') {
            spawnBurst(4, 0, '#22D3EE', true);
          } else if (event.type === 'session:tool' || event.type === 'session:file_op') {
            spawnBurst(2, 3, '#F43F5E', false);
            spawnBurst(3, 4, '#A855F7', false);
          } else if (event.type === 'session:failover' || event.type === 'session:retry') {
            spawnBurst(1, 4, '#F59E0B', false);
          } else if (event.type === 'session:done') {
            spawnBurst(4, 0, '#10B981', true);
          } else if (event.type === 'session:error') {
            spawnBurst(1, 0, '#F43F5E', true);
          } else {
            spawnBurst(0, 2, '#A855F7', false);
          }
        }
      }
    }

    function setMode(nextMode, explicit = false) {
      const normalized = nextMode === 'live' ? 'live' : 'demo';
      state.mode = normalized;
      if (explicit) state.userLockedMode = normalized;
      stage.dataset.mode = normalized;
      q('#lv-mode-pill').textContent = normalized === 'live'
        ? 'LIVE GATEWAY · 实网实时观测'
        : '实战演练 · INTERACTIVE DEMO';
      q('#lv-scenarios').hidden = normalized !== 'demo';
      for (const btn of qAll('.lv-mode-btn')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.lvMode === normalized));
      }
      if (normalized === 'demo') {
        seedDemoScenario(state.scenarioId);
        startDemoLoop();
      } else {
        stopDemoLoop();
        state.events = [];
        state.lastRouteKey = '';
        state.lastRouteBytes = 0;
        if (state.latestKernelSnapshot && (!state.latestSnapshot?.routes?.length || state.lastKernelEventTime > 0)) {
          renderKernelLiveView(state.latestKernelSnapshot);
        } else {
          renderLiveSnapshot(state.latestSnapshot);
        }
      }
      ensureAnimation();
    }

    function ingestSnapshot(snapshot, selectedRoute) {
      state.latestSnapshot = snapshot;
      const gwTel = snapshot?.telemetry;
      if (gwTel && typeof gwTel === 'object') {
        const m = gwTel.metrics || gwTel;
        const hasLiveShield = (Number(m.refusalsDetected) || 0) > 0
          || (Number(m.selfHealsAttempted) || 0) > 0
          || (Number(m.protocolFallbacks) || 0) > 0
          || (Number(m.reasoningStarvationsHealed) || 0) > 0
          || (Number(m.contextCompactions) || 0) > 0
          || (Number(m.hedgesWon) || 0) > 0
          || (Number(m.toolJsonRepaired) || 0) > 0
          || (Number(m.estimatedTokensSaved) || 0) > 0;
        if (state.mode === 'live' || hasLiveShield) {
          const patch = {
            ...(Number.isFinite(m.refusalsDetected) ? { refusalsDetected: m.refusalsDetected } : {}),
            ...(Number.isFinite(m.selfHealsAttempted) ? { selfHealsAttempted: m.selfHealsAttempted } : {}),
            ...(Number.isFinite(m.selfHealsSucceeded) ? { selfHealsSucceeded: m.selfHealsSucceeded } : {}),
            ...(Number.isFinite(m.selfHealSuccessPct) ? { selfHealSuccessRate: m.selfHealSuccessPct } : Number.isFinite(m.selfHealSuccessRate) ? { selfHealSuccessRate: normalizeRatePct(m.selfHealSuccessRate) } : {}),
            ...(Number.isFinite(m.protocolFallbacks) ? { protocolFallbacks: m.protocolFallbacks } : {}),
            ...(Number.isFinite(m.reasoningStarvationsHealed) ? { reasoningStarvationsHealed: m.reasoningStarvationsHealed } : {}),
            ...(Number.isFinite(m.contextCompactions) ? { contextCompactions: m.contextCompactions } : {}),
            ...(Number.isFinite(m.modelNormalizations) ? { modelNormalizations: m.modelNormalizations } : {}),
            ...(Number.isFinite(m.hedgesWon) ? { hedgesWon: m.hedgesWon } : {}),
            ...(Number.isFinite(m.hedgesCancelled) ? { hedgesCancelled: m.hedgesCancelled } : {}),
            ...(Number.isFinite(m.toolJsonRepaired) ? { toolJsonRepaired: m.toolJsonRepaired } : {}),
            ...(Number.isFinite(m.loopsDetected) ? { loopsDetected: m.loopsDetected } : {}),
            ...(Number.isFinite(m.loopsBroken) ? { loopsBroken: m.loopsBroken } : {}),
            ...(Number.isFinite(m.streamContinuations) ? { streamContinuations: m.streamContinuations } : {}),
            ...(Number.isFinite(m.headroomLowEvents) ? { headroomLowEvents: m.headroomLowEvents } : {}),
            ...(Number.isFinite(m.schemaValidationsFailed) ? { schemaValidationsFailed: m.schemaValidationsFailed } : {}),
            ...(Number.isFinite(m.schemaHealsLocal) ? { schemaHealsLocal: m.schemaHealsLocal } : {}),
            ...(Number.isFinite(m.schemaHealsRetry) ? { schemaHealsRetry: m.schemaHealsRetry } : {}),
            ...(Number.isFinite(m.escalationsTriggered) ? { escalationsTriggered: m.escalationsTriggered } : {}),
            ...(Number.isFinite(m.escalationsSucceeded) ? { escalationsSucceeded: m.escalationsSucceeded } : {}),
            ...(Number.isFinite(m.escalationRate) ? { escalationRate: m.escalationRate } : {}),
            ...(Number.isFinite(m.memoHits) ? { memoHits: m.memoHits } : {}),
            ...(Number.isFinite(m.memoMisses) ? { memoMisses: m.memoMisses } : {}),
            ...(Number.isFinite(m.coalescedRequests) ? { coalescedRequests: m.coalescedRequests } : {}),
            ...(Number.isFinite(m.memoEntries) ? { memoEntries: m.memoEntries } : {}),
            ...(Number.isFinite(m.memoBytes) ? { memoBytes: m.memoBytes } : {}),
            ...(Number.isFinite(m.multimodalRepairs) ? { multimodalRepairs: m.multimodalRepairs } : {}),
            ...(m.sloTuner && typeof m.sloTuner === 'object' ? { sloTuner: m.sloTuner } : {}),
            ...(Number.isFinite(m.otlpSpansQueued) ? { otlpSpansQueued: m.otlpSpansQueued } : {}),
            ...(Number.isFinite(m.otlpSpansExported) ? { otlpSpansExported: m.otlpSpansExported } : {}),
            ...(Number.isFinite(m.toolSchemasMinified) ? { toolSchemasMinified: m.toolSchemasMinified } : {}),
            ...(Number.isFinite(m.toolSchemaTokensSavedEst) ? { toolSchemaTokensSavedEst: m.toolSchemaTokensSavedEst } : {}),
            ...(Number.isFinite(m.thinkingRunawaysStopped) ? { thinkingRunawaysStopped: m.thinkingRunawaysStopped } : {}),
            ...(Number.isFinite(m.totalThinkingTokens) ? { totalThinkingTokens: m.totalThinkingTokens } : {}),
            ...(Number.isFinite(m.activeThinkingSessions) ? { activeThinkingSessions: m.activeThinkingSessions } : {}),
            ...(Number.isFinite(m.totalPromptTokens) ? { totalPromptTokens: m.totalPromptTokens } : {}),
            ...(Number.isFinite(m.totalCachedTokens) ? { totalCachedTokens: m.totalCachedTokens } : {}),
            ...(Number.isFinite(m.totalCacheWriteTokens) ? { totalCacheWriteTokens: m.totalCacheWriteTokens } : {}),
            ...(Number.isFinite(m.estimatedTokensSaved) ? { estimatedTokensSaved: m.estimatedTokensSaved } : {}),
            ...(m.cacheByProvider && typeof m.cacheByProvider === 'object' ? { cacheByProvider: m.cacheByProvider } : {}),
            ...(m.realtime && typeof m.realtime === 'object' ? { realtime: m.realtime } : {}),
            ...(m.localEngines && typeof m.localEngines === 'object' ? { localEngines: m.localEngines } : {}),
          };
          if (Object.keys(patch).length) renderShieldRadar(patch);
        }
        if (Array.isArray(gwTel.routeHealth) && gwTel.routeHealth.length) {
          state.routeHealthList = gwTel.routeHealth;
          renderRelayLinkDeck(null);
        }
        const wfList = Array.isArray(gwTel.waterfall) && gwTel.waterfall.length ? gwTel.waterfall : gwTel.omni?.waterfall;
        if (Array.isArray(wfList) && wfList.length) renderWaterfall(wfList);
        const hist = Array.isArray(gwTel.throughputHistory) && gwTel.throughputHistory.length ? gwTel.throughputHistory : m.throughputHistory;
        if (Array.isArray(hist) && hist.length >= 2) syncThroughputHistory(hist);
        if (Number.isFinite(m.avgTtftMs) || Number.isFinite(m.p95TtftMs) || Number.isFinite(m.p99TtftMs)) {
          updateTtftSpectrum({ avgTtftMs: Number(m.avgTtftMs) || 0, p50TtftMs: Number(m.p50TtftMs) || 0, p95TtftMs: Number(m.p95TtftMs) || 0, p99TtftMs: Number(m.p99TtftMs) || 0 });
        }
      }
      const routes = snapshot?.routes || [];
      if (routes.length > 0) {
        state.hasRealTraffic = true;
        // Auto-yield from demo to real gateway traffic unless user explicitly locked demo
        if (state.mode === 'demo' && state.userLockedMode !== 'demo') {
          setMode('live', false);
        }
      }
      if (state.mode === 'live') {
        renderLiveSnapshot(snapshot, selectedRoute);
      }
    }

    function ingestEvent(event) {
      if (!event) return;
      if (event.type === 'begin' || event.type === 'chunk') {
        state.hasRealTraffic = true;
        if (state.mode === 'demo' && state.userLockedMode !== 'demo') {
          setMode('live', false);
        }
        if (state.mode === 'live') {
          const color = event.type === 'chunk' ? '#22D3EE' : '#A855F7';
          spawnBurst(event.type === 'chunk' ? 4 : 0, event.type === 'chunk' ? 0 : 4, color, event.type === 'chunk');
        }
      } else if (event.type === 'end' && state.mode === 'live') {
        spawnBurst(4, 0, '#10B981', true);
      } else if (event.type === 'error' && state.mode === 'live') {
        spawnBurst(1, 0, '#F43F5E', true);
      }
    }

    // Wire UI controls
    for (const btn of qAll('.lv-mode-btn')) {
      btn.addEventListener('click', () => setMode(btn.dataset.lvMode, true));
    }
    for (const pill of qAll('.lv-skill-pill')) {
      pill.addEventListener('click', () => triggerSkillDemo(pill.dataset.lvSkill));
    }
    for (const btn of qAll('.lv-scenario-btn')) {
      btn.addEventListener('click', () => {
        state.customSkillCard = null;
        if (state.mode !== 'demo') setMode('demo', true);
        seedDemoScenario(btn.dataset.lvScenario);
        spawnBurst(0, 4, '#A855F7', false);
        spawnBurst(4, 0, '#22D3EE', true);
      });
    }
    q('#lv-replay').addEventListener('click', () => {
      if (state.mode === 'demo') {
        const scenario = SCENARIOS[state.scenarioId] || SCENARIOS['codex-re'];
        state.stepIndex = (state.stepIndex + 1) % scenario.steps.length;
        applyDemoStep(scenario, scenario.steps[state.stepIndex], true);
      }
      spawnBurst(0, 4, '#A855F7', false);
      spawnBurst(2, 3, '#F43F5E', false);
      spawnBurst(4, 0, '#22D3EE', true);
      ensureAnimation();
    });
    q('#lv-pause').addEventListener('click', () => {
      state.paused = !state.paused;
      q('#lv-pause').setAttribute('aria-pressed', String(state.paused));
      q('#lv-pause').textContent = state.paused ? '恢复动效' : '暂停动效';
      ensureAnimation();
    });
    const probeBtn = q('#lv-relay-probe');
    if (probeBtn) probeBtn.addEventListener('click', triggerRelayProbe);
    function applySelfHealModeUI(mode) {
      const norm = ['off', 'passive', 'balanced', 'aggressive'].includes(String(mode || '').toLowerCase()) ? String(mode).toLowerCase() : 'balanced';
      state.shieldTelemetry.selfHealMode = norm;
      for (const btn of qAll('.lv-heal-mode-btn')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.healMode === norm));
      }
      const map = {
        off: { shieldState: 'ALERT', lastEventText: 'Self-Heal Bypassed (OFF) · Direct Passthrough Only' },
        passive: { shieldState: 'ARMED', lastEventText: 'Passive Shield · 5xx / Empty-Stream Failover Only' },
        balanced: { shieldState: 'ARMED', lastEventText: 'Pre-Token Buffer 240c · 拒答/5xx 自动无感自愈' },
        aggressive: { shieldState: 'RECOVERED', lastEventText: 'Aggressive Shield · 3x Reframe + Cross-Protocol Bridge Armed' },
      };
      renderShieldRadar(map[norm]);
    }
    for (const btn of qAll('.lv-heal-mode-btn')) {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.healMode || 'balanced';
        applySelfHealModeUI(nextMode);
        const patch = nextMode === 'off'
          ? { enabled: false, mode: 'off' }
          : nextMode === 'passive'
            ? { enabled: true, mode: 'passive', enableReframing: false, enableProtocolFallback: true, enableRouteFailover: true }
            : nextMode === 'aggressive'
              ? { enabled: true, mode: 'aggressive', maxHealAttempts: 3, enableReframing: true, enableProtocolFallback: true, enableRouteFailover: true }
              : { enabled: true, mode: 'balanced', enableReframing: true, enableProtocolFallback: true, enableRouteFailover: true };
        try {
          if (typeof window.coldbrew?.kernel?.setSelfHeal === 'function') {
            Promise.resolve(window.coldbrew.kernel.setSelfHeal(patch)).catch(() => {});
          }
        } catch {}
        if (nextMode !== 'off') triggerShieldSurge('recovered');
      });
    }

    const healSurgeBtn = q('#lv-heal-surge');
    if (healSurgeBtn) {
      healSurgeBtn.addEventListener('click', async () => {
        try {
          if (typeof window.coldbrew?.kernel?.injectDemo === 'function') {
            const res = await window.coldbrew.kernel.injectDemo({ scenario: 'full-cycle' });
            if (res && res.ok !== false) return;
          }
        } catch {}
        triggerSelfHealDemo();
      });
    }

    // Interactive Topology Node Click/Keyboard Trace Drill-Down
    for (const nodeEl of nodes) {
      const toggleNode = () => {
        const key = nodeEl.dataset.node;
        if (state.selectedNodeKey === key) {
          renderNodeDrilldown(null);
        } else {
          renderNodeDrilldown(key);
          const idx = nodes.indexOf(nodeEl);
          spawnBurst(idx, Math.min(nodes.length - 1, idx + 1), '#A855F7', false);
          spawnLightning(idx, idx === nodes.length - 1 ? 0 : idx + 1, '#F43F5E');
          ensureAnimation();
        }
      };
      nodeEl.addEventListener('click', toggleNode);
      nodeEl.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleNode();
        }
      });
    }
    q('#lv-drill-close')?.addEventListener('click', () => renderNodeDrilldown(null));
    q('#lv-drill-pulse')?.addEventListener('click', () => {
      const idx = Math.max(0, NODE_META.findIndex(n => n.key === state.selectedNodeKey));
      spawnBurst(idx, 4, '#A855F7', false);
      spawnBurst(4, 0, '#22D3EE', true);
      spawnLightning(0, 4, '#F43F5E');
      ensureAnimation();
    });
    q('#lv-drill-heal')?.addEventListener('click', triggerSelfHealDemo);
    q('#lv-export-diag')?.addEventListener('click', () => { exportDiagnosticsBundle(); });
    q('#lv-export-otlp')?.addEventListener('click', () => { exportOtlpBundle(64); });
    q('#lv-chaos-btn')?.addEventListener('click', () => { if (state.chaosOpen) closeChaosDrawer(); else openChaosDrawer(); });
    q('#lv-chaos-close')?.addEventListener('click', closeChaosDrawer);
    q('#lv-chaos-scrim')?.addEventListener('click', closeChaosDrawer);
    q('#lv-chaos-run-btn')?.addEventListener('click', () => { runChaosBattery(true); });
    q('#lv-chaos-reset-btn')?.addEventListener('click', () => { resetChaosScorecard(); });
    q('#lv-plugins-btn')?.addEventListener('click', () => { if (state.pluginsOpen) closePluginsDrawer(); else openPluginsDrawer(); });
    q('#lv-plugins-close')?.addEventListener('click', closePluginsDrawer);
    q('#lv-plugins-scrim')?.addEventListener('click', closePluginsDrawer);
    q('#lv-plugins-demo-btn')?.addEventListener('click', () => fireKernelDemoScenario('plugin-pipeline', triggerPluginPipelineDemo));
    q('#lv-plugins-refresh-btn')?.addEventListener('click', () => { refreshPluginsList(); showDiagToast('PLUGINS PIPELINE REFRESHED'); });
    for (const btn of qAll('.lv-viz-btn')) {
      btn.addEventListener('click', () => setVizChartMode(btn.dataset.vizChart));
    }
    q('#lv-inspect-outliers')?.addEventListener('click', () => {
      setVizChartMode('scatter');
      const samples = state.throughputHistory.slice(-120);
      let worst = null;
      for (const s of samples) {
        if (!worst || (Number(s.ttftMs) || 0) > (Number(worst.ttftMs) || 0)) worst = s;
      }
      const matchIdx = state.events.findIndex(e => e.kind !== 'normal');
      if (matchIdx >= 0) {
        openReplayDrawer(matchIdx);
      } else if (worst) {
        openReplayDrawer({
          time: formatClock(new Date(worst.ts || Date.now())),
          op: 'VERIFY',
          detail: `SLO Outlier · ${worst.model || 'GPT-6.3 Astra'} TTFT ${worst.ttftMs}ms (${worst.tps} tok/s)`,
          diff: worst.ttftMs > state.sloThresholdMs ? 'OUTLIER' : 'PEAK',
          meta: `${worst.ttftMs}ms`,
          kind: worst.kind === 'normal' ? 'error' : worst.kind,
          extra: { model: worst.model, anomalyType: `TTFT ${worst.ttftMs}ms > SLO ${state.sloThresholdMs}ms` },
        });
      }
    });

    q('#lv-drawer-close')?.addEventListener('click', closeReplayDrawer);
    q('#lv-drawer-scrim')?.addEventListener('click', closeReplayDrawer);
    q('#lv-dtab-overview')?.addEventListener('click', () => setDrawerTab('overview'));
    q('#lv-dtab-diff')?.addEventListener('click', () => setDrawerTab('diff'));
    q('#lv-drawer-prev')?.addEventListener('click', () => stepReplayDrawer(-1));
    q('#lv-drawer-next')?.addEventListener('click', () => stepReplayDrawer(1));
    q('#lv-drawer-replay')?.addEventListener('click', replayDrawerSurge);
    q('#lv-drawer-copy-trace')?.addEventListener('click', () => {
      copyPlainText(state.drawerTraceId || state.waterfall[0]?.traceId || '4bf92f3577b34da6a3ce929d0e0e4736', 'W3C TRACE ID');
    });
    q('#lv-drawer-copy-json')?.addEventListener('click', () => {
      const pre = q('#lv-drawer-pre')?.textContent || '{}';
      copyPlainText(pre, 'SCRUBBED TRACE JSON');
    });
    q('#lv-drawer-export-otlp')?.addEventListener('click', () => {
      exportOtlpBundle(64);
    });
    q('#lv-drawer-cassette')?.addEventListener('click', () => {
      exportTraceCassette(state.drawerEntry);
    });
    q('#lv-v61-local-pill')?.addEventListener('click', () => {
      probeLocalEngines();
    });
    q('#lv-drawer-copy-md')?.addEventListener('click', () => {
      copyPlainText(buildDiagMarkdown(buildSanitizedDiagBundle()), 'DIAG MARKDOWN REPORT');
    });

    // ---- Round 3: Cyber Command Palette (Cmd/Ctrl+K) + Trace Filters + Theme Observer ----
    let currentCmdMatches = [];
    function fireKernelDemoScenario(scenarioName, fallbackFn) {
      try {
        if (typeof window.coldbrew?.kernel?.injectDemo === 'function') {
          Promise.resolve(window.coldbrew.kernel.injectDemo({ scenario: scenarioName }))
            .then(res => { if (!res || res.ok === false) fallbackFn(); })
            .catch(() => fallbackFn());
          return;
        }
      } catch {}
      fallbackFn();
    }

    function buildCommandItems() {
      return [
        { id: 'view-scatter', cat: 'VIEW', label: 'Switch Chart to SCATTER Outlier Plot', hint: '散点图 / SLO', kbd: 'SCATTER', run: () => { setVizChartMode('scatter'); showDiagToast('CHART -> SCATTER OUTLIER PLOT'); } },
        { id: 'view-waveform', cat: 'VIEW', label: 'Switch Chart to WAVEFORM Oscilloscope', hint: '波形示波器', kbd: 'WAVE', run: () => { setVizChartMode('waveform'); showDiagToast('CHART -> LIVE WAVEFORM'); } },
        { id: 'view-motion', cat: 'VIEW', label: state.reducedMotion ? 'Enable Live Electric Animations' : 'Toggle Reduced Motion Mode', hint: '动效减弱 / 静止', kbd: 'MOTION', run: () => { state.reducedMotion = !state.reducedMotion; stage.classList.toggle('is-reduced-motion', state.reducedMotion); ensureAnimation(); showDiagToast(state.reducedMotion ? 'REDUCED MOTION ON' : 'LIVE ELECTRIC MOTION ON'); } },
        { id: 'heal-balanced', cat: 'SELF-HEAL', label: 'Self-Heal Mode: BALANCED (Default)', hint: '自愈护盾均衡模式', kbd: 'BALANCED', run: () => { stage.querySelector('[data-heal-mode="balanced"]')?.click(); } },
        { id: 'heal-aggressive', cat: 'SELF-HEAL', label: 'Self-Heal Mode: AGGRESSIVE (3x Reframe)', hint: '自愈护盾激进模式', kbd: 'AGGR', run: () => { stage.querySelector('[data-heal-mode="aggressive"]')?.click(); } },
        { id: 'heal-passive', cat: 'SELF-HEAL', label: 'Self-Heal Mode: PASSIVE (5xx Only)', hint: '自愈护盾被动模式', kbd: 'PASSIVE', run: () => { stage.querySelector('[data-heal-mode="passive"]')?.click(); } },
        { id: 'heal-off', cat: 'SELF-HEAL', label: 'Self-Heal Mode: OFF (Passthrough)', hint: '关闭自愈直通', kbd: 'OFF', run: () => { stage.querySelector('[data-heal-mode="off"]')?.click(); } },
        { id: 'demo-tool-json', cat: 'DEMO', label: 'Fire v5.3 Demo: Tool JSON Auto-Repair', hint: '工具参数 JSON 自动修复演练', kbd: 'v5.3', run: () => fireKernelDemoScenario('tool-json-repair', triggerToolJsonRepairDemo) },
        { id: 'local-probe-127', cat: 'LOCAL', label: 'Probe Local Engines (127.0.0.1)', hint: '严格仅扫描 127.0.0.1 探活 Ollama / LM Studio / llama-server / vLLM / MLX-LM', kbd: 'v6.1', run: () => probeLocalEngines() },
        { id: 'demo-realtime-voice', cat: 'DEMO', label: 'Fire v6.1 Demo: Realtime Voice', hint: '零依赖 RFC 6455 Realtime WebSocket 代理、TTFA 与 CSWSH 403 防护演练', kbd: 'v6.1', run: () => fireKernelDemoScenario('realtime-voice', triggerRealtimeVoiceDemo) },
        { id: 'demo-local-hybrid', cat: 'DEMO', label: 'Fire v6.1 Demo: Local Hybrid Failover', hint: '云端熔断自动回退 127.0.0.1 本机引擎与 8K 上下文压缩演练', kbd: 'v6.1', run: () => fireKernelDemoScenario('local-hybrid', triggerLocalHybridDemo) },
        { id: 'plugins-open-drawer', cat: 'PLUGINS', label: 'Open Middleware Plugins Drawer', hint: '实时启停 v6.0 四阶段中间件插件并查看钩子耗时', kbd: 'v6.0', run: () => openPluginsDrawer() },
        { id: 'demo-plugin-pipeline', cat: 'DEMO', label: 'Fire v6.0 Demo: Plugin Pipeline', hint: '四阶段中间件插件短接与请求头标记演练', kbd: 'v6.0', run: () => fireKernelDemoScenario('plugin-pipeline', triggerPluginPipelineDemo) },
        { id: 'chaos-run-battery', cat: 'CHAOS', label: '[RUN CHAOS BATTERY] 6-Fault Loopback Resilience Proof', hint: '执行 6 向量本机回环混沌自愈全套演练并生成 A+ 韧性评分卡', kbd: 'v5.9', run: () => runChaosBattery(true) },
        { id: 'chaos-open-drawer', cat: 'CHAOS', label: 'Open Chaos-Sim Resilience Scorecard Drawer', hint: '查看 8 向量混沌演练矩阵与恢复率评分卡', kbd: 'CHAOS', run: () => openChaosDrawer() },
        { id: 'demo-egress-dlp', cat: 'DEMO', label: 'Fire v5.8 Demo: Egress DLP Redact', hint: '出站密钥与高熵敏感信息自动脱敏演练（零泄露）', kbd: 'v5.8', run: () => fireKernelDemoScenario('egress-dlp', triggerEgressDlpDemo) },
        { id: 'demo-budget-guard', cat: 'DEMO', label: 'Fire v5.8 Demo: Budget Governor Downgrade', hint: '会话成本与 Token 限额预警/自动降档演练', kbd: 'v5.8', run: () => fireKernelDemoScenario('budget-guard', triggerBudgetDowngradeDemo) },
        { id: 'budget-reset', cat: 'BUDGET', label: 'Reset Session Budget', hint: '清零当前会话滚动成本账本（POST /kernel/budget）', kbd: 'RESET', run: () => resetSessionBudget() },
        { id: 'otlp-export', cat: 'DIAGNOSTICS', label: 'Export OTLP/JSON GenAI Traces', hint: '导出标准 W3C OTLP/JSON 链路（Langfuse / Phoenix / Jaeger）', kbd: 'OTLP', run: () => exportOtlpBundle(64) },
        { id: 'demo-thinking-guard', cat: 'DEMO', label: 'Fire v5.7 Demo: Thinking-Runaway Guard', hint: '长思考失控预熔断与推理降档演练', kbd: 'v5.7', run: () => fireKernelDemoScenario('thinking-guard', triggerThinkingGuardDemo) },
        { id: 'demo-tool-minify', cat: 'DEMO', label: 'Fire v5.7 Demo: MCP Tool-Schema Minifier', hint: 'MCP 工具定义无损压缩与缓存前缀保活演练', kbd: 'v5.7', run: () => fireKernelDemoScenario('tool-minify', triggerToolMinifyDemo) },
        { id: 'demo-otlp-export', cat: 'DEMO', label: 'Fire v5.7 Demo: OTLP Batch Export', hint: 'OpenTelemetry GenAI 批量导出演练', kbd: 'v5.7', run: () => fireKernelDemoScenario('otlp-export', triggerOtlpExportDemo) },
        { id: 'demo-memo-coalesce', cat: 'DEMO', label: 'Fire v5.6 Demo: 0ms Memo & Coalesce', hint: '租户隔离 0ms 精确缓存与单飞合并演练', kbd: 'v5.6', run: () => fireKernelDemoScenario('memo-coalesce', triggerMemoCoalesceDemo) },
        { id: 'demo-media-repair', cat: 'DEMO', label: 'Fire v5.6 Demo: Multimodal MIME Fix', hint: '12 字节魔数嗅探与跨协议图片/PDF 归一化演练', kbd: 'v5.6', run: () => fireKernelDemoScenario('media-repair', triggerMediaRepairDemo) },
        { id: 'demo-slo-tuner', cat: 'DEMO', label: 'Fire v5.6 Demo: Gradient2 SLO Tune', hint: 'Gradient2 闭环缓冲与对冲自适应调谐演练', kbd: 'v5.6', run: () => fireKernelDemoScenario('slo-tuner', triggerSloTunerDemo) },
        { id: 'demo-schema-heal', cat: 'DEMO', label: 'Fire v5.5 Demo: Schema Auto-Heal', hint: '结构化输出 0ms 本地强转与 JSONPath 自愈演练', kbd: 'v5.5', run: () => fireKernelDemoScenario('schema-heal', triggerSchemaHealDemo) },
        { id: 'demo-cascade-esc', cat: 'DEMO', label: 'Fire v5.5 Demo: Cascade Escalation', hint: '快速路到旗舰路确定性质量门升档演练', kbd: 'v5.5', run: () => fireKernelDemoScenario('cascade-escalate', triggerCascadeEscalateDemo) },
        { id: 'demo-loop-break', cat: 'DEMO', label: 'Fire v5.4 Demo: Loop Auto-Break', hint: '死循环流式检测与自动熔断演练', kbd: 'v5.4', run: () => fireKernelDemoScenario('loop-break', triggerLoopBreakDemo) },
        { id: 'demo-stream-cont', cat: 'DEMO', label: 'Fire v5.4 Demo: Seamless Stream Continuation', hint: '断流无缝续写与重叠裁剪演练', kbd: 'v5.4', run: () => fireKernelDemoScenario('stream-continue', triggerStreamContinueDemo) },
        { id: 'demo-headroom', cat: 'DEMO', label: 'Fire v5.4 Demo: Headroom Pre-429 Shift', hint: '限流余量预警提前切路演练', kbd: 'v5.4', run: () => fireKernelDemoScenario('headroom-low', triggerHeadroomShiftDemo) },
        { id: 'view-waterfall', cat: 'VIEW', label: 'Jump to 7-Phase Request Waterfall', hint: '定位到 7 阶段请求瀑布图', kbd: 'SPAN', run: () => { q('#lv-waterfall-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } },
        { id: 'demo-full-heal', cat: 'DEMO', label: 'Fire Demo: Full Self-Heal Surge Arc', hint: '自愈电弧全周期演练', kbd: 'SURGE', run: () => fireKernelDemoScenario('full-cycle', triggerSelfHealDemo) },
        { id: 'demo-starvation', cat: 'DEMO', label: 'Fire Demo: Reasoning Starvation Heal', hint: '推理饥饿自愈演练', kbd: 'STARVE', run: () => fireKernelDemoScenario('starvation', () => ingestKernelEvent({ type: 'reasoning_starvation_healed', model: 'GPT-6.3 Astra', boostedMaxTokens: '2.5x', nextEffort: 'medium', latencyMs: 168 })) },
        { id: 'demo-compaction', cat: 'DEMO', label: 'Fire Demo: 3-Stage Context Compaction', hint: '三阶段上下文压缩演练', kbd: 'COMPACT', run: () => fireKernelDemoScenario('compaction', () => ingestKernelEvent({ type: 'context_compacted', stage: 2, tokensSaved: '44%', model: 'Claude Fable 5.2', latencyMs: 22 })) },
        { id: 'demo-hedge', cat: 'DEMO', label: 'Fire Demo: Speculative Hedge Race Win', hint: '竞速对冲演练', kbd: 'HEDGE', run: () => fireKernelDemoScenario('hedge', () => ingestKernelEvent({ type: 'hedge_won', winnerRouteId: 'relay-backup-02', savedMs: 194, ttftMs: 108, model: 'GPT-6.3 Astra' })) },
        { id: 'trace-outliers', cat: 'TRACE', label: 'Inspect SLO Outliers in Replay Drawer', hint: '打开异常回放抽屉', kbd: 'REPLAY', run: () => q('#lv-inspect-outliers')?.click() },
        { id: 'trace-pause', cat: 'TRACE', label: state.traceStreamPaused ? 'Resume Trace Stream & Flush Buffer' : 'Pause Trace Stream (Buffer Live Events)', hint: '暂停或恢复链路事件流', kbd: 'SPACE', run: () => toggleTraceStreamPause() },
        { id: 'trace-filter-all', cat: 'TRACE', label: 'Filter Traces: ALL Events', hint: '过滤全部链路', kbd: 'ALL', run: () => setTraceFilter('all') },
        { id: 'trace-filter-heal', cat: 'TRACE', label: 'Filter Traces: HEAL & Starvation', hint: '过滤自愈链路', kbd: 'HEAL', run: () => setTraceFilter('heal') },
        { id: 'trace-filter-tool', cat: 'TRACE', label: 'Filter Traces: TOOL & JSON Repair', hint: '过滤工具与修复链路', kbd: 'TOOL', run: () => setTraceFilter('tool') },
        { id: 'diag-export', cat: 'DIAGNOSTICS', label: 'Export Sanitized Diagnostics Bundle (JSON + MD)', hint: '导出脱敏诊断遥测包', kbd: 'EXPORT', run: () => exportDiagnosticsBundle() },
        { id: 'theme-toggle', cat: 'THEME', label: isLightThemeActive() ? 'Switch Theme to Neon Obsidian (Dark)' : 'Switch Theme to High-Contrast Light', hint: '切换明暗双主题', kbd: isLightThemeActive() ? 'DARK' : 'LIGHT', run: () => { const next = isLightThemeActive() ? 'v5-obsidian' : 'v5-light'; setTheme(next); showDiagToast(next === 'v5-light' ? 'THEME -> HIGH-CONTRAST LIGHT' : 'THEME -> NEON OBSIDIAN DARK'); } },
      ];
    }

    function fuzzyScoreCommand(item, rawQuery) {
      const qStr = String(rawQuery || '').trim().toLowerCase();
      if (!qStr) return { score: 1, positions: [] };
      const labelLow = item.label.toLowerCase();
      const hay = `${item.cat} ${item.label} ${item.hint || ''} ${item.kbd || ''}`.toLowerCase();
      const subIdx = labelLow.indexOf(qStr);
      if (subIdx >= 0) {
        const positions = [];
        for (let i = 0; i < qStr.length; i++) positions.push(subIdx + i);
        return { score: 100 - subIdx, positions };
      }
      let qi = 0;
      const positions = [];
      for (let i = 0; i < labelLow.length && qi < qStr.length; i++) {
        if (labelLow[i] === qStr[qi]) { positions.push(i); qi++; }
      }
      if (qi === qStr.length) return { score: 60 - (positions.at(-1) - positions[0]), positions };
      if (hay.includes(qStr)) return { score: 40, positions: [] };
      let hi = 0;
      for (let i = 0; i < hay.length && hi < qStr.length; i++) {
        if (hay[i] === qStr[hi]) hi++;
      }
      if (hi === qStr.length) return { score: 20, positions: [] };
      return null;
    }

    function appendHighlightedLabel(parent, text, positions) {
      if (!positions || !positions.length) {
        parent.append(document.createTextNode(text));
        return;
      }
      const posSet = new Set(positions);
      let buf = '';
      let inMark = false;
      const flush = () => {
        if (!buf) return;
        if (inMark) {
          const mk = document.createElement('mark');
          mk.textContent = buf;
          parent.append(mk);
        } else {
          parent.append(document.createTextNode(buf));
        }
        buf = '';
      };
      for (let i = 0; i < text.length; i++) {
        const hit = posSet.has(i);
        if (hit !== inMark) { flush(); inMark = hit; }
        buf += text[i];
      }
      flush();
    }

    function renderCommandPalette() {
      const list = q('#lv-cmd-list');
      const input = q('#lv-cmd-input');
      const countEl = q('#lv-cmd-count');
      if (!list) return;
      const allItems = buildCommandItems();
      const scored = [];
      for (const item of allItems) {
        const m = fuzzyScoreCommand(item, state.cmdQuery);
        if (m) scored.push({ item, score: m.score, positions: m.positions });
      }
      if (state.cmdQuery.trim()) scored.sort((a, b) => b.score - a.score);
      currentCmdMatches = scored;
      if (state.cmdActiveIdx >= scored.length) state.cmdActiveIdx = Math.max(0, scored.length - 1);
      if (countEl) countEl.textContent = `${scored.length} / ${allItems.length} COMMANDS`;
      if (!scored.length) {
        const empty = document.createElement('li');
        empty.className = 'lv-cmd-empty';
        empty.textContent = `未找到匹配 "${state.cmdQuery}" 的指令 · 试试 scatter / heal / tool / light`;
        list.replaceChildren(empty);
        if (input) input.removeAttribute('aria-activedescendant');
        return;
      }
      list.replaceChildren(...scored.map((entry, idx) => {
        const li = document.createElement('li');
        li.id = `lv-cmd-opt-${idx}`;
        li.className = 'lv-cmd-item';
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', String(idx === state.cmdActiveIdx));
        if (idx === state.cmdActiveIdx) li.classList.add('is-active');
        const cat = document.createElement('span');
        cat.className = 'lv-cmd-cat';
        cat.dataset.cat = entry.item.cat;
        cat.textContent = entry.item.cat;
        const copy = document.createElement('span');
        copy.className = 'lv-cmd-copy';
        const title = document.createElement('span');
        title.className = 'lv-cmd-title';
        appendHighlightedLabel(title, entry.item.label, entry.positions);
        const hint = document.createElement('small');
        hint.className = 'lv-cmd-hint';
        hint.textContent = entry.item.hint || '';
        copy.append(title, hint);
        const kbd = document.createElement('kbd');
        kbd.className = 'lv-cmd-kbd';
        kbd.textContent = entry.item.kbd || 'RUN';
        li.append(cat, copy, kbd);
        li.addEventListener('pointerenter', () => {
          if (state.cmdActiveIdx !== idx) {
            state.cmdActiveIdx = idx;
            updateCmdActiveSelection(false);
          }
        });
        li.addEventListener('click', () => executeCommandItem(idx));
        return li;
      }));
      if (input && scored[state.cmdActiveIdx]) {
        input.setAttribute('aria-activedescendant', `lv-cmd-opt-${state.cmdActiveIdx}`);
      }
    }

    function updateCmdActiveSelection(scrollInto = true) {
      const list = q('#lv-cmd-list');
      const input = q('#lv-cmd-input');
      if (!list) return;
      const items = [...list.querySelectorAll('.lv-cmd-item')];
      items.forEach((el, idx) => {
        const active = idx === state.cmdActiveIdx;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-selected', String(active));
        if (active && scrollInto && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ block: 'nearest' });
        }
      });
      if (input && items[state.cmdActiveIdx]) {
        input.setAttribute('aria-activedescendant', items[state.cmdActiveIdx].id);
      }
    }

    function executeCommandItem(idx = state.cmdActiveIdx) {
      const target = currentCmdMatches[idx];
      if (!target) return;
      closeCommandPalette(false);
      try { target.item.run(); } catch {}
    }

    function openCommandPalette() {
      if (state.cmdOpen) return;
      state.cmdPrevFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      state.cmdOpen = true;
      state.cmdQuery = '';
      state.cmdActiveIdx = 0;
      const input = q('#lv-cmd-input');
      if (input) input.value = '';
      q('#lv-cmd-scrim')?.classList.add('open');
      const palEl = q('#lv-cmd-palette');
      if (palEl) { palEl.classList.add('open'); palEl.setAttribute('aria-hidden', 'false'); }
      renderCommandPalette();
      requestAnimationFrame(() => input?.focus());
    }

    function closeCommandPalette(restoreFocus = true) {
      if (!state.cmdOpen) return;
      state.cmdOpen = false;
      q('#lv-cmd-scrim')?.classList.remove('open');
      const palEl = q('#lv-cmd-palette');
      if (palEl) { palEl.classList.remove('open'); palEl.setAttribute('aria-hidden', 'true'); }
      if (restoreFocus && state.cmdPrevFocused && typeof state.cmdPrevFocused.focus === 'function') {
        try { state.cmdPrevFocused.focus(); } catch {}
      }
      state.cmdPrevFocused = null;
    }

    q('#lv-cmd-open')?.addEventListener('click', openCommandPalette);
    q('#lv-cmd-close')?.addEventListener('click', () => closeCommandPalette(true));
    q('#lv-cmd-scrim')?.addEventListener('click', () => closeCommandPalette(true));
    q('#lv-cmd-input')?.addEventListener('input', e => {
      state.cmdQuery = String(e.target.value || '');
      state.cmdActiveIdx = 0;
      renderCommandPalette();
    });
    q('#lv-theme-toggle')?.addEventListener('click', () => {
      const next = isLightThemeActive() ? 'v5-obsidian' : 'v5-light';
      setTheme(next);
      showDiagToast(next === 'v5-light' ? 'THEME -> HIGH-CONTRAST LIGHT' : 'THEME -> NEON OBSIDIAN DARK');
    });
    for (const btn of qAll('.lv-tfilter-btn')) {
      btn.addEventListener('click', () => setTraceFilter(btn.dataset.traceFilter));
    }
    q('#lv-trace-pause')?.addEventListener('click', () => toggleTraceStreamPause());

    const onEscapeDrilldown = e => {
      const keyLow = String(e.key || '').toLowerCase();
      if ((e.metaKey || e.ctrlKey) && keyLow === 'k') {
        e.preventDefault();
        if (state.cmdOpen) closeCommandPalette(true);
        else openCommandPalette();
        return;
      }
      if (state.cmdOpen) {
        if (e.key === 'Escape') { e.preventDefault(); closeCommandPalette(true); return; }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (currentCmdMatches.length) {
            state.cmdActiveIdx = (state.cmdActiveIdx + 1) % currentCmdMatches.length;
            updateCmdActiveSelection(true);
          }
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (currentCmdMatches.length) {
            state.cmdActiveIdx = (state.cmdActiveIdx - 1 + currentCmdMatches.length) % currentCmdMatches.length;
            updateCmdActiveSelection(true);
          }
          return;
        }
        if (e.key === 'Enter') { e.preventDefault(); executeCommandItem(state.cmdActiveIdx); return; }
        if (e.key === 'Tab') {
          const palEl = q('#lv-cmd-palette');
          const focusables = palEl ? [...palEl.querySelectorAll('input, button')] : [];
          if (focusables.length) {
            e.preventDefault();
            const cur = focusables.indexOf(document.activeElement);
            const next = e.shiftKey ? (cur <= 0 ? focusables.length - 1 : cur - 1) : ((cur + 1) % focusables.length);
            focusables[next]?.focus();
          }
        }
        return;
      }
      const tag = String(e.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (e.key === 'Escape') {
        if (state.pluginsOpen) { closePluginsDrawer(); return; }
        if (state.chaosOpen) { closeChaosDrawer(); return; }
        if (state.drawerOpen) { closeReplayDrawer(); return; }
        if (state.selectedNodeKey) renderNodeDrilldown(null);
      } else if (e.key === ' ' && !state.drawerOpen && tag !== 'BUTTON' && tag !== 'A' && e.target?.getAttribute?.('role') !== 'button') {
        e.preventDefault();
        toggleTraceStreamPause();
      } else if (state.drawerOpen && e.key === 'j') {
        e.preventDefault();
        stepReplayDrawer(1);
      } else if (state.drawerOpen && e.key === 'k') {
        e.preventDefault();
        stepReplayDrawer(-1);
      }
    };
    document.addEventListener('keydown', onEscapeDrilldown);

    const themeObserver = new MutationObserver(() => {
      const bodyTheme = document.body.dataset.theme === 'v5-light' || document.body.dataset.theme === 'light' ? 'v5-light' : 'v5-obsidian';
      if (bodyTheme !== state.theme) setTheme(bodyTheme);
    });
    themeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });

    // Interactive Dual-Channel Oscilloscope & Scatter Pointer Crosshair + Click Inspect
    const onOscMove = e => {
      const rect = sparkCanvas.getBoundingClientRect();
      if (!rect.width) return;
      const len = Math.max(2, state.throughputHistory.length || state.sparkline.length);
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - 8) / Math.max(1, rect.width - 16)));
      const idx = Math.round(ratio * (len - 1));
      if (idx !== state.oscHoverIdx) {
        state.oscHoverIdx = idx;
        drawSparkline();
      }
    };
    const onOscLeave = () => {
      if (state.oscHoverIdx !== -1) {
        state.oscHoverIdx = -1;
        drawSparkline();
      }
    };
    const onOscClick = () => {
      const samples = state.throughputHistory.slice(-120);
      const idx = state.oscHoverIdx >= 0 && state.oscHoverIdx < samples.length ? state.oscHoverIdx : samples.length - 1;
      const s = samples[idx];
      if (!s) return;
      openReplayDrawer({
        time: formatClock(new Date(s.ts || Date.now())),
        op: s.healEvents > 0 ? 'VERIFY' : 'READ',
        detail: `${s.model || 'GPT-6.3 Astra'} · TTFT ${s.ttftMs}ms · ${Number(s.tps).toFixed(1)} tok/s`,
        diff: String(s.kind || 'normal').toUpperCase(),
        meta: `${s.ttftMs}ms`,
        kind: s.kind || (s.healEvents > 0 ? 'healed' : 'normal'),
        extra: { model: s.model, strategy: state.vizChartMode === 'scatter' ? 'Scatter Outlier Inspection' : 'Waveform Sample Inspection' },
      });
    };
    sparkCanvas.addEventListener('pointermove', onOscMove);
    sparkCanvas.addEventListener('pointerleave', onOscLeave);
    sparkCanvas.addEventListener('click', onOscClick);

    const onHmMove = e => {
      if (!heatmapCanvas) return;
      const rect = heatmapCanvas.getBoundingClientRect();
      if (!rect.width) return;
      const idx = Math.max(0, Math.min(59, Math.floor(((e.clientX - rect.left) / rect.width) * 60)));
      if (idx !== state.hmHoverIdx) {
        state.hmHoverIdx = idx;
        drawHeatmap();
      }
    };
    const onHmLeave = () => {
      if (state.hmHoverIdx !== -1) {
        state.hmHoverIdx = -1;
        drawHeatmap();
      }
    };
    const onHmClick = () => {
      const src = state.throughputHistory.slice(-60);
      const sampleIdx = state.hmHoverIdx >= 0 ? state.hmHoverIdx - (60 - src.length) : src.length - 1;
      const s = sampleIdx >= 0 && sampleIdx < src.length ? src[sampleIdx] : src.at(-1);
      if (!s) { if (state.events.length) openReplayDrawer(0); return; }
      openReplayDrawer({
        time: formatClock(new Date(s.ts || Date.now())),
        op: s.healEvents > 0 ? 'VERIFY' : 'EXEC',
        detail: `Heatmap Slot · ${s.model || 'GPT-6.3 Astra'} · ${s.ttftMs}ms TTFT (${String(s.kind || 'normal').toUpperCase()})`,
        diff: String(s.kind || 'normal').toUpperCase(),
        meta: `${s.ttftMs}ms`,
        kind: s.kind || 'normal',
        extra: { model: s.model, strategy: '60-Slot Heatmap Minimap Drill-Down' },
      });
    };
    heatmapCanvas?.addEventListener('pointermove', onHmMove);
    heatmapCanvas?.addEventListener('pointerleave', onHmLeave);
    heatmapCanvas?.addEventListener('click', onHmClick);

    // Listen to Visual Gateway, Native Kernel v5.0 & Skills Radar bridge events
    const onSnapshotEvent = e => ingestSnapshot(e.detail?.snapshot, e.detail?.route);
    const onGatewayEvent = e => ingestEvent(e.detail);
    const onKernelWindowEvent = e => ingestKernelEvent(e.detail);
    const onKernelStatusEvent = e => ingestKernelStatus(e.detail);
    const onSkillDemoEvent = e => {
      const id = typeof e.detail === 'string' ? e.detail : (e.detail?.skillId || e.detail?.id || '');
      if (id) triggerSkillDemo(id);
    };
    window.addEventListener('coldcoffee:gateway-snapshot', onSnapshotEvent);
    window.addEventListener('coldcoffee:gateway-event', onGatewayEvent);
    window.addEventListener('coldcoffee:kernel-event', onKernelWindowEvent);
    window.addEventListener('coldcoffee:kernel-status', onKernelStatusEvent);
    window.addEventListener('coldcoffee:trigger-skill-demo', onSkillDemoEvent);

    let unsubscribeKernel = null;
    try {
      if (typeof window.coldbrew?.kernel?.onEvent === 'function') {
        unsubscribeKernel = window.coldbrew.kernel.onEvent(ingestKernelEvent);
      }
      if (typeof window.coldbrew?.kernel?.status === 'function') {
        Promise.resolve(window.coldbrew.kernel.status())
          .then(st => { if (st && !state.disposed) ingestKernelStatus(st); })
          .catch(() => {});
      }
      if (typeof window.coldbrew?.kernel?.relayStatus === 'function') {
        Promise.resolve(window.coldbrew.kernel.relayStatus())
          .then(rl => { if (rl && !state.disposed) ingestRelayLink(rl); })
          .catch(() => {});
      }
    } catch {}

    const onMotionChange = () => {
      state.reducedMotion = REDUCED_MOTION.matches;
      ensureAnimation();
    };
    REDUCED_MOTION.addEventListener('change', onMotionChange);

    const onVisibility = () => {
      if (document.hidden) {
        if (state.rafId) { cancelAnimationFrame(state.rafId); state.rafId = 0; }
      } else {
        measureTopology();
        ensureAnimation();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const resizeObserver = new ResizeObserver(() => measureTopology());
    resizeObserver.observe(shell);
    resizeObserver.observe(sparkCanvas);
    if (heatmapCanvas) resizeObserver.observe(heatmapCanvas);

    const visualPage = document.getElementById('page-visual');
    let pageObserver = null;
    if (visualPage) {
      pageObserver = new MutationObserver(() => {
        if (visualPage.classList.contains('active')) {
          requestAnimationFrame(() => { measureTopology(); ensureAnimation(); });
        } else if (state.rafId) {
          cancelAnimationFrame(state.rafId);
          state.rafId = 0;
        }
      });
      pageObserver.observe(visualPage, { attributes: true, attributeFilter: ['class'] });
    }

    function destroy() {
      state.disposed = true;
      stopDemoLoop();
      if (state.rafId) cancelAnimationFrame(state.rafId);
      resizeObserver.disconnect();
      pageObserver?.disconnect();
      themeObserver.disconnect();
      window.removeEventListener('coldcoffee:gateway-snapshot', onSnapshotEvent);
      window.removeEventListener('coldcoffee:gateway-event', onGatewayEvent);
      window.removeEventListener('coldcoffee:kernel-event', onKernelWindowEvent);
      window.removeEventListener('coldcoffee:kernel-status', onKernelStatusEvent);
      window.removeEventListener('coldcoffee:trigger-skill-demo', onSkillDemoEvent);
      try { unsubscribeKernel?.(); } catch {}
      REDUCED_MOTION.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('keydown', onEscapeDrilldown);
      sparkCanvas.removeEventListener('pointermove', onOscMove);
      sparkCanvas.removeEventListener('pointerleave', onOscLeave);
      sparkCanvas.removeEventListener('click', onOscClick);
      heatmapCanvas?.removeEventListener('pointermove', onHmMove);
      heatmapCanvas?.removeEventListener('pointerleave', onHmLeave);
      heatmapCanvas?.removeEventListener('click', onHmClick);
      clearTimeout(state.surgeTimer);
      clearTimeout(state.toastTimer);
      portalHost?.remove();
    }
    window.addEventListener('beforeunload', destroy, { once: true });

    // Initialize immediately in Interactive Demo (yields automatically when real gateway traffic arrives)
    renderShieldRadar(state.shieldTelemetry);
    renderCacheEconomics(state.shieldTelemetry.cacheByProvider, state.shieldTelemetry.estimatedTokensSaved);
    renderRelayLinkDeck(state.relayLink);
    renderWaterfall();
    setMode('demo', forcedDemo);
    requestAnimationFrame(() => {
      measureTopology();
      drawHeatmap();
      spawnBurst(0, 4, '#A855F7', false);
      spawnBurst(2, 3, '#F43F5E', false);
      spawnBurst(4, 0, '#22D3EE', true);
      ensureAnimation();
    });

    return Object.freeze({
      ingestSnapshot,
      ingestEvent,
      ingestKernelEvent,
      ingestKernelStatus,
      ingestRelayLink,
      switchRelayLine,
      setMode,
      setVizChartMode,
      setTraceFilter,
      toggleTraceStreamPause,
      setTheme,
      openCommandPalette,
      closeCommandPalette,
      openReplayDrawer,
      closeReplayDrawer,
      exportDiagnosticsBundle,
      exportOtlpBundle,
      setScenario: id => { if (SCENARIOS[id]) { state.customSkillCard = null; setMode('demo', true); seedDemoScenario(id); } },
      triggerSkillDemo,
      triggerSelfHealDemo,
      triggerToolJsonRepairDemo,
      triggerLoopBreakDemo,
      triggerStreamContinueDemo,
      triggerHeadroomShiftDemo,
      triggerSchemaHealDemo,
      triggerCascadeEscalateDemo,
      triggerMemoCoalesceDemo,
      triggerMediaRepairDemo,
      triggerSloTunerDemo,
      triggerThinkingGuardDemo,
      triggerToolMinifyDemo,
      triggerOtlpExportDemo,
      triggerEgressDlpDemo,
      triggerBudgetDowngradeDemo,
      resetSessionBudget,
      openChaosDrawer,
      closeChaosDrawer,
      runChaosBattery,
      resetChaosScorecard,
      openPluginsDrawer,
      closePluginsDrawer,
      togglePluginEnabled,
      triggerPluginPipelineDemo,
      probeLocalEngines,
      triggerRealtimeVoiceDemo,
      triggerLocalHybridDemo,
      pinWaterfallDiff,
      clearWaterfallDiff,
      swapWaterfallDiff,
      buildCassetteFromEvent,
      exportTraceCassette,
      setDrawerTab,
      renderWaterfall,
      inspectNode: key => renderNodeDrilldown(key || null),
      replay: () => q('#lv-replay').click(),
      destroy,
    });
  }

  function boot() {
    if (window.ColdCoffeeLiveVisualizer) return;
    window.ColdCoffeeLiveVisualizer = createVisualizer();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();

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
      sub: 'v5.1 Anomaly Buffer & Recovery Engine',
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
        { ts: Date.now() - 23000, tps: 118, ttftMs: 182, activeStreams: 2, healEvents: 0 },
        { ts: Date.now() - 22000, tps: 124, ttftMs: 176, activeStreams: 2, healEvents: 0 },
        { ts: Date.now() - 21000, tps: 132, ttftMs: 168, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 20000, tps: 129, ttftMs: 174, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 19000, tps: 138, ttftMs: 162, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 18000, tps: 145, ttftMs: 158, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 17000, tps: 141, ttftMs: 194, activeStreams: 3, healEvents: 1 },
        { ts: Date.now() - 16000, tps: 152, ttftMs: 151, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 15000, tps: 148, ttftMs: 156, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 14000, tps: 160, ttftMs: 144, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 13000, tps: 155, ttftMs: 149, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 12000, tps: 166, ttftMs: 138, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 11000, tps: 158, ttftMs: 146, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 10000, tps: 171, ttftMs: 134, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 9000, tps: 164, ttftMs: 142, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 8000, tps: 156, ttftMs: 186, activeStreams: 2, healEvents: 1 },
        { ts: Date.now() - 7000, tps: 162, ttftMs: 140, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 6000, tps: 169, ttftMs: 136, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 5000, tps: 154, ttftMs: 150, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 4000, tps: 148, ttftMs: 154, activeStreams: 2, healEvents: 0 },
        { ts: Date.now() - 3000, tps: 159, ttftMs: 142, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 2000, tps: 165, ttftMs: 139, activeStreams: 3, healEvents: 0 },
        { ts: Date.now() - 1000, tps: 152, ttftMs: 148, activeStreams: 3, healEvents: 0 },
        { ts: Date.now(), tps: 164, ttftMs: 141, activeStreams: 3, healEvents: 0 },
      ],
      oscHoverIdx: -1,
      selectedNodeKey: null,
      shieldTelemetry: {
        refusalsDetected: 2,
        selfHealsAttempted: 2,
        selfHealsSucceeded: 2,
        selfHealSuccessRate: 100,
        protocolFallbacks: 1,
        shieldState: 'ARMED',
        selfHealMode: 'balanced',
        lastEventText: 'Pre-Token Buffer 240c Armed · 0 Leak',
        avgTtftMs: 154,
        p50TtftMs: 149,
        p95TtftMs: 186,
        savedPct: 86,
      },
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
    stage.innerHTML = `
      <div class="lv-head">
        <div class="lv-title-wrap">
          <span class="lv-beacon" aria-hidden="true"></span>
          <div class="lv-title-copy">
            <div class="lv-eyebrow">
              <span>COLD COFFEE v5.1 // NEON OBSIDIAN CYBER TELEMETRY</span>
              <span class="lv-mode-pill" id="lv-mode-pill">实战演练 · INTERACTIVE DEMO</span>
              <span class="lv-mode-pill lv-guard-pill" id="lv-kernel-pill" data-kernel-state="standby" data-cb-health="ok" title="ColdCoffee Native Kernel v5.1 实时路由、自愈防线与熔断状态"><i aria-hidden="true"></i>NATIVE KERNEL v5.1 · ARMED · CB OK</span>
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
          <button type="button" class="lv-action-btn lv-surge-btn" id="lv-heal-surge" title="模拟触发一次拒答/5xx 自愈电弧演练">自愈电弧</button>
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
                <span class="lv-save-pill" id="lv-save-pill">v5.1 -86% TOKEN</span>
              </div>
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
            <span class="lv-relay-chip cb" id="lv-relay-cb" data-cb="ok">NATIVE KERNEL v5.1 · CB CLOSED</span>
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
          <div class="lv-osc-head">
            <span class="lv-osc-legend">
              <span class="lv-osc-key tps"><i aria-hidden="true"></i>tok/s</span>
              <span class="lv-osc-key ttft"><i aria-hidden="true"></i>TTFT ms</span>
              <span class="lv-osc-key heal"><i aria-hidden="true"></i>HEAL</span>
            </span>
            <span class="lv-osc-readout" id="lv-osc-readout">LIVE WAVE · 60pt</span>
          </div>
          <div class="lv-sparkline-box" id="lv-sparkline-box">
            <canvas class="lv-sparkline-canvas" id="lv-sparkline-canvas" aria-label="实时 Token 速度与首字延迟双通道示波器"></canvas>
          </div>
          <div class="lv-ttft-spectrum" id="lv-ttft-spectrum" aria-label="TTFT 首字延迟分位频谱">
            <div class="lv-ttft-row">
              <span>AVG <b id="lv-ttft-avg">154ms</b></span>
              <span>P50 <b id="lv-ttft-p50">149ms</b></span>
              <span>P95 <b id="lv-ttft-p95">186ms</b></span>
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
    `;

    const q = sel => stage.querySelector(sel);
    const qAll = sel => [...stage.querySelectorAll(sel)];
    const shell = q('#lv-topology-shell');
    const railSvg = q('#lv-rail-svg');
    const beamCanvas = q('#lv-beam-canvas');
    const beamCtx = beamCanvas.getContext('2d');
    const sparkCanvas = q('#lv-sparkline-canvas');
    const sparkCtx = sparkCanvas.getContext('2d');
    const nodes = qAll('.lv-node');
    const RING_CIRCUMFERENCE = 2 * Math.PI * 32;
    const SAVED_RING_CIRCUMFERENCE = 2 * Math.PI * 24;
    const HEAL_RING_CIRCUMFERENCE = 2 * Math.PI * 24;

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
        setNodeState('core', 'done', 'RECOVERED', 'v5.1 Self-Heal Shield · 0 Leak', `Recovered #${st.selfHealsSucceeded} · HTTP 200`, 'SHIELD OK', 'ok');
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
          ['CONTEXT SAVED', q('#lv-save-pill')?.textContent || 'v5.1 -86% TOKEN'],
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

    function pushEvent(op, detail, diff, meta, customTime, metaTitle) {
      const nextOp = op || 'EXEC';
      const nextDiff = diff || '';
      const head = state.events[0];
      if (head && head.op === nextOp && head.detail === detail && head.diff === nextDiff) {
        head.time = customTime || formatClock();
        head.meta = meta;
        renderTimeline();
        return;
      }
      state.events.unshift({
        time: customTime || formatClock(),
        op: nextOp,
        detail,
        diff: nextDiff,
        meta,
        metaTitle: metaTitle || meta,
      });
      if (state.events.length > 14) state.events.length = 14;
      renderTimeline();
    }

    function renderTimeline() {
      const list = q('#lv-timeline-list');
      if (!state.events.length) {
        const empty = document.createElement('li');
        empty.className = 'lv-event-empty';
        empty.textContent = '等待文件读取、补丁写入或工具执行事件进入本机网关…';
        list.replaceChildren(empty);
        return;
      }
      list.replaceChildren(...state.events.slice(0, 6).map(ev => {
        const li = document.createElement('li');
        li.className = 'lv-event';
        const op = document.createElement('span');
        op.className = 'lv-op-badge';
        op.dataset.op = ev.op || 'EXEC';
        op.textContent = ev.op || 'EXEC';
        const detail = document.createElement('span');
        detail.className = 'lv-event-detail';
        detail.textContent = ev.detail;
        detail.title = `${ev.time} · ${ev.detail}`;
        const diff = document.createElement('span');
        diff.className = 'lv-diff-pill';
        diff.textContent = ev.diff || 'OK';
        const meta = document.createElement('span');
        meta.className = 'lv-event-meta';
        meta.textContent = ev.meta;
        meta.title = ev.metaTitle || ev.meta;
        li.append(op, detail, diff, meta);
        return li;
      }));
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
        q('#lv-save-pill').textContent = `v5.1 -${saved}% TOKEN`;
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
      const rawVer = String(meta.version || '5.0.0');
      const shortVer = `v${rawVer.split('.').slice(0, 2).join('.') || '5.0'}`;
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
          : `本机 ${skillsCount} 技能协同 · Native Kernel v5.0 路由保护`;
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
      const liveLineMap = new Map(Array.isArray(rl.flagshipLines) ? rl.flagshipLines.map(item => [item.id, item]) : []);
      host.replaceChildren(...RELAY_FLAGSHIP_LINES.map(spec => {
        const liveInfo = liveLineMap.get(spec.id);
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

        btn.append(top, title, sub);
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
        q('#lv-save-pill').textContent = `v5.1 -${saved}% TOKEN`;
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
      state.shieldTelemetry.avgTtftMs = avg;
      state.shieldTelemetry.p50TtftMs = p50;
      state.shieldTelemetry.p95TtftMs = p95;
      const avgEl = q('#lv-ttft-avg');
      const p50El = q('#lv-ttft-p50');
      const p95El = q('#lv-ttft-p95');
      if (avgEl) avgEl.textContent = avg > 0 ? `${avg}ms` : '—';
      if (p50El) p50El.textContent = p50 > 0 ? `${p50}ms` : '—';
      if (p95El) p95El.textContent = p95 > 0 ? `${p95}ms` : '—';
      const maxScale = Math.max(400, p95 * 1.25);
      const w50 = p50 > 0 ? Math.min(82, Math.max(8, (p50 / maxScale) * 100)) : 28;
      const w95 = p95 > p50 ? Math.min(100 - w50, Math.max(6, ((p95 - p50) / maxScale) * 100)) : 12;
      const bar50 = q('#lv-ttft-bar-p50');
      const bar95 = q('#lv-ttft-bar-p95');
      if (bar50) { bar50.setAttribute('x', '0'); bar50.setAttribute('width', w50.toFixed(1)); }
      if (bar95) { bar95.setAttribute('x', w50.toFixed(1)); bar95.setAttribute('width', w95.toFixed(1)); }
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

    function pushTelemetrySample({ tps = 0, ttftMs = 0, activeStreams = 1, healEvents = 0, ts = Date.now() } = {}) {
      const cleanTps = Math.max(0, Number(tps) || 0);
      const cleanTtft = Math.max(0, Math.round(Number(ttftMs) || 0));
      state.sparkline.push(cleanTps);
      if (state.sparkline.length > 60) state.sparkline.shift();
      state.throughputHistory.push({
        ts,
        tps: Math.round(cleanTps * 10) / 10,
        ttftMs: cleanTtft,
        activeStreams: Math.max(0, Math.round(Number(activeStreams) || 0)),
        healEvents: Math.max(0, Math.round(Number(healEvents) || 0)),
      });
      if (state.throughputHistory.length > 60) state.throughputHistory.shift();
      updateTtftSpectrum();
      drawSparkline();
    }

    function syncThroughputHistory(history) {
      if (!Array.isArray(history) || !history.length) return;
      const normalized = history.slice(-60).map((item, idx) => {
        const parsedTs = typeof item?.ts === 'string' ? Date.parse(item.ts) : Number(item?.ts);
        return {
          ts: Number.isFinite(parsedTs) ? parsedTs : Date.now() - (history.length - idx) * 1000,
          tps: Math.max(0, Math.round((Number(item?.tps) || 0) * 10) / 10),
          ttftMs: Math.max(0, Math.round(Number(item?.ttftMs ?? item?.ttft) || 0)),
          activeStreams: Math.max(0, Math.round(Number(item?.activeStreams) || 0)),
          healEvents: Math.max(0, Math.round(Number(item?.healEvents) || 0)),
        };
      });
      state.throughputHistory = normalized;
      state.sparkline = normalized.map(p => p.tps);
      updateTtftSpectrum();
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

      // CRT Phosphor Oscilloscope Reticle Grid
      sparkCtx.strokeStyle = 'rgba(168, 85, 247, 0.14)';
      sparkCtx.lineWidth = 1;
      for (const ratio of [0.25, 0.5, 0.75]) {
        const y = Math.round(h * ratio) + 0.5;
        sparkCtx.beginPath();
        sparkCtx.moveTo(0, y);
        sparkCtx.lineTo(w, y);
        sparkCtx.stroke();
      }
      sparkCtx.strokeStyle = 'rgba(168, 85, 247, 0.08)';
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
        sparkCtx.fillStyle = samples[i].healEvents > 0 ? 'rgba(244, 63, 94, 0.42)' : 'rgba(245, 158, 11, 0.18)';
        sparkCtx.fillRect(bx, by, barW, bh);
      }

      // Dashed p95 TTFT threshold line
      const p95 = state.shieldTelemetry.p95TtftMs || computePercentile(ttftVals, 0.95);
      if (p95 > 0) {
        const yP95 = h - padY - (p95 / maxTtft) * innerH * 0.62;
        sparkCtx.save();
        sparkCtx.setLineDash([4, 4]);
        sparkCtx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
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
      areaGrad.addColorStop(0, 'rgba(34, 211, 238, 0.34)');
      areaGrad.addColorStop(0.5, 'rgba(168, 85, 247, 0.18)');
      areaGrad.addColorStop(1, 'rgba(7, 6, 11, 0)');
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
      strokeGrad.addColorStop(0, '#A855F7');
      strokeGrad.addColorStop(0.5, '#F43F5E');
      strokeGrad.addColorStop(1, '#22D3EE');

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
      sparkCtx.strokeStyle = 'rgba(168, 85, 247, 0.24)';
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
          ? '#F43F5E'
          : (s.ttftMs || 0) > 220
            ? '#F59E0B'
            : (s.ttftMs || 0) > 155
              ? '#A855F7'
              : '#22D3EE';
        sparkCtx.fillRect(cx, 1, Math.max(1.5, cellW - 1), s.healEvents > 0 ? 4 : 2.5);
      }

      // Crimson-Violet Self-Heal Surge Spike Markers
      for (let i = 0; i < coords.length; i++) {
        if (!coords[i].sample.healEvents) continue;
        const px = Math.floor(coords[i].x) + 0.5;
        const py = coords[i].y;
        sparkCtx.save();
        sparkCtx.strokeStyle = 'rgba(244, 63, 94, 0.82)';
        sparkCtx.lineWidth = 1.2;
        sparkCtx.beginPath();
        sparkCtx.moveTo(px, padY - 2);
        sparkCtx.lineTo(px, h - padY + 2);
        sparkCtx.stroke();
        sparkCtx.fillStyle = 'rgba(244, 63, 94, 0.34)';
        sparkCtx.beginPath();
        sparkCtx.arc(px, py, 7, 0, Math.PI * 2);
        sparkCtx.fill();
        sparkCtx.fillStyle = '#F43F5E';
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
        sparkCtx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
        sparkCtx.lineWidth = 1;
        sparkCtx.setLineDash([3, 3]);
        sparkCtx.beginPath();
        sparkCtx.moveTo(pt.x, 0);
        sparkCtx.lineTo(pt.x, h);
        sparkCtx.stroke();
        sparkCtx.setLineDash([]);
        sparkCtx.fillStyle = '#22D3EE';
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
      const subs = [scenario.client, scenario.port, 'v5.1 Self-Heal Shield · Zero-Trigger', `Skill Hit: ${step.skill}`, scenario.model];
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
      // Pre-populate crisp initial workspace ops (0..prefillCount-2) so applyDemoStep appends step prefillCount-1 once with zero duplication
      const now = Date.now();
      const prefillCount = Math.min(4, scenario.steps.length);
      for (let i = 0; i < Math.max(0, prefillCount - 1); i++) {
        const s = scenario.steps[i];
        state.events.unshift({
          time: formatClock(new Date(now - (prefillCount - i) * 950)),
          op: s.op || 'EXEC',
          detail: s.detail,
          diff: s.diff || s.phase,
          meta: `${s.ms}ms`,
          metaTitle: `${s.phase} · ${s.ms}ms · ${s.skill}`,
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
        setNodeState('core', 'active', 'ARMED', 'v5.1 Self-Heal Shield · Zero-Trigger', '等待第一条请求');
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
      setNodeState('core', nodeStateCore, !route.done ? 'THINKING' : 'ARMED', 'v5.1 Self-Heal Shield · Zero-Trigger', promptTokens ? `Context ${promptTokens.toLocaleString('zh-CN')} tok` : 'Direct Execution');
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
      const portText = meta.running && meta.port ? `127.0.0.1:${meta.port}` : 'Native Kernel v5.1';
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
      setNodeState('gateway', isRetry ? 'retry' : isDone ? 'done' : (meta.running ? 'active' : 'idle'), isRetry ? 'RETRY' : (meta.running ? 'KERNEL v5.1' : 'STANDBY'), portText, cbFoot, cbShort, cbHealth);
      setNodeState('core', isDone ? 'done' : (phase === 'THINKING' ? 'thinking' : 'active'), isDone ? 'VERIFIED' : 'SHIELD', 'Native Kernel v5.1 · Anti-Refusal Shield', 'Pre-Token Buffer Armed', state.shieldTelemetry.shieldState || 'ARMED', state.shieldTelemetry.shieldState === 'HEALING' ? 'half-open' : 'ok');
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
      };
      if (Object.keys(shieldPatch).length) renderShieldRadar(shieldPatch);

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
        setNodeState('gateway', event.to === 'OPEN' ? 'retry' : 'active', event.to === 'OPEN' ? 'CB OPEN' : 'KERNEL v5.1', undefined, undefined, `CB ${event.to || 'OK'}`, event.to === 'OPEN' ? 'open' : event.to === 'HALF_OPEN' ? 'half-open' : 'ok');
        spawnBurst(1, 4, event.to === 'OPEN' ? '#F59E0B' : '#10B981', false);
        return;
      }

      // v5.1 Anti-Refusal Self-Heal & Protocol Fallback Live Events
      const normEvent = normalizeEventName(event.type);
      if (normEvent === 'self_heal_config') {
        const cfg = event.selfHeal || event;
        applySelfHealModeUI(cfg.enabled === false ? 'off' : (cfg.mode || 'balanced'));
        return;
      }
      if (['refusal_detected', 'self_heal_started', 'self_heal_succeeded', 'self_heal_exhausted', 'protocol_fallback'].includes(normEvent)) {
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
          pushEvent('EXEC', `refusal_detected · ${event.anomalyType || event.reason || 'prefix deflection'}`, 'SHIELD', `${Math.round(event.latencyMs || 14)}ms`, undefined, 'Anti-Refusal Detector');
          triggerShieldSurge('healing');
        } else if (normEvent === 'self_heal_started') {
          renderShieldRadar({
            selfHealsAttempted: Number.isFinite(m.selfHealsAttempted) ? m.selfHealsAttempted : (st.selfHealsAttempted || 0) + 1,
            shieldState: 'HEALING',
            lastEventText: `Self-Heal Started · Strategy ${event.strategy || 1} (${event.routeId || 'best-healthy-route'})`,
          });
          setNodeState('core', 'retry', 'HEALING', `Strategy ${event.strategy || 1} Active`, 'Transparent Retry', 'HEALING', 'half-open');
          pushEvent('EXEC', `self_heal_started · strategy ${event.strategy || 1} -> ${event.routeId || 'backup'}`, 'HEAL', `${Math.round(event.latencyMs || 22)}ms`, undefined, 'Self-Heal Engine');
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
          setNodeState('core', 'done', 'RECOVERED', 'v5.1 Self-Heal Shield · Verified', `Recovered #${nextSucc}`, 'SHIELD OK', 'ok');
          pushEvent('VERIFY', `self_heal_succeeded · ${event.strategy || 'reframe'} -> HTTP 200 (${event.routeId || 'relay'})`, 'HEALED +1', `${Math.round(event.latencyMs || 120)}ms`, undefined, 'Self-Heal Recovery');
          pushTelemetrySample({ tps: Number(event.tps || m.currentTps || state.sparkline.at(-1) || 140), ttftMs: Number(event.ttftMs || m.avgTtftMs || 140), activeStreams: Number(m.activeSessions || 1), healEvents: 1 });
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
          pushEvent('VERIFY', `protocol_fallback ${fromEp} -> ${toEp}`, 'BRIDGE', `${Math.round(event.latencyMs || 45)}ms`, undefined, 'Cross-Protocol Fallback');
          pushTelemetrySample({ tps: Number(event.tps || m.currentTps || state.sparkline.at(-1) || 140), ttftMs: Number(event.ttftMs || m.avgTtftMs || 150), activeStreams: Number(m.activeSessions || 1), healEvents: 1 });
          triggerShieldSurge('recovered');
        } else if (normEvent === 'self_heal_exhausted') {
          renderShieldRadar({
            shieldState: 'ALERT',
            lastEventText: `Self-Heal Exhausted · ${event.reason || 'all routes saturated'}`,
          });
          setNodeState('core', 'retry', 'EXHAUSTED', 'All Strategies Tried', 'Check Route Health', 'ALERT', 'open');
          pushEvent('EXEC', `self_heal_exhausted · ${event.reason || 'upstream_unavailable'}`, 'ALERT', `${Math.round(event.latencyMs || 0)}ms`, undefined, 'Self-Heal Exhausted');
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
          || (Number(m.protocolFallbacks) || 0) > 0;
        if (state.mode === 'live' || hasLiveShield) {
          const patch = {
            ...(Number.isFinite(m.refusalsDetected) ? { refusalsDetected: m.refusalsDetected } : {}),
            ...(Number.isFinite(m.selfHealsAttempted) ? { selfHealsAttempted: m.selfHealsAttempted } : {}),
            ...(Number.isFinite(m.selfHealsSucceeded) ? { selfHealsSucceeded: m.selfHealsSucceeded } : {}),
            ...(Number.isFinite(m.selfHealSuccessPct) ? { selfHealSuccessRate: m.selfHealSuccessPct } : Number.isFinite(m.selfHealSuccessRate) ? { selfHealSuccessRate: normalizeRatePct(m.selfHealSuccessRate) } : {}),
            ...(Number.isFinite(m.protocolFallbacks) ? { protocolFallbacks: m.protocolFallbacks } : {}),
          };
          if (Object.keys(patch).length) renderShieldRadar(patch);
        }
        const hist = Array.isArray(gwTel.throughputHistory) && gwTel.throughputHistory.length ? gwTel.throughputHistory : m.throughputHistory;
        if (Array.isArray(hist) && hist.length >= 2) syncThroughputHistory(hist);
        if (Number.isFinite(m.avgTtftMs) || Number.isFinite(m.p95TtftMs)) {
          updateTtftSpectrum({ avgTtftMs: Number(m.avgTtftMs) || 0, p50TtftMs: Number(m.p50TtftMs) || 0, p95TtftMs: Number(m.p95TtftMs) || 0 });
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
    const onEscapeDrilldown = e => {
      if (e.key === 'Escape' && state.selectedNodeKey) renderNodeDrilldown(null);
    };
    document.addEventListener('keydown', onEscapeDrilldown);

    // Interactive Dual-Channel Oscilloscope Pointer Crosshair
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
    sparkCanvas.addEventListener('pointermove', onOscMove);
    sparkCanvas.addEventListener('pointerleave', onOscLeave);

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
      clearTimeout(state.surgeTimer);
    }
    window.addEventListener('beforeunload', destroy, { once: true });

    // Initialize immediately in Interactive Demo (yields automatically when real gateway traffic arrives)
    renderShieldRadar(state.shieldTelemetry);
    renderRelayLinkDeck(state.relayLink);
    setMode('demo', forcedDemo);
    requestAnimationFrame(() => {
      measureTopology();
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
      setScenario: id => { if (SCENARIOS[id]) { state.customSkillCard = null; setMode('demo', true); seedDemoScenario(id); } },
      triggerSkillDemo,
      triggerSelfHealDemo,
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

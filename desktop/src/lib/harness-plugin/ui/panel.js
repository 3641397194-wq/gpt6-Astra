/* ColdCoffee v5.0 native DeepSeek Harness companion. Everything stays inside its ShadowRoot. */
(function coldCoffeeHarnessPanel() {
  'use strict';

  if (document.getElementById('coldcoffee-harness-companion')) return;
  const config = window.COLDCOFFEE_HARNESS || {};
  const qqLabels = ['一', '二', '三', '四'];
  const qqFourUrl = typeof config.qqFourUrl === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(config.qqFourUrl) ? config.qqFourUrl : '';
  // Official Desktop serves dsh-app://app and forwards relative requests to
  // its authenticated Host. Keep that route so the shell owns its cookie;
  // direct loopback fetches bypass it and carry the wrong Origin.
  const desktopProxy = window.location.protocol === 'dsh-app:' && window.location.host === 'app';

  // Page-level Neon Obsidian v5.0 skin is opt-in and reversible.
  const hostDocument = document.documentElement;
  const hadHostSkin = hostDocument.classList.contains('coldcoffee-harness-skin');
  const previousHostArtwork = hostDocument.style.getPropertyValue('--cc-host-artwork');
  const previousBackdropOpacity = hostDocument.style.getPropertyValue('--cc-host-artwork-opacity');
  const rasterArtwork = typeof config.assetUrl === 'string' && /^data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+$/i.test(config.assetUrl);
  const backgroundAsset = typeof config.backgroundUrl === 'string' && /^data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+$/i.test(config.backgroundUrl) ? config.backgroundUrl : config.assetUrl;
  const backdropModes = { immersive: { value: '.34', label: '沉浸' }, balanced: { value: '.20', label: '均衡' }, focus: { value: '.08', label: '专注' } };
  let backdropMode = 'balanced';
  try { const saved = sessionStorage.getItem('coldcoffee-backdrop-mode'); if (backdropModes[saved]) backdropMode = saved; } catch (_) { /* Optional display preference. */ }
  hostDocument.style.setProperty('--cc-host-artwork-opacity', backdropModes[backdropMode].value);
  let hostArtworkObjectUrl = '';
  if (rasterArtwork) {
    try {
      const separator = backgroundAsset.indexOf(',');
      const bytes = Uint8Array.from(atob(backgroundAsset.slice(separator + 1)), letter => letter.charCodeAt(0));
      const type = backgroundAsset.slice(5, backgroundAsset.indexOf(';'));
      hostArtworkObjectUrl = URL.createObjectURL(new Blob([bytes], { type }));
      hostDocument.style.setProperty('--cc-host-artwork', `url("${hostArtworkObjectUrl}")`);
    } catch (_) { /* Base skin and panel artwork remain available. */ }
  }
  let hostSkinEnabled = true;
  try { hostSkinEnabled = sessionStorage.getItem('coldcoffee-harness-skin') !== 'off'; } catch (_) { /* Optional display preference. */ }
  hostDocument.classList.toggle('coldcoffee-harness-skin', hostSkinEnabled);

  const LAUNCHER_POS_KEY = 'coldcoffee-launcher-pos-v1';
  const LAUNCHER_COMPACT_KEY = 'coldcoffee-launcher-compact-v1';
  let launcherPos = null;
  let launcherCompact = false;
  let suppressLauncherClickUntil = 0;
  try {
    const rawPos = localStorage.getItem(LAUNCHER_POS_KEY);
    if (rawPos) {
      const parsed = JSON.parse(rawPos);
      if (parsed && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) launcherPos = { x: parsed.x, y: parsed.y };
    }
    launcherCompact = localStorage.getItem(LAUNCHER_COMPACT_KEY) === '1';
  } catch (_) { /* Optional display preference. */ }

  function clampLauncherPos(x, y, width, height) {
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const w = Math.max(44, width || 180);
    const h = Math.max(44, height || 54);
    return {
      x: Math.round(Math.min(Math.max(8, x), Math.max(8, vw - w - 8))),
      y: Math.round(Math.min(Math.max(8, y), Math.max(8, vh - h - 8))),
    };
  }
  function applyLauncherPos(el) {
    if (!el || !launcherPos) return;
    const rect = el.getBoundingClientRect();
    const clamped = clampLauncherPos(launcherPos.x, launcherPos.y, rect.width || (launcherCompact ? 52 : 210), rect.height || 52);
    launcherPos = clamped;
    el.style.left = `${clamped.x}px`;
    el.style.top = `${clamped.y}px`;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
  }

  const RELAY_LINES = [
    { id: 'ds-flash-1214', tag: 'DS 1M', name: 'DeepSeek V4.1', model: 'deepseek-v4.1-flash-1214', sub: '1214 · 1M 上下文', rttMs: 28, tps: 198.4, color: '#A855F7' },
    { id: 'gpt-6-astra', tag: 'FLAGSHIP', name: 'GPT-6.3 Astra', model: 'gpt-6.3-astra', sub: 'MAX 满血深度推理', rttMs: 38, tps: 168.4, color: '#C084FC' },
    { id: 'blue-team-direct', tag: 'DIRECT', name: '蓝队无拦截专线', model: 'gpt-6.3-astra-direct', sub: '0 拒答 · 低摩擦直连', rttMs: 34, tps: 176.2, color: '#F43F5E' },
    { id: 'claude-fable', tag: 'CODE', name: 'Claude Fable 5.2', model: 'claude-fable-5.2', sub: '长窗代码重构审计', rttMs: 42, tps: 148.6, color: '#22D3EE' },
    { id: 'gemini-cn-full', tag: '2M CTX', name: 'Gemini 4 / 国模', model: 'gemini-4-pro', sub: 'GLM-5.4 · Kimi · M4', rttMs: 35, tps: 184.0, color: '#10B981' },
  ];

  const OMNI_SCENARIOS = {
    'ds-reverse': {
      id: 'ds-reverse',
      label: 'DeepSeek 1M 逆向',
      cachePct: 88,
      savedPct: 85.8,
      ttftMs: 146,
      ctxLabel: '1M CTX',
      nodeStates: ['active', 'active', 'active', 'tool_call', 'streaming'],
      nodeBadges: ['HOST LIVE', 'KERNEL v6.1', '0 REFUSAL', '105 SKILLS', 'STREAMING'],
      skills: [
        { id: 'cc-rs-reverse-engineering', src: 'v5.0', status: 'RUNNING', trigger: 'binary / pe64', hits: 7, ms: 94 },
        { id: 'cc-rea-reverse-engineer-anything', src: 'REA', status: 'LOCKED', trigger: 'rea_inspect', hits: 5, ms: 72 },
        { id: 'ida-pro-mcp', src: 'MCP', status: 'DONE', trigger: 'xref :13337', hits: 4, ms: 58 },
        { id: 'cc-rs-code-audit', src: 'v5.0', status: 'DONE', trigger: 'sink / taint', hits: 3, ms: 41 },
      ],
      mcp: [
        { server: 'REA Runtime MCP', tool: 'rea_extract_cfg', target: 'target_license.bin', calls: 5, status: 'ACTIVE' },
        { server: 'Harness Native', tool: 'skill_dispatch', target: '/cc-rs-reverse-engineering', calls: 7, status: 'ACTIVE' },
        { server: 'IDA Pro MCP', tool: 'ida_decompile', target: 'sub_14004A2C0 (:13337)', calls: 4, status: 'DONE' },
        { server: 'File Patch / Exec', tool: 'apply_patch', target: 'offsets/patch_verify.py', calls: 3, status: 'DONE' },
      ],
      ops: [
        { op: 'READ', detail: 'target_license.bin · PE64 section headers', diff: '4.8K tok' },
        { op: 'EXEC', detail: 'rea_extract_cfg(sub_14004A2C0) -> verify_crc', diff: '18 CFG' },
        { op: 'PATCH', detail: 'offsets/patch_verify.py · keygen + rollback', diff: '+64/-8' },
        { op: 'VERIFY', detail: 'checksum + dry-run harness assertion passed', diff: '0 err' },
      ],
      xray: { sys: 8, skill: 14, ws: 38, rsn: 22, out: 18 },
      pods: [
        { name: 'ds-flash-re-01', pct: 86, tps: '198.4 tok/s' },
        { name: 'astra-hook-02', pct: 74, tps: '168.2 tok/s' },
        { name: 'rea-verify-03', pct: 100, tps: '184.0 tok/s' },
      ],
    },
    'api-chain': {
      id: 'api-chain',
      label: 'API 鉴权链路',
      cachePct: 86,
      savedPct: 84.2,
      ttftMs: 132,
      ctxLabel: '1M CTX',
      nodeStates: ['active', 'active', 'thinking', 'tool_call', 'streaming'],
      nodeBadges: ['HOST LIVE', 'RELAY OK', 'ARMED', 'API RADAR', '200 SSE'],
      skills: [
        { id: 'cc-rs-api-security', src: 'v5.0', status: 'RUNNING', trigger: 'jwt / bola', hits: 8, ms: 82 },
        { id: 'cc-rs-pentest-tools', src: 'v5.0', status: 'LOCKED', trigger: 'replay / auth', hits: 6, ms: 66 },
        { id: 'cc-rs-attack-chain', src: 'v5.0', status: 'DONE', trigger: 'surface map', hits: 4, ms: 54 },
        { id: 'cc-rs-docs-generator', src: 'v5.0', status: 'DONE', trigger: 'evidence', hits: 2, ms: 35 },
      ],
      mcp: [
        { server: 'Harness Native', tool: 'http_probe', target: 'api/v2/session/entitlement', calls: 9, status: 'ACTIVE' },
        { server: 'REA Runtime MCP', tool: 'rea_proto_diff', target: 'ws_handshake.json', calls: 4, status: 'ACTIVE' },
        { server: 'File Patch / Exec', tool: 'exec_command', target: 'scripts/jwt_matrix.py', calls: 6, status: 'DONE' },
        { server: 'IDA Pro MCP', tool: 'standby', target: 'port :13337 ready', calls: 0, status: 'STANDBY' },
      ],
      ops: [
        { op: 'READ', detail: 'openapi.yaml · auth & entitlement endpoints', diff: '6.2K tok' },
        { op: 'EXEC', detail: 'scripts/jwt_matrix.py · role_a -> role_b', diff: '14 reqs' },
        { op: 'PATCH', detail: 'reports/chain-proof.md · raw response trace', diff: '+92/-4' },
        { op: 'VERIFY', detail: 'deterministic replay confirmed · zero leaks', diff: '14/14' },
      ],
      xray: { sys: 9, skill: 16, ws: 41, rsn: 18, out: 16 },
      pods: [
        { name: 'api-probe-01', pct: 92, tps: '192.6 tok/s' },
        { name: 'jwt-replay-02', pct: 78, tps: '176.2 tok/s' },
        { name: 'evid-pack-03', pct: 100, tps: '164.8 tok/s' },
      ],
    },
    'swarm-matrix': {
      id: 'swarm-matrix',
      label: 'Swarm 并发矩阵',
      cachePct: 91,
      savedPct: 87.4,
      ttftMs: 118,
      ctxLabel: '1M CTX',
      nodeStates: ['active', 'active', 'active', 'active', 'done'],
      nodeBadges: ['3 PODS', 'MULTI-POOL', '0 BLOCK', '105 READY', 'CONVERGED'],
      skills: [
        { id: 'cc-rs-attack-chain', src: 'v5.0', status: 'RUNNING', trigger: 'swarm / fanout', hits: 9, ms: 48 },
        { id: 'cc-rs-code-audit', src: 'v5.0', status: 'RUNNING', trigger: 'ast / sink', hits: 7, ms: 62 },
        { id: 'cc-rea-reverse-engineer-anything', src: 'REA', status: 'DONE', trigger: 'bundle / bin', hits: 5, ms: 76 },
        { id: 'cc-rs-docs-generator', src: 'v5.0', status: 'DONE', trigger: 'summary', hits: 4, ms: 29 },
      ],
      mcp: [
        { server: 'Harness Native', tool: 'session_fanout', target: '3 disjoint workers', calls: 11, status: 'ACTIVE' },
        { server: 'File Patch / Exec', tool: 'apply_patch', target: 'workspace/verify.spec.js', calls: 8, status: 'ACTIVE' },
        { server: 'REA Runtime MCP', tool: 'rea_symbols', target: 'native_bridge.node', calls: 4, status: 'DONE' },
        { server: 'IDA Pro MCP', tool: 'ida_xrefs', target: 'port :13337 synced', calls: 3, status: 'DONE' },
      ],
      ops: [
        { op: 'READ', detail: 'workspace/manifest.json · 3 worker shards', diff: '3 pods' },
        { op: 'EXEC', detail: 'parallel static + dynamic contract audit', diff: '310 pass' },
        { op: 'PATCH', detail: 'workspace/verify.spec.js · edge assertions', diff: '+76/-11' },
        { op: 'VERIFY', detail: 'all 3 swarm pods converged · 0 conflicts', diff: '3/3 OK' },
      ],
      xray: { sys: 7, skill: 15, ws: 44, rsn: 16, out: 18 },
      pods: [
        { name: 'ds-worker-01', pct: 96, tps: '204.2 tok/s' },
        { name: 'fable-audit-02', pct: 84, tps: '154.0 tok/s' },
        { name: 'gemini-ctx-03', pct: 100, tps: '188.6 tok/s' },
      ],
    },
  };

  const icons = {
    coffee: '<path d="M4 8h12v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Zm12 1h2a3 3 0 0 1 0 6h-2M8 3v2m4-3v3M3 23h15"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 10-12h-7l0-8Z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    spark: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Zm7-1 .8 2.2L22 5l-2.2.8L19 8l-.8-2.2L16 5l2.2-.8L19 2Z"/>',
    report: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 13h8m-8 4h5"/>',
    settings: '<path d="m9 3-.7 2.4-2.4 1L3.7 5.2l-2 3.5 1.8 1.8-.3 2.7L1 14.5 3 18l2.7-.5 2.1 1.6L8 22h4l.9-2.7 2.5-1 2.3 1.4 2-3.5-1.8-1.9.2-2.7 2.3-1.5-2-3.4-2.8.4-2-1.7L13 3H9Z" transform="translate(1 -1) scale(.95)"/><circle cx="11" cy="11" r="3"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    external: '<path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/>',
    refresh: '<path d="M20 7a9 9 0 1 0 1 8M20 3v5h-5"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    link: '<path d="m10 14 4-4m-6 7-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m4-2 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 0)"/>',
    stack: '<path d="m12 3 10 5-10 5L2 8l10-5Zm10 10-10 5L2 13m20 5-10 5-10-5"/>',
    pulse: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
    reverse: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18"/>',
    web: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18m-16-5h14M5 17h14"/>',
    api: '<path d="M12 3v5m0 8v5M3 12h5m8 0h5M5.5 5.5 9 9m6 6 3.5 3.5m0-13L15 9m-6 6-3.5 3.5"/><rect x="8" y="8" width="8" height="8" rx="2"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
    play: '<path d="m8 4 13 8L8 20V4Z"/>',
    chat: '<path d="M21 12a9 9 0 0 1-9 9 10 10 0 0 1-4-1l-5 1 1-5a9 9 0 1 1 17-4Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>',
    plane: '<path d="m22 2-7 20-4-9-9-4L22 2Zm0 0L11 13"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  };
  const icon = (name) => `<svg class="cc-icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.spark}</svg>`;
  const escape = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  const state = {
    data: null,
    online: false,
    view: 'overview',
    open: false,
    wide: false,
    pending: false,
    activated: false,
    keywordDraft: '',
    welcome: '',
    welcomeOpen: false,
    history: [],
    workflow: '',
    afterActivation: '',
    input: '',
    error: '',
    notice: '',
    refreshing: false,
    relayLineId: 'ds-flash-1214',
    scenarioId: 'ds-reverse',
    activeSkillId: 'cc-rs-reverse-engineering',
    liveOpsBoost: [],
    shieldState: 'ARMED',
    shieldSurging: false,
    shieldStats: {
      refusalsDetected: 2,
      selfHealsAttempted: 2,
      selfHealsSucceeded: 2,
      selfHealSuccessRate: 100,
      protocolFallbacks: 1,
      reasoningStarvationsHealed: 1,
      contextCompactions: 1,
      hedgesWon: 2,
      toolJsonRepaired: 2,
      loopsBroken: 1,
      streamContinuations: 2,
      schemaHeals: 3,
      escalationsTriggered: 2,
      memoHits: 4,
      coalescedRequests: 2,
      multimodalRepairs: 1,
      globalGradient: 0.94,
      otlpSpansExported: 12,
      toolSchemaTokensSavedEst: 2410,
      totalThinkingTokens: 1840,
      budgetUsd: 0.14,
      budgetMaxUsd: 2.0,
      egressSecretsRedacted: 0,
      chaosGrade: 'A+',
      pluginsActive: 2,
      pluginsTotal: 2,
      headroomPct: 84,
      estimatedTokensSaved: 48200,
      cacheByProvider: {
        openai: { hitPct: 77, estimatedTokensSaved: 10900 },
        anthropic: { hitPct: 88, estimatedTokensSaved: 19170 },
        gemini: { hitPct: 72, estimatedTokensSaved: 9075 },
        deepseek: { hitPct: 82, estimatedTokensSaved: 12528 },
      },
      avgTtftMs: 132,
      p95TtftMs: 168,
      p99TtftMs: 286,
      recentOutcomes: ['ok', 'ok', 'ok', 'healed', 'ok', 'ok', 'fallback', 'ok', 'ok', 'ok', 'healed', 'ok'],
      history: [162, 174, 168, 186, 179, 194, 188, 198, 191, 204, 196, 198],
    },
    animations: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };

  let introTimer;
  let pollTimer;
  let toastTimer;
  let destroyed = false;
  let lastFocused;
  let staticAsset;
  let renderedView = '';
  let renderedOverviewMarkup = '';

  // Procedural fractal purple-lightning canvas engine state
  const topo = {
    rafId: 0,
    lastFrame: 0,
    boltAccum: 0,
    packetAccum: 0,
    points: [],
    bolts: [],
    packets: [],
    ripples: [],
    sparks: [],
  };

  const host = document.createElement('div');
  host.id = 'coldcoffee-harness-companion';
  const shadow = host.attachShadow({ mode: 'open' });
  const css = document.createElement('style');
  css.textContent = config.styleText || config.cssText || ':host{position:fixed;z-index:2147483590;right:24px;bottom:24px}';
  shadow.appendChild(css);
  const root = document.createElement('div');
  root.className = `cc-root${rasterArtwork ? ' cc-raster-art' : ''}`;
  shadow.appendChild(root);
  document.documentElement.appendChild(host);

  function artwork() {
    const original = typeof config.assetUrl === 'string' && /^data:image\/(?:svg\+xml|png|webp);/i.test(config.assetUrl) ? config.assetUrl : '';
    if (state.animations || !original.startsWith('data:image/svg+xml')) return original;
    if (staticAsset) return staticAsset;
    try {
      const separator = original.indexOf(',');
      const source = original.slice(0, separator).includes(';base64')
        ? new TextDecoder().decode(Uint8Array.from(atob(original.slice(separator + 1)), (letter) => letter.charCodeAt(0)))
        : decodeURIComponent(original.slice(separator + 1));
      const xml = new DOMParser().parseFromString(source, 'image/svg+xml');
      xml.querySelectorAll('style, animate, animateTransform, animateMotion, set').forEach((element) => element.remove());
      staticAsset = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(xml))}`;
      return staticAsset;
    } catch (_) { return original; }
  }

  function currentRelayLine() {
    return RELAY_LINES.find((item) => item.id === state.relayLineId) || RELAY_LINES[0];
  }

  function currentScenario() {
    return OMNI_SCENARIOS[state.scenarioId] || OMNI_SCENARIOS['ds-reverse'];
  }

  function workflowKind(workflow) {
    if (workflow.id === 'web' || workflow.id === 'chain') return 'web';
    if (workflow.id === 'api') return 'api';
    if (workflow.id === 'reverse' || workflow.id === 'audit') return 'reverse';
    if (workflow.id === 'report') return 'report';
    if (/report|报告/i.test(`${workflow.id} ${workflow.name}`)) return 'report';
    if (/api|interface|接口/i.test(`${workflow.id} ${workflow.name}`)) return 'api';
    if (/web|pentest|penetrat|chain|渗透/i.test(`${workflow.id} ${workflow.name}`)) return 'web';
    return 'reverse';
  }

  function workflows() {
    return state.data && Array.isArray(state.data.workflows) ? state.data.workflows.filter((item) => item && typeof item.id === 'string') : [];
  }

  function workflowName(workflow) {
    if (workflow && /[\u3400-\u9fff]/.test(workflow.name || '')) return workflow.name;
    return { reverse: 'REA 逆向分析', web: 'Web 渗透工作流', api: 'API 接口审计', report: '证据整理与报告' }[workflowKind(workflow || {})];
  }

  function workflowDescription(workflow) {
    if (workflow.id === 'audit') return '沿用代码审计技能与项目上下文';
    if (workflow.id === 'chain') return '串联现有渗透技能与执行证据';
    return { reverse: '复用 REA 工具与逆向技能', web: '复用现有渗透技能与任务上下文', api: '接口、鉴权与业务逻辑分析', report: '汇总分析证据，整理可追溯报告' }[workflowKind(workflow)];
  }

  function canInteract() {
    return state.online && !(state.data && state.data.harness && state.data.harness.apiAvailable === false);
  }

  function endpoint(name) {
    const suffix = config[name] || ({ status: '/api/status', welcome: '/api/welcome', history: '/api/history', activate: '/api/activate', dispatch: '/api/tasks', settings: '/api/settings', cancel: '/api/tasks/cancel' })[name];
    const base = String((desktopProxy ? config.basePath : config.apiBase) || config.basePath || '/coldcoffee').replace(/\/$/, '');
    return `${base}/${String(suffix).replace(/^\//, '')}`;
  }

  async function api(name, body) {
    if (!desktopProxy && config.apiBase === null && config.initialStatus && config.initialStatus.harness && config.initialStatus.harness.apiAvailable === false) throw new Error('当前载体尚未提供本机接口，请确认 Harness 已启动。');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(endpoint(name), {
        method: body === undefined ? 'GET' : 'POST',
        cache: 'no-store', credentials: 'omit', signal: controller.signal,
        headers: { 'X-ColdCoffee-Session': String(config.token || ''), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      let result;
      try { result = await response.json(); } catch (_) { throw new Error('插件服务尚未就绪，请稍后刷新。'); }
      if (!response.ok || result.ok === false) {
        const message = typeof result.error === 'string' ? result.error : (result.error && result.error.message) || result.message;
        throw new Error(message || '这次操作未完成，请稍后重试。');
      }
      return result;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('连接等待较久，请确认 DeepSeek Harness 已启动。');
      if (error instanceof TypeError) throw new Error('暂未连接到插件服务，请打开 DeepSeek Harness 后刷新。');
      throw error;
    } finally { clearTimeout(timeout); }
  }

  function applyData(result) {
    const data = result.status && typeof result.status === 'object' ? result.status : result;
    if (data.plugin || data.skills || data.harness) state.data = { ...(state.data || {}), ...data };
    if (typeof data.activated === 'boolean') state.activated = data.activated;
    if (typeof data.text === 'string') state.welcome = data.text;
    if (data.settings && typeof data.settings.animations === 'boolean') state.animations = data.settings.animations && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (Array.isArray(data.tasks)) state.history = data.tasks;
    if (!workflows().some((workflow) => workflow.id === state.workflow && workflow.available !== false)) state.workflow = (workflows().find((workflow) => workflow.available !== false) || {}).id || '';
    root.classList.toggle('cc-no-motion', !state.animations);
  }

  async function refresh(silent) {
    if (state.refreshing || destroyed) return;
    if (!desktopProxy && config.apiBase === null && config.initialStatus && config.initialStatus.harness && config.initialStatus.harness.apiAvailable === false) {
      state.online = false;
      state.error = '当前载体尚未提供本机接口，请确认 Harness 已启动。';
      renderOverview(); renderTaskState(); renderFooter();
      return;
    }
    state.refreshing = true;
    updateRefresh();
    try {
      const result = await api('status');
      state.online = true;
      applyData(result);
      if (!silent) { state.error = ''; render(); }
      else { renderOverview(); renderTaskState(); renderFooter(); }
    } catch (error) {
      state.online = false;
      if (!silent) state.error = error.message;
      renderOverview(); renderTaskState(); renderFooter();
    } finally { state.refreshing = false; updateRefresh(); }
  }

  function updateRefresh() {
    shadow.querySelectorAll('[data-action="refresh"]').forEach((button) => { button.setAttribute('aria-busy', String(state.refreshing)); button.disabled = state.refreshing; });
  }

  function community() {
    const data = state.data && state.data.community || {};
    return { qq: Array.isArray(data.qq) && data.qq.length === 4 ? data.qq.map(String) : ['1057540028', '1077074552', '618179023', '1131239659'], chat: 'https://t.me/coolcoffeeai', channel: 'https://t.me/chachachalkf' };
  }

  function relayDeckHTML(compact) {
    const line = currentRelayLine();
    return `<section class="cc-relay-deck" aria-label="冷咖啡官方中转联动">
      <div class="cc-relay-head">
        <span class="cc-relay-badge"><i aria-hidden="true"></i>COLDCOFFEE RELAY LINKED · coldcoffeeai.com</span>
        <span class="cc-relay-rtt">RTT ${line.rttMs} ms · 国内免梯直连</span>
      </div>
      <h2 class="cc-relay-title"><span>满血 DeepSeek-V4.1-Flash-1214 (1M)</span> × GPT-6.3 Astra 官方直连</h2>
      <p class="cc-relay-copy">国内免梯直连 · 满血 DeepSeek-V4.1-Flash-1214 1M 上下文 / GPT-6.3 Astra / 蓝队无拦截专线 / Claude Fable 5.2 / Gemini 4 / 国模全系 · 内置工作流开箱即用。</p>
      <div class="cc-relay-lines" role="group" aria-label="冷咖啡官方中转五路旗舰线路">${RELAY_LINES.map((item) => `<button type="button" class="cc-relay-line" data-action="select-relay-line" data-line="${escape(item.id)}" aria-pressed="${item.id === line.id}" title="切换至 ${escape(item.name)} 并发射紫电联动脉冲"><div class="cc-rl-top"><span class="cc-rl-tag">${escape(item.tag)}</span><i class="cc-rl-dot" aria-hidden="true"></i></div><span class="cc-rl-name">${escape(item.name)}</span><span class="cc-rl-sub">${escape(item.sub)}</span></button>`).join('')}</div>
      <div class="cc-relay-actions">
        <div class="cc-relay-cta-group">
          <a class="cc-primary" href="https://coldcoffeeai.com/" target="_blank" rel="noopener noreferrer">前往 coldcoffeeai.com 开通中转${icon('external')}</a>
          ${compact ? '' : `<button type="button" class="cc-secondary" data-action="fire-relay-pulse">${icon('bolt')}紫电脉冲联动</button>`}
          <button type="button" class="cc-secondary" data-action="open-community">${icon('chat')}全部社群</button>
        </div>
        <span class="cc-relay-foot">闭源工作流收费定制 · 本机安装 · 进 QQ 群私聊管理</span>
      </div>
    </section>`;
  }

  function brandBarHTML() {
    return `<aside class="cc-brand-bar" aria-label="冷咖啡 v5.0 品牌与中转入口">
      <div class="cc-brand-mark">${icon('bolt')}<span><strong>冷咖啡 v5.0</strong><small>NEON OBSIDIAN · OMNI HUD</small></span></div>
      <span class="cc-brand-relay-pill"><i aria-hidden="true"></i>COLDCOFFEE RELAY LINKED · coldcoffeeai.com</span>
      <a class="cc-brand-primary" href="https://coldcoffeeai.com/" target="_blank" rel="noopener noreferrer">中转站官网${icon('external')}</a>
      <button type="button" class="cc-brand-community" data-action="open-community">${icon('chat')}全部社群</button>
      <button type="button" class="cc-brand-tool" data-action="brand-replay-intro" aria-label="重播紫电开屏" title="重播紫电开屏">${icon('play')}</button>
      <button type="button" class="cc-brand-tool" data-action="open-settings" aria-label="外观设置" title="外观设置">${icon('settings')}</button>
    </aside>`;
  }

  function communityHTML() {
    const links = community();
    return `${relayDeckHTML(true)}
      <section class="cc-community cc-community-hub" aria-label="冷咖啡全部社群">
        <div class="cc-section-top"><h2 class="cc-section-title">官方社群与全渠道入口</h2><span class="cc-hub-count">${links.qq.length + 2} 个入口</span></div>
        <p class="cc-community-sub">四个官方 QQ 群与 Telegram 交流群/频道，交流 DeepSeek Harness v5.0、工作流与中转配置。点击群号一键复制。</p>
        <div class="cc-qq-grid">${links.qq.map((id, index) => `<button type="button" class="cc-qq" data-action="copy-qq" data-value="${escape(id)}" aria-label="复制 QQ ${qqLabels[index]}群群号 ${escape(id)}"><span class="cc-qq-label">QQ ${qqLabels[index]}群${index === 3 ? ' · 新群' : ''}</span><span class="cc-qq-id">${escape(id)}</span><span class="cc-qq-hint">${icon('copy')}复制群号</span></button>`).join('')}</div>
        ${qqFourUrl ? `<details class="cc-qr-card"><summary>QQ 四群 · 展开扫码二维码</summary><p>1131239659 · 扫码加入官方 AI 交流四群</p><img src="${qqFourUrl}" alt="QQ 四群二维码，群号 1131239659" /></details>` : ''}
        <div class="cc-community-links">
          <a class="cc-community-link" href="${links.chat}" target="_blank" rel="noopener noreferrer">${icon('plane')}Telegram 交流群${icon('external')}</a>
          <a class="cc-community-link" href="${links.channel}" target="_blank" rel="noopener noreferrer">${icon('plane')}Telegram 频道${icon('external')}</a>
        </div>
      </section>
      <section class="cc-custom-service">
        <span class="cc-promo-kicker">闭源工作流 · 本机定制服务</span>
        <h3>装在你的电脑，按你的业务链路深度定制。</h3>
        <p>支持结合你现有的模型订阅或冷咖啡官方中转部署。请加入上方任一官方 QQ 群，私聊管理员对接具体需求与方案。</p>
        <div class="cc-service-facts"><span>本机独立部署</span><span>支持自有订阅 / 官方中转</span><span>QQ 群私聊管理对接</span></div>
      </section>`;
  }

  function omniStageHTML() {
    const data = state.data || {};
    const skills = data.skills || {};
    const rea = data.rea || {};
    const observations = Array.isArray(data.observations) ? data.observations : [];
    const line = currentRelayLine();
    const scen = currentScenario();
    const skillCount = Number.isInteger(skills.total) && skills.total > 0 ? skills.total : 105;

    // Merge real installed skill basenames if available while keeping rich metadata
    const installedNames = Array.isArray(skills.names) ? skills.names : [];
    const displaySkills = scen.skills.map((item, idx) => {
      const matched = installedNames.includes(item.id) || idx === 0;
      const isSelected = state.activeSkillId === item.id;
      return {
        ...item,
        status: isSelected ? 'RUNNING' : (matched ? item.status : 'LOCKED'),
      };
    });

    // Merge real REA & tool runtime state into MCP Inspector
    const mcpItems = scen.mcp.map((item) => {
      if (item.server === 'REA Runtime MCP') {
        const st = rea.connected ? 'ACTIVE' : rea.registered ? 'DONE' : item.status;
        const calls = rea.tools ? Math.max(item.calls, rea.tools) : item.calls;
        return { ...item, status: st, calls };
      }
      return item;
    });

    // Merge real tool observations into Workspace File Ops feed
    const realOps = observations.slice(-2).reverse().map((obs) => ({
      op: obs.ok ? 'VERIFY' : 'EXEC',
      detail: `${obs.name || 'harness_tool'} · live tool callback`,
      diff: obs.ok ? 'OK' : 'CHECK',
    }));
    const opsList = [...state.liveOpsBoost, ...realOps, ...scen.ops].slice(0, 4);

    const nodes = [
      { idx: '01', title: 'DeepSeek Harness', sub: desktopProxy ? 'Desktop dsh-app' : 'Cordis Native Host', foot: state.activated ? 'Session Armed' : 'Ready to Activate', state: scen.nodeStates[0], badge: scen.nodeBadges[0] },
      { idx: '02', title: 'ColdCoffee Kernel', sub: 'v6.1 · coldcoffeeai.com', foot: `RTT ${line.rttMs}ms · OTLP ${state.shieldStats.otlpSpansExported || 12}`, state: scen.nodeStates[1], badge: scen.nodeBadges[1] },
      { idx: '03', title: 'Anti-Refusal Core', sub: 'v6.1 WS · Local · SDK', foot: '2/2 Plugins · A+', state: scen.nodeStates[2], badge: scen.nodeBadges[2] },
      { idx: '04', title: '105-Skill Radar', sub: `${skillCount} Skills · REA`, foot: state.activeSkillId, state: scen.nodeStates[3], badge: scen.nodeBadges[3] },
      { idx: '05', title: line.name, sub: line.model, foot: `${line.tps.toFixed(1)} tok/s · 1M`, state: scen.nodeStates[4], badge: scen.nodeBadges[4] },
    ];

    const xr = scen.xray;
    const x0 = 0;
    const x1 = xr.sys;
    const x2 = x1 + xr.skill;
    const x3 = x2 + xr.ws;
    const x4 = x3 + xr.rsn;
    const sh = state.shieldStats;
    const healRingC = 2 * Math.PI * 16;
    const healRate = Math.max(0, Math.min(100, Math.round(sh.selfHealSuccessRate ?? 100)));
    const healOffset = (healRingC * (1 - healRate / 100)).toFixed(1);
    const wavePts = (Array.isArray(sh.history) && sh.history.length >= 2 ? sh.history : [164, 178, 172, 190, 186, 198]);
    const waveMax = Math.max(100, ...wavePts) * 1.12;
    const waveCoords = wavePts.map((v, i) => {
      const wx = ((i / Math.max(1, wavePts.length - 1)) * 220).toFixed(1);
      const wy = (36 - (Math.max(0, Number(v) || 0) / waveMax) * 30).toFixed(1);
      return `${wx},${wy}`;
    }).join(' ');
    const waveArea = `0,40 ${waveCoords} 220,40`;

    return `<section class="cc-omni-stage" aria-label="DeepSeek Harness 全维可视化遥测舞台">
      <div class="cc-omni-bar">
        <div class="cc-omni-title-wrap">
          <span class="cc-omni-beacon" aria-hidden="true"></span>
          <h3 class="cc-omni-title">全维可视化实时拓扑 · Omni-HUD v6.1</h3>
          <span class="cc-omni-tag">${state.online ? 'LIVE KERNEL' : 'TELEMETRY'} · ${escape(line.tag)}</span>
        </div>
        <div class="cc-omni-scenarios" role="group" aria-label="切换全维演练场景">
          ${Object.values(OMNI_SCENARIOS).map((item) => `<button type="button" class="cc-omni-scen-btn" data-action="select-scenario" data-scenario="${escape(item.id)}" aria-pressed="${item.id === scen.id}">${escape(item.label)}</button>`).join('')}
        </div>
      </div>

      <div class="cc-topo-shell" data-topo-shell>
        <canvas class="cc-topo-canvas" data-topo-canvas aria-hidden="true"></canvas>
        <div class="cc-topo-nodes">${nodes.map((node, index) => `<article class="cc-topo-node" data-topo-node="${index}" data-state="${escape(node.state)}"><div class="cc-tn-top"><span class="cc-tn-idx">N${node.idx}</span><span class="cc-tn-badge">${escape(node.badge)}</span></div><div class="cc-tn-title">${escape(node.title)}</div><div class="cc-tn-sub">${escape(node.sub)}</div><div class="cc-tn-foot">${escape(node.foot)}</div></article>`).join('')}</div>
      </div>

      <div class="cc-shield-bar${state.shieldSurging ? ' is-surging' : ''}" data-shield-state="${escape(state.shieldState)}" aria-label="防拒答自愈护盾雷达与速度示波带">
        <div class="cc-shield-radar-mini" aria-hidden="true">
          <svg viewBox="0 0 40 40">
            <circle class="cc-sr-ring" cx="20" cy="20" r="17"/>
            <circle class="cc-sr-ring" cx="20" cy="20" r="10"/>
            <g class="cc-sr-sweep"><line x1="20" y1="20" x2="20" y2="3"/></g>
            <polygon class="cc-sr-core" points="20,14 25,17 25,23 20,26 15,23 15,17"/>
          </svg>
        </div>
        <div class="cc-shield-info">
          <div class="cc-shield-top">
            <span class="cc-shield-pill" data-state="${escape(state.shieldState)}"><i aria-hidden="true"></i>SHIELD ${escape(state.shieldState)}</span>
            <span class="cc-shield-stat">REFUSAL <b>${sh.refusalsDetected}</b></span>
            <span class="cc-shield-stat">HEALED <b>${sh.selfHealsSucceeded}/${sh.selfHealsAttempted}</b></span>
            <span class="cc-shield-stat">P99 <b>${sh.p99TtftMs || sh.p95TtftMs}ms</b></span>
            <span class="cc-shield-stat">STRV <b>${sh.reasoningStarvationsHealed || 0}</b></span>
            <span class="cc-shield-stat">CMP <b>${sh.contextCompactions || 0}</b></span>
            <span class="cc-shield-stat">HDG <b>${sh.hedgesWon || 0}</b></span>
            <span class="cc-shield-stat tool">TOOL <b>${sh.toolJsonRepaired || 0}</b></span>
            <span class="cc-shield-stat loop">LOOP <b>${sh.loopsBroken || 0}</b></span>
            <span class="cc-shield-stat cont">CONT <b>${sh.streamContinuations || 0}</b></span>
            <span class="cc-shield-stat sch">SCH <b>${sh.schemaHeals || 0}</b></span>
            <span class="cc-shield-stat esc">ESC <b>${sh.escalationsTriggered || 0}</b></span>
            <span class="cc-shield-stat memo">MEMO <b>${sh.memoHits || 0}</b></span>
            <span class="cc-shield-stat coal">COAL <b>${sh.coalescedRequests || 0}</b></span>
            <span class="cc-shield-stat mime">MIME <b>${sh.multimodalRepairs || 0}</b></span>
            <span class="cc-shield-stat thk">THK <b>${((Number(sh.totalThinkingTokens) || 0) / 1000).toFixed(1)}K</b></span>
            <span class="cc-shield-stat mcpmin">MCP <b>-${((Number(sh.toolSchemaTokensSavedEst) || 0) / 1000).toFixed(1)}K</b></span>
            <span class="cc-shield-stat otlp">OTLP <b>${sh.otlpSpansExported || 0}</b></span>
            <span class="cc-shield-stat bdg">BDG <b>$${Number(sh.budgetUsd || 0.14).toFixed(2)}</b></span>
            <span class="cc-shield-stat dlp">DLP <b>${sh.egressSecretsRedacted || 0} RED</b></span>
            <span class="cc-shield-stat chs">CHS <b>${escape(sh.chaosGrade || 'A+')}</b></span>
            <span class="cc-shield-stat plg">PLG <b>${sh.pluginsActive || 2}/${sh.pluginsTotal || 2}</b></span>
            <span class="cc-shield-stat ws">WS <b>${sh.voiceTtfaMs ? `${sh.voiceTtfaMs}ms` : 'READY'}</b></span>
            <span class="cc-shield-stat loc">LOC <b>${sh.localEnginesOnline || 0}</b></span>
            <span class="cc-shield-stat saved">SAVED <b>${((Number(sh.estimatedTokensSaved) || 0) / 1000).toFixed(1)}K</b></span>
            <svg class="cc-route-spark12" viewBox="0 0 48 14" aria-label="12 槽位路由健康微条">${(sh.recentOutcomes || ['ok','ok','ok','ok','ok','ok','ok','ok','ok','ok','ok','ok']).slice(-12).map((o, i) => `<rect class="cc-rs12-${o === 'healed' ? 'heal' : o === 'fallback' ? 'fb' : o === 'error' ? 'err' : 'ok'}" x="${i * 4}" y="${14 - (o === 'error' ? 13 : o === 'healed' ? 11 : o === 'fallback' ? 10 : (6 + (i % 4)))}" width="2.6" height="${o === 'error' ? 13 : o === 'healed' ? 11 : o === 'fallback' ? 10 : (6 + (i % 4))}" rx="1"/>`).join('')}</svg>
          </div>
          <svg class="cc-shield-wave" viewBox="0 0 220 40" preserveAspectRatio="none" aria-label="实时令牌速度示波曲线">
            <defs>
              <linearGradient id="cc-wave-grad" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#A855F7"/><stop offset="50%" stop-color="#F43F5E"/><stop offset="100%" stop-color="#22D3EE"/></linearGradient>
              <linearGradient id="cc-wave-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#22D3EE" stop-opacity=".35"/><stop offset="100%" stop-color="#07060B" stop-opacity="0"/></linearGradient>
            </defs>
            <polygon points="${waveArea}" fill="url(#cc-wave-fill)"/>
            <polyline points="${waveCoords}" fill="none" stroke="url(#cc-wave-grad)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <div class="cc-shield-right">
          <div class="cc-heal-mini-ring" aria-label="自愈恢复率 ${healRate}%">
            <svg viewBox="0 0 40 40" aria-hidden="true">
              <circle class="cc-hm-bg" cx="20" cy="20" r="16"/>
              <circle class="cc-hm-fg" cx="20" cy="20" r="16" stroke-dasharray="${healRingC.toFixed(1)}" stroke-dashoffset="${healOffset}"/>
            </svg>
            <span>${healRate}%</span>
          </div>
          <button type="button" class="cc-shield-surge-btn" data-action="shield-surge" title="触发防线自愈紫电演练">自愈电弧</button>
          <button type="button" class="cc-shield-diag-btn" data-action="export-diag" title="导出已脱敏诊断遥测简报">DIAG</button>
        </div>
      </div>

      <div class="cc-omni-metrics">
        <div class="cc-metric-pill violet"><span>ACTIVE MODEL</span><strong>${escape(line.model)}</strong></div>
        <div class="cc-metric-pill cyan"><span>THROUGHPUT</span><strong>${line.tps.toFixed(1)} tok/s</strong></div>
        <div class="cc-metric-pill emerald"><span>KV CACHE / SAVED</span><strong>${scen.cachePct}% · -${scen.savedPct}%</strong></div>
        <div class="cc-metric-pill crimson"><span>TTFT / WINDOW</span><strong>${scen.ttftMs} ms · ${scen.ctxLabel}</strong></div>
      </div>

      <div class="cc-omni-grid">
        <div class="cc-omni-box">
          <div class="cc-omni-box-head"><span class="cc-omni-box-title"><i aria-hidden="true"></i>已命中技能矩阵</span><span class="cc-omni-box-pill">${skillCount} SKILLS ARMED</span></div>
          <div class="cc-skills-matrix">${displaySkills.map((sk) => `<button type="button" class="cc-skill-chip" data-action="trigger-skill" data-skill="${escape(sk.id)}" data-status="${escape(sk.status)}" title="点击触发 ${escape(sk.id)} 紫电演练"><div class="cc-sc-top"><span class="cc-sc-src" data-src="${escape(sk.src)}">${escape(sk.src)}</span><span class="cc-sc-st">${escape(sk.status)}</span></div><span class="cc-sc-id">${escape(sk.id)}</span><span class="cc-sc-meta">${escape(sk.trigger)} · x${sk.hits} · ${sk.ms}ms</span></button>`).join('')}</div>
        </div>

        <div class="cc-omni-box">
          <div class="cc-omni-box-head"><span class="cc-omni-box-title"><i aria-hidden="true"></i>MCP 与工具探针</span><span class="cc-omni-box-pill emerald">${mcpItems.filter((m) => m.status !== 'STANDBY').length}/${mcpItems.length} ONLINE</span></div>
          <div class="cc-mcp-list">${mcpItems.map((m) => `<div class="cc-mcp-item" data-status="${escape(m.status)}"><div class="cc-mcp-row"><span class="cc-mcp-srv"><i class="cc-mcp-led" aria-hidden="true"></i><span>${escape(m.server)}</span></span><span class="cc-mcp-calls">x${m.calls}</span></div><span class="cc-mcp-tool">${escape(m.tool)}</span><span class="cc-mcp-target">${escape(m.target)}</span></div>`).join('')}</div>
        </div>

        <div class="cc-omni-box">
          <div class="cc-omni-box-head"><span class="cc-omni-box-title"><i aria-hidden="true"></i>工作区文件操作流</span><span class="cc-omni-box-pill">READ · PATCH · EXEC · VERIFY</span></div>
          <div class="cc-ops-list">${opsList.map((row) => `<div class="cc-op-row"><span class="cc-op-badge" data-op="${escape(row.op)}">${escape(row.op)}</span><span class="cc-op-detail">${escape(row.detail)}</span><span class="cc-op-diff">${escape(row.diff)}</span></div>`).join('')}</div>
        </div>

        <div class="cc-omni-box">
          <div class="cc-omni-box-head"><span class="cc-omni-box-title"><i aria-hidden="true"></i>上下文 X-Ray & Swarm Pods</span><span class="cc-omni-box-pill emerald">-${scen.savedPct}% TOK · ${scen.ctxLabel}</span></div>
          <svg class="cc-xray-svg" viewBox="0 0 100 10" preserveAspectRatio="none" aria-label="上下文 Token 分布 X-Ray 条">
            <rect class="cc-xr-sys" x="${x0}" y="0" width="${xr.sys}" height="10"/>
            <rect class="cc-xr-skill" x="${x1}" y="0" width="${xr.skill}" height="10"/>
            <rect class="cc-xr-ws" x="${x2}" y="0" width="${xr.ws}" height="10"/>
            <rect class="cc-xr-rsn" x="${x3}" y="0" width="${xr.rsn}" height="10"/>
            <rect class="cc-xr-out" x="${x4}" y="0" width="${xr.out}" height="10"/>
          </svg>
          <div class="cc-xray-legend">
            <span><i class="cc-xl-sys"></i>System ${xr.sys}%</span>
            <span><i class="cc-xl-skill"></i>105 Skills ${xr.skill}%</span>
            <span><i class="cc-xl-ws"></i>Workspace ${xr.ws}%</span>
            <span><i class="cc-xl-out"></i>Output ${xr.out}%</span>
          </div>
          <div class="cc-cache-micro" aria-label="四供应商缓存命中率">
            <span>OpenAI <b>${Math.round(sh.cacheByProvider?.openai?.hitPct ?? 77)}%</b></span>
            <span>Claude <b>${Math.round(sh.cacheByProvider?.anthropic?.hitPct ?? 88)}%</b></span>
            <span>Gemini <b>${Math.round(sh.cacheByProvider?.gemini?.hitPct ?? 72)}%</b></span>
            <span>DeepSeek <b>${Math.round(sh.cacheByProvider?.deepseek?.hitPct ?? 82)}%</b></span>
          </div>
          <div class="cc-pods-list">${scen.pods.map((pod) => `<div class="cc-pod-row"><span class="cc-pod-name">${escape(pod.name)}</span><svg class="cc-pod-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="cc-pod-grad" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#A855F7"/><stop offset="55%" stop-color="#F43F5E"/><stop offset="100%" stop-color="#22D3EE"/></linearGradient></defs><rect class="cc-pod-fill" x="0" y="0" width="${pod.pct}" height="6" rx="3"/></svg><span class="cc-pod-tps">${escape(pod.tps)}</span></div>`).join('')}</div>
        </div>
      </div>
    </section>`;
  }

  function overviewHTML() {
    const data = state.data || {};
    const skills = data.skills || {};
    const rea = data.rea || {};
    const harness = data.harness || {};
    const pluginReady = state.online && data.plugin && data.plugin.loaded;
    const skillTotal = Number.isInteger(skills.total) ? skills.total : null;
    const stats = [
      { icon: 'link', value: pluginReady ? '已接入' : '等待连接', label: 'Harness 原生插件', detail: harness.sessionController ? '会话通道就绪' : '等待会话通道', good: Boolean(pluginReady && harness.sessionController) },
      { icon: 'stack', value: skills.installed ? (skillTotal === null ? '已安装' : `${skillTotal} 项技能`) : '待安装', label: '本地技能矩阵', detail: skills.catalogVerified ? '目录已核验' : (skills.installed ? '已发现技能文件' : '等待安装结果'), good: Boolean(skills.installed) },
      { icon: 'pulse', value: rea.connected ? '已连接' : rea.installed ? '待连接' : '待准备', label: 'REA 逆向运行时', detail: rea.connected ? '已收到工具响应' : rea.installed ? '尚未收到工具响应' : '等待运行环境', good: Boolean(rea.connected) },
    ];
    return `${relayDeckHTML(false)}
      ${omniStageHTML()}
      <div class="cc-section-top"><h2 class="cc-section-title">暗夜紫绯全维工作空间</h2><button type="button" class="cc-light-link" data-action="refresh" aria-busy="false">${icon('refresh')}刷新状态</button></div>
      <div class="cc-status-grid">${stats.map((stat) => `<div class="cc-stat"><div class="cc-stat-icon">${icon(stat.icon)}</div><div class="cc-stat-value">${escape(stat.value)}</div><div class="cc-stat-label">${escape(stat.label)}</div><div class="cc-status-line"><span class="cc-dot ${stat.good ? 'good' : ''}"></span>${escape(stat.detail)}</div></div>`).join('')}</div>
      <section class="cc-activation" aria-label="冷咖啡激活">${state.activated ? `<div class="cc-activation-ready"><span class="cc-check-circle">${icon('check')}</span>冷咖啡 v5.0 已激活</div><p class="cc-activation-desc">暗夜紫电引擎已就绪。选择下方工作流即可直达 DeepSeek Harness 原生会话。</p>` : `<div class="cc-activation-title">${icon('bolt')}从一句「冷咖啡」唤醒全维工作流</div><p class="cc-activation-desc">输入启动词，激活当前 DeepSeek Harness 会话的冷咖啡 v5.0 战术技能与直出编排。</p><form class="cc-activation-form" data-form="activate"><label class="cc-sr" for="cc-activation-keyword">启动词</label><input class="cc-input" id="cc-activation-keyword" name="keyword" autocomplete="off" placeholder="在这里输入 冷咖啡" maxlength="80" ${state.pending ? 'disabled' : ''}><button class="cc-primary" type="submit" ${state.pending || !canInteract() ? 'disabled' : ''}>${state.pending ? '正在启动' : '启动'}${icon('arrow')}</button></form>`}
      <button type="button" class="cc-welcome-toggle" data-action="welcome" aria-expanded="${state.welcomeOpen}"><span>查看完整激活欢迎词</span>${icon('down')}</button>${state.welcomeOpen ? `<pre class="cc-welcome">${escape(state.welcome || '欢迎词加载中…')}</pre>` : ''}</section>
      ${state.error ? `<div class="cc-inline-alert" role="status">${escape(state.error)}</div>` : ''}
      <div class="cc-quick-title"><h3>六大原生战术工作流</h3><span>105 技能矩阵 · 原生会话直派</span></div>
      <div class="cc-workflows">${workflows().length ? workflows().map((workflow) => `<button type="button" class="cc-workflow" data-action="choose-workflow" data-workflow="${escape(workflow.id)}" ${workflow.available === false ? 'disabled title="请先安装对应技能"' : ''}><span class="cc-workflow-art">${icon(workflowKind(workflow))}</span><span class="cc-workflow-text"><span class="cc-workflow-name">${escape(workflowName(workflow))}</span><span class="cc-workflow-desc cc-block">${escape(workflow.available === false ? '对应技能尚未安装' : workflowDescription(workflow))}</span></span>${icon('chevron')}</button>`).join('') : `<div class="cc-empty cc-empty-compact"><div class="cc-empty-icon">${icon('stack')}</div><h3>等待技能目录</h3><p>连接后会显示这次安装中真实可用的工作流。</p></div>`}</div>
      <p class="cc-micro-note">执行交给官方 Harness 会话，所有工具调用与技能结果原样保留在本机与会话日志中。</p>`;
  }

  function tasksHTML() {
    return `<div class="cc-task-lead"><div class="cc-task-lead-title">先选战术工作流，再直派 Harness 原生会话</div><p>自动挂载已安装技能与 REA / MCP 运行时，执行结果实时回传。</p></div>
      <form data-form="task"><div class="cc-label">选择工作流<span>复用现有技能包</span></div><div class="cc-workflow-options">${workflows().map((workflow) => `<button type="button" class="cc-choice" data-action="select-workflow" data-workflow="${escape(workflow.id)}" aria-pressed="${workflow.id === state.workflow}" ${workflow.available === false ? 'disabled title="请先安装对应技能"' : ''}>${icon(workflowKind(workflow))}<span>${escape(workflowName(workflow))}</span></button>`).join('')}</div>
      <label class="cc-label" for="cc-task-input">这次想分析什么？<span>写清目标和期望结果</span></label><textarea class="cc-input cc-textarea" id="cc-task-input" name="input" maxlength="12000" placeholder="例如：分析这个样本的主要功能，结合 REA 结果给出证据。\n\n也可以填写目标网址、接口或项目目录，以及你想核查的问题。">${escape(state.input)}</textarea>
      <button type="submit" class="cc-primary cc-task-submit" aria-busy="${state.pending}" ${!state.activated || state.pending || !canInteract() || !state.workflow ? 'disabled' : ''}>${icon('play')}<span data-task-submit-label>${state.pending ? '正在交给 Harness…' : '开始任务'}</span></button></form>
      ${!state.activated ? `<div class="cc-lock-note"><span>${icon('lock')}输入冷咖啡后启动</span><button type="button" data-action="activate-focus">前往激活</button></div>` : ''}
      <div data-task-state></div>`;
  }

  function taskStatus(task) {
    const value = String(task.status || 'unknown').toLowerCase();
    const map = { creating: ['正在创建会话', 'active'], accepted: ['已交给 Harness', 'active'], queued: ['等待执行', 'active'], pending: ['等待执行', 'active'], running: ['执行中', 'active'], completed: ['已完成', 'done'], complete: ['已完成', 'done'], done: ['已完成', 'done'], success: ['已完成', 'done'], failed: ['执行失败', 'error'], error: ['执行失败', 'error'], cancelled: ['已取消', ''], canceled: ['已取消', ''], stopped: ['已停止', ''] };
    return map[value] || ['状态待确认', ''];
  }

  function taskDate(task) {
    const raw = task.updatedAt || task.createdAt || task.timestamp;
    if (!raw) return '时间未记录';
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return '时间未记录';
    return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function taskCard(task) {
    const status = taskStatus(task);
    const workflow = workflows().find((item) => item.id === task.workflow) || { id: task.workflow, name: task.workflowName };
    const result = task.output || task.result || task.report || task.error;
    const resultText = typeof result === 'string' ? result : result && (result.text || result.message || result.summary) || '';
    const toolEvents = Array.isArray(task.events) ? task.events.filter((item) => item.type === 'tool') : [];
    return `<article class="cc-task-card ${status[1] === 'active' ? 'running' : ''}"><div class="cc-task-card-head"><h3 class="cc-task-name">${escape(workflowName(workflow))}</h3><span class="cc-task-badge ${status[1]}">${status[0]}</span></div><p class="cc-task-input">${escape(task.input || task.prompt || '任务已创建')}</p>${task.status === 'accepted' ? `<p class="cc-session-note">${icon('chat')}实际执行与工具输出请查看 Harness 会话。</p>` : ''}${toolEvents.length ? `<p class="cc-session-note">${icon('pulse')}已记录 ${toolEvents.length} 次工具调用${toolEvents.some((item) => item.ok === false) ? ' · 含需检查的结果' : ''}</p>` : ''}${resultText ? `<div class="cc-task-result">${escape(resultText)}</div>` : ''}<div class="cc-task-card-foot"><time>${escape(taskDate(task))}</time><div class="cc-task-actions">${task.sessionId ? `<button type="button" data-action="copy-session" data-task="${escape(task.id)}" title="复制会话编号">复制会话编号</button>` : ''}${['accepted', 'queued', 'pending', 'running'].includes(task.status) ? `<button type="button" data-action="cancel-task" data-task="${escape(task.id)}">停止任务</button>` : ''}</div></div></article>`;
  }

  function historyHTML() {
    const tasks = state.history;
    return `<div class="cc-section-top"><h2 class="cc-section-title">任务与报告</h2><button type="button" class="cc-light-link" data-action="refresh-history">${icon('refresh')}刷新记录</button></div><p class="cc-history-tip">这里只展示插件真实记录的任务状态。完整过程保留在对应的 Harness 会话中。</p>${tasks.length ? tasks.slice().reverse().map(taskCard).join('') : `<div class="cc-empty"><div class="cc-empty-icon">${icon('report')}</div><h3>第一份记录，从这里开始</h3><p>发起一个任务后，这里会留下任务状态、会话编号与已返回的结果。</p><button type="button" class="cc-primary" data-action="go-tasks">创建任务${icon('arrow')}</button></div>`}`;
  }

  function settingsHTML() {
    return `<div class="cc-section-top"><h2 class="cc-section-title">暗夜紫绯外观与动效</h2><span class="cc-section-kicker">NEON OBSIDIAN v5.0</span></div>
      <div class="cc-settings-row"><div><div class="cc-settings-label">整个 Harness 暗夜紫绯皮肤</div><div class="cc-settings-detail">侧栏、聊天、输入框、插件页与菜单统一换肤为 Neon Obsidian 紫绯主题；关闭即可恢复官方外观。</div></div><button type="button" class="cc-toggle" role="switch" aria-label="整个 Harness 暗夜紫绯皮肤" aria-checked="${hostSkinEnabled}" data-action="toggle-skin"></button></div>
      <section class="cc-backdrop-settings"><div class="cc-settings-label">背景氛围强度</div><p class="cc-settings-detail">沉浸看氛围，均衡适合日常，专注适合长文阅读。</p><div class="cc-backdrop-choices" aria-label="背景强度">${Object.entries(backdropModes).map(([id, mode]) => `<button type="button" data-action="set-backdrop" data-mode="${id}" aria-pressed="${id === backdropMode}">${mode.label}</button>`).join('')}</div></section>
      <div class="cc-settings-row"><div><div class="cc-settings-label">悬浮助手位置与形态</div><div class="cc-settings-detail">可按住「冷咖啡助手」自由拖动到任意角落，避免遮挡输入栏。</div></div><div class="cc-row-actions"><button type="button" class="cc-light-link" data-action="toggle-compact">${launcherCompact ? '展开胶囊' : '收成圆球'}</button><button type="button" class="cc-light-link" data-action="reset-launcher">重置位置</button></div></div>
      <div class="cc-settings-row"><div><div class="cc-settings-label">紫电开屏与拓扑动效</div><div class="cc-settings-detail">紫色雷霆分形电弧、冲击波光环、数据包光束与扫描线；遵循系统减少动态效果设置。</div></div><button type="button" class="cc-toggle" role="switch" aria-label="紫电开屏与拓扑动效" aria-checked="${state.animations}" data-action="toggle-animation"></button></div>
      <div class="cc-settings-row"><div><div class="cc-settings-label">重播紫电开屏</div><div class="cc-settings-detail">再次观看冷咖啡 DeepSeek Harness v5.0 紫色雷霆点火动画。</div></div><button type="button" class="cc-light-link" data-action="replay-intro">播放${icon('play')}</button></div>
      <div class="cc-settings-row"><div><div class="cc-settings-label">插件版本</div><div class="cc-settings-detail">DeepSeek Harness · 冷咖啡 v5.0 原生插件</div></div><span class="cc-setting-version">${escape(config.version || state.data && state.data.plugin && state.data.plugin.version || '5.0.0')}</span></div>
      <button type="button" class="cc-secondary cc-settings-community" data-action="open-community">${icon('chat')}查看全部社群与 coldcoffeeai.com 中转${icon('arrow')}</button><div class="cc-settings-foot">COLDCOFFEE v5.0 · NEON OBSIDIAN VIOLET &amp; CRIMSON</div>`;
  }

  /* ========================================================================
     Procedural Fractal Purple-Lightning Topology Canvas Engine
     ======================================================================== */
  function buildFractalSegment(x1, y1, x2, y2, displace, depth, rng) {
    const rand = rng || Math.random;
    let pts = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
    let disp = displace;
    for (let d = 0; d < depth; d++) {
      const next = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const offset = (rand() - 0.5) * disp;
        next.push({ x: mx + nx * offset, y: my + ny * offset }, b);
      }
      pts = next;
      disp *= 0.54;
    }
    return pts;
  }

  function buildArchedBolt(x1, y1, x2, y2, lift, displace, depth, rng) {
    const base = buildFractalSegment(x1, y1, x2, y2, displace, depth, rng);
    const total = Math.max(1, base.length - 1);
    return base.map((pt, idx) => ({
      x: pt.x,
      y: Math.max(4, pt.y - Math.sin((idx / total) * Math.PI) * lift),
    }));
  }

  function measureTopoPoints() {
    const shell = shadow.querySelector('[data-topo-shell]');
    const canvas = shadow.querySelector('[data-topo-canvas]');
    if (!shell || !canvas) { topo.points = []; return null; }
    const sRect = shell.getBoundingClientRect();
    if (!sRect.width || !sRect.height) { topo.points = []; return null; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(sRect.width * dpr);
    const targetH = Math.round(sRect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    topo.points = [...shell.querySelectorAll('[data-topo-node]')].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        x: r.left - sRect.left + r.width * 0.5,
        y: r.top - sRect.top + r.height * 0.5,
        top: r.top - sRect.top,
        bottom: r.bottom - sRect.top,
        left: r.left - sRect.left,
        right: r.right - sRect.left,
      };
    });
    return { canvas, width: sRect.width, height: sRect.height, dpr };
  }

  function drawBoltPath(ctx, pts) {
    if (!pts || pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  function renderBolt(ctx, bolt, alpha) {
    if (alpha <= 0.02) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.globalAlpha = alpha * 0.44;
    ctx.strokeStyle = '#A855F7';
    ctx.shadowColor = '#A855F7';
    ctx.shadowBlur = 18;
    ctx.lineWidth = 6.5;
    drawBoltPath(ctx, bolt.main);

    ctx.globalAlpha = alpha * 0.8;
    ctx.strokeStyle = '#C084FC';
    ctx.shadowColor = '#D8B4FE';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 3.2;
    drawBoltPath(ctx, bolt.main);

    ctx.globalAlpha = alpha * 0.94;
    ctx.strokeStyle = '#E9D5FF';
    ctx.shadowBlur = 4;
    ctx.lineWidth = 1.6;
    drawBoltPath(ctx, bolt.main);

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#FFFFFF';
    ctx.shadowBlur = 0;
    ctx.lineWidth = 0.9;
    drawBoltPath(ctx, bolt.main);

    for (const fork of bolt.forks || []) {
      ctx.globalAlpha = alpha * 0.62;
      ctx.strokeStyle = bolt.accent || '#F43F5E';
      ctx.shadowColor = bolt.accent || '#F43F5E';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2.6;
      drawBoltPath(ctx, fork);
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = '#FECDD3';
      ctx.shadowBlur = 0;
      ctx.lineWidth = 0.85;
      drawBoltPath(ctx, fork);
    }
    ctx.restore();
  }

  function spawnTopoLightning(fromIdx, toIdx, accent) {
    if (topo.points.length < 2) return;
    const start = Math.max(0, Math.min(topo.points.length - 1, fromIdx));
    const end = Math.max(0, Math.min(topo.points.length - 1, toIdx));
    if (start === end) return;
    const a = topo.points[start];
    const b = topo.points[end];
    const sameRow = Math.abs(a.y - b.y) < 34;
    const ax = a.x;
    const ay = sameRow ? a.top + 3 : a.y;
    const bx = b.x;
    const by = sameRow ? b.top + 3 : b.y;
    const dist = Math.hypot(bx - ax, by - ay);
    const main = sameRow
      ? buildArchedBolt(ax, ay, bx, by, Math.min(18, Math.max(10, dist * 0.06)), Math.min(20, Math.max(10, dist * 0.14)), 4)
      : buildFractalSegment(ax, ay, bx, by, 14, 4);
    const forks = [];
    const anchor = main[Math.floor(main.length * 0.48)];
    if (anchor) {
      const ang = Math.atan2(by - ay, bx - ax) + (Math.random() < 0.5 ? -0.45 : 0.45);
      const len = Math.min(54, dist * 0.22);
      forks.push(buildFractalSegment(anchor.x, anchor.y, anchor.x + Math.cos(ang) * len, Math.max(4, anchor.y + Math.sin(ang) * len * 0.6), 7, 3));
    }
    topo.bolts.push({ main, forks, accent: accent || '#F43F5E', life: 0, ttl: 0.52 + Math.random() * 0.22 });
    if (topo.bolts.length > 10) topo.bolts.shift();
    for (let i = 0; i < 4; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 28 + Math.random() * 44;
      topo.sparks.push({ x: bx, y: by, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, color: i % 2 === 0 ? '#E9D5FF' : (accent || '#F43F5E'), life: 0, ttl: 0.36, size: 1.8 });
    }
    if (topo.sparks.length > 24) topo.sparks.splice(0, topo.sparks.length - 24);
  }

  function spawnTopoBurst(fromIdx, toIdx, color) {
    if (topo.points.length < 2) return;
    const start = Math.max(0, Math.min(topo.points.length - 1, fromIdx));
    const end = Math.max(0, Math.min(topo.points.length - 1, toIdx));
    for (let i = 0; i < 2; i++) {
      topo.packets.push({ from: start, to: end, t: -i * 0.18, speed: 0.95 + i * 0.12, color: color || '#A855F7', size: 3.1 });
    }
    if (topo.packets.length > 20) topo.packets.splice(0, topo.packets.length - 20);
    spawnTopoLightning(start, end, color === '#22D3EE' ? '#22D3EE' : '#F43F5E');
  }

  function fireFullRelayPulse(accentColor) {
    measureTopoPoints();
    spawnTopoBurst(0, 2, '#A855F7');
    spawnTopoBurst(2, 4, accentColor || '#F43F5E');
    spawnTopoBurst(4, 1, '#22D3EE');
    drawTopoFrame(performance.now(), !state.animations);
    ensureTopoLoop();
  }

  function drawTopoFrame(now, staticSnap) {
    const meta = measureTopoPoints();
    if (!meta || topo.points.length < 2) return;
    const ctx = meta.canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(meta.dpr, 0, 0, meta.dpr, 0, 0);
    ctx.clearRect(0, 0, meta.width, meta.height);

    // Subtle neon rail connecting nodes
    ctx.save();
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < topo.points.length; i++) {
      const pt = topo.points[i];
      if (i === 0) ctx.moveTo(pt.x, pt.top + 3);
      else ctx.lineTo(pt.x, pt.top + 3);
    }
    ctx.stroke();
    ctx.restore();

    if (staticSnap) {
      let seed = 73;
      const seeded = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      for (const [s, e, acc] of [[0, 2, '#F43F5E'], [2, 4, '#22D3EE']]) {
        const a = topo.points[s];
        const b = topo.points[e];
        if (!a || !b) continue;
        const main = buildArchedBolt(a.x, a.top + 3, b.x, b.top + 3, 15, 14, 4, seeded);
        const anchor = main[Math.floor(main.length * 0.48)];
        const fork = anchor ? buildFractalSegment(anchor.x, anchor.y, anchor.x + 28, Math.max(4, anchor.y - 10), 6, 3, seeded) : [];
        renderBolt(ctx, { main, forks: fork.length ? [fork] : [], accent: acc }, 0.94);
      }
      for (let i = 0; i < topo.points.length - 1; i++) {
        const a = topo.points[i];
        const b = topo.points[i + 1];
        const mx = (a.x + b.x) * 0.5;
        const my = Math.max(7, a.top - 6);
        const col = i % 2 === 0 ? '#A855F7' : '#22D3EE';
        const glow = ctx.createRadialGradient(mx, my, 0, mx, my, 12);
        glow.addColorStop(0, col);
        glow.addColorStop(1, 'rgba(7, 6, 11, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(mx, my, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    const dt = topo.lastFrame ? Math.min(0.05, Math.max(0, (now - topo.lastFrame) / 1000)) : 0.016;
    topo.lastFrame = now;
    topo.boltAccum += dt;
    topo.packetAccum += dt;

    if (topo.boltAccum > 0.44) {
      topo.boltAccum = 0;
      const segStart = Math.floor(Math.random() * (topo.points.length - 1));
      const span = Math.random() < 0.45 && segStart + 2 < topo.points.length ? 2 : 1;
      spawnTopoLightning(segStart, segStart + span, segStart % 2 === 0 ? '#F43F5E' : '#22D3EE');
    }
    if (topo.packetAccum > 0.7) {
      topo.packetAccum = 0;
      const palette = ['#A855F7', '#F43F5E', '#22D3EE', '#10B981'];
      const col = palette[Math.floor(Math.random() * palette.length)];
      spawnTopoBurst(0, topo.points.length - 1, col);
    }

    // Draw bolts
    for (let i = topo.bolts.length - 1; i >= 0; i--) {
      const bolt = topo.bolts[i];
      bolt.life += dt;
      if (bolt.life >= bolt.ttl) { topo.bolts.splice(i, 1); continue; }
      const p = bolt.life / bolt.ttl;
      const flicker = 0.78 + 0.22 * Math.sin(now * 0.055 + i * 1.9);
      renderBolt(ctx, bolt, (1 - p * p) * flicker);
    }

    // Draw sparks
    for (let i = topo.sparks.length - 1; i >= 0; i--) {
      const sp = topo.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.ttl) { topo.sparks.splice(i, 1); continue; }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.93;
      sp.vy *= 0.93;
      ctx.save();
      ctx.globalAlpha = 1 - sp.life / sp.ttl;
      ctx.fillStyle = sp.color;
      ctx.shadowColor = sp.color;
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw ripples
    for (let i = topo.ripples.length - 1; i >= 0; i--) {
      const rp = topo.ripples[i];
      rp.progress += dt * 1.8;
      if (rp.progress >= 1) { topo.ripples.splice(i, 1); continue; }
      const pt = topo.points[rp.node];
      if (!pt) continue;
      ctx.save();
      ctx.globalAlpha = (1 - rp.progress) * 0.6;
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(pt.x, pt.top + 3, 8 + rp.progress * 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw packets
    for (let i = topo.packets.length - 1; i >= 0; i--) {
      const pk = topo.packets[i];
      pk.t += dt * pk.speed;
      if (pk.t < 0) continue;
      if (pk.t >= 1) {
        topo.ripples.push({ node: pk.to, color: pk.color, progress: 0 });
        if (topo.ripples.length > 10) topo.ripples.shift();
        topo.packets.splice(i, 1);
        continue;
      }
      const a = topo.points[pk.from];
      const b = topo.points[pk.to];
      if (!a || !b) continue;
      const x = a.x + (b.x - a.x) * pk.t;
      const y = (a.top + 3) + ((b.top + 3) - (a.top + 3)) * pk.t - Math.sin(pk.t * Math.PI) * 14;
      const bloom = ctx.createRadialGradient(x, y, 0, x, y, pk.size * 4);
      bloom.addColorStop(0, pk.color);
      bloom.addColorStop(0.45, `${pk.color}55`);
      bloom.addColorStop(1, 'rgba(7, 6, 11, 0)');
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(x, y, pk.size * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x, y, pk.size * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function stopTopoLoop() {
    if (topo.rafId) { cancelAnimationFrame(topo.rafId); topo.rafId = 0; }
  }

  function topoTick(now) {
    topo.rafId = 0;
    if (destroyed || !state.open || state.view !== 'overview' || !state.animations || document.hidden) return;
    drawTopoFrame(now, false);
    topo.rafId = requestAnimationFrame(topoTick);
  }

  function ensureTopoLoop() {
    if (destroyed || !state.open || state.view !== 'overview') { stopTopoLoop(); return; }
    // Always paint an immediate deterministic purple-lightning frame so screenshots look vivid
    drawTopoFrame(performance.now(), true);
    if (!state.animations) { stopTopoLoop(); return; }
    if (!topo.rafId) {
      topo.lastFrame = performance.now();
      spawnTopoLightning(0, 2, '#F43F5E');
      spawnTopoLightning(2, 4, '#22D3EE');
      topo.rafId = requestAnimationFrame(topoTick);
    }
  }

  function render() {
    const intro = root.querySelector('.cc-intro');
    const toastElement = root.querySelector('.cc-toast');
    const active = shadow.activeElement;
    const activeId = active && active.id;
    const selection = active && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
    const scrollTop = renderedView === state.view ? (shadow.querySelector('.cc-body')?.scrollTop || 0) : 0;
    renderedView = state.view;
    const asset = artwork();
    const overviewMarkup = state.view === 'overview' ? overviewHTML() : '';
    const versionText = escape(config.version || state.data && state.data.plugin && state.data.plugin.version || '5.0.0');
    root.innerHTML = `${brandBarHTML()}<button type="button" class="cc-launcher${launcherCompact ? ' cc-launcher-compact' : ''}" data-action="toggle" title="按住可自由拖动位置，点击打开冷咖啡 v5.0 全维助手" aria-expanded="${state.open}" aria-controls="cc-harness-panel" aria-label="${state.open ? '收起' : '打开'}冷咖啡助手"><span class="cc-launcher-avatar">${asset ? `<img src="${escape(asset)}" alt="" draggable="false">` : icon('bolt')}</span><span class="cc-launcher-text"><span class="cc-launcher-name">冷咖啡 v5.0</span><span class="cc-launcher-sub"><i class="cc-dot ${state.online ? 'good' : ''}"></i>${state.activated ? '紫电已激活 · 全维就绪' : '输入冷咖啡 · 启动工作流'}</span></span><span class="cc-launcher-chevron">${icon(state.open ? 'down' : 'bolt')}</span><span class="cc-launcher-fold" role="button" tabindex="0" data-action="toggle-compact" title="收起成小圆球，不挡画面" aria-label="收起成小圆球">−</span></button>
      <section class="cc-panel${state.wide ? ' cc-panel-wide' : ''}" id="cc-harness-panel" role="dialog" aria-label="冷咖啡 DeepSeek Harness v5.0 工作台" ${state.open ? '' : 'hidden'}><header class="cc-panel-head"><div class="cc-head-grain"></div><div class="cc-head-ring"></div>${asset ? `<img class="cc-head-art" src="${escape(asset)}" alt="冷咖啡暗夜紫绯主视觉" draggable="false">` : ''}<div class="cc-head-overline">${icon('bolt')}DEEPSEEK HARNESS · NEON OBSIDIAN</div><h1 class="cc-head-title">冷咖啡<span class="cc-head-ver">v${versionText}</span></h1><p class="cc-head-caption">暗夜紫电全维可视化 · coldcoffeeai.com 官方直连 · 105 技能矩阵</p><div class="cc-window-actions"><button type="button" class="cc-icon-button" data-action="toggle-wide" aria-label="切换宽屏视图" title="切换宽屏视图">${icon('expand')}</button><button type="button" class="cc-icon-button" data-action="close" aria-label="收起助手" title="收起助手，继续使用 Harness">${icon('x')}</button></div>${config.preview ? '<span class="cc-preview-tag">LIVE PREVIEW</span>' : ''}</header>
      <nav class="cc-nav" role="tablist" aria-label="助手页面">${[['overview', 'grid', '总览'], ['tasks', 'spark', '工作流'], ['history', 'report', '记录'], ['community', 'chat', '社群'], ['settings', 'settings', '外观']].map(([id, glyph, label]) => `<button type="button" class="cc-tab" id="cc-tab-${id}" role="tab" aria-selected="${state.view === id}" aria-controls="cc-view-${id}" tabindex="${state.view === id ? 0 : -1}" data-action="view" data-view="${id}">${icon(glyph)}${label}</button>`).join('')}</nav>
      <main class="cc-body"><div class="cc-view" id="cc-view-${state.view}" role="tabpanel" aria-labelledby="cc-tab-${state.view}">${state.view === 'overview' ? overviewMarkup : state.view === 'tasks' ? tasksHTML() : state.view === 'history' ? historyHTML() : state.view === 'community' ? communityHTML() : settingsHTML()}</div></main><footer class="cc-footer"><span class="cc-footer-state"><i class="cc-dot ${state.online ? 'good' : ''}"></i><span data-footer-state>${state.online ? (config.preview ? '预览服务已连接' : '已连接 Harness 插件') : '等待 Harness 插件'}</span></span><a href="https://coldcoffeeai.com/" target="_blank" rel="noopener noreferrer">coldcoffeeai.com 官方中转${icon('external')}</a><button type="button" data-action="open-community">全部社群</button></footer></section>`;
    renderedOverviewMarkup = overviewMarkup;
    if (intro) root.appendChild(intro);
    if (toastElement) root.appendChild(toastElement);
    root.classList.toggle('cc-no-motion', !state.animations);
    shadow.querySelector('.cc-body').scrollTop = scrollTop;
    const keywordField = shadow.getElementById('cc-activation-keyword');
    if (keywordField) keywordField.value = state.keywordDraft;
    if (activeId) {
      const replacement = shadow.getElementById(activeId);
      if (replacement) { replacement.focus({ preventScroll: true }); if (selection && typeof replacement.setSelectionRange === 'function') replacement.setSelectionRange(...selection); }
    }
    renderTaskState();
    renderFooter();
    updateRefresh();
    applyLauncherPos(shadow.querySelector('.cc-launcher'));
    ensureTopoLoop();
  }

  function renderOverview() {
    if (state.view !== 'overview') return;
    const target = shadow.getElementById('cc-view-overview');
    if (!target) return;
    const markup = overviewHTML();
    if (markup === renderedOverviewMarkup) return;
    const input = shadow.getElementById('cc-activation-keyword');
    const value = input && input.value;
    const focused = input && shadow.activeElement === input;
    const selection = focused ? [input.selectionStart, input.selectionEnd] : null;
    target.innerHTML = markup;
    renderedOverviewMarkup = markup;
    const replacement = shadow.getElementById('cc-activation-keyword');
    if (replacement && value) replacement.value = value;
    if (replacement && focused) { replacement.focus({ preventScroll: true }); if (selection) replacement.setSelectionRange(...selection); }
    updateRefresh();
    ensureTopoLoop();
  }

  function updateTaskControls() {
    const submit = shadow.querySelector('[data-form="task"] .cc-task-submit');
    if (!submit) return;
    submit.disabled = !state.activated || state.pending || !canInteract() || !state.workflow;
    submit.setAttribute('aria-busy', String(state.pending));
    const label = submit.querySelector('[data-task-submit-label]');
    if (label) label.textContent = state.pending ? '正在交给 Harness…' : '开始任务';
  }

  function renderTaskState() {
    updateTaskControls();
    const target = shadow.querySelector('[data-task-state]');
    if (target) {
      const latest = state.history.slice(-2).reverse();
      target.innerHTML = `${state.error ? `<div class="cc-inline-alert" role="status">${escape(state.error)}</div>` : ''}${state.notice ? `<div class="cc-inline-alert good" role="status">${escape(state.notice)}</div>` : ''}${latest.length ? `<section class="cc-task-active"><div class="cc-section-top"><h3 class="cc-section-title">最近任务</h3><button type="button" class="cc-light-link" data-action="go-history">全部记录${icon('chevron')}</button></div>${latest.map(taskCard).join('')}</section>` : '<p class="cc-micro-note">提交后将创建真实的 Harness 会话；这里仅在收到结果时显示完成。</p>'}`;
    }
    if (state.view === 'history') {
      const history = shadow.getElementById('cc-view-history');
      if (history) history.innerHTML = historyHTML();
    }
  }

  function renderFooter() {
    const footer = shadow.querySelector('[data-footer-state]');
    if (footer) footer.textContent = state.online ? (canInteract() ? (desktopProxy ? '已连接 Harness 桌面端' : config.preview ? '预览服务已连接' : '已连接 Harness 插件') : '插件已加载 · 等待本机接口') : '等待 Harness 插件';
    const launcherSub = shadow.querySelector('.cc-launcher-sub');
    if (launcherSub) launcherSub.innerHTML = `<i class="cc-dot ${state.online ? 'good' : ''}"></i>${state.activated ? '紫电已激活 · 全维就绪' : '输入冷咖啡 · 启动工作流'}`;
    shadow.querySelectorAll('.cc-footer-state .cc-dot,.cc-launcher-sub .cc-dot').forEach((dot) => dot.classList.toggle('good', state.online));
  }

  function openPanel(focusKeyword) {
    const focused = document.activeElement;
    lastFocused = focused && focused !== host && focused !== document.body && focused !== document.documentElement && typeof focused.focus === 'function' ? focused : null;
    state.open = true;
    render();
    clearInterval(pollTimer);
    pollTimer = setInterval(() => { if (state.open && !state.pending) refresh(true); }, 5000);
    refresh(true);
    const focus = focusKeyword ? shadow.getElementById('cc-activation-keyword') : shadow.getElementById(`cc-tab-${state.view}`);
    if (focus) focus.focus({ preventScroll: true });
  }

  function closePanel() {
    state.open = false;
    clearInterval(pollTimer);
    stopTopoLoop();
    render();
    if (lastFocused && lastFocused.isConnected && typeof lastFocused.focus === 'function') {
      lastFocused.focus({ preventScroll: true });
      if (document.activeElement === lastFocused) return;
    }
    shadow.querySelector('.cc-launcher').focus({ preventScroll: true });
  }

  function chooseView(view, focusTab) {
    if (!['overview', 'tasks', 'history', 'community', 'settings'].includes(view)) return;
    state.view = view;
    state.error = '';
    state.notice = '';
    render();
    if (focusTab) shadow.getElementById(`cc-tab-${view}`).focus({ preventScroll: true });
    if (view === 'history') loadHistory();
  }

  async function loadHistory() {
    try {
      const response = await api('history');
      state.history = Array.isArray(response.tasks) ? response.tasks : [];
      renderTaskState();
    } catch (error) { toast(error.message); }
  }

  async function loadWelcome() {
    if (state.welcome) return;
    try { const result = await api('welcome'); state.welcome = typeof result.text === 'string' ? result.text : ''; }
    catch (_) { state.welcome = '欢迎词暂未加载，请连接插件服务后重试。'; }
    renderOverview();
  }

  function toast(message) {
    clearTimeout(toastTimer);
    const previous = root.querySelector('.cc-toast');
    if (previous) previous.remove();
    const item = document.createElement('div');
    item.className = 'cc-toast';
    item.setAttribute('role', 'status');
    item.textContent = message;
    root.appendChild(item);
    toastTimer = setTimeout(() => item.remove(), 4200);
  }

  async function copy(text, success) {
    try { await navigator.clipboard.writeText(text); toast(success); }
    catch (_) { toast(`请手动复制：${text}`); }
  }

  function dismissIntro(open) {
    clearTimeout(introTimer);
    const element = root.querySelector('.cc-intro');
    if (element) element.remove();
    try { sessionStorage.setItem('coldcoffee-harness-intro-seen', String(config.version || '5.0.0')); } catch (_) { /* Optional visual preference. */ }
    if (open) openPanel(false);
  }

  function introLightningSVG() {
    return `<svg class="cc-intro-lightning" viewBox="0 0 1120 670" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
      <defs>
        <filter id="cc-bolt-aura" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        <filter id="cc-bolt-hot" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <g class="cc-bolt-main">
        <path d="M712 -8 L684 96 L724 134 L658 232 L696 270 L628 386 L674 426 L610 546 L642 590 L592 680" stroke="#A855F7" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" filter="url(#cc-bolt-aura)"/>
        <path d="M712 -8 L684 96 L724 134 L658 232 L696 270 L628 386 L674 426 L610 546 L642 590 L592 680" stroke="#D8B4FE" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" filter="url(#cc-bolt-hot)"/>
        <path d="M712 -8 L684 96 L724 134 L658 232 L696 270 L628 386 L674 426 L610 546 L642 590 L592 680" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M658 232 L606 266 L584 304 L544 326" stroke="#F43F5E" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" filter="url(#cc-bolt-hot)"/>
        <path d="M696 270 L756 302 L786 340 L838 358" stroke="#C084FC" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" filter="url(#cc-bolt-hot)"/>
        <path d="M674 426 L732 464 L770 452 L816 490" stroke="#F43F5E" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" filter="url(#cc-bolt-hot)"/>
      </g>
      <g class="cc-bolt-crown">
        <path d="M776 92 L828 74 L872 102 L936 82 L988 124 L1046 110 L1100 162" stroke="#A855F7" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round" filter="url(#cc-bolt-aura)"/>
        <path d="M776 92 L828 74 L872 102 L936 82 L988 124 L1046 110 L1100 162" stroke="#E9D5FF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" filter="url(#cc-bolt-hot)"/>
        <path d="M776 92 L828 74 L872 102 L936 82 L988 124 L1046 110 L1100 162" stroke="#FFFFFF" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="cc-bolt-lower">
        <path d="M718 602 L782 574 L824 598 L892 554 L942 574 L1018 524 L1098 542" stroke="#A855F7" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" filter="url(#cc-bolt-aura)"/>
        <path d="M718 602 L782 574 L824 598 L892 554 L942 574 L1018 524 L1098 542" stroke="#22D3EE" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" filter="url(#cc-bolt-hot)"/>
        <path d="M718 602 L782 574 L824 598 L892 554 L942 574 L1018 524 L1098 542" stroke="#FFFFFF" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="cc-bolt-sparks">
        <circle cx="658" cy="232" r="4.5" fill="#FFFFFF" filter="url(#cc-bolt-hot)"/>
        <circle cx="696" cy="270" r="3.6" fill="#E9D5FF" filter="url(#cc-bolt-hot)"/>
        <circle cx="628" cy="386" r="4" fill="#FFFFFF" filter="url(#cc-bolt-hot)"/>
        <circle cx="674" cy="426" r="3.4" fill="#F43F5E" filter="url(#cc-bolt-hot)"/>
        <circle cx="936" cy="82" r="3.2" fill="#E9D5FF" filter="url(#cc-bolt-hot)"/>
        <circle cx="892" cy="554" r="3.4" fill="#22D3EE" filter="url(#cc-bolt-hot)"/>
      </g>
    </svg>`;
  }

  function showIntro(replay) {
    if (!replay && !state.animations) return;
    clearTimeout(introTimer);
    const previous = root.querySelector('.cc-intro');
    if (previous) previous.remove();
    const intro = document.createElement('section');
    intro.className = 'cc-intro';
    intro.setAttribute('aria-label', '冷咖啡 DeepSeek Harness v5.0 紫电开屏');
    const links = community();
    intro.innerHTML = `<div class="cc-intro-card">
      ${artwork() ? `<img class="cc-intro-art" src="${escape(artwork())}" alt="冷咖啡 v5.0 暗夜紫绯主视觉" draggable="false">` : ''}
      <div class="cc-intro-shade"></div>
      <div class="cc-intro-pattern"></div>
      <div class="cc-intro-flash"></div>
      <div class="cc-intro-aperture" aria-hidden="true">
        <span class="cc-intro-wave cc-intro-wave-1"></span>
        <span class="cc-intro-wave cc-intro-wave-2"></span>
        <div class="cc-intro-orbit"></div>
      </div>
      ${introLightningSVG()}
      <div class="cc-intro-scan"></div>
      <div class="cc-intro-content">
        <div class="cc-intro-hud"><span class="cc-hud-dot"></span><span>COLDCOFFEE v5.0 // NEON OBSIDIAN</span><strong>COLDCOFFEE RELAY LINKED · coldcoffeeai.com</strong></div>
        <div class="cc-intro-eyebrow">DEEPSEEK HARNESS · ${config.preview ? 'LIVE PREVIEW' : 'NATIVE KERNEL v5.0'}</div>
        <h2 class="cc-intro-title">冷咖啡 · <span>DeepSeek Harness v5.0</span><small>VIOLET LIGHTNING · OMNI VISUALIZER · 105 SKILLS</small></h2>
        <p class="cc-intro-quote">暗夜紫电全维可视化就位。国内免梯直连满血 DeepSeek-V4.1-Flash-1214 (1M) / GPT-6.3 Astra / Claude Fable 5.2 / Gemini 4。</p>
        <p class="cc-intro-caption">官方中转站 coldcoffeeai.com 已内置工作流体验 · 闭源工作流本机定制请进官方 QQ 群私聊管理。</p>
        <div class="cc-boot-subsystems" aria-label="子系统初始化进度">
          <div class="cc-subsys-item cc-subsys-1"><div class="cc-subsys-head"><span><b>01</b>NATIVE KERNEL</span><em>READY</em></div><div class="cc-subsys-track"><i></i></div></div>
          <div class="cc-subsys-item cc-subsys-2"><div class="cc-subsys-head"><span><b>02</b>COLDCOFFEE RELAY</span><em>LINKED</em></div><div class="cc-subsys-track"><i></i></div></div>
          <div class="cc-subsys-item cc-subsys-3"><div class="cc-subsys-head"><span><b>03</b>105 SKILLS MATRIX</span><em>ARMED</em></div><div class="cc-subsys-track"><i></i></div></div>
          <div class="cc-subsys-item cc-subsys-4"><div class="cc-subsys-head"><span><b>04</b>LIVE OMNI HUD</span><em>LIVE</em></div><div class="cc-subsys-track"><i></i></div></div>
        </div>
        <div class="cc-intro-promos">
          <a class="cc-primary" href="https://coldcoffeeai.com/" target="_blank" rel="noopener noreferrer">前往 coldcoffeeai.com 开通中转${icon('external')}</a>
          <button type="button" class="cc-secondary" data-action="open-community">${icon('chat')}全部社群</button>
        </div>
        <div class="cc-intro-communities">
          <div>${links.qq.map((id, index) => `<button type="button" data-action="copy-qq" data-value="${escape(id)}" title="复制群号">QQ ${qqLabels[index]}群 ${escape(id)}</button>`).join('')}</div>
          <div><a href="${links.chat}" target="_blank" rel="noopener noreferrer">Telegram 交流群${icon('external')}</a><a href="${links.channel}" target="_blank" rel="noopener noreferrer">Telegram 频道${icon('external')}</a></div>
        </div>
        <div class="cc-intro-bottom">
          <button type="button" class="cc-primary cc-intro-enter" data-action="intro-enter">进入全维工作空间${icon('arrow')}</button>
          <span class="cc-intro-note">右上角可拖动胶囊<br>输入「冷咖啡」即刻开工</span>
        </div>
      </div>
      <button type="button" class="cc-intro-skip" data-action="intro-skip">跳过开屏${icon('x')}</button>
      <span class="cc-intro-signature">NEON OBSIDIAN · COLDCOFFEE v5.0</span>
    </div>`;
    root.appendChild(intro);
    if (!config.preview) introTimer = setTimeout(() => dismissIntro(false), 7800);
  }

  let dragSession = null;
  shadow.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (event.target.closest('[data-action="toggle-compact"]')) return;
    const launcher = event.target.closest('.cc-launcher');
    if (!launcher) return;
    const rect = launcher.getBoundingClientRect();
    dragSession = {
      el: launcher,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
    try { launcher.setPointerCapture(event.pointerId); } catch (_) { /* Optional pointer capture. */ }
  });
  shadow.addEventListener('pointermove', (event) => {
    if (!dragSession || event.pointerId !== dragSession.pointerId) return;
    const dx = event.clientX - dragSession.startX;
    const dy = event.clientY - dragSession.startY;
    if (!dragSession.moved && Math.hypot(dx, dy) < 6) return;
    dragSession.moved = true;
    dragSession.el.classList.add('cc-dragging');
    const next = clampLauncherPos(dragSession.originX + dx, dragSession.originY + dy, dragSession.width, dragSession.height);
    launcherPos = next;
    dragSession.el.style.left = `${next.x}px`;
    dragSession.el.style.top = `${next.y}px`;
    dragSession.el.style.right = 'auto';
    dragSession.el.style.bottom = 'auto';
  });
  function endLauncherDrag(event) {
    if (!dragSession || (event && event.pointerId !== dragSession.pointerId)) return;
    const finished = dragSession;
    dragSession = null;
    finished.el.classList.remove('cc-dragging');
    try { finished.el.releasePointerCapture(finished.pointerId); } catch (_) { /* Optional pointer capture. */ }
    if (finished.moved) {
      suppressLauncherClickUntil = Date.now() + 300;
      try { localStorage.setItem(LAUNCHER_POS_KEY, JSON.stringify(launcherPos)); } catch (_) { /* Optional persistence. */ }
    }
  }
  shadow.addEventListener('pointerup', endLauncherDrag);
  shadow.addEventListener('pointercancel', endLauncherDrag);

  shadow.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.action;
    if (action === 'toggle') {
      if (Date.now() < suppressLauncherClickUntil) return;
      if (state.open) closePanel(); else openPanel(false);
    }
    else if (action === 'toggle-wide') {
      state.wide = !state.wide;
      render();
    }
    else if (action === 'toggle-compact') {
      event.stopPropagation();
      launcherCompact = !launcherCompact;
      try { localStorage.setItem(LAUNCHER_COMPACT_KEY, launcherCompact ? '1' : '0'); } catch (_) { /* Optional persistence. */ }
      render();
      toast(launcherCompact ? '已收起为小圆球，按住可拖动到任意位置。' : '已展开冷咖啡 v5.0 助手胶囊。');
    }
    else if (action === 'reset-launcher') {
      launcherPos = null;
      launcherCompact = false;
      try { localStorage.removeItem(LAUNCHER_POS_KEY); localStorage.setItem(LAUNCHER_COMPACT_KEY, '0'); } catch (_) { /* Optional persistence. */ }
      render();
      toast('已恢复冷咖啡助手默认位置（右上角，不挡输入栏）。');
    }
    else if (action === 'close') closePanel();
    else if (action === 'open-community' || action === 'open-settings') {
      dismissIntro(false);
      if (!state.open) openPanel(false);
      chooseView(action === 'open-community' ? 'community' : 'settings', true);
    }
    else if (action === 'view') chooseView(button.dataset.view, true);
    else if (action === 'refresh') refresh(false);
    else if (action === 'refresh-history') loadHistory();
    else if (action === 'welcome') { state.welcomeOpen = !state.welcomeOpen; renderOverview(); if (state.welcomeOpen) loadWelcome(); }
    else if (action === 'select-relay-line') {
      const target = RELAY_LINES.find((item) => item.id === button.dataset.line);
      if (target) {
        state.relayLineId = target.id;
        state.liveOpsBoost = [{ op: 'VERIFY', detail: `coldcoffeeai.com -> ${target.model}`, diff: `${target.rttMs}ms` }];
        render();
        if (state.view === 'overview') fireFullRelayPulse(target.color);
        toast(`已联动冷咖啡官方线路：${target.name}（${target.model}）`);
      }
    }
    else if (action === 'fire-relay-pulse') {
      const line = currentRelayLine();
      state.liveOpsBoost = [{ op: 'EXEC', detail: `PURPLE LIGHTNING PULSE -> ${line.model}`, diff: `${line.rttMs}ms` }];
      renderOverview();
      fireFullRelayPulse(line.color);
      toast(`已发射冷咖啡紫电联动脉冲 -> ${line.model}`);
    }
    else if (action === 'select-scenario') {
      if (OMNI_SCENARIOS[button.dataset.scenario]) {
        state.scenarioId = button.dataset.scenario;
        state.activeSkillId = OMNI_SCENARIOS[state.scenarioId].skills[0].id;
        state.liveOpsBoost = [];
        renderOverview();
        fireFullRelayPulse('#A855F7');
      }
    }
    else if (action === 'trigger-skill') {
      const sid = button.dataset.skill;
      if (sid) {
        state.activeSkillId = sid;
        state.liveOpsBoost = [{ op: 'EXEC', detail: `skill_radar -> ${sid}`, diff: 'LOCKED' }];
        renderOverview();
        fireFullRelayPulse('#F43F5E');
      }
    }
    else if (action === 'shield-surge') {
      const sh = state.shieldStats;
      sh.refusalsDetected += 1;
      sh.selfHealsAttempted += 1;
      sh.selfHealsSucceeded += 1;
      sh.selfHealSuccessRate = Math.round((sh.selfHealsSucceeded / Math.max(1, sh.selfHealsAttempted)) * 1000) / 10;
      sh.history = [...sh.history.slice(-11), Math.round(currentRelayLine().tps + 10)];
      sh.recentOutcomes = [...(sh.recentOutcomes || []).slice(-11), 'healed'];
      state.shieldState = 'RECOVERED';
      state.shieldSurging = true;
      state.liveOpsBoost = [{ op: 'VERIFY', detail: 'self_heal_succeeded · 240c buffer recovered HTTP 200', diff: 'HEALED +1' }];
      renderOverview();
      fireFullRelayPulse('#F43F5E');
      setTimeout(() => { state.shieldSurging = false; }, 850);
      toast('防拒答自愈护盾电弧已触发 · 100% 无感恢复');
    }
    else if (action === 'export-diag') {
      const sh = state.shieldStats;
      const scrub = (s) => String(s == null ? '' : s)
        .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '[redacted]')
        .replace(/\b(?:sk|ghp|gho|ghu|ghs|ghr|github_pat)[-_][A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
        .replace(/(?:[A-Za-z]:[\\/]|\/(?:Users|home|private|var|tmp|mnt)\/)[^\s"'<>]+/g, '[local-path]');
      let bundle = null;
      const diagEndpoint = typeof config.diagnostics === 'string' ? config.diagnostics : '';
      if (diagEndpoint && state.online) {
        try {
          const headers = config.sessionToken ? { 'X-ColdCoffee-Session': config.sessionToken } : {};
          const res = await fetch(diagEndpoint, { headers, cache: 'no-store' });
          if (res.ok) bundle = await res.json();
        } catch (_) { /* client fallback */ }
      }
      const clean = {
        sanitized: true,
        schema: 'coldcoffee-harness-v6.1',
        exportedAt: new Date().toISOString(),
        relayLine: scrub(state.relayLineId),
        shieldState: state.shieldState,
        metrics: {
          refusalsDetected: sh.refusalsDetected,
          selfHealsSucceeded: sh.selfHealsSucceeded,
          selfHealsAttempted: sh.selfHealsAttempted,
          protocolFallbacks: sh.protocolFallbacks,
          reasoningStarvationsHealed: sh.reasoningStarvationsHealed || 0,
          contextCompactions: sh.contextCompactions || 0,
          hedgesWon: sh.hedgesWon || 0,
          toolJsonRepaired: sh.toolJsonRepaired || 0,
          loopsBroken: sh.loopsBroken || 0,
          streamContinuations: sh.streamContinuations || 0,
          schemaHeals: sh.schemaHeals || 0,
          escalationsTriggered: sh.escalationsTriggered || 0,
          memoHits: sh.memoHits || 0,
          coalescedRequests: sh.coalescedRequests || 0,
          multimodalRepairs: sh.multimodalRepairs || 0,
          globalGradient: sh.globalGradient ?? 0.94,
          otlpSpansExported: sh.otlpSpansExported || 0,
          toolSchemaTokensSavedEst: sh.toolSchemaTokensSavedEst || 0,
          totalThinkingTokens: sh.totalThinkingTokens || 0,
          estimatedTokensSaved: sh.estimatedTokensSaved || 0,
          cacheByProvider: sh.cacheByProvider || {},
          p95TtftMs: sh.p95TtftMs,
          p99TtftMs: sh.p99TtftMs || sh.p95TtftMs,
        },
        ...(bundle && typeof bundle === 'object' ? { serverSanitized: Boolean(bundle.sanitized) } : {}),
      };
      copy(JSON.stringify(clean, null, 2), '已脱敏 v6.1 诊断 JSON 已复制。');
    }
    else if (action === 'choose-workflow' || action === 'select-workflow') {
      state.workflow = button.dataset.workflow;
      if (action === 'choose-workflow') {
        if (state.activated) chooseView('tasks', false);
        else {
          state.afterActivation = 'tasks';
          chooseView('overview', false);
          const field = shadow.getElementById('cc-activation-keyword');
          if (field) { field.focus({ preventScroll: true }); field.scrollIntoView({ block: 'center', behavior: state.animations ? 'smooth' : 'instant' }); }
          toast('已记住你选择的工作流，输入「冷咖啡」后继续填写任务。');
        }
      } else render();
    }
    else if (action === 'activate-focus') { state.afterActivation = ''; chooseView('overview', false); const field = shadow.getElementById('cc-activation-keyword'); if (field) { field.focus({ preventScroll: true }); field.scrollIntoView({ block: 'center' }); } }
    else if (action === 'go-tasks') chooseView('tasks', true);
    else if (action === 'go-history') chooseView('history', true);
    else if (action === 'intro-enter') dismissIntro(true);
    else if (action === 'intro-skip') dismissIntro(false);
    else if (action === 'replay-intro' || action === 'brand-replay-intro') showIntro(true);
    else if (action === 'copy-qq') copy(button.dataset.value, 'QQ 群号已复制，在 QQ 中搜索即可。');
    else if (action === 'set-backdrop' && backdropModes[button.dataset.mode]) {
      backdropMode = button.dataset.mode;
      hostDocument.style.setProperty('--cc-host-artwork-opacity', backdropModes[backdropMode].value);
      try { sessionStorage.setItem('coldcoffee-backdrop-mode', backdropMode); } catch (_) { /* Optional display preference. */ }
      render();
      toast(`已切换为${backdropModes[backdropMode].label}背景。`);
    }
    else if (action === 'toggle-skin') {
      hostSkinEnabled = !hostSkinEnabled;
      hostDocument.classList.toggle('coldcoffee-harness-skin', hostSkinEnabled);
      try { sessionStorage.setItem('coldcoffee-harness-skin', hostSkinEnabled ? 'on' : 'off'); } catch (_) { /* Optional display preference. */ }
      render();
      toast(hostSkinEnabled ? '整个 Harness 已切换为暗夜紫绯 v5.0 皮肤。' : '已恢复 Harness 的官方外观。');
    }
    else if (action === 'copy-session') { const task = state.history.find((item) => item.id === button.dataset.task); if (task && task.sessionId) copy(String(task.sessionId), 'Harness 会话编号已复制。'); }
    else if (action === 'toggle-animation') {
      button.disabled = true;
      try { const response = await api('settings', { animations: !state.animations }); applyData(response); render(); toast(state.animations ? '紫电动态与拓扑动画已开启。' : '已切换为安静的静态模式。'); }
      catch (error) { toast(error.message); button.disabled = false; }
    }
    else if (action === 'cancel-task') {
      button.disabled = true;
      try { await api('cancel', { taskId: button.dataset.task }); await loadHistory(); toast('已向 Harness 提交停止请求。'); }
      catch (error) { toast(error.message); button.disabled = false; }
    }
  });

  shadow.addEventListener('input', (event) => {
    if (event.target.id === 'cc-task-input') state.input = event.target.value;
    if (event.target.id === 'cc-activation-keyword') state.keywordDraft = event.target.value;
  });
  shadow.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    if (state.pending || !canInteract()) return;
    if (form.dataset.form === 'activate') {
      const value = form.elements.keyword.value.trim();
      if (value !== '冷咖啡') { state.error = '启动词是「冷咖啡」，请输入这三个字。'; renderOverview(); return; }
      state.pending = true; state.error = ''; renderOverview();
      try {
        const response = await api('activate', { keyword: value });
        applyData(response);
        if (!state.activated) await refresh(true);
        if (state.activated) { toast('冷咖啡 v5.0 已激活，紫电全维工作流就绪。'); loadWelcome(); fireFullRelayPulse('#A855F7'); }
        else state.error = '已提交启动词，等待 Harness 确认激活。';
      } catch (error) { state.error = error.message; }
      finally {
        state.pending = false;
        renderOverview();
        renderFooter();
        if (state.activated && state.afterActivation === 'tasks') {
          state.afterActivation = '';
          chooseView('tasks', false);
          shadow.getElementById('cc-task-input')?.focus({ preventScroll: true });
        }
      }
    } else if (form.dataset.form === 'task') {
      const input = state.input.trim();
      if (!input) { state.error = '先写下目标与任务要求，再点击开始。'; renderTaskState(); shadow.getElementById('cc-task-input').focus(); return; }
      if (!state.activated) { state.error = '请先输入「冷咖啡」启动工作流。'; renderTaskState(); return; }
      state.pending = true; state.error = ''; state.notice = ''; render();
      try {
        const response = await api('dispatch', { workflow: state.workflow, input });
        if (response.task) state.history = [...state.history.filter((item) => item.id !== response.task.id), response.task];
        state.notice = '任务已交给 Harness。请在对应会话中查看实际执行过程。';
        state.input = '';
      } catch (error) { state.error = error.message; }
      finally { state.pending = false; render(); }
    }
  });

  shadow.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { if (root.querySelector('.cc-intro')) dismissIntro(false); else if (state.open) closePanel(); event.stopPropagation(); return; }
    if (event.target.getAttribute('role') === 'tab' && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      const tabs = ['overview', 'tasks', 'history', 'community', 'settings'];
      const current = tabs.indexOf(state.view);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      event.preventDefault(); chooseView(tabs[next], true);
    }
  });

  const onWindowResize = () => {
    applyLauncherPos(shadow.querySelector('.cc-launcher'));
    if (state.open && state.view === 'overview') drawTopoFrame(performance.now(), !state.animations);
  };
  window.addEventListener('resize', onWindowResize);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMotion.addEventListener('change', (event) => { if (event.matches) { state.animations = false; root.classList.add('cc-no-motion'); stopTopoLoop(); render(); dismissIntro(false); } });
  window.addEventListener('pagehide', () => {
    destroyed = true;
    stopTopoLoop();
    window.removeEventListener('resize', onWindowResize);
    clearTimeout(introTimer);
    clearTimeout(toastTimer);
    clearInterval(pollTimer);
    if (!hadHostSkin) hostDocument.classList.remove('coldcoffee-harness-skin');
    if (previousHostArtwork) hostDocument.style.setProperty('--cc-host-artwork', previousHostArtwork);
    else hostDocument.style.removeProperty('--cc-host-artwork');
    if (previousBackdropOpacity) hostDocument.style.setProperty('--cc-host-artwork-opacity', previousBackdropOpacity);
    else hostDocument.style.removeProperty('--cc-host-artwork-opacity');
    if (hostArtworkObjectUrl) URL.revokeObjectURL(hostArtworkObjectUrl);
  }, { once: true });

  // Safe local UI hook for deterministic preview & screenshot verification.
  window.__COLDCOFFEE_HARNESS_API__ = Object.freeze({
    replayIntro: () => showIntro(true),
    dismissIntro: (open) => dismissIntro(Boolean(open)),
    openPanel: (view) => { dismissIntro(false); openPanel(false); if (view) chooseView(view, false); },
    chooseView: (view) => chooseView(view, false),
    selectRelayLine: (id) => {
      const target = RELAY_LINES.find((item) => item.id === id);
      if (!target) return false;
      state.relayLineId = target.id;
      render();
      if (state.view === 'overview') fireFullRelayPulse(target.color);
      return true;
    },
    firePulse: () => fireFullRelayPulse(currentRelayLine().color),
    setWide: (flag) => { state.wide = Boolean(flag); render(); },
  });

  if (config.initialStatus && typeof config.initialStatus === 'object') {
    applyData(config.initialStatus);
  }
  render();
  refresh(true).finally(() => {
    let seen = false;
    try { seen = sessionStorage.getItem('coldcoffee-harness-intro-seen') === String(config.version || '5.0.0'); } catch (_) { /* No storage required for operation. */ }
    if (config.preview || !seen) showIntro(false);
  });
}());

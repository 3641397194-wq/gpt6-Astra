'use strict';
(() => {
  const $ = (id) => document.getElementById(id);

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const V5_TARGETS = Object.freeze(['codex', 'claude', 'gemini', 'cursor', 'opencode']);
  const V5_CLIENT_SPECS = Object.freeze([
    Object.freeze({ id: 'codex', label: 'Codex · GPT-6.3', primary: true, supportsUpstream: true, agentCount: 1 }),
    Object.freeze({ id: 'claude', label: 'Claude Code', primary: false, supportsUpstream: true, agentCount: 1 }),
    Object.freeze({ id: 'gemini', label: 'Gemini 4', primary: false, supportsUpstream: true, agentCount: 1 }),
    Object.freeze({ id: 'cursor', label: 'Cursor', primary: false, supportsUpstream: true, agentCount: 0 }),
    Object.freeze({ id: 'opencode', label: 'OpenCode', primary: false, supportsUpstream: false, agentCount: 1 }),
  ]);

  const V5_RADAR_DOMAINS = Object.freeze([
    Object.freeze({ id: 'systems', label: '内核与系统安全', tone: 'crimson' }),
    Object.freeze({ id: 'reverse-engineering', label: 'REA / 二进制逆向', tone: 'violet' }),
    Object.freeze({ id: 'api-protocol', label: '全栈 API 与协议', tone: 'cyan' }),
    Object.freeze({ id: 'orchestration', label: '多体编排与沙箱', tone: 'gold' }),
    Object.freeze({ id: 'frontend', label: '前端与运行时', tone: 'violet' }),
    Object.freeze({ id: 'local-agent', label: '本地 Agent 工作流', tone: 'emerald' }),
    Object.freeze({ id: 'visualization', label: '实时可视化遥测', tone: 'cyan' }),
  ]);

  const TONE_GRADIENTS = Object.freeze({
    violet: ['#7e22ce', '#a855f7', '#f43f5e'],
    crimson: ['#be123c', '#f43f5e', '#fb7185'],
    cyan: ['#0891b2', '#22d3ee', '#67e8f9'],
    emerald: ['#059669', '#10b981', '#6ee7b7'],
    gold: ['#d97706', '#f5c463', '#fde68a'],
    syncReady: ['#a855f7', '#22d3ee', '#10b981'],
    syncIdle: ['#4c1d95', '#7c3aed', '#a855f7'],
    syncPending: ['#9f1239', '#e11d48', '#f43f5e'],
  });

  const V5_CATEGORIES = Object.freeze([
    Object.freeze({ id: 'visualization', label: '实时可视化', shortLabel: '可视化' }),
    Object.freeze({ id: 'reverse-engineering', label: '二进制逆向', shortLabel: '逆向' }),
    Object.freeze({ id: 'systems', label: '内核与驱动', shortLabel: '内核' }),
    Object.freeze({ id: 'api-protocol', label: '全栈协议', shortLabel: '协议' }),
    Object.freeze({ id: 'orchestration', label: '多体编排', shortLabel: '编排' }),
    Object.freeze({ id: 'frontend', label: '赛博前端', shortLabel: '前端' }),
  ]);

  const V5_SKILLS = Object.freeze([
    Object.freeze({
      id: 'live-workbench-telemetry',
      skill: 'live-workbench-telemetry',
      name: 'Live Workbench Telemetry',
      title: '实时工作台遥测协同',
      version: '5.0',
      category: 'visualization',
      categoryLabel: '实时可视化',
      targets: V5_TARGETS,
      path: 'local-agent-skills/live-workbench-telemetry.md',
      keywords: Object.freeze(['telemetry', 'visualizer', 'visual-gateway', 'workbench-mcp', 'trace-view', 'cockpit', 'topology', 'tok/s', '遥测', '可视化']),
      description: '向 ColdCoffee Visual Gateway 与 Workbench MCP 输出结构化阶段、工具与技能命中遥测，驱动实时拓扑画布同步点亮。',
    }),
    Object.freeze({
      id: 're-binary-workbench',
      skill: 're-binary-workbench',
      name: 'RE Binary Workbench',
      title: '静动态二进制分析工作台',
      version: '5.0',
      category: 'reverse-engineering',
      categoryLabel: '二进制逆向',
      targets: V5_TARGETS,
      path: 'local-agent-skills/re-binary-workbench.md',
      keywords: Object.freeze(['reverse-engineering', 'binary', 'pe', 'elf', 'mach-o', 'ida', 'ghidra', 'radare2', 'frida', 'rea', '逆向', '反编译']),
      description: '覆盖 PE/ELF/Mach-O 识别与 IDA/Ghidra/radare2/Frida/REA 多引擎编排，交付大白话数据流图解与可复现脚本。',
    }),
    Object.freeze({
      id: 'kernel-driver-diagnostics',
      skill: 'kernel-driver-diagnostics',
      name: 'Kernel Driver Diagnostics',
      title: '内核与驱动工程诊断',
      version: '5.0',
      category: 'systems',
      categoryLabel: '内核与驱动',
      targets: V5_TARGETS,
      path: 'local-agent-skills/kernel-driver-diagnostics.md',
      keywords: Object.freeze(['kernel', 'driver', 'ioctl', 'irp', 'wdf', 'wdm', 'ebpf', 'windbg', 'dmesg', '内核', '驱动']),
      description: '规范 Windows WDM/WDF IRP/IOCTL 与 Linux 模块/eBPF 边界设计，附内存布局图、可编译骨架与 WinDbg/dmesg 核查。',
    }),
    Object.freeze({
      id: 'fullstack-api-protocol-lab',
      skill: 'fullstack-api-protocol-lab',
      name: 'Fullstack API Protocol Lab',
      title: '全栈接口与协议实验台',
      version: '5.0',
      category: 'api-protocol',
      categoryLabel: '全栈协议',
      targets: V5_TARGETS,
      path: 'local-agent-skills/fullstack-api-protocol-lab.md',
      keywords: Object.freeze(['api', 'graphql', 'websocket', 'sse', 'grpc', 'jwt', 'oauth', 'protocol', 'replay', '协议分析', '接口调试']),
      description: '覆盖 REST/GraphQL/WebSocket/认证会话流排查，坚持单变量对照、权威状态面回读与最小可重放脚本。',
    }),
    Object.freeze({
      id: 'swarm-agent-orchestrator',
      skill: 'swarm-agent-orchestrator',
      name: 'Swarm Agent Orchestrator',
      title: '多智能体协同编排',
      version: '5.0',
      category: 'orchestration',
      categoryLabel: '多体编排',
      targets: V5_TARGETS,
      path: 'local-agent-skills/swarm-agent-orchestrator.md',
      keywords: Object.freeze(['swarm', 'orchestrator', 'multi-agent', 'subagent', 'parallel', 'ownership', 'verifier', 'handoff', '多代理', '编排']),
      description: '规范多代理任务拆解、互斥文件所有权、接口契约冻结、并行推进与独立只读验收闭环。',
    }),
    Object.freeze({
      id: 'cyber-hud-frontend-craft',
      skill: 'cyber-hud-frontend-craft',
      name: 'Cyber HUD Frontend Craft',
      title: '暗曜紫绯实时遥测前端工艺',
      version: '5.0',
      category: 'frontend',
      categoryLabel: '赛博前端',
      targets: V5_TARGETS,
      path: 'local-agent-skills/cyber-hud-frontend-craft.md',
      keywords: Object.freeze(['hud', 'svg', 'canvas', 'playwright', 'neon', 'obsidian', 'animation', 'responsive', '前端', '视觉验收']),
      description: '围绕暗曜紫绯主题构建高对比遥测 HUD、SVG/Canvas 数据流画布与 Playwright 零溢出视觉验收流程。',
    }),
  ]);

  const LOCAL_AGENT_COUNT = 5;

  function classifyUpstreamSkill(sourceId, skill) {
    const relPath = String(skill?.path || '').replace(/^CTF-Sandbox-Orchestrator\//i, '');
    const hay = `${sourceId || ''} ${skill?.name || ''} ${relPath}`.toLowerCase();
    if (/(diagram|visual|telemetry|chart|topology)/.test(hay)) return 'visualization';
    if (/(browser-automation|browser-extension|browser-persistence|web-runtime|template-render|bundle-sourcemap|js-reverse|frontend|canvas|playwright|thick-client)/.test(hay)) return 'frontend';
    if (/(^|[^a-z])(ctf-sandbox-orchestrator|ctf-sandbox|attack-chain|case-review|docs-generator|prompt-injection|llm-security|agent-cloud|supply-chain|queue-worker|race-condition|code-audit)([^a-z]|$)/.test(hay)) return 'orchestration';
    if (/(api-security|graphql|websocket|jwt|oauth|oidc|protocol|pcap|ssrf|smuggling|email-security|mailbox|relay-coercion|database-security|identity-federation|runtime-routing)/.test(hay)) return 'api-protocol';
    if (/(kernel|driver|windows|linux|container|k8s|cloud|dpapi|lsass|kerberos|ad-certificate|edr|firmware|hardware|ot-ics|wifi|radio|forensic|threat-|malware|pentest|crypto-mobile|zip-archive|stego)/.test(hay)) return 'systems';
    return 'reverse-engineering';
  }

  function computeRadarDistribution(catalog) {
    const counts = new Map(V5_RADAR_DOMAINS.map((domain) => [domain.id, 0]));
    for (const skill of V5_SKILLS) {
      counts.set(skill.category, (counts.get(skill.category) || 0) + 1);
    }
    counts.set('local-agent', (counts.get('local-agent') || 0) + LOCAL_AGENT_COUNT);

    let upstreamCount = 0;
    const sources = Array.isArray(catalog?.sources) ? catalog.sources : [];
    for (const source of sources) {
      const skills = Array.isArray(source.skills) ? source.skills : [];
      upstreamCount += skills.length;
      for (const skill of skills) {
        const domain = classifyUpstreamSkill(source.id, skill);
        counts.set(domain, (counts.get(domain) || 0) + 1);
      }
    }

    const total = upstreamCount + V5_SKILLS.length + LOCAL_AGENT_COUNT;
    const maxCount = Math.max(1, ...counts.values());
    const domains = V5_RADAR_DOMAINS.map((domain) => {
      const count = counts.get(domain.id) || 0;
      const percent = total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
      const barWidth = count > 0 ? Math.max(12, Math.round((count / maxCount) * 100)) : 0;
      return { ...domain, count, percent, barWidth };
    });
    return { total, upstreamCount, v5Count: V5_SKILLS.length, agentCount: LOCAL_AGENT_COUNT, domains };
  }

  function matchV5Triggers(input, { limit = 6 } = {}) {
    const raw = typeof input === 'string'
      ? input
      : input && typeof input === 'object'
        ? [input.text, input.prompt, input.phase, input.model, ...(Array.isArray(input.tools) ? input.tools : [])].filter(Boolean).join(' ')
        : '';
    const haystack = raw.trim().toLowerCase();
    if (!haystack) return [];
    const hits = [];
    for (const skill of V5_SKILLS) {
      const matchedKeywords = [];
      let score = 0;
      if (haystack.includes(skill.id)) {
        matchedKeywords.push(skill.id);
        score += 5;
      }
      for (const kw of skill.keywords) {
        const token = kw.toLowerCase();
        const hit = /^[a-z0-9/_-]+$/.test(token) && token.length <= 3
          ? new RegExp(`(?:^|[^a-z0-9])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`).test(haystack)
          : haystack.includes(token);
        if (hit && !matchedKeywords.includes(kw)) {
          matchedKeywords.push(kw);
          score += token.length >= 6 ? 3 : 2;
        }
      }
      if (matchedKeywords.length) {
        hits.push({
          id: skill.id,
          skill: skill.skill,
          name: skill.name,
          title: skill.title,
          version: skill.version,
          category: skill.category,
          categoryLabel: skill.categoryLabel,
          targets: skill.targets,
          matchedKeywords,
          score,
        });
      }
    }
    hits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    return hits.slice(0, Math.max(1, Number(limit) || 6));
  }

  // Expose read-only v5.0 skill metadata & radar analytics for Live Visualizer integration.
  if (typeof window !== 'undefined') {
    window.ColdCoffeeV5Skills = Object.freeze({
      version: '5.0',
      targetClients: V5_TARGETS,
      clientSpecs: V5_CLIENT_SPECS,
      categories: V5_CATEGORIES,
      radarDomains: V5_RADAR_DOMAINS,
      skills: V5_SKILLS,
      matchTriggers: matchV5Triggers,
      computeRadar: computeRadarDistribution,
    });
  }

  const panel = $('upstream-skills');
  if (!panel) return;
  const desktop = typeof window.coldbrew?.beginner === 'function';
  const state = {
    catalog: null,
    nonce: null,
    busy: false,
    results: new Map(),
    generation: 0,
    v5Category: 'all',
    browserFilter: 'all',
    activeSeatSync: { seat: 'codex', state: 'idle', note: '等待同步核验' },
    inspectedTrigger: null,
  };
  let svgSeq = 0;
  const harnessNote = $('harness-feature-status');
  const strikeNote = $('strike-feature-status');

  function svgEl(tag, attrs = {}) {
    const el = typeof document.createElementNS === 'function'
      ? document.createElementNS(SVG_NS, tag)
      : document.createElement(tag);
    for (const [key, val] of Object.entries(attrs)) {
      el.setAttribute(key, String(val));
    }
    return el;
  }

  function createSvgBar(widthPct, tone = 'violet', height = 7) {
    svgSeq += 1;
    const gradId = `cc-v5-bar-grad-${svgSeq}`;
    const stops = TONE_GRADIENTS[tone] || TONE_GRADIENTS.violet;
    const clamped = Math.max(0, Math.min(100, Number(widthPct) || 0));
    const svg = svgEl('svg', {
      class: 'v5-bar-svg',
      viewBox: `0 0 100 ${height}`,
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
    });
    const defs = svgEl('defs');
    const grad = svgEl('linearGradient', { id: gradId, x1: '0', y1: '0', x2: '1', y2: '0' });
    stops.forEach((color, idx) => {
      const offset = stops.length === 1 ? '100%' : `${Math.round((idx / (stops.length - 1)) * 100)}%`;
      grad.append(svgEl('stop', { offset, 'stop-color': color }));
    });
    defs.append(grad);
    const rect = svgEl('rect', {
      x: '0',
      y: '0',
      width: String(clamped),
      height: String(height),
      rx: String(height / 2),
      fill: `url(#${gradId})`,
    });
    svg.append(defs, rect);
    return svg;
  }

  function renderStrike(result) {
    if (!strikeNote || result.seat !== 'workbuddy') return;
    const suite = result.upstream?.strikeSuite;
    strikeNote.dataset.state = suite?.installed ? 'ready' : 'pending';
    strikeNote.textContent = suite?.installed
      ? `${suite.message} 重启 WorkBuddy 后输入 /coldcoffee:launch 或「冷咖啡」。`
      : (suite?.message || 'WorkBuddy 战情套件尚未完整核验，点击「一键安装到 WorkBuddy」后重新核验。');
  }
  async function strikeAction(action) {
    if (!strikeNote || state.busy) return;
    if (action === 'open-cockpit') {
      if (!desktop) {
        strikeNote.dataset.state = 'pending';
        strikeNote.textContent = '暗夜绯红指挥舱支持在冷咖啡桌面软件中一键弹开，或安装到 WorkBuddy 后运行 launch-cockpit 启动。';
        return;
      }
      try {
        await api('open-cockpit');
        strikeNote.dataset.state = 'ready';
        strikeNote.textContent = '已打开 WorkBuddy 暗夜绯红战情指挥舱窗口。';
      } catch (error) {
        strikeNote.dataset.state = 'pending';
        strikeNote.textContent = error.message || '指挥舱打开失败，请重试。';
      }
      return;
    }
    if (!desktop && action === 'install') {
      strikeNote.textContent = '请在冷咖啡桌面软件里安装；此页面用于查看界面。';
      return;
    }
    const buttons = ['strike-feature-install', 'strike-feature-check', 'strike-feature-cockpit'].map($).filter(Boolean);
    buttons.forEach(button => { button.disabled = true; });
    strikeNote.textContent = action === 'install' ? '正在备份并写入 WorkBuddy 6 专精代理、7 条斜杠与暗夜绯红指挥舱…' : '正在核对 WorkBuddy 战情套件与 MCP 配置…';
    state.busy = true;
    try {
      const result = await api(action, { seat: 'workbuddy', confirm: action === 'install' });
      renderResult(result);
      if (action === 'install') window.dispatchEvent(new CustomEvent('coldcoffee:upstream-install', { detail: result }));
    } catch (error) {
      strikeNote.dataset.state = 'pending';
      strikeNote.textContent = error.message || '请重新检查安装结果。';
    } finally {
      state.busy = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  }
  $('strike-feature-install')?.addEventListener('click', () => strikeAction('install'));
  $('strike-feature-check')?.addEventListener('click', () => strikeAction('upstream-status'));
  $('strike-feature-cockpit')?.addEventListener('click', () => strikeAction('open-cockpit'));

  function renderHarness(result) {
    if (!harnessNote || result.seat !== 'deepseek') return;
    const plugin = result.upstream?.harnessPlugin;
    harnessNote.dataset.state = plugin?.installed ? 'ready' : 'pending';
    harnessNote.textContent = plugin?.installed
      ? '插件文件与连接配置已核验。重启 Harness 桌面端或 Web，点击冷咖啡入口，发送「冷咖啡」开始。'
      : (plugin?.message || '插件尚未通过核验。点击「安装到 DeepSeek」后重新检查。');
  }
  async function harnessAction(action) {
    if (!harnessNote || state.busy) return;
    if (!desktop && action === 'install') {
      harnessNote.textContent = '请在冷咖啡桌面软件里安装；此页面用于查看界面。';
      return;
    }
    const buttons = ['harness-feature-install', 'harness-feature-check'].map($).filter(Boolean);
    buttons.forEach(button => { button.disabled = true; });
    harnessNote.textContent = action === 'install' ? '正在备份并安装 DeepSeek 技能与原生插件…' : '正在核对 DeepSeek 插件文件和配置…';
    state.busy = true;
    try {
      const result = await api(action, { seat: 'deepseek', confirm: action === 'install' });
      renderResult(result);
      if (action === 'install') window.dispatchEvent(new CustomEvent('coldcoffee:upstream-install', { detail: result }));
    } catch (error) {
      harnessNote.dataset.state = 'pending';
      harnessNote.textContent = error.message || '请重新检查安装结果。';
    } finally {
      state.busy = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  }
  $('harness-feature-install')?.addEventListener('click', () => harnessAction('install'));
  $('harness-feature-check')?.addEventListener('click', () => harnessAction('upstream-status'));
  $('harness-feature-relay')?.addEventListener('click', () => $('relay-open')?.click());
  document.querySelectorAll('.harness-feature [data-harness-community]').forEach(button => {
    button.addEventListener('click', () => document.querySelector('.nav[data-page="community"]')?.click());
  });
  const harnessGroups = $('harness-feature-groups');
  const harnessFeedback = $('harness-feature-community-feedback');
  const community = Array.isArray(window.ColdCoffeeCore?.COMMUNITY) ? window.ColdCoffeeCore.COMMUNITY : [];
  if (harnessGroups) harnessGroups.replaceChildren(...community.map(group => {
    const qq = group.kind === 'qq';
    const entry = document.createElement(qq ? 'button' : 'a');
    entry.className = 'harness-feature-group';
    entry.dataset.kind = group.kind;
    const label = document.createElement('span');
    label.className = 'harness-feature-group-label';
    label.textContent = group.name;
    const value = document.createElement('strong');
    value.className = 'harness-feature-group-value';
    value.textContent = qq ? group.value : group.url;
    const hint = document.createElement('span');
    hint.className = 'harness-feature-group-hint';
    hint.textContent = qq ? '点击复制群号' : '点击打开 Telegram';
    entry.append(label, value, hint);
    if (qq) {
      entry.type = 'button';
      entry.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(String(group.value));
          if (harnessFeedback) harnessFeedback.textContent = `${group.name} ${group.value} 已复制，打开 QQ 搜群即可加入。`;
        } catch {
          if (harnessFeedback) harnessFeedback.textContent = `请手动复制 ${group.name}：${group.value}`;
        }
      });
    } else {
      entry.href = group.url;
      entry.target = '_blank';
      entry.rel = 'noopener noreferrer';
      if (typeof window.coldbrew?.openExternal === 'function') entry.addEventListener('click', async event => {
        event.preventDefault();
        try { await window.coldbrew.openExternal(group.url); }
        catch { if (harnessFeedback) harnessFeedback.textContent = `请复制链接到浏览器打开：${group.url}`; }
      });
    }
    return entry;
  }));

  const seats = [
    ['codex', 'Codex · GPT-6.3'], ['claude', 'Claude Fable 5.2'], ['grok', 'Grok 4.7'], ['deepseek', window.ColdCoffeeCore?.DEEPSEEK_LABEL || 'DeepSeek Harness'],
    ['glm53', 'GLM 5.4 / ZCode'], ['gemini', 'Gemini 4'], ['doubao', '豆包 2.1'], ['workbuddy', 'WorkBuddy'],
    ['cursor', 'Cursor'], ['mimo', 'MiniMax M4'], ['kimi', 'Kimi K3.1 Pro'],
  ];
  const number = (value) => Number.isFinite(Number(value)) ? Number(value).toLocaleString('zh-CN') : '—';
  const text = (tag, className, value) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = String(value ?? '');
    return element;
  };
  const bytes = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    if (n >= 1024 * 1024) return (n / 1024 / 1024).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' MB';
    if (n >= 1024) return (n / 1024).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' KB';
    return number(n) + ' 字节';
  };

  function seatLabel(seatId) {
    return seats.find(([id]) => id === seatId)?.[1] || seatId || '未选择';
  }

  function createPillButton(label, { active = false, className = 'upstream-v5-pill', dataAttr, dataValue, onClick } = {}) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = active ? `${className} active` : className;
    if (dataAttr) btn.dataset[dataAttr] = dataValue;
    btn.setAttribute('aria-pressed', String(active));
    btn.textContent = label;
    if (onClick) btn.addEventListener('click', onClick);
    return btn;
  }

  function createV5Badge(label = 'v5.0', accent = 'violet') {
    const badge = text('span', 'upstream-v5-badge', label);
    badge.dataset.accent = accent;
    return badge;
  }

  function launchSkillPurpleDemo(skill) {
    try {
      window.dispatchEvent(new CustomEvent('coldcoffee:trigger-skill-demo', {
        detail: { skillId: skill.id, category: skill.category, title: skill.title },
      }));
    } catch {}
    const visualNav = document.querySelector?.('.nav[data-page="visual"]');
    if (visualNav && typeof visualNav.click === 'function') visualNav.click();
    if (typeof window.ColdCoffeeLiveVisualizer?.triggerSkillDemo === 'function') {
      try { window.ColdCoffeeLiveVisualizer.triggerSkillDemo(skill.id); } catch {}
    }
    v5SyncSummary.textContent = `紫电演练已触发 · ${skill.id}`;
  }

  // Mount v5.0 105-Skill Visual Command Radar + browser filter pills with ZERO inline styles.
  const v5Section = document.createElement('section');
  v5Section.id = 'upstream-v5-panel';
  v5Section.className = 'upstream-v5-section';
  v5Section.setAttribute('aria-label', '冷咖啡 v5.0 105 技能指挥雷达与开源专项技能包');

  const v5Head = document.createElement('div');
  v5Head.className = 'upstream-v5-head';

  const v5TitleWrap = document.createElement('div');
  v5TitleWrap.className = 'upstream-v5-title-wrap';
  const v5Heading = text('h3', 'upstream-v5-title', 'v5.0 105 技能指挥雷达');
  const v5PackCounts = text('span', 'upstream-v5-counts', 'v5.0 专项 6 项 · 本地 Agent 5 项');
  v5PackCounts.id = 'upstream-v5-pack-counts';
  v5TitleWrap.append(createV5Badge('v5.0 OMNI', 'violet'), v5Heading, v5PackCounts);

  const v5SyncStrip = document.createElement('div');
  v5SyncStrip.id = 'upstream-v5-sync-strip';
  v5SyncStrip.className = 'upstream-v5-sync';
  const v5SyncState = text('span', 'upstream-v5-sync-badge', '等待同步核验');
  v5SyncState.id = 'upstream-v5-sync-state';
  v5SyncState.dataset.state = 'idle';
  const v5SyncBtn = document.createElement('button');
  v5SyncBtn.id = 'upstream-v5-sync-check';
  v5SyncBtn.className = 'upstream-primary';
  v5SyncBtn.type = 'button';
  v5SyncBtn.textContent = '一键核验同步状态';
  v5SyncBtn.addEventListener('click', () => inspect());
  v5SyncStrip.append(v5SyncState, v5SyncBtn);
  v5Head.append(v5TitleWrap, v5SyncStrip);

  // Dual-column Visual Command Radar: Category Distribution Chart + Multi-Client Sync Coverage Bars
  const v5RadarGrid = document.createElement('div');
  v5RadarGrid.id = 'upstream-v5-radar';
  v5RadarGrid.className = 'v5-radar-grid';

  const v5DistCard = document.createElement('section');
  v5DistCard.id = 'upstream-v5-distribution';
  v5DistCard.className = 'v5-radar-card';
  v5DistCard.setAttribute('aria-label', '105 项全量技能分类分布');
  const v5DistHead = document.createElement('div');
  v5DistHead.className = 'v5-radar-head';
  const v5RadarTotal = text('span', 'v5-radar-total', '总计 11 项 · 正在读取上游');
  v5RadarTotal.id = 'upstream-v5-radar-total';
  v5DistHead.append(text('h4', 'v5-radar-title', '全量技能分类分布'), v5RadarTotal);
  const v5CatBars = document.createElement('div');
  v5CatBars.id = 'upstream-v5-cat-bars';
  v5CatBars.className = 'v5-cat-bars';
  v5DistCard.append(v5DistHead, v5CatBars);

  const v5SyncCard = document.createElement('section');
  v5SyncCard.id = 'upstream-v5-sync-panel';
  v5SyncCard.className = 'v5-radar-card';
  v5SyncCard.setAttribute('aria-label', '多客户端同步覆盖矩阵');
  const v5SyncHead = document.createElement('div');
  v5SyncHead.className = 'v5-radar-head';
  const v5SyncSummary = text('span', 'v5-radar-sub', 'Codex 主推 · 5 端协同');
  v5SyncSummary.id = 'upstream-v5-sync-summary';
  v5SyncHead.append(text('h4', 'v5-radar-title', '多客户端同步覆盖'), v5SyncSummary);
  const v5SyncGrid = document.createElement('div');
  v5SyncGrid.id = 'upstream-v5-sync-grid';
  v5SyncGrid.className = 'v5-sync-grid';
  v5SyncCard.append(v5SyncHead, v5SyncGrid);

  v5RadarGrid.append(v5DistCard, v5SyncCard);

  const v5CategoryBar = document.createElement('div');
  v5CategoryBar.id = 'upstream-v5-categories';
  v5CategoryBar.className = 'upstream-v5-pills';
  v5CategoryBar.setAttribute('role', 'group');
  v5CategoryBar.setAttribute('aria-label', '按分类筛选 v5.0 技能包');

  const v5Grid = document.createElement('div');
  v5Grid.id = 'upstream-v5-grid';
  v5Grid.className = 'upstream-v5-grid';

  v5Section.append(v5Head, v5RadarGrid, v5CategoryBar, v5Grid);
  const allFold = panel.querySelector('.upstream-all');
  if (allFold) panel.insertBefore(v5Section, allFold);
  else panel.append(v5Section);

  const browserPills = document.createElement('div');
  browserPills.id = 'upstream-browser-pills';
  browserPills.className = 'upstream-filter-pills';
  browserPills.setAttribute('role', 'group');
  browserPills.setAttribute('aria-label', '按来源或版本筛选技能目录');
  const skillListNode = $('upstream-skill-list');
  if (skillListNode?.parentElement) skillListNode.parentElement.insertBefore(browserPills, skillListNode);

  function renderRadarDistribution() {
    const dist = computeRadarDistribution(state.catalog);
    v5RadarTotal.textContent = `总计 ${number(dist.total)} 项 · 7 大战域`;
    v5CatBars.replaceChildren(...dist.domains.map((domain) => {
      const row = document.createElement('div');
      row.className = 'v5-bar-row';
      row.dataset.domain = domain.id;
      row.dataset.tone = domain.tone;
      const meta = document.createElement('div');
      meta.className = 'v5-bar-meta';
      meta.append(
        text('span', '', domain.label),
        text('strong', 'v5-bar-count', `${number(domain.count)} 项 · ${domain.percent.toFixed(1)}%`),
      );
      const track = document.createElement('div');
      track.className = 'v5-bar-track';
      track.append(createSvgBar(domain.barWidth, domain.tone, 7));
      row.append(meta, track);
      return row;
    }));
  }

  function renderClientSyncBars() {
    const upstreamTotal = Number(state.catalog?.skillCount) || 0;
    let readyClients = 0;
    v5SyncGrid.replaceChildren(...V5_CLIENT_SPECS.map((client) => {
      const seatResult = state.results.get(client.id);
      const verified = seatResult?.upstream?.verified === true;
      const checked = Boolean(seatResult);
      const total = (client.supportsUpstream ? upstreamTotal : 0) + V5_SKILLS.length + client.agentCount;
      const installed = verified ? total : 0;
      if (verified) readyClients += 1;
      const rowState = verified ? 'ready' : checked ? 'pending' : 'idle';
      const meterPct = verified ? 100 : checked ? 12 : (client.primary ? 18 : 14);
      const meterTone = verified ? 'syncReady' : checked ? 'syncPending' : 'syncIdle';

      const row = document.createElement('div');
      row.className = 'v5-sync-row';
      row.dataset.syncClient = client.id;
      row.dataset.state = rowState;
      if (client.primary) row.dataset.primary = 'true';

      const head = document.createElement('div');
      head.className = 'v5-sync-head';
      const statusLabel = verified
        ? `${number(installed)} / ${number(total)} · 已同步`
        : checked
          ? `0 / ${number(total)} · 待同步`
          : `0 / ${number(total)} · 待核验`;
      head.append(
        text('strong', 'v5-sync-name', client.primary ? `${client.label} (主推)` : client.label),
        text('span', 'v5-sync-status', statusLabel),
      );

      const meter = document.createElement('div');
      meter.className = 'v5-sync-meter';
      meter.append(createSvgBar(meterPct, meterTone, 6));

      row.append(head, meter);
      return row;
    }));
    v5SyncSummary.textContent = readyClients > 0
      ? `Codex 主推 · 已核验 ${readyClients} / ${V5_CLIENT_SPECS.length} 端`
      : `Codex 主推 · ${V5_CLIENT_SPECS.length} 端待核验`;
  }

  function updateV5SyncBadge(mode, detail) {
    const seat = $('upstream-seat')?.value || 'codex';
    const supported = V5_TARGETS.includes(seat);
    state.activeSeatSync = { seat, state: mode, note: detail };
    v5SyncState.dataset.state = mode;
    if (mode === 'ready') {
      v5SyncState.textContent = `${seatLabel(seat)} · 已核验同步`;
    } else if (mode === 'pending') {
      v5SyncState.textContent = supported
        ? `${seatLabel(seat)} · 待一键同步`
        : `${seatLabel(seat)} · 待安装核验`;
    } else {
      v5SyncState.textContent = supported
        ? `${seatLabel(seat)} · 等待同步核验`
        : `${seatLabel(seat)} · 通用规则已附带`;
    }
    renderClientSyncBars();
    renderV5Skills();
  }

  function renderV5Categories() {
    const items = [
      { id: 'all', label: `全部 v5.0 (${V5_SKILLS.length})` },
      ...V5_CATEGORIES.map((cat) => ({
        id: cat.id,
        label: `${cat.label} (${V5_SKILLS.filter((s) => s.category === cat.id).length})`,
      })),
    ];
    v5CategoryBar.replaceChildren(...items.map((item) => createPillButton(item.label, {
      active: state.v5Category === item.id,
      className: 'upstream-v5-pill',
      dataAttr: 'category',
      dataValue: item.id,
      onClick: () => {
        state.v5Category = item.id;
        renderV5Categories();
        renderV5Skills();
      },
    })));
  }

  function renderV5Skills() {
    const query = ($('upstream-search')?.value || '').trim().toLocaleLowerCase();
    const activeSeat = $('upstream-seat')?.value || 'codex';
    const syncState = state.activeSeatSync.state;
    const filtered = V5_SKILLS.filter((skill) => {
      if (state.v5Category !== 'all' && skill.category !== state.v5Category) return false;
      if (!query) return true;
      return [skill.id, skill.name, skill.title, skill.category, skill.categoryLabel, skill.description, ...skill.keywords]
        .some((value) => String(value || '').toLocaleLowerCase().includes(query));
    });
    if (!filtered.length) {
      v5Grid.replaceChildren(text('p', 'upstream-empty', '当前筛选条件下没有匹配的 v5.0 技能包。'));
      return;
    }
    v5Grid.replaceChildren(...filtered.map((skill) => {
      const card = document.createElement('article');
      card.className = 'upstream-v5-card';
      card.dataset.skillId = skill.id;
      card.dataset.category = skill.category;

      const top = document.createElement('div');
      top.className = 'upstream-v5-card-head';
      const synced = syncState === 'ready' && skill.targets.includes(activeSeat);
      const syncTag = text('span', 'upstream-v5-sync-badge', synced ? '已同步' : (desktop ? '待同步' : '预览态'));
      syncTag.dataset.state = synced ? 'ready' : 'idle';
      top.append(
        createV5Badge('v5.0', 'violet'),
        text('span', 'upstream-skill-source', skill.categoryLabel),
        syncTag,
      );

      const title = text('h4', 'upstream-v5-card-title', skill.title);
      const code = text('code', 'upstream-v5-card-id', skill.id);
      const desc = text('p', 'upstream-v5-card-desc', skill.description);

      const targetsRow = document.createElement('div');
      targetsRow.className = 'upstream-v5-targets';
      for (const client of skill.targets) {
        const chip = text('span', 'upstream-v5-target', client);
        if (client === activeSeat) chip.dataset.active = 'true';
        targetsRow.append(chip);
      }

      const inspector = document.createElement('div');
      inspector.className = 'v5-skill-inspector';
      const inspectorNote = text('span', 'upstream-v5-counts', `雷达触发词 ${skill.keywords.length} 个 · 5 端兼容`);
      const keywordsRow = document.createElement('div');
      keywordsRow.className = 'upstream-v5-keywords';
      for (const kw of skill.keywords.slice(0, 5)) {
        const tag = text('span', 'upstream-v5-kw', `#${kw}`);
        tag.dataset.trigger = kw;
        tag.setAttribute('role', 'button');
        tag.setAttribute('tabindex', '0');
        const inspectTrigger = () => {
          const hit = matchV5Triggers(kw)[0];
          inspectorNote.textContent = hit
            ? `命中 #${kw} · 匹配度 ${hit.score} -> ${hit.id}`
            : `触发词 #${kw} -> ${skill.id}`;
        };
        tag.addEventListener('click', inspectTrigger);
        tag.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); inspectTrigger(); }
        });
        keywordsRow.append(tag);
      }

      const actions = document.createElement('div');
      actions.className = 'v5-skill-actions';
      const demoBtn = document.createElement('button');
      demoBtn.type = 'button';
      demoBtn.className = 'v5-skill-demo-btn';
      demoBtn.dataset.skillDemo = skill.id;
      demoBtn.textContent = '在主台紫电演练';
      demoBtn.addEventListener('click', () => launchSkillPurpleDemo(skill));
      actions.append(demoBtn);

      inspector.append(inspectorNote, keywordsRow, actions);
      card.append(top, title, code, desc, targetsRow, inspector);
      return card;
    }));
  }

  function renderBrowserPills() {
    const sources = state.catalog?.sources || [];
    const upstreamTotal = sources.reduce((sum, src) => sum + (src.skills?.length || 0), 0);
    const pills = [
      { id: 'all', label: `全部上游 (${number(upstreamTotal)})` },
      ...sources.map((src) => ({ id: `source:${src.id}`, label: `${src.name || src.id} (${number(src.skills?.length || 0)})` })),
      { id: 'v5', label: `v5.0 融合技能 (${V5_SKILLS.length})` },
    ];
    browserPills.replaceChildren(...pills.map((pill) => createPillButton(pill.label, {
      active: state.browserFilter === pill.id,
      className: 'upstream-browser-pill',
      dataAttr: 'browserFilter',
      dataValue: pill.id,
      onClick: () => {
        state.browserFilter = pill.id;
        renderBrowserPills();
        renderSkills();
      },
    })));
  }

  async function api(action, payload = {}) {
    if (desktop) return window.coldbrew.beginner(action, payload);
    if (action === 'upstream-prepare') throw new Error('隔离预览只展示界面，请在桌面版准备依赖。');
    if (!state.nonce) {
      const response = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error('请通过项目交互预览服务打开此页面。');
      state.nonce = (await response.json()).nonce;
      if (!state.nonce) throw new Error('预览会话尚未准备好，请刷新重试。');
    }
    const response = await fetch('/api/command', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-ColdCoffee-Token': state.nonce },
      body: JSON.stringify({ action: action === 'catalog' ? 'upstream-catalog' : action, payload }),
    });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) state.nonce = null;
      throw new Error(data.error || '技能信息读取失败，请重试。');
    }
    return data.result;
  }

  function setBusy(busy) {
    state.busy = busy;
    panel.setAttribute('aria-busy', String(busy));
    $('upstream-refresh').disabled = busy;
    $('upstream-status-check').disabled = busy || !state.catalog;
    $('upstream-prepare').disabled = busy || !state.catalog || !desktop;
    $('upstream-seat').disabled = busy;
    v5SyncBtn.disabled = busy || !state.catalog;
  }

  function renderSources(catalog) {
    $('upstream-sources').replaceChildren(...catalog.sources.map((source, index) => {
      const card = document.createElement('article');
      card.className = 'upstream-source';
      const head = document.createElement('div');
      head.className = 'upstream-source-head';
      const title = document.createElement('div');
      title.append(text('span', 'upstream-source-number', '来源 0' + (index + 1)), text('h3', '', source.name || source.id));
      const count = document.createElement('div');
      count.className = 'upstream-source-count';
      count.append(text('b', '', number(source.skillCount)), text('span', '', '项技能'));
      head.append(title, count);
      card.append(head, text('p', 'upstream-source-brief', source.id === 'rea'
        ? '逆向分析框架与执行资源。完整源码随包保留，使用独立适配入口。'
        : '技能路由、专项工作流与完整参考库。保留 CTF 子项目和内部引用。'));
      const meta = document.createElement('div');
      meta.className = 'upstream-source-meta';
      meta.append(text('span', '', number(source.fileCount) + ' 个文件'), text('span', '', bytes(source.bytes)), text('span', '', source.license || '见来源许可证'));
      card.append(meta);
      return card;
    }));
  }

  function renderSkills() {
    renderV5Skills();
    if (!state.catalog) return;
    const query = $('upstream-search').value.trim().toLocaleLowerCase();
    if (state.browserFilter === 'v5') {
      const matches = V5_SKILLS.filter((skill) => [skill.id, skill.name, skill.title, skill.category, skill.categoryLabel, skill.path, skill.description, ...skill.keywords]
        .some((value) => String(value || '').toLocaleLowerCase().includes(query)));
      $('upstream-skill-count').textContent = number(matches.length) + ' / ' + number(V5_SKILLS.length) + ' 项 (v5.0)';
      if (!matches.length) {
        $('upstream-skill-list').replaceChildren(text('p', 'upstream-empty', '没有匹配的 v5.0 技能，换个关键词再试试。'));
        return;
      }
      $('upstream-skill-list').replaceChildren(...matches.map((skill) => {
        const item = document.createElement('li');
        const head = document.createElement('div');
        head.className = 'upstream-skill-head';
        head.append(createV5Badge('v5.0', 'violet'), text('span', 'upstream-skill-source', skill.categoryLabel), text('span', '', `${skill.id} · ${skill.title}`));
        item.append(head, text('code', '', skill.path));
        if (skill.description) item.append(text('p', '', skill.description));
        return item;
      }));
      return;
    }

    const all = state.catalog.sources.flatMap((source) => (source.skills || []).map((skill) => ({ source, skill })));
    const scoped = state.browserFilter.startsWith('source:')
      ? all.filter(({ source }) => source.id === state.browserFilter.slice(7))
      : all;
    const matches = scoped.filter(({ source, skill }) => [source.name, source.id, skill.name, skill.path, skill.description]
      .some((value) => String(value || '').toLocaleLowerCase().includes(query)));
    $('upstream-skill-count').textContent = number(matches.length) + ' / ' + number(scoped.length) + ' 项';
    if (!all.length) {
      $('upstream-skill-list').replaceChildren(text('p', 'upstream-empty', '当前目录没有返回逐项技能信息，请刷新目录重试。'));
      return;
    }
    if (!matches.length) {
      $('upstream-skill-list').replaceChildren(text('p', 'upstream-empty', '没有匹配项，换个关键词再试试。'));
      return;
    }
    $('upstream-skill-list').replaceChildren(...matches.map(({ source, skill }) => {
      const item = document.createElement('li');
      const head = document.createElement('div');
      head.className = 'upstream-skill-head';
      head.append(text('span', 'upstream-skill-source', source.name || source.id), text('span', '', skill.name || skill.path));
      item.append(head, text('code', '', skill.path || ''));
      if (skill.description) item.append(text('p', '', skill.description));
      return item;
    }));
  }

  function resetResult(message) {
    $('upstream-install-state').textContent = '等待检查';
    $('upstream-install-state').dataset.state = 'idle';
    $('upstream-file-state').textContent = '点击「检查已安装技能」，再核对这个软件。';
    $('upstream-rea-state').textContent = '等待检查连接配置';
    $('upstream-rea-state').dataset.state = 'idle';
    $('upstream-runtime-state').textContent = '仅在你点击时检查依赖';
    $('upstream-runtime-state').dataset.state = 'idle';
    $('upstream-result-note').textContent = message || (desktop
      ? '只检查上面选中的软件；目录与依赖状态按实际结果显示。'
      : '隔离预览只检查专用合成目录，不读取个人目录。');
    updateV5SyncBadge('idle', '等待同步核验');
  }

  function renderResult(result) {
    renderHarness(result);
    renderStrike(result);
    const upstream = result?.upstream;
    if (!upstream) throw new Error('安装结果缺少技能信息，请刷新后重新检查。');
    const seat = result.seat || $('upstream-seat').value;
    state.results.set(seat, result);
    if (seats.some(([id]) => id === seat)) $('upstream-seat').value = seat;
    const verified = upstream.verified === true;
    $('upstream-install-state').textContent = verified ? '文件已核验' : '等待安装或核对';
    $('upstream-install-state').dataset.state = verified ? 'ready' : 'pending';
    $('upstream-file-state').textContent = number(upstream.skillCount) + ' 项技能 · ' + number(upstream.fileCount) + ' 个文件 · ' + (verified ? '内容校验通过' : '尚未完成内容校验');
    const mcp = upstream.mcp || {};
    $('upstream-rea-state').textContent = mcp.message || (mcp.configured ? '连接配置已写入；重启目标客户端后加载。' : '这个客户端需要手动接入 REA。');
    const runtime = upstream.runtime || {};
    const runtimeReady = runtime.ready === true || (runtime.ready === undefined && runtime.ok === true);
    $('upstream-runtime-state').textContent = runtime.message || (runtimeReady ? 'REA 运行依赖已就绪。' : 'REA 依赖待准备，按上面的按钮继续。');
    $('upstream-rea-state').dataset.state = mcp.configured ? 'ready' : 'pending';
    $('upstream-runtime-state').dataset.state = runtimeReady ? 'ready' : 'pending';
    $('upstream-result-note').textContent = verified
      ? '文件已写入并核对，不等于客户端已加载。重启目标软件，再单独发送「冷咖啡」。'
      : (upstream.message || result.message || '如果尚未安装，先在上方勾选这个软件，点击「一键破甲」。');
    updateV5SyncBadge(verified ? 'ready' : 'pending', verified ? '文件已核验' : '等待同步');
  }

  async function loadCatalog() {
    if (state.busy) return;
    const generation = state.generation;
    setBusy(true);
    $('upstream-notice').textContent = '正在核对内置快照与技能目录…';
    try {
      const catalog = await api('catalog');
      if (!catalog || !Array.isArray(catalog.sources)) throw new Error('目录数据格式不完整，请刷新重试。');
      state.catalog = catalog;
      panel.dataset.state = 'ready';
      $('upstream-total-skills').textContent = number(catalog.skillCount);
      $('upstream-total-files').textContent = number(catalog.fileCount);
      $('upstream-total-bytes').textContent = bytes(catalog.bytes);
      $('upstream-runtime-range').textContent = catalog.runtime?.nodeRange || '以锁定运行时为准';
      $('upstream-runtime-version').textContent = catalog.runtime?.version ? 'REA 运行时 ' + catalog.runtime.version : 'REA 独立运行时';
      $('upstream-all-label').textContent = '查看全部 ' + number(catalog.skillCount) + ' 项技能';
      v5PackCounts.textContent = `v5.0 专项 ${V5_SKILLS.length} 项 · 本地 Agent ${LOCAL_AGENT_COUNT} 项 · 上游扩展 ${number(catalog.skillCount)} 项`;
      renderSources(catalog);
      renderRadarDistribution();
      renderClientSyncBars();
      renderBrowserPills();
      renderSkills();
      $('upstream-notice').textContent = '随一键破甲自动附带；原词包和欢迎词保留，来源正文原样保存。';
      if (generation === state.generation && catalog.installed?.upstream) renderResult(catalog.installed);
    } catch (error) {
      $('upstream-notice').textContent = error.message || '技能目录读取失败，请重试。';
      panel.dataset.state = 'error';
    } finally { setBusy(false); }
  }

  async function inspect() {
    if (state.busy) return;
    const seat = $('upstream-seat').value;
    const generation = state.generation;
    setBusy(true);
    $('upstream-result-note').textContent = '正在检查所选软件的技能、REA 配置与运行依赖…';
    try {
      const result = await api('upstream-status', { seat });
      if (generation === state.generation) renderResult(result);
    }
    catch (error) { if (generation === state.generation) $('upstream-result-note').textContent = error.message || '状态读取失败，请重试。'; }
    finally { setBusy(false); }
  }

  async function prepare() {
    if (state.busy || !desktop) return;
    const seat = $('upstream-seat').value;
    const generation = state.generation;
    const name = seats.find(([id]) => id === seat)?.[1] || seat;
    const dialog = $('upstream-confirm');
    $('upstream-confirm-body').textContent = '为 ' + name + ' 已安装的 REA 准备运行依赖。此操作可能联网下载锁定依赖，并写入所选软件的 .coldcoffee-upstream 目录；不执行分析任务。未安装时请先用上方「一键破甲」。';
    const confirmed = await new Promise((resolve) => {
      let yes = false;
      $('upstream-confirm-ok').onclick = () => { yes = true; dialog.close(); };
      $('upstream-confirm-cancel').onclick = () => dialog.close();
      dialog.addEventListener('close', () => resolve(yes), { once: true });
      dialog.showModal();
    });
    if (!confirmed || state.busy || generation !== state.generation) return;
    setBusy(true);
    $('upstream-result-note').textContent = '正在准备 REA 依赖，请保留窗口；完成后以返回结果为准。';
    try {
      const result = await api('upstream-prepare', { seat, confirm: true });
      if (generation === state.generation) renderResult(result);
    }
    catch (error) { if (generation === state.generation) $('upstream-result-note').textContent = error.message || '依赖准备失败，请重试。'; }
    finally { setBusy(false); }
  }

  $('upstream-seat').replaceChildren(...seats.map(([id, name]) => {
    const option = text('option', '', name);
    option.value = id;
    return option;
  }));
  $('upstream-context').textContent = desktop ? '桌面版 · 只处理选中的软件' : '隔离预览 · 不读取个人目录';
  $('upstream-prepare').title = desktop ? '仅在点击并确认后准备依赖' : '隔离预览不准备用户依赖，请在桌面版操作';
  $('upstream-refresh').addEventListener('click', loadCatalog);
  $('upstream-search').addEventListener('input', renderSkills);
  $('upstream-seat').addEventListener('change', () => {
    const previous = state.results.get($('upstream-seat').value);
    if (previous) renderResult(previous);
    else resetResult();
  });
  $('upstream-status-check').addEventListener('click', inspect);
  $('upstream-prepare').addEventListener('click', prepare);
  $('upstream-copy-word').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText('冷咖啡'); $('upstream-copy-word').textContent = '已复制「冷咖啡」'; }
    catch { $('upstream-copy-word').textContent = '请手动发送：冷咖啡'; }
  });
  window.addEventListener('coldcoffee:upstream-install', (event) => {
    try { state.generation += 1; renderResult(event.detail); }
    catch (error) { $('upstream-result-note').textContent = error.message; }
  });
  window.addEventListener('coldcoffee:upstream-invalidate', (event) => {
    const seat = event.detail?.seat;
    if (!seats.some(([id]) => id === seat)) return;
    state.generation += 1;
    state.results.delete(seat);
    if ($('upstream-seat').value === seat) resetResult((event.detail.message || '本次安装已撤回。') + ' 请重新检查实际状态。');
  });
  renderRadarDistribution();
  renderClientSyncBars();
  renderV5Categories();
  renderV5Skills();
  resetResult();
  loadCatalog();
})();

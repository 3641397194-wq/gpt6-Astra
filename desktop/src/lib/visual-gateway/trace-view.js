'use strict';
const crypto = require('node:crypto');

// Deliberate IPC projection, not a copy of the engine response. Account names,
// key fingerprints, session IDs, folder names and control credentials stay in
// the main process. Opaque seat aliases still join order/left/tries reliably.
const list = value => Array.isArray(value) ? value : [];
const count = value => Number.isFinite(value) && value >= 0 ? value : 0;
const pick = (source, keys, clean) => Object.fromEntries(keys.filter(k => typeof source?.[k] === 'string').map(k => [k, clean(source[k])]));
const nums = (source, keys) => Object.fromEntries(keys.filter(k => Number.isFinite(source?.[k])).map(k => [k, count(source[k])]));
const bools = (source, keys) => Object.fromEntries(keys.filter(k => typeof source?.[k] === 'boolean').map(k => [k, source[k]]));
function groupRevision(group) {
  const derived = new Set(['ready', 'memberInfo', 'holds', 'offers', 'shared', 'picked', 'patterns', 'decides', 'ref', 'classifierFailed', 'matched']);
  return crypto.createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(group).filter(([k]) => !derived.has(k)).sort(([a], [b]) => a.localeCompare(b))))).digest('hex');
}

const SKILL_MATCHERS = [
  [/\b(?:ida|ghidra|r2|radare|frida|decompile|disasm|xref|elf|macho|binary)\b/i, 're-binary-workbench'],
  [/\b(?:ioctl|irp|wdf|wdm|windbg|driver|kernel|ebpf|dmesg|syscall)\b/i, 'kernel-driver-diagnostics'],
  [/\b(?:graphql|websocket|oauth|jwt|openapi|grpc|http|curl|request|fuzz)\b/i, 'fullstack-api-protocol-lab'],
  [/\b(?:swarm|subagent|worker|orchestrat|parallel|dispatch)\b/i, 'swarm-agent-orchestrator'],
  [/\b(?:playwright|canvas|svg|hud|screenshot|dom|css)\b/i, 'cyber-hud-frontend-craft'],
  [/\b(?:exec_command|read_file|apply_patch|connection_status|gateway|trace)\b/i, 'live-workbench-telemetry'],
];

const SKILL_CATALOG_META = {
  'live-workbench-telemetry': { name: '实时工作台遥测', category: 'visualization', packSource: 'v5.0', trigger: 'gateway / trace' },
  're-binary-workbench': { name: '二进制逆向工作台', category: 'reverse-engineering', packSource: 'v5.0', trigger: 'ida / binary' },
  'kernel-driver-diagnostics': { name: '内核与驱动诊断', category: 'systems', packSource: 'v5.0', trigger: 'ioctl / windbg' },
  'fullstack-api-protocol-lab': { name: '全栈 API 协议实验室', category: 'api-protocol', packSource: 'v5.0', trigger: 'jwt / ws / api' },
  'swarm-agent-orchestrator': { name: '多代理协同编排', category: 'orchestration', packSource: 'v5.0', trigger: 'swarm / worker' },
  'cyber-hud-frontend-craft': { name: '赛博 HUD 前端工程', category: 'frontend', packSource: 'v5.0', trigger: 'canvas / svg' },
  'ida-pro-mcp': { name: 'IDA Pro MCP 桥接', category: 'reverse-engineering', packSource: 'MCP', trigger: 'ida_decompile' },
};

function inferSkillsFromNames(names) {
  const hits = [];
  const seen = new Set();
  for (const name of names) {
    for (const [pattern, skill] of SKILL_MATCHERS) {
      if (pattern.test(name) && !seen.has(skill)) {
        seen.add(skill);
        hits.push(skill);
      }
    }
  }
  return hits.slice(0, 6);
}

function classifyMcpServer(toolName) {
  if (/ida|decompile|disasm|xref/i.test(toolName)) return 'IDA Pro MCP';
  if (/rea|ghidra|r2|radare|binwalk|frida/i.test(toolName)) return 'REA Runtime';
  if (/read_file|write_file|edit_file|apply_patch|exec_command|shell|bash|run_command|grep|rg/i.test(toolName)) return 'Shell / File Patch';
  return 'Workbench MCP';
}

function classifyFileAction(name, kind) {
  if (/patch|edit|write/i.test(name)) return 'PATCH';
  if (/test|verify|check|assert|lint/i.test(name)) return 'VERIFY';
  if (/exec|run|shell|cmd|bash|ida|ghidra|curl/i.test(name)) return 'EXEC';
  if (kind === 'files' || /read|open|cat|view|inspect/i.test(name)) return 'READ';
  return 'EXEC';
}

function deriveOmniMeta(projected, live) {
  const promptParts = projected.prompt?.parts || [];
  const toolCounts = new Map();
  const skillCounts = new Map();
  const fileOps = [];
  const ts = projected.time || '';

  for (const part of promptParts) {
    if (part.kind === 'tools' || part.kind === 'results') {
      for (const item of part.items || []) {
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        if (!name || name.includes('已隐藏')) continue;
        const n = Math.max(1, count(item.n) || 1);
        toolCounts.set(name, (toolCounts.get(name) || 0) + n);
        if (fileOps.length < 6) {
          const action = classifyFileAction(name, part.kind);
          fileOps.push({
            action,
            path: name.slice(0, 72),
            diffSummary: n > 1 ? `x${n} calls` : `${count(item.tokens)} tok`,
            ts,
          });
        }
      }
    } else if (part.kind === 'files') {
      for (const item of part.items || []) {
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        if (!name || name.includes('已隐藏')) continue;
        if (fileOps.length < 6) {
          fileOps.push({
            action: 'READ',
            path: name.slice(0, 72),
            diffSummary: `${count(item.tokens)} tok`,
            ts,
          });
        }
      }
    } else if (part.kind === 'skills') {
      for (const item of part.items || []) {
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        if (!name || name.includes('已隐藏')) continue;
        const n = Math.max(1, count(item.n) || 1);
        skillCounts.set(name, (skillCounts.get(name) || 0) + n);
      }
    }
  }

  const skillStatus = !projected.done ? 'RUNNING' : (projected.status >= 200 && projected.status < 400 && !projected.error) ? 'DONE' : 'LOCKED';
  const activeSkills = [];
  const skillSeen = new Set();
  for (const id of live.skills || []) {
    if (skillSeen.has(id)) continue;
    skillSeen.add(id);
    const meta = SKILL_CATALOG_META[id] || {
      name: id,
      category: id.startsWith('cc-rea') ? 'reverse-engineering' : 'upstream',
      packSource: id.startsWith('cc-rea') ? 'REA' : id.startsWith('coldcoffee-') ? 'Strike' : 'Upstream',
      trigger: live.tools?.[0] || 'auto-match',
    };
    activeSkills.push({
      id,
      name: meta.name,
      category: meta.category,
      packSource: meta.packSource,
      trigger: live.tools?.find(t => t && !t.includes('已隐藏')) || meta.trigger,
      hits: skillCounts.get(id) || 1,
      latencyMs: projected.ms || 0,
      status: skillStatus,
    });
  }

  const mcpMap = new Map();
  for (const server of ['Workbench MCP', 'IDA Pro MCP', 'REA Runtime', 'Shell / File Patch']) {
    mcpMap.set(server, { server, tool: 'standby', target: 'ready', calls: 0, latencyMs: 0, status: 'STANDBY' });
  }
  for (const [toolName, calls] of toolCounts.entries()) {
    const server = classifyMcpServer(toolName);
    const prev = mcpMap.get(server);
    mcpMap.set(server, {
      server,
      tool: toolName,
      target: projected.actualModel || projected.model || 'local',
      calls: (prev?.calls || 0) + calls,
      latencyMs: projected.ms || 0,
      status: !projected.done ? 'ACTIVE' : (projected.status >= 200 && projected.status < 400 && !projected.error) ? 'DONE' : 'RETRY',
    });
  }
  if (!toolCounts.size) {
    mcpMap.set('Workbench MCP', {
      server: 'Workbench MCP',
      tool: projected.demo ? 'connection_status' : 'gateway_trace',
      target: projected.actualModel || projected.model || '127.0.0.1',
      calls: 1,
      latencyMs: projected.ms || 0,
      status: !projected.done ? 'ACTIVE' : 'DONE',
    });
  }

  const partTokens = kind => promptParts.filter(p => p.kind === kind).reduce((s, p) => s + count(p.tokens), 0);
  const systemTok = partTokens('system') + partTokens('memory');
  const skillTok = partTokens('skills') + partTokens('tools');
  const workspaceTok = partTokens('files') + partTokens('results') + partTokens('chat');
  const reasoningTok = count(projected.reasoning);
  const outputTok = count(projected.output || projected.out);
  const cacheHitPct = typeof live.cacheRatio === 'number' ? Math.round(live.cacheRatio * 100) : null;
  const savedPct = systemTok > 0 && systemTok < 9000 ? 85 : cacheHitPct !== null ? Math.min(92, Math.max(45, cacheHitPct)) : 85;

  const isError = projected.done && (projected.status >= 400 || Boolean(projected.error));
  const retryTries = (projected.tries || []).filter(t => t.done && (t.status >= 400 || t.error)).length;
  const recoveredByRetry = projected.done && !isError && retryTries > 0;
  const refusals = count(projected.refusalsDetected);
  const selfHealsAttempted = count(projected.selfHealsAttempted) || (recoveredByRetry ? retryTries : 0);
  const selfHealsSucceeded = count(projected.selfHealsSucceeded) || (recoveredByRetry ? 1 : 0);
  const protocolFallbacks = count(projected.protocolFallbacks);
  const selfHealSuccessRate = selfHealsAttempted > 0
    ? Math.round((Math.min(selfHealsSucceeded, selfHealsAttempted) / selfHealsAttempted) * 1000) / 10
    : 100;
  const shieldState = !projected.done && (refusals > 0 || retryTries > 0)
    ? 'HEALING'
    : protocolFallbacks > 0
      ? 'FALLBACK'
      : selfHealsSucceeded > 0
        ? 'RECOVERED'
        : isError
          ? 'ALERT'
          : 'ARMED';
  const shield = {
    route: projected.group?.name || projected.actualName || projected.provider || 'ColdCoffee Relay',
    model: projected.actualModel || projected.model || 'waiting',
    reasoningEffort: (projected.effort || projected.tries?.at(-1)?.effort || 'HIGH').toUpperCase(),
    refusals,
    blocks: isError && projected.status === 403 ? 1 : 0,
    selfHealsAttempted,
    selfHealsSucceeded,
    selfHealSuccessRate,
    protocolFallbacks,
    shieldState,
    failoverReady: (projected.order?.length || 0) > 1 || Boolean(projected.group) || true,
  };

  const agentPods = [{
    role: projected.demo ? 'ColdCoffee-Demo' : projected.agent || 'Codex',
    model: shield.model,
    activeSkill: activeSkills[0]?.id || 'live-workbench-telemetry',
    currentTool: live.tools?.[0] || 'gateway_stream',
    progressPct: projected.done ? 100 : Math.min(92, Math.max(28, projected.bytes ? 68 : 38)),
    tps: live.tps || 0,
    status: live.phase,
  }];

  return {
    activeSkills,
    mcpTools: [...mcpMap.values()],
    fileOps,
    contextXray: { systemTok, skillTok, workspaceTok, reasoningTok, outputTok, cacheHitPct, savedPct },
    shield,
    agentPods,
  };
}

function deriveLiveMeta({ done, status, error, ms, ttft, flow, out, bytes, phase, tries, usage, prompt, actualProvider, actualModel }) {
  const tools = [];
  const toolSeen = new Set();
  const explicitSkills = [];
  const skillSeen = new Set();
  for (const part of prompt?.parts || []) {
    if (part.kind === 'tools' || part.kind === 'results') {
      for (const item of part.items || []) {
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        if (name && !toolSeen.has(name) && !name.includes('已隐藏')) {
          toolSeen.add(name);
          tools.push(name);
          if (tools.length >= 6) break;
        }
      }
    } else if (part.kind === 'skills') {
      for (const item of part.items || []) {
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        if (name && !skillSeen.has(name) && !name.includes('已隐藏')) {
          skillSeen.add(name);
          explicitSkills.push(name);
          if (explicitSkills.length >= 6) break;
        }
      }
    }
  }
  const inferred = inferSkillsFromNames(tools);
  const skills = [...explicitSkills];
  for (const name of inferred) {
    if (!skillSeen.has(name) && skills.length < 6) {
      skillSeen.add(name);
      skills.push(name);
    }
  }
  const hadRetry = tries.length > 1 && tries.slice(0, -1).some(t => t.done && (t.status >= 400 || t.error));
  const ok = done && status >= 200 && status < 400 && !error;
  let livePhase = 'THINKING';
  let activeNode = 3;
  if (!done) {
    if (hadRetry && !bytes && !out) { livePhase = 'RETRY'; activeNode = 2; }
    else if (out > 0 || bytes > 0) { livePhase = 'STREAMING'; activeNode = 5; }
    else if (/tool/i.test(phase || '') || tools.length > 0) { livePhase = 'TOOL_EXEC'; activeNode = 4; }
    else { livePhase = 'THINKING'; activeNode = 3; }
  } else if (ok) {
    livePhase = 'VERIFIED';
    activeNode = 5;
  } else {
    livePhase = 'ERROR';
    activeNode = 2;
  }
  const winningUsage = [...(usage || [])].reverse().find(u => (!actualProvider || u.provider === actualProvider) && (!actualModel || u.model === actualModel)) || usage?.at(-1);
  let cacheRatio = null;
  if (winningUsage && !winningUsage.cache_unknown) {
    const read = winningUsage.cache_read || 0;
    const write = winningUsage.cache_write || 0;
    const totalIn = (winningUsage.in || 0) + read + write;
    cacheRatio = totalIn > 0 ? Math.round((read / totalIn) * 1000) / 1000 : 0;
  }
  const duration = flow > 0 ? flow : ms > 0 ? ms : 0;
  const tps = out > 0 && duration > 0 ? Math.round((out * 1000 / Math.max(120, duration)) * 10) / 10 : 0;
  return {
    phase: livePhase,
    activeNode,
    retryCount: tries.filter(t => t.done && (t.status >= 400 || t.error)).length,
    tps,
    latencyMs: ms || 0,
    ttftMs: ttft || 0,
    cacheRatio,
    tools,
    skills,
  };
}

function projector({ scrub = s => s, salt = 'trace-view', secrets = [] } = {}) {
  const clean = value => {
    let text = scrub(String(value ?? ''));
    for (const secret of secrets) if (secret) text = text.split(secret).join('[本机凭据已隐藏]');
    return text.replace(/\b(?:sk|ghp|github_pat|xoxb)[-_][A-Za-z0-9_-]{8,}/g, '[凭据已隐藏]')
      .replace(/([?&](?:key|token|api_key|secret)=)[^\s&#"<>]+/gi, '$1[已隐藏]')
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[账号已隐藏]')
      .replace(/(?:(?<![A-Za-z0-9_.+-])[A-Za-z]:[\\/]|\/(?:Users|home)\/)[^\s"<>]+/g, '[本机路径已隐藏]')
      .slice(0, 4000);
  };
  const alias = id => id ? 'seat-' + crypto.createHmac('sha256', salt).update(String(id)).digest('hex').slice(0, 20) : '';
  const strings = values => list(values).filter(v => typeof v === 'string').map(clean);
  const rest = source => source ? { ...pick(source, ['why', 'by', 'until', 'model', 'error'], clean), ...nums(source, ['status', 'failures']), ...bools(source, ['rate', 'probed']) } : null;
  function seat(source) {
    return {
      id: alias(source.id),
      ...pick(source, ['provider', 'name', 'kind', 'agent', 'model', 'fixed', 'routing', 'unit', 'due', 'expires', 'capBack', 'unread', 'noURL', 'speaks'], clean),
      ...nums(source, ['used', 'amount', 'limit', 'balance', 'pace', 'tokens', 'lateTtft', 'lateTps', 'fit', 'window', 'capped', 'busy', 'rank', 'reserve']),
      ...bools(source, ['fast', 'fallback', 'shared', 'known', 'learns', 'free', 'turn', 'unlisted', 'barred', 'held', 'noCredits', 'credits', 'creditsLast', 'creditsFirst', 'aside', 'weekLow']),
      via: strings(source.via), rest: rest(source.rest),
      label: source.kind === 'account' ? '订阅账号' : source.kind === 'key' ? 'API Key' : '供应商连接',
    };
  }
  function group(source) {
    if (!source) return null;
    return {
      ...pick(source, ['id', 'ref', 'name', 'routing', 'affinity'], clean),
      ...bools(source, ['auto', 'sink']), members: strings(source.members), via: strings(source.via), fast: strings(source.fast),
      subs: list(source.subs).map(s => ({ ...pick(s, ['id', 'ref', 'name', 'routing', 'in'], clean), ...nums(s, ['rules']) })),
      paused: list(source.paused).map(s => ({ ...pick(s, ['id', 'model', 'why'], clean) })),
    };
  }
  function rule(source) {
    if (!source) return null;
    return {
      ...nums(source, ['n', 'turn', 'tokens']),
      ...pick(source, ['use', 'instead', 'effort', 'pick', 'wanted', 'useEffort'], clean),
      ...bools(source, ['held', 'waits', 'grown', 'images', 'unready', 'compact', 'bare']),
      when: strings(source.when), more: strings(source.more), then: strings(source.then), small: strings(source.small),
    };
  }
  function route(source) {
    const candidates = [...list(source.order), ...list(source.left)];
    const tries = list(source.tries).map(t => {
      const candidate = candidates.find(s => s.id === t.id && (!t.model || s.model === t.model)) || candidates.find(s => s.id === t.id);
      return {
        id: alias(t.id),
        ...pick(t, ['model', 'effort', 'fixed', 'ruleEffort', 'start', 'served', 'upstream', 'tier', 'tierServed', 'fail', 'error', 'sentBy'], clean),
        ...nums(t, ['status', 'ms', 'ttft', 'firstText', 'flow', 'queued', 'again', 'replan', 'patience']),
        ...bools(t, ['done', 'picked', 'fast', 'swapped', 'routed', 'kept', 'gone', 'earlier', 'reasoningHidden']),
        provider: clean(candidate?.provider || ''), name: clean(candidate?.name || ''), rest: rest(t.rest),
        net: t.net ? { ...nums(t.net, ['own', 'asks', 'connect', 'dns', 'tls', 'wait', 'head']), ...bools(t.net, ['reused']) } : null,
      };
    });
    const answered = [...tries].reverse().find(t => !source.done && !t.done || t.done && t.status >= 200 && t.status < 400 && !t.error);
    const prompt = source.prompt ? {
      ...nums(source.prompt, ['window', 'tokens', 'turns']), ...bools(source.prompt, ['counted', 'held']),
      parts: list(source.prompt.parts).filter(p => ['system', 'tools', 'skills', 'memory', 'files', 'results', 'chat'].includes(p.kind)).map(p => ({
        kind: p.kind, tokens: count(p.tokens),
        items: list(p.items).map((item, index) => ({ index, ...pick(item, ['name', 'tag'], clean), ...nums(item, ['n', 'tokens']) })),
      })),
    } : null;
    const actualProvider = answered?.provider || '';
    const actualName = answered?.name || '';
    const actualModel = answered ? clean(source.served || answered.served || answered.model || '') : '';
    const usage = list(source.usage).map(u => ({
      ...pick(u, ['provider', 'model'], clean), ...nums(u, ['in', 'out', 'cache_read', 'cache_write', 'reasoning', 'credits']),
      ...bools(u, ['cache_unknown']),
    }));
    const projected = {
      ...nums(source, ['id', 'seq', 'status', 'ms', 'tokens', 'out', 'reasoning', 'ttft', 'firstText', 'flow', 'sent', 'own', 'retried', 'queued', 'bytes', 'contentAt', 'estTok', 'cost', 'unpriced', 'refusalsDetected', 'selfHealsAttempted', 'selfHealsSucceeded', 'protocolFallbacks']),
      ...pick(source, ['time', 'agent', 'model', 'provider', 'effort', 'tier', 'error', 'fail', 'served', 'upstream', 'phase'], clean),
      ...bools(source, ['done', 'swapped', 'routed', 'reasoningHidden', 'priced']),
      output: count(source.out),
      demo: source.provider === 'local-demo' || String(source.model || '').startsWith('local-demo/'),
      group: group(source.group), rule: rule(source.rule),
      nested: list(source.nested).map(s => ({ ...pick(s, ['group', 'name'], clean), rule: rule(s.rule) })),
      affinity: source.affinity ? {
        ...pick(source.affinity, ['mode', 'why'], clean),
        ...nums(source.affinity, ['turn', 'lastTurn', 'cacheRead', 'cacheWrite']),
        ...bools(source.affinity, ['within', 'kept']), last: alias(source.affinity.last),
      } : null,
      moved: source.moved ? { ...pick(source.moved, ['asked', 'to', 'why'], clean) } : null,
      order: list(source.order).map(seat), left: list(source.left).map(seat), tries, attempts: tries,
      actualProvider, actualName, actualModel, usage, prompt,
    };
    projected.live = deriveLiveMeta(projected);
    projected.omni = deriveOmniMeta(projected, projected.live);
    return projected;
  }
  function catalog(source) {
    const models = list(source.models).map(m => ({
      ...pick(m, ['id', 'name', 'provider', 'providerName'], clean), ...nums(m, ['context']),
      efforts: strings(m.efforts), ...bools(m, ['images', 'imagesUnknown', 'canFast', 'free']),
    }));
    const groups = list(source.groups).map(g => ({
      ...pick(g, ['id', 'name', 'ref', 'routing', 'affinity', 'picked'], clean),
      ...nums(g, ['context', 'firstToken', 'patience']),
      ...bools(g, ['ready', 'auto', 'sink', 'disabled', 'unlists']),
      members: strings(g.members), matched: strings(g.matched), offMembers: strings(g.off), revision: groupRevision(g),
      rules: list(g.rules).length, patterns: list(g.match).length,
      memberInfo: list(g.memberInfo).map(m => ({
        ...pick(m, ['id', 'provider', 'name', 'model', 'of', 'effort'], clean),
        ...nums(m, ['on', 'context']), ...bools(m, ['ready', 'group', 'providerOff', 'fast', 'images', 'imagesUnknown']),
      })),
    }));
    return {
      models, groups,
      pools: list(source.pools).map(p => ({
        ...pick(p, ['provider', 'name', 'routing', 'affinity', 'kind', 'protocol'], clean), on: list(p.who).length,
      })),
      found: source.found === true,
      availableModels: [
        ...models.map(m => ({ id: m.id, name: m.name, provider: m.providerName || m.provider, context: m.context || 0, group: false })),
        ...groups.filter(g => g.ready).map(g => ({ id: g.ref || `group/${g.id}`, name: g.name, provider: '路由组', context: g.context || 0, group: true })),
      ].filter(m => !m.id?.startsWith('local-demo/')),
    };
  }
  return { route, catalog, clean };
}

function totalsView(source = {}) {
  return { requests: count(source.requests), rerouted: count(source.rerouted), errors: count(source.errors) };
}

function percentile(values, ratio) {
  const sorted = list(values).filter(v => Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
  return Math.round(sorted[idx]);
}

function normalizeRatePct(value) {
  if (!Number.isFinite(value) || value < 0) return null;
  const pct = value <= 1 ? value * 100 : value;
  return Math.round(Math.min(100, Math.max(0, pct)) * 10) / 10;
}

const DEFAULT_SLO_P99_MS = 300;
const VALID_OUTCOMES = new Set(['ok', 'healed', 'fallback', 'error']);
const DIAG_SENSITIVE_KEY_RE = /(?:api[_-]?key|secret|token|password|passwd|auth|cookie|credential|private[_-]?key|session[_-]?id|fingerprint)/i;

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
    const out = value.slice(0, 256).map(item => scrubDiagValue(item, depth + 1, seen));
    seen.delete(value);
    return out;
  }
  if (typeof value === 'object') {
    if (seen.has(value)) return '[circular]';
    seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = DIAG_SENSITIVE_KEY_RE.test(k) ? '[redacted]' : scrubDiagValue(v, depth + 1, seen);
    }
    seen.delete(value);
    return out;
  }
  return scrubDiagString(value);
}

function sanitizeDiagnosticBundle(bundle = {}) {
  const clean = scrubDiagValue(bundle && typeof bundle === 'object' ? bundle : {});
  return {
    sanitized: true,
    schema: 'coldcoffee-telemetry-v6.1',
    exportedAt: new Date().toISOString(),
    ...clean,
    sanitized: true,
  };
}

const CACHE_PROVIDERS = [
  ['openai', 0.5],
  ['anthropic', 0.9],
  ['gemini', 0.75],
  ['deepseek', 0.9],
];

function classifyCacheProvider(rawName) {
  const s = String(rawName || '').toLowerCase();
  if (!s) return '';
  if (/anthropic|claude|fable/.test(s)) return 'anthropic';
  if (/gemini|google|vertex/.test(s)) return 'gemini';
  if (/deepseek/.test(s)) return 'deepseek';
  if (/openai|gpt|codex|astra|sol|o1|o3|o4/.test(s)) return 'openai';
  return '';
}

function normalizeCacheByProvider(raw = null, routes = []) {
  const out = {};
  const src = raw && typeof raw === 'object' ? raw : {};
  for (const [key, discount] of CACHE_PROVIDERS) {
    const entry = src[key] ?? (key === 'anthropic' ? src.claude : undefined);
    if (entry && typeof entry === 'object') {
      const promptTokens = Math.round(count(entry.promptTokens ?? entry.totalPromptTokens ?? entry.prompt ?? entry.inputTokens));
      const cachedTokens = Math.round(count(entry.cachedTokens ?? entry.cacheReadTokens ?? entry.cached ?? entry.cacheRead));
      const cacheWriteTokens = Math.round(count(entry.cacheWriteTokens ?? entry.cacheWrite ?? entry.writeTokens));
      const effectivePrompt = Math.max(promptTokens, cachedTokens);
      const explicitRate = normalizeRatePct(entry.hitRate ?? entry.cacheHitRate ?? entry.hitPct);
      const hitRate = explicitRate !== null
        ? explicitRate
        : (effectivePrompt > 0 ? Math.round((Math.min(cachedTokens, effectivePrompt) / effectivePrompt) * 1000) / 10 : 0);
      const tokensSaved = Math.round(count(entry.tokensSaved ?? entry.estimatedTokensSaved ?? Math.round(cachedTokens * discount)));
      out[key] = { promptTokens: effectivePrompt, cachedTokens: Math.min(cachedTokens, effectivePrompt), cacheWriteTokens, hitRate, tokensSaved };
    } else {
      out[key] = { promptTokens: 0, cachedTokens: 0, cacheWriteTokens: 0, hitRate: 0, tokensSaved: 0 };
    }
  }
  const hasKernelData = CACHE_PROVIDERS.some(([k]) => out[k].promptTokens > 0 || out[k].cachedTokens > 0 || out[k].hitRate > 0);
  if (!hasKernelData && Array.isArray(routes) && routes.length) {
    for (const r of routes) {
      for (const u of list(r?.usage)) {
        const key = classifyCacheProvider(u.provider || r.actualProvider || u.model || r.actualModel || r.model);
        if (!key || !out[key]) continue;
        const read = count(u.cache_read);
        const write = count(u.cache_write);
        const rawIn = count(u.in);
        const total = key === 'anthropic' ? (rawIn + read + write) : Math.max(rawIn, read + write);
        out[key].promptTokens += total;
        out[key].cachedTokens += Math.min(read, total);
        out[key].cacheWriteTokens += write;
      }
    }
    for (const [key, discount] of CACHE_PROVIDERS) {
      const item = out[key];
      item.hitRate = item.promptTokens > 0 ? Math.round((Math.min(item.cachedTokens, item.promptTokens) / item.promptTokens) * 1000) / 10 : 0;
      item.tokensSaved = Math.round(item.cachedTokens * discount);
    }
  }
  return out;
}

function normalizeRecentOutcomes(raw) {
  return list(raw).slice(-12).map(v => {
    const s = String(v || '').trim().toLowerCase();
    return VALID_OUTCOMES.has(s) ? s : 'ok';
  });
}

function normalizeHeadroom(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ratio: null, pct: null, remainingRequests: null, limitRequests: null, remainingTokens: null, limitTokens: null, resetInMs: 0, status: 'unknown' };
  }
  const remReq = Number.isFinite(raw.remainingRequests) ? Math.max(0, Math.round(raw.remainingRequests)) : null;
  const limReq = Number.isFinite(raw.limitRequests) && raw.limitRequests > 0 ? Math.round(raw.limitRequests) : null;
  const remTok = Number.isFinite(raw.remainingTokens) ? Math.max(0, Math.round(raw.remainingTokens)) : null;
  const limTok = Number.isFinite(raw.limitTokens) && raw.limitTokens > 0 ? Math.round(raw.limitTokens) : null;
  const explicitRatio = Number.isFinite(raw.ratio) ? Math.min(1, Math.max(0, raw.ratio)) : null;
  const reqRatio = remReq !== null && limReq ? Math.min(1, remReq / limReq) : null;
  const tokRatio = remTok !== null && limTok ? Math.min(1, remTok / limTok) : null;
  const ratios = [reqRatio, tokRatio].filter(v => v !== null);
  const ratio = explicitRatio !== null ? explicitRatio : (ratios.length ? Math.min(...ratios) : null);
  const pct = Number.isFinite(raw.pct) ? Math.round(Math.min(100, Math.max(0, raw.pct))) : (ratio !== null ? Math.round(ratio * 100) : null);
  const resetInMs = Math.max(0, Math.round(count(raw.resetInMs)));
  const rawStatus = String(raw.status || '').trim().toLowerCase();
  const status = ['ok', 'low', 'critical', 'unknown'].includes(rawStatus)
    ? rawStatus
    : (pct === null ? 'unknown' : pct < 10 ? 'critical' : pct < 25 ? 'low' : 'ok');
  return { ratio, pct, remainingRequests: remReq, limitRequests: limReq, remainingTokens: remTok, limitTokens: limTok, resetInMs, status };
}

function stripRawBase64(val) {
  if (typeof val !== 'string') return val;
  return val.replace(/data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]{16,}/gi, '[base64-omitted]');
}

function sanitizeTransformDiff(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const cleanBefore = raw.before && typeof raw.before === 'object' ? scrubDiagValue(raw.before) : {};
  const cleanAfter = raw.after && typeof raw.after === 'object' ? scrubDiagValue(raw.after) : {};
  const changes = list(raw.changes).slice(0, 24).map(c => {
    const kind = ['added', 'removed', 'changed'].includes(String(c?.kind || '').toLowerCase()) ? String(c.kind).toLowerCase() : 'changed';
    const item = { path: scrubDiagString(c?.path || 'payload').slice(0, 80), kind };
    if (c && Object.prototype.hasOwnProperty.call(c, 'before') && c.before !== undefined) {
      item.before = typeof c.before === 'string' ? stripRawBase64(scrubDiagString(c.before)).slice(0, 160) : scrubDiagValue(c.before);
    }
    if (c && Object.prototype.hasOwnProperty.call(c, 'after') && c.after !== undefined) {
      item.after = typeof c.after === 'string' ? stripRawBase64(scrubDiagString(c.after)).slice(0, 160) : scrubDiagValue(c.after);
    }
    return item;
  });
  if (!changes.length && !Object.keys(cleanBefore).length && !Object.keys(cleanAfter).length) return null;
  return { before: cleanBefore, after: cleanAfter, changes };
}

function normalizeBudget(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const maxUsd = Number.isFinite(Number(b.maxUsd)) && Number(b.maxUsd) > 0 ? Math.round(Number(b.maxUsd) * 10000) / 10000 : 2.0;
  const estimatedUsd = Number.isFinite(Number(b.estimatedUsd)) && Number(b.estimatedUsd) >= 0 ? Math.round(Number(b.estimatedUsd) * 10000) / 10000 : 0;
  const maxTokens = Math.max(1000, Math.round(count(b.maxTokens || 250000)));
  const totalTokens = Math.round(count(b.totalTokens));
  const rawRatio = Number(b.ratio);
  const ratio = Number.isFinite(rawRatio) && rawRatio >= 0
    ? Math.round(Math.min(10, rawRatio) * 10000) / 10000
    : Math.round(Math.max(estimatedUsd / maxUsd, totalTokens / maxTokens) * 10000) / 10000;
  const rawSt = String(b.status || '').trim().toLowerCase();
  const status = ['ok', 'warning', 'downgraded', 'blocked'].includes(rawSt)
    ? rawSt
    : (ratio >= 1 ? 'blocked' : ratio >= 0.8 ? 'warning' : 'ok');
  return {
    enabled: Boolean(b.enabled),
    estimatedUsd,
    maxUsd,
    totalTokens,
    maxTokens,
    ratio,
    status,
    warnings: Math.round(count(b.warnings)),
    downgrades: Math.round(count(b.downgrades)),
    blocks: Math.round(count(b.blocks)),
    estimated: true,
  };
}

function normalizeChaos(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const injected = Math.round(count(c.faultsInjected));
  const healed = Math.round(count(c.faultsHealed));
  const failed = Math.round(count(c.faultsFailed));
  const recoveryRatePct = Number.isFinite(Number(c.recoveryRatePct))
    ? Math.round(Math.min(100, Math.max(0, Number(c.recoveryRatePct))) * 10) / 10
    : (injected > 0 ? Math.round((Math.min(healed, injected) / injected) * 1000) / 10 : 0);
  const rawGrade = String(c.grade || '').trim().toUpperCase();
  const grade = ['A+', 'A', 'B', 'C', 'STANDBY'].includes(rawGrade)
    ? rawGrade
    : (injected === 0 ? 'STANDBY' : recoveryRatePct >= 98 ? 'A+' : recoveryRatePct >= 90 ? 'A' : recoveryRatePct >= 75 ? 'B' : 'C');
  const recentDrills = list(c.recentDrills).slice(-16).map((d, idx) => ({
    id: scrubDiagString(d?.id || `drill-${idx + 1}`).slice(0, 40),
    ts: Number.isFinite(Number(d?.ts)) ? Number(d.ts) : Date.now(),
    vector: scrubDiagString(d?.vector || 'refusal_burst').slice(0, 40),
    recovered: Boolean(d?.recovered),
    recoveryMs: Math.round(count(d?.recoveryMs)),
    strategy: scrubDiagString(d?.strategy || 'self-heal').slice(0, 64),
    detail: scrubDiagString(d?.detail || '').slice(0, 140),
  }));
  return {
    enabled: Boolean(c.enabled),
    armedVectors: list(c.armedVectors).slice(0, 12).map(v => scrubDiagString(v).slice(0, 40)),
    remainingFaults: Math.round(count(c.remainingFaults)),
    ttlRemainingMs: Math.round(count(c.ttlRemainingMs)),
    faultsInjected: injected,
    faultsHealed: healed,
    faultsFailed: failed,
    recoveryRatePct,
    meanRecoveryMs: Math.round(count(c.meanRecoveryMs)),
    grade,
    recentDrills,
  };
}

function normalizePlugins(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const listOut = list(p.list).slice(0, 32).map((item, idx) => ({
    name: scrubDiagString(item?.name || `plugin-${idx + 1}`).slice(0, 48),
    version: scrubDiagString(item?.version || '6.0.0').slice(0, 24),
    priority: Number.isFinite(Number(item?.priority)) ? Math.round(Number(item.priority)) : 50,
    enabled: item?.enabled !== false,
    failPolicy: String(item?.failPolicy || 'open').toLowerCase() === 'closed' ? 'closed' : 'open',
    timeoutMs: Math.min(2000, Math.max(10, Math.round(count(item?.timeoutMs || 250)))),
    hooks: list(item?.hooks).slice(0, 8).map(h => scrubDiagString(h).slice(0, 24)),
    invocations: Math.round(count(item?.invocations)),
    errors: Math.round(count(item?.errors)),
    avgMs: Number.isFinite(Number(item?.avgMs)) ? Math.round(Math.max(0, Number(item.avgMs)) * 100) / 100 : 0,
  }));
  const total = Number.isFinite(Number(p.total)) ? Math.max(0, Math.round(Number(p.total))) : listOut.length;
  const active = Number.isFinite(Number(p.active)) ? Math.max(0, Math.round(Number(p.active))) : listOut.filter(x => x.enabled).length;
  return {
    total,
    active,
    hookInvocations: Math.round(count(p.hookInvocations)),
    hookErrors: Math.round(count(p.hookErrors)),
    shortCircuits: Math.round(count(p.shortCircuits)),
    list: listOut,
  };
}

function normalizeRealtime(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    activeSessions: Math.round(count(r.activeSessions)),
    totalSessions: Math.round(count(r.totalSessions)),
    failedUpgrades: Math.round(count(r.failedUpgrades)),
    cswshBlocked: Math.round(count(r.cswshBlocked)),
    totalTurns: Math.round(count(r.totalTurns)),
    avgVoiceTtfaMs: Math.round(count(r.avgVoiceTtfaMs)),
    lastVoiceTtfaMs: Math.round(count(r.lastVoiceTtfaMs)),
    resumedSessions: Math.round(count(r.resumedSessions)),
  };
}

function normalizeLocalEngines(raw) {
  const l = raw && typeof raw === 'object' ? raw : {};
  const rawMode = String(l.mode || 'cloud-first-local-fallback').trim().toLowerCase();
  const mode = ['off', 'cloud-first-local-fallback', 'local-first-cloud-escalate'].includes(rawMode)
    ? rawMode
    : 'cloud-first-local-fallback';
  const engines = list(l.engines).slice(0, 12).map((e, idx) => {
    const models = list(e?.models).slice(0, 24).map(m => scrubDiagString(m).slice(0, 64)).filter(Boolean);
    const status = String(e?.status || 'offline').trim().toLowerCase() === 'online' ? 'online' : 'offline';
    const port = Math.min(65535, Math.max(0, Math.round(count(e?.port))));
    return {
      id: scrubDiagString(e?.id || `local-${idx + 1}`).slice(0, 32),
      label: scrubDiagString(e?.label || e?.id || `Local ${idx + 1}`).slice(0, 48),
      port,
      status,
      latencyMs: Math.round(count(e?.latencyMs)),
      modelCount: Number.isFinite(Number(e?.modelCount)) ? Math.max(0, Math.round(Number(e.modelCount))) : models.length,
      models,
    };
  });
  const onlineCount = Number.isFinite(Number(l.onlineCount))
    ? Math.max(0, Math.round(Number(l.onlineCount)))
    : engines.filter(e => e.status === 'online').length;
  const totalModels = Number.isFinite(Number(l.totalModels))
    ? Math.max(0, Math.round(Number(l.totalModels)))
    : engines.reduce((s, e) => s + (e.status === 'online' ? e.modelCount : 0), 0);
  return {
    enabled: Boolean(l.enabled),
    mode,
    lastProbeAt: Number.isFinite(Number(l.lastProbeAt)) ? Number(l.lastProbeAt) : null,
    onlineCount,
    totalModels,
    hybridFallbacks: Math.round(count(l.hybridFallbacks)),
    engines,
  };
}

function waterfallView(rawWaterfall, routes = []) {
  const src = list(rawWaterfall);
  if (src.length) {
    return src.slice(-20).map((row, idx) => {
      const p = row?.phases && typeof row.phases === 'object' ? row.phases : {};
      const f = row?.flags && typeof row.flags === 'object' ? row.flags : {};
      const totalMs = Math.max(1, Math.round(count(row?.totalMs || row?.latencyMs || row?.ms || 120)));
      const ttftMs = Math.round(count(row?.ttftMs ?? p.ttftMs));
      const budgetAction = f.budgetAction ? scrubDiagString(f.budgetAction).slice(0, 24) : null;
      return {
        id: scrubDiagString(row?.id || `wf-${idx + 1}`).slice(0, 40),
        traceId: /^[0-9a-f]{32}$/i.test(String(row?.traceId || '')) ? String(row.traceId).toLowerCase() : '',
        ts: Number.isFinite(Number(row?.ts)) ? Number(row.ts) : Date.now(),
        routeId: scrubDiagString(row?.routeId || 'relay-primary').slice(0, 48),
        model: scrubDiagString(row?.model || 'gpt-6.3-astra').slice(0, 64),
        protocol: scrubDiagString(row?.protocol || '/v1/responses').slice(0, 32),
        status: Math.round(count(row?.status || 200)),
        totalMs,
        ttftMs,
        thinkingMs: Math.round(count(row?.thinkingMs)),
        thinkingTokensEst: Math.round(count(row?.thinkingTokensEst)),
        phases: {
          queueMs: Math.round(count(p.queueMs)),
          normalizeMs: Math.round(count(p.normalizeMs)),
          ttftMs: Math.round(count(p.ttftMs ?? ttftMs)),
          streamMs: Math.round(count(p.streamMs)),
          healMs: Math.round(count(p.healMs)),
          toolRepairMs: Math.round(count(p.toolRepairMs)),
          continueMs: Math.round(count(p.continueMs)),
        },
        cacheHitPct: Number.isFinite(Number(row?.cacheHitPct)) ? Math.round(Math.min(100, Math.max(0, Number(row.cacheHitPct)))) : null,
        flags: {
          healed: Boolean(f.healed),
          loopBroken: Boolean(f.loopBroken),
          toolRepaired: Boolean(f.toolRepaired),
          continued: Boolean(f.continued),
          cacheHit: Boolean(f.cacheHit),
          hedged: Boolean(f.hedged),
          schemaHealed: Boolean(f.schemaHealed),
          escalated: Boolean(f.escalated),
          memoHit: Boolean(f.memoHit),
          coalesced: Boolean(f.coalesced),
          mediaRepaired: Boolean(f.mediaRepaired),
          thinkingRunaway: Boolean(f.thinkingRunaway),
          toolsMinified: Boolean(f.toolsMinified),
          dlpRedacted: Boolean(f.dlpRedacted),
          budgetAction,
          chaosDrill: Boolean(f.chaosDrill),
          pluginShortCircuit: Boolean(f.pluginShortCircuit),
          realtimeSession: Boolean(f.realtimeSession),
          localFallback: Boolean(f.localFallback),
        },
        transformDiff: sanitizeTransformDiff(row?.transformDiff),
      };
    });
  }
  return list(routes).slice(-20).map((r, idx) => {
    const totalMs = Math.max(1, Math.round(count(r?.ms || 120)));
    const ttftMs = Math.round(count(r?.ttft || r?.live?.ttftMs || Math.round(totalMs * 0.35)));
    const streamMs = Math.max(1, totalMs - ttftMs);
    const healed = count(r?.omni?.shield?.selfHealsSucceeded) > 0;
    const cachePct = typeof r?.live?.cacheRatio === 'number' ? Math.round(r.live.cacheRatio * 100) : null;
    return {
      id: scrubDiagString(r?.id || `rt-${idx + 1}`).slice(0, 40),
      traceId: '',
      ts: Date.now(),
      routeId: scrubDiagString(r?.actualProvider || r?.provider || 'relay').slice(0, 48),
      model: scrubDiagString(r?.actualModel || r?.model || 'gpt-6.3-astra').slice(0, 64),
      protocol: '/v1/responses',
      status: Math.round(count(r?.status || 200)),
      totalMs,
      ttftMs,
      thinkingMs: 0,
      thinkingTokensEst: 0,
      phases: { queueMs: Math.round(count(r?.queued || 6)), normalizeMs: 4, ttftMs, streamMs, healMs: healed ? 28 : 0, toolRepairMs: 0, continueMs: 0 },
      cacheHitPct: cachePct,
      flags: { healed, loopBroken: false, toolRepaired: false, continued: false, cacheHit: Boolean(cachePct && cachePct > 0), hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: false, realtimeSession: false, localFallback: false },
      transformDiff: null,
    };
  });
}

function routeHealthView(circuitsSnapshot) {
  const rawRoutes = list(circuitsSnapshot?.routes || circuitsSnapshot);
  return rawRoutes.slice(0, 12).map((r, idx) => ({
    id: scrubDiagString(r?.id || r?.routeId || `route-${idx + 1}`).slice(0, 48),
    state: String(r?.state || 'CLOSED').toUpperCase(),
    inFlight: Math.round(count(r?.inFlight)),
    maxInFlight: Math.max(1, Math.round(count(r?.maxInFlight || r?.concurrencyLimit || 8))),
    ewmaMs: Math.round(count(r?.ewmaMs ?? r?.ewmaLatencyMs ?? r?.avgLatencyMs)),
    minTtftMs: Number.isFinite(Number(r?.minTtftMs)) ? Math.round(count(r.minTtftMs)) : null,
    latencyGradient: Number.isFinite(Number(r?.latencyGradient)) ? Math.round(Math.min(1, Math.max(0.5, Number(r.latencyGradient))) * 100) / 100 : null,
    recentOutcomes: normalizeRecentOutcomes(r?.recentOutcomes),
    headroom: normalizeHeadroom(r?.headroom),
  }));
}

function summarizeTelemetryHistory(history = [], sloThresholdMs = DEFAULT_SLO_P99_MS) {
  const threshold = Math.max(50, Math.round(count(sloThresholdMs) || DEFAULT_SLO_P99_MS));
  const points = list(history).slice(-120).map((item, idx) => {
    const parsedTs = typeof item?.ts === 'string' ? Date.parse(item.ts) : Number(item?.ts);
    const rawKind = String(item?.kind || item?.outcome || '').trim().toLowerCase();
    const healEvents = Math.round(count(item?.healEvents));
    const kind = ['normal', 'healed', 'fallback', 'compacted', 'hedged', 'tool', 'loop', 'continued', 'headroom', 'schema', 'cascade', 'memo', 'coalesced', 'media', 'slo', 'thinking', 'minify', 'otlp', 'budget', 'dlp', 'chaos', 'plugin', 'realtime', 'local', 'error'].includes(rawKind)
      ? rawKind
      : (healEvents > 0 ? 'healed' : 'normal');
    return {
      ts: Number.isFinite(parsedTs) ? parsedTs : Date.now() - (60 - idx) * 1000,
      tps: Math.round(count(item?.tps) * 10) / 10,
      ttftMs: Math.round(count(item?.ttftMs ?? item?.ttft)),
      activeStreams: Math.round(count(item?.activeStreams)),
      healEvents,
      kind,
      model: item?.model ? scrubDiagString(item.model).slice(0, 64) : '',
    };
  });
  const ttfts = points.map(p => p.ttftMs).filter(v => v > 0);
  const tpsVals = points.map(p => p.tps).filter(v => v > 0);
  const avgTtftMs = ttfts.length ? Math.round(ttfts.reduce((a, b) => a + b, 0) / ttfts.length) : 0;
  const p50TtftMs = percentile(ttfts, 0.5);
  const p95TtftMs = percentile(ttfts, 0.95);
  const p99TtftMs = percentile(ttfts, 0.99);
  const outlierCount = points.filter(p => p.ttftMs > threshold || p.kind === 'error').length;
  const sloStatus = p99TtftMs > threshold || outlierCount >= 2
    ? 'LATENCY SPIKE'
    : p95TtftMs > Math.round(threshold * 0.8) || outlierCount === 1
      ? 'ELEVATED'
      : 'NOMINAL';
  return {
    points,
    avgTtftMs,
    p50TtftMs,
    p95TtftMs,
    p99TtftMs,
    sloThresholdMs: threshold,
    sloStatus,
    outlierCount,
    peakTps: tpsVals.length ? Math.max(...tpsVals) : 0,
    totalHealEvents: points.reduce((sum, p) => sum + p.healEvents, 0),
  };
}

function liveTelemetry(routes = [], kernelMetrics = null) {
  const rows = list(routes);
  const active = rows.filter(r => !r.done);
  const completed = rows.filter(r => r.done);
  const recent = rows.slice(-12);
  const km = kernelMetrics && typeof kernelMetrics === 'object' ? kernelMetrics : null;
  const tpsList = recent.map(r => r.live?.tps || 0).filter(v => v > 0);
  const avgLatencyMs = completed.length ? Math.round(completed.reduce((sum, r) => sum + (r.ms || 0), 0) / completed.length) : count(km?.avgLatencyMs);
  const cacheRows = recent.map(r => r.live?.cacheRatio).filter(v => typeof v === 'number');
  const cacheRatio = cacheRows.length
    ? Math.round((cacheRows.reduce((a, b) => a + b, 0) / cacheRows.length) * 1000) / 1000
    : (Number.isFinite(km?.cacheHitRate) ? (km.cacheHitRate > 1 ? km.cacheHitRate / 100 : km.cacheHitRate) : null);
  const cacheHitRate = km && Number.isFinite(km.cacheHitRate)
    ? normalizeRatePct(km.cacheHitRate)
    : (cacheRatio !== null ? normalizeRatePct(cacheRatio) : null);
  const skills = [];
  const tools = [];
  const skillSet = new Set();
  const toolSet = new Set();
  for (const r of [...recent].reverse()) {
    for (const s of r.live?.skills || []) if (!skillSet.has(s) && skills.length < 8) { skillSet.add(s); skills.push(s); }
    for (const t of r.live?.tools || []) if (!toolSet.has(t) && tools.length < 8) { toolSet.add(t); tools.push(t); }
  }
  const pods = recent.slice(-4).reverse().map(r => ({
    id: r.id,
    agent: r.demo ? 'ColdCoffee-Demo' : r.agent || 'AI-Client',
    model: r.actualModel || r.model || '',
    phase: r.live?.phase || (r.done ? 'VERIFIED' : 'THINKING'),
    latencyMs: r.ms || 0,
    tps: r.live?.tps || 0,
    done: !!r.done,
    status: r.status || 0,
    tool: r.live?.tools?.[0] || '',
    skill: r.live?.skills?.[0] || '',
  }));
  const latestOmni = recent.at(-1)?.omni || null;
  const skillAgg = new Map();
  const mcpAgg = new Map();
  const fileOps = [];
  let routeRefusals = 0;
  let routeHealsAttempted = 0;
  let routeHealsSucceeded = 0;
  let routeFallbacks = 0;
  let tokensSaved = 0;
  for (const r of [...recent].reverse()) {
    routeRefusals += count(r.omni?.shield?.refusals);
    routeHealsAttempted += count(r.omni?.shield?.selfHealsAttempted);
    routeHealsSucceeded += count(r.omni?.shield?.selfHealsSucceeded);
    routeFallbacks += count(r.omni?.shield?.protocolFallbacks);
    for (const u of r.usage || []) tokensSaved += count(u.cache_read);
    for (const sk of r.omni?.activeSkills || []) {
      const prev = skillAgg.get(sk.id);
      if (!prev) skillAgg.set(sk.id, { ...sk });
      else prev.hits += sk.hits;
    }
    for (const mt of r.omni?.mcpTools || []) {
      const prev = mcpAgg.get(mt.server);
      if (!prev) mcpAgg.set(mt.server, { ...mt });
      else if (mt.calls > 0) {
        prev.calls += mt.calls;
        if (prev.status === 'STANDBY') { prev.tool = mt.tool; prev.target = mt.target; prev.status = mt.status; prev.latencyMs = mt.latencyMs; }
      }
    }
    for (const op of r.omni?.fileOps || []) if (fileOps.length < 8) fileOps.push(op);
  }
  const agentPods = recent.slice(-4).reverse().map(r => r.omni?.agentPods?.[0] || {
    role: r.demo ? 'ColdCoffee-Demo' : r.agent || 'Codex',
    model: r.actualModel || r.model || '',
    activeSkill: r.live?.skills?.[0] || 'live-workbench-telemetry',
    currentTool: r.live?.tools?.[0] || 'gateway_stream',
    progressPct: r.done ? 100 : 62,
    tps: r.live?.tps || 0,
    status: r.live?.phase || (r.done ? 'VERIFIED' : 'THINKING'),
  });
  const refusalsDetected = km && Number.isFinite(km.refusalsDetected) ? count(km.refusalsDetected) : routeRefusals;
  const selfHealsAttempted = km && Number.isFinite(km.selfHealsAttempted) ? count(km.selfHealsAttempted) : routeHealsAttempted;
  const selfHealsSucceeded = km && Number.isFinite(km.selfHealsSucceeded) ? count(km.selfHealsSucceeded) : routeHealsSucceeded;
  const protocolFallbacks = km && Number.isFinite(km.protocolFallbacks) ? count(km.protocolFallbacks) : routeFallbacks;
  const reasoningStarvationsHealed = count(km?.reasoningStarvationsHealed);
  const contextCompactions = count(km?.contextCompactions);
  const modelNormalizations = count(km?.modelNormalizations);
  const hedgesWon = count(km?.hedgesWon);
  const hedgesCancelled = count(km?.hedgesCancelled);
  const toolJsonRepaired = count(km?.toolJsonRepaired);
  const loopsDetected = count(km?.loopsDetected);
  const loopsBroken = count(km?.loopsBroken);
  const streamContinuations = count(km?.streamContinuations);
  const continuationOverlapTrimmedChars = count(km?.continuationOverlapTrimmedChars);
  const headroomLowEvents = count(km?.headroomLowEvents);
  const schemaValidationsFailed = count(km?.schemaValidationsFailed);
  const schemaHealsLocal = count(km?.schemaHealsLocal);
  const schemaHealsRetry = count(km?.schemaHealsRetry);
  const escalationsTriggered = count(km?.escalationsTriggered);
  const escalationsSucceeded = count(km?.escalationsSucceeded);
  const rawEscRate = Number(km?.escalationRate);
  const escalationRate = Number.isFinite(rawEscRate)
    ? Math.round(Math.min(1, Math.max(0, rawEscRate > 1 ? rawEscRate / 100 : rawEscRate)) * 1000) / 1000
    : 0;
  const memoHits = count(km?.memoHits);
  const memoMisses = count(km?.memoMisses);
  const coalescedRequests = count(km?.coalescedRequests);
  const memoEntries = count(km?.memoEntries);
  const memoBytes = count(km?.memoBytes);
  const multimodalRepairs = count(km?.multimodalRepairs);
  const rawSlo = km?.sloTuner && typeof km.sloTuner === 'object' ? km.sloTuner : {};
  const sloTuner = {
    enabled: Boolean(rawSlo.enabled),
    effectiveBufferMs: Math.round(count(rawSlo.effectiveBufferMs ?? 900)),
    effectiveHedgeMs: Math.round(count(rawSlo.effectiveHedgeMs ?? 1200)),
    effectiveHedgeRefillRate: Number.isFinite(Number(rawSlo.effectiveHedgeRefillRate)) ? Math.round(Number(rawSlo.effectiveHedgeRefillRate) * 1000) / 1000 : 0.1,
    cleanStreak: Math.round(count(rawSlo.cleanStreak)),
    globalGradient: Number.isFinite(Number(rawSlo.globalGradient)) ? Math.round(Math.min(1, Math.max(0.5, Number(rawSlo.globalGradient))) * 100) / 100 : 1,
  };
  const otlpSpansQueued = count(km?.otlpSpansQueued);
  const otlpSpansExported = count(km?.otlpSpansExported);
  const otlpExportFailures = count(km?.otlpExportFailures);
  const toolSchemasMinified = count(km?.toolSchemasMinified);
  const toolSchemaBytesSaved = count(km?.toolSchemaBytesSaved);
  const toolSchemaTokensSavedEst = count(km?.toolSchemaTokensSavedEst);
  const thinkingRunawaysStopped = count(km?.thinkingRunawaysStopped);
  const totalThinkingTokens = count(km?.totalThinkingTokens);
  const activeThinkingSessions = count(km?.activeThinkingSessions);
  const budget = normalizeBudget(km?.budget);
  const egressSecretsDetected = count(km?.egressSecretsDetected);
  const egressSecretsRedacted = count(km?.egressSecretsRedacted);
  const egressRequestsBlocked = count(km?.egressRequestsBlocked);
  const chaos = normalizeChaos(km?.chaos);
  const plugins = normalizePlugins(km?.plugins);
  const realtime = normalizeRealtime(km?.realtime);
  const localEngines = normalizeLocalEngines(km?.localEngines);
  const waterfall = waterfallView(km?.waterfall || km?.omni?.waterfall, recent);
  const cacheByProvider = normalizeCacheByProvider(km?.cacheByProvider, recent);
  const aggPrompt = CACHE_PROVIDERS.reduce((s, [k]) => s + cacheByProvider[k].promptTokens, 0);
  const aggCached = CACHE_PROVIDERS.reduce((s, [k]) => s + cacheByProvider[k].cachedTokens, 0);
  const aggWrite = CACHE_PROVIDERS.reduce((s, [k]) => s + cacheByProvider[k].cacheWriteTokens, 0);
  const aggSaved = CACHE_PROVIDERS.reduce((s, [k]) => s + cacheByProvider[k].tokensSaved, 0);
  const totalPromptTokens = Number.isFinite(km?.totalPromptTokens) ? Math.round(count(km.totalPromptTokens)) : aggPrompt;
  const totalCachedTokens = Number.isFinite(km?.totalCachedTokens) ? Math.round(count(km.totalCachedTokens)) : (aggCached || tokensSaved);
  const totalCacheWriteTokens = Number.isFinite(km?.totalCacheWriteTokens) ? Math.round(count(km.totalCacheWriteTokens)) : aggWrite;
  const estimatedTokensSaved = Number.isFinite(km?.estimatedTokensSaved) ? Math.round(count(km.estimatedTokensSaved)) : (aggSaved || tokensSaved);
  const selfHealSuccessRate = km && Number.isFinite(km.selfHealSuccessRate)
    ? normalizeRatePct(km.selfHealSuccessRate)
    : (selfHealsAttempted > 0 ? Math.round((Math.min(selfHealsSucceeded, selfHealsAttempted) / selfHealsAttempted) * 1000) / 10 : 100);
  const rawHistory = Array.isArray(km?.throughputHistory) && km.throughputHistory.length
    ? km.throughputHistory
    : rows.slice(-60).map((r, idx) => ({
        ts: Date.now() - (Math.min(rows.length, 60) - idx) * 1000,
        tps: r.live?.tps || 0,
        ttftMs: r.ttft || r.live?.ttftMs || 0,
        activeStreams: r.done ? 0 : 1,
        healEvents: count(r.omni?.shield?.selfHealsAttempted) + count(r.omni?.shield?.protocolFallbacks),
        kind: (r.status >= 400 || r.error) ? 'error' : count(r.omni?.shield?.protocolFallbacks) > 0 ? 'fallback' : count(r.omni?.shield?.selfHealsAttempted) > 0 ? 'healed' : 'normal',
        model: r.actualModel || r.model || '',
      }));
  const histSummary = summarizeTelemetryHistory(rawHistory);
  const routeTtfts = recent.map(r => r.ttft || r.live?.ttftMs || 0).filter(v => v > 0);
  const avgTtftMs = km && Number.isFinite(km.avgTtftMs) ? Math.round(count(km.avgTtftMs)) : (histSummary.avgTtftMs || (routeTtfts.length ? Math.round(routeTtfts.reduce((a, b) => a + b, 0) / routeTtfts.length) : 0));
  const p50TtftMs = km && Number.isFinite(km.p50TtftMs) ? Math.round(count(km.p50TtftMs)) : (histSummary.p50TtftMs || percentile(routeTtfts, 0.5));
  const p95TtftMs = km && Number.isFinite(km.p95TtftMs) ? Math.round(count(km.p95TtftMs)) : (histSummary.p95TtftMs || percentile(routeTtfts, 0.95));
  const p99TtftMs = km && Number.isFinite(km.p99TtftMs) ? Math.round(count(km.p99TtftMs)) : (histSummary.p99TtftMs || percentile(routeTtfts, 0.99));
  const currentTps = tpsList.length ? tpsList.at(-1) : count(km?.currentTps);
  const peakTps = Math.max(tpsList.length ? Math.max(...tpsList) : 0, count(km?.peakTps), histSummary.peakTps);
  const shieldState = active.some(r => r.omni?.shield?.shieldState === 'HEALING')
    ? 'HEALING'
    : protocolFallbacks > 0
      ? 'FALLBACK'
      : selfHealsSucceeded > 0 || reasoningStarvationsHealed > 0 || toolJsonRepaired > 0 || loopsBroken > 0 || streamContinuations > 0 || schemaHealsLocal > 0 || schemaHealsRetry > 0 || escalationsSucceeded > 0
        ? 'RECOVERED'
        : 'ARMED';
  const mergedShield = {
    ...(latestOmni?.shield || { route: 'ColdCoffee Relay', model: 'waiting', reasoningEffort: 'HIGH', refusals: 0, blocks: 0, failoverReady: true }),
    refusals: refusalsDetected,
    selfHealsAttempted,
    selfHealsSucceeded,
    selfHealSuccessRate,
    protocolFallbacks,
    reasoningStarvationsHealed,
    contextCompactions,
    modelNormalizations,
    hedgesWon,
    hedgesCancelled,
    toolJsonRepaired,
    loopsDetected,
    loopsBroken,
    streamContinuations,
    continuationOverlapTrimmedChars,
    headroomLowEvents,
    schemaValidationsFailed,
    schemaHealsLocal,
    schemaHealsRetry,
    escalationsTriggered,
    escalationsSucceeded,
    escalationRate,
    memoHits,
    coalescedRequests,
    multimodalRepairs,
    effectiveBufferMs: sloTuner.effectiveBufferMs,
    globalGradient: sloTuner.globalGradient,
    otlpSpansExported,
    toolSchemasMinified,
    toolSchemaTokensSavedEst,
    thinkingRunawaysStopped,
    totalThinkingTokens,
    activeThinkingSessions,
    budgetUsd: budget.estimatedUsd,
    budgetMaxUsd: budget.maxUsd,
    budgetRatio: budget.ratio,
    budgetStatus: budget.status,
    egressSecretsDetected,
    egressSecretsRedacted,
    egressRequestsBlocked,
    chaosGrade: chaos.grade,
    chaosRecoveryPct: chaos.recoveryRatePct,
    chaosFaultsInjected: chaos.faultsInjected,
    chaosFaultsHealed: chaos.faultsHealed,
    pluginsActive: plugins.active,
    pluginsTotal: plugins.total,
    pluginHookInvocations: plugins.hookInvocations,
    pluginShortCircuits: plugins.shortCircuits,
    pluginErrors: plugins.hookErrors,
    realtimeActive: realtime.activeSessions,
    realtimeTurns: realtime.totalTurns,
    voiceTtfaMs: realtime.lastVoiceTtfaMs || realtime.avgVoiceTtfaMs,
    cswshBlocked: realtime.cswshBlocked,
    localEnginesOnline: localEngines.onlineCount,
    localModelsCount: localEngines.totalModels,
    hybridFallbacks: localEngines.hybridFallbacks,
    shieldState,
  };
  return {
    activeCount: active.length,
    totalRecent: rows.length,
    tps: currentTps,
    peakTps,
    avgLatencyMs,
    avgTtftMs,
    p50TtftMs,
    p95TtftMs,
    p99TtftMs,
    sloThresholdMs: histSummary.sloThresholdMs,
    sloStatus: histSummary.sloStatus,
    outlierCount: histSummary.outlierCount,
    cacheRatio,
    cacheHitRate,
    tokensSaved: estimatedTokensSaved || tokensSaved,
    totalPromptTokens,
    totalCachedTokens,
    totalCacheWriteTokens,
    estimatedTokensSaved,
    cacheByProvider,
    refusalsDetected,
    selfHealsAttempted,
    selfHealsSucceeded,
    selfHealSuccessRate,
    protocolFallbacks,
    reasoningStarvationsHealed,
    contextCompactions,
    modelNormalizations,
    hedgesWon,
    hedgesCancelled,
    toolJsonRepaired,
    loopsDetected,
    loopsBroken,
    streamContinuations,
    continuationOverlapTrimmedChars,
    headroomLowEvents,
    schemaValidationsFailed,
    schemaHealsLocal,
    schemaHealsRetry,
    escalationsTriggered,
    escalationsSucceeded,
    escalationRate,
    memoHits,
    memoMisses,
    coalescedRequests,
    memoEntries,
    memoBytes,
    multimodalRepairs,
    sloTuner,
    otlpSpansQueued,
    otlpSpansExported,
    otlpExportFailures,
    toolSchemasMinified,
    toolSchemaBytesSaved,
    toolSchemaTokensSavedEst,
    thinkingRunawaysStopped,
    totalThinkingTokens,
    activeThinkingSessions,
    budget,
    egressSecretsDetected,
    egressSecretsRedacted,
    egressRequestsBlocked,
    chaos,
    plugins,
    realtime,
    localEngines,
    throughputHistory: histSummary.points,
    routeHealth: routeHealthView(km?.circuits),
    waterfall,
    pipelineHealth: {
      client: active.length > 0 ? 'ACTIVE' : rows.length > 0 ? 'DONE' : 'STANDBY',
      kernelShield: shieldState,
      skillMcp: skills.length > 0 || tools.length > 0 ? 'ENGAGED' : 'READY',
      relayRoute: mergedShield.blocks > 0 ? 'DEGRADED' : rows.length > 0 ? 'ONLINE' : 'READY',
    },
    activeSkills: skills,
    activeTools: tools,
    pods,
    omni: {
      activeSkills: [...skillAgg.values()].slice(0, 6),
      mcpTools: [...mcpAgg.values()],
      fileOps,
      contextXray: {
        ...(latestOmni?.contextXray || { systemTok: 0, skillTok: 0, workspaceTok: 0, reasoningTok: 0, outputTok: 0, cacheHitPct: cacheHitRate, savedPct: 85 }),
        totalPromptTokens,
        totalCachedTokens,
        totalCacheWriteTokens,
        estimatedTokensSaved,
        cacheByProvider,
      },
      shield: mergedShield,
      waterfall,
      agentPods,
    },
  };
}

module.exports = { projector, totalsView, groupRevision, liveTelemetry, summarizeTelemetryHistory, routeHealthView, waterfallView, normalizeHeadroom, sanitizeDiagnosticBundle, normalizeCacheByProvider };

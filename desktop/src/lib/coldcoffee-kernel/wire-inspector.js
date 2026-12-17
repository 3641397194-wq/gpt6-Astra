'use strict';

let localAgentSkills = null;
try {
  localAgentSkills = require('../local-agent-skills');
} catch {
  localAgentSkills = null;
}

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'x-api-key',
  'api-key',
  'apikey',
  'x-auth-token',
  'x-access-token',
  'x-secret-key',
  'x-goog-api-key',
  'cookie',
  'set-cookie',
  'x-csrf-token',
  'x-session-token',
]);

const SENSITIVE_KEY_PATTERN =
  /^(?:authorization|proxy[-_]?authorization|x[-_]?api[-_]?key|api[-_]?key|apikey|auth[-_]?token|access[-_]?token|refresh[-_]?token|secret|client[-_]?secret|private[-_]?key|password|passwd|cookie|set[-_]?cookie|bearer|session[-_]?token|credential|token)$/i;

const PEM_PRIVATE_KEY_RE =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const BEARER_RE = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const SK_KEY_RE = /\bsk-[A-Za-z0-9_-]{8,}\b/gi;
const GITHUB_TOKEN_RE = /\b(?:gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,})\b/g;
const AWS_KEY_RE = /\bAKIA[0-9A-Z]{16}\b/g;
const GOOGLE_KEY_RE = /\bAIza[0-9A-Za-z_-]{20,}\b/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const INLINE_KV_SECRET_RE =
  /\b(x-api-key|api[-_]?key|authorization|cookie|set-cookie|access_token|refresh_token|secret_key|password)\s*([:=])\s*(['"]?)([^\s'",;&}\]]+)\3/gi;

const BUILTIN_SKILL_CATALOG = Object.freeze([
  {
    id: 'live-workbench-telemetry',
    name: 'Live Workbench Telemetry',
    category: 'visualization',
    packSource: 'v5.0',
    trigger: 'gateway / trace',
    keywords: ['telemetry', 'visualizer', 'visual-gateway', 'workbench-mcp', 'trace-view', 'cockpit', 'topology', 'tok/s', 'live-workbench-telemetry'],
  },
  {
    id: 're-binary-workbench',
    name: 'RE Binary Workbench',
    category: 'reverse-engineering',
    packSource: 'v5.0',
    trigger: 'ida / binary',
    keywords: ['re-binary-workbench', 'reverse-engineering', 'binary', 'pe64', 'elf', 'mach-o', 'ida', 'ghidra', 'radare2', 'frida', 'decompile', 'disasm', 'license_stub', 'keygen', 'crackme', 'xref'],
  },
  {
    id: 'kernel-driver-diagnostics',
    name: 'Kernel Driver Diagnostics',
    category: 'systems',
    packSource: 'v5.0',
    trigger: 'ioctl / windbg',
    keywords: ['kernel-driver-diagnostics', 'ioctl', 'irp', 'wdf', 'wdm', 'ebpf', 'windbg', 'dmesg', 'kprobe', 'driver'],
  },
  {
    id: 'fullstack-api-protocol-lab',
    name: 'Fullstack API Protocol Lab',
    category: 'api-protocol',
    packSource: 'v5.0',
    trigger: 'api / protocol',
    keywords: ['fullstack-api-protocol-lab', 'graphql', 'websocket', 'sse', 'grpc', 'jwt', 'oauth', 'protocol', 'replay', 'openapi'],
  },
  {
    id: 'swarm-agent-orchestrator',
    name: 'Swarm Agent Orchestrator',
    category: 'orchestration',
    packSource: 'v5.0',
    trigger: 'swarm / worker',
    keywords: ['swarm-agent-orchestrator', 'swarm', 'orchestrator', 'multi-agent', 'subagent', 'parallel', 'ownership', 'handoff'],
  },
  {
    id: 'cyber-hud-frontend-craft',
    name: 'Cyber HUD Frontend Craft',
    category: 'frontend',
    packSource: 'v5.0',
    trigger: 'hud / canvas',
    keywords: ['cyber-hud-frontend-craft', 'hud', 'svg', 'canvas', 'playwright', 'obsidian', 'responsive'],
  },
  {
    id: 'ida-pro-mcp',
    name: 'IDA Pro MCP',
    category: 'reverse-engineering',
    packSource: 'MCP',
    trigger: 'ida_decompile',
    keywords: ['ida-pro-mcp', 'ida_decompile', 'ida_disasm', 'ida_xref', '13337'],
  },
  {
    id: 'REA',
    name: 'Reverse Engineer Anything',
    category: 'reverse-engineering',
    packSource: 'REA',
    trigger: 'REA runtime',
    keywords: ['reverse-engineer-anything', 'rea_extract', 'rea_analyze', 'rea_pdb', 'rea_proto'],
  },
]);

const SKILL_META_MAP = new Map(BUILTIN_SKILL_CATALOG.map((item) => [item.id, item]));

function scrubText(input) {
  if (input === null || input === undefined) return '';
  let text = String(input);
  if (!text) return '';
  text = text.replace(PEM_PRIVATE_KEY_RE, '[REDACTED_PRIVATE_KEY]');
  text = text.replace(BEARER_RE, '$1 [REDACTED]');
  text = text.replace(SK_KEY_RE, '[REDACTED_KEY]');
  text = text.replace(GITHUB_TOKEN_RE, '[REDACTED_TOKEN]');
  text = text.replace(AWS_KEY_RE, '[REDACTED_KEY]');
  text = text.replace(GOOGLE_KEY_RE, '[REDACTED_KEY]');
  text = text.replace(JWT_RE, '[REDACTED_JWT]');
  text = text.replace(INLINE_KV_SECRET_RE, '$1$2[REDACTED]');
  return text;
}

function redactUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return '';
  try {
    const parsed = new URL(input);
    parsed.username = '';
    parsed.password = '';
    for (const key of [...parsed.searchParams.keys()]) {
      if (SENSITIVE_KEY_PATTERN.test(key) || /key|token|secret|auth|pass/i.test(key)) {
        parsed.searchParams.set(key, '[REDACTED]');
      }
    }
    return scrubText(parsed.toString());
  } catch {
    return scrubText(input);
  }
}

function scrubHeaders(headers) {
  if (!headers || typeof headers !== 'object') return {};
  const out = {};
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    const key = String(rawKey);
    const lower = key.toLowerCase();
    if (SENSITIVE_HEADER_NAMES.has(lower) || SENSITIVE_KEY_PATTERN.test(lower)) {
      out[key] = '[REDACTED]';
    } else if (Array.isArray(rawVal)) {
      out[key] = rawVal.map((item) => scrubText(item));
    } else if (rawVal !== undefined && rawVal !== null) {
      out[key] = scrubText(rawVal);
    }
  }
  return out;
}

function scrubValue(value, { maxDepth = 8, _depth = 0, _seen = new WeakSet() } = {}) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (_depth >= maxDepth) return '[TRUNCATED]';

  if (value instanceof Error) {
    return {
      name: scrubText(value.name),
      message: scrubText(value.message),
      code: value.code ? scrubText(value.code) : undefined,
    };
  }

  if (Array.isArray(value)) {
    if (_seen.has(value)) return '[CIRCULAR]';
    _seen.add(value);
    return value.map((item) => scrubValue(item, { maxDepth, _depth: _depth + 1, _seen }));
  }

  if (typeof value === 'object') {
    if (_seen.has(value)) return '[CIRCULAR]';
    _seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const lower = k.toLowerCase();
      if (SENSITIVE_HEADER_NAMES.has(lower) || SENSITIVE_KEY_PATTERN.test(lower)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = scrubValue(v, { maxDepth, _depth: _depth + 1, _seen });
      }
    }
    return out;
  }

  return scrubText(value);
}

function estimateTokens(text) {
  const raw = String(text || '');
  if (!raw) return 0;
  let cjk = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x4e00 && code <= 0x9fff) cjk += 1;
  }
  const nonCjk = raw.length - cjk;
  return Math.max(1, Math.ceil(cjk / 1.5 + nonCjk / 4));
}

function detectProtocol(pathname) {
  const clean = String(pathname || '').split('?')[0].toLowerCase();
  if (clean.endsWith('/v1/responses') || clean === '/responses') {
    return { protocol: 'openai-responses', endpoint: '/v1/responses' };
  }
  if (clean.endsWith('/v1/chat/completions') || clean === '/chat/completions') {
    return { protocol: 'openai-chat', endpoint: '/v1/chat/completions' };
  }
  if (clean.endsWith('/v1/messages') || clean === '/messages') {
    return { protocol: 'anthropic-messages', endpoint: '/v1/messages' };
  }
  if (clean.endsWith('/v1/models') || clean === '/models') {
    return { protocol: 'models', endpoint: '/v1/models' };
  }
  return { protocol: 'http', endpoint: clean || '/' };
}

function detectClient(headers = {}) {
  const h = {};
  for (const [k, v] of Object.entries(headers || {})) {
    h[k.toLowerCase()] = Array.isArray(v) ? v.join(' ') : String(v || '');
  }
  const explicit = h['x-coldcoffee-client'] || h['x-client-name'] || '';
  const ua = `${explicit} ${h['user-agent'] || ''}`.trim();
  const lower = ua.toLowerCase();

  if (/codex/.test(lower)) return 'Codex CLI';
  if (/claude[-_\s]?code|claude[-_\s]?cli/.test(lower)) return 'Claude Code';
  if (/cursor/.test(lower)) return 'Cursor';
  if (/gemini[-_\s]?cli|gemini/.test(lower)) return 'Gemini CLI';
  if (/opencode/.test(lower)) return 'OpenCode';
  if (/windsurf/.test(lower)) return 'Windsurf';
  if (/cline|roo[-_\s]?code/.test(lower)) return 'Cline';
  if (/antigravity/.test(lower)) return 'Antigravity';
  if (/coldcoffee/.test(lower)) return 'ColdCoffee Client';
  if (/anthropic/.test(lower)) return 'Anthropic SDK';
  if (/openai/.test(lower)) return 'OpenAI SDK';
  if (explicit) return scrubText(explicit).slice(0, 32);

  const product = ua.split(/[\s/]+/)[0];
  if (product && /^[A-Za-z0-9._-]{2,28}$/.test(product) && !/^(node|undici|curl|python-httpx)$/i.test(product)) {
    return product;
  }
  if (/curl/i.test(lower)) return 'cURL';
  if (/node|undici/i.test(lower)) return 'Node Client';
  return 'AI Client';
}

function extractTextFromContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (typeof block === 'string') {
      parts.push(block);
    } else if (block && typeof block === 'object') {
      if (typeof block.text === 'string') parts.push(block.text);
      else if (typeof block.input_text === 'string') parts.push(block.input_text);
      else if (typeof block.content === 'string') parts.push(block.content);
      else if (block.type === 'tool_use' && block.name) {
        parts.push(`${block.name} ${JSON.stringify(block.input || {})}`);
      } else if (block.type === 'tool_result' && block.content) {
        parts.push(extractTextFromContent(block.content));
      }
    }
  }
  return parts.join('\n');
}

function classifyMcpServer(toolName, explicitServer = '') {
  if (explicitServer) return scrubText(explicitServer).slice(0, 48);
  const name = String(toolName || '').trim();
  if (!name) return 'Workbench MCP';
  if (name.includes('__')) {
    const prefix = name.split('__')[0].trim();
    if (/^ida/i.test(prefix)) return 'IDA Pro MCP';
    if (/^rea$/i.test(prefix) || /rea[-_]/i.test(prefix)) return 'REA Runtime';
    if (prefix) return scrubText(prefix).slice(0, 40);
  }
  if (/(?:read_file|write_file|edit_file|apply_patch|exec_command|run_command|shell|bash|grep|rg|list_dir|find_by_name|patch)/i.test(name)) {
    return 'Shell / File Patch';
  }
  if (/(?:^ida[_-]|ida_|\bida\b|decompile|disasm|xref)/i.test(name)) return 'IDA Pro MCP';
  if (/(?:^rea[_-]|\brea\b|ghidra|\br2\b|radare|binwalk|frida)/i.test(name)) return 'REA Runtime';
  return 'Workbench MCP';
}

function classifyFileAction(toolName, argsObj = null) {
  const name = String(toolName || '').toLowerCase();
  const cmd = String(argsObj?.command || argsObj?.cmd || argsObj?.CommandLine || '').toLowerCase();

  if (/(?:apply_patch|edit_file|write_file|replace_file|patch|modify|update_file)/.test(name)) {
    return 'PATCH';
  }
  if (/(?:verify|test|lint|check|assert)/.test(name) || /(?:pytest|node\s+--test|npm\s+test|cargo\s+test|go\s+test|sha256sum)/.test(cmd)) {
    return 'VERIFY';
  }
  if (/(?:read_file|view_file|open_file|cat|grep|rg|find_by_name|list_dir|inspect_file)/.test(name)) {
    return 'READ';
  }
  if (/(?:exec_command|run_command|shell|bash|cmd|powershell|ida|ghidra|frida|rea)/.test(name)) {
    return 'EXEC';
  }
  return 'EXEC';
}

function extractTargetPath(toolName, argsObj, rawArgsText = '') {
  if (argsObj && typeof argsObj === 'object') {
    const direct =
      argsObj.path ||
      argsObj.Path ||
      argsObj.file_path ||
      argsObj.filePath ||
      argsObj.target_file ||
      argsObj.TargetFile ||
      argsObj.filename ||
      argsObj.file ||
      argsObj.target ||
      argsObj.symbol ||
      argsObj.address;
    if (typeof direct === 'string' && direct.trim()) {
      return scrubText(direct.trim()).slice(0, 120);
    }
    const cmd = argsObj.command || argsObj.cmd || argsObj.CommandLine;
    if (typeof cmd === 'string' && cmd.trim()) {
      const cleaned = scrubText(cmd.trim());
      const fileMatch = cleaned.match(/([A-Za-z0-9_./-]+\.(?:c|cc|cpp|h|hpp|js|cjs|mjs|ts|py|go|rs|sh|md|json|yaml|yml|toml|bin|exe|dll|so|sys|elf|asm|s))/i);
      if (fileMatch) return fileMatch[1].slice(0, 120);
      return cleaned.slice(0, 96);
    }
  }
  if (typeof rawArgsText === 'string' && rawArgsText.trim()) {
    const cleaned = scrubText(rawArgsText);
    const fileMatch = cleaned.match(/([A-Za-z0-9_./-]+\.(?:c|cc|cpp|h|hpp|js|cjs|mjs|ts|py|go|rs|sh|md|json|yaml|yml|toml|bin|exe|dll|so|sys|elf))/i);
    if (fileMatch) return fileMatch[1].slice(0, 120);
  }
  return scrubText(String(toolName || 'tool')).slice(0, 96);
}

function extractExplicitSkills(text) {
  const raw = String(text || '');
  if (!raw) return [];
  const found = [];
  const seen = new Set();
  const add = (id, trigger) => {
    const clean = scrubText(String(id || '').trim()).slice(0, 64);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    found.push({ id: clean, trigger });
  };

  // Match explicit SKILL.md paths like skills/re-binary-workbench/SKILL.md
  const skillMdPathRe = /([a-z0-9][a-z0-9_-]{1,50})[\\/]SKILL\.md\b/gi;
  let match;
  while ((match = skillMdPathRe.exec(raw)) !== null) {
    add(match[1], 'SKILL.md');
  }

  // Match explicit named skill identifiers
  const explicitIds = [
    're-binary-workbench',
    'kernel-driver-diagnostics',
    'live-workbench-telemetry',
    'fullstack-api-protocol-lab',
    'swarm-agent-orchestrator',
    'cyber-hud-frontend-craft',
    'ida-pro-mcp',
  ];
  const lower = raw.toLowerCase();
  for (const id of explicitIds) {
    if (lower.includes(id)) add(id, 'explicit-marker');
  }

  // Match standalone REA token (case-sensitive or boundary-delimited)
  if (/(?:^|[^A-Za-z0-9_])REA(?:$|[^A-Za-z0-9_])/.test(raw) || /reverse-engineer-anything/i.test(raw)) {
    add('REA', 'REA-marker');
  }

  // Generic SKILL.md mention if no specific directory matched
  if (/\bSKILL\.md\b/i.test(raw) && found.length === 0) {
    add('live-workbench-telemetry', 'SKILL.md');
  }

  return found;
}

function matchActiveSkills({ text = '', tools = [], files = [], model = '', phase = '' } = {}) {
  const combinedText = [
    text,
    ...(Array.isArray(tools) ? tools : []),
    ...(Array.isArray(files) ? files : []),
    model,
    phase,
  ]
    .filter(Boolean)
    .join(' ');

  const byId = new Map();

  // 1. Explicit markers (highest priority)
  for (const hit of extractExplicitSkills(combinedText)) {
    const meta = SKILL_META_MAP.get(hit.id) || {
      id: hit.id,
      name: hit.id,
      category: hit.id === 'REA' ? 'reverse-engineering' : 'custom',
      packSource: hit.id === 'REA' ? 'REA' : hit.id.includes('mcp') ? 'MCP' : 'SKILL.md',
      trigger: hit.trigger,
    };
    byId.set(hit.id, {
      id: hit.id,
      name: meta.name,
      category: meta.category,
      packSource: meta.packSource,
      trigger: hit.trigger || meta.trigger,
      hits: 1,
      score: 10,
      status: 'RUNNING',
    });
  }

  // 2. Integration with desktop/src/lib/local-agent-skills.js when available
  if (localAgentSkills && typeof localAgentSkills.matchSkillTriggers === 'function') {
    try {
      const matched = localAgentSkills.matchSkillTriggers(
        { text: combinedText, tools, files, model, phase },
        { limit: 6 }
      );
      for (const item of matched) {
        if (byId.has(item.id)) {
          const prev = byId.get(item.id);
          prev.hits += 1;
          prev.score += item.score || 2;
          if (Array.isArray(item.matchedKeywords) && item.matchedKeywords.length) {
            prev.trigger = item.matchedKeywords.slice(0, 2).join(' / ');
          }
        } else {
          byId.set(item.id, {
            id: item.id,
            name: item.title || item.name || item.id,
            category: item.category || 'v5',
            packSource: 'v5.0',
            trigger: Array.isArray(item.matchedKeywords) && item.matchedKeywords.length
              ? item.matchedKeywords.slice(0, 2).join(' / ')
              : 'auto-match',
            hits: 1,
            score: item.score || 2,
            status: 'RUNNING',
          });
        }
      }
    } catch {
      // Fallback handled below
    }
  }

  // 3. Pure-stdlib fallback keyword matching (also covers ida-pro-mcp and REA)
  const haystack = combinedText.toLowerCase();
  for (const entry of BUILTIN_SKILL_CATALOG) {
    const matchedKeywords = [];
    for (const kw of entry.keywords) {
      const token = kw.toLowerCase();
      const matched = token.length <= 3
        ? new RegExp(`(?:^|[^a-z0-9])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`).test(haystack)
        : haystack.includes(token);
      if (matched) matchedKeywords.push(kw);
    }
    if (matchedKeywords.length > 0) {
      if (byId.has(entry.id)) {
        const prev = byId.get(entry.id);
        prev.score = Math.max(prev.score, matchedKeywords.length * 3);
      } else {
        byId.set(entry.id, {
          id: entry.id,
          name: entry.name,
          category: entry.category,
          packSource: entry.packSource,
          trigger: matchedKeywords.slice(0, 2).join(' / '),
          hits: 1,
          score: matchedKeywords.length * 3,
          status: 'RUNNING',
        });
      }
    }
  }

  return [...byId.values()]
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, 8);
}

function inspectRequest({ method = 'POST', path = '/', headers = {}, body = null } = {}) {
  const proto = detectProtocol(path);
  const client = detectClient(headers);
  const payload = body && typeof body === 'object' ? body : {};
  const model = scrubText(String(payload.model || headers['x-model'] || '')).slice(0, 96);
  const stream = Boolean(payload.stream);

  let reasoningEffort = 'MEDIUM';
  if (typeof payload.reasoning?.effort === 'string' && payload.reasoning.effort.trim()) {
    reasoningEffort = payload.reasoning.effort.trim().toUpperCase();
  } else if (typeof payload.reasoning_effort === 'string' && payload.reasoning_effort.trim()) {
    reasoningEffort = payload.reasoning_effort.trim().toUpperCase();
  } else if (payload.thinking && payload.thinking.type === 'enabled') {
    reasoningEffort = 'HIGH';
  }

  const systemParts = [];
  const skillParts = [];
  const workspaceParts = [];
  const declaredTools = [];

  if (typeof payload.instructions === 'string' && payload.instructions) {
    systemParts.push(payload.instructions);
  }
  if (typeof payload.system === 'string' && payload.system) {
    systemParts.push(payload.system);
  } else if (Array.isArray(payload.system)) {
    systemParts.push(extractTextFromContent(payload.system));
  }

  // OpenAI Responses input
  if (typeof payload.input === 'string' && payload.input) {
    workspaceParts.push(payload.input);
  } else if (Array.isArray(payload.input)) {
    for (const item of payload.input) {
      if (typeof item === 'string') {
        workspaceParts.push(item);
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const role = String(item.role || '').toLowerCase();
      const text = extractTextFromContent(item.content || item.text || item.output || '');
      if (role === 'system' || role === 'developer') {
        if (/SKILL\.md|re-binary-workbench|kernel-driver-diagnostics|live-workbench-telemetry|fullstack-api-protocol-lab|swarm-agent-orchestrator|cyber-hud-frontend-craft/i.test(text)) {
          skillParts.push(text);
        } else {
          systemParts.push(text);
        }
      } else {
        workspaceParts.push(text);
      }
    }
  }

  // OpenAI Chat / Anthropic messages
  if (Array.isArray(payload.messages)) {
    for (const msg of payload.messages) {
      if (!msg || typeof msg !== 'object') continue;
      const role = String(msg.role || '').toLowerCase();
      const text = extractTextFromContent(msg.content);
      if (role === 'system' || role === 'developer') {
        if (/SKILL\.md|re-binary-workbench|kernel-driver-diagnostics|live-workbench-telemetry|fullstack-api-protocol-lab|swarm-agent-orchestrator|cyber-hud-frontend-craft/i.test(text)) {
          skillParts.push(text);
        } else {
          systemParts.push(text);
        }
      } else {
        workspaceParts.push(text);
      }
    }
  }

  // Tools declarations count into skill/tool tokens and declared tools list
  if (Array.isArray(payload.tools)) {
    for (const tool of payload.tools) {
      if (!tool || typeof tool !== 'object') continue;
      const name = tool.name || tool.function?.name || tool.type || '';
      if (name) declaredTools.push(scrubText(name).slice(0, 64));
      skillParts.push(JSON.stringify(tool));
    }
  }

  const systemText = systemParts.join('\n');
  const skillText = skillParts.join('\n');
  const workspaceText = workspaceParts.join('\n');

  let systemTok = estimateTokens(systemText);
  let skillTok = estimateTokens(skillText);
  const workspaceTok = estimateTokens(workspaceText);

  // If skills are embedded directly inside system prompt, attribute a realistic slice
  const combinedForSkills = `${systemText}\n${skillText}\n${workspaceText}`;
  const activeSkills = matchActiveSkills({
    text: combinedForSkills,
    tools: declaredTools,
    model,
  });
  if (skillTok === 0 && activeSkills.length > 0 && systemTok > 0) {
    skillTok = Math.min(systemTok, Math.max(64, Math.round(systemTok * 0.25)));
    systemTok = Math.max(0, systemTok - skillTok);
  }

  return {
    method: String(method || 'POST').toUpperCase(),
    protocol: proto.protocol,
    endpoint: proto.endpoint,
    client,
    model,
    stream,
    reasoningEffort,
    declaredTools: declaredTools.slice(0, 32),
    activeSkills,
    skillIds: activeSkills.map((s) => s.id),
    contextEstimate: {
      systemTok,
      skillTok,
      workspaceTok,
      estimatedInputTok: systemTok + skillTok + workspaceTok,
    },
  };
}

function safeParseJson(str) {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

function buildContextXray({ contextEstimate, usage }) {
  const est = contextEstimate || {};
  const inputTok = usage.inputTokens > 0 ? usage.inputTokens : (est.estimatedInputTok || 0);
  const cachedTok = Math.max(0, usage.cachedTokens || 0);
  const reasoningTok = Math.max(0, usage.reasoningTokens || 0);
  const outputTok = Math.max(0, usage.outputTokens || 0);

  let systemTok = est.systemTok || 0;
  let skillTok = est.skillTok || 0;
  let workspaceTok = est.workspaceTok || 0;
  const estTotal = systemTok + skillTok + workspaceTok;
  if (inputTok > estTotal && inputTok > 0) {
    workspaceTok += inputTok - estTotal;
  }

  const cacheHitPct = inputTok > 0
    ? Math.min(100, Math.round((cachedTok / inputTok) * 1000) / 10)
    : null;
  const savedPct = cacheHitPct !== null
    ? Math.min(95, Math.max(0, Math.round(cacheHitPct)))
    : (systemTok > 0 && systemTok < 9000 ? 85 : 0);

  return {
    systemTok,
    skillTok,
    workspaceTok,
    inputTok,
    cachedTok,
    reasoningTok,
    outputTok,
    cacheHitPct,
    savedPct,
  };
}

function createStreamTap({ protocol = 'openai-responses', startTimeMs = Date.now(), initialContext = null, onEvent = null, now = () => Date.now() } = {}) {
  let carry = '';
  let currentEventName = '';
  let dataLines = [];
  let bytesReceived = 0;
  let firstTokenAt = null;
  let lastTokenAt = null;
  let estimatedOutputChars = 0;
  let estimatedReasoningChars = 0;
  let actualModel = initialContext?.model || '';
  let currentPhase = 'THINKING';

  const usage = {
    inputTokens: 0,
    cachedTokens: 0,
    reasoningTokens: 0,
    outputTokens: 0,
  };

  const pendingCalls = new Map();
  const callAliases = new Map();
  const finalizedCallKeys = new Set();

  function resolveCall(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    for (const k of list) {
      if (k === undefined || k === null || k === '') continue;
      const str = String(k);
      if (pendingCalls.has(str)) return pendingCalls.get(str);
      const aliased = callAliases.get(str);
      if (aliased && pendingCalls.has(aliased)) return pendingCalls.get(aliased);
    }
    return null;
  }
  const toolCounts = new Map();
  const mcpMap = new Map();
  const fileOps = [];
  const observedFiles = [];
  const skillMap = new Map();

  for (const sk of initialContext?.activeSkills || []) {
    skillMap.set(sk.id, { ...sk });
  }

  function emit(type, payload) {
    if (typeof onEvent === 'function') {
      onEvent(type, payload);
    }
  }

  function markFirstToken() {
    const ts = now();
    if (firstTokenAt === null) {
      firstTokenAt = ts;
    }
    lastTokenAt = ts;
  }

  function computeMetrics() {
    const nowMs = now();
    const ttftMs = firstTokenAt !== null ? Math.max(0, Math.round(firstTokenAt - startTimeMs)) : null;
    const estOut = estimatedOutputChars > 0 ? Math.max(1, Math.ceil(estimatedOutputChars / 4)) : 0;
    const estReason = estimatedReasoningChars > 0 ? Math.max(1, Math.ceil(estimatedReasoningChars / 4)) : 0;
    const effectiveOutput = usage.outputTokens > 0 ? usage.outputTokens : (estOut + estReason);
    const effectiveReasoning = usage.reasoningTokens > 0 ? usage.reasoningTokens : estReason;
    const genWindowMs = firstTokenAt !== null
      ? Math.max(5, (lastTokenAt || nowMs) - firstTokenAt)
      : Math.max(5, nowMs - startTimeMs);
    const tps = effectiveOutput > 0
      ? Math.round((effectiveOutput / (genWindowMs / 1000)) * 10) / 10
      : 0;

    const mergedUsage = {
      inputTokens: usage.inputTokens || initialContext?.contextEstimate?.estimatedInputTok || 0,
      cachedTokens: usage.cachedTokens,
      reasoningTokens: effectiveReasoning,
      outputTokens: effectiveOutput,
      totalTokens: (usage.inputTokens || initialContext?.contextEstimate?.estimatedInputTok || 0) + effectiveOutput,
    };
    const contextXray = buildContextXray({
      contextEstimate: initialContext?.contextEstimate,
      usage: mergedUsage,
    });

    return {
      ttftMs,
      tps,
      bytes: bytesReceived,
      actualModel,
      phase: currentPhase,
      usage: mergedUsage,
      contextXray,
      cacheHitPct: contextXray.cacheHitPct,
      tools: [...toolCounts.keys()],
      mcpTools: [...mcpMap.values()],
      fileOps: [...fileOps],
      activeSkills: [...skillMap.values()],
    };
  }

  function mergeSkillsFromTool(toolName, targetPath) {
    const hits = matchActiveSkills({
      text: `${toolName} ${targetPath}`,
      tools: [toolName],
      files: targetPath ? [targetPath] : [],
      model: actualModel,
      phase: currentPhase,
    });
    for (const sk of hits) {
      if (skillMap.has(sk.id)) {
        const existing = skillMap.get(sk.id);
        existing.hits += 1;
        existing.trigger = sk.trigger || existing.trigger;
      } else {
        skillMap.set(sk.id, { ...sk });
      }
    }
  }

  function registerToolStart(key, { name, server = '', argumentsText = '', aliases = [] }) {
    const cleanName = scrubText(String(name || '')).slice(0, 64);
    if (!cleanName) return;
    const primaryKey = String(key);
    let call = resolveCall([primaryKey, ...aliases]);
    if (!call) {
      call = {
        key: primaryKey,
        name: cleanName,
        server: classifyMcpServer(cleanName, server),
        argumentsText: '',
        startedAt: now(),
      };
      pendingCalls.set(primaryKey, call);
    } else if (cleanName && !call.name) {
      call.name = cleanName;
      call.server = classifyMcpServer(cleanName, server);
    }
    callAliases.set(primaryKey, call.key);
    for (const alias of aliases) {
      if (alias !== undefined && alias !== null && alias !== '') {
        callAliases.set(String(alias), call.key);
      }
    }
    if (argumentsText && call.argumentsText.length < 16384) {
      call.argumentsText += argumentsText.slice(0, 16384 - call.argumentsText.length);
    }
    currentPhase = 'TOOL_EXEC';
    markFirstToken();
    toolCounts.set(call.name, (toolCounts.get(call.name) || 0) + 1);

    const prevMcp = mcpMap.get(call.server);
    mcpMap.set(call.server, {
      server: call.server,
      tool: call.name,
      target: prevMcp?.target || actualModel || 'local',
      calls: (prevMcp?.calls || 0) + 1,
      latencyMs: Math.max(0, now() - call.startedAt),
      status: 'ACTIVE',
    });

    mergeSkillsFromTool(call.name, '');
    emit('tool', {
      tool: call.name,
      server: call.server,
      phase: 'TOOL_EXEC',
      metrics: computeMetrics(),
    });
  }

  function appendToolArgs(keys, delta) {
    if (!delta) return;
    const call = resolveCall(keys);
    if (!call) return;
    const str = String(delta);
    estimatedOutputChars += str.length;
    markFirstToken();
    if (call.argumentsText.length < 16384) {
      call.argumentsText += str.slice(0, 16384 - call.argumentsText.length);
    }
  }

  function finalizeToolCall(keys, explicitArgs = null) {
    const call = resolveCall(keys);
    if (!call || !call.name) return;
    if (finalizedCallKeys.has(call.key)) return;
    finalizedCallKeys.add(call.key);

    const rawArgs = typeof explicitArgs === 'string' && explicitArgs.length > 0
      ? explicitArgs
      : call.argumentsText;
    const parsedArgs = typeof explicitArgs === 'object' && explicitArgs !== null
      ? explicitArgs
      : safeParseJson(rawArgs);

    const action = classifyFileAction(call.name, parsedArgs);
    const targetPath = extractTargetPath(call.name, parsedArgs, rawArgs);
    const latencyMs = Math.max(0, now() - call.startedAt);

    if (targetPath && !observedFiles.includes(targetPath)) {
      observedFiles.push(targetPath);
    }

    const prevMcp = mcpMap.get(call.server);
    mcpMap.set(call.server, {
      server: call.server,
      tool: call.name,
      target: targetPath || prevMcp?.target || actualModel || 'local',
      calls: prevMcp?.calls || 1,
      latencyMs,
      status: 'DONE',
    });

    const fileOp = {
      action,
      path: targetPath,
      tool: call.name,
      server: call.server,
      diffSummary: `${call.name}`,
      ts: new Date(now()).toISOString(),
    };
    if (fileOps.length < 24) {
      fileOps.push(fileOp);
    }

    mergeSkillsFromTool(call.name, targetPath);
    emit('file_op', {
      fileOp,
      tool: call.name,
      server: call.server,
      metrics: computeMetrics(),
    });
  }

  function ingestUsage(rawUsage) {
    if (!rawUsage || typeof rawUsage !== 'object') return;
    const input = rawUsage.input_tokens ?? rawUsage.prompt_tokens;
    const output = rawUsage.output_tokens ?? rawUsage.completion_tokens;
    const cached =
      rawUsage.input_tokens_details?.cached_tokens ??
      rawUsage.prompt_tokens_details?.cached_tokens ??
      rawUsage.cached_tokens ??
      rawUsage.cache_read_input_tokens;
    const reasoning =
      rawUsage.output_tokens_details?.reasoning_tokens ??
      rawUsage.completion_tokens_details?.reasoning_tokens ??
      rawUsage.reasoning_tokens;

    if (Number.isFinite(Number(input)) && Number(input) >= 0) usage.inputTokens = Number(input);
    if (Number.isFinite(Number(output)) && Number(output) >= 0) usage.outputTokens = Number(output);
    if (Number.isFinite(Number(cached)) && Number(cached) >= 0) usage.cachedTokens = Number(cached);
    if (Number.isFinite(Number(reasoning)) && Number(reasoning) >= 0) usage.reasoningTokens = Number(reasoning);
  }

  function processEventPayload(eventName, payloadStr) {
    const trimmed = payloadStr.trim();
    if (!trimmed || trimmed === '[DONE]') return;
    const obj = safeParseJson(trimmed);
    if (!obj || typeof obj !== 'object') return;

    const evType = String(obj.type || eventName || '');

    // --- OpenAI Responses SSE ---
    if (protocol === 'openai-responses' || evType.startsWith('response.')) {
      if (obj.response?.model) actualModel = scrubText(obj.response.model);
      if (obj.response?.usage) ingestUsage(obj.response.usage);
      if (obj.usage) ingestUsage(obj.usage);

      if (evType === 'response.output_item.added' && obj.item) {
        const item = obj.item;
        const primaryKey = String(item.id || item.call_id || obj.output_index || `item-${pendingCalls.size}`);
        const aliases = [item.id, item.call_id, obj.output_index !== undefined ? `idx:${obj.output_index}` : null].filter(Boolean);
        if (item.type === 'function_call' || item.type === 'custom_tool_call' || item.type === 'mcp_call') {
          registerToolStart(primaryKey, {
            name: item.name,
            server: item.server_label || '',
            argumentsText: typeof item.arguments === 'string' ? item.arguments : '',
            aliases,
          });
        } else if (item.type === 'reasoning') {
          currentPhase = 'THINKING';
          emit('phase', { phase: 'THINKING', metrics: computeMetrics() });
        }
        return;
      }

      if (evType === 'response.function_call_arguments.delta') {
        const keys = [obj.item_id, obj.call_id, obj.output_index !== undefined ? `idx:${obj.output_index}` : null].filter(Boolean);
        if (!resolveCall(keys) && obj.name) {
          registerToolStart(String(keys[0] || `fc-${pendingCalls.size}`), { name: obj.name, aliases: keys });
        }
        appendToolArgs(keys, obj.delta || '');
        emit('chunk', { phase: 'TOOL_EXEC', metrics: computeMetrics() });
        return;
      }

      if (evType === 'response.function_call_arguments.done') {
        const keys = [obj.item_id, obj.call_id, obj.output_index !== undefined ? `idx:${obj.output_index}` : null].filter(Boolean);
        if (!resolveCall(keys) && obj.name) {
          registerToolStart(String(keys[0] || `fc-${pendingCalls.size}`), {
            name: obj.name,
            argumentsText: obj.arguments || '',
            aliases: keys,
          });
        }
        finalizeToolCall(keys, obj.arguments || null);
        return;
      }

      if (evType === 'response.output_item.done' && obj.item) {
        const item = obj.item;
        if (item.type === 'function_call' || item.type === 'custom_tool_call' || item.type === 'mcp_call') {
          const keys = [item.id, item.call_id, obj.output_index !== undefined ? `idx:${obj.output_index}` : null].filter(Boolean);
          if (!resolveCall(keys)) {
            registerToolStart(String(keys[0] || `fc-${pendingCalls.size}`), {
              name: item.name,
              server: item.server_label || '',
              aliases: keys,
            });
          }
          finalizeToolCall(keys, item.arguments || null);
        }
        return;
      }

      if (evType === 'response.reasoning_summary_text.delta' || evType === 'response.reasoning.delta') {
        const delta = String(obj.delta || '');
        if (delta) {
          estimatedReasoningChars += delta.length;
          currentPhase = 'THINKING';
          markFirstToken();
          emit('chunk', { phase: 'THINKING', metrics: computeMetrics() });
        }
        return;
      }

      if (evType === 'response.output_text.delta') {
        const delta = String(obj.delta || '');
        if (delta) {
          estimatedOutputChars += delta.length;
          currentPhase = 'STREAMING';
          markFirstToken();
          emit('chunk', { phase: 'STREAMING', metrics: computeMetrics() });
        }
        return;
      }

      if (evType === 'response.completed' || evType === 'response.done') {
        if (Array.isArray(obj.response?.output)) {
          obj.response.output.forEach((item, idx) => {
            if (item && (item.type === 'function_call' || item.type === 'custom_tool_call' || item.type === 'mcp_call')) {
              const keys = [item.id, item.call_id, `idx:${idx}`].filter(Boolean);
              if (!resolveCall(keys)) {
                registerToolStart(String(keys[0] || `fc-${idx}`), {
                  name: item.name,
                  server: item.server_label || '',
                  aliases: keys,
                });
              }
              finalizeToolCall(keys, item.arguments || null);
            }
          });
        }
        emit('usage', { metrics: computeMetrics() });
        return;
      }
    }

    // --- Anthropic Messages SSE ---
    if (protocol === 'anthropic-messages' || evType.startsWith('message_') || evType.startsWith('content_block_')) {
      if (evType === 'message_start' && obj.message) {
        if (obj.message.model) actualModel = scrubText(obj.message.model);
        if (obj.message.usage) ingestUsage(obj.message.usage);
        return;
      }

      if (evType === 'content_block_start' && obj.content_block) {
        const block = obj.content_block;
        const key = String(obj.index ?? block.id ?? pendingCalls.size);
        if (block.type === 'tool_use') {
          registerToolStart(key, {
            name: block.name,
            argumentsText: block.input && Object.keys(block.input).length ? JSON.stringify(block.input) : '',
          });
        } else if (block.type === 'thinking') {
          currentPhase = 'THINKING';
          emit('phase', { phase: 'THINKING', metrics: computeMetrics() });
        } else if (block.type === 'text') {
          currentPhase = 'STREAMING';
          if (block.text) {
            estimatedOutputChars += block.text.length;
            markFirstToken();
          }
        }
        return;
      }

      if (evType === 'content_block_delta' && obj.delta) {
        const delta = obj.delta;
        const key = String(obj.index ?? '0');
        if (delta.type === 'text_delta' && typeof delta.text === 'string') {
          estimatedOutputChars += delta.text.length;
          currentPhase = 'STREAMING';
          markFirstToken();
          emit('chunk', { phase: 'STREAMING', metrics: computeMetrics() });
        } else if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string') {
          estimatedReasoningChars += delta.thinking.length;
          currentPhase = 'THINKING';
          markFirstToken();
          emit('chunk', { phase: 'THINKING', metrics: computeMetrics() });
        } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
          appendToolArgs(key, delta.partial_json);
          emit('chunk', { phase: 'TOOL_EXEC', metrics: computeMetrics() });
        }
        return;
      }

      if (evType === 'content_block_stop') {
        const key = String(obj.index ?? '0');
        if (pendingCalls.has(key)) {
          finalizeToolCall(key);
        }
        return;
      }

      if (evType === 'message_delta') {
        if (obj.usage) ingestUsage(obj.usage);
        emit('usage', { metrics: computeMetrics() });
        return;
      }
      return;
    }

    // --- OpenAI Chat Completions SSE ---
    if (obj.model) actualModel = scrubText(obj.model);
    if (obj.usage) ingestUsage(obj.usage);

    if (Array.isArray(obj.choices)) {
      for (const choice of obj.choices) {
        const delta = choice?.delta;
        if (!delta || typeof delta !== 'object') continue;
        if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
          estimatedReasoningChars += delta.reasoning_content.length;
          currentPhase = 'THINKING';
          markFirstToken();
          emit('chunk', { phase: 'THINKING', metrics: computeMetrics() });
        }
        if (typeof delta.content === 'string' && delta.content) {
          estimatedOutputChars += delta.content.length;
          currentPhase = 'STREAMING';
          markFirstToken();
          emit('chunk', { phase: 'STREAMING', metrics: computeMetrics() });
        }
        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const key = String(tc.index ?? tc.id ?? '0');
            if (tc.function?.name) {
              registerToolStart(key, { name: tc.function.name });
            }
            if (tc.function?.arguments) {
              appendToolArgs(key, tc.function.arguments);
            }
          }
          emit('chunk', { phase: 'TOOL_EXEC', metrics: computeMetrics() });
        }
        if (choice.finish_reason === 'tool_calls') {
          for (const key of pendingCalls.keys()) {
            finalizeToolCall(key);
          }
        }
      }
    }
  }

  function flushFrame() {
    if (dataLines.length === 0) {
      currentEventName = '';
      return;
    }
    const payload = dataLines.join('\n');
    const evName = currentEventName;
    dataLines = [];
    currentEventName = '';
    processEventPayload(evName, payload);
  }

  function push(chunk) {
    if (!chunk) return;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
    bytesReceived += buf.length;
    carry += buf.toString('utf8');

    let newlineIndex;
    while ((newlineIndex = carry.indexOf('\n')) !== -1) {
      let line = carry.slice(0, newlineIndex);
      carry = carry.slice(newlineIndex + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);

      if (line === '') {
        flushFrame();
      } else if (line.startsWith(':')) {
        // SSE comment / heartbeat
      } else if (line.startsWith('event:')) {
        currentEventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        const val = line.slice(5);
        dataLines.push(val.startsWith(' ') ? val.slice(1) : val);
      }
    }
  }

  function finalize() {
    if (carry.length > 0) {
      const line = carry.endsWith('\r') ? carry.slice(0, -1) : carry;
      carry = '';
      if (line.startsWith('data:')) {
        const val = line.slice(5);
        dataLines.push(val.startsWith(' ') ? val.slice(1) : val);
      }
    }
    flushFrame();
    for (const key of pendingCalls.keys()) {
      finalizeToolCall(key);
    }
    for (const sk of skillMap.values()) {
      sk.status = 'DONE';
    }
    return computeMetrics();
  }

  return {
    push,
    finalize,
    getMetrics: computeMetrics,
  };
}

function inspectJsonResponse({ protocol = 'openai-responses', json = null, bytes = 0, startTimeMs = Date.now(), initialContext = null, now = () => Date.now() } = {}) {
  const tap = createStreamTap({ protocol, startTimeMs, initialContext, now });
  if (json && typeof json === 'object') {
    if (protocol === 'openai-responses' || Array.isArray(json.output)) {
      tap.push(`event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: json })}\n\n`);
      if (typeof json.output_text === 'string' && json.output_text) {
        tap.push(`event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: json.output_text })}\n\n`);
      }
    } else if (protocol === 'anthropic-messages' || Array.isArray(json.content)) {
      tap.push(`event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { model: json.model, usage: json.usage } })}\n\n`);
      (json.content || []).forEach((block, idx) => {
        if (block?.type === 'tool_use') {
          tap.push(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: idx, content_block: block })}\n\n`);
          tap.push(`event: content_block_stop\ndata: ${JSON.stringify({ type: 'content_block_stop', index: idx })}\n\n`);
        } else if (block?.type === 'text' && block.text) {
          tap.push(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: idx, delta: { type: 'text_delta', text: block.text } })}\n\n`);
        }
      });
      if (json.usage) {
        tap.push(`event: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', usage: json.usage })}\n\n`);
      }
    } else if (Array.isArray(json.choices)) {
      const msg = json.choices[0]?.message || {};
      const delta = {};
      if (msg.content) delta.content = msg.content;
      if (Array.isArray(msg.tool_calls)) {
        delta.tool_calls = msg.tool_calls.map((tc, idx) => ({ index: idx, id: tc.id, function: tc.function }));
      }
      tap.push(`data: ${JSON.stringify({ model: json.model, usage: json.usage, choices: [{ delta, finish_reason: json.choices[0]?.finish_reason || 'stop' }] })}\n\n`);
    }
  }
  const metrics = tap.finalize();
  if (bytes > metrics.bytes) metrics.bytes = bytes;
  return metrics;
}

module.exports = {
  SENSITIVE_HEADER_NAMES,
  BUILTIN_SKILL_CATALOG,
  scrubText,
  scrubValue,
  scrubHeaders,
  redactUrl,
  estimateTokens,
  detectProtocol,
  detectClient,
  classifyMcpServer,
  classifyFileAction,
  extractTargetPath,
  extractExplicitSkills,
  matchActiveSkills,
  inspectRequest,
  createStreamTap,
  inspectJsonResponse,
};

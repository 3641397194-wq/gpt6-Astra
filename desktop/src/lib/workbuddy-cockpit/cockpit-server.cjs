#!/usr/bin/env node
'use strict';

// Local loopback server for ColdCoffee WorkBuddy Noir Crimson Command Cockpit.
// Binds strictly to 127.0.0.1, serves only local static cockpit assets, and
// reports real installation counts and sanitized Kernel v5.1 telemetry without
// reading or exposing any API keys, credentials, host paths, or user transcripts.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=utf-8',
};

const SELF_HEAL_MODES = Object.freeze(['off', 'passive', 'balanced', 'aggressive', 'auto']);
const DEFAULT_ESCALATION_POLICY = Object.freeze({
  enabled: false,
  fastRouteIds: Object.freeze([]),
  frontierRouteIds: Object.freeze([]),
  maxEscalationRatio: 0.3,
  complexityInputTokens: 6000,
  complexityToolCount: 6,
});
const DEFAULT_ADAPTIVE_SLO_TUNER = Object.freeze({
  enabled: false,
  minBufferMs: 250,
  maxBufferMs: 900,
  minHedgeMs: 800,
  maxHedgeMs: 5000,
  cleanStreakTarget: 10,
});
const DEFAULT_TOOL_SCHEMA_MINIFIER = Object.freeze({
  enabled: false,
  maxDescChars: 240,
});
const DEFAULT_REASONING_GUARD = Object.freeze({
  enabled: true,
  maxThinkingTokens: 8192,
  maxThinkingMs: 45000,
  enableThinkingLoopBreak: true,
});
const DEFAULT_OTLP_EXPORTER = Object.freeze({
  enabled: false,
  endpoint: 'http://127.0.0.1:4318/v1/traces',
  batchSize: 32,
  flushIntervalMs: 5000,
  maxQueueSpans: 512,
  timeoutMs: 3000,
  allowRemoteEndpoint: false,
});
const BUDGET_EXCEED_ACTIONS = Object.freeze(['warn', 'downgrade', 'block']);
const BUDGET_STATUSES = new Set(['ok', 'warning', 'downgraded', 'blocked']);
const EGRESS_MODES = Object.freeze(['audit', 'redact', 'block']);
const DIFF_KINDS = new Set(['added', 'removed', 'changed']);
const DEFAULT_BUDGET_GUARD = Object.freeze({
  enabled: false,
  maxUsdPerSession: 2.0,
  maxTokensPerSession: 250000,
  warnAtRatio: 0.8,
  onExceed: 'warn',
  downgradeModel: '',
  downgradeEffort: 'low',
  windowMs: 3600000,
});
const DEFAULT_EGRESS_GUARD = Object.freeze({
  enabled: false,
  mode: 'audit',
  entropyThreshold: 4.2,
  reversibleUnmask: false,
});
const CHAOS_VECTORS = Object.freeze([
  'refusal_burst',
  'reasoning_starvation',
  'loop_chanting',
  'midstream_cutoff',
  'malformed_tool_json',
  'schema_violation',
  'rate_limit_429_storm',
  'latency_jitter',
]);
const CHAOS_ACTIONS = Object.freeze(['arm', 'disarm', 'run_battery', 'reset']);
const CHAOS_GRADES = new Set(['A+', 'A', 'B', 'C', 'STANDBY']);
const DEFAULT_CHAOS_ENGINE = Object.freeze({
  enabled: false,
  vectors: Object.freeze([]),
  maxFaultCount: 20,
  ttlMs: 60000,
  seed: 0xC0FFEE59,
});
const PLUGIN_FAIL_POLICIES = Object.freeze(['open', 'closed']);
const PLUGIN_HOOK_NAMES = Object.freeze(['onRequest', 'onRouteSelect', 'onResponse', 'onEvent']);
const DEFAULT_BUILTIN_PLUGINS = Object.freeze([
  Object.freeze({
    name: 'trace-tagger',
    version: '6.1.0',
    priority: 10,
    enabled: true,
    failPolicy: 'open',
    timeoutMs: 250,
    hooks: Object.freeze(['onRequest', 'onResponse']),
    invocations: 0,
    errors: 0,
    avgMs: 0,
  }),
  Object.freeze({
    name: 'cost-header-tagger',
    version: '6.1.0',
    priority: 90,
    enabled: true,
    failPolicy: 'open',
    timeoutMs: 250,
    hooks: Object.freeze(['onResponse']),
    invocations: 0,
    errors: 0,
    avgMs: 0,
  }),
]);
const DEFAULT_PLUGINS_METRICS = Object.freeze({
  total: 0,
  active: 0,
  hookInvocations: 0,
  hookErrors: 0,
  shortCircuits: 0,
  list: Object.freeze([]),
});
const LOCAL_HYBRID_MODES = Object.freeze(['off', 'cloud-first-local-fallback', 'local-first-cloud-escalate']);
const DEFAULT_LOCAL_HYBRID = Object.freeze({
  enabled: false,
  mode: 'cloud-first-local-fallback',
  maxContextTokens: 8192,
});
const DEFAULT_LOCAL_ENGINES_LIST = Object.freeze([
  Object.freeze({ id: 'ollama', label: 'Ollama', port: 11434, status: 'offline', latencyMs: null, modelCount: 0, models: Object.freeze([]) }),
  Object.freeze({ id: 'lmstudio', label: 'LM Studio', port: 1234, status: 'offline', latencyMs: null, modelCount: 0, models: Object.freeze([]) }),
  Object.freeze({ id: 'llamacpp', label: 'llama-server', port: 8080, status: 'offline', latencyMs: null, modelCount: 0, models: Object.freeze([]) }),
  Object.freeze({ id: 'vllm', label: 'vLLM', port: 8000, status: 'offline', latencyMs: null, modelCount: 0, models: Object.freeze([]) }),
  Object.freeze({ id: 'mlx', label: 'MLX-LM', port: 8081, status: 'offline', latencyMs: null, modelCount: 0, models: Object.freeze([]) }),
]);
const DEFAULT_SELF_HEAL = Object.freeze({
  enabled: true,
  mode: 'balanced',
  bufferChars: 240,
  bufferMaxMs: 900,
  maxBufferBytes: 256 * 1024,
  maxHealAttempts: 3,
  enableReframing: true,
  enableProtocolFallback: true,
  enableRouteFailover: true,
  enableModelNormalization: true,
  enableContextCompaction: true,
  enableReasoningStarvationHeal: true,
  enableEncryptedReasoningFailSoft: true,
  enableToolJsonRepair: true,
  enableLoopBreaker: true,
  enableAutoContinue: true,
  maxContinuations: 2,
  enableSchemaHealing: true,
  maxSchemaRetries: 1,
  escalationPolicy: DEFAULT_ESCALATION_POLICY,
  enableMemoCache: true,
  enableCoalescing: true,
  memoTtlMs: 300000,
  memoMaxEntries: 128,
  memoMaxBytes: 8388608,
  enableMultimodalNormalize: true,
  adaptiveSloTuner: DEFAULT_ADAPTIVE_SLO_TUNER,
  toolSchemaMinifier: DEFAULT_TOOL_SCHEMA_MINIFIER,
  reasoningGuard: DEFAULT_REASONING_GUARD,
  otlpExporter: DEFAULT_OTLP_EXPORTER,
  budgetGuard: DEFAULT_BUDGET_GUARD,
  egressGuard: DEFAULT_EGRESS_GUARD,
  chaosEngine: DEFAULT_CHAOS_ENGINE,
  localHybrid: DEFAULT_LOCAL_HYBRID,
  autoCacheBreakpoints: false,
  contextBudgetTokens: 24000,
});

const V52_NAMED_EVENTS = new Set([
  'refusal_detected',
  'self_heal_started',
  'self_heal_succeeded',
  'self_heal_exhausted',
  'protocol_fallback',
  'context_compacted',
  'reasoning_starvation_healed',
  'model_normalized',
  'hedge_won',
  'hedge_cancelled',
  'tool_json_repaired',
  'loop_detected',
  'loop_broken',
  'stream_continued',
  'headroom_low',
  'schema_validation_failed',
  'schema_healed',
  'cascade_escalated',
  'cascade_budget_warn',
  'cache_memo_hit',
  'request_coalesced',
  'multimodal_repaired',
  'slo_tuner_adjusted',
  'tool_schema_minified',
  'thinking_runaway_stopped',
  'otlp_batch_exported',
  'budget_warning',
  'budget_downgraded',
  'budget_exceeded',
  'egress_secret_detected',
  'chaos_fault_injected',
  'chaos_drill_completed',
  'plugin_short_circuit',
  'plugin_error',
  'plugin_toggled',
  'realtime_connected',
  'realtime_closed',
  'realtime_cswsh_blocked',
  'local_engines_probed',
  'hybrid_local_fallback',
  'kernel:self_heal_config',
  'self_heal_config',
  'telemetry:update',
]);
const V53_NAMED_EVENTS = V52_NAMED_EVENTS;
const V54_NAMED_EVENTS = V52_NAMED_EVENTS;
const V55_NAMED_EVENTS = V52_NAMED_EVENTS;
const V56_NAMED_EVENTS = V52_NAMED_EVENTS;
const V57_NAMED_EVENTS = V52_NAMED_EVENTS;
const V58_NAMED_EVENTS = V52_NAMED_EVENTS;
const V59_NAMED_EVENTS = V52_NAMED_EVENTS;
const V60_NAMED_EVENTS = V52_NAMED_EVENTS;
const V61_NAMED_EVENTS = V52_NAMED_EVENTS;

const DEMO_SCENARIOS = Object.freeze([
  'refusal-heal',
  'protocol-fallback',
  'latency-spike',
  'reasoning-starvation',
  'context-compact',
  'hedge-race',
  'tool-json-repair',
  'loop-break',
  'stream-continue',
  'headroom-low',
  'schema-heal',
  'cascade-escalate',
  'memo-coalesce',
  'media-repair',
  'slo-tuner',
  'thinking-guard',
  'tool-minify',
  'otlp-export',
  'egress-dlp',
  'budget-guard',
  'chaos-battery',
  'plugin-pipeline',
  'realtime-voice',
  'local-hybrid',
  'full-cycle',
  'reset',
]);

const CACHE_PROVIDERS = Object.freeze(['openai', 'anthropic', 'gemini', 'deepseek']);
const HEADROOM_STATUSES = new Set(['ok', 'low', 'critical', 'unknown']);
const MAX_WATERFALL_ENTRIES = 20;
const TRACE_FILTER_GROUPS = Object.freeze({
  heal: new Set(['refusal_detected', 'self_heal_started', 'self_heal_succeeded', 'self_heal_exhausted', 'reasoning_starvation_healed']),
  fallback: new Set(['protocol_fallback', 'route_failover', 'circuit_open', 'circuit_half_open', 'circuit_closed', 'model_normalized']),
  compact: new Set(['context_compacted']),
  hedge: new Set(['hedge_won', 'hedge_cancelled']),
  tool: new Set(['tool_json_repaired', 'tool_call', 'mcp_tool']),
  loop: new Set(['loop_detected', 'loop_broken']),
  continue: new Set(['stream_continued']),
  headroom: new Set(['headroom_low']),
  schema: new Set(['schema_validation_failed', 'schema_healed']),
  cascade: new Set(['cascade_escalated', 'cascade_budget_warn']),
  memo: new Set(['cache_memo_hit', 'request_coalesced']),
  media: new Set(['multimodal_repaired']),
  slo: new Set(['slo_tuner_adjusted']),
  otlp: new Set(['otlp_batch_exported']),
  thinking: new Set(['thinking_runaway_stopped']),
  minify: new Set(['tool_schema_minified']),
  dlp: new Set(['egress_secret_detected']),
  budget: new Set(['budget_warning', 'budget_downgraded', 'budget_exceeded']),
  chaos: new Set(['chaos_fault_injected', 'chaos_drill_completed']),
  plugins: new Set(['plugin_short_circuit', 'plugin_error', 'plugin_toggled']),
  realtime: new Set(['realtime_connected', 'realtime_closed', 'realtime_cswsh_blocked']),
  local: new Set(['local_engines_probed', 'hybrid_local_fallback']),
});

const ROUTE_OUTCOME_VALUES = new Set(['ok', 'healed', 'fallback', 'error']);
const MAX_ROUTE_OUTCOMES = 12;

const SENSITIVE_KEY_RE = /^(?:authorization|proxy[-_]?authorization|x[-_]?api[-_]?key|api[-_]?key|apikey|auth[-_]?token|access[-_]?token|refresh[-_]?token|secret|client[-_]?secret|private[-_]?key|password|passwd|cookie|set[-_]?cookie|bearer|session[-_]?token|credential|webkey)$/i;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_HISTORY_SAMPLES = 60;
const MAX_RECENT_EVENTS = 40;

function round1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function round4(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10000) / 10000;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function listFiles(dir, predicate) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter(predicate).map(e => e.name).sort();
  } catch { return []; }
}

function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function isLoopbackHost(host) {
  const clean = String(host || '').trim().toLowerCase();
  return clean === '127.0.0.1' || clean === 'localhost' || clean === '::1' || clean === '[::1]';
}

function isLoopbackUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

function isLoopbackHostHeader(rawHost) {
  if (typeof rawHost !== 'string' || !rawHost.trim()) return false;
  try {
    const parsed = new URL(`http://${rawHost.trim()}`);
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
      return false;
    }
    return isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

function isLoopbackOrigin(origin) {
  if (typeof origin !== 'string' || !origin.trim() || origin.trim().toLowerCase() === 'null') return false;
  try {
    const parsed = new URL(origin.trim());
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

function mergeAndDedupeEvents(lists, maxLen = MAX_RECENT_EVENTS) {
  const merged = [];
  const seen = new Set();
  for (const bucket of lists) {
    if (!Array.isArray(bucket)) continue;
    for (const ev of bucket) {
      if (!ev || typeof ev !== 'object') continue;
      const scope = ev.demo ? 'demo' : 'live';
      const key = Number.isInteger(ev.seq) && ev.seq > 0
        ? `${scope}:seq:${ev.seq}`
        : `${scope}:${String(ev.type || '')}:${String(ev.ts || '')}:${String(ev.routeId || '')}:${String(ev.sessionId || '')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(ev);
    }
  }
  return merged.slice(-maxLen);
}

function scrubText(input, extraPaths = []) {
  if (input === null || input === undefined) return '';
  let text = String(input);
  if (!text) return '';
  for (const p of extraPaths) {
    if (typeof p === 'string' && p.length >= 3) {
      text = text.split(p).join('[local-path]');
    }
  }
  return text
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[redacted-key]')
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '[redacted]')
    .replace(/\b(?:sk|ghp|gho|ghu|ghs|ghr|github_pat|xoxb)[-_][A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[redacted-jwt]')
    .replace(/data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]{40,}/gi, '[redacted-base64]')
    .replace(/([?&](?:key|token|api_key|secret|password)=)[^\s&#"<>]+/gi, '$1[redacted]')
    .replace(/(?:(?<![A-Za-z0-9_.+-])[A-Za-z]:[\\/]|\/(?:Users|home|private|var|tmp|mnt)\/)[^\s"'<>]+/g, '[local-path]');
}

function scrubValue(value, extraPaths = [], depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubText(value, extraPaths);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (depth >= 14) return '[truncated]';
  if (Array.isArray(value)) {
    if (seen.has(value)) return '[circular]';
    seen.add(value);
    const arr = value.slice(0, 256).map(item => scrubValue(item, extraPaths, depth + 1, seen));
    seen.delete(value);
    return arr;
  }
  if (typeof value === 'object') {
    if (seen.has(value)) return '[circular]';
    seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[redacted]';
      } else {
        out[k] = scrubValue(v, extraPaths, depth + 1, seen);
      }
    }
    seen.delete(value);
    return out;
  }
  return scrubText(value, extraPaths);
}

function inferSelfHealMode(cfg) {
  if (!cfg.enabled) return 'off';
  if (!cfg.enableReframing) return 'passive';
  if (cfg.maxHealAttempts >= 4 || cfg.bufferChars >= 320) return 'aggressive';
  return 'balanced';
}

function sanitizeEscalationPolicy(raw, fallback = DEFAULT_ESCALATION_POLICY) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_ESCALATION_POLICY, ...fallback } : { ...DEFAULT_ESCALATION_POLICY };
  const src = raw && typeof raw === 'object' ? raw : {};
  const cleanIds = (arr, defArr) => {
    const list = Array.isArray(arr) ? arr : (Array.isArray(defArr) ? defArr : []);
    return [...new Set(list.filter(v => typeof v === 'string' && v.trim()).map(v => v.trim().slice(0, 64)))].slice(0, 16);
  };
  const ratioRaw = src.maxEscalationRatio ?? base.maxEscalationRatio;
  const maxEscalationRatio = Number.isFinite(Number(ratioRaw))
    ? round4(Math.min(1, Math.max(0, Number(ratioRaw))))
    : DEFAULT_ESCALATION_POLICY.maxEscalationRatio;
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    fastRouteIds: cleanIds(src.fastRouteIds, base.fastRouteIds),
    frontierRouteIds: cleanIds(src.frontierRouteIds, base.frontierRouteIds),
    maxEscalationRatio,
    complexityInputTokens: clampInt(src.complexityInputTokens ?? base.complexityInputTokens, 256, 2000000, DEFAULT_ESCALATION_POLICY.complexityInputTokens),
    complexityToolCount: clampInt(src.complexityToolCount ?? base.complexityToolCount, 1, 128, DEFAULT_ESCALATION_POLICY.complexityToolCount),
  };
}

function sanitizeAdaptiveSloTuner(raw, fallback = DEFAULT_ADAPTIVE_SLO_TUNER) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_ADAPTIVE_SLO_TUNER, ...fallback } : { ...DEFAULT_ADAPTIVE_SLO_TUNER };
  const src = raw && typeof raw === 'object' ? raw : {};
  const minBufferMs = clampInt(src.minBufferMs ?? base.minBufferMs, 50, 5000, DEFAULT_ADAPTIVE_SLO_TUNER.minBufferMs);
  const maxBufferMs = Math.max(minBufferMs, clampInt(src.maxBufferMs ?? base.maxBufferMs, 100, 10000, DEFAULT_ADAPTIVE_SLO_TUNER.maxBufferMs));
  const minHedgeMs = clampInt(src.minHedgeMs ?? base.minHedgeMs, 100, 10000, DEFAULT_ADAPTIVE_SLO_TUNER.minHedgeMs);
  const maxHedgeMs = Math.max(minHedgeMs, clampInt(src.maxHedgeMs ?? base.maxHedgeMs, 200, 30000, DEFAULT_ADAPTIVE_SLO_TUNER.maxHedgeMs));
  const cleanStreakTarget = clampInt(src.cleanStreakTarget ?? base.cleanStreakTarget, 1, 100, DEFAULT_ADAPTIVE_SLO_TUNER.cleanStreakTarget);
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    minBufferMs,
    maxBufferMs,
    minHedgeMs,
    maxHedgeMs,
    cleanStreakTarget,
  };
}

function sanitizeSloTunerMetrics(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const gradRaw = s.globalGradient;
  const globalGradient = gradRaw !== null && gradRaw !== undefined && Number.isFinite(Number(gradRaw))
    ? round4(Math.min(1, Math.max(0.5, Number(gradRaw)))) : 1;
  const refillRaw = s.effectiveHedgeRefillRate;
  const effectiveHedgeRefillRate = refillRaw !== null && refillRaw !== undefined && Number.isFinite(Number(refillRaw))
    ? round4(Math.min(1, Math.max(0, Number(refillRaw)))) : 0.1;
  return {
    enabled: Boolean(s.enabled),
    effectiveBufferMs: clampInt(s.effectiveBufferMs, 50, 10000, DEFAULT_SELF_HEAL.bufferMaxMs),
    effectiveHedgeMs: clampInt(s.effectiveHedgeMs, 100, 30000, 1200),
    effectiveHedgeRefillRate,
    cleanStreak: Math.max(0, Math.round(Number(s.cleanStreak) || 0)),
    globalGradient,
  };
}

function sanitizeToolSchemaMinifier(raw, fallback = DEFAULT_TOOL_SCHEMA_MINIFIER) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_TOOL_SCHEMA_MINIFIER, ...fallback } : { ...DEFAULT_TOOL_SCHEMA_MINIFIER };
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    maxDescChars: clampInt(src.maxDescChars ?? base.maxDescChars, 40, 1024, DEFAULT_TOOL_SCHEMA_MINIFIER.maxDescChars),
  };
}

function sanitizeReasoningGuard(raw, fallback = DEFAULT_REASONING_GUARD) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_REASONING_GUARD, ...fallback } : { ...DEFAULT_REASONING_GUARD };
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : base.enabled !== false,
    maxThinkingTokens: clampInt(src.maxThinkingTokens ?? base.maxThinkingTokens, 256, 200000, DEFAULT_REASONING_GUARD.maxThinkingTokens),
    maxThinkingMs: clampInt(src.maxThinkingMs ?? base.maxThinkingMs, 1000, 600000, DEFAULT_REASONING_GUARD.maxThinkingMs),
    enableThinkingLoopBreak: typeof src.enableThinkingLoopBreak === 'boolean' ? src.enableThinkingLoopBreak : base.enableThinkingLoopBreak !== false,
  };
}

function sanitizeOtlpEndpoint(rawEndpoint, allowRemoteEndpoint = false, fallbackEndpoint = DEFAULT_OTLP_EXPORTER.endpoint) {
  const candidate = typeof rawEndpoint === 'string' && rawEndpoint.trim() ? rawEndpoint.trim() : fallbackEndpoint;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return DEFAULT_OTLP_EXPORTER.endpoint;
    parsed.username = '';
    parsed.password = '';
    if (!allowRemoteEndpoint && !isLoopbackHost(parsed.hostname)) {
      return DEFAULT_OTLP_EXPORTER.endpoint;
    }
    return parsed.toString().slice(0, 256);
  } catch {
    return DEFAULT_OTLP_EXPORTER.endpoint;
  }
}

function sanitizeOtlpExporter(raw, fallback = DEFAULT_OTLP_EXPORTER) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_OTLP_EXPORTER, ...fallback } : { ...DEFAULT_OTLP_EXPORTER };
  const src = raw && typeof raw === 'object' ? raw : {};
  const allowRemoteEndpoint = typeof src.allowRemoteEndpoint === 'boolean' ? src.allowRemoteEndpoint : Boolean(base.allowRemoteEndpoint);
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    endpoint: sanitizeOtlpEndpoint(src.endpoint ?? base.endpoint, allowRemoteEndpoint, base.endpoint),
    batchSize: clampInt(src.batchSize ?? base.batchSize, 1, 256, DEFAULT_OTLP_EXPORTER.batchSize),
    flushIntervalMs: clampInt(src.flushIntervalMs ?? base.flushIntervalMs, 250, 60000, DEFAULT_OTLP_EXPORTER.flushIntervalMs),
    maxQueueSpans: clampInt(src.maxQueueSpans ?? base.maxQueueSpans, 16, 4096, DEFAULT_OTLP_EXPORTER.maxQueueSpans),
    timeoutMs: clampInt(src.timeoutMs ?? base.timeoutMs, 500, 30000, DEFAULT_OTLP_EXPORTER.timeoutMs),
    allowRemoteEndpoint,
  };
}

function sanitizeBudgetGuard(raw, fallback = DEFAULT_BUDGET_GUARD) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_BUDGET_GUARD, ...fallback } : { ...DEFAULT_BUDGET_GUARD };
  const src = raw && typeof raw === 'object' ? raw : {};
  const usdRaw = src.maxUsdPerSession ?? src.maxUsd ?? base.maxUsdPerSession;
  const maxUsdPerSession = Number.isFinite(Number(usdRaw))
    ? round4(Math.min(10000, Math.max(0.01, Number(usdRaw))))
    : DEFAULT_BUDGET_GUARD.maxUsdPerSession;
  const maxTokensPerSession = clampInt(src.maxTokensPerSession ?? src.maxTokens ?? base.maxTokensPerSession, 1000, 100000000, DEFAULT_BUDGET_GUARD.maxTokensPerSession);
  const warnRaw = src.warnAtRatio ?? base.warnAtRatio;
  const warnAtRatio = Number.isFinite(Number(warnRaw))
    ? round4(Math.min(0.99, Math.max(0.1, Number(warnRaw))))
    : DEFAULT_BUDGET_GUARD.warnAtRatio;
  const rawAction = String(src.onExceed ?? base.onExceed ?? DEFAULT_BUDGET_GUARD.onExceed).trim().toLowerCase();
  const onExceed = BUDGET_EXCEED_ACTIONS.includes(rawAction) ? rawAction : DEFAULT_BUDGET_GUARD.onExceed;
  const downgradeModel = typeof (src.downgradeModel ?? base.downgradeModel) === 'string'
    ? scrubText(String(src.downgradeModel ?? base.downgradeModel).trim()).slice(0, 64)
    : '';
  const downgradeEffort = typeof (src.downgradeEffort ?? base.downgradeEffort) === 'string'
    ? String(src.downgradeEffort ?? base.downgradeEffort).trim().toLowerCase().slice(0, 16) || 'low'
    : 'low';
  const windowMs = clampInt(src.windowMs ?? base.windowMs, 60000, 86400000, DEFAULT_BUDGET_GUARD.windowMs);
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    maxUsdPerSession,
    maxTokensPerSession,
    warnAtRatio,
    onExceed,
    downgradeModel,
    downgradeEffort,
    windowMs,
  };
}

function sanitizeEgressGuard(raw, fallback = DEFAULT_EGRESS_GUARD) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_EGRESS_GUARD, ...fallback } : { ...DEFAULT_EGRESS_GUARD };
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawMode = String(src.mode ?? base.mode ?? DEFAULT_EGRESS_GUARD.mode).trim().toLowerCase();
  const mode = EGRESS_MODES.includes(rawMode) ? rawMode : DEFAULT_EGRESS_GUARD.mode;
  const entRaw = src.entropyThreshold ?? base.entropyThreshold;
  const entropyThreshold = Number.isFinite(Number(entRaw))
    ? round4(Math.min(6, Math.max(3, Number(entRaw))))
    : DEFAULT_EGRESS_GUARD.entropyThreshold;
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    mode,
    entropyThreshold,
    reversibleUnmask: typeof src.reversibleUnmask === 'boolean' ? src.reversibleUnmask : Boolean(base.reversibleUnmask),
  };
}

function sanitizeBudgetMetrics(raw, fallbackConfig = DEFAULT_BUDGET_GUARD) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const cfg = fallbackConfig && typeof fallbackConfig === 'object' ? fallbackConfig : DEFAULT_BUDGET_GUARD;
  const estimatedUsd = round4(Math.max(0, Number(b.estimatedUsd) || 0));
  const maxUsd = round4(Math.max(0.01, Number(b.maxUsd ?? b.maxUsdPerSession ?? cfg.maxUsdPerSession) || DEFAULT_BUDGET_GUARD.maxUsdPerSession));
  const totalTokens = Math.max(0, Math.round(Number(b.totalTokens) || 0));
  const maxTokens = Math.max(1000, Math.round(Number(b.maxTokens ?? b.maxTokensPerSession ?? cfg.maxTokensPerSession) || DEFAULT_BUDGET_GUARD.maxTokensPerSession));
  const computedRatio = Math.max(maxUsd > 0 ? estimatedUsd / maxUsd : 0, maxTokens > 0 ? totalTokens / maxTokens : 0);
  const ratio = b.ratio !== null && b.ratio !== undefined && Number.isFinite(Number(b.ratio))
    ? round4(Math.min(10, Math.max(0, Number(b.ratio))))
    : round4(Math.min(10, Math.max(0, computedRatio)));
  const rawStatus = String(b.status || '').trim().toLowerCase();
  const status = BUDGET_STATUSES.has(rawStatus) ? rawStatus : 'ok';
  return {
    enabled: typeof b.enabled === 'boolean' ? b.enabled : Boolean(cfg.enabled),
    estimatedUsd,
    maxUsd,
    totalTokens,
    maxTokens,
    ratio,
    status,
    warnings: Math.max(0, Math.round(Number(b.warnings) || 0)),
    downgrades: Math.max(0, Math.round(Number(b.downgrades) || 0)),
    blocks: Math.max(0, Math.round(Number(b.blocks) || 0)),
    estimated: true,
  };
}

function sanitizeTransformDiff(raw, extraPaths = []) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const before = raw.before && typeof raw.before === 'object' && !Array.isArray(raw.before)
    ? scrubValue(raw.before, extraPaths)
    : {};
  const after = raw.after && typeof raw.after === 'object' && !Array.isArray(raw.after)
    ? scrubValue(raw.after, extraPaths)
    : {};
  const rawChanges = Array.isArray(raw.changes) ? raw.changes : [];
  const changes = rawChanges.slice(0, 16).filter(c => c && typeof c === 'object').map((c) => {
    const kind = String(c.kind || 'changed').trim().toLowerCase();
    const row = {
      path: scrubText(c.path || '', extraPaths).slice(0, 96),
      kind: DIFF_KINDS.has(kind) ? kind : 'changed',
    };
    if (c.before !== undefined) row.before = scrubValue(c.before, extraPaths);
    if (c.after !== undefined) row.after = scrubValue(c.after, extraPaths);
    return row;
  });
  return { before, after, changes };
}

function sanitizeChaosEngine(raw, fallback = DEFAULT_CHAOS_ENGINE) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_CHAOS_ENGINE, ...fallback } : { ...DEFAULT_CHAOS_ENGINE };
  const src = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(src.vectors) ? src.vectors : (Array.isArray(base.vectors) ? base.vectors : []);
  const vectors = [...new Set(list.map(v => String(v || '').trim().toLowerCase()).filter(v => CHAOS_VECTORS.includes(v)))].slice(0, CHAOS_VECTORS.length);
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    vectors,
    maxFaultCount: clampInt(src.maxFaultCount ?? base.maxFaultCount, 1, 100, DEFAULT_CHAOS_ENGINE.maxFaultCount),
    ttlMs: clampInt(src.ttlMs ?? base.ttlMs, 5000, 300000, DEFAULT_CHAOS_ENGINE.ttlMs),
    seed: clampInt(src.seed ?? base.seed, 0, 0xFFFFFFFF, DEFAULT_CHAOS_ENGINE.seed),
  };
}

function deriveChaosGrade(faultsInjected, recoveryRatePct) {
  if (!faultsInjected || recoveryRatePct === null || recoveryRatePct === undefined) return 'STANDBY';
  if (recoveryRatePct >= 98) return 'A+';
  if (recoveryRatePct >= 90) return 'A';
  if (recoveryRatePct >= 75) return 'B';
  return 'C';
}

function sanitizeChaosMetrics(raw, fallbackConfig = DEFAULT_CHAOS_ENGINE, extraPaths = []) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const cfg = fallbackConfig && typeof fallbackConfig === 'object' ? fallbackConfig : DEFAULT_CHAOS_ENGINE;
  const armedList = Array.isArray(c.armedVectors) ? c.armedVectors : (Array.isArray(cfg.vectors) ? cfg.vectors : []);
  const armedVectors = [...new Set(armedList.map(v => String(v || '').trim().toLowerCase()).filter(v => CHAOS_VECTORS.includes(v)))];
  const faultsInjected = Math.max(0, Math.round(Number(c.faultsInjected) || 0));
  const faultsHealed = Math.max(0, Math.round(Number(c.faultsHealed) || 0));
  const faultsFailed = Math.max(0, Math.round(Number(c.faultsFailed) || 0));
  const recoveryRatePct = c.recoveryRatePct !== null && c.recoveryRatePct !== undefined && Number.isFinite(Number(c.recoveryRatePct))
    ? round1(Math.min(100, Math.max(0, Number(c.recoveryRatePct))))
    : (faultsInjected > 0 ? round1(Math.min(100, (faultsHealed / faultsInjected) * 100)) : null);
  const meanRecoveryMs = c.meanRecoveryMs !== null && c.meanRecoveryMs !== undefined && Number.isFinite(Number(c.meanRecoveryMs))
    ? round1(Math.max(0, Number(c.meanRecoveryMs)))
    : null;
  const rawGrade = String(c.grade || '').trim().toUpperCase();
  const grade = CHAOS_GRADES.has(rawGrade) ? rawGrade : deriveChaosGrade(faultsInjected, recoveryRatePct);
  const recentDrills = Array.isArray(c.recentDrills)
    ? c.recentDrills.slice(-16).filter(d => d && typeof d === 'object').map((d, idx) => ({
        id: scrubText(d.id || `drill-${idx + 1}`, extraPaths).slice(0, 64),
        ts: typeof d.ts === 'string' && d.ts.trim() ? scrubText(d.ts.trim(), extraPaths).slice(0, 40) : new Date().toISOString(),
        vector: CHAOS_VECTORS.includes(String(d.vector || '').trim().toLowerCase()) ? String(d.vector).trim().toLowerCase() : 'refusal_burst',
        recovered: Boolean(d.recovered),
        recoveryMs: round1(Math.max(0, Number(d.recoveryMs) || 0)),
        strategy: scrubText(d.strategy || '', extraPaths).slice(0, 64),
        detail: scrubText(d.detail || '', extraPaths).slice(0, 160),
      }))
    : [];
  return {
    enabled: typeof c.enabled === 'boolean' ? c.enabled : Boolean(cfg.enabled),
    armedVectors,
    remainingFaults: Math.max(0, Math.round(Number(c.remainingFaults) || 0)),
    ttlRemainingMs: Math.max(0, Math.round(Number(c.ttlRemainingMs) || 0)),
    faultsInjected,
    faultsHealed,
    faultsFailed,
    recoveryRatePct,
    meanRecoveryMs,
    grade,
    recentDrills,
  };
}

function sanitizePluginEntry(raw, extraPaths = []) {
  const item = raw && typeof raw === 'object' ? raw : {};
  const rawPolicy = String(item.failPolicy || '').trim().toLowerCase();
  const failPolicy = PLUGIN_FAIL_POLICIES.includes(rawPolicy) ? rawPolicy : 'open';
  const rawHooks = Array.isArray(item.hooks) ? item.hooks : [];
  const hooks = [...new Set(rawHooks.map(h => String(h || '').trim()).filter(h => PLUGIN_HOOK_NAMES.includes(h)))];
  return {
    name: scrubText(item.name || 'plugin', extraPaths).slice(0, 64) || 'plugin',
    version: scrubText(item.version || '1.0.0', extraPaths).slice(0, 32) || '1.0.0',
    priority: clampInt(item.priority, -1000, 10000, 100),
    enabled: item.enabled !== false,
    failPolicy,
    timeoutMs: clampInt(item.timeoutMs, 10, 2000, 250),
    hooks,
    invocations: Math.max(0, Math.round(Number(item.invocations) || 0)),
    errors: Math.max(0, Math.round(Number(item.errors) || 0)),
    avgMs: round1(Math.max(0, Number(item.avgMs) || 0)),
  };
}

function sanitizePluginsMetrics(raw, extraPaths = []) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const rawList = Array.isArray(p.list) ? p.list : (Array.isArray(p.plugins) ? p.plugins : []);
  const list = rawList.slice(0, 64).filter(item => item && typeof item === 'object').map(item => sanitizePluginEntry(item, extraPaths));
  const total = Math.max(list.length, Math.max(0, Math.round(Number(p.total) || list.length)));
  const activeCount = list.length > 0 ? list.filter(x => x.enabled).length : Math.max(0, Math.round(Number(p.active) || 0));
  const active = Math.min(total, Math.max(0, Number.isFinite(Number(p.active)) ? Math.round(Number(p.active)) : activeCount));
  const listInvocations = list.reduce((acc, x) => acc + x.invocations, 0);
  const listErrors = list.reduce((acc, x) => acc + x.errors, 0);
  return {
    total,
    active,
    hookInvocations: Math.max(listInvocations, Math.max(0, Math.round(Number(p.hookInvocations) || 0))),
    hookErrors: Math.max(listErrors, Math.max(0, Math.round(Number(p.hookErrors) || 0))),
    shortCircuits: Math.max(0, Math.round(Number(p.shortCircuits) || 0)),
    list,
  };
}

function createDefaultLocalPlugins(extraPaths = []) {
  return sanitizePluginsMetrics({
    total: DEFAULT_BUILTIN_PLUGINS.length,
    active: DEFAULT_BUILTIN_PLUGINS.length,
    hookInvocations: 0,
    hookErrors: 0,
    shortCircuits: 0,
    list: DEFAULT_BUILTIN_PLUGINS.map(p => ({ ...p, hooks: [...p.hooks] })),
  }, extraPaths);
}

function sanitizeLocalHybrid(raw, fallback = DEFAULT_LOCAL_HYBRID) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_LOCAL_HYBRID, ...fallback } : { ...DEFAULT_LOCAL_HYBRID };
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawMode = String(src.mode ?? base.mode ?? DEFAULT_LOCAL_HYBRID.mode).trim().toLowerCase();
  const mode = LOCAL_HYBRID_MODES.includes(rawMode) ? rawMode : DEFAULT_LOCAL_HYBRID.mode;
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    mode,
    maxContextTokens: clampInt(src.maxContextTokens ?? base.maxContextTokens, 1024, 131072, DEFAULT_LOCAL_HYBRID.maxContextTokens),
  };
}

function sanitizeRealtimeMetrics(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const optNum = v => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? round1(Math.max(0, Number(v))) : null);
  return {
    activeSessions: Math.max(0, Math.round(Number(r.activeSessions) || 0)),
    totalSessions: Math.max(0, Math.round(Number(r.totalSessions) || 0)),
    failedUpgrades: Math.max(0, Math.round(Number(r.failedUpgrades) || 0)),
    cswshBlocked: Math.max(0, Math.round(Number(r.cswshBlocked) || 0)),
    totalTurns: Math.max(0, Math.round(Number(r.totalTurns) || 0)),
    avgVoiceTtfaMs: optNum(r.avgVoiceTtfaMs),
    lastVoiceTtfaMs: optNum(r.lastVoiceTtfaMs),
    resumedSessions: Math.max(0, Math.round(Number(r.resumedSessions) || 0)),
  };
}

function sanitizeLocalEnginesMetrics(raw, fallbackConfig = DEFAULT_LOCAL_HYBRID, extraPaths = []) {
  const l = raw && typeof raw === 'object' ? raw : {};
  const cfg = fallbackConfig && typeof fallbackConfig === 'object' ? fallbackConfig : DEFAULT_LOCAL_HYBRID;
  const rawMode = String(l.mode ?? cfg.mode ?? DEFAULT_LOCAL_HYBRID.mode).trim().toLowerCase();
  const mode = LOCAL_HYBRID_MODES.includes(rawMode) ? rawMode : DEFAULT_LOCAL_HYBRID.mode;
  const rawEngines = Array.isArray(l.engines) ? l.engines : [];
  const engines = rawEngines.slice(0, 16).filter(e => e && typeof e === 'object').map((e, idx) => {
    const models = Array.isArray(e.models)
      ? [...new Set(e.models.slice(0, 64).filter(m => typeof m === 'string' && m.trim()).map(m => scrubText(m.trim(), extraPaths).slice(0, 96)))]
      : [];
    const status = String(e.status || '').trim().toLowerCase() === 'online' ? 'online' : 'offline';
    const latencyMs = e.latencyMs !== null && e.latencyMs !== undefined && Number.isFinite(Number(e.latencyMs))
      ? round1(Math.max(0, Number(e.latencyMs)))
      : null;
    return {
      id: scrubText(e.id || `local-${idx + 1}`, extraPaths).slice(0, 32) || `local-${idx + 1}`,
      label: scrubText(e.label || e.id || 'Local Engine', extraPaths).slice(0, 48) || 'Local Engine',
      port: clampInt(e.port, 1, 65535, 11434),
      status,
      latencyMs,
      modelCount: Math.max(models.length, Math.max(0, Math.round(Number(e.modelCount) || 0))),
      models,
    };
  });
  const computedOnline = engines.filter(e => e.status === 'online').length;
  const computedModels = engines.reduce((acc, e) => acc + e.modelCount, 0);
  const lastProbeAt = typeof l.lastProbeAt === 'string' && l.lastProbeAt.trim()
    ? scrubText(l.lastProbeAt.trim(), extraPaths).slice(0, 40)
    : null;
  return {
    enabled: typeof l.enabled === 'boolean' ? l.enabled : Boolean(cfg.enabled),
    mode,
    lastProbeAt,
    onlineCount: engines.length > 0 ? computedOnline : Math.max(0, Math.round(Number(l.onlineCount) || 0)),
    totalModels: engines.length > 0 ? computedModels : Math.max(0, Math.round(Number(l.totalModels) || 0)),
    hybridFallbacks: Math.max(0, Math.round(Number(l.hybridFallbacks) || 0)),
    engines,
  };
}

function createDefaultLocalEnginesState(fallbackConfig = DEFAULT_LOCAL_HYBRID, extraPaths = []) {
  return sanitizeLocalEnginesMetrics({
    enabled: Boolean(fallbackConfig?.enabled),
    mode: fallbackConfig?.mode || DEFAULT_LOCAL_HYBRID.mode,
    lastProbeAt: null,
    onlineCount: 0,
    totalModels: 0,
    hybridFallbacks: 0,
    engines: DEFAULT_LOCAL_ENGINES_LIST.map(e => ({ ...e, models: [] })),
  }, fallbackConfig, extraPaths);
}

function sanitizeSelfHealConfig(raw, fallback = DEFAULT_SELF_HEAL) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_SELF_HEAL, ...fallback } : { ...DEFAULT_SELF_HEAL };
  const src = raw && typeof raw === 'object' ? raw : {};
  const explicitMode = typeof src.mode === 'string' && SELF_HEAL_MODES.includes(src.mode.trim().toLowerCase())
    ? src.mode.trim().toLowerCase()
    : null;

  let enabled = typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled);
  let bufferChars = clampInt(src.bufferChars ?? base.bufferChars, 16, 4096, DEFAULT_SELF_HEAL.bufferChars);
  let bufferMaxMs = clampInt(src.bufferMaxMs ?? base.bufferMaxMs, 20, 10000, DEFAULT_SELF_HEAL.bufferMaxMs);
  const maxBufferBytes = clampInt(src.maxBufferBytes ?? base.maxBufferBytes, 4096, 1024 * 1024, DEFAULT_SELF_HEAL.maxBufferBytes);
  let maxHealAttempts = clampInt(src.maxHealAttempts ?? src.maxRetries ?? base.maxHealAttempts, 1, 6, DEFAULT_SELF_HEAL.maxHealAttempts);
  let enableReframing = typeof src.enableReframing === 'boolean' ? src.enableReframing : Boolean(base.enableReframing);
  let enableProtocolFallback = typeof src.enableProtocolFallback === 'boolean'
    ? src.enableProtocolFallback
    : (typeof src.crossProtocolFallback === 'boolean' ? src.crossProtocolFallback : Boolean(base.enableProtocolFallback));
  let enableRouteFailover = typeof src.enableRouteFailover === 'boolean' ? src.enableRouteFailover : Boolean(base.enableRouteFailover);
  const enableModelNormalization = typeof src.enableModelNormalization === 'boolean'
    ? src.enableModelNormalization
    : base.enableModelNormalization !== false;
  const enableContextCompaction = typeof src.enableContextCompaction === 'boolean'
    ? src.enableContextCompaction
    : base.enableContextCompaction !== false;
  const enableReasoningStarvationHeal = typeof src.enableReasoningStarvationHeal === 'boolean'
    ? src.enableReasoningStarvationHeal
    : base.enableReasoningStarvationHeal !== false;
  const enableEncryptedReasoningFailSoft = typeof src.enableEncryptedReasoningFailSoft === 'boolean'
    ? src.enableEncryptedReasoningFailSoft
    : base.enableEncryptedReasoningFailSoft !== false;
  const enableToolJsonRepair = typeof src.enableToolJsonRepair === 'boolean'
    ? src.enableToolJsonRepair
    : base.enableToolJsonRepair !== false;
  const enableLoopBreaker = typeof src.enableLoopBreaker === 'boolean'
    ? src.enableLoopBreaker
    : base.enableLoopBreaker !== false;
  const enableAutoContinue = typeof src.enableAutoContinue === 'boolean'
    ? src.enableAutoContinue
    : base.enableAutoContinue !== false;
  const maxContinuations = clampInt(
    src.maxContinuations ?? base.maxContinuations,
    0,
    2,
    DEFAULT_SELF_HEAL.maxContinuations
  );
  const enableSchemaHealing = typeof src.enableSchemaHealing === 'boolean'
    ? src.enableSchemaHealing
    : base.enableSchemaHealing !== false;
  const maxSchemaRetries = clampInt(
    src.maxSchemaRetries ?? base.maxSchemaRetries,
    0,
    2,
    DEFAULT_SELF_HEAL.maxSchemaRetries
  );
  const escalationPolicy = sanitizeEscalationPolicy(src.escalationPolicy, base.escalationPolicy);
  const enableMemoCache = typeof src.enableMemoCache === 'boolean'
    ? src.enableMemoCache
    : base.enableMemoCache !== false;
  const enableCoalescing = typeof src.enableCoalescing === 'boolean'
    ? src.enableCoalescing
    : base.enableCoalescing !== false;
  const memoTtlMs = clampInt(
    src.memoTtlMs ?? base.memoTtlMs,
    1000,
    3600000,
    DEFAULT_SELF_HEAL.memoTtlMs
  );
  const memoMaxEntries = clampInt(
    src.memoMaxEntries ?? base.memoMaxEntries,
    8,
    512,
    DEFAULT_SELF_HEAL.memoMaxEntries
  );
  const memoMaxBytes = clampInt(
    src.memoMaxBytes ?? base.memoMaxBytes,
    65536,
    67108864,
    DEFAULT_SELF_HEAL.memoMaxBytes
  );
  const enableMultimodalNormalize = typeof src.enableMultimodalNormalize === 'boolean'
    ? src.enableMultimodalNormalize
    : base.enableMultimodalNormalize !== false;
  const adaptiveSloTuner = sanitizeAdaptiveSloTuner(src.adaptiveSloTuner, base.adaptiveSloTuner);
  const toolSchemaMinifier = sanitizeToolSchemaMinifier(src.toolSchemaMinifier, base.toolSchemaMinifier);
  const reasoningGuard = sanitizeReasoningGuard(src.reasoningGuard, base.reasoningGuard);
  const otlpExporter = sanitizeOtlpExporter(src.otlpExporter, base.otlpExporter);
  const budgetGuard = sanitizeBudgetGuard(src.budgetGuard, base.budgetGuard);
  const egressGuard = sanitizeEgressGuard(src.egressGuard, base.egressGuard);
  const chaosEngine = sanitizeChaosEngine(src.chaosEngine, base.chaosEngine);
  const localHybrid = sanitizeLocalHybrid(src.localHybrid, base.localHybrid);
  const autoCacheBreakpoints = typeof src.autoCacheBreakpoints === 'boolean'
    ? src.autoCacheBreakpoints
    : Boolean(base.autoCacheBreakpoints);
  const contextBudgetTokens = clampInt(
    src.contextBudgetTokens ?? base.contextBudgetTokens,
    1024,
    2000000,
    DEFAULT_SELF_HEAL.contextBudgetTokens
  );

  if (explicitMode === 'off') {
    if (src.enabled === undefined) enabled = false;
  } else if (explicitMode === 'passive') {
    if (src.enabled === undefined) enabled = true;
    if (src.enableReframing === undefined) enableReframing = false;
    if (src.enableProtocolFallback === undefined && src.crossProtocolFallback === undefined) enableProtocolFallback = true;
    if (src.enableRouteFailover === undefined) enableRouteFailover = true;
    if (src.maxHealAttempts === undefined && src.maxRetries === undefined) maxHealAttempts = 1;
  } else if (explicitMode === 'balanced' || explicitMode === 'auto') {
    if (src.enabled === undefined) enabled = true;
    if (src.enableReframing === undefined) enableReframing = true;
    if (src.enableProtocolFallback === undefined && src.crossProtocolFallback === undefined) enableProtocolFallback = true;
    if (src.enableRouteFailover === undefined) enableRouteFailover = true;
    if (src.bufferChars === undefined) bufferChars = DEFAULT_SELF_HEAL.bufferChars;
    if (src.bufferMaxMs === undefined) bufferMaxMs = DEFAULT_SELF_HEAL.bufferMaxMs;
    if (src.maxHealAttempts === undefined && src.maxRetries === undefined) maxHealAttempts = DEFAULT_SELF_HEAL.maxHealAttempts;
  } else if (explicitMode === 'aggressive') {
    if (src.enabled === undefined) enabled = true;
    if (src.enableReframing === undefined) enableReframing = true;
    if (src.enableProtocolFallback === undefined && src.crossProtocolFallback === undefined) enableProtocolFallback = true;
    if (src.enableRouteFailover === undefined) enableRouteFailover = true;
    if (src.bufferChars === undefined) bufferChars = 360;
    if (src.bufferMaxMs === undefined) bufferMaxMs = 1200;
    if (src.maxHealAttempts === undefined && src.maxRetries === undefined) maxHealAttempts = 5;
  }

  let mode = explicitMode || inferSelfHealMode({ enabled, enableReframing, maxHealAttempts, bufferChars });
  if (src.enabled === false && explicitMode === null) mode = 'off';
  else if (src.enabled === true && mode === 'off') mode = 'balanced';

  return {
    enabled,
    mode,
    bufferChars,
    bufferMaxMs,
    maxBufferBytes,
    maxHealAttempts,
    enableReframing,
    enableProtocolFallback,
    enableRouteFailover,
    enableModelNormalization,
    enableContextCompaction,
    enableReasoningStarvationHeal,
    enableEncryptedReasoningFailSoft,
    enableToolJsonRepair,
    enableLoopBreaker,
    enableAutoContinue,
    maxContinuations,
    enableSchemaHealing,
    maxSchemaRetries,
    escalationPolicy,
    enableMemoCache,
    enableCoalescing,
    memoTtlMs,
    memoMaxEntries,
    memoMaxBytes,
    enableMultimodalNormalize,
    adaptiveSloTuner,
    toolSchemaMinifier,
    reasoningGuard,
    otlpExporter,
    budgetGuard,
    egressGuard,
    chaosEngine,
    localHybrid,
    autoCacheBreakpoints,
    contextBudgetTokens,
  };
}

function sanitizeThroughputSample(sample, extraPaths = []) {
  if (!sample || typeof sample !== 'object') return null;
  let ts;
  if (typeof sample.ts === 'string' && sample.ts.trim()) {
    ts = scrubText(sample.ts.trim(), extraPaths).slice(0, 40);
  } else if (Number.isFinite(Number(sample.ts)) && Number(sample.ts) > 0) {
    ts = new Date(Number(sample.ts)).toISOString();
  } else {
    ts = new Date().toISOString();
  }
  const rawTtft = sample.ttftMs;
  const ttftMs = rawTtft !== null && rawTtft !== undefined && Number.isFinite(Number(rawTtft))
    ? Math.max(0, Math.round(Number(rawTtft)))
    : null;
  return {
    ts,
    tps: round1(Math.max(0, Number(sample.tps) || 0)),
    ttftMs,
    activeStreams: Math.max(0, Math.round(Number(sample.activeStreams ?? sample.activeSessions ?? 0) || 0)),
    healEvents: Math.max(0, Math.round(Number(sample.healEvents ?? 0) || 0)),
  };
}

function sanitizeThroughputHistory(raw, extraPaths = []) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(-MAX_HISTORY_SAMPLES)) {
    const clean = sanitizeThroughputSample(item, extraPaths);
    if (clean) out.push(clean);
  }
  return out;
}

function normalizeRateAndPct(rawRate, rawPct, numerator, denominator) {
  let rate = null;
  let pct = null;
  if (rawRate !== null && rawRate !== undefined && Number.isFinite(Number(rawRate))) {
    const v = Number(rawRate);
    rate = v > 1 ? round4(Math.min(1, Math.max(0, v / 100))) : round4(Math.min(1, Math.max(0, v)));
  }
  if (rawPct !== null && rawPct !== undefined && Number.isFinite(Number(rawPct))) {
    const v = Number(rawPct);
    pct = v <= 1 && v > 0 && rawRate === undefined ? round1(v * 100) : round1(Math.min(100, Math.max(0, v)));
  }
  if (rate === null && pct !== null) rate = round4(pct / 100);
  if (pct === null && rate !== null) pct = round1(rate * 100);
  if (rate === null && denominator > 0) {
    rate = round4(Math.min(1, Math.max(0, numerator / denominator)));
    pct = round1(rate * 100);
  }
  return { rate, pct };
}

function sanitizeHeadroom(raw) {
  const h = raw && typeof raw === 'object' ? raw : null;
  if (!h) {
    return {
      ratio: null,
      pct: null,
      remainingRequests: null,
      limitRequests: null,
      remainingTokens: null,
      limitTokens: null,
      resetInMs: 0,
      status: 'unknown',
    };
  }
  const optInt = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : null);
  const remainingRequests = optInt(h.remainingRequests);
  const limitRequests = optInt(h.limitRequests);
  const remainingTokens = optInt(h.remainingTokens);
  const limitTokens = optInt(h.limitTokens);
  let ratio = h.ratio !== null && h.ratio !== undefined && Number.isFinite(Number(h.ratio))
    ? round4(Math.min(1, Math.max(0, Number(h.ratio))))
    : null;
  if (ratio === null) {
    const ratios = [];
    if (remainingRequests !== null && limitRequests > 0) ratios.push(remainingRequests / limitRequests);
    if (remainingTokens !== null && limitTokens > 0) ratios.push(remainingTokens / limitTokens);
    if (ratios.length) ratio = round4(Math.min(1, Math.max(0, Math.min(...ratios))));
  }
  const pct = h.pct !== null && h.pct !== undefined && Number.isFinite(Number(h.pct))
    ? round1(Math.min(100, Math.max(0, Number(h.pct))))
    : (ratio !== null ? round1(ratio * 100) : null);
  const resetInMs = Math.max(0, Math.min(300000, Math.round(Number(h.resetInMs) || 0)));
  const rawStatus = String(h.status || '').trim().toLowerCase();
  const status = HEADROOM_STATUSES.has(rawStatus)
    ? rawStatus
    : (ratio === null ? 'unknown' : (ratio < 0.05 || (remainingRequests !== null && remainingRequests <= 1)) ? 'critical' : ratio < 0.15 ? 'low' : 'ok');
  return { ratio, pct, remainingRequests, limitRequests, remainingTokens, limitTokens, resetInMs, status };
}

function sanitizeWaterfallEntry(raw, extraPaths = []) {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw.phases && typeof raw.phases === 'object' ? raw.phases : {};
  const f = raw.flags && typeof raw.flags === 'object' ? raw.flags : {};
  const numMs = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? round1(Math.max(0, Number(v))) : 0);
  const optPct = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? round1(Math.min(100, Math.max(0, Number(v)))) : null);
  const ttftMs = raw.ttftMs !== null && raw.ttftMs !== undefined && Number.isFinite(Number(raw.ttftMs))
    ? round1(Math.max(0, Number(raw.ttftMs)))
    : numMs(p.ttftMs);
  const rawTraceId = typeof raw.traceId === 'string' ? raw.traceId.trim().toLowerCase() : '';
  const traceId = /^[0-9a-f]{32}$/.test(rawTraceId) ? rawTraceId : '';
  return {
    id: scrubText(raw.id || '', extraPaths).slice(0, 64),
    traceId,
    ts: typeof raw.ts === 'string' && raw.ts.trim() ? scrubText(raw.ts.trim(), extraPaths).slice(0, 40) : new Date().toISOString(),
    routeId: scrubText(raw.routeId || '', extraPaths).slice(0, 64),
    model: scrubText(raw.model || '', extraPaths).slice(0, 64),
    protocol: scrubText(raw.protocol || '', extraPaths).slice(0, 32),
    status: Number.isFinite(Number(raw.status)) ? Math.max(0, Math.round(Number(raw.status))) : 200,
    totalMs: numMs(raw.totalMs),
    ttftMs,
    thinkingMs: numMs(raw.thinkingMs ?? raw.thinkingDurationMs),
    thinkingTokensEst: Math.max(0, Math.round(Number(raw.thinkingTokensEst) || 0)),
    phases: {
      queueMs: numMs(p.queueMs),
      normalizeMs: numMs(p.normalizeMs),
      ttftMs: numMs(p.ttftMs ?? raw.ttftMs),
      streamMs: numMs(p.streamMs),
      healMs: numMs(p.healMs),
      toolRepairMs: numMs(p.toolRepairMs),
      continueMs: numMs(p.continueMs),
    },
    cacheHitPct: optPct(raw.cacheHitPct),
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
      budgetAction: typeof f.budgetAction === 'string' && f.budgetAction.trim()
        ? scrubText(f.budgetAction.trim(), extraPaths).slice(0, 24)
        : null,
      chaosDrill: Boolean(f.chaosDrill),
      pluginShortCircuit: Boolean(f.pluginShortCircuit),
      realtimeSession: Boolean(f.realtimeSession),
      localFallback: Boolean(f.localFallback),
    },
    transformDiff: sanitizeTransformDiff(raw.transformDiff, extraPaths),
  };
}

function sanitizeWaterfall(raw, extraPaths = []) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(-MAX_WATERFALL_ENTRIES)) {
    const clean = sanitizeWaterfallEntry(item, extraPaths);
    if (clean) out.push(clean);
  }
  return out;
}

function sanitizeCircuits(rawCircuits, extraPaths = [], fallbackRoutes = null) {
  const src = rawCircuits && typeof rawCircuits === 'object' ? rawCircuits : {};
  const summarySrc = src.summary && typeof src.summary === 'object' ? src.summary : {};
  const fallbackHeadroomById = new Map();
  const fallbackRouteMetaById = new Map();
  if (Array.isArray(fallbackRoutes)) {
    for (const fr of fallbackRoutes) {
      if (!fr || typeof fr !== 'object') continue;
      const fid = String(fr.routeId || fr.id || '').trim();
      if (fid) {
        if (fr.headroom && typeof fr.headroom === 'object') {
          fallbackHeadroomById.set(fid, fr.headroom);
        }
        fallbackRouteMetaById.set(fid, fr);
      }
    }
  }
  const sourceRoutes = Array.isArray(src.routes) && src.routes.length > 0
    ? src.routes
    : (Array.isArray(fallbackRoutes) ? fallbackRoutes : []);
  const routes = sourceRoutes.slice(0, 32).filter(r => r && typeof r === 'object').map((r) => {
        const rawOutcomes = Array.isArray(r.recentOutcomes) ? r.recentOutcomes : [];
        const recentOutcomes = rawOutcomes
          .slice(-MAX_ROUTE_OUTCOMES)
          .map(o => String(o || '').trim().toLowerCase())
          .filter(o => ROUTE_OUTCOME_VALUES.has(o));
        const rawDetails = Array.isArray(r.recentOutcomeDetails) ? r.recentOutcomeDetails : [];
        const recentOutcomeDetails = rawDetails
          .slice(-MAX_ROUTE_OUTCOMES)
          .filter(d => d && typeof d === 'object')
          .map((d) => {
            const outcome = String(d.outcome || '').trim().toLowerCase();
            return {
              outcome: ROUTE_OUTCOME_VALUES.has(outcome) ? outcome : 'ok',
              ttftMs: d.ttftMs !== null && d.ttftMs !== undefined && Number.isFinite(Number(d.ttftMs))
                ? round1(Math.max(0, Number(d.ttftMs)))
                : null,
              ts: typeof d.ts === 'string' && d.ts.trim() ? scrubText(d.ts.trim(), extraPaths).slice(0, 40) : null,
            };
          });
        const rawTtft = r.ttftEwmaMs ?? r.ewmaTtftMs;
        const ewmaTtft = rawTtft !== null && rawTtft !== undefined && Number.isFinite(Number(rawTtft))
          ? round1(Math.max(0, Number(rawTtft)))
          : null;
        const rawLat = r.latencyEwmaMs ?? r.ewmaLatencyMs;
        const ewmaLat = rawLat !== null && rawLat !== undefined && Number.isFinite(Number(rawLat))
          ? round1(Math.max(0, Number(rawLat)))
          : null;
        const routeId = scrubText(r.routeId || r.id || '', extraPaths).slice(0, 64);
        const errorCount = Math.max(0, Math.round(Number(r.errorCount ?? r.failures) || 0));
        return {
          id: routeId,
          routeId,
          name: scrubText(r.name || routeId, extraPaths).slice(0, 64),
          state: scrubText(r.state || 'CLOSED', extraPaths).slice(0, 16),
          inFlight: Math.max(0, Math.round(Number(r.inFlight) || 0)),
          successCount: Math.max(0, Math.round(Number(r.successCount) || 0)),
          errorCount,
          failures: Math.max(0, Math.round(Number(r.failures ?? r.errorCount) || 0)),
          consecutiveFailures: Math.max(0, Math.round(Number(r.consecutiveFailures) || 0)),
          trips: Math.max(0, Math.round(Number(r.trips) || 0)),
          cooldownRemainingMs: Math.max(0, Math.round(Number(r.cooldownRemainingMs) || 0)),
          refusalCount: Math.max(0, Math.round(Number(r.refusalCount) || 0)),
          selfHealCount: Math.max(0, Math.round(Number(r.selfHealCount) || 0)),
          ttftEwmaMs: ewmaTtft,
          ewmaTtftMs: ewmaTtft,
          latencyEwmaMs: ewmaLat,
          ewmaLatencyMs: ewmaLat,
          openUntil: r.openUntil !== null && r.openUntil !== undefined && Number.isFinite(Number(r.openUntil))
            ? Math.max(0, Math.round(Number(r.openUntil)))
            : null,
          minTtftMs: (() => {
            const rawMin = r.minTtftMs ?? fallbackRouteMetaById.get(routeId)?.minTtftMs;
            return rawMin !== null && rawMin !== undefined && Number.isFinite(Number(rawMin))
              ? round1(Math.max(0, Number(rawMin)))
              : null;
          })(),
          latencyGradient: (() => {
            const rawGrad = r.latencyGradient ?? fallbackRouteMetaById.get(routeId)?.latencyGradient;
            return rawGrad !== null && rawGrad !== undefined && Number.isFinite(Number(rawGrad))
              ? round4(Math.min(1, Math.max(0.5, Number(rawGrad))))
              : 1;
          })(),
          headroom: sanitizeHeadroom(r.headroom || fallbackHeadroomById.get(routeId)),
          recentOutcomes,
          recentOutcomeDetails,
        };
      });
  const hb = src.hedgeBudget && typeof src.hedgeBudget === 'object' ? src.hedgeBudget : null;
  const hedgeBudget = hb ? {
    tokens: round1(Math.max(0, Number(hb.tokens) || 0)),
    burst: round1(Math.max(0, Number(hb.burst) || 0)),
    refillPerRequest: round4(Math.max(0, Number(hb.refillPerRequest) || 0)),
    costPerHedge: round4(Math.max(0, Number(hb.costPerHedge) || 0)),
  } : null;
  return {
    summary: {
      total: Math.max(0, Number(summarySrc.total ?? routes.length) || 0),
      closed: Math.max(0, Number(summarySrc.closed) || 0),
      halfOpen: Math.max(0, Number(summarySrc.halfOpen) || 0),
      open: Math.max(0, Number(summarySrc.open) || 0),
    },
    ...(hedgeBudget ? { hedgeBudget } : {}),
    routes,
  };
}

function sanitizeProviderCacheBucket(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const promptTokens = Math.max(0, Math.round(Number(b.promptTokens ?? b.inputTokens ?? 0) || 0));
  const cachedTokens = Math.max(0, Math.round(Number(b.cachedTokens ?? b.cacheReadTokens ?? 0) || 0));
  const cacheWriteTokens = Math.max(0, Math.round(Number(b.cacheWriteTokens ?? b.cacheCreationTokens ?? 0) || 0));
  const estimatedTokensSaved = b.estimatedTokensSaved !== undefined && b.estimatedTokensSaved !== null
    ? Math.max(0, Math.round(Number(b.estimatedTokensSaved) || 0))
    : Math.max(0, Math.round(Number(b.tokensSaved ?? cachedTokens) || 0));
  const requests = Math.max(0, Math.round(Number(b.requests ?? b.count ?? 0) || 0));
  const rates = normalizeRateAndPct(b.hitRate ?? b.cacheHitRate, b.hitPct ?? b.cacheHitPct, cachedTokens, promptTokens);
  return {
    requests,
    promptTokens,
    cachedTokens,
    cacheWriteTokens,
    estimatedTokensSaved,
    hitRate: rates.rate,
    hitPct: rates.pct,
    cacheHitRate: rates.rate,
    cacheHitPct: rates.pct,
  };
}

function sanitizeCacheByProvider(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const p of CACHE_PROVIDERS) {
    out[p] = sanitizeProviderCacheBucket(src[p]);
  }
  return out;
}

function eventMatchesTraceToken(ev, token) {
  if (!token || token === 'all') return true;
  const evType = String(ev?.type || '').trim().toLowerCase();
  if (evType === token) return true;
  const groupSet = TRACE_FILTER_GROUPS[token];
  if (groupSet && groupSet.has(evType)) return true;
  if (token === 'tool' && typeof ev?.toolName === 'string' && ev.toolName.trim()) return true;
  return false;
}

function filterTraces(events, { type = '', route = '', q = '', limit = 50, order = 'asc', waterfall = null, routes = null } = {}) {
  const all = Array.isArray(events) ? events.filter(ev => ev && typeof ev === 'object') : [];
  const countsByGroup = { all: all.length, heal: 0, fallback: 0, compact: 0, hedge: 0, tool: 0, loop: 0, continue: 0, headroom: 0, schema: 0, cascade: 0, memo: 0, media: 0, slo: 0, otlp: 0, thinking: 0, minify: 0, dlp: 0, budget: 0, chaos: 0, plugins: 0, realtime: 0, local: 0 };
  for (const ev of all) {
    for (const grp of Object.keys(TRACE_FILTER_GROUPS)) {
      if (eventMatchesTraceToken(ev, grp)) countsByGroup[grp] += 1;
    }
  }
  const typeTokens = String(type || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  const routeFilter = String(route || '').trim().toLowerCase();
  const qFilter = String(q || '').trim().toLowerCase().slice(0, 64);
  const safeLimit = clampInt(limit, 1, 200, 50);
  const safeOrder = String(order || 'asc').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';

  const matched = all.filter((ev) => {
    if (typeTokens.length > 0 && !typeTokens.includes('all')) {
      if (!typeTokens.some(tok => eventMatchesTraceToken(ev, tok))) return false;
    }
    if (routeFilter) {
      const routeFields = [ev.routeId, ev.winnerRouteId, ev.primaryRouteId, ev.secondaryRouteId, ev.loserRouteId, ev.routeName]
        .filter(Boolean)
        .map(v => String(v).toLowerCase());
      if (!routeFields.some(v => v.includes(routeFilter))) return false;
    }
    if (qFilter) {
      const hay = [ev.type, ev.model, ev.routeId, ev.strategy, ev.trigger, ev.reason, ev.toolName, ev.protocol]
        .filter(Boolean)
        .map(v => String(v).toLowerCase())
        .join(' ');
      if (!hay.includes(qFilter)) return false;
    }
    return true;
  });

  const sliced = safeOrder === 'desc'
    ? matched.slice(-safeLimit).reverse()
    : matched.slice(-safeLimit);

  const filteredWaterfall = Array.isArray(waterfall)
    ? waterfall.filter(w => !routeFilter || String(w.routeId || '').toLowerCase().includes(routeFilter)).slice(-MAX_WATERFALL_ENTRIES)
    : [];
  const routeHeadroom = Array.isArray(routes)
    ? routes
        .filter(r => !routeFilter || String(r.routeId || r.id || '').toLowerCase().includes(routeFilter))
        .map(r => ({ routeId: r.routeId || r.id || '', state: r.state || 'CLOSED', headroom: sanitizeHeadroom(r.headroom) }))
    : [];

  return {
    ok: true,
    ts: new Date().toISOString(),
    total: all.length,
    matched: matched.length,
    limit: safeLimit,
    order: safeOrder,
    filters: {
      type: typeTokens.length ? typeTokens.join(',') : 'all',
      route: routeFilter,
      q: qFilter,
    },
    countsByGroup,
    traces: sliced,
    waterfall: filteredWaterfall,
    routeHeadroom,
  };
}

function sanitizeKernelMetrics(rawMetrics, fallbackHistory = [], extraPaths = []) {
  const m = rawMetrics && typeof rawMetrics === 'object' ? rawMetrics : {};
  const refusalsDetected = Math.max(0, Math.round(Number(m.refusalsDetected) || 0));
  const selfHealsAttempted = Math.max(0, Math.round(Number(m.selfHealsAttempted) || 0));
  const selfHealsSucceeded = Math.max(0, Math.round(Number(m.selfHealsSucceeded) || 0));
  const selfHealsExhausted = Math.max(0, Math.round(Number(m.selfHealsExhausted) || 0));
  const protocolFallbacks = Math.max(0, Math.round(Number(m.protocolFallbacks) || 0));
  const reasoningStarvationsHealed = Math.max(0, Math.round(Number(m.reasoningStarvationsHealed) || 0));
  const contextCompactions = Math.max(0, Math.round(Number(m.contextCompactions) || 0));
  const modelNormalizations = Math.max(0, Math.round(Number(m.modelNormalizations) || 0));
  const hedgesWon = Math.max(0, Math.round(Number(m.hedgesWon) || 0));
  const hedgesCancelled = Math.max(0, Math.round(Number(m.hedgesCancelled) || 0));
  const toolJsonRepaired = Math.max(0, Math.round(Number(m.toolJsonRepaired) || 0));
  const loopsDetected = Math.max(0, Math.round(Number(m.loopsDetected) || 0));
  const loopsBroken = Math.max(0, Math.round(Number(m.loopsBroken) || 0));
  const streamContinuations = Math.max(0, Math.round(Number(m.streamContinuations) || 0));
  const continuationOverlapTrimmedChars = Math.max(0, Math.round(Number(m.continuationOverlapTrimmedChars) || 0));
  const headroomLowEvents = Math.max(0, Math.round(Number(m.headroomLowEvents) || 0));
  const schemaValidationsFailed = Math.max(0, Math.round(Number(m.schemaValidationsFailed) || 0));
  const schemaHealsLocal = Math.max(0, Math.round(Number(m.schemaHealsLocal) || 0));
  const schemaHealsRetry = Math.max(0, Math.round(Number(m.schemaHealsRetry) || 0));
  const escalationsTriggered = Math.max(0, Math.round(Number(m.escalationsTriggered) || 0));
  const escalationsSucceeded = Math.max(0, Math.round(Number(m.escalationsSucceeded) || 0));
  const escalationRate = m.escalationRate !== null && m.escalationRate !== undefined && Number.isFinite(Number(m.escalationRate))
    ? round4(Math.min(1, Math.max(0, Number(m.escalationRate))))
    : 0;
  const memoHits = Math.max(0, Math.round(Number(m.memoHits) || 0));
  const memoMisses = Math.max(0, Math.round(Number(m.memoMisses) || 0));
  const coalescedRequests = Math.max(0, Math.round(Number(m.coalescedRequests) || 0));
  const memoEntries = Math.max(0, Math.round(Number(m.memoEntries) || 0));
  const memoBytes = Math.max(0, Math.round(Number(m.memoBytes) || 0));
  const multimodalRepairs = Math.max(0, Math.round(Number(m.multimodalRepairs) || 0));
  const sloTuner = sanitizeSloTunerMetrics(m.sloTuner);
  const otlpSpansQueued = Math.max(0, Math.round(Number(m.otlpSpansQueued) || 0));
  const otlpSpansExported = Math.max(0, Math.round(Number(m.otlpSpansExported) || 0));
  const otlpExportFailures = Math.max(0, Math.round(Number(m.otlpExportFailures) || 0));
  const toolSchemasMinified = Math.max(0, Math.round(Number(m.toolSchemasMinified) || 0));
  const toolSchemaBytesSaved = Math.max(0, Math.round(Number(m.toolSchemaBytesSaved) || 0));
  const toolSchemaTokensSavedEst = Math.max(0, Math.round(Number(m.toolSchemaTokensSavedEst) || 0));
  const thinkingRunawaysStopped = Math.max(0, Math.round(Number(m.thinkingRunawaysStopped) || 0));
  const totalThinkingTokens = Math.max(0, Math.round(Number(m.totalThinkingTokens) || 0));
  const activeThinkingSessions = Math.max(0, Math.round(Number(m.activeThinkingSessions) || 0));
  const budget = sanitizeBudgetMetrics(m.budget);
  const egressSecretsDetected = Math.max(0, Math.round(Number(m.egressSecretsDetected) || 0));
  const egressSecretsRedacted = Math.max(0, Math.round(Number(m.egressSecretsRedacted) || 0));
  const egressRequestsBlocked = Math.max(0, Math.round(Number(m.egressRequestsBlocked) || 0));
  const chaos = sanitizeChaosMetrics(m.chaos, DEFAULT_CHAOS_ENGINE, extraPaths);
  const plugins = sanitizePluginsMetrics(m.plugins, extraPaths);
  const realtime = sanitizeRealtimeMetrics(m.realtime);
  const localEngines = sanitizeLocalEnginesMetrics(m.localEngines, DEFAULT_LOCAL_HYBRID, extraPaths);

  const healRates = normalizeRateAndPct(
    m.selfHealSuccessRate,
    m.selfHealSuccessPct,
    selfHealsSucceeded,
    selfHealsAttempted
  );

  const avgTtftMs = m.avgTtftMs !== null && m.avgTtftMs !== undefined && Number.isFinite(Number(m.avgTtftMs))
    ? round1(Math.max(0, Number(m.avgTtftMs)))
    : null;
  const p50TtftMs = m.p50TtftMs !== null && m.p50TtftMs !== undefined && Number.isFinite(Number(m.p50TtftMs))
    ? round1(Math.max(0, Number(m.p50TtftMs)))
    : null;
  const p95TtftMs = m.p95TtftMs !== null && m.p95TtftMs !== undefined && Number.isFinite(Number(m.p95TtftMs))
    ? round1(Math.max(0, Number(m.p95TtftMs)))
    : null;
  const p99TtftMs = m.p99TtftMs !== null && m.p99TtftMs !== undefined && Number.isFinite(Number(m.p99TtftMs))
    ? round1(Math.max(0, Number(m.p99TtftMs)))
    : null;
  const avgLatencyMs = m.avgLatencyMs !== null && m.avgLatencyMs !== undefined && Number.isFinite(Number(m.avgLatencyMs))
    ? round1(Math.max(0, Number(m.avgLatencyMs)))
    : null;

  const totalInputTokens = Math.max(0, Math.round(Number(m.totalInputTokens) || 0));
  const totalPromptTokens = Math.max(0, Math.round(Number(m.totalPromptTokens ?? m.totalInputTokens) || 0));
  const totalCachedTokens = Math.max(0, Math.round(Number(m.totalCachedTokens) || 0));
  const totalCacheWriteTokens = Math.max(0, Math.round(Number(m.totalCacheWriteTokens) || 0));
  const estimatedTokensSaved = Math.max(0, Math.round(Number(m.estimatedTokensSaved ?? totalCachedTokens) || 0));
  const cacheByProvider = sanitizeCacheByProvider(m.cacheByProvider);
  const cacheRates = normalizeRateAndPct(
    m.cacheHitRate,
    m.cacheHitPct,
    totalCachedTokens,
    totalPromptTokens || totalInputTokens
  );

  const historySource = Array.isArray(m.throughputHistory) ? m.throughputHistory : fallbackHistory;
  const throughputHistory = sanitizeThroughputHistory(historySource, extraPaths);

  return {
    totalRequests: Math.max(0, Math.round(Number(m.totalRequests) || 0)),
    activeSessions: Math.max(0, Math.round(Number(m.activeSessions) || 0)),
    completedSessions: Math.max(0, Math.round(Number(m.completedSessions) || 0)),
    failedSessions: Math.max(0, Math.round(Number(m.failedSessions) || 0)),
    totalFailovers: Math.max(0, Math.round(Number(m.totalFailovers) || 0)),
    totalInputTokens,
    totalPromptTokens,
    totalCachedTokens,
    totalCacheWriteTokens,
    estimatedTokensSaved,
    cacheByProvider,
    totalReasoningTokens: Math.max(0, Math.round(Number(m.totalReasoningTokens) || 0)),
    totalOutputTokens: Math.max(0, Math.round(Number(m.totalOutputTokens) || 0)),
    currentTps: round1(Math.max(0, Number(m.currentTps) || 0)),
    peakTps: round1(Math.max(0, Number(m.peakTps) || 0)),
    avgLatencyMs,
    refusalsDetected,
    selfHealsAttempted,
    selfHealsSucceeded,
    selfHealsExhausted,
    selfHealSuccessRate: healRates.rate,
    selfHealSuccessPct: healRates.pct,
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
    avgTtftMs,
    p50TtftMs,
    p95TtftMs,
    p99TtftMs,
    cacheHitRate: cacheRates.rate,
    cacheHitPct: cacheRates.pct,
    throughputHistory,
  };
}

function sanitizeKernelStatus(raw, available = false, extraPaths = []) {
  if (!raw || typeof raw !== 'object') {
    const emptyMetrics = sanitizeKernelMetrics(null, [], extraPaths);
    return {
      name: 'ColdCoffee Native Kernel',
      version: '6.1.0',
      available: Boolean(available),
      running: false,
      host: '127.0.0.1',
      port: 0,
      uptimeMs: 0,
      activeSessions: 0,
      circuits: sanitizeCircuits(null, extraPaths),
      selfHeal: sanitizeSelfHealConfig(null),
      metrics: emptyMetrics,
      throughputHistory: [],
    };
  }
  const meta = raw.kernel && typeof raw.kernel === 'object' ? raw.kernel : raw;
  const circuits = sanitizeCircuits(raw.circuits, extraPaths, raw.routes);
  const rawMetrics = raw.metrics && typeof raw.metrics === 'object' ? raw.metrics : null;
  const metrics = sanitizeKernelMetrics(rawMetrics, raw.throughputHistory, extraPaths);
  const selfHeal = sanitizeSelfHealConfig(raw.selfHeal || meta.selfHeal || rawMetrics?.selfHeal);
  const status = {
    name: scrubText(meta.name || 'ColdCoffee Native Kernel', extraPaths),
    version: scrubText(meta.version || '6.1.0', extraPaths),
    available: true,
    running: Boolean(meta.running),
    host: scrubText(meta.host || '127.0.0.1', extraPaths),
    port: Number(meta.port) || 0,
    uptimeMs: Math.max(0, Number(meta.uptimeMs) || 0),
    activeSessions: Math.max(0, Number(raw.activeSessions ?? metrics.activeSessions ?? 0) || 0),
    circuits,
    selfHeal,
    metrics,
    throughputHistory: metrics.throughputHistory,
  };
  if (raw.watchdog && typeof raw.watchdog === 'object') {
    status.watchdog = scrubValue(raw.watchdog, extraPaths);
  }
  if (raw.hedging && typeof raw.hedging === 'object') {
    status.hedging = scrubValue(raw.hedging, extraPaths);
  }
  if (raw.omni && typeof raw.omni === 'object') {
    const cleanOmni = scrubValue(raw.omni, extraPaths);
    cleanOmni.waterfall = sanitizeWaterfall(raw.omni.waterfall, extraPaths);
    status.omni = cleanOmni;
  }
  return status;
}

function sanitizeRelayLink(raw, extraPaths = []) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const synergySrc = src.synergy && typeof src.synergy === 'object' ? src.synergy : {};
  const localSkillsCount = Math.max(0, Number(synergySrc.localSkillsCount) || 105);
  const isOfficial = Boolean(src.isOfficial);
  const linked = Boolean(src.linked);
  const tokenSavedPct = Number.isFinite(Number(synergySrc.tokenSavedPct))
    ? Number(synergySrc.tokenSavedPct)
    : (isOfficial && linked ? 85.8 : 0);
  const lines = Array.isArray(src.flagshipLines)
    ? src.flagshipLines.slice(0, 8).map((line) => ({
        id: scrubText(line?.id || '', extraPaths),
        label: scrubText(line?.label || '', extraPaths),
        shortLabel: scrubText(line?.shortLabel || '', extraPaths),
        tone: scrubText(line?.tone || 'violet', extraPaths),
        count: Math.max(0, Number(line?.count) || 0),
        available: Boolean(line?.available),
        defaultModel: scrubText(line?.defaultModel || '', extraPaths),
        active: Boolean(line?.active),
      }))
    : [];
  return {
    ok: true,
    linked,
    isOfficial,
    tier: scrubText(src.tier || (isOfficial ? 'official' : 'unconfigured'), extraPaths),
    brand: scrubText(src.brand || (isOfficial ? 'ColdCoffee Relay' : 'Standby'), extraPaths),
    host: scrubText(src.host || '', extraPaths),
    officialDomain: scrubText(src.officialDomain || 'coldcoffeeai.com', extraPaths),
    badge: scrubText(src.badge || 'STANDBY', extraPaths),
    rttMs: src.rttMs !== null && src.rttMs !== undefined && Number.isFinite(Number(src.rttMs))
      ? Math.max(0, Number(src.rttMs))
      : null,
    modelCount: Math.max(0, Number(src.modelCount) || 0),
    activeModel: scrubText(src.activeModel || '', extraPaths),
    activeLineId: scrubText(src.activeLineId || '', extraPaths),
    activeLineLabel: scrubText(src.activeLineLabel || '', extraPaths),
    flagshipLines: lines,
    synergy: {
      cloudWorkflowSynced: Boolean(synergySrc.cloudWorkflowSynced ?? (isOfficial && linked)),
      localSkillsCount,
      tokenSavedPct,
      cacheOptimized: Boolean(synergySrc.cacheOptimized ?? (isOfficial && linked)),
      antiRefusalDirect: Boolean(synergySrc.antiRefusalDirect ?? (isOfficial && linked)),
    },
  };
}

function buildOtlpPayloadFromWaterfall(waterfall, { kernelVersion = '6.1.0', limit = 64, extraPaths = [] } = {}) {
  const safeLimit = clampInt(limit, 1, 200, 64);
  const rows = Array.isArray(waterfall) ? waterfall.slice(-safeLimit) : [];
  const inferProvider = (protocol, model) => {
    const p = String(protocol || '').toLowerCase();
    const m = String(model || '').toLowerCase();
    if (p.includes('anthropic') || m.includes('claude')) return 'anthropic';
    if (p.includes('gemini') || m.includes('gemini')) return 'google_gemini';
    if (m.includes('deepseek')) return 'deepseek';
    return 'openai';
  };
  const spans = rows.map((w, idx) => {
    const seed = `${w.id || idx}:${w.ts || ''}:${w.routeId || ''}:${w.model || ''}`;
    const hash = crypto.createHash('sha256').update(seed).digest('hex');
    const traceId = /^[0-9a-f]{32}$/.test(String(w.traceId || '')) ? String(w.traceId) : hash.slice(0, 32);
    const spanId = hash.slice(32, 48);
    const endMs = Number.isFinite(Date.parse(w.ts)) ? Date.parse(w.ts) : Date.now();
    const totalMs = Math.max(0, Math.round(Number(w.totalMs) || 0));
    const startMs = Math.max(0, endMs - totalMs);
    const model = scrubText(w.model || 'unknown', extraPaths);
    const provider = inferProvider(w.protocol, model);
    const flags = w.flags && typeof w.flags === 'object' ? w.flags : {};
    const status = Number.isFinite(Number(w.status)) ? Math.round(Number(w.status)) : 200;
    const attributes = [
      { key: 'gen_ai.operation.name', value: { stringValue: 'chat' } },
      { key: 'gen_ai.provider.name', value: { stringValue: provider } },
      { key: 'gen_ai.request.model', value: { stringValue: model } },
      { key: 'gen_ai.response.model', value: { stringValue: model } },
      { key: 'http.response.status_code', value: { intValue: String(status) } },
      { key: 'coldcoffee.route_id', value: { stringValue: scrubText(w.routeId || 'primary', extraPaths) } },
      { key: 'coldcoffee.protocol', value: { stringValue: scrubText(w.protocol || 'openai-chat', extraPaths) } },
      { key: 'coldcoffee.ttft_ms', value: { doubleValue: round1(w.ttftMs || 0) } },
      { key: 'coldcoffee.total_ms', value: { doubleValue: round1(w.totalMs || 0) } },
      { key: 'coldcoffee.thinking_ms', value: { doubleValue: round1(w.thinkingMs || 0) } },
      { key: 'coldcoffee.self_heal.healed', value: { boolValue: Boolean(flags.healed) } },
      { key: 'coldcoffee.loop_broken', value: { boolValue: Boolean(flags.loopBroken) } },
      { key: 'coldcoffee.schema_healed', value: { boolValue: Boolean(flags.schemaHealed) } },
      { key: 'coldcoffee.escalated', value: { boolValue: Boolean(flags.escalated) } },
      { key: 'coldcoffee.tools_minified', value: { boolValue: Boolean(flags.toolsMinified) } },
      { key: 'coldcoffee.thinking_runaway', value: { boolValue: Boolean(flags.thinkingRunaway) } },
      { key: 'coldcoffee.chaos_drill', value: { boolValue: Boolean(flags.chaosDrill) } },
      { key: 'coldcoffee.plugin_short_circuit', value: { boolValue: Boolean(flags.pluginShortCircuit) } },
      { key: 'coldcoffee.realtime_session', value: { boolValue: Boolean(flags.realtimeSession) } },
      { key: 'coldcoffee.local_fallback', value: { boolValue: Boolean(flags.localFallback) } },
      { key: 'coldcoffee.cache.status', value: { stringValue: flags.memoHit ? 'HIT' : (flags.coalesced ? 'COALESCED' : (flags.cacheHit ? 'PREFIX_HIT' : 'MISS')) } },
    ];
    if (Number(w.thinkingTokensEst) > 0) {
      attributes.push({ key: 'gen_ai.usage.reasoning_tokens', value: { intValue: String(Math.round(Number(w.thinkingTokensEst))) } });
    }
    return {
      traceId,
      spanId,
      name: `chat ${model}`,
      kind: 3,
      startTimeUnixNano: (BigInt(startMs) * 1000000n).toString(),
      endTimeUnixNano: (BigInt(endMs) * 1000000n).toString(),
      attributes,
      status: { code: status >= 400 ? 2 : 1 },
    };
  });
  const version = scrubText(String(kernelVersion || '6.1.0'), extraPaths);
  const rawPayload = {
    resourceSpans: [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: 'coldcoffee-kernel' } },
            { key: 'service.version', value: { stringValue: version } },
          ],
        },
        scopeSpans: [
          {
            scope: { name: 'coldcoffee-kernel', version },
            spans,
          },
        ],
      },
    ],
  };
  const scrubbed = scrubValue(rawPayload, extraPaths);
  return JSON.parse(JSON.stringify(scrubbed, (k, v) => (
    k && SENSITIVE_KEY_RE.test(k) ? '[redacted]' : (typeof v === 'string' ? scrubText(v, extraPaths) : v)
  )));
}

function readOtlpFromKernel(kernel, limit = 64) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.exportOtlpTraces === 'function') return kernel.exportOtlpTraces({ limit });
    if (typeof kernel.getOtlpTraces === 'function') return kernel.getOtlpTraces({ limit });
    if (typeof kernel.exportOtlp === 'function') return kernel.exportOtlp({ limit });
    if (typeof kernel.otlpExporter?.exportPayload === 'function') return kernel.otlpExporter.exportPayload({ limit });
    if (typeof kernel.otlpExporter?.buildPayload === 'function') return kernel.otlpExporter.buildPayload({ limit });
    if (typeof kernel.otlpExporter?.buildOtlpPayload === 'function') return kernel.otlpExporter.buildOtlpPayload({ limit });
  } catch {
    return null;
  }
  return null;
}

function readChaosFromKernel(kernel) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.getChaos === 'function') return kernel.getChaos();
    if (typeof kernel.router?.getChaos === 'function') return kernel.router.getChaos();
  } catch {
    return null;
  }
  return null;
}

async function runChaosOnKernel(kernel, payload) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.runChaos === 'function') return await kernel.runChaos(payload);
    if (typeof kernel.router?.runChaos === 'function') return await kernel.router.runChaos(payload);
  } catch {
    return null;
  }
  return null;
}

function readPluginsFromKernel(kernel) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.getPlugins === 'function') return kernel.getPlugins();
    if (typeof kernel.router?.getPlugins === 'function') return kernel.router.getPlugins();
  } catch {
    return null;
  }
  return null;
}

function applyPluginToKernel(kernel, patch) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.setPlugin === 'function') return kernel.setPlugin(patch);
    if (typeof kernel.router?.setPlugin === 'function') return kernel.router.setPlugin(patch);
  } catch {
    return null;
  }
  return null;
}

function readLocalEnginesFromKernel(kernel) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.getLocalEngines === 'function') return kernel.getLocalEngines();
    if (typeof kernel.router?.getLocalEngines === 'function') return kernel.router.getLocalEngines();
  } catch {
    return null;
  }
  return null;
}

async function probeLocalEnginesOnKernel(kernel, options) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.probeLocalEngines === 'function') return await kernel.probeLocalEngines(options);
    if (typeof kernel.router?.probeLocalEngines === 'function') return await kernel.router.probeLocalEngines(options);
  } catch {
    return null;
  }
  return null;
}

function readBudgetFromKernel(kernel) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.getBudget === 'function') return kernel.getBudget();
    if (typeof kernel.router?.getBudget === 'function') return kernel.router.getBudget();
  } catch {
    return null;
  }
  return null;
}

function applyBudgetToKernel(kernel, patch) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.setBudget === 'function') return kernel.setBudget(patch);
    if (typeof kernel.router?.setBudget === 'function') return kernel.router.setBudget(patch);
  } catch {
    return null;
  }
  return null;
}

function readSelfHealFromKernel(kernel) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.getSelfHealConfig === 'function') return kernel.getSelfHealConfig();
    if (typeof kernel.getSelfHeal === 'function') return kernel.getSelfHeal();
    if (typeof kernel.router?.getSelfHealConfig === 'function') return kernel.router.getSelfHealConfig();
    if (kernel.selfHeal && typeof kernel.selfHeal === 'object') return kernel.selfHeal;
    if (kernel.router?.selfHeal && typeof kernel.router.selfHeal === 'object') return kernel.router.selfHeal;
  } catch {
    return null;
  }
  return null;
}

function applySelfHealToKernel(kernel, config) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.setSelfHealConfig === 'function') return kernel.setSelfHealConfig(config);
    if (typeof kernel.configureSelfHeal === 'function') return kernel.configureSelfHeal(config);
    if (typeof kernel.setSelfHeal === 'function') return kernel.setSelfHeal(config);
    if (typeof kernel.updateSelfHeal === 'function') return kernel.updateSelfHeal(config);
    if (typeof kernel.router?.setSelfHealConfig === 'function') return kernel.router.setSelfHealConfig(config);
    if (typeof kernel.router?.configureSelfHeal === 'function') return kernel.router.configureSelfHeal(config);
    if (typeof kernel.router?.setSelfHeal === 'function') return kernel.router.setSelfHeal(config);
  } catch {
    return null;
  }
  return null;
}

function resolveKernelBundle(kernel, here = __dirname, extraPaths = []) {
  if (typeof kernel === 'function') {
    try {
      const raw = kernel();
      return {
        kernel: sanitizeKernelStatus(raw, true, extraPaths),
        relayLink: sanitizeRelayLink(raw?.relayLink, extraPaths),
        events: Array.isArray(raw?.events) ? raw.events.slice(-MAX_RECENT_EVENTS).map(e => scrubValue(e, extraPaths)) : [],
      };
    } catch {
      return { kernel: sanitizeKernelStatus(null, false, extraPaths), relayLink: sanitizeRelayLink(null, extraPaths), events: [] };
    }
  }
  if (kernel && (typeof kernel.snapshot === 'function' || typeof kernel.status === 'function')) {
    try {
      const snap = typeof kernel.snapshot === 'function' ? kernel.snapshot() : null;
      const st = typeof kernel.status === 'function' ? kernel.status() : null;
      const merged = {
        ...(st && typeof st === 'object' ? st : {}),
        ...(snap && typeof snap === 'object' ? snap : {}),
      };
      const liveSelfHeal = readSelfHealFromKernel(kernel) || merged.selfHeal;
      if (liveSelfHeal) merged.selfHeal = liveSelfHeal;
      const rawRelay = merged.relayLink || (typeof kernel.relayStatus === 'function' ? kernel.relayStatus() : null);
      return {
        kernel: sanitizeKernelStatus(merged, true, extraPaths),
        relayLink: sanitizeRelayLink(rawRelay, extraPaths),
        events: Array.isArray(merged.events) ? merged.events.slice(-MAX_RECENT_EVENTS).map(e => scrubValue(e, extraPaths)) : [],
      };
    } catch {
      return { kernel: sanitizeKernelStatus(null, false, extraPaths), relayLink: sanitizeRelayLink(null, extraPaths), events: [] };
    }
  }
  if (kernel && typeof kernel === 'object') {
    return {
      kernel: sanitizeKernelStatus(kernel, true, extraPaths),
      relayLink: sanitizeRelayLink(kernel.relayLink, extraPaths),
      events: Array.isArray(kernel.events) ? kernel.events.slice(-MAX_RECENT_EVENTS).map(e => scrubValue(e, extraPaths)) : [],
    };
  }
  const siblingKernel = path.join(path.resolve(here), '..', 'coldcoffee-kernel', 'index.js');
  return {
    kernel: sanitizeKernelStatus(null, fs.existsSync(siblingKernel), extraPaths),
    relayLink: sanitizeRelayLink(null, extraPaths),
    events: [],
  };
}

function loopbackHttpJson(kernelUrl, pathname, { method = 'GET', body = null, timeoutMs = 400 } = {}) {
  return new Promise((resolve) => {
    if (!isLoopbackUrl(kernelUrl)) { resolve(null); return; }
    let endpoint;
    try {
      endpoint = new URL(pathname, kernelUrl.trim());
    } catch {
      resolve(null);
      return;
    }
    const payload = body !== null && body !== undefined ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const headers = payload
      ? { 'Content-Type': 'application/json', 'Content-Length': String(payload.length) }
      : {};
    const req = http.request(endpoint, { method, headers, timeout: timeoutMs }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        resolve(null);
        return;
      }
      const chunks = [];
      let total = 0;
      res.on('data', (chunk) => {
        total += chunk.length;
        if (total <= 131072) chunks.push(chunk);
      });
      res.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          resolve(null);
        }
      });
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
    if (payload) req.write(payload);
    req.end();
  });
}

async function probeLoopbackKernel(kernelUrl, timeoutMs = 350, extraPaths = []) {
  if (!isLoopbackUrl(kernelUrl)) return null;
  const parsed =
    (await loopbackHttpJson(kernelUrl, '/v1/kernel/telemetry', { timeoutMs })) ||
    (await loopbackHttpJson(kernelUrl, '/kernel/status', { timeoutMs }));
  if (!parsed || typeof parsed !== 'object') return null;
  return {
    kernel: sanitizeKernelStatus(parsed, true, extraPaths),
    relayLink: sanitizeRelayLink(parsed?.relayLink, extraPaths),
    events: Array.isArray(parsed?.events) ? parsed.events.slice(-MAX_RECENT_EVENTS).map(e => scrubValue(e, extraPaths)) : [],
  };
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', reject);
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) { resolve({}); return; }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON object body required');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });
  });
}

function collectStatus({ workbuddyHome, here = __dirname, kernel } = {}) {
  const home = path.resolve(workbuddyHome || process.env.WORKBUDDY_HOME || path.join(here, '..', '..'));
  const extraPaths = [home, path.resolve(here)];
  const skills = listFiles(path.join(home, 'skills'), e => e.isDirectory() && !e.isSymbolicLink() && fs.existsSync(path.join(home, 'skills', e.name, 'SKILL.md')));
  const agents = listFiles(path.join(home, 'agents'), e => e.isFile() && /^coldcoffee-[a-z0-9-]+\.md$/i.test(e.name));
  const commands = listFiles(path.join(home, 'commands', 'coldcoffee'), e => e.isFile() && /\.md$/i.test(e.name));
  const mcp = readJsonSafe(path.join(home, 'mcp.json'));
  const servers = Object.keys(mcp?.mcpServers || {});
  const welcomePath = path.join(here, 'welcome.md');
  const welcome = fs.existsSync(welcomePath) ? fs.readFileSync(welcomePath, 'utf8') : '';
  const kernelBundle = resolveKernelBundle(kernel, here, extraPaths);
  return {
    ok: true,
    version: '2.1.0',
    mode: 'local-server',
    skillsTotal: skills.length,
    workflowSkills: skills.filter(s => s.startsWith('coldcoffee-wf-')),
    agents,
    commands: commands.map(name => `/coldcoffee:${name.replace(/\.md$/i, '')}`),
    mcp: {
      rea: servers.includes('coldcoffee-rea'),
      ida: servers.includes('ida-pro-mcp'),
      servers,
    },
    kernel: kernelBundle.kernel,
    selfHeal: kernelBundle.kernel.selfHeal,
    telemetry: {
      metrics: kernelBundle.kernel.metrics,
      throughputHistory: kernelBundle.kernel.throughputHistory,
      circuits: kernelBundle.kernel.circuits,
      selfHeal: kernelBundle.kernel.selfHeal,
      events: kernelBundle.events,
    },
    relayLink: kernelBundle.relayLink,
    welcome,
  };
}

function createCockpitServer({ workbuddyHome, here = __dirname, kernel, kernelUrl, heartbeatMs = 15000 } = {}) {
  const rootDir = path.resolve(here);
  const home = path.resolve(workbuddyHome || process.env.WORKBUDDY_HOME || path.join(rootDir, '..', '..'));
  const extraPaths = [home, rootDir];
  const probeUrl = kernelUrl || process.env.COLDCOFFEE_KERNEL_URL || '';
  const sseClients = new Set();
  const demoTimers = new Set();

  let localSelfHeal = sanitizeSelfHealConfig(readSelfHealFromKernel(kernel));
  let localPlugins = createDefaultLocalPlugins(extraPaths);
  let localEnginesState = createDefaultLocalEnginesState(localSelfHeal.localHybrid, extraPaths);
  let demoSeq = 0;
  let demoOverlay = {
    active: false,
    refusalsDetected: 0,
    selfHealsAttempted: 0,
    selfHealsSucceeded: 0,
    protocolFallbacks: 0,
    reasoningStarvationsHealed: 0,
    contextCompactions: 0,
    modelNormalizations: 0,
    hedgesWon: 0,
    hedgesCancelled: 0,
    toolJsonRepaired: 0,
    loopsDetected: 0,
    loopsBroken: 0,
    streamContinuations: 0,
    continuationOverlapTrimmedChars: 0,
    headroomLowEvents: 0,
    schemaValidationsFailed: 0,
    schemaHealsLocal: 0,
    schemaHealsRetry: 0,
    escalationsTriggered: 0,
    escalationsSucceeded: 0,
    escalationRate: null,
    memoHits: 0,
    memoMisses: 0,
    coalescedRequests: 0,
    memoEntries: 0,
    memoBytes: 0,
    multimodalRepairs: 0,
    sloTuner: null,
    otlpSpansQueued: 0,
    otlpSpansExported: 0,
    otlpExportFailures: 0,
    toolSchemasMinified: 0,
    toolSchemaBytesSaved: 0,
    toolSchemaTokensSavedEst: 0,
    thinkingRunawaysStopped: 0,
    totalThinkingTokens: 0,
    activeThinkingSessions: 0,
    budget: null,
    egressSecretsDetected: 0,
    egressSecretsRedacted: 0,
    egressRequestsBlocked: 0,
    chaos: null,
    plugins: null,
    realtime: null,
    localEngines: null,
    ttftSamples: [],
    currentTps: 0,
    peakTps: 0,
    cacheHitRate: null,
    throughputHistory: [],
    routeOutcomes: {
      'coldcoffee-primary': ['ok', 'ok', 'ok'],
      'coldcoffee-backup': ['ok', 'ok'],
    },
    routeHeadroom: {
      'coldcoffee-primary': { ratio: 0.78, pct: 78, remainingRequests: 39, limitRequests: 50, remainingTokens: 78000, limitTokens: 100000, resetInMs: 42000, status: 'ok' },
      'coldcoffee-backup': { ratio: 0.92, pct: 92, remainingRequests: 46, limitRequests: 50, remainingTokens: 92000, limitTokens: 100000, resetInMs: 51000, status: 'ok' },
    },
    waterfall: [],
    events: [],
  };
  const recentLiveEvents = [];
  let upstreamSseReq = null;
  let upstreamSseConnected = false;

  function resetDemoOverlay() {
    for (const timer of demoTimers) clearTimeout(timer);
    demoTimers.clear();
    demoOverlay = {
      active: false,
      refusalsDetected: 0,
      selfHealsAttempted: 0,
      selfHealsSucceeded: 0,
      protocolFallbacks: 0,
      reasoningStarvationsHealed: 0,
      contextCompactions: 0,
      modelNormalizations: 0,
      hedgesWon: 0,
      hedgesCancelled: 0,
      toolJsonRepaired: 0,
      loopsDetected: 0,
      loopsBroken: 0,
      streamContinuations: 0,
      continuationOverlapTrimmedChars: 0,
      headroomLowEvents: 0,
      schemaValidationsFailed: 0,
      schemaHealsLocal: 0,
      schemaHealsRetry: 0,
      escalationsTriggered: 0,
      escalationsSucceeded: 0,
      escalationRate: null,
      memoHits: 0,
      memoMisses: 0,
      coalescedRequests: 0,
      memoEntries: 0,
      memoBytes: 0,
      multimodalRepairs: 0,
      sloTuner: null,
      otlpSpansQueued: 0,
      otlpSpansExported: 0,
      otlpExportFailures: 0,
      toolSchemasMinified: 0,
      toolSchemaBytesSaved: 0,
      toolSchemaTokensSavedEst: 0,
      thinkingRunawaysStopped: 0,
      totalThinkingTokens: 0,
      activeThinkingSessions: 0,
      budget: null,
      egressSecretsDetected: 0,
      egressSecretsRedacted: 0,
      egressRequestsBlocked: 0,
      chaos: null,
      plugins: null,
      realtime: null,
      localEngines: null,
      ttftSamples: [],
      currentTps: 0,
      peakTps: 0,
      cacheHitRate: null,
      throughputHistory: [],
      routeOutcomes: {
        'coldcoffee-primary': ['ok', 'ok', 'ok'],
        'coldcoffee-backup': ['ok', 'ok'],
      },
      routeHeadroom: {
        'coldcoffee-primary': { ratio: 0.78, pct: 78, remainingRequests: 39, limitRequests: 50, remainingTokens: 78000, limitTokens: 100000, resetInMs: 42000, status: 'ok' },
        'coldcoffee-backup': { ratio: 0.92, pct: 92, remainingRequests: 46, limitRequests: 50, remainingTokens: 92000, limitTokens: 100000, resetInMs: 51000, status: 'ok' },
      },
      waterfall: [],
      events: [],
    };
  }

  function recordEvent(bucket, entry) {
    bucket.push(entry);
    if (bucket.length > MAX_RECENT_EVENTS) bucket.shift();
  }

  function broadcastSse(eventName, payload) {
    if (sseClients.size === 0) return;
    const clean = scrubValue(payload, extraPaths);
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(clean)}\n\n`;
    for (const client of sseClients) {
      if (client.writableEnded || client.destroyed) {
        sseClients.delete(client);
        continue;
      }
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  function forwardEventToClients(rawEvent) {
    const clean = scrubValue(rawEvent, extraPaths);
    if (!clean || typeof clean !== 'object') return;
    recordEvent(recentLiveEvents, clean);
    broadcastSse('kernel:event', clean);
    const evType = typeof clean.type === 'string' ? clean.type : '';
    if (V52_NAMED_EVENTS.has(evType)) {
      broadcastSse(evType, clean);
    }
  }

  let unsubscribeKernel = null;
  if (kernel && typeof kernel.onEvent === 'function') {
    try {
      unsubscribeKernel = kernel.onEvent((event) => {
        forwardEventToClients(event);
      });
    } catch {
      unsubscribeKernel = null;
    }
  }

  function stopUpstreamSseBridge() {
    upstreamSseConnected = false;
    if (upstreamSseReq) {
      try { upstreamSseReq.destroy(); } catch {}
      upstreamSseReq = null;
    }
  }

  function ensureUpstreamSseBridge() {
    if (kernel || !isLoopbackUrl(probeUrl) || upstreamSseReq || sseClients.size === 0) return;
    let endpoint;
    try {
      endpoint = new URL('/kernel/telemetry', probeUrl.trim());
    } catch {
      return;
    }
    const req = http.get(endpoint, { headers: { Accept: 'text/event-stream' } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        stopUpstreamSseBridge();
        return;
      }
      upstreamSseConnected = true;
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let splitIdx;
        while ((splitIdx = buf.indexOf('\n\n')) !== -1) {
          const block = buf.slice(0, splitIdx);
          buf = buf.slice(splitIdx + 2);
          let evName = 'message';
          const dataLines = [];
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (!dataLines.length) continue;
          try {
            const parsed = JSON.parse(dataLines.join('\n'));
            if (evName === 'snapshot') {
              broadcastSse('snapshot', buildTelemetryFromBundle({
                kernel: sanitizeKernelStatus(parsed, true, extraPaths),
                relayLink: sanitizeRelayLink(parsed?.relayLink, extraPaths),
                events: Array.isArray(parsed?.events) ? parsed.events : [],
              }));
            } else {
              forwardEventToClients(parsed);
            }
          } catch {}
        }
      });
      res.on('end', stopUpstreamSseBridge);
      res.on('error', stopUpstreamSseBridge);
    });
    req.on('error', stopUpstreamSseBridge);
    upstreamSseReq = req;
  }

  const heartbeatTimer = setInterval(() => {
    for (const client of sseClients) {
      if (client.writableEnded || client.destroyed) {
        sseClients.delete(client);
        continue;
      }
      try {
        client.write(': ping\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, Math.max(1000, Number(heartbeatMs) || 15000));
  if (typeof heartbeatTimer.unref === 'function') heartbeatTimer.unref();

  function computePercentile(values, pct) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * (pct / 100)) - 1));
    return round1(sorted[idx]);
  }

  function mergeDemoIntoMetrics(baseMetrics) {
    if (!demoOverlay.active) {
      const next = { ...baseMetrics };
      if (!next.plugins || next.plugins.total === 0) {
        next.plugins = sanitizePluginsMetrics(localPlugins, extraPaths);
      }
      if (!next.localEngines || next.localEngines.engines.length === 0) {
        next.localEngines = sanitizeLocalEnginesMetrics(localEnginesState, localSelfHeal.localHybrid, extraPaths);
      }
      return next;
    }
    const hasLiveTraffic = baseMetrics.totalRequests > 0;
    const refusalsDetected = baseMetrics.refusalsDetected + demoOverlay.refusalsDetected;
    const selfHealsAttempted = baseMetrics.selfHealsAttempted + demoOverlay.selfHealsAttempted;
    const selfHealsSucceeded = baseMetrics.selfHealsSucceeded + demoOverlay.selfHealsSucceeded;
    const protocolFallbacks = baseMetrics.protocolFallbacks + demoOverlay.protocolFallbacks;
    const reasoningStarvationsHealed = baseMetrics.reasoningStarvationsHealed + demoOverlay.reasoningStarvationsHealed;
    const contextCompactions = baseMetrics.contextCompactions + demoOverlay.contextCompactions;
    const modelNormalizations = baseMetrics.modelNormalizations + demoOverlay.modelNormalizations;
    const hedgesWon = baseMetrics.hedgesWon + demoOverlay.hedgesWon;
    const hedgesCancelled = baseMetrics.hedgesCancelled + demoOverlay.hedgesCancelled;
    const toolJsonRepaired = baseMetrics.toolJsonRepaired + demoOverlay.toolJsonRepaired;
    const loopsDetected = baseMetrics.loopsDetected + demoOverlay.loopsDetected;
    const loopsBroken = baseMetrics.loopsBroken + demoOverlay.loopsBroken;
    const streamContinuations = baseMetrics.streamContinuations + demoOverlay.streamContinuations;
    const continuationOverlapTrimmedChars = baseMetrics.continuationOverlapTrimmedChars + demoOverlay.continuationOverlapTrimmedChars;
    const headroomLowEvents = baseMetrics.headroomLowEvents + demoOverlay.headroomLowEvents;
    const schemaValidationsFailed = baseMetrics.schemaValidationsFailed + demoOverlay.schemaValidationsFailed;
    const schemaHealsLocal = baseMetrics.schemaHealsLocal + demoOverlay.schemaHealsLocal;
    const schemaHealsRetry = baseMetrics.schemaHealsRetry + demoOverlay.schemaHealsRetry;
    const escalationsTriggered = baseMetrics.escalationsTriggered + demoOverlay.escalationsTriggered;
    const escalationsSucceeded = baseMetrics.escalationsSucceeded + demoOverlay.escalationsSucceeded;
    const escalationRate = hasLiveTraffic && baseMetrics.escalationRate > 0
      ? baseMetrics.escalationRate
      : (demoOverlay.escalationRate !== null ? demoOverlay.escalationRate : baseMetrics.escalationRate);
    const memoHits = baseMetrics.memoHits + demoOverlay.memoHits;
    const memoMisses = baseMetrics.memoMisses + demoOverlay.memoMisses;
    const coalescedRequests = baseMetrics.coalescedRequests + demoOverlay.coalescedRequests;
    const memoEntries = Math.max(baseMetrics.memoEntries, demoOverlay.memoEntries);
    const memoBytes = Math.max(baseMetrics.memoBytes, demoOverlay.memoBytes);
    const multimodalRepairs = baseMetrics.multimodalRepairs + demoOverlay.multimodalRepairs;
    const sloTuner = hasLiveTraffic && baseMetrics.sloTuner?.enabled
      ? baseMetrics.sloTuner
      : (demoOverlay.sloTuner ? sanitizeSloTunerMetrics(demoOverlay.sloTuner) : baseMetrics.sloTuner);
    const otlpSpansQueued = baseMetrics.otlpSpansQueued + demoOverlay.otlpSpansQueued;
    const otlpSpansExported = baseMetrics.otlpSpansExported + demoOverlay.otlpSpansExported;
    const otlpExportFailures = baseMetrics.otlpExportFailures + demoOverlay.otlpExportFailures;
    const toolSchemasMinified = baseMetrics.toolSchemasMinified + demoOverlay.toolSchemasMinified;
    const toolSchemaBytesSaved = baseMetrics.toolSchemaBytesSaved + demoOverlay.toolSchemaBytesSaved;
    const toolSchemaTokensSavedEst = baseMetrics.toolSchemaTokensSavedEst + demoOverlay.toolSchemaTokensSavedEst;
    const thinkingRunawaysStopped = baseMetrics.thinkingRunawaysStopped + demoOverlay.thinkingRunawaysStopped;
    const totalThinkingTokens = baseMetrics.totalThinkingTokens + demoOverlay.totalThinkingTokens;
    const activeThinkingSessions = Math.max(baseMetrics.activeThinkingSessions, demoOverlay.activeThinkingSessions);
    const hasLiveBudget = hasLiveTraffic && baseMetrics.budget?.enabled && (baseMetrics.budget.estimatedUsd > 0 || baseMetrics.budget.totalTokens > 0);
    const budget = hasLiveBudget
      ? baseMetrics.budget
      : (demoOverlay.budget ? sanitizeBudgetMetrics(demoOverlay.budget, localSelfHeal.budgetGuard) : sanitizeBudgetMetrics(baseMetrics.budget, localSelfHeal.budgetGuard));
    const egressSecretsDetected = baseMetrics.egressSecretsDetected + demoOverlay.egressSecretsDetected;
    const egressSecretsRedacted = baseMetrics.egressSecretsRedacted + demoOverlay.egressSecretsRedacted;
    const egressRequestsBlocked = baseMetrics.egressRequestsBlocked + demoOverlay.egressRequestsBlocked;
    const hasLiveChaos = hasLiveTraffic && baseMetrics.chaos?.faultsInjected > 0;
    const chaos = hasLiveChaos
      ? baseMetrics.chaos
      : (demoOverlay.chaos ? sanitizeChaosMetrics(demoOverlay.chaos, localSelfHeal.chaosEngine, extraPaths) : sanitizeChaosMetrics(baseMetrics.chaos, localSelfHeal.chaosEngine, extraPaths));
    const hasLivePlugins = hasLiveTraffic && baseMetrics.plugins?.hookInvocations > 0;
    const basePluginMetrics = baseMetrics.plugins && baseMetrics.plugins.total > 0
      ? baseMetrics.plugins
      : sanitizePluginsMetrics(localPlugins, extraPaths);
    const plugins = hasLivePlugins
      ? baseMetrics.plugins
      : (demoOverlay.plugins ? sanitizePluginsMetrics(demoOverlay.plugins, extraPaths) : basePluginMetrics);
    const hasLiveRealtime = hasLiveTraffic && (baseMetrics.realtime?.totalSessions > 0 || baseMetrics.realtime?.cswshBlocked > 0);
    const realtime = hasLiveRealtime
      ? baseMetrics.realtime
      : (demoOverlay.realtime ? sanitizeRealtimeMetrics(demoOverlay.realtime) : sanitizeRealtimeMetrics(baseMetrics.realtime));
    const hasLiveLocalEngines = Boolean(baseMetrics.localEngines && (baseMetrics.localEngines.onlineCount > 0 || baseMetrics.localEngines.hybridFallbacks > 0));
    const baseLocalEngines = baseMetrics.localEngines && baseMetrics.localEngines.engines.length > 0
      ? baseMetrics.localEngines
      : sanitizeLocalEnginesMetrics(localEnginesState, localSelfHeal.localHybrid, extraPaths);
    const localEngines = hasLiveLocalEngines
      ? baseMetrics.localEngines
      : (demoOverlay.localEngines ? sanitizeLocalEnginesMetrics(demoOverlay.localEngines, localSelfHeal.localHybrid, extraPaths) : baseLocalEngines);
    const selfHealSuccessRate = selfHealsAttempted > 0
      ? round4(Math.min(1, selfHealsSucceeded / selfHealsAttempted))
      : baseMetrics.selfHealSuccessRate;
    const selfHealSuccessPct = selfHealSuccessRate !== null ? round1(selfHealSuccessRate * 100) : baseMetrics.selfHealSuccessPct;
    const demoAvgTtft = demoOverlay.ttftSamples.length
      ? round1(demoOverlay.ttftSamples.reduce((a, b) => a + b, 0) / demoOverlay.ttftSamples.length)
      : null;
    const demoP50Ttft = computePercentile(demoOverlay.ttftSamples, 50);
    const demoP95Ttft = computePercentile(demoOverlay.ttftSamples, 95);
    const demoP99Ttft = computePercentile(demoOverlay.ttftSamples, 99);
    const mergedHistory = hasLiveTraffic && baseMetrics.throughputHistory.length > 0
      ? baseMetrics.throughputHistory
      : sanitizeThroughputHistory([...baseMetrics.throughputHistory, ...demoOverlay.throughputHistory], extraPaths);
    const demoCacheRate = demoOverlay.cacheHitRate !== null
      ? (demoOverlay.cacheHitRate > 1 ? round4(demoOverlay.cacheHitRate / 100) : round4(demoOverlay.cacheHitRate))
      : null;
    const demoCachePct = demoCacheRate !== null ? round1(demoCacheRate * 100) : null;
    const demoCacheByProvider = sanitizeCacheByProvider({
      openai: { requests: 4, promptTokens: 42000, cachedTokens: 36960, cacheWriteTokens: 0, estimatedTokensSaved: 18480 },
      anthropic: { requests: 3, promptTokens: 31000, cachedTokens: 27280, cacheWriteTokens: 3720, estimatedTokensSaved: 24552 },
      gemini: { requests: 2, promptTokens: 18000, cachedTokens: 15120, cacheWriteTokens: 0, estimatedTokensSaved: 11340 },
      deepseek: { requests: 2, promptTokens: 16000, cachedTokens: 14080, cacheWriteTokens: 0, estimatedTokensSaved: 12672 },
    });
    const hasLivePromptTokens = baseMetrics.totalPromptTokens > 0;
    const totalPromptTokens = hasLivePromptTokens ? baseMetrics.totalPromptTokens : 107000;
    const totalCachedTokens = hasLivePromptTokens ? baseMetrics.totalCachedTokens : 93440;
    const totalCacheWriteTokens = hasLivePromptTokens ? baseMetrics.totalCacheWriteTokens : 3720;
    const estimatedTokensSaved = hasLivePromptTokens ? baseMetrics.estimatedTokensSaved : 67044;
    const cacheByProvider = hasLivePromptTokens ? baseMetrics.cacheByProvider : demoCacheByProvider;

    return {
      ...baseMetrics,
      totalPromptTokens,
      totalCachedTokens,
      totalCacheWriteTokens,
      estimatedTokensSaved,
      cacheByProvider,
      refusalsDetected,
      selfHealsAttempted,
      selfHealsSucceeded,
      selfHealSuccessRate,
      selfHealSuccessPct,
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
      avgTtftMs: hasLiveTraffic && baseMetrics.avgTtftMs !== null ? baseMetrics.avgTtftMs : (demoAvgTtft ?? baseMetrics.avgTtftMs),
      p50TtftMs: hasLiveTraffic && baseMetrics.p50TtftMs !== null ? baseMetrics.p50TtftMs : (demoP50Ttft ?? baseMetrics.p50TtftMs),
      p95TtftMs: hasLiveTraffic && baseMetrics.p95TtftMs !== null ? baseMetrics.p95TtftMs : (demoP95Ttft ?? baseMetrics.p95TtftMs),
      p99TtftMs: hasLiveTraffic && baseMetrics.p99TtftMs !== null ? baseMetrics.p99TtftMs : (demoP99Ttft ?? baseMetrics.p99TtftMs),
      currentTps: hasLiveTraffic && baseMetrics.currentTps > 0 ? baseMetrics.currentTps : (demoOverlay.currentTps || baseMetrics.currentTps),
      peakTps: Math.max(baseMetrics.peakTps, demoOverlay.peakTps),
      cacheHitRate: baseMetrics.cacheHitRate !== null ? baseMetrics.cacheHitRate : demoCacheRate,
      cacheHitPct: baseMetrics.cacheHitPct !== null ? baseMetrics.cacheHitPct : demoCachePct,
      throughputHistory: mergedHistory,
    };
  }

  function mergeDemoIntoCircuits(baseCircuits) {
    if (!demoOverlay.active) return baseCircuits;
    if (Array.isArray(baseCircuits.routes) && baseCircuits.routes.length > 0) {
      const hasLiveHeadroom = baseCircuits.routes.some(r => r?.headroom && r.headroom.status !== 'unknown');
      if (!hasLiveHeadroom && demoOverlay.headroomLowEvents > 0) {
        return {
          ...baseCircuits,
          routes: baseCircuits.routes.map((r, idx) => ({
            ...r,
            headroom: sanitizeHeadroom(idx === 0 ? demoOverlay.routeHeadroom['coldcoffee-primary'] : demoOverlay.routeHeadroom['coldcoffee-backup']),
          })),
        };
      }
      return baseCircuits;
    }
    const primaryTtft = demoOverlay.ttftSamples.length ? round1(demoOverlay.ttftSamples.at(-1)) : 112;
    const primaryOutcomes = demoOverlay.routeOutcomes['coldcoffee-primary'].slice(-MAX_ROUTE_OUTCOMES);
    const backupOutcomes = demoOverlay.routeOutcomes['coldcoffee-backup'].slice(-MAX_ROUTE_OUTCOMES);
    const nowIso = new Date().toISOString();
    const routes = [
      {
        id: 'coldcoffee-primary',
        routeId: 'coldcoffee-primary',
        name: 'ColdCoffee Primary',
        state: 'CLOSED',
        inFlight: 1,
        successCount: primaryOutcomes.filter(o => o !== 'error').length,
        errorCount: primaryOutcomes.filter(o => o === 'error').length,
        failures: 0,
        consecutiveFailures: 0,
        trips: 0,
        cooldownRemainingMs: 0,
        refusalCount: demoOverlay.refusalsDetected,
        selfHealCount: demoOverlay.selfHealsSucceeded + demoOverlay.reasoningStarvationsHealed,
        ttftEwmaMs: primaryTtft,
        ewmaTtftMs: primaryTtft,
        latencyEwmaMs: 286,
        ewmaLatencyMs: 286,
        openUntil: null,
        minTtftMs: 92,
        latencyGradient: demoOverlay.sloTuner?.globalGradient ?? 0.94,
        headroom: sanitizeHeadroom(demoOverlay.routeHeadroom['coldcoffee-primary']),
        recentOutcomes: primaryOutcomes,
        recentOutcomeDetails: primaryOutcomes.map(outcome => ({ outcome, ttftMs: primaryTtft, ts: nowIso })),
      },
      {
        id: 'coldcoffee-backup',
        routeId: 'coldcoffee-backup',
        name: 'ColdCoffee Backup',
        state: 'CLOSED',
        inFlight: 0,
        successCount: backupOutcomes.filter(o => o !== 'error').length,
        errorCount: backupOutcomes.filter(o => o === 'error').length,
        failures: 0,
        consecutiveFailures: 0,
        trips: 0,
        cooldownRemainingMs: 0,
        refusalCount: 0,
        selfHealCount: demoOverlay.protocolFallbacks + demoOverlay.hedgesWon,
        ttftEwmaMs: 98,
        ewmaTtftMs: 98,
        latencyEwmaMs: 244,
        ewmaLatencyMs: 244,
        openUntil: null,
        minTtftMs: 88,
        latencyGradient: 0.97,
        headroom: sanitizeHeadroom(demoOverlay.routeHeadroom['coldcoffee-backup']),
        recentOutcomes: backupOutcomes,
        recentOutcomeDetails: backupOutcomes.map(outcome => ({ outcome, ttftMs: 98, ts: nowIso })),
      },
    ];
    return {
      summary: { total: routes.length, closed: routes.length, halfOpen: 0, open: 0 },
      routes,
    };
  }

  function mergeDemoIntoOmni(baseOmni, mergedMetrics) {
    const base = baseOmni && typeof baseOmni === 'object' ? { ...baseOmni } : {};
    const liveWaterfall = sanitizeWaterfall(base.waterfall, extraPaths);
    const waterfall = liveWaterfall.length > 0
      ? liveWaterfall
      : (demoOverlay.active ? sanitizeWaterfall(demoOverlay.waterfall, extraPaths) : []);
    const baseShield = base.shield && typeof base.shield === 'object' ? { ...base.shield } : {};
    const shield = {
      ...baseShield,
      refusals: Math.max(Number(baseShield.refusals) || 0, mergedMetrics.refusalsDetected),
      selfHealsAttempted: Math.max(Number(baseShield.selfHealsAttempted) || 0, mergedMetrics.selfHealsAttempted),
      selfHealsSucceeded: Math.max(Number(baseShield.selfHealsSucceeded) || 0, mergedMetrics.selfHealsSucceeded),
      protocolFallbacks: Math.max(Number(baseShield.protocolFallbacks) || 0, mergedMetrics.protocolFallbacks),
      reasoningStarvationsHealed: Math.max(Number(baseShield.reasoningStarvationsHealed) || 0, mergedMetrics.reasoningStarvationsHealed),
      contextCompactions: Math.max(Number(baseShield.contextCompactions) || 0, mergedMetrics.contextCompactions),
      modelNormalizations: Math.max(Number(baseShield.modelNormalizations) || 0, mergedMetrics.modelNormalizations),
      hedgesWon: Math.max(Number(baseShield.hedgesWon) || 0, mergedMetrics.hedgesWon),
      hedgesCancelled: Math.max(Number(baseShield.hedgesCancelled) || 0, mergedMetrics.hedgesCancelled),
      toolJsonRepaired: Math.max(Number(baseShield.toolJsonRepaired) || 0, mergedMetrics.toolJsonRepaired),
      estimatedTokensSaved: Math.max(Number(baseShield.estimatedTokensSaved) || 0, mergedMetrics.estimatedTokensSaved),
      loopsDetected: Math.max(Number(baseShield.loopsDetected) || 0, mergedMetrics.loopsDetected),
      loopsBroken: Math.max(Number(baseShield.loopsBroken) || 0, mergedMetrics.loopsBroken),
      streamContinuations: Math.max(Number(baseShield.streamContinuations) || 0, mergedMetrics.streamContinuations),
      headroomLowEvents: Math.max(Number(baseShield.headroomLowEvents) || 0, mergedMetrics.headroomLowEvents),
      schemaValidationsFailed: Math.max(Number(baseShield.schemaValidationsFailed) || 0, mergedMetrics.schemaValidationsFailed),
      schemaHealsLocal: Math.max(Number(baseShield.schemaHealsLocal) || 0, mergedMetrics.schemaHealsLocal),
      schemaHealsRetry: Math.max(Number(baseShield.schemaHealsRetry) || 0, mergedMetrics.schemaHealsRetry),
      escalationsTriggered: Math.max(Number(baseShield.escalationsTriggered) || 0, mergedMetrics.escalationsTriggered),
      escalationsSucceeded: Math.max(Number(baseShield.escalationsSucceeded) || 0, mergedMetrics.escalationsSucceeded),
      escalationRate: Math.max(Number(baseShield.escalationRate) || 0, Number(mergedMetrics.escalationRate) || 0),
      memoHits: Math.max(Number(baseShield.memoHits) || 0, mergedMetrics.memoHits),
      coalescedRequests: Math.max(Number(baseShield.coalescedRequests) || 0, mergedMetrics.coalescedRequests),
      multimodalRepairs: Math.max(Number(baseShield.multimodalRepairs) || 0, mergedMetrics.multimodalRepairs),
      effectiveBufferMs: mergedMetrics.sloTuner?.effectiveBufferMs ?? (Number(baseShield.effectiveBufferMs) || DEFAULT_SELF_HEAL.bufferMaxMs),
      globalGradient: mergedMetrics.sloTuner?.globalGradient ?? (Number.isFinite(Number(baseShield.globalGradient)) ? Number(baseShield.globalGradient) : 1),
      otlpSpansExported: Math.max(Number(baseShield.otlpSpansExported) || 0, mergedMetrics.otlpSpansExported),
      toolSchemasMinified: Math.max(Number(baseShield.toolSchemasMinified) || 0, mergedMetrics.toolSchemasMinified),
      toolSchemaTokensSavedEst: Math.max(Number(baseShield.toolSchemaTokensSavedEst) || 0, mergedMetrics.toolSchemaTokensSavedEst),
      thinkingRunawaysStopped: Math.max(Number(baseShield.thinkingRunawaysStopped) || 0, mergedMetrics.thinkingRunawaysStopped),
      totalThinkingTokens: Math.max(Number(baseShield.totalThinkingTokens) || 0, mergedMetrics.totalThinkingTokens),
      activeThinkingSessions: Math.max(Number(baseShield.activeThinkingSessions) || 0, mergedMetrics.activeThinkingSessions),
      budgetUsd: mergedMetrics.budget?.estimatedUsd ?? (Number(baseShield.budgetUsd) || 0),
      budgetMaxUsd: mergedMetrics.budget?.maxUsd ?? (Number(baseShield.budgetMaxUsd) || DEFAULT_BUDGET_GUARD.maxUsdPerSession),
      budgetRatio: mergedMetrics.budget?.ratio ?? (Number(baseShield.budgetRatio) || 0),
      budgetStatus: mergedMetrics.budget?.status || baseShield.budgetStatus || 'ok',
      egressSecretsDetected: Math.max(Number(baseShield.egressSecretsDetected) || 0, mergedMetrics.egressSecretsDetected),
      egressSecretsRedacted: Math.max(Number(baseShield.egressSecretsRedacted) || 0, mergedMetrics.egressSecretsRedacted),
      egressRequestsBlocked: Math.max(Number(baseShield.egressRequestsBlocked) || 0, mergedMetrics.egressRequestsBlocked),
      chaosGrade: mergedMetrics.chaos?.grade || baseShield.chaosGrade || 'STANDBY',
      chaosRecoveryPct: mergedMetrics.chaos?.recoveryRatePct ?? (baseShield.chaosRecoveryPct ?? null),
      chaosFaultsInjected: Math.max(Number(baseShield.chaosFaultsInjected) || 0, mergedMetrics.chaos?.faultsInjected || 0),
      chaosFaultsHealed: Math.max(Number(baseShield.chaosFaultsHealed) || 0, mergedMetrics.chaos?.faultsHealed || 0),
      pluginsActive: mergedMetrics.plugins?.active ?? (Number(baseShield.pluginsActive) || 0),
      pluginsTotal: mergedMetrics.plugins?.total ?? (Number(baseShield.pluginsTotal) || 0),
      pluginHookInvocations: Math.max(Number(baseShield.pluginHookInvocations) || 0, mergedMetrics.plugins?.hookInvocations || 0),
      pluginShortCircuits: Math.max(Number(baseShield.pluginShortCircuits) || 0, mergedMetrics.plugins?.shortCircuits || 0),
      pluginErrors: Math.max(Number(baseShield.pluginErrors) || 0, mergedMetrics.plugins?.hookErrors || 0),
      realtimeActive: mergedMetrics.realtime?.activeSessions ?? (Number(baseShield.realtimeActive) || 0),
      realtimeTurns: Math.max(Number(baseShield.realtimeTurns) || 0, mergedMetrics.realtime?.totalTurns || 0),
      voiceTtfaMs: mergedMetrics.realtime?.lastVoiceTtfaMs ?? mergedMetrics.realtime?.avgVoiceTtfaMs ?? (baseShield.voiceTtfaMs ?? null),
      cswshBlocked: Math.max(Number(baseShield.cswshBlocked) || 0, mergedMetrics.realtime?.cswshBlocked || 0),
      localEnginesOnline: mergedMetrics.localEngines?.onlineCount ?? (Number(baseShield.localEnginesOnline) || 0),
      localModelsCount: mergedMetrics.localEngines?.totalModels ?? (Number(baseShield.localModelsCount) || 0),
      hybridFallbacks: Math.max(Number(baseShield.hybridFallbacks) || 0, mergedMetrics.localEngines?.hybridFallbacks || 0),
    };
    if (!baseOmni && !demoOverlay.active && waterfall.length === 0) return null;
    return { ...base, shield, waterfall };
  }

  function buildTelemetryFromBundle(bundle) {
    const k = bundle.kernel;
    const effectiveSelfHeal = kernel
      ? sanitizeSelfHealConfig(readSelfHealFromKernel(kernel) || k.selfHeal, localSelfHeal)
      : sanitizeSelfHealConfig(k.running && k.selfHeal ? k.selfHeal : localSelfHeal, localSelfHeal);
    const mergedMetrics = mergeDemoIntoMetrics(k.metrics);
    const mergedCircuits = mergeDemoIntoCircuits(k.circuits);
    const mergedOmni = mergeDemoIntoOmni(k.omni, mergedMetrics);
    const events = mergeAndDedupeEvents([
      bundle.events,
      recentLiveEvents,
      demoOverlay.active ? demoOverlay.events : [],
    ], MAX_RECENT_EVENTS);
    return {
      ok: true,
      ts: new Date().toISOString(),
      demoActive: demoOverlay.active,
      upstreamSseConnected,
      kernel: {
        ...k,
        circuits: mergedCircuits,
        selfHeal: effectiveSelfHeal,
        metrics: mergedMetrics,
        throughputHistory: mergedMetrics.throughputHistory,
        omni: mergedOmni,
      },
      metrics: mergedMetrics,
      throughputHistory: mergedMetrics.throughputHistory,
      circuits: mergedCircuits,
      routes: mergedCircuits.routes,
      selfHeal: effectiveSelfHeal,
      ...(k.watchdog ? { watchdog: k.watchdog } : {}),
      ...(k.hedging ? { hedging: k.hedging } : {}),
      omni: mergedOmni,
      waterfall: mergedOmni?.waterfall || [],
      relayLink: bundle.relayLink,
      events,
    };
  }

  async function resolveLiveBundle() {
    if (kernel) {
      return resolveKernelBundle(kernel, rootDir, extraPaths);
    }
    if (isLoopbackUrl(probeUrl)) {
      const live = await probeLoopbackKernel(probeUrl, 350, extraPaths);
      if (live) return live;
    }
    return resolveKernelBundle(null, rootDir, extraPaths);
  }

  function applyDemoStep(step) {
    demoOverlay.active = true;
    demoSeq += 1;
    const ts = new Date().toISOString();
    const event = {
      seq: demoSeq,
      ts,
      demo: true,
      ...step.event,
    };
    if (step.counters) {
      demoOverlay.refusalsDetected += step.counters.refusalsDetected || 0;
      demoOverlay.selfHealsAttempted += step.counters.selfHealsAttempted || 0;
      demoOverlay.selfHealsSucceeded += step.counters.selfHealsSucceeded || 0;
      demoOverlay.protocolFallbacks += step.counters.protocolFallbacks || 0;
      demoOverlay.reasoningStarvationsHealed += step.counters.reasoningStarvationsHealed || 0;
      demoOverlay.contextCompactions += step.counters.contextCompactions || 0;
      demoOverlay.modelNormalizations += step.counters.modelNormalizations || 0;
      demoOverlay.hedgesWon += step.counters.hedgesWon || 0;
      demoOverlay.hedgesCancelled += step.counters.hedgesCancelled || 0;
      demoOverlay.toolJsonRepaired += step.counters.toolJsonRepaired || 0;
      demoOverlay.loopsDetected += step.counters.loopsDetected || 0;
      demoOverlay.loopsBroken += step.counters.loopsBroken || 0;
      demoOverlay.streamContinuations += step.counters.streamContinuations || 0;
      demoOverlay.continuationOverlapTrimmedChars += step.counters.continuationOverlapTrimmedChars || 0;
      demoOverlay.headroomLowEvents += step.counters.headroomLowEvents || 0;
      demoOverlay.schemaValidationsFailed += step.counters.schemaValidationsFailed || 0;
      demoOverlay.schemaHealsLocal += step.counters.schemaHealsLocal || 0;
      demoOverlay.schemaHealsRetry += step.counters.schemaHealsRetry || 0;
      demoOverlay.escalationsTriggered += step.counters.escalationsTriggered || 0;
      demoOverlay.escalationsSucceeded += step.counters.escalationsSucceeded || 0;
      demoOverlay.memoHits += step.counters.memoHits || 0;
      demoOverlay.memoMisses += step.counters.memoMisses || 0;
      demoOverlay.coalescedRequests += step.counters.coalescedRequests || 0;
      demoOverlay.multimodalRepairs += step.counters.multimodalRepairs || 0;
      demoOverlay.otlpSpansQueued += step.counters.otlpSpansQueued || 0;
      demoOverlay.otlpSpansExported += step.counters.otlpSpansExported || 0;
      demoOverlay.otlpExportFailures += step.counters.otlpExportFailures || 0;
      demoOverlay.toolSchemasMinified += step.counters.toolSchemasMinified || 0;
      demoOverlay.toolSchemaBytesSaved += step.counters.toolSchemaBytesSaved || 0;
      demoOverlay.toolSchemaTokensSavedEst += step.counters.toolSchemaTokensSavedEst || 0;
      demoOverlay.thinkingRunawaysStopped += step.counters.thinkingRunawaysStopped || 0;
      demoOverlay.totalThinkingTokens += step.counters.totalThinkingTokens || 0;
      demoOverlay.egressSecretsDetected += step.counters.egressSecretsDetected || 0;
      demoOverlay.egressSecretsRedacted += step.counters.egressSecretsRedacted || 0;
      demoOverlay.egressRequestsBlocked += step.counters.egressRequestsBlocked || 0;
      if (step.counters.activeThinkingSessions !== undefined) {
        demoOverlay.activeThinkingSessions = Math.max(0, Math.round(Number(step.counters.activeThinkingSessions) || 0));
      }
      if (step.counters.memoEntries) demoOverlay.memoEntries = Math.max(demoOverlay.memoEntries, step.counters.memoEntries);
      if (step.counters.memoBytes) demoOverlay.memoBytes = Math.max(demoOverlay.memoBytes, step.counters.memoBytes);
    }
    if (step.budget && typeof step.budget === 'object') {
      demoOverlay.budget = sanitizeBudgetMetrics(step.budget, localSelfHeal.budgetGuard);
    }
    if (step.chaos && typeof step.chaos === 'object') {
      demoOverlay.chaos = sanitizeChaosMetrics(step.chaos, localSelfHeal.chaosEngine, extraPaths);
    }
    if (step.plugins && typeof step.plugins === 'object') {
      demoOverlay.plugins = sanitizePluginsMetrics(step.plugins, extraPaths);
    }
    if (step.realtime && typeof step.realtime === 'object') {
      demoOverlay.realtime = sanitizeRealtimeMetrics(step.realtime);
    }
    if (step.localEngines && typeof step.localEngines === 'object') {
      demoOverlay.localEngines = sanitizeLocalEnginesMetrics(step.localEngines, localSelfHeal.localHybrid, extraPaths);
    }
    if (step.sloTuner && typeof step.sloTuner === 'object') {
      demoOverlay.sloTuner = sanitizeSloTunerMetrics(step.sloTuner);
    }
    if (Number.isFinite(step.escalationRate)) {
      demoOverlay.escalationRate = round4(Math.min(1, Math.max(0, Number(step.escalationRate))));
    }
    if (step.routeHeadroom && step.routeHeadroom.routeId) {
      demoOverlay.routeHeadroom[step.routeHeadroom.routeId] = sanitizeHeadroom(step.routeHeadroom.headroom);
    }
    if (step.waterfall && typeof step.waterfall === 'object') {
      const wf = sanitizeWaterfallEntry({ id: `demo-wf-${demoSeq}`, ts, ...step.waterfall }, extraPaths);
      if (wf) {
        demoOverlay.waterfall.push(wf);
        if (demoOverlay.waterfall.length > MAX_WATERFALL_ENTRIES) demoOverlay.waterfall.shift();
      }
    }
    if (step.routeOutcome && step.routeOutcome.routeId && ROUTE_OUTCOME_VALUES.has(step.routeOutcome.outcome)) {
      const rid = step.routeOutcome.routeId;
      if (!demoOverlay.routeOutcomes[rid]) demoOverlay.routeOutcomes[rid] = [];
      demoOverlay.routeOutcomes[rid].push(step.routeOutcome.outcome);
      if (demoOverlay.routeOutcomes[rid].length > MAX_ROUTE_OUTCOMES) demoOverlay.routeOutcomes[rid].shift();
    }
    if (Number.isFinite(step.ttftMs)) {
      demoOverlay.ttftSamples.push(step.ttftMs);
      if (demoOverlay.ttftSamples.length > 60) demoOverlay.ttftSamples.shift();
    }
    if (Number.isFinite(step.tps)) {
      demoOverlay.currentTps = round1(step.tps);
      demoOverlay.peakTps = Math.max(demoOverlay.peakTps, demoOverlay.currentTps);
    }
    if (Number.isFinite(step.cacheHitRate)) {
      demoOverlay.cacheHitRate = round1(step.cacheHitRate);
    }
    if (step.sample) {
      demoOverlay.throughputHistory.push(sanitizeThroughputSample({ ts, ...step.sample }, extraPaths));
      if (demoOverlay.throughputHistory.length > MAX_HISTORY_SAMPLES) demoOverlay.throughputHistory.shift();
    }
    recordEvent(demoOverlay.events, event);
    broadcastSse('kernel:event', event);
    if (V52_NAMED_EVENTS.has(event.type)) {
      broadcastSse(event.type, event);
    }
    return event;
  }

  function buildDemoSteps(scenario, model = 'gpt-6.3-astra') {
    const safeModel = scrubText(String(model || 'gpt-6.3-astra'), extraPaths).slice(0, 64) || 'gpt-6.3-astra';
    if (scenario === 'protocol-fallback') {
      return [
        {
          event: { type: 'refusal_detected', anomalyType: 'soft_refusal', routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-responses', reason: 'Pre-flush soft policy deflection detected (demo)' },
          counters: { refusalsDetected: 1 },
          ttftMs: 148, tps: 118.4, cacheHitRate: 84.5,
          sample: { tps: 118.4, ttftMs: 148, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'self_heal_started', trigger: 'soft_refusal', strategy: 'protocol_fallback', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-responses' },
          counters: { selfHealsAttempted: 1 },
          ttftMs: 136, tps: 132.0, cacheHitRate: 85.2,
          sample: { tps: 132.0, ttftMs: 136, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'protocol_fallback', fromProtocol: 'openai-responses', toProtocol: 'openai-chat', fromEndpoint: '/v1/responses', toEndpoint: '/v1/chat/completions', attempt: 1, routeId: 'coldcoffee-backup', model: safeModel },
          counters: { protocolFallbacks: 1 },
          routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'fallback' },
          ttftMs: 124, tps: 158.6, cacheHitRate: 86.4,
          sample: { tps: 158.6, ttftMs: 124, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'self_heal_succeeded', trigger: 'soft_refusal', strategy: 'protocol_fallback', attempts: 2, routeId: 'coldcoffee-backup', model: safeModel, protocol: 'openai-chat', latencyMs: 312, ttftMs: 118, tps: 176.8 },
          counters: { selfHealsSucceeded: 1 },
          routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'healed' },
          ttftMs: 118, tps: 176.8, cacheHitRate: 87.6,
          sample: { tps: 176.8, ttftMs: 118, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'reasoning-starvation') {
      return [
        {
          event: { type: 'refusal_detected', anomalyType: 'reasoning_starvation', routeId: 'coldcoffee-primary', model: safeModel, protocol: 'anthropic-messages', reason: 'HTTP 200 zero visible output after reasoning budget exhaustion (demo)' },
          counters: { refusalsDetected: 1 },
          ttftMs: 164, tps: 92.4, cacheHitRate: 85.4,
          sample: { tps: 92.4, ttftMs: 164, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'model_normalized', routeId: 'coldcoffee-primary', model: safeModel, family: 'claude', protocol: 'anthropic-messages', changes: ['boost_max_tokens:320->1024', 'step_down_reasoning:high->medium'], adjustments: ['boost_max_tokens:320->1024', 'step_down_reasoning:high->medium'] },
          counters: { modelNormalizations: 1 },
          ttftMs: 140, tps: 138.2, cacheHitRate: 86.0,
          sample: { tps: 138.2, ttftMs: 140, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'self_heal_started', trigger: 'reasoning_starvation', strategy: 'budget_boost_and_effort_stepdown', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model: safeModel, protocol: 'anthropic-messages' },
          counters: { selfHealsAttempted: 1 },
          ttftMs: 126, tps: 154.0, cacheHitRate: 86.8,
          sample: { tps: 154.0, ttftMs: 126, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'reasoning_starvation_healed', routeId: 'coldcoffee-primary', model: safeModel, protocol: 'anthropic-messages', attempts: 1, changes: ['max_tokens:320->1024', 'effort:high->medium'], originalMaxTokens: 320, boostedMaxTokens: 1024, effortBefore: 'high', effortAfter: 'medium', latencyMs: 284, ttftMs: 112, tps: 186.4 },
          counters: { reasoningStarvationsHealed: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          ttftMs: 112, tps: 186.4, cacheHitRate: 88.2,
          sample: { tps: 186.4, ttftMs: 112, activeStreams: 1, healEvents: 1 },
        },
        {
          event: { type: 'self_heal_succeeded', trigger: 'reasoning_starvation', strategy: 'budget_boost_and_effort_stepdown', attempts: 1, routeId: 'coldcoffee-primary', model: safeModel, protocol: 'anthropic-messages', latencyMs: 284, ttftMs: 112, tps: 186.4 },
          counters: { selfHealsSucceeded: 1 },
          ttftMs: 112, tps: 186.4, cacheHitRate: 88.2,
          sample: { tps: 186.4, ttftMs: 112, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'context-compact') {
      return [
        {
          event: { type: 'context_compacted', routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-chat', trigger: 'context_length', stage: 2, stagesApplied: ['fold_tool_outputs', 'prune_middle_groups', 'sanitize_tool_pairing'], beforeTokens: 128400, afterTokens: 61200, tokensBefore: 128400, tokensAfter: 61200, savedTokens: 67200, foldedOutputs: 6, foldedToolResults: 6, prunedGroups: 4, prunedTurns: 4, pairingFixes: 1, toolChoiceReset: 'auto', preservedFiles: ['src/protocol-router.js', 'tests/coldcoffee-kernel.test.js'] },
          counters: { contextCompactions: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          ttftMs: 134, tps: 148.0, cacheHitRate: 87.1,
          sample: { tps: 148.0, ttftMs: 134, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'self_heal_started', trigger: 'context_length', strategy: 'context_compaction', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model: safeModel },
          counters: { selfHealsAttempted: 1 },
          ttftMs: 118, tps: 168.4, cacheHitRate: 88.0,
          sample: { tps: 168.4, ttftMs: 118, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'self_heal_succeeded', trigger: 'context_length', strategy: 'context_compaction', attempts: 1, routeId: 'coldcoffee-primary', model: safeModel, latencyMs: 248, ttftMs: 104, tps: 192.0 },
          counters: { selfHealsSucceeded: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' },
          ttftMs: 104, tps: 192.0, cacheHitRate: 89.4,
          sample: { tps: 192.0, ttftMs: 104, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'hedge-race') {
      return [
        {
          event: { type: 'model_normalized', routeId: 'coldcoffee-primary', model: safeModel, family: 'claude', protocol: 'anthropic-messages', changes: ['strip_temperature_claude5', 'clamp_cache_control:4'], adjustments: ['strip_temperature_claude5', 'clamp_cache_control:4'] },
          counters: { modelNormalizations: 1 },
          ttftMs: 142, tps: 136.0, cacheHitRate: 86.5,
          sample: { tps: 136.0, ttftMs: 142, activeStreams: 2, healEvents: 0 },
        },
        {
          event: { type: 'hedge_won', primaryRouteId: 'coldcoffee-primary', secondaryRouteId: 'coldcoffee-backup', winnerRouteId: 'coldcoffee-backup', loserRouteId: 'coldcoffee-primary', routeId: 'coldcoffee-backup', winnerTtftMs: 96, hedgeDelayMs: 1200, savedMs: 1104, model: safeModel, budgetRemaining: 4.0 },
          counters: { hedgesWon: 1 },
          routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'ok' },
          ttftMs: 96, tps: 198.6, cacheHitRate: 88.8,
          sample: { tps: 198.6, ttftMs: 96, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'hedge_cancelled', primaryRouteId: 'coldcoffee-primary', secondaryRouteId: 'coldcoffee-backup', routeId: 'coldcoffee-primary', winnerRouteId: 'coldcoffee-backup', reason: 'winner_first_content_byte', socketDrained: true, model: safeModel },
          counters: { hedgesCancelled: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'fallback' },
          ttftMs: 96, tps: 198.6, cacheHitRate: 88.8,
          sample: { tps: 198.6, ttftMs: 96, activeStreams: 1, healEvents: 0 },
        },
      ];
    }
    if (scenario === 'tool-json-repair') {
      return [
        {
          event: {
            type: 'tool_json_repaired',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            toolName: 'apply_patch',
            callId: 'call_demo_patch_1',
            fixes: ['strip_code_fence', 'remove_trailing_comma', 'close_unterminated_brace'],
            repairs: ['strip_code_fence', 'remove_trailing_comma', 'close_unterminated_brace'],
            originalLength: 184,
            repairedLength: 171,
            mode: 'sse_buffered',
            ttftMs: 118,
            tps: 166.2,
          },
          counters: { toolJsonRepaired: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          ttftMs: 118, tps: 166.2, cacheHitRate: 88.4,
          sample: { tps: 166.2, ttftMs: 118, activeStreams: 2, healEvents: 1 },
        },
        {
          event: {
            type: 'self_heal_succeeded',
            trigger: 'malformed_tool_json',
            strategy: 'tool_json_repair',
            attempts: 1,
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            toolName: 'apply_patch',
            latencyMs: 196,
            ttftMs: 108,
            tps: 188.4,
          },
          counters: { selfHealsAttempted: 1, selfHealsSucceeded: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' },
          ttftMs: 108, tps: 188.4, cacheHitRate: 89.2,
          sample: { tps: 188.4, ttftMs: 108, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'loop-break') {
      return [
        {
          event: {
            type: 'loop_detected',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            loopKind: 'content_chanting',
            repeatCount: 8,
            windowChars: 4096,
            reason: 'Repetitive 48-char phrase cycle detected outside code/table blocks (demo)',
          },
          counters: { loopsDetected: 1 },
          ttftMs: 122, tps: 142.0, cacheHitRate: 87.2,
          sample: { tps: 142.0, ttftMs: 122, activeStreams: 2, healEvents: 1 },
        },
        {
          event: {
            type: 'loop_broken',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            loopKind: 'content_chanting',
            action: 'post_flush_clean_stop',
            fenceClosed: true,
            latencyMs: 294,
            ttftMs: 116,
            tps: 178.4,
          },
          counters: { loopsBroken: 1, selfHealsAttempted: 1, selfHealsSucceeded: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            status: 200,
            totalMs: 412,
            ttftMs: 116,
            phases: { queueMs: 6, normalizeMs: 8, ttftMs: 116, streamMs: 198, healMs: 84, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 87.2,
            flags: { healed: true, loopBroken: true, toolRepaired: false, continued: false, cacheHit: true, hedged: false },
          },
          ttftMs: 116, tps: 178.4, cacheHitRate: 87.2,
          sample: { tps: 178.4, ttftMs: 116, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'stream-continue') {
      return [
        {
          event: {
            type: 'stream_continued',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'anthropic-messages',
            reason: 'max_tokens',
            attempt: 1,
            maxContinuations: 2,
            overlapTrimmedChars: 42,
            resumedChars: 640,
            latencyMs: 368,
            ttftMs: 114,
            tps: 191.2,
          },
          counters: { streamContinuations: 1, continuationOverlapTrimmedChars: 42, selfHealsAttempted: 1, selfHealsSucceeded: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'anthropic-messages',
            status: 200,
            totalMs: 526,
            ttftMs: 114,
            phases: { queueMs: 5, normalizeMs: 9, ttftMs: 114, streamMs: 252, healMs: 0, toolRepairMs: 0, continueMs: 146 },
            cacheHitPct: 89.4,
            flags: { healed: true, loopBroken: false, toolRepaired: false, continued: true, cacheHit: true, hedged: false },
          },
          ttftMs: 114, tps: 191.2, cacheHitRate: 89.4,
          sample: { tps: 191.2, ttftMs: 114, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'headroom-low') {
      return [
        {
          event: {
            type: 'headroom_low',
            routeId: 'coldcoffee-primary',
            fallbackRouteId: 'coldcoffee-backup',
            model: safeModel,
            protocol: 'openai-responses',
            ratio: 0.08,
            pct: 8.0,
            remainingRequests: 4,
            limitRequests: 50,
            remainingTokens: 8200,
            limitTokens: 100000,
            resetInMs: 14000,
            status: 'low',
          },
          counters: { headroomLowEvents: 1 },
          routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'ok' },
          routeHeadroom: {
            routeId: 'coldcoffee-primary',
            headroom: { ratio: 0.08, pct: 8.0, remainingRequests: 4, limitRequests: 50, remainingTokens: 8200, limitTokens: 100000, resetInMs: 14000, status: 'low' },
          },
          waterfall: {
            routeId: 'coldcoffee-backup',
            model: safeModel,
            protocol: 'openai-responses',
            status: 200,
            totalMs: 318,
            ttftMs: 96,
            phases: { queueMs: 4, normalizeMs: 6, ttftMs: 96, streamMs: 212, healMs: 0, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 88.0,
            flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false },
          },
          ttftMs: 96, tps: 186.0, cacheHitRate: 88.0,
          sample: { tps: 186.0, ttftMs: 96, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'schema-heal') {
      return [
        {
          event: {
            type: 'schema_validation_failed',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            schemaName: 'audit_finding',
            errors: [{ path: '$.items[0].status', reason: 'expected enum [ok, warn, err]' }],
            stage: 1,
          },
          counters: { schemaValidationsFailed: 1 },
          ttftMs: 126, tps: 146.0, cacheHitRate: 87.6,
          sample: { tps: 146.0, ttftMs: 126, activeStreams: 2, healEvents: 1 },
        },
        {
          event: {
            type: 'schema_healed',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            schemaName: 'audit_finding',
            mode: 'local_coerce',
            coercions: ['$.count:"42"->42', 'strip_unknown:$.debug'],
            latencyMs: 0,
          },
          counters: { schemaHealsLocal: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          ttftMs: 112, tps: 174.0, cacheHitRate: 88.2,
          sample: { tps: 174.0, ttftMs: 112, activeStreams: 2, healEvents: 1 },
        },
        {
          event: {
            type: 'schema_healed',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            schemaName: 'audit_finding',
            mode: 'feedback_retry',
            attempts: 1,
            latencyMs: 242,
            ttftMs: 108,
            tps: 186.8,
          },
          counters: { schemaHealsRetry: 1, selfHealsAttempted: 1, selfHealsSucceeded: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            status: 200,
            totalMs: 374,
            ttftMs: 108,
            phases: { queueMs: 4, normalizeMs: 6, ttftMs: 108, streamMs: 188, healMs: 68, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 88.6,
            flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: true, escalated: false },
          },
          ttftMs: 108, tps: 186.8, cacheHitRate: 88.6,
          sample: { tps: 186.8, ttftMs: 108, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'cascade-escalate') {
      return [
        {
          event: {
            type: 'cascade_escalated',
            fromRouteId: 'coldcoffee-primary',
            toRouteId: 'coldcoffee-backup',
            routeId: 'coldcoffee-backup',
            model: safeModel,
            protocol: 'openai-responses',
            trigger: 'soft_refusal',
            complexityBypass: false,
            escalationRate: 0.34,
            latencyMs: 286,
            ttftMs: 102,
            tps: 194.2,
          },
          counters: { escalationsTriggered: 1, escalationsSucceeded: 1, selfHealsAttempted: 1, selfHealsSucceeded: 1 },
          escalationRate: 0.34,
          routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'healed' },
          waterfall: {
            routeId: 'coldcoffee-backup',
            model: safeModel,
            protocol: 'openai-responses',
            status: 200,
            totalMs: 398,
            ttftMs: 102,
            phases: { queueMs: 5, normalizeMs: 7, ttftMs: 102, streamMs: 192, healMs: 92, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 89.0,
            flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: true },
          },
          ttftMs: 102, tps: 194.2, cacheHitRate: 89.0,
          sample: { tps: 194.2, ttftMs: 102, activeStreams: 1, healEvents: 1 },
        },
        {
          event: {
            type: 'cascade_budget_warn',
            routeId: 'coldcoffee-backup',
            model: safeModel,
            escalationRate: 0.34,
            maxEscalationRatio: 0.3,
            windowRequests: 50,
            reason: 'Rolling 50-request cascade escalation ratio exceeded advisory threshold (demo)',
          },
          escalationRate: 0.34,
          ttftMs: 102, tps: 194.2, cacheHitRate: 89.0,
          sample: { tps: 194.2, ttftMs: 102, activeStreams: 1, healEvents: 0 },
        },
      ];
    }
    if (scenario === 'memo-coalesce') {
      return [
        {
          event: {
            type: 'request_coalesced',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            waiters: 2,
            leaderSurvivedDisconnect: true,
            cacheHeader: 'COALESCED',
            memoEntries: 12,
            memoBytes: 48200,
          },
          counters: { coalescedRequests: 1, memoMisses: 1, memoEntries: 12, memoBytes: 48200 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' },
          ttftMs: 18, tps: 214.0, cacheHitRate: 92.4,
          sample: { tps: 214.0, ttftMs: 18, activeStreams: 2, healEvents: 1 },
        },
        {
          event: {
            type: 'cache_memo_hit',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            cacheHeader: 'HIT',
            memoEntries: 12,
            memoBytes: 48200,
            latencyMs: 2,
            ttftMs: 0,
            tps: 248.0,
          },
          counters: { memoHits: 1, memoEntries: 12, memoBytes: 48200 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            status: 200,
            totalMs: 4,
            ttftMs: 0,
            phases: { queueMs: 1, normalizeMs: 1, ttftMs: 0, streamMs: 2, healMs: 0, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 100,
            flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: true, coalesced: true, mediaRepaired: false },
          },
          ttftMs: 0, tps: 248.0, cacheHitRate: 96.0,
          sample: { tps: 248.0, ttftMs: 0, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'media-repair') {
      return [
        {
          event: {
            type: 'multimodal_repaired',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'anthropic-messages',
            mediaType: 'image/jpeg',
            detectedType: 'image/png',
            count: 1,
            approxBytes: 184320,
            adjustments: ['fix_mismatched_media_type:image/jpeg->image/png', 'strip_data_uri_prefix'],
          },
          counters: { multimodalRepairs: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'anthropic-messages',
            status: 200,
            totalMs: 312,
            ttftMs: 104,
            phases: { queueMs: 4, normalizeMs: 12, ttftMs: 104, streamMs: 192, healMs: 0, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 87.5,
            flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: true },
          },
          ttftMs: 104, tps: 182.6, cacheHitRate: 87.5,
          sample: { tps: 182.6, ttftMs: 104, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'slo-tuner') {
      return [
        {
          event: {
            type: 'slo_tuner_adjusted',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            enabled: true,
            effectiveBufferMs: 320,
            effectiveHedgeMs: 1450,
            effectiveHedgeRefillRate: 0.1,
            cleanStreak: 12,
            globalGradient: 0.94,
            reason: 'clean_streak_tighten',
          },
          sloTuner: {
            enabled: true,
            effectiveBufferMs: 320,
            effectiveHedgeMs: 1450,
            effectiveHedgeRefillRate: 0.1,
            cleanStreak: 12,
            globalGradient: 0.94,
          },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' },
          ttftMs: 98, tps: 196.4, cacheHitRate: 89.2,
          sample: { tps: 196.4, ttftMs: 98, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'thinking-guard') {
      const traceId = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
      return [
        {
          event: {
            type: 'thinking_runaway_stopped',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'anthropic-messages',
            traceId,
            trigger: 'thinking_runaway',
            reason: 'max_thinking_tokens_exceeded',
            thinkingTokensEst: 8420,
            thinkingMs: 1840,
            effortBefore: 'high',
            effortAfter: 'low',
          },
          counters: { thinkingRunawaysStopped: 1, totalThinkingTokens: 8420, selfHealsAttempted: 1, activeThinkingSessions: 0 },
          ttftMs: 144, tps: 132.0, cacheHitRate: 88.2,
          sample: { tps: 132.0, ttftMs: 144, activeStreams: 2, healEvents: 1 },
        },
        {
          event: {
            type: 'self_heal_succeeded',
            trigger: 'thinking_runaway',
            strategy: 'reasoning_effort_stepdown',
            attempts: 1,
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'anthropic-messages',
            traceId,
            thinkingTokensEst: 8420,
            thinkingMs: 1840,
            latencyMs: 318,
            ttftMs: 112,
            tps: 188.4,
          },
          counters: { selfHealsSucceeded: 1, activeThinkingSessions: 0 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            traceId,
            model: safeModel,
            protocol: 'anthropic-messages',
            status: 200,
            totalMs: 428,
            ttftMs: 112,
            thinkingMs: 1840,
            thinkingTokensEst: 8420,
            phases: { queueMs: 4, normalizeMs: 6, ttftMs: 112, streamMs: 214, healMs: 92, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 88.4,
            flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: true, toolsMinified: false },
          },
          ttftMs: 112, tps: 188.4, cacheHitRate: 88.4,
          sample: { tps: 188.4, ttftMs: 112, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'tool-minify') {
      const traceId = 'b2c3d4e5f60718293a4b5c6d7e8f90a1';
      return [
        {
          event: {
            type: 'tool_schema_minified',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            traceId,
            toolCount: 14,
            originalBytes: 51200,
            minifiedBytes: 32780,
            bytesSaved: 18420,
            tokensSavedEst: 4605,
            reductionPct: 36.0,
          },
          counters: { toolSchemasMinified: 1, toolSchemaBytesSaved: 18420, toolSchemaTokensSavedEst: 4605 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            traceId,
            model: safeModel,
            protocol: 'openai-chat',
            status: 200,
            totalMs: 264,
            ttftMs: 94,
            thinkingMs: 0,
            thinkingTokensEst: 0,
            phases: { queueMs: 3, normalizeMs: 9, ttftMs: 94, streamMs: 158, healMs: 0, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 91.2,
            flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: true },
          },
          ttftMs: 94, tps: 204.6, cacheHitRate: 91.2,
          sample: { tps: 204.6, ttftMs: 94, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'otlp-export') {
      const traceId = 'c3d4e5f60718293a4b5c6d7e8f90a1b2';
      return [
        {
          event: {
            type: 'otlp_batch_exported',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-responses',
            traceId,
            endpoint: 'http://127.0.0.1:4318/v1/traces',
            spanCount: 4,
            latencyMs: 14,
          },
          counters: { otlpSpansExported: 4 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            traceId,
            model: safeModel,
            protocol: 'openai-responses',
            status: 200,
            totalMs: 248,
            ttftMs: 92,
            thinkingMs: 0,
            thinkingTokensEst: 0,
            phases: { queueMs: 3, normalizeMs: 5, ttftMs: 92, streamMs: 148, healMs: 0, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 90.0,
            flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false },
          },
          ttftMs: 92, tps: 208.0, cacheHitRate: 90.0,
          sample: { tps: 208.0, ttftMs: 92, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'egress-dlp') {
      const traceId = 'd4e5f60718293a4b5c6d7e8f90a1b2c3';
      return [
        {
          event: {
            type: 'egress_secret_detected',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            traceId,
            mode: 'redact',
            count: 2,
            categories: ['aws_access_key', 'github_pat'],
            fieldPaths: ['messages[1].content', 'messages[2].content'],
          },
          counters: { egressSecretsDetected: 2, egressSecretsRedacted: 2 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            traceId,
            model: safeModel,
            protocol: 'openai-chat',
            status: 200,
            totalMs: 284,
            ttftMs: 98,
            thinkingMs: 0,
            thinkingTokensEst: 0,
            phases: { queueMs: 4, normalizeMs: 11, ttftMs: 98, streamMs: 171, healMs: 0, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 88.6,
            flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: true, budgetAction: null },
            transformDiff: {
              before: { model: safeModel, temperature: 0.7, toolSchemaBytes: 51200, egressSecrets: 2 },
              after: { model: safeModel, thinking: 'adaptive', toolSchemaBytes: 32780, egressSecrets: 0, dlpMode: 'redact' },
              changes: [
                { path: 'temperature', kind: 'removed', before: 0.7 },
                { path: 'thinking', kind: 'added', after: 'adaptive' },
                { path: 'messages[1].content', kind: 'changed', before: '[2 secret patterns]', after: '__CC_REDACTED_AWS_1__, __CC_REDACTED_GITHUB_2__' },
                { path: 'tools.bytes', kind: 'changed', before: 51200, after: 32780 },
              ],
            },
          },
          ttftMs: 98, tps: 194.2, cacheHitRate: 88.6,
          sample: { tps: 194.2, ttftMs: 98, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'budget-guard') {
      const traceId = 'e5f60718293a4b5c6d7e8f90a1b2c3d4';
      return [
        {
          event: {
            type: 'budget_warning',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-responses',
            traceId,
            estimatedUsd: 1.68,
            maxUsd: 2.0,
            totalTokens: 210000,
            maxTokens: 250000,
            ratio: 0.84,
            status: 'warning',
          },
          budget: {
            enabled: true,
            estimatedUsd: 1.68,
            maxUsd: 2.0,
            totalTokens: 210000,
            maxTokens: 250000,
            ratio: 0.84,
            status: 'warning',
            warnings: 1,
            downgrades: 0,
            blocks: 0,
            estimated: true,
          },
          ttftMs: 110, tps: 176.0, cacheHitRate: 87.8,
          sample: { tps: 176.0, ttftMs: 110, activeStreams: 1, healEvents: 1 },
        },
        {
          event: {
            type: 'budget_downgraded',
            routeId: 'coldcoffee-backup',
            fromModel: safeModel,
            toModel: 'gpt-6.2-sol',
            model: 'gpt-6.2-sol',
            downgradeEffort: 'low',
            protocol: 'openai-responses',
            traceId,
            estimatedUsd: 2.08,
            maxUsd: 2.0,
            totalTokens: 260000,
            maxTokens: 250000,
            ratio: 1.04,
            status: 'downgraded',
          },
          budget: {
            enabled: true,
            estimatedUsd: 2.08,
            maxUsd: 2.0,
            totalTokens: 260000,
            maxTokens: 250000,
            ratio: 1.04,
            status: 'downgraded',
            warnings: 1,
            downgrades: 1,
            blocks: 0,
            estimated: true,
          },
          routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'healed' },
          waterfall: {
            routeId: 'coldcoffee-backup',
            traceId,
            model: 'gpt-6.2-sol',
            protocol: 'openai-responses',
            status: 200,
            totalMs: 226,
            ttftMs: 84,
            thinkingMs: 0,
            thinkingTokensEst: 0,
            phases: { queueMs: 3, normalizeMs: 6, ttftMs: 84, streamMs: 133, healMs: 0, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 89.2,
            flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: 'downgraded' },
            transformDiff: {
              before: { model: safeModel, reasoningEffort: 'high', budgetRatio: 1.04 },
              after: { model: 'gpt-6.2-sol', reasoningEffort: 'low', budgetAction: 'downgraded' },
              changes: [
                { path: 'model', kind: 'changed', before: safeModel, after: 'gpt-6.2-sol' },
                { path: 'reasoning.effort', kind: 'changed', before: 'high', after: 'low' },
                { path: 'x-coldcoffee-budget-status', kind: 'added', after: 'downgraded' },
              ],
            },
          },
          ttftMs: 84, tps: 218.4, cacheHitRate: 89.2,
          sample: { tps: 218.4, ttftMs: 84, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'chaos-battery') {
      const traceId = 'f60718293a4b5c6d7e8f90a1b2c3d4e5';
      const nowIso = new Date().toISOString();
      const drills = [
        { id: 'drill-1', ts: nowIso, vector: 'refusal_burst', recovered: true, recoveryMs: 38.4, strategy: 'engineering_reframe', detail: 'Pre-flush hard refusal healed on attempt 1' },
        { id: 'drill-2', ts: nowIso, vector: 'reasoning_starvation', recovered: true, recoveryMs: 44.2, strategy: 'budget_boost_and_effort_stepdown', detail: 'Boosted max_tokens and stepped reasoning effort down' },
        { id: 'drill-3', ts: nowIso, vector: 'loop_chanting', recovered: true, recoveryMs: 31.6, strategy: 'loop_breaker_clean_stop', detail: 'Detected repetitive cycle and terminated cleanly' },
        { id: 'drill-4', ts: nowIso, vector: 'midstream_cutoff', recovered: true, recoveryMs: 52.8, strategy: 'seamless_auto_continue', detail: 'Trimmed overlap and resumed truncated output' },
        { id: 'drill-5', ts: nowIso, vector: 'malformed_tool_json', recovered: true, recoveryMs: 24.5, strategy: 'tool_json_repair', detail: 'Stripped markdown fence and closed JSON brace' },
        { id: 'drill-6', ts: nowIso, vector: 'schema_violation', recovered: true, recoveryMs: 63.5, strategy: 'schema_local_coerce_and_retry', detail: 'Coerced field type and verified strict JSON schema' },
      ];
      return [
        {
          event: {
            type: 'chaos_fault_injected',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            traceId,
            vector: 'refusal_burst',
            vectors: drills.map(d => d.vector),
            faultCount: drills.length,
          },
          ttftMs: 96, tps: 184.0, cacheHitRate: 88.8,
          sample: { tps: 184.0, ttftMs: 96, activeStreams: 2, healEvents: 1 },
        },
        {
          event: {
            type: 'chaos_drill_completed',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            traceId,
            faultsInjected: 6,
            faultsHealed: 6,
            faultsFailed: 0,
            recoveryRatePct: 100,
            meanRecoveryMs: 42.5,
            grade: 'A+',
            vectors: drills.map(d => d.vector),
          },
          chaos: {
            enabled: false,
            armedVectors: [],
            remainingFaults: 0,
            ttlRemainingMs: 0,
            faultsInjected: 6,
            faultsHealed: 6,
            faultsFailed: 0,
            recoveryRatePct: 100,
            meanRecoveryMs: 42.5,
            grade: 'A+',
            recentDrills: drills,
          },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            traceId,
            model: safeModel,
            protocol: 'openai-chat',
            status: 200,
            totalMs: 255,
            ttftMs: 42.5,
            thinkingMs: 0,
            thinkingTokensEst: 0,
            phases: { queueMs: 3, normalizeMs: 6, ttftMs: 42.5, streamMs: 120, healMs: 83.5, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 89.5,
            flags: { healed: true, loopBroken: true, toolRepaired: true, continued: true, cacheHit: true, hedged: false, schemaHealed: true, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: true },
          },
          ttftMs: 42.5, tps: 212.0, cacheHitRate: 89.5,
          sample: { tps: 212.0, ttftMs: 42.5, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'plugin-pipeline') {
      const traceId = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
      const demoPlugins = {
        total: 3,
        active: 3,
        hookInvocations: 14,
        hookErrors: 1,
        shortCircuits: 1,
        list: [
          { name: 'trace-tagger', version: '6.1.0', priority: 10, enabled: true, failPolicy: 'open', timeoutMs: 250, hooks: ['onRequest', 'onResponse'], invocations: 8, errors: 0, avgMs: 0.4 },
          { name: 'policy-cache-gate', version: '6.1.0', priority: 40, enabled: true, failPolicy: 'open', timeoutMs: 250, hooks: ['onRequest', 'onRouteSelect'], invocations: 2, errors: 1, avgMs: 1.8 },
          { name: 'cost-header-tagger', version: '6.1.0', priority: 90, enabled: true, failPolicy: 'open', timeoutMs: 250, hooks: ['onResponse'], invocations: 4, errors: 0, avgMs: 0.3 },
        ],
      };
      return [
        {
          event: {
            type: 'plugin_toggled',
            plugin: 'policy-cache-gate',
            enabled: true,
            failPolicy: 'open',
            timeoutMs: 250,
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            traceId,
          },
          plugins: { ...demoPlugins, hookInvocations: 6, hookErrors: 0, shortCircuits: 0 },
          ttftMs: 92, tps: 190.4, cacheHitRate: 89.2,
          sample: { tps: 190.4, ttftMs: 92, activeStreams: 2, healEvents: 0 },
        },
        {
          event: {
            type: 'plugin_error',
            plugin: 'policy-cache-gate',
            hook: 'onRouteSelect',
            failPolicy: 'open',
            isolated: true,
            reason: 'Hook soft timeout isolated with failPolicy=open (demo)',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            traceId,
          },
          plugins: { ...demoPlugins, hookInvocations: 10, hookErrors: 1, shortCircuits: 0 },
          ttftMs: 88, tps: 198.0, cacheHitRate: 89.6,
          sample: { tps: 198.0, ttftMs: 88, activeStreams: 2, healEvents: 1 },
        },
        {
          event: {
            type: 'plugin_short_circuit',
            plugin: 'policy-cache-gate',
            hook: 'onRequest',
            status: 200,
            savedUpstreamCall: true,
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-chat',
            traceId,
          },
          plugins: demoPlugins,
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            traceId,
            model: safeModel,
            protocol: 'openai-chat',
            status: 200,
            totalMs: 4.2,
            ttftMs: 1.8,
            thinkingMs: 0,
            thinkingTokensEst: 0,
            phases: { queueMs: 0.4, normalizeMs: 0.6, ttftMs: 1.8, streamMs: 1.4, healMs: 0, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 100,
            flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: true },
          },
          ttftMs: 1.8, tps: 248.6, cacheHitRate: 92.4,
          sample: { tps: 248.6, ttftMs: 1.8, activeStreams: 1, healEvents: 0 },
        },
      ];
    }
    if (scenario === 'realtime-voice') {
      const traceId = 'b2c3d4e5f60718293a4b5c6d7e8f90a1';
      return [
        {
          event: {
            type: 'realtime_cswsh_blocked',
            path: '/v1/realtime',
            origin: 'https://untrusted.invalid',
            reason: 'Non-loopback WebSocket Origin rejected with HTTP 403 (demo)',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-realtime',
            traceId,
          },
          realtime: { activeSessions: 0, totalSessions: 0, failedUpgrades: 0, cswshBlocked: 1, totalTurns: 0, avgVoiceTtfaMs: null, lastVoiceTtfaMs: null, resumedSessions: 0 },
          ttftMs: 84, tps: 186.0, cacheHitRate: 88.4,
          sample: { tps: 186.0, ttftMs: 84, activeStreams: 1, healEvents: 1 },
        },
        {
          event: {
            type: 'realtime_connected',
            path: '/v1/realtime',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-realtime',
            voiceTtfaMs: 142.5,
            turns: 4,
            resumed: true,
            traceId,
          },
          realtime: { activeSessions: 1, totalSessions: 1, failedUpgrades: 0, cswshBlocked: 1, totalTurns: 4, avgVoiceTtfaMs: 142.5, lastVoiceTtfaMs: 142.5, resumedSessions: 1 },
          ttftMs: 142.5, tps: 218.0, cacheHitRate: 89.2,
          sample: { tps: 218.0, ttftMs: 142.5, activeStreams: 2, healEvents: 0 },
        },
        {
          event: {
            type: 'realtime_closed',
            path: '/v1/realtime',
            routeId: 'coldcoffee-primary',
            model: safeModel,
            protocol: 'openai-realtime',
            voiceTtfaMs: 142.5,
            turns: 4,
            durationMs: 2480,
            traceId,
          },
          realtime: { activeSessions: 0, totalSessions: 1, failedUpgrades: 0, cswshBlocked: 1, totalTurns: 4, avgVoiceTtfaMs: 142.5, lastVoiceTtfaMs: 142.5, resumedSessions: 1 },
          routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' },
          waterfall: {
            routeId: 'coldcoffee-primary',
            traceId,
            model: safeModel,
            protocol: 'openai-realtime',
            status: 101,
            totalMs: 2480,
            ttftMs: 142.5,
            thinkingMs: 0,
            thinkingTokensEst: 0,
            phases: { queueMs: 2, normalizeMs: 4, ttftMs: 142.5, streamMs: 2331.5, healMs: 0, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 89.2,
            flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: false, realtimeSession: true, localFallback: false },
          },
          ttftMs: 142.5, tps: 224.2, cacheHitRate: 89.2,
          sample: { tps: 224.2, ttftMs: 142.5, activeStreams: 1, healEvents: 0 },
        },
      ];
    }
    if (scenario === 'local-hybrid') {
      const traceId = 'c3d4e5f60718293a4b5c6d7e8f90a1b3';
      const nowIso = new Date().toISOString();
      const probedEngines = {
        enabled: true,
        mode: 'cloud-first-local-fallback',
        lastProbeAt: nowIso,
        onlineCount: 2,
        totalModels: 4,
        hybridFallbacks: 1,
        engines: [
          { id: 'ollama', label: 'Ollama', port: 11434, status: 'online', latencyMs: 6.4, modelCount: 3, models: ['qwen3:14b', 'deepseek-r1:14b', 'llama3.3:8b'] },
          { id: 'lmstudio', label: 'LM Studio', port: 1234, status: 'online', latencyMs: 8.2, modelCount: 1, models: ['gemma-3-12b-it'] },
          { id: 'llamacpp', label: 'llama-server', port: 8080, status: 'offline', latencyMs: null, modelCount: 0, models: [] },
          { id: 'vllm', label: 'vLLM', port: 8000, status: 'offline', latencyMs: null, modelCount: 0, models: [] },
          { id: 'mlx', label: 'MLX-LM', port: 8081, status: 'offline', latencyMs: null, modelCount: 0, models: [] },
        ],
      };
      return [
        {
          event: {
            type: 'local_engines_probed',
            onlineCount: 2,
            totalModels: 4,
            loopbackOnly: true,
            routeId: 'local-ollama',
            model: 'qwen3:14b',
            protocol: 'openai-chat',
            traceId,
          },
          localEngines: { ...probedEngines, hybridFallbacks: 0 },
          ttftMs: 38, tps: 162.0, cacheHitRate: 88.0,
          sample: { tps: 162.0, ttftMs: 38, activeStreams: 1, healEvents: 0 },
        },
        {
          event: {
            type: 'hybrid_local_fallback',
            engineId: 'ollama',
            port: 11434,
            model: 'qwen3:14b',
            numCtx: 8192,
            compactedTokens: 6963,
            reason: 'Cloud routes OPEN; compacted context to 85% num_ctx and failed over to 127.0.0.1:11434 (demo)',
            routeId: 'local-ollama',
            protocol: 'openai-chat',
            traceId,
          },
          localEngines: probedEngines,
          routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'fallback' },
          waterfall: {
            routeId: 'local-ollama',
            traceId,
            model: 'qwen3:14b',
            protocol: 'openai-chat',
            status: 200,
            totalMs: 312,
            ttftMs: 46.2,
            thinkingMs: 0,
            thinkingTokensEst: 0,
            phases: { queueMs: 2, normalizeMs: 12, ttftMs: 46.2, streamMs: 251.8, healMs: 0, toolRepairMs: 0, continueMs: 0 },
            cacheHitPct: 84.5,
            flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: false, realtimeSession: false, localFallback: true },
          },
          ttftMs: 46.2, tps: 148.5, cacheHitRate: 84.5,
          sample: { tps: 148.5, ttftMs: 46.2, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'latency-spike') {
      const wave = [
        { tps: 142.4, ttftMs: 112, activeStreams: 2, healEvents: 0 },
        { tps: 168.8, ttftMs: 126, activeStreams: 3, healEvents: 0 },
        { tps: 194.2, ttftMs: 164, activeStreams: 4, healEvents: 0 },
        { tps: 156.0, ttftMs: 138, activeStreams: 3, healEvents: 0 },
        { tps: 182.6, ttftMs: 108, activeStreams: 2, healEvents: 0 },
        { tps: 171.5, ttftMs: 102, activeStreams: 1, healEvents: 0 },
      ];
      return wave.map((sample, idx) => ({
        event: { type: 'telemetry:update', step: idx + 1, model: safeModel, ...sample },
        routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' },
        ttftMs: sample.ttftMs,
        tps: sample.tps,
        cacheHitRate: 86.2 + idx * 0.4,
        sample,
      }));
    }
    if (scenario === 'full-cycle') {
      return [
        ...buildDemoSteps('refusal-heal', safeModel),
        ...buildDemoSteps('protocol-fallback', safeModel),
        ...buildDemoSteps('reasoning-starvation', safeModel),
        ...buildDemoSteps('context-compact', safeModel),
        ...buildDemoSteps('hedge-race', safeModel),
        ...buildDemoSteps('tool-json-repair', safeModel),
        ...buildDemoSteps('loop-break', safeModel),
        ...buildDemoSteps('stream-continue', safeModel),
        ...buildDemoSteps('headroom-low', safeModel),
        ...buildDemoSteps('schema-heal', safeModel),
        ...buildDemoSteps('cascade-escalate', safeModel),
        ...buildDemoSteps('memo-coalesce', safeModel),
        ...buildDemoSteps('media-repair', safeModel),
        ...buildDemoSteps('slo-tuner', safeModel),
        ...buildDemoSteps('thinking-guard', safeModel),
        ...buildDemoSteps('tool-minify', safeModel),
        ...buildDemoSteps('otlp-export', safeModel),
        ...buildDemoSteps('egress-dlp', safeModel),
        ...buildDemoSteps('budget-guard', safeModel),
        ...buildDemoSteps('chaos-battery', safeModel),
        ...buildDemoSteps('plugin-pipeline', safeModel),
        ...buildDemoSteps('realtime-voice', safeModel),
        ...buildDemoSteps('local-hybrid', safeModel),
      ];
    }
    // Default: refusal-heal
    return [
      {
        event: { type: 'refusal_detected', anomalyType: 'hard_refusal', routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-chat', reason: 'Buffered hard refusal intercepted before client flush (demo)' },
        counters: { refusalsDetected: 1 },
        ttftMs: 152, tps: 112.6, cacheHitRate: 85.0,
        sample: { tps: 112.6, ttftMs: 152, activeStreams: 2, healEvents: 1 },
      },
      {
        event: { type: 'self_heal_started', trigger: 'hard_refusal', strategy: 'engineering_reframe', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-chat' },
        counters: { selfHealsAttempted: 1 },
        ttftMs: 130, tps: 144.8, cacheHitRate: 86.1,
        sample: { tps: 144.8, ttftMs: 130, activeStreams: 2, healEvents: 1 },
      },
      {
        event: { type: 'self_heal_succeeded', trigger: 'hard_refusal', strategy: 'engineering_reframe', attempts: 1, routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-chat', latencyMs: 268, ttftMs: 109, tps: 184.4 },
        counters: { selfHealsSucceeded: 1 },
        routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
        ttftMs: 109, tps: 184.4, cacheHitRate: 87.8,
        sample: { tps: 184.4, ttftMs: 109, activeStreams: 1, healEvents: 1 },
      },
    ];
  }

  function buildDiagnosticsBundle(base, telemetry, source) {
    const exportedAt = new Date().toISOString();
    const m = telemetry.metrics;
    const summaryMarkdown = [
      '# ColdCoffee Diagnostic Bundle (Sanitized)',
      '',
      `- Exported At: ${exportedAt}`,
      `- Source: ${source} (demoActive=${Boolean(telemetry.demoActive)})`,
      `- Kernel: ${telemetry.kernel.name} v${telemetry.kernel.version} (running=${Boolean(telemetry.kernel.running)})`,
      `- Platform: ${process.platform} (${process.arch}) / Node ${process.version}`,
      `- Self-Heal: enabled=${Boolean(telemetry.selfHeal.enabled)}, mode=${telemetry.selfHeal.mode}, maxHealAttempts=${telemetry.selfHeal.maxHealAttempts}`,
      `- Requests: total=${m.totalRequests}, active=${m.activeSessions}, failovers=${m.totalFailovers}`,
      `- Self-Heal Metrics: refusals=${m.refusalsDetected}, healed=${m.selfHealsSucceeded}/${m.selfHealsAttempted}, fallbacks=${m.protocolFallbacks}, starvationHealed=${m.reasoningStarvationsHealed}, compactions=${m.contextCompactions}, normalizations=${m.modelNormalizations}, hedgesWon=${m.hedgesWon}, toolJsonRepaired=${m.toolJsonRepaired}, loopsBroken=${m.loopsBroken}/${m.loopsDetected}, continuations=${m.streamContinuations} (overlapTrimmed=${m.continuationOverlapTrimmedChars}), headroomLow=${m.headroomLowEvents}, schemaHeals=${m.schemaHealsLocal}L+${m.schemaHealsRetry}R/${m.schemaValidationsFailed}F, escalations=${m.escalationsSucceeded}/${m.escalationsTriggered} (rate=${m.escalationRate}), memo=${m.memoHits}H/${m.memoMisses}M (coalesced=${m.coalescedRequests}, entries=${m.memoEntries}, bytes=${m.memoBytes}), multimodalRepairs=${m.multimodalRepairs}, sloTuner=${m.sloTuner?.enabled ? 'on' : 'off'} (buf=${m.sloTuner?.effectiveBufferMs ?? 'n/a'}ms, hedge=${m.sloTuner?.effectiveHedgeMs ?? 'n/a'}ms, grad=${m.sloTuner?.globalGradient ?? 'n/a'}), toolMinified=${m.toolSchemasMinified} (-${m.toolSchemaTokensSavedEst}tok/${m.toolSchemaBytesSaved}B), thinkingRunaways=${m.thinkingRunawaysStopped} (tokens=${m.totalThinkingTokens}, active=${m.activeThinkingSessions}), otlp=${m.otlpSpansExported}exp/${m.otlpSpansQueued}q/${m.otlpExportFailures}err, budget=$${m.budget?.estimatedUsd ?? 0}/$${m.budget?.maxUsd ?? 2} (${m.budget?.status || 'ok'}), dlp=${m.egressSecretsDetected}det/${m.egressSecretsRedacted}red/${m.egressRequestsBlocked}blk, chaos=${m.chaos?.grade || 'STANDBY'} (${m.chaos?.faultsHealed ?? 0}/${m.chaos?.faultsInjected ?? 0}), plugins=${m.plugins?.active ?? 0}/${m.plugins?.total ?? 0} (inv=${m.plugins?.hookInvocations ?? 0}, sc=${m.plugins?.shortCircuits ?? 0}, err=${m.plugins?.hookErrors ?? 0}), realtime=${m.realtime?.activeSessions ?? 0}act/${m.realtime?.totalSessions ?? 0}tot (turns=${m.realtime?.totalTurns ?? 0}, cswsh=${m.realtime?.cswshBlocked ?? 0}), local=${m.localEngines?.onlineCount ?? 0}on/${m.localEngines?.totalModels ?? 0}mod (fb=${m.localEngines?.hybridFallbacks ?? 0})`,
      `- Latency/Cache: avgTtftMs=${m.avgTtftMs ?? 'n/a'}, p50TtftMs=${m.p50TtftMs ?? 'n/a'}, p95TtftMs=${m.p95TtftMs ?? 'n/a'}, p99TtftMs=${m.p99TtftMs ?? 'n/a'}, cacheHitPct=${m.cacheHitPct ?? 'n/a'}, estimatedTokensSaved=${m.estimatedTokensSaved}`,
      `- Circuits: total=${telemetry.circuits.summary.total}, closed=${telemetry.circuits.summary.closed}, halfOpen=${telemetry.circuits.summary.halfOpen}, open=${telemetry.circuits.summary.open}, waterfallSpans=${(telemetry.waterfall || []).length}`,
    ].join('\n');

    const rawBundle = {
      ok: true,
      sanitized: true,
      schemaVersion: '6.1.0',
      exportedAt,
      source,
      demoActive: telemetry.demoActive,
      environment: {
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
      },
      workbuddy: {
        skillsTotal: base.skillsTotal,
        workflowSkillsCount: base.workflowSkills.length,
        agentsCount: base.agents.length,
        commandsCount: base.commands.length,
        mcp: base.mcp,
      },
      kernel: telemetry.kernel,
      selfHeal: telemetry.selfHeal,
      ...(telemetry.watchdog ? { watchdog: telemetry.watchdog } : {}),
      ...(telemetry.hedging ? { hedging: telemetry.hedging } : {}),
      metrics: telemetry.metrics,
      circuits: telemetry.circuits,
      routes: telemetry.routes || telemetry.circuits.routes,
      omni: telemetry.omni || null,
      waterfall: telemetry.waterfall || [],
      throughputHistory: telemetry.throughputHistory,
      recentEvents: telemetry.events,
      relayLink: telemetry.relayLink,
      summaryMarkdown,
    };
    // Double-pass redaction on decoded JS strings (never regex-mutating raw JSON syntax).
    const scrubbedObj = scrubValue(rawBundle, extraPaths);
    return JSON.parse(JSON.stringify(scrubbedObj, (k, v) => (
      k && SENSITIVE_KEY_RE.test(k) ? '[redacted]' : (typeof v === 'string' ? scrubText(v, extraPaths) : v)
    )));
  }

  function applyCorsHeaders(req, headers) {
    const origin = req.headers?.origin;
    if (origin && isLoopbackOrigin(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers.Vary = 'Origin';
      headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type';
    }
  }

  function sendJson(req, res, statusCode, payload) {
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    applyCorsHeaders(req, headers);
    res.writeHead(statusCode, headers);
    res.end(JSON.stringify(scrubValue(payload, extraPaths)));
  }

  function openTelemetrySse(req, res) {
    const headers = {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
    };
    applyCorsHeaders(req, headers);
    res.writeHead(200, headers);
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    sseClients.add(res);
    ensureUpstreamSseBridge();

    const cleanup = () => {
      sseClients.delete(res);
      if (sseClients.size === 0) stopUpstreamSseBridge();
    };
    res.once('close', cleanup);
    res.once('error', cleanup);

    resolveLiveBundle().then((bundle) => {
      if (res.writableEnded || res.destroyed) return;
      const snap = buildTelemetryFromBundle(bundle);
      try {
        res.write(`event: snapshot\ndata: ${JSON.stringify(scrubValue(snap, extraPaths))}\n\n`);
      } catch {
        cleanup();
      }
    }).catch(() => {});
  }

  const server = http.createServer((req, res) => {
    const method = String(req.method || 'GET').toUpperCase();
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const hostHeader = req.headers?.host;
    const origin = req.headers?.origin;

    if (!isLoopbackHostHeader(hostHeader)) {
      sendJson(req, res, 403, { ok: false, error: 'Non-loopback host rejected' });
      return;
    }

    if (origin && !isLoopbackOrigin(origin)) {
      sendJson(req, res, 403, { ok: false, error: 'Non-loopback origin rejected' });
      return;
    }

    if (method === 'OPTIONS') {
      const headers = {};
      applyCorsHeaders(req, headers);
      res.writeHead(204, headers);
      res.end();
      return;
    }

    if (method === 'GET' && url.pathname === '/api/status') {
      const base = collectStatus({ workbuddyHome: home, here: rootDir, kernel });
      resolveLiveBundle().then((bundle) => {
        const telemetry = buildTelemetryFromBundle(bundle);
        base.kernel = telemetry.kernel;
        base.selfHeal = telemetry.selfHeal;
        base.telemetry = {
          demoActive: telemetry.demoActive,
          metrics: telemetry.metrics,
          throughputHistory: telemetry.throughputHistory,
          circuits: telemetry.circuits,
          selfHeal: telemetry.selfHeal,
          events: telemetry.events,
        };
        base.relayLink = telemetry.relayLink;
        sendJson(req, res, 200, base);
      }).catch(() => sendJson(req, res, 200, base));
      return;
    }

    if (method === 'GET' && url.pathname === '/api/telemetry/stream') {
      openTelemetrySse(req, res);
      return;
    }

    if (method === 'GET' && url.pathname === '/api/telemetry/traces') {
      resolveLiveBundle().then((bundle) => {
        const telemetry = buildTelemetryFromBundle(bundle);
        const query = {
          type: url.searchParams.get('type') || '',
          route: url.searchParams.get('route') || '',
          q: url.searchParams.get('q') || '',
          limit: url.searchParams.get('limit') || '50',
          order: url.searchParams.get('order') || 'asc',
          waterfall: telemetry.waterfall || [],
          routes: telemetry.circuits?.routes || [],
        };
        sendJson(req, res, 200, filterTraces(telemetry.events, query));
      }).catch(() => {
        sendJson(req, res, 200, filterTraces([], {}));
      });
      return;
    }

    if (method === 'GET' && url.pathname === '/api/telemetry/otlp') {
      const limit = clampInt(url.searchParams.get('limit') || '64', 1, 200, 64);
      const wantsDownload = url.searchParams.get('download') === '1' || url.searchParams.get('download') === 'true';
      (async () => {
        let liveOtlp = null;
        if (kernel) {
          liveOtlp = readOtlpFromKernel(kernel, limit);
        } else if (isLoopbackUrl(probeUrl)) {
          liveOtlp = await loopbackHttpJson(probeUrl, `/v1/kernel/traces/otlp?limit=${limit}`, { timeoutMs: 450 });
        }
        const liveSpanCount = Array.isArray(liveOtlp?.resourceSpans)
          ? liveOtlp.resourceSpans.reduce((acc, rs) => acc + (Array.isArray(rs?.scopeSpans) ? rs.scopeSpans.reduce((s, ss) => s + (Array.isArray(ss?.spans) ? ss.spans.length : 0), 0) : 0), 0)
          : 0;
        let payload;
        if (liveOtlp && Array.isArray(liveOtlp.resourceSpans) && (liveSpanCount > 0 || !demoOverlay.active)) {
          const scrubbed = scrubValue(liveOtlp, extraPaths);
          payload = JSON.parse(JSON.stringify(scrubbed, (k, v) => (
            k && SENSITIVE_KEY_RE.test(k) ? '[redacted]' : (typeof v === 'string' ? scrubText(v, extraPaths) : v)
          )));
        } else {
          const bundle = await resolveLiveBundle();
          const telemetry = buildTelemetryFromBundle(bundle);
          payload = buildOtlpPayloadFromWaterfall(telemetry.waterfall || [], {
            kernelVersion: telemetry.kernel?.version || '6.1.0',
            limit,
            extraPaths,
          });
        }
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const headers = {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-ColdCoffee-Sanitized': 'true',
          'X-ColdCoffee-Schema-Version': '6.1.0',
        };
        if (wantsDownload) {
          headers['Content-Disposition'] = `attachment; filename="coldcoffee-otlp-traces-${stamp}.json"`;
        }
        applyCorsHeaders(req, headers);
        res.writeHead(200, headers);
        res.end(JSON.stringify(payload, null, wantsDownload ? 2 : 0));
      })().catch(() => {
        sendJson(req, res, 200, buildOtlpPayloadFromWaterfall([], { kernelVersion: '6.1.0', limit, extraPaths }));
      });
      return;
    }

    if (method === 'GET' && url.pathname === '/api/telemetry') {
      const wantsSse = /text\/event-stream/i.test(String(req.headers.accept || ''))
        || url.searchParams.get('stream') === '1'
        || url.searchParams.get('sse') === '1';
      if (wantsSse) {
        openTelemetrySse(req, res);
        return;
      }
      resolveLiveBundle().then((bundle) => {
        sendJson(req, res, 200, buildTelemetryFromBundle(bundle));
      }).catch(() => {
        sendJson(req, res, 200, buildTelemetryFromBundle(resolveKernelBundle(null, rootDir, extraPaths)));
      });
      return;
    }

    if (url.pathname === '/api/self-heal') {
      if (method === 'GET') {
        resolveLiveBundle().then((bundle) => {
          const telemetry = buildTelemetryFromBundle(bundle);
          sendJson(req, res, 200, {
            ok: true,
            selfHeal: telemetry.selfHeal,
            source: kernel ? 'kernel' : (bundle.kernel.running ? 'remote-kernel' : 'local'),
          });
        }).catch(() => {
          sendJson(req, res, 200, { ok: true, selfHeal: localSelfHeal, source: 'local' });
        });
        return;
      }
      if (method === 'POST') {
        readJsonBody(req).then(async (body) => {
          if (body.mode !== undefined && (typeof body.mode !== 'string' || !SELF_HEAL_MODES.includes(body.mode.trim().toLowerCase()))) {
            sendJson(req, res, 400, { ok: false, error: `Invalid self-heal mode. Allowed: ${SELF_HEAL_MODES.join(', ')}` });
            return;
          }
          if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
            sendJson(req, res, 400, { ok: false, error: 'enabled must be a boolean' });
            return;
          }
          const next = sanitizeSelfHealConfig(body, localSelfHeal);
          localSelfHeal = next;
          let source = 'local';
          if (kernel) {
            const applied = applySelfHealToKernel(kernel, next);
            if (applied && typeof applied === 'object') {
              localSelfHeal = sanitizeSelfHealConfig(applied.selfHeal || applied, next);
            }
            source = 'kernel';
          } else if (isLoopbackUrl(probeUrl)) {
            const remote =
              (await loopbackHttpJson(probeUrl, '/kernel/self-heal', { method: 'POST', body: next, timeoutMs: 450 })) ||
              (await loopbackHttpJson(probeUrl, '/v1/kernel/self-heal', { method: 'POST', body: next, timeoutMs: 450 }));
            if (remote && typeof remote === 'object') {
              localSelfHeal = sanitizeSelfHealConfig(remote.selfHeal || remote, next);
              source = 'remote-kernel';
            }
          }
          const configEvent = {
            type: 'self_heal_config',
            ts: new Date().toISOString(),
            selfHeal: localSelfHeal,
            source,
          };
          broadcastSse('kernel:event', configEvent);
          broadcastSse('self_heal_config', configEvent);
          sendJson(req, res, 200, { ok: true, selfHeal: localSelfHeal, source });
        }).catch((err) => {
          sendJson(req, res, err.statusCode || 400, { ok: false, error: scrubText(err.message || 'Invalid request', extraPaths) });
        });
        return;
      }
      sendJson(req, res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }

    if (url.pathname === '/api/budget') {
      if (method === 'GET') {
        (async () => {
          let liveBudget = null;
          let source = 'local';
          if (kernel) {
            liveBudget = readBudgetFromKernel(kernel);
            source = 'kernel';
          } else if (isLoopbackUrl(probeUrl)) {
            liveBudget = await loopbackHttpJson(probeUrl, '/kernel/budget', { timeoutMs: 450 });
            if (liveBudget) source = 'remote-kernel';
          }
          const bundle = await resolveLiveBundle();
          const telemetry = buildTelemetryFromBundle(bundle);
          const config = sanitizeBudgetGuard(liveBudget?.config || telemetry.selfHeal.budgetGuard, localSelfHeal.budgetGuard);
          const rawBudget = liveBudget?.budget || (liveBudget && typeof liveBudget.estimatedUsd === 'number' ? liveBudget : null);
          const budget = (rawBudget && (!demoOverlay.active || rawBudget.estimatedUsd > 0 || rawBudget.totalTokens > 0))
            ? sanitizeBudgetMetrics(rawBudget, config)
            : sanitizeBudgetMetrics(telemetry.metrics.budget, config);
          sendJson(req, res, 200, { ok: true, budget, config, source });
        })().catch(() => {
          sendJson(req, res, 200, {
            ok: true,
            budget: sanitizeBudgetMetrics(demoOverlay.budget, localSelfHeal.budgetGuard),
            config: localSelfHeal.budgetGuard,
            source: 'local',
          });
        });
        return;
      }
      if (method === 'POST') {
        readJsonBody(req).then(async (body) => {
          if (body.onExceed !== undefined && (typeof body.onExceed !== 'string' || !BUDGET_EXCEED_ACTIONS.includes(body.onExceed.trim().toLowerCase()))) {
            sendJson(req, res, 400, { ok: false, error: `Invalid onExceed action. Allowed: ${BUDGET_EXCEED_ACTIONS.join(', ')}` });
            return;
          }
          if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
            sendJson(req, res, 400, { ok: false, error: 'enabled must be a boolean' });
            return;
          }
          const wantsReset = body.reset === true;
          const nextBudgetConfig = sanitizeBudgetGuard(body, localSelfHeal.budgetGuard);
          localSelfHeal = sanitizeSelfHealConfig({ ...localSelfHeal, budgetGuard: nextBudgetConfig }, localSelfHeal);
          if (wantsReset) {
            demoOverlay.budget = sanitizeBudgetMetrics({ enabled: nextBudgetConfig.enabled, estimatedUsd: 0, totalTokens: 0, ratio: 0, status: 'ok', warnings: 0, downgrades: 0, blocks: 0 }, nextBudgetConfig);
          } else if (demoOverlay.budget) {
            demoOverlay.budget = sanitizeBudgetMetrics({ ...demoOverlay.budget, enabled: nextBudgetConfig.enabled, maxUsd: nextBudgetConfig.maxUsdPerSession, maxTokens: nextBudgetConfig.maxTokensPerSession }, nextBudgetConfig);
          }
          let source = 'local';
          let liveBudgetRes = null;
          const kernelPatch = { ...nextBudgetConfig, ...(wantsReset ? { reset: true } : {}) };
          if (kernel) {
            liveBudgetRes = applyBudgetToKernel(kernel, kernelPatch);
            if (!liveBudgetRes) applySelfHealToKernel(kernel, localSelfHeal);
            source = 'kernel';
          } else if (isLoopbackUrl(probeUrl)) {
            liveBudgetRes = await loopbackHttpJson(probeUrl, '/kernel/budget', { method: 'POST', body: kernelPatch, timeoutMs: 450 });
            if (liveBudgetRes) source = 'remote-kernel';
            else {
              const remote = await loopbackHttpJson(probeUrl, '/kernel/self-heal', { method: 'POST', body: localSelfHeal, timeoutMs: 450 });
              if (remote) source = 'remote-kernel';
            }
          }
          const finalConfig = sanitizeBudgetGuard(liveBudgetRes?.config || nextBudgetConfig, nextBudgetConfig);
          localSelfHeal = sanitizeSelfHealConfig({ ...localSelfHeal, budgetGuard: finalConfig }, localSelfHeal);
          const rawBudget = liveBudgetRes?.budget || (liveBudgetRes && typeof liveBudgetRes.estimatedUsd === 'number' ? liveBudgetRes : null);
          const budget = rawBudget
            ? sanitizeBudgetMetrics(rawBudget, finalConfig)
            : sanitizeBudgetMetrics(demoOverlay.budget, finalConfig);
          const bundle = await resolveLiveBundle();
          broadcastSse('snapshot', buildTelemetryFromBundle(bundle));
          sendJson(req, res, 200, { ok: true, budget, config: finalConfig, reset: wantsReset, source });
        }).catch((err) => {
          sendJson(req, res, err.statusCode || 400, { ok: false, error: scrubText(err.message || 'Invalid request', extraPaths) });
        });
        return;
      }
      sendJson(req, res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }

    if (url.pathname === '/api/chaos') {
      if (method === 'GET') {
        (async () => {
          let liveChaos = null;
          let source = 'local';
          if (kernel) {
            liveChaos = readChaosFromKernel(kernel);
            source = 'kernel';
          } else if (isLoopbackUrl(probeUrl)) {
            liveChaos = await loopbackHttpJson(probeUrl, '/kernel/chaos', { timeoutMs: 450 });
            if (liveChaos) source = 'remote-kernel';
          }
          const bundle = await resolveLiveBundle();
          const telemetry = buildTelemetryFromBundle(bundle);
          const config = sanitizeChaosEngine(liveChaos?.config || telemetry.selfHeal.chaosEngine, localSelfHeal.chaosEngine);
          const rawChaos = liveChaos?.chaos || (liveChaos && typeof liveChaos.faultsInjected === 'number' ? liveChaos : null);
          const chaos = (rawChaos && (!demoOverlay.active || rawChaos.faultsInjected > 0 || rawChaos.enabled))
            ? sanitizeChaosMetrics(rawChaos, config, extraPaths)
            : sanitizeChaosMetrics(telemetry.metrics.chaos, config, extraPaths);
          sendJson(req, res, 200, { ok: true, chaos, config, vectors: CHAOS_VECTORS, source });
        })().catch(() => {
          sendJson(req, res, 200, {
            ok: true,
            chaos: sanitizeChaosMetrics(demoOverlay.chaos, localSelfHeal.chaosEngine, extraPaths),
            config: localSelfHeal.chaosEngine,
            vectors: CHAOS_VECTORS,
            source: 'local',
          });
        });
        return;
      }
      if (method === 'POST') {
        readJsonBody(req).then(async (body) => {
          const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
          if (!CHAOS_ACTIONS.includes(action)) {
            sendJson(req, res, 400, { ok: false, error: `Invalid chaos action. Allowed: ${CHAOS_ACTIONS.join(', ')}` });
            return;
          }
          const reqVectors = Array.isArray(body.vectors)
            ? [...new Set(body.vectors.map(v => String(v || '').trim().toLowerCase()).filter(v => CHAOS_VECTORS.includes(v)))]
            : undefined;
          const cleanPayload = {
            action,
            ...(reqVectors ? { vectors: reqVectors } : {}),
            ...(body.maxFaultCount !== undefined ? { maxFaultCount: clampInt(body.maxFaultCount, 1, 100, DEFAULT_CHAOS_ENGINE.maxFaultCount) } : {}),
            ...(body.ttlMs !== undefined ? { ttlMs: clampInt(body.ttlMs, 5000, 300000, DEFAULT_CHAOS_ENGINE.ttlMs) } : {}),
            ...(body.seed !== undefined ? { seed: clampInt(body.seed, 0, 0xFFFFFFFF, DEFAULT_CHAOS_ENGINE.seed) } : {}),
          };
          let source = 'local';
          let liveRes = null;
          if (kernel) {
            liveRes = await runChaosOnKernel(kernel, cleanPayload);
            source = 'kernel';
          } else if (isLoopbackUrl(probeUrl)) {
            liveRes = await loopbackHttpJson(probeUrl, '/kernel/chaos', {
              method: 'POST',
              body: cleanPayload,
              timeoutMs: action === 'run_battery' ? 10000 : 2500,
            });
            if (liveRes) source = 'remote-kernel';
          }
          if (liveRes && typeof liveRes === 'object') {
            const config = sanitizeChaosEngine(liveRes.config || localSelfHeal.chaosEngine, localSelfHeal.chaosEngine);
            localSelfHeal = sanitizeSelfHealConfig({ ...localSelfHeal, chaosEngine: config }, localSelfHeal);
            const rawChaos = liveRes.chaos || (typeof liveRes.faultsInjected === 'number' ? liveRes : null);
            const chaos = sanitizeChaosMetrics(rawChaos, config, extraPaths);
            const extraFields = {};
            if (Array.isArray(liveRes.drills)) {
              extraFields.drills = sanitizeChaosMetrics({ recentDrills: liveRes.drills }, config, extraPaths).recentDrills;
            }
            if (typeof liveRes.durationMs === 'number' && Number.isFinite(liveRes.durationMs)) {
              extraFields.durationMs = Math.max(0, Math.round(liveRes.durationMs));
            }
            if (liveRes.error) {
              extraFields.error = scrubText(liveRes.error, extraPaths);
            }
            const bundle = await resolveLiveBundle();
            broadcastSse('snapshot', buildTelemetryFromBundle(bundle));
            sendJson(req, res, 200, { ok: liveRes.ok !== false, action, chaos, config, source, ...extraFields });
            return;
          }
          // Standalone fallback
          if (action === 'arm') {
            const nextCfg = sanitizeChaosEngine({
              ...localSelfHeal.chaosEngine,
              enabled: true,
              vectors: reqVectors && reqVectors.length ? reqVectors : CHAOS_VECTORS.slice(0, 6),
              ...(cleanPayload.maxFaultCount !== undefined ? { maxFaultCount: cleanPayload.maxFaultCount } : {}),
              ...(cleanPayload.ttlMs !== undefined ? { ttlMs: cleanPayload.ttlMs } : {}),
            }, localSelfHeal.chaosEngine);
            localSelfHeal = sanitizeSelfHealConfig({ ...localSelfHeal, chaosEngine: nextCfg }, localSelfHeal);
            demoOverlay.active = true;
            demoOverlay.chaos = sanitizeChaosMetrics({
              ...(demoOverlay.chaos || {}),
              enabled: true,
              armedVectors: nextCfg.vectors,
              remainingFaults: nextCfg.maxFaultCount,
              ttlRemainingMs: nextCfg.ttlMs,
            }, nextCfg, extraPaths);
          } else if (action === 'disarm') {
            const nextCfg = sanitizeChaosEngine({ ...localSelfHeal.chaosEngine, enabled: false }, localSelfHeal.chaosEngine);
            localSelfHeal = sanitizeSelfHealConfig({ ...localSelfHeal, chaosEngine: nextCfg }, localSelfHeal);
            if (demoOverlay.chaos) {
              demoOverlay.chaos = sanitizeChaosMetrics({ ...demoOverlay.chaos, enabled: false, armedVectors: [], remainingFaults: 0, ttlRemainingMs: 0 }, nextCfg, extraPaths);
            }
          } else if (action === 'reset') {
            const nextCfg = sanitizeChaosEngine({ ...DEFAULT_CHAOS_ENGINE }, DEFAULT_CHAOS_ENGINE);
            localSelfHeal = sanitizeSelfHealConfig({ ...localSelfHeal, chaosEngine: nextCfg }, localSelfHeal);
            demoOverlay.chaos = sanitizeChaosMetrics(null, nextCfg, extraPaths);
          } else if (action === 'run_battery') {
            const steps = buildDemoSteps('chaos-battery');
            steps.forEach(step => applyDemoStep(step));
          }
          const bundle = await resolveLiveBundle();
          const snap = buildTelemetryFromBundle(bundle);
          broadcastSse('snapshot', snap);
          sendJson(req, res, 200, { ok: true, action, chaos: snap.metrics.chaos, config: localSelfHeal.chaosEngine, source });
        }).catch((err) => {
          sendJson(req, res, err.statusCode || 400, { ok: false, error: scrubText(err.message || 'Invalid request', extraPaths) });
        });
        return;
      }
      sendJson(req, res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }

    if (url.pathname === '/api/plugins') {
      if (method === 'GET') {
        (async () => {
          let livePlugins = null;
          let source = 'local';
          if (kernel) {
            livePlugins = readPluginsFromKernel(kernel);
            source = 'kernel';
          } else if (isLoopbackUrl(probeUrl)) {
            livePlugins = await loopbackHttpJson(probeUrl, '/kernel/plugins', { timeoutMs: 450 });
            if (livePlugins) source = 'remote-kernel';
          }
          const bundle = await resolveLiveBundle();
          const telemetry = buildTelemetryFromBundle(bundle);
          const rawPlugins = livePlugins?.plugins || (livePlugins && Array.isArray(livePlugins.list) ? livePlugins : null);
          const plugins = rawPlugins
            ? sanitizePluginsMetrics(rawPlugins, extraPaths)
            : sanitizePluginsMetrics(telemetry.metrics.plugins || localPlugins, extraPaths);
          sendJson(req, res, 200, { ok: true, plugins, list: plugins.list, source });
        })().catch(() => {
          const plugins = sanitizePluginsMetrics(localPlugins, extraPaths);
          sendJson(req, res, 200, { ok: true, plugins, list: plugins.list, source: 'local' });
        });
        return;
      }
      if (method === 'POST') {
        readJsonBody(req).then(async (body) => {
          const name = typeof body.name === 'string' ? body.name.trim() : '';
          if (!name) {
            sendJson(req, res, 400, { ok: false, error: 'Missing plugin name' });
            return;
          }
          if (body.failPolicy !== undefined) {
            const p = String(body.failPolicy || '').trim().toLowerCase();
            if (!PLUGIN_FAIL_POLICIES.includes(p)) {
              sendJson(req, res, 400, { ok: false, error: `Invalid failPolicy. Allowed: ${PLUGIN_FAIL_POLICIES.join(', ')}` });
              return;
            }
          }
          const cleanPatch = {
            name: scrubText(name, extraPaths).slice(0, 64),
            ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
            ...(body.failPolicy !== undefined ? { failPolicy: String(body.failPolicy).trim().toLowerCase() } : {}),
            ...(body.timeoutMs !== undefined ? { timeoutMs: clampInt(body.timeoutMs, 10, 2000, 250) } : {}),
            ...(body.priority !== undefined && Number.isFinite(Number(body.priority)) ? { priority: clampInt(body.priority, -1000, 10000, 100) } : {}),
          };
          let source = 'local';
          let liveRes = null;
          if (kernel) {
            liveRes = applyPluginToKernel(kernel, cleanPatch);
            source = 'kernel';
          } else if (isLoopbackUrl(probeUrl)) {
            liveRes = await loopbackHttpJson(probeUrl, '/kernel/plugins', { method: 'POST', body: cleanPatch, timeoutMs: 800 });
            if (liveRes) source = 'remote-kernel';
          }
          if (liveRes && typeof liveRes === 'object') {
            if (liveRes.ok === false && liveRes.notFound) {
              sendJson(req, res, 404, { ok: false, error: scrubText(liveRes.error || 'Plugin not found', extraPaths), source });
              return;
            }
            const rawPlugins = liveRes.plugins || (Array.isArray(liveRes.list) ? liveRes : null);
            const bundle = await resolveLiveBundle();
            const telemetry = buildTelemetryFromBundle(bundle);
            const plugins = rawPlugins
              ? sanitizePluginsMetrics(rawPlugins, extraPaths)
              : sanitizePluginsMetrics(telemetry.metrics.plugins, extraPaths);
            const plugin = liveRes.plugin
              ? sanitizePluginEntry(liveRes.plugin, extraPaths)
              : (plugins.list.find(x => x.name === cleanPatch.name) || null);
            broadcastSse('snapshot', telemetry);
            sendJson(req, res, liveRes.ok === false ? 400 : 200, {
              ok: liveRes.ok !== false,
              ...(liveRes.error ? { error: scrubText(liveRes.error, extraPaths) } : {}),
              plugin,
              plugins,
              list: plugins.list,
              source,
            });
            return;
          }
          // Standalone fallback
          const activeList = (demoOverlay.plugins?.list?.length ? demoOverlay.plugins.list : localPlugins.list).map(item => ({ ...item, hooks: [...item.hooks] }));
          const idx = activeList.findIndex(item => item.name === cleanPatch.name);
          if (idx === -1) {
            sendJson(req, res, 404, { ok: false, error: `Plugin "${cleanPatch.name}" not found`, source });
            return;
          }
          const updatedItem = sanitizePluginEntry({ ...activeList[idx], ...cleanPatch }, extraPaths);
          activeList[idx] = updatedItem;
          const nextPlugins = sanitizePluginsMetrics({
            ...(demoOverlay.plugins || localPlugins),
            total: activeList.length,
            active: activeList.filter(x => x.enabled).length,
            list: activeList,
          }, extraPaths);
          if (demoOverlay.plugins) demoOverlay.plugins = nextPlugins;
          else localPlugins = nextPlugins;
          const ev = {
            type: 'plugin_toggled',
            ts: new Date().toISOString(),
            plugin: updatedItem.name,
            enabled: updatedItem.enabled,
            failPolicy: updatedItem.failPolicy,
            timeoutMs: updatedItem.timeoutMs,
          };
          broadcastSse('plugin_toggled', ev);
          const bundle = await resolveLiveBundle();
          const snap = buildTelemetryFromBundle(bundle);
          broadcastSse('snapshot', snap);
          sendJson(req, res, 200, { ok: true, plugin: updatedItem, plugins: nextPlugins, list: nextPlugins.list, source });
        }).catch((err) => {
          sendJson(req, res, err.statusCode || 400, { ok: false, error: scrubText(err.message || 'Invalid request', extraPaths) });
        });
        return;
      }
      sendJson(req, res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }

    if (url.pathname === '/api/local-engines') {
      if (method === 'GET') {
        (async () => {
          let liveLocal = null;
          let source = 'local';
          if (kernel) {
            liveLocal = readLocalEnginesFromKernel(kernel);
            source = 'kernel';
          } else if (isLoopbackUrl(probeUrl)) {
            liveLocal = await loopbackHttpJson(probeUrl, '/kernel/local-engines', { timeoutMs: 450 });
            if (liveLocal) source = 'remote-kernel';
          }
          const bundle = await resolveLiveBundle();
          const telemetry = buildTelemetryFromBundle(bundle);
          const rawLocal = liveLocal?.localEngines || (liveLocal && Array.isArray(liveLocal.engines) ? liveLocal : null);
          const localEngines = rawLocal
            ? sanitizeLocalEnginesMetrics(rawLocal, localSelfHeal.localHybrid, extraPaths)
            : sanitizeLocalEnginesMetrics(telemetry.metrics.localEngines || localEnginesState, localSelfHeal.localHybrid, extraPaths);
          sendJson(req, res, 200, { ok: true, localEngines, engines: localEngines.engines, config: localSelfHeal.localHybrid, source });
        })().catch(() => {
          const localEngines = sanitizeLocalEnginesMetrics(localEnginesState, localSelfHeal.localHybrid, extraPaths);
          sendJson(req, res, 200, { ok: true, localEngines, engines: localEngines.engines, config: localSelfHeal.localHybrid, source: 'local' });
        });
        return;
      }
      sendJson(req, res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }

    if (url.pathname === '/api/local-engines/probe') {
      if (method === 'POST') {
        readJsonBody(req).then(async (body) => {
          const cleanOpts = {
            ...(body.timeoutMs !== undefined ? { timeoutMs: clampInt(body.timeoutMs, 50, 2000, 300) } : {}),
          };
          let source = 'local';
          let liveRes = null;
          if (kernel) {
            liveRes = await probeLocalEnginesOnKernel(kernel, cleanOpts);
            source = 'kernel';
          } else if (isLoopbackUrl(probeUrl)) {
            liveRes = await loopbackHttpJson(probeUrl, '/kernel/local-engines/probe', { method: 'POST', body: cleanOpts, timeoutMs: 3000 });
            if (liveRes) source = 'remote-kernel';
          }
          if (liveRes && typeof liveRes === 'object') {
            const rawLocal = liveRes.localEngines || (Array.isArray(liveRes.engines) ? liveRes : null);
            const bundle = await resolveLiveBundle();
            const telemetry = buildTelemetryFromBundle(bundle);
            const localEngines = rawLocal
              ? sanitizeLocalEnginesMetrics(rawLocal, localSelfHeal.localHybrid, extraPaths)
              : sanitizeLocalEnginesMetrics(telemetry.metrics.localEngines, localSelfHeal.localHybrid, extraPaths);
            broadcastSse('snapshot', telemetry);
            sendJson(req, res, 200, { ok: liveRes.ok !== false, localEngines, engines: localEngines.engines, config: localSelfHeal.localHybrid, source });
            return;
          }
          const nowIso = new Date().toISOString();
          const currentLocal = demoOverlay.localEngines || localEnginesState;
          const nextLocal = sanitizeLocalEnginesMetrics({
            ...currentLocal,
            lastProbeAt: nowIso,
            engines: currentLocal.engines?.length ? currentLocal.engines : DEFAULT_LOCAL_ENGINES_LIST.map(e => ({ ...e, models: [] })),
          }, localSelfHeal.localHybrid, extraPaths);
          if (demoOverlay.localEngines) demoOverlay.localEngines = nextLocal;
          else localEnginesState = nextLocal;
          const ev = {
            type: 'local_engines_probed',
            ts: nowIso,
            onlineCount: nextLocal.onlineCount,
            totalModels: nextLocal.totalModels,
            loopbackOnly: true,
          };
          broadcastSse('local_engines_probed', ev);
          const bundle = await resolveLiveBundle();
          const snap = buildTelemetryFromBundle(bundle);
          broadcastSse('snapshot', snap);
          sendJson(req, res, 200, { ok: true, localEngines: nextLocal, engines: nextLocal.engines, config: localSelfHeal.localHybrid, source });
        }).catch((err) => {
          sendJson(req, res, err.statusCode || 400, { ok: false, error: scrubText(err.message || 'Invalid request', extraPaths) });
        });
        return;
      }
      sendJson(req, res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }

    if (method === 'GET' && url.pathname === '/api/diagnostics/export') {
      const base = collectStatus({ workbuddyHome: home, here: rootDir, kernel });
      resolveLiveBundle().then((bundle) => {
        const telemetry = buildTelemetryFromBundle(bundle);
        const source = kernel ? 'kernel' : (bundle.kernel.running ? 'remote-kernel' : 'local');
        const diag = buildDiagnosticsBundle(base, telemetry, source);
        const wantsMarkdown = url.searchParams.get('format') === 'markdown';
        const wantsDownload = url.searchParams.get('download') === '1';
        const safeStamp = diag.exportedAt.replace(/[:.]/g, '-');
        const headers = {
          'Content-Type': wantsMarkdown ? 'text/markdown; charset=utf-8' : 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-ColdCoffee-Sanitized': 'true',
        };
        if (wantsDownload) {
          headers['Content-Disposition'] = `attachment; filename="coldcoffee-diagnostics-${safeStamp}.${wantsMarkdown ? 'md' : 'json'}"`;
        }
        applyCorsHeaders(req, headers);
        res.writeHead(200, headers);
        res.end(wantsMarkdown ? diag.summaryMarkdown : JSON.stringify(diag, null, 2));
      }).catch(() => {
        const fallbackBundle = resolveKernelBundle(null, rootDir, extraPaths);
        const diag = buildDiagnosticsBundle(base, buildTelemetryFromBundle(fallbackBundle), 'local');
        sendJson(req, res, 200, diag);
      });
      return;
    }

    if (method === 'POST' && (url.pathname === '/api/demo/inject' || url.pathname === '/api/telemetry/demo')) {
      readJsonBody(req).then(async (body) => {
        const scenario = typeof body.scenario === 'string' && body.scenario.trim()
          ? body.scenario.trim().toLowerCase()
          : 'refusal-heal';
        if (!DEMO_SCENARIOS.includes(scenario)) {
          sendJson(req, res, 400, { ok: false, error: `Unknown demo scenario. Allowed: ${DEMO_SCENARIOS.join(', ')}` });
          return;
        }
        if (scenario === 'reset') {
          resetDemoOverlay();
          const bundle = await resolveLiveBundle();
          const snap = buildTelemetryFromBundle(bundle);
          broadcastSse('snapshot', snap);
          sendJson(req, res, 200, { ok: true, scenario: 'reset', injected: [], telemetry: snap });
          return;
        }
        const instant = body.instant === true || body.intervalMs === 0;
        const intervalMs = instant ? 0 : clampInt(body.intervalMs, 0, 2000, 140);
        const steps = buildDemoSteps(scenario, body.model);

        if (intervalMs === 0) {
          const emitted = steps.map(step => applyDemoStep(step));
          const bundle = await resolveLiveBundle();
          const snap = buildTelemetryFromBundle(bundle);
          broadcastSse('snapshot', snap);
          sendJson(req, res, 200, { ok: true, scenario, injected: emitted, telemetry: snap });
          return;
        }

        const firstEvent = applyDemoStep(steps[0]);
        for (let i = 1; i < steps.length; i += 1) {
          const step = steps[i];
          const isLast = i === steps.length - 1;
          const timer = setTimeout(() => {
            demoTimers.delete(timer);
            applyDemoStep(step);
            if (isLast) {
              resolveLiveBundle().then((bundle) => {
                broadcastSse('snapshot', buildTelemetryFromBundle(bundle));
              }).catch(() => {});
            }
          }, intervalMs * i);
          if (typeof timer.unref === 'function') timer.unref();
          demoTimers.add(timer);
        }
        const bundle = await resolveLiveBundle();
        sendJson(req, res, 202, {
          ok: true,
          scenario,
          scheduledCount: steps.length,
          intervalMs,
          firstEvent,
          telemetry: buildTelemetryFromBundle(bundle),
        });
      }).catch((err) => {
        sendJson(req, res, err.statusCode || 400, { ok: false, error: scrubText(err.message || 'Invalid request', extraPaths) });
      });
      return;
    }

    const rel = url.pathname === '/' ? 'cockpit.html' : url.pathname.replace(/^\/+/, '');
    const target = path.resolve(rootDir, rel);
    if (!target.startsWith(rootDir + path.sep) && target !== path.join(rootDir, 'cockpit.html')) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404); res.end('Not found'); return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(target).pipe(res);
  });

  server.on('close', () => {
    clearInterval(heartbeatTimer);
    resetDemoOverlay();
    stopUpstreamSseBridge();
    if (typeof unsubscribeKernel === 'function') {
      try { unsubscribeKernel(); } catch {}
      unsubscribeKernel = null;
    }
    for (const client of sseClients) {
      try {
        if (!client.writableEnded && !client.destroyed) client.end();
      } catch {}
    }
    sseClients.clear();
  });

  return server;
}

function openBrowser(url, noOpen) {
  if (noOpen) return;
  if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '', url], { windowsHide: true });
  else if (process.platform === 'darwin') execFile('open', [url]);
  else execFile('xdg-open', [url]);
}

if (require.main === module) {
  const portArg = Number(process.env.COLDCOFFEE_COCKPIT_PORT || process.argv.find(a => a.startsWith('--port='))?.slice(7) || 0);
  const kernelUrlArg = process.argv.find(a => a.startsWith('--kernel-url='))?.slice(13) || process.env.COLDCOFFEE_KERNEL_URL || '';
  const noOpen = process.argv.includes('--no-open');
  const server = createCockpitServer({ here: __dirname, kernelUrl: kernelUrlArg });
  server.listen(Number.isInteger(portArg) && portArg >= 0 ? portArg : 0, '127.0.0.1', () => {
    const address = server.address();
    const url = `http://127.0.0.1:${address.port}/`;
    console.log(`COLDCOFFEE WORKBUDDY COCKPIT ONLINE: ${url}`);
    openBrowser(url, noOpen);
  });
}

module.exports = {
  collectStatus,
  createCockpitServer,
  sanitizeSelfHealConfig,
  sanitizeEscalationPolicy,
  sanitizeAdaptiveSloTuner,
  sanitizeSloTunerMetrics,
  sanitizeToolSchemaMinifier,
  sanitizeReasoningGuard,
  sanitizeOtlpExporter,
  sanitizeBudgetGuard,
  sanitizeEgressGuard,
  sanitizeBudgetMetrics,
  sanitizeTransformDiff,
  sanitizeChaosEngine,
  sanitizeChaosMetrics,
  sanitizePluginEntry,
  sanitizePluginsMetrics,
  sanitizeLocalHybrid,
  sanitizeRealtimeMetrics,
  sanitizeLocalEnginesMetrics,
  sanitizeHeadroom,
  sanitizeWaterfall,
  sanitizeCircuits,
  sanitizeCacheByProvider,
  sanitizeKernelMetrics,
  sanitizeKernelStatus,
  buildOtlpPayloadFromWaterfall,
  filterTraces,
  DEFAULT_SELF_HEAL,
  DEFAULT_ESCALATION_POLICY,
  DEFAULT_ADAPTIVE_SLO_TUNER,
  DEFAULT_TOOL_SCHEMA_MINIFIER,
  DEFAULT_REASONING_GUARD,
  DEFAULT_OTLP_EXPORTER,
  DEFAULT_BUDGET_GUARD,
  DEFAULT_EGRESS_GUARD,
  DEFAULT_CHAOS_ENGINE,
  DEFAULT_BUILTIN_PLUGINS,
  DEFAULT_PLUGINS_METRICS,
  PLUGIN_FAIL_POLICIES,
  PLUGIN_HOOK_NAMES,
  LOCAL_HYBRID_MODES,
  DEFAULT_LOCAL_HYBRID,
  DEFAULT_LOCAL_ENGINES_LIST,
  BUDGET_EXCEED_ACTIONS,
  EGRESS_MODES,
  CHAOS_VECTORS,
  CHAOS_ACTIONS,
  SELF_HEAL_MODES,
  DEMO_SCENARIOS,
  TRACE_FILTER_GROUPS,
  V52_NAMED_EVENTS,
  V53_NAMED_EVENTS,
  V54_NAMED_EVENTS,
  V55_NAMED_EVENTS,
  V56_NAMED_EVENTS,
  V57_NAMED_EVENTS,
  V58_NAMED_EVENTS,
  V59_NAMED_EVENTS,
  V60_NAMED_EVENTS,
  V61_NAMED_EVENTS,
};

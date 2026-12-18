'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { KeyVault } = require('./vault');
const { CredentialBridge, baseUrl, sanitizeApiKey } = require('./bridge');
const { MagpieEngine } = require('./engine');
const { ClientConnector } = require('./clients');
const { projector, totalsView, groupRevision } = require('./trace-view');
const { readConfig, object } = require('./config-store');
const { diagnoseRelayHttpError } = require('../relay-adapter');
const PIN = require('./upstream.json');
const RECOVERY_REQUIRED = '中转更新与恢复未完成，网关接入已停用。请检查本机存储权限后重新验证该中转。';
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
  Object.freeze({ name: 'trace-tagger', version: '6.1.0', priority: 10, enabled: true, failPolicy: 'open', timeoutMs: 250, hooks: Object.freeze(['onRequest', 'onResponse']), invocations: 0, errors: 0, avgMs: 0 }),
  Object.freeze({ name: 'cost-header-tagger', version: '6.1.0', priority: 90, enabled: true, failPolicy: 'open', timeoutMs: 250, hooks: Object.freeze(['onResponse']), invocations: 0, errors: 0, avgMs: 0 }),
]);
const LOCAL_HYBRID_MODES = Object.freeze(['off', 'cloud-first-local-fallback', 'local-first-cloud-escalate']);
const DEFAULT_LOCAL_HYBRID = Object.freeze({ enabled: false, mode: 'cloud-first-local-fallback', maxContextTokens: 8192 });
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
const MAX_HISTORY_SAMPLES = 60;
const MAX_RECENT_EVENTS = 40;
const ROUTE_OUTCOME_VALUES = new Set(['ok', 'healed', 'fallback', 'error']);
const MAX_ROUTE_OUTCOMES = 12;
const HEADROOM_STATUSES = new Set(['ok', 'low', 'critical', 'unknown']);
const MAX_WATERFALL_ENTRIES = 20;
const CACHE_PROVIDERS = Object.freeze(['openai', 'anthropic', 'gemini', 'deepseek']);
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
const SENSITIVE_KEY_RE = /^(?:authorization|proxy[-_]?authorization|x[-_]?api[-_]?key|api[-_]?key|apikey|auth[-_]?token|access[-_]?token|refresh[-_]?token|secret|client[-_]?secret|private[-_]?key|password|passwd|cookie|set[-_]?cookie|bearer|session[-_]?token|credential|webkey|token)$/i;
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

function round1(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

function round4(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

function computePercentile(values, pct) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * (pct / 100)) - 1));
  return round1(sorted[idx]);
}

function normalizeHeadroom(raw) {
  const h = raw && typeof raw === 'object' ? raw : null;
  if (!h) {
    return { ratio: null, pct: null, remainingRequests: null, limitRequests: null, remainingTokens: null, limitTokens: null, resetInMs: 0, status: 'unknown' };
  }
  const optInt = v => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : null);
  const remainingRequests = optInt(h.remainingRequests);
  const limitRequests = optInt(h.limitRequests);
  const remainingTokens = optInt(h.remainingTokens);
  const limitTokens = optInt(h.limitTokens);
  let ratio = h.ratio !== null && h.ratio !== undefined && Number.isFinite(Number(h.ratio))
    ? round4(Math.min(1, Math.max(0, Number(h.ratio)))) : null;
  if (ratio === null) {
    const ratios = [];
    if (remainingRequests !== null && limitRequests > 0) ratios.push(remainingRequests / limitRequests);
    if (remainingTokens !== null && limitTokens > 0) ratios.push(remainingTokens / limitTokens);
    if (ratios.length) ratio = round4(Math.min(1, Math.max(0, Math.min(...ratios))));
  }
  const pct = h.pct !== null && h.pct !== undefined && Number.isFinite(Number(h.pct))
    ? round1(Math.min(100, Math.max(0, Number(h.pct)))) : (ratio !== null ? round1(ratio * 100) : null);
  const resetInMs = Math.max(0, Math.min(300000, Math.round(Number(h.resetInMs) || 0)));
  const rawStatus = String(h.status || '').trim().toLowerCase();
  const status = HEADROOM_STATUSES.has(rawStatus)
    ? rawStatus
    : (ratio === null ? 'unknown' : (ratio < 0.05 || (remainingRequests !== null && remainingRequests <= 1)) ? 'critical' : ratio < 0.15 ? 'low' : 'ok');
  return { ratio, pct, remainingRequests, limitRequests, remainingTokens, limitTokens, resetInMs, status };
}

function normalizeTransformDiff(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const before = raw.before && typeof raw.before === 'object' && !Array.isArray(raw.before) ? { ...raw.before } : {};
  const after = raw.after && typeof raw.after === 'object' && !Array.isArray(raw.after) ? { ...raw.after } : {};
  const changes = Array.isArray(raw.changes)
    ? raw.changes.slice(0, 16).filter(c => c && typeof c === 'object').map(c => {
        const kind = String(c.kind || 'changed').trim().toLowerCase();
        const row = { path: String(c.path || '').slice(0, 96), kind: DIFF_KINDS.has(kind) ? kind : 'changed' };
        if (c.before !== undefined) row.before = c.before;
        if (c.after !== undefined) row.after = c.after;
        return row;
      })
    : [];
  return { before, after, changes };
}

function normalizeWaterfallEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw.phases && typeof raw.phases === 'object' ? raw.phases : {};
  const f = raw.flags && typeof raw.flags === 'object' ? raw.flags : {};
  const numMs = v => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? round1(Math.max(0, Number(v))) : 0);
  const optPct = v => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? round1(Math.min(100, Math.max(0, Number(v)))) : null);
  const ttftMs = raw.ttftMs !== null && raw.ttftMs !== undefined && Number.isFinite(Number(raw.ttftMs))
    ? round1(Math.max(0, Number(raw.ttftMs))) : numMs(p.ttftMs);
  const rawTraceId = typeof raw.traceId === 'string' ? raw.traceId.trim().toLowerCase() : '';
  const traceId = /^[0-9a-f]{32}$/.test(rawTraceId) ? rawTraceId : '';
  return {
    id: String(raw.id || '').slice(0, 64),
    traceId,
    ts: typeof raw.ts === 'string' && raw.ts.trim() ? raw.ts.trim().slice(0, 40) : new Date().toISOString(),
    routeId: String(raw.routeId || '').slice(0, 64),
    model: String(raw.model || '').slice(0, 64),
    protocol: String(raw.protocol || '').slice(0, 32),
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
      budgetAction: typeof f.budgetAction === 'string' && f.budgetAction.trim() ? f.budgetAction.trim().slice(0, 24) : null,
      chaosDrill: Boolean(f.chaosDrill),
      pluginShortCircuit: Boolean(f.pluginShortCircuit),
      realtimeSession: Boolean(f.realtimeSession),
      localFallback: Boolean(f.localFallback),
    },
    transformDiff: normalizeTransformDiff(raw.transformDiff),
  };
}

function normalizeWaterfall(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-MAX_WATERFALL_ENTRIES).map(normalizeWaterfallEntry).filter(Boolean);
}

function normalizeCircuits(rawCircuits, fallbackRoutes = null) {
  const src = rawCircuits && typeof rawCircuits === 'object' ? rawCircuits : {};
  const summarySrc = src.summary && typeof src.summary === 'object' ? src.summary : {};
  const fallbackHeadroomById = new Map();
  const fallbackRouteMetaById = new Map();
  if (Array.isArray(fallbackRoutes)) {
    for (const fr of fallbackRoutes) {
      if (!fr || typeof fr !== 'object') continue;
      const fid = String(fr.routeId || fr.id || '').trim();
      if (fid) {
        if (fr.headroom && typeof fr.headroom === 'object') fallbackHeadroomById.set(fid, fr.headroom);
        fallbackRouteMetaById.set(fid, fr);
      }
    }
  }
  const sourceRoutes = Array.isArray(src.routes) && src.routes.length > 0
    ? src.routes
    : (Array.isArray(fallbackRoutes) ? fallbackRoutes : []);
  const routes = sourceRoutes.slice(0, 32).filter(r => r && typeof r === 'object').map(r => {
        const rawOutcomes = Array.isArray(r.recentOutcomes) ? r.recentOutcomes : [];
        const recentOutcomes = rawOutcomes
          .slice(-MAX_ROUTE_OUTCOMES)
          .map(o => String(o || '').trim().toLowerCase())
          .filter(o => ROUTE_OUTCOME_VALUES.has(o));
        const rawDetails = Array.isArray(r.recentOutcomeDetails) ? r.recentOutcomeDetails : [];
        const recentOutcomeDetails = rawDetails
          .slice(-MAX_ROUTE_OUTCOMES)
          .filter(d => d && typeof d === 'object')
          .map(d => {
            const outcome = String(d.outcome || '').trim().toLowerCase();
            return {
              outcome: ROUTE_OUTCOME_VALUES.has(outcome) ? outcome : 'ok',
              ttftMs: d.ttftMs !== null && d.ttftMs !== undefined && Number.isFinite(Number(d.ttftMs))
                ? round1(Math.max(0, Number(d.ttftMs))) : null,
              ts: typeof d.ts === 'string' && d.ts.trim() ? d.ts.trim().slice(0, 40) : null,
            };
          });
        const rawTtft = r.ttftEwmaMs ?? r.ewmaTtftMs;
        const ewmaTtft = rawTtft !== null && rawTtft !== undefined && Number.isFinite(Number(rawTtft))
          ? round1(Math.max(0, Number(rawTtft))) : null;
        const rawLat = r.latencyEwmaMs ?? r.ewmaLatencyMs;
        const ewmaLat = rawLat !== null && rawLat !== undefined && Number.isFinite(Number(rawLat))
          ? round1(Math.max(0, Number(rawLat))) : null;
        const routeId = String(r.routeId || r.id || '').slice(0, 64);
        const errorCount = Math.max(0, Math.round(Number(r.errorCount ?? r.failures) || 0));
        return {
          id: routeId,
          routeId,
          name: String(r.name || routeId).slice(0, 64),
          state: String(r.state || 'CLOSED').slice(0, 16),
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
            ? Math.max(0, Math.round(Number(r.openUntil))) : null,
          minTtftMs: (() => {
            const rawMin = r.minTtftMs ?? fallbackRouteMetaById.get(routeId)?.minTtftMs;
            return rawMin !== null && rawMin !== undefined && Number.isFinite(Number(rawMin))
              ? round1(Math.max(0, Number(rawMin))) : null;
          })(),
          latencyGradient: (() => {
            const rawGrad = r.latencyGradient ?? fallbackRouteMetaById.get(routeId)?.latencyGradient;
            return rawGrad !== null && rawGrad !== undefined && Number.isFinite(Number(rawGrad))
              ? round4(Math.min(1, Math.max(0.5, Number(rawGrad)))) : 1;
          })(),
          headroom: normalizeHeadroom(r.headroom || fallbackHeadroomById.get(routeId)),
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

function inferSelfHealMode(cfg) {
  if (!cfg.enabled) return 'off';
  if (!cfg.enableReframing) return 'passive';
  if (cfg.maxHealAttempts >= 4 || cfg.bufferChars >= 320) return 'aggressive';
  return 'balanced';
}

function normalizeEscalationPolicy(raw, fallback = DEFAULT_ESCALATION_POLICY) {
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

function normalizeAdaptiveSloTuner(raw, fallback = DEFAULT_ADAPTIVE_SLO_TUNER) {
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

function normalizeSloTunerMetrics(raw) {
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

function normalizeToolSchemaMinifier(raw, fallback = DEFAULT_TOOL_SCHEMA_MINIFIER) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_TOOL_SCHEMA_MINIFIER, ...fallback } : { ...DEFAULT_TOOL_SCHEMA_MINIFIER };
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    maxDescChars: clampInt(src.maxDescChars ?? base.maxDescChars, 40, 1024, DEFAULT_TOOL_SCHEMA_MINIFIER.maxDescChars),
  };
}

function normalizeReasoningGuard(raw, fallback = DEFAULT_REASONING_GUARD) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_REASONING_GUARD, ...fallback } : { ...DEFAULT_REASONING_GUARD };
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : base.enabled !== false,
    maxThinkingTokens: clampInt(src.maxThinkingTokens ?? base.maxThinkingTokens, 256, 200000, DEFAULT_REASONING_GUARD.maxThinkingTokens),
    maxThinkingMs: clampInt(src.maxThinkingMs ?? base.maxThinkingMs, 1000, 600000, DEFAULT_REASONING_GUARD.maxThinkingMs),
    enableThinkingLoopBreak: typeof src.enableThinkingLoopBreak === 'boolean' ? src.enableThinkingLoopBreak : base.enableThinkingLoopBreak !== false,
  };
}

function isLoopbackHostname(host) {
  const clean = String(host || '').trim().toLowerCase();
  return clean === '127.0.0.1' || clean === 'localhost' || clean === '::1' || clean === '[::1]';
}

function normalizeOtlpExporter(raw, fallback = DEFAULT_OTLP_EXPORTER) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_OTLP_EXPORTER, ...fallback } : { ...DEFAULT_OTLP_EXPORTER };
  const src = raw && typeof raw === 'object' ? raw : {};
  const allowRemoteEndpoint = typeof src.allowRemoteEndpoint === 'boolean' ? src.allowRemoteEndpoint : Boolean(base.allowRemoteEndpoint);
  let endpoint = DEFAULT_OTLP_EXPORTER.endpoint;
  const candidate = typeof (src.endpoint ?? base.endpoint) === 'string' && String(src.endpoint ?? base.endpoint).trim()
    ? String(src.endpoint ?? base.endpoint).trim()
    : DEFAULT_OTLP_EXPORTER.endpoint;
  try {
    const parsed = new URL(candidate);
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && (allowRemoteEndpoint || isLoopbackHostname(parsed.hostname))) {
      parsed.username = '';
      parsed.password = '';
      endpoint = parsed.toString().slice(0, 256);
    }
  } catch {}
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    endpoint,
    batchSize: clampInt(src.batchSize ?? base.batchSize, 1, 256, DEFAULT_OTLP_EXPORTER.batchSize),
    flushIntervalMs: clampInt(src.flushIntervalMs ?? base.flushIntervalMs, 250, 60000, DEFAULT_OTLP_EXPORTER.flushIntervalMs),
    maxQueueSpans: clampInt(src.maxQueueSpans ?? base.maxQueueSpans, 16, 4096, DEFAULT_OTLP_EXPORTER.maxQueueSpans),
    timeoutMs: clampInt(src.timeoutMs ?? base.timeoutMs, 500, 30000, DEFAULT_OTLP_EXPORTER.timeoutMs),
    allowRemoteEndpoint,
  };
}

function normalizeBudgetGuard(raw, fallback = DEFAULT_BUDGET_GUARD) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_BUDGET_GUARD, ...fallback } : { ...DEFAULT_BUDGET_GUARD };
  const src = raw && typeof raw === 'object' ? raw : {};
  const usdRaw = src.maxUsdPerSession ?? src.maxUsd ?? base.maxUsdPerSession;
  const maxUsdPerSession = Number.isFinite(Number(usdRaw)) ? round4(Math.min(10000, Math.max(0.01, Number(usdRaw)))) : DEFAULT_BUDGET_GUARD.maxUsdPerSession;
  const maxTokensPerSession = clampInt(src.maxTokensPerSession ?? src.maxTokens ?? base.maxTokensPerSession, 1000, 100000000, DEFAULT_BUDGET_GUARD.maxTokensPerSession);
  const warnRaw = src.warnAtRatio ?? base.warnAtRatio;
  const warnAtRatio = Number.isFinite(Number(warnRaw)) ? round4(Math.min(0.99, Math.max(0.1, Number(warnRaw)))) : DEFAULT_BUDGET_GUARD.warnAtRatio;
  const rawAction = String(src.onExceed ?? base.onExceed ?? DEFAULT_BUDGET_GUARD.onExceed).trim().toLowerCase();
  const onExceed = BUDGET_EXCEED_ACTIONS.includes(rawAction) ? rawAction : DEFAULT_BUDGET_GUARD.onExceed;
  const downgradeModel = typeof (src.downgradeModel ?? base.downgradeModel) === 'string' ? String(src.downgradeModel ?? base.downgradeModel).trim().slice(0, 64) : '';
  const downgradeEffort = typeof (src.downgradeEffort ?? base.downgradeEffort) === 'string' ? (String(src.downgradeEffort ?? base.downgradeEffort).trim().toLowerCase().slice(0, 16) || 'low') : 'low';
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

function normalizeEgressGuard(raw, fallback = DEFAULT_EGRESS_GUARD) {
  const base = fallback && typeof fallback === 'object' ? { ...DEFAULT_EGRESS_GUARD, ...fallback } : { ...DEFAULT_EGRESS_GUARD };
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawMode = String(src.mode ?? base.mode ?? DEFAULT_EGRESS_GUARD.mode).trim().toLowerCase();
  const mode = EGRESS_MODES.includes(rawMode) ? rawMode : DEFAULT_EGRESS_GUARD.mode;
  const entRaw = src.entropyThreshold ?? base.entropyThreshold;
  const entropyThreshold = Number.isFinite(Number(entRaw)) ? round4(Math.min(6, Math.max(3, Number(entRaw)))) : DEFAULT_EGRESS_GUARD.entropyThreshold;
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(base.enabled),
    mode,
    entropyThreshold,
    reversibleUnmask: typeof src.reversibleUnmask === 'boolean' ? src.reversibleUnmask : Boolean(base.reversibleUnmask),
  };
}

function normalizeBudgetMetrics(raw, fallbackConfig = DEFAULT_BUDGET_GUARD) {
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

function normalizeChaosEngine(raw, fallback = DEFAULT_CHAOS_ENGINE) {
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

function normalizeChaosMetrics(raw, fallbackConfig = DEFAULT_CHAOS_ENGINE) {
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
    ? round1(Math.max(0, Number(c.meanRecoveryMs))) : null;
  const rawGrade = String(c.grade || '').trim().toUpperCase();
  const grade = CHAOS_GRADES.has(rawGrade)
    ? rawGrade
    : (!faultsInjected || recoveryRatePct === null ? 'STANDBY' : recoveryRatePct >= 98 ? 'A+' : recoveryRatePct >= 90 ? 'A' : recoveryRatePct >= 75 ? 'B' : 'C');
  const recentDrills = Array.isArray(c.recentDrills)
    ? c.recentDrills.slice(-16).filter(d => d && typeof d === 'object').map((d, idx) => ({
        id: String(d.id || `drill-${idx + 1}`).slice(0, 64),
        ts: typeof d.ts === 'string' && d.ts.trim() ? d.ts.trim().slice(0, 40) : new Date().toISOString(),
        vector: CHAOS_VECTORS.includes(String(d.vector || '').trim().toLowerCase()) ? String(d.vector).trim().toLowerCase() : 'refusal_burst',
        recovered: Boolean(d.recovered),
        recoveryMs: round1(Math.max(0, Number(d.recoveryMs) || 0)),
        strategy: String(d.strategy || '').slice(0, 64),
        detail: String(d.detail || '').slice(0, 160),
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

function normalizePluginEntry(raw) {
  const item = raw && typeof raw === 'object' ? raw : {};
  const rawPolicy = String(item.failPolicy || '').trim().toLowerCase();
  const failPolicy = PLUGIN_FAIL_POLICIES.includes(rawPolicy) ? rawPolicy : 'open';
  const rawHooks = Array.isArray(item.hooks) ? item.hooks : [];
  const hooks = [...new Set(rawHooks.map(h => String(h || '').trim()).filter(h => PLUGIN_HOOK_NAMES.includes(h)))];
  return {
    name: String(item.name || 'plugin').slice(0, 64) || 'plugin',
    version: String(item.version || '1.0.0').slice(0, 32) || '1.0.0',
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

function normalizePluginsMetrics(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const rawList = Array.isArray(p.list) ? p.list : (Array.isArray(p.plugins) ? p.plugins : []);
  const list = rawList.slice(0, 64).filter(x => x && typeof x === 'object').map(normalizePluginEntry);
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

function createDefaultLocalPlugins() {
  return normalizePluginsMetrics({
    total: DEFAULT_BUILTIN_PLUGINS.length,
    active: DEFAULT_BUILTIN_PLUGINS.length,
    hookInvocations: 0,
    hookErrors: 0,
    shortCircuits: 0,
    list: DEFAULT_BUILTIN_PLUGINS.map(p => ({ ...p, hooks: [...p.hooks] })),
  });
}

function normalizeLocalHybrid(raw, fallback = DEFAULT_LOCAL_HYBRID) {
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

function normalizeRealtimeMetrics(raw) {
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

function normalizeLocalEnginesMetrics(raw, fallbackConfig = DEFAULT_LOCAL_HYBRID) {
  const l = raw && typeof raw === 'object' ? raw : {};
  const cfg = fallbackConfig && typeof fallbackConfig === 'object' ? fallbackConfig : DEFAULT_LOCAL_HYBRID;
  const rawMode = String(l.mode ?? cfg.mode ?? DEFAULT_LOCAL_HYBRID.mode).trim().toLowerCase();
  const mode = LOCAL_HYBRID_MODES.includes(rawMode) ? rawMode : DEFAULT_LOCAL_HYBRID.mode;
  const rawEngines = Array.isArray(l.engines) ? l.engines : [];
  const engines = rawEngines.slice(0, 16).filter(e => e && typeof e === 'object').map((e, idx) => {
    const models = Array.isArray(e.models) ? [...new Set(e.models.slice(0, 64).filter(m => typeof m === 'string' && m.trim()).map(m => m.trim().slice(0, 96)))] : [];
    const status = String(e.status || '').trim().toLowerCase() === 'online' ? 'online' : 'offline';
    const latencyMs = e.latencyMs !== null && e.latencyMs !== undefined && Number.isFinite(Number(e.latencyMs)) ? round1(Math.max(0, Number(e.latencyMs))) : null;
    return {
      id: String(e.id || `local-${idx + 1}`).slice(0, 32) || `local-${idx + 1}`,
      label: String(e.label || e.id || 'Local Engine').slice(0, 48) || 'Local Engine',
      port: clampInt(e.port, 1, 65535, 11434),
      status,
      latencyMs,
      modelCount: Math.max(models.length, Math.max(0, Math.round(Number(e.modelCount) || 0))),
      models,
    };
  });
  const computedOnline = engines.filter(e => e.status === 'online').length;
  const computedModels = engines.reduce((acc, e) => acc + e.modelCount, 0);
  const lastProbeAt = typeof l.lastProbeAt === 'string' && l.lastProbeAt.trim() ? l.lastProbeAt.trim().slice(0, 40) : null;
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

function createDefaultLocalEnginesState(fallbackConfig = DEFAULT_LOCAL_HYBRID) {
  return normalizeLocalEnginesMetrics({
    enabled: Boolean(fallbackConfig?.enabled),
    mode: fallbackConfig?.mode || DEFAULT_LOCAL_HYBRID.mode,
    lastProbeAt: null,
    onlineCount: 0,
    totalModels: 0,
    hybridFallbacks: 0,
    engines: DEFAULT_LOCAL_ENGINES_LIST.map(e => ({ ...e, models: [] })),
  }, fallbackConfig);
}

function buildOtlpPayloadFromWaterfall(waterfall, { kernelVersion = '6.1.0', limit = 64 } = {}) {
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
    const model = String(w.model || 'unknown');
    const provider = inferProvider(w.protocol, model);
    const flags = w.flags && typeof w.flags === 'object' ? w.flags : {};
    const status = Number.isFinite(Number(w.status)) ? Math.round(Number(w.status)) : 200;
    const attributes = [
      { key: 'gen_ai.operation.name', value: { stringValue: 'chat' } },
      { key: 'gen_ai.provider.name', value: { stringValue: provider } },
      { key: 'gen_ai.request.model', value: { stringValue: model } },
      { key: 'gen_ai.response.model', value: { stringValue: model } },
      { key: 'http.response.status_code', value: { intValue: String(status) } },
      { key: 'coldcoffee.route_id', value: { stringValue: String(w.routeId || 'primary') } },
      { key: 'coldcoffee.protocol', value: { stringValue: String(w.protocol || 'openai-chat') } },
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
  const version = String(kernelVersion || '6.1.0');
  return {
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
}

function normalizeSelfHealConfig(raw, fallback = DEFAULT_SELF_HEAL) {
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
  const escalationPolicy = normalizeEscalationPolicy(src.escalationPolicy, base.escalationPolicy);
  const enableMemoCache = typeof src.enableMemoCache === 'boolean'
    ? src.enableMemoCache
    : base.enableMemoCache !== false;
  const enableCoalescing = typeof src.enableCoalescing === 'boolean'
    ? src.enableCoalescing
    : base.enableCoalescing !== false;
  const memoTtlMs = clampInt(src.memoTtlMs ?? base.memoTtlMs, 1000, 3600000, DEFAULT_SELF_HEAL.memoTtlMs);
  const memoMaxEntries = clampInt(src.memoMaxEntries ?? base.memoMaxEntries, 8, 512, DEFAULT_SELF_HEAL.memoMaxEntries);
  const memoMaxBytes = clampInt(src.memoMaxBytes ?? base.memoMaxBytes, 65536, 67108864, DEFAULT_SELF_HEAL.memoMaxBytes);
  const enableMultimodalNormalize = typeof src.enableMultimodalNormalize === 'boolean'
    ? src.enableMultimodalNormalize
    : base.enableMultimodalNormalize !== false;
  const adaptiveSloTuner = normalizeAdaptiveSloTuner(src.adaptiveSloTuner, base.adaptiveSloTuner);
  const toolSchemaMinifier = normalizeToolSchemaMinifier(src.toolSchemaMinifier, base.toolSchemaMinifier);
  const reasoningGuard = normalizeReasoningGuard(src.reasoningGuard, base.reasoningGuard);
  const otlpExporter = normalizeOtlpExporter(src.otlpExporter, base.otlpExporter);
  const budgetGuard = normalizeBudgetGuard(src.budgetGuard, base.budgetGuard);
  const egressGuard = normalizeEgressGuard(src.egressGuard, base.egressGuard);
  const chaosEngine = normalizeChaosEngine(src.chaosEngine, base.chaosEngine);
  const localHybrid = normalizeLocalHybrid(src.localHybrid, base.localHybrid);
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

function normalizeCacheByProvider(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const p of CACHE_PROVIDERS) {
    const b = src[p] && typeof src[p] === 'object' ? src[p] : {};
    const promptTokens = Math.max(0, Math.round(Number(b.promptTokens ?? b.inputTokens ?? 0) || 0));
    const cachedTokens = Math.max(0, Math.round(Number(b.cachedTokens ?? b.cacheReadTokens ?? 0) || 0));
    const cacheWriteTokens = Math.max(0, Math.round(Number(b.cacheWriteTokens ?? b.cacheCreationTokens ?? 0) || 0));
    const estimatedTokensSaved = b.estimatedTokensSaved !== undefined && b.estimatedTokensSaved !== null
      ? Math.max(0, Math.round(Number(b.estimatedTokensSaved) || 0))
      : Math.max(0, Math.round(Number(b.tokensSaved ?? cachedTokens) || 0));
    const requests = Math.max(0, Math.round(Number(b.requests ?? b.count ?? 0) || 0));
    const rates = normalizeRateAndPct(b.hitRate ?? b.cacheHitRate, b.hitPct ?? b.cacheHitPct, cachedTokens, promptTokens);
    out[p] = {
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
  return out;
}

function eventMatchesTraceToken(ev, token) {
  if (!token || token === 'all') return true;
  const evType = String(ev?.type || '').trim().toLowerCase();
  if (evType === token) return true;
  const grp = TRACE_FILTER_GROUPS[token];
  if (grp && grp.has(evType)) return true;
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
  const typeTokens = String(type || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const routeFilter = String(route || '').trim().toLowerCase();
  const qFilter = String(q || '').trim().toLowerCase().slice(0, 64);
  const safeLimit = clampInt(limit, 1, 200, 50);
  const safeOrder = String(order || 'asc').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
  const matched = all.filter(ev => {
    if (typeTokens.length > 0 && !typeTokens.includes('all')) {
      if (!typeTokens.some(tok => eventMatchesTraceToken(ev, tok))) return false;
    }
    if (routeFilter) {
      const fields = [ev.routeId, ev.winnerRouteId, ev.primaryRouteId, ev.secondaryRouteId, ev.loserRouteId, ev.routeName]
        .filter(Boolean).map(v => String(v).toLowerCase());
      if (!fields.some(v => v.includes(routeFilter))) return false;
    }
    if (qFilter) {
      const hay = [ev.type, ev.model, ev.routeId, ev.strategy, ev.trigger, ev.reason, ev.toolName, ev.protocol]
        .filter(Boolean).map(v => String(v).toLowerCase()).join(' ');
      if (!hay.includes(qFilter)) return false;
    }
    return true;
  });
  const traces = safeOrder === 'desc' ? matched.slice(-safeLimit).reverse() : matched.slice(-safeLimit);
  const filteredWaterfall = Array.isArray(waterfall)
    ? waterfall.filter(w => !routeFilter || String(w.routeId || '').toLowerCase().includes(routeFilter)).slice(-MAX_WATERFALL_ENTRIES)
    : [];
  const routeHeadroom = Array.isArray(routes)
    ? routes
        .filter(r => !routeFilter || String(r.routeId || r.id || '').toLowerCase().includes(routeFilter))
        .map(r => ({ routeId: r.routeId || r.id || '', state: r.state || 'CLOSED', headroom: normalizeHeadroom(r.headroom) }))
    : [];
  return {
    ok: true,
    ts: new Date().toISOString(),
    total: all.length,
    matched: matched.length,
    limit: safeLimit,
    order: safeOrder,
    filters: { type: typeTokens.length ? typeTokens.join(',') : 'all', route: routeFilter, q: qFilter },
    countsByGroup,
    traces,
    waterfall: filteredWaterfall,
    routeHeadroom,
  };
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

function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-MAX_HISTORY_SAMPLES).filter(item => item && typeof item === 'object').map(item => ({
    ts: typeof item.ts === 'string' && item.ts ? item.ts.slice(0, 40)
      : (Number.isFinite(Number(item.ts)) && Number(item.ts) > 0 ? new Date(Number(item.ts)).toISOString() : new Date().toISOString()),
    tps: round1(Math.max(0, Number(item.tps) || 0)),
    ttftMs: item.ttftMs !== null && item.ttftMs !== undefined && Number.isFinite(Number(item.ttftMs))
      ? Math.max(0, Math.round(Number(item.ttftMs))) : null,
    activeStreams: Math.max(0, Math.round(Number(item.activeStreams ?? item.activeSessions ?? 0) || 0)),
    healEvents: Math.max(0, Math.round(Number(item.healEvents ?? 0) || 0)),
  }));
}

function readKernelSelfHeal(kernel) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.getSelfHealConfig === 'function') return kernel.getSelfHealConfig();
    if (typeof kernel.getSelfHeal === 'function') return kernel.getSelfHeal();
    if (typeof kernel.router?.getSelfHealConfig === 'function') return kernel.router.getSelfHealConfig();
    if (kernel.selfHeal && typeof kernel.selfHeal === 'object') return kernel.selfHeal;
    if (kernel.router?.selfHeal && typeof kernel.router.selfHeal === 'object') return kernel.router.selfHeal;
  } catch {}
  return null;
}

function applyKernelSelfHeal(kernel, config) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.setSelfHealConfig === 'function') return kernel.setSelfHealConfig(config);
    if (typeof kernel.configureSelfHeal === 'function') return kernel.configureSelfHeal(config);
    if (typeof kernel.setSelfHeal === 'function') return kernel.setSelfHeal(config);
    if (typeof kernel.updateSelfHeal === 'function') return kernel.updateSelfHeal(config);
    if (typeof kernel.router?.setSelfHealConfig === 'function') return kernel.router.setSelfHealConfig(config);
    if (typeof kernel.router?.configureSelfHeal === 'function') return kernel.router.configureSelfHeal(config);
    if (typeof kernel.router?.setSelfHeal === 'function') return kernel.router.setSelfHeal(config);
  } catch {}
  return null;
}

function validRelays(value) {
  if (!object(value) || (value.version !== undefined && value.version !== 1) || !Array.isArray(value.providers)) return false;
  const ids = new Set();
  return value.providers.every(provider => {
    if (!object(provider) || typeof provider.id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(provider.id) || provider.id === 'local-demo' || ids.has(provider.id) || provider.demo ||
        typeof provider.name !== 'string' || typeof provider.baseUrl !== 'string' || !Array.isArray(provider.models) ||
        ![undefined, 'auto', 'chat', 'responses'].includes(provider.wireApi) ||
        provider.models.length > 5000 || provider.models.some(model => typeof model !== 'string' || !model || model.length >= 300 || /[\s\x00-\x1f]/.test(model))) return false;
    try { baseUrl(provider.baseUrl); } catch { return false; }
    ids.add(provider.id); return true;
  });
}

class VisualGateway {
  constructor({ directory, resources, storage, fetchImpl = fetch, home, env, emit = () => {}, port, detectProcesses, kernel = null, getKernel = null, selfHeal = null }) {
    this.directory = directory; this.emit = emit; this.fetchImpl = fetchImpl; this.providers = []; this.busy = false;
    this._getKernel = typeof getKernel === 'function' ? getKernel : () => kernel;
    this.selfHealConfig = normalizeSelfHealConfig(selfHeal || readKernelSelfHeal(kernel));
    this._localPlugins = createDefaultLocalPlugins();
    this._localEngines = createDefaultLocalEnginesState(this.selfHealConfig.localHybrid);
    this.throughputHistory = [];
    this._lastSampleSig = '';
    this._demoTimers = new Set();
    this._demoTelemetry = null;
    this._demoSeq = 0;
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.configFile = path.join(directory, 'relays.json');
    const config = readConfig(this.configFile, { version: 1, providers: [] }, validRelays);
    this.providers = config.value.providers;
    this.configWarning = config.recovered ? '中转列表格式损坏，已保留原文件备份。请重新添加中转，现有客户端配置保持原样。' : '';
    this.vault = new KeyVault(path.join(directory, 'keys'), storage);
    this.bridge = new CredentialBridge({ vault: this.vault, providers: () => this.providers, fetchImpl });
    this.engine = new MagpieEngine({ directory, resources, port });
    this.clients = new ClientConnector({ directory: path.join(directory, 'backups'), engine: this.engine, home, env, detectProcesses });
    this.traceSalt = require('node:crypto').randomBytes(32); this.catalog = null; this.catalogTime = 0;
  }
  async start(recoveryId = null) {
    if (this.transactionFailureId && recoveryId !== this.transactionFailureId) throw new Error(RECOVERY_REQUIRED);
    if (this.starting) return this.starting;
    if (this.engine.status().running) return this.status();
    this.starting = (async () => {
      await this.bridge.start(); await this.engine.start();
      for (const provider of this.providers) if (provider.demo || this.vault.has(provider.id)) await this.syncProvider(provider);
      return this.status();
    })().catch(async error => { await this.engine.stop(); await this.bridge.stop(); throw error; }).finally(() => { this.starting = null; });
    return this.starting;
  }
  persist() { fs.writeFileSync(this.configFile + '.tmp', JSON.stringify({ version: 1, providers: this.providers.filter(p => !p.demo) }), { mode: 0o600 }); fs.renameSync(this.configFile + '.tmp', this.configFile); }
  status() {
    return { engine: this.engine.status(), encryption: this.vault.persistent(), busy: this.busy, configuring: this.configuring === true,
      warnings: [this.configWarning, this.engine.configWarning, this.transactionWarning].filter(Boolean),
      providers: this.providers.filter(p => !p.demo).map(p => ({ id: p.id, name: p.name, baseUrl: p.baseUrl, wireApi: p.wireApi, models: p.models, hasKey: this.vault.has(p.id), remembered: p.remembered === true })),
      selfHeal: this.getSelfHealConfig(),
      attribution: { name: PIN.name, version: PIN.version, license: PIN.license, source: PIN.source },
    };
  }
  activeKernel() {
    try { return this._getKernel?.() || null; } catch { return null; }
  }
  getSelfHealConfig() {
    const kernel = this.activeKernel();
    const live = readKernelSelfHeal(kernel);
    if (live) this.selfHealConfig = normalizeSelfHealConfig(live, this.selfHealConfig);
    return { ...this.selfHealConfig };
  }
  setSelfHealConfig(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('自愈配置必须是对象');
    if (input.mode !== undefined && (typeof input.mode !== 'string' || !SELF_HEAL_MODES.includes(input.mode.trim().toLowerCase()))) {
      throw new Error(`自愈模式有误（支持：${SELF_HEAL_MODES.join(', ')}）`);
    }
    if (input.enabled !== undefined && typeof input.enabled !== 'boolean') {
      throw new Error('自愈开关必须是布尔值');
    }
    const next = normalizeSelfHealConfig(input, this.getSelfHealConfig());
    this.selfHealConfig = next;
    const kernel = this.activeKernel();
    const applied = applyKernelSelfHeal(kernel, next);
    if (applied && typeof applied === 'object') {
      this.selfHealConfig = normalizeSelfHealConfig(applied.selfHeal || applied, next);
    }
    const selfHeal = { ...this.selfHealConfig };
    this.emit({ type: 'self_heal_config', ts: new Date().toISOString(), selfHeal });
    return { ok: true, selfHeal };
  }
  recordGatewaySample(routes = []) {
    if (!Array.isArray(routes) || routes.length === 0) return;
    const activeStreams = routes.filter(r => !r.done).length;
    const latest = routes.at(-1);
    const tps = round1(Math.max(0, Number(latest?.live?.tps || 0)));
    const ttftRaw = latest?.ttft ?? latest?.live?.ttftMs;
    const ttftMs = Number.isFinite(Number(ttftRaw)) && Number(ttftRaw) > 0 ? Math.round(Number(ttftRaw)) : null;
    const sig = `${routes.length}:${latest?.id || 0}:${latest?.done ? 1 : 0}:${latest?.bytes || 0}:${tps}:${activeStreams}`;
    if (sig === this._lastSampleSig) return;
    this._lastSampleSig = sig;
    this.throughputHistory.push({ ts: new Date().toISOString(), tps, ttftMs, activeStreams, healEvents: 0 });
    if (this.throughputHistory.length > MAX_HISTORY_SAMPLES) this.throughputHistory.shift();
  }
  scrubString(text) {
    let out = this.vault.scrub(String(text ?? ''))
      .split(this.bridge.token).join('[本机凭据已隐藏]')
      .split(this.engine.webKey).join('[本机凭据已隐藏]');
    for (const p of [this.directory, this.resources, this.home]) {
      if (typeof p === 'string' && p.length >= 3) {
        out = out.split(p).join('[local-path]');
        const winForm = p.replace(/\//g, '\\');
        if (winForm !== p) out = out.split(winForm).join('[local-path]');
      }
    }
    return out
      .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[redacted-key]')
      .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '[redacted]')
      .replace(/\b(?:sk|ghp|gho|ghu|ghs|ghr|github_pat|xoxb)[-_][A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
      .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted]')
      .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted]')
      .replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[redacted-jwt]')
      .replace(/\bdata:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,[A-Za-z0-9+/=\s]{40,}/gi, 'data:$1;base64,[redacted-media]')
      .replace(/(?:(?<![A-Za-z0-9_.+-])[A-Za-z]:[\\/]|\/(?:Users|home|private|var|tmp|mnt|opt|etc)\/)[^\s"'<>]+/g, '[local-path]');
  }
  scrubPayload(value) {
    if (value === undefined) return undefined;
    const serialized = JSON.stringify(value, (k, v) => {
      if (k && SENSITIVE_KEY_RE.test(k)) return '[redacted]';
      return typeof v === 'string' ? this.scrubString(v) : v;
    });
    return JSON.parse(serialized);
  }
  telemetry(routes = []) {
    const safeRoutes = Array.isArray(routes) ? routes : [];
    this.recordGatewaySample(safeRoutes);
    const kernel = this.activeKernel();
    let kSnap = null;
    let kStatus = null;
    if (kernel) {
      try { if (typeof kernel.snapshot === 'function') kSnap = kernel.snapshot(); } catch {}
      try { if (typeof kernel.status === 'function') kStatus = kernel.status(); } catch {}
    }
    const km = kSnap?.metrics || kStatus?.metrics || null;
    const kernelMeta = kSnap?.kernel || kStatus?.kernel || null;
    const kernelActive = Boolean(kernelMeta?.running || (km && Number(km.totalRequests) > 0));
    const demo = this._demoTelemetry;

    const gwTtfts = safeRoutes.map(r => Number(r.ttft ?? r.live?.ttftMs)).filter(v => Number.isFinite(v) && v > 0);
    const gwTps = safeRoutes.map(r => Number(r.live?.tps || 0)).filter(v => Number.isFinite(v) && v > 0);
    const gwCache = safeRoutes.map(r => r.live?.cacheRatio).filter(v => typeof v === 'number' && Number.isFinite(v));
    const gwLatencies = safeRoutes.filter(r => r.done && Number.isFinite(Number(r.ms)) && Number(r.ms) > 0).map(r => Number(r.ms));

    const refusalsDetected = Math.max(0, Math.round(Number(km?.refusalsDetected || 0))) + (demo?.refusalsDetected || 0);
    const selfHealsAttempted = Math.max(0, Math.round(Number(km?.selfHealsAttempted || 0))) + (demo?.selfHealsAttempted || 0);
    const selfHealsSucceeded = Math.max(0, Math.round(Number(km?.selfHealsSucceeded || 0))) + (demo?.selfHealsSucceeded || 0);
    const selfHealsExhausted = Math.max(0, Math.round(Number(km?.selfHealsExhausted || 0)));
    const protocolFallbacks = Math.max(0, Math.round(Number(km?.protocolFallbacks || 0))) + (demo?.protocolFallbacks || 0);
    const reasoningStarvationsHealed = Math.max(0, Math.round(Number(km?.reasoningStarvationsHealed || 0))) + (demo?.reasoningStarvationsHealed || 0);
    const contextCompactions = Math.max(0, Math.round(Number(km?.contextCompactions || 0))) + (demo?.contextCompactions || 0);
    const modelNormalizations = Math.max(0, Math.round(Number(km?.modelNormalizations || 0))) + (demo?.modelNormalizations || 0);
    const hedgesWon = Math.max(0, Math.round(Number(km?.hedgesWon || 0))) + (demo?.hedgesWon || 0);
    const hedgesCancelled = Math.max(0, Math.round(Number(km?.hedgesCancelled || 0))) + (demo?.hedgesCancelled || 0);
    const toolJsonRepaired = Math.max(0, Math.round(Number(km?.toolJsonRepaired || 0))) + (demo?.toolJsonRepaired || 0);
    const loopsDetected = Math.max(0, Math.round(Number(km?.loopsDetected || 0))) + (demo?.loopsDetected || 0);
    const loopsBroken = Math.max(0, Math.round(Number(km?.loopsBroken || 0))) + (demo?.loopsBroken || 0);
    const streamContinuations = Math.max(0, Math.round(Number(km?.streamContinuations || 0))) + (demo?.streamContinuations || 0);
    const continuationOverlapTrimmedChars = Math.max(0, Math.round(Number(km?.continuationOverlapTrimmedChars || 0))) + (demo?.continuationOverlapTrimmedChars || 0);
    const headroomLowEvents = Math.max(0, Math.round(Number(km?.headroomLowEvents || 0))) + (demo?.headroomLowEvents || 0);
    const schemaValidationsFailed = Math.max(0, Math.round(Number(km?.schemaValidationsFailed || 0))) + (demo?.schemaValidationsFailed || 0);
    const schemaHealsLocal = Math.max(0, Math.round(Number(km?.schemaHealsLocal || 0))) + (demo?.schemaHealsLocal || 0);
    const schemaHealsRetry = Math.max(0, Math.round(Number(km?.schemaHealsRetry || 0))) + (demo?.schemaHealsRetry || 0);
    const escalationsTriggered = Math.max(0, Math.round(Number(km?.escalationsTriggered || 0))) + (demo?.escalationsTriggered || 0);
    const escalationsSucceeded = Math.max(0, Math.round(Number(km?.escalationsSucceeded || 0))) + (demo?.escalationsSucceeded || 0);
    const liveEscRate = km?.escalationRate !== null && km?.escalationRate !== undefined && Number.isFinite(Number(km.escalationRate))
      ? round4(Math.min(1, Math.max(0, Number(km.escalationRate)))) : 0;
    const escalationRate = (km && Number(km.totalRequests) > 0 && liveEscRate > 0)
      ? liveEscRate
      : (demo?.escalationRate !== null && demo?.escalationRate !== undefined ? demo.escalationRate : liveEscRate);
    const memoHits = Math.max(0, Math.round(Number(km?.memoHits || 0))) + (demo?.memoHits || 0);
    const memoMisses = Math.max(0, Math.round(Number(km?.memoMisses || 0))) + (demo?.memoMisses || 0);
    const coalescedRequests = Math.max(0, Math.round(Number(km?.coalescedRequests || 0))) + (demo?.coalescedRequests || 0);
    const memoEntries = Math.max(Math.max(0, Math.round(Number(km?.memoEntries || 0))), demo?.memoEntries || 0);
    const memoBytes = Math.max(Math.max(0, Math.round(Number(km?.memoBytes || 0))), demo?.memoBytes || 0);
    const multimodalRepairs = Math.max(0, Math.round(Number(km?.multimodalRepairs || 0))) + (demo?.multimodalRepairs || 0);
    const liveSloTuner = normalizeSloTunerMetrics(km?.sloTuner);
    const sloTuner = (km && Number(km.totalRequests) > 0 && liveSloTuner.enabled)
      ? liveSloTuner
      : (demo?.sloTuner ? normalizeSloTunerMetrics(demo.sloTuner) : liveSloTuner);
    const otlpSpansQueued = Math.max(0, Math.round(Number(km?.otlpSpansQueued || 0))) + (demo?.otlpSpansQueued || 0);
    const otlpSpansExported = Math.max(0, Math.round(Number(km?.otlpSpansExported || 0))) + (demo?.otlpSpansExported || 0);
    const otlpExportFailures = Math.max(0, Math.round(Number(km?.otlpExportFailures || 0))) + (demo?.otlpExportFailures || 0);
    const toolSchemasMinified = Math.max(0, Math.round(Number(km?.toolSchemasMinified || 0))) + (demo?.toolSchemasMinified || 0);
    const toolSchemaBytesSaved = Math.max(0, Math.round(Number(km?.toolSchemaBytesSaved || 0))) + (demo?.toolSchemaBytesSaved || 0);
    const toolSchemaTokensSavedEst = Math.max(0, Math.round(Number(km?.toolSchemaTokensSavedEst || 0))) + (demo?.toolSchemaTokensSavedEst || 0);
    const thinkingRunawaysStopped = Math.max(0, Math.round(Number(km?.thinkingRunawaysStopped || 0))) + (demo?.thinkingRunawaysStopped || 0);
    const totalThinkingTokens = Math.max(0, Math.round(Number(km?.totalThinkingTokens || 0))) + (demo?.totalThinkingTokens || 0);
    const activeThinkingSessions = Math.max(Math.max(0, Math.round(Number(km?.activeThinkingSessions || 0))), demo?.activeThinkingSessions || 0);
    const liveBudget = normalizeBudgetMetrics(km?.budget, this.getSelfHealConfig().budgetGuard);
    const hasLiveBudget = Boolean(km && Number(km.totalRequests) > 0 && liveBudget.enabled && (liveBudget.estimatedUsd > 0 || liveBudget.totalTokens > 0));
    const budget = hasLiveBudget
      ? liveBudget
      : (demo?.budget ? normalizeBudgetMetrics(demo.budget, this.getSelfHealConfig().budgetGuard) : liveBudget);
    const egressSecretsDetected = Math.max(0, Math.round(Number(km?.egressSecretsDetected || 0))) + (demo?.egressSecretsDetected || 0);
    const egressSecretsRedacted = Math.max(0, Math.round(Number(km?.egressSecretsRedacted || 0))) + (demo?.egressSecretsRedacted || 0);
    const egressRequestsBlocked = Math.max(0, Math.round(Number(km?.egressRequestsBlocked || 0))) + (demo?.egressRequestsBlocked || 0);
    const liveChaos = normalizeChaosMetrics(km?.chaos, this.getSelfHealConfig().chaosEngine);
    const hasLiveChaos = Boolean(km && Number(km.totalRequests) > 0 && liveChaos.faultsInjected > 0);
    const chaos = hasLiveChaos
      ? liveChaos
      : (demo?.chaos ? normalizeChaosMetrics(demo.chaos, this.getSelfHealConfig().chaosEngine) : liveChaos);
    const livePlugins = normalizePluginsMetrics(km?.plugins);
    const basePlugins = livePlugins.total > 0 ? livePlugins : normalizePluginsMetrics(this._localPlugins);
    const hasLivePlugins = Boolean(km && Number(km.totalRequests) > 0 && livePlugins.hookInvocations > 0);
    const plugins = hasLivePlugins
      ? livePlugins
      : (demo?.plugins ? normalizePluginsMetrics(demo.plugins) : basePlugins);
    const liveRealtime = normalizeRealtimeMetrics(km?.realtime);
    const hasLiveRealtime = Boolean(km && Number(km.totalRequests) > 0 && (liveRealtime.totalSessions > 0 || liveRealtime.cswshBlocked > 0));
    const realtime = hasLiveRealtime
      ? liveRealtime
      : (demo?.realtime ? normalizeRealtimeMetrics(demo.realtime) : liveRealtime);
    const liveLocalEngines = normalizeLocalEnginesMetrics(km?.localEngines, this.getSelfHealConfig().localHybrid);
    const baseLocalEngines = liveLocalEngines.engines.length > 0 ? liveLocalEngines : normalizeLocalEnginesMetrics(this._localEngines, this.getSelfHealConfig().localHybrid);
    const hasLiveLocalEngines = Boolean(liveLocalEngines.onlineCount > 0 || liveLocalEngines.hybridFallbacks > 0);
    const localEngines = hasLiveLocalEngines
      ? liveLocalEngines
      : (demo?.localEngines ? normalizeLocalEnginesMetrics(demo.localEngines, this.getSelfHealConfig().localHybrid) : baseLocalEngines);
    const totalInputTokens = Math.max(0, Math.round(Number(km?.totalInputTokens) || 0));
    const livePromptTokens = Math.max(0, Math.round(Number(km?.totalPromptTokens ?? km?.totalInputTokens) || 0));
    const hasLivePromptTokens = livePromptTokens > 0;
    const liveCachedTokens = Math.max(0, Math.round(Number(km?.totalCachedTokens) || 0));
    const liveCacheWriteTokens = Math.max(0, Math.round(Number(km?.totalCacheWriteTokens) || 0));
    const liveEstimatedSaved = km?.estimatedTokensSaved !== undefined && km?.estimatedTokensSaved !== null
      ? Math.max(0, Math.round(Number(km.estimatedTokensSaved) || 0))
      : liveCachedTokens;
    const totalPromptTokens = hasLivePromptTokens ? livePromptTokens : (demo ? 107000 : 0);
    const totalCachedTokens = hasLivePromptTokens ? liveCachedTokens : (demo ? 93440 : 0);
    const totalCacheWriteTokens = hasLivePromptTokens ? liveCacheWriteTokens : (demo ? 3720 : 0);
    const estimatedTokensSaved = hasLivePromptTokens ? liveEstimatedSaved : (demo ? 67044 : 0);
    const cacheByProvider = hasLivePromptTokens
      ? normalizeCacheByProvider(km?.cacheByProvider)
      : (demo ? normalizeCacheByProvider({
          openai: { requests: 4, promptTokens: 42000, cachedTokens: 36960, cacheWriteTokens: 0, estimatedTokensSaved: 18480 },
          anthropic: { requests: 3, promptTokens: 31000, cachedTokens: 27280, cacheWriteTokens: 3720, estimatedTokensSaved: 24552 },
          gemini: { requests: 2, promptTokens: 18000, cachedTokens: 15120, cacheWriteTokens: 0, estimatedTokensSaved: 11340 },
          deepseek: { requests: 2, promptTokens: 16000, cachedTokens: 14080, cacheWriteTokens: 0, estimatedTokensSaved: 12672 },
        }) : normalizeCacheByProvider(km?.cacheByProvider));
    const healRates = !demo
      ? normalizeRateAndPct(km?.selfHealSuccessRate, km?.selfHealSuccessPct, selfHealsSucceeded, selfHealsAttempted)
      : normalizeRateAndPct(null, null, selfHealsSucceeded, selfHealsAttempted);

    const kHistory = normalizeHistory(km?.throughputHistory || kSnap?.throughputHistory);
    const baseHistory = kHistory.length ? kHistory : this.throughputHistory;
    const mergedHistory = demo?.throughputHistory?.length && !kHistory.length
      ? normalizeHistory([...baseHistory, ...demo.throughputHistory])
      : normalizeHistory(baseHistory);

    const avgTtftMs = km?.avgTtftMs !== null && km?.avgTtftMs !== undefined && Number.isFinite(Number(km.avgTtftMs))
      ? round1(Number(km.avgTtftMs))
      : (gwTtfts.length ? round1(gwTtfts.reduce((a, b) => a + b, 0) / gwTtfts.length) : (demo?.avgTtftMs ?? null));
    const p50TtftMs = km?.p50TtftMs !== null && km?.p50TtftMs !== undefined && Number.isFinite(Number(km.p50TtftMs))
      ? round1(Number(km.p50TtftMs))
      : (gwTtfts.length ? computePercentile(gwTtfts, 50) : (demo?.p50TtftMs ?? demo?.avgTtftMs ?? null));
    const p95TtftMs = km?.p95TtftMs !== null && km?.p95TtftMs !== undefined && Number.isFinite(Number(km.p95TtftMs))
      ? round1(Number(km.p95TtftMs))
      : (gwTtfts.length ? computePercentile(gwTtfts, 95) : (demo?.p95TtftMs ?? null));
    const p99TtftMs = km?.p99TtftMs !== null && km?.p99TtftMs !== undefined && Number.isFinite(Number(km.p99TtftMs))
      ? round1(Number(km.p99TtftMs))
      : (gwTtfts.length ? computePercentile(gwTtfts, 99) : (demo?.p99TtftMs ?? p95TtftMs));
    const avgLatencyMs = km?.avgLatencyMs !== null && km?.avgLatencyMs !== undefined && Number.isFinite(Number(km.avgLatencyMs))
      ? round1(Number(km.avgLatencyMs))
      : (gwLatencies.length ? round1(gwLatencies.reduce((a, b) => a + b, 0) / gwLatencies.length) : null);

    const gwCacheAvg = gwCache.length ? round4(gwCache.reduce((a, b) => a + b, 0) / gwCache.length) : null;
    const cacheRates = normalizeRateAndPct(
      km?.cacheHitRate ?? gwCacheAvg ?? (demo?.cacheHitRate ?? null),
      km?.cacheHitPct ?? null,
      totalCachedTokens,
      totalPromptTokens || totalInputTokens
    );

    const currentTps = Number(km?.currentTps) > 0
      ? round1(Number(km.currentTps))
      : (gwTps.length ? round1(gwTps.at(-1)) : round1(demo?.currentTps || 0));
    const peakTps = round1(Math.max(
      Number(km?.peakTps || 0),
      gwTps.length ? Math.max(...gwTps) : 0,
      Number(demo?.peakTps || 0),
      currentTps
    ));

    const recentEvents = [
      ...(Array.isArray(kSnap?.events) ? kSnap.events.slice(-MAX_RECENT_EVENTS) : []),
      ...(Array.isArray(demo?.events) ? demo.events.slice(-MAX_RECENT_EVENTS) : []),
    ].slice(-MAX_RECENT_EVENTS);

    let circuits = normalizeCircuits(kSnap?.circuits || kStatus?.circuits, kSnap?.routes || kStatus?.routes);
    if (demo && circuits.routes.length === 0) {
      circuits = normalizeCircuits({
        summary: { total: 2, closed: 2, halfOpen: 0, open: 0 },
        routes: [
          {
            id: 'coldcoffee-primary',
            name: 'ColdCoffee Primary',
            state: 'CLOSED',
            inFlight: 1,
            failures: 0,
            refusalCount: demo.refusalsDetected,
            selfHealCount: demo.selfHealsSucceeded + demo.reasoningStarvationsHealed,
            ewmaTtftMs: demo.avgTtftMs || 114,
            ewmaLatencyMs: 280,
            minTtftMs: 92,
            latencyGradient: demo.sloTuner?.globalGradient ?? 0.94,
            headroom: demo.routeHeadroom?.['coldcoffee-primary'],
            recentOutcomes: demo.routeOutcomes?.['coldcoffee-primary'] || ['ok', 'healed'],
          },
          {
            id: 'coldcoffee-backup',
            name: 'ColdCoffee Backup',
            state: 'CLOSED',
            inFlight: 0,
            failures: 0,
            refusalCount: 0,
            selfHealCount: demo.protocolFallbacks + demo.hedgesWon,
            ewmaTtftMs: 98,
            ewmaLatencyMs: 244,
            minTtftMs: 88,
            latencyGradient: 0.97,
            headroom: demo.routeHeadroom?.['coldcoffee-backup'],
            recentOutcomes: demo.routeOutcomes?.['coldcoffee-backup'] || ['ok', 'fallback'],
          },
        ],
      });
    } else if (demo && circuits.routes.length > 0 && demo.headroomLowEvents > 0 && !circuits.routes.some(r => r.headroom?.status !== 'unknown')) {
      circuits = {
        ...circuits,
        routes: circuits.routes.map((r, idx) => ({
          ...r,
          headroom: normalizeHeadroom(idx === 0 ? demo.routeHeadroom?.['coldcoffee-primary'] : demo.routeHeadroom?.['coldcoffee-backup']),
        })),
      };
    }

    const baseOmni = kSnap?.omni || kStatus?.omni || null;
    const liveWaterfall = normalizeWaterfall(baseOmni?.waterfall);
    const waterfall = liveWaterfall.length > 0 ? liveWaterfall : (demo ? normalizeWaterfall(demo.waterfall) : []);
    const omni = (baseOmni || demo || waterfall.length > 0)
      ? {
          ...(baseOmni || {}),
          shield: {
            ...(baseOmni?.shield || {}),
            loopsDetected: Math.max(Number(baseOmni?.shield?.loopsDetected) || 0, loopsDetected),
            loopsBroken: Math.max(Number(baseOmni?.shield?.loopsBroken) || 0, loopsBroken),
            streamContinuations: Math.max(Number(baseOmni?.shield?.streamContinuations) || 0, streamContinuations),
            headroomLowEvents: Math.max(Number(baseOmni?.shield?.headroomLowEvents) || 0, headroomLowEvents),
            toolJsonRepaired: Math.max(Number(baseOmni?.shield?.toolJsonRepaired) || 0, toolJsonRepaired),
            estimatedTokensSaved: Math.max(Number(baseOmni?.shield?.estimatedTokensSaved) || 0, estimatedTokensSaved),
            schemaValidationsFailed: Math.max(Number(baseOmni?.shield?.schemaValidationsFailed) || 0, schemaValidationsFailed),
            schemaHealsLocal: Math.max(Number(baseOmni?.shield?.schemaHealsLocal) || 0, schemaHealsLocal),
            schemaHealsRetry: Math.max(Number(baseOmni?.shield?.schemaHealsRetry) || 0, schemaHealsRetry),
            escalationsTriggered: Math.max(Number(baseOmni?.shield?.escalationsTriggered) || 0, escalationsTriggered),
            escalationsSucceeded: Math.max(Number(baseOmni?.shield?.escalationsSucceeded) || 0, escalationsSucceeded),
            escalationRate: Math.max(Number(baseOmni?.shield?.escalationRate) || 0, Number(escalationRate) || 0),
            memoHits: Math.max(Number(baseOmni?.shield?.memoHits) || 0, memoHits),
            coalescedRequests: Math.max(Number(baseOmni?.shield?.coalescedRequests) || 0, coalescedRequests),
            multimodalRepairs: Math.max(Number(baseOmni?.shield?.multimodalRepairs) || 0, multimodalRepairs),
            effectiveBufferMs: sloTuner.effectiveBufferMs,
            globalGradient: sloTuner.globalGradient,
            otlpSpansExported: Math.max(Number(baseOmni?.shield?.otlpSpansExported) || 0, otlpSpansExported),
            toolSchemasMinified: Math.max(Number(baseOmni?.shield?.toolSchemasMinified) || 0, toolSchemasMinified),
            toolSchemaTokensSavedEst: Math.max(Number(baseOmni?.shield?.toolSchemaTokensSavedEst) || 0, toolSchemaTokensSavedEst),
            thinkingRunawaysStopped: Math.max(Number(baseOmni?.shield?.thinkingRunawaysStopped) || 0, thinkingRunawaysStopped),
            totalThinkingTokens: Math.max(Number(baseOmni?.shield?.totalThinkingTokens) || 0, totalThinkingTokens),
            activeThinkingSessions: Math.max(Number(baseOmni?.shield?.activeThinkingSessions) || 0, activeThinkingSessions),
            budgetUsd: budget.estimatedUsd,
            budgetMaxUsd: budget.maxUsd,
            budgetRatio: budget.ratio,
            budgetStatus: budget.status,
            egressSecretsDetected: Math.max(Number(baseOmni?.shield?.egressSecretsDetected) || 0, egressSecretsDetected),
            egressSecretsRedacted: Math.max(Number(baseOmni?.shield?.egressSecretsRedacted) || 0, egressSecretsRedacted),
            egressRequestsBlocked: Math.max(Number(baseOmni?.shield?.egressRequestsBlocked) || 0, egressRequestsBlocked),
            chaosGrade: chaos.grade,
            chaosRecoveryPct: chaos.recoveryRatePct,
            chaosFaultsInjected: Math.max(Number(baseOmni?.shield?.chaosFaultsInjected) || 0, chaos.faultsInjected),
            chaosFaultsHealed: Math.max(Number(baseOmni?.shield?.chaosFaultsHealed) || 0, chaos.faultsHealed),
            pluginsActive: plugins.active,
            pluginsTotal: plugins.total,
            pluginHookInvocations: Math.max(Number(baseOmni?.shield?.pluginHookInvocations) || 0, plugins.hookInvocations),
            pluginShortCircuits: Math.max(Number(baseOmni?.shield?.pluginShortCircuits) || 0, plugins.shortCircuits),
            pluginErrors: Math.max(Number(baseOmni?.shield?.pluginErrors) || 0, plugins.hookErrors),
            realtimeActive: realtime.activeSessions,
            realtimeTurns: Math.max(Number(baseOmni?.shield?.realtimeTurns) || 0, realtime.totalTurns),
            voiceTtfaMs: realtime.lastVoiceTtfaMs ?? realtime.avgVoiceTtfaMs ?? (baseOmni?.shield?.voiceTtfaMs ?? null),
            cswshBlocked: Math.max(Number(baseOmni?.shield?.cswshBlocked) || 0, realtime.cswshBlocked),
            localEnginesOnline: localEngines.onlineCount,
            localModelsCount: localEngines.totalModels,
            hybridFallbacks: Math.max(Number(baseOmni?.shield?.hybridFallbacks) || 0, localEngines.hybridFallbacks),
          },
          waterfall,
        }
      : null;

    const payload = {
      source: kernelActive ? 'kernel' : (demo ? 'demo' : 'gateway'),
      demoActive: Boolean(demo),
      kernel: kernelMeta ? {
        name: String(kernelMeta.name || 'ColdCoffee Native Kernel'),
        version: String(kernelMeta.version || '6.1.0'),
        running: Boolean(kernelMeta.running),
        host: String(kernelMeta.host || '127.0.0.1'),
        port: Number(kernelMeta.port) || 0,
        uptimeMs: Math.max(0, Number(kernelMeta.uptimeMs) || 0),
      } : null,
      circuits,
      routes: circuits.routes,
      omni,
      waterfall,
      selfHeal: this.getSelfHealConfig(),
      ...(kSnap?.watchdog || kStatus?.watchdog ? { watchdog: kSnap?.watchdog || kStatus?.watchdog } : {}),
      ...(kSnap?.hedging || kStatus?.hedging ? { hedging: kSnap?.hedging || kStatus?.hedging } : {}),
      metrics: {
        totalRequests: Math.max(0, Math.round(Number(km?.totalRequests ?? safeRoutes.length) || 0)),
        activeSessions: Math.max(0, Math.round(Number(km?.activeSessions ?? safeRoutes.filter(r => !r.done).length) || 0)),
        completedSessions: Math.max(0, Math.round(Number(km?.completedSessions ?? safeRoutes.filter(r => r.done && !r.error).length) || 0)),
        failedSessions: Math.max(0, Math.round(Number(km?.failedSessions ?? safeRoutes.filter(r => r.done && (r.error || r.status >= 400)).length) || 0)),
        totalFailovers: Math.max(0, Math.round(Number(km?.totalFailovers || 0))),
        totalInputTokens,
        totalPromptTokens,
        totalCachedTokens,
        totalCacheWriteTokens,
        estimatedTokensSaved,
        cacheByProvider,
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
        avgLatencyMs,
        currentTps,
        peakTps,
        cacheHitRate: cacheRates.rate,
        cacheHitPct: cacheRates.pct,
        throughputHistory: mergedHistory,
      },
      throughputHistory: mergedHistory,
      recentEvents,
      ts: new Date().toISOString(),
    };
    return this.scrubPayload(payload);
  }
  exportDiagnostics() {
    const tel = this.telemetry([]);
    const st = this.status();
    return this.scrubPayload({
      ok: true,
      sanitized: true,
      schemaVersion: '6.1.0',
      exportedAt: new Date().toISOString(),
      source: tel.source,
      environment: {
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
      },
      engine: st.engine,
      providersCount: st.providers.length,
      kernel: tel.kernel,
      selfHeal: tel.selfHeal,
      ...(tel.watchdog ? { watchdog: tel.watchdog } : {}),
      ...(tel.hedging ? { hedging: tel.hedging } : {}),
      metrics: tel.metrics,
      circuits: tel.circuits,
      routes: tel.routes || tel.circuits.routes,
      omni: tel.omni || null,
      waterfall: tel.waterfall || [],
      throughputHistory: tel.throughputHistory,
      recentEvents: tel.recentEvents,
    });
  }
  queryTraces(query = {}) {
    const tel = this.telemetry([]);
    return this.scrubPayload(filterTraces(tel.recentEvents, {
      ...query,
      waterfall: tel.waterfall || [],
      routes: tel.circuits?.routes || [],
    }));
  }
  exportOtlp(options = {}) {
    const limit = clampInt(options?.limit, 1, 200, 64);
    const kernel = this.activeKernel();
    let liveOtlp = null;
    if (kernel) {
      try {
        if (typeof kernel.exportOtlpTraces === 'function') liveOtlp = kernel.exportOtlpTraces({ limit });
        else if (typeof kernel.getOtlpTraces === 'function') liveOtlp = kernel.getOtlpTraces({ limit });
        else if (typeof kernel.exportOtlp === 'function') liveOtlp = kernel.exportOtlp({ limit });
        else if (typeof kernel.otlpExporter?.exportPayload === 'function') liveOtlp = kernel.otlpExporter.exportPayload({ limit });
        else if (typeof kernel.otlpExporter?.buildPayload === 'function') liveOtlp = kernel.otlpExporter.buildPayload({ limit });
      } catch {
        liveOtlp = null;
      }
    }
    const liveSpanCount = Array.isArray(liveOtlp?.resourceSpans)
      ? liveOtlp.resourceSpans.reduce((acc, rs) => acc + (Array.isArray(rs?.scopeSpans) ? rs.scopeSpans.reduce((s, ss) => s + (Array.isArray(ss?.spans) ? ss.spans.length : 0), 0) : 0), 0)
      : 0;
    if (liveOtlp && Array.isArray(liveOtlp.resourceSpans) && (liveSpanCount > 0 || !this._demoTelemetry)) {
      return this.scrubPayload(liveOtlp);
    }
    const tel = this.telemetry([]);
    return this.scrubPayload(buildOtlpPayloadFromWaterfall(tel.waterfall || [], {
      kernelVersion: tel.kernel?.version || '6.1.0',
      limit,
    }));
  }
  getBudget() {
    const kernel = this.activeKernel();
    const selfHeal = this.getSelfHealConfig();
    let live = null;
    if (kernel) {
      try {
        if (typeof kernel.getBudget === 'function') live = kernel.getBudget();
        else if (typeof kernel.router?.getBudget === 'function') live = kernel.router.getBudget();
      } catch {}
    }
    const config = normalizeBudgetGuard(live?.config || selfHeal.budgetGuard, selfHeal.budgetGuard);
    const rawBudget = live?.budget || (live && typeof live.estimatedUsd === 'number' ? live : null);
    const tel = this.telemetry([]);
    const budget = (rawBudget && (!this._demoTelemetry || rawBudget.estimatedUsd > 0 || rawBudget.totalTokens > 0))
      ? normalizeBudgetMetrics(rawBudget, config)
      : normalizeBudgetMetrics(tel.metrics.budget, config);
    return this.scrubPayload({ ok: true, budget, config, source: kernel ? 'kernel' : 'local' });
  }
  setBudget(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('预算配置必须是对象');
    if (input.onExceed !== undefined && (typeof input.onExceed !== 'string' || !BUDGET_EXCEED_ACTIONS.includes(input.onExceed.trim().toLowerCase()))) {
      throw new Error(`超限动作应为 ${BUDGET_EXCEED_ACTIONS.join(' / ')} 之一`);
    }
    if (input.enabled !== undefined && typeof input.enabled !== 'boolean') {
      throw new Error('预算开关必须是布尔值');
    }
    const wantsReset = input.reset === true;
    const current = this.getSelfHealConfig();
    const nextConfig = normalizeBudgetGuard(input, current.budgetGuard);
    this._selfHeal = normalizeSelfHealConfig({ ...current, budgetGuard: nextConfig }, current);
    if (wantsReset && this._demoTelemetry) {
      this._demoTelemetry.budget = normalizeBudgetMetrics({ enabled: nextConfig.enabled, estimatedUsd: 0, totalTokens: 0, ratio: 0, status: 'ok', warnings: 0, downgrades: 0, blocks: 0 }, nextConfig);
    } else if (this._demoTelemetry?.budget) {
      this._demoTelemetry.budget = normalizeBudgetMetrics({ ...this._demoTelemetry.budget, enabled: nextConfig.enabled, maxUsd: nextConfig.maxUsdPerSession, maxTokens: nextConfig.maxTokensPerSession }, nextConfig);
    }
    const kernel = this.activeKernel();
    let live = null;
    const kernelPatch = { ...nextConfig, ...(wantsReset ? { reset: true } : {}) };
    if (kernel) {
      try {
        if (typeof kernel.setBudget === 'function') live = kernel.setBudget(kernelPatch);
        else if (typeof kernel.router?.setBudget === 'function') live = kernel.router.setBudget(kernelPatch);
        else applyKernelSelfHeal(kernel, this._selfHeal);
      } catch {}
    }
    const finalConfig = normalizeBudgetGuard(live?.config || nextConfig, nextConfig);
    this._selfHeal = normalizeSelfHealConfig({ ...this._selfHeal, budgetGuard: finalConfig }, this._selfHeal);
    const rawBudget = live?.budget || (live && typeof live.estimatedUsd === 'number' ? live : null);
    const budget = rawBudget
      ? normalizeBudgetMetrics(rawBudget, finalConfig)
      : normalizeBudgetMetrics(this._demoTelemetry?.budget, finalConfig);
    return this.scrubPayload({ ok: true, budget, config: finalConfig, reset: wantsReset, source: kernel ? 'kernel' : 'local' });
  }
  getChaos() {
    const kernel = this.activeKernel();
    const selfHeal = this.getSelfHealConfig();
    let live = null;
    if (kernel) {
      try {
        if (typeof kernel.getChaos === 'function') live = kernel.getChaos();
        else if (typeof kernel.router?.getChaos === 'function') live = kernel.router.getChaos();
      } catch {}
    }
    const config = normalizeChaosEngine(live?.config || selfHeal.chaosEngine, selfHeal.chaosEngine);
    const rawChaos = live?.chaos || (live && typeof live.faultsInjected === 'number' ? live : null);
    const tel = this.telemetry([]);
    const chaos = (rawChaos && (!this._demoTelemetry || rawChaos.faultsInjected > 0 || rawChaos.enabled))
      ? normalizeChaosMetrics(rawChaos, config)
      : normalizeChaosMetrics(tel.metrics.chaos, config);
    return this.scrubPayload({ ok: true, chaos, config, vectors: CHAOS_VECTORS, source: kernel ? 'kernel' : 'local' });
  }
  async runChaos(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('混沌演练参数必须是对象');
    const action = typeof input.action === 'string' ? input.action.trim().toLowerCase() : '';
    if (!CHAOS_ACTIONS.includes(action)) {
      throw new Error(`混沌操作应为 ${CHAOS_ACTIONS.join(' / ')} 之一`);
    }
    const reqVectors = Array.isArray(input.vectors)
      ? [...new Set(input.vectors.map(v => String(v || '').trim().toLowerCase()).filter(v => CHAOS_VECTORS.includes(v)))]
      : undefined;
    const cleanPayload = {
      action,
      ...(reqVectors ? { vectors: reqVectors } : {}),
      ...(input.maxFaultCount !== undefined ? { maxFaultCount: clampInt(input.maxFaultCount, 1, 100, DEFAULT_CHAOS_ENGINE.maxFaultCount) } : {}),
      ...(input.ttlMs !== undefined ? { ttlMs: clampInt(input.ttlMs, 5000, 300000, DEFAULT_CHAOS_ENGINE.ttlMs) } : {}),
      ...(input.seed !== undefined ? { seed: clampInt(input.seed, 0, 0xFFFFFFFF, DEFAULT_CHAOS_ENGINE.seed) } : {}),
    };
    const kernel = this.activeKernel();
    let live = null;
    if (kernel) {
      try {
        if (typeof kernel.runChaos === 'function') live = await kernel.runChaos(cleanPayload);
        else if (typeof kernel.router?.runChaos === 'function') live = await kernel.router.runChaos(cleanPayload);
      } catch {}
    }
    if (live && typeof live === 'object') {
      const config = normalizeChaosEngine(live.config || this.getSelfHealConfig().chaosEngine, this.getSelfHealConfig().chaosEngine);
      this._selfHeal = normalizeSelfHealConfig({ ...this.getSelfHealConfig(), chaosEngine: config }, this.getSelfHealConfig());
      const rawChaos = live.chaos || (typeof live.faultsInjected === 'number' ? live : null);
      const extraFields = {};
      if (Array.isArray(live.drills)) extraFields.drills = normalizeChaosMetrics({ recentDrills: live.drills }, config).recentDrills;
      if (typeof live.durationMs === 'number' && Number.isFinite(live.durationMs)) extraFields.durationMs = Math.max(0, Math.round(live.durationMs));
      if (live.error) extraFields.error = String(live.error);
      return this.scrubPayload({ ok: live.ok !== false, action, chaos: normalizeChaosMetrics(rawChaos, config), config, source: 'kernel', ...extraFields });
    }
    if (action === 'run_battery') {
      const res = this.triggerDemoSelfHeal({ scenario: 'chaos-battery', instant: true });
      return this.scrubPayload({ ok: true, action, chaos: res.telemetry.metrics.chaos, config: this.getSelfHealConfig().chaosEngine, source: 'local' });
    }
    const current = this.getSelfHealConfig();
    if (action === 'arm') {
      const nextCfg = normalizeChaosEngine({ ...current.chaosEngine, enabled: true, vectors: reqVectors && reqVectors.length ? reqVectors : CHAOS_VECTORS.slice(0, 6), ...cleanPayload }, current.chaosEngine);
      this._selfHeal = normalizeSelfHealConfig({ ...current, chaosEngine: nextCfg }, current);
      if (this._demoTelemetry) this._demoTelemetry.chaos = normalizeChaosMetrics({ ...(this._demoTelemetry.chaos || {}), enabled: true, armedVectors: nextCfg.vectors, remainingFaults: nextCfg.maxFaultCount, ttlRemainingMs: nextCfg.ttlMs }, nextCfg);
    } else if (action === 'disarm') {
      const nextCfg = normalizeChaosEngine({ ...current.chaosEngine, enabled: false }, current.chaosEngine);
      this._selfHeal = normalizeSelfHealConfig({ ...current, chaosEngine: nextCfg }, current);
      if (this._demoTelemetry?.chaos) this._demoTelemetry.chaos = normalizeChaosMetrics({ ...this._demoTelemetry.chaos, enabled: false, armedVectors: [], remainingFaults: 0, ttlRemainingMs: 0 }, nextCfg);
    } else if (action === 'reset') {
      const nextCfg = normalizeChaosEngine({ ...DEFAULT_CHAOS_ENGINE }, DEFAULT_CHAOS_ENGINE);
      this._selfHeal = normalizeSelfHealConfig({ ...current, chaosEngine: nextCfg }, current);
      if (this._demoTelemetry) this._demoTelemetry.chaos = normalizeChaosMetrics(null, nextCfg);
    }
    return this.scrubPayload({ ok: true, action, chaos: this.telemetry([]).metrics.chaos, config: this.getSelfHealConfig().chaosEngine, source: 'local' });
  }
  getPlugins() {
    const kernel = this.activeKernel();
    let live = null;
    if (kernel) {
      try {
        if (typeof kernel.getPlugins === 'function') live = kernel.getPlugins();
        else if (typeof kernel.router?.getPlugins === 'function') live = kernel.router.getPlugins();
      } catch {}
    }
    const rawPlugins = live?.plugins || (live && Array.isArray(live.list) ? live : null);
    const plugins = rawPlugins ? normalizePluginsMetrics(rawPlugins) : normalizePluginsMetrics(this.telemetry([]).metrics.plugins || this._localPlugins);
    return this.scrubPayload({ ok: true, plugins, list: plugins.list, source: kernel ? 'kernel' : 'local' });
  }
  setPlugin(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('插件配置参数必须是对象');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name) throw new Error('缺少插件名称');
    if (input.failPolicy !== undefined) {
      const p = String(input.failPolicy || '').trim().toLowerCase();
      if (!PLUGIN_FAIL_POLICIES.includes(p)) throw new Error(`failPolicy 应为 ${PLUGIN_FAIL_POLICIES.join(' / ')} 之一`);
    }
    const cleanPatch = {
      name: name.slice(0, 64),
      ...(typeof input.enabled === 'boolean' ? { enabled: input.enabled } : {}),
      ...(input.failPolicy !== undefined ? { failPolicy: String(input.failPolicy).trim().toLowerCase() } : {}),
      ...(input.timeoutMs !== undefined ? { timeoutMs: clampInt(input.timeoutMs, 10, 2000, 250) } : {}),
      ...(input.priority !== undefined && Number.isFinite(Number(input.priority)) ? { priority: clampInt(input.priority, -1000, 10000, 100) } : {}),
    };
    const kernel = this.activeKernel();
    let live = null;
    if (kernel) {
      try {
        if (typeof kernel.setPlugin === 'function') live = kernel.setPlugin(cleanPatch);
        else if (typeof kernel.router?.setPlugin === 'function') live = kernel.router.setPlugin(cleanPatch);
      } catch {}
    }
    if (live && typeof live === 'object') {
      if (live.ok === false && live.notFound) throw new Error(live.error || `插件 "${cleanPatch.name}" 不存在`);
      const rawPlugins = live.plugins || (Array.isArray(live.list) ? live : null);
      const plugins = rawPlugins ? normalizePluginsMetrics(rawPlugins) : normalizePluginsMetrics(this.telemetry([]).metrics.plugins);
      const plugin = live.plugin ? normalizePluginEntry(live.plugin) : (plugins.list.find(x => x.name === cleanPatch.name) || null);
      return this.scrubPayload({ ok: live.ok !== false, ...(live.error ? { error: String(live.error) } : {}), plugin, plugins, list: plugins.list, source: 'kernel' });
    }
    const currentState = this._demoTelemetry?.plugins || this._localPlugins;
    const list = currentState.list.map(x => ({ ...x, hooks: [...x.hooks] }));
    const idx = list.findIndex(x => x.name === cleanPatch.name);
    if (idx === -1) throw new Error(`插件 "${cleanPatch.name}" 不存在`);
    const updated = normalizePluginEntry({ ...list[idx], ...cleanPatch });
    list[idx] = updated;
    const nextPlugins = normalizePluginsMetrics({ ...currentState, total: list.length, active: list.filter(x => x.enabled).length, list });
    if (this._demoTelemetry?.plugins) this._demoTelemetry.plugins = nextPlugins;
    else this._localPlugins = nextPlugins;
    this.emit({ type: 'plugin_toggled', ts: new Date().toISOString(), plugin: updated.name, enabled: updated.enabled, failPolicy: updated.failPolicy, timeoutMs: updated.timeoutMs });
    return this.scrubPayload({ ok: true, plugin: updated, plugins: nextPlugins, list: nextPlugins.list, source: 'local' });
  }
  getLocalEngines() {
    const kernel = this.activeKernel();
    const cfg = this.getSelfHealConfig().localHybrid;
    let live = null;
    if (kernel) {
      try {
        if (typeof kernel.getLocalEngines === 'function') live = kernel.getLocalEngines();
        else if (typeof kernel.router?.getLocalEngines === 'function') live = kernel.router.getLocalEngines();
      } catch {}
    }
    const rawLocal = live?.localEngines || (live && Array.isArray(live.engines) ? live : null);
    const localEngines = rawLocal
      ? normalizeLocalEnginesMetrics(rawLocal, cfg)
      : normalizeLocalEnginesMetrics(this.telemetry([]).metrics.localEngines || this._localEngines, cfg);
    return this.scrubPayload({ ok: true, localEngines, engines: localEngines.engines, config: cfg, source: kernel ? 'kernel' : 'local' });
  }
  async probeLocalEngines(input = {}) {
    const cleanOpts = {
      ...(input && typeof input === 'object' && input.timeoutMs !== undefined ? { timeoutMs: clampInt(input.timeoutMs, 50, 2000, 300) } : {}),
    };
    const kernel = this.activeKernel();
    const cfg = this.getSelfHealConfig().localHybrid;
    let live = null;
    if (kernel) {
      try {
        if (typeof kernel.probeLocalEngines === 'function') live = await kernel.probeLocalEngines(cleanOpts);
        else if (typeof kernel.router?.probeLocalEngines === 'function') live = await kernel.router.probeLocalEngines(cleanOpts);
      } catch {}
    }
    if (live && typeof live === 'object') {
      const rawLocal = live.localEngines || (Array.isArray(live.engines) ? live : null);
      const localEngines = normalizeLocalEnginesMetrics(rawLocal || this.telemetry([]).metrics.localEngines, cfg);
      return this.scrubPayload({ ok: live.ok !== false, localEngines, engines: localEngines.engines, config: cfg, source: 'kernel' });
    }
    const nowIso = new Date().toISOString();
    const current = this._demoTelemetry?.localEngines || this._localEngines;
    const nextLocal = normalizeLocalEnginesMetrics({
      ...current,
      lastProbeAt: nowIso,
      engines: current.engines?.length ? current.engines : DEFAULT_LOCAL_ENGINES_LIST.map(e => ({ ...e, models: [] })),
    }, cfg);
    if (this._demoTelemetry?.localEngines) this._demoTelemetry.localEngines = nextLocal;
    else this._localEngines = nextLocal;
    this.emit({ type: 'local_engines_probed', ts: nowIso, onlineCount: nextLocal.onlineCount, totalModels: nextLocal.totalModels, loopbackOnly: true });
    return this.scrubPayload({ ok: true, localEngines: nextLocal, engines: nextLocal.engines, config: cfg, source: 'local' });
  }
  clearDemoTimers() {
    for (const timer of this._demoTimers) clearTimeout(timer);
    this._demoTimers.clear();
  }
  triggerDemoSelfHeal(input = {}) {
    const scenario = typeof input.scenario === 'string' && input.scenario.trim()
      ? input.scenario.trim().toLowerCase()
      : 'refusal-heal';
    if (!DEMO_SCENARIOS.includes(scenario)) {
      throw new Error('未知演示场景');
    }
    if (scenario === 'reset') {
      this.clearDemoTimers();
      this._demoTelemetry = null;
      this.emit({ type: 'demo_reset', demo: true, ts: new Date().toISOString() });
      return { ok: true, scenario: 'reset', telemetry: this.telemetry([]) };
    }
    if (!this._demoTelemetry) {
      this._demoTelemetry = {
        refusalsDetected: 0, selfHealsAttempted: 0, selfHealsSucceeded: 0, protocolFallbacks: 0,
        reasoningStarvationsHealed: 0, contextCompactions: 0, modelNormalizations: 0, hedgesWon: 0, hedgesCancelled: 0, toolJsonRepaired: 0,
        loopsDetected: 0, loopsBroken: 0, streamContinuations: 0, continuationOverlapTrimmedChars: 0, headroomLowEvents: 0,
        schemaValidationsFailed: 0, schemaHealsLocal: 0, schemaHealsRetry: 0, escalationsTriggered: 0, escalationsSucceeded: 0, escalationRate: null,
        memoHits: 0, memoMisses: 0, coalescedRequests: 0, memoEntries: 0, memoBytes: 0, multimodalRepairs: 0, sloTuner: null,
        otlpSpansQueued: 0, otlpSpansExported: 0, otlpExportFailures: 0, toolSchemasMinified: 0, toolSchemaBytesSaved: 0, toolSchemaTokensSavedEst: 0,
        thinkingRunawaysStopped: 0, totalThinkingTokens: 0, activeThinkingSessions: 0,
        budget: null, egressSecretsDetected: 0, egressSecretsRedacted: 0, egressRequestsBlocked: 0, chaos: null, plugins: null, realtime: null, localEngines: null,
        ttftSamples: [], avgTtftMs: null, p50TtftMs: null, p95TtftMs: null, p99TtftMs: null, currentTps: 0, peakTps: 0,
        cacheHitRate: 86.4, throughputHistory: [],
        routeOutcomes: { 'coldcoffee-primary': ['ok', 'ok'], 'coldcoffee-backup': ['ok'] },
        routeHeadroom: {
          'coldcoffee-primary': { ratio: 0.78, pct: 78, remainingRequests: 39, limitRequests: 50, remainingTokens: 78000, limitTokens: 100000, resetInMs: 42000, status: 'ok' },
          'coldcoffee-backup': { ratio: 0.92, pct: 92, remainingRequests: 46, limitRequests: 50, remainingTokens: 92000, limitTokens: 100000, resetInMs: 51000, status: 'ok' },
        },
        waterfall: [],
        events: [],
      };
    }
    const model = String(input.model || 'gpt-6.3-astra').slice(0, 64);
    const refusalSteps = [
      { type: 'refusal_detected', anomalyType: 'hard_refusal', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', counters: { refusalsDetected: 1 }, ttftMs: 150, tps: 118.4 },
      { type: 'self_heal_started', trigger: 'hard_refusal', strategy: 'engineering_reframe', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', counters: { selfHealsAttempted: 1 }, ttftMs: 128, tps: 148.0 },
      { type: 'self_heal_succeeded', trigger: 'hard_refusal', strategy: 'engineering_reframe', attempts: 1, routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', counters: { selfHealsSucceeded: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, ttftMs: 110, tps: 184.6 },
    ];
    const fallbackSteps = [
      { type: 'refusal_detected', anomalyType: 'soft_refusal', routeId: 'coldcoffee-primary', model, protocol: 'openai-responses', counters: { refusalsDetected: 1 }, ttftMs: 146, tps: 122.0 },
      { type: 'self_heal_started', trigger: 'soft_refusal', strategy: 'protocol_fallback', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model, protocol: 'openai-responses', counters: { selfHealsAttempted: 1 }, ttftMs: 132, tps: 140.5 },
      { type: 'protocol_fallback', fromProtocol: 'openai-responses', toProtocol: 'openai-chat', fromEndpoint: '/v1/responses', toEndpoint: '/v1/chat/completions', attempt: 1, routeId: 'coldcoffee-backup', model, counters: { protocolFallbacks: 1 }, routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'fallback' }, ttftMs: 120, tps: 162.4 },
      { type: 'self_heal_succeeded', trigger: 'soft_refusal', strategy: 'protocol_fallback', attempts: 2, routeId: 'coldcoffee-backup', model, protocol: 'openai-chat', counters: { selfHealsSucceeded: 1 }, routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'healed' }, ttftMs: 114, tps: 178.2 },
    ];
    const starvationSteps = [
      { type: 'refusal_detected', anomalyType: 'reasoning_starvation', routeId: 'coldcoffee-primary', model, protocol: 'anthropic-messages', counters: { refusalsDetected: 1 }, ttftMs: 164, tps: 94.0 },
      { type: 'model_normalized', routeId: 'coldcoffee-primary', model, adjustments: ['boost_max_tokens:320->1024', 'step_down_reasoning:high->medium'], counters: { modelNormalizations: 1 }, ttftMs: 140, tps: 138.0 },
      { type: 'self_heal_started', trigger: 'reasoning_starvation', strategy: 'reasoning_starvation_boost', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model, counters: { selfHealsAttempted: 1 }, ttftMs: 124, tps: 156.0 },
      { type: 'reasoning_starvation_healed', routeId: 'coldcoffee-primary', model, originalMaxTokens: 320, boostedMaxTokens: 1024, effortBefore: 'high', effortAfter: 'medium', counters: { reasoningStarvationsHealed: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, ttftMs: 112, tps: 186.4 },
      { type: 'self_heal_succeeded', trigger: 'reasoning_starvation', strategy: 'reasoning_starvation_boost', attempts: 1, routeId: 'coldcoffee-primary', model, counters: { selfHealsSucceeded: 1 }, ttftMs: 112, tps: 186.4 },
    ];
    const compactSteps = [
      { type: 'context_compacted', routeId: 'coldcoffee-primary', model, stage: 2, tokensBefore: 128400, tokensAfter: 61200, savedTokens: 67200, foldedToolResults: 6, prunedTurns: 4, toolChoiceReset: 'auto', counters: { contextCompactions: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, ttftMs: 134, tps: 148.0 },
      { type: 'self_heal_started', trigger: 'context_length', strategy: 'pair_aware_compaction', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model, counters: { selfHealsAttempted: 1 }, ttftMs: 118, tps: 168.4 },
      { type: 'self_heal_succeeded', trigger: 'context_length', strategy: 'pair_aware_compaction', attempts: 1, routeId: 'coldcoffee-primary', model, counters: { selfHealsSucceeded: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' }, ttftMs: 104, tps: 192.0 },
    ];
    const hedgeSteps = [
      { type: 'model_normalized', routeId: 'coldcoffee-primary', model, adjustments: ['strip_temperature_claude5', 'clamp_cache_control:4'], counters: { modelNormalizations: 1 }, ttftMs: 142, tps: 136.0 },
      { type: 'hedge_won', winnerRouteId: 'coldcoffee-backup', loserRouteId: 'coldcoffee-primary', routeId: 'coldcoffee-backup', winnerTtftMs: 96, hedgeDelayMs: 1200, model, counters: { hedgesWon: 1 }, routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'ok' }, ttftMs: 96, tps: 198.6 },
      { type: 'hedge_cancelled', routeId: 'coldcoffee-primary', winnerRouteId: 'coldcoffee-backup', reason: 'winner_first_content_byte', socketDrained: true, model, counters: { hedgesCancelled: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'fallback' }, ttftMs: 96, tps: 198.6 },
    ];
    const toolJsonSteps = [
      { type: 'tool_json_repaired', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', toolName: 'apply_patch', callId: 'call_demo_patch_1', fixes: ['strip_code_fence', 'remove_trailing_comma', 'close_unterminated_brace'], repairs: ['strip_code_fence', 'remove_trailing_comma', 'close_unterminated_brace'], originalLength: 184, repairedLength: 171, mode: 'sse_buffered', counters: { toolJsonRepaired: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, ttftMs: 118, tps: 166.2 },
      { type: 'self_heal_succeeded', trigger: 'malformed_tool_json', strategy: 'tool_json_repair', attempts: 1, routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', toolName: 'apply_patch', latencyMs: 196, counters: { selfHealsAttempted: 1, selfHealsSucceeded: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' }, ttftMs: 108, tps: 188.4 },
    ];
    const loopBreakSteps = [
      { type: 'loop_detected', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', loopKind: 'content_chanting', repeatCount: 8, windowChars: 4096, counters: { loopsDetected: 1 }, ttftMs: 122, tps: 142.0 },
      { type: 'loop_broken', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', loopKind: 'content_chanting', action: 'post_flush_clean_stop', fenceClosed: true, latencyMs: 294, counters: { loopsBroken: 1, selfHealsAttempted: 1, selfHealsSucceeded: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, waterfall: { routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', status: 200, totalMs: 412, ttftMs: 116, phases: { queueMs: 6, normalizeMs: 8, ttftMs: 116, streamMs: 198, healMs: 84, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 87.2, flags: { healed: true, loopBroken: true, toolRepaired: false, continued: false, cacheHit: true, hedged: false } }, ttftMs: 116, tps: 178.4 },
    ];
    const streamContinueSteps = [
      { type: 'stream_continued', routeId: 'coldcoffee-primary', model, protocol: 'anthropic-messages', reason: 'max_tokens', attempt: 1, maxContinuations: 2, overlapTrimmedChars: 42, resumedChars: 640, latencyMs: 368, counters: { streamContinuations: 1, continuationOverlapTrimmedChars: 42, selfHealsAttempted: 1, selfHealsSucceeded: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, waterfall: { routeId: 'coldcoffee-primary', model, protocol: 'anthropic-messages', status: 200, totalMs: 526, ttftMs: 114, phases: { queueMs: 5, normalizeMs: 9, ttftMs: 114, streamMs: 252, healMs: 0, toolRepairMs: 0, continueMs: 146 }, cacheHitPct: 89.4, flags: { healed: true, loopBroken: false, toolRepaired: false, continued: true, cacheHit: true, hedged: false } }, ttftMs: 114, tps: 191.2 },
    ];
    const headroomLowSteps = [
      { type: 'headroom_low', routeId: 'coldcoffee-primary', fallbackRouteId: 'coldcoffee-backup', model, protocol: 'openai-responses', ratio: 0.08, pct: 8.0, remainingRequests: 4, limitRequests: 50, remainingTokens: 8200, limitTokens: 100000, resetInMs: 14000, status: 'low', counters: { headroomLowEvents: 1 }, routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'ok' }, routeHeadroom: { routeId: 'coldcoffee-primary', headroom: { ratio: 0.08, pct: 8.0, remainingRequests: 4, limitRequests: 50, remainingTokens: 8200, limitTokens: 100000, resetInMs: 14000, status: 'low' } }, waterfall: { routeId: 'coldcoffee-backup', model, protocol: 'openai-responses', status: 200, totalMs: 318, ttftMs: 96, phases: { queueMs: 4, normalizeMs: 6, ttftMs: 96, streamMs: 212, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 88.0, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false } }, ttftMs: 96, tps: 186.0 },
    ];
    const schemaHealSteps = [
      { type: 'schema_validation_failed', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', schemaName: 'audit_finding', errors: [{ path: '$.items[0].status', reason: 'expected enum [ok, warn, err]' }], stage: 1, counters: { schemaValidationsFailed: 1 }, ttftMs: 126, tps: 146.0 },
      { type: 'schema_healed', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', schemaName: 'audit_finding', mode: 'local_coerce', coercions: ['$.count:"42"->42', 'strip_unknown:$.debug'], latencyMs: 0, counters: { schemaHealsLocal: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, ttftMs: 112, tps: 174.0 },
      { type: 'schema_healed', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', schemaName: 'audit_finding', mode: 'feedback_retry', attempts: 1, latencyMs: 242, counters: { schemaHealsRetry: 1, selfHealsAttempted: 1, selfHealsSucceeded: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, waterfall: { routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', status: 200, totalMs: 374, ttftMs: 108, phases: { queueMs: 4, normalizeMs: 6, ttftMs: 108, streamMs: 188, healMs: 68, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 88.6, flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: true, escalated: false } }, ttftMs: 108, tps: 186.8 },
    ];
    const cascadeEscalateSteps = [
      { type: 'cascade_escalated', fromRouteId: 'coldcoffee-primary', toRouteId: 'coldcoffee-backup', routeId: 'coldcoffee-backup', model, protocol: 'openai-responses', trigger: 'soft_refusal', complexityBypass: false, escalationRate: 0.34, latencyMs: 286, counters: { escalationsTriggered: 1, escalationsSucceeded: 1, selfHealsAttempted: 1, selfHealsSucceeded: 1 }, routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'healed' }, waterfall: { routeId: 'coldcoffee-backup', model, protocol: 'openai-responses', status: 200, totalMs: 398, ttftMs: 102, phases: { queueMs: 5, normalizeMs: 7, ttftMs: 102, streamMs: 192, healMs: 92, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 89.0, flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: true } }, ttftMs: 102, tps: 194.2 },
      { type: 'cascade_budget_warn', routeId: 'coldcoffee-backup', model, escalationRate: 0.34, maxEscalationRatio: 0.3, windowRequests: 50, ttftMs: 102, tps: 194.2 },
    ];
    const memoCoalesceSteps = [
      { type: 'request_coalesced', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', waiters: 2, leaderSurvivedDisconnect: true, cacheHeader: 'COALESCED', counters: { coalescedRequests: 1, memoMisses: 1, memoEntries: 12, memoBytes: 48200 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' }, ttftMs: 18, tps: 214.0 },
      { type: 'cache_memo_hit', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', cacheHeader: 'HIT', memoEntries: 12, memoBytes: 48200, latencyMs: 2, counters: { memoHits: 1, memoEntries: 12, memoBytes: 48200 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' }, waterfall: { routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', status: 200, totalMs: 4, ttftMs: 0, phases: { queueMs: 1, normalizeMs: 1, ttftMs: 0, streamMs: 2, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 100, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: true, coalesced: true, mediaRepaired: false } }, ttftMs: 0, tps: 248.0 },
    ];
    const mediaRepairSteps = [
      { type: 'multimodal_repaired', routeId: 'coldcoffee-primary', model, protocol: 'anthropic-messages', mediaType: 'image/jpeg', detectedType: 'image/png', count: 1, approxBytes: 184320, adjustments: ['fix_mismatched_media_type:image/jpeg->image/png', 'strip_data_uri_prefix'], counters: { multimodalRepairs: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, waterfall: { routeId: 'coldcoffee-primary', model, protocol: 'anthropic-messages', status: 200, totalMs: 312, ttftMs: 104, phases: { queueMs: 4, normalizeMs: 12, ttftMs: 104, streamMs: 192, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 87.5, flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: true } }, ttftMs: 104, tps: 182.6 },
    ];
    const sloTunerSteps = [
      { type: 'slo_tuner_adjusted', routeId: 'coldcoffee-primary', model, enabled: true, effectiveBufferMs: 320, effectiveHedgeMs: 1450, effectiveHedgeRefillRate: 0.1, cleanStreak: 12, globalGradient: 0.94, reason: 'clean_streak_tighten', sloTuner: { enabled: true, effectiveBufferMs: 320, effectiveHedgeMs: 1450, effectiveHedgeRefillRate: 0.1, cleanStreak: 12, globalGradient: 0.94 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' }, ttftMs: 98, tps: 196.4 },
    ];
    const thinkingGuardSteps = [
      { type: 'thinking_runaway_stopped', routeId: 'coldcoffee-primary', model, protocol: 'anthropic-messages', traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', trigger: 'thinking_runaway', reason: 'max_thinking_tokens_exceeded', thinkingTokensEst: 8420, thinkingMs: 1840, effortBefore: 'high', effortAfter: 'low', counters: { thinkingRunawaysStopped: 1, totalThinkingTokens: 8420, selfHealsAttempted: 1, activeThinkingSessions: 0 }, ttftMs: 144, tps: 132.0 },
      { type: 'self_heal_succeeded', trigger: 'thinking_runaway', strategy: 'reasoning_effort_stepdown', attempts: 1, routeId: 'coldcoffee-primary', model, protocol: 'anthropic-messages', traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', thinkingTokensEst: 8420, thinkingMs: 1840, latencyMs: 318, counters: { selfHealsSucceeded: 1, activeThinkingSessions: 0 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, waterfall: { routeId: 'coldcoffee-primary', traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', model, protocol: 'anthropic-messages', status: 200, totalMs: 428, ttftMs: 112, thinkingMs: 1840, thinkingTokensEst: 8420, phases: { queueMs: 4, normalizeMs: 6, ttftMs: 112, streamMs: 214, healMs: 92, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 88.4, flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: true, toolsMinified: false } }, ttftMs: 112, tps: 188.4 },
    ];
    const toolMinifySteps = [
      { type: 'tool_schema_minified', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', traceId: 'b2c3d4e5f60718293a4b5c6d7e8f90a1', toolCount: 14, originalBytes: 51200, minifiedBytes: 32780, bytesSaved: 18420, tokensSavedEst: 4605, reductionPct: 36.0, counters: { toolSchemasMinified: 1, toolSchemaBytesSaved: 18420, toolSchemaTokensSavedEst: 4605 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' }, waterfall: { routeId: 'coldcoffee-primary', traceId: 'b2c3d4e5f60718293a4b5c6d7e8f90a1', model, protocol: 'openai-chat', status: 200, totalMs: 264, ttftMs: 94, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 3, normalizeMs: 9, ttftMs: 94, streamMs: 158, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 91.2, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: true } }, ttftMs: 94, tps: 204.6 },
    ];
    const otlpExportSteps = [
      { type: 'otlp_batch_exported', routeId: 'coldcoffee-primary', model, protocol: 'openai-responses', traceId: 'c3d4e5f60718293a4b5c6d7e8f90a1b2', endpoint: 'http://127.0.0.1:4318/v1/traces', spanCount: 4, latencyMs: 14, counters: { otlpSpansExported: 4 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' }, waterfall: { routeId: 'coldcoffee-primary', traceId: 'c3d4e5f60718293a4b5c6d7e8f90a1b2', model, protocol: 'openai-responses', status: 200, totalMs: 248, ttftMs: 92, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 3, normalizeMs: 5, ttftMs: 92, streamMs: 148, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 90.0, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false } }, ttftMs: 92, tps: 208.0 },
    ];
    const egressDlpSteps = [
      {
        type: 'egress_secret_detected',
        routeId: 'coldcoffee-primary',
        model,
        protocol: 'openai-chat',
        traceId: 'd4e5f60718293a4b5c6d7e8f90a1b2c3',
        mode: 'redact',
        count: 2,
        categories: ['aws_access_key', 'github_pat'],
        fieldPaths: ['messages[1].content', 'messages[2].content'],
        counters: { egressSecretsDetected: 2, egressSecretsRedacted: 2 },
        routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' },
        waterfall: {
          routeId: 'coldcoffee-primary',
          traceId: 'd4e5f60718293a4b5c6d7e8f90a1b2c3',
          model,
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
            before: { model, temperature: 0.7, toolSchemaBytes: 51200, egressSecrets: 2 },
            after: { model, thinking: 'adaptive', toolSchemaBytes: 32780, egressSecrets: 0, dlpMode: 'redact' },
            changes: [
              { path: 'temperature', kind: 'removed', before: 0.7 },
              { path: 'thinking', kind: 'added', after: 'adaptive' },
              { path: 'messages[1].content', kind: 'changed', before: '[2 secret patterns]', after: '__CC_REDACTED_AWS_1__, __CC_REDACTED_GITHUB_2__' },
              { path: 'tools.bytes', kind: 'changed', before: 51200, after: 32780 },
            ],
          },
        },
        ttftMs: 98,
        tps: 194.2,
      },
    ];
    const budgetGuardSteps = [
      {
        type: 'budget_warning',
        routeId: 'coldcoffee-primary',
        model,
        protocol: 'openai-responses',
        traceId: 'e5f60718293a4b5c6d7e8f90a1b2c3d4',
        estimatedUsd: 1.68,
        maxUsd: 2.0,
        totalTokens: 210000,
        maxTokens: 250000,
        ratio: 0.84,
        status: 'warning',
        budget: { enabled: true, estimatedUsd: 1.68, maxUsd: 2.0, totalTokens: 210000, maxTokens: 250000, ratio: 0.84, status: 'warning', warnings: 1, downgrades: 0, blocks: 0, estimated: true },
        ttftMs: 110,
        tps: 176.0,
      },
      {
        type: 'budget_downgraded',
        routeId: 'coldcoffee-backup',
        fromModel: model,
        toModel: 'gpt-6.2-sol',
        model: 'gpt-6.2-sol',
        downgradeEffort: 'low',
        protocol: 'openai-responses',
        traceId: 'e5f60718293a4b5c6d7e8f90a1b2c3d4',
        estimatedUsd: 2.08,
        maxUsd: 2.0,
        totalTokens: 260000,
        maxTokens: 250000,
        ratio: 1.04,
        status: 'downgraded',
        budget: { enabled: true, estimatedUsd: 2.08, maxUsd: 2.0, totalTokens: 260000, maxTokens: 250000, ratio: 1.04, status: 'downgraded', warnings: 1, downgrades: 1, blocks: 0, estimated: true },
        routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'healed' },
        waterfall: {
          routeId: 'coldcoffee-backup',
          traceId: 'e5f60718293a4b5c6d7e8f90a1b2c3d4',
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
            before: { model, reasoningEffort: 'high', budgetRatio: 1.04 },
            after: { model: 'gpt-6.2-sol', reasoningEffort: 'low', budgetAction: 'downgraded' },
            changes: [
              { path: 'model', kind: 'changed', before: model, after: 'gpt-6.2-sol' },
              { path: 'reasoning.effort', kind: 'changed', before: 'high', after: 'low' },
              { path: 'x-coldcoffee-budget-status', kind: 'added', after: 'downgraded' },
            ],
          },
        },
        ttftMs: 84,
        tps: 218.4,
      },
    ];
    const nowIsoChaos = new Date().toISOString();
    const chaosDrills = [
      { id: 'drill-1', ts: nowIsoChaos, vector: 'refusal_burst', recovered: true, recoveryMs: 38.4, strategy: 'engineering_reframe', detail: 'Pre-flush hard refusal healed on attempt 1' },
      { id: 'drill-2', ts: nowIsoChaos, vector: 'reasoning_starvation', recovered: true, recoveryMs: 44.2, strategy: 'budget_boost_and_effort_stepdown', detail: 'Boosted max_tokens and stepped reasoning effort down' },
      { id: 'drill-3', ts: nowIsoChaos, vector: 'loop_chanting', recovered: true, recoveryMs: 31.6, strategy: 'loop_breaker_clean_stop', detail: 'Detected repetitive cycle and terminated cleanly' },
      { id: 'drill-4', ts: nowIsoChaos, vector: 'midstream_cutoff', recovered: true, recoveryMs: 52.8, strategy: 'seamless_auto_continue', detail: 'Trimmed overlap and resumed truncated output' },
      { id: 'drill-5', ts: nowIsoChaos, vector: 'malformed_tool_json', recovered: true, recoveryMs: 24.5, strategy: 'tool_json_repair', detail: 'Stripped markdown fence and closed JSON brace' },
      { id: 'drill-6', ts: nowIsoChaos, vector: 'schema_violation', recovered: true, recoveryMs: 63.5, strategy: 'schema_local_coerce_and_retry', detail: 'Coerced field type and verified strict JSON schema' },
    ];
    const chaosBatterySteps = [
      { type: 'chaos_fault_injected', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', traceId: 'f60718293a4b5c6d7e8f90a1b2c3d4e5', vector: 'refusal_burst', vectors: chaosDrills.map(d => d.vector), faultCount: chaosDrills.length, ttftMs: 96, tps: 184.0 },
      { type: 'chaos_drill_completed', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', traceId: 'f60718293a4b5c6d7e8f90a1b2c3d4e5', faultsInjected: 6, faultsHealed: 6, faultsFailed: 0, recoveryRatePct: 100, meanRecoveryMs: 42.5, grade: 'A+', vectors: chaosDrills.map(d => d.vector), chaos: { enabled: false, armedVectors: [], remainingFaults: 0, ttlRemainingMs: 0, faultsInjected: 6, faultsHealed: 6, faultsFailed: 0, recoveryRatePct: 100, meanRecoveryMs: 42.5, grade: 'A+', recentDrills: chaosDrills }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'healed' }, waterfall: { routeId: 'coldcoffee-primary', traceId: 'f60718293a4b5c6d7e8f90a1b2c3d4e5', model, protocol: 'openai-chat', status: 200, totalMs: 255, ttftMs: 42.5, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 3, normalizeMs: 6, ttftMs: 42.5, streamMs: 120, healMs: 83.5, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 89.5, flags: { healed: true, loopBroken: true, toolRepaired: true, continued: true, cacheHit: true, hedged: false, schemaHealed: true, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: true } }, ttftMs: 42.5, tps: 212.0 },
    ];
    const demoPluginsFinal = {
      total: 3, active: 3, hookInvocations: 14, hookErrors: 1, shortCircuits: 1,
      list: [
        { name: 'trace-tagger', version: '6.1.0', priority: 10, enabled: true, failPolicy: 'open', timeoutMs: 250, hooks: ['onRequest', 'onResponse'], invocations: 8, errors: 0, avgMs: 0.4 },
        { name: 'policy-cache-gate', version: '6.1.0', priority: 40, enabled: true, failPolicy: 'open', timeoutMs: 250, hooks: ['onRequest', 'onRouteSelect'], invocations: 2, errors: 1, avgMs: 1.8 },
        { name: 'cost-header-tagger', version: '6.1.0', priority: 90, enabled: true, failPolicy: 'open', timeoutMs: 250, hooks: ['onResponse'], invocations: 4, errors: 0, avgMs: 0.3 },
      ],
    };
    const pluginPipelineSteps = [
      { type: 'plugin_toggled', plugin: 'policy-cache-gate', enabled: true, failPolicy: 'open', timeoutMs: 250, routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', plugins: { ...demoPluginsFinal, hookInvocations: 6, hookErrors: 0, shortCircuits: 0 }, ttftMs: 92, tps: 190.4 },
      { type: 'plugin_error', plugin: 'policy-cache-gate', hook: 'onRouteSelect', failPolicy: 'open', isolated: true, routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', plugins: { ...demoPluginsFinal, hookInvocations: 10, hookErrors: 1, shortCircuits: 0 }, ttftMs: 88, tps: 198.0 },
      { type: 'plugin_short_circuit', plugin: 'policy-cache-gate', hook: 'onRequest', status: 200, savedUpstreamCall: true, routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', plugins: demoPluginsFinal, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' }, waterfall: { routeId: 'coldcoffee-primary', traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', model, protocol: 'openai-chat', status: 200, totalMs: 4.2, ttftMs: 1.8, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 0.4, normalizeMs: 0.6, ttftMs: 1.8, streamMs: 1.4, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 100, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: true } }, ttftMs: 1.8, tps: 248.6 },
    ];
    const realtimeVoiceSteps = [
      { type: 'realtime_cswsh_blocked', path: '/v1/realtime', origin: 'https://untrusted.invalid', routeId: 'coldcoffee-primary', model, protocol: 'openai-realtime', traceId: 'b2c3d4e5f60718293a4b5c6d7e8f90a1', realtime: { activeSessions: 0, totalSessions: 0, failedUpgrades: 0, cswshBlocked: 1, totalTurns: 0, avgVoiceTtfaMs: null, lastVoiceTtfaMs: null, resumedSessions: 0 }, ttftMs: 84, tps: 186.0 },
      { type: 'realtime_connected', path: '/v1/realtime', routeId: 'coldcoffee-primary', model, protocol: 'openai-realtime', voiceTtfaMs: 142.5, turns: 4, resumed: true, traceId: 'b2c3d4e5f60718293a4b5c6d7e8f90a1', realtime: { activeSessions: 1, totalSessions: 1, failedUpgrades: 0, cswshBlocked: 1, totalTurns: 4, avgVoiceTtfaMs: 142.5, lastVoiceTtfaMs: 142.5, resumedSessions: 1 }, ttftMs: 142.5, tps: 218.0 },
      { type: 'realtime_closed', path: '/v1/realtime', routeId: 'coldcoffee-primary', model, protocol: 'openai-realtime', voiceTtfaMs: 142.5, turns: 4, durationMs: 2480, traceId: 'b2c3d4e5f60718293a4b5c6d7e8f90a1', realtime: { activeSessions: 0, totalSessions: 1, failedUpgrades: 0, cswshBlocked: 1, totalTurns: 4, avgVoiceTtfaMs: 142.5, lastVoiceTtfaMs: 142.5, resumedSessions: 1 }, routeOutcome: { routeId: 'coldcoffee-primary', outcome: 'ok' }, waterfall: { routeId: 'coldcoffee-primary', traceId: 'b2c3d4e5f60718293a4b5c6d7e8f90a1', model, protocol: 'openai-realtime', status: 101, totalMs: 2480, ttftMs: 142.5, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 2, normalizeMs: 4, ttftMs: 142.5, streamMs: 2331.5, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 89.2, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: false, realtimeSession: true, localFallback: false } }, ttftMs: 142.5, tps: 224.2 },
    ];
    const demoLocalEnginesFinal = {
      enabled: true, mode: 'cloud-first-local-fallback', lastProbeAt: new Date().toISOString(), onlineCount: 2, totalModels: 4, hybridFallbacks: 1,
      engines: [
        { id: 'ollama', label: 'Ollama', port: 11434, status: 'online', latencyMs: 6.4, modelCount: 3, models: ['qwen3:14b', 'deepseek-r1:14b', 'llama3.3:8b'] },
        { id: 'lmstudio', label: 'LM Studio', port: 1234, status: 'online', latencyMs: 8.2, modelCount: 1, models: ['gemma-3-12b-it'] },
        { id: 'llamacpp', label: 'llama-server', port: 8080, status: 'offline', latencyMs: null, modelCount: 0, models: [] },
        { id: 'vllm', label: 'vLLM', port: 8000, status: 'offline', latencyMs: null, modelCount: 0, models: [] },
        { id: 'mlx', label: 'MLX-LM', port: 8081, status: 'offline', latencyMs: null, modelCount: 0, models: [] },
      ],
    };
    const localHybridSteps = [
      { type: 'local_engines_probed', onlineCount: 2, totalModels: 4, loopbackOnly: true, routeId: 'local-ollama', model: 'qwen3:14b', protocol: 'openai-chat', traceId: 'c3d4e5f60718293a4b5c6d7e8f90a1b3', localEngines: { ...demoLocalEnginesFinal, hybridFallbacks: 0 }, ttftMs: 38, tps: 162.0 },
      { type: 'hybrid_local_fallback', engineId: 'ollama', port: 11434, model: 'qwen3:14b', numCtx: 8192, compactedTokens: 6963, routeId: 'local-ollama', protocol: 'openai-chat', traceId: 'c3d4e5f60718293a4b5c6d7e8f90a1b3', localEngines: demoLocalEnginesFinal, routeOutcome: { routeId: 'coldcoffee-backup', outcome: 'fallback' }, waterfall: { routeId: 'local-ollama', traceId: 'c3d4e5f60718293a4b5c6d7e8f90a1b3', model: 'qwen3:14b', protocol: 'openai-chat', status: 200, totalMs: 312, ttftMs: 46.2, thinkingMs: 0, thinkingTokensEst: 0, phases: { queueMs: 2, normalizeMs: 12, ttftMs: 46.2, streamMs: 251.8, healMs: 0, toolRepairMs: 0, continueMs: 0 }, cacheHitPct: 84.5, flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: false, toolsMinified: false, dlpRedacted: false, budgetAction: null, chaosDrill: false, pluginShortCircuit: false, realtimeSession: false, localFallback: true } }, ttftMs: 46.2, tps: 148.5 },
    ];
    const allSteps = scenario === 'protocol-fallback'
      ? fallbackSteps
      : scenario === 'reasoning-starvation'
        ? starvationSteps
        : scenario === 'context-compact'
          ? compactSteps
          : scenario === 'hedge-race'
            ? hedgeSteps
            : scenario === 'tool-json-repair'
              ? toolJsonSteps
              : scenario === 'loop-break'
                ? loopBreakSteps
                : scenario === 'stream-continue'
                  ? streamContinueSteps
                  : scenario === 'headroom-low'
                    ? headroomLowSteps
                    : scenario === 'schema-heal'
                      ? schemaHealSteps
                      : scenario === 'cascade-escalate'
                        ? cascadeEscalateSteps
                        : scenario === 'memo-coalesce'
                          ? memoCoalesceSteps
                          : scenario === 'media-repair'
                            ? mediaRepairSteps
                            : scenario === 'slo-tuner'
                              ? sloTunerSteps
                              : scenario === 'thinking-guard'
                                ? thinkingGuardSteps
                                : scenario === 'tool-minify'
                                  ? toolMinifySteps
                                  : scenario === 'otlp-export'
                                    ? otlpExportSteps
                                    : scenario === 'egress-dlp'
                                      ? egressDlpSteps
                                      : scenario === 'budget-guard'
                                        ? budgetGuardSteps
                                        : scenario === 'chaos-battery'
                                          ? chaosBatterySteps
                                          : scenario === 'plugin-pipeline'
                                            ? pluginPipelineSteps
                                            : scenario === 'realtime-voice'
                                              ? realtimeVoiceSteps
                                              : scenario === 'local-hybrid'
                                                ? localHybridSteps
                                                : scenario === 'latency-spike'
                                                  ? [
                                                      { type: 'telemetry:update', routeId: 'coldcoffee-primary', model, ttftMs: 108, tps: 152.0 },
                                                      { type: 'telemetry:update', routeId: 'coldcoffee-primary', model, ttftMs: 162, tps: 196.4 },
                                                      { type: 'telemetry:update', routeId: 'coldcoffee-primary', model, ttftMs: 118, tps: 174.2 },
                                                    ]
                                                  : scenario === 'full-cycle'
                                                    ? [...refusalSteps, ...fallbackSteps, ...starvationSteps, ...compactSteps, ...hedgeSteps, ...toolJsonSteps, ...loopBreakSteps, ...streamContinueSteps, ...headroomLowSteps, ...schemaHealSteps, ...cascadeEscalateSteps, ...memoCoalesceSteps, ...mediaRepairSteps, ...sloTunerSteps, ...thinkingGuardSteps, ...toolMinifySteps, ...otlpExportSteps, ...egressDlpSteps, ...budgetGuardSteps, ...chaosBatterySteps, ...pluginPipelineSteps, ...realtimeVoiceSteps, ...localHybridSteps]
                                                    : refusalSteps;

    const applyStep = step => {
      const ts = new Date().toISOString();
      this._demoSeq += 1;
      const c = step.counters || {};
      this._demoTelemetry.refusalsDetected += c.refusalsDetected || 0;
      this._demoTelemetry.selfHealsAttempted += c.selfHealsAttempted || 0;
      this._demoTelemetry.selfHealsSucceeded += c.selfHealsSucceeded || 0;
      this._demoTelemetry.protocolFallbacks += c.protocolFallbacks || 0;
      this._demoTelemetry.reasoningStarvationsHealed += c.reasoningStarvationsHealed || 0;
      this._demoTelemetry.contextCompactions += c.contextCompactions || 0;
      this._demoTelemetry.modelNormalizations += c.modelNormalizations || 0;
      this._demoTelemetry.hedgesWon += c.hedgesWon || 0;
      this._demoTelemetry.hedgesCancelled += c.hedgesCancelled || 0;
      this._demoTelemetry.toolJsonRepaired += c.toolJsonRepaired || 0;
      this._demoTelemetry.loopsDetected += c.loopsDetected || 0;
      this._demoTelemetry.loopsBroken += c.loopsBroken || 0;
      this._demoTelemetry.streamContinuations += c.streamContinuations || 0;
      this._demoTelemetry.continuationOverlapTrimmedChars += c.continuationOverlapTrimmedChars || 0;
      this._demoTelemetry.headroomLowEvents += c.headroomLowEvents || 0;
      this._demoTelemetry.schemaValidationsFailed += c.schemaValidationsFailed || 0;
      this._demoTelemetry.schemaHealsLocal += c.schemaHealsLocal || 0;
      this._demoTelemetry.schemaHealsRetry += c.schemaHealsRetry || 0;
      this._demoTelemetry.escalationsTriggered += c.escalationsTriggered || 0;
      this._demoTelemetry.escalationsSucceeded += c.escalationsSucceeded || 0;
      this._demoTelemetry.memoHits += c.memoHits || 0;
      this._demoTelemetry.memoMisses += c.memoMisses || 0;
      this._demoTelemetry.coalescedRequests += c.coalescedRequests || 0;
      this._demoTelemetry.multimodalRepairs += c.multimodalRepairs || 0;
      this._demoTelemetry.otlpSpansQueued += c.otlpSpansQueued || 0;
      this._demoTelemetry.otlpSpansExported += c.otlpSpansExported || 0;
      this._demoTelemetry.otlpExportFailures += c.otlpExportFailures || 0;
      this._demoTelemetry.toolSchemasMinified += c.toolSchemasMinified || 0;
      this._demoTelemetry.toolSchemaBytesSaved += c.toolSchemaBytesSaved || 0;
      this._demoTelemetry.toolSchemaTokensSavedEst += c.toolSchemaTokensSavedEst || 0;
      this._demoTelemetry.thinkingRunawaysStopped += c.thinkingRunawaysStopped || 0;
      this._demoTelemetry.totalThinkingTokens += c.totalThinkingTokens || 0;
      this._demoTelemetry.egressSecretsDetected += c.egressSecretsDetected || 0;
      this._demoTelemetry.egressSecretsRedacted += c.egressSecretsRedacted || 0;
      this._demoTelemetry.egressRequestsBlocked += c.egressRequestsBlocked || 0;
      if (c.activeThinkingSessions !== undefined) {
        this._demoTelemetry.activeThinkingSessions = Math.max(0, Math.round(Number(c.activeThinkingSessions) || 0));
      }
      if (c.memoEntries) this._demoTelemetry.memoEntries = Math.max(this._demoTelemetry.memoEntries, c.memoEntries);
      if (c.memoBytes) this._demoTelemetry.memoBytes = Math.max(this._demoTelemetry.memoBytes, c.memoBytes);
      if (step.sloTuner && typeof step.sloTuner === 'object') {
        this._demoTelemetry.sloTuner = normalizeSloTunerMetrics(step.sloTuner);
      }
      if (step.budget && typeof step.budget === 'object') {
        this._demoTelemetry.budget = normalizeBudgetMetrics(step.budget, this.getSelfHealConfig().budgetGuard);
      }
      if (step.chaos && typeof step.chaos === 'object') {
        this._demoTelemetry.chaos = normalizeChaosMetrics(step.chaos, this.getSelfHealConfig().chaosEngine);
      }
      if (step.plugins && typeof step.plugins === 'object') {
        this._demoTelemetry.plugins = normalizePluginsMetrics(step.plugins);
      }
      if (step.realtime && typeof step.realtime === 'object') {
        this._demoTelemetry.realtime = normalizeRealtimeMetrics(step.realtime);
      }
      if (step.localEngines && typeof step.localEngines === 'object') {
        this._demoTelemetry.localEngines = normalizeLocalEnginesMetrics(step.localEngines, this.getSelfHealConfig().localHybrid);
      }
      if (Number.isFinite(step.escalationRate)) {
        this._demoTelemetry.escalationRate = round4(Math.min(1, Math.max(0, Number(step.escalationRate))));
      }
      if (step.routeHeadroom && step.routeHeadroom.routeId) {
        this._demoTelemetry.routeHeadroom[step.routeHeadroom.routeId] = normalizeHeadroom(step.routeHeadroom.headroom);
      }
      if (step.waterfall && typeof step.waterfall === 'object') {
        const wf = normalizeWaterfallEntry({ id: `demo-wf-${this._demoSeq}`, ts, ...step.waterfall });
        if (wf) {
          this._demoTelemetry.waterfall.push(wf);
          if (this._demoTelemetry.waterfall.length > MAX_WATERFALL_ENTRIES) this._demoTelemetry.waterfall.shift();
        }
      }
      if (step.routeOutcome && step.routeOutcome.routeId && ROUTE_OUTCOME_VALUES.has(step.routeOutcome.outcome)) {
        const rid = step.routeOutcome.routeId;
        if (!this._demoTelemetry.routeOutcomes[rid]) this._demoTelemetry.routeOutcomes[rid] = [];
        this._demoTelemetry.routeOutcomes[rid].push(step.routeOutcome.outcome);
        if (this._demoTelemetry.routeOutcomes[rid].length > MAX_ROUTE_OUTCOMES) this._demoTelemetry.routeOutcomes[rid].shift();
      }
      if (Number.isFinite(step.ttftMs)) {
        this._demoTelemetry.ttftSamples.push(step.ttftMs);
        if (this._demoTelemetry.ttftSamples.length > MAX_HISTORY_SAMPLES) this._demoTelemetry.ttftSamples.shift();
        this._demoTelemetry.avgTtftMs = round1(this._demoTelemetry.ttftSamples.reduce((a, b) => a + b, 0) / this._demoTelemetry.ttftSamples.length);
        this._demoTelemetry.p50TtftMs = computePercentile(this._demoTelemetry.ttftSamples, 50);
        this._demoTelemetry.p95TtftMs = computePercentile(this._demoTelemetry.ttftSamples, 95);
        this._demoTelemetry.p99TtftMs = computePercentile(this._demoTelemetry.ttftSamples, 99);
      }
      if (Number.isFinite(step.tps)) {
        this._demoTelemetry.currentTps = round1(step.tps);
        this._demoTelemetry.peakTps = Math.max(this._demoTelemetry.peakTps, this._demoTelemetry.currentTps);
      }
      this._demoTelemetry.throughputHistory.push({
        ts,
        tps: round1(step.tps || 0),
        ttftMs: step.ttftMs ?? null,
        activeStreams: 1,
        healEvents: step.type === 'telemetry:update' ? 0 : 1,
      });
      if (this._demoTelemetry.throughputHistory.length > MAX_HISTORY_SAMPLES) this._demoTelemetry.throughputHistory.shift();
      const { counters: _ignored, routeOutcome: _ignoredOutcome, routeHeadroom: _ignoredHeadroom, waterfall: _ignoredWaterfall, sloTuner: _ignoredSlo, budget: _ignoredBudget, chaos: _ignoredChaos, ...rest } = step;
      const event = this.scrubPayload({ seq: this._demoSeq, ts, demo: true, ...rest });
      this._demoTelemetry.events.push(event);
      if (this._demoTelemetry.events.length > MAX_RECENT_EVENTS) this._demoTelemetry.events.shift();
      this.emit(event);
      return event;
    };

    const intervalMs = input.instant === true || input.intervalMs === 0 ? 0 : clampInt(input.intervalMs, 0, 2000, 140);
    if (intervalMs === 0) {
      const injected = allSteps.map(applyStep);
      return { ok: true, scenario, injected, telemetry: this.telemetry([]) };
    }
    const firstEvent = applyStep(allSteps[0]);
    for (let i = 1; i < allSteps.length; i += 1) {
      const step = allSteps[i];
      const timer = setTimeout(() => {
        this._demoTimers.delete(timer);
        applyStep(step);
      }, intervalMs * i);
      if (typeof timer.unref === 'function') timer.unref();
      this._demoTimers.add(timer);
    }
    return { ok: true, scenario, scheduledCount: allSteps.length, intervalMs, firstEvent, telemetry: this.telemetry([]) };
  }
  async syncProvider(provider) {
    this.catalogTime = 0;
    const endpoint = `${this.bridge.url}/${provider.id}/v1`;
    const protocol = provider.wireApi || 'auto';
    return this.engine.api('provider/save', { id: provider.id, name: provider.name, key: this.bridge.token,
      chat: protocol === 'responses' ? '' : endpoint, responses: protocol === 'chat' ? '' : endpoint,
      baseAPI: protocol === 'responses' ? 'responses' : 'chat', models: provider.models, unlisted: provider.demo === true,
      ...(provider.demo ? { contexts: { 'visual-demo': 32768 } } : {}),
    });
  }
  async configure(input = {}) {
    if (this.busy) throw new Error('请等待当前请求结束后再更新中转');
    if (this.configuring) throw new Error('正在验证并保存中转，请稍候再试');
    this.configuring = true;
    let result;
    try { result = await this.configureProvider(input); }
    finally { this.configuring = false; }
    return { ...result, ...this.status() };
  }
  async configureProvider(input) {
    const id = input.id || 'coldcoffee';
    this.vault.file(id);
    if (id === 'local-demo') throw new Error('该标识用于本机演示');
    if (this.transactionFailureId && this.transactionFailureId !== id) throw new Error(RECOVERY_REQUIRED);
    const old = this.providers.find(p => p.id === id);
    const providedKey = input.key === undefined || input.key === null ? '' : String(input.key);
    const key = providedKey.trim() === ''
      ? sanitizeApiKey(this.vault.get(id))
      : sanitizeApiKey(providedKey);
    const base = baseUrl(String(input.baseUrl || 'https://coldcoffeeai.com/v1'));
    let decodedBase = base;
    try { decodedBase = decodeURIComponent(base); } catch {}
    if (base.includes(key) || decodedBase.includes(key)) throw new Error('API Key 请填写在密钥栏，API 地址只保留服务路径');
    const response = await this.fetchImpl(`${base}/models`, { headers: { authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(25000) });
    if (!response.ok) {
      let detail = '';
      const contentType = response.headers?.get?.('content-type') || '';
      try {
        const raw = typeof response.text === 'function' ? await response.text() : '';
        try { const parsed = JSON.parse(raw); detail = parsed?.error?.message || parsed?.message || ''; }
        catch { detail = raw.slice(0, 300); }
      } catch {}
      const safeDetail = this.vault.scrub(detail).split(key).join('[API Key 已隐藏]');
      const hint = diagnoseRelayHttpError({ status: response.status, detail: safeDetail, contentType, url: `${base}/models` });
      throw new Error(`中转验证未通过（HTTP ${response.status}）${hint ? `：${hint}` : '，请检查 Key、余额与 API 地址'}`);
    }
    let data; try { data = await response.json(); } catch { throw new Error('模型接口返回格式有误，请核对 API 地址'); }
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
    const models = [...new Set(list.map(m => typeof m === 'string' ? m : m?.id).filter(m => typeof m === 'string' && m.length > 0 && m.length < 300 && !/[\s\x00-\x1f]/.test(m)))];
    if (!models.length) throw new Error('接口尚未返回可用模型，请在中转站检查 Key 的模型权限');
    if (models.length > 5000) throw new Error('模型列表过大，请检查中转接口');
    const remember = input.remember === true;
    const provider = { id, name: id === 'coldcoffee' ? '冷咖啡中转' : String(input.name || '自定义中转').slice(0, 40), baseUrl: base, wireApi: ['chat', 'responses'].includes(input.wireApi) ? input.wireApi : 'auto', models, remembered: remember };
    // Start with the last committed provider list. A failed cold start must
    // not persist a new native provider before the transaction can roll back.
    await this.start(id);
    const oldKey = this.vault.get(id);
    const previousProviders = this.providers;
    let keyUpdated = false, engineAttempted = false;
    try {
      this.vault.put(id, key, remember); keyUpdated = true;
      this.providers = this.providers.filter(p => p.id !== id).concat(provider);
      engineAttempted = true; await this.syncProvider(provider); this.persist();
    }
    catch (error) {
      this.providers = previousProviders; this.catalog = null; this.catalogTime = 0;
      const rollbackErrors = [];
      if (keyUpdated) {
        try { if (oldKey) this.vault.put(id, oldKey, old?.remembered === true); else this.vault.remove(id); }
        catch (rollbackError) { rollbackErrors.push(rollbackError); }
      }
      if (engineAttempted) {
        try {
          if (old) await this.syncProvider(old);
          else await this.engine.api('provider/delete', { id });
        } catch (rollbackError) { rollbackErrors.push(rollbackError); }
      }
      if (rollbackErrors.length || this.transactionFailureId === id) {
        // Fail closed if local credentials and the native engine disagree.
        // Causes stay in the main process; the renderer receives fixed text.
        this.transactionFailureId = id;
        this.transactionWarning = RECOVERY_REQUIRED;
        const stopped = await Promise.allSettled([this.engine.stop(), this.bridge.stop()]);
        rollbackErrors.push(...stopped.filter(result => result.status === 'rejected').map(result => result.reason));
        throw new Error(this.transactionWarning, { cause: new AggregateError([error, ...rollbackErrors], 'Provider transaction rollback failed') });
      }
      throw new Error('中转更新未完成，已恢复原配置，请检查连接与本机存储后重试。', { cause: error });
    }
    if (this.transactionFailureId === id) { this.transactionWarning = ''; this.transactionFailureId = ''; }
    return { ok: true, models: models.map(m => `${id}/${m}`) };
  }
  async snapshot() {
    if (!this.engine.status().running) return { ...this.status(), routes: [], seq: 0, totals: totalsView(), catalog: null, availableModels: [], telemetry: this.telemetry([]) };
    const [trace, catalog] = await Promise.all([this.engine.api('gateway/trace'), this.readCatalog()]);
    const view = this.view();
    const routes = (trace.routes || []).slice(-100).map(view.route);
    return { ...this.status(), routes,
      totals: totalsView(trace.totals), seq: trace.seq || 0, live: trace.mine === true, now: trace.now,
      catalog, availableModels: catalog.availableModels, telemetry: this.telemetry(routes) };
  }
  view() { return projector({ scrub: s => this.vault.scrub(s), salt: this.traceSalt, secrets: [this.bridge.token, this.engine.webKey] }); }
  async readCatalog(force = false) {
    if (!force && this.catalog && Date.now() - this.catalogTime < 2000) return this.catalog;
    const raw = await this.engine.api('groups');
    this.catalog = this.view().catalog(raw); this.catalogTime = Date.now();
    return this.catalog;
  }
  async saveGroup(input = {}) {
    await this.start();
    const raw = await this.engine.api('groups');
    const id = String(input.id || '');
    if (!/^[a-z0-9][a-z0-9.-]{0,63}$/.test(id)) throw new Error('路由组标识请使用小写字母、数字、点或短横线');
    const old = (raw.groups || []).find(g => g.id === id);
    if (input.create === true && old) throw new Error('该路由组标识已存在，请换一个');
    if (input.create !== true && !old) throw new Error('路由组已变化，请刷新后重试');
    if (old && groupRevision(old) !== input.revision) throw new Error('路由组已被其他窗口更新，请刷新目录后重新编辑');
    const name = String(input.name || '').trim();
    if (!name || name.length > 80) throw new Error('请填写 1–80 字的路由组名称');
    const members = Array.isArray(input.members) ? [...new Set(input.members)] : [];
    const available = new Set([...(raw.models || []).map(m => m.id), ...(raw.groups || []).filter(g => g.id !== id).map(g => g.ref || `group/${g.id}`), ...(old?.members || [])]);
    if (!members.length || members.length > 100 || members.some(m => typeof m !== 'string' || !available.has(m))) throw new Error('请从当前目录选择 1–100 个有效成员');
    if (!['', 'order', 'rotate', 'usage', 'pace', 'weight', 'free', 'fast', 'cheap', 'drain', 'expiring', 'manual'].includes(input.routing)) throw new Error('路由策略有误');
    if (!['', 'session', 'turn', 'off', 'strict'].includes(input.affinity)) throw new Error('会话保持策略有误');
    // Merge in the main process, preserving rules, nested members, patterns,
    // key restrictions and advanced settings not edited by this basic sheet.
    await this.engine.api('groups/save', { ...(old || {}), id, name, members, routing: input.routing, affinity: input.affinity });
    this.catalogTime = 0; return this.readCatalog(true);
  }
  async text(input) {
    if (!Number.isSafeInteger(input.id) || input.id <= 0 || !['system', 'tools', 'skills', 'memory', 'files', 'results', 'chat'].includes(input.kind)) throw new Error('请先选择一条请求和上下文分类');
    const item = Number.isSafeInteger(input.item) && input.item >= 0 ? `&item=${input.item}` : '';
    const result = await this.engine.api(`context/text?id=${input.id}&kind=${input.kind}${item}`);
    // No raw credentials cross IPC, even if a customer pasted their own key in a prompt.
    return JSON.parse(this.vault.scrub(JSON.stringify(result)));
  }
  models() { return this.catalog?.availableModels || this.providers.filter(p => !p.demo && this.vault.has(p.id)).flatMap(p => p.models.map(model => ({ id: `${p.id}/${model}`, name: model, provider: p.name }))); }
  async send(input = {}) {
    if (this.busy) throw new Error('当前请求仍在返回，请稍候');
    if (this.configuring) throw new Error('中转正在更新，请等待保存完成后再发送');
    this.busy = true;
    const controller = new AbortController(); this.abort = controller;
    try { return await this.sendRequest(input, controller); }
    catch (error) {
      const message = controller.signal.aborted ? '请求已停止' : this.vault.scrub(error.message);
      this.emit({ type: 'error', message, demo: input.demo === true }); throw new Error(message);
    } finally { this.busy = false; this.abort = null; }
  }
  async sendRequest(input, controller) {
    const demo = input.demo === true;
    const model = demo ? 'local-demo/visual-demo' : String(input.model || '');
    if (!demo) { await this.start(); await this.readCatalog(true); }
    if (!demo && !this.models().some(m => m.id === model)) throw new Error('请选择已验证中转的模型');
    const text = String(input.text || '只回答：冷咖啡连接成功。').slice(0, 16000);
    await this.start();
    if (demo && !this.providers.some(p => p.demo)) {
      const provider = { id: 'local-demo', name: '本机演示模型', demo: true, models: ['visual-demo'], wireApi: 'chat' };
      this.providers.push(provider); await this.syncProvider(provider);
    }
    controller.signal.throwIfAborted();
    this.emit({ type: 'begin', demo, model });
    const messages = demo ? [
      { role: 'system', content: '你是冷咖啡连接演示助手。以下内容只用于本机可视化展示。\n\n# 工作说明\n展示请求经过网关的过程，准确说明本机演示与实际中转的区别。\n'.repeat(12) },
      { role: 'user', content: '<environment_context>本机演示，费用为零。</environment_context>\n请检查连接。' },
      { role: 'assistant', content: '先查看本机连接状态。', tool_calls: [{ id: 'demo-check', type: 'function', function: { name: 'connection_status', arguments: '{}' } }] },
      { role: 'tool', tool_call_id: 'demo-check', content: JSON.stringify({ gateway: 'ready', relay: '本机演示', billed: false, steps: ['选择软件', '连接中转', '验证请求'] }, null, 2).repeat(12) },
      { role: 'user', content: '请给出结果，告诉我如何开始使用冷咖啡。' },
    ] : [{ role: 'user', content: text }];
    let output = '', emitted = 0;
    const secretTail = Math.max(32, ...[...this.vault.memory.values()].map(key => key.length));
    const emitSafe = final => {
      const end = final ? output.length : Math.max(0, output.length - secretTail);
      if (end <= emitted) return;
      // Keep a secret-sized tail until the next chunk: a split API key must
      // never briefly become visible in the renderer during streaming.
      let safeEnd = end;
      for (const key of this.vault.memory.values()) {
        const at = output.lastIndexOf(key, safeEnd - 1);
        if (at >= emitted && at < safeEnd && at + key.length > safeEnd) safeEnd = at;
      }
      if (safeEnd > emitted) { this.emit({ type: 'chunk', text: this.vault.scrub(output.slice(emitted, safeEnd)), demo }); emitted = safeEnd; }
    };
    const response = await fetch(`${this.engine.url}/v1/chat/completions`, {
      method: 'POST', headers: { authorization: 'Bearer coldcoffee-local', 'content-type': 'application/json', 'user-agent': 'ColdCoffee-Workbench/3.2', 'x-session-id': 'coldcoffee-visual-preview' },
      body: JSON.stringify({ model, messages, stream: true, max_tokens: demo ? 512 : 256, ...(demo ? { tools: [{ type: 'function', function: { name: 'connection_status', description: '读取本机演示连接状态；此工具仅为展示上下文结构', parameters: { type: 'object', properties: {} } } }] } : {}) }),
      signal: controller.signal,
    });
    if (!response.ok) {
      let detail = '';
      const contentType = response.headers?.get?.('content-type') || '';
      try {
        const raw = typeof response.text === 'function' ? await response.text() : '';
        try { const parsed = JSON.parse(raw); detail = parsed?.error?.message || parsed?.message || ''; }
        catch { detail = raw.slice(0, 300); }
      } catch {}
      const safeDetail = this.vault.scrub(detail);
      const hint = diagnoseRelayHttpError({ status: response.status, detail: safeDetail, contentType, url: `${this.engine.url}/v1/chat/completions` });
      throw new Error(`模型请求未完成（HTTP ${response.status}）${hint ? `：${hint}` : '，请查看请求记录'}`);
    }
    let buffer = '';
    const decoder = new TextDecoder();
    const line = value => {
      if (!value.startsWith('data:')) return;
      const data = value.slice(5).trim(); if (!data || data === '[DONE]') return;
      let part; try { part = JSON.parse(data); } catch { return; }
      if (part.error) throw new Error('模型流返回错误，请检查请求记录');
      const chunk = part.choices?.[0]?.delta?.content || '';
      if (typeof chunk === 'string' && chunk) { output += chunk; emitSafe(false); }
    };
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split(/\r?\n/); buffer = lines.pop(); for (const value of lines) line(value);
      if (output.length > 512000) throw new Error('响应内容达到本次预览上限');
    }
    if (buffer) line(buffer);
    emitSafe(true); this.emit({ type: 'end', demo }); return { ok: true, demo, text: this.vault.scrub(output) };
  }
  async execute(action, input = {}) {
    try {
      if (action === 'status') return this.status();
      if (action === 'start') return await this.start();
      if (action === 'snapshot') return await this.snapshot();
      if (action === 'configure') return await this.configure(input);
      if (action === 'models') return this.models();
      if (action === 'groups') { await this.start(); return await this.readCatalog(true); }
      if (action === 'group-save') {
        if (this.groupBusy) throw new Error('另一个窗口正在更新路由组，请稍后重试');
        this.groupBusy = true;
        try { return await this.saveGroup(input); } finally { this.groupBusy = false; }
      }
      if (action === 'clients') return this.clients.list();
      if (action === 'plan') {
        await this.start();
        await this.readCatalog(true);
        const model = this.models().find(m => m.id === input.model);
        if (!model) throw new Error('请选择中转提供的有效模型或路由组');
        return await this.clients.plan(input.client, model.id, model.context);
      }
      if (action === 'connect') {
        const result = this.clients.deploy(String(input.id || ''));
        if (result?.client === 'codex') {
          const proc = await this.clients.detectRunningProcesses('codex');
          if (proc.running) return { ...result, activeProcesses: proc.processes, processWarning: proc.warning };
        }
        return result;
      }
      if (action === 'sync-client') return this.clients.syncApplied(input.client);
      if (action === 'restore') {
        const result = this.clients.restore(input.client);
        if (result?.client === 'codex') {
          const proc = await this.clients.detectRunningProcesses('codex');
          if (proc.running) return { ...result, activeProcesses: proc.processes, processWarning: proc.warning };
        }
        return result;
      }
      if (action === 'send' || action === 'demo') return await this.send({ ...input, demo: action === 'demo' });
      if (action === 'cancel') { this.abort?.abort(); return { ok: true }; }
      if (action === 'context') return await this.text(input);
      if (action === 'telemetry') return this.telemetry();
      if (action === 'self-heal-get') return { ok: true, selfHeal: this.getSelfHealConfig() };
      if (action === 'self-heal-set') return this.setSelfHealConfig(input);
      if (action === 'budget-get') return this.getBudget();
      if (action === 'budget-set') return this.setBudget(input);
      if (action === 'chaos-get') return this.getChaos();
      if (action === 'chaos-run') return await this.runChaos(input);
      if (action === 'plugins-get') return this.getPlugins();
      if (action === 'plugins-set') return this.setPlugin(input);
      if (action === 'local-engines-get') return this.getLocalEngines();
      if (action === 'local-engines-probe') return await this.probeLocalEngines(input);
      if (action === 'demo-self-heal') return this.triggerDemoSelfHeal(input);
      if (action === 'export-diagnostics') return this.exportDiagnostics();
      if (action === 'export-otlp') return this.exportOtlp(input);
      if (action === 'query-traces') return this.queryTraces(input);
      if (action === 'licenses') {
        const legal = path.join(path.dirname(this.engine.resources), 'legal');
        return { text: fs.readFileSync(path.join(legal, 'THIRD_PARTY_NOTICES.md'), 'utf8'), notices: fs.readFileSync(path.join(legal, 'OPEN_SOURCE_NOTICES.txt'), 'utf8') };
      }
      throw new Error('未知可视化操作');
    } catch (error) { throw new Error(this.vault.scrub(error.message), { cause: error }); }
  }
  async stop() { this.clearDemoTimers(); this.abort?.abort(); await this.engine.stop(); await this.bridge.stop(); }
}
module.exports = { VisualGateway, SELF_HEAL_MODES, DEFAULT_SELF_HEAL, DEFAULT_ESCALATION_POLICY, DEFAULT_ADAPTIVE_SLO_TUNER, DEFAULT_TOOL_SCHEMA_MINIFIER, DEFAULT_REASONING_GUARD, DEFAULT_OTLP_EXPORTER, DEFAULT_BUDGET_GUARD, DEFAULT_EGRESS_GUARD, DEFAULT_CHAOS_ENGINE, DEFAULT_BUILTIN_PLUGINS, DEFAULT_LOCAL_HYBRID, DEFAULT_LOCAL_ENGINES_LIST, BUDGET_EXCEED_ACTIONS, EGRESS_MODES, CHAOS_VECTORS, CHAOS_ACTIONS, PLUGIN_FAIL_POLICIES, PLUGIN_HOOK_NAMES, LOCAL_HYBRID_MODES, DEMO_SCENARIOS, TRACE_FILTER_GROUPS, normalizeSelfHealConfig, normalizeEscalationPolicy, normalizeAdaptiveSloTuner, normalizeSloTunerMetrics, normalizeToolSchemaMinifier, normalizeReasoningGuard, normalizeOtlpExporter, normalizeBudgetGuard, normalizeEgressGuard, normalizeBudgetMetrics, normalizeTransformDiff, normalizeChaosEngine, normalizeChaosMetrics, normalizePluginEntry, normalizePluginsMetrics, normalizeLocalHybrid, normalizeRealtimeMetrics, normalizeLocalEnginesMetrics, buildOtlpPayloadFromWaterfall, normalizeHeadroom, normalizeWaterfall, normalizeCircuits, normalizeCacheByProvider, filterTraces };

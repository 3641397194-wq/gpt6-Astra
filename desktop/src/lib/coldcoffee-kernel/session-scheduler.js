'use strict';

const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const {
  scrubText,
  scrubValue,
  CACHE_SAVINGS_WEIGHTS,
  resolveUsageProvider,
} = require('./wire-inspector');

const PHASES = Object.freeze({
  QUEUED: 'QUEUED',
  THINKING: 'THINKING',
  TOOL_EXEC: 'TOOL_EXEC',
  STREAMING: 'STREAMING',
  RETRY: 'RETRY',
  DONE: 'DONE',
  ERROR: 'ERROR',
});

const DEFAULT_MCP_SERVERS = Object.freeze([
  'Workbench MCP',
  'IDA Pro MCP',
  'REA Runtime',
  'Shell / File Patch',
]);

const TELEMETRY_EVENT_TYPES = Object.freeze({
  REFUSAL_DETECTED: 'refusal_detected',
  SELF_HEAL_STARTED: 'self_heal_started',
  SELF_HEAL_SUCCEEDED: 'self_heal_succeeded',
  SELF_HEAL_EXHAUSTED: 'self_heal_exhausted',
  PROTOCOL_FALLBACK: 'protocol_fallback',
  CONTEXT_COMPACTED: 'context_compacted',
  REASONING_STARVATION_HEALED: 'reasoning_starvation_healed',
  MODEL_NORMALIZED: 'model_normalized',
  HEDGE_WON: 'hedge_won',
  HEDGE_CANCELLED: 'hedge_cancelled',
  TOOL_JSON_REPAIRED: 'tool_json_repaired',
  LOOP_DETECTED: 'loop_detected',
  LOOP_BROKEN: 'loop_broken',
  STREAM_CONTINUED: 'stream_continued',
  HEADROOM_LOW: 'headroom_low',
  SCHEMA_VALIDATION_FAILED: 'schema_validation_failed',
  SCHEMA_HEALED: 'schema_healed',
  CASCADE_ESCALATED: 'cascade_escalated',
  CASCADE_BUDGET_WARN: 'cascade_budget_warn',
  CACHE_MEMO_HIT: 'cache_memo_hit',
  REQUEST_COALESCED: 'request_coalesced',
  MULTIMODAL_REPAIRED: 'multimodal_repaired',
  SLO_TUNER_ADJUSTED: 'slo_tuner_adjusted',
  TOOL_SCHEMA_MINIFIED: 'tool_schema_minified',
  THINKING_RUNAWAY_STOPPED: 'thinking_runaway_stopped',
  OTLP_BATCH_EXPORTED: 'otlp_batch_exported',
  BUDGET_WARNING: 'budget_warning',
  BUDGET_DOWNGRADED: 'budget_downgraded',
  BUDGET_EXCEEDED: 'budget_exceeded',
  EGRESS_SECRET_DETECTED: 'egress_secret_detected',
  CHAOS_FAULT_INJECTED: 'chaos_fault_injected',
  CHAOS_DRILL_COMPLETED: 'chaos_drill_completed',
  PLUGIN_SHORT_CIRCUIT: 'plugin_short_circuit',
  PLUGIN_ERROR: 'plugin_error',
  PLUGIN_TOGGLED: 'plugin_toggled',
  REALTIME_CONNECTED: 'realtime_connected',
  REALTIME_CLOSED: 'realtime_closed',
  REALTIME_CSWSH_BLOCKED: 'realtime_cswsh_blocked',
  LOCAL_ENGINES_PROBED: 'local_engines_probed',
  HYBRID_LOCAL_FALLBACK: 'hybrid_local_fallback',
});

const MEMO_MAX_ENTRY_BYTES = 128 * 1024;

function canonicalJsonForMemo(val, depth = 0) {
  if (depth > 32) return 'null';
  if (val === null || val === undefined) return 'null';
  if (typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) {
    return `[${val.map((item) => canonicalJsonForMemo(item, depth + 1)).join(',')}]`;
  }
  const keys = Object.keys(val).sort();
  const parts = [];
  for (const k of keys) {
    if (val[k] === undefined) continue;
    parts.push(`${JSON.stringify(k)}:${canonicalJsonForMemo(val[k], depth + 1)}`);
  }
  return `{${parts.join(',')}}`;
}

/**
 * Multi-Tenant Composite Exact-Memo Key:
 * sha256(sha256(authFingerprint || apiKey || authHeader || routeId) + protocol + endpoint + model + canonicalSortedJsonBody)
 * Strictly isolates tenants/API keys so zero cross-tenant cache leakage can occur.
 */
function computeTenantMemoKey({
  authFingerprint = '',
  apiKey = '',
  authHeader = '',
  routeId = '',
  protocol = '',
  endpoint = '',
  model = '',
  body = {},
} = {}) {
  const rawTenant = String(authFingerprint || apiKey || authHeader || routeId || 'default-tenant').trim();
  const tenantHash = crypto.createHash('sha256').update(rawTenant).digest('hex');
  const canonicalBody = typeof body === 'string' ? body : canonicalJsonForMemo(body);
  const composite = [
    tenantHash,
    String(protocol || '').trim().toLowerCase(),
    String(endpoint || '').trim(),
    String(model || '').trim().toLowerCase(),
    canonicalBody,
  ].join('\x1f');
  return crypto.createHash('sha256').update(composite).digest('hex');
}

class ResponseMemoCache {
  constructor(options = {}) {
    this.maxEntries = Math.max(8, Math.min(512, Math.floor(Number(options.maxEntries) || 128)));
    this.maxBytes = Math.max(MEMO_MAX_ENTRY_BYTES, Math.min(64 * 1024 * 1024, Math.floor(Number(options.maxBytes) || 8 * 1024 * 1024)));
    this.maxEntryBytes = Math.max(1024, Math.min(MEMO_MAX_ENTRY_BYTES, Math.floor(Number(options.maxEntryBytes) || MEMO_MAX_ENTRY_BYTES)));
    this.ttlMs = Math.max(1000, Math.min(3600000, Math.floor(Number(options.ttlMs) || 300000)));
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this._map = new Map();
    this._totalBytes = 0;
  }

  configure({ maxEntries, maxBytes, ttlMs } = {}) {
    if (maxEntries !== undefined && Number.isFinite(Number(maxEntries))) {
      this.maxEntries = Math.max(8, Math.min(512, Math.floor(Number(maxEntries))));
    }
    if (maxBytes !== undefined && Number.isFinite(Number(maxBytes))) {
      this.maxBytes = Math.max(MEMO_MAX_ENTRY_BYTES, Math.min(64 * 1024 * 1024, Math.floor(Number(maxBytes))));
    }
    if (ttlMs !== undefined && Number.isFinite(Number(ttlMs))) {
      this.ttlMs = Math.max(1000, Math.min(3600000, Math.floor(Number(ttlMs))));
    }
    this.pruneExpired();
    this._enforceBounds(0);
  }

  pruneExpired() {
    const nowMs = this.now();
    for (const [key, entry] of this._map.entries()) {
      if (nowMs >= entry.expiresAtMs) {
        this._totalBytes = Math.max(0, this._totalBytes - entry.bytes);
        this._map.delete(key);
      }
    }
  }

  _enforceBounds(incomingBytes = 0) {
    while (
      this._map.size > 0 &&
      (this._map.size > this.maxEntries || this._totalBytes + incomingBytes > this.maxBytes)
    ) {
      const oldestKey = this._map.keys().next().value;
      const oldest = this._map.get(oldestKey);
      this._map.delete(oldestKey);
      if (oldest) {
        this._totalBytes = Math.max(0, this._totalBytes - oldest.bytes);
      }
    }
  }

  get(key) {
    if (!key) return null;
    const entry = this._map.get(key);
    if (!entry) return null;
    const nowMs = this.now();
    if (nowMs >= entry.expiresAtMs) {
      this._map.delete(key);
      this._totalBytes = Math.max(0, this._totalBytes - entry.bytes);
      return null;
    }
    // Promote to MRU
    this._map.delete(key);
    this._map.set(key, entry);
    return entry;
  }

  set(key, entry) {
    if (!key || !entry || typeof entry !== 'object') return false;
    if (entry.statusCode !== 200) return false;
    const bytes = Math.max(0, Math.floor(Number(entry.bytes) || 0));
    if (bytes <= 0 || bytes > this.maxEntryBytes) return false;

    this.pruneExpired();
    const existing = this._map.get(key);
    if (existing) {
      this._totalBytes = Math.max(0, this._totalBytes - existing.bytes);
      this._map.delete(key);
    }

    while (
      this._map.size > 0 &&
      (this._map.size >= this.maxEntries || this._totalBytes + bytes > this.maxBytes)
    ) {
      const oldestKey = this._map.keys().next().value;
      const oldest = this._map.get(oldestKey);
      this._map.delete(oldestKey);
      if (oldest) {
        this._totalBytes = Math.max(0, this._totalBytes - oldest.bytes);
      }
    }

    const nowMs = this.now();
    const stored = {
      statusCode: 200,
      headers: entry.headers ? { ...entry.headers } : {},
      chunks: Array.isArray(entry.chunks) ? entry.chunks.map((c) => (Buffer.isBuffer(c) ? Buffer.from(c) : Buffer.from(String(c), 'utf8'))) : [],
      bytes,
      isEventStream: Boolean(entry.isEventStream),
      routeId: String(entry.routeId || ''),
      metrics: entry.metrics ? { ...entry.metrics } : null,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + this.ttlMs,
    };
    this._map.set(key, stored);
    this._totalBytes += bytes;
    return true;
  }

  delete(key) {
    const existing = this._map.get(key);
    if (!existing) return false;
    this._totalBytes = Math.max(0, this._totalBytes - existing.bytes);
    return this._map.delete(key);
  }

  clear() {
    this._map.clear();
    this._totalBytes = 0;
  }

  stats() {
    this.pruneExpired();
    return {
      entries: this._map.size,
      bytes: this._totalBytes,
    };
  }
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function computePercentile(samples, percentile) {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.ceil((percentile / 100) * sorted.length) - 1;
  const idx = Math.min(sorted.length - 1, Math.max(0, rank));
  return round1(sorted[idx]);
}

class SessionScheduler extends EventEmitter {
  constructor(options = {}) {
    super();
    this.maxEvents = Math.max(16, Number(options.maxEvents) || 200);
    this.maxSessions = Math.max(8, Number(options.maxSessions) || 64);
    this.maxThroughputSamples = Math.max(10, Number(options.maxThroughputSamples) || 60);
    this.maxTtftSamples = Math.max(32, Number(options.maxTtftSamples) || 256);
    this.maxWaterfall = Math.max(8, Math.min(64, Number(options.maxWaterfall) || 20));
    this.chunkEventMinIntervalMs = Math.max(0, Number(options.chunkEventMinIntervalMs ?? 40));
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();

    this._sessionSeq = 0;
    this._eventSeq = 0;
    this._sessions = new Map();
    this._sessionOrder = [];
    this._evictedActiveIds = new Set();
    this._events = [];
    this._ttftSamples = [];
    this._throughputHistory = [];
    this._waterfall = [];
    this._cascadeWindow = [];
    this.maxCascadeWindow = 50;
    this._pendingHealEvents = 0;
    this._lastThroughputSampleMs = 0;

    this._totals = {
      totalRequests: 0,
      completedSessions: 0,
      failedSessions: 0,
      totalFailovers: 0,
      refusalsDetected: 0,
      selfHealsAttempted: 0,
      selfHealsSucceeded: 0,
      selfHealsExhausted: 0,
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
      memoHits: 0,
      memoMisses: 0,
      coalescedRequests: 0,
      multimodalRepairs: 0,
      toolSchemasMinified: 0,
      toolSchemaBytesSaved: 0,
      toolSchemaTokensSavedEst: 0,
      thinkingRunawaysStopped: 0,
      totalThinkingTokens: 0,
      egressSecretsDetected: 0,
      egressSecretsRedacted: 0,
      egressRequestsBlocked: 0,
      totalInputTokens: 0,
      totalPromptTokens: 0,
      totalCachedTokens: 0,
      totalCacheWriteTokens: 0,
      estimatedTokensSaved: 0,
      totalReasoningTokens: 0,
      totalOutputTokens: 0,
      ttftSumMs: 0,
      ttftCount: 0,
      latencySumMs: 0,
      latencyCount: 0,
      peakTps: 0,
    };

    this._cacheByProvider = {
      openai: { requests: 0, promptTokens: 0, cachedTokens: 0, cacheWriteTokens: 0, estimatedTokensSaved: 0 },
      anthropic: { requests: 0, promptTokens: 0, cachedTokens: 0, cacheWriteTokens: 0, estimatedTokensSaved: 0 },
      gemini: { requests: 0, promptTokens: 0, cachedTokens: 0, cacheWriteTokens: 0, estimatedTokensSaved: 0 },
      deepseek: { requests: 0, promptTokens: 0, cachedTokens: 0, cacheWriteTokens: 0, estimatedTokensSaved: 0 },
    };

    this._memoStatsProvider = null;
    this._otlpStatsProvider = null;
    this._budgetStateProvider = null;
    this._chaosStateProvider = null;
    this._pluginStatsProvider = null;
    this._realtimeStateProvider = null;
    this._localEnginesStateProvider = null;
    this._onSpanFinished = null;
    this._onSpanUpdated = null;
    this._sloTuner = {
      enabled: false,
      minBufferMs: 250,
      maxBufferMs: 900,
      minHedgeMs: 800,
      maxHedgeMs: 5000,
      cleanStreakTarget: 10,
      baseBufferMs: 900,
      baseHedgeMs: 1200,
      baseRefillRate: 0.1,
      effectiveBufferMs: 900,
      effectiveHedgeMs: 1200,
      effectiveHedgeRefillRate: 0.1,
      cleanStreak: 0,
      globalGradient: 1.0,
    };
  }

  setMemoStatsProvider(fn) {
    this._memoStatsProvider = typeof fn === 'function' ? fn : null;
  }

  setOtlpStatsProvider(fn) {
    this._otlpStatsProvider = typeof fn === 'function' ? fn : null;
  }

  setBudgetStateProvider(fn) {
    this._budgetStateProvider = typeof fn === 'function' ? fn : null;
  }

  setChaosStateProvider(fn) {
    this._chaosStateProvider = typeof fn === 'function' ? fn : null;
  }

  setPluginStatsProvider(fn) {
    this._pluginStatsProvider = typeof fn === 'function' ? fn : null;
  }

  setRealtimeStateProvider(fn) {
    this._realtimeStateProvider = typeof fn === 'function' ? fn : null;
  }

  setLocalEnginesStateProvider(fn) {
    this._localEnginesStateProvider = typeof fn === 'function' ? fn : null;
  }

  getRealtimeState() {
    const fallback = {
      activeSessions: 0,
      totalSessions: 0,
      failedUpgrades: 0,
      cswshBlocked: 0,
      totalTurns: 0,
      avgVoiceTtfaMs: null,
      lastVoiceTtfaMs: null,
      resumedSessions: 0,
    };
    if (!this._realtimeStateProvider) return fallback;
    try {
      const st = this._realtimeStateProvider();
      if (!st || typeof st !== 'object') return fallback;
      return {
        activeSessions: Math.max(0, Math.floor(Number(st.activeSessions) || 0)),
        totalSessions: Math.max(0, Math.floor(Number(st.totalSessions) || 0)),
        failedUpgrades: Math.max(0, Math.floor(Number(st.failedUpgrades) || 0)),
        cswshBlocked: Math.max(0, Math.floor(Number(st.cswshBlocked) || 0)),
        totalTurns: Math.max(0, Math.floor(Number(st.totalTurns) || 0)),
        avgVoiceTtfaMs: st.avgVoiceTtfaMs !== null && st.avgVoiceTtfaMs !== undefined && Number.isFinite(Number(st.avgVoiceTtfaMs))
          ? round1(Number(st.avgVoiceTtfaMs))
          : null,
        lastVoiceTtfaMs: st.lastVoiceTtfaMs !== null && st.lastVoiceTtfaMs !== undefined && Number.isFinite(Number(st.lastVoiceTtfaMs))
          ? round1(Number(st.lastVoiceTtfaMs))
          : null,
        resumedSessions: Math.max(0, Math.floor(Number(st.resumedSessions) || 0)),
      };
    } catch {
      return fallback;
    }
  }

  getLocalEnginesState() {
    const fallback = {
      enabled: false,
      mode: 'cloud-first-local-fallback',
      lastProbeAt: null,
      onlineCount: 0,
      totalModels: 0,
      hybridFallbacks: 0,
      engines: [],
    };
    if (!this._localEnginesStateProvider) return fallback;
    try {
      const st = this._localEnginesStateProvider();
      if (!st || typeof st !== 'object') return fallback;
      return {
        enabled: Boolean(st.enabled),
        mode: String(st.mode || 'cloud-first-local-fallback'),
        lastProbeAt: st.lastProbeAt || null,
        onlineCount: Math.max(0, Math.floor(Number(st.onlineCount) || 0)),
        totalModels: Math.max(0, Math.floor(Number(st.totalModels) || 0)),
        hybridFallbacks: Math.max(0, Math.floor(Number(st.hybridFallbacks) || 0)),
        engines: Array.isArray(st.engines)
          ? st.engines.slice(0, 16).map((e) => ({
              id: scrubText(String(e?.id || '')).slice(0, 40),
              label: scrubText(String(e?.label || '')).slice(0, 48),
              port: Math.max(0, Math.floor(Number(e?.port) || 0)),
              status: e?.status === 'online' ? 'online' : 'offline',
              latencyMs: e?.latencyMs !== null && e?.latencyMs !== undefined && Number.isFinite(Number(e.latencyMs))
                ? Math.max(0, Math.round(Number(e.latencyMs)))
                : null,
              modelCount: Math.max(0, Math.floor(Number(e?.modelCount) || 0)),
              models: Array.isArray(e?.models) ? e.models.slice(0, 32).map((m) => scrubText(String(m)).slice(0, 96)) : [],
            }))
          : [],
      };
    } catch {
      return fallback;
    }
  }

  getPluginStats() {
    const fallback = {
      total: 0,
      active: 0,
      hookInvocations: 0,
      hookErrors: 0,
      shortCircuits: 0,
      list: [],
    };
    if (!this._pluginStatsProvider) return fallback;
    try {
      const st = this._pluginStatsProvider();
      if (!st || typeof st !== 'object') return fallback;
      return {
        total: Math.max(0, Math.floor(Number(st.total) || 0)),
        active: Math.max(0, Math.floor(Number(st.active) || 0)),
        hookInvocations: Math.max(0, Math.floor(Number(st.hookInvocations) || 0)),
        hookErrors: Math.max(0, Math.floor(Number(st.hookErrors) || 0)),
        shortCircuits: Math.max(0, Math.floor(Number(st.shortCircuits) || 0)),
        list: Array.isArray(st.list) ? st.list.slice(0, 64).map((p) => ({ ...p, hooks: Array.isArray(p.hooks) ? [...p.hooks] : [] })) : [],
      };
    } catch {
      return fallback;
    }
  }

  getChaosState() {
    const fallback = {
      enabled: false,
      armedVectors: [],
      remainingFaults: 0,
      ttlRemainingMs: 0,
      faultsInjected: 0,
      faultsHealed: 0,
      faultsFailed: 0,
      recoveryRatePct: 0,
      meanRecoveryMs: 0,
      grade: 'STANDBY',
      recentDrills: [],
    };
    if (!this._chaosStateProvider) return fallback;
    try {
      const st = this._chaosStateProvider();
      if (!st || typeof st !== 'object') return fallback;
      return {
        enabled: Boolean(st.enabled),
        armedVectors: Array.isArray(st.armedVectors) ? [...st.armedVectors] : [],
        remainingFaults: Math.max(0, Math.floor(Number(st.remainingFaults) || 0)),
        ttlRemainingMs: Math.max(0, Math.round(Number(st.ttlRemainingMs) || 0)),
        faultsInjected: Math.max(0, Math.floor(Number(st.faultsInjected) || 0)),
        faultsHealed: Math.max(0, Math.floor(Number(st.faultsHealed) || 0)),
        faultsFailed: Math.max(0, Math.floor(Number(st.faultsFailed) || 0)),
        recoveryRatePct: Math.max(0, Math.min(100, Number(st.recoveryRatePct) || 0)),
        meanRecoveryMs: Math.max(0, Number(st.meanRecoveryMs) || 0),
        grade: ['A+', 'A', 'B', 'C', 'STANDBY'].includes(st.grade) ? st.grade : 'STANDBY',
        recentDrills: Array.isArray(st.recentDrills) ? st.recentDrills.slice(-16).map((d) => ({ ...d })) : [],
      };
    } catch {
      return fallback;
    }
  }

  getBudgetState() {
    const fallback = {
      enabled: false,
      estimatedUsd: 0,
      maxUsd: 2.0,
      totalTokens: 0,
      maxTokens: 250000,
      ratio: 0,
      status: 'ok',
      warnings: 0,
      downgrades: 0,
      blocks: 0,
      estimated: true,
    };
    if (!this._budgetStateProvider) return fallback;
    try {
      const st = this._budgetStateProvider();
      if (!st || typeof st !== 'object') return fallback;
      return {
        enabled: Boolean(st.enabled),
        estimatedUsd: Math.max(0, Number(st.estimatedUsd) || 0),
        maxUsd: Math.max(0.0001, Number(st.maxUsd) || 2.0),
        totalTokens: Math.max(0, Math.round(Number(st.totalTokens) || 0)),
        maxTokens: Math.max(100, Math.round(Number(st.maxTokens) || 250000)),
        ratio: Math.max(0, Number(st.ratio) || 0),
        status: ['ok', 'warning', 'downgraded', 'blocked'].includes(st.status) ? st.status : 'ok',
        warnings: Math.max(0, Math.floor(Number(st.warnings) || 0)),
        downgrades: Math.max(0, Math.floor(Number(st.downgrades) || 0)),
        blocks: Math.max(0, Math.floor(Number(st.blocks) || 0)),
        estimated: true,
      };
    } catch {
      return fallback;
    }
  }

  setSpanFinishedListener(onFinished, onUpdated = null) {
    this._onSpanFinished = typeof onFinished === 'function' ? onFinished : null;
    this._onSpanUpdated = typeof onUpdated === 'function' ? onUpdated : null;
  }

  getOtlpStats() {
    if (!this._otlpStatsProvider) {
      return { otlpSpansQueued: 0, otlpSpansExported: 0, otlpExportFailures: 0 };
    }
    try {
      const st = this._otlpStatsProvider();
      return {
        otlpSpansQueued: Math.max(0, Math.floor(Number(st?.otlpSpansQueued) || 0)),
        otlpSpansExported: Math.max(0, Math.floor(Number(st?.otlpSpansExported) || 0)),
        otlpExportFailures: Math.max(0, Math.floor(Number(st?.otlpExportFailures) || 0)),
      };
    } catch {
      return { otlpSpansQueued: 0, otlpSpansExported: 0, otlpExportFailures: 0 };
    }
  }

  getMemoStats() {
    if (!this._memoStatsProvider) return { entries: 0, bytes: 0 };
    try {
      const st = this._memoStatsProvider();
      return {
        entries: Math.max(0, Math.floor(Number(st?.entries) || 0)),
        bytes: Math.max(0, Math.floor(Number(st?.bytes) || 0)),
      };
    } catch {
      return { entries: 0, bytes: 0 };
    }
  }

  getSloTunerState() {
    const s = this._sloTuner;
    return {
      enabled: Boolean(s.enabled),
      effectiveBufferMs: s.effectiveBufferMs,
      effectiveHedgeMs: s.effectiveHedgeMs,
      effectiveHedgeRefillRate: s.effectiveHedgeRefillRate,
      cleanStreak: s.cleanStreak,
      globalGradient: s.globalGradient,
    };
  }

  configureSloTuner(cfg = {}, { baseBufferMs = null, baseHedgeMs = null, baseRefillRate = null, globalGradient = null } = {}) {
    const s = this._sloTuner;
    if (baseBufferMs !== null && Number.isFinite(Number(baseBufferMs))) {
      s.baseBufferMs = Math.max(20, Math.round(Number(baseBufferMs)));
    }
    if (baseHedgeMs !== null && Number.isFinite(Number(baseHedgeMs))) {
      s.baseHedgeMs = Math.max(20, Math.round(Number(baseHedgeMs)));
    }
    if (baseRefillRate !== null && Number.isFinite(Number(baseRefillRate))) {
      s.baseRefillRate = round4(Math.max(0, Math.min(1, Number(baseRefillRate))));
    }
    if (globalGradient !== null && Number.isFinite(Number(globalGradient))) {
      s.globalGradient = round4(Math.max(0.5, Math.min(1.0, Number(globalGradient))));
    }
    if (cfg && typeof cfg === 'object') {
      s.enabled = Boolean(cfg.enabled);
      if (Number.isFinite(Number(cfg.minBufferMs))) s.minBufferMs = Math.max(20, Math.floor(Number(cfg.minBufferMs)));
      if (Number.isFinite(Number(cfg.maxBufferMs))) s.maxBufferMs = Math.max(s.minBufferMs, Math.floor(Number(cfg.maxBufferMs)));
      if (Number.isFinite(Number(cfg.minHedgeMs))) s.minHedgeMs = Math.max(20, Math.floor(Number(cfg.minHedgeMs)));
      if (Number.isFinite(Number(cfg.maxHedgeMs))) s.maxHedgeMs = Math.max(s.minHedgeMs, Math.floor(Number(cfg.maxHedgeMs)));
      if (Number.isFinite(Number(cfg.cleanStreakTarget))) s.cleanStreakTarget = Math.max(1, Math.floor(Number(cfg.cleanStreakTarget)));
    }
    if (!s.enabled) {
      s.effectiveBufferMs = s.baseBufferMs;
      s.effectiveHedgeMs = s.baseHedgeMs;
      s.effectiveHedgeRefillRate = s.baseRefillRate;
    } else {
      s.effectiveBufferMs = Math.max(s.minBufferMs, Math.min(s.maxBufferMs, s.cleanStreak >= s.cleanStreakTarget ? s.effectiveBufferMs : s.maxBufferMs));
      s.effectiveHedgeMs = Math.max(s.minHedgeMs, Math.min(s.maxHedgeMs, s.effectiveHedgeMs));
      s.effectiveHedgeRefillRate = s.globalGradient < 0.70 ? 0.02 : s.baseRefillRate;
    }
    return this.getSloTunerState();
  }

  reconcileSloTuner({ reason = 'clean_completion', globalGradient = null, forceRefusalSnapBack = false, countCleanTurn = true } = {}) {
    const s = this._sloTuner;
    if (globalGradient !== null && Number.isFinite(Number(globalGradient))) {
      s.globalGradient = round4(Math.max(0.5, Math.min(1.0, Number(globalGradient))));
    }

    if (forceRefusalSnapBack) {
      const prevBuffer = s.effectiveBufferMs;
      const prevStreak = s.cleanStreak;
      s.cleanStreak = 0;
      if (s.enabled) {
        s.effectiveBufferMs = s.maxBufferMs;
        if (prevBuffer !== s.maxBufferMs || prevStreak >= s.cleanStreakTarget) {
          this._pushEvent(TELEMETRY_EVENT_TYPES.SLO_TUNER_ADJUSTED, {
            reason: 'refusal_snap_back',
            previousBufferMs: prevBuffer,
            effectiveBufferMs: s.effectiveBufferMs,
            effectiveHedgeMs: s.effectiveHedgeMs,
            effectiveHedgeRefillRate: s.effectiveHedgeRefillRate,
            cleanStreak: s.cleanStreak,
            globalGradient: s.globalGradient,
          });
        }
      }
      return this.getSloTunerState();
    }

    if (countCleanTurn) {
      s.cleanStreak += 1;
    }
    if (!s.enabled) {
      return this.getSloTunerState();
    }

    const p50 = computePercentile(this._ttftSamples, 50);
    const p95 = computePercentile(this._ttftSamples, 95);
    const prevBuffer = s.effectiveBufferMs;
    const prevHedge = s.effectiveHedgeMs;
    const prevRefill = s.effectiveHedgeRefillRate;

    const nextBuffer = s.cleanStreak >= s.cleanStreakTarget && p50 !== null
      ? Math.round(Math.max(s.minBufferMs, Math.min(s.maxBufferMs, p50 * 0.45)))
      : s.maxBufferMs;
    const nextHedge = p95 !== null
      ? Math.round(Math.max(s.minHedgeMs, Math.min(s.maxHedgeMs, p95 * 1.25)))
      : s.effectiveHedgeMs;
    const nextRefill = s.globalGradient < 0.70 ? 0.02 : s.baseRefillRate;

    const bufferChanged = Math.abs(nextBuffer - prevBuffer) >= 10 || (prevBuffer === s.maxBufferMs && nextBuffer !== prevBuffer);
    const hedgeChanged = Math.abs(nextHedge - prevHedge) >= 25;
    const refillChanged = Math.abs(nextRefill - prevRefill) >= 0.005;

    if (bufferChanged) s.effectiveBufferMs = nextBuffer;
    if (hedgeChanged) s.effectiveHedgeMs = nextHedge;
    s.effectiveHedgeRefillRate = nextRefill;

    if (bufferChanged || hedgeChanged || refillChanged) {
      const reasons = [];
      if (bufferChanged && nextBuffer < prevBuffer) reasons.push('clean_streak_tighten');
      if (refillChanged && nextRefill < prevRefill) reasons.push('congestion_throttle');
      else if (refillChanged && nextRefill > prevRefill) reasons.push('congestion_recovered');
      if (reasons.length === 0) reasons.push(reason);
      for (const adjReason of reasons) {
        this._pushEvent(TELEMETRY_EVENT_TYPES.SLO_TUNER_ADJUSTED, {
          reason: scrubText(adjReason).slice(0, 48),
          previousBufferMs: prevBuffer,
          effectiveBufferMs: s.effectiveBufferMs,
          effectiveHedgeMs: s.effectiveHedgeMs,
          effectiveHedgeRefillRate: s.effectiveHedgeRefillRate,
          cleanStreak: s.cleanStreak,
          globalGradient: s.globalGradient,
          p50TtftMs: p50,
          p95TtftMs: p95,
        });
      }
    }

    return this.getSloTunerState();
  }

  _accumulateCacheEconomics({ usage = null, protocol = '', model = '' } = {}) {
    if (!usage || typeof usage !== 'object') return;
    const promptTok = Math.max(0, Number(usage.promptTokens ?? usage.inputTokens ?? 0) || 0);
    const cachedTok = Math.min(promptTok, Math.max(0, Number(usage.cachedTokens ?? 0) || 0));
    const cacheWriteTok = Math.max(0, Number(usage.cacheWriteTokens ?? 0) || 0);
    const rawProvider = usage.provider || resolveUsageProvider({ protocol, model });
    const provider = Object.prototype.hasOwnProperty.call(this._cacheByProvider, rawProvider) ? rawProvider : 'openai';
    const weight = CACHE_SAVINGS_WEIGHTS[provider] ?? 0.5;
    const savedTok = Math.round(cachedTok * weight);

    this._totals.totalInputTokens += promptTok;
    this._totals.totalPromptTokens += promptTok;
    this._totals.totalCachedTokens += cachedTok;
    this._totals.totalCacheWriteTokens += cacheWriteTok;
    this._totals.estimatedTokensSaved += savedTok;

    const bucket = this._cacheByProvider[provider];
    bucket.requests += 1;
    bucket.promptTokens += promptTok;
    bucket.cachedTokens += cachedTok;
    bucket.cacheWriteTokens += cacheWriteTok;
    bucket.estimatedTokensSaved += savedTok;
  }

  _projectCacheByProvider() {
    const out = {};
    for (const [provider, b] of Object.entries(this._cacheByProvider)) {
      const hitRate = b.promptTokens > 0 ? Math.min(1, round4(b.cachedTokens / b.promptTokens)) : 0;
      const hitPct = b.promptTokens > 0 ? Math.min(100, round1((b.cachedTokens / b.promptTokens) * 100)) : 0;
      out[provider] = {
        requests: b.requests,
        promptTokens: b.promptTokens,
        cachedTokens: b.cachedTokens,
        cacheWriteTokens: b.cacheWriteTokens,
        estimatedTokensSaved: b.estimatedTokensSaved,
        hitRate,
        hitPct,
      };
    }
    return out;
  }

  _evictIfNeeded() {
    while (this._sessionOrder.length > this.maxSessions) {
      // Prefer evicting the oldest completed session so active concurrent sessions stay tracked
      let victimIdx = this._sessionOrder.findIndex((id) => this._sessions.get(id)?.done === true);
      if (victimIdx === -1) victimIdx = 0;
      const [victimId] = this._sessionOrder.splice(victimIdx, 1);
      const victim = this._sessions.get(victimId);
      if (victim && !victim.done) {
        this._evictedActiveIds.add(victimId);
      }
      this._sessions.delete(victimId);
    }
  }

  _pushEvent(type, payload = {}) {
    this._eventSeq += 1;
    const entry = scrubValue({
      seq: this._eventSeq,
      type: String(type || 'kernel:event'),
      ts: new Date(this.now()).toISOString(),
      ...payload,
    });
    this._events.push(entry);
    if (this._events.length > this.maxEvents) {
      this._events.shift();
    }
    this.emit('event', entry);
    return entry;
  }

  _projectSession(session) {
    return {
      sessionId: session.sessionId,
      seq: session.seq,
      client: session.client,
      protocol: session.protocol,
      endpoint: session.endpoint,
      model: session.model,
      actualModel: session.actualModel || session.model,
      routeId: session.routeId,
      routeName: session.routeName,
      reasoningEffort: session.reasoningEffort,
      phase: session.phase,
      activeSkills: session.activeSkills.map((sk) => ({ ...sk })),
      activeTools: [...session.activeTools],
      mcpTools: session.mcpTools.map((m) => ({ ...m })),
      fileOps: session.fileOps.map((op) => ({ ...op })),
      usage: { ...session.usage },
      contextXray: { ...session.contextXray },
      tps: session.tps,
      ttftMs: session.ttftMs,
      latencyMs: session.latencyMs,
      bytes: session.bytes,
      statusCode: session.statusCode,
      retries: session.retries,
      refusalsDetected: session.refusalsDetected,
      selfHealed: session.selfHealed,
      selfHealStrategy: session.selfHealStrategy,
      protocolFallbacks: session.protocolFallbacks,
      toolJsonRepaired: session.toolJsonRepaired,
      loopBroken: session.loopBroken,
      streamContinuations: session.streamContinuations,
      schemaHealed: session.schemaHealed,
      escalated: session.escalated,
      memoHit: session.memoHit,
      coalesced: session.coalesced,
      mediaRepaired: session.mediaRepaired,
      traceId: session.traceId,
      spanId: session.spanId,
      thinkingMs: session.thinkingMs,
      thinkingTokensEst: session.thinkingTokensEst,
      thinkingActive: session.thinkingActive,
      thinkingRunaway: session.thinkingRunaway,
      toolsMinified: session.toolsMinified,
      dlpRedacted: session.dlpRedacted,
      budgetAction: session.budgetAction,
      chaosDrill: session.chaosDrill,
      pluginShortCircuit: session.pluginShortCircuit,
      realtimeSession: session.realtimeSession,
      localFallback: session.localFallback,
      transformDiff: session.transformDiff ? scrubValue(session.transformDiff) : null,
      attempts: session.attempts.map((a) => ({ ...a })),
      progressPct: session.progressPct,
      error: session.error,
      startedAt: session.startedAtIso,
      updatedAt: session.updatedAtIso,
      completedAt: session.completedAtIso,
      done: session.done,
    };
  }

  createSession({
    client = 'AI Client',
    protocol = 'openai-responses',
    endpoint = '/v1/responses',
    model = '',
    reasoningEffort = 'MEDIUM',
    activeSkills = [],
    declaredTools = [],
    contextEstimate = null,
    traceId = '',
    spanId = '',
    parentSpanId = '',
  } = {}) {
    this._sessionSeq += 1;
    this._totals.totalRequests += 1;
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const sessionId = `sess-${this._sessionSeq}-${crypto.randomBytes(3).toString('hex')}`;
    const est = contextEstimate || { systemTok: 0, skillTok: 0, workspaceTok: 0, estimatedInputTok: 0 };

    const session = {
      sessionId,
      seq: this._sessionSeq,
      client: scrubText(client).slice(0, 48) || 'AI Client',
      protocol: scrubText(protocol).slice(0, 32),
      endpoint: scrubText(endpoint).slice(0, 64),
      model: scrubText(model).slice(0, 96),
      actualModel: scrubText(model).slice(0, 96),
      routeId: '',
      routeName: '',
      reasoningEffort: scrubText(reasoningEffort).slice(0, 16) || 'MEDIUM',
      phase: PHASES.QUEUED,
      activeSkills: Array.isArray(activeSkills) ? activeSkills.slice(0, 8).map((s) => ({ ...s })) : [],
      activeTools: [],
      declaredTools: Array.isArray(declaredTools) ? declaredTools.slice(0, 32) : [],
      mcpTools: [],
      fileOps: [],
      usage: {
        inputTokens: est.estimatedInputTok || 0,
        promptTokens: est.estimatedInputTok || 0,
        cachedTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        outputTokens: 0,
        totalTokens: est.estimatedInputTok || 0,
        provider: resolveUsageProvider({ protocol, model }),
      },
      contextXray: {
        systemTok: est.systemTok || 0,
        skillTok: est.skillTok || 0,
        workspaceTok: est.workspaceTok || 0,
        inputTok: est.estimatedInputTok || 0,
        cachedTok: 0,
        reasoningTok: 0,
        outputTok: 0,
        cacheHitPct: null,
        savedPct: est.systemTok > 0 && est.systemTok < 9000 ? 85 : 0,
      },
      tps: 0,
      ttftMs: null,
      latencyMs: 0,
      bytes: 0,
      statusCode: 0,
      retries: 0,
      refusalsDetected: 0,
      selfHealed: false,
      selfHealStrategy: '',
      protocolFallbacks: 0,
      toolJsonRepaired: 0,
      loopBroken: false,
      streamContinuations: 0,
      hedgedWon: false,
      schemaHealed: false,
      escalated: false,
      memoHit: false,
      coalesced: false,
      mediaRepaired: false,
      traceId: scrubText(traceId).slice(0, 64),
      spanId: scrubText(spanId).slice(0, 32),
      parentSpanId: scrubText(parentSpanId).slice(0, 32),
      finishReason: '',
      thinkingMs: 0,
      thinkingTokensEst: 0,
      thinkingActive: false,
      thinkingRunaway: false,
      toolsMinified: false,
      dlpRedacted: false,
      budgetAction: null,
      chaosDrill: false,
      pluginShortCircuit: false,
      realtimeSession: false,
      localFallback: false,
      transformDiff: null,
      _countedThinkingTokens: 0,
      _cascadeRecorded: false,
      _phases: {
        queueMs: 0,
        normalizeMs: 0,
        ttftMs: 0,
        streamMs: 0,
        healMs: 0,
        toolRepairMs: 0,
        continueMs: 0,
      },
      _firstAttemptAtMs: null,
      _healEpisodeStarted: false,
      _healEpisodeSettled: false,
      attempts: [],
      progressPct: 6,
      error: null,
      startedAtMs: nowMs,
      startedAtIso: nowIso,
      updatedAtMs: nowMs,
      updatedAtIso: nowIso,
      completedAtMs: null,
      completedAtIso: null,
      lastChunkEventAtMs: 0,
      done: false,
    };

    this._sessions.set(sessionId, session);
    this._sessionOrder.push(sessionId);
    this._evictIfNeeded();

    const projected = this._projectSession(session);
    this._pushEvent('session:start', {
      sessionId,
      phase: session.phase,
      client: session.client,
      model: session.model,
      protocol: session.protocol,
      routeId: '',
      session: projected,
    });
    return projected;
  }

  getSession(sessionId) {
    const session = this._sessions.get(sessionId);
    return session ? this._projectSession(session) : null;
  }

  beginAttempt(sessionId, route, { isRetry = false } = {}) {
    const session = this._sessions.get(sessionId);
    if (!session) return null;
    const nowMs = this.now();
    if (session._firstAttemptAtMs === null) {
      session._firstAttemptAtMs = nowMs;
      session._phases.queueMs = Math.max(0, Math.round(nowMs - session.startedAtMs - (session._phases.normalizeMs || 0)));
    }
    session.routeId = scrubText(route?.id || '').slice(0, 64);
    session.routeName = scrubText(route?.name || route?.id || '').slice(0, 64);
    session.updatedAtMs = nowMs;
    session.updatedAtIso = new Date(nowMs).toISOString();

    if (isRetry) {
      session.retries += 1;
      session.phase = PHASES.RETRY;
      session.progressPct = Math.max(session.progressPct, 20);
      this._pushEvent('session:retry', {
        sessionId,
        phase: session.phase,
        client: session.client,
        model: session.actualModel || session.model,
        routeId: session.routeId,
        retries: session.retries,
        session: this._projectSession(session),
      });
    } else {
      session.phase = PHASES.THINKING;
      session.progressPct = Math.max(session.progressPct, 16);
      this._pushEvent('session:phase', {
        sessionId,
        phase: session.phase,
        client: session.client,
        model: session.actualModel || session.model,
        routeId: session.routeId,
        session: this._projectSession(session),
      });
    }
    return this._projectSession(session);
  }

  recordAttemptFailure(sessionId, { routeId = '', status = 0, latencyMs = 0, reason = '', willRetry = false } = {}) {
    const session = this._sessions.get(sessionId);
    if (!session) return null;
    const nowMs = this.now();
    const attempt = {
      routeId: scrubText(routeId).slice(0, 64),
      status: Number(status) || 0,
      latencyMs: Math.max(0, Math.round(Number(latencyMs) || 0)),
      error: scrubText(reason).slice(0, 160),
      retried: Boolean(willRetry),
    };
    if (session.attempts.length < 16) {
      session.attempts.push(attempt);
    }
    session.updatedAtMs = nowMs;
    session.updatedAtIso = new Date(nowMs).toISOString();
    if (willRetry) {
      this._totals.totalFailovers += 1;
      session.phase = PHASES.RETRY;
      this._pushEvent('session:failover', {
        sessionId,
        phase: PHASES.RETRY,
        client: session.client,
        model: session.actualModel || session.model,
        routeId: attempt.routeId,
        status: attempt.status,
        reason: attempt.error,
        session: this._projectSession(session),
      });
    }
    return this._projectSession(session);
  }

  _applyTapMetrics(session, metrics) {
    if (!metrics) return;
    const nowMs = this.now();
    if (metrics.actualModel) session.actualModel = scrubText(metrics.actualModel).slice(0, 96);
    if (metrics.ttftMs !== null && metrics.ttftMs !== undefined) {
      session.ttftMs = Math.max(0, Math.round(Number(metrics.ttftMs)));
    }
    if (Number.isFinite(Number(metrics.tps)) && Number(metrics.tps) >= 0) {
      session.tps = round1(Number(metrics.tps));
      if (session.tps > this._totals.peakTps) {
        this._totals.peakTps = session.tps;
      }
    }
    if (Number.isFinite(Number(metrics.bytes))) {
      session.bytes = Math.max(session.bytes, Number(metrics.bytes));
    }
    session.latencyMs = Math.max(0, Math.round(nowMs - session.startedAtMs));
    if (metrics.usage) {
      session.usage = { ...session.usage, ...metrics.usage };
    }
    if (metrics.contextXray) {
      session.contextXray = { ...session.contextXray, ...metrics.contextXray };
    }
    if (Array.isArray(metrics.activeSkills) && metrics.activeSkills.length > 0) {
      session.activeSkills = metrics.activeSkills.slice(0, 8).map((sk) => ({
        ...sk,
        latencyMs: session.latencyMs,
      }));
    }
    if (Array.isArray(metrics.tools)) {
      session.activeTools = metrics.tools.slice(0, 16);
    }
    if (Array.isArray(metrics.mcpTools)) {
      session.mcpTools = metrics.mcpTools.slice(0, 12).map((m) => ({ ...m }));
    }
    if (Array.isArray(metrics.fileOps)) {
      session.fileOps = metrics.fileOps.slice(-16).map((op) => ({ ...op }));
    }
    if (metrics.phase && !session.done) {
      session.phase = metrics.phase;
    }
    if (metrics.finishReason) {
      session.finishReason = scrubText(metrics.finishReason).slice(0, 40);
    }
    if (metrics.thinking && typeof metrics.thinking === 'object') {
      const tMs = Math.max(0, Math.round(Number(metrics.thinking.durationMs) || 0));
      const tTok = Math.max(0, Math.round(Number(metrics.thinking.tokensEst) || 0));
      if (tMs > session.thinkingMs) session.thinkingMs = tMs;
      if (tTok > session.thinkingTokensEst) session.thinkingTokensEst = tTok;
      session.thinkingActive = Boolean(metrics.thinking.active && !session.done);
    }
    if (!session.done) {
      if (session.phase === PHASES.THINKING) session.progressPct = Math.max(session.progressPct, 30);
      else if (session.phase === PHASES.TOOL_EXEC) session.progressPct = Math.max(session.progressPct, 58);
      else if (session.phase === PHASES.STREAMING) session.progressPct = Math.min(94, Math.max(session.progressPct, 74));
    }
    session.updatedAtMs = nowMs;
    session.updatedAtIso = new Date(nowMs).toISOString();
  }

  updateFromTap(sessionId, tapEventType, payload = {}) {
    const session = this._sessions.get(sessionId);
    if (!session || session.done) return null;
    const prevPhase = session.phase;
    const prevFirstToken = session.ttftMs === null;
    this._applyTapMetrics(session, payload.metrics);

    const nowMs = this.now();
    if (tapEventType === 'tool') {
      this._pushEvent('session:tool', {
        sessionId,
        phase: session.phase,
        client: session.client,
        model: session.actualModel || session.model,
        routeId: session.routeId,
        tool: payload.tool,
        server: payload.server,
        session: this._projectSession(session),
      });
    } else if (tapEventType === 'file_op') {
      this._pushEvent('session:file_op', {
        sessionId,
        phase: session.phase,
        client: session.client,
        model: session.actualModel || session.model,
        routeId: session.routeId,
        fileOp: payload.fileOp,
        tool: payload.tool,
        server: payload.server,
        session: this._projectSession(session),
      });
    } else if (tapEventType === 'chunk' || tapEventType === 'phase' || tapEventType === 'usage') {
      const phaseChanged = session.phase !== prevPhase;
      const firstTokenArrived = prevFirstToken && session.ttftMs !== null;
      const due = nowMs - session.lastChunkEventAtMs >= this.chunkEventMinIntervalMs;
      if (phaseChanged || firstTokenArrived || due || tapEventType === 'usage') {
        session.lastChunkEventAtMs = nowMs;
        this._recordThroughputSample({ ttftMs: session.ttftMs });
        this._pushEvent(phaseChanged ? 'session:phase' : 'session:chunk', {
          sessionId,
          phase: session.phase,
          client: session.client,
          model: session.actualModel || session.model,
          routeId: session.routeId,
          tps: session.tps,
          ttftMs: session.ttftMs,
          bytes: session.bytes,
          session: this._projectSession(session),
        });
      }
    }
    return this._projectSession(session);
  }

  _recordThroughputSample({ ttftMs = null, force = false } = {}) {
    const nowMs = this.now();
    if (!force && this._throughputHistory.length > 0 && nowMs - this._lastThroughputSampleMs < 100 && this._pendingHealEvents === 0) {
      return;
    }
    let activeStreams = 0;
    let activeTps = 0;
    let latestTps = 0;
    let latestTtft = ttftMs;

    for (const sess of this._sessions.values()) {
      if (!sess.done) {
        activeStreams += 1;
        activeTps += Number(sess.tps) || 0;
      }
      if (sess.tps > 0) latestTps = sess.tps;
      if (latestTtft === null && sess.ttftMs !== null) latestTtft = sess.ttftMs;
    }

    const tps = round1(activeStreams > 0 ? activeTps : latestTps);
    const sampleTtft = latestTtft !== null && Number.isFinite(Number(latestTtft))
      ? round1(Number(latestTtft))
      : (this._totals.ttftCount > 0 ? round1(this._totals.ttftSumMs / this._totals.ttftCount) : null);
    const healEvents = this._pendingHealEvents;
    this._pendingHealEvents = 0;
    this._lastThroughputSampleMs = nowMs;

    this._throughputHistory.push({
      ts: new Date(nowMs).toISOString(),
      tps,
      ttftMs: sampleTtft,
      activeStreams,
      healEvents,
    });
    while (this._throughputHistory.length > this.maxThroughputSamples) {
      this._throughputHistory.shift();
    }
  }

  recordRefusalDetected(sessionId, {
    routeId = '',
    protocol = '',
    anomalyType = 'hard_refusal',
    confidence = 0,
    matchedRule = null,
    snippet = '',
    reason = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.refusalsDetected += 1;
    this._pendingHealEvents += 1;
    if (session) {
      session.refusalsDetected += 1;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    const ev = this._pushEvent(TELEMETRY_EVENT_TYPES.REFUSAL_DETECTED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      anomalyType: scrubText(anomalyType).slice(0, 32),
      confidence: Number.isFinite(Number(confidence)) ? round4(Number(confidence)) : 0,
      matchedRule: matchedRule ? scrubText(matchedRule).slice(0, 64) : null,
      snippet: scrubText(snippet).slice(0, 140),
      reason: scrubText(reason).slice(0, 200),
    });
    // Immediate Gradient2 Adaptive SLO snap-back to maxBufferMs on any refusal
    this.reconcileSloTuner({ forceRefusalSnapBack: true });
    return ev;
  }

  recordSelfHealStarted(sessionId, {
    routeId = '',
    protocol = '',
    trigger = 'hard_refusal',
    strategy = 'engineering_reframe',
    attempt = 1,
    maxAttempts = 3,
    reason = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    const isNewEpisode = session ? !session._healEpisodeStarted : Number(attempt) <= 1;
    if (isNewEpisode) {
      this._totals.selfHealsAttempted += 1;
      if (session) {
        session._healEpisodeStarted = true;
        session._healEpisodeSettled = false;
        if (!session._healStartedAtMs) session._healStartedAtMs = this.now();
      }
    }
    this._pendingHealEvents += 1;
    if (session && !session.done) {
      session.phase = PHASES.RETRY;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.SELF_HEAL_STARTED, {
      sessionId: sessionId || '',
      phase: PHASES.RETRY,
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      trigger: scrubText(trigger).slice(0, 32),
      strategy: scrubText(strategy).slice(0, 40),
      attempt: Math.max(1, Number(attempt) || 1),
      maxAttempts: Math.max(1, Number(maxAttempts) || 3),
      reason: scrubText(reason).slice(0, 200),
    });
  }

  recordSelfHealSucceeded(sessionId, {
    routeId = '',
    protocol = '',
    trigger = 'hard_refusal',
    strategy = 'engineering_reframe',
    attempts = 1,
    latencyMs = 0,
  } = {}) {
    const session = this._sessions.get(sessionId);
    if (!session || !session._healEpisodeSettled) {
      if (session && !session._healEpisodeStarted) {
        session._healEpisodeStarted = true;
        this._totals.selfHealsAttempted += 1;
      }
      this._totals.selfHealsSucceeded += 1;
      if (session) {
        session._healEpisodeSettled = true;
        session.selfHealed = true;
        session.selfHealStrategy = scrubText(strategy).slice(0, 40);
        const computedHealMs = session._healStartedAtMs
          ? Math.max(1, Math.round(this.now() - session._healStartedAtMs))
          : Math.max(0, Math.round(Number(latencyMs) || 0));
        if (session._phases) {
          session._phases.healMs = Math.max(session._phases.healMs || 0, computedHealMs);
        }
      }
    }
    // Sync already-pushed waterfall entry when recordSelfHealSucceeded runs after completeSession
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      const wf = this._waterfall[i];
      if (wf.id === sessionId) {
        wf.flags.healed = true;
        const hMs = Math.min(wf.totalMs, Math.max(0, Math.round(session?._phases?.healMs || latencyMs || 0)));
        wf.phases.healMs = hMs;
        wf.phases.streamMs = Math.max(
          0,
          wf.totalMs - wf.phases.queueMs - wf.phases.normalizeMs - wf.phases.ttftMs - wf.phases.healMs - wf.phases.toolRepairMs - wf.phases.continueMs
        );
        break;
      }
    }
    if (session && this._onSpanUpdated) {
      try { this._onSpanUpdated(session); } catch { /* ignore */ }
    }
    this._pendingHealEvents += 1;
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.SELF_HEAL_SUCCEEDED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      trigger: scrubText(trigger).slice(0, 32),
      strategy: scrubText(strategy).slice(0, 40),
      attempts: Math.max(1, Number(attempts) || 1),
      latencyMs: Math.max(0, Math.round(Number(latencyMs) || 0)),
    });
  }

  recordSelfHealExhausted(sessionId, {
    routeId = '',
    protocol = '',
    trigger = 'hard_refusal',
    attempts = 1,
    reason = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    if (!session || !session._healEpisodeSettled) {
      if (session && !session._healEpisodeStarted) {
        session._healEpisodeStarted = true;
        this._totals.selfHealsAttempted += 1;
      }
      this._totals.selfHealsExhausted += 1;
      if (session) {
        session._healEpisodeSettled = true;
      }
    }
    this._pendingHealEvents += 1;
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.SELF_HEAL_EXHAUSTED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      trigger: scrubText(trigger).slice(0, 32),
      attempts: Math.max(1, Number(attempts) || 1),
      reason: scrubText(reason).slice(0, 200),
    });
  }

  recordProtocolFallback(sessionId, {
    routeId = '',
    fromProtocol = '',
    toProtocol = '',
    fromEndpoint = '',
    toEndpoint = '',
    attempt = 1,
    reason = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.protocolFallbacks += 1;
    this._pendingHealEvents += 1;
    if (session) {
      session.protocolFallbacks += 1;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.PROTOCOL_FALLBACK, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      fromProtocol: scrubText(fromProtocol).slice(0, 32),
      toProtocol: scrubText(toProtocol).slice(0, 32),
      fromEndpoint: scrubText(fromEndpoint).slice(0, 64),
      toEndpoint: scrubText(toEndpoint).slice(0, 64),
      attempt: Math.max(1, Number(attempt) || 1),
      reason: scrubText(reason).slice(0, 200),
    });
  }

  recordContextCompacted(sessionId, {
    routeId = '',
    protocol = '',
    beforeTokens = 0,
    afterTokens = 0,
    savedTokens = 0,
    foldedOutputs = 0,
    prunedGroups = 0,
    pairingFixes = 0,
    stagesApplied = [],
    trigger = 'context_length',
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.contextCompactions += 1;
    this._pendingHealEvents += 1;
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.CONTEXT_COMPACTED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      trigger: scrubText(trigger).slice(0, 32),
      beforeTokens: Math.max(0, Number(beforeTokens) || 0),
      afterTokens: Math.max(0, Number(afterTokens) || 0),
      savedTokens: Math.max(0, Number(savedTokens) || 0),
      foldedOutputs: Math.max(0, Number(foldedOutputs) || 0),
      prunedGroups: Math.max(0, Number(prunedGroups) || 0),
      pairingFixes: Math.max(0, Number(pairingFixes) || 0),
      stagesApplied: Array.isArray(stagesApplied) ? stagesApplied.slice(0, 6).map((s) => scrubText(s).slice(0, 48)) : [],
    });
  }

  recordReasoningStarvationHealed(sessionId, {
    routeId = '',
    protocol = '',
    attempts = 1,
    changes = [],
    latencyMs = 0,
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.reasoningStarvationsHealed += 1;
    this._pendingHealEvents += 1;
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.REASONING_STARVATION_HEALED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      attempts: Math.max(1, Number(attempts) || 1),
      changes: Array.isArray(changes) ? changes.slice(0, 8).map((c) => scrubText(c).slice(0, 64)) : [],
      latencyMs: Math.max(0, Math.round(Number(latencyMs) || 0)),
    });
  }

  recordModelNormalized(sessionId, {
    routeId = '',
    protocol = '',
    model = '',
    family = '',
    changes = [],
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.modelNormalizations += 1;
    return this._pushEvent(TELEMETRY_EVENT_TYPES.MODEL_NORMALIZED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: scrubText(model || session?.actualModel || session?.model || '').slice(0, 96),
      family: scrubText(family).slice(0, 40),
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      changes: Array.isArray(changes) ? changes.slice(0, 12).map((c) => scrubText(c).slice(0, 64)) : [],
    });
  }

  recordHedgeWon(sessionId, {
    primaryRouteId = '',
    winnerRouteId = '',
    protocol = '',
    hedgeDelayMs = 0,
    savedMs = 0,
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.hedgesWon += 1;
    this._pendingHealEvents += 1;
    if (session) {
      session.hedgedWon = true;
    }
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.HEDGE_WON, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      primaryRouteId: scrubText(primaryRouteId).slice(0, 64),
      winnerRouteId: scrubText(winnerRouteId).slice(0, 64),
      hedgeDelayMs: Math.max(0, Math.round(Number(hedgeDelayMs) || 0)),
      savedMs: Math.max(0, Math.round(Number(savedMs) || 0)),
    });
  }

  recordHedgeCancelled(sessionId, {
    primaryRouteId = '',
    secondaryRouteId = '',
    winnerRouteId = '',
    protocol = '',
    reason = 'primary-won',
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.hedgesCancelled += 1;
    return this._pushEvent(TELEMETRY_EVENT_TYPES.HEDGE_CANCELLED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      primaryRouteId: scrubText(primaryRouteId).slice(0, 64),
      secondaryRouteId: scrubText(secondaryRouteId).slice(0, 64),
      winnerRouteId: scrubText(winnerRouteId).slice(0, 64),
      reason: scrubText(reason).slice(0, 120),
    });
  }

  recordToolJsonRepaired(sessionId, {
    routeId = '',
    protocol = '',
    toolName = '',
    callId = '',
    fixes = [],
    originalLength = 0,
    repairedLength = 0,
    mode = 'json',
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.toolJsonRepaired += 1;
    this._pendingHealEvents += 1;
    if (session) {
      session.toolJsonRepaired += 1;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.TOOL_JSON_REPAIRED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      toolName: scrubText(toolName).slice(0, 64),
      callId: scrubText(callId).slice(0, 64),
      fixes: Array.isArray(fixes) ? fixes.slice(0, 12).map((f) => scrubText(f).slice(0, 48)) : [],
      originalLength: Math.max(0, Math.round(Number(originalLength) || 0)),
      repairedLength: Math.max(0, Math.round(Number(repairedLength) || 0)),
      mode: scrubText(mode).slice(0, 32) || 'json',
    });
  }

  recordPhaseTiming(sessionId, patch = {}) {
    const session = this._sessions.get(sessionId);
    if (!session || !patch || typeof patch !== 'object') return;
    for (const key of ['queueMs', 'normalizeMs', 'ttftMs', 'streamMs', 'healMs', 'toolRepairMs', 'continueMs']) {
      if (patch[key] !== undefined && Number.isFinite(Number(patch[key])) && Number(patch[key]) >= 0) {
        session._phases[key] = Math.round(Number(patch[key]));
      }
    }
  }

  recordLoopDetected(sessionId, {
    routeId = '',
    protocol = '',
    kind = 'content_chanting',
    unitLength = 0,
    repeats = 0,
    toolName = '',
    snippet = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.loopsDetected += 1;
    this._pendingHealEvents += 1;
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.LOOP_DETECTED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      kind: scrubText(kind).slice(0, 32),
      unitLength: Math.max(0, Math.round(Number(unitLength) || 0)),
      repeats: Math.max(0, Math.round(Number(repeats) || 0)),
      toolName: scrubText(toolName).slice(0, 64),
      snippet: scrubText(snippet).slice(0, 120),
    });
  }

  recordLoopBroken(sessionId, {
    routeId = '',
    protocol = '',
    kind = 'content_chanting',
    mode = 'post_flush_break',
    closedCodeFence = false,
    reason = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.loopsBroken += 1;
    this._pendingHealEvents += 1;
    if (session) {
      session.loopBroken = true;
      session.selfHealed = true;
      session.selfHealStrategy = mode;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.LOOP_BROKEN, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      kind: scrubText(kind).slice(0, 32),
      mode: scrubText(mode).slice(0, 32),
      closedCodeFence: Boolean(closedCodeFence),
      reason: scrubText(reason).slice(0, 160),
    });
  }

  recordStreamContinued(sessionId, {
    routeId = '',
    protocol = '',
    continuationIndex = 1,
    trigger = 'length',
    overlapTrimmedChars = 0,
    resumedFromChars = 0,
    continueMs = 0,
  } = {}) {
    const session = this._sessions.get(sessionId);
    const trimmed = Math.max(0, Math.round(Number(overlapTrimmedChars) || 0));
    const cMs = Math.max(0, Math.round(Number(continueMs) || 0));
    this._totals.streamContinuations += 1;
    this._totals.continuationOverlapTrimmedChars += trimmed;
    this._pendingHealEvents += 1;
    if (session) {
      session.streamContinuations += 1;
      session._phases.continueMs += cMs;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.STREAM_CONTINUED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      continuationIndex: Math.max(1, Math.round(Number(continuationIndex) || 1)),
      trigger: scrubText(trigger).slice(0, 32),
      overlapTrimmedChars: trimmed,
      resumedFromChars: Math.max(0, Math.round(Number(resumedFromChars) || 0)),
      continueMs: cMs,
    });
  }

  recordHeadroomLow(sessionId, {
    routeId = '',
    protocol = '',
    headroom = null,
    status = 'low',
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.headroomLowEvents += 1;
    return this._pushEvent(TELEMETRY_EVENT_TYPES.HEADROOM_LOW, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      status: scrubText(headroom?.status || status || 'low').slice(0, 16),
      ratio: headroom?.ratio ?? null,
      pct: headroom?.pct ?? null,
      remainingRequests: headroom?.remainingRequests ?? null,
      limitRequests: headroom?.limitRequests ?? null,
      remainingTokens: headroom?.remainingTokens ?? null,
      limitTokens: headroom?.limitTokens ?? null,
      resetInMs: Math.max(0, Math.round(Number(headroom?.resetInMs) || 0)),
    });
  }

  _getEscalationRate() {
    if (this._cascadeWindow.length === 0) return 0;
    let esc = 0;
    for (const flag of this._cascadeWindow) {
      if (flag) esc += 1;
    }
    return Math.min(1, round4(esc / this._cascadeWindow.length));
  }

  _pushCascadeWindow(escalated) {
    this._cascadeWindow.push(Boolean(escalated));
    while (this._cascadeWindow.length > this.maxCascadeWindow) {
      this._cascadeWindow.shift();
    }
  }

  recordSchemaValidationFailed(sessionId, {
    routeId = '',
    protocol = '',
    schemaName = 'response',
    errorCount = 1,
    errors = [],
    summary = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.schemaValidationsFailed += 1;
    this._pendingHealEvents += 1;
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.SCHEMA_VALIDATION_FAILED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      schemaName: scrubText(schemaName).slice(0, 64),
      errorCount: Math.max(1, Math.round(Number(errorCount) || 1)),
      errors: Array.isArray(errors) ? errors.slice(0, 6).map((e) => ({
        path: scrubText(e?.path || '$').slice(0, 64),
        reason: scrubText(e?.reason || 'invalid').slice(0, 120),
      })) : [],
      summary: scrubText(summary).slice(0, 220),
    });
  }

  recordSchemaHealed(sessionId, {
    routeId = '',
    protocol = '',
    schemaName = 'response',
    mode = 'local_coerce',
    fixes = [],
    attempts = 0,
    healMs = 0,
  } = {}) {
    const session = this._sessions.get(sessionId);
    const isLocal = mode === 'local_coerce';
    if (isLocal) {
      this._totals.schemaHealsLocal += 1;
    } else {
      this._totals.schemaHealsRetry += 1;
    }
    this._pendingHealEvents += 1;
    const hMs = Math.max(0, Math.round(Number(healMs) || 0));
    if (session) {
      session.schemaHealed = true;
      session.selfHealed = true;
      session.selfHealStrategy = isLocal ? 'schema_local_coerce' : 'schema_feedback_retry';
      if (session._phases) {
        session._phases.healMs = Math.max(session._phases.healMs || 0, hMs);
      }
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      const wf = this._waterfall[i];
      if (wf.id === sessionId) {
        wf.flags.schemaHealed = true;
        wf.flags.healed = true;
        if (hMs > 0) {
          wf.phases.healMs = Math.min(wf.totalMs, Math.max(wf.phases.healMs || 0, hMs));
          wf.phases.streamMs = Math.max(
            0,
            wf.totalMs - wf.phases.queueMs - wf.phases.normalizeMs - wf.phases.ttftMs - wf.phases.healMs - wf.phases.toolRepairMs - wf.phases.continueMs
          );
        }
        break;
      }
    }
    if (session && this._onSpanUpdated) {
      try { this._onSpanUpdated(session); } catch { /* ignore */ }
    }
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.SCHEMA_HEALED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      schemaName: scrubText(schemaName).slice(0, 64),
      mode: scrubText(mode).slice(0, 32),
      fixes: Array.isArray(fixes) ? fixes.slice(0, 12).map((f) => scrubText(f).slice(0, 48)) : [],
      attempts: Math.max(0, Math.round(Number(attempts) || 0)),
      healMs: hMs,
    });
  }

  recordCascadeEscalated(sessionId, {
    fromRouteId = '',
    toRouteId = '',
    protocol = '',
    trigger = 'quality_gate',
    reason = '',
    maxEscalationRatio = 0.30,
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.escalationsTriggered += 1;
    this._pendingHealEvents += 1;
    if (session) {
      session.escalated = true;
      session.selfHealStrategy = 'cascade_escalation';
      if (!session._cascadeRecorded) {
        session._cascadeRecorded = true;
        this._pushCascadeWindow(true);
      }
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    } else {
      this._pushCascadeWindow(true);
    }
    const escalationRate = this._getEscalationRate();
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    const ev = this._pushEvent(TELEMETRY_EVENT_TYPES.CASCADE_ESCALATED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      fromRouteId: scrubText(fromRouteId).slice(0, 64),
      toRouteId: scrubText(toRouteId).slice(0, 64),
      routeId: scrubText(toRouteId).slice(0, 64),
      trigger: scrubText(trigger).slice(0, 40),
      reason: scrubText(reason).slice(0, 160),
      escalationRate,
    });
    const budget = Number(maxEscalationRatio);
    if (Number.isFinite(budget) && budget > 0 && escalationRate > budget) {
      const escalationsInWindow = this._cascadeWindow.filter(Boolean).length;
      this._pushEvent(TELEMETRY_EVENT_TYPES.CASCADE_BUDGET_WARN, {
        sessionId: sessionId || '',
        routeId: scrubText(toRouteId).slice(0, 64),
        escalationRate,
        maxEscalationRatio: round4(budget),
        windowSize: this._cascadeWindow.length,
        escalationsInWindow,
      });
    }
    return ev;
  }

  recordCascadeSucceeded(sessionId, { routeId = '', latencyMs = 0 } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.escalationsSucceeded += 1;
    if (session) {
      session.escalated = true;
      session.selfHealed = true;
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      const wf = this._waterfall[i];
      if (wf.id === sessionId) {
        wf.flags.escalated = true;
        wf.flags.healed = true;
        if (routeId) wf.routeId = scrubText(routeId).slice(0, 64);
        break;
      }
    }
    if (session && this._onSpanUpdated) {
      try { this._onSpanUpdated(session); } catch { /* ignore */ }
    }
    return { escalationsSucceeded: this._totals.escalationsSucceeded, latencyMs };
  }

  recordCascadeNonEscalated(sessionId) {
    const session = this._sessions.get(sessionId);
    if (session) {
      if (session._cascadeRecorded) return;
      session._cascadeRecorded = true;
    }
    this._pushCascadeWindow(false);
  }

  recordMemoMiss() {
    this._totals.memoMisses += 1;
    return this._totals.memoMisses;
  }

  recordMemoHit(sessionId, {
    routeId = '',
    protocol = '',
    keyPrefix = '',
    bytes = 0,
    isEventStream = false,
    ageMs = 0,
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.memoHits += 1;
    if (session) {
      session.memoHit = true;
      session.ttftMs = 0;
      if (routeId) session.routeId = scrubText(routeId).slice(0, 64);
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.memoHit = true;
        break;
      }
    }
    return this._pushEvent(TELEMETRY_EVENT_TYPES.CACHE_MEMO_HIT, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      keyPrefix: scrubText(keyPrefix).slice(0, 16),
      bytes: Math.max(0, Math.round(Number(bytes) || 0)),
      isEventStream: Boolean(isEventStream),
      ageMs: Math.max(0, Math.round(Number(ageMs) || 0)),
      ttftMs: 0,
    });
  }

  recordRequestCoalesced(sessionId, {
    routeId = '',
    protocol = '',
    keyPrefix = '',
    leaderSessionId = '',
    waitersCount = 2,
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._totals.coalescedRequests += 1;
    if (session) {
      session.coalesced = true;
      if (routeId) session.routeId = scrubText(routeId).slice(0, 64);
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.coalesced = true;
        break;
      }
    }
    return this._pushEvent(TELEMETRY_EVENT_TYPES.REQUEST_COALESCED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      keyPrefix: scrubText(keyPrefix).slice(0, 16),
      leaderSessionId: scrubText(leaderSessionId).slice(0, 48),
      waitersCount: Math.max(2, Math.round(Number(waitersCount) || 2)),
    });
  }

  recordMultimodalRepaired(sessionId, {
    routeId = '',
    protocol = '',
    model = '',
    mediaType = '',
    detectedType = '',
    count = 1,
    approxBytes = 0,
  } = {}) {
    const session = this._sessions.get(sessionId);
    const repairCount = Math.max(1, Math.round(Number(count) || 1));
    this._totals.multimodalRepairs += repairCount;
    this._pendingHealEvents += 1;
    if (session) {
      session.mediaRepaired = true;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.mediaRepaired = true;
        break;
      }
    }
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    // Strictly zero raw base64 payloads in telemetry events
    return this._pushEvent(TELEMETRY_EVENT_TYPES.MULTIMODAL_REPAIRED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: scrubText(model || session?.actualModel || session?.model || '').slice(0, 96),
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      mediaType: scrubText(mediaType).slice(0, 64),
      detectedType: scrubText(detectedType).slice(0, 64),
      count: repairCount,
      approxBytes: Math.max(0, Math.round(Number(approxBytes) || 0)),
    });
  }

  updateThinkingProgress(sessionId, thinkingStats = null) {
    const session = this._sessions.get(sessionId);
    if (!session || session.done || !thinkingStats || typeof thinkingStats !== 'object') return;
    const tMs = Math.max(0, Math.round(Number(thinkingStats.durationMs) || 0));
    const tTok = Math.max(0, Math.round(Number(thinkingStats.tokensEst) || 0));
    if (tMs > session.thinkingMs) session.thinkingMs = tMs;
    if (tTok > session.thinkingTokensEst) session.thinkingTokensEst = tTok;
    session.thinkingActive = Boolean(thinkingStats.active);
    session.updatedAtMs = this.now();
    session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
  }

  recordToolSchemaMinified(sessionId, {
    routeId = '',
    protocol = '',
    model = '',
    toolCount = 0,
    beforeBytes = 0,
    afterBytes = 0,
    bytesSaved = 0,
    tokensSavedEst = 0,
  } = {}) {
    const session = this._sessions.get(sessionId);
    const savedB = Math.max(0, Math.round(Number(bytesSaved) || 0));
    const savedT = Math.max(0, Math.round(Number(tokensSavedEst) || 0));
    this._totals.toolSchemasMinified += 1;
    this._totals.toolSchemaBytesSaved += savedB;
    this._totals.toolSchemaTokensSavedEst += savedT;
    if (session) {
      session.toolsMinified = true;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.toolsMinified = true;
        break;
      }
    }
    return this._pushEvent(TELEMETRY_EVENT_TYPES.TOOL_SCHEMA_MINIFIED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: scrubText(model || session?.actualModel || session?.model || '').slice(0, 96),
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      toolCount: Math.max(0, Math.round(Number(toolCount) || 0)),
      beforeBytes: Math.max(0, Math.round(Number(beforeBytes) || 0)),
      afterBytes: Math.max(0, Math.round(Number(afterBytes) || 0)),
      bytesSaved: savedB,
      tokensSavedEst: savedT,
    });
  }

  recordThinkingRunawayStopped(sessionId, {
    routeId = '',
    protocol = '',
    trigger = 'max_thinking_tokens',
    thinkingTokensEst = 0,
    thinkingDurationMs = 0,
    strategy = 'thinking_runaway_stepdown',
    snippet = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    const tokEst = Math.max(0, Math.round(Number(thinkingTokensEst) || 0));
    const durMs = Math.max(0, Math.round(Number(thinkingDurationMs) || 0));
    this._totals.thinkingRunawaysStopped += 1;
    this._totals.totalThinkingTokens += tokEst;
    this._pendingHealEvents += 1;
    if (session) {
      session.thinkingRunaway = true;
      session.thinkingActive = false;
      session.thinkingMs = Math.max(session.thinkingMs || 0, durMs);
      session.thinkingTokensEst = Math.max(session.thinkingTokensEst || 0, tokEst);
      session._countedThinkingTokens = (session._countedThinkingTokens || 0) + tokEst;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.thinkingRunaway = true;
        this._waterfall[i].thinkingMs = Math.max(this._waterfall[i].thinkingMs || 0, durMs);
        this._waterfall[i].thinkingTokensEst = Math.max(this._waterfall[i].thinkingTokensEst || 0, tokEst);
        break;
      }
    }
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.THINKING_RUNAWAY_STOPPED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: session?.actualModel || session?.model || '',
      protocol: scrubText(protocol || session?.protocol || '').slice(0, 32),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      trigger: scrubText(trigger).slice(0, 40),
      thinkingTokensEst: tokEst,
      thinkingDurationMs: durMs,
      strategy: scrubText(strategy).slice(0, 40),
      snippet: scrubText(snippet).slice(0, 120),
    });
  }

  recordOtlpBatchExported({
    count = 0,
    endpoint = '',
    statusCode = 200,
    latencyMs = 0,
  } = {}) {
    return this._pushEvent(TELEMETRY_EVENT_TYPES.OTLP_BATCH_EXPORTED, {
      count: Math.max(0, Math.round(Number(count) || 0)),
      endpoint: scrubText(endpoint).slice(0, 160),
      statusCode: Number(statusCode) || 200,
      latencyMs: Math.max(0, Math.round(Number(latencyMs) || 0)),
    });
  }

  setSessionTransformDiff(sessionId, transformDiff) {
    const session = this._sessions.get(sessionId);
    if (!session) return null;
    if (!transformDiff || typeof transformDiff !== 'object' || !Array.isArray(transformDiff.changes) || transformDiff.changes.length === 0) {
      session.transformDiff = null;
      return null;
    }
    const sanitized = scrubValue({
      before: transformDiff.before && typeof transformDiff.before === 'object' ? transformDiff.before : {},
      after: transformDiff.after && typeof transformDiff.after === 'object' ? transformDiff.after : {},
      changes: transformDiff.changes.slice(0, 16).map((c) => {
        const row = {
          path: scrubText(String(c?.path || '')).slice(0, 80),
          kind: ['added', 'removed', 'changed'].includes(c?.kind) ? c.kind : 'changed',
        };
        if (c && c.before !== undefined) row.before = c.before;
        if (c && c.after !== undefined) row.after = c.after;
        return row;
      }),
    });
    session.transformDiff = sanitized;
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].transformDiff = sanitized;
        break;
      }
    }
    return sanitized;
  }

  recordBudgetWarning(sessionId, {
    estimatedUsd = 0,
    maxUsd = 2.0,
    totalTokens = 0,
    maxTokens = 250000,
    ratio = 0,
    routeId = '',
    model = '',
    reason = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    if (session) {
      session.budgetAction = 'warn';
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.budgetAction = 'warn';
        break;
      }
    }
    return this._pushEvent(TELEMETRY_EVENT_TYPES.BUDGET_WARNING, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: scrubText(model || session?.actualModel || session?.model || '').slice(0, 96),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      estimatedUsd: Math.max(0, Number(estimatedUsd) || 0),
      maxUsd: Math.max(0.0001, Number(maxUsd) || 2.0),
      totalTokens: Math.max(0, Math.round(Number(totalTokens) || 0)),
      maxTokens: Math.max(100, Math.round(Number(maxTokens) || 250000)),
      ratio: round4(Math.max(0, Number(ratio) || 0)),
      reason: scrubText(reason).slice(0, 180),
      estimated: true,
    });
  }

  recordBudgetDowngraded(sessionId, {
    estimatedUsd = 0,
    maxUsd = 2.0,
    totalTokens = 0,
    maxTokens = 250000,
    ratio = 0,
    fromModel = '',
    toModel = '',
    fromRouteId = '',
    toRouteId = '',
    effort = 'low',
    reason = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    this._pendingHealEvents += 1;
    if (session) {
      session.budgetAction = 'downgraded';
      if (toModel) session.actualModel = scrubText(toModel).slice(0, 96);
      if (effort) session.reasoningEffort = scrubText(String(effort).toUpperCase()).slice(0, 16);
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.budgetAction = 'downgraded';
        break;
      }
    }
    return this._pushEvent(TELEMETRY_EVENT_TYPES.BUDGET_DOWNGRADED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      fromModel: scrubText(fromModel || session?.model || '').slice(0, 96),
      toModel: scrubText(toModel || session?.actualModel || session?.model || '').slice(0, 96),
      fromRouteId: scrubText(fromRouteId).slice(0, 64),
      toRouteId: scrubText(toRouteId || fromRouteId).slice(0, 64),
      routeId: scrubText(toRouteId || fromRouteId).slice(0, 64),
      effort: scrubText(effort).slice(0, 16),
      estimatedUsd: Math.max(0, Number(estimatedUsd) || 0),
      maxUsd: Math.max(0.0001, Number(maxUsd) || 2.0),
      totalTokens: Math.max(0, Math.round(Number(totalTokens) || 0)),
      maxTokens: Math.max(100, Math.round(Number(maxTokens) || 250000)),
      ratio: round4(Math.max(0, Number(ratio) || 0)),
      reason: scrubText(reason).slice(0, 180),
      estimated: true,
    });
  }

  recordBudgetExceeded(sessionId, {
    estimatedUsd = 0,
    maxUsd = 2.0,
    totalTokens = 0,
    maxTokens = 250000,
    ratio = 0,
    routeId = '',
    model = '',
    reason = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    if (session) {
      session.budgetAction = 'blocked';
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.budgetAction = 'blocked';
        break;
      }
    }
    return this._pushEvent(TELEMETRY_EVENT_TYPES.BUDGET_EXCEEDED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      model: scrubText(model || session?.actualModel || session?.model || '').slice(0, 96),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      estimatedUsd: Math.max(0, Number(estimatedUsd) || 0),
      maxUsd: Math.max(0.0001, Number(maxUsd) || 2.0),
      totalTokens: Math.max(0, Math.round(Number(totalTokens) || 0)),
      maxTokens: Math.max(100, Math.round(Number(maxTokens) || 250000)),
      ratio: round4(Math.max(0, Number(ratio) || 0)),
      reason: scrubText(reason).slice(0, 180),
      estimated: true,
    });
  }

  recordEgressSecretDetected(sessionId, {
    mode = 'audit',
    count = 0,
    redactedCount = 0,
    blocked = false,
    categories = [],
    fieldPaths = [],
    routeId = '',
    model = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    const matchCount = Math.max(0, Math.round(Number(count) || 0));
    const redCount = Math.max(0, Math.round(Number(redactedCount) || 0));
    this._totals.egressSecretsDetected += matchCount;
    this._totals.egressSecretsRedacted += redCount;
    if (blocked) {
      this._totals.egressRequestsBlocked += 1;
    }
    if (redCount > 0 || blocked) {
      this._pendingHealEvents += 1;
    }
    if (session) {
      if (redCount > 0) session.dlpRedacted = true;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        if (redCount > 0) this._waterfall[i].flags.dlpRedacted = true;
        break;
      }
    }
    // Strictly emit ONLY categories & fieldPaths — NEVER matched secret values!
    const safeCategories = Array.isArray(categories)
      ? categories.slice(0, 16).map((c) => scrubText(String(c || '')).slice(0, 32)).filter(Boolean)
      : [];
    const safePaths = Array.isArray(fieldPaths)
      ? fieldPaths.slice(0, 16).map((p) => scrubText(String(p || '')).slice(0, 96)).filter(Boolean)
      : [];
    return this._pushEvent(TELEMETRY_EVENT_TYPES.EGRESS_SECRET_DETECTED, {
      sessionId: sessionId || '',
      client: session?.client || 'AI Client',
      mode: ['audit', 'redact', 'block'].includes(mode) ? mode : 'audit',
      count: matchCount,
      redactedCount: redCount,
      blocked: Boolean(blocked),
      categories: safeCategories,
      fieldPaths: safePaths,
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      model: scrubText(model || session?.actualModel || session?.model || '').slice(0, 96),
    });
  }

  markSessionChaosDrill(sessionId) {
    const session = this._sessions.get(sessionId);
    if (session) {
      session.chaosDrill = true;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.chaosDrill = true;
        break;
      }
    }
  }

  recordChaosFaultInjected({
    drillId = '',
    vector = '',
    sessionId = '',
    routeId = '',
    model = '',
    remainingFaults = 0,
    mode = 'battery',
  } = {}) {
    if (sessionId) this.markSessionChaosDrill(sessionId);
    return this._pushEvent(TELEMETRY_EVENT_TYPES.CHAOS_FAULT_INJECTED, {
      drillId: scrubText(drillId).slice(0, 48),
      vector: scrubText(vector).slice(0, 40),
      sessionId: scrubText(sessionId).slice(0, 48),
      routeId: scrubText(routeId).slice(0, 64),
      model: scrubText(model).slice(0, 96),
      remainingFaults: Math.max(0, Math.floor(Number(remainingFaults) || 0)),
      mode: mode === 'armed' ? 'armed' : 'battery',
    });
  }

  recordChaosDrillCompleted({
    drillId = '',
    vector = '',
    recovered = false,
    recoveryMs = 0,
    strategy = '',
    detail = '',
    sessionId = '',
    routeId = '',
    model = '',
    grade = 'STANDBY',
    recoveryRatePct = 0,
  } = {}) {
    this._pendingHealEvents += 1;
    if (sessionId) {
      this.markSessionChaosDrill(sessionId);
    } else {
      // Append synthetic battery drill row into omni.waterfall so CHS badge renders live
      const nowIso = new Date(this.now()).toISOString();
      const totalMs = Math.max(1, Math.round(Number(recoveryMs) || 1));
      this._waterfall.push({
        id: scrubText(drillId || `chaos-${Date.now()}`).slice(0, 48),
        traceId: '',
        ts: nowIso,
        routeId: scrubText(routeId || 'chaos-sim').slice(0, 64),
        model: scrubText(model || 'gpt-6.3-astra').slice(0, 96),
        protocol: 'openai-chat',
        status: recovered ? 200 : 502,
        totalMs,
        ttftMs: Math.min(totalMs, Math.max(1, Math.round(totalMs * 0.4))),
        thinkingMs: 0,
        thinkingTokensEst: 0,
        phases: {
          queueMs: 0,
          normalizeMs: 1,
          ttftMs: Math.max(1, Math.round(totalMs * 0.4)),
          streamMs: Math.max(0, totalMs - Math.round(totalMs * 0.8)),
          healMs: Math.max(1, Math.round(totalMs * 0.4)),
          toolRepairMs: vector === 'malformed_tool_json' ? 1 : 0,
          continueMs: vector === 'midstream_cutoff' ? Math.max(1, Math.round(totalMs * 0.2)) : 0,
        },
        cacheHitPct: null,
        flags: {
          healed: Boolean(recovered),
          loopBroken: vector === 'loop_chanting' && Boolean(recovered),
          toolRepaired: vector === 'malformed_tool_json' && Boolean(recovered),
          continued: vector === 'midstream_cutoff' && Boolean(recovered),
          cacheHit: false,
          hedged: vector === 'latency_jitter' && Boolean(recovered),
          schemaHealed: vector === 'schema_violation' && Boolean(recovered),
          escalated: false,
          memoHit: false,
          coalesced: false,
          mediaRepaired: false,
          thinkingRunaway: false,
          toolsMinified: false,
          dlpRedacted: false,
          budgetAction: null,
          chaosDrill: true,
          pluginShortCircuit: false,
          realtimeSession: false,
          localFallback: false,
        },
        transformDiff: null,
      });
      while (this._waterfall.length > this.maxWaterfall) {
        this._waterfall.shift();
      }
    }
    return this._pushEvent(TELEMETRY_EVENT_TYPES.CHAOS_DRILL_COMPLETED, {
      drillId: scrubText(drillId).slice(0, 48),
      vector: scrubText(vector).slice(0, 40),
      recovered: Boolean(recovered),
      recoveryMs: Math.max(0, round1(Number(recoveryMs) || 0)),
      strategy: scrubText(strategy).slice(0, 48),
      detail: scrubText(detail).slice(0, 160),
      sessionId: scrubText(sessionId).slice(0, 48),
      routeId: scrubText(routeId).slice(0, 64),
      model: scrubText(model).slice(0, 96),
      grade: ['A+', 'A', 'B', 'C', 'STANDBY'].includes(grade) ? grade : 'STANDBY',
      recoveryRatePct: Math.max(0, Math.min(100, Number(recoveryRatePct) || 0)),
    });
  }

  recordPluginShortCircuit({
    plugin = '',
    status = 200,
    sessionId = '',
    routeId = '',
    model = '',
  } = {}) {
    const session = this._sessions.get(sessionId);
    if (session) {
      session.pluginShortCircuit = true;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.pluginShortCircuit = true;
        break;
      }
    }
    return this._pushEvent(TELEMETRY_EVENT_TYPES.PLUGIN_SHORT_CIRCUIT, {
      plugin: scrubText(plugin).slice(0, 64),
      status: Number(status) || 200,
      sessionId: scrubText(sessionId).slice(0, 48),
      routeId: scrubText(routeId || session?.routeId || '').slice(0, 64),
      model: scrubText(model || session?.actualModel || session?.model || '').slice(0, 96),
    });
  }

  recordPluginError({
    plugin = '',
    hook = '',
    failPolicy = 'open',
    error = '',
    latencyMs = 0,
    sessionId = '',
    routeId = '',
    model = '',
  } = {}) {
    return this._pushEvent(TELEMETRY_EVENT_TYPES.PLUGIN_ERROR, {
      plugin: scrubText(plugin).slice(0, 64),
      hook: scrubText(hook).slice(0, 32),
      failPolicy: failPolicy === 'closed' ? 'closed' : 'open',
      error: scrubText(error).slice(0, 180),
      latencyMs: Math.max(0, Number(latencyMs) || 0),
      sessionId: scrubText(sessionId).slice(0, 48),
      routeId: scrubText(routeId).slice(0, 64),
      model: scrubText(model).slice(0, 96),
    });
  }

  recordPluginToggled({
    name = '',
    enabled = true,
    failPolicy = 'open',
    timeoutMs = 250,
    priority = 100,
  } = {}) {
    return this._pushEvent(TELEMETRY_EVENT_TYPES.PLUGIN_TOGGLED, {
      name: scrubText(name).slice(0, 64),
      enabled: Boolean(enabled),
      failPolicy: failPolicy === 'closed' ? 'closed' : 'open',
      timeoutMs: Math.max(10, Math.min(2000, Math.floor(Number(timeoutMs) || 250))),
      priority: Number.isFinite(Number(priority)) ? Math.round(Number(priority)) : 100,
    });
  }

  markSessionRealtime(sessionId) {
    const session = this._sessions.get(sessionId);
    if (session) {
      session.realtimeSession = true;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.realtimeSession = true;
        break;
      }
    }
  }

  markSessionLocalFallback(sessionId) {
    const session = this._sessions.get(sessionId);
    if (session) {
      session.localFallback = true;
      session.updatedAtMs = this.now();
      session.updatedAtIso = new Date(session.updatedAtMs).toISOString();
    }
    for (let i = this._waterfall.length - 1; i >= 0; i -= 1) {
      if (this._waterfall[i].id === sessionId) {
        this._waterfall[i].flags.localFallback = true;
        break;
      }
    }
  }

  recordRealtimeCswshBlocked({ path = '', reason = '', host = '', origin = '' } = {}) {
    return this._pushEvent(TELEMETRY_EVENT_TYPES.REALTIME_CSWSH_BLOCKED, {
      path: scrubText(path).slice(0, 96),
      reason: scrubText(reason).slice(0, 120),
      host: scrubText(host).slice(0, 64),
      origin: scrubText(origin).slice(0, 96),
    });
  }

  recordRealtimeConnected({
    sessionId = '',
    routeId = '',
    path = '',
    model = '',
    strippedInsecureAuth = false,
    subprotocols = [],
  } = {}) {
    if (sessionId) this.markSessionRealtime(sessionId);
    return this._pushEvent(TELEMETRY_EVENT_TYPES.REALTIME_CONNECTED, {
      sessionId: scrubText(sessionId).slice(0, 48),
      routeId: scrubText(routeId).slice(0, 64),
      path: scrubText(path).slice(0, 96),
      model: scrubText(model).slice(0, 96),
      strippedInsecureAuth: Boolean(strippedInsecureAuth),
      subprotocols: Array.isArray(subprotocols) ? subprotocols.slice(0, 8).map((s) => scrubText(String(s)).slice(0, 48)) : [],
    });
  }

  recordRealtimeClosed({
    sessionId = '',
    routeId = '',
    model = '',
    durationMs = 0,
    turns = 0,
    voiceTtfaMs = null,
    binaryBytes = 0,
    reason = 'closed',
  } = {}) {
    return this._pushEvent(TELEMETRY_EVENT_TYPES.REALTIME_CLOSED, {
      sessionId: scrubText(sessionId).slice(0, 48),
      routeId: scrubText(routeId).slice(0, 64),
      model: scrubText(model).slice(0, 96),
      durationMs: Math.max(0, Math.round(Number(durationMs) || 0)),
      turns: Math.max(0, Math.floor(Number(turns) || 0)),
      voiceTtfaMs: voiceTtfaMs !== null && voiceTtfaMs !== undefined && Number.isFinite(Number(voiceTtfaMs))
        ? round1(Number(voiceTtfaMs))
        : null,
      binaryBytes: Math.max(0, Math.floor(Number(binaryBytes) || 0)),
      reason: scrubText(reason).slice(0, 80),
    });
  }

  recordLocalEnginesProbed({
    onlineCount = 0,
    totalModels = 0,
    rejectedNonLoopback = 0,
    engines = [],
  } = {}) {
    return this._pushEvent(TELEMETRY_EVENT_TYPES.LOCAL_ENGINES_PROBED, {
      onlineCount: Math.max(0, Math.floor(Number(onlineCount) || 0)),
      totalModels: Math.max(0, Math.floor(Number(totalModels) || 0)),
      rejectedNonLoopback: Math.max(0, Math.floor(Number(rejectedNonLoopback) || 0)),
      engines: Array.isArray(engines)
        ? engines.slice(0, 12).map((e) => ({
            id: scrubText(String(e?.id || '')).slice(0, 40),
            port: Math.max(0, Math.floor(Number(e?.port) || 0)),
            status: e?.status === 'online' ? 'online' : 'offline',
            modelCount: Math.max(0, Math.floor(Number(e?.modelCount) || 0)),
          }))
        : [],
    });
  }

  recordHybridLocalFallback(sessionId, {
    engineId = '',
    enginePort = 0,
    localModel = '',
    trigger = 'cloud_exhausted',
    numCtx = 8192,
    compacted = false,
    savedTokens = 0,
  } = {}) {
    if (sessionId) this.markSessionLocalFallback(sessionId);
    this._pendingHealEvents += 1;
    const session = this._sessions.get(sessionId);
    this._recordThroughputSample({ ttftMs: session?.ttftMs ?? null, force: true });
    return this._pushEvent(TELEMETRY_EVENT_TYPES.HYBRID_LOCAL_FALLBACK, {
      sessionId: scrubText(sessionId).slice(0, 48),
      routeId: `local:${scrubText(engineId).slice(0, 40)}`,
      engineId: scrubText(engineId).slice(0, 40),
      enginePort: Math.max(0, Math.floor(Number(enginePort) || 0)),
      model: scrubText(localModel).slice(0, 96),
      trigger: scrubText(trigger).slice(0, 48),
      numCtx: Math.max(1024, Math.floor(Number(numCtx) || 8192)),
      compacted: Boolean(compacted),
      savedTokens: Math.max(0, Math.floor(Number(savedTokens) || 0)),
    });
  }

  _pushWaterfallEntry(session) {
    if (!session) return;
    const totalMs = Math.max(0, Math.round(Number(session.latencyMs) || 0));
    const ttftVal = session.ttftMs !== null && Number.isFinite(Number(session.ttftMs))
      ? Math.max(0, Math.round(Number(session.ttftMs)))
      : 0;
    const p = session._phases || {};
    const queueMs = Math.max(0, Math.round(p.queueMs || 0));
    const normalizeMs = Math.max(0, Math.round(p.normalizeMs || 0));
    const healMs = Math.max(0, Math.round(p.healMs || 0));
    const toolRepairMs = Math.max(0, Math.round(p.toolRepairMs || 0));
    const continueMs = Math.max(0, Math.round(p.continueMs || 0));
    const ttftMs = Math.min(totalMs, ttftVal);
    const streamMs = p.streamMs > 0
      ? Math.max(0, Math.round(p.streamMs))
      : Math.max(0, totalMs - queueMs - normalizeMs - ttftMs - healMs - toolRepairMs - continueMs);

    const entry = {
      id: session.sessionId,
      traceId: session.traceId || '',
      ts: session.completedAtIso || new Date(this.now()).toISOString(),
      routeId: session.routeId || '',
      model: session.actualModel || session.model || '',
      protocol: session.protocol || '',
      status: session.statusCode || 200,
      totalMs,
      ttftMs: session.ttftMs,
      thinkingMs: Math.max(0, Math.round(session.thinkingMs || 0)),
      thinkingTokensEst: Math.max(0, Math.round(session.thinkingTokensEst || 0)),
      phases: {
        queueMs,
        normalizeMs,
        ttftMs,
        streamMs,
        healMs,
        toolRepairMs,
        continueMs,
      },
      cacheHitPct: session.contextXray?.cacheHitPct ?? null,
      flags: {
        healed: Boolean(session.selfHealed),
        loopBroken: Boolean(session.loopBroken),
        toolRepaired: Boolean(session.toolJsonRepaired > 0),
        continued: Boolean(session.streamContinuations > 0),
        cacheHit: Boolean((session.usage?.cachedTokens || 0) > 0),
        hedged: Boolean(session.hedgedWon),
        schemaHealed: Boolean(session.schemaHealed),
        escalated: Boolean(session.escalated),
        memoHit: Boolean(session.memoHit),
        coalesced: Boolean(session.coalesced),
        mediaRepaired: Boolean(session.mediaRepaired),
        thinkingRunaway: Boolean(session.thinkingRunaway),
        toolsMinified: Boolean(session.toolsMinified),
        dlpRedacted: Boolean(session.dlpRedacted),
        budgetAction: session.budgetAction || null,
        chaosDrill: Boolean(session.chaosDrill),
        pluginShortCircuit: Boolean(session.pluginShortCircuit),
        realtimeSession: Boolean(session.realtimeSession),
        localFallback: Boolean(session.localFallback),
      },
      transformDiff: session.transformDiff ? scrubValue(session.transformDiff) : null,
    };
    this._waterfall.push(entry);
    while (this._waterfall.length > this.maxWaterfall) {
      this._waterfall.shift();
    }
  }

  completeSession(sessionId, { statusCode = 200, metrics = null, latencyMs = null, routeId = '' } = {}) {
    const session = this._sessions.get(sessionId);
    if (!session) {
      if (!this._evictedActiveIds.delete(sessionId)) return null;
      this._totals.completedSessions += 1;
      if (metrics?.usage) {
        this._accumulateCacheEconomics({
          usage: metrics.usage,
          model: metrics.actualModel || '',
        });
        this._totals.totalReasoningTokens += metrics.usage.reasoningTokens || 0;
        this._totals.totalOutputTokens += metrics.usage.outputTokens || 0;
      }
      const ttftVal = metrics?.ttftMs !== null && metrics?.ttftMs !== undefined && Number.isFinite(Number(metrics.ttftMs))
        ? Math.max(0, Math.round(Number(metrics.ttftMs)))
        : null;
      if (ttftVal !== null) {
        this._totals.ttftSumMs += ttftVal;
        this._totals.ttftCount += 1;
        this._ttftSamples.push(ttftVal);
        if (this._ttftSamples.length > this.maxTtftSamples) {
          this._ttftSamples.shift();
        }
      }
      if (latencyMs !== null && Number.isFinite(Number(latencyMs))) {
        this._totals.latencySumMs += Math.max(0, Math.round(Number(latencyMs)));
        this._totals.latencyCount += 1;
      }
      if (Number.isFinite(Number(metrics?.tps)) && Number(metrics.tps) > this._totals.peakTps) {
        this._totals.peakTps = round1(Number(metrics.tps));
      }
      this._recordThroughputSample({ ttftMs: ttftVal, force: true });
      return null;
    }
    if (session.done) return null;
    const nowMs = this.now();
    if (routeId) session.routeId = scrubText(routeId).slice(0, 64);
    this._applyTapMetrics(session, metrics);

    session.done = true;
    session.thinkingActive = false;
    session.phase = PHASES.DONE;
    session.statusCode = Number(statusCode) || 200;
    session.progressPct = 100;
    session.latencyMs = latencyMs !== null && Number.isFinite(Number(latencyMs))
      ? Math.max(0, Math.round(Number(latencyMs)))
      : Math.max(0, Math.round(nowMs - session.startedAtMs));
    session.completedAtMs = nowMs;
    session.completedAtIso = new Date(nowMs).toISOString();
    session.updatedAtMs = nowMs;
    session.updatedAtIso = session.completedAtIso;

    session.activeSkills = session.activeSkills.map((sk) => ({
      ...sk,
      status: 'DONE',
      latencyMs: session.latencyMs,
    }));
    session.mcpTools = session.mcpTools.map((m) => ({
      ...m,
      status: m.status === 'ACTIVE' ? 'DONE' : m.status,
    }));
    if (session.attempts.length < 16) {
      session.attempts.push({
        routeId: session.routeId,
        status: session.statusCode,
        latencyMs: session.latencyMs,
        error: '',
        retried: false,
      });
    }

    this._totals.completedSessions += 1;
    this._accumulateCacheEconomics({
      usage: session.usage,
      protocol: session.protocol,
      model: session.actualModel || session.model,
    });
    this._totals.totalReasoningTokens += session.usage.reasoningTokens || 0;
    this._totals.totalOutputTokens += session.usage.outputTokens || 0;
    const finalThinkTok = Math.max(session.usage.reasoningTokens || 0, session.thinkingTokensEst || 0);
    if (!session.memoHit && finalThinkTok > (session._countedThinkingTokens || 0)) {
      this._totals.totalThinkingTokens += finalThinkTok - (session._countedThinkingTokens || 0);
      session._countedThinkingTokens = finalThinkTok;
    }
    if (session.ttftMs !== null && !session.memoHit) {
      this._totals.ttftSumMs += session.ttftMs;
      this._totals.ttftCount += 1;
      this._ttftSamples.push(session.ttftMs);
      if (this._ttftSamples.length > this.maxTtftSamples) {
        this._ttftSamples.shift();
      }
    }
    this._totals.latencySumMs += session.latencyMs;
    this._totals.latencyCount += 1;
    if (session.tps > this._totals.peakTps) {
      this._totals.peakTps = session.tps;
    }
    this._pushWaterfallEntry(session);
    this._recordThroughputSample({ ttftMs: session.ttftMs, force: true });
    if (this._onSpanFinished) {
      try { this._onSpanFinished(session); } catch { /* ignore */ }
    }

    const projected = this._projectSession(session);
    this._pushEvent('session:done', {
      sessionId,
      phase: PHASES.DONE,
      client: session.client,
      model: session.actualModel || session.model,
      routeId: session.routeId,
      statusCode: session.statusCode,
      tps: session.tps,
      ttftMs: session.ttftMs,
      latencyMs: session.latencyMs,
      usage: projected.usage,
      session: projected,
    });
    return projected;
  }

  failSession(sessionId, { statusCode = 502, error = 'upstream-error', latencyMs = null, metrics = null } = {}) {
    const session = this._sessions.get(sessionId);
    if (!session) {
      if (!this._evictedActiveIds.delete(sessionId)) return null;
      this._totals.failedSessions += 1;
      if (latencyMs !== null && Number.isFinite(Number(latencyMs))) {
        this._totals.latencySumMs += Math.max(0, Math.round(Number(latencyMs)));
        this._totals.latencyCount += 1;
      }
      this._recordThroughputSample({ ttftMs: metrics?.ttftMs ?? null, force: true });
      return null;
    }
    if (session.done) return null;
    const nowMs = this.now();
    this._applyTapMetrics(session, metrics);

    session.done = true;
    session.thinkingActive = false;
    session.phase = PHASES.ERROR;
    session.statusCode = Number(statusCode) || 502;
    session.error = scrubText(error).slice(0, 240);
    session.progressPct = 100;
    session.latencyMs = latencyMs !== null && Number.isFinite(Number(latencyMs))
      ? Math.max(0, Math.round(Number(latencyMs)))
      : Math.max(0, Math.round(nowMs - session.startedAtMs));
    session.completedAtMs = nowMs;
    session.completedAtIso = new Date(nowMs).toISOString();
    session.updatedAtMs = nowMs;
    session.updatedAtIso = session.completedAtIso;

    session.activeSkills = session.activeSkills.map((sk) => ({
      ...sk,
      status: 'LOCKED',
      latencyMs: session.latencyMs,
    }));

    this._totals.failedSessions += 1;
    this._totals.latencySumMs += session.latencyMs;
    this._totals.latencyCount += 1;
    this._pushWaterfallEntry(session);
    this._recordThroughputSample({ ttftMs: session.ttftMs, force: true });
    if (this._onSpanFinished) {
      try { this._onSpanFinished(session); } catch { /* ignore */ }
    }

    const projected = this._projectSession(session);
    this._pushEvent('session:error', {
      sessionId,
      phase: PHASES.ERROR,
      client: session.client,
      model: session.actualModel || session.model,
      routeId: session.routeId,
      statusCode: session.statusCode,
      error: session.error,
      latencyMs: session.latencyMs,
      session: projected,
    });
    return projected;
  }

  emitKernelEvent(type, data = {}) {
    return this._pushEvent(type, data);
  }

  getActiveCount() {
    let active = this._evictedActiveIds.size;
    for (const session of this._sessions.values()) {
      if (!session.done) active += 1;
    }
    return active;
  }

  _buildOmni(sessions, circuitSnapshot) {
    const active = sessions.filter((s) => !s.done);
    const focus = active.at(-1) || sessions.at(-1) || null;
    const pool = active.length > 0 ? active : focus ? [focus] : [];

    // Aggregate active skills
    const skillMap = new Map();
    for (const sess of pool) {
      for (const sk of sess.activeSkills || []) {
        const prev = skillMap.get(sk.id);
        if (prev) {
          prev.hits += sk.hits || 1;
          prev.latencyMs = Math.max(prev.latencyMs || 0, sk.latencyMs || 0);
          if (sk.status === 'RUNNING') prev.status = 'RUNNING';
        } else {
          skillMap.set(sk.id, { ...sk });
        }
      }
    }

    // Aggregate MCP bridges (always include 4 canonical bridge slots for live-visualizer)
    const mcpMap = new Map();
    for (const server of DEFAULT_MCP_SERVERS) {
      mcpMap.set(server, {
        server,
        tool: 'standby',
        target: 'ready',
        calls: 0,
        latencyMs: 0,
        status: 'STANDBY',
      });
    }
    for (const sess of pool) {
      for (const m of sess.mcpTools || []) {
        const prev = mcpMap.get(m.server);
        mcpMap.set(m.server, {
          server: m.server,
          tool: m.tool,
          target: m.target || sess.actualModel || 'local',
          calls: (prev?.calls || 0) + (m.calls || 1),
          latencyMs: Math.max(prev?.latencyMs || 0, m.latencyMs || 0),
          status: m.status === 'ACTIVE' || prev?.status === 'ACTIVE' ? 'ACTIVE' : m.status || 'DONE',
        });
      }
    }

    // Aggregate recent file operations (newest first, max 16)
    const fileOps = [];
    for (let i = sessions.length - 1; i >= 0 && fileOps.length < 16; i -= 1) {
      const sess = sessions[i];
      for (let j = (sess.fileOps?.length || 0) - 1; j >= 0 && fileOps.length < 16; j -= 1) {
        fileOps.push({
          ...sess.fileOps[j],
          sessionId: sess.sessionId,
        });
      }
    }

    // Context X-Ray from focus session (or zeros)
    const contextXray = focus
      ? { ...focus.contextXray }
      : {
          systemTok: 0,
          skillTok: 0,
          workspaceTok: 0,
          inputTok: 0,
          cachedTok: 0,
          reasoningTok: 0,
          outputTok: 0,
          cacheHitPct: null,
          savedPct: 0,
        };

    const healthyRoutes = circuitSnapshot?.summary
      ? circuitSnapshot.summary.closed + circuitSnapshot.summary.halfOpen
      : 0;
    const selfHealSuccessRate = this._totals.selfHealsAttempted > 0
      ? Math.min(1, round4(this._totals.selfHealsSucceeded / this._totals.selfHealsAttempted))
      : null;

    const otlpStats = this.getOtlpStats();
    const budgetState = this.getBudgetState();
    const chaosState = this.getChaosState();
    const pluginStats = this.getPluginStats();
    const realtimeState = this.getRealtimeState();
    const localEnginesState = this.getLocalEnginesState();
    let activeThinkingSessions = 0;
    for (const s of active) {
      if (s.thinkingActive) activeThinkingSessions += 1;
    }

    const shield = {
      client: focus?.client || 'Codex CLI',
      route: focus?.routeName || focus?.routeId || 'ColdCoffee Native Kernel',
      model: focus?.actualModel || focus?.model || 'waiting',
      reasoningEffort: focus?.reasoningEffort || 'READY',
      refusals: this._totals.refusalsDetected,
      selfHealsAttempted: this._totals.selfHealsAttempted,
      selfHealsSucceeded: this._totals.selfHealsSucceeded,
      selfHealSuccessRate,
      protocolFallbacks: this._totals.protocolFallbacks,
      reasoningStarvationsHealed: this._totals.reasoningStarvationsHealed,
      contextCompactions: this._totals.contextCompactions,
      modelNormalizations: this._totals.modelNormalizations,
      hedgesWon: this._totals.hedgesWon,
      hedgesCancelled: this._totals.hedgesCancelled,
      toolJsonRepaired: this._totals.toolJsonRepaired,
      estimatedTokensSaved: this._totals.estimatedTokensSaved,
      loopsDetected: this._totals.loopsDetected,
      loopsBroken: this._totals.loopsBroken,
      streamContinuations: this._totals.streamContinuations,
      headroomLowEvents: this._totals.headroomLowEvents,
      schemaValidationsFailed: this._totals.schemaValidationsFailed,
      schemaHealsLocal: this._totals.schemaHealsLocal,
      schemaHealsRetry: this._totals.schemaHealsRetry,
      escalationsTriggered: this._totals.escalationsTriggered,
      escalationsSucceeded: this._totals.escalationsSucceeded,
      escalationRate: this._getEscalationRate(),
      memoHits: this._totals.memoHits,
      coalescedRequests: this._totals.coalescedRequests,
      multimodalRepairs: this._totals.multimodalRepairs,
      effectiveBufferMs: this._sloTuner.effectiveBufferMs,
      globalGradient: this._sloTuner.globalGradient,
      otlpSpansExported: otlpStats.otlpSpansExported,
      toolSchemasMinified: this._totals.toolSchemasMinified,
      toolSchemaTokensSavedEst: this._totals.toolSchemaTokensSavedEst,
      thinkingRunawaysStopped: this._totals.thinkingRunawaysStopped,
      totalThinkingTokens: this._totals.totalThinkingTokens,
      activeThinkingSessions,
      budgetUsd: budgetState.estimatedUsd,
      budgetMaxUsd: budgetState.maxUsd,
      budgetRatio: budgetState.ratio,
      budgetStatus: budgetState.status,
      egressSecretsDetected: this._totals.egressSecretsDetected,
      egressSecretsRedacted: this._totals.egressSecretsRedacted,
      egressRequestsBlocked: this._totals.egressRequestsBlocked,
      chaosGrade: chaosState.grade,
      chaosRecoveryPct: chaosState.recoveryRatePct,
      chaosFaultsInjected: chaosState.faultsInjected,
      chaosFaultsHealed: chaosState.faultsHealed,
      pluginsActive: pluginStats.active,
      pluginsTotal: pluginStats.total,
      pluginHookInvocations: pluginStats.hookInvocations,
      pluginShortCircuits: pluginStats.shortCircuits,
      pluginErrors: pluginStats.hookErrors,
      realtimeActive: realtimeState.activeSessions,
      realtimeTurns: realtimeState.totalTurns,
      voiceTtfaMs: realtimeState.lastVoiceTtfaMs ?? realtimeState.avgVoiceTtfaMs,
      cswshBlocked: realtimeState.cswshBlocked,
      localEnginesOnline: localEnginesState.onlineCount,
      localModelsCount: localEnginesState.totalModels,
      hybridFallbacks: localEnginesState.hybridFallbacks,
      blocks: focus && focus.statusCode === 403 ? 1 : 0,
      failoverReady: healthyRoutes > 1 || (circuitSnapshot?.summary?.total || 0) > 1,
      savedPct: contextXray.savedPct,
    };

    const podSource = active.length > 0 ? active : sessions.slice(-6);
    const agentPods = podSource.slice(-8).reverse().map((s) => ({
      id: s.sessionId,
      name: `${s.client.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${s.seq}`,
      role: s.client,
      client: s.client,
      model: s.actualModel || s.model || 'waiting',
      routeId: s.routeId,
      tool: s.activeTools[0] || s.mcpTools[0]?.tool || 'stream_tap',
      currentTool: s.activeTools[0] || s.mcpTools[0]?.tool || 'stream_tap',
      skill: s.activeSkills[0]?.id || 'live-workbench-telemetry',
      activeSkill: s.activeSkills[0]?.id || 'live-workbench-telemetry',
      phase: s.phase === PHASES.DONE ? 'VERIFIED' : s.phase,
      status: s.phase === PHASES.DONE ? 'VERIFIED' : s.phase,
      progress: s.progressPct,
      progressPct: s.progressPct,
      tps: s.tps,
      ms: s.latencyMs,
    }));

    return {
      activeSkills: [...skillMap.values()],
      mcpTools: [...mcpMap.values()],
      fileOps,
      contextXray,
      shield,
      agentPods,
    };
  }

  snapshot({ kernelMeta = {}, circuitSnapshot = null } = {}) {
    const sessions = this._sessionOrder
      .map((id) => this._sessions.get(id))
      .filter(Boolean)
      .map((s) => this._projectSession(s));

    const activeSessions = sessions.filter((s) => !s.done);
    const activeSessionsCount = activeSessions.length + this._evictedActiveIds.size;
    const currentTps = activeSessions.length > 0
      ? round1(activeSessions.reduce((acc, s) => acc + (s.tps || 0), 0))
      : (sessions.at(-1)?.tps || 0);

    const avgTtftMs = this._totals.ttftCount > 0
      ? round1(this._totals.ttftSumMs / this._totals.ttftCount)
      : null;
    const p50TtftMs = computePercentile(this._ttftSamples, 50);
    const p95TtftMs = computePercentile(this._ttftSamples, 95);
    const p99TtftMs = computePercentile(this._ttftSamples, 99);
    const avgLatencyMs = this._totals.latencyCount > 0
      ? round1(this._totals.latencySumMs / this._totals.latencyCount)
      : null;
    const cacheHitPct = this._totals.totalPromptTokens > 0
      ? Math.min(100, round1((this._totals.totalCachedTokens / this._totals.totalPromptTokens) * 100))
      : null;
    const cacheHitRate = this._totals.totalPromptTokens > 0
      ? Math.min(1, round4(this._totals.totalCachedTokens / this._totals.totalPromptTokens))
      : null;
    const cacheByProvider = this._projectCacheByProvider();
    const selfHealSuccessRate = this._totals.selfHealsAttempted > 0
      ? Math.min(1, round4(this._totals.selfHealsSucceeded / this._totals.selfHealsAttempted))
      : null;
    const selfHealSuccessPct = this._totals.selfHealsAttempted > 0
      ? Math.min(100, round1((this._totals.selfHealsSucceeded / this._totals.selfHealsAttempted) * 100))
      : null;
    const throughputHistory = this._throughputHistory.map((sample) => ({ ...sample }));

    const omni = this._buildOmni(sessions, circuitSnapshot);
    omni.cacheEconomics = {
      totalPromptTokens: this._totals.totalPromptTokens,
      totalCachedTokens: this._totals.totalCachedTokens,
      totalCacheWriteTokens: this._totals.totalCacheWriteTokens,
      estimatedTokensSaved: this._totals.estimatedTokensSaved,
      cacheHitRate,
      cacheHitPct,
      byProvider: cacheByProvider,
    };
    omni.waterfall = this._waterfall.map((w) => ({
      ...w,
      phases: { ...w.phases },
      flags: { ...w.flags },
      transformDiff: w.transformDiff ? scrubValue(w.transformDiff) : null,
    }));

    const memoStats = this.getMemoStats();
    const otlpStats = this.getOtlpStats();
    const budgetState = this.getBudgetState();
    const chaosState = this.getChaosState();
    const pluginStats = this.getPluginStats();
    const realtimeState = this.getRealtimeState();
    const localEnginesState = this.getLocalEnginesState();
    const sloTuner = this.getSloTunerState();
    const activeThinkingSessions = activeSessions.filter((s) => s.thinkingActive).length;

    return scrubValue({
      kernel: {
        name: kernelMeta.name || 'ColdCoffee Native Kernel',
        version: kernelMeta.version || '6.1.0',
        running: Boolean(kernelMeta.running),
        host: kernelMeta.host || '127.0.0.1',
        port: kernelMeta.port || 0,
        uptimeMs: kernelMeta.uptimeMs || 0,
        startedAt: kernelMeta.startedAt || null,
      },
      metrics: {
        totalRequests: this._totals.totalRequests,
        activeSessions: activeSessionsCount,
        completedSessions: this._totals.completedSessions,
        failedSessions: this._totals.failedSessions,
        totalFailovers: this._totals.totalFailovers,
        refusalsDetected: this._totals.refusalsDetected,
        selfHealsAttempted: this._totals.selfHealsAttempted,
        selfHealsSucceeded: this._totals.selfHealsSucceeded,
        selfHealsExhausted: this._totals.selfHealsExhausted,
        selfHealSuccessRate,
        selfHealSuccessPct,
        protocolFallbacks: this._totals.protocolFallbacks,
        reasoningStarvationsHealed: this._totals.reasoningStarvationsHealed,
        contextCompactions: this._totals.contextCompactions,
        modelNormalizations: this._totals.modelNormalizations,
        hedgesWon: this._totals.hedgesWon,
        hedgesCancelled: this._totals.hedgesCancelled,
        toolJsonRepaired: this._totals.toolJsonRepaired,
        loopsDetected: this._totals.loopsDetected,
        loopsBroken: this._totals.loopsBroken,
        streamContinuations: this._totals.streamContinuations,
        continuationOverlapTrimmedChars: this._totals.continuationOverlapTrimmedChars,
        headroomLowEvents: this._totals.headroomLowEvents,
        schemaValidationsFailed: this._totals.schemaValidationsFailed,
        schemaHealsLocal: this._totals.schemaHealsLocal,
        schemaHealsRetry: this._totals.schemaHealsRetry,
        escalationsTriggered: this._totals.escalationsTriggered,
        escalationsSucceeded: this._totals.escalationsSucceeded,
        escalationRate: this._getEscalationRate(),
        memoHits: this._totals.memoHits,
        memoMisses: this._totals.memoMisses,
        coalescedRequests: this._totals.coalescedRequests,
        memoEntries: memoStats.entries,
        memoBytes: memoStats.bytes,
        multimodalRepairs: this._totals.multimodalRepairs,
        sloTuner,
        otlpSpansQueued: otlpStats.otlpSpansQueued,
        otlpSpansExported: otlpStats.otlpSpansExported,
        otlpExportFailures: otlpStats.otlpExportFailures,
        toolSchemasMinified: this._totals.toolSchemasMinified,
        toolSchemaBytesSaved: this._totals.toolSchemaBytesSaved,
        toolSchemaTokensSavedEst: this._totals.toolSchemaTokensSavedEst,
        thinkingRunawaysStopped: this._totals.thinkingRunawaysStopped,
        totalThinkingTokens: this._totals.totalThinkingTokens,
        activeThinkingSessions,
        budget: budgetState,
        egressSecretsDetected: this._totals.egressSecretsDetected,
        egressSecretsRedacted: this._totals.egressSecretsRedacted,
        egressRequestsBlocked: this._totals.egressRequestsBlocked,
        chaos: chaosState,
        plugins: pluginStats,
        realtime: realtimeState,
        localEngines: localEnginesState,
        totalInputTokens: this._totals.totalInputTokens,
        totalPromptTokens: this._totals.totalPromptTokens,
        totalCachedTokens: this._totals.totalCachedTokens,
        totalCacheWriteTokens: this._totals.totalCacheWriteTokens,
        estimatedTokensSaved: this._totals.estimatedTokensSaved,
        cacheByProvider,
        totalReasoningTokens: this._totals.totalReasoningTokens,
        totalOutputTokens: this._totals.totalOutputTokens,
        avgTtftMs,
        p50TtftMs,
        p95TtftMs,
        p99TtftMs,
        avgLatencyMs,
        currentTps,
        peakTps: this._totals.peakTps,
        cacheHitPct,
        cacheHitRate,
        throughputHistory,
      },
      throughputHistory,
      circuits: circuitSnapshot || {
        summary: { total: 0, closed: 0, halfOpen: 0, open: 0 },
        routes: [],
      },
      sessions,
      activePods: omni.agentPods,
      omni,
      events: this._events.slice(-this.maxEvents),
      ts: new Date(this.now()).toISOString(),
    });
  }
}

module.exports = {
  PHASES,
  DEFAULT_MCP_SERVERS,
  TELEMETRY_EVENT_TYPES,
  MEMO_MAX_ENTRY_BYTES,
  computeTenantMemoKey,
  ResponseMemoCache,
  SessionScheduler,
};

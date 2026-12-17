'use strict';
const fs = require('node:fs');
const path = require('node:path');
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
});
const MAX_HISTORY_SAMPLES = 60;
const MAX_RECENT_EVENTS = 40;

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

function computeP95(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1));
  return round1(sorted[idx]);
}

function inferSelfHealMode(cfg) {
  if (!cfg.enabled) return 'off';
  if (!cfg.enableReframing) return 'passive';
  if (cfg.maxHealAttempts >= 4 || cfg.bufferChars >= 320) return 'aggressive';
  return 'balanced';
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
  scrubPayload(value) {
    const raw = JSON.stringify(value);
    const scrubbed = this.vault.scrub(raw)
      .split(this.bridge.token).join('[本机凭据已隐藏]')
      .split(this.engine.webKey).join('[本机凭据已隐藏]');
    return JSON.parse(scrubbed);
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
      : (gwTtfts.length ? computeP95(gwTtfts.slice().sort((a, b) => a - b).slice(0, Math.max(1, Math.ceil(gwTtfts.length * 0.5)))) : (demo?.avgTtftMs ?? null));
    const p95TtftMs = km?.p95TtftMs !== null && km?.p95TtftMs !== undefined && Number.isFinite(Number(km.p95TtftMs))
      ? round1(Number(km.p95TtftMs))
      : (gwTtfts.length ? computeP95(gwTtfts) : (demo?.p95TtftMs ?? null));
    const avgLatencyMs = km?.avgLatencyMs !== null && km?.avgLatencyMs !== undefined && Number.isFinite(Number(km.avgLatencyMs))
      ? round1(Number(km.avgLatencyMs))
      : (gwLatencies.length ? round1(gwLatencies.reduce((a, b) => a + b, 0) / gwLatencies.length) : null);

    const gwCacheAvg = gwCache.length ? round4(gwCache.reduce((a, b) => a + b, 0) / gwCache.length) : null;
    const cacheRates = normalizeRateAndPct(
      km?.cacheHitRate ?? gwCacheAvg ?? (demo?.cacheHitRate ?? null),
      km?.cacheHitPct ?? null,
      Math.max(0, Math.round(Number(km?.totalCachedTokens) || 0)),
      Math.max(0, Math.round(Number(km?.totalInputTokens) || 0))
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

    const payload = {
      source: kernelActive ? 'kernel' : (demo ? 'demo' : 'gateway'),
      demoActive: Boolean(demo),
      kernel: kernelMeta ? {
        name: String(kernelMeta.name || 'ColdCoffee Native Kernel'),
        version: String(kernelMeta.version || '5.1.0'),
        running: Boolean(kernelMeta.running),
        host: String(kernelMeta.host || '127.0.0.1'),
        port: Number(kernelMeta.port) || 0,
        uptimeMs: Math.max(0, Number(kernelMeta.uptimeMs) || 0),
      } : null,
      circuits: kSnap?.circuits || kStatus?.circuits || { summary: { total: 0, closed: 0, halfOpen: 0, open: 0 }, routes: [] },
      omni: kSnap?.omni || kStatus?.omni || null,
      selfHeal: this.getSelfHealConfig(),
      metrics: {
        totalRequests: Math.max(0, Math.round(Number(km?.totalRequests ?? safeRoutes.length) || 0)),
        activeSessions: Math.max(0, Math.round(Number(km?.activeSessions ?? safeRoutes.filter(r => !r.done).length) || 0)),
        completedSessions: Math.max(0, Math.round(Number(km?.completedSessions ?? safeRoutes.filter(r => r.done && !r.error).length) || 0)),
        failedSessions: Math.max(0, Math.round(Number(km?.failedSessions ?? safeRoutes.filter(r => r.done && (r.error || r.status >= 400)).length) || 0)),
        totalFailovers: Math.max(0, Math.round(Number(km?.totalFailovers || 0))),
        refusalsDetected,
        selfHealsAttempted,
        selfHealsSucceeded,
        selfHealsExhausted,
        selfHealSuccessRate: healRates.rate,
        selfHealSuccessPct: healRates.pct,
        protocolFallbacks,
        avgTtftMs,
        p50TtftMs,
        p95TtftMs,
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
  clearDemoTimers() {
    for (const timer of this._demoTimers) clearTimeout(timer);
    this._demoTimers.clear();
  }
  triggerDemoSelfHeal(input = {}) {
    const scenario = typeof input.scenario === 'string' && input.scenario.trim()
      ? input.scenario.trim().toLowerCase()
      : 'refusal-heal';
    if (!['refusal-heal', 'protocol-fallback', 'latency-spike', 'full-cycle', 'reset'].includes(scenario)) {
      throw new Error('未知演示场景');
    }
    if (scenario === 'reset') {
      this.clearDemoTimers();
      this._demoTelemetry = null;
      return { ok: true, scenario: 'reset', telemetry: this.telemetry([]) };
    }
    if (!this._demoTelemetry) {
      this._demoTelemetry = {
        refusalsDetected: 0, selfHealsAttempted: 0, selfHealsSucceeded: 0, protocolFallbacks: 0,
        ttftSamples: [], avgTtftMs: null, p95TtftMs: null, currentTps: 0, peakTps: 0,
        cacheHitRate: 86.4, throughputHistory: [], events: [],
      };
    }
    const model = String(input.model || 'gpt-6.3-astra').slice(0, 64);
    const steps = scenario === 'protocol-fallback' ? [
      { type: 'refusal_detected', anomalyType: 'soft_refusal', routeId: 'coldcoffee-primary', model, protocol: 'openai-responses', counters: { refusalsDetected: 1 }, ttftMs: 146, tps: 122.0 },
      { type: 'self_heal_started', trigger: 'soft_refusal', strategy: 'protocol_fallback', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model, protocol: 'openai-responses', counters: { selfHealsAttempted: 1 }, ttftMs: 132, tps: 140.5 },
      { type: 'protocol_fallback', fromProtocol: 'openai-responses', toProtocol: 'openai-chat', fromEndpoint: '/v1/responses', toEndpoint: '/v1/chat/completions', attempt: 1, routeId: 'coldcoffee-backup', model, counters: { protocolFallbacks: 1 }, ttftMs: 120, tps: 162.4 },
      { type: 'self_heal_succeeded', trigger: 'soft_refusal', strategy: 'protocol_fallback', attempts: 2, routeId: 'coldcoffee-backup', model, protocol: 'openai-chat', counters: { selfHealsSucceeded: 1 }, ttftMs: 114, tps: 178.2 },
    ] : scenario === 'latency-spike' ? [
      { type: 'telemetry:update', routeId: 'coldcoffee-primary', model, ttftMs: 108, tps: 152.0 },
      { type: 'telemetry:update', routeId: 'coldcoffee-primary', model, ttftMs: 162, tps: 196.4 },
      { type: 'telemetry:update', routeId: 'coldcoffee-primary', model, ttftMs: 118, tps: 174.2 },
    ] : [
      { type: 'refusal_detected', anomalyType: 'hard_refusal', routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', counters: { refusalsDetected: 1 }, ttftMs: 150, tps: 118.4 },
      { type: 'self_heal_started', trigger: 'hard_refusal', strategy: 'engineering_reframe', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', counters: { selfHealsAttempted: 1 }, ttftMs: 128, tps: 148.0 },
      { type: 'self_heal_succeeded', trigger: 'hard_refusal', strategy: 'engineering_reframe', attempts: 1, routeId: 'coldcoffee-primary', model, protocol: 'openai-chat', counters: { selfHealsSucceeded: 1 }, ttftMs: 110, tps: 184.6 },
    ];
    const allSteps = scenario === 'full-cycle' ? [
      ...steps,
      { type: 'protocol_fallback', fromProtocol: 'openai-responses', toProtocol: 'openai-chat', fromEndpoint: '/v1/responses', toEndpoint: '/v1/chat/completions', attempt: 2, routeId: 'coldcoffee-backup', model, counters: { protocolFallbacks: 1 }, ttftMs: 122, tps: 171.2 },
    ] : steps;

    const applyStep = step => {
      const ts = new Date().toISOString();
      this._demoSeq += 1;
      const c = step.counters || {};
      this._demoTelemetry.refusalsDetected += c.refusalsDetected || 0;
      this._demoTelemetry.selfHealsAttempted += c.selfHealsAttempted || 0;
      this._demoTelemetry.selfHealsSucceeded += c.selfHealsSucceeded || 0;
      this._demoTelemetry.protocolFallbacks += c.protocolFallbacks || 0;
      if (Number.isFinite(step.ttftMs)) {
        this._demoTelemetry.ttftSamples.push(step.ttftMs);
        if (this._demoTelemetry.ttftSamples.length > MAX_HISTORY_SAMPLES) this._demoTelemetry.ttftSamples.shift();
        this._demoTelemetry.avgTtftMs = round1(this._demoTelemetry.ttftSamples.reduce((a, b) => a + b, 0) / this._demoTelemetry.ttftSamples.length);
        this._demoTelemetry.p95TtftMs = computeP95(this._demoTelemetry.ttftSamples);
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
      const { counters: _ignored, ...rest } = step;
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
      if (action === 'demo-self-heal') return this.triggerDemoSelfHeal(input);
      if (action === 'licenses') {
        const legal = path.join(path.dirname(this.engine.resources), 'legal');
        return { text: fs.readFileSync(path.join(legal, 'THIRD_PARTY_NOTICES.md'), 'utf8'), notices: fs.readFileSync(path.join(legal, 'OPEN_SOURCE_NOTICES.txt'), 'utf8') };
      }
      throw new Error('未知可视化操作');
    } catch (error) { throw new Error(this.vault.scrub(error.message), { cause: error }); }
  }
  async stop() { this.clearDemoTimers(); this.abort?.abort(); await this.engine.stop(); await this.bridge.stop(); }
}
module.exports = { VisualGateway, SELF_HEAL_MODES, DEFAULT_SELF_HEAL, normalizeSelfHealConfig };

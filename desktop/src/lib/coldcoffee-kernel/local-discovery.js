'use strict';

const http = require('node:http');
const { scrubText } = require('./wire-inspector');
const { compactContextPayload } = require('./model-capabilities');

const LOCAL_HYBRID_MODES = Object.freeze({
  OFF: 'off',
  CLOUD_FIRST_LOCAL_FALLBACK: 'cloud-first-local-fallback',
  LOCAL_FIRST_CLOUD_ESCALATE: 'local-first-cloud-escalate',
});

const DEFAULT_LOCAL_HYBRID_OPTIONS = Object.freeze({
  enabled: false,
  mode: LOCAL_HYBRID_MODES.CLOUD_FIRST_LOCAL_FALLBACK,
  maxContextTokens: 8192,
});

/**
 * Built-in strict 127.0.0.1-only passive local inference engine catalog.
 * NEVER scans LAN subnets, 0.0.0.0, or non-loopback hosts.
 */
const DEFAULT_LOCAL_ENGINE_SPECS = Object.freeze([
  Object.freeze({
    id: 'ollama',
    label: 'Ollama',
    host: '127.0.0.1',
    port: 11434,
    probePath: '/api/tags',
    chatPath: '/v1/chat/completions',
    isOllama: true,
  }),
  Object.freeze({
    id: 'lm-studio',
    label: 'LM Studio',
    host: '127.0.0.1',
    port: 1234,
    probePath: '/v1/models',
    chatPath: '/v1/chat/completions',
    isOllama: false,
  }),
  Object.freeze({
    id: 'llama-server',
    label: 'llama.cpp Server',
    host: '127.0.0.1',
    port: 8080,
    probePath: '/v1/models',
    chatPath: '/v1/chat/completions',
    isOllama: false,
  }),
  Object.freeze({
    id: 'vllm',
    label: 'vLLM Local',
    host: '127.0.0.1',
    port: 8000,
    probePath: '/v1/models',
    chatPath: '/v1/chat/completions',
    isOllama: false,
  }),
  Object.freeze({
    id: 'mlx-lm',
    label: 'MLX-LM Server',
    host: '127.0.0.1',
    port: 8081,
    probePath: '/v1/models',
    chatPath: '/v1/chat/completions',
    isOllama: false,
  }),
]);

function normalizeLocalHybridOptions(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_LOCAL_HYBRID_OPTIONS };
  }
  const modeRaw = String(raw.mode || DEFAULT_LOCAL_HYBRID_OPTIONS.mode).trim().toLowerCase();
  const mode = (
    modeRaw === LOCAL_HYBRID_MODES.OFF ||
    modeRaw === LOCAL_HYBRID_MODES.CLOUD_FIRST_LOCAL_FALLBACK ||
    modeRaw === LOCAL_HYBRID_MODES.LOCAL_FIRST_CLOUD_ESCALATE
  )
    ? modeRaw
    : DEFAULT_LOCAL_HYBRID_OPTIONS.mode;

  const ctxRaw = Number(raw.maxContextTokens);
  const maxContextTokens = Number.isFinite(ctxRaw) && ctxRaw > 0
    ? Math.max(1024, Math.min(131072, Math.floor(ctxRaw)))
    : DEFAULT_LOCAL_HYBRID_OPTIONS.maxContextTokens;

  return {
    enabled: Boolean(raw.enabled),
    mode,
    maxContextTokens,
  };
}

/**
 * Strict 127.0.0.1-only guard: blocks LAN IPs, 0.0.0.0, public hosts, and domain names.
 */
function isStrictLocalDiscoveryTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const host = String(target.host || '127.0.0.1').trim().toLowerCase();
  if (host !== '127.0.0.1') return false;
  const port = Number(target.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  const probePath = String(target.probePath || '/v1/models').trim();
  if (!probePath.startsWith('/') || probePath.includes('..') || /[\r\n]/.test(probePath)) return false;
  return true;
}

function parseDiscoveredModels(json) {
  if (!json || typeof json !== 'object') return [];
  const names = [];
  const seen = new Set();
  const add = (val) => {
    const clean = scrubText(String(val || '').trim()).slice(0, 96);
    if (!clean || seen.has(clean) || names.length >= 64) return;
    seen.add(clean);
    names.push(clean);
  };
  // Ollama /api/tags format: { models: [{ name, model }] }
  if (Array.isArray(json.models)) {
    for (const item of json.models) {
      if (typeof item === 'string') add(item);
      else if (item && typeof item === 'object') add(item.name || item.model || item.id);
    }
  }
  // OpenAI /v1/models format: { data: [{ id }] }
  if (Array.isArray(json.data)) {
    for (const item of json.data) {
      if (typeof item === 'string') add(item);
      else if (item && typeof item === 'object') add(item.id || item.name);
    }
  }
  return names;
}

function probeSingleLoopbackEngine(spec, { timeoutMs = 300, now = () => Date.now() } = {}) {
  const safeTimeout = Math.max(50, Math.min(1000, Math.floor(Number(timeoutMs) || 300)));
  if (!isStrictLocalDiscoveryTarget(spec)) {
    return Promise.resolve({
      id: scrubText(String(spec?.id || 'rejected')).slice(0, 40),
      label: scrubText(String(spec?.label || 'Rejected Target')).slice(0, 48),
      port: Number(spec?.port) || 0,
      status: 'offline',
      latencyMs: null,
      modelCount: 0,
      models: [],
      isOllama: Boolean(spec?.isOllama),
      rejectedNonLoopback: true,
    });
  }

  return new Promise((resolve) => {
    const startedMs = now();
    let settled = false;

    const finish = (entry) => {
      if (settled) return;
      settled = true;
      resolve(entry);
    };

    const offlineResult = () => ({
      id: scrubText(String(spec.id || `local-${spec.port}`)).slice(0, 40),
      label: scrubText(String(spec.label || spec.id || 'Local Engine')).slice(0, 48),
      port: spec.port,
      status: 'offline',
      latencyMs: null,
      modelCount: 0,
      models: [],
      isOllama: Boolean(spec.isOllama || String(spec.id || '').toLowerCase() === 'ollama'),
    });

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: spec.port,
        path: spec.probePath || '/v1/models',
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ColdCoffee-Native-Kernel/6.1.0',
        },
      },
      (res) => {
        const chunks = [];
        let bytes = 0;
        res.on('data', (c) => {
          if (bytes < 262144) {
            chunks.push(c);
            bytes += c.length;
          }
        });
        res.once('end', () => {
          clearTimeout(timer);
          if ((res.statusCode || 0) < 200 || (res.statusCode || 0) >= 300) {
            finish(offlineResult());
            return;
          }
          let parsed = null;
          try {
            parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          } catch {
            parsed = null;
          }
          const models = parseDiscoveredModels(parsed);
          finish({
            id: scrubText(String(spec.id || `local-${spec.port}`)).slice(0, 40),
            label: scrubText(String(spec.label || spec.id || 'Local Engine')).slice(0, 48),
            port: spec.port,
            status: 'online',
            latencyMs: Math.max(0, Math.round(now() - startedMs)),
            modelCount: models.length,
            models,
            isOllama: Boolean(spec.isOllama || String(spec.id || '').toLowerCase() === 'ollama'),
          });
        });
        res.once('error', () => {
          clearTimeout(timer);
          finish(offlineResult());
        });
      }
    );

    const timer = setTimeout(() => {
      if (!req.destroyed) req.destroy();
      finish(offlineResult());
    }, safeTimeout);
    if (typeof timer.unref === 'function') timer.unref();

    req.once('error', () => {
      clearTimeout(timer);
      finish(offlineResult());
    });
    req.end();
  });
}

/**
 * Prepares a cloud payload for local inference failover:
 * 1) Compacts conversation context to Math.floor(maxContextTokens * 0.85) to prevent local GPU OOM.
 * 2) Clamps Ollama options.num_ctx = maxContextTokens when targeting Ollama.
 * 3) Maps model name to an available discovered local model when needed.
 */
function preparePayloadForLocalFallback(body, protocol, { engine, maxContextTokens = 8192 } = {}) {
  const cap = Math.max(1024, Math.min(131072, Math.floor(Number(maxContextTokens) || 8192)));
  const targetBudgetTokens = Math.max(512, Math.floor(cap * 0.85));
  const compactRes = compactContextPayload(body, {
    protocol,
    targetBudgetTokens,
    forcePrune: true,
  });

  const nextPayload = compactRes.payload && typeof compactRes.payload === 'object'
    ? JSON.parse(JSON.stringify(compactRes.payload))
    : {};

  let compacted = Boolean(compactRes.compacted);
  let afterTokens = compactRes.afterTokens || 0;
  let savedTokens = compactRes.savedTokens || 0;

  // Hard ceiling guard for local GPUs: if a single oversized user/system message still exceeds 85% budget,
  // head+tail trim string content so a 200K cloud context can never OOM a local model.
  if (afterTokens > targetBudgetTokens && Array.isArray(nextPayload.messages)) {
    const maxTotalChars = targetBudgetTokens * 4;
    const perMsgMaxChars = Math.max(512, Math.floor(maxTotalChars / Math.max(1, nextPayload.messages.length)));
    let extraCharsSaved = 0;
    for (const msg of nextPayload.messages) {
      if (msg && typeof msg.content === 'string' && msg.content.length > perMsgMaxChars) {
        const half = Math.max(200, Math.floor((perMsgMaxChars - 48) / 2));
        const omitted = msg.content.length - half * 2;
        msg.content = `${msg.content.slice(0, half)}\n[...local-context-trimmed ${omitted} chars...]\n${msg.content.slice(-half)}`;
        extraCharsSaved += omitted;
      }
    }
    if (extraCharsSaved > 0) {
      const extraTok = Math.ceil(extraCharsSaved / 4);
      afterTokens = Math.max(1, afterTokens - extraTok);
      savedTokens += extraTok;
      compacted = true;
    }
  }

  const reqModel = String(nextPayload.model || '').trim();
  const discoveredModels = Array.isArray(engine?.models) ? engine.models : [];
  let localModel = reqModel;
  if (discoveredModels.length > 0 && !discoveredModels.includes(reqModel)) {
    localModel = discoveredModels[0];
    nextPayload.model = localModel;
  }

  let numCtxClamped = false;
  if (engine && (engine.isOllama || String(engine.id || '').toLowerCase() === 'ollama')) {
    const prevOpts = nextPayload.options && typeof nextPayload.options === 'object' ? { ...nextPayload.options } : {};
    prevOpts.num_ctx = cap;
    nextPayload.options = prevOpts;
    numCtxClamped = true;
  }

  const route = {
    id: `local:${engine.id}`,
    name: `${engine.label} (127.0.0.1:${engine.port})`,
    baseUrl: `http://127.0.0.1:${engine.port}`,
    apiKey: '',
    authHeader: '',
    authPrefix: null,
    protocol: 'openai-chat',
    models: ['*'],
    priority: 999,
    timeoutMs: 30000,
    connectTimeoutMs: 2000,
    headersTimeoutMs: 15000,
    firstContentTokenTimeoutMs: 25000,
    interChunkIdleTimeoutMs: 45000,
    contextBudgetTokens: cap,
    headers: {},
    enabled: true,
  };

  return {
    payload: nextPayload,
    compacted,
    beforeTokens: compactRes.beforeTokens || 0,
    afterTokens,
    savedTokens,
    targetBudgetTokens,
    numCtx: cap,
    numCtxClamped,
    localModel,
    route,
  };
}

class LocalInferenceDiscovery {
  constructor(options = {}) {
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.probeTimeoutMs = Math.max(50, Math.min(1000, Number(options.probeTimeoutMs) || 300));
    this.config = normalizeLocalHybridOptions(options.config || options.localHybrid);
    this._onProbed = typeof options.onProbed === 'function' ? options.onProbed : null;
    this._specs = Array.isArray(options.targets) && options.targets.length > 0
      ? options.targets.map((t) => ({ ...t }))
      : DEFAULT_LOCAL_ENGINE_SPECS.map((t) => ({ ...t }));

    this._engines = this._specs
      .filter((s) => isStrictLocalDiscoveryTarget(s))
      .map((s) => ({
        id: scrubText(String(s.id || `local-${s.port}`)).slice(0, 40),
        label: scrubText(String(s.label || s.id || 'Local Engine')).slice(0, 48),
        port: s.port,
        status: 'offline',
        latencyMs: null,
        modelCount: 0,
        models: [],
        isOllama: Boolean(s.isOllama || String(s.id || '').toLowerCase() === 'ollama'),
      }));
    this._lastProbeAtIso = null;
    this._hybridFallbacks = 0;
  }

  configure(patch = {}) {
    if (!patch || typeof patch !== 'object') return this.getState();
    this.config = normalizeLocalHybridOptions({ ...this.config, ...patch });
    if (Array.isArray(patch.targets) && patch.targets.length > 0) {
      this._specs = patch.targets.map((t) => ({ ...t }));
    }
    return this.getState();
  }

  getConfig() {
    return { ...this.config };
  }

  recordHybridFallback() {
    this._hybridFallbacks += 1;
    return this._hybridFallbacks;
  }

  async probeAll({ targets = null, timeoutMs = null } = {}) {
    const rawSpecs = Array.isArray(targets) && targets.length > 0 ? targets : this._specs;
    const validSpecs = [];
    let rejectedCount = 0;
    for (const s of rawSpecs) {
      if (isStrictLocalDiscoveryTarget(s)) {
        validSpecs.push(s);
      } else {
        rejectedCount += 1;
      }
    }

    const effectiveTimeout = timeoutMs !== null ? timeoutMs : this.probeTimeoutMs;
    const results = await Promise.all(
      validSpecs.map((spec) => probeSingleLoopbackEngine(spec, { timeoutMs: effectiveTimeout, now: this.now }))
    );

    this._engines = results;
    this._lastProbeAtIso = new Date(this.now()).toISOString();

    const state = this.getState();
    if (this._onProbed) {
      try {
        this._onProbed({
          onlineCount: state.onlineCount,
          totalModels: state.totalModels,
          rejectedNonLoopback: rejectedCount,
          engines: state.engines.map((e) => ({ id: e.id, port: e.port, status: e.status, modelCount: e.modelCount })),
        });
      } catch { /* ignore */ }
    }
    return {
      ok: true,
      rejectedNonLoopback: rejectedCount,
      localEngines: state,
    };
  }

  pickHealthyEngine(preferredModel = '') {
    const online = this._engines.filter((e) => e.status === 'online');
    if (online.length === 0) return null;
    if (preferredModel) {
      const exact = online.find((e) => e.models.includes(preferredModel));
      if (exact) return exact;
    }
    const withModels = online.find((e) => e.modelCount > 0);
    return withModels || online[0];
  }

  getState() {
    let onlineCount = 0;
    let totalModels = 0;
    const engines = this._engines.map((e) => {
      if (e.status === 'online') {
        onlineCount += 1;
        totalModels += e.modelCount || 0;
      }
      return {
        id: e.id,
        label: e.label,
        port: e.port,
        status: e.status === 'online' ? 'online' : 'offline',
        latencyMs: e.latencyMs,
        modelCount: e.modelCount || 0,
        models: Array.isArray(e.models) ? [...e.models] : [],
      };
    });

    return {
      enabled: Boolean(this.config.enabled),
      mode: this.config.mode,
      lastProbeAt: this._lastProbeAtIso,
      onlineCount,
      totalModels,
      hybridFallbacks: this._hybridFallbacks,
      engines,
    };
  }
}

module.exports = {
  LOCAL_HYBRID_MODES,
  DEFAULT_LOCAL_HYBRID_OPTIONS,
  DEFAULT_LOCAL_ENGINE_SPECS,
  normalizeLocalHybridOptions,
  isStrictLocalDiscoveryTarget,
  parseDiscoveredModels,
  probeSingleLoopbackEngine,
  preparePayloadForLocalFallback,
  LocalInferenceDiscovery,
};

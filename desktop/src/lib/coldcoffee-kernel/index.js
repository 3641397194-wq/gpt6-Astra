#!/usr/bin/env node
'use strict';

const { EventEmitter } = require('node:events');
const {
  STATES,
  FAILURE_CLASSES,
  DEFAULT_OPTIONS,
  DEFAULT_ESCALATION_POLICY,
  DEFAULT_ADAPTIVE_SLO_TUNER,
  RETRYABLE_STATUS_CODES,
  MAX_RATE_LIMIT_DELAY_MS,
  parseGoDurationMs,
  parseResetDelayMs,
  parseRetryAfterMs,
  parseRateLimitHeaders,
  normalizeEscalationPolicy,
  normalizeAdaptiveSloTuner,
  evaluateCascadeComplexity,
  classifyFailure,
  isRetryableStatus,
  isRetryableNetworkError,
  matchesRouteModel,
  CircuitBreaker,
} = require('./circuit-breaker');
const {
  SENSITIVE_HEADER_NAMES,
  BUILTIN_SKILL_CATALOG,
  ANOMALY_TYPES,
  REFUSAL_PATTERNS,
  CACHE_SAVINGS_WEIGHTS,
  scrubText,
  scrubValue,
  scrubHeaders,
  redactUrl,
  estimateTokens,
  detectProtocol,
  detectClient,
  resolveUsageProvider,
  repairToolCallJson,
  createStreamLoopDetector,
  createToolDoomLoopDetector,
  computeSpliceOverlap,
  validateJsonSchema,
  coerceToJsonSchema,
  formatSchemaErrorsCompact,
  classifyMcpServer,
  classifyFileAction,
  extractTargetPath,
  extractExplicitSkills,
  matchActiveSkills,
  inspectRequest,
  detectResponseAnomaly,
  createResponseAnomalyDetector,
  createStreamTap,
  inspectJsonResponse,
} = require('./wire-inspector');
const {
  PHASES,
  DEFAULT_MCP_SERVERS,
  TELEMETRY_EVENT_TYPES,
  MEMO_MAX_ENTRY_BYTES,
  computeTenantMemoKey,
  ResponseMemoCache,
  SessionScheduler,
} = require('./session-scheduler');
const {
  KERNEL_NAME,
  KERNEL_VERSION,
  SUPPORTED_PROXY_PATHS,
  DEFAULT_SELF_HEAL_OPTIONS,
  DEFAULT_WATCHDOG_OPTIONS,
  DEFAULT_HEDGING_OPTIONS,
  SELF_HEAL_STRATEGIES,
  SELF_HEAL_ENGINEERING_CONTRACT,
  isLoopbackHost,
  normalizeRoute,
  normalizeSelfHealOptions,
  normalizeWatchdogOptions,
  normalizeHedgingOptions,
  evaluateMemoEligibility,
  buildUpstreamUrl,
  translateRequestPayload,
  translateJsonResponsePayload,
  createSseProtocolTranslator,
  applyEngineeringReframe,
  applyLoopBreakReframe,
  buildContinuationRequestPayload,
  supportsSamplingParams,
  repairJsonResponseToolCalls,
  captureRequestMetadataSnapshot,
  buildScrubbedTransformDiff,
  ProtocolRouter,
} = require('./protocol-router');
const {
  MODEL_FAMILIES,
  STARVATION_CONCISE_NUDGE,
  THINKING_RUNAWAY_NUDGE,
  DEFAULT_TOOL_SCHEMA_MINIFIER,
  DEFAULT_REASONING_GUARD,
  normalizeToolSchemaMinifier,
  normalizeReasoningGuard,
  resolveModelCapabilities,
  clampAnthropicCacheControl,
  applyAnthropicAutoCacheBreakpoints,
  extractStructuredOutputSchema,
  computeSchemaDepth,
  normalizeStructuredOutputSchema,
  minifyToolDefinitions,
  detectMediaTypeFromBase64,
  normalizeMultimodalPayload,
  stripCacheControlRecursive,
  isEncryptedReasoningError,
  stripEncryptedReasoning,
  normalizeGeminiContentlessCandidate,
  normalizeRequestForModel,
  applyReasoningStarvationRecovery,
  applyThinkingRunawayRecovery,
  sanitizeToolPairing,
  compactContextPayload,
} = require('./model-capabilities');
const {
  OTLP_SERVICE_NAME,
  OTLP_SCHEMA_VERSION,
  MAX_PULL_SPANS,
  DEFAULT_OTLP_EXPORTER_OPTIONS,
  generateTraceId,
  generateSpanId,
  parseTraceparent,
  resolveTraceContext,
  isStrictLoopbackHost,
  isOtlpEndpointAllowed,
  normalizeOtlpExporterOptions,
  buildOtlpSpan,
  buildOtlpExportPayload,
  OtlpTraceExporter,
} = require('./otlp-exporter');
const {
  BUDGET_EXCEED_ACTIONS,
  DEFAULT_BUDGET_GUARD_OPTIONS,
  REFERENCE_MODEL_PRICING,
  normalizeBudgetGuardOptions,
  resolveModelPricing,
  estimateUsageCostUsd,
  applyBudgetDowngradeToPayload,
  SessionBudgetGovernor,
} = require('./budget-guard');
const {
  EGRESS_MODES,
  DEFAULT_EGRESS_GUARD_OPTIONS,
  EGRESS_SECRET_RULES,
  computeShannonEntropy,
  isAllowlistedSecret,
  normalizeEgressGuardOptions,
  inspectAndGuardEgressPayload,
  unmaskText,
  createStreamingUnmasker,
  createSseStreamingUnmasker,
} = require('./egress-guard');
const {
  CHAOS_FAULT_VECTORS,
  DEFAULT_BATTERY_VECTORS,
  DEFAULT_CHAOS_ENGINE_OPTIONS,
  MAX_RECENT_DRILLS,
  createMulberry32,
  normalizeChaosEngineOptions,
  computeResilienceGrade,
  ChaosSimEngine,
} = require('./chaos-engine');
const {
  PLUGIN_FAIL_POLICIES,
  PLUGIN_HOOK_NAMES,
  DEFAULT_PLUGIN_TIMEOUT_MS,
  MIN_PLUGIN_TIMEOUT_MS,
  MAX_PLUGIN_TIMEOUT_MS,
  normalizePluginDefinition,
  sanitizePluginHeaders,
  createBuiltinPlugins,
  MiddlewarePipeline,
} = require('./middleware-pipeline');
const {
  OFFICIAL_RELAY_DOMAIN,
  DEFAULT_LOCAL_SKILLS_COUNT,
  OFFICIAL_TOKEN_SAVED_PCT,
  FLAGSHIP_LINE_SPECS,
  detectColdCoffeeRelay,
  classifyRelayLine,
  groupRelayModels,
  ColdCoffeeRelayLink,
} = require('./relay-link');
const {
  SUPPORTED_REALTIME_PATHS,
  isSupportedRealtimePath,
  computeWebSocketAccept,
  validateRealtimeUpgradeHeaders,
  stripInsecureSubprotocols,
  createRfc6455FrameTap,
  RealtimeWebSocketProxy,
} = require('./realtime-proxy');
const {
  LOCAL_HYBRID_MODES,
  DEFAULT_LOCAL_HYBRID_OPTIONS,
  DEFAULT_LOCAL_ENGINE_SPECS,
  normalizeLocalHybridOptions,
  isStrictLocalDiscoveryTarget,
  parseDiscoveredModels,
  probeSingleLoopbackEngine,
  preparePayloadForLocalFallback,
  LocalInferenceDiscovery,
} = require('./local-discovery');

class ColdCoffeeKernel extends EventEmitter {
  constructor(options = {}) {
    super();
    const now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.circuitBreaker = new CircuitBreaker({
      failureThreshold: options.failureThreshold ?? options.circuitBreaker?.failureThreshold,
      cooldownMs: options.cooldownMs ?? options.circuitBreaker?.cooldownMs,
      ewmaAlpha: options.ewmaAlpha ?? options.circuitBreaker?.ewmaAlpha,
      halfOpenSuccessThreshold: options.halfOpenSuccessThreshold ?? options.circuitBreaker?.halfOpenSuccessThreshold,
      maxHalfOpenProbes: options.maxHalfOpenProbes ?? options.circuitBreaker?.maxHalfOpenProbes,
      maxRecentOutcomes: options.maxRecentOutcomes ?? options.circuitBreaker?.maxRecentOutcomes,
      hedgeBudgetRefill: options.hedgeBudgetRefill ?? options.circuitBreaker?.hedgeBudgetRefill,
      hedgeBudgetBurst: options.hedgeBudgetBurst ?? options.circuitBreaker?.hedgeBudgetBurst,
      hedgeBudgetCost: options.hedgeBudgetCost ?? options.circuitBreaker?.hedgeBudgetCost,
      now,
    });
    this.scheduler = new SessionScheduler({
      maxEvents: options.maxEvents ?? options.scheduler?.maxEvents,
      maxSessions: options.maxSessions ?? options.scheduler?.maxSessions,
      maxThroughputSamples: options.maxThroughputSamples ?? options.scheduler?.maxThroughputSamples,
      maxTtftSamples: options.maxTtftSamples ?? options.scheduler?.maxTtftSamples,
      chunkEventMinIntervalMs: options.chunkEventMinIntervalMs ?? options.scheduler?.chunkEventMinIntervalMs,
      now,
    });
    this.relayLink = new ColdCoffeeRelayLink({
      localSkillsCount: options.localSkillsCount ?? options.relayLink?.localSkillsCount,
      now,
      onEvent: (type, payload) => {
        this.scheduler.emitKernelEvent(type, payload);
      },
    });
    this.router = new ProtocolRouter({
      circuitBreaker: this.circuitBreaker,
      scheduler: this.scheduler,
      relayLink: this.relayLink,
      routes: options.routes || [],
      host: options.host || '127.0.0.1',
      port: options.port ?? 0,
      allowRemoteBind: Boolean(options.allowRemoteBind),
      heartbeatMs: options.heartbeatMs ?? 15000,
      maxBodyBytes: options.maxBodyBytes ?? 16 * 1024 * 1024,
      selfHeal: options.selfHeal,
      watchdog: options.watchdog,
      hedging: options.hedging,
      plugins: options.plugins,
      disableBuiltinPlugins: Boolean(options.disableBuiltinPlugins),
      localTargets: options.localTargets ?? options.localDiscoveryTargets ?? null,
      localProbeTimeoutMs: options.localProbeTimeoutMs ?? 300,
      realtimeConnectTimeoutMs: options.realtimeConnectTimeoutMs ?? 5000,
      now,
    });
    if (this.router._routes.length > 0) {
      this.relayLink.syncFromRoutes(this.router._routes);
    }

    this._relayEvent = (event) => {
      this.emit('event', event);
      if (event && event.type) {
        this.emit(event.type, event);
      }
    };
    this.scheduler.on('event', this._relayEvent);
  }

  get version() {
    return KERNEL_VERSION;
  }

  get name() {
    return KERNEL_NAME;
  }

  get running() {
    return this.router.running;
  }

  get url() {
    return this.router.url;
  }

  get host() {
    return this.router.getKernelMeta().host;
  }

  get port() {
    return this.router.getKernelMeta().port;
  }

  async start(options = {}) {
    return this.router.start(options);
  }

  async stop() {
    return this.router.stop();
  }

  setRoutes(routes) {
    const pub = this.router.setRoutes(routes);
    this.relayLink.syncFromRoutes(this.router._routes);
    return pub;
  }

  getRoutes() {
    return this.router.getPublicRoutes();
  }

  getSelfHeal() {
    return this.router.getSelfHeal();
  }

  setSelfHeal(patch) {
    return this.router.setSelfHeal(patch);
  }

  getBudget() {
    return this.router.getBudget();
  }

  setBudget(patch = {}) {
    return this.router.setBudget(patch);
  }

  getChaos() {
    return this.router.getChaos();
  }

  async runChaos(payload = {}) {
    return this.router.runChaos(payload);
  }

  use(pluginDef) {
    return this.router.use(pluginDef);
  }

  getPlugins() {
    return this.router.getPlugins();
  }

  setPlugin(patch = {}) {
    return this.router.setPlugin(patch);
  }

  getLocalEngines() {
    return this.router.getLocalEngines();
  }

  async probeLocalEngines(options = {}) {
    return this.router.probeLocalEngines(options);
  }

  exportOtlp(options = {}) {
    return this.router.exportOtlp(options);
  }

  async flushOtlp() {
    return this.router.flushOtlp();
  }

  relayStatus() {
    return this.relayLink.relayStatus();
  }

  async probeRelay(options = {}) {
    const opts = options && typeof options === 'object' ? { ...options } : {};
    if (!opts.baseUrl) {
      const enabled = this.router._routes.filter((r) => r.enabled);
      const preferred =
        enabled.find((r) => detectColdCoffeeRelay(r.baseUrl).isOfficial) ||
        enabled[0] ||
        null;
      if (preferred) {
        opts.baseUrl = preferred.baseUrl;
        if (opts.apiKey === undefined && preferred.apiKey) {
          opts.apiKey = preferred.apiKey;
        }
      }
    }
    return this.relayLink.probeRelay(opts);
  }

  switchRelayModel(modelIdOrPayload, opts = {}) {
    if (modelIdOrPayload && typeof modelIdOrPayload === 'object') {
      return this.relayLink.switchRelayModel(
        modelIdOrPayload.modelId || modelIdOrPayload.model || '',
        { lineId: modelIdOrPayload.lineId || '' }
      );
    }
    return this.relayLink.switchRelayModel(modelIdOrPayload, opts);
  }

  switchModel(modelIdOrPayload, opts = {}) {
    return this.switchRelayModel(modelIdOrPayload, opts);
  }

  status() {
    return this.router.getStatus();
  }

  snapshot() {
    return this.router.getSnapshot();
  }

  resetCircuits(routeId) {
    if (routeId) {
      this.circuitBreaker.reset(routeId);
    } else {
      this.circuitBreaker.resetAll();
    }
    return this.circuitBreaker.snapshot(this.router._routes);
  }

  onEvent(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('onEvent listener must be a function');
    }
    this.on('event', listener);
    return () => {
      this.removeListener('event', listener);
    };
  }
}

function createColdCoffeeKernel(options = {}) {
  return new ColdCoffeeKernel(options);
}

function parseCliArgs(argv, env = process.env) {
  let host = env.COLDCOFFEE_KERNEL_HOST || '127.0.0.1';
  let port = Number(env.COLDCOFFEE_KERNEL_PORT || 0);
  let routes = [];

  if (env.COLDCOFFEE_KERNEL_ROUTES) {
    routes = JSON.parse(env.COLDCOFFEE_KERNEL_ROUTES);
  }

  for (const arg of argv) {
    if (arg.startsWith('--host=')) {
      host = arg.slice(7);
    } else if (arg.startsWith('--port=')) {
      port = Number(arg.slice(7));
    } else if (arg.startsWith('--routes-json=')) {
      routes = JSON.parse(arg.slice(14));
    }
  }

  return {
    host,
    port: Number.isInteger(port) && port >= 0 ? port : 0,
    routes: Array.isArray(routes) ? routes : [],
  };
}

if (require.main === module) {
  const cfg = parseCliArgs(process.argv.slice(2), process.env);
  const kernel = createColdCoffeeKernel({
    host: cfg.host,
    port: cfg.port,
    routes: cfg.routes,
  });

  kernel.start().then((info) => {
    process.stdout.write(
      `[ColdCoffee Native Kernel v${info.version}] listening on ${info.url} (routes=${kernel.getRoutes().length})\n`
    );
  }).catch((err) => {
    process.stderr.write(`[ColdCoffee Native Kernel] startup failed: ${scrubText(err.message)}\n`);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await kernel.stop();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

module.exports = {
  KERNEL_NAME,
  KERNEL_VERSION,
  SUPPORTED_PROXY_PATHS,
  DEFAULT_SELF_HEAL_OPTIONS,
  DEFAULT_WATCHDOG_OPTIONS,
  DEFAULT_HEDGING_OPTIONS,
  SELF_HEAL_STRATEGIES,
  SELF_HEAL_ENGINEERING_CONTRACT,
  MODEL_FAMILIES,
  STARVATION_CONCISE_NUDGE,
  THINKING_RUNAWAY_NUDGE,
  DEFAULT_TOOL_SCHEMA_MINIFIER,
  DEFAULT_REASONING_GUARD,
  OTLP_SERVICE_NAME,
  OTLP_SCHEMA_VERSION,
  MAX_PULL_SPANS,
  DEFAULT_OTLP_EXPORTER_OPTIONS,
  BUDGET_EXCEED_ACTIONS,
  DEFAULT_BUDGET_GUARD_OPTIONS,
  REFERENCE_MODEL_PRICING,
  EGRESS_MODES,
  DEFAULT_EGRESS_GUARD_OPTIONS,
  EGRESS_SECRET_RULES,
  CHAOS_FAULT_VECTORS,
  DEFAULT_BATTERY_VECTORS,
  DEFAULT_CHAOS_ENGINE_OPTIONS,
  MAX_RECENT_DRILLS,
  PLUGIN_FAIL_POLICIES,
  PLUGIN_HOOK_NAMES,
  DEFAULT_PLUGIN_TIMEOUT_MS,
  MIN_PLUGIN_TIMEOUT_MS,
  MAX_PLUGIN_TIMEOUT_MS,
  SUPPORTED_REALTIME_PATHS,
  LOCAL_HYBRID_MODES,
  DEFAULT_LOCAL_HYBRID_OPTIONS,
  DEFAULT_LOCAL_ENGINE_SPECS,
  STATES,
  FAILURE_CLASSES,
  DEFAULT_OPTIONS,
  DEFAULT_ESCALATION_POLICY,
  DEFAULT_ADAPTIVE_SLO_TUNER,
  RETRYABLE_STATUS_CODES,
  MAX_RATE_LIMIT_DELAY_MS,
  PHASES,
  DEFAULT_MCP_SERVERS,
  TELEMETRY_EVENT_TYPES,
  MEMO_MAX_ENTRY_BYTES,
  SENSITIVE_HEADER_NAMES,
  BUILTIN_SKILL_CATALOG,
  ANOMALY_TYPES,
  REFUSAL_PATTERNS,
  CACHE_SAVINGS_WEIGHTS,
  ColdCoffeeKernel,
  createColdCoffeeKernel,
  CircuitBreaker,
  SessionScheduler,
  ResponseMemoCache,
  OtlpTraceExporter,
  SessionBudgetGovernor,
  ChaosSimEngine,
  MiddlewarePipeline,
  RealtimeWebSocketProxy,
  LocalInferenceDiscovery,
  ProtocolRouter,
  ColdCoffeeRelayLink,
  OFFICIAL_RELAY_DOMAIN,
  DEFAULT_LOCAL_SKILLS_COUNT,
  OFFICIAL_TOKEN_SAVED_PCT,
  FLAGSHIP_LINE_SPECS,
  detectColdCoffeeRelay,
  classifyRelayLine,
  groupRelayModels,
  parseGoDurationMs,
  parseResetDelayMs,
  parseRetryAfterMs,
  parseRateLimitHeaders,
  normalizeEscalationPolicy,
  normalizeAdaptiveSloTuner,
  evaluateCascadeComplexity,
  computeTenantMemoKey,
  evaluateMemoEligibility,
  classifyFailure,
  isRetryableStatus,
  isRetryableNetworkError,
  matchesRouteModel,
  isLoopbackHost,
  normalizeRoute,
  normalizeSelfHealOptions,
  normalizeWatchdogOptions,
  normalizeHedgingOptions,
  buildUpstreamUrl,
  translateRequestPayload,
  translateJsonResponsePayload,
  createSseProtocolTranslator,
  applyEngineeringReframe,
  applyLoopBreakReframe,
  buildContinuationRequestPayload,
  supportsSamplingParams,
  repairJsonResponseToolCalls,
  captureRequestMetadataSnapshot,
  buildScrubbedTransformDiff,
  normalizeBudgetGuardOptions,
  resolveModelPricing,
  estimateUsageCostUsd,
  applyBudgetDowngradeToPayload,
  computeShannonEntropy,
  isAllowlistedSecret,
  normalizeEgressGuardOptions,
  inspectAndGuardEgressPayload,
  unmaskText,
  createStreamingUnmasker,
  createSseStreamingUnmasker,
  createMulberry32,
  normalizeChaosEngineOptions,
  computeResilienceGrade,
  normalizePluginDefinition,
  sanitizePluginHeaders,
  createBuiltinPlugins,
  isSupportedRealtimePath,
  computeWebSocketAccept,
  validateRealtimeUpgradeHeaders,
  stripInsecureSubprotocols,
  createRfc6455FrameTap,
  normalizeLocalHybridOptions,
  isStrictLocalDiscoveryTarget,
  parseDiscoveredModels,
  probeSingleLoopbackEngine,
  preparePayloadForLocalFallback,
  resolveModelCapabilities,
  normalizeToolSchemaMinifier,
  normalizeReasoningGuard,
  clampAnthropicCacheControl,
  applyAnthropicAutoCacheBreakpoints,
  extractStructuredOutputSchema,
  computeSchemaDepth,
  normalizeStructuredOutputSchema,
  minifyToolDefinitions,
  detectMediaTypeFromBase64,
  normalizeMultimodalPayload,
  stripCacheControlRecursive,
  isEncryptedReasoningError,
  stripEncryptedReasoning,
  normalizeGeminiContentlessCandidate,
  normalizeRequestForModel,
  applyReasoningStarvationRecovery,
  applyThinkingRunawayRecovery,
  sanitizeToolPairing,
  compactContextPayload,
  generateTraceId,
  generateSpanId,
  parseTraceparent,
  resolveTraceContext,
  isStrictLoopbackHost,
  isOtlpEndpointAllowed,
  normalizeOtlpExporterOptions,
  buildOtlpSpan,
  buildOtlpExportPayload,
  scrubText,
  scrubValue,
  scrubHeaders,
  redactUrl,
  estimateTokens,
  detectProtocol,
  detectClient,
  resolveUsageProvider,
  repairToolCallJson,
  createStreamLoopDetector,
  createToolDoomLoopDetector,
  computeSpliceOverlap,
  validateJsonSchema,
  coerceToJsonSchema,
  formatSchemaErrorsCompact,
  classifyMcpServer,
  classifyFileAction,
  extractTargetPath,
  extractExplicitSkills,
  matchActiveSkills,
  inspectRequest,
  detectResponseAnomaly,
  createResponseAnomalyDetector,
  createStreamTap,
  inspectJsonResponse,
};

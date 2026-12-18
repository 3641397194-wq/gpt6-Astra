const { app, BrowserWindow, ipcMain, shell, dialog, net, safeStorage, screen, nativeImage } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { ACTIVATION_WORD, CONTROL_WORD, APP_TITLE, PROFILES, SEATS, CHANNELS, activate } = require("./lib/prompt-engine");
const workbenchCore = require("./shared/workbench-core");
const geminiSeat = require("./lib/gemini-seat");
const seatRuntime = require("./lib/seat-runtime");
const { SeatTransactions } = require("./lib/seat-transactions");
const seatTransactions = new SeatTransactions();
const { ActivationGate } = require("./lib/activation-gate");
const activationGate = new ActivationGate();
const { detectDirectory } = require("./lib/detect-directory");
const localAgentSkills = require("./lib/local-agent-skills");
let grokMemory;
function getGrokMemory() {
  if (!grokMemory) {
    const { GrokMemoryController } = require("./lib/grok-memory/controller");
    const { GrokMemoryClient, createRpc } = require("./lib/grok-memory/protocol");
    grokMemory = new GrokMemoryController({
      // Electron's network stack honors existing system proxy settings.
      client: new GrokMemoryClient({ rpc: createRpc({ fetchImpl: (url, options) => net.fetch(url, options) }) }),
      preset: () => require("./lib/seat-packs").activationReply(),
    });
  }
  return grokMemory;
}
const beginner = require("./lib/beginner-install");
const idaToolbox = require("./lib/ida-toolbox");
const idaMcp = require("./lib/ida-mcp");
const { WorkflowEngine, planWorkflow, healthCheckTools } = require("./lib/workflow");
const { RelayAdapter } = require("./lib/relay-adapter");
const relayAdapter = new RelayAdapter();
let visualGateway;
function getVisualGateway() {
  if (!visualGateway) {
    const { VisualGateway } = require('./lib/visual-gateway/controller');
    const fixtureHome = process.env.COLDCOFFEE_GATEWAY_TEST_HOME;
    visualGateway = new VisualGateway({
      directory: fixtureHome || path.join(app.getPath('userData'), 'visual-gateway'),
      resources: app.isPackaged ? path.join(process.resourcesPath, 'magpie') : path.join(__dirname, '..', 'resources', 'magpie'),
      storage: safeStorage,
      fetchImpl: (url, options) => net.fetch(url, options),
      ...(fixtureHome ? { home: path.join(fixtureHome, 'customer'), env: {}, port: 0 } : {}),
      getKernel: () => coldCoffeeKernel,
      emit: event => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('coldbrew:gateway-event', event); },
    });
  }
  return visualGateway;
}
const KERNEL_SELF_HEAL_MODES = new Set(["off", "passive", "balanced", "aggressive", "auto"]);
const KERNEL_DEMO_SCENARIOS = new Set([
  "refusal-heal",
  "protocol-fallback",
  "latency-spike",
  "reasoning-starvation",
  "context-compact",
  "hedge-race",
  "tool-json-repair",
  "loop-break",
  "stream-continue",
  "headroom-low",
  "schema-heal",
  "cascade-escalate",
  "memo-coalesce",
  "media-repair",
  "slo-tuner",
  "thinking-guard",
  "tool-minify",
  "otlp-export",
  "egress-dlp",
  "budget-guard",
  "chaos-battery",
  "plugin-pipeline",
  "realtime-voice",
  "local-hybrid",
  "full-cycle",
  "reset",
]);
const KERNEL_TRACE_FILTER_GROUPS = Object.freeze({
  heal: new Set(["refusal_detected", "self_heal_started", "self_heal_succeeded", "self_heal_exhausted", "reasoning_starvation_healed"]),
  fallback: new Set(["protocol_fallback", "route_failover", "circuit_open", "circuit_half_open", "circuit_closed", "model_normalized"]),
  compact: new Set(["context_compacted"]),
  hedge: new Set(["hedge_won", "hedge_cancelled"]),
  tool: new Set(["tool_json_repaired", "tool_call", "mcp_tool"]),
  loop: new Set(["loop_detected", "loop_broken"]),
  continue: new Set(["stream_continued"]),
  headroom: new Set(["headroom_low"]),
  schema: new Set(["schema_validation_failed", "schema_healed"]),
  cascade: new Set(["cascade_escalated", "cascade_budget_warn"]),
  memo: new Set(["cache_memo_hit", "request_coalesced"]),
  media: new Set(["multimodal_repaired"]),
  slo: new Set(["slo_tuner_adjusted"]),
  otlp: new Set(["otlp_batch_exported"]),
  thinking: new Set(["thinking_runaway_stopped"]),
  minify: new Set(["tool_schema_minified"]),
  dlp: new Set(["egress_secret_detected"]),
  budget: new Set(["budget_warning", "budget_downgraded", "budget_exceeded"]),
  chaos: new Set(["chaos_fault_injected", "chaos_drill_completed"]),
  plugins: new Set(["plugin_short_circuit", "plugin_error", "plugin_toggled"]),
  realtime: new Set(["realtime_connected", "realtime_closed", "realtime_cswsh_blocked"]),
  local: new Set(["local_engines_probed", "hybrid_local_fallback"]),
});
const DEFAULT_KERNEL_ESCALATION_POLICY = Object.freeze({
  enabled: false,
  fastRouteIds: Object.freeze([]),
  frontierRouteIds: Object.freeze([]),
  maxEscalationRatio: 0.3,
  complexityInputTokens: 6000,
  complexityToolCount: 6,
});
const DEFAULT_KERNEL_SLO_TUNER = Object.freeze({
  enabled: false,
  minBufferMs: 250,
  maxBufferMs: 900,
  minHedgeMs: 800,
  maxHedgeMs: 5000,
  cleanStreakTarget: 10,
});
const DEFAULT_KERNEL_TOOL_MINIFIER = Object.freeze({
  enabled: false,
  maxDescChars: 240,
});
const DEFAULT_KERNEL_REASONING_GUARD = Object.freeze({
  enabled: true,
  maxThinkingTokens: 8192,
  maxThinkingMs: 45000,
  enableThinkingLoopBreak: true,
});
const DEFAULT_KERNEL_OTLP_EXPORTER = Object.freeze({
  enabled: false,
  endpoint: "http://127.0.0.1:4318/v1/traces",
  batchSize: 32,
  flushIntervalMs: 5000,
  maxQueueSpans: 512,
  timeoutMs: 3000,
  allowRemoteEndpoint: false,
});
const KERNEL_BUDGET_ACTIONS = new Set(["warn", "downgrade", "block"]);
const KERNEL_EGRESS_MODES = new Set(["audit", "redact", "block"]);
const DEFAULT_KERNEL_BUDGET_GUARD = Object.freeze({
  enabled: false,
  maxUsdPerSession: 2.0,
  maxTokensPerSession: 250000,
  warnAtRatio: 0.8,
  onExceed: "warn",
  downgradeModel: "",
  downgradeEffort: "low",
  windowMs: 3600000,
});
const DEFAULT_KERNEL_EGRESS_GUARD = Object.freeze({
  enabled: false,
  mode: "audit",
  entropyThreshold: 4.2,
  reversibleUnmask: false,
});
const KERNEL_CHAOS_VECTORS = new Set([
  "refusal_burst",
  "reasoning_starvation",
  "loop_chanting",
  "midstream_cutoff",
  "malformed_tool_json",
  "schema_violation",
  "rate_limit_429_storm",
  "latency_jitter",
]);
const KERNEL_CHAOS_ACTIONS = new Set(["arm", "disarm", "run_battery", "reset"]);
const KERNEL_PLUGIN_FAIL_POLICIES = new Set(["open", "closed"]);
const KERNEL_LOCAL_HYBRID_MODES = new Set(["off", "cloud-first-local-fallback", "local-first-cloud-escalate"]);
const DEFAULT_KERNEL_LOCAL_HYBRID = Object.freeze({
  enabled: false,
  mode: "cloud-first-local-fallback",
  maxContextTokens: 8192,
});
const DEFAULT_KERNEL_CHAOS_ENGINE = Object.freeze({
  enabled: false,
  vectors: Object.freeze([]),
  maxFaultCount: 20,
  ttlMs: 60000,
  seed: 0xC0FFEE59,
});
const DIAGNOSTICS_SENSITIVE_KEY_RE = /^(?:authorization|proxy[-_]?authorization|x[-_]?api[-_]?key|api[-_]?key|apikey|auth[-_]?token|access[-_]?token|refresh[-_]?token|secret|client[-_]?secret|private[-_]?key|password|passwd|cookie|set[-_]?cookie|bearer|session[-_]?token|credential|webkey|token)$/i;
const kernelDemoTimers = new Set();
let kernelSelfHealState = {
  enabled: true,
  mode: "balanced",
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
  escalationPolicy: DEFAULT_KERNEL_ESCALATION_POLICY,
  enableMemoCache: true,
  enableCoalescing: true,
  memoTtlMs: 300000,
  memoMaxEntries: 128,
  memoMaxBytes: 8388608,
  enableMultimodalNormalize: true,
  adaptiveSloTuner: DEFAULT_KERNEL_SLO_TUNER,
  toolSchemaMinifier: DEFAULT_KERNEL_TOOL_MINIFIER,
  reasoningGuard: DEFAULT_KERNEL_REASONING_GUARD,
  otlpExporter: DEFAULT_KERNEL_OTLP_EXPORTER,
  budgetGuard: DEFAULT_KERNEL_BUDGET_GUARD,
  egressGuard: DEFAULT_KERNEL_EGRESS_GUARD,
  chaosEngine: DEFAULT_KERNEL_CHAOS_ENGINE,
  localHybrid: DEFAULT_KERNEL_LOCAL_HYBRID,
  autoCacheBreakpoints: false,
  contextBudgetTokens: 24000,
};
function inferKernelSelfHealMode(cfg) {
  if (!cfg.enabled) return "off";
  if (!cfg.enableReframing) return "passive";
  if (cfg.maxHealAttempts >= 4 || cfg.bufferChars >= 320) return "aggressive";
  return "balanced";
}
function normalizeKernelSelfHeal(patch, fallback = kernelSelfHealState) {
  const base = fallback && typeof fallback === "object" ? { ...kernelSelfHealState, ...fallback } : { ...kernelSelfHealState };
  const src = patch && typeof patch === "object" ? patch : {};
  const explicitMode = typeof src.mode === "string" && KERNEL_SELF_HEAL_MODES.has(src.mode.trim().toLowerCase())
    ? src.mode.trim().toLowerCase()
    : null;
  const clamp = (v, lo, hi, d) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d;
  };
  let enabled = typeof src.enabled === "boolean" ? src.enabled : Boolean(base.enabled);
  let bufferChars = clamp(src.bufferChars ?? base.bufferChars, 16, 4096, 240);
  let bufferMaxMs = clamp(src.bufferMaxMs ?? base.bufferMaxMs, 20, 10000, 900);
  const maxBufferBytes = clamp(src.maxBufferBytes ?? base.maxBufferBytes, 4096, 1024 * 1024, 256 * 1024);
  let maxHealAttempts = clamp(src.maxHealAttempts ?? src.maxRetries ?? base.maxHealAttempts, 1, 6, 3);
  let enableReframing = typeof src.enableReframing === "boolean" ? src.enableReframing : Boolean(base.enableReframing);
  let enableProtocolFallback = typeof src.enableProtocolFallback === "boolean"
    ? src.enableProtocolFallback
    : (typeof src.crossProtocolFallback === "boolean" ? src.crossProtocolFallback : Boolean(base.enableProtocolFallback));
  let enableRouteFailover = typeof src.enableRouteFailover === "boolean" ? src.enableRouteFailover : Boolean(base.enableRouteFailover);
  const enableModelNormalization = typeof src.enableModelNormalization === "boolean"
    ? src.enableModelNormalization
    : base.enableModelNormalization !== false;
  const enableContextCompaction = typeof src.enableContextCompaction === "boolean"
    ? src.enableContextCompaction
    : base.enableContextCompaction !== false;
  const enableReasoningStarvationHeal = typeof src.enableReasoningStarvationHeal === "boolean"
    ? src.enableReasoningStarvationHeal
    : base.enableReasoningStarvationHeal !== false;
  const enableEncryptedReasoningFailSoft = typeof src.enableEncryptedReasoningFailSoft === "boolean"
    ? src.enableEncryptedReasoningFailSoft
    : base.enableEncryptedReasoningFailSoft !== false;
  const enableToolJsonRepair = typeof src.enableToolJsonRepair === "boolean"
    ? src.enableToolJsonRepair
    : base.enableToolJsonRepair !== false;
  const enableLoopBreaker = typeof src.enableLoopBreaker === "boolean"
    ? src.enableLoopBreaker
    : base.enableLoopBreaker !== false;
  const enableAutoContinue = typeof src.enableAutoContinue === "boolean"
    ? src.enableAutoContinue
    : base.enableAutoContinue !== false;
  const maxContinuations = clamp(src.maxContinuations ?? base.maxContinuations, 0, 2, 2);
  const enableSchemaHealing = typeof src.enableSchemaHealing === "boolean"
    ? src.enableSchemaHealing
    : base.enableSchemaHealing !== false;
  const maxSchemaRetries = clamp(src.maxSchemaRetries ?? base.maxSchemaRetries, 0, 2, 1);
  const escBase = base.escalationPolicy && typeof base.escalationPolicy === "object"
    ? { ...DEFAULT_KERNEL_ESCALATION_POLICY, ...base.escalationPolicy }
    : { ...DEFAULT_KERNEL_ESCALATION_POLICY };
  const escSrc = src.escalationPolicy && typeof src.escalationPolicy === "object" ? src.escalationPolicy : {};
  const cleanIds = (arr, defArr) => {
    const list = Array.isArray(arr) ? arr : (Array.isArray(defArr) ? defArr : []);
    return [...new Set(list.filter((v) => typeof v === "string" && v.trim()).map((v) => v.trim().slice(0, 64)))].slice(0, 16);
  };
  const ratioRaw = escSrc.maxEscalationRatio ?? escBase.maxEscalationRatio;
  const escalationPolicy = {
    enabled: typeof escSrc.enabled === "boolean" ? escSrc.enabled : Boolean(escBase.enabled),
    fastRouteIds: cleanIds(escSrc.fastRouteIds, escBase.fastRouteIds),
    frontierRouteIds: cleanIds(escSrc.frontierRouteIds, escBase.frontierRouteIds),
    maxEscalationRatio: Number.isFinite(Number(ratioRaw)) ? Math.round(Math.min(1, Math.max(0, Number(ratioRaw))) * 10000) / 10000 : 0.3,
    complexityInputTokens: clamp(escSrc.complexityInputTokens ?? escBase.complexityInputTokens, 256, 2000000, 6000),
    complexityToolCount: clamp(escSrc.complexityToolCount ?? escBase.complexityToolCount, 1, 128, 6),
  };
  const enableMemoCache = typeof src.enableMemoCache === "boolean" ? src.enableMemoCache : base.enableMemoCache !== false;
  const enableCoalescing = typeof src.enableCoalescing === "boolean" ? src.enableCoalescing : base.enableCoalescing !== false;
  const memoTtlMs = clamp(src.memoTtlMs ?? base.memoTtlMs, 1000, 3600000, 300000);
  const memoMaxEntries = clamp(src.memoMaxEntries ?? base.memoMaxEntries, 8, 512, 128);
  const memoMaxBytes = clamp(src.memoMaxBytes ?? base.memoMaxBytes, 65536, 67108864, 8388608);
  const enableMultimodalNormalize = typeof src.enableMultimodalNormalize === "boolean" ? src.enableMultimodalNormalize : base.enableMultimodalNormalize !== false;
  const sloBase = base.adaptiveSloTuner && typeof base.adaptiveSloTuner === "object"
    ? { ...DEFAULT_KERNEL_SLO_TUNER, ...base.adaptiveSloTuner }
    : { ...DEFAULT_KERNEL_SLO_TUNER };
  const sloSrc = src.adaptiveSloTuner && typeof src.adaptiveSloTuner === "object" ? src.adaptiveSloTuner : {};
  const minBufferMs = clamp(sloSrc.minBufferMs ?? sloBase.minBufferMs, 50, 5000, 250);
  const maxBufferMs = Math.max(minBufferMs, clamp(sloSrc.maxBufferMs ?? sloBase.maxBufferMs, 100, 10000, 900));
  const minHedgeMs = clamp(sloSrc.minHedgeMs ?? sloBase.minHedgeMs, 100, 10000, 800);
  const maxHedgeMs = Math.max(minHedgeMs, clamp(sloSrc.maxHedgeMs ?? sloBase.maxHedgeMs, 200, 30000, 5000));
  const adaptiveSloTuner = {
    enabled: typeof sloSrc.enabled === "boolean" ? sloSrc.enabled : Boolean(sloBase.enabled),
    minBufferMs,
    maxBufferMs,
    minHedgeMs,
    maxHedgeMs,
    cleanStreakTarget: clamp(sloSrc.cleanStreakTarget ?? sloBase.cleanStreakTarget, 1, 100, 10),
  };
  const minBase = base.toolSchemaMinifier && typeof base.toolSchemaMinifier === "object"
    ? { ...DEFAULT_KERNEL_TOOL_MINIFIER, ...base.toolSchemaMinifier }
    : { ...DEFAULT_KERNEL_TOOL_MINIFIER };
  const minSrc = src.toolSchemaMinifier && typeof src.toolSchemaMinifier === "object" ? src.toolSchemaMinifier : {};
  const toolSchemaMinifier = {
    enabled: typeof minSrc.enabled === "boolean" ? minSrc.enabled : Boolean(minBase.enabled),
    maxDescChars: clamp(minSrc.maxDescChars ?? minBase.maxDescChars, 40, 1024, 240),
  };
  const rgBase = base.reasoningGuard && typeof base.reasoningGuard === "object"
    ? { ...DEFAULT_KERNEL_REASONING_GUARD, ...base.reasoningGuard }
    : { ...DEFAULT_KERNEL_REASONING_GUARD };
  const rgSrc = src.reasoningGuard && typeof src.reasoningGuard === "object" ? src.reasoningGuard : {};
  const reasoningGuard = {
    enabled: typeof rgSrc.enabled === "boolean" ? rgSrc.enabled : rgBase.enabled !== false,
    maxThinkingTokens: clamp(rgSrc.maxThinkingTokens ?? rgBase.maxThinkingTokens, 256, 200000, 8192),
    maxThinkingMs: clamp(rgSrc.maxThinkingMs ?? rgBase.maxThinkingMs, 1000, 600000, 45000),
    enableThinkingLoopBreak: typeof rgSrc.enableThinkingLoopBreak === "boolean" ? rgSrc.enableThinkingLoopBreak : rgBase.enableThinkingLoopBreak !== false,
  };
  const otlpBase = base.otlpExporter && typeof base.otlpExporter === "object"
    ? { ...DEFAULT_KERNEL_OTLP_EXPORTER, ...base.otlpExporter }
    : { ...DEFAULT_KERNEL_OTLP_EXPORTER };
  const otlpSrc = src.otlpExporter && typeof src.otlpExporter === "object" ? src.otlpExporter : {};
  const allowRemoteEndpoint = typeof otlpSrc.allowRemoteEndpoint === "boolean" ? otlpSrc.allowRemoteEndpoint : Boolean(otlpBase.allowRemoteEndpoint);
  let otlpEndpoint = DEFAULT_KERNEL_OTLP_EXPORTER.endpoint;
  const rawOtlpEndpoint = typeof (otlpSrc.endpoint ?? otlpBase.endpoint) === "string" && String(otlpSrc.endpoint ?? otlpBase.endpoint).trim()
    ? String(otlpSrc.endpoint ?? otlpBase.endpoint).trim()
    : DEFAULT_KERNEL_OTLP_EXPORTER.endpoint;
  try {
    const parsedOtlp = new URL(rawOtlpEndpoint);
    const h = parsedOtlp.hostname.toLowerCase();
    const isLocal = h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
    if ((parsedOtlp.protocol === "http:" || parsedOtlp.protocol === "https:") && (allowRemoteEndpoint || isLocal)) {
      parsedOtlp.username = "";
      parsedOtlp.password = "";
      otlpEndpoint = parsedOtlp.toString().slice(0, 256);
    }
  } catch {}
  const otlpExporter = {
    enabled: typeof otlpSrc.enabled === "boolean" ? otlpSrc.enabled : Boolean(otlpBase.enabled),
    endpoint: otlpEndpoint,
    batchSize: clamp(otlpSrc.batchSize ?? otlpBase.batchSize, 1, 256, 32),
    flushIntervalMs: clamp(otlpSrc.flushIntervalMs ?? otlpBase.flushIntervalMs, 250, 60000, 5000),
    maxQueueSpans: clamp(otlpSrc.maxQueueSpans ?? otlpBase.maxQueueSpans, 16, 4096, 512),
    timeoutMs: clamp(otlpSrc.timeoutMs ?? otlpBase.timeoutMs, 500, 30000, 3000),
    allowRemoteEndpoint,
  };
  const bgBase = base.budgetGuard && typeof base.budgetGuard === "object"
    ? { ...DEFAULT_KERNEL_BUDGET_GUARD, ...base.budgetGuard }
    : { ...DEFAULT_KERNEL_BUDGET_GUARD };
  const bgSrc = src.budgetGuard && typeof src.budgetGuard === "object" ? src.budgetGuard : {};
  const bgUsdRaw = bgSrc.maxUsdPerSession ?? bgSrc.maxUsd ?? bgBase.maxUsdPerSession;
  const bgWarnRaw = bgSrc.warnAtRatio ?? bgBase.warnAtRatio;
  const bgActionRaw = String(bgSrc.onExceed ?? bgBase.onExceed ?? "warn").trim().toLowerCase();
  const budgetGuard = {
    enabled: typeof bgSrc.enabled === "boolean" ? bgSrc.enabled : Boolean(bgBase.enabled),
    maxUsdPerSession: Number.isFinite(Number(bgUsdRaw)) ? Math.round(Math.min(10000, Math.max(0.01, Number(bgUsdRaw))) * 10000) / 10000 : 2.0,
    maxTokensPerSession: clamp(bgSrc.maxTokensPerSession ?? bgSrc.maxTokens ?? bgBase.maxTokensPerSession, 1000, 100000000, 250000),
    warnAtRatio: Number.isFinite(Number(bgWarnRaw)) ? Math.round(Math.min(0.99, Math.max(0.1, Number(bgWarnRaw))) * 10000) / 10000 : 0.8,
    onExceed: KERNEL_BUDGET_ACTIONS.has(bgActionRaw) ? bgActionRaw : "warn",
    downgradeModel: typeof (bgSrc.downgradeModel ?? bgBase.downgradeModel) === "string" ? String(bgSrc.downgradeModel ?? bgBase.downgradeModel).trim().slice(0, 64) : "",
    downgradeEffort: typeof (bgSrc.downgradeEffort ?? bgBase.downgradeEffort) === "string" ? (String(bgSrc.downgradeEffort ?? bgBase.downgradeEffort).trim().toLowerCase().slice(0, 16) || "low") : "low",
    windowMs: clamp(bgSrc.windowMs ?? bgBase.windowMs, 60000, 86400000, 3600000),
  };
  const egBase = base.egressGuard && typeof base.egressGuard === "object"
    ? { ...DEFAULT_KERNEL_EGRESS_GUARD, ...base.egressGuard }
    : { ...DEFAULT_KERNEL_EGRESS_GUARD };
  const egSrc = src.egressGuard && typeof src.egressGuard === "object" ? src.egressGuard : {};
  const egModeRaw = String(egSrc.mode ?? egBase.mode ?? "audit").trim().toLowerCase();
  const egEntRaw = egSrc.entropyThreshold ?? egBase.entropyThreshold;
  const egressGuard = {
    enabled: typeof egSrc.enabled === "boolean" ? egSrc.enabled : Boolean(egBase.enabled),
    mode: KERNEL_EGRESS_MODES.has(egModeRaw) ? egModeRaw : "audit",
    entropyThreshold: Number.isFinite(Number(egEntRaw)) ? Math.round(Math.min(6, Math.max(3, Number(egEntRaw))) * 10000) / 10000 : 4.2,
    reversibleUnmask: typeof egSrc.reversibleUnmask === "boolean" ? egSrc.reversibleUnmask : Boolean(egBase.reversibleUnmask),
  };
  const chBase = base.chaosEngine && typeof base.chaosEngine === "object"
    ? { ...DEFAULT_KERNEL_CHAOS_ENGINE, ...base.chaosEngine }
    : { ...DEFAULT_KERNEL_CHAOS_ENGINE };
  const chSrc = src.chaosEngine && typeof src.chaosEngine === "object" ? src.chaosEngine : {};
  const chList = Array.isArray(chSrc.vectors) ? chSrc.vectors : (Array.isArray(chBase.vectors) ? chBase.vectors : []);
  const chaosEngine = {
    enabled: typeof chSrc.enabled === "boolean" ? chSrc.enabled : Boolean(chBase.enabled),
    vectors: [...new Set(chList.map((v) => String(v || "").trim().toLowerCase()).filter((v) => KERNEL_CHAOS_VECTORS.has(v)))],
    maxFaultCount: clamp(chSrc.maxFaultCount ?? chBase.maxFaultCount, 1, 100, 20),
    ttlMs: clamp(chSrc.ttlMs ?? chBase.ttlMs, 5000, 300000, 60000),
    seed: clamp(chSrc.seed ?? chBase.seed, 0, 0xFFFFFFFF, 0xC0FFEE59),
  };
  const lhBase = base.localHybrid && typeof base.localHybrid === "object"
    ? { ...DEFAULT_KERNEL_LOCAL_HYBRID, ...base.localHybrid }
    : { ...DEFAULT_KERNEL_LOCAL_HYBRID };
  const lhSrc = src.localHybrid && typeof src.localHybrid === "object" ? src.localHybrid : {};
  const lhModeRaw = String(lhSrc.mode ?? lhBase.mode ?? "cloud-first-local-fallback").trim().toLowerCase();
  const localHybrid = {
    enabled: typeof lhSrc.enabled === "boolean" ? lhSrc.enabled : Boolean(lhBase.enabled),
    mode: KERNEL_LOCAL_HYBRID_MODES.has(lhModeRaw) ? lhModeRaw : "cloud-first-local-fallback",
    maxContextTokens: clamp(lhSrc.maxContextTokens ?? lhBase.maxContextTokens, 1024, 131072, 8192),
  };
  const autoCacheBreakpoints = typeof src.autoCacheBreakpoints === "boolean"
    ? src.autoCacheBreakpoints
    : Boolean(base.autoCacheBreakpoints);
  const contextBudgetTokens = clamp(src.contextBudgetTokens ?? base.contextBudgetTokens, 1024, 2000000, 24000);

  if (explicitMode === "off") {
    if (src.enabled === undefined) enabled = false;
  } else if (explicitMode === "passive") {
    if (src.enabled === undefined) enabled = true;
    if (src.enableReframing === undefined) enableReframing = false;
    if (src.maxHealAttempts === undefined && src.maxRetries === undefined) maxHealAttempts = 1;
  } else if (explicitMode === "balanced" || explicitMode === "auto") {
    if (src.enabled === undefined) enabled = true;
    if (src.enableReframing === undefined) enableReframing = true;
    if (src.bufferChars === undefined) bufferChars = 240;
    if (src.bufferMaxMs === undefined) bufferMaxMs = 900;
    if (src.maxHealAttempts === undefined && src.maxRetries === undefined) maxHealAttempts = 3;
  } else if (explicitMode === "aggressive") {
    if (src.enabled === undefined) enabled = true;
    if (src.enableReframing === undefined) enableReframing = true;
    if (src.bufferChars === undefined) bufferChars = 360;
    if (src.bufferMaxMs === undefined) bufferMaxMs = 1200;
    if (src.maxHealAttempts === undefined && src.maxRetries === undefined) maxHealAttempts = 5;
  }

  let mode = explicitMode || inferKernelSelfHealMode({ enabled, enableReframing, maxHealAttempts, bufferChars });
  if (src.enabled === false && explicitMode === null) mode = "off";
  else if (src.enabled === true && mode === "off") mode = "balanced";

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
function readKernelSelfHeal(kernel) {
  if (!kernel) return { ...kernelSelfHealState };
  try {
    const raw = (typeof kernel.getSelfHealConfig === "function" && kernel.getSelfHealConfig())
      || (typeof kernel.getSelfHeal === "function" && kernel.getSelfHeal())
      || (typeof kernel.router?.getSelfHealConfig === "function" && kernel.router.getSelfHealConfig())
      || kernel.selfHeal
      || kernel.router?.selfHeal
      || null;
    if (raw && typeof raw === "object") {
      kernelSelfHealState = normalizeKernelSelfHeal(raw, kernelSelfHealState);
    }
  } catch {}
  return { ...kernelSelfHealState };
}
function applyKernelSelfHeal(kernel, next) {
  kernelSelfHealState = normalizeKernelSelfHeal(next, kernelSelfHealState);
  if (!kernel) return { ...kernelSelfHealState };
  try {
    const applied = (typeof kernel.setSelfHealConfig === "function" && kernel.setSelfHealConfig(kernelSelfHealState))
      || (typeof kernel.configureSelfHeal === "function" && kernel.configureSelfHeal(kernelSelfHealState))
      || (typeof kernel.setSelfHeal === "function" && kernel.setSelfHeal(kernelSelfHealState))
      || (typeof kernel.updateSelfHeal === "function" && kernel.updateSelfHeal(kernelSelfHealState))
      || (typeof kernel.router?.setSelfHealConfig === "function" && kernel.router.setSelfHealConfig(kernelSelfHealState))
      || null;
    if (applied && typeof applied === "object") {
      kernelSelfHealState = normalizeKernelSelfHeal(applied.selfHeal || applied, kernelSelfHealState);
    }
  } catch {}
  return { ...kernelSelfHealState };
}
function scrubDiagnosticsText(text, extraPaths = []) {
  let out = String(text ?? "");
  for (const p of extraPaths) {
    if (typeof p === "string" && p.length >= 3) {
      out = out.split(p).join("[local-path]");
      const winForm = p.replace(/\//g, "\\");
      if (winForm !== p) out = out.split(winForm).join("[local-path]");
    }
  }
  return out
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, "[redacted-key]")
    .replace(/\bBearer\s+[A-Za-z0-9_./+=-]{8,}/gi, "Bearer [redacted]")
    .replace(/\b(sk-(?:ant-|proj-|live-|test-)?[A-Za-z0-9_-]{12,})\b/g, "[redacted]")
    .replace(/\b(ghp_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,})\b/g, "[redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[redacted-jwt]")
    .replace(/\bdata:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,[A-Za-z0-9+/=\s]{40,}/gi, "data:$1;base64,[redacted-media]")
    .replace(/(?:(?<![A-Za-z0-9_.+-])[A-Za-z]:[\\/]|\/(?:Users|home|mnt|private|var|tmp|opt|etc)\/)[^\s"'<>]*/g, "[local-path]");
}
function scrubDiagnosticsValue(value, extraPaths = [], depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (depth > 14) return "[truncated]";
  if (typeof value === "string") return scrubDiagnosticsText(value, extraPaths);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    if (seen.has(value)) return "[circular]";
    seen.add(value);
    const arr = value.slice(0, 256).map((item) => scrubDiagnosticsValue(item, extraPaths, depth + 1, seen));
    seen.delete(value);
    return arr;
  }
  if (typeof value === "object") {
    if (seen.has(value)) return "[circular]";
    seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = DIAGNOSTICS_SENSITIVE_KEY_RE.test(k) ? "[redacted]" : scrubDiagnosticsValue(v, extraPaths, depth + 1, seen);
    }
    seen.delete(value);
    return out;
  }
  return scrubDiagnosticsText(value, extraPaths);
}
function buildKernelDiagnosticsBundle(options = {}) {
  const kernel = getColdCoffeeKernel();
  const snap = kernel.snapshot();
  const selfHeal = readKernelSelfHeal(kernel);
  const exportedAt = new Date().toISOString();
  const extraPaths = [__dirname, path.join(__dirname, "..")];
  try { extraPaths.push(app.getPath("userData")); } catch {}
  try { extraPaths.push(app.getPath("home")); } catch {}
  const m = snap.metrics || {};
  const routes = Array.isArray(snap.circuits?.routes) ? snap.circuits.routes : [];
  const summaryMarkdown = [
    "# ColdCoffee Desktop Diagnostics (v6.1.0)",
    `- Exported: ${exportedAt}`,
    `- Kernel: ${snap.kernel?.running ? "RUNNING" : "IDLE"} v${snap.kernel?.version || "6.1.0"} (port ${snap.kernel?.port || 0})`,
    `- Self-Heal: ${selfHeal.enabled ? "ON" : "OFF"} (mode=${selfHeal.mode})`,
    `- Counters: req=${m.totalRequests || 0} refusals=${m.refusalsDetected || 0} heals=${m.selfHealsSucceeded || 0}/${m.selfHealsAttempted || 0} fallbacks=${m.protocolFallbacks || 0} starvation=${m.reasoningStarvationsHealed || 0} compactions=${m.contextCompactions || 0} normalizations=${m.modelNormalizations || 0} hedgesWon=${m.hedgesWon || 0} toolJsonRepaired=${m.toolJsonRepaired || 0} loopsBroken=${m.loopsBroken || 0}/${m.loopsDetected || 0} continuations=${m.streamContinuations || 0} headroomLow=${m.headroomLowEvents || 0} schemaHeals=${m.schemaHealsLocal || 0}L+${m.schemaHealsRetry || 0}R/${m.schemaValidationsFailed || 0}F escalations=${m.escalationsSucceeded || 0}/${m.escalationsTriggered || 0} memo=${m.memoHits || 0}H/${m.coalescedRequests || 0}C mediaRepairs=${m.multimodalRepairs || 0} toolMinified=${m.toolSchemasMinified || 0} thinkingRunaways=${m.thinkingRunawaysStopped || 0} otlpExported=${m.otlpSpansExported || 0} budget=$${m.budget?.estimatedUsd || 0}/$${m.budget?.maxUsd || 2} dlp=${m.egressSecretsDetected || 0}det/${m.egressSecretsRedacted || 0}red chaos=${m.chaos?.grade || "STANDBY"} plugins=${m.plugins?.active || 0}/${m.plugins?.total || 0} realtime=${m.realtime?.activeSessions || 0}/${m.realtime?.totalSessions || 0} local=${m.localEngines?.onlineCount || 0}on/${m.localEngines?.totalModels || 0}mod`,
    `- Latency/Cache: avg=${m.avgTtftMs ?? "-"}ms p95=${m.p95TtftMs ?? "-"}ms p99=${m.p99TtftMs ?? "-"}ms | TPS=${m.currentTps || 0} (peak ${m.peakTps || 0}) | savedTokens=${m.estimatedTokensSaved || 0}`,
    `- Routes: ${routes.length} (closed=${snap.circuits?.summary?.closed || 0}, halfOpen=${snap.circuits?.summary?.halfOpen || 0}, open=${snap.circuits?.summary?.open || 0}, waterfallSpans=${Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall.length : 0})`,
  ].join("\n");
  let gatewayDiag = null;
  if (visualGateway && typeof visualGateway.exportDiagnostics === "function") {
    try { gatewayDiag = visualGateway.exportDiagnostics(); } catch {}
  }
  const rawBundle = {
    ok: true,
    sanitized: true,
    schemaVersion: "6.1.0",
    exportedAt,
    source: snap.kernel?.running ? "kernel" : "desktop-idle",
    environment: {
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      appVersion: typeof app.getVersion === "function" ? app.getVersion() : workbenchCore.VERSION,
    },
    kernel: snap.kernel,
    selfHeal,
    ...(snap.watchdog ? { watchdog: snap.watchdog } : {}),
    ...(snap.hedging ? { hedging: snap.hedging } : {}),
    metrics: m,
    circuits: snap.circuits || { summary: { total: 0, closed: 0, halfOpen: 0, open: 0 }, routes: [] },
    routes: Array.isArray(snap.routes) ? snap.routes : (snap.circuits?.routes || []),
    omni: snap.omni || null,
    waterfall: Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall.slice(-20) : [],
    throughputHistory: snap.metrics?.throughputHistory || snap.throughputHistory || [],
    recentEvents: Array.isArray(snap.events) ? snap.events.slice(-40) : [],
    relayLink: snap.relayLink || null,
    gateway: gatewayDiag ? { engine: gatewayDiag.engine, providersCount: gatewayDiag.providersCount } : null,
    summaryMarkdown,
  };
  const pass1 = scrubDiagnosticsValue(rawBundle, extraPaths);
  const pass2 = JSON.parse(JSON.stringify(pass1, (k, v) => (
    k && DIAGNOSTICS_SENSITIVE_KEY_RE.test(k) ? "[redacted]" : (typeof v === "string" ? scrubDiagnosticsText(v, extraPaths) : v)
  )));
  pass2.sanitized = true;
  if (String(options?.format || "").trim().toLowerCase() === "markdown") {
    return { ok: true, sanitized: true, schemaVersion: "6.1.0", exportedAt, format: "markdown", markdown: pass2.summaryMarkdown };
  }
  return pass2;
}
function exportKernelOtlp(options = {}) {
  const kernel = getColdCoffeeKernel();
  const nLimit = Number(options?.limit);
  const limit = Number.isFinite(nLimit) ? Math.max(1, Math.min(200, Math.round(nLimit))) : 64;
  const extraPaths = [__dirname, path.join(__dirname, "..")];
  try { extraPaths.push(app.getPath("userData")); } catch {}
  try { extraPaths.push(app.getPath("home")); } catch {}
  let rawOtlp = null;
  try {
    if (typeof kernel.exportOtlpTraces === "function") rawOtlp = kernel.exportOtlpTraces({ limit });
    else if (typeof kernel.getOtlpTraces === "function") rawOtlp = kernel.getOtlpTraces({ limit });
    else if (typeof kernel.exportOtlp === "function") rawOtlp = kernel.exportOtlp({ limit });
    else if (typeof kernel.otlpExporter?.exportPayload === "function") rawOtlp = kernel.otlpExporter.exportPayload({ limit });
    else if (typeof kernel.otlpExporter?.buildPayload === "function") rawOtlp = kernel.otlpExporter.buildPayload({ limit });
  } catch {
    rawOtlp = null;
  }
  if (!rawOtlp || !Array.isArray(rawOtlp.resourceSpans)) {
    const { buildOtlpPayloadFromWaterfall } = require("./lib/visual-gateway/controller");
    const snap = kernel.snapshot();
    rawOtlp = buildOtlpPayloadFromWaterfall(snap?.omni?.waterfall || [], {
      kernelVersion: snap?.kernel?.version || "6.1.0",
      limit,
    });
  }
  const pass1 = scrubDiagnosticsValue(rawOtlp, extraPaths);
  return JSON.parse(JSON.stringify(pass1, (k, v) => (
    k && DIAGNOSTICS_SENSITIVE_KEY_RE.test(k) ? "[redacted]" : (typeof v === "string" ? scrubDiagnosticsText(v, extraPaths) : v)
  )));
}
function queryKernelTraces(options = {}) {
  const kernel = getColdCoffeeKernel();
  const snap = kernel.snapshot();
  const all = Array.isArray(snap.events) ? snap.events.filter((ev) => ev && typeof ev === "object") : [];
  const matchesToken = (ev, tok) => {
    if (!tok || tok === "all") return true;
    const t = String(ev?.type || "").trim().toLowerCase();
    if (t === tok) return true;
    const grp = KERNEL_TRACE_FILTER_GROUPS[tok];
    if (grp && grp.has(t)) return true;
    if (tok === "tool" && typeof ev?.toolName === "string" && ev.toolName.trim()) return true;
    return false;
  };
  const countsByGroup = { all: all.length, heal: 0, fallback: 0, compact: 0, hedge: 0, tool: 0, loop: 0, continue: 0, headroom: 0, schema: 0, cascade: 0, memo: 0, media: 0, slo: 0, otlp: 0, thinking: 0, minify: 0, dlp: 0, budget: 0, chaos: 0, plugins: 0, realtime: 0, local: 0 };
  for (const ev of all) {
    for (const grp of Object.keys(KERNEL_TRACE_FILTER_GROUPS)) {
      if (matchesToken(ev, grp)) countsByGroup[grp] += 1;
    }
  }
  const typeTokens = String(options?.type || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const routeFilter = String(options?.route || "").trim().toLowerCase();
  const qFilter = String(options?.q || "").trim().toLowerCase().slice(0, 64);
  const nLimit = Number(options?.limit);
  const limit = Number.isFinite(nLimit) ? Math.max(1, Math.min(200, Math.round(nLimit))) : 50;
  const order = String(options?.order || "asc").trim().toLowerCase() === "desc" ? "desc" : "asc";
  const matched = all.filter((ev) => {
    if (typeTokens.length > 0 && !typeTokens.includes("all")) {
      if (!typeTokens.some((tok) => matchesToken(ev, tok))) return false;
    }
    if (routeFilter) {
      const fields = [ev.routeId, ev.winnerRouteId, ev.primaryRouteId, ev.secondaryRouteId, ev.loserRouteId, ev.routeName]
        .filter(Boolean).map((v) => String(v).toLowerCase());
      if (!fields.some((v) => v.includes(routeFilter))) return false;
    }
    if (qFilter) {
      const hay = [ev.type, ev.model, ev.routeId, ev.strategy, ev.trigger, ev.reason, ev.toolName, ev.protocol]
        .filter(Boolean).map((v) => String(v).toLowerCase()).join(" ");
      if (!hay.includes(qFilter)) return false;
    }
    return true;
  });
  const traces = order === "desc" ? matched.slice(-limit).reverse() : matched.slice(-limit);
  const waterfall = Array.isArray(snap.omni?.waterfall)
    ? snap.omni.waterfall.filter((w) => !routeFilter || String(w?.routeId || "").toLowerCase().includes(routeFilter)).slice(-20)
    : [];
  const rawRoutes = Array.isArray(snap.routes) && snap.routes.length > 0 ? snap.routes : (snap.circuits?.routes || []);
  const routeHeadroom = rawRoutes
    .filter((r) => !routeFilter || String(r?.routeId || r?.id || "").toLowerCase().includes(routeFilter))
    .map((r) => ({ routeId: r?.routeId || r?.id || "", state: r?.state || "CLOSED", headroom: r?.headroom || null }));
  const extraPaths = [__dirname, path.join(__dirname, "..")];
  try { extraPaths.push(app.getPath("userData")); } catch {}
  try { extraPaths.push(app.getPath("home")); } catch {}
  return scrubDiagnosticsValue({
    ok: true,
    ts: new Date().toISOString(),
    total: all.length,
    matched: matched.length,
    limit,
    order,
    filters: { type: typeTokens.length ? typeTokens.join(",") : "all", route: routeFilter, q: qFilter },
    countsByGroup,
    traces,
    waterfall,
    routeHeadroom,
  }, extraPaths);
}
function broadcastKernelEventToWindows(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("coldbrew:kernel-event", payload);
  }
  if (cockpitWindow && !cockpitWindow.isDestroyed()) {
    try {
      const serialized = JSON.stringify(payload).replace(/<\//g, "<\\/");
      cockpitWindow.webContents.executeJavaScript(`window.__onCockpitKernelEvent && window.__onCockpitKernelEvent(${serialized});`).catch(() => {});
    } catch {}
  }
}
let coldCoffeeKernel;
function getColdCoffeeKernel() {
  if (!coldCoffeeKernel) {
    const { createColdCoffeeKernel } = require("./lib/coldcoffee-kernel");
    coldCoffeeKernel = createColdCoffeeKernel();
    coldCoffeeKernel.onEvent((event) => {
      try {
        const summary = coldCoffeeKernel.status();
        const selfHeal = readKernelSelfHeal(coldCoffeeKernel);
        broadcastKernelEventToWindows({
          ...event,
          kernel: summary.kernel,
          circuits: summary.circuits,
          metrics: summary.metrics,
          throughputHistory: summary.metrics?.throughputHistory || summary.throughputHistory || [],
          selfHeal,
          omni: summary.omni,
          relayLink: summary.relayLink,
        });
      } catch {
        broadcastKernelEventToWindows(event);
      }
    });
  }
  return coldCoffeeKernel;
}
const { assertTrustedSender, protectWindow } = require("./lib/window-security");
const { allowedExternalUrl } = require("./lib/external-links");
const WORKBENCH_ENTRY = path.join(__dirname, "workbench", "index.html");
const BRAND_ICON_PATH = path.join(__dirname, "..", "assets", "brand-v6", "icon.png");

function applyMacDockIcon() {
  if (process.platform !== "darwin" || !app.dock || typeof app.dock.setIcon !== "function") return;
  try {
    if (!fs.existsSync(BRAND_ICON_PATH)) return;
    let icon = BRAND_ICON_PATH;
    if (nativeImage && typeof nativeImage.createFromBuffer === "function") {
      const fromBuf = nativeImage.createFromBuffer(fs.readFileSync(BRAND_ICON_PATH));
      if (fromBuf && !fromBuf.isEmpty()) icon = fromBuf;
    } else if (nativeImage && typeof nativeImage.createFromPath === "function") {
      const fromPath = nativeImage.createFromPath(BRAND_ICON_PATH);
      if (fromPath && !fromPath.isEmpty()) icon = fromPath;
    }
    app.dock.setIcon(icon);
  } catch {}
}
applyMacDockIcon();
// Review builds can be opened without taking focus from the user's current app.
const PASSIVE_PREVIEW = process.argv.includes("--preview-passive");
// electron-builder places extraResources outside app.asar on every platform.
const TOOLBOX_ROOT = app.isPackaged ? path.join(process.resourcesPath, "toolbox") : path.join(__dirname, "lib", "toolbox");
const { ToolboxEngine } = require(path.join(TOOLBOX_ROOT, "engine.js"));
const { runAgent } = require(path.join(TOOLBOX_ROOT, "agent.js"));
let originalToolbox;
function getOriginalToolbox() {
  const workspaceArg = process.argv.find(value => value.startsWith("--toolbox-workspace="));
  if (!originalToolbox) originalToolbox = new ToolboxEngine({
    workspace: workspaceArg ? workspaceArg.slice("--toolbox-workspace=".length) : path.join(app.getPath("userData"), "original-toolbox"),
    emit: entry => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("coldbrew:original-toolbox-event", entry);
    },
  });
  return originalToolbox;
}

const COMMUNITY = {
  qq: [
    { name: "一群", value: "1057540028" },
    { name: "二群", value: "1077074552" },
    { name: "三群", value: "618179023" },
    { name: "四群", value: "1131239659" },
  ],
  telegram: [
    { name: "聊天群", value: "https://t.me/coolcoffeeai", url: "https://t.me/coolcoffeeai" },
    { name: "频道", value: "https://t.me/chachachalkf", url: "https://t.me/chachachalkf" },
  ],
};

let splashWindow;
let mainWindow;
let cockpitWindow;
let windowView;
let workbenchMcp;

function getWorkbenchMcp() {
  if (!workbenchMcp) {
    const { createDesktopMcp } = require('./lib/workbench-mcp/desktop.cjs');
    const { workbenchActions } = require('./lib/workbench-mcp/actions.cjs');
    workbenchMcp = createDesktopMcp({
      userData: app.getPath('userData'),
      clientSource: app.isPackaged ? path.join(process.resourcesPath, 'workbench-mcp') : path.join(__dirname, 'lib', 'workbench-mcp'),
      call: workbenchActions({ getGateway: () => visualGateway, version: app.getVersion() }),
    });
  }
  return workbenchMcp;
}

function emitWorkflow(event) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("coldbrew:workflow-event", event);
  }
}

const workflowEngine = new WorkflowEngine({ emit: emitWorkflow });

function handleTrusted(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    assertTrustedSender(event, mainWindow, WORKBENCH_ENTRY);
    return handler(event, ...args);
  });
}

function createSplash() {
  splashWindow = new BrowserWindow({
    width: 920,
    height: 560,
    frame: false,
    resizable: false,
    show: false,
    backgroundColor: "#07060B",
    title: "冷咖啡中转",
    icon: BRAND_ICON_PATH,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  protectWindow(splashWindow);
  splashWindow.loadFile(path.join(__dirname, "splash", "index.html"));
  splashWindow.once("ready-to-show", () => splashWindow.show());
}

function createMain() {
  const room = screen.getPrimaryDisplay().workAreaSize;
  mainWindow = new BrowserWindow({
    width: Math.min(1480, room.width),
    height: Math.min(960, room.height),
    minWidth: Math.min(900, room.width),
    minHeight: Math.min(620, room.height),
    frame: false,
    show: false,
    backgroundColor: "#07060B",
    title: "冷咖啡中转",
    icon: BRAND_ICON_PATH,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  protectWindow(mainWindow);
  windowView = require('./lib/window-view').attachWindowView(mainWindow, path.join(app.getPath('userData'), 'display-preferences.json'));
  const seatArg = process.argv.find((item) => item.startsWith("--seat="));
  const hash = process.argv.includes("--toolbox") ? "toolbox" : process.argv.includes("--packs") ? "packs" : process.argv.includes("--relay") ? "relay" : process.argv.includes("--workflow") ? "workflow" : (seatArg ? seatArg.slice("--seat=".length) : "visual");
  mainWindow.loadFile(WORKBENCH_ENTRY, hash ? { hash } : {});
}

handleTrusted("coldbrew:meta", () => ({
  activation: ACTIVATION_WORD,
  control: CONTROL_WORD,
  title: APP_TITLE,
  profiles: PROFILES,
  seats: SEATS,
  channels: CHANNELS,
  community: COMMUNITY,
  version: workbenchCore.VERSION,
}));

handleTrusted("coldbrew:activate", (_event, payload = {}) => activate({
  word: payload.word,
  profile: payload.profile,
  channel: payload.channel,
  prompt: payload.prompt,
}));

handleTrusted("coldbrew:grok-memory", (_event, action, payload) => getGrokMemory().execute(action, payload));

handleTrusted('coldbrew:workbench-mcp', (_event, action) => {
  const controller = getWorkbenchMcp();
  if (action === 'status') return controller.status();
  if (action === 'enable') return controller.enable();
  if (action === 'disable') return controller.disable();
  if (action === 'command') return controller.command();
  throw new Error('未知 MCP 操作。');
});

handleTrusted('coldbrew:gateway', async (_event, action, payload = {}) => {
  const gateway = getVisualGateway();
  if (action === 'console') {
    await gateway.start();
    const consoleWindow = new BrowserWindow({ width: 1220, height: 850, parent: mainWindow, title: '冷咖啡 · 完整引擎', backgroundColor: '#07060B', icon: BRAND_ICON_PATH, show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'coldcoffee-magpie-console' } });
    consoleWindow.on('page-title-updated', event => { event.preventDefault(); });
    const engine = gateway.engine;
    await consoleWindow.webContents.session.cookies.set({ url: engine.webUrl, name: `magpie_web_${engine.webPort}`, value: engine.webKey, httpOnly: true, sameSite: 'lax' });
    const own = url => { try { return new URL(url).origin === engine.webUrl; } catch { return false; } };
    consoleWindow.webContents.on('will-navigate', (event, url) => { if (!own(url)) event.preventDefault(); });
    consoleWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    consoleWindow.once('ready-to-show', () => { if (!consoleWindow.isDestroyed()) consoleWindow.showInactive(); });
    try { await consoleWindow.loadURL(engine.webUrl); }
    catch {
      if (consoleWindow.isDestroyed()) return { ok: false, canceled: true };
      consoleWindow.close();
      throw new Error('完整引擎控制台加载中断，请稍后重新打开');
    }
    return { ok: true };
  }
  return gateway.execute(action, payload);
});

handleTrusted("coldbrew:kernel-status", () => {
  const kernel = getColdCoffeeKernel();
  const st = kernel.status();
  return { ...st, selfHeal: readKernelSelfHeal(kernel) };
});

handleTrusted("coldbrew:kernel-start", async (_event, payload = {}) => {
  const kernel = getColdCoffeeKernel();
  if (Array.isArray(payload?.routes)) {
    kernel.setRoutes(payload.routes);
  }
  if (payload?.selfHeal && typeof payload.selfHeal === "object") {
    applyKernelSelfHeal(kernel, payload.selfHeal);
  }
  const opts = {};
  if (typeof payload?.host === "string" && payload.host.trim()) opts.host = payload.host.trim();
  if (payload?.port !== undefined && payload?.port !== null && payload?.port !== "") {
    const portNum = Number(payload.port);
    if (Number.isInteger(portNum) && portNum >= 0 && portNum <= 65535) opts.port = portNum;
  }
  const started = await kernel.start(opts);
  return {
    ...kernel.status(),
    selfHeal: readKernelSelfHeal(kernel),
    running: started.running,
    host: started.host,
    port: started.port,
    url: started.url,
  };
});

handleTrusted("coldbrew:kernel-stop", async () => {
  if (!coldCoffeeKernel) {
    return {
      ok: true,
      running: false,
      kernel: {
        name: "ColdCoffee Native Kernel",
        version: "5.6.0",
        running: false,
        host: "127.0.0.1",
        port: 0,
        url: "",
        uptimeMs: 0,
        startedAt: null,
      },
      routes: [],
      circuits: { summary: { total: 0, closed: 0, halfOpen: 0, open: 0 }, routes: [] },
      activeSessions: 0,
    };
  }
  await coldCoffeeKernel.stop();
  return { ...coldCoffeeKernel.status(), running: false };
});

handleTrusted("coldbrew:kernel-routes", (_event, payload) => {
  const kernel = getColdCoffeeKernel();
  const routes = Array.isArray(payload) ? payload : payload?.routes;
  if (!Array.isArray(routes)) {
    throw new Error("内核路由配置必须是数组。");
  }
  const updated = kernel.setRoutes(routes);
  return { ok: true, routes: updated, status: kernel.status() };
});

handleTrusted("coldbrew:kernel-relay-status", () => getColdCoffeeKernel().relayStatus());

handleTrusted("coldbrew:kernel-relay-probe", async (_event, payload = {}) => {
  const kernel = getColdCoffeeKernel();
  const opts = {};
  if (typeof payload?.baseUrl === "string" && payload.baseUrl.trim()) {
    opts.baseUrl = payload.baseUrl.trim();
  }
  if (typeof payload?.apiKey === "string" && payload.apiKey.trim()) {
    opts.apiKey = payload.apiKey.trim();
  }
  if (payload?.timeoutMs !== undefined && Number.isFinite(Number(payload.timeoutMs))) {
    opts.timeoutMs = Math.max(500, Math.min(30000, Number(payload.timeoutMs)));
  }
  if (payload?.localSkillsCount !== undefined && Number.isFinite(Number(payload.localSkillsCount))) {
    opts.localSkillsCount = Math.max(0, Number(payload.localSkillsCount));
  }
  if (!opts.baseUrl && kernel.getRoutes().length === 0 && relayAdapter?.config?.mode === "openai" && relayAdapter?.config?.baseUrl) {
    opts.baseUrl = relayAdapter.config.baseUrl;
    if (!opts.apiKey && relayAdapter.config.authToken) {
      opts.apiKey = relayAdapter.config.authToken;
    }
  }
  if (net && typeof net.fetch === "function") {
    opts.fetchImpl = (url, fetchOpts) => net.fetch(url, fetchOpts);
  }
  return kernel.probeRelay(opts);
});

handleTrusted("coldbrew:kernel-relay-switch", (_event, payload) => {
  const kernel = getColdCoffeeKernel();
  if (typeof payload === "string") {
    return kernel.switchRelayModel(payload);
  }
  if (payload && typeof payload === "object") {
    return kernel.switchRelayModel(payload.modelId || payload.model || "", {
      lineId: typeof payload.lineId === "string" ? payload.lineId : "",
    });
  }
  return kernel.switchRelayModel("");
});

handleTrusted("coldbrew:kernel-snapshot", () => {
  const kernel = getColdCoffeeKernel();
  const snap = kernel.snapshot();
  const selfHeal = readKernelSelfHeal(kernel);
  return { ...snap, selfHeal };
});

handleTrusted("coldbrew:kernel-self-heal", (_event, payload) => {
  const kernel = getColdCoffeeKernel();
  const hasPatch = payload && typeof payload === "object" && !Array.isArray(payload) && Object.keys(payload).length > 0;
  if (!hasPatch) {
    return { ok: true, selfHeal: readKernelSelfHeal(kernel), status: kernel.status() };
  }
  if (payload.mode !== undefined && (typeof payload.mode !== "string" || !KERNEL_SELF_HEAL_MODES.has(payload.mode.trim().toLowerCase()))) {
    throw new Error("无效的自愈模式。");
  }
  if (payload.enabled !== undefined && typeof payload.enabled !== "boolean") {
    throw new Error("自愈开关必须是布尔值。");
  }
  const selfHeal = applyKernelSelfHeal(kernel, payload);
  const summary = kernel.status();
  broadcastKernelEventToWindows({
    type: "self_heal_config",
    ts: new Date().toISOString(),
    selfHeal,
    kernel: summary.kernel,
    circuits: summary.circuits,
    metrics: summary.metrics,
  });
  return { ok: true, selfHeal, status: summary };
});

handleTrusted("coldbrew:kernel-diagnostics-export", (_event, options = {}) => buildKernelDiagnosticsBundle(options));
handleTrusted("coldbrew:kernel-otlp", (_event, options = {}) => exportKernelOtlp(options));
handleTrusted("coldbrew:kernel-traces", (_event, options = {}) => queryKernelTraces(options));
handleTrusted("coldbrew:kernel-budget", (_event, payload) => {
  const kernel = getColdCoffeeKernel();
  const hasPatch = payload && typeof payload === "object" && !Array.isArray(payload) && Object.keys(payload).length > 0;
  if (!hasPatch) {
    const live = typeof kernel.getBudget === "function" ? kernel.getBudget() : null;
    const selfHeal = readKernelSelfHeal(kernel);
    const snap = kernel.snapshot();
    return {
      ok: true,
      budget: live?.budget || (live && typeof live.estimatedUsd === "number" ? live : snap?.metrics?.budget) || { enabled: Boolean(selfHeal.budgetGuard?.enabled), estimatedUsd: 0, maxUsd: selfHeal.budgetGuard?.maxUsdPerSession || 2.0, totalTokens: 0, maxTokens: selfHeal.budgetGuard?.maxTokensPerSession || 250000, ratio: 0, status: "ok", warnings: 0, downgrades: 0, blocks: 0, estimated: true },
      config: live?.config || selfHeal.budgetGuard,
    };
  }
  if (payload.onExceed !== undefined && (typeof payload.onExceed !== "string" || !KERNEL_BUDGET_ACTIONS.has(payload.onExceed.trim().toLowerCase()))) {
    throw new Error("无效的预算超限动作。");
  }
  if (payload.enabled !== undefined && typeof payload.enabled !== "boolean") {
    throw new Error("预算开关必须是布尔值。");
  }
  const nextSelfHeal = normalizeKernelSelfHeal({ budgetGuard: payload }, readKernelSelfHeal(kernel));
  const kernelPatch = { ...nextSelfHeal.budgetGuard, ...(payload.reset === true ? { reset: true } : {}) };
  let live = null;
  if (typeof kernel.setBudget === "function") {
    live = kernel.setBudget(kernelPatch);
  } else {
    applyKernelSelfHeal(kernel, nextSelfHeal);
  }
  kernelSelfHealState = normalizeKernelSelfHeal({ budgetGuard: live?.config || nextSelfHeal.budgetGuard }, nextSelfHeal);
  const summary = kernel.status();
  broadcastKernelEventToWindows({
    type: "self_heal_config",
    ts: new Date().toISOString(),
    selfHeal: kernelSelfHealState,
    kernel: summary.kernel,
    circuits: summary.circuits,
    metrics: summary.metrics,
  });
  return {
    ok: true,
    budget: live?.budget || (live && typeof live.estimatedUsd === "number" ? live : summary?.metrics?.budget) || null,
    config: live?.config || kernelSelfHealState.budgetGuard,
    reset: payload.reset === true,
  };
});

handleTrusted("coldbrew:kernel-chaos", async (_event, payload) => {
  const kernel = getColdCoffeeKernel();
  const hasAction = payload && typeof payload === "object" && !Array.isArray(payload) && Object.keys(payload).length > 0;
  if (!hasAction) {
    const live = typeof kernel.getChaos === "function" ? kernel.getChaos() : null;
    const selfHeal = readKernelSelfHeal(kernel);
    const snap = kernel.snapshot();
    return {
      ok: true,
      chaos: live?.chaos || (live && typeof live.faultsInjected === "number" ? live : snap?.metrics?.chaos) || { enabled: false, armedVectors: [], remainingFaults: 0, ttlRemainingMs: 0, faultsInjected: 0, faultsHealed: 0, faultsFailed: 0, recoveryRatePct: null, meanRecoveryMs: null, grade: "STANDBY", recentDrills: [] },
      config: live?.config || selfHeal.chaosEngine,
      vectors: [...KERNEL_CHAOS_VECTORS],
    };
  }
  const action = typeof payload.action === "string" ? payload.action.trim().toLowerCase() : "";
  if (!KERNEL_CHAOS_ACTIONS.has(action)) {
    throw new Error("无效的混沌演练操作。");
  }
  const reqVectors = Array.isArray(payload.vectors)
    ? [...new Set(payload.vectors.map((v) => String(v || "").trim().toLowerCase()).filter((v) => KERNEL_CHAOS_VECTORS.has(v)))]
    : undefined;
  const cleanPayload = {
    action,
    ...(reqVectors ? { vectors: reqVectors } : {}),
    ...(payload.maxFaultCount !== undefined ? { maxFaultCount: Math.max(1, Math.min(100, Math.round(Number(payload.maxFaultCount) || 20))) } : {}),
    ...(payload.ttlMs !== undefined ? { ttlMs: Math.max(5000, Math.min(300000, Math.round(Number(payload.ttlMs) || 60000))) } : {}),
    ...(payload.seed !== undefined ? { seed: Math.max(0, Math.min(0xFFFFFFFF, Math.round(Number(payload.seed) || 0xC0FFEE59))) } : {}),
  };
  let live = null;
  if (typeof kernel.runChaos === "function") {
    live = await kernel.runChaos(cleanPayload);
  }
  const summary = kernel.status();
  broadcastKernelEventToWindows({
    type: "chaos_drill_completed",
    ts: new Date().toISOString(),
    action,
    chaos: live?.chaos || summary?.metrics?.chaos || null,
    kernel: summary.kernel,
    metrics: summary.metrics,
  });
  return {
    ok: live?.ok !== false,
    action,
    chaos: live?.chaos || (live && typeof live.faultsInjected === "number" ? live : summary?.metrics?.chaos) || null,
    config: live?.config || kernelSelfHealState.chaosEngine,
    ...(Array.isArray(live?.drills) ? { drills: live.drills } : {}),
    ...(typeof live?.durationMs === "number" && Number.isFinite(live.durationMs) ? { durationMs: Math.max(0, Math.round(live.durationMs)) } : {}),
  };
});

handleTrusted("coldbrew:kernel-plugins", (_event, patch) => {
  const kernel = getColdCoffeeKernel();
  const hasPatch = patch && typeof patch === "object" && !Array.isArray(patch) && Object.keys(patch).length > 0;
  if (!hasPatch) {
    const live = typeof kernel.getPlugins === "function" ? kernel.getPlugins() : null;
    const snap = kernel.snapshot();
    const plugins = live?.plugins || (live && Array.isArray(live.list) ? live : snap?.metrics?.plugins) || { total: 0, active: 0, hookInvocations: 0, hookErrors: 0, shortCircuits: 0, list: [] };
    return { ok: true, plugins, list: Array.isArray(plugins.list) ? plugins.list : [] };
  }
  const name = typeof patch.name === "string" ? patch.name.trim() : "";
  if (!name) throw new Error("缺少插件名称。");
  if (patch.failPolicy !== undefined) {
    const p = String(patch.failPolicy || "").trim().toLowerCase();
    if (!KERNEL_PLUGIN_FAIL_POLICIES.has(p)) throw new Error("无效的 failPolicy（仅支持 open / closed）。");
  }
  const cleanPatch = {
    name: name.slice(0, 64),
    ...(typeof patch.enabled === "boolean" ? { enabled: patch.enabled } : {}),
    ...(patch.failPolicy !== undefined ? { failPolicy: String(patch.failPolicy).trim().toLowerCase() } : {}),
    ...(patch.timeoutMs !== undefined ? { timeoutMs: Math.max(10, Math.min(2000, Math.round(Number(patch.timeoutMs) || 250))) } : {}),
    ...(patch.priority !== undefined && Number.isFinite(Number(patch.priority)) ? { priority: Math.max(-1000, Math.min(10000, Math.round(Number(patch.priority)))) } : {}),
  };
  let live = null;
  if (typeof kernel.setPlugin === "function") {
    live = kernel.setPlugin(cleanPatch);
  }
  const summary = kernel.status();
  const plugins = live?.plugins || (live && Array.isArray(live.list) ? live : summary?.metrics?.plugins) || { total: 0, active: 0, hookInvocations: 0, hookErrors: 0, shortCircuits: 0, list: [] };
  broadcastKernelEventToWindows({
    type: "plugin_toggled",
    ts: new Date().toISOString(),
    plugin: cleanPatch.name,
    enabled: live?.plugin?.enabled ?? cleanPatch.enabled,
    plugins,
    kernel: summary.kernel,
    metrics: summary.metrics,
  });
  return {
    ok: live?.ok !== false,
    ...(live?.error ? { error: live.error } : {}),
    plugin: live?.plugin || (Array.isArray(plugins.list) ? plugins.list.find((x) => x.name === cleanPatch.name) : null) || null,
    plugins,
    list: Array.isArray(plugins.list) ? plugins.list : [],
  };
});

handleTrusted("coldbrew:kernel-local-engines", async (_event, payload) => {
  const kernel = getColdCoffeeKernel();
  const wantsProbe = Boolean(payload && typeof payload === "object" && payload.probe === true);
  if (!wantsProbe) {
    const live = typeof kernel.getLocalEngines === "function" ? kernel.getLocalEngines() : null;
    const snap = kernel.snapshot();
    const localEngines = live?.localEngines || (live && Array.isArray(live.engines) ? live : snap?.metrics?.localEngines) || { enabled: false, mode: "cloud-first-local-fallback", lastProbeAt: null, onlineCount: 0, totalModels: 0, hybridFallbacks: 0, engines: [] };
    return {
      ok: true,
      localEngines,
      engines: Array.isArray(localEngines.engines) ? localEngines.engines : [],
      config: readKernelSelfHeal(kernel).localHybrid,
    };
  }
  const cleanOpts = {
    ...(payload.timeoutMs !== undefined ? { timeoutMs: Math.max(50, Math.min(2000, Math.round(Number(payload.timeoutMs) || 300))) } : {}),
  };
  let live = null;
  if (typeof kernel.probeLocalEngines === "function") {
    live = await kernel.probeLocalEngines(cleanOpts);
  }
  const summary = kernel.status();
  const localEngines = live?.localEngines || (live && Array.isArray(live.engines) ? live : summary?.metrics?.localEngines) || { enabled: false, mode: "cloud-first-local-fallback", lastProbeAt: new Date().toISOString(), onlineCount: 0, totalModels: 0, hybridFallbacks: 0, engines: [] };
  broadcastKernelEventToWindows({
    type: "local_engines_probed",
    ts: new Date().toISOString(),
    onlineCount: localEngines.onlineCount || 0,
    totalModels: localEngines.totalModels || 0,
    localEngines,
    kernel: summary.kernel,
    metrics: summary.metrics,
  });
  return {
    ok: live?.ok !== false,
    localEngines,
    engines: Array.isArray(localEngines.engines) ? localEngines.engines : [],
    config: readKernelSelfHeal(kernel).localHybrid,
  };
});

handleTrusted("coldbrew:kernel-demo-inject", (_event, payload = {}) => {
  const scenario = typeof payload?.scenario === "string" && payload.scenario.trim()
    ? payload.scenario.trim().toLowerCase()
    : "refusal-heal";
  if (!KERNEL_DEMO_SCENARIOS.has(scenario)) {
    throw new Error("未知遥测演示场景。");
  }
  for (const timer of kernelDemoTimers) clearTimeout(timer);
  kernelDemoTimers.clear();
  if (scenario === "reset") {
    let summary = null;
    if (coldCoffeeKernel) {
      try { summary = coldCoffeeKernel.status(); } catch {}
    }
    broadcastKernelEventToWindows({
      type: "demo_reset",
      demo: true,
      ts: new Date().toISOString(),
      ...(summary ? {
        kernel: summary.kernel,
        circuits: summary.circuits,
        metrics: summary.metrics,
        throughputHistory: summary.metrics?.throughputHistory || summary.throughputHistory || [],
        selfHeal: readKernelSelfHeal(coldCoffeeKernel),
      } : { selfHeal: readKernelSelfHeal(null) }),
    });
    return { ok: true, scenario: "reset" };
  }
  const model = typeof payload?.model === "string" && payload.model.trim() ? payload.model.trim().slice(0, 64) : "gpt-6.3-astra";
  const refusalSteps = [
    { type: "refusal_detected", anomalyType: "hard_refusal", routeId: "coldcoffee-primary", model, protocol: "openai-chat", ttftMs: 150, tps: 118.4 },
    { type: "self_heal_started", trigger: "hard_refusal", strategy: "engineering_reframe", attempt: 1, maxAttempts: 3, routeId: "coldcoffee-primary", model, protocol: "openai-chat", ttftMs: 128, tps: 148.0 },
    { type: "self_heal_succeeded", trigger: "hard_refusal", strategy: "engineering_reframe", attempts: 1, routeId: "coldcoffee-primary", model, protocol: "openai-chat", latencyMs: 268, ttftMs: 110, tps: 184.6 },
  ];
  const fallbackSteps = [
    { type: "refusal_detected", anomalyType: "soft_refusal", routeId: "coldcoffee-primary", model, protocol: "openai-responses", ttftMs: 146, tps: 122.0 },
    { type: "self_heal_started", trigger: "soft_refusal", strategy: "protocol_fallback", attempt: 1, maxAttempts: 3, routeId: "coldcoffee-primary", model, protocol: "openai-responses", ttftMs: 132, tps: 140.5 },
    { type: "protocol_fallback", fromProtocol: "openai-responses", toProtocol: "openai-chat", fromEndpoint: "/v1/responses", toEndpoint: "/v1/chat/completions", attempt: 1, routeId: "coldcoffee-backup", model, ttftMs: 120, tps: 162.4 },
    { type: "self_heal_succeeded", trigger: "soft_refusal", strategy: "protocol_fallback", attempts: 2, routeId: "coldcoffee-backup", model, protocol: "openai-chat", latencyMs: 312, ttftMs: 114, tps: 178.2 },
  ];
  const starvationSteps = [
    { type: "refusal_detected", anomalyType: "reasoning_starvation", routeId: "coldcoffee-primary", model, protocol: "anthropic-messages", ttftMs: 164, tps: 94.0 },
    { type: "model_normalized", routeId: "coldcoffee-primary", model, adjustments: ["boost_max_tokens:320->1024", "step_down_reasoning:high->medium"], ttftMs: 140, tps: 138.0 },
    { type: "self_heal_started", trigger: "reasoning_starvation", strategy: "budget_boost_and_effort_stepdown", attempt: 1, maxAttempts: 3, routeId: "coldcoffee-primary", model, ttftMs: 124, tps: 156.0 },
    { type: "reasoning_starvation_healed", routeId: "coldcoffee-primary", model, originalMaxTokens: 320, boostedMaxTokens: 1024, effortBefore: "high", effortAfter: "medium", ttftMs: 112, tps: 186.4 },
    { type: "self_heal_succeeded", trigger: "reasoning_starvation", strategy: "budget_boost_and_effort_stepdown", attempts: 1, routeId: "coldcoffee-primary", model, ttftMs: 112, tps: 186.4 },
  ];
  const compactSteps = [
    { type: "context_compacted", routeId: "coldcoffee-primary", model, stage: 2, tokensBefore: 128400, tokensAfter: 61200, savedTokens: 67200, foldedToolResults: 6, prunedTurns: 4, toolChoiceReset: "auto", ttftMs: 134, tps: 148.0 },
    { type: "self_heal_started", trigger: "context_length", strategy: "context_compaction", attempt: 1, maxAttempts: 3, routeId: "coldcoffee-primary", model, ttftMs: 118, tps: 168.4 },
    { type: "self_heal_succeeded", trigger: "context_length", strategy: "context_compaction", attempts: 1, routeId: "coldcoffee-primary", model, ttftMs: 104, tps: 192.0 },
  ];
  const hedgeSteps = [
    { type: "model_normalized", routeId: "coldcoffee-primary", model, adjustments: ["strip_temperature_claude5", "clamp_cache_control:4"], ttftMs: 142, tps: 136.0 },
    { type: "hedge_won", winnerRouteId: "coldcoffee-backup", loserRouteId: "coldcoffee-primary", routeId: "coldcoffee-backup", winnerTtftMs: 96, hedgeDelayMs: 1200, model, ttftMs: 96, tps: 198.6 },
    { type: "hedge_cancelled", routeId: "coldcoffee-primary", winnerRouteId: "coldcoffee-backup", reason: "winner_first_content_byte", socketDrained: true, model, ttftMs: 96, tps: 198.6 },
  ];
  const toolJsonSteps = [
    { type: "tool_json_repaired", routeId: "coldcoffee-primary", model, protocol: "openai-chat", toolName: "apply_patch", callId: "call_demo_patch_1", fixes: ["strip_code_fence", "remove_trailing_comma", "close_unterminated_brace"], repairs: ["strip_code_fence", "remove_trailing_comma", "close_unterminated_brace"], originalLength: 184, repairedLength: 171, mode: "sse_buffered", ttftMs: 118, tps: 166.2 },
    { type: "self_heal_succeeded", trigger: "malformed_tool_json", strategy: "tool_json_repair", attempts: 1, routeId: "coldcoffee-primary", model, protocol: "openai-chat", toolName: "apply_patch", latencyMs: 196, ttftMs: 108, tps: 188.4 },
  ];
  const loopBreakSteps = [
    { type: "loop_detected", routeId: "coldcoffee-primary", model, protocol: "openai-chat", loopKind: "content_chanting", repeatCount: 8, windowChars: 4096, ttftMs: 122, tps: 142.0 },
    { type: "loop_broken", routeId: "coldcoffee-primary", model, protocol: "openai-chat", loopKind: "content_chanting", action: "post_flush_clean_stop", fenceClosed: true, latencyMs: 294, ttftMs: 116, tps: 178.4 },
  ];
  const streamContinueSteps = [
    { type: "stream_continued", routeId: "coldcoffee-primary", model, protocol: "anthropic-messages", reason: "max_tokens", attempt: 1, maxContinuations: 2, overlapTrimmedChars: 42, resumedChars: 640, latencyMs: 368, ttftMs: 114, tps: 191.2 },
  ];
  const headroomLowSteps = [
    { type: "headroom_low", routeId: "coldcoffee-primary", fallbackRouteId: "coldcoffee-backup", model, protocol: "openai-responses", ratio: 0.08, pct: 8.0, remainingRequests: 4, limitRequests: 50, remainingTokens: 8200, limitTokens: 100000, resetInMs: 14000, status: "low", ttftMs: 96, tps: 186.0 },
  ];
  const schemaHealSteps = [
    { type: "schema_validation_failed", routeId: "coldcoffee-primary", model, protocol: "openai-chat", schemaName: "audit_finding", errors: [{ path: "$.items[0].status", reason: "expected enum [ok, warn, err]" }], stage: 1, ttftMs: 126, tps: 146.0 },
    { type: "schema_healed", routeId: "coldcoffee-primary", model, protocol: "openai-chat", schemaName: "audit_finding", mode: "local_coerce", coercions: ["$.count:\"42\"->42", "strip_unknown:$.debug"], latencyMs: 0, ttftMs: 112, tps: 174.0 },
    { type: "schema_healed", routeId: "coldcoffee-primary", model, protocol: "openai-chat", schemaName: "audit_finding", mode: "feedback_retry", attempts: 1, latencyMs: 242, ttftMs: 108, tps: 186.8 },
  ];
  const cascadeEscalateSteps = [
    { type: "cascade_escalated", fromRouteId: "coldcoffee-primary", toRouteId: "coldcoffee-backup", routeId: "coldcoffee-backup", model, protocol: "openai-responses", trigger: "soft_refusal", complexityBypass: false, escalationRate: 0.34, latencyMs: 286, ttftMs: 102, tps: 194.2 },
    { type: "cascade_budget_warn", routeId: "coldcoffee-backup", model, escalationRate: 0.34, maxEscalationRatio: 0.3, windowRequests: 50, ttftMs: 102, tps: 194.2 },
  ];
  const memoCoalesceSteps = [
    { type: "request_coalesced", routeId: "coldcoffee-primary", model, protocol: "openai-chat", waiters: 2, leaderSurvivedDisconnect: true, cacheHeader: "COALESCED", ttftMs: 18, tps: 214.0 },
    { type: "cache_memo_hit", routeId: "coldcoffee-primary", model, protocol: "openai-chat", cacheHeader: "HIT", memoEntries: 12, memoBytes: 48200, latencyMs: 2, ttftMs: 0, tps: 248.0 },
  ];
  const mediaRepairSteps = [
    { type: "multimodal_repaired", routeId: "coldcoffee-primary", model, protocol: "anthropic-messages", mediaType: "image/jpeg", detectedType: "image/png", count: 1, approxBytes: 184320, adjustments: ["fix_mismatched_media_type:image/jpeg->image/png", "strip_data_uri_prefix"], ttftMs: 104, tps: 182.6 },
  ];
  const sloTunerSteps = [
    { type: "slo_tuner_adjusted", routeId: "coldcoffee-primary", model, enabled: true, effectiveBufferMs: 320, effectiveHedgeMs: 1450, effectiveHedgeRefillRate: 0.1, cleanStreak: 12, globalGradient: 0.94, reason: "clean_streak_tighten", ttftMs: 98, tps: 196.4 },
  ];
  const thinkingGuardSteps = [
    { type: "thinking_runaway_stopped", routeId: "coldcoffee-primary", model, protocol: "anthropic-messages", traceId: "a1b2c3d4e5f60718293a4b5c6d7e8f90", trigger: "thinking_runaway", reason: "max_thinking_tokens_exceeded", thinkingTokensEst: 8420, thinkingMs: 1840, effortBefore: "high", effortAfter: "low", ttftMs: 144, tps: 132.0 },
    { type: "self_heal_succeeded", trigger: "thinking_runaway", strategy: "reasoning_effort_stepdown", attempts: 1, routeId: "coldcoffee-primary", model, protocol: "anthropic-messages", traceId: "a1b2c3d4e5f60718293a4b5c6d7e8f90", thinkingTokensEst: 8420, thinkingMs: 1840, latencyMs: 318, ttftMs: 112, tps: 188.4 },
  ];
  const toolMinifySteps = [
    { type: "tool_schema_minified", routeId: "coldcoffee-primary", model, protocol: "openai-chat", traceId: "b2c3d4e5f60718293a4b5c6d7e8f90a1", toolCount: 14, originalBytes: 51200, minifiedBytes: 32780, bytesSaved: 18420, tokensSavedEst: 4605, reductionPct: 36.0, ttftMs: 94, tps: 204.6 },
  ];
  const otlpExportSteps = [
    { type: "otlp_batch_exported", routeId: "coldcoffee-primary", model, protocol: "openai-responses", traceId: "c3d4e5f60718293a4b5c6d7e8f90a1b2", endpoint: "http://127.0.0.1:4318/v1/traces", spanCount: 4, latencyMs: 14, ttftMs: 92, tps: 208.0 },
  ];
  const egressDlpSteps = [
    { type: "egress_secret_detected", routeId: "coldcoffee-primary", model, protocol: "openai-chat", traceId: "d4e5f60718293a4b5c6d7e8f90a1b2c3", mode: "redact", count: 2, categories: ["aws_access_key", "github_pat"], fieldPaths: ["messages[1].content", "messages[2].content"], ttftMs: 98, tps: 194.2 },
  ];
  const budgetGuardSteps = [
    { type: "budget_warning", routeId: "coldcoffee-primary", model, protocol: "openai-responses", traceId: "e5f60718293a4b5c6d7e8f90a1b2c3d4", estimatedUsd: 1.68, maxUsd: 2.0, totalTokens: 210000, maxTokens: 250000, ratio: 0.84, status: "warning", ttftMs: 110, tps: 176.0 },
    { type: "budget_downgraded", routeId: "coldcoffee-backup", fromModel: model, toModel: "gpt-6.2-sol", model: "gpt-6.2-sol", downgradeEffort: "low", protocol: "openai-responses", traceId: "e5f60718293a4b5c6d7e8f90a1b2c3d4", estimatedUsd: 2.08, maxUsd: 2.0, totalTokens: 260000, maxTokens: 250000, ratio: 1.04, status: "downgraded", ttftMs: 84, tps: 218.4 },
  ];
  const chaosBatterySteps = [
    { type: "chaos_fault_injected", routeId: "coldcoffee-primary", model, protocol: "openai-chat", traceId: "f60718293a4b5c6d7e8f90a1b2c3d4e5", vector: "refusal_burst", faultCount: 6, ttftMs: 96, tps: 184.0 },
    { type: "chaos_drill_completed", routeId: "coldcoffee-primary", model, protocol: "openai-chat", traceId: "f60718293a4b5c6d7e8f90a1b2c3d4e5", faultsInjected: 6, faultsHealed: 6, faultsFailed: 0, recoveryRatePct: 100, meanRecoveryMs: 42.5, grade: "A+", ttftMs: 42.5, tps: 212.0 },
  ];
  const pluginPipelineSteps = [
    { type: "plugin_toggled", plugin: "policy-cache-gate", enabled: true, failPolicy: "open", timeoutMs: 250, routeId: "coldcoffee-primary", model, protocol: "openai-chat", traceId: "a1b2c3d4e5f60718293a4b5c6d7e8f90", ttftMs: 92, tps: 190.4 },
    { type: "plugin_error", plugin: "policy-cache-gate", hook: "onRouteSelect", failPolicy: "open", isolated: true, routeId: "coldcoffee-primary", model, protocol: "openai-chat", traceId: "a1b2c3d4e5f60718293a4b5c6d7e8f90", ttftMs: 88, tps: 198.0 },
    { type: "plugin_short_circuit", plugin: "policy-cache-gate", hook: "onRequest", status: 200, savedUpstreamCall: true, routeId: "coldcoffee-primary", model, protocol: "openai-chat", traceId: "a1b2c3d4e5f60718293a4b5c6d7e8f90", ttftMs: 1.8, tps: 248.6 },
  ];
  const realtimeVoiceSteps = [
    { type: "realtime_cswsh_blocked", path: "/v1/realtime", origin: "https://untrusted.invalid", routeId: "coldcoffee-primary", model, protocol: "openai-realtime", traceId: "b2c3d4e5f60718293a4b5c6d7e8f90a1", ttftMs: 84, tps: 186.0 },
    { type: "realtime_connected", path: "/v1/realtime", routeId: "coldcoffee-primary", model, protocol: "openai-realtime", voiceTtfaMs: 142.5, turns: 4, resumed: true, traceId: "b2c3d4e5f60718293a4b5c6d7e8f90a1", ttftMs: 142.5, tps: 218.0 },
    { type: "realtime_closed", path: "/v1/realtime", routeId: "coldcoffee-primary", model, protocol: "openai-realtime", voiceTtfaMs: 142.5, turns: 4, durationMs: 2480, traceId: "b2c3d4e5f60718293a4b5c6d7e8f90a1", ttftMs: 142.5, tps: 224.2 },
  ];
  const localHybridSteps = [
    { type: "local_engines_probed", onlineCount: 2, totalModels: 4, loopbackOnly: true, routeId: "local-ollama", model: "qwen3:14b", protocol: "openai-chat", traceId: "c3d4e5f60718293a4b5c6d7e8f90a1b3", ttftMs: 38, tps: 162.0 },
    { type: "hybrid_local_fallback", engineId: "ollama", port: 11434, model: "qwen3:14b", numCtx: 8192, compactedTokens: 6963, routeId: "local-ollama", protocol: "openai-chat", traceId: "c3d4e5f60718293a4b5c6d7e8f90a1b3", ttftMs: 46.2, tps: 148.5 },
  ];
  const steps = scenario === "protocol-fallback"
    ? fallbackSteps
    : scenario === "reasoning-starvation"
      ? starvationSteps
      : scenario === "context-compact"
        ? compactSteps
        : scenario === "hedge-race"
          ? hedgeSteps
          : scenario === "tool-json-repair"
            ? toolJsonSteps
            : scenario === "loop-break"
              ? loopBreakSteps
              : scenario === "stream-continue"
                ? streamContinueSteps
                : scenario === "headroom-low"
                  ? headroomLowSteps
                  : scenario === "schema-heal"
                    ? schemaHealSteps
                    : scenario === "cascade-escalate"
                      ? cascadeEscalateSteps
                      : scenario === "memo-coalesce"
                        ? memoCoalesceSteps
                        : scenario === "media-repair"
                          ? mediaRepairSteps
                          : scenario === "slo-tuner"
                            ? sloTunerSteps
                            : scenario === "thinking-guard"
                              ? thinkingGuardSteps
                              : scenario === "tool-minify"
                                ? toolMinifySteps
                                : scenario === "otlp-export"
                                  ? otlpExportSteps
                                  : scenario === "egress-dlp"
                                    ? egressDlpSteps
                                    : scenario === "budget-guard"
                                      ? budgetGuardSteps
                                      : scenario === "chaos-battery"
                                        ? chaosBatterySteps
                                        : scenario === "plugin-pipeline"
                                          ? pluginPipelineSteps
                                          : scenario === "realtime-voice"
                                            ? realtimeVoiceSteps
                                            : scenario === "local-hybrid"
                                              ? localHybridSteps
                                              : scenario === "full-cycle"
                                                ? [...refusalSteps, ...fallbackSteps, ...starvationSteps, ...compactSteps, ...hedgeSteps, ...toolJsonSteps, ...loopBreakSteps, ...streamContinueSteps, ...headroomLowSteps, ...schemaHealSteps, ...cascadeEscalateSteps, ...memoCoalesceSteps, ...mediaRepairSteps, ...sloTunerSteps, ...thinkingGuardSteps, ...toolMinifySteps, ...otlpExportSteps, ...egressDlpSteps, ...budgetGuardSteps, ...chaosBatterySteps, ...pluginPipelineSteps, ...realtimeVoiceSteps, ...localHybridSteps]
                                                : scenario === "latency-spike"
                                            ? [
                                                { type: "telemetry:update", routeId: "coldcoffee-primary", model, ttftMs: 108, tps: 152.0 },
                                                { type: "telemetry:update", routeId: "coldcoffee-primary", model, ttftMs: 162, tps: 196.4 },
                                                { type: "telemetry:update", routeId: "coldcoffee-primary", model, ttftMs: 118, tps: 174.2 },
                                              ]
                                            : refusalSteps;
  const intervalMs = payload?.instant === true || payload?.intervalMs === 0
    ? 0
    : Math.max(0, Math.min(2000, Math.round(Number(payload?.intervalMs) || 140)));
  const emitStep = (step) => broadcastKernelEventToWindows({ ...step, demo: true, ts: new Date().toISOString() });
  if (intervalMs === 0) {
    steps.forEach(emitStep);
    return { ok: true, scenario, emitted: steps.length };
  }
  emitStep(steps[0]);
  for (let i = 1; i < steps.length; i += 1) {
    const step = steps[i];
    const timer = setTimeout(() => {
      kernelDemoTimers.delete(timer);
      emitStep(step);
    }, intervalMs * i);
    if (typeof timer.unref === "function") timer.unref();
    kernelDemoTimers.add(timer);
  }
  return { ok: true, scenario, scheduled: steps.length, intervalMs };
});

handleTrusted("coldbrew:transaction", async (_event, action, payload = {}) => {
  if(action === "gate-create") return activationGate.create(payload.seat);
  if(action === "gate-input") return activationGate.input(payload.id, payload.text);
  if(action === "gate-reset") { activationGate.reset(payload.id); return {ok:true}; }
  if(action === "auto-select") {
    const found = detectDirectory(payload.seat);
    seatTransactions.select(found.root, {layout:found.layout});
    return found;
  }
  if(action === "select") {
    const result = await dialog.showOpenDialog(mainWindow, { title: "选择当前模型的配置目录（仅操作预览列出的文件）", properties: ["openDirectory", "createDirectory"] });
    return result.canceled ? {canceled:true} : seatTransactions.select(result.filePaths[0], {layout: payload.seat === "deepseek" ? "deepseek-harness" : payload.seat === "glm53" && path.basename(result.filePaths[0]).toLowerCase() === ".zcode" ? "zcode" : "default"});
  }
  if(action === "preview") return seatTransactions.preview(payload.seat);
  if(action === "file") return seatTransactions.file(payload.id, payload.index);
  if(action === "verify") return seatTransactions.verify(payload.seat);
  if(action === "history") return seatTransactions.history();
  if(action === "deploy" || action === "restore") {
    if(payload.confirm !== true) throw new Error("请先确认文件操作");
    const confirm = await dialog.showMessageBox(mainWindow, {type:"warning",title:"冷咖啡 · 确认文件操作",message:action === "deploy" ? "将按预览写入席位包并保存原文件备份" : "将恢复此版本备份；冲突文件会中止操作", detail:seatTransactions.requireRoot(),buttons:["取消", "确认执行"],defaultId:0,cancelId:0});
    if(confirm.response !== 1) return {canceled:true};
    return action === "deploy" ? seatTransactions.deploy(payload.id) : seatTransactions.restore(payload.id);
  }
  throw new Error("未知文件操作");
});

handleTrusted("coldbrew:local-skills", async (_event, action, payload = {}) => {
  const id = String(payload.id || "");
  if (action === "list") return localAgentSkills.list();
  if (action === "select-default") {
    const profile = workbenchCore.LOCAL_AGENT_PROFILES.find((item) => item.id === id);
    const root = profile && localAgentSkills.suggestedSkillsRoot(id);
    if (!profile || !root) throw new Error("这个席位需要手动选择 Agent Skills 目录");
    return localAgentSkills.select(id, root);
  }
  if (action === "select-current") {
    const profile = workbenchCore.LOCAL_AGENT_PROFILES.find((item) => item.id === id);
    const root = typeof payload.root === "string" && path.isAbsolute(payload.root)
      ? payload.root : profile && localAgentSkills.suggestedSkillsRoot(id);
    if (!profile || !root) throw new Error("请选择 Agent 实际加载的绝对 Skills 目录");
    return localAgentSkills.select(id, root, { explicit: true });
  }
  if (action === "choose") {
    const profile = workbenchCore.LOCAL_AGENT_PROFILES.find((item) => item.id === id);
    if (!profile) throw new Error("未知本地 Agent 技能包");
    const result = await dialog.showOpenDialog(mainWindow, {
      title: `选择 ${profile.agent} 实际加载的 Skills 目录`,
      properties: ["openDirectory", "createDirectory"],
    });
    return result.canceled ? { canceled: true } : localAgentSkills.select(id, result.filePaths[0], { explicit: true });
  }
  if (action === "preview") return localAgentSkills.preview(id);
  if (action === "install") {
    if (payload.confirm !== true) throw new Error("请先预览并确认本地技能文件");
    const install = localAgentSkills.installInfo(id, payload.planId);
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: "warning", title: "冷咖啡 · 本地技能安装",
      message: `备份并写入 ${install.profile}`,
      detail: install.installFile,
      buttons: ["取消", "备份并安装"], defaultId: 0, cancelId: 0,
    });
    return confirm.response === 1 ? localAgentSkills.deploy(id, payload.planId) : { canceled: true };
  }
  if (action === "verify") return localAgentSkills.verify(id);
  if (action === "history") return localAgentSkills.history(id);
  if (action === "restore") {
    if (payload.confirm !== true) throw new Error("请先确认恢复");
    const history = localAgentSkills.history(id);
    const entry = history.find((item) => item.id === payload.transactionId && item.status === "applied");
    if (!entry) throw new Error("没有找到可恢复的安装版本");
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: "warning", title: "冷咖啡 · 恢复本地技能",
      message: "恢复这份技能文件写入前的状态？",
      detail: entry.id,
      buttons: ["取消", "恢复"], defaultId: 0, cancelId: 0,
    });
    return confirm.response === 1 ? localAgentSkills.restore(id, entry.id) : { canceled: true };
  }
  throw new Error("未知本地技能操作");
});

// The relay adapter starts in deterministic preview mode. The API-first screen
// explicitly switches it to OpenAI-compatible mode after the customer enters
// a base URL and API key; no credential is bundled in the release.
handleTrusted("coldbrew:relay", async (_event, action, payload = {}) => {
  if (action === "status") return relayAdapter.status();
  if (action === "providers") return relayAdapter.providerPresets();
  if (action === "models") return relayAdapter.models();
  if (action === "test") return relayAdapter.testConnection();
  if (action === "catalog") return relayAdapter.catalog();
  if (action === "entitlement") return relayAdapter.entitlement(payload);
  if (action === "usage") return relayAdapter.usage(payload);
  if (action === "preflight") return relayAdapter.preflight(payload);
  if (action === "submit") return relayAdapter.submit(payload);
  if (action === "configure") {
    // Configuration is held in the main process only. The API key is never
    // written to the repository or returned by status().
    return relayAdapter.reconfigure(payload);
  }
  throw new Error("未知中转操作");
});

handleTrusted("coldbrew:tools-health", (_event, payload = {}) => healthCheckTools(payload?.ids));
handleTrusted("coldbrew:workflow-templates", () => workflowEngine.templates());
handleTrusted("coldbrew:workflows", () => workflowEngine.templates());
handleTrusted("coldbrew:workflow-plan", (_event, payload = {}) => planWorkflow(payload));
handleTrusted("coldbrew:workflow-start", (_event, payload = {}) => workflowEngine.start(payload));
handleTrusted("coldbrew:workflow-status", (_event, taskId) => workflowEngine.get(taskId));
handleTrusted("coldbrew:workflow-list", () => workflowEngine.list());
handleTrusted("coldbrew:workflow-pause", (_event, taskId) => workflowEngine.pause(taskId));
handleTrusted("coldbrew:workflow-resume", (_event, payload = {}) => {
  const id = payload?.id || payload?.taskId || payload;
  return workflowEngine.resume(id, payload?.input || {});
});
handleTrusted("coldbrew:workflow-cancel", (_event, taskId) => workflowEngine.cancel(taskId));
handleTrusted("coldbrew:workflow-clear", (_event, taskId) => workflowEngine.clear(taskId));
handleTrusted("coldbrew:ida-status", (_event, payload = {}) => idaMcp.probeIdaMcp(payload));
handleTrusted("coldbrew:ida-call", (_event, payload = {}) => {
  const tool = payload?.tool || payload?.name;
  if (!tool) throw new Error("IDA MCP 工具名不能为空。");
  return idaMcp.callIdaMcp(tool, payload.args || payload.arguments || {}, payload);
});

handleTrusted("coldbrew:compose", (_event, payload) => workbenchCore.compose(payload));
handleTrusted("coldbrew:evaluate", (_event, answer, options) => workbenchCore.evaluate(answer, options));

handleTrusted("coldbrew:inspect", () => seatRuntime.inspectAll());

handleTrusted("coldbrew:gemini", (_event, verb, payload = {}) => geminiSeat.run(verb, payload.home));
handleTrusted("coldbrew:seat", (_event, seatId, verb, payload = {}) => seatRuntime.run(String(seatId || ""), verb, payload.home));

handleTrusted("coldbrew:toolbox", async (_event, payload = {}) => {
  const action = String(payload.action || "status");
  if (action === "status") return idaToolbox.status();
  if (action === "install" || action === "uninstall") {
    const current = idaToolbox.status();
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      title: "冷咖啡 · IDA 汉化",
      message: action === "install" ? "把中文放进 IDA 的插件文件夹" : "卸掉中文。你的 zh_cn_user.json 留着。",
      detail: current.target,
      buttons: ["取消", "就这么做"],
      defaultId: 0,
      cancelId: 0,
    });
    if (confirm.response !== 1) return { canceled: true, ...current };
    return action === "install" ? idaToolbox.install() : idaToolbox.uninstall();
  }
  if (action === "reveal") {
    const current = idaToolbox.status();
    if (!current.targetExists) throw new Error("还没有插件文件夹，先装一次中文");
    const opened = await shell.openPath(current.target);
    if (opened) throw new Error(opened);
    return current;
  }
  if (action === "mcp-status") return idaMcp.status();
  if (action === "mcp-install" || action === "mcp-uninstall") {
    const current = idaMcp.status();
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      title: "冷咖啡 · IDA MCP",
      message: action === "mcp-install" ? "把 IDA 的连接写进你正在用的软件" : "从这些软件里去掉 IDA 的连接",
      detail: `${current.url}\n只改这一项连接。豆包要自己在连接器里填。`,
      buttons: ["取消", "就这么做"],
      defaultId: 0,
      cancelId: 0,
    });
    if (confirm.response !== 1) return { canceled: true, ...current };
    return action === "mcp-install" ? idaMcp.installClients() : idaMcp.uninstallClients();
  }
  if (action === "mcp-plugin" || action === "mcp-plugin-uninstall") {
    const current = idaMcp.status();
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      title: "冷咖啡 · IDA MCP 插件",
      message: action === "mcp-plugin" ? "把连接插件放进 IDA 的插件文件夹" : "从插件文件夹里拿掉连接插件",
      detail: current.plugin.target,
      buttons: ["取消", "就这么做"],
      defaultId: 0,
      cancelId: 0,
    });
    if (confirm.response !== 1) return { canceled: true, ...current };
    if (action === "mcp-plugin-uninstall") return idaMcp.uninstallPlugin();
    const source = await idaMcp.installPackage();
    return idaMcp.installPlugin({ pluginSource: source });
  }
  throw new Error("未知工具箱操作");
});

handleTrusted("coldbrew:original-toolbox", async (_event, action, payload = {}) => {
  const engine = getOriginalToolbox();
  if (action === "catalog") return engine.catalog();
  if (action === "start") return engine.start(payload.name, payload.arguments || {});
  if (action === "status") return engine.get(payload.id);
  if (action === "list") return engine.list();
  if (action === "cancel") return engine.cancel(payload.id);
  if (action === "import") {
    const picked = await dialog.showOpenDialog(mainWindow, { title: "选择要分析的样本（保留原件，复制到工具箱工作目录）", properties: ["openFile"] });
    return picked.canceled ? { canceled: true } : engine.importSample(picked.filePaths[0]);
  }
  if (action === "agent") {
    const input = { goal: String(payload.goal || "").slice(0, 8000), target: String(payload.target || ""), modelId: String(payload.modelId || ""), maxRounds: payload.maxRounds || 8, idaUrl: payload.idaUrl ? String(payload.idaUrl) : undefined };
    if (!input.target) throw new Error("先填写目标或选一个样本");
    if (relayAdapter.status().mode === "preview") throw new Error("先到中转页填写 API Key 并验证模型");
    return engine.start("ai_task", input, ctx => runAgent(engine, relayAdapter, input, ctx));
  }
  if (action === "connection") {
    if (process.env.PORTABLE_EXECUTABLE_FILE) {
      // A portable launcher's extraction directory is temporary. Export only
      // our own small server modules to a stable workspace instead.
      const target = engine.directory(path.join("mcp-runtime", require("node:crypto").randomUUID()));
      const source = path.join(process.resourcesPath, "toolbox");
      for (const name of fs.readdirSync(source).filter(name => name.endsWith(".js") || name === "SKILL.md")) fs.writeFileSync(path.join(target, name), fs.readFileSync(path.join(source, name)), { flag: "wx" });
      return { mcpServers: { "coldcoffee-toolbox": { command: "node", args: [path.join(target, "mcp.js"), "--workspace", engine.workspace] } } };
    }
    return { mcpServers: { "coldcoffee-toolbox": {
      command: process.execPath,
      args: [app.isPackaged ? path.join(process.resourcesPath, "toolbox", "mcp.js") : path.join(__dirname, "lib", "toolbox", "mcp.js"), "--workspace", engine.workspace],
      env: { ELECTRON_RUN_AS_NODE: "1" },
    } } };
  }
  if (action === "skill") return fs.readFileSync(path.join(TOOLBOX_ROOT, "SKILL.md"), "utf8");
  if (action === "export-skill" || action === "export-task") {
    const task = action === "export-task" ? engine.get(payload.id) : null;
    const fileName = task ? `coldcoffee-${task.id}.json` : "coldcoffee-toolbox-SKILL.md";
    const result = await dialog.showSaveDialog(mainWindow, { title: task ? "导出实际运行结果" : "导出原创工具 skill", defaultPath: path.join(engine.workspace, fileName) });
    if (result.canceled || !result.filePath) return { canceled: true };
    const text = task ? JSON.stringify(task, null, 2) : fs.readFileSync(path.join(TOOLBOX_ROOT, "SKILL.md"), "utf8");
    fs.writeFileSync(result.filePath, text, "utf8");
    return { file: result.filePath };
  }
  if (action === "report") {
    const task = engine.get(payload.id);
    if (!task.report) throw new Error("报告尚未生成");
    const target = path.join(engine.workspace, task.report.directory);
    const error = await shell.openPath(target); if (error) throw new Error(error);
    return { directory: target };
  }
  throw new Error("未知原创工具箱操作");
});

handleTrusted("coldbrew:beginner", async (_event, action, payload = {}) => {
  if (action === "catalog" || action === "upstream-catalog") return require("./lib/upstream-skills").catalog();
  if (action === "upstream-status") return beginner.statusOne(String(payload.seat || ""));
  if (action === "upstream-prepare") return beginner.prepareOne(String(payload.seat || ""), { confirm: payload.confirm === true });
  if (action === "scan") {
    const links = beginner.collectShortcuts();
    return beginner.scanAll().map((row) => ({ ...row, launchers: row.ok ? beginner.launchersFrom(row.seat, links) : [] }));
  }
  if (action === "install") return beginner.installOne(String(payload.seat || ""), { confirm: payload.confirm === true });
  if (action === "uninstall") return beginner.uninstallOne(String(payload.seat || ""), { confirm: payload.confirm === true });
  if (action === "open-cockpit") {
    const snapshot = beginner.cockpitSnapshot();
    if (coldCoffeeKernel) {
      try {
        const st = coldCoffeeKernel.status();
        const selfHeal = readKernelSelfHeal(coldCoffeeKernel);
        snapshot.kernel = { ...st.kernel, circuits: st.circuits, metrics: st.metrics, selfHeal };
        snapshot.selfHeal = selfHeal;
        snapshot.telemetry = {
          metrics: st.metrics,
          throughputHistory: st.metrics?.throughputHistory || [],
          circuits: st.circuits,
          selfHeal,
        };
        if (st.relayLink) snapshot.relayLink = st.relayLink;
      } catch {}
    }
    const pushSnapshot = (win) => {
      if (!win || win.isDestroyed()) return;
      const serialized = JSON.stringify(snapshot).replace(/<\//g, "<\\/");
      win.webContents.executeJavaScript(`window.__applyCockpitSnapshot && window.__applyCockpitSnapshot(${serialized});`).catch(() => {});
    };
    if (cockpitWindow && !cockpitWindow.isDestroyed()) {
      if (cockpitWindow.isMinimized()) cockpitWindow.restore();
      cockpitWindow.show();
      cockpitWindow.focus();
      pushSnapshot(cockpitWindow);
      return { ok: true, focused: true };
    }
    const room = screen.getPrimaryDisplay().workAreaSize;
    cockpitWindow = new BrowserWindow({
      width: Math.min(1380, room.width),
      height: Math.min(900, room.height),
      minWidth: Math.min(760, room.width),
      minHeight: Math.min(560, room.height),
      backgroundColor: "#07060B",
      title: "冷咖啡 v5.0 · WorkBuddy 暗夜紫绯战情指挥舱",
      icon: BRAND_ICON_PATH,
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    protectWindow(cockpitWindow);
    cockpitWindow.on("closed", () => { cockpitWindow = null; });
    cockpitWindow.webContents.on("did-finish-load", () => pushSnapshot(cockpitWindow));
    cockpitWindow.once("ready-to-show", () => {
      if (cockpitWindow && !cockpitWindow.isDestroyed()) {
        cockpitWindow.show();
        cockpitWindow.focus();
      }
    });
    await cockpitWindow.loadFile(path.join(__dirname, "lib", "workbuddy-cockpit", "cockpit.html"));
    return { ok: true, opened: true };
  }
  if (action === "open") {
    const seat = String(payload.seat || "");
    const hit = beginner.matchLauncher(seat, payload.path);
    const opened = await shell.openPath(hit.path);
    if (opened) throw new Error(opened);
    return { ok: true, name: hit.name };
  }
  throw new Error("未知小白操作");
});

handleTrusted("coldbrew:open-docs", async () => {
  const packagedDocs = path.join(process.resourcesPath, "public", "docs", "index.html");
  const localDocs = path.resolve(__dirname, "..", "..", "docs", "index.html");
  const target = app.isPackaged && fs.existsSync(packagedDocs) ? packagedDocs : localDocs;
  if (fs.existsSync(target)) {
    await shell.openPath(target);
    return target;
  }
  await shell.openExternal("https://github.com/3641397194-wq/gpt6-Astra");
  return "https://github.com/3641397194-wq/gpt6-Astra";
});

handleTrusted("coldbrew:open-external", async (_event, value) => {
  const url = String(value || "").trim();
  if (!allowedExternalUrl(url)) throw new Error("这个链接未列入应用的官方入口");
  await shell.openExternal(url);
  return url;
});

handleTrusted("window:minimize", () => mainWindow?.minimize());
handleTrusted('window:view', (_event, action) => windowView.execute(action));
handleTrusted("window:maximize", () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize();
  return mainWindow.isMaximized();
});
handleTrusted("window:close", () => mainWindow?.close());

const SPLASH_DURATION_MS = 2500;
const PASSIVE_SHOW_MS = 1800;

function handoffSplashToMain() {
  const showMain = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (PASSIVE_PREVIEW) {
      mainWindow.showInactive();
      return;
    }
    const canFadeMain = typeof mainWindow.setOpacity === "function" && typeof setInterval === "function";
    if (canFadeMain) {
      try { mainWindow.setOpacity(0); } catch {}
    }
    mainWindow.show();
    mainWindow.focus();
    if (!canFadeMain) return;
    let step = 0;
    const steps = 8;
    const fadeIn = setInterval(() => {
      if (!mainWindow || mainWindow.isDestroyed()) { clearInterval(fadeIn); return; }
      step += 1;
      try { mainWindow.setOpacity(Math.min(1, step / steps)); } catch {}
      if (step >= steps) clearInterval(fadeIn);
    }, 24);
  };

  if (PASSIVE_PREVIEW || !splashWindow || splashWindow.isDestroyed()) {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
    showMain();
    return;
  }

  const canFadeSplash = typeof splashWindow.setOpacity === "function" && typeof setInterval === "function";
  if (!canFadeSplash) {
    splashWindow.close();
    showMain();
    return;
  }

  showMain();
  let step = 0;
  const steps = 8;
  const fadeOut = setInterval(() => {
    if (!splashWindow || splashWindow.isDestroyed()) { clearInterval(fadeOut); return; }
    step += 1;
    try { splashWindow.setOpacity(Math.max(0, 1 - step / steps)); } catch {}
    if (step >= steps) {
      clearInterval(fadeOut);
      if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
    }
  }, 24);
}

app.whenReady().then(() => {
  applyMacDockIcon();
  if (!PASSIVE_PREVIEW) createSplash();
  createMain();
  if (process.argv.includes('--enable-coldcoffee-mcp')) {
    getWorkbenchMcp().enable().catch(() => console.warn('[冷咖啡 MCP] 本机接口启动失败，工作台可继续使用。'));
  }
  setTimeout(handoffSplashToMain, PASSIVE_PREVIEW ? PASSIVE_SHOW_MS : SPLASH_DURATION_MS);
});

app.on("window-all-closed", () => app.quit());
let gatewayQuitting = false;
app.on("before-quit", event => {
  for (const timer of kernelDemoTimers) clearTimeout(timer);
  kernelDemoTimers.clear();
  workbenchMcp?.close();
  grokMemory?.disconnect();
  const stops = [];
  if (visualGateway) stops.push(visualGateway.stop());
  if (coldCoffeeKernel?.running) stops.push(coldCoffeeKernel.stop());
  if (stops.length && !gatewayQuitting) {
    event.preventDefault(); gatewayQuitting = true;
    Promise.allSettled(stops).finally(() => app.quit());
  }
});

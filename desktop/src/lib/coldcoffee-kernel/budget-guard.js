'use strict';

const { scrubText } = require('./wire-inspector');

const BUDGET_EXCEED_ACTIONS = Object.freeze({
  WARN: 'warn',
  DOWNGRADE: 'downgrade',
  BLOCK: 'block',
});

const DEFAULT_BUDGET_GUARD_OPTIONS = Object.freeze({
  enabled: false,
  maxUsdPerSession: 2.0,
  maxTokensPerSession: 250000,
  warnAtRatio: 0.80,
  onExceed: BUDGET_EXCEED_ACTIONS.WARN,
  downgradeModel: '',
  downgradeEffort: 'low',
  windowMs: 3600000,
});

/**
 * Open-source reference blended USD pricing per 1,000,000 tokens (estimated: true).
 * Callers may supply pricingOverrides per model prefix.
 * Cached-read tokens are priced strictly at cachedReadPer1M (never double-charged as uncached input).
 */
const REFERENCE_MODEL_PRICING = Object.freeze([
  Object.freeze({
    id: 'claude-opus-fable',
    pattern: /(?:claude.*(?:opus|fable)|fable-5)/i,
    inputPer1M: 15.0,
    cachedReadPer1M: 1.5,
    cacheWritePer1M: 18.75,
    outputPer1M: 75.0,
  }),
  Object.freeze({
    id: 'claude-haiku',
    pattern: /claude.*haiku/i,
    inputPer1M: 0.8,
    cachedReadPer1M: 0.08,
    cacheWritePer1M: 1.0,
    outputPer1M: 4.0,
  }),
  Object.freeze({
    id: 'claude-sonnet',
    pattern: /claude/i,
    inputPer1M: 3.0,
    cachedReadPer1M: 0.3,
    cacheWritePer1M: 3.75,
    outputPer1M: 15.0,
  }),
  Object.freeze({
    id: 'fast-mini-flash',
    pattern: /(?:mini|nano|flash|lite|fast)/i,
    inputPer1M: 0.3,
    cachedReadPer1M: 0.075,
    cacheWritePer1M: 0.3,
    outputPer1M: 1.2,
  }),
  Object.freeze({
    id: 'openai-frontier',
    pattern: /(?:gpt-6|gpt-5|o3|o1|astra|sol)/i,
    inputPer1M: 5.0,
    cachedReadPer1M: 1.25,
    cacheWritePer1M: 5.0,
    outputPer1M: 20.0,
  }),
  Object.freeze({
    id: 'openai-gpt4',
    pattern: /gpt-4/i,
    inputPer1M: 2.5,
    cachedReadPer1M: 1.25,
    cacheWritePer1M: 2.5,
    outputPer1M: 10.0,
  }),
  Object.freeze({
    id: 'gemini-pro',
    pattern: /gemini/i,
    inputPer1M: 2.5,
    cachedReadPer1M: 0.625,
    cacheWritePer1M: 2.5,
    outputPer1M: 10.0,
  }),
  Object.freeze({
    id: 'deepseek',
    pattern: /deepseek/i,
    inputPer1M: 0.55,
    cachedReadPer1M: 0.14,
    cacheWritePer1M: 0.55,
    outputPer1M: 2.19,
  }),
  Object.freeze({
    id: 'glm-kimi-qwen',
    pattern: /(?:glm|kimi|qwen|mimo|doubao|grok)/i,
    inputPer1M: 1.0,
    cachedReadPer1M: 0.25,
    cacheWritePer1M: 1.0,
    outputPer1M: 4.0,
  }),
]);

const DEFAULT_FALLBACK_PRICING = Object.freeze({
  id: 'default-blended',
  inputPer1M: 2.0,
  cachedReadPer1M: 0.5,
  cacheWritePer1M: 2.0,
  outputPer1M: 8.0,
});

function round4(val) {
  return Math.round(val * 10000) / 10000;
}

function round6(val) {
  return Math.round(val * 1000000) / 1000000;
}

function sanitizePricingEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const inputPer1M = Number(raw.inputPer1M);
  const outputPer1M = Number(raw.outputPer1M);
  if (!Number.isFinite(inputPer1M) || inputPer1M < 0 || !Number.isFinite(outputPer1M) || outputPer1M < 0) {
    return null;
  }
  const cachedRaw = Number(raw.cachedReadPer1M);
  const writeRaw = Number(raw.cacheWritePer1M);
  return {
    inputPer1M: round6(inputPer1M),
    cachedReadPer1M: Number.isFinite(cachedRaw) && cachedRaw >= 0 ? round6(cachedRaw) : round6(inputPer1M * 0.25),
    cacheWritePer1M: Number.isFinite(writeRaw) && writeRaw >= 0 ? round6(writeRaw) : round6(inputPer1M),
    outputPer1M: round6(outputPer1M),
  };
}

function normalizeBudgetGuardOptions(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_BUDGET_GUARD_OPTIONS };
  }
  const maxUsdRaw = Number(raw.maxUsdPerSession ?? raw.maxUsd);
  const maxUsdPerSession = Number.isFinite(maxUsdRaw) && maxUsdRaw > 0
    ? round6(Math.max(0.0001, Math.min(10000, maxUsdRaw)))
    : DEFAULT_BUDGET_GUARD_OPTIONS.maxUsdPerSession;

  const maxTokRaw = Number(raw.maxTokensPerSession ?? raw.maxTokens);
  const maxTokensPerSession = Number.isFinite(maxTokRaw) && maxTokRaw > 0
    ? Math.max(100, Math.min(100000000, Math.floor(maxTokRaw)))
    : DEFAULT_BUDGET_GUARD_OPTIONS.maxTokensPerSession;

  const warnRaw = Number(raw.warnAtRatio);
  const warnAtRatio = Number.isFinite(warnRaw)
    ? round4(Math.max(0.1, Math.min(0.99, warnRaw)))
    : DEFAULT_BUDGET_GUARD_OPTIONS.warnAtRatio;

  const onExceedRaw = String(raw.onExceed || DEFAULT_BUDGET_GUARD_OPTIONS.onExceed).trim().toLowerCase();
  const onExceed = (
    onExceedRaw === BUDGET_EXCEED_ACTIONS.BLOCK ||
    onExceedRaw === BUDGET_EXCEED_ACTIONS.DOWNGRADE ||
    onExceedRaw === BUDGET_EXCEED_ACTIONS.WARN
  )
    ? onExceedRaw
    : DEFAULT_BUDGET_GUARD_OPTIONS.onExceed;

  const downgradeModel = typeof raw.downgradeModel === 'string'
    ? scrubText(raw.downgradeModel.trim()).slice(0, 96)
    : DEFAULT_BUDGET_GUARD_OPTIONS.downgradeModel;

  const effortRaw = String(raw.downgradeEffort || DEFAULT_BUDGET_GUARD_OPTIONS.downgradeEffort).trim().toLowerCase();
  const downgradeEffort = (effortRaw === 'minimal' || effortRaw === 'low' || effortRaw === 'medium')
    ? effortRaw
    : DEFAULT_BUDGET_GUARD_OPTIONS.downgradeEffort;

  const windowRaw = Number(raw.windowMs);
  const windowMs = Number.isFinite(windowRaw) && windowRaw > 0
    ? Math.max(5000, Math.min(86400000, Math.floor(windowRaw)))
    : DEFAULT_BUDGET_GUARD_OPTIONS.windowMs;

  return {
    enabled: Boolean(raw.enabled),
    maxUsdPerSession,
    maxTokensPerSession,
    warnAtRatio,
    onExceed,
    downgradeModel,
    downgradeEffort,
    windowMs,
  };
}

function resolveModelPricing(model = '', pricingOverrides = null) {
  const clean = String(model || '').trim().toLowerCase();
  if (pricingOverrides && typeof pricingOverrides === 'object' && clean) {
    if (pricingOverrides[clean]) {
      const exact = sanitizePricingEntry(pricingOverrides[clean]);
      if (exact) return { id: `override:${clean}`, ...exact, estimated: true };
    }
    for (const [prefix, entry] of Object.entries(pricingOverrides)) {
      if (prefix && clean.includes(String(prefix).toLowerCase())) {
        const matched = sanitizePricingEntry(entry);
        if (matched) return { id: `override:${prefix}`, ...matched, estimated: true };
      }
    }
  }
  for (const spec of REFERENCE_MODEL_PRICING) {
    if (spec.pattern.test(clean)) {
      return {
        id: spec.id,
        inputPer1M: spec.inputPer1M,
        cachedReadPer1M: spec.cachedReadPer1M,
        cacheWritePer1M: spec.cacheWritePer1M,
        outputPer1M: spec.outputPer1M,
        estimated: true,
      };
    }
  }
  return { ...DEFAULT_FALLBACK_PRICING, estimated: true };
}

function estimateUsageCostUsd({ model = '', usage = null, pricingOverrides = null } = {}) {
  const pricing = resolveModelPricing(model, pricingOverrides);
  if (!usage || typeof usage !== 'object') {
    return {
      usd: 0,
      totalTokens: 0,
      uncachedInputTokens: 0,
      cachedReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      pricingId: pricing.id,
      estimated: true,
    };
  }
  const promptTok = Math.max(0, Math.round(Number(usage.promptTokens ?? usage.inputTokens ?? 0) || 0));
  const cachedTok = Math.min(promptTok, Math.max(0, Math.round(Number(usage.cachedTokens ?? 0) || 0)));
  const remainingAfterRead = Math.max(0, promptTok - cachedTok);
  const cacheWriteTok = Math.min(remainingAfterRead, Math.max(0, Math.round(Number(usage.cacheWriteTokens ?? 0) || 0)));
  // Strictly subtract cached read & write tokens from promptTokens so cached tokens are NEVER double-charged
  const uncachedInputTok = Math.max(0, promptTok - cachedTok - cacheWriteTok);
  const outRaw = Math.max(0, Math.round(Number(usage.outputTokens ?? 0) || 0));
  const reasoningRaw = Math.max(0, Math.round(Number(usage.reasoningTokens ?? 0) || 0));
  const outputTok = outRaw > 0 ? outRaw : reasoningRaw;

  const usd = round6(
    (uncachedInputTok * pricing.inputPer1M +
      cachedTok * pricing.cachedReadPer1M +
      cacheWriteTok * pricing.cacheWritePer1M +
      outputTok * pricing.outputPer1M) / 1000000
  );
  const totalTokens = promptTok + outputTok;

  return {
    usd,
    totalTokens,
    uncachedInputTokens: uncachedInputTok,
    cachedReadTokens: cachedTok,
    cacheWriteTokens: cacheWriteTok,
    outputTokens: outputTok,
    pricingId: pricing.id,
    estimated: true,
  };
}

function applyBudgetDowngradeToPayload(body, protocol, { downgradeModel = '', downgradeEffort = 'low' } = {}) {
  const clone = body && typeof body === 'object' ? JSON.parse(JSON.stringify(body)) : {};
  const fromModel = typeof clone.model === 'string' ? clone.model : '';
  let toModel = fromModel;
  let fromEffort = '';
  let toEffort = '';
  let changed = false;

  if (downgradeModel && downgradeModel !== fromModel) {
    clone.model = downgradeModel;
    toModel = downgradeModel;
    changed = true;
  }

  const eff = downgradeEffort || 'low';
  if (protocol === 'openai-responses') {
    fromEffort = String(clone.reasoning?.effort || '');
    if (fromEffort.toLowerCase() !== eff) {
      clone.reasoning = { ...(clone.reasoning && typeof clone.reasoning === 'object' ? clone.reasoning : {}), effort: eff };
      toEffort = eff;
      changed = true;
    }
  } else if (protocol === 'anthropic-messages') {
    fromEffort = String(clone.output_config?.effort || '');
    if (fromEffort && fromEffort.toLowerCase() !== eff) {
      clone.output_config = { ...clone.output_config, effort: eff };
      toEffort = eff;
      changed = true;
    } else if (!fromEffort) {
      clone.output_config = { ...(clone.output_config && typeof clone.output_config === 'object' ? clone.output_config : {}), effort: eff };
      toEffort = eff;
      changed = true;
    }
    if (clone.thinking && typeof clone.thinking === 'object' && Number(clone.thinking.budget_tokens) > 1024) {
      clone.thinking = { ...clone.thinking, budget_tokens: 1024 };
      changed = true;
    }
  } else if (protocol === 'google-gemini') {
    const tc = clone.generationConfig?.thinkingConfig;
    if (tc && typeof tc === 'object' && Number(tc.thinkingBudget) > 1024) {
      clone.generationConfig = {
        ...clone.generationConfig,
        thinkingConfig: { ...tc, thinkingBudget: 1024 },
      };
      toEffort = eff;
      changed = true;
    }
  } else {
    // OpenAI Chat Completions
    fromEffort = String(clone.reasoning_effort || '');
    if (fromEffort.toLowerCase() !== eff) {
      clone.reasoning_effort = eff;
      toEffort = eff;
      changed = true;
    }
  }

  return {
    payload: clone,
    changed,
    fromModel,
    toModel,
    fromEffort,
    toEffort: toEffort || eff,
  };
}

class SessionBudgetGovernor {
  constructor(options = {}) {
    this.config = normalizeBudgetGuardOptions(options.config || options);
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.maxLedgerEntries = Math.max(64, Math.min(4096, Number(options.maxLedgerEntries) || 2048));
    this.pricingOverrides = options.pricingOverrides && typeof options.pricingOverrides === 'object'
      ? { ...options.pricingOverrides }
      : null;

    this._ledger = [];
    this._warnings = 0;
    this._downgrades = 0;
    this._blocks = 0;
    this._lastStatus = 'ok';
  }

  getConfig() {
    return { ...this.config };
  }

  configure(patch = {}) {
    if (!patch || typeof patch !== 'object') {
      return this.getState();
    }
    const shouldReset = Boolean(patch.reset);
    const merged = { ...this.config };
    if (patch.enabled !== undefined) merged.enabled = Boolean(patch.enabled);
    if (patch.maxUsdPerSession !== undefined || patch.maxUsd !== undefined) {
      merged.maxUsdPerSession = patch.maxUsdPerSession ?? patch.maxUsd;
    }
    if (patch.maxTokensPerSession !== undefined || patch.maxTokens !== undefined) {
      merged.maxTokensPerSession = patch.maxTokensPerSession ?? patch.maxTokens;
    }
    if (patch.warnAtRatio !== undefined) merged.warnAtRatio = patch.warnAtRatio;
    if (patch.onExceed !== undefined) merged.onExceed = patch.onExceed;
    if (patch.downgradeModel !== undefined) merged.downgradeModel = patch.downgradeModel;
    if (patch.downgradeEffort !== undefined) merged.downgradeEffort = patch.downgradeEffort;
    if (patch.windowMs !== undefined) merged.windowMs = patch.windowMs;
    if (patch.pricingOverrides && typeof patch.pricingOverrides === 'object') {
      this.pricingOverrides = { ...patch.pricingOverrides };
    }
    this.config = normalizeBudgetGuardOptions(merged);
    if (shouldReset) {
      this.reset();
    }
    return this.getState();
  }

  reset() {
    this._ledger = [];
    this._warnings = 0;
    this._downgrades = 0;
    this._blocks = 0;
    this._lastStatus = 'ok';
    return this.getState();
  }

  _pruneExpired(nowMs = this.now()) {
    const cutoff = nowMs - this.config.windowMs;
    while (this._ledger.length > 0 && this._ledger[0].ts < cutoff) {
      this._ledger.shift();
    }
  }

  _computeWindowTotals(nowMs = this.now()) {
    this._pruneExpired(nowMs);
    let estimatedUsd = 0;
    let totalTokens = 0;
    for (const entry of this._ledger) {
      estimatedUsd += entry.usd;
      totalTokens += entry.totalTokens;
    }
    estimatedUsd = round6(estimatedUsd);
    totalTokens = Math.round(totalTokens);

    const usdRatio = this.config.maxUsdPerSession > 0 ? estimatedUsd / this.config.maxUsdPerSession : 0;
    const tokRatio = this.config.maxTokensPerSession > 0 ? totalTokens / this.config.maxTokensPerSession : 0;
    const ratio = round4(Math.max(usdRatio, tokRatio));

    let status = 'ok';
    if (this.config.enabled) {
      if (ratio >= 1.0) {
        if (this.config.onExceed === BUDGET_EXCEED_ACTIONS.BLOCK) status = 'blocked';
        else if (this.config.onExceed === BUDGET_EXCEED_ACTIONS.DOWNGRADE) status = 'downgraded';
        else status = 'warning';
      } else if (ratio >= this.config.warnAtRatio) {
        status = 'warning';
      }
    }
    this._lastStatus = status;

    return {
      estimatedUsd,
      totalTokens,
      usdRatio: round4(usdRatio),
      tokRatio: round4(tokRatio),
      ratio,
      status,
    };
  }

  recordUsage({ model = '', usage = null, routeId = '', ts = null } = {}) {
    const nowMs = ts !== null && Number.isFinite(Number(ts)) ? Number(ts) : this.now();
    const est = estimateUsageCostUsd({ model, usage, pricingOverrides: this.pricingOverrides });
    if (est.usd > 0 || est.totalTokens > 0) {
      this._ledger.push({
        ts: nowMs,
        usd: est.usd,
        totalTokens: est.totalTokens,
        model: scrubText(model).slice(0, 96),
        routeId: scrubText(routeId).slice(0, 64),
      });
      while (this._ledger.length > this.maxLedgerEntries) {
        this._ledger.shift();
      }
    }
    return {
      recorded: est,
      state: this.getState(nowMs),
    };
  }

  evaluatePreRequest({ model = '', fastRouteIds = [] } = {}) {
    const nowMs = this.now();
    const totals = this._computeWindowTotals(nowMs);
    const baseState = this._buildStateFromTotals(totals);

    if (!this.config.enabled) {
      return {
        action: 'allow',
        status: 'ok',
        headerStatus: 'ok',
        ratio: totals.ratio,
        reason: '',
        downgradeModel: '',
        downgradeEffort: this.config.downgradeEffort,
        preferredRouteId: '',
        state: baseState,
      };
    }

    if (totals.ratio >= 1.0) {
      const exceedReason = totals.usdRatio >= totals.tokRatio
        ? `Session spend $${totals.estimatedUsd.toFixed(4)} reached cap $${this.config.maxUsdPerSession.toFixed(4)}`
        : `Session tokens ${totals.totalTokens} reached cap ${this.config.maxTokensPerSession}`;

      if (this.config.onExceed === BUDGET_EXCEED_ACTIONS.BLOCK) {
        this._blocks += 1;
        return {
          action: 'block',
          status: 'blocked',
          headerStatus: 'blocked',
          ratio: totals.ratio,
          reason: exceedReason,
          downgradeModel: '',
          downgradeEffort: this.config.downgradeEffort,
          preferredRouteId: '',
          state: this._buildStateFromTotals(totals),
        };
      }

      if (this.config.onExceed === BUDGET_EXCEED_ACTIONS.DOWNGRADE) {
        this._downgrades += 1;
        const fastId = Array.isArray(fastRouteIds) && fastRouteIds.length > 0 ? String(fastRouteIds[0] || '') : '';
        return {
          action: 'downgrade',
          status: 'downgraded',
          headerStatus: 'downgraded',
          ratio: totals.ratio,
          reason: exceedReason,
          downgradeModel: this.config.downgradeModel || '',
          downgradeEffort: this.config.downgradeEffort || 'low',
          preferredRouteId: fastId,
          state: this._buildStateFromTotals(totals),
        };
      }

      // onExceed === 'warn'
      this._warnings += 1;
      return {
        action: 'warn',
        status: 'warning',
        headerStatus: 'warning',
        ratio: totals.ratio,
        reason: exceedReason,
        downgradeModel: '',
        downgradeEffort: this.config.downgradeEffort,
        preferredRouteId: '',
        state: this._buildStateFromTotals(totals),
      };
    }

    if (totals.ratio >= this.config.warnAtRatio) {
      this._warnings += 1;
      const warnReason = totals.usdRatio >= totals.tokRatio
        ? `Session spend $${totals.estimatedUsd.toFixed(4)} crossed ${Math.round(this.config.warnAtRatio * 100)}% of $${this.config.maxUsdPerSession.toFixed(4)}`
        : `Session tokens ${totals.totalTokens} crossed ${Math.round(this.config.warnAtRatio * 100)}% of ${this.config.maxTokensPerSession}`;
      return {
        action: 'warn',
        status: 'warning',
        headerStatus: 'warning',
        ratio: totals.ratio,
        reason: warnReason,
        downgradeModel: '',
        downgradeEffort: this.config.downgradeEffort,
        preferredRouteId: '',
        state: this._buildStateFromTotals(totals),
      };
    }

    return {
      action: 'allow',
      status: 'ok',
      headerStatus: 'ok',
      ratio: totals.ratio,
      reason: '',
      downgradeModel: '',
      downgradeEffort: this.config.downgradeEffort,
      preferredRouteId: '',
      state: baseState,
    };
  }

  _buildStateFromTotals(totals) {
    return {
      enabled: Boolean(this.config.enabled),
      estimatedUsd: totals.estimatedUsd,
      maxUsd: this.config.maxUsdPerSession,
      totalTokens: totals.totalTokens,
      maxTokens: this.config.maxTokensPerSession,
      ratio: totals.ratio,
      status: totals.status,
      warnings: this._warnings,
      downgrades: this._downgrades,
      blocks: this._blocks,
      estimated: true,
    };
  }

  getState(nowMs = this.now()) {
    const totals = this._computeWindowTotals(nowMs);
    return this._buildStateFromTotals(totals);
  }
}

module.exports = {
  BUDGET_EXCEED_ACTIONS,
  DEFAULT_BUDGET_GUARD_OPTIONS,
  REFERENCE_MODEL_PRICING,
  normalizeBudgetGuardOptions,
  resolveModelPricing,
  estimateUsageCostUsd,
  applyBudgetDowngradeToPayload,
  SessionBudgetGovernor,
};

'use strict';

const STATES = Object.freeze({
  CLOSED: 'CLOSED',
  OPEN: 'OPEN',
  HALF_OPEN: 'HALF_OPEN',
});

const DEFAULT_OPTIONS = Object.freeze({
  failureThreshold: 3,
  cooldownMs: 15000,
  ewmaAlpha: 0.3,
  halfOpenSuccessThreshold: 1,
  maxHalfOpenProbes: 1,
});

const RETRYABLE_STATUS_CODES = new Set([408, 425, 429, 500, 502, 503, 504, 529]);

const RETRYABLE_BODY_PATTERN =
  /(?:at\s+capacity|overloaded|rate[\s_-]*limit(?:ed)?|too\s+many\s+requests|temporarily\s+unavailable|service\s+unavailable|capacity\s+exceeded|upstream\s+(?:timeout|unavailable)|server\s+is\s+overloaded)/i;

const RETRYABLE_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'EAI_AGAIN',
  'ENOTFOUND',
  'ERR_SOCKET_TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_SOCKET',
]);

const FAILURE_CLASSES = Object.freeze({
  TRANSIENT_SERVER: 'TRANSIENT_SERVER',
  RATE_LIMIT: 'RATE_LIMIT',
  QUOTA_EXHAUSTED: 'QUOTA_EXHAUSTED',
  CREDENTIAL_REJECTED: 'CREDENTIAL_REJECTED',
  CONTEXT_LENGTH: 'CONTEXT_LENGTH',
  ENCRYPTED_REASONING_REJECTED: 'ENCRYPTED_REASONING_REJECTED',
  STREAM_STALLED: 'STREAM_STALLED',
  NETWORK_ERROR: 'NETWORK_ERROR',
  NON_RETRYABLE: 'NON_RETRYABLE',
});

const QUOTA_EXHAUSTED_PATTERN =
  /(?:insufficient[_\s-]*quota|quota[_\s-]*exceeded|credit[_\s-]*balance|billing[_\s-]*hard[_\s-]*limit|spend[_\s-]*limit|out\s+of\s+credits)/i;

const CONTEXT_LENGTH_PATTERN =
  /(?:context[_\s-]*length[_\s-]*exceeded|maximum\s+context\s+length|prompt\s+is\s+too\s+long|too\s+many\s+tokens|input\s+is\s+too\s+long)/i;

const ENCRYPTED_REASONING_FIELD_PATTERN =
  /(?:encrypted[_\s-]*content|redacted[_\s-]*thinking|thought[_\s-]*signature|reasoningcontent|thinking\.signature)/i;
const ENCRYPTED_REASONING_ERR_PATTERN =
  /(?:invalid|could\s+not\s+be\s+verified|could\s+not\s+be\s+decrypted|failed\s+to\s+verify|missing\s+recognized\s+prefix|does\s+not\s+support|doesn't\s+support|unrecognized|malformed)/i;

function parseRetryAfterMs(headers = null, maxMs = 60000) {
  if (!headers || typeof headers !== 'object') return null;
  const raw = headers['retry-after'] ?? headers['Retry-After'];
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (Number.isFinite(num) && num >= 0) {
    return Math.min(maxMs, Math.round(num * 1000));
  }
  const parsedDate = Date.parse(String(raw));
  if (Number.isFinite(parsedDate)) {
    const delta = parsedDate - Date.now();
    return delta > 0 ? Math.min(maxMs, delta) : 0;
  }
  return null;
}

function classifyFailure(status, bodySnippet = '', err = null) {
  if (err && isRetryableNetworkError(err)) return FAILURE_CLASSES.NETWORK_ERROR;
  const code = Number(status);
  const text = typeof bodySnippet === 'string' ? bodySnippet : '';
  if ((code === 400 || code === 422) && ENCRYPTED_REASONING_FIELD_PATTERN.test(text) && ENCRYPTED_REASONING_ERR_PATTERN.test(text)) {
    return FAILURE_CLASSES.ENCRYPTED_REASONING_REJECTED;
  }
  if (CONTEXT_LENGTH_PATTERN.test(text)) return FAILURE_CLASSES.CONTEXT_LENGTH;
  if (QUOTA_EXHAUSTED_PATTERN.test(text)) return FAILURE_CLASSES.QUOTA_EXHAUSTED;
  if (code === 401 || code === 403) return FAILURE_CLASSES.CREDENTIAL_REJECTED;
  if (code === 429 || (code >= 400 && /rate[\s_-]*limit|too\s+many\s+requests/i.test(text))) {
    return FAILURE_CLASSES.RATE_LIMIT;
  }
  if (isRetryableStatus(code, text)) return FAILURE_CLASSES.TRANSIENT_SERVER;
  return FAILURE_CLASSES.NON_RETRYABLE;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function isRetryableStatus(status, bodySnippet = '') {
  const code = Number(status);
  if (Number.isFinite(code) && RETRYABLE_STATUS_CODES.has(code)) {
    return true;
  }
  const text = typeof bodySnippet === 'string' ? bodySnippet : '';
  if (!text) return false;
  // Detect capacity / overload / rate-limit errors even if returned under 500 or 400
  if (Number.isFinite(code) && code >= 400 && RETRYABLE_BODY_PATTERN.test(text)) {
    return true;
  }
  if (!Number.isFinite(code) || code === 0) {
    return RETRYABLE_BODY_PATTERN.test(text);
  }
  return false;
}

function isRetryableNetworkError(err) {
  if (!err) return false;
  const code = String(err.code || err.cause?.code || '').toUpperCase();
  if (code && RETRYABLE_ERROR_CODES.has(code)) return true;
  const msg = String(err.message || '');
  return /(?:socket hang up|timed?\s*out|econnreset|econnrefused|epipe|network|aborted|upstream timeout)/i.test(msg);
}

function patternToRegex(pattern) {
  const escaped = String(pattern || '')
    .trim()
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`, 'i');
}

function matchesRouteModel(route, model) {
  if (!route || route.enabled === false) return false;
  const requested = String(model || '').trim();
  if (!requested) return true;
  const models = Array.isArray(route.models) ? route.models : [];
  if (models.length === 0) return true;
  for (const entry of models) {
    const token = String(entry || '').trim();
    if (!token || token === '*') return true;
    if (token.toLowerCase() === requested.toLowerCase()) return true;
    if (token.includes('*') && patternToRegex(token).test(requested)) return true;
  }
  return false;
}

class CircuitBreaker {
  constructor(options = {}) {
    this.failureThreshold = Math.max(1, Number(options.failureThreshold) || DEFAULT_OPTIONS.failureThreshold);
    this.cooldownMs = Math.max(50, Number(options.cooldownMs) || DEFAULT_OPTIONS.cooldownMs);
    const alpha = Number(options.ewmaAlpha);
    this.ewmaAlpha = Number.isFinite(alpha) && alpha > 0 && alpha <= 1 ? alpha : DEFAULT_OPTIONS.ewmaAlpha;
    this.halfOpenSuccessThreshold = Math.max(
      1,
      Number(options.halfOpenSuccessThreshold) || DEFAULT_OPTIONS.halfOpenSuccessThreshold
    );
    this.maxHalfOpenProbes = Math.max(
      1,
      Number(options.maxHalfOpenProbes) || DEFAULT_OPTIONS.maxHalfOpenProbes
    );
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this._onTransition = typeof options.onTransition === 'function' ? options.onTransition : null;
    this._records = new Map();
    this.maxRecentOutcomes = Math.max(4, Math.min(32, Number(options.maxRecentOutcomes) || 12));
    // 10% Token-Bucket Hedge Budget (refills +0.10/req, burst 5, cost 1.0/hedge)
    const refill = Number(options.hedgeBudgetRefill);
    const burst = Number(options.hedgeBudgetBurst);
    const cost = Number(options.hedgeBudgetCost);
    this.hedgeBudgetRefill = Number.isFinite(refill) && refill >= 0 ? refill : 0.1;
    this.hedgeBudgetBurst = Number.isFinite(burst) && burst > 0 ? burst : 5;
    this.hedgeBudgetCost = Number.isFinite(cost) && cost > 0 ? cost : 1.0;
    this._hedgeTokens = this.hedgeBudgetBurst;
  }

  depositHedgeBudget(amount = null) {
    const inc = amount !== null && Number.isFinite(Number(amount)) ? Number(amount) : this.hedgeBudgetRefill;
    this._hedgeTokens = Math.min(this.hedgeBudgetBurst, round4(this._hedgeTokens + Math.max(0, inc)));
    return this._hedgeTokens;
  }

  tryConsumeHedgeBudget(cost = null) {
    const needed = cost !== null && Number.isFinite(Number(cost)) ? Number(cost) : this.hedgeBudgetCost;
    if (this._hedgeTokens + 1e-9 < needed) return false;
    this._hedgeTokens = Math.max(0, round4(this._hedgeTokens - needed));
    return true;
  }

  getHedgeBudget() {
    return {
      tokens: this._hedgeTokens,
      burst: this.hedgeBudgetBurst,
      refillPerRequest: this.hedgeBudgetRefill,
      costPerHedge: this.hedgeBudgetCost,
    };
  }

  setTransitionListener(fn) {
    this._onTransition = typeof fn === 'function' ? fn : null;
  }

  _ensure(routeId) {
    const id = String(routeId || 'default').trim() || 'default';
    let rec = this._records.get(id);
    if (!rec) {
      rec = {
        routeId: id,
        state: STATES.CLOSED,
        ttftEwmaMs: null,
        latencyEwmaMs: null,
        successCount: 0,
        errorCount: 0,
        consecutiveFailures: 0,
        consecutiveSuccesses: 0,
        inFlight: 0,
        halfOpenInFlight: 0,
        lastFailureReason: '',
        lastStatus: 0,
        lastSuccessAt: null,
        lastFailureAt: null,
        openUntil: 0,
        trips: 0,
        refusalCount: 0,
        selfHealCount: 0,
        recentOutcomes: [],
        recentOutcomeDetails: [],
        transitions: [],
      };
      this._records.set(id, rec);
    }
    return rec;
  }

  _pushOutcome(rec, outcome, ttftMs = null) {
    const valid = outcome === 'healed' || outcome === 'fallback' || outcome === 'error' ? outcome : 'ok';
    rec.recentOutcomes.push(valid);
    if (rec.recentOutcomes.length > this.maxRecentOutcomes) {
      rec.recentOutcomes.shift();
    }
    rec.recentOutcomeDetails.push({
      outcome: valid,
      ttftMs: ttftMs !== null && Number.isFinite(Number(ttftMs)) ? round1(Number(ttftMs)) : null,
      ts: new Date(this.now()).toISOString(),
    });
    if (rec.recentOutcomeDetails.length > this.maxRecentOutcomes) {
      rec.recentOutcomeDetails.shift();
    }
  }

  recordOutcome(routeId, outcome = 'ok', { ttftMs = null } = {}) {
    const rec = this._ensure(routeId);
    this._pushOutcome(rec, outcome, ttftMs);
    return this._project(rec);
  }

  _recordTransition(rec, from, to, reason, at) {
    if (from === to) return;
    rec.state = to;
    const entry = {
      routeId: rec.routeId,
      from,
      to,
      reason: String(reason || ''),
      at,
      openUntil: rec.openUntil || null,
    };
    rec.transitions.push(entry);
    if (rec.transitions.length > 16) {
      rec.transitions.shift();
    }
    if (this._onTransition) {
      try {
        this._onTransition({ ...entry, circuit: this._project(rec) });
      } catch {
        // listener errors must not break circuit state transitions
      }
    }
  }

  _evaluateCooldown(rec) {
    const nowMs = this.now();
    if (rec.state === STATES.OPEN && rec.openUntil > 0 && nowMs >= rec.openUntil) {
      const from = rec.state;
      rec.openUntil = 0;
      rec.halfOpenInFlight = 0;
      rec.consecutiveSuccesses = 0;
      this._recordTransition(rec, from, STATES.HALF_OPEN, 'cooldown-elapsed', nowMs);
      return { transitioned: true, from, to: STATES.HALF_OPEN, at: nowMs };
    }
    return { transitioned: false, from: rec.state, to: rec.state, at: nowMs };
  }

  _project(rec) {
    const nowMs = this.now();
    const cooldownRemainingMs = rec.state === STATES.OPEN && rec.openUntil > nowMs
      ? Math.max(0, rec.openUntil - nowMs)
      : 0;
    return {
      routeId: rec.routeId,
      state: rec.state,
      ttftEwmaMs: rec.ttftEwmaMs,
      latencyEwmaMs: rec.latencyEwmaMs,
      successCount: rec.successCount,
      errorCount: rec.errorCount,
      inFlight: rec.inFlight,
      consecutiveFailures: rec.consecutiveFailures,
      lastFailureReason: rec.lastFailureReason,
      lastStatus: rec.lastStatus,
      lastSuccessAt: rec.lastSuccessAt,
      lastFailureAt: rec.lastFailureAt,
      openUntil: rec.openUntil || null,
      cooldownRemainingMs,
      trips: rec.trips,
      refusalCount: rec.refusalCount,
      selfHealCount: rec.selfHealCount,
      recentOutcomes: [...rec.recentOutcomes],
      recentOutcomeDetails: rec.recentOutcomeDetails.map((d) => ({ ...d })),
    };
  }

  getState(routeId) {
    const rec = this._ensure(routeId);
    this._evaluateCooldown(rec);
    return this._project(rec);
  }

  canAttempt(routeId) {
    const rec = this._ensure(routeId);
    this._evaluateCooldown(rec);
    if (rec.state === STATES.OPEN) return false;
    if (rec.state === STATES.HALF_OPEN) {
      return rec.halfOpenInFlight < this.maxHalfOpenProbes;
    }
    return true;
  }

  beginAttempt(routeId) {
    const rec = this._ensure(routeId);
    const evalResult = this._evaluateCooldown(rec);
    rec.inFlight += 1;
    if (rec.state === STATES.HALF_OPEN) {
      rec.halfOpenInFlight += 1;
    }
    return {
      allowed: rec.state !== STATES.OPEN,
      transitioned: evalResult.transitioned,
      previousState: evalResult.from,
      state: rec.state,
      metrics: this._project(rec),
    };
  }

  releaseInFlight(routeId) {
    const rec = this._records.get(String(routeId || 'default').trim() || 'default');
    if (!rec) return;
    rec.inFlight = Math.max(0, rec.inFlight - 1);
    rec.halfOpenInFlight = Math.max(0, rec.halfOpenInFlight - 1);
  }

  recordSuccess(routeId, { ttftMs = null, latencyMs = null, status = 200, outcome = 'ok' } = {}) {
    const rec = this._ensure(routeId);
    const nowMs = this.now();
    const previousState = rec.state;

    rec.successCount += 1;
    rec.consecutiveFailures = 0;
    rec.consecutiveSuccesses += 1;
    rec.inFlight = Math.max(0, rec.inFlight - 1);
    rec.halfOpenInFlight = Math.max(0, rec.halfOpenInFlight - 1);
    rec.lastStatus = Number(status) || 200;
    rec.lastSuccessAt = nowMs;
    this._pushOutcome(rec, outcome, ttftMs !== null ? ttftMs : latencyMs);

    if (ttftMs !== null && Number.isFinite(Number(ttftMs)) && Number(ttftMs) >= 0) {
      const val = Number(ttftMs);
      rec.ttftEwmaMs = rec.ttftEwmaMs === null
        ? round1(val)
        : round1(rec.ttftEwmaMs * (1 - this.ewmaAlpha) + val * this.ewmaAlpha);
    }

    if (latencyMs !== null && Number.isFinite(Number(latencyMs)) && Number(latencyMs) >= 0) {
      const val = Number(latencyMs);
      rec.latencyEwmaMs = rec.latencyEwmaMs === null
        ? round1(val)
        : round1(rec.latencyEwmaMs * (1 - this.ewmaAlpha) + val * this.ewmaAlpha);
    }

    let transitioned = false;
    if (rec.state === STATES.HALF_OPEN && rec.consecutiveSuccesses >= this.halfOpenSuccessThreshold) {
      rec.openUntil = 0;
      this._recordTransition(rec, previousState, STATES.CLOSED, 'probe-succeeded', nowMs);
      transitioned = true;
    } else if (rec.state === STATES.OPEN) {
      rec.openUntil = 0;
      this._recordTransition(rec, previousState, STATES.CLOSED, 'forced-success', nowMs);
      transitioned = true;
    }

    return {
      previousState,
      state: rec.state,
      transitioned,
      metrics: this._project(rec),
    };
  }

  recordFailure(routeId, { reason = 'upstream-error', status = 0, latencyMs = null, tripImmediately = false, cooldownMs = null } = {}) {
    const rec = this._ensure(routeId);
    this._evaluateCooldown(rec);
    const nowMs = this.now();
    const previousState = rec.state;

    rec.errorCount += 1;
    rec.consecutiveFailures += 1;
    rec.consecutiveSuccesses = 0;
    rec.inFlight = Math.max(0, rec.inFlight - 1);
    rec.halfOpenInFlight = Math.max(0, rec.halfOpenInFlight - 1);
    rec.lastFailureReason = String(reason || 'upstream-error').slice(0, 180);
    rec.lastStatus = Number(status) || 0;
    rec.lastFailureAt = nowMs;
    this._pushOutcome(rec, 'error', latencyMs);

    const effectiveCooldown = cooldownMs !== null && Number.isFinite(Number(cooldownMs)) && Number(cooldownMs) >= 50
      ? Math.max(this.cooldownMs, Number(cooldownMs))
      : this.cooldownMs;

    if (latencyMs !== null && Number.isFinite(Number(latencyMs)) && Number(latencyMs) >= 0) {
      const val = Number(latencyMs);
      rec.latencyEwmaMs = rec.latencyEwmaMs === null
        ? round1(val)
        : round1(rec.latencyEwmaMs * (1 - this.ewmaAlpha) + val * this.ewmaAlpha);
    }

    let transitioned = false;
    if (rec.state === STATES.HALF_OPEN) {
      rec.openUntil = nowMs + effectiveCooldown;
      rec.trips += 1;
      this._recordTransition(rec, previousState, STATES.OPEN, `half-open-failed:${rec.lastFailureReason}`, nowMs);
      transitioned = true;
    } else if (rec.state === STATES.CLOSED && (tripImmediately || rec.consecutiveFailures >= this.failureThreshold)) {
      rec.openUntil = nowMs + effectiveCooldown;
      rec.trips += 1;
      this._recordTransition(
        rec,
        previousState,
        STATES.OPEN,
        `threshold-reached(${rec.consecutiveFailures}/${this.failureThreshold}):${rec.lastFailureReason}`,
        nowMs
      );
      transitioned = true;
    } else if (rec.state === STATES.OPEN) {
      rec.openUntil = Math.max(rec.openUntil, nowMs + effectiveCooldown);
    }

    return {
      previousState,
      state: rec.state,
      transitioned,
      openUntil: rec.openUntil || null,
      metrics: this._project(rec),
    };
  }

  recordRefusal(routeId, { reason = 'refusal', healed = false } = {}) {
    const rec = this._ensure(routeId);
    rec.refusalCount += 1;
    rec.inFlight = Math.max(0, rec.inFlight - 1);
    rec.halfOpenInFlight = Math.max(0, rec.halfOpenInFlight - 1);
    if (healed) rec.selfHealCount += 1;
    rec.lastFailureReason = String(reason || 'refusal').slice(0, 180);
    rec.lastFailureAt = this.now();
    return this._project(rec);
  }

  recordSelfHeal(routeId) {
    const rec = this._ensure(routeId);
    rec.selfHealCount += 1;
    return this._project(rec);
  }

  healthScore(route, metrics = null) {
    const rec = metrics || this.getState(route.id);
    const total = rec.successCount + rec.errorCount;
    const errorRate = total > 0 ? rec.errorCount / total : 0;
    const baseTtft = rec.ttftEwmaMs !== null ? rec.ttftEwmaMs : 150;
    const inFlightFactor = 1 + 0.35 * Math.min(8, Math.max(0, rec.inFlight || 0));
    const ttftTerm = baseTtft * inFlightFactor;
    const refusalPenalty = Math.min(240, (rec.refusalCount || 0) * 30);
    const errorTerm = rec.consecutiveFailures * 500 + errorRate * 400 + rec.errorCount * 10 + refusalPenalty;
    const halfOpenTieBreaker = rec.state === STATES.HALF_OPEN ? 40 : 0;
    return round1(ttftTerm + errorTerm + halfOpenTieBreaker);
  }

  selectCandidates(routes = [], model = '', { includeOpen = false, excludeRouteIds = null } = {}) {
    if (!Array.isArray(routes) || routes.length === 0) return [];
    const excluded = excludeRouteIds instanceof Set
      ? excludeRouteIds
      : Array.isArray(excludeRouteIds)
        ? new Set(excludeRouteIds)
        : null;
    const eligible = [];

    routes.forEach((route, index) => {
      if (!matchesRouteModel(route, model)) return;
      if (excluded && excluded.has(route.id)) return;
      const rec = this._ensure(route.id);
      this._evaluateCooldown(rec);
      const canTry = rec.state !== STATES.OPEN && (
        rec.state !== STATES.HALF_OPEN || rec.halfOpenInFlight < this.maxHalfOpenProbes
      );
      if (!canTry && !includeOpen) return;

      const metrics = this._project(rec);
      const explicitPriority = Number.isFinite(Number(route.priority)) ? Number(route.priority) : 100;
      const score = this.healthScore(route, metrics);
      eligible.push({
        route,
        index,
        explicitPriority,
        score,
        isOpen: rec.state === STATES.OPEN,
        metrics,
      });
    });

    eligible.sort((a, b) => {
      if (a.isOpen !== b.isOpen) return a.isOpen ? 1 : -1;
      if (a.explicitPriority !== b.explicitPriority) return a.explicitPriority - b.explicitPriority;
      if (a.score !== b.score) return a.score - b.score;
      return a.index - b.index;
    });

    return eligible.map((item) => item.route);
  }

  reset(routeId) {
    if (!routeId) return;
    this._records.delete(String(routeId));
  }

  resetAll() {
    this._records.clear();
  }

  snapshot(routes = []) {
    const seen = new Set();
    const list = [];

    for (const route of Array.isArray(routes) ? routes : []) {
      if (!route || !route.id || seen.has(route.id)) continue;
      seen.add(route.id);
      const state = this.getState(route.id);
      list.push({
        ...state,
        priority: Number.isFinite(Number(route.priority)) ? Number(route.priority) : 100,
        enabled: route.enabled !== false,
        healthScore: this.healthScore(route, state),
      });
    }

    for (const [id] of this._records.entries()) {
      if (seen.has(id)) continue;
      const state = this.getState(id);
      list.push({
        ...state,
        priority: 100,
        enabled: true,
        healthScore: this.healthScore({ id }, state),
      });
    }

    const summary = {
      total: list.length,
      closed: list.filter((r) => r.state === STATES.CLOSED).length,
      halfOpen: list.filter((r) => r.state === STATES.HALF_OPEN).length,
      open: list.filter((r) => r.state === STATES.OPEN).length,
    };

    return {
      failureThreshold: this.failureThreshold,
      cooldownMs: this.cooldownMs,
      ewmaAlpha: this.ewmaAlpha,
      hedgeBudget: this.getHedgeBudget(),
      summary,
      routes: list,
    };
  }
}

module.exports = {
  STATES,
  FAILURE_CLASSES,
  DEFAULT_OPTIONS,
  RETRYABLE_STATUS_CODES,
  parseRetryAfterMs,
  classifyFailure,
  isRetryableStatus,
  isRetryableNetworkError,
  matchesRouteModel,
  CircuitBreaker,
};

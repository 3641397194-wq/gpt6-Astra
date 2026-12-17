'use strict';

const {
  extractStructuredOutputSchema,
  computeSchemaDepth,
} = require('./model-capabilities');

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

const MAX_RATE_LIMIT_DELAY_MS = 300000;

function parseGoDurationMs(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Match multi-char units (ms, us, ns) strictly BEFORE single-char units (m, s)
  const tokenRe = /(\d+(?:\.\d+)?)\s*(ms|us|µs|ns|h|m|s)/gi;
  let totalMs = 0;
  let consumed = '';
  let match;
  while ((match = tokenRe.exec(trimmed)) !== null) {
    const val = Number(match[1]);
    if (!Number.isFinite(val) || val < 0) return null;
    const unit = match[2].toLowerCase();
    if (unit === 'ms') totalMs += val;
    else if (unit === 'us' || unit === 'µs') totalMs += val / 1000;
    else if (unit === 'ns') totalMs += val / 1e6;
    else if (unit === 'h') totalMs += val * 3600000;
    else if (unit === 'm') totalMs += val * 60000;
    else if (unit === 's') totalMs += val * 1000;
    consumed += match[0];
  }
  if (!consumed) return null;
  // Ensure no unparsed non-whitespace garbage remains
  if (consumed.replace(/\s+/g, '').toLowerCase() !== trimmed.replace(/\s+/g, '').toLowerCase()) {
    return null;
  }
  return Math.round(totalMs);
}

function parseResetDelayMs(raw, nowMs = Date.now(), maxMs = MAX_RATE_LIMIT_DELAY_MS, { unit = 'auto' } = {}) {
  if (raw === undefined || raw === null || raw === '') return null;
  const str = String(raw).trim();
  if (!str) return null;
  const clamp = (ms) => Math.max(0, Math.min(maxMs, Math.round(ms)));

  if (unit === 'ms') {
    const n = Number(str);
    return Number.isFinite(n) && n >= 0 ? clamp(n) : null;
  }

  // Go-style duration (e.g. "650ms", "1m30s", "12s", "1h2m3.5s")
  const goMs = parseGoDurationMs(str);
  if (goMs !== null) {
    return clamp(goMs);
  }

  // Plain numeric (relative seconds, Unix epoch seconds, or Unix epoch ms)
  const num = Number(str);
  if (Number.isFinite(num) && num >= 0) {
    if (num >= 1e12) {
      return clamp(num - nowMs);
    }
    if (num >= 1e9) {
      return clamp(num * 1000 - nowMs);
    }
    return clamp(num * 1000);
  }

  // ISO-8601 / RFC 3339 / HTTP-date
  const parsedDate = Date.parse(str);
  if (Number.isFinite(parsedDate)) {
    return clamp(parsedDate - nowMs);
  }
  return null;
}

function normalizeHeadersLower(headers) {
  const map = {};
  if (!headers || typeof headers !== 'object') return map;
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined || v === null) continue;
    map[String(k).toLowerCase()] = Array.isArray(v) ? String(v[0] ?? '') : String(v);
  }
  return map;
}

function parseRetryAfterMs(headers = null, maxMs = MAX_RATE_LIMIT_DELAY_MS, nowMs = Date.now()) {
  if (!headers || typeof headers !== 'object') return null;
  const h = normalizeHeadersLower(headers);
  if (h['retry-after-ms'] !== undefined && h['retry-after-ms'] !== '') {
    const ms = parseResetDelayMs(h['retry-after-ms'], nowMs, maxMs, { unit: 'ms' });
    if (ms !== null) return ms;
  }
  if (h['retry-after'] !== undefined && h['retry-after'] !== '') {
    const ms = parseResetDelayMs(h['retry-after'], nowMs, maxMs);
    if (ms !== null) return ms;
  }
  for (const key of ['x-ratelimit-reset-requests', 'anthropic-ratelimit-requests-reset', 'x-ratelimit-reset-tokens', 'anthropic-ratelimit-tokens-reset']) {
    if (h[key] !== undefined && h[key] !== '') {
      const ms = parseResetDelayMs(h[key], nowMs, maxMs);
      if (ms !== null) return ms;
    }
  }
  return null;
}

function parseRateLimitHeaders(headers = null, nowMs = Date.now(), maxMs = MAX_RATE_LIMIT_DELAY_MS) {
  const h = normalizeHeadersLower(headers);
  const toNonNegInt = (v) => {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
  };

  const retryAfterMs = h['retry-after-ms'] !== undefined && h['retry-after-ms'] !== ''
    ? parseResetDelayMs(h['retry-after-ms'], nowMs, maxMs, { unit: 'ms' })
    : (h['retry-after'] !== undefined && h['retry-after'] !== ''
      ? parseResetDelayMs(h['retry-after'], nowMs, maxMs)
      : null);

  // Requests bucket (OpenAI + Anthropic + standard)
  const limitRequests = toNonNegInt(
    h['x-ratelimit-limit-requests'] ??
    h['anthropic-ratelimit-requests-limit'] ??
    h['ratelimit-limit']
  );
  const remainingRequests = toNonNegInt(
    h['x-ratelimit-remaining-requests'] ??
    h['anthropic-ratelimit-requests-remaining'] ??
    h['ratelimit-remaining']
  );
  const resetReqMs = parseResetDelayMs(
    h['x-ratelimit-reset-requests'] ??
    h['anthropic-ratelimit-requests-reset'] ??
    h['ratelimit-reset'],
    nowMs,
    maxMs
  );

  // Tokens buckets: pick the tightest token ratio among total / input / output token headers
  const tokenCandidates = [
    {
      limit: toNonNegInt(h['x-ratelimit-limit-tokens'] ?? h['anthropic-ratelimit-tokens-limit']),
      remaining: toNonNegInt(h['x-ratelimit-remaining-tokens'] ?? h['anthropic-ratelimit-tokens-remaining']),
      resetMs: parseResetDelayMs(h['x-ratelimit-reset-tokens'] ?? h['anthropic-ratelimit-tokens-reset'], nowMs, maxMs),
    },
    {
      limit: toNonNegInt(h['anthropic-ratelimit-input-tokens-limit']),
      remaining: toNonNegInt(h['anthropic-ratelimit-input-tokens-remaining']),
      resetMs: parseResetDelayMs(h['anthropic-ratelimit-input-tokens-reset'], nowMs, maxMs),
    },
    {
      limit: toNonNegInt(h['anthropic-ratelimit-output-tokens-limit']),
      remaining: toNonNegInt(h['anthropic-ratelimit-output-tokens-remaining']),
      resetMs: parseResetDelayMs(h['anthropic-ratelimit-output-tokens-reset'], nowMs, maxMs),
    },
  ].filter((c) => c.limit !== null || c.remaining !== null || c.resetMs !== null);

  let limitTokens = null;
  let remainingTokens = null;
  let resetTokMs = null;
  let tightestTokRatio = Infinity;
  for (const cand of tokenCandidates) {
    const r = cand.limit > 0 && cand.remaining !== null
      ? Math.max(0, Math.min(1, cand.remaining / cand.limit))
      : (cand.remaining === 0 ? 0 : 1);
    if (r < tightestTokRatio || (limitTokens === null && remainingTokens === null)) {
      tightestTokRatio = r;
      limitTokens = cand.limit;
      remainingTokens = cand.remaining;
      resetTokMs = cand.resetMs;
    }
  }

  const hasAny =
    limitRequests !== null ||
    remainingRequests !== null ||
    limitTokens !== null ||
    remainingTokens !== null ||
    resetReqMs !== null ||
    resetTokMs !== null ||
    retryAfterMs !== null;

  if (!hasAny) {
    return null;
  }

  const reqRatio = limitRequests > 0 && remainingRequests !== null
    ? Math.max(0, Math.min(1, remainingRequests / limitRequests))
    : (remainingRequests === 0 ? 0 : null);
  const tokRatio = limitTokens > 0 && remainingTokens !== null
    ? Math.max(0, Math.min(1, remainingTokens / limitTokens))
    : (remainingTokens === 0 ? 0 : null);

  let ratio = null;
  if (reqRatio !== null && tokRatio !== null) ratio = round4(Math.min(reqRatio, tokRatio));
  else if (reqRatio !== null) ratio = round4(reqRatio);
  else if (tokRatio !== null) ratio = round4(tokRatio);

  const pct = ratio !== null ? round1(ratio * 100) : null;
  const resetDelays = [resetReqMs, resetTokMs, retryAfterMs].filter((v) => v !== null && v > 0);
  const resetInMs = resetDelays.length > 0
    ? Math.min(maxMs, Math.max(...resetDelays))
    : 15000; // default TTL so stale headroom readings expire naturally

  let status = 'unknown';
  if (
    (ratio !== null && ratio < 0.05) ||
    (remainingRequests !== null && remainingRequests <= 1) ||
    (remainingTokens !== null && remainingTokens <= 0)
  ) {
    status = 'critical';
  } else if (ratio !== null && ratio < 0.15) {
    status = 'low';
  } else if (ratio !== null || remainingRequests !== null || remainingTokens !== null) {
    status = 'ok';
  }

  return {
    ratio,
    pct,
    remainingRequests,
    limitRequests,
    remainingTokens,
    limitTokens,
    resetInMs,
    resetAtMs: nowMs + resetInMs,
    retryAfterMs,
    status,
  };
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

function computeMedian(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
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
    this.baseHedgeBudgetRefill = this.hedgeBudgetRefill;
    this.hedgeBudgetBurst = Number.isFinite(burst) && burst > 0 ? burst : 5;
    this.hedgeBudgetCost = Number.isFinite(cost) && cost > 0 ? cost : 1.0;
    this._hedgeTokens = this.hedgeBudgetBurst;
  }

  setHedgeBudgetRefill(rate) {
    const val = Number(rate);
    if (!Number.isFinite(val) || val < 0) return this.hedgeBudgetRefill;
    this.hedgeBudgetRefill = round4(Math.max(0, Math.min(1, val)));
    return this.hedgeBudgetRefill;
  }

  getGlobalGradient(routes = []) {
    const targetIds = new Set();
    if (Array.isArray(routes) && routes.length > 0) {
      for (const r of routes) {
        if (r && r.id && r.enabled !== false) targetIds.add(String(r.id));
      }
    }
    let sum = 0;
    let count = 0;
    for (const [id, rec] of this._records.entries()) {
      if (targetIds.size > 0 && !targetIds.has(id)) continue;
      if (rec.minTtftMs !== null && Number.isFinite(rec.latencyGradient)) {
        sum += rec.latencyGradient;
        count += 1;
      }
    }
    if (count === 0) return 1.0;
    return round4(Math.max(0.5, Math.min(1.0, sum / count)));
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
        minTtftMs: null,
        ttftSampleCount: 0,
        recentTtftSamples: [],
        latencyGradient: 1.0,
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
        headroom: null,
      };
      this._records.set(id, rec);
    }
    return rec;
  }

  _projectHeadroom(rec, nowMs = this.now()) {
    const hr = rec?.headroom;
    if (!hr || (hr.resetAtMs > 0 && nowMs >= hr.resetAtMs)) {
      if (rec) rec.headroom = null;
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
    return {
      ratio: hr.ratio,
      pct: hr.pct,
      remainingRequests: hr.remainingRequests,
      limitRequests: hr.limitRequests,
      remainingTokens: hr.remainingTokens,
      limitTokens: hr.limitTokens,
      resetInMs: Math.max(0, Math.round(hr.resetAtMs - nowMs)),
      status: hr.status,
    };
  }

  recordRateLimitHeaders(routeId, headers) {
    const rec = this._ensure(routeId);
    const nowMs = this.now();
    const parsed = parseRateLimitHeaders(headers, nowMs);
    if (!parsed) {
      return { updated: false, isLow: false, headroom: this._projectHeadroom(rec, nowMs) };
    }
    rec.headroom = parsed;
    const projected = this._projectHeadroom(rec, nowMs);
    const isLow =
      projected.status === 'critical' ||
      (projected.ratio !== null && projected.ratio < 0.10) ||
      (projected.remainingRequests !== null && projected.remainingRequests <= 1);
    return { updated: true, isLow, headroom: projected };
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
      minTtftMs: rec.minTtftMs,
      latencyGradient: rec.latencyGradient,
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
      headroom: this._projectHeadroom(rec, nowMs),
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

      // Envoy/Netflix Gradient2 unloaded baseline minTtftMs with gentle 1% upward decay every 100 samples
      rec.ttftSampleCount += 1;
      rec.recentTtftSamples.push(val);
      if (rec.recentTtftSamples.length > 32) {
        rec.recentTtftSamples.shift();
      }
      if (rec.minTtftMs === null) {
        rec.minTtftMs = round1(val);
      } else {
        if (rec.ttftSampleCount % 100 === 0) {
          rec.minTtftMs = round1(Math.max(1, rec.minTtftMs) * 1.01);
        }
        if (val < rec.minTtftMs) {
          rec.minTtftMs = round1(val);
        }
      }
      const routeP50 = computeMedian(rec.recentTtftSamples);
      // Sub-25ms noise floor absorbs Windows 15.6ms OS timer quantization & fast loopback jitter
      const baseMin = Math.max(25, rec.minTtftMs);
      const curP50 = Math.max(25, routeP50 ?? val);
      rec.latencyGradient = round4(Math.max(0.5, Math.min(1.0, baseMin / curP50)));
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
    let score = ttftTerm + errorTerm + halfOpenTieBreaker;

    // Header-aware rate-limit headroom proactive penalty (pre-429 shifting)
    const hr = rec.headroom;
    if (hr && hr.status !== 'unknown') {
      const isCritical =
        hr.status === 'critical' ||
        (hr.ratio !== null && hr.ratio < 0.05) ||
        (hr.remainingRequests !== null && hr.remainingRequests <= 1) ||
        (hr.remainingTokens !== null && hr.remainingTokens <= 0);
      if (isCritical) {
        score += 50000;
      } else if (hr.ratio !== null && hr.ratio < 0.15) {
        score *= 2.5;
      }
    }
    return round1(score);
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
      const hr = metrics.headroom;
      const isCriticalHeadroom = Boolean(
        hr &&
        (hr.status === 'critical' ||
          (hr.ratio !== null && hr.ratio < 0.05) ||
          (hr.remainingRequests !== null && hr.remainingRequests <= 1) ||
          (hr.remainingTokens !== null && hr.remainingTokens <= 0))
      );
      eligible.push({
        route,
        index,
        explicitPriority,
        score,
        isOpen: rec.state === STATES.OPEN,
        isCriticalHeadroom,
        metrics,
      });
    });

    eligible.sort((a, b) => {
      if (a.isOpen !== b.isOpen) return a.isOpen ? 1 : -1;
      if (a.isCriticalHeadroom !== b.isCriticalHeadroom) return a.isCriticalHeadroom ? 1 : -1;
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

const DEFAULT_ESCALATION_POLICY = Object.freeze({
  enabled: false,
  fastRouteIds: Object.freeze([]),
  frontierRouteIds: Object.freeze([]),
  maxEscalationRatio: 0.30,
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

function normalizeAdaptiveSloTuner(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_ADAPTIVE_SLO_TUNER };
  }
  const minBufRaw = Number(raw.minBufferMs);
  const minBufferMs = Number.isFinite(minBufRaw)
    ? Math.max(20, Math.min(5000, Math.floor(minBufRaw)))
    : DEFAULT_ADAPTIVE_SLO_TUNER.minBufferMs;
  const maxBufRaw = Number(raw.maxBufferMs);
  const maxBufferMs = Number.isFinite(maxBufRaw)
    ? Math.max(minBufferMs, Math.min(10000, Math.floor(maxBufRaw)))
    : Math.max(minBufferMs, DEFAULT_ADAPTIVE_SLO_TUNER.maxBufferMs);
  const minHedgeRaw = Number(raw.minHedgeMs);
  const minHedgeMs = Number.isFinite(minHedgeRaw)
    ? Math.max(20, Math.min(10000, Math.floor(minHedgeRaw)))
    : DEFAULT_ADAPTIVE_SLO_TUNER.minHedgeMs;
  const maxHedgeRaw = Number(raw.maxHedgeMs);
  const maxHedgeMs = Number.isFinite(maxHedgeRaw)
    ? Math.max(minHedgeMs, Math.min(30000, Math.floor(maxHedgeRaw)))
    : Math.max(minHedgeMs, DEFAULT_ADAPTIVE_SLO_TUNER.maxHedgeMs);
  const streakRaw = Number(raw.cleanStreakTarget);
  const cleanStreakTarget = Number.isFinite(streakRaw)
    ? Math.max(1, Math.min(100, Math.floor(streakRaw)))
    : DEFAULT_ADAPTIVE_SLO_TUNER.cleanStreakTarget;
  return {
    enabled: Boolean(raw.enabled),
    minBufferMs,
    maxBufferMs,
    minHedgeMs,
    maxHedgeMs,
    cleanStreakTarget,
  };
}

function normalizeEscalationPolicy(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      enabled: false,
      fastRouteIds: [],
      frontierRouteIds: [],
      maxEscalationRatio: DEFAULT_ESCALATION_POLICY.maxEscalationRatio,
      complexityInputTokens: DEFAULT_ESCALATION_POLICY.complexityInputTokens,
      complexityToolCount: DEFAULT_ESCALATION_POLICY.complexityToolCount,
    };
  }
  const ratioRaw = Number(raw.maxEscalationRatio);
  const maxEscalationRatio = Number.isFinite(ratioRaw)
    ? Math.max(0.01, Math.min(1, round4(ratioRaw)))
    : DEFAULT_ESCALATION_POLICY.maxEscalationRatio;
  const tokRaw = Number(raw.complexityInputTokens);
  const complexityInputTokens = Number.isFinite(tokRaw) && tokRaw >= 64
    ? Math.floor(tokRaw)
    : DEFAULT_ESCALATION_POLICY.complexityInputTokens;
  const toolRaw = Number(raw.complexityToolCount);
  const complexityToolCount = Number.isFinite(toolRaw) && toolRaw >= 1
    ? Math.floor(toolRaw)
    : DEFAULT_ESCALATION_POLICY.complexityToolCount;
  return {
    enabled: Boolean(raw.enabled),
    fastRouteIds: Array.isArray(raw.fastRouteIds)
      ? [...new Set(raw.fastRouteIds.map((id) => String(id || '').trim()).filter(Boolean))]
      : [],
    frontierRouteIds: Array.isArray(raw.frontierRouteIds)
      ? [...new Set(raw.frontierRouteIds.map((id) => String(id || '').trim()).filter(Boolean))]
      : [],
    maxEscalationRatio,
    complexityInputTokens,
    complexityToolCount,
  };
}

/**
 * Zero-LLM-Overhead (<0.1ms) Deterministic Cascade Complexity Gate:
 * Routes directly to frontier tier when input tokens >= complexityInputTokens,
 * declaredTools >= complexityToolCount, reasoningEffort in ['high','max','xhigh'],
 * or strict json_schema nesting depth >= 3; otherwise routes to fast tier first.
 */
function evaluateCascadeComplexity(payload = {}, policy = null, inspection = null) {
  const cfg = normalizeEscalationPolicy(policy);
  const body = payload && typeof payload === 'object' ? payload : {};

  let estimatedInputTok = Number(inspection?.contextEstimate?.estimatedInputTok || 0);
  if (!Number.isFinite(estimatedInputTok) || estimatedInputTok <= 0) {
    try {
      estimatedInputTok = Math.ceil(JSON.stringify(body).length / 4);
    } catch {
      estimatedInputTok = 0;
    }
  }

  const declaredTools = Array.isArray(inspection?.declaredTools)
    ? inspection.declaredTools.length
    : (Array.isArray(body.tools) ? body.tools.length : 0);

  const rawEffort = String(
    body.reasoning?.effort ||
    body.reasoning_effort ||
    body.output_config?.effort ||
    (body.thinking && (body.thinking.type === 'enabled' || body.thinking.type === 'adaptive') ? 'high' : '') ||
    inspection?.reasoningEffort ||
    ''
  ).trim().toLowerCase();

  const schemaInfo = extractStructuredOutputSchema(body, inspection?.protocol || '');
  const schemaDepth = schemaInfo?.schema ? computeSchemaDepth(schemaInfo.schema) : 0;

  const reasons = [];
  if (estimatedInputTok >= cfg.complexityInputTokens) {
    reasons.push(`input_tokens:${estimatedInputTok}>=${cfg.complexityInputTokens}`);
  }
  if (declaredTools >= cfg.complexityToolCount) {
    reasons.push(`tool_count:${declaredTools}>=${cfg.complexityToolCount}`);
  }
  if (rawEffort === 'high' || rawEffort === 'max' || rawEffort === 'xhigh') {
    reasons.push(`reasoning_effort:${rawEffort}`);
  }
  if (schemaDepth >= 3) {
    reasons.push(`schema_depth:${schemaDepth}>=3`);
  }

  return {
    tier: reasons.length > 0 ? 'frontier' : 'fast',
    reasons,
    metrics: {
      estimatedInputTok,
      declaredTools,
      reasoningEffort: rawEffort || 'medium',
      schemaDepth,
    },
  };
}

module.exports = {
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
};

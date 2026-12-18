'use strict';

const crypto = require('node:crypto');
const http = require('node:http');
const https = require('node:https');
const { URL } = require('node:url');
const { scrubText, scrubValue, resolveUsageProvider } = require('./wire-inspector');

const OTLP_SERVICE_NAME = 'coldcoffee-native-kernel';
const OTLP_SCHEMA_VERSION = '6.1.0';
const MAX_PULL_SPANS = 200;

const DEFAULT_OTLP_EXPORTER_OPTIONS = Object.freeze({
  enabled: false,
  endpoint: 'http://127.0.0.1:4318/v1/traces',
  batchSize: 32,
  flushIntervalMs: 5000,
  maxQueueSpans: 512,
  timeoutMs: 3000,
  allowRemoteEndpoint: false,
});

const TRACEPARENT_RE = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;
const ALL_ZERO_32 = '00000000000000000000000000000000';
const ALL_ZERO_16 = '0000000000000000';

function generateTraceId() {
  let hex = crypto.randomBytes(16).toString('hex');
  if (hex === ALL_ZERO_32) hex = '00000000000000000000000000000001';
  return hex;
}

function generateSpanId() {
  let hex = crypto.randomBytes(8).toString('hex');
  if (hex === ALL_ZERO_16) hex = '0000000000000001';
  return hex;
}

function parseTraceparent(header) {
  if (typeof header !== 'string') return null;
  const trimmed = header.trim();
  if (!trimmed) return null;
  const match = TRACEPARENT_RE.exec(trimmed);
  if (!match) return null;
  const version = match[1].toLowerCase();
  const traceId = match[2].toLowerCase();
  const parentSpanId = match[3].toLowerCase();
  const traceFlags = match[4].toLowerCase();
  if (version === 'ff' || traceId === ALL_ZERO_32 || parentSpanId === ALL_ZERO_16) {
    return null;
  }
  return { version, traceId, parentSpanId, traceFlags };
}

function resolveTraceContext(reqHeaders = null) {
  const raw = reqHeaders && typeof reqHeaders === 'object'
    ? (reqHeaders.traceparent || reqHeaders.Traceparent || '')
    : '';
  const parsed = parseTraceparent(Array.isArray(raw) ? raw[0] : raw);
  const traceId = parsed ? parsed.traceId : generateTraceId();
  const parentSpanId = parsed ? parsed.parentSpanId : '';
  const spanId = generateSpanId();
  const traceFlags = parsed ? parsed.traceFlags : '01';
  return {
    traceId,
    spanId,
    parentSpanId,
    traceFlags,
    traceparent: `00-${traceId}-${spanId}-${traceFlags}`,
  };
}

function isStrictLoopbackHost(hostname) {
  const clean = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  return clean === '127.0.0.1' || clean === 'localhost' || clean === '::1';
}

function isOtlpEndpointAllowed(endpointStr, { allowRemoteEndpoint = false } = {}) {
  const raw = String(endpointStr || '').trim();
  if (!raw) {
    return { allowed: false, url: null, reason: 'empty_endpoint' };
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { allowed: false, url: null, reason: 'invalid_url' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { allowed: false, url: null, reason: `unsupported_protocol:${parsed.protocol}` };
  }
  if (parsed.username || parsed.password) {
    return { allowed: false, url: null, reason: 'embedded_credentials_disallowed' };
  }
  if (!allowRemoteEndpoint && !isStrictLoopbackHost(parsed.hostname)) {
    return { allowed: false, url: null, reason: `remote_endpoint_blocked:${parsed.hostname}` };
  }
  return { allowed: true, url: parsed, reason: 'ok' };
}

function normalizeOtlpExporterOptions(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_OTLP_EXPORTER_OPTIONS };
  }
  const endpointRaw = typeof raw.endpoint === 'string' && raw.endpoint.trim()
    ? raw.endpoint.trim().slice(0, 512)
    : DEFAULT_OTLP_EXPORTER_OPTIONS.endpoint;
  const batchRaw = Number(raw.batchSize);
  const batchSize = Number.isFinite(batchRaw)
    ? Math.max(1, Math.min(128, Math.floor(batchRaw)))
    : DEFAULT_OTLP_EXPORTER_OPTIONS.batchSize;
  const flushRaw = Number(raw.flushIntervalMs);
  const flushIntervalMs = Number.isFinite(flushRaw)
    ? Math.max(100, Math.min(60000, Math.floor(flushRaw)))
    : DEFAULT_OTLP_EXPORTER_OPTIONS.flushIntervalMs;
  const queueRaw = Number(raw.maxQueueSpans);
  const maxQueueSpans = Number.isFinite(queueRaw)
    ? Math.max(16, Math.min(2048, Math.floor(queueRaw)))
    : DEFAULT_OTLP_EXPORTER_OPTIONS.maxQueueSpans;
  const timeoutRaw = Number(raw.timeoutMs);
  const timeoutMs = Number.isFinite(timeoutRaw)
    ? Math.max(200, Math.min(30000, Math.floor(timeoutRaw)))
    : DEFAULT_OTLP_EXPORTER_OPTIONS.timeoutMs;
  return {
    enabled: Boolean(raw.enabled),
    endpoint: endpointRaw,
    batchSize,
    flushIntervalMs,
    maxQueueSpans,
    timeoutMs,
    allowRemoteEndpoint: Boolean(raw.allowRemoteEndpoint),
  };
}

function msToUnixNanoString(ms) {
  const safeMs = Number.isFinite(Number(ms)) && Number(ms) > 0 ? Math.floor(Number(ms)) : Date.now();
  return String(BigInt(safeMs) * 1000000n);
}

function toOtlpAttr(key, value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') {
    return { key, value: { boolValue: value } };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    if (Number.isInteger(value)) {
      return { key, value: { intValue: String(value) } };
    }
    return { key, value: { doubleValue: value } };
  }
  if (Array.isArray(value)) {
    const vals = value
      .filter((v) => v !== undefined && v !== null)
      .map((v) => ({ stringValue: scrubText(String(v)).slice(0, 128) }));
    return { key, value: { arrayValue: { values: vals } } };
  }
  return { key, value: { stringValue: scrubText(String(value)).slice(0, 256) } };
}

function mapGenAiProviderName(provider, protocol = '', model = '') {
  const raw = String(provider || resolveUsageProvider({ protocol, model }) || 'openai').toLowerCase();
  if (raw === 'gemini') return 'google';
  return raw;
}

function mapGenAiOperationName(protocol = '', endpoint = '') {
  const ep = String(endpoint || '').toLowerCase();
  if (protocol === 'google-gemini' || ep.includes('generatecontent')) return 'generate_content';
  if (protocol === 'openai-responses' || ep.includes('/v1/responses')) return 'chat';
  return 'chat';
}

function buildOtlpSpan(session = {}) {
  const traceId = typeof session.traceId === 'string' && /^[0-9a-f]{32}$/i.test(session.traceId)
    ? session.traceId.toLowerCase()
    : generateTraceId();
  const spanId = typeof session.spanId === 'string' && /^[0-9a-f]{16}$/i.test(session.spanId)
    ? session.spanId.toLowerCase()
    : generateSpanId();
  const parentSpanId = typeof session.parentSpanId === 'string' && /^[0-9a-f]{16}$/i.test(session.parentSpanId)
    ? session.parentSpanId.toLowerCase()
    : '';

  const startMs = Number(session.startedAtMs) || Date.now();
  const endMs = Math.max(startMs, Number(session.completedAtMs) || (startMs + Math.max(0, Number(session.latencyMs) || 0)));
  const statusCode = Number(session.statusCode) || 200;
  const usage = session.usage || {};
  const reqModel = String(session.model || '');
  const respModel = String(session.actualModel || session.model || '');
  const operationName = mapGenAiOperationName(session.protocol, session.endpoint);
  const providerName = mapGenAiProviderName(usage.provider, session.protocol, respModel || reqModel);

  const finishReason = session.finishReason
    ? String(session.finishReason)
    : (statusCode >= 400 ? 'error' : 'stop');
  const cacheStatus = session.memoHit ? 'HIT' : (session.coalesced ? 'COALESCED' : 'MISS');

  const rawAttrs = [
    toOtlpAttr('gen_ai.operation.name', operationName),
    toOtlpAttr('gen_ai.provider.name', providerName),
    toOtlpAttr('gen_ai.request.model', reqModel),
    toOtlpAttr('gen_ai.response.model', respModel),
    toOtlpAttr('gen_ai.usage.input_tokens', Math.max(0, Math.round(Number(usage.promptTokens ?? usage.inputTokens ?? 0) || 0))),
    toOtlpAttr('gen_ai.usage.output_tokens', Math.max(0, Math.round(Number(usage.outputTokens ?? 0) || 0))),
    toOtlpAttr('gen_ai.usage.cache_read.input_tokens', Math.max(0, Math.round(Number(usage.cachedTokens ?? 0) || 0))),
    toOtlpAttr('gen_ai.usage.cache_creation.input_tokens', Math.max(0, Math.round(Number(usage.cacheWriteTokens ?? 0) || 0))),
    toOtlpAttr('gen_ai.usage.reasoning_tokens', Math.max(0, Math.round(Number(usage.reasoningTokens ?? session.thinkingTokensEst ?? 0) || 0))),
    toOtlpAttr('gen_ai.response.finish_reasons', [finishReason]),
    toOtlpAttr('http.response.status_code', statusCode),
    toOtlpAttr('coldcoffee.session_id', session.sessionId || ''),
    toOtlpAttr('coldcoffee.route_id', session.routeId || ''),
    toOtlpAttr('coldcoffee.protocol', session.protocol || ''),
    toOtlpAttr('coldcoffee.endpoint', session.endpoint || ''),
    session.ttftMs !== null && session.ttftMs !== undefined
      ? toOtlpAttr('coldcoffee.ttft_ms', Number(session.ttftMs))
      : null,
    toOtlpAttr('coldcoffee.tps', Number(session.tps) || 0),
    toOtlpAttr('coldcoffee.self_heal.triggered', Boolean(session.selfHealed)),
    toOtlpAttr('coldcoffee.self_heal.strategy', session.selfHealStrategy || ''),
    toOtlpAttr('coldcoffee.cache.status', cacheStatus),
    toOtlpAttr('coldcoffee.loop_broken', Boolean(session.loopBroken)),
    toOtlpAttr('coldcoffee.schema_healed', Boolean(session.schemaHealed)),
    toOtlpAttr('coldcoffee.escalated', Boolean(session.escalated)),
    toOtlpAttr('coldcoffee.media_repaired', Boolean(session.mediaRepaired)),
    toOtlpAttr('coldcoffee.thinking_ms', Math.max(0, Math.round(Number(session.thinkingMs) || 0))),
    toOtlpAttr('coldcoffee.thinking_tokens_est', Math.max(0, Math.round(Number(session.thinkingTokensEst) || 0))),
    toOtlpAttr('coldcoffee.thinking_runaway', Boolean(session.thinkingRunaway)),
    toOtlpAttr('coldcoffee.tools_minified', Boolean(session.toolsMinified)),
    toOtlpAttr('coldcoffee.dlp_redacted', Boolean(session.dlpRedacted)),
    toOtlpAttr('coldcoffee.budget_action', session.budgetAction || ''),
    toOtlpAttr('coldcoffee.chaos_drill', Boolean(session.chaosDrill)),
    toOtlpAttr('coldcoffee.plugin_short_circuit', Boolean(session.pluginShortCircuit)),
    toOtlpAttr('coldcoffee.realtime_session', Boolean(session.realtimeSession)),
    toOtlpAttr('coldcoffee.local_fallback', Boolean(session.localFallback)),
  ].filter(Boolean);

  const spanName = reqModel ? `${operationName} ${scrubText(reqModel).slice(0, 64)}` : operationName;
  const span = {
    traceId,
    spanId,
    ...(parentSpanId ? { parentSpanId } : {}),
    name: spanName,
    kind: 3, // SPAN_KIND_CLIENT
    startTimeUnixNano: msToUnixNanoString(startMs),
    endTimeUnixNano: msToUnixNanoString(endMs),
    attributes: rawAttrs,
    status: statusCode >= 400
      ? { code: 2, message: scrubText(session.error || `HTTP ${statusCode}`).slice(0, 200) }
      : { code: 1 },
  };
  return scrubValue(span);
}

function buildOtlpExportPayload(spans = [], { serviceName = OTLP_SERVICE_NAME, serviceVersion = OTLP_SCHEMA_VERSION } = {}) {
  const safeSpans = Array.isArray(spans) ? spans : [];
  return scrubValue({
    resourceSpans: [
      {
        resource: {
          attributes: [
            toOtlpAttr('service.name', serviceName),
            toOtlpAttr('service.version', serviceVersion),
            toOtlpAttr('telemetry.sdk.name', 'coldcoffee-zero-dep-otlp'),
            toOtlpAttr('telemetry.sdk.language', 'nodejs'),
          ],
        },
        scopeSpans: [
          {
            scope: {
              name: serviceName,
              version: serviceVersion,
            },
            spans: safeSpans,
          },
        ],
      },
    ],
  });
}

function defaultPostOtlpJson(targetUrl, bodyBuffer, { timeoutMs = 3000, onAbortRegister = null } = {}) {
  return new Promise((resolve, reject) => {
    const transport = targetUrl.protocol === 'https:' ? https : http;
    let settled = false;
    const req = transport.request(
      {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(bodyBuffer.length),
          'User-Agent': `ColdCoffee-Native-Kernel/${OTLP_SCHEMA_VERSION}`,
        },
      },
      (res) => {
        res.resume();
        res.once('end', () => {
          if (settled) return;
          settled = true;
          resolve({ statusCode: res.statusCode || 0 });
        });
        res.once('error', (err) => {
          if (settled) return;
          settled = true;
          reject(err);
        });
      }
    );

    if (typeof onAbortRegister === 'function') {
      onAbortRegister(() => {
        if (!req.destroyed) req.destroy();
      });
    }

    req.setTimeout(timeoutMs, () => {
      const err = new Error(`OTLP export timeout after ${timeoutMs}ms`);
      err.code = 'ETIMEDOUT';
      req.destroy(err);
    });
    req.once('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    req.end(bodyBuffer);
  });
}

class OtlpTraceExporter {
  constructor(options = {}) {
    this.config = normalizeOtlpExporterOptions(options.config || options);
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.maxPullSpans = Math.max(16, Math.min(500, Number(options.maxPullSpans) || MAX_PULL_SPANS));
    this._onBatchExported = typeof options.onBatchExported === 'function' ? options.onBatchExported : null;
    this._postImpl = typeof options.postImpl === 'function' ? options.postImpl : defaultPostOtlpJson;

    this._recentSpans = [];
    this._queue = [];
    this._spansExported = 0;
    this._exportFailures = 0;
    this._flushTimer = null;
    this._flushing = false;
    this._activeAborts = new Set();

    if (this.config.enabled) {
      this._armTimer();
    }
  }

  setBatchListener(fn) {
    this._onBatchExported = typeof fn === 'function' ? fn : null;
  }

  getConfig() {
    return { ...this.config };
  }

  configure(raw) {
    this.config = normalizeOtlpExporterOptions(raw);
    while (this._queue.length > this.config.maxQueueSpans) {
      this._queue.shift();
    }
    if (this.config.enabled) {
      this._armTimer();
    } else {
      this._clearTimer();
    }
    return this.getConfig();
  }

  _clearTimer() {
    if (this._flushTimer) {
      clearInterval(this._flushTimer);
      this._flushTimer = null;
    }
  }

  _armTimer() {
    this._clearTimer();
    if (!this.config.enabled) return;
    this._flushTimer = setInterval(() => {
      if (this._queue.length > 0 && !this._flushing) {
        this.flush().catch(() => { /* accounted in exportFailures */ });
      }
    }, this.config.flushIntervalMs);
    if (typeof this._flushTimer.unref === 'function') {
      this._flushTimer.unref();
    }
  }

  recordSessionSpan(session) {
    const span = buildOtlpSpan(session);
    this._recentSpans.push(span);
    while (this._recentSpans.length > this.maxPullSpans) {
      this._recentSpans.shift();
    }

    if (this.config.enabled) {
      this._queue.push(span);
      while (this._queue.length > this.config.maxQueueSpans) {
        this._queue.shift();
      }
      if (this._queue.length >= this.config.batchSize && !this._flushing) {
        setImmediate(() => {
          if (this._queue.length > 0 && !this._flushing) {
            this.flush().catch(() => { /* accounted in exportFailures */ });
          }
        });
      }
    }
    return span;
  }

  updateRecentSpan(session) {
    if (!session || !session.spanId) return null;
    const spanIdLower = String(session.spanId).toLowerCase();
    for (let i = this._recentSpans.length - 1; i >= 0; i -= 1) {
      if (this._recentSpans[i].spanId === spanIdLower) {
        const updated = buildOtlpSpan(session);
        this._recentSpans[i] = updated;
        for (let j = this._queue.length - 1; j >= 0; j -= 1) {
          if (this._queue[j].spanId === spanIdLower) {
            this._queue[j] = updated;
            break;
          }
        }
        return updated;
      }
    }
    return null;
  }

  exportRecent({ limit = 64 } = {}) {
    const clamped = Math.max(1, Math.min(MAX_PULL_SPANS, Math.floor(Number(limit) || 64)));
    const slice = this._recentSpans.slice(-clamped);
    return buildOtlpExportPayload(slice);
  }

  async flush() {
    if (this._flushing || this._queue.length === 0) {
      return { ok: true, exported: 0, skipped: true };
    }
    const check = isOtlpEndpointAllowed(this.config.endpoint, {
      allowRemoteEndpoint: this.config.allowRemoteEndpoint,
    });
    const batch = this._queue.splice(0, this.config.batchSize);
    if (!check.allowed || !check.url) {
      this._exportFailures += 1;
      return { ok: false, exported: 0, blocked: true, reason: check.reason };
    }

    this._flushing = true;
    const startedMs = this.now();
    const payload = buildOtlpExportPayload(batch);
    const bodyBuffer = Buffer.from(JSON.stringify(payload), 'utf8');
    let abortFn = null;
    try {
      const res = await this._postImpl(check.url, bodyBuffer, {
        timeoutMs: this.config.timeoutMs,
        onAbortRegister: (fn) => {
          abortFn = fn;
          this._activeAborts.add(fn);
        },
      });
      const statusCode = Number(res?.statusCode) || 0;
      if (statusCode >= 200 && statusCode < 300) {
        this._spansExported += batch.length;
        const latencyMs = Math.max(0, Math.round(this.now() - startedMs));
        if (this._onBatchExported) {
          try {
            this._onBatchExported({
              count: batch.length,
              endpoint: check.url.origin + check.url.pathname,
              statusCode,
              latencyMs,
            });
          } catch {
            // listener failure must never break exporter
          }
        }
        return { ok: true, exported: batch.length, statusCode, latencyMs };
      }
      this._exportFailures += 1;
      return { ok: false, exported: 0, statusCode, reason: `http_${statusCode}` };
    } catch (err) {
      this._exportFailures += 1;
      return { ok: false, exported: 0, reason: scrubText(err?.message || 'otlp_export_error') };
    } finally {
      if (abortFn) this._activeAborts.delete(abortFn);
      this._flushing = false;
    }
  }

  stats() {
    return {
      otlpSpansQueued: this._queue.length,
      otlpSpansExported: this._spansExported,
      otlpExportFailures: this._exportFailures,
      recentSpansCount: this._recentSpans.length,
    };
  }

  async stop({ flushPending = false } = {}) {
    this._clearTimer();
    if (flushPending && this.config.enabled && this._queue.length > 0) {
      try {
        await this.flush();
      } catch {
        // best effort on stop
      }
    }
    for (const abort of [...this._activeAborts]) {
      try { abort(); } catch { /* ignore */ }
    }
    this._activeAborts.clear();
  }
}

module.exports = {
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
};

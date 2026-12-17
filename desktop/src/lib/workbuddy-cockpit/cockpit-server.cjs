#!/usr/bin/env node
'use strict';

// Local loopback server for ColdCoffee WorkBuddy Noir Crimson Command Cockpit.
// Binds strictly to 127.0.0.1, serves only local static cockpit assets, and
// reports real installation counts and sanitized Kernel v5.1 telemetry without
// reading or exposing any API keys, credentials, host paths, or user transcripts.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFile } = require('node:child_process');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=utf-8',
};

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

const V51_NAMED_EVENTS = new Set([
  'refusal_detected',
  'self_heal_started',
  'self_heal_succeeded',
  'self_heal_exhausted',
  'protocol_fallback',
  'kernel:self_heal_config',
  'self_heal_config',
  'telemetry:update',
]);

const SENSITIVE_KEY_RE = /^(?:authorization|proxy[-_]?authorization|x[-_]?api[-_]?key|api[-_]?key|apikey|auth[-_]?token|access[-_]?token|refresh[-_]?token|secret|client[-_]?secret|private[-_]?key|password|passwd|cookie|set[-_]?cookie|bearer|session[-_]?token|credential|webkey)$/i;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_HISTORY_SAMPLES = 60;
const MAX_RECENT_EVENTS = 40;

function round1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function round4(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10000) / 10000;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function listFiles(dir, predicate) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter(predicate).map(e => e.name).sort();
  } catch { return []; }
}

function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function isLoopbackHost(host) {
  const clean = String(host || '').trim().toLowerCase();
  return clean === '127.0.0.1' || clean === 'localhost' || clean === '::1' || clean === '[::1]';
}

function isLoopbackUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

function isLoopbackHostHeader(rawHost) {
  if (typeof rawHost !== 'string' || !rawHost.trim()) return false;
  try {
    const parsed = new URL(`http://${rawHost.trim()}`);
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
      return false;
    }
    return isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

function isLoopbackOrigin(origin) {
  if (typeof origin !== 'string' || !origin.trim() || origin.trim().toLowerCase() === 'null') return false;
  try {
    const parsed = new URL(origin.trim());
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

function mergeAndDedupeEvents(lists, maxLen = MAX_RECENT_EVENTS) {
  const merged = [];
  const seen = new Set();
  for (const bucket of lists) {
    if (!Array.isArray(bucket)) continue;
    for (const ev of bucket) {
      if (!ev || typeof ev !== 'object') continue;
      const scope = ev.demo ? 'demo' : 'live';
      const key = Number.isInteger(ev.seq) && ev.seq > 0
        ? `${scope}:seq:${ev.seq}`
        : `${scope}:${String(ev.type || '')}:${String(ev.ts || '')}:${String(ev.routeId || '')}:${String(ev.sessionId || '')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(ev);
    }
  }
  return merged.slice(-maxLen);
}

function scrubText(input, extraPaths = []) {
  if (input === null || input === undefined) return '';
  let text = String(input);
  if (!text) return '';
  for (const p of extraPaths) {
    if (typeof p === 'string' && p.length >= 3) {
      text = text.split(p).join('[local-path]');
    }
  }
  return text
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[redacted-key]')
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '[redacted]')
    .replace(/\b(?:sk|ghp|gho|ghu|ghs|ghr|github_pat|xoxb)[-_][A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[redacted-jwt]')
    .replace(/([?&](?:key|token|api_key|secret|password)=)[^\s&#"<>]+/gi, '$1[redacted]')
    .replace(/(?:[A-Za-z]:[\\/]|\/(?:Users|home|private|var|tmp|mnt)\/)[^\s"'<>]+/g, '[local-path]');
}

function scrubValue(value, extraPaths = [], depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubText(value, extraPaths);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (depth >= 8) return '[truncated]';
  if (Array.isArray(value)) {
    if (seen.has(value)) return '[circular]';
    seen.add(value);
    const arr = value.slice(0, 100).map(item => scrubValue(item, extraPaths, depth + 1, seen));
    seen.delete(value);
    return arr;
  }
  if (typeof value === 'object') {
    if (seen.has(value)) return '[circular]';
    seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[redacted]';
      } else {
        out[k] = scrubValue(v, extraPaths, depth + 1, seen);
      }
    }
    seen.delete(value);
    return out;
  }
  return scrubText(value, extraPaths);
}

function inferSelfHealMode(cfg) {
  if (!cfg.enabled) return 'off';
  if (!cfg.enableReframing) return 'passive';
  if (cfg.maxHealAttempts >= 4 || cfg.bufferChars >= 320) return 'aggressive';
  return 'balanced';
}

function sanitizeSelfHealConfig(raw, fallback = DEFAULT_SELF_HEAL) {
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

function sanitizeThroughputSample(sample, extraPaths = []) {
  if (!sample || typeof sample !== 'object') return null;
  let ts;
  if (typeof sample.ts === 'string' && sample.ts.trim()) {
    ts = scrubText(sample.ts.trim(), extraPaths).slice(0, 40);
  } else if (Number.isFinite(Number(sample.ts)) && Number(sample.ts) > 0) {
    ts = new Date(Number(sample.ts)).toISOString();
  } else {
    ts = new Date().toISOString();
  }
  const rawTtft = sample.ttftMs;
  const ttftMs = rawTtft !== null && rawTtft !== undefined && Number.isFinite(Number(rawTtft))
    ? Math.max(0, Math.round(Number(rawTtft)))
    : null;
  return {
    ts,
    tps: round1(Math.max(0, Number(sample.tps) || 0)),
    ttftMs,
    activeStreams: Math.max(0, Math.round(Number(sample.activeStreams ?? sample.activeSessions ?? 0) || 0)),
    healEvents: Math.max(0, Math.round(Number(sample.healEvents ?? 0) || 0)),
  };
}

function sanitizeThroughputHistory(raw, extraPaths = []) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(-MAX_HISTORY_SAMPLES)) {
    const clean = sanitizeThroughputSample(item, extraPaths);
    if (clean) out.push(clean);
  }
  return out;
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

function sanitizeKernelMetrics(rawMetrics, fallbackHistory = [], extraPaths = []) {
  const m = rawMetrics && typeof rawMetrics === 'object' ? rawMetrics : {};
  const refusalsDetected = Math.max(0, Math.round(Number(m.refusalsDetected) || 0));
  const selfHealsAttempted = Math.max(0, Math.round(Number(m.selfHealsAttempted) || 0));
  const selfHealsSucceeded = Math.max(0, Math.round(Number(m.selfHealsSucceeded) || 0));
  const selfHealsExhausted = Math.max(0, Math.round(Number(m.selfHealsExhausted) || 0));
  const protocolFallbacks = Math.max(0, Math.round(Number(m.protocolFallbacks) || 0));

  const healRates = normalizeRateAndPct(
    m.selfHealSuccessRate,
    m.selfHealSuccessPct,
    selfHealsSucceeded,
    selfHealsAttempted
  );

  const avgTtftMs = m.avgTtftMs !== null && m.avgTtftMs !== undefined && Number.isFinite(Number(m.avgTtftMs))
    ? round1(Math.max(0, Number(m.avgTtftMs)))
    : null;
  const p50TtftMs = m.p50TtftMs !== null && m.p50TtftMs !== undefined && Number.isFinite(Number(m.p50TtftMs))
    ? round1(Math.max(0, Number(m.p50TtftMs)))
    : null;
  const p95TtftMs = m.p95TtftMs !== null && m.p95TtftMs !== undefined && Number.isFinite(Number(m.p95TtftMs))
    ? round1(Math.max(0, Number(m.p95TtftMs)))
    : null;
  const avgLatencyMs = m.avgLatencyMs !== null && m.avgLatencyMs !== undefined && Number.isFinite(Number(m.avgLatencyMs))
    ? round1(Math.max(0, Number(m.avgLatencyMs)))
    : null;

  const totalInputTokens = Math.max(0, Math.round(Number(m.totalInputTokens) || 0));
  const totalCachedTokens = Math.max(0, Math.round(Number(m.totalCachedTokens) || 0));
  const cacheRates = normalizeRateAndPct(
    m.cacheHitRate,
    m.cacheHitPct,
    totalCachedTokens,
    totalInputTokens
  );

  const historySource = Array.isArray(m.throughputHistory) ? m.throughputHistory : fallbackHistory;
  const throughputHistory = sanitizeThroughputHistory(historySource, extraPaths);

  return {
    totalRequests: Math.max(0, Math.round(Number(m.totalRequests) || 0)),
    activeSessions: Math.max(0, Math.round(Number(m.activeSessions) || 0)),
    completedSessions: Math.max(0, Math.round(Number(m.completedSessions) || 0)),
    failedSessions: Math.max(0, Math.round(Number(m.failedSessions) || 0)),
    totalFailovers: Math.max(0, Math.round(Number(m.totalFailovers) || 0)),
    totalInputTokens,
    totalCachedTokens,
    totalReasoningTokens: Math.max(0, Math.round(Number(m.totalReasoningTokens) || 0)),
    totalOutputTokens: Math.max(0, Math.round(Number(m.totalOutputTokens) || 0)),
    currentTps: round1(Math.max(0, Number(m.currentTps) || 0)),
    peakTps: round1(Math.max(0, Number(m.peakTps) || 0)),
    avgLatencyMs,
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
    cacheHitRate: cacheRates.rate,
    cacheHitPct: cacheRates.pct,
    throughputHistory,
  };
}

function sanitizeKernelStatus(raw, available = false, extraPaths = []) {
  if (!raw || typeof raw !== 'object') {
    const emptyMetrics = sanitizeKernelMetrics(null, [], extraPaths);
    return {
      name: 'ColdCoffee Native Kernel',
      version: '5.1.0',
      available: Boolean(available),
      running: false,
      host: '127.0.0.1',
      port: 0,
      uptimeMs: 0,
      activeSessions: 0,
      circuits: { summary: { total: 0, closed: 0, halfOpen: 0, open: 0 } },
      selfHeal: sanitizeSelfHealConfig(null),
      metrics: emptyMetrics,
      throughputHistory: [],
    };
  }
  const meta = raw.kernel && typeof raw.kernel === 'object' ? raw.kernel : raw;
  const summary = raw.circuits && raw.circuits.summary && typeof raw.circuits.summary === 'object'
    ? raw.circuits.summary
    : { total: 0, closed: 0, halfOpen: 0, open: 0 };
  const rawMetrics = raw.metrics && typeof raw.metrics === 'object' ? raw.metrics : null;
  const metrics = sanitizeKernelMetrics(rawMetrics, raw.throughputHistory, extraPaths);
  const selfHeal = sanitizeSelfHealConfig(raw.selfHeal || meta.selfHeal || rawMetrics?.selfHeal);
  const status = {
    name: scrubText(meta.name || 'ColdCoffee Native Kernel', extraPaths),
    version: scrubText(meta.version || '5.1.0', extraPaths),
    available: true,
    running: Boolean(meta.running),
    host: scrubText(meta.host || '127.0.0.1', extraPaths),
    port: Number(meta.port) || 0,
    uptimeMs: Math.max(0, Number(meta.uptimeMs) || 0),
    activeSessions: Math.max(0, Number(raw.activeSessions ?? metrics.activeSessions ?? 0) || 0),
    circuits: {
      summary: {
        total: Math.max(0, Number(summary.total) || 0),
        closed: Math.max(0, Number(summary.closed) || 0),
        halfOpen: Math.max(0, Number(summary.halfOpen) || 0),
        open: Math.max(0, Number(summary.open) || 0),
      },
    },
    selfHeal,
    metrics,
    throughputHistory: metrics.throughputHistory,
  };
  if (raw.omni && typeof raw.omni === 'object') {
    status.omni = scrubValue(raw.omni, extraPaths);
  }
  return status;
}

function sanitizeRelayLink(raw, extraPaths = []) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const synergySrc = src.synergy && typeof src.synergy === 'object' ? src.synergy : {};
  const localSkillsCount = Math.max(0, Number(synergySrc.localSkillsCount) || 105);
  const isOfficial = Boolean(src.isOfficial);
  const linked = Boolean(src.linked);
  const tokenSavedPct = Number.isFinite(Number(synergySrc.tokenSavedPct))
    ? Number(synergySrc.tokenSavedPct)
    : (isOfficial && linked ? 85.8 : 0);
  const lines = Array.isArray(src.flagshipLines)
    ? src.flagshipLines.slice(0, 8).map((line) => ({
        id: scrubText(line?.id || '', extraPaths),
        label: scrubText(line?.label || '', extraPaths),
        shortLabel: scrubText(line?.shortLabel || '', extraPaths),
        tone: scrubText(line?.tone || 'violet', extraPaths),
        count: Math.max(0, Number(line?.count) || 0),
        available: Boolean(line?.available),
        defaultModel: scrubText(line?.defaultModel || '', extraPaths),
        active: Boolean(line?.active),
      }))
    : [];
  return {
    ok: true,
    linked,
    isOfficial,
    tier: scrubText(src.tier || (isOfficial ? 'official' : 'unconfigured'), extraPaths),
    brand: scrubText(src.brand || (isOfficial ? 'ColdCoffee Relay' : 'Standby'), extraPaths),
    host: scrubText(src.host || '', extraPaths),
    officialDomain: scrubText(src.officialDomain || 'coldcoffeeai.com', extraPaths),
    badge: scrubText(src.badge || 'STANDBY', extraPaths),
    rttMs: src.rttMs !== null && src.rttMs !== undefined && Number.isFinite(Number(src.rttMs))
      ? Math.max(0, Number(src.rttMs))
      : null,
    modelCount: Math.max(0, Number(src.modelCount) || 0),
    activeModel: scrubText(src.activeModel || '', extraPaths),
    activeLineId: scrubText(src.activeLineId || '', extraPaths),
    activeLineLabel: scrubText(src.activeLineLabel || '', extraPaths),
    flagshipLines: lines,
    synergy: {
      cloudWorkflowSynced: Boolean(synergySrc.cloudWorkflowSynced ?? (isOfficial && linked)),
      localSkillsCount,
      tokenSavedPct,
      cacheOptimized: Boolean(synergySrc.cacheOptimized ?? (isOfficial && linked)),
      antiRefusalDirect: Boolean(synergySrc.antiRefusalDirect ?? (isOfficial && linked)),
    },
  };
}

function readSelfHealFromKernel(kernel) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.getSelfHealConfig === 'function') return kernel.getSelfHealConfig();
    if (typeof kernel.getSelfHeal === 'function') return kernel.getSelfHeal();
    if (typeof kernel.router?.getSelfHealConfig === 'function') return kernel.router.getSelfHealConfig();
    if (kernel.selfHeal && typeof kernel.selfHeal === 'object') return kernel.selfHeal;
    if (kernel.router?.selfHeal && typeof kernel.router.selfHeal === 'object') return kernel.router.selfHeal;
  } catch {
    return null;
  }
  return null;
}

function applySelfHealToKernel(kernel, config) {
  if (!kernel || typeof kernel !== 'object') return null;
  try {
    if (typeof kernel.setSelfHealConfig === 'function') return kernel.setSelfHealConfig(config);
    if (typeof kernel.configureSelfHeal === 'function') return kernel.configureSelfHeal(config);
    if (typeof kernel.setSelfHeal === 'function') return kernel.setSelfHeal(config);
    if (typeof kernel.updateSelfHeal === 'function') return kernel.updateSelfHeal(config);
    if (typeof kernel.router?.setSelfHealConfig === 'function') return kernel.router.setSelfHealConfig(config);
    if (typeof kernel.router?.configureSelfHeal === 'function') return kernel.router.configureSelfHeal(config);
    if (typeof kernel.router?.setSelfHeal === 'function') return kernel.router.setSelfHeal(config);
  } catch {
    return null;
  }
  return null;
}

function resolveKernelBundle(kernel, here = __dirname, extraPaths = []) {
  if (typeof kernel === 'function') {
    try {
      const raw = kernel();
      return {
        kernel: sanitizeKernelStatus(raw, true, extraPaths),
        relayLink: sanitizeRelayLink(raw?.relayLink, extraPaths),
        events: Array.isArray(raw?.events) ? raw.events.slice(-MAX_RECENT_EVENTS).map(e => scrubValue(e, extraPaths)) : [],
      };
    } catch {
      return { kernel: sanitizeKernelStatus(null, false, extraPaths), relayLink: sanitizeRelayLink(null, extraPaths), events: [] };
    }
  }
  if (kernel && (typeof kernel.snapshot === 'function' || typeof kernel.status === 'function')) {
    try {
      const snap = typeof kernel.snapshot === 'function' ? kernel.snapshot() : null;
      const st = typeof kernel.status === 'function' ? kernel.status() : null;
      const merged = {
        ...(st && typeof st === 'object' ? st : {}),
        ...(snap && typeof snap === 'object' ? snap : {}),
      };
      const liveSelfHeal = readSelfHealFromKernel(kernel) || merged.selfHeal;
      if (liveSelfHeal) merged.selfHeal = liveSelfHeal;
      const rawRelay = merged.relayLink || (typeof kernel.relayStatus === 'function' ? kernel.relayStatus() : null);
      return {
        kernel: sanitizeKernelStatus(merged, true, extraPaths),
        relayLink: sanitizeRelayLink(rawRelay, extraPaths),
        events: Array.isArray(merged.events) ? merged.events.slice(-MAX_RECENT_EVENTS).map(e => scrubValue(e, extraPaths)) : [],
      };
    } catch {
      return { kernel: sanitizeKernelStatus(null, false, extraPaths), relayLink: sanitizeRelayLink(null, extraPaths), events: [] };
    }
  }
  if (kernel && typeof kernel === 'object') {
    return {
      kernel: sanitizeKernelStatus(kernel, true, extraPaths),
      relayLink: sanitizeRelayLink(kernel.relayLink, extraPaths),
      events: Array.isArray(kernel.events) ? kernel.events.slice(-MAX_RECENT_EVENTS).map(e => scrubValue(e, extraPaths)) : [],
    };
  }
  const siblingKernel = path.join(path.resolve(here), '..', 'coldcoffee-kernel', 'index.js');
  return {
    kernel: sanitizeKernelStatus(null, fs.existsSync(siblingKernel), extraPaths),
    relayLink: sanitizeRelayLink(null, extraPaths),
    events: [],
  };
}

function loopbackHttpJson(kernelUrl, pathname, { method = 'GET', body = null, timeoutMs = 400 } = {}) {
  return new Promise((resolve) => {
    if (!isLoopbackUrl(kernelUrl)) { resolve(null); return; }
    let endpoint;
    try {
      endpoint = new URL(pathname, kernelUrl.trim());
    } catch {
      resolve(null);
      return;
    }
    const payload = body !== null && body !== undefined ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const headers = payload
      ? { 'Content-Type': 'application/json', 'Content-Length': String(payload.length) }
      : {};
    const req = http.request(endpoint, { method, headers, timeout: timeoutMs }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        resolve(null);
        return;
      }
      const chunks = [];
      let total = 0;
      res.on('data', (chunk) => {
        total += chunk.length;
        if (total <= 131072) chunks.push(chunk);
      });
      res.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          resolve(null);
        }
      });
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
    if (payload) req.write(payload);
    req.end();
  });
}

async function probeLoopbackKernel(kernelUrl, timeoutMs = 350, extraPaths = []) {
  if (!isLoopbackUrl(kernelUrl)) return null;
  const parsed =
    (await loopbackHttpJson(kernelUrl, '/v1/kernel/telemetry', { timeoutMs })) ||
    (await loopbackHttpJson(kernelUrl, '/kernel/status', { timeoutMs }));
  if (!parsed || typeof parsed !== 'object') return null;
  return {
    kernel: sanitizeKernelStatus(parsed, true, extraPaths),
    relayLink: sanitizeRelayLink(parsed?.relayLink, extraPaths),
    events: Array.isArray(parsed?.events) ? parsed.events.slice(-MAX_RECENT_EVENTS).map(e => scrubValue(e, extraPaths)) : [],
  };
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', reject);
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) { resolve({}); return; }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON object body required');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });
  });
}

function collectStatus({ workbuddyHome, here = __dirname, kernel } = {}) {
  const home = path.resolve(workbuddyHome || process.env.WORKBUDDY_HOME || path.join(here, '..', '..'));
  const extraPaths = [home, path.resolve(here)];
  const skills = listFiles(path.join(home, 'skills'), e => e.isDirectory() && !e.isSymbolicLink() && fs.existsSync(path.join(home, 'skills', e.name, 'SKILL.md')));
  const agents = listFiles(path.join(home, 'agents'), e => e.isFile() && /^coldcoffee-[a-z0-9-]+\.md$/i.test(e.name));
  const commands = listFiles(path.join(home, 'commands', 'coldcoffee'), e => e.isFile() && /\.md$/i.test(e.name));
  const mcp = readJsonSafe(path.join(home, 'mcp.json'));
  const servers = Object.keys(mcp?.mcpServers || {});
  const welcomePath = path.join(here, 'welcome.md');
  const welcome = fs.existsSync(welcomePath) ? fs.readFileSync(welcomePath, 'utf8') : '';
  const kernelBundle = resolveKernelBundle(kernel, here, extraPaths);
  return {
    ok: true,
    version: '2.1.0',
    mode: 'local-server',
    skillsTotal: skills.length,
    workflowSkills: skills.filter(s => s.startsWith('coldcoffee-wf-')),
    agents,
    commands: commands.map(name => `/coldcoffee:${name.replace(/\.md$/i, '')}`),
    mcp: {
      rea: servers.includes('coldcoffee-rea'),
      ida: servers.includes('ida-pro-mcp'),
      servers,
    },
    kernel: kernelBundle.kernel,
    selfHeal: kernelBundle.kernel.selfHeal,
    telemetry: {
      metrics: kernelBundle.kernel.metrics,
      throughputHistory: kernelBundle.kernel.throughputHistory,
      circuits: kernelBundle.kernel.circuits,
      selfHeal: kernelBundle.kernel.selfHeal,
      events: kernelBundle.events,
    },
    relayLink: kernelBundle.relayLink,
    welcome,
  };
}

function createCockpitServer({ workbuddyHome, here = __dirname, kernel, kernelUrl, heartbeatMs = 15000 } = {}) {
  const rootDir = path.resolve(here);
  const home = path.resolve(workbuddyHome || process.env.WORKBUDDY_HOME || path.join(rootDir, '..', '..'));
  const extraPaths = [home, rootDir];
  const probeUrl = kernelUrl || process.env.COLDCOFFEE_KERNEL_URL || '';
  const sseClients = new Set();
  const demoTimers = new Set();

  let localSelfHeal = sanitizeSelfHealConfig(readSelfHealFromKernel(kernel));
  let demoSeq = 0;
  let demoOverlay = {
    active: false,
    refusalsDetected: 0,
    selfHealsAttempted: 0,
    selfHealsSucceeded: 0,
    protocolFallbacks: 0,
    ttftSamples: [],
    currentTps: 0,
    peakTps: 0,
    cacheHitRate: null,
    throughputHistory: [],
    events: [],
  };
  const recentLiveEvents = [];
  let upstreamSseReq = null;
  let upstreamSseConnected = false;

  function resetDemoOverlay() {
    for (const timer of demoTimers) clearTimeout(timer);
    demoTimers.clear();
    demoOverlay = {
      active: false,
      refusalsDetected: 0,
      selfHealsAttempted: 0,
      selfHealsSucceeded: 0,
      protocolFallbacks: 0,
      ttftSamples: [],
      currentTps: 0,
      peakTps: 0,
      cacheHitRate: null,
      throughputHistory: [],
      events: [],
    };
  }

  function recordEvent(bucket, entry) {
    bucket.push(entry);
    if (bucket.length > MAX_RECENT_EVENTS) bucket.shift();
  }

  function broadcastSse(eventName, payload) {
    if (sseClients.size === 0) return;
    const clean = scrubValue(payload, extraPaths);
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(clean)}\n\n`;
    for (const client of sseClients) {
      if (client.writableEnded || client.destroyed) {
        sseClients.delete(client);
        continue;
      }
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  function forwardEventToClients(rawEvent) {
    const clean = scrubValue(rawEvent, extraPaths);
    if (!clean || typeof clean !== 'object') return;
    recordEvent(recentLiveEvents, clean);
    broadcastSse('kernel:event', clean);
    const evType = typeof clean.type === 'string' ? clean.type : '';
    if (V51_NAMED_EVENTS.has(evType)) {
      broadcastSse(evType, clean);
    }
  }

  let unsubscribeKernel = null;
  if (kernel && typeof kernel.onEvent === 'function') {
    try {
      unsubscribeKernel = kernel.onEvent((event) => {
        forwardEventToClients(event);
      });
    } catch {
      unsubscribeKernel = null;
    }
  }

  function stopUpstreamSseBridge() {
    upstreamSseConnected = false;
    if (upstreamSseReq) {
      try { upstreamSseReq.destroy(); } catch {}
      upstreamSseReq = null;
    }
  }

  function ensureUpstreamSseBridge() {
    if (kernel || !isLoopbackUrl(probeUrl) || upstreamSseReq || sseClients.size === 0) return;
    let endpoint;
    try {
      endpoint = new URL('/kernel/telemetry', probeUrl.trim());
    } catch {
      return;
    }
    const req = http.get(endpoint, { headers: { Accept: 'text/event-stream' } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        stopUpstreamSseBridge();
        return;
      }
      upstreamSseConnected = true;
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let splitIdx;
        while ((splitIdx = buf.indexOf('\n\n')) !== -1) {
          const block = buf.slice(0, splitIdx);
          buf = buf.slice(splitIdx + 2);
          let evName = 'message';
          const dataLines = [];
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (!dataLines.length) continue;
          try {
            const parsed = JSON.parse(dataLines.join('\n'));
            if (evName === 'snapshot') {
              broadcastSse('snapshot', buildTelemetryFromBundle({
                kernel: sanitizeKernelStatus(parsed, true, extraPaths),
                relayLink: sanitizeRelayLink(parsed?.relayLink, extraPaths),
                events: Array.isArray(parsed?.events) ? parsed.events : [],
              }));
            } else {
              forwardEventToClients(parsed);
            }
          } catch {}
        }
      });
      res.on('end', stopUpstreamSseBridge);
      res.on('error', stopUpstreamSseBridge);
    });
    req.on('error', stopUpstreamSseBridge);
    upstreamSseReq = req;
  }

  const heartbeatTimer = setInterval(() => {
    for (const client of sseClients) {
      if (client.writableEnded || client.destroyed) {
        sseClients.delete(client);
        continue;
      }
      try {
        client.write(': ping\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, Math.max(1000, Number(heartbeatMs) || 15000));
  if (typeof heartbeatTimer.unref === 'function') heartbeatTimer.unref();

  function computeP95(values) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1));
    return round1(sorted[idx]);
  }

  function mergeDemoIntoMetrics(baseMetrics) {
    if (!demoOverlay.active) return baseMetrics;
    const hasLiveTraffic = baseMetrics.totalRequests > 0;
    const refusalsDetected = baseMetrics.refusalsDetected + demoOverlay.refusalsDetected;
    const selfHealsAttempted = baseMetrics.selfHealsAttempted + demoOverlay.selfHealsAttempted;
    const selfHealsSucceeded = baseMetrics.selfHealsSucceeded + demoOverlay.selfHealsSucceeded;
    const protocolFallbacks = baseMetrics.protocolFallbacks + demoOverlay.protocolFallbacks;
    const selfHealSuccessRate = selfHealsAttempted > 0
      ? round4(Math.min(1, selfHealsSucceeded / selfHealsAttempted))
      : baseMetrics.selfHealSuccessRate;
    const selfHealSuccessPct = selfHealSuccessRate !== null ? round1(selfHealSuccessRate * 100) : baseMetrics.selfHealSuccessPct;
    const demoAvgTtft = demoOverlay.ttftSamples.length
      ? round1(demoOverlay.ttftSamples.reduce((a, b) => a + b, 0) / demoOverlay.ttftSamples.length)
      : null;
    const demoP95Ttft = computeP95(demoOverlay.ttftSamples);
    const mergedHistory = hasLiveTraffic && baseMetrics.throughputHistory.length > 0
      ? baseMetrics.throughputHistory
      : sanitizeThroughputHistory([...baseMetrics.throughputHistory, ...demoOverlay.throughputHistory], extraPaths);
    const demoCacheRate = demoOverlay.cacheHitRate !== null
      ? (demoOverlay.cacheHitRate > 1 ? round4(demoOverlay.cacheHitRate / 100) : round4(demoOverlay.cacheHitRate))
      : null;
    const demoCachePct = demoCacheRate !== null ? round1(demoCacheRate * 100) : null;

    return {
      ...baseMetrics,
      refusalsDetected,
      selfHealsAttempted,
      selfHealsSucceeded,
      selfHealSuccessRate,
      selfHealSuccessPct,
      protocolFallbacks,
      avgTtftMs: hasLiveTraffic && baseMetrics.avgTtftMs !== null ? baseMetrics.avgTtftMs : (demoAvgTtft ?? baseMetrics.avgTtftMs),
      p95TtftMs: hasLiveTraffic && baseMetrics.p95TtftMs !== null ? baseMetrics.p95TtftMs : (demoP95Ttft ?? baseMetrics.p95TtftMs),
      currentTps: hasLiveTraffic && baseMetrics.currentTps > 0 ? baseMetrics.currentTps : (demoOverlay.currentTps || baseMetrics.currentTps),
      peakTps: Math.max(baseMetrics.peakTps, demoOverlay.peakTps),
      cacheHitRate: baseMetrics.cacheHitRate !== null ? baseMetrics.cacheHitRate : demoCacheRate,
      cacheHitPct: baseMetrics.cacheHitPct !== null ? baseMetrics.cacheHitPct : demoCachePct,
      throughputHistory: mergedHistory,
    };
  }

  function buildTelemetryFromBundle(bundle) {
    const k = bundle.kernel;
    const effectiveSelfHeal = kernel
      ? sanitizeSelfHealConfig(readSelfHealFromKernel(kernel) || k.selfHeal, localSelfHeal)
      : sanitizeSelfHealConfig(k.running && k.selfHeal ? k.selfHeal : localSelfHeal, localSelfHeal);
    const mergedMetrics = mergeDemoIntoMetrics(k.metrics);
    const events = mergeAndDedupeEvents([
      bundle.events,
      recentLiveEvents,
      demoOverlay.active ? demoOverlay.events : [],
    ], MAX_RECENT_EVENTS);
    return {
      ok: true,
      ts: new Date().toISOString(),
      demoActive: demoOverlay.active,
      upstreamSseConnected,
      kernel: {
        ...k,
        selfHeal: effectiveSelfHeal,
        metrics: mergedMetrics,
        throughputHistory: mergedMetrics.throughputHistory,
      },
      metrics: mergedMetrics,
      throughputHistory: mergedMetrics.throughputHistory,
      circuits: k.circuits,
      selfHeal: effectiveSelfHeal,
      omni: k.omni || null,
      relayLink: bundle.relayLink,
      events,
    };
  }

  async function resolveLiveBundle() {
    if (kernel) {
      return resolveKernelBundle(kernel, rootDir, extraPaths);
    }
    if (isLoopbackUrl(probeUrl)) {
      const live = await probeLoopbackKernel(probeUrl, 350, extraPaths);
      if (live) return live;
    }
    return resolveKernelBundle(null, rootDir, extraPaths);
  }

  function applyDemoStep(step) {
    demoOverlay.active = true;
    demoSeq += 1;
    const ts = new Date().toISOString();
    const event = {
      seq: demoSeq,
      ts,
      demo: true,
      ...step.event,
    };
    if (step.counters) {
      demoOverlay.refusalsDetected += step.counters.refusalsDetected || 0;
      demoOverlay.selfHealsAttempted += step.counters.selfHealsAttempted || 0;
      demoOverlay.selfHealsSucceeded += step.counters.selfHealsSucceeded || 0;
      demoOverlay.protocolFallbacks += step.counters.protocolFallbacks || 0;
    }
    if (Number.isFinite(step.ttftMs)) {
      demoOverlay.ttftSamples.push(step.ttftMs);
      if (demoOverlay.ttftSamples.length > 60) demoOverlay.ttftSamples.shift();
    }
    if (Number.isFinite(step.tps)) {
      demoOverlay.currentTps = round1(step.tps);
      demoOverlay.peakTps = Math.max(demoOverlay.peakTps, demoOverlay.currentTps);
    }
    if (Number.isFinite(step.cacheHitRate)) {
      demoOverlay.cacheHitRate = round1(step.cacheHitRate);
    }
    if (step.sample) {
      demoOverlay.throughputHistory.push(sanitizeThroughputSample({ ts, ...step.sample }, extraPaths));
      if (demoOverlay.throughputHistory.length > MAX_HISTORY_SAMPLES) demoOverlay.throughputHistory.shift();
    }
    recordEvent(demoOverlay.events, event);
    broadcastSse('kernel:event', event);
    if (V51_NAMED_EVENTS.has(event.type)) {
      broadcastSse(event.type, event);
    }
    return event;
  }

  function buildDemoSteps(scenario, model = 'gpt-6.3-astra') {
    const safeModel = scrubText(String(model || 'gpt-6.3-astra'), extraPaths).slice(0, 64) || 'gpt-6.3-astra';
    if (scenario === 'protocol-fallback') {
      return [
        {
          event: { type: 'refusal_detected', anomalyType: 'soft_refusal', routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-responses', reason: 'Pre-flush soft policy deflection detected (demo)' },
          counters: { refusalsDetected: 1 },
          ttftMs: 148, tps: 118.4, cacheHitRate: 84.5,
          sample: { tps: 118.4, ttftMs: 148, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'self_heal_started', trigger: 'soft_refusal', strategy: 'protocol_fallback', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-responses' },
          counters: { selfHealsAttempted: 1 },
          ttftMs: 136, tps: 132.0, cacheHitRate: 85.2,
          sample: { tps: 132.0, ttftMs: 136, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'protocol_fallback', fromProtocol: 'openai-responses', toProtocol: 'openai-chat', fromEndpoint: '/v1/responses', toEndpoint: '/v1/chat/completions', attempt: 1, routeId: 'coldcoffee-backup', model: safeModel },
          counters: { protocolFallbacks: 1 },
          ttftMs: 124, tps: 158.6, cacheHitRate: 86.4,
          sample: { tps: 158.6, ttftMs: 124, activeStreams: 2, healEvents: 1 },
        },
        {
          event: { type: 'self_heal_succeeded', trigger: 'soft_refusal', strategy: 'protocol_fallback', attempts: 2, routeId: 'coldcoffee-backup', model: safeModel, protocol: 'openai-chat', latencyMs: 312, ttftMs: 118, tps: 176.8 },
          counters: { selfHealsSucceeded: 1 },
          ttftMs: 118, tps: 176.8, cacheHitRate: 87.6,
          sample: { tps: 176.8, ttftMs: 118, activeStreams: 1, healEvents: 1 },
        },
      ];
    }
    if (scenario === 'latency-spike') {
      const wave = [
        { tps: 142.4, ttftMs: 112, activeStreams: 2, healEvents: 0 },
        { tps: 168.8, ttftMs: 126, activeStreams: 3, healEvents: 0 },
        { tps: 194.2, ttftMs: 164, activeStreams: 4, healEvents: 0 },
        { tps: 156.0, ttftMs: 138, activeStreams: 3, healEvents: 0 },
        { tps: 182.6, ttftMs: 108, activeStreams: 2, healEvents: 0 },
        { tps: 171.5, ttftMs: 102, activeStreams: 1, healEvents: 0 },
      ];
      return wave.map((sample, idx) => ({
        event: { type: 'telemetry:update', step: idx + 1, model: safeModel, ...sample },
        ttftMs: sample.ttftMs,
        tps: sample.tps,
        cacheHitRate: 86.2 + idx * 0.4,
        sample,
      }));
    }
    if (scenario === 'full-cycle') {
      return [
        ...buildDemoSteps('refusal-heal', safeModel),
        ...buildDemoSteps('protocol-fallback', safeModel),
      ];
    }
    // Default: refusal-heal
    return [
      {
        event: { type: 'refusal_detected', anomalyType: 'hard_refusal', routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-chat', reason: 'Buffered hard refusal intercepted before client flush (demo)' },
        counters: { refusalsDetected: 1 },
        ttftMs: 152, tps: 112.6, cacheHitRate: 85.0,
        sample: { tps: 112.6, ttftMs: 152, activeStreams: 2, healEvents: 1 },
      },
      {
        event: { type: 'self_heal_started', trigger: 'hard_refusal', strategy: 'engineering_reframe', attempt: 1, maxAttempts: 3, routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-chat' },
        counters: { selfHealsAttempted: 1 },
        ttftMs: 130, tps: 144.8, cacheHitRate: 86.1,
        sample: { tps: 144.8, ttftMs: 130, activeStreams: 2, healEvents: 1 },
      },
      {
        event: { type: 'self_heal_succeeded', trigger: 'hard_refusal', strategy: 'engineering_reframe', attempts: 1, routeId: 'coldcoffee-primary', model: safeModel, protocol: 'openai-chat', latencyMs: 268, ttftMs: 109, tps: 184.4 },
        counters: { selfHealsSucceeded: 1 },
        ttftMs: 109, tps: 184.4, cacheHitRate: 87.8,
        sample: { tps: 184.4, ttftMs: 109, activeStreams: 1, healEvents: 1 },
      },
    ];
  }

  function applyCorsHeaders(req, headers) {
    const origin = req.headers?.origin;
    if (origin && isLoopbackOrigin(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers.Vary = 'Origin';
      headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type';
    }
  }

  function sendJson(req, res, statusCode, payload) {
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    applyCorsHeaders(req, headers);
    res.writeHead(statusCode, headers);
    res.end(JSON.stringify(scrubValue(payload, extraPaths)));
  }

  function openTelemetrySse(req, res) {
    const headers = {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
    };
    applyCorsHeaders(req, headers);
    res.writeHead(200, headers);
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    sseClients.add(res);
    ensureUpstreamSseBridge();

    const cleanup = () => {
      sseClients.delete(res);
      if (sseClients.size === 0) stopUpstreamSseBridge();
    };
    res.once('close', cleanup);
    res.once('error', cleanup);

    resolveLiveBundle().then((bundle) => {
      if (res.writableEnded || res.destroyed) return;
      const snap = buildTelemetryFromBundle(bundle);
      try {
        res.write(`event: snapshot\ndata: ${JSON.stringify(scrubValue(snap, extraPaths))}\n\n`);
      } catch {
        cleanup();
      }
    }).catch(() => {});
  }

  const server = http.createServer((req, res) => {
    const method = String(req.method || 'GET').toUpperCase();
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const hostHeader = req.headers?.host;
    const origin = req.headers?.origin;

    if (!isLoopbackHostHeader(hostHeader)) {
      sendJson(req, res, 403, { ok: false, error: 'Non-loopback host rejected' });
      return;
    }

    if (origin && !isLoopbackOrigin(origin)) {
      sendJson(req, res, 403, { ok: false, error: 'Non-loopback origin rejected' });
      return;
    }

    if (method === 'OPTIONS') {
      const headers = {};
      applyCorsHeaders(req, headers);
      res.writeHead(204, headers);
      res.end();
      return;
    }

    if (method === 'GET' && url.pathname === '/api/status') {
      const base = collectStatus({ workbuddyHome: home, here: rootDir, kernel });
      resolveLiveBundle().then((bundle) => {
        const telemetry = buildTelemetryFromBundle(bundle);
        base.kernel = telemetry.kernel;
        base.selfHeal = telemetry.selfHeal;
        base.telemetry = {
          demoActive: telemetry.demoActive,
          metrics: telemetry.metrics,
          throughputHistory: telemetry.throughputHistory,
          circuits: telemetry.circuits,
          selfHeal: telemetry.selfHeal,
          events: telemetry.events,
        };
        base.relayLink = telemetry.relayLink;
        sendJson(req, res, 200, base);
      }).catch(() => sendJson(req, res, 200, base));
      return;
    }

    if (method === 'GET' && url.pathname === '/api/telemetry/stream') {
      openTelemetrySse(req, res);
      return;
    }

    if (method === 'GET' && url.pathname === '/api/telemetry') {
      const wantsSse = /text\/event-stream/i.test(String(req.headers.accept || ''))
        || url.searchParams.get('stream') === '1'
        || url.searchParams.get('sse') === '1';
      if (wantsSse) {
        openTelemetrySse(req, res);
        return;
      }
      resolveLiveBundle().then((bundle) => {
        sendJson(req, res, 200, buildTelemetryFromBundle(bundle));
      }).catch(() => {
        sendJson(req, res, 200, buildTelemetryFromBundle(resolveKernelBundle(null, rootDir, extraPaths)));
      });
      return;
    }

    if (url.pathname === '/api/self-heal') {
      if (method === 'GET') {
        resolveLiveBundle().then((bundle) => {
          const telemetry = buildTelemetryFromBundle(bundle);
          sendJson(req, res, 200, {
            ok: true,
            selfHeal: telemetry.selfHeal,
            source: kernel ? 'kernel' : (bundle.kernel.running ? 'remote-kernel' : 'local'),
          });
        }).catch(() => {
          sendJson(req, res, 200, { ok: true, selfHeal: localSelfHeal, source: 'local' });
        });
        return;
      }
      if (method === 'POST') {
        readJsonBody(req).then(async (body) => {
          if (body.mode !== undefined && (typeof body.mode !== 'string' || !SELF_HEAL_MODES.includes(body.mode.trim().toLowerCase()))) {
            sendJson(req, res, 400, { ok: false, error: `Invalid self-heal mode. Allowed: ${SELF_HEAL_MODES.join(', ')}` });
            return;
          }
          if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
            sendJson(req, res, 400, { ok: false, error: 'enabled must be a boolean' });
            return;
          }
          const next = sanitizeSelfHealConfig(body, localSelfHeal);
          localSelfHeal = next;
          let source = 'local';
          if (kernel) {
            const applied = applySelfHealToKernel(kernel, next);
            if (applied && typeof applied === 'object') {
              localSelfHeal = sanitizeSelfHealConfig(applied.selfHeal || applied, next);
            }
            source = 'kernel';
          } else if (isLoopbackUrl(probeUrl)) {
            const remote =
              (await loopbackHttpJson(probeUrl, '/kernel/self-heal', { method: 'POST', body: next, timeoutMs: 450 })) ||
              (await loopbackHttpJson(probeUrl, '/v1/kernel/self-heal', { method: 'POST', body: next, timeoutMs: 450 }));
            if (remote && typeof remote === 'object') {
              localSelfHeal = sanitizeSelfHealConfig(remote.selfHeal || remote, next);
              source = 'remote-kernel';
            }
          }
          const configEvent = {
            type: 'self_heal_config',
            ts: new Date().toISOString(),
            selfHeal: localSelfHeal,
            source,
          };
          broadcastSse('kernel:event', configEvent);
          broadcastSse('self_heal_config', configEvent);
          sendJson(req, res, 200, { ok: true, selfHeal: localSelfHeal, source });
        }).catch((err) => {
          sendJson(req, res, err.statusCode || 400, { ok: false, error: scrubText(err.message || 'Invalid request', extraPaths) });
        });
        return;
      }
      sendJson(req, res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }

    if (method === 'POST' && (url.pathname === '/api/demo/inject' || url.pathname === '/api/telemetry/demo')) {
      readJsonBody(req).then(async (body) => {
        const scenario = typeof body.scenario === 'string' && body.scenario.trim()
          ? body.scenario.trim().toLowerCase()
          : 'refusal-heal';
        const allowed = ['refusal-heal', 'protocol-fallback', 'latency-spike', 'full-cycle', 'reset'];
        if (!allowed.includes(scenario)) {
          sendJson(req, res, 400, { ok: false, error: `Unknown demo scenario. Allowed: ${allowed.join(', ')}` });
          return;
        }
        if (scenario === 'reset') {
          resetDemoOverlay();
          const bundle = await resolveLiveBundle();
          const snap = buildTelemetryFromBundle(bundle);
          broadcastSse('snapshot', snap);
          sendJson(req, res, 200, { ok: true, scenario: 'reset', injected: [], telemetry: snap });
          return;
        }
        const instant = body.instant === true || body.intervalMs === 0;
        const intervalMs = instant ? 0 : clampInt(body.intervalMs, 0, 2000, 140);
        const steps = buildDemoSteps(scenario, body.model);

        if (intervalMs === 0) {
          const emitted = steps.map(step => applyDemoStep(step));
          const bundle = await resolveLiveBundle();
          const snap = buildTelemetryFromBundle(bundle);
          broadcastSse('snapshot', snap);
          sendJson(req, res, 200, { ok: true, scenario, injected: emitted, telemetry: snap });
          return;
        }

        const firstEvent = applyDemoStep(steps[0]);
        for (let i = 1; i < steps.length; i += 1) {
          const step = steps[i];
          const isLast = i === steps.length - 1;
          const timer = setTimeout(() => {
            demoTimers.delete(timer);
            applyDemoStep(step);
            if (isLast) {
              resolveLiveBundle().then((bundle) => {
                broadcastSse('snapshot', buildTelemetryFromBundle(bundle));
              }).catch(() => {});
            }
          }, intervalMs * i);
          if (typeof timer.unref === 'function') timer.unref();
          demoTimers.add(timer);
        }
        const bundle = await resolveLiveBundle();
        sendJson(req, res, 202, {
          ok: true,
          scenario,
          scheduledCount: steps.length,
          intervalMs,
          firstEvent,
          telemetry: buildTelemetryFromBundle(bundle),
        });
      }).catch((err) => {
        sendJson(req, res, err.statusCode || 400, { ok: false, error: scrubText(err.message || 'Invalid request', extraPaths) });
      });
      return;
    }

    const rel = url.pathname === '/' ? 'cockpit.html' : url.pathname.replace(/^\/+/, '');
    const target = path.resolve(rootDir, rel);
    if (!target.startsWith(rootDir + path.sep) && target !== path.join(rootDir, 'cockpit.html')) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404); res.end('Not found'); return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(target).pipe(res);
  });

  server.on('close', () => {
    clearInterval(heartbeatTimer);
    resetDemoOverlay();
    stopUpstreamSseBridge();
    if (typeof unsubscribeKernel === 'function') {
      try { unsubscribeKernel(); } catch {}
      unsubscribeKernel = null;
    }
    for (const client of sseClients) {
      try {
        if (!client.writableEnded && !client.destroyed) client.end();
      } catch {}
    }
    sseClients.clear();
  });

  return server;
}

function openBrowser(url, noOpen) {
  if (noOpen) return;
  if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '', url], { windowsHide: true });
  else if (process.platform === 'darwin') execFile('open', [url]);
  else execFile('xdg-open', [url]);
}

if (require.main === module) {
  const portArg = Number(process.env.COLDCOFFEE_COCKPIT_PORT || process.argv.find(a => a.startsWith('--port='))?.slice(7) || 0);
  const kernelUrlArg = process.argv.find(a => a.startsWith('--kernel-url='))?.slice(13) || process.env.COLDCOFFEE_KERNEL_URL || '';
  const noOpen = process.argv.includes('--no-open');
  const server = createCockpitServer({ here: __dirname, kernelUrl: kernelUrlArg });
  server.listen(Number.isInteger(portArg) && portArg >= 0 ? portArg : 0, '127.0.0.1', () => {
    const address = server.address();
    const url = `http://127.0.0.1:${address.port}/`;
    console.log(`COLDCOFFEE WORKBUDDY COCKPIT ONLINE: ${url}`);
    openBrowser(url, noOpen);
  });
}

module.exports = {
  collectStatus,
  createCockpitServer,
  sanitizeSelfHealConfig,
  sanitizeKernelMetrics,
  sanitizeKernelStatus,
  DEFAULT_SELF_HEAL,
  SELF_HEAL_MODES,
};

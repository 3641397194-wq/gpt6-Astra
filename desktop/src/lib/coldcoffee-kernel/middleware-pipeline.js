'use strict';

const crypto = require('node:crypto');
const { scrubText } = require('./wire-inspector');

const PLUGIN_FAIL_POLICIES = Object.freeze({
  OPEN: 'open',
  CLOSED: 'closed',
});

const PLUGIN_HOOK_NAMES = Object.freeze([
  'onRequest',
  'onRouteSelect',
  'onResponse',
  'onEvent',
]);

const DEFAULT_PLUGIN_TIMEOUT_MS = 250;
const MIN_PLUGIN_TIMEOUT_MS = 10;
const MAX_PLUGIN_TIMEOUT_MS = 2000;
const VALID_HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const HEADER_CTL_RE = /[\r\n\u0000-\u001f\u007f]+/g;

function sanitizePluginHeaders(headers) {
  const out = {};
  if (!headers || typeof headers !== 'object') return out;
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    const key = String(rawKey || '').trim();
    if (!key || key.length > 128 || !VALID_HEADER_NAME_RE.test(key)) continue;
    if (rawVal === undefined || rawVal === null) continue;
    const val = String(rawVal).replace(HEADER_CTL_RE, ' ').trim().slice(0, 1024);
    out[key] = val;
  }
  return out;
}

function sanitizeHeadersInPlace(target) {
  if (!target || typeof target !== 'object') return {};
  const clean = sanitizePluginHeaders(target);
  for (const k of Object.keys(target)) delete target[k];
  for (const [k, v] of Object.entries(clean)) target[k] = v;
  return target;
}

function round2(val) {
  return Math.round(val * 100) / 100;
}

function clampPluginTimeoutMs(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_PLUGIN_TIMEOUT_MS;
  return Math.max(MIN_PLUGIN_TIMEOUT_MS, Math.min(MAX_PLUGIN_TIMEOUT_MS, Math.floor(n)));
}

function normalizeFailPolicy(raw) {
  const clean = String(raw || PLUGIN_FAIL_POLICIES.OPEN).trim().toLowerCase();
  return clean === PLUGIN_FAIL_POLICIES.CLOSED
    ? PLUGIN_FAIL_POLICIES.CLOSED
    : PLUGIN_FAIL_POLICIES.OPEN;
}

function normalizePluginDefinition(raw, orderIndex = 0) {
  if (!raw || typeof raw !== 'object') {
    throw new TypeError('Plugin definition must be an object');
  }
  const name = scrubText(String(raw.name || '').trim()).slice(0, 64);
  if (!name) {
    throw new Error('Plugin definition requires a non-empty name');
  }
  const version = scrubText(String(raw.version || '1.0.0').trim()).slice(0, 32) || '1.0.0';
  const prioNum = Number(raw.priority);
  const priority = Number.isFinite(prioNum) ? Math.max(-1000, Math.min(10000, Math.round(prioNum))) : 100;
  const enabled = raw.enabled !== false;
  const failPolicy = normalizeFailPolicy(raw.failPolicy);
  const timeoutMs = clampPluginTimeoutMs(raw.timeoutMs);

  const hooks = [];
  const fns = {};
  for (const h of PLUGIN_HOOK_NAMES) {
    if (typeof raw[h] === 'function') {
      hooks.push(h);
      fns[h] = raw[h];
    }
  }

  return {
    name,
    version,
    priority,
    enabled,
    failPolicy,
    timeoutMs,
    hooks,
    fns,
    _order: orderIndex,
    invocations: 0,
    errors: 0,
    totalMs: 0,
  };
}

/**
 * 2 Built-In Reference Plugins enabled by default in ColdCoffee Native Kernel v6.0.0:
 * - trace-tagger (priority 10): stamps X-Request-Id & X-ColdCoffee-Kernel
 * - cost-header-tagger (priority 90): stamps X-ColdCoffee-Est-Usd & X-ColdCoffee-Cache-Status
 */
function createBuiltinPlugins({ getKernelVersion = () => '6.0.0', getBudgetState = null } = {}) {
  const traceTagger = {
    name: 'trace-tagger',
    version: '6.0.0',
    priority: 10,
    enabled: true,
    failPolicy: PLUGIN_FAIL_POLICIES.OPEN,
    timeoutMs: 100,
    onRequest(ctx) {
      const incomingId = ctx.headers?.['x-request-id'];
      const reqId = (typeof incomingId === 'string' && incomingId.trim())
        ? scrubText(incomingId.trim()).replace(HEADER_CTL_RE, '').slice(0, 64)
        : (ctx.traceId || ctx.sessionId || `req-${crypto.randomBytes(6).toString('hex')}`);
      ctx.state.requestId = reqId;
      ctx.responseHeaders['X-Request-Id'] = reqId;
      ctx.responseHeaders['X-ColdCoffee-Kernel'] = String(getKernelVersion() || '6.0.0');
    },
    onResponse(ctx, resInfo) {
      const reqId = ctx.state.requestId || ctx.traceId || ctx.sessionId || '';
      if (reqId) resInfo.headers['X-Request-Id'] = reqId;
      resInfo.headers['X-ColdCoffee-Kernel'] = String(getKernelVersion() || '6.0.0');
    },
  };

  const costHeaderTagger = {
    name: 'cost-header-tagger',
    version: '6.0.0',
    priority: 90,
    enabled: true,
    failPolicy: PLUGIN_FAIL_POLICIES.OPEN,
    timeoutMs: 100,
    onResponse(ctx, resInfo) {
      let estUsd = 0;
      if (typeof getBudgetState === 'function') {
        try {
          const st = getBudgetState();
          estUsd = Number(st?.estimatedUsd) || 0;
        } catch {
          estUsd = 0;
        }
      }
      resInfo.headers['X-ColdCoffee-Est-Usd'] = estUsd.toFixed(6);
      resInfo.headers['X-ColdCoffee-Cache-Status'] = String(resInfo.cacheStatus || 'MISS');
    },
  };

  return [traceTagger, costHeaderTagger];
}

function projectPlugin(p) {
  return {
    name: p.name,
    version: p.version,
    priority: p.priority,
    enabled: Boolean(p.enabled),
    failPolicy: p.failPolicy,
    timeoutMs: p.timeoutMs,
    hooks: [...p.hooks],
    invocations: p.invocations,
    errors: p.errors,
    avgMs: p.invocations > 0 ? round2(p.totalMs / p.invocations) : 0,
  };
}

class MiddlewarePipeline {
  constructor(options = {}) {
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this._onPluginError = typeof options.onPluginError === 'function' ? options.onPluginError : null;
    this._onShortCircuit = typeof options.onShortCircuit === 'function' ? options.onShortCircuit : null;
    this._onToggled = typeof options.onToggled === 'function' ? options.onToggled : null;

    this._plugins = [];
    this._orderSeq = 0;
    this._hookInvocations = 0;
    this._hookErrors = 0;
    this._shortCircuits = 0;
    this._dispatchingEvent = false;
  }

  _sort() {
    this._plugins.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a._order - b._order;
    });
  }

  use(pluginDef) {
    const normalized = normalizePluginDefinition(pluginDef, this._orderSeq++);
    const existingIdx = this._plugins.findIndex((p) => p.name === normalized.name);
    if (existingIdx !== -1) {
      normalized._order = this._plugins[existingIdx]._order;
      this._plugins[existingIdx] = normalized;
    } else {
      this._plugins.push(normalized);
    }
    this._sort();
    return projectPlugin(normalized);
  }

  remove(name) {
    const clean = String(name || '').trim();
    const idx = this._plugins.findIndex((p) => p.name === clean);
    if (idx === -1) return false;
    this._plugins.splice(idx, 1);
    return true;
  }

  setPlugin(patch = {}) {
    if (!patch || typeof patch !== 'object') {
      return { ok: false, invalid: true, error: 'Plugin patch must be an object', plugins: this.getState() };
    }
    const name = String(patch.name || '').trim();
    if (!name) {
      return { ok: false, invalid: true, error: 'Plugin name is required', plugins: this.getState() };
    }
    const target = this._plugins.find((p) => p.name === name);
    if (!target) {
      return { ok: false, notFound: true, error: `Unknown plugin "${scrubText(name).slice(0, 64)}"`, plugins: this.getState() };
    }
    if (patch.enabled !== undefined) {
      target.enabled = Boolean(patch.enabled);
    }
    if (patch.failPolicy !== undefined) {
      target.failPolicy = normalizeFailPolicy(patch.failPolicy);
    }
    if (patch.timeoutMs !== undefined) {
      target.timeoutMs = clampPluginTimeoutMs(patch.timeoutMs);
    }
    if (patch.priority !== undefined && Number.isFinite(Number(patch.priority))) {
      target.priority = Math.max(-1000, Math.min(10000, Math.round(Number(patch.priority))));
      this._sort();
    }
    const projected = projectPlugin(target);
    if (this._onToggled) {
      try {
        this._onToggled({
          name: projected.name,
          enabled: projected.enabled,
          failPolicy: projected.failPolicy,
          timeoutMs: projected.timeoutMs,
          priority: projected.priority,
        });
      } catch {
        // ignore listener errors
      }
    }
    return {
      ok: true,
      plugin: projected,
      plugins: this.getState(),
    };
  }

  getState() {
    let active = 0;
    const list = this._plugins.map((p) => {
      if (p.enabled) active += 1;
      return projectPlugin(p);
    });
    return {
      total: this._plugins.length,
      active,
      hookInvocations: this._hookInvocations,
      hookErrors: this._hookErrors,
      shortCircuits: this._shortCircuits,
      list,
    };
  }

  async _invokeHook(plugin, hookName, args, meta = {}) {
    const fn = plugin.fns[hookName];
    if (typeof fn !== 'function') {
      return { ok: true, value: undefined };
    }
    const t0 = this.now();
    plugin.invocations += 1;
    this._hookInvocations += 1;

    let timer = null;
    try {
      const ret = fn(...args);
      let resolved = ret;
      if (ret && typeof ret.then === 'function') {
        resolved = await new Promise((resolve, reject) => {
          let settled = false;
          timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            const err = new Error(`Plugin "${plugin.name}" hook "${hookName}" timed out after ${plugin.timeoutMs}ms`);
            err.code = 'EPLUGINTIMEOUT';
            reject(err);
          }, plugin.timeoutMs);
          if (typeof timer.unref === 'function') timer.unref();

          ret.then(
            (val) => {
              if (settled) return;
              settled = true;
              resolve(val);
            },
            (err) => {
              if (settled) return;
              settled = true;
              reject(err);
            }
          );
        });
      }
      plugin.totalMs += Math.max(0, this.now() - t0);
      return { ok: true, value: resolved };
    } catch (err) {
      const elapsedMs = Math.max(0, this.now() - t0);
      plugin.totalMs += elapsedMs;
      plugin.errors += 1;
      this._hookErrors += 1;
      const reason = scrubText(err?.message || 'plugin-hook-error').slice(0, 180);
      if (this._onPluginError) {
        try {
          this._onPluginError({
            plugin: plugin.name,
            hook: hookName,
            failPolicy: plugin.failPolicy,
            error: reason,
            latencyMs: round2(elapsedMs),
            sessionId: meta.sessionId || '',
            routeId: meta.routeId || '',
            model: meta.model || '',
          });
        } catch {
          // ignore
        }
      }
      return {
        ok: false,
        failedClosed: plugin.failPolicy === PLUGIN_FAIL_POLICIES.CLOSED,
        plugin: plugin.name,
        hook: hookName,
        error: reason,
      };
    } finally {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }
  }

  async runOnRequest(ctx) {
    let shortCircuitPayload = null;
    ctx.shortCircuit = ({ status = 200, body = {}, headers = {} } = {}) => {
      const code = Number.isInteger(Number(status)) && Number(status) >= 100 && Number(status) <= 599
        ? Number(status)
        : 200;
      shortCircuitPayload = {
        status: code,
        body,
        headers: sanitizePluginHeaders(headers),
      };
    };

    for (const plugin of this._plugins) {
      if (!plugin.enabled || !plugin.fns.onRequest) continue;
      const res = await this._invokeHook(plugin, 'onRequest', [ctx], {
        sessionId: ctx.sessionId,
        routeId: ctx.routeId,
        model: ctx.model,
      });
      if (!res.ok && res.failedClosed) {
        return {
          outcome: 'failed_closed',
          plugin: res.plugin,
          hook: res.hook,
          error: res.error,
        };
      }
      if (shortCircuitPayload) {
        sanitizeHeadersInPlace(ctx.responseHeaders);
        this._shortCircuits += 1;
        if (this._onShortCircuit) {
          try {
            this._onShortCircuit({
              plugin: plugin.name,
              status: shortCircuitPayload.status,
              sessionId: ctx.sessionId || '',
              routeId: ctx.routeId || '',
              model: ctx.model || '',
            });
          } catch {
            // ignore
          }
        }
        return {
          outcome: 'short_circuit',
          plugin: plugin.name,
          response: shortCircuitPayload,
        };
      }
    }

    sanitizeHeadersInPlace(ctx.responseHeaders);
    return { outcome: 'continue', ctx };
  }

  async runOnRouteSelect(ctx, candidates) {
    let list = Array.isArray(candidates) ? [...candidates] : [];
    const allowedSet = new Set(list);

    for (const plugin of this._plugins) {
      if (!plugin.enabled || !plugin.fns.onRouteSelect) continue;
      const res = await this._invokeHook(plugin, 'onRouteSelect', [ctx, [...list]], {
        sessionId: ctx.sessionId,
        routeId: ctx.routeId,
        model: ctx.model,
      });
      if (!res.ok && res.failedClosed) {
        return {
          outcome: 'failed_closed',
          plugin: res.plugin,
          hook: res.hook,
          error: res.error,
        };
      }
      if (res.ok && Array.isArray(res.value) && res.value.length > 0) {
        const filtered = res.value.filter((item) => item && typeof item === 'object' && allowedSet.has(item));
        if (filtered.length > 0) {
          list = filtered;
        }
      }
    }

    return { outcome: 'continue', candidates: list };
  }

  async runOnResponse(ctx, resInfo) {
    const info = resInfo && typeof resInfo === 'object' ? resInfo : { statusCode: 200, headers: {} };
    if (!info.headers || typeof info.headers !== 'object') info.headers = {};

    for (const plugin of this._plugins) {
      if (!plugin.enabled || !plugin.fns.onResponse) continue;
      const res = await this._invokeHook(plugin, 'onResponse', [ctx, info], {
        sessionId: ctx.sessionId,
        routeId: info.routeId || ctx.routeId,
        model: ctx.model,
      });
      if (!res.ok && res.failedClosed) {
        return {
          outcome: 'failed_closed',
          plugin: res.plugin,
          hook: res.hook,
          error: res.error,
        };
      }
    }

    sanitizeHeadersInPlace(info.headers);
    return { outcome: 'continue', headers: info.headers };
  }

  dispatchOnEvent(ev) {
    if (this._dispatchingEvent) return;
    const listeners = this._plugins.filter((p) => p.enabled && typeof p.fns.onEvent === 'function');
    if (listeners.length === 0) return;

    this._dispatchingEvent = true;
    try {
      for (const plugin of listeners) {
        const t0 = this.now();
        plugin.invocations += 1;
        this._hookInvocations += 1;
        try {
          const ret = plugin.fns.onEvent(ev);
          if (ret && typeof ret.then === 'function') {
            let settled = false;
            const timer = setTimeout(() => {
              if (settled) return;
              settled = true;
              plugin.errors += 1;
              this._hookErrors += 1;
            }, plugin.timeoutMs);
            if (typeof timer.unref === 'function') timer.unref();
            ret.then(
              () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                plugin.totalMs += Math.max(0, this.now() - t0);
              },
              () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                plugin.errors += 1;
                this._hookErrors += 1;
                plugin.totalMs += Math.max(0, this.now() - t0);
              }
            );
          } else {
            plugin.totalMs += Math.max(0, this.now() - t0);
          }
        } catch {
          plugin.errors += 1;
          this._hookErrors += 1;
          plugin.totalMs += Math.max(0, this.now() - t0);
        }
      }
    } finally {
      this._dispatchingEvent = false;
    }
  }
}

module.exports = {
  PLUGIN_FAIL_POLICIES,
  PLUGIN_HOOK_NAMES,
  DEFAULT_PLUGIN_TIMEOUT_MS,
  MIN_PLUGIN_TIMEOUT_MS,
  MAX_PLUGIN_TIMEOUT_MS,
  normalizePluginDefinition,
  sanitizePluginHeaders,
  createBuiltinPlugins,
  MiddlewarePipeline,
};

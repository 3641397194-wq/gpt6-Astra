'use strict';

const http = require('node:http');
const https = require('node:https');
const { URL } = require('node:url');
const {
  isRetryableStatus,
  isRetryableNetworkError,
} = require('./circuit-breaker');
const {
  scrubText,
  scrubValue,
  redactUrl,
  inspectRequest,
  createStreamTap,
  inspectJsonResponse,
} = require('./wire-inspector');

const KERNEL_NAME = 'ColdCoffee Native Kernel';
const KERNEL_VERSION = '5.0.0';

const SUPPORTED_PROXY_PATHS = new Set([
  '/v1/responses',
  '/v1/chat/completions',
  '/v1/messages',
]);

const DEFAULT_CATALOG_MODELS = Object.freeze([
  'gpt-6.3-astra',
  'gpt-6.2-sol',
  'claude-fable-5.2',
  'gemini-4',
  'glm-5.4',
]);

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
]);

function isLoopbackHost(host) {
  const clean = String(host || '').trim().toLowerCase();
  return clean === '127.0.0.1' || clean === 'localhost' || clean === '::1';
}

function isLoopbackOrigin(origin) {
  if (typeof origin !== 'string' || !origin) return false;
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

function normalizeRoute(raw, index = 0) {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Invalid route at index ${index}: expected object`);
  }
  const baseUrlRaw = String(raw.baseUrl || raw.url || '').trim();
  if (!baseUrlRaw) {
    throw new Error(`Invalid route at index ${index}: missing baseUrl`);
  }
  let parsed;
  try {
    parsed = new URL(baseUrlRaw);
  } catch {
    throw new Error(`Invalid route baseUrl at index ${index}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported route protocol "${parsed.protocol}" at index ${index}`);
  }
  const id = String(raw.id || `route-${index + 1}`).trim();
  const name = String(raw.name || id).trim();
  const models = Array.isArray(raw.models) && raw.models.length > 0
    ? raw.models.map((m) => String(m || '').trim()).filter(Boolean)
    : ['*'];

  return {
    id,
    name,
    baseUrl: baseUrlRaw.replace(/\/+$/, ''),
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : '',
    authHeader: typeof raw.authHeader === 'string' ? raw.authHeader.toLowerCase().trim() : '',
    authPrefix: typeof raw.authPrefix === 'string' ? raw.authPrefix : null,
    protocol: String(raw.protocol || 'auto').trim().toLowerCase(),
    models,
    priority: Number.isFinite(Number(raw.priority)) ? Number(raw.priority) : (index + 1) * 10,
    timeoutMs: Math.max(500, Number(raw.timeoutMs) || 60000),
    headers: raw.headers && typeof raw.headers === 'object' ? { ...raw.headers } : {},
    enabled: raw.enabled !== false,
  };
}

function buildUpstreamUrl(baseUrl, reqUrl) {
  const base = new URL(baseUrl);
  const incoming = new URL(reqUrl || '/', 'http://127.0.0.1');
  const basePath = base.pathname.replace(/\/+$/, '');
  let targetPath = incoming.pathname;
  if (basePath.endsWith('/v1') && targetPath.startsWith('/v1/')) {
    targetPath = targetPath.slice(3);
  }
  base.pathname = `${basePath}${targetPath}` || '/';
  base.search = incoming.search;
  return base;
}

function readRequestBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error(`Request payload exceeds limit (${maxBytes} bytes)`);
        err.statusCode = 413;
        fail(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', fail);
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, total));
    });
  });
}

function readBoundedResponse(stream, maxBytes = 65536) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks, total));
    };

    stream.on('data', (chunk) => {
      if (done) return;
      const remaining = maxBytes - total;
      if (remaining > 0) {
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
        chunks.push(slice);
        total += slice.length;
      }
      if (total >= maxBytes) {
        stream.destroy();
        finish();
      }
    });
    stream.on('end', finish);
    stream.on('error', finish);
    stream.on('close', finish);
  });
}

class ProtocolRouter {
  constructor({
    circuitBreaker,
    scheduler,
    relayLink = null,
    routes = [],
    host = '127.0.0.1',
    port = 0,
    allowRemoteBind = false,
    heartbeatMs = 15000,
    maxBodyBytes = 16 * 1024 * 1024,
    now = () => Date.now(),
  }) {
    if (!circuitBreaker) throw new Error('ProtocolRouter requires a circuitBreaker instance');
    if (!scheduler) throw new Error('ProtocolRouter requires a scheduler instance');

    this.circuitBreaker = circuitBreaker;
    this.scheduler = scheduler;
    this.relayLink = relayLink;
    this.host = host;
    this.port = Number(port) || 0;
    this.allowRemoteBind = Boolean(allowRemoteBind);
    this.heartbeatMs = Math.max(1000, Number(heartbeatMs) || 15000);
    this.maxBodyBytes = Math.max(4096, Number(maxBodyBytes) || 16 * 1024 * 1024);
    this.now = now;

    this._routes = [];
    this._server = null;
    this._running = false;
    this._startedAtMs = null;
    this._startedAtIso = null;
    this._boundHost = this.host;
    this._boundPort = 0;

    this._sockets = new Set();
    this._telemetryClients = new Set();
    this._inFlightUpstream = new Set();
    this._heartbeatTimer = null;
    this._httpAgent = null;
    this._httpsAgent = null;

    this._onSchedulerEvent = (event) => {
      this._broadcastTelemetry('kernel:event', event);
    };
    this.scheduler.on('event', this._onSchedulerEvent);

    if (typeof this.circuitBreaker.setTransitionListener === 'function') {
      this.circuitBreaker.setTransitionListener((transition) => {
        this.scheduler.emitKernelEvent('circuit:change', {
          routeId: transition.routeId,
          from: transition.from,
          to: transition.to,
          reason: transition.reason,
          openUntil: transition.openUntil,
          circuit: transition.circuit,
        });
      });
    }

    if (Array.isArray(routes) && routes.length > 0) {
      this.setRoutes(routes, { silent: true });
    }
  }

  get running() {
    return this._running;
  }

  get url() {
    if (!this._running || !this._boundPort) return '';
    return `http://${this._boundHost}:${this._boundPort}`;
  }

  getKernelMeta() {
    return {
      name: KERNEL_NAME,
      version: KERNEL_VERSION,
      running: this._running,
      host: this._boundHost,
      port: this._boundPort,
      url: this.url,
      uptimeMs: this._running && this._startedAtMs !== null ? Math.max(0, this.now() - this._startedAtMs) : 0,
      startedAt: this._startedAtIso,
    };
  }

  setRoutes(routes = [], { silent = false } = {}) {
    if (!Array.isArray(routes)) {
      throw new Error('routes must be an array');
    }
    const normalized = routes.map((r, idx) => normalizeRoute(r, idx));
    const ids = new Set();
    for (const r of normalized) {
      if (ids.has(r.id)) {
        throw new Error(`Duplicate route id "${r.id}"`);
      }
      ids.add(r.id);
    }
    this._routes = normalized;
    const pub = this.getPublicRoutes();
    if (!silent) {
      this.scheduler.emitKernelEvent('kernel:routes', {
        routeCount: pub.length,
        routes: pub,
      });
    }
    return pub;
  }

  getPublicRoutes() {
    return this._routes.map((route) => {
      const circuit = this.circuitBreaker.getState(route.id);
      return {
        id: route.id,
        name: route.name,
        baseUrl: redactUrl(route.baseUrl),
        protocol: route.protocol,
        models: [...route.models],
        priority: route.priority,
        timeoutMs: route.timeoutMs,
        enabled: route.enabled,
        hasApiKey: Boolean(route.apiKey),
        circuit,
      };
    });
  }

  getStatus() {
    const meta = this.getKernelMeta();
    const circuits = this.circuitBreaker.snapshot(this._routes);
    const snap = this.scheduler.snapshot({ kernelMeta: meta, circuitSnapshot: circuits });
    return scrubValue({
      ok: true,
      kernel: meta,
      routes: this.getPublicRoutes(),
      circuits,
      metrics: snap.metrics,
      activeSessions: snap.metrics.activeSessions,
      omni: snap.omni,
      relayLink: this.relayLink ? this.relayLink.relayStatus() : null,
      ts: snap.ts,
    });
  }

  getSnapshot() {
    const meta = this.getKernelMeta();
    const circuits = this.circuitBreaker.snapshot(this._routes);
    const snap = this.scheduler.snapshot({ kernelMeta: meta, circuitSnapshot: circuits });
    if (this.relayLink) {
      snap.relayLink = this.relayLink.relayStatus();
    }
    return snap;
  }

  async start({ host, port } = {}) {
    if (this._running) {
      return { ok: true, ...this.getKernelMeta() };
    }
    const targetHost = host !== undefined ? String(host) : this.host;
    const targetPort = port !== undefined ? Number(port) : this.port;

    if (!this.allowRemoteBind && !isLoopbackHost(targetHost)) {
      throw new Error(`Refusing non-loopback bind host "${targetHost}" without allowRemoteBind=true`);
    }
    if (!Number.isInteger(targetPort) || targetPort < 0 || targetPort > 65535) {
      throw new Error(`Invalid port "${targetPort}"`);
    }

    this._httpAgent = new http.Agent({ keepAlive: true, maxSockets: 64 });
    this._httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 64 });

    const server = http.createServer((req, res) => {
      this._handleRequest(req, res).catch((err) => {
        if (!res.headersSent) {
          this._sendJson(res, 500, {
            error: {
              type: 'kernel_internal_error',
              message: scrubText(err?.message || 'Internal kernel error'),
            },
          });
        } else if (!res.writableEnded) {
          res.end();
        }
      });
    });

    server.on('connection', (socket) => {
      this._sockets.add(socket);
      socket.on('close', () => {
        this._sockets.delete(socket);
      });
    });

    await new Promise((resolve, reject) => {
      const onError = (err) => {
        server.removeListener('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(targetPort, targetHost);
    });

    const address = server.address();
    this._server = server;
    this._running = true;
    this._boundHost = typeof address === 'object' && address ? address.address : targetHost;
    this._boundPort = typeof address === 'object' && address ? address.port : targetPort;
    this._startedAtMs = this.now();
    this._startedAtIso = new Date(this._startedAtMs).toISOString();

    this._heartbeatTimer = setInterval(() => {
      for (const client of this._telemetryClients) {
        if (client.writableEnded || client.destroyed) {
          this._telemetryClients.delete(client);
          continue;
        }
        try {
          client.write(': ping\n\n');
        } catch {
          this._telemetryClients.delete(client);
        }
      }
    }, this.heartbeatMs);
    if (typeof this._heartbeatTimer.unref === 'function') {
      this._heartbeatTimer.unref();
    }

    const meta = this.getKernelMeta();
    this.scheduler.emitKernelEvent('kernel:started', { kernel: meta });
    return { ok: true, ...meta };
  }

  async stop() {
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    }

    for (const client of this._telemetryClients) {
      try {
        if (!client.writableEnded && !client.destroyed) client.end();
      } catch {
        // ignore close errors
      }
    }
    this._telemetryClients.clear();

    for (const upstreamReq of this._inFlightUpstream) {
      try {
        upstreamReq.destroy();
      } catch {
        // ignore
      }
    }
    this._inFlightUpstream.clear();

    if (this._httpAgent) {
      this._httpAgent.destroy();
      this._httpAgent = null;
    }
    if (this._httpsAgent) {
      this._httpsAgent.destroy();
      this._httpsAgent = null;
    }

    const server = this._server;
    this._server = null;
    this._running = false;
    this._boundPort = 0;

    if (server) {
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        server.close(finish);
        if (typeof server.closeIdleConnections === 'function') {
          server.closeIdleConnections();
        }
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
        for (const socket of this._sockets) {
          try {
            socket.destroy();
          } catch {
            // ignore
          }
        }
        this._sockets.clear();
      });
    }

    this.scheduler.emitKernelEvent('kernel:stopped', { running: false });
    return { ok: true, running: false };
  }

  dispose() {
    this.scheduler.removeListener('event', this._onSchedulerEvent);
    if (typeof this.circuitBreaker.setTransitionListener === 'function') {
      this.circuitBreaker.setTransitionListener(null);
    }
  }

  _applyLoopbackCors(req, headers) {
    const origin = req.headers?.origin;
    if (isLoopbackOrigin(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Vary'] = 'Origin';
      headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-API-Key, Anthropic-Version, X-ColdCoffee-Client';
    }
  }

  _sendJson(res, statusCode, payload, req = null) {
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-ColdCoffee-Kernel': KERNEL_VERSION,
    };
    if (req) this._applyLoopbackCors(req, headers);
    const body = JSON.stringify(scrubValue(payload));
    headers['Content-Length'] = Buffer.byteLength(body);
    res.writeHead(statusCode, headers);
    res.end(body);
  }

  _broadcastTelemetry(eventName, payload) {
    if (this._telemetryClients.size === 0) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(scrubValue(payload))}\n\n`;
    for (const client of this._telemetryClients) {
      if (client.writableEnded || client.destroyed) {
        this._telemetryClients.delete(client);
        continue;
      }
      try {
        client.write(frame);
      } catch {
        this._telemetryClients.delete(client);
      }
    }
  }

  _handleModels(req, res) {
    const map = new Map();
    const created = Math.floor((this._startedAtMs || this.now()) / 1000);
    for (const route of this._routes) {
      if (!route.enabled) continue;
      for (const model of route.models) {
        if (!model || model === '*' || model.includes('*')) continue;
        const prev = map.get(model);
        if (prev) {
          if (!prev.routes.includes(route.id)) prev.routes.push(route.id);
        } else {
          map.set(model, {
            id: model,
            object: 'model',
            created,
            owned_by: 'coldcoffee-kernel',
            routes: [route.id],
          });
        }
      }
    }
    if (map.size === 0) {
      const enabledIds = this._routes.filter((r) => r.enabled).map((r) => r.id);
      for (const model of DEFAULT_CATALOG_MODELS) {
        map.set(model, {
          id: model,
          object: 'model',
          created,
          owned_by: 'coldcoffee-kernel',
          routes: [...enabledIds],
        });
      }
    }
    this._sendJson(res, 200, { object: 'list', data: [...map.values()] }, req);
  }

  _handleTelemetryStream(req, res) {
    const headers = {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'X-ColdCoffee-Kernel': KERNEL_VERSION,
    };
    this._applyLoopbackCors(req, headers);
    res.writeHead(200, headers);
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    this._telemetryClients.add(res);
    const initial = this.getSnapshot();
    res.write(`event: snapshot\ndata: ${JSON.stringify(scrubValue(initial))}\n\n`);

    const cleanup = () => {
      this._telemetryClients.delete(res);
    };
    res.once('close', cleanup);
    res.once('error', cleanup);
  }

  async _handleRequest(req, res) {
    const method = String(req.method || 'GET').toUpperCase();
    const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

    if (method === 'OPTIONS') {
      const headers = { 'X-ColdCoffee-Kernel': KERNEL_VERSION };
      this._applyLoopbackCors(req, headers);
      res.writeHead(204, headers);
      res.end();
      return;
    }

    if (method === 'GET' && pathname === '/healthz') {
      const circuits = this.circuitBreaker.snapshot(this._routes);
      const meta = this.getKernelMeta();
      this._sendJson(res, 200, {
        ok: true,
        name: meta.name,
        version: meta.version,
        running: meta.running,
        uptimeMs: meta.uptimeMs,
        activeSessions: this.scheduler.getActiveCount(),
        healthyRoutes: circuits.summary.closed + circuits.summary.halfOpen,
        totalRoutes: circuits.summary.total,
      }, req);
      return;
    }

    if (method === 'GET' && pathname === '/kernel/status') {
      this._sendJson(res, 200, this.getStatus(), req);
      return;
    }

    if (method === 'GET' && pathname === '/kernel/relay/status') {
      if (!this.relayLink) {
        this._sendJson(res, 404, { error: { type: 'relay_unavailable', message: 'Relay linkage is not attached' } }, req);
        return;
      }
      this._sendJson(res, 200, this.relayLink.relayStatus(), req);
      return;
    }

    if (method === 'POST' && pathname === '/kernel/relay/switch') {
      if (!this.relayLink) {
        this._sendJson(res, 404, { error: { type: 'relay_unavailable', message: 'Relay linkage is not attached' } }, req);
        return;
      }
      try {
        const raw = await readRequestBody(req, 65536);
        const body = raw.length > 0 ? JSON.parse(raw.toString('utf8')) : {};
        const switched = this.relayLink.switchRelayModel(body.modelId || body.model || '', {
          lineId: body.lineId || '',
        });
        this._sendJson(res, 200, switched, req);
      } catch (err) {
        this._sendJson(res, 400, {
          error: { type: 'invalid_switch_request', message: scrubText(err?.message || 'Invalid switch payload') },
        }, req);
      }
      return;
    }

    if (method === 'GET' && pathname === '/kernel/telemetry') {
      this._handleTelemetryStream(req, res);
      return;
    }

    if (method === 'GET' && pathname === '/v1/models') {
      this._handleModels(req, res);
      return;
    }

    if (method === 'POST' && SUPPORTED_PROXY_PATHS.has(pathname)) {
      await this._handleProxyRequest(req, res, pathname);
      return;
    }

    this._sendJson(res, 404, {
      error: {
        type: 'not_found',
        message: `Endpoint not found: ${method} ${pathname}`,
      },
    }, req);
  }

  _buildUpstreamHeaders(reqHeaders, route, protocol, bodyBuffer) {
    const out = {};
    for (const [key, val] of Object.entries(reqHeaders || {})) {
      const lower = key.toLowerCase();
      if (HOP_BY_HOP_HEADERS.has(lower)) continue;
      if (lower === 'accept-encoding') continue;
      // If the route carries its own API key, strip incoming client auth headers
      if (route.apiKey && (lower === 'authorization' || lower === 'x-api-key' || lower === 'api-key')) {
        continue;
      }
      if (val !== undefined) out[lower] = val;
    }

    out['accept-encoding'] = 'identity';
    out['content-type'] = out['content-type'] || 'application/json';
    out['content-length'] = String(bodyBuffer.length);

    if (protocol === 'anthropic-messages' && !out['anthropic-version']) {
      out['anthropic-version'] = '2023-06-01';
    }

    for (const [k, v] of Object.entries(route.headers || {})) {
      if (v !== undefined && v !== null) {
        out[k.toLowerCase()] = String(v);
      }
    }

    if (route.apiKey) {
      const authHeader = route.authHeader || (protocol === 'anthropic-messages' ? 'x-api-key' : 'authorization');
      const authPrefix = route.authPrefix !== null
        ? route.authPrefix
        : (authHeader === 'authorization' ? 'Bearer ' : '');
      out[authHeader] = `${authPrefix}${route.apiKey}`;
    }

    return out;
  }

  _sendUpstreamOnce({ route, targetUrl, headers, bodyBuffer, onAbortRegister }) {
    return new Promise((resolve, reject) => {
      const transport = targetUrl.protocol === 'https:' ? https : http;
      const agent = targetUrl.protocol === 'https:' ? this._httpsAgent : this._httpAgent;
      let settled = false;

      const upstreamReq = transport.request(
        {
          protocol: targetUrl.protocol,
          hostname: targetUrl.hostname,
          port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
          path: `${targetUrl.pathname}${targetUrl.search}`,
          method: 'POST',
          headers,
          agent,
        },
        (upstreamRes) => {
          if (settled) {
            upstreamRes.resume();
            return;
          }
          settled = true;
          resolve({ upstreamReq, upstreamRes });
        }
      );

      this._inFlightUpstream.add(upstreamReq);
      const untrack = () => {
        this._inFlightUpstream.delete(upstreamReq);
      };
      upstreamReq.once('close', untrack);

      upstreamReq.setTimeout(route.timeoutMs, () => {
        const err = new Error(`Upstream timeout after ${route.timeoutMs}ms`);
        err.code = 'ETIMEDOUT';
        upstreamReq.destroy(err);
      });

      upstreamReq.once('error', (err) => {
        untrack();
        if (settled) return;
        settled = true;
        reject(err);
      });

      if (typeof onAbortRegister === 'function') {
        onAbortRegister(() => {
          if (!upstreamReq.destroyed) {
            upstreamReq.destroy();
          }
        });
      }

      upstreamReq.end(bodyBuffer);
    });
  }

  async _handleProxyRequest(req, res, pathname) {
    let rawBody;
    try {
      rawBody = await readRequestBody(req, this.maxBodyBytes);
    } catch (err) {
      const code = err.statusCode || 400;
      this._sendJson(res, code, {
        error: { type: 'invalid_request', message: scrubText(err.message) },
      }, req);
      return;
    }

    let parsedBody = null;
    if (rawBody.length > 0) {
      try {
        parsedBody = JSON.parse(rawBody.toString('utf8'));
      } catch {
        this._sendJson(res, 400, {
          error: { type: 'invalid_json', message: 'Request body must be valid JSON' },
        }, req);
        return;
      }
    } else {
      parsedBody = {};
    }

    const inspection = inspectRequest({
      method: req.method,
      path: pathname,
      headers: req.headers,
      body: parsedBody,
    });

    const session = this.scheduler.createSession({
      client: inspection.client,
      protocol: inspection.protocol,
      endpoint: inspection.endpoint,
      model: inspection.model,
      reasoningEffort: inspection.reasoningEffort,
      activeSkills: inspection.activeSkills,
      declaredTools: inspection.declaredTools,
      contextEstimate: inspection.contextEstimate,
    });

    const startTimeMs = this.now();
    const candidates = this.circuitBreaker.selectCandidates(this._routes, inspection.model);

    if (candidates.length === 0) {
      const hasEnabled = this._routes.some((r) => r.enabled);
      const errType = hasEnabled ? 'circuit_open' : 'no_routes';
      const errMsg = hasEnabled
        ? 'All matching upstream routes are currently OPEN in circuit breaker'
        : 'No upstream routes configured in ColdCoffee Native Kernel';
      this.scheduler.failSession(session.sessionId, {
        statusCode: 503,
        error: errMsg,
        latencyMs: this.now() - startTimeMs,
      });
      this._sendJson(res, 503, {
        error: { type: errType, message: errMsg },
      }, req);
      return;
    }

    let clientAborted = false;
    let activeAbortFn = null;
    const onClientClose = () => {
      if (!res.writableEnded) {
        clientAborted = true;
        if (typeof activeAbortFn === 'function') {
          activeAbortFn();
        }
      }
    };
    res.once('close', onClientClose);

    try {
      for (let i = 0; i < candidates.length; i += 1) {
        if (clientAborted) {
          this.scheduler.failSession(session.sessionId, {
            statusCode: 499,
            error: 'Client disconnected before upstream response',
            latencyMs: this.now() - startTimeMs,
          });
          return;
        }

        const route = candidates[i];
        const hasMore = i + 1 < candidates.length;
        const attemptStartMs = this.now();

        this.circuitBreaker.beginAttempt(route.id);
        this.scheduler.beginAttempt(session.sessionId, route, { isRetry: i > 0 });

        const targetUrl = buildUpstreamUrl(route.baseUrl, req.url || pathname);
        const upstreamHeaders = this._buildUpstreamHeaders(
          req.headers,
          route,
          inspection.protocol,
          rawBody
        );

        let upstreamPair;
        try {
          upstreamPair = await this._sendUpstreamOnce({
            route,
            targetUrl,
            headers: upstreamHeaders,
            bodyBuffer: rawBody,
            onAbortRegister: (fn) => {
              activeAbortFn = fn;
            },
          });
        } catch (err) {
          const attemptLatency = this.now() - attemptStartMs;
          const reason = scrubText(err?.code ? `${err.code}: ${err.message}` : err?.message || 'network-error');
          if (clientAborted) {
            this.scheduler.failSession(session.sessionId, {
              statusCode: 499,
              error: 'Client aborted request',
              latencyMs: this.now() - startTimeMs,
            });
            return;
          }

          this.circuitBreaker.recordFailure(route.id, {
            reason,
            status: 0,
            latencyMs: attemptLatency,
          });

          const canRetry = hasMore && isRetryableNetworkError(err);
          this.scheduler.recordAttemptFailure(session.sessionId, {
            routeId: route.id,
            status: 0,
            latencyMs: attemptLatency,
            reason,
            willRetry: canRetry,
          });

          if (canRetry) continue;

          this.scheduler.failSession(session.sessionId, {
            statusCode: 502,
            error: reason,
            latencyMs: this.now() - startTimeMs,
          });
          this._sendJson(res, 502, {
            error: {
              type: 'upstream_connection_error',
              message: reason,
              routeId: route.id,
            },
          }, req);
          return;
        }

        const { upstreamReq, upstreamRes } = upstreamPair;
        const statusCode = upstreamRes.statusCode || 502;
        const attemptLatency = this.now() - attemptStartMs;

        // Error response handling with transparent pre-body failover
        if (statusCode >= 400) {
          const errBuf = await readBoundedResponse(upstreamRes, 65536);
          const snippet = errBuf.toString('utf8', 0, Math.min(errBuf.length, 4096));
          const retryable = isRetryableStatus(statusCode, snippet);

          if (retryable) {
            const reason = scrubText(`HTTP ${statusCode}: ${snippet.slice(0, 120)}`);
            this.circuitBreaker.recordFailure(route.id, {
              reason,
              status: statusCode,
              latencyMs: attemptLatency,
            });
            this.scheduler.recordAttemptFailure(session.sessionId, {
              routeId: route.id,
              status: statusCode,
              latencyMs: attemptLatency,
              reason,
              willRetry: hasMore,
            });
            if (hasMore) {
              continue;
            }
          }

          // Final non-retryable error or last candidate exhausted: forward response to client
          const outHeaders = {
            'Content-Type': upstreamRes.headers['content-type'] || 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-ColdCoffee-Kernel': KERNEL_VERSION,
            'X-ColdCoffee-Route': route.id,
            'X-ColdCoffee-Session': session.sessionId,
            'Content-Length': String(errBuf.length),
          };
          this._applyLoopbackCors(req, outHeaders);
          res.writeHead(statusCode, outHeaders);
          res.end(errBuf);

          this.scheduler.failSession(session.sessionId, {
            statusCode,
            error: scrubText(`HTTP ${statusCode}: ${snippet.slice(0, 160)}`),
            latencyMs: this.now() - startTimeMs,
          });
          return;
        }

        // Success (2xx / 3xx): immediately stream or forward to client
        const contentType = String(upstreamRes.headers['content-type'] || '');
        const isEventStream = /text\/event-stream/i.test(contentType);

        const outHeaders = {};
        for (const [k, v] of Object.entries(upstreamRes.headers || {})) {
          const lower = k.toLowerCase();
          if (HOP_BY_HOP_HEADERS.has(lower)) continue;
          if (isEventStream && lower === 'content-length') continue;
          if (v !== undefined) outHeaders[lower] = v;
        }
        outHeaders['x-coldcoffee-kernel'] = KERNEL_VERSION;
        outHeaders['x-coldcoffee-route'] = route.id;
        outHeaders['x-coldcoffee-session'] = session.sessionId;
        if (isEventStream) {
          outHeaders['cache-control'] = 'no-cache, no-transform';
          outHeaders['x-accel-buffering'] = 'no';
        }
        this._applyLoopbackCors(req, outHeaders);
        res.writeHead(statusCode, outHeaders);
        if (isEventStream && typeof res.flushHeaders === 'function') {
          res.flushHeaders();
        }

        if (isEventStream) {
          await this._relayEventStream({
            upstreamReq,
            upstreamRes,
            clientRes: res,
            route,
            session,
            inspection,
            statusCode,
            startTimeMs,
            attemptStartMs,
            onAbortRegister: (fn) => {
              activeAbortFn = fn;
            },
            isClientAborted: () => clientAborted,
          });
        } else {
          await this._relayJsonStream({
            upstreamReq,
            upstreamRes,
            clientRes: res,
            route,
            session,
            inspection,
            statusCode,
            startTimeMs,
            attemptStartMs,
            onAbortRegister: (fn) => {
              activeAbortFn = fn;
            },
            isClientAborted: () => clientAborted,
          });
        }
        return;
      }
    } finally {
      res.removeListener('close', onClientClose);
    }
  }

  _relayEventStream({
    upstreamReq,
    upstreamRes,
    clientRes,
    route,
    session,
    inspection,
    statusCode,
    startTimeMs,
    attemptStartMs,
    onAbortRegister,
    isClientAborted,
  }) {
    return new Promise((resolve) => {
      let settled = false;
      const tap = createStreamTap({
        protocol: inspection.protocol,
        startTimeMs: attemptStartMs,
        initialContext: inspection,
        now: this.now,
        onEvent: (tapEventType, payload) => {
          this.scheduler.updateFromTap(session.sessionId, tapEventType, payload);
        },
      });

      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      onAbortRegister(() => {
        if (!upstreamRes.destroyed) upstreamRes.destroy();
        if (!upstreamReq.destroyed) upstreamReq.destroy();
      });

      upstreamRes.on('data', (chunk) => {
        if (settled) return;
        if (!clientRes.writableEnded && !clientRes.destroyed) {
          const canContinue = clientRes.write(chunk);
          if (!canContinue) {
            upstreamRes.pause();
            clientRes.once('drain', () => {
              if (!upstreamRes.destroyed) upstreamRes.resume();
            });
          }
        }
        tap.push(chunk);
      });

      upstreamRes.once('end', () => {
        const finalMetrics = tap.finalize();
        if (!clientRes.writableEnded && !clientRes.destroyed) {
          clientRes.end();
        }
        const totalLatency = this.now() - startTimeMs;
        const attemptLatency = this.now() - attemptStartMs;
        this.circuitBreaker.recordSuccess(route.id, {
          ttftMs: finalMetrics.ttftMs,
          latencyMs: attemptLatency,
          status: statusCode,
        });
        this.scheduler.completeSession(session.sessionId, {
          statusCode,
          metrics: finalMetrics,
          latencyMs: totalLatency,
          routeId: route.id,
        });
        finish();
      });

      upstreamRes.once('error', (err) => {
        const finalMetrics = tap.finalize();
        if (!clientRes.writableEnded && !clientRes.destroyed) {
          clientRes.end();
        }
        const totalLatency = this.now() - startTimeMs;
        if (!isClientAborted()) {
          const reason = scrubText(err?.message || 'stream-interrupted');
          this.circuitBreaker.recordFailure(route.id, {
            reason,
            status: statusCode,
            latencyMs: this.now() - attemptStartMs,
          });
          this.scheduler.failSession(session.sessionId, {
            statusCode: 502,
            error: reason,
            latencyMs: totalLatency,
            metrics: finalMetrics,
          });
        } else {
          this.scheduler.failSession(session.sessionId, {
            statusCode: 499,
            error: 'Client closed stream',
            latencyMs: totalLatency,
            metrics: finalMetrics,
          });
        }
        finish();
      });

      upstreamRes.once('close', () => {
        if (!settled) {
          const finalMetrics = tap.finalize();
          if (!clientRes.writableEnded && !clientRes.destroyed) {
            clientRes.end();
          }
          this.scheduler.failSession(session.sessionId, {
            statusCode: isClientAborted() ? 499 : 502,
            error: isClientAborted() ? 'Client closed stream' : 'Upstream stream closed prematurely',
            latencyMs: this.now() - startTimeMs,
            metrics: finalMetrics,
          });
          finish();
        }
      });
    });
  }

  _relayJsonStream({
    upstreamReq,
    upstreamRes,
    clientRes,
    route,
    session,
    inspection,
    statusCode,
    startTimeMs,
    attemptStartMs,
    onAbortRegister,
    isClientAborted,
  }) {
    return new Promise((resolve) => {
      let settled = false;
      const chunks = [];
      let capturedBytes = 0;
      let totalBytes = 0;
      const captureLimit = 2 * 1024 * 1024;

      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      onAbortRegister(() => {
        if (!upstreamRes.destroyed) upstreamRes.destroy();
        if (!upstreamReq.destroyed) upstreamReq.destroy();
      });

      upstreamRes.on('data', (chunk) => {
        if (settled) return;
        totalBytes += chunk.length;
        if (capturedBytes < captureLimit) {
          const remain = captureLimit - capturedBytes;
          chunks.push(chunk.length > remain ? chunk.subarray(0, remain) : chunk);
          capturedBytes += Math.min(chunk.length, remain);
        }
        if (!clientRes.writableEnded && !clientRes.destroyed) {
          const ok = clientRes.write(chunk);
          if (!ok) {
            upstreamRes.pause();
            clientRes.once('drain', () => {
              if (!upstreamRes.destroyed) upstreamRes.resume();
            });
          }
        }
      });

      upstreamRes.once('end', () => {
        if (!clientRes.writableEnded && !clientRes.destroyed) {
          clientRes.end();
        }
        let parsed = null;
        if (capturedBytes > 0) {
          try {
            parsed = JSON.parse(Buffer.concat(chunks, capturedBytes).toString('utf8'));
          } catch {
            parsed = null;
          }
        }
        const metrics = inspectJsonResponse({
          protocol: inspection.protocol,
          json: parsed,
          bytes: totalBytes,
          startTimeMs: attemptStartMs,
          initialContext: inspection,
          now: this.now,
        });
        const totalLatency = this.now() - startTimeMs;
        const attemptLatency = this.now() - attemptStartMs;
        this.circuitBreaker.recordSuccess(route.id, {
          ttftMs: metrics.ttftMs ?? attemptLatency,
          latencyMs: attemptLatency,
          status: statusCode,
        });
        this.scheduler.completeSession(session.sessionId, {
          statusCode,
          metrics,
          latencyMs: totalLatency,
          routeId: route.id,
        });
        finish();
      });

      upstreamRes.once('error', (err) => {
        if (!clientRes.writableEnded && !clientRes.destroyed) {
          clientRes.end();
        }
        const reason = scrubText(err?.message || 'upstream-read-error');
        if (!isClientAborted()) {
          this.circuitBreaker.recordFailure(route.id, {
            reason,
            status: statusCode,
            latencyMs: this.now() - attemptStartMs,
          });
        }
        this.scheduler.failSession(session.sessionId, {
          statusCode: isClientAborted() ? 499 : 502,
          error: isClientAborted() ? 'Client closed connection' : reason,
          latencyMs: this.now() - startTimeMs,
        });
        finish();
      });
    });
  }
}

module.exports = {
  KERNEL_NAME,
  KERNEL_VERSION,
  SUPPORTED_PROXY_PATHS,
  isLoopbackHost,
  normalizeRoute,
  buildUpstreamUrl,
  ProtocolRouter,
};

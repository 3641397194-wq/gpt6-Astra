'use strict';

const crypto = require('node:crypto');
const net = require('node:net');
const tls = require('node:tls');
const { URL } = require('node:url');
const { scrubText } = require('./wire-inspector');
const { isStrictLoopbackHost, resolveTraceContext } = require('./otlp-exporter');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const SUPPORTED_REALTIME_PATHS = Object.freeze([
  '/v1/realtime',
  '/v1/live/sessions',
  '/v1/realtime/grok',
]);

const GEMINI_BIDI_PATH_RE = /^\/v1beta\/models\/[^/]+:BidiGenerateContent$/i;
const INSECURE_API_KEY_SUBPROTO_RE = /^openai-insecure-api-key\./i;

function round1(val) {
  return Math.round(val * 10) / 10;
}

function isSupportedRealtimePath(rawPath) {
  const clean = String(rawPath || '').split('?')[0].replace(/\/+$/, '') || '/';
  const lower = clean.toLowerCase();
  if (SUPPORTED_REALTIME_PATHS.includes(lower)) return true;
  return GEMINI_BIDI_PATH_RE.test(clean);
}

function computeWebSocketAccept(secKey) {
  return crypto
    .createHash('sha1')
    .update(`${String(secKey || '').trim()}${WS_GUID}`, 'utf8')
    .digest('base64');
}

function parseHostnameFromHostHeader(rawHost) {
  const clean = String(rawHost || '').trim();
  if (!clean) return '';
  if (clean.startsWith('[')) {
    const end = clean.indexOf(']');
    return end !== -1 ? clean.slice(1, end).toLowerCase() : '';
  }
  return clean.split(':')[0].toLowerCase();
}

function isLoopbackOriginValue(rawOrigin) {
  if (typeof rawOrigin !== 'string' || !rawOrigin.trim()) return false;
  const trimmed = rawOrigin.trim();
  if (trimmed.toLowerCase() === 'null') return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && isStrictLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Hard CSWSH (Cross-Site WebSocket Hijacking) security gate.
 * Rejects missing/non-loopback Host AND any non-loopback or null Origin BEFORE Sec-WebSocket-Accept.
 */
function validateRealtimeUpgradeHeaders(req, { boundHost = '127.0.0.1' } = {}) {
  if (!isStrictLoopbackHost(boundHost)) {
    return { ok: false, reason: 'non_loopback_kernel_bind' };
  }
  const hostHeader = String(req?.headers?.host || '').trim();
  if (!hostHeader) {
    return { ok: false, reason: 'missing_host_header' };
  }
  const hostName = parseHostnameFromHostHeader(hostHeader);
  if (!isStrictLoopbackHost(hostName)) {
    return { ok: false, reason: `non_loopback_host:${scrubText(hostName).slice(0, 48)}` };
  }
  const rawOrigin = req?.headers?.origin;
  if (rawOrigin !== undefined && !isLoopbackOriginValue(String(rawOrigin))) {
    return { ok: false, reason: 'non_loopback_or_null_origin' };
  }
  const upgradeHdr = String(req?.headers?.upgrade || '').trim().toLowerCase();
  if (upgradeHdr !== 'websocket') {
    return { ok: false, reason: 'missing_websocket_upgrade' };
  }
  const wsKey = String(req?.headers?.['sec-websocket-key'] || '').trim();
  if (!wsKey || wsKey.length > 64) {
    return { ok: false, reason: 'missing_websocket_key' };
  }
  return { ok: true, wsKey, hostName };
}

function stripInsecureSubprotocols(rawHeader) {
  if (!rawHeader) {
    return { sanitized: [], strippedInsecureAuth: false };
  }
  const parts = String(rawHeader)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const sanitized = [];
  let strippedInsecureAuth = false;
  for (const item of parts) {
    if (INSECURE_API_KEY_SUBPROTO_RE.test(item)) {
      strippedInsecureAuth = true;
      continue;
    }
    if (/^[A-Za-z0-9._-]{1,64}$/.test(item)) {
      sanitized.push(item);
    }
  }
  return { sanitized, strippedInsecureAuth };
}

/**
 * Passive RFC 6455 frame wire-tap. Never mutates or blocks forwarded bytes.
 * - Opcode 0x2 (binary audio): skips payload bytes with O(1) memory, notifies onBinaryFrame immediately.
 * - Opcode 0x1 (text JSON) + 0x0 (continuation): parses bounded <=64KB JSON frames for telemetry.
 */
function createRfc6455FrameTap({ maxTextBytes = 65536, onJsonFrame = null, onBinaryFrame = null } = {}) {
  let buf = Buffer.alloc(0);
  let textOpcodeActive = false;
  let textFragments = [];
  let textTotalBytes = 0;
  let textOverflow = false;
  let skipRemaining = 0;

  const consumeChunk = (chunk) => {
    if (!chunk || chunk.length === 0) return;
    let working = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);

    if (skipRemaining > 0) {
      if (working.length <= skipRemaining) {
        skipRemaining -= working.length;
        return;
      }
      working = working.subarray(skipRemaining);
      skipRemaining = 0;
    }

    buf = buf.length > 0 ? Buffer.concat([buf, working]) : working;

    while (buf.length >= 2) {
      const b0 = buf[0];
      const b1 = buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buf.length < 4) return;
        payloadLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buf.length < 10) return;
        const hi = buf.readUInt32BE(2);
        const lo = buf.readUInt32BE(6);
        payloadLen = hi * 4294967296 + lo;
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      const headerLen = offset + maskLen;
      if (buf.length < headerLen) return;

      const isTextFrame = opcode === 0x1 || (opcode === 0x0 && textOpcodeActive);
      const isBinaryFrame = opcode === 0x2;

      // For binary audio or oversized frames, notify immediately and skip payload bytes in O(1) memory!
      if (isBinaryFrame || (!isTextFrame && opcode !== 0x8) || payloadLen > maxTextBytes) {
        if (isBinaryFrame && typeof onBinaryFrame === 'function') {
          try { onBinaryFrame(payloadLen); } catch { /* ignore */ }
        }
        if (isTextFrame && payloadLen > maxTextBytes) {
          textOverflow = true;
          if (fin) {
            textOpcodeActive = false;
            textFragments = [];
            textTotalBytes = 0;
            textOverflow = false;
          }
        }
        const availablePayload = buf.length - headerLen;
        if (availablePayload >= payloadLen) {
          buf = buf.subarray(headerLen + payloadLen);
          continue;
        }
        skipRemaining = payloadLen - availablePayload;
        buf = Buffer.alloc(0);
        return;
      }

      if (buf.length < headerLen + payloadLen) return;

      const payloadSlice = buf.subarray(headerLen, headerLen + payloadLen);
      let decoded = payloadSlice;
      if (masked && payloadLen > 0) {
        const maskKey = buf.subarray(offset, offset + 4);
        decoded = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i += 1) {
          decoded[i] = payloadSlice[i] ^ maskKey[i & 3];
        }
      }
      buf = buf.subarray(headerLen + payloadLen);

      if (opcode === 0x1) {
        textOpcodeActive = true;
        textFragments = [];
        textTotalBytes = 0;
        textOverflow = false;
      }

      if (isTextFrame) {
        if (!textOverflow && textTotalBytes + decoded.length <= maxTextBytes) {
          textFragments.push(Buffer.from(decoded));
          textTotalBytes += decoded.length;
        } else {
          textOverflow = true;
        }
        if (fin) {
          const ok = !textOverflow && textTotalBytes > 0;
          const combined = ok ? Buffer.concat(textFragments, textTotalBytes).toString('utf8') : '';
          textOpcodeActive = false;
          textFragments = [];
          textTotalBytes = 0;
          textOverflow = false;
          if (ok && typeof onJsonFrame === 'function') {
            try {
              const parsed = JSON.parse(combined);
              if (parsed && typeof parsed === 'object') {
                onJsonFrame(parsed);
              }
            } catch {
              // ignore non-JSON text frames
            }
          }
        }
      }
    }
  };

  return {
    push: consumeChunk,
    reset() {
      buf = Buffer.alloc(0);
      textOpcodeActive = false;
      textFragments = [];
      textTotalBytes = 0;
      textOverflow = false;
      skipRemaining = 0;
    },
  };
}

function dialUpstreamWebSocket({
  route,
  targetUrl,
  sanitizedSubprotocols = [],
  openaiBeta = '',
  connectTimeoutMs = 5000,
  kernelVersion = '6.1.0',
  onAbortRegister = null,
}) {
  return new Promise((resolve, reject) => {
    const isSecure = targetUrl.protocol === 'https:' || targetUrl.protocol === 'wss:';
    const port = Number(targetUrl.port) || (isSecure ? 443 : 80);
    const upstreamKey = crypto.randomBytes(16).toString('base64');
    const expectedAccept = computeWebSocketAccept(upstreamKey);
    let settled = false;
    let headerBuf = Buffer.alloc(0);

    const sock = isSecure
      ? tls.connect({ host: targetUrl.hostname, port, servername: targetUrl.hostname })
      : net.connect({ host: targetUrl.hostname, port });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      sock.destroy();
      const err = new Error(`Upstream realtime upgrade timeout after ${connectTimeoutMs}ms`);
      err.code = 'ETIMEDOUT';
      reject(err);
    }, connectTimeoutMs);
    if (typeof timer.unref === 'function') timer.unref();

    const clearAll = () => {
      clearTimeout(timer);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearAll();
      if (!sock.destroyed) sock.destroy();
      reject(err);
    };

    if (typeof onAbortRegister === 'function') {
      onAbortRegister(() => {
        const err = new Error('Client disconnected during WebSocket upgrade');
        err.code = 'ECLIENTABORT';
        fail(err);
      });
    }

    sock.once('error', fail);
    sock.once('close', () => {
      if (!settled) {
        fail(new Error('Upstream closed socket before WebSocket handshake completed'));
      }
    });

    const onConnected = () => {
      const reqLines = [
        `GET ${targetUrl.pathname}${targetUrl.search} HTTP/1.1`,
        `Host: ${targetUrl.host}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${upstreamKey}`,
        'Sec-WebSocket-Version: 13',
        `User-Agent: ColdCoffee-Native-Kernel/${kernelVersion}`,
      ];
      if (sanitizedSubprotocols.length > 0) {
        reqLines.push(`Sec-WebSocket-Protocol: ${sanitizedSubprotocols.join(', ')}`);
      }
      if (openaiBeta && /^[A-Za-z0-9._=,-]{1,64}$/.test(openaiBeta)) {
        reqLines.push(`OpenAI-Beta: ${openaiBeta}`);
      }
      if (route.apiKey) {
        const authHeader = route.authHeader || 'authorization';
        const authPrefix = route.authPrefix !== null
          ? route.authPrefix
          : (authHeader === 'authorization' ? 'Bearer ' : '');
        reqLines.push(`${authHeader}: ${authPrefix}${route.apiKey}`);
      }
      for (const [k, v] of Object.entries(route.headers || {})) {
        if (v !== undefined && v !== null) {
          reqLines.push(`${k}: ${String(v).replace(/[\r\n]+/g, ' ')}`);
        }
      }
      reqLines.push('', '');
      sock.write(reqLines.join('\r\n'));
    };

    sock.once(isSecure ? 'secureConnect' : 'connect', onConnected);

    const onHandshakeData = (chunk) => {
      if (settled) return;
      headerBuf = headerBuf.length > 0 ? Buffer.concat([headerBuf, chunk]) : chunk;
      if (headerBuf.length > 32768) {
        fail(new Error('Upstream WebSocket upgrade headers exceeded 32KB'));
        return;
      }
      const sepIdx = headerBuf.indexOf('\r\n\r\n');
      if (sepIdx === -1) return;

      sock.removeListener('data', onHandshakeData);
      const rawHead = headerBuf.subarray(0, sepIdx).toString('latin1');
      const trailing = headerBuf.subarray(sepIdx + 4);
      const lines = rawHead.split('\r\n');
      const statusMatch = /^HTTP\/1\.[01]\s+(\d{3})/i.exec(lines[0] || '');
      const statusCode = statusMatch ? Number(statusMatch[1]) : 0;

      const respHeaders = {};
      for (let i = 1; i < lines.length; i += 1) {
        const colon = lines[i].indexOf(':');
        if (colon === -1) continue;
        const k = lines[i].slice(0, colon).trim().toLowerCase();
        const v = lines[i].slice(colon + 1).trim();
        if (k) respHeaders[k] = v;
      }

      if (statusCode !== 101) {
        settled = true;
        clearAll();
        sock.destroy();
        resolve({ ok: false, statusCode, headers: respHeaders, reason: `Upstream HTTP ${statusCode}` });
        return;
      }

      if (respHeaders['sec-websocket-accept'] !== expectedAccept) {
        fail(new Error('Upstream Sec-WebSocket-Accept mismatch'));
        return;
      }

      settled = true;
      clearAll();
      sock.removeListener('error', fail);
      resolve({
        ok: true,
        statusCode: 101,
        headers: respHeaders,
        socket: sock,
        trailing,
      });
    };

    sock.on('data', onHandshakeData);
  });
}

class RealtimeWebSocketProxy {
  constructor(options = {}) {
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.kernelVersion = options.kernelVersion || '6.1.0';
    this.connectTimeoutMs = Math.max(200, Number(options.connectTimeoutMs) || 5000);
    this._onCswshBlocked = typeof options.onCswshBlocked === 'function' ? options.onCswshBlocked : null;
    this._onConnected = typeof options.onConnected === 'function' ? options.onConnected : null;
    this._onClosed = typeof options.onClosed === 'function' ? options.onClosed : null;

    this._activeSockets = new Set();
    this._pendingDialAborts = new Set();
    this._activeSessions = 0;
    this._totalSessions = 0;
    this._failedUpgrades = 0;
    this._cswshBlocked = 0;
    this._totalTurns = 0;
    this._ttfaSumMs = 0;
    this._ttfaCount = 0;
    this._lastVoiceTtfaMs = null;
    this._resumedSessions = 0;
    this._resumptionHandles = new Map();
    this.maxResumptionHandles = 64;
  }

  _rememberResumptionHandle(sessionKey, handle) {
    const cleanHandle = scrubText(String(handle || '').trim()).slice(0, 128);
    if (!cleanHandle) return;
    this._resumptionHandles.delete(sessionKey);
    this._resumptionHandles.set(sessionKey, {
      handle: cleanHandle,
      updatedAtMs: this.now(),
    });
    while (this._resumptionHandles.size > this.maxResumptionHandles) {
      const oldest = this._resumptionHandles.keys().next().value;
      this._resumptionHandles.delete(oldest);
    }
  }

  getResumptionHandle(sessionKey) {
    return this._resumptionHandles.get(String(sessionKey || ''))?.handle || null;
  }

  getState() {
    return {
      activeSessions: this._activeSessions,
      totalSessions: this._totalSessions,
      failedUpgrades: this._failedUpgrades,
      cswshBlocked: this._cswshBlocked,
      totalTurns: this._totalTurns,
      avgVoiceTtfaMs: this._ttfaCount > 0 ? round1(this._ttfaSumMs / this._ttfaCount) : null,
      lastVoiceTtfaMs: this._lastVoiceTtfaMs,
      resumedSessions: this._resumedSessions,
    };
  }

  stop() {
    for (const abortFn of [...this._pendingDialAborts]) {
      try { abortFn(); } catch { /* ignore */ }
    }
    this._pendingDialAborts.clear();
    for (const sock of [...this._activeSockets]) {
      try { sock.destroy(); } catch { /* ignore */ }
    }
    this._activeSockets.clear();
    this._activeSessions = 0;
  }

  async handleUpgrade({
    req,
    clientSocket,
    head,
    boundHost = '127.0.0.1',
    selectCandidates,
    buildUpstreamUrl,
    circuitBreaker,
    scheduler,
  }) {
    const reqUrl = String(req.url || '/');
    const pathname = reqUrl.split('?')[0].replace(/\/+$/, '') || '/';

    if (!isSupportedRealtimePath(pathname)) {
      clientSocket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 9\r\n\r\nNot Found');
      clientSocket.destroy();
      return;
    }

    // Hard CSWSH security gate BEFORE Sec-WebSocket-Accept
    const check = validateRealtimeUpgradeHeaders(req, { boundHost });
    if (!check.ok) {
      this._cswshBlocked += 1;
      if (this._onCswshBlocked) {
        try {
          this._onCswshBlocked({
            path: scrubText(pathname).slice(0, 96),
            reason: check.reason,
            host: scrubText(String(req.headers?.host || '')).slice(0, 64),
            origin: scrubText(String(req.headers?.origin || '')).slice(0, 96),
          });
        } catch { /* ignore */ }
      }
      clientSocket.write('HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\nContent-Length: 23\r\n\r\nCSWSH origin/host guard');
      clientSocket.destroy();
      return;
    }

    const parsedIncoming = new URL(reqUrl, 'http://127.0.0.1');
    const bidiModelMatch = /^\/v1beta\/models\/([^/:]+):BidiGenerateContent$/i.exec(pathname);
    const model = scrubText(
      parsedIncoming.searchParams.get('model') || (bidiModelMatch ? bidiModelMatch[1] : 'gpt-realtime')
    ).slice(0, 96);
    const { sanitized: safeSubprotos, strippedInsecureAuth } = stripInsecureSubprotocols(req.headers['sec-websocket-protocol']);
    const openaiBeta = String(req.headers['openai-beta'] || '').trim();
    const traceCtx = resolveTraceContext(req.headers);
    const startMs = this.now();

    const candidates = typeof selectCandidates === 'function' ? selectCandidates(model) : [];
    if (!Array.isArray(candidates) || candidates.length === 0) {
      this._failedUpgrades += 1;
      clientSocket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 19\r\n\r\nNo healthy upstreams');
      clientSocket.destroy();
      return;
    }

    const session = scheduler ? scheduler.createSession({
      client: 'Realtime WS',
      protocol: 'websocket-realtime',
      endpoint: pathname,
      model,
      reasoningEffort: 'REALTIME',
      traceId: traceCtx.traceId,
      spanId: traceCtx.spanId,
      parentSpanId: traceCtx.parentSpanId,
    }) : { sessionId: `ws-${Date.now()}` };
    if (scheduler && typeof scheduler.markSessionRealtime === 'function') {
      scheduler.markSessionRealtime(session.sessionId);
    }

    // Guard against client dropping/destroying socket while upstream dial is in-flight.
    // Attach a bounded data listener so Node's upgraded socket actively reads FIN/EOF during dial.
    let clientGone = Boolean(clientSocket.destroyed || !clientSocket.writable);
    let activeDialAbort = null;
    const earlyClientChunks = [];
    let earlyClientBytes = 0;
    const onEarlyClientData = (chunk) => {
      if (earlyClientBytes < 65536) {
        earlyClientChunks.push(chunk);
        earlyClientBytes += chunk.length;
      } else {
        clientSocket.pause();
      }
    };
    const onEarlyClientGone = () => {
      clientGone = true;
      if (typeof activeDialAbort === 'function') {
        const fn = activeDialAbort;
        activeDialAbort = null;
        this._pendingDialAborts.delete(fn);
        try { fn(); } catch { /* ignore */ }
      }
    };
    const detachEarlyClientListeners = () => {
      clientSocket.removeListener('data', onEarlyClientData);
      clientSocket.removeListener('close', onEarlyClientGone);
      clientSocket.removeListener('end', onEarlyClientGone);
      clientSocket.removeListener('error', onEarlyClientGone);
    };
    clientSocket.on('data', onEarlyClientData);
    clientSocket.once('close', onEarlyClientGone);
    clientSocket.once('end', onEarlyClientGone);
    clientSocket.once('error', onEarlyClientGone);

    // Try candidate routes sequentially until an upstream returns valid HTTP 101 (pre-upgrade failover!)
    let chosenRoute = null;
    let upgradeResult = null;
    let lastStatus = 502;
    let lastReason = 'Upstream realtime upgrade failed';

    for (const route of candidates) {
      if (clientGone || clientSocket.destroyed || !clientSocket.writable) {
        clientGone = true;
        break;
      }
      const targetUrl = buildUpstreamUrl(route.baseUrl, reqUrl);
      if (circuitBreaker) circuitBreaker.beginAttempt(route.id);
      let dialAbortRef = null;
      try {
        const dialRes = await dialUpstreamWebSocket({
          route,
          targetUrl,
          sanitizedSubprotocols: safeSubprotos,
          openaiBeta,
          connectTimeoutMs: Math.min(route.timeoutMs || 5000, this.connectTimeoutMs),
          kernelVersion: this.kernelVersion,
          onAbortRegister: (fn) => {
            dialAbortRef = fn;
            activeDialAbort = fn;
            this._pendingDialAborts.add(fn);
            if (clientGone || clientSocket.destroyed || !clientSocket.writable) {
              onEarlyClientGone();
            }
          },
        });
        if (dialAbortRef) {
          this._pendingDialAborts.delete(dialAbortRef);
          if (activeDialAbort === dialAbortRef) activeDialAbort = null;
        }
        if (clientGone || clientSocket.destroyed || !clientSocket.writable) {
          clientGone = true;
          if (dialRes?.socket && !dialRes.socket.destroyed) dialRes.socket.destroy();
          if (circuitBreaker && typeof circuitBreaker.releaseInFlight === 'function') {
            circuitBreaker.releaseInFlight(route.id);
          }
          break;
        }
        if (dialRes.ok) {
          chosenRoute = route;
          upgradeResult = dialRes;
          if (circuitBreaker) {
            circuitBreaker.recordSuccess(route.id, {
              ttftMs: Math.max(0, this.now() - startMs),
              latencyMs: Math.max(0, this.now() - startMs),
              status: 101,
              outcome: 'ok',
            });
          }
          break;
        }
        lastStatus = dialRes.statusCode || 502;
        lastReason = dialRes.reason || `HTTP ${lastStatus}`;
        if (circuitBreaker) {
          circuitBreaker.recordFailure(route.id, {
            reason: lastReason,
            status: lastStatus,
            latencyMs: Math.max(0, this.now() - startMs),
          });
        }
        // Fail over only on retryable upstream upgrade errors (429 / 5xx)
        if (![429, 500, 502, 503, 504].includes(lastStatus)) {
          break;
        }
      } catch (err) {
        if (dialAbortRef) {
          this._pendingDialAborts.delete(dialAbortRef);
          if (activeDialAbort === dialAbortRef) activeDialAbort = null;
        }
        if (err?.code === 'ECLIENTABORT' || clientGone || clientSocket.destroyed || !clientSocket.writable) {
          clientGone = true;
          if (circuitBreaker && typeof circuitBreaker.releaseInFlight === 'function') {
            circuitBreaker.releaseInFlight(route.id);
          }
          break;
        }
        lastStatus = 502;
        lastReason = scrubText(err?.message || 'upgrade-connect-error');
        if (circuitBreaker) {
          circuitBreaker.recordFailure(route.id, {
            reason: lastReason,
            status: 0,
            latencyMs: Math.max(0, this.now() - startMs),
          });
        }
      }
    }

    detachEarlyClientListeners();

    if (clientGone || clientSocket.destroyed || !clientSocket.writable) {
      if (upgradeResult?.socket && !upgradeResult.socket.destroyed) {
        upgradeResult.socket.destroy();
      }
      if (!clientSocket.destroyed) clientSocket.destroy();
      if (scheduler) {
        scheduler.failSession(session.sessionId, {
          statusCode: 499,
          error: 'Client disconnected during WebSocket upgrade',
          latencyMs: this.now() - startMs,
        });
      }
      return;
    }

    if (!upgradeResult || !chosenRoute) {
      this._failedUpgrades += 1;
      if (scheduler) {
        scheduler.failSession(session.sessionId, {
          statusCode: lastStatus,
          error: lastReason,
          latencyMs: this.now() - startMs,
        });
      }
      const msg = scrubText(lastReason).slice(0, 120);
      if (!clientSocket.destroyed && clientSocket.writable) {
        clientSocket.write(`HTTP/1.1 ${lastStatus} Bad Gateway\r\nConnection: close\r\nContent-Length: ${Buffer.byteLength(msg)}\r\n\r\n${msg}`);
      }
      if (!clientSocket.destroyed) clientSocket.destroy();
      return;
    }

    if (scheduler && typeof scheduler.beginAttempt === 'function') {
      scheduler.beginAttempt(session.sessionId, chosenRoute, { isRetry: false });
    }
    const upstreamSocket = upgradeResult.socket;
    const clientAccept = computeWebSocketAccept(check.wsKey);
    const chosenSubproto = upgradeResult.headers['sec-websocket-protocol'];
    const respLines = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${clientAccept}`,
      `X-ColdCoffee-Kernel: ${this.kernelVersion}`,
      `X-ColdCoffee-Route: ${chosenRoute.id}`,
      `X-ColdCoffee-Session: ${session.sessionId}`,
    ];
    if (chosenSubproto && !INSECURE_API_KEY_SUBPROTO_RE.test(chosenSubproto)) {
      respLines.push(`Sec-WebSocket-Protocol: ${chosenSubproto}`);
    }
    respLines.push('', '');
    clientSocket.write(respLines.join('\r\n'));

    this._activeSockets.add(clientSocket);
    this._activeSockets.add(upstreamSocket);
    this._activeSessions += 1;
    this._totalSessions += 1;

    let sessionTurns = 0;
    let turnStartMs = this.now();
    let awaitingFirstAudio = true;
    let sessionTtfaMs = null;
    let binaryBytesForwarded = 0;
    let closed = false;

    const recordAudioArrival = () => {
      if (!awaitingFirstAudio) return;
      awaitingFirstAudio = false;
      const ttfa = Math.max(0, round1(this.now() - turnStartMs));
      sessionTtfaMs = sessionTtfaMs === null ? ttfa : sessionTtfaMs;
      this._ttfaSumMs += ttfa;
      this._ttfaCount += 1;
      this._lastVoiceTtfaMs = ttfa;
    };

    const clientTap = createRfc6455FrameTap({
      onJsonFrame: (obj) => {
        const t = String(obj.type || '');
        if (
          t === 'response.create' ||
          t === 'input_audio_buffer.commit' ||
          t === 'conversation.item.create' ||
          obj.clientContent
        ) {
          turnStartMs = this.now();
          awaitingFirstAudio = true;
        }
        const resumeHandle = obj.setup?.sessionResumption?.handle || obj.session_resumption?.handle;
        if (typeof resumeHandle === 'string' && resumeHandle.trim()) {
          this._resumedSessions += 1;
        }
      },
    });

    const upstreamTap = createRfc6455FrameTap({
      onBinaryFrame: (len) => {
        binaryBytesForwarded += len;
        recordAudioArrival();
      },
      onJsonFrame: (obj) => {
        const t = String(obj.type || '');
        if (
          t === 'response.audio.delta' ||
          t === 'response.output_audio.delta' ||
          t === 'outputAudio' ||
          (Array.isArray(obj.serverContent?.modelTurn?.parts) && obj.serverContent.modelTurn.parts.some((p) => p?.inlineData))
        ) {
          recordAudioArrival();
        }
        if (t === 'response.done' || obj.serverContent?.turnComplete === true) {
          sessionTurns += 1;
          this._totalTurns += 1;
        }
        const newHandle =
          obj.session_resumption_update?.newHandle ||
          obj.sessionResumptionUpdate?.newHandle;
        if (typeof newHandle === 'string' && newHandle.trim()) {
          this._rememberResumptionHandle(session.sessionId, newHandle);
        }
      },
    });

    if (this._onConnected) {
      try {
        this._onConnected({
          sessionId: session.sessionId,
          routeId: chosenRoute.id,
          path: pathname,
          model,
          strippedInsecureAuth,
          subprotocols: safeSubprotos,
        });
      } catch { /* ignore */ }
    }

    const teardown = (closeReason = 'closed') => {
      if (closed) return;
      closed = true;
      this._activeSockets.delete(clientSocket);
      this._activeSockets.delete(upstreamSocket);
      this._activeSessions = Math.max(0, this._activeSessions - 1);
      if (!clientSocket.destroyed) clientSocket.destroy();
      if (!upstreamSocket.destroyed) upstreamSocket.destroy();
      clientTap.reset();
      upstreamTap.reset();
      const durationMs = Math.max(0, Math.round(this.now() - startMs));
      if (scheduler) {
        scheduler.completeSession(session.sessionId, {
          statusCode: 101,
          metrics: { ttftMs: sessionTtfaMs, bytes: binaryBytesForwarded },
          latencyMs: durationMs,
          routeId: chosenRoute.id,
        });
      }
      if (this._onClosed) {
        try {
          this._onClosed({
            sessionId: session.sessionId,
            routeId: chosenRoute.id,
            model,
            durationMs,
            turns: sessionTurns,
            voiceTtfaMs: sessionTtfaMs,
            binaryBytes: binaryBytesForwarded,
            reason: scrubText(closeReason).slice(0, 80),
          });
        } catch { /* ignore */ }
      }
    };

    // Forward any initial buffered bytes from handshake
    if (head && head.length > 0) {
      clientTap.push(head);
      upstreamSocket.write(head);
    }
    if (earlyClientChunks.length > 0) {
      for (const c of earlyClientChunks) {
        clientTap.push(c);
        upstreamSocket.write(c);
      }
      earlyClientChunks.length = 0;
      if (typeof clientSocket.isPaused === 'function' && clientSocket.isPaused()) {
        clientSocket.resume();
      }
    }
    if (upgradeResult.trailing && upgradeResult.trailing.length > 0) {
      upstreamTap.push(upgradeResult.trailing);
      clientSocket.write(upgradeResult.trailing);
    }

    // Zero-copy raw socket bidirectional pipe with backpressure + passive frame taps
    clientSocket.on('data', (chunk) => {
      if (closed) return;
      clientTap.push(chunk);
      if (!upstreamSocket.destroyed) {
        const ok = upstreamSocket.write(chunk);
        if (!ok) {
          clientSocket.pause();
          upstreamSocket.once('drain', () => {
            if (!closed && !clientSocket.destroyed) clientSocket.resume();
          });
        }
      }
    });

    upstreamSocket.on('data', (chunk) => {
      if (closed) return;
      upstreamTap.push(chunk);
      if (!clientSocket.destroyed) {
        const ok = clientSocket.write(chunk);
        if (!ok) {
          upstreamSocket.pause();
          clientSocket.once('drain', () => {
            if (!closed && !upstreamSocket.destroyed) upstreamSocket.resume();
          });
        }
      }
    });

    clientSocket.once('end', () => teardown('client_end'));
    clientSocket.once('close', () => teardown('client_closed'));
    clientSocket.once('error', (err) => teardown(`client_error:${err?.code || 'io'}`));
    upstreamSocket.once('end', () => teardown('upstream_end'));
    upstreamSocket.once('close', () => teardown('upstream_closed'));
    upstreamSocket.once('error', (err) => teardown(`upstream_error:${err?.code || 'io'}`));
  }
}

module.exports = {
  SUPPORTED_REALTIME_PATHS,
  isSupportedRealtimePath,
  computeWebSocketAccept,
  validateRealtimeUpgradeHeaders,
  stripInsecureSubprotocols,
  createRfc6455FrameTap,
  RealtimeWebSocketProxy,
};

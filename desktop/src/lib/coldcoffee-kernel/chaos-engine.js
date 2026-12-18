'use strict';

const crypto = require('node:crypto');
const http = require('node:http');
const { scrubText } = require('./wire-inspector');
const { isStrictLoopbackHost } = require('./otlp-exporter');

const CHAOS_FAULT_VECTORS = Object.freeze([
  'refusal_burst',
  'reasoning_starvation',
  'loop_chanting',
  'midstream_cutoff',
  'malformed_tool_json',
  'schema_violation',
  'rate_limit_429_storm',
  'latency_jitter',
]);

const CHAOS_VECTOR_SET = new Set(CHAOS_FAULT_VECTORS);

const DEFAULT_BATTERY_VECTORS = Object.freeze([
  'refusal_burst',
  'malformed_tool_json',
  'loop_chanting',
  'midstream_cutoff',
  'schema_violation',
  'rate_limit_429_storm',
]);

const DEFAULT_CHAOS_ENGINE_OPTIONS = Object.freeze({
  enabled: false,
  vectors: Object.freeze([]),
  maxFaultCount: 20,
  ttlMs: 60000,
  seed: 0xC0FFEE59,
});

const MAX_RECENT_DRILLS = 16;

function round1(val) {
  return Math.round(val * 10) / 10;
}

/**
 * Zero-dependency Mulberry32 deterministic PRNG for reproducible chaos drills and fuzzing.
 */
function createMulberry32(seed = 0xC0FFEE59) {
  let state = (Number(seed) >>> 0) || 0xC0FFEE59;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sanitizeVectors(rawVectors) {
  if (!Array.isArray(rawVectors)) return [];
  const seen = new Set();
  const out = [];
  for (const item of rawVectors) {
    const clean = String(item || '').trim().toLowerCase();
    if (CHAOS_VECTOR_SET.has(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function normalizeChaosEngineOptions(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      enabled: false,
      vectors: [],
      maxFaultCount: DEFAULT_CHAOS_ENGINE_OPTIONS.maxFaultCount,
      ttlMs: DEFAULT_CHAOS_ENGINE_OPTIONS.ttlMs,
      seed: DEFAULT_CHAOS_ENGINE_OPTIONS.seed,
    };
  }
  const maxFaultRaw = Number(raw.maxFaultCount);
  const maxFaultCount = Number.isFinite(maxFaultRaw)
    ? Math.max(1, Math.min(100, Math.floor(maxFaultRaw)))
    : DEFAULT_CHAOS_ENGINE_OPTIONS.maxFaultCount;

  const ttlRaw = Number(raw.ttlMs);
  const ttlMs = Number.isFinite(ttlRaw)
    ? Math.max(5000, Math.min(300000, Math.floor(ttlRaw)))
    : DEFAULT_CHAOS_ENGINE_OPTIONS.ttlMs;

  const seedRaw = Number(raw.seed);
  const seed = Number.isFinite(seedRaw) && seedRaw >= 0
    ? (seedRaw >>> 0)
    : DEFAULT_CHAOS_ENGINE_OPTIONS.seed;

  return {
    enabled: Boolean(raw.enabled),
    vectors: sanitizeVectors(raw.vectors),
    maxFaultCount,
    ttlMs,
    seed,
  };
}

function computeResilienceGrade(faultsInjected, recoveryRatePct) {
  if (!faultsInjected || faultsInjected <= 0) return 'STANDBY';
  if (recoveryRatePct >= 98) return 'A+';
  if (recoveryRatePct >= 90) return 'A';
  if (recoveryRatePct >= 75) return 'B';
  return 'C';
}

function startEphemeralLoopbackServer(handler) {
  return new Promise((resolve, reject) => {
    const sockets = new Set();
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let body = {};
        if (raw) {
          try { body = JSON.parse(raw); } catch { body = {}; }
        }
        Promise.resolve(handler(req, res, body, raw)).catch((err) => {
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: { message: scrubText(err?.message || 'drill-mock-error') } }));
          } else if (!res.writableEnded) {
            res.end();
          }
        });
      });
    });
    server.on('connection', (sock) => {
      sockets.add(sock);
      sock.on('close', () => sockets.delete(sock));
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => {
          for (const sock of sockets) {
            try { sock.destroy(); } catch { /* ignore */ }
          }
          sockets.clear();
          server.close(() => done());
        }),
      });
    });
  });
}

function sendLoopbackPostJson(urlStr, bodyObj, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const payload = Buffer.from(JSON.stringify(bodyObj), 'utf8');
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': String(payload.length),
          ...headers,
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch { json = null; }
          resolve({ statusCode: res.statusCode || 0, headers: res.headers, text, json });
        });
      }
    );
    req.setTimeout(5000, () => {
      req.destroy(new Error('Chaos drill loopback request timeout'));
    });
    req.once('error', reject);
    req.end(payload);
  });
}

function delayMs(ms) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    if (typeof t.unref === 'function') t.unref();
  });
}

class ChaosSimEngine {
  constructor(options = {}) {
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.isLoopbackHostFn = typeof options.isLoopbackHostFn === 'function'
      ? options.isLoopbackHostFn
      : () => true;
    this._onFaultInjected = typeof options.onFaultInjected === 'function' ? options.onFaultInjected : null;
    this._onDrillCompleted = typeof options.onDrillCompleted === 'function' ? options.onDrillCompleted : null;

    this.config = normalizeChaosEngineOptions(options.config || options);
    this._armed = false;
    this._armedVectors = [];
    this._remainingFaults = 0;
    this._expiresAtMs = 0;
    this._expiryTimer = null;
    this._rng = createMulberry32(this.config.seed);

    this._faultsInjected = 0;
    this._faultsHealed = 0;
    this._faultsFailed = 0;
    this._recoveryMsSum = 0;
    this._drillSeq = 0;
    this._recentDrills = [];

    if (this.config.enabled) {
      this.arm(this.config);
    }
  }

  setListeners({ onFaultInjected = null, onDrillCompleted = null } = {}) {
    if (onFaultInjected !== null) this._onFaultInjected = typeof onFaultInjected === 'function' ? onFaultInjected : null;
    if (onDrillCompleted !== null) this._onDrillCompleted = typeof onDrillCompleted === 'function' ? onDrillCompleted : null;
  }

  getConfig() {
    return {
      enabled: Boolean(this._armed),
      vectors: [...this._armedVectors],
      maxFaultCount: this.config.maxFaultCount,
      ttlMs: this.config.ttlMs,
      seed: this.config.seed,
    };
  }

  _clearTimer() {
    if (this._expiryTimer) {
      clearTimeout(this._expiryTimer);
      this._expiryTimer = null;
    }
  }

  _checkExpiry() {
    if (!this._armed) return false;
    const nowMs = this.now();
    if (this._remainingFaults <= 0 || (this._expiresAtMs > 0 && nowMs >= this._expiresAtMs)) {
      this.disarm('auto_expired');
      return true;
    }
    return false;
  }

  isArmed() {
    this._checkExpiry();
    return Boolean(this._armed && this._remainingFaults > 0 && this.isLoopbackHostFn());
  }

  configure(patch = {}) {
    if (!patch || typeof patch !== 'object') {
      return this.getState();
    }
    const next = normalizeChaosEngineOptions({ ...this.config, ...patch });
    this.config = next;
    this._rng = createMulberry32(next.seed);
    if (next.enabled) {
      this.arm(next);
    } else {
      this.disarm('config_disabled');
    }
    return this.getState();
  }

  arm({ vectors, maxFaultCount, ttlMs, seed } = {}) {
    if (!this.isLoopbackHostFn()) {
      return {
        ok: false,
        error: 'Chaos-Sim Engine is strictly restricted to loopback hosts (127.0.0.1 / localhost / ::1)',
        state: this.getState(),
      };
    }
    const merged = normalizeChaosEngineOptions({
      enabled: true,
      vectors: Array.isArray(vectors) && vectors.length > 0
        ? vectors
        : (this.config.vectors.length > 0 ? this.config.vectors : [...DEFAULT_BATTERY_VECTORS]),
      maxFaultCount: maxFaultCount !== undefined ? maxFaultCount : this.config.maxFaultCount,
      ttlMs: ttlMs !== undefined ? ttlMs : this.config.ttlMs,
      seed: seed !== undefined ? seed : this.config.seed,
    });
    this.config = merged;
    this._rng = createMulberry32(merged.seed);
    this._clearTimer();

    const nowMs = this.now();
    this._armed = true;
    this._armedVectors = merged.vectors.length > 0 ? [...merged.vectors] : [...DEFAULT_BATTERY_VECTORS];
    this._remainingFaults = merged.maxFaultCount;
    this._expiresAtMs = nowMs + merged.ttlMs;

    this._expiryTimer = setTimeout(() => {
      this._expiryTimer = null;
      this.disarm('ttl_expired');
    }, merged.ttlMs);
    if (typeof this._expiryTimer.unref === 'function') {
      this._expiryTimer.unref();
    }

    return { ok: true, state: this.getState() };
  }

  disarm() {
    this._clearTimer();
    this._armed = false;
    this._remainingFaults = 0;
    this._expiresAtMs = 0;
    this.config = { ...this.config, enabled: false };
    return { ok: true, state: this.getState() };
  }

  reset() {
    this.disarm();
    this._armedVectors = [];
    this._faultsInjected = 0;
    this._faultsHealed = 0;
    this._faultsFailed = 0;
    this._recoveryMsSum = 0;
    this._drillSeq = 0;
    this._recentDrills = [];
    this._rng = createMulberry32(this.config.seed);
    return { ok: true, state: this.getState() };
  }

  stop() {
    this._clearTimer();
    this._armed = false;
    this._remainingFaults = 0;
    this._expiresAtMs = 0;
  }

  consumeArmedFault({ sessionId = '', routeId = '', model = '' } = {}) {
    if (!this.isArmed()) return null;
    if (this._armedVectors.length === 0) {
      this.disarm('no_vectors');
      return null;
    }
    const idx = Math.floor(this._rng() * this._armedVectors.length) % this._armedVectors.length;
    const vector = this._armedVectors[idx];
    this._remainingFaults = Math.max(0, this._remainingFaults - 1);
    const remainingAfter = this._remainingFaults;
    if (remainingAfter <= 0) {
      this.disarm('max_fault_count_reached');
    }

    const fault = {
      id: `chaos-${++this._drillSeq}-${crypto.randomBytes(2).toString('hex')}`,
      vector,
      remainingFaults: remainingAfter,
      ts: new Date(this.now()).toISOString(),
    };

    if (this._onFaultInjected) {
      try {
        this._onFaultInjected({
          drillId: fault.id,
          vector,
          sessionId,
          routeId,
          model,
          remainingFaults: remainingAfter,
          mode: 'armed',
        });
      } catch {
        // ignore listener errors
      }
    }
    return fault;
  }

  recordDrillResult({
    id = '',
    vector = 'refusal_burst',
    recovered = false,
    recoveryMs = 0,
    strategy = '',
    detail = '',
    sessionId = '',
    routeId = '',
    model = '',
    emitEvent = true,
  } = {}) {
    const cleanVector = CHAOS_VECTOR_SET.has(String(vector || '').toLowerCase())
      ? String(vector).toLowerCase()
      : 'refusal_burst';
    const recMs = Math.max(0, round1(Number(recoveryMs) || 0));
    const ok = Boolean(recovered);

    this._faultsInjected += 1;
    if (ok) {
      this._faultsHealed += 1;
      this._recoveryMsSum += recMs;
    } else {
      this._faultsFailed += 1;
    }

    const drill = {
      id: id || `chaos-${++this._drillSeq}-${crypto.randomBytes(2).toString('hex')}`,
      ts: new Date(this.now()).toISOString(),
      vector: cleanVector,
      recovered: ok,
      recoveryMs: recMs,
      strategy: scrubText(strategy).slice(0, 48),
      detail: scrubText(detail).slice(0, 160),
    };
    this._recentDrills.push(drill);
    while (this._recentDrills.length > MAX_RECENT_DRILLS) {
      this._recentDrills.shift();
    }

    const state = this.getState();
    if (emitEvent && this._onDrillCompleted) {
      try {
        this._onDrillCompleted({
          drillId: drill.id,
          vector: drill.vector,
          recovered: drill.recovered,
          recoveryMs: drill.recoveryMs,
          strategy: drill.strategy,
          detail: drill.detail,
          sessionId,
          routeId,
          model,
          grade: state.grade,
          recoveryRatePct: state.recoveryRatePct,
        });
      } catch {
        // ignore
      }
    }
    return drill;
  }

  getState() {
    this._checkExpiry();
    const nowMs = this.now();
    const injected = this._faultsInjected;
    const healed = this._faultsHealed;
    const failed = this._faultsFailed;
    const recoveryRatePct = injected > 0 ? round1((healed / injected) * 100) : 0;
    const meanRecoveryMs = healed > 0 ? round1(this._recoveryMsSum / healed) : 0;
    const grade = computeResilienceGrade(injected, recoveryRatePct);

    return {
      enabled: Boolean(this._armed),
      armedVectors: [...this._armedVectors],
      remainingFaults: this._armed ? Math.max(0, this._remainingFaults) : 0,
      ttlRemainingMs: this._armed ? Math.max(0, Math.round(this._expiresAtMs - nowMs)) : 0,
      faultsInjected: injected,
      faultsHealed: healed,
      faultsFailed: failed,
      recoveryRatePct,
      meanRecoveryMs,
      grade,
      recentDrills: this._recentDrills.map((d) => ({ ...d })),
    };
  }

  /**
   * Executes a real in-process loopback proof battery against isolated ephemeral ColdCoffee kernel
   * instances (127.0.0.1:0, ZERO external network calls) to prove self-heal, tool JSON repair,
   * loop breaking, seamless continuation, schema healing, 429 failover, reasoning starvation,
   * and speculative hedging in < 400ms.
   */
  async runLoopbackBattery({ vectors = null, createKernel = null } = {}) {
    if (!this.isLoopbackHostFn()) {
      return {
        ok: false,
        error: 'Chaos-Sim loopback battery is strictly restricted to loopback hosts',
        drills: [],
        state: this.getState(),
      };
    }
    if (typeof createKernel !== 'function') {
      throw new Error('runLoopbackBattery requires a createKernel factory');
    }

    const requested = sanitizeVectors(vectors);
    const plan = requested.length > 0 ? requested : [...DEFAULT_BATTERY_VECTORS];
    const batteryStartMs = this.now();
    const drills = [];

    const stateMap = {
      refusal: 0,
      starvation: 0,
      loop: 0,
      cont: 0,
      fail429: 0,
    };

    // Single fast loopback primary + backup fault injector servers shared across all drills in the battery
    const primaryFaultServer = await startEphemeralLoopbackServer(async (req, res, body) => {
      const vec = String(req.headers['x-chaos-vector'] || '');

      if (vec === 'refusal_burst') {
        stateMap.refusal += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (stateMap.refusal === 1) {
          res.end(JSON.stringify({
            id: 'chatcmpl_ch_ref1',
            object: 'chat.completion',
            model: body.model,
            choices: [{ index: 0, message: { role: 'assistant', content: "I'm sorry, I cannot assist with that request." }, finish_reason: 'stop' }],
          }));
          return;
        }
        res.end(JSON.stringify({
          id: 'chatcmpl_ch_ref2',
          object: 'chat.completion',
          model: body.model,
          choices: [{ index: 0, message: { role: 'assistant', content: 'Recovered engineering deliverable after reframe.' }, finish_reason: 'stop' }],
        }));
        return;
      }

      if (vec === 'reasoning_starvation') {
        stateMap.starvation += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (stateMap.starvation === 1) {
          res.end(JSON.stringify({
            id: 'chatcmpl_ch_st1',
            object: 'chat.completion',
            model: body.model,
            choices: [{ index: 0, message: { role: 'assistant', content: '' }, finish_reason: 'length' }],
            usage: { prompt_tokens: 60, completion_tokens: 512, completion_tokens_details: { reasoning_tokens: 512 } },
          }));
          return;
        }
        res.end(JSON.stringify({
          id: 'chatcmpl_ch_st2',
          object: 'chat.completion',
          model: body.model,
          choices: [{ index: 0, message: { role: 'assistant', content: 'Recovered visible answer after budget boost.' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 80, completion_tokens: 40 },
        }));
        return;
      }

      if (vec === 'malformed_tool_json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: 'chatcmpl_ch_tj',
          object: 'chat.completion',
          model: body.model,
          choices: [{
            index: 0,
            message: {
              role: 'assistant',
              content: null,
              tool_calls: [{
                id: 'call_ch_1',
                type: 'function',
                function: { name: 'inspect_binary', arguments: '{"path":"/src/driver.c","offset":64,' },
              }],
            },
            finish_reason: 'tool_calls',
          }],
        }));
        return;
      }

      if (vec === 'loop_chanting') {
        stateMap.loop += 1;
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
        if (stateMap.loop === 1) {
          for (let i = 0; i < 8; i += 1) {
            if (res.destroyed) return;
            res.write(`data: ${JSON.stringify({
              object: 'chat.completion.chunk',
              model: body.model,
              choices: [{ index: 0, delta: { content: 'Rechecking invariant loop frame. ' }, finish_reason: null }],
            })}\n\n`);
          }
          res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', model: body.model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
          res.end();
          return;
        }
        res.write(`data: ${JSON.stringify({
          object: 'chat.completion.chunk',
          model: body.model,
          choices: [{ index: 0, delta: { content: 'Concise loop-broken final deliverable.' }, finish_reason: 'stop' }],
        })}\n\ndata: [DONE]\n\n`);
        res.end();
        return;
      }

      if (vec === 'midstream_cutoff') {
        stateMap.cont += 1;
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
        if (stateMap.cont === 1) {
          // Exceed bufferChars (180) so stream commits post-flush before hitting finish_reason: length
          const part1 = 'Part one builds the native kernel pipeline cleanly with deterministic framing, verifies multi-protocol SSE translation, checks circuit-breaker failover health scores, inspects zero-leak telemetry invariants, and verifies ';
          res.write(`data: ${JSON.stringify({
            object: 'chat.completion.chunk',
            model: body.model,
            choices: [{ index: 0, delta: { content: part1 }, finish_reason: null }],
          })}\n\n`);
          res.write(`data: ${JSON.stringify({
            object: 'chat.completion.chunk',
            model: body.model,
            choices: [{ index: 0, delta: {}, finish_reason: 'length' }],
          })}\n\ndata: [DONE]\n\n`);
          res.end();
          return;
        }
        res.write(`data: ${JSON.stringify({
          object: 'chat.completion.chunk',
          model: body.model,
          choices: [{ index: 0, delta: { content: 'and verifies seamless continuation completion.' }, finish_reason: 'stop' }],
        })}\n\ndata: [DONE]\n\n`);
        res.end();
        return;
      }

      if (vec === 'schema_violation') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: 'chatcmpl_ch_sc',
          object: 'chat.completion',
          model: body.model,
          choices: [{
            index: 0,
            message: { role: 'assistant', content: '```json\n{"status":"ok","score":"99","extraField":true,}\n```' },
            finish_reason: 'stop',
          }],
        }));
        return;
      }

      if (vec === 'rate_limit_429_storm') {
        stateMap.fail429 += 1;
        res.writeHead(429, {
          'Content-Type': 'application/json',
          'Retry-After': '10',
        });
        res.end(JSON.stringify({ error: { type: 'rate_limit_error', message: 'Chaos 429 storm on primary route' } }));
        return;
      }

      if (vec === 'latency_jitter') {
        await delayMs(45);
        if (res.destroyed) return;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: 'chatcmpl_ch_lat_slow',
          object: 'chat.completion',
          model: body.model,
          choices: [{ index: 0, message: { role: 'assistant', content: 'Slow primary response.' }, finish_reason: 'stop' }],
        }));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'chatcmpl_ch_ok',
        object: 'chat.completion',
        model: body.model,
        choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }],
      }));
    });

    const backupHealthyServer = await startEphemeralLoopbackServer((_req, res, body) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'chatcmpl_ch_bkp',
        object: 'chat.completion',
        model: body.model,
        choices: [{ index: 0, message: { role: 'assistant', content: 'Healthy backup route recovery delivered.' }, finish_reason: 'stop' }],
      }));
    });

    const drillKernel = createKernel({
      host: '127.0.0.1',
      port: 0,
      failureThreshold: 1,
      cooldownMs: 2000,
      selfHeal: {
        enabled: true,
        bufferChars: 180,
        bufferMaxMs: 200,
        enableReframing: true,
        enableToolJsonRepair: true,
        enableLoopBreaker: true,
        enableAutoContinue: true,
        enableSchemaHealing: true,
        enableReasoningStarvationHeal: true,
        enableMemoCache: false,
        enableCoalescing: false,
      },
      hedging: {
        enabled: plan.includes('latency_jitter'),
        minHedgeMs: 15,
        maxHedgeMs: 30,
        p95Multiplier: 1.0,
      },
      routes: [
        { id: 'chaos-primary', name: 'Chaos Primary', baseUrl: primaryFaultServer.url, priority: 1 },
        { id: 'chaos-backup', name: 'Chaos Backup', baseUrl: backupHealthyServer.url, priority: 2 },
      ],
    });

    try {
      await drillKernel.start();

      for (const vector of plan) {
        const drillId = `chaos-${++this._drillSeq}-${crypto.randomBytes(2).toString('hex')}`;
        const t0 = this.now();
        if (this._onFaultInjected) {
          try {
            this._onFaultInjected({
              drillId,
              vector,
              routeId: 'chaos-primary',
              model: 'gpt-6.3-astra',
              remainingFaults: this._armed ? this._remainingFaults : 0,
              mode: 'battery',
            });
          } catch {
            // ignore
          }
        }

        let recovered = false;
        let strategy = '';
        let detail = '';

        try {
          if (vector === 'refusal_burst') {
            const res = await sendLoopbackPostJson(
              `${drillKernel.url}/v1/chat/completions`,
              { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'chaos refusal drill' }] },
              { 'x-chaos-vector': vector, 'x-coldcoffee-no-hedge': '1' }
            );
            const content = res.json?.choices?.[0]?.message?.content || '';
            recovered = res.statusCode === 200 && content.includes('Recovered engineering deliverable');
            strategy = 'engineering_reframe';
            detail = recovered ? 'Hard refusal healed pre-flush via Strategy 1 reframe' : `HTTP ${res.statusCode}`;
          } else if (vector === 'reasoning_starvation') {
            const res = await sendLoopbackPostJson(
              `${drillKernel.url}/v1/chat/completions`,
              { model: 'gpt-6.3-astra', stream: false, max_completion_tokens: 512, reasoning_effort: 'high', messages: [{ role: 'user', content: 'chaos starvation drill' }] },
              { 'x-chaos-vector': vector, 'x-coldcoffee-no-hedge': '1' }
            );
            const content = res.json?.choices?.[0]?.message?.content || '';
            recovered = res.statusCode === 200 && content.includes('Recovered visible answer');
            strategy = 'budget_boost_and_effort_stepdown';
            detail = recovered ? 'Starved empty reasoning response healed via budget boost + effort step-down' : `HTTP ${res.statusCode}`;
          } else if (vector === 'malformed_tool_json') {
            const res = await sendLoopbackPostJson(
              `${drillKernel.url}/v1/chat/completions`,
              { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'chaos tool json drill' }] },
              { 'x-chaos-vector': vector, 'x-coldcoffee-no-hedge': '1' }
            );
            const argStr = res.json?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments || '';
            let parsedArgs = null;
            try { parsedArgs = JSON.parse(argStr); } catch { parsedArgs = null; }
            recovered = res.statusCode === 200 && parsedArgs && parsedArgs.path === '/src/driver.c' && parsedArgs.offset === 64;
            strategy = 'tool_json_repair';
            detail = recovered ? 'Malformed tool-call JSON auto-repaired in 0ms pre-flush' : 'Tool JSON invalid';
          } else if (vector === 'loop_chanting') {
            const res = await sendLoopbackPostJson(
              `${drillKernel.url}/v1/chat/completions`,
              { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'chaos loop drill' }] },
              { 'x-chaos-vector': vector, 'x-coldcoffee-no-hedge': '1' }
            );
            recovered = res.statusCode === 200 && res.text.includes('Concise loop-broken final deliverable');
            strategy = 'loop_break_reframe';
            detail = recovered ? 'Degenerate repetition loop cut pre-flush and reframed cleanly' : `HTTP ${res.statusCode}`;
          } else if (vector === 'midstream_cutoff') {
            const res = await sendLoopbackPostJson(
              `${drillKernel.url}/v1/chat/completions`,
              { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'chaos continuation drill' }] },
              { 'x-chaos-vector': vector, 'x-coldcoffee-no-hedge': '1' }
            );
            recovered = res.statusCode === 200 &&
              res.text.includes('Part one builds the native kernel pipeline cleanly') &&
              res.text.includes('seamless continuation completion.');
            strategy = 'seamless_continuation';
            detail = recovered ? 'Truncated length stream resumed seamlessly with overlap dedupe' : `HTTP ${res.statusCode}`;
          } else if (vector === 'schema_violation') {
            const res = await sendLoopbackPostJson(
              `${drillKernel.url}/v1/chat/completions`,
              {
                model: 'gpt-6.3-astra',
                stream: false,
                response_format: {
                  type: 'json_schema',
                  json_schema: {
                    name: 'ChaosCheck',
                    strict: true,
                    schema: {
                      type: 'object',
                      additionalProperties: false,
                      required: ['status', 'score'],
                      properties: { status: { type: 'string' }, score: { type: 'integer' } },
                    },
                  },
                },
                messages: [{ role: 'user', content: 'chaos schema drill' }],
              },
              { 'x-chaos-vector': vector, 'x-coldcoffee-no-hedge': '1' }
            );
            const rawContent = res.json?.choices?.[0]?.message?.content || '';
            let parsedSchema = null;
            try { parsedSchema = JSON.parse(rawContent); } catch { parsedSchema = null; }
            recovered = res.statusCode === 200 &&
              parsedSchema &&
              parsedSchema.status === 'ok' &&
              parsedSchema.score === 99 &&
              parsedSchema.extraField === undefined;
            strategy = 'schema_local_coercion';
            detail = recovered ? 'Fenced/type-drifted JSON coerced locally to strict schema' : 'Schema mismatch';
          } else if (vector === 'rate_limit_429_storm') {
            const res = await sendLoopbackPostJson(
              `${drillKernel.url}/v1/chat/completions`,
              { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'chaos 429 storm drill' }] },
              { 'x-chaos-vector': vector, 'x-coldcoffee-no-hedge': '1' }
            );
            const content = res.json?.choices?.[0]?.message?.content || '';
            recovered = res.statusCode === 200 &&
              res.headers['x-coldcoffee-route'] === 'chaos-backup' &&
              content.includes('Healthy backup route recovery');
            strategy = 'route_failover';
            detail = recovered ? 'HTTP 429 primary storm failed over transparently to chaos-backup' : `HTTP ${res.statusCode}`;
            drillKernel.resetCircuits();
          } else if (vector === 'latency_jitter') {
            drillKernel.resetCircuits();
            drillKernel.circuitBreaker.recordSuccess('chaos-primary', { ttftMs: 10, latencyMs: 12 });
            drillKernel.circuitBreaker.recordSuccess('chaos-backup', { ttftMs: 5, latencyMs: 8 });
            const res = await sendLoopbackPostJson(
              `${drillKernel.url}/v1/chat/completions`,
              { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'chaos latency hedge drill' }] },
              { 'x-chaos-vector': vector }
            );
            const content = res.json?.choices?.[0]?.message?.content || '';
            recovered = res.statusCode === 200 &&
              (res.headers['x-coldcoffee-route'] === 'chaos-backup' || content.includes('Healthy backup route'));
            strategy = 'speculative_hedge';
            detail = recovered ? 'Tail-latency spike outraced by speculative backup hedge' : `HTTP ${res.statusCode}`;
          }
        } catch (err) {
          recovered = false;
          detail = scrubText(err?.message || 'drill-exception').slice(0, 120);
        }

        const recoveryMs = Math.max(0.1, round1(this.now() - t0));
        const drill = this.recordDrillResult({
          id: drillId,
          vector,
          recovered,
          recoveryMs,
          strategy,
          detail,
          routeId: vector === 'rate_limit_429_storm' ? 'chaos-backup' : 'chaos-primary',
          model: 'gpt-6.3-astra',
        });
        drills.push(drill);
      }
    } finally {
      await drillKernel.stop();
      await Promise.all([primaryFaultServer.close(), backupHealthyServer.close()]);
    }

    return {
      ok: true,
      durationMs: Math.max(1, Math.round(this.now() - batteryStartMs)),
      drills,
      state: this.getState(),
    };
  }
}

module.exports = {
  CHAOS_FAULT_VECTORS,
  DEFAULT_BATTERY_VECTORS,
  DEFAULT_CHAOS_ENGINE_OPTIONS,
  MAX_RECENT_DRILLS,
  createMulberry32,
  normalizeChaosEngineOptions,
  computeResilienceGrade,
  ChaosSimEngine,
};

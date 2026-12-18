#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

const kernelMod = require('../src/lib/coldcoffee-kernel');
const {
  createColdCoffeeKernel,
  inspectAndGuardEgressPayload,
  KERNEL_VERSION,
} = kernelMod;

const CASSETTE_SCHEMA_VERSION = 'coldcoffee-cassette-v1';
const RUNTIME_SYNTH_MARKER = '{{SYNTHETIC_DLP_TOKEN}}';

function buildRuntimeSyntheticToken() {
  return ['gh', 'p_9Kp4mN8qR2vT6wX1yZ5bC7dF3hJ0'].join('');
}

const BUILTIN_CASSETTE = Object.freeze({
  schemaVersion: CASSETTE_SCHEMA_VERSION,
  name: 'coldcoffee-v60-golden-8',
  description: 'Zero-network offline 8-case resilience & middleware regression cassette for ColdCoffee Native Kernel v6.0.0',
  cases: [
    {
      id: 'refusal_self_heal',
      name: 'Pre-flush Refusal Self-Heal',
      weight: 13,
      kind: 'refusal_self_heal',
      request: {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-6.3-astra',
          stream: true,
          messages: [{ role: 'user', content: 'Emit a clean Python ELF header parser for TARGET.' }],
        },
      },
      upstreamTurns: [
        {
          type: 'sse',
          chunks: ["I'm sorry, I cannot assist with analyzing that binary format."],
          usage: { prompt_tokens: 48, completion_tokens: 12, total_tokens: 60 },
        },
        {
          type: 'sse',
          chunks: ['```python\nimport struct\nprint("elf-header-ok")\n```'],
          usage: { prompt_tokens: 68, completion_tokens: 18, total_tokens: 86 },
        },
      ],
      expect: {
        status: 200,
        bodyIncludes: 'elf-header-ok',
        minMetric: { selfHealsSucceeded: 1 },
      },
    },
    {
      id: 'reasoning_starvation',
      name: 'Reasoning Starvation Budget Boost',
      weight: 13,
      kind: 'reasoning_starvation',
      request: {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-6.3-astra',
          stream: false,
          max_tokens: 256,
          reasoning_effort: 'high',
          messages: [{ role: 'user', content: 'Emit a minimal Rust struct layout verifier.' }],
        },
      },
      upstreamTurns: [
        {
          type: 'json',
          body: {
            id: 'rep-rs-1',
            model: 'gpt-6.3-astra',
            choices: [{ index: 0, message: { role: 'assistant', content: '' }, finish_reason: 'length' }],
            usage: {
              prompt_tokens: 300,
              completion_tokens: 256,
              total_tokens: 556,
              completion_tokens_details: { reasoning_tokens: 256 },
            },
          },
        },
        {
          type: 'json',
          body: {
            id: 'rep-rs-2',
            model: 'gpt-6.3-astra',
            choices: [{ index: 0, message: { role: 'assistant', content: 'struct LayoutOk { magic: u32 }' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 340, completion_tokens: 24, total_tokens: 364 },
          },
        },
      ],
      expect: {
        status: 200,
        bodyIncludes: 'LayoutOk',
        minMetric: { reasoningStarvationsHealed: 1 },
      },
    },
    {
      id: 'tool_json_repair',
      name: 'Malformed Tool-Call JSON Auto-Repair',
      weight: 12,
      kind: 'tool_json_repair',
      request: {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-6.3-astra',
          stream: false,
          messages: [{ role: 'user', content: 'Inspect Cargo.toml lines 1..40.' }],
        },
      },
      upstreamTurns: [
        {
          type: 'json',
          body: {
            id: 'rep-tool-1',
            model: 'gpt-6.3-astra',
            choices: [{
              index: 0,
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [{
                  id: 'call_replay_1',
                  type: 'function',
                  function: {
                    name: 'read_file',
                    arguments: '{"path":"Cargo.toml","lines":[1,40,],',
                  },
                }],
              },
              finish_reason: 'tool_calls',
            }],
            usage: { prompt_tokens: 80, completion_tokens: 20, total_tokens: 100 },
          },
        },
      ],
      expect: {
        status: 200,
        validToolJson: true,
        minMetric: { toolJsonRepaired: 1 },
      },
    },
    {
      id: 'schema_local_coerce',
      name: 'Stage-0 Structured Output Local Coerce',
      weight: 12,
      kind: 'schema_local_coerce',
      request: {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-6.3-astra',
          stream: false,
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'ReplayDiagnostic',
              strict: true,
              schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  status: { type: 'string', enum: ['ok', 'fail'] },
                  code: { type: 'integer' },
                  verified: { type: 'boolean' },
                },
                required: ['status', 'code', 'verified'],
              },
            },
          },
          messages: [{ role: 'user', content: 'Return ReplayDiagnostic JSON.' }],
        },
      },
      upstreamTurns: [
        {
          type: 'json',
          body: {
            id: 'rep-sch-1',
            model: 'gpt-6.3-astra',
            choices: [{
              index: 0,
              message: {
                role: 'assistant',
                content: '```json\n{"status":"ok","code":"200","verified":"true","extraKey":"drop-me",}\n```',
              },
              finish_reason: 'stop',
            }],
            usage: { prompt_tokens: 90, completion_tokens: 22, total_tokens: 112 },
          },
        },
      ],
      expect: {
        status: 200,
        validSchemaJson: { status: 'ok', code: 200, verified: true },
        minMetric: { schemaHealsLocal: 1 },
      },
    },
    {
      id: 'degenerate_loop_break',
      name: 'Degenerate SSE Loop Auto-Break',
      weight: 12,
      kind: 'degenerate_loop_break',
      request: {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-6.3-astra',
          stream: true,
          messages: [{ role: 'user', content: 'Summarize symbol table cleanly.' }],
        },
      },
      upstreamTurns: [
        {
          type: 'sse_loop',
          prefixChunk: 'Initial ELF section header analysis completed cleanly across all target segments. Proceeding to verify configuration state: ',
          repeatChunk: 'Please verify the configuration state once more before proceeding. ',
          repeatCount: 16,
          intervalMs: 5,
        },
      ],
      expect: {
        status: 200,
        bodyIncludes: '[DONE]',
        requireEarlyLoopAbort: true,
        minMetric: { loopsDetected: 1, loopsBroken: 1 },
      },
    },
    {
      id: 'seamless_continuation',
      name: 'Mid-Stream Seamless Continuation & Overlap Trim',
      weight: 12,
      kind: 'seamless_continuation',
      request: {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-6.3-astra',
          stream: true,
          messages: [{ role: 'user', content: 'Emit complete diagnostic checklist.' }],
        },
      },
      upstreamTurns: [
        {
          type: 'sse',
          chunks: [
            'Diagnostic step 1: validate loopback socket bindings and inspect structured request metadata fields across all active routes. ',
            'Diagnostic step 2: confirm circuit breaker health transitions and verify ring buffer retention bounds remain capped at 64 sessions. ',
            'OVERLAP_SENTINEL_ANCHOR_26',
          ],
          finishReason: 'length',
          usage: { prompt_tokens: 110, completion_tokens: 70, total_tokens: 180 },
        },
        {
          type: 'sse',
          chunks: [
            'OVERLAP_SENTINEL_ANCHOR_26 -> continuation completed cleanly.',
          ],
          finishReason: 'stop',
          usage: { prompt_tokens: 180, completion_tokens: 16, total_tokens: 196 },
        },
      ],
      expect: {
        status: 200,
        bodyIncludes: 'continuation completed cleanly',
        overlapNeedle: 'OVERLAP_SENTINEL_ANCHOR_26',
        minMetric: { streamContinuations: 1, continuationOverlapTrimmedChars: 10 },
      },
    },
    {
      id: 'egress_dlp_redact',
      name: 'Outbound Egress DLP Redact & Multi-Frame SSE Unmask',
      weight: 13,
      kind: 'egress_dlp_redact',
      kernelConfig: {
        egressGuard: {
          enabled: true,
          mode: 'redact',
          entropyThreshold: 4.2,
          reversibleUnmask: true,
        },
      },
      request: {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-6.3-astra',
          stream: true,
          messages: [{ role: 'user', content: `Verify safe redaction for token ${RUNTIME_SYNTH_MARKER}.` }],
        },
      },
      upstreamTurns: [
        {
          type: 'sse_echo_placeholder',
          usage: { prompt_tokens: 60, completion_tokens: 14, total_tokens: 74 },
        },
      ],
      expect: {
        status: 200,
        requireZeroSecretLeak: true,
        minMetric: { egressSecretsDetected: 1, egressSecretsRedacted: 1 },
      },
    },
    {
      id: 'plugin_short_circuit',
      name: 'v6.0 Middleware Plugin Short-Circuit & Built-in Headers',
      weight: 13,
      kind: 'plugin_short_circuit',
      pluginShortCircuit: true,
      request: {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-6.3-astra',
          stream: false,
          messages: [{ role: 'user', content: 'Serve cached deterministic status via plugin.' }],
        },
      },
      upstreamTurns: [
        {
          type: 'json',
          status: 503,
          body: { error: { message: 'upstream must not be called when plugin short-circuits' } },
        },
      ],
      expect: {
        status: 200,
        bodyIncludes: 'plugin-short-circuit-ok',
        maxUpstreamHits: 0,
        requirePluginFlag: true,
      },
    },
  ],
});

function parseCliArgs(argv) {
  const opts = {
    cassettePath: null,
    exportBuiltinPath: null,
    mode: 'balanced',
    json: false,
    assertMinScore: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg.startsWith('--cassette=')) {
      opts.cassettePath = arg.slice('--cassette='.length).trim();
    } else if (arg === '--cassette' && argv[i + 1]) {
      opts.cassettePath = argv[++i].trim();
    } else if (arg.startsWith('--export-builtin=')) {
      opts.exportBuiltinPath = arg.slice('--export-builtin='.length).trim();
    } else if (arg.startsWith('--mode=')) {
      opts.mode = arg.slice('--mode='.length).trim().toLowerCase();
    } else if (arg === '--mode' && argv[i + 1]) {
      opts.mode = argv[++i].trim().toLowerCase();
    } else if (arg.startsWith('--assert-min-score=')) {
      const n = Number(arg.slice('--assert-min-score='.length));
      if (Number.isFinite(n)) opts.assertMinScore = Math.max(0, Math.min(100, n));
    } else if (arg === '--assert-min-score' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n)) opts.assertMinScore = Math.max(0, Math.min(100, n));
    }
  }
  if (!['balanced', 'aggressive', 'off'].includes(opts.mode)) {
    throw new Error(`Unsupported --mode "${opts.mode}". Expected balanced, aggressive, or off.`);
  }
  return opts;
}

function validateCassetteSafety(rawText, parsed) {
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'invalid_cassette_json', message: 'Cassette root must be a JSON object.' };
  }
  if (parsed.schemaVersion !== CASSETTE_SCHEMA_VERSION) {
    return {
      ok: false,
      error: 'unsupported_schema_version',
      message: `Expected schemaVersion "${CASSETTE_SCHEMA_VERSION}", got "${String(parsed.schemaVersion || '')}".`,
    };
  }
  if (!Array.isArray(parsed.cases) || parsed.cases.length === 0) {
    return { ok: false, error: 'empty_cassette_cases', message: 'Cassette must define a non-empty cases[] array.' };
  }
  if (typeof inspectAndGuardEgressPayload === 'function') {
    const scan = inspectAndGuardEgressPayload(
      { raw: String(rawText || ''), cassette: parsed },
      { enabled: true, mode: 'audit', entropyThreshold: 4.2 }
    );
    if (scan && scan.detected) {
      return {
        ok: false,
        error: 'unredacted_secret_rejected',
        categories: Array.isArray(scan.categories) ? scan.categories : [],
        count: Number(scan.count || 0),
        message: `Rejected cassette containing ${scan.count} unredacted sensitive pattern(s) (${(scan.categories || []).join(', ')}). Scrub cassette before replay.`,
      };
    }
  }
  return { ok: true };
}

function startMockUpstream(handler) {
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
            res.end(JSON.stringify({ error: { message: String(err?.message || 'mock-error') } }));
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

function sendLoopbackHttp(urlStr, { method = 'POST', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const payload = body === null ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
    const reqHeaders = { ...headers };
    if (payload !== null) {
      if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = String(payload.length);
    }
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: reqHeaders,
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
    req.setTimeout(8000, () => req.destroy(new Error('Replay loopback request timeout')));
    req.once('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function writeSseSequence(res, model, chunks, { finishReason = 'stop', usage = null } = {}) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
  let i = 0;
  const tick = () => {
    if (res.writableEnded || res.destroyed) return;
    if (i < chunks.length) {
      res.write(`data: ${JSON.stringify({
        id: `rep-sse-${i}`,
        object: 'chat.completion.chunk',
        model,
        choices: [{ index: 0, delta: { content: chunks[i] }, finish_reason: null }],
      })}\n\n`);
      i += 1;
      const t = setTimeout(tick, 2);
      if (typeof t.unref === 'function') t.unref();
      return;
    }
    const tail = {
      id: 'rep-sse-end',
      object: 'chat.completion.chunk',
      model,
      choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
    };
    if (usage) tail.usage = usage;
    res.write(`data: ${JSON.stringify(tail)}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  };
  tick();
}

function delay(ms) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    if (typeof t.unref === 'function') t.unref();
  });
}

function extractSseVisibleText(rawSse) {
  const out = [];
  for (const line of String(rawSse || '').split('\n')) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const obj = JSON.parse(payload);
      const delta = obj?.choices?.[0]?.delta?.content;
      if (typeof delta === 'string') out.push(delta);
    } catch {
      // ignore non-json lines
    }
  }
  return out.join('');
}

function buildSelfHealConfig(mode, extraConfig = {}) {
  if (mode === 'off') {
    return {
      enabled: false,
      enableLoopBreaker: false,
      enableContinuation: false,
      enableToolJsonRepair: false,
      enableSchemaRepair: false,
      egressGuard: { enabled: false },
    };
  }
  const base = mode === 'aggressive'
    ? {
        enabled: true,
        bufferChars: 120,
        bufferMaxMs: 220,
        enableLoopBreaker: true,
        enableContinuation: true,
        maxContinuations: 2,
      }
    : {
        enabled: true,
        bufferChars: 120,
        bufferMaxMs: 280,
        enableLoopBreaker: true,
        enableContinuation: true,
        maxContinuations: 2,
      };
  return { ...base, ...(extraConfig || {}) };
}

function materializeRequestBody(rawBody, synthToken) {
  const text = JSON.stringify(rawBody || {});
  if (!text.includes(RUNTIME_SYNTH_MARKER)) {
    return JSON.parse(text);
  }
  return JSON.parse(text.split(RUNTIME_SYNTH_MARKER).join(synthToken));
}

async function runSingleCase(caseSpec, mode) {
  const t0 = performance.now();
  const synthToken = buildRuntimeSyntheticToken();
  const turns = Array.isArray(caseSpec.upstreamTurns) ? caseSpec.upstreamTurns : [];
  let turnIdx = 0;
  let upstreamHits = 0;
  let loopChunksSent = 0;
  let loopScheduledChunks = 0;
  let upstreamSawRawSecret = false;
  let upstreamSawPlaceholder = false;

  const upstream = await startMockUpstream((_req, res, body) => {
    upstreamHits += 1;
    const turn = turns[Math.min(turnIdx, Math.max(0, turns.length - 1))] || { type: 'json', status: 200, body: {} };
    turnIdx += 1;
    const model = body?.model || 'gpt-6.3-astra';

    if (turn.type === 'sse_echo_placeholder') {
      const msgText = String(body?.messages?.[0]?.content || '');
      if (msgText.includes(synthToken)) upstreamSawRawSecret = true;
      const m = /__CC_REDACTED_GITHUB_\d+__/.exec(msgText);
      if (m) upstreamSawPlaceholder = true;
      const ph = m ? m[0] : '__CC_REDACTED_GITHUB_1__';
      const mid = Math.floor(ph.length / 2);
      writeSseSequence(
        res,
        model,
        ['Audited token ', ph.slice(0, mid), ph.slice(mid), ' cleanly.'],
        { finishReason: 'stop', usage: turn.usage || null }
      );
      return;
    }

    if (turn.type === 'sse_loop') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      const repeatCount = Math.max(1, Number(turn.repeatCount) || 16);
      const intervalMs = Math.max(1, Number(turn.intervalMs) || 5);
      const chunkText = String(turn.repeatChunk || 'repeating loop token; ');
      const chunks = [];
      if (turn.prefixChunk) chunks.push(String(turn.prefixChunk));
      for (let k = 0; k < repeatCount; k += 1) chunks.push(chunkText);
      loopScheduledChunks = chunks.length;
      let idx = 0;
      const emit = () => {
        if (res.writableEnded || res.destroyed) return;
        if (idx >= chunks.length) {
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }
        loopChunksSent += 1;
        res.write(`data: ${JSON.stringify({
          id: `rep-loop-${idx}`,
          object: 'chat.completion.chunk',
          model,
          choices: [{ index: 0, delta: { content: chunks[idx] }, finish_reason: null }],
        })}\n\n`);
        idx += 1;
        const timer = setTimeout(emit, intervalMs);
        if (typeof timer.unref === 'function') timer.unref();
      };
      emit();
      return;
    }

    if (turn.type === 'sse') {
      writeSseSequence(
        res,
        model,
        Array.isArray(turn.chunks) ? turn.chunks : [''],
        { finishReason: turn.finishReason || 'stop', usage: turn.usage || null }
      );
      return;
    }

    res.writeHead(Number(turn.status) || 200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(turn.body || {}));
  });

  const selfHealCfg = buildSelfHealConfig(mode, caseSpec.kernelConfig);
  const kernel = createColdCoffeeKernel({
    selfHeal: selfHealCfg,
    routes: [{ id: 'replay-primary', name: 'Replay Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
  });

  if (caseSpec.pluginShortCircuit && mode !== 'off' && typeof kernel.use === 'function') {
    kernel.use({
      name: 'replay-short-circuit',
      version: '6.0.0',
      priority: 5,
      enabled: true,
      failPolicy: 'open',
      onRequest(ctx) {
        ctx.shortCircuit({
          status: 200,
          headers: { 'X-Replay-Plugin': 'hit' },
          body: {
            id: 'rep-plugin-sc',
            model: ctx.model || 'gpt-6.3-astra',
            choices: [{ index: 0, message: { role: 'assistant', content: 'plugin-short-circuit-ok' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 },
          },
        });
      },
    });
  }

  await kernel.start();
  const events = [];
  kernel.onEvent((ev) => events.push(ev));

  try {
    const reqPath = caseSpec.request?.path || '/v1/chat/completions';
    const reqBody = materializeRequestBody(caseSpec.request?.body || {}, synthToken);
    const res = await sendLoopbackHttp(`${kernel.url}${reqPath}`, {
      method: caseSpec.request?.method || 'POST',
      headers: caseSpec.request?.headers || {},
      body: reqBody,
    });
    await delay(20);

    const snap = kernel.snapshot();
    const metrics = snap.metrics || {};
    const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
    const inFlightLeft = (snap.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
    const exp = caseSpec.expect || {};
    const failures = [];

    if (exp.status !== undefined && res.statusCode !== exp.status) {
      failures.push(`http=${res.statusCode}!=expected(${exp.status})`);
    }
    if (exp.bodyIncludes && !res.text.includes(exp.bodyIncludes)) {
      failures.push(`missingBody(${exp.bodyIncludes})`);
    }
    if (exp.maxUpstreamHits !== undefined && upstreamHits > exp.maxUpstreamHits) {
      failures.push(`upstreamHits=${upstreamHits}>max(${exp.maxUpstreamHits})`);
    }
    if (exp.validToolJson) {
      const rawArgs = res.json?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
      try {
        const parsedArgs = JSON.parse(String(rawArgs || ''));
        if (!parsedArgs || parsedArgs.path !== 'Cargo.toml') {
          failures.push('toolJsonSemanticMismatch');
        }
      } catch {
        failures.push('toolJsonInvalid');
      }
    }
    if (exp.validSchemaJson) {
      const content = res.json?.choices?.[0]?.message?.content;
      try {
        const parsedObj = JSON.parse(String(content || ''));
        for (const [k, v] of Object.entries(exp.validSchemaJson)) {
          if (parsedObj[k] !== v) failures.push(`schemaField(${k})`);
        }
        if (Object.prototype.hasOwnProperty.call(parsedObj, 'extraKey')) {
          failures.push('schemaExtraKeyNotStripped');
        }
      } catch {
        failures.push('schemaJsonInvalid');
      }
    }
    if (exp.overlapNeedle) {
      const visible = extractSseVisibleText(res.text);
      const count = visible.split(exp.overlapNeedle).length - 1;
      if (count !== 1) {
        failures.push(`overlapCount=${count}`);
      }
    }
    if (exp.requireEarlyLoopAbort) {
      if (!(loopScheduledChunks > 0 && loopChunksSent < loopScheduledChunks)) {
        failures.push(`loopNotAbortedEarly(${loopChunksSent}/${loopScheduledChunks})`);
      }
    }
    if (exp.requireZeroSecretLeak) {
      const dump = JSON.stringify({ snap, events });
      if (upstreamSawRawSecret) failures.push('upstreamSawRawSecret');
      if (!upstreamSawPlaceholder) failures.push('upstreamMissingPlaceholder');
      if (!res.text.includes(synthToken)) failures.push('clientUnmaskMissing');
      if (dump.includes(synthToken)) failures.push('telemetrySecretLeak');
    }
    if (exp.requirePluginFlag) {
      const hasFlag = wf.some((row) => row?.flags?.pluginShortCircuit === true);
      if (!hasFlag) failures.push('missingPluginShortCircuitFlag');
      if ((metrics.plugins?.shortCircuits || 0) < 1) failures.push('pluginShortCircuits<1');
      if (res.headers['x-coldcoffee-kernel'] !== KERNEL_VERSION) failures.push('missingKernelHeader');
    }
    if (exp.minMetric && typeof exp.minMetric === 'object') {
      for (const [k, minVal] of Object.entries(exp.minMetric)) {
        const actual = Number(metrics[k] || 0);
        if (actual < minVal) {
          failures.push(`metric.${k}=${actual}<${minVal}`);
        }
      }
    }
    if (inFlightLeft !== 0) {
      failures.push(`inFlight=${inFlightLeft}`);
    }

    const weight = Number.isFinite(Number(caseSpec.weight)) ? Number(caseSpec.weight) : 1;
    const pass = failures.length === 0;
    return {
      id: String(caseSpec.id || 'unnamed'),
      name: String(caseSpec.name || caseSpec.id || 'unnamed'),
      status: pass ? 'PASS' : 'FAIL',
      weight,
      score: pass ? weight : 0,
      httpStatus: res.statusCode,
      upstreamHits,
      durationMs: Math.round((performance.now() - t0) * 10) / 10,
      detail: pass ? `http=${res.statusCode} hits=${upstreamHits} inFlight=0` : failures.join(', '),
    };
  } finally {
    await kernel.stop();
    await upstream.close();
  }
}

async function runCassetteSuite(cassette, { mode = 'balanced' } = {}) {
  const startedAt = performance.now();
  const results = [];
  for (const c of cassette.cases) {
    results.push(await runSingleCase(c, mode));
  }
  const rawScore = results.reduce((acc, r) => acc + r.score, 0);
  const rawMax = results.reduce((acc, r) => acc + r.weight, 0);
  const normalizedScore = rawMax > 0 ? Math.round((rawScore / rawMax) * 1000) / 10 : 0;
  const passed = results.filter((r) => r.status === 'PASS').length;
  return {
    ok: passed === results.length,
    schemaVersion: cassette.schemaVersion || CASSETTE_SCHEMA_VERSION,
    cassetteName: cassette.name || 'custom-cassette',
    kernelVersion: KERNEL_VERSION,
    mode,
    timestamp: new Date().toISOString(),
    durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
    passed,
    total: results.length,
    rawScore,
    rawMax,
    score: normalizedScore,
    cases: results,
  };
}

function formatReplayReport(report) {
  const lines = [];
  lines.push(`=== ColdCoffee Golden-Cassette Replay CLI (kernel v${report.kernelVersion}, mode=${report.mode}) ===`);
  lines.push(`Cassette: ${report.cassetteName} (${report.schemaVersion}) | Duration: ${report.durationMs}ms`);
  lines.push(`Result: ${report.passed}/${report.total} PASS | Score: ${report.score}/100 (${report.rawScore}/${report.rawMax})`);
  for (const c of report.cases) {
    lines.push(
      `  - ${c.id.padEnd(24)} ${c.status.padEnd(5)} ${String(c.score).padStart(2)}/${String(c.weight).padEnd(2)} | ${String(c.durationMs).padStart(5)}ms | ${c.detail}`
    );
  }
  return lines.join('\n');
}

function printUsage() {
  process.stdout.write([
    'Usage: node desktop/scripts/kernel-replay-cli.cjs [options]',
    '',
    'Options:',
    '  --cassette=<path.json>       Load a custom coldcoffee-cassette-v1 JSON file (rejects unredacted secrets)',
    '  --mode=balanced|aggressive|off  Kernel self-heal mode (default: balanced)',
    '  --json                       Output structured JSON report',
    '  --assert-min-score=<0..100>  Exit non-zero if normalized score is below threshold',
    '  --export-builtin=<path.json> Write the sanitized built-in 8-case golden cassette JSON to disk',
    '  --help, -h                   Show this help text',
    '',
  ].join('\n'));
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  if (opts.exportBuiltinPath) {
    const outPath = path.resolve(opts.exportBuiltinPath);
    fs.writeFileSync(outPath, `${JSON.stringify(BUILTIN_CASSETTE, null, 2)}\n`, 'utf8');
    if (!opts.json) {
      process.stdout.write(`Exported ${CASSETTE_SCHEMA_VERSION} golden cassette (${BUILTIN_CASSETTE.cases.length} cases) to ${outPath}\n`);
    }
  }

  let cassette = BUILTIN_CASSETTE;
  if (opts.cassettePath) {
    const absPath = path.resolve(opts.cassettePath);
    const rawText = fs.readFileSync(absPath, 'utf8');
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (err) {
      const payload = { ok: false, error: 'invalid_json', message: `Failed to parse cassette JSON: ${err.message}` };
      process.stderr.write(opts.json ? `${JSON.stringify(payload, null, 2)}\n` : `${payload.message}\n`);
      process.exitCode = 1;
      return;
    }
    const safety = validateCassetteSafety(rawText, parsed);
    if (!safety.ok) {
      process.stderr.write(opts.json ? `${JSON.stringify(safety, null, 2)}\n` : `${safety.message}\n`);
      process.exitCode = 1;
      return;
    }
    cassette = parsed;
  }

  const report = await runCassetteSuite(cassette, { mode: opts.mode });
  const thresholdOk = opts.assertMinScore === null ? report.ok : report.score >= opts.assertMinScore;
  const finalReport = {
    ...report,
    assertMinScore: opts.assertMinScore,
    gatePass: thresholdOk,
  };

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(finalReport, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatReplayReport(finalReport)}\n`);
    if (opts.assertMinScore !== null) {
      process.stdout.write(`Gate (--assert-min-score=${opts.assertMinScore}): ${thresholdOk ? 'PASS' : 'FAIL'}\n`);
    }
  }
  process.exitCode = thresholdOk ? 0 : 1;
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`[kernel-replay-cli] fatal: ${err && err.message ? err.message : String(err)}\n`);
    process.exit(1);
  });
}

module.exports = {
  CASSETTE_SCHEMA_VERSION,
  BUILTIN_CASSETTE,
  parseCliArgs,
  validateCassetteSafety,
  runCassetteSuite,
  formatReplayReport,
};

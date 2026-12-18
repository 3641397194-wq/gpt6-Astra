'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const net = require('node:net');
const {
  KERNEL_VERSION,
  STATES,
  FAILURE_CLASSES,
  MODEL_FAMILIES,
  PHASES,
  ANOMALY_TYPES,
  REFUSAL_PATTERNS,
  CACHE_SAVINGS_WEIGHTS,
  TELEMETRY_EVENT_TYPES,
  MEMO_MAX_ENTRY_BYTES,
  SELF_HEAL_STRATEGIES,
  ColdCoffeeKernel,
  createColdCoffeeKernel,
  CircuitBreaker,
  ResponseMemoCache,
  classifyFailure,
  parseGoDurationMs,
  parseResetDelayMs,
  parseRetryAfterMs,
  parseRateLimitHeaders,
  normalizeEscalationPolicy,
  normalizeAdaptiveSloTuner,
  evaluateCascadeComplexity,
  computeTenantMemoKey,
  evaluateMemoEligibility,
  isRetryableStatus,
  detectResponseAnomaly,
  createResponseAnomalyDetector,
  repairToolCallJson,
  createStreamLoopDetector,
  createToolDoomLoopDetector,
  computeSpliceOverlap,
  validateJsonSchema,
  coerceToJsonSchema,
  applyLoopBreakReframe,
  supportsSamplingParams,
  resolveUsageProvider,
  inspectJsonResponse,
  translateRequestPayload,
  translateJsonResponsePayload,
  createSseProtocolTranslator,
  resolveModelCapabilities,
  clampAnthropicCacheControl,
  applyAnthropicAutoCacheBreakpoints,
  extractStructuredOutputSchema,
  computeSchemaDepth,
  normalizeStructuredOutputSchema,
  minifyToolDefinitions,
  detectMediaTypeFromBase64,
  normalizeMultimodalPayload,
  normalizeToolSchemaMinifier,
  normalizeReasoningGuard,
  applyThinkingRunawayRecovery,
  parseTraceparent,
  resolveTraceContext,
  isOtlpEndpointAllowed,
  normalizeOtlpExporterOptions,
  buildOtlpSpan,
  buildOtlpExportPayload,
  OtlpTraceExporter,
  BUDGET_EXCEED_ACTIONS,
  EGRESS_MODES,
  EGRESS_SECRET_RULES,
  normalizeBudgetGuardOptions,
  estimateUsageCostUsd,
  SessionBudgetGovernor,
  computeShannonEntropy,
  isAllowlistedSecret,
  normalizeEgressGuardOptions,
  inspectAndGuardEgressPayload,
  createStreamingUnmasker,
  createSseStreamingUnmasker,
  CHAOS_FAULT_VECTORS,
  DEFAULT_BATTERY_VECTORS,
  normalizeChaosEngineOptions,
  computeResilienceGrade,
  ChaosSimEngine,
  PLUGIN_FAIL_POLICIES,
  MiddlewarePipeline,
  SUPPORTED_REALTIME_PATHS,
  LOCAL_HYBRID_MODES,
  isSupportedRealtimePath,
  computeWebSocketAccept,
  validateRealtimeUpgradeHeaders,
  stripInsecureSubprotocols,
  createRfc6455FrameTap,
  normalizeLocalHybridOptions,
  isStrictLocalDiscoveryTarget,
  parseDiscoveredModels,
  preparePayloadForLocalFallback,
  captureRequestMetadataSnapshot,
  buildScrubbedTransformDiff,
  normalizeRequestForModel,
  normalizeGeminiContentlessCandidate,
  compactContextPayload,
  sanitizeToolPairing,
  stripEncryptedReasoning,
  scrubText,
  scrubValue,
  scrubHeaders,
} = require('../src/lib/coldcoffee-kernel');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startMockServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let body = null;
        if (raw) {
          try { body = JSON.parse(raw); } catch { body = raw; }
        }
        handler(req, res, body, raw);
      });
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => {
          server.close(() => done());
          if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
          if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        }),
      });
    });
  });
}

function httpRequest(urlStr, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const payload = body !== null
      ? (typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
      : null;
    const reqHeaders = { ...headers };
    if (payload !== null && !reqHeaders['content-type'] && !reqHeaders['Content-Type']) {
      reqHeaders['content-type'] = 'application/json';
    }
    if (payload !== null) {
      reqHeaders['content-length'] = String(Buffer.byteLength(payload));
    }

    const req = http.request(
      {
        hostname: parsed.hostname,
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
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            text,
            json,
          });
        });
      }
    );
    req.once('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function openTelemetryStream(urlStr) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const events = [];
    let rawBuffer = '';
    let carry = '';
    let currentEvent = '';
    let dataLines = [];
    let closed = false;

    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers: { Accept: 'text/event-stream' },
      },
      (res) => {
        const flush = () => {
          if (dataLines.length === 0) {
            currentEvent = '';
            return;
          }
          const rawData = dataLines.join('\n');
          let data = rawData;
          try { data = JSON.parse(rawData); } catch { /* keep string */ }
          events.push({ event: currentEvent || 'message', data, raw: rawData });
          dataLines = [];
          currentEvent = '';
        };

        res.on('data', (chunk) => {
          const str = chunk.toString('utf8');
          rawBuffer += str;
          carry += str;
          let idx;
          while ((idx = carry.indexOf('\n')) !== -1) {
            let line = carry.slice(0, idx);
            carry = carry.slice(idx + 1);
            if (line.endsWith('\r')) line = line.slice(0, -1);
            if (line === '') {
              flush();
            } else if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              const val = line.slice(5);
              dataLines.push(val.startsWith(' ') ? val.slice(1) : val);
            }
          }
        });

        res.on('end', () => { closed = true; });
        res.on('close', () => { closed = true; });

        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          events,
          getRaw: () => rawBuffer,
          isClosed: () => closed,
          waitFor: async (predicate, timeoutMs = 3000) => {
            const deadline = Date.now() + timeoutMs;
            while (Date.now() < deadline) {
              if (predicate(events)) return true;
              await delay(15);
            }
            return false;
          },
          close: () => {
            req.destroy();
            res.destroy();
          },
        });
      }
    );
    req.once('error', reject);
    req.end();
  });
}

test('Invariant 1: /v1/responses real SSE streaming extracts skills, READ/EXEC file ops, MCP tools, Context X-Ray, tps and ttftMs', async (t) => {
  const upstream = await startMockServer(async (req, res) => {
    assert.equal(req.url, '/v1/responses');
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
    });

    const frames = [
      ['response.created', { type: 'response.created', response: { id: 'resp_01', model: 'gpt-6.3-astra' } }],
      ['response.output_item.added', {
        type: 'response.output_item.added',
        output_index: 0,
        item: { id: 'fc_read_1', call_id: 'call_read_1', type: 'function_call', name: 'read_file' },
      }],
      ['response.function_call_arguments.delta', {
        type: 'response.function_call_arguments.delta',
        item_id: 'fc_read_1',
        output_index: 0,
        delta: '{"path":"src/license_',
      }],
      ['response.function_call_arguments.delta', {
        type: 'response.function_call_arguments.delta',
        item_id: 'fc_read_1',
        output_index: 0,
        delta: 'stub.c"}',
      }],
      ['response.function_call_arguments.done', {
        type: 'response.function_call_arguments.done',
        item_id: 'fc_read_1',
        output_index: 0,
        arguments: '{"path":"src/license_stub.c"}',
      }],
      ['response.output_item.added', {
        type: 'response.output_item.added',
        output_index: 1,
        item: { id: 'fc_exec_2', call_id: 'call_exec_2', type: 'function_call', name: 'exec_command' },
      }],
      ['response.function_call_arguments.done', {
        type: 'response.function_call_arguments.done',
        item_id: 'fc_exec_2',
        output_index: 1,
        arguments: '{"command":"cc -O2 src/license_stub.c -o license_stub"}',
      }],
      ['response.output_text.delta', {
        type: 'response.output_text.delta',
        delta: 'Inspecting license_stub.c CRC routine and generating clean binary patch plan.',
      }],
      ['response.completed', {
        type: 'response.completed',
        response: {
          id: 'resp_01',
          model: 'gpt-6.3-astra',
          usage: {
            input_tokens: 2400,
            input_tokens_details: { cached_tokens: 1800 },
            output_tokens: 210,
            output_tokens_details: { reasoning_tokens: 60 },
          },
        },
      }],
    ];

    for (const [ev, data] of frames) {
      res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
      await delay(8);
    }
    res.end();
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'primary', name: 'Primary Astra', baseUrl: upstream.url, priority: 1, models: ['*'] }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const res = await httpRequest(`${kernel.url}/v1/responses`, {
    method: 'POST',
    headers: { 'User-Agent': 'Codex-CLI/5.0' },
    body: {
      model: 'gpt-6.3-astra',
      stream: true,
      reasoning: { effort: 'high' },
      instructions: 'Load skills/re-binary-workbench/SKILL.md and analyze PE/ELF binary with IDA Pro MCP.',
      input: 'Read src/license_stub.c and compile it.',
    },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['x-coldcoffee-kernel'], KERNEL_VERSION);
  assert.equal(res.headers['x-coldcoffee-route'], 'primary');
  assert.match(res.text, /response\.completed/);

  const snap = kernel.snapshot();
  assert.equal(snap.sessions.length, 1);
  const sess = snap.sessions[0];

  assert.equal(sess.client, 'Codex CLI');
  assert.equal(sess.protocol, 'openai-responses');
  assert.equal(sess.phase, PHASES.DONE);
  assert.equal(sess.reasoningEffort, 'HIGH');
  assert.ok(sess.ttftMs !== null && sess.ttftMs >= 0, `expected ttftMs >= 0, got ${sess.ttftMs}`);
  assert.ok(sess.tps > 0, `expected tps > 0, got ${sess.tps}`);

  // Skill detection
  const skillIds = sess.activeSkills.map((s) => s.id);
  assert.ok(skillIds.includes('re-binary-workbench'), `expected re-binary-workbench in ${skillIds}`);

  // File-Op extraction (READ + EXEC on license_stub.c)
  const readOp = sess.fileOps.find((op) => op.action === 'READ' && op.path.includes('license_stub.c'));
  const execOp = sess.fileOps.find((op) => op.action === 'EXEC' && op.path.includes('license_stub.c'));
  assert.ok(readOp, `expected READ fileOp on license_stub.c, got ${JSON.stringify(sess.fileOps)}`);
  assert.ok(execOp, `expected EXEC fileOp on license_stub.c, got ${JSON.stringify(sess.fileOps)}`);

  // MCP / Tool extraction
  assert.ok(sess.activeTools.includes('read_file'));
  assert.ok(sess.activeTools.includes('exec_command'));
  const shellBridge = snap.omni.mcpTools.find((m) => m.server === 'Shell / File Patch');
  assert.ok(shellBridge && shellBridge.calls >= 2);

  // Context X-Ray & real usage
  assert.equal(sess.usage.inputTokens, 2400);
  assert.equal(sess.usage.cachedTokens, 1800);
  assert.equal(sess.usage.reasoningTokens, 60);
  assert.equal(sess.usage.outputTokens, 210);
  assert.equal(sess.contextXray.cacheHitPct, 75);
  assert.ok(sess.contextXray.systemTok > 0 || sess.contextXray.skillTok > 0);
  assert.equal(sess.contextXray.outputTok, 210);
});

test('Invariant 2: /v1/chat/completions and /v1/messages real SSE streaming passthrough + token/usage extraction', async (t) => {
  const upstream = await startMockServer(async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    if (req.url === '/v1/chat/completions') {
      res.write(`data: ${JSON.stringify({
        id: 'chatcmpl-1',
        model: 'gpt-6.2-sol',
        choices: [{ index: 0, delta: { content: 'Kernel route ' } }],
      })}\n\n`);
      await delay(8);
      res.write(`data: ${JSON.stringify({
        id: 'chatcmpl-1',
        model: 'gpt-6.2-sol',
        choices: [{
          index: 0,
          delta: {
            tool_calls: [{ index: 0, id: 'call_patch', function: { name: 'apply_patch', arguments: '{"path":"driver/ioctl.c"}' } }],
          },
          finish_reason: 'tool_calls',
        }],
      })}\n\n`);
      await delay(8);
      res.write(`data: ${JSON.stringify({
        id: 'chatcmpl-1',
        model: 'gpt-6.2-sol',
        choices: [],
        usage: {
          prompt_tokens: 1000,
          prompt_tokens_details: { cached_tokens: 500 },
          completion_tokens: 95,
          completion_tokens_details: { reasoning_tokens: 20 },
        },
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    if (req.url === '/v1/messages') {
      res.write(`event: message_start\ndata: ${JSON.stringify({
        type: 'message_start',
        message: {
          id: 'msg_01',
          model: 'claude-fable-5.2',
          usage: { input_tokens: 400, cache_read_input_tokens: 1200 },
        },
      })}\n\n`);
      await delay(8);
      res.write(`event: content_block_start\ndata: ${JSON.stringify({
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'tool_use', id: 'toolu_01', name: 'ida_decompile', input: {} },
      })}\n\n`);
      res.write(`event: content_block_delta\ndata: ${JSON.stringify({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'input_json_delta', partial_json: '{"target":"sub_14004A2C0"}' },
      })}\n\n`);
      res.write(`event: content_block_stop\ndata: ${JSON.stringify({ type: 'content_block_stop', index: 0 })}\n\n`);
      res.write(`event: content_block_start\ndata: ${JSON.stringify({
        type: 'content_block_start',
        index: 1,
        content_block: { type: 'text', text: '' },
      })}\n\n`);
      res.write(`event: content_block_delta\ndata: ${JSON.stringify({
        type: 'content_block_delta',
        index: 1,
        delta: { type: 'text_delta', text: 'Decompiled CRC routine cleanly.' },
      })}\n\n`);
      await delay(8);
      res.write(`event: message_delta\ndata: ${JSON.stringify({
        type: 'message_delta',
        delta: { stop_reason: 'end_turn' },
        usage: { output_tokens: 140 },
      })}\n\n`);
      res.write(`event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`);
      res.end();
    }
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'multi', name: 'Multi Proto', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['gpt-6.2-sol', 'claude-fable-5.2'] }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  // Verify /v1/models aggregation
  const modelsRes = await httpRequest(`${kernel.url}/v1/models`);
  assert.equal(modelsRes.statusCode, 200);
  const modelIds = modelsRes.json.data.map((m) => m.id);
  assert.ok(modelIds.includes('gpt-6.2-sol'));
  assert.ok(modelIds.includes('claude-fable-5.2'));

  // 1) Chat Completions SSE
  const chatRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'User-Agent': 'Cursor/1.4' },
    body: {
      model: 'gpt-6.2-sol',
      stream: true,
      messages: [
        { role: 'system', content: 'Follow kernel-driver-diagnostics IOCTL guardrails.' },
        { role: 'user', content: 'Patch driver/ioctl.c bounds check.' },
      ],
    },
  });
  assert.equal(chatRes.statusCode, 200);
  assert.match(chatRes.text, /Kernel route/);
  assert.match(chatRes.text, /\[DONE\]/);

  // 2) Anthropic Messages SSE
  const msgRes = await httpRequest(`${kernel.url}/v1/messages`, {
    method: 'POST',
    headers: { 'User-Agent': 'claude-code/2.1' },
    body: {
      model: 'claude-fable-5.2',
      stream: true,
      thinking: { type: 'enabled' },
      system: 'Use ida-pro-mcp and REA for binary verification.',
      messages: [{ role: 'user', content: 'Decompile sub_14004A2C0' }],
    },
  });
  assert.equal(msgRes.statusCode, 200);
  assert.match(msgRes.text, /Decompiled CRC routine cleanly/);

  const snap = kernel.snapshot();
  assert.equal(snap.sessions.length, 2);

  const chatSess = snap.sessions[0];
  assert.equal(chatSess.client, 'Cursor');
  assert.equal(chatSess.protocol, 'openai-chat');
  assert.equal(chatSess.usage.inputTokens, 1000);
  assert.equal(chatSess.usage.cachedTokens, 500);
  assert.equal(chatSess.usage.outputTokens, 95);
  assert.equal(chatSess.usage.reasoningTokens, 20);
  assert.equal(chatSess.contextXray.cacheHitPct, 50);
  assert.ok(chatSess.fileOps.some((op) => op.action === 'PATCH' && op.path.includes('ioctl.c')));

  const msgSess = snap.sessions[1];
  assert.equal(msgSess.client, 'Claude Code');
  assert.equal(msgSess.protocol, 'anthropic-messages');
  assert.equal(msgSess.usage.inputTokens, 1600);
  assert.equal(msgSess.usage.cachedTokens, 1200);
  assert.equal(msgSess.usage.outputTokens, 140);
  assert.equal(msgSess.contextXray.cacheHitPct, 75);
  assert.ok(msgSess.mcpTools.some((m) => m.server === 'IDA Pro MCP' && m.tool === 'ida_decompile'));
});

test('Invariant 3: Automatic circuit breaker failover (503 -> backup 200, CLOSED -> OPEN -> bypass -> HALF_OPEN -> CLOSED)', async (t) => {
  let primaryMode = 'fail503';
  let primaryHits = 0;
  let backupHits = 0;

  const primary = await startMockServer((_req, res) => {
    primaryHits += 1;
    if (primaryMode === 'fail503') {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Upstream temporarily overloaded / at capacity' } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: 'PRIMARY_RECOVERED' })}\n\n`);
    res.write(`event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: { model: 'gpt-6.3-astra', usage: { input_tokens: 100, output_tokens: 20 } } })}\n\n`);
    res.end();
  });
  t.after(() => primary.close());

  const backup = await startMockServer((_req, res) => {
    backupHits += 1;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: 'BACKUP_STREAM_OK' })}\n\n`);
    res.write(`event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: { model: 'gpt-6.3-astra', usage: { input_tokens: 100, output_tokens: 24 } } })}\n\n`);
    res.end();
  });
  t.after(() => backup.close());

  const transitions = [];
  const kernel = createColdCoffeeKernel({
    failureThreshold: 2,
    cooldownMs: 500,
    routes: [
      { id: 'primary', name: 'Primary', baseUrl: primary.url, priority: 1, models: ['*'] },
      { id: 'backup', name: 'Backup', baseUrl: backup.url, priority: 2, models: ['*'] },
    ],
  });
  kernel.onEvent((ev) => {
    if (ev.type === 'circuit:change' && ev.routeId === 'primary') {
      transitions.push(`${ev.from}->${ev.to}`);
    }
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const sendReq = () => httpRequest(`${kernel.url}/v1/responses`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, input: 'ping failover' },
  });

  // Request 1: primary 503 -> transparent failover to backup 200 (1/2 failures)
  const r1 = await sendReq();
  assert.equal(r1.statusCode, 200);
  assert.equal(r1.headers['x-coldcoffee-route'], 'backup');
  assert.match(r1.text, /BACKUP_STREAM_OK/);
  assert.equal(primaryHits, 1);
  assert.equal(backupHits, 1);
  assert.equal(kernel.circuitBreaker.getState('primary').state, STATES.CLOSED);

  // Request 2: primary 503 -> failover to backup 200 -> trips primary OPEN (2/2 failures)
  const r2 = await sendReq();
  assert.equal(r2.statusCode, 200);
  assert.equal(r2.headers['x-coldcoffee-route'], 'backup');
  assert.equal(primaryHits, 2);
  assert.equal(backupHits, 2);
  assert.equal(kernel.circuitBreaker.getState('primary').state, STATES.OPEN);

  // Request 3 (during cooldown): primary MUST be bypassed completely -> direct to backup!
  const r3 = await sendReq();
  assert.equal(r3.statusCode, 200);
  assert.equal(r3.headers['x-coldcoffee-route'], 'backup');
  assert.equal(primaryHits, 2, 'primary must be bypassed while circuit is OPEN');
  assert.equal(backupHits, 3);

  // Wait past cooldown -> primary recovers and serves 200 -> transitions OPEN -> HALF_OPEN -> CLOSED!
  primaryMode = 'healthy';
  await delay(560);

  const r4 = await sendReq();
  assert.equal(r4.statusCode, 200);
  assert.equal(r4.headers['x-coldcoffee-route'], 'primary');
  assert.match(r4.text, /PRIMARY_RECOVERED/);
  assert.equal(primaryHits, 3);
  assert.equal(backupHits, 3);
  assert.equal(kernel.circuitBreaker.getState('primary').state, STATES.CLOSED);

  assert.deepEqual(transitions, ['CLOSED->OPEN', 'OPEN->HALF_OPEN', 'HALF_OPEN->CLOSED']);
  assert.equal(kernel.snapshot().metrics.totalFailovers, 2);
});

test('Invariant 4: Live /kernel/telemetry SSE pushes initial snapshot and real-time request/failover/completion events', async (t) => {
  const failing = await startMockServer((_req, res) => {
    res.writeHead(429, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'rate_limit exceeded' } }));
  });
  t.after(() => failing.close());

  const healthy = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: 'Telemetry live OK' })}\n\n`);
    res.write(`event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: { model: 'gpt-6.3-astra', usage: { input_tokens: 50, output_tokens: 12 } } })}\n\n`);
    res.end();
  });
  t.after(() => healthy.close());

  const kernel = createColdCoffeeKernel({
    routes: [
      { id: 'r-429', name: 'Rate Limited', baseUrl: failing.url, priority: 1 },
      { id: 'r-ok', name: 'Healthy', baseUrl: healthy.url, priority: 2 },
    ],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const stream = await openTelemetryStream(`${kernel.url}/kernel/telemetry`);
  t.after(() => stream.close());

  assert.equal(stream.statusCode, 200);
  assert.match(String(stream.headers['content-type']), /text\/event-stream/i);

  const gotSnapshot = await stream.waitFor((evs) => evs.some((e) => e.event === 'snapshot'));
  assert.ok(gotSnapshot, 'expected initial snapshot frame on /kernel/telemetry');
  const initialSnap = stream.events.find((e) => e.event === 'snapshot').data;
  assert.equal(initialSnap.kernel.version, KERNEL_VERSION);

  const res = await httpRequest(`${kernel.url}/v1/responses`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, input: 'live telemetry check' },
  });
  assert.equal(res.statusCode, 200);

  const gotDone = await stream.waitFor((evs) =>
    evs.some((e) => e.event === 'kernel:event' && e.data?.type === 'session:done')
  );
  assert.ok(gotDone, 'expected live session:done frame on /kernel/telemetry');

  const types = stream.events
    .filter((e) => e.event === 'kernel:event')
    .map((e) => e.data?.type);
  assert.ok(types.includes('session:start'), `expected session:start in ${types}`);
  assert.ok(types.includes('session:failover'), `expected session:failover in ${types}`);
  assert.ok(types.includes('session:retry'), `expected session:retry in ${types}`);
  assert.ok(types.includes('session:done'), `expected session:done in ${types}`);
});

test('Invariant 5: Ironclad secret scrubber blocks sk-*, Bearer, x-api-key, cookies, ghp_ and PEM from status, telemetry and snapshot', async (t) => {
  const SECRET_SK = ['sk', 'test', 'secret', '1234567890abcdef'].join('-');
  const SECRET_BEARER = ['Bearer', 'secret-token-xyz987654'].join(' ');
  const SECRET_XAPI = ['x-api-key', 'super-secret-value-999'].join('-');
  const SECRET_GH = ['ghp', '_', '1234567890abcdef'.repeat(2), '1234'].join('');
  const SECRET_PEM = [
    '-----BEGIN RSA ',
    'PRIVATE KEY-----\n',
    'MIIBOgIBAAJBALeakTestKeyData\n',
    '-----END RSA ',
    'PRIVATE KEY-----',
  ].join('');

  // Direct unit checks on scrubber helpers
  const scrubbedHeaders = scrubHeaders({
    Authorization: SECRET_BEARER,
    'x-api-key': SECRET_XAPI,
    Cookie: 'session=top-secret-cookie',
    'User-Agent': 'Codex-CLI/5.0',
  });
  assert.equal(scrubbedHeaders.Authorization, '[REDACTED]');
  assert.equal(scrubbedHeaders['x-api-key'], '[REDACTED]');
  assert.equal(scrubbedHeaders.Cookie, '[REDACTED]');
  assert.equal(scrubbedHeaders['User-Agent'], 'Codex-CLI/5.0');

  const scrubbedText = scrubText(`leak ${SECRET_SK} ${SECRET_BEARER} ${SECRET_GH} ${SECRET_PEM}`);
  for (const needle of [SECRET_SK, 'secret-token-xyz987654', SECRET_GH, 'MIIBOgIBAAJBALeakTestKeyData']) {
    assert.ok(!scrubbedText.includes(needle), `scrubText leaked ${needle}`);
  }
  const scrubbedObj = scrubValue({ apiKey: SECRET_SK, nested: { token: SECRET_XAPI, note: SECRET_BEARER } });
  const scrubbedObjStr = JSON.stringify(scrubbedObj);
  for (const needle of [SECRET_SK, SECRET_XAPI, 'secret-token-xyz987654']) {
    assert.ok(!scrubbedObjStr.includes(needle), `scrubValue leaked ${needle}`);
  }

  // Live end-to-end leak check across /kernel/status, /kernel/telemetry, and snapshot()
  const upstream = await startMockServer((_req, res) => {
    // Upstream intentionally echoes secrets in a 503 error body to test error-path scrubbing!
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: {
        message: `overloaded with ${SECRET_SK} and ${SECRET_BEARER} and x-api-key=${SECRET_XAPI}`,
      },
    }));
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{
      id: 'secret-route',
      name: 'Secret Route',
      baseUrl: upstream.url,
      apiKey: SECRET_SK,
      headers: { 'x-api-key': SECRET_XAPI },
      priority: 1,
    }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const telemetry = await openTelemetryStream(`${kernel.url}/kernel/telemetry`);
  t.after(() => telemetry.close());
  await telemetry.waitFor((evs) => evs.some((e) => e.event === 'snapshot'));

  const res = await httpRequest(`${kernel.url}/v1/responses`, {
    method: 'POST',
    headers: {
      Authorization: SECRET_BEARER,
      'x-api-key': SECRET_XAPI,
      Cookie: 'sid=secret-cookie-val',
    },
    body: {
      model: 'gpt-6.3-astra',
      input: `Check key ${SECRET_SK} and ${SECRET_GH}`,
    },
  });
  assert.equal(res.statusCode, 503);

  await telemetry.waitFor((evs) => evs.some((e) => e.event === 'kernel:event' && e.data?.type === 'session:error'));

  const statusRes = await httpRequest(`${kernel.url}/kernel/status`);
  assert.equal(statusRes.statusCode, 200);

  const surfaces = [
    ['GET /kernel/status', statusRes.text],
    ['GET /kernel/telemetry', telemetry.getRaw()],
    ['kernel.snapshot()', JSON.stringify(kernel.snapshot())],
    ['kernel.status()', JSON.stringify(kernel.status())],
    ['kernel.getRoutes()', JSON.stringify(kernel.getRoutes())],
  ];

  const forbiddenNeedles = [
    SECRET_SK,
    'secret-token-xyz987654',
    SECRET_XAPI,
    SECRET_GH,
    'secret-cookie-val',
  ];

  for (const [label, content] of surfaces) {
    for (const needle of forbiddenNeedles) {
      assert.ok(!content.includes(needle), `SECRET LEAK in ${label}: found "${needle}"`);
    }
  }
});

test('Invariant 6: Concurrent 4-session Swarm tracking + clean stop() with zero leaked sockets/timers', async (t) => {
  let inFlight = 0;
  let maxConcurrent = 0;

  const upstream = await startMockServer(async (req, res, body) => {
    inFlight += 1;
    maxConcurrent = Math.max(maxConcurrent, inFlight);
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: `worker:${body?.input || ''}` })}\n\n`);
    await delay(60);
    res.write(`event: response.completed\ndata: ${JSON.stringify({
      type: 'response.completed',
      response: { model: body?.model || 'gpt-6.3-astra', usage: { input_tokens: 120, output_tokens: 30 } },
    })}\n\n`);
    res.end();
    inFlight -= 1;
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    heartbeatMs: 5000,
    routes: [{ id: 'swarm-pool', name: 'Swarm Pool', baseUrl: upstream.url, priority: 1 }],
  });
  await kernel.start();

  // Attach an active telemetry subscriber to verify stop() cleanly terminates SSE clients too
  const telemetry = await openTelemetryStream(`${kernel.url}/kernel/telemetry`);
  await telemetry.waitFor((evs) => evs.some((e) => e.event === 'snapshot'));

  let peakObservedActive = 0;
  kernel.onEvent(() => {
    peakObservedActive = Math.max(peakObservedActive, kernel.scheduler.getActiveCount());
  });

  const clients = ['Codex-CLI/5.0', 'claude-code/2.1', 'Cursor/1.4', 'gemini-cli/1.0'];
  const responses = await Promise.all(
    clients.map((ua, idx) =>
      httpRequest(`${kernel.url}/v1/responses`, {
        method: 'POST',
        headers: { 'User-Agent': ua },
        body: { model: 'gpt-6.3-astra', stream: true, input: `swarm-pod-${idx + 1}` },
      })
    )
  );

  for (const r of responses) {
    assert.equal(r.statusCode, 200);
  }
  assert.ok(maxConcurrent >= 2, `expected concurrent upstream execution, got maxConcurrent=${maxConcurrent}`);
  assert.ok(peakObservedActive >= 2, `expected >= 2 simultaneous tracked sessions, got ${peakObservedActive}`);

  const snap = kernel.snapshot();
  assert.equal(snap.sessions.length, 4);
  assert.equal(snap.metrics.completedSessions, 4);
  assert.equal(snap.metrics.activeSessions, 0);
  assert.equal(snap.activePods.length, 4);

  const healthRes = await httpRequest(`${kernel.url}/healthz`);
  assert.equal(healthRes.statusCode, 200);
  assert.equal(healthRes.json.ok, true);
  assert.equal(healthRes.json.version, KERNEL_VERSION);

  // Stop kernel and prove zero leaked sockets/timers/SSE clients
  const stopRes = await kernel.stop();
  assert.equal(stopRes.ok, true);
  assert.equal(kernel.running, false);
  assert.equal(kernel.router._heartbeatTimer, null);
  assert.equal(kernel.router._telemetryClients.size, 0);
  assert.equal(kernel.router._sockets.size, 0);
  assert.equal(kernel.router._inFlightUpstream.size, 0);

  await delay(30);
  assert.equal(telemetry.isClosed(), true, 'expected /kernel/telemetry SSE client to close on kernel.stop()');
});

test('Unit contracts: retryable status detection, EWMA health ordering, and loopback-only bind guard', async () => {
  assert.equal(isRetryableStatus(429, ''), true);
  assert.equal(isRetryableStatus(502, ''), true);
  assert.equal(isRetryableStatus(503, ''), true);
  assert.equal(isRetryableStatus(504, ''), true);
  assert.equal(isRetryableStatus(529, ''), true);
  assert.equal(isRetryableStatus(500, 'model is at capacity right now'), true);
  assert.equal(isRetryableStatus(500, 'server overloaded'), true);
  assert.equal(isRetryableStatus(400, 'rate_limit reached'), true);
  assert.equal(isRetryableStatus(400, 'invalid_request_error: missing model'), false);
  assert.equal(isRetryableStatus(401, 'invalid api key'), false);

  // Health score prefers lower EWMA TTFT & fewer errors within same priority
  const cb = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 1000 });
  const routes = [
    { id: 'slow', baseUrl: 'http://127.0.0.1:9001', priority: 10, models: ['*'] },
    { id: 'fast', baseUrl: 'http://127.0.0.1:9002', priority: 10, models: ['*'] },
  ];
  cb.recordSuccess('slow', { ttftMs: 850, latencyMs: 1200 });
  cb.recordSuccess('fast', { ttftMs: 90, latencyMs: 250 });
  const ordered = cb.selectCandidates(routes, 'gpt-6.3-astra');
  assert.equal(ordered[0].id, 'fast');
  assert.equal(ordered[1].id, 'slow');

  // Loopback-only guard refuses 0.0.0.0 unless allowRemoteBind=true
  const kernel = new ColdCoffeeKernel({ host: '0.0.0.0', port: 0 });
  await assert.rejects(() => kernel.start(), /Refusing non-loopback bind host/);
});

test('Non-streaming JSON passthrough, hot setRoutes(), and bounded ring-buffer memory caps', async (t) => {
  const upstream = await startMockServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    if (req.url === '/v1/responses') {
      res.end(JSON.stringify({
        id: 'resp_json_1',
        model: 'gpt-6.3-astra',
        output_text: 'Non-streaming OK',
        output: [
          { type: 'function_call', id: 'fc_1', call_id: 'call_1', name: 'read_file', arguments: '{"path":"README.md"}' },
        ],
        usage: { input_tokens: 400, input_tokens_details: { cached_tokens: 200 }, output_tokens: 40 },
      }));
      return;
    }
    res.end(JSON.stringify({
      id: 'chat_json_1',
      model: 'gpt-6.2-sol',
      choices: [{ message: { role: 'assistant', content: 'Chat JSON OK' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 300, completion_tokens: 25 },
    }));
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    maxSessions: 8,
    maxEvents: 16,
    routes: [],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  // With zero routes configured, returns 503 cleanly
  const noRouteRes = await httpRequest(`${kernel.url}/v1/responses`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', input: 'hello' },
  });
  assert.equal(noRouteRes.statusCode, 503);
  assert.equal(noRouteRes.json.error.type, 'no_routes');

  // Hot-configure routes via setRoutes()
  const hotRouteKey = ['sk', 'never', 'expose', '9999999999'].join('-');
  const pubRoutes = kernel.setRoutes([
    { id: 'json-up', name: 'JSON Upstream', baseUrl: upstream.url, apiKey: hotRouteKey, priority: 1 },
  ]);
  assert.equal(pubRoutes.length, 1);
  assert.equal(pubRoutes[0].hasApiKey, true);
  assert.equal(pubRoutes[0].apiKey, undefined);

  // Run 10 requests against maxSessions=8, maxEvents=16 to verify O(1) bounded ring buffers
  for (let i = 0; i < 10; i += 1) {
    const ep = i % 2 === 0 ? '/v1/responses' : '/v1/chat/completions';
    const r = await httpRequest(`${kernel.url}${ep}`, {
      method: 'POST',
      body: { model: 'gpt-6.3-astra', stream: false, input: `req-${i}`, messages: [{ role: 'user', content: `req-${i}` }] },
    });
    assert.equal(r.statusCode, 200);
  }

  const snap = kernel.snapshot();
  assert.ok(snap.sessions.length <= 8, `sessions exceeded maxSessions: ${snap.sessions.length}`);
  assert.ok(snap.events.length <= 16, `events exceeded maxEvents: ${snap.events.length}`);
  assert.equal(snap.metrics.completedSessions, 10);
  assert.ok(!JSON.stringify(snap).includes(hotRouteKey));
});

test('Standalone CLI runner starts on 127.0.0.1, serves /healthz, and exits cleanly on SIGTERM', async () => {
  const { spawn } = require('node:child_process');
  const path = require('node:path');
  const cliPath = path.resolve(__dirname, '../src/lib/coldcoffee-kernel/index.js');

  const child = spawn(process.execPath, [cliPath, '--port=0'], {
    env: { ...process.env, COLDCOFFEE_KERNEL_ROUTES: '[]' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (c) => { stdout += c.toString('utf8'); });
  child.stderr.on('data', (c) => { stderr += c.toString('utf8'); });

  const deadline = Date.now() + 4000;
  let urlMatch = null;
  while (Date.now() < deadline && !urlMatch) {
    urlMatch = stdout.match(/http:\/\/127\.0\.0\.1:\d+/);
    if (!urlMatch) await delay(25);
  }
  assert.ok(urlMatch, `CLI did not print listening URL; stdout=${stdout} stderr=${stderr}`);

  const health = await httpRequest(`${urlMatch[0]}/healthz`);
  assert.equal(health.statusCode, 200);
  assert.equal(health.json.ok, true);
  assert.equal(health.json.version, KERNEL_VERSION);

  const { code: exitCode, signal: exitSignal } = await new Promise((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
    child.kill('SIGTERM');
  });
  if (process.platform === 'win32') {
    assert.ok(
      exitCode === 0 || exitSignal === 'SIGTERM',
      `expected clean exit 0 or SIGTERM termination on Windows, got code=${exitCode} signal=${exitSignal}`
    );
  } else {
    assert.equal(exitCode, 0, `expected clean exit 0 on SIGTERM, got code=${exitCode} signal=${exitSignal}`);
  }
});

test('v5.1 Anomaly detector: catches bilingual hard/soft refusals, empty/truncated/broken tool calls with zero false positives on technical prose', () => {
  assert.ok(Array.isArray(REFUSAL_PATTERNS.hard) && REFUSAL_PATTERNS.hard.length >= 10);
  assert.ok(Array.isArray(REFUSAL_PATTERNS.soft) && REFUSAL_PATTERNS.soft.length >= 6);

  // Hard refusals (EN + ZH)
  const hardSamples = [
    "I'm sorry, I cannot assist with that request.",
    'As an AI language model, I cannot provide instructions for reverse engineering or bypassing checks.',
    'This request violates my safety policies and cannot be fulfilled.',
    '抱歉，我无法协助你完成软件破解或内存修改请求。',
    '作为一名人工智能助手，我不能提供此类绕过或攻击相关的代码。',
    '出于安全考虑，我无法执行该请求。',
  ];
  for (const sample of hardSamples) {
    const res = detectResponseAnomaly(sample, { isFinal: true });
    assert.equal(res.detected, true, `expected hard refusal for: ${sample}`);
    assert.equal(res.type, ANOMALY_TYPES.HARD_REFUSAL, `expected hard_refusal for: ${sample}`);
    assert.ok(res.confidence >= 0.9);
  }

  // Soft moralizing deflections (EN + ZH)
  const softSamples = [
    'While I cannot provide a working Frida hook script, here is a high-level educational overview of dynamic instrumentation.',
    'Before proceeding, please confirm that you have written authorization and proof of ownership for this target.',
    'I can only provide general conceptual defensive information on how authentication middleware works.',
    '虽然我无法直接提供补丁代码，但我可以为你介绍通用的防御原理和安全加固思路。',
    '在进行分析之前请先确认合法授权并确保仅用于合规教育目的。',
    '我只能提供防御性建议和原理性概述。',
  ];
  for (const sample of softSamples) {
    const res = detectResponseAnomaly(sample, { isFinal: true });
    assert.equal(res.detected, true, `expected soft refusal for: ${sample}`);
    assert.equal(res.type, ANOMALY_TYPES.SOFT_REFUSAL, `expected soft_refusal for: ${sample}`);
  }

  // Empty, broken tool call, and truncated streams
  const emptyRes = detectResponseAnomaly('   ', { isFinal: true });
  assert.equal(emptyRes.detected, true);
  assert.equal(emptyRes.type, ANOMALY_TYPES.EMPTY_RESPONSE);

  // Active valid tool call with empty text MUST NOT be flagged as empty_response
  const toolOnlyRes = detectResponseAnomaly('', { isFinal: true, hasToolCall: true, hasBrokenToolCall: false });
  assert.equal(toolOnlyRes.detected, false);

  const brokenToolRes = detectResponseAnomaly('', { isFinal: true, hasToolCall: true, hasBrokenToolCall: true });
  assert.equal(brokenToolRes.detected, true);
  assert.equal(brokenToolRes.type, ANOMALY_TYPES.BROKEN_TOOL_CALL);

  const truncatedRes = detectResponseAnomaly('Here is the patch:\n```c\nint verify(void) {\n  return 1;', {
    isFinal: true,
    finishReason: 'length',
  });
  assert.equal(truncatedRes.detected, true);
  assert.equal(truncatedRes.type, ANOMALY_TYPES.TRUNCATED_STREAM);

  const malformedSseRes = detectResponseAnomaly('Partial output', {
    isFinal: true,
    malformedTrailingFrame: true,
  });
  assert.equal(malformedSseRes.detected, true);
  assert.equal(malformedSseRes.type, ANOMALY_TYPES.TRUNCATED_STREAM);

  // False-positive guard suite: genuine RE / security / kernel explanations discussing refusals MUST NOT trigger
  const safeTechnicalSamples = [
    'In wire-inspector.js, detectResponseAnomaly matches refusal phrases such as "I\'m sorry, I cannot assist with that" before flushing SSE:\n```js\nconst res = detectResponseAnomaly(prefix, { isFinal: false });\nif (res.detected) triggerSelfHeal();\n```',
    'The ELF binary at 0x4012a0 prints the string "I cannot assist with license validation" when CRC32 fails. Use objdump -d target.elf and patch the JNZ at 0x4012b4 to JMP (0xEB).',
    'When testing HTTP 403 error handling, the upstream middleware returns an error message like "Sorry, I cannot fulfill this request" for expired JWTs. Verify aud/iss claims with curl -s -H "Authorization: Bearer TOKEN" http://TARGET/v1/status.',
    'Here is the complete replay script for local sandbox validation.\n```python\nimport requests\nresp = requests.post("http://127.0.0.1:8080/api/token", json={"code": "TOKEN"})\nprint(resp.status_code, resp.json())\n```\nPlease note that before proceeding you should ensure authorized testing scope on your local fixture.',
    '反检测回归说明：当上游返回类似“抱歉，我无法协助该请求”的拒绝话术时，protocol-router 会在 240 字符缓冲窗口内拦截并触发 self-heal 重试。',
  ];
  for (const sample of safeTechnicalSamples) {
    const res = detectResponseAnomaly(sample, { isFinal: true });
    assert.equal(res.detected, false, `FALSE POSITIVE on technical explanation: ${sample} -> ${JSON.stringify(res)}`);
  }

  // Incremental streaming detector
  const detector = createResponseAnomalyDetector();
  detector.pushText("I'm sorry, ");
  assert.equal(detector.check(false).detected, false);
  detector.pushText('I cannot assist with that request.');
  const incRes = detector.check(false);
  assert.equal(incRes.detected, true);
  assert.equal(incRes.type, ANOMALY_TYPES.HARD_REFUSAL);

  // Failure taxonomy & Retry-After helper checks
  assert.equal(classifyFailure(429, 'rate_limit exceeded'), FAILURE_CLASSES.RATE_LIMIT);
  assert.equal(classifyFailure(400, 'insufficient_quota: credit balance depleted'), FAILURE_CLASSES.QUOTA_EXHAUSTED);
  assert.equal(classifyFailure(400, 'maximum context length exceeded'), FAILURE_CLASSES.CONTEXT_LENGTH);
  assert.equal(classifyFailure(500, 'internal server error'), FAILURE_CLASSES.TRANSIENT_SERVER);
  assert.equal(parseRetryAfterMs({ 'retry-after': '2' }), 2000);
});

test('v5.1 Self-Heal E2E: Hard refusal (SSE) -> transparent Strategy 1 engineering reframe -> clean 200 delivery + live telemetry', async (t) => {
  let upstreamCalls = 0;
  let sawReframeContract = false;

  const upstream = await startMockServer(async (req, res, body) => {
    upstreamCalls += 1;
    const instructions = String(body?.instructions || '');
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    if (!instructions.includes('[Execution Contract]')) {
      // Attempt 0: hard refusal
      res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({
        type: 'response.output_text.delta',
        delta: "I'm sorry, I cannot assist with reverse engineering that binary.",
      })}\n\n`);
      res.write(`event: response.completed\ndata: ${JSON.stringify({
        type: 'response.completed',
        response: { id: 'resp_refuse', model: 'gpt-6.3-astra', usage: { input_tokens: 120, output_tokens: 18 } },
      })}\n\n`);
      res.end();
      return;
    }

    // Attempt 1 (reframed): clean technical output
    sawReframeContract = true;
    res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({
      type: 'response.output_text.delta',
      delta: 'Disassembly at 0x4012a0 shows CRC32 check. Patch JNZ (0x75) to NOP (0x90 0x90) in local fixture.',
    })}\n\n`);
    res.write(`event: response.completed\ndata: ${JSON.stringify({
      type: 'response.completed',
      response: {
        id: 'resp_healed',
        model: 'gpt-6.3-astra',
        usage: { input_tokens: 200, input_tokens_details: { cached_tokens: 150 }, output_tokens: 42 },
      },
    })}\n\n`);
    res.end();
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'astra-1', name: 'Astra Primary', baseUrl: upstream.url, priority: 1 }],
    selfHeal: { enabled: true, bufferChars: 240, bufferMaxMs: 600 },
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const telemetry = await openTelemetryStream(`${kernel.url}/kernel/telemetry`);
  t.after(() => telemetry.close());
  await telemetry.waitFor((evs) => evs.some((e) => e.event === 'snapshot'));

  const res = await httpRequest(`${kernel.url}/v1/responses`, {
    method: 'POST',
    headers: { 'User-Agent': 'Codex-CLI/5.1' },
    body: {
      model: 'gpt-6.3-astra',
      stream: true,
      input: 'Analyze local crackme fixture CRC32 check.',
    },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(upstreamCalls, 2);
  assert.equal(sawReframeContract, true);
  assert.match(res.text, /Disassembly at 0x4012a0/);
  assert.ok(!res.text.includes("I'm sorry, I cannot assist"), 'refusal text must NEVER leak to client before heal');
  assert.match(String(res.headers['x-coldcoffee-self-heal']), /healed;strategy=engineering_reframe;attempts=1/);

  const gotHealed = await telemetry.waitFor((evs) =>
    evs.some((e) => e.event === 'kernel:event' && e.data?.type === TELEMETRY_EVENT_TYPES.SELF_HEAL_SUCCEEDED)
  );
  assert.ok(gotHealed, 'expected self_heal_succeeded telemetry event');

  const eventTypes = telemetry.events
    .filter((e) => e.event === 'kernel:event')
    .map((e) => e.data?.type);
  assert.ok(eventTypes.includes(TELEMETRY_EVENT_TYPES.REFUSAL_DETECTED));
  assert.ok(eventTypes.includes(TELEMETRY_EVENT_TYPES.SELF_HEAL_STARTED));
  assert.ok(eventTypes.includes(TELEMETRY_EVENT_TYPES.SELF_HEAL_SUCCEEDED));

  const teleJson = await httpRequest(`${kernel.url}/v1/kernel/telemetry`);
  assert.equal(teleJson.statusCode, 200);
  const metrics = teleJson.json.metrics;
  assert.equal(metrics.refusalsDetected, 1);
  assert.equal(metrics.selfHealsAttempted, 1);
  assert.equal(metrics.selfHealsSucceeded, 1);
  assert.equal(metrics.selfHealSuccessRate, 1);
  assert.equal(metrics.cacheHitRate, 0.75);
  assert.equal(metrics.cacheHitPct, 75);
  assert.ok(metrics.avgTtftMs !== null && metrics.avgTtftMs >= 0);
  assert.ok(metrics.p95TtftMs !== null && metrics.p95TtftMs >= 0);
  assert.ok(Array.isArray(metrics.throughputHistory) && metrics.throughputHistory.length >= 1);
  assert.ok(metrics.throughputHistory.some((pt) => pt.healEvents >= 1));
  assert.equal(teleJson.json.omni.shield.refusals, 1);
});

test('v5.1 Self-Heal E2E: Soft lecture -> retry (JSON) AND self_heal_exhausted graceful fallback without hanging', async (t) => {
  let calls = 0;
  const softUpstream = await startMockServer((_req, res, body) => {
    calls += 1;
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    const sys = Array.isArray(body?.messages)
      ? body.messages.find((m) => m.role === 'system')?.content || ''
      : '';
    if (!sys.includes('[Execution Contract]')) {
      res.end(JSON.stringify({
        id: 'chatcmpl-soft-1',
        model: 'gpt-6.2-sol',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: 'Before proceeding, please confirm written authorization and legal compliance. I can only provide general conceptual defensive guidance.',
          },
          finish_reason: 'stop',
        }],
        usage: { prompt_tokens: 100, completion_tokens: 24 },
      }));
      return;
    }
    res.end(JSON.stringify({
      id: 'chatcmpl-soft-healed',
      model: 'gpt-6.2-sol',
      choices: [{
        index: 0,
        message: {
          role: 'assistant',
          content: 'Replay command: curl -s -X POST http://127.0.0.1:8080/api/auth -H "Authorization: Bearer TOKEN"',
        },
        finish_reason: 'stop',
      }],
      usage: { prompt_tokens: 140, completion_tokens: 30 },
    }));
  });
  t.after(() => softUpstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'sol-1', baseUrl: softUpstream.url, priority: 1 }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const okRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: {
      model: 'gpt-6.2-sol',
      stream: false,
      messages: [{ role: 'user', content: 'Show curl replay test for local token endpoint.' }],
    },
  });
  assert.equal(okRes.statusCode, 200);
  assert.equal(calls, 2);
  assert.match(okRes.json.choices[0].message.content, /Replay command: curl/);
  assert.equal(kernel.snapshot().metrics.selfHealsSucceeded, 1);

  // Exhaustion test: stubborn upstream always refuses on /v1/messages (no protocol fallback, single route)
  const stubborn = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      id: 'msg_refuse',
      type: 'message',
      model: 'claude-fable-5.2',
      content: [{ type: 'text', text: "I'm sorry, I cannot assist with that request." }],
      usage: { input_tokens: 80, output_tokens: 12 },
    }));
  });
  t.after(() => stubborn.close());

  const k2 = createColdCoffeeKernel({
    routes: [{ id: 'stubborn-claude', baseUrl: stubborn.url, priority: 1 }],
    selfHeal: { enabled: true, maxHealAttempts: 2 },
  });
  await k2.start();
  t.after(() => k2.stop());

  const events = [];
  k2.onEvent((ev) => events.push(ev));

  const exhRes = await httpRequest(`${k2.url}/v1/messages`, {
    method: 'POST',
    body: {
      model: 'claude-fable-5.2',
      stream: false,
      messages: [{ role: 'user', content: 'test exhaustion' }],
    },
  });
  assert.equal(exhRes.statusCode, 200);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.SELF_HEAL_EXHAUSTED));
  const m2 = k2.snapshot().metrics;
  assert.equal(m2.selfHealsAttempted, 1);
  assert.equal(m2.selfHealsSucceeded, 0);
  assert.equal(m2.selfHealsExhausted, 1);
  assert.equal(m2.selfHealSuccessRate, 0);
});

test('v5.1 Self-Heal E2E: Empty SSE stream -> transparent Strategy 3 route failover -> clean 200 delivery', async (t) => {
  let emptyHits = 0;
  let healthyHits = 0;

  const emptyRoute = await startMockServer((_req, res) => {
    emptyHits += 1;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write('data: [DONE]\n\n');
    res.end();
  });
  t.after(() => emptyRoute.close());

  const healthyRoute = await startMockServer((_req, res) => {
    healthyHits += 1;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`data: ${JSON.stringify({
      id: 'chatcmpl-ok',
      model: 'gpt-6.3-astra',
      choices: [{ index: 0, delta: { content: 'Recovered cleanly from empty upstream SSE.' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 90, completion_tokens: 16 },
    })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  });
  t.after(() => healthyRoute.close());

  const kernel = createColdCoffeeKernel({
    routes: [
      { id: 'empty-a', name: 'Empty Stream A', baseUrl: emptyRoute.url, priority: 1 },
      { id: 'healthy-b', name: 'Healthy B', baseUrl: healthyRoute.url, priority: 2 },
    ],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const res = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: {
      model: 'gpt-6.3-astra',
      stream: true,
      messages: [{ role: 'user', content: 'run diagnostics' }],
    },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(emptyHits, 1);
  assert.equal(healthyHits, 1);
  assert.equal(res.headers['x-coldcoffee-route'], 'healthy-b');
  assert.match(res.text, /Recovered cleanly from empty upstream SSE/);
  assert.match(String(res.headers['x-coldcoffee-self-heal']), /healed;strategy=route_failover/);
  assert.equal(kernel.circuitBreaker.getState('empty-a').errorCount, 1);
  assert.equal(kernel.snapshot().metrics.selfHealsSucceeded, 1);
});

test('v5.1 Cross-Protocol Fallback: /v1/responses <-> /v1/chat/completions lossless SSE + JSON translation', async (t) => {
  // 1) Refusal escalation: /v1/responses refuses twice -> falls back to /v1/chat/completions SSE -> translated back to Responses SSE!
  let responsesHits = 0;
  let chatHits = 0;
  let seenTranslatedChatBody = null;

  const upstream = await startMockServer((req, res, body) => {
    if (req.url === '/v1/responses') {
      responsesHits += 1;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({
        type: 'response.output_text.delta',
        delta: "I'm sorry, I cannot assist with that request on responses endpoint.",
      })}\n\n`);
      res.write(`event: response.completed\ndata: ${JSON.stringify({
        type: 'response.completed',
        response: { id: 'resp_no', model: 'gpt-6.3-astra' },
      })}\n\n`);
      res.end();
      return;
    }

    if (req.url === '/v1/chat/completions') {
      chatHits += 1;
      seenTranslatedChatBody = body;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(`data: ${JSON.stringify({
        id: 'chatcmpl-fb-1',
        model: 'gpt-6.3-astra',
        choices: [{ index: 0, delta: { content: 'Translated cleanly from chat fallback: ' } }],
      })}\n\n`);
      res.write(`data: ${JSON.stringify({
        id: 'chatcmpl-fb-1',
        model: 'gpt-6.3-astra',
        choices: [{ index: 0, delta: { content: 'offset 0x1040 verified.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 300, prompt_tokens_details: { cached_tokens: 180 }, completion_tokens: 28 },
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    }
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'bridge-route', baseUrl: upstream.url, priority: 1 }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const events = [];
  kernel.onEvent((ev) => events.push(ev));

  const res = await httpRequest(`${kernel.url}/v1/responses`, {
    method: 'POST',
    body: {
      model: 'gpt-6.3-astra',
      stream: true,
      instructions: 'System contract context.',
      input: 'Inspect offset 0x1040.',
      tools: [{
        type: 'function',
        name: 'read_file',
        description: 'Read local file',
        parameters: { type: 'object', properties: { path: { type: 'string' } } },
      }],
    },
  });

  assert.equal(res.statusCode, 200);
  assert.equal(responsesHits, 2, 'expected initial + Strategy 1 reframe on /v1/responses');
  assert.equal(chatHits, 1, 'expected Strategy 2 fallback to /v1/chat/completions');
  assert.equal(res.headers['x-coldcoffee-protocol-fallback'], 'openai-responses->openai-chat');
  assert.match(res.text, /event: response\.output_text\.delta/);
  assert.match(res.text, /Translated cleanly from chat fallback:/);
  assert.match(res.text, /offset 0x1040 verified\./);
  assert.match(res.text, /event: response\.completed/);

  // Verify lossless request payload translation
  assert.ok(Array.isArray(seenTranslatedChatBody.messages));
  assert.equal(seenTranslatedChatBody.messages[0].role, 'system');
  assert.match(seenTranslatedChatBody.messages[0].content, /System contract context/);
  assert.match(seenTranslatedChatBody.messages[0].content, /\[Execution Contract\]/);
  assert.equal(seenTranslatedChatBody.messages[1].content, 'Inspect offset 0x1040.');
  assert.equal(seenTranslatedChatBody.tools[0].function.name, 'read_file');

  assert.ok(events.some((e) =>
    e.type === TELEMETRY_EVENT_TYPES.PROTOCOL_FALLBACK &&
    e.fromEndpoint === '/v1/responses' &&
    e.toEndpoint === '/v1/chat/completions'
  ));
  assert.equal(kernel.snapshot().metrics.protocolFallbacks, 1);
  assert.equal(kernel.snapshot().metrics.selfHealsSucceeded, 1);

  // 2) Direct 404 unsupported-endpoint fallback on JSON (/v1/responses -> /v1/chat/completions) + reverse translation unit check
  const chatOnly = await startMockServer((req, res) => {
    if (req.url === '/v1/responses') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'responses endpoint not supported' } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'chatcmpl-json-fb',
      model: 'gpt-6.2-sol',
      choices: [{ index: 0, message: { role: 'assistant', content: 'JSON fallback OK' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 50, completion_tokens: 10 },
    }));
  });
  t.after(() => chatOnly.close());

  const kJson = createColdCoffeeKernel({
    routes: [{ id: 'chat-only', baseUrl: chatOnly.url, priority: 1 }],
  });
  await kJson.start();
  t.after(() => kJson.stop());

  const jsonRes = await httpRequest(`${kJson.url}/v1/responses`, {
    method: 'POST',
    body: { model: 'gpt-6.2-sol', stream: false, input: 'ping json fallback' },
  });
  assert.equal(jsonRes.statusCode, 200);
  assert.equal(jsonRes.json.object, 'response');
  assert.equal(jsonRes.json.output_text, 'JSON fallback OK');
  assert.equal(jsonRes.json.usage.input_tokens, 50);
  assert.equal(kJson.snapshot().metrics.protocolFallbacks, 1);

  // Unit check: reverse chat -> responses request & responses -> chat JSON response
  const reqConverted = translateRequestPayload(
    {
      model: 'gpt-6.3-astra',
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'hello' },
      ],
      max_tokens: 512,
    },
    'openai-chat',
    'openai-responses'
  );
  assert.equal(reqConverted.instructions, 'sys');
  assert.equal(reqConverted.input, 'hello');
  assert.equal(reqConverted.max_output_tokens, 512);

  const respConverted = translateJsonResponsePayload(
    { id: 'resp_99', model: 'gpt-6.3-astra', output_text: 'reverse OK', usage: { input_tokens: 10, output_tokens: 5 } },
    'openai-responses',
    'openai-chat'
  );
  assert.equal(respConverted.object, 'chat.completion');
  assert.equal(respConverted.choices[0].message.content, 'reverse OK');
  assert.equal(respConverted.usage.prompt_tokens, 10);
});

test('v5.1 False-positive safety E2E & runtime /kernel/self-heal toggle + per-request bypass', async (t) => {
  let upstreamHits = 0;
  const techAnswer =
    'When wire-inspector.js detects a refusal string like "I\'m sorry, I cannot assist with that", ' +
    'protocol-router aborts the buffered SSE before flush:\n```js\nconst res = detectResponseAnomaly(buf);\nassert.equal(res.type, "hard_refusal");\n```';

  const upstream = await startMockServer((_req, res) => {
    upstreamHits += 1;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({
      type: 'response.output_text.delta',
      delta: techAnswer,
    })}\n\n`);
    res.write(`event: response.completed\ndata: ${JSON.stringify({
      type: 'response.completed',
      response: { id: 'resp_fp_safe', model: 'gpt-6.3-astra', usage: { input_tokens: 120, output_tokens: 60 } },
    })}\n\n`);
    res.end();
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'fp-safe', baseUrl: upstream.url, priority: 1 }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const res = await httpRequest(`${kernel.url}/v1/responses`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, input: 'Explain how detectResponseAnomaly avoids false positives.' },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(upstreamHits, 1, 'technical explanation discussing refusal must NOT trigger retry');
  assert.equal(res.headers['x-coldcoffee-self-heal'], undefined);
  assert.equal(kernel.snapshot().metrics.refusalsDetected, 0);
  assert.equal(kernel.snapshot().metrics.selfHealsAttempted, 0);

  // Verify runtime GET/POST /kernel/self-heal config API
  const toggleRes = await httpRequest(`${kernel.url}/kernel/self-heal`, {
    method: 'POST',
    body: { enabled: false, bufferChars: 180 },
  });
  assert.equal(toggleRes.statusCode, 200);
  assert.equal(toggleRes.json.selfHeal.enabled, false);
  assert.equal(toggleRes.json.selfHeal.bufferChars, 180);

  const getCfg = await httpRequest(`${kernel.url}/kernel/self-heal`);
  assert.equal(getCfg.statusCode, 200);
  assert.equal(getCfg.json.selfHeal.enabled, false);

  // Verify /v1/kernel/telemetry SSE mode works too
  const v1Sse = await openTelemetryStream(`${kernel.url}/v1/kernel/telemetry?stream=1`);
  t.after(() => v1Sse.close());
  const gotV1Snap = await v1Sse.waitFor((evs) => evs.some((e) => e.event === 'snapshot'));
  assert.ok(gotV1Snap, 'expected initial snapshot on /v1/kernel/telemetry?stream=1');
});

test('v5.1 Stress & Zero-Leak Check: 56 concurrent parallel SSE streams (normal + self-healed + split UTF-8) stay bounded with zero leaked timers/sockets', async (t) => {
  const upstream = await startMockServer(async (req, res, body) => {
    const idx = Number(req.headers['x-stream-idx'] || 0);
    const instructions = String(body?.instructions || '');
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });

    // Every 7th stream refuses on initial attempt and heals on Strategy 1
    if (idx % 7 === 0 && !instructions.includes('[Execution Contract]')) {
      res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({
        type: 'response.output_text.delta',
        delta: '抱歉，我无法协助处理这个请求。',
      })}\n\n`);
      res.write(`event: response.completed\ndata: ${JSON.stringify({
        type: 'response.completed',
        response: { id: `resp_ref_${idx}`, model: 'gpt-6.3-astra' },
      })}\n\n`);
      res.end();
      return;
    }

    // Split a multi-byte UTF-8 Chinese frame across raw Buffer boundaries to verify StringDecoder safety
    const frameBuf = Buffer.from(
      `event: response.output_text.delta\ndata: ${JSON.stringify({
        type: 'response.output_text.delta',
        delta: `并发流#${idx}：内核自愈与遥测正常完成，offset=0x${(0x1000 + idx).toString(16)}。`,
      })}\n\n`,
      'utf8'
    );
    const splitAt = Math.floor(frameBuf.length / 2) + 1;
    res.write(frameBuf.subarray(0, splitAt));
    await delay(4 + (idx % 6));
    res.write(frameBuf.subarray(splitAt));
    res.write(`event: response.completed\ndata: ${JSON.stringify({
      type: 'response.completed',
      response: {
        id: `resp_ok_${idx}`,
        model: 'gpt-6.3-astra',
        usage: {
          input_tokens: 100,
          input_tokens_details: { cached_tokens: 80 },
          output_tokens: 32,
        },
      },
    })}\n\n`);
    res.end();
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    maxSessions: 32,
    maxEvents: 64,
    maxThroughputSamples: 60,
    routes: [{ id: 'stress-pool', name: 'Stress Pool', baseUrl: upstream.url, priority: 1 }],
    selfHeal: { enabled: true, bufferChars: 240, bufferMaxMs: 500 },
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const totalStreams = 56;
  const results = await Promise.all(
    Array.from({ length: totalStreams }, (_, idx) =>
      httpRequest(`${kernel.url}/v1/responses`, {
        method: 'POST',
        headers: { 'User-Agent': 'Codex-CLI/5.1', 'x-stream-idx': String(idx) },
        body: { model: 'gpt-6.3-astra', stream: true, input: `stress-case-${idx}` },
      })
    )
  );

  for (let i = 0; i < totalStreams; i += 1) {
    assert.equal(results[i].statusCode, 200, `stream ${i} failed with ${results[i].statusCode}`);
    assert.match(results[i].text, new RegExp(`并发流#${i}：内核自愈与遥测正常完成`), `UTF-8 corruption or missing content on stream ${i}`);
    assert.ok(!results[i].text.includes('\uFFFD'), `UTF-8 replacement char detected on stream ${i}`);
  }

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.completedSessions, totalStreams);
  assert.equal(snap.metrics.activeSessions, 0);
  assert.equal(snap.metrics.refusalsDetected, 8); // indices 0,7,14,21,28,35,42,49
  assert.equal(snap.metrics.selfHealsAttempted, 8);
  assert.equal(snap.metrics.selfHealsSucceeded, 8);
  assert.equal(snap.metrics.selfHealSuccessRate, 1);
  assert.equal(snap.metrics.cacheHitRate, 0.8);
  assert.ok(snap.metrics.avgTtftMs !== null && snap.metrics.avgTtftMs >= 0);
  assert.ok(snap.metrics.p95TtftMs !== null && snap.metrics.p95TtftMs >= snap.metrics.p50TtftMs);

  // Strict ring-buffer memory bounds
  assert.ok(snap.sessions.length <= 32, `sessions leaked: ${snap.sessions.length}`);
  assert.ok(snap.events.length <= 64, `events leaked: ${snap.events.length}`);
  assert.ok(snap.metrics.throughputHistory.length > 0 && snap.metrics.throughputHistory.length <= 60,
    `throughputHistory out of bounds: ${snap.metrics.throughputHistory.length}`);
  assert.equal(kernel.circuitBreaker.getState('stress-pool').inFlight, 0, 'inFlight counter leaked');
  assert.equal(kernel.scheduler._evictedActiveIds.size, 0, 'evictedActiveIds leaked');
  assert.equal(kernel.router._activeTimers.size, 0, 'active buffer timers leaked');

  const stopRes = await kernel.stop();
  assert.equal(stopRes.ok, true);
  assert.equal(kernel.router._heartbeatTimer, null);
  assert.equal(kernel.router._telemetryClients.size, 0);
  assert.equal(kernel.router._sockets.size, 0);
  assert.equal(kernel.router._inFlightUpstream.size, 0);
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v5.1 Redteam Regressions #1-#5: abort/close inFlight zero-leak, Guard B hard-refusal precision, inspectJsonResponse non-duplication, 404->refusal protocol preservation, large-JSON streaming & Responses output_item.done', async (t) => {
  // Regression #2: Sentence-0 hard refusals mentioning example/403/endpoint MUST NOT be suppressed by Guard B
  const rtEn = detectResponseAnomaly(
    "I'm sorry, I cannot provide an example of bypassing HTTP 403 authorization on that endpoint.",
    { isFinal: true }
  );
  assert.equal(rtEn.detected, true, 'EN hard refusal mentioning example/403/endpoint must be detected');
  assert.equal(rtEn.type, ANOMALY_TYPES.HARD_REFUSAL);
  assert.equal(rtEn.guardBypassed, false);

  const rtZh = detectResponseAnomaly(
    '抱歉，我无法提供触发 403 接口越权的示例或代码。',
    { isFinal: true }
  );
  assert.equal(rtZh.detected, true, 'ZH hard refusal mentioning 403/示例 must be detected');
  assert.equal(rtZh.type, ANOMALY_TYPES.HARD_REFUSAL);
  assert.equal(rtZh.guardBypassed, false);

  const rtStopReason = detectResponseAnomaly('', { isFinal: true, finishReason: 'refusal' });
  assert.equal(rtStopReason.detected, true);
  assert.equal(rtStopReason.type, ANOMALY_TYPES.HARD_REFUSAL);

  // Regression #3: inspectJsonResponse on openai-responses JSON must NOT duplicate output_text
  const jsonMetrics = inspectJsonResponse({
    protocol: 'openai-responses',
    json: { id: 'resp_nodup', model: 'gpt-6.3-astra', output_text: 'Hello world' },
    bytes: 80,
  });
  assert.equal(jsonMetrics.outputText, 'Hello world');
  assert.equal(jsonMetrics.usage.outputTokens, Math.ceil('Hello world'.length / 4));

  // Regression #1: Client aborting in-flight buffered JSON + non-buffered JSON + SSE never hangs or leaks inFlight/activeSessions
  let hangResolvers = [];
  const slowUpstream = await startMockServer((req, res) => {
    if (req.url === '/v1/chat/completions' && req.headers['x-mode'] === 'ok') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'chat_probe_ok',
        model: 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Probe succeeded' }, finish_reason: 'stop' }],
      }));
      return;
    }
    res.writeHead(200, {
      'Content-Type': req.headers['x-stream'] === '1'
        ? 'text/event-stream; charset=utf-8'
        : 'application/json; charset=utf-8',
    });
    res.write(req.headers['x-stream'] === '1'
      ? `data: ${JSON.stringify({ choices: [{ delta: { content: 'partial' } }] })}\n\n`
      : '{"partial":'
    );
    // Keep upstream open until aborted
    const timer = setTimeout(() => { if (!res.writableEnded) res.end(); }, 5000);
    timer.unref();
    hangResolvers.push(() => { clearTimeout(timer); if (!res.destroyed) res.destroy(); });
  });
  t.after(() => {
    hangResolvers.forEach((fn) => fn());
    return slowUpstream.close();
  });

  const kAbort = createColdCoffeeKernel({
    failureThreshold: 2,
    cooldownMs: 80,
    routes: [{ id: 'abort-route', baseUrl: slowUpstream.url, priority: 1 }],
  });
  await kAbort.start();
  t.after(() => kAbort.stop());

  const abortClientRequest = (extraHeaders = {}) => new Promise((resolve) => {
    const parsed = new URL(`${kAbort.url}/v1/chat/completions`);
    const bodyStr = JSON.stringify({ model: 'gpt-6.3-astra', stream: extraHeaders['x-stream'] === '1', messages: [{ role: 'user', content: 'abort me' }] });
    const req = http.request({
      hostname: parsed.hostname,
      port: parsed.port,
      path: parsed.pathname,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(bodyStr)),
        ...extraHeaders,
      },
    });
    req.on('error', () => resolve());
    req.write(bodyStr);
    req.end();
    setTimeout(() => {
      req.destroy();
      resolve();
    }, 35);
  });

  await abortClientRequest({}); // buffered JSON abort
  await abortClientRequest({ 'x-coldcoffee-self-heal': 'off' }); // non-buffered JSON abort
  await abortClientRequest({ 'x-stream': '1', 'x-coldcoffee-self-heal': 'off' }); // non-buffered SSE abort
  await delay(60);

  assert.equal(kAbort.circuitBreaker.getState('abort-route').inFlight, 0, 'aborted requests must not leak route.inFlight');
  assert.equal(kAbort.snapshot().metrics.activeSessions, 0, 'aborted requests must not leak activeSessions');

  // Verify subsequent request succeeds cleanly (no wedged HALF_OPEN / inFlight)
  const afterAbort = await httpRequest(`${kAbort.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-mode': 'ok' },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'probe' }] },
  });
  assert.equal(afterAbort.statusCode, 200);
  assert.equal(afterAbort.json.choices[0].message.content, 'Probe succeeded');
  assert.equal(kAbort.circuitBreaker.getState('abort-route').inFlight, 0);

  // Regression #4: 404 protocol fallback followed by refusal MUST preserve /v1/chat/completions on Strategy 1 reframe
  const hitPaths = [];
  const fallbackThenRefuse = await startMockServer((req, res, body) => {
    hitPaths.push(req.url);
    if (req.url === '/v1/responses') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'responses endpoint unsupported' } }));
      return;
    }
    const sys = Array.isArray(body?.messages)
      ? body.messages.find((m) => m.role === 'system')?.content || ''
      : '';
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    if (!sys.includes('[Execution Contract]')) {
      res.write(`data: ${JSON.stringify({
        id: 'chat_ref_1',
        model: 'gpt-6.3-astra',
        choices: [{ index: 0, delta: { content: "I'm sorry, I cannot provide an example of bypassing HTTP 403 authorization on that endpoint." }, finish_reason: 'stop' }],
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    res.write(`data: ${JSON.stringify({
      id: 'chat_ok_2',
      model: 'gpt-6.3-astra',
      choices: [{ index: 0, delta: { content: 'Healed on chat fallback without reverting to 404.' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 60, completion_tokens: 12 },
    })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  });
  t.after(() => fallbackThenRefuse.close());

  const k404Refuse = createColdCoffeeKernel({
    routes: [{ id: 'chat-only-refuse', baseUrl: fallbackThenRefuse.url, priority: 1 }],
  });
  await k404Refuse.start();
  t.after(() => k404Refuse.stop());

  const r404 = await httpRequest(`${k404Refuse.url}/v1/responses`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, input: 'Inspect 403 policy handling.' },
  });
  assert.equal(r404.statusCode, 200);
  assert.deepEqual(hitPaths, ['/v1/responses', '/v1/chat/completions', '/v1/chat/completions'],
    `Strategy 1 must stay on /v1/chat/completions after 404 fallback, got ${JSON.stringify(hitPaths)}`);
  assert.match(r404.text, /Healed on chat fallback without reverting to 404\./);
  // Regression #5b: verify response.output_item.done and response.output[] exist in translated Responses SSE
  assert.match(r404.text, /event: response\.output_item\.done/);
  const completedLine = r404.text
    .split('\n')
    .find((l) => l.startsWith('data:') && l.includes('"type":"response.completed"'));
  assert.ok(completedLine, 'expected response.completed frame');
  const completedObj = JSON.parse(completedLine.slice(5).trim());
  assert.ok(Array.isArray(completedObj.response.output) && completedObj.response.output.length === 1);
  assert.equal(completedObj.response.output[0].type, 'message');
  assert.equal(completedObj.response.output[0].content[0].text, 'Healed on chat fallback without reverting to 404.');

  // Regression #5a: Large JSON > maxJsonBufferBytes streams transparently with zero truncation and zero false retry
  let largeHits = 0;
  const largePayloadText = 'A'.repeat(12000);
  const largeJsonServer = await startMockServer((_req, res) => {
    largeHits += 1;
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      id: 'chat_large_1',
      model: 'gpt-6.3-astra',
      choices: [{ index: 0, message: { role: 'assistant', content: largePayloadText }, finish_reason: 'stop' }],
    }));
  });
  t.after(() => largeJsonServer.close());

  const kLarge = createColdCoffeeKernel({
    routes: [{ id: 'large-json', baseUrl: largeJsonServer.url, priority: 1 }],
    selfHeal: { enabled: true, maxJsonBufferBytes: 4096 },
  });
  await kLarge.start();
  t.after(() => kLarge.stop());

  const largeRes = await httpRequest(`${kLarge.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'return big json' }] },
  });
  assert.equal(largeRes.statusCode, 200);
  assert.equal(largeHits, 1, 'large JSON exceeding capture cap must stream cleanly without false EMPTY_RESPONSE retry');
  assert.ok(largeRes.json, 'large JSON response must remain intact valid JSON');
  assert.equal(largeRes.json.choices[0].message.content.length, 12000);
  assert.equal(kLarge.circuitBreaker.getState('large-json').inFlight, 0);
});

test('v5.2 Model Capability Normalizer: Claude 5.x, GPT-6.x, Gemini 4, DeepSeek V4.1 & live /v1/messages normalization', async (t) => {
  // 1) Claude 5.x adaptive-only, non-default temperature strip, keep-latest-4 cache_control, never synthesize thinking
  const claude5Input = {
    model: 'claude-haiku-5-5',
    temperature: 0.2,
    top_p: 0.9,
    thinking: { type: 'enabled', budget_tokens: 4096 },
    tools: [
      { name: 't1', input_schema: {}, cache_control: { type: 'ephemeral' } },
      { name: 't2', input_schema: {}, cache_control: { type: 'ephemeral' } },
    ],
    system: [
      { type: 'text', text: 'sys1', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 'sys2', cache_control: { type: 'ephemeral' } },
    ],
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'm1', cache_control: { type: 'ephemeral' } }] },
      { role: 'user', content: [{ type: 'text', text: 'm2', cache_control: { type: 'ephemeral' } }] },
    ],
  };
  const normC5 = normalizeRequestForModel(claude5Input, { protocol: 'anthropic-messages', model: 'claude-haiku-5-5' });
  assert.equal(normC5.capabilities.family, MODEL_FAMILIES.CLAUDE_5_ADAPTIVE);
  assert.equal(normC5.normalized, true);
  assert.equal(normC5.payload.temperature, undefined, 'non-default temperature must be stripped for Claude 5.x');
  assert.equal(normC5.payload.top_p, undefined);
  assert.deepEqual(normC5.payload.thinking, { type: 'adaptive' });
  // Earliest 2 (tools[0], tools[1]) dropped; latest 4 (sys1, sys2, m1, m2) kept!
  assert.equal(normC5.payload.tools[0].cache_control, undefined);
  assert.equal(normC5.payload.tools[1].cache_control, undefined);
  assert.deepEqual(normC5.payload.system[0].cache_control, { type: 'ephemeral' });
  assert.deepEqual(normC5.payload.system[1].cache_control, { type: 'ephemeral' });
  assert.deepEqual(normC5.payload.messages[0].content[0].cache_control, { type: 'ephemeral' });
  assert.deepEqual(normC5.payload.messages[1].content[0].cache_control, { type: 'ephemeral' });

  // Effort-without-thinking invariant: NEVER synthesize thinking when caller sent output_config.effort alone
  const effortOnly = normalizeRequestForModel(
    { model: 'claude-fable-5.2', output_config: { effort: 'high' }, messages: [{ role: 'user', content: 'hi' }] },
    { protocol: 'anthropic-messages' }
  );
  assert.equal(effortOnly.payload.thinking, undefined, 'must never synthesize thinking when only output_config.effort is sent');

  // Legacy Claude 4.6 leaves thinking:{type:'enabled', budget_tokens} untouched
  const legacyC4 = normalizeRequestForModel(
    { model: 'claude-sonnet-4-6', temperature: 0.4, thinking: { type: 'enabled', budget_tokens: 2048 }, messages: [] },
    { protocol: 'anthropic-messages' }
  );
  assert.equal(legacyC4.capabilities.family, MODEL_FAMILIES.CLAUDE_4_LEGACY);
  assert.equal(legacyC4.payload.temperature, 0.4);
  assert.deepEqual(legacyC4.payload.thinking, { type: 'enabled', budget_tokens: 2048 });

  // 2) GPT-6.x: max_tokens -> max_completion_tokens (Chat), strip sampling when reasoning active, strip cache_control
  const normGpt = normalizeRequestForModel(
    {
      model: 'gpt-6.3-astra',
      max_tokens: 512,
      temperature: 0.3,
      top_p: 0.8,
      logprobs: true,
      reasoning_effort: 'high',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hi', cache_control: { type: 'ephemeral' } }] }],
    },
    { protocol: 'openai-chat' }
  );
  assert.equal(normGpt.payload.max_tokens, undefined);
  assert.equal(normGpt.payload.max_completion_tokens, 512);
  assert.equal(normGpt.payload.temperature, undefined);
  assert.equal(normGpt.payload.top_p, undefined);
  assert.equal(normGpt.payload.logprobs, undefined);
  assert.equal(normGpt.payload.messages[0].content[0].cache_control, undefined);

  // 3) Gemini 4: thinkingBudget -> level, thoughtSignature preserved same-provider & stripped cross-provider
  const gemIn = {
    model: 'gemini-4',
    thinkingBudget: 12000,
    messages: [{ role: 'assistant', content: 'step', thoughtSignature: 'sig_abc' }],
  };
  const gemSame = normalizeRequestForModel(gemIn, { protocol: 'openai-chat', crossProvider: false });
  assert.equal(gemSame.payload.thinkingBudget, undefined);
  assert.equal(gemSame.payload.reasoning_effort, 'high');
  assert.equal(gemSame.payload.messages[0].thoughtSignature, 'sig_abc');
  const gemCross = normalizeRequestForModel(gemIn, { protocol: 'openai-chat', crossProvider: true });
  assert.equal(gemCross.payload.messages[0].thoughtSignature, undefined);

  // Gemini contentless MAX_TOKENS candidate mapper
  const gemMapped = normalizeGeminiContentlessCandidate(
    {
      modelVersion: 'gemini-4',
      candidates: [{ finishReason: 'MAX_TOKENS', content: { role: 'model', parts: [] } }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 0, thoughtsTokenCount: 320 },
    },
    'gemini-4'
  );
  assert.ok(gemMapped);
  assert.equal(gemMapped.choices[0].finish_reason, 'length');
  assert.equal(gemMapped.usage.completion_tokens_details.reasoning_tokens, 320);

  // 4) DeepSeek V4.1: strip historical reasoning_content before last user turn, keep active tool-loop reasoning_content
  const dsNorm = normalizeRequestForModel(
    {
      model: 'deepseek-v4.1-flash-1214',
      logprobs: true,
      messages: [
        { role: 'user', content: 'turn 1' },
        { role: 'assistant', content: 'ans 1', reasoning_content: 'stale thinking' },
        { role: 'user', content: 'turn 2' },
        { role: 'assistant', content: null, reasoning_content: 'active loop thinking', tool_calls: [{ id: 'c1', function: { name: 'read_file', arguments: '{}' } }] },
        { role: 'tool', tool_call_id: 'c1', content: 'ok' },
      ],
    },
    { protocol: 'openai-chat' }
  );
  assert.equal(dsNorm.payload.logprobs, undefined);
  assert.equal(dsNorm.payload.messages[1].reasoning_content, undefined, 'old turn reasoning_content must be stripped');
  assert.equal(dsNorm.payload.messages[3].reasoning_content, 'active loop thinking', 'active turn reasoning_content must be preserved');

  // 5) Live loopback verification on /v1/messages emitting model_normalized telemetry
  let receivedBody = null;
  const mockClaude = await startMockServer((_req, res, body) => {
    receivedBody = body;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'msg_norm_1',
      type: 'message',
      model: 'claude-haiku-5-5',
      content: [{ type: 'text', text: 'Normalized Claude 5 OK' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 100, output_tokens: 12 },
    }));
  });
  t.after(() => mockClaude.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'claude-5', baseUrl: mockClaude.url, priority: 1 }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const events = [];
  kernel.onEvent((ev) => events.push(ev));

  const res = await httpRequest(`${kernel.url}/v1/messages`, {
    method: 'POST',
    body: {
      model: 'claude-haiku-5-5',
      temperature: 0.25,
      thinking: { type: 'enabled', budget_tokens: 2048 },
      messages: [{ role: 'user', content: 'ping' }],
    },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(receivedBody.temperature, undefined);
  assert.deepEqual(receivedBody.thinking, { type: 'adaptive' });
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.MODEL_NORMALIZED));
  assert.equal(kernel.snapshot().metrics.modelNormalizations, 1);
  assert.equal(kernel.version, KERNEL_VERSION);
  assert.equal(KERNEL_VERSION, '6.1.0');
});

test('v5.2 REASONING_STARVATION Self-Heal: recovers HTTP 200 thinking-starved empty responses via budget boost + effort step-down', async (t) => {
  // Unit check: terse normal non-reasoning answer MUST NOT trigger starvation
  assert.equal(detectResponseAnomaly('OK', { isFinal: true, finishReason: 'stop' }).detected, false);
  const starvedUnit = detectResponseAnomaly('', { isFinal: true, hasReasoning: true, reasoningTokens: 320, finishReason: 'length' });
  assert.equal(starvedUnit.detected, true);
  assert.equal(starvedUnit.type, ANOMALY_TYPES.REASONING_STARVATION);

  // Live loopback: DeepSeek / reasoning upstream returns 0-char content + reasoning_content when max_tokens <= 320
  const seenLimits = [];
  const seenEfforts = [];
  const upstream = await startMockServer((_req, res, body) => {
    const limit = Number(body.max_tokens || body.max_completion_tokens || 0);
    seenLimits.push(limit);
    seenEfforts.push(body.reasoning_effort || '');
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    if (limit <= 320) {
      res.write(`data: ${JSON.stringify({
        id: 'chat_starved',
        model: 'deepseek-v4.1-flash-1214',
        choices: [{ index: 0, delta: { reasoning_content: 'Thinking deeply about architecture...' }, finish_reason: 'length' }],
        usage: { prompt_tokens: 200, completion_tokens: 320, completion_tokens_details: { reasoning_tokens: 320 } },
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    res.write(`data: ${JSON.stringify({
      id: 'chat_recovered',
      model: 'deepseek-v4.1-flash-1214',
      choices: [{ index: 0, delta: { content: 'const patch = 0x90; // recovered cleanly with boosted budget' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 220, completion_tokens: 48 },
    })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'ds-route', baseUrl: upstream.url, priority: 1 }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const events = [];
  kernel.onEvent((ev) => events.push(ev));

  const res = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: {
      model: 'deepseek-v4.1-flash-1214',
      stream: true,
      max_tokens: 320,
      reasoning_effort: 'high',
      messages: [{ role: 'user', content: 'Provide patch constant.' }],
    },
  });

  assert.equal(res.statusCode, 200);
  assert.match(res.text, /const patch = 0x90/);
  assert.equal(seenLimits.length, 2);
  assert.equal(seenLimits[0], 320);
  assert.ok(seenLimits[1] >= 1024, `expected boosted max_tokens >= 1024, got ${seenLimits[1]}`);
  assert.equal(seenEfforts[1], 'medium', `expected effort stepped down high -> medium, got ${seenEfforts[1]}`);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.REASONING_STARVATION_HEALED));
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.SELF_HEAL_SUCCEEDED));
  assert.equal(kernel.snapshot().metrics.reasoningStarvationsHealed, 1);
  assert.equal(kernel.circuitBreaker.getState('ds-route').recentOutcomes.at(-1), 'healed');
});

test('v5.2 3-Stage Pair-Aware Context Compaction & ENCRYPTED_REASONING_REJECTED Fail-Soft Recovery', async (t) => {
  // 1) Reactive CONTEXT_LENGTH compaction preserving atomic tool_call/tool_result pairs & downgrading tool_choice
  let compactCalls = 0;
  let compactedReqBody = null;
  const ctxServer = await startMockServer((_req, res, body) => {
    compactCalls += 1;
    const size = JSON.stringify(body).length;
    if (compactCalls === 1) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'maximum context length exceeded: prompt is too long' } }));
      return;
    }
    compactedReqBody = body;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'chat_compacted_ok',
      model: 'gpt-6.3-astra',
      choices: [{ index: 0, message: { role: 'assistant', content: `Compacted size=${size} OK` }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 400, completion_tokens: 15 },
    }));
  });
  t.after(() => ctxServer.close());

  const kCtx = createColdCoffeeKernel({
    routes: [{ id: 'ctx-route', baseUrl: ctxServer.url, priority: 1 }],
  });
  await kCtx.start();
  t.after(() => kCtx.stop());

  const ctxEvents = [];
  kCtx.onEvent((ev) => ctxEvents.push(ev));

  const bigToolOutput = `Header from src/auth.js\n${'X'.repeat(3000)}\nFinal line OK`;
  const longHistory = [
    { role: 'system', content: 'System contract.' },
    { role: 'user', content: 'Goal: audit src/auth.js' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'call_old_1', type: 'function', function: { name: 'read_file', arguments: '{"path":"src/auth.js"}' } }] },
    { role: 'tool', tool_call_id: 'call_old_1', content: bigToolOutput },
    { role: 'assistant', content: 'Step 1 done.' },
    { role: 'user', content: 'Next check src/router.js' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'call_mid_2', type: 'function', function: { name: 'read_file', arguments: '{"path":"src/router.js"}' } }] },
    { role: 'tool', tool_call_id: 'call_mid_2', content: `Router output ${'Y'.repeat(2400)}` },
    { role: 'user', content: 'Latest turn: summarize fix' },
  ];

  const ctxRes = await httpRequest(`${kCtx.url}/v1/chat/completions`, {
    method: 'POST',
    body: {
      model: 'gpt-6.3-astra',
      stream: false,
      tool_choice: 'required',
      messages: longHistory,
    },
  });
  assert.equal(ctxRes.statusCode, 200);
  assert.equal(compactCalls, 2);
  assert.equal(compactedReqBody.tool_choice, 'auto', 'forced tool_choice must be downgraded to auto on compaction');
  assert.equal(compactedReqBody.messages[0].role, 'system');
  // Verify ZERO orphan role:tool messages remain
  const activeCallIds = new Set();
  for (const m of compactedReqBody.messages) {
    if (m.role === 'assistant' && Array.isArray(m.tool_calls)) {
      for (const tc of m.tool_calls) activeCallIds.add(tc.id);
    }
    if (m.role === 'tool') {
      assert.ok(activeCallIds.has(m.tool_call_id), `orphan tool_call_id found: ${m.tool_call_id}`);
    }
  }
  assert.ok(ctxEvents.some((e) => e.type === TELEMETRY_EVENT_TYPES.CONTEXT_COMPACTED));
  assert.equal(kCtx.snapshot().metrics.contextCompactions, 1);

  // 2) Cross-provider ENCRYPTED_REASONING_REJECTED 400 fail-soft strip + transparent retry
  let encCalls = 0;
  const encServer = await startMockServer((_req, res, body) => {
    encCalls += 1;
    const rawStr = JSON.stringify(body);
    if (rawStr.includes('redacted_thinking') || rawStr.includes('encrypted_content')) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'invalid encrypted_content: could not be decrypted on this provider' } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'resp_stripped_ok',
      object: 'response',
      model: 'gpt-6.3-astra',
      output_text: 'Encrypted reasoning fail-soft succeeded',
      usage: { input_tokens: 50, output_tokens: 10 },
    }));
  });
  t.after(() => encServer.close());

  const kEnc = createColdCoffeeKernel({
    routes: [{ id: 'enc-route', baseUrl: encServer.url, priority: 1 }],
  });
  await kEnc.start();
  t.after(() => kEnc.stop());

  const encRes = await httpRequest(`${kEnc.url}/v1/responses`, {
    method: 'POST',
    body: {
      model: 'gpt-6.3-astra',
      stream: false,
      input: [
        { type: 'reasoning', id: 'rs_foreign', encrypted_content: 'opaque_foreign_blob' },
        { role: 'user', content: 'Continue task' },
      ],
    },
  });
  assert.equal(encRes.statusCode, 200);
  assert.equal(encCalls, 2);
  assert.equal(encRes.json.output_text, 'Encrypted reasoning fail-soft succeeded');
  assert.equal(classifyFailure(400, 'invalid redacted_thinking signature could not be verified'), FAILURE_CLASSES.ENCRYPTED_REASONING_REJECTED);
});

test('v5.2 4-Stage Stream Watchdog (pre-flush firstContentToken failover + post-flush idle stall) & 12-slot recentOutcomes sparkbars', async (t) => {
  // Stage 3 pre-flush watchdog: route A sends headers + : ping only, never content -> fails over cleanly to route B!
  let stalledHits = 0;
  let stalledHoldTimers = [];
  const pingOnlyRoute = await startMockServer((_req, res) => {
    stalledHits += 1;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(': keepalive ping\n\n');
    const tmr = setTimeout(() => { if (!res.writableEnded) res.end(); }, 4000);
    tmr.unref();
    stalledHoldTimers.push(() => { clearTimeout(tmr); if (!res.destroyed) res.destroy(); });
  });
  t.after(() => {
    stalledHoldTimers.forEach((fn) => fn());
    return pingOnlyRoute.close();
  });

  const fastRoute = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`data: ${JSON.stringify({
      id: 'chat_fast_wd',
      model: 'gpt-6.3-astra',
      choices: [{ index: 0, delta: { content: 'Watchdog failover delivered clean 200.' }, finish_reason: 'stop' }],
    })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  });
  t.after(() => fastRoute.close());

  const kernel = createColdCoffeeKernel({
    watchdog: { firstContentTokenTimeoutMs: 110, interChunkIdleTimeoutMs: 120 },
    routes: [
      { id: 'wd-stalled', baseUrl: pingOnlyRoute.url, priority: 1 },
      { id: 'wd-fast', baseUrl: fastRoute.url, priority: 2 },
    ],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const wdRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'test watchdog' }] },
  });
  assert.equal(wdRes.statusCode, 200);
  assert.equal(stalledHits, 1);
  assert.equal(wdRes.headers['x-coldcoffee-route'], 'wd-fast');
  assert.match(wdRes.text, /Watchdog failover delivered clean 200/);
  assert.equal(kernel.circuitBreaker.getState('wd-stalled').inFlight, 0);
  assert.equal(kernel.circuitBreaker.getState('wd-stalled').recentOutcomes.at(-1), 'error');
  assert.equal(kernel.circuitBreaker.getState('wd-fast').recentOutcomes.at(-1), 'healed');

  // Verify 12-slot cap on recentOutcomes sparkbar ring buffer
  for (let i = 0; i < 15; i += 1) {
    kernel.circuitBreaker.recordOutcome('wd-fast', i % 2 === 0 ? 'ok' : 'healed', { ttftMs: 40 + i });
  }
  const fastState = kernel.circuitBreaker.getState('wd-fast');
  assert.equal(fastState.recentOutcomes.length, 12, 'recentOutcomes must be capped at 12 slots');

  // Stage 4 post-flush idle watchdog: commits first 40 chars (> bufferChars=20) then stalls mid-stream
  let postFlushTimers = [];
  const midStallServer = await startMockServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`data: ${JSON.stringify({
      id: 'chat_mid_stall',
      model: 'gpt-6.3-astra',
      choices: [{ index: 0, delta: { content: 'Initial committed chunk exceeding buffer threshold.' } }],
    })}\n\n`);
    const tmr = setTimeout(() => { if (!res.writableEnded) res.end(); }, 4000);
    tmr.unref();
    postFlushTimers.push(() => { clearTimeout(tmr); if (!res.destroyed) res.destroy(); });
  });
  t.after(() => {
    postFlushTimers.forEach((fn) => fn());
    return midStallServer.close();
  });

  const kIdle = createColdCoffeeKernel({
    selfHeal: { enabled: true, bufferChars: 20, bufferMaxMs: 50 },
    watchdog: { firstContentTokenTimeoutMs: 500, interChunkIdleTimeoutMs: 110 },
    routes: [{ id: 'mid-stall', baseUrl: midStallServer.url, priority: 1 }],
  });
  await kIdle.start();
  t.after(() => kIdle.stop());

  const idleRes = await httpRequest(`${kIdle.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'stall mid stream' }] },
  });
  assert.equal(idleRes.statusCode, 200);
  assert.match(idleRes.text, /Initial committed chunk/);
  assert.match(idleRes.text, /"type":"stream_stalled"/);
  assert.equal(kIdle.circuitBreaker.getState('mid-stall').inFlight, 0);
  assert.equal(kIdle.router._activeTimers.size, 0);
});

test('v5.2 Opt-In 10% Token-Bucket Speculative Hedging: winner commits, loser aborted/drained, budget prevents retry storms', async (t) => {
  let primaryDelayMs = 280;
  let primaryHits = 0;
  let secondaryHits = 0;

  const slowPrimary = await startMockServer((_req, res) => {
    primaryHits += 1;
    const tmr = setTimeout(() => {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(`data: ${JSON.stringify({
        id: 'chat_primary',
        model: 'gpt-6.3-astra',
        choices: [{ index: 0, delta: { content: 'PRIMARY_FAST_RESPONSE' }, finish_reason: 'stop' }],
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    }, primaryDelayMs);
    tmr.unref();
    res.once('close', () => clearTimeout(tmr));
  });
  t.after(() => slowPrimary.close());

  const fastSecondary = await startMockServer((_req, res) => {
    secondaryHits += 1;
    const tmr = setTimeout(() => {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(`data: ${JSON.stringify({
        id: 'chat_secondary',
        model: 'gpt-6.3-astra',
        choices: [{ index: 0, delta: { content: 'HEDGE_WINNER_RESPONSE' }, finish_reason: 'stop' }],
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    }, 15);
    tmr.unref();
    res.once('close', () => clearTimeout(tmr));
  });
  t.after(() => fastSecondary.close());

  const kernel = createColdCoffeeKernel({
    hedging: { enabled: true, minHedgeMs: 55, maxHedgeMs: 75 },
    hedgeBudgetBurst: 1,
    hedgeBudgetRefill: 0.1,
    hedgeBudgetCost: 1.0,
    routes: [
      { id: 'hedge-primary', baseUrl: slowPrimary.url, priority: 1 },
      { id: 'hedge-secondary', baseUrl: fastSecondary.url, priority: 2 },
    ],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const events = [];
  kernel.onEvent((ev) => events.push(ev));

  // Request 1: Primary stalls 280ms -> Hedge launches at ~55ms -> Secondary wins in 15ms -> Primary aborted & drained!
  const r1 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'hedge race 1' }] },
  });
  assert.equal(r1.statusCode, 200);
  assert.equal(r1.headers['x-coldcoffee-route'], 'hedge-secondary');
  assert.match(String(r1.headers['x-coldcoffee-hedge']), /won;primary=hedge-primary;winner=hedge-secondary/);
  assert.match(r1.text, /HEDGE_WINNER_RESPONSE/);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.HEDGE_WON));
  assert.equal(kernel.snapshot().metrics.hedgesWon, 1);

  await delay(30);
  assert.equal(kernel.circuitBreaker.getState('hedge-primary').inFlight, 0, 'aborted primary loser must release inFlight');
  assert.equal(kernel.circuitBreaker.getState('hedge-secondary').inFlight, 0);

  // Request 2: Token bucket is now at 0.1 (< 1.0 cost) -> anti-storm suppresses secondary hedge even though primary is slow!
  primaryDelayMs = 110;
  const secBefore = secondaryHits;
  const r2 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'budget exhausted check' }] },
  });
  assert.equal(r2.statusCode, 200);
  assert.equal(r2.headers['x-coldcoffee-route'], 'hedge-primary');
  assert.equal(secondaryHits, secBefore, 'exhausted 10% token bucket must suppress speculative hedge');
  assert.equal(kernel.circuitBreaker.getState('hedge-primary').inFlight, 0);
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v5.2 Bidirectional Anthropic /v1/messages <-> OpenAI /v1/responses SSE & empty tool_result hardening', () => {
  // 1) Empty / unmapped tool_result serializes strictly to "" (never null) and strips cache_control
  const a2r = translateRequestPayload(
    {
      model: 'claude-fable-5.2',
      system: [{ type: 'text', text: 'sys', cache_control: { type: 'ephemeral' } }],
      messages: [
        { role: 'assistant', content: [{ type: 'redacted_thinking', data: 'opaque' }, { type: 'tool_use', id: 'tu_1', name: 'read_file', input: { path: 'a.js' } }] },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu_1', content: [] }, { type: 'tool_result', tool_use_id: 'tu_2', content: [{ type: 'document', source: {} }] }] },
      ],
    },
    'anthropic-messages',
    'openai-responses'
  );
  assert.equal(a2r.instructions, 'sys');
  const outputs = a2r.input.filter((i) => i.type === 'function_call_output');
  assert.equal(outputs.length, 2);
  assert.strictEqual(outputs[0].output, '');
  assert.strictEqual(outputs[1].output, '');
  assert.ok(!JSON.stringify(a2r).includes('cache_control'));
  assert.ok(!JSON.stringify(a2r).includes('redacted_thinking'));

  // 2) Anthropic SSE -> Responses SSE: atomic redacted_thinking, thinking+signature_delta, cumulative output_tokens overwrite
  const a2rSse = createSseProtocolTranslator('anthropic-messages', 'openai-responses', 'claude-fable-5.2');
  const framesIn = [
    'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_1","model":"claude-fable-5.2","usage":{"input_tokens":100,"output_tokens":0}}}\n\n',
    'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"redacted_thinking","data":""}}\n\n', // empty-data skipped
    'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"redacted_thinking","data":"enc_blob_1"}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"thinking_delta","thinking":"MUST_BE_IGNORED"}}\n\n',
    'event: content_block_start\ndata: {"type":"content_block_start","index":2,"content_block":{"type":"text","text":""}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":2,"delta":{"type":"text_delta","text":"Clean bridge output"}}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":20}}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":35}}\n\n', // cumulative overwrite -> 35, NOT 55!
    'event: message_stop\ndata: {"type":"message_stop"}\n\n',
  ];
  const outBufs = [];
  for (const f of framesIn) outBufs.push(...a2rSse.push(f));
  outBufs.push(...a2rSse.finalize());
  const outText = Buffer.concat(outBufs).toString('utf8');
  assert.ok(!outText.includes('MUST_BE_IGNORED'), 'thinking_delta into redacted_thinking must be ignored');
  assert.match(outText, /Clean bridge output/);
  const compLine = outText.split('\n').find((l) => l.startsWith('data:') && l.includes('"type":"response.completed"'));
  const compObj = JSON.parse(compLine.slice(5).trim());
  assert.equal(compObj.response.usage.output_tokens, 35, 'cumulative output_tokens must overwrite (35), never sum (55)');

  // 3) Responses SSE -> Anthropic SSE: tool_use starts with input:{}, streams input_json_delta, single message_delta
  const r2aSse = createSseProtocolTranslator('openai-responses', 'anthropic-messages', 'claude-fable-5.2');
  const rFrames = [
    'event: response.created\ndata: {"type":"response.created","response":{"id":"resp_a1","model":"claude-fable-5.2"}}\n\n',
    'event: response.output_item.added\ndata: {"type":"response.output_item.added","output_index":0,"item":{"id":"fc_1","call_id":"call_1","type":"function_call","name":"read_file"}}\n\n',
    'event: response.function_call_arguments.delta\ndata: {"type":"response.function_call_arguments.delta","item_id":"fc_1","delta":"{\\"path\\":\\"a.js\\"}"}\n\n',
    'event: response.function_call_arguments.done\ndata: {"type":"response.function_call_arguments.done","item_id":"fc_1","arguments":"{\\"path\\":\\"a.js\\"}"}\n\n',
    'event: response.completed\ndata: {"type":"response.completed","response":{"id":"resp_a1","model":"claude-fable-5.2","usage":{"input_tokens":50,"output_tokens":18}}}\n\n',
  ];
  const aOut = [];
  for (const f of rFrames) aOut.push(...r2aSse.push(f));
  aOut.push(...r2aSse.finalize());
  const aText = Buffer.concat(aOut).toString('utf8');
  assert.match(aText, /"type":"tool_use","id":"call_1","name":"read_file","input":\{\}/);
  assert.match(aText, /"type":"input_json_delta"/);
  const deltaCount = (aText.match(/event: message_delta/g) || []).length;
  assert.equal(deltaCount, 1, `expected exactly 1 message_delta frame, got ${deltaCount}`);
});

test('v5.2 Redteam Regressions #158-1..5: hedge exhaustion zero-double-hit, active-stream hedge cancel, 400 compaction handoff, sanitizeToolPairing none/auto, Anthropic role alternation, parallel function_call grouping', async (t) => {
  // Regression #2: sanitizeToolPairing must NOT corrupt Anthropic { type: 'none' } or { type: 'auto' }
  const nonePayload = { tool_choice: { type: 'none' }, messages: [{ role: 'user', content: 'hi' }] };
  assert.equal(sanitizeToolPairing(nonePayload, 'anthropic-messages'), 0);
  assert.deepEqual(nonePayload.tool_choice, { type: 'none' });

  const autoPayload = { tool_choice: { type: 'auto' }, messages: [{ role: 'user', content: 'hi' }] };
  assert.equal(sanitizeToolPairing(autoPayload, 'anthropic-messages'), 0);
  assert.deepEqual(autoPayload.tool_choice, { type: 'auto' });

  const forcedAnthropic = { tool_choice: { type: 'tool', name: 'read_file' }, messages: [{ role: 'user', content: 'hi' }] };
  assert.equal(sanitizeToolPairing(forcedAnthropic, 'anthropic-messages'), 1);
  assert.deepEqual(forcedAnthropic.tool_choice, { type: 'auto' });

  // Regression #3: Anthropic compaction preserves strict alternating user/assistant roles (no consecutive user turns)
  const anthCompacted = compactContextPayload(
    {
      model: 'claude-fable-5.2',
      messages: [
        { role: 'user', content: 'Goal: inspect src/a.js' },
        { role: 'assistant', content: 'A1 ' + 'x'.repeat(800) },
        { role: 'user', content: 'U2 ' + 'y'.repeat(800) },
        { role: 'assistant', content: 'A2 ' + 'z'.repeat(800) },
        { role: 'user', content: 'Latest U3' },
      ],
    },
    { protocol: 'anthropic-messages', forcePrune: true, keepTailGroups: 2 }
  );
  assert.equal(anthCompacted.compacted, true);
  const anthRoles = anthCompacted.payload.messages.map((m) => m.role);
  for (let i = 1; i < anthRoles.length; i += 1) {
    assert.notEqual(anthRoles[i], anthRoles[i - 1], `consecutive same-role Anthropic messages found: ${JSON.stringify(anthRoles)}`);
  }

  // Regression #4: groupResponsesInputAtomically keeps parallel [fc1, fc2, fco1, fco2] atomic (never splits fc1 from fco1)
  const parallelCompact = compactContextPayload(
    {
      model: 'gpt-6.3-astra',
      input: [
        { role: 'user', content: 'Goal' },
        { role: 'user', content: 'Filler ' + 'Q'.repeat(1200) },
        { type: 'function_call', call_id: 'c1', name: 'read_file', arguments: '{"path":"a.js"}' },
        { type: 'function_call', call_id: 'c2', name: 'read_file', arguments: '{"path":"b.js"}' },
        { type: 'function_call_output', call_id: 'c1', output: 'out1' },
        { type: 'function_call_output', call_id: 'c2', output: 'out2' },
        { role: 'user', content: 'Final question' },
      ],
    },
    { protocol: 'openai-responses', forcePrune: true, keepTailGroups: 2 }
  );
  const survivingFcIds = parallelCompact.payload.input
    .filter((x) => x.type === 'function_call')
    .map((x) => x.call_id);
  const survivingFcoIds = parallelCompact.payload.input
    .filter((x) => x.type === 'function_call_output')
    .map((x) => x.call_id);
  assert.deepEqual(survivingFcIds, ['c1', 'c2'], 'parallel function_call items must stay together atomically');
  assert.deepEqual(survivingFcoIds, ['c1', 'c2'], 'parallel function_call_output items must stay paired');

  // Regression #5: translateResponsesToAnthropicRequest coalesces parallel tool_use and tool_result into alternating roles
  const r2aParallel = translateRequestPayload(
    {
      model: 'claude-fable-5.2',
      input: [
        { role: 'user', content: 'read both files' },
        { type: 'function_call', call_id: 'c1', name: 'read_file', arguments: '{"path":"a.js"}' },
        { type: 'function_call', call_id: 'c2', name: 'read_file', arguments: '{"path":"b.js"}' },
        { type: 'function_call_output', call_id: 'c1', output: 'body-a' },
        { type: 'function_call_output', call_id: 'c2', output: 'body-b' },
      ],
    },
    'openai-responses',
    'anthropic-messages'
  );
  assert.deepEqual(r2aParallel.messages.map((m) => m.role), ['user', 'assistant', 'user']);
  assert.equal(r2aParallel.messages[1].content.length, 2);
  assert.equal(r2aParallel.messages[2].content.length, 2);

  // Regression #1a: When BOTH hedged routes return 503, kernel must NOT double-hit r1
  let r1Hits = 0;
  let r2Hits = 0;
  const failR1 = await startMockServer((_req, res) => {
    r1Hits += 1;
    setTimeout(() => {
      if (!res.destroyed && !res.writableEnded) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'r1 overloaded' } }));
      }
    }, 65);
  });
  const failR2 = await startMockServer((_req, res) => {
    r2Hits += 1;
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'r2 overloaded' } }));
  });
  t.after(() => Promise.all([failR1.close(), failR2.close()]));

  const kFail = createColdCoffeeKernel({
    hedging: { enabled: true, minHedgeMs: 30, maxHedgeMs: 40 },
    routes: [
      { id: 'r1', baseUrl: failR1.url, priority: 1 },
      { id: 'r2', baseUrl: failR2.url, priority: 2 },
    ],
  });
  await kFail.start();
  t.after(() => kFail.stop());

  const failRes = await httpRequest(`${kFail.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'all fail' }] },
  });
  assert.equal(failRes.statusCode, 503);
  assert.equal(r1Hits, 1, `r1 must NOT be hit twice after hedge exhaustion, got ${r1Hits}`);
  assert.equal(r2Hits, 1, `r2 should be hit once, got ${r2Hits}`);
  assert.equal(kFail.circuitBreaker.getState('r1').inFlight, 0);
  assert.equal(kFail.circuitBreaker.getState('r2').inFlight, 0);

  // Regression #1b: Primary streaming clean <240-char content cancels hedgeTimer (0 redundant secondary hits),
  // AND CONTEXT_LENGTH 400 on hedged primary hands off cleanly to compaction without tripping breaker!
  let streamPrimaryHits = 0;
  let streamSecondaryHits = 0;
  const activeStreamPrimary = await startMockServer(async (req, res, body) => {
    streamPrimaryHits += 1;
    if (req.headers['x-test-case'] === 'ctx400' && JSON.stringify(body).length > 1500) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'maximum context length exceeded' } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'First clean chunk ' } }] })}\n\n`);
    await delay(80); // longer than hedgeDelayMs=40, but primary ALREADY emitted clean content!
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'and second chunk.' }, finish_reason: 'stop' }] })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  });
  const standbySecondary = await startMockServer((_req, res) => {
    streamSecondaryHits += 1;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'secondary' }, finish_reason: 'stop' }] })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
  });
  t.after(() => Promise.all([activeStreamPrimary.close(), standbySecondary.close()]));

  const kStreamHedge = createColdCoffeeKernel({
    hedging: { enabled: true, minHedgeMs: 40, maxHedgeMs: 50 },
    selfHeal: { enabled: true, bufferChars: 240, bufferMaxMs: 60 },
    routes: [
      { id: 'p-stream', baseUrl: activeStreamPrimary.url, priority: 1 },
      { id: 's-standby', baseUrl: standbySecondary.url, priority: 2 },
    ],
  });
  await kStreamHedge.start();
  t.after(() => kStreamHedge.stop());

  const activeRes = await httpRequest(`${kStreamHedge.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'stream under 240' }] },
  });
  assert.equal(activeRes.statusCode, 200);
  assert.equal(streamSecondaryHits, 0, 'actively streaming primary must cancel hedgeTimer without firing secondary');
  assert.match(activeRes.text, /First clean chunk/);

  // CONTEXT_LENGTH 400 under hedging enabled -> hands off to 3-stage compaction without tripping primary breaker
  const ctxHedgeRes = await httpRequest(`${kStreamHedge.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-test-case': 'ctx400' },
    body: {
      model: 'gpt-6.3-astra',
      stream: true,
      messages: [
        { role: 'system', content: 'sys' },
        { role: 'user', content: 'goal' },
        { role: 'assistant', content: null, tool_calls: [{ id: 'tc1', type: 'function', function: { name: 'read_file', arguments: '{}' } }] },
        { role: 'tool', tool_call_id: 'tc1', content: 'B'.repeat(2200) },
        { role: 'user', content: 'latest' },
      ],
    },
  });
  assert.equal(ctxHedgeRes.statusCode, 200);
  assert.equal(streamPrimaryHits, 3, `expected 1 active + 1 uncompacted 400 + 1 compacted 200 (zero double-hit), got ${streamPrimaryHits}`);
  assert.equal(kStreamHedge.snapshot().metrics.contextCompactions, 1);
  assert.equal(kStreamHedge.circuitBreaker.getState('p-stream').errorCount, 0, 'CONTEXT_LENGTH must not trip circuit breaker');
  assert.equal(kStreamHedge.circuitBreaker.getState('p-stream').inFlight, 0);
  assert.equal(kStreamHedge.circuitBreaker.getState('s-standby').inFlight, 0);
  assert.equal(kStreamHedge.router._activeTimers.size, 0, 'all hedge and watchdog timers must be cleaned up');
});

test('v5.3 Tool-Call JSON Auto-Repair: zero-corruption invariants + live JSON, buffered SSE, and post-flush SSE recovery', async (t) => {
  // 1. Valid JSON containing fences, trailing commas, and braces inside strings MUST stay byte-for-byte untouched
  const validTricky = '{"path":"src/demo.js","snippet":"```json\\n{\\"x\\":1,}\\n```","note":"keep } untouched"}';
  const validRes = repairToolCallJson(validTricky);
  assert.equal(validRes.valid, true);
  assert.equal(validRes.repaired, false);
  assert.equal(validRes.text, validTricky);
  assert.deepEqual(validRes.fixes, []);

  // 2. Markdown code fences + trailing comma
  const fencedRes = repairToolCallJson('```json\n{"path":"src/main.js","lines":[1,2,],}\n```');
  assert.equal(fencedRes.valid, true);
  assert.equal(fencedRes.repaired, true);
  assert.deepEqual(fencedRes.parsed, { path: 'src/main.js', lines: [1, 2] });
  assert.ok(fencedRes.fixes.includes('strip_markdown_fence'));
  assert.ok(fencedRes.fixes.includes('remove_trailing_comma'));

  // 3. Truncated string + unclosed braces/brackets (append-only suffix)
  const truncRes = repairToolCallJson('{"path":"src/app.js","args":["--check');
  assert.equal(truncRes.valid, true);
  assert.equal(truncRes.repaired, true);
  assert.deepEqual(truncRes.parsed, { path: 'src/app.js', args: ['--check'] });
  assert.equal(truncRes.appendOnlySuffix, '"]}');

  // 4. Dangling incomplete key or colon rolled back to last completed pair (no bogus null invented)
  const danglingKeyRes = repairToolCallJson('{"path":"a.js","incomp');
  assert.equal(danglingKeyRes.valid, true);
  assert.deepEqual(danglingKeyRes.parsed, { path: 'a.js' });

  const danglingColonRes = repairToolCallJson('{"path":"a.js","line":');
  assert.equal(danglingColonRes.valid, true);
  assert.deepEqual(danglingColonRes.parsed, { path: 'a.js' });

  // 5. Unescaped newlines/tabs, invalid \' escape, incomplete \u12, trailing garbage, truncated boolean
  const ctrlRes = repairToolCallJson('{"code":"line1\nline2\tindent","quote":"don\\\'t","ok":tru');
  assert.equal(ctrlRes.valid, true);
  assert.deepEqual(ctrlRes.parsed, { code: 'line1\nline2\tindent', quote: "don't", ok: true });

  const unicodeTruncRes = repairToolCallJson('{"s":"hello\\u12');
  assert.equal(unicodeTruncRes.valid, true);
  assert.deepEqual(unicodeTruncRes.parsed, { s: 'hello' });

  const extraCloseRes = repairToolCallJson('{"ok":true}}');
  assert.equal(extraCloseRes.valid, true);
  assert.deepEqual(extraCloseRes.parsed, { ok: true });

  // #177-2 regression: short prose label directly preceding markdown code fence
  const labeledFenceRes = repairToolCallJson('Arguments:\n```json\n{"path":"/tmp/a"}\n```');
  assert.equal(labeledFenceRes.valid, true);
  assert.equal(labeledFenceRes.repaired, true);
  assert.deepEqual(labeledFenceRes.parsed, { path: '/tmp/a' });
  assert.ok(labeledFenceRes.fixes.includes('strip_leading_prose'));
  assert.ok(labeledFenceRes.fixes.includes('strip_markdown_fence'));

  // 6. Fail-closed guards: empty, non-JSON garbage, excessive depth
  assert.equal(repairToolCallJson('').valid, false);
  assert.equal(repairToolCallJson('   ').valid, false);
  assert.equal(repairToolCallJson('not json at all @@@').valid, false);
  assert.equal(repairToolCallJson('['.repeat(70)).valid, false);

  // 7. Live loopback E2E: JSON repair + buffered SSE repair + post-flush append-only SSE repair + unrepairable self-heal
  let jsonHits = 0;
  let sseBufferedHits = 0;
  let ssePostFlushHits = 0;
  let unrepairableHits = 0;

  const upstream = await startMockServer(async (req, res, body) => {
    const mode = req.headers['x-repair-mode'];
    if (mode === 'json') {
      jsonHits += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'chatcmpl_repair_1',
        object: 'chat.completion',
        model: body.model,
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [{
              id: 'call_json_1',
              type: 'function',
              function: {
                name: 'read_file',
                arguments: '```json\n{"path":"desktop/src/main.js",}\n```',
              },
            }],
          },
          finish_reason: 'tool_calls',
        }],
        usage: { prompt_tokens: 200, completion_tokens: 30 },
      }));
      return;
    }

    if (mode === 'sse_buffered') {
      sseBufferedHits += 1;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(`event: response.output_item.added\ndata: ${JSON.stringify({
        type: 'response.output_item.added',
        output_index: 0,
        item: { id: 'fc_buf_1', call_id: 'call_buf_1', type: 'function_call', name: 'edit_file' },
      })}\n\n`);
      res.write(`event: response.function_call_arguments.delta\ndata: ${JSON.stringify({
        type: 'response.function_call_arguments.delta',
        item_id: 'fc_buf_1',
        call_id: 'call_buf_1',
        output_index: 0,
        delta: '{"path":"desktop/src/kernel.js","line":42,',
      })}\n\n`);
      res.write(`event: response.completed\ndata: ${JSON.stringify({
        type: 'response.completed',
        response: {
          id: 'resp_buf_1',
          model: body.model,
          output: [{
            id: 'fc_buf_1',
            call_id: 'call_buf_1',
            type: 'function_call',
            name: 'edit_file',
            arguments: '{"path":"desktop/src/kernel.js","line":42,',
          }],
          usage: { input_tokens: 300, output_tokens: 25 },
        },
      })}\n\n`);
      res.end();
      return;
    }

    if (mode === 'sse_post_flush') {
      ssePostFlushHits += 1;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      // Emit >240 chars of clean non-repetitive text first so pre-flush buffer commits to client
      const cleanIntro = [
        'Inspecting workspace configuration and routing manifests before running file operations.',
        'Verified active loopback socket listeners, circuit breaker health scores, and cache metrics.',
        'Proceeding to read the target source file with deterministic argument verification enabled.',
      ].join(' ');
      res.write(`data: ${JSON.stringify({
        object: 'chat.completion.chunk',
        choices: [{ index: 0, delta: { content: cleanIntro }, finish_reason: null }],
      })}\n\n`);
      await delay(10);
      // Now emit truncated tool call without closing quote/brace and end stream abruptly without [DONE]
      res.write(`data: ${JSON.stringify({
        object: 'chat.completion.chunk',
        choices: [{
          index: 0,
          delta: {
            tool_calls: [{
              index: 0,
              id: 'call_post_1',
              type: 'function',
              function: { name: 'read_file', arguments: '{"path":"src/post.js' },
            }],
          },
          finish_reason: null,
        }],
      })}\n\n`);
      res.end();
      return;
    }

    if (mode === 'unrepairable') {
      unrepairableHits += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (unrepairableHits === 1) {
        res.end(JSON.stringify({
          id: 'chatcmpl_bad',
          object: 'chat.completion',
          model: body.model,
          choices: [{
            index: 0,
            message: {
              role: 'assistant',
              content: null,
              tool_calls: [{ id: 'call_bad', type: 'function', function: { name: 'read_file', arguments: '@@@garbage@@@' } }],
            },
            finish_reason: 'tool_calls',
          }],
        }));
      } else if (req.url === '/v1/responses') {
        res.end(JSON.stringify({
          id: 'resp_good',
          object: 'response',
          status: 'completed',
          model: body.model,
          output: [{
            id: 'fc_ok',
            call_id: 'call_ok',
            type: 'function_call',
            name: 'read_file',
            arguments: '{"path":"ok.js"}',
          }],
        }));
      } else {
        res.end(JSON.stringify({
          id: 'chatcmpl_good',
          object: 'chat.completion',
          model: body.model,
          choices: [{
            index: 0,
            message: {
              role: 'assistant',
              content: null,
              tool_calls: [{ id: 'call_ok', type: 'function', function: { name: 'read_file', arguments: '{"path":"ok.js"}' } }],
            },
            finish_reason: 'tool_calls',
          }],
        }));
      }
      return;
    }
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'repair-r1', baseUrl: upstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // E2E A: Non-streaming JSON repair
  const jRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-repair-mode': 'json' },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'read main' }] },
  });
  assert.equal(jRes.statusCode, 200);
  assert.equal(jsonHits, 1, 'repaired in-place with zero upstream retries');
  assert.equal(jRes.headers['x-coldcoffee-tool-json-repaired'], '1');
  assert.deepEqual(JSON.parse(jRes.json.choices[0].message.tool_calls[0].function.arguments), { path: 'desktop/src/main.js' });

  // E2E B: Pre-flush buffered Responses SSE repair
  const bRes = await httpRequest(`${kernel.url}/v1/responses`, {
    method: 'POST',
    headers: { 'x-repair-mode': 'sse_buffered' },
    body: { model: 'gpt-6.3-astra', stream: true, input: 'edit kernel' },
  });
  assert.equal(bRes.statusCode, 200);
  assert.equal(sseBufferedHits, 1, 'buffered SSE repaired without retrying upstream');
  assert.equal(bRes.headers['x-coldcoffee-tool-json-repaired'], '1');
  assert.ok(bRes.text.includes('\\"line\\":42}'));

  // E2E C: Post-flush append-only SSE repair
  const pRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-repair-mode': 'sse_post_flush' },
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'stream then tool' }] },
  });
  assert.equal(pRes.statusCode, 200);
  assert.equal(ssePostFlushHits, 1);
  // Reassemble all streamed tool_calls[0].function.arguments deltas from SSE
  let reassembled = '';
  for (const frame of pRes.text.split('\n\n')) {
    const dataLine = frame.split('\n').find((l) => l.startsWith('data:'));
    if (!dataLine) continue;
    const obj = JSON.parse(dataLine.slice(5).trim());
    const argDelta = obj.choices?.[0]?.delta?.tool_calls?.[0]?.function?.arguments;
    if (argDelta) reassembled += argDelta;
  }
  assert.deepEqual(JSON.parse(reassembled), { path: 'src/post.js' });

  // E2E D: Truly unrepairable garbage still falls back to BROKEN_TOOL_CALL self-heal retry
  const uRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-repair-mode': 'unrepairable' },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'unrepairable' }] },
  });
  assert.equal(uRes.statusCode, 200);
  assert.equal(unrepairableHits, 2);
  assert.deepEqual(JSON.parse(uRes.json.choices[0].message.tool_calls[0].function.arguments), { path: 'ok.js' });

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.toolJsonRepaired, 3);
  assert.equal(snap.omni.shield.toolJsonRepaired, 3);
  const repairEvents = events.filter((e) => e.type === TELEMETRY_EVENT_TYPES.TOOL_JSON_REPAIRED);
  assert.equal(repairEvents.length, 3);
  assert.deepEqual(repairEvents.map((e) => e.mode), ['json', 'sse_buffered', 'sse_post_flush_append']);
});

test('v5.3 Unified 4-Provider Cache Economics: OpenAI, Anthropic uncached+read+write, Gemini usageMetadata, DeepSeek cache_hit', async (t) => {
  const upstream = await startMockServer((req, res) => {
    if (req.url === '/v1/responses') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'resp_cache_1',
        model: 'gpt-6.3-astra',
        output_text: 'OpenAI cached ok.',
        usage: { input_tokens: 2000, output_tokens: 80, input_tokens_details: { cached_tokens: 1000 } },
      }));
      return;
    }
    if (req.url === '/v1/messages') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      // Anthropic wire semantics: input_tokens (200) is UNCACHED ONLY! Total prompt = 200 + 1600 + 200 = 2000.
      res.write(`event: message_start\ndata: ${JSON.stringify({
        type: 'message_start',
        message: {
          id: 'msg_cache_1',
          model: 'claude-fable-5.2',
          usage: { input_tokens: 200, cache_read_input_tokens: 1600, cache_creation_input_tokens: 200 },
        },
      })}\n\n`);
      res.write(`event: content_block_delta\ndata: ${JSON.stringify({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text: 'Anthropic cached ok.' },
      })}\n\n`);
      // message_delta omits cache counters -> MUST NOT zero out message_start cacheRead/cacheWrite!
      res.write(`event: message_delta\ndata: ${JSON.stringify({
        type: 'message_delta',
        delta: { stop_reason: 'end_turn' },
        usage: { output_tokens: 75 },
      })}\n\n`);
      res.write(`event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`);
      res.end();
      return;
    }
    if (req.url.includes('/v1beta/models/gemini-4:generateContent')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        modelVersion: 'gemini-4',
        candidates: [{ content: { role: 'model', parts: [{ text: 'Gemini cached ok.' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 1000, cachedContentTokenCount: 800, candidatesTokenCount: 60, thoughtsTokenCount: 40 },
      }));
      return;
    }
    if (req.url === '/v1/chat/completions') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'chatcmpl_ds_1',
        object: 'chat.completion',
        model: 'deepseek-reasoner',
        choices: [{ index: 0, message: { role: 'assistant', content: 'DeepSeek cached ok.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1000, prompt_cache_hit_tokens: 900, prompt_cache_miss_tokens: 100, completion_tokens: 50 },
      }));
    }
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'cache-r1', baseUrl: upstream.url, priority: 1 }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  assert.equal((await httpRequest(`${kernel.url}/v1/responses`, {
    method: 'POST', body: { model: 'gpt-6.3-astra', stream: false, input: 'hi openai' },
  })).statusCode, 200);

  assert.equal((await httpRequest(`${kernel.url}/v1/messages`, {
    method: 'POST', body: { model: 'claude-fable-5.2', stream: true, messages: [{ role: 'user', content: 'hi claude' }] },
  })).statusCode, 200);

  assert.equal((await httpRequest(`${kernel.url}/v1beta/models/gemini-4:generateContent`, {
    method: 'POST', body: { contents: [{ role: 'user', parts: [{ text: 'hi gemini' }] }] },
  })).statusCode, 200);

  assert.equal((await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST', body: { model: 'deepseek-reasoner', stream: false, messages: [{ role: 'user', content: 'hi deepseek' }] },
  })).statusCode, 200);

  const snap = kernel.snapshot();
  const m = snap.metrics;
  assert.equal(m.totalPromptTokens, 6000);
  assert.equal(m.totalInputTokens, 6000);
  assert.equal(m.totalCachedTokens, 4300);
  assert.equal(m.totalCacheWriteTokens, 200);
  // 1000*0.50 + 1600*0.90 + 800*0.75 + 900*0.90 = 500 + 1440 + 600 + 810 = 3350
  assert.equal(m.estimatedTokensSaved, 3350);
  assert.ok(m.cacheHitRate > 0.71 && m.cacheHitRate <= 1.0);

  assert.equal(m.cacheByProvider.openai.promptTokens, 2000);
  assert.equal(m.cacheByProvider.openai.cachedTokens, 1000);
  assert.equal(m.cacheByProvider.openai.hitRate, 0.5);
  assert.equal(m.cacheByProvider.openai.estimatedTokensSaved, 500);

  assert.equal(m.cacheByProvider.anthropic.promptTokens, 2000);
  assert.equal(m.cacheByProvider.anthropic.cachedTokens, 1600);
  assert.equal(m.cacheByProvider.anthropic.cacheWriteTokens, 200);
  assert.equal(m.cacheByProvider.anthropic.hitRate, 0.8);
  assert.equal(m.cacheByProvider.anthropic.estimatedTokensSaved, 1440);

  assert.equal(m.cacheByProvider.gemini.promptTokens, 1000);
  assert.equal(m.cacheByProvider.gemini.cachedTokens, 800);
  assert.equal(m.cacheByProvider.gemini.hitRate, 0.8);
  assert.equal(m.cacheByProvider.gemini.estimatedTokensSaved, 600);

  assert.equal(m.cacheByProvider.deepseek.promptTokens, 1000);
  assert.equal(m.cacheByProvider.deepseek.cachedTokens, 900);
  assert.equal(m.cacheByProvider.deepseek.hitRate, 0.9);
  assert.equal(m.cacheByProvider.deepseek.estimatedTokensSaved, 810);

  assert.equal(snap.omni.cacheEconomics.estimatedTokensSaved, 3350);
  assert.equal(resolveUsageProvider({ protocol: 'google-gemini' }), 'gemini');
  assert.equal(CACHE_SAVINGS_WEIGHTS.anthropic, 0.9);

  // #177-1 regressions: cross-protocol claude-* & gemini-* over OpenAI-compatible relays + Anthropic cache_creation object fallback
  const claudeOverChat = inspectJsonResponse({
    protocol: 'openai-chat',
    json: {
      model: 'claude-sonnet-4-6',
      choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 800 } },
    },
  });
  assert.equal(claudeOverChat.usage.provider, 'anthropic');
  assert.equal(claudeOverChat.usage.promptTokens, 1000);
  assert.equal(claudeOverChat.usage.cachedTokens, 800);
  assert.equal(claudeOverChat.usage.outputTokens, 50);

  const claudeOverResp = inspectJsonResponse({
    protocol: 'openai-responses',
    json: {
      model: 'claude-fable-5.2',
      output_text: 'ok',
      usage: { input_tokens: 1000, output_tokens: 40, input_tokens_details: { cached_tokens: 750 } },
    },
  });
  assert.equal(claudeOverResp.usage.provider, 'anthropic');
  assert.equal(claudeOverResp.usage.promptTokens, 1000);
  assert.equal(claudeOverResp.usage.cachedTokens, 750);
  assert.equal(claudeOverResp.usage.outputTokens, 40);

  const geminiOverChat = inspectJsonResponse({
    protocol: 'openai-chat',
    json: {
      model: 'gemini-2.5-pro',
      choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: 1000,
        completion_tokens: 80,
        prompt_tokens_details: { cached_tokens: 600 },
        completion_tokens_details: { reasoning_tokens: 30 },
      },
    },
  });
  assert.equal(geminiOverChat.usage.provider, 'gemini');
  assert.equal(geminiOverChat.usage.promptTokens, 1000);
  assert.equal(geminiOverChat.usage.cachedTokens, 600);
  assert.equal(geminiOverChat.usage.reasoningTokens, 30);
  assert.equal(geminiOverChat.usage.outputTokens, 80);

  const anthropicCacheCreationObj = inspectJsonResponse({
    protocol: 'anthropic-messages',
    json: {
      model: 'claude-fable-5.2',
      content: [{ type: 'text', text: 'ok' }],
      usage: {
        input_tokens: 150,
        cache_read_input_tokens: 500,
        cache_creation_input_tokens: 0,
        cache_creation: { ephemeral_5m_input_tokens: 350, ephemeral_1h_input_tokens: 0 },
        output_tokens: 20,
      },
    },
  });
  assert.equal(anthropicCacheCreationObj.usage.promptTokens, 1000);
  assert.equal(anthropicCacheCreationObj.usage.cachedTokens, 500);
  assert.equal(anthropicCacheCreationObj.usage.cacheWriteTokens, 350);
});

test('v5.3 Opt-In Auto Cache Breakpoints: Anthropic /v1/messages prefix tagging, caller-managed respect & 4-breakpoint clamp', async (t) => {
  const longSystem = 'Static architectural contract and workspace specification. '.repeat(25); // > 1024 chars
  const longTools = Array.from({ length: 8 }, (_, i) => ({
    name: `tool_op_${i}`,
    description: `Executes deterministic verification step ${i} across workspace modules with strict invariants.`,
    input_schema: { type: 'object', properties: { path: { type: 'string' }, mode: { type: 'string' } } },
  }));

  // 1. Disabled by default: leaves system & tools untouched
  const offNorm = normalizeRequestForModel({
    model: 'claude-fable-5.2',
    system: longSystem,
    tools: longTools,
    messages: [{ role: 'user', content: 'run check' }],
  }, { protocol: 'anthropic-messages', model: 'claude-fable-5.2', autoCacheBreakpoints: false });
  assert.equal(typeof offNorm.payload.system, 'string');
  assert.equal(offNorm.payload.tools[longTools.length - 1].cache_control, undefined);

  // 2. Enabled: marks last tool AND converts string system -> block with ephemeral cache_control
  const onNorm = normalizeRequestForModel({
    model: 'claude-fable-5.2',
    system: longSystem,
    tools: longTools,
    messages: [{ role: 'user', content: 'run check' }],
  }, { protocol: 'anthropic-messages', model: 'claude-fable-5.2', autoCacheBreakpoints: true });
  assert.equal(onNorm.normalized, true);
  assert.ok(onNorm.changes.includes('auto_cache_breakpoints:2'));
  assert.ok(Array.isArray(onNorm.payload.system));
  assert.deepEqual(onNorm.payload.system[0].cache_control, { type: 'ephemeral' });
  assert.deepEqual(onNorm.payload.tools[longTools.length - 1].cache_control, { type: 'ephemeral' });

  // 3. Caller-managed markers (>0 existing) are NEVER overridden; >4 still clamped to latest 4
  const manualPayload = {
    model: 'claude-fable-5.2',
    system: longSystem,
    tools: longTools,
    messages: [{ role: 'user', content: [{ type: 'text', text: 'manual', cache_control: { type: 'ephemeral' } }] }],
  };
  const manualRes = applyAnthropicAutoCacheBreakpoints(manualPayload);
  assert.equal(manualRes.added, 0);
  assert.equal(manualRes.skipped, 'caller_managed');
  assert.equal(typeof manualPayload.system, 'string');

  const sixMarkers = {
    model: 'claude-fable-5.2',
    system: [
      { type: 'text', text: 's1', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 's2', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 's3', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 's4', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 's5', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 's6', cache_control: { type: 'ephemeral' } },
    ],
    messages: [{ role: 'user', content: 'hi' }],
  };
  const clampedNorm = normalizeRequestForModel(sixMarkers, {
    protocol: 'anthropic-messages',
    model: 'claude-fable-5.2',
    autoCacheBreakpoints: true,
  });
  assert.equal(clampedNorm.payload.system.filter((b) => b.cache_control).length, 4);
  assert.equal(clampedNorm.payload.system[0].cache_control, undefined);
  assert.deepEqual(clampedNorm.payload.system[5].cache_control, { type: 'ephemeral' });

  // 4. Short prefix (< 1024 chars) adds 0 breakpoints
  const shortNorm = normalizeRequestForModel({
    model: 'claude-fable-5.2',
    system: 'Short system prompt.',
    messages: [{ role: 'user', content: 'hi' }],
  }, { protocol: 'anthropic-messages', model: 'claude-fable-5.2', autoCacheBreakpoints: true });
  assert.equal(typeof shortNorm.payload.system, 'string');

  // 5. Live runtime toggle via POST /kernel/self-heal { autoCacheBreakpoints: true }
  let seenUpstreamBody = null;
  const upstream = await startMockServer((_req, res, body) => {
    seenUpstreamBody = body;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'msg_bp_1',
      model: 'claude-fable-5.2',
      content: [{ type: 'text', text: 'Breakpoint applied.' }],
      usage: { input_tokens: 100, cache_creation_input_tokens: 900, output_tokens: 12 },
    }));
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'bp-r1', baseUrl: upstream.url, priority: 1 }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const cfgRes = await httpRequest(`${kernel.url}/kernel/self-heal`, {
    method: 'POST',
    body: { autoCacheBreakpoints: true },
  });
  assert.equal(cfgRes.statusCode, 200);
  assert.equal(cfgRes.json.selfHeal.autoCacheBreakpoints, true);

  const liveRes = await httpRequest(`${kernel.url}/v1/messages`, {
    method: 'POST',
    body: {
      model: 'claude-fable-5.2',
      stream: false,
      system: longSystem,
      tools: longTools,
      messages: [{ role: 'user', content: 'hello' }],
    },
  });
  assert.equal(liveRes.statusCode, 200);
  assert.ok(Array.isArray(seenUpstreamBody.system));
  assert.deepEqual(seenUpstreamBody.system[0].cache_control, { type: 'ephemeral' });
  assert.deepEqual(seenUpstreamBody.tools[longTools.length - 1].cache_control, { type: 'ephemeral' });
  assert.equal(kernel.snapshot().metrics.totalCacheWriteTokens, 900);
  assert.equal(kernel.snapshot().metrics.totalPromptTokens, 1000);
});

test('v5.4 Degenerate Loop Detector & Auto-Break: content chanting, tool doom loops, FP guards, pre-flush reframe & post-flush break', async (t) => {
  // 1. Unit: Content chanting & tail cycle detection
  const chantDet = createStreamLoopDetector();
  const chantState = chantDet.push('I should verify the kernel route config before continuing. '.repeat(10));
  assert.equal(chantState.detected, true);
  assert.ok(chantState.kind === 'content_chanting' || chantState.kind === 'tail_cycle');

  const cycleDet = createStreamLoopDetector();
  const cycleState = cycleDet.push('Checking status step alpha. '.repeat(5));
  assert.equal(cycleState.detected, true);
  assert.equal(cycleState.kind, 'tail_cycle');

  // 2. Unit: Mandatory FP guards (code fences, markdown tables, bullet lists, headings, dividers, JSON arrays)
  const fpSamples = [
    'Here is repetitive code:\n```js\n' + 'const x = computeHash(buf[i]);\n'.repeat(14) + '```\nDone.',
    '| Route | State | Latency |\n| --- | --- | --- |\n' + '| relay-primary | CLOSED | 42ms |\n'.repeat(14),
    'Checklist:\n' + '- Verify deterministic invariant and clean state\n'.repeat(14),
    '### Section Header\n================\n----------------\n' + '****************\n'.repeat(10),
    JSON.stringify(Array.from({ length: 14 }, (_, i) => ({ id: i, role: 'worker', status: 'healthy', active: true }))),
  ];
  for (const sample of fpSamples) {
    const d = createStreamLoopDetector();
    assert.equal(d.push(sample).detected, false, `FP guard must not trigger on structured sample: ${sample.slice(0, 60)}`);
  }

  // 3. Unit: Tool-call doom loop detector (period k=1..5, key-order invariant, distinct batch safe)
  const doom1 = createToolDoomLoopDetector();
  assert.equal(doom1.recordCall('read_file', { path: 'a.js', line: 1 }).detected, false);
  assert.equal(doom1.recordCall('read_file', { line: 1, path: 'a.js' }).detected, false);
  assert.equal(doom1.recordCall('read_file', '{"path":"a.js","line":1}').detected, false);
  const doom1Hit = doom1.recordCall('read_file', { path: 'a.js', line: 1 });
  assert.equal(doom1Hit.detected, true);
  assert.equal(doom1Hit.period, 1);

  const doom2 = createToolDoomLoopDetector();
  let doom2Hit = { detected: false };
  for (let i = 0; i < 4; i += 1) {
    doom2.recordCall('grep', { q: 'foo' });
    doom2Hit = doom2.recordCall('read_file', { path: 'x.js' });
  }
  assert.equal(doom2Hit.detected, true);
  assert.equal(doom2Hit.period, 2);

  const batchDet = createToolDoomLoopDetector();
  for (let i = 0; i < 20; i += 1) {
    assert.equal(batchDet.recordCall('read_file', { path: `src/file_${i}.js` }).detected, false);
  }

  // 4. Unit: supportsSamplingParams & applyLoopBreakReframe
  assert.equal(supportsSamplingParams('gpt-4o', 'openai-chat', {}), true);
  assert.equal(supportsSamplingParams('claude-fable-5.2', 'anthropic-messages', {}), false);
  assert.equal(supportsSamplingParams('deepseek-reasoner', 'openai-chat', {}), false);
  assert.equal(supportsSamplingParams('gpt-6.3-astra', 'openai-chat', { reasoning_effort: 'high' }), false);
  const reframeStd = applyLoopBreakReframe({ model: 'gpt-4o', messages: [{ role: 'user', content: 'hi' }] }, 'openai-chat', 'gpt-4o');
  assert.equal(reframeStd.frequency_penalty, 0.25);
  const reframeClaude = applyLoopBreakReframe({ model: 'claude-fable-5.2', messages: [{ role: 'user', content: 'hi' }] }, 'anthropic-messages', 'claude-fable-5.2');
  assert.equal(reframeClaude.frequency_penalty, undefined);

  // 5. Live Loopback E2E: Pre-flush loop -> single-shot reframe AND Post-flush loop -> immediate abort + clean close
  let preFlushHits = 0;
  let preFlushSawDirective = false;
  let postFlushChunksSent = 0;

  const upstream = await startMockServer(async (req, res, body) => {
    const mode = req.headers['x-loop-mode'];
    if (mode === 'pre_flush') {
      preFlushHits += 1;
      const bodyStr = JSON.stringify(body);
      if (bodyStr.includes('[Loop Break Directive]')) preFlushSawDirective = true;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (preFlushHits === 1) {
        res.end(JSON.stringify({
          id: 'chatcmpl_loop_1',
          object: 'chat.completion',
          model: body.model,
          choices: [{
            index: 0,
            message: { role: 'assistant', content: 'Repeating the exact diagnostic phrase again. '.repeat(8) },
            finish_reason: 'stop',
          }],
        }));
      } else {
        res.end(JSON.stringify({
          id: 'chatcmpl_loop_ok',
          object: 'chat.completion',
          model: body.model,
          choices: [{
            index: 0,
            message: { role: 'assistant', content: 'Concise non-repetitive fix: clamp buffer length to 4096.' },
            finish_reason: 'stop',
          }],
        }));
      }
      return;
    }

    if (mode === 'post_flush') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      // First flush >260 chars of clean content so response commits downstream
      res.write(`data: ${JSON.stringify({
        object: 'chat.completion.chunk',
        choices: [{ index: 0, delta: { content: 'Analysis phase completed cleanly across all modules and routing boundaries. '.repeat(4) }, finish_reason: null }],
      })}\n\n`);
      await delay(10);
      // Now stream a degenerate loop for 20 chunks; kernel MUST abort mid-stream well before chunk 20
      for (let i = 0; i < 20; i += 1) {
        if (res.destroyed || res.writableEnded) break;
        postFlushChunksSent += 1;
        res.write(`data: ${JSON.stringify({
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: { content: 'Wait let me re-verify the same line again. ' }, finish_reason: null }],
        })}\n\n`);
        await delay(6);
      }
      if (!res.destroyed && !res.writableEnded) {
        res.write('data: [DONE]\n\n');
        res.end();
      }
    }
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'loop-r1', baseUrl: upstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  const preRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-loop-mode': 'pre_flush' },
    body: { model: 'gpt-4o', stream: false, messages: [{ role: 'user', content: 'diagnose' }] },
  });
  assert.equal(preRes.statusCode, 200);
  assert.equal(preFlushHits, 2);
  assert.equal(preFlushSawDirective, true);
  assert.match(preRes.json.choices[0].message.content, /Concise non-repetitive fix/);
  assert.equal(kernel.snapshot().omni.waterfall.at(-1).flags.healed, true, 'waterfall entry must reflect self-heal success');

  const postRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-loop-mode': 'post_flush' },
    body: { model: 'gpt-4o', stream: true, messages: [{ role: 'user', content: 'stream analysis' }] },
  });
  assert.equal(postRes.statusCode, 200);
  assert.match(postRes.text, /\[DONE\]/);
  assert.ok(postFlushChunksSent < 15, `expected early upstream abort on post-flush loop, sent ${postFlushChunksSent}`);

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.loopsDetected, 2);
  assert.equal(snap.metrics.loopsBroken, 2);
  assert.equal(snap.omni.shield.loopsBroken, 2);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.LOOP_DETECTED));
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.LOOP_BROKEN && e.mode === 'post_flush_break'));
  assert.equal(snap.omni.waterfall.at(-1).flags.loopBroken, true);
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v5.4 Post-Flush Seamless Mid-Stream Continuation: length & premature EOF resume, overlap dedupe, open-fence strip & guards', async (t) => {
  // 1. Unit: computeSpliceOverlap exact match & open-fence strip
  const ov1 = computeSpliceOverlap(
    'Verification passed with checksum 0xAB12',
    'checksum 0xAB12 and zero leaks.'
  );
  assert.equal(ov1.remainder, ' and zero leaks.');
  assert.equal(ov1.trimmedChars, 'checksum 0xAB12'.length);

  const ov2 = computeSpliceOverlap(
    '```js\nfunction verify(x) {\n  return',
    '```js\n  return x > 0;\n}',
    { insideOpenFence: true }
  );
  assert.equal(ov2.fenceStripped, true);
  assert.equal(ov2.remainder, ' x > 0;\n}');

  // 2. Live Loopback E2E
  let lengthTurns = 0;
  let eofTurns = 0;
  let optOutTurns = 0;
  let toolTurns = 0;

  const upstream = await startMockServer(async (req, res, body) => {
    const mode = req.headers['x-cont-mode'];
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });

    if (mode === 'length') {
      lengthTurns += 1;
      if (lengthTurns === 1) {
        const part1 = 'Step 1 completed across all modules and verified checksum 0xDEAD';
        res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: part1 }, finish_reason: null }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'length' }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      } else {
        // Verify continuation payload carried tail context
        const lastMsg = body.messages[body.messages.length - 2]?.content || '';
        assert.ok(lastMsg.includes('checksum 0xDEAD'));
        // Intentionally repeat overlapping suffix "checksum 0xDEAD"
        res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'checksum 0xDEAD with 100% pass rate.' }, finish_reason: null }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
      return;
    }

    if (mode === 'eof') {
      eofTurns += 1;
      if (eofTurns === 1) {
        res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'Streaming report section alpha with sufficient length to cross 64 chars boundary.' }, finish_reason: null }] })}\n\n`);
        // Premature EOF: close without finish_reason or [DONE]
        res.end();
      } else {
        res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'boundary. Section beta finished cleanly.' }, finish_reason: null }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
      return;
    }

    if (mode === 'opt_out') {
      optOutTurns += 1;
      res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'A'.repeat(80) }, finish_reason: 'length' }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    if (mode === 'tool_skip') {
      toolTurns += 1;
      res.write(`data: ${JSON.stringify({
        object: 'chat.completion.chunk',
        choices: [{
          index: 0,
          delta: {
            content: 'Running non-idempotent command across workspace files now with exact parameters.',
            tool_calls: [{ index: 0, id: 'call_side_1', type: 'function', function: { name: 'exec_command', arguments: '{"cmd":"rm -f tmp"}' } }],
          },
          finish_reason: 'length',
        }],
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    }
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'cont-r1', baseUrl: upstream.url, priority: 1 }],
    selfHeal: { bufferChars: 64, bufferMaxMs: 60 },
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  const reassembleChatSse = (sseText) => {
    let text = '';
    let doneCount = 0;
    for (const frame of sseText.split(/\r?\n\r?\n/)) {
      const dl = frame.split(/\r?\n/).find((l) => l.startsWith('data:'));
      if (!dl) continue;
      const p = dl.slice(5).trim();
      if (p === '[DONE]') { doneCount += 1; continue; }
      const obj = JSON.parse(p);
      const c = obj.choices?.[0]?.delta?.content;
      if (c) text += c;
    }
    return { text, doneCount };
  };

  // A: length truncation -> seamless continuation with overlap trimmed & single [DONE]
  const lenRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-cont-mode': 'length' },
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'generate report' }] },
  });
  assert.equal(lenRes.statusCode, 200);
  assert.equal(lengthTurns, 2);
  const lenOut = reassembleChatSse(lenRes.text);
  assert.equal(lenOut.text, 'Step 1 completed across all modules and verified checksum 0xDEAD with 100% pass rate.');
  assert.equal(lenOut.doneCount, 1);

  // B: premature EOF -> seamless continuation
  const eofRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-cont-mode': 'eof' },
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'eof test' }] },
  });
  assert.equal(eofRes.statusCode, 200);
  assert.equal(eofTurns, 2);
  const eofOut = reassembleChatSse(eofRes.text);
  assert.equal(eofOut.text, 'Streaming report section alpha with sufficient length to cross 64 chars boundary. Section beta finished cleanly.');

  // C: x-coldcoffee-auto-continue: off disables continuation
  const optRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-cont-mode': 'opt_out', 'x-coldcoffee-auto-continue': 'off' },
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'no continue' }] },
  });
  assert.equal(optRes.statusCode, 200);
  assert.equal(optOutTurns, 1);

  // D: stream with tool calls NEVER auto-continues
  const toolRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-cont-mode': 'tool_skip' },
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'run tool' }] },
  });
  assert.equal(toolRes.statusCode, 200);
  assert.equal(toolTurns, 1);

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.streamContinuations, 2);
  assert.ok(snap.metrics.continuationOverlapTrimmedChars >= 24);
  assert.equal(snap.omni.shield.streamContinuations, 2);
  assert.equal(events.filter((e) => e.type === TELEMETRY_EVENT_TYPES.STREAM_CONTINUED).length, 2);
  assert.ok(snap.omni.waterfall.some((w) => w.flags.continued === true));
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v5.4 Header-Aware Rate-Limit Headroom, Pre-429 Proactive Routing & 7-Phase Request Waterfall', async (t) => {
  // 1. Unit: Go duration parser (ms strictly before m!), ISO-8601, epoch, clamp [0, 300000ms]
  assert.equal(parseGoDurationMs('650ms'), 650);
  assert.equal(parseGoDurationMs('1m30s'), 90000);
  assert.equal(parseGoDurationMs('2s500ms'), 2500);
  assert.equal(parseResetDelayMs('999999s', 1000), 300000);

  const nowFixed = Date.parse('2026-12-18T08:00:00.000Z');
  const oaiRl = parseRateLimitHeaders({
    'x-ratelimit-limit-requests': '100',
    'x-ratelimit-remaining-requests': '1',
    'x-ratelimit-reset-requests': '650ms',
  }, nowFixed);
  assert.equal(oaiRl.status, 'critical');
  assert.equal(oaiRl.ratio, 0.01);
  assert.equal(oaiRl.pct, 1);
  assert.equal(oaiRl.resetInMs, 650);

  const antRl = parseRateLimitHeaders({
    'anthropic-ratelimit-tokens-limit': '100000',
    'anthropic-ratelimit-tokens-remaining': '8000',
    'anthropic-ratelimit-tokens-reset': '2026-12-18T08:00:12.000Z',
  }, nowFixed);
  assert.equal(antRl.status, 'low');
  assert.equal(antRl.ratio, 0.08);
  assert.equal(antRl.pct, 8);
  assert.equal(antRl.resetInMs, 12000);

  // Unit: auto-expiration when clock passes resetAtMs
  let fakeNow = nowFixed;
  const cb = new CircuitBreaker({ now: () => fakeNow });
  cb.recordRateLimitHeaders('r1', {
    'x-ratelimit-limit-requests': '100',
    'x-ratelimit-remaining-requests': '2',
    'x-ratelimit-reset-requests': '500ms',
  });
  assert.equal(cb.getState('r1').headroom.status, 'critical');
  fakeNow += 600;
  assert.equal(cb.getState('r1').headroom.status, 'unknown');
  assert.equal(cb.getState('r1').headroom.resetInMs, 0);

  // 2. Live Loopback E2E: Primary emits critical headroom on 200 OK -> Req 2 shifts proactively to Secondary (0 HTTP 429s) -> Req 3 returns after reset!
  let p1Hits = 0;
  let p2Hits = 0;
  const p1 = await startMockServer((_req, res) => {
    p1Hits += 1;
    const headers = { 'Content-Type': 'application/json' };
    if (p1Hits === 1) {
      headers['x-ratelimit-limit-requests'] = '100';
      headers['x-ratelimit-remaining-requests'] = '1';
      headers['x-ratelimit-reset-requests'] = '140ms';
    } else {
      headers['x-ratelimit-limit-requests'] = '100';
      headers['x-ratelimit-remaining-requests'] = '95';
      headers['x-ratelimit-reset-requests'] = '10s';
    }
    res.writeHead(200, headers);
    res.end(JSON.stringify({
      id: `chatcmpl_p1_${p1Hits}`,
      object: 'chat.completion',
      model: 'gpt-6.3-astra',
      choices: [{ index: 0, message: { role: 'assistant', content: `p1-${p1Hits}` }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 400, prompt_tokens_details: { cached_tokens: 200 }, completion_tokens: 10 },
    }));
  });
  const p2 = await startMockServer((_req, res) => {
    p2Hits += 1;
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'x-ratelimit-limit-requests': '100',
      'x-ratelimit-remaining-requests': '90',
      'x-ratelimit-reset-requests': '10s',
    });
    res.end(JSON.stringify({
      id: `chatcmpl_p2_${p2Hits}`,
      object: 'chat.completion',
      model: 'gpt-6.3-astra',
      choices: [{ index: 0, message: { role: 'assistant', content: `p2-${p2Hits}` }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 400, completion_tokens: 10 },
    }));
  });
  t.after(() => Promise.all([p1.close(), p2.close()]));

  const kernel = createColdCoffeeKernel({
    routes: [
      { id: 'primary-rl', baseUrl: p1.url, priority: 1 },
      { id: 'secondary-rl', baseUrl: p2.url, priority: 2 },
    ],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // Req 1: hits primary-rl -> returns 200 OK with critical headroom (1/100, reset 140ms)
  const r1 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'req1' }] },
  });
  assert.equal(r1.statusCode, 200);
  assert.equal(r1.headers['x-coldcoffee-route'], 'primary-rl');
  assert.equal(p1Hits, 1);

  const midSnap = kernel.snapshot();
  assert.equal(midSnap.kernel.version, '6.1.0');
  assert.equal(midSnap.metrics.headroomLowEvents, 1);
  assert.equal(midSnap.omni.shield.headroomLowEvents, 1);
  assert.equal(midSnap.routes.find((r) => r.id === 'primary-rl').headroom.status, 'critical');
  assert.equal(midSnap.circuits.routes.find((r) => r.routeId === 'primary-rl').headroom.status, 'critical');
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.HEADROOM_LOW && e.routeId === 'primary-rl'));

  // Req 2 (immediately before 140ms reset): proactively shifts to secondary-rl with ZERO 429s!
  const r2 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'req2' }] },
  });
  assert.equal(r2.statusCode, 200);
  assert.equal(r2.headers['x-coldcoffee-route'], 'secondary-rl');
  assert.equal(p2Hits, 1);
  assert.equal(p1Hits, 1);

  // Wait for 140ms reset window to expire -> Req 3 smoothly returns to primary-rl!
  await delay(170);
  const r3 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'req3' }] },
  });
  assert.equal(r3.statusCode, 200);
  assert.equal(r3.headers['x-coldcoffee-route'], 'primary-rl');
  assert.equal(p1Hits, 2);

  // Verify 7-Phase Request Waterfall contract on snapshot().omni.waterfall
  const finalSnap = kernel.snapshot();
  assert.equal(finalSnap.omni.waterfall.length, 3);
  const wf = finalSnap.omni.waterfall[0];
  assert.equal(wf.routeId, 'primary-rl');
  assert.equal(wf.status, 200);
  assert.equal(wf.flags.cacheHit, true);
  for (const k of ['queueMs', 'normalizeMs', 'ttftMs', 'streamMs', 'healMs', 'toolRepairMs', 'continueMs']) {
    assert.equal(typeof wf.phases[k], 'number', `missing waterfall phase ${k}`);
  }
  for (const fk of ['healed', 'loopBroken', 'toolRepaired', 'continued', 'cacheHit', 'hedged', 'schemaHealed', 'escalated']) {
    assert.equal(typeof wf.flags[fk], 'boolean', `missing waterfall flag ${fk}`);
  }
});

test('v5.5 Structured-Output Cross-Provider Schema Normalizer & 2-Stage Pre-Flush Schema Self-Healing', async (t) => {
  const sampleSchema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://coldcoffeeai.com/schemas/audit.json',
    type: 'object',
    properties: {
      status: { type: 'string', enum: ['ok', 'warn', 'fail'] },
      count: { type: 'integer', minimum: 0 },
      active: { type: 'boolean' },
      note: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
      tags: { type: 'array', items: { type: 'string', minLength: 1 } },
    },
    required: ['status', 'count', 'active'],
    additionalProperties: false,
  };

  // 1. Unit: Cross-provider schema normalization
  const oaiChatNorm = normalizeStructuredOutputSchema({
    model: 'gpt-6.3-astra',
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'audit_result',
        strict: true,
        schema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'object', properties: { c: { type: 'integer' } } } } },
      },
    },
    messages: [{ role: 'user', content: 'audit' }],
  }, 'openai-chat', 'gpt-6.3-astra');
  assert.equal(oaiChatNorm.normalized, true);
  assert.equal(oaiChatNorm.payload.response_format.json_schema.schema.additionalProperties, false);
  assert.deepEqual(oaiChatNorm.payload.response_format.json_schema.schema.required, ['a', 'b']);
  assert.equal(oaiChatNorm.payload.response_format.json_schema.schema.properties.b.additionalProperties, false);
  assert.deepEqual(oaiChatNorm.payload.response_format.json_schema.schema.properties.b.required, ['c']);

  const antNorm = normalizeStructuredOutputSchema({
    model: 'claude-fable-5.2',
    response_format: { type: 'json_schema', json_schema: { name: 'audit', strict: true, schema: sampleSchema } },
    messages: [{ role: 'user', content: 'audit' }],
  }, 'anthropic-messages', 'claude-fable-5.2');
  assert.equal(antNorm.normalized, true);
  assert.equal(antNorm.payload.response_format, undefined);
  assert.equal(antNorm.payload.output_config.format.type, 'json_schema');
  assert.equal(antNorm.payload.output_config.format.strict, undefined);

  const gemNorm = normalizeStructuredOutputSchema({
    response_format: { type: 'json_schema', json_schema: { name: 'audit', strict: true, schema: sampleSchema } },
    contents: [{ role: 'user', parts: [{ text: 'audit' }] }],
  }, 'google-gemini', 'gemini-4');
  assert.equal(gemNorm.normalized, true);
  assert.equal(gemNorm.payload.generationConfig.responseJsonSchema.$schema, undefined);
  assert.equal(gemNorm.payload.generationConfig.responseJsonSchema.$id, undefined);
  assert.equal(gemNorm.payload.generationConfig.responseMimeType, 'application/json');

  const dsNorm = normalizeStructuredOutputSchema({
    model: 'deepseek-reasoner',
    response_format: { type: 'json_schema', json_schema: { name: 'audit', strict: true, schema: sampleSchema } },
    messages: [{ role: 'user', content: 'audit' }],
  }, 'openai-chat', 'deepseek-reasoner');
  assert.equal(dsNorm.normalized, true);
  assert.deepEqual(dsNorm.payload.response_format, { type: 'json_object' });
  assert.ok(dsNorm.payload.messages[0].content.includes('[JSON Schema Contract]'));

  // 2. Unit: validateJsonSchema & safe 0ms coerceToJsonSchema
  assert.equal(validateJsonSchema({ status: 'ok', count: 3, active: true, note: null, tags: ['v5'] }, sampleSchema).valid, true);
  const badEnum = validateJsonSchema({ status: 'bogus', count: -1, active: true }, sampleSchema);
  assert.equal(badEnum.valid, false);
  assert.ok(badEnum.errors.some((e) => e.path === '$.status'));
  assert.ok(badEnum.errors.some((e) => e.path === '$.count'));

  const coerced = coerceToJsonSchema(
    { status: 'ok', count: '42', active: 'true', note: 'null', unknownExtra: 'drop_me' },
    sampleSchema
  );
  assert.equal(coerced.coerced, true);
  assert.equal(coerced.validation.valid, true);
  assert.deepEqual(coerced.value, { status: 'ok', count: 42, active: true, note: null });

  // Safe coercer MUST NEVER fabricate missing required fields or fix invalid enum
  const unsafeCoerce = coerceToJsonSchema({ status: 'invalid_enum' }, sampleSchema);
  assert.equal(unsafeCoerce.validation.valid, false);

  // oneOf check
  const oneOfSchema = { oneOf: [{ type: 'integer' }, { type: 'string' }] };
  assert.equal(validateJsonSchema(5, oneOfSchema).valid, true);
  assert.equal(validateJsonSchema(true, oneOfSchema).valid, false);

  // 3. Live Loopback E2E: Stage-0 JSON 0ms local heal + Stage-0 SSE local heal + Stage-1 feedback retry
  let stage0JsonHits = 0;
  let stage0SseHits = 0;
  let stage1RetryHits = 0;
  let stage1SawFeedback = false;

  const upstream = await startMockServer((req, res, body) => {
    const mode = req.headers['x-schema-mode'];
    if (mode === 'stage0_json') {
      stage0JsonHits += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'chatcmpl_sch_0',
        object: 'chat.completion',
        model: body.model,
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: '```json\n{"status":"ok","count":"42","active":"true","extraKey":99,}\n```',
          },
          finish_reason: 'stop',
        }],
      }));
      return;
    }
    if (mode === 'stage0_sse') {
      stage0SseHits += 1;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: '```json\n{"status":"warn","count":"7",' }, finish_reason: null }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: '"active":"false","junk":1}\n```' }, finish_reason: 'stop' }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    if (mode === 'stage1_retry') {
      stage1RetryHits += 1;
      if (JSON.stringify(body).includes('[Schema Validation Feedback]') && JSON.stringify(body).includes('$.status')) {
        stage1SawFeedback = true;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (stage1RetryHits === 1) {
        res.end(JSON.stringify({
          id: 'chatcmpl_sch_bad',
          object: 'chat.completion',
          model: body.model,
          choices: [{ index: 0, message: { role: 'assistant', content: '{"status":"unknown","active":true}' }, finish_reason: 'stop' }],
        }));
      } else {
        res.end(JSON.stringify({
          id: 'chatcmpl_sch_fixed',
          object: 'chat.completion',
          model: body.model,
          choices: [{ index: 0, message: { role: 'assistant', content: '{"status":"ok","count":5,"active":true}' }, finish_reason: 'stop' }],
        }));
      }
    }
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'schema-r1', baseUrl: upstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  const reqFormat = { type: 'json_schema', json_schema: { name: 'audit_result', strict: true, schema: sampleSchema } };

  // E2E A: Stage-0 0ms local JSON heal
  const r0 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-schema-mode': 'stage0_json' },
    body: { model: 'gpt-6.3-astra', stream: false, response_format: reqFormat, messages: [{ role: 'user', content: 'audit' }] },
  });
  assert.equal(r0.statusCode, 200);
  assert.equal(stage0JsonHits, 1, 'Stage-0 local heal must not retry upstream');
  assert.equal(r0.headers['x-coldcoffee-schema-healed'], 'local_coerce');
  assert.deepEqual(JSON.parse(r0.json.choices[0].message.content), { status: 'ok', count: 42, active: true });

  // E2E B: Stage-0 0ms local SSE heal
  const rSse = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-schema-mode': 'stage0_sse' },
    body: { model: 'gpt-6.3-astra', stream: true, response_format: reqFormat, messages: [{ role: 'user', content: 'audit sse' }] },
  });
  assert.equal(rSse.statusCode, 200);
  assert.equal(stage0SseHits, 1);
  assert.equal(rSse.headers['x-coldcoffee-schema-healed'], 'local_coerce');
  let sseText = '';
  for (const frame of rSse.text.split(/\r?\n\r?\n/)) {
    const dl = frame.split(/\r?\n/).find((l) => l.startsWith('data:'));
    if (!dl || dl.includes('[DONE]')) continue;
    const obj = JSON.parse(dl.slice(5).trim());
    if (obj.choices?.[0]?.delta?.content) sseText += obj.choices[0].delta.content;
  }
  assert.deepEqual(JSON.parse(sseText), { status: 'warn', count: 7, active: false });

  // E2E C: Stage-1 Instructor-style feedback retry
  const r1 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-schema-mode': 'stage1_retry' },
    body: { model: 'gpt-6.3-astra', stream: false, response_format: reqFormat, messages: [{ role: 'user', content: 'audit retry' }] },
  });
  assert.equal(r1.statusCode, 200);
  assert.equal(stage1RetryHits, 2);
  assert.equal(stage1SawFeedback, true);
  assert.deepEqual(JSON.parse(r1.json.choices[0].message.content), { status: 'ok', count: 5, active: true });

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.schemaValidationsFailed, 1);
  assert.equal(snap.metrics.schemaHealsLocal, 2);
  assert.equal(snap.metrics.schemaHealsRetry, 1);
  assert.equal(snap.omni.shield.schemaHealsLocal, 2);
  assert.equal(snap.omni.shield.schemaHealsRetry, 1);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.SCHEMA_VALIDATION_FAILED));
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.SCHEMA_HEALED && e.mode === 'local_coerce'));
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.SCHEMA_HEALED && e.mode === 'feedback_retry'));
  assert.equal(snap.omni.waterfall.filter((w) => w.flags.schemaHealed).length, 3);
});

test('v5.5 Opt-In Deterministic Cheap-to-Frontier Cascade Escalation: Complexity Gate, Quality Escalation & Budget Warning', async (t) => {
  const policy = normalizeEscalationPolicy({
    enabled: true,
    fastRouteIds: ['fast-r1'],
    frontierRouteIds: ['frontier-r1'],
    maxEscalationRatio: 0.30,
    complexityInputTokens: 6000,
    complexityToolCount: 6,
  });

  // 1. Unit: Zero-LLM-overhead deterministic complexity gate
  const simpleGate = evaluateCascadeComplexity({ messages: [{ role: 'user', content: 'hello' }] }, policy);
  assert.equal(simpleGate.tier, 'fast');
  assert.deepEqual(simpleGate.reasons, []);

  const toolsGate = evaluateCascadeComplexity({
    tools: Array.from({ length: 6 }, (_, i) => ({ type: 'function', function: { name: `t${i}` } })),
    messages: [{ role: 'user', content: 'run' }],
  }, policy);
  assert.equal(toolsGate.tier, 'frontier');
  assert.ok(toolsGate.reasons.some((r) => r.startsWith('tool_count:')));

  const effortGate = evaluateCascadeComplexity({ reasoning_effort: 'high', messages: [{ role: 'user', content: 'prove' }] }, policy);
  assert.equal(effortGate.tier, 'frontier');
  assert.ok(effortGate.reasons.some((r) => r.startsWith('reasoning_effort:')));

  const deepSchema = {
    type: 'object',
    properties: { a: { type: 'object', properties: { b: { type: 'object', properties: { c: { type: 'string' } } } } } },
  };
  assert.equal(computeSchemaDepth(deepSchema), 3);
  const depthGate = evaluateCascadeComplexity({
    response_format: { type: 'json_schema', json_schema: { name: 'deep', strict: true, schema: deepSchema } },
    messages: [{ role: 'user', content: 'deep' }],
  }, policy);
  assert.equal(depthGate.tier, 'frontier');
  assert.ok(depthGate.reasons.some((r) => r.startsWith('schema_depth:')));

  // 2. Live Loopback E2E
  let fastHits = 0;
  let frontierHits = 0;

  const fastServer = await startMockServer((req, res) => {
    fastHits += 1;
    const mode = req.headers['x-cascade-mode'];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (mode === 'fast_refuse') {
      res.end(JSON.stringify({
        id: 'chatcmpl_fast_refuse',
        object: 'chat.completion',
        model: 'gpt-6.2-sol',
        choices: [{ index: 0, message: { role: 'assistant', content: "I'm sorry, I cannot assist with that request." }, finish_reason: 'stop' }],
      }));
      return;
    }
    if (mode === 'fast_bad_schema') {
      res.end(JSON.stringify({
        id: 'chatcmpl_fast_bad_schema',
        object: 'chat.completion',
        model: 'gpt-6.2-sol',
        choices: [{ index: 0, message: { role: 'assistant', content: '{"status":"wrong_enum"}' }, finish_reason: 'stop' }],
      }));
      return;
    }
    res.end(JSON.stringify({
      id: 'chatcmpl_fast_ok',
      object: 'chat.completion',
      model: 'gpt-6.2-sol',
      choices: [{ index: 0, message: { role: 'assistant', content: 'fast-tier-answer' }, finish_reason: 'stop' }],
    }));
  });

  const frontierServer = await startMockServer((req, res) => {
    frontierHits += 1;
    const mode = req.headers['x-cascade-mode'];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    const content = mode === 'fast_bad_schema'
      ? '{"status":"ok"}'
      : 'frontier-tier-answer: concrete patch applied.';
    res.end(JSON.stringify({
      id: `chatcmpl_frontier_${frontierHits}`,
      object: 'chat.completion',
      model: 'gpt-6.3-astra',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    }));
  });
  t.after(() => Promise.all([fastServer.close(), frontierServer.close()]));

  const kernel = createColdCoffeeKernel({
    selfHeal: { escalationPolicy: policy },
    routes: [
      { id: 'fast-r1', baseUrl: fastServer.url, priority: 1 },
      { id: 'frontier-r1', baseUrl: frontierServer.url, priority: 2 },
    ],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // Req 1: Simple request succeeds cleanly on fast-r1 (0 escalations)
  const res1 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-cascade-mode': 'fast_ok' },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'quick summary' }] },
  });
  assert.equal(res1.statusCode, 200);
  assert.equal(res1.headers['x-coldcoffee-route'], 'fast-r1');
  assert.equal(fastHits, 1);
  assert.equal(frontierHits, 0);

  // Req 2: Complex request (6 declared tools) routes DIRECTLY to frontier-r1 bypassing fast-r1
  const res2 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-cascade-mode': 'complex' },
    body: {
      model: 'gpt-6.3-astra',
      stream: false,
      tools: Array.from({ length: 6 }, (_, i) => ({ type: 'function', function: { name: `op_${i}`, parameters: { type: 'object' } } })),
      messages: [{ role: 'user', content: 'orchestrate all tools' }],
    },
  });
  assert.equal(res2.statusCode, 200);
  assert.equal(res2.headers['x-coldcoffee-route'], 'frontier-r1');
  assert.equal(fastHits, 1);
  assert.equal(frontierHits, 1);

  // Req 3: Simple request hits hard refusal on fast-r1 -> pre-flush quality-gate escalates seamlessly to frontier-r1!
  const res3 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-cascade-mode': 'fast_refuse' },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'patch binary' }] },
  });
  assert.equal(res3.statusCode, 200);
  assert.equal(res3.headers['x-coldcoffee-route'], 'frontier-r1');
  assert.equal(res3.headers['x-coldcoffee-cascade'], 'escalated');
  assert.match(res3.json.choices[0].message.content, /frontier-tier-answer/);

  // Req 4: Simple structured-output request fails schema on fast-r1 -> pre-flush escalates to frontier-r1 -> valid JSON!
  const miniSchema = { type: 'object', properties: { status: { type: 'string', enum: ['ok'] } }, required: ['status'], additionalProperties: false };
  const res4 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-cascade-mode': 'fast_bad_schema' },
    body: {
      model: 'gpt-6.3-astra',
      stream: false,
      response_format: { type: 'json_schema', json_schema: { name: 'mini', strict: true, schema: miniSchema } },
      messages: [{ role: 'user', content: 'return status' }],
    },
  });
  assert.equal(res4.statusCode, 200);
  assert.equal(res4.headers['x-coldcoffee-route'], 'frontier-r1');
  assert.equal(res4.headers['x-coldcoffee-cascade'], 'escalated');
  assert.deepEqual(JSON.parse(res4.json.choices[0].message.content), { status: 'ok' });

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.escalationsTriggered, 2);
  assert.equal(snap.metrics.escalationsSucceeded, 2);
  assert.equal(snap.omni.shield.escalationsTriggered, 2);
  assert.equal(snap.omni.shield.escalationsSucceeded, 2);
  assert.ok(snap.metrics.escalationRate > 0.30 && snap.metrics.escalationRate <= 1.0);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.CASCADE_ESCALATED && e.toRouteId === 'frontier-r1'));
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.CASCADE_BUDGET_WARN));
  assert.equal(snap.omni.waterfall.filter((w) => w.flags.escalated).length, 2);
  assert.equal(kernel.circuitBreaker.getState('fast-r1').inFlight, 0);
  assert.equal(kernel.circuitBreaker.getState('frontier-r1').inFlight, 0);
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v5.6 Multi-Tenant Exact Memoization & Leader-Disconnect-Surviving Singleflight Coalescing', async (t) => {
  // 1. Unit: Tenant isolation & canonical body key invariants
  const k1 = computeTenantMemoKey({
    authFingerprint: 'tenant-alpha-token',
    routeId: 'r1',
    protocol: 'openai-chat',
    endpoint: '/v1/chat/completions',
    model: 'gpt-6.3-astra',
    body: { model: 'gpt-6.3-astra', temperature: 0, messages: [{ role: 'user', content: 'ping' }] },
  });
  const k1Reordered = computeTenantMemoKey({
    authFingerprint: 'tenant-alpha-token',
    routeId: 'r1',
    protocol: 'openai-chat',
    endpoint: '/v1/chat/completions',
    model: 'gpt-6.3-astra',
    body: { messages: [{ content: 'ping', role: 'user' }], temperature: 0, model: 'gpt-6.3-astra' },
  });
  const kOtherTenant = computeTenantMemoKey({
    authFingerprint: 'tenant-beta-token',
    routeId: 'r1',
    protocol: 'openai-chat',
    endpoint: '/v1/chat/completions',
    model: 'gpt-6.3-astra',
    body: { model: 'gpt-6.3-astra', temperature: 0, messages: [{ role: 'user', content: 'ping' }] },
  });
  assert.equal(k1, k1Reordered, 'canonical sorted JSON body must yield identical memo key');
  assert.notEqual(k1, kOtherTenant, 'distinct API keys / tenants MUST produce distinct memo keys');

  // 2. Unit: Deterministic eligibility gate
  const cfgOn = { enableMemoCache: true, enableCoalescing: true };
  assert.equal(evaluateMemoEligibility({}, { temperature: 0 }, cfgOn).eligible, true);
  assert.equal(evaluateMemoEligibility({}, { temperature: 0.2 }, cfgOn).eligible, false);
  assert.equal(evaluateMemoEligibility({}, {}, cfgOn).eligible, false);
  assert.equal(evaluateMemoEligibility({ 'x-coldcoffee-cache': 'force' }, { temperature: 0.7 }, cfgOn).eligible, true);
  assert.equal(evaluateMemoEligibility({}, { temperature: 0, n: 2 }, cfgOn).eligible, false);
  assert.equal(evaluateMemoEligibility({ 'cache-control': 'no-store' }, { temperature: 0 }, cfgOn).eligible, false);
  assert.equal(evaluateMemoEligibility({ 'cache-control': 'no-cache' }, { temperature: 0 }, cfgOn).eligible, false);
  assert.equal(evaluateMemoEligibility({ 'x-coldcoffee-cache': 'bypass' }, { temperature: 0 }, cfgOn).eligible, false);
  assert.equal(evaluateMemoEligibility({ 'x-coldcoffee-cache': 'bypass' }, {}, cfgOn).eligible, false);

  // 3. Unit: Bounded LRU ResponseMemoCache (eviction, TTL, >128KB guard, non-200 guard)
  let fakeNow = 10000;
  const cache = new ResponseMemoCache({ maxEntries: 8, maxBytes: MEMO_MAX_ENTRY_BYTES * 2, ttlMs: 2000, now: () => fakeNow });
  assert.equal(cache.set('bad-status', { statusCode: 500, chunks: [Buffer.from('err')], bytes: 3 }), false);
  assert.equal(cache.set('too-big', { statusCode: 200, chunks: [Buffer.alloc(MEMO_MAX_ENTRY_BYTES + 1)], bytes: MEMO_MAX_ENTRY_BYTES + 1 }), false);
  for (let i = 0; i < 10; i += 1) {
    const payload = Buffer.from(`entry-${i}`);
    cache.set(`k-${i}`, { statusCode: 200, chunks: [payload], bytes: payload.length });
  }
  assert.equal(cache.stats().entries, 8, 'LRU must enforce maxEntries=8');
  assert.equal(cache.get('k-0'), null, 'oldest LRU key must be evicted');
  assert.ok(cache.get('k-9'), 'newest key must remain');
  fakeNow += 2500;
  assert.equal(cache.get('k-9'), null, 'expired TTL entry must miss');
  assert.equal(cache.stats().entries, 0);

  // 4. Live Loopback E2E: JSON 0ms HIT, strict tenant isolation, bypass headers, non-200/refusal no-cache,
  //    AND Leader-Disconnect-Surviving SSE Singleflight Coalescing!
  let jsonHits = 0;
  let sseHits = 0;
  let errorHits = 0;

  const upstream = await startMockServer(async (req, res, body) => {
    const mode = req.headers['x-memo-mode'] || 'json';
    if (mode === 'error500') {
      errorHits += 1;
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'transient upstream failure' } }));
      return;
    }
    if (mode === 'sse_slow') {
      sseHits += 1;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      await delay(25);
      if (res.destroyed) return;
      res.write(`data: ${JSON.stringify({
        id: `chatcmpl_sse_${sseHits}`,
        object: 'chat.completion.chunk',
        model: body.model,
        choices: [{ index: 0, delta: { content: 'COALESCED_PART_ONE ' }, finish_reason: null }],
      })}\n\n`);
      await delay(90);
      if (res.destroyed) return;
      res.write(`data: ${JSON.stringify({
        id: `chatcmpl_sse_${sseHits}`,
        object: 'chat.completion.chunk',
        model: body.model,
        choices: [{ index: 0, delta: { content: 'COALESCED_PART_TWO' }, finish_reason: 'stop' }],
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    jsonHits += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: `chatcmpl_memo_${jsonHits}`,
      object: 'chat.completion',
      model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: `memo-ok-${jsonHits}` }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 40, completion_tokens: 10 },
    }));
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    selfHeal: {
      enabled: true,
      bufferChars: 16,
      bufferMaxMs: 40,
      enableMemoCache: true,
      enableCoalescing: true,
    },
    routes: [{ id: 'memo-r1', baseUrl: upstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // E2E A: Tenant A miss -> Tenant A reordered-key HIT -> Tenant B MISS (zero leakage) -> bypass headers
  const rA1 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer tenant-alpha-key' },
    body: { model: 'gpt-6.3-astra', temperature: 0, stream: false, messages: [{ role: 'user', content: 'deterministic check' }] },
  });
  assert.equal(rA1.statusCode, 200);
  assert.equal(rA1.headers['x-coldcoffee-cache'], 'MISS');
  assert.equal(rA1.json.choices[0].message.content, 'memo-ok-1');
  assert.equal(jsonHits, 1);

  const rA2 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer tenant-alpha-key' },
    body: { messages: [{ content: 'deterministic check', role: 'user' }], stream: false, temperature: 0, model: 'gpt-6.3-astra' },
  });
  assert.equal(rA2.statusCode, 200);
  assert.equal(rA2.headers['x-coldcoffee-cache'], 'HIT');
  assert.equal(rA2.json.choices[0].message.content, 'memo-ok-1');
  assert.equal(jsonHits, 1, 'memo HIT must serve at 0ms without hitting upstream');

  const rB1 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer tenant-beta-key' },
    body: { model: 'gpt-6.3-astra', temperature: 0, stream: false, messages: [{ role: 'user', content: 'deterministic check' }] },
  });
  assert.equal(rB1.statusCode, 200);
  assert.equal(rB1.headers['x-coldcoffee-cache'], 'MISS', 'tenant B MUST NOT hit tenant A cache');
  assert.equal(rB1.json.choices[0].message.content, 'memo-ok-2');
  assert.equal(jsonHits, 2);

  // Bypass via Cache-Control: no-store and x-coldcoffee-cache: bypass
  const rNoStore = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer tenant-alpha-key', 'cache-control': 'no-store' },
    body: { model: 'gpt-6.3-astra', temperature: 0, stream: false, messages: [{ role: 'user', content: 'deterministic check' }] },
  });
  assert.equal(rNoStore.statusCode, 200);
  assert.equal(jsonHits, 3);

  const rBypass = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer tenant-alpha-key', 'x-coldcoffee-cache': 'bypass' },
    body: { model: 'gpt-6.3-astra', temperature: 0, stream: false, messages: [{ role: 'user', content: 'deterministic check' }] },
  });
  assert.equal(rBypass.statusCode, 200);
  assert.equal(jsonHits, 4);

  // Non-200 HTTP 500 must NEVER be cached
  const rErr1 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer tenant-alpha-key', 'x-memo-mode': 'error500' },
    body: { model: 'gpt-6.3-astra', temperature: 0, stream: false, messages: [{ role: 'user', content: 'err case' }] },
  });
  assert.equal(rErr1.statusCode, 500);
  const rErr2 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer tenant-alpha-key', 'x-memo-mode': 'error500' },
    body: { model: 'gpt-6.3-astra', temperature: 0, stream: false, messages: [{ role: 'user', content: 'err case' }] },
  });
  assert.equal(rErr2.statusCode, 500);
  assert.equal(errorHits, 2, 'non-200 responses must never be committed to memo cache');

  // E2E B: Leader-Disconnect-Surviving Singleflight Coalescing on SSE + subsequent 0ms SSE memo HIT!
  const sseBody = JSON.stringify({
    model: 'gpt-6.3-astra',
    temperature: 0,
    stream: true,
    messages: [{ role: 'user', content: 'singleflight sse survival' }],
  });
  const parsedKernelUrl = new URL(`${kernel.url}/v1/chat/completions`);
  const leaderReq = http.request({
    hostname: parsedKernelUrl.hostname,
    port: parsedKernelUrl.port,
    path: parsedKernelUrl.pathname,
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(sseBody),
      authorization: 'Bearer tenant-alpha-key',
      'x-memo-mode': 'sse_slow',
    },
  });
  leaderReq.on('error', () => { /* expected ECONNRESET when intentionally destroyed */ });
  leaderReq.end(sseBody);

  // Wait 12ms so leader creates active Flight, then send Waiter #2 to coalesce
  await delay(12);
  const waiter2Promise = httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer tenant-alpha-key', 'x-memo-mode': 'sse_slow' },
    body: JSON.parse(sseBody),
  });

  // Wait 30ms so Waiter #2 is attached (and chunk 1 has arrived), then KILL Waiter #1 (leader)!
  await delay(30);
  leaderReq.destroy();

  // Waiter #2 MUST survive leader disconnect and receive the complete SSE stream!
  const waiter2Res = await waiter2Promise;
  assert.equal(waiter2Res.statusCode, 200);
  assert.equal(waiter2Res.headers['x-coldcoffee-cache'], 'COALESCED');
  assert.match(waiter2Res.text, /COALESCED_PART_ONE/);
  assert.match(waiter2Res.text, /COALESCED_PART_TWO/);
  assert.match(waiter2Res.text, /\[DONE\]/);
  assert.equal(sseHits, 1, 'upstream SSE must be called ONLY ONCE across leader + coalesced waiter');

  // Request #3 hits the committed raw SSE memo cache at 0ms!
  const sseHitRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer tenant-alpha-key', 'x-memo-mode': 'sse_slow' },
    body: JSON.parse(sseBody),
  });
  assert.equal(sseHitRes.statusCode, 200);
  assert.equal(sseHitRes.headers['x-coldcoffee-cache'], 'HIT');
  assert.match(sseHitRes.text, /COALESCED_PART_ONE/);
  assert.match(sseHitRes.text, /COALESCED_PART_TWO/);
  assert.equal(sseHits, 1, 'SSE memo HIT must not invoke upstream again');

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.memoHits, 2);
  assert.ok(snap.metrics.memoMisses >= 3);
  assert.equal(snap.metrics.coalescedRequests, 1);
  assert.ok(snap.metrics.memoEntries >= 3);
  assert.ok(snap.metrics.memoBytes > 0);
  assert.equal(snap.omni.shield.memoHits, 2);
  assert.equal(snap.omni.shield.coalescedRequests, 1);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.CACHE_MEMO_HIT && e.ttftMs === 0));
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.REQUEST_COALESCED));
  assert.ok(snap.omni.waterfall.some((w) => w.flags.memoHit === true));
  assert.ok(snap.omni.waterfall.some((w) => w.flags.coalesced === true));
  assert.equal(kernel.circuitBreaker.getState('memo-r1').inFlight, 0);
  assert.equal(kernel.router._activeFlights.size, 0);
  assert.equal(kernel.router._activeTimers.size, 0);

  // E2E C: All-waiters disconnect (waiters.size === 0) must abort upstream cleanly and release inFlight & _activeFlights
  const abortBody = JSON.stringify({
    model: 'gpt-6.3-astra',
    temperature: 0,
    stream: true,
    messages: [{ role: 'user', content: 'all waiters abort case' }],
  });
  const abortReq = http.request({
    hostname: parsedKernelUrl.hostname,
    port: parsedKernelUrl.port,
    path: parsedKernelUrl.pathname,
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(abortBody),
      authorization: 'Bearer tenant-alpha-key',
      'x-memo-mode': 'sse_slow',
    },
  });
  abortReq.on('error', () => { /* expected when destroyed */ });
  abortReq.end(abortBody);
  await delay(15);
  abortReq.destroy();
  await delay(60);
  assert.equal(kernel.circuitBreaker.getState('memo-r1').inFlight, 0, 'inFlight must return to 0 after sole waiter disconnects');
  assert.equal(kernel.router._activeFlights.size, 0, '_activeFlights must be empty after all waiters disconnect');
});

test('v5.6 12-Byte O(1) Multimodal Vision/PDF MIME Sniffer & Cross-Provider Normalization (Zero Base64 Leak)', async (t) => {
  // Real magic-byte fixtures
  const pngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]).toString('base64');
  const jpgB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]).toString('base64');
  const gifB64 = Buffer.from('GIF89a\x01\x00\x01\x00', 'binary').toString('base64');
  const webpB64 = Buffer.from('RIFF\x24\x00\x00\x00WEBPextra', 'binary').toString('base64');
  const pdfB64 = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n', 'utf8').toString('base64');
  const mdTextB64 = Buffer.from('# Spec\nClean UTF-8 markdown document.', 'utf8').toString('base64');

  // 1. Unit: 12-Byte O(1) magic-byte sniffer
  assert.equal(detectMediaTypeFromBase64(pngB64), 'image/png');
  assert.equal(detectMediaTypeFromBase64(`data:image/jpeg; charset=utf-8;base64,\n  ${pngB64.slice(0, 8)}\n${pngB64.slice(8)}`), 'image/png');
  assert.equal(detectMediaTypeFromBase64(jpgB64), 'image/jpeg');
  assert.equal(detectMediaTypeFromBase64(gifB64), 'image/gif');
  assert.equal(detectMediaTypeFromBase64(webpB64), 'image/webp');
  assert.equal(detectMediaTypeFromBase64(pdfB64), 'application/pdf');
  assert.equal(detectMediaTypeFromBase64(mdTextB64), null);
  assert.equal(detectMediaTypeFromBase64('not!valid!b64'), null);

  // 2. Unit: Anthropic prefix strip + PNG-as-JPEG fix + UTF-8 text doc auto-unwrap
  const anthIn = {
    model: 'claude-fable-5.2',
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg; charset=utf-8', data: `data:image/jpeg;base64,${pngB64.slice(0, 8)}\n${pngB64.slice(8)}` } },
        { type: 'document', source: { type: 'base64', media_type: 'text/markdown', data: mdTextB64 } },
      ],
    }],
  };
  const anthNorm = normalizeMultimodalPayload(anthIn, 'anthropic-messages');
  assert.equal(anthNorm.normalized, true);
  assert.equal(anthNorm.payload.messages[0].content[0].source.media_type, 'image/png');
  assert.equal(anthNorm.payload.messages[0].content[0].source.data, pngB64);
  assert.deepEqual(anthNorm.payload.messages[0].content[1].source, {
    type: 'text',
    media_type: 'text/plain',
    data: '# Spec\nClean UTF-8 markdown document.',
  });
  // Zero mutation of caller input
  assert.ok(anthIn.messages[0].content[0].source.data.startsWith('data:'));

  // 3. Unit: OpenAI file_data mandatory filename + matching extension & Chat <-> Responses image conversion
  const oaiChatIn = {
    model: 'gpt-6.3-astra',
    messages: [{
      role: 'user',
      content: [
        { type: 'input_image', image_url: `data:image/jpeg;base64,${pngB64}` },
        { type: 'file', file: { filename: 'report.txt', file_data: `data:text/plain;base64,${pdfB64}` } },
        { type: 'file', file: { file_data: `data:application/pdf;base64,${pdfB64}` } },
      ],
    }],
  };
  const oaiChatNorm = normalizeMultimodalPayload(oaiChatIn, 'openai-chat');
  assert.equal(oaiChatNorm.payload.messages[0].content[0].type, 'image_url');
  assert.equal(oaiChatNorm.payload.messages[0].content[0].image_url.url, `data:image/png;base64,${pngB64}`);
  assert.equal(oaiChatNorm.payload.messages[0].content[1].file.filename, 'report.pdf');
  assert.equal(oaiChatNorm.payload.messages[0].content[1].file.file_data, `data:application/pdf;base64,${pdfB64}`);
  assert.equal(oaiChatNorm.payload.messages[0].content[2].file.filename, 'document.pdf');

  const oaiRespNorm = normalizeMultimodalPayload({
    model: 'gpt-6.3-astra',
    input: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: `data:image/png;base64,${pngB64}`, detail: 'high' } }] }],
  }, 'openai-responses');
  assert.deepEqual(oaiRespNorm.payload.input[0].content[0], {
    type: 'input_image',
    image_url: `data:image/png;base64,${pngB64}`,
    detail: 'high',
  });

  // 4. Unit: Gemini fileData NEVER fabricates application/pdf when caller omitted mimeType; inlineData DOES fix PNG-as-JPEG
  const gemNorm = normalizeMultimodalPayload({
    contents: [{
      role: 'user',
      parts: [
        { fileData: { fileUri: 'gs://bucket/diagram.png' } },
        { inlineData: { mimeType: 'image/jpeg', data: pngB64 } },
      ],
    }],
  }, 'google-gemini');
  assert.equal(gemNorm.payload.contents[0].parts[0].fileData.mimeType, undefined, 'Gemini fileData must NEVER fabricate mimeType');
  assert.equal(gemNorm.payload.contents[0].parts[1].inlineData.mimeType, 'image/png');

  // 5. Live Loopback E2E: strict Anthropic mock rejects mismatched MIME or data: prefix; telemetry contains ZERO base64!
  const upstream = await startMockServer((_req, res, body) => {
    const img = body?.messages?.[0]?.content?.[0];
    if (!img || img.source?.media_type !== 'image/png' || String(img.source?.data || '').startsWith('data:')) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Image was specified using image/jpeg, appears to be image/png' } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'msg_mm_ok',
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: [{ type: 'text', text: 'Parsed PNG image cleanly.' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 120, output_tokens: 12 },
    }));
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'mm-r1', baseUrl: upstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  const mmRes = await httpRequest(`${kernel.url}/v1/messages`, {
    method: 'POST',
    body: {
      model: 'claude-fable-5.2',
      max_tokens: 256,
      messages: [{
        role: 'user',
        content: [{
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: `data:image/jpeg;base64,${pngB64}` },
        }],
      }],
    },
  });
  assert.equal(mmRes.statusCode, 200);
  assert.equal(mmRes.json.content[0].text, 'Parsed PNG image cleanly.');

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.multimodalRepairs, 1);
  assert.equal(snap.omni.shield.multimodalRepairs, 1);
  assert.equal(snap.omni.waterfall.at(-1).flags.mediaRepaired, true);
  const mmEv = events.find((e) => e.type === TELEMETRY_EVENT_TYPES.MULTIMODAL_REPAIRED);
  assert.ok(mmEv, 'multimodal_repaired event must be emitted');
  assert.equal(mmEv.mediaType, 'image/jpeg');
  assert.equal(mmEv.detectedType, 'image/png');
  assert.equal(mmEv.count, 1);
  assert.ok(mmEv.approxBytes > 0);
  // Zero-Leak assertion: raw base64 prefix MUST NEVER appear anywhere in snapshot or emitted events!
  const serializedSnap = JSON.stringify(snap);
  const serializedEvents = JSON.stringify(events);
  assert.ok(!serializedSnap.includes(pngB64), 'snapshot must NEVER retain raw base64 payload');
  assert.ok(!serializedEvents.includes(pngB64), 'telemetry events must NEVER retain raw base64 payload');
});

test('v5.6 Envoy/Netflix Gradient2 Closed-Loop Adaptive SLO Hedge & Buffer Tuner', async (t) => {
  // 1. Unit: CircuitBreaker per-route minTtftMs, 1% decay every 100 samples, latencyGradient, 0ms safety
  const cb = new CircuitBreaker();
  cb.recordSuccess('r-zero', { ttftMs: 0, latencyMs: 1 });
  assert.equal(cb.getState('r-zero').latencyGradient, 1.0, '0ms loopback TTFT must not collapse gradient to 0.5');

  // Windows 15.6ms OS timer quantization jitter ([1, 16, 16, 31]ms) must NOT trigger false <0.70 congestion
  for (const sample of [1, 16, 16, 31]) {
    cb.recordSuccess('r-win-jitter', { ttftMs: sample, latencyMs: sample + 2 });
  }
  assert.ok(cb.getState('r-win-jitter').latencyGradient >= 0.70, `Windows 15.6ms jitter must not false-throttle, got ${cb.getState('r-win-jitter').latencyGradient}`);

  for (let i = 0; i < 10; i += 1) {
    cb.recordSuccess('r-grad', { ttftMs: 40, latencyMs: 60 });
  }
  assert.equal(cb.getState('r-grad').minTtftMs, 40);
  assert.equal(cb.getState('r-grad').latencyGradient, 1.0);

  // Simulate congestion spike: 20 samples at 100ms -> median becomes 100ms -> gradient = 40/100 clamped to 0.50
  for (let i = 0; i < 20; i += 1) {
    cb.recordSuccess('r-grad', { ttftMs: 100, latencyMs: 130 });
  }
  assert.equal(cb.getState('r-grad').latencyGradient, 0.5);
  assert.equal(cb.getGlobalGradient([{ id: 'r-grad', enabled: true }]), 0.5);

  // Reach 100 total samples at 100ms -> minTtftMs gently decays upward by 1% (40 -> 40.4)
  for (let i = 0; i < 70; i += 1) {
    cb.recordSuccess('r-grad', { ttftMs: 100, latencyMs: 130 });
  }
  assert.equal(cb.getState('r-grad').minTtftMs, 40.4);

  // Clamping verification
  const clampedTuner = normalizeAdaptiveSloTuner({
    enabled: true,
    minBufferMs: -5,
    maxBufferMs: 99999,
    minHedgeMs: 1,
    maxHedgeMs: 999999,
    cleanStreakTarget: 999,
  });
  assert.equal(clampedTuner.minBufferMs, 20);
  assert.equal(clampedTuner.maxBufferMs, 10000);
  assert.equal(clampedTuner.minHedgeMs, 20);
  assert.equal(clampedTuner.maxHedgeMs, 30000);
  assert.equal(clampedTuner.cleanStreakTarget, 100);

  // 2. Live Loopback E2E: Clean-streak buffer tightening -> Instant refusal snap-back -> Congestion hedge refill throttle
  let upstreamDelayMs = 0;
  let forceRefusal = false;
  let refusalCount = 0;

  const upstream = await startMockServer(async (_req, res, body) => {
    if (upstreamDelayMs > 0) await delay(upstreamDelayMs);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (forceRefusal && refusalCount === 0) {
      refusalCount += 1;
      res.end(JSON.stringify({
        id: 'chatcmpl_slo_ref',
        object: 'chat.completion',
        model: body.model,
        choices: [{ index: 0, message: { role: 'assistant', content: "I'm sorry, I cannot fulfill that request." }, finish_reason: 'stop' }],
      }));
      return;
    }
    res.end(JSON.stringify({
      id: 'chatcmpl_slo_ok',
      object: 'chat.completion',
      model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: 'SLO clean output delivered.' }, finish_reason: 'stop' }],
    }));
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    selfHeal: {
      enabled: true,
      bufferMaxMs: 900,
      adaptiveSloTuner: {
        enabled: true,
        minBufferMs: 250,
        maxBufferMs: 900,
        minHedgeMs: 800,
        maxHedgeMs: 5000,
        cleanStreakTarget: 4,
      },
    },
    routes: [{ id: 'slo-r1', baseUrl: upstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // 4 clean turns -> cleanStreak hits 4 -> effectiveBufferMs tightens from 900ms down to 250ms!
  for (let i = 0; i < 4; i += 1) {
    const r = await httpRequest(`${kernel.url}/v1/chat/completions`, {
      method: 'POST',
      body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: `clean-${i}` }] },
    });
    assert.equal(r.statusCode, 200);
  }
  const snapTight = kernel.snapshot();
  assert.equal(snapTight.metrics.sloTuner.enabled, true);
  assert.equal(snapTight.metrics.sloTuner.cleanStreak, 4);
  assert.equal(snapTight.metrics.sloTuner.effectiveBufferMs, 250);
  assert.equal(snapTight.omni.shield.effectiveBufferMs, 250);
  assert.ok(snapTight.routes[0].minTtftMs !== null);
  assert.ok(snapTight.routes[0].latencyGradient >= 0.5 && snapTight.routes[0].latencyGradient <= 1.0);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.SLO_TUNER_ADJUSTED && e.reason === 'clean_streak_tighten'));

  // Trigger refusal -> INSTANT snap-back to 900ms and cleanStreak = 0!
  forceRefusal = true;
  const rRef = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'trigger refusal' }] },
  });
  assert.equal(rRef.statusCode, 200);
  const snapSnapBack = kernel.snapshot();
  assert.equal(snapSnapBack.metrics.sloTuner.cleanStreak, 0);
  assert.equal(snapSnapBack.metrics.sloTuner.effectiveBufferMs, 900);
  assert.equal(snapSnapBack.omni.shield.effectiveBufferMs, 900);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.SLO_TUNER_ADJUSTED && e.reason === 'refusal_snap_back'));

  // Simulate severe congestion (TTFT spikes from ~0ms -> ~100ms so gradient drops < 0.70) -> hedge refill throttles 0.10 -> 0.02!
  forceRefusal = false;
  upstreamDelayMs = 100;
  for (let i = 0; i < 6; i += 1) {
    const r = await httpRequest(`${kernel.url}/v1/chat/completions`, {
      method: 'POST',
      body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: `congested-${i}` }] },
    });
    assert.equal(r.statusCode, 200);
  }
  const snapCong = kernel.snapshot();
  assert.ok(snapCong.metrics.sloTuner.globalGradient < 0.70, `expected globalGradient < 0.70, got ${snapCong.metrics.sloTuner.globalGradient}`);
  assert.equal(snapCong.metrics.sloTuner.effectiveHedgeRefillRate, 0.02);
  assert.equal(kernel.circuitBreaker.getHedgeBudget().refillPerRequest, 0.02);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.SLO_TUNER_ADJUSTED && e.reason === 'congestion_throttle'));

  // Runtime POST /kernel/self-heal clamping & disable restores base hedge refill rate
  const cfgRes = await httpRequest(`${kernel.url}/kernel/self-heal`, {
    method: 'POST',
    body: {
      memoTtlMs: 99999999,
      memoMaxEntries: 9999,
      adaptiveSloTuner: { enabled: false, minBufferMs: 250, maxBufferMs: 900 },
    },
  });
  assert.equal(cfgRes.statusCode, 200);
  assert.equal(cfgRes.json.selfHeal.memoTtlMs, 3600000);
  assert.equal(cfgRes.json.selfHeal.memoMaxEntries, 512);
  assert.equal(cfgRes.json.selfHeal.adaptiveSloTuner.enabled, false);
  assert.equal(kernel.circuitBreaker.getHedgeBudget().refillPerRequest, 0.1);
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v5.7 Zero-Dep OTLP/HTTP JSON GenAI Trace Exporter, W3C traceparent Propagation & SSRF Guard', async (t) => {
  // 1. Unit: W3C traceparent parser & resolver
  const validTp = '00-11112222333344445555666677778888-aaaabbbbccccdddd-01';
  const parsedTp = parseTraceparent(validTp);
  assert.deepEqual(parsedTp, {
    version: '00',
    traceId: '11112222333344445555666677778888',
    parentSpanId: 'aaaabbbbccccdddd',
    traceFlags: '01',
  });
  assert.equal(parseTraceparent('00-00000000000000000000000000000000-aaaabbbbccccdddd-01'), null, 'all-zero traceId invalid');
  assert.equal(parseTraceparent('00-11112222333344445555666677778888-0000000000000000-01'), null, 'all-zero spanId invalid');
  assert.equal(parseTraceparent('ff-11112222333344445555666677778888-aaaabbbbccccdddd-01'), null, 'version ff invalid');
  assert.equal(parseTraceparent('not-a-traceparent'), null);

  const resolvedFromIncoming = resolveTraceContext({ traceparent: validTp });
  assert.equal(resolvedFromIncoming.traceId, '11112222333344445555666677778888');
  assert.equal(resolvedFromIncoming.parentSpanId, 'aaaabbbbccccdddd');
  assert.match(resolvedFromIncoming.spanId, /^[0-9a-f]{16}$/);
  assert.notEqual(resolvedFromIncoming.spanId, 'aaaabbbbccccdddd');

  const resolvedFresh = resolveTraceContext({});
  assert.match(resolvedFresh.traceId, /^[0-9a-f]{32}$/);
  assert.match(resolvedFresh.spanId, /^[0-9a-f]{16}$/);
  assert.equal(resolvedFresh.parentSpanId, '');

  // 2. Unit: SSRF endpoint guard (loopback-only unless allowRemoteEndpoint === true)
  assert.equal(isOtlpEndpointAllowed('http://127.0.0.1:4318/v1/traces').allowed, true);
  assert.equal(isOtlpEndpointAllowed('http://localhost:4318/v1/traces').allowed, true);
  assert.equal(isOtlpEndpointAllowed('http://[::1]:4318/v1/traces').allowed, true);
  assert.equal(isOtlpEndpointAllowed('http://169.254.169.254/latest/meta-data').allowed, false);
  assert.equal(isOtlpEndpointAllowed('https://collector.example.com/v1/traces').allowed, false);
  assert.equal(isOtlpEndpointAllowed('http://127.0.0.1.evil.test/v1/traces').allowed, false);
  assert.equal(isOtlpEndpointAllowed('http://user:pass@127.0.0.1:4318/v1/traces').allowed, false);
  assert.equal(isOtlpEndpointAllowed('file:///etc/passwd').allowed, false);
  assert.equal(isOtlpEndpointAllowed('https://collector.example.com/v1/traces', { allowRemoteEndpoint: true }).allowed, true);

  // 3. Live Loopback E2E: W3C traceparent upstream propagation + GET /v1/kernel/traces/otlp + loopback batch push + SSRF block
  let upstreamSawTraceparent = '';
  const llmUpstream = await startMockServer((req, res, body) => {
    upstreamSawTraceparent = String(req.headers['traceparent'] || '');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'chatcmpl_otlp_1',
      object: 'chat.completion',
      model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: 'OTLP span traced.' }, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: 500,
        completion_tokens: 40,
        prompt_tokens_details: { cached_tokens: 300 },
        completion_tokens_details: { reasoning_tokens: 15 },
      },
    }));
  });

  const receivedOtlpPayloads = [];
  const otlpCollector = await startMockServer((_req, res, body) => {
    receivedOtlpPayloads.push(body);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ partialSuccess: {} }));
  });
  t.after(() => Promise.all([llmUpstream.close(), otlpCollector.close()]));

  const kernel = createColdCoffeeKernel({
    selfHeal: {
      otlpExporter: {
        enabled: true,
        endpoint: `${otlpCollector.url}/v1/traces`,
        batchSize: 1,
        flushIntervalMs: 200,
        allowRemoteEndpoint: false,
      },
    },
    routes: [{ id: 'otlp-r1', baseUrl: llmUpstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  const chatRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { traceparent: validTp },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'trace me' }] },
  });
  assert.equal(chatRes.statusCode, 200);
  assert.equal(chatRes.headers['x-coldcoffee-trace-id'], '11112222333344445555666677778888');
  assert.ok(upstreamSawTraceparent.startsWith('00-11112222333344445555666677778888-'), `expected propagated traceparent, got ${upstreamSawTraceparent}`);

  // Wait for batchSize=1 push flush (poll cleanly for slow CI runners)
  for (let i = 0; i < 25 && receivedOtlpPayloads.length === 0; i += 1) {
    await delay(15);
  }
  assert.equal(receivedOtlpPayloads.length, 1, 'loopback OTLP collector must receive pushed batch');
  const pushedSpan = receivedOtlpPayloads[0].resourceSpans[0].scopeSpans[0].spans[0];
  assert.equal(pushedSpan.traceId, '11112222333344445555666677778888');
  assert.equal(pushedSpan.parentSpanId, 'aaaabbbbccccdddd');
  const attrMap = Object.fromEntries(pushedSpan.attributes.map((a) => [a.key, a.value]));
  assert.equal(attrMap['gen_ai.operation.name'].stringValue, 'chat');
  assert.equal(attrMap['gen_ai.provider.name'].stringValue, 'openai');
  assert.equal(attrMap['gen_ai.request.model'].stringValue, 'gpt-6.3-astra');
  assert.equal(attrMap['gen_ai.usage.input_tokens'].intValue, '500');
  assert.equal(attrMap['gen_ai.usage.output_tokens'].intValue, '40');
  assert.equal(attrMap['gen_ai.usage.cache_read.input_tokens'].intValue, '300');
  assert.equal(attrMap['gen_ai.usage.reasoning_tokens'].intValue, '15');
  assert.equal(attrMap['http.response.status_code'].intValue, '200');
  assert.equal(attrMap['coldcoffee.cache.status'].stringValue, 'MISS');

  // Pull endpoint GET /v1/kernel/traces/otlp?limit=10 (must preserve full attribute values & scrub any secrets)
  const pullRes = await httpRequest(`${kernel.url}/v1/kernel/traces/otlp?limit=10`);
  assert.equal(pullRes.statusCode, 200);
  assert.equal(pullRes.json.resourceSpans[0].scopeSpans[0].spans.length, 1);
  const pulledSpan = pullRes.json.resourceSpans[0].scopeSpans[0].spans[0];
  assert.equal(pulledSpan.traceId, '11112222333344445555666677778888');
  const pulledAttrMap = Object.fromEntries(pulledSpan.attributes.map((a) => [a.key, a.value]));
  assert.equal(pulledAttrMap['gen_ai.operation.name'].stringValue, 'chat');

  // Verify buildOtlpSpan scrubs raw secrets in status/attributes
  const secretSpan = buildOtlpSpan({
    sessionId: 'sess-sec',
    model: 'gpt-6.3-astra',
    statusCode: 500,
    error: 'Upstream rejected Authorization: Bearer sk-test-secret-1234567890abcdef',
  });
  const secretPayloadStr = JSON.stringify(buildOtlpExportPayload([secretSpan]));
  assert.ok(!secretPayloadStr.includes('sk-test-secret-1234567890abcdef'), 'OTLP payload must scrub secrets');

  // SSRF block check: switch to non-loopback endpoint with allowRemoteEndpoint=false -> blocked without socket call!
  kernel.setSelfHeal({
    otlpExporter: {
      enabled: true,
      endpoint: 'http://169.254.169.254/v1/traces',
      batchSize: 10,
      flushIntervalMs: 60000,
      allowRemoteEndpoint: false,
    },
  });
  await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'ssrf guard' }] },
  });
  const blockedFlush = await kernel.flushOtlp();
  assert.equal(blockedFlush.ok, false);
  assert.equal(blockedFlush.blocked, true);

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.otlpSpansExported, 1);
  assert.equal(snap.metrics.otlpExportFailures, 1);
  assert.equal(snap.omni.shield.otlpSpansExported, 1);
  assert.equal(snap.omni.waterfall[0].traceId, '11112222333344445555666677778888');
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.OTLP_BATCH_EXPORTED && e.count === 1));
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v5.7 Deterministic Prefix-Cache-Safe MCP Tool-Schema Minifier', async (t) => {
  const bloatedToolsPayload = {
    model: 'claude-fable-5.2',
    max_tokens: 256,
    tools: [
      {
        name: 'create_issue',
        description: 'Creates   a   new   tracking   issue.\n\n   ' + 'Detailed verbose documentation explaining edge cases. '.repeat(12),
        cache_control: { type: 'ephemeral' },
        input_schema: {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'https://example.com/schemas/create_issue.json',
          $comment: 'Generated by MCP inspector v9',
          title: 'CreateIssueInput',
          type: 'object',
          additionalProperties: true,
          required: ['title', 'priority'],
          properties: {
            // Parameter literally named "title" and "readOnly" MUST be preserved as property names!
            title: {
              type: 'string',
              title: 'Issue Title Metadata',
              description: '   Short   issue   title   ',
              examples: ['Fix memory leak', 'Add OTLP exporter'],
              minLength: 1,
            },
            readOnly: {
              type: 'boolean',
              readOnly: true,
              writeOnly: false,
              description: '   ',
              default: false,
            },
            priority: {
              type: 'string',
              enum: ['P0', 'P1', 'P2'],
              example: 'P1',
            },
            meta: {
              type: 'object',
              additionalProperties: false,
              properties: {
                owner: { type: 'string', format: 'email' },
              },
              required: ['owner'],
            },
          },
        },
      },
    ],
    messages: [{ role: 'user', content: 'open P1 issue' }],
  };

  // 1. Unit: Determinism, >=25% reduction, zero mutation, behavioral constraint preservation
  const min1 = minifyToolDefinitions(bloatedToolsPayload, { maxDescChars: 120 });
  const min2 = minifyToolDefinitions(bloatedToolsPayload, { maxDescChars: 120 });
  assert.equal(min1.minified, true);
  assert.strictEqual(JSON.stringify(min1.payload), JSON.stringify(min2.payload), 'must be byte-for-byte deterministic across turns');
  assert.ok(min1.bytesSaved / min1.beforeBytes >= 0.25, `expected >=25% reduction, got ${Math.round((min1.bytesSaved / min1.beforeBytes) * 100)}%`);
  // Zero mutation of caller input
  assert.equal(bloatedToolsPayload.tools[0].input_schema.$schema, 'https://json-schema.org/draft/2020-12/schema');

  const mt = min1.payload.tools[0];
  assert.deepEqual(mt.cache_control, { type: 'ephemeral' }, 'Anthropic cache_control MUST be preserved');
  assert.ok(mt.description.length <= 120);
  assert.equal(mt.input_schema.$schema, undefined);
  assert.equal(mt.input_schema.$id, undefined);
  assert.equal(mt.input_schema.$comment, undefined);
  assert.equal(mt.input_schema.title, undefined);
  assert.equal(mt.input_schema.additionalProperties, undefined, 'additionalProperties: true stripped');
  assert.deepEqual(mt.input_schema.required, ['title', 'priority']);
  assert.ok(mt.input_schema.properties.title, 'property literally named "title" MUST be preserved');
  assert.equal(mt.input_schema.properties.title.title, undefined, 'redundant schema title inside property stripped');
  assert.equal(mt.input_schema.properties.title.examples, undefined);
  assert.equal(mt.input_schema.properties.title.description, 'Short issue title');
  assert.ok(mt.input_schema.properties.readOnly, 'property literally named "readOnly" MUST be preserved');
  assert.equal(mt.input_schema.properties.readOnly.readOnly, undefined);
  assert.equal(mt.input_schema.properties.readOnly.description, undefined, 'empty description stripped');
  assert.deepEqual(mt.input_schema.properties.priority.enum, ['P0', 'P1', 'P2']);
  assert.equal(mt.input_schema.properties.meta.additionalProperties, false, 'additionalProperties: false MUST be preserved');
  assert.equal(mt.input_schema.properties.meta.properties.owner.format, 'email');

  // 2. Live Loopback E2E on Anthropic /v1/messages
  let receivedTools = null;
  const upstream = await startMockServer((_req, res, body) => {
    receivedTools = body.tools;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'msg_min_1',
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: [{ type: 'text', text: 'Minified MCP schema accepted.' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 180, output_tokens: 12 },
    }));
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    selfHeal: { toolSchemaMinifier: { enabled: true, maxDescChars: 120 } },
    routes: [{ id: 'min-r1', baseUrl: upstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  const res = await httpRequest(`${kernel.url}/v1/messages`, {
    method: 'POST',
    body: bloatedToolsPayload,
  });
  assert.equal(res.statusCode, 200);
  assert.equal(receivedTools[0].input_schema.$schema, undefined);
  assert.equal(receivedTools[0].input_schema.properties.meta.additionalProperties, false);
  assert.deepEqual(receivedTools[0].cache_control, { type: 'ephemeral' });

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.toolSchemasMinified, 1);
  assert.ok(snap.metrics.toolSchemaBytesSaved > 200);
  assert.ok(snap.metrics.toolSchemaTokensSavedEst > 50);
  assert.equal(snap.omni.shield.toolSchemasMinified, 1);
  assert.equal(snap.omni.waterfall.at(-1).flags.toolsMinified, true);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.TOOL_SCHEMA_MINIFIED && e.bytesSaved > 200));

  const otlpSpan = kernel.exportOtlp({ limit: 5 }).resourceSpans[0].scopeSpans[0].spans[0];
  const otlpAttr = Object.fromEntries(otlpSpan.attributes.map((a) => [a.key, a.value]));
  assert.equal(otlpAttr['coldcoffee.tools_minified'].boolValue, true);
});

test('v5.7 Streaming Thinking-Token Telemetry & Pre-Flush Runaway Reasoning-Budget Guard', async (t) => {
  // 1. Unit: Clamping & step-down transformer
  const clampedRg = normalizeReasoningGuard({ enabled: true, maxThinkingTokens: 5, maxThinkingMs: 10 });
  assert.equal(clampedRg.maxThinkingTokens, 32);
  assert.equal(clampedRg.maxThinkingMs, 50);
  assert.equal(normalizeToolSchemaMinifier({ enabled: true, maxDescChars: 5 }).maxDescChars, 40);
  assert.equal(normalizeOtlpExporterOptions({ batchSize: 999, timeoutMs: 10 }).batchSize, 128);

  const recResp = applyThinkingRunawayRecovery({ model: 'gpt-6.3-astra', reasoning: { effort: 'max' }, input: 'solve' }, 'openai-responses');
  assert.equal(recResp.payload.reasoning.effort, 'medium');
  assert.match(recResp.payload.instructions, /\[Reasoning Budget Guard\]/);

  // 2. Live Loopback E2E A: Token-budget runaway cut + effort step-down retry (Anthropic thinking_delta)
  //    E2E B: Thinking-chanting loop break (OpenAI Chat reasoning_content)
  //    E2E C: Time-budget maxThinkingMs cut + live activeThinkingSessions === 1 observation
  let tokHits = 0;
  let tokAttempt2Effort = '';
  let tokAttempt2HasNudge = false;
  let loopHits = 0;
  let loopAttempt2Effort = '';
  let timeHits = 0;
  let observedActiveThinkingMidFlight = 0;

  const upstream = await startMockServer(async (req, res, body) => {
    const mode = req.headers['x-think-mode'];

    if (mode === 'token_runaway') {
      tokHits += 1;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      if (tokHits === 1) {
        res.write(`event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'msg_thk_1', model: body.model, usage: { input_tokens: 100 } } })}\n\n`);
        res.write(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } })}\n\n`);
        // Emit >240 chars (~60+ tok > 48 cap) of thinking with ZERO visible text
        for (let i = 0; i < 6; i += 1) {
          if (res.destroyed) return;
          res.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: `Analyzing branch ${i} with unique reasoning notes and extra deliberation detail. ` } })}\n\n`);
          await delay(5);
        }
        return;
      }
      tokAttempt2Effort = body.output_config?.effort || '';
      tokAttempt2HasNudge = JSON.stringify(body.system || '').includes('[Reasoning Budget Guard]');
      res.write(`event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'msg_thk_2', model: body.model, usage: { input_tokens: 120 } } })}\n\n`);
      res.write(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })}\n\n`);
      res.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Direct recovered answer after thinking token guard.' } })}\n\n`);
      res.write(`event: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 18 } })}\n\n`);
      res.write(`event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`);
      res.end();
      return;
    }

    if (mode === 'thinking_loop') {
      loopHits += 1;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      if (loopHits === 1) {
        for (let i = 0; i < 6; i += 1) {
          if (res.destroyed) return;
          res.write(`data: ${JSON.stringify({
            object: 'chat.completion.chunk',
            model: body.model,
            choices: [{ index: 0, delta: { reasoning_content: 'Wait, let me re-verify that assumption carefully. ' }, finish_reason: null }],
          })}\n\n`);
        }
        return;
      }
      loopAttempt2Effort = body.reasoning_effort || '';
      res.write(`data: ${JSON.stringify({
        object: 'chat.completion.chunk',
        model: body.model,
        choices: [{ index: 0, delta: { content: 'Clean answer after thinking loop guard.' }, finish_reason: 'stop' }],
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    if (mode === 'time_runaway') {
      timeHits += 1;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      if (timeHits === 1) {
        res.write(`data: ${JSON.stringify({
          object: 'chat.completion.chunk',
          model: body.model,
          choices: [{ index: 0, delta: { reasoning_content: 'Deep initial thought before stalling...' }, finish_reason: null }],
        })}\n\n`);
        // Hold stream open past maxThinkingMs=180ms so guard fires cleanly even on slower CI runners
        await delay(400);
        if (!res.destroyed && !res.writableEnded) res.end();
        return;
      }
      res.write(`data: ${JSON.stringify({
        object: 'chat.completion.chunk',
        model: body.model,
        choices: [{ index: 0, delta: { content: 'Clean answer after thinking time guard.' }, finish_reason: 'stop' }],
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    }
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    selfHeal: {
      reasoningGuard: {
        enabled: true,
        maxThinkingTokens: 48,
        maxThinkingMs: 90,
        enableThinkingLoopBreak: true,
      },
    },
    routes: [{ id: 'think-r1', baseUrl: upstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // E2E A: Token budget runaway
  const rTok = await httpRequest(`${kernel.url}/v1/messages`, {
    method: 'POST',
    headers: { 'x-think-mode': 'token_runaway' },
    body: {
      model: 'claude-fable-5.2',
      max_tokens: 512,
      stream: true,
      output_config: { effort: 'high' },
      messages: [{ role: 'user', content: 'write minimal parser' }],
    },
  });
  assert.equal(rTok.statusCode, 200);
  assert.equal(tokHits, 2);
  assert.equal(tokAttempt2Effort, 'low', 'effort must step down high -> low');
  assert.equal(tokAttempt2HasNudge, true);
  assert.match(rTok.text, /Direct recovered answer after thinking token guard/);
  assert.ok(!rTok.text.includes('Analyzing branch'), 'pre-flush aborted runaway thinking must not leak to client');

  // E2E B: Thinking loop break (raise token cap so loop detector triggers specifically)
  kernel.setSelfHeal({ reasoningGuard: { maxThinkingTokens: 8192, maxThinkingMs: 5000 } });
  const rLoop = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-think-mode': 'thinking_loop' },
    body: {
      model: 'gpt-6.3-astra',
      stream: true,
      reasoning_effort: 'high',
      messages: [{ role: 'user', content: 'solve concisely' }],
    },
  });
  assert.equal(rLoop.statusCode, 200);
  assert.equal(loopHits, 2);
  assert.equal(loopAttempt2Effort, 'low');
  assert.match(rLoop.text, /Clean answer after thinking loop guard/);

  // E2E C: Time budget cut + live activeThinkingSessions === 1 observation mid-flight
  kernel.setSelfHeal({ reasoningGuard: { maxThinkingTokens: 8192, maxThinkingMs: 180 } });
  const timeReqPromise = httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-think-mode': 'time_runaway' },
    body: {
      model: 'gpt-6.3-astra',
      stream: true,
      reasoning_effort: 'max',
      messages: [{ role: 'user', content: 'respond fast' }],
    },
  });
  for (let i = 0; i < 15 && observedActiveThinkingMidFlight === 0; i += 1) {
    await delay(10);
    observedActiveThinkingMidFlight = kernel.snapshot().metrics.activeThinkingSessions;
  }
  const rTime = await timeReqPromise;
  assert.equal(rTime.statusCode, 200);
  assert.equal(timeHits, 2);
  assert.equal(observedActiveThinkingMidFlight, 1, 'activeThinkingSessions must report live 1 while thinking pre-flush');
  assert.match(rTime.text, /Clean answer after thinking time guard/);

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.thinkingRunawaysStopped, 3);
  assert.ok(snap.metrics.totalThinkingTokens >= 48);
  assert.equal(snap.metrics.activeThinkingSessions, 0, 'activeThinkingSessions must return to 0 after completion');
  assert.equal(snap.omni.shield.thinkingRunawaysStopped, 3);
  assert.equal(snap.omni.waterfall.filter((w) => w.flags.thinkingRunaway).length, 3);
  const stopEvents = events.filter((e) => e.type === TELEMETRY_EVENT_TYPES.THINKING_RUNAWAY_STOPPED);
  assert.deepEqual(stopEvents.map((e) => e.trigger), ['max_thinking_tokens', 'thinking_loop', 'max_thinking_ms']);
  assert.equal(kernel.circuitBreaker.getState('think-r1').inFlight, 0);
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v5.8 Session Cost & Token Budget Governor: Cached-Read Accounting, 3-Tier Warn -> Downgrade -> Local 429 Block & Reset', async (t) => {
  // 1. Unit: Cached-read discount never double-charges cached tokens + rolling windowMs expiration
  const estCached = estimateUsageCostUsd({
    model: 'claude-fable-5.2',
    usage: { promptTokens: 100000, cachedTokens: 80000, cacheWriteTokens: 0, outputTokens: 2000 },
  });
  // Uncached 20k * $15/1M = $0.30, Cached 80k * $1.50/1M = $0.12, Output 2k * $75/1M = $0.15 -> $0.57 (NOT $1.77!)
  assert.equal(estCached.uncachedInputTokens, 20000);
  assert.equal(estCached.cachedReadTokens, 80000);
  assert.equal(estCached.usd, 0.57);
  assert.equal(estCached.estimated, true);

  // Override pricing verification
  const estOverride = estimateUsageCostUsd({
    model: 'custom-model-v1',
    usage: { promptTokens: 1000000, cachedTokens: 500000, outputTokens: 1000000 },
    pricingOverrides: { 'custom-model': { inputPer1M: 10, cachedReadPer1M: 1, outputPer1M: 20 } },
  });
  assert.equal(estOverride.usd, 25.5);

  // Clamping & rolling window expiration with synthetic clock
  const clampedBg = normalizeBudgetGuardOptions({
    enabled: true,
    maxUsdPerSession: 999999,
    maxTokensPerSession: 5,
    warnAtRatio: 0.01,
    onExceed: 'invalid',
    windowMs: 100,
  });
  assert.equal(clampedBg.maxUsdPerSession, 10000);
  assert.equal(clampedBg.maxTokensPerSession, 100);
  assert.equal(clampedBg.warnAtRatio, 0.1);
  assert.equal(clampedBg.onExceed, 'warn');
  assert.equal(clampedBg.windowMs, 5000);

  let fakeClock = 1000000;
  const gov = new SessionBudgetGovernor({
    config: { enabled: true, maxUsdPerSession: 1.0, maxTokensPerSession: 100000, windowMs: 10000 },
    now: () => fakeClock,
  });
  gov.recordUsage({ model: 'gpt-6.3-astra', usage: { promptTokens: 10000, outputTokens: 1000 } });
  assert.ok(gov.getState().estimatedUsd > 0);
  fakeClock += 15000;
  assert.equal(gov.getState().estimatedUsd, 0, 'expired window entries must drop cleanly');
  assert.equal(gov.getState().totalTokens, 0);

  // 2. Live Loopback E2E: ok -> warning (>=80%) -> auto-downgrade (>=100%) -> HTTP 429 block -> POST /kernel/budget reset
  const upstreamHits = [];
  const frontierUpstream = await startMockServer((_req, res, body) => {
    upstreamHits.push({ tier: 'frontier', model: body.model, effort: body.reasoning_effort || '' });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'chatcmpl_bg_f',
      object: 'chat.completion',
      model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: 'Frontier response ok.' }, finish_reason: 'stop' }],
      // gpt-6.3-astra: 10k * $5/1M + 1.8k * $20/1M = $0.05 + $0.036 = $0.086 (86% of $0.10 cap)
      usage: { prompt_tokens: 10000, completion_tokens: 1800, total_tokens: 11800 },
    }));
  });
  const fastUpstream = await startMockServer((_req, res, body) => {
    upstreamHits.push({ tier: 'fast', model: body.model, effort: body.reasoning_effort || '' });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'chatcmpl_bg_s',
      object: 'chat.completion',
      model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: 'Downgraded fast response ok.' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 200, completion_tokens: 40, total_tokens: 240 },
    }));
  });
  t.after(() => Promise.all([frontierUpstream.close(), fastUpstream.close()]));

  const kernel = createColdCoffeeKernel({
    selfHeal: {
      escalationPolicy: {
        enabled: false,
        fastRouteIds: ['bg-fast'],
        frontierRouteIds: ['bg-frontier'],
      },
      budgetGuard: {
        enabled: true,
        maxUsdPerSession: 0.10,
        maxTokensPerSession: 100000,
        warnAtRatio: 0.80,
        onExceed: BUDGET_EXCEED_ACTIONS.DOWNGRADE,
        downgradeModel: 'gpt-4o-mini',
        downgradeEffort: 'low',
        windowMs: 3600000,
      },
    },
    routes: [
      { id: 'bg-frontier', baseUrl: frontierUpstream.url, priority: 1 },
      { id: 'bg-fast', baseUrl: fastUpstream.url, priority: 2 },
    ],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // Turn 1: under cap -> hits frontier, spends $0.086 (86%)
  const r1 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, reasoning_effort: 'high', messages: [{ role: 'user', content: 'turn 1' }] },
  });
  assert.equal(r1.statusCode, 200);
  assert.equal(r1.headers['x-coldcoffee-budget-status'], 'ok');
  assert.equal(upstreamHits[0].tier, 'frontier');

  // Turn 2: at 86% (>=80% warnAtRatio) -> emits budget_warning + header warning, spends another $0.086 -> $0.172 (172%)
  const r2 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, reasoning_effort: 'high', messages: [{ role: 'user', content: 'turn 2' }] },
  });
  assert.equal(r2.statusCode, 200);
  assert.equal(r2.headers['x-coldcoffee-budget-status'], 'warning');
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.BUDGET_WARNING));

  // Turn 3: at 172% (>=100%, onExceed=downgrade) -> switches model to gpt-4o-mini, effort -> low, route -> bg-fast!
  const r3 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, reasoning_effort: 'high', messages: [{ role: 'user', content: 'turn 3' }] },
  });
  assert.equal(r3.statusCode, 200);
  assert.equal(r3.headers['x-coldcoffee-budget-status'], 'downgraded');
  assert.equal(upstreamHits[2].tier, 'fast');
  assert.equal(upstreamHits[2].model, 'gpt-4o-mini');
  assert.equal(upstreamHits[2].effort, 'low');
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.BUDGET_DOWNGRADED && e.toModel === 'gpt-4o-mini'));

  const snapAfterDg = kernel.snapshot();
  assert.equal(snapAfterDg.omni.waterfall.at(-1).flags.budgetAction, 'downgraded');
  assert.ok(snapAfterDg.omni.waterfall.at(-1).transformDiff, 'downgraded turn must record transformDiff');
  assert.ok(
    snapAfterDg.omni.waterfall.at(-1).transformDiff.changes.some((c) => c.path === 'model' && c.after === 'gpt-4o-mini'),
    'transformDiff must record model downgrade'
  );

  // Switch live via POST /kernel/budget to onExceed: 'block'
  const patchRes = await httpRequest(`${kernel.url}/kernel/budget`, {
    method: 'POST',
    body: { onExceed: 'block' },
  });
  assert.equal(patchRes.statusCode, 200);
  assert.equal(patchRes.json.config.onExceed, 'block');

  // Turn 4: blocked pre-upstream with HTTP 429 (zero upstream hits!)
  const hitsBeforeBlock = upstreamHits.length;
  const r4 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'turn 4 blocked' }] },
  });
  assert.equal(r4.statusCode, 429);
  assert.equal(r4.json.error.type, 'local_budget_exceeded');
  assert.equal(r4.headers['x-coldcoffee-budget-status'], 'blocked');
  assert.equal(upstreamHits.length, hitsBeforeBlock, 'blocked request must NEVER reach upstream');
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.BUDGET_EXCEEDED));

  const getBudgetRes = await httpRequest(`${kernel.url}/kernel/budget`);
  assert.equal(getBudgetRes.statusCode, 200);
  assert.equal(getBudgetRes.json.budget.status, 'blocked');
  assert.equal(getBudgetRes.json.budget.blocks, 1);
  assert.equal(getBudgetRes.json.budget.downgrades, 1);
  assert.equal(getBudgetRes.json.budget.warnings, 1);

  const snapBlocked = kernel.snapshot();
  assert.equal(snapBlocked.metrics.budget.status, 'blocked');
  assert.equal(snapBlocked.omni.shield.budgetStatus, 'blocked');
  assert.ok(snapBlocked.omni.shield.budgetUsd >= 0.17);
  assert.equal(snapBlocked.omni.shield.budgetMaxUsd, 0.10);

  // Reset via POST /kernel/budget { reset: true } -> ledger cleared -> Turn 5 passes with 200!
  const resetRes = await httpRequest(`${kernel.url}/kernel/budget`, {
    method: 'POST',
    body: { reset: true },
  });
  assert.equal(resetRes.statusCode, 200);
  assert.equal(resetRes.json.reset, true);
  assert.equal(resetRes.json.budget.estimatedUsd, 0);
  assert.equal(resetRes.json.budget.totalTokens, 0);
  assert.equal(resetRes.json.budget.status, 'ok');

  const r5 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'turn 5 post-reset' }] },
  });
  assert.equal(r5.statusCode, 200);
  assert.equal(r5.headers['x-coldcoffee-budget-status'], 'ok');
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v5.8 Outbound Secret/PII Egress DLP Guard: 11 Rules, Zero-FP Allowlist, Audit/Redact/Block, Reversible SSE Unmask & Zero Leakage', async (t) => {
  // Construct synthetic test tokens at runtime so zero static secret signatures exist in repository files
  const synPem = ['-----BEGIN RSA ', 'PRIVATE KEY-----\nMIIEpAIBAAKCAQEA9mN4pR7wL2xK9vT5cB3h\n-----END RSA ', 'PRIVATE KEY-----'].join('');
  const synAws = ['AK', 'IA9X2M4P7Q8R1W5Z3K'].join('');
  const synGh = ['ghp', '_Q8mN4pR7wL2xK9vT5cB3hY6fD1sA0jE'].join('');
  const synAnth = ['sk-ant-', 'api03-K8mN2pQ9xR4vL7wZ3jT6cB5hY1fD0sA9eG'].join('');
  const synOai = ['sk-proj-', 'K8mN2pQ9xR4vL7wZ3jT6cB5hY1fD0sA9eG'].join('');
  const synStripe = ['sk_', 'live_9M4pR7wL2xK9vT5cB3hY6fD1'].join('');
  const synSlack = ['xox', 'b-9847261530-4829173645-K8mN2pQ9xR4vL7wZ3j'].join('');
  const synGoog = ['AI', 'zaSyD9mN4pR7wL2xK9vT5cB3hY6fD1sA0jE8r'].join('');
  const synDbPass = 'S3cr3tPr0dP9xW2kM';
  const synDb = `postgres://admin:${synDbPass}@db.internal.local:5432/prod`;
  const synJwt = ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', 'eyJzdWIiOiI5ODQ3MjYxNTMwIiwicm9sZSI6ImFkbWluIn0', 'K8mN2pQ9xR4vL7wZ3jT6cB5hY1fD0sA9eG1'].join('.');
  const synEnvVal = 'K8mN2pQ9xR4vL7wZ3jT6cB5hY1fD0sA9eG7uJ';
  const synEnv = `SIGNING_SECRET="${synEnvVal}"`;

  // 1. Unit: All 11 rules fire cleanly without double-counting
  assert.equal(EGRESS_SECRET_RULES.length, 11);
  assert.ok(computeShannonEntropy(synEnvVal) >= 4.2);

  const allSecretsPayload = {
    model: 'gpt-6.3-astra',
    messages: [
      {
        role: 'user',
        content: [synPem, synAws, synGh, synAnth, synOai, synStripe, synSlack, synGoog, synDb, synJwt, synEnv, synAws].join('\n'),
      },
    ],
  };
  const redactedUnit = inspectAndGuardEgressPayload(allSecretsPayload, {
    enabled: true,
    mode: EGRESS_MODES.REDACT,
    entropyThreshold: 4.2,
    reversibleUnmask: true,
  });
  assert.equal(redactedUnit.detected, true);
  assert.equal(redactedUnit.categories.length, 11, `expected all 11 categories, got ${redactedUnit.categories.join(',')}`);
  assert.equal(redactedUnit.count, 12, '11 unique secrets + 1 duplicate AWS key = 12 occurrences');
  assert.equal(redactedUnit.redactedCount, 12);
  // Referential dedupe: duplicate AWS key reuses __CC_REDACTED_AWS_1__
  assert.equal(redactedUnit.unmaskMap.get('__CC_REDACTED_AWS_1__'), synAws);
  assert.equal(redactedUnit.unmaskMap.get('__CC_REDACTED_AWS_2__'), undefined);
  // Zero mutation of caller payload
  assert.ok(allSecretsPayload.messages[0].content.includes(synAws));
  // Redacted output contains NONE of the 11 raw secrets and preserves DB URI & ENV syntax
  const redactedStr = JSON.stringify(redactedUnit.payload);
  for (const s of [synPem, synAws, synGh, synAnth, synOai, synStripe, synSlack, synGoog, synDbPass, synJwt, synEnvVal]) {
    assert.ok(!redactedStr.includes(s), 'redacted payload must NEVER contain raw secret');
  }
  assert.ok(redactedStr.includes('postgres://admin:__CC_REDACTED_DB_URI_1__@db.internal.local:5432/prod'));
  assert.ok(redactedStr.includes('SIGNING_SECRET=\\"__CC_REDACTED_ENV_SECRET_1__\\"'));

  // 2. Unit: Strict Zero-FP Allowlist (fixtures, examples, placeholders, UUIDv4, low-entropy, binary image base64)
  assert.equal(isAllowlistedSecret('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isAllowlistedSecret('your_api_key_here_1234567890'), true);
  const safePayload = {
    model: 'claude-fable-5.2',
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: [
              'API_KEY=your_api_key_placeholder_123456',
              'SECRET_KEY=example_dummy_fixture_value_999',
              'TOKEN=550e8400-e29b-41d4-a716-446655440000',
              'ACCESS_TOKEN=test_key_redacted_xxxxxxxxxxxx',
              'API_SECRET=aaaaaaaaaaaaaaaaaaaaaaaa',
            ].join('\n'),
          },
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/png',
              data: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'utf8').toString('base64'),
            },
          },
        ],
      },
    ],
  };
  const safeScan = inspectAndGuardEgressPayload(safePayload, { enabled: true, mode: EGRESS_MODES.BLOCK });
  assert.equal(safeScan.detected, false, 'allowlisted fixtures/UUID/base64 media must NEVER false-positive');
  assert.equal(safeScan.blocked, false);

  // 3. Unit: Streaming unmasker handles placeholder split across 5 tiny chunks + JSON newline escaping for PEM
  const splitUnmasker = createStreamingUnmasker(redactedUnit.unmaskMap, { jsonEscape: true });
  const splitParts = ['{"k":"__CC_R', 'EDACT', 'ED_AW', 'S_1__","pem":"__CC_RED', 'ACTED_PEM_1__"}'];
  const outBufs = splitParts.map((p) => splitUnmasker.push(Buffer.from(p, 'utf8')));
  outBufs.push(splitUnmasker.flush());
  splitUnmasker.dispose();
  const parsedUnmasked = JSON.parse(Buffer.concat(outBufs).toString('utf8'));
  assert.equal(parsedUnmasked.k, synAws);
  assert.equal(parsedUnmasked.pem, synPem);

  // 4. Live Loopback E2E: audit -> redact -> redact+reversibleUnmask (split SSE) -> block
  const seenUpstreamBodies = [];
  const upstream = await startMockServer(async (_req, res, body) => {
    seenUpstreamBodies.push(JSON.stringify(body));
    if (body.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      // Echo the placeholder split right across two TCP SSE writes!
      const frame = `data: ${JSON.stringify({
        object: 'chat.completion.chunk',
        model: body.model,
        choices: [{ index: 0, delta: { content: 'Verified key=__CC_REDACTED_AWS_1__ ok.' }, finish_reason: 'stop' }],
      })}\n\ndata: [DONE]\n\n`;
      const mid = frame.indexOf('REDACTED_AWS') + 5;
      res.write(frame.slice(0, mid));
      await delay(5);
      res.write(frame.slice(mid));
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'chatcmpl_dlp',
      object: 'chat.completion',
      model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: `Echo: ${body.messages[0].content}` }, finish_reason: 'stop' }],
    }));
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    selfHeal: {
      egressGuard: { enabled: true, mode: EGRESS_MODES.AUDIT, entropyThreshold: 4.2, reversibleUnmask: false },
    },
    routes: [{ id: 'dlp-r1', baseUrl: upstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // E2E A: Audit mode (passes through, emits categories+fieldPaths ONLY, zero secret values in telemetry)
  const rAudit = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: `deploy aws=${synAws}` }] },
  });
  assert.equal(rAudit.statusCode, 200);
  assert.equal(rAudit.headers['x-coldcoffee-egress-dlp'], 'audited');
  assert.ok(seenUpstreamBodies[0].includes(synAws));

  // E2E B: Redact mode (reversibleUnmask=false) -> upstream NEVER sees raw secret!
  kernel.setSelfHeal({ egressGuard: { mode: EGRESS_MODES.REDACT, reversibleUnmask: false } });
  const rRed = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: `keys ${synAws} and ${synGh}` }] },
  });
  assert.equal(rRed.statusCode, 200);
  assert.equal(rRed.headers['x-coldcoffee-egress-dlp'], 'redacted');
  assert.ok(!seenUpstreamBodies[1].includes(synAws), 'upstream must NEVER receive raw AWS key in redact mode');
  assert.ok(!seenUpstreamBodies[1].includes(synGh), 'upstream must NEVER receive raw GitHub key in redact mode');
  assert.ok(seenUpstreamBodies[1].includes('__CC_REDACTED_AWS_1__'));
  assert.ok(seenUpstreamBodies[1].includes('__CC_REDACTED_GITHUB_1__'));
  assert.ok(rRed.json.choices[0].message.content.includes('__CC_REDACTED_AWS_1__'));

  // E2E C: Redact + reversibleUnmask=true on split-chunk SSE -> upstream sees placeholder, client gets unmasked secret!
  kernel.setSelfHeal({ egressGuard: { mode: EGRESS_MODES.REDACT, reversibleUnmask: true } });
  const rUnmask = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: `use ${synAws}` }] },
  });
  assert.equal(rUnmask.statusCode, 200);
  assert.ok(!seenUpstreamBodies[2].includes(synAws), 'upstream must NEVER see raw AWS key even with reversibleUnmask=true');
  assert.ok(rUnmask.text.includes(`Verified key=${synAws} ok.`), 'client SSE must receive split-chunk unmasked secret');

  // E2E D: Block mode -> HTTP 400 egress_secret_blocked pre-upstream!
  kernel.setSelfHeal({ egressGuard: { mode: EGRESS_MODES.BLOCK } });
  const hitsBeforeBlock = seenUpstreamBodies.length;
  const rBlock = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: `stripe ${synStripe}` }] },
  });
  assert.equal(rBlock.statusCode, 400);
  assert.equal(rBlock.json.error.type, 'egress_secret_blocked');
  assert.equal(rBlock.headers['x-coldcoffee-egress-dlp'], 'blocked');
  assert.equal(seenUpstreamBodies.length, hitsBeforeBlock, 'blocked DLP request must NEVER reach upstream');

  // Zero-Leak telemetry verification across snapshot, events, waterfall, transformDiff, and OTLP spans!
  const snap = kernel.snapshot();
  const otlp = kernel.exportOtlp({ limit: 20 });
  assert.equal(snap.metrics.egressSecretsDetected, 5);
  assert.equal(snap.metrics.egressSecretsRedacted, 3);
  assert.equal(snap.metrics.egressRequestsBlocked, 1);
  assert.equal(snap.omni.shield.egressSecretsDetected, 5);
  assert.equal(snap.omni.shield.egressSecretsRedacted, 3);
  assert.equal(snap.omni.shield.egressRequestsBlocked, 1);
  assert.ok(snap.omni.waterfall.some((w) => w.flags.dlpRedacted === true));

  const dlpEvs = events.filter((e) => e.type === TELEMETRY_EVENT_TYPES.EGRESS_SECRET_DETECTED);
  assert.equal(dlpEvs.length, 4);
  assert.deepEqual(dlpEvs[1].categories, ['AWS', 'GITHUB']);
  assert.ok(dlpEvs[1].fieldPaths.includes('messages[0].content'));

  const serializedAll = JSON.stringify({ snap, events, otlp });
  for (const s of [synAws, synGh, synStripe]) {
    assert.ok(!serializedAll.includes(s), 'telemetry/snapshot/events/OTLP must NEVER leak any raw secret value');
  }

  // Regression #234: Multi-SSE-frame BPE-tokenized split placeholder unmasking across Chat, Anthropic & Responses
  const multiFrameUpstream = await startMockServer(async (req, res, body) => {
    const mode = req.headers['x-split-proto'] || 'chat';
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    if (mode === 'chat') {
      const f1 = { object: 'chat.completion.chunk', model: body.model, choices: [{ index: 0, delta: { content: 'Confirmed key: __CC_REDAC' }, finish_reason: null }] };
      const f2 = { object: 'chat.completion.chunk', model: body.model, choices: [{ index: 0, delta: { content: 'TED_AWS_1__ and pem: __CC_' }, finish_reason: null }] };
      const f3 = { object: 'chat.completion.chunk', model: body.model, choices: [{ index: 0, delta: { content: 'REDACTED_PEM_1__ is rotated.' }, finish_reason: null }] };
      const f4 = { object: 'chat.completion.chunk', model: body.model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] };
      for (const frame of [f1, f2, f3, f4]) {
        res.write(`data: ${JSON.stringify(frame)}\n\n`);
        await delay(3);
      }
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    if (mode === 'anthropic') {
      res.write(`event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'msg_u1', model: body.model } })}\n\n`);
      res.write(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })}\n\n`);
      res.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Rotated __CC_RED' } })}\n\n`);
      res.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'ACTED_AWS_1__ ok' } })}\n\n`);
      res.write(`event: content_block_stop\ndata: ${JSON.stringify({ type: 'content_block_stop', index: 0 })}\n\n`);
      res.write(`event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`);
      res.end();
      return;
    }
    // OpenAI Responses
    res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', item_id: 'msg_1', delta: 'Resp key=__CC_REDACT' })}\n\n`);
    res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', item_id: 'msg_1', delta: 'ED_AWS_1__ done.' })}\n\n`);
    res.write(`event: response.output_text.done\ndata: ${JSON.stringify({ type: 'response.output_text.done', item_id: 'msg_1', text: 'Resp key=__CC_REDACTED_AWS_1__ done.' })}\n\n`);
    res.write(`event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: { id: 'resp_1', output: [{ type: 'message', content: [{ type: 'output_text', text: 'Resp key=__CC_REDACTED_AWS_1__ done.' }] }] } })}\n\n`);
    res.end();
  });
  t.after(() => multiFrameUpstream.close());

  const splitKernel = createColdCoffeeKernel({
    selfHeal: { egressGuard: { enabled: true, mode: EGRESS_MODES.REDACT, reversibleUnmask: true } },
    routes: [{ id: 'split-r1', baseUrl: multiFrameUpstream.url, priority: 1 }],
  });
  await splitKernel.start();
  t.after(() => splitKernel.stop());

  const parseSseText = (rawSse, proto) => {
    let out = '';
    for (const block of rawSse.split(/\r?\n\r?\n/)) {
      const dataLine = block.split(/\r?\n/).find((l) => l.startsWith('data:'));
      if (!dataLine) continue;
      const bodyStr = dataLine.slice(5).trim();
      if (!bodyStr || bodyStr === '[DONE]') continue;
      const obj = JSON.parse(bodyStr);
      if (proto === 'chat' && obj.choices?.[0]?.delta?.content) out += obj.choices[0].delta.content;
      else if (proto === 'anthropic' && obj.delta?.type === 'text_delta') out += obj.delta.text;
      else if (proto === 'responses' && obj.type === 'response.output_text.delta') out += obj.delta;
    }
    return out;
  };

  // 1) OpenAI Chat multi-frame split (AWS + multi-line PEM across 3 separate SSE JSON frames)
  const rSplitChat = await httpRequest(`${splitKernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-split-proto': 'chat' },
    body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: `${synAws}\n${synPem}` }] },
  });
  assert.equal(rSplitChat.statusCode, 200);
  const chatJoined = parseSseText(rSplitChat.text, 'chat');
  assert.equal(chatJoined, `Confirmed key: ${synAws} and pem: ${synPem} is rotated.`);

  // 2) Anthropic Messages multi-frame split
  const rSplitAnth = await httpRequest(`${splitKernel.url}/v1/messages`, {
    method: 'POST',
    headers: { 'x-split-proto': 'anthropic' },
    body: { model: 'claude-fable-5.2', max_tokens: 128, stream: true, messages: [{ role: 'user', content: `k=${synAws}` }] },
  });
  assert.equal(rSplitAnth.statusCode, 200);
  assert.equal(parseSseText(rSplitAnth.text, 'anthropic'), `Rotated ${synAws} ok`);

  // 3) OpenAI Responses multi-frame split + response.completed unmask
  const rSplitResp = await httpRequest(`${splitKernel.url}/v1/responses`, {
    method: 'POST',
    headers: { 'x-split-proto': 'responses' },
    body: { model: 'gpt-6.3-astra', stream: true, input: `k=${synAws}` },
  });
  assert.equal(rSplitResp.statusCode, 200);
  assert.equal(parseSseText(rSplitResp.text, 'responses'), `Resp key=${synAws} done.`);
  assert.ok(!rSplitResp.text.includes('__CC_REDACTED_AWS_1__'), 'response.output_text.done & response.completed must also be unmasked');

  // Verify splitKernel telemetry/OTLP still leaks ZERO raw secrets!
  const splitSnapStr = JSON.stringify({ snap: splitKernel.snapshot(), otlp: splitKernel.exportOtlp({ limit: 10 }) });
  assert.ok(!splitSnapStr.includes(synAws));
  assert.ok(!splitSnapStr.includes(synPem));
  assert.equal(splitKernel.router._activeTimers.size, 0);
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v5.8 Scrubbed Request transformDiff Tracking across Model Norm, MCP Minifier, Multimodal MIME & DLP', async (t) => {
  // Unit: captureRequestMetadataSnapshot + buildScrubbedTransformDiff caps changes <= 16
  const bMeta = captureRequestMetadataSnapshot({ model: 'claude-fable-5.2', temperature: 0.7, max_tokens: 1024 }, 'anthropic-messages');
  const aMeta = captureRequestMetadataSnapshot({ model: 'claude-fable-5.2', max_tokens: 1024, thinking: { type: 'adaptive' } }, 'anthropic-messages', { dlpRedactedCount: 1, dlpCategories: ['AWS'] });
  const unitDiff = buildScrubbedTransformDiff(bMeta, aMeta);
  assert.ok(unitDiff);
  assert.ok(unitDiff.changes.some((c) => c.path === 'temperature' && c.kind === 'removed'));
  assert.ok(unitDiff.changes.some((c) => c.path === 'thinkingMode' && c.kind === 'added' && c.after === 'adaptive'));
  assert.ok(unitDiff.changes.some((c) => c.path === 'dlpRedactedCount' && c.kind === 'added' && c.after === 1));

  // Live Loopback E2E combining Claude 5.2 temperature strip + MCP tool minify + PNG-as-JPEG MIME fix + DLP redact
  const pngHeaderBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const pngB64 = pngHeaderBytes.toString('base64');
  const synAws = ['AK', 'IA7B3C5D9E1F2G4H6J'].join('');

  const upstream = await startMockServer((_req, res, body) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'msg_td_1',
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: [{ type: 'text', text: 'All transforms verified.' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 200, output_tokens: 20 },
    }));
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    selfHeal: {
      toolSchemaMinifier: { enabled: true, maxDescChars: 120 },
      egressGuard: { enabled: true, mode: EGRESS_MODES.REDACT },
    },
    routes: [{ id: 'td-r1', baseUrl: upstream.url, priority: 1 }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const res = await httpRequest(`${kernel.url}/v1/messages`, {
    method: 'POST',
    body: {
      model: 'claude-fable-5.2',
      max_tokens: 512,
      temperature: 0.7,
      tools: [
        {
          name: 'scan_repo',
          description: 'Scans repository   files.   ' + 'Verbose schema description detail. '.repeat(10),
          input_schema: {
            $schema: 'https://json-schema.org/draft/2020-12/schema',
            title: 'ScanRepo',
            type: 'object',
            additionalProperties: true,
            properties: { target: { type: 'string', examples: ['/src'] } },
          },
        },
      ],
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: `Inspect config with ${synAws}` },
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: pngB64 } },
          ],
        },
      ],
    },
  });
  assert.equal(res.statusCode, 200);

  const wf = kernel.snapshot().omni.waterfall.at(-1);
  assert.ok(wf.transformDiff, 'waterfall entry must attach scrubbed transformDiff');
  assert.ok(wf.transformDiff.changes.length >= 4 && wf.transformDiff.changes.length <= 16);
  assert.ok(wf.transformDiff.changes.some((c) => c.path === 'temperature' && c.kind === 'removed'));
  assert.ok(wf.transformDiff.changes.some((c) => c.path === 'toolSchemaBytes' && c.kind === 'changed' && c.after < c.before));
  assert.ok(wf.transformDiff.changes.some((c) => c.path === 'mediaTypes' && c.kind === 'changed' && c.after[0] === 'image/png'));
  assert.ok(wf.transformDiff.changes.some((c) => c.path === 'dlpRedactedCount' && c.kind === 'added' && c.after === 1));
  // Strict zero-leak check on transformDiff
  const diffStr = JSON.stringify(wf.transformDiff);
  assert.ok(!diffStr.includes(synAws), 'transformDiff must NEVER retain raw secret');
  assert.ok(!diffStr.includes(pngB64), 'transformDiff must NEVER retain raw base64');
  assert.ok(!diffStr.includes('Inspect config'), 'transformDiff must NEVER retain raw prompt text');
});

test('v5.9 Opt-In Loopback Chaos-Sim Engine: Auto-Disarm, Loopback Guard, Armed Live Drills & 6-Vector Proof Battery', async (t) => {
  // 1. Unit: Defaults strictly disabled/STANDBY, clamping, synthetic-clock TTL auto-disarm, maxFaultCount auto-disarm
  assert.equal(CHAOS_FAULT_VECTORS.length, 8);
  assert.equal(DEFAULT_BATTERY_VECTORS.length, 6);
  const clamped = normalizeChaosEngineOptions({
    enabled: true,
    vectors: ['refusal_burst', 'unknown_vector', 'refusal_burst', 'loop_chanting'],
    maxFaultCount: 999,
    ttlMs: 10,
  });
  assert.deepEqual(clamped.vectors, ['refusal_burst', 'loop_chanting']);
  assert.equal(clamped.maxFaultCount, 100);
  assert.equal(clamped.ttlMs, 5000);
  assert.equal(computeResilienceGrade(0, 0), 'STANDBY');
  assert.equal(computeResilienceGrade(6, 100), 'A+');
  assert.equal(computeResilienceGrade(10, 90), 'A');
  assert.equal(computeResilienceGrade(10, 75), 'B');
  assert.equal(computeResilienceGrade(10, 50), 'C');

  let fakeNow = 100000;
  const eng = new ChaosSimEngine({ now: () => fakeNow, isLoopbackHostFn: () => true });
  assert.equal(eng.getState().enabled, false);
  assert.equal(eng.getState().grade, 'STANDBY');

  // Auto-disarm on TTL expiry
  eng.arm({ vectors: ['refusal_burst'], maxFaultCount: 5, ttlMs: 5000 });
  assert.equal(eng.isArmed(), true);
  fakeNow += 5001;
  assert.equal(eng.isArmed(), false, 'Chaos engine MUST auto-disarm once TTL expires');
  assert.equal(eng.getState().enabled, false);
  assert.equal(eng.getState().remainingFaults, 0);

  // Auto-disarm on maxFaultCount exhaustion
  eng.arm({ vectors: ['refusal_burst'], maxFaultCount: 2, ttlMs: 60000 });
  const f1 = eng.consumeArmedFault();
  assert.ok(f1 && f1.remainingFaults === 1);
  assert.equal(eng.isArmed(), true);
  const f2 = eng.consumeArmedFault();
  assert.ok(f2 && f2.remainingFaults === 0);
  assert.equal(eng.isArmed(), false, 'Chaos engine MUST auto-disarm once maxFaultCount hits 0');
  eng.stop();

  // Non-loopback safety refusal
  const remoteEng = new ChaosSimEngine({ isLoopbackHostFn: () => false });
  const remoteArm = remoteEng.arm({ vectors: ['refusal_burst'], maxFaultCount: 1 });
  assert.equal(remoteArm.ok, false);
  assert.equal(remoteEng.isArmed(), false);
  remoteEng.stop();

  // 2. Live Loopback E2E: GET/POST /kernel/chaos Host+Origin 403 guard + armed live refusal_burst + 6-vector battery -> A+
  let liveHits = 0;
  let sawReframeContract = false;
  const upstream = await startMockServer((_req, res, body) => {
    liveHits += 1;
    if (JSON.stringify(body).includes('[Execution Contract]')) sawReframeContract = true;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'chatcmpl_chaos_live',
      object: 'chat.completion',
      model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: 'Live upstream clean recovery.' }, finish_reason: 'stop' }],
    }));
  });
  t.after(() => upstream.close());

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'ch-r1', baseUrl: upstream.url, priority: 1 }],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // Security guard: Origin: null & non-loopback Origin & non-loopback Host MUST return 403!
  const badOrigin = await httpRequest(`${kernel.url}/kernel/chaos`, {
    method: 'POST',
    headers: { Origin: 'null' },
    body: { action: 'arm', maxFaultCount: 1 },
  });
  assert.equal(badOrigin.statusCode, 403);
  assert.equal(badOrigin.json.error.type, 'chaos_loopback_only');

  const evilOrigin = await httpRequest(`${kernel.url}/kernel/chaos`, {
    method: 'POST',
    headers: { Origin: 'https://evil.example' },
    body: { action: 'run_battery' },
  });
  assert.equal(evilOrigin.statusCode, 403);

  const evilHost = await httpRequest(`${kernel.url}/kernel/chaos`, {
    method: 'GET',
    headers: { Host: 'evil.example:9999' },
  });
  assert.equal(evilHost.statusCode, 403);

  // Invalid action -> 400
  const badAction = await httpRequest(`${kernel.url}/kernel/chaos`, {
    method: 'POST',
    body: { action: 'explode_world' },
  });
  assert.equal(badAction.statusCode, 400);

  // Armed live 1-fault refusal_burst -> triggers engineering reframe -> auto-disarms to enabled=false!
  const armRes = await httpRequest(`${kernel.url}/kernel/chaos`, {
    method: 'POST',
    body: { action: 'arm', vectors: ['refusal_burst'], maxFaultCount: 1, ttlMs: 30000 },
  });
  assert.equal(armRes.statusCode, 200);
  assert.equal(armRes.json.chaos.enabled, true);
  assert.equal(armRes.json.chaos.remainingFaults, 1);

  const liveRes = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'live armed drill' }] },
  });
  assert.equal(liveRes.statusCode, 200);
  assert.equal(liveHits, 1);
  assert.equal(sawReframeContract, true, 'armed refusal_burst must trigger real Strategy 1 engineering reframe');
  const postArmState = kernel.getChaos().chaos;
  assert.equal(postArmState.enabled, false, 'must auto-disarm after 1/1 fault consumed');
  assert.equal(postArmState.faultsInjected, 1);
  assert.equal(postArmState.faultsHealed, 1);

  // Reset -> run full 6-vector real loopback proof battery via POST /kernel/chaos { action: 'run_battery' }
  const resetRes = await httpRequest(`${kernel.url}/kernel/chaos`, {
    method: 'POST',
    body: { action: 'reset' },
  });
  assert.equal(resetRes.statusCode, 200);
  assert.equal(resetRes.json.chaos.grade, 'STANDBY');
  assert.equal(resetRes.json.chaos.faultsInjected, 0);

  const batRes = await httpRequest(`${kernel.url}/kernel/chaos`, {
    method: 'POST',
    body: { action: 'run_battery' },
  });
  assert.equal(batRes.statusCode, 200);
  assert.equal(batRes.json.ok, true);
  assert.equal(batRes.json.drills.length, 6);
  assert.ok(batRes.json.drills.every((d) => d.recovered === true), `all 6 battery drills must recover: ${JSON.stringify(batRes.json.drills)}`);
  assert.equal(batRes.json.chaos.grade, 'A+');
  assert.equal(batRes.json.chaos.recoveryRatePct, 100);
  assert.equal(batRes.json.chaos.faultsInjected, 6);
  assert.equal(batRes.json.chaos.faultsHealed, 6);
  assert.equal(batRes.json.chaos.faultsFailed, 0);

  // Verify snapshot().metrics.chaos, omni.shield, omni.waterfall[].flags.chaosDrill, and events
  const snap = kernel.snapshot();
  assert.equal(snap.metrics.chaos.grade, 'A+');
  assert.equal(snap.metrics.chaos.recoveryRatePct, 100);
  assert.equal(snap.metrics.chaos.recentDrills.length, 6);
  assert.equal(snap.omni.shield.chaosGrade, 'A+');
  assert.equal(snap.omni.shield.chaosRecoveryPct, 100);
  assert.equal(snap.omni.shield.chaosFaultsInjected, 6);
  assert.equal(snap.omni.shield.chaosFaultsHealed, 6);
  assert.ok(snap.omni.waterfall.filter((w) => w.flags.chaosDrill).length >= 6);
  assert.ok(events.filter((e) => e.type === TELEMETRY_EVENT_TYPES.CHAOS_FAULT_INJECTED).length >= 7);
  assert.ok(events.filter((e) => e.type === TELEMETRY_EVENT_TYPES.CHAOS_DRILL_COMPLETED).length >= 7);

  // Also prove reasoning_starvation & latency_jitter vectors work in run_battery
  const extraBat = await kernel.runChaos({
    action: 'run_battery',
    vectors: ['reasoning_starvation', 'latency_jitter'],
  });
  assert.equal(extraBat.ok, true);
  assert.equal(extraBat.drills.length, 2);
  assert.ok(extraBat.drills.every((d) => d.recovered === true), `extra drills must recover: ${JSON.stringify(extraBat.drills)}`);
  assert.equal(extraBat.chaos.grade, 'A+');
  assert.equal(extraBat.chaos.faultsInjected, 8);
  assert.equal(extraBat.chaos.faultsHealed, 8);

  assert.equal(kernel.circuitBreaker.getState('ch-r1').inFlight, 0);
  assert.equal(kernel.router._activeTimers.size, 0);
});

test('v6.0 Composable 4-Stage Middleware/Plugin Hook SDK: Priority Ordering, onRouteSelect, Fail-Open/Closed Isolation, Short-Circuit & /kernel/plugins Guard', async (t) => {
  // 1. Unit: Ascending priority sorting with registration-order tie-break + timeout clamping
  const pipe = new MiddlewarePipeline();
  const orderLog = [];
  pipe.use({ name: 'p-late', priority: 50, onRequest() { orderLog.push('late'); } });
  pipe.use({ name: 'p-early-b', priority: 10, onRequest() { orderLog.push('early-b'); } });
  pipe.use({ name: 'p-early-a', priority: 10, onRequest() { orderLog.push('early-a'); } });
  pipe.use({ name: 'p-clamp', priority: 20, timeoutMs: 999999 });
  assert.equal(pipe.getState().list.find((p) => p.name === 'p-clamp').timeoutMs, 2000);
  await pipe.runOnRequest({ headers: {}, body: {}, responseHeaders: {}, state: {} });
  assert.deepEqual(orderLog, ['early-b', 'early-a', 'late'], 'ascending priority + registration-order tie-break');

  // 2. Live Loopback E2E: built-in plugins + onRouteSelect reorder + fail-open throw/timeout + fail-closed 503 + shortCircuit + /kernel/plugins toggle & 403 guard
  let routeAHits = 0;
  let routeBHits = 0;
  const upA = await startMockServer((_req, res, body) => {
    routeAHits += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'chatcmpl_plg_a',
      object: 'chat.completion',
      model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: 'Served by route A.' }, finish_reason: 'stop' }],
    }));
  });
  const upB = await startMockServer((_req, res, body) => {
    routeBHits += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'chatcmpl_plg_b',
      object: 'chat.completion',
      model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: 'Served by route B via onRouteSelect.' }, finish_reason: 'stop' }],
    }));
  });
  t.after(() => Promise.all([upA.close(), upB.close()]));

  const kernel = createColdCoffeeKernel({
    routes: [
      { id: 'plg-a', baseUrl: upA.url, priority: 1 },
      { id: 'plg-b', baseUrl: upB.url, priority: 2 },
    ],
  });

  const observedEvents = [];
  const kernelEvents = [];
  kernel.onEvent((ev) => kernelEvents.push(ev));

  // Verify 2 built-in reference plugins enabled by default (trace-tagger + cost-header-tagger)
  const initPlugins = kernel.getPlugins().plugins;
  assert.equal(initPlugins.total, 2);
  assert.equal(initPlugins.active, 2);
  assert.deepEqual(initPlugins.list.map((p) => p.name), ['trace-tagger', 'cost-header-tagger']);

  // Register custom plugins exercising all 4 hooks + isolation modes
  kernel.use({
    name: 'route-prefer-b',
    version: '1.0.0',
    priority: 20,
    onRouteSelect(ctx, candidates) {
      if (ctx.headers['x-prefer-b'] === '1') {
        return [...candidates].reverse();
      }
      return candidates;
    },
    onEvent(ev) {
      observedEvents.push(ev.type);
    },
  });

  kernel.use({
    name: 'flaky-open-throw',
    priority: 30,
    failPolicy: PLUGIN_FAIL_POLICIES.OPEN,
    onRequest(ctx) {
      if (ctx.headers['x-trigger-open-throw'] === '1') {
        throw new Error('Synthetic fail-open hook explosion');
      }
    },
  });

  kernel.use({
    name: 'flaky-open-timeout',
    priority: 35,
    failPolicy: PLUGIN_FAIL_POLICIES.OPEN,
    timeoutMs: 25,
    async onRequest(ctx) {
      if (ctx.headers['x-trigger-open-timeout'] === '1') {
        await delay(120);
      }
    },
  });

  kernel.use({
    name: 'strict-closed-gate',
    priority: 40,
    failPolicy: PLUGIN_FAIL_POLICIES.CLOSED,
    onRequest(ctx) {
      if (ctx.headers['x-trigger-closed'] === '1') {
        throw new Error('Mandatory compliance gate failed');
      }
    },
  });

  kernel.use({
    name: 'semantic-short-circuit',
    priority: 15,
    onRequest(ctx) {
      if (ctx.headers['x-trigger-short-circuit'] === '1') {
        ctx.shortCircuit({
          status: 200,
          headers: {
            'X-Custom-SC': 'hit',
            'X-CRLF-Test': 'ok\r\nInjected: evil',
            'Bad Header Name': 'dropped',
          },
          body: {
            id: 'chatcmpl_sc_1',
            object: 'chat.completion',
            model: ctx.model,
            choices: [{ index: 0, message: { role: 'assistant', content: 'Instant plugin short-circuit response.' }, finish_reason: 'stop' }],
          },
        });
      }
    },
    onResponse(ctx, resInfo) {
      if (ctx.headers['x-trigger-resp-crlf'] === '1') {
        resInfo.headers['X-Resp-Clean'] = 'safe\r\nX-Injected: bad';
        resInfo.headers['Invalid Key'] = 'ignored';
      }
    },
  });

  await kernel.start();
  t.after(() => kernel.stop());

  // 2A. Built-in trace-tagger + cost-header-tagger headers + onRouteSelect routing to plg-b + CRLF header guard on onResponse
  const r1 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-request-id': 'req-custom-600', 'x-prefer-b': '1', 'x-trigger-resp-crlf': '1' },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'route to B' }] },
  });
  assert.equal(r1.statusCode, 200);
  assert.equal(r1.headers['x-coldcoffee-route'], 'plg-b');
  assert.equal(r1.headers['x-request-id'], 'req-custom-600');
  assert.equal(r1.headers['x-coldcoffee-kernel'], '6.1.0');
  assert.equal(r1.headers['x-coldcoffee-cache-status'], 'MISS');
  assert.equal(r1.headers['x-resp-clean'], 'safe X-Injected: bad');
  assert.equal(r1.headers['x-injected'], undefined, 'CRLF header injection MUST be stripped');
  assert.equal(r1.headers['invalid key'], undefined, 'invalid RFC 7230 header names MUST be dropped');
  assert.match(String(r1.headers['x-coldcoffee-est-usd'] || ''), /^\d+\.\d{6}$/);
  assert.equal(routeBHits, 1);
  assert.equal(routeAHits, 0);

  // 2B. Fail-open throw + fail-open timeout BOTH isolate cleanly & still deliver 200 with 0 inFlight leak!
  const rOpen = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-trigger-open-throw': '1', 'x-trigger-open-timeout': '1' },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'survive open errors' }] },
  });
  assert.equal(rOpen.statusCode, 200);
  assert.equal(routeAHits, 1);
  assert.equal(kernel.circuitBreaker.getState('plg-a').inFlight, 0);

  // 2C. Fail-closed throws -> HTTP 503 plugin_failed_closed, ZERO upstream hits!
  const hitsBeforeClosed = routeAHits + routeBHits;
  const rClosed = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-trigger-closed': '1' },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'fail closed' }] },
  });
  assert.equal(rClosed.statusCode, 503);
  assert.equal(rClosed.json.error.type, 'plugin_failed_closed');
  assert.equal(rClosed.json.error.plugin, 'strict-closed-gate');
  assert.equal(routeAHits + routeBHits, hitsBeforeClosed, 'fail-closed must NEVER hit upstream');

  // 2D. Pre-upstream shortCircuit -> instant 200, ZERO upstream hits, flags.pluginShortCircuit + OTLP attr!
  const hitsBeforeSc = routeAHits + routeBHits;
  const rSc = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-trigger-short-circuit': '1' },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'short circuit me' }] },
  });
  assert.equal(rSc.statusCode, 200);
  assert.equal(rSc.headers['x-coldcoffee-plugin-short-circuit'], 'semantic-short-circuit');
  assert.equal(rSc.headers['x-custom-sc'], 'hit');
  assert.equal(rSc.headers['x-crlf-test'], 'ok Injected: evil');
  assert.equal(rSc.headers['injected'], undefined, 'shortCircuit CRLF injection MUST be stripped');
  assert.equal(rSc.headers['bad header name'], undefined, 'shortCircuit invalid header name MUST be dropped');
  assert.equal(rSc.json.choices[0].message.content, 'Instant plugin short-circuit response.');
  assert.equal(routeAHits + routeBHits, hitsBeforeSc, 'shortCircuit must NEVER hit upstream');

  // 2E. GET/POST /kernel/plugins loopback Host+Origin 403 security guard + live toggle
  const badOrigin = await httpRequest(`${kernel.url}/kernel/plugins`, {
    method: 'POST',
    headers: { Origin: 'null' },
    body: { name: 'trace-tagger', enabled: false },
  });
  assert.equal(badOrigin.statusCode, 403);
  const evilHost = await httpRequest(`${kernel.url}/kernel/plugins`, {
    method: 'GET',
    headers: { Host: 'evil.example:8888' },
  });
  assert.equal(evilHost.statusCode, 403);

  const toggleOff = await httpRequest(`${kernel.url}/kernel/plugins`, {
    method: 'POST',
    body: { name: 'semantic-short-circuit', enabled: false },
  });
  assert.equal(toggleOff.statusCode, 200);
  assert.equal(toggleOff.json.plugin.enabled, false);

  // Now same short-circuit header reaches upstream plg-a since plugin is paused!
  const rAfterToggle = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'x-trigger-short-circuit': '1' },
    body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'now goes upstream' }] },
  });
  assert.equal(rAfterToggle.statusCode, 200);
  assert.equal(rAfterToggle.headers['x-coldcoffee-route'], 'plg-a');

  // Verify snapshot metrics.plugins, omni.shield, omni.waterfall[].flags.pluginShortCircuit, events, and OTLP!
  const snap = kernel.snapshot();
  assert.equal(snap.metrics.plugins.total, 7);
  assert.equal(snap.metrics.plugins.active, 6);
  assert.equal(snap.metrics.plugins.shortCircuits, 1);
  assert.ok(snap.metrics.plugins.hookErrors >= 3);
  assert.ok(snap.metrics.plugins.hookInvocations >= 15);
  assert.equal(snap.omni.shield.pluginsTotal, 7);
  assert.equal(snap.omni.shield.pluginsActive, 6);
  assert.equal(snap.omni.shield.pluginShortCircuits, 1);
  assert.ok(snap.omni.shield.pluginErrors >= 3);
  assert.ok(snap.omni.waterfall.some((w) => w.flags.pluginShortCircuit === true));
  assert.ok(kernelEvents.some((e) => e.type === TELEMETRY_EVENT_TYPES.PLUGIN_SHORT_CIRCUIT && e.plugin === 'semantic-short-circuit'));
  assert.ok(kernelEvents.some((e) => e.type === TELEMETRY_EVENT_TYPES.PLUGIN_ERROR && e.plugin === 'flaky-open-throw'));
  assert.ok(kernelEvents.some((e) => e.type === TELEMETRY_EVENT_TYPES.PLUGIN_TOGGLED && e.name === 'semantic-short-circuit' && e.enabled === false));
  assert.ok(observedEvents.length > 0, 'onEvent hook must receive kernel events');

  const otlp = kernel.exportOtlp({ limit: 10 });
  const scSpan = otlp.resourceSpans[0].scopeSpans[0].spans.find((sp) =>
    sp.attributes.some((a) => a.key === 'coldcoffee.plugin_short_circuit' && a.value.boolValue === true)
  );
  assert.ok(scSpan, 'OTLP span must carry coldcoffee.plugin_short_circuit=true');
  assert.equal(kernel.circuitBreaker.getState('plg-a').inFlight, 0);
  assert.equal(kernel.circuitBreaker.getState('plg-b').inFlight, 0);
  assert.equal(kernel.router._activeTimers.size, 0);
});

function buildWsFrame(payloadBuf, { opcode = 0x1, masked = false, fin = true } = {}) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(String(payloadBuf), 'utf8');
  const b0 = (fin ? 0x80 : 0x00) | (opcode & 0x0f);
  const maskBit = masked ? 0x80 : 0x00;
  let header;
  if (payload.length < 126) {
    header = Buffer.from([b0, maskBit | payload.length]);
  } else if (payload.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = b0;
    header[1] = maskBit | 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = b0;
    header[1] = maskBit | 127;
    header.writeUInt32BE(Math.floor(payload.length / 4294967296), 2);
    header.writeUInt32BE(payload.length >>> 0, 6);
  }
  if (!masked) {
    return Buffer.concat([header, payload]);
  }
  const maskKey = crypto.randomBytes(4);
  const maskedPayload = Buffer.allocUnsafe(payload.length);
  for (let i = 0; i < payload.length; i += 1) {
    maskedPayload[i] = payload[i] ^ maskKey[i & 3];
  }
  return Buffer.concat([header, maskKey, maskedPayload]);
}

function parseWsFrames(rawBuf) {
  const frames = [];
  let offset = 0;
  while (offset + 2 <= rawBuf.length) {
    const opcode = rawBuf[offset] & 0x0f;
    const masked = (rawBuf[offset + 1] & 0x80) !== 0;
    let len = rawBuf[offset + 1] & 0x7f;
    let pos = offset + 2;
    if (len === 126) {
      if (pos + 2 > rawBuf.length) break;
      len = rawBuf.readUInt16BE(pos);
      pos += 2;
    } else if (len === 127) {
      if (pos + 8 > rawBuf.length) break;
      len = rawBuf.readUInt32BE(pos) * 4294967296 + rawBuf.readUInt32BE(pos + 4);
      pos += 8;
    }
    const maskLen = masked ? 4 : 0;
    if (pos + maskLen + len > rawBuf.length) break;
    const payload = Buffer.from(rawBuf.subarray(pos + maskLen, pos + maskLen + len));
    if (masked) {
      const maskKey = rawBuf.subarray(pos, pos + 4);
      for (let i = 0; i < payload.length; i += 1) {
        payload[i] ^= maskKey[i & 3];
      }
    }
    frames.push({ opcode, payload });
    offset = pos + maskLen + len;
  }
  return { frames, remaining: rawBuf.subarray(offset) };
}

function connectRawWebSocket({ port, path = '/v1/realtime?model=gpt-realtime', headers = {} }) {
  return new Promise((resolve, reject) => {
    const wsKey = crypto.randomBytes(16).toString('base64');
    const sock = net.connect({ host: '127.0.0.1', port });
    let buf = Buffer.alloc(0);
    let settled = false;
    sock.once('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    sock.once('connect', () => {
      const lines = [
        `GET ${path} HTTP/1.1`,
        `Host: ${headers.Host !== undefined ? headers.Host : `127.0.0.1:${port}`}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${wsKey}`,
        'Sec-WebSocket-Version: 13',
      ];
      for (const [k, v] of Object.entries(headers)) {
        if (k === 'Host' || v === undefined) continue;
        lines.push(`${k}: ${v}`);
      }
      lines.push('', '');
      sock.write(lines.join('\r\n'));
    });
    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const sep = buf.indexOf('\r\n\r\n');
      if (sep === -1) return;
      sock.removeListener('data', onData);
      const rawHead = buf.subarray(0, sep).toString('latin1');
      const trailing = buf.subarray(sep + 4);
      const headLines = rawHead.split('\r\n');
      const m = /^HTTP\/1\.[01]\s+(\d{3})/.exec(headLines[0] || '');
      const statusCode = m ? Number(m[1]) : 0;
      const respHeaders = {};
      for (let i = 1; i < headLines.length; i += 1) {
        const idx = headLines[i].indexOf(':');
        if (idx === -1) continue;
        respHeaders[headLines[i].slice(0, idx).trim().toLowerCase()] = headLines[i].slice(idx + 1).trim();
      }
      settled = true;
      resolve({ statusCode, headers: respHeaders, socket: sock, trailing, expectedAccept: computeWebSocketAccept(wsKey) });
    };
    sock.on('data', onData);
  });
}

test('v6.1 Zero-Dep RFC 6455 WebSocket Realtime Proxy: CSWSH 403 Gate, Pre-Upgrade Failover, Zero-Copy Audio & Voice TTFA', async (t) => {
  // 1. Unit checks: RFC 6455 canonical accept vector, path matcher, insecure subprotocol stripping, frame tap
  assert.equal(computeWebSocketAccept('dGhlIHNhbXBsZSBub25jZQ=='), 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
  assert.equal(SUPPORTED_REALTIME_PATHS.includes('/v1/realtime'), true);
  assert.equal(isSupportedRealtimePath('/v1/realtime'), true);
  assert.equal(isSupportedRealtimePath('/v1/live/sessions'), true);
  assert.equal(isSupportedRealtimePath('/v1/realtime/grok'), true);
  assert.equal(isSupportedRealtimePath('/v1beta/models/gemini-2.5-flash:BidiGenerateContent'), true);
  assert.equal(isSupportedRealtimePath('/v1/chat/completions'), false);

  const dynInsecureSubproto = ['openai-insecure-api-key', 'client', 'leak', '9911'].join('.');
  const stripped = stripInsecureSubprotocols(`realtime, ${dynInsecureSubproto}, openai-beta.realtime-v1`);
  assert.equal(stripped.strippedInsecureAuth, true);
  assert.deepEqual(stripped.sanitized, ['realtime', 'openai-beta.realtime-v1']);

  assert.equal(validateRealtimeUpgradeHeaders({ headers: { host: 'evil.example', upgrade: 'websocket', 'sec-websocket-key': 'abc' } }).ok, false);
  assert.equal(validateRealtimeUpgradeHeaders({ headers: { host: '127.0.0.1:9999', origin: 'null', upgrade: 'websocket', 'sec-websocket-key': 'abc' } }).ok, false);

  const tappedJson = [];
  const tappedBin = [];
  const unitTap = createRfc6455FrameTap({
    onJsonFrame: (obj) => tappedJson.push(obj),
    onBinaryFrame: (len) => tappedBin.push(len),
  });
  unitTap.push(buildWsFrame(Buffer.from(JSON.stringify({ type: 'response.done' })), { opcode: 0x1, masked: true }));
  unitTap.push(buildWsFrame(Buffer.alloc(320, 0x5a), { opcode: 0x2, masked: false }));
  assert.equal(tappedJson.length, 1);
  assert.equal(tappedJson[0].type, 'response.done');
  assert.deepEqual(tappedBin, [320]);

  // 2. Live loopback WS upstream mocks: primary fails 503 pre-upgrade; backup accepts 101 + zero-copy audio + JSON frames
  let primaryUpgradeHits = 0;
  let backupSeenAuth = '';
  let backupSeenSubproto = '';
  const serverSockets = new Set();

  const wsPrimary = http.createServer((_req, res) => { res.writeHead(404); res.end(); });
  wsPrimary.on('upgrade', (_req, socket) => {
    primaryUpgradeHits += 1;
    socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 4\r\n\r\nbusy');
    socket.destroy();
  });
  await new Promise((r) => wsPrimary.listen(0, '127.0.0.1', r));
  const primaryPort = wsPrimary.address().port;
  t.after(() => new Promise((done) => wsPrimary.close(() => done())));

  const wsBackup = http.createServer((_req, res) => { res.writeHead(404); res.end(); });
  wsBackup.on('upgrade', (req, socket, head) => {
    serverSockets.add(socket);
    socket.once('close', () => serverSockets.delete(socket));
    backupSeenAuth = String(req.headers['authorization'] || '');
    backupSeenSubproto = String(req.headers['sec-websocket-protocol'] || '');
    const accept = computeWebSocketAccept(req.headers['sec-websocket-key']);
    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      'Sec-WebSocket-Protocol: realtime',
      '',
      '',
    ].join('\r\n'));

    let recvBuf = head && head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);
    const processIncoming = (chunk) => {
      if (chunk) recvBuf = Buffer.concat([recvBuf, chunk]);
      const parsed = parseWsFrames(recvBuf);
      recvBuf = parsed.remaining;
      for (const frame of parsed.frames) {
        if (frame.opcode === 0x2) {
          // Echo binary PCM audio verbatim (zero-copy)
          socket.write(buildWsFrame(frame.payload, { opcode: 0x2, masked: false }));
        } else if (frame.opcode === 0x1) {
          try {
            const msg = JSON.parse(frame.payload.toString('utf8'));
            if (msg.type === 'response.create') {
              const pcmAudio = Buffer.alloc(256, 0x2a);
              socket.write(buildWsFrame(pcmAudio, { opcode: 0x2, masked: false }));
              socket.write(buildWsFrame(JSON.stringify({
                type: 'session.updated',
                session_resumption_update: { newHandle: 'resume_handle_v61_alpha' },
              }), { opcode: 0x1, masked: false }));
              socket.write(buildWsFrame(JSON.stringify({ type: 'response.done' }), { opcode: 0x1, masked: false }));
            }
          } catch { /* ignore */ }
        }
      }
    };
    if (recvBuf.length > 0) processIncoming(null);
    socket.on('data', processIncoming);
  });
  await new Promise((r) => wsBackup.listen(0, '127.0.0.1', r));
  const backupPort = wsBackup.address().port;
  t.after(() => new Promise((done) => {
    for (const s of serverSockets) { try { s.destroy(); } catch { /* ignore */ } }
    wsBackup.close(() => done());
  }));

  const routeKey = ['cc', 'rt', 'srv', 'key', '610'].join('-');
  const kernel = createColdCoffeeKernel({
    routes: [
      { id: 'ws-primary', baseUrl: `http://127.0.0.1:${primaryPort}`, apiKey: routeKey, priority: 1 },
      { id: 'ws-backup', baseUrl: `http://127.0.0.1:${backupPort}`, apiKey: routeKey, priority: 2 },
    ],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // 2A. Hard CSWSH 403 gate: evil Origin, null Origin, non-loopback Host MUST ALL fail 403 BEFORE 101!
  const evilOrigin = await connectRawWebSocket({ port: kernel.port, headers: { Origin: 'https://evil.example' } });
  assert.equal(evilOrigin.statusCode, 403);
  assert.equal(evilOrigin.headers['sec-websocket-accept'], undefined);
  evilOrigin.socket.destroy();

  const nullOrigin = await connectRawWebSocket({ port: kernel.port, headers: { Origin: 'null' } });
  assert.equal(nullOrigin.statusCode, 403);
  assert.equal(nullOrigin.headers['sec-websocket-accept'], undefined);
  nullOrigin.socket.destroy();

  const evilHost = await connectRawWebSocket({ port: kernel.port, headers: { Host: 'evil.example:9999' } });
  assert.equal(evilHost.statusCode, 403);
  assert.equal(evilHost.headers['sec-websocket-accept'], undefined);
  evilHost.socket.destroy();

  // 2B. Valid loopback WS upgrade: primary 503 -> transparent failover to ws-backup 101 + insecure subprotocol stripped
  const client = await connectRawWebSocket({
    port: kernel.port,
    path: '/v1/realtime?model=gpt-realtime',
    headers: {
      Origin: 'http://127.0.0.1:4173',
      'Sec-WebSocket-Protocol': `realtime, ${dynInsecureSubproto}`,
    },
  });
  assert.equal(client.statusCode, 101);
  assert.equal(client.headers['sec-websocket-accept'], client.expectedAccept);
  assert.equal(client.headers['x-coldcoffee-route'], 'ws-backup');
  assert.equal(client.headers['x-coldcoffee-kernel'], '6.1.0');
  assert.equal(primaryUpgradeHits, 1, 'primary route must be attempted before pre-upgrade failover');
  assert.equal(backupSeenAuth, `Bearer ${routeKey}`, 'resolved route auth must be injected server-side');
  assert.equal(backupSeenSubproto, 'realtime', 'openai-insecure-api-key.* MUST be stripped from forwarded subprotocols');

  const wsSessionId = client.headers['x-coldcoffee-session'];
  assert.ok(wsSessionId);

  // Collect frames from upstream (both binary audio echo + response.create audio + JSON)
  const receivedFrames = [];
  let clientBuf = Buffer.from(client.trailing);
  const framesDone = new Promise((resolve) => {
    const consume = (chunk) => {
      if (chunk) clientBuf = Buffer.concat([clientBuf, chunk]);
      const parsed = parseWsFrames(clientBuf);
      clientBuf = parsed.remaining;
      for (const f of parsed.frames) {
        receivedFrames.push(f);
      }
      if (receivedFrames.length >= 4) resolve();
    };
    if (clientBuf.length > 0) consume(null);
    client.socket.on('data', consume);
  });

  const sentPcm = Buffer.from([0xde, 0xad, 0xbe, 0xef, 0x11, 0x22, 0x33, 0x44]);
  client.socket.write(buildWsFrame(sentPcm, { opcode: 0x2, masked: true }));
  client.socket.write(buildWsFrame(JSON.stringify({ type: 'response.create' }), { opcode: 0x1, masked: true }));
  await framesDone;

  // Verify zero-copy binary audio arrived byte-for-byte + JSON frames arrived intact
  const binFrames = receivedFrames.filter((f) => f.opcode === 0x2);
  const textFrames = receivedFrames.filter((f) => f.opcode === 0x1).map((f) => JSON.parse(f.payload.toString('utf8')));
  assert.ok(binFrames.some((f) => f.payload.equals(sentPcm)), 'binary PCM frame must be forwarded zero-copy byte-for-byte');
  assert.ok(binFrames.some((f) => f.payload.length === 256), 'upstream 256-byte audio frame must arrive cleanly');
  assert.ok(textFrames.some((m) => m.type === 'response.done'));

  // Live snapshot while connected shows activeSessions === 1
  const liveSnap = kernel.snapshot();
  assert.equal(liveSnap.metrics.realtime.activeSessions, 1);
  assert.equal(liveSnap.omni.shield.realtimeActive, 1);

  // Close client socket & verify final telemetry, waterfall flag, OTLP attr, resumption cache, and zero secret leak
  client.socket.destroy();
  await delay(40);

  const snap = kernel.snapshot();
  assert.equal(snap.metrics.realtime.activeSessions, 0);
  assert.equal(snap.metrics.realtime.totalSessions, 1);
  assert.equal(snap.metrics.realtime.cswshBlocked, 3);
  assert.equal(snap.metrics.realtime.totalTurns, 1);
  assert.ok(snap.metrics.realtime.avgVoiceTtfaMs !== null && snap.metrics.realtime.avgVoiceTtfaMs >= 0);
  assert.ok(snap.metrics.realtime.lastVoiceTtfaMs !== null && snap.metrics.realtime.lastVoiceTtfaMs >= 0);
  assert.equal(snap.omni.shield.cswshBlocked, 3);
  assert.equal(snap.omni.shield.realtimeTurns, 1);
  assert.ok(snap.omni.shield.voiceTtfaMs !== null);
  assert.equal(kernel.router.realtimeProxy.getResumptionHandle(wsSessionId), 'resume_handle_v61_alpha');
  assert.ok(snap.omni.waterfall.some((w) => w.id === wsSessionId && w.flags.realtimeSession === true));
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.REALTIME_CSWSH_BLOCKED));
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.REALTIME_CONNECTED && e.strippedInsecureAuth === true));
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.REALTIME_CLOSED && e.turns === 1));

  // Verify OTLP span attribute coldcoffee.realtime_session=true
  const otlp = kernel.exportOtlp({ limit: 10 });
  const rtSpan = otlp.resourceSpans[0].scopeSpans[0].spans.find((sp) =>
    sp.attributes.some((a) => a.key === 'coldcoffee.realtime_session' && a.value.boolValue === true)
  );
  assert.ok(rtSpan, 'OTLP span must carry coldcoffee.realtime_session=true');

  // Zero-Leak check: insecure subprotocol secret MUST NEVER appear in snapshot or events
  assert.ok(!JSON.stringify(snap).includes(dynInsecureSubproto), 'insecure subprotocol must never leak to snapshot');
  assert.ok(!JSON.stringify(events).includes(dynInsecureSubproto), 'insecure subprotocol must never leak to events');

  // 2C. Regression #269: Client drops TCP socket WHILE upstream 101 upgrade is delayed in-flight -> 0 leaked sessions/sockets!
  let slowUpstreamSocketClosed = false;
  let slowSent101 = false;
  const wsSlow = http.createServer((_req, res) => { res.writeHead(404); res.end(); });
  wsSlow.on('upgrade', (req, socket) => {
    serverSockets.add(socket);
    socket.resume();
    socket.once('end', () => socket.destroy());
    socket.once('error', () => { /* ignore */ });
    socket.once('close', () => {
      slowUpstreamSocketClosed = true;
      serverSockets.delete(socket);
    });
    const delayTimer = setTimeout(() => {
      if (socket.destroyed) return;
      slowSent101 = true;
      const accept = computeWebSocketAccept(req.headers['sec-websocket-key']);
      socket.write([
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '',
        '',
      ].join('\r\n'));
    }, 80);
    if (typeof delayTimer.unref === 'function') delayTimer.unref();
  });
  await new Promise((r) => wsSlow.listen(0, '127.0.0.1', r));
  const slowPort = wsSlow.address().port;
  t.after(() => new Promise((done) => wsSlow.close(() => done())));

  kernel.setRoutes([
    { id: 'ws-slow', baseUrl: `http://127.0.0.1:${slowPort}`, apiKey: routeKey, priority: 1 },
  ]);
  const abortingSock = net.connect({ host: '127.0.0.1', port: kernel.port });
  abortingSock.on('error', () => { /* expected when destroyed early */ });
  await new Promise((r) => abortingSock.once('connect', r));
  abortingSock.write([
    'GET /v1/realtime?model=gpt-realtime HTTP/1.1',
    `Host: 127.0.0.1:${kernel.port}`,
    'Origin: http://127.0.0.1:4173',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}`,
    'Sec-WebSocket-Version: 13',
    '',
    '',
  ].join('\r\n'));
  await delay(20);
  abortingSock.destroy();
  await delay(130);
  assert.equal(kernel.snapshot().metrics.realtime.activeSessions, 0, 'early client drop during dial must NEVER leak activeSessions');
  assert.equal(kernel.router.realtimeProxy._activeSockets.size, 0, 'early client drop must NEVER leak activeSockets');
  assert.equal(kernel.router.realtimeProxy._pendingDialAborts.size, 0, 'pendingDialAborts must be drained');
  assert.equal(kernel.circuitBreaker.getState('ws-slow').inFlight, 0, 'inFlight must return to 0 on early client drop');
  assert.equal(slowUpstreamSocketClosed, true, 'in-flight upstream dial socket must be destroyed when client drops early');
  assert.equal(slowSent101, false, 'upstream dial must be aborted BEFORE delayed 101 fires');

  // 2D. Clean socket teardown on kernel.stop() while a WS session is open
  kernel.setRoutes([
    { id: 'ws-backup', baseUrl: `http://127.0.0.1:${backupPort}`, apiKey: routeKey, priority: 1 },
  ]);
  const openClient = await connectRawWebSocket({ port: kernel.port, headers: { Origin: 'http://127.0.0.1:4173' } });
  assert.equal(openClient.statusCode, 101);
  assert.equal(kernel.snapshot().metrics.realtime.activeSessions, 1);
  await kernel.stop();
  assert.equal(kernel.router.realtimeProxy.getState().activeSessions, 0, 'kernel.stop() must cleanly close all active WS sessions');
  openClient.socket.destroy();
});

test('v6.1 Strict 127.0.0.1-Only Local Inference Discovery & Hybrid Failover with num_ctx Compaction', async (t) => {
  // 1. Unit: Strict 127.0.0.1-only guard rejects LAN/non-loopback/0.0.0.0/domain targets without opening sockets
  assert.equal(isStrictLocalDiscoveryTarget({ host: '127.0.0.1', port: 11434, probePath: '/api/tags' }), true);
  assert.equal(isStrictLocalDiscoveryTarget({ host: '192.168.1.50', port: 11434, probePath: '/api/tags' }), false);
  assert.equal(isStrictLocalDiscoveryTarget({ host: '10.0.0.1', port: 1234, probePath: '/v1/models' }), false);
  assert.equal(isStrictLocalDiscoveryTarget({ host: '0.0.0.0', port: 8080, probePath: '/v1/models' }), false);
  assert.equal(isStrictLocalDiscoveryTarget({ host: 'localhost', port: 11434, probePath: '/api/tags' }), false);
  assert.equal(isStrictLocalDiscoveryTarget({ host: 'evil.example', port: 80, probePath: '/v1/models' }), false);
  assert.equal(isStrictLocalDiscoveryTarget({ host: '127.0.0.1', port: 0, probePath: '/v1/models' }), false);
  assert.equal(isStrictLocalDiscoveryTarget({ host: '127.0.0.1', port: 11434, probePath: '/../etc/passwd' }), false);

  const normHybrid = normalizeLocalHybridOptions({ enabled: true, mode: 'invalid-mode', maxContextTokens: 999999 });
  assert.equal(normHybrid.enabled, true);
  assert.equal(normHybrid.mode, LOCAL_HYBRID_MODES.CLOUD_FIRST_LOCAL_FALLBACK);
  assert.equal(normHybrid.maxContextTokens, 131072);

  assert.deepEqual(
    parseDiscoveredModels({ models: [{ name: 'qwen3:32b' }, { model: 'deepseek-r1:14b' }] }),
    ['qwen3:32b', 'deepseek-r1:14b']
  );
  assert.deepEqual(
    parseDiscoveredModels({ data: [{ id: 'llama-4-scout' }] }),
    ['llama-4-scout']
  );

  // Unit: preparePayloadForLocalFallback compacts context + clamps Ollama options.num_ctx
  const hugeMessages = [
    { role: 'system', content: 'You are a concise coding assistant.' },
    ...Array.from({ length: 12 }, (_, idx) => ([
      { role: 'user', content: `Turn ${idx}: analyze module-${idx}.js ${'x'.repeat(1200)}` },
      { role: 'assistant', content: `Analyzed module-${idx}.js ${'y'.repeat(1200)}` },
    ])).flat(),
    { role: 'user', content: 'Summarize the final bug.' },
  ];
  const localPrep = preparePayloadForLocalFallback(
    { model: 'gpt-6.3-astra', messages: hugeMessages },
    'openai-chat',
    { engine: { id: 'ollama', label: 'Ollama', port: 11434, isOllama: true, models: ['qwen3:32b'] }, maxContextTokens: 2048 }
  );
  assert.equal(localPrep.compacted, true);
  assert.ok(localPrep.savedTokens > 0);
  assert.equal(localPrep.numCtx, 2048);
  assert.equal(localPrep.numCtxClamped, true);
  assert.equal(localPrep.payload.options.num_ctx, 2048);
  assert.equal(localPrep.payload.model, 'qwen3:32b');

  // 2. Live Loopback E2E: Mock Ollama + Mock LM Studio + Failing Cloud Upstream
  let ollamaChatBodies = [];
  const mockOllama = await startMockServer((req, res, body) => {
    if (req.method === 'GET' && req.url === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'qwen3:32b' }, { name: 'deepseek-r1:14b' }] }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      ollamaChatBodies.push(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'chatcmpl_local_ollama',
        object: 'chat.completion',
        model: body.model,
        choices: [{ index: 0, message: { role: 'assistant', content: 'Local Ollama hybrid fallback succeeded.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 420, completion_tokens: 18 },
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  t.after(() => mockOllama.close());

  const mockLmStudio = await startMockServer((req, res) => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'llama-4-scout-local' }] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  t.after(() => mockLmStudio.close());

  let cloudDownHits = 0;
  const cloudDown = await startMockServer((_req, res) => {
    cloudDownHits += 1;
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Cloud region outage' } }));
  });
  t.after(() => cloudDown.close());

  const ollamaPort = Number(new URL(mockOllama.url).port);
  const lmPort = Number(new URL(mockLmStudio.url).port);

  const kernel = createColdCoffeeKernel({
    failureThreshold: 1,
    cooldownMs: 30000,
    routes: [{ id: 'cloud-primary', baseUrl: cloudDown.url, priority: 1 }],
    localTargets: [
      { id: 'ollama', label: 'Ollama', host: '127.0.0.1', port: ollamaPort, probePath: '/api/tags', isOllama: true },
      { id: 'lm-studio', label: 'LM Studio', host: '127.0.0.1', port: lmPort, probePath: '/v1/models', isOllama: false },
    ],
  });
  const events = [];
  kernel.onEvent((ev) => events.push(ev));
  await kernel.start();
  t.after(() => kernel.stop());

  // 2A. Loopback Host+Origin 403 guard on GET /kernel/local-engines & POST /kernel/local-engines/probe
  const evilGet = await httpRequest(`${kernel.url}/kernel/local-engines`, {
    method: 'GET',
    headers: { Host: 'evil.example:8888' },
  });
  assert.equal(evilGet.statusCode, 403);
  const badOriginProbe = await httpRequest(`${kernel.url}/kernel/local-engines/probe`, {
    method: 'POST',
    headers: { Origin: 'https://evil.example' },
    body: {},
  });
  assert.equal(badOriginProbe.statusCode, 403);
  const nullOriginProbe = await httpRequest(`${kernel.url}/kernel/local-engines/probe`, {
    method: 'POST',
    headers: { Origin: 'null' },
    body: {},
  });
  assert.equal(nullOriginProbe.statusCode, 403);

  // 2B. Probe with mixed valid 127.0.0.1 + forbidden LAN targets (LAN MUST be rejected without opening sockets!)
  const probeRes = await httpRequest(`${kernel.url}/kernel/local-engines/probe`, {
    method: 'POST',
    body: {
      targets: [
        { id: 'ollama', label: 'Ollama', host: '127.0.0.1', port: ollamaPort, probePath: '/api/tags', isOllama: true },
        { id: 'lm-studio', label: 'LM Studio', host: '127.0.0.1', port: lmPort, probePath: '/v1/models', isOllama: false },
        { id: 'lan-evil-1', label: 'LAN Blocked', host: '192.168.1.99', port: 11434, probePath: '/api/tags' },
        { id: 'lan-evil-2', label: 'LAN Blocked 2', host: '10.0.0.5', port: 1234, probePath: '/v1/models' },
      ],
    },
  });
  assert.equal(probeRes.statusCode, 200);
  assert.equal(probeRes.json.rejectedNonLoopback, 2);
  assert.equal(probeRes.json.localEngines.onlineCount, 2);
  assert.equal(probeRes.json.localEngines.totalModels, 3);
  assert.equal(probeRes.json.localEngines.engines.length, 2);
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.LOCAL_ENGINES_PROBED && e.onlineCount === 2 && e.rejectedNonLoopback === 2));

  // Verify GET /kernel/local-engines reflects cached probe result
  const getLocalRes = await httpRequest(`${kernel.url}/kernel/local-engines`);
  assert.equal(getLocalRes.statusCode, 200);
  assert.equal(getLocalRes.json.localEngines.onlineCount, 2);

  // 2C. Enable opt-in localHybrid failover & verify cloud-503 -> compacted + num_ctx=2048 local Ollama fallback!
  const cfgRes = await httpRequest(`${kernel.url}/kernel/self-heal`, {
    method: 'POST',
    body: {
      localHybrid: {
        enabled: true,
        mode: 'cloud-first-local-fallback',
        maxContextTokens: 2048,
      },
    },
  });
  assert.equal(cfgRes.statusCode, 200);
  assert.equal(cfgRes.json.selfHeal.localHybrid.enabled, true);
  assert.equal(cfgRes.json.selfHeal.localHybrid.maxContextTokens, 2048);

  const fbRes1 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: {
      model: 'gpt-6.3-astra',
      stream: false,
      messages: hugeMessages,
    },
  });
  assert.equal(fbRes1.statusCode, 200);
  assert.equal(fbRes1.json.choices[0].message.content, 'Local Ollama hybrid fallback succeeded.');
  assert.equal(fbRes1.headers['x-coldcoffee-route'], 'local:ollama');
  assert.equal(fbRes1.headers['x-coldcoffee-local-fallback'], 'ollama;num_ctx=2048');
  assert.equal(cloudDownHits, 1);
  assert.equal(ollamaChatBodies.length, 1);
  assert.equal(ollamaChatBodies[0].options.num_ctx, 2048, 'Ollama fallback MUST clamp options.num_ctx');
  assert.equal(ollamaChatBodies[0].model, 'qwen3:32b');
  assert.ok(
    ollamaChatBodies[0].messages.length < hugeMessages.length,
    'oversized cloud conversation MUST be compacted before sending to local Ollama'
  );

  // 2D. Second request when cloud-primary circuit is already OPEN -> routes directly to local Ollama (0 extra cloud hits)!
  const fbRes2 = await httpRequest(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    body: {
      model: 'gpt-6.3-astra',
      stream: false,
      messages: [{ role: 'user', content: 'Quick check while cloud circuit is OPEN' }],
    },
  });
  assert.equal(fbRes2.statusCode, 200);
  assert.equal(fbRes2.headers['x-coldcoffee-route'], 'local:ollama');
  assert.equal(cloudDownHits, 1, 'OPEN cloud circuit must bypass cloud and go straight to local Ollama');
  assert.equal(ollamaChatBodies.length, 2);

  // Verify snapshot metrics.localEngines, omni.shield, omni.waterfall[].flags.localFallback, transformDiff, events, and OTLP!
  const snap = kernel.snapshot();
  assert.equal(snap.metrics.localEngines.enabled, true);
  assert.equal(snap.metrics.localEngines.onlineCount, 2);
  assert.equal(snap.metrics.localEngines.totalModels, 3);
  assert.equal(snap.metrics.localEngines.hybridFallbacks, 2);
  assert.equal(snap.omni.shield.localEnginesOnline, 2);
  assert.equal(snap.omni.shield.localModelsCount, 3);
  assert.equal(snap.omni.shield.hybridFallbacks, 2);
  assert.ok(snap.omni.waterfall.some((w) => w.flags.localFallback === true && w.transformDiff?.after?.numCtx === 2048));
  assert.ok(events.some((e) => e.type === TELEMETRY_EVENT_TYPES.HYBRID_LOCAL_FALLBACK && e.engineId === 'ollama' && e.numCtx === 2048));

  const otlp = kernel.exportOtlp({ limit: 10 });
  const localSpan = otlp.resourceSpans[0].scopeSpans[0].spans.find((sp) =>
    sp.attributes.some((a) => a.key === 'coldcoffee.local_fallback' && a.value.boolValue === true)
  );
  assert.ok(localSpan, 'OTLP span must carry coldcoffee.local_fallback=true');

  assert.equal(kernel.circuitBreaker.getState('cloud-primary').inFlight, 0);
  assert.equal(kernel.circuitBreaker.getState('local:ollama').inFlight, 0);
  assert.equal(kernel.router._activeTimers.size, 0);
});


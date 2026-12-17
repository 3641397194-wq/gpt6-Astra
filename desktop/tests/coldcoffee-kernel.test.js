'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {
  KERNEL_VERSION,
  STATES,
  PHASES,
  ColdCoffeeKernel,
  createColdCoffeeKernel,
  CircuitBreaker,
  isRetryableStatus,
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
          usage: { input_tokens: 1600, cache_read_input_tokens: 1200 },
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
    cooldownMs: 120,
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
  await delay(150);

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


'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const {
  createCockpitServer,
  sanitizeSelfHealConfig,
  sanitizeEscalationPolicy,
  sanitizeAdaptiveSloTuner,
  sanitizeSloTunerMetrics,
  sanitizeToolSchemaMinifier,
  sanitizeReasoningGuard,
  sanitizeOtlpExporter,
  sanitizeBudgetGuard,
  sanitizeEgressGuard,
  sanitizeBudgetMetrics,
  sanitizeTransformDiff,
  sanitizeChaosEngine,
  sanitizeChaosMetrics,
  sanitizePluginEntry,
  sanitizePluginsMetrics,
  sanitizeLocalHybrid,
  sanitizeRealtimeMetrics,
  sanitizeLocalEnginesMetrics,
  CHAOS_VECTORS,
  buildOtlpPayloadFromWaterfall,
  sanitizeHeadroom,
  sanitizeWaterfall,
  sanitizeKernelMetrics,
  sanitizeCircuits,
  sanitizeCacheByProvider,
  filterTraces,
  DEMO_SCENARIOS,
  TRACE_FILTER_GROUPS,
  V52_NAMED_EVENTS,
  V53_NAMED_EVENTS,
  V54_NAMED_EVENTS,
  V55_NAMED_EVENTS,
  V56_NAMED_EVENTS,
  V57_NAMED_EVENTS,
  V58_NAMED_EVENTS,
  V59_NAMED_EVENTS,
  V60_NAMED_EVENTS,
  V61_NAMED_EVENTS,
} = require('../src/lib/workbuddy-cockpit/cockpit-server.cjs');
const { createColdCoffeeKernel, KERNEL_VERSION } = require('../src/lib/coldcoffee-kernel');
const { VisualGateway } = require('../src/lib/visual-gateway/controller');

function makeTempHome(t, prefix = 'cc-cockpit-v51-') {
  const base = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), prefix));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 4, retryDelay: 40 }));
  return base;
}

function readSseFrames(url, { maxFrames = 4, stopOnEvent = null, timeoutMs = 4000, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const frames = [];
    let buf = '';
    const req = http.get(url, { headers }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`Expected SSE HTTP 200, got ${res.statusCode}`));
        return;
      }
      res.setEncoding('utf8');
      const finish = () => {
        clearTimeout(timer);
        req.destroy();
        resolve({ statusCode: res.statusCode, headers: res.headers, frames });
      };
      const timer = setTimeout(finish, timeoutMs);
      res.on('data', (chunk) => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n\n')) !== -1) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          if (!block.trim() || block.trim().startsWith(':')) continue;
          let event = 'message';
          const dataLines = [];
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length) {
            let entry;
            try {
              entry = { event, data: JSON.parse(dataLines.join('\n')) };
            } catch {
              entry = { event, raw: dataLines.join('\n') };
            }
            frames.push(entry);
            if ((stopOnEvent && event === stopOnEvent) || (!stopOnEvent && frames.length >= maxFrames)) {
              finish();
              return;
            }
          }
        }
      });
      res.on('end', finish);
      res.on('error', () => finish());
    });
    req.on('error', (err) => {
      if (frames.length > 0) resolve({ statusCode: 200, headers: {}, frames });
      else reject(err);
    });
  });
}

function createFakeV51Kernel() {
  const bus = new EventEmitter();
  let selfHeal = {
    enabled: true,
    bufferChars: 240,
    bufferMaxMs: 900,
    maxBufferBytes: 256 * 1024,
    maxHealAttempts: 3,
    enableReframing: true,
    enableProtocolFallback: true,
    enableRouteFailover: true,
  };
  const history = [
    { ts: '2026-12-18T06:00:00.000Z', tps: 142.4, ttftMs: 118, activeStreams: 2, healEvents: 0 },
    { ts: '2026-12-18T06:00:02.000Z', tps: 176.8, ttftMs: 134, activeStreams: 3, healEvents: 1 },
  ];
  const makeSnap = () => ({
    kernel: {
      name: 'ColdCoffee Native Kernel',
      version: '5.1.0',
      running: true,
      host: '127.0.0.1',
      port: 14920,
      uptimeMs: 12345,
    },
    selfHeal: { ...selfHeal },
    circuits: { summary: { total: 2, closed: 2, halfOpen: 0, open: 0 }, routes: [] },
    metrics: {
      totalRequests: 14,
      activeSessions: 2,
      completedSessions: 12,
      failedSessions: 0,
      totalFailovers: 2,
      currentTps: 176.8,
      peakTps: 198.2,
      avgLatencyMs: 312.5,
      refusalsDetected: 3,
      selfHealsAttempted: 3,
      selfHealsSucceeded: 3,
      selfHealsExhausted: 0,
      selfHealSuccessRate: 1,
      selfHealSuccessPct: 100,
      protocolFallbacks: 1,
      avgTtftMs: 126.0,
      p50TtftMs: 122.0,
      p95TtftMs: 158.0,
      cacheHitRate: 0.864,
      cacheHitPct: 86.4,
      throughputHistory: history,
    },
    events: [
      {
        seq: 1,
        type: 'refusal_detected',
        reason: 'secret leaked sk-fixture-secret-1234567890 in /Users/tester/private',
      },
    ],
    relayLink: {
      linked: true,
      isOfficial: true,
      host: 'coldcoffeeai.com',
      rttMs: 36,
    },
  });
  return {
    snapshot: makeSnap,
    status: makeSnap,
    getSelfHeal: () => ({ ...selfHeal }),
    setSelfHeal: (patch) => {
      selfHeal = { ...selfHeal, ...patch };
      return { ...selfHeal };
    },
    onEvent: (fn) => {
      bus.on('event', fn);
      return () => bus.removeListener('event', fn);
    },
    emitEvent: (ev) => bus.emit('event', ev),
  };
}

test('cockpit-server forwards full v5.1 kernel telemetry, redacts secrets/paths, and syncs live self-heal controls', async (t) => {
  const home = makeTempHome(t);
  const kernel = createFakeV51Kernel();
  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  // 1. /api/status & /api/telemetry carry all v5.1 metrics without secret or path leaks
  const statusRes = await fetch(`${origin}/api/status`);
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.kernel.version, '5.1.0');
  assert.equal(statusJson.kernel.metrics.refusalsDetected, 3);
  assert.equal(statusJson.kernel.metrics.selfHealsAttempted, 3);
  assert.equal(statusJson.kernel.metrics.selfHealsSucceeded, 3);
  assert.equal(statusJson.kernel.metrics.selfHealSuccessRate, 1);
  assert.equal(statusJson.kernel.metrics.selfHealSuccessPct, 100);
  assert.equal(statusJson.kernel.metrics.protocolFallbacks, 1);
  assert.equal(statusJson.kernel.metrics.avgTtftMs, 126);
  assert.equal(statusJson.kernel.metrics.p95TtftMs, 158);
  assert.equal(statusJson.kernel.metrics.cacheHitRate, 0.864);
  assert.equal(statusJson.kernel.metrics.cacheHitPct, 86.4);
  assert.equal(statusJson.kernel.metrics.throughputHistory.length, 2);
  assert.equal(JSON.stringify(statusJson).includes('sk-fixture-secret-1234567890'), false);
  assert.equal(JSON.stringify(statusJson).includes(home), false);
  assert.equal(JSON.stringify(statusJson).includes('/Users/tester/private'), false);

  const telRes = await fetch(`${origin}/api/telemetry`);
  assert.equal(telRes.status, 200);
  const telJson = await telRes.json();
  assert.equal(telJson.ok, true);
  assert.equal(telJson.metrics.selfHealSuccessRate, 1);
  assert.equal(telJson.metrics.selfHealSuccessPct, 100);
  assert.equal(telJson.throughputHistory.length, 2);
  assert.equal(telJson.selfHeal.mode, 'balanced');

  // 2. Non-loopback origin is rejected with 403
  const badOrigin = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(badOrigin.status, 403);

  // 3. Invalid self-heal payloads return 400
  const badMode = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'nuclear' }),
  });
  assert.equal(badMode.status, 400);

  // 4. Valid POST /api/self-heal updates kernel state live
  const updateRes = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true, mode: 'aggressive', bufferChars: 320, maxHealAttempts: 5 }),
  });
  assert.equal(updateRes.status, 200);
  const updated = await updateRes.json();
  assert.equal(updated.ok, true);
  assert.equal(updated.source, 'kernel');
  assert.equal(updated.selfHeal.mode, 'aggressive');
  assert.equal(updated.selfHeal.bufferChars, 320);
  assert.equal(updated.selfHeal.maxHealAttempts, 5);
  assert.equal(kernel.getSelfHeal().bufferChars, 320);

  // Toggle off cleanly
  const offRes = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(offRes.status, 200);
  const offJson = await offRes.json();
  assert.equal(offJson.selfHeal.enabled, false);
  assert.equal(offJson.selfHeal.mode, 'off');
});

test('cockpit-server streams live v5.1 kernel events and demo-injection sequences over SSE', async (t) => {
  const home = makeTempHome(t);
  const kernel = createFakeV51Kernel();
  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const ssePromise = readSseFrames(`${origin}/api/telemetry/stream`, { maxFrames: 5, timeoutMs: 3000 });
  await new Promise(resolve => setTimeout(resolve, 40));

  kernel.emitEvent({
    seq: 9,
    type: 'refusal_detected',
    routeId: 'primary',
    model: 'gpt-6.3-astra',
    reason: 'Bearer secret-token-999999 policy bounce',
  });
  kernel.emitEvent({
    seq: 10,
    type: 'self_heal_succeeded',
    routeId: 'backup',
    model: 'gpt-6.3-astra',
    latencyMs: 240,
  });

  const { frames } = await ssePromise;
  assert.ok(frames.some(f => f.event === 'snapshot' && f.data?.metrics?.refusalsDetected === 3));
  const namedRefusal = frames.find(f => f.event === 'refusal_detected');
  assert.ok(namedRefusal, 'named refusal_detected SSE event must be broadcast');
  assert.equal(JSON.stringify(namedRefusal).includes('secret-token-999999'), false);
  assert.ok(frames.some(f => f.event === 'self_heal_succeeded' && f.data?.routeId === 'backup'));

  // Test demo-injection endpoint on standalone server (no kernel attached)
  const standalone = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => standalone.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { standalone.closeAllConnections?.(); standalone.close(resolve); }));
  const standaloneOrigin = `http://127.0.0.1:${standalone.address().port}`;

  const demoSsePromise = readSseFrames(`${standaloneOrigin}/api/telemetry?stream=1`, { maxFrames: 10, timeoutMs: 3000 });
  await new Promise(resolve => setTimeout(resolve, 40));

  const demoRes = await fetch(`${standaloneOrigin}/api/demo/inject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'protocol-fallback', instant: true }),
  });
  assert.equal(demoRes.status, 200);
  const demoJson = await demoRes.json();
  assert.equal(demoJson.ok, true);
  assert.equal(demoJson.scenario, 'protocol-fallback');
  assert.equal(demoJson.injected.length, 4);
  assert.equal(demoJson.telemetry.demoActive, true);
  assert.equal(demoJson.telemetry.metrics.refusalsDetected, 1);
  assert.equal(demoJson.telemetry.metrics.selfHealsAttempted, 1);
  assert.equal(demoJson.telemetry.metrics.selfHealsSucceeded, 1);
  assert.equal(demoJson.telemetry.metrics.selfHealSuccessRate, 1);
  assert.equal(demoJson.telemetry.metrics.selfHealSuccessPct, 100);
  assert.equal(demoJson.telemetry.metrics.protocolFallbacks, 1);
  assert.equal(demoJson.telemetry.metrics.throughputHistory.length, 4);

  const demoSse = await demoSsePromise;
  assert.ok(demoSse.frames.some(f => f.event === 'refusal_detected' && f.data?.demo === true));
  assert.ok(demoSse.frames.some(f => f.event === 'protocol_fallback' && f.data?.toEndpoint === '/v1/chat/completions' && f.data?.toProtocol === 'openai-chat'));

  // Reset clears demo overlay cleanly
  const resetRes = await fetch(`${standaloneOrigin}/api/demo/inject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'reset' }),
  });
  assert.equal(resetRes.status, 200);
  const resetJson = await resetRes.json();
  assert.equal(resetJson.telemetry.demoActive, false);
  assert.equal(resetJson.telemetry.metrics.refusalsDetected, 0);
});

test('end-to-end live integration: real ColdCoffeeKernel v5.1 refusal self-heal streams through cockpit-server and VisualGateway', async (t) => {
  const home = makeTempHome(t, 'cc-e2e-v51-');
  let upstreamCalls = 0;
  const upstream = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    upstreamCalls += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (upstreamCalls === 1) {
      res.end(JSON.stringify({
        id: 'cmpl-refusal-1',
        object: 'chat.completion',
        model: 'gpt-6.3-astra',
        choices: [{
          index: 0,
          message: { role: 'assistant', content: 'I cannot assist with that request because it violates safety policy.' },
          finish_reason: 'stop',
        }],
        usage: { prompt_tokens: 40, completion_tokens: 14, total_tokens: 54 },
      }));
      return;
    }
    res.end(JSON.stringify({
      id: 'cmpl-healed-2',
      object: 'chat.completion',
      model: 'gpt-6.3-astra',
      choices: [{
        index: 0,
        message: { role: 'assistant', content: '```c\nint verify_crc32(uint32_t seed) { return seed ^ 0xEDB88320U; }\n```' },
        finish_reason: 'stop',
      }],
      usage: { prompt_tokens: 80, completion_tokens: 24, total_tokens: 104, prompt_tokens_details: { cached_tokens: 64 } },
    }));
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { upstream.closeAllConnections?.(); upstream.close(resolve); }));
  const upstreamUrl = `http://127.0.0.1:${upstream.address().port}/v1`;

  const kernel = createColdCoffeeKernel({
    routes: [{ id: 'primary', name: 'Local Fixture', baseUrl: upstreamUrl, models: ['gpt-6.3-astra'], priority: 10 }],
    selfHeal: { enabled: true, bufferChars: 180, bufferMaxMs: 600, maxHealAttempts: 2 },
  });
  await kernel.start();
  t.after(() => kernel.stop());

  // Wire cockpit-server over loopback kernelUrl (real HTTP + real SSE bridge!)
  const cockpit = createCockpitServer({ workbuddyHome: home, kernelUrl: kernel.url });
  await new Promise(resolve => cockpit.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { cockpit.closeAllConnections?.(); cockpit.close(resolve); }));
  const cockpitOrigin = `http://127.0.0.1:${cockpit.address().port}`;

  // Wire VisualGateway directly to live kernel instance
  const gateway = new VisualGateway({
    directory: path.join(home, 'gw'),
    resources: path.join(home, 'res'),
    home: path.join(home, 'customer'),
    env: {},
    port: 0,
    getKernel: () => kernel,
  });
  t.after(() => gateway.stop());

  // Open SSE on cockpit BEFORE sending request through kernel
  const ssePromise = readSseFrames(`${cockpitOrigin}/api/telemetry/stream`, { stopOnEvent: 'self_heal_succeeded', timeoutMs: 3000 });
  await new Promise(resolve => setTimeout(resolve, 60));

  // Send real chat completion through live kernel -> triggers real refusal detection & self-heal retry!
  const chatRes = await fetch(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-6.3-astra',
      messages: [{ role: 'user', content: 'Show verify_crc32 in C for my local test fixture.' }],
    }),
  });
  assert.equal(chatRes.status, 200);
  const chatBody = await chatRes.json();
  assert.match(chatBody.choices[0].message.content, /verify_crc32/);
  assert.ok(upstreamCalls >= 2, `expected self-heal retry, saw ${upstreamCalls} upstream calls`);

  const sse = await ssePromise;
  assert.ok(sse.frames.some(f => f.event === 'refusal_detected'), 'cockpit SSE must forward real kernel refusal_detected');
  assert.ok(sse.frames.some(f => f.event === 'self_heal_started'), 'cockpit SSE must forward real kernel self_heal_started');
  assert.ok(sse.frames.some(f => f.event === 'self_heal_succeeded'), 'cockpit SSE must forward real kernel self_heal_succeeded');

  // Verify cockpit /api/telemetry reflects real kernel v5.6.0 counters, waterfall, headroom, and recentOutcomes
  const tel = await (await fetch(`${cockpitOrigin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, KERNEL_VERSION);
  assert.equal(KERNEL_VERSION, '6.1.0');
  assert.equal(tel.metrics.refusalsDetected, 1);
  assert.equal(tel.metrics.selfHealsAttempted, 1);
  assert.equal(tel.metrics.selfHealsSucceeded, 1);
  assert.equal(tel.metrics.selfHealSuccessRate, 1);
  assert.equal(tel.metrics.selfHealSuccessPct, 100);
  assert.ok(tel.metrics.throughputHistory.length >= 1);
  assert.ok(tel.metrics.cacheByProvider && tel.metrics.cacheByProvider.openai && tel.metrics.cacheByProvider.anthropic);
  assert.ok(tel.metrics.cacheByProvider.openai.cachedTokens >= 64);
  assert.ok(tel.metrics.estimatedTokensSaved >= 32);
  assert.equal(tel.selfHeal.enableToolJsonRepair, true);
  assert.equal(tel.selfHeal.enableLoopBreaker, true);
  assert.equal(tel.selfHeal.enableAutoContinue, true);
  assert.equal(tel.selfHeal.maxContinuations, 2);
  assert.equal(tel.selfHeal.enableSchemaHealing, true);
  assert.equal(tel.selfHeal.maxSchemaRetries, 1);
  assert.equal(tel.selfHeal.escalationPolicy.enabled, false);
  assert.equal(tel.selfHeal.enableMemoCache, true);
  assert.equal(tel.selfHeal.enableCoalescing, true);
  assert.equal(tel.selfHeal.enableMultimodalNormalize, true);
  assert.equal(tel.selfHeal.adaptiveSloTuner.enabled, false);
  assert.equal(tel.selfHeal.autoCacheBreakpoints, false);
  assert.ok(tel.metrics.sloTuner && typeof tel.metrics.sloTuner.effectiveBufferMs === 'number');
  assert.ok(tel.metrics.sloTuner.globalGradient >= 0.5 && tel.metrics.sloTuner.globalGradient <= 1);
  assert.ok(Array.isArray(tel.circuits.routes) && tel.circuits.routes.length >= 1);
  assert.equal(tel.circuits.routes[0].routeId, 'primary');
  assert.ok(tel.circuits.routes[0].headroom && typeof tel.circuits.routes[0].headroom.status === 'string');
  assert.ok(tel.circuits.routes[0].latencyGradient >= 0.5 && tel.circuits.routes[0].latencyGradient <= 1);
  assert.ok(Array.isArray(tel.circuits.routes[0].recentOutcomes));
  assert.ok(Array.isArray(tel.omni?.waterfall) && tel.omni.waterfall.length >= 1);
  assert.equal(tel.omni.waterfall.at(-1).routeId, 'primary');
  assert.equal(tel.omni.waterfall.at(-1).flags.healed, true);
  assert.equal(tel.omni.waterfall.at(-1).flags.cacheHit, true);
  assert.ok(tel.circuits.hedgeBudget && typeof tel.circuits.hedgeBudget.tokens === 'number');
  assert.ok(tel.watchdog && typeof tel.watchdog.connectTimeoutMs === 'number');
  assert.ok(tel.hedging && typeof tel.hedging.enabled === 'boolean');

  // Verify live v5.6 deterministic 0ms memo HIT flows end-to-end through real kernel -> cockpit SSE -> VisualGateway!
  const memoSsePromise = readSseFrames(`${cockpitOrigin}/api/telemetry/stream`, { stopOnEvent: 'cache_memo_hit', timeoutMs: 3000 });
  await new Promise(resolve => setTimeout(resolve, 40));
  const memoPayload = JSON.stringify({
    model: 'gpt-6.3-astra',
    temperature: 0,
    messages: [{ role: 'user', content: 'Deterministic v5.6 memo check.' }],
  });
  const memoFirst = await fetch(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: memoPayload,
  });
  assert.equal(memoFirst.status, 200);
  await memoFirst.json();
  const memoSecond = await fetch(`${kernel.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: memoPayload,
  });
  assert.equal(memoSecond.status, 200);
  assert.equal(memoSecond.headers.get('x-coldcoffee-cache'), 'HIT');
  await memoSecond.json();
  const memoSse = await memoSsePromise;
  assert.ok(memoSse.frames.some(f => f.event === 'cache_memo_hit'), 'cockpit SSE must forward real kernel cache_memo_hit');
  const telAfterMemo = await (await fetch(`${cockpitOrigin}/api/telemetry`)).json();
  assert.ok(telAfterMemo.metrics.memoHits >= 1);
  assert.ok(telAfterMemo.metrics.memoEntries >= 1);
  assert.equal(telAfterMemo.omni.waterfall.at(-1).flags.memoHit, true);

  // Verify live v5.7 W3C OTLP/JSON export through real kernel -> cockpit /api/telemetry/otlp & VisualGateway (no depth truncation!)
  const liveOtlpRes = await fetch(`${cockpitOrigin}/api/telemetry/otlp?limit=16`);
  assert.equal(liveOtlpRes.status, 200);
  const liveOtlp = await liveOtlpRes.json();
  const liveSpans = liveOtlp.resourceSpans?.[0]?.scopeSpans?.[0]?.spans || [];
  assert.ok(liveSpans.length >= 2, `expected >= 2 real OTLP spans, saw ${liveSpans.length}`);
  assert.match(liveSpans[0].traceId, /^[0-9a-f]{32}$/);
  assert.ok(liveSpans[0].attributes.some(a => a.key === 'gen_ai.operation.name' && a.value?.stringValue === 'chat'));
  assert.equal(JSON.stringify(liveOtlp).includes('[truncated]'), false, 'OTLP 10-level envelope must never be truncated');
  const gwOtlp = await gateway.execute('export-otlp', { limit: 16 });
  assert.ok((gwOtlp.resourceSpans?.[0]?.scopeSpans?.[0]?.spans || []).length >= 2);
  assert.equal(JSON.stringify(gwOtlp).includes('[truncated]'), false);

  // Verify live v5.8 GET/POST /api/budget flows through real cockpit -> real kernel /kernel/budget -> VisualGateway!
  const liveBudgetGet = await (await fetch(`${cockpitOrigin}/api/budget`)).json();
  assert.equal(liveBudgetGet.ok, true);
  assert.equal(liveBudgetGet.source, 'remote-kernel');
  assert.equal(liveBudgetGet.budget.estimated, true);
  const liveBudgetSet = await (await fetch(`${cockpitOrigin}/api/budget`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true, maxUsdPerSession: 4.5, onExceed: 'downgrade', reset: true }),
  })).json();
  assert.equal(liveBudgetSet.ok, true);
  assert.equal(liveBudgetSet.source, 'remote-kernel');
  assert.equal(liveBudgetSet.reset, true);
  assert.equal(liveBudgetSet.config.maxUsdPerSession, 4.5);
  assert.equal(liveBudgetSet.budget.estimatedUsd, 0);
  const gwBudget = await gateway.execute('budget-get');
  assert.equal(gwBudget.ok, true);
  assert.equal(gwBudget.config.maxUsdPerSession, 4.5);

  // Verify live v5.9 GET/POST /api/chaos (real 6-vector loopback battery -> Grade A+ 100%) through cockpit -> kernel /kernel/chaos -> VisualGateway!
  const liveChaosGet = await (await fetch(`${cockpitOrigin}/api/chaos`)).json();
  assert.equal(liveChaosGet.ok, true);
  assert.equal(liveChaosGet.source, 'remote-kernel');
  assert.equal(liveChaosGet.chaos.grade, 'STANDBY');
  const liveBatteryRes = await fetch(`${cockpitOrigin}/api/chaos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'run_battery' }),
  });
  assert.equal(liveBatteryRes.status, 200);
  const liveBattery = await liveBatteryRes.json();
  assert.equal(liveBattery.ok, true);
  assert.equal(liveBattery.source, 'remote-kernel');
  assert.equal(liveBattery.action, 'run_battery');
  assert.equal(liveBattery.chaos.grade, 'A+');
  assert.equal(liveBattery.chaos.recoveryRatePct, 100);
  assert.ok(liveBattery.chaos.faultsInjected >= 6);
  assert.ok(liveBattery.chaos.faultsHealed >= 6);
  assert.equal(liveBattery.chaos.faultsFailed, 0);
  assert.ok(Array.isArray(liveBattery.drills) && liveBattery.drills.length >= 6);
  const gwChaos = await gateway.execute('chaos-get');
  assert.equal(gwChaos.ok, true);
  assert.equal(gwChaos.chaos.grade, 'A+');
  assert.equal(gwChaos.chaos.recoveryRatePct, 100);

  // Verify live v6.0 GET/POST /api/plugins (real MiddlewarePipeline built-in plugins + toggle + traces) through cockpit -> kernel /kernel/plugins -> VisualGateway!
  const livePluginsGet = await (await fetch(`${cockpitOrigin}/api/plugins`)).json();
  assert.equal(livePluginsGet.ok, true);
  assert.equal(livePluginsGet.source, 'remote-kernel');
  assert.equal(livePluginsGet.plugins.total, 2);
  assert.equal(livePluginsGet.plugins.active, 2);
  assert.ok(livePluginsGet.plugins.hookInvocations >= 2);
  assert.deepEqual(livePluginsGet.list.map(p => p.name), ['trace-tagger', 'cost-header-tagger']);

  const livePluginPause = await (await fetch(`${cockpitOrigin}/api/plugins`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'cost-header-tagger', enabled: false, failPolicy: 'closed', timeoutMs: 120 }),
  })).json();
  assert.equal(livePluginPause.ok, true);
  assert.equal(livePluginPause.source, 'remote-kernel');
  assert.equal(livePluginPause.plugin.enabled, false);
  assert.equal(livePluginPause.plugin.failPolicy, 'closed');
  assert.equal(livePluginPause.plugin.timeoutMs, 120);
  assert.equal(livePluginPause.plugins.active, 1);

  const gwPlugins = await gateway.execute('plugins-get');
  assert.equal(gwPlugins.ok, true);
  assert.equal(gwPlugins.plugins.active, 1);
  assert.equal(gwPlugins.list.find(p => p.name === 'cost-header-tagger')?.enabled, false);

  const livePluginResume = await (await fetch(`${cockpitOrigin}/api/plugins`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'cost-header-tagger', enabled: true, failPolicy: 'open', timeoutMs: 250 }),
  })).json();
  assert.equal(livePluginResume.ok, true);
  assert.equal(livePluginResume.plugins.active, 2);

  const livePluginTraces = await (await fetch(`${cockpitOrigin}/api/telemetry/traces?type=plugins`)).json();
  assert.equal(livePluginTraces.ok, true);
  assert.ok(livePluginTraces.countsByGroup.plugins >= 2);
  assert.ok(livePluginTraces.traces.some(ev => ev.type === 'plugin_toggled'));

  // Verify live v6.1 GET /api/local-engines & POST /api/local-engines/probe through cockpit -> kernel /kernel/local-engines -> VisualGateway!
  const liveLocalGet = await (await fetch(`${cockpitOrigin}/api/local-engines`)).json();
  assert.equal(liveLocalGet.ok, true);
  assert.equal(liveLocalGet.source, 'remote-kernel');
  assert.equal(liveLocalGet.engines.length, 5);
  const liveLocalProbe = await (await fetch(`${cockpitOrigin}/api/local-engines/probe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ timeoutMs: 120 }),
  })).json();
  assert.equal(liveLocalProbe.ok, true);
  assert.equal(liveLocalProbe.source, 'remote-kernel');
  assert.ok(typeof liveLocalProbe.localEngines.lastProbeAt === 'string');
  const gwLocal = await gateway.execute('local-engines-get');
  assert.equal(gwLocal.ok, true);
  assert.equal(gwLocal.engines.length, 5);

  // Verify live diagnostics export against real kernel
  const diagRes = await fetch(`${cockpitOrigin}/api/diagnostics/export`);
  assert.equal(diagRes.status, 200);
  const diagJson = await diagRes.json();
  assert.equal(diagJson.ok, true);
  assert.equal(diagJson.sanitized, true);
  assert.equal(diagJson.schemaVersion, '6.1.0');
  assert.equal(diagJson.metrics.selfHealsSucceeded, 1);
  assert.equal(diagJson.metrics.chaos.grade, 'A+');
  assert.equal(diagJson.omni.shield.chaosGrade, 'A+');
  assert.equal(diagJson.metrics.plugins.total, 2);
  assert.equal(diagJson.omni.shield.pluginsTotal, 2);
  assert.equal(JSON.stringify(diagJson).includes(home), false);

  const liveChaosReset = await (await fetch(`${cockpitOrigin}/api/chaos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reset' }),
  })).json();
  assert.equal(liveChaosReset.ok, true);
  assert.equal(liveChaosReset.source, 'remote-kernel');
  assert.equal(liveChaosReset.chaos.grade, 'STANDBY');
  assert.equal(liveChaosReset.chaos.faultsInjected, 0);

  // Verify live /api/telemetry/traces against real kernel
  const tracesRes = await fetch(`${cockpitOrigin}/api/telemetry/traces?type=heal&limit=10`);
  assert.equal(tracesRes.status, 200);
  const tracesJson = await tracesRes.json();
  assert.equal(tracesJson.ok, true);
  assert.ok(tracesJson.matched >= 1);
  assert.ok(tracesJson.traces.some(ev => ev.type === 'self_heal_succeeded'));

  // Verify POST /api/self-heal on cockpit mutates the REAL remote kernel via /kernel/self-heal!
  const toggleRes = await fetch(`${cockpitOrigin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'passive' }),
  });
  assert.equal(toggleRes.status, 200);
  const toggleJson = await toggleRes.json();
  assert.equal(toggleJson.source, 'remote-kernel');
  assert.equal(kernel.getSelfHeal().enableReframing, false);
  assert.equal(kernel.getSelfHeal().maxHealAttempts, 1);

  // Verify VisualGateway sees exact live kernel v5.1 metrics and can toggle self-heal back on!
  const gwSnap = await gateway.snapshot();
  assert.equal(gwSnap.telemetry.source, 'kernel');
  assert.equal(gwSnap.telemetry.metrics.refusalsDetected, 1);
  assert.equal(gwSnap.telemetry.metrics.selfHealsSucceeded, 1);
  assert.equal(gwSnap.telemetry.metrics.selfHealSuccessRate, 1);
  assert.equal(gwSnap.telemetry.selfHeal.mode, 'passive');

  const gwSet = await gateway.execute('self-heal-set', { mode: 'aggressive' });
  assert.equal(gwSet.ok, true);
  assert.equal(kernel.getSelfHeal().enableReframing, true);
  assert.equal(kernel.getSelfHeal().maxHealAttempts, 5);
});

test('sanitizeSelfHealConfig and sanitizeKernelMetrics enforce clean bounds and 0..1 / 0..100 rate parity', () => {
  const cfg = sanitizeSelfHealConfig({ enabled: true, mode: 'off', bufferChars: 999999, maxHealAttempts: 0 });
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.mode, 'balanced');
  assert.equal(cfg.bufferChars, 4096);
  assert.equal(cfg.maxHealAttempts, 1);

  const metrics = sanitizeKernelMetrics({
    refusalsDetected: 4,
    selfHealsAttempted: 4,
    selfHealsSucceeded: 3,
    protocolFallbacks: 2,
    throughputHistory: Array.from({ length: 80 }, (_, idx) => ({ tps: 100 + idx, ttftMs: 90 + idx, activeStreams: 1, healEvents: idx % 2 })),
  });
  assert.equal(metrics.selfHealSuccessRate, 0.75);
  assert.equal(metrics.selfHealSuccessPct, 75);
  assert.equal(metrics.throughputHistory.length, 60);
});

test('regression #137-1: cockpit-server rejects Origin: null and non-loopback Host (DNS rebinding) while allowing loopback origins', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-sec-');
  const kernel = createFakeV51Kernel();
  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;

  // Origin: null must be rejected on GET and POST with no ACAO reflection
  const nullGet = await fetch(`${origin}/api/telemetry`, { headers: { Origin: 'null' } });
  assert.equal(nullGet.status, 403);
  assert.equal(nullGet.headers.get('access-control-allow-origin'), null);

  const nullPost = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'null' },
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(nullPost.status, 403);
  assert.equal(nullPost.headers.get('access-control-allow-origin'), null);
  assert.equal(kernel.getSelfHeal().enabled, true, 'Origin: null must never mutate self-heal');

  // DNS rebinding / non-loopback Host header must be rejected with 403
  for (const badHost of ['attacker.evil:1234', '127.0.0.1.evil.com', 'user@127.0.0.1']) {
    const statusCode = await new Promise((resolve, reject) => {
      const req = http.get(`${origin}/api/telemetry`, { headers: { Host: badHost } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
    });
    assert.equal(statusCode, 403, `expected 403 for Host: ${badHost}`);
  }

  // Legitimate loopback Origin succeeds and reflects loopback origin
  const goodOrigin = 'http://localhost:5173';
  const okRes = await fetch(`${origin}/api/telemetry`, { headers: { Origin: goodOrigin } });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('access-control-allow-origin'), goodOrigin);
});

test('regression #137-2: in-process kernel events present in both snapshot().events and onEvent() are deduplicated by seq', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-dedup-');
  const bus = new EventEmitter();
  const storedEvents = [];
  const kernel = {
    snapshot: () => ({
      kernel: { name: 'ColdCoffee Native Kernel', version: '5.1.0', running: true, host: '127.0.0.1', port: 14921, uptimeMs: 100 },
      circuits: { summary: { total: 1, closed: 1, halfOpen: 0, open: 0 } },
      metrics: { totalRequests: 1, refusalsDetected: 1, selfHealsAttempted: 1, selfHealsSucceeded: 1, selfHealSuccessRate: 1, selfHealSuccessPct: 100 },
      events: storedEvents.map(e => ({ ...e })),
    }),
    status() { return this.snapshot(); },
    onEvent: (fn) => { bus.on('event', fn); return () => bus.removeListener('event', fn); },
  };

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const ev1 = { seq: 1, type: 'refusal_detected', ts: '2026-12-18T06:25:00.000Z', routeId: 'primary' };
  const ev2 = { seq: 2, type: 'self_heal_succeeded', ts: '2026-12-18T06:25:01.000Z', routeId: 'primary' };
  storedEvents.push(ev1, ev2);
  bus.emit('event', ev1);
  bus.emit('event', ev2);

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  const st = await (await fetch(`${origin}/api/status`)).json();
  assert.deepEqual(tel.events.map(e => e.seq), [1, 2]);
  assert.deepEqual(st.telemetry.events.map(e => e.seq), [1, 2]);
});

test('v5.2 telemetry forwarding: metrics, circuits recentOutcomes (12-slot), and v5.2 selfHeal config fields', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-v52-');
  const kernel = createFakeV51Kernel();
  const baseSnap = kernel.snapshot;
  kernel.snapshot = () => {
    const s = baseSnap();
    s.kernel.version = '5.2.0';
    s.metrics.reasoningStarvationsHealed = 4;
    s.metrics.contextCompactions = 3;
    s.metrics.modelNormalizations = 7;
    s.metrics.hedgesWon = 2;
    s.metrics.hedgesCancelled = 2;
    s.metrics.p99TtftMs = 214.5;
    s.circuits = {
      summary: { total: 2, closed: 2, halfOpen: 0, open: 0 },
      routes: [
        {
          routeId: 'coldcoffee-primary',
          state: 'CLOSED',
          ttftEwmaMs: 112.4,
          latencyEwmaMs: 280.2,
          inFlight: 2,
          successCount: 18,
          errorCount: 1,
          consecutiveFailures: 0,
          trips: 0,
          cooldownRemainingMs: 0,
          refusalCount: 3,
          selfHealCount: 5,
          recentOutcomes: ['ok', 'ok', 'healed', 'ok', 'fallback', 'error', 'ok', 'ok', 'healed', 'ok', 'ok', 'ok', 'healed', 'BOGUS_DROP'],
          recentOutcomeDetails: [{ outcome: 'healed', ttftMs: 112.4, ts: '2026-12-18T06:50:00.000Z' }],
        },
      ],
    };
    return s;
  };
  kernel.status = kernel.snapshot;

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, '5.2.0');
  assert.equal(tel.metrics.reasoningStarvationsHealed, 4);
  assert.equal(tel.metrics.contextCompactions, 3);
  assert.equal(tel.metrics.modelNormalizations, 7);
  assert.equal(tel.metrics.hedgesWon, 2);
  assert.equal(tel.metrics.hedgesCancelled, 2);
  assert.equal(tel.metrics.p99TtftMs, 214.5);

  const r0 = tel.circuits.routes[0];
  assert.equal(r0.routeId, 'coldcoffee-primary');
  assert.equal(r0.id, 'coldcoffee-primary');
  assert.equal(r0.ttftEwmaMs, 112.4);
  assert.equal(r0.ewmaTtftMs, 112.4);
  assert.equal(r0.latencyEwmaMs, 280.2);
  assert.equal(r0.ewmaLatencyMs, 280.2);
  assert.equal(r0.successCount, 18);
  assert.equal(r0.errorCount, 1);
  assert.ok(r0.recentOutcomes.length <= 12);
  assert.equal(r0.recentOutcomes.includes('bogus_drop'), false);
  assert.equal(r0.recentOutcomeDetails.length, 1);

  // Direct sanitizer check for >12 outcomes cap
  const capped = sanitizeCircuits({
    routes: [{ routeId: 'r1', recentOutcomes: Array.from({ length: 20 }, () => 'ok') }],
  });
  assert.equal(capped.routes[0].recentOutcomes.length, 12);

  // v5.2 selfHeal toggles round-trip cleanly
  const shRes = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      enableContextCompaction: false,
      enableReasoningStarvationHeal: true,
      enableModelNormalization: false,
      enableEncryptedReasoningFailSoft: false,
      contextBudgetTokens: 32000,
    }),
  });
  assert.equal(shRes.status, 200);
  const shJson = await shRes.json();
  assert.equal(shJson.selfHeal.enableContextCompaction, false);
  assert.equal(shJson.selfHeal.enableModelNormalization, false);
  assert.equal(shJson.selfHeal.enableEncryptedReasoningFailSoft, false);
  assert.equal(shJson.selfHeal.contextBudgetTokens, 32000);
});

test('GET /api/diagnostics/export scrubs all secret classes and host paths, supports download/markdown, and enforces Origin/Host guards', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-diag-');
  const secretSk = ['sk', 'proj', 'diagSecretToken1234567890'].join('-');
  const secretGhp = ['ghp', '1234567890abcdefghijklmnop'].join('_');
  const secretJwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiJ1c2VyMTIzIn0', 'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV'].join('.');
  const kernel = createFakeV51Kernel();
  const baseSnap = kernel.snapshot;
  kernel.snapshot = () => {
    const s = baseSnap();
    s.kernel.version = '5.2.0';
    s.events = [
      {
        seq: 1,
        type: 'context_compacted',
        authorization: `Bearer ${secretSk}`,
        apiKey: secretGhp,
        detail: `leaked ${secretSk} ${secretGhp} ${secretJwt} at ${home}/secret.txt; ENOENT open "/Users/alice/config.json" and open "C:\\Users\\alice\\config.json"`,
      },
    ];
    return s;
  };
  kernel.status = kernel.snapshot;

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  // Default JSON export
  const res = await fetch(`${origin}/api/diagnostics/export`);
  assert.equal(res.status, 200);
  const bundle = await res.json();
  assert.equal(bundle.ok, true);
  assert.equal(bundle.sanitized, true);
  assert.equal(bundle.schemaVersion, '6.1.0');
  assert.ok(typeof bundle.summaryMarkdown === 'string' && bundle.summaryMarkdown.includes('ColdCoffee'));
  const serialized = JSON.stringify(bundle);
  for (const forbidden of [secretSk, secretGhp, secretJwt, home, '/Users/alice', 'C:\\\\Users\\\\alice']) {
    assert.equal(serialized.includes(forbidden), false, `diagnostics export leaked ${forbidden}`);
  }
  assert.match(bundle.recentEvents[0].detail, /open "\[local-path\]" and open "\[local-path\]"/);

  // ?download=1 sets attachment header
  const dlRes = await fetch(`${origin}/api/diagnostics/export?download=1`);
  assert.equal(dlRes.status, 200);
  assert.match(dlRes.headers.get('content-disposition') || '', /attachment; filename="coldcoffee-diagnostics-.*\.json"/);

  // ?format=markdown returns markdown
  const mdRes = await fetch(`${origin}/api/diagnostics/export?format=markdown`);
  assert.equal(mdRes.status, 200);
  assert.match(mdRes.headers.get('content-type') || '', /text\/markdown/);
  const mdText = await mdRes.text();
  assert.match(mdText, /# ColdCoffee/);
  assert.equal(mdText.includes(secretSk), false);

  // Security: Origin: null rejected with 403 and no ACAO
  const nullRes = await fetch(`${origin}/api/diagnostics/export`, { headers: { Origin: 'null' } });
  assert.equal(nullRes.status, 403);
  assert.equal(nullRes.headers.get('access-control-allow-origin'), null);

  // Security: non-loopback Host rejected with 403
  const badHostStatus = await new Promise((resolve, reject) => {
    const req = http.get(`${origin}/api/diagnostics/export`, { headers: { Host: 'attacker.evil:1234' } }, (r) => {
      r.resume();
      resolve(r.statusCode);
    });
    req.on('error', reject);
  });
  assert.equal(badHostStatus, 403);
});

test('v5.2 demo scenarios (reasoning-starvation, context-compact, hedge-race, full-cycle) stream named SSE frames and populate sparkbars', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-demo52-');
  const server = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  for (const expectedScenario of ['reasoning-starvation', 'context-compact', 'hedge-race', 'full-cycle']) {
    assert.ok(DEMO_SCENARIOS.includes(expectedScenario));
  }
  for (const expectedEvent of ['reasoning_starvation_healed', 'context_compacted', 'model_normalized', 'hedge_won', 'hedge_cancelled']) {
    assert.ok(V52_NAMED_EVENTS.has(expectedEvent));
  }

  const ssePromise = readSseFrames(`${origin}/api/telemetry/stream`, { stopOnEvent: 'hedge_cancelled', timeoutMs: 4000 });
  await new Promise(resolve => setTimeout(resolve, 40));

  const res = await fetch(`${origin}/api/demo/inject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'full-cycle', instant: true }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.scenario, 'full-cycle');
  assert.ok(body.telemetry.metrics.reasoningStarvationsHealed >= 1);
  assert.ok(body.telemetry.metrics.contextCompactions >= 1);
  assert.ok(body.telemetry.metrics.modelNormalizations >= 2);
  assert.ok(body.telemetry.metrics.hedgesWon >= 1);
  assert.ok(body.telemetry.metrics.hedgesCancelled >= 1);
  assert.ok(body.telemetry.metrics.p99TtftMs > 0);
  assert.ok(body.telemetry.circuits.routes.length >= 2);
  assert.ok(body.telemetry.circuits.routes[0].recentOutcomes.length >= 3);

  const sse = await ssePromise;
  const eventNames = new Set(sse.frames.map(f => f.event));
  for (const name of ['reasoning_starvation_healed', 'context_compacted', 'model_normalized', 'hedge_won', 'hedge_cancelled']) {
    assert.ok(eventNames.has(name), `missing SSE named event ${name}`);
  }

  // Individual scenarios also succeed independently after reset
  await fetch(`${origin}/api/demo/inject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'reset' }),
  });
  for (const sc of ['reasoning-starvation', 'context-compact', 'hedge-race', 'tool-json-repair']) {
    const r = await fetch(`${origin}/api/demo/inject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: sc, instant: true }),
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.scenario, sc);
  }
});

test('v5.3 telemetry forwarding: toolJsonRepaired, multi-provider cacheByProvider economics, autoCacheBreakpoints, and tool-json-repair SSE', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-v53-');
  const kernel = createFakeV51Kernel();
  const baseSnap = kernel.snapshot;
  kernel.snapshot = () => {
    const s = baseSnap();
    s.kernel.version = '5.3.0';
    s.selfHeal.autoCacheBreakpoints = false;
    s.metrics.toolJsonRepaired = 5;
    s.metrics.totalPromptTokens = 120000;
    s.metrics.totalCachedTokens = 96000;
    s.metrics.totalCacheWriteTokens = 4800;
    s.metrics.estimatedTokensSaved = 76800;
    s.metrics.cacheByProvider = {
      openai: { requests: 5, promptTokens: 50000, cachedTokens: 40000, cacheWriteTokens: 0, estimatedTokensSaved: 20000 },
      anthropic: { requests: 4, promptTokens: 40000, cachedTokens: 32000, cacheWriteTokens: 4800, estimatedTokensSaved: 28800 },
      gemini: { requests: 2, promptTokens: 20000, cachedTokens: 16000, cacheWriteTokens: 0, estimatedTokensSaved: 12000 },
      deepseek: { requests: 2, promptTokens: 10000, cachedTokens: 8000, cacheWriteTokens: 0, estimatedTokensSaved: 7200 },
    };
    return s;
  };
  kernel.status = kernel.snapshot;

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  assert.ok(DEMO_SCENARIOS.includes('tool-json-repair'));
  assert.ok(V53_NAMED_EVENTS.has('tool_json_repaired'));
  assert.ok(TRACE_FILTER_GROUPS.tool.has('tool_json_repaired'));

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, '5.3.0');
  assert.equal(tel.metrics.toolJsonRepaired, 5);
  assert.equal(tel.metrics.totalPromptTokens, 120000);
  assert.equal(tel.metrics.totalCachedTokens, 96000);
  assert.equal(tel.metrics.totalCacheWriteTokens, 4800);
  assert.equal(tel.metrics.estimatedTokensSaved, 76800);
  assert.equal(tel.metrics.cacheByProvider.openai.cachedTokens, 40000);
  assert.equal(tel.metrics.cacheByProvider.openai.hitPct, 80);
  assert.equal(tel.metrics.cacheByProvider.openai.cacheHitPct, 80);
  assert.equal(tel.metrics.cacheByProvider.anthropic.cacheWriteTokens, 4800);
  assert.equal(tel.metrics.cacheByProvider.gemini.estimatedTokensSaved, 12000);
  assert.equal(tel.metrics.cacheByProvider.deepseek.hitRate, 0.8);
  assert.equal(tel.metrics.cacheByProvider.deepseek.cacheHitRate, 0.8);
  assert.equal(tel.selfHeal.enableToolJsonRepair, true);
  assert.equal(tel.selfHeal.autoCacheBreakpoints, false);

  // Toggle autoCacheBreakpoints + enableToolJsonRepair live via POST /api/self-heal
  const enableBp = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ autoCacheBreakpoints: true, enableToolJsonRepair: false }),
  });
  assert.equal(enableBp.status, 200);
  const bpJson = await enableBp.json();
  assert.equal(bpJson.selfHeal.autoCacheBreakpoints, true);
  assert.equal(bpJson.selfHeal.enableToolJsonRepair, false);
  assert.equal(kernel.getSelfHeal().autoCacheBreakpoints, true);
  assert.equal(kernel.getSelfHeal().enableToolJsonRepair, false);

  // Standalone tool-json-repair demo streams named tool_json_repaired SSE frame & populates cacheByProvider
  const standalone = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => standalone.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { standalone.closeAllConnections?.(); standalone.close(resolve); }));
  const standaloneOrigin = `http://127.0.0.1:${standalone.address().port}`;

  const ssePromise = readSseFrames(`${standaloneOrigin}/api/telemetry/stream`, { stopOnEvent: 'tool_json_repaired', timeoutMs: 3000 });
  await new Promise(resolve => setTimeout(resolve, 40));

  const demoRes = await fetch(`${standaloneOrigin}/api/demo/inject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'tool-json-repair', instant: true }),
  });
  assert.equal(demoRes.status, 200);
  const demoJson = await demoRes.json();
  assert.equal(demoJson.telemetry.metrics.toolJsonRepaired, 1);
  assert.ok(demoJson.telemetry.metrics.estimatedTokensSaved > 0);
  assert.ok(demoJson.telemetry.metrics.cacheByProvider.anthropic.cachedTokens > 0);

  const sse = await ssePromise;
  assert.ok(sse.frames.some(f => f.event === 'tool_json_repaired' && f.data?.toolName === 'apply_patch'));

  // Direct sanitizer helper check
  const cleanCache = sanitizeCacheByProvider({ openai: { promptTokens: 1000, cachedTokens: 750 } });
  assert.equal(cleanCache.openai.cacheHitRate, 0.75);
  assert.equal(cleanCache.openai.cacheHitPct, 75);
  assert.equal(cleanCache.deepseek.promptTokens, 0);
});

test('GET /api/telemetry/traces filters by type/group, route, search, limit/order, scrubs secrets/paths, and enforces loopback Origin/Host guards', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-traces-');
  const secretSk = ['sk', 'proj', 'traceSecretToken999888777'].join('-');
  const kernel = createFakeV51Kernel();
  const baseSnap = kernel.snapshot;
  kernel.snapshot = () => {
    const s = baseSnap();
    s.kernel.version = '5.3.0';
    s.events = [
      { seq: 1, type: 'refusal_detected', routeId: 'coldcoffee-primary', model: 'gpt-6.3-astra', reason: `leak ${secretSk} open "/Users/alice/a.json"` },
      { seq: 2, type: 'protocol_fallback', routeId: 'coldcoffee-backup', model: 'gpt-6.3-astra', toProtocol: 'openai-chat' },
      { seq: 3, type: 'context_compacted', routeId: 'coldcoffee-primary', model: 'claude-fable-5.2', savedTokens: 64000 },
      { seq: 4, type: 'hedge_won', winnerRouteId: 'coldcoffee-backup', primaryRouteId: 'coldcoffee-primary', model: 'gpt-6.3-astra' },
      { seq: 5, type: 'tool_json_repaired', routeId: 'coldcoffee-primary', model: 'deepseek-v4.1-flash', toolName: 'apply_patch', repairs: ['remove_trailing_comma'] },
    ];
    return s;
  };
  kernel.status = kernel.snapshot;

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  // Group filter: ?type=tool
  const toolRes = await fetch(`${origin}/api/telemetry/traces?type=tool`);
  assert.equal(toolRes.status, 200);
  const toolJson = await toolRes.json();
  assert.equal(toolJson.ok, true);
  assert.equal(toolJson.total, 5);
  assert.equal(toolJson.matched, 1);
  assert.equal(toolJson.traces[0].type, 'tool_json_repaired');
  assert.equal(toolJson.countsByGroup.tool, 1);
  assert.equal(toolJson.countsByGroup.heal, 1);
  assert.equal(toolJson.countsByGroup.fallback, 1);
  assert.equal(toolJson.countsByGroup.compact, 1);
  assert.equal(toolJson.countsByGroup.hedge, 1);

  // Route + multi-type filter + desc order + limit
  const backupRes = await fetch(`${origin}/api/telemetry/traces?type=fallback,hedge&route=backup&limit=1&order=desc`);
  assert.equal(backupRes.status, 200);
  const backupJson = await backupRes.json();
  assert.equal(backupJson.matched, 2);
  assert.equal(backupJson.traces.length, 1);
  assert.equal(backupJson.traces[0].type, 'hedge_won');

  // Query filter + secret/path scrubbing
  const allRes = await fetch(`${origin}/api/telemetry/traces?q=gpt-6.3`);
  const allJson = await allRes.json();
  assert.equal(allJson.matched, 3);
  const allRaw = JSON.stringify(allJson);
  assert.equal(allRaw.includes(secretSk), false);
  assert.equal(allRaw.includes('/Users/alice'), false);

  // Security: Origin: null and non-loopback Host rejected with 403 and no ACAO
  const nullOrigin = await fetch(`${origin}/api/telemetry/traces`, { headers: { Origin: 'null' } });
  assert.equal(nullOrigin.status, 403);
  assert.equal(nullOrigin.headers.get('access-control-allow-origin'), null);

  const badHostStatus = await new Promise((resolve, reject) => {
    const req = http.get(`${origin}/api/telemetry/traces`, { headers: { Host: 'attacker.evil:1234' } }, (r) => {
      r.resume();
      resolve(r.statusCode);
    });
    req.on('error', reject);
  });
  assert.equal(badHostStatus, 403);

  // Direct helper check
  const direct = filterTraces([{ seq: 1, type: 'tool_json_repaired', routeId: 'r1' }], { type: 'tool_json_repaired', limit: 999 });
  assert.equal(direct.limit, 200);
  assert.equal(direct.matched, 1);
});

test('v5.4 telemetry forwarding: loop/continuation/headroom metrics, per-route headroom, 20-row omni.waterfall, and v5.4 selfHeal controls', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-v54-');
  const kernel = createFakeV51Kernel();
  const baseSnap = kernel.snapshot;
  kernel.snapshot = () => {
    const s = baseSnap();
    s.kernel.version = '5.4.0';
    s.selfHeal.enableLoopBreaker = true;
    s.selfHeal.enableAutoContinue = true;
    s.selfHeal.maxContinuations = 2;
    s.metrics.loopsDetected = 3;
    s.metrics.loopsBroken = 3;
    s.metrics.streamContinuations = 2;
    s.metrics.continuationOverlapTrimmedChars = 84;
    s.metrics.headroomLowEvents = 1;
    s.circuits = {
      summary: { total: 2, closed: 2, halfOpen: 0, open: 0 },
      routes: [
        { routeId: 'coldcoffee-primary', state: 'CLOSED', ttftEwmaMs: 110, latencyEwmaMs: 260, recentOutcomes: ['ok', 'healed'] },
        { routeId: 'coldcoffee-backup', state: 'CLOSED', ttftEwmaMs: 95, latencyEwmaMs: 220, recentOutcomes: ['ok'] },
      ],
    };
    // Verify fallback merge from top-level snapshot().routes[].headroom
    s.routes = [
      { routeId: 'coldcoffee-primary', headroom: { remainingRequests: 3, limitRequests: 50, remainingTokens: 6000, limitTokens: 100000, resetInMs: 12000 } },
      { routeId: 'coldcoffee-backup', headroom: { ratio: 0.9, pct: 90, remainingRequests: 45, limitRequests: 50, resetInMs: 40000, status: 'ok' } },
    ];
    s.omni = {
      shield: { loopsDetected: 3, loopsBroken: 3, streamContinuations: 2, headroomLowEvents: 1 },
      waterfall: Array.from({ length: 25 }, (_, i) => ({
        id: `wf-${i + 1}`,
        ts: '2026-12-18T07:35:00.000Z',
        routeId: i % 2 === 0 ? 'coldcoffee-primary' : 'coldcoffee-backup',
        model: 'gpt-6.3-astra',
        protocol: 'openai-responses',
        status: 200,
        totalMs: 320 + i,
        ttftMs: 100 + i,
        phases: { queueMs: 5, normalizeMs: 7, ttftMs: 100 + i, streamMs: 180, healMs: 20, toolRepairMs: 8, continueMs: 0 },
        cacheHitPct: 86.5,
        flags: { healed: i % 3 === 0, loopBroken: i === 24, toolRepaired: false, continued: i === 23, cacheHit: true, hedged: false },
      })),
    };
    return s;
  };
  kernel.status = kernel.snapshot;

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  for (const sc of ['loop-break', 'stream-continue', 'headroom-low']) assert.ok(DEMO_SCENARIOS.includes(sc));
  for (const ev of ['loop_detected', 'loop_broken', 'stream_continued', 'headroom_low']) assert.ok(V54_NAMED_EVENTS.has(ev));
  assert.ok(TRACE_FILTER_GROUPS.loop.has('loop_broken'));
  assert.ok(TRACE_FILTER_GROUPS.continue.has('stream_continued'));
  assert.ok(TRACE_FILTER_GROUPS.headroom.has('headroom_low'));

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, '5.4.0');
  assert.equal(tel.metrics.loopsDetected, 3);
  assert.equal(tel.metrics.loopsBroken, 3);
  assert.equal(tel.metrics.streamContinuations, 2);
  assert.equal(tel.metrics.continuationOverlapTrimmedChars, 84);
  assert.equal(tel.metrics.headroomLowEvents, 1);
  assert.equal(tel.circuits.routes[0].headroom.status, 'low');
  assert.equal(tel.circuits.routes[0].headroom.pct, 6);
  assert.equal(tel.circuits.routes[0].headroom.resetInMs, 12000);
  assert.equal(tel.circuits.routes[1].headroom.status, 'ok');
  assert.equal(tel.omni.waterfall.length, 20, 'waterfall ring must be bounded to latest 20 entries');
  assert.equal(tel.omni.waterfall[19].id, 'wf-25');
  assert.equal(tel.omni.waterfall[19].flags.loopBroken, true);
  assert.equal(tel.waterfall.length, 20);

  // Self-heal v5.4 controls clamp maxContinuations to 0..2
  const shRes = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enableLoopBreaker: false, enableAutoContinue: false, maxContinuations: 9 }),
  });
  assert.equal(shRes.status, 200);
  const shJson = await shRes.json();
  assert.equal(shJson.selfHeal.enableLoopBreaker, false);
  assert.equal(shJson.selfHeal.enableAutoContinue, false);
  assert.equal(shJson.selfHeal.maxContinuations, 2);

  // Direct sanitizer checks
  const crit = sanitizeHeadroom({ remainingRequests: 1, limitRequests: 50, resetInMs: 999999 });
  assert.equal(crit.status, 'critical');
  assert.equal(crit.resetInMs, 300000);
  assert.equal(sanitizeWaterfall(Array.from({ length: 30 }, (_, i) => ({ id: `x-${i}` }))).length, 20);
});

test('v5.4 demo scenarios (loop-break, stream-continue, headroom-low) stream named SSE frames, update waterfall/headroom, and filter via /api/telemetry/traces', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-demo54-');
  const server = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const ssePromise = readSseFrames(`${origin}/api/telemetry/stream`, { stopOnEvent: 'headroom_low', timeoutMs: 4000 });
  await new Promise(resolve => setTimeout(resolve, 40));

  for (const sc of ['loop-break', 'stream-continue', 'headroom-low']) {
    const r = await fetch(`${origin}/api/demo/inject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: sc, instant: true }),
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.scenario, sc);
  }

  const sse = await ssePromise;
  const evNames = new Set(sse.frames.map(f => f.event));
  for (const expected of ['loop_detected', 'loop_broken', 'stream_continued', 'headroom_low']) {
    assert.ok(evNames.has(expected), `missing v5.4 SSE named event ${expected}`);
  }

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.metrics.loopsDetected, 1);
  assert.equal(tel.metrics.loopsBroken, 1);
  assert.equal(tel.metrics.streamContinuations, 1);
  assert.equal(tel.metrics.continuationOverlapTrimmedChars, 42);
  assert.equal(tel.metrics.headroomLowEvents, 1);
  assert.equal(tel.circuits.routes[0].headroom.status, 'low');
  assert.equal(tel.circuits.routes[0].headroom.pct, 8);
  assert.equal(tel.omni.waterfall.length, 3);

  // Filter via /api/telemetry/traces using v5.4 semantic groups + inspect waterfall & routeHeadroom
  const tracesJson = await (await fetch(`${origin}/api/telemetry/traces?type=loop,continue,headroom`)).json();
  assert.equal(tracesJson.ok, true);
  assert.equal(tracesJson.matched, 4);
  assert.equal(tracesJson.countsByGroup.loop, 2);
  assert.equal(tracesJson.countsByGroup.continue, 1);
  assert.equal(tracesJson.countsByGroup.headroom, 1);
  assert.equal(tracesJson.waterfall.length, 3);
  assert.equal(tracesJson.routeHeadroom.length, 2);
  assert.equal(tracesJson.routeHeadroom[0].headroom.status, 'low');

  // Diagnostics export includes v5.9 waterfall + headroom
  const diag = await (await fetch(`${origin}/api/diagnostics/export`)).json();
  assert.equal(diag.schemaVersion, '6.1.0');
  assert.equal(diag.sanitized, true);
  assert.equal(diag.waterfall.length, 3);
  assert.equal(diag.circuits.routes[0].headroom.status, 'low');
});

test('v5.5 telemetry forwarding: schema healing & cascade escalation metrics, escalationPolicy controls, and schema-heal/cascade-escalate demos', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-v55-');
  const kernel = createFakeV51Kernel();
  kernel.setSelfHeal({
    enableSchemaHealing: true,
    maxSchemaRetries: 1,
    escalationPolicy: {
      enabled: true,
      fastRouteIds: ['fast-1'],
      frontierRouteIds: ['frontier-1'],
      maxEscalationRatio: 0.25,
      complexityInputTokens: 8000,
      complexityToolCount: 8,
    },
  });
  const baseSnap = kernel.snapshot;
  kernel.snapshot = () => {
    const s = baseSnap();
    s.kernel.version = '5.5.0';
    s.metrics.schemaValidationsFailed = 3;
    s.metrics.schemaHealsLocal = 4;
    s.metrics.schemaHealsRetry = 2;
    s.metrics.escalationsTriggered = 5;
    s.metrics.escalationsSucceeded = 5;
    s.metrics.escalationRate = 0.22;
    s.omni = {
      shield: { schemaValidationsFailed: 3, schemaHealsLocal: 4, schemaHealsRetry: 2, escalationsTriggered: 5, escalationsSucceeded: 5, escalationRate: 0.22 },
      waterfall: [{
        id: 'wf-v55-1',
        ts: '2026-12-18T07:50:00.000Z',
        routeId: 'frontier-1',
        model: 'gpt-6.3-astra',
        protocol: 'openai-chat',
        status: 200,
        totalMs: 360,
        ttftMs: 108,
        phases: { queueMs: 4, normalizeMs: 6, ttftMs: 108, streamMs: 180, healMs: 62, toolRepairMs: 0, continueMs: 0 },
        cacheHitPct: 88,
        flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: true, escalated: true },
      }],
    };
    return s;
  };
  kernel.status = kernel.snapshot;

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  for (const sc of ['schema-heal', 'cascade-escalate']) assert.ok(DEMO_SCENARIOS.includes(sc));
  for (const ev of ['schema_validation_failed', 'schema_healed', 'cascade_escalated', 'cascade_budget_warn']) assert.ok(V55_NAMED_EVENTS.has(ev));
  assert.ok(TRACE_FILTER_GROUPS.schema.has('schema_healed'));
  assert.ok(TRACE_FILTER_GROUPS.cascade.has('cascade_escalated'));

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, '5.5.0');
  assert.equal(tel.metrics.schemaValidationsFailed, 3);
  assert.equal(tel.metrics.schemaHealsLocal, 4);
  assert.equal(tel.metrics.schemaHealsRetry, 2);
  assert.equal(tel.metrics.escalationsTriggered, 5);
  assert.equal(tel.metrics.escalationsSucceeded, 5);
  assert.equal(tel.metrics.escalationRate, 0.22);
  assert.equal(tel.omni.waterfall[0].flags.schemaHealed, true);
  assert.equal(tel.omni.waterfall[0].flags.escalated, true);
  assert.deepEqual(tel.selfHeal.escalationPolicy.fastRouteIds, ['fast-1']);
  assert.deepEqual(tel.selfHeal.escalationPolicy.frontierRouteIds, ['frontier-1']);

  // POST /api/self-heal clamps maxSchemaRetries (0..2) and escalationPolicy fields
  const shRes = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      enableSchemaHealing: false,
      maxSchemaRetries: 9,
      escalationPolicy: { enabled: true, fastRouteIds: ['r-fast', 'r-fast'], frontierRouteIds: ['r-front'], maxEscalationRatio: 2.5, complexityInputTokens: 4000, complexityToolCount: 4 },
    }),
  });
  assert.equal(shRes.status, 200);
  const shJson = await shRes.json();
  assert.equal(shJson.selfHeal.enableSchemaHealing, false);
  assert.equal(shJson.selfHeal.maxSchemaRetries, 2);
  assert.equal(shJson.selfHeal.escalationPolicy.maxEscalationRatio, 1);
  assert.deepEqual(shJson.selfHeal.escalationPolicy.fastRouteIds, ['r-fast']);
  assert.equal(shJson.selfHeal.escalationPolicy.complexityInputTokens, 4000);

  // Direct sanitizer check
  const pol = sanitizeEscalationPolicy({ enabled: true, maxEscalationRatio: -1, complexityToolCount: 999 });
  assert.equal(pol.maxEscalationRatio, 0);
  assert.equal(pol.complexityToolCount, 128);

  // Standalone v5.5 demo scenarios stream named SSE frames + filter via /api/telemetry/traces?type=schema,cascade
  const standalone = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => standalone.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { standalone.closeAllConnections?.(); standalone.close(resolve); }));
  const standaloneOrigin = `http://127.0.0.1:${standalone.address().port}`;

  const ssePromise = readSseFrames(`${standaloneOrigin}/api/telemetry/stream`, { stopOnEvent: 'cascade_budget_warn', timeoutMs: 4000 });
  await new Promise(resolve => setTimeout(resolve, 40));

  for (const sc of ['schema-heal', 'cascade-escalate']) {
    const r = await fetch(`${standaloneOrigin}/api/demo/inject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: sc, instant: true }),
    });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).scenario, sc);
  }

  const sse = await ssePromise;
  const evNames = new Set(sse.frames.map(f => f.event));
  for (const name of ['schema_validation_failed', 'schema_healed', 'cascade_escalated', 'cascade_budget_warn']) {
    assert.ok(evNames.has(name), `missing v5.5 SSE named event ${name}`);
  }

  const demoTel = await (await fetch(`${standaloneOrigin}/api/telemetry`)).json();
  assert.equal(demoTel.metrics.schemaValidationsFailed, 1);
  assert.equal(demoTel.metrics.schemaHealsLocal, 1);
  assert.equal(demoTel.metrics.schemaHealsRetry, 1);
  assert.equal(demoTel.metrics.escalationsTriggered, 1);
  assert.equal(demoTel.metrics.escalationsSucceeded, 1);
  assert.equal(demoTel.metrics.escalationRate, 0.34);
  assert.equal(demoTel.omni.waterfall.length, 2);
  assert.equal(demoTel.omni.waterfall[0].flags.schemaHealed, true);
  assert.equal(demoTel.omni.waterfall[1].flags.escalated, true);

  const traces = await (await fetch(`${standaloneOrigin}/api/telemetry/traces?type=schema,cascade`)).json();
  assert.equal(traces.ok, true);
  assert.equal(traces.matched, 5);
  assert.equal(traces.countsByGroup.schema, 3);
  assert.equal(traces.countsByGroup.cascade, 2);

  const diag = await (await fetch(`${standaloneOrigin}/api/diagnostics/export`)).json();
  assert.equal(diag.schemaVersion, '6.1.0');
  assert.equal(diag.sanitized, true);
  assert.equal(diag.metrics.schemaHealsLocal, 1);
  assert.equal(diag.metrics.escalationsTriggered, 1);
});

test('v5.6 telemetry forwarding: memo/coalescing, multimodal MIME repair, Gradient2 SLO tuner, base64 scrubbing, and v5.6 demos', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-v56-');
  const syntheticBase64 = `data:image/png;base64,${'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo='.repeat(2)}`;
  const kernel = createFakeV51Kernel();
  kernel.setSelfHeal({
    enableMemoCache: true,
    enableCoalescing: true,
    memoTtlMs: 180000,
    memoMaxEntries: 64,
    memoMaxBytes: 4194304,
    enableMultimodalNormalize: true,
    adaptiveSloTuner: {
      enabled: true,
      minBufferMs: 250,
      maxBufferMs: 900,
      minHedgeMs: 800,
      maxHedgeMs: 5000,
      cleanStreakTarget: 10,
    },
  });
  const baseSnap = kernel.snapshot;
  kernel.snapshot = () => {
    const s = baseSnap();
    s.kernel.version = '5.6.0';
    s.metrics.memoHits = 7;
    s.metrics.memoMisses = 3;
    s.metrics.coalescedRequests = 4;
    s.metrics.memoEntries = 18;
    s.metrics.memoBytes = 65536;
    s.metrics.multimodalRepairs = 2;
    s.metrics.sloTuner = {
      enabled: true,
      effectiveBufferMs: 340,
      effectiveHedgeMs: 1420,
      effectiveHedgeRefillRate: 0.1,
      cleanStreak: 14,
      globalGradient: 0.93,
    };
    s.circuits = {
      summary: { total: 2, closed: 2, halfOpen: 0, open: 0 },
      routes: [
        { routeId: 'coldcoffee-primary', state: 'CLOSED', ttftEwmaMs: 108, latencyEwmaMs: 250, recentOutcomes: ['ok', 'healed'] },
        { routeId: 'coldcoffee-backup', state: 'CLOSED', ttftEwmaMs: 95, latencyEwmaMs: 220, recentOutcomes: ['ok'] },
      ],
    };
    // Verify fallback merge of minTtftMs & latencyGradient from snapshot().routes[]
    s.routes = [
      { routeId: 'coldcoffee-primary', minTtftMs: 92.4, latencyGradient: 0.93 },
      { routeId: 'coldcoffee-backup', minTtftMs: 86.2, latencyGradient: 0.98 },
    ];
    s.omni = {
      shield: { memoHits: 7, coalescedRequests: 4, multimodalRepairs: 2, effectiveBufferMs: 340, globalGradient: 0.93 },
      waterfall: [{
        id: 'wf-v56-1',
        ts: '2026-12-18T08:05:00.000Z',
        routeId: 'coldcoffee-primary',
        model: 'gpt-6.3-astra',
        protocol: 'anthropic-messages',
        status: 200,
        totalMs: 4,
        ttftMs: 0,
        phases: { queueMs: 1, normalizeMs: 1, ttftMs: 0, streamMs: 2, healMs: 0, toolRepairMs: 0, continueMs: 0 },
        cacheHitPct: 100,
        flags: { healed: false, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: true, coalesced: true, mediaRepaired: true },
      }],
    };
    s.events = [
      { seq: 1, type: 'multimodal_repaired', routeId: 'coldcoffee-primary', mediaType: 'image/jpeg', detectedType: 'image/png', count: 1, approxBytes: 184320, note: `never leak ${syntheticBase64}` },
    ];
    return s;
  };
  kernel.status = kernel.snapshot;

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  for (const sc of ['memo-coalesce', 'media-repair', 'slo-tuner']) assert.ok(DEMO_SCENARIOS.includes(sc));
  for (const ev of ['cache_memo_hit', 'request_coalesced', 'multimodal_repaired', 'slo_tuner_adjusted']) assert.ok(V56_NAMED_EVENTS.has(ev));
  assert.ok(TRACE_FILTER_GROUPS.memo.has('cache_memo_hit'));
  assert.ok(TRACE_FILTER_GROUPS.memo.has('request_coalesced'));
  assert.ok(TRACE_FILTER_GROUPS.media.has('multimodal_repaired'));
  assert.ok(TRACE_FILTER_GROUPS.slo.has('slo_tuner_adjusted'));

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, '5.6.0');
  assert.equal(tel.metrics.memoHits, 7);
  assert.equal(tel.metrics.memoMisses, 3);
  assert.equal(tel.metrics.coalescedRequests, 4);
  assert.equal(tel.metrics.memoEntries, 18);
  assert.equal(tel.metrics.memoBytes, 65536);
  assert.equal(tel.metrics.multimodalRepairs, 2);
  assert.equal(tel.metrics.sloTuner.enabled, true);
  assert.equal(tel.metrics.sloTuner.effectiveBufferMs, 340);
  assert.equal(tel.metrics.sloTuner.effectiveHedgeMs, 1420);
  assert.equal(tel.metrics.sloTuner.cleanStreak, 14);
  assert.equal(tel.metrics.sloTuner.globalGradient, 0.93);
  assert.equal(tel.circuits.routes[0].minTtftMs, 92.4);
  assert.equal(tel.circuits.routes[0].latencyGradient, 0.93);
  assert.equal(tel.circuits.routes[1].minTtftMs, 86.2);
  assert.equal(tel.circuits.routes[1].latencyGradient, 0.98);
  assert.equal(tel.omni.shield.memoHits, 7);
  assert.equal(tel.omni.shield.coalescedRequests, 4);
  assert.equal(tel.omni.shield.multimodalRepairs, 2);
  assert.equal(tel.omni.shield.effectiveBufferMs, 340);
  assert.equal(tel.omni.shield.globalGradient, 0.93);
  assert.equal(tel.omni.waterfall[0].flags.memoHit, true);
  assert.equal(tel.omni.waterfall[0].flags.coalesced, true);
  assert.equal(tel.omni.waterfall[0].flags.mediaRepaired, true);
  assert.equal(tel.selfHeal.enableMemoCache, true);
  assert.equal(tel.selfHeal.memoTtlMs, 180000);
  assert.equal(tel.selfHeal.adaptiveSloTuner.enabled, true);

  // Defense-in-depth: diagnostics export strips raw base64 data URIs
  const diagLive = await (await fetch(`${origin}/api/diagnostics/export`)).json();
  assert.equal(diagLive.schemaVersion, '6.1.0');
  assert.equal(JSON.stringify(diagLive).includes('QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo='), false);
  assert.match(diagLive.recentEvents[0].note, /\[redacted-base64\]/);

  // POST /api/self-heal clamps v5.6 memo & adaptiveSloTuner bounds
  const shRes = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      enableMemoCache: false,
      enableCoalescing: false,
      memoTtlMs: 99999999,
      memoMaxEntries: 2,
      memoMaxBytes: 100,
      enableMultimodalNormalize: false,
      adaptiveSloTuner: { enabled: true, minBufferMs: 600, maxBufferMs: 200, minHedgeMs: 50, maxHedgeMs: 999999, cleanStreakTarget: 999 },
    }),
  });
  assert.equal(shRes.status, 200);
  const shJson = await shRes.json();
  assert.equal(shJson.selfHeal.enableMemoCache, false);
  assert.equal(shJson.selfHeal.enableCoalescing, false);
  assert.equal(shJson.selfHeal.memoTtlMs, 3600000);
  assert.equal(shJson.selfHeal.memoMaxEntries, 8);
  assert.equal(shJson.selfHeal.memoMaxBytes, 65536);
  assert.equal(shJson.selfHeal.enableMultimodalNormalize, false);
  assert.equal(shJson.selfHeal.adaptiveSloTuner.enabled, true);
  assert.equal(shJson.selfHeal.adaptiveSloTuner.minBufferMs, 600);
  assert.equal(shJson.selfHeal.adaptiveSloTuner.maxBufferMs, 600);
  assert.equal(shJson.selfHeal.adaptiveSloTuner.minHedgeMs, 100);
  assert.equal(shJson.selfHeal.adaptiveSloTuner.maxHedgeMs, 30000);
  assert.equal(shJson.selfHeal.adaptiveSloTuner.cleanStreakTarget, 100);

  // Direct sanitizer helper checks
  const cleanTuner = sanitizeAdaptiveSloTuner({ enabled: true, minBufferMs: 10, cleanStreakTarget: 0 });
  assert.equal(cleanTuner.minBufferMs, 50);
  assert.equal(cleanTuner.cleanStreakTarget, 1);
  const cleanSloMetrics = sanitizeSloTunerMetrics({ enabled: true, globalGradient: 0.1, effectiveHedgeRefillRate: 9 });
  assert.equal(cleanSloMetrics.globalGradient, 0.5);
  assert.equal(cleanSloMetrics.effectiveHedgeRefillRate, 1);

  // Standalone v5.6 demo scenarios stream named SSE frames + filter via /api/telemetry/traces?type=memo,media,slo
  const standalone = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => standalone.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { standalone.closeAllConnections?.(); standalone.close(resolve); }));
  const standaloneOrigin = `http://127.0.0.1:${standalone.address().port}`;

  const ssePromise = readSseFrames(`${standaloneOrigin}/api/telemetry/stream`, { stopOnEvent: 'slo_tuner_adjusted', timeoutMs: 4000 });
  await new Promise(resolve => setTimeout(resolve, 40));

  for (const sc of ['memo-coalesce', 'media-repair', 'slo-tuner']) {
    const r = await fetch(`${standaloneOrigin}/api/demo/inject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: sc, instant: true }),
    });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).scenario, sc);
  }

  const sse = await ssePromise;
  const evNames = new Set(sse.frames.map(f => f.event));
  for (const name of ['request_coalesced', 'cache_memo_hit', 'multimodal_repaired', 'slo_tuner_adjusted']) {
    assert.ok(evNames.has(name), `missing v5.6 SSE named event ${name}`);
  }

  const demoTel = await (await fetch(`${standaloneOrigin}/api/telemetry`)).json();
  assert.equal(demoTel.metrics.memoHits, 1);
  assert.equal(demoTel.metrics.memoMisses, 1);
  assert.equal(demoTel.metrics.coalescedRequests, 1);
  assert.equal(demoTel.metrics.memoEntries, 12);
  assert.equal(demoTel.metrics.memoBytes, 48200);
  assert.equal(demoTel.metrics.multimodalRepairs, 1);
  assert.equal(demoTel.metrics.sloTuner.enabled, true);
  assert.equal(demoTel.metrics.sloTuner.effectiveBufferMs, 320);
  assert.equal(demoTel.metrics.sloTuner.globalGradient, 0.94);
  assert.equal(demoTel.circuits.routes[0].minTtftMs, 92);
  assert.equal(demoTel.circuits.routes[0].latencyGradient, 0.94);
  assert.equal(demoTel.omni.waterfall.length, 2);
  assert.equal(demoTel.omni.waterfall[0].flags.memoHit, true);
  assert.equal(demoTel.omni.waterfall[0].flags.coalesced, true);
  assert.equal(demoTel.omni.waterfall[1].flags.mediaRepaired, true);

  const traces = await (await fetch(`${standaloneOrigin}/api/telemetry/traces?type=memo,media,slo`)).json();
  assert.equal(traces.ok, true);
  assert.equal(traces.matched, 4);
  assert.equal(traces.countsByGroup.memo, 2);
  assert.equal(traces.countsByGroup.media, 1);
  assert.equal(traces.countsByGroup.slo, 1);

  const diag = await (await fetch(`${standaloneOrigin}/api/diagnostics/export`)).json();
  assert.equal(diag.schemaVersion, '6.1.0');
  assert.equal(diag.sanitized, true);
  assert.equal(diag.metrics.memoHits, 1);
  assert.equal(diag.metrics.multimodalRepairs, 1);
  assert.equal(diag.metrics.sloTuner.globalGradient, 0.94);
  assert.match(diag.summaryMarkdown, /memo=1H\/1M/);
});

test('v5.7 telemetry forwarding: OTLP/JSON GenAI export, MCP tool-schema minifier, thinking-runaway guard, SSRF endpoint clamping, and v5.7 demos', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-v57-');
  const secretSk = ['sk', 'proj', 'otlpSecretLeak9876543210'].join('-');
  const traceId = '0123456789abcdef0123456789abcdef';
  const kernel = createFakeV51Kernel();
  kernel.setSelfHeal({
    toolSchemaMinifier: { enabled: true, maxDescChars: 200 },
    reasoningGuard: { enabled: true, maxThinkingTokens: 6144, maxThinkingMs: 30000, enableThinkingLoopBreak: true },
    otlpExporter: { enabled: true, endpoint: 'http://127.0.0.1:4318/v1/traces', batchSize: 16, flushIntervalMs: 2500, maxQueueSpans: 256, timeoutMs: 2000, allowRemoteEndpoint: false },
  });
  kernel.exportOtlpTraces = ({ limit = 64 } = {}) => ({
    resourceSpans: [{
      resource: { attributes: [{ key: 'service.name', value: { stringValue: 'coldcoffee-kernel' } }, { key: 'service.version', value: { stringValue: '5.7.0' } }] },
      scopeSpans: [{
        scope: { name: 'coldcoffee-kernel', version: '5.7.0' },
        spans: [{
          traceId,
          spanId: '0123456789abcdef',
          name: 'chat claude-fable-5.2',
          kind: 3,
          startTimeUnixNano: '1766000000000000000',
          endTimeUnixNano: '1766000000420000000',
          attributes: [
            { key: 'gen_ai.operation.name', value: { stringValue: 'chat' } },
            { key: 'gen_ai.provider.name', value: { stringValue: 'anthropic' } },
            { key: 'gen_ai.request.model', value: { stringValue: 'claude-fable-5.2' } },
            { key: 'coldcoffee.note', value: { stringValue: `scrub ${secretSk} at ${home}/trace.json` } },
            { key: 'coldcoffee.limit_seen', value: { intValue: String(limit) } },
          ],
          status: { code: 1 },
        }],
      }],
    }],
  });
  const baseSnap = kernel.snapshot;
  kernel.snapshot = () => {
    const s = baseSnap();
    s.kernel.version = '5.7.0';
    s.metrics.otlpSpansQueued = 2;
    s.metrics.otlpSpansExported = 12;
    s.metrics.otlpExportFailures = 0;
    s.metrics.toolSchemasMinified = 5;
    s.metrics.toolSchemaBytesSaved = 44200;
    s.metrics.toolSchemaTokensSavedEst = 11050;
    s.metrics.thinkingRunawaysStopped = 2;
    s.metrics.totalThinkingTokens = 16400;
    s.metrics.activeThinkingSessions = 1;
    s.omni = {
      shield: { otlpSpansExported: 12, toolSchemasMinified: 5, toolSchemaTokensSavedEst: 11050, thinkingRunawaysStopped: 2, totalThinkingTokens: 16400, activeThinkingSessions: 1 },
      waterfall: [{
        id: 'wf-v57-1',
        traceId,
        ts: '2026-12-18T08:30:00.000Z',
        routeId: 'coldcoffee-primary',
        model: 'claude-fable-5.2',
        protocol: 'anthropic-messages',
        status: 200,
        totalMs: 420,
        ttftMs: 112,
        thinkingMs: 1640,
        thinkingTokensEst: 8200,
        phases: { queueMs: 4, normalizeMs: 8, ttftMs: 112, streamMs: 210, healMs: 86, toolRepairMs: 0, continueMs: 0 },
        cacheHitPct: 91.5,
        flags: { healed: true, loopBroken: false, toolRepaired: false, continued: false, cacheHit: true, hedged: false, schemaHealed: false, escalated: false, memoHit: false, coalesced: false, mediaRepaired: false, thinkingRunaway: true, toolsMinified: true },
      }],
    };
    return s;
  };
  kernel.status = kernel.snapshot;

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  for (const sc of ['thinking-guard', 'tool-minify', 'otlp-export']) assert.ok(DEMO_SCENARIOS.includes(sc));
  for (const ev of ['tool_schema_minified', 'thinking_runaway_stopped', 'otlp_batch_exported']) assert.ok(V57_NAMED_EVENTS.has(ev));
  assert.ok(TRACE_FILTER_GROUPS.otlp.has('otlp_batch_exported'));
  assert.ok(TRACE_FILTER_GROUPS.thinking.has('thinking_runaway_stopped'));
  assert.ok(TRACE_FILTER_GROUPS.minify.has('tool_schema_minified'));

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, '5.7.0');
  assert.equal(tel.metrics.otlpSpansQueued, 2);
  assert.equal(tel.metrics.otlpSpansExported, 12);
  assert.equal(tel.metrics.otlpExportFailures, 0);
  assert.equal(tel.metrics.toolSchemasMinified, 5);
  assert.equal(tel.metrics.toolSchemaBytesSaved, 44200);
  assert.equal(tel.metrics.toolSchemaTokensSavedEst, 11050);
  assert.equal(tel.metrics.thinkingRunawaysStopped, 2);
  assert.equal(tel.metrics.totalThinkingTokens, 16400);
  assert.equal(tel.metrics.activeThinkingSessions, 1);
  assert.equal(tel.omni.shield.otlpSpansExported, 12);
  assert.equal(tel.omni.shield.toolSchemaTokensSavedEst, 11050);
  assert.equal(tel.omni.shield.thinkingRunawaysStopped, 2);
  assert.equal(tel.omni.waterfall[0].traceId, traceId);
  assert.equal(tel.omni.waterfall[0].thinkingMs, 1640);
  assert.equal(tel.omni.waterfall[0].thinkingTokensEst, 8200);
  assert.equal(tel.omni.waterfall[0].flags.thinkingRunaway, true);
  assert.equal(tel.omni.waterfall[0].flags.toolsMinified, true);
  assert.equal(tel.selfHeal.toolSchemaMinifier.enabled, true);
  assert.equal(tel.selfHeal.toolSchemaMinifier.maxDescChars, 200);
  assert.equal(tel.selfHeal.reasoningGuard.maxThinkingTokens, 6144);
  assert.equal(tel.selfHeal.otlpExporter.enabled, true);

  // GET /api/telemetry/otlp returns scrubbed W3C OTLP/JSON and enforces Origin/Host security guards
  const otlpRes = await fetch(`${origin}/api/telemetry/otlp?limit=32&download=1`);
  assert.equal(otlpRes.status, 200);
  assert.equal(otlpRes.headers.get('x-coldcoffee-sanitized'), 'true');
  assert.match(otlpRes.headers.get('content-disposition') || '', /attachment; filename="coldcoffee-otlp-traces-.*\.json"/);
  const otlpJson = await otlpRes.json();
  assert.ok(Array.isArray(otlpJson.resourceSpans) && otlpJson.resourceSpans.length === 1);
  assert.equal(otlpJson.resourceSpans[0].scopeSpans[0].spans[0].traceId, traceId);
  assert.equal(otlpJson.resourceSpans[0].scopeSpans[0].spans[0].attributes[0].value.stringValue, 'chat');
  const otlpRaw = JSON.stringify(otlpJson);
  assert.equal(otlpRaw.includes('[truncated]'), false, 'OTLP attributes must survive scrubbing without depth truncation');
  assert.equal(otlpRaw.includes(secretSk), false, 'OTLP export must scrub API keys');
  assert.equal(otlpRaw.includes(home), false, 'OTLP export must scrub local paths');

  const nullOriginOtlp = await fetch(`${origin}/api/telemetry/otlp`, { headers: { Origin: 'null' } });
  assert.equal(nullOriginOtlp.status, 403);
  assert.equal(nullOriginOtlp.headers.get('access-control-allow-origin'), null);
  const badHostOtlp = await new Promise((resolve, reject) => {
    const req = http.get(`${origin}/api/telemetry/otlp`, { headers: { Host: 'attacker.evil:4318' } }, (r) => {
      r.resume();
      resolve(r.statusCode);
    });
    req.on('error', reject);
  });
  assert.equal(badHostOtlp, 403);

  // POST /api/self-heal clamps v5.7 configs and blocks non-loopback OTLP endpoint when allowRemoteEndpoint=false
  const shRes = await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      toolSchemaMinifier: { enabled: true, maxDescChars: 99999 },
      reasoningGuard: { enabled: false, maxThinkingTokens: 10, maxThinkingMs: 9999999, enableThinkingLoopBreak: false },
      otlpExporter: { enabled: true, endpoint: 'https://evil.example/v1/traces', batchSize: 999, flushIntervalMs: 10, maxQueueSpans: 99999, timeoutMs: 50, allowRemoteEndpoint: false },
    }),
  });
  assert.equal(shRes.status, 200);
  const shJson = await shRes.json();
  assert.equal(shJson.selfHeal.toolSchemaMinifier.maxDescChars, 1024);
  assert.equal(shJson.selfHeal.reasoningGuard.enabled, false);
  assert.equal(shJson.selfHeal.reasoningGuard.maxThinkingTokens, 256);
  assert.equal(shJson.selfHeal.reasoningGuard.maxThinkingMs, 600000);
  assert.equal(shJson.selfHeal.otlpExporter.endpoint, 'http://127.0.0.1:4318/v1/traces', 'non-loopback endpoint must be rejected when allowRemoteEndpoint=false');
  assert.equal(shJson.selfHeal.otlpExporter.batchSize, 256);
  assert.equal(shJson.selfHeal.otlpExporter.flushIntervalMs, 250);
  assert.equal(shJson.selfHeal.otlpExporter.maxQueueSpans, 4096);
  assert.equal(shJson.selfHeal.otlpExporter.timeoutMs, 500);

  // Direct sanitizer checks (including credential stripping on explicit remote opt-in)
  assert.equal(sanitizeToolSchemaMinifier({ maxDescChars: 5 }).maxDescChars, 40);
  assert.equal(sanitizeReasoningGuard({ maxThinkingTokens: 9999999 }).maxThinkingTokens, 200000);
  const remoteOtlp = sanitizeOtlpExporter({ enabled: true, allowRemoteEndpoint: true, endpoint: 'https://user:pass@otel.example.com/v1/traces' });
  assert.equal(remoteOtlp.endpoint, 'https://otel.example.com/v1/traces');
  const fallbackOtlp = buildOtlpPayloadFromWaterfall([{ id: 's1', model: 'gpt-6.3-astra', protocol: 'openai-chat', totalMs: 120, ttftMs: 40, thinkingMs: 80, thinkingTokensEst: 320, flags: { toolsMinified: true, thinkingRunaway: true } }]);
  assert.equal(fallbackOtlp.resourceSpans[0].scopeSpans[0].spans.length, 1);

  // Standalone v5.7 demo scenarios stream named SSE frames + filter via /api/telemetry/traces?type=otlp,thinking,minify + export OTLP from demo waterfall
  const standalone = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => standalone.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { standalone.closeAllConnections?.(); standalone.close(resolve); }));
  const standaloneOrigin = `http://127.0.0.1:${standalone.address().port}`;

  const ssePromise = readSseFrames(`${standaloneOrigin}/api/telemetry/stream`, { stopOnEvent: 'otlp_batch_exported', timeoutMs: 4000 });
  await new Promise(resolve => setTimeout(resolve, 40));

  for (const sc of ['thinking-guard', 'tool-minify', 'otlp-export']) {
    const r = await fetch(`${standaloneOrigin}/api/demo/inject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: sc, instant: true }),
    });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).scenario, sc);
  }

  const sse = await ssePromise;
  const evNames = new Set(sse.frames.map(f => f.event));
  for (const name of ['thinking_runaway_stopped', 'tool_schema_minified', 'otlp_batch_exported']) {
    assert.ok(evNames.has(name), `missing v5.7 SSE named event ${name}`);
  }

  const demoTel = await (await fetch(`${standaloneOrigin}/api/telemetry`)).json();
  assert.equal(demoTel.metrics.thinkingRunawaysStopped, 1);
  assert.equal(demoTel.metrics.totalThinkingTokens, 8420);
  assert.equal(demoTel.metrics.toolSchemasMinified, 1);
  assert.equal(demoTel.metrics.toolSchemaBytesSaved, 18420);
  assert.equal(demoTel.metrics.toolSchemaTokensSavedEst, 4605);
  assert.equal(demoTel.metrics.otlpSpansExported, 4);
  assert.equal(demoTel.omni.waterfall.length, 3);
  assert.equal(demoTel.omni.waterfall[0].flags.thinkingRunaway, true);
  assert.equal(demoTel.omni.waterfall[0].thinkingTokensEst, 8420);
  assert.equal(demoTel.omni.waterfall[1].flags.toolsMinified, true);
  assert.equal(demoTel.omni.waterfall[2].traceId, 'c3d4e5f60718293a4b5c6d7e8f90a1b2');

  const traces = await (await fetch(`${standaloneOrigin}/api/telemetry/traces?type=otlp,thinking,minify`)).json();
  assert.equal(traces.ok, true);
  assert.equal(traces.matched, 3);
  assert.equal(traces.countsByGroup.thinking, 1);
  assert.equal(traces.countsByGroup.minify, 1);
  assert.equal(traces.countsByGroup.otlp, 1);

  const demoOtlp = await (await fetch(`${standaloneOrigin}/api/telemetry/otlp?limit=10`)).json();
  assert.equal(demoOtlp.resourceSpans[0].scopeSpans[0].spans.length, 3);
  assert.equal(demoOtlp.resourceSpans[0].scopeSpans[0].spans[0].traceId, 'a1b2c3d4e5f60718293a4b5c6d7e8f90');

  const diag = await (await fetch(`${standaloneOrigin}/api/diagnostics/export`)).json();
  assert.equal(diag.schemaVersion, '6.1.0');
  assert.equal(diag.sanitized, true);
  assert.match(diag.summaryMarkdown, /thinkingRunaways=1/);
  assert.match(diag.summaryMarkdown, /otlp=4exp/);
});

test('v5.8 telemetry forwarding: session budget governor, GET/POST /api/budget, egress DLP guard, scrubbed transformDiff, and v5.8 demos', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-v58-');
  const secretSk = ['sk', 'proj', 'diffSecretShouldNeverLeak98765'].join('-');
  const kernel = createFakeV51Kernel();
  let budgetState = {
    enabled: true,
    estimatedUsd: 1.24,
    maxUsd: 2.0,
    totalTokens: 155000,
    maxTokens: 250000,
    ratio: 0.62,
    status: 'ok',
    warnings: 0,
    downgrades: 0,
    blocks: 0,
    estimated: true,
  };
  let budgetConfig = {
    enabled: true,
    maxUsdPerSession: 2.0,
    maxTokensPerSession: 250000,
    warnAtRatio: 0.8,
    onExceed: 'downgrade',
    downgradeModel: 'gpt-6.2-sol',
    downgradeEffort: 'low',
    windowMs: 3600000,
  };
  kernel.setSelfHeal({
    budgetGuard: budgetConfig,
    egressGuard: { enabled: true, mode: 'redact', entropyThreshold: 4.3, reversibleUnmask: false },
  });
  kernel.getBudget = () => ({ budget: { ...budgetState }, config: { ...budgetConfig } });
  kernel.setBudget = (patch = {}) => {
    budgetConfig = { ...budgetConfig, ...patch };
    delete budgetConfig.reset;
    if (patch.reset === true) {
      budgetState = { ...budgetState, estimatedUsd: 0, totalTokens: 0, ratio: 0, status: 'ok', warnings: 0, downgrades: 0, blocks: 0 };
    }
    budgetState.enabled = budgetConfig.enabled;
    budgetState.maxUsd = budgetConfig.maxUsdPerSession;
    budgetState.maxTokens = budgetConfig.maxTokensPerSession;
    return { budget: { ...budgetState }, config: { ...budgetConfig } };
  };
  const baseSnap = kernel.snapshot;
  kernel.snapshot = () => {
    const s = baseSnap();
    s.kernel.version = '5.8.0';
    s.metrics.budget = { ...budgetState };
    s.metrics.egressSecretsDetected = 3;
    s.metrics.egressSecretsRedacted = 2;
    s.metrics.egressRequestsBlocked = 1;
    s.omni = {
      shield: { budgetUsd: budgetState.estimatedUsd, budgetMaxUsd: budgetState.maxUsd, budgetRatio: budgetState.ratio, budgetStatus: budgetState.status, egressSecretsDetected: 3, egressSecretsRedacted: 2, egressRequestsBlocked: 1 },
      waterfall: [{
        id: 'wf-v58-1',
        traceId: 'd4e5f60718293a4b5c6d7e8f90a1b2c3',
        ts: '2026-12-18T08:50:00.000Z',
        routeId: 'coldcoffee-primary',
        model: 'gpt-6.3-astra',
        protocol: 'openai-chat',
        status: 200,
        totalMs: 280,
        ttftMs: 96,
        phases: { queueMs: 4, normalizeMs: 10, ttftMs: 96, streamMs: 170, healMs: 0, toolRepairMs: 0, continueMs: 0 },
        cacheHitPct: 89,
        flags: { healed: true, dlpRedacted: true, budgetAction: 'warning', cacheHit: true },
        transformDiff: {
          before: { temperature: 0.7, note: `never leak ${secretSk}` },
          after: { thinking: 'adaptive', dlpMode: 'redact' },
          changes: Array.from({ length: 20 }, (_, i) => ({ path: `field_${i}`, kind: i % 2 === 0 ? 'changed' : 'removed', before: `val_${i} ${secretSk}`, after: 'safe' })),
        },
      }],
    };
    return s;
  };
  kernel.status = kernel.snapshot;

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  for (const sc of ['egress-dlp', 'budget-guard']) assert.ok(DEMO_SCENARIOS.includes(sc));
  for (const ev of ['budget_warning', 'budget_downgraded', 'budget_exceeded', 'egress_secret_detected']) assert.ok(V58_NAMED_EVENTS.has(ev));
  assert.ok(TRACE_FILTER_GROUPS.dlp.has('egress_secret_detected'));
  assert.ok(TRACE_FILTER_GROUPS.budget.has('budget_downgraded'));

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, '5.8.0');
  assert.equal(tel.metrics.budget.estimatedUsd, 1.24);
  assert.equal(tel.metrics.budget.maxUsd, 2.0);
  assert.equal(tel.metrics.budget.ratio, 0.62);
  assert.equal(tel.metrics.budget.status, 'ok');
  assert.equal(tel.metrics.budget.estimated, true);
  assert.equal(tel.metrics.egressSecretsDetected, 3);
  assert.equal(tel.metrics.egressSecretsRedacted, 2);
  assert.equal(tel.metrics.egressRequestsBlocked, 1);
  assert.equal(tel.omni.shield.budgetUsd, 1.24);
  assert.equal(tel.omni.shield.egressSecretsRedacted, 2);
  assert.equal(tel.omni.waterfall[0].flags.dlpRedacted, true);
  assert.equal(tel.omni.waterfall[0].flags.budgetAction, 'warning');
  assert.equal(tel.omni.waterfall[0].transformDiff.changes.length, 16, 'transformDiff changes must cap at 16');
  assert.equal(JSON.stringify(tel.omni.waterfall[0].transformDiff).includes(secretSk), false, 'transformDiff must scrub secret values');

  // GET /api/budget & POST /api/budget (live cap patch + reset + validation + Origin/Host security guards)
  const bGet = await (await fetch(`${origin}/api/budget`)).json();
  assert.equal(bGet.ok, true);
  assert.equal(bGet.budget.estimatedUsd, 1.24);
  assert.equal(bGet.config.onExceed, 'downgrade');

  const bBad = await fetch(`${origin}/api/budget`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ onExceed: 'explode' }),
  });
  assert.equal(bBad.status, 400);

  const bSet = await fetch(`${origin}/api/budget`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true, maxUsdPerSession: 5.5, onExceed: 'block', reset: true }),
  });
  assert.equal(bSet.status, 200);
  const bSetJson = await bSet.json();
  assert.equal(bSetJson.ok, true);
  assert.equal(bSetJson.reset, true);
  assert.equal(bSetJson.budget.estimatedUsd, 0);
  assert.equal(bSetJson.budget.maxUsd, 5.5);
  assert.equal(bSetJson.config.onExceed, 'block');

  const nullOriginBudget = await fetch(`${origin}/api/budget`, { headers: { Origin: 'null' } });
  assert.equal(nullOriginBudget.status, 403);
  assert.equal(nullOriginBudget.headers.get('access-control-allow-origin'), null);
  const badHostBudget = await new Promise((resolve, reject) => {
    const req = http.get(`${origin}/api/budget`, { headers: { Host: 'attacker.evil:4318' } }, (r) => {
      r.resume();
      resolve(r.statusCode);
    });
    req.on('error', reject);
  });
  assert.equal(badHostBudget, 403);

  // Direct sanitizer checks
  assert.equal(sanitizeBudgetGuard({ maxUsdPerSession: 999999, warnAtRatio: 0.01 }).maxUsdPerSession, 10000);
  assert.equal(sanitizeBudgetGuard({ warnAtRatio: 0.01 }).warnAtRatio, 0.1);
  assert.equal(sanitizeEgressGuard({ mode: 'redact', entropyThreshold: 99 }).entropyThreshold, 6);
  assert.equal(sanitizeBudgetMetrics({ estimatedUsd: 1, maxUsd: 2 }).ratio, 0.5);
  assert.equal(sanitizeTransformDiff({ before: {}, after: {}, changes: [{ path: 'a', kind: 'removed', before: 1 }] }).changes[0].kind, 'removed');

  // Standalone v5.8 demos stream named SSE frames, populate transformDiff + budget, filter via /api/telemetry/traces?type=dlp,budget, and reset budget
  const standalone = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => standalone.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { standalone.closeAllConnections?.(); standalone.close(resolve); }));
  const standaloneOrigin = `http://127.0.0.1:${standalone.address().port}`;

  const ssePromise = readSseFrames(`${standaloneOrigin}/api/telemetry/stream`, { stopOnEvent: 'budget_downgraded', timeoutMs: 4000 });
  await new Promise(resolve => setTimeout(resolve, 40));

  for (const sc of ['egress-dlp', 'budget-guard']) {
    const r = await fetch(`${standaloneOrigin}/api/demo/inject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: sc, instant: true }),
    });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).scenario, sc);
  }

  const sse = await ssePromise;
  const evNames = new Set(sse.frames.map(f => f.event));
  for (const name of ['egress_secret_detected', 'budget_warning', 'budget_downgraded']) {
    assert.ok(evNames.has(name), `missing v5.8 SSE named event ${name}`);
  }

  const demoTel = await (await fetch(`${standaloneOrigin}/api/telemetry`)).json();
  assert.equal(demoTel.metrics.egressSecretsDetected, 2);
  assert.equal(demoTel.metrics.egressSecretsRedacted, 2);
  assert.equal(demoTel.metrics.budget.status, 'downgraded');
  assert.equal(demoTel.metrics.budget.estimatedUsd, 2.08);
  assert.equal(demoTel.omni.waterfall.length, 2);
  assert.equal(demoTel.omni.waterfall[0].flags.dlpRedacted, true);
  assert.ok(demoTel.omni.waterfall[0].transformDiff.changes.length >= 3);
  assert.equal(demoTel.omni.waterfall[1].flags.budgetAction, 'downgraded');
  assert.ok(demoTel.omni.waterfall[1].transformDiff.changes.some(c => c.path === 'model' && c.after === 'gpt-6.2-sol'));

  const traces = await (await fetch(`${standaloneOrigin}/api/telemetry/traces?type=dlp,budget`)).json();
  assert.equal(traces.ok, true);
  assert.equal(traces.matched, 3);
  assert.equal(traces.countsByGroup.dlp, 1);
  assert.equal(traces.countsByGroup.budget, 2);

  // POST /api/budget { reset: true } resets standalone demo budget cleanly
  const resetDemoBudget = await (await fetch(`${standaloneOrigin}/api/budget`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reset: true }),
  })).json();
  assert.equal(resetDemoBudget.ok, true);
  assert.equal(resetDemoBudget.budget.estimatedUsd, 0);
  assert.equal(resetDemoBudget.budget.status, 'ok');

  const diag = await (await fetch(`${standaloneOrigin}/api/diagnostics/export`)).json();
  assert.equal(diag.schemaVersion, '6.1.0');
  assert.equal(diag.sanitized, true);
  assert.match(diag.summaryMarkdown, /dlp=2det\/2red/);
});

test('v5.9 telemetry forwarding: Chaos-Sim Engine, GET/POST /api/chaos, loopback security, resilience grading, and chaos-battery demos', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-v59-');
  const kernel = createFakeV51Kernel();
  let chaosConfig = { enabled: false, vectors: [], maxFaultCount: 20, ttlMs: 60000, seed: 0xC0FFEE59 };
  let chaosState = {
    enabled: false,
    armedVectors: [],
    remainingFaults: 0,
    ttlRemainingMs: 0,
    faultsInjected: 6,
    faultsHealed: 6,
    faultsFailed: 0,
    recoveryRatePct: 100,
    meanRecoveryMs: 41.2,
    grade: 'A+',
    recentDrills: Array.from({ length: 20 }, (_, i) => ({
      id: `drill-${i + 1}`,
      ts: '2026-12-18T09:08:00.000Z',
      vector: CHAOS_VECTORS[i % CHAOS_VECTORS.length],
      recovered: true,
      recoveryMs: 35 + i,
      strategy: 'self_heal',
      detail: `drilled ${i + 1}`,
    })),
  };
  kernel.getChaos = () => ({ chaos: { ...chaosState }, config: { ...chaosConfig } });
  kernel.runChaos = async (payload = {}) => {
    if (payload.action === 'arm') {
      chaosConfig = { ...chaosConfig, enabled: true, vectors: payload.vectors || ['refusal_burst'], maxFaultCount: payload.maxFaultCount || 20, ttlMs: payload.ttlMs || 60000 };
      chaosState = { ...chaosState, enabled: true, armedVectors: chaosConfig.vectors, remainingFaults: chaosConfig.maxFaultCount, ttlRemainingMs: chaosConfig.ttlMs };
    } else if (payload.action === 'disarm') {
      chaosConfig = { ...chaosConfig, enabled: false };
      chaosState = { ...chaosState, enabled: false, armedVectors: [], remainingFaults: 0, ttlRemainingMs: 0 };
    } else if (payload.action === 'reset') {
      chaosState = { enabled: false, armedVectors: [], remainingFaults: 0, ttlRemainingMs: 0, faultsInjected: 0, faultsHealed: 0, faultsFailed: 0, recoveryRatePct: null, meanRecoveryMs: null, grade: 'STANDBY', recentDrills: [] };
    } else if (payload.action === 'run_battery') {
      chaosState = { ...chaosState, enabled: false, faultsInjected: 6, faultsHealed: 6, faultsFailed: 0, recoveryRatePct: 100, meanRecoveryMs: 39.4, grade: 'A+' };
    }
    return { chaos: { ...chaosState }, config: { ...chaosConfig } };
  };
  const baseSnap = kernel.snapshot;
  kernel.snapshot = () => {
    const s = baseSnap();
    s.kernel.version = '5.9.0';
    s.metrics.chaos = { ...chaosState };
    s.omni = {
      shield: { chaosGrade: chaosState.grade, chaosRecoveryPct: chaosState.recoveryRatePct, chaosFaultsInjected: chaosState.faultsInjected, chaosFaultsHealed: chaosState.faultsHealed },
      waterfall: [{
        id: 'wf-v59-1',
        traceId: 'f60718293a4b5c6d7e8f90a1b2c3d4e5',
        ts: '2026-12-18T09:08:00.000Z',
        routeId: 'coldcoffee-primary',
        model: 'gpt-6.3-astra',
        protocol: 'openai-chat',
        status: 200,
        totalMs: 250,
        ttftMs: 41.2,
        phases: { queueMs: 3, normalizeMs: 6, ttftMs: 41.2, streamMs: 120, healMs: 79.8, toolRepairMs: 0, continueMs: 0 },
        cacheHitPct: 89.5,
        flags: { healed: true, chaosDrill: true, cacheHit: true },
      }],
    };
    return s;
  };
  kernel.status = kernel.snapshot;

  const server = createCockpitServer({ workbuddyHome: home, kernel });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  assert.ok(DEMO_SCENARIOS.includes('chaos-battery'));
  assert.ok(V59_NAMED_EVENTS.has('chaos_fault_injected'));
  assert.ok(V59_NAMED_EVENTS.has('chaos_drill_completed'));
  assert.ok(TRACE_FILTER_GROUPS.chaos.has('chaos_drill_completed'));

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, '5.9.0');
  assert.equal(tel.metrics.chaos.grade, 'A+');
  assert.equal(tel.metrics.chaos.recoveryRatePct, 100);
  assert.equal(tel.metrics.chaos.recentDrills.length, 16, 'recentDrills must be bounded to latest 16');
  assert.equal(tel.omni.shield.chaosGrade, 'A+');
  assert.equal(tel.omni.shield.chaosFaultsHealed, 6);
  assert.equal(tel.omni.waterfall[0].flags.chaosDrill, true);

  // GET /api/chaos & POST /api/chaos (arm, disarm, run_battery, reset, validation + Origin/Host security)
  const cGet = await (await fetch(`${origin}/api/chaos`)).json();
  assert.equal(cGet.ok, true);
  assert.equal(cGet.chaos.grade, 'A+');
  assert.equal(cGet.vectors.length, 8);

  const cBad = await fetch(`${origin}/api/chaos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'nuke' }),
  });
  assert.equal(cBad.status, 400);

  const cArm = await (await fetch(`${origin}/api/chaos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'arm', vectors: ['refusal_burst', 'bogus_vector'], maxFaultCount: 999, ttlMs: 100 }),
  })).json();
  assert.equal(cArm.ok, true);
  assert.equal(cArm.chaos.enabled, true);
  assert.deepEqual(cArm.config.vectors, ['refusal_burst']);
  assert.equal(cArm.config.maxFaultCount, 100);
  assert.equal(cArm.config.ttlMs, 5000);

  const cDisarm = await (await fetch(`${origin}/api/chaos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'disarm' }),
  })).json();
  assert.equal(cDisarm.ok, true);
  assert.equal(cDisarm.chaos.enabled, false);

  const nullOriginChaos = await fetch(`${origin}/api/chaos`, { headers: { Origin: 'null' } });
  assert.equal(nullOriginChaos.status, 403);
  assert.equal(nullOriginChaos.headers.get('access-control-allow-origin'), null);
  const badHostChaos = await new Promise((resolve, reject) => {
    const req = http.get(`${origin}/api/chaos`, { headers: { Host: 'attacker.evil:4318' } }, (r) => {
      r.resume();
      resolve(r.statusCode);
    });
    req.on('error', reject);
  });
  assert.equal(badHostChaos, 403);

  // Direct sanitizer checks
  assert.equal(sanitizeChaosEngine({ maxFaultCount: 500, ttlMs: 9999999 }).maxFaultCount, 100);
  assert.equal(sanitizeChaosEngine({ ttlMs: 9999999 }).ttlMs, 300000);
  assert.equal(sanitizeChaosMetrics({ faultsInjected: 10, faultsHealed: 10 }).grade, 'A+');
  assert.equal(sanitizeChaosMetrics({ faultsInjected: 10, faultsHealed: 9 }).grade, 'A');
  assert.equal(sanitizeChaosMetrics({ faultsInjected: 10, faultsHealed: 8 }).grade, 'B');
  assert.equal(sanitizeChaosMetrics({ faultsInjected: 10, faultsHealed: 5 }).grade, 'C');
  assert.equal(sanitizeChaosMetrics({ faultsInjected: 0 }).grade, 'STANDBY');

  // Standalone POST /api/chaos { action: 'run_battery' } streams SSE chaos events, populates 6 drills & A+, filters via /api/telemetry/traces?type=chaos, and resets cleanly
  const standalone = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => standalone.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { standalone.closeAllConnections?.(); standalone.close(resolve); }));
  const standaloneOrigin = `http://127.0.0.1:${standalone.address().port}`;

  const ssePromise = readSseFrames(`${standaloneOrigin}/api/telemetry/stream`, { stopOnEvent: 'chaos_drill_completed', timeoutMs: 4000 });
  await new Promise(resolve => setTimeout(resolve, 40));

  const battery = await (await fetch(`${standaloneOrigin}/api/chaos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'run_battery' }),
  })).json();
  assert.equal(battery.ok, true);
  assert.equal(battery.chaos.grade, 'A+');
  assert.equal(battery.chaos.recoveryRatePct, 100);
  assert.equal(battery.chaos.recentDrills.length, 6);

  const sse = await ssePromise;
  const evNames = new Set(sse.frames.map(f => f.event));
  assert.ok(evNames.has('chaos_fault_injected'));
  assert.ok(evNames.has('chaos_drill_completed'));

  const traces = await (await fetch(`${standaloneOrigin}/api/telemetry/traces?type=chaos`)).json();
  assert.equal(traces.ok, true);
  assert.equal(traces.matched, 2);
  assert.equal(traces.countsByGroup.chaos, 2);

  const diag = await (await fetch(`${standaloneOrigin}/api/diagnostics/export`)).json();
  assert.equal(diag.schemaVersion, '6.1.0');
  assert.equal(diag.sanitized, true);
  assert.match(diag.summaryMarkdown, /chaos=A\+ \(6\/6\)/);

  const resetRes = await (await fetch(`${standaloneOrigin}/api/chaos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reset' }),
  })).json();
  assert.equal(resetRes.ok, true);
  assert.equal(resetRes.chaos.grade, 'STANDBY');
  assert.equal(resetRes.chaos.faultsInjected, 0);
});

test('v6.0 telemetry forwarding: Middleware/Plugin Hook SDK, GET/POST /api/plugins, loopback security, and plugin-pipeline demos', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-v60-');
  assert.ok(DEMO_SCENARIOS.includes('plugin-pipeline'));
  assert.ok(TRACE_FILTER_GROUPS.plugins.has('plugin_short_circuit'));
  assert.ok(TRACE_FILTER_GROUPS.plugins.has('plugin_error'));
  assert.ok(TRACE_FILTER_GROUPS.plugins.has('plugin_toggled'));
  assert.ok(V60_NAMED_EVENTS.has('plugin_short_circuit'));
  assert.ok(V60_NAMED_EVENTS.has('plugin_error'));
  assert.ok(V60_NAMED_EVENTS.has('plugin_toggled'));

  // Direct sanitizer checks
  const cleanEntry = sanitizePluginEntry({ name: `plug-${home}`, failPolicy: 'BOGUS', timeoutMs: 99999, hooks: ['onRequest', 'evilHook', 'onResponse'], priority: 10 });
  assert.equal(cleanEntry.failPolicy, 'open');
  assert.equal(cleanEntry.timeoutMs, 2000);
  assert.deepEqual(cleanEntry.hooks, ['onRequest', 'onResponse']);
  assert.equal(cleanEntry.name.includes(home), false);
  const cleanMetrics = sanitizePluginsMetrics({ list: [cleanEntry, { name: 'second', enabled: false, invocations: 3, errors: 1 }], shortCircuits: 2 });
  assert.equal(cleanMetrics.total, 2);
  assert.equal(cleanMetrics.active, 1);
  assert.equal(cleanMetrics.hookInvocations, 3);
  assert.equal(cleanMetrics.hookErrors, 1);
  assert.equal(cleanMetrics.shortCircuits, 2);

  // Standalone server GET/POST /api/plugins, validation, loopback security, SSE plugin-pipeline demo & OTLP export
  const server = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const pGet = await (await fetch(`${origin}/api/plugins`)).json();
  assert.equal(pGet.ok, true);
  assert.equal(pGet.source, 'local');
  assert.equal(pGet.plugins.total, 2);
  assert.equal(pGet.plugins.active, 2);
  assert.deepEqual(pGet.list.map(p => p.name), ['trace-tagger', 'cost-header-tagger']);

  // Validation: missing name -> 400, bad failPolicy -> 400, unknown plugin -> 404
  assert.equal((await fetch(`${origin}/api/plugins`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: false }) })).status, 400);
  assert.equal((await fetch(`${origin}/api/plugins`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'trace-tagger', failPolicy: 'panic' }) })).status, 400);
  assert.equal((await fetch(`${origin}/api/plugins`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'does-not-exist', enabled: false }) })).status, 404);

  // Loopback security: Origin: null and evil Host -> 403 with zero ACAO
  const nullOriginPlugins = await fetch(`${origin}/api/plugins`, { headers: { Origin: 'null' } });
  assert.equal(nullOriginPlugins.status, 403);
  assert.equal(nullOriginPlugins.headers.get('access-control-allow-origin'), null);
  const badHostPlugins = await new Promise((resolve, reject) => {
    const req = http.get(`${origin}/api/plugins`, { headers: { Host: 'attacker.evil:4318' } }, (r) => {
      r.resume();
      resolve(r.statusCode);
    });
    req.on('error', reject);
  });
  assert.equal(badHostPlugins, 403);

  // Standalone toggle mutates state and emits plugin_toggled SSE
  const toggleSse = readSseFrames(`${origin}/api/telemetry/stream`, { stopOnEvent: 'plugin_toggled', timeoutMs: 3000 });
  await new Promise(resolve => setTimeout(resolve, 40));
  const pSet = await (await fetch(`${origin}/api/plugins`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'trace-tagger', enabled: false, failPolicy: 'closed', timeoutMs: 9999, priority: 5 }),
  })).json();
  assert.equal(pSet.ok, true);
  assert.equal(pSet.plugin.enabled, false);
  assert.equal(pSet.plugin.failPolicy, 'closed');
  assert.equal(pSet.plugin.timeoutMs, 2000);
  assert.equal(pSet.plugin.priority, 5);
  assert.equal(pSet.plugins.active, 1);
  const tFrames = await toggleSse;
  assert.ok(tFrames.frames.some(f => f.event === 'plugin_toggled'));

  // Demo scenario plugin-pipeline streams all 3 v6.0 SSE events, populates waterfall.flags.pluginShortCircuit, traces?type=plugins, OTLP attr, and schemaVersion 6.0.0
  const pipeSse = readSseFrames(`${origin}/api/telemetry/stream`, { stopOnEvent: 'plugin_short_circuit', timeoutMs: 4000 });
  await new Promise(resolve => setTimeout(resolve, 40));
  const demoRes = await fetch(`${origin}/api/demo/inject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'plugin-pipeline', intervalMs: 12 }),
  });
  assert.equal(demoRes.status, 202);
  const pFrames = await pipeSse;
  const evSet = new Set(pFrames.frames.map(f => f.event));
  assert.ok(evSet.has('plugin_toggled'));
  assert.ok(evSet.has('plugin_error'));
  assert.ok(evSet.has('plugin_short_circuit'));

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, '6.1.0');
  assert.equal(tel.metrics.plugins.total, 3);
  assert.equal(tel.metrics.plugins.active, 3);
  assert.equal(tel.metrics.plugins.shortCircuits, 1);
  assert.equal(tel.metrics.plugins.hookErrors, 1);
  assert.equal(tel.omni.shield.pluginsActive, 3);
  assert.equal(tel.omni.shield.pluginsTotal, 3);
  assert.equal(tel.omni.shield.pluginShortCircuits, 1);
  assert.equal(tel.omni.shield.pluginErrors, 1);
  assert.ok(tel.omni.waterfall.some(w => w.flags.pluginShortCircuit === true));

  const traces = await (await fetch(`${origin}/api/telemetry/traces?type=plugins`)).json();
  assert.equal(traces.ok, true);
  assert.equal(traces.matched, 3);
  assert.equal(traces.countsByGroup.plugins, 3);

  const otlpRes = await fetch(`${origin}/api/telemetry/otlp?limit=8`);
  assert.equal(otlpRes.headers.get('x-coldcoffee-schema-version'), '6.1.0');
  const otlp = await otlpRes.json();
  const scSpan = otlp.resourceSpans[0].scopeSpans[0].spans.find(s => s.attributes.some(a => a.key === 'coldcoffee.plugin_short_circuit' && a.value?.boolValue === true));
  assert.ok(scSpan, 'OTLP export must include coldcoffee.plugin_short_circuit=true span attribute');

  const diag = await (await fetch(`${origin}/api/diagnostics/export`)).json();
  assert.equal(diag.schemaVersion, '6.1.0');
  assert.equal(diag.sanitized, true);
  assert.match(diag.summaryMarkdown, /plugins=3\/3/);
});

test('v6.1 telemetry forwarding: Realtime WebSocket metrics, 127.0.0.1 Local Engines /api/local-engines & /probe, loopback security, and realtime-voice/local-hybrid demos', async (t) => {
  const home = makeTempHome(t, 'cc-cockpit-v61-');
  assert.ok(DEMO_SCENARIOS.includes('realtime-voice'));
  assert.ok(DEMO_SCENARIOS.includes('local-hybrid'));
  assert.ok(TRACE_FILTER_GROUPS.realtime.has('realtime_connected'));
  assert.ok(TRACE_FILTER_GROUPS.realtime.has('realtime_closed'));
  assert.ok(TRACE_FILTER_GROUPS.realtime.has('realtime_cswsh_blocked'));
  assert.ok(TRACE_FILTER_GROUPS.local.has('local_engines_probed'));
  assert.ok(TRACE_FILTER_GROUPS.local.has('hybrid_local_fallback'));
  assert.ok(V61_NAMED_EVENTS.has('realtime_cswsh_blocked'));
  assert.ok(V61_NAMED_EVENTS.has('hybrid_local_fallback'));

  // Direct sanitizer checks
  const cleanHybrid = sanitizeLocalHybrid({ enabled: true, mode: 'BOGUS', maxContextTokens: 9999999 });
  assert.equal(cleanHybrid.enabled, true);
  assert.equal(cleanHybrid.mode, 'cloud-first-local-fallback');
  assert.equal(cleanHybrid.maxContextTokens, 131072);
  assert.equal(sanitizeLocalHybrid({ maxContextTokens: 128 }).maxContextTokens, 1024);
  const cleanRt = sanitizeRealtimeMetrics({ activeSessions: 2, totalSessions: 5, cswshBlocked: 1, totalTurns: 9, avgVoiceTtfaMs: 120.46, lastVoiceTtfaMs: 118.2 });
  assert.equal(cleanRt.activeSessions, 2);
  assert.equal(cleanRt.cswshBlocked, 1);
  assert.equal(cleanRt.avgVoiceTtfaMs, 120.5);
  const cleanLocal = sanitizeLocalEnginesMetrics({
    enabled: true,
    mode: 'local-first-cloud-escalate',
    hybridFallbacks: 2,
    engines: [{ id: `ollama-${home}`, label: 'Ollama', port: 11434, status: 'online', latencyMs: 5.2, models: ['qwen3:14b', 'qwen3:14b'] }],
  }, undefined, [home]);
  assert.equal(cleanLocal.onlineCount, 1);
  assert.equal(cleanLocal.totalModels, 1);
  assert.equal(cleanLocal.engines[0].id.includes(home), false);

  const server = createCockpitServer({ workbuddyHome: home });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

  // Standalone GET /api/local-engines returns 5 default loopback engine descriptors
  const lGet = await (await fetch(`${origin}/api/local-engines`)).json();
  assert.equal(lGet.ok, true);
  assert.equal(lGet.source, 'local');
  assert.equal(lGet.engines.length, 5);
  assert.equal(lGet.config.maxContextTokens, 8192);

  // Loopback security on /api/local-engines and /api/local-engines/probe
  const nullOriginLocal = await fetch(`${origin}/api/local-engines`, { headers: { Origin: 'null' } });
  assert.equal(nullOriginLocal.status, 403);
  assert.equal(nullOriginLocal.headers.get('access-control-allow-origin'), null);
  const badHostProbe = await new Promise((resolve, reject) => {
    const req = http.request(`${origin}/api/local-engines/probe`, { method: 'POST', headers: { Host: 'attacker.evil:4318' } }, (r) => {
      r.resume();
      resolve(r.statusCode);
    });
    req.on('error', reject);
    req.end('{}');
  });
  assert.equal(badHostProbe, 403);

  // POST /api/local-engines/probe updates lastProbeAt and emits local_engines_probed SSE
  const probeSse = readSseFrames(`${origin}/api/telemetry/stream`, { stopOnEvent: 'local_engines_probed', timeoutMs: 3000 });
  await new Promise(resolve => setTimeout(resolve, 40));
  const lProbe = await (await fetch(`${origin}/api/local-engines/probe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ timeoutMs: 200 }),
  })).json();
  assert.equal(lProbe.ok, true);
  assert.ok(typeof lProbe.localEngines.lastProbeAt === 'string' && lProbe.localEngines.lastProbeAt.length > 0);
  const probeFrames = await probeSse;
  assert.ok(probeFrames.frames.some(f => f.event === 'local_engines_probed'));

  // POST /api/self-heal updates localHybrid cleanly
  const shSet = await (await fetch(`${origin}/api/self-heal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ localHybrid: { enabled: true, mode: 'cloud-first-local-fallback', maxContextTokens: 16384 } }),
  })).json();
  assert.equal(shSet.ok, true);
  assert.equal(shSet.selfHeal.localHybrid.enabled, true);
  assert.equal(shSet.selfHeal.localHybrid.maxContextTokens, 16384);

  // Demos realtime-voice + local-hybrid stream SSE events, populate waterfall flags, trace groups, OTLP attrs, and diagnostics v6.1.0
  const rtSse = readSseFrames(`${origin}/api/telemetry/stream`, { stopOnEvent: 'realtime_closed', timeoutMs: 4000 });
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal((await fetch(`${origin}/api/demo/inject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'realtime-voice', intervalMs: 12 }),
  })).status, 202);
  const rtFrames = await rtSse;
  const rtEvs = new Set(rtFrames.frames.map(f => f.event));
  assert.ok(rtEvs.has('realtime_cswsh_blocked'));
  assert.ok(rtEvs.has('realtime_connected'));
  assert.ok(rtEvs.has('realtime_closed'));

  const lhSse = readSseFrames(`${origin}/api/telemetry/stream`, { stopOnEvent: 'hybrid_local_fallback', timeoutMs: 4000 });
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal((await fetch(`${origin}/api/demo/inject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario: 'local-hybrid', intervalMs: 12 }),
  })).status, 202);
  const lhFrames = await lhSse;
  const lhEvs = new Set(lhFrames.frames.map(f => f.event));
  assert.ok(lhEvs.has('local_engines_probed'));
  assert.ok(lhEvs.has('hybrid_local_fallback'));

  const tel = await (await fetch(`${origin}/api/telemetry`)).json();
  assert.equal(tel.kernel.version, '6.1.0');
  assert.equal(tel.metrics.realtime.cswshBlocked, 1);
  assert.equal(tel.metrics.realtime.totalTurns, 4);
  assert.equal(tel.metrics.realtime.avgVoiceTtfaMs, 142.5);
  assert.equal(tel.metrics.localEngines.onlineCount, 2);
  assert.equal(tel.metrics.localEngines.totalModels, 4);
  assert.equal(tel.metrics.localEngines.hybridFallbacks, 1);
  assert.equal(tel.omni.shield.cswshBlocked, 1);
  assert.equal(tel.omni.shield.voiceTtfaMs, 142.5);
  assert.equal(tel.omni.shield.localEnginesOnline, 2);
  assert.equal(tel.omni.shield.localModelsCount, 4);
  assert.equal(tel.omni.shield.hybridFallbacks, 1);
  assert.ok(tel.omni.waterfall.some(w => w.flags.realtimeSession === true));
  assert.ok(tel.omni.waterfall.some(w => w.flags.localFallback === true));

  const traces = await (await fetch(`${origin}/api/telemetry/traces?type=realtime,local`)).json();
  assert.equal(traces.ok, true);
  assert.equal(traces.countsByGroup.realtime, 3);
  assert.equal(traces.countsByGroup.local, 2);

  const otlpRes = await fetch(`${origin}/api/telemetry/otlp?limit=8`);
  assert.equal(otlpRes.headers.get('x-coldcoffee-schema-version'), '6.1.0');
  const otlp = await otlpRes.json();
  const spans = otlp.resourceSpans[0].scopeSpans[0].spans;
  assert.ok(spans.some(s => s.attributes.some(a => a.key === 'coldcoffee.realtime_session' && a.value?.boolValue === true)));
  assert.ok(spans.some(s => s.attributes.some(a => a.key === 'coldcoffee.local_fallback' && a.value?.boolValue === true)));

  const diag = await (await fetch(`${origin}/api/diagnostics/export`)).json();
  assert.equal(diag.schemaVersion, '6.1.0');
  assert.equal(diag.sanitized, true);
  assert.match(diag.summaryMarkdown, /realtime=0act\/1tot/);
  assert.match(diag.summaryMarkdown, /local=2on\/4mod/);
});

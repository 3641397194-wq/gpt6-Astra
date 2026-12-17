'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');
const { MagpieEngine, PORT_CANDIDATES } = require('../src/lib/visual-gateway/engine');
const { VisualGateway, SELF_HEAL_MODES } = require('../src/lib/visual-gateway/controller');

function makeTempDir(t, prefix = 'cc-vg-v51-') {
  const parent = fs.realpathSync.native(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, prefix));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 40 }));
  return root;
}

test('MagpieEngine status preserves fixed port pool metadata and tracks uptime cleanly', (t) => {
  const root = makeTempDir(t);
  const engine = new MagpieEngine({ directory: root, resources: path.join(root, 'res') });
  const before = engine.status();
  assert.equal(before.running, false);
  assert.equal(before.uptimeMs, 0);
  assert.deepEqual(before.portPool, [...PORT_CANDIDATES]);

  engine.process = { exitCode: null, signalCode: null, kill() {} };
  engine.ready = true;
  engine.startedAt = Date.now() - 1500;
  engine.bootCount = 1;
  const active = engine.status();
  assert.equal(active.running, true);
  assert.ok(active.uptimeMs >= 1000);
  assert.equal(active.bootCount, 1);
});

test('VisualGateway forwards v5.1 kernel telemetry, self-heal toggle/mode controls, demo self-heal events, and redacts secrets', async (t) => {
  const root = makeTempDir(t);
  const events = [];
  let kernelSelfHeal = {
    enabled: true,
    mode: 'balanced',
    bufferChars: 240,
    bufferMaxMs: 900,
    maxRetries: 2,
    crossProtocolFallback: true,
  };
  const fakeKey = 'sk-fixture-secret-gateway-987654321';
  const fakeKernel = {
    getSelfHealConfig: () => ({ ...kernelSelfHeal }),
    setSelfHealConfig: (next) => { kernelSelfHeal = { ...kernelSelfHeal, ...next }; return { ...kernelSelfHeal }; },
    status: () => ({
      kernel: { name: 'ColdCoffee Native Kernel', version: '5.1.0', running: true, host: '127.0.0.1', port: 14950, uptimeMs: 8800 },
      circuits: { summary: { total: 2, closed: 2, halfOpen: 0, open: 0 }, routes: [] },
      metrics: {
        totalRequests: 11,
        activeSessions: 1,
        completedSessions: 10,
        failedSessions: 0,
        totalFailovers: 1,
        refusalsDetected: 2,
        selfHealsAttempted: 2,
        selfHealsSucceeded: 2,
        selfHealSuccessRate: 1,
        selfHealSuccessPct: 100,
        protocolFallbacks: 1,
        avgTtftMs: 118.4,
        p50TtftMs: 115.0,
        p95TtftMs: 144.2,
        cacheHitRate: 0.875,
        cacheHitPct: 87.5,
        currentTps: 172.3,
        peakTps: 194.0,
        throughputHistory: [
          { ts: '2026-12-18T06:00:00.000Z', tps: 172.3, ttftMs: 118, activeStreams: 1, healEvents: 1 },
        ],
      },
    }),
    snapshot() {
      return {
        ...this.status(),
        events: [{ seq: 1, type: 'self_heal_succeeded', reason: `scrub me ${fakeKey}` }],
      };
    },
  };

  const gateway = new VisualGateway({
    directory: path.join(root, 'gw'),
    resources: path.join(root, 'res'),
    home: path.join(root, 'customer'),
    env: {},
    port: 0,
    getKernel: () => fakeKernel,
    emit: (ev) => events.push(ev),
  });
  gateway.vault.put('coldcoffee', fakeKey, false);

  // Offline snapshot still carries full v5.1 kernel telemetry & scrubs secrets
  const snap = await gateway.snapshot();
  assert.equal(snap.telemetry.source, 'kernel');
  assert.equal(snap.telemetry.metrics.refusalsDetected, 2);
  assert.equal(snap.telemetry.metrics.selfHealsSucceeded, 2);
  assert.equal(snap.telemetry.metrics.selfHealSuccessRate, 1);
  assert.equal(snap.telemetry.metrics.selfHealSuccessPct, 100);
  assert.equal(snap.telemetry.metrics.protocolFallbacks, 1);
  assert.equal(snap.telemetry.metrics.p95TtftMs, 144.2);
  assert.equal(snap.telemetry.metrics.cacheHitRate, 0.875);
  assert.equal(snap.telemetry.metrics.cacheHitPct, 87.5);
  assert.equal(snap.telemetry.throughputHistory.length, 1);
  assert.equal(JSON.stringify(snap).includes(fakeKey), false);
  assert.equal(JSON.stringify(snap).includes(gateway.bridge.token), false);
  assert.equal(JSON.stringify(snap).includes(gateway.engine.webKey), false);

  // IPC actions: self-heal-get & self-heal-set sync directly with kernel
  const current = await gateway.execute('self-heal-get');
  assert.equal(current.ok, true);
  assert.equal(current.selfHeal.mode, 'balanced');

  const updated = await gateway.execute('self-heal-set', { mode: 'aggressive', maxHealAttempts: 5 });
  assert.equal(updated.ok, true);
  assert.equal(updated.selfHeal.mode, 'aggressive');
  assert.equal(updated.selfHeal.maxHealAttempts, 5);
  assert.equal(kernelSelfHeal.maxHealAttempts, 5);
  assert.ok(events.some(e => e.type === 'self_heal_config' && e.selfHeal?.mode === 'aggressive'));

  // Invalid mode rejected cleanly
  await assert.rejects(() => gateway.execute('self-heal-set', { mode: 'invalid-mode' }), /自愈模式/);
  assert.ok(SELF_HEAL_MODES.includes('balanced'));

  // Demo self-heal injection emits v5.1 sequence and resets cleanly
  const demo = await gateway.execute('demo-self-heal', { scenario: 'protocol-fallback', instant: true });
  assert.equal(demo.ok, true);
  assert.equal(demo.injected.length, 4);
  assert.ok(events.some(e => e.type === 'refusal_detected' && e.demo === true));
  assert.ok(events.some(e => e.type === 'protocol_fallback' && e.toEndpoint === '/v1/chat/completions' && e.toProtocol === 'openai-chat'));
  assert.ok(events.some(e => e.type === 'self_heal_succeeded' && e.demo === true));

  const reset = await gateway.execute('demo-self-heal', { scenario: 'reset' });
  assert.equal(reset.ok, true);
  assert.equal(reset.telemetry.demoActive, false);

  await gateway.stop();
});

test('harness-plugin exposes capability-gated /api/telemetry and /api/self-heal wired to kernel', async (t) => {
  const { createPluginRuntime } = await import(pathToFileURL(path.resolve(__dirname, '../src/lib/harness-plugin/index.mjs')).href);
  const home = makeTempDir(t, 'cc-harness-v51-');
  let selfHeal = { enabled: true, mode: 'balanced', bufferChars: 240, bufferMaxMs: 900, maxRetries: 2, crossProtocolFallback: true };
  const fakeKernel = {
    getSelfHealConfig: () => ({ ...selfHeal }),
    setSelfHealConfig: (patch) => { selfHeal = { ...selfHeal, ...patch }; return { ...selfHeal }; },
    snapshot: () => ({
      kernel: { running: true, version: '5.1.0', port: 14955 },
      selfHeal,
      circuits: { summary: { total: 1, closed: 1, halfOpen: 0, open: 0 } },
      metrics: {
        totalRequests: 7,
        refusalsDetected: 1,
        selfHealsAttempted: 1,
        selfHealsSucceeded: 1,
        selfHealSuccessRate: 100,
        protocolFallbacks: 1,
        avgTtftMs: 112,
        p95TtftMs: 138,
        cacheHitRate: 85.4,
        throughputHistory: [{ ts: '2026-12-18T06:02:00.000Z', tps: 180.5, ttftMs: 112, activeStreams: 1, healEvents: 1 }],
      },
    }),
  };

  let runtime;
  const server = http.createServer((req, res) => runtime.handler(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const ctx = {
    get: (key) => key === 'webServer' ? { getOrigin: () => origin, register: () => () => {} } : undefined,
    on: () => {},
    effect: (cb) => cb(),
  };
  runtime = createPluginRuntime(ctx, { dshHome: home, kernel: fakeKernel });
  runtime.mount(ctx);
  const rows = [];
  runtime.injections(rows);
  const boot = rows.find(r => r.name === 'COLDCOFFEE_HARNESS').value;
  assert.equal(boot.telemetry, '/api/telemetry');
  assert.equal(boot.selfHeal, '/api/self-heal');

  // Unauthenticated access rejected
  assert.equal((await fetch(`${boot.apiBase}/api/telemetry`)).status, 403);

  const headers = { 'X-ColdCoffee-Session': boot.token };
  const tel = await (await fetch(`${boot.apiBase}/api/telemetry`, { headers })).json();
  assert.equal(tel.ok, true);
  assert.equal(tel.source, 'kernel');
  assert.equal(tel.metrics.refusalsDetected, 1);
  assert.equal(tel.metrics.protocolFallbacks, 1);
  assert.equal(tel.throughputHistory.length, 1);

  const upd = await (await fetch(`${boot.apiBase}/api/self-heal`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'aggressive' }),
  })).json();
  assert.equal(upd.ok, true);
  assert.equal(upd.selfHeal.mode, 'aggressive');
  assert.equal(selfHeal.mode, 'aggressive');
});

test('main.js and preload.js wire v5.1 kernel snapshot, self-heal, and demo-inject IPC cleanly without emojis', () => {
  const mainSrc = fs.readFileSync(path.resolve(__dirname, '../src/main.js'), 'utf8');
  const preloadSrc = fs.readFileSync(path.resolve(__dirname, '../src/preload.js'), 'utf8');
  const emojiRe = /\p{Emoji_Presentation}|[\u{1F000}-\u{1FAFF}]/u;

  assert.equal(emojiRe.test(mainSrc), false, 'main.js must contain zero emojis');
  assert.equal(emojiRe.test(preloadSrc), false, 'preload.js must contain zero emojis');

  for (const ch of ['coldbrew:kernel-snapshot', 'coldbrew:kernel-self-heal', 'coldbrew:kernel-demo-inject']) {
    assert.ok(mainSrc.includes(`"${ch}"`), `main.js missing IPC handler ${ch}`);
    assert.ok(preloadSrc.includes(`"${ch}"`), `preload.js missing IPC invoke ${ch}`);
  }
  assert.ok(preloadSrc.includes('getSelfHeal:'));
  assert.ok(preloadSrc.includes('setSelfHeal:'));
  assert.ok(preloadSrc.includes('injectDemo:'));
  assert.ok(mainSrc.includes('scenario === "full-cycle"'), 'main.js must explicitly handle full-cycle demo scenario');
  assert.ok(mainSrc.includes('type: "demo_reset"'), 'main.js must broadcast demo_reset on reset scenario');
});

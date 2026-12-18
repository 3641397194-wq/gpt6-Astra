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
const { createColdCoffeeKernel } = require('../src/lib/coldcoffee-kernel');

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

test('VisualGateway v5.2 telemetry, recentOutcomes, v5.2 demo scenarios, and sanitized export-diagnostics', async (t) => {
  const root = makeTempDir(t, 'cc-vg-v52-');
  const events = [];
  const fakeKey = 'sk-fixture-secret-v52-diag-999999999';
  let kernelSelfHeal = {
    enabled: true,
    mode: 'balanced',
    enableContextCompaction: true,
    enableReasoningStarvationHeal: true,
    enableModelNormalization: true,
    enableEncryptedReasoningFailSoft: true,
    autoCacheBreakpoints: false,
    contextBudgetTokens: 24000,
  };
  const fakeKernel = {
    getSelfHeal: () => ({ ...kernelSelfHeal }),
    setSelfHeal: (next) => { kernelSelfHeal = { ...kernelSelfHeal, ...next }; return { ...kernelSelfHeal }; },
    snapshot: () => ({
      kernel: { name: 'ColdCoffee Native Kernel', version: '5.3.0', running: true, host: '127.0.0.1', port: 14952, uptimeMs: 9900 },
      circuits: {
        summary: { total: 2, closed: 2, halfOpen: 0, open: 0 },
        routes: [
          {
            routeId: 'coldcoffee-primary',
            state: 'CLOSED',
            ttftEwmaMs: 108.5,
            latencyEwmaMs: 260.0,
            inFlight: 1,
            successCount: 15,
            errorCount: 0,
            refusalCount: 1,
            selfHealCount: 3,
            recentOutcomes: Array.from({ length: 15 }, (_, i) => (i % 3 === 0 ? 'healed' : 'ok')),
          },
        ],
      },
      metrics: {
        totalRequests: 20,
        refusalsDetected: 2,
        selfHealsAttempted: 2,
        selfHealsSucceeded: 2,
        protocolFallbacks: 1,
        reasoningStarvationsHealed: 3,
        contextCompactions: 2,
        modelNormalizations: 5,
        hedgesWon: 1,
        hedgesCancelled: 1,
        toolJsonRepaired: 4,
        totalPromptTokens: 80000,
        totalCachedTokens: 68000,
        totalCacheWriteTokens: 2400,
        estimatedTokensSaved: 54000,
        cacheByProvider: {
          openai: { requests: 4, promptTokens: 40000, cachedTokens: 34000, cacheWriteTokens: 0, estimatedTokensSaved: 17000 },
          anthropic: { requests: 3, promptTokens: 25000, cachedTokens: 22000, cacheWriteTokens: 2400, estimatedTokensSaved: 19800 },
          gemini: { requests: 2, promptTokens: 10000, cachedTokens: 8000, cacheWriteTokens: 0, estimatedTokensSaved: 6000 },
          deepseek: { requests: 1, promptTokens: 5000, cachedTokens: 4000, cacheWriteTokens: 0, estimatedTokensSaved: 3600 },
        },
        avgTtftMs: 112.0,
        p50TtftMs: 108.0,
        p95TtftMs: 148.0,
        p99TtftMs: 196.4,
        cacheHitRate: 0.85,
        cacheHitPct: 85,
        currentTps: 185.0,
        peakTps: 210.0,
        throughputHistory: [{ ts: '2026-12-18T06:50:00.000Z', tps: 185.0, ttftMs: 112, activeStreams: 1, healEvents: 1 }],
      },
      events: [
        {
          seq: 1,
          type: 'context_compacted',
          routeId: 'coldcoffee-primary',
          detail: `secret ${fakeKey} in ${root}/vault.json`,
          reason: 'ENOENT: no such file or directory, open "/Users/alice/config.json" and open "C:\\Users\\alice\\config.json"',
          authorization: `Bearer ${fakeKey}`,
        },
        {
          seq: 2,
          type: 'tool_json_repaired',
          routeId: 'coldcoffee-primary',
          toolName: 'apply_patch',
          repairs: ['remove_trailing_comma'],
        },
      ],
    }),
    status() { return this.snapshot(); },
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

  const snap = await gateway.snapshot();
  assert.equal(snap.telemetry.metrics.reasoningStarvationsHealed, 3);
  assert.equal(snap.telemetry.metrics.contextCompactions, 2);
  assert.equal(snap.telemetry.metrics.modelNormalizations, 5);
  assert.equal(snap.telemetry.metrics.hedgesWon, 1);
  assert.equal(snap.telemetry.metrics.hedgesCancelled, 1);
  assert.equal(snap.telemetry.metrics.toolJsonRepaired, 4);
  assert.equal(snap.telemetry.metrics.totalPromptTokens, 80000);
  assert.equal(snap.telemetry.metrics.totalCachedTokens, 68000);
  assert.equal(snap.telemetry.metrics.totalCacheWriteTokens, 2400);
  assert.equal(snap.telemetry.metrics.estimatedTokensSaved, 54000);
  assert.equal(snap.telemetry.metrics.cacheByProvider.anthropic.cacheWriteTokens, 2400);
  assert.equal(snap.telemetry.metrics.p99TtftMs, 196.4);
  assert.equal(snap.telemetry.circuits.routes[0].routeId, 'coldcoffee-primary');
  assert.equal(snap.telemetry.circuits.routes[0].ttftEwmaMs, 108.5);
  assert.equal(snap.telemetry.circuits.routes[0].recentOutcomes.length, 12);

  // export-diagnostics IPC action returns sanitized v5.9 bundle with zero leaks
  const diag = await gateway.execute('export-diagnostics');
  assert.equal(diag.ok, true);
  assert.equal(diag.sanitized, true);
  assert.equal(diag.schemaVersion, '6.1.0');
  assert.equal(diag.metrics.reasoningStarvationsHealed, 3);
  assert.equal(diag.metrics.contextCompactions, 2);
  assert.equal(diag.metrics.toolJsonRepaired, 4);
  const diagText = JSON.stringify(diag);
  assert.equal(diagText.includes(fakeKey), false);
  assert.equal(diagText.includes(gateway.bridge.token), false);
  assert.equal(diagText.includes(gateway.engine.webKey), false);
  assert.equal(diagText.includes(root), false);
  assert.equal(diagText.includes('/Users/alice'), false);
  assert.equal(diagText.includes('C:\\\\Users\\\\alice'), false);

  // query-traces IPC action filters by group and route cleanly
  const traces = await gateway.execute('query-traces', { type: 'tool', route: 'primary', limit: 10 });
  assert.equal(traces.ok, true);
  assert.equal(traces.matched, 1);
  assert.equal(traces.traces[0].type, 'tool_json_repaired');

  // Regression #160: quoted POSIX and Windows paths must never corrupt JSON escape syntax + base64 media redaction + URL preservation
  const quoted = gateway.scrubPayload({
    posix: 'ENOENT: no such file or directory, open "/Users/alice/config.json"',
    win: 'ENOENT: no such file or directory, open "C:\\Users\\alice\\config.json"',
    media: `data:image/png;base64,${'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo='.repeat(2)}`,
    url: 'http://127.0.0.1:4318/v1/traces',
  });
  assert.equal(quoted.posix, 'ENOENT: no such file or directory, open "[local-path]"');
  assert.equal(quoted.win, 'ENOENT: no such file or directory, open "[local-path]"');
  assert.equal(quoted.media, 'data:image/png;base64,[redacted-media]');
  assert.equal(quoted.url, 'http://127.0.0.1:4318/v1/traces');

  // v5.2/v5.3/v5.4/v5.5/v5.6 selfHeal toggles sync to kernel
  const updated = await gateway.execute('self-heal-set', {
    enableContextCompaction: false,
    autoCacheBreakpoints: true,
    enableLoopBreaker: false,
    enableAutoContinue: false,
    maxContinuations: 5,
    enableSchemaHealing: false,
    maxSchemaRetries: 7,
    escalationPolicy: { enabled: true, fastRouteIds: ['fast-1'], frontierRouteIds: ['front-1'], maxEscalationRatio: 0.25 },
    enableMemoCache: false,
    enableCoalescing: false,
    memoTtlMs: 60000,
    memoMaxEntries: 999,
    memoMaxBytes: 1000,
    enableMultimodalNormalize: false,
    adaptiveSloTuner: { enabled: true, minBufferMs: 300, maxBufferMs: 800, minHedgeMs: 900, maxHedgeMs: 4000, cleanStreakTarget: 12 },
    toolSchemaMinifier: { enabled: true, maxDescChars: 180 },
    reasoningGuard: { enabled: true, maxThinkingTokens: 4096, maxThinkingMs: 20000, enableThinkingLoopBreak: false },
    otlpExporter: { enabled: true, endpoint: 'https://evil.example/v1/traces', allowRemoteEndpoint: false, batchSize: 16 },
    budgetGuard: { enabled: true, maxUsdPerSession: 3.5, maxTokensPerSession: 300000, warnAtRatio: 0.75, onExceed: 'downgrade', downgradeModel: 'gpt-6.2-sol' },
    egressGuard: { enabled: true, mode: 'redact', entropyThreshold: 4.4, reversibleUnmask: true },
    chaosEngine: { enabled: false, vectors: ['refusal_burst'], maxFaultCount: 15, ttlMs: 30000 },
    contextBudgetTokens: 16384,
  });
  assert.equal(updated.selfHeal.enableContextCompaction, false);
  assert.equal(updated.selfHeal.autoCacheBreakpoints, true);
  assert.equal(updated.selfHeal.enableLoopBreaker, false);
  assert.equal(updated.selfHeal.enableAutoContinue, false);
  assert.equal(updated.selfHeal.maxContinuations, 2);
  assert.equal(updated.selfHeal.enableSchemaHealing, false);
  assert.equal(updated.selfHeal.maxSchemaRetries, 2);
  assert.equal(updated.selfHeal.escalationPolicy.enabled, true);
  assert.deepEqual(updated.selfHeal.escalationPolicy.fastRouteIds, ['fast-1']);
  assert.equal(updated.selfHeal.enableMemoCache, false);
  assert.equal(updated.selfHeal.enableCoalescing, false);
  assert.equal(updated.selfHeal.memoTtlMs, 60000);
  assert.equal(updated.selfHeal.memoMaxEntries, 512);
  assert.equal(updated.selfHeal.memoMaxBytes, 65536);
  assert.equal(updated.selfHeal.enableMultimodalNormalize, false);
  assert.equal(updated.selfHeal.adaptiveSloTuner.enabled, true);
  assert.equal(updated.selfHeal.adaptiveSloTuner.cleanStreakTarget, 12);
  assert.equal(updated.selfHeal.toolSchemaMinifier.enabled, true);
  assert.equal(updated.selfHeal.toolSchemaMinifier.maxDescChars, 180);
  assert.equal(updated.selfHeal.reasoningGuard.maxThinkingTokens, 4096);
  assert.equal(updated.selfHeal.otlpExporter.endpoint, 'http://127.0.0.1:4318/v1/traces');
  assert.equal(updated.selfHeal.budgetGuard.enabled, true);
  assert.equal(updated.selfHeal.budgetGuard.maxUsdPerSession, 3.5);
  assert.equal(updated.selfHeal.budgetGuard.onExceed, 'downgrade');
  assert.equal(updated.selfHeal.egressGuard.mode, 'redact');
  assert.equal(updated.selfHeal.egressGuard.reversibleUnmask, true);
  assert.equal(updated.selfHeal.chaosEngine.maxFaultCount, 15);
  assert.equal(updated.selfHeal.contextBudgetTokens, 16384);
  assert.equal(kernelSelfHeal.autoCacheBreakpoints, true);
  assert.equal(kernelSelfHeal.maxContinuations, 2);
  assert.equal(kernelSelfHeal.maxSchemaRetries, 2);
  assert.equal(kernelSelfHeal.memoMaxEntries, 512);
  assert.equal(kernelSelfHeal.adaptiveSloTuner.enabled, true);
  assert.equal(kernelSelfHeal.toolSchemaMinifier.enabled, true);
  assert.equal(kernelSelfHeal.budgetGuard.enabled, true);
  assert.equal(kernelSelfHeal.egressGuard.mode, 'redact');
  assert.equal(kernelSelfHeal.chaosEngine.maxFaultCount, 15);
  assert.equal(kernelSelfHeal.contextBudgetTokens, 16384);

  const bGet = await gateway.execute('budget-get');
  assert.equal(bGet.ok, true);
  assert.equal(bGet.config.maxUsdPerSession, 3.5);
  const bSet = await gateway.execute('budget-set', { maxUsdPerSession: 6.0, onExceed: 'block', reset: true });
  assert.equal(bSet.ok, true);
  assert.equal(bSet.reset, true);
  assert.equal(bSet.config.maxUsdPerSession, 6.0);
  assert.equal(bSet.config.onExceed, 'block');
  await assert.rejects(() => gateway.execute('budget-set', { onExceed: 'invalid' }), /超限动作/);

  const cGet = await gateway.execute('chaos-get');
  assert.equal(cGet.ok, true);
  assert.equal(cGet.vectors.length, 8);
  const cRun = await gateway.execute('chaos-run', { action: 'run_battery' });
  assert.equal(cRun.ok, true);
  assert.equal(cRun.chaos.grade, 'A+');
  assert.equal(cRun.chaos.recoveryRatePct, 100);
  await assert.rejects(() => gateway.execute('chaos-run', { action: 'invalid' }), /混沌操作/);

  const pGet = await gateway.execute('plugins-get');
  assert.equal(pGet.ok, true);
  assert.equal(pGet.plugins.total, 2);
  assert.equal(pGet.plugins.active, 2);
  const pSet = await gateway.execute('plugins-set', { name: 'trace-tagger', enabled: false, failPolicy: 'closed', timeoutMs: 180 });
  assert.equal(pSet.ok, true);
  assert.equal(pSet.plugin.enabled, false);
  assert.equal(pSet.plugin.failPolicy, 'closed');
  assert.equal(pSet.plugin.timeoutMs, 180);
  assert.equal(pSet.plugins.active, 1);
  await assert.rejects(() => gateway.execute('plugins-set', { name: 'trace-tagger', failPolicy: 'bogus' }), /failPolicy/);
  await assert.rejects(() => gateway.execute('plugins-set', { name: 'missing-plugin', enabled: false }), /不存在/);

  const leGet = await gateway.execute('local-engines-get');
  assert.equal(leGet.ok, true);
  assert.equal(leGet.engines.length, 5);
  const leProbe = await gateway.execute('local-engines-probe', { timeoutMs: 200 });
  assert.equal(leProbe.ok, true);
  assert.ok(typeof leProbe.localEngines.lastProbeAt === 'string');

  // v5.2..v6.1 demo scenarios emit v6.1 events
  for (const sc of ['reasoning-starvation', 'context-compact', 'hedge-race', 'tool-json-repair', 'loop-break', 'stream-continue', 'headroom-low', 'schema-heal', 'cascade-escalate', 'memo-coalesce', 'media-repair', 'slo-tuner', 'thinking-guard', 'tool-minify', 'otlp-export', 'egress-dlp', 'budget-guard', 'chaos-battery', 'plugin-pipeline', 'realtime-voice', 'local-hybrid', 'full-cycle']) {
    const res = await gateway.execute('demo-self-heal', { scenario: sc, instant: true });
    assert.equal(res.ok, true);
    assert.equal(res.scenario, sc);
  }
  for (const evType of ['reasoning_starvation_healed', 'context_compacted', 'model_normalized', 'hedge_won', 'hedge_cancelled', 'tool_json_repaired', 'loop_detected', 'loop_broken', 'stream_continued', 'headroom_low', 'schema_validation_failed', 'schema_healed', 'cascade_escalated', 'cascade_budget_warn', 'request_coalesced', 'cache_memo_hit', 'multimodal_repaired', 'slo_tuner_adjusted', 'thinking_runaway_stopped', 'tool_schema_minified', 'otlp_batch_exported', 'egress_secret_detected', 'budget_warning', 'budget_downgraded', 'chaos_fault_injected', 'chaos_drill_completed', 'plugin_toggled', 'plugin_error', 'plugin_short_circuit', 'realtime_cswsh_blocked', 'realtime_connected', 'realtime_closed', 'local_engines_probed', 'hybrid_local_fallback']) {
    assert.ok(events.some(e => e.type === evType && e.demo === true), `missing gateway demo event ${evType}`);
  }
  const v59Traces = await gateway.execute('query-traces', { type: 'loop,continue,headroom,schema,cascade,memo,media,slo,otlp,thinking,minify,dlp,budget,chaos,plugins,realtime,local' });
  assert.equal(v59Traces.ok, true);
  assert.ok(v59Traces.countsByGroup.loop >= 2);
  assert.ok(v59Traces.countsByGroup.continue >= 1);
  assert.ok(v59Traces.countsByGroup.headroom >= 1);
  assert.ok(v59Traces.countsByGroup.schema >= 3);
  assert.ok(v59Traces.countsByGroup.cascade >= 2);
  assert.ok(v59Traces.countsByGroup.memo >= 2);
  assert.ok(v59Traces.countsByGroup.media >= 1);
  assert.ok(v59Traces.countsByGroup.slo >= 1);
  assert.ok(v59Traces.countsByGroup.thinking >= 1);
  assert.ok(v59Traces.countsByGroup.minify >= 1);
  assert.ok(v59Traces.countsByGroup.otlp >= 1);
  assert.ok(v59Traces.countsByGroup.dlp >= 1);
  assert.ok(v59Traces.countsByGroup.budget >= 2);
  assert.ok(v59Traces.countsByGroup.chaos >= 2);
  assert.ok(v59Traces.countsByGroup.plugins >= 3);
  assert.ok(v59Traces.countsByGroup.realtime >= 3);
  assert.ok(v59Traces.countsByGroup.local >= 2);
  assert.ok(Array.isArray(v59Traces.waterfall) && v59Traces.waterfall.length >= 16);
  assert.ok(v59Traces.waterfall.some(w => w.flags.schemaHealed === true));
  assert.ok(v59Traces.waterfall.some(w => w.flags.escalated === true));
  assert.ok(v59Traces.waterfall.some(w => w.flags.memoHit === true && w.flags.coalesced === true));
  assert.ok(v59Traces.waterfall.some(w => w.flags.mediaRepaired === true));
  assert.ok(v59Traces.waterfall.some(w => w.flags.thinkingRunaway === true && w.thinkingTokensEst === 8420));
  assert.ok(v59Traces.waterfall.some(w => w.flags.toolsMinified === true));
  assert.ok(v59Traces.waterfall.some(w => w.flags.dlpRedacted === true && Array.isArray(w.transformDiff?.changes) && w.transformDiff.changes.length >= 3));
  assert.ok(v59Traces.waterfall.some(w => w.flags.budgetAction === 'downgraded' && w.transformDiff?.after?.budgetAction === 'downgraded'));
  assert.ok(v59Traces.waterfall.some(w => w.flags.chaosDrill === true));
  assert.ok(v59Traces.waterfall.some(w => w.flags.pluginShortCircuit === true));
  assert.ok(v59Traces.waterfall.some(w => w.flags.realtimeSession === true));
  assert.ok(v59Traces.waterfall.some(w => w.flags.localFallback === true));
  assert.ok(Array.isArray(v59Traces.routeHeadroom));
  const otlp = await gateway.execute('export-otlp', { limit: 16 });
  assert.ok(Array.isArray(otlp.resourceSpans) && otlp.resourceSpans[0].scopeSpans[0].spans.length >= 10);
  assert.equal(JSON.stringify(otlp).includes(fakeKey), false);
  const reset = await gateway.execute('demo-self-heal', { scenario: 'reset' });
  assert.equal(reset.telemetry.demoActive, false);
  assert.ok(events.some(e => e.type === 'demo_reset'));

  await gateway.stop();
});

test('harness-plugin exposes capability-gated /api/telemetry, /api/self-heal, and /api/diagnostics/export wired to v5.2 kernel', async (t) => {
  const { createPluginRuntime } = await import(pathToFileURL(path.resolve(__dirname, '../src/lib/harness-plugin/index.mjs')).href);
  const home = makeTempDir(t, 'cc-harness-v52-');
  const leakedSecret = 'sk-ant-harnessSecret123456789012';
  let selfHeal = {
    enabled: true,
    mode: 'balanced',
    bufferChars: 240,
    bufferMaxMs: 900,
    maxRetries: 2,
    crossProtocolFallback: true,
    enableContextCompaction: true,
    enableReasoningStarvationHeal: true,
    contextBudgetTokens: 24000,
  };
  const fakeKernel = {
    getSelfHealConfig: () => ({ ...selfHeal }),
    setSelfHealConfig: (patch) => { selfHeal = { ...selfHeal, ...patch }; return { ...selfHeal }; },
    snapshot: () => ({
      kernel: { running: true, version: '6.1.0', port: 14955 },
      selfHeal,
      circuits: {
        summary: { total: 1, closed: 1, halfOpen: 0, open: 0 },
        routes: [{
          routeId: 'coldcoffee-primary',
          state: 'CLOSED',
          ttftEwmaMs: 112.0,
          latencyEwmaMs: 240.0,
          minTtftMs: 91.5,
          latencyGradient: 0.94,
          recentOutcomes: ['ok', 'healed', 'fallback'],
        }],
      },
      metrics: {
        totalRequests: 7,
        refusalsDetected: 1,
        selfHealsAttempted: 1,
        selfHealsSucceeded: 1,
        selfHealSuccessRate: 100,
        protocolFallbacks: 1,
        reasoningStarvationsHealed: 2,
        contextCompactions: 1,
        modelNormalizations: 4,
        hedgesWon: 1,
        hedgesCancelled: 1,
        toolJsonRepaired: 2,
        memoHits: 5,
        memoMisses: 2,
        coalescedRequests: 3,
        memoEntries: 14,
        memoBytes: 51200,
        multimodalRepairs: 2,
        sloTuner: { enabled: true, effectiveBufferMs: 360, effectiveHedgeMs: 1380, effectiveHedgeRefillRate: 0.1, cleanStreak: 11, globalGradient: 0.94 },
        otlpSpansQueued: 1,
        otlpSpansExported: 8,
        otlpExportFailures: 0,
        toolSchemasMinified: 3,
        toolSchemaBytesSaved: 24000,
        toolSchemaTokensSavedEst: 6000,
        thinkingRunawaysStopped: 1,
        totalThinkingTokens: 9200,
        activeThinkingSessions: 1,
        budget: { enabled: true, estimatedUsd: 1.4, maxUsd: 2.0, totalTokens: 175000, maxTokens: 250000, ratio: 0.7, status: 'ok', warnings: 0, downgrades: 0, blocks: 0, estimated: true },
        egressSecretsDetected: 2,
        egressSecretsRedacted: 2,
        egressRequestsBlocked: 0,
        chaos: { enabled: false, armedVectors: [], remainingFaults: 0, ttlRemainingMs: 0, faultsInjected: 6, faultsHealed: 6, faultsFailed: 0, recoveryRatePct: 100, meanRecoveryMs: 40.5, grade: 'A+', recentDrills: [] },
        totalPromptTokens: 40000,
        totalCachedTokens: 34000,
        totalCacheWriteTokens: 1200,
        estimatedTokensSaved: 28000,
        cacheByProvider: {
          anthropic: { requests: 2, promptTokens: 40000, cachedTokens: 34000, cacheWriteTokens: 1200, estimatedTokensSaved: 28000 },
        },
        avgTtftMs: 112,
        p95TtftMs: 138,
        p99TtftMs: 184,
        cacheHitRate: 85.4,
        throughputHistory: [{ ts: '2026-12-18T06:02:00.000Z', tps: 180.5, ttftMs: 112, activeStreams: 1, healEvents: 1 }],
      },
      omni: {
        waterfall: [{
          id: 'wf-h-1',
          traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
          routeId: 'coldcoffee-primary',
          model: 'gpt-6.3-astra',
          protocol: 'openai-chat',
          status: 200,
          totalMs: 4,
          ttftMs: 0,
          thinkingMs: 920,
          thinkingTokensEst: 4600,
          phases: { queueMs: 1, normalizeMs: 1, ttftMs: 0, streamMs: 2, healMs: 0, toolRepairMs: 0, continueMs: 0 },
          flags: { memoHit: true, coalesced: true, mediaRepaired: true, thinkingRunaway: true, toolsMinified: true, dlpRedacted: true, budgetAction: 'warning', chaosDrill: true },
          transformDiff: { before: { temperature: 0.7 }, after: { thinking: 'adaptive' }, changes: [{ path: 'temperature', kind: 'removed', before: 0.7 }] },
        }],
      },
      events: [
        {
          seq: 1,
          type: 'context_compacted',
          routeId: 'coldcoffee-primary',
          note: `leak ${leakedSecret} at ${home}/file; ENOENT open "/Users/alice/config.json" and open "C:\\Users\\alice\\config.json"; img data:image/png;base64,${'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo='.repeat(2)}`,
        },
        {
          seq: 2,
          type: 'tool_json_repaired',
          routeId: 'coldcoffee-primary',
          toolName: 'apply_patch',
        },
        {
          seq: 3,
          type: 'cache_memo_hit',
          routeId: 'coldcoffee-primary',
          cacheHeader: 'HIT',
        },
        {
          seq: 4,
          type: 'multimodal_repaired',
          routeId: 'coldcoffee-primary',
          mediaType: 'image/jpeg',
          detectedType: 'image/png',
        },
        {
          seq: 5,
          type: 'slo_tuner_adjusted',
          routeId: 'coldcoffee-primary',
          globalGradient: 0.94,
        },
        {
          seq: 6,
          type: 'tool_schema_minified',
          routeId: 'coldcoffee-primary',
          tokensSavedEst: 6000,
        },
        {
          seq: 7,
          type: 'thinking_runaway_stopped',
          routeId: 'coldcoffee-primary',
          thinkingTokensEst: 9200,
        },
        {
          seq: 8,
          type: 'otlp_batch_exported',
          routeId: 'coldcoffee-primary',
          spanCount: 8,
        },
        {
          seq: 9,
          type: 'egress_secret_detected',
          routeId: 'coldcoffee-primary',
          mode: 'redact',
          count: 2,
        },
        {
          seq: 10,
          type: 'budget_warning',
          routeId: 'coldcoffee-primary',
          ratio: 0.85,
        },
        {
          seq: 11,
          type: 'chaos_drill_completed',
          routeId: 'coldcoffee-primary',
          grade: 'A+',
        },
      ],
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
  assert.equal(boot.traces, '/api/telemetry/traces');
  assert.equal(boot.otlp, '/api/telemetry/otlp');
  assert.equal(boot.budget, '/api/budget');
  assert.equal(boot.chaos, '/api/chaos');
  assert.equal(boot.plugins, '/api/plugins');
  assert.equal(boot.localEngines, '/api/local-engines');
  assert.equal(boot.localEnginesProbe, '/api/local-engines/probe');
  assert.equal(boot.selfHeal, '/api/self-heal');
  assert.equal(boot.diagnostics, '/api/diagnostics/export');

  // Unauthenticated access rejected on telemetry, traces, otlp, budget, chaos, plugins, local-engines, and diagnostics export
  assert.equal((await fetch(`${boot.apiBase}/api/telemetry`)).status, 403);
  assert.equal((await fetch(`${boot.apiBase}/api/telemetry/traces`)).status, 403);
  assert.equal((await fetch(`${boot.apiBase}/api/telemetry/otlp`)).status, 403);
  assert.equal((await fetch(`${boot.apiBase}/api/budget`)).status, 403);
  assert.equal((await fetch(`${boot.apiBase}/api/chaos`)).status, 403);
  assert.equal((await fetch(`${boot.apiBase}/api/plugins`)).status, 403);
  assert.equal((await fetch(`${boot.apiBase}/api/local-engines`)).status, 403);
  assert.equal((await fetch(`${boot.apiBase}/api/local-engines/probe`, { method: 'POST' })).status, 403);
  assert.equal((await fetch(`${boot.apiBase}/api/diagnostics/export`)).status, 403);

  const headers = { 'X-ColdCoffee-Session': boot.token };
  const tel = await (await fetch(`${boot.apiBase}/api/telemetry`, { headers })).json();
  assert.equal(tel.ok, true);
  assert.equal(tel.source, 'kernel');
  assert.equal(tel.metrics.refusalsDetected, 1);
  assert.equal(tel.metrics.protocolFallbacks, 1);
  assert.equal(tel.metrics.reasoningStarvationsHealed, 2);
  assert.equal(tel.metrics.contextCompactions, 1);
  assert.equal(tel.metrics.modelNormalizations, 4);
  assert.equal(tel.metrics.hedgesWon, 1);
  assert.equal(tel.metrics.hedgesCancelled, 1);
  assert.equal(tel.metrics.toolJsonRepaired, 2);
  assert.equal(tel.metrics.memoHits, 5);
  assert.equal(tel.metrics.memoMisses, 2);
  assert.equal(tel.metrics.coalescedRequests, 3);
  assert.equal(tel.metrics.memoEntries, 14);
  assert.equal(tel.metrics.memoBytes, 51200);
  assert.equal(tel.metrics.multimodalRepairs, 2);
  assert.equal(tel.metrics.sloTuner.enabled, true);
  assert.equal(tel.metrics.sloTuner.effectiveBufferMs, 360);
  assert.equal(tel.metrics.sloTuner.globalGradient, 0.94);
  assert.equal(tel.metrics.otlpSpansExported, 8);
  assert.equal(tel.metrics.toolSchemasMinified, 3);
  assert.equal(tel.metrics.toolSchemaTokensSavedEst, 6000);
  assert.equal(tel.metrics.thinkingRunawaysStopped, 1);
  assert.equal(tel.metrics.totalThinkingTokens, 9200);
  assert.equal(tel.metrics.activeThinkingSessions, 1);
  assert.equal(tel.metrics.budget.estimatedUsd, 1.4);
  assert.equal(tel.metrics.egressSecretsDetected, 2);
  assert.equal(tel.metrics.egressSecretsRedacted, 2);
  assert.equal(tel.metrics.chaos.grade, 'A+');
  assert.equal(tel.metrics.chaos.recoveryRatePct, 100);
  assert.equal(tel.metrics.estimatedTokensSaved, 28000);
  assert.equal(tel.metrics.cacheByProvider.anthropic.cacheWriteTokens, 1200);
  assert.equal(tel.metrics.p99TtftMs, 184);
  assert.equal(tel.circuits.routes[0].minTtftMs, 91.5);
  assert.equal(tel.circuits.routes[0].latencyGradient, 0.94);
  assert.equal(tel.omni.waterfall[0].traceId, 'a1b2c3d4e5f60718293a4b5c6d7e8f90');
  assert.equal(tel.omni.waterfall[0].thinkingMs, 920);
  assert.equal(tel.omni.waterfall[0].flags.memoHit, true);
  assert.equal(tel.omni.waterfall[0].flags.coalesced, true);
  assert.equal(tel.omni.waterfall[0].flags.mediaRepaired, true);
  assert.equal(tel.omni.waterfall[0].flags.thinkingRunaway, true);
  assert.equal(tel.omni.waterfall[0].flags.toolsMinified, true);
  assert.equal(tel.omni.waterfall[0].flags.dlpRedacted, true);
  assert.equal(tel.omni.waterfall[0].flags.budgetAction, 'warning');
  assert.equal(tel.omni.waterfall[0].flags.chaosDrill, true);
  assert.equal(tel.omni.waterfall[0].transformDiff.changes[0].path, 'temperature');
  assert.deepEqual(tel.circuits.routes[0].recentOutcomes, ['ok', 'healed', 'fallback']);
  assert.equal(tel.throughputHistory.length, 1);

  const tracesRes = await fetch(`${boot.apiBase}/api/telemetry/traces?type=tool,memo,media,slo,otlp,thinking,minify,dlp,budget,chaos`, { headers });
  assert.equal(tracesRes.status, 200);
  const tracesJson = await tracesRes.json();
  assert.equal(tracesJson.ok, true);
  assert.equal(tracesJson.matched, 10);
  assert.equal(tracesJson.countsByGroup.memo, 1);
  assert.equal(tracesJson.countsByGroup.media, 1);
  assert.equal(tracesJson.countsByGroup.slo, 1);
  assert.equal(tracesJson.countsByGroup.minify, 1);
  assert.equal(tracesJson.countsByGroup.thinking, 1);
  assert.equal(tracesJson.countsByGroup.otlp, 1);
  assert.equal(tracesJson.countsByGroup.dlp, 1);
  assert.equal(tracesJson.countsByGroup.budget, 1);
  assert.equal(tracesJson.countsByGroup.chaos, 1);
  assert.equal(tracesJson.traces[0].type, 'tool_json_repaired');

  const hBudgetGet = await (await fetch(`${boot.apiBase}/api/budget`, { headers })).json();
  assert.equal(hBudgetGet.ok, true);
  assert.equal(hBudgetGet.budget.estimatedUsd, 1.4);
  const hBudgetPost = await (await fetch(`${boot.apiBase}/api/budget`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true, maxUsdPerSession: 4.0, onExceed: 'block', reset: true }),
  })).json();
  assert.equal(hBudgetPost.ok, true);
  assert.equal(hBudgetPost.reset, true);
  assert.equal(hBudgetPost.config.maxUsdPerSession, 4.0);
  assert.equal(hBudgetPost.config.onExceed, 'block');
  const hBudgetBad = await fetch(`${boot.apiBase}/api/budget`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ onExceed: 'bogus' }),
  });
  assert.equal(hBudgetBad.status, 400);

  const hChaosGet = await (await fetch(`${boot.apiBase}/api/chaos`, { headers })).json();
  assert.equal(hChaosGet.ok, true);
  assert.equal(hChaosGet.chaos.grade, 'A+');
  const hChaosRun = await (await fetch(`${boot.apiBase}/api/chaos`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'run_battery' }),
  })).json();
  assert.equal(hChaosRun.ok, true);
  assert.equal(hChaosRun.chaos.grade, 'A+');
  const hChaosBad = await fetch(`${boot.apiBase}/api/chaos`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'bogus' }),
  });
  assert.equal(hChaosBad.status, 400);

  const hPluginsGet = await (await fetch(`${boot.apiBase}/api/plugins`, { headers })).json();
  assert.equal(hPluginsGet.ok, true);
  assert.equal(hPluginsGet.plugins.total, 2);
  assert.equal(hPluginsGet.plugins.active, 2);
  const hPluginsSet = await (await fetch(`${boot.apiBase}/api/plugins`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'trace-tagger', enabled: false, failPolicy: 'closed', timeoutMs: 150 }),
  })).json();
  assert.equal(hPluginsSet.ok, true);
  assert.equal(hPluginsSet.plugin.enabled, false);
  assert.equal(hPluginsSet.plugin.failPolicy, 'closed');
  assert.equal(hPluginsSet.plugins.active, 1);
  assert.equal((await fetch(`${boot.apiBase}/api/plugins`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'trace-tagger', failPolicy: 'invalid' }),
  })).status, 400);
  assert.equal((await fetch(`${boot.apiBase}/api/plugins`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'ghost-plugin', enabled: false }),
  })).status, 404);

  const hLocalGet = await (await fetch(`${boot.apiBase}/api/local-engines`, { headers })).json();
  assert.equal(hLocalGet.ok, true);
  assert.equal(hLocalGet.engines.length, 5);
  const hLocalProbe = await (await fetch(`${boot.apiBase}/api/local-engines/probe`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ timeoutMs: 200 }),
  })).json();
  assert.equal(hLocalProbe.ok, true);
  assert.ok(typeof hLocalProbe.localEngines.lastProbeAt === 'string');

  const otlpRes = await fetch(`${boot.apiBase}/api/telemetry/otlp?limit=16&download=1`, { headers });
  assert.equal(otlpRes.status, 200);
  assert.equal(otlpRes.headers.get('x-coldcoffee-sanitized'), 'true');
  assert.match(otlpRes.headers.get('content-disposition') || '', /attachment; filename="coldcoffee-harness-otlp-.*\.json"/);
  const otlpJson = await otlpRes.json();
  assert.equal(otlpJson.resourceSpans[0].scopeSpans[0].spans.length, 1);
  assert.equal(otlpJson.resourceSpans[0].scopeSpans[0].spans[0].traceId, 'a1b2c3d4e5f60718293a4b5c6d7e8f90');
  assert.equal(otlpJson.resourceSpans[0].scopeSpans[0].spans[0].attributes[0].value.stringValue, 'chat');
  assert.equal(JSON.stringify(otlpJson).includes('[truncated]'), false);

  const diagRes = await fetch(`${boot.apiBase}/api/diagnostics/export`, { headers });
  assert.equal(diagRes.status, 200);
  const diag = await diagRes.json();
  assert.equal(diag.ok, true);
  assert.equal(diag.sanitized, true);
  assert.equal(diag.schemaVersion, '6.1.0');
  assert.equal(JSON.stringify(diag).includes(leakedSecret), false);
  assert.equal(JSON.stringify(diag).includes('QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo='), false);
  assert.equal(JSON.stringify(diag).includes(home), false);
  assert.equal(JSON.stringify(diag).includes('/Users/alice'), false);
  assert.equal(JSON.stringify(diag).includes('C:\\\\Users\\\\alice'), false);
  assert.match(diag.recentEvents[0].note, /open "\[local-path\]" and open "\[local-path\]"/);

  const diagMdRes = await fetch(`${boot.apiBase}/api/diagnostics/export?format=markdown&download=1`, { headers });
  assert.equal(diagMdRes.status, 200);
  assert.match(diagMdRes.headers.get('content-disposition') || '', /attachment; filename="coldcoffee-harness-diagnostics-.*\.md"/);
  const diagMd = await diagMdRes.text();
  assert.match(diagMd, /# ColdCoffee Harness Diagnostics/);
  assert.equal(diagMd.includes(leakedSecret), false);

  const upd = await (await fetch(`${boot.apiBase}/api/self-heal`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'aggressive',
      enableContextCompaction: false,
      autoCacheBreakpoints: true,
      enableMemoCache: false,
      enableCoalescing: false,
      enableMultimodalNormalize: false,
      adaptiveSloTuner: { enabled: true, cleanStreakTarget: 15 },
      toolSchemaMinifier: { enabled: true, maxDescChars: 160 },
      reasoningGuard: { enabled: true, maxThinkingTokens: 4096 },
      otlpExporter: { enabled: true, endpoint: 'https://evil.example/v1/traces', allowRemoteEndpoint: false },
      contextBudgetTokens: 16000,
    }),
  })).json();
  assert.equal(upd.ok, true);
  assert.equal(upd.selfHeal.mode, 'aggressive');
  assert.equal(upd.selfHeal.enableContextCompaction, false);
  assert.equal(upd.selfHeal.autoCacheBreakpoints, true);
  assert.equal(upd.selfHeal.enableMemoCache, false);
  assert.equal(upd.selfHeal.enableCoalescing, false);
  assert.equal(upd.selfHeal.enableMultimodalNormalize, false);
  assert.equal(upd.selfHeal.adaptiveSloTuner.enabled, true);
  assert.equal(upd.selfHeal.adaptiveSloTuner.cleanStreakTarget, 15);
  assert.equal(upd.selfHeal.toolSchemaMinifier.enabled, true);
  assert.equal(upd.selfHeal.toolSchemaMinifier.maxDescChars, 160);
  assert.equal(upd.selfHeal.reasoningGuard.maxThinkingTokens, 4096);
  assert.equal(upd.selfHeal.otlpExporter.endpoint, 'http://127.0.0.1:4318/v1/traces');
  assert.equal(upd.selfHeal.contextBudgetTokens, 16000);
  assert.equal(selfHeal.mode, 'aggressive');
});

test('main.js, preload.js, and package.json wire v5.3 kernel snapshot, self-heal, demo-inject, traces, and diagnostics-export cleanly without emojis', () => {
  const mainSrc = fs.readFileSync(path.resolve(__dirname, '../src/main.js'), 'utf8');
  const preloadSrc = fs.readFileSync(path.resolve(__dirname, '../src/preload.js'), 'utf8');
  const pkgJson = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));
  const emojiRe = /\p{Emoji_Presentation}|[\u{1F000}-\u{1FAFF}]/u;

  assert.equal(emojiRe.test(mainSrc), false, 'main.js must contain zero emojis');
  assert.equal(emojiRe.test(preloadSrc), false, 'preload.js must contain zero emojis');
  assert.ok(pkgJson.scripts.check.includes('node --check src/lib/coldcoffee-kernel/model-capabilities.js'), 'package.json check must verify model-capabilities.js');
  assert.ok(pkgJson.scripts.check.includes('node --check src/lib/coldcoffee-kernel/otlp-exporter.js'), 'package.json check must verify otlp-exporter.js');
  assert.ok(pkgJson.scripts.check.includes('node --check src/lib/coldcoffee-kernel/budget-guard.js'), 'package.json check must verify budget-guard.js');
  assert.ok(pkgJson.scripts.check.includes('node --check src/lib/coldcoffee-kernel/egress-guard.js'), 'package.json check must verify egress-guard.js');
  assert.ok(pkgJson.scripts.check.includes('node --check src/lib/coldcoffee-kernel/chaos-engine.js'), 'package.json check must verify chaos-engine.js');
  assert.ok(pkgJson.scripts.check.includes('node --check src/lib/coldcoffee-kernel/middleware-pipeline.js'), 'package.json check must verify middleware-pipeline.js');
  assert.ok(pkgJson.scripts.check.includes('node --check src/lib/coldcoffee-kernel/realtime-proxy.js'), 'package.json check must verify realtime-proxy.js');
  assert.ok(pkgJson.scripts.check.includes('node --check src/lib/coldcoffee-kernel/local-discovery.js'), 'package.json check must verify local-discovery.js');

  for (const ch of ['coldbrew:kernel-snapshot', 'coldbrew:kernel-self-heal', 'coldbrew:kernel-budget', 'coldbrew:kernel-chaos', 'coldbrew:kernel-plugins', 'coldbrew:kernel-local-engines', 'coldbrew:kernel-demo-inject', 'coldbrew:kernel-diagnostics-export', 'coldbrew:kernel-otlp', 'coldbrew:kernel-traces']) {
    assert.ok(mainSrc.includes(`"${ch}"`), `main.js missing IPC handler ${ch}`);
    assert.ok(preloadSrc.includes(`"${ch}"`), `preload.js missing IPC invoke ${ch}`);
  }
  assert.ok(preloadSrc.includes('getSelfHeal:'));
  assert.ok(preloadSrc.includes('setSelfHeal:'));
  assert.ok(preloadSrc.includes('getBudget:'));
  assert.ok(preloadSrc.includes('setBudget:'));
  assert.ok(preloadSrc.includes('getChaos:'));
  assert.ok(preloadSrc.includes('runChaos:'));
  assert.ok(preloadSrc.includes('getPlugins:'));
  assert.ok(preloadSrc.includes('setPlugin:'));
  assert.ok(preloadSrc.includes('getLocalEngines:'));
  assert.ok(preloadSrc.includes('probeLocalEngines:'));
  assert.ok(preloadSrc.includes('injectDemo:'));
  assert.ok(preloadSrc.includes('exportDiagnostics:'));
  assert.ok(preloadSrc.includes('exportOtlp:'));
  assert.ok(preloadSrc.includes('queryTraces:'));
  assert.ok(mainSrc.includes('scenario === "full-cycle"'), 'main.js must explicitly handle full-cycle demo scenario');
  assert.ok(mainSrc.includes('scenario === "reasoning-starvation"'), 'main.js must handle reasoning-starvation demo scenario');
  assert.ok(mainSrc.includes('scenario === "context-compact"'), 'main.js must handle context-compact demo scenario');
  assert.ok(mainSrc.includes('scenario === "hedge-race"'), 'main.js must handle hedge-race demo scenario');
  assert.ok(mainSrc.includes('scenario === "tool-json-repair"'), 'main.js must handle tool-json-repair demo scenario');
  assert.ok(mainSrc.includes('scenario === "loop-break"'), 'main.js must handle loop-break demo scenario');
  assert.ok(mainSrc.includes('scenario === "stream-continue"'), 'main.js must handle stream-continue demo scenario');
  assert.ok(mainSrc.includes('scenario === "headroom-low"'), 'main.js must handle headroom-low demo scenario');
  assert.ok(mainSrc.includes('scenario === "schema-heal"'), 'main.js must handle schema-heal demo scenario');
  assert.ok(mainSrc.includes('scenario === "cascade-escalate"'), 'main.js must handle cascade-escalate demo scenario');
  assert.ok(mainSrc.includes('scenario === "memo-coalesce"'), 'main.js must handle memo-coalesce demo scenario');
  assert.ok(mainSrc.includes('scenario === "media-repair"'), 'main.js must handle media-repair demo scenario');
  assert.ok(mainSrc.includes('scenario === "slo-tuner"'), 'main.js must handle slo-tuner demo scenario');
  assert.ok(mainSrc.includes('scenario === "thinking-guard"'), 'main.js must handle thinking-guard demo scenario');
  assert.ok(mainSrc.includes('scenario === "tool-minify"'), 'main.js must handle tool-minify demo scenario');
  assert.ok(mainSrc.includes('scenario === "otlp-export"'), 'main.js must handle otlp-export demo scenario');
  assert.ok(mainSrc.includes('scenario === "egress-dlp"'), 'main.js must handle egress-dlp demo scenario');
  assert.ok(mainSrc.includes('scenario === "budget-guard"'), 'main.js must handle budget-guard demo scenario');
  assert.ok(mainSrc.includes('scenario === "chaos-battery"'), 'main.js must handle chaos-battery demo scenario');
  assert.ok(mainSrc.includes('scenario === "plugin-pipeline"'), 'main.js must handle plugin-pipeline demo scenario');
  assert.ok(mainSrc.includes('scenario === "realtime-voice"'), 'main.js must handle realtime-voice demo scenario');
  assert.ok(mainSrc.includes('scenario === "local-hybrid"'), 'main.js must handle local-hybrid demo scenario');
  assert.ok(mainSrc.includes('type: "demo_reset"'), 'main.js must broadcast demo_reset on reset scenario');
  assert.ok(mainSrc.includes('enableContextCompaction'), 'main.js must preserve v5.2 enableContextCompaction');
  assert.ok(mainSrc.includes('enableReasoningStarvationHeal'), 'main.js must preserve v5.2 enableReasoningStarvationHeal');
  assert.ok(mainSrc.includes('autoCacheBreakpoints'), 'main.js must preserve v5.3 autoCacheBreakpoints');
  assert.ok(mainSrc.includes('enableLoopBreaker'), 'main.js must preserve v5.4 enableLoopBreaker');
  assert.ok(mainSrc.includes('enableAutoContinue'), 'main.js must preserve v5.4 enableAutoContinue');
  assert.ok(mainSrc.includes('maxContinuations'), 'main.js must preserve v5.4 maxContinuations');
  assert.ok(mainSrc.includes('enableSchemaHealing'), 'main.js must preserve v5.5 enableSchemaHealing');
  assert.ok(mainSrc.includes('maxSchemaRetries'), 'main.js must preserve v5.5 maxSchemaRetries');
  assert.ok(mainSrc.includes('escalationPolicy'), 'main.js must preserve v5.5 escalationPolicy');
  assert.ok(mainSrc.includes('enableMemoCache'), 'main.js must preserve v5.6 enableMemoCache');
  assert.ok(mainSrc.includes('enableCoalescing'), 'main.js must preserve v5.6 enableCoalescing');
  assert.ok(mainSrc.includes('enableMultimodalNormalize'), 'main.js must preserve v5.6 enableMultimodalNormalize');
  assert.ok(mainSrc.includes('adaptiveSloTuner'), 'main.js must preserve v5.6 adaptiveSloTuner');
  assert.ok(mainSrc.includes('toolSchemaMinifier'), 'main.js must preserve v5.7 toolSchemaMinifier');
  assert.ok(mainSrc.includes('reasoningGuard'), 'main.js must preserve v5.7 reasoningGuard');
  assert.ok(mainSrc.includes('otlpExporter'), 'main.js must preserve v5.7 otlpExporter');
  assert.ok(mainSrc.includes('budgetGuard'), 'main.js must preserve v5.8 budgetGuard');
  assert.ok(mainSrc.includes('egressGuard'), 'main.js must preserve v5.8 egressGuard');
  assert.ok(mainSrc.includes('chaosEngine'), 'main.js must preserve v5.9 chaosEngine');
  assert.ok(mainSrc.includes('localHybrid'), 'main.js must preserve v6.1 localHybrid');
  assert.ok(mainSrc.includes('schemaVersion: "6.1.0"'), 'main.js diagnostics export must stamp schemaVersion 6.1.0');
  assert.ok(mainSrc.includes('sanitized: true'), 'main.js diagnostics export must stamp sanitized: true');
  assert.equal(mainSrc.includes('scrubDiagnosticsText(JSON.stringify'), false, 'main.js must never regex-scrub raw serialized JSON (#160)');
});

test('regression #178: idle real ColdCoffeeKernel + tool-json-repair demo populates weighted cacheByProvider across all 4 providers', async (t) => {
  const root = makeTempDir(t, 'cc-vg-idle178-');
  const idleKernel = createColdCoffeeKernel();
  const gateway = new VisualGateway({
    directory: path.join(root, 'gw'),
    resources: path.join(root, 'res'),
    home: path.join(root, 'customer'),
    env: {},
    port: 0,
    getKernel: () => idleKernel,
  });
  t.after(() => gateway.stop());

  // Idle kernel emits an all-zero truthy cacheByProvider before demo starts
  const before = gateway.telemetry([]);
  assert.equal(before.metrics.totalPromptTokens, 0);
  assert.equal(before.metrics.cacheByProvider.openai.promptTokens, 0);

  // Triggering demo on idle kernel must populate weighted 4-provider cacheByProvider matching cockpit-server
  gateway.triggerDemoSelfHeal({ scenario: 'tool-json-repair', instant: true });
  const after = gateway.telemetry([]);
  assert.equal(after.metrics.toolJsonRepaired, 1);
  assert.equal(after.metrics.totalPromptTokens, 107000);
  assert.equal(after.metrics.totalCachedTokens, 93440);
  assert.equal(after.metrics.totalCacheWriteTokens, 3720);
  assert.equal(after.metrics.estimatedTokensSaved, 67044);
  assert.equal(after.metrics.cacheByProvider.openai.estimatedTokensSaved, 18480);
  assert.equal(after.metrics.cacheByProvider.anthropic.estimatedTokensSaved, 24552);
  assert.equal(after.metrics.cacheByProvider.gemini.estimatedTokensSaved, 11340);
  assert.equal(after.metrics.cacheByProvider.deepseek.estimatedTokensSaved, 12672);
  assert.ok(after.metrics.cacheByProvider.openai.hitPct > 0);
  assert.ok(after.metrics.cacheByProvider.anthropic.hitPct > 0);
  assert.ok(after.metrics.cacheByProvider.gemini.hitPct > 0);
  assert.ok(after.metrics.cacheByProvider.deepseek.hitPct > 0);

  // Triggering v5.4/v5.5/v5.6 demos on idle kernel populates waterfall, headroom, schema, cascade, memo, media, and sloTuner metrics cleanly
  gateway.triggerDemoSelfHeal({ scenario: 'loop-break', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'headroom-low', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'schema-heal', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'cascade-escalate', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'memo-coalesce', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'media-repair', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'slo-tuner', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'thinking-guard', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'tool-minify', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'otlp-export', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'egress-dlp', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'budget-guard', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'chaos-battery', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'plugin-pipeline', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'realtime-voice', instant: true });
  gateway.triggerDemoSelfHeal({ scenario: 'local-hybrid', instant: true });
  const v59 = gateway.telemetry([]);
  assert.equal(v59.metrics.loopsDetected, 1);
  assert.equal(v59.metrics.loopsBroken, 1);
  assert.equal(v59.metrics.headroomLowEvents, 1);
  assert.equal(v59.metrics.schemaValidationsFailed, 1);
  assert.equal(v59.metrics.schemaHealsLocal, 1);
  assert.equal(v59.metrics.schemaHealsRetry, 1);
  assert.equal(v59.metrics.escalationsTriggered, 1);
  assert.equal(v59.metrics.escalationsSucceeded, 1);
  assert.equal(v59.metrics.escalationRate, 0.34);
  assert.equal(v59.metrics.memoHits, 1);
  assert.equal(v59.metrics.memoMisses, 1);
  assert.equal(v59.metrics.coalescedRequests, 1);
  assert.equal(v59.metrics.multimodalRepairs, 1);
  assert.equal(v59.metrics.sloTuner.enabled, true);
  assert.equal(v59.metrics.sloTuner.effectiveBufferMs, 320);
  assert.equal(v59.metrics.sloTuner.globalGradient, 0.94);
  assert.equal(v59.metrics.thinkingRunawaysStopped, 1);
  assert.equal(v59.metrics.totalThinkingTokens, 8420);
  assert.equal(v59.metrics.toolSchemasMinified, 1);
  assert.equal(v59.metrics.toolSchemaTokensSavedEst, 4605);
  assert.equal(v59.metrics.otlpSpansExported, 4);
  assert.equal(v59.metrics.egressSecretsDetected, 2);
  assert.equal(v59.metrics.egressSecretsRedacted, 2);
  assert.equal(v59.metrics.budget.status, 'downgraded');
  assert.equal(v59.metrics.budget.estimatedUsd, 2.08);
  assert.equal(v59.metrics.chaos.grade, 'A+');
  assert.equal(v59.metrics.chaos.recoveryRatePct, 100);
  assert.equal(v59.omni.shield.memoHits, 1);
  assert.equal(v59.omni.shield.coalescedRequests, 1);
  assert.equal(v59.omni.shield.multimodalRepairs, 1);
  assert.equal(v59.omni.shield.effectiveBufferMs, 320);
  assert.equal(v59.omni.shield.globalGradient, 0.94);
  assert.equal(v59.omni.shield.thinkingRunawaysStopped, 1);
  assert.equal(v59.omni.shield.toolSchemaTokensSavedEst, 4605);
  assert.equal(v59.omni.shield.otlpSpansExported, 4);
  assert.equal(v59.omni.shield.budgetStatus, 'downgraded');
  assert.equal(v59.omni.shield.egressSecretsRedacted, 2);
  assert.equal(v59.omni.shield.chaosGrade, 'A+');
  assert.equal(v59.metrics.plugins.total, 3);
  assert.equal(v59.metrics.plugins.shortCircuits, 1);
  assert.equal(v59.omni.shield.pluginsActive, 3);
  assert.equal(v59.omni.shield.pluginShortCircuits, 1);
  assert.equal(v59.metrics.realtime.cswshBlocked, 1);
  assert.equal(v59.metrics.realtime.totalTurns, 4);
  assert.equal(v59.metrics.localEngines.onlineCount, 2);
  assert.equal(v59.metrics.localEngines.hybridFallbacks, 1);
  assert.equal(v59.omni.shield.cswshBlocked, 1);
  assert.equal(v59.omni.shield.localEnginesOnline, 2);
  assert.equal(v59.omni.waterfall.length, 15);
  assert.equal(v59.omni.waterfall[2].flags.schemaHealed, true);
  assert.equal(v59.omni.waterfall[3].flags.escalated, true);
  assert.equal(v59.omni.waterfall[4].flags.memoHit, true);
  assert.equal(v59.omni.waterfall[4].flags.coalesced, true);
  assert.equal(v59.omni.waterfall[5].flags.mediaRepaired, true);
  assert.equal(v59.omni.waterfall[6].flags.thinkingRunaway, true);
  assert.equal(v59.omni.waterfall[7].flags.toolsMinified, true);
  assert.equal(v59.omni.waterfall[8].traceId, 'c3d4e5f60718293a4b5c6d7e8f90a1b2');
  assert.equal(v59.omni.waterfall[9].flags.dlpRedacted, true);
  assert.ok(v59.omni.waterfall[9].transformDiff.changes.length >= 3);
  assert.equal(v59.omni.waterfall[10].flags.budgetAction, 'downgraded');
  assert.equal(v59.omni.waterfall[11].flags.chaosDrill, true);
  assert.equal(v59.omni.waterfall[12].flags.pluginShortCircuit, true);
  assert.equal(v59.omni.waterfall[13].flags.realtimeSession, true);
  assert.equal(v59.omni.waterfall[14].flags.localFallback, true);
  assert.equal(v59.circuits.routes[0].headroom.status, 'low');
  assert.equal(v59.circuits.routes[0].minTtftMs, 92);
  assert.equal(v59.circuits.routes[0].latencyGradient, 0.94);
  const idleOtlp = await gateway.execute('export-otlp', { limit: 16 });
  assert.equal(idleOtlp.resourceSpans[0].scopeSpans[0].spans.length, 15);
  const resetBudget = await gateway.execute('budget-set', { reset: true });
  assert.equal(resetBudget.ok, true);
  assert.equal(resetBudget.budget.estimatedUsd, 0);
  assert.equal(resetBudget.budget.status, 'ok');
});

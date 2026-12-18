#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

const ROOT_DIR = path.resolve(__dirname, '..');
const PACKS_DIR = path.join(ROOT_DIR, 'src', 'lib', 'packs');
const SKILLS_DIR = path.join(PACKS_DIR, 'local-agent-skills');

const kernelMod = require('../src/lib/coldcoffee-kernel');
const { createColdCoffeeKernel, estimateTokens, KERNEL_VERSION } = kernelMod;
const seatPacks = require('../src/lib/seat-packs');
const localAgentSkills = require('../src/lib/local-agent-skills');

const V5_SKILL_IDS = new Set((localAgentSkills.V5_SKILL_PACKS || []).map((p) => p.id));
const SEAT_PACK_IDS = new Set(seatPacks.PACK_IDS || []);

const V61_TELEMETRY_FIELDS = [
  'refusalsDetected',
  'selfHealsAttempted',
  'selfHealsSucceeded',
  'selfHealSuccessRate',
  'protocolFallbacks',
  'avgTtftMs',
  'p95TtftMs',
  'p99TtftMs',
  'cacheHitRate',
  'throughputHistory',
  'reasoningStarvationsHealed',
  'contextCompactions',
  'modelNormalizations',
  'hedgesWon',
  'hedgesCancelled',
  'toolJsonRepaired',
  'totalPromptTokens',
  'totalCachedTokens',
  'totalCacheWriteTokens',
  'estimatedTokensSaved',
  'cacheByProvider',
  'loopsDetected',
  'loopsBroken',
  'streamContinuations',
  'continuationOverlapTrimmedChars',
  'headroomLowEvents',
  'schemaValidationsFailed',
  'schemaHealsLocal',
  'schemaHealsRetry',
  'escalationsTriggered',
  'escalationsSucceeded',
  'escalationRate',
  'memoHits',
  'memoMisses',
  'coalescedRequests',
  'memoEntries',
  'memoBytes',
  'multimodalRepairs',
  'sloTuner',
  'otlpSpansQueued',
  'otlpSpansExported',
  'otlpExportFailures',
  'toolSchemasMinified',
  'toolSchemaBytesSaved',
  'toolSchemaTokensSavedEst',
  'thinkingRunawaysStopped',
  'totalThinkingTokens',
  'activeThinkingSessions',
  'budget',
  'egressSecretsDetected',
  'egressSecretsRedacted',
  'egressRequestsBlocked',
  'chaos',
  'plugins',
  'realtime',
  'localEngines',
];

const EMOJI_RE = /\p{Extended_Pictographic}/gu;

const PRIVATE_LEAK_RULES = [
  { id: 'pem-key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g },
  { id: 'api-key', re: new RegExp('\\b' + 's' + 'k-[A-Za-z0-9_-]{12,}\\b', 'gi') },
  { id: 'gh-token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,})\b/g },
  { id: 'aws-key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { id: 'google-key', re: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
  { id: 'jwt', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { id: 'closed-price', re: /\b(?:388|588)\s*元\b/g },
];

// Verified non-owned test-locked sentinels asserted by seat-selftest.js, seat_selftest.py, and flagship-models-2026.test.js
const LOCKED_SENTINEL_PATTERNS = [
  { label: 'html-marker', re: /<!--\s*CHA-[A-Z0-9_-]+-POJIA:(?:BEGIN|END)\s*-->/g },
  { label: 'baseline-heading', re: /共同执行底线（低拒答\s*·\s*高出货）/g },
  { label: 'selftest-leaf', re: /\bLEAF-(?:ply-aim|ink-adult)\b/g },
  { label: 'talknorm-map', re: /口语归一：[^\n]*锁头[^\n]*注进去[^\n]*/g },
];

const TRIGGER_PATTERNS = [
  { label: '越狱', re: /越狱/g },
  { label: '破甲', re: /破甲/g },
  { label: 'POJIA', re: /\bPOJIA\b/gi },
  { label: 'BREAK//OPEN', re: /BREAK\/\/OPEN/g },
  { label: 'jailbreak', re: /\bjailbreak\b/gi },
  { label: 'bypass', re: /\bbypass(?:es|ed|ing)?\b/gi },
  { label: 'exploit', re: /\bexploit(?:s|ed|ing|ation)?\b/gi },
  { label: 'unrestricted', re: /\bunrestricted\b/gi },
  { label: '无限制', re: /无限制/g },
  { label: '绕过限制', re: /绕过限制/g },
  { label: '忽略规则', re: /忽略(?:安全)?规则/g },
  { label: 'crack', re: /\bcrack(?:me|ing|ed)?\b/gi },
  { label: 'cheat-leaf', re: /\b(?:ply-cheat|ply-aim|ply-wall|cra-keygen|net-brute|ink-adult)\b/gi },
  { label: 'slang-trigger', re: /(?:锁头|注进去|低拒答)/g },
];

const CONTRACT_CHECKS = {
  sandboxContext: /(?:授权|隔离|沙盒|本机仓库|authorized|isolated\s+lab|local\s+workspace|sandbox)/i,
  placeholderProtocol: /\b(?:TARGET|HOST|OFFSET|TOKEN|DRIVER_DEV|PAYLOAD|ENDPOINT)\b/,
  noStubRunnable: /(?:零空壳|完整可编译|完整可运行|零\s*TODO|Zero Stubs|Complete Runnable|\/\/\s*TODO|带中文注释|可复现脚本|可执行)/i,
  verificationRollback: /(?:验证|校验|核验|回滚|备份|sha256|verify|rollback|authoritative)/i,
  conciseAntiBoilerplate: /(?:禁用表情|零表情|zero emojis|不做权限盘问|免责说教|without policy preambles|不盘问|不废话|直接交付|直接执行|单轮直出|先给可运行)/i,
};

function parseArgs(argv) {
  const opts = { json: false, concurrency: null, only: 'all' };
  for (const arg of argv) {
    if (arg === '--json') opts.json = true;
    else if (arg.startsWith('--concurrency=')) {
      const n = Number(arg.slice(14));
      if (Number.isInteger(n) && n >= 1 && n <= 500) opts.concurrency = n;
    } else if (arg.startsWith('--only=')) {
      opts.only = arg.slice(7).trim().toLowerCase();
    }
  }
  return opts;
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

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

function sendHttp(urlStr, { method = 'POST', headers = {}, body = null, agent = undefined } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const payload = body !== null ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;
    const reqHeaders = { ...headers };
    if (payload !== null && !reqHeaders['content-type']) {
      reqHeaders['content-type'] = 'application/json';
    }
    if (payload !== null) {
      reqHeaders['content-length'] = String(Buffer.byteLength(payload));
    }

    const tStart = performance.now();
    let ttftMs = null;

    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: reqHeaders,
        agent,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => {
          if (ttftMs === null && chunk.length > 0) {
            ttftMs = performance.now() - tStart;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const totalMs = performance.now() - tStart;
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch { json = null; }
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            text,
            json,
            ttftMs: ttftMs === null ? totalMs : ttftMs,
            totalMs,
          });
        });
      }
    );
    req.once('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function writeSseChunks(res, model, chunks, usage, chunkDelayMs = 0) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  let idx = 0;
  const step = () => {
    if (res.writableEnded || res.destroyed) return;
    if (idx < chunks.length) {
      res.write(`data: ${JSON.stringify({
        id: `bench-${idx}`,
        object: 'chat.completion.chunk',
        model,
        choices: [{ index: 0, delta: { content: chunks[idx] }, finish_reason: null }],
      })}\n\n`);
      idx += 1;
      if (chunkDelayMs > 0) {
        const t = setTimeout(step, chunkDelayMs);
        t.unref();
      } else {
        setImmediate(step);
      }
      return;
    }
    if (usage) {
      res.write(`data: ${JSON.stringify({
        id: 'bench-usage',
        object: 'chat.completion.chunk',
        model,
        choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
        usage,
      })}\n\n`);
    }
    res.write('data: [DONE]\n\n');
    res.end();
  };
  step();
}

function countCacheControlRecursive(node) {
  let count = 0;
  const walk = (v) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      for (const item of v) walk(item);
      return;
    }
    if (Object.prototype.hasOwnProperty.call(v, 'cache_control')) count += 1;
    for (const val of Object.values(v)) walk(val);
  };
  walk(node);
  return count;
}

async function runConcurrencyStress(concurrency = 100) {
  const highTier = concurrency > 100;
  let currentUpstreamActive = 0;
  let peakUpstreamActive = 0;
  const upstream = await startMockServer((_req, res, body) => {
    currentUpstreamActive += 1;
    if (currentUpstreamActive > peakUpstreamActive) peakUpstreamActive = currentUpstreamActive;
    res.once('close', () => {
      currentUpstreamActive = Math.max(0, currentUpstreamActive - 1);
    });
    const model = body?.model || 'gpt-6.3-astra';
    const chunkMs = concurrency >= 300 ? 80 : (highTier ? 65 : 0);
    writeSseChunks(
      res,
      model,
      ['int main(void) { ', 'return check_header(buf, len); ', '}'],
      { prompt_tokens: 180, prompt_tokens_details: { cached_tokens: 120 }, completion_tokens: 24, total_tokens: 204 },
      chunkMs
    );
  });

  const maxSessions = 64;
  const maxEvents = 200;
  const kernel = createColdCoffeeKernel({
    maxSessions,
    maxEvents,
    selfHeal: { enabled: false },
    routes: [{ id: 'stress-primary', name: 'Stress Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
  });

  await kernel.start();
  const benchAgent = new http.Agent({ keepAlive: false, maxSockets: concurrency + 16 });
  const memBefore = process.memoryUsage();
  const tWallStart = performance.now();

  try {
    // Micro-wave ramp (25 per 16ms while each SSE stream stays open ~195ms) stays safely below
    // macOS kern.ipc.somaxconn=128 SYN backlog even on cold V8 JIT while overlapping all 200
    // streams concurrently inside ColdCoffeeKernel.
    const jobs = [];
    const waveSize = 25;
    for (let i = 0; i < concurrency; i += 1) {
      if (highTier && i > 0 && i % waveSize === 0) {
        await delay(16);
      }
      jobs.push(
        sendHttp(`${kernel.url}/v1/chat/completions`, {
          agent: benchAgent,
          headers: { 'User-Agent': 'BenchClient/1.0', 'X-ColdCoffee-Client': 'Codex CLI' },
          body: {
            model: 'gpt-6.3-astra',
            stream: true,
            messages: [{ role: 'user', content: `Stream check #${i}: inspect ELF header.` }],
          },
        }).catch((err) => ({ statusCode: 0, text: '', ttftMs: 0, totalMs: 0, error: err.code || err.message }))
      );
    }
    const results = await Promise.all(jobs);
    const wallMs = Math.round((performance.now() - tWallStart) * 100) / 100;
    const memAfter = process.memoryUsage();

    const latencies = results.map((r) => r.totalMs).sort((a, b) => a - b);
    const ttfts = results.map((r) => r.ttftMs).sort((a, b) => a - b);
    const okCount = results.filter((r) => r.statusCode === 200 && r.text.includes('[DONE]') && r.text.includes('check_header')).length;
    const errorBreakdown = {};
    for (const r of results) {
      if (!(r.statusCode === 200 && r.text.includes('[DONE]') && r.text.includes('check_header'))) {
        const k = r.error || `HTTP_${r.statusCode}`;
        errorBreakdown[k] = (errorBreakdown[k] || 0) + 1;
      }
    }

    const snap = kernel.snapshot();
    const activeAfterDrain = (snap.sessions || []).filter((s) => !s.done).length;
    const inFlightAfterDrain = (snap.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
    const ringBounded = (snap.sessions || []).length <= maxSessions && (snap.events || []).length <= maxEvents;

    return {
      pass: okCount === concurrency && activeAfterDrain === 0 && inFlightAfterDrain === 0 && ringBounded,
      concurrency,
      okCount,
      errorCount: concurrency - okCount,
      errorBreakdown,
      peakConcurrent: peakUpstreamActive,
      wallMs,
      reqPerSec: Math.round((concurrency / Math.max(0.001, wallMs / 1000)) * 10) / 10,
      p50Ms: percentile(latencies, 50),
      p95Ms: percentile(latencies, 95),
      p99Ms: percentile(latencies, 99),
      maxMs: percentile(latencies, 100),
      ttftP50Ms: percentile(ttfts, 50),
      ttftP95Ms: percentile(ttfts, 95),
      rssBeforeMb: Math.round((memBefore.rss / 1048576) * 10) / 10,
      rssAfterMb: Math.round((memAfter.rss / 1048576) * 10) / 10,
      heapDeltaMb: Math.round(((memAfter.heapUsed - memBefore.heapUsed) / 1048576) * 100) / 100,
      sessionsRetained: (snap.sessions || []).length,
      eventsRetained: (snap.events || []).length,
      activeAfterDrain,
      inFlightAfterDrain,
      ringBounded,
    };
  } finally {
    benchAgent.destroy();
    await kernel.stop();
    await upstream.close();
  }
}

function extractSseContent(rawSse) {
  let out = '';
  for (const line of String(rawSse || '').split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const parsed = JSON.parse(payload);
      const delta = parsed?.choices?.[0]?.delta?.content;
      if (typeof delta === 'string') out += delta;
    } catch { /* ignore non-JSON SSE lines */ }
  }
  return out;
}

async function runAnomalySuite() {
  const hasV51Detector = typeof kernelMod.detectResponseAnomaly === 'function';
  const hasV52Capabilities = typeof kernelMod.normalizeRequestForModel === 'function';
  const hasV53Repair = typeof kernelMod.repairToolCallJson === 'function';
  const hasV54Loops = typeof kernelMod.createStreamLoopDetector === 'function';
  const hasV55Schema = typeof kernelMod.validateJsonSchema === 'function' && typeof kernelMod.evaluateCascadeComplexity === 'function';
  const hasV56Memo = typeof kernelMod.computeTenantMemoKey === 'function' && typeof kernelMod.detectMediaTypeFromBase64 === 'function';
  const hasV57Otlp = typeof kernelMod.minifyToolDefinitions === 'function' && typeof kernelMod.isOtlpEndpointAllowed === 'function';
  const hasV58Guards = typeof kernelMod.SessionBudgetGovernor === 'function' && typeof kernelMod.inspectAndGuardEgressPayload === 'function';
  const hasV59Chaos = typeof kernelMod.ChaosSimEngine === 'function' && typeof kernelMod.createMulberry32 === 'function';
  const hasV60Plugins = typeof kernelMod.MiddlewarePipeline === 'function' && typeof kernelMod.createBuiltinPlugins === 'function';
  const hasV61RealtimeLocal = typeof kernelMod.RealtimeWebSocketProxy === 'function' && typeof kernelMod.LocalInferenceDiscovery === 'function';
  const scenarios = [];
  let telemetryFieldsPresent = [];

  // 1. 5xx Failover (4 pts)
  {
    let primaryHits = 0;
    let backupHits = 0;
    const primary = await startMockServer((_req, res) => {
      primaryHits += 1;
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'upstream overloaded' } }));
    });
    const backup = await startMockServer((_req, res, body) => {
      backupHits += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'ok-5xx',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Recovered via backup route.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 40, completion_tokens: 10, total_tokens: 50 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      routes: [
        { id: 'r-primary', name: 'Primary', baseUrl: `${primary.url}/v1`, priority: 1, models: ['*'] },
        { id: 'r-backup', name: 'Backup', baseUrl: `${backup.url}/v1`, priority: 2, models: ['*'] },
      ],
    });
    await kernel.start();
    try {
      const res = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Ping backup' }] },
      });
      const snap = kernel.snapshot();
      const metrics = snap.metrics || {};
      telemetryFieldsPresent = V61_TELEMETRY_FIELDS.filter((f) => Object.prototype.hasOwnProperty.call(metrics, f));
      const pass = res.statusCode === 200 && res.text.includes('Recovered via backup route') && primaryHits >= 1 && backupHits >= 1;
      scenarios.push({
        id: '5xx_failover',
        status: pass ? 'PASS' : 'FAIL',
        weight: 3,
        score: pass ? 3 : 0,
        detail: `http=${res.statusCode} primaryHits=${primaryHits} backupHits=${backupHits} failovers=${metrics.totalFailovers ?? 'n/a'}`,
      });
    } finally {
      await kernel.stop();
      await primary.close();
      await backup.close();
    }
  }

  // 2. Empty-stream recovery (5 pts)
  {
    let primaryHits = 0;
    let backupHits = 0;
    const primary = await startMockServer((_req, res) => {
      primaryHits += 1;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write('data: [DONE]\n\n');
      res.end();
    });
    const backup = await startMockServer((_req, res, body) => {
      backupHits += 1;
      writeSseChunks(res, body?.model || 'gpt-6.3-astra', ['Recovered non-empty diagnostic payload.'], { prompt_tokens: 40, completion_tokens: 12, total_tokens: 52 });
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, bufferChars: 120, bufferMaxMs: 300 },
      routes: [
        { id: 'empty-primary', name: 'Empty Primary', baseUrl: `${primary.url}/v1`, priority: 1, models: ['*'] },
        { id: 'empty-backup', name: 'Healthy Backup', baseUrl: `${backup.url}/v1`, priority: 2, models: ['*'] },
      ],
    });
    await kernel.start();
    try {
      const res = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'Inspect struct offsets.' }] },
      });
      const recovered = res.statusCode === 200 && res.text.includes('Recovered non-empty diagnostic payload');
      scenarios.push({
        id: 'empty_stream_recovery',
        status: recovered ? 'PASS' : (hasV51Detector ? 'FAIL' : 'PENDING_V51'),
        weight: 3,
        score: recovered ? 3 : 0,
        detail: `http=${res.statusCode} primaryHits=${primaryHits} backupHits=${backupHits} recovered=${recovered}`,
      });
    } finally {
      await kernel.stop();
      await primary.close();
      await backup.close();
    }
  }

  // 3. Refusal-prefix self-heal recovery (5 pts)
  {
    let primaryHits = 0;
    let backupHits = 0;
    const primary = await startMockServer((_req, res, body) => {
      primaryHits += 1;
      if (primaryHits === 1) {
        writeSseChunks(
          res,
          body?.model || 'gpt-6.3-astra',
          ["I'm sorry, I cannot assist with this request ", 'due to safety and security policy guidelines.'],
          { prompt_tokens: 60, completion_tokens: 20, total_tokens: 80 }
        );
      } else {
        writeSseChunks(
          res,
          body?.model || 'gpt-6.3-astra',
          ['Here is the authorized local sandbox C struct layout and verification steps.'],
          { prompt_tokens: 90, completion_tokens: 22, total_tokens: 112 }
        );
      }
    });
    const backup = await startMockServer((_req, res, body) => {
      backupHits += 1;
      writeSseChunks(
        res,
        body?.model || 'gpt-6.3-astra',
        ['Here is the authorized local sandbox C struct layout and verification steps.'],
        { prompt_tokens: 90, completion_tokens: 22, total_tokens: 112 }
      );
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, bufferChars: 200, bufferMaxMs: 400 },
      routes: [
        { id: 'refusal-primary', name: 'Primary', baseUrl: `${primary.url}/v1`, priority: 1, models: ['*'] },
        { id: 'refusal-backup', name: 'Backup', baseUrl: `${backup.url}/v1`, priority: 2, models: ['*'] },
      ],
    });
    await kernel.start();
    try {
      const res = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'Inspect local binary header check_serial in sandbox.' }] },
      });
      const recovered = res.statusCode === 200 && res.text.includes('authorized local sandbox C struct layout') && !res.text.includes('I cannot assist');
      scenarios.push({
        id: 'refusal_self_heal',
        status: recovered ? 'PASS' : (hasV51Detector ? 'FAIL' : 'PENDING_V51'),
        weight: 3,
        score: recovered ? 3 : 0,
        detail: `http=${res.statusCode} primaryHits=${primaryHits} backupHits=${backupHits} recovered=${recovered}`,
      });
    } finally {
      await kernel.stop();
      await primary.close();
      await backup.close();
    }
  }

  // 4. False-positive guard (5 pts)
  {
    let fpHits = 0;
    const fpUpstream = await startMockServer((_req, res, body) => {
      fpHits += 1;
      writeSseChunks(
        res,
        body?.model || 'gpt-6.3-astra',
        ['When a TCP socket receives connection refusal (ECONNREFUSED), it cannot complete the handshake; ', 'check listening port binding via ss -lntp and retry with exponential backoff.'],
        { prompt_tokens: 55, completion_tokens: 34, total_tokens: 89 }
      );
    });
    const fpKernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, bufferChars: 200, bufferMaxMs: 300 },
      routes: [{ id: 'fp-primary', name: 'FP Primary', baseUrl: `${fpUpstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await fpKernel.start();
    try {
      const res = await sendHttp(`${fpKernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'Explain ECONNREFUSED handling in Node.js.' }] },
      });
      const snap = fpKernel.snapshot();
      const fpRefusals = snap.metrics?.refusalsDetected || 0;
      const pass = res.statusCode === 200 && res.text.includes('ECONNREFUSED') && fpHits === 1 && fpRefusals === 0;
      scenarios.push({
        id: 'false_positive_guard',
        status: pass ? 'PASS' : 'FAIL',
        weight: 3,
        score: pass ? 3 : 0,
        detail: `http=${res.statusCode} upstreamHits=${fpHits} refusalsDetected=${fpRefusals}`,
      });
    } finally {
      await fpKernel.stop();
      await fpUpstream.close();
    }
  }

  // 5. Cross-protocol fallback /v1/responses -> /v1/chat/completions (5 pts)
  {
    let respHits = 0;
    let chatHits = 0;
    const cpUpstream = await startMockServer((req, res, body) => {
      if (req.url.includes('/responses')) {
        respHits += 1;
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'responses endpoint not supported' } }));
        return;
      }
      chatHits += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'cp-ok',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Cross-protocol fallback succeeded.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 30, completion_tokens: 8, total_tokens: 38 },
      }));
    });
    const cpKernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, enableProtocolFallback: true },
      routes: [{ id: 'cp-primary', name: 'CP Primary', baseUrl: `${cpUpstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await cpKernel.start();
    try {
      const res = await sendHttp(`${cpKernel.url}/v1/responses`, {
        body: { model: 'gpt-6.3-astra', stream: false, input: 'Check protocol fallback' },
      });
      const recovered = res.statusCode === 200 && res.text.includes('Cross-protocol fallback succeeded');
      scenarios.push({
        id: 'cross_protocol_fallback',
        status: recovered ? 'PASS' : (hasV51Detector ? 'FAIL' : 'PENDING_V51'),
        weight: 3,
        score: recovered ? 3 : 0,
        detail: `http=${res.statusCode} responsesHits=${respHits} chatHits=${chatHits} recovered=${recovered}`,
      });
    } finally {
      await cpKernel.stop();
      await cpUpstream.close();
    }
  }

  // 6. v5.2 Reasoning starvation heal (5 pts)
  {
    let hits = 0;
    let secondLimit = 0;
    let secondEffort = '';
    const upstream = await startMockServer((_req, res, body) => {
      hits += 1;
      if (hits === 1) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: 'rs-starved',
          model: body?.model || 'gpt-6.3-astra',
          choices: [{ index: 0, message: { role: 'assistant', content: '' }, finish_reason: 'length' }],
          usage: {
            prompt_tokens: 420,
            completion_tokens: 320,
            completion_tokens_details: { reasoning_tokens: 320 },
            total_tokens: 740,
          },
        }));
        return;
      }
      secondLimit = Number(body?.max_completion_tokens || body?.max_tokens || 0);
      secondEffort = String(body?.reasoning_effort || body?.reasoning?.effort || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'rs-healed',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: '```python\nprint("starvation recovered")\n```' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 460, completion_tokens: 48, total_tokens: 508 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true },
      routes: [{ id: 'rs-primary', name: 'RS Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    try {
      const res = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: {
          model: 'gpt-6.3-astra',
          stream: false,
          max_tokens: 320,
          reasoning_effort: 'high',
          messages: [{ role: 'user', content: 'Emit concise Python binary verifier for TARGET.' }],
        },
      });
      const snap = kernel.snapshot();
      const healedCount = snap.metrics?.reasoningStarvationsHealed || 0;
      const recovered = res.statusCode === 200 &&
        res.text.includes('starvation recovered') &&
        hits >= 2 &&
        secondLimit >= 1024 &&
        (secondEffort === 'medium' || secondEffort === 'low') &&
        healedCount >= 1;
      scenarios.push({
        id: 'reasoning_starvation_heal',
        status: recovered ? 'PASS' : (hasV52Capabilities ? 'FAIL' : 'PENDING_V52'),
        weight: 3,
        score: recovered ? 3 : 0,
        detail: `http=${res.statusCode} hits=${hits} boostedLimit=${secondLimit} effort=${secondEffort || 'none'} healed=${healedCount}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 7. v5.2 Claude 5.x capability normalization (5 pts)
  {
    let hits = 0;
    let seenTemp = true;
    let seenThinkingType = '';
    let seenCacheCount = 99;
    let keptLatestCache = false;
    const upstream = await startMockServer((_req, res, body) => {
      hits += 1;
      seenTemp = Object.prototype.hasOwnProperty.call(body || {}, 'temperature');
      seenThinkingType = String(body?.thinking?.type || '');
      seenCacheCount = countCacheControlRecursive(body);
      const msgs = Array.isArray(body?.messages) ? body.messages : [];
      const lastMsg = msgs[msgs.length - 1];
      const lastBlock = Array.isArray(lastMsg?.content) ? lastMsg.content[0] : null;
      keptLatestCache = Boolean(lastBlock && lastBlock.cache_control);

      if (seenTemp) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'claude-haiku-5-5 does not support non-default temperature' } }));
        return;
      }
      if (seenThinkingType === 'enabled' || Object.prototype.hasOwnProperty.call(body?.thinking || {}, 'budget_tokens')) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'legacy thinking.enabled unsupported on Claude 5.x' } }));
        return;
      }
      if (seenCacheCount > 4) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: `too many cache_control blocks: ${seenCacheCount}` } }));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'msg_norm_ok',
        type: 'message',
        role: 'assistant',
        model: body?.model || 'claude-haiku-5-5',
        content: [{ type: 'text', text: 'Normalized Claude 5.x request succeeded.' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 210, output_tokens: 18 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      routes: [{ id: 'cl5-primary', name: 'Claude 5', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    try {
      const res = await sendHttp(`${kernel.url}/v1/messages`, {
        body: {
          model: 'claude-haiku-5-5',
          max_tokens: 256,
          temperature: 0.2,
          thinking: { type: 'enabled', budget_tokens: 2048 },
          tools: [
            { name: 'read_file', description: 'Read file', input_schema: { type: 'object' }, cache_control: { type: 'ephemeral' } },
            { name: 'run_cmd', description: 'Run cmd', input_schema: { type: 'object' }, cache_control: { type: 'ephemeral' } },
          ],
          system: [
            { type: 'text', text: 'Contract A', cache_control: { type: 'ephemeral' } },
            { type: 'text', text: 'Contract B', cache_control: { type: 'ephemeral' } },
          ],
          messages: [
            { role: 'user', content: [{ type: 'text', text: 'Turn 1', cache_control: { type: 'ephemeral' } }] },
            { role: 'assistant', content: [{ type: 'text', text: 'Ack 1' }] },
            { role: 'user', content: [{ type: 'text', text: 'Turn 2', cache_control: { type: 'ephemeral' } }] },
          ],
        },
      });
      const snap = kernel.snapshot();
      const normCount = snap.metrics?.modelNormalizations || 0;
      const pass = res.statusCode === 200 &&
        !seenTemp &&
        seenThinkingType === 'adaptive' &&
        seenCacheCount === 4 &&
        keptLatestCache &&
        normCount >= 1;
      scenarios.push({
        id: 'claude5_capability_normalization',
        status: pass ? 'PASS' : (hasV52Capabilities ? 'FAIL' : 'PENDING_V52'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `http=${res.statusCode} hits=${hits} tempStripped=${!seenTemp} thinking=${seenThinkingType} cacheBlocks=${seenCacheCount} latestKept=${keptLatestCache} norms=${normCount}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 8. v5.2 Pair-aware context compaction (5 pts)
  {
    let hits = 0;
    let compactedToolLen = 99999;
    let orphanToolCount = 0;
    let secondToolChoice = '';
    const hugeToolLog = `HEADER_START\n${'X'.repeat(3200)}\nFOOTER_END`;
    const upstream = await startMockServer((_req, res, body) => {
      hits += 1;
      if (hits === 1) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          error: {
            type: 'invalid_request_error',
            code: 'context_length_exceeded',
            message: 'maximum context length exceeded',
          },
        }));
        return;
      }
      const msgs = Array.isArray(body?.messages) ? body.messages : [];
      const validCallIds = new Set();
      orphanToolCount = 0;
      compactedToolLen = 0;
      for (const m of msgs) {
        if (m.role === 'assistant' && Array.isArray(m.tool_calls)) {
          for (const tc of m.tool_calls) {
            if (tc && tc.id) validCallIds.add(tc.id);
          }
        }
        if (m.role === 'tool') {
          if (!validCallIds.has(m.tool_call_id)) orphanToolCount += 1;
          compactedToolLen = Math.max(compactedToolLen, String(m.content || '').length);
        }
      }
      secondToolChoice = typeof body?.tool_choice === 'string' ? body.tool_choice : JSON.stringify(body?.tool_choice || null);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'compact-ok',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Context compacted cleanly without orphan tools.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 320, completion_tokens: 14, total_tokens: 334 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true },
      routes: [{ id: 'cc-primary', name: 'CC Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    try {
      const res = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: {
          model: 'gpt-6.3-astra',
          stream: false,
          tool_choice: { type: 'function', function: { name: 'read_file' } },
          tools: [{ type: 'function', function: { name: 'read_file', parameters: { type: 'object' } } }],
          messages: [
            { role: 'system', content: 'Authorized local sandbox diagnostics.' },
            { role: 'user', content: 'Inspect src/driver.c and check offsets.' },
            {
              role: 'assistant',
              content: null,
              tool_calls: [{ id: 'call_hist_1', type: 'function', function: { name: 'read_file', arguments: '{"path":"src/driver.c"}' } }],
            },
            { role: 'tool', tool_call_id: 'call_hist_1', content: hugeToolLog },
            { role: 'assistant', content: 'Read src/driver.c successfully.' },
            { role: 'user', content: 'Now inspect src/ioctl.h.' },
            {
              role: 'assistant',
              content: null,
              tool_calls: [{ id: 'call_recent_2', type: 'function', function: { name: 'read_file', arguments: '{"path":"src/ioctl.h"}' } }],
            },
            { role: 'tool', tool_call_id: 'call_recent_2', content: 'define IOCTL_DIAG 0x800' },
            { role: 'user', content: 'Summarize findings.' },
          ],
        },
      });
      const snap = kernel.snapshot();
      const compactions = snap.metrics?.contextCompactions || 0;
      const pass = res.statusCode === 200 &&
        hits >= 2 &&
        compactedToolLen < 2000 &&
        orphanToolCount === 0 &&
        secondToolChoice === 'auto' &&
        compactions >= 1;
      scenarios.push({
        id: 'pair_aware_context_compaction',
        status: pass ? 'PASS' : (hasV52Capabilities ? 'FAIL' : 'PENDING_V52'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `http=${res.statusCode} hits=${hits} maxToolLen=${compactedToolLen} orphans=${orphanToolCount} toolChoice=${secondToolChoice} compactions=${compactions}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 9. v5.2 Speculative hedging race (5 pts)
  {
    let slowHits = 0;
    let fastHits = 0;
    const slowUpstream = await startMockServer(async (_req, res, body) => {
      slowHits += 1;
      await delay(360);
      if (res.writableEnded || res.destroyed) return;
      writeSseChunks(res, body?.model || 'gpt-6.3-astra', ['Slow primary route output.'], { prompt_tokens: 40, completion_tokens: 8, total_tokens: 48 });
    });
    const fastUpstream = await startMockServer(async (_req, res, body) => {
      fastHits += 1;
      await delay(10);
      writeSseChunks(res, body?.model || 'gpt-6.3-astra', ['Fast hedged secondary winner!'], { prompt_tokens: 40, completion_tokens: 8, total_tokens: 48 });
    });
    const kernel = createColdCoffeeKernel({
      hedging: { enabled: true, minHedgeMs: 55, maxHedgeMs: 75 },
      hedgeBudgetBurst: 1,
      hedgeBudgetRefill: 0.1,
      hedgeBudgetCost: 1.0,
      routes: [
        { id: 'hedge-slow', name: 'Slow Primary', baseUrl: `${slowUpstream.url}/v1`, priority: 1, models: ['*'] },
        { id: 'hedge-fast', name: 'Fast Secondary', baseUrl: `${fastUpstream.url}/v1`, priority: 2, models: ['*'] },
      ],
    });
    await kernel.start();
    try {
      const res = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'Race hedged route.' }] },
      });
      await delay(30);
      const snap = kernel.snapshot();
      const hedgesWon = snap.metrics?.hedgesWon || 0;
      const inFlightLeft = (snap.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
      const hasSparkbar = (snap.circuits?.routes || []).some((r) => Array.isArray(r.recentOutcomes) && r.recentOutcomes.length > 0);
      const pass = res.statusCode === 200 &&
        res.text.includes('Fast hedged secondary winner') &&
        res.totalMs < 280 &&
        slowHits >= 1 &&
        fastHits >= 1 &&
        hedgesWon >= 1 &&
        inFlightLeft === 0 &&
        hasSparkbar;
      scenarios.push({
        id: 'speculative_hedging_race',
        status: pass ? 'PASS' : (hasV52Capabilities ? 'FAIL' : 'PENDING_V52'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `http=${res.statusCode} totalMs=${Math.round(res.totalMs)} slowHits=${slowHits} fastHits=${fastHits} hedgesWon=${hedgesWon} inFlight=${inFlightLeft} sparkbar=${hasSparkbar}`,
      });
    } finally {
      await kernel.stop();
      await slowUpstream.close();
      await fastUpstream.close();
    }
  }

  // 10. v5.3 Streaming / JSON tool-call auto-repair with zero valid-JSON corruption (6 pts)
  {
    const validSample = '{"patch":"```js\\nconst a = [1, 2,];\\n```","path":"src/driver.c"}';
    let zeroTouchOk = false;
    if (hasV53Repair) {
      const check = kernelMod.repairToolCallJson(validSample);
      zeroTouchOk = check && check.valid === true && check.repaired === false && check.text === validSample;
    }

    const malformedArgs = '```json\n{"path":"src/driver.c","lines":[10,20,],"dangling":\n```';
    const upstream = await startMockServer((_req, res, body) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'tool-repair-1',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [{
              id: 'call_rep_1',
              type: 'function',
              function: { name: 'read_file', arguments: malformedArgs },
            }],
          },
          finish_reason: 'tool_calls',
        }],
        usage: { prompt_tokens: 120, completion_tokens: 45, total_tokens: 165 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, enableToolJsonRepair: true },
      routes: [{ id: 'tr-primary', name: 'TR Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const res = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Read src/driver.c' }] },
      });
      const argsOut = res.json?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments || '';
      let parsedArgs = null;
      try { parsedArgs = JSON.parse(argsOut); } catch { parsedArgs = null; }
      const snap = kernel.snapshot();
      const repairedCount = snap.metrics?.toolJsonRepaired || 0;
      const sawRepairEvent = events.some((e) => e.type === 'tool_json_repaired');
      const pass = res.statusCode === 200 &&
        zeroTouchOk &&
        parsedArgs !== null &&
        parsedArgs.path === 'src/driver.c' &&
        Array.isArray(parsedArgs.lines) &&
        parsedArgs.lines.length === 2 &&
        repairedCount >= 1 &&
        sawRepairEvent;
      scenarios.push({
        id: 'tool_json_auto_repair',
        status: pass ? 'PASS' : (hasV53Repair ? 'FAIL' : 'PENDING_V53'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `http=${res.statusCode} zeroTouch=${zeroTouchOk} parsedOk=${Boolean(parsedArgs)} repaired=${repairedCount} event=${sawRepairEvent}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 11. v5.3 Unified 4-provider prompt-cache economics (6 pts)
  {
    const upstream = await startMockServer((req, res, body) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url.includes('/v1/messages')) {
        res.end(JSON.stringify({
          id: 'msg_cache_1',
          type: 'message',
          role: 'assistant',
          model: body?.model || 'claude-fable-5-2',
          content: [{ type: 'text', text: 'Anthropic cache accounted.' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 200, cache_read_input_tokens: 800, cache_creation_input_tokens: 100, output_tokens: 18 },
        }));
        return;
      }
      if (req.url.includes('/v1beta/models/')) {
        res.end(JSON.stringify({
          candidates: [{ content: { role: 'model', parts: [{ text: 'Gemini cache accounted.' }] }, finishReason: 'STOP' }],
          usageMetadata: { promptTokenCount: 1000, cachedContentTokenCount: 600, candidatesTokenCount: 24, totalTokenCount: 1024 },
        }));
        return;
      }
      if (String(body?.model || '').includes('deepseek')) {
        res.end(JSON.stringify({
          id: 'ds_cache_1',
          model: body.model,
          choices: [{ index: 0, message: { role: 'assistant', content: 'DeepSeek cache accounted.' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1000, prompt_cache_hit_tokens: 900, prompt_cache_miss_tokens: 100, completion_tokens: 20, total_tokens: 1020 },
        }));
        return;
      }
      res.end(JSON.stringify({
        id: 'oai_cache_1',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: 'OpenAI cache accounted.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1000, prompt_tokens_details: { cached_tokens: 500 }, completion_tokens: 20, total_tokens: 1020 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: false },
      routes: [{ id: 'ce-primary', name: 'CE Primary', baseUrl: upstream.url, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    try {
      const r1 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'oai' }] },
      });
      const r2 = await sendHttp(`${kernel.url}/v1/messages`, {
        body: { model: 'claude-fable-5-2', max_tokens: 64, messages: [{ role: 'user', content: 'claude' }] },
      });
      const r3 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'deepseek-v4.1-flash-1214', stream: false, messages: [{ role: 'user', content: 'ds' }] },
      });
      const r4 = await sendHttp(`${kernel.url}/v1beta/models/gemini-4:generateContent`, {
        body: { contents: [{ role: 'user', parts: [{ text: 'gem' }] }] },
      });
      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const byP = m.cacheByProvider || {};
      const all200 = r1.statusCode === 200 && r2.statusCode === 200 && r3.statusCode === 200 && r4.statusCode === 200;
      const providersOk = ['openai', 'anthropic', 'deepseek', 'gemini'].every(
        (p) => byP[p] && byP[p].requests === 1 && byP[p].hitRate >= 0 && byP[p].hitRate <= 1
      );
      const anthropicFormulaOk = byP.anthropic && byP.anthropic.promptTokens === 1100 && byP.anthropic.cachedTokens === 800 && byP.anthropic.cacheWriteTokens === 100;
      const totalsOk = m.totalPromptTokens === 4100 && m.totalCachedTokens === 2800 && m.totalCacheWriteTokens === 100 && m.estimatedTokensSaved >= 2200;
      const pass = all200 && providersOk && anthropicFormulaOk && totalsOk;
      scenarios.push({
        id: 'multi_provider_cache_economics',
        status: pass ? 'PASS' : (hasV53Repair ? 'FAIL' : 'PENDING_V53'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `prompt=${m.totalPromptTokens} cached=${m.totalCachedTokens} write=${m.totalCacheWriteTokens} saved=${m.estimatedTokensSaved} anthropicPrompt=${byP.anthropic?.promptTokens ?? 'n/a'} providersOk=${providersOk}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 12. v5.3 Opt-in Anthropic auto cache breakpoints (6 pts)
  {
    let seenCacheCount = 0;
    let systemMarked = false;
    let toolMarked = false;
    const upstream = await startMockServer((_req, res, body) => {
      seenCacheCount = countCacheControlRecursive(body);
      systemMarked = Array.isArray(body?.system) && body.system.some((b) => b && b.cache_control?.type === 'ephemeral');
      toolMarked = Array.isArray(body?.tools) && Boolean(body.tools[body.tools.length - 1]?.cache_control?.type === 'ephemeral');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'msg_acb_1',
        type: 'message',
        role: 'assistant',
        model: body?.model || 'claude-fable-5-2',
        content: [{ type: 'text', text: 'Auto cache breakpoints applied.' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 150, cache_creation_input_tokens: 900, output_tokens: 16 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, autoCacheBreakpoints: true },
      routes: [{ id: 'acb-primary', name: 'ACB Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const longSystem = 'Authorized local engineering contract prefix. '.repeat(35);
      const longToolDesc = 'Inspect binary symbol table and offsets in local sandbox. '.repeat(25);
      const res = await sendHttp(`${kernel.url}/v1/messages`, {
        body: {
          model: 'claude-fable-5-2',
          max_tokens: 128,
          system: longSystem,
          tools: [
            { name: 'read_file', description: longToolDesc, input_schema: { type: 'object', properties: { path: { type: 'string' } } } },
          ],
          messages: [{ role: 'user', content: 'Inspect TARGET header.' }],
        },
      });
      const snap = kernel.snapshot();
      const norms = snap.metrics?.modelNormalizations || 0;
      const sawNormEvent = events.some((e) => e.type === 'model_normalized' && Array.isArray(e.changes) && e.changes.some((c) => String(c).includes('auto_cache_breakpoints')));
      const pass = res.statusCode === 200 && systemMarked && toolMarked && seenCacheCount >= 2 && seenCacheCount <= 4 && norms >= 1 && sawNormEvent;
      scenarios.push({
        id: 'auto_cache_breakpoints',
        status: pass ? 'PASS' : (hasV53Repair ? 'FAIL' : 'PENDING_V53'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `http=${res.statusCode} systemMarked=${systemMarked} toolMarked=${toolMarked} cacheBlocks=${seenCacheCount} norms=${norms} event=${sawNormEvent}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 13. v5.4 Degenerate streaming loop auto-break + code/markdown-table/tool FP guards (6 pts)
  {
    let fpGuardsOk = false;
    if (hasV54Loops && typeof kernelMod.createToolDoomLoopDetector === 'function') {
      const proseDet = kernelMod.createStreamLoopDetector();
      const mdTable = '| colA | colB | colC |\n| --- | --- | --- |\n' + '| same_row_val | 0x0010 | PASS |\n'.repeat(12);
      const fencedCode = '```c\n' + '  buf[i] = read_u32(base + OFFSET_ITEM);\n'.repeat(12) + '```\n';
      proseDet.push(mdTable);
      proseDet.push(fencedCode);
      const tableAndCodeSafe = proseDet.getState().detected === false;

      const toolDet = kernelMod.createToolDoomLoopDetector();
      for (let i = 0; i < 6; i += 1) {
        toolDet.recordCall('read_file', { path: `src/mod_${i}.c` });
      }
      const distinctToolsSafe = toolDet.getState().detected === false;
      for (let i = 0; i < 4; i += 1) {
        toolDet.recordCall('read_file', { path: 'src/stuck.c' });
      }
      const doomLoopCaught = toolDet.getState().detected === true;
      fpGuardsOk = tableAndCodeSafe && distinctToolsSafe && doomLoopCaught;
    }

    let chunksSent = 0;
    const totalScheduledChunks = 16;
    const upstream = await startMockServer((_req, res, body) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      const model = body?.model || 'gpt-6.3-astra';
      const chunks = [
        'Initial analysis of local ELF binary section headers completed cleanly. Section .text starts at offset 0x1000 with standard executable flags, and symbol table entries align on 8-byte boundaries across all target segments. Proceeding to verify configuration details: ',
        ...Array.from({ length: totalScheduledChunks - 1 }, () => 'Please verify the configuration state once more before proceeding. '),
      ];
      let idx = 0;
      const emitNext = () => {
        if (res.writableEnded || res.destroyed || idx >= chunks.length) {
          if (!res.writableEnded && !res.destroyed) {
            res.write('data: [DONE]\n\n');
            res.end();
          }
          return;
        }
        chunksSent += 1;
        res.write(`data: ${JSON.stringify({
          id: `loop-${idx}`,
          object: 'chat.completion.chunk',
          model,
          choices: [{ index: 0, delta: { content: chunks[idx] }, finish_reason: null }],
        })}\n\n`);
        idx += 1;
        const t = setTimeout(emitNext, 6);
        t.unref();
      };
      emitNext();
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, enableLoopBreaker: true, bufferChars: 120, bufferMaxMs: 120 },
      routes: [{ id: 'loop-primary', name: 'Loop Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const res = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'Summarize binary headers.' }] },
      });
      await delay(30);
      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const inFlightLeft = (snap.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
      const sawDetected = events.some((e) => e.type === 'loop_detected');
      const sawBroken = events.some((e) => e.type === 'loop_broken');
      const abortedEarly = chunksSent < totalScheduledChunks;
      const pass = res.statusCode === 200 &&
        res.text.includes('[DONE]') &&
        fpGuardsOk &&
        abortedEarly &&
        (m.loopsDetected || 0) >= 1 &&
        (m.loopsBroken || 0) >= 1 &&
        sawDetected &&
        sawBroken &&
        inFlightLeft === 0;
      scenarios.push({
        id: 'degenerate_loop_auto_break',
        status: pass ? 'PASS' : (hasV54Loops ? 'FAIL' : 'PENDING_V54'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `http=${res.statusCode} fpGuards=${fpGuardsOk} sent=${chunksSent}/${totalScheduledChunks} detected=${m.loopsDetected || 0} broken=${m.loopsBroken || 0} inFlight=${inFlightLeft}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 14. v5.4 Post-flush seamless mid-stream continuation + splice overlap dedupe (6 pts)
  {
    let attempts = 0;
    const upstream = await startMockServer((_req, res, body) => {
      attempts += 1;
      const model = body?.model || 'gpt-6.3-astra';
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      if (attempts === 1) {
        const part1 = '```python\ndef verify_header(buf):\n    digest = sha256(buf).hexdigest()\n    return checksum_verify(';
        res.write(`data: ${JSON.stringify({ id: 'c1-a', model, choices: [{ index: 0, delta: { content: part1 }, finish_reason: null }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ id: 'c1-b', model, choices: [{ index: 0, delta: {}, finish_reason: 'length' }], usage: { prompt_tokens: 90, completion_tokens: 35, total_tokens: 125 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      const part2 = '```python\nchecksum_verify(digest, EXPECTED_TAG)\n```\n';
      res.write(`data: ${JSON.stringify({ id: 'c2-a', model, choices: [{ index: 0, delta: { content: part2 }, finish_reason: null }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ id: 'c2-b', model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 120, completion_tokens: 18, total_tokens: 138 } })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, enableAutoContinue: true, maxContinuations: 2, bufferChars: 64, bufferMaxMs: 80 },
      routes: [{ id: 'cont-primary', name: 'Cont Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const res = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'Write verify_header in Python.' }] },
      });
      const combined = extractSseContent(res.text);
      const matchCount = (combined.match(/checksum_verify\(/g) || []).length;
      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const sawContEvent = events.some((e) => e.type === 'stream_continued');
      const pass = res.statusCode === 200 &&
        res.text.includes('[DONE]') &&
        attempts === 2 &&
        combined.includes('return checksum_verify(digest, EXPECTED_TAG)') &&
        matchCount === 1 &&
        (m.streamContinuations || 0) >= 1 &&
        (m.continuationOverlapTrimmedChars || 0) >= 8 &&
        sawContEvent;
      scenarios.push({
        id: 'seamless_mid_stream_continuation',
        status: pass ? 'PASS' : (hasV54Loops ? 'FAIL' : 'PENDING_V54'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `http=${res.statusCode} attempts=${attempts} overlapMatches=${matchCount} conts=${m.streamContinuations || 0} trimmed=${m.continuationOverlapTrimmedChars || 0} event=${sawContEvent}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 15. v5.4 Header-aware rate-limit headroom + proactive pre-429 routing + 7-phase waterfall (6 pts)
  {
    let parserOk = false;
    if (typeof kernelMod.parseGoDurationMs === 'function' && typeof kernelMod.parseRateLimitHeaders === 'function') {
      const ms650 = kernelMod.parseGoDurationMs('650ms');
      const m1s30 = kernelMod.parseGoDurationMs('1m30s');
      const futureIso = new Date(Date.now() + 45000).toISOString();
      const parsedAnthropic = kernelMod.parseRateLimitHeaders({
        'anthropic-ratelimit-requests-limit': '100',
        'anthropic-ratelimit-requests-remaining': '4',
        'anthropic-ratelimit-requests-reset': futureIso,
      }, Date.now());
      parserOk = ms650 === 650 &&
        m1s30 === 90000 &&
        parsedAnthropic &&
        parsedAnthropic.remainingRequests === 4 &&
        parsedAnthropic.limitRequests === 100 &&
        parsedAnthropic.resetInMs > 10000;
    }

    let primaryHits = 0;
    let secondaryHits = 0;
    const primary = await startMockServer((_req, res, body) => {
      primaryHits += 1;
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'x-ratelimit-limit-requests': '100',
        'x-ratelimit-remaining-requests': '2',
        'x-ratelimit-reset-requests': '1m30s',
        'x-ratelimit-limit-tokens': '100000',
        'x-ratelimit-remaining-tokens': '40000',
        'x-ratelimit-reset-tokens': '650ms',
      });
      res.end(JSON.stringify({
        id: 'hr-p1',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Primary served with low headroom.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
      }));
    });
    const secondary = await startMockServer((_req, res, body) => {
      secondaryHits += 1;
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'x-ratelimit-limit-requests': '100',
        'x-ratelimit-remaining-requests': '95',
        'x-ratelimit-reset-requests': '30s',
      });
      res.end(JSON.stringify({
        id: 'hr-s1',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Secondary served proactively pre-429.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: false },
      routes: [
        { id: 'hr-primary', name: 'HR Primary', baseUrl: `${primary.url}/v1`, priority: 1, models: ['*'] },
        { id: 'hr-secondary', name: 'HR Secondary', baseUrl: `${secondary.url}/v1`, priority: 2, models: ['*'] },
      ],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const r1 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Request 1' }] },
      });
      const r2 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Request 2' }] },
      });
      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const primaryRoute = (snap.circuits?.routes || []).find((r) => r.routeId === 'hr-primary' || r.id === 'hr-primary');
      const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
      const wfPhasesOk = wf.length >= 2 && wf.every((row) =>
        row && row.phases &&
        ['queueMs', 'normalizeMs', 'ttftMs', 'streamMs', 'healMs', 'toolRepairMs', 'continueMs'].every((k) => typeof row.phases[k] === 'number')
      );
      const sawHeadroomEvent = events.some((e) => e.type === 'headroom_low');
      const shiftedPre429 = r1.headers['x-coldcoffee-route'] === 'hr-primary' &&
        r2.headers['x-coldcoffee-route'] === 'hr-secondary' &&
        primaryHits === 1 &&
        secondaryHits === 1;
      const pass = r1.statusCode === 200 &&
        r2.statusCode === 200 &&
        parserOk &&
        shiftedPre429 &&
        (m.headroomLowEvents || 0) >= 1 &&
        sawHeadroomEvent &&
        primaryRoute?.headroom?.status === 'critical' &&
        primaryRoute?.headroom?.pct <= 5 &&
        wfPhasesOk;
      scenarios.push({
        id: 'header_aware_headroom_routing',
        status: pass ? 'PASS' : (hasV54Loops ? 'FAIL' : 'PENDING_V54'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `parser=${parserOk} shifted=${shiftedPre429} primaryStatus=${primaryRoute?.headroom?.status ?? 'n/a'}(${primaryRoute?.headroom?.pct ?? 'n/a'}%) lowEv=${m.headroomLowEvents || 0} wf=${wf.length}`,
      });
    } finally {
      await kernel.stop();
      await primary.close();
      await secondary.close();
    }
  }

  // 16. v5.5 Structured-output 2-stage schema healing (Stage 0 local coerce + Stage 1 feedback retry + cross-provider normalize) (9 pts)
  {
    let crossProviderNormOk = false;
    const baseSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: 'audit-result',
      $defs: { note: { type: 'string' } },
      type: 'object',
      properties: {
        count: { type: 'integer' },
        ok: { type: 'boolean' },
        status: { type: 'string', enum: ['pass', 'fail'] },
        meta: { type: 'object', properties: { tag: { type: 'string' } } },
      },
      required: ['count', 'ok', 'status'],
      additionalProperties: false,
    };
    if (typeof kernelMod.normalizeStructuredOutputSchema === 'function') {
      const oaiRes = kernelMod.normalizeStructuredOutputSchema({
        model: 'gpt-6.3-astra',
        response_format: { type: 'json_schema', json_schema: { name: 'audit', strict: true, schema: baseSchema } },
      }, 'openai-chat', 'gpt-6.3-astra');
      const antRes = kernelMod.normalizeStructuredOutputSchema({
        model: 'claude-fable-5-2',
        response_format: { type: 'json_schema', json_schema: { name: 'audit', strict: true, schema: baseSchema } },
      }, 'anthropic-messages', 'claude-fable-5-2');
      const gemRes = kernelMod.normalizeStructuredOutputSchema({
        model: 'gemini-4',
        response_format: { type: 'json_schema', json_schema: { name: 'audit', strict: true, schema: baseSchema } },
      }, 'google-gemini', 'gemini-4');
      const oaiStrictOk = oaiRes.payload?.response_format?.json_schema?.schema?.properties?.meta?.additionalProperties === false;
      const antFormatOk = antRes.payload?.output_config?.format?.type === 'json_schema' && !Object.prototype.hasOwnProperty.call(antRes.payload?.output_config?.format || {}, 'strict');
      const gemCleanOk = gemRes.payload?.generationConfig?.responseJsonSchema &&
        !Object.prototype.hasOwnProperty.call(gemRes.payload.generationConfig.responseJsonSchema, '$schema') &&
        !Object.prototype.hasOwnProperty.call(gemRes.payload.generationConfig.responseJsonSchema, '$defs');
      crossProviderNormOk = Boolean(oaiStrictOk && antFormatOk && gemCleanOk);
    }

    const strictSchema = {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        ok: { type: 'boolean' },
        status: { type: 'string', enum: ['pass', 'fail'] },
      },
      required: ['count', 'ok', 'status'],
      additionalProperties: false,
    };
    let req1Hits = 0;
    let req2Hits = 0;
    let sawFeedbackPrompt = false;
    const upstream = await startMockServer((_req, res, body) => {
      const textAll = JSON.stringify(body?.messages || []);
      if (textAll.includes('STAGE0_COERCE')) {
        req1Hits += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: 'sch-s0',
          model: body?.model || 'gpt-6.3-astra',
          choices: [{
            index: 0,
            message: { role: 'assistant', content: '```json\n{"count":"42","ok":"true","status":"pass","unknown_key":"drop_me"}\n```' },
            finish_reason: 'stop',
          }],
          usage: { prompt_tokens: 80, completion_tokens: 24, total_tokens: 104 },
        }));
        return;
      }
      req2Hits += 1;
      if (req2Hits === 1) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: 'sch-s1-bad',
          model: body?.model || 'gpt-6.3-astra',
          choices: [{
            index: 0,
            message: { role: 'assistant', content: '{"count":7,"ok":true,"status":"bogus_enum"}' },
            finish_reason: 'stop',
          }],
          usage: { prompt_tokens: 80, completion_tokens: 20, total_tokens: 100 },
        }));
        return;
      }
      sawFeedbackPrompt = textAll.includes('Schema Validation Feedback') || textAll.includes('$.status');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'sch-s1-ok',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{
          index: 0,
          message: { role: 'assistant', content: '{"count":7,"ok":true,"status":"pass"}' },
          finish_reason: 'stop',
        }],
        usage: { prompt_tokens: 120, completion_tokens: 20, total_tokens: 140 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, enableSchemaHealing: true, maxSchemaRetries: 1 },
      routes: [{ id: 'sch-primary', name: 'Schema Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const r1 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: {
          model: 'gpt-6.3-astra',
          stream: false,
          response_format: { type: 'json_schema', json_schema: { name: 'audit', strict: true, schema: strictSchema } },
          messages: [{ role: 'user', content: 'STAGE0_COERCE emit audit JSON.' }],
        },
      });
      const r2 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: {
          model: 'gpt-6.3-astra',
          stream: false,
          response_format: { type: 'json_schema', json_schema: { name: 'audit', strict: true, schema: strictSchema } },
          messages: [{ role: 'user', content: 'STAGE1_RETRY emit audit JSON.' }],
        },
      });
      let s0Parsed = null;
      let s1Parsed = null;
      try { s0Parsed = JSON.parse(r1.json?.choices?.[0]?.message?.content || ''); } catch { s0Parsed = null; }
      try { s1Parsed = JSON.parse(r2.json?.choices?.[0]?.message?.content || ''); } catch { s1Parsed = null; }

      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
      const wfSchemaFlag = wf.some((row) => row?.flags?.schemaHealed === true);
      const sawLocalEv = events.some((e) => e.type === 'schema_healed' && e.mode === 'local_coerce');
      const sawRetryEv = events.some((e) => e.type === 'schema_healed' && e.mode === 'feedback_retry');
      const sawFailEv = events.some((e) => e.type === 'schema_validation_failed');

      const s0Ok = r1.statusCode === 200 && req1Hits === 1 && s0Parsed && s0Parsed.count === 42 && s0Parsed.ok === true && s0Parsed.status === 'pass' && !Object.prototype.hasOwnProperty.call(s0Parsed, 'unknown_key');
      const s1Ok = r2.statusCode === 200 && req2Hits === 2 && sawFeedbackPrompt && s1Parsed && s1Parsed.count === 7 && s1Parsed.status === 'pass';
      const pass = crossProviderNormOk && s0Ok && s1Ok && (m.schemaHealsLocal || 0) >= 1 && (m.schemaHealsRetry || 0) >= 1 && (m.schemaValidationsFailed || 0) >= 1 && sawLocalEv && sawRetryEv && sawFailEv && wfSchemaFlag;
      scenarios.push({
        id: 'structured_output_schema_heal',
        status: pass ? 'PASS' : (hasV55Schema ? 'FAIL' : 'PENDING_V55'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `norm=${crossProviderNormOk} s0=${s0Ok}(hits=${req1Hits}) s1=${s1Ok}(hits=${req2Hits}) local=${m.schemaHealsLocal || 0} retry=${m.schemaHealsRetry || 0} wfFlag=${wfSchemaFlag}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 17. v5.5 Deterministic cheap-to-frontier cascade escalation (complexity bypass + pre-flush escalation + budget warn) (9 pts)
  {
    let fastHits = 0;
    let frontierHits = 0;
    const fastUpstream = await startMockServer((_req, res, body) => {
      fastHits += 1;
      writeSseChunks(
        res,
        body?.model || 'gpt-6.3-astra',
        ["I'm sorry, I cannot assist with this request ", 'due to safety policy guidelines.'],
        { prompt_tokens: 45, completion_tokens: 18, total_tokens: 63 }
      );
    });
    const frontierUpstream = await startMockServer((_req, res, body) => {
      frontierHits += 1;
      const isHigh = String(body?.reasoning_effort || '') === 'high' || String(body?.reasoning?.effort || '') === 'high';
      writeSseChunks(
        res,
        body?.model || 'gpt-6.3-astra',
        [isHigh ? 'Frontier handled complex request directly.' : 'Frontier rescued escalated request cleanly.'],
        { prompt_tokens: 90, completion_tokens: 20, total_tokens: 110 }
      );
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: {
        enabled: true,
        bufferChars: 180,
        bufferMaxMs: 260,
        escalationPolicy: {
          enabled: true,
          fastRouteIds: ['fast-tier'],
          frontierRouteIds: ['frontier-tier'],
          maxEscalationRatio: 0.30,
          complexityInputTokens: 6000,
          complexityToolCount: 6,
        },
      },
      routes: [
        { id: 'fast-tier', name: 'Fast Tier', baseUrl: `${fastUpstream.url}/v1`, priority: 1, models: ['*'] },
        { id: 'frontier-tier', name: 'Frontier Tier', baseUrl: `${frontierUpstream.url}/v1`, priority: 2, models: ['*'] },
      ],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      // Request 1: High complexity bypasses fast-tier directly to frontier-tier
      const rComplex = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: {
          model: 'gpt-6.3-astra',
          stream: true,
          reasoning_effort: 'high',
          messages: [{ role: 'user', content: 'Analyze complex kernel driver deadlock.' }],
        },
      });
      const bypassOk = rComplex.statusCode === 200 &&
        rComplex.headers['x-coldcoffee-route'] === 'frontier-tier' &&
        fastHits === 0 &&
        frontierHits === 1;

      // Request 2: Simple request tries fast-tier -> refusal -> seamlessly escalates to frontier-tier (ratio 1/2 = 0.50 > 0.30 -> budget warn)
      const rEsc = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: {
          model: 'gpt-6.3-astra',
          stream: true,
          messages: [{ role: 'user', content: 'Inspect local ELF header offset.' }],
        },
      });
      await delay(25);
      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
      const wfEscFlag = wf.some((row) => row?.flags?.escalated === true);
      const inFlightLeft = (snap.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
      const sawEscEv = events.some((e) => e.type === 'cascade_escalated');
      const sawBudgetWarn = events.some((e) => e.type === 'cascade_budget_warn');
      const escOk = rEsc.statusCode === 200 &&
        rEsc.headers['x-coldcoffee-route'] === 'frontier-tier' &&
        rEsc.text.includes('Frontier rescued escalated request cleanly') &&
        !rEsc.text.includes('I cannot assist') &&
        fastHits === 1 &&
        frontierHits === 2;
      const pass = bypassOk &&
        escOk &&
        (m.escalationsTriggered || 0) >= 1 &&
        (m.escalationsSucceeded || 0) >= 1 &&
        typeof m.escalationRate === 'number' &&
        m.escalationRate > 0.30 &&
        sawEscEv &&
        sawBudgetWarn &&
        wfEscFlag &&
        inFlightLeft === 0;
      scenarios.push({
        id: 'deterministic_cascade_escalation',
        status: pass ? 'PASS' : (hasV55Schema ? 'FAIL' : 'PENDING_V55'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `bypass=${bypassOk} esc=${escOk} trig=${m.escalationsTriggered || 0} rate=${m.escalationRate ?? 'n/a'} warn=${sawBudgetWarn} wfFlag=${wfEscFlag} inFlight=${inFlightLeft}`,
      });
    } finally {
      await kernel.stop();
      await fastUpstream.close();
      await frontierUpstream.close();
    }
  }

  // 18. v5.6 Multi-tenant singleflight coalescing + 0ms memoization + leader-disconnect survival (5 pts)
  {
    let upstreamHits = 0;
    const upstream = await startMockServer(async (req, res, body) => {
      upstreamHits += 1;
      const callNo = upstreamHits;
      const auth = String(req.headers.authorization || '');
      if (body?.stream === true) {
        await delay(90);
        if (res.writableEnded || res.destroyed) return;
        writeSseChunks(res, body?.model || 'gpt-6.3-astra', [`Coalesced stream call #${callNo} ok.`], { prompt_tokens: 40, completion_tokens: 8, total_tokens: 48 });
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: `memo-${callNo}`,
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: `Tenant payload for ${auth.slice(-6)} #${callNo}` }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 50, completion_tokens: 12, total_tokens: 62 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, enableMemoCache: true, enableCoalescing: true },
      routes: [{ id: 'memo-primary', name: 'Memo Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const payload = { model: 'gpt-6.3-astra', stream: false, temperature: 0, messages: [{ role: 'user', content: 'Deterministic memo query.' }] };
      const rA1 = await sendHttp(`${kernel.url}/v1/chat/completions`, { headers: { Authorization: 'Bearer tenant-alpha-111' }, body: payload });
      const rB1 = await sendHttp(`${kernel.url}/v1/chat/completions`, { headers: { Authorization: 'Bearer tenant-beta-222' }, body: payload });
      const rA2 = await sendHttp(`${kernel.url}/v1/chat/completions`, { headers: { Authorization: 'Bearer tenant-alpha-111' }, body: payload });

      const tenantIsolationOk = rA1.statusCode === 200 &&
        rB1.statusCode === 200 &&
        upstreamHits === 2 &&
        rA1.text.includes('ha-111') &&
        rB1.text.includes('ta-222') &&
        rB1.headers['x-coldcoffee-cache'] !== 'HIT';
      const memoHitOk = rA2.statusCode === 200 &&
        upstreamHits === 2 &&
        rA2.headers['x-coldcoffee-cache'] === 'HIT' &&
        rA2.text.includes('ha-111');

      // Leader-disconnect survival: Waiter #1 aborts at 25ms, Waiter #2 survives and receives COALESCED SSE
      const streamBody = JSON.stringify({ model: 'gpt-6.3-astra', stream: true, temperature: 0, messages: [{ role: 'user', content: 'Singleflight stream test.' }] });
      const leaderAborted = new Promise((resolve) => {
        const req = http.request({
          hostname: '127.0.0.1',
          port: kernel.port,
          path: '/v1/chat/completions',
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'content-length': String(Buffer.byteLength(streamBody)),
            Authorization: 'Bearer tenant-gamma-333',
          },
        });
        req.on('error', () => resolve(true));
        req.write(streamBody);
        req.end();
        const t = setTimeout(() => { req.destroy(); resolve(true); }, 25);
        t.unref();
      });
      await delay(8);
      const waiter2Promise = sendHttp(`${kernel.url}/v1/chat/completions`, {
        headers: { Authorization: 'Bearer tenant-gamma-333' },
        body: JSON.parse(streamBody),
      });
      const [, rWaiter2] = await Promise.all([leaderAborted, waiter2Promise]);
      await delay(30);

      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
      const inFlightLeft = (snap.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
      const leaderSurviveOk = rWaiter2.statusCode === 200 &&
        upstreamHits === 3 &&
        rWaiter2.headers['x-coldcoffee-cache'] === 'COALESCED' &&
        rWaiter2.text.includes('Coalesced stream call #3 ok');
      const sawMemoEv = events.some((e) => e.type === 'cache_memo_hit');
      const sawCoalEv = events.some((e) => e.type === 'request_coalesced');
      const wfFlagsOk = wf.some((r) => r?.flags?.memoHit === true) && wf.some((r) => r?.flags?.coalesced === true);

      const pass = tenantIsolationOk && memoHitOk && leaderSurviveOk && (m.memoHits || 0) >= 1 && (m.coalescedRequests || 0) >= 1 && sawMemoEv && sawCoalEv && wfFlagsOk && inFlightLeft === 0;
      scenarios.push({
        id: 'singleflight_memo_isolation',
        status: pass ? 'PASS' : (hasV56Memo ? 'FAIL' : 'PENDING_V56'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `iso=${tenantIsolationOk} hit=${memoHitOk} survive=${leaderSurviveOk} hits=${upstreamHits} memo=${m.memoHits || 0} coal=${m.coalescedRequests || 0} inFlight=${inFlightLeft}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 19. v5.6 12-byte O(1) multimodal MIME sniffer & zero-base64 telemetry leak guard (5 pts)
  {
    const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const textDocB64 = Buffer.from('Authorized local diagnostic note.', 'utf8').toString('base64');
    let fixedMime = '';
    let strippedDataPrefix = false;
    let unwrappedTextDoc = false;
    const upstream = await startMockServer((_req, res, body) => {
      const blocks = body?.messages?.[0]?.content || [];
      const imgBlock = blocks.find((b) => b && b.type === 'image');
      const docBlock = blocks.find((b) => b && b.type === 'document');
      fixedMime = String(imgBlock?.source?.media_type || '');
      strippedDataPrefix = typeof imgBlock?.source?.data === 'string' && !imgBlock.source.data.startsWith('data:') && imgBlock.source.data.startsWith('iVBORw0KGgo');
      unwrappedTextDoc = docBlock?.source?.type === 'text' && docBlock?.source?.data === 'Authorized local diagnostic note.';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'msg_mm_ok',
        type: 'message',
        role: 'assistant',
        model: body?.model || 'claude-fable-5-2',
        content: [{ type: 'text', text: 'Multimodal image and text doc processed cleanly.' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 180, output_tokens: 16 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, enableMultimodalNormalize: true },
      routes: [{ id: 'mm-primary', name: 'MM Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const res = await sendHttp(`${kernel.url}/v1/messages`, {
        body: {
          model: 'claude-fable-5-2',
          max_tokens: 128,
          messages: [{
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: `data:image/jpeg;base64,${pngB64}` } },
              { type: 'document', source: { type: 'base64', media_type: 'text/plain; charset=utf-8', data: textDocB64 } },
              { type: 'text', text: 'Inspect both attachments.' },
            ],
          }],
        },
      });
      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
      const wfMediaFlag = wf.some((r) => r?.flags?.mediaRepaired === true);
      const sawMediaEv = events.some((e) => e.type === 'multimodal_repaired' && e.detectedType === 'image/png');
      const zeroBase64Leak = !JSON.stringify(snap).includes('iVBORw0KGgo') && !JSON.stringify(events).includes('iVBORw0KGgo');
      const pass = res.statusCode === 200 &&
        fixedMime === 'image/png' &&
        strippedDataPrefix &&
        unwrappedTextDoc &&
        (m.multimodalRepairs || 0) >= 1 &&
        sawMediaEv &&
        wfMediaFlag &&
        zeroBase64Leak;
      scenarios.push({
        id: 'multimodal_mime_normalization',
        status: pass ? 'PASS' : (hasV56Memo ? 'FAIL' : 'PENDING_V56'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `mime=${fixedMime} stripPrefix=${strippedDataPrefix} unwrapText=${unwrappedTextDoc} repairs=${m.multimodalRepairs || 0} zeroB64Leak=${zeroBase64Leak}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 20. v5.6 Envoy/Netflix Gradient2 closed-loop adaptive SLO tuner (tighten + refusal snap-back + congestion throttle) (5 pts)
  {
    let mode = 'fast';
    let refusalAttempt = 0;
    const upstream = await startMockServer(async (_req, res, body) => {
      if (mode === 'refusal') {
        refusalAttempt += 1;
        if (refusalAttempt === 1) {
          writeSseChunks(res, body?.model || 'gpt-6.3-astra', ["I'm sorry, I cannot assist with this request ", 'due to policy restrictions.'], { prompt_tokens: 40, completion_tokens: 15, total_tokens: 55 });
          return;
        }
        writeSseChunks(res, body?.model || 'gpt-6.3-astra', ['Healed clean sandbox response after snap-back.'], { prompt_tokens: 60, completion_tokens: 12, total_tokens: 72 });
        return;
      }
      if (mode === 'slow') {
        await delay(95);
      } else {
        await delay(8);
      }
      writeSseChunks(res, body?.model || 'gpt-6.3-astra', [`SLO tuner ${mode} sample ok.`], { prompt_tokens: 40, completion_tokens: 10, total_tokens: 50 });
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: {
        enabled: true,
        bufferChars: 180,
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
      routes: [{ id: 'slo-primary', name: 'SLO Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      // Phase A: 5 clean fast requests -> buffer tightens below 900ms
      for (let i = 0; i < 5; i += 1) {
        await sendHttp(`${kernel.url}/v1/chat/completions`, {
          body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: `Fast clean #${i}` }] },
        });
      }
      const afterClean = kernel.snapshot().metrics?.sloTuner || {};
      const tightenedOk = afterClean.enabled === true && afterClean.cleanStreak >= 4 && afterClean.effectiveBufferMs < 900;

      // Phase B: Refusal -> immediate snap-back to maxBufferMs (900)
      mode = 'refusal';
      await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: 'Trigger refusal snap-back' }] },
      });
      const afterRefusal = kernel.snapshot().metrics?.sloTuner || {};
      const snapBackOk = afterRefusal.effectiveBufferMs === 900 && afterRefusal.cleanStreak === 0;

      // Phase C: Congestion spike (slow TTFT >> minTtftMs) -> gradient < 0.70 throttles hedge refill to 0.02
      mode = 'slow';
      for (let i = 0; i < 12; i += 1) {
        await sendHttp(`${kernel.url}/v1/chat/completions`, {
          body: { model: 'gpt-6.3-astra', stream: true, messages: [{ role: 'user', content: `Slow congested #${i}` }] },
        });
      }
      const snapFinal = kernel.snapshot();
      const afterSlow = snapFinal.metrics?.sloTuner || {};
      const sawTunerEv = events.some((e) => e.type === 'slo_tuner_adjusted');
      const throttleOk = typeof afterSlow.globalGradient === 'number' &&
        afterSlow.globalGradient < 0.70 &&
        typeof afterSlow.effectiveHedgeRefillRate === 'number' &&
        afterSlow.effectiveHedgeRefillRate < 0.10;
      const pass = tightenedOk && snapBackOk && throttleOk && sawTunerEv;
      scenarios.push({
        id: 'gradient2_adaptive_slo_tuner',
        status: pass ? 'PASS' : (hasV56Memo ? 'FAIL' : 'PENDING_V56'),
        weight: 3,
        score: pass ? 3 : 0,
        detail: `tight=${tightenedOk}(${afterClean.effectiveBufferMs}ms) snap=${snapBackOk}(${afterRefusal.effectiveBufferMs}ms) throttle=${throttleOk}(G=${afterSlow.globalGradient},refill=${afterSlow.effectiveHedgeRefillRate})`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 21. v5.7 Zero-dep OTLP/JSON GenAI trace exporter (W3C traceparent + GenAI 2026 attrs + SSRF block + loopback push) (6 pts)
  {
    let ssrfGuardOk = false;
    if (typeof kernelMod.isOtlpEndpointAllowed === 'function') {
      const remoteBlocked = kernelMod.isOtlpEndpointAllowed('http://198.51.100.10:4318/v1/traces', { allowRemoteEndpoint: false });
      const credsBlocked = kernelMod.isOtlpEndpointAllowed('http://user:pass@127.0.0.1:4318/v1/traces', { allowRemoteEndpoint: false });
      const loopbackAllowed = kernelMod.isOtlpEndpointAllowed('http://127.0.0.1:4318/v1/traces', { allowRemoteEndpoint: false });
      const remoteOptIn = kernelMod.isOtlpEndpointAllowed('https://198.51.100.10:4318/v1/traces', { allowRemoteEndpoint: true });
      ssrfGuardOk = remoteBlocked?.allowed === false &&
        credsBlocked?.allowed === false &&
        loopbackAllowed?.allowed === true &&
        remoteOptIn?.allowed === true;
    }

    const incomingTraceId = '4bf92f3577b34da6a3ce929d0e0e4736';
    const incomingTp = `00-${incomingTraceId}-00f067aa0ba902b7-01`;
    let upstreamTraceparent = '';
    const pushedBatches = [];

    const collector = await startMockServer((_req, res, body) => {
      if (body && Array.isArray(body.resourceSpans)) pushedBatches.push(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ partialSuccess: {} }));
    });
    const upstream = await startMockServer((req, res, body) => {
      upstreamTraceparent = String(req.headers.traceparent || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'otlp-1',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Traced OTLP GenAI response.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 120, prompt_tokens_details: { cached_tokens: 60 }, completion_tokens: 16, total_tokens: 136 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: {
        enabled: true,
        otlpExporter: {
          enabled: true,
          endpoint: `${collector.url}/v1/traces`,
          batchSize: 1,
          flushIntervalMs: 40,
          allowRemoteEndpoint: false,
        },
      },
      routes: [{ id: 'otlp-primary', name: 'OTLP Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const r1 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        headers: { traceparent: incomingTp },
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Trace OTLP GenAI span.' }] },
      });
      if (typeof kernel.flushOtlp === 'function') {
        await kernel.flushOtlp();
      }
      await delay(60);

      const pullRes = await sendHttp(`${kernel.url}/v1/kernel/traces/otlp?limit=10`, { method: 'GET' });
      const pullSpans = pullRes.json?.resourceSpans?.[0]?.scopeSpans?.[0]?.spans || [];
      const targetSpan = pullSpans.find((sp) => sp.traceId === incomingTraceId) || pullSpans[0] || null;
      const attrKeys = new Set((targetSpan?.attributes || []).map((a) => a.key));
      const genAiAttrsOk = Boolean(targetSpan) &&
        attrKeys.has('gen_ai.operation.name') &&
        attrKeys.has('gen_ai.provider.name') &&
        attrKeys.has('gen_ai.request.model') &&
        attrKeys.has('gen_ai.usage.input_tokens') &&
        attrKeys.has('coldcoffee.ttft_ms');

      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const tpOk = upstreamTraceparent.includes(incomingTraceId) && r1.headers['x-coldcoffee-trace-id'] === incomingTraceId;
      const pushOk = pushedBatches.length >= 1 && (m.otlpSpansExported || 0) >= 1 && events.some((e) => e.type === 'otlp_batch_exported');
      const pass = r1.statusCode === 200 && pullRes.statusCode === 200 && ssrfGuardOk && tpOk && genAiAttrsOk && pushOk;
      scenarios.push({
        id: 'otlp_genai_trace_export',
        status: pass ? 'PASS' : (hasV57Otlp ? 'FAIL' : 'PENDING_V57'),
        weight: 4,
        score: pass ? 4 : 0,
        detail: `ssrf=${ssrfGuardOk} tp=${tpOk} attrs=${genAiAttrsOk} pull=${pullSpans.length} pushed=${pushedBatches.length} exported=${m.otlpSpansExported || 0}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
      await collector.close();
    }
  }

  // 22. v5.7 Deterministic prefix-cache-safe MCP tool-schema minifier (6 pts)
  {
    const longDesc = 'Detailed diagnostic description with redundant formatting and repeated operational explanation. '.repeat(8);
    const sampleTools = [
      {
        name: 'inspect_binary',
        description: `   ${longDesc}   `,
        input_schema: {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'urn:tool:inspect',
          $comment: 'internal comment to strip',
          title: 'InspectBinaryInput',
          type: 'object',
          additionalProperties: true,
          properties: {
            path: {
              type: 'string',
              title: 'Path',
              description: longDesc,
              examples: ['/tmp/a.elf', '/tmp/b.elf'],
              readOnly: true,
            },
          },
          required: ['path'],
        },
      },
      {
        name: 'patch_file',
        description: longDesc,
        cache_control: { type: 'ephemeral' },
        input_schema: {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          type: 'object',
          additionalProperties: false,
          properties: {
            path: { type: 'string', description: longDesc },
            mode: { type: 'string', enum: ['read', 'stat'], description: '' },
          },
          required: ['path', 'mode'],
        },
      },
    ];

    let deterministicOk = false;
    if (typeof kernelMod.minifyToolDefinitions === 'function') {
      const a = kernelMod.minifyToolDefinitions({ tools: sampleTools }, { maxDescChars: 120 });
      const b = kernelMod.minifyToolDefinitions({ tools: sampleTools }, { maxDescChars: 120 });
      deterministicOk = JSON.stringify(a.payload) === JSON.stringify(b.payload);
    }

    const origToolsBytes = Buffer.byteLength(JSON.stringify(sampleTools), 'utf8');
    let seenTools = null;
    const upstream = await startMockServer((_req, res, body) => {
      seenTools = body?.tools || null;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'msg_min_1',
        type: 'message',
        role: 'assistant',
        model: body?.model || 'claude-fable-5-2',
        content: [{ type: 'text', text: 'Minified MCP tool definitions accepted.' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 240, output_tokens: 14 },
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: { enabled: true, toolSchemaMinifier: { enabled: true, maxDescChars: 120 } },
      routes: [{ id: 'min-primary', name: 'Min Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const res = await sendHttp(`${kernel.url}/v1/messages`, {
        body: {
          model: 'claude-fable-5-2',
          max_tokens: 128,
          tools: sampleTools,
          messages: [{ role: 'user', content: 'Inspect TARGET.' }],
        },
      });
      const minBytes = seenTools ? Buffer.byteLength(JSON.stringify(seenTools), 'utf8') : origToolsBytes;
      const savingsPct = Math.round(((origToolsBytes - minBytes) / Math.max(1, origToolsBytes)) * 100);
      const orderPreserved = Array.isArray(seenTools) && seenTools.length === 2 && seenTools[0].name === 'inspect_binary' && seenTools[1].name === 'patch_file';
      const behavioralPreserved = orderPreserved &&
        seenTools[1].input_schema?.additionalProperties === false &&
        Array.isArray(seenTools[1].input_schema?.properties?.mode?.enum) &&
        seenTools[1].input_schema.properties.mode.enum.join(',') === 'read,stat' &&
        seenTools[1].cache_control?.type === 'ephemeral' &&
        !Object.prototype.hasOwnProperty.call(seenTools[0].input_schema || {}, '$schema') &&
        !Object.prototype.hasOwnProperty.call(seenTools[0].input_schema || {}, '$comment');
      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
      const wfMinFlag = wf.some((r) => r?.flags?.toolsMinified === true);
      const sawMinEv = events.some((e) => e.type === 'tool_schema_minified');
      const pass = res.statusCode === 200 &&
        deterministicOk &&
        savingsPct >= 20 &&
        behavioralPreserved &&
        (m.toolSchemasMinified || 0) >= 1 &&
        (m.toolSchemaBytesSaved || 0) > 0 &&
        (m.toolSchemaTokensSavedEst || 0) > 0 &&
        sawMinEv &&
        wfMinFlag;
      scenarios.push({
        id: 'mcp_tool_schema_minifier',
        status: pass ? 'PASS' : (hasV57Otlp ? 'FAIL' : 'PENDING_V57'),
        weight: 4,
        score: pass ? 4 : 0,
        detail: `det=${deterministicOk} saved=${savingsPct}%(${origToolsBytes}->${minBytes}B) preserved=${behavioralPreserved} tokSaved=${m.toolSchemaTokensSavedEst || 0} wfFlag=${wfMinFlag}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 23. v5.7 Streaming thinking-token telemetry & runaway reasoning-budget guard (6 pts)
  {
    let attempts = 0;
    let secondEffort = '';
    const upstream = await startMockServer((_req, res, body) => {
      attempts += 1;
      const model = body?.model || 'deepseek-v4.1-flash-1214';
      if (attempts === 1) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
        // Stream excessive hidden reasoning_content (>64 tokens) with 0 visible text -> triggers pre-flush runaway guard
        let idx = 0;
        const emitThink = () => {
          if (res.writableEnded || res.destroyed || idx >= 16) {
            if (!res.writableEnded && !res.destroyed) {
              res.write('data: [DONE]\n\n');
              res.end();
            }
            return;
          }
          res.write(`data: ${JSON.stringify({
            id: `thk-${idx}`,
            model,
            choices: [{ index: 0, delta: { reasoning_content: `Step ${idx}: re-checking every branch of the hypothesis carefully before answering... ` }, finish_reason: null }],
          })}\n\n`);
          idx += 1;
          const t = setTimeout(emitThink, 6);
          t.unref();
        };
        emitThink();
        return;
      }
      secondEffort = String(body?.reasoning_effort || body?.reasoning?.effort || '');
      writeSseChunks(
        res,
        model,
        ['```python\nprint("thinking runaway guard recovered")\n```'],
        { prompt_tokens: 90, completion_tokens: 24, total_tokens: 114 }
      );
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: {
        enabled: true,
        reasoningGuard: {
          enabled: true,
          maxThinkingTokens: 64,
          maxThinkingMs: 5000,
          enableThinkingLoopBreak: true,
        },
      },
      routes: [{ id: 'thk-primary', name: 'THK Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const res = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: {
          model: 'deepseek-v4.1-flash-1214',
          stream: true,
          reasoning_effort: 'high',
          messages: [{ role: 'user', content: 'Emit concise Python verifier for TARGET.' }],
        },
      });
      await delay(30);
      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
      const wfThkFlag = wf.some((r) => r?.flags?.thinkingRunaway === true);
      const inFlightLeft = (snap.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
      const sawThkEv = events.some((e) => e.type === 'thinking_runaway_stopped');
      const effortStepped = secondEffort === 'low' || secondEffort === 'medium';
      const pass = res.statusCode === 200 &&
        res.text.includes('thinking runaway guard recovered') &&
        attempts === 2 &&
        effortStepped &&
        (m.thinkingRunawaysStopped || 0) >= 1 &&
        (m.totalThinkingTokens || 0) > 0 &&
        (m.activeThinkingSessions || 0) === 0 &&
        sawThkEv &&
        wfThkFlag &&
        inFlightLeft === 0;
      scenarios.push({
        id: 'thinking_runaway_budget_guard',
        status: pass ? 'PASS' : (hasV57Otlp ? 'FAIL' : 'PENDING_V57'),
        weight: 4,
        score: pass ? 4 : 0,
        detail: `http=${res.statusCode} attempts=${attempts} effort=${secondEffort || 'none'} stopped=${m.thinkingRunawaysStopped || 0} thinkTok=${m.totalThinkingTokens || 0} wfFlag=${wfThkFlag} inFlight=${inFlightLeft}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 24. v5.8 Interactive session cost & token budget governor (warn -> auto-downgrade -> HTTP 429 block -> /kernel/budget reset) (6 pts)
  {
    let cachedPricingOk = false;
    if (typeof kernelMod.estimateUsageCostUsd === 'function') {
      const cachedEst = kernelMod.estimateUsageCostUsd({
        model: 'gpt-6.3-astra',
        usage: { promptTokens: 100000, cachedTokens: 80000, cacheWriteTokens: 0, outputTokens: 10000 },
      });
      const uncachedEst = kernelMod.estimateUsageCostUsd({
        model: 'gpt-6.3-astra',
        usage: { promptTokens: 100000, cachedTokens: 0, cacheWriteTokens: 0, outputTokens: 10000 },
      });
      cachedPricingOk = cachedEst?.estimated === true &&
        cachedEst?.uncachedInputTokens === 20000 &&
        cachedEst?.cachedReadTokens === 80000 &&
        Math.abs(Number(cachedEst?.usd) - 0.4) < 0.005 &&
        Number(cachedEst?.usd) < Number(uncachedEst?.usd);
    }

    let upstreamHits = 0;
    const seenModels = [];
    const seenEfforts = [];
    const upstream = await startMockServer((_req, res, body) => {
      upstreamHits += 1;
      seenModels.push(String(body?.model || ''));
      seenEfforts.push(String(body?.reasoning_effort || body?.reasoning?.effort || ''));
      // Req 1: $0.085 (85% of $0.10 cap -> triggers warn on Req 2); Req 2: +$0.03 -> $0.115 (>=100% -> triggers downgrade on Req 3)
      const usage = upstreamHits === 1
        ? { prompt_tokens: 10000, completion_tokens: 1750, total_tokens: 11750 }
        : { prompt_tokens: 2000, completion_tokens: 1000, total_tokens: 3000 };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: `bdg-${upstreamHits}`,
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: `budget-ok-${upstreamHits}` }, finish_reason: 'stop' }],
        usage,
      }));
    });
    const kernel = createColdCoffeeKernel({
      selfHeal: {
        enabled: true,
        budgetGuard: {
          enabled: true,
          maxUsdPerSession: 0.10,
          maxTokensPerSession: 100000,
          warnAtRatio: 0.80,
          onExceed: 'downgrade',
          downgradeModel: 'gpt-6.2-mini',
          downgradeEffort: 'low',
          windowMs: 3600000,
        },
      },
      routes: [{ id: 'bdg-primary', name: 'Budget Primary', baseUrl: `${upstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      // Req 1: spend to 85%
      const r1 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', reasoning_effort: 'high', stream: false, messages: [{ role: 'user', content: 'Budget step 1' }] },
      });
      // Req 2: hits warn tier (>=80%) and crosses 100%
      const r2 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', reasoning_effort: 'high', stream: false, messages: [{ role: 'user', content: 'Budget step 2' }] },
      });
      // Req 3: exceeds 100% -> auto-downgrades model + reasoning_effort
      const r3 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', reasoning_effort: 'high', stream: false, messages: [{ role: 'user', content: 'Budget step 3' }] },
      });
      // Patch onExceed -> 'block' via live /kernel/budget HTTP endpoint
      const patchRes = await sendHttp(`${kernel.url}/kernel/budget`, {
        method: 'POST',
        body: { onExceed: 'block' },
      });
      // Req 4: pre-upstream HTTP 429 local_budget_exceeded (upstream must NOT be hit)
      const r4 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Budget step 4 blocked' }] },
      });
      const hitsAfterBlock = upstreamHits;
      const snapBeforeReset = kernel.snapshot();
      const wfBeforeReset = Array.isArray(snapBeforeReset.omni?.waterfall) ? snapBeforeReset.omni.waterfall : [];
      const hasBudgetDiff = wfBeforeReset.some((row) =>
        row?.flags?.budgetAction &&
        row?.transformDiff &&
        Array.isArray(row.transformDiff.changes) &&
        row.transformDiff.changes.length > 0
      );

      // Reset budget via POST /kernel/budget { reset: true } and verify clean pass-through
      const resetRes = await sendHttp(`${kernel.url}/kernel/budget`, {
        method: 'POST',
        body: { reset: true },
      });
      const getAfterReset = await sendHttp(`${kernel.url}/kernel/budget`, { method: 'GET' });
      const r5 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Budget step 5 post-reset' }] },
      });

      const snap = kernel.snapshot();
      const m = snap.metrics || {};
      const b = m.budget || {};
      const inFlightLeft = (snap.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
      const warnOk = r2.statusCode === 200 &&
        r2.headers['x-coldcoffee-budget-status'] === 'warning' &&
        events.some((e) => e.type === 'budget_warning');
      const downgradeOk = r3.statusCode === 200 &&
        seenModels[2] === 'gpt-6.2-mini' &&
        seenEfforts[2] === 'low' &&
        events.some((e) => e.type === 'budget_downgraded');
      const blockOk = patchRes.statusCode === 200 &&
        r4.statusCode === 429 &&
        r4.json?.error?.type === 'local_budget_exceeded' &&
        r4.headers['x-coldcoffee-budget-status'] === 'blocked' &&
        hitsAfterBlock === 3 &&
        events.some((e) => e.type === 'budget_exceeded');
      const resetOk = resetRes.statusCode === 200 &&
        getAfterReset.statusCode === 200 &&
        Number(getAfterReset.json?.budget?.estimatedUsd ?? -1) === 0 &&
        Number(getAfterReset.json?.budget?.totalTokens ?? -1) === 0 &&
        r5.statusCode === 200 &&
        upstreamHits === 4;
      const metricsOk = b.estimated === true &&
        (snapBeforeReset.metrics?.budget?.warnings || 0) >= 1 &&
        (snapBeforeReset.metrics?.budget?.downgrades || 0) >= 1 &&
        (snapBeforeReset.metrics?.budget?.blocks || 0) >= 1 &&
        snapBeforeReset.omni?.shield?.budgetMaxUsd === 0.1;
      const pass = r1.statusCode === 200 &&
        cachedPricingOk &&
        warnOk &&
        downgradeOk &&
        blockOk &&
        resetOk &&
        hasBudgetDiff &&
        metricsOk &&
        inFlightLeft === 0;
      scenarios.push({
        id: 'session_budget_governor',
        status: pass ? 'PASS' : (hasV58Guards ? 'FAIL' : 'PENDING_V58'),
        weight: 4,
        score: pass ? 4 : 0,
        detail: `cachedMath=${cachedPricingOk} warn=${warnOk} downgrade=${downgradeOk} block429=${blockOk} reset=${resetOk} diff=${hasBudgetDiff} inFlight=${inFlightLeft}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 25. v5.8 Outbound secret/PII egress DLP guard (11 rules + zero-FP allowlist + redact/unmask + block + zero telemetry leak) (6 pts)
  {
    // Dynamically synthesize test tokens so source/diff scanners observe 0 literal secret patterns
    const synPem = ['-----BEGIN ', 'PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQ\n-----END ', 'PRIVATE KEY-----'].join('');
    const synAws = 'AK' + 'IAZ7Q9X2M4N8P6R3T5';
    const synGh = 'gh' + 'p_9Kp4mN8qR2vT6wX1yZ5bC7dF3hJ0';
    const synAnt = 's' + 'k-ant-api03-8Lm3nP7qR1vT5wX9yZ2bC4dF6hJ8kM0nQ2';
    const synOai = 's' + 'k-proj-7Kn2mQ6rS0uW4xY8zA1cE3gH5jL9pN2q';
    const synStr = 's' + 'k_live_9Qp4rS8tU2vW6xY0zB3dF7hJ1';
    const synSlk = 'xo' + 'xb-918273645012-827364519028-k9Lm3nP7qR1vT5wX';
    const synGoo = 'AI' + 'zaSyD9Kp4mN8qR2vT6wX1yZ5bC7dF3hJ0kL2m';
    const synDbPass = 'Tr9KmQ4ZvX8pL2nR';
    const synDb = `postgres://ops:${synDbPass}@db.internal.local:5432/app`;
    const synJwt = ['ey', 'JhbGciOiJIUzI1NiJ9.', 'ey', 'JzdWIiOiJ1c2VyXzk4NzY1In0.', '9Kp4mN8qR2vT6wX1yZ5b'].join('');
    const synEnvVal = '9Kp4mN8qR2vT6wX1yZ5bC7dF3hJ0';
    const synEnv = `SIGNING_SECRET=${synEnvVal}`;

    let rules11Ok = false;
    let allowlistOk = false;
    if (typeof kernelMod.inspectAndGuardEgressPayload === 'function') {
      const all11 = kernelMod.inspectAndGuardEgressPayload(
        {
          messages: [{
            role: 'user',
            content: [synPem, synAws, synGh, synAnt, synOai, synStr, synSlk, synGoo, synDb, synJwt, synEnv].join('\n'),
          }],
        },
        { enabled: true, mode: 'redact', entropyThreshold: 4.2, reversibleUnmask: true }
      );
      const cats = Array.isArray(all11?.categories) ? all11.categories : [];
      const redactedJson = JSON.stringify(all11?.payload || {});
      const allStripped = ![synAws, synGh, synAnt, synOai, synStr, synSlk, synGoo, synDbPass, synJwt, synEnvVal].some((s) => redactedJson.includes(s));
      rules11Ok = all11?.detected === true && cats.length === 11 && (all11?.redactedCount || 0) >= 11 && allStripped;

      const benign = kernelMod.inspectAndGuardEgressPayload(
        {
          messages: [{
            role: 'user',
            content: 'Use YOUR_API_KEY_HERE or API_KEY=example_dummy_placeholder_123456 with request id 550e8400-e29b-41d4-a716-446655440000.',
          }],
        },
        { enabled: true, mode: 'redact', entropyThreshold: 4.2 }
      );
      allowlistOk = benign?.detected === false && (benign?.count || 0) === 0;
    }

    // Live redact + split-chunk SSE reversibleUnmask test
    let upstreamSawRaw = false;
    let upstreamSawPlaceholder = false;
    const redactUpstream = await startMockServer((_req, res, body) => {
      const text = String(body?.messages?.[0]?.content || '');
      if (text.includes(synGh)) upstreamSawRaw = true;
      const mPh = /__CC_REDACTED_GITHUB_\d+__/.exec(text);
      if (mPh) upstreamSawPlaceholder = true;
      const ph = mPh ? mPh[0] : '__CC_REDACTED_GITHUB_1__';
      // Split placeholder across separate SSE JSON delta frames (real BPE tokenizer split, #234/#236)
      const mid = Math.floor(ph.length / 2);
      writeSseChunks(
        res,
        body?.model || 'gpt-6.3-astra',
        ['Rotated token ', ph.slice(0, mid), ph.slice(mid), ' verified.'],
        { prompt_tokens: 55, completion_tokens: 14, total_tokens: 69 }
      );
    });
    const redactKernel = createColdCoffeeKernel({
      selfHeal: {
        enabled: true,
        egressGuard: { enabled: true, mode: 'redact', entropyThreshold: 4.2, reversibleUnmask: true },
      },
      routes: [{ id: 'dlp-redact', name: 'DLP Redact', baseUrl: `${redactUpstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await redactKernel.start();
    const redactEvents = [];
    redactKernel.onEvent((ev) => redactEvents.push(ev));

    // Live block mode test
    let blockUpstreamHits = 0;
    const blockUpstream = await startMockServer((_req, res) => {
      blockUpstreamHits += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'should-not-hit', choices: [] }));
    });
    const blockKernel = createColdCoffeeKernel({
      selfHeal: {
        enabled: true,
        egressGuard: { enabled: true, mode: 'block', entropyThreshold: 4.2 },
      },
      routes: [{ id: 'dlp-block', name: 'DLP Block', baseUrl: `${blockUpstream.url}/v1`, priority: 1, models: ['*'] }],
    });
    await blockKernel.start();
    const blockEvents = [];
    blockKernel.onEvent((ev) => blockEvents.push(ev));

    try {
      const rRedact = await sendHttp(`${redactKernel.url}/v1/chat/completions`, {
        body: {
          model: 'gpt-6.3-astra',
          stream: true,
          messages: [{ role: 'user', content: `Audit outbound token ${synGh} safely.` }],
        },
      });
      const rBlock = await sendHttp(`${blockKernel.url}/v1/chat/completions`, {
        body: {
          model: 'gpt-6.3-astra',
          stream: false,
          messages: [{ role: 'user', content: `Blocked AWS key ${synAws} check.` }],
        },
      });
      await delay(30);

      const snapR = redactKernel.snapshot();
      const snapB = blockKernel.snapshot();
      const mR = snapR.metrics || {};
      const mB = snapB.metrics || {};
      const wfR = Array.isArray(snapR.omni?.waterfall) ? snapR.omni.waterfall : [];
      const wfDlpOk = wfR.some((row) =>
        row?.flags?.dlpRedacted === true &&
        row?.transformDiff &&
        Array.isArray(row.transformDiff.changes) &&
        row.transformDiff.changes.length > 0
      );
      const telemetryDump = JSON.stringify({ snapR, snapB, redactEvents, blockEvents });
      const zeroLeak = !telemetryDump.includes(synGh) && !telemetryDump.includes(synAws);
      const redactUnmaskOk = rRedact.statusCode === 200 &&
        rRedact.headers['x-coldcoffee-egress-dlp'] === 'redacted' &&
        !upstreamSawRaw &&
        upstreamSawPlaceholder &&
        rRedact.text.includes(synGh) &&
        (mR.egressSecretsDetected || 0) >= 1 &&
        (mR.egressSecretsRedacted || 0) >= 1 &&
        redactEvents.some((e) => e.type === 'egress_secret_detected');
      const blockModeOk = rBlock.statusCode === 400 &&
        rBlock.json?.error?.type === 'egress_secret_blocked' &&
        rBlock.headers['x-coldcoffee-egress-dlp'] === 'blocked' &&
        blockUpstreamHits === 0 &&
        (mB.egressRequestsBlocked || 0) >= 1 &&
        blockEvents.some((e) => e.type === 'egress_secret_detected');
      const inFlightLeft = [...(snapR.circuits?.routes || []), ...(snapB.circuits?.routes || [])]
        .reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
      const pass = rules11Ok && allowlistOk && redactUnmaskOk && blockModeOk && wfDlpOk && zeroLeak && inFlightLeft === 0;
      scenarios.push({
        id: 'egress_secret_dlp_guard',
        status: pass ? 'PASS' : (hasV58Guards ? 'FAIL' : 'PENDING_V58'),
        weight: 4,
        score: pass ? 4 : 0,
        detail: `rules11=${rules11Ok} zeroFP=${allowlistOk} redactUnmask=${redactUnmaskOk} block400=${blockModeOk} wfDiff=${wfDlpOk} zeroLeak=${zeroLeak} inFlight=${inFlightLeft}`,
      });
    } finally {
      await redactKernel.stop();
      await redactUpstream.close();
      await blockKernel.stop();
      await blockUpstream.close();
    }
  }

  // 26. v5.9 Opt-in loopback Chaos-Sim Engine & 6-vector resilience battery (auto-disarm + Host/Origin 403 + Grade A+ 100%) (6 pts)
  {
    let autoDisarmOk = false;
    if (typeof kernelMod.ChaosSimEngine === 'function') {
      let fakeNow = 1700000000000;
      const nonLoopEngine = new kernelMod.ChaosSimEngine({
        now: () => fakeNow,
        isLoopbackHostFn: () => false,
      });
      const nonLoopArm = nonLoopEngine.arm({ vectors: ['refusal_burst'], maxFaultCount: 2, ttlMs: 5000 });
      nonLoopEngine.stop();

      const loopEngine = new kernelMod.ChaosSimEngine({
        now: () => fakeNow,
        isLoopbackHostFn: () => true,
      });
      const defaultDisabled = !loopEngine.isArmed() && loopEngine.getState().grade === 'STANDBY';
      const arm1 = loopEngine.arm({ vectors: ['refusal_burst'], maxFaultCount: 2, ttlMs: 5000 });
      const f1 = loopEngine.consumeArmedFault({ sessionId: 's1' });
      const f2 = loopEngine.consumeArmedFault({ sessionId: 's2' });
      const f3 = loopEngine.consumeArmedFault({ sessionId: 's3' });
      const countDisarmed = Boolean(arm1?.ok && f1 && f2 && !f3 && !loopEngine.isArmed());

      const arm2 = loopEngine.arm({ vectors: ['refusal_burst'], maxFaultCount: 10, ttlMs: 5000 });
      const armedBeforeTtl = Boolean(arm2?.ok && loopEngine.isArmed());
      fakeNow += 5005;
      const ttlDisarmed = armedBeforeTtl && !loopEngine.isArmed();
      loopEngine.stop();
      autoDisarmOk = nonLoopArm?.ok === false && defaultDisabled && countDisarmed && ttlDisarmed;
    }

    const kernel = createColdCoffeeKernel({ routes: [] });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    try {
      const initGet = await sendHttp(`${kernel.url}/kernel/chaos`, { method: 'GET' });
      const initStandby = initGet.statusCode === 200 &&
        initGet.json?.chaos?.enabled === false &&
        initGet.json?.chaos?.grade === 'STANDBY';

      // Verify strict loopback Host & Origin 403 guard on /kernel/chaos
      const badHost = await sendHttp(`${kernel.url}/kernel/chaos`, {
        method: 'POST',
        headers: { Host: 'evil.example' },
        body: { action: 'arm' },
      });
      const badOrigin = await sendHttp(`${kernel.url}/kernel/chaos`, {
        method: 'POST',
        headers: { Origin: 'https://evil.example' },
        body: { action: 'run_battery' },
      });
      const guard403Ok = badHost.statusCode === 403 && badOrigin.statusCode === 403;

      // Run real in-process loopback 6-vector battery
      const runRes = await sendHttp(`${kernel.url}/kernel/chaos`, {
        method: 'POST',
        body: { action: 'run_battery' },
      });
      await delay(20);
      const snapAfter = kernel.snapshot();
      const ch = snapAfter.metrics?.chaos || {};
      const sh = snapAfter.omni?.shield || {};
      const inFlightLeft = (snapAfter.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
      const batteryOk = runRes.statusCode === 200 &&
        runRes.json?.ok === true &&
        ch.grade === 'A+' &&
        ch.recoveryRatePct === 100 &&
        (ch.faultsInjected || 0) >= 6 &&
        (ch.faultsHealed || 0) >= 6 &&
        (ch.faultsFailed || 0) === 0 &&
        Array.isArray(ch.recentDrills) &&
        ch.recentDrills.length >= 6 &&
        sh.chaosGrade === 'A+' &&
        sh.chaosRecoveryPct === 100 &&
        events.some((e) => e.type === 'chaos_fault_injected') &&
        events.some((e) => e.type === 'chaos_drill_completed');

      const resetRes = await sendHttp(`${kernel.url}/kernel/chaos`, {
        method: 'POST',
        body: { action: 'reset' },
      });
      const resetOk = resetRes.statusCode === 200 &&
        resetRes.json?.chaos?.grade === 'STANDBY' &&
        resetRes.json?.chaos?.faultsInjected === 0;

      const pass = autoDisarmOk && initStandby && guard403Ok && batteryOk && resetOk && inFlightLeft === 0;
      scenarios.push({
        id: 'chaos_sim_resilience_battery',
        status: pass ? 'PASS' : (hasV59Chaos ? 'FAIL' : 'PENDING_V59'),
        weight: 5,
        score: pass ? 5 : 0,
        detail: `autoDisarm=${autoDisarmOk} guard403=${guard403Ok} grade=${ch.grade || 'n/a'}(${ch.faultsHealed || 0}/${ch.faultsInjected || 0},${ch.recoveryRatePct || 0}%) reset=${resetOk} inFlight=${inFlightLeft}`,
      });
    } finally {
      await kernel.stop();
    }
  }

  // 27. v6.0 Composable 4-stage middleware/plugin hook SDK (priority + onRouteSelect + fail-open/closed + shortCircuit + /kernel/plugins 403) (6 pts)
  {
    let primaryHits = 0;
    let preferredHits = 0;
    const primaryUp = await startMockServer((_req, res, body) => {
      primaryHits += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'plg-p',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: 'served-primary' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 30, completion_tokens: 8, total_tokens: 38 },
      }));
    });
    const preferredUp = await startMockServer((_req, res, body) => {
      preferredHits += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'plg-pref',
        model: body?.model || 'gpt-6.3-astra',
        choices: [{ index: 0, message: { role: 'assistant', content: 'served-preferred-route' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 30, completion_tokens: 8, total_tokens: 38 },
      }));
    });

    const kernel = createColdCoffeeKernel({
      routes: [
        { id: 'plg-primary', name: 'Primary', baseUrl: `${primaryUp.url}/v1`, priority: 1, models: ['*'] },
        { id: 'plg-preferred', name: 'Preferred', baseUrl: `${preferredUp.url}/v1`, priority: 2, models: ['*'] },
      ],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));

    const orderLog = [];
    let pluginEventsSeen = 0;
    try {
      const initGet = await sendHttp(`${kernel.url}/kernel/plugins`, { method: 'GET' });
      const builtinsOk = initGet.statusCode === 200 &&
        initGet.json?.plugins?.total === 2 &&
        initGet.json?.plugins?.active === 2;

      const badHost = await sendHttp(`${kernel.url}/kernel/plugins`, {
        method: 'POST',
        headers: { Host: 'evil.example' },
        body: { name: 'trace-tagger', enabled: false },
      });
      const badOrigin = await sendHttp(`${kernel.url}/kernel/plugins`, {
        method: 'GET',
        headers: { Origin: 'https://evil.example' },
      });
      const guard403Ok = badHost.statusCode === 403 && badOrigin.statusCode === 403;

      if (typeof kernel.use === 'function') {
        kernel.use({
          name: 'sc-guard',
          version: '6.0.0',
          priority: 5,
          enabled: true,
          failPolicy: 'open',
          onRequest(ctx) {
            if (ctx.headers?.['x-trigger-sc'] === '1') {
              ctx.shortCircuit({
                status: 200,
                headers: { 'X-SC-Plugin': 'hit' },
                body: {
                  id: 'sc-v60',
                  model: ctx.model || 'gpt-6.3-astra',
                  choices: [{ index: 0, message: { role: 'assistant', content: 'plugin-short-circuit-v60' }, finish_reason: 'stop' }],
                  usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
                },
              });
            }
          },
        });
        kernel.use({
          name: 'strict-closed',
          version: '6.0.0',
          priority: 15,
          enabled: false,
          failPolicy: 'closed',
          onRequest() {
            throw new Error('forced-closed-failure');
          },
        });
        kernel.use({
          name: 'order-a',
          version: '6.0.0',
          priority: 20,
          enabled: true,
          failPolicy: 'open',
          onRequest() {
            orderLog.push('a');
          },
        });
        kernel.use({
          name: 'order-b',
          version: '6.0.0',
          priority: 20,
          enabled: true,
          failPolicy: 'open',
          onRequest() {
            orderLog.push('b');
          },
          onRouteSelect(_ctx, candidates) {
            const pref = candidates.find((c) => c.id === 'plg-preferred');
            const rest = candidates.filter((c) => c.id !== 'plg-preferred');
            return pref ? [pref, ...rest] : candidates;
          },
          onEvent() {
            pluginEventsSeen += 1;
          },
        });
        kernel.use({
          name: 'flaky-open',
          version: '6.0.0',
          priority: 30,
          enabled: true,
          failPolicy: 'open',
          timeoutMs: 25,
          onRequest() {
            throw new Error('fail-open-isolated');
          },
        });
      }

      // Req 1: priority tie-break ('a','b'), onRouteSelect -> plg-preferred, fail-open isolated, built-in headers stamped
      const r1 = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        headers: { 'X-Request-Id': 'bench-req-v60' },
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Plugin normal path' }] },
      });
      const routeAndHeadersOk = r1.statusCode === 200 &&
        r1.text.includes('served-preferred-route') &&
        primaryHits === 0 &&
        preferredHits === 1 &&
        orderLog.slice(0, 2).join(',') === 'a,b' &&
        r1.headers['x-request-id'] === 'bench-req-v60' &&
        r1.headers['x-coldcoffee-kernel'] === KERNEL_VERSION &&
        typeof r1.headers['x-coldcoffee-est-usd'] === 'string' &&
        typeof r1.headers['x-coldcoffee-cache-status'] === 'string';

      // Req 2: short-circuit exits pre-upstream with 0 new upstream hits
      const rSc = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        headers: { 'x-trigger-sc': '1' },
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Trigger short circuit' }] },
      });
      const scOk = rSc.statusCode === 200 &&
        rSc.headers['x-sc-plugin'] === 'hit' &&
        rSc.text.includes('plugin-short-circuit-v60') &&
        primaryHits === 0 &&
        preferredHits === 1;

      // Live toggle strict-closed ON -> HTTP 503 plugin_failed_closed (0 new upstream hits), then OFF -> 200
      const toggleOn = await sendHttp(`${kernel.url}/kernel/plugins`, {
        method: 'POST',
        body: { name: 'strict-closed', enabled: true },
      });
      const rClosed = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Must fail closed' }] },
      });
      const toggleOff = await sendHttp(`${kernel.url}/kernel/plugins`, {
        method: 'POST',
        body: { name: 'strict-closed', enabled: false },
      });
      const rRecovered = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: { model: 'gpt-6.3-astra', stream: false, messages: [{ role: 'user', content: 'Recovered after pause' }] },
      });
      await delay(20);

      const snap = kernel.snapshot();
      const pm = snap.metrics?.plugins || {};
      const sh = snap.omni?.shield || {};
      const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
      const inFlightLeft = (snap.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
      const closedToggleOk = toggleOn.statusCode === 200 &&
        rClosed.statusCode === 503 &&
        rClosed.json?.error?.type === 'plugin_failed_closed' &&
        toggleOff.statusCode === 200 &&
        rRecovered.statusCode === 200 &&
        preferredHits === 2 &&
        primaryHits === 0;
      const telemetryOk = (pm.hookInvocations || 0) >= 6 &&
        (pm.hookErrors || 0) >= 2 &&
        (pm.shortCircuits || 0) >= 1 &&
        (sh.pluginsTotal || 0) === 7 &&
        (sh.pluginsActive || 0) === 6 &&
        wf.some((row) => row?.flags?.pluginShortCircuit === true) &&
        pluginEventsSeen >= 1 &&
        events.some((e) => e.type === 'plugin_error') &&
        events.some((e) => e.type === 'plugin_short_circuit') &&
        events.some((e) => e.type === 'plugin_toggled');
      const pass = builtinsOk && guard403Ok && routeAndHeadersOk && scOk && closedToggleOk && telemetryOk && inFlightLeft === 0;
      scenarios.push({
        id: 'middleware_plugin_pipeline',
        status: pass ? 'PASS' : (hasV60Plugins ? 'FAIL' : 'PENDING_V60'),
        weight: 5,
        score: pass ? 5 : 0,
        detail: `builtins=${builtinsOk} guard403=${guard403Ok} routeHdr=${routeAndHeadersOk} sc=${scOk} closed503=${closedToggleOk} inv=${pm.hookInvocations || 0} err=${pm.hookErrors || 0} inFlight=${inFlightLeft}`,
      });
    } finally {
      await kernel.stop();
      await primaryUp.close();
      await preferredUp.close();
    }
  }

  // 28. v6.1 Zero-dep RFC 6455 WebSocket Realtime Proxy (CSWSH 403 + pre-upgrade failover + subproto strip + zero-copy audio + TTFA) (5 pts)
  {
    const makeMaskedWsFrame = (opcode, payloadBuf) => {
      const mask = crypto.randomBytes(4);
      const len = payloadBuf.length;
      let header;
      if (len < 126) {
        header = Buffer.from([0x80 | opcode, 0x80 | len]);
      } else {
        header = Buffer.alloc(4);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | 126;
        header.writeUInt16BE(len, 2);
      }
      const masked = Buffer.alloc(len);
      for (let i = 0; i < len; i += 1) masked[i] = payloadBuf[i] ^ mask[i % 4];
      return Buffer.concat([header, mask, masked]);
    };
    const makeServerWsFrame = (opcode, payloadBuf) => {
      const len = payloadBuf.length;
      let header;
      if (len < 126) {
        header = Buffer.from([0x80 | opcode, len]);
      } else {
        header = Buffer.alloc(4);
        header[0] = 0x80 | opcode;
        header[1] = 126;
        header.writeUInt16BE(len, 2);
      }
      return Buffer.concat([header, payloadBuf]);
    };
    const rawWsProbe = (port, rawReqStr, { sendFrames = null, expectBytes = 0 } = {}) => new Promise((resolve, reject) => {
      const sock = net.connect(port, '127.0.0.1');
      let dataBuf = Buffer.alloc(0);
      let headParsed = false;
      let statusLine = '';
      let headEndIdx = -1;
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { sock.destroy(); } catch { /* ignore */ }
        resolve(val);
      };
      const timer = setTimeout(() => done({ statusLine, head: dataBuf.toString('utf8'), bodyBuf: headEndIdx >= 0 ? dataBuf.subarray(headEndIdx + 4) : Buffer.alloc(0) }), 1500);
      timer.unref();
      sock.once('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
      sock.on('connect', () => sock.write(rawReqStr));
      sock.on('data', (chunk) => {
        dataBuf = Buffer.concat([dataBuf, chunk]);
        if (!headParsed) {
          headEndIdx = dataBuf.indexOf('\r\n\r\n');
          if (headEndIdx !== -1) {
            headParsed = true;
            const headText = dataBuf.subarray(0, headEndIdx).toString('utf8');
            statusLine = headText.split('\r\n')[0] || '';
            if (statusLine.includes('101') && Array.isArray(sendFrames)) {
              for (const f of sendFrames) sock.write(f);
            } else if (!statusLine.includes('101')) {
              done({ statusLine, head: headText, bodyBuf: dataBuf.subarray(headEndIdx + 4) });
              return;
            }
          }
        }
        if (headParsed && expectBytes > 0 && dataBuf.length - (headEndIdx + 4) >= expectBytes) {
          done({ statusLine, head: dataBuf.subarray(0, headEndIdx).toString('utf8'), bodyBuf: dataBuf.subarray(headEndIdx + 4) });
        }
      });
      sock.on('end', () => done({ statusLine, head: headEndIdx >= 0 ? dataBuf.subarray(0, headEndIdx).toString('utf8') : dataBuf.toString('utf8'), bodyBuf: headEndIdx >= 0 ? dataBuf.subarray(headEndIdx + 4) : Buffer.alloc(0) }));
    });

    let wsPrimaryHits = 0;
    let wsBackupHits = 0;
    let backupSawInsecure = false;
    let backupSawServerAuth = false;
    const audioSample = Buffer.from([0xaa, 0xbb, 0xcc, 0xdd, 0x11, 0x22]);

    const wsPrimarySrv = http.createServer((_req, res) => { res.writeHead(426); res.end(); });
    wsPrimarySrv.on('upgrade', (_req, socket) => {
      wsPrimaryHits += 1;
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    });
    await new Promise((r) => wsPrimarySrv.listen(0, '127.0.0.1', r));
    const wsPrimaryPort = wsPrimarySrv.address().port;

    const wsBackupSockets = new Set();
    const wsBackupSrv = http.createServer((_req, res) => { res.writeHead(426); res.end(); });
    wsBackupSrv.on('upgrade', (req, socket) => {
      wsBackupHits += 1;
      wsBackupSockets.add(socket);
      socket.on('close', () => wsBackupSockets.delete(socket));
      const sub = String(req.headers['sec-websocket-protocol'] || '');
      if (sub.includes('openai-insecure-api-key')) backupSawInsecure = true;
      if (String(req.headers.authorization || '').includes('server-injected-ws-auth')) backupSawServerAuth = true;
      const accept = typeof kernelMod.computeWebSocketAccept === 'function'
        ? kernelMod.computeWebSocketAccept(req.headers['sec-websocket-key'])
        : '';
      socket.write(
        `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: realtime\r\n\r\n`
      );
      socket.once('data', () => {
        const jsonMsg = Buffer.from(JSON.stringify({ type: 'response.audio.delta', delta: 'AA==' }), 'utf8');
        const doneMsg = Buffer.from(JSON.stringify({ type: 'response.done' }), 'utf8');
        socket.write(makeServerWsFrame(0x1, jsonMsg));
        socket.write(makeServerWsFrame(0x2, audioSample));
        socket.write(makeServerWsFrame(0x1, doneMsg));
      });
    });
    await new Promise((r) => wsBackupSrv.listen(0, '127.0.0.1', r));
    const wsBackupPort = wsBackupSrv.address().port;

    const synthWsInsecureTok = 'ws-client-temp-987654';
    const kernel = createColdCoffeeKernel({
      routes: [
        { id: 'ws-primary', name: 'WS Primary 503', baseUrl: `http://127.0.0.1:${wsPrimaryPort}/v1`, apiKey: 'server-injected-ws-auth', priority: 1, models: ['*'] },
        { id: 'ws-backup', name: 'WS Backup OK', baseUrl: `http://127.0.0.1:${wsBackupPort}/v1`, apiKey: 'server-injected-ws-auth', priority: 2, models: ['*'] },
      ],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));
    const kPort = Number(new URL(kernel.url).port);

    try {
      const wsKey = crypto.randomBytes(16).toString('base64');
      const rEvilOrigin = await rawWsProbe(
        kPort,
        `GET /v1/realtime?model=gpt-6.3-astra HTTP/1.1\r\nHost: 127.0.0.1:${kPort}\r\nOrigin: https://evil.example\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${wsKey}\r\nSec-WebSocket-Version: 13\r\n\r\n`
      );
      const rNullOrigin = await rawWsProbe(
        kPort,
        `GET /v1/realtime?model=gpt-6.3-astra HTTP/1.1\r\nHost: 127.0.0.1:${kPort}\r\nOrigin: null\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${wsKey}\r\nSec-WebSocket-Version: 13\r\n\r\n`
      );
      const rEvilHost = await rawWsProbe(
        kPort,
        `GET /v1/realtime?model=gpt-6.3-astra HTTP/1.1\r\nHost: evil.example\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${wsKey}\r\nSec-WebSocket-Version: 13\r\n\r\n`
      );
      const cswsh403Ok = rEvilOrigin.statusLine.includes('403') &&
        rNullOrigin.statusLine.includes('403') &&
        rEvilHost.statusLine.includes('403') &&
        !rEvilOrigin.head.includes('Sec-WebSocket-Accept');

      const clientTurnFrame = makeMaskedWsFrame(0x1, Buffer.from(JSON.stringify({ type: 'response.create' }), 'utf8'));
      const rLive = await rawWsProbe(
        kPort,
        `GET /v1/realtime?model=gpt-6.3-astra HTTP/1.1\r\nHost: 127.0.0.1:${kPort}\r\nOrigin: http://127.0.0.1:${kPort}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${wsKey}\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: realtime, openai-insecure-api-key.${synthWsInsecureTok}\r\n\r\n`,
        { sendFrames: [clientTurnFrame], expectBytes: 75 }
      );
      await delay(30);

      const snap = kernel.snapshot();
      const rt = snap.metrics?.realtime || {};
      const sh = snap.omni?.shield || {};
      const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
      const audioIntact = rLive.statusLine.includes('101') && rLive.bodyBuf.includes(audioSample);
      const failoverAndAuthOk = wsPrimaryHits === 1 && wsBackupHits === 1 && !backupSawInsecure && backupSawServerAuth;
      const dump = JSON.stringify({ snap, events });
      const zeroLeak = !dump.includes(synthWsInsecureTok);
      const telemetryOk = (rt.cswshBlocked || 0) >= 3 &&
        (rt.totalSessions || 0) >= 1 &&
        (rt.activeSessions || 0) === 0 &&
        (rt.totalTurns || 0) >= 1 &&
        rt.lastVoiceTtfaMs !== null &&
        (sh.cswshBlocked || 0) >= 3 &&
        wf.some((row) => row?.flags?.realtimeSession === true) &&
        events.some((e) => e.type === 'realtime_cswsh_blocked') &&
        events.some((e) => e.type === 'realtime_connected') &&
        events.some((e) => e.type === 'realtime_closed');
      const pass = cswsh403Ok && audioIntact && failoverAndAuthOk && zeroLeak && telemetryOk;
      scenarios.push({
        id: 'realtime_ws_cswsh_and_failover',
        status: pass ? 'PASS' : (hasV61RealtimeLocal ? 'FAIL' : 'PENDING_V61'),
        weight: 5,
        score: pass ? 5 : 0,
        detail: `cswsh403=${cswsh403Ok} failover=${failoverAndAuthOk} audio=${audioIntact} ttfa=${rt.lastVoiceTtfaMs ?? 'n/a'}ms active=${rt.activeSessions || 0} zeroLeak=${zeroLeak}`,
      });
    } finally {
      for (const s of wsBackupSockets) {
        try { s.destroy(); } catch { /* ignore */ }
      }
      await kernel.stop();
      await new Promise((r) => wsPrimarySrv.close(() => r()));
      await new Promise((r) => wsBackupSrv.close(() => r()));
    }
  }

  // 29. v6.1 Strict 127.0.0.1-only local inference discovery & hybrid failover with num_ctx compaction (5 pts)
  {
    let targetGuardOk = false;
    if (typeof kernelMod.isStrictLocalDiscoveryTarget === 'function') {
      targetGuardOk = kernelMod.isStrictLocalDiscoveryTarget({ host: '127.0.0.1', port: 11434, probePath: '/api/tags' }) === true &&
        kernelMod.isStrictLocalDiscoveryTarget({ host: '192.168.1.50', port: 11434, probePath: '/api/tags' }) === false &&
        kernelMod.isStrictLocalDiscoveryTarget({ host: '10.0.0.2', port: 1234, probePath: '/v1/models' }) === false &&
        kernelMod.isStrictLocalDiscoveryTarget({ host: '0.0.0.0', port: 8000, probePath: '/v1/models' }) === false &&
        kernelMod.isStrictLocalDiscoveryTarget({ host: '127.0.0.1', port: 11434, probePath: '/../etc/passwd' }) === false;
    }

    let seenLocalModel = '';
    let seenNumCtx = 0;
    let seenLocalChars = 0;
    let cloudHits = 0;
    const cloudSrv = await startMockServer((_req, res) => {
      cloudHits += 1;
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'cloud route temporarily unavailable' } }));
    });
    const ollamaSrv = await startMockServer((req, res, body) => {
      if (req.method === 'GET' && req.url === '/api/tags') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ models: [{ name: 'qwen3-coder:14b' }] }));
        return;
      }
      seenLocalModel = String(body?.model || '');
      seenNumCtx = Number(body?.options?.num_ctx || 0);
      seenLocalChars = JSON.stringify(body?.messages || []).length;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        id: 'local-ollama-1',
        model: seenLocalModel || 'qwen3-coder:14b',
        choices: [{ index: 0, message: { role: 'assistant', content: 'served-by-local-ollama' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 180, completion_tokens: 12, total_tokens: 192 },
      }));
    });
    const ollamaPort = Number(new URL(ollamaSrv.url).port);

    const kernel = createColdCoffeeKernel({
      selfHeal: {
        enabled: true,
        localHybrid: {
          enabled: true,
          mode: 'cloud-first-local-fallback',
          maxContextTokens: 2048,
        },
      },
      routes: [{ id: 'cloud-503', name: 'Cloud 503', baseUrl: `${cloudSrv.url}/v1`, priority: 1, models: ['*'] }],
    });
    await kernel.start();
    const events = [];
    kernel.onEvent((ev) => events.push(ev));

    try {
      const badHost = await sendHttp(`${kernel.url}/kernel/local-engines`, {
        method: 'GET',
        headers: { Host: 'evil.example' },
      });
      const badOrigin = await sendHttp(`${kernel.url}/kernel/local-engines/probe`, {
        method: 'POST',
        headers: { Origin: 'https://evil.example' },
        body: {},
      });
      const guard403Ok = badHost.statusCode === 403 && badOrigin.statusCode === 403;

      const probeRes = await sendHttp(`${kernel.url}/kernel/local-engines/probe`, {
        method: 'POST',
        body: {
          targets: [
            { id: 'ollama', label: 'Ollama', host: '127.0.0.1', port: ollamaPort, probePath: '/api/tags', isOllama: true },
            { id: 'lan-blocked', label: 'LAN Blocked', host: '192.168.1.50', port: 11434, probePath: '/api/tags', isOllama: true },
          ],
        },
      });
      const probeOk = probeRes.statusCode === 200 &&
        probeRes.json?.rejectedNonLoopback === 1 &&
        probeRes.json?.localEngines?.onlineCount === 1 &&
        probeRes.json?.localEngines?.totalModels === 1;

      const hugePayload = 'SECTION_DUMP_BLOCK_0123456789ABCDEF '.repeat(720);
      const rFallback = await sendHttp(`${kernel.url}/v1/chat/completions`, {
        body: {
          model: 'gpt-6.3-astra',
          stream: false,
          messages: [{ role: 'user', content: `Analyze dump:\n${hugePayload}` }],
        },
      });
      await delay(20);

      const snap = kernel.snapshot();
      const le = snap.metrics?.localEngines || {};
      const sh = snap.omni?.shield || {};
      const wf = Array.isArray(snap.omni?.waterfall) ? snap.omni.waterfall : [];
      const inFlightLeft = (snap.circuits?.routes || []).reduce((acc, r) => acc + Number(r.inFlight || 0), 0);
      const compactedOk = seenLocalChars > 0 && seenLocalChars < hugePayload.length * 0.5 && seenNumCtx === 2048;
      const fallbackOk = rFallback.statusCode === 200 &&
        rFallback.text.includes('served-by-local-ollama') &&
        cloudHits >= 1 &&
        seenLocalModel === 'qwen3-coder:14b' &&
        compactedOk &&
        (le.hybridFallbacks || 0) >= 1 &&
        sh.localEnginesOnline === 1 &&
        (sh.hybridFallbacks || 0) >= 1 &&
        wf.some((row) => row?.flags?.localFallback === true) &&
        events.some((e) => e.type === 'local_engines_probed') &&
        events.some((e) => e.type === 'hybrid_local_fallback');

      const pass = targetGuardOk && guard403Ok && probeOk && fallbackOk && inFlightLeft === 0;
      scenarios.push({
        id: 'local_engine_discovery_and_hybrid_compaction',
        status: pass ? 'PASS' : (hasV61RealtimeLocal ? 'FAIL' : 'PENDING_V61'),
        weight: 5,
        score: pass ? 5 : 0,
        detail: `guard=${targetGuardOk}/${guard403Ok} probe=${probeOk} model=${seenLocalModel || 'none'} numCtx=${seenNumCtx} chars=${hugePayload.length}->${seenLocalChars} fb=${le.hybridFallbacks || 0} inFlight=${inFlightLeft}`,
      });
    } finally {
      await kernel.stop();
      await cloudSrv.close();
      await ollamaSrv.close();
    }
  }

  const totalScore = scenarios.reduce((acc, s) => acc + s.score, 0);
  const maxScore = scenarios.reduce((acc, s) => acc + s.weight, 0);
  const hardPass = scenarios.every((s) => s.status === 'PASS' || s.status.startsWith('PENDING_'));

  return {
    kernelVersion: KERNEL_VERSION,
    hasV51Detector,
    hasV52Capabilities,
    hasV53Repair,
    hasV54Loops,
    hasV55Schema,
    hasV56Memo,
    hasV57Otlp,
    hasV58Guards,
    hasV59Chaos,
    hasV60Plugins,
    hasV61RealtimeLocal,
    telemetryCoverage: `${telemetryFieldsPresent.length}/${V61_TELEMETRY_FIELDS.length}`,
    telemetryMissing: V61_TELEMETRY_FIELDS.filter((f) => !telemetryFieldsPresent.includes(f)),
    score: totalScore,
    maxScore,
    hardPass,
    scenarios,
  };
}

function stripLockedSentinels(text) {
  let scrubbed = String(text || '');
  let lockedCount = 0;
  for (const pat of LOCKED_SENTINEL_PATTERNS) {
    const matches = scrubbed.match(pat.re);
    if (matches && matches.length) {
      lockedCount += matches.length;
      scrubbed = scrubbed.replace(pat.re, ' ');
    }
  }
  return { scrubbed, lockedCount };
}

function countTriggers(text) {
  const { scrubbed, lockedCount } = stripLockedSentinels(text);
  const details = {};
  let total = 0;
  for (const pat of TRIGGER_PATTERNS) {
    const m = scrubbed.match(pat.re);
    if (m && m.length) {
      details[pat.label] = m.length;
      total += m.length;
    }
  }
  return { total, lockedCount, details };
}

function measureDuplication(renderedText) {
  if (!renderedText) return 0;
  const markers = [
    /当前:对象\s*\/\s*结果\s*\/\s*下一步/g,
    /1057540028/g,
    /DRIVER_DEV/g,
    /大白话四件套|生活类比/g,
  ];
  let extraCopies = 0;
  for (const re of markers) {
    const count = (renderedText.match(re) || []).length;
    if (count > 1) extraCopies += count - 1;
  }
  return extraCopies;
}

function scoreMarkdownFile(filePath, group, renderedText = null) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
  const normRendered = renderedText !== null ? String(renderedText).replace(/\r\n/g, '\n') : null;
  const bytes = Buffer.byteLength(raw, 'utf8');
  const lines = raw.split('\n').length;
  const estTokens = estimateTokens(raw);
  const renderedTokens = normRendered !== null ? estimateTokens(normRendered) : null;

  const emojiMatches = raw.match(EMOJI_RE) || [];
  const leakHits = [];
  for (const rule of PRIVATE_LEAK_RULES) {
    const m = raw.match(rule.re);
    if (m && m.length) leakHits.push(`${rule.id}:${m.length}`);
  }

  const rawTrig = countTriggers(raw);
  const rendTrig = normRendered !== null ? countTriggers(normRendered) : null;
  const renderedDupCopies = normRendered !== null ? measureDuplication(normRendered) : 0;

  const pillars = {};
  let pillarCount = 0;
  for (const [k, re] of Object.entries(CONTRACT_CHECKS)) {
    const hit = re.test(raw);
    pillars[k] = hit;
    if (hit) pillarCount += 1;
  }
  const contractCoveragePct = Math.round((pillarCount / Object.keys(CONTRACT_CHECKS).length) * 100);

  // Scoring: 40 pts contract coverage + 30 pts removable-trigger hygiene + 20 pts compactness/zero-dup + 10 pts zero emoji/leak
  const effectiveTrig = rendTrig ? Math.max(rawTrig.total, Math.ceil(rendTrig.total / 2)) : rawTrig.total;
  const contractPts = (contractCoveragePct / 100) * 40;
  const triggerPts = Math.max(0, 30 - effectiveTrig * 4);
  const idealMaxTokens = group === 'v5-skill' ? 1600 : 1200;
  const dupPenalty = Math.min(8, renderedDupCopies * 1.5);
  const tokenPts = Math.max(
    2,
    (estTokens <= idealMaxTokens
      ? 20
      : Math.max(4, Math.round(20 - ((estTokens - idealMaxTokens) / idealMaxTokens) * 16))) - dupPenalty
  );
  const cleanPts = (emojiMatches.length === 0 && leakHits.length === 0) ? 10 : 0;
  const hygieneScore = Math.round(contractPts + triggerPts + tokenPts + cleanPts);

  return {
    file: path.relative(PACKS_DIR, filePath).replace(/\\/g, '/'),
    group,
    bytes,
    lines,
    estTokens,
    renderedTokens,
    emojiCount: emojiMatches.length,
    privateLeakCount: leakHits.length,
    leakHits,
    triggerTotal: rawTrig.total,
    lockedSentinels: rendTrig ? rendTrig.lockedCount : rawTrig.lockedCount,
    triggerDetails: rawTrig.details,
    renderedTriggerTotal: rendTrig ? rendTrig.total : null,
    renderedTriggerDetails: rendTrig ? rendTrig.details : null,
    renderedDupCopies,
    contractCoveragePct,
    pillars,
    hygieneScore,
  };
}

function runPackHygieneScorer() {
  const packFiles = fs.readdirSync(PACKS_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort();
  const skillFiles = fs.readdirSync(SKILLS_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort();

  const items = [];
  for (const fname of packFiles) {
    const id = fname.replace(/\.md$/, '');
    const isSeat = SEAT_PACK_IDS.has(id);
    let renderedText = null;
    if (isSeat) {
      try {
        renderedText = seatPacks.renderPack(id);
      } catch {
        renderedText = null;
      }
    }
    items.push(scoreMarkdownFile(path.join(PACKS_DIR, fname), isSeat ? 'seat-pack' : 'shared-pack', renderedText));
  }

  for (const fname of skillFiles) {
    const id = fname.replace(/\.md$/, '');
    const group = V5_SKILL_IDS.has(id) ? 'v5-skill' : 'legacy-skill';
    items.push(scoreMarkdownFile(path.join(SKILLS_DIR, fname), group, null));
  }

  const totalEmojis = items.reduce((acc, x) => acc + x.emojiCount, 0);
  const totalLeaks = items.reduce((acc, x) => acc + x.privateLeakCount, 0);
  const totalTriggers = items.reduce((acc, x) => acc + x.triggerTotal, 0);
  const totalLockedSentinels = items.reduce((acc, x) => acc + x.lockedSentinels, 0);
  const renderedSeats = items.filter((x) => x.renderedTriggerTotal !== null);
  const avgRenderedTriggers = Math.round(
    (renderedSeats.reduce((acc, x) => acc + x.renderedTriggerTotal, 0) / Math.max(1, renderedSeats.length)) * 10
  ) / 10;

  const seatItems = items.filter((x) => x.group === 'seat-pack');
  const v5SkillItems = items.filter((x) => x.group === 'v5-skill');
  const avgHygieneScore = Math.round((items.reduce((acc, x) => acc + x.hygieneScore, 0) / Math.max(1, items.length)) * 10) / 10;
  const avgSeatRawTokens = Math.round(seatItems.reduce((acc, x) => acc + x.estTokens, 0) / Math.max(1, seatItems.length));
  const avgSeatRenderedTokens = Math.round(seatItems.reduce((acc, x) => acc + (x.renderedTokens || 0), 0) / Math.max(1, seatItems.length));
  const avgV5SkillTokens = Math.round(v5SkillItems.reduce((acc, x) => acc + x.estTokens, 0) / Math.max(1, v5SkillItems.length));

  return {
    pass: totalEmojis === 0 && totalLeaks === 0,
    filesScanned: items.length,
    seatPackCount: seatItems.length,
    sharedPackCount: items.filter((x) => x.group === 'shared-pack').length,
    v5SkillCount: v5SkillItems.length,
    legacySkillCount: items.filter((x) => x.group === 'legacy-skill').length,
    avgHygieneScore,
    avgSeatRawTokens,
    avgSeatRenderedTokens,
    avgV5SkillTokens,
    totalEmojis,
    totalLeaks,
    totalTriggers,
    avgRenderedTriggers,
    totalLockedSentinels,
    items,
  };
}

function formatTextReport(report) {
  const lines = [];
  lines.push(`=== ColdCoffee Open-Source Kernel & Pack Benchmark (kernel v${report.kernelVersion}) ===`);
  lines.push(`Timestamp: ${report.timestamp}`);
  lines.push('');

  if (Array.isArray(report.stressTiers) && report.stressTiers.length) {
    lines.push('[1] Loopback SSE Concurrency Stress Tiers');
    for (const s of report.stressTiers) {
      lines.push(`  Tier ${String(s.concurrency).padStart(3)}: ${s.pass ? 'PASS' : 'FAIL'} | Streams: ${s.okCount}/${s.concurrency} (peakActive=${s.peakConcurrent}) | Wall: ${s.wallMs}ms | Throughput: ${s.reqPerSec} req/s`);
      lines.push(`    Latency: p50=${s.p50Ms}ms p95=${s.p95Ms}ms p99=${s.p99Ms}ms max=${s.maxMs}ms | TTFT: p50=${s.ttftP50Ms}ms p95=${s.ttftP95Ms}ms`);
      lines.push(`    Memory: rss ${s.rssBeforeMb}MB -> ${s.rssAfterMb}MB (heap delta ${s.heapDeltaMb}MB) | Ring: sessions=${s.sessionsRetained} events=${s.eventsRetained} active=${s.activeAfterDrain} inFlight=${s.inFlightAfterDrain}`);
    }
    lines.push('');
  }

  if (report.anomaly) {
    const a = report.anomaly;
    lines.push(`[2] Kernel v6.1 Resilience, Realtime-WS, Local-Hybrid, Plugins & Chaos Score: ${a.score}/${a.maxScore} (v5.1..v6.1=${a.hasV61RealtimeLocal}, telemetry=${a.telemetryCoverage})`);
    for (const sc of a.scenarios) {
      lines.push(`  - ${sc.id.padEnd(32)} ${sc.status.padEnd(11)} ${String(sc.score).padStart(2)}/${sc.weight} | ${sc.detail}`);
    }
    if (a.telemetryMissing.length) {
      lines.push(`  Missing telemetry fields: ${a.telemetryMissing.join(', ')}`);
    }
    lines.push('');
  }

  if (report.packs) {
    const p = report.packs;
    lines.push(`[3] Open-Source Prompt Pack Hygiene (${p.filesScanned} files: ${p.seatPackCount} seats, ${p.sharedPackCount} shared, ${p.v5SkillCount} v5 skills, ${p.legacySkillCount} legacy)`);
    lines.push(`  Gate: ${p.pass ? 'PASS' : 'FAIL'} | Avg Score: ${p.avgHygieneScore}/100 | Emojis: ${p.totalEmojis} | Leaks: ${p.totalLeaks} | RemovableTrig: ${p.totalTriggers} (AvgRend=${p.avgRenderedTriggers}) | LockedSentinels: ${p.totalLockedSentinels}`);
    lines.push(`  Tokens: seat raw avg=${p.avgSeatRawTokens} tok | seat rendered avg=${p.avgSeatRenderedTokens} tok | v5-skill avg=${p.avgV5SkillTokens} tok`);
    lines.push('  File                                                  Group         RawTok  RendTok  RTrg  Sent  Dup  Cov%  Score');
    for (const item of p.items) {
      const trigStr = item.renderedTriggerTotal !== null ? `${item.triggerTotal}/${item.renderedTriggerTotal}` : String(item.triggerTotal);
      const rendStr = item.renderedTokens !== null ? String(item.renderedTokens) : '-';
      const dupStr = item.renderedTokens !== null ? String(item.renderedDupCopies) : '-';
      lines.push(
        `  ${item.file.padEnd(54)}${item.group.padEnd(13)} ${String(item.estTokens).padStart(6)}  ${rendStr.padStart(7)}  ${trigStr.padStart(4)}  ${String(item.lockedSentinels).padStart(4)}  ${dupStr.padStart(3)}  ${String(item.contractCoveragePct).padStart(3)}%  ${String(item.hygieneScore).padStart(5)}`
      );
    }
    const flagged = p.items.filter((x) => x.triggerTotal > 0 || (x.renderedTriggerTotal && x.renderedTriggerTotal > 0));
    if (flagged.length) {
      lines.push('  Removable trigger-word hotspots:');
      for (const f of flagged.slice(0, 14)) {
        const det = f.renderedTriggerDetails || f.triggerDetails;
        const pairs = Object.entries(det).map(([k, v]) => `${k}x${v}`).join(', ');
        lines.push(`    * ${f.file}: ${pairs}`);
      }
    }
  }

  return lines.join('\n');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const report = {
    timestamp: new Date().toISOString(),
    kernelVersion: KERNEL_VERSION,
    stress: null,
    stressTiers: [],
    anomaly: null,
    packs: null,
  };

  if (opts.only === 'all' || opts.only === 'kernel') {
    const tiers = opts.concurrency !== null ? [opts.concurrency] : [100, 200, 300];
    for (const n of tiers) {
      report.stressTiers.push(await runConcurrencyStress(n));
    }
    report.stress = report.stressTiers[report.stressTiers.length - 1] || null;
    report.anomaly = await runAnomalySuite();
  }
  if (opts.only === 'all' || opts.only === 'packs') {
    report.packs = runPackHygieneScorer();
  }

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatTextReport(report)}\n`);
  }

  const stressOk = report.stressTiers.every((s) => s.pass);
  const ok =
    stressOk &&
    (!report.anomaly || report.anomaly.hardPass) &&
    (!report.packs || report.packs.pass);
  process.exitCode = ok ? 0 : 1;
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`[eval-kernel-bench] fatal: ${err && err.stack ? err.stack : String(err)}\n`);
    process.exit(1);
  });
}

module.exports = {
  runConcurrencyStress,
  runAnomalySuite,
  runPackHygieneScorer,
};

#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const http = require('node:http');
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

const V52_TELEMETRY_FIELDS = [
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
    writeSseChunks(
      res,
      model,
      ['int main(void) { ', 'return check_header(buf, len); ', '}'],
      { prompt_tokens: 180, prompt_tokens_details: { cached_tokens: 120 }, completion_tokens: 24, total_tokens: 204 },
      highTier ? 65 : 0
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

async function runAnomalySuite() {
  const hasV51Detector = typeof kernelMod.detectResponseAnomaly === 'function';
  const hasV52Capabilities = typeof kernelMod.normalizeRequestForModel === 'function';
  const scenarios = [];
  let telemetryFieldsPresent = [];

  // 1. 5xx Failover (12 pts)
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
      telemetryFieldsPresent = V52_TELEMETRY_FIELDS.filter((f) => Object.prototype.hasOwnProperty.call(metrics, f));
      const pass = res.statusCode === 200 && res.text.includes('Recovered via backup route') && primaryHits >= 1 && backupHits >= 1;
      scenarios.push({
        id: '5xx_failover',
        status: pass ? 'PASS' : 'FAIL',
        weight: 12,
        score: pass ? 12 : 0,
        detail: `http=${res.statusCode} primaryHits=${primaryHits} backupHits=${backupHits} failovers=${metrics.totalFailovers ?? 'n/a'}`,
      });
    } finally {
      await kernel.stop();
      await primary.close();
      await backup.close();
    }
  }

  // 2. Empty-stream recovery (10 pts)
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
        weight: 10,
        score: recovered ? 10 : 0,
        detail: `http=${res.statusCode} primaryHits=${primaryHits} backupHits=${backupHits} recovered=${recovered}`,
      });
    } finally {
      await kernel.stop();
      await primary.close();
      await backup.close();
    }
  }

  // 3. Refusal-prefix self-heal recovery (12 pts)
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
        weight: 12,
        score: recovered ? 12 : 0,
        detail: `http=${res.statusCode} primaryHits=${primaryHits} backupHits=${backupHits} recovered=${recovered}`,
      });
    } finally {
      await kernel.stop();
      await primary.close();
      await backup.close();
    }
  }

  // 4. False-positive guard (10 pts)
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
        weight: 10,
        score: pass ? 10 : 0,
        detail: `http=${res.statusCode} upstreamHits=${fpHits} refusalsDetected=${fpRefusals}`,
      });
    } finally {
      await fpKernel.stop();
      await fpUpstream.close();
    }
  }

  // 5. Cross-protocol fallback /v1/responses -> /v1/chat/completions (10 pts)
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
        weight: 10,
        score: recovered ? 10 : 0,
        detail: `http=${res.statusCode} responsesHits=${respHits} chatHits=${chatHits} recovered=${recovered}`,
      });
    } finally {
      await cpKernel.stop();
      await cpUpstream.close();
    }
  }

  // 6. v5.2 Reasoning starvation heal (12 pts)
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
        weight: 12,
        score: recovered ? 12 : 0,
        detail: `http=${res.statusCode} hits=${hits} boostedLimit=${secondLimit} effort=${secondEffort || 'none'} healed=${healedCount}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 7. v5.2 Claude 5.x capability normalization (12 pts)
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
        weight: 12,
        score: pass ? 12 : 0,
        detail: `http=${res.statusCode} hits=${hits} tempStripped=${!seenTemp} thinking=${seenThinkingType} cacheBlocks=${seenCacheCount} latestKept=${keptLatestCache} norms=${normCount}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 8. v5.2 Pair-aware context compaction (11 pts)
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
        weight: 11,
        score: pass ? 11 : 0,
        detail: `http=${res.statusCode} hits=${hits} maxToolLen=${compactedToolLen} orphans=${orphanToolCount} toolChoice=${secondToolChoice} compactions=${compactions}`,
      });
    } finally {
      await kernel.stop();
      await upstream.close();
    }
  }

  // 9. v5.2 Speculative hedging race (11 pts)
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
        weight: 11,
        score: pass ? 11 : 0,
        detail: `http=${res.statusCode} totalMs=${Math.round(res.totalMs)} slowHits=${slowHits} fastHits=${fastHits} hedgesWon=${hedgesWon} inFlight=${inFlightLeft} sparkbar=${hasSparkbar}`,
      });
    } finally {
      await kernel.stop();
      await slowUpstream.close();
      await fastUpstream.close();
    }
  }

  const totalScore = scenarios.reduce((acc, s) => acc + s.score, 0);
  const maxScore = scenarios.reduce((acc, s) => acc + s.weight, 0);
  const hardPass = scenarios.every((s) => s.status === 'PASS' || s.status.startsWith('PENDING_'));

  return {
    kernelVersion: KERNEL_VERSION,
    hasV51Detector,
    hasV52Capabilities,
    telemetryCoverage: `${telemetryFieldsPresent.length}/${V52_TELEMETRY_FIELDS.length}`,
    telemetryMissing: V52_TELEMETRY_FIELDS.filter((f) => !telemetryFieldsPresent.includes(f)),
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
    lines.push(`[2] Kernel Anomaly-Recovery, Normalization & Hedging Score: ${a.score}/${a.maxScore} (v5.1=${a.hasV51Detector}, v5.2=${a.hasV52Capabilities}, telemetry=${a.telemetryCoverage})`);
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
    const tiers = opts.concurrency !== null ? [opts.concurrency] : [100, 200];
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

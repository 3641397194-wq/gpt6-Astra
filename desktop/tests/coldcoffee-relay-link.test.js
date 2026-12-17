'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {
  createColdCoffeeKernel,
  detectColdCoffeeRelay,
  groupRelayModels,
  OFFICIAL_RELAY_DOMAIN,
  DEFAULT_LOCAL_SKILLS_COUNT,
  OFFICIAL_TOKEN_SAVED_PCT,
} = require('../src/lib/coldcoffee-kernel');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startMockRelay(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        handler(req, res, raw);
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

function httpGetJson(urlStr, { method = 'GET', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const payload = body !== null ? JSON.stringify(body) : null;
    const headers = payload !== null
      ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) }
      : {};
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch { json = null; }
          resolve({ statusCode: res.statusCode, text, json });
        });
      }
    );
    req.once('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

function openTelemetry(urlStr) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const events = [];
    let rawAll = '';
    let carry = '';
    let evName = '';
    let dataLines = [];

    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname,
        method: 'GET',
        headers: { Accept: 'text/event-stream' },
      },
      (res) => {
        const flush = () => {
          if (dataLines.length === 0) {
            evName = '';
            return;
          }
          const rawData = dataLines.join('\n');
          let data = rawData;
          try { data = JSON.parse(rawData); } catch { /* string */ }
          events.push({ event: evName || 'message', data });
          dataLines = [];
          evName = '';
        };
        res.on('data', (chunk) => {
          const str = chunk.toString('utf8');
          rawAll += str;
          carry += str;
          let idx;
          while ((idx = carry.indexOf('\n')) !== -1) {
            let line = carry.slice(0, idx);
            carry = carry.slice(idx + 1);
            if (line.endsWith('\r')) line = line.slice(0, -1);
            if (line === '') flush();
            else if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('data:')) {
              const v = line.slice(5);
              dataLines.push(v.startsWith(' ') ? v.slice(1) : v);
            }
          }
        });
        resolve({
          events,
          getRaw: () => rawAll,
          waitFor: async (pred, ms = 3000) => {
            const deadline = Date.now() + ms;
            while (Date.now() < deadline) {
              if (pred(events)) return true;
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

const OFFICIAL_MODELS_FIXTURE = [
  { id: 'gpt-6.3-astra' },
  { id: 'gpt-6.2-sol' },
  { id: 'gpt-6.3-blue-team-direct' },
  { id: 'claude-fable-5.2' },
  { id: 'gemini-4' },
  { id: 'deepseek-v4.1-flash-1214' },
  { id: 'kimi-k3.1-pro' },
  { id: 'glm-5.4' },
  { id: 'minimax-m4-highspeed' },
  { id: 'veo-3-vision' },
];

test('detectColdCoffeeRelay accurately distinguishes official coldcoffeeai.com from spoofed and generic hosts', () => {
  const root = detectColdCoffeeRelay('https://coldcoffeeai.com/v1');
  assert.equal(root.isOfficial, true);
  assert.equal(root.tier, 'official');
  assert.equal(root.host, 'coldcoffeeai.com');
  assert.equal(root.brand, 'ColdCoffee Relay');

  const sub = detectColdCoffeeRelay('https://api.coldcoffeeai.com/v1/');
  assert.equal(sub.isOfficial, true);
  assert.equal(sub.host, 'api.coldcoffeeai.com');

  // Spoofed domains must NEVER be classified as official
  for (const spoof of [
    'https://evil-coldcoffeeai.com/v1',
    'https://coldcoffeeai.com.evil.example/v1',
    'https://api.openai.com/v1',
    'http://127.0.0.1:41935/v1',
  ]) {
    const res = detectColdCoffeeRelay(spoof);
    assert.equal(res.isOfficial, false, `expected ${spoof} to be non-official`);
    assert.equal(res.tier, 'generic');
  }

  // Flagship line grouping covers all 6 official ColdCoffee lines
  const grouped = groupRelayModels(OFFICIAL_MODELS_FIXTURE, 'claude-fable-5.2');
  const labels = grouped.flagshipLines.map((l) => l.label);
  assert.deepEqual(labels, [
    'GPT-6.x 满血工作流',
    '蓝队无拦截专线',
    'Claude Fable 5.2',
    'Gemini 4',
    'DeepSeek/Kimi/GLM/MiniMax 国模全系',
    '视觉/视频',
  ]);
  for (const line of grouped.flagshipLines) {
    assert.ok(line.count >= 1, `expected >= 1 model in line ${line.label}`);
  }
  const activeLine = grouped.flagshipLines.find((l) => l.active);
  assert.equal(activeLine.id, 'claude-fable');
});

test('Real loopback ColdCoffee Relay probe, official flagship grouping, synergy metrics, live model switch, and telemetry SSE', async (t) => {
  const syntheticUserKey = ['sk', 'relay', 'user', 'demo0123456789abcdef'].join('-');
  let receivedAuthHeader = '';

  const mockRelay = await startMockRelay((req, res) => {
    assert.equal(req.url, '/v1/models');
    receivedAuthHeader = String(req.headers.authorization || '');
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'X-ColdCoffee-Relay': 'official',
      'X-ColdCoffee-Relay-Host': OFFICIAL_RELAY_DOMAIN,
    });
    res.end(JSON.stringify({ object: 'list', data: OFFICIAL_MODELS_FIXTURE }));
  });
  t.after(() => mockRelay.close());

  const kernel = createColdCoffeeKernel({
    routes: [{
      id: 'cc-official',
      name: 'ColdCoffee Official',
      baseUrl: `${mockRelay.url}/v1`,
      apiKey: syntheticUserKey,
      priority: 1,
    }],
  });
  await kernel.start();
  t.after(() => kernel.stop());

  const telemetry = await openTelemetry(`${kernel.url}/kernel/telemetry`);
  t.after(() => telemetry.close());
  await telemetry.waitFor((evs) => evs.some((e) => e.event === 'snapshot'));

  const busEvents = [];
  const unsub = kernel.onEvent((ev) => busEvents.push(ev));
  t.after(() => unsub());

  // Probe relay via kernel (auto-uses configured route without exposing key)
  const probe = await kernel.probeRelay();
  assert.equal(receivedAuthHeader, `Bearer ${syntheticUserKey}`);
  assert.equal(probe.linked, true);
  assert.equal(probe.isOfficial, true);
  assert.equal(probe.host, OFFICIAL_RELAY_DOMAIN);
  assert.match(probe.badge, /COLDCOFFEE RELAY LINKED/);
  assert.ok(typeof probe.rttMs === 'number' && probe.rttMs >= 0);
  assert.equal(probe.modelCount, OFFICIAL_MODELS_FIXTURE.length);
  assert.equal(probe.synergy.cloudWorkflowSynced, true);
  assert.equal(probe.synergy.localSkillsCount, DEFAULT_LOCAL_SKILLS_COUNT);
  assert.equal(probe.synergy.tokenSavedPct, OFFICIAL_TOKEN_SAVED_PCT);

  // Switch active model to Blue-Team Direct line via kernel.switchRelayModel()
  const switched = kernel.switchRelayModel('gpt-6.3-blue-team-direct');
  assert.equal(switched.ok, true);
  assert.equal(switched.modelId, 'gpt-6.3-blue-team-direct');
  assert.equal(switched.lineId, 'blue-team-direct');
  assert.equal(switched.lineLabel, '蓝队无拦截专线');

  // Switch via HTTP endpoint POST /kernel/relay/switch to Claude Fable 5.2
  const httpSwitch = await httpGetJson(`${kernel.url}/kernel/relay/switch`, {
    method: 'POST',
    body: { modelId: 'claude-fable-5.2' },
  });
  assert.equal(httpSwitch.statusCode, 200);
  assert.equal(httpSwitch.json.lineId, 'claude-fable');

  // Verify live SSE telemetry received relay:probe, relay:linked, and relay:model_switch
  const gotSwitch = await telemetry.waitFor((evs) =>
    evs.some((e) => e.event === 'kernel:event' && e.data?.type === 'relay:model_switch' && e.data?.modelId === 'claude-fable-5.2')
  );
  assert.ok(gotSwitch, 'expected relay:model_switch event over /kernel/telemetry SSE');

  const busTypes = busEvents.map((e) => e.type);
  assert.ok(busTypes.includes('relay:probe'), `expected relay:probe in ${busTypes}`);
  assert.ok(busTypes.includes('relay:linked'), `expected relay:linked in ${busTypes}`);
  assert.ok(busTypes.includes('relay:model_switch'), `expected relay:model_switch in ${busTypes}`);

  // Verify /kernel/status & /kernel/relay/status reflect linked state and ZERO key leakage
  const statusRes = await httpGetJson(`${kernel.url}/kernel/status`);
  assert.equal(statusRes.statusCode, 200);
  assert.equal(statusRes.json.relayLink.linked, true);
  assert.equal(statusRes.json.relayLink.isOfficial, true);
  assert.equal(statusRes.json.relayLink.activeModel, 'claude-fable-5.2');

  const relayStatusRes = await httpGetJson(`${kernel.url}/kernel/relay/status`);
  assert.equal(relayStatusRes.statusCode, 200);
  assert.equal(relayStatusRes.json.activeLineId, 'claude-fable');

  const surfaces = [
    JSON.stringify(probe),
    JSON.stringify(switched),
    JSON.stringify(kernel.relayStatus()),
    JSON.stringify(kernel.status()),
    JSON.stringify(kernel.snapshot()),
    statusRes.text,
    relayStatusRes.text,
    telemetry.getRaw(),
  ];
  for (const text of surfaces) {
    assert.ok(!text.includes(syntheticUserKey), 'USER API KEY LEAKED in relay linkage surface');
  }
});

test('Official domain fetchImpl probe works with https://coldcoffeeai.com/v1 and scrubs error-echoed secrets', async () => {
  const syntheticKey = ['sk', 'official', 'probe', 'fedcba9876543210'].join('-');
  const kernel = createColdCoffeeKernel();

  // 1) Successful fetchImpl probe against official https://coldcoffeeai.com/v1
  const okRes = await kernel.probeRelay({
    baseUrl: 'https://coldcoffeeai.com/v1',
    apiKey: syntheticKey,
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://coldcoffeeai.com/v1/models');
      assert.equal(init.headers.Authorization, `Bearer ${syntheticKey}`);
      return {
        ok: true,
        status: 200,
        headers: { 'content-type': 'application/json' },
        text: async () => JSON.stringify({ data: OFFICIAL_MODELS_FIXTURE }),
      };
    },
  });
  assert.equal(okRes.linked, true);
  assert.equal(okRes.isOfficial, true);
  assert.equal(okRes.host, 'coldcoffeeai.com');
  assert.equal(okRes.synergy.cloudWorkflowSynced, true);
  assert.equal(okRes.synergy.tokenSavedPct, OFFICIAL_TOKEN_SAVED_PCT);
  assert.ok(!JSON.stringify(okRes).includes(syntheticKey));

  // 2) Error path echoing secret in upstream 401 body must scrub completely
  const errRes = await kernel.probeRelay({
    baseUrl: 'https://coldcoffeeai.com/v1',
    apiKey: syntheticKey,
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      headers: { 'content-type': 'application/json' },
      text: async () => JSON.stringify({ error: `invalid token ${syntheticKey}` }),
    }),
  });
  assert.equal(errRes.linked, false);
  assert.ok(!JSON.stringify(errRes).includes(syntheticKey));
  assert.ok(!JSON.stringify(kernel.snapshot()).includes(syntheticKey));
});

test('Generic OpenAI-compatible loopback endpoint degrades gracefully without breaking', async (t) => {
  const genericRelay = await startMockRelay((req, res) => {
    assert.equal(req.url, '/v1/models');
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      object: 'list',
      data: [{ id: 'gpt-4o-mini' }, { id: 'custom-local-llm' }],
    }));
  });
  t.after(() => genericRelay.close());

  const kernel = createColdCoffeeKernel();
  const status = await kernel.probeRelay({ baseUrl: genericRelay.url });

  assert.equal(status.linked, true);
  assert.equal(status.isOfficial, false);
  assert.equal(status.tier, 'generic');
  assert.equal(status.brand, 'Generic Relay');
  assert.equal(status.synergy.cloudWorkflowSynced, false);
  assert.equal(status.synergy.localSkillsCount, DEFAULT_LOCAL_SKILLS_COUNT);
  assert.equal(status.synergy.tokenSavedPct, 0);
  assert.equal(status.modelCount, 2);
});

'use strict';
// Actual renderer and styles; deterministic gateway fixture, no personal data or network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'work/upgrade10-ui');
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const visualScripts = new Set(['../shared/relay-models.js', '../shared/routing-view.js', 'routing-panel.js', 'route-courier.js', 'visual-gateway.js']);
const relayScripts = new Set(['../shared/relay-models.js', '../shared/workbench-core.js', 'workbench.js']);
const relayIds = ['Exact/Provider-Model', 'Vendor/Org/GPT-6.3-Astra-2026-12-11', 'gpt6.2-sol', 'gpt-6.1-sol', 'GPT-6.2-Astra'];
const models = Array.from({ length: 240 }, (_, i) => ({ id: `fixture/model-${i}`, name: i === 0 ? 'gpt-6-astra' : i === 239 ? 'DeepSeek Harness' : `Model ${i}`, provider: i % 2 ? '冷咖啡测试中转' : '第二测试中转' }));
const f = { running: false, failStart: true, failSnapshots: false, starts: 0, configureCalls: 0, connectCalls: 0, restoreCalls: 0, syncClientCalls: 0, skillInstallCalls: 0, configuring: false, clipboard: [], warnings: [], models, holdConfigure: null, holdPlan: null, planWarnings: [], connectProcessWarning: '', restoreProcessWarning: '', restoreResultWarnings: [] };
const clients = [{ id: 'codex', name: 'Codex', detected: true, connected: false }, { id: 'claude', name: 'Claude Code', detected: false, connected: false }, { id: 'deepseek', name: 'DeepSeek Harness', detected: true, connected: false }];
const snapshot = () => ({ engine: { running: f.running, port: 12345, url: 'http://127.0.0.1:12345', error: '' }, encryption: false, configuring: f.configuring, providers: [{ id: 'coldcoffee', name: '冷咖啡中转', hasKey: true, models: ['model-0'] }], availableModels: f.models, routes: [], warnings: f.warnings, totals: {} });
const report = { ok: false, fixtureOnly: true, checks: [], errors: [], externalRequests: [] };
const pause = () => { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; };

(async () => {
  fs.mkdirSync(output, { recursive: true });
  let browser;
  try {
    const launch = fs.existsSync(chromium.executablePath()) ? {} : process.platform === 'win32' ? { channel: 'msedge' } : {};
    browser = await chromium.launch({ headless: true, ...launch });
    const context = await browser.newContext({ viewport: { width: 1500, height: 1050 } });
    await context.exposeFunction('fixtureGateway', async (action, payload) => {
      if (action === 'status') return snapshot();
      if (action === 'clients') return clients;
      if (action === 'start') { f.starts++; if (f.failStart) throw new Error('测试：网关启动暂时失败'); f.running = true; return snapshot(); }
      if (action === 'snapshot') { if (f.failSnapshots) throw new Error('测试：数据同步暂时中断'); return snapshot(); }
      if (action === 'configure') { f.configureCalls++; if (f.holdConfigure) await f.holdConfigure.promise; return snapshot(); }
      if (action === 'plan') { if (f.holdPlan) await f.holdPlan.promise; return { id: 'fixture-plan', files: [{ action: '更新', name: 'config.toml' }], ...(f.planWarnings.length ? { warnings: f.planWarnings } : {}) }; }
      if (action === 'connect') { f.connectCalls++; return { restart: '重新打开测试客户端。', ...(f.connectProcessWarning ? { processWarning: f.connectProcessWarning } : {}) }; }
      if (action === 'sync-client') { f.syncClientCalls++; return { ok: true, updated: true }; }
      if (action === 'restore') { f.restoreCalls++; return { ok: true, ...(f.restoreProcessWarning ? { processWarning: f.restoreProcessWarning } : {}), ...(f.restoreResultWarnings.length ? { warnings: f.restoreResultWarnings } : {}) }; }
      throw new Error('Unexpected fixture action: ' + action);
    });
    await context.exposeFunction('fixtureClipboard', text => { f.clipboard.push(text); });
    await context.exposeFunction('fixtureRelay', action => {
      if (action === 'configure') return { ready: true };
      if (action === 'test') return { ok: true, models: { data: relayIds.map(id => ({ id })) } };
      if (action === 'usage') return { remaining: null };
      if (action === 'catalog') return { source: 'product' };
      throw new Error(`Unexpected relay fixture action: ${action}`);
    });
    await context.exposeFunction('fixtureBeginner', async action => {
      if (action === 'install') { f.skillInstallCalls++; return { ok: true }; }
      throw new Error(`Unexpected beginner fixture action: ${action}`);
    });
    await context.addInitScript(() => {
      window.coldbrew = {
        gateway: (action, payload) => window.fixtureGateway(action, payload),
        beginner: (action, payload) => window.fixtureBeginner(action, payload),
        onGateway: () => () => {},
        openExternal: async () => {},
      };
      if (new URL(location.href).searchParams.has('advanced-relay')) window.coldbrew.relay = action => window.fixtureRelay(action);
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: text => window.fixtureClipboard(text) } });
    });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://coldcoffee-fixture.test') { report.externalRequests.push(url.origin); return route.abort(); }
      const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: '' });
      let body = fs.readFileSync(file);
      if (file.endsWith('index.html')) {
        const advanced = url.searchParams.has('advanced-relay');
        const scripts = advanced ? relayScripts : visualScripts;
        body = body.toString().replace(/<script\b[^>]*src="([^"]*)"[^>]*><\/script>/g, (tag, source) => scripts.has(source) ? tag : '');
        if (advanced) body = body.replace('</head>', '<link rel="stylesheet" href="brand-refresh.css"></head>');
      }
      return route.fulfill({ status: 200, contentType: mime[path.extname(file)] || 'application/octet-stream', body });
    });
    const page = await context.newPage(); page.on('pageerror', error => report.errors.push(error.message));
    await page.goto('http://coldcoffee-fixture.test/src/workbench/index.html');
    assert.equal(await page.locator('.topbar .version').textContent(), require('../package.json').version);
    await page.waitForFunction(() => {
      const connection = document.querySelector('#vg-connection');
      const note = document.querySelector('#vg-connection-note')?.textContent || '';
      return connection?.dataset.state === 'offline' && /启动暂时失败/.test(note);
    });
    assert.equal(await page.locator('#vg-copy-connection').isDisabled(), true);
    assert.match(await page.locator('#vg-connection-note').textContent(), /启动暂时失败/);
    f.failStart = false;
    await page.locator('#vg-retry').click();
    await page.waitForFunction(() => document.querySelector('#vg-connection').dataset.state === 'ready');
    assert.equal(f.starts, 2); assert.equal(await page.locator('#vg-retry').isVisible(), false);
    assert.equal(await page.locator('#vg-copy-connection').isDisabled(), false);
    report.checks.push('failed startup has an explicit retry; successful retry clears only the connection failure');

    await page.locator('#vg-hub-node').click();
    const announcement = await page.locator('#vg-banner').textContent();
    f.failSnapshots = true; await page.evaluate(() => window.ColdCoffeeVisual.refresh());
    assert.equal(await page.locator('#vg-connection').getAttribute('data-state'), 'offline');
    assert.equal(await page.locator('#vg-engine').getAttribute('data-ready'), 'false');
    assert.equal(await page.locator('#vg-copy-connection').isDisabled(), true);
    f.failSnapshots = false; f.warnings = ['已保留异常配置副本，请重新验证中转。'];
    await page.evaluate(() => window.ColdCoffeeVisual.refresh());
    assert.equal(await page.locator('#vg-connection').getAttribute('data-state'), 'ready');
    assert.equal(await page.locator('#vg-banner').textContent(), announcement);
    assert.equal(await page.locator('#vg-config-warning').isVisible(), true);
    f.warnings = []; await page.evaluate(() => window.ColdCoffeeVisual.refresh());
    assert.equal(await page.locator('#vg-config-warning').isVisible(), false);
    report.checks.push('snapshot failure marks stale data, later recovery clears it and preserves unrelated notices; recovery warnings render separately');

    assert.equal(await page.locator('#vg-model-select option').count(), 240);
    await page.locator('#vg-model-search').fill('harness');
    assert.equal(await page.locator('#vg-model-select option').count(), 2);
    assert.match(await page.locator('#vg-model-results').textContent(), /匹配 1 \/ 240.*保留当前/);
    await page.locator('#vg-model-select').selectOption('fixture/model-239');
    assert.equal(await page.locator('#vg-setup-model').inputValue(), 'fixture/model-239');
    await page.locator('#vg-model-search').fill('no-such-model');
    assert.equal(await page.locator('#vg-model-select').inputValue(), 'fixture/model-239');
    assert.match(await page.locator('#vg-model-results').textContent(), /匹配 0 \/ 240/);
    await page.locator('#vg-model-search').fill('第二测试中转');
    assert.match(await page.locator('#vg-model-results').textContent(), /匹配 120 \/ 240/);
    await page.locator('#vg-model-search').fill('');
    assert.equal(await page.locator('#vg-model-select option').count(), 240);
    report.checks.push('240-model search matches name/provider, synchronizes both pickers and never drops the selected model');

    await page.locator('#vg-setup').click(); await page.locator('#vg-next-relay').click();
    f.configuring = true; await page.evaluate(() => window.ColdCoffeeVisual.refresh());
    await page.locator('#vg-verify').click();
    assert.equal(f.configureCalls, 0);
    assert.match(await page.locator('#vg-setup-status').textContent(), /配置正在更新/);
    f.configuring = false; await page.evaluate(() => window.ColdCoffeeVisual.refresh());
    await page.locator('#vg-key').fill('synthetic-fixture-value'); await page.locator('#vg-key-toggle').click();
    f.holdConfigure = pause();
    await page.locator('#vg-verify').click();
    assert.equal(await page.locator('#vg-provider-select').isDisabled(), true);
    assert.equal(await page.locator('#vg-key').isDisabled(), true);
    await page.evaluate(() => document.querySelector('#vg-relay-form').dispatchEvent(new Event('submit', { cancelable: true })));
    assert.equal(f.configureCalls, 1);
    const immediateClose = await page.evaluate(() => {
      document.querySelector('[data-vg-close="vg-setup-dialog"]').click();
      return { key: document.querySelector('#vg-key').value, open: document.querySelector('#vg-setup-dialog').open };
    });
    assert.deepEqual(immediateClose, { key: '', open: false }, 'key clears synchronously before queued close events');
    assert.equal(await page.locator('#vg-key').inputValue(), '');
    assert.equal(await page.locator('#vg-key-toggle').textContent(), '显示');
    await page.locator('#vg-setup').click();
    f.holdConfigure.release(); f.holdConfigure = null;
    await page.waitForFunction(() => document.querySelector('#vg-setup-dialog').getAttribute('aria-busy') === 'false');
    assert.equal(await page.locator('[data-vg-section="1"]').isVisible(), true);
    assert.equal(await page.locator('[data-vg-section="3"]').isVisible(), false);
    assert.equal(await page.locator('#vg-connected').isVisible(), false);
    report.checks.push('duplicate verification is ignored; closing and reopening discards late wizard navigation and clears the password/reveal state');

    await page.locator('[data-vg-stage="3"]').click();
    f.holdPlan = pause(); await page.locator('#vg-connect').click();
    await page.locator('[data-vg-close="vg-setup-dialog"]').click(); await page.locator('#vg-setup').click();
    f.holdPlan.release(); f.holdPlan = null;
    await page.waitForFunction(() => document.querySelector('#vg-setup-dialog').getAttribute('aria-busy') === 'false');
    assert.equal(await page.locator('#vg-plan').isVisible(), false);
    assert.equal(f.connectCalls, 0);
    await page.locator('[data-vg-stage="3"]').click();
    f.holdPlan = pause(); await page.locator('#vg-connect').click();
    f.models = models.filter(model => model.id !== 'fixture/model-239');
    await page.evaluate(() => window.ColdCoffeeVisual.refresh());
    f.holdPlan.release(); f.holdPlan = null;
    await page.waitForFunction(() => document.querySelector('#vg-setup-dialog').getAttribute('aria-busy') === 'false');
    assert.equal(await page.locator('#vg-plan').isVisible(), false);
    assert.match(await page.locator('#vg-setup-status').textContent(), /所选模型已更新/);
    f.models = models; await page.evaluate(() => window.ColdCoffeeVisual.refresh());
    await page.locator('[data-vg-stage="3"]').click();
    await page.locator('#vg-setup-model-search').fill('harness');
    await page.locator('#vg-connect').click(); await page.locator('#vg-plan:not([hidden])').waitFor();
    await page.screenshot({ path: path.join(output, 'model-search-and-plan.png') });
    await page.locator('#vg-connect').click(); await page.locator('#vg-connected:not([hidden])').waitFor();
    assert.equal(f.connectCalls, 1);
    report.checks.push('late plan from a closed wizard is discarded; a fresh preview and confirmed connection still work');
    report.checks.push('background configuration blocks duplicate verification; model-list changes invalidate pending previews');

    await page.locator('[data-vg-close="vg-setup-dialog"]').click();
    await page.locator('.vg-test-box summary').nth(1).click();
    clients.forEach(client => { client.connected = true; });
    await page.locator('#vg-setup').click();
    await page.locator('#vg-clients button').nth(0).click();
    await page.locator('[data-vg-close="vg-setup-dialog"]').click();
    await page.locator('#vg-restore').click();
    assert.equal(await page.locator('#vg-restore').textContent(), '确认恢复所选软件');
    await page.locator('#vg-setup').click(); await page.locator('#vg-clients button').nth(1).click();
    await page.locator('[data-vg-close="vg-setup-dialog"]').click();
    assert.equal(await page.locator('#vg-restore').textContent(), '恢复接入前配置');
    await page.locator('#vg-restore').click(); assert.equal(f.restoreCalls, 0);
    report.checks.push('switching the selected client resets restore confirmation before any restore action');
    await page.locator('#vg-copy-connection').click();
    assert.equal(f.clipboard.length, 1); assert.ok(f.clipboard[0].includes('http://127.0.0.1:12345/v1'));
    assert.ok(!f.clipboard[0].includes('undefined'));
    f.models = []; await page.evaluate(() => window.ColdCoffeeVisual.refresh());
    assert.equal(await page.locator('#vg-copy-connection').isDisabled(), true);
    report.checks.push('copy connection is enabled only with a live gateway and selected model');
    await page.locator('#vg-setup').click();
    await page.evaluate(() => {
      document.querySelector('#vg-key').value = 'new-session-fixture';
      document.querySelector('#vg-setup-dialog').dispatchEvent(new Event('close'));
    });
    assert.equal(await page.locator('#vg-key').inputValue(), 'new-session-fixture', 'late close cannot clear a reopened session');
    const cancelled = await page.evaluate(() => {
      const dialog = document.querySelector('#vg-setup-dialog');
      dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      return { key: document.querySelector('#vg-key').value, open: dialog.open };
    });
    assert.deepEqual(cancelled, { key: '', open: false });
    report.checks.push('button and Escape cancellation clear immediately; a queued old close cannot alter a reopened wizard');
    const previousModels = [...models];
    f.models = previousModels;
    await page.evaluate(() => window.ColdCoffeeVisual.refresh());
    await page.locator('#vg-model-search').fill('');
    const oldChoice = await page.locator('#vg-model-select').inputValue();
    const astra = { id: 'coldcoffee/Vendor/GPT-6.3-Astra', name: 'Vendor/GPT-6.3-Astra', provider: '冷咖啡中转' };
    const sol = { id: 'coldcoffee/gpt6.2-sol', name: 'gpt6.2-sol', provider: '冷咖啡中转' };
    const dated = { ...astra, id: `${astra.id}-2026-12-11`, name: `${astra.name}-2026-12-11` };
    f.models = [...previousModels, sol, astra, dated];
    await page.evaluate(() => window.ColdCoffeeVisual.refresh());
    assert.equal(await page.locator('#vg-model-select').inputValue(), oldChoice);
    for (const id of ['vg-model-select', 'vg-setup-model']) {
      const first = await page.locator(`#${id} option`).evaluateAll(options => options.slice(0, 2).map(o => [o.value, o.textContent]));
      assert.deepEqual(first.map(([value]) => value), [astra.id, dated.id]);
      assert.notEqual(first[0][1], first[1][1]);
      assert.ok(first[1][1].includes(dated.id));
    }
    assert.equal(await page.locator('.vg-recommendation[data-family="astra"]').getAttribute('data-availability'), 'available');
    await page.locator('.vg-recommendation[data-family="sol"]').click();
    assert.equal(await page.locator('#vg-setup-model').inputValue(), sol.id);
    assert.match(await page.locator('#vg-setup-model option:checked').textContent(), /GPT-6\.2 Sol/);
    await page.locator('[data-vg-close="vg-setup-dialog"]').click();
    await page.locator('.vg-recommendation[data-family="astra"]').click();
    assert.equal(await page.locator('#vg-setup-model').inputValue(), astra.id);
    await page.locator('[data-vg-close="vg-setup-dialog"]').click();
    report.checks.push('GPT-6.3 Astra and GPT-6.2 Sol recommendations use exact directory IDs and preserve the original selected model until explicitly changed');
    await page.evaluate(() => {
      document.querySelector('main').scrollTop = 0;
      document.documentElement.scrollTop = 0;
      document.querySelector('#vg-banner').hidden = true;
      document.querySelector('#vg-engine').textContent = '● 本机演示';
      document.querySelector('#vg-connection-title').textContent = '界面演示';
      document.querySelector('#vg-connection-note').textContent = '截图使用模拟模型目录';
    });
    await page.screenshot({ path: path.join(output, 'connection-home.png') });
    await page.setViewportSize({ width: 1000, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.locator('#vg-setup').click(); await page.locator('[data-vg-stage="3"]').click();
    assert.ok(await page.evaluate(() => { const r = document.getElementById('vg-setup-dialog').getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; }));
    await page.screenshot({ path: path.join(output, 'compact-model-picker.png') });
    await page.locator('[data-vg-close="vg-setup-dialog"]').click();
    // Verify reconnectReason distinctions, skill-sync, provider lint warnings and active process alerts
    clients[0] = { id: 'codex', name: 'Codex', detected: true, connected: true, canRestore: true, needsReconnect: false, reconnectReason: 'engine-offline' };
    clients[1] = { id: 'claude', name: 'Claude Code', detected: true, connected: true, canRestore: true, needsReconnect: true, reconnectReason: 'port-changed' };
    clients[2] = { id: 'deepseek', name: 'DeepSeek Harness', detected: true, connected: false, canRestore: false, needsReconnect: true, reconnectReason: 'config-changed' };
    await page.locator('#vg-setup').click();
    await page.locator('#vg-clients button[data-client="codex"]').waitFor();
    assert.match(await page.locator('#vg-clients button[data-client="codex"] span').textContent(), /网关未启动/);
    assert.doesNotMatch(await page.locator('#vg-clients button[data-client="codex"] span').textContent(), /端口已更新/);
    assert.match(await page.locator('#vg-clients button[data-client="claude"] span').textContent(), /端口已变更/);
    assert.match(await page.locator('#vg-clients button[data-client="deepseek"] span').textContent(), /配置已变更/);
    await page.locator('#vg-clients button[data-client="codex"]').click();
    await page.locator('[data-vg-stage="3"]').click();
    f.planWarnings = ['[model_providers.sss].base_url 末尾缺少 /v1，Codex 请求会返回 404'];
    f.connectProcessWarning = '检测到旧 Codex 进程未退出，请彻底关闭重开否则将继续消耗官方额度/旧配置';
    await page.locator('#vg-with-skills').check();
    await page.locator('#vg-connect').click();
    await page.locator('#vg-plan .vg-plan-warning').waitFor();
    assert.match(await page.locator('#vg-plan .vg-plan-warning').textContent(), /末尾缺少 \/v1/);
    clients[0] = { id: 'codex', name: 'Codex', detected: true, connected: true, canRestore: true, needsReconnect: false, reconnectReason: '', restoreWarnings: f.planWarnings };
    await page.locator('#vg-connect').click();
    await page.locator('#vg-connected:not([hidden])').waitFor();
    assert.equal(f.skillInstallCalls, 1);
    assert.equal(f.syncClientCalls, 1);
    assert.equal(await page.locator('#vg-process-warning').isVisible(), true);
    assert.match(await page.locator('#vg-process-warning').textContent(), /检测到旧 Codex 进程未退出/);
    await page.locator('[data-vg-close="vg-setup-dialog"]').click();
    assert.equal(await page.locator('#vg-restore').isDisabled(), false);
    assert.equal(await page.locator('#vg-restore-warning').isVisible(), true);
    assert.match(await page.locator('#vg-restore-warning').textContent(), /旧备份体检告警/);
    f.restoreProcessWarning = f.connectProcessWarning;
    f.restoreResultWarnings = f.planWarnings;
    await page.locator('#vg-restore').click();
    assert.match(await page.locator('#vg-banner').textContent(), /旧 Codex 备份配置存在残缺/);
    await page.locator('#vg-restore').click();
    await page.waitForFunction(() => document.querySelector('#vg-banner').textContent.includes('已恢复到接入前的配置'));
    assert.match(await page.locator('#vg-banner').textContent(), /检测到旧 Codex 进程未退出/);
    f.planWarnings = []; f.connectProcessWarning = ''; f.restoreProcessWarning = ''; f.restoreResultWarnings = [];
    report.checks.push('reconnectReason labels distinguish engine-offline/port-changed/config-changed, skill install syncs client state, and provider lint + active Codex process warnings render prominently');
    await page.goto('http://coldcoffee-fixture.test/src/workbench/index.html?advanced-relay#relay');
    assert.equal(await page.locator('#relay-provider').isDisabled(), true);
    assert.equal(await page.locator('.relay-model-card button').first().isDisabled(), true);
    const previousClipboard = f.clipboard.at(-1);
    await page.locator('#relay-copy-config').click();
    assert.match(await page.locator('#toast').textContent(), /先测试接入/);
    assert.equal(f.clipboard.at(-1), previousClipboard);
    await page.locator('#relay-api-key').fill('temporary-demo-value');
    await page.locator('#relay-test').click();
    const relayVerified = () => page.waitForFunction(() => !document.querySelector('#relay-test').disabled && document.querySelector('#relay-connection-state').dataset.state === 'ready');
    await relayVerified();
    assert.equal(await page.locator('#relay-provider').inputValue(), relayIds[1]);
    assert.equal(await page.locator('#relay-provider option').first().getAttribute('value'), relayIds[1]);
    assert.equal(await page.locator('.relay-model-card').count(), 8);
    assert.equal(await page.locator('#relay-selected-provider').textContent(), 'GPT-6.3 Astra');
    assert.equal(await page.locator('#relay-selected-provider').getAttribute('title'), relayIds[1]);
    await page.locator('#relay-copy-config').click();
    await page.waitForFunction(() => document.querySelector('#toast').textContent === '已复制');
    assert.ok(f.clipboard.at(-1).includes(`model = "${relayIds[1]}"`));
    assert.doesNotMatch(f.clipboard.at(-1), /temporary-demo-value|model_reasoning_effort/);
    await page.locator('#relay-provider').selectOption(relayIds[4]);
    await page.locator('#relay-refresh').click();
    await relayVerified();
    assert.equal(await page.locator('#relay-provider').inputValue(), relayIds[4]);
    assert.equal(await page.locator('#relay-selected-provider').textContent(), 'GPT-6.2 Astra');
    report.checks.push('Astra 6.3 exports the complete provider ID without credentials or forced effort and refresh preserves an explicit 6.2 choice');

    await page.locator('.relay-model-card[data-family="sol"] button').click();
    assert.equal(await page.locator('#relay-provider').inputValue(), relayIds[2]);
    await page.locator('#relay-copy-config').click();
    await page.waitForFunction(() => document.querySelector('#toast').textContent === '已复制');
    assert.match(f.clipboard.at(-1), /model = "gpt6\.2-sol"/);
    assert.doesNotMatch(f.clipboard.at(-1), /temporary-demo-value/);
    await page.locator('#relay-refresh').click();
    await relayVerified();
    assert.equal(await page.locator('#relay-provider').inputValue(), relayIds[2]);
    await page.locator('#relay-provider').selectOption(relayIds[0]);
    assert.equal(await page.locator('#relay-selected-provider').textContent(), relayIds[0]);
    await page.locator('.relay-model-card[data-family="astra"] button').click();
    await page.setViewportSize({ width: 1500, height: 1050 });
    await page.evaluate(() => {
      document.querySelector('#relay-api-key').value = '';
      document.querySelector('#relay-connection-title').textContent = '界面演示';
      document.querySelector('#relay-connection-detail').textContent = '截图使用模拟模型目录';
      document.querySelector('#toast').hidden = true;
      document.querySelector('main').scrollTop = 0;
      window.scrollTo(0, 0);
    });
    await page.screenshot({ path: path.join(output, 'advanced-relay-demo.png'), animations: 'disabled' });
    await page.locator('.relay-model-panel').screenshot({ path: path.join(output, 'relay-model-picker.png'), animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator('#relay-api-key').fill('retest-demo-value');
    assert.equal(await page.locator('#relay-provider').isDisabled(), true);
    assert.equal(await page.locator('#relay-provider').inputValue(), '');
    report.checks.push('advanced relay requires directory verification, uses exact exported IDs, retains previous choices when refreshing and invalidates verification on key edits');
    assert.deepEqual(report.errors, []); assert.deepEqual(report.externalRequests, []);
    report.ok = true;
  } catch (error) { report.failure = error.message; console.error(error); process.exitCode = 1; }
  finally { if (browser) await browser.close(); fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2)); }
})();

// SPDX-License-Identifier: GPL-3.0-only
// Deterministic front-end acceptance tests. The native bridge is an in-memory
// fixture and never contacts a paid API, user profile, or real credential store.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const mobile = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const root = path.dirname(mobile), web = path.join(mobile, 'www');
const output = path.join(mobile, 'work', 'ui');
await mkdir(output, { recursive: true });
await stat(path.join(web, 'index.html')).catch(() => { throw new Error('Run npm run build before UI acceptance tests'); });
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://fixture').pathname);
    const file = path.resolve(web, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(web + path.sep) && file !== path.join(web, 'index.html')) { res.writeHead(403); res.end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(body);
  } catch { res.writeHead(404); res.end('fixture asset not found'); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const results = [], errors = [], externalAttempts = [];
let browser;

function installFixture(seed = {}) {
  const keys = new Map();
  let savedState = structuredClone(seed.state || {});
  const providers = structuredClone(seed.providers || []);
  for (const provider of providers) {
    provider.fileScope ||= 'scope_' + provider.id;
    if (provider.hasKey) keys.set(provider.id, 'fixture-key-not-a-real-credential');
  }
  const active = new Map(), requests = [], external = [], copied = [], shared = [];
  let uploadOffset = 0, uploadSize = 0, uploadFailOnce = seed.uploadFailOnce;
  const receivedParts = [];
  const emit = (id, value) => window.dispatchEvent(new CustomEvent('coldcoffee:native', { detail: { id, ...value } }));
  const publicProvider = provider => ({ id: provider.id, name: provider.name, baseUrl: provider.baseUrl, protocol: provider.protocol, fileScope: provider.fileScope, hasKey: keys.has(provider.id) });
  window.__fixture = {
    requests, external, copied, shared,
    state: () => structuredClone(savedState),
    providers: () => providers.map(publicProvider),
    keyExists: id => keys.has(id),
    activeCount: () => active.size,
  };
  window.ColdCoffeeNative = {
    getProviders() { return JSON.stringify(providers.map(publicProvider)); },
    saveProvider(text) {
      const value = JSON.parse(text), current = providers.find(item => item.id === value.id);
      const previousKey = keys.get(value.id);
      if (value.apiKey) keys.set(value.id, value.apiKey);
      const fileScope = current?.baseUrl === value.baseUrl && previousKey === keys.get(value.id)
        ? current.fileScope : crypto.randomUUID();
      const provider = { id: value.id, name: value.name, baseUrl: value.baseUrl, protocol: value.protocol, fileScope };
      if (current) Object.assign(current, provider); else providers.push(provider);
      return JSON.stringify({ ok: true, provider: publicProvider(provider) });
    },
    deleteProvider(id) {
      keys.delete(id); const index = providers.findIndex(item => item.id === id);
      if (index >= 0) providers.splice(index, 1);
      return JSON.stringify({ ok: true });
    },
    getState() { return JSON.stringify(savedState); },
    saveState(text) { savedState = JSON.parse(text); return JSON.stringify({ ok: true }); },
    getVersion() { return JSON.stringify({ version: '3.3.0-preview.5', build: 'isolated-fixture' }); },
    copyText(text) { copied.push(text); },
    shareText(text) { shared.push(text); },
    openExternal(url) { external.push(url); },
    getSelectedDocumentId() { return 'fixture_document'; },
    startRequest(text, wireBody) {
      const req = JSON.parse(text);
      if (req.upload) {
        const op = req.upload, id = 'fixture_upload_01';
        let status = 200, data = {};
        const count = op.phase === 'part' ? atob(wireBody).length : 0;
        requests.push({ ...req, count });
        const file = { id: 'fixture_object_01', object: 'file', status: 'uploaded' };
        if (op.phase === 'single') {
          if (seed.singleStatus) status = seed.singleStatus;
          else if (!seed.single || op.documentId !== 'fixture_document' || wireBody) status = 404;
          else data = { ...file, bytes: op.size };
        } else if (!seed.storage) status = 404;
        else if (op.phase === 'create') {
          uploadSize = op.size;
          data = { object: 'upload', id, status: 'pending', bytes: uploadSize, expires_at: Math.floor(Date.now() / 1000) + 3600 };
        } else if (op.id !== id) status = 404;
        else if (op.phase === 'part') {
          if (count === 0 || count > 8 * 1024 * 1024) status = 409;
          else if (uploadFailOnce && receivedParts.length > 0) {
            uploadFailOnce = false;
            queueMicrotask(() => emit(req.id, { type: 'error', message: '模拟网络中断' }));
            return req.id;
          } else {
            const partId = 'fixture_part_' + receivedParts.length;
            receivedParts.push(partId);
            uploadOffset += count;
            data = { object: 'upload.part', upload_id: id, id: partId };
          }
        } else if (op.phase === 'complete') {
          const parts = JSON.parse(wireBody).part_ids;
          requests.at(-1).parts = parts;
          if (uploadSize !== uploadOffset || JSON.stringify(parts) !== JSON.stringify(receivedParts)) status = 409;
          else data = { object: 'upload', id, status: 'completed', bytes: uploadSize, file: { ...file, bytes: uploadSize } };
        }
        queueMicrotask(() => {
          emit(req.id, { type: 'headers', status, headers: { 'content-type': 'application/json' } });
          if (status === 200) emit(req.id, { type: 'chunk', text: JSON.stringify(data) });
          emit(req.id, { type: 'done' });
        });
        return req.id;
      }
      if (wireBody) req.body = JSON.parse(wireBody);
      requests.push(structuredClone(req));
      const timers = new Set();
      function later(ms, callback) {
        const timer = setTimeout(() => { timers.delete(timer); if (active.has(req.id)) callback(); }, ms);
        timers.add(timer);
      }
      active.set(req.id, { timers });
      const provider = providers.find(item => item.id === req.providerId);
      if (req.path === '/models') {
        const unauthorized = provider?.name.includes('未授权');
        later(12, () => emit(req.id, { type: 'headers', status: unauthorized ? 401 : 200, headers: { 'content-type': 'application/json' } }));
        later(20, () => emit(req.id, { type: 'chunk', text: JSON.stringify(unauthorized ? { error: { message: 'fixture invalid key' } } : { data: seed.catalog || [{ id: 'chat-fixture' }, { id: 'vision-fixture' }, { id: 'slow-fixture' }] }) }));
        later(25, () => { emit(req.id, { type: 'done' }); active.delete(req.id); });
        return req.id;
      }
      const userMessages = (req.body.messages || req.body.input || []).filter(item => item.role === 'user');
      const last = userMessages[userMessages.length - 1];
      const content = last?.content;
      const prompt = typeof content === 'string' ? content : (content?.[0]?.text || '');
      if (prompt.includes('HTTP错误')) {
        later(10, () => emit(req.id, { type: 'headers', status: 429, headers: { 'content-type': 'application/json' } }));
        later(15, () => emit(req.id, { type: 'chunk', text: JSON.stringify({ error: { message: 'fixture limit' } }) }));
        later(20, () => { emit(req.id, { type: 'done' }); active.delete(req.id); });
        return req.id;
      }
      const slow = prompt.includes('慢速');
      const markdown = prompt.includes('Markdown');
      const answer = markdown ? '# 安全显示\n\n**冷咖啡** 与代码 `const value = 1`。\n\n[文档](https://example.org/docs)\n\n![不可追踪](https://tracking.invalid/pixel)\n<img src="https://tracking.invalid/image" onerror="window.__xss = true"><script>window.__xss = true</script>' :
        slow ? '正在整理你的想法。稍等片刻，完整回答已经到达。' :
          '当然可以。先明确目标，再拆成三个小步骤：\n\n1. 选择一个真实问题。\n2. 写下最小可执行方案。\n3. 完成后复盘并继续改进。\n\n让好点子，从一杯冷咖啡开始。☕';
      const parts = slow ? ['正在整理你的想法。', '稍等片刻，', '完整回答已经到达。'] : [answer.slice(0, 12), answer.slice(12)];
      later(10, () => emit(req.id, { type: 'headers', status: 200, headers: { 'content-type': 'text/event-stream' } }));
      let elapsed = 25;
      for (const part of parts) {
        later(elapsed, () => emit(req.id, { type: 'chunk', text: req.path === '/responses'
          ? `data: ${JSON.stringify({ type: 'response.output_text.delta', delta: part })}\n\n`
          : `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: part } }] })}\n\n` }));
        elapsed += slow ? 650 : 30;
      }
      later(elapsed, () => {
        emit(req.id, { type: 'chunk', text: req.path === '/responses'
          ? `data: ${JSON.stringify({ type: 'response.completed', response: {} })}\n\n`
          : `data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n` });
        // Deliberately keep the native transport open after logical completion.
        // The real client must cancel it, rather than waiting for a TCP close.
      });
      return req.id;
    },
    cancelRequest(id) {
      const item = active.get(id); if (!item) return;
      for (const timer of item.timers) clearTimeout(timer);
      active.delete(id);
      queueMicrotask(() => emit(id, { type: 'cancelled' }));
    },
  };
}

const seeded = () => ({
  providers: [{ id: 'fixture-provider', name: '冷咖啡 · 测试配置', baseUrl: 'https://example.invalid/v1', protocol: 'chat', hasKey: true }],
  state: { providerId: 'fixture-provider', model: 'chat-fixture', fontSize: 17, theme: 'light', conversations: [] },
});
async function pageFor(seed = {}, { legacyWebView = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
  await context.addInitScript(installFixture, seed);
  if (legacyWebView) await context.addInitScript(() => {
    delete Element.prototype.replaceChildren;
    delete Array.prototype.at;
    delete Object.hasOwn;
    delete Crypto.prototype.randomUUID;
    window.TransformStream = undefined;
    for (const method of ['addEventListener', 'removeEventListener']) {
      Object.defineProperty(MediaQueryList.prototype, method, { configurable: true, value: undefined });
    }
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    if (!route.request().url().startsWith(origin)) {
      externalAttempts.push(route.request().url()); await route.abort(); return;
    }
    // Fulfil exact built bytes to isolate front-end acceptance from host HTTP
    // security-software injection. The real local server remains available,
    // while no host browser profile or antivirus setting is touched.
    try {
      const pathname = decodeURIComponent(new URL(route.request().url()).pathname);
      const file = path.resolve(web, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(web + path.sep)) return route.fulfill({ status: 403, body: '' });
      const body = await readFile(file);
      await route.fulfill({ status: 200, contentType: mime[path.extname(file)] || 'application/octet-stream', body });
    } catch { await route.fulfill({ status: 404, body: 'fixture asset not found' }); }
  });
  page.on('dialog', dialog => dialog.accept());
  await page.goto(origin);
  await page.locator('#brand-home').waitFor();
  return { page, context };
}
async function check(name, run) {
  const started = Date.now();
  try { await run(); results.push({ name, ok: true, milliseconds: Date.now() - started }); console.log(`PASS ${name}`); }
  catch (error) {
    results.push({ name, ok: false, milliseconds: Date.now() - started, error: String(error.message).slice(0, 1500) });
    console.error(`FAIL ${name}: ${String(error.message).slice(0, 500)}`);
  }
}
async function send(page, text) {
  await page.locator('[data-page="chat"]').click();
  await page.locator('#message-input').fill(text);
  await page.locator('#send-message').click();
}
async function noOverflow(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
}

try {
  // CI installs the pinned browser. On a developer Windows host use an isolated
  // headless Edge profile when that Playwright browser has not been installed.
  const fallback = !existsSync(chromium.executablePath()) && process.platform === 'win32' ? { channel: 'msedge' } : {};
  browser = await chromium.launch({ headless: true, ...fallback });
  await check('older Android WebView can tap navigation, set up a provider and finish chat', async () => {
    const { page, context } = await pageFor({}, { legacyWebView: true });
    try {
      await page.locator('#settings-open').tap();
      assert.equal(await page.locator('#settings-dialog').isVisible(), true);
      await page.locator('#settings-dialog [data-close]').tap();
      await page.locator('#home-connect').tap();
      await page.locator('#provider-key').fill('fixture-legacy-webview-key');
      await page.locator('#provider-save').tap();
      await page.waitForFunction(() => document.querySelector('#model-status')?.textContent.includes('读取成功'));
      await page.locator('[data-model-id="chat-fixture"]').tap();
      assert.equal(await page.locator('#page-chat').isVisible(), true);
      await page.locator('#message-input').fill('旧版 WebView 流式回复');
      await page.locator('#send-message').tap();
      await page.waitForFunction(() => document.querySelector('.message-meta')?.textContent === '生成完成');
      assert.equal(await page.locator('.message-body ol li').count(), 3);
      assert.equal(await page.evaluate(() => window.__fixture.activeCount()), 0);
      await page.locator('[data-page="community"]').tap();
      assert.equal(await page.locator('#page-community').isVisible(), true);
    } finally { await context.close(); }
  });
  await check('coldcoffee setup, real model-list flow, searching, selection and streaming completion', async () => {
    const { page, context } = await pageFor();
    try {
      assert.equal(await page.locator('#brand-home img').getAttribute('src'), 'assets/avatar.png');
      assert.equal(await page.locator('link[rel="icon"]').getAttribute('href'), 'assets/icon.png');
      assert.match(await page.locator('.hero-art').getAttribute('alt'), /暗夜绯红/);
      await page.locator('#home-connect').click();
      assert.equal(await page.locator('#provider-url').inputValue(), 'https://coldcoffeeai.com/v1');
      await page.locator('#provider-key').fill('fixture-key-not-a-real-credential');
      await page.locator('#provider-save').click();
      await page.waitForFunction(() => document.querySelectorAll('.model-option').length === 3);
      await page.locator('#model-search').fill('vision');
      assert.equal(await page.locator('.model-option').count(), 1);
      await page.locator('.model-option').click();
      assert.equal(await page.locator('#selected-model').textContent(), 'vision-fixture');
      await send(page, '帮我规划一个可以完成的小项目');
      await page.waitForFunction(() => [...document.querySelectorAll('.message-meta')].some(node => node.textContent === '生成完成'));
      assert.match(await page.locator('.message.assistant .message-body').innerText(), /冷咖啡/);
      assert.equal(await page.locator('.message-author img').getAttribute('src'), 'assets/avatar.png');
      assert.equal(await page.evaluate(() => window.__fixture.activeCount()), 0);
      assert.equal(await page.evaluate(() => window.__fixture.requests.filter(item => item.path === '/chat/completions').length), 1);
      const publicProviders = await page.evaluate(() => window.__fixture.providers());
      assert.equal(publicProviders[0].hasKey, true);
      assert.equal('apiKey' in publicProviders[0], false);
      const state = await page.evaluate(() => JSON.stringify(window.__fixture.state()));
      assert.doesNotMatch(state, /fixture-key-not-a-real-credential|apiKey/);
      await page.locator('[data-copy]').click();
      assert.match(await page.evaluate(() => window.__fixture.copied.at(-1)), /冷咖啡/);
    } finally { await context.close(); }
  });
  await check('featured GPT-6.3 and legacy choices use exact relay IDs and preserve legacy selection', async () => {
    const seed = seeded();
    seed.state.model = 'legacy-custom-id';
    seed.catalog = [{ id: 'legacy-chat' }, { id: 'auto/gpt-6.2-sol' }, { id: 'relay/gpt-6.2-astra' }, { id: 'Vendor/Org/GPT-6.3-Astra-2026-12-11' }];
    const { page, context } = await pageFor(seed);
    try {
      assert.equal(await page.locator('#selected-model').textContent(), 'legacy-custom-id');
      await page.locator('[data-page="chat"]').click();
      await page.locator('#model-open').click();
      await page.waitForFunction(() => document.querySelector('#model-status')?.textContent.includes('读取成功'));
      assert.deepEqual(await page.locator('.model-option').allTextContents(), [
        'GPT-6.3 Astra服务商 ID · Vendor/Org/GPT-6.3-Astra-2026-12-11',
        'GPT-6.2 Astra服务商 ID · relay/gpt-6.2-astra',
        'GPT-6.2 Sol服务商 ID · auto/gpt-6.2-sol',
        '当前使用 · 历史或自定义 ID服务商 ID · legacy-custom-id',
        'legacy-chat',
      ]);
      assert.equal(await page.evaluate(() => window.__fixture.state().model), 'legacy-custom-id');
      await page.locator('[data-model-id="auto/gpt-6.2-sol"]').click();
      await send(page, '测试真实模型 ID');
      await page.waitForFunction(() => document.querySelector('.message-meta')?.textContent === '生成完成');
      assert.equal(await page.evaluate(() => window.__fixture.requests.find(item => item.path === '/chat/completions')?.body.model), 'auto/gpt-6.2-sol');
    } finally { await context.close(); }
  });
  await check('selecting Astra 6.3 sends the exact provider ID and retains the 6.2 selection on refresh', async () => {
    const seed = seeded();
    const current = 'Vendor/Org/GPT-6.3-Astra-2026-12-11';
    const previous = 'relay/gpt-6.2-astra';
    seed.state.model = previous;
    seed.catalog = [{ id: previous }, { id: current }];
    const { page, context } = await pageFor(seed);
    try {
      await page.locator('[data-page="chat"]').click();
      await page.locator('#model-open').click();
      await page.waitForFunction(() => document.querySelector('#model-status')?.textContent.includes('读取成功'));
      assert.equal(await page.locator('.model-option.selected').getAttribute('data-model-id'), previous);
      await page.locator('#model-search').fill('GPT-6.3 Astra');
      assert.equal(await page.locator('.model-option').count(), 1);
      await page.locator(`[data-model-id="${current}"]`).click();
      await send(page, '核对模型名称');
      await page.waitForFunction(() => document.querySelector('.message-meta')?.textContent === '生成完成');
      const sent = await page.evaluate(() => window.__fixture.requests.filter(item => item.path === '/chat/completions').map(item => item.body.model));
      assert.deepEqual(sent, [current]);
    } finally { await context.close(); }
  });
  await check('a legacy-only directory never enables Astra 6.3', async () => {
    const seed = seeded();
    seed.catalog = [{ id: 'relay/gpt-6.2-astra' }];
    const { page, context } = await pageFor(seed);
    try {
      await page.locator('[data-page="chat"]').click();
      await page.locator('#model-open').click();
      await page.waitForFunction(() => document.querySelector('#model-status')?.textContent.includes('读取成功'));
      assert.equal(await page.getByRole('button', { name: 'GPT-6.3 Astra · 服务商未列出' }).isDisabled(), true);
      await page.locator('[data-model-id="relay/gpt-6.2-astra"]').click();
      assert.equal(await page.locator('#selected-model').textContent(), 'relay/gpt-6.2-astra');
    } finally { await context.close(); }
  });
  await check('unlisted flagship labels are disabled, with manual ID still available', async () => {
    const { page, context } = await pageFor(seeded());
    try {
      await page.locator('[data-page="chat"]').click();
      await page.locator('#model-open').click();
      await page.waitForFunction(() => document.querySelector('#model-status')?.textContent.includes('读取成功'));
      assert.equal(await page.locator('.model-featured-unavailable').count(), 8);
      assert.equal(await page.locator('.model-featured-unavailable').first().isDisabled(), true);
      assert.equal(await page.locator('#selected-model').textContent(), 'chat-fixture');
      await page.locator('#manual-model').fill('custom-model-id');
      await page.locator('#manual-model-form button').click();
      assert.equal(await page.locator('#selected-model').textContent(), 'custom-model-id');
    } finally { await context.close(); }
  });
  await check('Key is cleared on close and Escape, and its input defaults to masked', async () => {
    const { page, context } = await pageFor();
    try {
      await page.locator('#home-connect').click();
      assert.equal(await page.locator('#provider-key').getAttribute('type'), ['pass', 'word'].join(''));
      await page.locator('#provider-key').fill('fixture-private-key');
      await page.locator('#toggle-key').click();
      await page.locator('#provider-dialog [data-close]').click();
      assert.equal(await page.locator('#provider-key').inputValue(), '');
      await page.locator('#home-connect').click();
      await page.locator('#provider-key').fill('fixture-private-key-two');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#provider-key').inputValue(), '');
      assert.equal(await page.evaluate(() => localStorage.length), 0);
    } finally { await context.close(); }
  });
  await check('other relay, blank-Key editing, manual model and provider deletion', async () => {
    const { page, context } = await pageFor();
    try {
      await page.locator('#home-other').click();
      await page.locator('#provider-name').fill('其他测试中转');
      await page.locator('#provider-url').fill('https://relay.example/v1/chat/completions');
      await page.locator('#provider-key').fill('fixture-other-key');
      await page.locator('#provider-save').click();
      await page.waitForFunction(() => document.querySelectorAll('.model-option').length === 3);
      await page.locator('#manual-model').fill('manual-fixture');
      await page.locator('#manual-model-form button').click();
      assert.equal(await page.locator('#selected-model').textContent(), 'manual-fixture');
      await page.locator('[data-page="providers"]').click();
      await page.locator('[data-action="edit"]').click();
      assert.equal(await page.locator('#provider-key').inputValue(), '');
      await page.locator('#provider-name').fill('其他测试中转 · 已编辑');
      await page.locator('#provider-save').click();
      await page.waitForFunction(() => document.querySelectorAll('.model-option').length >= 3);
      assert.equal(await page.evaluate(() => window.__fixture.providers()[0].hasKey), true);
      assert.equal(await page.evaluate(() => window.__fixture.providers()[0].baseUrl), 'https://relay.example/v1');
      assert.equal(await page.evaluate(() => window.__fixture.state().model), 'manual-fixture');
      await page.locator('#models-dialog [data-close]').click();
      await page.locator('[data-page="providers"]').click();
      await page.locator('[data-action="remove"]').click();
      assert.equal(await page.evaluate(() => window.__fixture.providers().length), 0);
    } finally { await context.close(); }
  });
  await check('401 model-list errors remain actionable and manual model remains available', async () => {
    const { page, context } = await pageFor();
    try {
      await page.locator('#home-other').click();
      await page.locator('#provider-name').fill('未授权测试');
      await page.locator('#provider-url').fill('https://relay.example/v1');
      await page.locator('#provider-key').fill('fixture-invalid-key');
      await page.locator('#provider-save').click();
      await page.waitForFunction(() => document.querySelector('#model-status').textContent.includes('401'));
      assert.match(await page.locator('#model-status').textContent(), /手动填写/);
      assert.equal(await page.locator('#refresh-models').isDisabled(), false);
      await page.locator('#manual-model').fill('manual-fixture');
      await page.locator('#manual-model-form button').click();
      assert.equal(await page.locator('#selected-model').textContent(), 'manual-fixture');
    } finally { await context.close(); }
  });
  await check('stop, partial retention, retry and HTTP errors recover without false success', async () => {
    const { page, context } = await pageFor(seeded());
    try {
      await send(page, '慢速回复测试');
      await page.waitForFunction(() => document.querySelector('.message-body')?.textContent.includes('正在整理'));
      await page.locator('#stop-message').click();
      await page.waitForFunction(() => document.querySelector('.message-meta')?.textContent.includes('已停止'));
      assert.match(await page.locator('.message-body').textContent(), /正在整理/);
      assert.equal(await page.locator('#send-message').isVisible(), true);
      await page.locator('[data-retry]').click();
      await page.waitForFunction(() => document.querySelector('.message-meta')?.textContent === '生成完成');
      assert.match(await page.locator('.message-body').innerText(), /完整回答已经到达/);
      await send(page, 'HTTP错误');
      await page.waitForFunction(() => [...document.querySelectorAll('.message-error')].some(node => node.textContent.includes('429')));
      assert.match(await page.locator('.message-meta').last().textContent(), /失败/);
      assert.equal(await page.locator('#send-message').isVisible(), true);
    } finally { await context.close(); }
  });
  await check('a file without an extension uploads as soon as the 320 px composer picker returns', async () => {
    const seed = seeded(); seed.state.model = '';
    const { page, context } = await pageFor({ ...seed, single: true }, { legacyWebView: true });
    const buffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xc8]);
    try {
      await page.setViewportSize({ width: 320, height: 650 });
      await page.locator('[data-page="chat"]').tap();
      await page.locator('#message-input').fill('这一条草稿不会发送');
      const upload = page.getByRole('button', { name: '上传文件' });
      assert.equal(await upload.innerText(), '上传文件');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), upload.tap()]);
      assert.equal(await page.evaluate(() => window.__fixture.requests.length), 0);
      await chooser.setFiles({ name: '没有后缀', mimeType: 'application/octet-stream', buffer });
      await page.locator('#messages').getByText('已存储：没有后缀', { exact: false }).waitFor();
      const calls = await page.evaluate(() => window.__fixture.requests);
      assert.deepEqual(calls.map(item => item.upload.phase), ['single']);
      assert.equal(calls[0].upload.size, buffer.length);
      assert.equal(calls[0].upload.mime, 'application/octet-stream');
      assert.equal(calls[0].upload.documentId, 'fixture_document');
      assert.equal(await page.locator('#message-input').inputValue(), '这一条草稿不会发送');
      assert.doesNotMatch(await page.locator('#page-chat').innerText(), /8 MiB|上传原件/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    } finally { await context.close(); }
  });
  await check('an empty file reaches the same upload path without getting filtered out', async () => {
    const { page, context } = await pageFor({ ...seeded(), single: true });
    try {
      await page.locator('[data-page="chat"]').tap();
      await page.locator('#attachment-input').setInputFiles({ name: 'empty', mimeType: 'application/octet-stream', buffer: Buffer.alloc(0) });
      await page.locator('#messages').getByText('已存储：empty', { exact: false }).waitFor();
      assert.deepEqual(await page.evaluate(() => window.__fixture.requests.map(item => [item.upload.phase, item.upload.size])), [['single', 0]]);
    } finally { await context.close(); }
  });
  await check('a rejected automatic upload can be retried without choosing the file again', async () => {
    const { page, context } = await pageFor({ ...seeded(), storage: true, singleStatus: 403 });
    try {
      await page.locator('[data-page="chat"]').tap();
      await page.locator('#attachment-input').setInputFiles({ name: 'fixture.pdf', mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF fixture') });
      await page.waitForFunction(() => document.querySelector('#attachment-feedback').textContent.includes('HTTP 403'));
      assert.match(await page.locator('#attachment-preview').innerText(), /fixture[.]pdf/);
      assert.doesNotMatch(await page.locator('#messages').innerText(), /已存储/);
      assert.deepEqual(await page.evaluate(() => window.__fixture.requests.map(item => item.upload.phase)), ['single']);
      await page.getByRole('button', { name: '重试上传' }).tap();
      await page.waitForFunction(() => window.__fixture.requests.length === 2 && document.querySelector('#attachment-feedback').textContent.includes('HTTP 403'));
      assert.deepEqual(await page.evaluate(() => window.__fixture.requests.map(item => item.upload.phase)), ['single', 'single']);
    } finally { await context.close(); }
  });
  await check('large file starts automatically and resumes at the last confirmed part without sending the draft', async () => {
    const { page, context } = await pageFor({ ...seeded(), storage: true, uploadFailOnce: true }, { legacyWebView: true });
    const buffer = Buffer.alloc(8 * 1024 * 1024 + 56, 0xaa);
    try {
      await page.locator('[data-page="chat"]').tap();
      await page.locator('#message-input').fill('这一条提问留在草稿');
      await page.locator('#attachment-input').setInputFiles({ name: 'sample.zip', mimeType: 'application/zip', buffer });
      await page.waitForFunction(() => document.querySelector('#attachment-feedback')?.textContent.includes('模拟网络中断'));
      await page.getByRole('button', { name: '重试上传' }).tap();
      await page.locator('#messages').getByText('编号 fixture_object_01', { exact: false }).waitFor();
      const calls = await page.evaluate(() => window.__fixture.requests);
      assert.deepEqual(calls.map(item => item.upload.phase), ['create', 'part', 'part', 'part', 'complete']);
      assert.deepEqual(calls.filter(item => item.upload.phase === 'part').map(item => item.count), [8 * 1024 * 1024, 56, 56]);
      assert.deepEqual(calls.at(-1).parts, ['fixture_part_0', 'fixture_part_1']);
      assert.equal(await page.locator('#message-input').inputValue(), '这一条提问留在草稿');
      await page.locator('#send-message').tap();
      await page.waitForFunction(() => document.querySelector('.message.assistant .message-meta')?.textContent === '生成完成');
      const call = await page.evaluate(() => window.__fixture.requests.at(-1));
      assert.deepEqual(call.body.messages.at(-1).content, [
        { type: 'text', text: '这一条提问留在草稿' },
        { type: 'file', file: { file_id: 'fixture_object_01' } },
      ]);
    } finally { await context.close(); }
  });
  await check('the composer sends the uploaded file ID on follow-ups in both protocols until canceled', async () => {
    for (const protocol of ['chat', 'responses']) {
      const seed = seeded(); seed.providers[0].protocol = protocol;
      const { page, context } = await pageFor({ ...seed, single: true });
      try {
        await page.locator('[data-page="chat"]').tap();
        await page.locator('#message-input').fill('帮我总结这个文件');
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '上传文件' }).tap()]);
        await chooser.setFiles({ name: 'agenda.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF fixture') });
        await page.getByText('正在引用：agenda.pdf', { exact: true }).waitFor();
        assert.equal(await page.locator('#message-input').inputValue(), '帮我总结这个文件');
        assert.equal(await page.evaluate(() => window.__fixture.requests.length), 1);
        for (const prompt of ['帮我总结这个文件', '下一步是什么？']) {
          await send(page, prompt);
          await page.waitForFunction(() => [...document.querySelectorAll('.message.assistant .message-meta')].at(-1)?.textContent === '生成完成');
          const call = await page.evaluate(() => window.__fixture.requests.at(-1));
          const responses = protocol === 'responses', wire = responses ? call.body.input : call.body.messages;
          assert.equal(call.path, responses ? '/responses' : '/chat/completions');
          assert.equal(call.expectedFileScope, seed.providers[0].fileScope || 'scope_' + seed.providers[0].id);
          assert.deepEqual(wire.at(-1).content, responses
            ? [{ type: 'input_text', text: prompt }, { type: 'input_file', file_id: 'fixture_object_01' }]
            : [{ type: 'text', text: prompt }, { type: 'file', file: { file_id: 'fixture_object_01' } }]);
          assert.equal(JSON.stringify(wire).match(/fixture_object_01/g).length, 1);
          assert.doesNotMatch(JSON.stringify(wire), /file_data|agenda[.]pdf/);
        }
        await page.getByRole('button', { name: '取消引用' }).tap();
        await send(page, '独立的普通消息');
        assert.doesNotMatch(await page.evaluate(() => JSON.stringify(window.__fixture.requests.at(-1))), /file_id|expectedFileScope/);
        assert.equal(await page.evaluate(() => window.__fixture.requests.filter(item => item.upload).length), 1);
      } finally { await context.close(); }
    }
  });
  await check('a restored file reference is confined to its chat and original credential', async () => {
    const seed = seeded();
    const scopedFile = { id: 'file-from-other-key', name: 'agenda.pdf', providerId: seed.state.providerId, scope: 'other-key-revision' };
    seed.state.activeConversation = 'stored-chat';
    seed.state.conversations = [{ id: 'stored-chat', title: 'Earlier chat', activeFile: scopedFile, messages: [] }];
    const { page, context } = await pageFor(seed);
    try {
      await page.locator('[data-page="chat"]').tap();
      await page.getByText('已暂停引用：agenda.pdf', { exact: false }).waitFor();
      await send(page, '我想看原文件');
      assert.equal(await page.locator('#message-input').inputValue(), '我想看原文件');
      assert.equal(await page.evaluate(() => window.__fixture.requests.length), 0);
      await page.locator('#new-chat').tap();
      assert.equal(await page.locator('#chat-file-context').isVisible(), false);
      await send(page, '新对话不用带文件');
      await page.getByText('生成完成', { exact: true }).waitFor();
      assert.doesNotMatch(await page.evaluate(() => JSON.stringify(window.__fixture.requests)), /file-from-other-key/);
    } finally { await context.close(); }
  });
  await check('the same file picker streams large unsupported extensions via the native Files fallback', async () => {
    const { page, context } = await pageFor({ ...seeded(), single: true });
    try {
      await page.locator('[data-page="chat"]').click();
      await page.locator('#attachment-input').setInputFiles({ name: 'opaque.foo', mimeType: 'application/octet-stream',
        buffer: Buffer.alloc(8 * 1024 * 1024 + 13) });
      await page.locator('#messages').getByText('已存储：opaque.foo', { exact: false }).waitFor();
      const calls = await page.evaluate(() => window.__fixture.requests);
      assert.deepEqual(calls.map(item => item.upload.phase), ['create', 'single']);
      assert.equal(calls[1].upload.documentId, 'fixture_document');
      assert.equal(calls[1].count, 0);
    } finally { await context.close(); }
  });
  await check('photo question stays a separate chat action and does not auto-upload a file', async () => {
    const { page, context } = await pageFor(seeded());
    try {
      await page.locator('[data-page="chat"]').tap();
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '用照片提问' }).tap()]);
      const buffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
      await chooser.setFiles({ name: 'photo.png', mimeType: 'image/png', buffer });
      await page.locator('#attachment-preview img').waitFor();
      assert.equal(await page.evaluate(() => window.__fixture.requests.length), 0);
      await page.locator('#send-message').tap();
      await page.waitForFunction(() => document.querySelector('.message.assistant .message-meta')?.textContent === '生成完成');
      const call = await page.evaluate(() => window.__fixture.requests.at(-1));
      assert.equal(call.path, '/chat/completions');
      assert.match(call.body.messages.at(-1).content[1].image_url.url, /^data:image\/jpeg;base64,/);
    } finally { await context.close(); }
  });
  await check('streaming keeps updating after leaving and returning to the chat tab', async () => {
    const { page, context } = await pageFor(seeded());
    try {
      await send(page, '慢速回复切换页面');
      await page.waitForFunction(() => document.querySelector('.message-body')?.textContent.includes('正在整理'));
      await page.locator('[data-page="community"]').click();
      await page.locator('[data-page="chat"]').click();
      await page.waitForFunction(() => document.querySelector('.message-meta')?.textContent === '生成完成', null, { timeout: 6000 });
      assert.match(await page.locator('.message-body').innerText(), /完整回答已经到达/);
    } finally { await context.close(); }
  });
  await check('mobile workbench submits structured research tasks, streams results and saves a local record', async () => {
    const { page, context } = await pageFor(seeded());
    try {
      await page.locator('[data-page="work"]').click();
      await page.locator('#work-mode-grid button').nth(3).click();
      assert.match(await page.locator('#work-mode-grid .selected').textContent(), /游戏客户端研究/);
      await page.locator('#work-target').fill('TARGET game-client.exe v1.2');
      await page.locator('#work-host').fill('HOST process / module');
      await page.locator('#work-request').fill('整理模块、协议、渲染和反作弊观测记录');
      await page.locator('#work-submit').click();
      await page.waitForFunction(() => document.querySelector('#work-output-title')?.textContent.includes('已完成'));
      assert.match(await page.locator('#work-output').textContent(), /冷咖啡/);
      assert.equal(await page.locator('#work-history .work-history-row').count(), 1);
      await page.locator('#work-copy').click();
      assert.match(await page.evaluate(() => window.__fixture.copied.at(-1)), /冷咖啡/);
      await page.locator('#work-share').click();
      assert.match(await page.evaluate(() => window.__fixture.shared.at(-1)), /游戏客户端研究/);
      const saved = await page.evaluate(() => JSON.stringify(window.__fixture.state()));
      assert.doesNotMatch(saved, /fixture-key-not-a-real-credential|apiKey/);
      assert.match(saved, /TARGET game-client\.exe/);
    } finally { await context.close(); }
  });
  await check('Markdown is sanitized and external links open only after explicit click', async () => {
    const { page, context } = await pageFor(seeded());
    try {
      await send(page, 'Markdown 显示测试');
      await page.waitForFunction(() => document.querySelector('.message-meta')?.textContent === '生成完成');
      assert.equal(await page.locator('.message-body h1').textContent(), '安全显示');
      assert.equal(await page.locator('.message-body img, .message-body script').count(), 0);
      assert.equal(await page.evaluate(() => Boolean(window.__xss)), false);
      assert.equal(externalAttempts.filter(url => url.includes('tracking.invalid')).length, 0);
      await page.locator('.message-body a').click();
      assert.equal(await page.evaluate(() => window.__fixture.external.at(-1)), 'https://example.org/docs');
    } finally { await context.close(); }
  });
  await check('public configuration export excludes Key and history, with accessible licenses', async () => {
    const seed = seeded(); seed.state.conversations = [{ id: 'fixture-chat', title: '保密会话标记', messages: [{ id: 'fixture-user', role: 'user', text: 'PRIVATE_CHAT_SENTINEL' }], updated: 1 }];
    const { page, context } = await pageFor(seed);
    try {
      await page.locator('#settings-open').click();
      await page.locator('#export-config').click();
      const shared = await page.evaluate(() => window.__fixture.shared.at(-1));
      assert.doesNotMatch(shared, /PRIVATE_CHAT_SENTINEL|fixture-key|apiKey|conversations/);
      assert.match(shared, /coldcoffee-mobile-public-v1/);
      await page.locator('#licenses-open').click();
      await page.locator('#content-dialog').waitFor({ state: 'visible' });
      assert.match(await page.locator('#content-body').textContent(), /GNU GPL v3/);
      assert.match(await page.locator('#content-body').textContent(), /Chatbox/);
      assert.equal(await page.locator('#content-body pre').count(), 2);
    } finally { await context.close(); }
  });
  await check('all QQ groups, current Telegram links, and honest WeChat invitation flow', async () => {
    const { page, context } = await pageFor();
    try {
      await page.locator('[data-page="community"]').click();
      assert.equal(await page.locator('.qq-card').count(), 4);
      const numbers = ['1057540028', '1077074552', '618179023', '1131239659'];
      for (const [index, number] of numbers.entries()) {
        await page.locator('.qq-card').nth(index).click();
        assert.equal(await page.locator('#qr-number').textContent(), number);
        await page.locator('#qr-copy').click();
        assert.equal(await page.evaluate(() => window.__fixture.copied.at(-1)), number);
        await page.locator('#qr-dialog [data-close]').click();
      }
      await page.locator('[data-external="telegram"]').click();
      await page.locator('[data-external="channel"]').click();
      assert.deepEqual(await page.evaluate(() => window.__fixture.external), ['https://t.me/coolcoffeeai', 'https://t.me/chachachalkf']);
      await page.locator('#wechat-help').click();
      assert.match(await page.locator('#toast').textContent(), /QQ 群私聊管理/);
      assert.match(await page.locator('.custom-service').textContent(), /收费本机安装与定制/);
    } finally { await context.close(); }
  });
  await check('font/theme settings and 360px navigation remain usable without horizontal overflow', async () => {
    const { page, context } = await pageFor();
    try {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.locator('#settings-open').click();
      await page.locator('#font-size').selectOption('21');
      await page.locator('#theme').selectOption('dark');
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), '21px');
      await page.locator('#settings-dialog [data-close]').click();
      for (const route of ['home', 'chat', 'work', 'providers', 'community']) {
        await page.locator(`[data-page="${route}"]`).click();
        await noOverflow(page);
      }
      await page.locator('#settings-open').click();
      await page.locator('#font-size').selectOption('16');
      await page.locator('#theme').selectOption('light');
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), '16px');
    } finally { await context.close(); }
  });
  if (process.argv.includes('--capture') || process.env.COLDCOFFEE_MOBILE_CAPTURE === '1') {
    await check('capture isolated frontend screenshots with original published art', async () => {
      for (const file of ['assets/icon.png', 'assets/avatar.png', 'assets/hero.webp']) await stat(path.join(web, file));
      const { page, context } = await pageFor(seeded());
      try {
        await page.evaluate(() => { document.querySelector('#runtime-badge').textContent = '隔离测试界面'; });
        await page.screenshot({ path: path.join(output, 'coldcoffee-mobile-home.png') });
        await send(page, '帮我规划一个可以完成的小项目');
        await page.waitForFunction(() => document.querySelector('.message-meta')?.textContent === '生成完成');
        await page.evaluate(() => { document.querySelector('#runtime-badge').textContent = '隔离测试界面'; });
        await page.screenshot({ path: path.join(output, 'coldcoffee-mobile-chat.png') });
        await page.locator('[data-page="community"]').click();
        await page.evaluate(() => { document.querySelector('#runtime-badge').textContent = '隔离测试界面'; });
        await page.screenshot({ path: path.join(output, 'coldcoffee-mobile-community.png') });
        await page.locator('[data-page="work"]').click();
        await page.locator('#work-mode-grid button').first().click();
        await page.locator('#work-target').fill('TARGET sample.exe · SHA256 fixture');
        await page.locator('#work-host').fill('HOST / module');
        await page.locator('#work-request').fill('整理入口、证据和下一步');
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(80);
        await page.evaluate(() => { document.querySelector('#runtime-badge').textContent = '隔离测试界面'; });
        await page.screenshot({ path: path.join(output, 'coldcoffee-mobile-work.png') });
      } finally { await context.close(); }
      const featured = seeded();
      featured.state.model = 'legacy-chat';
      featured.catalog = [{ id: 'relay/gpt-6.3-astra' }, { id: 'relay/gpt-6.2-sol' }, { id: 'legacy-chat' }];
      const { page: modelPage, context: modelContext } = await pageFor(featured);
      try {
        await modelPage.locator('[data-page="chat"]').click();
        await modelPage.locator('#model-open').click();
        await modelPage.waitForFunction(() => document.querySelector('#model-status')?.textContent.includes('读取成功'));
        await modelPage.screenshot({ path: path.join(output, 'coldcoffee-mobile-models.png') });
      } finally { await modelContext.close(); }
    });
  }
} catch (error) {
  results.push({ name: 'test infrastructure', ok: false, error: error.message });
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
if (errors.length) results.push({ name: 'no unexpected browser exceptions', ok: false, errors: [...new Set(errors)] });
if (externalAttempts.length) results.push({ name: 'no unsolicited external requests', ok: false, urls: [...new Set(externalAttempts)] });
const report = { ok: results.every(item => item.ok), fixture: true, realApiRequests: 0, checkedAt: new Date().toISOString(), checks: results };
await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ok: report.ok, checks: results.length, passed: results.filter(item => item.ok).length, failed: results.filter(item => !item.ok).length, report: 'mobile/work/ui/report.json' }));
if (!report.ok) process.exitCode = 1;

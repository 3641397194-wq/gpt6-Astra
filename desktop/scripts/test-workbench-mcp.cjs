'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const http = require('node:http');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const { promisify } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const { _electron } = require('playwright');
const { RUNTIME, callBridge } = require('../src/lib/workbench-mcp/connection.cjs');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'work', 'workbench-mcp');
const profile = path.join(output, randomUUID());
const cli = path.join(root, 'src', 'lib', 'workbench-mcp', 'cli.cjs');
const env = {};
for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'DISPLAY', 'XAUTHORITY', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TMPDIR', '__CF_USER_TEXT_ENCODING']) {
  if (process.env[key]) env[key] = process.env[key];
}
Object.assign(env, { HOME: profile, USERPROFILE: profile, APPDATA: path.join(profile, 'Roaming'),
  LOCALAPPDATA: path.join(profile, 'Local'), TEMP: path.join(profile, 'Temp'), TMP: path.join(profile, 'Temp'),
  XDG_CONFIG_HOME: path.join(profile, 'config'), XDG_DATA_HOME: path.join(profile, 'data'),
  XDG_CACHE_HOME: path.join(profile, 'cache'), XDG_STATE_HOME: path.join(profile, 'state'),
  COLDCOFFEE_GATEWAY_TEST_HOME: path.join(profile, 'gateway') });
fs.mkdirSync(env.TEMP, { recursive: true });

function launch(userData, mcp) {
  const executablePath = process.env.COLDCOFFEE_APP_EXECUTABLE || process.env.COLDCOFFEE_TEST_ELECTRON || require('electron');
  const packaged = !!process.env.COLDCOFFEE_APP_EXECUTABLE;
  const loader = path.join(path.dirname(require.resolve('playwright-core/package.json')), 'lib/server/electron/loader.js');
  return _electron.launch({
    args: ['-r', loader, '--enable-logging=stderr', ...(packaged ? [] : [root]), '--preview-passive', '--user-data-dir=' + userData,
      ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : []),
      ...(mcp ? ['--enable-coldcoffee-mcp'] : []),
      ...(process.env.COLDCOFFEE_UI_NO_SANDBOX === '1' ? ['--no-sandbox'] : [])],
    ...(executablePath ? { executablePath } : {}),
    env, timeout: 60000,
  });
}

async function showOpenCodeConnection(userData) {
  const bin = process.env.COLDCOFFEE_TEST_OPENCODE;
  if (!bin) return null;
  const exec = promisify(execFile);
  const cwd = path.join(profile, 'opencode-host');
  fs.mkdirSync(cwd);
  const opts = { cwd, windowsHide: true, timeout: 30000, env: { ...env,
    OPENCODE_DISABLE_AUTOUPDATE: 'true', OPENCODE_DISABLE_MODELS_FETCH: 'true' } };
  const { stdout: rawVersion } = await exec(bin, ['--version'], opts);
  const version = rawVersion.match(/\d+\.\d+\.\d+/)?.[0];
  assert.ok(version, 'OpenCode did not print a version');
  const v2 = Number(version.split('.')[0]) >= 2;
  const entry = { type: 'local', command: [process.execPath, cli, '--user-data', userData],
    ...(v2 ? { protocol: 'legacy' } : { enabled: true }) };
  const config = path.join(cwd, 'opencode.json');
  fs.writeFileSync(config, JSON.stringify({ mcp: v2 ? { servers: { coldcoffee: entry } } : { coldcoffee: entry } }));
  opts.env.OPENCODE_CONFIG = config;
  async function check(args) {
    const { stdout, stderr } = await exec(bin, args, { ...opts, timeout: 6500 });
    return (stdout + stderr).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
  }
  const connected = /coldcoffee[^\r\n]*connected/i;
  if (v2) {
    // V2's standalone list starts a cold location per invocation and can
    // return before its MCP registry is populated. Warm one isolated host.
    opts.env.OPENCODE_PASSWORD = randomUUID();
    const reservation = http.createServer();
    reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
    const port = reservation.address().port;
    await new Promise(resolve => reservation.close(resolve));
    const url = 'http://127.0.0.1:' + port;
    const host = spawn(bin, ['serve', '--hostname', '127.0.0.1', '--port', String(port)], { ...opts, stdio: 'ignore' });
    const exited = once(host, 'exit');
    let last = '';
    try {
      for (let attempt = 0; attempt < 10; attempt++) {
        try { last = await check(['--server', url, 'mcp', 'list']); }
        catch { /* Wait for the isolated OpenCode host to bind. */ }
        if (connected.test(last)) break;
        await delay(350);
      }
      assert.match(last, connected);
    } finally {
      if (host.exitCode === null) host.kill();
      await exited;
    }
  } else {
    assert.match(await check(['mcp', 'list']), connected);
  }
  return { version, server: 'coldcoffee', connected: true };
}

(async () => {
  let app, child;
  const key = 'synthetic-mcp-' + randomUUID();
  const upstreamModel = 'vendor/synthetic-model';
  const id = 'mcp-fixture';
  const model = id + '/' + upstreamModel;
  let requests = 0;
  const upstream = http.createServer((req, res) => {
    requests++;
    if (req.url !== '/v1/models' || req.headers.authorization !== 'Bearer ' + key) {
      res.writeHead(404).end(); return;
    }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: upstreamModel }] }));
  });
  upstream.listen(0, '127.0.0.1'); await once(upstream, 'listening');
  const progress = step => console.log('MCP native check: ' + step);
  async function closeDesktop() {
    const current = app;
    if (!current) return;
    const childProcess = current.process();
    if (childProcess.exitCode !== null || childProcess.signalCode !== null) { app = null; return; }
    let timer;
    try {
      // Wait for a real native exit, rather than the Playwright-specific
      // transport acknowledge which can wait on a closing inspector channel.
      const exited = once(childProcess, 'exit');
      const deadline = new Promise((_, reject) => { timer = setTimeout(() => {
        childProcess.kill('SIGKILL'); reject(new Error('The isolated desktop did not finish closing within 20 seconds'));
      }, 20000); });
      const quit = current.evaluate(({ app }) => { setTimeout(() => app.quit(), 25); }).then(() => exited, () => exited);
      const [code, signal] = await Promise.race([quit, deadline]);
      assert.equal(code, 0, `native desktop exited with ${code ?? signal}`);
    } finally { clearTimeout(timer); app = null; }
  }
  const testTimer = setTimeout(() => {
    console.error('MCP native check exceeded its isolated test deadline.');
    if (child) child.kill('SIGKILL');
    app?.process()?.kill('SIGKILL');
    process.exit(1);
  }, 100000);
  try {
    const defaultProfile = path.join(profile, 'default');
    progress('launch ordinary desktop');
    app = await launch(defaultProfile, false);
    progress('ordinary desktop process connected');
    const initialPage = await app.firstWindow({ timeout: 15000 });
    progress('ordinary desktop window found');
    await initialPage.waitForLoadState('domcontentloaded', { timeout: 15000 });
    progress('open MCP panel');
    assert.ok(!fs.existsSync(path.join(defaultProfile, RUNTIME)), 'Plain launch must leave MCP disabled');
    await initialPage.locator('#mcp-open').click();
    await initialPage.locator('#mcp-panel[open]').waitFor();
    assert.equal(await initialPage.locator('#mcp-state').textContent(), '本机 MCP 未启用');
    assert.ok(await initialPage.locator('#mcp-copy').isDisabled());
    await initialPage.locator('#mcp-toggle').click();
    await initialPage.locator('#mcp-panel[data-enabled="true"]').waitFor();
    progress('MCP enabled through the real UI');
    assert.equal((await callBridge(defaultProfile, 'coldcoffee_status', {})).data.workbench, 'running');
    await initialPage.locator('#mcp-panel').screenshot({ path: path.join(output, 'mcp-panel-preview.png') });
    await initialPage.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        async writeText(text) { window.__mcpCapturedCommand = text; },
      } });
    });
    await initialPage.locator('#mcp-copy').click();
    await initialPage.waitForFunction(() => !!window.__mcpCapturedCommand);
    progress('stable registration command copied');
    const captured = await initialPage.evaluate(() => window.__mcpCapturedCommand);
    assert.match(captured, /^codex mcp add coldcoffee -- node /);
    assert.ok(captured.includes('workbench-mcp-client') && captured.includes(' --user-data '));
    for (const name of ['cli.cjs', 'connection.cjs', 'protocol.cjs']) {
      assert.deepEqual(fs.readFileSync(path.join(defaultProfile, 'workbench-mcp-client', name)),
        fs.readFileSync(path.join(path.dirname(cli), name)));
    }
    await initialPage.locator('#mcp-close').click();
    await initialPage.locator('#mcp-panel').waitFor({ state: 'hidden' });
    assert.ok(fs.existsSync(path.join(defaultProfile, RUNTIME)), 'Closing the panel is not disabling MCP');
    await initialPage.locator('.topbar').screenshot({ path: path.join(output, 'mcp-entry-preview.png') });
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows().find(window => window.webContents.getURL().includes('/workbench/index.html')).setContentSize(930, 660);
    });
    await initialPage.waitForFunction(() => window.innerWidth <= 950);
    await initialPage.locator('#mcp-open').click();
    assert.ok(await initialPage.evaluate(() => {
      const rect = document.querySelector('#mcp-panel').getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
    }), 'MCP panel should fit the narrow desktop window');
    await initialPage.locator('#mcp-toggle').click();
    await initialPage.locator('#mcp-panel[data-enabled="false"]').waitFor();
    assert.ok(!fs.existsSync(path.join(defaultProfile, RUNTIME)), 'The switch must stop the local MCP');
    progress('UI switch closed MCP; close ordinary desktop');
    await closeDesktop();

    const userData = path.join(profile, 'mcp-enabled');
    const file = path.join(env.COLDCOFFEE_GATEWAY_TEST_HOME, 'customer', '.config', 'opencode', 'opencode.json');
    const original = Buffer.from('{\n  // local synthetic config, do not touch\n  "theme": "fixture"\n}\n');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, original);
    progress('launch desktop for actual MCP tool calls');
    app = await launch(userData, true);
    progress('MCP desktop process connected');
    const page = await app.firstWindow({ timeout: 15000 });
    await page.waitForFunction(() => document.querySelector('#vg-engine')?.dataset.ready === 'true', null, { timeout: 30000 });
    const configured = await page.evaluate(payload => window.coldbrew.gateway('configure', payload), {
      id, name: '本机 MCP 演示中转', baseUrl: 'http://127.0.0.1:' + upstream.address().port + '/v1',
      key, wireApi: 'chat', remember: false,
    });
    assert.deepEqual(configured.models, [model]);
    progress('isolated synthetic model configured');
    await page.evaluate(() => window.coldbrew.gateway('snapshot'));
    const count = requests;

    await page.evaluate(() => window.coldbrew.workbenchMcp('command'));
    const installedClient = path.join(userData, 'workbench-mcp-client', 'cli.cjs');
    child = spawn(process.execPath, [installedClient, '--user-data', userData], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const closed = once(child, 'exit');
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    let sequence = 0;
    const send = value => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...value }) + '\n');
    async function call(method, params) {
      const id = ++sequence;
      send({ id, method, params });
      const line = await lines.next();
      assert.ok(!line.done, 'MCP bridge exited before its reply');
      const value = JSON.parse(line.value);
      assert.equal(value.id, id);
      assert.ok(!value.error, JSON.stringify(value.error));
      return value.result;
    }
    const hello = await call('initialize', { protocolVersion: '2025-11-25', capabilities: {},
      clientInfo: { name: 'coldcoffee-windows-smoke', version: '1' } });
    send({ method: 'notifications/initialized' });
    const { tools } = await call('tools/list', {});
    const queryTool = async (name, args = {}) => {
      const result = await call('tools/call', { name, arguments: args });
      assert.ok(!result.isError, JSON.stringify(result.content));
      return result.structuredContent;
    };
    const status = await queryTool('coldcoffee_status');
    const models = await queryTool('coldcoffee_list_models', { query: upstreamModel, limit: 1 });
    const preview = await queryTool('coldcoffee_preview_opencode', { model });
    progress('three actual MCP tool calls completed');
    assert.equal(status.gateway, 'running');
    assert.ok(status.providers.some(row => row.id === id && row.credentialConfigured));
    assert.deepEqual(models.models.map(row => row.id), [model]);
    assert.equal(preview.change, 'backup-and-update');
    assert.equal(preview.written, false);
    assert.deepEqual(fs.readFileSync(file), original);
    assert.equal(requests, count, 'MCP calls must not contact the upstream service');
    const openCode = await showOpenCodeConnection(userData);

    progress('close desktop and verify the disconnected client');
    await closeDesktop();
    assert.ok(!fs.existsSync(path.join(userData, RUNTIME)), 'MCP descriptor must be removed on quit');
    const offline = await call('tools/call', { name: 'coldcoffee_status', arguments: {} });
    assert.equal(offline.isError, true);
    child.stdin.end();
    assert.equal((await closed)[0], 0);
    child = null;

    const report = { fixtureOnly: true, platform: process.platform, mcpProtocol: hello.protocolVersion,
      tools: tools.map(tool => tool.name), status, models, preview, ...(openCode ? { openCode } : {}),
      checks: { normalLaunchLeavesMcpOff: true, uiSwitchStartsAndStopsMcp: true, copyUsesStableClient: true, narrowWindowFits: true,
        configBytesUnchanged: true, noUpstreamRequestsFromMcp: true, exitClosesMcp: true } };
    assert.ok(!JSON.stringify(report).includes(key));
    fs.writeFileSync(path.join(output, 'demo.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error('MCP native failure:', error);
    throw error;
  } finally {
    if (child) child.kill();
    if (app) await closeDesktop().catch(() => {});
    upstream.close();
    clearTimeout(testTimer);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

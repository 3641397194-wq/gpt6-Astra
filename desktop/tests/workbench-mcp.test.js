'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const { RUNTIME, startBridge, callBridge } = require('../src/lib/workbench-mcp/connection.cjs');
const { makeDispatcher } = require('../src/lib/workbench-mcp/protocol.cjs');
const { workbenchActions } = require('../src/lib/workbench-mcp/actions.cjs');
const { createDesktopMcp } = require('../src/lib/workbench-mcp/desktop.cjs');
const { ClientConnector } = require('../src/lib/visual-gateway/clients');

const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
const initialize = rpc(1, 'initialize', { protocolVersion: '2025-11-25', clientInfo: { name: 'fixture', version: '1' }, capabilities: {} });
const initialized = { jsonrpc: '2.0', method: 'notifications/initialized' };
const model = 'fixture/relay/vendor/gpt-test';

function temp(t) {
  // macOS may report /var/... through an OS alias. Test real directories
  // without weakening the application's protection against user links.
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'coldcoffee-mcp-test-'));
  const resolved = fs.realpathSync(dir);
  t.after(() => {
    if (fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() && fs.realpathSync(dir) === resolved) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  return dir;
}

test('implements MCP initialization and rejects unknown tools and extra arguments', async () => {
  let calls = 0;
  const dispatch = makeDispatcher(() => { calls++; return { ok: true, data: { from: 'workbench' } }; });
  assert.equal((await dispatch(rpc(0, 'tools/list', {}))).error.code, -32002);
  const info = await dispatch(initialize);
  assert.equal(info.result.protocolVersion, '2025-11-25');
  assert.deepEqual(info.result.capabilities, { tools: {} });
  assert.equal(await dispatch(initialized), undefined);
  const list = (await dispatch(rpc(2, 'tools/list', {}))).result.tools;
  assert.deepEqual(list.map(row => row.name), ['coldcoffee_status', 'coldcoffee_list_models', 'coldcoffee_preview_opencode']);
  assert.ok(list.every(row => row.annotations.readOnlyHint && row.inputSchema.additionalProperties === false));
  for (const args of [
    { name: 'configure', arguments: {} },
    { name: 'coldcoffee_status', arguments: { path: 'example' } },
    { name: 'coldcoffee_list_models', arguments: { limit: 101 } },
    { name: 'coldcoffee_preview_opencode', arguments: { model: 'fixture/../../other' } },
  ]) assert.equal((await dispatch(rpc(3, 'tools/call', args))).error.code, -32602);
  assert.equal(calls, 0);
  const status = (await dispatch(rpc(4, 'tools/call', { name: 'coldcoffee_status' }))).result;
  assert.equal(calls, 1);
  assert.deepEqual(status.structuredContent, { from: 'workbench' });
  assert.deepEqual(JSON.parse(status.content[0].text), status.structuredContent);
});

test('projects only the needed workbench fields and removes sensitive values from model labels and ids', () => {
  const secret = 'synthetic-session-value';
  const url = 'http://example.invalid/synthetic-api';
  const gateway = {
    bridge: { token: 'synthetic-local-session' },
    engine: { webKey: 'synthetic-web-session', status: () => ({ running: true }) },
    vault: { scrub: value => value.split(secret).join('hidden') },
    status: () => ({ engine: { running: true, url, error: secret }, warnings: [secret],
      providers: [{ id: 'fixture', name: secret, baseUrl: url, hasKey: true, models: [model] }] }),
    models: () => [{ id: model, name: '测试模型', provider: '测试中转' },
      { id: 'fixture/' + secret, name: 'hidden' }, { id: 'fixture/synthetic-web-session', name: 'hidden' }],
    clients: { previewOpenCode: () => ({ file: 'opencode.json', change: 'create' }) },
  };
  const call = workbenchActions({ getGateway: () => gateway, version: 'fixture-1' });
  const status = call('coldcoffee_status', {}).data;
  assert.equal(status.gateway, 'running');
  assert.deepEqual(status.providers, [{ id: 'fixture', name: 'fixture', credentialConfigured: true, modelCount: 1 }]);
  const list = call('coldcoffee_list_models', { query: 'RELAY', limit: 1, offset: 0 }).data;
  assert.deepEqual(list.models.map(row => row.id), [model]);
  const preview = call('coldcoffee_preview_opencode', { model });
  assert.equal(preview.data.written, false);
  const results = JSON.stringify({ status, list, preview });
  for (const privateText of [secret, url, 'synthetic-web-session', 'synthetic-local-session']) assert.ok(!results.includes(privateText));
  assert.equal(call('coldcoffee_preview_opencode', { model: 'fixture/not-in-catalog' }).ok, false);
});

test('OpenCode MCP preview preserves existing bytes, does not create directories or change a pending UI plan', async t => {
  const home = temp(t);
  const engine = { directory: path.join(home, 'engine'), url: 'http://127.0.0.1:49031', port: 49031 };
  const connector = new ClientConnector({ home, env: {}, directory: path.join(home, 'backups'), engine });
  const file = path.join(home, '.config', 'opencode', 'opencode.json');
  assert.deepEqual(connector.previewOpenCode(model), { file: 'opencode.json', change: 'create' });
  assert.ok(!fs.existsSync(path.dirname(file)));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const original = Buffer.from('{\n  // keep file unchanged\n  "theme": "fixture"\n}\n');
  fs.writeFileSync(file, original);
  const pending = await connector.plan('opencode', model);
  assert.ok(pending.id);
  assert.deepEqual(connector.previewOpenCode(model), { file: 'opencode.json', change: 'backup-and-update' });
  assert.deepEqual(fs.readFileSync(file), original);
  assert.deepEqual([...connector.plans.keys()], [pending.id]);
  assert.ok(!fs.existsSync(path.join(home, 'backups')));
});

function post(address, token, body, origin) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath: address, path: '/invoke', method: 'POST', agent: false,
      headers: { authorization: 'Bearer ' + token, ...(origin ? { origin } : {}) } },
    res => { res.resume(); resolve(res.statusCode); });
    req.once('error', reject);
    req.end(JSON.stringify(body));
  });
}

test('local pipe rejects wrong credentials, cross-origin requests, and non-allowlisted actions', async t => {
  const profile = temp(t);
  let called = 0;
  const service = await startBridge({ userData: profile, call: () => ({ ok: true, data: { called: ++called } }) });
  t.after(() => service.close());
  const file = path.join(profile, RUNTIME);
  const descriptor = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(await post(descriptor.address, 'bad', { name: 'coldcoffee_status' }), 403);
  assert.equal(await post(descriptor.address, descriptor.token, { name: 'coldcoffee_status' }, 'https://example.invalid'), 404);
  assert.equal(await post(descriptor.address, descriptor.token, { name: 'send' }), 400);
  assert.equal(called, 0);
  assert.deepEqual(await callBridge(profile, 'coldcoffee_status', {}), { ok: true, data: { called: 1 } });
  service.close();
  assert.ok(!fs.existsSync(file));
});

test('Unix MCP binds a short private socket even when the configured temp directory is long',
  { skip: process.platform === 'win32' }, async t => {
    const profile = temp(t);
    const longRoot = path.join(profile, 'long-temporary-profile-'.repeat(7));
    fs.mkdirSync(longRoot);
    const previous = process.env.TMPDIR;
    let service;
    try {
      process.env.TMPDIR = longRoot;
      service = await startBridge({ userData: profile, call: () => ({ ok: true, data: { running: true } }) });
      const descriptor = JSON.parse(fs.readFileSync(path.join(profile, RUNTIME), 'utf8'));
      assert.ok(Buffer.byteLength(descriptor.address) <= 100);
      assert.equal(fs.statSync(path.dirname(descriptor.address)).mode & 0o077, 0);
      assert.equal((await callBridge(profile, 'coldcoffee_status', {})).data.running, true);
    } finally {
      if (previous === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = previous;
      service?.close();
    }
  });

test('desktop MCP lifecycle exports a stable quoted command only on request', async t => {
  const profile = path.join(temp(t), "O'Brien space");
  const file = path.join(profile, RUNTIME);
  const clientSource = path.join(__dirname, '..', 'src', 'lib', 'workbench-mcp');
  const ui = createDesktopMcp({ userData: profile, clientSource, platform: 'win32',
    call: () => ({ ok: true, data: { running: true } }) });
  t.after(() => ui.close());
  assert.equal(ui.status().enabled, false);
  assert.throws(() => ui.command(), /开启/);
  await Promise.all([ui.enable(), ui.enable()]);
  assert.equal(ui.status().enabled, true);
  const descriptor = fs.readFileSync(file, 'utf8');
  const cli = path.join(profile, 'workbench-mcp-client', 'cli.cjs');
  assert.ok(!fs.existsSync(cli), 'Starting MCP should not copy scripts');
  const command = ui.command();
  assert.equal(command.shell, 'PowerShell');
  assert.match(command.command, /O''Brien space/);
  assert.ok(command.command.includes('workbench-mcp-client') && !command.command.includes(JSON.parse(descriptor).token));
  assert.ok(fs.readFileSync(cli).equals(fs.readFileSync(path.join(clientSource, 'cli.cjs'))));
  assert.deepEqual(await callBridge(profile, 'coldcoffee_status', {}), { ok: true, data: { running: true } });
  assert.equal((await ui.disable()).enabled, false);
  assert.ok(!fs.existsSync(file));
  assert.ok(fs.existsSync(cli), 'Existing Codex registrations survive a later restart');
});

test('stdio subprocess calls the live pipe and handles workbench shutdown', { timeout: 12000 }, async t => {
  const profile = temp(t);
  const service = await startBridge({ userData: profile, call: () => ({ ok: true, data: { workbench: 'running' } }) });
  t.after(() => service.close());
  const cli = path.join(__dirname, '..', 'src', 'lib', 'workbench-mcp', 'cli.cjs');
  const child = spawn(process.execPath, [cli, '--user-data', profile], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const exited = once(child, 'exit');
  t.after(() => { if (child.exitCode === null) child.kill(); });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = value => child.stdin.write(JSON.stringify(value) + '\n');
  const response = async () => JSON.parse((await lines.next()).value);
  send(initialize);
  assert.equal((await response()).result.serverInfo.name, 'coldcoffee-workbench');
  send(initialized);
  send(rpc(2, 'tools/call', { name: 'coldcoffee_status' }));
  assert.equal((await response()).result.structuredContent.workbench, 'running');
  service.close();
  send(rpc(3, 'tools/call', { name: 'coldcoffee_status' }));
  const unavailable = (await response()).result;
  assert.equal(unavailable.isError, true);
  assert.match(unavailable.content[0].text, /--enable-coldcoffee-mcp/);
  child.stdin.end();
  assert.equal((await exited)[0], 0);
});

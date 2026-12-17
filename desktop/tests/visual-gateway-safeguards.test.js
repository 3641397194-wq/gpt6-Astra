'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const TOML = require('smol-toml');
const {
  MagpieEngine,
  freePort,
  PORT_CANDIDATES,
  shouldPersistPort,
  forceKillProcess,
} = require('../src/lib/visual-gateway/engine');
const {
  ClientConnector,
  detectActiveCodexProcesses,
  parseCodexProcessOutput,
  CODEX_ACTIVE_PROCESS_WARNING,
} = require('../src/lib/visual-gateway/clients');
const { VisualGateway } = require('../src/lib/visual-gateway/controller');
const { lintCodexProvider, inspectCodexGatewayConfig } = require('../src/lib/client-config-safety');

function makeTempRoot(t, prefix = 'cc-vg-safeguards-') {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, prefix));
  t.after(() => {
    assert.equal(path.dirname(root), parent);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 });
  });
  return root;
}

function makeMagpieCodexFixture(t, { running = true, port = 3436, detectProcesses } = {}) {
  const root = makeTempRoot(t);
  const home = path.join(root, 'customer');
  fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
  const state = { running, port };
  const engine = {
    directory: path.join(root, 'engine'),
    get port() { return state.port; },
    set port(v) { state.port = v; },
    get url() { return state.port ? `http://127.0.0.1:${state.port}` : ''; },
    status() { return { running: state.running, port: state.port, url: this.url }; },
    async api(action, input) {
      if (action === 'set' && input.Agent === 'codex') {
        const scratchDir = path.join(engine.directory, 'engine-home', '.codex');
        fs.mkdirSync(scratchDir, { recursive: true });
        const config = [
          `model = ${JSON.stringify(input.Value)}`,
          'model_provider = "magpie"',
          'model_catalog_json = "magpie-models.json"',
          '',
          '[model_providers.magpie]',
          'name = "magpie"',
          `base_url = "http://127.0.0.1:${state.port}/v1"`,
          'wire_api = "responses"',
          '',
        ].join('\n');
        fs.writeFileSync(path.join(scratchDir, 'config.toml'), config);
        fs.writeFileSync(path.join(scratchDir, 'magpie-models.json'), '{"models":[]}\n');
      }
      return {};
    },
  };
  const connector = new ClientConnector({
    directory: path.join(root, 'backups'),
    engine,
    home,
    env: {},
    detectProcesses: detectProcesses || (async () => ({ running: false, processes: [], warning: '' })),
  });
  return { root, home, state, engine, connector, configFile: path.join(home, '.codex', 'config.toml') };
}

test('Fix 1: freePort retries preferred port, falls back through fixed candidate pool, and preserves anchor on ephemeral fallback', async () => {
  assert.deepEqual(PORT_CANDIDATES, [3436, 3437, 3438, 13436, 13437]);

  // 1. Transient failure on preferred port recovers on retry #2 without switching ports
  const attempts = [];
  let preferredCalls = 0;
  const recovered = await freePort(3436, {
    retries: 3,
    retryDelayMs: 5,
    bind: async port => {
      attempts.push(port);
      if (port === 3436 && ++preferredCalls < 3) throw new Error('EADDRINUSE');
      return port;
    },
  });
  assert.equal(recovered, 3436);
  assert.deepEqual(attempts, [3436, 3436, 3436]);

  // 2. Persistent conflict on preferred falls back sequentially to fixed candidate pool
  const poolAttempts = [];
  const pooled = await freePort(3436, {
    retries: 2,
    retryDelayMs: 0,
    bind: async port => {
      poolAttempts.push(port);
      if (port === 3436 || port === 3437) throw new Error('EADDRINUSE');
      return port;
    },
  });
  assert.equal(pooled, 3438);
  assert.deepEqual(poolAttempts, [3436, 3436, 3437, 3438]);

  // 3. Full pool conflict falls back to ephemeral bind(0), and shouldPersistPort refuses to overwrite anchor
  const fullAttempts = [];
  const ephemeral = await freePort(3436, {
    retries: 2,
    retryDelayMs: 0,
    bind: async port => {
      fullAttempts.push(port);
      if (port !== 0) throw new Error('EADDRINUSE');
      return 54321;
    },
  });
  assert.equal(ephemeral, 54321);
  assert.deepEqual(fullAttempts, [3436, 3436, 3437, 3438, 13436, 13437, 0]);
  assert.equal(shouldPersistPort(54321, 3436), false);
  assert.equal(shouldPersistPort(3436, 3436), true);
  assert.equal(shouldPersistPort(3437, 3436), true);
  assert.equal(shouldPersistPort(54321, 0), true);

  // 4. Real loopback test with an occupied preferred port picks the next free custom candidate
  const holder = net.createServer();
  holder.listen(0, '127.0.0.1');
  await once(holder, 'listening');
  const busyPort = holder.address().port;
  const altHolder = net.createServer();
  altHolder.listen(0, '127.0.0.1');
  await once(altHolder, 'listening');
  const freeCandidate = altHolder.address().port;
  await new Promise(resolve => altHolder.close(resolve));
  try {
    const chosen = await freePort(busyPort, { retries: 2, retryDelayMs: 5, candidates: [busyPort, freeCandidate] });
    assert.equal(chosen, freeCandidate);
  } finally {
    await new Promise(resolve => holder.close(resolve));
  }
});

test('Fix 1: stop() force-kills stubborn child after grace timeout and Windows path invokes taskkill /F /T', async t => {
  // Windows taskkill branch unit check
  const calls = [];
  const fakeSignals = [];
  forceKillProcess(
    { pid: 4242, kill: sig => fakeSignals.push(sig) },
    { platform: 'win32', spawnSyncImpl: (cmd, args, opts) => calls.push({ cmd, args, opts }) }
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, 'taskkill');
  assert.deepEqual(calls[0].args, ['/PID', '4242', '/T', '/F']);
  assert.equal(calls[0].opts.windowsHide, true);
  assert.deepEqual(fakeSignals, ['SIGKILL']);

  // Live stubborn subprocess test (Unix SIGTERM ignored -> escalated to SIGKILL)
  if (process.platform !== 'win32') {
    const root = makeTempRoot(t);
    let escalated = false;
    const engine = new MagpieEngine({
      directory: root,
      resources: path.join(root, 'res'),
      stopGraceMs: 120,
      forceKillWaitMs: 1500,
      forceKill: child => { escalated = true; forceKillProcess(child); },
    });
    const child = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); console.log("ready"); setInterval(() => {}, 1000);'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    await new Promise(resolve => child.stdout.once('data', resolve));
    engine.process = child;
    engine.ready = true;
    await engine.stop();
    assert.equal(escalated, true);
    assert.equal(engine.process, null);
    assert.notEqual(child.signalCode, null);
  }
});

test('Fix 2: reconnectReason splits engine-offline, port-changed, and config-changed cleanly; startup port 0 never triggers false port-changed', async t => {
  const f = makeMagpieCodexFixture(t, { running: true, port: 3436 });
  fs.writeFileSync(f.configFile, 'model = "old"\n');

  const plan = await f.connector.plan('codex', 'coldcoffee/gpt-6.3-astra');
  f.connector.deploy(plan.id);

  // Healthy state
  let status = f.connector.list().find(c => c.id === 'codex');
  assert.equal(status.connected, true);
  assert.equal(status.canRestore, true);
  assert.equal(status.needsReconnect, false);
  assert.equal(status.reconnectReason, '');

  // Startup race / engine offline (port === 0, running === false)
  f.state.running = false;
  f.state.port = 0;
  status = f.connector.list().find(c => c.id === 'codex');
  assert.equal(status.connected, true);
  assert.equal(status.reconnectReason, 'engine-offline');
  assert.equal(status.needsReconnect, false);

  // Engine comes up on a different port -> true port-changed
  f.state.running = true;
  f.state.port = 3437;
  status = f.connector.list().find(c => c.id === 'codex');
  assert.equal(status.connected, true);
  assert.equal(status.reconnectReason, 'port-changed');
  assert.equal(status.needsReconnect, true);

  // Back to 3436 -> healthy again
  f.state.port = 3436;
  status = f.connector.list().find(c => c.id === 'codex');
  assert.equal(status.reconnectReason, '');
  assert.equal(status.needsReconnect, false);

  // Codex auto-writes [projects.*] -> semantic check stays connected without false alarm!
  fs.appendFileSync(f.configFile, '\n[projects."/Users/tester/demo"]\ntrust_level = "trusted"\n');
  status = f.connector.list().find(c => c.id === 'codex');
  assert.equal(status.connected, true);
  assert.equal(status.reconnectReason, '');
  assert.equal(status.needsReconnect, false);

  // User switches model_provider away from magpie -> config-changed
  const modified = fs.readFileSync(f.configFile, 'utf8').replace('model_provider = "magpie"', 'model_provider = "openai"');
  fs.writeFileSync(f.configFile, modified);
  status = f.connector.list().find(c => c.id === 'codex');
  assert.equal(status.connected, false);
  assert.equal(status.reconnectReason, 'config-changed');
  assert.equal(status.needsReconnect, true);
});

test('Fix 2: installing workflow & skills after connect + syncApplied keeps Codex connected AND restorable', async t => {
  const f = makeMagpieCodexFixture(t, { running: true, port: 3436 });
  const original = '# original customer config\nmodel = "gpt-5"\n';
  fs.writeFileSync(f.configFile, original);

  const plan = await f.connector.plan('codex', 'coldcoffee/gpt-6.3-astra');
  f.connector.deploy(plan.id);

  // Simulate beginner('install') adding prompts/cha-codex.md + model_instructions_file + MCP section to config.toml
  const promptFile = path.join(f.home, '.codex', 'prompts', 'cha-codex.md');
  fs.mkdirSync(path.dirname(promptFile), { recursive: true });
  fs.writeFileSync(promptFile, '# ColdCoffee Codex workflow\n');
  const withSkills = `model_instructions_file = "prompts/cha-codex.md"\n${fs.readFileSync(f.configFile, 'utf8')}\n[mcp_servers.coldcoffee_rea]\ncommand = "node"\n`;
  fs.writeFileSync(f.configFile, withSkills);

  // Sync manifest after skill install
  const synced = f.connector.syncApplied('codex');
  assert.deepEqual(synced, { ok: true, updated: true });

  const status = f.connector.list().find(c => c.id === 'codex');
  assert.equal(status.connected, true);
  assert.equal(status.canRestore, true);
  assert.equal(status.needsReconnect, false);
  assert.equal(status.reconnectReason, '');
  assert.equal(inspectCodexGatewayConfig(fs.readFileSync(f.configFile)).isMagpie, true);

  // Restore recovers the exact pre-connection original config
  const restored = f.connector.restore('codex');
  assert.equal(restored.ok, true);
  assert.equal(fs.readFileSync(f.configFile, 'utf8'), original);

  // If config was redirected away from magpie, syncApplied refuses to bless it
  const plan2 = await f.connector.plan('codex', 'coldcoffee/gpt-6.3-astra');
  f.connector.deploy(plan2.id);
  fs.writeFileSync(f.configFile, 'model_provider = "other"\n');
  assert.throws(() => f.connector.syncApplied('codex'), /未指向当前网关/);
});

test('Fix 3: lintCodexProvider catches broken custom providers, preserves privacy, and surfaces pre-connect/restore warnings', async t => {
  // 1. Re's broken [model_providers.sss]: missing /v1, missing env_key/bearer, missing requires_openai_auth = false
  const brokenSss = [
    'model = "gpt-6.3-astra"',
    'model_provider = "sss"',
    '[model_providers.sss]',
    'name = "sss"',
    'base_url = "https://relay.example.invalid"',
    'wire_api = "responses"',
  ].join('\n');
  const lintBroken = lintCodexProvider(TOML.parse(brokenSss));
  assert.equal(lintBroken.ok, false);
  assert.equal(lintBroken.provider, 'sss');
  assert.deepEqual(lintBroken.issues.map(i => i.code), ['missing-v1', 'missing-auth-key', 'missing-requires-openai-auth-false']);
  assert.match(lintBroken.summary, /\/v1/);
  assert.match(lintBroken.summary, /env_key/);
  assert.match(lintBroken.summary, /requires_openai_auth = false/);

  // 2. Missing provider section entirely
  const missingSection = lintCodexProvider('model_provider = "ghost"\n');
  assert.equal(missingSection.ok, false);
  assert.deepEqual(missingSection.issues.map(i => i.code), ['missing-provider-section']);

  // 3. Complete valid custom relay config passes with zero warnings and never leaks bearer tokens
  const secretToken = 'sk-fixture-do-not-leak-999';
  const validCustom = [
    'model = "gpt-6.3-astra"',
    'model_provider = "coldcoffee"',
    '[model_providers.coldcoffee]',
    'name = "coldcoffee"',
    'base_url = "https://coldcoffeeai.com/v1"',
    `experimental_bearer_token = "${secretToken}"`,
    'requires_openai_auth = false',
  ].join('\n');
  const lintValid = lintCodexProvider(validCustom);
  assert.equal(lintValid.ok, true);
  assert.deepEqual(lintValid.warnings, []);

  // Even when another field is broken, bearer token must never appear in warnings
  const brokenWithSecret = validCustom.replace('https://coldcoffeeai.com/v1', 'https://coldcoffeeai.com');
  const lintRedacted = lintCodexProvider(brokenWithSecret);
  assert.equal(lintRedacted.ok, false);
  assert.ok(!JSON.stringify(lintRedacted).includes(secretToken));

  // 4. Clean official OpenAI config and local Magpie config pass cleanly
  assert.equal(lintCodexProvider('model = "gpt-5"\n').ok, true);
  assert.equal(lintCodexProvider('model_provider = "openai"\n').ok, true);
  assert.equal(lintCodexProvider('model_provider = "magpie"\n[model_providers.magpie]\nbase_url = "http://127.0.0.1:3436/v1"\n').ok, true);

  // 5. End-to-end: plan(), list().restoreWarnings, and restore().warnings surface broken pre-connection backup
  const f = makeMagpieCodexFixture(t, { running: true, port: 3436 });
  fs.writeFileSync(f.configFile, brokenSss + '\n');
  const plan = await f.connector.plan('codex', 'coldcoffee/gpt-6.3-astra');
  assert.equal(plan.warnings.length, 3);
  f.connector.deploy(plan.id);
  const listed = f.connector.list().find(c => c.id === 'codex');
  assert.equal(listed.connected, true);
  assert.equal(listed.canRestore, true);
  assert.equal(listed.restoreWarnings.length, 3);
  const restored = f.connector.restore('codex');
  assert.equal(restored.ok, true);
  assert.equal(restored.warnings.length, 3);
});

test('Fix 3: active codex process detection parses cross-platform outputs, handles timeouts, and wires into connect/restore', async t => {
  // macOS / Linux ps output
  const unixPs = [
    '  100 /sbin/launchd',
    '  200 /Applications/Codex.app/Contents/MacOS/Codex',
    '  201 /opt/homebrew/bin/codex --model gpt-6.3-astra',
    '  202 /usr/local/bin/node /usr/local/lib/node_modules/@openai/codex/bin/codex.js',
    '  203 /usr/local/bin/node --test tests/visual-gateway-safeguards.test.js',
    '  204 /bin/zsh -c git checkout codex/desktop-client-mcp-preview',
    '  205 grep -i codex',
    '  206 /Applications/冷咖啡破甲工作台.app/Contents/MacOS/冷咖啡破甲工作台',
  ].join('\n');
  const unixParsed = parseCodexProcessOutput(unixPs, { platform: 'darwin', selfPid: 999, parentPid: 998 });
  assert.equal(unixParsed.running, true);
  assert.deepEqual(unixParsed.processes.map(p => p.pid), [200, 201, 202]);
  assert.equal(unixParsed.warning, CODEX_ACTIVE_PROCESS_WARNING);

  // Windows tasklist CSV output
  const winCsv = [
    '"Code.exe","1200","Console","1","220,000 K"',
    '"Codex.exe","4812","Console","1","130,000 K"',
    '"codex.exe","4813","Console","1","42,000 K"',
    '"node.exe","5000","Console","1","50,000 K"',
  ].join('\r\n');
  const winParsed = parseCodexProcessOutput(winCsv, { platform: 'win32', selfPid: 999, parentPid: 998 });
  assert.equal(winParsed.running, true);
  assert.deepEqual(winParsed.processes, [{ pid: 4812, name: 'Codex.exe' }, { pid: 4813, name: 'codex.exe' }]);
  assert.equal(winParsed.warning, CODEX_ACTIVE_PROCESS_WARNING);

  // Timeout / error resilience (never blocks or throws)
  const timedOut = await detectActiveCodexProcesses({
    timeoutMs: 60,
    execFileImpl: () => { /* intentionally never invokes callback */ },
  });
  assert.deepEqual(timedOut, { running: false, processes: [], warning: '' });

  const errored = await detectActiveCodexProcesses({
    execFileImpl: (_cmd, _args, _opts, cb) => cb(new Error('ENOENT')),
  });
  assert.deepEqual(errored, { running: false, processes: [], warning: '' });

  // VisualGateway execute('connect') & execute('restore') attach processWarning when mock detects Codex
  const root = makeTempRoot(t);
  const home = path.join(root, 'customer');
  fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
  fs.writeFileSync(path.join(home, '.codex', 'config.toml'), 'model = "old"\n');
  const gateway = new VisualGateway({
    directory: path.join(root, 'vg'),
    resources: path.join(root, 'res'),
    home,
    env: {},
    port: 0,
    detectProcesses: async () => ({ running: true, processes: [{ pid: 7777, name: 'Codex' }], warning: CODEX_ACTIVE_PROCESS_WARNING }),
  });
  gateway.engine.port = 3436;
  gateway.engine.url = 'http://127.0.0.1:3436';
  gateway.engine.status = () => ({ running: true, port: 3436, url: 'http://127.0.0.1:3436' });
  gateway.engine.api = async (action, input) => {
    if (action === 'set' && input.Agent === 'codex') {
      const scratchDir = path.join(gateway.engine.directory, 'engine-home', '.codex');
      fs.mkdirSync(scratchDir, { recursive: true });
      fs.writeFileSync(
        path.join(scratchDir, 'config.toml'),
        `model = ${JSON.stringify(input.Value)}\nmodel_provider = "magpie"\n[model_providers.magpie]\nbase_url = "http://127.0.0.1:3436/v1"\n`
      );
    }
    return {};
  };
  const plan = await gateway.clients.plan('codex', 'coldcoffee/gpt-6.3-astra');
  const connected = await gateway.execute('connect', { id: plan.id });
  assert.equal(connected.ok, true);
  assert.equal(connected.processWarning, CODEX_ACTIVE_PROCESS_WARNING);
  assert.deepEqual(connected.activeProcesses, [{ pid: 7777, name: 'Codex' }]);

  const restored = await gateway.execute('restore', { client: 'codex' });
  assert.equal(restored.ok, true);
  assert.equal(restored.processWarning, CODEX_ACTIVE_PROCESS_WARNING);
});

test('Fix 3: docs/TUTORIAL.md does not tell users to click disabled password reset for email already exists', () => {
  const tutorial = fs.readFileSync(path.resolve(__dirname, '../../docs/TUTORIAL.md'), 'utf8');
  assert.doesNotMatch(tutorial, /直接走「忘记密码」重置登录/);
  assert.match(tutorial, /email already exists.*QQ 群.*管理员/);
});

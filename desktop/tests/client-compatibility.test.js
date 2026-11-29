'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const TOML = require('smol-toml');
const { ClientConnector } = require('../src/lib/visual-gateway/clients');
const { parseConfig, configRoot, localizeCodexCatalogue } = require('../src/lib/client-config-safety');
const { detectDirectory } = require('../src/lib/detect-directory');
const { suggestedSkillsRoot } = require('../src/lib/local-agent-skills');
const { SEATS, LOCAL_AGENT_PROFILES } = require('../src/shared/workbench-core');
const { isolatedEnvironment } = require('../src/lib/visual-gateway/engine');
const q = value => JSON.stringify(value.replaceAll('\\', '/'));

function fixture(t, env = {}) {
  const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'cc-client-compat-'));
  t.after(() => { assert.equal(path.dirname(root), parent); fs.rmSync(root, { recursive: true, force: true }); });
  const home = path.join(root, '顾客 profile'); fs.mkdirSync(home);
  const engine = { directory: path.join(root, 'engine'), port: 3436, url: 'http://127.0.0.1:3436', async api(action, input) {
    if (action === 'set') {
      const relative = input.Agent === 'codex' ? '.codex/config.toml' : input.Agent === 'claude' ? '.claude/settings.json' : '.dsh/config.yaml';
      const file = path.join(engine.directory, 'engine-home', relative);
      const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      const next = input.Agent === 'codex' ? before.replace(/^model\s*=.*\r?$/m, 'model = '+q(input.Value)) || 'model = '+q(input.Value)+'\n'
        : input.Agent === 'claude' ? JSON.stringify({ ...parseConfig(Buffer.from(before), 'json'), model: input.Value })
          : 'model: '+JSON.stringify(input.Value)+'\n';
      fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, next);
    }
    return {};
  } };
  const connector = new ClientConnector({ home, env, engine, directory: path.join(root, 'backups') });
  function put(relative, bytes) { const file = path.join(home, relative); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes); return file; }
  return { root, home, engine, connector, put };
}

for (const [format, text] of [['toml', 'model = "unterminated'], ['json', '{"env":{},"env":{}}'], ['json', '[]'], ['yaml', 'x: 1\nx: 2'], ['patch', 'plugins: []']]) {
  test('configuration preflight rejects malformed '+format+' without exposing contents', () => {
    assert.throws(() => parseConfig(Buffer.from(text), format), /语法错误或结构错误/);
  });
}
test('configuration preflight rejects non-UTF8 instead of silently replacing bytes', () => {
  assert.throws(() => parseConfig(Buffer.from([255, 254, 0, 0]), 'toml'), /UTF-8/);
});
test('native gateway cannot inherit host client session databases, credentials or control pipes', t => {
  const f = fixture(t), source = { PATH: 'fixture-path', HTTPS_PROXY: 'http://127.0.0.1:12345', CODEX_SQLITE_HOME: 'must-not-inherit',
    CODEX_APP_TOOLS_PIPE_PATH: 'must-not-inherit', CLAUDE_API_KEY: 'must-not-inherit', GROK_HOME: 'must-not-inherit',
    OPENCODE_CONFIG: 'must-not-inherit', ZCODE_TELEMETRY_DEVICE_MID: 'must-not-inherit', OPENAI_API_KEY: 'must-not-inherit' };
  const env = isolatedEnvironment({ directory: f.root, home: f.home, config: path.join(f.root, 'config'), webKey: 'fixture-local-control', source });
  assert.equal(env.CODEX_SQLITE_HOME, path.join(f.home, '.codex'));
  assert.equal(env.CODEX_HOME, path.join(f.home, '.codex'));
  assert.equal(env.CODEX_APP_TOOLS_PIPE_PATH, undefined); assert.equal(env.CLAUDE_API_KEY, undefined);
  assert.equal(env.GROK_HOME, undefined); assert.equal(env.OPENCODE_CONFIG, undefined);
  assert.equal(env.OPENAI_API_KEY, undefined); assert.equal(env.TMPDIR, path.join(f.root, 'tmp'));
  assert.equal(env.HTTPS_PROXY, source.HTTPS_PROXY, 'system network choice stays untouched');
  assert.equal(source.CODEX_SQLITE_HOME, 'must-not-inherit', 'parent environment stays untouched');
});

test('all sixteen existing entries have deterministic isolated user-data targets', t => {
  const f = fixture(t);
  assert.equal(SEATS.length + LOCAL_AGENT_PROFILES.length, 16);
  for (const seat of SEATS) {
    const found = detectDirectory(seat.id, { env: {}, home: f.home });
    assert.ok(path.isAbsolute(found.root), seat.id);
    assert.ok(found.root.startsWith(f.home + path.sep), seat.id);
    assert.equal(fs.existsSync(found.root), false, 'path detection must not install anything');
  }
  for (const profile of LOCAL_AGENT_PROFILES) {
    const found = suggestedSkillsRoot(profile.id, { env: {}, home: f.home });
    assert.ok(profile.manualRoot ? found === '' : found.startsWith(f.home + path.sep), profile.id);
  }
});
test('blank, tilde, aliases and custom client homes resolve without relative writes', t => {
  const f = fixture(t);
  assert.equal(configRoot('  ~/.codex  ', '', f.home, 'CODEX_HOME'), path.join(f.home, '.codex'));
  assert.equal(configRoot('  ', f.home, f.home, 'CODEX_HOME'), f.home);
  assert.throws(() => configRoot('relative', '', f.home, 'CODEX_HOME'), /绝对/);
  const c = new ClientConnector({ directory: path.join(f.root, 'other'), home: f.home, engine: f.engine,
    env: { CODEX_DIR: path.join(f.home, 'custom'), CLAUDE_HOME: path.join(f.home, 'claude-custom') } });
  assert.equal(c.client('codex').root, path.join(f.home, 'custom'));
  assert.equal(c.client('claude').root, path.join(f.home, 'claude-custom'));
  for (const [client, profile, env] of [
    ['codex', 'chatgpt-dot', { CODEX_HOME: ' ', CODEX_DIR: '~/custom-codex' }],
    ['claude', 'claude-duet', { CLAUDE_CONFIG_DIR: ' ', CLAUDE_HOME: '~/custom-claude' }],
    ['grok', 'grok-bot', { GROK_HOME: ' ', GROK_DIR: '~/custom-grok' }],
  ]) {
    const installed = detectDirectory(client, { home: f.home, env }).root;
    assert.equal(suggestedSkillsRoot(profile, { home: f.home, env }), path.join(installed, 'skills'), client);
    if (client !== 'grok') assert.equal(new ClientConnector({ directory: '', home: f.home, engine: f.engine, env }).client(client).root, installed);
  }
  const bad = new ClientConnector({ directory: '', home: f.home, engine: f.engine, env: { CODEX_HOME: 'relative' } });
  assert.match(bad.list().find(c => c.id === 'codex').error, /绝对/);
  assert.equal(bad.list().find(c => c.id === 'claude').error, undefined);
});
test('Codex missing custom file fails before write or engine call, and never fabricates instructions', async t => {
  const f = fixture(t); const original = 'model = "old"\nmodel_instructions_file = "missing.md"\n';
  const file = f.put('.codex/config.toml', original);
  f.engine.api = async () => { throw new Error('engine must not run'); };
  await assert.rejects(f.connector.plan('codex', 'relay/model'), /model_instructions_file.*os error 2/);
  assert.equal(fs.readFileSync(file, 'utf8'), original); assert.equal(f.connector.plans.size, 0);
});
test('Codex regenerated model catalogue is deployed before its reference, and is repaired for older installs', async t => {
  const f = fixture(t);
  const file = f.put('.codex/config.toml', 'model = "old"\nmodel_provider = "magpie"\nmodel_catalog_json = "magpie-models.json"\n[model_providers.magpie]\nbase_url = "http://127.0.0.1:3436/v1"\nwire_api = "responses"\n');
  const before = fs.readFileSync(file), oldApi = f.engine.api;
  f.engine.api = async (...args) => {
    const result = await oldApi(...args);
    if (args[0] === 'set') fs.writeFileSync(path.join(f.engine.directory, 'engine-home/.codex/magpie-models.json'), '{"models":[]}\n');
    return result;
  };
  const plan = await f.connector.plan('codex', 'relay/model');
  assert.equal(plan.files[0].name, 'magpie-models.json');
  assert.deepEqual(fs.readFileSync(file), before);
  f.connector.deploy(plan.id);
  assert.equal(f.connector.list().find(item => item.id === 'codex').connected, true);
  assert.throws(() => f.connector.restore('codex'), /关联文件缺失/, 'never restore the broken before state');
});
test('a legacy disconnected Codex remains recoverable when its managed config has not been edited', t => {
  const f = fixture(t), original = 'model = "original"\n';
  const broken = 'model = "legacy-model"\nmodel_catalog_json = "magpie-models.json"\n';
  const file = f.put('.codex/config.toml', broken);
  const id = randomUUID(), dir = path.join(f.connector.directory, id);
  const hash = value => createHash('sha256').update(value).digest('hex');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '0.backup'), original);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ id, time: new Date().toISOString(), client: 'codex', status: 'applied',
    writes: [{ relative: 'config.toml', file, before: hash(original), after: hash(broken), backup: '0.backup' }] }));
  const status = f.connector.list().find(c => c.id === 'codex');
  assert.equal(status.connected, false); assert.equal(status.canRestore, true);
  f.connector.restore('codex'); assert.equal(fs.readFileSync(file, 'utf8'), original);
});
test('native absolute catalogue paths are rebased to the customer directory without changing other paths', async t => {
  const f = fixture(t), client = f.connector.client('codex');
  const scratchRef = path.join(client.scratch, 'magpie-models.json');
  const original = '# keep this comment\r\nmodel = "old"\r\nmodel_provider = "magpie"\r\nmodel_catalog_json = ' + q(scratchRef) + ' # keep this comment too\r\n[model_providers.magpie]\r\nbase_url = "http://127.0.0.1:3436/v1"\r\nwire_api = "responses"\r\n';
  const config = f.put('.codex/config.toml', original);
  f.engine.api = async action => {
    if (action === 'set') {
      fs.writeFileSync(path.join(client.scratch, 'config.toml'), original);
      fs.writeFileSync(scratchRef, '{"models":[]}\n');
    }
    return {};
  };
  const plan = await f.connector.plan('codex', 'relay/model');
  assert.equal(fs.readFileSync(config, 'utf8'), original);
  f.connector.deploy(plan.id);
  const installed = fs.readFileSync(config, 'utf8');
  assert.equal(TOML.parse(installed).model_catalog_json, 'magpie-models.json');
  assert.match(installed, /# keep this comment too\r\n/);
  const external = Buffer.from(original.replace(q(scratchRef), '"customer-models.json"'));
  assert.deepEqual(localizeCodexCatalogue(external, { root: client.root, home: f.home, scratch: client.scratch }), external);
  fs.unlinkSync(scratchRef);
  assert.equal(f.connector.list().find(item => item.id === 'codex').connected, true);
});
test('original custom instructions and backup bytes stay intact across connecting and restoring', async t => {
  const f = fixture(t);
  const original = '# user comment\r\nmodel = "old"\r\nmodel_instructions_file = "user-notes.md" # keep comment\r\n';
  const config = f.put('.codex/config.toml', original);
  const instructions = 'Ordinary user-owned notes.\n', prompt = f.put('.codex/user-notes.md', instructions);
  const plan = await f.connector.plan('codex', 'relay/vendor/model');
  assert.equal(fs.readFileSync(config, 'utf8'), original);
  f.connector.deploy(plan.id);
  assert.equal(TOML.parse(fs.readFileSync(config, 'utf8')).model_instructions_file, 'user-notes.md');
  assert.equal(f.connector.list().find(c => c.id === 'codex').connected, true);
  fs.unlinkSync(prompt);
  assert.equal(f.connector.list().find(c => c.id === 'codex').connected, false);
  assert.equal(f.connector.list().find(c => c.id === 'codex').needsReconnect, true);
  assert.throws(() => f.connector.restore('codex'), /os error 2/);
  f.put('.codex/user-notes.md', instructions);
  f.connector.restore('codex');
  assert.equal(fs.readFileSync(config, 'utf8'), original);
  assert.equal(fs.readFileSync(prompt, 'utf8'), instructions);
});
test('referenced file removal or edit after preview blocks connection, leaving configuration intact', async t => {
  for (const mode of ['delete', 'edit']) {
    const f = fixture(t), file = f.put('.codex/config.toml', 'model = "old"\nmodel_instructions_file = "instructions.md"\n');
    const prompt = f.put('.codex/instructions.md', 'Plain fixture.');
    const before = fs.readFileSync(file), plan = await f.connector.plan('codex', 'relay/model');
    if (mode === 'delete') fs.unlinkSync(prompt); else fs.writeFileSync(prompt, 'Changed.');
    assert.throws(() => f.connector.deploy(plan.id), /更新了配置/);
    assert.deepEqual(fs.readFileSync(file), before);
  }
});
test('missing Codex profile catalogue and role configuration are identified before deployment', async t => {
  for (const source of ['model = "old"\n[profiles.customer]\nmodel_catalog_json = "missing.json"\n', 'model = "old"\n[agents.customer]\nconfig_file = "missing.toml"\n']) {
    const f = fixture(t), file = f.put('.codex/config.toml', source);
    await assert.rejects(f.connector.plan('codex', 'relay/model'), /关联文件缺失/);
    assert.equal(fs.readFileSync(file, 'utf8'), source);
  }
});
test('all automatic connectors preview without writes and preserve originals on restore', async t => {
  for (const [id, relative, original] of [['codex', '.codex/config.toml', '# customer\nmodel = "old"\n'], ['claude', '.claude/settings.json', '{"env":{"CUSTOMER":"keep"}}\n'], ['deepseek', '.dsh/config.yaml', '# customer\nmodel: old\n'], ['opencode', '.config/opencode/opencode.json', '{"theme":"customer"}\n']]) {
    const f = fixture(t), file = f.put(relative, original);
    const plan = await f.connector.plan(id, 'relay/vendor/model');
    assert.equal(fs.readFileSync(file, 'utf8'), original, id);
    f.connector.deploy(plan.id);
    f.connector.restore(id);
    assert.equal(fs.readFileSync(file, 'utf8'), original, id);
  }
});
test('a second preview, concurrent client edit and changed gateway port cannot overwrite a newer state', async t => {
  const f = fixture(t), file = f.put('.codex/config.toml', 'model = "old"\n');
  let release; const blocked = new Promise(r => { release = r; });
  const oldApi = f.engine.api; f.engine.api = async (...args) => { await blocked; return oldApi(...args); };
  const planning = f.connector.plan('codex', 'relay/model');
  await assert.rejects(f.connector.plan('claude', 'relay/model'), /正在预览/);
  fs.writeFileSync(file, 'model = "newer-customer"\n'); release();
  await assert.rejects(planning, /预览期间更新/);
  const plan = await f.connector.plan('codex', 'relay/model');
  f.engine.port++;
  assert.throws(() => f.connector.deploy(plan.id), /端口/);
  assert.equal(TOML.parse(fs.readFileSync(file, 'utf8')).model, 'newer-customer');
});
test('OpenCode duplicate keys and nonabsolute explicit config are not silently accepted', async t => {
  const f = fixture(t); f.put('.config/opencode/opencode.json', '{"model":"first","model":"last"}');
  await assert.rejects(f.connector.plan('opencode', 'relay/model'), /结构错误/);
  const c = new ClientConnector({ directory: '', engine: f.engine, home: f.home, env: { OPENCODE_CONFIG: 'relative.json' } });
  assert.match(c.list().find(item => item.id === 'opencode').error, /绝对/);
});

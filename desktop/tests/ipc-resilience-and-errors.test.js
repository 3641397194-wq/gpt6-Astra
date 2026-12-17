'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const TOML = require('smol-toml');
const { SeatTransactions, guardPath, atomic, nextText } = require('../src/lib/seat-transactions');
const { patchToml } = require('../src/lib/upstream-config');
const { patchSeatConnection } = require('../src/lib/ida-mcp');
const { ClientConnector, ensureFile, MAX_CONFIG_BYTES } = require('../src/lib/visual-gateway/clients');
const { baseUrl, sanitizeApiKey } = require('../src/lib/visual-gateway/bridge');
const { KeyVault } = require('../src/lib/visual-gateway/vault');
const { VisualGateway } = require('../src/lib/visual-gateway/controller');
const {
  RelayAdapter,
  PROVIDER_PRESETS,
  MOCK_CATALOG,
  diagnoseRelayHttpError,
} = require('../src/lib/relay-adapter');
const { launchersFrom } = require('../src/lib/beginner-install');

function makeTempDir(t, prefix = 'cc-resilience-') {
  const base = fs.realpathSync.native(os.tmpdir());
  const root = fs.mkdtempSync(path.join(base, prefix));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(root)), base);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 });
  });
  return root;
}

test('Windows AV/lock write failures (UNKNOWN/EPERM/EBUSY/EACCES) produce actionable Chinese guidance with exact path', (t) => {
  const root = makeTempDir(t);
  const upstreamFile = path.join(root, '.coldcoffee-upstream', 'sources', 'reverse-skill', 'rce.md');
  const agentsFile = path.join(root, 'AGENTS.md');
  const origWrite = fs.writeFileSync;
  const origRename = fs.renameSync;

  for (const code of ['UNKNOWN', 'EPERM', 'EBUSY', 'EACCES']) {
    const writeMock = t.mock.method(fs, 'writeFileSync', (file, ...args) => {
      if (String(file).startsWith(upstreamFile)) {
        throw Object.assign(new Error(`${code}: synthetic block, open '${file}'`), { code, path: file });
      }
      return origWrite(file, ...args);
    });
    assert.throws(
      () => atomic(upstreamFile, Buffer.from('fixture')),
      (error) => {
        assert.ok(error.message.includes(upstreamFile), `missing path for ${code}: ${error.message}`);
        assert.ok(error.message.includes(code), `missing code for ${code}: ${error.message}`);
        assert.match(error.message, /Windows Defender|火绒|白名单/);
        assert.match(error.message, /关闭目标/);
        return true;
      }
    );
    writeMock.mock.restore();
  }

  fs.writeFileSync(agentsFile, 'old\n');
  const renameMock = t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === agentsFile) {
      throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}' -> '${to}'`), { code: 'EPERM', path: to });
    }
    return origRename(from, to);
  });
  const tx = new SeatTransactions({
    plan: () => ({ home: root, pack: '', writes: [{ kind: 'file', file: agentsFile, body: 'new\n' }] }),
  });
  tx.select(root);
  const preview = tx.preview('codex');
  assert.throws(
    () => tx.deploy(preview.id),
    (error) => {
      assert.ok(error.message.includes('AGENTS.md'));
      assert.match(error.message, /EPERM/);
      assert.match(error.message, /Windows Defender|火绒|白名单/);
      assert.match(error.message, /已回滚/);
      return true;
    }
  );
  renameMock.mock.restore();
  assert.equal(fs.readFileSync(agentsFile, 'utf8'), 'old\n');
});

test('symlink/junction errors pinpoint the exact offending directory layer including OneDrive guidance', (t) => {
  const root = makeTempDir(t);
  const outside = path.join(root, 'outside');
  fs.mkdirSync(path.join(outside, 'nested'), { recursive: true });
  const link = path.join(root, 'OneDrive');
  fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  const deepTarget = path.join(link, 'nested', 'config.toml');

  assert.throws(
    () => guardPath(deepTarget),
    (error) => {
      assert.match(error.message, /符号链接或目录联接/);
      assert.ok(error.message.includes(link), `expected offending link layer ${link} in: ${error.message}`);
      assert.match(error.message, /OneDrive/);
      assert.match(error.message, /改选/);
      return true;
    }
  );
});

test('gateway config validation accepts UTF-8 BOM and >4MB config.toml while reporting filename, size and reason on failure', async (t) => {
  const root = makeTempDir(t);
  const home = path.join(root, 'customer');
  const codexDir = path.join(home, '.codex');
  fs.mkdirSync(codexDir, { recursive: true });

  // 1. UTF-8 BOM config.toml works smoothly in gateway plan + TOML transactional update
  const bomToml = path.join(codexDir, 'config.toml');
  const bomContent = '\uFEFF# user comment\nmodel = "old"\n';
  fs.writeFileSync(bomToml, bomContent, 'utf8');
  const updatedToml = nextText({ kind: 'toml', file: bomToml, key: 'model_instructions_file', value: 'prompts/cha-codex.md' }, bomContent, {});
  assert.equal(updatedToml.startsWith('\uFEFF'), true);
  assert.equal(TOML.parse(updatedToml.slice(1)).model_instructions_file, 'prompts/cha-codex.md');

  const engine = {
    directory: path.join(root, 'engine'),
    port: 3436,
    url: 'http://127.0.0.1:3436',
    async api(action, input) {
      if (action === 'set') {
        const scratchToml = path.join(engine.directory, 'engine-home', '.codex', 'config.toml');
        const text = fs.readFileSync(scratchToml, 'utf8');
        assert.equal(text.startsWith('\uFEFF'), false, 'BOM must be stripped before native engine parses scratch config');
        fs.writeFileSync(scratchToml, text.replace('model = "old"', `model = ${JSON.stringify(input.Value)}`));
      }
      return {};
    },
  };
  const connector = new ClientConnector({ home, env: {}, engine, directory: path.join(root, 'backups') });
  const plan = await connector.plan('codex', 'relay/gpt-6.3-astra');
  assert.equal(plan.files[0].name, 'config.toml');

  // 2. Legitimate >4MB (5MB) config.toml is accepted under relaxed 16MB ceiling
  const largeValid = path.join(root, 'large-valid-config.toml');
  fs.writeFileSync(largeValid, '# ' + 'a'.repeat(5 * 1024 * 1024) + '\n');
  assert.doesNotThrow(() => ensureFile(largeValid));

  // 3. Oversized (>16MB) config reports exact filename, byte size and ceiling
  const oversized = path.join(root, 'oversized-config.toml');
  const overBytes = MAX_CONFIG_BYTES + 128;
  fs.writeFileSync(oversized, Buffer.alloc(overBytes, 0x20));
  assert.throws(
    () => ensureFile(oversized),
    (error) => {
      assert.match(error.message, /配置文件类型或大小有误/);
      assert.ok(error.message.includes('oversized-config.toml'));
      assert.ok(error.message.includes(String(overBytes)));
      assert.match(error.message, /16 MB/);
      return true;
    }
  );

  // 4. Directory masquerading as config.toml reports exact filename and directory reason
  const dirConfig = path.join(root, 'config.toml');
  fs.mkdirSync(dirConfig);
  assert.throws(
    () => ensureFile(dirConfig),
    (error) => {
      assert.match(error.message, /配置文件类型或大小有误/);
      assert.ok(error.message.includes('config.toml'));
      assert.match(error.message, /目录/);
      return true;
    }
  );
});

test('broken/duplicate REA, seat and IDA marker errors specify exact filename and repair steps', () => {
  assert.throws(
    () => patchToml('# COLDCOFFEE-REA:BEGIN\nmodel = "x"\n', { mode: 'toml', file: '/tmp/.codex/config.toml', entry: { command: 'node', args: ['a'] } }),
    (error) => {
      assert.match(error.message, /REA 配置标记损坏或重复/);
      assert.ok(error.message.includes('config.toml'));
      assert.match(error.message, /修复指引/);
      return true;
    }
  );

  assert.throws(
    () => nextText(
      { kind: 'marked', file: '/tmp/.codex/AGENTS.md', begin: '<!-- COLDCOFFEE-UPSTREAM:BEGIN -->', end: '<!-- COLDCOFFEE-UPSTREAM:END -->', body: '<!-- COLDCOFFEE-UPSTREAM:BEGIN -->\nok\n<!-- COLDCOFFEE-UPSTREAM:END -->\n' },
      '<!-- COLDCOFFEE-UPSTREAM:BEGIN -->\npartial only\n',
      {}
    ),
    (error) => {
      assert.match(error.message, /标记损坏或重复/);
      assert.ok(error.message.includes('AGENTS.md'));
      assert.match(error.message, /修复指引/);
      return true;
    }
  );

  assert.throws(
    () => patchSeatConnection('# CHA-IDA-MCP:BEGIN\n', { mode: 'toml', file: '/tmp/.codex/config.toml' }),
    (error) => {
      assert.match(error.message, /标记损坏或重复/);
      assert.ok(error.message.includes('config.toml'));
      assert.match(error.message, /修复指引/);
      return true;
    }
  );
});

test('API Key, Base URL and TOML inputs are trimmed and validated as pure ASCII without ByteString/newline crashes', async (t) => {
  // Trim leading/trailing spaces and newlines cleanly
  assert.equal(sanitizeApiKey('  sk-clean-ascii-123 \r\n'), 'sk-clean-ascii-123');
  assert.equal(baseUrl('  https://coldcoffeeai.com/v1/ \n'), 'https://coldcoffeeai.com/v1');

  // Reject Chinese / fullwidth characters (prevents ByteString >255 crash)
  assert.throws(() => sanitizeApiKey('sk-包含中文密钥'), /非 ASCII|中文/);
  assert.throws(() => sanitizeApiKey('sk-abc\ndef'), /换行/);
  assert.throws(() => sanitizeApiKey('sk-abc def'), /空格/);
  assert.throws(() => baseUrl('https://coldcoffeeai.com：443/v1'), /非 ASCII|全角/);
  assert.throws(() => baseUrl('https://coldcoffeeai.com\n/v1'), /换行/);

  // TOML writer rejects embedded newlines in string values
  assert.throws(
    () => nextText({ kind: 'toml', file: '/tmp/config.toml', key: 'base_url', value: 'https://coldcoffeeai.com\n/v1' }, '', {}),
    /换行/
  );

  // RelayAdapter rejects non-ASCII / multiline tokens and URLs before calling transport
  assert.throws(() => new RelayAdapter({ mode: 'openai', baseUrl: 'https://coldcoffeeai.com/v1', authToken: 'sk-中文-key' }), /非 ASCII|中文/);
  assert.throws(() => new RelayAdapter({ mode: 'openai', baseUrl: 'https://coldcoffeeai.com/v1（中转）', authToken: 'sk-valid' }), /非 ASCII|全角/);
  assert.throws(() => new RelayAdapter({ mode: 'openai', baseUrl: 'https://coldcoffeeai.com/v1', authToken: 'sk-line1\nsk-line2' }), /换行/);

  // Leading/trailing whitespace is trimmed cleanly in RelayAdapter
  const trimmed = new RelayAdapter({ mode: 'openai', baseUrl: '  https://coldcoffeeai.com/v1/ \n', authToken: '  sk-clean-token \r\n' });
  assert.equal(trimmed.config.baseUrl, 'https://coldcoffeeai.com/v1');
  assert.equal(trimmed.config.authToken, 'sk-clean-token');

  // KeyVault and VisualGateway reject non-ASCII key before invoking fetchImpl
  const root = makeTempDir(t);
  const vault = new KeyVault(path.join(root, 'keys'), { isEncryptionAvailable: () => false });
  assert.throws(() => vault.put('coldcoffee', 'sk-全角密钥', false), /非 ASCII|中文/);

  let fetchCalled = false;
  const gateway = new VisualGateway({
    directory: path.join(root, 'vg'),
    resources: path.join(root, 'res'),
    home: path.join(root, 'customer'),
    env: {},
    port: 0,
    fetchImpl: async () => { fetchCalled = true; return new Response('{}'); },
  });
  await assert.rejects(
    gateway.configure({ id: 'coldcoffee', baseUrl: 'https://coldcoffeeai.com/v1', key: 'sk-测试中文', remember: false }),
    /非 ASCII|中文/
  );
  assert.equal(fetchCalled, false, 'invalid non-ASCII key must fail before fetch');
});

test('relay-adapter upgrades presets/catalog and maps 400/401/403/404/429/502/503 errors to actionable Chinese hints', async () => {
  assert.ok(PROVIDER_PRESETS['gpt-6.3-astra']);
  assert.ok(PROVIDER_PRESETS['gpt-6.2-sol']);
  assert.ok(MOCK_CATALOG.workflows[0].providers.includes('gpt-6.3-astra'));
  assert.ok(MOCK_CATALOG.workflows[0].providers.includes('deepseek-v4.1-flash-1214'));

  // Direct status-code matrix checks
  assert.match(diagnoseRelayHttpError({ status: 400, detail: 'gpt-6.3-astra does not support reasoning effort "none"' }), /reasoning_effort="none"/);
  assert.match(diagnoseRelayHttpError({ status: 400, detail: 'claude-fable-5-2 requires adaptive thinking' }), /adaptive thinking/);
  assert.match(diagnoseRelayHttpError({ status: 400, detail: 'temperature is not supported for reasoning models' }), /temperature/);
  assert.match(diagnoseRelayHttpError({ status: 400, detail: 'Gemini 4 Neon is text-only: search, maps, other tools disabled' }), /纯文本/);
  assert.match(diagnoseRelayHttpError({ status: 400, detail: 'Encrypted function output content could not be decrypted' }), /新开对话/);
  assert.match(diagnoseRelayHttpError({ status: 400, detail: 'This group only supports streaming generation requests. Set stream to true.' }), /stream: true/);
  assert.match(diagnoseRelayHttpError({ status: 401, detail: 'Missing bearer token' }), /API Key 无效|api\.openai\.com/);
  assert.match(diagnoseRelayHttpError({ status: 403, detail: 'Insufficient account balance' }), /余额不足/);
  assert.match(diagnoseRelayHttpError({ status: 403, detail: '<html><title>403 Forbidden</title><body>nginx/1.22.1</body></html>', contentType: 'text/html' }), /网页防火墙|HTML/);
  assert.match(diagnoseRelayHttpError({ status: 403, detail: 'This group does not allow /v1/messages dispatch' }), /\/v1\/messages/);
  assert.match(diagnoseRelayHttpError({ status: 403, detail: 'cyber_policy_session_blocked: upstream denied the session' }), /新开对话/);
  assert.match(diagnoseRelayHttpError({ status: 404, detail: 'Model "coldcoffee/gpt-6.2-astra" not found' }), /coldcoffee\/|纯小写/);
  assert.match(diagnoseRelayHttpError({ status: 404, detail: 'Invalid URL (POST /v1/v1/messages)' }), /\/v1\/v1/);
  assert.match(diagnoseRelayHttpError({ status: 429, detail: 'API key 额度已用完' }), /独立限额/);
  assert.match(diagnoseRelayHttpError({ status: 429, detail: 'Too many pending requests, please retry later' }), /并发/);
  assert.match(diagnoseRelayHttpError({ status: 502, detail: 'Upstream service temporarily unavailable', url: 'https://coldcoffeeai.com/v1/responses' }), /上游线路|波动/);
  assert.match(diagnoseRelayHttpError({ status: 502, detail: 'Bad Gateway', url: 'http://127.0.0.1:3436/v1/responses' }), /本机代理|本地网关/);

  // End-to-end HTML 403 & secret redaction through RelayAdapter._requestOpenAI
  const secretKey = 'sk-secret-redaction-fixture-999';
  const htmlAdapter = new RelayAdapter({
    mode: 'openai',
    baseUrl: 'https://coldcoffeeai.com/v1',
    authToken: secretKey,
    transport: async () => new Response(`<html><head><title>403 Forbidden</title></head><body>nginx/1.22.1 ${secretKey}</body></html>`, {
      status: 403,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    }),
  });
  await assert.rejects(
    htmlAdapter.models(),
    (error) => {
      assert.match(error.message, /HTTP 403/);
      assert.match(error.message, /网页防火墙|HTML/);
      assert.equal(error.message.includes(secretKey), false, 'API key must stay redacted');
      return true;
    }
  );

  // End-to-end 400 reasoning_effort=none through RelayAdapter
  const paramAdapter = new RelayAdapter({
    mode: 'openai',
    baseUrl: 'https://coldcoffeeai.com/v1',
    authToken: secretKey,
    transport: async () => new Response(JSON.stringify({ error: { message: 'gpt-6.3-astra does not support reasoning effort "none"' } }), {
      status: 400,
      headers: { 'content-type': 'application/json' },
    }),
  });
  await assert.rejects(paramAdapter.models(), /HTTP 400.*reasoning_effort="none"/);
});

test('beginner-install LAUNCH.mimo matches both MiMo and MiniMax shortcuts', () => {
  const matched = launchersFrom('mimo', [
    { name: 'MiMo Code', path: 'C:\\Desktop\\MiMo Code.lnk' },
    { name: 'MiniMax Desktop', path: 'C:\\Desktop\\MiniMax Desktop.lnk' },
    { name: 'Codex', path: 'C:\\Desktop\\Codex.lnk' },
  ]);
  assert.deepEqual(matched.map((item) => item.name), ['MiMo Code', 'MiniMax Desktop']);
});

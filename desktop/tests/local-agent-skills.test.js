'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { LOCAL_AGENT_PROFILES } = require('../src/shared/workbench-core');
const localSkills = require('../src/lib/local-agent-skills');
// macOS aliases /var to /private/var; fixtures must use a canonical root.
const tempRoot = fs.realpathSync.native(os.tmpdir());

const EXPECTED_V5_IDS = [
  'live-workbench-telemetry',
  're-binary-workbench',
  'kernel-driver-diagnostics',
  'fullstack-api-protocol-lab',
  'swarm-agent-orchestrator',
  'cyber-hud-frontend-craft',
];

const EXPECTED_V5_CATEGORIES = [
  'visualization',
  'reverse-engineering',
  'systems',
  'api-protocol',
  'orchestration',
  'frontend',
];

const EXPECTED_TARGETS = ['codex', 'claude', 'gemini', 'cursor', 'opencode'];

function fixture(t) {
  const base = fs.mkdtempSync(path.join(tempRoot, 'coldcoffee-local-skills-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  return path.join(base, 'agent-skills');
}

test('five local Agent profiles include OpenCode independently from relay models', () => {
  assert.deepEqual(LOCAL_AGENT_PROFILES.map((item) => item.id), ['grok-bot', 'claude-duet', 'chatgpt-dot', 'meta-muse', 'opencode']);
  const home = path.join(tempRoot, 'coldcoffee-fixture-home');
  assert.equal(localSkills.suggestedSkillsRoot('grok-bot', { home, env: {} }), path.join(home, '.grok', 'skills'));
  assert.equal(localSkills.suggestedSkillsRoot('claude-duet', { home, env: {} }), path.join(home, '.claude', 'skills'));
  assert.equal(localSkills.suggestedSkillsRoot('chatgpt-dot', { home, env: {} }), path.join(home, '.codex', 'skills'));
  assert.equal(localSkills.suggestedSkillsRoot('meta-muse', { home, env: {} }), '');
  assert.throws(() => localSkills.preview('meta-muse'), /先选择本地 Skills 目录/);
});

test('one-click card discovery checks default skill files without creating Agent directories', (t) => {
  const base = fs.mkdtempSync(path.join(tempRoot, 'coldcoffee-local-skill-scan-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const env = {
    GROK_HOME: path.join(base, 'grok-home'),
    CLAUDE_CONFIG_DIR: path.join(base, 'claude-home'),
    CODEX_HOME: path.join(base, 'codex-home'),
  };
  const rows = localSkills.list({ home: base, env });
  assert.deepEqual(rows.map((item) => item.id), ['grok-bot', 'claude-duet', 'chatgpt-dot', 'meta-muse', 'opencode']);
  assert.ok(rows.slice(0, 3).every((item) => item.exists === false && item.installed === false && item.installFile.endsWith('SKILL.md')));
  assert.equal(rows[3].manualRoot, true);
  assert.equal(rows[3].installFile, '');
  assert.equal(fs.existsSync(env.GROK_HOME), false);
  assert.equal(fs.existsSync(env.CLAUDE_CONFIG_DIR), false);
  assert.equal(fs.existsSync(env.CODEX_HOME), false);
});

test('preview is read-only; install is backed up, hash-verified, and restorable', (t) => {
  const skillsRoot = fixture(t);
  localSkills.select('claude-duet', skillsRoot, { explicit: true });
  const plan = localSkills.preview('claude-duet');
  assert.equal(plan.changes, 1);
  assert.equal(fs.existsSync(plan.installFile), false);
  assert.match(plan.pack, /输入“冷咖啡”/);
  const deployed = localSkills.deploy('claude-duet', plan.id);
  assert.equal(deployed.changed, 1);
  assert.equal(fs.readFileSync(plan.installFile, 'utf8'), plan.pack);
  assert.equal(localSkills.verify('claude-duet').ok, true);
  const isolatedList = { home: path.join(path.dirname(skillsRoot), 'unused-home'), env: {} };
  assert.equal(localSkills.list(isolatedList).find((item) => item.id === 'claude-duet').installed, true);
  assert.equal(localSkills.history('claude-duet')[0].status, 'applied');
  const restored = localSkills.restore('claude-duet', localSkills.history('claude-duet')[0].id);
  assert.equal(restored.restored, 1);
  assert.equal(fs.existsSync(plan.installFile), false);
  assert.equal(localSkills.list(isolatedList).find((item) => item.id === 'claude-duet').exists, false);
});

test('restore stops on a user-edited skill file and leaves the changed content intact', (t) => {
  const skillsRoot = fixture(t);
  localSkills.select('grok-bot', skillsRoot);
  const plan = localSkills.preview('grok-bot');
  localSkills.deploy('grok-bot', plan.id);
  fs.appendFileSync(plan.installFile, '\nuser edit\n');
  const entry = localSkills.history('grok-bot')[0];
  assert.throws(() => localSkills.restore('grok-bot', entry.id), /文件已被其他操作修改/);
  assert.match(fs.readFileSync(plan.installFile, 'utf8'), /user edit/);
});

test('six v5.0 open-source skill packs have valid YAML frontmatter, metadata, zero emojis, and clean public isolation', () => {
  assert.deepEqual(localSkills.V5_SKILL_PACKS.map((item) => item.id), EXPECTED_V5_IDS);
  assert.deepEqual(localSkills.SKILL_CATEGORIES.map((item) => item.id), EXPECTED_V5_CATEGORIES);
  assert.deepEqual([...localSkills.V5_TARGET_CLIENTS], EXPECTED_TARGETS);

  const emojiPattern = /\p{Extended_Pictographic}/u;
  const secretPattern = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b)/;
  const personalPathPattern = /(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)[A-Za-z0-9._-]+/;
  const ipv4Pattern = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
  const allowedDocOrLoopbackIp = /^(?:127\.0\.0\.1|0\.0\.0\.0|192\.0\.2\.\d{1,3}|198\.51\.100\.\d{1,3}|203\.0\.113\.\d{1,3})$/;

  for (const pack of localSkills.V5_SKILL_PACKS) {
    assert.equal(pack.version, '5.0');
    assert.equal(pack.isV5, true);
    assert.ok(EXPECTED_V5_CATEGORIES.includes(pack.category), pack.id);
    assert.deepEqual([...pack.targets], EXPECTED_TARGETS, pack.id);
    assert.ok(pack.keywords.length >= 6, `${pack.id}: should provide trigger keywords`);

    const loaded = localSkills.readSkillPack(pack.id);
    assert.equal(loaded.frontmatter.name, pack.id, `${pack.id}: frontmatter name matches id`);
    assert.equal(typeof loaded.frontmatter.description, 'string', `${pack.id}: frontmatter description`);
    assert.ok(loaded.frontmatter.description.length >= 16, `${pack.id}: meaningful description`);
    assert.equal(String(loaded.frontmatter.version), '5.0', `${pack.id}: frontmatter version`);
    assert.equal(loaded.frontmatter.category, pack.category, `${pack.id}: frontmatter category`);
    assert.deepEqual(loaded.frontmatter.targets, EXPECTED_TARGETS, `${pack.id}: frontmatter targets`);
    assert.ok(Array.isArray(loaded.frontmatter.keywords) && loaded.frontmatter.keywords.length >= 6, `${pack.id}: frontmatter keywords`);
    assert.ok(loaded.body.trim().length >= 600, `${pack.id}: substantial operational workflow`);
    assert.equal(emojiPattern.test(loaded.raw), false, `${pack.id}: zero emojis`);
    assert.equal(secretPattern.test(loaded.raw), false, `${pack.id}: zero embedded secrets or private keys`);
    assert.equal(personalPathPattern.test(loaded.raw), false, `${pack.id}: zero hardcoded personal paths`);
    const ips = loaded.raw.match(ipv4Pattern) || [];
    for (const ip of ips) {
      assert.match(ip, allowedDocOrLoopbackIp, `${pack.id}: unexpected non-loopback/non-RFC5737 IPv4 ${ip}`);
    }
  }
});

test('v5.0 catalog, target root discovery, and filtering work without creating user directories', (t) => {
  const base = fs.mkdtempSync(path.join(tempRoot, 'coldcoffee-v5-scan-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const env = {
    CODEX_HOME: path.join(base, 'codex-home'),
    CLAUDE_CONFIG_DIR: path.join(base, 'claude-home'),
    GEMINI_HOME: path.join(base, 'gemini-home'),
    CURSOR_HOME: path.join(base, 'cursor-home'),
    OPENCODE_CONFIG_DIR: path.join(base, 'opencode-home'),
  };

  assert.equal(localSkills.targetSkillsRoot('codex', { home: base, env }), path.join(env.CODEX_HOME, 'skills'));
  assert.equal(localSkills.targetSkillsRoot('claude', { home: base, env }), path.join(env.CLAUDE_CONFIG_DIR, 'skills'));
  assert.equal(localSkills.targetSkillsRoot('gemini', { home: base, env }), path.join(env.GEMINI_HOME, 'skills'));
  assert.equal(localSkills.targetSkillsRoot('cursor', { home: base, env }), path.join(env.CURSOR_HOME, 'skills'));
  assert.equal(localSkills.targetSkillsRoot('opencode', { home: base, env }), path.join(env.OPENCODE_CONFIG_DIR, 'skills'));
  assert.equal(localSkills.suggestedSkillsRoot('kernel-driver-diagnostics', { home: base, env, target: 'cursor' }), path.join(env.CURSOR_HOME, 'skills'));

  const summary = localSkills.catalog({ home: base, env });
  assert.equal(summary.version, '5.0');
  assert.equal(summary.v5Count, 6);
  assert.equal(summary.agentProfileCount, 5);
  assert.equal(summary.totalCount, 11);
  assert.equal(summary.categories.length, 6);
  assert.ok(summary.categories.every((cat) => cat.count === 1));
  assert.equal(localSkills.listAll({ home: base, env }).length, 11);
  assert.equal(localSkills.list({ home: base, env }).length, 5);

  const reOnly = localSkills.listV5Skills({ home: base, env, category: 'reverse-engineering' });
  assert.deepEqual(reOnly.map((item) => item.id), ['re-binary-workbench']);
  const queryHit = localSkills.listV5Skills({ home: base, env, query: 'ebpf' });
  assert.deepEqual(queryHit.map((item) => item.id), ['kernel-driver-diagnostics']);

  for (const dir of Object.values(env)) {
    assert.equal(fs.existsSync(dir), false, `read-only discovery must not create ${dir}`);
  }
});

test('v5.0 skill packs support transactional preview, deploy, target sync tracking, and restore', (t) => {
  const base = fs.mkdtempSync(path.join(tempRoot, 'coldcoffee-v5-tx-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const env = {
    CODEX_HOME: path.join(base, 'codex-home'),
    CLAUDE_CONFIG_DIR: path.join(base, 'claude-home'),
    GEMINI_HOME: path.join(base, 'gemini-home'),
    CURSOR_HOME: path.join(base, 'cursor-home'),
    OPENCODE_CONFIG_DIR: path.join(base, 'opencode-home'),
  };
  const codexRoot = localSkills.suggestedSkillsRoot('live-workbench-telemetry', { home: base, env, target: 'codex' });
  localSkills.select('live-workbench-telemetry', codexRoot, { explicit: true, target: 'codex' });
  const plan = localSkills.preview('live-workbench-telemetry', { target: 'codex' });
  assert.equal(plan.changes, 1);
  assert.equal(fs.existsSync(plan.installFile), false);
  assert.equal(plan.installFile, path.join(codexRoot, 'live-workbench-telemetry', 'SKILL.md'));

  const deployed = localSkills.deploy('live-workbench-telemetry', plan.id, { target: 'codex' });
  assert.equal(deployed.changed, 1);
  assert.equal(localSkills.verify('live-workbench-telemetry', { target: 'codex' }).ok, true);

  const v5Row = localSkills.listV5Skills({ home: base, env }).find((item) => item.id === 'live-workbench-telemetry');
  assert.deepEqual(v5Row.syncedTargets, ['codex']);
  assert.equal(v5Row.syncedCount, 1);

  const txId = localSkills.history('live-workbench-telemetry', { target: 'codex' })[0].id;
  const restored = localSkills.restore('live-workbench-telemetry', txId, { target: 'codex' });
  assert.equal(restored.restored, 1);
  assert.equal(fs.existsSync(plan.installFile), false);
  const afterRow = localSkills.listV5Skills({ home: base, env }).find((item) => item.id === 'live-workbench-telemetry');
  assert.equal(afterRow.syncedCount, 0);
});

test('v5.0 trigger matcher ranks active skills for live visualizer highlighting', () => {
  const cases = [
    [{ text: 'inspect visual-gateway trace-view tok/s telemetry topology', tools: ['coldcoffee_status'] }, 'live-workbench-telemetry'],
    [{ text: 'PE binary reverse-engineering via ghidra and frida', tools: ['ida_decompile'] }, 're-binary-workbench'],
    [{ text: 'Windows WDF kernel driver IRP IOCTL crash in WinDbg', tools: [] }, 'kernel-driver-diagnostics'],
    [{ text: 'audit GraphQL websocket JWT OAuth protocol replay', tools: [] }, 'fullstack-api-protocol-lab'],
    [{ text: 'multi-agent swarm orchestrator parallel ownership verifier handoff', tools: [] }, 'swarm-agent-orchestrator'],
    [{ text: 'build neon obsidian SVG Canvas HUD and Playwright screenshot check', tools: [] }, 'cyber-hud-frontend-craft'],
  ];
  for (const [input, expectedId] of cases) {
    const hits = localSkills.matchSkillTriggers(input);
    assert.ok(hits.length >= 1, `expected match for ${expectedId}`);
    assert.equal(hits[0].id, expectedId, `top ranked skill for ${expectedId}`);
    assert.ok(hits[0].matchedKeywords.length >= 2, `${expectedId}: matched multiple keywords`);
  }
  assert.deepEqual(localSkills.matchSkillTriggers(''), []);
});

test('formatSkillsIndex builds a compact 1-line-per-skill prompt index for lazy loading', () => {
  const index = localSkills.formatSkillsIndex();
  const lines = index.split('\n').filter(Boolean);
  assert.equal(lines.length, 6);
  for (const id of EXPECTED_V5_IDS) {
    assert.ok(lines.some((line) => line.startsWith(`- ${id} [`)), `missing index line for ${id}`);
  }
  assert.ok(index.length < 1200, `index should stay compact (got ${index.length} chars)`);
  const filtered = localSkills.formatSkillsIndex({ category: 'systems' });
  assert.equal(filtered.split('\n').filter(Boolean).length, 1);
  assert.match(filtered, /kernel-driver-diagnostics/);

  const engine = require('../src/lib/prompt-engine');
  for (const id of EXPECTED_V5_IDS) {
    const loaded = localSkills.readSkillPack(id);
    const estTok = engine.estimateCompactTokens(loaded.raw);
    assert.ok(estTok <= 1180, `${id}: v5 skill tokens=${estTok} should remain compact (<=1180)`);
    assert.match(loaded.body, /## Engineering Contract/, `${id}: must include Engineering Contract`);
  }
});

test('105-skill radar distribution and Codex-first client sync coverage compute verified counts read-only', (t) => {
  const realCatalog = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../resources/upstream-skills/catalog.json'), 'utf8'),
  );
  const dist = localSkills.radarDistribution(realCatalog);
  assert.equal(dist.upstreamCount, 94);
  assert.equal(dist.v5Count, 6);
  assert.equal(dist.agentProfileCount, 5);
  assert.equal(dist.total, 105);
  assert.equal(dist.domains.length, 7);
  assert.equal(dist.domains.reduce((sum, item) => sum + item.count, 0), 105);
  assert.ok(dist.domains.every((item) => item.count > 0 && item.barWidth >= 12 && item.barWidth <= 100));

  const base = fs.mkdtempSync(path.join(tempRoot, 'coldcoffee-v5-sync-cov-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const env = {
    CODEX_HOME: path.join(base, 'codex-home'),
    CLAUDE_CONFIG_DIR: path.join(base, 'claude-home'),
    GEMINI_HOME: path.join(base, 'gemini-home'),
    CURSOR_HOME: path.join(base, 'cursor-home'),
    OPENCODE_CONFIG_DIR: path.join(base, 'opencode-home'),
  };
  const coverage = localSkills.clientSyncCoverage({ home: base, env, upstreamCount: 94 });
  assert.deepEqual(coverage.map((item) => item.id), ['codex', 'claude', 'gemini', 'cursor', 'opencode']);
  assert.equal(coverage[0].primary, true);
  assert.equal(coverage[0].totalSkills, 101);
  assert.equal(coverage[0].installedSkills, 0);
  assert.equal(coverage[0].state, 'idle');
  for (const dir of Object.values(env)) {
    assert.equal(fs.existsSync(dir), false, `coverage check must not create ${dir}`);
  }
});

test('upstream-skills-view exposes v5.0 filter pills, badges, counts, sync status, and preserves 94-skill contract', async () => {
  const byId = new Map();
  class FakeElement {
    constructor(tag, id = '') {
      this.tagName = String(tag).toUpperCase();
      this.id = id;
      this.className = '';
      this.dataset = {};
      this.attributes = new Map();
      this.style = {};
      this.children = [];
      this.parentElement = null;
      this.listeners = new Map();
      this.disabled = false;
      this.value = '';
      this.title = '';
      this._text = '';
      if (id) byId.set(id, this);
    }
    set textContent(v) { this._text = String(v ?? ''); this.children = []; }
    get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text; }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'id') { this.id = String(v); byId.set(this.id, this); }
    }
    getAttribute(k) { return this.attributes.get(k) ?? null; }
    append(...nodes) {
      for (const n of nodes) {
        if (!n) continue;
        n.parentElement = this;
        if (n.id) byId.set(n.id, n);
        this.children.push(n);
      }
    }
    insertBefore(node, ref) {
      node.parentElement = this;
      if (node.id) byId.set(node.id, node);
      const idx = this.children.indexOf(ref);
      if (idx === -1) this.children.push(node);
      else this.children.splice(idx, 0, node);
    }
    replaceChildren(...nodes) {
      this.children = [];
      this._text = '';
      this.append(...nodes);
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatch(type, detail) {
      for (const fn of this.listeners.get(type) || []) fn({ detail, preventDefault() {} });
    }
    click() { this.dispatch('click'); }
    querySelector(sel) {
      if (sel.startsWith('.')) {
        const cls = sel.slice(1);
        const walk = (node) => {
          for (const child of node.children) {
            if (child.className.split(/\s+/).includes(cls)) return child;
            const found = walk(child);
            if (found) return found;
          }
          return null;
        };
        return walk(this);
      }
      return null;
    }
    findAll(pred, out = []) {
      for (const child of this.children) {
        if (pred(child)) out.push(child);
        child.findAll(pred, out);
      }
      return out;
    }
  }

  const panel = new FakeElement('section', 'upstream-skills');
  for (const id of [
    'upstream-context', 'upstream-total-skills', 'upstream-total-files', 'upstream-total-bytes',
    'upstream-sources', 'upstream-notice', 'upstream-all-label', 'upstream-search', 'upstream-skill-count',
    'upstream-install-state', 'upstream-seat', 'upstream-status-check', 'upstream-prepare', 'upstream-refresh',
    'upstream-file-state', 'upstream-rea-state', 'upstream-runtime-state', 'upstream-result-note',
    'upstream-runtime-version', 'upstream-runtime-range', 'upstream-copy-word', 'upstream-confirm',
    'upstream-confirm-body', 'upstream-confirm-ok', 'upstream-confirm-cancel',
  ]) {
    panel.append(new FakeElement(id === 'upstream-seat' ? 'select' : id === 'upstream-search' ? 'input' : 'div', id));
  }
  const allFold = new FakeElement('details');
  allFold.className = 'upstream-all';
  const browser = new FakeElement('div');
  browser.className = 'upstream-browser';
  const skillList = new FakeElement('ul', 'upstream-skill-list');
  browser.append(skillList);
  allFold.append(browser);
  panel.append(allFold);

  const windowListeners = new Map();
  const calls = [];
  const fixtureCatalog = {
    skillCount: 94,
    fileCount: 700,
    bytes: 10 * 1024 * 1024,
    runtime: { version: '6.7.0', nodeRange: '^22.19.0' },
    sources: [
      { id: 'rea', name: 'REA', fileCount: 101, bytes: 2 * 1024 * 1024, license: 'MIT', skillCount: 5,
        skills: Array.from({ length: 5 }, (_, i) => ({ name: i ? `rea-skill-${i}` : 'rea-runner', path: `skills/rea-${i}/SKILL.md`, description: i ? 'desc' : '<img src=x onerror=alert(1)>' })) },
      { id: 'reverse-skill', name: 'reverse-skill', fileCount: 599, bytes: 8 * 1024 * 1024, license: 'MIT', skillCount: 89,
        skills: Array.from({ length: 89 }, (_, i) => ({ name: `reverse-skill-${i}`, path: `skills/s-${i}/SKILL.md`, description: 'desc' })) },
    ],
  };

  const visualNavClicks = [];
  const triggeredDemos = [];
  const demoEvents = [];
  const windowObj = {
    ColdCoffeeLiveVisualizer: {
      triggerSkillDemo(skillId) { triggeredDemos.push(skillId); },
    },
    coldbrew: {
      beginner: async (action, payload = {}) => {
        calls.push({ action, payload });
        if (action === 'catalog') return fixtureCatalog;
        return { seat: payload.seat || 'codex', upstream: { skillCount: 94, fileCount: 700, verified: true, mcp: { configured: true }, runtime: { ready: true } } };
      },
    },
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      if (ev.type === 'coldcoffee:trigger-skill-demo') demoEvents.push(ev.detail);
      for (const fn of windowListeners.get(ev.type) || []) fn(ev);
    },
  };
  const documentObj = {
    getElementById: (id) => byId.get(id) || null,
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (_ns, tag) => new FakeElement(tag),
    querySelector: (sel) => (sel === '.nav[data-page="visual"]' ? { click() { visualNavClicks.push(sel); } } : null),
    querySelectorAll: () => [],
  };

  const viewSource = fs.readFileSync(path.join(__dirname, '../src/workbench/upstream-skills-view.js'), 'utf8');
  vm.runInNewContext(viewSource, {
    window: windowObj,
    document: documentObj,
    navigator: { clipboard: { writeText: async () => {} } },
    CustomEvent: class CustomEvent { constructor(type, opts = {}) { this.type = type; this.detail = opts.detail; } },
  }, { filename: 'upstream-skills-view.js' });

  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(calls.map((c) => c.action), ['catalog'], 'only one catalog call on init');
  assert.equal(byId.get('upstream-total-skills').textContent, '94');
  assert.equal(byId.get('upstream-sources').children.length, 2);
  assert.equal(skillList.children.length, 94, 'default browser list keeps exact 94 upstream entries');
  assert.equal(panel.findAll((el) => el.tagName === 'IMG' || el.tagName === 'STYLE').length, 0, 'CSP-safe and zero images');
  assert.equal(panel.findAll((el) => el.getAttribute('style') !== null || Object.keys(el.style).length > 0).length, 0, 'zero inline style attributes for strict style-src self CSP');
  assert.equal(skillList.findAll((el) => el.tagName === 'A').length, 0, 'skill titles remain plain text');

  // Verify 105-Skill Visual Command Radar: 7 SVG distribution bars + 5 Codex-first sync coverage bars
  assert.match(byId.get('upstream-v5-radar-total').textContent, /105/);
  assert.equal(byId.get('upstream-v5-cat-bars').children.length, 7);
  assert.equal(byId.get('upstream-v5-cat-bars').findAll((el) => el.tagName === 'SVG').length, 7);
  const syncRows = byId.get('upstream-v5-sync-grid').children;
  assert.deepEqual(syncRows.map((row) => row.dataset.syncClient), ['codex', 'claude', 'gemini', 'cursor', 'opencode']);
  assert.equal(syncRows[0].dataset.primary, 'true');
  assert.equal(byId.get('upstream-v5-sync-grid').findAll((el) => el.tagName === 'SVG').length, 5);

  // Verify v5.0 panel, category pills, badges, counts, and trigger helper
  assert.equal(windowObj.ColdCoffeeV5Skills.skills.length, 6);
  assert.equal(windowObj.ColdCoffeeV5Skills.matchTriggers('kernel ioctl windbg')[0].id, 'kernel-driver-diagnostics');
  assert.match(byId.get('upstream-v5-pack-counts').textContent, /v5\.0 专项 6 项.*94 项/);
  assert.equal(byId.get('upstream-v5-categories').children.length, 7);
  assert.equal(byId.get('upstream-v5-grid').children.length, 6);

  // Interactive Skill Inspector trigger tag + purple-lightning demo button
  const firstCard = byId.get('upstream-v5-grid').children[0];
  const kwTag = firstCard.findAll((el) => el.className === 'upstream-v5-kw')[0];
  kwTag.click();
  assert.match(firstCard.textContent, /命中 #/);
  const demoBtn = firstCard.findAll((el) => el.className === 'v5-skill-demo-btn')[0];
  assert.equal(demoBtn.textContent, '在主台紫电演练');
  demoBtn.click();
  assert.deepEqual(triggeredDemos, ['live-workbench-telemetry']);
  assert.deepEqual(visualNavClicks, ['.nav[data-page="visual"]']);
  assert.equal(demoEvents[0].skillId, 'live-workbench-telemetry');

  // Filter v5.0 panel by systems category
  const systemsPill = byId.get('upstream-v5-categories').children.find((btn) => btn.dataset.category === 'systems');
  systemsPill.click();
  assert.equal(byId.get('upstream-v5-grid').children.length, 1);
  assert.equal(byId.get('upstream-v5-grid').children[0].dataset.skillId, 'kernel-driver-diagnostics');

  // Filter unified browser to v5.0 skills, then back to all upstream (94)
  const v5BrowserPill = byId.get('upstream-browser-pills').children.find((btn) => btn.dataset.browserFilter === 'v5');
  v5BrowserPill.click();
  assert.equal(skillList.children.length, 6);
  assert.match(byId.get('upstream-skill-count').textContent, /6 \/ 6/);

  const allBrowserPill = byId.get('upstream-browser-pills').children.find((btn) => btn.dataset.browserFilter === 'all');
  allBrowserPill.click();
  assert.equal(skillList.children.length, 94);

  // Sync status & Codex sync coverage bar update on install and invalidate events
  windowObj.dispatchEvent({ type: 'coldcoffee:upstream-install', detail: { seat: 'codex', upstream: { skillCount: 94, fileCount: 700, verified: true, mcp: { configured: true }, runtime: { ready: true } } } });
  assert.equal(byId.get('upstream-v5-sync-state').dataset.state, 'ready');
  assert.equal(byId.get('upstream-v5-sync-grid').children[0].dataset.state, 'ready');
  windowObj.dispatchEvent({ type: 'coldcoffee:upstream-invalidate', detail: { seat: 'codex', message: '已撤回' } });
  assert.equal(byId.get('upstream-v5-sync-state').dataset.state, 'idle');
  assert.equal(byId.get('upstream-v5-sync-grid').children[0].dataset.state, 'idle');
});

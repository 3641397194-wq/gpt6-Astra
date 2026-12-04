'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const strike = require('../src/lib/strike-suite');
const runtime = require('../src/lib/seat-runtime');
const beginner = require('../src/lib/beginner-install');
const { SeatTransactions } = require('../src/lib/seat-transactions');

function tmpdir(t, prefix = 'cc-strike-suite-') {
  const base = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), prefix));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 4, retryDelay: 40 }));
  return base;
}

test('strike-suite builds native subagents, slash commands, workflow skills, and cockpit bundle per seat', t => {
  const base = tmpdir(t);
  const wb = strike.installationWrites('workbuddy', path.join(base, 'wb'));
  assert.equal(wb.summary.workflowSkills.length, 6);
  assert.equal(wb.summary.agents.length, 6);
  assert.equal(wb.summary.commands.length, 7);
  assert.equal(wb.summary.cockpit?.enabled, true);
  assert.ok(wb.summary.cockpit.files.includes('cockpit.html'));
  assert.ok(wb.summary.cockpit.files.includes('cockpit-server.cjs'));
  assert.ok(wb.summary.cockpit.files.includes('welcome.md'));
  assert.equal(wb.writes.some(w => /[\\/]agents[\\/]coldcoffee-reverser\.md$/.test(w.file)), true);
  assert.equal(wb.writes.some(w => /[\\/]commands[\\/]coldcoffee[\\/]launch\.md$/.test(w.file)), true);
  assert.equal(wb.writes.some(w => /[\\/]skills[\\/]coldcoffee-wf-reverse[\\/]SKILL\.md$/.test(w.file)), true);

  const claude = strike.installationWrites('claude', path.join(base, 'claude'));
  assert.equal(claude.summary.agents.length, 6);
  assert.equal(claude.summary.commands.length, 7);
  assert.equal(claude.summary.cockpit, null);

  const codex = strike.installationWrites('codex', path.join(base, 'codex'));
  assert.equal(codex.summary.agents.length, 0);
  assert.equal(codex.summary.commands.length, 7);
  assert.ok(codex.summary.commands.includes('/prompts:coldcoffee-launch'));
  assert.equal(codex.writes.some(w => /[\\/]prompts[\\/]coldcoffee-reverse\.md$/.test(w.file)), true);

  const cursor = strike.installationWrites('cursor', path.join(base, 'cursor'));
  assert.equal(cursor.summary.commands.length, 7);
  assert.ok(cursor.summary.commands.includes('/coldcoffee-reverse'));
  assert.equal(cursor.writes.some(w => /[\\/]commands[\\/]coldcoffee-reverse\.md$/.test(w.file)), true);

  const mimo = strike.installationWrites('mimo', path.join(base, 'mimo'));
  assert.equal(mimo.summary.workflowSkills.length, 6);
  assert.equal(mimo.summary.agents.length, 0);
  assert.equal(mimo.summary.commands.length, 0);

  assert.throws(() => strike.installationWrites('workbuddy', 'relative-dir'), /绝对目录/);
});

test('WorkBuddy strike suite deploys, verifies, reports cockpit snapshot, and rolls back byte-for-byte', t => {
  const base = tmpdir(t);
  const home = path.join(base, 'workbuddy-home');
  fs.mkdirSync(home, { recursive: true });

  // 1. Verify full runtime.plan() integration in-memory (preserves exact 94 upstream adapters).
  const fullSpec = runtime.plan('workbuddy', home);
  assert.equal(fullSpec.upstream.skillCount, 94, 'must preserve exact 94 upstream adapter count');
  assert.equal(fullSpec.upstream.strikeSuite.agents.length, 6);
  assert.equal(fullSpec.upstream.strikeSuite.commands.length, 7);
  assert.equal(fullSpec.upstream.strikeSuite.workflowSkills.length, 6);
  assert.equal(fullSpec.upstream.strikeSuite.cockpit?.enabled, true);

  // 2. Run real transactional deploy, verify, snapshot, and byte-for-byte rollback on strike suite + AGENTS.md + mcp.json.
  const existingAgents = Buffer.from('# custom user notes\r\nKeep me intact.\r\n');
  const existingMcp = Buffer.from('{\n  "mcpServers": {\n    "custom-server": { "command": "echo" }\n  }\n}\n');
  fs.writeFileSync(path.join(home, 'AGENTS.md'), existingAgents);
  fs.writeFileSync(path.join(home, 'mcp.json'), existingMcp);

  const suite = strike.installationWrites('workbuddy', home);
  const mcpWrite = {
    kind: 'upstream-mcp', file: path.join(home, 'mcp.json'), mode: 'json',
    keys: ['mcpServers', 'coldcoffee-rea'],
    entry: { command: 'node', args: [path.join(home, '.coldcoffee-upstream', 'rea-launcher.cjs'), 'mcp'] },
    home,
  };
  const loaderWrite = {
    kind: 'marked', file: path.join(home, 'AGENTS.md'),
    body: '<!-- COLDCOFFEE-UPSTREAM:BEGIN -->\nWorkBuddy Strike Loader\n<!-- COLDCOFFEE-UPSTREAM:END -->\n',
    begin: '<!-- COLDCOFFEE-UPSTREAM:BEGIN -->', end: '<!-- COLDCOFFEE-UPSTREAM:END -->', home,
  };
  const tx = new SeatTransactions({
    plan: () => ({ home, pack: '', upstream: { strikeSuite: suite.summary }, writes: [loaderWrite, mcpWrite, ...suite.writes] }),
  });
  tx.select(home);
  const preview = tx.preview('workbuddy');
  assert.equal(fs.existsSync(path.join(home, 'agents')), false, 'preview must remain read-only');
  const deployed = tx.deploy(preview.id);
  assert.equal(deployed.ok, true);

  const verified = tx.verify('workbuddy');
  assert.equal(verified.ok, true);
  const status = strike.statusFromChecks(verified.upstream.strikeSuite, home, verified.checks);
  assert.equal(status.installed, true);
  assert.equal(status.agents, 6);
  assert.equal(status.commands, 7);
  assert.equal(status.workflows, 6);
  assert.equal(status.cockpit, true);
  assert.equal(tx.preview('workbuddy').changes, 0, 're-preview must be idempotent');

  const snapshot = beginner.cockpitSnapshot({ detect: () => ({ root: home, exists: true }) });
  assert.equal(snapshot.ok, true);
  assert.equal(snapshot.mode, 'desktop-native');
  assert.equal(snapshot.agents.length, 6);
  assert.equal(snapshot.commands.length, 7);
  assert.equal(snapshot.workflowSkills.length, 6);
  assert.equal(snapshot.mcp.rea, true);
  assert.match(snapshot.welcome, /1131239659/);
  assert.doesNotMatch(JSON.stringify(snapshot), new RegExp(home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  // Rollback restores original files byte-for-byte and removes strike suite artifacts.
  tx.restore(deployed.id);
  assert.deepEqual(fs.readFileSync(path.join(home, 'AGENTS.md')), existingAgents);
  assert.deepEqual(fs.readFileSync(path.join(home, 'mcp.json')), existingMcp);
  assert.equal(fs.existsSync(path.join(home, 'agents', 'coldcoffee-commander.md')), false);
  assert.equal(fs.existsSync(path.join(home, 'commands', 'coldcoffee', 'launch.md')), false);
  assert.equal(fs.existsSync(path.join(home, '.coldcoffee-upstream', 'workbuddy-cockpit', 'cockpit.html')), false);
});

test('WorkBuddy cockpit local server serves HUD and live status on 127.0.0.1 without leaking paths', async t => {
  const base = tmpdir(t);
  const home = path.join(base, 'wb-live');
  const deployed = strike.installationWrites('workbuddy', home);
  for (const w of deployed.writes) {
    fs.mkdirSync(path.dirname(w.file), { recursive: true });
    fs.writeFileSync(w.file, w.data);
  }
  fs.writeFileSync(path.join(home, 'mcp.json'), JSON.stringify({
    mcpServers: { 'coldcoffee-rea': { command: 'node' }, 'ida-pro-mcp': { url: 'http://127.0.0.1:13337/mcp' } },
  }));

  const serverScript = path.join(home, '.coldcoffee-upstream', 'workbuddy-cockpit', 'cockpit-server.cjs');
  const child = spawn(process.execPath, [serverScript, '--port=0', '--no-open'], {
    env: { ...process.env, WORKBUDDY_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => { if (!child.killed) child.kill(); });

  const origin = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('cockpit server startup timed out')), 8000);
    child.stdout.on('data', chunk => {
      buf += chunk.toString('utf8');
      const m = /ONLINE:\s+(http:\/\/127\.0\.0\.1:\d+)\//.exec(buf);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    child.on('exit', code => { clearTimeout(timer); reject(new Error(`cockpit server exited early: ${code}`)); });
  });

  const htmlRes = await fetch(`${origin}/`);
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.match(html, /NOIR CRIMSON STRIKE COCKPIT/);
  assert.match(html, /coldcoffee-reverser/);

  const statusRes = await fetch(`${origin}/api/status`);
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.ok, true);
  assert.equal(statusJson.mode, 'local-server');
  assert.equal(statusJson.agents.length, 6);
  assert.equal(statusJson.commands.length, 7);
  assert.equal(statusJson.workflowSkills.length, 6);
  assert.equal(statusJson.mcp.rea, true);
  assert.equal(statusJson.mcp.ida, true);
  assert.doesNotMatch(JSON.stringify(statusJson), new RegExp(home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  const traversal = await fetch(`${origin}/../../mcp.json`);
  assert.ok(traversal.status === 403 || traversal.status === 404);
});

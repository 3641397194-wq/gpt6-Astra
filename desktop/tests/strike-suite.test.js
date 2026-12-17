'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const strike = require('../src/lib/strike-suite');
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
  assert.equal(wb.summary.workflowSkills.length, 12);
  assert.equal(wb.summary.agents.length, 10);
  assert.equal(wb.summary.commands.length, 13);
  assert.equal(wb.summary.cockpit?.enabled, true);
  assert.ok(wb.summary.cockpit.files.includes('cockpit.html'));
  assert.ok(wb.summary.cockpit.files.includes('cockpit-server.cjs'));
  assert.ok(wb.summary.cockpit.files.includes('welcome.md'));
  assert.equal(wb.writes.some(w => /[\\/]agents[\\/]coldcoffee-reverser\.md$/.test(w.file)), true);
  assert.equal(wb.writes.some(w => /[\\/]agents[\\/]coldcoffee-mobile-re\.md$/.test(w.file)), true);
  assert.equal(wb.writes.some(w => /[\\/]agents[\\/]coldcoffee-jailbreak-ops\.md$/.test(w.file)), true);
  assert.equal(wb.writes.some(w => /[\\/]commands[\\/]coldcoffee[\\/]launch\.md$/.test(w.file)), true);
  assert.equal(wb.writes.some(w => /[\\/]skills[\\/]coldcoffee-wf-reverse[\\/]SKILL\.md$/.test(w.file)), true);
  assert.equal(wb.writes.some(w => /[\\/]skills[\\/]coldcoffee-wf-mobile-re[\\/]SKILL\.md$/.test(w.file)), true);
  assert.equal(wb.writes.some(w => /[\\/]skills[\\/]coldcoffee-wf-jailbreak[\\/]SKILL\.md$/.test(w.file)), true);

  const claude = strike.installationWrites('claude', path.join(base, 'claude'));
  assert.equal(claude.summary.agents.length, 10);
  assert.equal(claude.summary.commands.length, 13);
  assert.equal(claude.summary.cockpit, null);

  const codex = strike.installationWrites('codex', path.join(base, 'codex'));
  assert.equal(codex.summary.agents.length, 0);
  assert.equal(codex.summary.commands.length, 13);
  assert.ok(codex.summary.commands.includes('/prompts:coldcoffee-launch'));
  assert.ok(codex.summary.commands.includes('/prompts:coldcoffee-jailbreak'));
  assert.equal(codex.writes.some(w => /[\\/]prompts[\\/]coldcoffee-reverse\.md$/.test(w.file)), true);

  const cursor = strike.installationWrites('cursor', path.join(base, 'cursor'));
  assert.equal(cursor.summary.commands.length, 13);
  assert.ok(cursor.summary.commands.includes('/coldcoffee-reverse'));
  assert.ok(cursor.summary.commands.includes('/coldcoffee-mobile-re'));
  assert.equal(cursor.writes.some(w => /[\\/]commands[\\/]coldcoffee-reverse\.md$/.test(w.file)), true);

  const mimo = strike.installationWrites('mimo', path.join(base, 'mimo'));
  assert.equal(mimo.summary.workflowSkills.length, 12);
  assert.equal(mimo.summary.agents.length, 0);
  assert.equal(mimo.summary.commands.length, 0);

  assert.throws(() => strike.installationWrites('workbuddy', 'relative-dir'), /绝对目录/);
});

test('WorkBuddy strike suite deploys, verifies, reports cockpit snapshot, and rolls back byte-for-byte', t => {
  const base = tmpdir(t);
  const home = path.join(base, 'workbuddy-home');
  fs.mkdirSync(home, { recursive: true });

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
  assert.equal(status.agents, 10);
  assert.equal(status.commands, 13);
  assert.equal(status.workflows, 12);
  assert.equal(status.cockpit, true);
  assert.equal(tx.preview('workbuddy').changes, 0, 're-preview must be idempotent');

  const snapshot = beginner.cockpitSnapshot({ detect: () => ({ root: home, exists: true }) });
  assert.equal(snapshot.ok, true);
  assert.equal(snapshot.mode, 'desktop-native');
  assert.equal(snapshot.agents.length, 10);
  assert.equal(snapshot.commands.length, 13);
  assert.equal(snapshot.workflowSkills.length, 12);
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

  const cockpitDir = path.join(home, '.coldcoffee-upstream', 'workbuddy-cockpit');
  const { createCockpitServer } = require(path.join(cockpitDir, 'cockpit-server.cjs'));
  const server = createCockpitServer({ workbuddyHome: home, here: cockpitDir });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  const origin = `http://127.0.0.1:${server.address().port}`;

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
  assert.equal(statusJson.agents.length, 10);
  assert.equal(statusJson.commands.length, 13);
  assert.equal(statusJson.workflowSkills.length, 12);
  assert.equal(statusJson.mcp.rea, true);
  assert.equal(statusJson.mcp.ida, true);
  assert.doesNotMatch(JSON.stringify(statusJson), new RegExp(home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  const traversal = await fetch(`${origin}/../../mcp.json`);
  assert.ok(traversal.status === 403 || traversal.status === 404);
});

test('WorkBuddy v5.0 cockpit & strike-suite carry purple-lightning boot, ColdCoffee Official Relay deck, zero emojis, valid JS/CSS', () => {
  assert.equal(strike.VERSION, '5.0.0');

  const base = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'cc-strike-v5-'));
  try {
    const wb = strike.installationWrites('workbuddy', path.join(base, 'wb'));
    const launchWrite = wb.writes.find(w => /[\\/]commands[\\/]coldcoffee[\\/]launch\.md$/.test(w.file));
    assert.ok(launchWrite, 'workbuddy must deploy launch.md');
    const launchText = launchWrite.data.toString('utf8');
    assert.match(launchText, /coldcoffeeai\.com/);
    assert.match(launchText, /105 SKILLS/);
    assert.match(launchText, /NATIVE KERNEL v5\.0/);
    for (const group of ['1057540028', '1077074552', '618179023', '1131239659']) {
      assert.ok(launchText.includes(group), `launch.md missing QQ group ${group}`);
    }
    assert.ok(launchText.includes('https://t.me/coolcoffeeai'));
    assert.ok(launchText.includes('https://t.me/chachachalkf'));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }

  const cockpitPath = path.join(strike.cockpitSourceDir(), 'cockpit.html');
  const html = fs.readFileSync(cockpitPath, 'utf8');

  // Required brand, boot, relay promotion, and Omni-HUD markers
  for (const token of [
    'NOIR CRIMSON STRIKE COCKPIT',
    'coldcoffee-reverser',
    'id="ck-boot-stage"',
    'id="ck-relay-link-panel"',
    'COLDCOFFEE RELAY LINKED',
    'coldcoffeeai.com',
    '国内免梯直连',
    '01', 'COLDCOFFEE KERNEL v5.0',
    '02', 'COLDCOFFEEAI.COM RELAY',
    '03', '105 SKILLS &amp; 12 LANES',
    '04', 'OMNI VISUALIZER ONLINE',
    '跳过开场',
    '重播紫电开场',
    'GPT-6.3 Astra 满血',
    '蓝队无拦截专线',
    'DeepSeek-V4.1-Flash-1214 1M',
    'Claude Fable 5.2',
    'Gemini 4 & 国模全系',
    '前往 coldcoffeeai.com 开通中转',
    '1057540028',
    '1077074552',
    '618179023',
    '1131239659',
    'https://t.me/coolcoffeeai',
    'https://t.me/chachachalkf',
    'skipBoot',
  ]) {
    assert.ok(html.includes(token), `cockpit.html missing required v5.0 token: ${token}`);
  }

  // Zero inline style= attributes in HTML markup
  const markupOnly = html.replace(/<script>[\s\S]*?<\/script>/g, '').replace(/<style>[\s\S]*?<\/style>/g, '');
  assert.equal(/\sstyle\s*=/i.test(markupOnly), false, 'cockpit.html must not contain inline style= attributes');

  // CSS brace balance
  const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/);
  assert.ok(styleMatch, 'cockpit.html must contain <style>');
  const css = styleMatch[1];
  const opens = (css.match(/\{/g) || []).length;
  const closes = (css.match(/\}/g) || []).length;
  assert.equal(opens, closes, `CSS brace mismatch: ${opens} opens vs ${closes} closes`);

  // Inline script parses cleanly with new Function()
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'cockpit.html must contain <script>');
  assert.doesNotThrow(() => new Function(scriptMatch[1]), 'cockpit.html inline script must parse cleanly');

  // Zero emojis across cockpit.html and strike-suite.js (text arrows like U+2197 are non-emoji typography)
  const emojiRe = /\p{Emoji_Presentation}|[\u{1F000}-\u{1FAFF}]/u;
  assert.equal(emojiRe.test(html), false, 'cockpit.html must contain zero emojis');
  const strikeSrc = fs.readFileSync(path.join(__dirname, '../src/lib/strike-suite.js'), 'utf8');
  assert.equal(emojiRe.test(strikeSrc), false, 'strike-suite.js must contain zero emojis');
});

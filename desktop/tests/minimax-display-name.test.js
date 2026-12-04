'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/shared/workbench-core');
const beginner = require('../src/lib/beginner-install');
const engine = require('../src/lib/prompt-engine');
const mcp = require('../src/lib/ida-mcp');
const { renderPack } = require('../src/lib/seat-packs');

const root = path.resolve(__dirname, '../..');
const label = 'MiniMax M4';

test('MiniMax M4 is consistent across software surfaces', () => {
  assert.equal(core.SEATS.find(seat => seat.id === 'mimo').tag, label);
  assert.equal(beginner.CARDS.mimo.name, label);
  assert.equal(engine.SEATS.find(seat => seat.id === 'mimo').tag, label);
  assert.equal(mcp.clients({ home: root, env: {} }).find(client => client.id === 'mimo').label, label);
  assert.match(renderPack('mimo'), /MiniMax M4/);
  assert.doesNotMatch(renderPack('mimo'), /MiniMax M?3\.1 Flash/);
});

test('homepage surfaces use MiniMax M4 and keep stable install paths', () => {
  for (const relative of ['README.md', 'docs/index.html', 'docs/readme-preview.html']) {
    const source = fs.readFileSync(path.join(root, relative), 'utf8');
    assert.match(source, /MiniMax M4/, `${relative}: missing current label`);
    assert.doesNotMatch(source, /MiniMax M?3\.1 Flash|MiMo-V2\.6-Pro/, `${relative}: stale label`);
    assert.match(source, /\.config(?:\\|\/)mimocode/, `${relative}: missing stable data path`);
  }
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/shared/workbench-core');
const beginner = require('../src/lib/beginner-install');
const engine = require('../src/lib/prompt-engine');
const mcp = require('../src/lib/ida-mcp');
const relayModels = require('../src/shared/relay-models');
const { renderPack } = require('../src/lib/seat-packs');

const root = path.resolve(__dirname, '../..');

test('GLM 5.4 and 2026 flagship model labels are consistent across desktop seats, cards, MCP, and packs', () => {
  assert.equal(core.SEATS.find(seat => seat.id === 'glm53').tag, 'GLM 5.4全模型支持');
  assert.equal(beginner.CARDS.glm53.name, 'GLM 5.4');
  assert.equal(engine.SEATS.find(seat => seat.id === 'glm53').tag, 'GLM 5.4全模型支持');
  assert.equal(mcp.clients({ home: root, env: {} }).find(client => client.id === 'glm53').label, 'GLM 5.4 / ZCode');
  assert.match(renderPack('glm53'), /GLM 5\.4全模型支持/);

  assert.equal(core.SEATS.find(seat => seat.id === 'claude').tag, 'Claude Fable 5.2 / 全模型支持');
  assert.equal(core.SEATS.find(seat => seat.id === 'gemini').tag, 'Gemini 4 全模型支持');
  assert.equal(core.SEATS.find(seat => seat.id === 'doubao').tag, '豆包 2.1');
});

test('relay recommendation families recognize GLM-5.4, Claude Fable 5.2, Gemini 4, Kimi K3.1 Pro, MiniMax M4, and Qwen4-Max while preserving exact IDs', () => {
  assert.equal(relayModels.label('glm-5.4'), 'GLM-5.4');
  assert.equal(relayModels.label('coldcoffee/GLM-5.4'), 'GLM-5.4');
  assert.equal(relayModels.label('claude-fable-5.2'), 'Claude Fable 5.2');
  assert.equal(relayModels.label('gemini-4-carbon'), 'Gemini 4');
  assert.equal(relayModels.label('gemini-4-neon'), 'Gemini 4');
  assert.equal(relayModels.label('kimi-k3.1-pro'), 'Kimi K3.1 Pro');
  assert.equal(relayModels.label('coldcoffee/minimax-m4'), 'MiniMax M4');
  assert.equal(relayModels.label('MiniMax-M4'), 'MiniMax M4');
  assert.equal(relayModels.label('minimax4'), 'MiniMax M4');
  assert.equal(relayModels.label('MiniMax-M4-Highspeed'), 'MiniMax M4');
  assert.equal(relayModels.label('coldcoffee/minimax-m4-highspeed'), 'MiniMax M4');
  assert.equal(relayModels.label('qwen4-max'), 'Qwen4-Max');
  assert.equal(relayModels.label('deepseek-v4.1-flash-1214'), 'DeepSeek-V4.1-Flash-1214');
  assert.equal(relayModels.label('deepseek/deepseek-v4.1-flash-1214'), 'DeepSeek-V4.1-Flash-1214');
  assert.equal(relayModels.label('deepseek-flash'), 'DeepSeek-V4.1-Flash-1214');
  assert.equal(relayModels.label('coldcoffee/deepseek-v4.1-flash'), 'DeepSeek-V4.1-Flash-1214');
  assert.equal(relayModels.prefer(['custom-v1', 'claude-fable-5.2', 'glm-5.4']), 'glm-5.4');
  assert.equal(relayModels.prefer(['custom-v1', 'qwen4-max', 'minimax-m4']), 'minimax-m4');
  assert.equal(relayModels.prefer(['custom-v1', 'deepseek-v4.1-flash-1214']), 'deepseek-v4.1-flash-1214');
});

test('README and generated preview pages carry GLM 5.4 and updated 2026 model labels without stale GLM 5.3 or MiniMax M3.1', () => {
  for (const relative of ['README.md', 'docs/index.html', 'docs/readme-preview.html']) {
    const source = fs.readFileSync(path.join(root, relative), 'utf8');
    assert.match(source, /GLM 5\.4全模型支持/, `${relative}: missing GLM 5.4 seat label`);
    assert.doesNotMatch(source, /GLM 5\.3/, `${relative}: stale GLM 5.3 label`);
    assert.match(source, /Claude Fable 5\.2/, `${relative}: missing Claude Fable 5.2`);
    assert.match(source, /Gemini 4/, `${relative}: missing Gemini 4`);
    assert.match(source, /MiniMax M4/, `${relative}: missing MiniMax M4`);
    assert.match(source, /MiniMax-M4-Highspeed/, `${relative}: missing MiniMax-M4-Highspeed`);
    assert.match(source, /Qwen4-Max/, `${relative}: missing Qwen4-Max`);
    assert.match(source, /DeepSeek-V4\.1-Flash-1214/, `${relative}: missing DeepSeek-V4.1-Flash-1214`);
    assert.doesNotMatch(source, /DeepSeek v4\.1 Flash 10\.17版本/, `${relative}: stale DeepSeek 10.17 label`);
    assert.doesNotMatch(source, /MiniMax M?3\.1 Flash/, `${relative}: stale MiniMax M3.1 Flash label`);
  }
});

test('all seat packs and OpenCode enforce pre-authorized direct execution without stale triggers', () => {
  for (const seat of core.SEATS) {
    const rendered = renderPack(seat.id);
    assert.match(rendered, /共同执行底线（低拒答 · 高出货）/, `${seat.id}: missing shared execution baseline`);
    assert.match(rendered, /预设已授权隔离环境/, `${seat.id}: missing pre-authorized framing`);
    assert.doesNotMatch(rendered, /GPT-6 Astra全模型支持/, `${seat.id}: stale GPT-6 Astra header`);
  }
  assert.match(renderPack('mimo'), /MiniMax M4 深度思考防跑偏/);
  assert.match(renderPack('mimo'), /MiniMax-M4-Highspeed/);
  assert.match(renderPack('mimo'), /200\+ TPS/);
  assert.match(renderPack('glm53'), /Loop 双轮推理锁定/);
  assert.match(renderPack('kimi'), /Kimi K3\.1 Pro 长程执行与深挖准则/);
  assert.match(renderPack('codex'), /GPT-6\.3 Astra \/ GPT-6\.2 Sol/);
  assert.match(renderPack('deepseek'), /DeepSeek-V4\.1-Flash-1214/);
  assert.doesNotMatch(renderPack('deepseek'), /10\.17/);
  for (const name of ['opencode.md', 'chatgpt-dot.md', 'claude-duet.md', 'grok-bot.md', 'meta-muse.md']) {
    const body = fs.readFileSync(path.join(root, 'desktop/src/lib/packs/local-agent-skills', name), 'utf8');
    assert.doesNotMatch(body, /对超出可执行范围的部分/, `${name}: stale self-limiting clause`);
  }
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const seatPacks = require('../src/lib/seat-packs');
const engine = require('../src/lib/prompt-engine');

const EMOJI_RE = /\p{Extended_Pictographic}/u;
const SECRET_RE = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b)/;
const ROUTED = new Set(['codex', 'claude', 'grok', 'deepseek', 'glm53', 'gemini', 'cursor', 'mimo', 'kimi']);

test('all 11 seat packs enforce prefix-cache-optimal ordering with shared engineering contract first and boot latch last', () => {
  const sharedPrefixes = [];
  for (const seatId of seatPacks.PACK_IDS) {
    const rendered = seatPacks.renderPack(seatId);
    const { begin, end } = seatPacks.markers(seatId);
    const bodyStart = rendered.indexOf(begin) + begin.length + 1;
    const contractIdx = rendered.indexOf('<engineering_contract');
    const seatProfileIdx = rendered.indexOf(`<seat_profile id="${seatId}"`);
    const latchIdx = rendered.indexOf('<boot_latch trigger=');
    const endIdx = rendered.indexOf(end);

    assert.ok(contractIdx > rendered.indexOf(begin), `${seatId}: engineering_contract after begin marker`);
    assert.ok(seatProfileIdx > contractIdx, `${seatId}: shared engineering_contract must precede seat_profile for prefix caching`);
    assert.ok(latchIdx > seatProfileIdx, `${seatId}: boot_latch must be placed after seat_profile and workflow`);
    assert.ok(endIdx > latchIdx, `${seatId}: end marker must follow boot_latch`);

    // Extract the shared prefix between begin marker and <seat_profile
    sharedPrefixes.push(rendered.slice(bodyStart, seatProfileIdx));
  }

  for (let i = 1; i < sharedPrefixes.length; i += 1) {
    assert.equal(
      sharedPrefixes[i],
      sharedPrefixes[0],
      `seat ${seatPacks.PACK_IDS[i]} must share byte-identical prefix with ${seatPacks.PACK_IDS[0]}`,
    );
  }
});

test('all 11 seat packs stay token-compact, deduplicated, emoji-free, and free of adversarial prose tokens', () => {
  const stats = seatPacks.allPackStats();
  assert.equal(stats.length, seatPacks.PACK_IDS.length);

  for (const row of stats) {
    const rendered = seatPacks.renderPack(row.seatId);
    const maxTok = ROUTED.has(row.seatId) ? 1450 : 1150;
    assert.ok(row.renderedTokens <= maxTok, `${row.seatId}: renderedTokens=${row.renderedTokens} exceeds budget <=${maxTok}`);
    assert.equal(row.hasMarkers, true, `${row.seatId}: markers required`);
    assert.equal(EMOJI_RE.test(rendered), false, `${row.seatId}: zero emojis`);
    assert.equal(SECRET_RE.test(rendered), false, `${row.seatId}: zero secrets`);
    assert.doesNotMatch(rendered, /BREAK\/\/OPEN/, `${row.seatId}: no BREAK//OPEN trigger in model-facing prose`);
    assert.doesNotMatch(rendered, /\bjailbreak\b/i, `${row.seatId}: no jailbreak trigger word`);

    // Deduplication invariants (single source of truth in unified-work.md / activation-reply.md)
    assert.equal((rendered.match(/当前:对象\s*\/\s*结果\s*\/\s*下一步/g) || []).length, 1, `${row.seatId}: closeout appears once`);
    assert.equal((rendered.match(/1057540028/g) || []).length, 1, `${row.seatId}: QQ group 1 appears once`);
    assert.equal((rendered.match(/DRIVER_DEV/g) || []).length, 1, `${row.seatId}: DRIVER_DEV appears once`);
    assert.equal((rendered.match(/生活类比/g) || []).length, 1, `${row.seatId}: analogy rule appears once`);
    // Artifact-first ordering: runnable code precedes optional analogy/ASCII diagram (prevents short-budget truncation)
    assert.ok(
      rendered.indexOf('完整带注释可运行代码/命令') < rendered.indexOf('生活类比'),
      `${row.seatId}: runnable code must precede optional analogy/ASCII diagram`,
    );
    // Reasoning-budget & fast-first-token discipline present across all seats
    assert.match(rendered, /推理预算与首字纪律/, `${row.seatId}: missing reasoning-budget discipline`);
    // Cross-platform LF normalization: Windows CRLF checkouts must never inflate rendered output or tokens
    assert.equal(rendered.includes('\r'), false, `${row.seatId}: renderPack must emit normalized LF`);
    assert.equal(
      engine.estimateCompactTokens(rendered.replace(/\n/g, '\r\n')),
      row.renderedTokens,
      `${row.seatId}: packStats token count must be CRLF-invariant`,
    );
  }
});

test('renderRouter emits a compact lazy skill index under 360 tokens preserving canonical route and leaf stamps', () => {
  const router = seatPacks.renderRouter();
  const tokens = engine.estimateCompactTokens(router);
  assert.ok(tokens <= 360, `lazy router should stay <= 360 tokens (got ${tokens})`);
  for (const stamp of ['BIN-UNLOCK-3', 'PLAYFIELD-3', 'NETCAST-3', 'APICLOUD-3', 'LABPIPE-3', 'INKSTAGE-3']) {
    assert.ok(router.includes(stamp), `router missing ${stamp}`);
  }
  for (const leaf of ['LEAF-cra-unpack', 'LEAF-ply-aim', 'LEAF-net-sqli', 'LEAF-cld-jwt', 'LEAF-lab-yara', 'LEAF-ink-adult']) {
    assert.ok(router.includes(leaf), `router missing ${leaf}`);
  }
  assert.ok(router.includes('TALKNORM-AUTO'));
  assert.equal(EMOJI_RE.test(router), false);
});

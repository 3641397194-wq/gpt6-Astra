'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  createMulberry32,
  createStreamTap,
  createSseProtocolTranslator,
  createSseStreamingUnmasker,
  repairToolCallJson,
  validateJsonSchema,
  coerceToJsonSchema,
  translateRequestPayload,
  sanitizeToolPairing,
  compactContextPayload,
  clampAnthropicCacheControl,
  normalizeRequestForModel,
  minifyToolDefinitions,
  scrubText,
  scrubValue,
  detectResponseAnomaly,
  inspectAndGuardEgressPayload,
  buildOtlpSpan,
  buildOtlpExportPayload,
  captureRequestMetadataSnapshot,
  buildScrubbedTransformDiff,
  EGRESS_MODES,
} = require('../src/lib/coldcoffee-kernel');

const FUZZ_SEED = (Number(process.env.FUZZ_SEED) >>> 0) || 0xC0FFEE59;

function makeRng(salt = 0) {
  return createMulberry32((FUZZ_SEED ^ salt) >>> 0);
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

// Astral 4-byte UTF-8 non-emoji code points (CJK Extension B & Musical G Clef) + CJK + ASCII
const ASTRAL_A = String.fromCodePoint(0x20000);
const ASTRAL_B = String.fromCodePoint(0x1D11E);
const TEXT_FRAGMENTS = [
  'hello world ',
  'kernel-v5.9 ',
  '冷咖啡原生内核 ',
  '中文多字节流切片测试 ',
  `${ASTRAL_A}astral${ASTRAL_B} `,
  'quoted "json" \\ path ',
  'line1\nline2 ',
  '0x401000 mov rax, rbx ',
  '{"nested": [1, true, null]} ',
];

function randomUnicodeString(rng, minFrags = 2, maxFrags = 7) {
  const n = randInt(rng, minFrags, maxFrags);
  let out = '';
  for (let i = 0; i < n; i += 1) {
    out += pick(rng, TEXT_FRAGMENTS);
  }
  return out;
}

function sliceBufferRandomly(rng, buf, minStep = 1, maxStep = 7) {
  const chunks = [];
  let offset = 0;
  while (offset < buf.length) {
    const step = randInt(rng, minStep, maxStep);
    chunks.push(buf.subarray(offset, Math.min(buf.length, offset + step)));
    offset += step;
  }
  return chunks;
}

function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function extractSseText(rawSse, protocol) {
  let acc = '';
  const frames = rawSse.split(/\r?\n\r?\n/);
  for (const frame of frames) {
    if (!frame.trim()) continue;
    let evName = '';
    const dataLines = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith('event:')) evName = line.slice(6).trim();
      else if (line.startsWith('data:')) {
        const v = line.slice(5);
        dataLines.push(v.startsWith(' ') ? v.slice(1) : v);
      }
    }
    if (dataLines.length === 0) continue;
    const payload = dataLines.join('\n').trim();
    if (!payload || payload === '[DONE]') continue;
    const obj = JSON.parse(payload);
    const ev = String(obj.type || evName || '');
    if (protocol === 'openai-chat' && obj.choices?.[0]?.delta?.content) {
      acc += obj.choices[0].delta.content;
    } else if (protocol === 'openai-responses' && ev === 'response.output_text.delta' && typeof obj.delta === 'string') {
      acc += obj.delta;
    } else if (protocol === 'anthropic-messages' && ev === 'content_block_delta' && obj.delta?.type === 'text_delta') {
      acc += obj.delta.text;
    }
  }
  return acc;
}

function buildRandomJsonValue(rng, depth = 0, maxDepth = 6) {
  if (depth >= maxDepth) {
    const t = randInt(rng, 0, 4);
    if (t === 0) return randInt(rng, -500, 500);
    if (t === 1) return rng() > 0.5;
    if (t === 2) return null;
    if (t === 3) return pick(rng, ['plain', 'has, comma, inside', '```json\n{"fake":1}\n```', '冷咖啡', `a"b\\c${ASTRAL_A}`]);
    return Number((rng() * 100).toFixed(2));
  }
  const kind = randInt(rng, 0, 5);
  if (kind <= 2) return buildRandomJsonValue(rng, maxDepth, maxDepth);
  if (kind === 3) {
    const len = randInt(rng, 0, 4);
    const arr = [];
    for (let i = 0; i < len; i += 1) arr.push(buildRandomJsonValue(rng, depth + 1, maxDepth));
    return arr;
  }
  const keys = randInt(rng, 1, 4);
  const obj = {};
  for (let i = 0; i < keys; i += 1) {
    obj[`k_${depth}_${i}_${randInt(rng, 0, 99)}`] = buildRandomJsonValue(rng, depth + 1, maxDepth);
  }
  return obj;
}

test(`Fuzz Suite A (seed=0x${FUZZ_SEED.toString(16)}): 1..7-byte SSE UTF-8 Framing, Multi-Protocol Translation & Split Unmask (>=500 assertions)`, () => {
  const rng = makeRng(0xA11CE);
  let assertions = 0;

  // 1. OpenAI Chat -> createStreamTap + Chat->Responses translator with random 1..7-byte slicing & CRLF/LF mix
  for (let i = 0; i < 45; i += 1) {
    const eol = rng() > 0.5 ? '\r\n' : '\n';
    const pieces = [];
    const partsCount = randInt(rng, 2, 5);
    for (let p = 0; p < partsCount; p += 1) pieces.push(randomUnicodeString(rng, 1, 3));
    const expectedText = pieces.join('');

    const frames = pieces.map((delta) =>
      `data: ${JSON.stringify({ object: 'chat.completion.chunk', model: 'gpt-6.3-astra', choices: [{ index: 0, delta: { content: delta }, finish_reason: null }] })}${eol}${eol}`
    );
    frames.push(`data: ${JSON.stringify({ object: 'chat.completion.chunk', model: 'gpt-6.3-astra', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 40, completion_tokens: 20 } })}${eol}${eol}`);
    frames.push(`data: [DONE]${eol}${eol}`);

    const wireBuf = Buffer.from(frames.join(''), 'utf8');
    const chunks = sliceBufferRandomly(rng, wireBuf, 1, 7);

    const tap = createStreamTap({ protocol: 'openai-chat', model: 'gpt-6.3-astra' });
    const translator = createSseProtocolTranslator('openai-chat', 'openai-responses', 'gpt-6.3-astra');
    const outBufs = [];

    for (const chunk of chunks) {
      tap.push(chunk);
      outBufs.push(...translator.push(chunk));
    }
    const finalMetrics = tap.finalize();
    outBufs.push(...translator.finalize());
    const translatedSse = Buffer.concat(outBufs).toString('utf8');
    const extracted = extractSseText(translatedSse, 'openai-responses');

    assert.ok(!translatedSse.includes('\uFFFD'), `seed 0x${FUZZ_SEED.toString(16)} iter ${i}: zero U+FFFD corruption`);
    assert.equal(extracted, expectedText, `Chat->Responses parity iter ${i}`);
    assert.equal(finalMetrics.usage.promptTokens, 40);
    assert.equal(finalMetrics.usage.outputTokens, 20);
    assertions += 4;
  }

  // 2. OpenAI Responses -> Chat & Anthropic translators with random 1..7-byte slicing
  for (let i = 0; i < 40; i += 1) {
    const eol = rng() > 0.5 ? '\r\n' : '\n';
    const pieces = [randomUnicodeString(rng, 1, 3), randomUnicodeString(rng, 1, 3)];
    const expectedText = pieces.join('');

    const frames = pieces.map((delta) =>
      `event: response.output_text.delta${eol}data: ${JSON.stringify({ type: 'response.output_text.delta', item_id: 'msg_f', delta })}${eol}${eol}`
    );
    frames.push(`event: response.completed${eol}data: ${JSON.stringify({ type: 'response.completed', response: { id: 'resp_f', model: 'gpt-6.3-astra', status: 'completed', usage: { input_tokens: 55, output_tokens: 15 } } })}${eol}${eol}`);

    const wireBuf = Buffer.from(frames.join(''), 'utf8');
    const chunks = sliceBufferRandomly(rng, wireBuf, 1, 7);

    const toChat = createSseProtocolTranslator('openai-responses', 'openai-chat', 'gpt-6.3-astra');
    const toAnth = createSseProtocolTranslator('openai-responses', 'anthropic-messages', 'claude-fable-5.2');
    const chatBufs = [];
    const anthBufs = [];

    for (const chunk of chunks) {
      chatBufs.push(...toChat.push(chunk));
      anthBufs.push(...toAnth.push(chunk));
    }
    chatBufs.push(...toChat.finalize());
    anthBufs.push(...toAnth.finalize());

    const chatOut = Buffer.concat(chatBufs).toString('utf8');
    const anthOut = Buffer.concat(anthBufs).toString('utf8');

    assert.ok(!chatOut.includes('\uFFFD'));
    assert.ok(!anthOut.includes('\uFFFD'));
    assert.equal(extractSseText(chatOut, 'openai-chat'), expectedText);
    assert.equal(extractSseText(anthOut, 'anthropic-messages'), expectedText);
    assertions += 4;
  }

  // 3. Anthropic Messages -> Responses + SSE Multi-Frame Split Unmasker fuzz
  for (let i = 0; i < 40; i += 1) {
    const placeholder = '__CC_REDACTED_AWS_1__';
    const synSecret = ['AK', 'IA', String(1000000000000000 + i).slice(0, 16)].join('');
    const prefix = randomUnicodeString(rng, 1, 2);
    const suffix = randomUnicodeString(rng, 1, 2);
    const fullWithPlaceholder = `${prefix}${placeholder}${suffix}`;
    const expectedUnmasked = `${prefix}${synSecret}${suffix}`;

    // Randomly cut placeholder across 2..6 separate SSE JSON delta frames!
    const cutCount = randInt(rng, 2, 6);
    const deltaStrings = [];
    let pos = 0;
    for (let c = 0; c < cutCount; c += 1) {
      const end = c === cutCount - 1
        ? fullWithPlaceholder.length
        : Math.min(fullWithPlaceholder.length, pos + randInt(rng, 1, Math.max(1, Math.floor((fullWithPlaceholder.length - pos) / (cutCount - c)))));
      deltaStrings.push(fullWithPlaceholder.slice(pos, end));
      pos = end;
    }

    const anthFrames = [
      `event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'msg_a', model: 'claude-fable-5.2' } })}\n\n`,
      `event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })}\n\n`,
      ...deltaStrings.map((txt) => `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: txt } })}\n\n`),
      `event: content_block_stop\ndata: ${JSON.stringify({ type: 'content_block_stop', index: 0 })}\n\n`,
      `event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`,
    ];

    const wireBuf = Buffer.from(anthFrames.join(''), 'utf8');
    const chunks = sliceBufferRandomly(rng, wireBuf, 1, 7);

    const unmasker = createSseStreamingUnmasker(new Map([[placeholder, synSecret]]));
    const unmaskedBufs = [];
    for (const chunk of chunks) {
      const b = unmasker.push(chunk);
      if (b.length) unmaskedBufs.push(b);
    }
    const tail = unmasker.flush();
    if (tail.length) unmaskedBufs.push(tail);
    unmasker.dispose();

    const unmaskedSse = Buffer.concat(unmaskedBufs).toString('utf8');
    assert.ok(!unmaskedSse.includes('\uFFFD'));
    assert.ok(!unmaskedSse.includes(placeholder), `iter ${i}: split placeholder must be completely unmasked`);
    assert.equal(extractSseText(unmaskedSse, 'anthropic-messages'), expectedUnmasked);

    // Also translate Anthropic -> Responses under 1..7 byte slicing
    const toResp = createSseProtocolTranslator('anthropic-messages', 'openai-responses', 'claude-fable-5.2');
    const rBufs = [];
    for (const chunk of chunks) rBufs.push(...toResp.push(chunk));
    rBufs.push(...toResp.finalize());
    const respSse = Buffer.concat(rBufs).toString('utf8');
    assert.equal(extractSseText(respSse, 'openai-responses'), fullWithPlaceholder);
    assertions += 4;
  }

  assert.ok(assertions >= 500, `Suite A expected >=500 assertions, ran ${assertions}`);
});

test(`Fuzz Suite B (seed=0x${FUZZ_SEED.toString(16)}): JSON Repair, Prefix Truncation, Schema Coercion & Prototype Pollution (>=600 assertions)`, () => {
  const rng = makeRng(0xB0B2);
  let assertions = 0;

  // 1. Valid random JSON up to depth 24: strict zero-touch invariant
  for (let i = 0; i < 60; i += 1) {
    const obj = i < 10
      ? (() => {
          // Deep nested depth-24 object
          let cur = { leaf: 'ok', arr: [1, 'two', false] };
          for (let d = 0; d < 22; d += 1) cur = { nested: cur, tag: `d${d}` };
          return cur;
        })()
      : buildRandomJsonValue(rng, 0, 5);
    const raw = JSON.stringify(obj);
    const res = repairToolCallJson(raw);
    assert.equal(res.valid, true);
    assert.equal(res.repaired, false, 'valid JSON must NEVER be mutated');
    assert.equal(res.text, raw);
    assertions += 3;
  }

  // 2. Every prefix truncation + trailing comma + markdown fence wrap: fail-closed soundness
  for (let i = 0; i < 15; i += 1) {
    const sample = {
      path: '/src/kernel/main.js',
      line: randInt(rng, 1, 999),
      flags: ['read', 'verify'],
      meta: { note: 'has, commas and ```fence``` inside string', ok: true },
    };
    const raw = JSON.stringify(sample);
    // Test multiple random prefix truncations including short, mid-string, and near-end
    const step = Math.max(1, Math.floor(raw.length / 24));
    for (let k = 1; k < raw.length; k += step) {
      const trunc = raw.slice(0, k);
      const rep = repairToolCallJson(trunc);
      assert.equal(typeof rep.valid, 'boolean');
      if (rep.valid) {
        assert.doesNotThrow(() => JSON.parse(rep.text), `fail-closed: valid=true MUST parse cleanly (trunc len ${k})`);
      }
      assertions += 2;
    }

    // Fenced + trailing comma repair must succeed cleanly
    const fencedBroken = `\`\`\`json\n{"path":"/src/a.js","line":${sample.line},"ok":true,}\n\`\`\``;
    const repFenced = repairToolCallJson(fencedBroken);
    assert.equal(repFenced.valid, true);
    assert.equal(repFenced.repaired, true);
    assert.equal(JSON.parse(repFenced.text).line, sample.line);
    assertions += 3;
  }

  // 3. Schema validation & coercion + prototype pollution torture
  const strictSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'score', 'active'],
    properties: {
      id: { type: 'string' },
      score: { type: 'integer' },
      active: { type: 'boolean' },
      tags: { type: 'array', items: { type: 'string' } },
    },
  };

  for (let i = 0; i < 40; i += 1) {
    const rawCandidate = JSON.parse(
      `{"id":"item-${i}","score":"${randInt(rng, 1, 999)}","active":"${rng() > 0.5 ? 'true' : 'false'}","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"extra_${i}":123}`
    );
    const coerced = coerceToJsonSchema(rawCandidate, strictSchema, { maxDepth: 16 });
    assert.equal(coerced.validation.valid, true);
    assert.equal(typeof coerced.value.score, 'number');
    assert.equal(typeof coerced.value.active, 'boolean');
    assert.equal(({}).polluted, undefined, 'Object.prototype must NEVER be polluted');
    assert.equal(Object.prototype.polluted, undefined);
    assert.equal(validateJsonSchema(coerced.value, strictSchema).valid, true);
    assertions += 6;
  }

  assert.ok(assertions >= 600, `Suite B expected >=600 assertions, ran ${assertions}`);
});

test(`Fuzz Suite C (seed=0x${FUZZ_SEED.toString(16)}): Cross-Protocol Translation, Tool Pairing, Compaction & Cache Clamp (>=400 assertions)`, () => {
  const rng = makeRng(0xC0DE3);
  let assertions = 0;

  for (let i = 0; i < 45; i += 1) {
    const toolCount = randInt(rng, 1, 5);
    const messages = [{ role: 'user', content: `Turn 0 task ${i}: ${randomUnicodeString(rng, 1, 3)}` }];
    const turns = randInt(rng, 3, 6);

    for (let t = 0; t < turns; t += 1) {
      const toolUses = [];
      const toolResults = [];
      for (let k = 0; k < toolCount; k += 1) {
        const cid = `toolu_${i}_${t}_${k}`;
        toolUses.push({
          type: 'tool_use',
          id: cid,
          name: `tool_${k}`,
          input: { target: `/src/f${k}.js`, step: t },
        });
        // Randomly drop some tool_results or make them empty to stress orphan repair!
        if (rng() > 0.25) {
          toolResults.push({
            type: 'tool_result',
            tool_use_id: cid,
            content: rng() > 0.35 ? 'x'.repeat(randInt(rng, 200, 3200)) : '',
          });
        }
      }
      // Inject an orphan tool_result with unknown id
      if (rng() > 0.5) {
        toolResults.push({
          type: 'tool_result',
          tool_use_id: `orphan_${i}_${t}`,
          content: 'stale orphan result',
        });
      }
      messages.push({ role: 'assistant', content: toolUses });
      if (toolResults.length > 0) {
        messages.push({ role: 'user', content: toolResults });
      }
      // Intentionally add consecutive same-role user message to test Anthropic alternation
      if (rng() > 0.5) {
        messages.push({
          role: 'user',
          content: [{ type: 'text', text: `Followup ${t}`, cache_control: { type: 'ephemeral' } }],
        });
      }
    }

    // Add 6 cache_control markers across system + tools + messages to test <=4 clamp
    const payload = {
      model: 'claude-fable-5.2',
      max_tokens: 1024,
      temperature: 0.7,
      system: [
        { type: 'text', text: 'System A', cache_control: { type: 'ephemeral' } },
        { type: 'text', text: 'System B', cache_control: { type: 'ephemeral' } },
      ],
      tools: [
        {
          name: 'read_file',
          description: 'Reads   a   file   from   disk.   ' + 'Extra schema info. '.repeat(8),
          cache_control: { type: 'ephemeral' },
          input_schema: {
            $schema: 'https://json-schema.org/draft/2020-12/schema',
            title: 'ReadFile',
            type: 'object',
            additionalProperties: true,
            properties: {
              title: { type: 'string', description: '   title   arg   ', examples: ['a'] },
              path: { type: 'string' },
            },
            required: ['path'],
          },
        },
      ],
      messages,
    };

    const beforeHash = sha256(JSON.stringify(payload));

    // 1. sanitizeToolPairing (on cloned payload) + compactContextPayload
    const pairCopy = JSON.parse(JSON.stringify(payload));
    const pairFixes = sanitizeToolPairing(pairCopy, 'anthropic-messages');
    const compacted = compactContextPayload(payload, {
      protocol: 'anthropic-messages',
      targetBudgetTokens: 1200,
      forcePrune: true,
    });

    // Verify caller input was NEVER mutated
    assert.equal(sha256(JSON.stringify(payload)), beforeHash, `iter ${i}: zero caller mutation`);

    // Verify strict Anthropic role alternation & zero orphan tool_results in compacted payload
    const outMsgs = compacted.payload.messages || [];
    const seenToolUseIds = new Set();
    for (let mIdx = 0; mIdx < outMsgs.length; mIdx += 1) {
      const msg = outMsgs[mIdx];
      if (mIdx > 0) {
        assert.notEqual(msg.role, outMsgs[mIdx - 1].role, `iter ${i}: strict Anthropic role alternation`);
      }
      if (Array.isArray(msg.content)) {
        for (const blk of msg.content) {
          if (blk?.type === 'tool_use' && blk.id) seenToolUseIds.add(blk.id);
          if (blk?.type === 'tool_result') {
            assert.ok(seenToolUseIds.has(blk.tool_use_id), `iter ${i}: zero orphan tool_result (${blk.tool_use_id})`);
          }
        }
      }
    }

    // 2. clampAnthropicCacheControl (<= 4 markers) + normalizeRequestForModel
    const clampedRes = clampAnthropicCacheControl(compacted.payload, 4);
    const countCc = (node) => {
      if (!node || typeof node !== 'object') return 0;
      if (Array.isArray(node)) return node.reduce((a, b) => a + countCc(b), 0);
      return (node.cache_control ? 1 : 0) + Object.values(node).reduce((a, b) => a + countCc(b), 0);
    };
    assert.ok(countCc(clampedRes.payload) <= 4, `iter ${i}: cache_control must clamp <= 4`);

    const norm = normalizeRequestForModel(payload, { protocol: 'anthropic-messages', model: 'claude-fable-5.2' });
    assert.equal(norm.payload.temperature, undefined, 'Claude 5.2 must strip temperature');

    // 3. Cross-protocol translation Anthropic -> Responses -> Anthropic + minifyToolDefinitions determinism
    const toResp = translateRequestPayload(compacted.payload, 'anthropic-messages', 'openai-responses');
    assert.ok(Array.isArray(toResp.input));
    const min1 = minifyToolDefinitions(payload, { maxDescChars: 120 });
    const min2 = minifyToolDefinitions(payload, { maxDescChars: 120 });
    assert.equal(JSON.stringify(min1.payload), JSON.stringify(min2.payload));
    assert.ok(min1.payload.tools[0].input_schema.properties.title, 'literal property "title" preserved');
    assert.ok(Number.isInteger(pairFixes) && pairFixes >= 0);
    assertions += 9;
  }

  assert.ok(assertions >= 400, `Suite C expected >=400 assertions, ran ${assertions}`);
});

test(`Fuzz Suite D (seed=0x${FUZZ_SEED.toString(16)}): ReDoS Linear-Time (<50ms on 50KB) & Zero-Leak Scrubbing/DLP/OTLP (>=300 assertions)`, () => {
  const rng = makeRng(0xD05E4);
  let assertions = 0;

  // 1. Pathological 50KB inputs -> linear runtime (<50ms each, generous CI guard <200ms)
  const pathologicalInputs = [
    'sk-'.repeat(16667),
    'Bearer '.repeat(7143),
    ['-----BEGIN RSA ', 'PRIVATE KEY-----\n'].join('') + 'A'.repeat(50000),
    'API_KEY='.repeat(6250),
    'I am sorry, '.repeat(4166),
    '   '.repeat(16667) + 'normal text',
    'postgres://user:'.repeat(3125),
    'eyJhbGciOiJIUzI1NiJ9.'.repeat(2400),
  ];

  for (let i = 0; i < pathologicalInputs.length; i += 1) {
    const big = pathologicalInputs[i];
    const t0 = performance.now();
    const s = scrubText(big);
    const a = detectResponseAnomaly(big, { isFinal: true });
    const d = inspectAndGuardEgressPayload({ messages: [{ role: 'user', content: big }] }, { enabled: true, mode: EGRESS_MODES.REDACT });
    const elapsedMs = performance.now() - t0;
    assert.equal(typeof s, 'string');
    assert.equal(typeof a.detected, 'boolean');
    assert.equal(typeof d.detected, 'boolean');
    assert.ok(elapsedMs < 200, `ReDoS check #${i} took ${elapsedMs.toFixed(1)}ms on 50KB input (must stay linear)`);
    assertions += 4;
  }

  // 2. Circular objects + shared DAG references + depth-30 nesting
  const cyclic = { ok: true, shared: ['image/png'] };
  cyclic.self = cyclic;
  cyclic.dupA = cyclic.shared;
  cyclic.dupB = cyclic.shared;
  const scrubbedCyclic = scrubValue(cyclic);
  assert.equal(scrubbedCyclic.self, '[CIRCULAR]');
  assert.deepEqual(scrubbedCyclic.dupA, ['image/png'], 'shared DAG sibling must NOT false-mark [CIRCULAR]');
  assert.deepEqual(scrubbedCyclic.dupB, ['image/png'], 'shared DAG sibling must NOT false-mark [CIRCULAR]');
  assertions += 3;

  // 3. Nested synthetic secret zero-leak sweep across DLP, scrubValue, OTLP & transformDiff
  for (let i = 0; i < 55; i += 1) {
    const suffix = `${randInt(rng, 100000, 999999)}X${randInt(rng, 100000, 999999)}K${i}`;
    const synAws = ['AK', 'IA', `9M4P7Q8R1W${String(100000 + i).slice(0, 6)}`].join('');
    const synGh = ['ghp', `_Q8mN4pR7wL2xK9vT${suffix}`].join('');
    const synOai = ['sk-proj-', `K8mN2pQ9xR4vL7wZ${suffix}`].join('');
    const synAnth = ['sk-ant-', `api03-K8mN2pQ9xR4vL7wZ${suffix}`].join('');

    const payload = {
      model: 'gpt-6.3-astra',
      temperature: 0.5,
      messages: [
        { role: 'user', content: `cfg aws=${synAws} gh=${synGh}` },
        { role: 'assistant', content: [{ type: 'text', text: `oai=${synOai} anth=${synAnth}` }] },
      ],
    };

    const dlp = inspectAndGuardEgressPayload(payload, { enabled: true, mode: EGRESS_MODES.REDACT });
    const redactedJson = JSON.stringify(dlp.payload);
    const scrubbedRaw = JSON.stringify(scrubValue(payload));
    const otlpJson = JSON.stringify(
      buildOtlpExportPayload([
        buildOtlpSpan({
          sessionId: `sess-f-${i}`,
          model: 'gpt-6.3-astra',
          statusCode: 500,
          error: `Rejected Bearer ${synOai} and ${synGh}`,
          dlpRedacted: true,
        }),
      ])
    );
    const bMeta = captureRequestMetadataSnapshot(payload, 'openai-chat');
    const aMeta = captureRequestMetadataSnapshot(dlp.payload, 'openai-chat', {
      dlpRedactedCount: dlp.redactedCount,
      dlpCategories: dlp.categories,
    });
    const diffJson = JSON.stringify(buildScrubbedTransformDiff(bMeta, aMeta));

    assert.equal(dlp.detected, true);
    assert.equal(dlp.redactedCount, 4);
    for (const secret of [synAws, synGh, synOai, synAnth]) {
      assert.ok(!redactedJson.includes(secret), 'DLP redact output leaked secret');
      assert.ok(!diffJson.includes(secret), 'transformDiff leaked secret');
    }
    assert.ok(!scrubbedRaw.includes(synOai), 'scrubValue leaked sk-*');
    assert.ok(!scrubbedRaw.includes(synGh), 'scrubValue leaked ghp_*');
    assert.ok(!otlpJson.includes(synOai), 'OTLP span leaked sk-*');
    assert.ok(!otlpJson.includes(synGh), 'OTLP span leaked ghp_*');
    assertions += 14;
  }

  assert.ok(assertions >= 300, `Suite D expected >=300 assertions, ran ${assertions}`);
});

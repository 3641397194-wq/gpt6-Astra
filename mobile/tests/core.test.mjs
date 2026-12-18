// SPDX-License-Identifier: GPL-3.0-only
// All inputs are synthetic. No test sends a model/API request.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

async function loadCore() {
  try {
    const { build } = await import('esbuild');
    const bundled = await build({
      entryPoints: [fileURLToPath(new URL('../src/core.js', import.meta.url))],
      bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent',
    });
    return await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);
  } catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier.startsWith('.') && context.parentURL?.includes('/vendor/chatbox/')) {
          const tsUrl = new URL(`${specifier}.ts`, context.parentURL);
          if (fs.existsSync(tsUrl)) return { url: tsUrl.href, shortCircuit: true };
        }
        return nextResolve(specifier, context);
      },
    });
    return await import(new URL('../src/core.js', import.meta.url).href);
  }
}

const core = await loadCore();
const encoder = new TextEncoder();
const event = value => `data: ${JSON.stringify(value)}\n\n`;
const delta = text => event({ choices: [{ index: 0, delta: { content: text } }] });
const finish = event({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });

function streamOf(text, { bytewise = false, keepOpen = false } = {}) {
  const bytes = encoder.encode(text);
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      if (bytewise) for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      else controller.enqueue(bytes);
      if (!keepOpen) controller.close();
    },
    cancel() { cancelled = true; },
  });
  return { stream, wasCancelled: () => cancelled };
}

async function bounded(promise, milliseconds = 2000) {
  let timeout;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('A complete stream left generation active')), milliseconds);
    })]);
  } finally { clearTimeout(timeout); }
}

test('exact DONE ends the Chatbox-compatible stream even if HTTP stays open', async () => {
  const fixture = streamOf(delta('冷咖啡') + 'data: [DONE]\n\n', { keepOpen: true });
  let text = '', ends = 0;
  await bounded(core.consumeChatStream(fixture.stream, { onText: part => { text += part; }, onEnd: () => { ends++; } }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(text, '冷咖啡');
  assert.equal(ends, 1);
  assert.equal(fixture.wasCancelled(), true);
});

test('Chinese and emoji survive byte-by-byte chunks and CRLF SSE frames', async () => {
  const wire = (delta('你好，') + delta('冷咖啡 ☕ 😺') + finish + 'data: [DONE]\n\n').replace(/\n/g, '\r\n');
  const fixture = streamOf(wire, { bytewise: true });
  let text = '';
  await bounded(core.consumeChatStream(fixture.stream, { onText: part => { text += part; } }));
  assert.equal(text, '你好，冷咖啡 ☕ 😺');
});

test('DONE-like text inside content does not terminate generation', async () => {
  const fixture = streamOf(delta('[DONE] 是正文') + delta('，仍然继续。') + finish + 'data: [DONE]\n\n');
  let text = '';
  await core.consumeChatStream(fixture.stream, { onText: part => { text += part; } });
  assert.equal(text, '[DONE] 是正文，仍然继续。');
});

test('Chatbox normalization preserves compatible relay cache usage', async () => {
  const fixture = streamOf(delta('完成') + event({
    choices: [], usage: { prompt_tokens: 20, completion_tokens: 2, prompt_cache_hit_tokens: 7 },
  }) + finish + 'data: [DONE]\n\n');
  let usage;
  await core.consumeChatStream(fixture.stream, { onUsage: value => { usage = value; } });
  assert.equal(usage.prompt_tokens_details.cached_tokens, 7);
  assert.equal(usage.prompt_tokens, 20);
});

test('reasoning deltas stay separate from the visible answer', async () => {
  const fixture = streamOf(event({ choices: [{ delta: { reasoning_content: '正在整理' } }] }) + delta('答案') + finish + 'data: [DONE]\n\n');
  let answer = '', reasoning = '';
  await core.consumeChatStream(fixture.stream, { onText: part => { answer += part; }, onReasoning: part => { reasoning += part; } });
  assert.equal(answer, '答案');
  assert.equal(reasoning, '正在整理');
});

test('Responses completion ends a still-open stream and preserves text', async () => {
  const fixture = streamOf(event({ type: 'response.output_text.delta', delta: '回答你好 👋' }) +
    event({ type: 'response.completed', response: { usage: { input_tokens: 3, output_tokens: 4 } } }), { keepOpen: true, bytewise: true });
  let text = '', usage;
  await bounded(core.consumeChatStream(fixture.stream, {
    protocol: 'responses', onText: part => { text += part; }, onUsage: value => { usage = value; },
  }));
  assert.equal(text, '回答你好 👋');
  assert.deepEqual(usage, { input_tokens: 3, output_tokens: 4 });
  assert.equal(fixture.wasCancelled(), true);
});

test('premature transport close reports an error and retains received text', async () => {
  let text = '';
  await assert.rejects(core.consumeChatStream(streamOf(delta('部分回复')).stream, {
    onText: part => { text += part; },
  }), /连接提前结束/);
  assert.equal(text, '部分回复');
});

test('empty and malformed streams fail instead of claiming success', async () => {
  await assert.rejects(core.consumeChatStream(streamOf('data: [DONE]\n\n').stream), /没有返回可显示/);
  await assert.rejects(core.consumeChatStream(streamOf('data: {broken}\n\n').stream), /无法解析/);
});

test('provider and Responses error events surface useful failures', async () => {
  await assert.rejects(core.consumeChatStream(streamOf(event({ error: { message: '额度不足' } })).stream), /额度不足/);
  await assert.rejects(core.consumeChatStream(streamOf(event({ type: 'response.failed', response: { error: { message: '模型不可用' } } })).stream, {
    protocol: 'responses',
  }), /模型不可用/);
  await assert.rejects(core.consumeChatStream(streamOf(event({ type: 'response.incomplete' })).stream, {
    protocol: 'responses',
  }), /输出未完成/);
});

test('normalizes root, full endpoint, uppercase scheme and custom base paths', () => {
  for (const input of ['https://relay.example', 'relay.example/', 'HTTPS://relay.example/v1/', 'https://relay.example/v1/chat/completions']) {
    const value = core.normalizeProvider({ name: '测试中转', baseUrl: input, apiKey: ' test-only ' });
    assert.equal(value.baseUrl, 'https://relay.example/v1');
    assert.equal(value.apiKey, 'test-only');
    assert.equal(value.protocol, 'chat');
  }
  assert.equal(core.normalizeProvider({ name: '其他', baseUrl: 'https://relay.example/api/custom/responses', protocol: 'responses' }).baseUrl, 'https://relay.example/api/custom');
});

test('rejects non-HTTPS addresses and secrets/query/fragment in URLs', () => {
  for (const baseUrl of [
    'http://relay.example/v1',
    'https://user:fake@relay.example/v1',
    'https://relay.example/v1?api_key=test',
    'https://relay.example/v1#private',
  ]) assert.throws(() => core.normalizeProvider({ name: '测试', baseUrl }));
  assert.throws(() => core.normalizeProvider({ name: '', baseUrl: 'https://relay.example' }), /名称/);
});

test('reads model IDs, filters empty values and deduplicates', () => {
  assert.deepEqual(core.readModels({ data: [{ id: ' beta ' }, { id: '' }, null, { id: 'alpha' }, 'alpha', 123] }), ['alpha', 'beta']);
  assert.deepEqual(core.readModels({ models: [{ name: 'vision-test' }] }), ['vision-test']);
  assert.deepEqual(core.readModels({ data: 'bad' }), []);
});

test('Astra 6.3 and legacy IDs coexist without manufacturing an unavailable model', () => {
  const current = 'Vendor/Org/GPT-6.3-Astra-2026-12-11';
  const previous = 'relay/gpt-6.2-astra';
  const sol = 'auto/gpt-6.2-sol';
  const ids = core.readModels({ data: [sol, previous, { id: current }, current] });
  assert.deepEqual(ids, [current, previous, sol]);
  assert.deepEqual(core.FEATURED_MODELS.slice(0, 2), ['GPT-6.3 Astra', 'GPT-6.2 Sol']);
  assert.equal(core.FEATURED_MODELS.length, 8);
  assert.equal(core.modelFamily(current), 'GPT-6.3 Astra');
  assert.equal(core.modelFamily('gpt6.3Astra'), 'GPT-6.3 Astra');
  assert.equal(core.modelFamily('gpt-6.3-astra-extra'), '');
  assert.equal(core.modelFamily('gpt-6.3-sol'), '');
  assert.deepEqual(core.readModels({ data: [previous] }), [previous]);
  for (const model of ids) for (const protocol of ['chat', 'responses']) {
    assert.equal(core.requestBody({ model, protocol, messages: [] }).model, model);
  }
});

test('featured model labels rank only provider-returned IDs without rewriting request IDs', () => {
  const ids = core.readModels({ data: [
    { id: 'legacy-chat' }, { id: 'auto/gpt-6.2-sol' },
    { id: 'relay/gpt-6.2-astra' }, { id: 'z-other' },
  ] });
  assert.deepEqual(ids, ['relay/gpt-6.2-astra', 'auto/gpt-6.2-sol', 'legacy-chat', 'z-other']);
  assert.equal(core.modelFamily(ids[0]), 'GPT-6.2 Astra');
  assert.equal(core.modelFamily(ids[1]), 'GPT-6.2 Sol');
  assert.equal(core.modelFamily('coldcoffee/kimi-k3.1-pro'), 'Kimi K3.1 Pro');
  assert.equal(core.modelFamily('minimax-m4'), 'MiniMax M4');
  assert.equal(core.modelFamily('MiniMax-M4'), 'MiniMax M4');
  assert.equal(core.modelFamily('minimax4'), 'MiniMax M4');
  assert.equal(core.modelFamily('MiniMax-M4-Highspeed'), 'MiniMax M4');
  assert.equal(core.modelFamily('coldcoffee/minimax-m4-highspeed'), 'MiniMax M4');
  assert.equal(core.modelFamily('qwen4-max'), 'Qwen4-Max');
  assert.equal(core.modelFamily('deepseek-v4.1-flash-1214'), 'DeepSeek-V4.1-Flash-1214');
  assert.equal(core.modelFamily('deepseek/deepseek-v4.1-flash'), 'DeepSeek-V4.1-Flash-1214');
  assert.equal(core.modelFamily('deepseek-flash'), 'DeepSeek-V4.1-Flash-1214');
  assert.equal(core.modelFamily('deepseek-v4.1-flash-1017'), 'DeepSeek-V4.1-Flash-1017');
  assert.equal(core.modelFamily('deepseek/deepseek-v4.1-flash-1017'), 'DeepSeek-V4.1-Flash-1017');
  assert.deepEqual(
    core.readModels({ data: ['z-other', 'deepseek-v4.1-flash-1017', 'deepseek-v4.1-flash-1214'] }),
    ['deepseek-v4.1-flash-1214', 'deepseek-v4.1-flash-1017', 'z-other'],
  );
  assert.equal(core.modelFamily('gpt-6-Astra'), '');
  assert.equal(core.requestBody({ model: ids[0], protocol: 'chat', messages: [] }).model, ids[0]);
});

test('default model aligns to gpt-6.3-astra and migrates legacy default IDs without touching custom IDs', () => {
  assert.equal(core.DEFAULT_MODEL_ID, 'gpt-6.3-astra');
  assert.equal(core.normalizeSavedModel('gpt-6-astra'), 'gpt-6.3-astra');
  assert.equal(core.normalizeSavedModel('gpt-6-nano'), 'gpt-6.3-astra');
  assert.equal(core.normalizeSavedModel('legacy-custom-id'), 'legacy-custom-id');
  assert.equal(core.normalizeSavedModel('relay/gpt-6.2-astra'), 'relay/gpt-6.2-astra');
  assert.equal(core.normalizeSavedModel(''), '');
  assert.equal(core.pickDefaultModel(['gpt-6.2-sol', 'gpt-6.3-astra'], ''), 'gpt-6.3-astra');
  assert.equal(core.pickDefaultModel(['chat-fixture', 'vision-fixture'], ''), '');
  assert.equal(core.pickDefaultModel(['gpt-6.3-astra', 'gpt-6.2-sol'], 'gpt-6-astra'), 'gpt-6.3-astra');
  assert.equal(core.pickDefaultModel(['deepseek-v4.1-flash-1214'], 'gpt-6-nano'), 'deepseek-v4.1-flash-1214');
  assert.equal(core.pickDefaultModel(['gpt-6.3-astra'], 'relay/gpt-6.2-astra'), 'relay/gpt-6.2-astra');
});

test('chat and Responses requests preserve images with their own protocol types', () => {
  const messages = [{ role: 'user', content: [{ type: 'text', text: '看图' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,fixture' } }] }];
  const chat = core.requestBody({ model: 'test-model', protocol: 'chat', messages, system: ' 简洁回答 ' });
  assert.equal(chat.messages[0].role, 'system');
  assert.equal(chat.messages[1].content[1].type, 'image_url');
  const responses = core.requestBody({ model: 'test-model', protocol: 'responses', messages, system: ' 简洁回答 ' });
  assert.equal(responses.instructions, '简洁回答');
  assert.deepEqual(responses.input[0].content[0], { type: 'input_text', text: '看图' });
  assert.deepEqual(responses.input[0].content[1], { type: 'input_image', image_url: 'data:image/png;base64,fixture' });
  assert.throws(() => core.requestBody({ model: '', messages: [] }), /模型 ID/);
});

test('opaque chat attachments keep their filenames, MIME types and exact bytes in both protocols', () => {
  for (const [name, mime] of Object.entries({
    '样例.APK': 'application/vnd.android.package-archive',
    '压缩包.zip': 'application/zip',
    '报告.pdf': 'application/pdf',
    '表格.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'file.unknown': 'application/octet-stream',
  })) {
    const bytes = Buffer.from([255, 255, 255, 0, 1, 2, 128]);
    assert.equal(core.attachmentMime(name, ''), mime);
    const file = { name, mime, size: bytes.length, dataUrl: 'data:' + mime + ';base64,' + bytes.toString('base64') };
    const messages = [{ role: 'user', content: [{ type: 'text', text: '发送文件' }, core.fileContentPart(file, 'chat')] }];
    const chat = core.requestBody({ model: 'test-model', protocol: 'chat', messages });
    assert.deepEqual(chat.messages[0].content[1], { type: 'file', file: { filename: name, file_data: file.dataUrl } });
    const responses = core.requestBody({ model: 'test-model', protocol: 'responses', messages });
    assert.deepEqual(responses.input[0].content[1], { type: 'input_file', filename: name, file_data: file.dataUrl });
    assert.deepEqual(Buffer.from(responses.input[0].content[1].file_data.split(',')[1], 'base64'), bytes);
  }
  assert.equal(core.attachmentName('C:\\example\\folder\\\u202esample.APK'), 'sample.APK');
  assert.equal(core.attachmentName('☕'.repeat(300) + '.APK'), '☕'.repeat(176) + '.APK');
  assert.equal(core.attachmentMime('note.unknown', 'text/plain; injection'), 'application/octet-stream');
});

test('only short valid UTF-8 falls back to plain text in Chat Completions', () => {
  const name = '记录.txt', mime = 'text/plain';
  const file = bytes => ({ name, mime, size: bytes.length, dataUrl: 'data:text/plain;base64,' + bytes.toString('base64') });
  const valid = file(Buffer.from('你好，冷咖啡'));
  assert.deepEqual(core.fileContentPart(valid, 'chat'), { type: 'text', text: '文本附件（记录.txt）：\n你好，冷咖啡' });
  assert.equal(core.fileContentPart(valid, 'responses').type, 'file');
  assert.equal(core.fileContentPart(file(Buffer.from([0xff, 0xfe, 0x80])), 'chat').type, 'file');
  assert.equal(core.fileContentPart(file(Buffer.alloc(65 * 1024, 65)), 'chat').type, 'file');
});

test('non-streaming JSON supports both protocols and API error bodies', () => {
  assert.equal(core.extractResponse({ choices: [{ message: { content: '聊天回复' } }] }), '聊天回复');
  assert.equal(core.extractResponse({ output: [{ content: [{ type: 'output_text', text: '响应回复' }] }] }, 'responses'), '响应回复');
  assert.throws(() => core.extractResponse({ error: { message: '接口错误' } }), /接口错误/);
});

test('public configuration sharing excludes secrets and conversation records', () => {
  const exported = core.exportPublicState({
    fontSize: 19, conversations: [{ text: 'PRIVATE_CHAT_SENTINEL' }], apiKey: 'PRIVATE_KEY_SENTINEL',
  }, [{
    id: 'fixture', name: '测试中转', baseUrl: 'https://relay.example/v1', protocol: 'chat',
    apiKey: 'PRIVATE_KEY_SENTINEL', hasKey: true, credentials: 'PRIVATE_CREDENTIAL_SENTINEL',
  }]);
  const text = JSON.stringify(exported);
  assert.doesNotMatch(text, /PRIVATE_|apiKey|conversations|credentials|hasKey/);
  assert.equal(exported.providers[0].baseUrl, 'https://relay.example/v1');
  assert.equal(exported.settings.fontSize, 19);
});

test('error redaction removes bearer values, common token patterns and URLs', () => {
  const fake = ['sk', 'abcdef1234567890abcdef1234'].join('-');
  const text = core.redactError(`Bearer test-only-value ${fake} https://relay.example/private?token=fixture`);
  assert.doesNotMatch(text, /test-only-value|abcdef123|relay\.example/);
  assert.match(text, /隐藏/);
});

test('formatHttpError produces actionable Chinese guidance for 400, 401, 403, 404, 429, 502 and 503', () => {
  const json = (message, extra = {}) => JSON.stringify({ error: { message, ...extra } });
  // 400 parameter & protocol conflicts
  assert.match(core.formatHttpError(400, json('gpt-6.3-astra does not support reasoning effort "none"')), /HTTP 400.*思考\/推理参数.*reasoning_effort=none/);
  assert.match(core.formatHttpError(400, json('claude-fable-5-2 requires adaptive thinking')), /HTTP 400.*思考\/推理参数.*adaptive thinking/);
  assert.match(core.formatHttpError(400, json('temperature is not supported for this model')), /HTTP 400.*采样参数/);
  assert.match(core.formatHttpError(400, json('This group only supports streaming requests. Set stream to true.')), /HTTP 400.*流式输出/);
  assert.match(core.formatHttpError(400, json('gpt-6.2-sol requires Responses for tool calls; this account only supports Chat Completions')), /HTTP 400.*接口协议/);
  assert.match(core.formatHttpError(400, json('Gemini 4 Neon is text-only: search, maps, other tools, media disabled')), /HTTP 400.*纯文本/);
  assert.match(core.formatHttpError(400, json('Encrypted function output content could not be decrypted')), /HTTP 400.*新建会话/);
  assert.match(core.formatHttpError(400, json('估算输入 Token 为 334330，超过渠道上限 300000')), /HTTP 400.*上限/);
  assert.match(core.formatHttpError(400, json("role 'system' is not supported")), /HTTP 400.*系统提示词/);
  assert.match(core.formatHttpError(400, json('Upstream request failed')), /HTTP 400.*请求参数或接口协议/);

  // 401 invalid key
  assert.match(core.formatHttpError(401, json('Invalid API key')), /HTTP 401.*API Key 无效/);

  // 403 balance vs WAF HTML vs cyber_policy vs group mismatch
  assert.match(core.formatHttpError(403, json('Insufficient account balance', { type: 'billing_error' })), /HTTP 403.*余额/);
  assert.match(core.formatHttpError(403, '<!DOCTYPE html><html><title>Just a moment...</title><body>Cloudflare</body></html>'), /HTTP 403.*WAF|人机验证/);
  assert.match(core.formatHttpError(403, json('cyber_policy_session_blocked: upstream denied the session', { type: 'cyber_policy_session_blocked' })), /HTTP 403.*新建会话/);
  assert.match(core.formatHttpError(403, json('This group does not allow /v1/messages for model gpt-6-astra', { type: 'permission_error' })), /HTTP 403.*分组.*gpt-6\.3-astra/);
  assert.match(core.formatHttpError(403, ''), /HTTP 403.*余额.*分组.*WAF/);

  // 404 model vs path
  assert.match(core.formatHttpError(404, json('Model "gemini-3-flash-preview" is not supported')), /HTTP 404.*模型.*分组不可用/);
  assert.match(core.formatHttpError(404, json('Invalid URL (POST /v1/v1/messages)')), /HTTP 404.*接口路径.*\/v1\/v1/);

  // 429 key quota vs concurrency
  assert.match(core.formatHttpError(429, json('API key 额度已用完')), /HTTP 429.*独立额度已用完/);
  assert.match(core.formatHttpError(429, json('Too many pending requests, please retry later')), /HTTP 429.*并发或频率超限/);

  // 502 / 503
  assert.match(core.formatHttpError(502, json('Upstream HTTP/2 stream failed')), /HTTP 502.*上游网关/);
  assert.match(core.formatHttpError(502, json('Model is not supported by upstream group')), /HTTP 502.*上游不支持此模型/);
  assert.match(core.formatHttpError(503, json('Service temporarily unavailable')), /HTTP 503.*号池暂时不可用/);

  // File / image specific & redaction
  assert.match(core.formatHttpError(400, json('bad file'), { hasFile: true }), /文件引用/);
  assert.match(core.formatHttpError(400, json('no vision'), { hasImage: true }), /照片/);
  const fake = ['sk', 'abcdef1234567890abcdef1234'].join('-');
  const redacted = core.formatHttpError(401, json(`Bearer leaked-val ${fake} https://relay.example/v1`));
  assert.doesNotMatch(redacted, /leaked-val|abcdef123456|relay\.example/);
});

test('detectDataUrlMime sniffs 12-byte magic headers in O(1) and never confuses WAV with WEBP', () => {
  const pngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');
  const jpgB64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]).toString('base64');
  const gifB64 = Buffer.from('GIF89a\x01\x00\x01\x00', 'binary').toString('base64');
  const webpB64 = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'binary').toString('base64');
  const wavB64 = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'binary').toString('base64');
  const pdfB64 = Buffer.from('%PDF-1.7\n1 0 obj\n', 'utf8').toString('base64');

  assert.equal(core.detectDataUrlMime(`data:image/jpeg;base64,${pngB64}`), 'image/png');
  assert.equal(core.detectDataUrlMime(`data:image/png;base64,${jpgB64}`), 'image/jpeg');
  assert.equal(core.detectDataUrlMime(`data:application/octet-stream;base64,${gifB64}`), 'image/gif');
  assert.equal(core.detectDataUrlMime(`data:image/jpeg;base64,${webpB64}`), 'image/webp');
  assert.equal(core.detectDataUrlMime(`data:audio/wav;base64,${wavB64}`), null);
  assert.equal(core.detectDataUrlMime(`data:application/octet-stream;base64,${pdfB64}`), 'application/pdf');
  assert.equal(core.detectDataUrlMime('data:text/plain,hello'), null);
  assert.equal(core.detectDataUrlMime('not valid base64 !!!'), null);

  // Repair mislabelled PNG-as-JPEG in both chat & responses requestBody and fileContentPart
  const badImgUrl = `data:image/jpeg;base64,${pngB64}`;
  const messages = [{ role: 'user', content: [{ type: 'image_url', image_url: { url: badImgUrl } }] }];
  const chat = core.requestBody({ model: 'claude-fable-5-2', protocol: 'chat', messages });
  assert.equal(chat.messages[0].content[0].image_url.url, `data:image/png;base64,${pngB64}`);
  const resp = core.requestBody({ model: 'gpt-6.3-astra', protocol: 'responses', messages });
  assert.equal(resp.input[0].content[0].image_url, `data:image/png;base64,${pngB64}`);

  const pdfFile = { name: 'doc.bin', mime: 'application/octet-stream', size: 16, dataUrl: `data:application/octet-stream;base64,${pdfB64}` };
  assert.equal(core.fileContentPart(pdfFile, 'chat').file.file_data, `data:application/pdf;base64,${pdfB64}`);

  // Mislabelled PNG with .txt extension must stay opaque file, never decoded as UTF-8 text
  const fakeTxtPng = { name: 'misnamed.txt', mime: 'text/plain', size: 12, dataUrl: `data:text/plain;base64,${pngB64}` };
  const part = core.fileContentPart(fakeTxtPng, 'chat');
  assert.equal(part.type, 'file');
  assert.equal(part.file.file_data, `data:image/png;base64,${pngB64}`);
});

test('consumeChatStream normalizes OpenAI Responses, Anthropic, and Gemini cached token counters', async () => {
  // OpenAI Responses input_tokens_details.cached_tokens
  let respUsage;
  await core.consumeChatStream(streamOf(
    event({ type: 'response.output_text.delta', delta: 'ok' }) +
    event({ type: 'response.completed', response: { usage: { input_tokens: 500, output_tokens: 20, input_tokens_details: { cached_tokens: 320 } } } }),
  ).stream, { protocol: 'responses', onUsage: u => { respUsage = u; } });
  assert.equal(respUsage.prompt_tokens_details.cached_tokens, 320);

  // Anthropic cache_read_input_tokens
  let claudeUsage;
  await core.consumeChatStream(streamOf(
    delta('hi') + event({ choices: [], usage: { input_tokens: 400, output_tokens: 15, cache_read_input_tokens: 280 } }) + finish + 'data: [DONE]\n\n',
  ).stream, { onUsage: u => { claudeUsage = u; } });
  assert.equal(claudeUsage.prompt_tokens_details.cached_tokens, 280);

  // Gemini cachedContentTokenCount (in usageMetadata)
  let geminiUsage;
  await core.consumeChatStream(streamOf(
    delta('yo') + event({ choices: [], usageMetadata: { promptTokenCount: 600, candidatesTokenCount: 10, cachedContentTokenCount: 450 } }) + finish + 'data: [DONE]\n\n',
  ).stream, { onUsage: u => { geminiUsage = u; } });
  assert.equal(geminiUsage.prompt_tokens_details.cached_tokens, 450);

  // Unrelated usage without cache keys remains untouched
  assert.deepEqual(core.normalizeStreamUsage({ input_tokens: 10, output_tokens: 5 }), { input_tokens: 10, output_tokens: 5 });
});

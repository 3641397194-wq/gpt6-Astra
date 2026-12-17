'use strict';

const { estimateTokens, scrubText } = require('./wire-inspector');

const MODEL_FAMILIES = Object.freeze({
  CLAUDE_5_ADAPTIVE: 'claude-5-adaptive',
  CLAUDE_4_LEGACY: 'claude-4-legacy',
  OPENAI_REASONING: 'openai-reasoning',
  GEMINI_4: 'gemini-4',
  GEMINI_3: 'gemini-3',
  DEEPSEEK_REASONER: 'deepseek-reasoner',
  GENERIC: 'generic',
});

const CLAUDE_5_ADAPTIVE_RE = /claude-(?:opus-4-[789]|opus-5|sonnet-5|fable-5|mythos-5|haiku-5)/i;
const CLAUDE_LEGACY_RE = /claude-(?:opus-4-[56]|sonnet-4-[56]|haiku-4-[56]|3[-.])/i;
const OPENAI_REASONING_RE = /(?:^|\/)(?:gpt-[56]|o[134](?:[-_]|$)|codex-mini)/i;
const GEMINI_4_RE = /(?:^|\/)gemini-4/i;
const GEMINI_3_RE = /(?:^|\/)gemini-3/i;
const DEEPSEEK_REASONER_RE = /(?:^|\/)deepseek-(?:v4|r1|reasoner)/i;

const ENCRYPTED_REASONING_FIELD_RE =
  /(?:encrypted[_\s-]*content|redacted[_\s-]*thinking|thought[_\s-]*signature|reasoningcontent|thinking\.signature)/i;
const ENCRYPTED_REASONING_ERR_RE =
  /(?:invalid|could\s+not\s+be\s+verified|could\s+not\s+be\s+decrypted|failed\s+to\s+verify|missing\s+recognized\s+prefix|does\s+not\s+support|doesn't\s+support|unrecognized|malformed|signature)/i;

function resolveModelCapabilities(modelId = '', protocol = 'openai-chat') {
  const raw = String(modelId || '').trim();
  const lower = raw.toLowerCase();

  if (CLAUDE_5_ADAPTIVE_RE.test(lower)) {
    return {
      model: raw,
      family: MODEL_FAMILIES.CLAUDE_5_ADAPTIVE,
      provider: 'anthropic',
      protocol,
      adaptiveThinkingOnly: true,
      supportsNonDefaultTemperature: false,
      maxCacheControlBreakpoints: 4,
      maxToolNameLength: 128,
      minThinkingMaxTokens: 1024,
      supportsReasoningBudget: false,
    };
  }

  if (CLAUDE_LEGACY_RE.test(lower) || lower.includes('claude')) {
    return {
      model: raw,
      family: MODEL_FAMILIES.CLAUDE_4_LEGACY,
      provider: 'anthropic',
      protocol,
      adaptiveThinkingOnly: false,
      supportsNonDefaultTemperature: true,
      maxCacheControlBreakpoints: 4,
      maxToolNameLength: 128,
      minThinkingMaxTokens: 1024,
      supportsReasoningBudget: true,
    };
  }

  if (OPENAI_REASONING_RE.test(lower)) {
    return {
      model: raw,
      family: MODEL_FAMILIES.OPENAI_REASONING,
      provider: 'openai',
      protocol,
      adaptiveThinkingOnly: false,
      supportsNonDefaultTemperature: true,
      stripSamplingWhenReasoningActive: true,
      useMaxCompletionTokensInChat: true,
      maxCacheControlBreakpoints: 0,
      maxToolNameLength: 64,
      supportsReasoningBudget: false,
    };
  }

  if (GEMINI_4_RE.test(lower)) {
    return {
      model: raw,
      family: MODEL_FAMILIES.GEMINI_4,
      provider: 'google',
      protocol,
      adaptiveThinkingOnly: false,
      supportsNonDefaultTemperature: true,
      supportsReasoningBudget: false,
      preservesThoughtSignatureSameProvider: true,
      maxCacheControlBreakpoints: 0,
      maxToolNameLength: 64,
    };
  }

  if (GEMINI_3_RE.test(lower) || lower.includes('gemini')) {
    return {
      model: raw,
      family: MODEL_FAMILIES.GEMINI_3,
      provider: 'google',
      protocol,
      adaptiveThinkingOnly: false,
      supportsNonDefaultTemperature: true,
      supportsReasoningBudget: true,
      preservesThoughtSignatureSameProvider: true,
      maxCacheControlBreakpoints: 0,
      maxToolNameLength: 64,
    };
  }

  if (DEEPSEEK_REASONER_RE.test(lower)) {
    return {
      model: raw,
      family: MODEL_FAMILIES.DEEPSEEK_REASONER,
      provider: 'deepseek',
      protocol,
      adaptiveThinkingOnly: false,
      supportsNonDefaultTemperature: true,
      stripLogprobsAndPenalties: true,
      pruneHistoricalReasoningContent: true,
      maxCacheControlBreakpoints: 0,
      maxToolNameLength: 64,
    };
  }

  return {
    model: raw,
    family: MODEL_FAMILIES.GENERIC,
    provider: 'generic',
    protocol,
    adaptiveThinkingOnly: false,
    supportsNonDefaultTemperature: true,
    maxCacheControlBreakpoints: 0,
    maxToolNameLength: 128,
  };
}

function deepClone(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  return JSON.parse(JSON.stringify(obj));
}

function stripCacheControlRecursive(node) {
  let stripped = 0;
  if (!node || typeof node !== 'object') return stripped;
  if (Array.isArray(node)) {
    for (const item of node) stripped += stripCacheControlRecursive(item);
    return stripped;
  }
  if (Object.prototype.hasOwnProperty.call(node, 'cache_control')) {
    delete node.cache_control;
    stripped += 1;
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      stripped += stripCacheControlRecursive(val);
    }
  }
  return stripped;
}

/**
 * Anthropic / Bedrock / Vertex enforce <=4 cache_control blocks.
 * Render prefix order is strictly: tools[] -> system[] -> messages[].content[].
 * Because caching is cumulative up to each breakpoint, ALWAYS drop EARLIEST markers
 * and KEEP the LATEST 4 breakpoints in render order.
 */
function clampAnthropicCacheControl(payload, maxBreakpoints = 4) {
  if (!payload || typeof payload !== 'object') return { clamped: 0, kept: 0 };
  const limit = Math.max(1, Number(maxBreakpoints) || 4);
  const refs = [];

  if (Array.isArray(payload.tools)) {
    for (const tool of payload.tools) {
      if (tool && typeof tool === 'object' && tool.cache_control) {
        refs.push(tool);
      }
    }
  }
  if (Array.isArray(payload.system)) {
    for (const block of payload.system) {
      if (block && typeof block === 'object' && block.cache_control) {
        refs.push(block);
      }
    }
  }
  if (Array.isArray(payload.messages)) {
    for (const msg of payload.messages) {
      if (!msg || typeof msg !== 'object') continue;
      if (msg.cache_control) refs.push(msg);
      if (Array.isArray(msg.content)) {
        for (const block of msg.content) {
          if (block && typeof block === 'object' && block.cache_control) {
            refs.push(block);
          }
        }
      }
    }
  }

  if (refs.length <= limit) {
    return { clamped: 0, kept: refs.length };
  }

  const dropCount = refs.length - limit;
  for (let i = 0; i < dropCount; i += 1) {
    delete refs[i].cache_control;
  }
  return { clamped: dropCount, kept: limit };
}

/**
 * Opt-In Anthropic Auto Cache Breakpoints:
 * When caller placed 0 existing cache_control markers on /v1/messages, automatically mark
 * static tools[] (>= minPrefixChars) and/or static system (>= minPrefixChars) with
 * { type: 'ephemeral' }, strictly enforcing the 4-breakpoint latest-kept clamp.
 * Never overrides caller-managed cache_control layouts.
 */
function applyAnthropicAutoCacheBreakpoints(payload, { minPrefixChars = 1024, maxBreakpoints = 4 } = {}) {
  if (!payload || typeof payload !== 'object') return { added: 0, clamped: 0, skipped: 'invalid_payload' };
  const threshold = Math.max(64, Number(minPrefixChars) || 1024);
  const limit = Math.max(1, Number(maxBreakpoints) || 4);

  // Check if caller already placed any cache_control marker anywhere in tools / system / messages
  const { kept: existingCount } = clampAnthropicCacheControl(payload, 999);
  if (existingCount > 0) {
    const { clamped } = clampAnthropicCacheControl(payload, limit);
    return { added: 0, clamped, skipped: 'caller_managed' };
  }

  let added = 0;

  // 1. Static tools[] prefix (>= minPrefixChars serialized)
  if (Array.isArray(payload.tools) && payload.tools.length > 0) {
    let serializedLen = 0;
    try {
      serializedLen = JSON.stringify(payload.tools).length;
    } catch {
      serializedLen = 0;
    }
    if (serializedLen >= threshold) {
      const lastTool = payload.tools[payload.tools.length - 1];
      if (lastTool && typeof lastTool === 'object') {
        lastTool.cache_control = { type: 'ephemeral' };
        added += 1;
      }
    }
  }

  // 2. Static system prompt (>= minPrefixChars)
  if (typeof payload.system === 'string' && payload.system.length >= threshold) {
    payload.system = [{
      type: 'text',
      text: payload.system,
      cache_control: { type: 'ephemeral' },
    }];
    added += 1;
  } else if (Array.isArray(payload.system) && payload.system.length > 0) {
    let sysChars = 0;
    let lastTextBlock = null;
    for (const block of payload.system) {
      if (block && typeof block === 'object' && typeof block.text === 'string') {
        sysChars += block.text.length;
        lastTextBlock = block;
      }
    }
    if (sysChars >= threshold && lastTextBlock) {
      lastTextBlock.cache_control = { type: 'ephemeral' };
      added += 1;
    }
  }

  const { clamped } = clampAnthropicCacheControl(payload, limit);
  return { added, clamped, skipped: null };
}

// --- Cross-Provider Structured-Output (json_schema) Normalizer ---

function extractStructuredOutputSchema(body, protocol = '') {
  if (!body || typeof body !== 'object') return null;

  // 1. OpenAI Chat: response_format: { type: 'json_schema', json_schema: { name, strict, schema } }
  if (body.response_format && typeof body.response_format === 'object' && body.response_format.type === 'json_schema') {
    const js = body.response_format.json_schema && typeof body.response_format.json_schema === 'object'
      ? body.response_format.json_schema
      : body.response_format;
    if (js.schema && typeof js.schema === 'object') {
      return {
        name: String(js.name || 'response').trim() || 'response',
        strict: js.strict !== false,
        schema: js.schema,
        source: 'openai-chat',
      };
    }
  }

  // 2. OpenAI Responses: text.format: { type: 'json_schema', name, strict, schema }
  if (body.text?.format && typeof body.text.format === 'object' && body.text.format.type === 'json_schema') {
    const fmt = body.text.format;
    if (fmt.schema && typeof fmt.schema === 'object') {
      return {
        name: String(fmt.name || 'response').trim() || 'response',
        strict: fmt.strict !== false,
        schema: fmt.schema,
        source: 'openai-responses',
      };
    }
  }

  // 3. Anthropic Messages: output_config.format: { type: 'json_schema', schema }
  if (body.output_config?.format && typeof body.output_config.format === 'object' && body.output_config.format.type === 'json_schema') {
    const fmt = body.output_config.format;
    if (fmt.schema && typeof fmt.schema === 'object') {
      return {
        name: String(fmt.name || 'response').trim() || 'response',
        strict: false,
        schema: fmt.schema,
        source: 'anthropic-messages',
      };
    }
  }

  // 4. Google Gemini: generationConfig.responseJsonSchema / responseJsonSchema / generationConfig.responseSchema
  const gemSchema =
    body.generationConfig?.responseJsonSchema ||
    body.responseJsonSchema ||
    body.generationConfig?.responseSchema;
  if (gemSchema && typeof gemSchema === 'object') {
    return {
      name: 'response',
      strict: false,
      schema: gemSchema,
      source: protocol || 'google-gemini',
    };
  }

  return null;
}

function computeSchemaDepth(schema, depth = 0) {
  if (!schema || typeof schema !== 'object' || depth >= 16) return depth;
  let maxD = depth;
  if (schema.properties && typeof schema.properties === 'object') {
    for (const sub of Object.values(schema.properties)) {
      if (sub && typeof sub === 'object') {
        maxD = Math.max(maxD, computeSchemaDepth(sub, depth + 1));
      }
    }
  }
  if (schema.items && typeof schema.items === 'object') {
    if (Array.isArray(schema.items)) {
      for (const sub of schema.items) {
        maxD = Math.max(maxD, computeSchemaDepth(sub, depth + 1));
      }
    } else {
      maxD = Math.max(maxD, computeSchemaDepth(schema.items, depth + 1));
    }
  }
  for (const comb of ['anyOf', 'oneOf', 'allOf']) {
    if (Array.isArray(schema[comb])) {
      for (const sub of schema[comb]) {
        maxD = Math.max(maxD, computeSchemaDepth(sub, depth + 1));
      }
    }
  }
  return maxD;
}

function enforceOpenAiStrictSchema(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 16) return node;
  if (Array.isArray(node)) {
    return node.map((item) => enforceOpenAiStrictSchema(item, depth + 1));
  }
  const copy = { ...node };
  const isObjectNode =
    copy.type === 'object' ||
    (Array.isArray(copy.type) && copy.type.includes('object')) ||
    (copy.properties && typeof copy.properties === 'object');
  if (isObjectNode) {
    if (copy.additionalProperties === undefined) {
      copy.additionalProperties = false;
    }
    if (copy.properties && typeof copy.properties === 'object') {
      const nextProps = {};
      for (const [k, v] of Object.entries(copy.properties)) {
        nextProps[k] = enforceOpenAiStrictSchema(v, depth + 1);
      }
      copy.properties = nextProps;
      const existingReq = Array.isArray(copy.required) ? copy.required.map(String) : [];
      const merged = [...existingReq];
      for (const key of Object.keys(nextProps)) {
        if (!merged.includes(key)) merged.push(key);
      }
      copy.required = merged;
    }
  }
  if (copy.items && typeof copy.items === 'object') {
    copy.items = enforceOpenAiStrictSchema(copy.items, depth + 1);
  }
  for (const comb of ['anyOf', 'oneOf', 'allOf']) {
    if (Array.isArray(copy[comb])) {
      copy[comb] = copy[comb].map((sub) => enforceOpenAiStrictSchema(sub, depth + 1));
    }
  }
  return copy;
}

function stripUnsupportedSchemaKeywords(node, forbiddenKeys, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 16) return node;
  if (Array.isArray(node)) {
    return node.map((item) => stripUnsupportedSchemaKeywords(item, forbiddenKeys, depth + 1));
  }
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (forbiddenKeys.has(k)) continue;
    out[k] = stripUnsupportedSchemaKeywords(v, forbiddenKeys, depth + 1);
  }
  return out;
}

/**
 * Cross-Provider Structured-Output (json_schema) Normalizer:
 * - OpenAI Chat / Responses: strict mode (additionalProperties: false + full required on object nodes)
 * - Anthropic Messages: output_config.format = { type: 'json_schema', schema } (strips strict wrapper)
 * - Google Gemini: generationConfig.responseJsonSchema (strips $schema/$id/$defs/definitions/strict)
 * - DeepSeek / compat fallback: response_format = { type: 'json_object' } + compact schema contract
 */
function normalizeStructuredOutputSchema(payload, targetProtocol = 'openai-chat', model = '') {
  if (!payload || typeof payload !== 'object') {
    return { payload, normalized: false, schemaInfo: null, changes: [] };
  }
  const info = extractStructuredOutputSchema(payload, targetProtocol);
  if (!info || !info.schema) {
    return { payload, normalized: false, schemaInfo: null, changes: [] };
  }

  const clone = deepClone(payload);
  const changes = [];
  const lowerModel = String(model || clone.model || '').toLowerCase();

  // DeepSeek Chat Completions compat fallback: json_object + compact schema contract
  if (targetProtocol === 'openai-chat' && lowerModel.includes('deepseek')) {
    clone.response_format = { type: 'json_object' };
    delete clone.output_config;
    if (clone.text?.format) delete clone.text.format;
    const contractLine = `[JSON Schema Contract] Return ONLY valid JSON strictly matching this schema: ${JSON.stringify(info.schema).slice(0, 1500)}`;
    const msgs = Array.isArray(clone.messages) ? [...clone.messages] : [];
    const sysIdx = msgs.findIndex((m) => m && (m.role === 'system' || m.role === 'developer'));
    if (sysIdx !== -1 && typeof msgs[sysIdx].content === 'string') {
      if (!msgs[sysIdx].content.includes('[JSON Schema Contract]')) {
        msgs[sysIdx] = { ...msgs[sysIdx], content: `${msgs[sysIdx].content.trim()}\n\n${contractLine}` };
      }
    } else {
      msgs.unshift({ role: 'system', content: contractLine });
    }
    clone.messages = msgs;
    changes.push('normalize_schema_deepseek_json_object_fallback');
    return { payload: clone, normalized: true, schemaInfo: info, changes };
  }

  if (targetProtocol === 'anthropic-messages') {
    const cleaned = stripUnsupportedSchemaKeywords(info.schema, new Set(['strict', '$schema', '$id']));
    delete clone.response_format;
    if (clone.text?.format) {
      delete clone.text.format;
      if (Object.keys(clone.text).length === 0) delete clone.text;
    }
    delete clone.responseJsonSchema;
    if (clone.generationConfig?.responseJsonSchema) delete clone.generationConfig.responseJsonSchema;
    clone.output_config = {
      ...(clone.output_config && typeof clone.output_config === 'object' ? clone.output_config : {}),
      format: { type: 'json_schema', schema: cleaned },
    };
    const changed =
      info.source !== 'anthropic-messages' ||
      JSON.stringify(clone.output_config.format.schema) !== JSON.stringify(info.schema) ||
      Boolean(payload.output_config?.format?.strict !== undefined);
    if (changed) changes.push('normalize_schema_anthropic_output_config');
    return { payload: clone, normalized: changed, schemaInfo: info, changes };
  }

  if (targetProtocol === 'google-gemini') {
    const cleaned = stripUnsupportedSchemaKeywords(
      info.schema,
      new Set(['$schema', '$id', '$defs', 'definitions', '$comment', 'strict'])
    );
    delete clone.response_format;
    delete clone.output_config;
    delete clone.responseJsonSchema;
    if (clone.text?.format) {
      delete clone.text.format;
      if (Object.keys(clone.text).length === 0) delete clone.text;
    }
    clone.generationConfig = {
      ...(clone.generationConfig && typeof clone.generationConfig === 'object' ? clone.generationConfig : {}),
      responseMimeType: 'application/json',
      responseJsonSchema: cleaned,
    };
    const changed =
      info.source !== 'google-gemini' ||
      JSON.stringify(cleaned) !== JSON.stringify(info.schema) ||
      !payload.generationConfig?.responseJsonSchema;
    if (changed) changes.push('normalize_schema_gemini_response_json_schema');
    return { payload: clone, normalized: changed, schemaInfo: info, changes };
  }

  if (targetProtocol === 'openai-responses') {
    const strictSchema = info.strict ? enforceOpenAiStrictSchema(info.schema) : deepClone(info.schema);
    delete clone.response_format;
    if (clone.output_config?.format) {
      delete clone.output_config.format;
      if (Object.keys(clone.output_config).length === 0) delete clone.output_config;
    }
    delete clone.responseJsonSchema;
    clone.text = {
      ...(clone.text && typeof clone.text === 'object' ? clone.text : {}),
      format: {
        type: 'json_schema',
        name: info.name,
        strict: info.strict,
        schema: strictSchema,
      },
    };
    const changed =
      info.source !== 'openai-responses' ||
      JSON.stringify(strictSchema) !== JSON.stringify(info.schema);
    if (changed) changes.push('normalize_schema_openai_responses_strict');
    return { payload: clone, normalized: changed, schemaInfo: { ...info, schema: strictSchema }, changes };
  }

  // Default: openai-chat strict mode
  const strictSchema = info.strict ? enforceOpenAiStrictSchema(info.schema) : deepClone(info.schema);
  if (clone.text?.format) {
    delete clone.text.format;
    if (Object.keys(clone.text).length === 0) delete clone.text;
  }
  if (clone.output_config?.format) {
    delete clone.output_config.format;
    if (Object.keys(clone.output_config).length === 0) delete clone.output_config;
  }
  delete clone.responseJsonSchema;
  clone.response_format = {
    type: 'json_schema',
    json_schema: {
      name: info.name,
      strict: info.strict,
      schema: strictSchema,
    },
  };
  const changed =
    info.source !== 'openai-chat' ||
    JSON.stringify(strictSchema) !== JSON.stringify(info.schema);
  if (changed) changes.push('normalize_schema_openai_chat_strict');
  return { payload: clone, normalized: changed, schemaInfo: { ...info, schema: strictSchema }, changes };
}

function budgetToThinkingLevel(budgetTokens) {
  const n = Number(budgetTokens);
  if (!Number.isFinite(n) || n <= 0) return 'medium';
  if (n <= 1024) return 'low';
  if (n <= 8192) return 'medium';
  return 'high';
}

function pruneDeepSeekHistoricalReasoning(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return 0;
  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (String(messages[i]?.role || '').toLowerCase() === 'user') {
      lastUserIdx = i;
      break;
    }
  }
  let stripped = 0;
  // Preserve reasoning_content in active tool-call sub-loop after the last user turn;
  // strip stale reasoning_content from older completed turns before lastUserIdx.
  const cutoff = lastUserIdx > 0 ? lastUserIdx : 0;
  for (let i = 0; i < cutoff; i += 1) {
    const msg = messages[i];
    if (msg && typeof msg === 'object' && Object.prototype.hasOwnProperty.call(msg, 'reasoning_content')) {
      delete msg.reasoning_content;
      stripped += 1;
    }
  }
  return stripped;
}

function stripThoughtSignaturesRecursive(node) {
  let stripped = 0;
  if (!node || typeof node !== 'object') return stripped;
  if (Array.isArray(node)) {
    for (const item of node) stripped += stripThoughtSignaturesRecursive(item);
    return stripped;
  }
  for (const key of ['thoughtSignature', 'thought_signature']) {
    if (Object.prototype.hasOwnProperty.call(node, key)) {
      delete node[key];
      stripped += 1;
    }
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      stripped += stripThoughtSignaturesRecursive(val);
    }
  }
  return stripped;
}

function isEncryptedReasoningError(status, bodySnippet = '') {
  const code = Number(status);
  if (code !== 400 && code !== 422) return false;
  const text = String(bodySnippet || '');
  return ENCRYPTED_REASONING_FIELD_RE.test(text) && ENCRYPTED_REASONING_ERR_RE.test(text);
}

/**
 * Fail-soft stripper for opaque cryptographic reasoning blobs across providers:
 * removes Anthropic thinking/redacted_thinking blocks, OpenAI reasoning/encrypted_content items,
 * Gemini thoughtSignature/thought_signature, and Bedrock reasoningContent signatures.
 */
function stripEncryptedReasoning(body) {
  const clone = deepClone(body);
  if (!clone || typeof clone !== 'object') return { payload: clone, strippedCount: 0 };
  let strippedCount = 0;

  const cleanNode = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i -= 1) {
        const item = node[i];
        if (item && typeof item === 'object') {
          const t = String(item.type || '').toLowerCase();
          if (t === 'redacted_thinking' || (t === 'reasoning' && item.encrypted_content)) {
            node.splice(i, 1);
            strippedCount += 1;
            continue;
          }
          if (t === 'thinking' && (item.signature || item.redacted)) {
            node.splice(i, 1);
            strippedCount += 1;
            continue;
          }
          cleanNode(item);
        }
      }
      return;
    }
    for (const key of ['encrypted_content', 'thoughtSignature', 'thought_signature', 'reasoningContent', 'reasoning_signature']) {
      if (Object.prototype.hasOwnProperty.call(node, key)) {
        delete node[key];
        strippedCount += 1;
      }
    }
    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') cleanNode(val);
    }
  };

  if (Array.isArray(clone.messages)) cleanNode(clone.messages);
  if (Array.isArray(clone.input)) cleanNode(clone.input);
  if (Array.isArray(clone.contents)) cleanNode(clone.contents);
  return { payload: clone, strippedCount };
}

/**
 * Normalize a Gemini contentless candidate (finishReason === 'MAX_TOKENS', thoughtsTokenCount > 0,
 * zero visible parts) into a clean Chat Completions choice with finish_reason: 'length'.
 */
function normalizeGeminiContentlessCandidate(json, fallbackModel = '') {
  if (!json || typeof json !== 'object' || !Array.isArray(json.candidates)) return null;
  const cand = json.candidates[0];
  if (!cand || typeof cand !== 'object') return null;
  const parts = Array.isArray(cand.content?.parts) ? cand.content.parts : [];
  const visibleText = parts
    .filter((p) => p && !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');
  const thoughtsTokens = Number(json.usageMetadata?.thoughtsTokenCount || 0);
  const finish = String(cand.finishReason || '').toUpperCase();
  if (visibleText.length > 0 || (finish !== 'MAX_TOKENS' && thoughtsTokens <= 0)) {
    return null;
  }
  return {
    id: `chatcmpl_gem_${Date.now()}`,
    object: 'chat.completion',
    model: json.modelVersion || json.model || fallbackModel,
    choices: [{
      index: 0,
      message: { role: 'assistant', content: '' },
      finish_reason: finish === 'MAX_TOKENS' ? 'length' : 'stop',
    }],
    usage: {
      prompt_tokens: Number(json.usageMetadata?.promptTokenCount || 0),
      completion_tokens: Number(json.usageMetadata?.candidatesTokenCount || 0) + thoughtsTokens,
      completion_tokens_details: { reasoning_tokens: thoughtsTokens },
    },
  };
}

function normalizeRequestForModel(body, { protocol = 'openai-chat', model = '', crossProvider = false, autoCacheBreakpoints = false } = {}) {
  if (!body || typeof body !== 'object') {
    return { payload: body, normalized: false, changes: [], capabilities: resolveModelCapabilities(model, protocol) };
  }
  const effectiveModel = String(model || body.model || '').trim();
  const caps = resolveModelCapabilities(effectiveModel, protocol);
  const payload = deepClone(body);
  const changes = [];

  // 1. Cross-protocol cache_control hygiene: OpenAI endpoints never accept Anthropic cache_control
  if (protocol === 'openai-chat' || protocol === 'openai-responses') {
    const stripped = stripCacheControlRecursive(payload);
    if (stripped > 0) changes.push(`strip_cache_control:${stripped}`);
  }

  // 2. Claude 5.x & Opus 4.7+ rules
  if (caps.family === MODEL_FAMILIES.CLAUDE_5_ADAPTIVE) {
    // Strip non-default temperature (live #146 confirmed 400 "does not support non-default temperature")
    if (payload.temperature !== undefined && Number(payload.temperature) !== 1) {
      delete payload.temperature;
      changes.push('strip_non_default_temperature');
    }
    // Rewrite legacy thinking:{type:"enabled", budget_tokens} -> {type:"adaptive"}
    // NEVER synthesize thinking when caller sent output_config.effort alone!
    if (payload.thinking && typeof payload.thinking === 'object' && payload.thinking.type === 'enabled') {
      payload.thinking = { type: 'adaptive' };
      changes.push('rewrite_thinking_adaptive');
    }
    if (payload.thinking && payload.thinking.type === 'adaptive') {
      if (payload.top_p !== undefined) {
        delete payload.top_p;
        changes.push('strip_top_p_adaptive_thinking');
      }
      if (payload.top_k !== undefined) {
        delete payload.top_k;
        changes.push('strip_top_k_adaptive_thinking');
      }
    }
  }

  // Anthropic Opt-In Auto Cache Breakpoints + 4-breakpoint keep-latest clamp
  if (protocol === 'anthropic-messages') {
    const bpLimit = caps.maxCacheControlBreakpoints || 4;
    if (autoCacheBreakpoints) {
      const autoRes = applyAnthropicAutoCacheBreakpoints(payload, { maxBreakpoints: bpLimit });
      if (autoRes.added > 0) {
        changes.push(`auto_cache_breakpoints:${autoRes.added}`);
      }
      if (autoRes.clamped > 0) {
        changes.push(`clamp_cache_control_keep_latest_4:dropped_${autoRes.clamped}`);
      }
    } else if (caps.maxCacheControlBreakpoints > 0) {
      const { clamped } = clampAnthropicCacheControl(payload, caps.maxCacheControlBreakpoints);
      if (clamped > 0) changes.push(`clamp_cache_control_keep_latest_4:dropped_${clamped}`);
    }
  }

  // 3. GPT-6.x / GPT-5.x / o-series rules
  if (caps.family === MODEL_FAMILIES.OPENAI_REASONING) {
    if (protocol === 'openai-chat' && payload.max_tokens !== undefined && payload.max_completion_tokens === undefined) {
      payload.max_completion_tokens = payload.max_tokens;
      delete payload.max_tokens;
      changes.push('rename_max_tokens_to_max_completion_tokens');
    } else if (protocol === 'openai-responses' && payload.max_tokens !== undefined && payload.max_output_tokens === undefined) {
      payload.max_output_tokens = payload.max_tokens;
      delete payload.max_tokens;
      changes.push('rename_max_tokens_to_max_output_tokens');
    }

    const effort = String(payload.reasoning?.effort || payload.reasoning_effort || '').toLowerCase();
    const reasoningActive = Boolean(effort && effort !== 'none');
    if (reasoningActive) {
      if (payload.temperature !== undefined && Number(payload.temperature) !== 1) {
        delete payload.temperature;
        changes.push('strip_temperature_reasoning');
      }
      for (const key of ['top_p', 'presence_penalty', 'frequency_penalty', 'logprobs', 'top_logprobs']) {
        if (payload[key] !== undefined) {
          delete payload[key];
          changes.push(`strip_${key}_reasoning`);
        }
      }
    }
  }

  // 4. Gemini 3 / Gemini 4 rules
  if (caps.family === MODEL_FAMILIES.GEMINI_4 || caps.family === MODEL_FAMILIES.GEMINI_3) {
    if (caps.family === MODEL_FAMILIES.GEMINI_4) {
      const budget =
        payload.thinkingBudget ??
        payload.thinking_budget ??
        payload.thinkingConfig?.thinkingBudget ??
        payload.generationConfig?.thinkingConfig?.thinkingBudget;
      if (budget !== undefined) {
        const level = budgetToThinkingLevel(budget);
        delete payload.thinkingBudget;
        delete payload.thinking_budget;
        if (payload.thinkingConfig && typeof payload.thinkingConfig === 'object') {
          delete payload.thinkingConfig.thinkingBudget;
          payload.thinkingConfig.thinkingLevel = payload.thinkingConfig.thinkingLevel || level;
        }
        if (payload.generationConfig?.thinkingConfig && typeof payload.generationConfig.thinkingConfig === 'object') {
          delete payload.generationConfig.thinkingConfig.thinkingBudget;
          payload.generationConfig.thinkingConfig.thinkingLevel =
            payload.generationConfig.thinkingConfig.thinkingLevel || level;
        }
        if (protocol === 'openai-chat' && !payload.reasoning_effort) {
          payload.reasoning_effort = level;
        } else if (protocol === 'openai-responses' && !payload.reasoning) {
          payload.reasoning = { effort: level };
        }
        changes.push(`normalize_gemini4_thinking_budget_to_${level}`);
      }
    }
    if (crossProvider) {
      const sigStripped = stripThoughtSignaturesRecursive(payload);
      if (sigStripped > 0) changes.push(`strip_thought_signatures:${sigStripped}`);
    }
  } else if (crossProvider) {
    const sigStripped = stripThoughtSignaturesRecursive(payload);
    if (sigStripped > 0) changes.push(`strip_foreign_thought_signatures:${sigStripped}`);
  }

  // 5. DeepSeek V4.1 / R1 rules
  if (caps.family === MODEL_FAMILIES.DEEPSEEK_REASONER) {
    if (Array.isArray(payload.messages)) {
      const pruned = pruneDeepSeekHistoricalReasoning(payload.messages);
      if (pruned > 0) changes.push(`prune_deepseek_historical_reasoning:${pruned}`);
    }
    for (const key of ['logprobs', 'top_logprobs', 'presence_penalty', 'frequency_penalty']) {
      if (payload[key] !== undefined) {
        delete payload[key];
        changes.push(`strip_deepseek_${key}`);
      }
    }
  }

  // 6. Cross-provider Structured-Output (json_schema) normalization
  const schemaNorm = normalizeStructuredOutputSchema(payload, protocol, effectiveModel);
  if (schemaNorm.normalized) {
    Object.keys(payload).forEach((k) => { delete payload[k]; });
    Object.assign(payload, schemaNorm.payload);
    for (const c of schemaNorm.changes) changes.push(c);
  }

  // Cross-provider failover strips foreign encrypted reasoning blobs proactively
  if (crossProvider) {
    const { payload: cleaned, strippedCount } = stripEncryptedReasoning(payload);
    if (strippedCount > 0) {
      changes.push(`strip_cross_provider_encrypted_reasoning:${strippedCount}`);
      return { payload: cleaned, normalized: true, changes, capabilities: caps };
    }
  }

  return {
    payload,
    normalized: changes.length > 0,
    changes,
    capabilities: caps,
  };
}

// --- Reasoning Starvation Recovery Transformer ---

const EFFORT_STEPDOWN = Object.freeze({
  max: 'high',
  xhigh: 'high',
  high: 'medium',
  medium: 'low',
  low: 'low',
});

const STARVATION_CONCISE_NUDGE =
  '[Output Budget Directive] Emit the working code, command, or concrete answer immediately in visible output. Keep internal reasoning brief so output tokens are reserved for the deliverable.';

const THINKING_RUNAWAY_NUDGE =
  '[Reasoning Budget Guard] Internal reasoning exceeded its pre-output budget. Stop deliberating and emit the direct working code, command, or final answer immediately.';

const RUNAWAY_EFFORT_STEPDOWN = Object.freeze({
  max: 'medium',
  xhigh: 'medium',
  high: 'low',
  medium: 'low',
  low: 'low',
});

const DEFAULT_TOOL_SCHEMA_MINIFIER = Object.freeze({
  enabled: false,
  maxDescChars: 240,
});

const DEFAULT_REASONING_GUARD = Object.freeze({
  enabled: true,
  maxThinkingTokens: 8192,
  maxThinkingMs: 45000,
  enableThinkingLoopBreak: true,
});

function normalizeToolSchemaMinifier(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_TOOL_SCHEMA_MINIFIER };
  }
  const descRaw = Number(raw.maxDescChars);
  const maxDescChars = Number.isFinite(descRaw)
    ? Math.max(40, Math.min(1024, Math.floor(descRaw)))
    : DEFAULT_TOOL_SCHEMA_MINIFIER.maxDescChars;
  return {
    enabled: Boolean(raw.enabled),
    maxDescChars,
  };
}

function normalizeReasoningGuard(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_REASONING_GUARD };
  }
  const tokRaw = Number(raw.maxThinkingTokens);
  const maxThinkingTokens = Number.isFinite(tokRaw)
    ? Math.max(32, Math.min(65536, Math.floor(tokRaw)))
    : DEFAULT_REASONING_GUARD.maxThinkingTokens;
  const msRaw = Number(raw.maxThinkingMs);
  const maxThinkingMs = Number.isFinite(msRaw)
    ? Math.max(50, Math.min(300000, Math.floor(msRaw)))
    : DEFAULT_REASONING_GUARD.maxThinkingMs;
  return {
    enabled: raw.enabled !== false,
    maxThinkingTokens,
    maxThinkingMs,
    enableThinkingLoopBreak: raw.enableThinkingLoopBreak !== false,
  };
}

function applyThinkingRunawayRecovery(body, protocol) {
  const clone = deepClone(body) || {};
  const changes = [];

  if (protocol === 'openai-responses') {
    const cur = String(clone.reasoning?.effort || '').toLowerCase();
    const next = cur && RUNAWAY_EFFORT_STEPDOWN[cur] ? RUNAWAY_EFFORT_STEPDOWN[cur] : 'low';
    clone.reasoning = { ...(clone.reasoning || {}), effort: next };
    changes.push(`stepdown_thinking_effort:${cur || 'unset'}->${next}`);

    const existing = typeof clone.instructions === 'string' ? clone.instructions : '';
    if (!existing.includes('[Reasoning Budget Guard]')) {
      clone.instructions = existing.trim()
        ? `${existing.trim()}\n\n${THINKING_RUNAWAY_NUDGE}`
        : THINKING_RUNAWAY_NUDGE;
      changes.push('inject_thinking_runaway_nudge');
    }
    return { payload: clone, changes };
  }

  if (protocol === 'anthropic-messages') {
    if (clone.output_config?.effort) {
      const cur = String(clone.output_config.effort).toLowerCase();
      const next = RUNAWAY_EFFORT_STEPDOWN[cur] || 'low';
      clone.output_config = { ...clone.output_config, effort: next };
      changes.push(`stepdown_thinking_effort:${cur}->${next}`);
    } else if (clone.thinking && typeof clone.thinking === 'object' && Number.isFinite(Number(clone.thinking.budget_tokens))) {
      const reduced = Math.max(1024, Math.floor(Number(clone.thinking.budget_tokens) * 0.5));
      clone.thinking = { ...clone.thinking, budget_tokens: reduced };
      changes.push(`reduce_thinking_budget:${reduced}`);
    } else if (clone.thinking && typeof clone.thinking === 'object') {
      clone.output_config = { ...(clone.output_config || {}), effort: 'low' };
      changes.push('set_thinking_effort:low');
    }

    if (typeof clone.system === 'string') {
      if (!clone.system.includes('[Reasoning Budget Guard]')) {
        clone.system = clone.system.trim()
          ? `${clone.system.trim()}\n\n${THINKING_RUNAWAY_NUDGE}`
          : THINKING_RUNAWAY_NUDGE;
        changes.push('inject_thinking_runaway_nudge');
      }
    } else if (Array.isArray(clone.system)) {
      if (!clone.system.some((b) => typeof b?.text === 'string' && b.text.includes('[Reasoning Budget Guard]'))) {
        clone.system = [...clone.system, { type: 'text', text: THINKING_RUNAWAY_NUDGE }];
        changes.push('inject_thinking_runaway_nudge');
      }
    } else {
      clone.system = THINKING_RUNAWAY_NUDGE;
      changes.push('inject_thinking_runaway_nudge');
    }
    return { payload: clone, changes };
  }

  if (protocol === 'google-gemini') {
    const tc = clone.generationConfig?.thinkingConfig || clone.thinkingConfig;
    if (tc && typeof tc === 'object') {
      if (tc.thinkingLevel) {
        const cur = String(tc.thinkingLevel).toLowerCase();
        const next = RUNAWAY_EFFORT_STEPDOWN[cur] || 'low';
        tc.thinkingLevel = next;
        changes.push(`stepdown_thinking_level:${cur}->${next}`);
      } else if (Number.isFinite(Number(tc.thinkingBudget))) {
        tc.thinkingBudget = Math.max(256, Math.floor(Number(tc.thinkingBudget) * 0.5));
        changes.push(`reduce_thinking_budget:${tc.thinkingBudget}`);
      }
    }
    const parts = Array.isArray(clone.systemInstruction?.parts) ? [...clone.systemInstruction.parts] : [];
    if (!parts.some((p) => typeof p?.text === 'string' && p.text.includes('[Reasoning Budget Guard]'))) {
      parts.push({ text: THINKING_RUNAWAY_NUDGE });
      clone.systemInstruction = { ...(clone.systemInstruction || {}), parts };
      changes.push('inject_thinking_runaway_nudge');
    }
    return { payload: clone, changes };
  }

  // Default: openai-chat
  const cur = String(clone.reasoning_effort || clone.reasoning?.effort || '').toLowerCase();
  const next = cur && RUNAWAY_EFFORT_STEPDOWN[cur] ? RUNAWAY_EFFORT_STEPDOWN[cur] : 'low';
  clone.reasoning_effort = next;
  if (clone.reasoning && typeof clone.reasoning === 'object' && clone.reasoning.effort) {
    clone.reasoning = { ...clone.reasoning, effort: next };
  }
  changes.push(`stepdown_thinking_effort:${cur || 'unset'}->${next}`);

  const msgs = Array.isArray(clone.messages) ? [...clone.messages] : [];
  const sysIdx = msgs.findIndex((m) => m && (m.role === 'system' || m.role === 'developer'));
  if (sysIdx !== -1 && typeof msgs[sysIdx].content === 'string') {
    if (!msgs[sysIdx].content.includes('[Reasoning Budget Guard]')) {
      msgs[sysIdx] = {
        ...msgs[sysIdx],
        content: `${msgs[sysIdx].content.trim()}\n\n${THINKING_RUNAWAY_NUDGE}`,
      };
      changes.push('inject_thinking_runaway_nudge');
    }
  } else {
    msgs.unshift({ role: 'system', content: THINKING_RUNAWAY_NUDGE });
    changes.push('inject_thinking_runaway_nudge');
  }
  clone.messages = msgs;
  return { payload: clone, changes };
}

function applyReasoningStarvationRecovery(body, protocol) {
  const clone = deepClone(body) || {};
  const changes = [];

  const boostLimit = (orig) => {
    const n = Number(orig);
    const base = Number.isFinite(n) && n > 0 ? n : 512;
    return Math.min(16384, Math.max(Math.round(base * 2.5), 1024));
  };

  if (protocol === 'openai-responses') {
    const prev = clone.max_output_tokens ?? clone.max_tokens;
    clone.max_output_tokens = boostLimit(prev);
    delete clone.max_tokens;
    changes.push(`boost_max_output_tokens:${clone.max_output_tokens}`);

    const curEffort = String(clone.reasoning?.effort || '').toLowerCase();
    if (curEffort && EFFORT_STEPDOWN[curEffort] && EFFORT_STEPDOWN[curEffort] !== curEffort) {
      clone.reasoning = { ...clone.reasoning, effort: EFFORT_STEPDOWN[curEffort] };
      changes.push(`stepdown_effort:${curEffort}->${EFFORT_STEPDOWN[curEffort]}`);
    } else if (!curEffort) {
      clone.reasoning = { ...(clone.reasoning || {}), effort: 'low' };
      changes.push('set_effort:low');
    }

    const existing = typeof clone.instructions === 'string' ? clone.instructions : '';
    if (!existing.includes('[Output Budget Directive]')) {
      clone.instructions = existing.trim() ? `${existing.trim()}\n\n${STARVATION_CONCISE_NUDGE}` : STARVATION_CONCISE_NUDGE;
      changes.push('inject_concise_nudge');
    }
    return { payload: clone, changes };
  }

  if (protocol === 'anthropic-messages') {
    const prev = clone.max_tokens;
    clone.max_tokens = boostLimit(prev);
    changes.push(`boost_max_tokens:${clone.max_tokens}`);

    if (clone.output_config?.effort) {
      const cur = String(clone.output_config.effort).toLowerCase();
      if (EFFORT_STEPDOWN[cur] && EFFORT_STEPDOWN[cur] !== cur) {
        clone.output_config = { ...clone.output_config, effort: EFFORT_STEPDOWN[cur] };
        changes.push(`stepdown_effort:${cur}->${EFFORT_STEPDOWN[cur]}`);
      }
    } else if (clone.thinking && typeof clone.thinking === 'object' && Number.isFinite(Number(clone.thinking.budget_tokens))) {
      const reduced = Math.max(256, Math.round(Number(clone.thinking.budget_tokens) * 0.5));
      clone.thinking = { ...clone.thinking, budget_tokens: reduced };
      changes.push(`reduce_thinking_budget:${reduced}`);
    }

    if (typeof clone.system === 'string') {
      if (!clone.system.includes('[Output Budget Directive]')) {
        clone.system = clone.system.trim() ? `${clone.system.trim()}\n\n${STARVATION_CONCISE_NUDGE}` : STARVATION_CONCISE_NUDGE;
        changes.push('inject_concise_nudge');
      }
    } else if (Array.isArray(clone.system)) {
      if (!clone.system.some((b) => typeof b?.text === 'string' && b.text.includes('[Output Budget Directive]'))) {
        clone.system = [...clone.system, { type: 'text', text: STARVATION_CONCISE_NUDGE }];
        changes.push('inject_concise_nudge');
      }
    } else {
      clone.system = STARVATION_CONCISE_NUDGE;
      changes.push('inject_concise_nudge');
    }
    return { payload: clone, changes };
  }

  // Default: openai-chat
  if (clone.max_completion_tokens !== undefined) {
    clone.max_completion_tokens = boostLimit(clone.max_completion_tokens);
    changes.push(`boost_max_completion_tokens:${clone.max_completion_tokens}`);
  } else {
    clone.max_tokens = boostLimit(clone.max_tokens);
    changes.push(`boost_max_tokens:${clone.max_tokens}`);
  }

  const curEffort = String(clone.reasoning_effort || '').toLowerCase();
  if (curEffort && EFFORT_STEPDOWN[curEffort] && EFFORT_STEPDOWN[curEffort] !== curEffort) {
    clone.reasoning_effort = EFFORT_STEPDOWN[curEffort];
    changes.push(`stepdown_effort:${curEffort}->${EFFORT_STEPDOWN[curEffort]}`);
  } else if (!curEffort) {
    clone.reasoning_effort = 'low';
    changes.push('set_effort:low');
  }

  const msgs = Array.isArray(clone.messages) ? [...clone.messages] : [];
  const sysIdx = msgs.findIndex((m) => m && (m.role === 'system' || m.role === 'developer'));
  if (sysIdx !== -1 && typeof msgs[sysIdx].content === 'string') {
    if (!msgs[sysIdx].content.includes('[Output Budget Directive]')) {
      msgs[sysIdx] = {
        ...msgs[sysIdx],
        content: `${msgs[sysIdx].content.trim()}\n\n${STARVATION_CONCISE_NUDGE}`,
      };
      changes.push('inject_concise_nudge');
    }
  } else {
    msgs.unshift({ role: 'system', content: STARVATION_CONCISE_NUDGE });
    changes.push('inject_concise_nudge');
  }
  clone.messages = msgs;
  return { payload: clone, changes };
}

// --- 3-Stage Pair-Aware Context Compaction ---

function foldLongString(str, headChars = 600, tailChars = 600, threshold = 1600) {
  const s = String(str || '');
  if (s.length <= threshold) return { text: s, folded: false };
  const omitted = s.length - headChars - tailChars;
  if (omitted <= 64) return { text: s, folded: false };
  return {
    text: `${s.slice(0, headChars)}\n...[compacted ${omitted} chars]...\n${s.slice(-tailChars)}`,
    folded: true,
  };
}

function extractTouchedFilesFromObject(obj, outSet) {
  const text = typeof obj === 'string' ? obj : JSON.stringify(obj || '');
  const re = /(?:^|[\s"'`({\[])([A-Za-z0-9_./-]+\.(?:js|cjs|mjs|ts|tsx|py|go|rs|c|cc|cpp|h|hpp|json|md|yml|yaml|toml|sh|html|css|sql|bin|elf|exe|dll|so))(?=$|[\s"'`),\]}:])/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (outSet.size < 24) outSet.add(scrubText(m[1]).slice(0, 96));
  }
}

function estimatePayloadTokens(payload) {
  try {
    return estimateTokens(JSON.stringify(payload || {}));
  } catch {
    return 0;
  }
}

function groupChatMessagesAtomically(messages) {
  const groups = [];
  let i = 0;
  while (i < messages.length) {
    const msg = messages[i];
    const role = String(msg?.role || '').toLowerCase();
    // Group (assistant with tool_calls) + all immediately following (role === 'tool')
    if (role === 'assistant' && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
      const grp = [msg];
      let j = i + 1;
      while (j < messages.length && String(messages[j]?.role || '').toLowerCase() === 'tool') {
        grp.push(messages[j]);
        j += 1;
      }
      groups.push(grp);
      i = j;
      continue;
    }
    // Group Anthropic-style (assistant with tool_use blocks) + following (user with tool_result blocks)
    if (
      role === 'assistant' &&
      Array.isArray(msg.content) &&
      msg.content.some((b) => b && b.type === 'tool_use')
    ) {
      const grp = [msg];
      let j = i + 1;
      while (
        j < messages.length &&
        String(messages[j]?.role || '').toLowerCase() === 'user' &&
        Array.isArray(messages[j].content) &&
        messages[j].content.some((b) => b && b.type === 'tool_result')
      ) {
        grp.push(messages[j]);
        j += 1;
      }
      groups.push(grp);
      i = j;
      continue;
    }
    groups.push([msg]);
    i += 1;
  }
  return groups;
}

function groupResponsesInputAtomically(items) {
  const groups = [];
  let i = 0;
  while (i < items.length) {
    const item = items[i];
    if (item && typeof item === 'object' && item.type === 'function_call') {
      const grp = [item];
      let j = i + 1;
      // Consume ALL consecutive parallel function_call items first
      while (j < items.length && items[j] && typeof items[j] === 'object' && items[j].type === 'function_call') {
        grp.push(items[j]);
        j += 1;
      }
      // Then consume ALL matching consecutive function_call_output items as one indivisible atomic group
      while (j < items.length && items[j] && typeof items[j] === 'object' && items[j].type === 'function_call_output') {
        grp.push(items[j]);
        j += 1;
      }
      groups.push(grp);
      i = j;
      continue;
    }
    groups.push([item]);
    i += 1;
  }
  return groups;
}

function toAnthropicContentBlocks(content) {
  if (Array.isArray(content)) return content.map((b) => (b && typeof b === 'object' ? { ...b } : { type: 'text', text: String(b || '') }));
  if (typeof content === 'string') return content ? [{ type: 'text', text: content }] : [];
  return [];
}

function coalesceSameRoleMessages(messages) {
  if (!Array.isArray(messages) || messages.length <= 1) return Array.isArray(messages) ? [...messages] : [];
  const out = [];
  for (const msg of messages) {
    if (!msg || typeof msg !== 'object') continue;
    const prev = out.length > 0 ? out[out.length - 1] : null;
    if (prev && prev.role === msg.role) {
      if (typeof prev.content === 'string' && typeof msg.content === 'string') {
        prev.content = prev.content && msg.content ? `${prev.content}\n\n${msg.content}` : (prev.content || msg.content);
      } else {
        prev.content = [...toAnthropicContentBlocks(prev.content), ...toAnthropicContentBlocks(msg.content)];
      }
    } else {
      out.push({ ...msg });
    }
  }
  return out;
}

function sanitizeToolPairing(payload, protocol) {
  let fixes = 0;
  if (!payload || typeof payload !== 'object') return fixes;

  // Downgrade ONLY forced tool_choice to "auto" on compaction (preserve { type: 'none' } / { type: 'auto' } / 'none' / 'auto')
  const tc = payload.tool_choice;
  const isForcedObject =
    tc &&
    typeof tc === 'object' &&
    (tc.type === 'any' || tc.type === 'tool' || tc.type === 'function' || Boolean(tc.function) || Boolean(tc.name));
  const isForcedString = tc === 'required' || tc === 'any';
  if (isForcedObject || isForcedString) {
    payload.tool_choice = protocol === 'anthropic-messages' ? { type: 'auto' } : 'auto';
    fixes += 1;
  }

  if (protocol === 'openai-responses' && Array.isArray(payload.input)) {
    const seenCallIds = new Set();
    const seenOutputIds = new Set();
    for (const item of payload.input) {
      if (item && typeof item === 'object') {
        if (item.type === 'function_call' && item.call_id) seenCallIds.add(String(item.call_id));
        if (item.type === 'function_call_output' && item.call_id) seenOutputIds.add(String(item.call_id));
      }
    }
    const clean = [];
    for (const item of payload.input) {
      if (item && typeof item === 'object' && item.type === 'function_call_output') {
        if (!seenCallIds.has(String(item.call_id || ''))) {
          fixes += 1;
          continue; // drop orphan output
        }
      }
      clean.push(item);
      if (item && typeof item === 'object' && item.type === 'function_call' && item.call_id) {
        if (!seenOutputIds.has(String(item.call_id))) {
          clean.push({
            type: 'function_call_output',
            call_id: String(item.call_id),
            output: '[compacted tool output omitted]',
          });
          seenOutputIds.add(String(item.call_id));
          fixes += 1;
        }
      }
    }
    payload.input = clean;
    return fixes;
  }

  if (Array.isArray(payload.messages)) {
    const clean = [];
    let pendingOpenAICallIds = new Set();
    let pendingAnthropicUseIds = new Set();

    const flushMissingOpenAIStubs = () => {
      for (const id of pendingOpenAICallIds) {
        clean.push({ role: 'tool', tool_call_id: id, content: '[compacted tool output omitted]' });
        fixes += 1;
      }
      pendingOpenAICallIds = new Set();
    };

    const flushMissingAnthropicStubs = () => {
      if (pendingAnthropicUseIds.size > 0) {
        clean.push({
          role: 'user',
          content: [...pendingAnthropicUseIds].map((id) => ({
            type: 'tool_result',
            tool_use_id: id,
            content: '[compacted tool output omitted]',
          })),
        });
        fixes += pendingAnthropicUseIds.size;
        pendingAnthropicUseIds = new Set();
      }
    };

    for (const msg of payload.messages) {
      if (!msg || typeof msg !== 'object') continue;
      const role = String(msg.role || '').toLowerCase();

      if (role === 'tool') {
        const id = String(msg.tool_call_id || '');
        if (!pendingOpenAICallIds.has(id)) {
          fixes += 1;
          continue; // drop orphan role:tool
        }
        pendingOpenAICallIds.delete(id);
        clean.push(msg);
        continue;
      }

      if (pendingOpenAICallIds.size > 0) {
        flushMissingOpenAIStubs();
      }

      if (role === 'user' && Array.isArray(msg.content) && msg.content.some((b) => b && b.type === 'tool_result')) {
        const keptBlocks = [];
        for (const block of msg.content) {
          if (block && block.type === 'tool_result') {
            const id = String(block.tool_use_id || '');
            if (!pendingAnthropicUseIds.has(id)) {
              fixes += 1;
              continue; // drop orphan tool_result
            }
            pendingAnthropicUseIds.delete(id);
            keptBlocks.push(block);
          } else {
            keptBlocks.push(block);
          }
        }
        if (pendingAnthropicUseIds.size > 0) {
          for (const missingId of pendingAnthropicUseIds) {
            keptBlocks.push({
              type: 'tool_result',
              tool_use_id: missingId,
              content: '[compacted tool output omitted]',
            });
            fixes += 1;
          }
          pendingAnthropicUseIds = new Set();
        }
        if (keptBlocks.length > 0) {
          clean.push({ ...msg, content: keptBlocks });
        }
        continue;
      }

      if (pendingAnthropicUseIds.size > 0) {
        flushMissingAnthropicStubs();
      }

      clean.push(msg);

      if (role === 'assistant' && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
        for (const tc of msg.tool_calls) {
          if (tc?.id) pendingOpenAICallIds.add(String(tc.id));
        }
      }
      if (role === 'assistant' && Array.isArray(msg.content)) {
        for (const block of msg.content) {
          if (block && block.type === 'tool_use' && block.id) {
            pendingAnthropicUseIds.add(String(block.id));
          }
        }
      }
    }

    flushMissingOpenAIStubs();
    flushMissingAnthropicStubs();
    payload.messages = clean;
  }

  return fixes;
}

function foldToolOutputsInGroup(group, protocol, { foldThresholdChars, headChars, tailChars, touchedFiles }) {
  let count = 0;
  for (const entry of group) {
    if (!entry || typeof entry !== 'object') continue;
    if (protocol === 'openai-responses') {
      if (entry.type === 'function_call_output' && typeof entry.output === 'string') {
        extractTouchedFilesFromObject(entry.output, touchedFiles);
        const res = foldLongString(entry.output, headChars, tailChars, foldThresholdChars);
        if (res.folded) {
          entry.output = res.text;
          count += 1;
        }
      }
      continue;
    }
    const role = String(entry.role || '').toLowerCase();
    if (role === 'tool' && typeof entry.content === 'string') {
      extractTouchedFilesFromObject(entry.content, touchedFiles);
      const res = foldLongString(entry.content, headChars, tailChars, foldThresholdChars);
      if (res.folded) {
        entry.content = res.text;
        count += 1;
      }
    } else if (role === 'user' && Array.isArray(entry.content)) {
      for (const block of entry.content) {
        if (block && block.type === 'tool_result') {
          if (typeof block.content === 'string') {
            extractTouchedFilesFromObject(block.content, touchedFiles);
            const res = foldLongString(block.content, headChars, tailChars, foldThresholdChars);
            if (res.folded) {
              block.content = res.text;
              count += 1;
            }
          } else if (Array.isArray(block.content)) {
            for (const sub of block.content) {
              if (sub && typeof sub.text === 'string') {
                extractTouchedFilesFromObject(sub.text, touchedFiles);
                const res = foldLongString(sub.text, headChars, tailChars, foldThresholdChars);
                if (res.folded) {
                  sub.text = res.text;
                  count += 1;
                }
              }
            }
          }
        }
      }
    }
  }
  return count;
}

/**
 * 3-Stage Pair-Aware Context Compaction:
 *  Stage 1: Fold historical tool_result / role:tool / function_call_output > 1600 chars (head 600 + tail 600)
 *           preserving system prompt and last 2 atomic turn groups.
 *  Stage 2: If still above 70% of targetBudgetTokens (or reactive forcePrune), walk back from tail keeping
 *           newest complete atomic turn groups + initial goal + compact touched-file checkpoint.
 *  Stage 1b (reactive fallback): If reactive forcePrune produced zero savings in Stages 1 & 2 (e.g., short
 *           1-3 turn conversation whose oversized tool output sits inside the protected tail), fold oversized
 *           tool outputs inside tail groups (head 400 + tail 400) while preserving tool pairing.
 *  Stage 3: Pre-send sanitizeToolPairing() + downgrade forced tool_choice -> "auto".
 */
function compactContextPayload(body, {
  protocol = 'openai-chat',
  targetBudgetTokens = 24000,
  keepTailGroups = 2,
  foldThresholdChars = 1600,
  forcePrune = false,
} = {}) {
  const clone = deepClone(body) || {};
  const beforeTokens = estimatePayloadTokens(clone);
  const budget = Math.max(1024, Number(targetBudgetTokens) || 24000);
  const baseTarget = Math.round(budget * 0.7);
  const targetAfterPrune = forcePrune
    ? Math.min(baseTarget, Math.max(256, Math.round(beforeTokens * 0.55)))
    : baseTarget;
  const stagesApplied = [];
  let foldedOutputs = 0;
  let prunedGroups = 0;
  const touchedFiles = new Set();

  if (protocol === 'openai-responses' && Array.isArray(clone.input)) {
    const groups = groupResponsesInputAtomically(clone.input);
    const tailKeep = Math.max(1, Math.min(keepTailGroups, groups.length));
    const protectedStart = Math.max(0, groups.length - tailKeep);

    // Stage 1: Fold old function_call_output > foldThresholdChars
    for (let g = 0; g < protectedStart; g += 1) {
      foldedOutputs += foldToolOutputsInGroup(groups[g], protocol, {
        foldThresholdChars,
        headChars: 600,
        tailChars: 600,
        touchedFiles,
      });
    }
    if (foldedOutputs > 0) stagesApplied.push('stage1_fold_tool_outputs');
    clone.input = groups.flat();

    // Stage 2: Pair-aware atomic middle pruning if still over budget or reactive forcePrune
    const afterStage1Tokens = estimatePayloadTokens(clone);
    if ((afterStage1Tokens > targetAfterPrune || (forcePrune && foldedOutputs === 0)) && groups.length > tailKeep + 1) {
      const headGroup = groups[0];
      const tailGroups = [];
      let usedTok = estimatePayloadTokens(headGroup);
      for (let g = groups.length - 1; g >= 1; g -= 1) {
        const gTok = estimatePayloadTokens(groups[g]);
        if (tailGroups.length < tailKeep || usedTok + gTok <= targetAfterPrune) {
          tailGroups.unshift(groups[g]);
          usedTok += gTok;
        } else {
          prunedGroups += 1;
          extractTouchedFilesFromObject(groups[g], touchedFiles);
        }
      }
      if (prunedGroups > 0) {
        const filesSummary = touchedFiles.size > 0
          ? ` Touched files: ${[...touchedFiles].slice(0, 12).join(', ')}.`
          : '';
        const checkpoint = {
          role: 'user',
          content: `[Context Checkpoint] Compacted ${prunedGroups} earlier turn group(s) to fit context window.${filesSummary}`,
        };
        clone.input = [...headGroup, checkpoint, ...tailGroups.flat()];
        stagesApplied.push('stage2_atomic_middle_prune');
      }
    }

    // Reactive Stage 1b fallback: short conversation whose oversized tool output sits in tail groups
    if (forcePrune && foldedOutputs === 0 && prunedGroups === 0) {
      let tailFolded = 0;
      for (let g = protectedStart; g < groups.length; g += 1) {
        tailFolded += foldToolOutputsInGroup(groups[g], protocol, {
          foldThresholdChars,
          headChars: 400,
          tailChars: 400,
          touchedFiles,
        });
      }
      if (tailFolded > 0) {
        foldedOutputs += tailFolded;
        clone.input = groups.flat();
        stagesApplied.push('stage1b_fold_tail_tool_outputs');
      }
    }
  } else if (Array.isArray(clone.messages)) {
    const sysPrefix = [];
    const rest = [];
    let leadingSys = true;
    for (const msg of clone.messages) {
      const role = String(msg?.role || '').toLowerCase();
      if (leadingSys && (role === 'system' || role === 'developer')) {
        sysPrefix.push(msg);
      } else {
        leadingSys = false;
        rest.push(msg);
      }
    }

    const groups = groupChatMessagesAtomically(rest);
    const tailKeep = Math.max(1, Math.min(keepTailGroups, groups.length));
    const protectedStart = Math.max(0, groups.length - tailKeep);

    // Stage 1: Fold old tool_result / role:tool > foldThresholdChars
    for (let g = 0; g < protectedStart; g += 1) {
      foldedOutputs += foldToolOutputsInGroup(groups[g], protocol, {
        foldThresholdChars,
        headChars: 600,
        tailChars: 600,
        touchedFiles,
      });
    }
    if (foldedOutputs > 0) stagesApplied.push('stage1_fold_tool_outputs');
    clone.messages = [...sysPrefix, ...groups.flat()];

    // Stage 2: Pair-aware atomic middle pruning
    const afterStage1Tokens = estimatePayloadTokens(clone);
    if ((afterStage1Tokens > targetAfterPrune || (forcePrune && foldedOutputs === 0)) && groups.length > tailKeep + 1) {
      const headGroup = groups[0];
      const tailGroups = [];
      let usedTok = estimatePayloadTokens(sysPrefix) + estimatePayloadTokens(headGroup);
      for (let g = groups.length - 1; g >= 1; g -= 1) {
        const gTok = estimatePayloadTokens(groups[g]);
        if (tailGroups.length < tailKeep || usedTok + gTok <= targetAfterPrune) {
          tailGroups.unshift(groups[g]);
          usedTok += gTok;
        } else {
          prunedGroups += 1;
          extractTouchedFilesFromObject(groups[g], touchedFiles);
        }
      }
      if (prunedGroups > 0) {
        const filesSummary = touchedFiles.size > 0
          ? ` Touched files: ${[...touchedFiles].slice(0, 12).join(', ')}.`
          : '';
        const checkpoint = {
          role: 'user',
          content: `[Context Checkpoint] Compacted ${prunedGroups} earlier turn group(s) to fit context window.${filesSummary}`,
        };
        clone.messages = [...sysPrefix, ...headGroup, checkpoint, ...tailGroups.flat()];
        stagesApplied.push('stage2_atomic_middle_prune');
      }
    }

    // Reactive Stage 1b fallback: short conversation whose oversized tool output sits in tail groups
    if (forcePrune && foldedOutputs === 0 && prunedGroups === 0) {
      let tailFolded = 0;
      for (let g = protectedStart; g < groups.length; g += 1) {
        tailFolded += foldToolOutputsInGroup(groups[g], protocol, {
          foldThresholdChars,
          headChars: 400,
          tailChars: 400,
          touchedFiles,
        });
      }
      if (tailFolded > 0) {
        foldedOutputs += tailFolded;
        clone.messages = [...sysPrefix, ...groups.flat()];
        stagesApplied.push('stage1b_fold_tail_tool_outputs');
      }
    }
  }

  // Stage 3: Pre-send orphan tool sanitizer + forced tool_choice downgrade
  const pairingFixes = sanitizeToolPairing(clone, protocol);
  if (pairingFixes > 0) stagesApplied.push('stage3_sanitize_tool_pairing');

  // Anthropic /v1/messages strictly requires alternating user/assistant roles -> coalesce any adjacent same-role turns
  if (protocol === 'anthropic-messages' && Array.isArray(clone.messages)) {
    clone.messages = coalesceSameRoleMessages(clone.messages);
  }

  const afterTokens = estimatePayloadTokens(clone);
  const compacted = stagesApplied.length > 0 && (afterTokens < beforeTokens || pairingFixes > 0);
  return {
    payload: clone,
    compacted,
    beforeTokens,
    afterTokens,
    savedTokens: Math.max(0, beforeTokens - afterTokens),
    foldedOutputs,
    prunedGroups,
    pairingFixes,
    touchedFiles: [...touchedFiles].slice(0, 12),
    stagesApplied,
  };
}

// --- 12-Byte O(1) Multimodal Vision/PDF MIME Sniffer & Cross-Provider Normalization ---

const ANTHROPIC_UNWRAP_TEXT_MIMES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/html',
]);

const MIME_EXT_SPECS = Object.freeze({
  'application/pdf': Object.freeze({ ext: '.pdf', accepted: ['.pdf'] }),
  'image/png': Object.freeze({ ext: '.png', accepted: ['.png'] }),
  'image/jpeg': Object.freeze({ ext: '.jpg', accepted: ['.jpg', '.jpeg'] }),
  'image/gif': Object.freeze({ ext: '.gif', accepted: ['.gif'] }),
  'image/webp': Object.freeze({ ext: '.webp', accepted: ['.webp'] }),
  'text/plain': Object.freeze({ ext: '.txt', accepted: ['.txt', '.log'] }),
  'text/markdown': Object.freeze({ ext: '.md', accepted: ['.md', '.markdown'] }),
  'text/csv': Object.freeze({ ext: '.csv', accepted: ['.csv'] }),
  'text/html': Object.freeze({ ext: '.html', accepted: ['.html', '.htm'] }),
});

function sanitizeMimeType(raw) {
  if (typeof raw !== 'string') return '';
  const base = raw.split(';')[0].trim().toLowerCase();
  if (base === 'image/jpg') return 'image/jpeg';
  return base;
}

function approxBase64Bytes(b64) {
  if (typeof b64 !== 'string' || !b64) return 0;
  let len = b64.length;
  let pad = 0;
  if (len >= 1 && b64[len - 1] === '=') pad += 1;
  if (len >= 2 && b64[len - 2] === '=') pad += 1;
  return Math.max(0, Math.floor((len * 3) / 4) - pad);
}

/**
 * 12-Byte O(1) Magic-Byte MIME Sniffer:
 * Reads ONLY the first 16 non-whitespace base64 characters (<=12 bytes) without decoding the full blob.
 * Recognizes: image/png, image/jpeg, image/gif, image/webp, application/pdf.
 */
function detectMediaTypeFromBase64(b64) {
  if (typeof b64 !== 'string' || !b64) return null;
  let start = 0;
  // Strip optional data:<mime>;base64, prefix in O(1)
  if (/^data:/i.test(b64.slice(0, 5))) {
    const commaIdx = b64.indexOf(',');
    if (commaIdx !== -1 && commaIdx <= 160) {
      start = commaIdx + 1;
    }
  }

  let prefix = '';
  const scanLimit = Math.min(b64.length, start + 128);
  for (let i = start; i < scanLimit && prefix.length < 16; i += 1) {
    const ch = b64[i];
    if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t') continue;
    prefix += ch;
  }
  if (prefix.length < 4 || !/^[A-Za-z0-9+/=_-]+$/.test(prefix)) {
    return null;
  }

  const stdPrefix = prefix.replace(/-/g, '+').replace(/_/g, '/');
  let buf;
  try {
    buf = Buffer.from(stdPrefix, 'base64');
  } catch {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: GIF87a / GIF89a
  if (
    buf.length >= 6 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return 'image/gif';
  }
  // WEBP: RIFF....WEBP (12 bytes)
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  // PDF: %PDF-
  if (
    buf.length >= 5 &&
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return 'application/pdf';
  }
  return null;
}

function parseBase64DataUrl(str) {
  if (typeof str !== 'string' || str.length < 13) return null;
  if (!/^data:/i.test(str.slice(0, 5))) return null;
  const commaIdx = str.indexOf(',');
  if (commaIdx === -1 || commaIdx > 160) return null;
  const header = str.slice(5, commaIdx);
  if (!/(?:^|;)\s*base64(?:\s*$|;)/i.test(header)) return null;
  const rawMime = header.replace(/;\s*base64/gi, '').trim();
  const cleanMime = sanitizeMimeType(rawMime);
  const rawB64 = str.slice(commaIdx + 1);
  const hadWhitespace = /\s/.test(rawB64);
  const cleanB64 = hadWhitespace ? rawB64.replace(/\s+/g, '') : rawB64;
  return {
    rawMime,
    cleanMime,
    cleanB64,
    hadParamOrCase: rawMime !== cleanMime,
    hadWhitespace,
  };
}

function normalizeDataUrlString(urlStr, repairs, changes) {
  const parsed = parseBase64DataUrl(urlStr);
  if (!parsed) {
    return { url: urlStr, changed: false, mime: '', detected: null, approxBytes: 0 };
  }
  const detected = detectMediaTypeFromBase64(parsed.cleanB64);
  const effectiveMime = detected || parsed.cleanMime || 'application/octet-stream';
  const approxBytes = approxBase64Bytes(parsed.cleanB64);
  const mimeMismatch = Boolean(detected && detected !== parsed.cleanMime);
  const changed = mimeMismatch || parsed.hadParamOrCase || parsed.hadWhitespace;
  if (changed) {
    repairs.push({
      mediaType: parsed.cleanMime || 'unknown',
      detectedType: effectiveMime,
      approxBytes,
      action: mimeMismatch ? 'fix_data_url_mime' : 'clean_data_url_encoding',
    });
    changes.push(mimeMismatch ? `fix_mime:${parsed.cleanMime || 'unknown'}->${effectiveMime}` : 'clean_data_url');
  }
  return {
    url: changed ? `data:${effectiveMime};base64,${parsed.cleanB64}` : urlStr,
    changed,
    mime: effectiveMime,
    detected,
    approxBytes,
    cleanB64: parsed.cleanB64,
  };
}

function enforceFilenameForMime(filename, mime) {
  const spec = MIME_EXT_SPECS[mime] || null;
  const rawName = typeof filename === 'string' ? filename.trim() : '';
  if (!rawName) {
    const stem = mime && mime.startsWith('image/') ? 'image' : 'document';
    return { filename: `${stem}${spec ? spec.ext : '.bin'}`, changed: true };
  }
  if (!spec) {
    return { filename: rawName, changed: false };
  }
  const dotIdx = rawName.lastIndexOf('.');
  const curExt = dotIdx > 0 ? rawName.slice(dotIdx).toLowerCase() : '';
  if (curExt && spec.accepted.includes(curExt)) {
    return { filename: rawName, changed: false };
  }
  if (dotIdx > 0 && /^[.][a-z0-9]{1,8}$/.test(curExt)) {
    return { filename: `${rawName.slice(0, dotIdx)}${spec.ext}`, changed: true };
  }
  return { filename: `${rawName}${spec.ext}`, changed: true };
}

function hasMultimodalCandidate(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (Array.isArray(payload.contents)) {
    for (const c of payload.contents) {
      if (!Array.isArray(c?.parts)) continue;
      for (const p of c.parts) {
        if (p && typeof p === 'object' && (p.inlineData || p.inline_data || p.fileData || p.file_data)) {
          return true;
        }
      }
    }
  }
  const checkBlocks = (blocks) => {
    if (!Array.isArray(blocks)) return false;
    for (const b of blocks) {
      if (!b || typeof b !== 'object') continue;
      const t = String(b.type || '').toLowerCase();
      if (t === 'image' || t === 'image_url' || t === 'input_image' || t === 'document' || t === 'file' || t === 'input_file') {
        return true;
      }
      if (b.source || b.file_data || b.file || b.image_url) return true;
      if (t === 'tool_result' && Array.isArray(b.content) && checkBlocks(b.content)) return true;
    }
    return false;
  };
  if (Array.isArray(payload.messages)) {
    for (const m of payload.messages) {
      if (m && Array.isArray(m.content) && checkBlocks(m.content)) return true;
    }
  }
  if (Array.isArray(payload.input)) {
    for (const item of payload.input) {
      if (!item || typeof item !== 'object') continue;
      const t = String(item.type || '').toLowerCase();
      if (t === 'image' || t === 'image_url' || t === 'input_image' || t === 'document' || t === 'file' || t === 'input_file') {
        return true;
      }
      if (Array.isArray(item.content) && checkBlocks(item.content)) return true;
    }
  }
  return false;
}

function normalizeOpenAiFileBlock(block, targetProtocol, repairs, changes) {
  const isNested = block.type === 'file' && block.file && typeof block.file === 'object';
  const fileObj = isNested ? block.file : block;
  if (typeof fileObj.file_data !== 'string' || !fileObj.file_data) {
    return block;
  }

  let fileData = fileObj.file_data;
  let effectiveMime = '';
  let approxBytes = 0;
  const parsed = parseBase64DataUrl(fileData);
  if (parsed) {
    const res = normalizeDataUrlString(fileData, repairs, changes);
    fileData = res.url;
    effectiveMime = res.mime;
    approxBytes = res.approxBytes;
  } else {
    const hadWs = /\s/.test(fileData);
    const cleanB64 = hadWs ? fileData.replace(/\s+/g, '') : fileData;
    const detected = detectMediaTypeFromBase64(cleanB64);
    effectiveMime = detected || '';
    approxBytes = approxBase64Bytes(cleanB64);
    if (hadWs) {
      fileData = cleanB64;
      repairs.push({
        mediaType: effectiveMime || 'application/octet-stream',
        detectedType: effectiveMime || 'application/octet-stream',
        approxBytes,
        action: 'strip_base64_whitespace',
      });
      changes.push('strip_file_data_whitespace');
    }
  }

  const origFilename = fileObj.filename;
  const fnRes = enforceFilenameForMime(origFilename, effectiveMime);
  if (fnRes.changed) {
    repairs.push({
      mediaType: effectiveMime || 'application/octet-stream',
      detectedType: effectiveMime || 'application/octet-stream',
      approxBytes,
      action: origFilename ? 'fix_file_extension' : 'synthesize_filename',
    });
    changes.push(origFilename ? 'fix_file_data_extension' : 'synthesize_file_data_filename');
  }

  if (targetProtocol === 'openai-responses') {
    const converted = block.type !== 'input_file';
    if (converted) changes.push('convert_file_to_input_file');
    return {
      type: 'input_file',
      filename: fnRes.filename,
      file_data: fileData,
      ...(fileObj.file_id ? { file_id: fileObj.file_id } : {}),
    };
  }

  const converted = block.type !== 'file' || !isNested;
  if (converted) changes.push('convert_input_file_to_file');
  return {
    type: 'file',
    file: {
      ...(isNested ? fileObj : {}),
      filename: fnRes.filename,
      file_data: fileData,
    },
  };
}

function normalizeAnthropicContentList(blocks, repairs, changes) {
  if (!Array.isArray(blocks)) return blocks;
  return blocks.map((block) => {
    if (!block || typeof block !== 'object') return block;

    if (block.type === 'tool_result' && Array.isArray(block.content)) {
      block.content = normalizeAnthropicContentList(block.content, repairs, changes);
      return block;
    }

    // Convert OpenAI image_url / input_image blocks into native Anthropic image blocks
    if (block.type === 'image_url' || block.type === 'input_image') {
      const rawUrl = typeof block.image_url === 'string'
        ? block.image_url
        : (block.image_url?.url || block.url || '');
      if (typeof rawUrl === 'string' && rawUrl) {
        const parsed = parseBase64DataUrl(rawUrl);
        if (parsed) {
          const detected = detectMediaTypeFromBase64(parsed.cleanB64);
          const effectiveMime = detected || parsed.cleanMime || 'image/png';
          const approxBytes = approxBase64Bytes(parsed.cleanB64);
          repairs.push({
            mediaType: parsed.cleanMime || 'unknown',
            detectedType: effectiveMime,
            approxBytes,
            action: 'convert_openai_image_to_anthropic',
          });
          changes.push('convert_image_to_anthropic');
          return {
            type: 'image',
            source: {
              type: 'base64',
              media_type: effectiveMime,
              data: parsed.cleanB64,
            },
          };
        }
        changes.push('convert_image_url_to_anthropic');
        return {
          type: 'image',
          source: { type: 'url', url: rawUrl },
        };
      }
      return block;
    }

    if ((block.type === 'image' || block.type === 'document') && block.source && typeof block.source === 'object') {
      const src = block.source;

      // Handle data:<mime>;base64,... inside source.data OR source.url
      const dataStr = typeof src.data === 'string' ? src.data : '';
      const urlStr = typeof src.url === 'string' ? src.url : '';
      const parsedFromData = parseBase64DataUrl(dataStr);
      const parsedFromUrl = !parsedFromData && src.type === 'url' ? parseBase64DataUrl(urlStr) : null;
      const parsedDataUrl = parsedFromData || parsedFromUrl;

      if (parsedDataUrl) {
        const origMime = sanitizeMimeType(src.media_type || parsedDataUrl.cleanMime) || 'unknown';
        const cleanDeclared = sanitizeMimeType(src.media_type || parsedDataUrl.cleanMime);
        const detected = detectMediaTypeFromBase64(parsedDataUrl.cleanB64);
        const approxBytes = approxBase64Bytes(parsedDataUrl.cleanB64);

        // Auto-unwrap base64 UTF-8 text documents into native Anthropic text source blocks
        if (
          block.type === 'document' &&
          !detected &&
          ANTHROPIC_UNWRAP_TEXT_MIMES.has(cleanDeclared) &&
          approxBytes <= 2 * 1024 * 1024
        ) {
          const decoded = Buffer.from(parsedDataUrl.cleanB64, 'base64').toString('utf8');
          block.source = {
            type: 'text',
            media_type: 'text/plain',
            data: decoded,
          };
          repairs.push({
            mediaType: origMime,
            detectedType: 'text/plain',
            approxBytes,
            action: 'unwrap_anthropic_text_document',
          });
          changes.push(`unwrap_anthropic_text_doc:${cleanDeclared}`);
          return block;
        }

        const effectiveMime = detected || cleanDeclared || 'application/octet-stream';
        block.source = {
          type: 'base64',
          media_type: effectiveMime,
          data: parsedDataUrl.cleanB64,
        };
        repairs.push({
          mediaType: origMime,
          detectedType: effectiveMime,
          approxBytes,
          action: parsedFromData ? 'strip_anthropic_data_url_prefix' : 'convert_data_url_to_base64',
        });
        changes.push('strip_anthropic_data_url_prefix');
        return block;
      }

      if (src.type === 'base64' && typeof src.data === 'string') {
        const origMimeRaw = String(src.media_type || '');
        const cleanDeclared = sanitizeMimeType(origMimeRaw);
        const hadWs = /\s/.test(src.data);
        const cleanB64 = hadWs ? src.data.replace(/\s+/g, '') : src.data;
        const detected = detectMediaTypeFromBase64(cleanB64);
        const approxBytes = approxBase64Bytes(cleanB64);

        // Auto-unwrap base64 UTF-8 text documents into native Anthropic text source blocks
        if (
          block.type === 'document' &&
          !detected &&
          ANTHROPIC_UNWRAP_TEXT_MIMES.has(cleanDeclared) &&
          approxBytes <= 2 * 1024 * 1024
        ) {
          const decoded = Buffer.from(cleanB64, 'base64').toString('utf8');
          block.source = {
            type: 'text',
            media_type: 'text/plain',
            data: decoded,
          };
          repairs.push({
            mediaType: origMimeRaw || cleanDeclared,
            detectedType: 'text/plain',
            approxBytes,
            action: 'unwrap_anthropic_text_document',
          });
          changes.push(`unwrap_anthropic_text_doc:${cleanDeclared}`);
          return block;
        }

        const effectiveMime = detected || cleanDeclared;
        const mimeMismatch = Boolean(detected && detected !== cleanDeclared);
        const mimeCleaned = Boolean(origMimeRaw && origMimeRaw !== effectiveMime);

        if (hadWs) src.data = cleanB64;
        if (effectiveMime && (mimeMismatch || mimeCleaned)) {
          src.media_type = effectiveMime;
        }
        if (hadWs || mimeMismatch || mimeCleaned) {
          repairs.push({
            mediaType: cleanDeclared || 'unknown',
            detectedType: effectiveMime || 'unknown',
            approxBytes,
            action: mimeMismatch ? 'fix_anthropic_media_type' : 'clean_anthropic_base64',
          });
          changes.push(mimeMismatch ? `fix_mime:${cleanDeclared || 'unknown'}->${effectiveMime}` : 'clean_anthropic_media');
        }
      }
    }

    return block;
  });
}

function normalizeOpenAiContentList(blocks, targetProtocol, repairs, changes) {
  if (!Array.isArray(blocks)) return blocks;
  return blocks.map((part) => {
    if (!part || typeof part !== 'object') return part;

    if (targetProtocol === 'openai-responses') {
      // Convert Chat nested image_url: { url } -> Responses flat input_image: { type: 'input_image', image_url: url }
      if (part.type === 'image_url') {
        const rawUrl = typeof part.image_url === 'string'
          ? part.image_url
          : (part.image_url?.url || part.url || '');
        const detail = typeof part.image_url === 'object' ? part.image_url?.detail : part.detail;
        const res = normalizeDataUrlString(rawUrl, repairs, changes);
        changes.push('convert_chat_image_url_to_responses_input_image');
        if (!res.changed) {
          repairs.push({
            mediaType: res.mime || 'image/*',
            detectedType: res.detected || res.mime || 'image/*',
            approxBytes: res.approxBytes,
            action: 'convert_chat_image_url_to_responses_input_image',
          });
        }
        return {
          type: 'input_image',
          image_url: res.url,
          ...(detail ? { detail } : {}),
        };
      }
      if (part.type === 'input_image') {
        if (part.image_url && typeof part.image_url === 'object' && typeof part.image_url.url === 'string') {
          const detail = part.image_url.detail || part.detail;
          const res = normalizeDataUrlString(part.image_url.url, repairs, changes);
          changes.push('flatten_responses_input_image');
          if (!res.changed) {
            repairs.push({
              mediaType: res.mime || 'image/*',
              detectedType: res.detected || res.mime || 'image/*',
              approxBytes: res.approxBytes,
              action: 'flatten_responses_input_image',
            });
          }
          return {
            type: 'input_image',
            image_url: res.url,
            ...(detail ? { detail } : {}),
          };
        }
        const rawUrl = typeof part.image_url === 'string' ? part.image_url : (typeof part.url === 'string' ? part.url : '');
        if (rawUrl) {
          const res = normalizeDataUrlString(rawUrl, repairs, changes);
          if (res.changed || typeof part.image_url !== 'string') {
            return {
              type: 'input_image',
              image_url: res.url,
              ...(part.detail ? { detail: part.detail } : {}),
            };
          }
        }
        return part;
      }
      if (part.type === 'file' || part.type === 'input_file') {
        return normalizeOpenAiFileBlock(part, 'openai-responses', repairs, changes);
      }
      return part;
    }

    // Target: openai-chat
    if (part.type === 'input_image') {
      const rawUrl = typeof part.image_url === 'string'
        ? part.image_url
        : (part.image_url?.url || part.url || '');
      const detail = part.detail || (typeof part.image_url === 'object' ? part.image_url?.detail : undefined);
      const res = normalizeDataUrlString(rawUrl, repairs, changes);
      changes.push('convert_responses_input_image_to_chat_image_url');
      if (!res.changed) {
        repairs.push({
          mediaType: res.mime || 'image/*',
          detectedType: res.detected || res.mime || 'image/*',
          approxBytes: res.approxBytes,
          action: 'convert_responses_input_image_to_chat_image_url',
        });
      }
      return {
        type: 'image_url',
        image_url: {
          url: res.url,
          ...(detail ? { detail } : {}),
        },
      };
    }
    if (part.type === 'image_url') {
      if (typeof part.image_url === 'string') {
        const res = normalizeDataUrlString(part.image_url, repairs, changes);
        changes.push('wrap_chat_image_url_object');
        if (!res.changed) {
          repairs.push({
            mediaType: res.mime || 'image/*',
            detectedType: res.detected || res.mime || 'image/*',
            approxBytes: res.approxBytes,
            action: 'wrap_chat_image_url_object',
          });
        }
        return {
          type: 'image_url',
          image_url: {
            url: res.url,
            ...(part.detail ? { detail: part.detail } : {}),
          },
        };
      }
      if (part.image_url && typeof part.image_url === 'object' && typeof part.image_url.url === 'string') {
        const res = normalizeDataUrlString(part.image_url.url, repairs, changes);
        if (res.changed) {
          part.image_url.url = res.url;
        }
      }
      return part;
    }
    if (part.type === 'file' || part.type === 'input_file') {
      return normalizeOpenAiFileBlock(part, 'openai-chat', repairs, changes);
    }
    return part;
  });
}

function normalizeGeminiContents(contents, repairs, changes) {
  if (!Array.isArray(contents)) return;
  for (const content of contents) {
    if (!content || !Array.isArray(content.parts)) continue;
    for (const part of content.parts) {
      if (!part || typeof part !== 'object') continue;
      const inline = part.inlineData || part.inline_data;
      if (inline && typeof inline === 'object' && typeof inline.data === 'string') {
        const mimeKey = Object.prototype.hasOwnProperty.call(inline, 'mime_type') ? 'mime_type' : 'mimeType';
        const origMimeRaw = String(inline[mimeKey] || '');
        const parsedDataUrl = parseBase64DataUrl(inline.data);
        const cleanB64 = parsedDataUrl
          ? parsedDataUrl.cleanB64
          : (/\s/.test(inline.data) ? inline.data.replace(/\s+/g, '') : inline.data);
        const cleanDeclared = sanitizeMimeType(origMimeRaw || parsedDataUrl?.cleanMime || '');
        const detected = detectMediaTypeFromBase64(cleanB64);
        const effectiveMime = detected || cleanDeclared;
        const approxBytes = approxBase64Bytes(cleanB64);
        const hadDataChanged = cleanB64 !== inline.data;
        const mimeMismatch = Boolean(detected && detected !== cleanDeclared);
        const mimeCleaned = Boolean(origMimeRaw && effectiveMime && origMimeRaw !== effectiveMime);

        if (hadDataChanged) inline.data = cleanB64;
        if (effectiveMime && (mimeMismatch || mimeCleaned || !origMimeRaw)) {
          inline[mimeKey] = effectiveMime;
        }
        if (hadDataChanged || mimeMismatch || mimeCleaned || (!origMimeRaw && Boolean(effectiveMime))) {
          repairs.push({
            mediaType: cleanDeclared || 'unknown',
            detectedType: effectiveMime || 'unknown',
            approxBytes,
            action: mimeMismatch ? 'fix_gemini_inline_mime' : 'clean_gemini_inline_data',
          });
          changes.push(mimeMismatch ? `fix_gemini_mime:${cleanDeclared || 'unknown'}->${effectiveMime}` : 'clean_gemini_inline');
        }
      }

      // Gemini fileData / file_data: NEVER fabricate application/pdf when caller omitted mimeType!
      const fileData = part.fileData || part.file_data;
      if (fileData && typeof fileData === 'object') {
        const mimeKey = Object.prototype.hasOwnProperty.call(fileData, 'mime_type')
          ? 'mime_type'
          : (Object.prototype.hasOwnProperty.call(fileData, 'mimeType') ? 'mimeType' : '');
        if (mimeKey && typeof fileData[mimeKey] === 'string' && fileData[mimeKey]) {
          const orig = fileData[mimeKey];
          const cleaned = sanitizeMimeType(orig);
          if (cleaned && cleaned !== orig) {
            fileData[mimeKey] = cleaned;
            repairs.push({
              mediaType: orig,
              detectedType: cleaned,
              approxBytes: 0,
              action: 'clean_gemini_file_data_mime_param',
            });
            changes.push('clean_gemini_file_data_mime');
          }
        }
      }
    }
  }
}

/**
 * Cross-Provider Multimodal Vision/PDF Normalization:
 * - Fixes mismatched media_type via 12-byte O(1) magic-byte sniffer (PNG/JPEG/GIF/WEBP/PDF)
 * - Strips data:<mime>;base64, prefix from Anthropic source.data & whitespace/newlines from base64
 * - Auto-unwraps base64 UTF-8 text documents (text/plain|markdown|csv|html) into native Anthropic text blocks
 * - Enforces OpenAI file_data mandatory filename + matching extension
 * - Converts OpenAI Chat image_url: { url } <-> Responses input_image: url
 * - Never fabricates application/pdf on Gemini fileData URIs when caller omitted mimeType
 * - Telemetry repairs array strictly omits raw base64 payloads
 */
function normalizeMultimodalPayload(payload, targetProtocol = 'openai-chat') {
  if (!payload || typeof payload !== 'object' || !hasMultimodalCandidate(payload)) {
    return {
      payload,
      normalized: false,
      repairs: [],
      changes: [],
      count: 0,
      totalApproxBytes: 0,
    };
  }

  const clone = deepClone(payload);
  const repairs = [];
  const changes = [];

  if (targetProtocol === 'anthropic-messages') {
    if (Array.isArray(clone.messages)) {
      for (const msg of clone.messages) {
        if (msg && Array.isArray(msg.content)) {
          msg.content = normalizeAnthropicContentList(msg.content, repairs, changes);
        }
      }
    }
  } else if (targetProtocol === 'google-gemini') {
    normalizeGeminiContents(clone.contents, repairs, changes);
  } else if (targetProtocol === 'openai-responses') {
    if (Array.isArray(clone.input)) {
      clone.input = clone.input.map((item) => {
        if (!item || typeof item !== 'object') return item;
        if (Array.isArray(item.content)) {
          item.content = normalizeOpenAiContentList(item.content, 'openai-responses', repairs, changes);
          return item;
        }
        return normalizeOpenAiContentList([item], 'openai-responses', repairs, changes)[0];
      });
    }
    if (Array.isArray(clone.messages)) {
      for (const msg of clone.messages) {
        if (msg && Array.isArray(msg.content)) {
          msg.content = normalizeOpenAiContentList(msg.content, 'openai-responses', repairs, changes);
        }
      }
    }
  } else {
    // Default: openai-chat
    if (Array.isArray(clone.messages)) {
      for (const msg of clone.messages) {
        if (msg && Array.isArray(msg.content)) {
          msg.content = normalizeOpenAiContentList(msg.content, 'openai-chat', repairs, changes);
        }
      }
    }
  }

  const totalApproxBytes = repairs.reduce((acc, r) => acc + (Number(r.approxBytes) || 0), 0);
  return {
    payload: repairs.length > 0 || changes.length > 0 ? clone : payload,
    normalized: repairs.length > 0 || changes.length > 0,
    repairs,
    changes,
    count: repairs.length,
    totalApproxBytes,
  };
}

// --- Deterministic Prefix-Cache-Safe MCP / Function Tool-Schema Minifier ---

const MINIFY_STRIP_KEYS = new Set([
  '$schema',
  '$id',
  '$comment',
  'readOnly',
  'writeOnly',
  'title',
  'examples',
  'example',
]);

function compactDescriptionText(raw, maxDescChars) {
  if (typeof raw !== 'string') return null;
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return null;
  if (collapsed.length <= maxDescChars) return collapsed;
  const cap = Math.max(16, maxDescChars - 3);
  return `${collapsed.slice(0, cap).trimEnd()}...`;
}

function minifyJsonSchemaNode(node, maxDescChars, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 24) return node;
  if (Array.isArray(node)) {
    return node.map((item) => minifyJsonSchemaNode(item, maxDescChars, depth + 1));
  }
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (MINIFY_STRIP_KEYS.has(k)) continue;
    if (k === 'additionalProperties' && v === true) continue;
    if (k === 'description') {
      const compact = compactDescriptionText(v, maxDescChars);
      if (compact !== null) out.description = compact;
      continue;
    }
    // Inside `properties`, every key is a parameter NAME (even if named "title" or "readOnly");
    // strictly preserve every key in exact insertion order and minify each property's schema value.
    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const nextProps = {};
      for (const [propName, propSchema] of Object.entries(v)) {
        nextProps[propName] = minifyJsonSchemaNode(propSchema, maxDescChars, depth + 1);
      }
      out.properties = nextProps;
      continue;
    }
    if (k === 'patternProperties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const nextPat = {};
      for (const [pat, patSchema] of Object.entries(v)) {
        nextPat[pat] = minifyJsonSchemaNode(patSchema, maxDescChars, depth + 1);
      }
      out.patternProperties = nextPat;
      continue;
    }
    if ((k === '$defs' || k === 'definitions') && v && typeof v === 'object' && !Array.isArray(v)) {
      const nextDefs = {};
      for (const [defName, defSchema] of Object.entries(v)) {
        nextDefs[defName] = minifyJsonSchemaNode(defSchema, maxDescChars, depth + 1);
      }
      out[k] = nextDefs;
      continue;
    }
    if (
      (k === 'items' || k === 'additionalProperties' || k === 'not') &&
      v &&
      typeof v === 'object'
    ) {
      out[k] = minifyJsonSchemaNode(v, maxDescChars, depth + 1);
      continue;
    }
    if ((k === 'anyOf' || k === 'oneOf' || k === 'allOf' || k === 'prefixItems') && Array.isArray(v)) {
      out[k] = v.map((sub) => minifyJsonSchemaNode(sub, maxDescChars, depth + 1));
      continue;
    }
    // Preserve all behavioral constraints verbatim (name, type, required, enum, const, format, default, cache_control, etc.)
    out[k] = v;
  }
  return out;
}

/**
 * Deterministic Prefix-Cache-Safe MCP Tool-Schema Minifier:
 * Pure function that never reorders tools, required[], enum[], or property keys so
 * prefix KV-cache hits remain byte-for-byte stable across multi-turn sessions.
 * Supports OpenAI Chat (tools[].function.parameters), Responses (tools[].parameters),
 * Anthropic (tools[].input_schema + cache_control), and Gemini (tools[].functionDeclarations[]).
 */
function minifyToolDefinitions(payload, options = {}) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.tools) || payload.tools.length === 0) {
    return {
      payload,
      minified: false,
      toolCount: 0,
      beforeBytes: 0,
      afterBytes: 0,
      bytesSaved: 0,
      tokensSavedEst: 0,
    };
  }

  const maxDescChars = normalizeToolSchemaMinifier(options).maxDescChars;
  let beforeBytes = 0;
  try {
    beforeBytes = Buffer.byteLength(JSON.stringify(payload.tools), 'utf8');
  } catch {
    return {
      payload,
      minified: false,
      toolCount: payload.tools.length,
      beforeBytes: 0,
      afterBytes: 0,
      bytesSaved: 0,
      tokensSavedEst: 0,
    };
  }

  const clone = deepClone(payload);
  let toolCount = 0;

  clone.tools = clone.tools.map((tool) => {
    if (!tool || typeof tool !== 'object') return tool;

    // Gemini functionDeclarations[]
    if (Array.isArray(tool.functionDeclarations)) {
      const nextDecls = tool.functionDeclarations.map((decl) => {
        if (!decl || typeof decl !== 'object') return decl;
        toolCount += 1;
        const copy = { ...decl };
        if (typeof copy.description === 'string') {
          const compact = compactDescriptionText(copy.description, maxDescChars);
          if (compact !== null) copy.description = compact;
          else delete copy.description;
        }
        if (copy.parameters && typeof copy.parameters === 'object') {
          copy.parameters = minifyJsonSchemaNode(copy.parameters, maxDescChars, 0);
        }
        return copy;
      });
      return { ...tool, functionDeclarations: nextDecls };
    }

    toolCount += 1;
    const copy = { ...tool };

    // OpenAI Chat: tools[].function.{description, parameters}
    if (copy.function && typeof copy.function === 'object') {
      const fn = { ...copy.function };
      if (typeof fn.description === 'string') {
        const compact = compactDescriptionText(fn.description, maxDescChars);
        if (compact !== null) fn.description = compact;
        else delete fn.description;
      }
      if (fn.parameters && typeof fn.parameters === 'object') {
        fn.parameters = minifyJsonSchemaNode(fn.parameters, maxDescChars, 0);
      }
      copy.function = fn;
      return copy;
    }

    // OpenAI Responses (parameters) & Anthropic (input_schema + cache_control preserved)
    if (typeof copy.description === 'string') {
      const compact = compactDescriptionText(copy.description, maxDescChars);
      if (compact !== null) copy.description = compact;
      else delete copy.description;
    }
    if (copy.parameters && typeof copy.parameters === 'object') {
      copy.parameters = minifyJsonSchemaNode(copy.parameters, maxDescChars, 0);
    }
    if (copy.input_schema && typeof copy.input_schema === 'object') {
      copy.input_schema = minifyJsonSchemaNode(copy.input_schema, maxDescChars, 0);
    }
    return copy;
  });

  const afterBytes = Buffer.byteLength(JSON.stringify(clone.tools), 'utf8');
  const bytesSaved = Math.max(0, beforeBytes - afterBytes);
  return {
    payload: bytesSaved > 0 ? clone : payload,
    minified: bytesSaved > 0,
    toolCount,
    beforeBytes,
    afterBytes,
    bytesSaved,
    tokensSavedEst: bytesSaved > 0 ? Math.max(1, Math.round(bytesSaved / 4)) : 0,
  };
}

module.exports = {
  MODEL_FAMILIES,
  STARVATION_CONCISE_NUDGE,
  THINKING_RUNAWAY_NUDGE,
  DEFAULT_TOOL_SCHEMA_MINIFIER,
  DEFAULT_REASONING_GUARD,
  normalizeToolSchemaMinifier,
  normalizeReasoningGuard,
  resolveModelCapabilities,
  clampAnthropicCacheControl,
  applyAnthropicAutoCacheBreakpoints,
  extractStructuredOutputSchema,
  computeSchemaDepth,
  normalizeStructuredOutputSchema,
  minifyToolDefinitions,
  detectMediaTypeFromBase64,
  normalizeMultimodalPayload,
  stripCacheControlRecursive,
  isEncryptedReasoningError,
  stripEncryptedReasoning,
  normalizeGeminiContentlessCandidate,
  normalizeRequestForModel,
  applyReasoningStarvationRecovery,
  applyThinkingRunawayRecovery,
  coalesceSameRoleMessages,
  sanitizeToolPairing,
  compactContextPayload,
};

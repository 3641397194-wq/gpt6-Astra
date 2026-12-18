'use strict';

const { StringDecoder } = require('node:string_decoder');

const EGRESS_MODES = Object.freeze({
  AUDIT: 'audit',
  REDACT: 'redact',
  BLOCK: 'block',
});

const DEFAULT_EGRESS_GUARD_OPTIONS = Object.freeze({
  enabled: false,
  mode: EGRESS_MODES.AUDIT,
  entropyThreshold: 4.2,
  reversibleUnmask: false,
});

const ALLOWLIST_PATTERN =
  /(?:fixture|example|dummy|placeholder|your[_-]?api[_-]?key|your[_-]?key|your[_-]?token|your[_-]?secret|test[_-]?key|test[_-]?token|test[_-]?secret|sample[_-]?key|fake[_-]?key|mock[_-]?key|redacted|changeme|replace[_-]?me|xxxx+|00000000|11111111|aaaaaaaa)/i;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALREADY_REDACTED_PATTERN = /^__CC_REDACTED_[A-Z0-9_]+__$/;

const DATA_URI_BINARY_PREFIX_RE = /^\s*data:(?:image|application\/pdf|audio|video)\/[a-z0-9.+-]+;base64,/i;

/**
 * 11 high-confidence outbound secret/PII detection rules (Gitleaks-inspired + Shannon entropy).
 * Ordered deliberately so specific prefixes (ANTHROPIC sk-ant-api03-) classify before generic OpenAI sk-*.
 */
const EGRESS_SECRET_RULES = Object.freeze([
  Object.freeze({
    id: 'pem_private_key',
    category: 'PEM',
    regex: /-----BEGIN\s+(?:[A-Z0-9 ]+\s+)?PRIVATE KEY-----[\s\S]{16,}?-----END\s+(?:[A-Z0-9 ]+\s+)?PRIVATE KEY-----/g,
    extractSecret: (m) => m[0],
    replaceMatch: (m, placeholder) => placeholder,
  }),
  Object.freeze({
    id: 'aws_access_key',
    category: 'AWS',
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    extractSecret: (m) => m[0],
    replaceMatch: (m, placeholder) => placeholder,
  }),
  Object.freeze({
    id: 'github_token',
    category: 'GITHUB',
    regex: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{22,})\b/g,
    extractSecret: (m) => m[0],
    replaceMatch: (m, placeholder) => placeholder,
  }),
  Object.freeze({
    id: 'anthropic_api_key',
    category: 'ANTHROPIC',
    regex: /\bsk-ant-api03-[A-Za-z0-9_-]{20,}\b/g,
    extractSecret: (m) => m[0],
    replaceMatch: (m, placeholder) => placeholder,
  }),
  Object.freeze({
    id: 'openai_api_key',
    category: 'OPENAI',
    regex: /\bsk-(?!ant-api03-)(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}\b/g,
    extractSecret: (m) => m[0],
    replaceMatch: (m, placeholder) => placeholder,
  }),
  Object.freeze({
    id: 'stripe_live_key',
    category: 'STRIPE',
    regex: /\b(?:sk_live_|rk_live_)[0-9A-Za-z]{16,}\b/g,
    extractSecret: (m) => m[0],
    replaceMatch: (m, placeholder) => placeholder,
  }),
  Object.freeze({
    id: 'slack_token',
    category: 'SLACK',
    regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
    extractSecret: (m) => m[0],
    replaceMatch: (m, placeholder) => placeholder,
  }),
  Object.freeze({
    id: 'google_api_key',
    category: 'GOOGLE',
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/g,
    extractSecret: (m) => m[0],
    replaceMatch: (m, placeholder) => placeholder,
  }),
  Object.freeze({
    id: 'database_uri_credentials',
    category: 'DB_URI',
    regex: /\b((?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|amqps):\/\/[^:\s/"'`<>]+:)([^@\s/"'`<>]{4,})(@[^\s/"'`<>]+)/gi,
    extractSecret: (m) => m[2],
    replaceMatch: (m, placeholder) => `${m[1]}${placeholder}${m[3]}`,
  }),
  Object.freeze({
    id: 'jwt_token',
    category: 'JWT',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    extractSecret: (m) => m[0],
    replaceMatch: (m, placeholder) => placeholder,
  }),
  Object.freeze({
    id: 'high_entropy_env_secret',
    category: 'ENV_SECRET',
    regex: /(\b(?:API_KEY|API_SECRET|SECRET_KEY|ACCESS_TOKEN|AUTH_TOKEN|PRIVATE_KEY|CLIENT_SECRET|DB_PASSWORD|DATABASE_PASSWORD|JWT_SECRET|SIGNING_SECRET|WEBHOOK_SECRET|ENCRYPTION_KEY|MASTER_KEY|APP_SECRET)\b\s*[:=]\s*(['"]?))([A-Za-z0-9+/_-]{16,128})(\2)/gi,
    requiresEntropy: true,
    extractSecret: (m) => m[3],
    replaceMatch: (m, placeholder) => `${m[1]}${placeholder}${m[4]}`,
  }),
]);

function computeShannonEntropy(str) {
  const input = String(str || '');
  if (!input.length) return 0;
  const counts = new Map();
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    counts.set(ch, (counts.get(ch) || 0) + 1);
  }
  let entropy = 0;
  const len = input.length;
  for (const count of counts.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return Math.round(entropy * 10000) / 10000;
}

function isAllowlistedSecret(value) {
  const raw = String(value || '').trim();
  if (!raw) return true;
  if (ALREADY_REDACTED_PATTERN.test(raw)) return true;
  if (UUID_PATTERN.test(raw)) return true;
  if (ALLOWLIST_PATTERN.test(raw)) return true;
  // Require minimum character diversity so trivial repeated padding is never flagged
  const uniq = new Set(raw).size;
  if (uniq <= 4) return true;
  return false;
}

function normalizeEgressGuardOptions(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_EGRESS_GUARD_OPTIONS };
  }
  const modeRaw = String(raw.mode || DEFAULT_EGRESS_GUARD_OPTIONS.mode).trim().toLowerCase();
  const mode = (
    modeRaw === EGRESS_MODES.AUDIT ||
    modeRaw === EGRESS_MODES.REDACT ||
    modeRaw === EGRESS_MODES.BLOCK
  )
    ? modeRaw
    : DEFAULT_EGRESS_GUARD_OPTIONS.mode;

  const entRaw = Number(raw.entropyThreshold);
  const entropyThreshold = Number.isFinite(entRaw)
    ? Math.round(Math.max(3.0, Math.min(6.0, entRaw)) * 100) / 100
    : DEFAULT_EGRESS_GUARD_OPTIONS.entropyThreshold;

  return {
    enabled: Boolean(raw.enabled),
    mode,
    entropyThreshold,
    reversibleUnmask: Boolean(raw.reversibleUnmask),
  };
}

function isBinaryMediaField(pathStr, valueStr) {
  if (typeof valueStr === 'string' && DATA_URI_BINARY_PREFIX_RE.test(valueStr)) {
    return true;
  }
  if (!pathStr) return false;
  return /(?:\.source\.data|\.inlineData\.data|\.inline_data\.data|\.image_url\.url)$/i.test(pathStr) &&
    typeof valueStr === 'string' &&
    valueStr.length > 64 &&
    /^[A-Za-z0-9+/=\s]+$/.test(valueStr.slice(0, 64));
}

function inspectAndGuardEgressPayload(payload, rawOptions = {}) {
  const opts = normalizeEgressGuardOptions(rawOptions);
  if (!payload || typeof payload !== 'object') {
    return {
      detected: false,
      mode: opts.mode,
      count: 0,
      redactedCount: 0,
      blocked: false,
      categories: [],
      fieldPaths: [],
      payload,
      unmaskMap: null,
    };
  }

  const doRedact = opts.mode === EGRESS_MODES.REDACT;
  const doUnmask = doRedact && Boolean(opts.reversibleUnmask);
  const secretToPlaceholder = new Map();
  const categoryCounts = new Map();
  const categoriesSet = new Set();
  const fieldPathsSet = new Set();
  const unmaskMap = doUnmask ? new Map() : null;

  let totalMatches = 0;
  let redactedMatches = 0;

  const getOrCreatePlaceholder = (category, secretValue) => {
    if (secretToPlaceholder.has(secretValue)) {
      return secretToPlaceholder.get(secretValue);
    }
    const nextIdx = (categoryCounts.get(category) || 0) + 1;
    categoryCounts.set(category, nextIdx);
    const placeholder = `__CC_REDACTED_${category}_${nextIdx}__`;
    secretToPlaceholder.set(secretValue, placeholder);
    if (unmaskMap) {
      unmaskMap.set(placeholder, secretValue);
    }
    return placeholder;
  };

  const scanString = (str, fieldPath) => {
    if (typeof str !== 'string' || str.length < 10) return str;
    if (isBinaryMediaField(fieldPath, str)) return str;

    let current = str;
    let changed = false;
    const matchedByPriorRule = new Set();

    for (const rule of EGRESS_SECRET_RULES) {
      rule.regex.lastIndex = 0;
      if (!rule.regex.test(current)) continue;
      rule.regex.lastIndex = 0;
      const matchedByThisRule = new Set();

      current = current.replace(rule.regex, (...args) => {
        const fullMatch = args[0];
        // Reconstruct RegExp match-like array [full, g1, g2, ...]
        const matchArr = args.slice(0, args.length - 2);
        const secretVal = rule.extractSecret(matchArr);
        if (!secretVal || isAllowlistedSecret(secretVal)) {
          return fullMatch;
        }
        if (matchedByPriorRule.has(secretVal)) {
          return fullMatch;
        }
        if (rule.requiresEntropy) {
          const h = computeShannonEntropy(secretVal);
          if (h < opts.entropyThreshold) {
            return fullMatch;
          }
        }
        matchedByThisRule.add(secretVal);
        totalMatches += 1;
        categoriesSet.add(rule.category);
        if (fieldPathsSet.size < 16 && fieldPath) {
          fieldPathsSet.add(fieldPath);
        }
        if (!doRedact) {
          return fullMatch;
        }
        redactedMatches += 1;
        changed = true;
        const placeholder = getOrCreatePlaceholder(rule.category, secretVal);
        return rule.replaceMatch(matchArr, placeholder);
      });

      for (const sv of matchedByThisRule) {
        matchedByPriorRule.add(sv);
      }
    }

    return changed ? current : str;
  };

  // Non-mutating recursive traversal; clones lazily only when redacting changes a branch
  const walk = (node, pathStr, depth) => {
    if (depth > 24 || node === null || node === undefined) return node;
    if (typeof node === 'string') {
      return scanString(node, pathStr);
    }
    if (typeof node !== 'object') return node;

    if (Array.isArray(node)) {
      let arrChanged = false;
      const out = new Array(node.length);
      for (let i = 0; i < node.length; i += 1) {
        const nextPath = pathStr ? `${pathStr}[${i}]` : `[${i}]`;
        const nextVal = walk(node[i], nextPath, depth + 1);
        out[i] = nextVal;
        if (nextVal !== node[i]) arrChanged = true;
      }
      return arrChanged ? out : node;
    }

    let objChanged = false;
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      const nextPath = pathStr ? `${pathStr}.${k}` : k;
      // Skip known non-secret protocol control fields for speed and zero false positives
      if (k === 'model' || k === 'stream' || k === 'temperature' || k === 'max_tokens' || k === 'max_output_tokens') {
        out[k] = v;
        continue;
      }
      const nextVal = walk(v, nextPath, depth + 1);
      out[k] = nextVal;
      if (nextVal !== v) objChanged = true;
    }
    return objChanged ? out : node;
  };

  const nextPayload = walk(payload, '', 0);
  const detected = totalMatches > 0;
  const blocked = detected && opts.mode === EGRESS_MODES.BLOCK;

  return {
    detected,
    mode: opts.mode,
    count: totalMatches,
    redactedCount: redactedMatches,
    blocked,
    categories: [...categoriesSet].sort(),
    fieldPaths: [...fieldPathsSet],
    payload: doRedact && redactedMatches > 0 ? nextPayload : payload,
    unmaskMap: unmaskMap && unmaskMap.size > 0 ? unmaskMap : null,
  };
}

function escapeForJsonString(value) {
  return JSON.stringify(String(value)).slice(1, -1);
}

function unmaskText(text, unmaskMap, { jsonEscape = false } = {}) {
  if (!text || !unmaskMap || unmaskMap.size === 0) return String(text || '');
  let out = String(text);
  for (const [placeholder, secret] of unmaskMap.entries()) {
    if (!out.includes(placeholder)) continue;
    const replacement = jsonEscape ? escapeForJsonString(secret) : secret;
    out = out.split(placeholder).join(replacement);
  }
  return out;
}

/**
 * Ephemeral streaming unmasker for SSE / JSON responses when reversibleUnmask === true.
 * Holds a trailing boundary window (>= 32 chars and >= max placeholder length) so placeholders
 * split across arbitrary TCP/SSE chunks are cleanly reassembled and unmasked.
 * Callers MUST call dispose() on stream end/close/error to wipe all secret references immediately.
 */
function createStreamingUnmasker(unmaskMap, { jsonEscape = true, minBoundaryChars = 32 } = {}) {
  const activeMap = unmaskMap instanceof Map && unmaskMap.size > 0 ? new Map(unmaskMap) : null;
  if (!activeMap) {
    return {
      push(chunk) {
        return Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk || ''), 'utf8');
      },
      flush() {
        return Buffer.alloc(0);
      },
      dispose() {},
    };
  }

  let maxPlaceholderLen = minBoundaryChars;
  for (const key of activeMap.keys()) {
    if (key.length > maxPlaceholderLen) maxPlaceholderLen = key.length;
  }
  const holdbackChars = Math.max(32, maxPlaceholderLen + 4);
  const decoder = new StringDecoder('utf8');
  let buffer = '';
  let disposed = false;

  const replaceAll = (input) => {
    let text = input;
    for (const [placeholder, secret] of activeMap.entries()) {
      if (!text.includes(placeholder)) continue;
      const replacement = jsonEscape ? escapeForJsonString(secret) : secret;
      text = text.split(placeholder).join(replacement);
    }
    return text;
  };

  return {
    push(chunk) {
      if (disposed || !chunk || chunk.length === 0) return Buffer.alloc(0);
      buffer += Buffer.isBuffer(chunk) ? decoder.write(chunk) : String(chunk);
      if (buffer.length <= holdbackChars) {
        return Buffer.alloc(0);
      }
      const replaced = replaceAll(buffer);
      if (replaced.length <= holdbackChars) {
        buffer = replaced;
        return Buffer.alloc(0);
      }
      const cutAt = replaced.length - holdbackChars;
      const emitPart = replaced.slice(0, cutAt);
      buffer = replaced.slice(cutAt);
      return Buffer.from(emitPart, 'utf8');
    },
    flush() {
      if (disposed) return Buffer.alloc(0);
      const tail = decoder.end();
      if (tail) buffer += tail;
      if (!buffer) return Buffer.alloc(0);
      const emitPart = replaceAll(buffer);
      buffer = '';
      return Buffer.from(emitPart, 'utf8');
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      buffer = '';
      activeMap.clear();
    },
  };
}

function computePlaceholderPrefixHoldback(text, placeholders) {
  if (!text || !Array.isArray(placeholders) || placeholders.length === 0) return 0;
  let maxKeyLen = 0;
  for (const key of placeholders) {
    if (key.length > maxKeyLen) maxKeyLen = key.length;
  }
  const maxCheck = Math.min(text.length, maxKeyLen - 1);
  for (let len = maxCheck; len >= 1; len -= 1) {
    const suffix = text.slice(text.length - len);
    for (const key of placeholders) {
      if (len < key.length && key.startsWith(suffix)) {
        return len;
      }
    }
  }
  return 0;
}

function unmaskJsonNodeStrings(node, activeMap, depth = 0) {
  if (depth > 20 || node === null || node === undefined) return node;
  if (typeof node === 'string') {
    let out = node;
    for (const [placeholder, secret] of activeMap.entries()) {
      if (out.includes(placeholder)) {
        out = out.split(placeholder).join(secret);
      }
    }
    return out;
  }
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i += 1) {
      node[i] = unmaskJsonNodeStrings(node[i], activeMap, depth + 1);
    }
    return node;
  }
  if (typeof node === 'object') {
    for (const key of Object.keys(node)) {
      node[key] = unmaskJsonNodeStrings(node[key], activeMap, depth + 1);
    }
    return node;
  }
  return node;
}

/**
 * SSE-delta-aware ephemeral streaming unmasker for text/event-stream responses.
 * Reassembles placeholders split across separate LLM BPE SSE JSON delta frames
 * across OpenAI Chat, OpenAI Responses, Anthropic Messages, and Google Gemini,
 * while also handling arbitrary TCP chunk splits and proper JSON escaping (e.g. PEM newlines).
 * Callers MUST call dispose() on stream end/close/error to wipe all secret references immediately.
 */
function createSseStreamingUnmasker(unmaskMap) {
  const activeMap = unmaskMap instanceof Map && unmaskMap.size > 0 ? new Map(unmaskMap) : null;
  if (!activeMap) {
    return {
      push(chunk) {
        return Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk || ''), 'utf8');
      },
      flush() {
        return Buffer.alloc(0);
      },
      dispose() {},
    };
  }

  const placeholders = [...activeMap.keys()];
  const decoder = new StringDecoder('utf8');
  let rawCarry = '';
  let heldText = '';
  let heldSpec = null; // { kind, eventName, otherLines, templateObj, blockIndex }
  let disposed = false;

  const replacePlain = (input) => {
    let out = String(input || '');
    for (const [placeholder, secret] of activeMap.entries()) {
      if (out.includes(placeholder)) {
        out = out.split(placeholder).join(secret);
      }
    }
    return out;
  };

  const serializeFrame = (otherLines, eventName, obj) => {
    const lines = [];
    if (Array.isArray(otherLines) && otherLines.length > 0) lines.push(...otherLines);
    if (eventName) lines.push(`event: ${eventName}`);
    lines.push(`data: ${JSON.stringify(obj)}`);
    return `${lines.join('\n')}\n\n`;
  };

  const buildDeltaFrameFromSpec = (spec, textVal, finishReasonOverride = undefined) => {
    const obj = JSON.parse(JSON.stringify(spec.templateObj));
    if (spec.kind === 'openai-chat') {
      obj.choices[0].delta = { ...(obj.choices[0].delta || {}), content: textVal };
      if (finishReasonOverride !== undefined) {
        obj.choices[0].finish_reason = finishReasonOverride;
      } else {
        obj.choices[0].finish_reason = null;
      }
    } else if (spec.kind === 'openai-responses') {
      obj.delta = textVal;
    } else if (spec.kind === 'anthropic-messages') {
      obj.delta = { ...(obj.delta || {}), type: 'text_delta', text: textVal };
    } else if (spec.kind === 'google-gemini') {
      obj.candidates[0].content.parts[0] = { ...obj.candidates[0].content.parts[0], text: textVal };
      if (finishReasonOverride === null) {
        delete obj.candidates[0].finishReason;
      }
    }
    return serializeFrame(spec.otherLines, spec.eventName, obj);
  };

  const flushHeld = (outParts) => {
    if (!heldText || !heldSpec) {
      heldText = '';
      heldSpec = null;
      return;
    }
    const resolved = replacePlain(heldText);
    const spec = heldSpec;
    heldText = '';
    heldSpec = null;
    if (resolved) {
      outParts.push(buildDeltaFrameFromSpec(spec, resolved, null));
    }
  };

  const detectTextDeltaFrame = (obj, eventName) => {
    if (!obj || typeof obj !== 'object') return null;
    const evType = String(obj.type || eventName || '');

    // OpenAI Chat Completions
    if (
      Array.isArray(obj.choices) &&
      obj.choices.length === 1 &&
      obj.choices[0]?.delta &&
      typeof obj.choices[0].delta.content === 'string' &&
      !obj.choices[0].delta.tool_calls
    ) {
      const hasTerminal = Boolean(obj.choices[0].finish_reason);
      return {
        kind: 'openai-chat',
        key: 'chat:0',
        text: obj.choices[0].delta.content,
        hasTerminal,
        terminalVal: obj.choices[0].finish_reason,
      };
    }

    // OpenAI Responses
    if (evType === 'response.output_text.delta' && typeof obj.delta === 'string') {
      return {
        kind: 'openai-responses',
        key: `resp:${obj.item_id || obj.output_index || 0}`,
        text: obj.delta,
        hasTerminal: false,
      };
    }

    // Anthropic Messages
    if (
      evType === 'content_block_delta' &&
      obj.delta?.type === 'text_delta' &&
      typeof obj.delta.text === 'string'
    ) {
      return {
        kind: 'anthropic-messages',
        key: `anth:${obj.index ?? 0}`,
        text: obj.delta.text,
        hasTerminal: false,
      };
    }

    // Google Gemini
    if (
      Array.isArray(obj.candidates) &&
      obj.candidates.length === 1 &&
      Array.isArray(obj.candidates[0]?.content?.parts) &&
      obj.candidates[0].content.parts.length === 1 &&
      typeof obj.candidates[0].content.parts[0]?.text === 'string' &&
      !obj.candidates[0].content.parts[0].thought
    ) {
      return {
        kind: 'google-gemini',
        key: 'gem:0',
        text: obj.candidates[0].content.parts[0].text,
        hasTerminal: Boolean(obj.candidates[0].finishReason),
      };
    }

    return null;
  };

  const processFrame = (frameStr, outParts) => {
    if (!frameStr) return;
    const lines = frameStr.split(/\r?\n/);
    let eventName = '';
    const dataLines = [];
    const otherLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        const v = line.slice(5);
        dataLines.push(v.startsWith(' ') ? v.slice(1) : v);
      } else if (line !== '') {
        otherLines.push(line);
      }
    }

    if (dataLines.length === 0) {
      outParts.push(`${frameStr}\n\n`);
      return;
    }

    const payloadStr = dataLines.join('\n').trim();
    if (payloadStr === '[DONE]') {
      flushHeld(outParts);
      outParts.push(`${frameStr}\n\n`);
      return;
    }

    let obj;
    try {
      obj = JSON.parse(payloadStr);
    } catch {
      flushHeld(outParts);
      outParts.push(`${unmaskText(frameStr, activeMap, { jsonEscape: true })}\n\n`);
      return;
    }

    const deltaInfo = detectTextDeltaFrame(obj, eventName);
    if (!deltaInfo) {
      // Non-text / terminal / tool frame: flush any held text delta first, then unmask full placeholders in obj
      flushHeld(outParts);
      unmaskJsonNodeStrings(obj, activeMap);
      outParts.push(serializeFrame(otherLines, eventName, obj));
      return;
    }

    // Switching stream key/block -> flush prior held text cleanly
    if (heldSpec && heldSpec.key !== deltaInfo.key) {
      flushHeld(outParts);
    }

    const spec = {
      kind: deltaInfo.kind,
      key: deltaInfo.key,
      eventName,
      otherLines,
      templateObj: obj,
    };

    const combined = replacePlain(`${heldText}${deltaInfo.text}`);
    if (deltaInfo.hasTerminal) {
      heldText = '';
      heldSpec = null;
      if (deltaInfo.kind === 'openai-chat') {
        obj.choices[0].delta.content = combined;
      } else if (deltaInfo.kind === 'google-gemini') {
        obj.candidates[0].content.parts[0].text = combined;
      }
      outParts.push(serializeFrame(otherLines, eventName, obj));
      return;
    }

    const holdLen = computePlaceholderPrefixHoldback(combined, placeholders);
    const emitText = holdLen > 0 ? combined.slice(0, combined.length - holdLen) : combined;
    heldText = holdLen > 0 ? combined.slice(combined.length - holdLen) : '';
    heldSpec = heldText ? spec : null;

    if (emitText.length > 0) {
      outParts.push(buildDeltaFrameFromSpec(spec, emitText, null));
    }
  };

  const drainRawCarry = (outParts) => {
    const sepRe = /\r?\n\r?\n/;
    let match;
    while ((match = sepRe.exec(rawCarry)) !== null) {
      const frameStr = rawCarry.slice(0, match.index);
      rawCarry = rawCarry.slice(match.index + match[0].length);
      if (frameStr.trim()) {
        processFrame(frameStr, outParts);
      } else {
        outParts.push(`${frameStr}${match[0]}`);
      }
    }
  };

  return {
    push(chunk) {
      if (disposed || !chunk || chunk.length === 0) return Buffer.alloc(0);
      rawCarry += Buffer.isBuffer(chunk) ? decoder.write(chunk) : String(chunk);
      const outParts = [];
      drainRawCarry(outParts);
      return outParts.length > 0 ? Buffer.from(outParts.join(''), 'utf8') : Buffer.alloc(0);
    },
    flush() {
      if (disposed) return Buffer.alloc(0);
      const tail = decoder.end();
      if (tail) rawCarry += tail;
      const outParts = [];
      drainRawCarry(outParts);
      if (rawCarry.trim()) {
        const rem = rawCarry;
        rawCarry = '';
        processFrame(rem, outParts);
      } else if (rawCarry) {
        outParts.push(rawCarry);
        rawCarry = '';
      }
      flushHeld(outParts);
      return outParts.length > 0 ? Buffer.from(outParts.join(''), 'utf8') : Buffer.alloc(0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      rawCarry = '';
      heldText = '';
      heldSpec = null;
      activeMap.clear();
    },
  };
}

module.exports = {
  EGRESS_MODES,
  DEFAULT_EGRESS_GUARD_OPTIONS,
  EGRESS_SECRET_RULES,
  computeShannonEntropy,
  isAllowlistedSecret,
  normalizeEgressGuardOptions,
  inspectAndGuardEgressPayload,
  unmaskText,
  createStreamingUnmasker,
  createSseStreamingUnmasker,
};

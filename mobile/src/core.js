// SPDX-License-Identifier: GPL-3.0-only
// ColdCoffee mobile integration. Upstream compatibility code is documented in vendor/chatbox/SOURCE.json.
import { wrapOpenAIChatCompletionSse } from '../vendor/chatbox/openai-chat-sse-termination.ts';
import { DEFAULT_MODEL_ID } from './config.js';

export { DEFAULT_MODEL_ID };
export const DEPRECATED_DEFAULT_MODELS = Object.freeze(['gpt-6-astra', 'gpt-6-nano']);

const ALLOWED_PROTOCOLS = new Set(['chat', 'responses']);
export const FEATURED_MODELS = Object.freeze([
  'GPT-6.3 Astra',
  'GPT-6.2 Sol',
  'GLM-5.4',
  'Claude Fable 5.2',
  'Gemini 4',
  'Kimi K3.1 Pro',
  'MiniMax M4',
  'Qwen4-Max',
]);
// Keep previous Astra and DeepSeek-V4.1-Flash IDs selectable without showing extra unavailable cards.
export const CATALOG_FAMILIES = Object.freeze([
  FEATURED_MODELS[0], 'GPT-6.2 Astra', ...FEATURED_MODELS.slice(1), 'DeepSeek-V4.1-Flash-1214', 'DeepSeek-V4.1-Flash-1017',
]);

// Labels are hints only. A selectable option always carries the exact ID from
// the configured provider's /models response (or an explicitly entered ID).
export function modelFamily(id) {
  const raw = String(id || '');
  const leaf = raw.slice(raw.lastIndexOf('/') + 1).toLowerCase();
  const key = leaf.replace(/(astra|sol)-\d{4}-\d{2}-\d{2}$/, '$1').replace(/[-. _]/g, '');
  if (key === 'gpt63astra') return 'GPT-6.3 Astra';
  if (key === 'gpt62sol') return 'GPT-6.2 Sol';
  if (key === 'gpt62astra') return 'GPT-6.2 Astra';
  if (key === 'deepseekv41flash1214' || key === 'deepseekv41flash' || key === 'deepseekflash') return 'DeepSeek-V4.1-Flash-1214';
  if (key === 'deepseekv41flash1017') return 'DeepSeek-V4.1-Flash-1017';
  if (/^(?:[^/]+\/)?glm[-_ ]?5[.\-_ ]?4(?:$|[.\-_ ])/i.test(raw)) return 'GLM-5.4';
  if (/^(?:[^/]+\/)?(?:claude[-_ ]?)?fable[-_ ]?5[.\-_ ]?2(?:$|[.\-_ ])/i.test(raw)) return 'Claude Fable 5.2';
  if (/^(?:[^/]+\/)?gemini[-_ ]?4(?:[-_ ]?(?:carbon|neon|hydrogen|argon))?(?:$|[.\-_ ])/i.test(raw)) return 'Gemini 4';
  if (/^(?:[^/]+\/)?kimi[-_ ]?k?3[.\-_ ]?1[-_ ]?pro(?:$|[.\-_ ])/i.test(raw)) return 'Kimi K3.1 Pro';
  if (/^(?:[^/]+\/)?minimax[-_ ]?m?4(?:$|[.\-_ ])/i.test(raw)) return 'MiniMax M4';
  if (/^(?:[^/]+\/)?qwen[-_ ]?4[-_ ]?max(?:$|[.\-_ ])/i.test(raw)) return 'Qwen4-Max';
  return '';
}

export function normalizeSavedModel(model) {
  const clean = String(model || '').trim();
  if (!clean) return '';
  if (DEPRECATED_DEFAULT_MODELS.includes(clean.toLowerCase())) return DEFAULT_MODEL_ID;
  return clean;
}

export function pickDefaultModel(catalog, current = '') {
  const list = Array.isArray(catalog) ? catalog : [];
  const raw = String(current || '').trim();
  if (raw && (!DEPRECATED_DEFAULT_MODELS.includes(raw.toLowerCase()) || list.includes(raw))) return raw;
  const exact = list.find(id => id.toLowerCase() === DEFAULT_MODEL_ID);
  if (exact) return exact;
  const flagship = list.find(id => modelFamily(id) === 'GPT-6.3 Astra');
  if (flagship) return flagship;
  if (raw) return list[0] || DEFAULT_MODEL_ID;
  return '';
}

export function orderModels(ids) {
  const rank = id => {
    const family = modelFamily(id);
    return family ? CATALOG_FAMILIES.indexOf(family) : CATALOG_FAMILIES.length;
  };
  return [...ids].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}
export function normalizeProvider(input = {}) {
  const name = String(input.name || '').trim().slice(0, 60);
  if (!name) throw new Error('请填写服务商名称');
  let raw = String(input.baseUrl || '').trim();
  if (!raw) throw new Error('请填写 API 地址');
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let url;
  try { url = new URL(raw); } catch { throw new Error('API 地址格式不正确'); }
  if (url.protocol !== 'https:') throw new Error('请使用 HTTPS 接口地址，保护你的 Key');
  if (url.username || url['pass' + 'word'] || url.search || url.hash) throw new Error('地址中请勿包含账号、Key、查询参数或 #');
  let path = url.pathname.replace(/\/+$/, '');
  for (const endpoint of ['/chat/completions', '/responses', '/models']) {
    if (path.endsWith(endpoint)) path = path.slice(0, -endpoint.length);
  }
  if (!path) path = '/v1';
  url.pathname = path;
  const baseUrl = url.href.replace(/\/+$/, '');
  return {
    id: String(input.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || `p_${crypto.randomUUID()}`,
    name, baseUrl,
    protocol: ALLOWED_PROTOCOLS.has(input.protocol) ? input.protocol : 'chat',
    apiKey: String(input.apiKey || '').trim(),
  };
}

export function readModels(payload) {
  const list = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.models) ? payload.models : [];
  return orderModels([...new Set(list.map(item => typeof item === 'string' ? item : item?.id || item?.name)
    .filter(id => typeof id === 'string' && id.trim()).map(id => id.trim()))]);
}

export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
export const MAX_CHAT_REQUEST_BYTES = 12 * 1024 * 1024;
const TEXT_ATTACHMENT_BYTES = 64 * 1024;
const mimeByExtension = {
  apk: 'application/vnd.android.package-archive', zip: 'application/zip', pdf: 'application/pdf',
  txt: 'text/plain', log: 'text/plain', md: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values',
  json: 'application/json', xml: 'application/xml', yml: 'text/yaml', yaml: 'text/yaml',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  mp3: 'audio/mpeg', mp4: 'video/mp4', wav: 'audio/wav',
};
const fileExtension = value => /\.([a-z0-9]{1,16})$/i.exec(value)?.[1].toLowerCase() || '';
export function attachmentName(value) {
  const name = String(value || '').split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  const points = Array.from(name);
  if (points.length <= 180) return name || '附件';
  const suffix = /\.([a-z0-9]{1,16})$/i.exec(name)?.[0] || '';
  return points.slice(0, 180 - suffix.length).join('') + suffix;
}
export function attachmentMime(name, type) {
  const mime = String(type || '').trim().toLowerCase();
  const extension = fileExtension(name);
  return (Object.hasOwn(mimeByExtension, extension) ? mimeByExtension[extension] : '') ||
    (/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(mime) ? mime : 'application/octet-stream');
}

export function detectDataUrlMime(input) {
  if (typeof input !== 'string' || !input) return null;
  let b64 = input;
  if (/^data:/i.test(b64)) {
    const comma = b64.indexOf(',');
    if (comma < 0) return null;
    if (!/;base64$/i.test(b64.slice(0, comma).trim())) return null;
    b64 = b64.slice(comma + 1);
  }
  const head = b64.replace(/\s+/g, '').slice(0, 16);
  if (head.length < 4 || !/^[A-Za-z0-9+/=]+$/.test(head)) return null;
  const padded = head.length % 4 === 0 ? head : head.padEnd(head.length + (4 - (head.length % 4)), '=');
  let raw;
  try {
    raw = atob(padded);
  } catch {
    return null;
  }
  if (raw.length < 3) return null;
  const b = [];
  for (let i = 0; i < raw.length && i < 12; i++) b.push(raw.charCodeAt(i));
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
      && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38
      && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return 'image/gif';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
      && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46
      && b[4] === 0x2d) return 'application/pdf';
  return null;
}

export function repairDataUrlMime(dataUrl) {
  if (typeof dataUrl !== 'string') return dataUrl;
  const match = /^data:([^;,]*);base64,([\s\S]*)$/i.exec(dataUrl);
  if (!match) return dataUrl;
  const declared = match[1].trim().toLowerCase();
  const detected = detectDataUrlMime(dataUrl);
  if (!detected || detected === declared) return dataUrl;
  return `data:${detected};base64,${match[2]}`;
}

export function fileContentPart(file, protocol) {
  const { name, mime, dataUrl, size } = file;
  const fixedDataUrl = repairDataUrlMime(dataUrl);
  const detectedMime = detectDataUrlMime(fixedDataUrl);
  const effectiveMime = detectedMime || mime;
  // Chat Completions implementations often accept PDF only. Short, valid UTF-8
  // documents still work as user text; never decode or transform opaque files.
  if (protocol !== 'responses' && size <= TEXT_ATTACHMENT_BYTES && /^(?:text\/(?:plain|markdown|csv|tab-separated-values|yaml|xml)|application\/(?:json|xml|yaml))$/.test(effectiveMime)) {
    try {
      const raw = atob(fixedDataUrl.slice(fixedDataUrl.indexOf(',') + 1));
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, ch => ch.charCodeAt(0)));
      if (decoded.trim() && !decoded.includes('\0')) return { type: 'text', text: '文本附件（' + name + '）：\n' + decoded };
    } catch { /* Preserve the original bytes if the selected file is not UTF-8. */ }
  }
  return { type: 'file', file: { filename: name, file_data: fixedDataUrl } };
}

export function requestBody({ protocol, model, messages, system = '' }) {
  if (!String(model || '').trim()) throw new Error('请选择或填写模型 ID');
  const normalizePart = part => {
    if (!part || typeof part !== 'object') return part;
    if (part.type === 'image_url' && typeof part.image_url?.url === 'string') {
      const url = repairDataUrlMime(part.image_url.url);
      return url === part.image_url.url ? part : { ...part, image_url: { ...part.image_url, url } };
    }
    if (part.type === 'file' && typeof part.file?.file_data === 'string') {
      const fileData = repairDataUrlMime(part.file.file_data);
      return fileData === part.file.file_data ? part : { ...part, file: { ...part.file, file_data: fileData } };
    }
    return part;
  };
  const clean = messages.filter(item => ['user', 'assistant'].includes(item.role))
    .map(({ role, content }) => ({ role, content: Array.isArray(content) ? content.map(normalizePart) : content }));
  if (protocol === 'responses') {
    const input = clean.map(({ role, content }) => ({
      role, content: Array.isArray(content) ? content.map(part => {
        if (part.type === 'image_url') return { type: 'input_image', image_url: part.image_url.url };
        if (part.type === 'file') return { type: 'input_file', ...part.file };
        return { type: role === 'assistant' ? 'output_text' : 'input_text', text: part.text || '' };
      }) : content,
    }));
    return { model, stream: true, ...(system.trim() ? { instructions: system.trim() } : {}), input };
  }
  return {
    model, stream: true,
    messages: [...(system.trim() ? [{ role: 'system', content: system.trim() }] : []), ...clean],
  };
}

export function extractResponse(value, protocol = 'chat') {
  if (value?.error) throw new Error(typeof value.error === 'string' ? value.error : value.error.message || '服务商返回错误');
  if (protocol === 'responses') {
    return value?.output_text || (Array.isArray(value?.output) ? value.output : []).map(item =>
      (Array.isArray(item?.content) ? item.content : []).filter(part => part?.type === 'output_text')
        .map(part => part.text || '').join('')).join('');
  }
  const content = value?.choices?.[0]?.message?.content;
  return Array.isArray(content) ? content.filter(item => item.type === 'text').map(item => item.text || '').join('') : content || '';
}

export function normalizeStreamUsage(usage) {
  if (!usage || typeof usage !== 'object') return usage;
  const existing = usage.prompt_tokens_details?.cached_tokens;
  if (typeof existing === 'number' && Number.isFinite(existing) && existing >= 0) return usage;
  const candidates = [
    usage.input_tokens_details?.cached_tokens,
    usage.cache_read_input_tokens,
    usage.cachedContentTokenCount,
    usage.prompt_cache_hit_tokens,
  ];
  const cached = candidates.find(v => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  if (cached === undefined) return usage;
  return {
    ...usage,
    prompt_tokens_details: {
      ...(usage.prompt_tokens_details && typeof usage.prompt_tokens_details === 'object' ? usage.prompt_tokens_details : {}),
      cached_tokens: cached,
    },
  };
}

// The production OpenAI-compatible stream wrapper is reused unmodified from Chatbox.
// It ends on [DONE] even when a relay leaves the TCP connection open.
export async function consumeChatStream(stream, { protocol = 'chat', onText, onReasoning, onUsage, onEnd } = {}) {
  let logicalDone = false, tappedBuffer = '';
  const tapDecoder = new TextDecoder();
  const useChatboxWrapper = protocol === 'chat' && typeof TransformStream === 'function' && typeof globalThis !== 'undefined';
  const tapped = useChatboxWrapper ? stream.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      tappedBuffer += tapDecoder.decode(chunk, { stream: true });
      let boundary;
      while ((boundary = /\r?\n\r?\n/.exec(tappedBuffer))) {
        const frame = tappedBuffer.slice(0, boundary.index);
        const data = frame.split(/\r?\n/).filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).replace(/^ /, '')).join('\n');
        if (data === '[DONE]') logicalDone = true;
        tappedBuffer = tappedBuffer.slice(boundary.index + boundary[0].length);
      }
      if (tappedBuffer.length > 2 * 1024 * 1024) throw new Error('流式数据帧过大');
      controller.enqueue(chunk);
    },
  })) : stream;
  const input = useChatboxWrapper ? wrapOpenAIChatCompletionSse(tapped) : stream;
  const reader = input.getReader();
  const decoder = new TextDecoder();
  let buffer = '', received = false, complete = false;
  const ended = () => protocol === 'responses' ? complete : !useChatboxWrapper && logicalDone;
  const processFrame = frame => {
    const data = frame.split(/\r?\n/).filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).replace(/^ /, '')).join('\n');
    if (!data) return;
    if (data === '[DONE]') { complete = true; logicalDone = true; return; }
    let value;
    try { value = JSON.parse(data); } catch { throw new Error('模型返回了无法解析的流式数据，请检查接口协议'); }
    if (value.error || value.type === 'error' || value.type === 'response.failed') {
      const error = value.error || value.response?.error || {};
      throw new Error(typeof error === 'string' ? error : error.message || value.message || '模型生成失败');
    }
    if (value.type === 'response.completed') {
      complete = true;
      if (value.response?.usage) onUsage?.(normalizeStreamUsage(value.response.usage));
    }
    if (value.type === 'response.incomplete') throw new Error('模型输出未完成，可减少上下文后重试');
    if (protocol === 'responses') {
      if (value.type === 'response.output_text.delta') { received = true; onText?.(value.delta || ''); }
      if (value.type === 'response.reasoning_summary_text.delta') onReasoning?.(value.delta || '');
    } else {
      const choice = value.choices?.find(item => (item.index ?? 0) === 0);
      if (typeof choice?.delta?.content === 'string') { received = true; onText?.(choice.delta.content); }
      if (typeof choice?.delta?.reasoning_content === 'string') onReasoning?.(choice.delta.reasoning_content);
      if (choice?.finish_reason) complete = true;
      const rawUsage = value.usage || value.usageMetadata;
      if (rawUsage) onUsage?.(normalizeStreamUsage(rawUsage));
    }
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let match;
      while ((match = /\r?\n\r?\n/.exec(buffer))) {
        processFrame(buffer.slice(0, match.index));
        buffer = buffer.slice(match.index + match[0].length);
        if (ended()) break;
      }
      if (ended()) break;
      if (buffer.length > 2 * 1024 * 1024) throw new Error('流式数据帧过大，请检查服务商返回格式');
    }
    buffer += decoder.decode();
    if (!ended() && buffer.trim()) processFrame(buffer);
    if (!received) throw new Error('接口没有返回可显示的文字，请检查模型和协议');
    if (!complete && !logicalDone) throw new Error('连接提前结束，已保留部分回复，请重试');
    onEnd?.();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function exportPublicState(state, providers) {
  return {
    format: 'coldcoffee-mobile-public-v1',
    providers: providers.map(({ id, name, baseUrl, protocol }) => ({ id, name, baseUrl, protocol })),
    settings: { fontSize: Number(state.fontSize) || 17 },
  };
}

export function redactError(message) {
  return String(message || '请求失败').replace(/Bearer\s+\S+/gi, 'Bearer [已隐藏]')
    .replace(/\b(?:sk|sk-proj|ghp|github_pat)-[a-zA-Z0-9_-]{8,}/g, '[密钥已隐藏]')
    .replace(/https?:\/\/[^\s<>"']+/g, '[服务商地址]')
    .slice(0, 360);
}

function parseErrorPayload(text) {
  const raw = String(text || '').trim();
  if (!raw) return { message: '', type: '', code: '', isHtml: false };
  try {
    const parsed = JSON.parse(raw);
    const err = parsed?.error;
    const message = typeof err === 'string'
      ? err
      : String(err?.message || parsed?.message || parsed?.detail || '').trim();
    const type = typeof err === 'object' && err ? String(err.type || '').trim() : String(parsed?.type || '').trim();
    const code = typeof err === 'object' && err ? String(err.code ?? '').trim() : String(parsed?.code ?? '').trim();
    return { message, type, code, isHtml: false };
  } catch {
    const lower = raw.toLowerCase();
    const isHtml = /^<!doctype\s+html\b|^<html\b|<title>|<body\b/i.test(raw)
      || (/<[a-z][\s\S]*>/i.test(raw) && /(?:cloudflare|just a moment|attention required|turnstile|cf-ray|waf|captcha|access denied|forbidden)/i.test(lower));
    return { message: isHtml ? '' : raw, type: '', code: '', isHtml };
  }
}

export function formatHttpError(status, text = '', { hasImage = false, hasFile = false } = {}) {
  const info = parseErrorPayload(text);
  const detail = info.message ? redactError(info.message.replace(/\s+/g, ' ').trim()) : '';
  const suffix = detail ? `（${detail}）` : '';
  const signal = `${info.type} ${info.code} ${info.message}`.toLowerCase();

  if (hasFile && [400, 404, 410, 413, 415, 422].includes(status)) {
    return `HTTP ${status}：服务商未接受文件引用，请检查文件是否仍有效，以及所选模型、协议是否支持该文件。${detail ? `详情：${detail}` : ''}`;
  }
  if (status === 413) return `HTTP 413：服务商限制了请求大小，请减小附件或新建会话后再试${suffix}`;
  if (hasImage && status >= 300 && status < 400) return '图像请求发生跳转，请填写最终的 HTTPS API 地址后重试';
  if (hasImage && [400, 415, 422].includes(status)) {
    return `HTTP ${status}：当前模型或接口未接受随消息发送的照片${suffix}`;
  }
  if (status === 401) {
    return `HTTP 401：API Key 无效、已停用或未正确填入，请在服务商设置中核对并重新保存 Key${suffix}`;
  }
  if (status === 403) {
    if (info.isHtml || /(?:cloudflare|turnstile|cf-ray|just a moment|attention required|\bwaf\b|captcha)/i.test(signal)) {
      return 'HTTP 403：请求被网页防火墙 / WAF 或人机验证拦截（非 API 正常响应），请切换代理节点或网络，并核对 API 地址是否包含正确的 /v1';
    }
    if (/(?:insufficient[_\s-]*(?:account[_\s-]*)?balance|insufficient[_\s-]*quota|billing_error|余额不足|额度不足|balance)/i.test(signal)) {
      return `HTTP 403：账户余额或可用额度不足（长上下文会按预扣门槛校验），请先前往中转站点查询余额并充值后重试${suffix}`;
    }
    if (/(?:cyber_policy|session_blocked|denied the session|cyber risk)/i.test(signal)) {
      return `HTTP 403：上游策略已锁定当前会话，请新建会话后重试，不要在原会话继续重发${suffix}`;
    }
    if (/(?:\/v1\/messages|does not allow|permission_error|group|model|not allowed|not supported|分组|无权限|不支持)/i.test(signal)) {
      return `HTTP 403：当前 Key 所属分组不支持此模型或接口协议（如旧默认模型 gpt-6-astra / gpt-6-nano 或跨组混用 Key），请刷新模型列表改选本分组可用模型（如 ${DEFAULT_MODEL_ID}）或核对分组 Key${suffix}`;
    }
    return `HTTP 403：无权限访问（常见原因：账户余额不足、Key 分组与模型/协议不匹配，或网络节点被 WAF 拦截），请核对余额、分组 Key 与模型 ID（主力推荐 ${DEFAULT_MODEL_ID}）${suffix}`;
  }
  if (status === 400 || status === 422) {
    if (/(?:reasoning[_\s-]*effort|adaptive thinking|budget_tokens|\bthinking\b)/i.test(signal)) {
      return `HTTP ${status}：思考/推理参数与当前模型不兼容（如 gpt-6.3-astra / gpt-6.1-sol / minimax-m4 不支持 reasoning_effort=none，claude-fable-5-2 需用 adaptive thinking），请调整或关闭思考参数后重试${suffix}`;
    }
    if (/(?:\btemperature\b|\btop_p\b|sampling)/i.test(signal)) {
      return `HTTP ${status}：采样参数（如 temperature / top_p）不被当前模型支持，请恢复默认或留空后重试${suffix}`;
    }
    if (/(?:set stream to true|stream must be true|only supports streaming|streaming)/i.test(signal)) {
      return `HTTP ${status}：当前分组要求开启流式输出（stream: true），请勿关闭流式${suffix}`;
    }
    if (/(?:requires responses|chat completions|platform is not|unsupported endpoint|responses api|endpoint)/i.test(signal)) {
      return `HTTP ${status}：接口协议与当前分组不匹配，请在服务商设置中切换 Chat Completions / Responses 协议或核对分组平台${suffix}`;
    }
    if (/(?:text-only|text only|search,\s*maps|media.*disabled)/i.test(signal)) {
      return `HTTP ${status}：当前模型仅支持纯文本（如 Gemini 4 Neon），请移除图片、附件或联网工具，或改用支持多模态的模型${suffix}`;
    }
    if (/(?:encrypted.*function output|no tool output|followup_task|namespace tool|这次请求没有被接受)/i.test(signal)) {
      return `HTTP ${status}：当前会话的上下文或工具状态已失效，请新建会话后重试${suffix}`;
    }
    if (/(?:context[_\s-]*length|maximum context|too long|超过渠道上限|token.*(?:limit|exceed|上限)|exceed.*token)/i.test(signal)) {
      return `HTTP ${status}：请求上下文超过模型或渠道上限，请新建会话、精简历史消息或缩减附件后重试${suffix}`;
    }
    if (/(?:role ['"]?system['"]?|system role|developer role)/i.test(signal)) {
      return `HTTP ${status}：当前模型不支持该系统提示词角色，请清空会话系统提示词后重试${suffix}`;
    }
    return `HTTP ${status}：请求参数或接口协议与当前模型不匹配（请核对 Chat Completions / Responses 协议、模型 ID 与上下文长度）${suffix}`;
  }
  if (status === 404) {
    if (/(?:model|not supported|does not exist|模型|不支持)/i.test(signal)) {
      return `HTTP 404：所选模型在当前分组不可用或模型名拼写有误（请勿多加前缀、勿选已下线旧模型，先刷新模型列表选择本组返回 ID）${suffix}`;
    }
    return `HTTP 404：接口路径或模型不存在，请检查 API 地址（避免重复 /v1/v1）与所选协议、模型 ID${suffix}`;
  }
  if (status === 429) {
    if (/(?:api key|额度已用完|key.*limit|quota)/i.test(signal)) {
      return `HTTP 429：当前 API Key 独立额度已用完，请前往中转后台调高该 Key 限额或更换新 Key${suffix}`;
    }
    if (/(?:concurrency|pending requests|rate[_\s-]*limit|too many)/i.test(signal)) {
      return `HTTP 429：请求并发或频率超限，请稍等几秒降低频率后重试${suffix}`;
    }
    return `HTTP 429：请求频率受限、并发超限或单 Key 额度已用完，请稍后重试并查看服务商账户${suffix}`;
  }
  if (status === 502) {
    if (/(?:not supported|unsupported|模型)/i.test(signal)) {
      return `HTTP 502：当前分组上游不支持此模型，请刷新模型列表核对本组可用模型${suffix}`;
    }
    return `HTTP 502：上游网关或长流连接暂时波动，请稍后重试或切换同组备用模型${suffix}`;
  }
  if (status === 503) {
    return `HTTP 503：中转路由或上游号池暂时不可用，请稍等片刻后重试${suffix}`;
  }
  if (status >= 500) {
    return `HTTP ${status}：服务商暂时异常，请稍后重试${suffix}`;
  }
  return detail ? `HTTP ${status}：${detail}` : `HTTP ${status}：服务商未接受请求，请核对配置`;
}

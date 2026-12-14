// SPDX-License-Identifier: GPL-3.0-only
// ColdCoffee mobile integration. Upstream compatibility code is documented in vendor/chatbox/SOURCE.json.
import { wrapOpenAIChatCompletionSse } from '../vendor/chatbox/openai-chat-sse-termination.ts';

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
// Keep previous Astra and DeepSeek-V4.1-Flash-1214 IDs selectable without showing extra unavailable cards.
export const CATALOG_FAMILIES = Object.freeze([
  FEATURED_MODELS[0], 'GPT-6.2 Astra', ...FEATURED_MODELS.slice(1), 'DeepSeek-V4.1-Flash-1214',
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
  if (/^(?:[^/]+\/)?glm[-_ ]?5[.\-_ ]?4(?:$|[.\-_ ])/i.test(raw)) return 'GLM-5.4';
  if (/^(?:[^/]+\/)?(?:claude[-_ ]?)?fable[-_ ]?5[.\-_ ]?2(?:$|[.\-_ ])/i.test(raw)) return 'Claude Fable 5.2';
  if (/^(?:[^/]+\/)?gemini[-_ ]?4(?:[-_ ]?(?:carbon|neon|hydrogen|argon))?(?:$|[.\-_ ])/i.test(raw)) return 'Gemini 4';
  if (/^(?:[^/]+\/)?kimi[-_ ]?k?3[.\-_ ]?1[-_ ]?pro(?:$|[.\-_ ])/i.test(raw)) return 'Kimi K3.1 Pro';
  if (/^(?:[^/]+\/)?minimax[-_ ]?m?4(?:$|[.\-_ ])/i.test(raw)) return 'MiniMax M4';
  if (/^(?:[^/]+\/)?qwen[-_ ]?4[-_ ]?max(?:$|[.\-_ ])/i.test(raw)) return 'Qwen4-Max';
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
export function fileContentPart(file, protocol) {
  const { name, mime, dataUrl, size } = file;
  // Chat Completions implementations often accept PDF only. Short, valid UTF-8
  // documents still work as user text; never decode or transform opaque files.
  if (protocol !== 'responses' && size <= TEXT_ATTACHMENT_BYTES && /^(?:text\/(?:plain|markdown|csv|tab-separated-values|yaml|xml)|application\/(?:json|xml|yaml))$/.test(mime)) {
    try {
      const raw = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, ch => ch.charCodeAt(0)));
      if (decoded.trim() && !decoded.includes('\0')) return { type: 'text', text: '文本附件（' + name + '）：\n' + decoded };
    } catch { /* Preserve the original bytes if the selected file is not UTF-8. */ }
  }
  return { type: 'file', file: { filename: name, file_data: dataUrl } };
}

export function requestBody({ protocol, model, messages, system = '' }) {
  if (!String(model || '').trim()) throw new Error('请选择或填写模型 ID');
  const clean = messages.filter(item => ['user', 'assistant'].includes(item.role))
    .map(({ role, content }) => ({ role, content }));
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
    if (value.type === 'response.completed') { complete = true; onUsage?.(value.response?.usage); }
    if (value.type === 'response.incomplete') throw new Error('模型输出未完成，可减少上下文后重试');
    if (protocol === 'responses') {
      if (value.type === 'response.output_text.delta') { received = true; onText?.(value.delta || ''); }
      if (value.type === 'response.reasoning_summary_text.delta') onReasoning?.(value.delta || '');
    } else {
      const choice = value.choices?.find(item => (item.index ?? 0) === 0);
      if (typeof choice?.delta?.content === 'string') { received = true; onText?.(choice.delta.content); }
      if (typeof choice?.delta?.reasoning_content === 'string') onReasoning?.(choice.delta.reasoning_content);
      if (choice?.finish_reason) complete = true;
      if (value.usage) onUsage?.(value.usage);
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

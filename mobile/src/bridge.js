// SPDX-License-Identifier: GPL-3.0-only
import { MAX_CHAT_REQUEST_BYTES } from './core.js';
const active = new Map();
let installed = false;
const native = () => window.ColdCoffeeNative;
export const isNative = () => Boolean(native());
const parse = result => {
  try { return typeof result === 'string' ? JSON.parse(result) : result; }
  catch { throw new Error('本机存储返回格式异常'); }
};

export function listProviders() { return native() ? parse(native().getProviders()) : []; }
export function loadState() { return native() ? parse(native().getState()) : {}; }
export function persistState(value) {
  if (!native()) return;
  const result = parse(native().saveState(JSON.stringify(value)));
  if (result?.ok === false) throw new Error(result.error || '保存失败，请检查设备存储空间');
}
export function saveProvider(value) {
  if (!native()) throw new Error('当前是浏览器预览，请安装安卓版后接入 API');
  const result = parse(native().saveProvider(JSON.stringify(value)));
  if (result?.ok === false) throw new Error(result.error || '保存服务商失败');
  return result.provider || result;
}
export function deleteProvider(id) {
  const result = parse(native().deleteProvider(id));
  if (result?.ok === false) throw new Error(result.error || '删除失败');
}
export function copyText(text) {
  if (native()) native().copyText(String(text));
  else return navigator.clipboard.writeText(String(text));
}
export function openExternal(url) {
  if (native()) native().openExternal(url);
  else window.open(url, '_blank', 'noopener,noreferrer');
}
export function shareText(text) {
  if (native()?.shareText) native().shareText(String(text));
  else return copyText(text);
}
export function nativeRequest({ providerId, path, method = 'GET', body, expectedFileScope }) {
  const wireBody = body ? JSON.stringify(body) : '';
  if (wireBody.length > MAX_CHAT_REQUEST_BYTES || new TextEncoder().encode(wireBody).length > MAX_CHAT_REQUEST_BYTES) {
    throw new Error('发送内容过大，请减小附件或新建会话后重试');
  }
  return transport({ providerId, path, method, expectedFileScope }, wireBody);
}

export function selectedDocumentId() { return native()?.getSelectedDocumentId?.() || ''; }

export async function nativeUploadRequest(providerId, expectedBase, expectedFileScope, upload, payload, signal, onProgress) {
  const wire = upload.phase === 'complete' ? JSON.stringify({ part_ids: payload }) : payload ? await new Promise((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => reader.abort();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] || '');
    reader.onerror = () => reject(new Error('文件分片读取失败，请确认原件仍可读取'));
    reader.onabort = () => reject(new DOMException('上传已暂停', 'AbortError'));
    reader.onloadend = () => signal?.removeEventListener('abort', abort);
    if (signal?.aborted) { reject(new DOMException('上传已暂停', 'AbortError')); return; }
    signal?.addEventListener('abort', abort, { once: true });
    reader.readAsDataURL(payload);
  }) : '';
  if (signal?.aborted) throw new DOMException('上传已暂停', 'AbortError');
  const job = transport({ providerId, expectedBase, expectedFileScope, upload }, wire, onProgress);
  const abort = () => job.cancel();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const { status } = await job.ready;
    if (status < 200 || status >= 300) return { status };
    const text = await job.text();
    let data;
    try { data = JSON.parse(text); }
    catch { throw new Error('服务商未返回文件接口结果，未标记上传成功'); }
    return { status, data };
  }
  finally { signal?.removeEventListener('abort', abort); job.cancel(); }
}

function transport(metadata, wireBody, onProgress) {
  if (!native()) throw new Error('请在安卓版中接入服务商；浏览器预览不发送请求');
  const encoder = new TextEncoder();
  if (!installed) {
    window.addEventListener('coldcoffee:native', ({ detail }) => active.get(detail.id)?.event(detail));
    installed = true;
  }
  const id = `r_${crypto.randomUUID()}`;
  let controller, status = 0, headers = {}, closed = false, cancelSent = false;
  let resolveHeaders, rejectHeaders;
  const ready = new Promise((resolve, reject) => { resolveHeaders = resolve; rejectHeaders = reject; });
  const stream = new ReadableStream({
    start(value) { controller = value; },
    cancel() { cancel(false); },
  });
  function cancel(close = true) {
    if (!cancelSent) { cancelSent = true; native().cancelRequest(id); }
    if (!closed) {
      closed = true;
      if (close) { try { controller.close(); } catch { /* Consumer cancellation already closes the stream. */ } }
    }
    active.delete(id);
    rejectHeaders(new DOMException('已停止', 'AbortError'));
  }
  active.set(id, {
    event(event) {
      if (closed) return;
      if (event.type === 'headers') {
        status = event.status;
        headers = event.headers || {};
        resolveHeaders({ status, headers });
      } else if (event.type === 'progress') {
        onProgress?.(event.bytes);
      } else if (event.type === 'chunk') {
        controller.enqueue(encoder.encode(event.text || ''));
      } else if (event.type === 'done') {
        closed = true; controller.close(); active.delete(id);
      } else if (event.type === 'cancelled') {
        closed = true; controller.error(new DOMException('已停止', 'AbortError')); active.delete(id);
        rejectHeaders(new DOMException('已停止', 'AbortError'));
      } else if (event.type === 'error') {
        closed = true;
        const error = new Error(event.message || '连接失败，请检查接口地址与网络');
        controller.error(error); rejectHeaders(error); active.delete(id);
      }
    },
  });
  try { native().startRequest(JSON.stringify({ id, ...metadata }), wireBody); }
  catch (error) { active.delete(id); closed = true; controller.error(error); rejectHeaders(error); }
  return {
    id, stream, ready, cancel,
    async text() {
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let text = '';
      try {
        while (true) {
          const result = await reader.read();
          if (result.done) break;
          text += decoder.decode(result.value, { stream: true });
          if (text.length > 4 * 1024 * 1024) throw new Error('响应过大');
        }
        return text + decoder.decode();
      } finally { reader.releaseLock(); }
    },
  };
}

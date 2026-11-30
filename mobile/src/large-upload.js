// SPDX-License-Identifier: GPL-3.0-only
// OpenAI-compatible file APIs on the provider already selected in the app.
export const UPLOAD_PART_BYTES = 8 * 1024 * 1024;
export const isFileID = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const unsupported = new Set([404, 405, 501]);

export function byteLabel(value) {
  if (value < 1024) return value + ' B';
  if (value < 1024 ** 2) return (value / 1024).toFixed(1) + ' KiB';
  return value >= 1024 ** 3
    ? (value / 1024 ** 3).toFixed(2) + ' GiB'
    : (value / 1024 ** 2).toFixed(1) + ' MiB';
}

function checked(reply, message = '服务商没有确认，请稍后重试') {
  if (reply.status >= 200 && reply.status < 300 && !reply.data?.error) return reply.data;
  const status = reply.status;
  if ([401, 403].includes(status)) throw new Error('当前账号未获文件上传权限（HTTP ' + status + '）');
  if (status === 413) throw new Error('超过服务商的文件大小限制（HTTP 413）');
  if ([400, 415, 422].includes(status)) throw new Error('服务商未接受该文件类型、大小或上传参数（HTTP ' + status + '）');
  if (status === 429) throw new Error('服务商的上传频率或额度受限（HTTP 429）');
  if (status === 507) throw new Error('服务商存储空间不足（HTTP 507）');
  throw new Error(message + '（HTTP ' + status + '）');
}

function receipt(file, size) {
  if (file?.object !== 'file' || !isFileID(file.id) || file.status === 'error' ||
      (file.bytes != null && file.bytes !== size)) {
    throw new Error('服务商未返回可核对的文件凭证，未标记上传成功');
  }
  return file.id;
}

/** Only buffers a single part. A whole-file transfer uses the native document handle. */
export async function uploadFile({ file, name, mime, documentId, state, signal, send, onProgress, onMode, preferSingle = false }) {
  const size = file.size;
  if (!Number.isSafeInteger(size) || size < 0) throw new Error('无法确定文件的实际大小');
  function live() {
    if (signal?.aborted) throw new DOMException('已停止上传', 'AbortError');
  }
  async function call(op, body, progress) {
    live();
    return send(op, body, signal, progress);
  }
  if (state.id && state.expiresAt && state.expiresAt <= Date.now() / 1000) {
    state.id = '';
    state.parts = [];
    state.offset = 0;
    state.expiresAt = 0;
  }
  async function single() {
    if (!documentId) throw new Error('请点「上传文件」，从系统文件选择器重新选取原件');
    state.mode = 'single';
    onMode?.(state.mode);
    const reply = await call({ phase: 'single', name, mime, size, documentId }, null, offset => onProgress?.(offset, size));
    return unsupported.has(reply.status) ? null : receipt(checked(reply), size);
  }
  const noEndpoint = '该服务商没有可用的文件上传接口，原件未保存';
  // Small originals work with Files-only providers without negotiating Uploads.
  // Switch paths only when an endpoint explicitly does not exist.
  if ((preferSingle || size === 0) && !state.id && !state.singleUnavailable) {
    const id = await single();
    if (id) return id;
    state.singleUnavailable = true;
    state.mode = '';
  }
  if (size === 0) throw new Error(noEndpoint);
  if (!state.id && state.mode !== 'single') {
    const reply = await call({ phase: 'create', name, mime, size });
    if (unsupported.has(reply.status)) {
      if (state.singleUnavailable) throw new Error(noEndpoint);
      state.mode = 'single';
    } else {
      const upload = checked(reply);
      if (upload?.object !== 'upload' || upload.status !== 'pending' ||
          !isFileID(upload.id) || upload.bytes !== size) {
        throw new Error('服务商没有返回有效的分片会话，原件未发送');
      }
      state.id = upload.id;
      state.expiresAt = Number.isSafeInteger(upload.expires_at) ? upload.expires_at : 0;
      state.parts = [];
      state.offset = 0;
      state.mode = 'parts';
    }
  }
  if (state.mode === 'single') {
    const id = await single();
    if (!id) throw new Error(noEndpoint);
    return id;
  }
  onMode?.(state.mode);
  let offset = state.offset || 0;
  if (!isFileID(state.id) || !Number.isSafeInteger(offset) || offset < 0 || offset > size || !Array.isArray(state.parts)) {
    throw new Error('上传进度无效，请重新选取文件');
  }
  onProgress?.(offset, size);
  while (offset < size) {
    const end = offset + Math.min(UPLOAD_PART_BYTES, size - offset);
    const part = file.slice(offset, end);
    if (part.size !== end - offset) throw new Error('原件不可读取或已变化，请重新选择');
    const result = checked(await call({ phase: 'part', id: state.id }, part));
    if (result?.object !== 'upload.part' || result.upload_id !== state.id ||
        !isFileID(result.id) || state.parts.includes(result.id)) {
      throw new Error('服务商没有确认这一分片，未标记上传成功');
    }
    state.parts.push(result.id);
    state.offset = offset = end;
    onProgress?.(offset, size);
  }
  const completed = checked(await call({ phase: 'complete', id: state.id }, state.parts));
  if (completed?.object !== 'upload' || completed.id !== state.id || completed.status !== 'completed' || completed.bytes !== size) {
    throw new Error('服务商尚未确认文件完整保存');
  }
  return receipt(completed.file, size);
}

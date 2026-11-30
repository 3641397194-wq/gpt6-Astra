// SPDX-License-Identifier: GPL-3.0-only
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import { uploadLargeFile, UPLOAD_PART_BYTES } from '../src/large-upload.js';

const ok = data => ({ status: 200, data });
const upload = (bytes, id = 'upload_fixture') => ({ object: 'upload', id, status: 'pending', bytes });
const fileObject = size => ({ object: 'file', id: 'file-fixture', bytes: size });
const done = size => ({ ...upload(size), status: 'completed', file: fileObject(size) });
const part = id => ({ object: 'upload.part', upload_id: 'upload_fixture', id });
const name = 'fixture.apk', mime = 'application/vnd.android.package-archive';

test('uses the same provider’s existing Files capability only when Uploads is missing', async () => {
  const file = { size: 13 * 1024 ** 3, slice: () => assert.fail('whole-file fallback must stream by native handle') };
  const seen = [];
  const state = {};
  const input = { file, name, mime, state, documentId: 'selected_document', send(op, body) {
    seen.push(op);
    assert.equal(body ?? null, null);
    return op.phase === 'create' ? { status: 404 } : ok(fileObject(file.size));
  } };
  assert.equal(await uploadLargeFile(input), 'file-fixture');
  assert.deepEqual(seen, [
    { phase: 'create', name, mime, size: file.size },
    { phase: 'single', name, mime, size: file.size, documentId: 'selected_document' },
  ]);
  assert.equal(state.mode, 'single');
  for (const status of [401, 403, 413]) {
    await assert.rejects(uploadLargeFile({ ...input, state: {}, send: op => {
      assert.equal(op.phase, 'create', 'no fallback around provider policy');
      return { status };
    } }), /权限|大小限制/);
  }
});

test('resumes at the last acknowledged, 64-bit offset and completes with ordered part IDs', async () => {
  const start = 5 * 1024 ** 3, size = start + 31;
  const offsets = [], calls = [];
  const file = { size, slice(from, end) { offsets.push(from); return { size: end - from }; } };
  const state = { id: 'upload_fixture', mode: 'parts', offset: start, parts: ['part_prior'] };
  let fail = true;
  const send = (op, payload) => {
    calls.push(op.phase);
    if (op.phase === 'part') {
      assert.equal(op.id, state.id);
      assert.equal(payload.size, 31);
      if (fail) { fail = false; throw new Error('fixture network lost'); }
      return ok(part('part_last'));
    }
    assert.deepEqual(payload, ['part_prior', 'part_last']);
    return ok(done(size));
  };
  const input = { file, name, mime, state, send };
  await assert.rejects(uploadLargeFile(input), /network lost/);
  assert.equal(state.offset, start);
  assert.equal(await uploadLargeFile(input), 'file-fixture');
  assert.deepEqual(offsets, [start, start]);
  assert.deepEqual(calls, ['part', 'part', 'complete']);
  assert.equal(state.offset, size);
});

test('small originals use Files first and only try Uploads if Files is explicitly absent', async () => {
  const file = new Blob([new Uint8Array(321)]);
  const documentId = 'selected_document';
  const input = { file, name, mime, documentId, preferSingle: true };
  const calls = [];
  assert.equal(await uploadLargeFile({ ...input, state: {}, send(op, data) {
    calls.push(op.phase);
    assert.equal(op.documentId, documentId);
    assert.equal(data, null);
    return ok(fileObject(file.size));
  } }), 'file-fixture');
  assert.deepEqual(calls, ['single']);
  calls.length = 0;
  assert.equal(await uploadLargeFile({ ...input, state: {}, send(op, data) {
    calls.push(op.phase);
    if (op.phase === 'single') return { status: 404 };
    if (op.phase === 'create') return ok(upload(file.size));
    if (op.phase === 'part') { assert.equal(data.size, file.size); return ok(part('part-first')); }
    return ok(done(file.size));
  } }), 'file-fixture');
  assert.deepEqual(calls, ['single', 'create', 'part', 'complete']);
  calls.length = 0;
  await assert.rejects(uploadLargeFile({ ...input, state: {}, send(op) { calls.push(op.phase); return { status: 403 }; } }), /权限/);
  assert.deepEqual(calls, ['single']);
});

test('neither a foreign part nor an unconfirmed file is presented as saved', async () => {
  const file = new Blob([new Uint8Array(321)]);
  const input = { file, name, mime, documentId: 'selected' };
  const expectRejection = async (values, pattern) => {
    let calls = 0;
    await assert.rejects(uploadLargeFile({ ...input, state: {}, send() { return values[calls++]; } }), pattern);
    assert.equal(calls, values.length);
  };
  await expectRejection([ok(upload(file.size, '../not-an-id'))], /有效的分片会话/);
  await expectRejection([ok(upload(file.size)), ok({ ...part('part-1'), upload_id: 'other' })], /没有确认这一分片/);
  await expectRejection([ok(upload(file.size)), ok(part('part-1')), ok(done(file.size - 1))], /完整保存/);
  await expectRejection([ok(upload(file.size)), ok(part('part-1')), ok({ ...done(file.size), file: null })], /文件凭证/);
  await expectRejection([{ status: 404 }, { status: 404 }], /没有可用/);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(uploadLargeFile({ ...input, state: {}, signal: controller.signal,
    send: () => assert.fail('paused tasks do not send') }), { name: 'AbortError' });
});

const prefix = Buffer.from('--cc-fixture\r\nContent-Disposition: form-data; name="data"; filename="part.bin"\r\nContent-Type: application/octet-stream\r\n\r\n');
const suffix = Buffer.from('\r\n--cc-fixture--\r\n');
for (const [label, length, skip] of [
  ['24 MiB', 24 * 1024 ** 2 + 13, false],
  ['3 GiB', 3 * 1024 ** 3 + 257, process.env.COLDCOFFEE_LARGE_PROBE !== '1'],
]) {
  test('streams ' + label + ' with real Uploads HTTP requests on loopback', { timeout: 180_000, skip }, async () => {
    const pattern = Buffer.alloc(UPLOAD_PART_BYTES);
    for (let index = 0; index < pattern.length; index++) pattern[index] = index & 255;
    const source = {
      size: length,
      slice(start, end) {
        assert.equal(start % pattern.length, 0);
        assert.ok(end - start <= pattern.length);
        return { size: end - start, data: pattern.subarray(0, end - start) };
      },
    };
    const got = createHash('sha256'), expected = createHash('sha256');
    const ids = [];
    let stored = 0, peak = 0, fault;
    const server = createServer(async (request, response) => {
      try {
        assert.equal(request.method, 'POST');
        assert.equal(request.headers.authorization, 'Bearer upload-fixture');
        let output;
        if (request.url === '/v1/uploads/upload_fixture/parts') {
          assert.equal(request.headers['content-type'], 'multipart/form-data; boundary=cc-fixture');
          const expectedSize = Math.min(UPLOAD_PART_BYTES, length - stored);
          let cursor = 0, partHead = Buffer.alloc(0), partTail = Buffer.alloc(0);
          for await (const piece of request) {
            const start = cursor, end = cursor + piece.length;
            if (start < prefix.length) partHead = Buffer.concat([partHead, piece.subarray(0, Math.min(piece.length, prefix.length - start))]);
            const overlapStart = Math.max(start, prefix.length), overlapEnd = Math.min(end, prefix.length + expectedSize);
            if (overlapStart < overlapEnd) got.update(piece.subarray(overlapStart - start, overlapEnd - start));
            if (end > prefix.length + expectedSize) partTail = Buffer.concat([partTail, piece.subarray(Math.max(0, prefix.length + expectedSize - start))]);
            cursor = end;
          }
          assert.equal(cursor, prefix.length + expectedSize + suffix.length);
          assert.deepEqual(partHead, prefix);
          assert.deepEqual(partTail, suffix);
          expected.update(pattern.subarray(0, expectedSize));
          peak = Math.max(peak, expectedSize);
          stored += expectedSize;
          const id = 'part_' + ids.length;
          ids.push(id);
          output = part(id);
        } else {
          const chunks = [];
          for await (const piece of request) chunks.push(piece);
          const fields = JSON.parse(Buffer.concat(chunks));
          if (request.url === '/v1/uploads') {
            assert.deepEqual(fields, { purpose: 'user_data', bytes: length, filename: name, mime_type: mime });
            output = upload(length);
          } else {
            assert.equal(request.url, '/v1/uploads/upload_fixture/complete');
            assert.equal(stored, length);
            assert.deepEqual(fields.part_ids, ids);
            output = done(length);
          }
        }
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(output));
      } catch (cause) { fault = cause; response.writeHead(500).end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port + '/v1';
    try {
      const id = await uploadLargeFile({ file: source, name, mime, state: {}, async send(op, body, signal) {
        const headers = { authorization: 'Bearer upload-fixture', 'content-type': 'application/json' };
        let path = '/uploads', chunks;
        if (op.phase === 'part') {
          path += '/' + op.id + '/parts';
          headers['content-type'] = 'multipart/form-data; boundary=cc-fixture';
          chunks = [prefix, body.data, suffix];
        } else if (op.phase === 'complete') {
          path += '/' + op.id + '/complete';
          chunks = [Buffer.from(JSON.stringify({ part_ids: body }))];
        } else {
          chunks = [Buffer.from(JSON.stringify({ purpose: 'user_data', bytes: op.size, filename: op.name, mime_type: op.mime }))];
        }
        headers['content-length'] = String(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
        return new Promise((resolve, reject) => {
          const request = httpRequest(origin + path, { method: 'POST', headers, signal }, response => {
            let raw = '';
            response.setEncoding('utf8');
            response.on('data', text => { raw += text; });
            response.once('error', reject);
            response.once('end', () => {
              try { resolve({ status: response.statusCode, data: raw ? JSON.parse(raw) : null }); }
              catch (cause) { reject(cause); }
            });
          });
          request.once('error', reject);
          for (const chunk of chunks) request.write(chunk);
          request.end();
        });
      } });
      assert.ifError(fault);
      assert.equal(id, 'file-fixture');
      assert.equal(stored, length);
      assert.equal(ids.length, Math.ceil(length / UPLOAD_PART_BYTES));
      assert.equal(peak, UPLOAD_PART_BYTES);
      assert.equal(got.digest('hex'), expected.digest('hex'));
    } finally { await new Promise(resolve => server.close(resolve)); }
  });
}

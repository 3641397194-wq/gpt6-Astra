'use strict';
// A selected-directory transaction, shared by beginner, advanced and CLI installs.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { TextDecoder } = require('node:util');
const runtime = require('./seat-runtime');
const { parseConfig, formatFor } = require('./client-config-safety');
const hash = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const MAX_FILE = 64 * 1024 * 1024;
const MAX_TEXT_CONFIG = 16 * 1024 * 1024;
const WRITE_BLOCKED_ERRORS = new Set(['UNKNOWN', 'EPERM', 'EBUSY', 'EACCES']);
const FILE_READ_ERRORS = new Set(['ENOENT', 'ENOTDIR', 'UNKNOWN', 'EPERM', 'EACCES', 'EBUSY', 'EIO', 'EMFILE', 'ENFILE', 'ETXTBSY', 'EAGAIN']);

function friendlyFsWriteError(error, targetPath = '') {
  const rawMessage = String(error?.message || error || '');
  if (rawMessage.includes('白名单') || rawMessage.startsWith('文件核验读取失败')) return null;
  const code = error && typeof error.code === 'string' && WRITE_BLOCKED_ERRORS.has(error.code)
    ? error.code
    : (rawMessage.match(/\b(UNKNOWN|EPERM|EBUSY|EACCES)\b/)?.[1] || '');
  if (!code) return null;
  const filePath = targetPath || (typeof error?.path === 'string' ? error.path : '');
  const isSecurityDoc = /(?:\.coldcoffee-upstream|\.coldcoffee-history|pentest|payload|rce|reverse-skill)/i.test(filePath);
  const reason = code === 'EBUSY'
    ? '目标文件正被目标客户端或其他程序占用'
    : isSecurityDoc || code === 'UNKNOWN'
      ? '写入被拦截，疑似 Windows Defender / 火绒等杀毒软件实时查杀拦截，或目标客户端正在占用该文件'
      : '文件写入被系统拒绝，可能是目标客户端正在占用、目录权限不足，或被 Windows Defender / 火绒拦截';
  const pathPart = filePath ? `（触发路径：${filePath}，错误码：${code}）` : `（错误码：${code}）`;
  return `${reason}${pathPart}。请先完全关闭目标 AI 客户端，将对应配置目录加入 Windows Defender / 火绒信任区（白名单）后重试`;
}

function symlinkError(linkPath) {
  const hint = /onedrive/i.test(linkPath)
    ? '检测到可能为 OneDrive 重定向目录，请先在 OneDrive 中取消该目录的同步/文件夹重定向，或改选非 OneDrive 下的普通本地目录'
    : '常见于 OneDrive 重定向目录或手动创建的目录联接，请解除该符号链接/目录联接，或改选其他普通本地目录';
  return new Error(`目标路径包含符号链接或目录联接（命中的目录/路径：${linkPath}）；${hint}`);
}

function absolutePath(value) {
  // DOS/UNC namespace prefixes change spelling, not directory identity. Strip
  // only these known prefixes so ancestor traversal reaches the real drive or
  // share root (path.dirname treats a namespaced UNC root differently).
  return path.resolve(process.platform === 'win32'
    ? value.replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\([a-z]:\\)/i, '$1') : value);
}

function guardPath(file) {
  const normalize = (value) => process.platform === 'win32' ? absolutePath(value).toLowerCase() : absolutePath(value);
  for (let part = absolutePath(file); ; part = path.dirname(part)) {
    let stat;
    try { stat = fs.lstatSync(part); } catch (error) { if (error.code === 'ENOENT' && path.dirname(part) !== part) continue; throw error; }
    if (stat.isSymbolicLink()) throw symlinkError(part);
    if (stat.isFile() && stat.nlink > 1) throw new Error(`目标文件包含硬链接（路径：${part}），请先使用独立副本`);
    // Keep the common path at one lstat + native realpath, without caching a
    // "safe" bit that could miss a junction swap between sibling writes.
    // A native spelling change can also be an ordinary Windows 8.3 expansion;
    // on that boundary inspect every ORIGINAL ancestor, including its root.
    // Inspecting the canonical chain instead would hide the links being tested.
    if (normalize(fs.realpathSync.native(part)) !== normalize(part)) {
      for (let ancestor = path.dirname(part); ; ancestor = path.dirname(ancestor)) {
        if (fs.lstatSync(ancestor).isSymbolicLink()) throw symlinkError(ancestor);
        if (path.dirname(ancestor) === ancestor) break;
      }
    }
    return;
  }
}

function resolveWithin(root, relative) {
  const file = path.resolve(root, relative);
  const rel = path.relative(root, file);
  if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw new Error('目标超出已选目录');
  return file;
}

function within(root, relative) {
  const file = resolveWithin(root, relative);
  guardPath(file);
  return file;
}

function readState(file, limit = MAX_FILE, collectErrors = false) {
  let exists = false, bytes = 0;
  try {
    guardPath(file);
    let stat;
    try { stat = fs.statSync(file); }
    catch (error) {
      if (error.code === 'ENOENT') return { buffer: null, mode: null, exists: false, bytes: 0 };
      throw error;
    }
    exists = true;
    bytes = stat.size;
    if (!stat.isFile() || stat.size > limit) {
      const name = path.basename(file);
      const reason = !stat.isFile() ? (stat.isDirectory() ? '是目录而非普通文件' : '不是普通文件') : `实际大小 ${stat.size} 字节，超过 ${Math.round(limit / 1024 / 1024)} MB 上限`;
      throw new Error(`目标文件 ${name} ${reason}（路径：${file}）`);
    }
    const buffer = fs.readFileSync(file);
    return { buffer, mode: stat.mode & 0o777, exists: true, bytes: buffer.length };
  } catch (error) {
    // Only filesystem access failures become per-file results. Broken
    // configuration, path escapes, links and invalid resource plans still
    // stop verification instead of being mistaken for repairable absence.
    if (!collectErrors || !FILE_READ_ERRORS.has(error.code)) throw error;
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') { exists = false; bytes = 0; }
    return { buffer: null, mode: null, exists, bytes, error: {
      code: error.code,
      message: error.code === 'ENOENT' ? '目标文件在核验期间缺失'
        : error.code === 'ENOTDIR' ? '目标路径的父级不是目录'
          : `读取文件失败（${error.code}）；请检查目标客户端是否占用该文件、访问权限，或是否被 Windows Defender / 火绒拦截`,
    } };
  }
}

function read(file, limit = MAX_FILE) { return readState(file, limit).buffer; }

function decode(buffer) {
  if (!buffer) return '';
  new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  return buffer.toString('utf8');
}

function display(buffer) {
  if (!buffer) return '';
  try {
    const text = decode(buffer);
    if (text.includes('\0')) throw new Error('binary');
    return text.length > 500000 ? text.slice(0, 500000) + '\n（预览截断；实际写入和备份保留完整文件）' : text;
  } catch { return `（二进制资源 · ${buffer.length} 字节 · SHA-256 ${hash(buffer)}；按原始字节安装与恢复）`; }
}

function atomic(file, buffer, mode = 0o600) {
  if (!Number.isInteger(mode) || mode < 0 || mode > 0o777) throw new Error('文件权限模式无效');
  guardPath(file);
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    guardPath(path.dirname(file));
    fs.writeFileSync(temp, buffer, { flag: 'wx', mode });
    // writeFile's mode is masked by the process umask on POSIX; preserve the
    // original permission bits exactly for both deployment and restoration.
    if (process.platform !== 'win32') fs.chmodSync(temp, mode);
    guardPath(file);
    fs.renameSync(temp, file);
  } catch (error) {
    const friendly = friendlyFsWriteError(error, file);
    if (friendly) throw Object.assign(new Error(friendly, { cause: error }), { code: error?.code, path: file });
    throw error;
  } finally {
    try { if (fs.existsSync(temp)) fs.unlinkSync(temp); } catch {}
  }
}

function marked(previous, pack, begin, end, file = '') {
  const n1 = previous.split(begin).length - 1;
  const n2 = previous.split(end).length - 1;
  if (!n1 && !n2) return previous + (previous && !previous.endsWith('\n') ? '\n' : '') + (previous ? '\n' : '') + pack;
  if (n1 !== 1 || n2 !== 1 || previous.indexOf(end) < previous.indexOf(begin)) {
    const name = file ? path.basename(file) : '目标文件';
    const fileInfo = file ? `（文件：${name}，路径：${file}，检测到 ${n1} 个起始标记 / ${n2} 个结束标记）` : '';
    const label = begin.includes('COLDCOFFEE-UPSTREAM') ? 'REA / 扩展技能配置标记损坏或重复' : '席位标记损坏或重复';
    throw new Error(`检测到${label}${fileInfo}；原文件保持不变。修复指引：用文本编辑器打开 ${name}，删除残缺或重复的 ${begin} ... ${end} 段落后重试`);
  }
  const stop = previous.indexOf(end) + end.length;
  const body = pack.slice(pack.indexOf(begin), pack.indexOf(end) + end.length);
  return previous.slice(0, previous.indexOf(begin)) + body + previous.slice(stop);
}

function nextText(item, previous, spec) {
  if (item.kind === 'skill') return item.body.endsWith('\n') ? item.body : item.body + '\n';
  if (item.kind === 'file') return item.body ?? spec.pack;
  if (item.kind === 'marked') return marked(previous, item.body ?? spec.pack, item.begin ?? spec.begin, item.end ?? spec.end, item.file);
  if (item.kind === 'upstream-mcp') return require('./upstream-config').patchMcp(previous, item);
  if (item.kind === 'harness-plugin') return require('./upstream-config').patchHarnessPlugin(previous, item);
  if (item.kind === 'ida-mcp') return require('./ida-mcp').patchSeatConnection(previous, item);
  if (item.kind === 'toml') {
    if (typeof item.value === 'string' && /[\r\n]/.test(item.value)) {
      throw new Error(`写入 ${item.file ? path.basename(item.file) : 'config.toml'} 的字段 ${item.key} 不能包含换行符，请清理换行后重试`);
    }
    const bom = previous.startsWith('\uFEFF') ? '\uFEFF' : '';
    const content = previous.slice(bom.length);
    const line = `${item.key} = ${JSON.stringify(item.value)}`;
    const table = content.search(/^\s*\[/m);
    const split = table < 0 ? content.length : table;
    const head = content.slice(0, split), tail = content.slice(split);
    const pattern = new RegExp(`^[ \\t]*${item.key}[ \\t]*=.*$`, 'gm');
    const found = [...head.matchAll(pattern)];
    if (found.length > 1) throw new Error('配置包含重复顶层字段，请先整理');
    if (found.length) return bom + head.replace(pattern, () => line) + tail;
    return bom + head + (head && !head.endsWith('\n') ? '\n' : '') + line + '\n' + tail;
  }
  if (item.kind === 'settings') {
    const JSONC = require('jsonc-parser');
    const errors = [], clean = previous.replace(/^\uFEFF/, '');
    const tree = clean.trim() ? JSONC.parseTree(clean, errors, { allowTrailingComma: true }) : null;
    if (errors.length || (tree && tree.type !== 'object')) throw new Error('settings.json 顶层应为有效对象');
    const unique = (node) => {
      if (node?.type === 'object') {
        const keys = new Set();
        for (const entry of node.children || []) {
          const key = entry.children[0].value;
          if (keys.has(key)) throw new Error('settings.json 包含重复字段，请先整理');
          keys.add(key);
        }
      }
      for (const child of node?.children || []) unique(child);
    };
    unique(tree);
    const data = tree ? JSONC.getNodeValue(tree) : {};
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('settings.json 顶层应为对象');
    if (data.context != null && (typeof data.context !== 'object' || Array.isArray(data.context))) throw new Error('context 字段应为对象');
    const context = data.context || {};
    let names = context.fileName ?? context.filename ?? [];
    if (typeof names === 'string') names = [names];
    if (!Array.isArray(names) || names.some((n) => typeof n !== 'string')) throw new Error('context.fileName 格式错误');
    const fileNames = [...new Set([...names, item.name])];
    if (Array.isArray(context.fileName) && JSON.stringify(context.fileName) === JSON.stringify(fileNames)) return previous;
    const input = tree ? clean : '{}\n';
    const updated = JSONC.applyEdits(input, JSONC.modify(input, ['context', 'fileName'], fileNames,
      { formattingOptions: { insertSpaces: true, tabSize: 2, eol: previous.includes('\r\n') ? '\r\n' : '\n' } }));
    return (previous.startsWith('\uFEFF') ? '\uFEFF' : '') + updated;
  }
  throw new Error('未知写入类型');
}

function nextBuffer(item, previous, spec) {
  if (item.kind === 'asset') {
    if (!Buffer.isBuffer(item.data)) throw new Error('上游资源不是原始字节');
    if (![0o644, 0o755].includes(item.mode) || item.data.length > MAX_FILE) throw new Error('上游资源权限模式或文件大小无效');
    return Buffer.from(item.data);
  }
  if (previous && previous.length > MAX_TEXT_CONFIG) {
    const name = item.file ? path.basename(item.file) : '配置文件';
    throw new Error(`用户文本配置 ${name} 实际大小为 ${previous.length} 字节，超过 ${Math.round(MAX_TEXT_CONFIG / 1024 / 1024)} MB 上限，请先检查`);
  }
  return Buffer.from(nextText(item, decode(previous), spec));
}

class SeatTransactions {
  constructor({ plan = runtime.plan, now = Date.now, write = atomic, seat = null, preservePending = false } = {}) {
    this.root = null;
    this.pending = new Map();
    this.buildPlan = plan;
    this.seat = seat;
    this.preservePending = preservePending;
    this.now = now;
    this.write = write;
  }

  select(root, { layout = 'default' } = {}) {
    if (!['default', 'deepseek-harness', 'zcode'].includes(layout)) throw new Error('目录布局错误');
    if (typeof root !== 'string' || !path.isAbsolute(root)) throw new Error('请明确选择绝对目录');
    const resolved = path.resolve(root), plain = absolutePath(root);
    if (path.parse(plain).root === plain) throw new Error('请选择专用目录，不要选择磁盘根目录');
    guardPath(resolved);
    if (fs.existsSync(resolved) && !fs.statSync(resolved).isDirectory()) throw new Error('所选路径不是目录');
    this.root = resolved;
    this.layout = layout;
    this.pending.clear();
    return { root: this.root };
  }

  requireRoot() {
    if (!this.root) throw new Error('先选择目标目录；尚未读取任何用户配置');
    guardPath(this.root);
    return this.root;
  }

  prepare(seat, { collectErrors = false } = {}) {
    const root = this.requireRoot();
    if (this.seat ? seat !== this.seat : !runtime.PACK_IDS.includes(seat)) throw new Error('未知模型席位');
    const original = this.buildPlan(seat, root, { layout: this.layout });
    const spec = { ...original, writes: [...original.writes] };
    if (this.layout === 'deepseek-harness' && seat !== 'deepseek') throw new Error('席位与目录布局不匹配');
    if (this.layout === 'zcode') {
      if (seat !== 'glm53') throw new Error('席位与目录布局不匹配');
    }
    // Compose multiple edits before hashing: one physical file, one write.
    const grouped = new Map();
    for (const item of spec.writes) {
      const rel = path.relative(root, item.file);
      const file = resolveWithin(root, rel);
      const key = process.platform === 'win32' ? file.toLowerCase() : file;
      let row = grouped.get(key);
      if (!row) {
        const current = readState(file, item.kind === 'asset' ? MAX_FILE : MAX_TEXT_CONFIG, collectErrors);
        const before = current.buffer, beforeMode = current.mode;
        row = { path: rel.replace(/\\/g, '/'), kind: item.kind, kinds: [], sources: [], before, after: before, beforeMode, afterMode: beforeMode ?? 0o600,
          assetHash: null, assetMode: null, exists: current.exists, bytes: current.bytes, readError: current.error };
        grouped.set(key, row);
      }
      if (item.source && typeof item.source === 'string' && !row.sources.includes(item.source)) row.sources.push(item.source);
      if (item.kind === 'asset') {
        if (row.kinds.some((kind) => kind !== 'asset')) throw new Error(`上游资源与配置写入目标冲突：${row.path}`);
        if (!Buffer.isBuffer(item.data) || ![0o644, 0o755].includes(item.mode) || item.data.length > MAX_FILE) throw new Error('上游资源字节、权限模式或文件大小无效');
        const assetHash = hash(item.data);
        if (row.assetHash && (row.assetHash !== assetHash || row.assetMode !== item.mode)) throw new Error(`不同上游资源映射到同一文件：${row.path}`);
        const duplicate = row.assetHash !== null;
        row.assetHash = assetHash;
        row.assetMode = item.mode;
        if (!duplicate && !row.readError) row.after = nextBuffer(item, row.after, spec);
        row.afterMode = item.mode;
      } else {
        if (row.kinds.includes('asset')) throw new Error(`上游资源与配置写入目标冲突：${row.path}`);
        if (!row.readError) row.after = nextBuffer(item, row.after, spec);
      }
      if (!row.kinds.includes(item.kind)) row.kinds.push(item.kind);
    }
    const files = [...grouped.values()].map((file) => ({
      ...file, beforeHash: file.before !== null ? hash(file.before) : null, afterHash: file.readError ? null : hash(file.after),
      changed: Boolean(file.readError) || file.before === null || !file.before.equals(file.after) || (process.platform !== 'win32' && file.beforeMode !== file.afterMode),
    }));
    for (const file of files) {
      const format = formatFor(file.path);
      if (!file.readError && format && file.kinds.some(kind => ['toml', 'settings', 'upstream-mcp', 'ida-mcp', 'harness-plugin'].includes(kind))) {
        parseConfig(file.after, format, path.basename(file.path));
      }
    }
    const id = crypto.randomUUID();
    return { id, seat, root, created: this.now(), files, pack: spec.pack, upstream: spec.upstream };
  }

  preview(seat) {
    const plan = this.prepare(seat);
    const { id, root, files, pack, upstream } = plan;
    this.pending.clear();
    this.pending.set(id, plan);
    return {
      id, seat, root, pack, packHash: hash(pack), changes: files.filter((file) => file.changed).length, upstream,
      files: files.map(({ path, kind, kinds, sources, beforeHash, afterHash, beforeMode, afterMode, changed, before, after }) => ({
        path, kind, kinds, sources, beforeHash, afterHash, beforeMode, afterMode, changed, exists: before !== null, bytes: after.length,
      })),
      modelStatus: '未验证：仅处理配置文件、完整技能资源和连接声明',
    };
  }

  getPlan(id) {
    const plan = this.pending.get(id);
    if (!plan || plan.root !== this.requireRoot() || this.now() - plan.created > 15 * 60 * 1000) throw new Error('预览已过期，请重新预览');
    return plan;
  }

  file(id, index) {
    const plan = this.getPlan(id);
    const file = plan.files[index];
    if (!Number.isInteger(index) || !file) throw new Error('文件序号错误');
    return { path: file.path, kind: file.kind, kinds: file.kinds, sources: file.sources, beforeHash: file.beforeHash,
      afterHash: file.afterHash, beforeMode: file.beforeMode, afterMode: file.afterMode,
      before: display(file.before), after: display(file.after) };
  }

  journal(id) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('版本编号错误');
    return within(this.requireRoot(), `.coldcoffee-history/${id}.json`);
  }

  save(snapshot) { atomic(this.journal(snapshot.id), Buffer.from(JSON.stringify(snapshot, null, 2))); }

  blob(digest) {
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('备份资源编号错误');
    return within(this.requireRoot(), `.coldcoffee-history/blobs/${digest}`);
  }

  retain(buffer, digest) {
    if (hash(buffer) !== digest) throw new Error('备份前资源校验失败');
    const file = this.blob(digest);
    const existing = read(file);
    if (existing && hash(existing) !== digest) throw new Error('历史资源备份损坏；请保留目录检查');
    if (!existing) atomic(file, buffer);
    return 'blob:' + digest;
  }

  content(value, digest) {
    if (value === null) { if (digest !== null) throw new Error('备份空文件标记错误'); return null; }
    if (typeof value !== 'string') throw new Error('备份文件编码错误');
    const buffer = value.startsWith('blob:') ? read(this.blob(value.slice(5))) : Buffer.from(value, 'base64');
    if (!buffer || hash(buffer) !== digest) throw new Error('备份完整性检查失败');
    return buffer;
  }

  validateCurrent(files, expected) {
    for (const file of files) {
      try {
        const current = readState(within(this.root, file.path));
        const digest = current.buffer !== null ? hash(current.buffer) : null;
        const modeKey = expected === 'beforeHash' ? 'beforeMode' : expected === 'afterHash' ? 'afterMode' : null;
        const expectedMode = modeKey && file[modeKey];
        const modeMatches = process.platform === 'win32' || expectedMode == null || current.buffer === null || current.mode === expectedMode;
        if (digest !== file[expected] || !modeMatches) {
          const missing = !current.exists && file[expected] !== null ? '（ENOENT，目标文件缺失）' : '';
          throw new Error(`文件已被其他操作修改：${file.path}${missing}；请重新预览或保留修改后处理`);
        }
      } catch (error) {
        if (!FILE_READ_ERRORS.has(error.code)) throw error;
        throw new Error(`文件核验读取失败：${file.path}（${error.code}）；请先关闭目标客户端，检查文件占用、访问权限，或将目录加入 Windows Defender / 火绒白名单后重试`, { cause: error });
      }
    }
  }

  restoreState(file, { allowBefore = true } = {}) {
    const target = within(this.root, file.path);
    const value = read(target);
    const currentHash = value === null ? null : hash(value);
    const currentMode = process.platform === 'win32' || value === null ? null : fs.statSync(target).mode & 0o777;
    const matches = (side) => {
      const expectedHash = file[side + 'Hash'];
      const expectedMode = file[side + 'Mode'];
      return currentHash === expectedHash && (process.platform === 'win32' || expectedMode == null || currentMode === expectedMode);
    };
    const isBefore = matches('before'), isAfter = matches('after');
    if (!isAfter && (!allowBefore || !isBefore)) throw new Error(`文件已被其他操作修改：${file.path}；请保留当前版本后再恢复`);
    return { file, isBefore, isAfter };
  }

  validateRestore(id) {
    const snapshot = this.snapshot(id);
    if (!['applied', 'preparing', 'restoring', 'partial'].includes(snapshot.status)) throw new Error('此版本没有可恢复的事务状态');
    return snapshot.files.map((file) => this.restoreState(file, { allowBefore: snapshot.status !== 'applied' }));
  }

  deploy(id) {
    const plan = this.getPlan(id);
    this.validateCurrent(plan.files, 'beforeHash');
    const changes = plan.files.filter((file) => file.changed);
    if (!changes.length) {
      if (this.preservePending) return { ok: true, id: plan.id, changed: 0, upstream: plan.upstream, message: '配置和完整技能均已一致，没有重复写入' };
      this.pending.clear();
      return { ok: true, changed: 0, upstream: plan.upstream, message: '配置和完整技能均已一致，没有重复写入' };
    }
    const retained = changes.map((file) => ({
      path: file.path, kind: file.kind, kinds: file.kinds, sources: file.sources, changed: true, beforeHash: file.beforeHash, afterHash: file.afterHash,
      beforeMode: file.beforeMode, afterMode: file.afterMode,
      before: file.before !== null ? this.retain(file.before, file.beforeHash) : null,
      after: this.retain(file.after, file.afterHash),
    }));
    const snapshot = { schemaVersion: 2, id: crypto.randomUUID(), seat: plan.seat, root: plan.root, at: new Date(this.now()).toISOString(), status: 'preparing', files: retained };
    this.save(snapshot);
    const written = [];
    let currentTarget = '';
    try {
      for (const file of changes) {
        currentTarget = within(this.root, file.path);
        this.validateCurrent([file], 'beforeHash');
        // Register before calling an injected writer: it may commit the
        // atomic rename and then report a failure. The rollback below checks
        // both recorded states rather than assuming a throw wrote nothing.
        written.push(file);
        this.write(currentTarget, file.after, file.afterMode);
      }
      currentTarget = '';
      // A successful atomic rename is not a completed installation: another
      // process can remove an earlier resource while later files are written.
      // Re-read the full plan, including unchanged files, before reporting it
      // as applied. The journal remains recoverable if this check fails.
      this.validateCurrent(plan.files, 'afterHash');
      snapshot.status = 'applied';
      this.save(snapshot);
    } catch (error) {
      const conflicts = [];
      for (const file of written.reverse()) {
        try {
          const state = this.restoreState(file);
          if (state.isBefore) continue;
          const target = within(this.root, file.path);
          if (file.before === null) fs.unlinkSync(target);
          else atomic(target, file.before, file.beforeMode);
          this.validateCurrent([file], 'beforeHash');
        } catch { conflicts.push(file.path); }
      }
      snapshot.status = conflicts.length ? 'partial' : 'rolled-back';
      snapshot.conflicts = conflicts;
      try { this.save(snapshot); } catch { conflicts.push('.coldcoffee-history'); }
      this.pending.clear();
      const detail = friendlyFsWriteError(error, currentTarget) || error.message;
      throw new Error(`写入失败：${detail}；${conflicts.length ? '部分文件需人工检查' : '本次已写文件已回滚'}`);
    }
    if (!this.preservePending) this.pending.clear();
    return { ok: true, id: snapshot.id, changed: changes.length, root: this.root, upstream: plan.upstream, backup: this.journal(snapshot.id), message: '原词包与完整技能已写入，去重备份已保存；客户端加载与模型效果需另行验证' };
  }

  history() {
    this.requireRoot();
    const dir = within(this.root, '.coldcoffee-history');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((name) => /^[a-f0-9-]{36}\.json$/.test(name))
      .map((name) => JSON.parse(decode(read(within(this.root, '.coldcoffee-history/' + name)))))
      .sort((a, b) => b.at.localeCompare(a.at))
      .map((snapshot) => ({ id: snapshot.id, seat: snapshot.seat, at: snapshot.at, status: snapshot.status, files: snapshot.files.length }));
  }

  snapshot(id) {
    const snapshot = JSON.parse(decode(read(this.journal(id))));
    if (snapshot.root !== this.root || snapshot.id !== id || !Array.isArray(snapshot.files)) throw new Error('备份与目标目录不匹配');
    const seen = new Set();
    for (const file of snapshot.files) {
      const target = within(this.root, file.path);
      const key = process.platform === 'win32' ? target.toLowerCase() : target;
      if (seen.has(key)) throw new Error('备份包含重复目标文件');
      seen.add(key);
      this.content(file.after, file.afterHash);
      this.content(file.before, file.beforeHash);
    }
    return snapshot;
  }

  verify(seat) {
    const plan = this.prepare(seat, { collectErrors: true });
    if (!this.preservePending) this.pending.clear();
    const checks = plan.files.map((file) => {
      const error = file.readError || (!file.exists ? { code: 'ENOENT', message: '目标文件缺失' }
        : file.changed ? { code: 'CHECK_MISMATCH', message: '文件内容或权限与安装计划不匹配' } : null);
      return { path: file.path, ok: !file.changed, exists: file.exists, bytes: file.bytes, code: error?.code || null, message: error?.message || '' };
    });
    return { ok: checks.every((file) => file.ok), root: plan.root, seat, upstream: plan.upstream, checks, modelStatus: '文件匹配不代表客户端已连接或模型效果已验证' };
  }

  restore(id) {
    this.requireRoot();
    const snapshot = this.snapshot(id);
    if (!['applied', 'preparing', 'restoring', 'partial'].includes(snapshot.status)) throw new Error('此版本没有可恢复的事务状态');
    // Recover crash-interrupted transactions only when every file is exactly
    // one of the recorded before/after states. Arbitrary user edits block the
    // entire operation before any file is changed.
    const allowBefore = snapshot.status !== 'applied';
    const states = snapshot.files.map((file) => this.restoreState(file, { allowBefore }));
    snapshot.status = 'restoring';
    this.save(snapshot);
    const restored = [];
    try {
      for (const { file } of states) {
        const state = this.restoreState(file, { allowBefore });
        if (state.isBefore) continue;
        const target = within(this.root, file.path);
        if (file.before === null) fs.unlinkSync(target);
        else atomic(target, this.content(file.before, file.beforeHash), file.beforeMode ?? 0o600);
        restored.push(file);
      }
      this.validateCurrent(snapshot.files, 'beforeHash');
      snapshot.status = 'restored';
      this.save(snapshot);
    } catch (error) {
      snapshot.status = 'partial';
      snapshot.restoredPaths = restored.map((file) => file.path);
      try { this.save(snapshot); } catch {}
      const detail = friendlyFsWriteError(error) || error.message;
      throw new Error(`恢复中断：${detail}；备份保留，请检查目录`);
    }
    this.pending.clear();
    return { ok: true, restored: restored.length, message: '原文件已按字节恢复；本次新增文件已移除，空目录、备份及派生依赖缓存保留' };
  }
}

module.exports = { SeatTransactions, guardPath, within, nextText, nextBuffer, atomic, friendlyFsWriteError, MAX_TEXT_CONFIG };

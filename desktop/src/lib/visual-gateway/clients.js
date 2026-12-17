'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { openCodeTarget, openCodeConfig } = require('./opencode-config');
const { guardPath, atomic, friendlyFsWriteError } = require('../seat-transactions');
const { clientHome, parseConfig, formatFor, validateCodexReferences, localizeCodexCatalogue, CODEX_CATALOGUE } = require('../client-config-safety');
const { deepseekHarnessHome } = require('../deepseek-home');
const MAX_CONFIG_BYTES = 16 * 1024 * 1024;
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const read = file => fs.existsSync(file) ? fs.readFileSync(file) : null;
const digest = data => data === null ? null : hash(data);
const hasUtf8Bom = buffer => Buffer.isBuffer(buffer) && buffer.length >= 3 && buffer[0] === 0xEF && buffer[1] === 0xBB && buffer[2] === 0xBF;
const stripUtf8Bom = buffer => hasUtf8Bom(buffer) ? buffer.subarray(3) : buffer;
function writeSafe(file, data, options) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data, options);
  } catch (error) {
    const friendly = friendlyFsWriteError(error, file);
    if (friendly) throw Object.assign(new Error(friendly, { cause: error }), { code: error?.code, path: file });
    throw error;
  }
}
function locate(resolve) {
  try { return resolve(); } catch (error) { return { root: '', pathError: error.message }; }
}

function filesUnder(root, id) {
  const names = id === 'codex' ? ['config.toml', CODEX_CATALOGUE] : id === 'claude' ? ['settings.json'] : ['config.yaml', 'cordis.patch.yml', '.env', '.credentials.yaml'];
  if (id === 'deepseek' && fs.existsSync(path.join(root, 'profiles'))) {
    for (const dir of fs.readdirSync(path.join(root, 'profiles'), { withFileTypes: true })) {
      if (dir.isDirectory() && !dir.isSymbolicLink() && /^[\w.-]+$/.test(dir.name)) names.push(`profiles/${dir.name}/cordis.patch.yml`);
    }
  }
  return names;
}
function ensureFile(file) {
  guardPath(file);
  const st = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!st) return;
  const name = path.basename(file);
  if (st.isSymbolicLink()) {
    throw new Error(`配置文件类型或大小有误：${name} 是符号链接/目录联接（路径：${file}），请替换为普通本地文件后重试`);
  }
  if (!st.isFile()) {
    const kind = st.isDirectory() ? '目录而非普通文件' : '非常规文件';
    throw new Error(`配置文件类型或大小有误：${name} 是${kind}（实际大小 ${st.size} 字节，路径：${file}），请检查目标软件配置`);
  }
  if (st.size > MAX_CONFIG_BYTES) {
    const limitMb = Math.round(MAX_CONFIG_BYTES / 1024 / 1024);
    throw new Error(`配置文件类型或大小有误：${name} 实际大小为 ${st.size} 字节，超过安全上限 ${limitMb} MB（${MAX_CONFIG_BYTES} 字节，路径：${file}），请检查目标软件配置`);
  }
}
class ClientConnector {
  constructor({ directory, engine, home = os.homedir(), env = process.env }) {
    this.directory = directory; this.engine = engine; this.plans = new Map(); this.home = home; this.planning = false;
    const scratch = path.join(engine.directory, 'engine-home');
    this.clients = [
      { id: 'codex', engineId: 'codex', name: 'Codex', ...locate(() => clientHome('codex', env, home)), scratch: path.join(scratch, '.codex'), restart: '在 Codex 中新建会话；桌面端请重新打开。' },
      { id: 'claude', engineId: 'claude', name: 'Claude Code', ...locate(() => clientHome('claude', env, home)), scratch: path.join(scratch, '.claude'), restart: '重新打开 Claude Code，再新建会话。' },
      { id: 'deepseek', engineId: 'dsh', name: 'DeepSeek Harness', root: deepseekHarnessHome({ env, home }), scratch: path.join(scratch, '.dsh'), restart: '重新打开 Harness，在新会话中选择冷咖啡网关模型。' },
      { id: 'opencode', name: 'OpenCode', ...locate(() => openCodeTarget(home, env)), supportsSkills: false, restart: '保持冷咖啡工作台运行，重新打开 OpenCode。在 /models 中选择「冷咖啡本机网关」下的模型。' },
    ];
  }
  client(id) { const client = this.clients.find(c => c.id === id); if (!client) throw new Error('请先选择支持自动接入的软件'); if (client.pathError) throw new Error(client.pathError); return client; }
  list() { return this.clients.map(({ id, name, root, restart, pathError, supportsSkills = true }) => {
    if (pathError) return { id, name, detected: false, connected: false, restart, supportsSkills, error: pathError };
    const latest = this.latest(id);
    let connected = latest?.status === 'applied', canRestore = false, error = '';
    if (connected) {
      try {
        const states = latest.writes.map(w => {
          const file = this.managedFile(this.client(id), w);
          const bytes = this.checkedRead(file);
          if (digest(bytes) !== w.after) throw new Error('接入配置已变更或丢失，请重新预览连接');
          return { w, bytes };
        });
        // A legacy config can be byte-intact even though a separate catalogue
        // is missing. It is then disconnected but its good backup can recover it.
        canRestore = states.length > 0;
        for (const { w, bytes } of states) this.validate(id, w.relative, bytes);
      } catch (failure) { connected = false; error = failure.message; }
    }
    return { id, name, detected: fs.existsSync(root), restart, supportsSkills, connected, canRestore, model: connected ? latest.model : '', needsReconnect: latest?.status === 'applied' && (!connected || latest.port !== this.engine.port), ...(error ? { error } : {}) };
  }); }
  managedFile(client, row) {
    if (typeof row?.relative !== 'string' || typeof row.file !== 'string') throw new Error('备份记录的目标路径有误');
    const expected = path.resolve(client.root, row.relative), relative = path.relative(client.root, expected);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) || path.resolve(row.file) !== expected) throw new Error('备份记录的目标路径有误');
    return expected;
  }
  latest(id) {
    if (!fs.existsSync(this.directory)) return null;
    return fs.readdirSync(this.directory).filter(n => /^[a-f0-9-]{36}$/.test(n)).map(n => {
      try { return JSON.parse(fs.readFileSync(path.join(this.directory, n, 'manifest.json'), 'utf8')); } catch { return null; }
    }).filter(m => m?.client === id && typeof m.time === 'string' && Array.isArray(m.writes)).sort((a, b) => b.time.localeCompare(a.time))[0] || null;
  }
  checkedRead(file) { ensureFile(file); return read(file); }
  validate(id, relative, bytes, options = {}) {
    const client = this.client(id);
    const format = formatFor(relative);
    if (id === 'codex' && relative === 'config.toml' && bytes !== null) {
      return validateCodexReferences(bytes, { root: client.root, home: this.home, scratch: client.scratch, read: file => this.checkedRead(file), ...options });
    }
    if (bytes !== null && format) parseConfig(bytes, format, `${client.name} ${relative}`);
    return [];
  }
  proposedOpenCodeChanges(client, model, context) {
    const relative = client.filename();
    const files = client.candidates.map(relative => {
      const file = path.join(client.root, relative);
      ensureFile(file);
      return { relative, file, before: read(file) };
    });
    const { file, before } = files.find(candidate => candidate.relative === relative);
    const after = openCodeConfig(relative, files, model, this.engine.url + '/v1', context);
    const writes = digest(before) === digest(after) ? [] : [{ relative, file, before, after }];
    return { writes, target: { relative, port: this.engine.port, files } };
  }
  previewOpenCode(model, context) {
    // Keep the working UI's pending plan intact, and expose no config bytes or paths.
    const { writes, target } = this.proposedOpenCodeChanges(this.client('opencode'), model, context);
    const file = ['opencode.json', 'opencode.jsonc'].includes(target.relative) ? target.relative : '自定义 OpenCode 配置文件';
    return { file, change: !writes.length ? 'unchanged' : writes[0].before === null ? 'create' : 'backup-and-update' };
  }
  async plan(id, model, context) {
    if (this.planning) throw new Error('另一个客户端配置正在预览，请等待本次完成');
    this.planning = true; this.plans.clear();
    try { return await this.buildPlan(id, model, context); }
    finally { this.planning = false; }
  }
  async buildPlan(id, model, context) {
    const client = this.client(id);
    const port = this.engine.port;
    if (!/^[a-z][a-z0-9-]*\/.+/.test(model) || /[\r\n\x00-\x1f]/.test(model) || model.startsWith('local-demo/')) throw new Error('请选择已验证中转的真实模型');
    if (id === 'opencode') {
      const { writes, target } = this.proposedOpenCodeChanges(client, model, context);
      return this.recordPlan(client, model, writes, target);
    }
    // Reuse the complete upstream native configuration adapter in its isolated
    // home. Only a reviewed, hash-checked transaction reaches the real client.
    const seeded = new Set([...filesUnder(client.scratch, id), ...filesUnder(client.root, id)]);
    const originals = new Map(), dependencies = [];
    const location = { root: client.root, home: this.home, scratch: client.scratch };
    for (const relative of seeded) {
      const original = path.join(client.root, relative), target = path.join(client.scratch, relative);
      ensureFile(original); ensureFile(target);
      const before = read(original);
      originals.set(relative, { relative, file: original, before });
      const input = id === 'codex' && relative === 'config.toml' && before !== null
        ? localizeCodexCatalogue(before, location) : before;
      dependencies.push(...this.validate(id, relative, input, { deferGeneratedCatalog: true }));
      if (input !== null) {
        const seededBytes = formatFor(relative) ? stripUtf8Bom(input) : input;
        writeSafe(target, seededBytes, { mode: 0o600 });
      }
      else if (fs.existsSync(target)) fs.unlinkSync(target);
    }
    fs.mkdirSync(client.scratch, { recursive: true });
    await this.engine.api('agents/rescan', {});
    await this.engine.api('set', { Agent: client.engineId, Field: 'model', Value: model });
    const names = new Set([...seeded, ...filesUnder(client.scratch, id)]);
    const writes = [];
    for (const relative of names) {
      const source = path.join(client.scratch, relative), file = path.join(client.root, relative);
      ensureFile(source); ensureFile(file);
      const before = originals.get(relative)?.before ?? null;
      let after = read(source);
      if (before !== null && hasUtf8Bom(before) && after !== null && after.equals(stripUtf8Bom(before))) after = before;
      if (id === 'codex' && relative === 'config.toml' && after !== null) after = localizeCodexCatalogue(after, location);
      if (digest(read(file)) !== digest(before)) throw new Error('目标软件在预览期间更新了配置，请重新预览后连接');
      if (after !== null && digest(before) !== digest(after)) writes.push({ relative, file, before, after });
    }
    const changes = new Map(writes.map(w => [w.file, w.after]));
    const effectiveRead = file => changes.has(file) ? changes.get(file) : this.checkedRead(file);
    for (const relative of names) dependencies.push(...this.validate(id, relative, effectiveRead(path.join(client.root, relative)), { read: effectiveRead }));
    // Install generated dependencies before the config that refers to them.
    writes.sort((a, b) => Number(a.relative === 'config.toml') - Number(b.relative === 'config.toml'));
    if (port !== this.engine.port) throw new Error('本机网关端口发生变化，请重新预览');
    return this.recordPlan(client, model, writes, { port, files: [...originals.values(), ...dependencies.filter(d => !changes.has(d.file))] });
  }
  recordPlan(client, model, writes, target) {
    this.plans.clear();
    if (!writes.length) return { unchanged: true, client: client.id, name: client.name, files: [], message: '当前配置已经接入这个模型' };
    const plan = { id: crypto.randomUUID(), client: client.id, model, time: Date.now(), writes, restart: client.restart, target };
    this.plans.set(plan.id, plan);
    return { id: plan.id, client: client.id, name: client.name, model, files: writes.map(w => ({ name: w.relative, action: w.before === null ? '新建' : '备份并更新' })), restart: client.restart };
  }
  deploy(planId) {
    if (this.planning) throw new Error('客户端配置正在预览，请稍后连接');
    const plan = this.plans.get(planId);
    if (!plan || Date.now() - plan.time > 5 * 60 * 1000) throw new Error('接入预览已过期，请重新检查');
    if (plan.target && ((plan.client === 'opencode' && plan.target.relative !== this.client(plan.client).filename()) || plan.target.port !== this.engine.port)) throw new Error('客户端配置位置或本机端口刚刚发生变化，请重新预览后连接');
    for (const w of plan.target?.files || plan.writes) { ensureFile(w.file); if (digest(read(w.file)) !== digest(w.before)) throw new Error('目标软件刚刚更新了配置，请重新预览后连接'); }
    const changes = new Map(plan.writes.map(w => [w.file, w.after]));
    const effectiveRead = file => changes.has(file) ? changes.get(file) : this.checkedRead(file);
    for (const w of plan.writes) this.validate(plan.client, w.relative, w.after, { read: effectiveRead });
    const folder = path.join(this.directory, plan.id); fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const manifest = { id: plan.id, client: plan.client, model: plan.model, port: this.engine.port, time: new Date().toISOString(), status: 'preparing', writes: [] };
    for (const [index, w] of plan.writes.entries()) {
      if (w.before !== null) writeSafe(path.join(folder, `${index}.backup`), w.before, { mode: 0o600 });
      manifest.writes.push({ relative: w.relative, file: w.file, before: digest(w.before), after: digest(w.after), beforeMode: w.before === null ? null : fs.statSync(w.file).mode & 0o777, backup: w.before === null ? null : `${index}.backup` });
    }
    const record = () => writeSafe(path.join(folder, 'manifest.json'), JSON.stringify(manifest), { mode: 0o600 }); record();
    let done = 0;
    try {
      for (const w of plan.writes) {
        ensureFile(w.file);
        if (digest(read(w.file)) !== digest(w.before)) throw new Error('目标软件刚刚更新了配置，请重新预览后连接');
        atomic(w.file, w.after, w.before === null ? 0o600 : fs.statSync(w.file).mode & 0o777); done++;
      }
      for (const w of plan.writes) if (digest(this.checkedRead(w.file)) !== digest(w.after)) throw new Error('写入后文件核验失败；请检查占用或系统保护记录');
      if (plan.client === 'codex') {
        const file = path.join(this.client('codex').root, 'config.toml');
        this.validate('codex', 'config.toml', this.checkedRead(file));
      }
      manifest.status = 'applied'; record(); this.plans.delete(plan.id);
      return { ok: true, client: plan.client, model: plan.model, files: plan.writes.map(w => w.relative), restart: plan.restart, backup: plan.id };
    } catch (error) {
      let conflicted = false;
      for (const w of plan.writes.slice(0, done).reverse()) {
        try {
          if (digest(this.checkedRead(w.file)) !== digest(w.after)) { conflicted = true; continue; }
          if (w.before === null) fs.unlinkSync(w.file); else atomic(w.file, w.before);
        } catch { conflicted = true; }
      }
      manifest.status = conflicted ? 'partial' : 'rolled-back'; record(); throw error;
    }
  }
  restore(id) {
    if (this.planning) throw new Error('客户端配置正在预览，请稍后恢复');
    const client = this.client(id); const manifest = this.latest(id);
    if (manifest?.status !== 'applied') throw new Error('这个软件尚无接入备份');
    const folder = path.join(this.directory, manifest.id);
    const restored = new Map();
    for (const w of manifest.writes) {
      this.managedFile(client, w);
      if (w.backup !== null && !/^\d+\.backup$/.test(w.backup)) throw new Error('备份记录的目标路径有误');
      ensureFile(w.file); if (digest(read(w.file)) !== w.after) throw new Error('接入后配置又发生了变化，请先在目标软件中检查，备份已保留');
      const bytes = w.backup === null ? null : this.checkedRead(path.join(folder, w.backup));
      if (digest(bytes) !== w.before) throw new Error('备份校验未通过');
      restored.set(w.file, bytes);
    }
    const restoredRead = file => restored.has(file) ? restored.get(file) : this.checkedRead(file);
    for (const w of manifest.writes) this.validate(id, w.relative, restoredRead(w.file), { read: restoredRead });
    if (id === 'codex') this.validate(id, 'config.toml', restoredRead(path.join(client.root, 'config.toml')), { read: restoredRead });
    const completed = [];
    try {
      for (const w of [...manifest.writes].reverse()) {
        if (digest(this.checkedRead(w.file)) !== w.after) throw new Error('恢复期间配置发生了变化；原备份保留');
        const current = this.checkedRead(w.file);
        if (w.backup === null) fs.unlinkSync(w.file);
        else atomic(w.file, restored.get(w.file), w.beforeMode ?? 0o600);
        completed.push({ ...w, current });
      }
      for (const w of manifest.writes) if (digest(this.checkedRead(w.file)) !== w.before) throw new Error('恢复后文件核验失败；原备份保留');
    } catch (error) {
      let conflict = false;
      for (const w of completed.reverse()) {
        try {
          if (digest(this.checkedRead(w.file)) !== w.before) { conflict = true; continue; }
          atomic(w.file, w.current);
        } catch { conflict = true; }
      }
      if (conflict) { manifest.status = 'partial'; fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest), { mode: 0o600 }); }
      throw error;
    }
    manifest.status = 'restored'; fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest), { mode: 0o600 });
    return { ok: true, client: id };
  }
}
module.exports = { ClientConnector, filesUnder, ensureFile, MAX_CONFIG_BYTES };

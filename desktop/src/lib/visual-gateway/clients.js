'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { openCodeTarget, openCodeConfig } = require('./opencode-config');
const { guardPath, atomic, friendlyFsWriteError } = require('../seat-transactions');
const { clientHome, parseConfig, formatFor, validateCodexReferences, localizeCodexCatalogue, inspectCodexGatewayConfig, lintCodexProvider, CODEX_CATALOGUE } = require('../client-config-safety');
const { deepseekHarnessHome } = require('../deepseek-home');
const MAX_CONFIG_BYTES = 16 * 1024 * 1024;
const CODEX_ACTIVE_PROCESS_WARNING = '检测到旧 Codex 进程未退出，请彻底关闭重开否则将继续消耗官方额度/旧配置';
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
function parseCodexProcessOutput(stdout, { platform = process.platform, selfPid = process.pid, parentPid = process.ppid } = {}) {
  const processes = [];
  const seen = new Set();
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (platform === 'win32') {
      const match = /^"([^"]+)","(\d+)"/.exec(line);
      if (!match) continue;
      const imageName = match[1].trim();
      const pid = Number(match[2]);
      if (!Number.isInteger(pid) || pid <= 0 || pid === selfPid || pid === parentPid || seen.has(pid)) continue;
      if (/^codex(?:[-_.\s].*)?\.exe$/i.test(imageName)) {
        seen.add(pid);
        processes.push({ pid, name: imageName });
      }
      continue;
    }
    const match = /^(\d+)\s+(.*)$/.exec(line);
    if (!match) continue;
    const pid = Number(match[1]);
    const cmdline = match[2].trim();
    if (!Number.isInteger(pid) || pid <= 0 || pid === selfPid || pid === parentPid || seen.has(pid)) continue;
    if (/(?:coldcoffee|coldbrew|playwright|electron-builder)/i.test(cmdline)) continue;
    if (/(?:^|\/)Codex\.app\/Contents\/MacOS\/Codex(?:\s|$)/i.test(cmdline)) {
      seen.add(pid);
      processes.push({ pid, name: 'Codex' });
      continue;
    }
    const tokens = cmdline.split(/\s+/);
    const exe = path.posix.basename(tokens[0] || '');
    if (/^(?:ps|pgrep|grep|rg|awk|sed)$/i.test(exe)) continue;
    if (/^codex(?:[-_.](?:cli|desktop|app|darwin|linux|aarch64|arm64|x86_64|x64).*)?$/i.test(exe)) {
      seen.add(pid);
      processes.push({ pid, name: exe });
      continue;
    }
    if (/^(?:node|nodejs|bun|deno|env)$/i.test(exe)) {
      const script = tokens.slice(1, 5).find(token => !token.startsWith('-') && /(?:^|\/)codex(?:\.[cm]?js)?$/i.test(token) && !/(?:^|\/)test-|\.test\./i.test(token));
      if (script) {
        seen.add(pid);
        processes.push({ pid, name: path.posix.basename(script) });
      }
    }
  }
  return {
    running: processes.length > 0,
    processes: processes.slice(0, 8),
    warning: processes.length > 0 ? CODEX_ACTIVE_PROCESS_WARNING : '',
  };
}

function detectActiveCodexProcesses({ platform = process.platform, execFileImpl = execFile, timeoutMs = 1200, selfPid = process.pid, parentPid = process.ppid } = {}) {
  const command = platform === 'win32' ? 'tasklist' : 'ps';
  const args = platform === 'win32' ? ['/FO', 'CSV', '/NH'] : ['-eo', 'pid=,args='];
  return new Promise(resolve => {
    let settled = false;
    let child = null;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      resolve(result);
    };
    const empty = { running: false, processes: [], warning: '' };
    const guard = setTimeout(() => {
      try { child?.kill?.(); } catch {}
      finish(empty);
    }, Math.max(50, timeoutMs) + 200);
    try {
      child = execFileImpl(command, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 512 * 1024 }, (error, stdout) => {
        if (error) return finish(empty);
        try { finish(parseCodexProcessOutput(stdout, { platform, selfPid, parentPid })); }
        catch { finish(empty); }
      });
    } catch {
      finish(empty);
    }
  });
}

class ClientConnector {
  constructor({ directory, engine, home = os.homedir(), env = process.env, detectProcesses = null }) {
    this.directory = directory; this.engine = engine; this.plans = new Map(); this.home = home; this.planning = false;
    this.detectProcesses = typeof detectProcesses === 'function' ? detectProcesses : detectActiveCodexProcesses;
    const scratch = path.join(engine.directory, 'engine-home');
    this.clients = [
      { id: 'codex', engineId: 'codex', name: 'Codex', ...locate(() => clientHome('codex', env, home)), scratch: path.join(scratch, '.codex'), restart: '在 Codex 中新建会话；桌面端请重新打开。' },
      { id: 'claude', engineId: 'claude', name: 'Claude Code', ...locate(() => clientHome('claude', env, home)), scratch: path.join(scratch, '.claude'), restart: '重新打开 Claude Code，再新建会话。' },
      { id: 'deepseek', engineId: 'dsh', name: 'DeepSeek Harness', root: deepseekHarnessHome({ env, home }), scratch: path.join(scratch, '.dsh'), restart: '重新打开 Harness，在新会话中选择冷咖啡网关模型。' },
      { id: 'opencode', name: 'OpenCode', ...locate(() => openCodeTarget(home, env)), supportsSkills: false, restart: '保持冷咖啡工作台运行，重新打开 OpenCode。在 /models 中选择「冷咖啡本机网关」下的模型。' },
    ];
  }
  client(id) { const client = this.clients.find(c => c.id === id); if (!client) throw new Error('请先选择支持自动接入的软件'); if (client.pathError) throw new Error(client.pathError); return client; }
  engineRunning() {
    if (typeof this.engine?.status === 'function') {
      return this.engine.status()?.running === true && Number(this.engine.port) > 0;
    }
    return Number(this.engine?.port) > 0;
  }
  inspectRestoreWarnings(id, manifest) {
    if (id !== 'codex' || manifest?.status !== 'applied') return [];
    const row = manifest.writes.find(w => w.relative === 'config.toml');
    if (!row || !row.backup || !/^\d+\.backup$/.test(row.backup)) return [];
    try {
      const backupFile = path.join(this.directory, manifest.id, row.backup);
      const bytes = this.checkedRead(backupFile);
      if (bytes === null) return [];
      return lintCodexProvider(bytes).warnings;
    } catch {
      return [];
    }
  }
  async detectRunningProcesses(id) {
    if (id !== 'codex') return { running: false, processes: [], warning: '' };
    try {
      const result = await this.detectProcesses();
      if (result && typeof result === 'object' && result.running) {
        return {
          running: true,
          processes: Array.isArray(result.processes) ? result.processes : [],
          warning: result.warning || CODEX_ACTIVE_PROCESS_WARNING,
        };
      }
    } catch {}
    return { running: false, processes: [], warning: '' };
  }
  list() { return this.clients.map(({ id, name, root, restart, pathError, supportsSkills = true }) => {
    if (pathError) return { id, name, detected: false, connected: false, canRestore: false, needsReconnect: false, reconnectReason: '', restart, supportsSkills, error: pathError };
    const latest = this.latest(id);
    const applied = latest?.status === 'applied';
    const running = this.engineRunning();
    const enginePort = Number(this.engine?.port) || 0;
    let connected = applied, canRestore = false, error = '', configuredPort = Number(latest?.port) || 0;
    if (applied) {
      try {
        if (id === 'codex') {
          let allByteIntact = latest.writes.length > 0;
          const states = latest.writes.map(w => {
            const file = this.managedFile(this.client(id), w);
            const bytes = this.checkedRead(file);
            const exact = digest(bytes) === w.after;
            if (!exact) allByteIntact = false;
            return { w, bytes, exact };
          });
          // A legacy config can be byte-intact even though a separate catalogue
          // is missing. It is then disconnected but its good backup can recover it.
          canRestore = allByteIntact;
          for (const { w, bytes, exact } of states) {
            if (bytes === null) throw new Error('接入配置已变更或丢失，请重新预览连接');
            if (w.relative !== 'config.toml' && !exact) throw new Error('接入配置已变更或丢失，请重新预览连接');
            this.validate(id, w.relative, bytes);
          }
          const configState = states.find(s => s.w.relative === 'config.toml');
          if (configState) {
            const info = inspectCodexGatewayConfig(configState.bytes);
            if (info.isMagpie) {
              configuredPort = info.port;
            } else if (!configState.exact) {
              throw new Error('接入配置已变更或丢失，请重新预览连接');
            }
          } else {
            const configBytes = this.checkedRead(path.join(root, 'config.toml'));
            if (configBytes !== null) {
              this.validate(id, 'config.toml', configBytes);
              const info = inspectCodexGatewayConfig(configBytes);
              if (info.isMagpie) configuredPort = info.port;
            }
          }
        } else {
          const states = latest.writes.map(w => {
            const file = this.managedFile(this.client(id), w);
            const bytes = this.checkedRead(file);
            if (digest(bytes) !== w.after) throw new Error('接入配置已变更或丢失，请重新预览连接');
            return { w, bytes };
          });
          canRestore = states.length > 0;
          for (const { w, bytes } of states) this.validate(id, w.relative, bytes);
        }
      } catch (failure) { connected = false; error = failure.message; }
    }
    let reconnectReason = '';
    if (applied) {
      if (!connected) reconnectReason = 'config-changed';
      else if (!running) reconnectReason = 'engine-offline';
      else if (configuredPort > 0 && configuredPort !== enginePort) reconnectReason = 'port-changed';
    }
    const needsReconnect = reconnectReason === 'port-changed' || reconnectReason === 'config-changed';
    const restoreWarnings = canRestore ? this.inspectRestoreWarnings(id, latest) : [];
    return {
      id, name, detected: fs.existsSync(root), restart, supportsSkills, connected, canRestore,
      model: connected ? latest.model : '', needsReconnect, reconnectReason,
      ...(restoreWarnings.length ? { restoreWarnings } : {}),
      ...(error ? { error } : {}),
    };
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
    let preflightWarnings = [];
    if (id === 'codex') {
      const originalConfig = originals.get('config.toml')?.before ?? null;
      if (originalConfig !== null) {
        try { preflightWarnings = lintCodexProvider(originalConfig).warnings; } catch {}
      }
    }
    if (port !== this.engine.port) throw new Error('本机网关端口发生变化，请重新预览');
    return this.recordPlan(client, model, writes, { port, files: [...originals.values(), ...dependencies.filter(d => !changes.has(d.file))] }, preflightWarnings);
  }
  recordPlan(client, model, writes, target, warnings = []) {
    this.plans.clear();
    if (!writes.length) return { unchanged: true, client: client.id, name: client.name, files: [], message: '当前配置已经接入这个模型', ...(warnings.length ? { warnings } : {}) };
    const plan = { id: crypto.randomUUID(), client: client.id, model, time: Date.now(), writes, restart: client.restart, target };
    this.plans.set(plan.id, plan);
    return { id: plan.id, client: client.id, name: client.name, model, files: writes.map(w => ({ name: w.relative, action: w.before === null ? '新建' : '备份并更新' })), restart: client.restart, ...(warnings.length ? { warnings } : {}) };
  }
  syncApplied(id) {
    if (this.planning) throw new Error('客户端配置正在预览，请稍后刷新');
    const client = this.client(id);
    const manifest = this.latest(id);
    if (manifest?.status !== 'applied') return { ok: false, updated: false };
    const folder = path.join(this.directory, manifest.id);
    let updated = false;
    const nextWrites = manifest.writes.map(w => {
      const file = this.managedFile(client, w);
      const bytes = this.checkedRead(file);
      if (bytes === null) throw new Error('接入配置已丢失，请重新接入');
      this.validate(id, w.relative, bytes);
      if (id === 'codex' && w.relative === 'config.toml') {
        const info = inspectCodexGatewayConfig(bytes);
        if (!info.isMagpie || (manifest.port > 0 && info.port !== manifest.port)) {
          throw new Error('安装技能后配置未指向当前网关，请重新预览连接');
        }
      }
      const nextAfter = digest(bytes);
      if (nextAfter !== w.after) updated = true;
      return { ...w, after: nextAfter };
    });
    if (updated) {
      manifest.writes = nextWrites;
      writeSafe(path.join(folder, 'manifest.json'), JSON.stringify(manifest), { mode: 0o600 });
    }
    return { ok: true, updated };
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
    let restoreWarnings = [];
    if (id === 'codex') {
      const restoredConfig = restoredRead(path.join(client.root, 'config.toml'));
      this.validate(id, 'config.toml', restoredConfig, { read: restoredRead });
      if (restoredConfig !== null) {
        try { restoreWarnings = lintCodexProvider(restoredConfig).warnings; } catch {}
      }
    }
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
    return { ok: true, client: id, ...(restoreWarnings.length ? { warnings: restoreWarnings } : {}) };
  }
}
module.exports = { ClientConnector, filesUnder, ensureFile, MAX_CONFIG_BYTES, detectActiveCodexProcesses, parseCodexProcessOutput, CODEX_ACTIVE_PROCESS_WARNING };

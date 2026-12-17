'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { readConfig } = require('./config-store');
const PIN = require('./upstream.json');
const PORT_CANDIDATES = Object.freeze([3436, 3437, 3438, 13436, 13437]);

async function tryBindPort(port) {
  const server = net.createServer();
  try {
    server.listen(port, '127.0.0.1');
    await once(server, 'listening');
    const bound = server.address().port;
    await new Promise(resolve => server.close(resolve));
    return bound;
  } catch (error) {
    try { server.close(); } catch {}
    throw error;
  }
}

async function freePort(preferred = 0, options = {}) {
  const bind = options.bind || tryBindPort;
  if (!preferred) return bind(0);
  const retries = Math.max(1, Number(options.retries ?? 3));
  const retryDelayMs = Math.max(0, Number(options.retryDelayMs ?? 120));
  for (let attempt = 0; attempt < retries; attempt++) {
    try { return await bind(preferred); }
    catch {
      if (attempt + 1 < retries && retryDelayMs > 0) {
        await new Promise(resolve => setTimeout(resolve, retryDelayMs));
      }
    }
  }
  const candidates = Array.isArray(options.candidates) ? options.candidates : PORT_CANDIDATES;
  for (const candidate of candidates) {
    if (!candidate || candidate === preferred) continue;
    try { return await bind(candidate); } catch {}
  }
  return bind(0);
}

function shouldPersistPort(port, anchorPort, candidates = PORT_CANDIDATES) {
  if (!Number.isInteger(port) || port <= 0) return false;
  if (!anchorPort) return true;
  return port === anchorPort || candidates.includes(port);
}

function forceKillProcess(child, { platform = process.platform, spawnSyncImpl = spawnSync } = {}) {
  if (!child) return;
  if (platform === 'win32' && Number.isInteger(child.pid) && child.pid > 0) {
    try {
      spawnSyncImpl('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        timeout: 3000,
        stdio: 'ignore',
      });
    } catch {}
  }
  try { child.kill('SIGKILL'); } catch {}
}
function isolatedEnvironment({ directory, home, config, webKey, source = process.env }) {
  const inherited = /^(?:PATH|PATHEXT|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|PROGRAMFILES(?:\(X86\))?|PROGRAMDATA|LANG|LC_[A-Z_]+|TZ|SSL_CERT_FILE|SSL_CERT_DIR|(?:HTTP|HTTPS|ALL|NO)_PROXY)$/i;
  const env = Object.fromEntries(Object.entries(source).filter(([key]) => inherited.test(key)));
  const tmp = path.join(directory, 'tmp');
  return Object.assign(env, { HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local'), TMP: tmp, TEMP: tmp, TMPDIR: tmp,
    XDG_CONFIG_HOME: config, XDG_CACHE_HOME: path.join(directory, 'cache'), XDG_DATA_HOME: path.join(home, '.local', 'share'), XDG_STATE_HOME: path.join(home, '.local', 'state'),
    CODEX_HOME: path.join(home, '.codex'), CODEX_SQLITE_HOME: path.join(home, '.codex'), CLAUDE_CONFIG_DIR: path.join(home, '.claude'), DSH_HOME: path.join(home, '.dsh'),
    MAGPIE_NO_ACCOUNTS: '1', DO_NOT_TRACK: '1', MAGPIE_WEB_KEY: webKey, MAGPIE_THEME: 'dark', MAGPIE_PARTNERS: 'off' });
}
class MagpieEngine {
  constructor({ directory, resources, port = 3436, stopGraceMs = 2500, forceKillWaitMs = 1500, forceKill = forceKillProcess }) {
    this.directory = directory; this.resources = resources; this.preferredPort = port;
    this.stopGraceMs = stopGraceMs; this.forceKillWaitMs = forceKillWaitMs; this.forceKill = forceKill;
    this.process = null; this.starting = null; this.webKey = crypto.randomBytes(32).toString('hex');
    this.port = 0; this.webPort = 0; this.error = ''; this.logs = []; this.stopping = false;
    this.startedAt = 0; this.bootCount = 0; this.lastTraceAt = 0;
  }
  async start() {
    if (this.starting) return this.starting;
    if (this.process && this.ready) return this.status();
    this.starting = this.boot().finally(() => { this.starting = null; }); return this.starting;
  }
  async boot() {
    const platform = `${process.platform}-${process.arch}`;
    const pin = PIN.binaries[platform];
    if (!pin) throw new Error('此平台的网关核心尚未准备');
    const binary = path.join(this.resources, platform, process.platform === 'win32' ? 'magpie.exe' : 'magpie');
    if (!fs.existsSync(binary)) throw new Error('网关核心尚未打包，请先准备固定版本资源');
    const digest = crypto.createHash('sha256').update(fs.readFileSync(binary)).digest('hex');
    if (digest !== pin.sha256) throw new Error('网关核心校验未通过，请重新准备资源');
    const home = path.join(this.directory, 'engine-home');
    const config = path.join(this.directory, 'config');
    for (const dir of [home, path.join(config, 'magpie'), path.join(home, 'AppData', 'Roaming'), path.join(home, 'AppData', 'Local')]) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    // Isolate every client path: Magpie's background catalog maintenance must
    // never rewrite real client configs. Explicit customer writes use clients.js.
    const env = isolatedEnvironment({ directory: this.directory, home, config, webKey: this.webKey });
    fs.mkdirSync(env.TMPDIR, { recursive: true, mode: 0o700 });
    const settings = path.join(config, 'magpie', 'settings.json');
    const saved = readConfig(settings, {});
    const previous = saved.value;
    if (saved.recovered) this.configWarning = '网关设置格式损坏，已保留原文件备份并恢复默认设置。';
    fs.writeFileSync(settings, JSON.stringify({ ...previous, lang: 'zh', theme: 'dark', noAccountDiscovery: true, noStats: true, noAutoUpdate: true, autoRestart: false, gatewayMode: 'on' }), { mode: 0o600 });
    const portFile = path.join(this.directory, 'gateway-port.json');
    let savedPort = 0;
    try { savedPort = Number(JSON.parse(fs.readFileSync(portFile, 'utf8')).port) || 0; } catch {}
    const anchorPort = savedPort || this.preferredPort;
    this.port = await freePort(anchorPort); this.webPort = await freePort();
    this.portChanged = savedPort > 0 && this.port !== savedPort;
    env.MAGPIE_ADDR = `127.0.0.1:${this.port}`;
    this.url = `http://127.0.0.1:${this.port}`; this.webUrl = `http://127.0.0.1:${this.webPort}`;
    this.error = ''; this.ready = false; this.stopping = false;
    const child = spawn(binary, ['web', '--addr', `127.0.0.1:${this.webPort}`, '--no-open', '--gateway'], { cwd: this.directory, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    this.process = child;
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { this.logs.push(chunk.toString().replaceAll(this.webKey, '[local-control]')); if (this.logs.length > 30) this.logs.shift(); });
    child.on('error', () => { this.error = '网关核心启动失败'; });
    child.on('exit', () => { if (this.process === child) { this.process = null; this.ready = false; this.startedAt = 0; if (!this.stopping) this.error = '网关核心已停止，请点击重新启动'; } });
    const limit = Date.now() + 30000;
    while (Date.now() < limit) {
      if (!this.process || this.error) throw new Error(this.error || '网关启动中断');
      try {
        await this.api('gateway/trace');
        this.ready = true;
        this.startedAt = Date.now();
        this.bootCount += 1;
        this.lastTraceAt = this.startedAt;
        if (shouldPersistPort(this.port, anchorPort)) {
          fs.writeFileSync(portFile, JSON.stringify({ port: this.port }), { mode: 0o600 });
        }
        return this.status();
      } catch { await new Promise(resolve => setTimeout(resolve, 150)); }
    }
    await this.stop(); throw new Error('网关启动超时，请重试');
  }
  async api(endpoint, body) {
    if (!this.webUrl || !/^[a-z0-9/?&=_.%-]+$/i.test(endpoint)) throw new Error('网关控制请求有误');
    const response = await fetch(`${this.webUrl}/api/${endpoint}`, { method: body === undefined ? 'GET' : 'POST', headers: { cookie: `magpie_web_${this.webPort}=${this.webKey}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok) { let message = ''; try { message = (await response.json()).error || ''; } catch {} throw new Error(message || `网关操作失败（${response.status}）`); }
    if (response.status === 204) return {};
    const data = await response.json();
    if (endpoint === 'gateway/trace') this.lastTraceAt = Date.now();
    return data;
  }
  status() {
    const running = !!this.process && !!this.ready;
    return {
      running, version: PIN.version, port: this.port, url: this.url || '',
      portChanged: this.portChanged === true, error: this.error, isolated: true,
      accountsDiscovery: false, license: 'MIT',
      uptimeMs: running && this.startedAt > 0 ? Math.max(0, Date.now() - this.startedAt) : 0,
      bootCount: this.bootCount,
      lastTraceAt: this.lastTraceAt || 0,
      portPool: [...PORT_CANDIDATES],
    };
  }
  async stop() {
    this.stopping = true; this.ready = false; this.startedAt = 0;
    const child = this.process;
    if (!child) return;
    const waitWithTimeout = (promise, ms) => new Promise(resolve => {
      let settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; resolve(false); } }, ms);
      if (typeof timer.unref === 'function') timer.unref();
      promise.then(() => { if (!settled) { settled = true; clearTimeout(timer); resolve(true); } });
    });
    const alreadyExited = child.exitCode !== null || child.signalCode !== null;
    if (!alreadyExited) {
      const ended = once(child, 'exit').catch(() => {});
      try { child.kill(); } catch {}
      const exited = await waitWithTimeout(ended, this.stopGraceMs);
      if (!exited && child.exitCode === null && child.signalCode === null) {
        this.forceKill(child);
        await waitWithTimeout(ended, this.forceKillWaitMs);
      }
    }
    if (this.process === child) this.process = null;
  }
}
module.exports = { MagpieEngine, freePort, isolatedEnvironment, PORT_CANDIDATES, shouldPersistPort, forceKillProcess };

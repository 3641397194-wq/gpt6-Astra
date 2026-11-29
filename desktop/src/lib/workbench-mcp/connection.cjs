'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { invocation } = require('./protocol.cjs');

const RUNTIME = 'workbench-mcp.runtime.json';
const PIPE_PREFIX = '\\\\.\\pipe\\coldcoffee-workbench-mcp-';
const PIPE_DIR = 'cc-mcp-';
const AUTH_TOKEN = /^[a-f0-9]{64}$/;
const APP_NAME = '冷咖啡破甲工作台';
const isWindows = process.platform === 'win32';

function defaultUserData() {
  const home = os.homedir();
  const root = isWindows ? process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
    : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
      : path.isAbsolute(process.env.XDG_CONFIG_HOME || '') ? process.env.XDG_CONFIG_HOME : path.join(home, '.config');
  return path.join(root, APP_NAME);
}

function readRuntime(userData) {
  const file = path.join(userData, RUNTIME);
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.size > 4096 || !isWindows && ((st.mode & 0o077) !== 0 || st.uid !== process.getuid())) {
    throw new Error('Invalid local MCP descriptor');
  }
  const descriptor = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (descriptor?.version !== 1 || typeof descriptor.token !== 'string' || descriptor.token.length !== 64 ||
      !AUTH_TOKEN.test(descriptor.token) || typeof descriptor.address !== 'string') {
    throw new Error('Invalid local MCP descriptor');
  }
  if (isWindows) {
    if (!descriptor.address.startsWith(PIPE_PREFIX) || !/^[a-f0-9]{32}$/.test(descriptor.address.slice(PIPE_PREFIX.length))) {
      throw new Error('Invalid local MCP pipe');
    }
  } else {
    const dir = path.dirname(descriptor.address);
    if (!path.isAbsolute(descriptor.address) || path.basename(descriptor.address) !== 'mcp.sock' ||
        !path.basename(dir).startsWith(PIPE_DIR)) throw new Error('Invalid local MCP socket');
    const parent = fs.lstatSync(dir);
    const socket = fs.lstatSync(descriptor.address);
    if (!parent.isDirectory() || parent.uid !== process.getuid() || (parent.mode & 0o077) !== 0 ||
        !socket.isSocket() || socket.uid !== process.getuid()) throw new Error('Invalid local MCP socket');
  }
  return descriptor;
}

async function readJson(stream, maxBytes) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('MCP message too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
}

async function startBridge({ userData, call }) {
  const token = crypto.randomBytes(32).toString('hex');
  // Unix domain sockets have a short byte-length limit (104 on macOS).
  // A portable/profile-specific temp directory can exceed it before bind().
  const proposed = path.join(os.tmpdir(), PIPE_DIR + '123456', 'mcp.sock');
  const socketRoot = !isWindows && Buffer.byteLength(proposed) > 100 ? '/tmp' : os.tmpdir();
  const dir = isWindows ? null : fs.mkdtempSync(path.join(socketRoot, PIPE_DIR));
  const address = isWindows ? PIPE_PREFIX + crypto.randomBytes(16).toString('hex') : path.join(dir, 'mcp.sock');
  const auth = Buffer.from('Bearer ' + token);
  const file = path.join(userData, RUNTIME);
  const temp = path.join(userData, RUNTIME + '.' + crypto.randomUUID() + '.tmp');
  const server = http.createServer({ requestTimeout: 5000, headersTimeout: 5000, maxHeaderSize: 4096 }, async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', connection: 'close' });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST' || req.url !== '/invoke' || req.headers.origin) {
      return send(404, { ok: false });
    }
    const value = Buffer.from(req.headers.authorization || '');
    if (value.length !== auth.length || !crypto.timingSafeEqual(value, auth)) return send(403, { ok: false });
    let input;
    try { input = await readJson(req, 4096); }
    catch { return send(400, { ok: false }); }
    const args = invocation(input?.name, input?.args);
    if (args === null) return send(400, { ok: false });
    try { send(200, await call(input.name, args)); }
    catch { send(200, { ok: false, message: '工作台暂未就绪，请稍后重试。' }); }
  });
  server.maxConnections = 12;
  server.setTimeout(5500, socket => socket.destroy());
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    server.close(() => { if (dir) try { fs.rmdirSync(dir); } catch {} });
    server.closeAllConnections();
    try {
      const st = fs.lstatSync(file);
      if (st.isFile() && st.size <= 4096 && JSON.parse(fs.readFileSync(file, 'utf8')).token === token) fs.unlinkSync(file);
    } catch {}
    try { fs.unlinkSync(temp); } catch {}
  }
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(address, () => { server.removeListener('error', reject); resolve(); });
    });
    server.on('error', close);
    server.unref();
    fs.mkdirSync(userData, { recursive: true, mode: 0o700 });
    fs.writeFileSync(temp, JSON.stringify({ version: 1, address, token }), { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, file);
    return { close, get active() { return !closed && server.listening; } };
  } catch (error) {
    close();
    throw error;
  }
}

function callBridge(userData, name, args) {
  const { address, token } = readRuntime(userData);
  const body = Buffer.from(JSON.stringify({ name, args }));
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath: address, path: '/invoke', method: 'POST', agent: false,
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', 'content-length': body.length } },
    async res => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('Local MCP request rejected')); return; }
      try { resolve(await readJson(res, 256 * 1024)); }
      catch (error) { reject(error); }
    });
    req.on('error', reject);
    req.setTimeout(4500, () => req.destroy(new Error('Local MCP request timed out')));
    req.end(body);
  });
}

module.exports = { RUNTIME, defaultUserData, startBridge, callBridge };

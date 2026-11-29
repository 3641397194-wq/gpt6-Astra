'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { startBridge } = require('./connection.cjs');

const CLIENT_FILES = ['cli.cjs', 'connection.cjs', 'protocol.cjs'];

function materializeClient(userData, clientSource) {
  // Portable apps can be unpacked into a different temporary folder each time.
  // A Codex registration must refer to a stable, per-user copy of the client.
  const directory = path.join(userData, 'workbench-mcp-client');
  fs.mkdirSync(directory, { mode: 0o700, recursive: true });
  if (!fs.lstatSync(directory).isDirectory()) throw new Error('MCP 客户端目录异常，请在工作台数据目录中检查。');
  for (const name of CLIENT_FILES) {
    const bytes = fs.readFileSync(path.join(clientSource, name));
    const target = path.join(directory, name);
    const prior = fs.lstatSync(target, { throwIfNoEntry: false });
    if (prior?.isFile() && prior.size === bytes.length && fs.readFileSync(target).equals(bytes)) continue;
    const next = path.join(directory, '.' + randomUUID() + '.tmp');
    try {
      fs.writeFileSync(next, bytes, { flag: 'wx', mode: 0o600 });
      fs.renameSync(next, target);
    } finally {
      try { fs.unlinkSync(next); } catch {}
    }
  }
  return path.join(directory, 'cli.cjs');
}

function createDesktopMcp({ userData, clientSource, call, platform = process.platform }) {
  let bridge, starting, disposed = false;
  const status = () => ({ enabled: bridge?.active === true, starting: !!starting && !bridge?.active });

  async function enable() {
    if (disposed) throw new Error('工作台正在退出。');
    if (bridge?.active) return status();
    if (!starting) {
      starting = startBridge({ userData, call }).then(next => {
        if (disposed) next.close();
        else bridge = next;
      }).finally(() => { starting = undefined; });
    }
    await starting;
    return status();
  }

  async function disable() {
    try { await starting; } catch {}
    bridge?.close();
    bridge = undefined;
    return status();
  }

  function close() {
    disposed = true;
    bridge?.close();
    bridge = undefined;
  }

  function command() {
    if (!bridge?.active) throw new Error('请先在工作台开启本机 MCP。');
    const script = materializeClient(userData, clientSource);
    const shell = platform === 'win32' ? 'PowerShell' : '终端';
    const quote = platform === 'win32'
      ? value => "'" + value.replaceAll("'", "''") + "'"
      : value => "'" + value.replaceAll("'", "'\"'\"'") + "'";
    return { shell, command: 'codex mcp add coldcoffee -- node ' + quote(script) + ' --user-data ' + quote(userData) };
  }

  return { status, enable, disable, close, command };
}

module.exports = { createDesktopMcp };

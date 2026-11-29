'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const asar = require('@electron/asar');

const root = path.resolve(__dirname, '..'), dist = path.join(root, 'dist');
let executable, resources;
if (process.platform === 'win32') {
  const dir = path.join(dist, 'win-unpacked');
  executable = path.join(dir, fs.readdirSync(dir).find(name => name.endsWith('.exe') && name !== 'elevate.exe'));
  resources = path.join(dir, 'resources');
} else if (process.platform === 'darwin') {
  const dir = path.join(dist, process.arch === 'arm64' ? 'mac-arm64' : 'mac');
  const bundle = path.join(dir, fs.readdirSync(dir).find(name => name.endsWith('.app')));
  const bin = path.join(bundle, 'Contents', 'MacOS');
  executable = path.join(bin, fs.readdirSync(bin).find(name => fs.statSync(path.join(bin, name)).isFile()));
  resources = path.join(bundle, 'Contents', 'Resources');
} else {
  executable = path.join(dist, 'linux-unpacked', 'coldbrew-zero');
  resources = path.join(dist, 'linux-unpacked', 'resources');
}
assert.ok(fs.existsSync(executable), 'Packaged desktop executable exists');
const archive = path.join(resources, 'app.asar');
for (const name of ['connection.cjs', 'protocol.cjs', 'cli.cjs', 'actions.cjs', 'desktop.cjs']) {
  const relative = 'src/lib/workbench-mcp/' + name;
  assert.deepEqual(asar.extractFile(archive, path.normalize(relative)), fs.readFileSync(path.join(root, relative)),
    'Packaged MCP implementation matches checked source: ' + name);
}
for (const name of ['cli.cjs', 'connection.cjs', 'protocol.cjs']) {
  assert.deepEqual(fs.readFileSync(path.join(resources, 'workbench-mcp', name)),
    fs.readFileSync(path.join(root, 'src', 'lib', 'workbench-mcp', name)), 'External MCP client bytes: ' + name);
}
const html = asar.extractFile(archive, path.normalize('src/workbench/index.html')).toString('utf8');
assert.match(html, /id="mcp-open"/);
assert.match(html, /id="mcp-toggle"/);
const env = { ...process.env, COLDCOFFEE_APP_EXECUTABLE: executable };
if (process.env.CI) env.DEBUG = 'pw:browser';
delete env.ELECTRON_RUN_AS_NODE;
if (process.platform === 'linux') env.COLDCOFFEE_UI_NO_SANDBOX = '1';
const result = spawnSync(process.execPath, [path.join(__dirname, 'test-workbench-mcp.cjs')],
  { env, stdio: 'inherit', timeout: 145000, killSignal: 'SIGKILL' });
if (result.error) throw result.error;
assert.equal(result.status, 0, 'The shipped native app supports the MCP UI, stable bridge, tools and shutdown');
console.log('PASS: packaged desktop MCP entry, switch, copy command and actual tool calls.');

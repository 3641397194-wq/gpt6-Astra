'use strict';

const fs = require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');

const dist = path.resolve(__dirname, '..', 'dist');
let bundle = path.join(dist, process.platform === 'win32' ? 'win-unpacked' : 'linux-unpacked');
if (process.platform === 'darwin') {
  const dir = path.join(dist, process.arch === 'arm64' ? 'mac-arm64' : 'mac');
  bundle = path.join(dir, fs.readdirSync(dir).find(name => name.endsWith('.app')), 'Contents');
}
const resources = path.join(bundle, process.platform === 'darwin' ? 'Resources' : 'resources');
const archive = path.join(resources, 'app.asar');
const forbidden = /(?:^|[/\\])(?:\.codex|\.git|\.env(?:\.[^/\\]+)?|auth\.json|credentials\.json|preview-session\.json|credential\.dpapi|state_\d+\.sqlite(?:-wal|-shm)?|[^/\\]*\.(?:log|dmp|pem|pfx|p12|key)|[^/\\]*\.bak-[^/\\]*)(?:$|[/\\])/i;
const textLike = /\.(?:cjs|mjs|js|json|md|txt|toml|ini|xml|yaml|yml|css|html|svg|py|sh|ps1|bat|csv|ts|jsonc)$/i;
const signatures = [
  ['private key material', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/],
  ['API credential', /\b(?:gh[pousr]_[a-z0-9]{30,}|github_pat_[a-z0-9_]{40,}|sk-(?:proj-|svcacct-)?[a-z0-9_-]{24,}|xox[baprs]-[a-z0-9-]{20,}|AKIA[A-Z0-9]{16})\b/i],
  ['local user profile', /(?:[A-Z]:[/\\]+Users[/\\]+[^/\\\s<>:"']+[/\\]+|\/Users\/[^/\s<>:"']+\/)(?:AppData|Documents|Desktop|\.codex)(?:[/\\]+|["'])/i],
];

const findings = [];
let checked = 0;
function inspect(relative, read) {
  // Never log matching credential values or file contents.
  if (forbidden.test(relative)) findings.push([relative, 'private file path']);
  if (!textLike.test(relative) || !read) return;
  const text = read().toString('utf8');
  checked++;
  for (const [kind, pattern] of signatures) {
    if (pattern.test(text)) findings.push([relative, kind]);
  }
}
for (const item of asar.listPackage(archive)) {
  const name = item.replace(/^[/\\]+/, '');
  const entry = asar.statFile(archive, name, false);
  inspect('app.asar/' + name.replaceAll('\\', '/'), entry.files || entry.link ? null : () => asar.extractFile(archive, name));
}
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    const relative = path.relative(resources, file).split(path.sep).join('/');
    if (entry.isDirectory()) {
      inspect(relative);
      walk(file);
    } else {
      inspect(relative, entry.isFile() ? () => fs.readFileSync(file) : null);
    }
  }
}
walk(resources);
if (findings.length > 0) {
  for (const [relative, kind] of findings) console.error(kind + ' in ' + relative);
  process.exitCode = 1;
} else {
  console.log(`PASS: ${checked} packaged text files checked for credential and profile signatures; no banned paths.`);
}

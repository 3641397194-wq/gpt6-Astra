#!/usr/bin/env node
'use strict';

// Local loopback server for ColdCoffee WorkBuddy Noir Crimson Command Cockpit.
// Binds strictly to 127.0.0.1, serves only local static cockpit assets, and
// reports real installation counts for the explicit WorkBuddy directory without
// reading any API keys, credentials, or user transcripts.
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const here = __dirname;
const workbuddyHome = path.resolve(process.env.WORKBUDDY_HOME || path.join(here, '..', '..'));
const portArg = Number(process.env.COLDCOFFEE_COCKPIT_PORT || process.argv.find(a => a.startsWith('--port='))?.slice(7) || 0);
const noOpen = process.argv.includes('--no-open');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=utf-8',
};

function listFiles(dir, predicate) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter(predicate).map(e => e.name).sort();
  } catch { return []; }
}

function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function collectStatus() {
  const skills = listFiles(path.join(workbuddyHome, 'skills'), e => e.isDirectory() && !e.isSymbolicLink() && fs.existsSync(path.join(workbuddyHome, 'skills', e.name, 'SKILL.md')));
  const agents = listFiles(path.join(workbuddyHome, 'agents'), e => e.isFile() && /^coldcoffee-[a-z0-9-]+\.md$/i.test(e.name));
  const commands = listFiles(path.join(workbuddyHome, 'commands', 'coldcoffee'), e => e.isFile() && /\.md$/i.test(e.name));
  const mcp = readJsonSafe(path.join(workbuddyHome, 'mcp.json'));
  const servers = Object.keys(mcp?.mcpServers || {});
  const welcomePath = path.join(here, 'welcome.md');
  const welcome = fs.existsSync(welcomePath) ? fs.readFileSync(welcomePath, 'utf8') : '';
  return {
    ok: true,
    version: '2.0.0',
    mode: 'local-server',
    skillsTotal: skills.length,
    workflowSkills: skills.filter(s => s.startsWith('coldcoffee-wf-')),
    agents,
    commands: commands.map(name => `/coldcoffee:${name.replace(/\.md$/i, '')}`),
    mcp: {
      rea: servers.includes('coldcoffee-rea'),
      ida: servers.includes('ida-pro-mcp'),
      servers,
    },
    welcome,
  };
}

function openBrowser(url) {
  if (noOpen) return;
  if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '', url], { windowsHide: true });
  else if (process.platform === 'darwin') execFile('open', [url]);
  else execFile('xdg-open', [url]);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (url.pathname === '/api/status') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(collectStatus()));
    return;
  }
  const rel = url.pathname === '/' ? 'cockpit.html' : url.pathname.replace(/^\/+/, '');
  const target = path.resolve(here, rel);
  if (!target.startsWith(here + path.sep) && target !== path.join(here, 'cockpit.html')) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    res.writeHead(404); res.end('Not found'); return;
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(target).pipe(res);
});

server.listen(Number.isInteger(portArg) && portArg >= 0 ? portArg : 0, '127.0.0.1', () => {
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/`;
  console.log(`COLDCOFFEE WORKBUDDY COCKPIT ONLINE: ${url}`);
  openBrowser(url);
});

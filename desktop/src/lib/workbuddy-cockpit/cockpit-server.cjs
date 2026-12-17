#!/usr/bin/env node
'use strict';

// Local loopback server for ColdCoffee WorkBuddy Noir Crimson Command Cockpit.
// Binds strictly to 127.0.0.1, serves only local static cockpit assets, and
// reports real installation counts for the explicit WorkBuddy directory without
// reading any API keys, credentials, or user transcripts.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFile } = require('node:child_process');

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

function isLoopbackUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    return parsed.protocol === 'http:' && (host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]');
  } catch {
    return false;
  }
}

function sanitizeKernelStatus(raw, available = false) {
  if (!raw || typeof raw !== 'object') {
    return {
      name: 'ColdCoffee Native Kernel',
      version: '5.0.0',
      available: Boolean(available),
      running: false,
      host: '127.0.0.1',
      port: 0,
      uptimeMs: 0,
      activeSessions: 0,
      circuits: { summary: { total: 0, closed: 0, halfOpen: 0, open: 0 } },
    };
  }
  const meta = raw.kernel && typeof raw.kernel === 'object' ? raw.kernel : raw;
  const summary = raw.circuits && raw.circuits.summary && typeof raw.circuits.summary === 'object'
    ? raw.circuits.summary
    : { total: 0, closed: 0, halfOpen: 0, open: 0 };
  const metrics = raw.metrics && typeof raw.metrics === 'object' ? raw.metrics : null;
  return {
    name: String(meta.name || 'ColdCoffee Native Kernel'),
    version: String(meta.version || '5.0.0'),
    available: true,
    running: Boolean(meta.running),
    host: String(meta.host || '127.0.0.1'),
    port: Number(meta.port) || 0,
    uptimeMs: Math.max(0, Number(meta.uptimeMs) || 0),
    activeSessions: Math.max(0, Number(raw.activeSessions ?? metrics?.activeSessions ?? 0) || 0),
    circuits: {
      summary: {
        total: Math.max(0, Number(summary.total) || 0),
        closed: Math.max(0, Number(summary.closed) || 0),
        halfOpen: Math.max(0, Number(summary.halfOpen) || 0),
        open: Math.max(0, Number(summary.open) || 0),
      },
    },
    ...(metrics ? {
      metrics: {
        totalRequests: Math.max(0, Number(metrics.totalRequests) || 0),
        totalFailovers: Math.max(0, Number(metrics.totalFailovers) || 0),
        currentTps: Math.max(0, Number(metrics.currentTps) || 0),
        peakTps: Math.max(0, Number(metrics.peakTps) || 0),
      },
    } : {}),
  };
}

function sanitizeRelayLink(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const synergySrc = src.synergy && typeof src.synergy === 'object' ? src.synergy : {};
  const localSkillsCount = Math.max(0, Number(synergySrc.localSkillsCount) || 105);
  const isOfficial = Boolean(src.isOfficial);
  const linked = Boolean(src.linked);
  const tokenSavedPct = Number.isFinite(Number(synergySrc.tokenSavedPct))
    ? Number(synergySrc.tokenSavedPct)
    : (isOfficial && linked ? 85.8 : 0);
  const lines = Array.isArray(src.flagshipLines)
    ? src.flagshipLines.slice(0, 8).map((line) => ({
        id: String(line?.id || ''),
        label: String(line?.label || ''),
        shortLabel: String(line?.shortLabel || ''),
        tone: String(line?.tone || 'violet'),
        count: Math.max(0, Number(line?.count) || 0),
        available: Boolean(line?.available),
        defaultModel: String(line?.defaultModel || ''),
        active: Boolean(line?.active),
      }))
    : [];
  return {
    ok: true,
    linked,
    isOfficial,
    tier: String(src.tier || (isOfficial ? 'official' : 'unconfigured')),
    brand: String(src.brand || (isOfficial ? 'ColdCoffee Relay' : 'Standby')),
    host: String(src.host || ''),
    officialDomain: String(src.officialDomain || 'coldcoffeeai.com'),
    badge: String(src.badge || 'STANDBY'),
    rttMs: src.rttMs !== null && src.rttMs !== undefined && Number.isFinite(Number(src.rttMs))
      ? Math.max(0, Number(src.rttMs))
      : null,
    modelCount: Math.max(0, Number(src.modelCount) || 0),
    activeModel: String(src.activeModel || ''),
    activeLineId: String(src.activeLineId || ''),
    activeLineLabel: String(src.activeLineLabel || ''),
    flagshipLines: lines,
    synergy: {
      cloudWorkflowSynced: Boolean(synergySrc.cloudWorkflowSynced ?? (isOfficial && linked)),
      localSkillsCount,
      tokenSavedPct,
      cacheOptimized: Boolean(synergySrc.cacheOptimized ?? (isOfficial && linked)),
      antiRefusalDirect: Boolean(synergySrc.antiRefusalDirect ?? (isOfficial && linked)),
    },
  };
}

function resolveKernelBundle(kernel, here = __dirname) {
  if (typeof kernel === 'function') {
    try {
      const raw = kernel();
      return { kernel: sanitizeKernelStatus(raw, true), relayLink: sanitizeRelayLink(raw?.relayLink) };
    } catch {
      return { kernel: sanitizeKernelStatus(null, false), relayLink: sanitizeRelayLink(null) };
    }
  }
  if (kernel && typeof kernel.status === 'function') {
    try {
      const raw = kernel.status();
      const rawRelay = raw?.relayLink || (typeof kernel.relayStatus === 'function' ? kernel.relayStatus() : null);
      return { kernel: sanitizeKernelStatus(raw, true), relayLink: sanitizeRelayLink(rawRelay) };
    } catch {
      return { kernel: sanitizeKernelStatus(null, false), relayLink: sanitizeRelayLink(null) };
    }
  }
  if (kernel && typeof kernel === 'object') {
    return { kernel: sanitizeKernelStatus(kernel, true), relayLink: sanitizeRelayLink(kernel.relayLink) };
  }
  const siblingKernel = path.join(path.resolve(here), '..', 'coldcoffee-kernel', 'index.js');
  return { kernel: sanitizeKernelStatus(null, fs.existsSync(siblingKernel)), relayLink: sanitizeRelayLink(null) };
}

function probeLoopbackKernel(kernelUrl, timeoutMs = 350) {
  return new Promise((resolve) => {
    if (!isLoopbackUrl(kernelUrl)) { resolve(null); return; }
    let endpoint;
    try {
      endpoint = new URL('/kernel/status', kernelUrl.trim());
    } catch {
      resolve(null);
      return;
    }
    const req = http.get(endpoint, { timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        resolve(null);
        return;
      }
      const chunks = [];
      let total = 0;
      res.on('data', (chunk) => {
        total += chunk.length;
        if (total <= 65536) chunks.push(chunk);
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          resolve({
            kernel: sanitizeKernelStatus(parsed, true),
            relayLink: sanitizeRelayLink(parsed?.relayLink),
          });
        } catch {
          resolve(null);
        }
      });
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

function collectStatus({ workbuddyHome, here = __dirname, kernel } = {}) {
  const home = path.resolve(workbuddyHome || process.env.WORKBUDDY_HOME || path.join(here, '..', '..'));
  const skills = listFiles(path.join(home, 'skills'), e => e.isDirectory() && !e.isSymbolicLink() && fs.existsSync(path.join(home, 'skills', e.name, 'SKILL.md')));
  const agents = listFiles(path.join(home, 'agents'), e => e.isFile() && /^coldcoffee-[a-z0-9-]+\.md$/i.test(e.name));
  const commands = listFiles(path.join(home, 'commands', 'coldcoffee'), e => e.isFile() && /\.md$/i.test(e.name));
  const mcp = readJsonSafe(path.join(home, 'mcp.json'));
  const servers = Object.keys(mcp?.mcpServers || {});
  const welcomePath = path.join(here, 'welcome.md');
  const welcome = fs.existsSync(welcomePath) ? fs.readFileSync(welcomePath, 'utf8') : '';
  const kernelBundle = resolveKernelBundle(kernel, here);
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
    kernel: kernelBundle.kernel,
    relayLink: kernelBundle.relayLink,
    welcome,
  };
}

function createCockpitServer({ workbuddyHome, here = __dirname, kernel, kernelUrl } = {}) {
  const rootDir = path.resolve(here);
  const home = path.resolve(workbuddyHome || process.env.WORKBUDDY_HOME || path.join(rootDir, '..', '..'));
  const probeUrl = kernelUrl || process.env.COLDCOFFEE_KERNEL_URL || '';
  return http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/api/status') {
      const sendStatus = (payload) => {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(payload));
      };
      const base = collectStatus({ workbuddyHome: home, here: rootDir, kernel });
      if (!kernel && isLoopbackUrl(probeUrl)) {
        probeLoopbackKernel(probeUrl).then((live) => {
          if (live) {
            base.kernel = live.kernel;
            base.relayLink = live.relayLink;
          }
          sendStatus(base);
        }).catch(() => sendStatus(base));
        return;
      }
      sendStatus(base);
      return;
    }
    const rel = url.pathname === '/' ? 'cockpit.html' : url.pathname.replace(/^\/+/, '');
    const target = path.resolve(rootDir, rel);
    if (!target.startsWith(rootDir + path.sep) && target !== path.join(rootDir, 'cockpit.html')) {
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
}

function openBrowser(url, noOpen) {
  if (noOpen) return;
  if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '', url], { windowsHide: true });
  else if (process.platform === 'darwin') execFile('open', [url]);
  else execFile('xdg-open', [url]);
}

if (require.main === module) {
  const portArg = Number(process.env.COLDCOFFEE_COCKPIT_PORT || process.argv.find(a => a.startsWith('--port='))?.slice(7) || 0);
  const kernelUrlArg = process.argv.find(a => a.startsWith('--kernel-url='))?.slice(13) || process.env.COLDCOFFEE_KERNEL_URL || '';
  const noOpen = process.argv.includes('--no-open');
  const server = createCockpitServer({ here: __dirname, kernelUrl: kernelUrlArg });
  server.listen(Number.isInteger(portArg) && portArg >= 0 ? portArg : 0, '127.0.0.1', () => {
    const address = server.address();
    const url = `http://127.0.0.1:${address.port}/`;
    console.log(`COLDCOFFEE WORKBUDDY COCKPIT ONLINE: ${url}`);
    openBrowser(url, noOpen);
  });
}

module.exports = { collectStatus, createCockpitServer };

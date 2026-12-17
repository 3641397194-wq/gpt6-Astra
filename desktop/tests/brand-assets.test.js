'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const repoRoot = path.resolve(root, '..');
const assets = path.join(root, 'assets', 'brand-v6');

test('original heroine assets include production PNG, ICO, ICNS, favicon and WebP variants', () => {
  const icon = fs.readFileSync(path.join(assets, 'icon.png'));
  assert.equal(icon.subarray(1, 4).toString(), 'PNG');
  assert.equal(icon.readUInt32BE(16), 1024);
  assert.equal(icon.readUInt32BE(20), 1024);
  const ico = fs.readFileSync(path.join(assets, 'icon.ico'));
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 7);
  const icns = fs.readFileSync(path.join(assets, 'icon.icns'));
  assert.equal(icns.subarray(0, 4).toString(), 'icns');
  assert.ok(icns.length > 50000, 'macOS icon.icns must contain multi-resolution icon payload');
  for (const favPath of [path.join(assets, 'favicon-v5.png'), path.join(repoRoot, 'docs/assets/favicon-v5.png')]) {
    const fav = fs.readFileSync(favPath);
    assert.equal(fav.subarray(1, 4).toString(), 'PNG');
    assert.equal(fav.readUInt32BE(16), 256);
    assert.equal(fav.readUInt32BE(20), 256);
  }
  for (const name of ['hero.webp', 'avatar.webp']) {
    const bytes = fs.readFileSync(path.join(assets, name));
    assert.equal(bytes.subarray(0, 4).toString(), 'RIFF');
    assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
  }
  const provenance = JSON.parse(fs.readFileSync(path.join(assets, 'provenance.json'), 'utf8'));
  assert.match(provenance.model, /built-in image generation/i);
  assert.match(provenance.artwork, /heroine/);
  assert.equal(Object.keys(provenance.sourceSha256).length, 3);
  for (const sha of Object.values(provenance.sourceSha256)) assert.match(sha, /^[a-f0-9]{64}$/);
});

test('all desktop platform icons use the same original identity and wire macOS Dock icon', () => {
  const pkg = require('../package.json');
  assert.equal(pkg.build.icon, 'assets/brand-v6/icon.png');
  assert.equal(pkg.build.win.icon, 'assets/brand-v6/icon.ico');
  assert.equal(pkg.build.win.signAndEditExecutable, true);
  assert.equal(pkg.build.win.signExecutable, false);
  for (const platform of ['mac', 'linux']) assert.equal(pkg.build[platform].icon, 'assets/brand-v6/icon.png');
  const main = fs.readFileSync(path.join(root, 'src/main.js'), 'utf8');
  assert.match(main, /const BRAND_ICON_PATH = path\.join\(__dirname, "\.\.", "assets", "brand-v6", "icon\.png"\);/);
  assert.equal((main.match(/\bicon:\s*BRAND_ICON_PATH\b/g) || []).length, 4, 'all four BrowserWindows must bind BRAND_ICON_PATH');
  assert.match(main, /app\.dock\.setIcon\(/, 'macOS Dock icon must be wired so Electron atom fallback never appears');
  assert.ok(!/backgroundColor:\s*["'](?:#0b0b0d|#090508|#101116)["']/i.test(main), 'all desktop windows should use Neon Obsidian #07060B background');
  assert.equal((main.match(/backgroundColor:\s*["']#07060B["']/gi) || []).length, 4);
  assert.match(main, /冷咖啡 v5\.0 · WorkBuddy 暗夜紫绯战情指挥舱/);
});

test('macOS startup invokes app.dock.setIcon with non-empty brand icon buffer', () => {
  const src = path.join(root, 'src');
  const dockIcons = [];
  class Window {
    constructor() { this.webContents = { mainFrame: { url: '' }, on() {}, setWindowOpenHandler() {}, isDestroyed: () => false }; }
    loadFile() {}
    once() {}
    isDestroyed() { return false; }
  }
  class Empty {}
  const electron = {
    app: {
      isPackaged: false,
      whenReady: () => ({ then(fn) { fn(); } }),
      on() {},
      getPath: () => '/synthetic/user-data',
      dock: { setIcon(icon) { dockIcons.push(icon); } },
    },
    BrowserWindow: Window,
    ipcMain: { handle() {} },
    screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) },
    dialog: {},
    shell: {},
    nativeImage: {
      createFromBuffer(buf) { return { bytes: buf.length, isEmpty: () => buf.length === 0 }; },
    },
  };
  const modules = {
    './lib/seat-transactions': { SeatTransactions: Empty },
    './lib/activation-gate': { ActivationGate: Empty },
    './lib/workflow': { WorkflowEngine: Empty },
    './lib/relay-adapter': { RelayAdapter: Empty },
    './lib/window-security': { assertTrustedSender() {}, protectWindow() {} },
    './lib/window-view': { attachWindowView: () => ({ execute: () => ({ percent: 100 }) }) },
  };
  vm.runInNewContext(fs.readFileSync(path.join(src, 'main.js'), 'utf8'), {
    __dirname: src,
    process: { platform: 'darwin', argv: [], env: {} },
    setTimeout() {},
    require(name) {
      if (name === 'electron') return electron;
      if (name.startsWith('node:')) return require(name);
      if (modules[name]) return modules[name];
      if (name.endsWith(path.join('toolbox', 'engine.js'))) return { ToolboxEngine: Empty };
      return {};
    },
  }, { filename: 'main.js' });
  assert.ok(dockIcons.length >= 1, 'expected app.dock.setIcon to be invoked on darwin startup');
  assert.ok(dockIcons[0].bytes > 100000, 'expected full-resolution brand PNG buffer passed to app.dock.setIcon');
});

test('all workbench, splash, cockpit and docs HTML entrypoints declare crisp branded favicons', () => {
  for (const rel of [
    'desktop/src/workbench/index.html',
    'desktop/src/splash/index.html',
    'desktop/src/lib/workbuddy-cockpit/cockpit.html',
    'docs/index.html',
    'docs/readme-preview.html',
  ]) {
    const html = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.match(html, /<link\s+rel="icon"\s+/i, `${rel} must declare a branded favicon`);
  }
});

'use strict';
const fs = require('node:fs');
const path = require('node:path');
module.exports = async context => {
  require('./prepare-licenses.cjs').prepare();
  // electron-builder excludes extraResources source paths from app.asar.
  // Stage only the standalone client, keeping the server modules inside src.
  const client = path.resolve(__dirname, '..', 'work', 'generated-workbench-mcp');
  fs.mkdirSync(client, { recursive: true });
  for (const name of ['cli.cjs', 'connection.cjs', 'protocol.cjs']) {
    fs.copyFileSync(path.resolve(__dirname, '..', 'src', 'lib', 'workbench-mcp', name), path.join(client, name));
  }
  const arch = typeof context.arch === 'string' ? context.arch : ({ 0: 'ia32', 1: 'x64', 2: 'armv7l', 3: 'arm64', 4: 'universal' })[context.arch];
  await require('./prepare-magpie.cjs').prepare(context.electronPlatformName, arch);
};

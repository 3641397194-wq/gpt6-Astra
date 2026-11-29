#!/usr/bin/env node
'use strict';

const path = require('node:path');
const { serveStdio } = require('./protocol.cjs');
const { defaultUserData, callBridge } = require('./connection.cjs');

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--user-data' || !path.isAbsolute(args[1]))) {
  process.stderr.write('冷咖啡 MCP：用法：node cli.cjs [--user-data 绝对路径]\n');
  process.exitCode = 2;
} else {
  const userData = args[1] || defaultUserData();
  process.stdout.on('error', () => process.stdin.destroy());
  serveStdio(process.stdin, process.stdout, (name, input) => callBridge(userData, name, input)).catch(() => {
    process.stderr.write('冷咖啡 MCP：未能读取或返回协议数据。\n');
    process.exitCode = 1;
    process.stdin.destroy();
  });
}

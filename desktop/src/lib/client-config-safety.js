'use strict';

// Configuration integrity only: no client execution, network, or prompt changes.
const fs = require('node:fs');
const path = require('node:path');
const { TextDecoder } = require('node:util');
const TOML = require('smol-toml');
const JSONC = require('jsonc-parser');
const YAML = require('yaml');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function decode(bytes) {
  if (bytes === null) return '';
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error('配置文件不是有效 UTF-8；原文件与备份保持不变'); }
  return bytes.toString('utf8').replace(/^\uFEFF/, '');
}

function parseConfig(bytes, format, label = '客户端配置') {
  const text = decode(bytes);
  try {
    if (format === 'toml') return TOML.parse(text);
    if (format === 'json') {
      const errors = [];
      const tree = JSONC.parseTree(text.trim() ? text : '{}', errors, { allowTrailingComma: true });
      const visit = node => {
        if (node?.type === 'object') {
          const names = new Set();
          for (const member of node.children || []) {
            const name = member.children[0].value;
            if (names.has(name)) throw new Error('duplicate');
            names.add(name);
          }
        }
        for (const child of node?.children || []) visit(child);
      };
      visit(tree);
      if (errors.length || tree?.type !== 'object') throw new Error('shape');
      return JSONC.getNodeValue(tree);
    }
    if (format === 'yaml' || format === 'patch') {
      const doc = YAML.parseDocument(text.trim() ? text : format === 'patch' ? '[]' : '{}', { uniqueKeys: true });
      if (doc.errors.length) throw new Error('syntax');
      const value = doc.toJS({ maxAliasCount: 100 });
      if (format === 'patch' ? !Array.isArray(value) : !object(value)) throw new Error('shape');
      return value;
    }
    throw new Error('format');
  } catch { throw new Error(`${label} 语法错误或结构错误；请先检查原配置，本次未覆盖`); }
}

function formatFor(relative) {
  const name = path.basename(relative);
  if (name === 'config.toml') return 'toml';
  if (['settings.json', 'opencode.json', 'opencode.jsonc', 'config.json', 'magpie-models.json'].includes(name)) return 'json';
  if (name === 'cordis.patch.yml') return 'patch';
  if (name === 'config.yaml') return 'yaml';
  return null;
}

function configRoot(value, fallback, home, label) {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  let selected = value.trim();
  if (selected === '~') selected = home;
  else if (/^~[/\\]/.test(selected)) selected = path.join(home, selected.slice(2));
  if (!path.isAbsolute(selected) || selected.includes('\0')) throw new Error(`${label} 必须指向绝对配置目录`);
  return path.resolve(selected);
}

function codexReferences(data) {
  const refs = [];
  function layer(value, keys) {
    if (!object(value)) return;
    for (const key of ['model_instructions_file', 'experimental_instructions_file', 'model_catalog_json']) {
      if (value[key] !== undefined) {
        if (typeof value[key] !== 'string' || !value[key].trim() || value[key].includes('\0')) throw new Error(`Codex ${[...keys, key].join('.')} 应为文件路径`);
        refs.push({ keys: [...keys, key], value: value[key], format: key === 'model_catalog_json' ? 'catalog' : null });
      }
    }
  }
  layer(data, []);
  for (const [key, value] of Object.entries(data.profiles || {})) layer(value, ['profiles', key]);
  for (const [key, value] of Object.entries(data.agents || {})) {
    if (object(value) && value.config_file !== undefined) {
      if (typeof value.config_file !== 'string' || !value.config_file.trim() || value.config_file.includes('\0')) throw new Error('Codex Agent config_file 应为文件路径');
      refs.push({ keys: ['agents', key, 'config_file'], value: value.config_file, format: 'toml' });
    }
  }
  return refs;
}

function referencePath(root, value, home) {
  if (value === '~') return home;
  if (/^~[/\\]/.test(value)) return path.resolve(home, value.slice(2));
  return path.resolve(root, value);
}

function validateCodexReferences(bytes, { root, home, read, depth = 0, seen = new Set(), deferGeneratedCatalog = false }) {
  if (depth > 8) throw new Error('Codex 关联配置层级过深，请检查循环引用');
  const data = parseConfig(bytes, 'toml', 'Codex config.toml');
  const dependencies = [];
  for (const ref of codexReferences(data)) {
    const file = referencePath(root, ref.value, home);
    const current = read(file);
    // The native adapter rebuilds this exact owned catalogue. Defer its
    // missing-before check only; the composed post-write view must contain it.
    if (current === null && deferGeneratedCatalog && ref.keys.join('.') === 'model_catalog_json' &&
        ref.value === 'magpie-models.json' && data.model_provider === 'magpie' &&
        /^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(data.model_providers?.magpie?.base_url || '')) continue;
    if (current === null) throw new Error(`Codex ${ref.keys.join('.')} 关联文件缺失（os error 2）；请先重新安装该配置或恢复原文件，再预览接入`);
    dependencies.push({ file, before: current });
    if (ref.format === 'catalog') {
      try { if (!object(JSON.parse(decode(current)))) throw new Error(); }
      catch { throw new Error('Codex model_catalog_json 不是有效 JSON 目录；原配置未覆盖'); }
    }
    if (ref.format === 'toml') {
      const identity = process.platform === 'win32' ? file.toLowerCase() : file;
      if (seen.has(identity)) throw new Error('Codex Agent 配置存在循环引用');
      const next = new Set(seen); next.add(identity);
      dependencies.push(...validateCodexReferences(current, { root: path.dirname(file), home, read, depth: depth + 1, seen: next }));
    }
  }
  return dependencies;
}

function relocateCodexInstructions(bytes, { root, home, read }) {
  const data = parseConfig(bytes, 'toml', 'Codex config.toml');
  const value = data.model_instructions_file;
  if (typeof value !== 'string' || path.basename(value.replaceAll('\\', '/')) !== 'cha-codex.md') return bytes;
  if (read(referencePath(root, value, home)) !== null) return bytes;
  // A moved customer home may retain our old absolute reference. Only point
  // at an already-existing file in the selected home; never invent content.
  const stable = path.join(root, 'prompts', 'cha-codex.md');
  if (read(stable) === null) return bytes;
  const source = bytes.toString('utf8');
  const pattern = /^([ \t]*model_instructions_file[ \t]*=[ \t]*)(?:"(?:[^"\\\r\n]|\\.)*"|'[^'\r\n]*')([ \t]*(?:#[^\r\n]*)?)(?=\r?$)/gm;
  const hits = [...source.matchAll(pattern)];
  if (hits.length !== 1) throw new Error('Codex 历史路径需要人工确认；原配置未覆盖');
  const result = source.replace(pattern, (_line, prefix, suffix) => prefix + JSON.stringify(stable.replaceAll('\\', '/')) + suffix);
  const expected = { ...data, model_instructions_file: stable.replaceAll('\\', '/') };
  if (JSON.stringify(parseConfig(Buffer.from(result), 'toml')) !== JSON.stringify(expected)) throw new Error('Codex 路径修复校验失败；原配置未覆盖');
  return Buffer.from(result);
}

module.exports = { parseConfig, formatFor, configRoot, validateCodexReferences, relocateCodexInstructions };

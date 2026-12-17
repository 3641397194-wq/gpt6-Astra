'use strict';

// Configuration integrity only: no client execution, network, or prompt changes.
const fs = require('node:fs');
const path = require('node:path');
const { TextDecoder } = require('node:util');
const TOML = require('smol-toml');
const JSONC = require('jsonc-parser');
const YAML = require('yaml');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const CODEX_CATALOGUE = 'magpie-models.json';
const LOCAL_PROVIDER = /^http:\/\/127\.0\.0\.1:\d+\/v1$/i;
const BUILTIN_CODEX_PROVIDERS = new Set(['openai', 'oss', 'ollama', 'lmstudio']);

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
  } catch (error) {
    const detail = format === 'toml' && /new line|newline|unterminated/i.test(String(error?.message || ''))
      ? '（检测到字符串存在未转义换行或未闭合引号，请检查粘贴的 API 地址/密钥是否断行）'
      : '';
    throw new Error(`${label} 语法错误或结构错误${detail}；请先检查原配置，本次未覆盖`);
  }
}

function formatFor(relative) {
  const name = path.basename(relative);
  if (name === 'config.toml') return 'toml';
  if (['settings.json', 'opencode.json', 'opencode.jsonc', 'config.json', CODEX_CATALOGUE].includes(name)) return 'json';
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
  const root = path.resolve(selected);
  if (root === path.parse(root).root) throw new Error(`${label} 不能使用磁盘根目录`);
  return root;
}

function clientHome(id, env, home) {
  const source = {
    codex: ['.codex', 'CODEX_HOME', 'CODEX_DIR'],
    claude: ['.claude', 'CLAUDE_CONFIG_DIR', 'CLAUDE_HOME'],
    grok: ['.grok', 'GROK_HOME', 'GROK_DIR'],
  }[id];
  if (!source) throw new Error('未知客户端目录');
  const [folder, ...variables] = source;
  const key = variables.find(name => typeof env[name] === 'string' && env[name].trim());
  if (!key) return { root: path.join(home, folder), source: '约定配置目录' };
  return { root: configRoot(env[key], '', home, key), source: key };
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

function samePath(a, b) {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function ownedCatalogue(data, { root, home, scratch }) {
  if (data.model_provider !== 'magpie' || !LOCAL_PROVIDER.test(data.model_providers?.magpie?.base_url || '') ||
      typeof data.model_catalog_json !== 'string') return false;
  const target = referencePath(root, data.model_catalog_json, home);
  return samePath(target, path.join(root, CODEX_CATALOGUE)) ||
    (scratch && samePath(target, path.join(scratch, CODEX_CATALOGUE)));
}

function replaceCodexTopString(bytes, data, key, value) {
  const source = bytes.toString('utf8');
  const prefix = source.startsWith('\uFEFF') ? '\uFEFF' : '';
  const text = source.slice(prefix.length);
  const line = new RegExp(String.raw`^([ \t]*${key}[ \t]*=[ \t]*)(?:"(?:[^"\\\r\n]|\\.)*"|'[^'\r\n]*')([ \t]*(?:#[^\r\n]*)?)(?=\r?$)`, 'gm');
  if ([...text.matchAll(line)].length !== 1) throw new Error('Codex 关联路径需要人工确认；原配置未覆盖');
  const result = Buffer.from(prefix + text.replace(line, (_match, start, end) => start + JSON.stringify(value) + end));
  const expected = { ...data, [key]: value };
  if (JSON.stringify(parseConfig(result, 'toml', 'Codex config.toml')) !== JSON.stringify(expected)) throw new Error('Codex 路径修复校验失败；原配置未覆盖');
  return result;
}

function localizeCodexCatalogue(bytes, location) {
  const data = parseConfig(bytes, 'toml', 'Codex config.toml');
  // The native Unix/macOS adapter emits its scratch absolute path; Windows
  // emits a leaf. All installed references must resolve in the customer home.
  if (data.model_catalog_json === CODEX_CATALOGUE || !ownedCatalogue(data, location)) return bytes;
  return replaceCodexTopString(bytes, data, 'model_catalog_json', CODEX_CATALOGUE);
}

function validateCodexReferences(bytes, { root, home, scratch, read, depth = 0, seen = new Set(), deferGeneratedCatalog = false }) {
  if (depth > 8) throw new Error('Codex 关联配置层级过深，请检查循环引用');
  const data = parseConfig(bytes, 'toml', 'Codex config.toml');
  const dependencies = [];
  for (const ref of codexReferences(data)) {
    const file = referencePath(root, ref.value, home);
    if (scratch && ref.format === 'catalog' && samePath(file, path.join(scratch, CODEX_CATALOGUE))) {
      throw new Error('Codex model_catalog_json 指向临时工作目录；请重新预览接入');
    }
    const current = read(file);
    // The native adapter rebuilds this exact owned catalogue. Defer its
    // missing-before check only; the composed post-write view must contain it.
    if (current === null && deferGeneratedCatalog && ref.keys.join('.') === 'model_catalog_json' &&
        ref.value === 'magpie-models.json' && data.model_provider === 'magpie' &&
        /^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(data.model_providers?.magpie?.base_url || '')) continue;
    if (current === null) throw new Error(`Codex ${ref.keys.join('.')} 关联文件缺失（os error 2）；请先重新安装该配置或恢复原文件，再预览接入`);
    dependencies.push({ file, before: current });
    if (ref.format === 'catalog') {
      try { if (!Array.isArray(JSON.parse(decode(current))?.models)) throw new Error(); }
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

function hasAuthorizationHeader(headers) {
  if (!object(headers)) return false;
  return Object.entries(headers).some(([key, value]) => key.toLowerCase() === 'authorization' && typeof value === 'string' && value.trim().length > 0);
}

function inspectCodexGatewayConfig(bytes) {
  if (bytes === null) return { data: null, isMagpie: false, port: 0, baseUrl: '' };
  const data = parseConfig(bytes, 'toml', 'Codex config.toml');
  const providerKey = typeof data.model_provider === 'string' ? data.model_provider.trim() : '';
  const provider = providerKey && object(data.model_providers) ? data.model_providers[providerKey] : null;
  const baseUrl = typeof provider?.base_url === 'string' ? provider.base_url.trim().replace(/\/+$/, '') : '';
  const match = /^http:\/\/127\.0\.0\.1:(\d+)\/v1$/i.exec(baseUrl);
  const port = match ? Number(match[1]) : 0;
  return {
    data,
    isMagpie: providerKey === 'magpie' && port > 0,
    port,
    baseUrl,
  };
}

function lintCodexProvider(input) {
  const data = Buffer.isBuffer(input)
    ? parseConfig(input, 'toml', 'Codex config.toml')
    : typeof input === 'string'
      ? parseConfig(Buffer.from(input, 'utf8'), 'toml', 'Codex config.toml')
      : input;
  if (!object(data)) return { ok: true, provider: '', baseUrl: '', issues: [], warnings: [], summary: '' };
  const providerKey = typeof data.model_provider === 'string' ? data.model_provider.trim() : '';
  if (!providerKey) return { ok: true, provider: '', baseUrl: '', issues: [], warnings: [], summary: '' };
  const provider = object(data.model_providers) ? data.model_providers[providerKey] : null;
  if (BUILTIN_CODEX_PROVIDERS.has(providerKey.toLowerCase()) && !object(provider)) {
    return { ok: true, provider: providerKey, baseUrl: '', issues: [], warnings: [], summary: '' };
  }
  const issues = [];
  let safeBaseUrl = '';
  if (!object(provider)) {
    issues.push({
      code: 'missing-provider-section',
      message: `配置指定了 model_provider = "${providerKey}"，但缺少 [model_providers.${providerKey}] 定义段`,
    });
  } else {
    const rawBaseUrl = typeof provider.base_url === 'string' ? provider.base_url.trim() : '';
    let isOfficialOpenAI = false;
    let isLocalMagpie = false;
    if (!rawBaseUrl) {
      issues.push({
        code: 'missing-base-url',
        message: `[model_providers.${providerKey}] 缺少 base_url 地址`,
      });
    } else {
      let parsed = null;
      try { parsed = new URL(rawBaseUrl); } catch {}
      if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
        issues.push({
          code: 'invalid-base-url',
          message: `[model_providers.${providerKey}].base_url 格式无效，请填写以 /v1 结尾的完整 API 地址`,
        });
      } else {
        const cleanPath = parsed.pathname.replace(/\/+$/, '');
        safeBaseUrl = `${parsed.origin}${cleanPath}`;
        if (!/\/v1$/i.test(cleanPath)) {
          issues.push({
            code: 'missing-v1',
            message: `[model_providers.${providerKey}].base_url 末尾缺少 /v1，Codex 请求会返回 404`,
          });
        }
        isOfficialOpenAI = /(?:^|\.)(?:openai\.com|chatgpt\.com)$/i.test(parsed.hostname);
        isLocalMagpie = providerKey === 'magpie' && LOCAL_PROVIDER.test(safeBaseUrl);
      }
    }
    const skipExternalAuth = isLocalMagpie || isOfficialOpenAI || (providerKey === 'magpie' && !rawBaseUrl);
    if (!skipExternalAuth) {
      const hasEnvKey = typeof provider.env_key === 'string' && provider.env_key.trim().length > 0;
      const hasBearer = typeof provider.experimental_bearer_token === 'string' && provider.experimental_bearer_token.trim().length > 0;
      const hasHeader = hasAuthorizationHeader(provider.http_headers) || hasAuthorizationHeader(provider.env_http_headers);
      if (!hasEnvKey && !hasBearer && !hasHeader) {
        issues.push({
          code: 'missing-auth-key',
          message: `[model_providers.${providerKey}] 缺少 env_key 或 experimental_bearer_token，请求中转时不会携带 API Key`,
        });
      }
      if (provider.requires_openai_auth !== false) {
        issues.push({
          code: 'missing-requires-openai-auth-false',
          message: `[model_providers.${providerKey}] 缺少 requires_openai_auth = false，Codex 可能继续走官方登录态或报 401`,
        });
      }
    }
  }
  const warnings = issues.map(item => item.message);
  return {
    ok: issues.length === 0,
    provider: providerKey,
    baseUrl: safeBaseUrl,
    issues,
    warnings,
    summary: issues.length ? `检测到 Codex Provider「${providerKey}」配置不完整：${warnings.join('；')}。` : '',
  };
}

module.exports = { parseConfig, formatFor, configRoot, clientHome, validateCodexReferences, localizeCodexCatalogue, inspectCodexGatewayConfig, lintCodexProvider, CODEX_CATALOGUE };

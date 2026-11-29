'use strict';

const { isModelId } = require('./protocol.cjs');
const providerId = /^[a-z][a-z0-9-]{0,63}$/;
const labelCharacters = /^[\p{L}\p{N}\p{M} ._+()/–-]+$/u;
const secretPattern = /(?:\b(?:sk|ghp|gho|github_pat|xox[baprs])[-_][a-zA-Z0-9_-]{8,}|\bBearer\s)/i;
const success = data => ({ ok: true, data });
const failure = message => ({ ok: false, message });

function clean(gateway, text) {
  return typeof text === 'string' && !secretPattern.test(text) && gateway.vault.scrub(text) === text &&
    ![gateway.bridge.token, gateway.engine.webKey].some(value => value && text.includes(value));
}

function label(gateway, text, fallback) {
  return typeof text === 'string' && text.length <= 100 && labelCharacters.test(text) && clean(gateway, text)
    ? text : fallback;
}

function models(gateway) {
  const used = new Set();
  return gateway.models().flatMap(row => {
    if (!isModelId(row?.id) || used.has(row.id) || !clean(gateway, row.id)) return [];
    used.add(row.id);
    return [{ id: row.id, name: label(gateway, row.name, row.id),
      provider: label(gateway, row.provider, '未命名服务商'),
      kind: row.group === true ? 'routing-group' : 'model',
      ...(Number.isSafeInteger(row.context) && row.context > 0 ? { contextTokens: row.context } : {}) }];
  });
}

// Use explicit read-only methods; do not route MCP input through execute().
function workbenchActions({ getGateway, version }) {
  return (name, args) => {
    const gateway = getGateway();
    if (name === 'coldcoffee_status') {
      const state = gateway?.status();
      const providers = (state?.providers || []).flatMap(row => providerId.test(row.id) && clean(gateway, row.id)
        ? [{ id: row.id, name: label(gateway, row.name, row.id), credentialConfigured: row.hasKey === true,
          modelCount: Array.isArray(row.models) ? row.models.length : 0 }] : []);
      return success({ workbench: 'running', version, gateway: !state ? 'loading' : state.engine.running ? 'running' : 'stopped', providers });
    }
    if (name === 'coldcoffee_list_models') {
      const query = args.query.trim().toLowerCase();
      const matches = (gateway ? models(gateway) : []).filter(row =>
        !query || [row.id, row.name, row.provider].some(item => item.toLowerCase().includes(query)));
      const end = args.offset + args.limit;
      return success({ source: 'workbench-cache', total: matches.length,
        nextOffset: end < matches.length && end <= 50000 ? end : null, models: matches.slice(args.offset, end) });
    }
    if (name === 'coldcoffee_preview_opencode') {
      if (!gateway?.engine.status().running) return failure('请先在桌面工作台连接网关，再预览 OpenCode 配置。');
      const model = models(gateway).find(row => row.id === args.model);
      if (!model) return failure('模型不在当前目录中。请先调用 coldcoffee_list_models，使用完整的模型 ID。');
      try {
        const summary = gateway.clients.previewOpenCode(model.id, model.contextTokens);
        return success({ client: 'OpenCode', model: model.id, ...summary, written: false,
          next: '如需写入，请在冷咖啡工作台的「接入 AI 客户端」中预览并确认。' });
      } catch {
        return failure('OpenCode 配置暂不可预览。请在工作台检查其配置格式或冲突。');
      }
    }
    return failure('未开放此工作台操作。');
  };
}

module.exports = { workbenchActions };

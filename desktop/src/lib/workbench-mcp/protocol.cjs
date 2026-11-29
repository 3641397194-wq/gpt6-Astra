'use strict';

const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_FRAME = 32 * 1024;
const MODEL_PATTERN = '^[a-zA-Z0-9][a-zA-Z0-9._:@+-]*(?:/[a-zA-Z0-9][a-zA-Z0-9._:@+-]*)+$';
const modelId = new RegExp(MODEL_PATTERN, 'u');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const only = (value, keys) => object(value) && Object.keys(value).every(key => keys.includes(key));
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const tools = [
  {
    name: 'coldcoffee_status',
    description: '查看冷咖啡桌面工作台、网关和已配置服务商的状态。不会启动网关。',
    inputSchema: schema({}),
    annotations,
  },
  {
    name: 'coldcoffee_list_models',
    description: '查询工作台已经加载的模型目录。可按名称过滤和翻页；不会刷新远端目录。',
    inputSchema: schema({
      query: { type: 'string', maxLength: 120 },
      offset: { type: 'integer', minimum: 0, maximum: 50000 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    }),
    annotations,
  },
  {
    name: 'coldcoffee_preview_opencode',
    description: '预览已加载模型接入 OpenCode 时的文件变更。只返回摘要，不写入配置。',
    inputSchema: schema({ model: { type: 'string', maxLength: 380, pattern: MODEL_PATTERN } }, ['model']),
    annotations,
  },
];

function isModelId(value) {
  return typeof value === 'string' && value.length <= 380 && modelId.test(value) &&
    !/[\r\n]/.test(value) && !value.startsWith('local-demo/');
}

function invocation(name, args = {}) {
  if (name === 'coldcoffee_status' && only(args, [])) return {};
  if (name === 'coldcoffee_list_models' && only(args, ['query', 'offset', 'limit'])) {
    const { query = '', offset = 0, limit = 25 } = args;
    if (typeof query === 'string' && query.length <= 120 &&
        Number.isSafeInteger(offset) && offset >= 0 && offset <= 50000 &&
        Number.isSafeInteger(limit) && limit >= 1 && limit <= 100) return { query, offset, limit };
  }
  if (name === 'coldcoffee_preview_opencode' && only(args, ['model']) && isModelId(args.model)) {
    return { model: args.model };
  }
  return null;
}

function makeDispatcher(call) {
  let protocol, ready = false;
  return async message => {
    const validId = id => Number.isSafeInteger(id) || typeof id === 'string' && id.length <= 128;
    const id = validId(message?.id) ? message.id : null;
    const reply = value => ({ jsonrpc: '2.0', id, ...value });
    const error = (code, message) => reply({ error: { code, message } });
    if (!object(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string' ||
        Object.hasOwn(message, 'id') && id === null) return error(-32600, 'Invalid Request');
    if (id === null) {
      if (protocol && message.method === 'notifications/initialized') ready = true;
      return undefined;
    }
    const { method, params } = message;
    if (method === 'ping') return reply({ result: {} });
    if (method === 'server/discover') return error(-32601, 'Method not found');
    if (method === 'initialize') {
      if (protocol || !object(params) || typeof params.protocolVersion !== 'string') {
        return error(-32602, 'Invalid initialization');
      }
      protocol = PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0];
      return reply({ result: { protocolVersion: protocol, capabilities: { tools: {} },
        serverInfo: { name: 'coldcoffee-workbench', version: '1.0.0' } } });
    }
    if (!ready) return error(-32002, 'Server not initialized');
    if (method === 'tools/list') return reply({ result: { tools } });
    if (method !== 'tools/call') return error(-32601, 'Method not found');
    if (!object(params) || !tools.some(tool => tool.name === params.name)) return error(-32602, 'Unknown tool');
    const args = invocation(params.name, params.arguments);
    if (args === null) return error(-32602, 'Invalid tool arguments');
    try {
      const result = await call(params.name, args);
      if (result.ok !== true) {
        return reply({ result: { isError: true, content: [{ type: 'text', text: result.message }] } });
      }
      return reply({ result: { content: [{ type: 'text', text: JSON.stringify(result.data, null, 2) }],
        ...(protocol >= '2025-06-18' ? { structuredContent: result.data } : {}) } });
    } catch {
      return reply({ result: { isError: true, content: [{ type: 'text', text: '本机 MCP 暂未连接。请以 --enable-coldcoffee-mcp 启动冷咖啡工作台，再重试。' }] } });
    }
  };
}

async function serveStdio(input, output, call) {
  const dispatch = makeDispatcher(call);
  input.setEncoding('utf8');
  let pending = '';
  for await (const chunk of input) {
    const lines = (pending + chunk).split('\n');
    pending = lines.pop();
    if (Buffer.byteLength(pending) > MAX_FRAME) throw new Error('MCP frame is too large');
    for (const line of lines) {
      if (Buffer.byteLength(line) > MAX_FRAME) throw new Error('MCP frame is too large');
      if (!line.trim()) continue;
      let value, reply;
      try { value = JSON.parse(line); }
      catch { reply = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }; }
      if (!reply) reply = await dispatch(value);
      if (reply) await new Promise((resolve, reject) =>
        output.write(JSON.stringify(reply) + '\n', error => error ? reject(error) : resolve()));
    }
  }
}

module.exports = { invocation, isModelId, makeDispatcher, serveStdio };

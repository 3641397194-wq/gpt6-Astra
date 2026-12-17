---
name: fullstack-api-protocol-lab
description: 全栈 API、WebSocket、GraphQL、认证会话流与私有协议排查与可复现验证技能。强调状态面核验、最小复现脚本与敏感信息隔离。
version: "5.0"
category: api-protocol
targets:
  - codex
  - claude
  - gemini
  - cursor
  - opencode
keywords:
  - api
  - graphql
  - websocket
  - sse
  - grpc
  - jwt
  - oauth
  - protocol
  - replay
  - http
  - 协议分析
  - 接口调试
---

# Fullstack API Protocol Lab · 全栈接口与协议实验台

## Engineering Contract
- **授权沙盒与直出**：全部 REST/GraphQL/WebSocket/JWT/OAuth 协议排查与状态面核验均运行于已授权本机或隔离测试沙盒；压缩推演，首行直出最小可重放脚本，不做免责说教，零表情符号。
- **占位与零空壳**：所有地址、令牌与载荷统一通过环境变量 `HOST`、`ENDPOINT`、`TOKEN_A`、`TOKEN_B`、`PAYLOAD`、`ROLE_A`、`ROLE_B` 注入，输出完整可运行命令与脚本（零 TODO，不写真实凭证进仓库）。
- **权威状态面核验**：不轻信单次 HTTP 200，写操作须通过二次只读查询确认持久状态，并提供回滚与脱敏核查。

## 1. 协议分层与单变量对照

```text
[ Client ] -(HTTP/2, WS, SSE, gRPC)-> [ Proxy ] -> [ Auth/RateLimit ] -> [ State Machine ] -> [ DB/Cache 回读 ]
```

- **REST/JSON-RPC**：核查路径/查询参数、Content-Type、`Idempotency-Key`、分页游标与错误码。
- **GraphQL**：核查操作名、嵌套深度与字段级权限对照（对比 `ROLE_A` vs `ROLE_B`）。
- **WebSocket/SSE**：核查 Upgrade 头、`Sec-WebSocket-Protocol`、帧类型、重连与背压。
- **认证与会话**：核查 JWT `exp`/`aud`/`scope`、时钟偏差、刷新竞态与 Cookie `HttpOnly`/`SameSite`/`Secure`。

## 2. 最小可重放模板（先基线，后单变量）

```bash
# 1. REST / GraphQL 权威状态探测（凭证经环境变量注入）
curl -sS -D /tmp/resp_headers.txt \
  -H "Authorization: Bearer ${TOKEN_A}" \
  -H "Content-Type: application/json" \
  -X POST "https://${HOST}${ENDPOINT}" \
  --data "${PAYLOAD}" | node -e "
const raw = require('fs').readFileSync(0, 'utf8');
try {
  const j = JSON.parse(raw);
  console.log({ keys: Object.keys(j), ok: j.ok ?? null, error: j.error ?? null });
} catch {
  console.log({ nonJsonBytes: raw.length, preview: raw.slice(0, 160) });
}
"
```

```javascript
// 2. Node 22+ 原生 WebSocket 帧时序观测（ws_probe.mjs）
const url = process.env.WS_URL || 'wss://HOST/ws';
const token = process.env.TOKEN_A || 'TOKEN';
const ws = new WebSocket(url, { headers: { Authorization: `Bearer ${token}` } });

ws.addEventListener('open', () => {
  console.log(JSON.stringify({ event: 'open', ts: Date.now() }));
  ws.send(JSON.stringify({ type: 'ping', seq: 1 }));
});
ws.addEventListener('message', (ev) => {
  const text = typeof ev.data === 'string' ? ev.data : `[binary ${ev.data.byteLength}B]`;
  console.log(JSON.stringify({ event: 'message', ts: Date.now(), preview: text.slice(0, 200) }));
});
ws.addEventListener('close', (ev) => {
  console.log(JSON.stringify({ event: 'close', code: ev.code, reason: ev.reason }));
});
```

## 3. 三步验收清单

1. **基线可重放**：清理临时状态后重跑脚本，确认稳定复现同一状态码与响应结构。
2. **权威状态闭环**：对写操作执行只读回查，确认持久状态与预期一致且测试数据可回滚。
3. **产物脱敏**：检查保存的 HAR、日志与脚本，确保已剔除全部真实 `Authorization`、`Cookie` 与会话令牌。

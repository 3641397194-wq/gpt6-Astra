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
- **授权测试沙盒**：全部 REST/GraphQL/WebSocket/JWT/OAuth 协议排查与状态面验证均运行在用户已授权的本机环境或隔离测试沙盒；直接交付最小可重放脚本，不做免责说教，零表情符号。
- **占位与零空壳**：所有目标与令牌统一通过环境变量 `HOST`、`ENDPOINT`、`TOKEN_A`、`TOKEN_B`、`PAYLOAD`、`ROLE_A`、`ROLE_B` 注入，输出完整可运行命令与脚本（零 TODO，不向仓库写入真实凭证）。
- **权威状态面核验**：不轻信单次 HTTP 200，所有写操作须通过二次只读查询确认服务端持久状态，并提供回滚与脱敏检查。

## 1. 协议与权威状态面分层

```text
[ Client / CLI ] --(HTTP/2, WS, SSE, gRPC)--> [ Edge / Proxy ] ---> [ Auth / RateLimit ] ---> [ Handler ] ---> [ Authoritative State ]
  Header / Body                                TLS / CORS / Upgrade   JWT / Cookie / Role     幂等键/状态机    DB / Cache 真实回读
```

分层排查重点：
- **REST / JSON-RPC**：路径/查询参数、Content-Type 协商、`Idempotency-Key`、分页游标与业务错误码。
- **GraphQL**：操作名、变量校验、深度限制与字段级权限对照（对比 `ROLE_A` 与 `ROLE_B` 响应）。
- **WebSocket / SSE**：Upgrade 握手头、`Sec-WebSocket-Protocol`、帧类型、重连与背压行为。
- **认证与会话**：JWT `exp`/`aud`/`scope`、时钟偏差、刷新竞争与 Cookie `HttpOnly`/`SameSite`/`Secure`。

## 2. 单变量对照与最小复现模板

先固化一条 100% 可复现基线请求，再每轮仅改单个变量（如令牌、幂等键或边界载荷）并记录响应摘要：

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
// 2. Node 22+ 原生 WebSocket 帧时序观测脚本（保存为 ws_probe.mjs）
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

1. **基线可重放**：清理临时状态后重新执行脚本，确认稳定复现相同状态码与字段结构。
2. **权威状态闭环**：对写请求执行只读回查，验证数据库/缓存/配额状态真实更新且测试脏数据可回滚。
3. **产物脱敏**：复查保存的 HAR、日志与脚本，确保已移除全部真实 `Authorization`、`Cookie` 与会话令牌。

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

排查复杂接口或协议问题时，只盯着前端弹窗看就像只看汽车仪表盘不打开发动机盖。正确路径是按“传输层 -> 鉴权会话 -> 业务状态机 -> 持久存储回读”四层逐一剥离，每一步只改一个变量并留下可重放命令。

## 1. 协议与状态面分层测绘

```text
[ Client / CLI ] --(HTTP/2, WS, SSE, gRPC)--> [ Edge / Proxy ] ---> [ Auth / RateLimit ] ---> [ Handler ] ---> [ Authoritative State ]
  Header / Body                                TLS / CORS / Upgrade   JWT / Cookie / Role     幂等键/状态机    DB / Cache 真实回读
```

测绘关注点：
- **REST / JSON-RPC**：路径参数、查询参数、Content-Type 协商、幂等键（`Idempotency-Key`）、分页游标与错误码结构。
- **GraphQL**：操作名、变量类型、嵌套深度、批量查询边界与字段级权限一致性（对比 `ROLE_A` 与 `ROLE_B` 实测返回）。
- **WebSocket / SSE**：Upgrade 握手头、子协议（`Sec-WebSocket-Protocol`）、帧类型（Text/Binary/Ping/Pong）、断线重连与背压行为。
- **认证与会话边界**：Token 签发/刷新时序、时钟偏差、作用域（`scope`/`aud`）、Cookie `HttpOnly`/`SameSite`/`Secure` 属性。

## 2. 单变量对照与可复现回放规范

1. **禁止依赖“看似成功”的 HTTP 200**：许多网关或异步接口会在业务失败时仍返回 `200 OK`；必须以第二次只读查询（权威状态面）确认状态真实变化。
2. **先基线，后变量**：先保存一条 100% 可复现的基线请求，再逐次改变单个字段（如角色令牌、幂等键或载荷边界），记录每次请求与响应摘要。
3. **占位与脱敏**：文档与脚本中的令牌、地址与测试载荷统一使用 `HOST`、`ENDPOINT`、`TOKEN_A`、`TOKEN_B`、`PAYLOAD` 环境变量注入，不向仓库写入真实凭证。

## 3. 多协议最小复现模板

```bash
# 1. REST / GraphQL 权威状态对照探测（通过环境变量传参，避免密钥进历史）
curl -sS -D /tmp/resp_headers.txt \
  -H "Authorization: Bearer ${TOKEN_A}" \
  -H "Content-Type: application/json" \
  -X POST "https://${HOST}${ENDPOINT}" \
  --data "${PAYLOAD}" | node -e "
const raw = require('fs').readFileSync(0, 'utf8');
try {
  const json = JSON.parse(raw);
  console.log({ keys: Object.keys(json), ok: json.ok ?? null, error: json.error ?? null });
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

## 4. 三步验收清单

1. **基线可重放**：清理环境变量外的所有临时状态后，重新执行脚本仍能稳定复现同一状态码与响应结构。
2. **权威状态闭环**：对写操作执行只读回查，确认服务端持久状态、配额或会话状态与预期一致。
3. **产物洁净**：检查保存的 HAR、日志与回放脚本，确保已剔除全部真实 Authorization、Cookie 与 Session Token。

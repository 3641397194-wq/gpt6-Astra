# ColdCoffee Native Kernel v5.0

ColdCoffee Native Kernel v5.0 is a self-developed, zero-external-dependency, multi-protocol streaming AI runtime kernel written in pure Node.js standard library modules (`node:http`, `node:https`, `node:crypto`, `node:events`, `node:url`).

It binds strictly to `127.0.0.1` loopback by default, proxies streaming and non-streaming AI traffic across multiple upstream routes with transparent pre-body failover, extracts real-time Omni-Telemetry without buffering delay, and scrubs all secrets before telemetry leaves the kernel.

## Module Architecture

Located in `desktop/src/lib/coldcoffee-kernel/`:

1. `circuit-breaker.js` — Adaptive health tracker and 3-state circuit breaker (`CLOSED`, `OPEN`, `HALF_OPEN`).
   - Tracks per-route EWMA TTFT (`ttftEwmaMs`), EWMA latency, success/error totals, consecutive failures, trip count, and cooldown expiration (`openUntil`).
   - Orders candidate routes via `selectCandidates(routes, model)` by explicit `priority` first, then lowest health score (lowest EWMA TTFT + fewest errors).
   - Detects retryable upstream conditions via `isRetryableStatus(status, bodySnippet)` (`408`, `425`, `429`, `502`, `503`, `504`, `529`, plus transient body markers `"at capacity"`, `"overloaded"`, `"rate_limit"`).
2. `wire-inspector.js` — Zero-delay in-flight SSE/JSON telemetry tap and secret scrubber.
   - Redacts `Authorization`, `x-api-key`, `api-key`, `cookie`, `sk-*`, `ghp_*`/`github_pat_*`, `Bearer *`, JWTs, and PEM private keys via `scrubText`, `scrubValue`, `scrubHeaders`, and `redactUrl`.
   - Inspects incoming requests (`inspectRequest`) to detect client identity (`Codex CLI`, `Claude Code`, `Cursor`, `Gemini CLI`, `OpenCode`, etc.), protocol, model, reasoning effort, context token estimates (`systemTok`, `skillTok`, `workspaceTok`), and active Skills via `local-agent-skills.js` (`matchSkillTriggers`) plus explicit `SKILL.md` / `ida-pro-mcp` / `REA` markers.
   - Incrementally taps SSE streams (`createStreamTap`) chunk-by-chunk for OpenAI Responses (`/v1/responses`), OpenAI Chat Completions (`/v1/chat/completions`), and Anthropic Messages (`/v1/messages`) to extract `tool_calls` / `function_call` / `tool_use`, derive Workspace File Ops (`READ`, `PATCH`, `EXEC`, `VERIFY`), classify MCP bridges (`Workbench MCP`, `IDA Pro MCP`, `REA Runtime`, `Shell / File Patch`), and compute live `ttftMs`, `tps`, `cacheHitPct`, and `contextXray`.
3. `session-scheduler.js` — Multi-agent and Swarm concurrency tracker.
   - Tracks concurrent sessions across phases (`QUEUED`, `THINKING`, `TOOL_EXEC`, `STREAMING`, `RETRY`, `DONE`, `ERROR`) with bounded ring buffers (`maxSessions = 64`, `maxEvents = 200`) for O(1) memory footprint.
   - Produces the sanitized Omni-Telemetry `snapshot()` structure consumed by Desktop Live Visualizer (`#cc-live-ai-stage`), WorkBuddy Cockpit, and `/kernel/telemetry`.
4. `protocol-router.js` — Loopback HTTP server and streaming upstream proxy.
   - Performs transparent pre-body failover before writing response headers to the client.
   - Handles stream backpressure (`pause`/`drain`/`resume`), per-attempt timeouts, client disconnect aborts, and clean shutdown (`stop()`) closing all active sockets, SSE streams, and timers.
5. `relay-link.js` — ColdCoffee Relay (`coldcoffeeai.com`) exclusive visual linkage engine (`ColdCoffeeRelayLink`).
   - Strictly detects official `coldcoffeeai.com` / `*.coldcoffeeai.com` endpoints via `detectColdCoffeeRelay(baseUrl)` while keeping generic OpenAI-compatible endpoints working cleanly.
   - Probes `/v1/models` with live RTT ms measurement (`probeRelay`), automatically groups models into the 6 ColdCoffee official flagship lines (`GPT-6.x 满血工作流`, `蓝队无拦截专线`, `Claude Fable 5.2`, `Gemini 4`, `DeepSeek/Kimi/GLM/MiniMax 国模全系`, `视觉/视频`), and computes Cloud-Workflow × Local-105-Skills synergy metrics (`cloudWorkflowSynced`, `localSkillsCount: 105`, `tokenSavedPct: 85.8`) without ever retaining or leaking user API keys.
   - Emits scrubbed `relay:linked`, `relay:probe`, and `relay:model_switch` events into `ColdCoffeeKernel`, `/kernel/status`, and `/kernel/telemetry` SSE via `switchRelayModel(modelId)` and `relayStatus()`.
6. `index.js` — Public `ColdCoffeeKernel` facade, `createColdCoffeeKernel()` factory, full submodule exports, and standalone CLI runner.

## HTTP and SSE Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/v1/responses` | OpenAI Responses API proxy (SSE streaming + JSON) with pre-body failover |
| `POST` | `/v1/chat/completions` | OpenAI Chat Completions proxy (SSE streaming + JSON) with pre-body failover |
| `POST` | `/v1/messages` | Anthropic Messages proxy (SSE streaming + JSON) with pre-body failover |
| `GET` | `/v1/models` | Aggregated model catalog across enabled routes |
| `GET` | `/healthz` | Lightweight liveness probe (`version`, `uptimeMs`, healthy/total route counts) |
| `GET` | `/kernel/status` | Full scrubbed kernel status, public routes (no keys), circuit states, metrics, and `relayLink` state |
| `GET` | `/kernel/relay/status` | Scrubbed ColdCoffee Relay linkage status (`isOfficial`, `rttMs`, 6 flagship lines, synergy metrics) |
| `POST` | `/kernel/relay/switch` | Live active relay model/line switch emitting `relay:model_switch` over IPC and SSE |
| `GET` | `/kernel/telemetry` | Real-time SSE stream pushing initial `event: snapshot` and live `event: kernel:event` frames |

## Circuit Breaker Lifecycle

1. `CLOSED`: Normal traffic. Consecutive retryable failures increment `consecutiveFailures`.
2. `CLOSED -> OPEN`: Triggered when `consecutiveFailures >= failureThreshold` (default `3`). For `cooldownMs` (default `15000ms`), `selectCandidates` bypasses the route completely.
3. `OPEN -> HALF_OPEN`: Automatically evaluated once `Date.now() >= openUntil`. The next eligible request probes the route.
4. `HALF_OPEN -> CLOSED`: On probe success, failure counters reset and normal routing resumes.
5. `HALF_OPEN -> OPEN`: On probe failure, the route re-opens immediately for another cooldown window while the request fails over to the next healthy candidate.

## Programmatic Usage

```js
const { createColdCoffeeKernel } = require('./desktop/src/lib/coldcoffee-kernel');

const kernel = createColdCoffeeKernel({
  host: '127.0.0.1',
  port: 41935,
  failureThreshold: 3,
  cooldownMs: 15000,
  routes: [
    {
      id: 'primary',
      name: 'Primary Relay',
      baseUrl: 'https://your-relay.example/v1',
      apiKey: process.env.PRIMARY_API_KEY,
      priority: 1,
      models: ['*'],
    },
    {
      id: 'backup',
      name: 'Backup Relay',
      baseUrl: 'https://backup-relay.example/v1',
      apiKey: process.env.BACKUP_API_KEY,
      priority: 2,
      models: ['*'],
    },
  ],
});

const unsubscribe = kernel.onEvent((event) => {
  // Scrubbed real-time telemetry event (session:start, session:tool, session:failover, circuit:change, session:done)
});

await kernel.start();
const relay = await kernel.probeRelay({
  baseUrl: 'https://coldcoffeeai.com/v1',
  apiKey: process.env.COLDCOFFEE_API_KEY,
});
kernel.switchRelayModel('gpt-6.3-astra');
const status = kernel.status();
const snapshot = kernel.snapshot();

unsubscribe();
await kernel.stop();
```

## Standalone CLI Usage

```bash
COLDCOFFEE_KERNEL_PORT=41935 \
COLDCOFFEE_KERNEL_ROUTES='[{"id":"primary","baseUrl":"http://127.0.0.1:9001","priority":1}]' \
node desktop/src/lib/coldcoffee-kernel/index.js
```

CLI flags `--host=127.0.0.1`, `--port=41935`, and `--routes-json='[...]'` are also supported. Binding to a non-loopback host is rejected by default unless explicitly opted in via `allowRemoteBind: true` in programmatic mode.

## Verification

```bash
node --check desktop/src/lib/coldcoffee-kernel/circuit-breaker.js
node --check desktop/src/lib/coldcoffee-kernel/wire-inspector.js
node --check desktop/src/lib/coldcoffee-kernel/session-scheduler.js
node --check desktop/src/lib/coldcoffee-kernel/protocol-router.js
node --check desktop/src/lib/coldcoffee-kernel/relay-link.js
node --check desktop/src/lib/coldcoffee-kernel/index.js
cd desktop && node --test tests/coldcoffee-kernel.test.js tests/coldcoffee-relay-link.test.js
```

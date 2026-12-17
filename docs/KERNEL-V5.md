# ColdCoffee Native Kernel v5.5

ColdCoffee Native Kernel v5.5.0 is a self-developed, zero-external-dependency, multi-protocol streaming AI runtime kernel written in pure Node.js standard library modules (`node:http`, `node:https`, `node:crypto`, `node:events`, `node:url`, `node:string_decoder`).

It binds strictly to `127.0.0.1` loopback by default, proxies OpenAI Responses (`/v1/responses`), OpenAI Chat Completions (`/v1/chat/completions`), Anthropic Messages (`/v1/messages`), and Gemini (`/v1beta/models/*`) traffic across multiple upstream routes, heals refusals/truncations/loops/schema drift transparently, accounts for prompt-cache economics across four model families, and scrubs all secrets and host paths before telemetry leaves the kernel.

## Evolution Overview (v5.0 -> v5.5.0)

| Version | Core Runtime Capabilities |
| --- | --- |
| `v5.0.0` | Loopback multi-protocol proxy (`/v1/responses`, `/v1/chat/completions`, `/v1/messages`), 3-state EWMA circuit breaker, zero-delay SSE wire tap, secret scrubber, ColdCoffee Relay linkage (`ColdCoffeeRelayLink`). |
| `v5.1.0` | Pre-first-token smart buffer (`bufferChars`/`bufferMaxMs`), bilingual EN/ZH response anomaly detection with strict false-positive guards, 3-stage transparent self-heal (neutral engineering reframe -> bidirectional `/v1/responses` <-> `/v1/chat/completions` fallback -> route failover), live `/v1/kernel/telemetry` and `/kernel/self-heal`, 60-slot `throughputHistory` + P50/P95 TTFT rings. |
| `v5.2.0` | Declarative `model-capabilities.js` normalizer (Claude 5.x non-default `temperature` strip + adaptive thinking + latest-4 `cache_control` clamp; GPT-6.x/o-series `max_completion_tokens`; Gemini 4 `thinkingLevel`/`thoughtSignature`; DeepSeek `reasoning_content` loop hygiene), `REASONING_STARVATION` budget boost + effort step-down, 3-stage pair-aware `CONTEXT_LENGTH` compaction, cross-provider `ENCRYPTED_REASONING_REJECTED` fail-soft, 4-stage stream watchdog, opt-in 10% token-bucket speculative hedging, 12-slot per-route `recentOutcomes`, bidirectional Anthropic <-> Responses SSE hardening. |
| `v5.3.0` | Zero-corruption streaming tool-call JSON auto-repair (`repairToolCallJson` across JSON, pre-flush buffered SSE, and post-flush append-only recovery), unified 4-provider prompt-cache economics (`openai`, `anthropic`, `gemini`, `deepseek` with weighted `estimatedTokensSaved`), opt-in Anthropic auto `cache_control` breakpoints, filterable `/api/telemetry/traces` query API. |
| `v5.4.0` | Degenerate streaming loop detection (`createStreamLoopDetector` + `createToolDoomLoopDetector` with code-fence/table/list/JSON false-positive guards) and clean auto-break, post-flush seamless mid-stream continuation with splice-boundary overlap deduplication, header-aware rate-limit headroom parsing (Go durations `650ms`/`1m30s`, ISO-8601, epoch, HTTP-date) with proactive pre-429 routing, 7-phase `omni.waterfall` request span ring (latest 20 requests). |
| `v5.5.0` | Cross-provider `json_schema` normalization (`normalizeStructuredOutputSchema`), zero-dep 2-stage structured-output schema healing (`validateJsonSchema` + 0ms `coerceToJsonSchema` local repair + Instructor-style JSONPath feedback retry), opt-in deterministic fast-to-frontier cascade escalation (`evaluateCascadeComplexity` + pre-flush quality-gate escalation + rolling 50-request `escalationRate` budget advisory). |

## Module Architecture

Located in `desktop/src/lib/coldcoffee-kernel/`:

1. `model-capabilities.js` — Declarative cross-provider request & schema normalizer.
   - Normalizes Claude 5.x / Opus 4.7+ (`temperature`, adaptive `thinking`, latest-4 `cache_control` clamp, opt-in `applyAnthropicAutoCacheBreakpoints`), GPT-6.x / 5.x / o-series (`max_completion_tokens`/`max_output_tokens`, sampling guard), Gemini 3/4 (`thinkingLevel`, `thoughtSignature`, contentless `MAX_TOKENS`), and DeepSeek V4.1/R1 (`reasoning_content` active-turn preservation).
   - Normalizes structured-output `json_schema` payloads across OpenAI strict mode, Anthropic `output_config.format`, Gemini `responseJsonSchema`, and compat fallback via `extractStructuredOutputSchema`, `computeSchemaDepth`, and `normalizeStructuredOutputSchema`, and strips cross-provider opaque reasoning via `stripEncryptedReasoning`.
2. `circuit-breaker.js` — Failure-classified 3-state circuit breaker (`CLOSED`, `OPEN`, `HALF_OPEN`), concurrency-aware EWMA router, token-bucket hedge controller, header-aware rate-limit headroom tracker, and deterministic cascade policy gate.
   - Classifies failures into `TRANSIENT_SERVER`, `RATE_LIMIT`, `QUOTA_EXHAUSTED`, `CREDENTIAL_REJECTED`, `REGION_BLOCKED`, `CONTEXT_LENGTH`, and `ENCRYPTED_REASONING_REJECTED`.
   - Parses `retry-after`, `retry-after-ms`, `x-ratelimit-*` (Go duration `ms` before `m`), and `anthropic-ratelimit-*` (ISO-8601) on every response (including `200 OK`), proactively de-prioritizing low-headroom routes (`<15%` weighted, `<5%` shifted) before hitting HTTP `429`.
   - Implements `<0.1ms` deterministic cascade complexity triage (`DEFAULT_ESCALATION_POLICY`, `normalizeEscalationPolicy`, `evaluateCascadeComplexity`), per-route `inFlight`, 12-slot `recentOutcomes`, `headroom` snapshot, and Envoy-style 10% hedge token bucket (`+0.10/req`, `burst=5`, `-1.0/hedge`).
3. `wire-inspector.js` — Zero-delay SSE/JSON wire tap, secret scrubber, anomaly detector, JSON/schema healer, loop detector, and 4-provider cache accountant.
   - Redacts `Authorization`, `x-api-key`, `cookie`, `sk-*`, `ghp_*`, `Bearer *`, JWTs, PEM keys, and personal paths via `scrubText`, `scrubValue`, `scrubHeaders`, and `redactUrl`.
   - Exports `detectResponseAnomaly`, `createResponseAnomalyDetector`, `repairToolCallJson`, `validateJsonSchema`, `coerceToJsonSchema`, `formatSchemaErrorsCompact`, `createStreamLoopDetector`, `createToolDoomLoopDetector`, `resolveUsageProvider`, and `CACHE_SAVINGS_WEIGHTS`.
4. `session-scheduler.js` — Bounded O(1) concurrency tracker, telemetry ring manager, and Omni-Telemetry snapshot projector.
   - Maintains bounded session/event rings (`maxSessions = 64`, `maxEvents = 200`), 256-sample TTFT percentile ring (`avg/p50/p95/p99TtftMs`), 60-slot `throughputHistory`, 4-provider `cacheByProvider` economics, rolling 50-request `escalationRate`, and 20-request 7-phase `omni.waterfall`.
5. `protocol-router.js` — Loopback HTTP server, pre-first-token smart buffer, transparent self-heal engine, bidirectional protocol bridge (`/v1/responses` <-> `/v1/chat/completions` <-> `/v1/messages`), 3-stage pair-aware context compaction, 4-stage stream watchdog, speculative hedging racer, post-flush seamless continuation splicer, 2-stage schema healer (`X-ColdCoffee-Schema-Healed`), and fast-to-frontier cascade escalator (`X-ColdCoffee-Cascade`).
6. `relay-link.js` — Official ColdCoffee Relay (`coldcoffeeai.com`) visual linkage engine (`ColdCoffeeRelayLink`) with live RTT probing, 6 flagship tier grouping, and Cloud-Workflow x Local-105-Skills synergy metrics without retaining plaintext keys.
7. `index.js` — Public `ColdCoffeeKernel` facade (`KERNEL_VERSION = '5.5.0'`), `createColdCoffeeKernel()` factory, full submodule exports, and standalone loopback CLI runner.

## HTTP and SSE Endpoints

### Kernel Loopback Server (`127.0.0.1:<kernelPort>`)

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/v1/responses` | OpenAI Responses API proxy (SSE + JSON) with self-heal, schema heal, loop break, continuation, and failover |
| `POST` | `/v1/chat/completions` | OpenAI Chat Completions proxy (SSE + JSON) with full v5.5 healing pipeline |
| `POST` | `/v1/messages` | Anthropic Messages proxy (SSE + JSON) with auto cache breakpoints, thinking normalization, and bridge |
| `POST` | `/v1beta/models/*` | Gemini `generateContent` / `streamGenerateContent` compatibility and cache accounting |
| `GET` | `/v1/models` | Aggregated model catalog across enabled routes |
| `GET` | `/healthz` | Lightweight liveness probe (`version`, `uptimeMs`, healthy/total route counts) |
| `GET` | `/v1/kernel/telemetry` | Full v5.5 telemetry JSON snapshot, or live SSE when `Accept: text/event-stream` or `?stream=1` |
| `GET` | `/kernel/telemetry` | Real-time SSE stream pushing `event: snapshot` followed by live `event: kernel:event` frames |
| `GET` | `/kernel/status` | Full scrubbed kernel status, public routes (no keys), circuit/headroom states, metrics, and `relayLink` |
| `GET` / `POST` | `/kernel/self-heal` | Read or live-update v5.5 `selfHeal` policy (`enabled`, `bufferChars`, `enableToolJsonRepair`, `autoCacheBreakpoints`, `enableLoopBreaker`, `enableAutoContinue`, `maxContinuations`, `enableSchemaHealing`, `maxSchemaRetries`, `escalationPolicy`) |
| `GET` | `/kernel/relay/status` | Scrubbed ColdCoffee Relay linkage status (`isOfficial`, `rttMs`, 6 flagship tiers, synergy metrics) |
| `POST` | `/kernel/relay/switch` | Live active relay model/line switch emitting `relay:model_switch` over IPC and SSE |

### WorkBuddy Cockpit Telemetry Endpoints (`127.0.0.1:<cockpitPort>`, strict loopback `Host` + `Origin` gated)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/status` | Combined Cockpit status, skills summary, and live v5.5 kernel telemetry |
| `GET` | `/api/telemetry` | Scrubbed v5.5 telemetry JSON (or live SSE via `?stream=1`) |
| `GET` | `/api/telemetry/stream` | Live SSE stream (`snapshot`, `kernel:event`, plus named v5.1-v5.5 events) |
| `GET` | `/api/telemetry/traces` | Filterable trace query (`?type=all|heal|fallback|compact|hedge|tool|loop|continue|headroom|schema|cascade&route=...&limit=1..200&q=...`) |
| `GET` / `POST` | `/api/self-heal` | Live v5.5 self-heal mode and toggle control synchronized with the kernel |
| `GET` | `/api/diagnostics/export` | Guaranteed secret- and path-scrubbed diagnostic bundle (`sanitized: true`, `schemaVersion: '5.5.0'`, supports `?download=1` and `?format=markdown`) |
| `POST` | `/api/demo/inject` | Safe local demo scenario injector (`refusal-heal`, `protocol-fallback`, `reasoning-starvation`, `context-compact`, `hedge-race`, `tool-json-repair`, `loop-break`, `stream-continue`, `headroom-low`, `schema-heal`, `cascade-escalate`, `full-cycle`, `reset`) |

## Telemetry Event Catalog (25+ Scrubbed Events)

| Category | Event Types |
| --- | --- |
| Session Lifecycle | `session:start`, `session:phase`, `session:tool`, `session:file_op`, `session:failover`, `session:done`, `session:error`, `circuit:change` |
| Self-Heal & Protocol Bridge | `refusal_detected`, `self_heal_started`, `self_heal_succeeded`, `self_heal_exhausted`, `protocol_fallback`, `kernel:self_heal_config` |
| Capability, Compaction & Hedging | `model_normalized`, `reasoning_starvation_healed`, `context_compacted`, `hedge_won`, `hedge_cancelled` |
| Tool JSON, Loop, Continuation & Headroom | `tool_json_repaired`, `loop_detected`, `loop_broken`, `stream_continued`, `headroom_low` |
| Structured Output & Cascade Escalation | `schema_validation_failed`, `schema_healed`, `cascade_escalated`, `cascade_budget_warn` |
| ColdCoffee Relay Linkage | `relay:linked`, `relay:probe`, `relay:model_switch` |

## 6-Client Quick-Connect Table (Local Loopback Kernel)

Point any local AI coding client at the loopback kernel (`http://127.0.0.1:41935/v1` by default, or the active port shown in the desktop workbench):

| Client | Protocol | Quick Configuration |
| --- | --- | --- |
| **Codex CLI** | OpenAI Responses (`/v1/responses`) | In `~/.codex/config.toml` set `base_url = "http://127.0.0.1:41935/v1"` and `wire_api = "responses"` under your provider section. |
| **Claude Code** | Anthropic Messages (`/v1/messages`) | Export `ANTHROPIC_BASE_URL="http://127.0.0.1:41935"` and `ANTHROPIC_AUTH_TOKEN="${COLDCOFFEE_API_KEY}"`. |
| **Cursor** | OpenAI Chat (`/v1/chat/completions`) | Settings -> Models -> Override OpenAI Base URL -> `http://127.0.0.1:41935/v1` with your own API key. |
| **Cline / Roo Code** | OpenAI Compatible (`/v1/chat/completions`) | API Provider: `OpenAI Compatible`, Base URL: `http://127.0.0.1:41935/v1`, Model ID: `gpt-6.3-astra` or `claude-fable-5-2`. |
| **OpenCode** | OpenAI / Anthropic (`/v1`) | Configure `baseURL: "http://127.0.0.1:41935/v1"` in `~/.config/opencode/opencode.json` (or use Workbench one-click preview/deploy). |
| **Gemini CLI** | Gemini Native (`/v1beta/models/*`) or OpenAI Compat | Export `GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:41935"` (or route OpenAI-compatible models through `/v1/chat/completions`). |

## Programmatic Usage

```js
const { createColdCoffeeKernel } = require('./desktop/src/lib/coldcoffee-kernel');

const kernel = createColdCoffeeKernel({
  host: '127.0.0.1',
  port: 41935,
  selfHeal: {
    enabled: true,
    enableToolJsonRepair: true,
    enableLoopBreaker: true,
    enableAutoContinue: true,
    maxContinuations: 2,
    enableSchemaHealing: true,
    maxSchemaRetries: 1,
    escalationPolicy: {
      enabled: true,
      fastRouteIds: ['fast'],
      frontierRouteIds: ['frontier'],
      maxEscalationRatio: 0.30,
    },
  },
  routes: [
    { id: 'fast', name: 'Fast Route', baseUrl: 'https://coldcoffeeai.com/v1', apiKey: process.env.COLDCOFFEE_API_KEY, priority: 1, models: ['*'] },
    { id: 'frontier', name: 'Frontier Route', baseUrl: 'https://coldcoffeeai.com/v1', apiKey: process.env.COLDCOFFEE_API_KEY, priority: 2, models: ['*'] },
  ],
});

const unsubscribe = kernel.onEvent((event) => {
  // Scrubbed real-time v5.5 telemetry event
});

await kernel.start();
const snapshot = kernel.snapshot();
unsubscribe();
await kernel.stop();
```

## Standalone CLI & Verification

```bash
COLDCOFFEE_KERNEL_PORT=41935 \
COLDCOFFEE_KERNEL_ROUTES='[{"id":"primary","baseUrl":"http://127.0.0.1:9001","priority":1}]' \
node desktop/src/lib/coldcoffee-kernel/index.js
```

Verify syntax, unit tests, and open-source benchmark suite locally:

```bash
cd desktop && npm run check
node desktop/scripts/eval-kernel-bench.cjs
```
